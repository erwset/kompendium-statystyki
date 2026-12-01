/**
 * Lekcja 0.5 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dane: 2 000 długości sesji z rozkładu długości sesji świata Stacji (mediana i odchylenie w skali
 * logarytmicznej z src/world) oraz liczba przycięć w każdej sesji (zliczenie: Poisson z tempem × minuty).
 * Świat nie ma jeszcze osobnego generatora „tylko długości sesji” — losujemy tu tym samym przepisem co
 * generatory świata (mediana × e^(odchylenie × z)), z liczb ze src/world.
 *
 * Stan lekcji trzyma surowe wylosowane wartości `z` (z dzwonu) — długość sesji przy dowolnym odchyleniu
 * to mediana × e^(odchylenie × z), więc suwak odchylenia w piaskownicy zmienia ogon tych samych sesji.
 */
import type { Env } from '../../engine/types';
import { samplePoisson } from '../../stats/dist';
import { histogram, max, mean, median, min } from '../../stats/describe';
import { normalCdf } from '../../stats/prob';
import { DEFAULT_BEFORE_AFTER } from '../../world';

// ───────────────────────────── prawda o świecie (z src/world) ─────────────────────────────

/** Połowa sesji trwa krócej niż tyle minut. */
export const MEDIAN = DEFAULT_BEFORE_AFTER.durationMedianMin;
/** Odchylenie długości sesji w skali logarytmicznej (naturalnej). */
export const SIGMA = DEFAULT_BEFORE_AFTER.durationSigma;

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Liczba sesji z jednego dnia. */
export const N = 2000;
/** Próg ogona (min): sesje dłuższe są pomarańczowe od kroku 2. */
export const TAIL_MIN = 60;
/** Krok 1: „wszystkie sesje powyżej 100 min”. */
export const FAR_MIN = 100;
/** Oś liniowa: koszyki co 10 min, oś co najmniej do 300 min, podziałka co 50. */
export const LIN = { width: 10, max: 300, tick: 50 };
/** Oś logarytmiczna: koszyki co 0,1 dekady, oś co najmniej od 10^−0,3 ≈ 0,5 do 10^2,7 ≈ 500 min. */
export const LOG = { width: 0.1, lo: -0.3, hi: 2.7 };
/** Tempo przycięć (na minutę sesji) — tak dobrane, żeby ok. 60% sesji nie miało żadnego. */
export const CUT_RATE = 0.035;
/** Drabinka dekad w kroku 3: 1 → 10 → 100 → 1 000 min. */
export const LADDER = [1, 10, 100, 1000];
/** Krok 4, 7: odcinek osi od kreski 10 do kreski 100 min. */
export const SPAN = { lo: 10, hi: 100 };
/** Krok 4: gdzie leży ta wartość na odcinku SPAN; po kroku pojawiają się też te kreski. */
export const PROBE = 50;
export const MINOR = [20, 30, 50];
/** Krok 3: przykład „trochę więcej niż jeden krok” — mediana świata. */
export const LOG_EXAMPLE = MEDIAN;
/** Krok 6: domyślne położenie znacznika (% szerokości osi) i przykład z karty algorytmu. */
export const MARKER_DEFAULT = 50;
export const EXAMPLE_FRACTION = 0.4;
/** Predykcja kroku 4: trafione ±5 punktów, blisko ±15. */
export const GUESS_HIT = 5;
export const GUESS_NEAR = 15;
/** Krok 8: przykład wąskiego zakresu (sesje dziennie). */
export const NARROW = { lo: 1800, hi: 2400 };

/** Strumienie losowości. */
export const STREAM_MAIN = 0;
export const STREAM_CUTS = 1;
export const STREAM_TRAP = 300;
export const STREAM_TASK = 500;

/** Kolejność kroków (id). Teksty odwołują się do numerów przez `stepNo`. */
export const STEP_ORDER = ['liniowy', 'ogon', 'logarytm', 'gdzie50', 'przelacz', 'odczyt', 'srodek', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

/** Wartości z dzwonu (po jednej na sesję) — z nich długości przy każdym odchyleniu. */
export function drawZ(env: Env, stream: number = STREAM_MAIN, n: number = N): Float64Array {
  const r = env.rng(stream).fork();
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = r.normal();
  return z;
}

/** Długości sesji (min) = mediana × e^(odchylenie × z). */
export function durations(z: ArrayLike<number>, sigma: number = SIGMA): Float64Array {
  const out = new Float64Array(z.length);
  for (let i = 0; i < z.length; i++) out[i] = MEDIAN * Math.exp(sigma * z[i]);
  return out;
}

/** Liczba przycięć w każdej sesji: Poisson(tempo × długość w minutach). */
export function drawCuts(env: Env, dur: ArrayLike<number>, stream: number = STREAM_CUTS): Uint16Array {
  const r = env.rng(stream).fork();
  const out = new Uint16Array(dur.length);
  for (let i = 0; i < dur.length; i++) out[i] = samplePoisson(r, CUT_RATE * dur[i]);
  return out;
}

// ───────────────────────────── rachunek bez losowania ─────────────────────────────

/** Część sesji krótszych niż x minut (rozkład świata). */
export const shareBelow = (x: number, sigma: number = SIGMA): number => (x > 0 ? normalCdf(Math.log(x / MEDIAN) / sigma) : 0);
/**
 * Jaka część sesji nie ma ani jednego przycięcia (rachunek bez losowania): średnia z e^(−tempo × długość)
 * po rozkładzie długości — całka po z z dzwonu, liczona sumą na gęstej siatce.
 */
export function zeroCutShare(sigma: number = SIGMA, rate: number = CUT_RATE): number {
  let acc = 0;
  let w = 0;
  for (let z = -8; z <= 8; z += 0.01) {
    const phi = Math.exp((-z * z) / 2);
    acc += phi * Math.exp(-rate * MEDIAN * Math.exp(sigma * z));
    w += phi;
  }
  return acc / w;
}

/** Średnia długość sesji w świecie = mediana × e^(odchylenie² / 2). */
export const theoryMean = (sigma: number = SIGMA): number => MEDIAN * Math.exp((sigma * sigma) / 2);

// ───────────────────────────── opis danych ─────────────────────────────

export interface Summary {
  n: number;
  median: number;
  mean: number;
  max: number;
  min: number;
  /** Sesje dłuższe niż TAIL_MIN. */
  tail: number;
  /** Sesje dłuższe niż FAR_MIN. */
  far: number;
  /** Wartości ≤ 0 (nie mają logarytmu). */
  zeros: number;
}

export function summary(xs: ArrayLike<number>): Summary {
  let tail = 0;
  let far = 0;
  let zeros = 0;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] > TAIL_MIN) tail++;
    if (xs[i] > FAR_MIN) far++;
    if (xs[i] <= 0) zeros++;
  }
  return { n: xs.length, median: median(xs), mean: mean(xs), max: max(xs), min: min(xs), tail, far, zeros };
}

// ───────────────────────────── koszyki ─────────────────────────────

export interface Bins {
  scale: 'lin' | 'log';
  /** Krawędzie koszyków w minutach (liczba koszyków + 1). */
  edges: number[];
  /** Liczba wartości w koszyku: do TAIL_MIN włącznie i powyżej. */
  low: number[];
  high: number[];
  /** Zakres osi (min). */
  domain: [number, number];
  /** Szerokość koszyka: minuty (lin) albo dekady (log). */
  width: number;
}

/** Prawa krawędź osi liniowej: co najmniej `atLeast`, zaokrąglona w górę do pełnej podziałki. */
export function linDomainMax(xs: ArrayLike<number>, atLeast: number = LIN.max, tick: number = LIN.tick): number {
  return Math.max(atLeast, Math.ceil(max(xs) / tick - 1e-9) * tick);
}

/** Koszyki liniowe od 0 co `width` do `domainMax` (wielokrotność szerokości). */
export function linBins(xs: ArrayLike<number>, width: number, domainMax: number): Bins {
  const bins = Math.max(1, Math.round(domainMax / width));
  const hiMax = bins * width;
  const lo: number[] = [];
  const hi: number[] = [];
  for (let i = 0; i < xs.length; i++) (xs[i] > TAIL_MIN ? hi : lo).push(xs[i]);
  const a = histogram(lo, { min: 0, max: hiMax, bins });
  const b = histogram(hi, { min: 0, max: hiMax, bins });
  const edges = Array.from({ length: bins + 1 }, (_, k) => k * width);
  return { scale: 'lin', edges, low: Array.from(a.counts), high: Array.from(b.counts), domain: [0, hiMax], width };
}

/**
 * Koszyki logarytmiczne: krawędzie 10^(k × szerokość), oś co najmniej od 10^LOG.lo do 10^LOG.hi
 * i zawsze obejmująca wszystkie wartości dodatnie. Wartości ≤ 0 nie trafiają do żadnego koszyka.
 */
export function logBins(xs: ArrayLike<number>, width: number, range: { lo: number; hi: number } = LOG): Bins {
  const logs: number[] = [];
  const isHigh: boolean[] = [];
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] > 0) {
      logs.push(Math.log10(xs[i]));
      isHigh.push(xs[i] > TAIL_MIN);
    }
  }
  const eps = 1e-9;
  let kLo = Math.floor(range.lo / width + eps);
  let kHi = Math.ceil(range.hi / width - eps);
  if (logs.length > 0) {
    kLo = Math.min(kLo, Math.floor(Math.min(...logs) / width + eps));
    kHi = Math.max(kHi, Math.floor(Math.max(...logs) / width + eps) + 1);
  }
  const bins = kHi - kLo;
  const lo = histogram(logs.filter((_, i) => !isHigh[i]), { min: kLo * width, max: kHi * width, bins });
  const hi = histogram(logs.filter((_, i) => isHigh[i]), { min: kLo * width, max: kHi * width, bins });
  const edges = Array.from({ length: bins + 1 }, (_, k) => 10 ** ((kLo + k) * width));
  return { scale: 'log', edges, low: Array.from(lo.counts), high: Array.from(hi.counts), domain: [edges[0], edges[bins]], width };
}

/** Wszystkie wartości w koszyku k. */
export const binTotal = (b: Bins, k: number): number => b.low[k] + b.high[k];

/** Numery koszyków z największą liczbą wartości (przy remisie — wszystkie). */
export function peakBins(b: Bins): number[] {
  let best = -1;
  for (let k = 0; k < b.low.length; k++) best = Math.max(best, binTotal(b, k));
  const out: number[] = [];
  for (let k = 0; k < b.low.length; k++) if (binTotal(b, k) === best) out.push(k);
  return out;
}

/** Środek koszyka na osi (liniowej — średnia krawędzi, logarytmicznej — pierwiastek z iloczynu). */
export const binCenter = (b: Bins, k: number): number => (b.scale === 'lin' ? (b.edges[k] + b.edges[k + 1]) / 2 : Math.sqrt(b.edges[k] * b.edges[k + 1]));

// ───────────────────────────── odczyt osi logarytmicznej ─────────────────────────────

/** Położenie wartości na osi logarytmicznej [a, b] jako ułamek 0…1. */
export const logPos = (v: number, a: number, b: number): number => (Math.log10(v) - Math.log10(a)) / (Math.log10(b) - Math.log10(a));
/** Wartość na osi logarytmicznej [a, b] w ułamku drogi p. */
export const logAt = (p: number, a: number, b: number): number => 10 ** (Math.log10(a) + p * (Math.log10(b) - Math.log10(a)));
/** Środek osi logarytmicznej między a i b = pierwiastek z iloczynu. */
export const geoMid = (a: number, b: number): number => Math.sqrt(a * b);

/** Zaokrąglenie do d miejsc (połówki w górę). */
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;

export interface Reading {
  /** Prawdziwa wartość pod znacznikiem. */
  value: number;
  /** Dolna kreska = 10^potęga i górna = dolna × 10. */
  lower: number;
  upper: number;
  /** Ułamek drogi od dolnej do górnej kreski, zaokrąglony do 2 miejsc (tak jak na karcie). */
  frac: number;
  /** 10 do potęgi pokazany ułamek, zaokrąglone do 2 miejsc. */
  factor: number;
  /** Odczyt z POKAZANYCH liczb: dolna kreska × czynnik. */
  shown: number;
  /** Miejsca po przecinku odczytu (żeby iloczyn był zapisany dokładnie). */
  digits: number;
}

/**
 * Odczyt wartości dodatniej algorytmem z kroku 6: dolna kreska (potęga dziesiątki), ułamek drogi do następnej,
 * wartość = dolna kreska × 10^ułamek. Liczby pośrednie zaokrąglone tak jak na karcie; wynik liczony z nich.
 */
export function reading(value: number): Reading {
  let k = Math.floor(Math.log10(value) + 1e-12);
  let frac = roundTo(Math.log10(value) - k, 2);
  if (frac >= 1) {
    k += 1;
    frac = 0;
  }
  const lower = 10 ** k;
  const factor = roundTo(10 ** frac, 2);
  const digits = Math.max(0, 2 - k);
  return { value, lower, upper: lower * 10, frac, factor, shown: roundTo(lower * factor, digits), digits };
}

/** Ocena typu z kroku 4 (punkty procentowe) względem prawdy (ułamek 0…1), na całych punktach. */
export function guessVerdict(guessPct: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(Math.round(guessPct) - Math.round(truth * 100));
  return miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
}
