/**
 * Lekcja 14.6 — metryki z mnóstwem zer i długim ogonem (zakupy w sklepie Stacji).
 * Stałe, generator zakupów i czyste obliczenia (bez tekstów).
 *
 * Generator: specyfikacja wymienia drawPurchases z src/world/players.ts, którego nie ma, a drawPlayerPopulation
 * nie pozwala ustawić wprost odsetka płacących, średniej kwoty i rozrzutu logarytmu. Dlatego lekcja losuje sama:
 * gracz płaci z szansą `share`, kwota = e^(ln(średnia) − σ²/2 + σ × z) (średnia kwoty = `mean`).
 */
import type { Env } from '../../engine/types';
import { normalQuantile, sampleBinomial } from '../../stats/dist';
import { percentileSorted } from '../../stats/describe';
import { welchTTest } from '../../stats/htest-two';
import type { Rng } from '../../stats/rng';
import { twoPartTest, type TwoPartTestResult } from '../../stats/shrink';

export const N_PLAYERS = 10_000, PAYERS_A = 400, PAYERS_B = 500, TOTAL = 12_000, SIGMA = 1.2;
export const WHALE = 2_000, WHALE_OLD = 30, CAP_DEFAULT = 99, BOOT_R = 2000, LEVEL_ALPHA = 0.05;
export const DEFAULT_SEED_146 = 1;
export const STREAM_STEPS = 1, STREAM_BOOT = 2, STREAM_SANDBOX = 3, STREAM_SB_BOOT = 4, STREAM_AA = 5, STREAM_TRAP = 6, STREAM_TASK = 7;
/** Pułapka 2: ten sam rodzaj danych co w krokach, ale z prawdziwym efektem (500 płacących po 32 zł). */
export const TRAP2_PAYERS_B = 500, TRAP2_TOTAL_B = 16_000;
/** Pułapka 3: 100 nowych płacących kupuje tylko najtańszy pakiet. */
export const CHEAP_PACK = 5, NEW_CHEAP = 100;
/** Zadanie 4: A/A, test t na przychodzie na gracza; kotwica z 50 000 symulacji w numpy/scipy: 2,9–3,1 na 100. */
export const AA_N = 2_000, AA_SIGMA = 2, AA_SHARE = 0.04, AA_MEAN = 30, AA_RUNS = 100, AA_ANCHOR = 3;
/** Oś histogramu: 0,1 zł … 10 000 zł, 3 słupki na dekadę. */
export const LOG_MIN = -1, LOG_MAX = 4, BINS_PER_DECADE = 3, N_BINS = (LOG_MAX - LOG_MIN) * BINS_PER_DECADE;

export const SHARE_A = PAYERS_A / N_PLAYERS, SHARE_B = PAYERS_B / N_PLAYERS;
export const MEAN_A = TOTAL / PAYERS_A, MEAN_B = TOTAL / PAYERS_B, ARPU = TOTAL / N_PLAYERS;
export const WHALE_TOTAL = TOTAL - WHALE_OLD + WHALE;

export const STEP_ORDER = ['metryka', 'rozbicie', 'po', 'testy', 'srednia', 'wieloryb', 'ucinanie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Grupa graczy: liczba graczy i kwoty płacących (reszta to zera). */
export interface Group { n: number; payers: Float64Array }

/** Odchylenie przychodu na gracza z prawdy (bez losowania): √(odsetek × średnia² × e^(σ²) − (odsetek × średnia)²). */
export const sdPerPlayerTruth = (share: number, mean: number, sigma: number): number => Math.sqrt(share * mean * mean * Math.exp(sigma * sigma) - (share * mean) ** 2);
/** Kotwica błędu różnicy przychodu na gracza (kroki, bez losowania). */
export const SE_ANCHOR = Math.sqrt((sdPerPlayerTruth(SHARE_A, MEAN_A, SIGMA) ** 2 + sdPerPlayerTruth(SHARE_B, MEAN_B, SIGMA) ** 2) / N_PLAYERS);

/**
 * Kwoty płacących do kroków: losowanie warstwowe (k warstw rozkładu, w każdej jedna losowa kwota),
 * potem PRZESKALOWANIE do zadanej sumy, żeby 400 × 30 zł i 500 × 24 zł wychodziło dokładnie.
 * Warstwy trzymają kształt próby blisko rozkładu (p-wartości bliskie kotwic przy każdym ziarnie).
 */
function stratifiedAmounts(k: number, total: number, rng: Rng, sigma: number = SIGMA): Float64Array {
  const xs = new Float64Array(k);
  let s = 0;
  for (let i = 0; i < k; i++) {
    const u = Math.min(1 - 1e-12, Math.max(1e-12, (i + rng.float()) / k));
    xs[i] = Math.exp(sigma * normalQuantile(u));
    s += xs[i];
  }
  for (let i = 0; i < k; i++) xs[i] *= total / s;
  return xs;
}
/** Grupa „przed” z krokami: 399 kwot przeskalowanych do 11 970 zł + jedna kwota dokładnie 30 zł (przyszły wieloryb, ostatnia). */
export function stepGroupA(rng: Rng): Group {
  const rest = stratifiedAmounts(PAYERS_A - 1, TOTAL - WHALE_OLD, rng);
  const payers = new Float64Array(PAYERS_A);
  payers.set(rest);
  payers[PAYERS_A - 1] = WHALE_OLD;
  return { n: N_PLAYERS, payers };
}
export const stepGroupB = (rng: Rng, payers = PAYERS_B, total = TOTAL): Group => ({ n: N_PLAYERS, payers: stratifiedAmounts(payers, total, rng) });
export const withWhale = (g: Group): Group => {
  const payers = Float64Array.from(g.payers);
  payers[payers.length - 1] = WHALE;
  return { n: g.n, payers };
};

/** Losowanie do piaskownicy: każdy gracz płaci z szansą share, kwota z rozkładu logarytmiczno-normalnego o średniej mean. */
export function drawPurchases(n: number, rng: Rng, share: number, mean: number, sigma: number): Group {
  const mu = Math.log(mean) - (sigma * sigma) / 2;
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (rng.float() < share) out.push(Math.exp(mu + sigma * rng.normal()));
  return { n, payers: Float64Array.from(out) };
}
/** Jedna wpłata 2 000 zł dopisana jako dodatkowy płacący (piaskownica, pokaz): liczba graczy bez zmian (zastępuje jedno zero). */
export const addWhale = (g: Group): Group => (g.payers.length >= g.n ? g : { n: g.n, payers: Float64Array.from([...g.payers, WHALE]) });

export function fullArray(g: Group): Float64Array {
  const xs = new Float64Array(g.n);
  xs.set(g.payers);
  return xs;
}
export const totalOf = (g: Group): number => g.payers.reduce((s, v) => s + v, 0);
export const shareOf = (g: Group): number => g.payers.length / g.n;
export const arppuOf = (g: Group): number => (g.payers.length ? totalOf(g) / g.payers.length : NaN);
export const arpuOf = (g: Group): number => totalOf(g) / g.n;
/** Odchylenie przychodu na gracza (przez liczba graczy − 1) i błąd średniej. */
export function seOfMean(g: Group): number {
  const m = arpuOf(g);
  let ss = (g.n - g.payers.length) * m * m;
  for (const v of g.payers) ss += (v - m) ** 2;
  return Math.sqrt(ss / (g.n - 1) / g.n);
}
export const seDiff = (a: Group, b: Group): number => Math.hypot(seOfMean(a), seOfMean(b));
export function medianOf(xs: Float64Array): number {
  const s = Float64Array.from(xs).sort();
  return s.length ? percentileSorted(s, 50) : NaN;
}

/** Próg ucięcia: percentyl kwot płacących OBU grup razem (jedna reguła dla obu grup). */
export function capThreshold(a: Group, b: Group, pct: number): number {
  const s = Float64Array.from([...a.payers, ...b.payers]).sort();
  return s.length ? percentileSorted(s, pct) : NaN;
}
export const capGroup = (g: Group, cap: number): Group => ({ n: g.n, payers: g.payers.map((v) => Math.min(v, cap)) });

/**
 * Bootstrap różnicy przychodu na gracza (po − przed). Zamiast losować 10 000 graczy ze zwracaniem losujemy
 * najpierw, ilu płacących trafi do próby (rozkład dwumianowy: liczba graczy, odsetek płacących), a potem
 * tylu płacących ze zwracaniem — to ten sam rozkład co losowanie wszystkich graczy, a 20 razy mniej pracy.
 */
export function bootstrapMeanDiff(a: Group, b: Group, rng: Rng, resamples: number): { lower: number; upper: number; se: number } {
  const one = (g: Group): number => {
    const k = g.payers.length;
    if (k === 0) return 0;
    const m = sampleBinomial(rng, g.n, k / g.n);
    let s = 0;
    for (let i = 0; i < m; i++) s += g.payers[rng.int(0, k - 1)];
    return s / g.n;
  };
  const d = new Float64Array(resamples);
  for (let r = 0; r < resamples; r++) d[r] = one(b) - one(a);
  const mean = d.reduce((s, v) => s + v, 0) / resamples;
  const se = Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / (resamples - 1));
  d.sort();
  return { lower: percentileSorted(d, 2.5), upper: percentileSorted(d, 97.5), se };
}

/** Test t (Welch) na przychodzie na gracza — z zerami. */
export const meanTest = (a: Group, b: Group): number => welchTTest(fullArray(a), fullArray(b)).pValue;
/** Model dwuczęściowy; null, gdy któraś grupa ma mniej niż 2 płacących. */
export const twoPart = (a: Group, b: Group): TwoPartTestResult | null => (a.payers.length < 2 || b.payers.length < 2 ? null : twoPartTest(fullArray(a), fullArray(b)));
/** Werdykt modelu dwuczęściowego jedną liczbą: 2 × mniejsze p z dwóch części (poprawka Bonferroniego), najwyżej 1. */
export const twoPartP = (t: TwoPartTestResult | null): number => (t ? Math.min(1, 2 * Math.min(t.part1.pValue, t.part2.pValue)) : NaN);
export const cappedTest = (a: Group, b: Group, pct: number): number => {
  const c = capThreshold(a, b, pct);
  return welchTTest(fullArray(capGroup(a, c)), fullArray(capGroup(b, c))).pValue;
};

/** Histogram kwot płacących na osi logarytmicznej; kwoty spoza osi do skrajnych słupków. */
export function binPayers(payers: ArrayLike<number>): { counts: number[]; clipped: number } {
  const counts = new Array<number>(N_BINS).fill(0);
  let clipped = 0;
  for (let i = 0; i < payers.length; i++) {
    const u = (Math.log10(payers[i]) - LOG_MIN) * BINS_PER_DECADE;
    if (u < 0 || u >= N_BINS) clipped++;
    counts[Math.min(N_BINS - 1, Math.max(0, Math.floor(u)))]++;
  }
  return { counts, clipped };
}
export const binOf = (v: number): number => Math.min(N_BINS - 1, Math.max(0, Math.floor((Math.log10(v) - LOG_MIN) * BINS_PER_DECADE)));

// ───────────────────────── dane kroków (pamięć podręczna po ziarnie) ─────────────────────────
export interface StepData {
  a: Group; b: Group; aWhale: Group;
  two: TwoPartTestResult;
  boot: { lower: number; upper: number; se: number };
  seData: number;
}
const cache = new Map<number, StepData>();
export function stepData(env: Env): StepData {
  const hit = cache.get(env.seed);
  if (hit) return hit;
  const r = env.rng(STREAM_STEPS);
  const a = stepGroupA(r.fork()), b = stepGroupB(r.fork());
  const d: StepData = { a, b, aWhale: withWhale(a), two: twoPartTest(fullArray(a), fullArray(b)), boot: bootstrapMeanDiff(a, b, env.rng(STREAM_BOOT), BOOT_R), seData: seDiff(a, b) };
  if (cache.size > 40) cache.clear();
  cache.set(env.seed, d);
  return d;
}
export interface CapData { pct: number; cap: number; capA: Group; capB: Group; capAWhale: Group; seRaw: number; seCap: number; pRaw: number; pCap: number }
const capCache = new Map<string, CapData>();
/** Ucinanie w kroku 7: grupa „przed” z wielorybem i grupa „po”, próg z płacących obu grup. */
export function capData(env: Env, pct: number): CapData {
  const key = `${env.seed}|${pct}`;
  const hit = capCache.get(key);
  if (hit) return hit;
  const d = stepData(env);
  const cap = capThreshold(d.aWhale, d.b, pct);
  const capAWhale = capGroup(d.aWhale, cap), capB = capGroup(d.b, cap);
  const out: CapData = {
    pct, cap, capA: capGroup(d.a, cap), capB, capAWhale,
    seRaw: seDiff(d.aWhale, d.b), seCap: seDiff(capAWhale, capB), pRaw: meanTest(d.aWhale, d.b), pCap: meanTest(capAWhale, capB),
  };
  if (capCache.size > 200) capCache.clear();
  capCache.set(key, out);
  return out;
}
