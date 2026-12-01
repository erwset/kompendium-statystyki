/**
 * Lekcja 5.11 — model: przycięcia w tabeli próbkowanej przez 28 dni (48 000 dziennie, bez trendu), zmiana częstości
 * zapisu w dniu 14 o godzinie 14:00, limit zapisu na godzinę i decyzja na końcu sesji. Bez tekstów.
 *
 * Zapisane przycięcia w jednej godzinie to w przybliżeniu rozkład dwumianowy (ruch godziny, szansa). Liczymy je wzorem
 * „średnia + liczba z rozkładu normalnego × typowy rozrzut”, a liczbę z rozkładu normalnego losujemy na stałe dla
 * każdej godziny z 28 dni (i dla sesji): ruszanie suwakami w piaskownicy zmienia wartości, ale nie przestawia szumu.
 * Odtworzona liczba = suma po godzinach (zapisane / szansa godziny), czyli suma wag z rekordów (szansa zapisana
 * przy każdym rekordzie jest wspólna dla rekordów jednej godziny).
 */
import type { Rng } from '../../stats/rng';

export const DAYS = 28;
export const HOURS = 24;
/** Przycięć dziennie w całej Stacji (prawda); w krokach 1–2 i 5–6 równo rozłożone na godziny. */
export const DAILY = 48_000;
export const RATE_BEFORE = 0.1;
export const RATE_AFTER = 0.02;
export const CHANGE_DAY = 14;
export const CHANGE_HOUR = 14;
/** Krok 3: najwięcej zapisanych przycięć na godzinę. */
export const HOURLY_LIMIT = 2_000;
/** Przycięcia przyszłe w kolejnych godzinach doby (rytm dobowy; suma = DAILY). Krok 3 i piaskownica z limitem. */
export const RHYTHM: readonly number[] = [
  1200, 800, 600, 500, 400, 500, 600, 900, 1300, 1600, 1900, 1900, 2000, 1900, 2000, 2100, 2300, 2700, 3400, 4500, 6000, 4300, 2700, 1900,
];
export const PEAK_HOUR = 20;
export const NIGHT_HOUR = 4;
/** Krok 4: sesje dnia Stacji i szansa zachowania sesji bez awarii. */
export const SESSIONS = 10_000;
export const CRASHES = 1_515;
export const OTHERS = SESSIONS - CRASHES;
export const KEEP_OTHERS = 0.05;
export const STREAM_SERIES = 1;
export const STREAM_SESSIONS = 2;
export const DEFAULT_SEED_511 = 51;
/** Odsetek awarii pokazujemy z dwoma miejscami po przecinku w całej lekcji. */
export const PCT_DIGITS = 2;

export const STEP_ORDER = ['wykres', 'wagi', 'limit', 'slad', 'zapis', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const WORDS = ['zero', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć', 'sześć', 'siedem', 'osiem', 'dziewięć', 'dziesięć'];
/** Liczba całkowita 0–10 słowem (do tytułu: „pięć razy”). */
export const wordOf = (n: number): string => WORDS[Math.round(n)] ?? String(Math.round(n));
export const hourText = (h: number): string => `${h}:00`;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

// ───────────────────────────── 28 dni ─────────────────────────────

export interface Cfg {
  /** Szansa zapisu przed zmianą i po niej (ułamki). */
  before: number;
  after: number;
  /** Dzień (1–28) i godzina (0–23) zmiany częstości. */
  day: number;
  hour: number;
  /** Prawdziwa zmiana liczby przycięć od chwili zmiany częstości (ułamek, np. −0,2). */
  shift: number;
  /** Limit zapisu na godzinę; 0 = bez limitu (wtedy ruch jest równy w każdej godzinie, z limitem ma rytm dobowy). */
  limit: number;
}

export const DEFAULT_CFG: Cfg = { before: RATE_BEFORE, after: RATE_AFTER, day: CHANGE_DAY, hour: CHANGE_HOUR, shift: 0, limit: 0 };

/** Numer godziny od początku okresu (godzina 0 dnia 1 = 0). */
export const changeIndex = (c: Cfg): number => (c.day - 1) * HOURS + c.hour;

/** Ile przycięć naprawdę przyszło w godzinie t (prawda; liczba całkowita). */
export function hourTraffic(c: Cfg, t: number): number {
  const base = c.limit > 0 ? RHYTHM[t % HOURS] : DAILY / HOURS;
  return Math.round(base * (t >= changeIndex(c) ? 1 + c.shift : 1));
}

/** Szansa zapisu w godzinie t: ustawiona częstość, a z limitem co najwyżej limit / ruch godziny. */
export function hourChance(c: Cfg, t: number, traffic: number = hourTraffic(c, t)): number {
  const rate = t >= changeIndex(c) ? c.after : c.before;
  return c.limit > 0 ? Math.min(rate, c.limit / traffic) : rate;
}

/** Stałe liczby z rozkładu normalnego dla każdej godziny okresu (kolejność niezależna od ustawień). */
export function drawNoise(rng: Rng): number[] {
  return Array.from({ length: DAYS * HOURS }, () => rng.normal(0, 1));
}

export interface Series {
  /** Zapisane w tabeli (wiersze) w kolejnych dniach 1–28. */
  saved: number[];
  /** Odtworzone z wag zapisanych przy rekordach. */
  restored: number[];
  /** Prawda: ile przycięć naprawdę przyszło. */
  truth: number[];
  /** Dzień zmiany: zapisane przed chwilą zmiany i po niej. */
  splitBefore: number;
  splitAfter: number;
}

export function buildSeries(noise: readonly number[], c: Cfg): Series {
  const saved: number[] = [];
  const restored: number[] = [];
  const truth: number[] = [];
  let splitBefore = 0;
  let splitAfter = 0;
  const cut = changeIndex(c);
  for (let d = 1; d <= DAYS; d++) {
    let s = 0;
    let r = 0;
    let tr = 0;
    for (let h = 0; h < HOURS; h++) {
      const t = (d - 1) * HOURS + h;
      const traffic = hourTraffic(c, t);
      const p = hourChance(c, t, traffic);
      const k = clamp(Math.round(traffic * p + noise[t] * Math.sqrt(traffic * p * (1 - p))), 0, traffic);
      s += k;
      r += k / p;
      tr += traffic;
      if (d === c.day) {
        if (t >= cut) splitAfter += k;
        else splitBefore += k;
      }
    }
    saved.push(s);
    restored.push(Math.round(r * 1e6) / 1e6);
    truth.push(tr);
  }
  return { saved, restored, truth, splitBefore, splitAfter };
}

/** Odtworzenie „z dokumentacji”: cały dzień mnożony przez 1 / szansę, jaka obowiązuje w tym dniu według ustawień. */
export function docRestored(saved: readonly number[], c: Cfg): number[] {
  return saved.map((s, i) => s / (i + 1 >= c.day ? c.after : c.before));
}

/** Średnia z dni from…to (numery dni od 1, oba końce włącznie); NaN dla pustego zakresu. */
export function spanMean(xs: readonly number[], from: number, to: number): number {
  let total = 0;
  let n = 0;
  for (let d = Math.max(1, from); d <= Math.min(DAYS, to); d++) {
    total += xs[d - 1];
    n++;
  }
  return n > 0 ? total / n : NaN;
}

/** Teoria dla jednego dnia: oczekiwane zapisane i typowy rozrzut (zapisanych oraz odtworzonej liczby). */
export function daySpread(c: Cfg, day: number): { expected: number; saved: number; restored: number } {
  let expected = 0;
  let varSaved = 0;
  let varRestored = 0;
  for (let h = 0; h < HOURS; h++) {
    const t = (day - 1) * HOURS + h;
    const traffic = hourTraffic(c, t);
    const p = hourChance(c, t, traffic);
    expected += traffic * p;
    varSaved += traffic * p * (1 - p);
    varRestored += (traffic * (1 - p)) / p;
  }
  return { expected, saved: Math.sqrt(varSaved), restored: Math.sqrt(varRestored) };
}

/** Typowy rozrzut liczby zapisanych w ciągu doby przy stałej szansie p (równy ruch): pierwiastek z (ruch × p × (1 − p)). */
export const spreadSaved = (n: number, p: number): number => Math.sqrt(n * p * (1 - p));

/** Oczekiwane zapisane w dniu zmiany przy równym ruchu: godziny przed zmianą × szansa przed + godziny po × szansa po. */
export const expectedChangeDay = (): { before: number; after: number; total: number } => {
  const before = (DAILY * CHANGE_HOUR) / HOURS * RATE_BEFORE;
  const after = (DAILY * (HOURS - CHANGE_HOUR)) / HOURS * RATE_AFTER;
  return { before, after, total: before + after };
};

// ───────────────────────────── godziny z limitem (krok 3) ─────────────────────────────

export interface Hour {
  hour: number;
  traffic: number;
  saved: number;
  /** Waga = 1 / szansa godziny = ruch / zapisane. */
  weight: number;
  restored: number;
}

export const HOURLY: readonly Hour[] = RHYTHM.map((traffic, hour) => {
  const saved = Math.min(HOURLY_LIMIT, traffic);
  const weight = traffic / saved;
  return { hour, traffic, saved, weight, restored: Math.round(saved * weight * 1e6) / 1e6 };
});

// ───────────────────────────── sesje: decyzja na początku / na końcu (krok 4) ─────────────────────────────

export type Decision = 'start' | 'koniec';

export function drawSessionNoise(rng: Rng): [number, number] {
  return [rng.normal(0, 1), rng.normal(0, 1)];
}

export interface Kept {
  /** Sesje z awarią i bez awarii, które zostały w tabeli. */
  crash: number;
  others: number;
  /** Wagi (1 / szansa zachowania) sesji z awarią i bez awarii. */
  wCrash: number;
  wOthers: number;
}

const keptCount = (n: number, q: number, z: number): number => clamp(Math.round(n * q + z * Math.sqrt(n * q * (1 - q))), 0, n);

/** Decyzja na końcu: wszystkie sesje z awarią i odsetek q pozostałych. Decyzja na początku: odsetek q wszystkich sesji. */
export function keptSessions(z: readonly [number, number], q: number, decision: Decision): Kept {
  return {
    crash: decision === 'koniec' ? CRASHES : keptCount(CRASHES, q, z[1]),
    others: keptCount(OTHERS, q, z[0]),
    wCrash: decision === 'koniec' ? 1 : 1 / q,
    wOthers: 1 / q,
  };
}

export interface Shares {
  /** Odsetek awarii wśród wierszy tabeli. */
  naive: number;
  /** Odsetek awarii z wag. */
  weighted: number;
  /** Prawdziwy odsetek awarii w sesjach. */
  truth: number;
}

export function sessionShares(k: Kept): Shares {
  const estCrash = k.crash * k.wCrash;
  const estOthers = k.others * k.wOthers;
  return { naive: k.crash / (k.crash + k.others), weighted: estCrash / (estCrash + estOthers), truth: CRASHES / SESSIONS };
}
