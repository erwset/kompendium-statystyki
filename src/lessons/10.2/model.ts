// Lekcja 10.2 — stałe i czyste obliczenia (bez tekstów).
import type { Env } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { acf, acfBands, effectiveSampleSize, simulateAR1 } from '../../stats/timeseries';
import { DAILY_PATTERN, ar1EffectiveSize, generateSeries } from '../../world';

export const N_MIN = 1440, PHI = 0.95, LEVEL = 20, Z = 1.96, MAX_LAG = 120, HOURS = 24;
export const DAYS = 1000, CHUNK = 50, BLOCK = 10, THIN_TASK = 10, THIN = 30, MIN_PER_HOUR = 60;
export const STREAM_DAY = 1, STREAM_SIM = 2, STREAM_SHAPES = 3, STREAM_TRAP2 = 4;
export const DEFAULT_SEED_102 = 80;

/** Rozrzut całkowity szeregu AR(1) = 0,80 ms; odchylenie zaburzenia = rozrzut × √(1 − pamięć²) = 0,2498 (specyfikacja: 0,25). */
export const TOTAL_SD = 0.8;
export const NOISE_SD = TOTAL_SD * Math.sqrt(1 - PHI * PHI);
export const truthAcf = (k: number, phi: number = PHI): number => phi ** k;
export const TRUTH_SUM = PHI / (1 - PHI); // 19
export const TRUTH_DEFF = 1 + 2 * TRUTH_SUM; // 39
export const TRUTH_NEFF = N_MIN / TRUTH_DEFF; // 36,9
export const TRUTH_NEFF_EXACT = ar1EffectiveSize(N_MIN, PHI); // 37,4
/** Skrót dla pamięci gasnącej jak potęgi: liczba × (1 − r) / (1 + r). */
export const shortcut = (n: number, r: number): number => (n * (1 - r)) / (1 + r);
export const halfWidth = (spread: number, n: number): number => (Z * spread) / Math.sqrt(n);
export const NAIVE_HALF = halfWidth(TOTAL_SD, N_MIN);
export const HONEST_HALF = halfWidth(TOTAL_SD, TRUTH_NEFF);
export const NOISE_BAND = acfBands(N_MIN);
/** Pamięć „poniżej połowy” — pierwsze opóźnienie, przy którym 0,95^k < 0,5. */
export const HALF_LIFE = Math.ceil(Math.log(0.5) / Math.log(PHI)); // 14

// ── bloki i przerzedzanie (prawda) ──
/** Kowariancja średnich z bloków długości L, odległych o D minut (D ≥ L), przy rozrzucie 1. */
export function blockCov(phi: number, L: number, D: number): number {
  let s = 0;
  for (let h = 0; h < L; h++) s += phi ** h;
  if (D === 0) {
    let v = L;
    for (let h = 1; h < L; h++) v += 2 * (L - h) * phi ** h;
    return v / (L * L);
  }
  return (phi ** (D - L + 1) * s * s) / (L * L);
}
/**
 * Efektywna liczebność m punktów (bloki L, co k-ty) dla samej pamięci AR(1) — wzór z kroków:
 * m / (1 + 2 × suma autokorelacji przetworzonego szeregu po wszystkich opóźnieniach).
 * Przy domyślnych ustawieniach daje TRUTH_NEFF (36,9), jak kroki. Nie mniej niż 1 (wariancja średniej ≤ wariancja punktu).
 */
export function processedNeffSteps(phi: number, L: number, k: number, m: number): number {
  const g0 = blockCov(phi, L, 0);
  let sum = 0;
  for (let j = 1; j < 1e6; j++) {
    const r = blockCov(phi, L, j * k * L) / g0;
    sum += r;
    if (Math.abs(r) < 1e-12) break;
  }
  return Math.max(1, m / (1 + 2 * sum));
}
export const BLOCK_COUNT = N_MIN / BLOCK; // 144
/** Odchylenie bloków pokazujemy z trzema miejscami (0,738), a pół szerokości liczymy z pokazanej liczby. */
export const BLOCK_SD = Math.round(TOTAL_SD * Math.sqrt(blockCov(PHI, BLOCK, 0)) * 1000) / 1000; // 0,738
export const BLOCK_ACF1 = blockCov(PHI, BLOCK, BLOCK) / blockCov(PHI, BLOCK, 0); // 0,72
export const BLOCK_NAIVE_HALF = halfWidth(BLOCK_SD, BLOCK_COUNT); // 0,121
export const THIN_COUNT = N_MIN / THIN; // 48
export const THIN_TASK_COUNT = N_MIN / THIN_TASK; // 144
export const THIN_R = truthAcf(THIN), THIN_TASK_R = truthAcf(THIN_TASK);
/** Autokorelacje pokazujemy z dwoma miejscami, a skrót liczymy z pokazanej wartości. */
export const r2 = (r: number): number => Math.round(r * 100) / 100;
export const THIN_NEFF = shortcut(THIN_COUNT, r2(THIN_R)); // 31,3
export const THIN_TASK_NEFF = shortcut(THIN_TASK_COUNT, r2(THIN_TASK_R)); // 36,0

// ── dane jednej doby ──
export function drawDay(env: Env): number[] {
  return Array.from(simulateAR1(N_MIN, PHI, NOISE_SD, env.rng(STREAM_DAY)), (v) => LEVEL + v);
}
export interface DayStats { mean: number; sd: number; r: number[]; sum: number; deff: number; neff: number; lagsUsed: number }
/** Statystyki z danych: autokorelacje 0…maxLag, suma do pierwszej niedodatniej (z dwoma miejscami), efekt schematu. */
export function dayStats(xs: readonly number[], maxLag: number = MAX_LAG): DayStats {
  const e = effectiveSampleSize(xs);
  const sum = Math.round(((e.inflation - 1) / 2) * 100) / 100; // pokazana suma
  const deff = 1 + 2 * sum;
  return { mean: mean(xs), sd: sd(xs, 1), r: Array.from(acf(xs, Math.min(maxLag, xs.length - 1))), sum, deff, neff: Math.min(xs.length, xs.length / deff), lagsUsed: e.lagsUsed };
}
export const blockMeans = (xs: readonly number[], L: number): number[] =>
  Array.from({ length: Math.floor(xs.length / L) }, (_, b) => mean(xs.slice(b * L, b * L + L)));
export const thinned = (xs: readonly number[], k: number): number[] => xs.filter((_, i) => i % k === 0);

// ── symulacja wielu dób ──
export interface SimConfig { n: number; phi: number; total: number; jump: number; rhythm: boolean; block: number; thin: number }
export const DEFAULT_SIM: SimConfig = { n: N_MIN, phi: PHI, total: TOTAL_SD, jump: 0, rhythm: false, block: BLOCK, thin: 1 };
/** Część przewidywalna minuty t: poziom + skok od połowy + rytm dobowy (amplituda 1 ms). */
export const expectedAt = (c: SimConfig, t: number): number =>
  LEVEL + (t >= Math.floor(c.n / 2) ? c.jump : 0) + (c.rhythm ? DAILY_PATTERN[Math.floor(t / MIN_PER_HOUR) % HOURS] : 0);
/** Szereg minut według ustawień (pamięć, rozrzut całkowity, skok, rytm). */
export function drawSeries(c: SimConfig, rng: Rng): number[] {
  return Array.from(simulateAR1(c.n, c.phi, c.total * Math.sqrt(1 - c.phi * c.phi), rng), (v, t) => v + expectedAt(c, t));
}
/** Przetworzenie: średnie z bloków długości block, potem co thin-ty punkt. */
export const processSeries = (xs: readonly number[], c: Pick<SimConfig, 'block' | 'thin'>): number[] => thinned(c.block > 1 ? blockMeans(xs, c.block) : [...xs], c.thin);
/** Jedna doba symulacji: średnia z minut, odchylenie minut, odchylenie i średnia przetworzonego szeregu. */
export interface SimDay { mean: number; sd: number; pMean: number; pSd: number }
const sdFrom = (s: number, q: number, n: number): number => (n > 1 ? Math.sqrt(Math.max(0, (q - (s * s) / n) / (n - 1))) : 0);
/** Te same losowania co drawSeries + processSeries (ta sama kolejność wywołań rng), liczone w jednej pętli bez tablic. */
export function simulateDays(rng: Rng, count: number, c: SimConfig = DEFAULT_SIM): SimDay[] {
  const out: SimDay[] = [];
  const noiseSd = c.total * Math.sqrt(1 - c.phi * c.phi), startSd = noiseSd / Math.sqrt(1 - c.phi * c.phi);
  const exp = Array.from({ length: c.n }, (_, t) => expectedAt(c, t));
  const blocks = Math.floor(c.n / c.block);
  for (let d = 0; d < count; d++) {
    let v = 0, s = 0, q = 0, bs = 0, ps = 0, pq = 0, pn = 0;
    for (let t = 0; t < c.n; t++) {
      v = t === 0 ? rng.normal(0, startSd) : c.phi * v + rng.normal(0, noiseSd);
      const x = v + exp[t];
      s += x; q += x * x; bs += x;
      if ((t + 1) % c.block === 0) {
        const b = (t + 1) / c.block - 1;
        if (b < blocks && b % c.thin === 0) { const bm = bs / c.block; ps += bm; pq += bm * bm; pn++; }
        bs = 0;
      }
    }
    out.push({ mean: s / c.n, sd: sdFrom(s, q, c.n), pMean: pn > 0 ? ps / pn : s / c.n, pSd: sdFrom(ps, pq, pn) });
  }
  return out;
}
export const covered = (m: number, truth: number, half: number): boolean => Math.abs(m - truth) <= half;
export const share = (flags: readonly boolean[]): number => (flags.length === 0 ? 0 : flags.filter(Boolean).length / flags.length);

/** Symulacja 1 000 dób w kroku 5 (pamięć podręczna według ziarna — krok wstecz liczy od nowa). */
const simCache = new Map<number, SimDay[]>();
export function stepSimulation(env: Env): SimDay[] {
  const hit = simCache.get(env.seed);
  if (hit) return hit;
  const days = simulateDays(env.rng(STREAM_SIM), DAYS);
  if (simCache.size > 8) simCache.clear();
  simCache.set(env.seed, days);
  return days;
}
export function simSummary(days: readonly SimDay[]): { sdMeans: number; naive: number; honest: number; blocks: number } {
  const ms = days.map((d) => d.mean);
  return {
    sdMeans: ms.length > 1 ? sd(ms, 1) : 0,
    naive: share(days.map((d) => covered(d.mean, LEVEL, halfWidth(d.sd, N_MIN)))),
    honest: share(days.map((d) => covered(d.mean, LEVEL, halfWidth(d.sd, TRUTH_NEFF)))),
    blocks: share(days.map((d) => covered(d.mean, LEVEL, halfWidth(d.pSd, BLOCK_COUNT)))),
  };
}

// ── trzy źródła pamięci (krok 6) ──
export const RHYTHM_CONFIG = { granularity: 'hour' as const, points: 672, startWeekday: 0, level: 100, trendPerDay: 1, weeklyAmplitude: 20, dailyAmplitude: 50, noiseSd: 8, noiseAutocorrelation: 0.3 };
export const RHYTHM_LAG = 180, WEEK_H = 168;
export const JUMP_N = 200, JUMP_SD = 0.5, JUMP_SIZE = 1, JUMP_LAG = 50;
export function drawShapes(env: Env): { rhythm: number[]; jump: number[] } {
  const r = env.rng(STREAM_SHAPES);
  const rhythm = Array.from(generateSeries(RHYTHM_CONFIG, r.fork(1)).value);
  const rj = r.fork(2);
  const jump = Array.from({ length: JUMP_N }, (_, t) => rj.normal(LEVEL, JUMP_SD) + (t >= JUMP_N / 2 ? JUMP_SIZE : 0));
  return { rhythm, jump };
}
/**
 * Oczekiwana autokorelacja szeregu ze skokiem w połowie (bez pamięci):
 * (skok² / 4) × (n − 3 × opóźnienie) / n / (rozrzut² + skok² / 4).
 */
export const jumpAcfExpected = (k: number, n = JUMP_N, jump = JUMP_SIZE, s = JUMP_SD): number => ((jump * jump) / 4) * ((n - 3 * k) / n) / (s * s + (jump * jump) / 4);
/** Najwyższa górka korelogramu w zakresie opóźnień (wszystkie remisy). */
export function peakLags(r: readonly number[], from = 2): number[] {
  let best = -Infinity;
  for (let k = from; k < r.length; k++) best = Math.max(best, r[k]);
  const out: number[] = [];
  for (let k = from; k < r.length; k++) if (r[k] === best) out.push(k);
  return out;
}

// ── zadania (stałe) ──
export const Z1 = { n: 1440, r: 0.9 };
export const Z2 = { n: 1440, r: [0.5, 0.3, 0.1, -0.05] };

// ── predykcje ──
export const PREDICT_NEFF_MISTAKES = { tooMany: 700, lostDenominator: N_MIN * (1 - PHI) };
export function neffVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g >= PREDICT_NEFF_MISTAKES.tooMany) return 'daleko';
  if (Math.abs(g - PREDICT_NEFF_MISTAKES.lostDenominator) <= 6) return 'daleko';
  if (g >= 30 && g <= 45) return 'trafione';
  return g >= 15 && g <= 100 ? 'blisko' : 'daleko';
}
export function thinVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - THIN_TASK_COUNT) <= 10 || g < 10) return 'daleko'; // 144 i „dziesięć razy mniej”
  if (g >= 30 && g <= 44) return 'trafione';
  return g >= 20 && g <= 60 ? 'blisko' : 'daleko';
}
