/**
 * Lekcja 5.16 — model: jedna sesja ruchu z generatora (prawda), zapis okresowy i przy zmianie (z pulsem),
 * udziały czasu w strefach z liczby wierszy i ważone czasem, prędkości odcinków, drżenie zegara. Bez tekstów.
 */
import { Rng } from '../../stats/rng';
import {
  ZONE_IDS,
  generateTrajectory,
  sampleEveryInterval,
  sampleOnMovement,
  trackPathLength,
  trackTimeInZones,
  vecDistance,
  type Track,
  type TrueTrajectory,
  type Vec3,
  type ZoneId,
} from '../../world';

export const DURATION = 600; // długość sesji (s)
export const DT = 0.05; // krok gęstego zapisu prawdy (s) = krok sprawdzania położenia przez klienta
export const CHECK_S = DT;
export const WALK = 1.4; // prędkość marszu generatora (m/s)
export const BUDGET = 1200; // budżet wierszy pozycji na sesję
export const STEP_S = 0.5; // odstęp zapisu okresowego (s)
export const MOVE_M = 0.5; // próg ruchu (m)
export const MOVE_BIG_M = 1; // grubszy próg z tabeli kotwic
export const BEAT_S = 5; // bicie serca (s)
export const JITTER_S = 0.05; // drżenie zegara (s)
export const WALK_MIN_SPEED = 0.2; // poniżej tej prędkości odcinek uznajemy za postój (m/s)
export const WINDOW_S = 30; // okno wykresu prędkości (s)
export const DEFAULT_SEED_X = 1;
export const STREAM_TRAJ = 0;
export const STREAM_JITTER = 1;
export const STREAM_CARDS = 2;
export const DRAW_MAX = 1500; // najwięcej kresek i kropek rysowanych naraz
export const GAP_LIMIT_BEATS = 2; // reguła końca sesji: brak wiersza dłużej niż tyle pulsów
export const CRASH_LEAD_S = 1; // klient pada tyle sekund po ostatnim wierszu przed ciszą (pułapka 2)
/** Przykład z podpowiedzi do predykcji: strefa A (marsz + stanie) i strefa B (sam marsz). */
export const EX_WALK_S = 10;
export const EX_STAND_S = 30;
export const EX_ONLY_WALK_S = 40;

export const STEP_ORDER = ['budzet', 'postoje', 'puls', 'drzenie', 'dobor', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/**
 * Kotwice niezależne od ziarna: średnie z 200 sesji generatora przy ustawieniach domyślnych (ziarna 1–200),
 * policzone przy budowie lekcji; test lekcji odtwarza je z mniejszej liczby sesji (±10%).
 */
export const ANCHOR_SESSIONS = 200;
export const ANCHOR = {
  rows: { okresowo: 1201, ruch: 1078, puls: 1094, ruch1: 507 },
  ratio: { okresowo: 0.96, ruch: 0.926, puls: 0.931, ruch1: 0.839, jitter: 0.959 },
  errRows: { okresowo: 0.3, ruch: 3.6, puls: 3.4, ruch1: 4.2 },
  errTime: { okresowo: 0.3, ruch: 0.4, puls: 0.4, ruch1: 0.5 },
  /** średnia różnica „udział z wierszy − prawda" (punkty procentowe) dla zapisu przy ruchu */
  diffWarsztat: -1.2,
  diffArena: 1.6,
};

// ───────────────────────────── trajektoria i wiersze ─────────────────────────────

const trajCache = new Map<number, TrueTrajectory>();
/** Trajektoria jednej sesji z ziarna (pamięć podręczna — generator liczy 12 001 punktów). */
export function trajectoryFor(seed: number): TrueTrajectory {
  let t = trajCache.get(seed);
  if (!t) {
    t = generateTrajectory({ duration: DURATION, dt: DT }, new Rng(seed, STREAM_TRAJ));
    if (trajCache.size > 24) trajCache.delete(trajCache.keys().next().value as number);
    trajCache.set(seed, t);
  }
  return t;
}

export type Scheme = 'okresowo' | 'ruch' | 'puls';
export interface Cfg {
  scheme: Scheme;
  step: number;
  move: number;
  beat: number;
  jitter: number;
}
export const DEFAULT_CFG: Cfg = { scheme: 'ruch', step: STEP_S, move: MOVE_M, beat: BEAT_S, jitter: JITTER_S };
export const cfgOf = (scheme: Scheme, over: Partial<Cfg> = {}): Cfg => ({ ...DEFAULT_CFG, scheme, ...over });

const rowCache = new Map<string, Track>();
/** Wiersze zapisu wybranym schematem dla sesji z ziarna. */
export function rowsFor(seed: number, cfg: Cfg): Track {
  const key = `${seed}|${cfg.scheme}|${cfg.step}|${cfg.move}|${cfg.beat}|${cfg.jitter}`;
  let t = rowCache.get(key);
  if (!t) {
    const traj = trajectoryFor(seed);
    t =
      cfg.scheme === 'okresowo'
        ? sampleEveryInterval(traj, { interval: cfg.step, clockJitterSd: cfg.jitter }, new Rng(seed, STREAM_JITTER))
        : sampleOnMovement(traj, { minDistance: cfg.move, checkInterval: CHECK_S, heartbeat: cfg.scheme === 'puls' ? cfg.beat : undefined });
    if (rowCache.size > 60) rowCache.clear();
    rowCache.set(key, t);
  }
  return t;
}

/** Odstępy między kolejnymi wierszami (s). */
export function gapsOf(track: Track): number[] {
  const out: number[] = [];
  for (let i = 1; i < track.times.length; i++) out.push(track.times[i] - track.times[i - 1]);
  return out;
}
export const maxGap = (track: Track): number => gapsOf(track).reduce((a, b) => Math.max(a, b), 0);

/** Wiersz uznajemy za wiersz pulsu, gdy awatar przesunął się od poprzedniego wiersza o mniej niż próg. */
export function heartbeatFlags(track: Track, move: number): boolean[] {
  return track.positions.map((p, i) => i > 0 && vecDistance(track.positions[i - 1], p) < move);
}

export const pathRatio = (seed: number, track: Track): number => trackPathLength(track) / trajectoryFor(seed).truth.pathLength;

// ───────────────────────────── udziały czasu w strefach ─────────────────────────────

export interface Stats {
  rows: number;
  maxGap: number;
  ratio: number;
  /** liczba wierszy w strefie */
  counts: Record<ZoneId, number>;
  /** prawda: udział czasu według planu generatora */
  truth: Record<ZoneId, number>;
  /** udział z liczby wierszy */
  byRows: Record<ZoneId, number>;
  /** udział ważony czasem (wiersz trwa do następnego) */
  weighted: Record<ZoneId, number>;
  /** czas w strefie ważony czasem (s) */
  seconds: Record<ZoneId, number>;
  /** czas, od którego liczymy (s od pierwszej do końca) */
  observed: number;
  /** błąd udziałów: połowa sumy różnic bez znaku (wartości bezwzględnych), w punktach procentowych */
  errRows: number;
  errTime: number;
}

const half = (a: Record<ZoneId, number>, b: Record<ZoneId, number>): number => {
  let s = 0;
  for (const z of ZONE_IDS) s += Math.abs(a[z] - b[z]);
  return (s / 2) * 100;
};

const statsCache = new WeakMap<Track, Stats>();
export function statsOf(seed: number, track: Track): Stats {
  let st = statsCache.get(track);
  if (!st) {
    const traj = trajectoryFor(seed);
    const byRows = trackTimeInZones(track, 'perSample');
    const weighted = trackTimeInZones(track, 'timeWeighted');
    const counts = {} as Record<ZoneId, number>;
    for (const z of ZONE_IDS) counts[z] = 0;
    for (const z of track.zones) if (z) counts[z]++;
    const truth = traj.truth.timeShares;
    st = {
      rows: track.times.length,
      maxGap: maxGap(track),
      ratio: trackPathLength(track) / traj.truth.pathLength,
      counts,
      truth,
      byRows: byRows.shares,
      weighted: weighted.shares,
      seconds: weighted.seconds,
      observed: track.duration - track.times[0],
      errRows: half(byRows.shares, truth),
      errTime: half(weighted.shares, truth),
    };
    statsCache.set(track, st);
  }
  return st;
}

/** Strefa, która w liczeniu z wierszy traci najwięcej (różnica „z wierszy − prawda" najmniejsza); remis: pierwsza. */
export function lossZone(st: Stats): ZoneId {
  let best = ZONE_IDS[0];
  for (const z of ZONE_IDS) if (st.byRows[z] - st.truth[z] < st.byRows[best] - st.truth[best]) best = z;
  return best;
}
/** Strefa, która zyskuje najwięcej. */
export function gainZone(st: Stats): ZoneId {
  let best = ZONE_IDS[0];
  for (const z of ZONE_IDS) if (st.byRows[z] - st.truth[z] > st.byRows[best] - st.truth[best]) best = z;
  return best;
}

// ───────────────────────────── drżenie zegara i prędkości odcinków ─────────────────────────────

/** Typowy względny błąd długości odstępu: pierwiastek z 2 × drżenie / odstęp. */
export const jitterRelative = (jitter: number, step: number): number => (Math.SQRT2 * jitter) / step;
export const gapError = (jitter: number): number => Math.SQRT2 * jitter;
/** Typowy błąd prędkości odcinka (m/s) przy czasie planowanym, gdy gracz idzie z prędkością `speed`. */
export const speedError = (jitter: number, step: number, speed: number = WALK): number => jitterRelative(jitter, step) * speed;

export interface SpeedPoint {
  t: number;
  v: number;
}
/** Prędkości odcinków z czasu faktycznego i z czasu planowanego (odstęp nominalny); odcinki o zerowym czasie pomijamy. */
export function segmentSpeeds(track: Track, nominalStep: number): { actual: SpeedPoint[]; planned: SpeedPoint[] } {
  const actual: SpeedPoint[] = [], planned: SpeedPoint[] = [];
  for (let i = 1; i < track.times.length; i++) {
    const d = vecDistance(track.positions[i - 1], track.positions[i]);
    const dt = track.times[i] - track.times[i - 1];
    if (dt > 0) actual.push({ t: (track.times[i] + track.times[i - 1]) / 2, v: d / dt });
    planned.push({ t: (i - 0.5) * nominalStep, v: d / nominalStep });
  }
  return { actual, planned };
}

/** Średniokwadratowy względny błąd prędkości z czasu planowanego na odcinkach marszu (czas faktyczny jest wzorcem). */
export function plannedSpeedError(track: Track, nominalStep: number): { rms: number; n: number } {
  let s = 0, n = 0;
  for (let i = 1; i < track.times.length; i++) {
    const dt = track.times[i] - track.times[i - 1];
    if (!(dt > 0)) continue;
    if (vecDistance(track.positions[i - 1], track.positions[i]) / dt < WALK_MIN_SPEED) continue;
    const rel = dt / nominalStep - 1;
    s += rel * rel;
    n++;
  }
  return { rms: n > 0 ? Math.sqrt(s / n) : 0, n };
}

const windowCache = new WeakMap<TrueTrajectory, number>();
/** Początek okna WINDOW_S sekund z najmniejszą liczbą sekund postoju (remis: najwcześniejsze). */
export function walkWindowStart(traj: TrueTrajectory): number {
  let w = windowCache.get(traj);
  if (w === undefined) {
    let best = Infinity;
    w = 0;
    for (let s = 0; s <= DURATION - WINDOW_S; s++) {
      let stop = 0;
      for (const p of traj.truth.pauses) stop += Math.max(0, Math.min(p.end, s + WINDOW_S) - Math.max(p.start, s));
      if (stop < best - 1e-9) {
        best = stop;
        w = s;
      }
    }
    windowCache.set(traj, w);
  }
  return w;
}

/** Prawdziwa prędkość w oknie: odcinki gęstego zapisu (0,05 s). */
export function trueSpeedsIn(traj: TrueTrajectory, from: number, len: number): SpeedPoint[] {
  const out: SpeedPoint[] = [];
  const i0 = Math.max(1, Math.round(from / DT)), i1 = Math.min(traj.times.length - 1, Math.round((from + len) / DT));
  for (let i = i0; i <= i1; i++) out.push({ t: (traj.times[i] + traj.times[i - 1]) / 2, v: vecDistance(traj.positions[i - 1], traj.positions[i]) / DT });
  return out;
}

// ───────────────────────────── liczby pokazane ─────────────────────────────

/** Sekundy z jednym miejscem: z tak zaokrąglonych liczb liczymy pokazane udziały (zapis „a / b = c” się zgadza). */
export const secShown = (x: number): number => Math.round(x * 10) / 10;
/** Udział czasu strefy liczony z pokazanych sekund. */
export const weightedShare = (st: Stats, z: ZoneId): number => secShown(st.seconds[z]) / st.observed;

/** Początek okna lupy: 30 s wokół najdłuższego prawdziwego postoju (niezależnie od schematu zapisu). */
const lupaCache = new WeakMap<TrueTrajectory, number>();
export function lupaStart(traj: TrueTrajectory): number {
  let w = lupaCache.get(traj);
  if (w === undefined) {
    let best = { start: 0, end: 0 };
    for (const p of traj.truth.pauses) if (p.end - p.start > best.end - best.start) best = p;
    w = Math.round(Math.min(DURATION - WINDOW_S, Math.max(0, (best.start + best.end) / 2 - WINDOW_S / 2)));
    lupaCache.set(traj, w);
  }
  return w;
}

// ───────────────────────────── cisza (pułapka 2) ─────────────────────────────

/** Najdłuższy prawdziwy postój (remis: najwcześniejszy). */
export function longestPause(traj: TrueTrajectory): { start: number; end: number } {
  let best = { start: 0, end: 0 };
  for (const p of traj.truth.pauses) if (p.end - p.start > best.end - best.start) best = p;
  return best;
}
/** Koniec sesji w trap 2: gracz stoi `standS` sekund od początku najdłuższego postoju (nie dłużej niż trwa postój). */
export function sessionEndAfterStand(traj: TrueTrajectory, standS: number): number {
  const p = longestPause(traj);
  return Math.min(p.end, p.start + standS);
}
/** Wiersze zapisane do chwili `end` (sesja urwana w tej chwili). */
export function trackUntil(track: Track, end: number): Track {
  const n = rowsBefore(track, end);
  return { ...track, times: track.times.slice(0, n), positions: track.positions.slice(0, n), zones: track.zones.slice(0, n), gaze: track.gaze?.slice(0, n), duration: end };
}

/** Najdłuższy odstęp między wierszami: początek i koniec (s). */
export function longestSilence(track: Track): { from: number; to: number } {
  let best = { from: 0, to: 0 };
  for (let i = 1; i < track.times.length; i++) if (track.times[i] - track.times[i - 1] > best.to - best.from) best = { from: track.times[i - 1], to: track.times[i] };
  return best;
}

/** Wiersze, które zostają, gdy klient pada w chwili `crashAt` (null = nie pada). */
export function rowsBefore(track: Track, crashAt: number | null): number {
  if (crashAt === null) return track.times.length;
  let n = 0;
  while (n < track.times.length && track.times[n] <= crashAt) n++;
  return n;
}

// ───────────────────────────── dane kart: FPS i interakcje ─────────────────────────────

export const FPS_HZ = 60; // klatek na sekundę w miniaturze
export const FPS_SECONDS = 12;
export const FPS_BASE_MS = 16.7;
export const SPIKE_MS = 55; // przycięcie trwające jedną klatkę
export const SPIKES = 3;
export const EVENT_COUNT = 4;

/** Czas klatki (ms) w oknie FPS_SECONDS s: stały poziom z szumem i kilka przycięć po jednej klatce. */
export function frameSeries(seed: number): Float64Array {
  const r = new Rng(seed, STREAM_CARDS);
  const n = FPS_SECONDS * FPS_HZ;
  const ms = new Float64Array(n);
  for (let i = 0; i < n; i++) ms[i] = Math.max(8, r.normal(FPS_BASE_MS, 0.8));
  const secs = Array.from({ length: FPS_SECONDS }, (_, k) => k);
  for (let k = 0; k < SPIKES; k++) {
    const pick = secs.splice(r.int(0, secs.length - 1), 1)[0];
    ms[pick * FPS_HZ + r.int(0, FPS_HZ - 1)] = SPIKE_MS;
  }
  return ms;
}
/** Średnia i maksimum z każdej sekundy. */
export function windowsOf(ms: Float64Array): Array<{ mean: number; max: number }> {
  const out: Array<{ mean: number; max: number }> = [];
  for (let s = 0; s < FPS_SECONDS; s++) {
    let sum = 0, max = 0;
    for (let i = s * FPS_HZ; i < (s + 1) * FPS_HZ; i++) {
      sum += ms[i];
      max = Math.max(max, ms[i]);
    }
    out.push({ mean: sum / FPS_HZ, max });
  }
  return out;
}
export const FPS_JUMP = 5; // zapis przy zmianie FPS o więcej niż tyle
/** Ile wierszy zapisałby klient „przy zmianie FPS o więcej niż FPS_JUMP” (pierwszy wiersz zawsze). */
export function fpsChangeRows(ms: Float64Array): number {
  let last = 1000 / ms[0], n = 1;
  for (let i = 1; i < ms.length; i++) {
    const f = 1000 / ms[i];
    if (Math.abs(f - last) > FPS_JUMP) { n++; last = f; }
  }
  return n;
}
/** Numery klatek przycięć. */
export const spikeFrames = (ms: Float64Array): number[] => Array.from(ms, (v, i) => (v >= SPIKE_MS ? i : -1)).filter((i) => i >= 0);
/** Ocena odpowiedzi o względnym błędzie prędkości (w %): nazwane pomyłki (1% i 10% = samo drżenie przez odstęp) nigdy nie są „blisko”. */
export function jitterVerdict(guessPct: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = jitterRelative(JITTER_S, STEP_S) * 100;
  if (Math.abs(guessPct - truth) <= 2) return 'trafione';
  if (guessPct <= 2 || Math.abs(guessPct - (JITTER_S / STEP_S) * 100) <= 1.5) return 'daleko';
  return Math.abs(guessPct - truth) <= 5.5 ? 'blisko' : 'daleko';
}
/** Największa zmiana FPS między kolejnymi sekundami (FPS z sekundy = 1000 / średni czas klatki). */
export function secondFpsStep(ms: Float64Array): number {
  const w = windowsOf(ms).map((x) => 1000 / x.mean);
  let best = 0;
  for (let i = 1; i < w.length; i++) best = Math.max(best, Math.abs(w[i] - w[i - 1]));
  return best;
}
/** Czasy interakcji w sesji (s): po jednej w każdej z równych części, z losowym przesunięciem. */
export function eventTimes(seed: number): number[] {
  const r = new Rng(seed, STREAM_CARDS + 1), part = DURATION / EVENT_COUNT;
  return Array.from({ length: EVENT_COUNT }, (_, k) => Math.round((k * part + part * (0.35 + 0.3 * r.float())) * 10) / 10);
}

// ───────────────────────────── dane zadań ─────────────────────────────

export const ZONE_LOG = [
  { t: 0, zone: 'Hol' }, { t: 40, zone: 'Tunel' }, { t: 46, zone: 'Arena' }, { t: 220, zone: 'Tunel' }, { t: 228, zone: 'Hol' },
] as const;
export const LOG_END = 300;
export const LOG_ZONE = 'Arena';
/** Czas w strefie z zapisu przy zmianie: każdy wiersz trwa do następnego, ostatni do końca sesji. */
export function logSeconds(zone: string): number {
  let s = 0;
  ZONE_LOG.forEach((row, i) => {
    if (row.zone === zone) s += (i + 1 < ZONE_LOG.length ? ZONE_LOG[i + 1].t : LOG_END) - row.t;
  });
  return s;
}
/** Pomyłka 1: udział wierszy zamiast udziału czasu. */
export const logRowsSeconds = (zone: string): number => (ZONE_LOG.filter((r) => r.zone === zone).length / ZONE_LOG.length) * LOG_END;
/** Pomyłka 2: koniec strefy wzięty z chwili następnego wiersza po wizycie w innej strefie (pierwszy wiersz po Tunelu). */
export function logWrongEnd(zone: string): number {
  const i = ZONE_LOG.findIndex((r) => r.zone === zone);
  const j = ZONE_LOG.findIndex((r, k) => k > i && r.zone !== zone);
  return ZONE_LOG[j + 1].t - ZONE_LOG[i].t;
}
export const TASK_JITTER = JITTER_S;
export const TASK_STEP = STEP_S;
export const TASK_SPEED = WALK;
export const EX_SHARE_WORKSHOP = 0.15;
export const EX_SHARE_TUNNEL = 0.06;

export type { Vec3 };
