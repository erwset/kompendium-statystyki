/**
 * 14.25 — model: sześć testów z tabeli (stałe), rachunki metaanalizy (przez src/stats/meta) i światy do piaskownicy,
 * pułapek i zadań (archiwum testów, „szuflada”, pokrycie przedziałów, rozkład Q). Bez tekstów.
 * Liczby w krokach są stałe (błąd zaokrąglony do 0,01, rachunki z zaokrąglonymi błędami); świat zależy od ziarna.
 */
import { fmtInt } from '../../engine/format';
import { chi2Quantile, normalQuantile, normalSf, tQuantile } from '../../stats/dist';
import {
  DEFAULT_FILE_DRAWER, eggerTest, fixedEffectMeta, heterogeneity, randomEffectsMeta, simulateFileDrawer,
  type FileDrawerConfig,
} from '../../stats/meta';
import type { Rng } from '../../stats/rng';
import { DEFAULT_TEST_ARCHIVE, drawTestArchive, type TestArchiveConfig } from '../../world/players';

export const DEFAULT_SEED_X = 56;
// strumienie losowania
export const S_DRAWER = 1, S_SAND = 2, S_SAND_PUB = 3, S_SAND_NEW = 10, S_SAND_REPEAT = 4, S_T1 = 5, S_T1_REPEAT = 6;
export const S_T2 = 7, S_T2_REPEAT = 8, S_Z3 = 9, S_Z3_TAU = 11;

export const ALPHA = 0.05;
export const Z95 = normalQuantile(0.975);
/** Odchylenie metryki między graczami (minuty gry tygodniowo); błąd testu = odchylenie × pierwiastek z (2 / graczy w grupie). */
export const SD_METRIC = DEFAULT_TEST_ARCHIVE.sd;
/** Prawdziwy średni efekt i rozrzut w świecie domyślnym (archiwum). */
export const WORLD_MEAN = DEFAULT_TEST_ARCHIVE.meanEffect, WORLD_TAU = DEFAULT_TEST_ARCHIVE.tau;
export const WORLD_MIN_N = DEFAULT_TEST_ARCHIVE.minPerGroup, WORLD_MAX_N = DEFAULT_TEST_ARCHIVE.maxPerGroup;
export const DRAWER = DEFAULT_FILE_DRAWER;

const NOM = ['zero', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć', 'sześć', 'siedem', 'osiem', 'dziewięć', 'dziesięć'];
const LOC = ['zerze', 'jednym', 'dwóch', 'trzech', 'czterech', 'pięciu', 'sześciu', 'siedmiu', 'ośmiu', 'dziewięciu', 'dziesięciu'];
/** Liczba słowami (0–10): mianownik („sześć”) i dopełniacz / miejscownik („sześciu”). */
export const wordNom = (n: number): string => NOM[n] ?? fmtInt(n);
export const wordLoc = (n: number): string => LOC[n] ?? fmtInt(n);
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// ───────────────────────────── tabela sześciu testów ─────────────────────────────
export interface TestRow { id: string; label: string; n: number; effect: number; se: number }
const RAW: ReadonlyArray<readonly [number, number]> = [[400, 2.1], [2500, 0.4], [900, 1.5], [3000, 0.6], [600, -0.4], [1500, 1.3]];
export const seOf = (n: number, sd: number = SD_METRIC): number => Math.round(sd * Math.sqrt(2 / n) * 100) / 100;
export const TESTS: readonly TestRow[] = RAW.map(([n, effect], i) => ({ id: `1.${i + 1}`, label: `build 1.${i + 1}`, n, effect, se: seOf(n) }));
export const K = TESTS.length;
/** Numer „następnego” buildu (po ostatnim z tabeli). */
export const NEXT_BUILD = `1.${K + 1}`;

// ───────────────────────────── metaanaliza ─────────────────────────────
export interface Analysis {
  k: number; effects: number[]; ses: number[];
  z: number[]; p: number[]; sig: boolean[];
  weights: number[]; weightPct: number[]; sumW: number; sumW2: number; sumWY: number;
  fixed: { est: number; se: number; lower: number; upper: number; z: number };
  contribs: number[]; q: number; df: number; pQ: number;
  /** I² jako ułamek 0–1 (biblioteka podaje procenty). */
  iSq: number;
  scale: number; tau2: number; tau: number;
  reWeights: number[]; rePct: number[]; reSumW: number; reSumWY: number;
  random: { est: number; se: number; lower: number; upper: number };
  tCrit: number; predLower: number; predUpper: number;
  mean: number;
}

const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

export function analyze(effects: readonly number[], ses: readonly number[]): Analysis {
  const k = effects.length, fx = fixedEffectMeta(effects, ses), re = randomEffectsMeta(effects, ses), het = fx.heterogeneity;
  const weights = Array.from(fx.weights), est = fx.estimate;
  const sumW = sumOf(weights), sumW2 = sumOf(weights.map((w) => w * w)), sumWY = sumOf(weights.map((w, i) => w * effects[i]));
  const reWeights = Array.from(re.weights);
  const z = effects.map((e, i) => e / ses[i]);
  return {
    k, effects: [...effects], ses: [...ses], z, p: z.map((v) => 2 * normalSf(Math.abs(v))), sig: z.map((v) => Math.abs(v) > Z95),
    weights, weightPct: Array.from(fx.weightPercent), sumW, sumW2, sumWY,
    fixed: { est, se: fx.standardError, lower: fx.lower, upper: fx.upper, z: fx.z },
    contribs: weights.map((w, i) => w * (effects[i] - est) ** 2), q: het.q, df: het.df, pQ: het.pValue, iSq: het.iSquared / 100,
    scale: sumW - sumW2 / sumW, tau2: re.tau2, tau: re.tau,
    reWeights, rePct: Array.from(re.weightPercent), reSumW: sumOf(reWeights), reSumWY: sumOf(reWeights.map((w, i) => w * effects[i])),
    random: { est: re.estimate, se: re.standardError, lower: re.lower, upper: re.upper },
    tCrit: k >= 3 ? tQuantile(0.975, k - 2) : NaN, predLower: re.predictionLower, predUpper: re.predictionUpper,
    mean: sumOf(effects) / k,
  };
}

export const EFFECTS = TESTS.map((t) => t.effect), SES = TESTS.map((t) => t.se);
export const BASE = analyze(EFFECTS, SES);
/** Raport tylko z testów „istotnych” (p < 0,05): szuflada. */
export const SIG_IDX = BASE.sig.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
export const SUB = analyze(SIG_IDX.map((i) => EFFECTS[i]), SIG_IDX.map((i) => SES[i]));
export const INFLATION = SUB.fixed.est / BASE.fixed.est;
/** Wkłady do Q liczone z zaokrąglonego efektu stałego (do pokazanego rachunku różnicy). */
export const FE_SHOWN = Math.round(BASE.fixed.est * 100) / 100;

/** Moc testu o błędzie `se`, gdy prawdziwy efekt to `effect` (dwustronnie, poziom 0,05). */
export const powerAt = (effect: number, se: number): number => normalSf(Z95 - effect / se) + normalSf(Z95 + effect / se);

/** Ocena odgadnięcia efektu połączonego (krok 2): zwykła średnia i wszystko powyżej niej to „daleko”; „blisko” tylko poniżej średniej, do 0,2 od wyniku. */
export function guessVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - BASE.fixed.est);
  if (d <= 0.05) return 'trafione';
  if (g >= BASE.mean - 0.025) return 'daleko'; // zwykła średnia albo więcej
  return d <= 0.2 ? 'blisko' : 'daleko';
}

// ───────────────────────────── archiwum świata, publikacja, piaskownica ─────────────────────────────
export interface Archive { effects: number[]; ses: number[]; truths: number[]; ns: number[] }
export function drawArchive(config: Partial<TestArchiveConfig>, rng: Rng): Archive {
  const a = drawTestArchive(config, rng);
  return { effects: Array.from(a.effects), ses: Array.from(a.standardErrors), truths: Array.from(a.trueEffects), ns: Array.from(a.perGroup) };
}
/** Test trafia do raportu, gdy jest istotny z efektem dodatnim; pozostałe z szansą `chance` (jak w simulateFileDrawer). */
export function publishFlags(effects: readonly number[], ses: readonly number[], chance: number, rng: Rng): boolean[] {
  return effects.map((e, i) => {
    const lucky = rng.float() < chance;
    return (2 * normalSf(Math.abs(e / ses[i])) < ALPHA && e > 0) || lucky;
  });
}

/** Asymetria lejka (wyraz wolny Eggera) albo null, gdy za mało testów lub wszystkie mają ten sam błąd. */
export function eggerIntercept(effects: readonly number[], ses: readonly number[]): { intercept: number; p: number } | null {
  if (effects.length < 3) return null;
  try {
    const r = eggerTest(effects, ses);
    return Number.isFinite(r.intercept) && Number.isFinite(r.pValue) ? { intercept: r.intercept, p: r.pValue } : null;
  } catch {
    return null;
  }
}

// ───────────────────────────── szuflada ─────────────────────────────
export interface DrawerWorld { effects: number[]; ses: number[]; published: boolean[]; all: number; pub: number | null; count: number; total: number }
export function drawerWorld(config: Partial<FileDrawerConfig>, rng: Rng): DrawerWorld {
  const r = simulateFileDrawer(config, rng);
  return {
    effects: Array.from(r.effects), ses: Array.from(r.standardErrors), published: Array.from(r.published, (v) => v === 1),
    all: r.allMeta.estimate, pub: r.publishedMeta ? r.publishedMeta.estimate : null, count: r.publishedCount, total: r.effects.length,
  };
}
export interface DrawerAcc { done: number; sumAll: number; sumPub: number; withPub: number; sumCount: number }
export const EMPTY_DRAWER_ACC: DrawerAcc = { done: 0, sumAll: 0, sumPub: 0, withPub: 0, sumCount: 0 };
export function drawerChunk(acc: DrawerAcc, n: number, rng: Rng, config: Partial<FileDrawerConfig>): DrawerAcc {
  let { done, sumAll, sumPub, withPub, sumCount } = acc;
  for (let i = 0; i < n; i++) {
    const r = simulateFileDrawer(config, rng);
    done++; sumAll += r.allMeta.estimate; sumCount += r.publishedCount;
    if (r.publishedMeta) { sumPub += r.publishedMeta.estimate; withPub++; }
  }
  return { done, sumAll, sumPub, withPub, sumCount };
}
export const REPS_DRAWER = 1000;

// ───────────────────────────── pokrycie przedziałów (pułapka 2) ─────────────────────────────
export const NEW_BUILDS = 200;
export interface Coverage { pi: number[]; ci: number[]; inPi: number; inCi: number }
/**
 * Powtarzamy: nowe archiwum sześciu testów, z niego efekt losowy, przedział efektu i przedział dla następnego testu;
 * potem prawdziwy efekt NOWEGO buildu (średnia świata + rozrzut × z). `pi`/`ci` = położenie tego efektu względem połowy
 * przedziału (−1 = dolny koniec, +1 = górny koniec).
 */
export function drawCoverage(tau: number, rng: Rng, reps: number = NEW_BUILDS): Coverage {
  const pi: number[] = [], ci: number[] = [];
  let inPi = 0, inCi = 0;
  for (let r = 0; r < reps; r++) {
    const a = drawArchive({ tests: K, meanEffect: WORLD_MEAN, tau }, rng), re = randomEffectsMeta(a.effects, a.ses);
    const theta = WORLD_MEAN + tau * rng.normal();
    const dPi = (theta - re.estimate) / ((re.predictionUpper - re.predictionLower) / 2), dCi = (theta - re.estimate) / ((re.upper - re.lower) / 2);
    pi.push(dPi); ci.push(dCi);
    if (Math.abs(dPi) <= 1) inPi++;
    if (Math.abs(dCi) <= 1) inCi++;
  }
  return { pi, ci, inPi, inCi };
}

// ───────────────────────────── test Q (zadanie 3) ─────────────────────────────
export const Q_REPS = 200;
export const Q_CRIT = chi2Quantile(1 - ALPHA, K - 1);
export interface QSample { tau: number; qs: number[]; rejects: number }
/** `reps` archiwów po sześć testów przy rozrzucie prawdziwych efektów `tau`; zlicza te z p < 0,05 w teście Q. */
export function drawQSample(tau: number, rng: Rng, reps: number = Q_REPS): QSample {
  const qs: number[] = [];
  let rejects = 0;
  for (let r = 0; r < reps; r++) {
    const a = drawArchive({ tests: K, meanEffect: WORLD_MEAN, tau }, rng), h = heterogeneity(a.effects, a.ses);
    qs.push(h.q);
    if (h.pValue < ALPHA) rejects++;
  }
  return { tau, qs, rejects };
}
