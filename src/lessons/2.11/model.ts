/**
 * Lekcja 2.11 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: czasy klatek Areny na średnim sprzęcie. Mediana = czas strefy z src/world
 * (`zoneFrameMs('arena', 1)` = 12,5 ms × obciążenie Areny 1,6 × mnożnik sprzętu 1,0 = 20 ms),
 * rozrzut logarytmów 0,25 — kształt z długim prawym ogonem (nazwa dopiero w lekcji 3.12).
 * Klatki są niezależne: losujemy je z `logNormalDist` (src/stats/dist.ts) strumieniem `env.rng(k)`.
 * Prawdziwa krzywa i pola pod nią — z gęstości i dystrybuanty tego samego rozkładu (bez losowania).
 */
import type { Env } from '../../engine/types';
import { histogram } from '../../stats/describe';
import { logNormalDist } from '../../stats/dist';
import { zoneFrameMs } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Mediana czasu klatki w Arenie na średnim sprzęcie (ms) — prosto ze świata Stacji. */
export const MEDIAN_MS = zoneFrameMs('arena', 1);
/** Rozrzut logarytmów czasu klatki (świat nie ma tej stałej dla pojedynczych klatek — życzenie w raporcie). */
export const LOG_SD = 0.25;
/** Rozkład czasu klatki: ln(czas) ma rozkład normalny o średniej ln(mediana) i odchyleniu LOG_SD. */
export const DIST = logNormalDist(Math.log(MEDIAN_MS), LOG_SD);

/** Szczyt krzywej (najczęstszy czas): mediana × e^(−rozrzut²) ≈ 18,8 ms. */
export const PEAK_MS = MEDIAN_MS * Math.exp(-LOG_SD * LOG_SD);

/** Liczba klatek w krokach, pułapkach i zadaniach. */
export const N_FRAMES = 10_000;
/** Milisekund w sekundzie (zmiana jednostki osi). */
export const MS_PER_S = 1000;

// ───────────────────────────── przebieg ─────────────────────────────

/** Oś pozioma kroków: 5–45 ms. */
export const AXIS: [number, number] = [5, 45];
/** Punkt z pytania: 20 ms (= mediana). */
export const POINT = MEDIAN_MS;
/** Szerokości koszyków w krokach 3–4 (każda dzieli poprzednią). */
export const WIDTHS: readonly number[] = [5, 1, 0.25];
/** Szerokość koszyków w krokach 1–2 i w rachunku kroku 5. */
export const COARSE = WIDTHS[0];
export const FINE = WIDTHS[1];
export const FINEST = WIDTHS[2];
/** Przedział z pytania (krok 5) i jego sąsiad tej samej szerokości (pułapka 2). */
export const EVENT: [number, number] = [15, 20];
export const NEXT_EVENT: [number, number] = [20, 25];
/** Krok 6: oś w powiększeniu i połowy szerokości kolejnych okien wokół 20 ms. */
export const ZOOM: [number, number] = [19, 21];
export const HALF_WINDOWS: readonly number[] = [0.5, 0.05, 0.005];
/** Nierówne koszyki z narzędzia (pułapka 3, piaskownica). */
export const UNEQUAL_EDGES: readonly number[] = [0, 15, 17, 19, 21, 40];
/** Zadanie 1: przedział do zaznaczenia i dopuszczalna odchyłka brzegu. */
export const TASK_RANGE: [number, number] = [10, 20];
export const TASK_TOL = 0.25;
/** Zadanie 2: gęstość przy 30 ms i szerokość okienka. */
export const T2_AT = 30;
export const T2_WIDTH = 1;
/** Zadanie 5: koszyk szeroki i wąski wokół 20 ms. */
export const T5_WIDE = 5;
export const T5_NARROW = 1;
export const T5_HIT = 100;
export const T5_NEAR = 300;
/** Zadanie 3: 60 klatek na sekundę. */
export const FPS60 = 60;

/** Strumienie generatora (każda scena ma własne klatki). */
export const STREAM_STEPS = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_TRAPS = 3;
export const STREAM_TASKS = 4;

/** Kolejność kroków (id) — teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['koszyki', 'czesci', 'wezsze', 'gestosc', 'pole', 'punkt', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

/** n klatek (ms) ze strumienia `stream`; pierwsze m klatek nie zależy od n. */
export function drawFrames(env: Env, stream: number, n = N_FRAMES): Float64Array {
  return DIST.sampleMany(env.rng(stream), n);
}

// ───────────────────────────── krzywa (bez losowania) ─────────────────────────────

/** Wysokość krzywej gęstości w x ms — „szansa na 1 ms”. */
export const height = (x: number): number => (x > 0 ? DIST.density(x) : 0);
/** Pole pod krzywą nad przedziałem [a, b] (ms) = szansa, że klatka trwa od a do b. */
export function area(a: number, b: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const c = (x: number): number => (x > 0 ? DIST.cdf(x) : 0);
  return c(hi) - c(lo);
}

// ───────────────────────────── koszyki ─────────────────────────────

export interface Bins {
  /** Krawędzie koszyków (rosnąco). */
  edges: number[];
  /** Liczba klatek w każdym koszyku (lewa krawędź należy do koszyka, prawa nie). */
  counts: number[];
  /** Wszystkie klatki (także spoza koszyków). */
  n: number;
}

/** Koszyki o dowolnych krawędziach (nierówne): liczymy przez histogram każdego koszyka osobno. */
export function binsFromEdges(values: ArrayLike<number>, edges: readonly number[]): Bins {
  const counts: number[] = [];
  for (let k = 0; k + 1 < edges.length; k++) counts.push(countIn(values, edges[k], edges[k + 1]));
  return { edges: [...edges], counts, n: values.length };
}

/** Liczba klatek z przedziału [a, b) — ta sama reguła krawędzi co w koszykach. */
export function countIn(values: ArrayLike<number>, a: number, b: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  let c = 0;
  for (let i = 0; i < values.length; i++) if (values[i] >= lo && values[i] < hi) c++;
  return c;
}

/**
 * Siatka równych koszyków szerokości w, której jedna krawędź leży w `anchor`, przycięta do pełnych koszyków
 * wewnątrz [lo, hi]. Siatka „przy 20 ms” (koszyk ze środkiem w 20 ms) ma anchor = 20 − w / 2.
 */
export function gridEdges(w: number, anchor: number, lo: number, hi: number): number[] {
  const first = Math.ceil((lo - anchor) / w - 1e-9);
  const last = Math.floor((hi - anchor) / w + 1e-9);
  const out: number[] = [];
  for (let k = first; k <= last; k++) out.push(roundEdge(anchor + k * w));
  return out;
}
/** Krawędź bez śmieci zmiennoprzecinkowych (5 + 3 × 0,1 = 5,300000000000001 → 5,3). */
const roundEdge = (x: number): number => Math.round(x * 1e6) / 1e6;

const cache = new WeakMap<ArrayLike<number>, Map<string, Bins>>();

/** Równe koszyki (histogram ze src/stats) z pamięcią podręczną na tablicę klatek — klatki animacji liczą je raz. */
export function gridBins(values: Float64Array, w: number, anchor: number, lo = AXIS[0], hi = AXIS[1]): Bins {
  let m = cache.get(values);
  if (!m) {
    m = new Map();
    cache.set(values, m);
  }
  const key = `${w}|${anchor}|${lo}|${hi}`;
  const hit = m.get(key);
  if (hit) return hit;
  const edges = gridEdges(w, anchor, lo, hi);
  const h = histogram(values, { min: edges[0], max: edges[edges.length - 1], bins: edges.length - 1 });
  // histogram liczy wartość równą max do ostatniego koszyka; tu prawa krawędź nie należy do koszyka
  const counts = Array.from(h.counts);
  const atMax = countEqual(values, edges[edges.length - 1]);
  counts[counts.length - 1] -= atMax;
  const out: Bins = { edges, counts, n: values.length };
  m.set(key, out);
  return out;
}
const countEqual = (values: ArrayLike<number>, x: number): number => {
  let c = 0;
  for (let i = 0; i < values.length; i++) if (values[i] === x) c++;
  return c;
};

/** Koszyki „przy 20 ms”: jeden ma środek dokładnie w POINT. */
export const centeredBins = (values: Float64Array, w: number, lo = AXIS[0], hi = AXIS[1]): Bins => gridBins(values, w, POINT - w / 2, lo, hi);
/** Koszyki od lewego brzegu osi (krok 1–2): 5–10, 10–15, … */
export const alignedBins = (values: Float64Array, w: number, lo = AXIS[0], hi = AXIS[1]): Bins => gridBins(values, w, lo, lo, hi);

/** Indeks koszyka zawierającego x (−1 — poza koszykami). */
export function binIndex(b: Bins, x: number): number {
  for (let k = 0; k + 1 < b.edges.length; k++) if (x >= b.edges[k] && x < b.edges[k + 1]) return k;
  return -1;
}
export const binWidth = (b: Bins, k: number): number => b.edges[k + 1] - b.edges[k];
/** Część klatek w koszyku = klatki w koszyku / wszystkie klatki. */
export const binFrac = (b: Bins, k: number): number => b.counts[k] / b.n;
/** Gęstość z danych = część klatek w koszyku / szerokość koszyka. */
export const binDensity = (b: Bins, k: number): number => binFrac(b, k) / binWidth(b, k);

// ───────────────────────────── zaokrąglenia do wzorów ─────────────────────────────

/** Liczba miejsc, przy której część klatek k / n jest zapisana dokładnie (n = 10^d). */
export const fracDigits = (n: number): number => Math.max(0, Math.round(Math.log10(n)));
/** Zaokrąglenie do d miejsc (połówki w górę). */
export function roundTo(x: number, d: number): number {
  const s = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * s * (1 + Number.EPSILON))) / s;
}
/** Rozrzut części z losowania: √(p × (1 − p) / n). */
export const fracSd = (p: number, n: number): number => Math.sqrt((p * (1 - p)) / n);
