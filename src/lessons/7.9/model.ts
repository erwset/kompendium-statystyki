/**
 * Lekcja 7.9 — ogród rozwidlających się ścieżek. Stałe i czyste obliczenia (bez tekstów).
 *
 * Tydzień przed i tydzień po w Arenie (`generateBeforeAfter`, efekt buildu 0). Ścieżka analizy =
 * miara × podgrupa sprzętu × okno dni; na każdej ścieżce test permutacyjny dwustronny.
 *
 * Jak liczymy szybko: wszystkie ścieżki tygodnia korzystają z TYCH SAMYCH tasowań — tasujemy
 * etykiety przed/po całego tygodnia (liczebności grup zostają), a miarę liczymy w podgrupie.
 * To poprawny test permutacyjny dla każdej ścieżki (przy braku efektu sesje są wymienne razem
 * ze sprzętem i dniem). Podgrupa ma posortowane sesje, więc jedno przejście po niej daje
 * posortowane wartości obu grup: średnia, mediana, p95 i odsetek wolnych sesji bez sortowania.
 */
import type { Env } from '../../engine/types';
import { drawSplit, pValueFromCount, tieTolerance } from '../../stats/permutation';
import type { Rng } from '../../stats/rng';
import { ZONES, generateBeforeAfter, isWeekend, type ZoneId } from '../../world';

export const PER_GROUP = 120;
export const ALPHA = 0.05;
export const SLOW_MS = 25;
export const MIN_GROUP = 3;
export const RESAMPLES_TREE = 200;
export const RESAMPLES_SIM = 100;
export const WEEKS = 200;
/** Wartość p ze zdania raportu w pytaniu lekcji (scenariusz, nie wynik). */
export const REPORT_P = 0.03;
/** Liczba sektorów z lekcji 7.8. */
export const SECTORS_7_8 = 60;
/** Ziarno: „p95 / słaby / weekend” ma p między 0,02 a 0,04 i jako jedyna z 48 ścieżek p < 0,05; ścieżka główna p > 0,3. */
export const DEFAULT_SEED_79 = 505;
/**
 * Kotwice offline (15 ziaren × 200 tygodni = 3 000 tygodni bez efektu, ta sama metoda co w lekcji,
 * 100 tasowań): szansa, że choć jedna z k ścieżek da p < 0,05, i średnia liczba „istotnych” z 48.
 */
export const ANCHOR_RATES = [
  { k: 1, rate: 0.05 },
  { k: 4, rate: 0.12 },
  { k: 16, rate: 0.37 },
  { k: 48, rate: 0.65 },
] as const;
export const ANCHOR_AVG_FINDS = 2.1;

export const STREAM_WEEK = 1;
export const STREAM_PERM = 2;
export const STREAM_SIM = 3;
export const STREAM_NEW = 4;

export const MEASURES = [
  { id: 'mean', name: 'średnia' },
  { id: 'median', name: 'mediana' },
  { id: 'p95', name: 'p95' },
  { id: 'slow', name: `odsetek > ${SLOW_MS} ms` },
] as const;
export const HARDWARE = [
  { id: 'all', name: 'wszystkie' },
  { id: 'slaby', name: 'słaby' },
  { id: 'sredni', name: 'średni' },
  { id: 'mocny', name: 'mocny' },
] as const;
export const WINDOWS = [
  { id: 'tydzien', name: 'cały tydzień' },
  { id: 'robocze', name: 'dni robocze' },
  { id: 'weekend', name: 'weekend' },
] as const;
export const NM = MEASURES.length, NH = HARDWARE.length, NW = WINDOWS.length;
export const PATHS = NM * NH * NW;
export const pathIndex = (m: number, h: number, w: number): number => (m * NH + h) * NW + w;
export const pathParts = (k: number): [number, number, number] => [Math.floor(k / (NH * NW)), Math.floor(k / NW) % NH, k % NW];
export const MAIN = pathIndex(0, 0, 0);
export const TARGET = pathIndex(2, 1, 2);
export const pathName = (k: number): string => {
  const [m, h, w] = pathParts(k);
  return `${MEASURES[m].name} / ${HARDWARE[h].name} / ${WINDOWS[w].name}`;
};

/** Etapy drzewa: 1 = jedna ścieżka, 2 = miary, 3 = × sprzęt, 4 = × okna. */
export type Stage = 0 | 1 | 2 | 3 | 4;
export const STAGE_COUNTS = [0, 1, NM, NM * NH, PATHS] as const;
export function inStage(k: number, stage: Stage): boolean {
  const [m, h, w] = pathParts(k);
  if (stage >= 4) return true;
  if (stage === 3) return w === 0;
  if (stage === 2) return w === 0 && h === 0;
  if (stage === 1) return m === 0 && h === 0 && w === 0;
  return false;
}
export const stagePaths = (stage: Stage): number[] => Array.from({ length: PATHS }, (_, k) => k).filter((k) => inStage(k, stage));

/** Zadanie 1: opcje w raporcie zespołu (strefy: sześć + cała Stacja). */
export const REPORT_OPTIONS = { measures: 4, hardware: 4, windows: 3, zones: ZONES.length + 1 };
export const reportPaths = (): number => REPORT_OPTIONS.measures * REPORT_OPTIONS.hardware * REPORT_OPTIONS.windows * REPORT_OPTIONS.zones;

export const independentChance = (k: number, alpha = ALPHA): number => 1 - (1 - alpha) ** k;
export const bonferroni = (k: number, alpha = ALPHA): number => alpha / k;

// ───────────────────────────── dane i test ─────────────────────────────

export interface WeekData {
  values: Float64Array;
  /** 0 = przed, 1 = po. */
  group: Uint8Array;
  hardware: Uint8Array;
  weekend: Uint8Array;
  perGroup: number;
}

export function drawWeek(rng: Rng, perGroup = PER_GROUP, effectMs = 0, zone: ZoneId = 'arena'): WeekData {
  const d = generateBeforeAfter({ zone, sessionsPerGroup: perGroup, buildEffectMs: -effectMs }, rng);
  return { values: d.frameMs, group: d.group, hardware: d.hardware, weekend: Uint8Array.from(d.weekday, (w) => (isWeekend(w) ? 1 : 0)), perGroup };
}

/** Miary jednej podgrupy dla obu grup: [średnia, mediana, p95, odsetek wolnych]. */
export interface Measures { before: number[]; after: number[]; nBefore: number; nAfter: number }

const pct = (buf: Float64Array, n: number, p: number): number => {
  if (n === 0) return NaN;
  const pos = ((n - 1) * p) / 100, l = Math.floor(pos), f = pos - l;
  return f === 0 ? buf[l] : buf[l] + (buf[l + 1] - buf[l]) * f;
};

/** Podgrupa: numery sesji i ich wartości, rosnąco; `fast` = ile sesji ma czas ≤ SLOW_MS (stoją na początku). */
interface Sub { idx: Int32Array; vals: Float64Array; fast: number }
function subgroups(w: WeekData): Sub[] {
  const n = w.values.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => w.values[a] - w.values[b] || a - b);
  const out: Sub[] = [];
  for (let h = 0; h < NH; h++) for (let win = 0; win < NW; win++) {
    const idx = Int32Array.from(order.filter((i) => (h === 0 || w.hardware[i] === h - 1) && (win === 0 || (win === 1 ? w.weekend[i] === 0 : w.weekend[i] === 1))));
    const vals = Float64Array.from(idx, (i) => w.values[i]);
    out.push({ idx, vals, fast: vals.filter((v) => v <= SLOW_MS).length });
  }
  return out;
}

const bufB = new Float64Array(4096), bufA = new Float64Array(4096);
/** Jedno przejście po posortowanej podgrupie: miary obu grup przy etykietach `lab` (1 = po). */
function measure(sub: Sub, lab: Uint8Array, out: Measures): void {
  // bez rozgałęzień: wartość trafia do obu buforów, licznik rośnie tylko w jej grupie
  let nb = 0, na = 0, sa = 0, total = 0, naFast = 0;
  const idx = sub.idx, vals = sub.vals, len = idx.length, fast = sub.fast;
  for (let j = 0; j < len; j++) {
    const v = vals[j], a = lab[idx[j]];
    bufA[na] = v; bufB[nb] = v;
    na += a; nb += 1 - a; sa += v * a; total += v;
    if (j === fast - 1) naFast = na;
  }
  const sb = total - sa, slowA = na - naFast, slowB = len - fast - slowA;
  out.nBefore = nb; out.nAfter = na;
  out.before[0] = nb ? sb / nb : NaN; out.after[0] = na ? sa / na : NaN;
  out.before[1] = pct(bufB, nb, 50); out.after[1] = pct(bufA, na, 50);
  out.before[2] = pct(bufB, nb, 95); out.after[2] = pct(bufA, na, 95);
  out.before[3] = nb ? slowB / nb : NaN; out.after[3] = na ? slowA / na : NaN;
}

export interface WeekTest {
  /** Wartość p każdej ścieżki; NaN = za mało sesji w którejś grupie. */
  p: Float64Array;
  /** Różnica po − przed na każdej ścieżce (ms albo ułamek dla odsetka). */
  diff: Float64Array;
  /** Liczba sesji przed i po w podgrupie ścieżki. */
  nBefore: Int32Array;
  nAfter: Int32Array;
}

/**
 * Test permutacyjny na wszystkich 48 ścieżkach naraz (te same tasowania dla wszystkich).
 * `sideAfterData`: strona testu wybrana po danych — liczymy tylko tasowania po stronie wyniku.
 */
export function testWeek(w: WeekData, resamples: number, rng: Rng, sideAfterData = false): WeekTest {
  const subs = subgroups(w);
  const n = w.values.length;
  const res: WeekTest = { p: new Float64Array(PATHS), diff: new Float64Array(PATHS), nBefore: new Int32Array(PATHS), nAfter: new Int32Array(PATHS) };
  const tol = new Float64Array(PATHS), extreme = new Int32Array(PATHS);
  const ms: Measures = { before: [0, 0, 0, 0], after: [0, 0, 0, 0], nBefore: 0, nAfter: 0 };
  for (let s = 0; s < subs.length; s++) {
    measure(subs[s], w.group, ms);
    for (let m = 0; m < NM; m++) {
      const k = m * NH * NW + s;
      res.diff[k] = ms.after[m] - ms.before[m];
      res.nBefore[k] = ms.nBefore; res.nAfter[k] = ms.nAfter;
      tol[k] = tieTolerance(res.diff[k], Math.max(Math.abs(ms.before[m]), Math.abs(ms.after[m])));
    }
  }
  const order = new Int32Array(n), lab = new Uint8Array(n);
  for (let r = 0; r < resamples; r++) {
    drawSplit(order, w.perGroup, rng);
    lab.fill(1);
    for (let i = 0; i < w.perGroup; i++) lab[order[i]] = 0;
    for (let s = 0; s < subs.length; s++) {
      measure(subs[s], lab, ms);
      for (let m = 0; m < NM; m++) {
        const k = m * NH * NW + s, d = ms.after[m] - ms.before[m], o = res.diff[k];
        if (Number.isNaN(d)) { extreme[k]++; continue; }
        if (!sideAfterData) { if (Math.abs(d) >= Math.abs(o) - tol[k]) extreme[k]++; }
        else if (o < 0 ? d <= o + tol[k] : d >= o - tol[k]) extreme[k]++;
      }
    }
  }
  for (let k = 0; k < PATHS; k++) {
    res.p[k] = res.nBefore[k] < MIN_GROUP || res.nAfter[k] < MIN_GROUP ? NaN : pValueFromCount(extreme[k], resamples);
  }
  return res;
}

// ───────────────────────────── tydzień lekcji ─────────────────────────────

const weekCache = new Map<number, { data: WeekData; test: WeekTest }>();
/** Tydzień z kroków 1–4 (200 tasowań) — liczony raz na ziarno. */
export function lessonWeek(env: Env): { data: WeekData; test: WeekTest } {
  const hit = weekCache.get(env.seed);
  if (hit) return hit;
  const data = drawWeek(env.rng(STREAM_WEEK));
  const out = { data, test: testWeek(data, RESAMPLES_TREE, env.rng(STREAM_PERM)) };
  if (weekCache.size > 24) weekCache.delete(weekCache.keys().next().value as number);
  weekCache.set(env.seed, out);
  return out;
}

/** Nowy tydzień numer `j` (1, 2, …) — świeże dane z tego samego świata bez efektu. */
export function newWeek(env: Env, j: number): WeekTest {
  const master = env.rng(STREAM_NEW);
  let r = master.fork();
  for (let i = 1; i < j; i++) r = master.fork();
  return testWeek(drawWeek(r.fork()), RESAMPLES_TREE, r.fork());
}

// ───────────────────────────── symulacja wielu tygodni ─────────────────────────────

export interface SimConfig {
  perGroup: number;
  effectMs: number;
  zones: ZoneId[];
  sideAfterData: boolean;
  resamples: number;
}
export const DEFAULT_SIM: SimConfig = { perGroup: PER_GROUP, effectMs: 0, zones: ['arena'], sideAfterData: false, resamples: RESAMPLES_SIM };

/** Wynik symulacji: p[tydzień × (strefy × 48) + ścieżka]. */
export interface SimResult { weeks: number; perWeek: number; p: Float64Array }

/** Symulacja tygodni porcjami (do paska postępu). Tydzień j ma własne strumienie. */
export function* simulateWeeks(env: Env, cfg: SimConfig, weeks = WEEKS, chunk = 10): Generator<SimResult, SimResult, void> {
  const perWeek = cfg.zones.length * PATHS;
  const p = new Float64Array(weeks * perWeek);
  const master = env.rng(STREAM_SIM);
  for (let j = 0; j < weeks; j++) {
    const r = master.fork();
    cfg.zones.forEach((zone, z) => {
      const t = testWeek(drawWeek(r.fork(), cfg.perGroup, cfg.effectMs, zone), cfg.resamples, r.fork(), cfg.sideAfterData);
      p.set(t.p, j * perWeek + z * PATHS);
    });
    if ((j + 1) % chunk === 0 && j + 1 < weeks) yield { weeks: j + 1, perWeek, p: p.slice(0, (j + 1) * perWeek) };
  }
  return { weeks, perWeek, p };
}

const simCache = new Map<number, SimResult>();
/** 200 tygodni bez efektu przy ustawieniach kroków (liczone raz na ziarno). */
export function lessonSim(env: Env): SimResult {
  const hit = simCache.get(env.seed);
  if (hit) return hit;
  const g = simulateWeeks(env, DEFAULT_SIM);
  let s = g.next();
  while (!s.done) s = g.next();
  if (simCache.size > 24) simCache.delete(simCache.keys().next().value as number);
  simCache.set(env.seed, s.value);
  return s.value;
}

/** Ile tygodni miało choć jedną z wybranych ścieżek z p < próg (NaN się nie liczy). */
export function weeksWithFind(sim: SimResult, paths: readonly number[], threshold = ALPHA): number {
  let c = 0;
  for (let j = 0; j < sim.weeks; j++) if (paths.some((k) => sim.p[j * sim.perWeek + k] < threshold)) c++;
  return c;
}
/** Ile ścieżek (spośród wybranych) dało p < próg, zsumowane po tygodniach. */
export function findsTotal(sim: SimResult, paths: readonly number[], threshold = ALPHA): number {
  let c = 0;
  for (let j = 0; j < sim.weeks; j++) for (const k of paths) if (sim.p[j * sim.perWeek + k] < threshold) c++;
  return c;
}
/** Czy tydzień j ma „odkrycie” na którejś z wybranych ścieżek. */
export const weekHasFind = (sim: SimResult, j: number, paths: readonly number[], threshold = ALPHA): boolean =>
  paths.some((k) => sim.p[j * sim.perWeek + k] < threshold);

/** Najmniejsze p wśród ścieżek (wszystkie najmniejsze przy remisie); pusta lista, gdy brak ważnych. */
export function smallest(p: Float64Array, paths: readonly number[]): { p: number; paths: number[] } {
  let best = Infinity;
  for (const k of paths) if (p[k] < best) best = p[k];
  return { p: best, paths: Number.isFinite(best) ? paths.filter((k) => p[k] === best) : [] };
}

export const checkedPaths = (p: Float64Array, paths: readonly number[]): number[] => paths.filter((k) => !Number.isNaN(p[k]));

// ───────────────────────────── oceny predykcji ─────────────────────────────

/** Krok 5: odsetek tygodni z odkryciem (w punktach procentowych). Pomyłki 5% i 91% zawsze „daleko”. */
export function verdictFind(guessPct: number, truthPct: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(guessPct - ALPHA * 100) <= 3 || Math.abs(guessPct - independentChance(PATHS) * 100) <= 3) return 'daleko';
  const d = Math.abs(guessPct - truthPct);
  return d <= 8 ? 'trafione' : d <= 16 ? 'blisko' : 'daleko';
}

/** Zadanie 2: cztery miary. Trafione 8–17%; pomyłki 5% i 19% zawsze „daleko”. */
export function verdictFour(guessPct: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(guessPct - ALPHA * 100) <= 1.5 || Math.abs(guessPct - independentChance(NM) * 100) <= 1.5) return 'daleko';
  if (guessPct >= 8 && guessPct <= 17) return 'trafione';
  return (guessPct > 6.5 && guessPct < 8) || (guessPct > 17 && guessPct < 24) ? 'blisko' : 'daleko';
}
