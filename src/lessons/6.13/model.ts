/**
 * Lekcja 6.13 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Model tygodnia (docs/specs/6.13.md): 60 graczy; czas gry gracza logarytmiczno-normalny (mediana 5 h, rozrzut
 * w skali log 0,8; `durationsFromZ` ze świata, zaokrąglony do 0,1 h, najmniej 0,1 h); każdy gracz ma własne tempo
 * błędów = 0,375 × mnożnik z rozkładu gamma o kształcie 1 i średniej 1 (`sampleStandardGamma`); liczba błędów
 * gracza ~ Poisson(własne tempo × godziny) (`samplePoisson`). Prawdziwe wspólne tempo: 0,375 na godzinę.
 *
 * Trzy przedziały dla ilorazu „suma błędów / suma godzin”:
 *   Poisson (lekcja 6.6) — `rateCI(suma błędów, suma godzin)`: zakłada niezależne błędy ze wspólnym tempem,
 *   bootstrap po graczach — `ratioBootstrap` (gracz losowany razem z błędami i godzinami),
 *   metoda delta — błąd standardowy = odchylenie reszt „błędy − tempo × godziny” / (średnie godziny × √graczy);
 *   to ten sam wzór co `ratioDeltaMethod` (estimate.ts), tylko zapisany przez reszty.
 */
import { median, sd } from '../../stats/describe';
import { normalQuantile, samplePoisson, sampleStandardGamma } from '../../stats/dist';
import { rateCI, ratioBootstrap, ratioDeltaMethod } from '../../stats/estimate';
import type { Rng } from '../../stats/rng';
import { drawStandardNormals, durationsFromZ } from '../../world';

// ───────────────────────────── pomocniki liczbowe ─────────────────────────────

/** Wartość zaokrąglona do d miejsc — liczba „z ekranu”, żeby rachunki z pokazanych liczb się zgadzały. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── przebieg ─────────────────────────────

export const STREAM_DATA = 1;
export const STREAM_BOOT = 2;
export const STREAM_WEEKS = 3;

export const STEP_ORDER = ['iloraz', 'poisson', 'kto', 'bootstrap', 'delta', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const PLAYERS = 60;
export const TRUE_RATE = 0.375;
export const HOURS_MEDIAN = 5;
export const HOURS_SIGMA = 0.8;
/** Kształt mnożnika tempa (gamma o średniej 1): 1 = gracze bardzo różni. */
export const SHAPE = 1;
/** Tempo z poprzedniego tygodnia (raport porównuje z nim). */
export const PREV_RATE = 0.3;
export const LEVEL = 95;
/** Mnożnik przedziału 95% z dzwonu, do dwóch miejsc (1,96). */
export const Z95 = shown(normalQuantile(0.975), 2);
/** Losowań bootstrapu w kroku 4. */
export const B = 10_000;
/** Tygodni z generatora („100 tygodni”) i losowań bootstrapu w każdym z nich. */
export const WEEKS = 100;
export const WEEK_B = 400;
/** Ilu graczy z największą liczbą błędów liczymy w udziale. */
export const TOP_K = 5;

// ───────────────────────────── dane ─────────────────────────────

/** Jeden tydzień: dla każdego gracza licznik (błędy) i mianownik (godziny gry). */
export interface Week {
  num: Float64Array;
  den: Float64Array;
}

const round1 = (x: number): number => Math.round(x * 10) / 10;

/** Mnożnik tempa gracza: gamma o kształcie `shape` i średniej 1. */
const multiplier = (rng: Rng, shape: number): number => sampleStandardGamma(rng, shape) / shape;

/** Tydzień błędów: n graczy, czas gry log-normalny (0,1 h), błędy ~ Poisson(tempo × mnożnik × godziny). */
export function drawWeek(rng: Rng, n = PLAYERS, shape = SHAPE, sigma = HOURS_SIGMA, rate = TRUE_RATE): Week {
  const z = drawStandardNormals(n, rng);
  const den = Float64Array.from(durationsFromZ(z, HOURS_MEDIAN, sigma), (h) => Math.max(0.1, round1(h)));
  const num = new Float64Array(n);
  for (let i = 0; i < n; i++) num[i] = samplePoisson(rng, rate * multiplier(rng, shape) * den[i]);
  return { num, den };
}

// ───────────────────────────── piaskownica: trzy rodzaje danych ─────────────────────────────

export type DataKind = 'bledy' | 'przyciecia' | 'czas';
/** Prawdziwe tempo dla danych piaskownicy: błędy na godzinę, przycięcia na sesję, godziny na sesję. */
export const KIND_RATE: Record<DataKind, number> = { bledy: TRUE_RATE, przyciecia: 0.62, czas: 0.75 };
/** Mediana liczby sesji gracza w tygodniu. */
export const SESSIONS_MEDIAN = 5;
/** Czy licznik to zdarzenia (wtedy ma sens Poisson i wskaźnik rozproszenia). */
export const isCount = (kind: DataKind): boolean => kind !== 'czas';

/**
 * Dane piaskownicy. Błędy: `drawWeek`. Przycięcia: liczba sesji gracza log-normalna (mediana 5, najmniej 1),
 * przycięcia ~ Poisson(0,62 × mnożnik × sesje). Czas: te same sesje, godziny = 0,75 × mnożnik × suma
 * długości sesji (gamma o średniej „sesje”), do 0,01 h.
 */
export function drawKind(kind: DataKind, rng: Rng, n: number, shape: number, sigma: number): Week {
  if (kind === 'bledy') return drawWeek(rng, n, shape, sigma);
  const z = drawStandardNormals(n, rng);
  const den = Float64Array.from(durationsFromZ(z, SESSIONS_MEDIAN, sigma), (s) => Math.max(1, Math.round(s)));
  const num = new Float64Array(n);
  const rate = KIND_RATE[kind];
  for (let i = 0; i < n; i++) {
    const m = multiplier(rng, shape);
    num[i] = kind === 'przyciecia' ? samplePoisson(rng, rate * m * den[i]) : Math.max(0.01, Math.round(rate * m * (sampleStandardGamma(rng, 2 * den[i]) / 2) * 100) / 100);
  }
  return { num, den };
}

// ───────────────────────────── analiza tygodnia ─────────────────────────────

export interface Iv {
  lo: number;
  hi: number;
}

export interface Analysis {
  n: number;
  /** Suma liczników i mianowników (godziny do 0,1 — sumowane na dziesiątych częściach, bez błędu). */
  E: number;
  H: number;
  R: number;
  meanH: number;
  /** Przedział Poissona (lekcja 6.6); null, gdy licznik nie jest liczbą zdarzeń. */
  poisson: Iv | null;
  /** Odchylenie reszt (n − 1) i dokładny błąd standardowy metody delta. */
  residSd: number;
  deltaSe: number;
  /** Suma (licznik − oczekiwane)² / oczekiwane i wskaźnik rozproszenia = ta suma / (n − 1); null bez zdarzeń. */
  chiSum: number | null;
  dispersion: number | null;
  /** Udział TOP_K graczy z największym licznikiem i ich suma; liczba graczy z zerem. */
  topSum: number;
  zeros: number;
  meanOfRatios: number;
  medianOfRatios: number;
  maxRatio: number;
}

const sumTenths = (xs: ArrayLike<number>, scale: number): number => {
  let t = 0;
  for (let i = 0; i < xs.length; i++) t += Math.round(xs[i] * scale);
  return t / scale;
};

const analysisCache = new WeakMap<Week, Analysis>();

export function analyze(w: Week, counts = true): Analysis {
  const hit = analysisCache.get(w);
  if (hit) return hit;
  const n = w.num.length;
  const E = sumTenths(w.num, 100);
  const H = sumTenths(w.den, 100);
  const R = E / H;
  const resid = Float64Array.from(w.num, (e, i) => e - R * w.den[i]);
  const residSd = n > 1 ? sd(resid) : 0;
  let chi = 0;
  for (let i = 0; i < n; i++) {
    const mu = R * w.den[i];
    chi += mu > 0 ? (w.num[i] - mu) ** 2 / mu : 0;
  }
  const sortedNum = Array.from(w.num).sort((a, b) => b - a);
  let topSum = 0;
  for (let k = 0; k < Math.min(TOP_K, n); k++) topSum += sortedNum[k];
  const ratios = Float64Array.from(w.num, (e, i) => e / w.den[i]);
  let sumRatio = 0;
  let maxRatio = 0;
  for (const r of ratios) {
    sumRatio += r;
    maxRatio = Math.max(maxRatio, r);
  }
  const a: Analysis = {
    n,
    E,
    H,
    R,
    meanH: H / n,
    poisson: counts ? (() => {
      const ci = rateCI(Math.round(E), H, LEVEL / 100);
      return { lo: ci.lower, hi: ci.upper };
    })() : null,
    residSd,
    deltaSe: n > 1 ? ratioDeltaMethod(w.num, w.den, LEVEL / 100).standardError : 0,
    chiSum: counts && E > 0 ? chi : null,
    dispersion: counts && E > 0 && n > 1 ? chi / (n - 1) : null,
    topSum,
    zeros: w.num.filter((e) => e === 0).length,
    meanOfRatios: sumRatio / n,
    medianOfRatios: median(ratios),
    maxRatio,
  };
  analysisCache.set(w, a);
  return a;
}

/** Rachunek metody delta na liczbach z ekranu: tempo (3), odchylenie reszt (2), średnie godziny (3), √n (2). */
export interface DeltaShown {
  R: number;
  sd: number;
  meanH: number;
  sqrtN: number;
  /** Mianownik: średnie godziny × √n (do 2 miejsc). */
  den: number;
  se: number;
  lo: number;
  hi: number;
}

export function deltaShown(a: Analysis, rDigits = 3): DeltaShown {
  const R = shown(a.R, rDigits);
  const sdS = shown(a.residSd, 2);
  const meanH = shown(a.meanH, 3);
  const sqrtN = shown(Math.sqrt(a.n), 2);
  const den = shown(meanH * sqrtN, 2);
  const se = den > 0 ? shown(sdS / den, 3) : 0;
  return { R, sd: sdS, meanH, sqrtN, den, se, lo: shown(R - Z95 * se, 3), hi: shown(R + Z95 * se, 3) };
}

/** Wskaźnik rozproszenia z ekranu: suma do 2 miejsc / (n − 1), do 2 miejsc. */
export const dispersionShown = (a: Analysis): number | null => (a.chiSum === null || a.n < 2 ? null : shown(shown(a.chiSum, 2) / (a.n - 1), 2));

/** Gracz z największą resztą (remis: wcześniejszy numer). */
export function topResidual(w: Week, R: number): number {
  let best = 0;
  for (let i = 1; i < w.num.length; i++) if (w.num[i] - R * w.den[i] > w.num[best] - R * w.den[best]) best = i;
  return best;
}

/** Kolejność graczy po czasie gry (rosnąco; remis — numer gracza). */
export function orderByDen(w: Week): number[] {
  return Array.from(w.num, (_, i) => i).sort((a, b) => w.den[a] - w.den[b] || a - b);
}

// ───────────────────────────── bootstrap ─────────────────────────────

export interface Boot {
  dist: Float64Array;
  lo: number;
  hi: number;
  se: number;
}

export function bootOf(w: Week, rng: Rng, b = B): Boot {
  const r = ratioBootstrap(w.num, w.den, { rng, resamples: b, level: LEVEL / 100 });
  return { dist: r.distribution, lo: r.lower, hi: r.upper, se: r.standardError };
}

/** Numery graczy w losowaniach 0…count−1 — ten sam ciąg co ratioBootstrap (rng.int(0, n − 1)). */
export function firstDraws(rng: Rng, n: number, count: number): Uint16Array {
  const out = new Uint16Array(n * count);
  for (let k = 0; k < out.length; k++) out[k] = rng.int(0, n - 1);
  return out;
}

// ───────────────────────────── „100 tygodni” z generatora ─────────────────────────────

export interface WeekResult {
  R: number;
  poisson: Iv | null;
  delta: Iv;
  boot: Iv | null;
}

export interface Coverage {
  truth: number;
  weeks: WeekResult[];
}

/** Jeden nowy tydzień z prawdy i jego trzy przedziały (bootstrap tylko, gdy b > 0). */
export function weekResult(r: Rng, kind: DataKind, n: number, shape: number, sigma: number, b: number): WeekResult {
  const w = drawKind(kind, r, n, shape, sigma);
  const a = analyze(w, isCount(kind));
  const half = Z95 * a.deltaSe;
  const boot = b > 0 ? bootOf(w, r, b) : null;
  return { R: a.R, poisson: a.poisson, delta: { lo: a.R - half, hi: a.R + half }, boot: boot ? { lo: boot.lo, hi: boot.hi } : null };
}

export const covers = (iv: Iv | null, truth: number): boolean => iv !== null && iv.lo <= truth && truth <= iv.hi;

export function hitCount(c: Coverage, method: 'poisson' | 'delta' | 'boot'): number {
  return c.weeks.filter((w) => covers(w[method], c.truth)).length;
}

const coverCache = new Map<string, Coverage>();

/** `weeks` tygodni z potomków strumienia (pamięć podręczna — czyste obliczenie). */
export function coverage(seed: number, parent: () => Rng, kind: DataKind, n: number, shape: number, sigma: number, b: number, weeks = WEEKS): Coverage {
  const key = `${seed}|${kind}|${n}|${shape}|${sigma}|${b}|${weeks}`;
  const hit = coverCache.get(key);
  if (hit) return hit;
  const p = parent();
  const out: WeekResult[] = [];
  for (let k = 0; k < weeks; k++) out.push(weekResult(p.fork(), kind, n, shape, sigma, b));
  const c = { truth: KIND_RATE[kind], weeks: out };
  if (coverCache.size > 40) coverCache.clear();
  coverCache.set(key, c);
  return c;
}

// ───────────────────────────── kotwice (symulacje offline, numpy) ─────────────────────────────

/**
 * Wyniki 1 000–2 000 symulowanych tygodni (numpy, poza lekcją; tests/lessons/6.13.test.ts sprawdza je zgrubnie
 * na kilku ziarnach). Teksty mówią o nich „ok.”.
 */
export const ANCHOR = {
  /** Pokrycie na 100 tygodni: Poisson, metoda delta, bootstrap po graczach (60 graczy). */
  poisson: 60,
  delta: 91,
  boot: 92,
  /** Pokrycie Poissona przy 600 graczach. */
  poisson600: 59,
  /** Prawdziwe odchylenie tempa z tygodnia na tydzień. */
  trueSd: 0.072,
  /** Ile razy uczciwe przedziały są średnio szersze od Poissona. */
  widthRatio: 2.2,
  /** Typowy (mediana) wskaźnik rozproszenia przy 60 graczach. */
  dispersion: 3.3,
} as const;

// ───────────────────────────── zadania (stałe treści) ─────────────────────────────

/** Zadanie 2: 40 graczy, średnio 5,0 h, odchylenie reszt 3,0. */
export const Z2 = { n: 40, meanH: 5.0, sd: 3.0 } as const;
export const Z2_SQRT = shown(Math.sqrt(Z2.n), 2);
export const Z2_DEN = shown(Z2.meanH * Z2_SQRT, 1);
export const Z2_ANSWER = shown(Z2.sd / (Z2.meanH * Math.sqrt(Z2.n)), 3);
/** Typowe pomyłki: bez średnich godzin, bez pierwiastka, przez łączne godziny. */
export const Z2_NO_HOURS = Z2.sd / Math.sqrt(Z2.n);
export const Z2_NO_SQRT = Z2.sd / Z2.meanH;
export const Z2_TOTAL = Z2.sd / (Z2.meanH * Z2.n);
/** Zadanie 3: graczy w predykcji, werdykt „trafione” i „daleko”. */
export const Z3_PLAYERS = 600;
export const Z3_HIT: [number, number] = [45, 72];
export const Z3_FAR = 85;
/** Zadanie 4: raport przycięć. */
export const Z4 = { clips: 1240, sessions: 2000, players: 300 } as const;
