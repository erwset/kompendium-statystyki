/**
 * Lekcja 3.11 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: 2 000 graczy wykonuje zadanie w Warsztacie. Interakcje każdego gracza przychodzą ze stałym tempem
 * (2 na minutę), niezależnie od siebie, więc przerwa między nimi ma rozkład wykładniczy. Losujemy przez odwracanie
 * dystrybuanty: przerwa = −ln(1 − u) / tempo, gdzie u to liczba z generatora. Pula liczb u jest wspólna dla kroków,
 * pułapek i piaskownicy (strumień STREAM_MAIN, gracz po graczu), więc ustawienia domyślne dają wszędzie te same dane.
 * Czas ukończenia = suma pierwszych k przerw gracza (rozkład Erlanga). Doczytywanie zasobów (krok 4–5, zadanie 3):
 * gamma z niecałkowitym lub całkowitym kształtem, gammaDist ze src/stats/dist.ts.
 */
import type { Env } from '../../engine/types';
import { median as medianOf, sdPopulation } from '../../stats/describe';
import { erlangDist, exponentialDist, gammaDist, poissonCdf, poissonPmf } from '../../stats/dist';
import { niceTicks } from '../../engine/scales';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Tempo interakcji (na minutę), liczba interakcji do celu, liczba graczy, rzędy osi czasu u góry. */
export const RATE0 = 2;
export const K0 = 5;
export const N = 2000;
export const ROWS = 10;
/** Przerw w puli na gracza (z zapasem ponad największe k z suwaka). */
export const POOL = 24;
/** Największa liczba graczy w piaskownicy. */
export const N_MAX = 5000;
/** Koszyków histogramu (szerokość = długość osi / 32). */
export const NB = 32;
/** Okno z kroku 3 (min) i okno z zadania 2. */
export const WINDOW = 4;
export const WIN_Z2 = 3;
export const K_SLIDER = { min: 1, max: 20, step: 1 };
/** Krok 4: doczytywanie zasobów przy wejściu do Tunelu (kształt 3, skala 0,8 s), czekanie 3 s, „najbliższa sekunda”. */
export const LOAD = { shape: 3, scale: 0.8, wait: 3, next: 1, n: 2000 };
export const SHAPE_SLIDER = { min: 0.5, max: 20, step: 0.1 };
export const SCALE_SLIDER = { min: 0.05, max: 5, step: 0.05 };
/** Pułapka 2 i piaskownica: połowa graczy ma tempo × 0,5, połowa × 1,5 (średnie tempo bez zmian). */
export const MIX = { low: 0.5, high: 1.5 };
/** Piaskownica. */
export const SB = {
  rate: { min: 0.2, max: 10, step: 0.1 },
  thr: { min: 0, max: 15, step: 0.5 },
  n: { min: 100, max: N_MAX },
  scale: { min: 0.05, max: 5, step: 0.05 },
};
/** Pułapki 1 i 2: długość osi czasu (min); koszyk = 0,5 min, więc próg 4 min wypada na brzegu koszyka. */
export const TRAP_SPAN = 16;
/** Zadanie 1: teleporty (odznaka „Podróżnik”). Zadanie 3: 800 doczytań, warunek na kształt i skalę. */
export const Z1 = { k: 3, rate: 0.5 };
export const Z3 = { n: 800, tolShape: 0.3, tolScale: 0.08, startShape: 1, startScale: 1, span: 8, nb: 16 };

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.11.test.ts: „przebieg domyślny”): jeden najwyższy słupek histogramu
 * czasów ukończenia w koszykach 1,75–2,5 min; ponad 4 minuty potrzebuje 9–11% z 2 000 graczy; średnia z danych 2,45–2,55
 * i odchylenie 1,09–1,15 min; wśród 10 pokazanych rzędów świeci 1–2 w kroku 3; wśród doczytań dłuższych niż 3 s kończy się
 * w następnej sekundzie 51–59%, a średnio zostaje 1,10–1,28 s; w pułapkach: 5 × jedna przerwa daje 17–23% ponad 4 min,
 * tempo różne u graczy daje odczytany kształt 1,8–2,2; zadanie 3: kształt z danych 2,5–3,5.
 */
export const DEFAULT_SEED = 63;

/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_LOAD = 210;
export const STREAM_Z3 = 500;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'erlang', 'lustro', 'gamma', 'pamiec', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}

// ───────────────────────────── losowanie ─────────────────────────────

/** n liczb z generatora (potomek strumienia). Początek ciągu nie zależy od n. */
export function drawUniforms(env: Env, n: number, stream: number = STREAM_MAIN): Float64Array {
  const r = env.rng(stream).fork();
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = r.float();
  return out;
}

/** Tempo gracza i: przy mieszance (połowa graczy wolniejsza, połowa szybsza) parzyste numery wolniejsze. */
export const rateOf = (i: number, rate: number, mix: boolean): number => (!mix ? rate : i % 2 === 0 ? rate * MIX.low : rate * MIX.high);

const gapOf = (u: number, rate: number): number => -Math.log1p(-u) / rate;

/** Chwile interakcji gracza i (min) do chwili `span`: kolejne sumy przerw. */
export function eventTimes(u: Float64Array, i: number, rate: number, span: number, mix = false): number[] {
  const r = rateOf(i, rate, mix);
  const out: number[] = [];
  let t = 0;
  for (let j = 0; j < POOL; j++) {
    t += gapOf(u[i * POOL + j], r);
    if (t > span) break;
    out.push(t);
  }
  return out;
}

/** Pierwsze `k` przerw gracza i (min). */
export function gapsOfPlayer(u: Float64Array, i: number, k: number, rate: number, mix = false): number[] {
  const r = rateOf(i, rate, mix);
  return Array.from({ length: k }, (_, j) => gapOf(u[i * POOL + j], r));
}

const timesCache = new WeakMap<Float64Array, Map<string, Float64Array>>();
function cached(u: Float64Array, key: string, make: () => Float64Array): Float64Array {
  let m = timesCache.get(u);
  if (!m) timesCache.set(u, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const out = make();
  if (m.size > 200) m.clear();
  m.set(key, out);
  return out;
}

/** Czasy ukończenia n graczy (min): suma pierwszych k przerw. Zapamiętane. */
export function completion(u: Float64Array, n: number, k: number, rate: number, mix = false): Float64Array {
  return cached(u, `c|${n}|${k}|${rate}|${mix}`, () => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = rateOf(i, rate, mix);
      let s = 0;
      for (let j = 0; j < k; j++) s += gapOf(u[i * POOL + j], 1);
      out[i] = s / r;
    }
    return out;
  });
}

/** Pułapka 1: k razy pierwsza przerwa gracza (zamiast sumy k przerw). */
export function timesOneGap(u: Float64Array, n: number, k: number, rate: number): Float64Array {
  return cached(u, `o|${n}|${k}|${rate}`, () => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = (k * gapOf(u[i * POOL], 1)) / rate;
    return out;
  });
}

/** Czasy z rozkładu gamma przez odwracanie dystrybuanty z tej samej puli liczb: zmiana suwaka przesuwa dane płynnie. Zapamiętane. */
export function gammaFrom(u: Float64Array, shape: number, scale: number, stride = 1): Float64Array {
  return cached(u, `g|${shape}|${scale}|${stride}`, () => {
    const d = gammaDist(shape, scale);
    const n = Math.floor(u.length / stride);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = d.quantile(u[i * stride]);
    return out;
  });
}

// ───────────────────────────── z danych ─────────────────────────────

export interface Summary {
  n: number;
  sum: number;
  mean: number;
  median: number;
  sd: number;
}

const sumCache = new WeakMap<ArrayLike<number>, Summary>();
/** Podsumowanie danych; odchylenie przez liczbę wartości (opis zebranych danych). */
export function summary(xs: ArrayLike<number>): Summary {
  const hit = sumCache.get(xs);
  if (hit) return hit;
  let sum = 0;
  for (let i = 0; i < xs.length; i++) sum += xs[i];
  const n = xs.length;
  const s = { n, sum, mean: n ? sum / n : 0, median: n ? medianOf(xs) : 0, sd: n ? sdPopulation(xs) : 0 };
  sumCache.set(xs, s);
  return s;
}

export function countAbove(xs: ArrayLike<number>, x: number): number {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] > x) c++;
  return c;
}

/** Wartości dłuższe niż `wait`: ile ich jest, suma nadwyżek ponad `wait`, ile skończyło się w (wait, wait + next]. */
export function residual(xs: ArrayLike<number>, wait: number, next: number): { n: number; excess: number; within: number } {
  let n = 0;
  let excess = 0;
  let within = 0;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] <= wait) continue;
    n++;
    excess += xs[i] - wait;
    if (xs[i] <= wait + next) within++;
  }
  return { n, excess, within };
}

/** Liczby w koszykach [i·bw, (i+1)·bw) po odjęciu `shift`; wartości poza zakresem pomijane. */
export function binCounts(xs: ArrayLike<number>, bw: number, nb: number, shift = 0): number[] {
  const out = new Array<number>(nb).fill(0);
  for (let i = 0; i < xs.length; i++) {
    const v = xs[i] - shift;
    if (v < 0) continue;
    const k = Math.floor(v / bw);
    if (k < nb) out[k]++;
  }
  return out;
}

/** Numery najwyższych koszyków (wszystkie przy remisie). */
export function tallest(counts: number[]): number[] {
  const mx = Math.max(...counts);
  return counts.flatMap((v, i) => (v === mx ? [i] : []));
}

/** Kształt i skala z danych: odwrócenie dwóch wzorów (średnia = kształt × skala, odchylenie² = kształt × skala²). */
export function fitFromMoments(mean: number, sd: number): { shape: number; scale: number } {
  return sd > 0 && mean > 0 ? { shape: (mean / sd) ** 2, scale: (sd * sd) / mean } : { shape: NaN, scale: NaN };
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

export const erlang = (k: number, rate: number) => erlangDist(k, rate);
/** Szansa, że k-ta interakcja przyjdzie później niż po t: w czasie t było mniej niż k interakcji (Poisson ze średnią tempo × t). */
export const mirror = (k: number, rate: number, t: number): number => poissonCdf(k - 1, rate * t);
/** Składniki lustra: szansa dokładnie j interakcji w oknie, j = 0…k−1, zaokrąglone do 4 miejsc (tak je pokazujemy). */
export const mirrorTerms = (k: number, rate: number, t: number): number[] => Array.from({ length: k }, (_, j) => round(poissonPmf(j, rate * t), 4));

export const MEAN0 = K0 / RATE0;
export const VAR0 = K0 * (1 / RATE0) ** 2;
export const ERL0 = erlangDist(K0, RATE0);
/** Wykładniczy o tej samej średniej co zadanie (pułapka „bo czekamy na zdarzenie”). */
export const EXP0 = exponentialDist(1 / MEAN0);
export const MEDIAN0 = ERL0.quantile(0.5);
export const P90_0 = ERL0.quantile(0.9);
export const P_WIN = mirror(K0, RATE0, WINDOW);
/** Mieszanka temp: średnia i odchylenie czasu ukończenia (połowa graczy każdego tempa). */
export function mixStats(k: number, rate: number): { mean: number; sd: number } {
  const parts = [MIX.low, MIX.high].map((f) => ({ m: k / (rate * f), v: k / (rate * f) ** 2 }));
  const mean = (parts[0].m + parts[1].m) / 2;
  const ex2 = (parts[0].v + parts[0].m ** 2 + parts[1].v + parts[1].m ** 2) / 2;
  return { mean, sd: Math.sqrt(ex2 - mean * mean) };
}

/** Doczytywanie (gamma 3; 0,8 s): szansa końca w (w, w + next] pod warunkiem, że trwa dłużej niż w; średnio zostaje. */
export const LOAD_DIST = gammaDist(LOAD.shape, LOAD.scale);
export function loadEndChance(w: number, next: number = LOAD.next): number {
  return (LOAD_DIST.cdf(w + next) - LOAD_DIST.cdf(w)) / LOAD_DIST.sf(w);
}
export function loadMeanLeft(w: number): number {
  const top = 40;
  const n = 4000;
  const h = (top - w) / n;
  let s = LOAD_DIST.sf(w) + LOAD_DIST.sf(top);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * LOAD_DIST.sf(w + i * h);
  return (s * h) / 3 / LOAD_DIST.sf(w);
}

// ───────────────────────────── oś ─────────────────────────────

const LADDER: number[] = (() => {
  const a: number[] = [];
  for (let j = -8; j <= 12; j++) a.push(2 ** j, 1.5 * 2 ** j);
  return a.sort((x, y) => x - y);
})();
/** Najmniejsza „okrągła” długość osi (…, 4, 6, 8, 12, 16, …) nie mniejsza niż x. */
export const niceSpan = (x: number): number => LADDER.find((v) => v >= x - 1e-9) ?? LADDER[LADDER.length - 1];
/** Długość osi czasu dla Erlanga: średnia + 4 odchylenia, w górę do okrągłej. */
export const spanErlang = (k: number, rate: number): number => niceSpan(k / rate + (4 * Math.sqrt(k)) / rate);
export const spanGamma = (shape: number, scale: number): number => niceSpan(shape * scale + 4 * Math.sqrt(shape) * scale);
export const SPAN0 = spanErlang(K0, RATE0);
export const LOAD_SPAN = spanGamma(LOAD.shape, LOAD.scale);
/** Liczba miejsc po przecinku podpisów osi o długości `span` (tyle, ile wymaga krok kresek). */
export function tickDigits(span: number): number {
  const t = niceTicks(0, span, 6);
  const step = t.length > 1 ? t[1] - t[0] : span;
  return Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
}

const distCache = new Map<string, ReturnType<typeof gammaDist>>();
/** Rozkład gamma (zapamiętany: fabryka kosztuje przy każdej klatce). */
export function gammaOf(shape: number, scale: number): ReturnType<typeof gammaDist> {
  const key = `${shape}|${scale}`;
  let d = distCache.get(key);
  if (!d) {
    if (distCache.size > 100) distCache.clear();
    distCache.set(key, (d = gammaDist(shape, scale)));
  }
  return d;
}
/** Rozkład Erlanga o tempie RATE0 dla k z suwaka (gamma z kształtem k i skalą 1 / tempo). */
export const erlangOf = (k: number, rate: number = RATE0) => gammaOf(k, 1 / rate);

/** Doczytywanie: średnie dalsze czekanie po LOAD.wait s (całka z szansy „dłużej niż t”, raz). */
export const LOAD_LEFT = loadMeanLeft(LOAD.wait);
export const LOAD_P0 = loadEndChance(0);
export const LOAD_P1 = loadEndChance(LOAD.wait);
/** Najczęstszy czas Erlanga: (k − 1) / tempo. */
export const MODE0 = (K0 - 1) / RATE0;
/** Szansa przekroczenia progu: wykładniczy o średniej zadania i Erlang. */
export const P_EXP = EXP0.sf(WINDOW);
