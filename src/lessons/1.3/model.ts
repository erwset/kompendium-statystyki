/**
 * Lekcja 1.3 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Kroki 1–3 i 5–8 liczą na stałym zestawie 10 czasów ładowania Areny (kolejność zapisu). Krok 4, piaskownica
 * i pułapki losują czasy ładowania z generatora świata: mediana × e^(rozrzut × z), z — liczby z dzwonu
 * (`drawStandardNormals`, `durationsFromZ` ze src/world), zaokrąglone do 0,1 s jak w logu. Dzięki temu sumy
 * liczymy dokładnie na dziesiątych częściach sekundy (liczby całkowite), a pokazane składniki dają pokazany wynik.
 *
 * Średnia ucinana i winsoryzowana: liczba odciętych z każdego końca = część całkowita z (liczba × procent / 100),
 * liczona na liczbach całkowitych (jak scipy, ale bez błędu zaokrąglenia przy np. 0,29 × 100). Testy porównują
 * wyniki z `trimmedMean` i `winsorizedMean` ze src/stats.
 */
import { medianSorted, percentileSorted, sortedCopy } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { drawCategories, drawStandardNormals, durationsFromZ, meanDuration } from '../../world';

// ───────────────────────────── dane lekcji ─────────────────────────────

/** Czasy ładowania Areny (s) 10 graczy, w kolejności zapisu. */
export const LOADS: readonly number[] = [3, 2, 5, 3, 28, 4, 2, 6, 3, 4];
/** Numer (od 0) gracza z najdłuższym ładowaniem — w kroku 2 jego czas rośnie 10 razy. */
export const SLOW_INDEX = LOADS.indexOf(Math.max(...LOADS));
/** Krok 2: „jeszcze gorszy dzień” — czas najwolniejszego gracza razy tyle. */
export const BAD_FACTOR = 10;
/** Odcięcie w krokach 5–6: tyle procent z każdego końca. */
export const CUT_PCT = 10;
/** Percentyl „najgorszych przypadków” z lekcji 1.2. */
export const P_HIGH = 90;

/** Generator czasów ładowania: mediana (s), rozrzut w skali log (suwak „długość ogona”), liczba sesji. */
export const GEN_MEDIAN_S = 3;
export const TAIL_DEFAULT = 0.8;
export const TAIL_MIN = 0.1;
export const TAIL_MAX = 1.5;
export const TAIL_STEP = 0.05;
export const N_GEN = 1000;
/** Długości ogona z przykładów w tekście kroku 4. */
export const TAIL_EXAMPLES: readonly number[] = [0.2, TAIL_DEFAULT, TAIL_MAX];

/** Oś czasu (s): zwykła i rozciągnięta w kroku 2; koszyk histogramu. */
export const AXIS_MAX = 30;
export const AXIS_MAX_BIG = 300;
export const BIN_S = 0.5;

/** Pułapka 2: udział sesji na słabym sprzęcie i ile razy dłużej się u nich ładuje. */
export const WEAK_SHARE = 0.25;
export const WEAK_FACTOR = 2.5;

/** Zadanie 4: zestaw kwantylowy, suwak 0,5–1,5, cel „średnia dwa razy większa od mediany” ± 0,1. */
export const MANIP_MIN = 0.5;
export const MANIP_TARGET = 2;
export const MANIP_TOL = 0.1;

/** Zadania 2 i 3: czasy ładowania 10 graczy (s), kolejność zapisu. */
export const TASK_LOADS: readonly number[] = [5, 3, 16, 4, 2, 6, 4, 12, 3, 5];

// ───────────────────────────── liczenie na dziesiątych sekundy ─────────────────────────────

/** Liczba w dziesiątych częściach (całkowita): 3,7 s → 37. */
export const tenths = (x: number): number => Math.round(x * 10);
/** Zaokrąglenie jak na ekranie. */
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/** Ile wartości odciąć z każdego końca: część całkowita z (liczba × procent / 100), na liczbach całkowitych. */
export const cutCount = (n: number, pct: number): number => Math.floor((n * Math.round(pct)) / 100);

export interface Summary {
  n: number;
  sorted: Float64Array;
  /** Suma wszystkich (s) — dokładna, z dziesiątych części. */
  sum: number;
  mean: number;
  median: number;
  /** Odcięcie: procent z każdego końca i liczba odciętych z każdego końca. */
  pct: number;
  cut: number;
  /** Granice po odcięciu: najmniejsza i największa pozostała wartość. */
  lo: number;
  hi: number;
  /** Średnia ucinana: suma i liczba wartości ze środka. */
  trimSum: number;
  trimN: number;
  trimMean: number;
  /** Średnia winsoryzowana: suma po przyciągnięciu skrajnych do granic (liczba bez zmian). */
  winSum: number;
  winMean: number;
  /** Ile wartości leży poniżej średniej, a ile powyżej. */
  below: number;
  above: number;
}

export function summarize(values: ArrayLike<number>, pct: number = CUT_PCT): Summary {
  const sorted = sortedCopy(values);
  const n = sorted.length;
  const cut = Math.min(cutCount(n, pct), Math.max(0, Math.floor((n - 1) / 2)));
  let all = 0;
  let mid = 0;
  for (let i = 0; i < n; i++) {
    const t = tenths(sorted[i]);
    all += t;
    if (i >= cut && i < n - cut) mid += t;
  }
  const lo = sorted[cut];
  const hi = sorted[n - 1 - cut];
  const win = mid + cut * (tenths(lo) + tenths(hi));
  const mean = all / 10 / n;
  let below = 0;
  let above = 0;
  for (let i = 0; i < n; i++) {
    if (sorted[i] < mean) below += 1;
    else if (sorted[i] > mean) above += 1;
  }
  return {
    n,
    sorted,
    sum: all / 10,
    mean,
    median: medianSorted(sorted),
    pct,
    cut,
    lo,
    hi,
    trimSum: mid / 10,
    trimN: n - 2 * cut,
    trimMean: mid / 10 / (n - 2 * cut),
    winSum: win / 10,
    winMean: win / 10 / n,
    below,
    above,
  };
}

/** Odczyt percentyla (interpolacja jak numpy): miejsce od 1, część całkowita, ułamek, dwie sąsiednie wartości. */
export interface Reading {
  place: number;
  left: number;
  frac: number;
  lo: number;
  hi: number;
  value: number;
}

export function readPercentile(sorted: Float64Array, p: number): Reading {
  const n = sorted.length;
  const num = (n - 1) * p;
  const left0 = Math.floor(num / 100);
  const frac = (num - 100 * left0) / 100;
  return { place: 1 + num / 100, left: left0 + 1, frac, lo: sorted[left0], hi: sorted[Math.min(n - 1, left0 + 1)], value: percentileSorted(sorted, p) };
}

// ───────────────────────────── zestaw z pytania ─────────────────────────────

export const BASE = summarize(LOADS);
/** Krok 2: ten sam zestaw, najwolniejszy gracz × BAD_FACTOR. */
export const BAD_LOADS: readonly number[] = LOADS.map((v, i) => (i === SLOW_INDEX ? v * BAD_FACTOR : v));
export const BAD = summarize(BAD_LOADS);
export const P90 = readPercentile(BASE.sorted, P_HIGH);

/**
 * Ile wartości trzeba zepsuć (zastąpić dowolnie dużymi), żeby miara uciekła dowolnie daleko:
 * średnia — jedna; mediana — połowa (przy parzystej liczbie n / 2, bo mediana to średnia z dwóch środkowych);
 * średnia ucinana — o jedną więcej, niż odcina z każdego końca.
 */
export const breakdownMean = (_n: number): number => 1;
export const breakdownMedian = (n: number): number => Math.ceil(n / 2);
export const breakdownTrimmed = (n: number, pct: number): number => cutCount(n, pct) + 1;

// ───────────────────────────── generator czasów ładowania ─────────────────────────────

/** Czasy ładowania z liczb z dzwonu: mediana × e^(rozrzut × z), zaokrąglone do 0,1 s (najmniej 0,1 s). */
export function loadsFromZ(z: ArrayLike<number>, tail: number, median: number = GEN_MEDIAN_S): Float64Array {
  const raw = durationsFromZ(z, median, tail);
  for (let i = 0; i < raw.length; i++) raw[i] = Math.max(0.1, roundTo(raw[i], 1));
  return raw;
}

/** n liczb z dzwonu dla czasów ładowania (strumień podaje lekcja). */
export const drawZ = (rng: Rng, n: number): Float64Array => drawStandardNormals(n, rng);

/** Prawda bez losowania: średnia / mediana = e^(rozrzut² / 2) (średnia z `meanDuration` ze src/world). */
export const truthRatio = (tail: number): number => meanDuration(GEN_MEDIAN_S, tail) / GEN_MEDIAN_S;

/** Zestaw „idealny” (kwantylowy, bez losowania): n wartości mediana × e^(rozrzut × kwantyl z (i − 0,5) / n). */
export function quantileSet(tail: number, n: number = N_GEN, median: number = GEN_MEDIAN_S): Float64Array {
  return Float64Array.from({ length: n }, (_, i) => median * Math.exp(tail * normalQuantile((i + 0.5) / n)));
}

/** Iloraz średnia / mediana z pokazanych liczb (obie zaokrąglone do 0,01). */
export function shownRatio(mean: number, median: number): number {
  return roundTo(mean, 2) / roundTo(median, 2);
}

/** Wszystkie ustawienia suwaka a…b co krok (na liczbach całkowitych setnych). */
export function sliderValues(a: number, b: number, step: number): number[] {
  const out: number[] = [];
  for (let k = Math.round(a * 100); k <= Math.round(b * 100) + 1e-9; k += Math.round(step * 100)) out.push(k / 100);
  return out;
}

// ───────────────────────────── pułapka 2: sprzęt ─────────────────────────────

export interface HardwareLoads {
  /** 1 = słaby sprzęt, 0 = pozostały. */
  weak: Uint8Array;
  loads: Float64Array;
}

/** Sesje ze sprzętem: dokładnie WEAK_SHARE słabych (kolejność losowa), ładowanie słabych WEAK_FACTOR razy dłuższe. */
export function drawHardwareLoads(rng: Rng, n: number, tail: number = TAIL_DEFAULT): HardwareLoads {
  const cls = drawCategories('exact', n, [WEAK_SHARE, 1 - WEAK_SHARE], rng.fork());
  const z = drawStandardNormals(n, rng.fork());
  const weak = Uint8Array.from(cls, (c) => (c === 0 ? 1 : 0));
  const loads = new Float64Array(n);
  for (let i = 0; i < n; i++) loads[i] = loadsFromZ([z[i]], tail, weak[i] ? GEN_MEDIAN_S * WEAK_FACTOR : GEN_MEDIAN_S)[0];
  return { weak, loads };
}

/** Kolejność sesji w szeregu (remisy według numeru sesji). */
export function sortOrder(values: ArrayLike<number>): number[] {
  return Array.from({ length: values.length }, (_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
}

export interface CutReport {
  cut: number;
  /** Ile odciętych od dołu i od góry to sesje słabego sprzętu. */
  weakLow: number;
  weakHigh: number;
  weakAll: number;
  /** Numery odciętych sesji (od dołu i od góry). */
  low: number[];
  high: number[];
}

export function cutReport(h: HardwareLoads, pct: number = CUT_PCT): CutReport {
  const n = h.loads.length;
  const order = sortOrder(h.loads);
  const cut = cutCount(n, pct);
  const low = order.slice(0, cut);
  const high = order.slice(n - cut);
  const count = (ids: number[]): number => ids.reduce((a, i) => a + h.weak[i], 0);
  return { cut, weakLow: count(low), weakHigh: count(high), weakAll: count(order), low, high };
}

/**
 * Prawda bez losowania dla pułapki 2: w świecie z WEAK_SHARE słabego sprzętu jaka część sesji odciętych
 * od góry (i od dołu) przy odcięciu `pct`% to słaby sprzęt. Granice odcięcia z dystrybuanty mieszanki (bisekcja).
 */
export function hardwareCutTruth(pct: number = CUT_PCT, tail: number = TAIL_DEFAULT): { high: number; low: number } {
  const lw = Math.log(GEN_MEDIAN_S * WEAK_FACTOR);
  const lo = Math.log(GEN_MEDIAN_S);
  const cdfW = (lx: number): number => normalCdf((lx - lw) / tail);
  const cdfO = (lx: number): number => normalCdf((lx - lo) / tail);
  const cdf = (lx: number): number => WEAK_SHARE * cdfW(lx) + (1 - WEAK_SHARE) * cdfO(lx);
  const quant = (q: number): number => {
    let a = -20;
    let b = 20;
    for (let i = 0; i < 200; i++) {
      const m = (a + b) / 2;
      if (cdf(m) < q) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  const p = pct / 100;
  const qHi = quant(1 - p);
  const qLo = quant(p);
  return { high: (WEAK_SHARE * (1 - cdfW(qHi))) / p, low: (WEAK_SHARE * cdfW(qLo)) / p };
}

// ───────────────────────────── strumienie i kroki ─────────────────────────────

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.3.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_3 = 6;

export const STREAM_STEP = 1;
export const STREAM_SB = 11;
export const STREAM_TRAP1 = 21;
export const STREAM_TRAP2 = 22;

export const STEP_ORDER = ['dwie', 'zepsuty', 'odpornosc', 'ogon', 'ucinana', 'winsor', 'pytania', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
