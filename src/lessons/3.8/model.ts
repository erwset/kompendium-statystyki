/**
 * Lekcja 3.8 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: generator daje liczby od 0 do 1 (Rng.float przez uniformDist(0, 1) ze src/stats/dist.ts).
 * Zapis pozycji co CYCLE ms; zdarzenia (przycięcia) padają w losowych chwilach okna N_EV × CYCLE ms,
 * więc spóźnienie ostatniego zapisu = chwila zdarzenia − ostatnia pełna wielokrotność CYCLE
 * (faza zdarzenia w cyklu zapisu). Najbliższy zapis: błąd = spóźnienie, gdy ≤ CYCLE / 2, inaczej spóźnienie − CYCLE.
 * Rachunki bez losowania — uniformDist (średnia, odchylenie, dystrybuanta); sumy jednostajnych tylko przez symulację.
 */
import type { Env } from '../../engine/types';
import { mean, sdPopulation } from '../../stats/describe';
import { uniformDist } from '../../stats/dist';
import { ZONES } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Odstęp między zapisami pozycji (ms). */
export const CYCLE = 100;
/** Krok 1–2: liczby z generatora; kroki 3–8: zdarzenia. */
export const N_GEN = 10_000;
export const N_EV = 2_000;
/** Krok 1: koszyki osi 0–1 i odcinek z pytania. */
export const GEN_BINS = 10;
export const Q = { lo: 0.2, hi: 0.5 };
/** Koszyki histogramu spóźnień (ms). */
export const BIN_MS = 10;
/** Liczba pod pierwiastkiem we wzorze na odchylenie jednostajnego. */
export const TWELVE = 12;
export const SQRT12 = Math.sqrt(TWELVE);
/** Odcinek osi czasu pokazany na scenie (ms). */
export const TL_SPAN = 1000;
/** Krok 2: suwaki początku i końca (ms) i oś do 300 ms. */
export const LO_SLIDER = { min: 0, max: 200, step: 10 };
export const HI_SLIDER = { min: 20, max: 300, step: 10 };
export const MIN_WIDTH = 10;
export const AXIS2_MAX = 300;
/** Krok 5: suwak x (ms), domyślnie próg z pytania „> 80 ms”, i percentyl p90. */
export const X_SLIDER = { min: 0, max: 100, step: 1 };
export const X_DEFAULT = 80;
export const P90 = 90;
/** Prędkość biegu awatara (m/s). */
export const SPEED = 5;
/** Milisekund w sekundzie (FPS ↔ czas klatki). */
export const MS_PER_S = 1000;

/** Zadanie 1: zapis co 250 ms. */
export const Z1_CYCLE = 250;
/** Zadanie 2: korytarz Galerii — dłuższy bok strefy ze src/world; 2 000 par; „trafione” ± 0,5 m. */
const GALLERY = ZONES.find((z) => z.id === 'galeria')!;
export const Z2 = { length: Math.max(GALLERY.size[0], GALLERY.size[2]), pairs: 2000, tol: 0.5 };
/** Zadanie 3: czasy doczytania zasobu w Tunelu, 1 000 wejść z 40–160 ms; brzegi ± 3 ms. */
export const Z3 = { n: 1000, lo: 40, hi: 160, tol: 3, loSlider: { min: 0, max: 100, step: 1 }, hiSlider: { min: 100, max: 250, step: 1 }, start: { lo: 10, hi: 220 } };
/** Pułapka 1: liczby składników sumy (spóźnienia po 0–100 ms). */
export const SUM_K = [1, 2, 3, 12];
export const N_SUM = 4000;
/** Pułapka 2: ogranicznik FPS losowany z 30–120. */
export const FPS = { lo: 30, hi: 120, n: 4000 };
/** Piaskownica. */
export const SB = { lo: { min: 0, max: 500, step: 10 }, hi: { min: 10, max: 1000, step: 10 }, cycle: { min: 10, max: 1000, step: 10 }, k: { min: 1, max: 12 }, speed: { min: 0, max: 10, step: 0.5 }, n: 2000 };

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.8.test.ts: „przebieg domyślny”): między 0,2 a 0,5 wypada
 * 3 000 ± 46 liczb (jedno odchylenie), koszyki generatora w 1 000 ± 60, średnie spóźnienie 50 ± 1 ms,
 * odchylenia z danych dla ostatniego i najbliższego zapisu różnią się najwyżej o 0,6 ms, na osi czasu 8–12 zdarzeń.
 */
export const DEFAULT_SEED = 47;

export const STREAM_GEN = 0;
export const STREAM_EV = 1;
export const STREAM_TRAP_SUM = 200;
export const STREAM_TRAP_FPS = 210;
export const STREAM_SB = 300;
export const STREAM_Z2 = 400;
export const STREAM_Z3 = 500;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'gestosc', 'spoznienie', 'srednia', 'dystrybuanta', 'najblizszy', 'odpowiedz', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── pomocniki ─────────────────────────────

/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
/** Wartość suwaka na jego siatce, w granicach. */
export function onGrid(v: unknown, s: { min: number; max: number; step: number }, fallback: number): number {
  const x = Math.min(s.max, Math.max(s.min, num(v, fallback)));
  return round(s.min + Math.round((x - s.min) / s.step) * s.step, 6);
}

// ───────────────────────────── losowanie ─────────────────────────────

export interface Draws {
  /** Liczby z generatora (0–1). */
  u: Float64Array;
  /** Chwile zdarzeń (ms) w oknie 0…N_EV × CYCLE. */
  t: Float64Array;
}

export function drawMain(env: Env): Draws {
  return {
    u: uniformDist(0, 1).sampleMany(env.rng(STREAM_GEN).fork(), N_GEN),
    t: uniformDist(0, N_EV * CYCLE).sampleMany(env.rng(STREAM_EV).fork(), N_EV),
  };
}

/** n liczb z generatora z jednego potomka strumienia — piaskownica, pułapki, zadania. */
export function drawUniforms(env: Env, n: number, stream: number): Float64Array {
  return uniformDist(0, 1).sampleMany(env.rng(stream).fork(), n);
}

const delayCache = new WeakMap<Float64Array, Float64Array>();
/** Spóźnienie ostatniego zapisu dla każdego zdarzenia (ms, 0…CYCLE). Zapamiętane. */
export function delays(t: Float64Array, cycle = CYCLE): Float64Array {
  if (cycle === CYCLE) {
    const hit = delayCache.get(t);
    if (hit) return hit;
  }
  const out = new Float64Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = t[i] - cycle * Math.floor(t[i] / cycle);
  if (cycle === CYCLE) delayCache.set(t, out);
  return out;
}

/** Błąd przy najbliższym zapisie: chwila zdarzenia − chwila zapisu (ujemny, gdy zapis był po zdarzeniu). */
export const nearestError = (d: number, cycle = CYCLE): number => (d <= cycle / 2 ? d : d - cycle);

const nearCache = new WeakMap<Float64Array, Float64Array>();
export function nearestErrors(t: Float64Array): Float64Array {
  const hit = nearCache.get(t);
  if (hit) return hit;
  const d = delays(t);
  const out = d.map((x) => nearestError(x));
  nearCache.set(t, out);
  return out;
}

// ───────────────────────────── z danych ─────────────────────────────

export interface DataStats {
  mean: number;
  sd: number;
  max: number;
  min: number;
  meanAbs: number;
}

const statsCache = new WeakMap<ArrayLike<number>, DataStats>();
export function dataStats(v: Float64Array): DataStats {
  const hit = statsCache.get(v);
  if (hit) return hit;
  let mx = -Infinity;
  let mn = Infinity;
  let abs = 0;
  for (let i = 0; i < v.length; i++) {
    mx = Math.max(mx, v[i]);
    mn = Math.min(mn, v[i]);
    abs += Math.abs(v[i]);
  }
  const s = { mean: mean(v), sd: sdPopulation(v), max: mx, min: mn, meanAbs: abs / v.length };
  statsCache.set(v, s);
  return s;
}

/** Liczba wartości w [lo, hi) — pierwsze `upto`. */
export function countBetween(v: ArrayLike<number>, lo: number, hi: number, upto = v.length): number {
  let c = 0;
  for (let i = 0; i < upto; i++) if (v[i] >= lo && v[i] < hi) c++;
  return c;
}

/** Zliczenia w nb równych koszykach od lo do hi (wartości z brzegów do skrajnych koszyków); pierwsze `upto`. */
export function binCounts(v: ArrayLike<number>, lo: number, hi: number, nb: number, upto = v.length): number[] {
  const out = new Array<number>(nb).fill(0);
  const w = (hi - lo) / nb;
  for (let i = 0; i < upto; i++) out[Math.min(nb - 1, Math.max(0, Math.floor((v[i] - lo) / w)))]++;
  return out;
}

/** Wartości przekształcone: początek + (koniec − początek) × liczba z generatora. */
export function stretch(u: Float64Array, a: number, b: number): Float64Array {
  return u.map((x) => a + (b - a) * x);
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Krok 1: szansa odcinka = długość odcinka / długość przedziału 0–1. */
export const P_Q = (Q.hi - Q.lo) / 1;
export const LAST = uniformDist(0, CYCLE);
export const NEAR = uniformDist(-CYCLE / 2, CYCLE / 2);
/** Odchylenie: szerokość / √12; na ekranie √12 ≈ 3,46, więc 100 / 3,46 = 28,9. */
export const SQRT12_SHOWN = round(SQRT12, 2);
export const SD_SHOWN = round(CYCLE / SQRT12_SHOWN, 1);
/** √12 z trzema miejscami — piaskownica i pułapka 1 pokazują odchylenie składnika z dwoma miejscami. */
export const SQRT12_3 = round(SQRT12, 3);

/**
 * Łańcuch „odchylenie sumy” z tych samych zaokrągleń, które widać we wzorze: odchylenie jednego składnika
 * = szerokość / 3,464 (dwa miejsca), odchylenie sumy = √k (trzy miejsca) × odchylenie jednego. Odczyt „ze wzoru”
 * bierze `sum`, więc wzór i odczyt obok nie przeczą sobie (różnica od rachunku dokładnego < 0,05).
 */
export function sdChain(width: number, k: number): { sq: number; sd1: number; rk: number; sum: number } {
  const sd1 = round(width / SQRT12_3, 2);
  const rk = round(Math.sqrt(k), 3);
  return { sq: SQRT12_3, sd1, rk, sum: k === 1 ? sd1 : rk * sd1 };
}
/** Średni błąd bez znaku przy najbliższym zapisie = (0 + połowa cyklu) / 2. */
export const MEAN_ABS_NEAR = (0 + CYCLE / 2) / 2;
/** Krok 4: średni kwadrat odległości od środka = (połowa szerokości)² / 3. */
export const HALF = CYCLE / 2;
export const MSQ = (HALF * HALF) / 3;
/** Krok 5: dystrybuanta i szansa powyżej x. */
export const cdfLast = (x: number): number => LAST.cdf(Math.min(CYCLE, Math.max(0, x)));
/** Kroki 7: odległość w metrach = prędkość × czas w sekundach. */
export const meters = (ms: number, speed = SPEED): number => (speed * ms) / 1000;

/** Zadanie 1. */
export const Z1_ANSWER = Z1_CYCLE / SQRT12;
export const Z1_MISTAKES = { mean: Z1_CYCLE / 2, half: Z1_CYCLE / 4, sqrt3: Z1_CYCLE / Math.sqrt(3), twelve: Z1_CYCLE / TWELVE };
/** Zadanie 2: średnia odległość dwóch punktów na odcinku = długość / 3. */
export const Z2_TRUTH = Z2.length / 3;
/** Pułapka 2: średni czas klatki przy FPS z 30–120 = 1000 × ln(120 / 30) / 90. */
export const FPS_MEAN = (FPS.lo + FPS.hi) / 2;
export const FRAME_OF_MEAN = 1000 / FPS_MEAN;
export const MEAN_FRAME = (1000 * Math.log(FPS.hi / FPS.lo)) / (FPS.hi - FPS.lo);

/** Zadanie 3: warunek dopasowania brzegów do danych (liczby całkowite ms na siatce suwaków). */
export function z3Fits(a: number, b: number, mn: number, mx: number): { lo: boolean; hi: boolean } {
  return { lo: Math.abs(a - mn) <= Z3.tol + 1e-9, hi: Math.abs(b - mx) <= Z3.tol + 1e-9 };
}
