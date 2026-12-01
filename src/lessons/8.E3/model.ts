/**
 * Lekcja 8.E3 „Test Andersona–Darlinga” — stałe i czyste obliczenia (bez tekstów).
 * Dane: 40 czasów ładowania strefy Taras (stałe ze specyfikacji); specyfikacja dostawcy: rozkład logarytmiczno-normalny
 * z medianą 3,5 s i rozrzutem logarytmów 0,4. Test Andersona–Darlinga dla rozkładu ustalonego z góry jest lokalny
 * (w src/stats/htest-fit.ts jest tylko wersja dla normalności z parametrami z danych).
 *
 * Rachunek A² idzie w „poziomach dystrybuanty”: u = F(x) = jaki odsetek specyfikacji leży poniżej wartości.
 * Wzór robocy: A² = −n − (1 / n) × suma (2i − 1) × [ln u_i + ln(1 − u_(n+1−i))]. Ten sam wynik daje całka
 * n × ∫ (schodki − krzywa)² / (F × (1 − F)) dF, którą liczymy w całości po odcinkach między schodkami (adPieces).
 */
import { normalCdf } from '../../stats/prob';
import { normalQuantile } from '../../stats/dist';
import { kolmogorovExactCdf, kolmogorovSf, ksOneSample, makeResult, step, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

/** 40 czasów ładowania Tarasu (s), rosnąco. */
export const LOADS: readonly number[] = [
  1.7, 1.7, 2.4, 2.4, 2.5, 2.5, 2.5, 2.6, 2.8, 2.9, 2.9, 3.0, 3.1, 3.2, 3.2, 3.2, 3.3, 3.6, 3.8, 3.9,
  4.0, 4.0, 4.1, 4.3, 4.3, 4.6, 4.6, 4.9, 5.0, 5.2, 5.7, 6.2, 6.2, 6.8, 7.6, 8.6, 9.3, 11.0, 13.1, 13.7,
];
export const N = LOADS.length;
/** Specyfikacja dostawcy: mediana (s) i rozrzut logarytmów. */
export const MEDIAN_SPEC = 3.5;
export const SIGMA = 0.4;
export const ALPHA = 0.05;
/** Zaokrąglenie progu „ponad 9 s” użyte w pytaniu (blisko p99 specyfikacji). */
export const TAIL_S = 9;
/** Środek osi w pytaniu predykcji (s). */
export const MID_RANGE: readonly [number, number] = [3, 5];
/** Granice podziału osi dystrybuanty: dolne 10% / środek / górne 10%. */
export const CUTS: readonly number[] = [0.1, 0.9];
export const RESAMPLES = 10_000;
/** „Doczyt” w opowieści lekcji: odsetek ładowań wydłużonych i mnożnik (moc offline). */
export const DOCZYT_SHARE = 0.1;
export const DOCZYT_MULT = 2.5;
/** Moc przy takim „doczycie” w próbach po 40 ładowań (offline, Python, 200 000 światów): KS 15,0%, AD 32,9%. */
export const POWER_KS = 0.15;
export const POWER_AD = 0.33;
export const POWER_WORLDS = 4_000;
/** Przesunięcie mediany użyte w pułapce 1 (+20%). */
export const SHIFT_DEMO = 0.2;
/** Strumienie losowania (801/802 zajmuje szablon karty). */
export const STREAM_SANDBOX = 3;
export const STREAM_TRIALS = 4;
export const STREAM_TRAP1 = 5;
export const STREAM_FIT = 7;
export const STREAM_TRAP1_TRIALS = 8;

export interface Data {
  loads: number[];
}
export const lessonData = (): Data => ({ loads: [...LOADS] });

// ───────────────────────────── krzywa specyfikacji (log-normalna) ─────────────────────────────

/** Krzywa log-normalna: mu to logarytm mediany, sigma — rozrzut logarytmów. */
export interface Curve {
  mu: number;
  sigma: number;
}
export const SPEC_CURVE: Curve = { mu: Math.log(MEDIAN_SPEC), sigma: SIGMA };

export const cdfOf = (c: Curve) => (x: number): number => (x > 0 ? normalCdf(Math.log(x), c.mu, c.sigma) : 0);
export const pdfOf = (c: Curve) => (x: number): number => {
  if (!(x > 0)) return 0;
  const z = (Math.log(x) - c.mu) / c.sigma;
  return Math.exp(-0.5 * z * z) / (x * c.sigma * Math.sqrt(2 * Math.PI));
};
export const quantileOf = (c: Curve, p: number): number => Math.exp(c.mu + c.sigma * normalQuantile(p));
export const P90 = quantileOf(SPEC_CURVE, 0.9);
export const P95 = quantileOf(SPEC_CURVE, 0.95);
/** Ogon, o który pytamy: ponad p99 specyfikacji wolno tylko 1% ładowań. */
export const TAIL_SHARE = 0.01;
export const P99 = quantileOf(SPEC_CURVE, 1 - TAIL_SHARE);
/** Średnia A² w świecie zgodnym ze specyfikacją (wynik analityczny, nie zależy od liczby danych). */
export const AD_NULL_MEAN = 1;
/** Dokładność zapisu czasów (s). */
export const ROUND_S = 0.1;
/** Największy pionowy odstęp schodków od krzywej na odcinku osi [lo, hi] (siatka gęsta, schodki liczone z obu stron). */
export function maxGapIn(xs: readonly number[], cdf: (x: number) => number, lo: number, hi: number, steps = 2000): number {
  const n = xs.length;
  let best = 0;
  let k = 0;
  for (let g = 0; g <= steps; g++) {
    const t = lo + ((hi - lo) * g) / steps;
    while (k < n && xs[k] < t) k++;
    let j = k;
    while (j < n && xs[j] <= t) j++;
    const F = cdf(t);
    best = Math.max(best, Math.abs(k / n - F), Math.abs(j / n - F));
  }
  return best;
}
export const tailCount = (xs: ArrayLike<number>, above: number): number => {
  let k = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] > above) k++;
  return k;
};

/** Waga ogonów: 1 / (F × (1 − F)). */
export const weightAt = (F: number): number => 1 / (F * (1 - F));

// ───────────────────────────── rozkład A² w świecie zgodnym ze specyfikacją ─────────────────────────────

/** Szansa, że A² (rozkład graniczny, wzór Marsaglii i Marsaglii 2004) przekroczy z — działa dobrze już dla kilkunastu danych. */
export function adSf(z: number): number {
  if (!(z > 0)) return 1;
  if (z < 2) {
    const g = (0.247105 - (0.0649821 - (0.0347962 - (0.011672 - 0.00168691 * z) * z) * z) * z) * z;
    return 1 - (Math.exp(-1.2337141 / z) / Math.sqrt(z)) * (2.00012 + g);
  }
  const c = 1.0776 - (2.30695 - (0.43424 - (0.082433 - (0.008056 - 0.0003146 * z) * z) * z) * z) * z;
  return -Math.expm1(-Math.exp(c));
}
/** Gęstość A² (pochodna dystrybuanty, różnica centralna). */
export function adPdf(z: number): number {
  if (z <= 0.02) return 0;
  const h = 1e-4;
  return Math.max(0, (adSf(z - h) - adSf(z + h)) / (2 * h));
}
/** Granica 5%: A² większe niż ona zdarza się w świecie zgodnym ze specyfikacją w 5% prób. */
export const AD_LIMIT = ((): number => {
  let lo = 0.5;
  let hi = 6;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (adSf(mid) > ALPHA) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
})();

// ───────────────────────────── miara A² ─────────────────────────────

const EPS = 1e-300;
const clampU = (u: number): number => Math.min(1 - 1e-16, Math.max(EPS, u));

/** Poziomy dystrybuanty posortowanych danych dla krzywej. */
export function levels(xsSorted: ArrayLike<number>, cdf: (x: number) => number): Float64Array {
  const u = new Float64Array(xsSorted.length);
  for (let i = 0; i < u.length; i++) u[i] = clampU(cdf(xsSorted[i]));
  return u;
}

/** Wzór roboczy na posortowanych poziomach: A² = −n − (1 / n) × suma (2i − 1) × [ln u_i + ln(1 − u_(n+1−i))]. */
export function a2OfLevels(u: ArrayLike<number>): number {
  const n = u.length;
  let s = 0;
  for (let i = 0; i < n; i++) s += (2 * i + 1) * (Math.log(u[i]) + Math.log(1 - u[n - 1 - i]));
  return -n - s / n;
}

/** Największy odstęp schodków od krzywej (KS) na posortowanych poziomach. */
export function dOfLevels(u: ArrayLike<number>): number {
  const n = u.length;
  let d = 0;
  for (let i = 0; i < n; i++) d = Math.max(d, (i + 1) / n - u[i], u[i] - i / n);
  return d;
}

/**
 * A² rozbite na części osi dystrybuanty (granice `cuts`): całka n × (schodki − krzywa)² / (F × (1 − F)) dF liczona
 * dokładnie po odcinkach między kolejnymi poziomami (na odcinku schodki stoją na c = i / n, a (c − u)² / (u (1 − u))
 * = −1 + c² / u + (1 − c)² / (1 − u)). Suma części = A².
 */
export function adPieces(u: ArrayLike<number>, cuts: readonly number[] = CUTS): number[] {
  const n = u.length;
  const zones = [0, ...cuts, 1];
  const out = new Array<number>(zones.length - 1).fill(0);
  for (let i = 0; i <= n; i++) {
    const c = i / n;
    const a = i === 0 ? 0 : u[i - 1];
    const b = i === n ? 1 : u[i];
    for (let k = 0; k < out.length; k++) {
      const lo = Math.max(a, zones[k]);
      const hi = Math.min(b, zones[k + 1]);
      if (!(hi > lo)) continue;
      let g = -(hi - lo);
      if (c > 0) g += c * c * Math.log(hi / lo);
      if (c < 1) g -= (1 - c) * (1 - c) * Math.log((1 - hi) / (1 - lo));
      out[k] += n * g;
    }
  }
  return out;
}

/** Wynik testu Andersona–Darlinga dla rozkładu ustalonego z góry; p z rozkładu granicznego (`adSf`). */
export function resultFromLevels(u: ArrayLike<number>): TestResult {
  const a2 = a2OfLevels(u);
  return makeResult({
    test: 'anderson-darling-fixed', name: 'Andersona–Darlinga (rozkład ustalony z góry)', statistic: a2, statisticName: 'A²', pValue: adSf(a2),
    alternative: 'greater', method: 'asymptotic',
    steps: [step('n', 'liczba danych', u.length), step('A2', 'A²', a2)],
    details: { pieces: adPieces(u) },
  });
}

/** Test Andersona–Darlinga: dane i dystrybuanta rozkładu ustalonego z góry. */
export function andersonDarling(xs: ArrayLike<number>, cdf: (x: number) => number): TestResult {
  return resultFromLevels(levels(Float64Array.from(xs).sort(), cdf));
}

/** Test lekcji: 40 ładowań wobec specyfikacji. */
export const adTest = (d: Data): TestResult => andersonDarling(d.loads, cdfOf(SPEC_CURVE));
/** KS z lekcji 8.E2 na tych samych danych (dokładne p). */
export const ksTest = (d: Data): TestResult => ksOneSample(d.loads, cdfOf(SPEC_CURVE), { method: 'exact' });

/** Miejsce największego odstępu KS (s) z kroków wyniku testu. */
export const ksWhere = (r: TestResult): number => {
  const s = r.steps.find((x) => x.key === 'location');
  return typeof s?.value === 'number' ? s.value : NaN;
};

/** Jedno losowanie z rozkładu A² w świecie zgodnym ze specyfikacją: n jednostajnych poziomów, posortowanych. */
export function drawA2(n: number, rng: Rng): number {
  const u = new Float64Array(n);
  for (let i = 0; i < n; i++) u[i] = clampU(rng.float());
  u.sort();
  return a2OfLevels(u);
}

// ───────────────────────────── KS: rozkład D i granica ─────────────────────────────

/** Granica 5% dla D (n danych, rozkład ustalony z góry); dla n > 300 wzór przybliżony. */
const ksCritMemo = new Map<number, number>();
export function ksCritical(n: number): number {
  let c = ksCritMemo.get(n);
  if (c === undefined) {
    if (n > 300) c = 1.358 / (Math.sqrt(n) + 0.12 + 0.11 / Math.sqrt(n));
    else {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2;
        if (kolmogorovExactCdf(n, mid) < 1 - ALPHA) lo = mid;
        else hi = mid;
      }
      c = (lo + hi) / 2;
    }
    ksCritMemo.set(n, c);
  }
  return c;
}
/** Typowe D (mediana rozkładu D przy n danych z rozkładu ustalonego z góry; dokładnie do n = 300). */
export function ksMedian(n: number): number {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (n <= 300 ? kolmogorovExactCdf(n, mid) < 0.5 : 1 - kolmogorovSf(Math.sqrt(n) * mid) < 0.5) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
/** Wartość p testu KS dla D (dokładna do n = 300, potem rozkład graniczny). */
export const ksP = (n: number, d: number): number => (n <= 300 ? Math.min(1, Math.max(0, 1 - kolmogorovExactCdf(n, d))) : kolmogorovSf(Math.sqrt(n) * d));

/** Szanse kolejnych przedziałów D w świecie zgodnym ze specyfikacją (dokładnie, bez losowania). */
export const D_DOMAIN: [number, number] = [0, 0.4];
export const D_BINS = 40;
const dBinsMemo = new Map<number, number[]>();
export function dBinProbs(n: number): number[] {
  let b = dBinsMemo.get(n);
  if (!b) {
    const w = (D_DOMAIN[1] - D_DOMAIN[0]) / D_BINS;
    b = Array.from({ length: D_BINS }, (_, i) => Math.max(0, kolmogorovExactCdf(n, D_DOMAIN[0] + (i + 1) * w) - (i === 0 ? 0 : kolmogorovExactCdf(n, D_DOMAIN[0] + i * w))));
    dBinsMemo.set(n, b);
  }
  return b;
}

// ───────────────────────────── piaskownica i pułapki: ładowania ze „światów” ─────────────────────────────

export type FitMode = 'none' | 'spread' | 'median' | 'both';
export const FIT_MODES: readonly FitMode[] = ['none', 'spread', 'median', 'both'];
export const FIT_LABELS: Record<FitMode, string> = { none: 'nic', spread: 'tylko rozrzut', median: 'tylko medianę', both: 'medianę i rozrzut' };

export interface World {
  n: number;
  /** Odsetek ładowań wydłużonych („doczyt”) i mnożnik. */
  share: number;
  mult: number;
  /** Przesunięcie mediany (ułamek: 0,2 = +20%). */
  shift: number;
}

/** Logarytmy n ładowań z jednego świata (rosnąco). */
export function drawLogs(w: World, rng: Rng): Float64Array {
  const mu = SPEC_CURVE.mu + Math.log(1 + w.shift);
  const stretch = Math.log(w.mult);
  const out = new Float64Array(w.n);
  for (let i = 0; i < w.n; i++) {
    let l = mu + SIGMA * rng.normal(0, 1);
    if (w.share > 0 && rng.bool(w.share)) l += stretch;
    out[i] = l;
  }
  return out.sort();
}

/** Krzywa dopasowana do danych według trybu: medianę z logarytmów (ich średnia) i/lub rozrzut (przez liczbę danych). */
export function fitCurve(logs: ArrayLike<number>, mode: FitMode): Curve {
  const n = logs.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += logs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (logs[i] - m) ** 2;
  const sd = Math.sqrt(ss / n);
  return { mu: mode === 'median' || mode === 'both' ? m : SPEC_CURVE.mu, sigma: mode === 'spread' || mode === 'both' ? Math.max(sd, 1e-6) : SIGMA };
}

/** Poziomy dystrybuanty (rosnąco) dla logarytmów i krzywej. */
export function levelsOfLogs(logsSorted: ArrayLike<number>, c: Curve): Float64Array {
  const u = new Float64Array(logsSorted.length);
  for (let i = 0; i < u.length; i++) u[i] = clampU(normalCdf(logsSorted[i], c.mu, c.sigma));
  return u;
}

export interface Alarms {
  trials: number;
  ks: number;
  ad: number;
}
/** Jedna próba: czy KS i AD alarmują (granice 5% jak dla rozkładu ustalonego z góry). */
export function trialAlarms(w: World, mode: FitMode, rng: Rng): { ks: boolean; ad: boolean } {
  const logs = drawLogs(w, rng);
  const u = levelsOfLogs(logs, fitCurve(logs, mode));
  return { ks: dOfLevels(u) > ksCritical(w.n), ad: a2OfLevels(u) > AD_LIMIT };
}

// ───────────────────────────── zadanie 3: dopasowanie parametrów do tych samych danych ─────────────────────────────

export const FIT_WORLDS = 4_000;
export const FIT_THRESHOLD = 0.01;
/** Odsetki alarmów AD (granica jak dla rozkładu ustalonego z góry) w światach zgodnych ze specyfikacją, na wspólnych liczbach losowych. */
export function fitAlarmRates(rng: Rng, worlds: number = FIT_WORLDS, n: number = N): number[] {
  const counts = [0, 0, 0, 0];
  const logs = new Float64Array(n);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) logs[i] = SPEC_CURVE.mu + SIGMA * rng.normal(0, 1);
    const sorted = Float64Array.from(logs).sort();
    FIT_MODES.forEach((mode, k) => {
      if (a2OfLevels(levelsOfLogs(sorted, fitCurve(sorted, mode))) > AD_LIMIT) counts[k]++;
    });
  }
  return counts.map((c) => c / worlds);
}
