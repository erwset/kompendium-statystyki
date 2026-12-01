/**
 * Lekcja 3.14 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: świat nie ma generatora odejść, więc lekcja losuje je sama. Każdy z 1 000 nowych użytkowników dostaje
 * liczbę v z (0, 1] (pula `pool`) i odchodzi w chwili T, w której krzywa przetrwania spada do v:
 *   T = skala × (−ln v)^(1 / kształt),   skala = mediana / (ln 2)^(1 / kształt).
 * To dokładne losowanie rozkładu ciągłego; dzień odejścia = T zaokrąglone w górę. Przy tej samej puli zmiana
 * kształtu albo mediany przesuwa wszystkich płynnie. Każdego dnia odchodzi więc z obecnych ułamek
 * ryzyko dnia = 1 − S(dzień) / S(dzień − 1), gdzie S(t) = 0,5^((t / mediana)^kształt).
 * Pułapka 1: mieszanka „turystów” (wykładniczy, średnio 4 dni) i „stałych” (średnio 60 dni).
 */
import type { Env } from '../../engine/types';
import { median as medianOf } from '../../stats/describe';
import { weibullDist } from '../../stats/dist';

// ───────────────────────────── stałe ─────────────────────────────

export const N0 = 1000;
export const COLS = 40;
export const ROWS = 25;
/** Z pytania: mediana 10 dni; kształt 0,5 = ryzyko maleje; kształt 1 = stałe (krok 1). */
export const MEDIAN0 = 10;
export const SHAPE0 = 0.5;
export const SHAPE_EXP = 1;
/** Oś krzywej przetrwania 0–90 dni, słupki ryzyka dnia 1–60, tablica trwania do dnia 100. */
export const DAYS = 90;
export const HAZ_DAYS = 60;
export const LIFE_DAYS = 100;
/** Dzień kampanii, wiek „starego” użytkownika i okno pytania warunkowego. */
export const DAY_Q = 30;
export const DAY_OLD = 40;
export const NEXT = 10;
/** Słupek ryzyka dnia z danych tylko wtedy, gdy na początku dnia było co najmniej tyle osób. */
export const MIN_RISK = 10;
export const SHAPE_SLIDER = { min: 0.3, max: 4, step: 0.05 };
export const MEDIAN_SLIDER = { min: 1, max: 60, step: 1 };
/** Piaskownica: liczba użytkowników 100–10 000 (log), dzień kontrolny, wiek do pytania warunkowego. */
export const SB = { n: { min: 100, max: 10000, def: N0 }, day: { min: 1, max: DAYS, step: 1, def: DAY_Q }, age: { min: 0, max: DAYS, step: 1, def: DAY_OLD } };
/** Pułapka 1: turyści (średnio 4 dni), stali (średnio 60 dni), pokazywane dni ryzyka grupy. */
export const MIX = { tourist: 4, regular: 60, days: [1, 6, 11, 31] as const, dayDef: 10, dayMax: HAZ_DAYS };
/** Pułapka 2 i piaskownica: okno obserwacji 30 dni. */
export const WIN = 30;
/** Gogle VR: mediana 400 godzin pracy, kształt 2 (zużycie); zadanie 1 pyta o 800 godzin. */
export const GOGLE = { median: 400, shape: 2, ask: 800, next: 100 };
/** Zadanie 2: dwa punkty krzywej strefy samouczka. */
export const Z2 = { t1: 14, s1: 0.5, t2: 56, s2: 0.161 };
/** Zadanie 3: 800 graczy samouczka, kształt 0,7, mediana 14 dni, punkty 50% i 16%; startowe ustawienia suwaków. */
export const Z3 = { n: 800, shape: 0.7, median: 14, s2: 0.16, tolShape: 0.05, tolMedian: 1, startShape: 1, startMedian: 8 };

/**
 * Ziarno domyślne, dobrane skryptem (test lekcji, „przebieg domyślny”): w danych kroków pierwszego dnia odchodzi ok. 196 osób,
 * po 30 dniach zostaje 299, po 40 dniach 245 (szansa warunkowa 15,1%), kształt z dwóch punktów 0,50, średnia ok. 41,8 dnia.
 */
export const DEFAULT_SEED = 14;

/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_TRAP1 = 200;
export const STREAM_TRAP2 = 210;
export const STREAM_SB = 300;
export const STREAM_Z3 = 500;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'ryzyko', 'rodzina', 'odpowiedz', 'wiek', 'ksztalt'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

export const LN2 = Math.LN2;
/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}
/** Skala λ rozkładu Weibulla z mediany: mediana = λ (ln 2)^(1 / kształt). */
export const scaleOf = (shape: number, median: number): number => median / Math.pow(LN2, 1 / shape);
/** Odsetek pozostałych po t: 0,5^((t / mediana)^kształt). */
export const surv = (t: number, shape: number, median: number): number => (t <= 0 ? 1 : Math.exp(-LN2 * Math.pow(t / median, shape)));
/** Szansa odejścia w (od, od + span] pod warunkiem, że ktoś jest w chwili `od`: 1 − S(od + span) / S(od). */
export const chance = (from: number, span: number, shape: number, median: number): number =>
  -Math.expm1(-LN2 * (Math.pow((from + span) / median, shape) - Math.pow(from / median, shape)));
/** Ryzyko dnia d (przedział (d − 1, d]). */
export const hazard = (d: number, shape: number, median: number): number => chance(d - 1, 1, shape, median);
export const trendOf = (shape: number): 'maleje' | 'stałe' | 'rośnie' => (Math.abs(shape - 1) < 1e-9 ? 'stałe' : shape < 1 ? 'maleje' : 'rośnie');
/** Średni czas do odejścia = skala × Γ(1 + 1 / kształt). */
export const meanDays = (shape: number, median: number): number => weibullDist(shape, scaleOf(shape, median)).mean;
/** Kształt z dwóch punktów krzywej: ln(ln(1 / S₂) / ln(1 / S₁)) / ln(t₂ / t₁); null, gdy punkty nie wyznaczają kształtu. */
export function shapeFrom(t1: number, s1: number, t2: number, s2: number): number | null {
  if (!(t1 > 0 && t2 > t1 && s1 > 0 && s1 < 1 && s2 > 0 && s2 < 1)) return null;
  const a = Math.log(1 / s1);
  const b = Math.log(1 / s2);
  return b > a ? Math.log(b / a) / Math.log(t2 / t1) : null;
}

/** Mieszanka: odsetek pozostałych i ryzyko dnia całej grupy (połowa turystów, połowa stałych). */
export const mixSurv = (t: number): number => (t <= 0 ? 1 : 0.5 * Math.exp(-t / MIX.tourist) + 0.5 * Math.exp(-t / MIX.regular));
export const mixHazard = (d: number): number => 1 - mixSurv(d) / mixSurv(d - 1);
/** Ryzyko dnia wykładniczego o średniej m dni: 1 − e^(−1 / m). */
export const expHazard = (mean: number): number => -Math.expm1(-1 / mean);
export function mixQuantile(q: number): number {
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (mixSurv(mid) > 1 - q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Pułapka 2 z rachunku: mediana i średnia czasu wśród tych, którzy odeszli w oknie (T ≤ okno), przy zadanych kształcie i medianie. */
export function departedTruth(win: number, shape: number, median: number): { share: number; median: number; mean: number } {
  const share = 1 - surv(win, shape, median);
  let lo = 0;
  let hi = win;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if ((1 - surv(mid, shape, median)) / share < 0.5) lo = mid;
    else hi = mid;
  }
  // E[T | T ≤ w] = (całka z S od 0 do w − w × S(w)) / (1 − S(w)); podstawienie t = w × u², żeby całka była gładka
  const n = 2000;
  const f = (u: number): number => surv(win * u * u, shape, median) * 2 * win * u;
  let s = f(0) + f(1);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(i / n);
  const integral = s / (3 * n);
  return { share, median: (lo + hi) / 2, mean: (integral - win * surv(win, shape, median)) / share };
}

/** Liczby z rachunków na ekranie (zaokrąglone tak, jak je pokazujemy). */
export const KEEP1 = round(Math.pow(0.5, 1 / MEDIAN0), 3);
export const H_CONST = round(1 - KEEP1, 3);
export const KEEP_Q = round(Math.pow(KEEP1, DAY_Q), 3);
export const E_Q = Math.pow(DAY_Q / MEDIAN0, SHAPE0);
export const P_Q = surv(DAY_Q, SHAPE0, MEDIAN0);
export const P_Q_EXP = surv(DAY_Q, SHAPE_EXP, MEDIAN0);
export const N_Q = Math.round(N0 * round(P_Q, 3));
export const N_Q_EXP = Math.round(N0 * P_Q_EXP);
export const P_END = surv(DAYS, SHAPE0, MEDIAN0);
export const P_OLD = surv(DAY_OLD, SHAPE0, MEDIAN0);
export const P_OLD_NEXT = surv(DAY_OLD + NEXT, SHAPE0, MEDIAN0);
export const C_OLD = 1 - round(P_OLD_NEXT, 4) / P_OLD;
export const C_NEW = chance(0, NEXT, SHAPE0, MEDIAN0);
export const MEAN_MULT = round(meanDays(SHAPE0, MEDIAN0) / MEDIAN0, 2);
export const MEAN_SHOWN = round(MEDIAN0 * MEAN_MULT, 1);
export const H1 = hazard(1, SHAPE0, MEDIAN0);
export const H10 = hazard(10, SHAPE0, MEDIAN0);
export const MIX_MEDIAN = mixQuantile(0.5);
export const DEP = departedTruth(WIN, SHAPE0, MEDIAN0);
export const H_TOURIST = expHazard(MIX.tourist);
export const H_REGULAR = expHazard(MIX.regular);
/** Szansa odejścia gogli: po 400 h w następnych 100 h i nowych w pierwszych 100 h. */
export const G_OLD = chance(GOGLE.median, GOGLE.next, GOGLE.shape, GOGLE.median);
export const G_NEW = chance(0, GOGLE.next, GOGLE.shape, GOGLE.median);

// ───────────────────────────── losowanie ─────────────────────────────

/** n liczb v z (0, 1] (potomek strumienia). */
export function drawPool(env: Env, n: number, stream: number): Float64Array {
  const r = env.rng(stream).fork();
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = 1 - r.float();
  return out;
}

const memo = new WeakMap<Float64Array, Map<string, Float64Array>>();
function cached(pool: Float64Array, key: string, make: () => Float64Array): Float64Array {
  let m = memo.get(pool);
  if (!m) memo.set(pool, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  if (m.size > 200) m.clear();
  const out = make();
  m.set(key, out);
  return out;
}

/** Czasy odejścia (dni, z ułamkiem) pierwszych n osób z puli, dla kształtu i mediany. Zapamiętane. */
export function timesOf(pool: Float64Array, shape: number, median: number, n: number = pool.length): Float64Array {
  return cached(pool, `w${shape}|${median}|${n}`, () => {
    const scale = scaleOf(shape, median);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = scale * Math.pow(-Math.log(pool[i]), 1 / shape);
    return out;
  });
}

/** Mieszanka: osoba o parzystym numerze jest turystą (wykładniczy, średnio 4 dni), nieparzystym — stałym (średnio 60 dni). */
export const isTourist = (i: number): boolean => i % 2 === 0;
export function mixTimesOf(pool: Float64Array, n: number = pool.length): Float64Array {
  return cached(pool, `m${n}`, () => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = -Math.log(pool[i]) * (isTourist(i) ? MIX.tourist : MIX.regular);
    return out;
  });
}

/** Dzień odejścia: czas zaokrąglony w górę, co najmniej 1. */
export const dayOf = (t: number): number => Math.max(1, Math.ceil(t));

// ───────────────────────────── z danych ─────────────────────────────

/** Tablica trwania: indeks = dzień 0…LIFE_DAYS; left[d] = odeszli w dniu d, remain[d] = zostało po dniu d. */
export interface Life {
  n: number;
  left: Int32Array;
  remain: Int32Array;
}

const lifeCache = new WeakMap<ArrayLike<number>, Life>();
export function lifeOf(times: ArrayLike<number>): Life {
  const hit = lifeCache.get(times);
  if (hit) return hit;
  const n = times.length;
  const left = new Int32Array(LIFE_DAYS + 1);
  for (let i = 0; i < n; i++) {
    const d = dayOf(times[i]);
    if (d <= LIFE_DAYS) left[d]++;
  }
  const remain = new Int32Array(LIFE_DAYS + 1);
  remain[0] = n;
  for (let d = 1; d <= LIFE_DAYS; d++) remain[d] = remain[d - 1] - left[d];
  const life = { n, left, remain };
  lifeCache.set(times, life);
  return life;
}

/** Odsetek pozostałych po d dniach z danych (d całkowite, 0…LIFE_DAYS). */
export const survData = (life: Life, d: number): number => (life.n > 0 ? life.remain[Math.min(LIFE_DAYS, Math.max(0, d))] / life.n : 0);
/** Ryzyko dnia z danych: odeszli w dniu d / obecni na początku dnia; null, gdy nikogo nie było. */
export const hazData = (life: Life, d: number): number | null => (life.remain[d - 1] > 0 ? life.left[d] / life.remain[d - 1] : null);

/** Chwila (dni), w której krzywa schodkowa z danych przecina poziom q (interpolacja liniowa w dniu); null, gdy nie przecina do `limit`. */
export function crossing(life: Life, q: number, limit: number = LIFE_DAYS): number | null {
  for (let d = 1; d <= Math.min(limit, LIFE_DAYS); d++) {
    const s1 = survData(life, d);
    if (s1 <= q) {
      const s0 = survData(life, d - 1);
      return s0 > s1 ? d - 1 + (s0 - q) / (s0 - s1) : d;
    }
  }
  return null;
}

/** Liczba osób, mediana i średnia czasu wśród tych, którzy odeszli w oknie (T ≤ okno). */
export function departedStats(times: ArrayLike<number>, win: number): { n: number; median: number; mean: number } {
  const xs: number[] = [];
  for (let i = 0; i < times.length; i++) if (times[i] <= win) xs.push(times[i]);
  let sum = 0;
  for (const x of xs) sum += x;
  return { n: xs.length, median: xs.length ? medianOf(xs) : 0, mean: xs.length ? sum / xs.length : 0 };
}

export function meanOfTimes(times: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < times.length; i++) sum += times[i];
  return times.length ? sum / times.length : 0;
}

/** Zadanie 3: mediana i kształt z danych (punkty 50% i 16% z krzywej schodkowej). */
export function z3Truth(times: ArrayLike<number>): { median: number; t2: number; shape: number } | null {
  const life = lifeOf(times);
  const m = crossing(life, 0.5);
  const t2 = crossing(life, Z3.s2);
  if (m === null || t2 === null) return null;
  const shape = shapeFrom(m, 0.5, t2, Z3.s2);
  return shape === null ? null : { median: m, t2, shape };
}
