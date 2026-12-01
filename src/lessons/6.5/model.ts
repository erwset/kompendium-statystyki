/**
 * Lekcja 6.5 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Populacja jak w lekcjach 6.1 i 6.2: 2 000 sesji Areny z jednego tygodnia, sprzęt w trybie dokładnych udziałów
 * (500 / 900 / 600), czas klatki sesji = czas strefy dla klasy (zoneFrameMs) + szum sesji z dzwonu (2 ms),
 * zaokrąglony do 0,1 ms (ten sam strumień env.rng(0) co w 6.1 — te same sesje przy tym samym ziarnie).
 * Druga populacja (piaskownica): długość sesji w minutach (logarytmiczno-normalna, długi ogon).
 * „Prawda” lekcji to średnia wygenerowanej populacji, pokazywana i porównywana z dwoma miejscami po przecinku.
 *
 * Tydzień = próba n sesji bez zwracania. Z każdej próby trzymamy tylko średnią i odchylenie w próbie (n − 1);
 * przedział liczymy dopiero przy rysowaniu, z poziomu ufności — ten sam zestaw tygodni przy każdym poziomie.
 * Przedział liczony „jak na ekranie”: średnia i odchylenie z dwoma miejscami, pierwiastek z liczebności z dwoma,
 * błąd standardowy z trzema, mnożnik z dwoma, połowa szerokości i końce z dwoma. Pokazane liczby dają więc
 * pokazane końce co do cyfry, a trafienie („obejmuje prawdę”) liczymy na tych samych liczbach.
 */
import type { Env } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { sampleIndices } from '../../stats/generators';
import { normalCdf } from '../../stats/prob';
import { Rng, streamSeed } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, HARDWARE_SHARES, drawCategories, drawSessionDurations, sessionFramesTruth, zoneFrameMs, type HardwareIndex } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Liczba sesji Areny w tygodniu (populacja). */
export const POP_N = 2000;
/** Czas klatki klasy sprzętu w Arenie: słaby, średni, mocny (ms). */
export const CLASS_MS: readonly number[] = [0, 1, 2].map((k) => zoneFrameMs('arena', k as HardwareIndex));
/** Szum sesji wokół czasu klasy (ms). */
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;
/** Prawda bez losowania (rachunek z udziałów): średnia 20,05 ms, odchylenie 3,88 ms. */
export const THEORY = sessionFramesTruth({ zone: 'arena', hardwareShares: HARDWARE_SHARES, sdMs: SESSION_SD });
/** Odchylenie sesji z rachunku, dwa miejsca (3,88 ms) — kotwica rachunku w zadaniu 3. */
export const THEORY_SD = Math.round(THEORY.sd * 100) / 100;

export type PopKind = 'arena' | 'dlugosc';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

export const STREAM_POP = 0;
export const STREAM_DUR = 2;
/** Strumienie tygodni: streamSeed(ziarno, STREAM_WEEKS + kod) — osobny, niezależny świat dla każdej liczebności. */
export const STREAM_WEEKS = 100;
export const STREAM_PAIRS = 7;

/** Liczebność próby z raportu. */
export const N_REPORT = 50;
/** Liczba tygodni (przedziałów) w krokach. */
export const COUNT = 100;
/** Krok 4: tyle pierwszych przedziałów spada powoli. */
export const SLOW = 10;
/** Poziom ufności z raportu (%). */
export const LEVEL = 95;
/** Poziomy ufności na suwakach (%). */
export const LEVELS: readonly number[] = [80, 90, 95, 99];
/** Liczebności na suwaku w kroku 7. */
export const STEP_N_VALUES: readonly number[] = [25, 50, 100, 200];
/** Liczebności w piaskownicy (skala logarytmiczna). */
export const SB_N_VALUES: readonly number[] = [10, 20, 30, 50, 100, 200, 400];
/** Liczba przedziałów w piaskownicy. */
export const SB_COUNTS: readonly number[] = [20, 100, 1000];
/** Pułapka 1: tyle tygodni do odsłonięcia. */
export const TRAP1_COUNT = 20;
/** Pułapka 3: liczba par tygodni. */
export const PAIRS = 1000;
/** Pułapka 3: tyle pierwszych par rysujemy. */
export const PAIRS_SHOWN = 40;
/** Osie: szeroka (kropki sesji, krok 1) i wąska (przedziały) — ms; oś długości sesji w piaskownicy — min. */
export const AXIS_WIDE: [number, number] = [10, 32];
export const AXIS_NARROW: [number, number] = [16, 24];
export const AXIS_DUR: [number, number] = [0, 40];
/** Typowy zakres trafień na 100 przedziałów („zwykle od 90 do 99”). */
export const TYPICAL_HITS: [number, number] = [90, 99];

/**
 * Pokrycie metody 95% przy 25 / 50 / 100 sesjach — symulacja offline 20 000 prób na populacji Areny
 * (specyfikacja; przeliczone w Pythonie: 94,2 / 94,6 / 94,7%). Liczba do zdań „zwykle ok. 95 na 100”.
 */
export const COVERAGE_95: Readonly<Record<number, number>> = { 25: 0.939, 50: 0.946, 100: 0.952, 200: 0.95 };
/** Piaskownica: pokrycie przy 30 sesjach z populacji długości sesji (symulacja offline, lekcja 6.3). */
export const COVERAGE_DUR_30 = 0.9;
/** Liczebność, przy której podajemy to pokrycie. */
export const DUR_N = 30;

/** Raport z pytania lekcji w zadaniu „znajdź błąd” (treść zadania jest stała). */
export const REPORT = { mean: 19.9, lo: 18.8, hi: 21.0, n: 50, outside: 21.5 };
/** Zadanie 2: poziom ufności i liczba przedziałów; werdykt „trafione” i „blisko”. */
export const T2 = { level: 80, count: 100, hit: [13, 27] as [number, number], near: [8, 35] as [number, number] };
/** Zadanie 3: liczebności na suwaku i próg średniej połowy szerokości (ms). */
export const T3_N_VALUES: readonly number[] = [25, 50, 100, 150, 200, 250, 300, 400];
export const T3_TARGET = 0.5;
/** Zadanie 4: próba z treści. */
export const T4 = { n: 64, mean: 20.4, sd: 4.0 };

/** Kolejność kroków. Teksty odwołują się do numerów przez stepNo. */
export const STEP_ORDER = ['przedzial', 'dlaczego', 'plan', 'sto', 'jeden', 'poziom', 'liczebnosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/6.5.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_5 = 517;

// ───────────────────────────── zaokrąglenia „jak na ekranie” ─────────────────────────────

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const r2 = (x: number): number => roundTo(x, 2);

/** Mnożnik przedziału dla poziomu (w %): kwantyl dzwonu zostawiający po (100 − poziom) / 2 % w każdym ogonie, dwa miejsca. */
export const zOf = (level: number): number => r2(normalQuantile(1 - (1 - level / 100) / 2));

// ───────────────────────────── populacje ─────────────────────────────

export interface Population {
  kind: PopKind;
  values: Float64Array;
  /** Prawda: średnia populacji z dwoma miejscami (tak pokazywana i tak porównywana). */
  truth: number;
  /** Odchylenie populacji (przez liczbę sesji). */
  sd: number;
}

const popCache = new Map<string, Population>();

export function population(env: Env, kind: PopKind = 'arena'): Population {
  const key = `${env.seed}|${kind}`;
  const hit = popCache.get(key);
  if (hit) return hit;
  let values: Float64Array;
  if (kind === 'dlugosc') {
    values = Float64Array.from(drawSessionDurations(POP_N, env.rng(STREAM_DUR)), (v) => roundTo(v, 1));
  } else {
    const rng = env.rng(STREAM_POP);
    const hw = drawCategories('exact', POP_N, HARDWARE_SHARES, rng);
    values = new Float64Array(POP_N);
    for (let i = 0; i < POP_N; i++) values[i] = roundTo(CLASS_MS[hw[i]] + rng.normal(0, SESSION_SD), 1);
  }
  const pop: Population = { kind, values, truth: r2(mean(values)), sd: sd(values, 0) };
  if (popCache.size > 8) popCache.delete(popCache.keys().next().value as string);
  popCache.set(key, pop);
  return pop;
}

// ───────────────────────────── tygodnie ─────────────────────────────

export interface Weeks {
  kind: PopKind;
  n: number;
  /** Średnia i odchylenie w próbie (n − 1) każdego tygodnia. */
  means: Float64Array;
  sds: Float64Array;
  /** Czasy pierwszego tygodnia (kropki w krokach 1–2). */
  first: Float64Array;
}

const weekCache = new Map<string, Weeks>();

/** Kod świata: populacja, liczebność, numer paczki „100 nowych tygodni”. */
const worldCode = (kind: PopKind, n: number, batch: number): number => (kind === 'arena' ? 0 : 500_000) + n * 1000 + batch;

/**
 * `count` tygodni po n sesji bez zwracania. Każda (populacja, liczebność, paczka) ma własny niezależny generator;
 * tygodnie losujemy po kolei, więc pierwsze nie zależą od `count`.
 */
export function drawWeeks(env: Env, kind: PopKind, n: number, count: number = COUNT, batch = 0): Weeks {
  const key = `${env.seed}|${kind}|${n}|${batch}`;
  const hit = weekCache.get(key);
  if (hit && hit.means.length >= count) return hit.means.length === count ? hit : slice(hit, count);
  const pop = population(env, kind);
  const code = worldCode(kind, n, batch);
  const rng = new Rng(streamSeed(env.seed, STREAM_WEEKS + code), STREAM_WEEKS);
  const means = new Float64Array(count);
  const sds = new Float64Array(count);
  const first = new Float64Array(n);
  const buf = new Float64Array(n);
  for (let w = 0; w < count; w++) {
    const pick = sampleIndices(POP_N, n, rng);
    for (let i = 0; i < n; i++) buf[i] = pop.values[pick[i]];
    if (w === 0) first.set(buf);
    means[w] = mean(buf);
    sds[w] = sd(buf, 1);
  }
  const out: Weeks = { kind, n, means, sds, first };
  if (weekCache.size > 40) weekCache.delete(weekCache.keys().next().value as string);
  weekCache.set(key, out);
  return out;
}

function slice(w: Weeks, count: number): Weeks {
  return { ...w, means: w.means.subarray(0, count), sds: w.sds.subarray(0, count) };
}

// ───────────────────────────── przedział ─────────────────────────────

export interface Interval {
  /** Średnia, odchylenie w próbie, pierwiastek z liczebności — zaokrąglone jak na ekranie. */
  m: number;
  s: number;
  root: number;
  /** Błąd standardowy = s / root (trzy miejsca). */
  se: number;
  z: number;
  /** Połowa szerokości = z × se (dwa miejsca) i końce. */
  half: number;
  lo: number;
  hi: number;
}

/** Przedział tygodnia k: średnia ± mnożnik × błąd standardowy, na liczbach z ekranu. */
export function intervalOf(w: Weeks, k: number, z: number): Interval {
  const m = r2(w.means[k]);
  const s = r2(w.sds[k]);
  const root = r2(Math.sqrt(w.n));
  const se = roundTo(s / root, 3);
  const half = r2(z * se);
  return { m, s, root, se, z, half, lo: r2(m - half), hi: r2(m + half) };
}

/** Czy przedział obejmuje prawdę (końce włącznie). */
export const covers = (iv: Interval, truth: number): boolean => iv.lo <= truth + 1e-9 && truth <= iv.hi + 1e-9;

export interface Summary {
  count: number;
  hits: number;
  /** Suma połówek szerokości w setnych częściach jednostki (liczba całkowita — dokładnie). */
  halfSum100: number;
  /** Średnia połowa szerokości. */
  avgHalf: number;
  /** Numery (od 0) przedziałów chybiających. */
  misses: number[];
}

const sumCache = new WeakMap<Float64Array, Map<string, Summary>>();

/** Trafienia i średnia połowa szerokości pierwszych `count` przedziałów. */
export function summarize(w: Weeks, count: number, z: number, truth: number): Summary {
  const key = `${count}|${z}|${truth}`;
  let m = sumCache.get(w.means);
  const hit = m?.get(key);
  if (hit) return hit;
  let hits = 0;
  let halfSum100 = 0;
  const misses: number[] = [];
  for (let k = 0; k < count; k++) {
    const iv = intervalOf(w, k, z);
    if (covers(iv, truth)) hits++;
    else misses.push(k);
    halfSum100 += Math.round(iv.half * 100);
  }
  const out = { count, hits, halfSum100, avgHalf: halfSum100 / 100 / count, misses };
  if (!m) sumCache.set(w.means, (m = new Map()));
  m.set(key, out);
  return out;
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Średnia połowa szerokości z rachunku: mnożnik × odchylenie / pierwiastek z liczebności. */
export const halfTheory = (z: number, sdPop: number, n: number): number => (z * sdPop) / Math.sqrt(n);

/** Najmniejsza liczebność, przy której połowa szerokości z rachunku nie przekracza celu: (mnożnik × odchylenie / cel)². */
export const neededN = (z: number, sdPop: number, target: number): number => ((z * sdPop) / target) ** 2;

/**
 * Pułapka 2: jaka część sesji populacji Areny (trzy dzwony klas sprzętu) leży w odległości najwyżej h od średniej.
 * Rachunek z rozkładu generatora: suma po klasach udział × szansa dzwonu klasy w [średnia − h, średnia + h].
 */
export function sessionShareWithin(h: number): number {
  let out = 0;
  HARDWARE_SHARES.forEach((w, k) => {
    out += w * (normalCdf(THEORY.mean + h, CLASS_MS[k], SESSION_SD) - normalCdf(THEORY.mean - h, CLASS_MS[k], SESSION_SD));
  });
  return out;
}

/**
 * Pułapka 3: szansa, że średnia następnego, niezależnego tygodnia wpadnie w przedział z tego tygodnia.
 * Różnica dwóch średnich ma odchylenie pierwiastek z 2 razy większe, więc szansa = 2 × Φ(mnożnik / √2) − 1.
 */
export const pairHitTheory = (z: number): number => 2 * normalCdf(z / Math.SQRT2) - 1;

/** Pole „ile sesji populacji leży w przedziale” — zliczenie. */
export function countWithin(values: ArrayLike<number>, lo: number, hi: number): number {
  let c = 0;
  for (let i = 0; i < values.length; i++) if (values[i] >= lo && values[i] <= hi) c++;
  return c;
}

// ───────────────────────────── pary tygodni (pułapka 3) ─────────────────────────────

export interface Pairs {
  /** Pierwszy tydzień: średnia i odchylenie; drugi tydzień: średnia. */
  m1: Float64Array;
  s1: Float64Array;
  m2: Float64Array;
}

const pairCache = new Map<number, Pairs>();

export function drawPairs(env: Env, count: number = PAIRS): Pairs {
  const hit = pairCache.get(env.seed);
  if (hit) return hit;
  const pop = population(env, 'arena');
  const rng = new Rng(streamSeed(env.seed, STREAM_PAIRS), STREAM_PAIRS);
  const m1 = new Float64Array(count);
  const s1 = new Float64Array(count);
  const m2 = new Float64Array(count);
  const buf = new Float64Array(N_REPORT);
  for (let k = 0; k < count; k++) {
    for (let rep = 0; rep < 2; rep++) {
      const pick = sampleIndices(POP_N, N_REPORT, rng);
      for (let i = 0; i < N_REPORT; i++) buf[i] = pop.values[pick[i]];
      if (rep === 0) {
        m1[k] = mean(buf);
        s1[k] = sd(buf, 1);
      } else m2[k] = mean(buf);
    }
  }
  const out = { m1, s1, m2 };
  if (pairCache.size > 4) pairCache.delete(pairCache.keys().next().value as number);
  pairCache.set(env.seed, out);
  return out;
}

/** Czy druga średnia pary k wpada w przedział 95% z pierwszego tygodnia (na liczbach z ekranu). */
export function pairHit(p: Pairs, k: number, z: number): { iv: Interval; m2: number; hit: boolean } {
  const iv = intervalOf({ kind: 'arena', n: N_REPORT, means: p.m1, sds: p.s1, first: new Float64Array(0) }, k, z);
  const m2 = r2(p.m2[k]);
  return { iv, m2, hit: iv.lo <= m2 && m2 <= iv.hi };
}
