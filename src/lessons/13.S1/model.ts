/**
 * Lekcja 13.S1 — model. Generator dzienny dzień × strefa × klasa sprzętu (jak w części 11): Arena 600 sesji/dzień,
 * Hol 400, po 4 pełne tygodnie przed i po wdrożeniu buildu 1.5 (dzień 0 = poniedziałek). Średnia klasy w dniu =
 * czas klasy + trend + rytm tygodnia + szum dnia Stacji + szum dnia strefy + build (Arena, od dnia 0) + szum sesji / √liczba sesji.
 * Analizy (naiwnie, skład, przerwany szereg, różnica w różnicach, sprawdziany) liczone gotowymi funkcjami z src/stats.
 */
import type { Env } from '../../engine/types';
import { diffInDiff, diffInDiffPlacebo, interruptedTimeSeries, parallelTrends } from '../../stats/causal';
import { mean } from '../../stats/describe';
import { normalQuantile, normalSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, generateSeries, zoneFrameMs } from '../../world';

export type Triple = [number, number, number];
export const STREAM_WORLD = 1, STREAM_COVER = 2, DEFAULT_SEED_S1 = 192;
export const WEEK = 7, WEEKS = 4, HAC_LAG = 3, LEVEL = 0.95;
export const SESSIONS_ARENA = 600, SESSIONS_HOL = 400;
export const SHARES_BEFORE: Triple = [HARDWARE_SHARES[0], HARDWARE_SHARES[1], HARDWARE_SHARES[2]];
export const STRONG_AFTER = 0.4;
export const ARENA_MS: Triple = [zoneFrameMs('arena', 0), zoneFrameMs('arena', 1), zoneFrameMs('arena', 2)];
export const HOL_MS: Triple = [15, 12.5, 10.5];
export const TREND = -0.02, BUILD = -0.8, SESSION_SD = 4, STATION_SD = 0.3, ZONE_SD = 0.15, NOISE_PHI = 0.5;
export const LOAD_S = 6, LOAD_SD = 0.2;              // metryka placebo: czas ładowania Areny [s]
export const PILOT = { perGroup: 40, effect: -1.8, p: 0.04 };   // cytat z lekcji 7.1 (inny generator)
export const CLASS_NAMES: readonly string[] = ['słaby', 'średni', 'mocny'];
export const COVER_WORLDS = 100;

export const STEP_ORDER = ['naiwnie', 'zagrozenia', 'sklad', 'szereg', 'hol', 'sprawdziany', 'wniosek'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface WorldConfig {
  build: number;          // efekt buildu [ms], tylko Arena
  trend: number;          // trend [ms/dzień]
  strongAfter: number;    // udział mocnego sprzętu po (słaby maleje o tyle samo)
  trendArenaOnly: boolean;
  holPromoOther: boolean; // Hol dostaje promocję w połowie tempa
  weeks: number;          // długość każdego okna w tygodniach
}
export const BASE_CONFIG: WorldConfig = { build: BUILD, trend: TREND, strongAfter: STRONG_AFTER, trendArenaOnly: false, holPromoOther: false, weeks: WEEKS };

export const sharesAfter = (strong: number): Triple => [SHARES_BEFORE[0] - (strong - SHARES_BEFORE[2]), SHARES_BEFORE[1], strong];
export const holSharesAfter = (cfg: WorldConfig): Triple => sharesAfter(cfg.holPromoOther ? SHARES_BEFORE[2] + (cfg.strongAfter - SHARES_BEFORE[2]) / 2 : cfg.strongAfter);
/** Zaokrąglenie „od zera” z zapasem na błąd zapisu binarnego (0,125 → 0,13), jak przy sprawdzaniu działań. */
export const roundTo = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
export const r2 = (x: number): number => roundTo(x, 2);
export const r3 = (x: number): number => roundTo(x, 3);
const dot = (w: readonly number[], v: readonly number[]): number => w[0] * v[0] + w[1] * v[1] + w[2] * v[2];

export interface ZoneData { m: Triple[]; n: Triple[]; raw: number[]; adj: number[] }
export interface World { cfg: WorldConfig; days: number; t0: number; arena: ZoneData; hol: ZoneData; load: number[] }

/** Jeden świat. Losowość nie zależy od efektu, trendu ani składu — tylko od ziarna i długości okien. */
export function generateWorld(cfg: WorldConfig, rng: Rng): World {
  const t0 = cfg.weeks * WEEK, days = 2 * t0;
  const series = (sd: number, weekly: number, level: number, r: Rng): number[] =>
    Array.from(generateSeries({ granularity: 'day', points: days, startWeekday: 0, level, trendPerDay: 0, weeklyAmplitude: weekly, noiseSd: sd, noiseAutocorrelation: NOISE_PHI }, r).value);
  const station = series(STATION_SD, 1, 0, rng.fork(1));
  const zoneNoise = [series(ZONE_SD, 0, 0, rng.fork(2)), series(ZONE_SD, 0, 0, rng.fork(3))];
  const rc = rng.fork(4);
  const load = series(LOAD_SD, 0, LOAD_S, rng.fork(5));
  const zone = (z: 0 | 1): ZoneData => {
    const ms = z === 0 ? ARENA_MS : HOL_MS, N = z === 0 ? SESSIONS_ARENA : SESSIONS_HOL;
    const after = z === 0 ? sharesAfter(cfg.strongAfter) : holSharesAfter(cfg);
    const tr = z === 1 && cfg.trendArenaOnly ? 0 : cfg.trend;
    const m: Triple[] = [], n: Triple[] = [], raw: number[] = [], adj: number[] = [];
    for (let t = 0; t < days; t++) {
      const sh = t < t0 ? SHARES_BEFORE : after;
      const cnt = sh.map((s) => Math.round(N * s)) as Triple;
      const common = tr * (t - (t0 - 1) / 2) + station[t] + zoneNoise[z][t] + (z === 0 && t >= t0 ? cfg.build : 0);
      const row = ms.map((v, k) => v + common + rc.normal(0, SESSION_SD / Math.sqrt(Math.max(1, cnt[k])))) as Triple;
      m.push(row); n.push(cnt);
      raw.push(dot(cnt, row) / (cnt[0] + cnt[1] + cnt[2]));
      adj.push(dot(SHARES_BEFORE, row));
    }
    return { m, n, raw, adj };
  };
  return { cfg, days, t0, arena: zone(0), hol: zone(1), load };
}

export function drawWorld(env: Env, cfg: WorldConfig = BASE_CONFIG): World {
  return generateWorld(cfg, env.rng(STREAM_WORLD));
}

/** Wartości oczekiwane (bez szumu) — wodospad i „prawda”. */
export interface Truth { compA: number; compH: number; trendA: number; trendH: number; build: number; naiveA: number; naiveH: number; adjA: number; adjH: number; didAdj: number; didRaw: number }
export function truthOf(cfg: WorldConfig): Truth {
  const t0 = cfg.weeks * WEEK;
  const compA = dot(sharesAfter(cfg.strongAfter), ARENA_MS) - dot(SHARES_BEFORE, ARENA_MS);
  const compH = dot(holSharesAfter(cfg), HOL_MS) - dot(SHARES_BEFORE, HOL_MS);
  const trendA = cfg.trend * t0, trendH = (cfg.trendArenaOnly ? 0 : cfg.trend) * t0;
  const naiveA = compA + trendA + cfg.build, naiveH = compH + trendH;
  return { compA, compH, trendA, trendH, build: cfg.build, naiveA, naiveH, adjA: trendA + cfg.build, adjH: trendH, didAdj: trendA + cfg.build - trendH, didRaw: naiveA - naiveH };
}
/** Szereg oczekiwany Areny w składzie sprzed BEZ buildu (prawda o świecie bez zmiany, bez rytmu tygodnia). */
export function arenaNoBuildTruth(cfg: WorldConfig): number[] {
  const t0 = cfg.weeks * WEEK, base = dot(SHARES_BEFORE, ARENA_MS);
  return Array.from({ length: 2 * t0 }, (_, t) => base + cfg.trend * (t - (t0 - 1) / 2));
}

export interface Interval { est: number; lower: number; upper: number; se: number }
export interface Analysis {
  t0: number; nBefore: number; nAfter: number;
  before: number; after: number; naive: number;                     // zaokrąglone do 0,01 (naive z pokazanych)
  sdBefore: number; sdAfter: number; se: number; z: number; p: number; naiveCI: [number, number];
  daySe: number; honestSe: number; honestZ: number;                  // błąd z szumu dni (bez losowania), uczciwy błąd i odległość w nim (0,001)
  classAfter: Triple; std: number; adjChange: number; lift: number;  // skład (0,01)
  holBefore: number; holAfter: number; holNaive: number; holClassAfter: Triple; holStd: number; holAdj: number;
  did: number; didRaw: number; didCI: Interval;                       // did z pokazanych liczb, przedział z funkcji
  its: Interval; itsLine: number[]; preSlope: number; trendWindow: number;
  parallel: Interval;
  fake: Interval & { gapBefore: number; gapAfter: number }; fakeDay: number;
  load: Interval;
}

function periodMean(xs: readonly number[], a: number, b: number): number { let s = 0; for (let i = a; i < b; i++) s += xs[i]; return s / (b - a); }
function classMeans(z: ZoneData, a: number, b: number): Triple {
  return [0, 1, 2].map((k) => { let s = 0; for (let t = a; t < b; t++) s += z.m[t][k]; return s / (b - a); }) as Triple;
}
/** Rozrzut pojedynczych sesji w okresie: wewnątrz komórki (szum sesji) + rozrzut średnich komórek wokół średniej okresu. */
function sessionVar(z: ZoneData, a: number, b: number): { v: number; n: number; m: number } {
  let n = 0, s = 0;
  for (let t = a; t < b; t++) for (let k = 0; k < 3; k++) { n += z.n[t][k]; s += z.n[t][k] * z.m[t][k]; }
  const m = s / n;
  let v = 0;
  for (let t = a; t < b; t++) for (let k = 0; k < 3; k++) v += z.n[t][k] * (SESSION_SD ** 2 + (z.m[t][k] - m) ** 2);
  return { v: v / n, n, m };
}
const iv = (row: { estimate: number; lower: number; upper: number; standardError: number }): Interval => ({ est: row.estimate, lower: row.lower, upper: row.upper, se: row.standardError });

/**
 * Błąd różnicy średnich dwóch okien po t0 dni, jaki daje sam wspólny szum dnia (Stacja + strefa, pamięć NOISE_PHI),
 * bez losowania: sesje jednego dnia dzielą ten szum, więc zmniejsza go liczba dni, nie liczba sesji.
 * Wariancja = suma po parach dni (waga × waga × kowariancja), waga ±1/t0, kowariancja = wariancja × φ^odstęp.
 */
export function dayNoiseSe(t0: number): number {
  const v0 = STATION_SD ** 2 + ZONE_SD ** 2, w = (t: number): number => (t >= t0 ? 1 : -1) / t0;
  let v = 0;
  for (let i = 0; i < 2 * t0; i++) for (let j = 0; j < 2 * t0; j++) v += w(i) * w(j) * v0 * NOISE_PHI ** Math.abs(i - j);
  return Math.sqrt(v);
}
const DAY_SE_CACHE = new Map<number, number>();
const daySeOf = (t0: number): number => { let v = DAY_SE_CACHE.get(t0); if (v === undefined) DAY_SE_CACHE.set(t0, (v = r3(dayNoiseSe(t0)))); return v; };

const CACHE = new WeakMap<World, Analysis>();
export function analyze(w: World): Analysis {
  const hit = CACHE.get(w);
  if (hit) return hit;
  const { t0, days, arena, hol } = w;
  const vb = sessionVar(arena, 0, t0), va = sessionVar(arena, t0, days);
  const before = r2(vb.m), after = r2(va.m), naive = r2(after - before);
  const sdBefore = roundTo(Math.sqrt(vb.v), 1), sdAfter = roundTo(Math.sqrt(va.v), 1);
  const se = r3(Math.sqrt(sdBefore ** 2 / vb.n + sdAfter ** 2 / va.n));
  const z = roundTo(Math.abs(naive) / se, 0);
  const p = 2 * normalSf(Math.abs(naive) / se), crit = normalQuantile(0.5 + LEVEL / 2);
  const daySe = daySeOf(t0), honestSe = r3(Math.sqrt(se ** 2 + daySe ** 2)), honestZ = roundTo(Math.abs(naive) / honestSe, 0);
  const classAfter = classMeans(arena, t0, days).map(r2) as Triple;
  const std = r2(dot(SHARES_BEFORE, classAfter)), adjChange = r2(std - before);
  const hb = sessionVar(hol, 0, t0), ha = sessionVar(hol, t0, days);
  const holBefore = r2(hb.m), holAfter = r2(ha.m), holNaive = r2(holAfter - holBefore);
  const holClassAfter = classMeans(hol, t0, days).map(r2) as Triple;
  const holStd = r2(dot(SHARES_BEFORE, holClassAfter)), holAdj = r2(holStd - holBefore);
  const d = diffInDiff(arena.adj, hol.adj, t0, { hacLag: HAC_LAG, level: LEVEL });
  const itsFit = interruptedTimeSeries(arena.adj, t0, { seasonPeriod: WEEK, hacLag: HAC_LAG, level: LEVEL });
  const pt = parallelTrends(arena.adj, hol.adj, t0, LEVEL);
  const fakeT0 = t0 / 2;
  const f = diffInDiffPlacebo(arena.adj, hol.adj, t0, fakeT0, { hacLag: HAC_LAG, level: LEVEL });
  const gapBefore = r2(f.treatedBefore - f.controlBefore), gapAfter = r2(f.treatedAfter - f.controlAfter);
  const loadFit = interruptedTimeSeries(w.load, t0, { seasonPeriod: WEEK, hacLag: HAC_LAG, level: LEVEL });
  const preSlope = r3(itsFit.preSlope);
  const out: Analysis = {
    t0, nBefore: vb.n, nAfter: va.n, before, after, naive, sdBefore, sdAfter, se, z, p, daySe, honestSe, honestZ, naiveCI: [naive - crit * se, naive + crit * se],
    classAfter, std, adjChange, lift: r2(std - after),
    holBefore, holAfter, holNaive, holClassAfter, holStd, holAdj,
    did: r2(adjChange - holAdj), didRaw: r2(naive - holNaive), didCI: iv(d.effect),
    its: iv(itsFit.levelChange), itsLine: Array.from(itsFit.counterfactual), preSlope, trendWindow: r2(preSlope * t0),
    parallel: { est: pt.gapSlope, lower: pt.lower, upper: pt.upper, se: NaN },
    fake: { ...iv(f.effect), est: r2(gapAfter - gapBefore), gapBefore, gapAfter }, fakeDay: fakeT0 - t0,
    load: iv(loadFit.levelChange),
  };
  CACHE.set(w, out);
  return out;
}

export const covers = (i: { lower: number; upper: number }, v: number): boolean => i.lower <= v && v <= i.upper;
export const meanOf = (xs: readonly number[]): number => mean(xs);
export { periodMean };

/**
 * Ocena predykcji etapu 4. Trzy liczby zgodne z rachunkiem: skok z danych, kotwica bez szumu (build −0,80)
 * i „zmiana w składzie sprzed − trend bez szumu”. Nazwana pomyłka (zmiana z etapu 3 = „skład był jedynym
 * problemem”) — „daleko”, gdy odpowiedź leży bliżej niej niż każdej z trzech liczb.
 */
export type ItsAnchor = 'dane' | 'kotwica' | 'rachunek';
export interface ItsJudgement { verdict: 'trafione' | 'blisko' | 'daleko'; named: boolean; anchor: ItsAnchor; target: number }
export const ITS_HIT = 0.15, ITS_NEAR = 0.4;
export function itsJudge(g: number, a: Analysis): ItsJudgement {
  const T = truthOf(BASE_CONFIG);
  const cands: Array<[ItsAnchor, number]> = [['dane', a.its.est], ['kotwica', T.build], ['rachunek', a.adjChange - T.trendA]];
  let best = cands[0];
  for (const c of cands) if (Math.abs(g - c[1]) < Math.abs(g - best[1])) best = c;
  const d = Math.abs(g - best[1]), named = Math.abs(g - a.adjChange) < d;
  const verdict = named ? 'daleko' : d <= ITS_HIT ? 'trafione' : d <= ITS_NEAR ? 'blisko' : 'daleko';
  return { verdict, named, anchor: best[0], target: best[1] };
}
export const itsVerdict = (g: number, a: Analysis): 'trafione' | 'blisko' | 'daleko' => itsJudge(g, a).verdict;

/** Zgodność dwóch metod: oszacowanie każdej leży w przedziale drugiej (samo nakładanie się przedziałów niczego nie rozstrzyga, 13.3). */
export const methodsAgree = (a: Analysis): boolean => covers(a.didCI, a.its.est) && covers(a.its, a.did);

/** Pokrycie przedziałów w wielu światach: naiwny test, przerwany szereg, różnica w różnicach (wyrównana). */
export interface Coverage { done: number; naive: number; its: number; did: number }
export function coverageStep(cfg: WorldConfig, rng: Rng, acc: Coverage, count: number): Coverage {
  const out = { ...acc };
  for (let i = 0; i < count; i++) {
    const a = analyze(generateWorld(cfg, rng.fork(i)));
    out.done++;
    if (a.naiveCI[0] <= cfg.build && cfg.build <= a.naiveCI[1]) out.naive++;
    if (covers(a.its, cfg.build)) out.its++;
    if (covers(a.didCI, cfg.build)) out.did++;
  }
  return out;
}
