/**
 * Lekcja 7.2 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: Arena z lekcji 7.1 (src/world: generateBeforeAfter z DEFAULT_BEFORE_AFTER). Jeden eksperyment =
 * nowe 40 + 40 sesji z osobnego potomka strumienia + test permutacyjny (średnia, dwustronnie) z 200 tasowaniami.
 * Kotwice bez losowania — z dzwonu: błąd standardowy różnicy = odchylenie sesji × pierwiastek z (2 / liczba sesji).
 */
import type { Env } from '../../engine/types';
import { binCounts } from '../../engine/scales';
import { normalQuantile, normalSf } from '../../stats/dist';
import { permutationTest } from '../../stats/permutation';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter } from '../../world';

// ───────────────────────────── stałe ─────────────────────────────

export const PER_GROUP = DEFAULT_BEFORE_AFTER.sessionsPerGroup; // 40
export const EFFECT = DEFAULT_BEFORE_AFTER.buildEffectMs; // −1,8 ms
export const RESAMPLES = 200;
export const EXPERIMENTS = 1000;
export const BINS = 20;
export const BIN_WIDTH = 1 / BINS;
export const ALPHA = 0.05;
export const ALPHAS: readonly number[] = [0.01, 0.05, 0.1];
/** Krok 6 i pułapka 1: jaka część zmian działa (w procentach). */
export const SHARE_DEFAULT = 10;
export const SHARE_MIN = 5;
export const SHARE_MAX = 50;
export const SHARE_STEP = 5;
/** Taniec: tyle powtórzeń, każde z większą liczbą tasowań (żeby małe p dało się odróżnić na osi logarytmicznej). */
export const DANCE_N = 20;
export const DANCE_RESAMPLES = 2000;
export const DANCE_MIN = 0.0001;
/** Krok 8: drobny efekt i liczebności. */
export const SMALL_EFFECT = -0.2;
export const SIZES: readonly number[] = [40, 400, 4000, 40000];
/** Pułapka 1: przedział wartości p „między 0,01 a 0,05”. */
export const P_LOW = 0.01;
/** Zdanie 12: tyle testów zmian bez efektu. */
export const MANY_TESTS = 20;
/** Liczba zdań z porannego spotkania. */
export const STATEMENT_COUNT = 12;

export const STREAM_DATA = 1;
export const STREAM_SHUFFLE = 2;
export const STREAM_NULL = 3;
export const STREAM_EFFECT = 4;
export const STREAM_DANCE = 5;

export const STEP_ORDER = ['definicja', 'klocek', 'bez-efektu', 'prog', 'efekt', 'mieszanka', 'taniec', 'wielkosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── kotwice z dzwonu ─────────────────────────────

const TRUTH = beforeAfterTruth({});
/** Odchylenie czasu klatki sesji w Arenie (bez losowania): 3,88 ms. */
export const SD_SESSION = TRUTH.sdBefore;
/** Średni czas klatki w Arenie (bez losowania): 20,05 ms. */
export const MEAN_ARENA = TRUTH.meanBefore;
/** Drugi próg z kroku 3 („p < 0,20” w 20% światów bez efektu). */
export const P_MID = 0.2;

/** Błąd standardowy różnicy średnich = odchylenie sesji × pierwiastek z (1 / n + 1 / n). */
export const seDiff = (n: number): number => SD_SESSION * Math.sqrt(2 / n);

/** Wartość p z dzwonu (dwustronnie) dla różnicy `diff` przy n sesjach na grupę. */
export const bellP = (diff: number, n: number): number => 2 * normalSf(Math.abs(diff) / seDiff(n));

/** Jak często test z dzwonu daje p < alpha, gdy prawdziwy efekt to `effect` (dwustronnie). */
export function bellPower(effect: number, n: number, alpha: number = ALPHA): number {
  const zc = normalQuantile(1 - alpha / 2);
  const d = Math.abs(effect) / seDiff(n);
  return normalCdf(d - zc) + normalCdf(-d - zc);
}

/** Moc dla −1,8 ms przy 40 sesjach (0,546) i odsetek p < 0,01 (0,308). */
export const POWER = bellPower(EFFECT, PER_GROUP, ALPHA);
export const POWER_LOW = bellPower(EFFECT, PER_GROUP, P_LOW);
/** Mediana wartości p przy efekcie: p dla różnicy równej efektowi (0,038). */
export const MEDIAN_P = bellP(EFFECT, PER_GROUP);

/** Wartość p z pytania lekcji („p = 0,04”): wynik 7.1 zaokrąglony do setnych. */
export const P_REPORTED = Math.round(MEDIAN_P * 100) / 100;
/** Odchylenie sesji tak, jak je pokazujemy (3,88 ms) — krok 8 liczy z pokazanej liczby. */
export const SD_SHOWN = Math.round(SD_SESSION * 100) / 100;

/** Krok 8: błąd standardowy różnicy (3 cyfry znaczące), różnica / błąd (2 miejsca), p z dzwonu z pokazanego ilorazu. */
export function sizeRow(n: number): { se: number; z: number; p: number } {
  const se = Number((SD_SHOWN * Math.sqrt(2 / n)).toPrecision(3));
  const z = Math.round((Math.abs(SMALL_EFFECT) / se) * 100) / 100;
  return { se, z, p: 2 * normalSf(z) };
}

/** Szansa, że istotny wynik jest prawdziwy = część × moc / (część × moc + (1 − część) × alpha). */
export function ppv(share: number, power: number, alpha: number): number {
  const t = share * power;
  const f = (1 - share) * alpha;
  return t + f > 0 ? t / (t + f) : NaN;
}

/** Pułapka 1: wśród wyników z p między 0,01 a 0,05 — jaka część pochodzi ze świata bez efektu (rachunek). */
export function nullShareBand(share: number): number {
  const f = (1 - share) * (ALPHA - P_LOW);
  const t = share * (POWER - POWER_LOW);
  return f / (f + t);
}

/** Zadanie 4: najmniejsza część działających (z siatki suwaka), przy której wśród istotnych ≥ 80% prawdziwych. */
export const PPV_TARGET = 0.8;

// ───────────────────────────── eksperymenty ─────────────────────────────

export interface Experiment {
  observed: number;
  diffs: Float64Array;
  extreme: number;
  pValue: number;
}

export interface Series {
  /** Wartości p kolejnych eksperymentów. */
  pValues: Float64Array;
  /** Pierwszy eksperyment w całości (do lewego panelu). */
  first: Experiment;
}

/** Jeden eksperyment: 40 + 40 sesji z generatora `r` i test z `resamples` tasowaniami z tego samego generatora. */
export function experiment(r: Rng, effect: number, n: number, resamples: number): Experiment {
  const d = generateBeforeAfter({ buildEffectMs: effect, sessionsPerGroup: n }, r);
  const res = permutationTest(d.frameMs.subarray(0, n), d.frameMs.subarray(n), { rng: r, resamples });
  return { observed: res.observed, diffs: res.diffs, extreme: res.extreme, pValue: res.pValue };
}

/**
 * Seria eksperymentów jako generator (pasek postępu w piaskownicy). Eksperyment k dostaje k-tego potomka
 * strumienia, więc pierwsze m eksperymentów serii dłuższej = seria m eksperymentów.
 */
export function* seriesGen(parent: Rng, effect: number, n: number, count: number, resamples: number, chunk = 25): Generator<{ done: number; pValues: Float64Array }, Float64Array, void> {
  const out = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    out[k] = experiment(parent.fork(), effect, n, resamples).pValue;
    if ((k + 1) % chunk === 0 && k + 1 < count) yield { done: k + 1, pValues: out.slice(0, k + 1) };
  }
  return out;
}

const cache = new Map<string, Series>();

/** Seria z pamięcią podręczną (krok wstecz = przeliczenie od początku; seria liczy się raz na ziarno). */
export function series(env: Env, stream: number, effect: number, count: number, n: number = PER_GROUP, resamples: number = RESAMPLES): Series {
  const key = `${env.seed}|${stream}|${effect}|${count}|${n}|${resamples}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const parent = env.rng(stream);
  const pValues = new Float64Array(count);
  let first: Experiment | null = null;
  for (let k = 0; k < count; k++) {
    const e = experiment(parent.fork(), effect, n, resamples);
    if (k === 0) first = e;
    pValues[k] = e.pValue;
  }
  const s: Series = { pValues, first: first! };
  if (cache.size > 16) cache.delete(cache.keys().next().value as string);
  cache.set(key, s);
  return s;
}

export const nullSeries = (env: Env): Series => series(env, STREAM_NULL, 0, EXPERIMENTS);
export const effectSeries = (env: Env): Series => series(env, STREAM_EFFECT, EFFECT, EXPERIMENTS);
export const danceSeries = (env: Env): Series => series(env, STREAM_DANCE, EFFECT, DANCE_N, PER_GROUP, DANCE_RESAMPLES);

/** Wynik z 7.1: dane z domyślnego świata (efekt −1,8 ms) i test z 200 tasowaniami. */
export function firstResult(env: Env): Experiment {
  const d = generateBeforeAfter({}, env.rng(STREAM_DATA));
  const res = permutationTest(d.frameMs.subarray(0, PER_GROUP), d.frameMs.subarray(PER_GROUP), { rng: env.rng(STREAM_SHUFFLE), resamples: RESAMPLES });
  return { observed: res.observed, diffs: res.diffs, extreme: res.extreme, pValue: res.pValue };
}

// ───────────────────────────── zliczenia ─────────────────────────────

/** Liczba wartości p < alpha wśród pierwszych `count`. */
export function countBelow(ps: ArrayLike<number>, alpha: number, count: number = ps.length): number {
  let c = 0;
  const n = Math.min(count, ps.length);
  for (let i = 0; i < n; i++) if (ps[i] < alpha) c++;
  return c;
}

/** Liczba wartości p w przedziale [lo, hi). */
export function countBetween(ps: ArrayLike<number>, lo: number, hi: number, count: number = ps.length): number {
  let c = 0;
  const n = Math.min(count, ps.length);
  for (let i = 0; i < n; i++) if (ps[i] >= lo && ps[i] < hi) c++;
  return c;
}

/** Koszyki wartości p (20 po 0,05; pierwszy = p < 0,05). */
export const pBins = (ps: ArrayLike<number>, count?: number): number[] => binCounts(ps, { min: 0, max: 1, bins: BINS, count });

/** Mediana pierwszych `count` wartości (kopiuje i sortuje). */
export function medianOf(ps: ArrayLike<number>, count: number = ps.length): number {
  const n = Math.min(count, ps.length);
  if (n === 0) return NaN;
  const xs = Array.from({ length: n }, (_, i) => ps[i]).sort((a, b) => a - b);
  return n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2;
}

/** Mieszanka 1 000 zmian: tyle pierwszych eksperymentów ze świata z efektem, resztę ze świata bez efektu. */
export function mixCounts(share: number, total: number = EXPERIMENTS): { works: number; idle: number } {
  const works = Math.round(share * total);
  return { works, idle: total - works };
}

export interface MixResult {
  works: number;
  idle: number;
  /** Istotne (p < alpha) wśród działających i niedziałających. */
  truePos: number;
  falsePos: number;
}

export function mixResult(effectPs: ArrayLike<number>, nullPs: ArrayLike<number>, share: number, alpha: number = ALPHA): MixResult {
  const { works, idle } = mixCounts(share);
  return { works, idle, truePos: countBelow(effectPs, alpha, works), falsePos: countBelow(nullPs, alpha, idle) };
}

// ───────────────────────────── oceny predykcji ─────────────────────────────

/** Krok 5: odsetek (w procentach) eksperymentów z p < 0,05 przy efekcie. Nazwana pomyłka „ok. 95%” zawsze daleko. */
export function powerVerdict(guessPct: number): 'trafione' | 'blisko' | 'daleko' {
  if (guessPct >= 85) return 'daleko';
  const d = Math.abs(guessPct - POWER * 100);
  if (d <= 6) return 'trafione';
  return d <= 15 ? 'blisko' : 'daleko';
}

/** Zadanie 2: ile z 2 000 eksperymentów bez efektu da p między 0,90 a 0,95. Pomyłka „prawie nic” zawsze daleko. */
export const TASK2_EXPERIMENTS = 2000;
export const TASK2_LO = 0.9;
export const TASK2_HI = 0.95;
export const TASK2_ANSWER = Math.round(TASK2_EXPERIMENTS * (TASK2_HI - TASK2_LO));
export function binGuessVerdict(guess: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess <= TASK2_ANSWER / 10) return 'daleko';
  const d = Math.abs(guess - TASK2_ANSWER);
  if (d <= TASK2_ANSWER * 0.2) return 'trafione';
  return d <= TASK2_ANSWER * 0.5 ? 'blisko' : 'daleko';
}

/** Wartość p z dzwonu zapisana z jedną cyfrą znaczącą, gdy jest bardzo mała („0,0000000000003”). */
export function pDigits(p: number): number {
  if (!(p > 0) || p >= 0.001) return 3;
  return Math.min(20, Math.ceil(-Math.log10(p)));
}
