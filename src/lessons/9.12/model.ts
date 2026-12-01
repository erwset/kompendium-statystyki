/**
 * Lekcja 9.12 — model (bez tekstów). Generator lokalny: 240 próbek czasu klatki z przejazdów przez Tunel,
 * pozycja kamery równomiernie 0–200 m, czas = 12 + 0,04 × metr + 6 × e^(−((metr − 130) / 15)²) + szum (odchylenie 2 ms).
 * Zależy od ziarna (strumień STREAM_DATA). Te same dane w krokach, pułapkach i piaskownicy; zadania mają własne strumienie.
 * Krzywe (lokalna regresja, krzywa sklejana) liczy src/stats/models.ts; tu: okno z wagami (do pokazania), pamięć podręczna, miary.
 */
import { simpleRegression, loess, splineRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';

export const N = 240, X_MAX = 200, MIN_MS = 1;
export const BASE0 = 12, BASE_SLOPE = 0.04, BUMP = 6, BUMP_AT = 130, BUMP_WIDTH = 15, NOISE_SD = 2;
/** Siatka, na której liczymy krzywe i ich odległość od prawdy: co 1 m. */
export const GRID: readonly number[] = Array.from({ length: X_MAX + 1 }, (_, i) => i);

export const SPAN0 = 0.15, SPAN_MIN = 0.05, SPAN_MAX = 0.9, SPAN_STEP = 0.05, SPAN_NARROW = 0.05, SPAN_WIDE = 0.9, SPAN_EDGE = 0.3;
/** 18 położeń suwaka szerokości: 0,05 … 0,90 co 0,05. */
export const SPANS: readonly number[] = Array.from({ length: 18 }, (_, i) => Math.round((SPAN_MIN + i * SPAN_STEP) * 100) / 100);
export const KNOTS0 = 3, KNOTS_MAX = 9, KNOTS_MORE = 7, KNOTS_FEW = 3;
/** Garb jest wyraźny (ponad 1 ms) mniej więcej od 110 do 150 m; wierzchołka szukamy w strefie 100–160 m. */
export const HUMP_LO = 110, HUMP_HI = 150, ZONE_LO = 100, ZONE_HI = 160;
/** Tło przy 130 m liczymy z krzywej 40 m przed garbem i 40 m za nim. */
export const BASE_BEFORE = 90, BASE_AFTER = 170;
export const X_ASK = BUMP_AT;
/** Kryterium zadania 1: rozrzut od prawdy najwyżej o 15% większy od najmniejszego. */
export const TOLERANCE = 0.15;
export const DEFAULT_SEED_912 = 17;
export const STREAM_DATA = 1, STREAM_TASK = 2, STREAM_SAND = 3, STREAM_REPEAT = 4, STREAM_PRED = 5;
/** Zadanie 2: najdalsza próbka w oknie i próbka, której wagę liczymy. */
export const Z2_FAR = 16, Z2_NEAR = 8;
/** Powtórzenia w pułapce 2. */
export const REPEATS = 200;
/** Ile losowań stoi za liczbami z numpy: zakresy szerokości, krzywe sklejane, brzeg Tunelu. */
export const OFFLINE_RUNS = { span: 500, spline: 1000, edge: 2000 };

export const STEP_ORDER = ['prosta', 'punkt', 'szerokosc', 'sklejana', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const r1 = (x: number): number => Math.round(x * 10) / 10;
export const r2 = (x: number): number => Math.round(x * 100) / 100;
export const r3 = (x: number): number => Math.round(x * 1000) / 1000;

export interface Tunnel { x: number[]; y: number[] }

/** Prawdziwa zależność generatora (bez szumu), `bump` — wysokość garbu. */
export const truthAt = (m: number, bump: number = BUMP): number => BASE0 + BASE_SLOPE * m + bump * Math.exp(-(((m - BUMP_AT) / BUMP_WIDTH) ** 2));
export const TRUTH_PEAK = truthAt(BUMP_AT), TRUTH_BASE_AT = BASE0 + BASE_SLOPE * BUMP_AT;

/** Losuje n próbek: metr równomiernie, czas = prawda + szum; czas obcięty od dołu do 1 ms (tylko przy skrajnym szumie). */
export function drawTunnel(r: Rng, n: number = N, o: { sd?: number; bump?: number } = {}): Tunnel {
  const sd = o.sd ?? NOISE_SD, bump = o.bump ?? BUMP, x: number[] = [], y: number[] = [];
  for (let i = 0; i < n; i++) {
    const m = X_MAX * r.float();
    x.push(m);
    y.push(Math.max(MIN_MS, truthAt(m, bump) + r.normal(0, sd)));
  }
  return { x, y };
}

// ───────────── pamięć podręczna (stany lekcji są niezmienne, więc klucz = obiekt danych) ─────────────

const cache = new WeakMap<object, Map<string, unknown>>();
function memo<T>(d: Tunnel, key: string, make: () => T): T {
  let m = cache.get(d);
  if (!m) { m = new Map(); cache.set(d, m); }
  if (!m.has(key)) m.set(key, make());
  return m.get(key) as T;
}

interface Sorted { order: number[]; xs: number[]; ys: number[] }
const sortedOf = (d: Tunnel): Sorted => memo(d, 'sorted', () => {
  const order = d.x.map((_, i) => i).sort((a, b) => d.x[a] - d.x[b]);
  return { order, xs: order.map((i) => d.x[i]), ys: order.map((i) => d.y[i]) };
});

// ───────────── lokalna regresja: okno i wagi do pokazania ─────────────

/** Waga trójkubiczna: odległość względną (0 = środek okna, 1 = brzeg) zamieniamy na wagę (1 − odległość³)³. */
export const weightOf = (rel: number): number => (rel < 1 ? (1 - rel ** 3) ** 3 : 0);

/** Ile próbek wchodzi do okna (tak samo jak w loess: udział × liczba, zaokrąglone w dół, co najmniej stopień + 1). */
export const windowCount = (span: number, n: number, degree: 0 | 1 = 1): number => Math.min(n, Math.max(degree + 1, Math.floor(span * n + 1e-5)));

export interface LocalWindow {
  x0: number; k: number; maxDist: number;
  /** Indeksy próbek w oknie (w danych) i ich wagi, w tej samej kolejności. */
  members: number[]; weights: number[]; sumW: number;
  /** Średnia ważona czasu w oknie. */
  meanY: number;
  /** Wartość lokalnej prostej (stopień 1) albo lokalnej średniej (stopień 0) w x0. */
  value: number;
  /** Lokalna prosta: nachylenie i średnia ważona metrów (przy stopniu 0 nachylenie = 0). */
  slope: number; meanX: number;
  /** Skrajne metry okna. */
  xLo: number; xHi: number;
}

export function localWindow(d: Tunnel, x0: number, span: number, degree: 0 | 1 = 1): LocalWindow {
  return memo(d, `w${x0}|${span}|${degree}`, () => {
    const { order, xs, ys } = sortedOf(d), n = xs.length, k = windowCount(span, n, degree);
    let lo = 0;
    while (lo + k < n && Math.abs(xs[lo + k] - x0) < Math.abs(xs[lo] - x0)) lo++;
    const hi = lo + k - 1, maxDist = Math.max(Math.abs(xs[lo] - x0), Math.abs(xs[hi] - x0));
    const members: number[] = [], weights: number[] = [];
    let sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0;
    for (let i = lo; i <= hi; i++) {
      const w = weightOf(maxDist > 0 ? Math.abs(xs[i] - x0) / maxDist : 0);
      members.push(order[i]); weights.push(w);
      sw += w; swx += w * xs[i]; swy += w * ys[i]; swxx += w * xs[i] * xs[i]; swxy += w * xs[i] * ys[i];
    }
    const mx = swx / sw, my = swy / sw, varX = swxx / sw - mx * mx;
    const flat = degree === 0 || !(varX > 1e-12 * (mx * mx + 1)), slope = flat ? 0 : (swxy / sw - mx * my) / varX;
    return { x0, k, maxDist, members, weights, sumW: sw, meanY: my, value: my + slope * (x0 - mx), slope, meanX: mx, xLo: xs[lo], xHi: xs[hi] };
  });
}

// ───────────── krzywe na siatce ─────────────

/** Lokalna regresja na siatce 0–200 m co 1 m (stopień 1 = lokalna prosta, 0 = lokalna średnia). */
export const loessCurve = (d: Tunnel, span: number, degree: 0 | 1 = 1): Float64Array => memo(d, `l${span}|${degree}`, () => loess(d.x, d.y, { span, degree, at: GRID }));

/** Węzły rozłożone równo w Tunelu: k węzłów dzieli go na k + 1 równych odcinków. */
export const knotsOf = (k: number): number[] => Array.from({ length: k }, (_, i) => ((i + 1) * X_MAX) / (k + 1));

export interface SplineFit {
  knots: number[];
  /** Punkty, w których policzono krzywą: siatka co 1 m plus węzły (żeby kawałki stykały się dokładnie). */
  at: number[]; values: Float64Array;
  /** Wartości na siatce co 1 m. */
  grid: Float64Array;
}
/**
 * Krzywa sklejana sześcienna; splineBasis jest źle uwarunkowana dla metrów, więc liczymy w setkach metrów
 * (0–2) i najwyżej dziewięć węzłów.
 */
export const splineCurve = (d: Tunnel, k: number): SplineFit => memo(d, `s${k}`, () => {
  const knots = knotsOf(k), at = [...new Set([...GRID, ...knots])].sort((a, b) => a - b);
  const values = splineRegression(d.x.map((v) => v / 100), d.y, knots.map((v) => v / 100), at.map((v) => v / 100)).curve;
  const index = new Map(at.map((v, i) => [v, i] as const));
  return { knots, at, values, grid: Float64Array.from(GRID, (g) => values[index.get(g)!]) };
});

// ───────────── miary ─────────────

/** Średni kwadrat odległości krzywej od prawdy na siatce 0–200 m (tylko w symulacji). */
export function mseOf(grid: ArrayLike<number>, bump: number = BUMP): number {
  let s = 0;
  for (let i = 0; i < GRID.length; i++) s += (grid[i] - truthAt(GRID[i], bump)) ** 2;
  return s / GRID.length;
}

/** Najwyższy punkt krzywej w strefie 100–160 m (pierwszy z równych). */
export function peakOf(grid: ArrayLike<number>): { x: number; y: number } {
  let x = ZONE_LO;
  for (let g = ZONE_LO + 1; g <= ZONE_HI; g++) if (grid[g] > grid[x]) x = g;
  return { x, y: grid[x] };
}

/** Średni kwadrat odległości od prawdy dla każdego z 18 położeń suwaka (lokalna prosta). */
export const spanMses = (d: Tunnel, bump: number = BUMP): number[] => memo(d, `m${bump}`, () => SPANS.map((s) => mseOf(loessCurve(d, s), bump)));

export interface SpanVerdict { best: number; bestMse: number; ok: boolean; status: 'za-waskie' | 'za-szerokie' | 'trafione' }
/** Zadanie 1: czy szerokość `span` ma rozrzut od prawdy najwyżej o 15% większy od najmniejszego na całym suwaku. */
export function spanVerdict(d: Tunnel, span: number): SpanVerdict {
  const mses = spanMses(d);
  let bi = 0;
  mses.forEach((m, i) => { if (m < mses[bi]) bi = i; });
  const mine = mseOf(loessCurve(d, span)), ok = mine <= mses[bi] * (1 + TOLERANCE);
  return { best: SPANS[bi], bestMse: mses[bi], ok, status: ok ? 'trafione' : span < SPANS[bi] ? 'za-waskie' : 'za-szerokie' };
}

/** Prosta z 9.1 dopasowana do wszystkich próbek (przesunięcie, nachylenie). */
export const olsLine = (d: Tunnel): { a: number; b: number } => memo(d, 'ols', () => { const f = simpleRegression(d.x, d.y); return { a: f.intercept, b: f.slope }; });

/** Prosta z 9.1 przy 130 m z pokazanych liczb (przesunięcie z dwoma miejscami, nachylenie z trzema), z dwoma miejscami po przecinku. */
export const olsAt130 = (l: { a: number; b: number }): number => r2(r2(l.a) + r3(l.b) * X_ASK);

/** Ile próbek z przedziału [lo, hi] m leży nad prostą (równe: nie nad). */
export function aboveLine(d: Tunnel, line: { a: number; b: number }, lo: number, hi: number): { above: number; total: number } {
  let above = 0, total = 0;
  d.x.forEach((m, i) => { if (m >= lo && m <= hi) { total++; if (d.y[i] > line.a + line.b * m) above++; } });
  return { above, total };
}

/**
 * Garb w krzywej: tło = prosta między wysokością krzywej przy 90 m i przy 170 m; garb = tam, gdzie krzywa leży
 * co najmniej 1 ms ponad tłem, w ciągłym pasie wokół najwyższego punktu strefy 100–160 m. null — brak takiego miejsca.
 */
export function humpZone(grid: ArrayLike<number>): { lo: number; hi: number; peak: number; height: number } | null {
  const base = (g: number): number => grid[BASE_BEFORE] + ((grid[BASE_AFTER] - grid[BASE_BEFORE]) * (g - BASE_BEFORE)) / (BASE_AFTER - BASE_BEFORE);
  let peak = ZONE_LO;
  for (let g = ZONE_LO + 1; g <= ZONE_HI; g++) if (grid[g] - base(g) > grid[peak] - base(peak)) peak = g;
  if (grid[peak] - base(peak) < 1) return null;
  let lo = peak, hi = peak;
  while (lo > BASE_BEFORE && grid[lo - 1] - base(lo - 1) >= 1) lo--;
  while (hi < BASE_AFTER && grid[hi + 1] - base(hi + 1) >= 1) hi++;
  return { lo, hi, peak, height: grid[peak] - base(peak) };
}

// ───────────── liczby policzone poza aplikacją (numpy, scipy; test porównuje z tym samym generatorem) ─────────────

/** Lokalna prosta, wagi trójkubiczne; średnie z 500 losowań po 240 próbek: wysokość krzywej przy 130 m i średni kwadrat odległości od prawdy. */
export const SPAN_OFFLINE: ReadonlyArray<{ span: number; h130: number; mse: number }> = [
  { span: 0.05, h130: 23.1, mse: 0.63 }, { span: 0.1, h130: 22.8, mse: 0.29 }, { span: 0.15, h130: 22.5, mse: 0.23 }, { span: 0.2, h130: 22.0, mse: 0.25 },
  { span: 0.3, h130: 21.2, mse: 0.45 }, { span: 0.4, h130: 20.4, mse: 0.78 }, { span: 0.6, h130: 19.5, mse: 1.35 }, { span: 0.9, h130: 18.5, mse: 2.22 },
];
/** Odsetek z 500 losowań, w których dana szerokość spełnia kryterium zadania 1 (najwyżej 15% ponad najmniejszy rozrzut na suwaku). */
export const SPAN_OK_SHARE: Readonly<Record<string, number>> = { '0.1': 0.26, '0.15': 0.91, '0.2': 0.62 };
/** Krzywa sklejana, węzły równo, średnie z 1000 losowań (numpy + scipy.interpolate.make_lsq_spline): wysokość przy 130 m i średni kwadrat odległości. */
export const SPLINE_OFFLINE: ReadonlyArray<{ knots: number; h130: number; mse: number }> = [
  { knots: 0, h130: 19.5, mse: 1.72 }, { knots: 1, h130: 19.5, mse: 1.74 }, { knots: 3, h130: 20.6, mse: 1.07 }, { knots: 7, h130: 22.2, mse: 0.39 }, { knots: 9, h130: 22.2, mse: 0.4 },
];
/** Odchylenie krzywej od prawdy poza strefą 100–160 m (średnia po siatce; największe), średnie z 500 losowań. */
export const WIGGLE_OFFLINE = { narrow: { mean: 0.6, max: 2.5 }, medium: { mean: 0.3, max: 1.1 } };
/** Brzeg Tunelu przy szerokości 0,3, średnie z 2000 losowań: lokalna średnia (stopień 0) i lokalna prosta (stopień 1) przy 200 m. */
export const EDGE_OFFLINE = { degree0: 19.3, degree1: 19.9, sd0: 0.3, sd1: 0.6 };
export const TRUTH_EDGE = truthAt(X_MAX);
