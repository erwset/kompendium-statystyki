/**
 * PROGNOZOWANIE, OCENA PROGNOZ I KOLEJKI — lekcje 14.22 (prognozowanie metryk), 14.23 (ocena prognoz na historii),
 * 14.24 (planowanie obciążenia serwerów).
 *
 * Gotowe prognozy punktowe z pasem (naiwna, sezonowa naiwna, Holt, Holt–Winters) są w timeseries.ts — tutaj ich NIE
 * powielamy, tylko opakowujemy we wspólny kształt `Forecaster`, dokładamy regresję z trendem i dniem tygodnia,
 * pasy z reszt i z symulacji, ocenę kroczącym oknem oraz kolejki M/M/c.
 *
 * SPIS FUNKCJI
 *   Prognozy (14.22)
 *     naiveForecaster(), seasonalNaiveForecaster(period), holtWintersForecaster(period, α, β, γ), trendSeasonForecaster(period)
 *                                   — „przepisy" prognozy we wspólnym kształcie (historia, horyzont, poziom) → { mean, lower, upper }
 *     trendSeasonRegression(xs, period, horizon, level?, firstPosition?) — regresja: trend liniowy + osobny poziom każdego dnia cyklu;
 *                                   prognoza z przedziałem dla nowej obserwacji (models.predictLinear)
 *     fitHoltWinters(xs, period, horizon, level?, grid?) — Holt–Winters addytywny z α, β, γ wybranymi z siatki (najmniejszy błąd jednokrokowy)
 *     residualQuantileBand(point, residuals, level?) — pas z reszt: prognoza + percentyle błędów jednokrokowych (bez założenia dzwonu)
 *     simulateHoltWintersPaths(xs, period, α, β, γ, horizon, paths, rng, options?) — pas symulacyjny: wiele możliwych przyszłości
 *                                   (szum z dzwonu albo losowany z reszt), percentyle w każdym kroku
 *   Ocena (14.23)
 *     accuracyMeasures(actual, forecast, options?) — MAE, RMSE, MAPE (z ostrzeżeniem przy wartościach bliskich 0), sMAPE, MASE
 *     bandCoverage(actual, lower, upper, nominal?) — jaka część obserwacji wpadła w pas (i ile powyżej / poniżej)
 *     rollingOriginEvaluation(series, methods, options) — kroczące okno: prognozuj, odsłoń, porównaj; miary dla każdej metody
 *     compareForecastErrors(errorsA, errorsB, options?) — test Diebolda–Mariano: czy jedna prognoza jest naprawdę lepsza
 *   Kolejki (14.24)
 *     erlangC(arrivalRate, serviceRate, servers) — M/M/c: wykorzystanie, szansa czekania (Erlang C), średnie czekanie, kolejka
 *     waitProbabilityAbove(result, time) — szansa, że gracz czeka dłużej niż `time`
 *     serversNeeded(arrivalRate, serviceRate, target) — najmniejsza liczba serwerów spełniająca cel (szansa czekania / średnie / poziom obsługi)
 *     waitingCurve(serviceRate, servers, utilizations) — średnie czekanie przy rosnącym wykorzystaniu (wykres „ściany" przy 100%)
 *     capacityForPeak(arrivalRates, percent, serviceRate, target) — tempo szczytu z percentyla historii + potrzebne serwery
 *     simulateQueue(arrivalRate, serviceRate, servers, customers, rng, warmup?) — symulacja kolejki zdarzenie po zdarzeniu
 *
 * KONWENCJE i odstępstwa:
 *   • Pasy z timeseries.ts są normalne (z), szerokości jak w Hyndman „Forecasting: principles and practice";
 *     trendSeasonRegression — przedział t z n − k stopniami (statsmodels get_prediction obs_ci).
 *   • Pozycja w cyklu punktu t = (firstPosition + t) modulo okres; poziomy cyklu mierzone względem pozycji 0.
 *   • MAPE pomija punkty z wartością dokładnie 0 (jak timeseries.forecastAccuracy) i ostrzega, gdy jakaś |wartość| < nearZero;
 *     sMAPE = 100 × średnia (2 × |błąd| / (|wartość| + |prognoza|)), punkty z oboma zerami pomijane (skala 0…200).
 *   • MASE w rollingOriginEvaluation: mianownik = średni |błąd prognozy (sezonowej) naiwnej| na PIERWSZYM oknie uczącym
 *     (stały dla wszystkich punktów startu, żeby miary były porównywalne).
 *   • Diebold–Mariano: wariancja różnic strat z Neweya–Westa z h − 1 przesunięciami (jądro prostokątne jak w oryginale DM 1995,
 *     obcięte do dodatniego), rozkład normalny; bez poprawki Harveya–Leybourne'a–Newbolda.
 *   • Erlang C liczony rekurencją Erlanga B (stabilną numerycznie): B(0) = 1, B(k) = a·B(k−1) / (k + a·B(k−1)).
 *     Przy wykorzystaniu ≥ 1 kolejka rośnie bez końca: szansa czekania = 1, czasy = Infinity.
 *   • simulateQueue: kolejka FIFO, gracz idzie do serwera, który zwolni się najwcześniej (remis → mniejszy numer);
 *     czasy z rozkładu wykładniczego: −ln(1 − u) / tempo. Kolejność losowań na gracza: odstęp przyjścia, czas obsługi.
 */
import { percentile } from './describe';
import { normalSf } from './dist';
import { calcStep, linearRegression, predictLinear, type CalcStep, type LinearRegressionFit } from './models';
import type { Rng } from './rng';
import { forecastAccuracy, holtWintersAdditive, naiveForecast, outsideBand, seasonalNaiveForecast, type Forecast } from './timeseries';

type Numbers = ArrayLike<number>;

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom musi być z zakresu (0, 1), dostałem ${level}`);
}

// ═══════════════════════════════ wspólny kształt prognozy ═══════════════════════════════

export interface PointForecast {
  mean: Float64Array;
  lower: Float64Array;
  upper: Float64Array;
}

/** „Przepis" prognozy: z historii i horyzontu robi prognozę z pasem. Używany przez ocenę kroczącym oknem. */
export type Forecaster = (history: Numbers, horizon: number, level: number) => PointForecast;

/** Prognoza naiwna (jutro jak dziś) — timeseries.naiveForecast. */
export function naiveForecaster(): Forecaster {
  return (h, horizon, level) => naiveForecast(h, horizon, level);
}

/** Prognoza sezonowa naiwna (jak w tym samym dniu poprzedniego cyklu) — timeseries.seasonalNaiveForecast. */
export function seasonalNaiveForecaster(period: number): Forecaster {
  return (h, horizon, level) => seasonalNaiveForecast(h, period, horizon, level);
}

/** Holt–Winters addytywny ze stałymi α, β, γ — timeseries.holtWintersAdditive. */
export function holtWintersForecaster(period: number, alpha: number, beta: number, gamma: number): Forecaster {
  return (h, horizon, level) => holtWintersAdditive(h, period, alpha, beta, gamma, horizon, level);
}

/** Regresja z trendem i dniem cyklu (trendSeasonRegression); historia zawsze zaczyna się od pozycji 0 cyklu. */
export function trendSeasonForecaster(period: number): Forecaster {
  return (h, horizon, level) => trendSeasonRegression(h, period, horizon, level).forecast;
}

// ═══════════════════════════════ regresja z trendem i dniem tygodnia ═══════════════════════════════

export interface TrendSeasonFit {
  /** Przesunięcie (poziom pozycji 0 w chwili 0), nachylenie (zmiana na krok), poziomy pozycji 1…okres−1 względem pozycji 0. */
  intercept: number;
  slope: number;
  seasonal: Float64Array;
  fitted: Float64Array;
  residuals: Float64Array;
  residualSd: number;
  forecast: PointForecast & { meanLower: Float64Array; meanUpper: Float64Array };
  fit: LinearRegressionFit;
  level: number;
  steps: CalcStep[];
}

/**
 * Regresja z trendem i dniem tygodnia (lekcja 14.22).
 * Wzór słowny: wartość = przesunięcie + nachylenie × numer dnia + dodatek dnia cyklu (0 dla pozycji 0) + szum.
 * Dopasowanie MNK (models.linearRegression), prognoza = ten sam wzór dla przyszłych dni,
 * pas = przedział dla nowej obserwacji: prognoza ± kwantyl t × σ × pierwiastek z (1 + x0'(X'X)⁻¹x0).
 */
export function trendSeasonRegression(xs: Numbers, period: number, horizon: number, level = 0.95, firstPosition = 0): TrendSeasonFit {
  checkLevel(level, 'trendSeasonRegression');
  if (!Number.isInteger(period) || period < 1) throw new Error('trendSeasonRegression: okres całkowity ≥ 1');
  if (!Number.isInteger(horizon) || horizon < 1) throw new Error('trendSeasonRegression: horyzont całkowity ≥ 1');
  const n = xs.length;
  if (n < period + 2) throw new Error(`trendSeasonRegression: za mało punktów (${n}) na ${period + 1} współczynników`);
  const columnsFor = (from: number, count: number): Float64Array[] => {
    const cols: Float64Array[] = [Float64Array.from({ length: count }, (_, i) => from + i)];
    for (let p = 1; p < period; p++) {
      cols.push(Float64Array.from({ length: count }, (_, i) => (((firstPosition + from + i) % period) + period) % period === p ? 1 : 0));
    }
    return cols;
  };
  const names = ['trend', ...Array.from({ length: period - 1 }, (_, p) => `pozycja ${p + 1}`)];
  const fit = linearRegression(columnsFor(0, n), xs, { names, level });
  const pred = predictLinear(fit, columnsFor(n, horizon), level);
  const seasonal = Float64Array.from({ length: period - 1 }, (_, p) => fit.coefficients[2 + p]);
  return {
    intercept: fit.coefficients[0], slope: fit.coefficients[1], seasonal, fitted: fit.fitted, residuals: fit.residuals, residualSd: fit.sigma,
    forecast: { mean: pred.mean, lower: pred.predLower, upper: pred.predUpper, meanLower: pred.meanLower, meanUpper: pred.meanUpper },
    fit, level,
    steps: [
      calcStep('intercept', 'przesunięcie', fit.coefficients[0]),
      calcStep('slope', 'nachylenie (zmiana na dzień)', fit.coefficients[1]),
      calcStep('seasonal', 'dodatki pozycji cyklu względem pozycji 0', Array.from(seasonal)),
      calcStep('residualSd', 'odchylenie szumu', fit.sigma, 'pierwiastek z (suma kwadratów reszt / (n − liczba współczynników))'),
    ],
  };
}

// ═══════════════════════════════ Holt–Winters z doborem parametrów ═══════════════════════════════

export interface HoltWintersFit {
  alpha: number;
  beta: number;
  gamma: number;
  /** Suma kwadratów błędów jednokrokowych przy najlepszych parametrach. */
  sse: number;
  forecast: Forecast;
  /** Ile kombinacji sprawdzono. */
  evaluated: number;
}

/**
 * Holt–Winters addytywny z parametrami dobranymi z siatki: dla każdej trójki (α, β, γ) licz prognozy jednokrokowe
 * w historii i wybierz trójkę z najmniejszą sumą kwadratów błędów. Domyślna siatka: α ∈ {0,1; 0,2; …; 0,9},
 * β ∈ {0; 0,05; 0,1; 0,2}, γ ∈ {0; 0,1; 0,2; 0,4} (144 kombinacje). Remis → pierwsza w tej kolejności.
 */
export function fitHoltWinters(xs: Numbers, period: number, horizon: number, level = 0.95, grid?: { alpha?: number[]; beta?: number[]; gamma?: number[] }): HoltWintersFit {
  const alphas = grid?.alpha ?? [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  const betas = grid?.beta ?? [0, 0.05, 0.1, 0.2];
  const gammas = grid?.gamma ?? [0, 0.1, 0.2, 0.4];
  let best: HoltWintersFit | null = null;
  let evaluated = 0;
  for (const a of alphas) for (const b of betas) for (const g of gammas) {
    const f = holtWintersAdditive(xs, period, a, b, g, horizon, level);
    let sse = 0;
    for (let t = 0; t < xs.length; t++) if (!Number.isNaN(f.fitted[t])) sse += (xs[t] - f.fitted[t]) ** 2;
    evaluated++;
    if (!best || sse < best.sse) best = { alpha: a, beta: b, gamma: g, sse, forecast: f, evaluated: 0 };
  }
  if (!best) throw new Error('fitHoltWinters: pusta siatka parametrów');
  best.evaluated = evaluated;
  return best;
}

// ═══════════════════════════════ pasy niepewności ═══════════════════════════════

/**
 * Pas z reszt (empiryczny): dolna = prognoza + percentyl (1 − poziom)/2 błędów, górna = prognoza + percentyl (1 + poziom)/2.
 * Nie zakłada dzwonu (dobrze działa przy skośnych błędach), ale ma tę samą szerokość w każdym kroku — dla dalszych
 * kroków jest zwykle za wąski (błędy jednokrokowe nie widzą narastania niepewności).
 */
export function residualQuantileBand(point: Numbers, residuals: Numbers, level = 0.95): PointForecast {
  checkLevel(level, 'residualQuantileBand');
  const clean = Array.from(residuals as ArrayLike<number>).filter((r) => Number.isFinite(r));
  if (clean.length < 2) throw new Error('residualQuantileBand: potrzeba co najmniej 2 reszt');
  const lo = percentile(clean, (100 * (1 - level)) / 2);
  const hi = percentile(clean, (100 * (1 + level)) / 2);
  return {
    mean: Float64Array.from(point as ArrayLike<number>),
    lower: Float64Array.from(point as ArrayLike<number>, (p) => p + lo),
    upper: Float64Array.from(point as ArrayLike<number>, (p) => p + hi),
  };
}

export interface SimulatedBand extends PointForecast {
  median: Float64Array;
  /** Kilka pierwszych ścieżek do narysowania („możliwe przyszłości"). */
  samplePaths: Float64Array[];
  paths: number;
  level: number;
}

function stepValue(f: Forecast, key: string): number | readonly number[] {
  const s = f.steps.find((x) => x.key === key);
  if (!s) throw new Error(`simulateHoltWintersPaths: brak kroku ${key} w wyniku holtWintersAdditive`);
  return s.value;
}

/**
 * Pas symulacyjny dla Holta–Wintersa addytywnego: zamiast wzoru — wiele możliwych przyszłości.
 * Start: poziom, nachylenie i ostatni cykl sezonu z dopasowania (timeseries.holtWintersAdditive). Dla każdego kroku ścieżki:
 *   błąd = szum z dzwonu (odchylenie błędów jednokrokowych) albo — przy `bootstrap` — losowa reszta jednokrokowa z historii,
 *   wartość = poziom + nachylenie + sezon + błąd, a stan aktualizuje się tak samo jak w historii (wartość staje się „obserwacją").
 * Pas = percentyle (1 − poziom)/2 i (1 + poziom)/2 wartości ze wszystkich ścieżek w danym kroku.
 */
export function simulateHoltWintersPaths(
  xs: Numbers, period: number, alpha: number, beta: number, gamma: number, horizon: number, paths: number, rng: Rng,
  options: { level?: number; bootstrap?: boolean; keepPaths?: number } = {},
): SimulatedBand {
  const level = options.level ?? 0.95;
  checkLevel(level, 'simulateHoltWintersPaths');
  if (!Number.isInteger(paths) || paths < 2) throw new Error('simulateHoltWintersPaths: co najmniej 2 ścieżki');
  const fit = holtWintersAdditive(xs, period, alpha, beta, gamma, horizon, level);
  const startLevel = stepValue(fit, 'level') as number;
  const startSlope = stepValue(fit, 'slope') as number;
  const startSeason = Array.from(stepValue(fit, 'season') as readonly number[]);
  const residuals: number[] = [];
  for (let t = 0; t < xs.length; t++) if (!Number.isNaN(fit.fitted[t])) residuals.push(xs[t] - fit.fitted[t]);
  const sigma = fit.residualSd;
  const keep = Math.min(options.keepPaths ?? 20, paths);
  const values: Float64Array[] = Array.from({ length: horizon }, () => new Float64Array(paths));
  const samplePaths: Float64Array[] = [];
  const season = new Float64Array(period);
  for (let p = 0; p < paths; p++) {
    let lvl = startLevel;
    let slope = startSlope;
    season.set(startSeason);
    const path = new Float64Array(horizon);
    for (let h = 0; h < horizon; h++) {
      const pos = h % period;
      const s = season[pos];
      const error = options.bootstrap ? residuals[rng.int(0, residuals.length - 1)] : sigma * rng.normal();
      const y = lvl + slope + s + error;
      const newLevel = alpha * (y - s) + (1 - alpha) * (lvl + slope);
      season[pos] = gamma * (y - lvl - slope) + (1 - gamma) * s;
      slope = beta * (newLevel - lvl) + (1 - beta) * slope;
      lvl = newLevel;
      path[h] = y;
      values[h][p] = y;
    }
    if (p < keep) samplePaths.push(path);
  }
  const mean = new Float64Array(horizon), median = new Float64Array(horizon), lower = new Float64Array(horizon), upper = new Float64Array(horizon);
  for (let h = 0; h < horizon; h++) {
    let s = 0;
    for (let p = 0; p < paths; p++) s += values[h][p];
    mean[h] = s / paths;
    median[h] = percentile(values[h], 50);
    lower[h] = percentile(values[h], (100 * (1 - level)) / 2);
    upper[h] = percentile(values[h], (100 * (1 + level)) / 2);
  }
  return { mean, median, lower, upper, samplePaths, paths, level };
}

// ═══════════════════════════════ miary trafności ═══════════════════════════════

export interface AccuracyMeasures {
  n: number;
  mae: number;
  rmse: number;
  mape: number;
  smape: number;
  mase: number;
  /** Ile wartości ma |wartość| < nearZero (tam MAPE wybucha). */
  nearZeroCount: number;
  /** Słowne ostrzeżenie (null, gdy brak). */
  warning: string | null;
}

/**
 * Miary trafności prognozy (lekcja 14.23):
 *   MAE  = średnia |wartość − prognoza|                          (w jednostkach metryki),
 *   RMSE = pierwiastek ze średniej (wartość − prognoza)²         (mocniej karze duże pomyłki),
 *   MAPE = średnia |błąd / wartość| × 100                        (procent; WYBUCHA przy wartościach bliskich 0),
 *   sMAPE = średnia 2 × |błąd| / (|wartość| + |prognoza|) × 100  (symetryczny, ograniczony do 200),
 *   MASE = MAE / średni |błąd prognozy naiwnej na danych uczących|  (< 1 = lepiej niż naiwna; potrzebuje `training`).
 * nearZero (domyślnie 5% średniej |wartości|) — próg ostrzeżenia dla MAPE.
 */
export function accuracyMeasures(actual: Numbers, forecast: Numbers, options: { training?: Numbers; period?: number; nearZero?: number } = {}): AccuracyMeasures {
  if (actual.length !== forecast.length) throw new Error('accuracyMeasures: różne długości');
  const n = actual.length;
  if (n === 0) return { n: 0, mae: NaN, rmse: NaN, mape: NaN, smape: NaN, mase: NaN, nearZeroCount: 0, warning: 'Brak punktów do oceny.' };
  const base = forecastAccuracy(actual, forecast, options.training, options.period ?? 1);
  let meanAbs = 0;
  for (let i = 0; i < n; i++) meanAbs += Math.abs(actual[i]) / n;
  const nearZero = options.nearZero ?? 0.05 * meanAbs;
  let smapeSum = 0, smapeCount = 0, nearZeroCount = 0, zeros = 0;
  for (let i = 0; i < n; i++) {
    const denom = Math.abs(actual[i]) + Math.abs(forecast[i]);
    if (denom > 0) {
      smapeSum += (2 * Math.abs(actual[i] - forecast[i])) / denom;
      smapeCount++;
    }
    if (Math.abs(actual[i]) < nearZero) nearZeroCount++;
    if (actual[i] === 0) zeros++;
  }
  const parts: string[] = [];
  if (zeros > 0) parts.push(`${zeros} wartości równych 0 pominięto w MAPE`);
  if (nearZeroCount > 0) parts.push(`${nearZeroCount} wartości bliskich 0 — MAPE jest zawyżony i niewiarygodny; patrz MAE, sMAPE albo MASE`);
  return {
    n, mae: base.mae, rmse: base.rmse, mape: base.mape, smape: smapeCount ? (100 * smapeSum) / smapeCount : NaN, mase: base.mase,
    nearZeroCount, warning: parts.length ? parts.join('; ') + '.' : null,
  };
}

export interface BandCoverage {
  n: number;
  inside: number;
  above: number;
  below: number;
  /** Odsetek obserwacji w pasie — porównaj z obiecanym poziomem. */
  coverage: number;
  nominal: number;
}

/** Pokrycie pasa: odsetek obserwacji, które wpadły między dolną i górną granicę (obiecane: poziom pasa, np. 95%). */
export function bandCoverage(actual: Numbers, lower: Numbers, upper: Numbers, nominal = 0.95): BandCoverage {
  const out = outsideBand(actual, lower, upper);
  const n = Math.min(actual.length, lower.length, upper.length);
  return { n, inside: n - out.indices.length, above: out.above.length, below: out.below.length, coverage: n ? 1 - out.share : NaN, nominal };
}

export interface RollingMethodResult {
  name: string;
  /** Wszystkie pary w kolejności (punkt startu, krok). */
  actual: Float64Array;
  forecast: Float64Array;
  lower: Float64Array;
  upper: Float64Array;
  /** Który krok naprzód (1…horyzont) i z którego punktu startu pochodzi każda para. */
  stepAhead: Uint16Array;
  origin: Uint32Array;
  accuracy: AccuracyMeasures;
  coverage: BandCoverage;
  /** MAE osobno dla każdego kroku naprzód (indeks 0 = 1 krok). */
  maeByStep: Float64Array;
}

export interface RollingEvaluation {
  /** Punkty startu: numer pierwszego prognozowanego punktu (historia = 0…start − 1). */
  origins: number[];
  methods: RollingMethodResult[];
  level: number;
}

/**
 * Ocena kroczącym oknem (rolling origin, „prognozuj, odsłoń, porównaj"), lekcja 14.23.
 * Dla punktu startu s = initial, initial + step, …: każda metoda dostaje historię 0…s − 1 i prognozuje
 * min(horyzont, n − s) kroków; porównujemy z odsłoniętymi wartościami. Na końcu miary z wszystkich par razem,
 * pokrycie pasów i MAE dla każdego kroku naprzód (zwykle rośnie z odległością).
 */
export function rollingOriginEvaluation(
  series: Numbers, methods: readonly { name: string; forecaster: Forecaster }[],
  options: { initial: number; horizon: number; step?: number; period?: number; level?: number; nearZero?: number },
): RollingEvaluation {
  const { initial, horizon } = options;
  const stepSize = options.step ?? 1;
  const level = options.level ?? 0.95;
  checkLevel(level, 'rollingOriginEvaluation');
  const n = series.length;
  if (!Number.isInteger(initial) || initial < 2 || initial >= n) throw new Error('rollingOriginEvaluation: okno startowe całkowite z zakresu 2…n − 1');
  if (!Number.isInteger(horizon) || horizon < 1) throw new Error('rollingOriginEvaluation: horyzont całkowity ≥ 1');
  if (!Number.isInteger(stepSize) || stepSize < 1) throw new Error('rollingOriginEvaluation: krok całkowity ≥ 1');
  const origins: number[] = [];
  for (let s = initial; s < n; s += stepSize) origins.push(s);
  const training = Array.from({ length: initial }, (_, i) => series[i]);
  const results: RollingMethodResult[] = methods.map((m) => {
    const actual: number[] = [], forecast: number[] = [], lower: number[] = [], upper: number[] = [], stepAhead: number[] = [], origin: number[] = [];
    for (const s of origins) {
      const h = Math.min(horizon, n - s);
      const history = Array.from({ length: s }, (_, i) => series[i]);
      const f = m.forecaster(history, h, level);
      for (let j = 0; j < h; j++) {
        actual.push(series[s + j]);
        forecast.push(f.mean[j]);
        lower.push(f.lower[j]);
        upper.push(f.upper[j]);
        stepAhead.push(j + 1);
        origin.push(s);
      }
    }
    const sumAbs = new Float64Array(horizon), count = new Float64Array(horizon);
    for (let i = 0; i < actual.length; i++) {
      sumAbs[stepAhead[i] - 1] += Math.abs(actual[i] - forecast[i]);
      count[stepAhead[i] - 1]++;
    }
    return {
      name: m.name,
      actual: Float64Array.from(actual), forecast: Float64Array.from(forecast), lower: Float64Array.from(lower), upper: Float64Array.from(upper),
      stepAhead: Uint16Array.from(stepAhead), origin: Uint32Array.from(origin),
      accuracy: accuracyMeasures(actual, forecast, { training, period: options.period ?? 1, nearZero: options.nearZero }),
      coverage: bandCoverage(actual, lower, upper, level),
      maeByStep: Float64Array.from(sumAbs, (s, i) => (count[i] ? s / count[i] : NaN)),
    };
  });
  return { origins, methods: results, level };
}

export interface ForecastComparison {
  /** Średnia różnica strat (A − B): dodatnia = B ma mniejsze błędy. */
  meanDifference: number;
  /** Wariancja długookresowa różnic (Newey–West). */
  longRunVariance: number;
  statistic: number;
  pValue: number;
  n: number;
  steps: CalcStep[];
}

/**
 * Test Diebolda–Mariano: czy dwie prognozy tych samych punktów różnią się trafnością bardziej niż przypadkiem.
 * Wzór słowny: strata = błąd² (albo |błąd|); d = strata A − strata B w każdym punkcie;
 *   wariancja długookresowa = wariancja d + 2 × suma autokowariancji d dla przesunięć 1…h − 1 (błędy prognoz na h kroków nakładają się);
 *   statystyka = średnia d / pierwiastek z (wariancja długookresowa / n);  p dwustronne z dzwonu.
 */
export function compareForecastErrors(errorsA: Numbers, errorsB: Numbers, options: { loss?: 'squared' | 'absolute'; horizon?: number } = {}): ForecastComparison {
  if (errorsA.length !== errorsB.length) throw new Error('compareForecastErrors: różne długości');
  const n = errorsA.length;
  if (n < 3) throw new Error('compareForecastErrors: potrzeba co najmniej 3 punktów');
  const h = options.horizon ?? 1;
  if (!Number.isInteger(h) || h < 1) throw new Error('compareForecastErrors: horyzont całkowity ≥ 1');
  const lossFn = options.loss === 'absolute' ? (e: number) => Math.abs(e) : (e: number) => e * e;
  const d = Float64Array.from({ length: n }, (_, i) => lossFn(errorsA[i]) - lossFn(errorsB[i]));
  let meanD = 0;
  for (let i = 0; i < n; i++) meanD += d[i] / n;
  const autocov = (lag: number): number => {
    let s = 0;
    for (let i = lag; i < n; i++) s += (d[i] - meanD) * (d[i - lag] - meanD);
    return s / n;
  };
  let lrv = autocov(0);
  for (let lag = 1; lag < h; lag++) lrv += 2 * autocov(lag);
  if (!(lrv > 0)) lrv = autocov(0);
  const statistic = lrv > 0 ? meanD / Math.sqrt(lrv / n) : NaN;
  return {
    meanDifference: meanD, longRunVariance: lrv, statistic, pValue: Number.isNaN(statistic) ? NaN : 2 * normalSf(Math.abs(statistic)), n,
    steps: [
      calcStep('meanDifference', 'średnia różnica strat (A − B)', meanD),
      calcStep('longRunVariance', 'wariancja długookresowa', lrv, 'wariancja + 2 × suma autokowariancji do h − 1'),
      calcStep('statistic', 'statystyka DM', statistic, 'średnia / pierwiastek z (wariancja / n)'),
    ],
  };
}

// ═══════════════════════════════ kolejki M/M/c ═══════════════════════════════

export interface ErlangCResult {
  arrivalRate: number;
  serviceRate: number;
  servers: number;
  /** Obciążenie oferowane a = tempo napływu / tempo obsługi (ile serwerów „zajętych" średnio). */
  offeredLoad: number;
  /** Wykorzystanie = a / liczba serwerów (musi być < 1, inaczej kolejka rośnie bez końca). */
  utilization: number;
  stable: boolean;
  /** Erlang B: szansa, że wszystkie serwery zajęte, gdyby nie było kolejki (gracz odpada). */
  erlangB: number;
  /** Erlang C: szansa, że gracz musi czekać. */
  waitProbability: number;
  /** Średni czas czekania w kolejce (wszyscy gracze, także ci bez czekania). */
  meanWait: number;
  /** Średni czas czekania wśród tych, którzy czekają = 1 / (c × μ − λ). */
  meanWaitIfWaiting: number;
  /** Średni czas w systemie = czekanie + obsługa. */
  meanTimeInSystem: number;
  /** Średnia długość kolejki (wzór Little'a: λ × średnie czekanie). */
  meanQueueLength: number;
  steps: CalcStep[];
}

/**
 * Model kolejki M/M/c (napływ Poissona z tempem λ, wykładniczy czas obsługi z tempem μ, c serwerów), lekcja 14.24.
 * Wzór słowny:
 *   obciążenie a = λ / μ,  wykorzystanie = a / c,
 *   Erlang B rekurencją: B(0) = 1, B(k) = a × B(k − 1) / (k + a × B(k − 1)),
 *   szansa czekania C = B / (1 − wykorzystanie × (1 − B)),
 *   średnie czekanie = C / (c × μ − λ),  czas w systemie = średnie czekanie + 1 / μ,  kolejka = λ × średnie czekanie.
 * Przy wykorzystaniu blisko 1 mianownik c × μ − λ zbliża się do 0 i czekanie rośnie gwałtownie.
 */
export function erlangC(arrivalRate: number, serviceRate: number, servers: number): ErlangCResult {
  if (!(arrivalRate >= 0) || !Number.isFinite(arrivalRate)) throw new Error('erlangC: tempo napływu musi być ≥ 0');
  if (!(serviceRate > 0) || !Number.isFinite(serviceRate)) throw new Error('erlangC: tempo obsługi musi być dodatnie');
  if (!Number.isInteger(servers) || servers < 1) throw new Error('erlangC: liczba serwerów całkowita ≥ 1');
  const a = arrivalRate / serviceRate;
  const utilization = a / servers;
  let b = 1;
  for (let k = 1; k <= servers; k++) b = (a * b) / (k + a * b);
  const stable = utilization < 1;
  let waitProbability = 1, meanWait = Infinity, meanWaitIfWaiting = Infinity;
  if (stable) {
    waitProbability = b / (1 - utilization * (1 - b));
    meanWaitIfWaiting = 1 / (servers * serviceRate - arrivalRate);
    meanWait = waitProbability * meanWaitIfWaiting;
  }
  const meanTimeInSystem = meanWait + 1 / serviceRate;
  return {
    arrivalRate, serviceRate, servers, offeredLoad: a, utilization, stable, erlangB: b, waitProbability, meanWait, meanWaitIfWaiting,
    meanTimeInSystem, meanQueueLength: arrivalRate * meanWait,
    steps: [
      calcStep('offeredLoad', 'obciążenie a', a, 'tempo napływu / tempo obsługi'),
      calcStep('utilization', 'wykorzystanie', utilization, 'a / liczba serwerów'),
      calcStep('erlangB', 'Erlang B', b, 'B(k) = a × B(k − 1) / (k + a × B(k − 1))'),
      calcStep('waitProbability', 'szansa czekania (Erlang C)', waitProbability, 'B / (1 − wykorzystanie × (1 − B))'),
      calcStep('meanWait', 'średnie czekanie', meanWait, 'szansa czekania / (serwery × tempo obsługi − tempo napływu)'),
    ],
  };
}

/** Szansa, że gracz czeka dłużej niż `time`: P(czekanie > t) = C × e^(−(c × μ − λ) × t). */
export function waitProbabilityAbove(result: ErlangCResult, time: number): number {
  if (!(time >= 0)) throw new Error('waitProbabilityAbove: czas musi być ≥ 0');
  if (!result.stable) return 1;
  return result.waitProbability * Math.exp(-(result.servers * result.serviceRate - result.arrivalRate) * time);
}

export interface ServerTarget {
  /** Najwyżej taka szansa czekania. */
  maxWaitProbability?: number;
  /** Najwyżej takie średnie czekanie (w jednostkach czasu temp). */
  maxMeanWait?: number;
  /** Poziom obsługi: co najmniej `share` graczy czeka nie dłużej niż `time`. */
  serviceLevel?: { time: number; share: number };
  /** Najwyżej takie wykorzystanie (zapas), np. 0,85. */
  maxUtilization?: number;
}

/**
 * Najmniejsza liczba serwerów spełniająca WSZYSTKIE podane cele (sprawdzamy c = najmniejsze stabilne, +1, +2, …).
 */
export function serversNeeded(arrivalRate: number, serviceRate: number, target: ServerTarget, maxServers = 100000): { servers: number; result: ErlangCResult } {
  const has = target.maxWaitProbability !== undefined || target.maxMeanWait !== undefined || target.serviceLevel !== undefined || target.maxUtilization !== undefined;
  if (!has) throw new Error('serversNeeded: podaj co najmniej jeden cel');
  const a = arrivalRate / serviceRate;
  for (let c = Math.max(1, Math.floor(a) + 1); c <= maxServers; c++) {
    const r = erlangC(arrivalRate, serviceRate, c);
    if (target.maxWaitProbability !== undefined && r.waitProbability > target.maxWaitProbability) continue;
    if (target.maxMeanWait !== undefined && r.meanWait > target.maxMeanWait) continue;
    if (target.maxUtilization !== undefined && r.utilization > target.maxUtilization) continue;
    if (target.serviceLevel !== undefined && 1 - waitProbabilityAbove(r, target.serviceLevel.time) < target.serviceLevel.share) continue;
    return { servers: c, result: r };
  }
  throw new Error('serversNeeded: nie znaleziono liczby serwerów w zadanym zakresie');
}

/**
 * Krzywa „ściany": średnie czekanie przy kolejnych wykorzystaniach (tempo napływu = wykorzystanie × c × μ).
 * Pokazuje, że przejście z 80% na 95% wykorzystania wielokrotnie wydłuża czekanie.
 */
export function waitingCurve(serviceRate: number, servers: number, utilizations: Numbers): { utilization: Float64Array; meanWait: Float64Array; waitProbability: Float64Array } {
  const meanWait = new Float64Array(utilizations.length);
  const waitProbability = new Float64Array(utilizations.length);
  for (let i = 0; i < utilizations.length; i++) {
    const r = erlangC(utilizations[i] * servers * serviceRate, serviceRate, servers);
    meanWait[i] = r.meanWait;
    waitProbability[i] = r.waitProbability;
  }
  return { utilization: Float64Array.from(utilizations as ArrayLike<number>), meanWait, waitProbability };
}

/**
 * Zapas na szczyt: tempo projektowe = percentyl `percent` historycznych temp napływu (np. p95 z wieczornych godzin),
 * potem serversNeeded dla tego tempa. Średnie tempo zaniża potrzeby, bo kolejka „wybucha" właśnie w szczycie.
 */
export function capacityForPeak(arrivalRates: Numbers, percent: number, serviceRate: number, target: ServerTarget): { designRate: number; meanRate: number; servers: number; serversForMean: number; result: ErlangCResult } {
  if (arrivalRates.length === 0) throw new Error('capacityForPeak: brak historii temp');
  if (!(percent >= 0 && percent <= 100)) throw new Error('capacityForPeak: percentyl z zakresu 0…100');
  const designRate = percentile(arrivalRates, percent);
  let meanRate = 0;
  for (let i = 0; i < arrivalRates.length; i++) meanRate += arrivalRates[i] / arrivalRates.length;
  const peak = serversNeeded(designRate, serviceRate, target);
  const avg = serversNeeded(meanRate, serviceRate, target);
  return { designRate, meanRate, servers: peak.servers, serversForMean: avg.servers, result: peak.result };
}

export interface QueueSimulation {
  arrivals: Float64Array;
  serviceTimes: Float64Array;
  waits: Float64Array;
  /** Który serwer obsłużył gracza. */
  server: Uint16Array;
  /** Statystyki liczone po odrzuceniu `warmup` pierwszych graczy. */
  meanWait: number;
  waitProbability: number;
  meanTimeInSystem: number;
  /** Wykorzystanie = łączny czas obsługi / (serwery × czas od pierwszego przyjścia do ostatniego zakończenia). */
  utilization: number;
  warmup: number;
}

/**
 * Symulacja kolejki M/M/c zdarzenie po zdarzeniu (do porównania ze wzorem Erlanga C).
 * Dla każdego gracza: przyjście = poprzednie przyjście + losowy odstęp (wykładniczy, tempo λ), czas obsługi losowy (tempo μ);
 * gracz idzie do serwera, który zwolni się najwcześniej; czekanie = max(0, chwila zwolnienia − przyjście).
 * Pierwsi gracze trafiają na pusty system (zaniżone czekanie) — dlatego `warmup` pomija ich w statystykach.
 */
export function simulateQueue(arrivalRate: number, serviceRate: number, servers: number, customers: number, rng: Rng, warmup = 0): QueueSimulation {
  if (!(arrivalRate > 0) || !(serviceRate > 0)) throw new Error('simulateQueue: tempa muszą być dodatnie');
  if (!Number.isInteger(servers) || servers < 1 || servers > 65535) throw new Error('simulateQueue: liczba serwerów całkowita 1…65535');
  if (!Number.isInteger(customers) || customers < 1) throw new Error('simulateQueue: liczba graczy całkowita ≥ 1');
  if (!Number.isInteger(warmup) || warmup < 0 || warmup >= customers) throw new Error('simulateQueue: rozgrzewka całkowita z zakresu 0…graczy − 1');
  const arrivals = new Float64Array(customers);
  const serviceTimes = new Float64Array(customers);
  const waits = new Float64Array(customers);
  const server = new Uint16Array(customers);
  const freeAt = new Float64Array(servers);
  let clock = 0;
  let lastFinish = 0;
  for (let i = 0; i < customers; i++) {
    clock += -Math.log(1 - rng.float()) / arrivalRate;
    const service = -Math.log(1 - rng.float()) / serviceRate;
    let chosen = 0;
    for (let s = 1; s < servers; s++) if (freeAt[s] < freeAt[chosen]) chosen = s;
    const start = Math.max(clock, freeAt[chosen]);
    freeAt[chosen] = start + service;
    if (freeAt[chosen] > lastFinish) lastFinish = freeAt[chosen];
    arrivals[i] = clock;
    serviceTimes[i] = service;
    waits[i] = start - clock;
    server[i] = chosen;
  }
  let sumWait = 0, waited = 0, sumSystem = 0, totalService = 0;
  const counted = customers - warmup;
  for (let i = warmup; i < customers; i++) {
    sumWait += waits[i];
    if (waits[i] > 0) waited++;
    sumSystem += waits[i] + serviceTimes[i];
  }
  for (let i = 0; i < customers; i++) totalService += serviceTimes[i];
  return {
    arrivals, serviceTimes, waits, server,
    meanWait: sumWait / counted, waitProbability: waited / counted, meanTimeInSystem: sumSystem / counted,
    utilization: totalService / (servers * (lastFinish - arrivals[0])), warmup,
  };
}

