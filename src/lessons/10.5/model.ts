/**
 * Lekcja 10.5 — prognoza jako „świat bez zmiany”. Stałe dane (42 dni historii + 14 dni po buildzie 1.6)
 * i czyste obliczenia: prognoza średnią, naiwna, naiwna sezonowa, wygładzanie z rytmem (bez nachylenia),
 * AR(1) na szeregu bez rytmu, dni poza pasem, symulacja światów bez wdrożenia.
 */
import type { Rng } from '../../stats/rng';
import { mean } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { fitAR, meanForecast, naiveForecast, outsideBand, seasonalNaiveForecast, type Forecast } from '../../stats/timeseries';
import { WEEKLY_PATTERN, generateSeries } from '../../world';

/** Historia: dni 0–41 (od poniedziałku), średni dzienny czas klatki w Arenie [ms]. */
export const HISTORY: readonly number[] = [
  19.2, 18.8, 19.1, 19.5, 20.5, 21.1, 20.7, 19.2, 19.7, 20.4, 20.1, 19.7, 20.2, 21.2,
  19.9, 19.0, 19.3, 18.9, 19.4, 20.3, 20.2, 19.6, 19.6, 19.3, 19.6, 20.4, 20.3, 20.4,
  19.0, 19.2, 18.9, 19.2, 19.8, 20.6, 20.2, 19.1, 18.9, 18.7, 19.2, 19.3, 21.0, 21.2,
];
/** Po wdrożeniu: dni 42–55. */
export const POST: readonly number[] = [17.4, 17.9, 17.5, 17.8, 18.4, 18.4, 18.7, 17.7, 18.3, 17.7, 18.2, 18.1, 18.9, 18.8];
/** Ten sam szum bez wdrożenia (pokaz „świat bez wdrożenia”). */
export const POST_NO_CHANGE: readonly number[] = [18.9, 19.4, 19.0, 19.3, 19.9, 19.9, 20.2, 19.2, 19.8, 19.2, 19.7, 19.6, 20.4, 20.3];

export const DEPLOY_DAY = HISTORY.length; // 42
export const HORIZON = POST.length; // 14
export const PERIOD = 7;
export const ALPHA = 0.2, GAMMA = 0.1, LEVEL = 0.95;
/** Kwantyl pokazywany w tekstach (1,96) i dokładny (do rysowania pasa). */
export const Z_SHOWN = 1.96;
export const zOf = (level: number): number => normalQuantile(0.5 + level / 2);
/** Mechanizm danych (generator): poziom 20, rytm × 1, szum 0,5 z pamięcią 0,5, skok −1,5 ms. */
export const GEN = { level: 20, weekly: 1, noiseSd: 0.5, phi: 0.5, effect: -1.5 } as const;
export const WORLDS = 1000;
export const STREAM_WORLDS = 7, STREAM_SANDBOX = 1, STREAM_ACTION = 2, DEFAULT_SEED_X = 7;
/** Okno pułapki 2: czwartek–niedziela pierwszego tygodnia po wdrożeniu (dni 45–48). */
export const SHORT_WINDOW: readonly number[] = [3, 4, 5, 6];
/** Przesunięcie od rytmu świata w oknie czw–nd: średnia WEEKLY_PATTERN z tych dni. */
export const SHORT_WINDOW_SHIFT = mean(SHORT_WINDOW.map((i) => WEEKLY_PATTERN[(DEPLOY_DAY + i) % 7]));

export const STEP_ORDER = ['pytanie', 'srednia', 'sezonowa', 'pas', 'wygladzanie', 'ksztalt', 'obserwacje', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────── wygładzanie wykładnicze z rytmem (ETS(A,N,A)) ─────────────────────────

export interface EtsResult extends Forecast {
  /** Ostatni poziom i rytm ostatniego pełnego okresu (pozycja i = dzień tygodnia ostatnich 7 dni, od najstarszego). */
  lastLevel: number;
  season: Float64Array;
  /** Mnożnik horyzontu √(1 + Σ (α + γ·[j podzielne przez okres])²). */
  mult: Float64Array;
  /** Ostatnia aktualizacja (dzień n − 1): poprzedni poziom i rytm sprzed okresu. */
  prevLevel: number;
  prevSeason: number;
}

/**
 * Bez nachylenia: start — poziom = średnia 1. okresu, rytm = 1. okres − ta średnia;
 * poziom = α (x − rytm sprzed okresu) + (1 − α) poziom; rytm = γ (x − poprzedni poziom) + (1 − γ) rytm sprzed okresu.
 * σ z błędów jednokrokowych od 2. okresu. (Obejście: brak takiego wariantu w src/stats.)
 */
export function etsForecast(xs: readonly number[], alpha: number, gamma: number, horizon: number, level = LEVEL, period = PERIOD): EtsResult {
  const n = xs.length;
  let lv = mean(xs.slice(0, period));
  const s: number[] = xs.slice(0, period).map((v) => v - lv);
  const fitted = new Float64Array(n).fill(NaN);
  let prevLevel = lv, prevSeason = 0, sq = 0;
  for (let t = period; t < n; t++) {
    fitted[t] = lv + s[t - period];
    sq += (xs[t] - fitted[t]) ** 2;
    prevLevel = lv;
    prevSeason = s[t - period];
    const next = alpha * (xs[t] - s[t - period]) + (1 - alpha) * lv;
    s.push(gamma * (xs[t] - lv) + (1 - gamma) * s[t - period]);
    lv = next;
  }
  const sd = Math.sqrt(sq / (n - period));
  const season = Float64Array.from(s.slice(n - period));
  const z = zOf(level);
  const meanF = new Float64Array(horizon), lower = new Float64Array(horizon), upper = new Float64Array(horizon), mult = new Float64Array(horizon);
  let acc = 1;
  for (let h = 1; h <= horizon; h++) {
    if (h > 1) acc += (alpha + ((h - 1) % period === 0 ? gamma : 0)) ** 2;
    mult[h - 1] = Math.sqrt(acc);
    meanF[h - 1] = lv + season[(h - 1) % period];
    lower[h - 1] = meanF[h - 1] - z * sd * mult[h - 1];
    upper[h - 1] = meanF[h - 1] + z * sd * mult[h - 1];
  }
  return { method: 'ets-ana', mean: meanF, lower, upper, fitted, residualSd: sd, level, steps: [], lastLevel: lv, season, mult, prevLevel, prevSeason };
}

// ───────────────────────── szereg bez rytmu i model autoregresyjny ─────────────────────────

/** Średnia każdego dnia tygodnia (dzień 0 = poniedziałek). */
export function weekdayMeans(xs: readonly number[]): number[] {
  return Array.from({ length: PERIOD }, (_, d) => mean(xs.filter((_, t) => t % PERIOD === d)));
}
/** Szereg bez rytmu: wartość − średnia jej dnia tygodnia. */
export function deseason(xs: readonly number[]): number[] {
  const w = weekdayMeans(xs);
  return xs.map((v, t) => v - w[t % PERIOD]);
}

export type MethodId = 'mean' | 'naive' | 'snaive' | 'ets' | 'ar';

/** Prognoza wybraną metodą (AR: na szeregu bez rytmu, z rytmem dodanym z powrotem). */
export function forecastBy(method: MethodId, xs: readonly number[], horizon: number, level = LEVEL, alpha = ALPHA, gamma = GAMMA): Forecast & { mult: Float64Array } {
  const z = zOf(level);
  const withMult = (f: Forecast): Forecast & { mult: Float64Array } =>
    ({ ...f, mult: Float64Array.from(f.mean, (m, i) => (f.upper[i] - m) / (z * f.residualSd)) });
  if (method === 'ets') return etsForecast(xs, alpha, gamma, horizon, level);
  if (method === 'mean') return withMult(meanForecast(xs, horizon, level));
  if (method === 'naive') return withMult(naiveForecast(xs, horizon, level));
  if (method === 'snaive') return withMult(seasonalNaiveForecast(xs, PERIOD, horizon, level));
  const w = weekdayMeans(xs), n = xs.length;
  const f = withMult(fitAR(deseason(xs), 1).forecast(horizon, level));
  const add = (a: Float64Array): Float64Array => Float64Array.from(a, (v, i) => v + w[(n + i) % PERIOD]);
  return { ...f, mean: add(f.mean), lower: add(f.lower), upper: add(f.upper) };
}

export interface BandSummary {
  sigma: number;
  halfFirst: number;
  halfLast: number;
  below: number;
  above: number;
  outside: boolean[];
  meanDiff: number;
}
export function summarize(f: Forecast, obs: readonly number[]): BandSummary {
  const ob = outsideBand(obs, f.lower, f.upper);
  const outside = obs.map((_, i) => ob.indices.includes(i));
  const h = f.mean.length;
  return {
    sigma: f.residualSd, halfFirst: f.upper[0] - f.mean[0], halfLast: f.upper[h - 1] - f.mean[h - 1],
    below: ob.below.length, above: ob.above.length, outside,
    meanDiff: mean(obs.map((v, i) => v - f.mean[i])),
  };
}

// ───────────────────────── stałe wyniki lekcji (liczone raz) ─────────────────────────

export const MEAN_F = forecastBy('mean', HISTORY, HORIZON);
export const SNAIVE_F = forecastBy('snaive', HISTORY, HORIZON);
export const ETS_F = etsForecast(HISTORY, ALPHA, GAMMA, HORIZON);
export const DESEASON = deseason(HISTORY);
export const AR_MODEL = fitAR(DESEASON, 1);
export const AR_F = AR_MODEL.forecast(HORIZON);
export const NAIVE_D_F = naiveForecast(DESEASON, HORIZON);
export const MEAN_D_F = meanForecast(DESEASON, HORIZON);
/** Błędy „dzień − ten sam dzień tydzień wcześniej” w historii. */
export const SEASONAL_ERRORS = HISTORY.slice(PERIOD).map((v, i) => v - HISTORY[i]);
export const SEASONAL_SS = SEASONAL_ERRORS.reduce((a, e) => a + e * e, 0);
/** Błędy „dzień − ten sam dzień dwa tygodnie wcześniej” i ich σ (pierwiastek ze średniej kwadratów). */
export const SEASONAL2_ERRORS = HISTORY.slice(2 * PERIOD).map((v, i) => v - HISTORY[i]);
export const SEASONAL2_SD = Math.sqrt(SEASONAL2_ERRORS.reduce((a, e) => a + e * e, 0) / SEASONAL2_ERRORS.length);
export type BandMethod = 'mean' | 'snaive' | 'ets';
export const BAND_FORECASTS: Record<BandMethod, Forecast & { mult: Float64Array }> = { mean: MEAN_F, snaive: SNAIVE_F, ets: ETS_F };
export const summaryOf = (m: BandMethod, noChange: boolean): BandSummary => summarize(BAND_FORECASTS[m], noChange ? POST_NO_CHANGE : POST);

// ───────────────────────── światy bez wdrożenia ─────────────────────────

export interface WorldsResult {
  worlds: number;
  /** counts[k] = liczba światów z k dniami poza pasem. */
  counts: number[];
  meanOutside: number;
  /** Światy, w których wszystkie różnice obserwacja − prognoza mają ten sam znak. */
  sameSide: number;
}
export interface WorldConfig {
  history: number;
  horizon: number;
  noiseSd: number;
  phi: number;
  level: number;
  alpha: number;
  gamma: number;
  method: MethodId;
}
export const DEFAULT_WORLD: WorldConfig = { history: DEPLOY_DAY, horizon: HORIZON, noiseSd: GEN.noiseSd, phi: GEN.phi, level: LEVEL, alpha: ALPHA, gamma: GAMMA, method: 'snaive' };

/** Jeden świat bez wdrożenia: [dni poza pasem, czy wszystkie różnice po jednej stronie]. */
export function oneWorld(rng: Rng, cfg: WorldConfig): [number, boolean] {
  const s = generateSeries({ points: cfg.history + cfg.horizon, level: GEN.level, weeklyAmplitude: GEN.weekly, noiseSd: cfg.noiseSd, noiseAutocorrelation: cfg.phi }, rng);
  const xs = Array.from(s.value);
  const hist = xs.slice(0, cfg.history), post = xs.slice(cfg.history);
  const f = forecastBy(cfg.method, hist, cfg.horizon, cfg.level, cfg.alpha, cfg.gamma);
  let out = 0, pos = 0, neg = 0;
  post.forEach((v, i) => {
    if (v < f.lower[i] || v > f.upper[i]) out++;
    if (v > f.mean[i]) pos++;
    else if (v < f.mean[i]) neg++;
  });
  return [out, pos === post.length || neg === post.length];
}

export function emptyWorlds(horizon: number): WorldsResult {
  return { worlds: 0, counts: new Array<number>(horizon + 1).fill(0), meanOutside: 0, sameSide: 0 };
}
export function addWorlds(acc: WorldsResult, rng: Rng, cfg: WorldConfig, k: number): WorldsResult {
  const counts = [...acc.counts];
  let total = acc.meanOutside * acc.worlds, same = acc.sameSide;
  for (let i = 0; i < k; i++) {
    const [o, sd] = oneWorld(rng.fork(), cfg);
    counts[o]++;
    total += o;
    if (sd) same++;
  }
  const worlds = acc.worlds + k;
  return { worlds, counts, meanOutside: total / worlds, sameSide: same };
}
export const shareAtLeast = (r: WorldsResult, k: number): number => r.counts.slice(k).reduce((a, b) => a + b, 0) / Math.max(1, r.worlds);

/** Ocena predykcji „ile dni poza pasem bez zmiany”: 0 to nazwana pomyłka (zawsze „daleko”). */
export function falseOutsideVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (g < 0.15) return 'daleko';
  const d = Math.abs(g - truth);
  if (d <= 0.3) return 'trafione';
  return d <= 1.5 ? 'blisko' : 'daleko';
}
/** Predykcja ilorazu szerokości pasów (prawda √2): 1 i 2 to nazwane pomyłki. */
export function ratioVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - 2) < 0.15 || Math.abs(g - 1) < 0.15) return 'daleko';
  const d = Math.abs(g - truth);
  if (d <= 0.06) return 'trafione';
  return d <= 0.3 ? 'blisko' : 'daleko';
}
