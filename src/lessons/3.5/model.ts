/**
 * Lekcja 3.5 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: błędy serwera Areny padają na oś czasu ze stałym tempem (każda chwila równie prawdopodobna,
 * zdarzenia niezależne). Liczba błędów w oknie ma wtedy rozkład Poissona o średniej tempo × długość okna,
 * a przy znanej liczbie błędów w oknie ich chwile są rozsiane jednostajnie w tym oknie.
 * Tak też losujemy (to ten sam proces, tylko w innej kolejności):
 *   - liczba błędów w oknie i = najmniejsze k, dla którego szansa „co najwyżej k” ≥ u_i (odwracanie dystrybuanty;
 *     u_i z generatora) — przy zmianie tempa albo okna suwakiem liczby zmieniają się płynnie, bo u_i zostają te same;
 *   - chwile kropli w minucie = pierwsze k liczb z puli tej minuty, posortowane.
 * Paczki (pułapka 1): w oknie wypada Poisson(średnia / rozmiar) paczek, w każdej `rozmiar` błędów naraz.
 * Rytm dobowy (pułapka 2): tempo minuty = tempo × HOURLY_RHYTHM[godzina] / średni rytm.
 * Generatora zdarzeń na osi czasu i zliczeń w oknach z zerami nie ma jeszcze w src/world — stąd pomocniki tutaj.
 * Rachunki bez losowania — poissonPmf / poissonCdf / poissonSf / binomialPmf ze src/stats/dist.ts.
 */
import type { Env } from '../../engine/types';
import { variancePopulation } from '../../stats/describe';
import { binomialPmf, poissonCdf, poissonPmf, poissonSf } from '../../stats/dist';
import { HOURLY_RHYTHM } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Tempo błędów serwera Areny (błędów na minutę) i długość doby w minutach. */
export const RATE0 = 2.5;
export const DAY = 1440;
export const HOUR = 60;
/** Przykładowy słupek w kroku 2: szansa dokładnie 2 błędów. */
export const K_EX = 2;
/** Próg alarmu z pytania: co najmniej tyle błędów w minucie. */
export const K_ALARM = 7;
/** Oś histogramu w krokach: 0…15 błędów. */
export const AXIS_K = 15;
/** Krok 3: liczby plasterków minuty. */
export const SLICES = [10, 60, 600];
/** Najwięcej kropli w jednej minucie, dla której mamy pulę chwil (przy tempie 2,5 praktycznie nieosiągalne). */
export const MAX_DROPS = 40;
/** Krok 5 i jego predykcja: okno 10 minut. */
export const WINDOW_DEMO = 10;
export const RATE_SLIDER = { min: 0.1, max: 30, step: 0.1 };
export const WINDOW_SLIDER = { min: 1, max: 60, step: 1 };
/** Pułapka 1: paczki po 5 błędów (średnia ta sama, więc paczek 2,5 / 5 = 0,5 na minutę). */
export const BATCH = 5;
/** Pułapka 2: godzina nocnego dołka i wieczornego szczytu rytmu (HOURLY_RHYTHM ma remis 3:00 i 4:00 — bierzemy 4:00). */
export const NIGHT_HOUR = 4;
export const EVENING_HOUR = 20;
/** Piaskownica. */
export const SB_WINDOWS = [100, 200, 500, 1000, 2000, 5000, 10000];
export const SB_BATCH = { min: 1, max: 10 };
export const SB_K = { min: 1, max: 100 };

/** Zadanie 1: 0,5 awarii na godzinę, zmiana 8 godzin. */
export const Z1 = { rate: 0.5, hours: 8 };
/** Zadanie 2: tempo 4 / min, próg 10; werdykt „trafione” dla 6…20 minut. */
export const Z2 = { rate: 4, k: 10, lo: 6, hi: 20 };
/** Zadanie 3: teleporty w Holu — 500 minut z tempa 3,2; warunek |tempo − średnia| ≤ 0,1. */
export const Z3 = { rate: 3.2, minutes: 500, tol: 0.1, slider: { min: 0.5, max: 8, step: 0.05 }, start: 1.5 };
/** Zadanie 4: 5000 sesji dziennie, błąd 1 na 1000 sesji; 50 sesji z awarią do policzenia. */
export const Z4 = { sessions: 5000, per: 1000, small: 50, ratio: 5 };
/** Zadanie 5: błędy o 20:00 i o 4:00. */
export const Z5 = { evening: 180, night: 20 };

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.5.test.ts: „przebieg domyślny”): w dobie 17–24 minut z co najmniej
 * 7 błędami (wzór: 20,4; przy tym ziarnie 20), w pierwszej godzinie 3–7 pustych minut (wzór: 4,9) i najwyżej 8 błędów w jednej minucie,
 * wskaźnik rozproszenia doby 0,93–1,07, przykładowa minuta w kroku 3 (10 plasterków) ma 2 albo 3 plasterki z błędem.
 */
export const DEFAULT_SEED = 54;

/** Strumienie generatora (w każdym — potomkowie przez fork). */
export const STREAM_MAIN = 0;
/** Pułapki: strumień paczek dobrany tak, żeby przy ziarnie domyślnym obie doby były typowe (20 i 132 minuty z alarmem). */
export const STREAM_TRAP = 205;
export const STREAM_TRAP_RHYTHM = 201;
export const STREAM_SB = 300;
export const STREAM_TASK_DAY = 400;
export const STREAM_TASK_FIT = 500;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'doba', 'plasterki', 'rozrzut', 'okno', 'odpowiedz', 'rozpoznanie', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

/** Pule liczb z generatora: liczby w oknach, chwile kropli w pierwszej godzinie, plasterki przykładowej minuty. */
export interface Draws {
  u: Float64Array;
  pos: Float64Array;
  slices: Float64Array;
}

export function drawMain(env: Env, n: number = DAY, stream: number = STREAM_MAIN): Draws {
  const parent = env.rng(stream);
  const fill = (len: number): Float64Array => {
    const r = parent.fork();
    const out = new Float64Array(len);
    for (let i = 0; i < len; i++) out[i] = r.float();
    return out;
  };
  return { u: fill(n), pos: fill(HOUR * MAX_DROPS), slices: fill(SLICES[SLICES.length - 1]) };
}

/** Same liczby u (bez chwil i plasterków) — piaskownica, pułapki, zadania. */
export function drawUniforms(env: Env, n: number, stream: number): Float64Array {
  const r = env.rng(stream).fork();
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = r.float();
  return out;
}

// ───────────────────────────── Poisson przez odwracanie dystrybuanty ─────────────────────────────

interface Table {
  lo: number;
  cdf: Float64Array;
}
const tables = new Map<number, Table>();

/** Tablica szans „co najwyżej k” wokół średniej (± 12 odchyleń), zapamiętana. */
function tableFor(mean: number): Table {
  const hit = tables.get(mean);
  if (hit) return hit;
  const sd = Math.sqrt(mean);
  const lo = Math.max(0, Math.floor(mean - 12 * sd - 5));
  const hi = Math.ceil(mean + 12 * sd + 12);
  const cdf = new Float64Array(hi - lo + 1);
  let acc = lo > 0 ? poissonCdf(lo - 1, mean) : 0;
  for (let k = lo; k <= hi; k++) cdf[k - lo] = acc += poissonPmf(k, mean);
  const t = { lo, cdf };
  if (tables.size > 5000) tables.clear();
  tables.set(mean, t);
  return t;
}

/** Najmniejsze k, dla którego szansa „co najwyżej k” ≥ u (Poisson o średniej `mean`). */
export function poissonQuantile(u: number, mean: number): number {
  if (mean <= 0) return 0;
  const { lo, cdf } = tableFor(mean);
  let a = 0;
  let z = cdf.length - 1;
  if (u > cdf[z]) return lo + z;
  while (a < z) {
    const m = (a + z) >> 1;
    if (cdf[m] >= u) z = m;
    else a = m + 1;
  }
  return lo + a;
}

// ───────────────────────────── świat: tempo w oknach ─────────────────────────────

const RHYTHM_MEAN = HOURLY_RHYTHM.reduce((a, b) => a + b, 0) / HOURLY_RHYTHM.length;
/** Mnożnik tempa w godzinie h (średnio 1 w ciągu doby). */
export const rhythmFactor = (h: number): number => HOURLY_RHYTHM[((h % 24) + 24) % 24] / RHYTHM_MEAN;
/** Tempo błędów w godzinie h przy rytmie dobowym (średnia dobowa = rate). */
export const rhythmRate = (rate: number, h: number): number => rate * rhythmFactor(h);

export interface WorldOptions {
  /** Liczba błędów w jednej paczce (1 = błędy pojedynczo). */
  batch?: number;
  /** Tempo zmienia się z godziną według HOURLY_RHYTHM. */
  rhythm?: boolean;
}

/** Średnia liczba błędów w każdym z n okien długości w minut, kolejno od północy (doby się powtarzają). */
export function windowMeans(n: number, rate: number, w: number, rhythm: boolean): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!rhythm) {
      out[i] = rate * w;
      continue;
    }
    let s = 0;
    for (let m = i * w; m < (i + 1) * w; m++) s += rhythmFactor(Math.floor((m % DAY) / HOUR));
    out[i] = rate * s;
  }
  return out;
}

const countCache = new WeakMap<Float64Array, Map<string, Int32Array>>();

/** Liczby błędów w n oknach (zera też liczymy — puste okno to wynik 0). Wynik zapamiętany. */
export function windowCounts(u: Float64Array, n: number, rate: number, w: number, opts: WorldOptions = {}): Int32Array {
  const batch = Math.max(1, Math.round(opts.batch ?? 1));
  const rhythm = opts.rhythm === true;
  let m = countCache.get(u);
  if (!m) countCache.set(u, (m = new Map()));
  const key = `${n}|${rate}|${w}|${batch}|${rhythm}`;
  const hit = m.get(key);
  if (hit) return hit;
  const means = windowMeans(n, rate, w, rhythm);
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = batch * poissonQuantile(u[i], means[i] / batch);
  if (m.size > 200) m.clear();
  m.set(key, out);
  return out;
}

/** Chwile kropli w minucie i pierwszej godziny (0…1 wewnątrz minuty, rosnąco). */
export function dropTimes(pos: Float64Array, minute: number, count: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < Math.min(count, MAX_DROPS); j++) out.push(pos[minute * MAX_DROPS + j]);
  return out.sort((a, b) => a - b);
}

// ───────────────────────────── z danych ─────────────────────────────

export interface DataStats {
  n: number;
  sum: number;
  mean: number;
  variance: number;
  /** Wariancja / średnia (0, gdy średnia 0). */
  index: number;
}

export function dataStats(c: ArrayLike<number>, upto: number = c.length): DataStats {
  let sum = 0;
  for (let i = 0; i < upto; i++) sum += c[i];
  const mean = upto > 0 ? sum / upto : 0;
  const variance = upto > 0 ? variancePopulation(Array.prototype.slice.call(c, 0, upto) as number[]) : 0;
  return { n: upto, sum, mean, variance, index: mean > 0 ? variance / mean : 0 };
}

export function countAtLeast(c: ArrayLike<number>, k: number, upto: number = c.length): number {
  let s = 0;
  for (let i = 0; i < upto; i++) if (c[i] >= k) s++;
  return s;
}

export function countEqual(c: ArrayLike<number>, k: number, upto: number = c.length): number {
  let s = 0;
  for (let i = 0; i < upto; i++) if (c[i] === k) s++;
  return s;
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

export const pmf = (k: number, mean: number): number => poissonPmf(k, mean);
/** Szansa co najmniej k zdarzeń. */
export const atLeast = (k: number, mean: number): number => (k <= 0 ? 1 : poissonSf(k - 1, mean));
/** Szansa co najmniej k błędów w oknie, gdy błędy przychodzą paczkami po `batch`. */
export const atLeastBatch = (k: number, mean: number, batch: number): number => atLeast(Math.ceil(k / batch), mean / batch);

/** Szansa co najmniej k w losowym oknie z listy (średnia po oknach — przy rytmie każde okno ma inną średnią). */
export function expectedShareAtLeast(k: number, means: ArrayLike<number>, batch = 1): number {
  let s = 0;
  for (let i = 0; i < means.length; i++) s += atLeastBatch(k, means[i], batch);
  return means.length > 0 ? s / means.length : 0;
}

/** Największa różnica słupków dwumianowego (n plasterków, szansa rate / n) i Poissona (średnia rate). */
export function maxSliceDiff(n: number, rate: number = RATE0): number {
  let d = 0;
  for (let k = 0; k <= n; k++) d = Math.max(d, Math.abs(binomialPmf(k, n, rate / n) - poissonPmf(k, rate)));
  return d;
}

/** Plasterki przykładowej minuty: 1 = błąd (liczba z generatora < rate / n). */
export function sliceFlags(slices: Float64Array, n: number, rate: number = RATE0): Uint8Array {
  const out = new Uint8Array(n);
  for (let j = 0; j < n; j++) out[j] = slices[j] < rate / n ? 1 : 0;
  return out;
}

/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}

// ───────────────────────────── koszyki histogramu ─────────────────────────────

/** Koszyki: nb koszyków po bw wartości od lo. */
export interface Bins {
  lo: number;
  bw: number;
  nb: number;
}

/** Koszyki obejmujące rozkład (± 5 odchyleń) i dane; co najmniej 0…15, najwyżej ok. 32 koszyki. */
export function binsFor(mean: number, dmin: number, dmax: number): Bins {
  const sd = Math.sqrt(Math.max(mean, 0));
  let lo = Math.max(0, Math.min(Math.floor(mean - 5 * sd), dmin));
  const hi = Math.max(lo + AXIS_K, Math.ceil(mean + 5 * sd), dmax);
  if (lo <= 3) lo = 0;
  const span = hi - lo + 1;
  const bw = span <= 32 ? 1 : Math.ceil(span / 32);
  return { lo, bw, nb: Math.ceil(span / bw) };
}

export const STEP_BINS: Bins = { lo: 0, bw: 1, nb: AXIS_K + 1 };

export const binOf = (b: Bins, v: number): number => Math.min(b.nb - 1, Math.max(0, Math.floor((v - b.lo) / b.bw)));

/** Zliczenia danych w koszykach (pierwsze `upto` okien). */
export function binCounts(c: ArrayLike<number>, b: Bins, upto: number = c.length): number[] {
  const out = new Array(b.nb).fill(0);
  for (let i = 0; i < upto; i++) out[binOf(b, c[i])]++;
  return out;
}

/** Oczekiwane zliczenia w koszykach: n okien × szansa koszyka (Poisson o średniej mean). */
export function expectedBins(n: number, mean: number, b: Bins): number[] {
  const out: number[] = [];
  for (let i = 0; i < b.nb; i++) {
    let s = 0;
    for (let v = b.lo + i * b.bw; v < b.lo + (i + 1) * b.bw; v++) s += pmf(v, mean);
    out.push(n * s);
  }
  return out;
}

/** To samo dla dwumianowego (n okien, s plasterków, szansa p w plasterku). */
export function expectedBinsBinomial(n: number, s: number, p: number, b: Bins): number[] {
  const out: number[] = [];
  for (let i = 0; i < b.nb; i++) {
    let t = 0;
    for (let v = b.lo + i * b.bw; v < b.lo + (i + 1) * b.bw; v++) t += v <= s ? binomialPmf(v, s, p) : 0;
    out.push(n * t);
  }
  return out;
}

// ───────────────────────────── zadania i pułapki — rachunki ─────────────────────────────

/** Zadanie 1: szansa zmiany bez awarii. */
export const Z1_MEAN = Z1.rate * Z1.hours;
export const Z1_ANSWER = Math.exp(-Z1_MEAN);
/** Zadanie 2: oczekiwana liczba minut na dobę z co najmniej 10 błędami. */
export const Z2_P = atLeast(Z2.k, Z2.rate);
export const Z2_TRUTH = DAY * Z2_P;
/** Zadanie 3: warunek na siatce suwaka (co 0,05) — porównanie na liczbach całkowitych. */
export function z3Fits(rate: number, sum: number): boolean {
  const r20 = Math.round(rate * 20);
  return Math.abs(r20 * Z3.minutes - 20 * sum) <= Math.round(Z3.tol * 20 * Z3.minutes);
}
