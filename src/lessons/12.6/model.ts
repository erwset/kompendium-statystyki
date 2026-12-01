/**
 * Lekcja 12.6 — model na poziomie wizyt (bez pozycji): sesja logarytmiczno-normalna, start w punkcie startowym,
 * następna strefa z DEFAULT_ZONE_CHAIN (2.16), czas wizyty = min + wykładniczy(średnia − min). Wizyta trwająca w chwili
 * końca sesji jest urwana. Zapis co `step` s: próbka w chwilach 0, step, 2·step…; wizyty skleja się z próbek
 * (jak zoneVisitsFromSamples) — krótka wizyta bez żadnej próbki znika, a sąsiednie wizyty w tej samej strefie łączą się.
 * Każda sesja ma własny generator (fork), a długość sesji losuje się przed wizytami: przy krótszych sesjach te same wizyty
 * są tylko wcześniej urywane (wspólne liczby losowe — porównania 6 min / 3 min są czyste).
 */
import type { Env } from '../../engine/types';
import { median } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { transitionTable, type TransitionTable, type ZoneVisitRecord } from '../../stats/spatial';
import { kaplanMeier, medianSurvival, type KaplanMeierRow } from '../../stats/survival';
import { DEFAULT_ZONE_CHAIN, SPAWN_POINTS, ZONES, ZONE_IDS, chainMatrix, type ZoneId } from '../../world';

export const N_SESSIONS = 200, SESSION_MEDIAN_MIN = 6, SESSION_LOG_SD = 0.6, SAMPLE_STEP_S = 1, STREAM_WEEK = 1;
export const DEFAULT_SEED_X = 54;
export const ARENA: ZoneId = 'arena', TUNNEL: ZoneId = 'tunel', HOL: ZoneId = 'hol', WORKSHOP: ZoneId = 'warsztat';
export const ZONE_NAME = Object.fromEntries(ZONES.map((z) => [z.id, z.name])) as Record<ZoneId, string>;
export const ARENA_MIN = DEFAULT_ZONE_CHAIN.dwell.arena.min, ARENA_MEAN = DEFAULT_ZONE_CHAIN.dwell.arena.mean;
/** Prawda modelu: mediana = min + (średnia − min) × ln 2. */
export const trueMedian = (min: number, mean: number): number => min + (mean - min) * Math.LN2;
export const TRUE_MEDIAN = trueMedian(ARENA_MIN, ARENA_MEAN);
/** Pułapka 2: w Tunelu gracz idzie dalej w tę samą stronę z tą szansą. */
export const TRAP_KEEP = 0.9;
/** Zadanie (predykcja): krótszy tryb gry. */
export const SHORT_MEDIAN_MIN = 3;

export const STEP_ORDER = ['wizyty', 'tabela', 'diagram', 'czas', 'mediany', 'km', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface WorldOptions {
  sessions: number;
  medianMin: number;
  arenaMean: number;
  /** Szansa „dalej w tę samą stronę” w Tunelu; 0,5 = bez pamięci (wiersz Tunelu z tabeli 2.16). */
  keep: number;
  step: number;
}
export const DEFAULT_WORLD: WorldOptions = { sessions: N_SESSIONS, medianMin: SESSION_MEDIAN_MIN, arenaMean: ARENA_MEAN, keep: 0.5, step: SAMPLE_STEP_S };

const P = chainMatrix(DEFAULT_ZONE_CHAIN);
const IDX = new Map(ZONE_IDS.map((z, i) => [z, i]));

function nextZone(r: Rng, z: ZoneId, prev: ZoneId | null, keep: number): ZoneId {
  if (z === TUNNEL && keep > 0.5 && (prev === HOL || prev === ARENA)) {
    const ahead = prev === HOL ? ARENA : HOL;
    return r.bool(keep) ? ahead : prev;
  }
  const row = P[IDX.get(z)!], u = r.float();
  let acc = 0;
  for (let j = 0; j < row.length; j++) {
    acc += row[j];
    if (u < acc && row[j] > 0) return ZONE_IDS[j];
  }
  let j = row.length - 1;
  while (row[j] === 0) j--;
  return ZONE_IDS[j];
}

/** Jedna sesja: prawdziwe wizyty i długość sesji. */
function trueSession(r: Rng, o: WorldOptions): { visits: Array<{ zone: ZoneId; enter: number; exit: number }>; end: number } {
  const end = o.medianMin * 60 * Math.exp(SESSION_LOG_SD * r.normal());
  let z = SPAWN_POINTS[r.int(0, SPAWN_POINTS.length - 1)].zone, prev: ZoneId | null = null, t = 0;
  const visits: Array<{ zone: ZoneId; enter: number; exit: number }> = [];
  for (;;) {
    const d = z === ARENA ? { min: ARENA_MIN, mean: o.arenaMean } : DEFAULT_ZONE_CHAIN.dwell[z];
    const exit = t + d.min - Math.log(1 - r.float()) * (d.mean - d.min);
    if (exit >= end) { visits.push({ zone: z, enter: t, exit: end }); break; }
    visits.push({ zone: z, enter: t, exit });
    const nz = nextZone(r, z, prev, o.keep);
    prev = z; z = nz; t = exit;
  }
  return { visits, end };
}

/**
 * Wizyty widziane w zapisie co `step` s (to samo, co zoneVisitsFromSamples na próbkach w chwilach k × step < koniec,
 * z końcem sesji zapisanym w chwili następnej, już niezrobionej próbki — wszystkie czasy są wielokrotnościami kroku).
 */
export function observeVisits(visits: ReadonlyArray<{ zone: ZoneId; enter: number; exit: number }>, trueEnd: number, step: number): ZoneVisitRecord[] {
  const end = sessionEndOnGrid(trueEnd, step);
  const obs: Array<{ zone: ZoneId; enter: number }> = [];
  for (const v of visits) {
    const first = Math.ceil(v.enter / step - 1e-9) * step + 0;   // + 0: bez „−0”
    if (first >= v.exit) continue;                                  // żadna próbka nie trafiła w tę wizytę
    if (obs.length > 0 && obs[obs.length - 1].zone === v.zone) continue; // sklejenie z poprzednią
    obs.push({ zone: v.zone, enter: first });
  }
  return obs.map((v, i) => {
    const last = i === obs.length - 1, exit = last ? end : obs[i + 1].enter;
    return { zone: v.zone, enter: v.enter, exit, duration: exit - v.enter, censored: last };
  });
}

export const sessionEndOnGrid = (end: number, step: number): number => Math.ceil(end / step - 1e-9) * step + 0;

export interface Week { visits: ZoneVisitRecord[][]; ends: number[]; truth: Array<Array<{ zone: ZoneId; enter: number; exit: number }>> }

export function simulateWeek(rng: Rng, o: WorldOptions): Week {
  const visits: ZoneVisitRecord[][] = [], ends: number[] = [], truth: Week['truth'] = [];
  for (let s = 0; s < o.sessions; s++) {
    const ts = trueSession(rng.fork(), o);
    truth.push(ts.visits); ends.push(ts.end); visits.push(observeVisits(ts.visits, ts.end, o.step));
  }
  return { visits, ends, truth };
}
export const drawWeek = (env: Env, o: WorldOptions = DEFAULT_WORLD): Week => simulateWeek(env.rng(STREAM_WEEK), o);

// ───────────────────────────── analiza ─────────────────────────────

export interface Dwell {
  times: number[]; events: number[]; n: number; censored: number;
  naive: number; dropped: number; km: number; lower: number; upper: number; rows: KaplanMeierRow[];
}
export function dwellOf(visits: readonly (readonly ZoneVisitRecord[])[], zone: ZoneId): Dwell {
  const times: number[] = [], events: number[] = [];
  for (const vs of visits) for (const v of vs) if (v.zone === zone) { times.push(v.duration); events.push(v.censored ? 0 : 1); }
  const done = times.filter((_, i) => events[i] === 1), n = times.length;
  if (n === 0) return { times, events, n, censored: 0, naive: NaN, dropped: NaN, km: NaN, lower: NaN, upper: NaN, rows: [] };
  const q = medianSurvival(times, events);
  return { times, events, n, censored: n - done.length, naive: median(times), dropped: done.length ? median(done) : NaN,
    km: q.time, lower: q.lower, upper: q.upper, rows: kaplanMeier(times, events).rows };
}

export const flowTable = (visits: readonly (readonly ZoneVisitRecord[])[]): TransitionTable =>
  transitionTable(visits.map((vs) => vs.map((v) => v.zone)), ZONE_IDS);
export const flowCount = (t: TransitionTable, a: ZoneId, b: ZoneId): number => t.counts[IDX.get(a)!][IDX.get(b)!];
export const exitsFrom = (t: TransitionTable, a: ZoneId): number => t.counts[IDX.get(a)!].reduce((x, y) => x + y, 0);

/** Łączny czas (s) w każdej strefie, w kolejności ZONE_IDS (urwane wizyty do chwili urwania). */
export function zoneTimes(visits: readonly (readonly ZoneVisitRecord[])[]): number[] {
  const out = ZONE_IDS.map(() => 0);
  for (const vs of visits) for (const v of vs) out[IDX.get(v.zone as ZoneId)!] += v.duration;
  return out;
}

/** Tabela drugiego rzędu dla Tunelu: [skąd przyszedł: Hol, Arena] × [dokąd idzie: Hol, Arena]. */
export function tunnelMemory(visits: readonly (readonly ZoneVisitRecord[])[]): { hol: [number, number]; arena: [number, number] } {
  const out = { hol: [0, 0] as [number, number], arena: [0, 0] as [number, number] };
  for (const vs of visits) for (let i = 1; i + 1 < vs.length; i++) {
    if (vs[i].zone !== TUNNEL) continue;
    const a = vs[i - 1].zone, c = vs[i + 1].zone;
    if ((a === HOL || a === ARENA) && (c === HOL || c === ARENA)) out[a === HOL ? 'hol' : 'arena'][c === HOL ? 0 : 1]++;
  }
  return out;
}

// ───────────────────────────── łuki i predykcje ─────────────────────────────

/** Wszystkie kierunki przejść między sąsiadami (12 łuków). */
export const ARCS: Array<[ZoneId, ZoneId]> = ZONE_IDS.flatMap((a) => ZONE_IDS.filter((b) => P[IDX.get(a)!][IDX.get(b)!] > 0 || P[IDX.get(b)!][IDX.get(a)!] > 0).map((b) => [a, b] as [ZoneId, ZoneId]));

export const ARC_OPTIONS: Array<{ id: string; arcs: Array<[ZoneId, ZoneId]> }> = [
  { id: 'hol-galeria', arcs: [[HOL, 'galeria']] },
  { id: 'tunel-arena', arcs: [[TUNNEL, ARENA], [ARENA, TUNNEL]] },
  { id: 'warsztat-arena', arcs: [[WORKSHOP, ARENA]] },
];
const optionMax = (t: TransitionTable, id: string): number => Math.max(...ARC_OPTIONS.find((o) => o.id === id)!.arcs.map(([a, b]) => flowCount(t, a, b)));
/** Opcje z najgrubszym łukiem (wszystkie przy remisie). */
export function bestArcOptions(t: TransitionTable): string[] {
  const best = Math.max(...ARC_OPTIONS.map((o) => optionMax(t, o.id)));
  return ARC_OPTIONS.filter((o) => optionMax(t, o.id) === best).map((o) => o.id);
}
/** Łuki o największej liczbie przejść (wszystkie przy remisie). */
export function topArcs(t: TransitionTable): Array<[ZoneId, ZoneId]> {
  const best = Math.max(...ARCS.map(([a, b]) => flowCount(t, a, b)));
  return ARCS.filter(([a, b]) => flowCount(t, a, b) === best);
}

/** Ocena zgadywanej mediany: trafione ±4 s od prawdy; zgadnięcie bliższe którejś prostej mediany — zawsze „daleko”. */
export function medianVerdict(g: number, d: Dwell): 'trafione' | 'blisko' | 'daleko' {
  const dist = Math.abs(g - TRUE_MEDIAN);
  if (dist <= 4) return 'trafione';
  if (Math.abs(g - d.naive) < dist || Math.abs(g - d.dropped) < dist) return 'daleko';
  return dist <= 8 ? 'blisko' : 'daleko';
}

/** Przykładowa sesja do kroku 1: pierwsza z 3–7 wizytami i zakończoną wizytą w Arenie. */
export function exampleSession(visits: readonly (readonly ZoneVisitRecord[])[]): number {
  const k = visits.findIndex((vs) => vs.length >= 3 && vs.length <= 7 && vs.some((v) => v.zone === ARENA && !v.censored));
  return k >= 0 ? k : 0;
}
