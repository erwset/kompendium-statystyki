/**
 * Lekcja 8.A3 „Test znaków” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (dwanaście sesji testowych z Tarasu ze specyfikacji); od ziarna zależą tylko odpowiednik
 * symulacyjny, pokazy pułapek, piaskownica i światy zadania 3.
 */
import { median } from '../../stats/describe';
import { binomialPmf, tQuantile } from '../../stats/dist';
import { medianCI } from '../../stats/estimate';
import { binomialTest, signTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { DEFAULT_TELEMETRY } from '../../world';

/** Czasy ładowania (s) dwunastu sesji testowych na Tarasie (mocny sprzęt), od najkrótszego. */
export const TIMES: readonly number[] = [2.6, 2.9, 3.2, 3.4, 3.5, 3.6, 3.8, 4.1, 4.4, 5.0, 6.3, 9.8];
/** Wartość odniesienia: wymaganie produktu dla mediany czasu ładowania (s). */
export const REFERENCE_S = 3.0;
/** Liczba możliwych znaków sesji („+” albo „−”) i liczba ogonów testu dwustronnego. */
export const SIGN_CHOICES = 2;
export const TAILS = 2;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** Odpowiednik symulacyjny: tyle razy „dwanaście sesji po pół na pół”. */
export const RESAMPLES = 100_000;

export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_TRAP = 5;
export const STREAM_TRAP_WORLDS = 6;
export const STREAM_CLUSTER = 7;

/** Świat Stacji: mediana i rozrzut (w skali logarytmicznej) czasu ładowania na mocnym sprzęcie. */
export const HARDWARE_STRONG = 2;
export const LOAD_MEDIAN_S = DEFAULT_TELEMETRY.loadMedianSec[HARDWARE_STRONG];
export const LOAD_SIGMA = DEFAULT_TELEMETRY.loadSigma;

export interface Data {
  times: number[];
}

export const lessonData = (): Data => ({ times: [...TIMES] });

/** Test karty: znaków, dwustronnie, wartość odniesienia z wymagania. */
export const sign = (d: Data): TestResult => signTest(d.times, REFERENCE_S, 'two-sided', LEVEL);

// ───────────────────────────── znaki i wartość p ─────────────────────────────

export interface Signs {
  plus: number;
  minus: number;
  ties: number;
}

export function countSigns(xs: ArrayLike<number>, ref: number): Signs {
  let plus = 0;
  let minus = 0;
  let ties = 0;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] > ref) plus++;
    else if (xs[i] < ref) minus++;
    else ties++;
  }
  return { plus, minus, ties };
}

const pMemo = new Map<number, number>();
/** Wartość p dwustronna testu znaków: `plus` plusów wśród `n` sesji bez remisów (n = 0 → 1). */
export function signP(plus: number, n: number): number {
  if (n <= 0) return 1;
  const key = n * 4096 + plus;
  let p = pMemo.get(key);
  if (p === undefined) {
    p = binomialTest(plus, n, 0.5).pValue;
    pMemo.set(key, p);
  }
  return p;
}

export const isAlarm = (plus: number, n: number): boolean => n > 0 && signP(plus, n) < ALPHA;

const rateMemo = new Map<number, number>();
/** Dokładny odsetek alarmów testu znaków przy `n` sesjach bez remisów, gdy mediana naprawdę równa się normie. */
export function signAlarmRate(n: number): number {
  let r = rateMemo.get(n);
  if (r === undefined) {
    r = 0;
    for (let k = 0; k <= n; k++) if (isAlarm(k, n)) r += binomialPmf(k, n, 0.5);
    rateMemo.set(n, r);
  }
  return r;
}

/** Liczba układów plusów i minusów (z `n` sesji) z dokładnie `k` plusami. */
export const arrangements = (k: number, n: number): number => Math.round(binomialPmf(k, n, 0.5) * 2 ** n);

/** Dwie środkowe wartości szeregu (przy nieparzystej liczbie — ta sama dwa razy). */
export function middleTwo(xs: readonly number[]): [number, number] {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 === 1 ? [s[(n - 1) / 2], s[(n - 1) / 2]] : [s[n / 2 - 1], s[n / 2]];
}

export const medianOf = (xs: readonly number[]): number => median(xs);

export { medianCI };

// ───────────────────────────── dane losowane: światy, zaokrąglenie ─────────────────────────────

/** Zaokrąglenie zapisu do `step` s (0 = bez zaokrąglenia); dzielenie, nie mnożenie, żeby 3,0 zostało dokładnie 3. */
export function roundTo(x: number, step: number): number {
  if (!(step > 0)) return x;
  const inv = Math.round(1 / step);
  return Math.round(x * inv) / inv;
}

/** Czasy ładowania z rozkładu logarytmiczno-normalnego o zadanej medianie i rozrzucie (w skali logarytmicznej). */
export function drawTimes(rng: Rng, n: number, medianS: number, sigma: number): number[] {
  return Array.from({ length: n }, () => medianS * Math.exp(sigma * rng.normal()));
}

/** Prawdziwa średnia czasów log-normalnych o medianie `medianS`: mediana × e^(σ² / 2). */
export const lognormalMean = (medianS: number, sigma: number): number => medianS * Math.exp((sigma * sigma) / 2);
/** Prawdziwe odchylenie czasów log-normalnych. */
export const lognormalSd = (medianS: number, sigma: number): number => lognormalMean(medianS, sigma) * Math.sqrt(Math.exp(sigma * sigma) - 1);
/** O ile błędów standardowych średnia świata leży nad normą przy `n` sesjach. */
export const meanShift = (n: number, medianS: number, sigma: number, ref: number): number => ((lognormalMean(medianS, sigma) - ref) / lognormalSd(medianS, sigma)) * Math.sqrt(n);

const critMemo = new Map<number, number>();
const tCrit = (df: number): number => {
  let c = critMemo.get(df);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, df);
    critMemo.set(df, c);
  }
  return c;
};

/** Czy test t „średnia = norma” alarmuje (p < 0,05) na tych danych. */
export function tAlarm(xs: ArrayLike<number>, ref: number): boolean {
  const n = xs.length;
  if (n < 2) return false;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  const v = ss / (n - 1);
  if (v === 0) return m !== ref;
  return Math.abs((m - ref) / Math.sqrt(v / n)) > tCrit(n - 1);
}

export interface WorldSettings {
  n: number;
  medianS: number;
  sigma: number;
  ref: number;
  step: number;
  tiesAsMinus: boolean;
}

/** Jeden świat: czy test znaków i test t alarmują. */
export function oneWorld(rng: Rng, s: WorldSettings): { sign: boolean; t: boolean } {
  const xs = drawTimes(rng, s.n, s.medianS, s.sigma).map((x) => roundTo(x, s.step));
  const c = countSigns(xs, s.ref);
  return { sign: isAlarm(c.plus, s.tiesAsMinus ? c.plus + c.minus + c.ties : c.plus + c.minus), t: tAlarm(xs, s.ref) };
}

// ───────────────────────────── zadanie 3: sesje tych samych graczy ─────────────────────────────

export const CLUSTER_PER_PLAYER = [1, 2, 3, 4, 6, 12];
/** Rozrzut poziomu gracza i pojedynczej sesji (skala logarytmiczna); razem ok. 0,4 jak w świecie Stacji. */
export const CLUSTER_SD_PLAYER = 0.3;
export const CLUSTER_SD_SESSION = 0.265;
export const CLUSTER_WORLDS = 10_000;
export const CLUSTER_THRESHOLD = 0.15;
export const CLUSTER_EXPECTED = 4;

/**
 * Odsetek fałszywych alarmów testu znaków (mediana równa normie) dla każdej liczby sesji na gracza:
 * w każdym świecie dwanaście sesji, sesja i należy do gracza ⌊i / k⌋; wspólne liczby losowe dla wszystkich k.
 */
export function clusterRates(rng: Rng, worlds = CLUSTER_WORLDS): number[] {
  const n = TIMES.length;
  const alarm = Array.from({ length: n + 1 }, (_, k) => isAlarm(k, n));
  const hits = CLUSTER_PER_PLAYER.map(() => 0);
  const player = new Float64Array(n);
  const noise = new Float64Array(n);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) {
      player[i] = CLUSTER_SD_PLAYER * rng.normal();
      noise[i] = CLUSTER_SD_SESSION * rng.normal();
    }
    CLUSTER_PER_PLAYER.forEach((k, j) => {
      let plus = 0;
      for (let i = 0; i < n; i++) if (player[Math.floor(i / k)] + noise[i] > 0) plus++;
      if (alarm[plus]) hits[j]++;
    });
  }
  return hits.map((h) => h / worlds);
}
