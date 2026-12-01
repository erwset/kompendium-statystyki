/**
 * Lekcja 1.16 „Opis danych w czasie” — stałe przebiegu i czyste obliczenia.
 *
 * Dane: szereg dzienny z `generateSeries(SERIES_PRESETS.deploy)` (56 dni, rytm tygodniowy, skok w dniu 28),
 * zapisany z dokładnością do 0,01 ms (jak w logu), oraz liczba sesji co godzinę z `generateHourlySessions`.
 * Część przewidywalna (`seriesExpected`) nie zależy od ziarna — z niej liczymy wahanie, które zostaje po
 * wygładzeniu, i długość przejścia przez skok (dokładne przy każdym ziarnie).
 */
import { exponentialSmoothing, median, movingAverage, type WindowAlign } from '../../stats/describe';
import {
  DAILY_PATTERN,
  DEFAULT_HOURLY_SESSIONS,
  DEFAULT_SERIES,
  HOURLY_RHYTHM,
  SERIES_PRESETS,
  WEEKLY_PATTERN,
  generateHourlySessions,
  generateSeries,
  seriesExpected,
  type SeriesConfig,
} from '../../world';
import type { Env } from '../../engine/types';

// ───────────────────────────── strumienie losowości ─────────────────────────────

export const STREAM_DAILY = 1;
export const STREAM_HOURLY = 2;
export const STREAM_TRAP3 = 3;

// ───────────────────────────── szereg dzienny ─────────────────────────────

/** Ustawienia szeregu lekcji: wdrożenie w połowie (preset „deploy”). */
export const SERIES_CFG: SeriesConfig = { ...DEFAULT_SERIES, ...SERIES_PRESETS.deploy };
export const DAYS = SERIES_CFG.points;
export const STEP_AT = SERIES_CFG.stepAt ?? 28;
export const STEP_SIZE = SERIES_CFG.stepSize;
export const LEVEL = SERIES_CFG.level;
export const AMPLITUDE = SERIES_CFG.weeklyAmplitude;
/** Długość rytmu tygodniowego (dni). */
export const WEEK = WEEKLY_PATTERN.length;
export const WEEKS = Math.round(DAYS / WEEK);
/** Nazwa wdrożonej wersji (jak w 7.1). */
export const BUILD = '1.5';
/** Dokładność logu (miejsca po przecinku w ms). */
export const LOG_DIGITS = 2;

export const WEEKDAYS = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
export const WEEKDAYS_SHORT = ['pn', 'wt', 'śr', 'czw', 'pt', 'sob', 'nd'];
export const weekdayOf = (day: number): number => (SERIES_CFG.startWeekday + day) % WEEK;
export const isWeekend = (day: number): boolean => WEEKLY_PATTERN[weekdayOf(day)] > 0;

// ───────────────────────────── okna i współczynniki ─────────────────────────────

/** Okno z kroku 3 (krótsze niż tydzień). */
export const WINDOW_DEMO = 3;
/** Okno = pełny tydzień. */
export const WINDOW_GOOD = WEEK;
/** Szerokie okno: cztery tygodnie. */
export const WINDOW_WIDE = 4 * WEEK;
/** Szerokie okno z pytania „im więcej, tym gładziej”: dwa tygodnie. */
export const WINDOW_TWO = 2 * WEEK;
export const WINDOW_SLIDER = { min: 1, max: WINDOW_WIDE, step: 1 };
export const SANDBOX_WINDOW_MAX = 5 * WEEK;
/** Współczynnik wygładzania wykładniczego z kroku 6 i zadania 2. */
export const ALPHA_DEMO = 0.3;
export const ALPHA_LOW = 0.1;
export const ALPHA_HIGH = 0.5;
export const ALPHA_SLIDER = { min: 0.05, max: 0.9, step: 0.05 };
/** Jaką część skoku ma już pokazać linia wygładzona. */
export const SHARE_90 = 0.9;

/** Przykładowy dzień kroku 3: sobota w trzecim tygodniu (przed wdrożeniem). */
export const EXAMPLE_DAY = 2 * WEEK + ((WEEKDAYS.indexOf('sobota') - SERIES_CFG.startWeekday + WEEK) % WEEK);

/** Wyskok z pułapki 2 i zadania 3. */
export const SPIKE_DAY = 15;
export const SPIKE_SIZE = 4;

// ───────────────────────────── liczba sesji co godzinę ─────────────────────────────

export const HOURS = 24;
export const HOURLY_DAYS = DEFAULT_HOURLY_SESSIONS.days;
export const PEAK_HOUR = 20;
export const LOW_HOUR = 4;

/** Prawda: oczekiwana liczba sesji o godzinie h (dwa pełne tygodnie — rytm tygodnia się znosi). */
export function hourlyTruth(h: number): number {
  const sum = HOURLY_RHYTHM.reduce((a, b) => a + b, 0);
  return (DEFAULT_HOURLY_SESSIONS.sessionsPerDay * HOURLY_RHYTHM[h]) / sum;
}
export const SESSIONS_PER_HOUR = DEFAULT_HOURLY_SESSIONS.sessionsPerDay / HOURS;

// ───────────────────────────── losowanie ─────────────────────────────

export const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Szereg dzienny lekcji (z logu: dwa miejsca po przecinku). */
export function drawDaily(env: Env, cfg: Partial<SeriesConfig> = SERIES_CFG): Float64Array {
  const s = generateSeries(cfg, env.rng(STREAM_DAILY));
  return Float64Array.from(s.value, round2);
}

/** Liczba sesji w każdej godzinie dwóch tygodni. */
export function drawHourly(env: Env): Uint32Array {
  return generateHourlySessions({ days: HOURLY_DAYS }, env.rng(STREAM_HOURLY)).count;
}

/** Część przewidywalna szeregu lekcji (bez losowania). */
export const EXPECTED: Float64Array = seriesExpected(SERIES_CFG);

// ───────────────────────────── wygładzanie ─────────────────────────────

export type Method = 'srednia' | 'wykladnicze';

export const smoothMA = (xs: ArrayLike<number>, k: number, align: WindowAlign = 'trailing'): Float64Array => movingAverage(xs, k, align);
export const smoothEW = (xs: ArrayLike<number>, alpha: number): Float64Array => exponentialSmoothing(xs, alpha);

/** Mediana krocząca z ostatnich k punktów (w src/stats jej nie ma). Przed pełnym oknem: NaN. */
export function rollingMedian(xs: ArrayLike<number>, k: number): Float64Array {
  const out = new Float64Array(xs.length).fill(NaN);
  for (let t = k - 1; t < xs.length; t++) out[t] = median(Array.from({ length: k }, (_, j) => xs[t - k + 1 + j]));
  return out;
}

/** Ile punktów okna leży w przyszłości: okno wyśrodkowane w `movingAverage` (jak pandas center=True). */
export const futurePoints = (k: number, align: WindowAlign): number => (align === 'centered' ? k - 1 - Math.floor(k / 2) : 0);

/**
 * Wahanie, które zostaje po wygładzeniu samego rytmu (bez szumu i skoku): rytm powtórzony wiele razy,
 * wygładzony, a potem największa i najmniejsza wartość w ostatnim pełnym okresie. Wygładzanie wykładnicze
 * po wielu okresach „zapomina” start, więc to wahanie ustalone.
 */
export function rhythmRange(pattern: readonly number[], amplitude: number, smooth: (xs: Float64Array) => Float64Array): { hi: number; lo: number } {
  const P = pattern.length;
  const reps = Math.max(4, Math.ceil(800 / P) + Math.ceil(SANDBOX_WINDOW_MAX / P) + 1);
  const xs = new Float64Array(P * reps);
  for (let i = 0; i < xs.length; i++) xs[i] = amplitude * pattern[i % P];
  const s = smooth(xs);
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = xs.length - P; i < xs.length; i++) {
    hi = Math.max(hi, s[i]);
    lo = Math.min(lo, s[i]);
  }
  return { hi, lo };
}

/** Wahanie z wartości niezaokrąglonych: największa − najmniejsza (zaokrąglamy dopiero wynik, przy wypisywaniu). */
export const shownRange = (r: { hi: number; lo: number }): number => r.hi - r.lo;
/** Miejsca po przecinku skrajnych wartości we wzorze na wahanie (tyle, żeby odejmowanie dało wynik bez zaokrąglania po drodze). */
export const RANGE_PLACES = 4;

/** Okno „nie w rytmie” do porównań w tekście (dłuższe niż tydzień, a nie jego wielokrotność). */
export const WINDOW_ODD = 10;

/** Wahanie tygodniowe, które zostaje po średniej kroczącej z k dni (rytm lekcji, amplituda 1). */
export const weeklyRangeMA = (k: number, amplitude = AMPLITUDE): { hi: number; lo: number } => rhythmRange(WEEKLY_PATTERN, amplitude, (xs) => smoothMA(xs, k));
export const weeklyRangeEW = (alpha: number, amplitude = AMPLITUDE): { hi: number; lo: number } => rhythmRange(WEEKLY_PATTERN, amplitude, (xs) => smoothEW(xs, alpha));

/** Najmniejsze okno 1…max, przy którym rytm tygodniowy znika całkowicie. */
export function smallestCleanWindow(max = WINDOW_SLIDER.max): number {
  for (let k = 1; k <= max; k++) if (shownRange(weeklyRangeMA(k)) < 1e-9) return k;
  return NaN;
}

/** Suma rytmu w tygodniu (zero — dlatego pełny tydzień nie zmienia średniej). */
export const WEEK_SUM = WEEKLY_PATTERN.reduce((a, b) => a + b, 0);

/** Dni, przez które średnia krocząca przechodzi przez skok: pierwszy i ostatni dzień zmiany linii. */
export function transitionMA(k: number, align: WindowAlign = 'trailing', stepAt = STEP_AT): { first: number; last: number; days: number } {
  const first = stepAt - futurePoints(k, align);
  return { first, last: first + k - 1, days: k };
}

/** Logarytmy w rachunku „dni do 90%” — pięć miejsc po przecinku (tyle pokazujemy; wynik liczymy z dokładnych). */
export const LOG_PLACES = 5;
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
export const logShown = (x: number): number => roundTo(Math.log(x), LOG_PLACES);
/** Dni do 90% skoku = logarytm z 0,1 / logarytm z (1 − współczynnik) — z logarytmów niezaokrąglonych. */
export const daysTo90 = (alpha: number): number => Math.log(1 - SHARE_90) / Math.log(1 - alpha);
/** Dni, po których wygładzanie wykładnicze ma daną część skoku: logarytm z (1 − część) / logarytm z (1 − współczynnik). */
export const daysToShare = (alpha: number, share: number): number => Math.log(1 - share) / Math.log(1 - alpha);
/** Część skoku, którą pokazuje linia po n dniach licząc dzień zmiany: wykładnicze 1 − (1 − współczynnik)^n, średnia krocząca n / k. */
export const shareEW = (alpha: number, n: number): number => 1 - (1 - alpha) ** n;
export const shareMA = (k: number, n: number): number => Math.min(1, n / k);
/** Ile dni (licząc dzień zmiany) porównujemy w „pierwszym sygnale”. */
export const EARLY_DAYS = 2;
/** Część skoku z pułapki 1: „prawie cały”. */
export const SHARE_99 = 0.99;

// ───────────────────────────── odczyty z danych ─────────────────────────────

/** Średnia z dni [a, b] włącznie. */
export function meanOf(xs: ArrayLike<number>, a: number, b: number): number {
  let s = 0;
  for (let t = a; t <= b; t++) s += xs[t];
  return s / (b - a + 1);
}

/** W ilu tygodniach średnia weekendu jest wyższa niż średnia dni pn–czw. */
export function weekendsHigher(xs: ArrayLike<number>): number {
  let n = 0;
  for (let w = 0; w < WEEKS; w++) {
    let we = 0;
    let wd = 0;
    let cWe = 0;
    let cWd = 0;
    for (let d = w * WEEK; d < (w + 1) * WEEK; d++) {
      const p = WEEKLY_PATTERN[weekdayOf(d)];
      if (p > 0) {
        we += xs[d];
        cWe++;
      } else if (p < 0) {
        wd += xs[d];
        cWd++;
      }
    }
    if (we / cWe > wd / cWd) n++;
  }
  return n;
}

/** Profil dobowy: suma i średnia sesji dla każdej godziny doby. */
export function dailyProfile(counts: ArrayLike<number>): { sums: number[]; means: number[]; days: number } {
  const days = Math.floor(counts.length / HOURS);
  const sums = Array.from({ length: HOURS }, () => 0);
  for (let i = 0; i < days * HOURS; i++) sums[i % HOURS] += counts[i];
  return { sums, means: sums.map((s) => s / days), days };
}

// ───────────────────────────── pułapka 3: niepełny dzień ─────────────────────────────

export const TRAP3_DAYS = 3 * WEEK;
export const TRAP3_CFG: Partial<SeriesConfig> = { granularity: 'hour', points: TRAP3_DAYS * HOURS, dailyAmplitude: 1, stepAt: null, stepSize: 0 };
export const TRAP3_HOUR_DEFAULT = 10;

/** Średni rytm doby w godzinach 0…h−1 (to, o ile niepełny dzień jest „za nisko” przy amplitudzie 1). */
export function partialRhythm(h: number): number {
  let s = 0;
  for (let i = 0; i < h; i++) s += DAILY_PATTERN[i];
  return s / h;
}

// ───────────────────────────── kroki ─────────────────────────────

/** Kolejność kroków (id). Teksty odwołują się do numerów kroków przez `stepNo`. */
export const STEP_ORDER = ['linia', 'rytm', 'okno3', 'okno', 'cena', 'wykladnicze', 'doba', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Część przewidywalna w dniu tygodnia (0 = pn) przed wdrożeniem i po nim. */
export const truthAt = (weekday: number, after: boolean): number => LEVEL + AMPLITUDE * WEEKLY_PATTERN[weekday] + (after ? STEP_SIZE : 0);

/** Średnia z k ostatnich dni kończących się w dniu t — z liczb zaokrąglonych do setnych (tak jak pokazujemy). */
export function windowMeanShown(xs: ArrayLike<number>, t: number, k: number): { days: number[]; values: number[]; sum: number; mean: number } {
  const days = Array.from({ length: k }, (_, j) => t - k + 1 + j);
  const values = days.map((d) => round2(xs[d]));
  const sum = Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
  return { days, values, sum, mean: sum / k };
}

/** Średnia weekendu i dni pn–czw w tygodniach przed wdrożeniem (z danych). */
export function weekendGap(xs: ArrayLike<number>): { weekend: number; workdays: number } {
  let we = 0;
  let wd = 0;
  let cWe = 0;
  let cWd = 0;
  for (let d = 0; d < STEP_AT; d++) {
    const p = WEEKLY_PATTERN[weekdayOf(d)];
    if (p > 0) (we += xs[d]), cWe++;
    else if (p < 0) (wd += xs[d]), cWd++;
  }
  return { weekend: we / cWe, workdays: wd / cWd };
}

// ───────────────────────────── predykcje ─────────────────────────────

export function guessVerdict(guess: number, truth: number, hit: number, near: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  return d <= hit + 1e-9 ? 'trafione' : d <= near + 1e-9 ? 'blisko' : 'daleko';
}
