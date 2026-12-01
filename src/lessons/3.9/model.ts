/**
 * Lekcja 3.9 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: czas klatki w Holu na sprzęcie średnim = MU + suma K_MAX drobnych, niezależnych wpływów,
 * każdy jednostajny od −HALF_W do +HALF_W ms (uniformDist ze src/stats/dist.ts). Odchylenie jednego wpływu
 * = szerokość / √12, sumy k wpływów = odchylenie jednego × √k; przy 12 wpływach dokładnie SD = 1,5 ms.
 * Rachunki o dzwonie — normalSf / normalCdf / normalQuantile; liczby z danych tylko z losowania.
 * Suma 12 wpływów nie sięga dalej niż ±9 ms, więc jej daleki ogon jest odrobinę chudszy niż dzwonu —
 * dokładną szansę ogona maszyny daje rozkład sumy jednostajnych (irwinHallCdf).
 */
import type { Env } from '../../engine/types';
import { mean, percentile, sdPopulation } from '../../stats/describe';
import { logNormalDist, mixtureDist, normalDist, normalQuantile, normalSf, uniformDist } from '../../stats/dist';
import { choose, normalCdf } from '../../stats/prob';
import { BASE_FRAME_MS, FRAME_FACTOR, ZONES } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

const zoneLoad = (id: string): number => ZONES.find((z) => z.id === id)!.load;
/** Średni czas klatki w Holu na sprzęcie średnim (ms). */
export const MU = BASE_FRAME_MS * zoneLoad('hol') * FRAME_FACTOR[1];
/** Liczba wpływów i ich zasięg: każdy jednostajny od −HALF_W do +HALF_W ms. */
export const K_MAX = 12;
export const HALF_W = 0.75;
export const TWELVE = 12;
export const SD_ONE = (2 * HALF_W) / Math.sqrt(TWELVE);
export const sdOfK = (k: number): number => SD_ONE * Math.sqrt(k);
export const SD = sdOfK(K_MAX);
/** Nazwy wpływów na scenie maszyny. */
export const INFLUENCES = ['fizyka', 'animacje', 'dźwięk', 'sieć', 'cienie', 'światło', 'postacie', 'cząsteczki', 'interfejs', 'skrypty', 'doczytywanie', 'kolizje'];
/** Liczba klatek i liczba klatek animowanych w kroku 1. */
export const N = 10_000;
export const N_ANIM = 6;
/** Histogram: oś ms i szerokość koszyka. */
export const DOMAIN: [number, number] = [6, 19];
export const BIN = 0.25;
/** Próg 60 FPS i liczba klatek na minutę przy 80 FPS. */
export const MS_PER_S = 1000;
export const FPS_LIMIT = 60;
export const FPS_RUN = 80;
export const SEC_PER_MIN = 60;
/** Kroki 2–3: suwaki. */
export const K_SLIDER = { min: 1, max: K_MAX, step: 1 };
export const MU_SLIDER = { min: 10, max: 15, step: 0.5 };
export const SD_SLIDER = { min: 1, max: 2.5, step: 0.25 };
/** Czas ładowania sceny (krok 7, pułapka 2, zadanie 5): średnia i odchylenie (s), próg 10 s. */
export const LOAD = { mean: 4, sd: 3, limit: 10, n: 10_000 };
/** Pułapka 1: piki. */
export const SPIKES = { share: 0.02, lo: 30, hi: 60 };
/** Zadanie 1: Tunel, odchylenie 1,2 ms, próg = średnia + 2 odchylenia. */
export const T1 = { sd: 1.2, z: 2 };
/** Zadanie 2: ile klatek ponad średnia + 3 odchylenia; „trafione” 5–25. */
export const T2 = { z: 3, lo: 5, hi: 25 };
/** Zadanie 3: Galeria, 2 000 klatek, odchylenie 1,6 ms, tolerancja 0,1 ms. */
export const T3 = { n: 2000, sd: 1.6, tol: 0.1, mu: { min: 10, max: 18, step: 0.05 }, sdS: { min: 0.5, max: 3, step: 0.05 }, start: { mu: 12, sd: 2.5 } };
/** Zadanie 4: średnia błędów na minutę. */
export const SMALL_COUNT = 0.8;
/** Piaskownica. */
export const SB = { mu: { min: 5, max: 30, step: 0.5 }, sd: { min: 0.2, max: 6, step: 0.1 }, k: K_SLIDER, thr: { min: 5, max: 60, step: 0.1 } };

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.9.test.ts: „przebieg domyślny”): ponad progiem 16,7 ms
 * 16–26 klatek, w pasie ±1 odchylenie 67,5–69%, ponad +3 odchylenia 7–14 klatek, średnia w 0,03 ms od 12,5,
 * animowane klatki po obu stronach średniej; Galeria: średnia i odchylenie w 0,05 ms od 13,75 i 1,6.
 */
export const DEFAULT_SEED = 0;

export const STREAM_MACHINE = 0;
export const STREAM_LOAD = 1;
export const STREAM_TRAP_SPIKES = 200;
export const STREAM_TRAP_LOAD = 210;
export const STREAM_SB = 300;
export const STREAM_Z2 = 400;
export const STREAM_Z3 = 500;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'dzwon', 'parametry', 'regula', 'prog', 'gdzie', 'ladowanie', 'pokrewne'] as const;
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

/** Dystrybuanta sumy n liczb jednostajnych od 0 do 1 (rozkład Irwina–Halla) w punkcie x. */
export function irwinHallCdf(n: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= n) return 1;
  let s = 0;
  let fact = 1;
  for (let i = 2; i <= n; i++) fact *= i;
  for (let j = 0; j <= Math.floor(x); j++) s += (j % 2 ? -1 : 1) * choose(n, j) * (x - j) ** n;
  return s / fact;
}
/** Szansa, że suma k wpływów przekroczy d ms (z symetrii: dystrybuanta w punkcie lustrzanym). */
export const machineSf = (k: number, d: number): number => irwinHallCdf(k, k / 2 - d / (2 * HALF_W));

// ───────────────────────────── losowanie ─────────────────────────────

/** Wpływy wszystkich klatek: wiersz klatki = K_MAX kolejnych liczb. */
export function drawInfluences(env: Env, stream: number, n = N): Float64Array {
  return uniformDist(-HALF_W, HALF_W).sampleMany(env.rng(stream).fork(), n * K_MAX);
}

const sumCache = new WeakMap<Float64Array, Map<number, Float64Array>>();
/** Suma pierwszych k wpływów każdej klatki (ms). Zapamiętana. */
export function influenceSums(w: Float64Array, k: number): Float64Array {
  let m = sumCache.get(w);
  if (!m) sumCache.set(w, (m = new Map()));
  let v = m.get(k);
  if (!v) {
    const n = w.length / K_MAX;
    v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let x = 0;
      for (let j = 0; j < k; j++) x += w[i * K_MAX + j];
      v[i] = x;
    }
    m.set(k, v);
  }
  return v;
}

/** Czasy klatek: środek + rozciągnięcie × (suma k wpływów) / odchylenie tej sumy. */
const frameCache = new WeakMap<Float64Array, Map<string, Float64Array>>();
export function frameTimes(w: Float64Array, k = K_MAX, mu = MU, sd = sdOfK(k)): Float64Array {
  let m = frameCache.get(w);
  if (!m) frameCache.set(w, (m = new Map()));
  const key = `${k}|${mu}|${sd}`;
  let v = m.get(key);
  if (!v) {
    const s = influenceSums(w, k);
    const f = sd / sdOfK(k);
    v = s.map((x) => mu + f * x);
    if (m.size > 60) m.clear();
    m.set(key, v);
  }
  return v;
}

/** Czasy ładowania: logarytmiczno-normalny o średniej LOAD.mean i odchyleniu LOAD.sd. */
export const LOG_SIGMA = Math.sqrt(Math.log(1 + (LOAD.sd / LOAD.mean) ** 2));
export const LOG_MEDIAN = LOAD.mean / Math.sqrt(1 + (LOAD.sd / LOAD.mean) ** 2);
export const LOAD_DIST = logNormalDist(Math.log(LOG_MEDIAN), LOG_SIGMA);
export const drawLoads = (env: Env, stream: number): Float64Array => LOAD_DIST.sampleMany(env.rng(stream).fork(), LOAD.n);

/** Czasy klatek z pikami: (1 − udział) dzwonu (MU, SD) i udział pików jednostajnych. */
export const SPIKE_MIX = mixtureDist([normalDist(MU, SD), uniformDist(SPIKES.lo, SPIKES.hi)], [1 - SPIKES.share, SPIKES.share]);

// ───────────────────────────── z danych ─────────────────────────────

export interface DataStats {
  mean: number;
  sd: number;
  median: number;
  p95: number;
  p99: number;
}
const statsCache = new WeakMap<Float64Array, DataStats>();
export function dataStats(v: Float64Array): DataStats {
  let s = statsCache.get(v);
  if (!s) statsCache.set(v, (s = { mean: mean(v), sd: sdPopulation(v), median: percentile(v, 50), p95: percentile(v, 95), p99: percentile(v, 99) }));
  return s;
}

/** Liczba wartości większych niż x. */
export function countAbove(v: ArrayLike<number>, x: number): number {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (v[i] > x) c++;
  return c;
}
/** Liczba wartości w [lo, hi]. */
export function countBetween(v: ArrayLike<number>, lo: number, hi: number, upto = v.length): number {
  let c = 0;
  for (let i = 0; i < upto; i++) if (v[i] >= lo && v[i] <= hi) c++;
  return c;
}
/** Zliczenia w koszykach od lo do hi (wartości spoza zakresu pominięte); pierwsze `upto`. */
export function binCounts(v: ArrayLike<number>, lo: number, hi: number, width: number, upto = v.length): number[] {
  const nb = Math.round((hi - lo) / width);
  const out = new Array<number>(nb).fill(0);
  for (let i = 0; i < upto; i++) {
    const b = Math.floor((v[i] - lo) / width);
    if (b >= 0 && b < nb) out[b]++;
  }
  return out;
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Krok 4: reguła 68–95–99,7 — pole dzwonu w ±1, ±2, ±3 odchyleniach. */
export const RULE = [1, 2, 3].map((k) => 1 - 2 * normalSf(k));
/** Krok 5: próg 60 FPS, wynik z, szansa przekroczenia (pokazana z 5 miejscami), klatek na minutę. */
export const THRESH = round(MS_PER_S / FPS_LIMIT, 1);
export const Z_THRESH = (THRESH - MU) / SD;
export const P_THRESH = normalSf(Z_THRESH);
export const P_SHOWN = round(P_THRESH, 5);
export const PER_MIN = P_SHOWN * FPS_RUN * SEC_PER_MIN;
/** Ile klatek z N ponad progiem: ze wzoru dzwonu i typowo w maszynie (średnia ± odchylenie liczby). */
export const BELL_ABOVE = N * P_THRESH;
export const MACHINE_P = machineSf(K_MAX, THRESH - MU);
export const MACHINE_ABOVE = N * MACHINE_P;
export const MACHINE_ABOVE_SD = Math.sqrt(N * MACHINE_P * (1 - MACHINE_P));
/** Najdalej, dokąd sięga maszyna (ms od średniej). */
export const MACHINE_REACH = K_MAX * HALF_W;
/** Percentyle z dzwonu: wynik z dla p95 i p99 (trzy miejsca). */
export const Z95 = round(normalQuantile(0.95), 3);
export const Z99 = round(normalQuantile(0.99), 3);

/** Krok 7: czas ładowania. */
export const Z_ZERO = (0 - LOAD.mean) / LOAD.sd;
export const LOAD_NEG = normalCdf(0, LOAD.mean, LOAD.sd);
export const LOAD_BELL_OVER = normalSf(LOAD.limit, LOAD.mean, LOAD.sd);
export const LOAD_TRUE_OVER = LOAD_DIST.sf(LOAD.limit);

/** Pułapka 1: średnia i odchylenie mieszanki (dwa miejsca), percentyle z dzwonu i prawdziwe. */
export const MIX_MEAN = round(SPIKE_MIX.mean, 2);
export const MIX_SD = round(SPIKE_MIX.sd, 2);
export const MIX_P99_BELL = MIX_MEAN + Z99 * MIX_SD;
export const MIX_P95_BELL = MIX_MEAN + Z95 * MIX_SD;
export const MIX_P99 = SPIKE_MIX.quantile(0.99);
export const MIX_P95 = SPIKE_MIX.quantile(0.95);

/** Zadanie 1. */
export const T1_MU = BASE_FRAME_MS * zoneLoad('tunel') * FRAME_FACTOR[1];
export const T1_X = T1_MU + T1.z * T1.sd;
export const T1_EXACT = 100 * normalSf(T1.z);
export const T1_RULE = (100 - 100 * round(RULE[1], 2)) / 2;
export const T1_RANGE = { lo: round(T1_EXACT, 1) - 0.1, hi: T1_RULE + 0.1 };
export const T1_MISTAKES = { both: 2 * T1_RULE, inside: 100 * round(RULE[1], 2), half: (100 * round(RULE[1], 2)) / 2 };
/** Zadanie 2: dzwon ponad +3 odchylenia na N klatek; maszyna typowo. */
export const T2_BELL = N * normalSf(T2.z);
export const T2_MACHINE = N * machineSf(K_MAX, T2.z * SD);
/** Zadanie 3: Galeria. */
export const T3_MU = BASE_FRAME_MS * zoneLoad('galeria') * FRAME_FACTOR[1];
export const drawGallery = (env: Env): Float64Array => normalDist(T3_MU, T3.sd).sampleMany(env.rng(STREAM_Z3).fork(), T3.n);
export function t3Fits(mu: number, sd: number, dMean: number, dSd: number): { mu: boolean; sd: boolean } {
  return { mu: Math.abs(mu - dMean) <= T3.tol + 1e-9, sd: Math.abs(sd - dSd) <= T3.tol + 1e-9 };
}
