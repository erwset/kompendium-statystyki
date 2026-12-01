/**
 * Lekcja 12.2 — model: 60 zwykłych sesji × 300 próbek pozycji (co 2 s) + jedna sesja AFK (8 h na Tarasie),
 * interakcje z obiektami (Poisson w każdej próbce, tempo zależy od strefy), mapy na siatce komórek planu.
 * Bez tekstów. Ciężkie dane liczone raz na (ziarno, liczba sesji, długość AFK) i trzymane w pamięci podręcznej.
 */
import type { Env } from '../../engine/types';
import {
  densityMap,
  exposureRateMap,
  makeGrid,
  sessionDominance,
  sessionMaps,
  type DensityNormalization,
  type Grid,
} from '../../stats/spatial';
import { ZONES, ZONE_IDS, chainTruth, generateMultiSessionPositions, zoneBox, type ZoneId } from '../../world';

export const N_SESSIONS = 60;
export const SAMPLES = 300;
export const INTERVAL_S = 2;
export const SAMPLES_PER_HOUR = 3600 / INTERVAL_S;
export const AFK_HOURS = 8;
export const AFK_SPREAD = 0.3;
export const SESSION_ICC = 0.3;
export const ZONE_SPREAD = 1;
export const CELL = 2;
export const HALF = 10;
export const THRESHOLD_MIN = 5;
export const CAP_STEP = 300;
export const CAPS = [0, 1200, 600, 300] as const;
export const SANDBOX_CAPS = [0, 1200, 600, 300, 150] as const;
export const DOMINANCE = 0.5;
export const AFK_TARGET = 0.02;
/** Tempo interakcji na godzinę obecności w strefie (prawda modelu); gracz AFK — 0. */
export const RATES: Record<ZoneId, number> = { hol: 10, galeria: 25, warsztat: 30, taras: 5, tunel: 0, arena: 22 };
export const STREAM_POS = 1;
export const STREAM_EVENTS = 2;
/** Ziarno domyślne (skrypt): Arena ma więcej interakcji niż Warsztat, Warsztat najwyższe tempo, sesja AFK prawie cała w jednej komórce,
 *  najwyższa komórka mapy tempa bez progu ma mniej niż 5 min obecności. */
export const DEFAULT_SEED_12_2 = 31;

export const afkSamples = (hours: number): number => Math.round(hours * SAMPLES_PER_HOUR);
export const ZONE_NAMES: string[] = ZONES.map((z) => z.name);
export const zoneNo = (id: ZoneId): number => ZONE_IDS.indexOf(id);

export const STEP_ORDER = ['surowa', 'dominacja', 'na-sesje', 'rowno', 'pytania', 'zdarzenia', 'tempo', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type Mode = 'suma' | 'sesja' | 'rowno' | 'obecnosc';
export const MODES: Mode[] = ['suma', 'sesja', 'rowno', 'obecnosc'];
const NORM: Record<Mode, DensityNormalization> = { suma: 'total', sesja: 'perSession', rowno: 'equalSessions', obecnosc: 'presence' };

/** Udziały czasu stref (prawda łańcucha) i kotwice bez losowania. */
export const TRUE_SHARES: Record<ZoneId, number> = chainTruth().timeShares;
export const expectedTaras = (): { raw: number; equal: number; afkRaw: number } => {
  const n = N_SESSIONS * SAMPLES, a = afkSamples(AFK_HOURS), t = TRUE_SHARES.taras;
  return { raw: (N_SESSIONS * SAMPLES * t + a) / (n + a), equal: (N_SESSIONS * t + 1) / (N_SESSIONS + 1), afkRaw: a / (n + a) };
};

// ───────────────────────────── dane ─────────────────────────────

export interface WorldData {
  /** Próbki każdej sesji na planie [x, z]; ostatnia sesja to AFK (gdy jest). */
  points: number[][][];
  /** Numer strefy każdej próbki. */
  zones: Uint8Array[];
  /** Interakcje w każdej próbce. */
  events: Uint8Array[];
  afk: number;
}

export interface WorldOptions {
  sessions?: number;
  afkHours?: number;
}

const worldCache = new Map<string, WorldData>();

function poissonDraw(mean: number, u: number): number {
  let k = 0, p = Math.exp(-mean), F = p;
  while (u > F && k < 20) {
    k++;
    p *= mean / k;
    F += p;
  }
  return k;
}

export function worldOf(env: Env, opts: WorldOptions = {}): WorldData {
  const sessions = opts.sessions ?? N_SESSIONS, afkH = opts.afkHours ?? AFK_HOURS;
  const key = `${env.seed}|${sessions}|${afkH}`;
  const hit = worldCache.get(key);
  if (hit) return hit;
  const nAfk = afkSamples(afkH);
  const gen = generateMultiSessionPositions(
    {
      sessions, users: sessions, samplesPerSession: SAMPLES, sampleInterval: INTERVAL_S, zoneShares: TRUE_SHARES,
      userIcc: 0, sessionIcc: SESSION_ICC, withinZoneSpread: ZONE_SPREAD,
      dominantSession: nAfk > 0 ? { samples: nAfk, zone: 'taras', spread: AFK_SPREAD } : null,
    },
    env.rng(STREAM_POS),
  );
  const total = gen.sessions.length;
  const points: number[][][] = Array.from({ length: total }, () => []);
  const zones: number[][] = Array.from({ length: total }, () => []);
  gen.positions.forEach((p, i) => {
    const s = gen.session[i];
    points[s].push([p[0], p[2]]);
    zones[s].push(ZONE_IDS.indexOf(gen.zones[i]));
  });
  const r = env.rng(STREAM_EVENTS);
  const afk = nAfk > 0 ? total - 1 : -1;
  const events = zones.map((zs, s) =>
    Uint8Array.from(zs, (z) => {
      const u = r.float();
      return s === afk ? 0 : poissonDraw(RATES[ZONE_IDS[z]] / SAMPLES_PER_HOUR, u);
    }),
  );
  const data: WorldData = { points, zones: zones.map((z) => Uint8Array.from(z)), events, afk };
  if (worldCache.size > 24) worldCache.clear();
  worldCache.set(key, data);
  return data;
}

// ───────────────────────────── siatka ─────────────────────────────

const gridCache = new Map<number, { grid: Grid; zone: Int8Array }>();

/** Siatka komórek planu i strefa każdej komórki (strefa o największym wspólnym polu; −1 = poza Stacją). */
export function planGrid(cell: number = CELL): { grid: Grid; zone: Int8Array } {
  const hit = gridCache.get(cell);
  if (hit) return hit;
  const grid = makeGrid({ min: [-HALF, -HALF], max: [HALF, HALF] }, cell);
  const zone = new Int8Array(grid.cellCount).fill(-1);
  for (let c = 0; c < grid.cellCount; c++) {
    const kx = c % grid.shape[0], kz = Math.floor(c / grid.shape[0]);
    const x0 = grid.origin[0] + kx * cell, z0 = grid.origin[1] + kz * cell;
    let best = 0;
    ZONE_IDS.forEach((id, k) => {
      const b = zoneBox(id);
      const a = Math.max(0, Math.min(x0 + cell, b.max[0]) - Math.max(x0, b.min[0])) * Math.max(0, Math.min(z0 + cell, b.max[2]) - Math.max(z0, b.min[2]));
      if (a > best + 1e-9) {
        best = a;
        zone[c] = k;
      }
    });
  }
  const out = { grid, zone };
  gridCache.set(cell, out);
  return out;
}

// ───────────────────────────── mapy ─────────────────────────────

/** Próbki sesji po limicie: pierwsze `cap` próbek (0 = bez limitu). Kolejność próbek w danych nie niesie informacji. */
const capped = <T>(xs: readonly T[], cap: number): readonly T[] => (cap > 0 && xs.length > cap ? xs.slice(0, cap) : xs);

export interface MapResult {
  /** Wartość mapy w każdej komórce (jednostki zależne od sposobu łączenia). */
  values: Float64Array;
  /** Udział sesji AFK w całej masie mapy (0, gdy jej nie ma). */
  afkShare: number;
  /** Udział największej sesji w każdej komórce (NaN dla pustej). */
  topShare: Float64Array;
  topSession: Int32Array;
  contributors: Int32Array;
  /** Udział strefy (dla obecności: odsetek sesji, które do niej zajrzały). */
  zoneValues: number[];
  sessions: number;
}

const mapCache = new Map<string, MapResult>();

export function combinedMap(env: Env, mode: Mode, cap: number, opts: WorldOptions & { cell?: number } = {}): MapResult {
  const cell = opts.cell ?? CELL;
  const key = `${env.seed}|${opts.sessions ?? N_SESSIONS}|${opts.afkHours ?? AFK_HOURS}|${cell}|${mode}|${cap}`;
  const hit = mapCache.get(key);
  if (hit) return hit;
  const w = worldOf(env, opts);
  const { grid } = planGrid(cell);
  const raw = sessionMaps(w.points.map((p) => capped(p, cap)), grid);
  const contrib = raw.map((m) => {
    let n = 0;
    for (const v of m) n += v;
    if (mode === 'rowno') return m.map((v) => (n > 0 ? v / n : 0));
    if (mode === 'obecnosc') return m.map((v) => (v > 0 ? 1 : 0));
    return m;
  });
  const values = densityMap(raw, { normalization: NORM[mode] });
  const dom = sessionDominance(contrib);
  let all = 0, afkMass = 0;
  contrib.forEach((m, s) => {
    for (const v of m) {
      all += v;
      if (s === w.afk) afkMass += v;
    }
  });
  const S = w.points.length;
  const zoneValues = ZONE_IDS.map((_, k) => {
    if (mode === 'obecnosc') return w.zones.filter((zs) => capped(Array.from(zs), cap).includes(k)).length / S;
    let part = 0, whole = 0;
    w.zones.forEach((zs) => {
      const c = capped(Array.from(zs), cap);
      let inZone = 0;
      for (const z of c) if (z === k) inZone++;
      if (mode === 'rowno') {
        if (c.length > 0) part += inZone / c.length;
        whole += c.length > 0 ? 1 : 0;
      } else {
        part += inZone;
        whole += c.length;
      }
    });
    return whole > 0 ? part / whole : 0;
  });
  const out: MapResult = { values, afkShare: all > 0 ? afkMass / all : 0, topShare: dom.topShare, topSession: dom.topSession, contributors: dom.contributors, zoneValues, sessions: S };
  if (mapCache.size > 64) mapCache.clear();
  mapCache.set(key, out);
  return out;
}

// ───────────────────────────── zdarzenia i tempo ─────────────────────────────

export interface EventResult {
  /** Interakcje w komórce. */
  events: Float64Array;
  /** Próbki obecności w komórce (z AFK albo bez, według opcji). */
  samples: Float64Array;
  zoneEvents: number[];
  zoneSamples: number[];
}

const eventCache = new Map<string, EventResult>();

export function eventMaps(env: Env, opts: WorldOptions & { cell?: number; withAfk?: boolean } = {}): EventResult {
  const cell = opts.cell ?? CELL, withAfk = opts.withAfk ?? true;
  const key = `${env.seed}|${opts.sessions ?? N_SESSIONS}|${opts.afkHours ?? AFK_HOURS}|${cell}|${withAfk}`;
  const hit = eventCache.get(key);
  if (hit) return hit;
  const w = worldOf(env, opts);
  const { grid } = planGrid(cell);
  const events = new Float64Array(grid.cellCount), samples = new Float64Array(grid.cellCount);
  const zoneEvents = ZONE_IDS.map(() => 0), zoneSamples = ZONE_IDS.map(() => 0);
  const ev = sessionMaps(w.points, grid, w.events);
  const pres = sessionMaps(w.points, grid);
  ev.forEach((m) => m.forEach((v, c) => (events[c] += v)));
  pres.forEach((m, s) => {
    if (s === w.afk && !withAfk) return;
    m.forEach((v, c) => (samples[c] += v));
  });
  w.zones.forEach((zs, s) => {
    zs.forEach((z, i) => {
      zoneEvents[z] += w.events[s][i];
      if (s !== w.afk || withAfk) zoneSamples[z]++;
    });
  });
  const out = { events, samples, zoneEvents, zoneSamples };
  if (eventCache.size > 64) eventCache.clear();
  eventCache.set(key, out);
  return out;
}

/** Godziny obecności = próbki × odstęp / 3600 s. */
export const hoursOf = (samples: number): number => (samples * INTERVAL_S) / 3600;
/** Tempo na godzinę = interakcje / próbki × próbek na godzinę (to samo co interakcje / godziny). */
export const rateOf = (events: number, samples: number): number => (samples > 0 ? (events / samples) * SAMPLES_PER_HOUR : NaN);

/** Mapa tempa komórek: NaN poniżej progu obecności (w minutach). */
export function rateMap(ev: EventResult, thresholdMin: number): ReturnType<typeof exposureRateMap> {
  const exposureH = ev.samples.map(hoursOf);
  return exposureRateMap(ev.events, exposureH, { minExposure: thresholdMin / 60 - 1e-12 });
}

/** Wszystkie komórki o największej wartości (remisy razem). */
export function argMaxAll(values: ArrayLike<number>, allowed: (c: number) => boolean = () => true): number[] {
  let best = -Infinity;
  const out: number[] = [];
  for (let c = 0; c < values.length; c++) {
    const v = values[c];
    if (!allowed(c) || !Number.isFinite(v)) continue;
    if (v > best + 1e-12) {
      best = v;
      out.length = 0;
      out.push(c);
    } else if (Math.abs(v - best) <= 1e-12) out.push(c);
  }
  return out;
}

/** Strefy o największej wartości (remisy razem). */
export const topZones = (vals: readonly number[]): number[] => argMaxAll(vals);
