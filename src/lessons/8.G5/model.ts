/**
 * Lekcja 8.G5 „Testy stacjonarności (ADF, KPSS)” — stałe i czyste obliczenia (bez tekstów).
 * Dane kroków to dwa stałe szeregi po 60 dni (A: czas klatki w Arenie, B: aktywni gracze); od ziarna zależą tylko:
 * symulacja błądzeń (odpowiednik symulacyjny), światy piaskownicy, pułapki i zadania 3.
 * Spis: DATA — szeregi; analyse — liczby ADF i KPSS jednego szeregu; nullPdf/nullCdf — świat bez efektu ADF;
 * drawWorld — szereg z pamięcią / błądzący z trendem i skokiem; decide — dwa testy i pole tabeli 2 × 2.
 */
import { sd as sdOf } from '../../stats/describe';
import { adfTest, kpssTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { cusumPath, randomWalk } from '../../stats/timeseries';
import { generateSeries } from '../../world';

// ───────────────────────────── dane ─────────────────────────────

/** Szereg A: średni dzienny czas klatki w Arenie [ms], 60 dni (szum z pamięcią 0,5 wokół 20 ms). */
export const SERIES_A: readonly number[] = [
  19.4, 20.5, 19.8, 18.8, 19.2, 20.6, 19.8, 20.5, 19.9, 19.5, 20.2, 20.5, 20.2, 20.3, 19.9, 20.6, 20.6, 20.2, 20.6, 20.6, 19.2, 19.8, 19.8, 20.2, 21.0, 21.1, 20.4,
  20.7, 19.9, 21.1, 21.3, 20.8, 20.6, 20.2, 19.7, 19.3, 19.7, 19.7, 20.1, 20.1, 20.3, 18.8, 19.8, 19.3, 20.3, 21.3, 20.9, 19.3, 20.2, 20.9, 21.3, 19.8, 19.9, 18.6,
  18.2, 18.6, 18.9, 20.1, 20.1, 20.8,
];
/** Szereg B: liczba aktywnych graczy dziennie, 60 dni (błądzenie losowe o kroku ±12). */
export const SERIES_B: readonly number[] = [
  393, 371, 397, 398, 386, 384, 378, 377, 391, 379, 377, 367, 373, 365, 371, 360, 335, 344, 359, 343, 353, 342, 335, 336, 332, 317, 323, 313, 317, 302, 281, 287, 283, 278,
  288, 283, 283, 290, 308, 299, 305, 303, 304, 296, 301, 275, 273, 276, 263, 257, 267, 271, 265, 250, 256, 241, 236, 254, 271, 244,
];
export const N_DAYS = SERIES_A.length;
/** Granice KPSS 10%, 5%, 2,5%, 1% dla wersji ze stałą i trendem (z biblioteki). */
export const KPSS_CRITICAL_TREND: readonly number[] = kpssTest(SERIES_B, { regression: 'ct' }).steps.find((s) => s.key === 'critical')!.value as readonly number[];
export interface Data {
  a: readonly number[];
  b: readonly number[];
}
export const lessonData = (): Data => ({ a: SERIES_A, b: SERIES_B });

export const ALPHA = 0.05;
/** Poziomy z tablic: ADF 1%, 5%, 10%; KPSS 10%, 5%, 2,5%, 1% (w kolejności granic z bibliotek). */
export const ADF_LEVELS: readonly number[] = [0.01, 0.05, 0.1];
export const KPSS_LEVELS: readonly number[] = [0.1, 0.05, 0.025, 0.01];
/** Poniżej tej wartości piszemy „p < …” zamiast liczby. */
export const P_FLOOR = 0.001;
export const DIGITS_G = 3; // γ
export const DIGITS_SE = 4; // błąd γ
export const DIGITS_TAU = 2;
export const DIGITS_ETA = 3;
export const DIGITS_P = 2;
export const RESAMPLES = 5000;
/** Ile błądzeń losowych stoi za tablicą świata bez efektu ADF (offline). */
export const NULL_WALKS = 2_000_000;
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_TRAP = 5;
export const STREAM_TASK3 = 6;

// ───────────────────────────── świat bez efektu ADF: tau błądzenia losowego ─────────────────────────────

/**
 * Gęstość tau w świecie „szereg błądzi” (60 punktów, prosty Dickey–Fuller ze stałą, bez opóźnionych zmian) na siatce co 0,2
 * od −5,4 do 2,6. Policzona offline z 2 000 000 błądzeń losowych (python/numpy; histogram o szerokości 0,2).
 * Tablica MacKinnona podaje z niej tylko trzy punkty (1%, 5%, 10%); stąd też wartość p dla dowolnego tau.
 */
const NULL_X0 = -5.4;
const NULL_DX = 0.2;
const NULL_DENSITY: readonly number[] = [
  0.00008, 0.00021, 0.00036, 0.0007, 0.00126, 0.00256, 0.00447, 0.00808, 0.01413, 0.02398, 0.03952, 0.06381, 0.09743, 0.14296, 0.20348, 0.27348, 0.34899, 0.42259, 0.481, 0.50353,
  0.48558, 0.43087, 0.35727, 0.28407, 0.22468, 0.17278, 0.13133, 0.09505, 0.06669, 0.04542, 0.02919, 0.01835, 0.01134, 0.00665, 0.00373, 0.00209, 0.00109, 0.00055, 0.00025, 0.00019, 0.00004,
];
export const NULL_DOMAIN: [number, number] = [NULL_X0, NULL_X0 + NULL_DX * (NULL_DENSITY.length - 1)];

/** Skumulowane pole pod łamaną gęstością w węzłach siatki (bez normalizacji). */
const NULL_CUM: number[] = (() => {
  const cum = [0];
  for (let i = 1; i < NULL_DENSITY.length; i++) cum.push(cum[i - 1] + ((NULL_DENSITY[i] + NULL_DENSITY[i - 1]) / 2) * NULL_DX);
  return cum;
})();
const NULL_TOTAL = NULL_CUM[NULL_CUM.length - 1];

export function nullPdf(x: number): number {
  const u = (x - NULL_X0) / NULL_DX;
  if (u < 0 || u > NULL_DENSITY.length - 1) return 0;
  const i = Math.min(Math.floor(u), NULL_DENSITY.length - 2);
  const f = u - i;
  return (NULL_DENSITY[i] + (NULL_DENSITY[i + 1] - NULL_DENSITY[i]) * f) / NULL_TOTAL;
}

/** Szansa tau nie większego niż x w świecie „szereg błądzi” (lewy ogon = wartość p testu ADF). */
export function nullCdf(x: number): number {
  const u = (x - NULL_X0) / NULL_DX;
  if (u <= 0) return 0;
  if (u >= NULL_DENSITY.length - 1) return 1;
  const i = Math.floor(u);
  const f = (u - i) * NULL_DX;
  const p0 = NULL_DENSITY[i];
  const p1 = NULL_DENSITY[i + 1];
  const slope = (p1 - p0) / NULL_DX;
  return (NULL_CUM[i] + p0 * f + 0.5 * slope * f * f) / NULL_TOTAL;
}

/** tau prostego Dickeya–Fullera (zmiana dziś względem poziomu wczoraj, ze stałą) — wersja szybka do symulacji. */
export function dfTau(y: ArrayLike<number>): number {
  const m = y.length - 1;
  let sx = 0;
  let sd = 0;
  for (let t = 0; t < m; t++) {
    sx += y[t];
    sd += y[t + 1] - y[t];
  }
  const mx = sx / m;
  const md = sd / m;
  let sxx = 0;
  let sxd = 0;
  let sdd = 0;
  for (let t = 0; t < m; t++) {
    const dx = y[t] - mx;
    const dd = y[t + 1] - y[t] - md;
    sxx += dx * dx;
    sxd += dx * dd;
    sdd += dd * dd;
  }
  const gamma = sxd / sxx;
  const rss = sdd - gamma * sxd;
  return gamma / Math.sqrt(rss / (m - 2) / sxx);
}

/** Jedno losowanie symulacji: tau błądzenia losowego o tej samej długości co szereg. */
export function walkTauDraw(n: number): (rng: Rng) => number {
  return (rng) => dfTau(randomWalk(n, rng, 1, 0));
}

/** Prosty Dickey–Fuller (bez opóźnionych zmian) z wartością p z tabeli świata bez efektu. */
export function simpleAdf(y: readonly number[]): TestResult {
  const r = adfTest(y, { lags: 0 });
  return { ...r, pValue: nullCdf(r.statistic), method: 'tablica z symulacji', warnings: [] };
}

// ───────────────────────────── liczby jednego szeregu ─────────────────────────────

export interface Analysis {
  n: number;
  /** Poziom wczoraj (dni 1…n−1), jego średnia i odchylenia od niej. */
  yesterday: number[];
  meanYesterday: number;
  dev: number[];
  /** Zmiana dziś (dni 2…n). */
  change: number[];
  meanChange: number;
  /** Suma iloczynów odchylenie × zmiana i suma kwadratów odchyleń. */
  sumProducts: number;
  sumSquares: number;
  gamma: number;
  se: number;
  tau: number;
  nobs: number;
  critical: number[];
  adfP: number;
  /** Wersja rozszerzona (domyślna liczba opóźnionych zmian). */
  lags3: number;
  tau3: number;
  mean: number;
  sum: number;
  sd0: number;
  /** Narastające sumy odchyleń od średniej. */
  path: number[];
  /** Największa |narastająca suma| w jednostkach rozrzutu dnia (sd0). */
  maxPath: number;
  /** Suma kwadratów narastających sum i wariancja długookresowa w jednostkach (rozrzut dnia)². */
  sumS2Scaled: number;
  longRunScaled: number;
  eta: number;
  sumS2: number;
  longRun: number;
  kpssLags: number;
  kpssP: number;
  kpssCritical: number[];
}

const cache = new WeakMap<readonly number[], Analysis>();

export function analyse(y: readonly number[]): Analysis {
  let a = cache.get(y);
  if (a) return a;
  const n = y.length;
  const yesterday = y.slice(0, n - 1);
  const change = y.slice(1).map((v, i) => v - y[i]);
  const meanYesterday = yesterday.reduce((s, v) => s + v, 0) / yesterday.length;
  const dev = yesterday.map((v) => v - meanYesterday);
  const meanChange = change.reduce((s, v) => s + v, 0) / change.length;
  const adf = simpleAdf(y);
  const ext = adfTest(y);
  const kp = kpssTest(y);
  const step = (r: TestResult, key: string): number => r.steps.find((s) => s.key === key)!.value as number;
  const mean = y.reduce((s, v) => s + v, 0) / n;
  const sd0 = sdOf(y, 0);
  const path = Array.from(cusumPath(y).path);
  a = {
    n,
    yesterday,
    meanYesterday,
    dev,
    change,
    meanChange,
    sumProducts: dev.reduce((s, d, i) => s + d * change[i], 0),
    sumSquares: dev.reduce((s, d) => s + d * d, 0),
    gamma: step(adf, 'gamma'),
    se: step(adf, 'gamma') / adf.statistic,
    tau: adf.statistic,
    nobs: step(adf, 'nobs'),
    critical: (adf.details as { critical: number[] }).critical,
    adfP: adf.pValue,
    lags3: step(ext, 'lags'),
    tau3: ext.statistic,
    mean,
    sum: y.reduce((t, v) => t + v, 0),
    sd0,
    path,
    maxPath: Math.max(...path.map((v) => Math.abs(v))) / sd0,
    sumS2Scaled: step(kp, 'sumS2') / sd0 ** 2,
    longRunScaled: step(kp, 'longRunVariance') / sd0 ** 2,
    eta: kp.statistic,
    sumS2: step(kp, 'sumS2'),
    longRun: step(kp, 'longRunVariance'),
    kpssLags: step(kp, 'lags'),
    kpssP: kp.pValue,
    kpssCritical: step(kp, 'critical') as unknown as number[],
  };
  cache.set(y, a);
  return a;
}

// ───────────────────────────── dwa testy razem ─────────────────────────────

export type Version = 'c' | 'ct';
export interface Decision {
  adf: TestResult;
  kpss: TestResult;
  adfRejects: boolean;
  kpssRejects: boolean;
}

/** ADF (wersja rozszerzona) i KPSS na jednym szeregu; „odrzuca” = wartość p poniżej 5%. */
export function decide(y: ArrayLike<number>, version: Version): Decision {
  const adf = adfTest(y, { regression: version });
  const kpss = kpssTest(y, { regression: version });
  return { adf, kpss, adfRejects: adf.pValue < ALPHA, kpssRejects: kpss.pValue < ALPHA };
}

// Wersja szybka (pętle po tysiącach światów): te same liczby co adfTest i kpssTest, bez wartości p — tylko „odrzuca / nie”.

const critMemo = new Map<string, number>();
const dummy = (n: number): number[] => Array.from({ length: n }, (_, t) => Math.sin(t * 1.7) + 0.1 * t);
/** Wartość krytyczna 5% ADF dla danej długości (z adfTest, żeby nie kopiować tablicy MacKinnona). */
function adfCritical5(n: number, lags: number, reg: Version): number {
  const key = `a${n}|${lags}|${reg}`;
  let v = critMemo.get(key);
  if (v === undefined) {
    v = (adfTest(dummy(n), { lags, regression: reg }).details as { critical: number[] }).critical[1];
    critMemo.set(key, v);
  }
  return v;
}
function kpssCritical5(reg: Version): number {
  const key = `k${reg}`;
  let v = critMemo.get(key);
  if (v === undefined) {
    const crit = kpssTest(dummy(60), { regression: reg }).steps.find((s) => s.key === 'critical')!.value as readonly number[];
    v = crit[1];
    critMemo.set(key, v);
  }
  return v;
}

/** tau ADF (stała, opcjonalnie trend, `lags` opóźnionych zmian): regresja z równań normalnych na małej macierzy. */
function fastAdfTau(y: ArrayLike<number>, lags: number, reg: Version): number {
  const n = y.length;
  let mu = 0;
  for (let t = 0; t < n; t++) mu += y[t];
  mu /= n;
  const p = 2 + (reg === 'ct' ? 1 : 0) + lags;
  const m = n - 1 - lags;
  const row = new Float64Array(p);
  const fill = (t: number): void => {
    row[0] = y[t] - mu;
    row[1] = 1;
    let c = 2;
    if (reg === 'ct') row[c++] = (t + 1) / n;
    for (let l = 1; l <= lags; l++) row[c++] = y[t - l + 1] - y[t - l];
  };
  // Gauss–Jordan na [X'X | X'y | e0]
  const w = p + 2;
  const a = new Float64Array(p * w);
  for (let t = lags; t < n - 1; t++) {
    fill(t);
    const target = y[t + 1] - y[t];
    for (let j = 0; j < p; j++) {
      for (let k = j; k < p; k++) a[j * w + k] += row[j] * row[k];
      a[j * w + p] += row[j] * target;
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) a[j * w + k] = a[k * w + j];
    a[j * w + p + 1] = j === 0 ? 1 : 0;
  }
  for (let col = 0; col < p; col++) {
    let best = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(a[r * w + col]) > Math.abs(a[best * w + col])) best = r;
    if (best !== col) for (let k = 0; k < w; k++) [a[col * w + k], a[best * w + k]] = [a[best * w + k], a[col * w + k]];
    const piv = a[col * w + col];
    for (let k = 0; k < w; k++) a[col * w + k] /= piv;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const f = a[r * w + col];
      if (f !== 0) for (let k = 0; k < w; k++) a[r * w + k] -= f * a[col * w + k];
    }
  }
  // po eliminacji kolumna p to współczynniki, a kolumna p + 1, pierwszy wiersz, to (X'X)^-1[0][0]
  const inv00 = a[p + 1];
  let rss = 0;
  for (let t = lags; t < n - 1; t++) {
    fill(t);
    let fit = 0;
    for (let j = 0; j < p; j++) fit += row[j] * a[j * w + p];
    rss += (y[t + 1] - y[t] - fit) ** 2;
  }
  return a[p] / Math.sqrt((rss / (m - p)) * inv00);
}

/** η KPSS (stała albo stała i trend; domyślne opóźnienia). */
function fastKpssEta(y: ArrayLike<number>, reg: Version): number {
  const n = y.length;
  const e = new Float64Array(n);
  if (reg === 'c') {
    let mu = 0;
    for (let t = 0; t < n; t++) mu += y[t];
    mu /= n;
    for (let t = 0; t < n; t++) e[t] = y[t] - mu;
  } else {
    let sy = 0;
    let sty = 0;
    for (let t = 0; t < n; t++) {
      sy += y[t];
      sty += (t + 1) * y[t];
    }
    const tm = (n + 1) / 2;
    const my = sy / n;
    let stt = 0;
    for (let t = 0; t < n; t++) stt += (t + 1 - tm) ** 2;
    const slope = (sty - n * tm * my) / stt;
    for (let t = 0; t < n; t++) e[t] = y[t] - my - slope * (t + 1 - tm);
  }
  let s = 0;
  let sumS2 = 0;
  let lr = 0;
  for (let t = 0; t < n; t++) {
    s += e[t];
    sumS2 += s * s;
    lr += e[t] * e[t];
  }
  const L = Math.ceil(12 * (n / 100) ** 0.25);
  for (let l = 1; l <= L; l++) {
    let c = 0;
    for (let t = l; t < n; t++) c += e[t] * e[t - l];
    lr += 2 * (1 - l / (L + 1)) * c;
  }
  return sumS2 / (n * n * (lr / n));
}

/** To samo co `decide`, ale tylko „odrzuca / nie” i bardzo szybko (petle po tysiącach szeregów). */
export function decideFast(y: ArrayLike<number>, version: Version): { adfRejects: boolean; kpssRejects: boolean } {
  const lags = Math.floor(Math.cbrt(y.length - 1));
  return { adfRejects: fastAdfTau(y, lags, version) < adfCritical5(y.length, lags, version), kpssRejects: fastKpssEta(y, version) > kpssCritical5(version) };
}
export const fastTau = fastAdfTau;
export const fastEta = fastKpssEta;

export type CellId = 'stacjonarny' | 'bladzi' | 'trend-lub-zmiana' | 'za-malo';
export const CELLS: Record<CellId, { name: string; short: string }> = {
  stacjonarny: { name: 'stały poziom, do którego szereg wraca', short: 'stały poziom' },
  bladzi: { name: 'brak stałego poziomu (błądzenie, trend albo skok)', short: 'brak poziomu' },
  'trend-lub-zmiana': { name: 'sprzeczne sygnały: obejrzyj wykres', short: 'sprzeczne sygnały' },
  'za-malo': { name: 'za mało danych na rozstrzygnięcie', short: 'za mało danych' },
};
export function cellOf(adfRejects: boolean, kpssRejects: boolean): CellId {
  if (adfRejects) return kpssRejects ? 'trend-lub-zmiana' : 'stacjonarny';
  return kpssRejects ? 'bladzi' : 'za-malo';
}

// ───────────────────────────── światy do symulacji ─────────────────────────────

export const LEVEL = 20; // ms
export const NOISE_SD = 0.7; // ms, jak w szeregu A
export const RW_STEP = 0.3; // ms: krok błądzenia (pamięć 1)

export interface WorldSettings {
  n: number;
  /** Pamięć szumu 0…1; 1 = błądzenie losowe. */
  memory: number;
  /** ms na dzień. */
  trend: number;
  /** Skok w połowie szeregu [ms]. */
  step: number;
}

/** Szum światów: pamięć < 1 — szum z pamięcią ze świata Stacji (generateSeries); pamięć 1 — błądzenie losowe. */
export function drawNoise(n: number, memory: number, rng: Rng): Float64Array {
  if (memory >= 1) return randomWalk(n, rng, RW_STEP, 0);
  return generateSeries({ points: n, level: 0, weeklyAmplitude: 0, noiseSd: NOISE_SD, noiseAutocorrelation: memory }, rng).parts.noise;
}

/** Szereg czasu klatki: poziom + trend × dzień + skok od połowy + szum. */
export function drawWorld(s: WorldSettings, rng: Rng): number[] {
  const noise = drawNoise(s.n, s.memory, rng);
  const half = Math.floor(s.n / 2);
  return Array.from(noise, (e, t) => LEVEL + s.trend * t + (t >= half ? s.step : 0) + e);
}

/** Szereg stacjonarny z pamięcią (pułapka 1, zadanie 3 bez trendu). */
export const stationary = (n: number, memory: number, rng: Rng): number[] => drawWorld({ n, memory, trend: 0, step: 0 }, rng);

/** „ADF nie odrzuca” i „KPSS odrzuca” w wielu światach — do piaskownicy i pułapki. */
export interface Rates {
  done: number;
  adfRejects: number;
  kpssRejects: number;
}
export const EMPTY_RATES: Rates = { done: 0, adfRejects: 0, kpssRejects: 0 };
export const addWorld = (r: Rates, d: Pick<Decision, 'adfRejects' | 'kpssRejects'>): Rates => ({ done: r.done + 1, adfRejects: r.adfRejects + (d.adfRejects ? 1 : 0), kpssRejects: r.kpssRejects + (d.kpssRejects ? 1 : 0) });
export const share = (count: number, done: number): number => count / Math.max(1, done);

// ───────────────────────────── zadanie 3: trend udaje błądzenie ─────────────────────────────

export const TASK3_DAYS = 60;
export const TASK3_MEMORY = 0.5;
export const TASK3_WORLDS = 1500;
export const TASK3_THRESHOLD = 0.5;
export const TREND_VALUES = [0, 0.01, 0.02, 0.03, 0.05];

/** Dla każdego nachylenia: odsetek szeregów, w których ADF ze stałą NIE odrzuca, i odsetek, w których KPSS ze stałą odrzuca. Wspólne liczby losowe. */
export function trendWorlds(rng: Rng): { adfMisses: number[]; kpssRejects: number[] } {
  const adf = TREND_VALUES.map(() => 0);
  const kpss = TREND_VALUES.map(() => 0);
  for (let w = 0; w < TASK3_WORLDS; w++) {
    const noise = drawNoise(TASK3_DAYS, TASK3_MEMORY, rng.fork());
    TREND_VALUES.forEach((b, k) => {
      const y = Array.from(noise, (e, t) => LEVEL + b * t + e);
      const d = decideFast(y, 'c');
      if (!d.adfRejects) adf[k]++;
      if (d.kpssRejects) kpss[k]++;
    });
  }
  return { adfMisses: adf.map((v) => v / TASK3_WORLDS), kpssRejects: kpss.map((v) => v / TASK3_WORLDS) };
}

// ───────────────────────────── pułapka 1: pamięć stacjonarnego szeregu ─────────────────────────────

export const TRAP_MEMORIES = [0.5, 0.8, 0.9];
export const TRAP_WORLDS = 1000;
export const TRAP_DAYS = 60;
