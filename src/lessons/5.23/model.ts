/**
 * Lekcja 5.23 — stałe i czyste obliczenia (bez tekstów i sceny).
 *
 * „Dzień Stacji” (czesc-5.md): 10 000 sesji, sprzęt 25 / 45 / 30%, awarie 27 / 14 / 7%, długość sesji
 * logarytmiczno-normalna (mediana 12 min, σ 0,9). Populację budujemy raz na liczbę sesji, z własnego ziarna
 * POP_SEED (nie zależy od ziarna lekcji): długości to siatka kwantyli rozkładu (bez szumu populacji),
 * klasy sprzętu i awarie przydzielone dokładnie co do sztuki w potasowanej kolejności.
 * Z ziarna lekcji pochodzą: próba 500 sesji samplera B (krok 4) i 30 dni wykresu kontrolnego (krok 5, pułapka 2).
 * Kroki 2, 3 i 6 liczą się na kotwicach (wartości oczekiwane), bez losowania.
 */
import type { Env } from '../../engine/types';
import { binomialCdf, chi2Sf, normalSf, sampleBinomial } from '../../stats/dist';
import { compositionChiSquare, ksTwoSample } from '../../stats/sampling';
import { Rng } from '../../stats/rng';
import { CRASH_CHANCE, DEFAULT_BEFORE_AFTER, HARDWARE_SHARES, durationsFromZ, largestRemainder, normalQuantile } from '../../world';

export const N_DAY = 10_000;
export const RATE = 0.05;
export const SHARES: readonly number[] = HARDWARE_SHARES;
export const CRASH: readonly number[] = CRASH_CHANCE;
export const HW_NAMES = ['słaby', 'średni', 'mocny'] as const;
export const MEDIAN_MIN = DEFAULT_BEFORE_AFTER.durationMedianMin;
export const SIGMA = DEFAULT_BEFORE_AFTER.durationSigma;
const POP_SEED = 523;

export const expectedCount = (n: number, rate: number): number => n * rate;
export const countVariance = (n: number, rate: number): number => n * rate * (1 - rate);
export const countSd = (n: number, rate: number): number => Math.sqrt(countVariance(n, rate));
export const EXPECTED = expectedCount(N_DAY, RATE);
export const VAR_DAY = countVariance(N_DAY, RATE);
export const SD_DAY = Math.sqrt(VAR_DAY);
/** Szansa wyniku tak dalekiego od oczekiwanej lub dalszego, w obie strony (przybliżenie dzwonem). */
export const twoSided = (z: number): number => 2 * normalSf(Math.abs(z));

/** Liczebności klas w całości (2 500 / 4 500 / 3 000). */
export const POP_COUNTS = largestRemainder(N_DAY, [...SHARES]);
export const POP_CRASHES = POP_COUNTS.map((c, k) => Math.round(c * CRASH[k]));
export const POP_CRASH_SHARE = POP_CRASHES.reduce((a, b) => a + b, 0) / N_DAY;

/** Granica 5% chi-kwadrat dla trzech kategorii (2 stopnie swobody): szansa przekroczenia = 5%. */
export const CHI_LIMIT = -2 * Math.log(0.05);
export const chiSf = (x: number): number => chi2Sf(x, 2);
export function chiOf(obs: readonly number[], shares: readonly number[] = SHARES): { stat: number; p: number; expected: number[]; parts: number[] } {
  const r = compositionChiSquare([...obs], [...shares]);
  const expected = r.rows.map((x) => x.expected);
  return { stat: r.statistic, p: r.pValue, expected, parts: obs.map((o, k) => (o - expected[k]) ** 2 / expected[k]) };
}

// ── sampler A: słaby sprzęt gubi część wybranych sesji ──
export const A_LOSS = 0.4;
export const OBS_A = POP_COUNTS.map((c, k) => c * RATE * (k === 0 ? 1 - A_LOSS : 1));
export const N_A = OBS_A.reduce((a, b) => a + b, 0);
/** Zdrowy przykład składu (specyfikacja) — kotwica do porównania. */
export const HEALTHY_EXAMPLE = [108, 232, 160] as const;

// ── sampler B: gubi sesje dłuższe niż próg ──
export const B_MAX_MIN = 60;
export const tailShare = (maxMin: number): number => normalSf(Math.log(maxMin / MEDIAN_MIN) / SIGMA);
export const B_LOST = tailShare(B_MAX_MIN);
export const N_KS = 500;
export const N_KS_BIG = 2000;
export const KS_LIMIT_COEF = 1.36;
export const KS_MEDIAN_COEF = 0.83;
export const ksLimit = (n: number): number => KS_LIMIT_COEF / Math.sqrt(n);
export const ksMedian = (n: number): number => KS_MEDIAN_COEF / Math.sqrt(n);
/** Od ilu sesji granica 5% spada poniżej odstępu B: (1,36 / odstęp)². */
export const ksCrossN = (gap: number): number => (KS_LIMIT_COEF / gap) ** 2;
/** Szansa, że zdrowa próba n sesji da odstęp ≥ d (rozkład graniczny Kołmogorowa). */
export function ksChance(d: number, n: number): number {
  const x = Math.sqrt(n) * d;
  if (x <= 0) return 1;
  let s = 0;
  for (let k = 1; k <= 100; k++) {
    const t = Math.exp(-2 * k * k * x * x);
    s += k % 2 ? t : -t;
    if (t < 1e-17) break;
  }
  return Math.min(1, Math.max(0, 2 * s));
}

// ── sampler C: gubi część sesji z awarią w każdej klasie ──
export const C_LOSS = 0.5;
export const KEPT_C = POP_COUNTS.map((c, k) => c - POP_CRASHES[k] * C_LOSS);
export const N_KEPT_C = KEPT_C.reduce((a, b) => a + b, 0);
export const CRASH_KEPT_C = POP_CRASHES.reduce((a, b) => a + b * (1 - C_LOSS), 0);
export const CRASH_SHARE_C = CRASH_KEPT_C / N_KEPT_C;
/** Oczekiwany skład dziennej próby samplera C (5% z tego, co przeżyło). */
export const OBS_C = KEPT_C.map((c) => c * RATE);

// ── wykres kontrolny ──
export const DAYS = 30;
export const BREAK_DAY = 15;
/** Utrata na słabym sprzęcie, przy której sampler daje ok. 460 sesji dziennie. */
export const SHIFT_LOSS = 0.32;
export const SHIFT_RATE = RATE * (1 - SHARES[0] * SHIFT_LOSS);
export const SHIFT_EXPECTED = expectedCount(N_DAY, SHIFT_RATE);
export const BAND_K = 3;
export const STREAM_B = 1, STREAM_DAYS = 2, STREAM_SANDBOX = 3;

/** Liczby sesji w próbie w kolejnych dniach (dni od 1); od `breakDay` szansa spada do `brokenRate`. */
export function drawDays(rng: Rng, days: number, breakDay: number, n: number, rate: number, brokenRate: number): number[] {
  return Array.from({ length: days }, (_, i) => sampleBinomial(rng, n, i + 1 >= breakDay ? brokenRate : rate));
}
export const controlDays = (env: Env): number[] => drawDays(env.rng(STREAM_DAYS), DAYS, BREAK_DAY, N_DAY, RATE, SHIFT_RATE);
/** Suma odchyleń od oczekiwanej od początku okresu. */
export function cumulative(days: readonly number[], expected: number): number[] {
  let s = 0;
  return days.map((d) => (s += d - expected));
}
/** z dla sumy dni od `fromDay` do końca: (suma obserwowanych − suma oczekiwanych) / √(liczba dni × wariancja dnia). */
export function sumZ(days: readonly number[], fromDay: number, expected: number, varDay: number): { sum: number; exp: number; sd: number; z: number; k: number } {
  const part = days.slice(fromDay - 1), k = part.length, sum = part.reduce((a, b) => a + b, 0), exp = k * expected, sd = Math.sqrt(k * varDay);
  return { sum, exp, sd, z: (sum - exp) / sd, k };
}

// ── populacja dnia i samplery (piaskownica, krok 4) ──
export interface Pop { n: number; dur: Float64Array; sorted: Float64Array; hw: Uint8Array; crash: Uint8Array; counts: number[]; crashes: number }
const popCache = new Map<number, Pop>();
export function popOf(n: number): Pop {
  const hit = popCache.get(n);
  if (hit) return hit;
  const rng = new Rng(POP_SEED);
  // długości rosnąco (siatka kwantyli); klasy sprzętu potasowane, więc niezależne od długości
  const sorted = durationsFromZ(Float64Array.from({ length: n }, (_, i) => normalQuantile((i + 0.5) / n)), MEDIAN_MIN, SIGMA);
  const counts = largestRemainder(n, [...SHARES]), hw = new Uint8Array(n), crash = new Uint8Array(n);
  const seen = [0, 0, 0], crashN = counts.map((c, k) => Math.round(c * CRASH[k]));
  const lab: number[] = [];
  counts.forEach((c, k) => { for (let i = 0; i < c; i++) lab.push(k); });
  rng.shuffle(lab);
  for (let i = 0; i < n; i++) { const k = lab[i]; hw[i] = k; crash[i] = seen[k]++ < crashN[k] ? 1 : 0; }
  const pop: Pop = { n, dur: sorted, sorted, hw, crash, counts, crashes: crashN.reduce((a, b) => a + b, 0) };
  popCache.set(n, pop);
  return pop;
}

export type SamplerKind = 'zdrowy' | 'A' | 'B' | 'C';
export interface SamplerCfg { kind: SamplerKind; rate: number; lossA: number; maxB: number; lossC: number }
/** Czy sesja przeżywa usterkę (bez losowania wyboru). Zwraca szansę przeżycia. */
function survive(pop: Pop, i: number, c: SamplerCfg): number {
  if (c.kind === 'A') return pop.hw[i] === 0 ? 1 - c.lossA : 1;
  if (c.kind === 'B') return pop.dur[i] <= c.maxB ? 1 : 0;
  if (c.kind === 'C') return pop.crash[i] ? 1 - c.lossC : 1;
  return 1;
}
/** Udział sesji, które przeżyłyby usterkę (szansa dzienna = szansa × ten udział). */
export function survivalShare(pop: Pop, c: SamplerCfg): number {
  let s = 0;
  for (let i = 0; i < pop.n; i++) s += survive(pop, i, c);
  return s / pop.n;
}
export interface SampleStats { n: number; counts: number[]; crashes: number; dur: Float64Array }
export function drawSample(pop: Pop, c: SamplerCfg, rng: Rng): SampleStats {
  const counts = [0, 0, 0], dur: number[] = [];
  let crashes = 0;
  for (let i = 0; i < pop.n; i++) {
    const u = rng.float(), v = rng.float();
    if (u >= c.rate || v >= survive(pop, i, c)) continue;
    counts[pop.hw[i]]++;
    crashes += pop.crash[i];
    dur.push(pop.dur[i]);
  }
  return { n: dur.length, counts, crashes, dur: Float64Array.from(dur) };
}
/** Próba dokładnie k sesji spośród tych, które przeżyły usterkę (krok 4). */
export function drawFixedSample(pop: Pop, c: SamplerCfg, k: number, rng: Rng): Float64Array {
  const idx: number[] = [];
  for (let i = 0; i < pop.n; i++) if (survive(pop, i, c) > 0) idx.push(i);
  for (let i = 0; i < k; i++) { const j = rng.int(i, idx.length - 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return Float64Array.from(idx.slice(0, k), (i) => pop.dur[i]);
}
/** Największy odstęp schodków próby i całości oraz miejsce (min), w którym występuje. */
export function ksGap(sample: ArrayLike<number>, pop: Pop): { d: number; at: number } {
  if (sample.length === 0) return { d: NaN, at: NaN };
  const r = ksTwoSample(sample, pop.sorted);
  return { d: r.statistic, at: r.location };
}
export const countAbove = (xs: ArrayLike<number>, t: number): number => { let c = 0; for (let i = 0; i < xs.length; i++) if (xs[i] > t) c++; return c; };

/** Pas 95% liczby sesji w próbie (rachunek dokładny z rozkładu dwumianowego). */
export function band95(n: number, rate: number): [number, number] {
  const e = n * rate, sd = Math.sqrt(n * rate * (1 - rate));
  let lo = Math.max(0, Math.floor(e - 4 * sd));
  while (binomialCdf(lo, n, rate) < 0.025) lo++;
  let hi = lo;
  while (binomialCdf(hi, n, rate) < 0.975) hi++;
  return [lo, hi];
}

export const STEP_ORDER = ['cechy', 'liczebnosc', 'sklad', 'rozklad', 'kontrola', 'awarie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
