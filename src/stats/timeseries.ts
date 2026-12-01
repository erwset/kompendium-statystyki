/**
 * Szeregi czasowe (część 10 planu): autokorelacja, efektywna liczba obserwacji, różnicowanie, rozkład na
 * trend / sezon / resztę, opóźnienie wygładzania, prognozy jako „świat bez zmiany" z pasem niepewności,
 * karty kontrolne i progi anomalii, wykrywanie punktu zmiany, higiena okien czasowych, bootstrap blokowy.
 *
 * Szereg = tablica wartości w równych odstępach (np. dzień po dniu); numer punktu = czas.
 * Każda funkcja ma w komentarzu „wzór słowny"; większe wyniki mają `steps` (rachunek krok po kroku).
 * Cała losowość przez przekazany obiekt Rng. Wartości wzorcowe: tests/fixtures/generate_models.py → models.json
 * (statsmodels w środowisku nie ma — acf, pacf, Ljung–Box, seasonal_decompose, Holt–Winters przeliczone
 * w numpy niezależnie, wzorami statsmodels / Hyndmana „Forecasting: Principles and Practice").
 *
 * SPIS FUNKCJI
 *
 * Autokorelacja (10.2):
 *   acf(xs, maxLag)                         autokorelacja dla przesunięć 0…maxLag (jak statsmodels acf)
 *   acfBands(n, level?)                     pas „sam szum": ± kwantyl / pierwiastek z n
 *   acfBartlettBands(acf, n, level?)        pas Bartletta dla każdego przesunięcia (jak statsmodels acf(alpha=…))
 *   pacf(xs, maxLag)                        częściowa autokorelacja (Durbin–Levinson, statsmodels method='ldb')
 *   crossCorrelation(x, y, maxLag)          korelacja x teraz z y przesuniętym o k (k = −maxLag…maxLag)
 *   ljungBoxTable(xs, maxLag, modelDf?)     test Ljunga–Boxa dla każdego przesunięcia 1…maxLag (Q i p)
 *   effectiveSampleSize(xs, maxLag?)        ile „naprawdę niezależnych" obserwacji: n / (1 + 2 × suma autokorelacji)
 *   meanCIAutocorrelated(xs, level?)        przedział średniej z poprawką na autokorelację (obok naiwnego)
 *
 * Stacjonarność i różnicowanie (10.4):
 *   difference(xs, lag?, times?)            zmiany zamiast poziomów: x_t − x_{t−lag} (powtórzone `times` razy)
 *   undifference(changes, start)            z powrotem: suma narastająca od wartości startowej
 *   randomWalk(n, rng, sd?, start?)         błądzenie losowe: każdy krok = poprzedni + losowa zmiana
 *   simulateAR1(n, phi, sd, rng)            proces AR(1): teraz = phi × poprzednio + szum
 *
 * Składniki szeregu (10.1):
 *   classicalDecomposition(xs, period)      trend = wyśrodkowana średnia krocząca; sezon = średnia odchyleń na pozycję w cyklu
 *   simpleStl(xs, period, options?)         uproszczony STL: na zmianę wygładzanie trendu (LOESS) i uśrednianie sezonu
 *
 * Wygładzanie i opóźnienie (10.3):
 *   smoothingNoiseRatio(kind, param)        o ile razy wygładzanie zmniejsza rozrzut białego szumu
 *   smoothingDelay(kind, param)             średnie opóźnienie (w krokach) średniej kroczącej / wykładniczej
 *   stepResponseDelay(kind, param, frac?)   po ilu krokach wygładzona linia pokonuje `frac` skoku
 *
 * Prognozy — „co by było, gdyby nic się nie zmieniło" (10.5):
 *   meanForecast, naiveForecast, seasonalNaiveForecast, driftForecast      punkty odniesienia z pasem
 *   simpleExponentialSmoothing(xs, alpha, horizon, level?)                prosta średnia wykładnicza
 *   holtLinear(xs, alpha, beta, horizon, level?)                          poziom + nachylenie (Holt)
 *   holtWintersAdditive(xs, period, alpha, beta, gamma, horizon, level?)  poziom + nachylenie + sezon
 *   chooseAlpha(xs, candidates?)                                          α z najmniejszym błędem jednokrokowym
 *   fitAR(xs, order)                                                      model AR(p) MNK + prognoza z pasem (idea ARIMA)
 *   forecastAccuracy(actual, forecast, training?, period?)               MAE, RMSE, MAPE, MASE
 *   outsideBand(actual, lower, upper)                                     które obserwacje wyszły poza pas
 *
 * Anomalie (10.6):
 *   controlChart(xs, options?)              karta Shewharta (wartości indywidualne): średnia ± k × σ z okresu bazowego
 *   ewmaChart(xs, options?)                 karta EWMA z rosnącymi granicami
 *   cusumChart(xs, options)                 tabelaryczny CUSUM (górny i dolny) z progiem h
 *   seasonalThresholds(xs, period, opts?)   progi osobne dla każdej pozycji w cyklu (np. godziny doby)
 *   rollingRobustZ(xs, window)              odporny wynik z względem poprzedniego okna (mediana, MAD)
 *   falseAlarmsPerPeriod(k, checks, twoSided?)   oczekiwana liczba fałszywych alarmów przy progu k odchyleń
 *   thresholdForFalseAlarms(maxAlarms, checks, twoSided?)   próg k dający najwyżej tyle fałszywych alarmów
 *
 * Punkt zmiany (10.7):
 *   cusumPath(xs)                           skumulowane odchylenia od średniej; szczyt |S| = kandydat na zmianę
 *   meanShiftScan(xs, minSize?, level?)     najlepszy podział na „przed" i „po" + szanse dla każdej daty
 *   binarySegmentation(xs, options?)        wiele punktów zmiany: dziel, dopóki zysk > kara
 *
 * Higiena okien czasowych (10.8):
 *   alignToFullWeeks(startDay, endDay, weekStart?)   przycięcie okna do pełnych tygodni
 *   weekdayCounts(startDay, endDay)                  ile poniedziałków, wtorków… w oknie
 *   completeDays(firstTime, lastTime, dayLength?)    które dni są w danych w całości
 *
 * Bootstrap blokowy (10.2, 11.7):
 *   suggestBlockLength(n)                   zwyczajowa długość bloku ≈ pierwiastek trzeciego stopnia z n
 *   blockBootstrapSeries(xs, len, rng, circular?)    JEDEN wylosowany szereg z bloków (do animacji);
 *                                           pełny przedział: blockBootstrap z estimate.ts
 *
 * KONWENCJE i odstępstwa:
 *   • acf: mianownik n (statsmodels adjusted=False); pacf: Durbin–Levinson z tej acf (statsmodels method='ldb');
 *     domyślne pacf w statsmodels to 'yw' z mianownikiem n − k — wyniki różnią się w dalszych przesunięciach.
 *   • Dni numerujemy od 0, dzień tygodnia = dzień mod 7 (0 = poniedziałek), jak src/world/timeline.ts.
 *   • Pasy prognoz: rozkład normalny (jak fpp/R forecast), σ = pierwiastek ze średniej kwadratów błędów jednokrokowych.
 *   • Okna [początek, koniec) — koniec nie wchodzi.
 *   • Ten moduł ma własne acf i Ljunga–Boxa, rozpisane na przesunięcia do lekcji; katalog testów (htest-assoc)
 *     ma ich wersje „jednym wynikiem" — liczby są te same.
 */

import type { Rng } from './rng';
import { mean, median, mad, MAD_TO_SD, variance, movingAverage, exponentialSmoothing, type Numbers } from './describe';
import { chi2Sf, normalQuantile, normalSf, tQuantile } from './dist';
import { calcStep, leastSquaresCore, loess, type CalcStep } from './models';

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom musi być z zakresu (0, 1), dostałem ${level}`);
}

function checkLag(maxLag: number, n: number, where: string): void {
  if (!Number.isInteger(maxLag) || maxLag < 0 || maxLag >= n) throw new Error(`${where}: przesunięcie musi być całkowite z zakresu 0…${n - 1}, dostałem ${maxLag}`);
}

// ═════════════════════════════ autokorelacja ═════════════════════════════

/**
 * Autokorelacja (autocorrelation, ACF): jak bardzo szereg przypomina sam siebie przesunięty o k kroków.
 * Wzór słowny: r_k = suma po t ((x_t − średnia) × (x_{t−k} − średnia)) / suma po t ((x_t − średnia)²).
 * r_0 = 1. Zgodne ze statsmodels acf(x, nlags=maxLag, adjusted=False, fft=False).
 * Szereg stały → NaN dla k ≥ 1 (nie ma rozrzutu, którego można by szukać).
 */
export function acf(xs: Numbers, maxLag: number): Float64Array {
  const n = xs.length;
  checkLag(maxLag, n, 'acf');
  const m = mean(xs);
  let denominator = 0;
  for (let t = 0; t < n; t++) denominator += (xs[t] - m) ** 2;
  const out = new Float64Array(maxLag + 1);
  for (let k = 0; k <= maxLag; k++) {
    let s = 0;
    for (let t = k; t < n; t++) s += (xs[t] - m) * (xs[t - k] - m);
    out[k] = s / denominator;
  }
  return out;
}

/** Pas „to tylko szum" dla autokorelacji: ± kwantyl normalny / pierwiastek z n (np. ± 1,96 / √n). */
export function acfBands(n: number, level = 0.95): number {
  checkLevel(level, 'acfBands');
  return normalQuantile(0.5 + level / 2) / Math.sqrt(n);
}

/**
 * Pas Bartletta: szerokość pasu dla przesunięcia k zakłada, że autokorelacje do k − 1 są prawdziwe, a dalej zero.
 * Wzór słowny: błąd_k = pierwiastek z ((1 + 2 × suma r_j² dla j = 1…k − 1) / n); pas = ± kwantyl × błąd_k.
 * Zgodne z szerokością przedziałów statsmodels acf(…, alpha=1 − level) (tam pas jest wokół r_k).
 * Wynik[0] = 0 (r_0 = 1 zawsze).
 */
export function acfBartlettBands(acfValues: Numbers, n: number, level = 0.95): Float64Array {
  checkLevel(level, 'acfBartlettBands');
  const z = normalQuantile(0.5 + level / 2);
  const out = new Float64Array(acfValues.length);
  let sumSq = 0;
  for (let k = 1; k < acfValues.length; k++) {
    out[k] = z * Math.sqrt((1 + 2 * sumSq) / n);
    sumSq += acfValues[k] * acfValues[k];
  }
  return out;
}

/**
 * Częściowa autokorelacja (PACF): związek x_t z x_{t−k} PO odjęciu tego, co tłumaczą przesunięcia 1…k − 1.
 * Algorytm Durbina–Levinsona (słownie): dopasowujemy kolejno modele AR(1), AR(2), …; ostatni współczynnik
 * modelu AR(k) to częściowa autokorelacja k:
 *   φ_kk = (r_k − suma_j φ_{k−1,j} × r_{k−j}) / (1 − suma_j φ_{k−1,j} × r_j),
 *   φ_kj = φ_{k−1,j} − φ_kk × φ_{k−1,k−j}.
 * Zgodne ze statsmodels pacf(x, nlags, method='ldb'). AR(1) ma jedną wyraźną częściową autokorelację i potem zera.
 */
export function pacf(xs: Numbers, maxLag: number): Float64Array {
  const r = acf(xs, maxLag);
  const out = new Float64Array(maxLag + 1);
  out[0] = 1;
  let phi = new Float64Array(0);
  for (let k = 1; k <= maxLag; k++) {
    let num = r[k];
    let den = 1;
    for (let j = 1; j < k; j++) {
      num -= phi[j - 1] * r[k - j];
      den -= phi[j - 1] * r[j];
    }
    const phiKK = num / den;
    const next = new Float64Array(k);
    for (let j = 1; j < k; j++) next[j - 1] = phi[j - 1] - phiKK * phi[k - j - 1];
    next[k - 1] = phiKK;
    phi = next;
    out[k] = phiKK;
  }
  return out;
}

/**
 * Korelacja wzajemna (cross-correlation): korelacja x w chwili t z y w chwili t + k, dla k = −maxLag…maxLag.
 * Wzór słowny: c_k = suma po t ((x_t − średnia x) × (y_{t+k} − średnia y)) / (n × odchylenie x × odchylenie y)
 * (odchylenia przez n). Dodatnie k: y „spóźnia się" za x. Wynik: { lags, values } (lags rosnąco).
 * Uwaga: dwa błądzenia losowe dają tu duże wartości bez żadnego związku — najpierw różnicuj (lekcja 10.4).
 */
export function crossCorrelation(x: Numbers, y: Numbers, maxLag: number): { lags: Int32Array; values: Float64Array } {
  const n = x.length;
  if (y.length !== n) throw new Error('crossCorrelation: szeregi muszą mieć tę samą długość');
  checkLag(maxLag, n, 'crossCorrelation');
  const mx = mean(x);
  const my = mean(y);
  const sx = Math.sqrt(variance(x, 0));
  const sy = Math.sqrt(variance(y, 0));
  const lags = new Int32Array(2 * maxLag + 1);
  const values = new Float64Array(2 * maxLag + 1);
  for (let k = -maxLag; k <= maxLag; k++) {
    let s = 0;
    for (let t = Math.max(0, -k); t < Math.min(n, n - k); t++) s += (x[t] - mx) * (y[t + k] - my);
    lags[k + maxLag] = k;
    values[k + maxLag] = s / (n * sx * sy);
  }
  return { lags, values };
}

export interface LjungBoxRow {
  lag: number;
  acf: number;
  statistic: number;
  df: number;
  pValue: number;
}

/**
 * Test Ljunga–Boxa dla każdego przesunięcia h = 1…maxLag: czy autokorelacje 1…h są łącznie zerowe (sam szum)?
 * Wzór słowny: Q_h = n × (n + 2) × suma po k = 1…h (r_k² / (n − k));  wartość p z chi-kwadrat o (h − modelDf) stopniach.
 * modelDf — liczba parametrów dopasowanego modelu, gdy testujemy jego reszty (np. 1 dla AR(1)); wiersze z df ≤ 0 mają p = NaN.
 * Zgodne ze statsmodels acorr_ljungbox(x, lags=maxLag, model_df=modelDf).
 */
export function ljungBoxTable(xs: Numbers, maxLag: number, modelDf = 0): LjungBoxRow[] {
  const n = xs.length;
  if (maxLag < 1) throw new Error('ljungBoxTable: potrzeba przesunięcia ≥ 1');
  const r = acf(xs, maxLag);
  const rows: LjungBoxRow[] = [];
  let q = 0;
  for (let k = 1; k <= maxLag; k++) {
    q += (n * (n + 2) * r[k] * r[k]) / (n - k);
    const df = k - modelDf;
    rows.push({ lag: k, acf: r[k], statistic: q, df, pValue: df > 0 ? chi2Sf(q, df) : NaN });
  }
  return rows;
}

export interface EffectiveSampleSize {
  n: number;
  /** n / (1 + 2 × suma autokorelacji do pierwszej niedodatniej). */
  effectiveN: number;
  /** Prostsza wersja z samej r_1 (założenie AR(1)): n × (1 − r₁) / (1 + r₁). */
  effectiveNAR1: number;
  /** Ile przesunięć weszło do sumy. */
  lagsUsed: number;
  /** 1 + 2 × suma autokorelacji: ile razy wariancja średniej jest większa niż przy niezależnych punktach. */
  inflation: number;
  steps: CalcStep[];
}

/**
 * Efektywna liczba obserwacji (effective sample size), lekcja 10.2.
 * Wzór słowny: n_efektywne = n / (1 + 2 × (r₁ + r₂ + … + r_K)),
 *   gdzie sumujemy autokorelacje, dopóki są dodatnie (pierwsza ≤ 0 kończy sumę; najwyżej maxLag, domyślnie n / 4).
 * Dla AR(1) wychodzi ≈ n × (1 − r₁) / (1 + r₁) — podajemy obie wersje. Wynik obcięty do zakresu 1…n.
 * 1440 pomiarów minutowych z r₁ = 0,95 to ok. 37 „prawdziwych" obserwacji.
 */
export function effectiveSampleSize(xs: Numbers, maxLag = Math.floor(xs.length / 4)): EffectiveSampleSize {
  const n = xs.length;
  if (n < 3) throw new Error('effectiveSampleSize: potrzeba co najmniej 3 punktów');
  const K = Math.max(1, Math.min(maxLag, n - 1));
  const r = acf(xs, K);
  let sum = 0;
  let lagsUsed = 0;
  for (let k = 1; k <= K; k++) {
    if (!(r[k] > 0)) break;
    sum += r[k];
    lagsUsed = k;
  }
  const inflation = 1 + 2 * sum;
  const effectiveN = Math.min(n, Math.max(1, n / inflation));
  const r1 = r[1];
  const effectiveNAR1 = Math.min(n, Math.max(1, (n * (1 - r1)) / (1 + r1)));
  return {
    n, effectiveN, effectiveNAR1, lagsUsed, inflation,
    steps: [
      calcStep('r1', 'autokorelacja sąsiadów', r1, 'r₁'),
      calcStep('sumAcf', 'suma dodatnich autokorelacji', sum, 'r₁ + r₂ + … do pierwszej niedodatniej'),
      calcStep('inflation', 'mnożnik wariancji średniej', inflation, '1 + 2 × suma autokorelacji'),
      calcStep('effectiveN', 'efektywna liczba obserwacji', effectiveN, 'n / mnożnik'),
      calcStep('effectiveNAR1', 'wersja z samego r₁', effectiveNAR1, 'n × (1 − r₁) / (1 + r₁)'),
    ],
  };
}

/**
 * Przedział średniej z poprawką na autokorelację (lekcja 10.2) — obok naiwnego.
 * Wzór słowny: błąd naiwny = odchylenie / pierwiastek z n;  błąd poprawiony = odchylenie / pierwiastek z n_efektywnego;
 *   przedział = średnia ± kwantyl t(n_efektywne − 1) × błąd (dla naiwnego t(n − 1)).
 * KONWENCJA: stopnie swobody z n_efektywnego (niecałkowite) — przybliżenie, bez odpowiednika w scipy.
 */
export function meanCIAutocorrelated(xs: Numbers, level = 0.95): { mean: number; naive: [number, number]; adjusted: [number, number]; effectiveN: number } {
  checkLevel(level, 'meanCIAutocorrelated');
  const n = xs.length;
  const m = mean(xs);
  const s = Math.sqrt(variance(xs));
  const { effectiveN } = effectiveSampleSize(xs);
  const naiveHalf = tQuantile(0.5 + level / 2, n - 1) * (s / Math.sqrt(n));
  const adjHalf = tQuantile(0.5 + level / 2, Math.max(1, effectiveN - 1)) * (s / Math.sqrt(effectiveN));
  return { mean: m, naive: [m - naiveHalf, m + naiveHalf], adjusted: [m - adjHalf, m + adjHalf], effectiveN };
}

// ═════════════════════════════ różnicowanie i procesy ═════════════════════════════

/**
 * Różnicowanie (differencing): zamiana poziomów na zmiany. Wzór słowny: zmiana_t = x_t − x_{t−lag}.
 * Wynik krótszy o lag × times. lag = 7 przy danych dziennych = „ten dzień tygodnia minus tydzień wcześniej"
 * (różnicowanie sezonowe). Zgodne z numpy.diff (lag 1) i pandas diff(lag).
 */
export function difference(xs: Numbers, lag = 1, times = 1): Float64Array {
  if (!Number.isInteger(lag) || lag < 1 || !Number.isInteger(times) || times < 1) throw new Error('difference: lag i liczba powtórzeń muszą być całkowite ≥ 1');
  let current = Float64Array.from(xs as ArrayLike<number>);
  for (let r = 0; r < times; r++) {
    const next = new Float64Array(Math.max(0, current.length - lag));
    for (let t = 0; t < next.length; t++) next[t] = current[t + lag] - current[t];
    current = next;
  }
  return current;
}

/** Odwrotność różnicowania z przesunięciem 1: poziom_0 = start, poziom_t = poziom_{t−1} + zmiana_t. Wynik dłuższy o 1. */
export function undifference(changes: Numbers, start: number): Float64Array {
  const out = new Float64Array(changes.length + 1);
  out[0] = start;
  for (let t = 0; t < changes.length; t++) out[t + 1] = out[t] + changes[t];
  return out;
}

/** Błądzenie losowe (random walk): wartość_0 = start, wartość_t = wartość_{t−1} + szum normalny(0, sd). */
export function randomWalk(n: number, rng: Rng, sd = 1, start = 0): Float64Array {
  const out = new Float64Array(n);
  let level = start;
  for (let t = 0; t < n; t++) {
    if (t > 0) level += rng.normal(0, sd);
    out[t] = level;
  }
  return out;
}

/**
 * Proces AR(1): wartość_t = phi × wartość_{t−1} + szum normalny(0, sd).
 * Start z rozkładu stacjonarnego (odchylenie sd / pierwiastek z (1 − phi²)), więc szereg nie ma „rozbiegu".
 * KONWENCJA: `sd` to odchylenie SZUMU (zaburzenia); w src/world/timeline.ts σ oznacza rozrzut całkowity.
 */
export function simulateAR1(n: number, phi: number, sd: number, rng: Rng): Float64Array {
  if (!(Math.abs(phi) < 1)) throw new Error('simulateAR1: |phi| musi być < 1');
  const out = new Float64Array(n);
  let value = rng.normal(0, sd / Math.sqrt(1 - phi * phi));
  for (let t = 0; t < n; t++) {
    if (t > 0) value = phi * value + rng.normal(0, sd);
    out[t] = value;
  }
  return out;
}

// ═════════════════════════════ składniki szeregu ═════════════════════════════

export interface Decomposition {
  trend: Float64Array;
  seasonal: Float64Array;
  residual: Float64Array;
  /** Wzór sezonu dla pozycji 0…period − 1 (sumuje się do zera). */
  pattern: Float64Array;
  period: number;
}

/**
 * Dekompozycja klasyczna (addytywna): szereg = trend + sezon + reszta (lekcja 10.1).
 * Słownie:
 *   1. trend = wyśrodkowana średnia krocząca o długości okresu (dla parzystego okresu: okno okres + 1
 *      z połówkowymi wagami na końcach, „2 × m"); na brzegach brak trendu (NaN),
 *   2. odchylenie = szereg − trend,
 *   3. wzór sezonu dla pozycji i w cyklu = średnia odchyleń ze wszystkich cykli na tej pozycji,
 *      potem przesunięty tak, żeby sumował się do zera,
 *   4. reszta = szereg − trend − sezon.
 * Zgodne ze statsmodels seasonal_decompose(x, model='additive', period=period) (z NaN na brzegach).
 */
export function classicalDecomposition(xs: Numbers, period: number): Decomposition {
  const n = xs.length;
  if (!Number.isInteger(period) || period < 2 || n < 2 * period) throw new Error('classicalDecomposition: okres całkowity ≥ 2 i co najmniej dwa pełne cykle');
  const trend = new Float64Array(n).fill(NaN);
  const half = Math.floor(period / 2);
  for (let t = half; t < n - half; t++) {
    let s = 0;
    if (period % 2 === 1) {
      for (let j = -half; j <= half; j++) s += xs[t + j];
      trend[t] = s / period;
    } else {
      for (let j = -half; j <= half; j++) s += (j === -half || j === half ? 0.5 : 1) * xs[t + j];
      trend[t] = s / period;
    }
  }
  const pattern = new Float64Array(period);
  const counts = new Float64Array(period);
  for (let t = 0; t < n; t++) {
    if (Number.isNaN(trend[t])) continue;
    pattern[t % period] += xs[t] - trend[t];
    counts[t % period]++;
  }
  for (let i = 0; i < period; i++) pattern[i] /= counts[i];
  const patternMean = mean(pattern);
  for (let i = 0; i < period; i++) pattern[i] -= patternMean;
  const seasonal = Float64Array.from({ length: n }, (_, t) => pattern[t % period]);
  const residual = Float64Array.from({ length: n }, (_, t) => xs[t] - trend[t] - seasonal[t]);
  return { trend, seasonal, residual, pattern, period };
}

/**
 * Uproszczony STL (sezonowo-trendowy rozkład z lokalną regresją), lekcja 10.1 — trend jest na całej długości.
 * Słownie, powtarzane `iterations` razy (domyślnie 3), zaczynając od sezonu = 0:
 *   1. bez sezonu = szereg − sezon;  trend = LOESS po czasie z oknem `trendWindow` punktów
 *      (domyślnie najmniejsza liczba nieparzysta ≥ 1,5 × okres),
 *   2. odchylenie = szereg − trend;  wzór sezonu dla pozycji = średnia (albo mediana, robust = true) odchyleń
 *      na tej pozycji, wyśrodkowany do sumy zero,
 *   3. reszta = szereg − trend − sezon.
 * ODSTĘPSTWO od prawdziwego STL (statsmodels STL): sezon jest stały w czasie (bez wygładzania podserii LOESS-em)
 * i nie ma wag odpornych. Wzorzec liczony tym samym algorytmem w Pythonie.
 */
export function simpleStl(xs: Numbers, period: number, options: { iterations?: number; trendWindow?: number; robust?: boolean } = {}): Decomposition {
  const n = xs.length;
  if (!Number.isInteger(period) || period < 2 || n < 2 * period) throw new Error('simpleStl: okres całkowity ≥ 2 i co najmniej dwa pełne cykle');
  const iterations = options.iterations ?? 3;
  let trendWindow = options.trendWindow ?? Math.ceil(1.5 * period);
  if (trendWindow % 2 === 0) trendWindow++;
  const time = Float64Array.from({ length: n }, (_, t) => t);
  let seasonal: Float64Array = new Float64Array(n);
  let trend: Float64Array = new Float64Array(n);
  const pattern = new Float64Array(period);
  for (let it = 0; it < iterations; it++) {
    const deseasonalized = Float64Array.from({ length: n }, (_, t) => xs[t] - seasonal[t]);
    trend = loess(time, deseasonalized, { span: Math.min(1, trendWindow / n), degree: 1 });
    for (let i = 0; i < period; i++) {
      const values: number[] = [];
      for (let t = i; t < n; t += period) values.push(xs[t] - trend[t]);
      pattern[i] = options.robust ? median(values) : mean(values);
    }
    const patternMean = mean(pattern);
    for (let i = 0; i < period; i++) pattern[i] -= patternMean;
    seasonal = Float64Array.from({ length: n }, (_, t) => pattern[t % period]);
  }
  const residual = Float64Array.from({ length: n }, (_, t) => xs[t] - trend[t] - seasonal[t]);
  return { trend, seasonal, residual, pattern: Float64Array.from(pattern), period };
}

// ═════════════════════════════ wygładzanie i opóźnienie ═════════════════════════════

export type SmootherKind = 'moving-average' | 'exponential';

function checkSmoother(kind: SmootherKind, param: number): void {
  if (kind === 'moving-average' && !(Number.isInteger(param) && param >= 1)) throw new Error('okno średniej kroczącej musi być całkowite ≥ 1');
  if (kind === 'exponential' && !(param > 0 && param <= 1)) throw new Error('α musi być z (0, 1]');
}

/**
 * Ile razy wygładzanie zmniejsza odchylenie białego szumu (lekcja 10.3, strona „mniej szumu").
 * Średnia krocząca z okna w: 1 / pierwiastek z w.  Wykładnicza z α: pierwiastek z (α / (2 − α)).
 */
export function smoothingNoiseRatio(kind: SmootherKind, param: number): number {
  checkSmoother(kind, param);
  return kind === 'moving-average' ? 1 / Math.sqrt(param) : Math.sqrt(param / (2 - param));
}

/**
 * Średnie opóźnienie wygładzania (lekcja 10.3, strona „później widać zmianę") — „wiek" informacji w wygładzonej wartości.
 * Średnia krocząca (końcowa) z okna w: (w − 1) / 2 kroków.  Wykładnicza z α: (1 − α) / α kroków.
 */
export function smoothingDelay(kind: SmootherKind, param: number): number {
  checkSmoother(kind, param);
  return kind === 'moving-average' ? (param - 1) / 2 : (1 - param) / param;
}

/**
 * Po ilu krokach od skoku (z 0 na 1) wygładzona linia przekracza `fraction` skoku (domyślnie połowę).
 * Liczone wprost: wygładzamy szereg „zera, potem jedynki" i szukamy pierwszego przekroczenia.
 * 0 = już w chwili skoku.
 */
export function stepResponseDelay(kind: SmootherKind, param: number, fraction = 0.5): number {
  checkSmoother(kind, param);
  if (!(fraction > 0 && fraction < 1)) throw new Error('stepResponseDelay: frakcja musi być z (0, 1)');
  const before = kind === 'moving-average' ? param : 1;
  const length = before + (kind === 'moving-average' ? param : Math.ceil(Math.log(1 - fraction) / Math.log(1 - Math.min(param, 0.999999))) + 2);
  const step = Float64Array.from({ length }, (_, t) => (t >= before ? 1 : 0));
  const smooth = kind === 'moving-average' ? movingAverage(step, param, 'trailing') : exponentialSmoothing(step, param);
  for (let t = before; t < length; t++) if (smooth[t] >= fraction - 1e-12) return t - before;
  return NaN;
}

// ═════════════════════════════ prognozy ═════════════════════════════

export interface Forecast {
  method: string;
  /** Prognoza punktowa dla kroków 1…horizon po końcu szeregu. */
  mean: Float64Array;
  lower: Float64Array;
  upper: Float64Array;
  /** Prognozy jednokrokowe w próbie (NaN tam, gdzie metoda nie ma jeszcze z czego prognozować). */
  fitted: Float64Array;
  /** Odchylenie błędów jednokrokowych. */
  residualSd: number;
  level: number;
  steps: CalcStep[];
}

/** σ = pierwiastek ze średniej kwadratów błędów jednokrokowych (pomijając NaN). */
function oneStepSd(xs: Numbers, fitted: Numbers): number {
  let s = 0, c = 0;
  for (let t = 0; t < xs.length; t++) {
    if (Number.isNaN(fitted[t])) continue;
    s += (xs[t] - fitted[t]) ** 2;
    c++;
  }
  return Math.sqrt(s / c);
}

function makeForecast(method: string, point: (h: number) => number, widthFactor: (h: number) => number, xs: Numbers, fitted: Float64Array, horizon: number, level: number, sdOverride?: number): Forecast {
  checkLevel(level, method);
  if (!Number.isInteger(horizon) || horizon < 1) throw new Error(`${method}: horyzont musi być całkowity ≥ 1`);
  const residualSd = sdOverride ?? oneStepSd(xs, fitted);
  const z = normalQuantile(0.5 + level / 2);
  const out: Forecast = { method, mean: new Float64Array(horizon), lower: new Float64Array(horizon), upper: new Float64Array(horizon), fitted, residualSd, level, steps: [] };
  for (let h = 1; h <= horizon; h++) {
    const m = point(h);
    const half = z * residualSd * widthFactor(h);
    out.mean[h - 1] = m;
    out.lower[h - 1] = m - half;
    out.upper[h - 1] = m + half;
  }
  out.steps = [
    calcStep('residualSd', 'odchylenie błędów jednokrokowych', residualSd, 'pierwiastek ze średniej (wartość − prognoza na krok naprzód)²'),
    calcStep('z', 'kwantyl normalny', z),
    calcStep('firstHalfWidth', 'połowa szerokości pasu w 1. kroku', z * residualSd * widthFactor(1), 'kwantyl × odchylenie × mnożnik horyzontu'),
  ];
  return out;
}

/**
 * Prognoza średnią: każda przyszła wartość = średnia całej historii.
 * Pas: ± z × odchylenie (z n − 1) × pierwiastek z (1 + 1/n).
 */
export function meanForecast(xs: Numbers, horizon: number, level = 0.95): Forecast {
  const n = xs.length;
  const m = mean(xs);
  const s = Math.sqrt(variance(xs));
  const fitted = new Float64Array(n).fill(m);
  return makeForecast('mean', () => m, () => Math.sqrt(1 + 1 / n), xs, fitted, horizon, level, s);
}

/**
 * Prognoza naiwna (naive): jutro będzie jak dziś. Prognoza na h kroków = ostatnia wartość.
 * Pas: ± z × σ × pierwiastek z h (błądzenie losowe — niepewność rośnie z pierwiastkiem horyzontu).
 */
export function naiveForecast(xs: Numbers, horizon: number, level = 0.95): Forecast {
  const n = xs.length;
  if (n < 2) throw new Error('naiveForecast: potrzeba co najmniej 2 punktów');
  const fitted = Float64Array.from({ length: n }, (_, t) => (t === 0 ? NaN : xs[t - 1]));
  return makeForecast('naive', () => xs[n - 1], (h) => Math.sqrt(h), xs, fitted, horizon, level);
}

/**
 * Prognoza naiwna sezonowa (seasonal naive): jak w tym samym miejscu poprzedniego cyklu (np. tydzień temu).
 * Prognoza na h kroków = wartość z ostatniego pełnego cyklu na tej samej pozycji.
 * Pas: ± z × σ × pierwiastek z (liczba pełnych cykli w horyzoncie + 1), σ z błędów „x_t − x_{t−okres}".
 * Najważniejszy punkt odniesienia przy danych z rytmem tygodniowym (lekcja 10.5).
 */
export function seasonalNaiveForecast(xs: Numbers, period: number, horizon: number, level = 0.95): Forecast {
  const n = xs.length;
  if (!Number.isInteger(period) || period < 1 || n <= period) throw new Error('seasonalNaiveForecast: potrzeba więcej punktów niż okres');
  const fitted = Float64Array.from({ length: n }, (_, t) => (t < period ? NaN : xs[t - period]));
  return makeForecast(
    'seasonal-naive',
    (h) => xs[n - period + ((h - 1) % period)],
    (h) => Math.sqrt(Math.floor((h - 1) / period) + 1),
    xs, fitted, horizon, level,
  );
}

/**
 * Prognoza z dryfem (drift): przedłużenie linii od pierwszej do ostatniej obserwacji.
 * nachylenie = (ostatnia − pierwsza) / (n − 1);  prognoza = ostatnia + h × nachylenie.
 * Pas: ± z × σ × pierwiastek z (h × (1 + h / (n − 1))).
 */
export function driftForecast(xs: Numbers, horizon: number, level = 0.95): Forecast {
  const n = xs.length;
  if (n < 3) throw new Error('driftForecast: potrzeba co najmniej 3 punktów');
  const slope = (xs[n - 1] - xs[0]) / (n - 1);
  const fitted = Float64Array.from({ length: n }, (_, t) => (t === 0 ? NaN : xs[t - 1] + slope));
  return makeForecast('drift', (h) => xs[n - 1] + h * slope, (h) => Math.sqrt(h * (1 + h / (n - 1))), xs, fitted, horizon, level);
}

/**
 * Prosta średnia wykładnicza (simple exponential smoothing) jako metoda prognozy.
 * poziom_0 = x_0;  poziom_t = α × x_t + (1 − α) × poziom_{t−1};  prognoza na krok naprzód = poprzedni poziom;
 * prognoza na h kroków = ostatni poziom (płaska linia).
 * Pas: ± z × σ × pierwiastek z (1 + (h − 1) × α²).
 * Zgodne z statsmodels SimpleExpSmoothing(x, initialization_method='known', initial_level=x[0]).fit(smoothing_level=α).
 */
export function simpleExponentialSmoothing(xs: Numbers, alpha: number, horizon: number, level = 0.95): Forecast {
  if (!(alpha > 0 && alpha <= 1)) throw new Error('simpleExponentialSmoothing: α musi być z (0, 1]');
  const n = xs.length;
  if (n < 2) throw new Error('simpleExponentialSmoothing: potrzeba co najmniej 2 punktów');
  const fitted = new Float64Array(n);
  let lvl = xs[0];
  for (let t = 0; t < n; t++) {
    fitted[t] = lvl;
    lvl = alpha * xs[t] + (1 - alpha) * lvl;
  }
  const out = makeForecast('ses', () => lvl, (h) => Math.sqrt(1 + (h - 1) * alpha * alpha), xs, fitted, horizon, level);
  out.steps.unshift(calcStep('level', 'ostatni poziom', lvl, 'α × wartość + (1 − α) × poprzedni poziom'));
  return out;
}

/**
 * Metoda Holta (poziom + nachylenie).
 * Start: poziom = x_0, nachylenie = x_1 − x_0.  Dla każdego t ≥ 1:
 *   prognoza jednokrokowa = poziom + nachylenie,
 *   nowy poziom = α × x_t + (1 − α) × (poziom + nachylenie),
 *   nowe nachylenie = β × (nowy poziom − poziom) + (1 − β) × nachylenie.
 * Prognoza na h kroków = poziom + h × nachylenie. Pas (Hyndman, fpp tab. 8.8):
 *   ± z × σ × pierwiastek z (1 + (h − 1) × (α² + α β h + β² h (2h − 1) / 6)).
 */
export function holtLinear(xs: Numbers, alpha: number, beta: number, horizon: number, level = 0.95): Forecast {
  const n = xs.length;
  if (n < 3) throw new Error('holtLinear: potrzeba co najmniej 3 punktów');
  if (!(alpha > 0 && alpha <= 1 && beta >= 0 && beta <= 1)) throw new Error('holtLinear: α z (0, 1], β z [0, 1]');
  let lvl = xs[0];
  let slope = xs[1] - xs[0];
  const fitted = new Float64Array(n).fill(NaN);
  for (let t = 1; t < n; t++) {
    fitted[t] = lvl + slope;
    const newLevel = alpha * xs[t] + (1 - alpha) * (lvl + slope);
    slope = beta * (newLevel - lvl) + (1 - beta) * slope;
    lvl = newLevel;
  }
  const out = makeForecast('holt', (h) => lvl + h * slope, (h) => Math.sqrt(1 + (h - 1) * (alpha * alpha + alpha * beta * h + (beta * beta * h * (2 * h - 1)) / 6)), xs, fitted, horizon, level);
  out.steps.unshift(calcStep('level', 'ostatni poziom', lvl), calcStep('slope', 'ostatnie nachylenie', slope));
  return out;
}

/**
 * Metoda Holta–Wintersa addytywna (poziom + nachylenie + sezon).
 * Start z dwóch pierwszych cykli: poziom = średnia 1. cyklu, nachylenie = (średnia 2. cyklu − średnia 1.) / okres,
 * sezon_i = x_i − poziom (i w 1. cyklu). Dla t ≥ okres:
 *   prognoza jednokrokowa = poziom + nachylenie + sezon(t − okres),
 *   nowy poziom = α × (x_t − sezon(t − okres)) + (1 − α) × (poziom + nachylenie),
 *   nowe nachylenie = β × (nowy poziom − poziom) + (1 − β) × nachylenie,
 *   sezon(t) = γ × (x_t − poziom − nachylenie) + (1 − γ) × sezon(t − okres)   (poziom i nachylenie sprzed aktualizacji).
 * Prognoza na h = poziom + h × nachylenie + sezon z ostatniego cyklu na tej pozycji.
 * Pas: ± z × σ × pierwiastek z (1 + suma_{j=1}^{h−1} c_j²),  c_j = α (1 + j β) + γ, gdy j jest wielokrotnością okresu, inaczej bez γ.
 */
export function holtWintersAdditive(xs: Numbers, period: number, alpha: number, beta: number, gamma: number, horizon: number, level = 0.95): Forecast {
  const n = xs.length;
  if (!Number.isInteger(period) || period < 2 || n < 2 * period + 1) throw new Error('holtWintersAdditive: potrzeba więcej niż dwóch pełnych cykli');
  let firstMean = 0, secondMean = 0;
  for (let i = 0; i < period; i++) {
    firstMean += xs[i] / period;
    secondMean += xs[period + i] / period;
  }
  let lvl = firstMean;
  let slope = (secondMean - firstMean) / period;
  const season = new Float64Array(n + horizon);
  for (let i = 0; i < period; i++) season[i] = xs[i] - firstMean;
  const fitted = new Float64Array(n).fill(NaN);
  for (let t = period; t < n; t++) {
    const s = season[t - period];
    fitted[t] = lvl + slope + s;
    const newLevel = alpha * (xs[t] - s) + (1 - alpha) * (lvl + slope);
    season[t] = gamma * (xs[t] - lvl - slope) + (1 - gamma) * s;
    slope = beta * (newLevel - lvl) + (1 - beta) * slope;
    lvl = newLevel;
  }
  const width = (h: number) => {
    let s = 1;
    for (let j = 1; j < h; j++) {
      const c = alpha * (1 + j * beta) + (j % period === 0 ? gamma : 0);
      s += c * c;
    }
    return Math.sqrt(s);
  };
  const out = makeForecast('holt-winters', (h) => lvl + h * slope + season[n - period + ((h - 1) % period)], width, xs, fitted, horizon, level);
  out.steps.unshift(calcStep('level', 'ostatni poziom', lvl), calcStep('slope', 'ostatnie nachylenie', slope), calcStep('season', 'ostatni cykl sezonu', Array.from(season.subarray(n - period, n))));
  return out;
}

/**
 * Wybór α dla prostej średniej wykładniczej: ta z kandydatów (domyślnie 0,05; 0,10; …; 1), dla której suma kwadratów
 * błędów jednokrokowych jest najmniejsza. Zwraca też całą krzywą błędu (do wykresu).
 */
export function chooseAlpha(xs: Numbers, candidates: Numbers = Array.from({ length: 20 }, (_, i) => (i + 1) / 20)): { alpha: number; sse: Float64Array } {
  const sse = new Float64Array(candidates.length);
  let best = 0;
  for (let c = 0; c < candidates.length; c++) {
    const a = candidates[c];
    let lvl = xs[0];
    let s = 0;
    for (let t = 1; t < xs.length; t++) {
      lvl = a * xs[t - 1] + (1 - a) * lvl;
      s += (xs[t] - lvl) ** 2;
    }
    sse[c] = s;
    if (s < sse[best]) best = c;
  }
  return { alpha: candidates[best], sse };
}

export interface ARModel {
  order: number;
  /** Przesunięcie (stała) i współczynniki φ₁…φ_p. */
  intercept: number;
  phi: Float64Array;
  /** Średnia procesu = stała / (1 − suma φ). */
  processMean: number;
  residualSd: number;
  fitted: Float64Array;
  forecast(horizon: number, level?: number): Forecast;
}

/**
 * Model autoregresyjny AR(p) dopasowany najmniejszymi kwadratami (warunkowo na p pierwszych wartościach).
 * Model słownie: x_t = stała + φ₁ × x_{t−1} + … + φ_p × x_{t−p} + szum.
 * σ² = suma kwadratów reszt / (liczba równań − p − 1).
 * Prognoza: wstawiamy kolejne prognozy w miejsce nieznanych wartości.
 * Pas: ± z × σ × pierwiastek z (ψ₀² + … + ψ_{h−1}²), gdzie ψ₀ = 1, ψ_j = suma_i φ_i × ψ_{j−i} —
 *   „ile szumu z każdego przyszłego kroku dociera do prognozy". To „AR" w ARIMA; „I" = różnicowanie (difference).
 * Zgodne ze statsmodels AutoReg(x, lags=p, trend='c').fit() (params, sigma2 × n_eq / (n_eq − p − 1)).
 */
export function fitAR(xs: Numbers, order: number): ARModel {
  const n = xs.length;
  if (!Number.isInteger(order) || order < 1 || n < 2 * order + 3) throw new Error('fitAR: rząd całkowity ≥ 1 i dość danych');
  const rows: number[][] = [];
  const target: number[] = [];
  for (let t = order; t < n; t++) {
    const row = [1];
    for (let i = 1; i <= order; i++) row.push(xs[t - i]);
    rows.push(row);
    target.push(xs[t]);
  }
  const core = leastSquaresCore(rows, target);
  const intercept = core.coefficients[0];
  const phi = core.coefficients.slice(1);
  let rss = 0;
  for (const e of core.residuals) rss += e * e;
  const residualSd = Math.sqrt(rss / (target.length - order - 1));
  let sumPhi = 0;
  for (const p of phi) sumPhi += p;
  const fitted = new Float64Array(n).fill(NaN);
  for (let t = order; t < n; t++) fitted[t] = core.fitted[t - order];
  const forecast = (horizon: number, level = 0.95): Forecast => {
    const history = Array.from(xs as ArrayLike<number>);
    const points: number[] = [];
    for (let h = 0; h < horizon; h++) {
      let v = intercept;
      for (let i = 1; i <= order; i++) v += phi[i - 1] * history[history.length - i];
      history.push(v);
      points.push(v);
    }
    const psi = [1];
    for (let j = 1; j < horizon; j++) {
      let s = 0;
      for (let i = 1; i <= Math.min(order, j); i++) s += phi[i - 1] * psi[j - i];
      psi.push(s);
    }
    const cum: number[] = [];
    let acc = 0;
    for (const p of psi) {
      acc += p * p;
      cum.push(Math.sqrt(acc));
    }
    return makeForecast(`ar(${order})`, (h) => points[h - 1], (h) => cum[h - 1], xs, fitted, horizon, level, residualSd);
  };
  return { order, intercept, phi, processMean: intercept / (1 - sumPhi), residualSd, fitted, forecast };
}

/**
 * Trafność prognozy na danych, których metoda nie widziała.
 * MAE = średnia |błąd|;  RMSE = pierwiastek ze średniej błąd²;  MAPE = średnia |błąd / wartość| × 100 (bez zer);
 * MASE = MAE / średni |błąd prognozy naiwnej (sezonowej, gdy period > 1) na danych uczących| — < 1: lepiej niż naiwna.
 */
export function forecastAccuracy(actual: Numbers, forecast: Numbers, training?: Numbers, period = 1): { mae: number; rmse: number; mape: number; mase: number } {
  if (actual.length !== forecast.length) throw new Error('forecastAccuracy: różne długości');
  let ae = 0, se = 0, ape = 0, apeCount = 0;
  for (let i = 0; i < actual.length; i++) {
    const e = actual[i] - forecast[i];
    ae += Math.abs(e);
    se += e * e;
    if (actual[i] !== 0) {
      ape += Math.abs(e / actual[i]);
      apeCount++;
    }
  }
  const mae = ae / actual.length;
  let mase = NaN;
  if (training && training.length > period) {
    let scale = 0;
    for (let t = period; t < training.length; t++) scale += Math.abs(training[t] - training[t - period]);
    mase = mae / (scale / (training.length - period));
  }
  return { mae, rmse: Math.sqrt(se / actual.length), mape: apeCount ? (100 * ape) / apeCount : NaN, mase };
}

/** Które obserwacje wypadły poza pas prognozy: numery, kierunek i odsetek. */
export function outsideBand(actual: Numbers, lower: Numbers, upper: Numbers): { indices: number[]; above: number[]; below: number[]; share: number } {
  const above: number[] = [];
  const below: number[] = [];
  const m = Math.min(actual.length, lower.length, upper.length);
  for (let i = 0; i < m; i++) {
    if (actual[i] > upper[i]) above.push(i);
    else if (actual[i] < lower[i]) below.push(i);
  }
  const indices = [...above, ...below].sort((a, b) => a - b);
  return { indices, above, below, share: m ? indices.length / m : NaN };
}

// ═════════════════════════════ anomalie ═════════════════════════════

export interface ControlChart {
  center: number;
  sigma: number;
  upper: number;
  lower: number;
  /** Numery punktów poza granicami (tylko po okresie bazowym, gdy `onlyAfterBaseline`). */
  alarms: number[];
  steps: CalcStep[];
}

/**
 * Karta kontrolna Shewharta dla wartości indywidualnych (lekcja 10.6).
 * Słownie: na okresie bazowym (pierwsze `baselineLength` punktów, domyślnie wszystkie) policz
 *   środek = średnia, σ = odchylenie (sigma: 'sd') albo średni ruchomy rozstęp / 1,128 (sigma: 'moving-range',
 *   odporne na powolny dryf), granice = środek ± k × σ (domyślnie k = 3). Alarm = punkt poza granicami.
 */
export function controlChart(xs: Numbers, options: { baselineLength?: number; k?: number; sigma?: 'sd' | 'moving-range'; onlyAfterBaseline?: boolean } = {}): ControlChart {
  const n = xs.length;
  const base = options.baselineLength ?? n;
  if (!(base >= 2 && base <= n)) throw new Error('controlChart: okres bazowy musi mieć 2…n punktów');
  const k = options.k ?? 3;
  const baseline = Array.from({ length: base }, (_, i) => xs[i]);
  const center = mean(baseline);
  let sigma: number;
  let mrBar = NaN;
  if (options.sigma === 'moving-range') {
    let s = 0;
    for (let i = 1; i < base; i++) s += Math.abs(baseline[i] - baseline[i - 1]);
    mrBar = s / (base - 1);
    sigma = mrBar / 1.128;
  } else sigma = Math.sqrt(variance(baseline));
  const upper = center + k * sigma;
  const lower = center - k * sigma;
  const alarms: number[] = [];
  for (let t = options.onlyAfterBaseline ? base : 0; t < n; t++) if (xs[t] > upper || xs[t] < lower) alarms.push(t);
  return {
    center, sigma, upper, lower, alarms,
    steps: [
      calcStep('center', 'linia środkowa', center, 'średnia z okresu bazowego'),
      ...(options.sigma === 'moving-range' ? [calcStep('mrBar', 'średni ruchomy rozstęp', mrBar, 'średnia |wartość − poprzednia|')] : []),
      calcStep('sigma', 'σ', sigma, options.sigma === 'moving-range' ? 'średni ruchomy rozstęp / 1,128' : 'odchylenie z okresu bazowego'),
      calcStep('upper', 'górna granica', upper, 'środek + k × σ'),
      calcStep('lower', 'dolna granica', lower, 'środek − k × σ'),
    ],
  };
}

/**
 * Karta EWMA: wygładzona wykładniczo wartość z granicami, które rosną do stałej szerokości.
 * z_t = λ × x_t + (1 − λ) × z_{t−1}, z_{−1} = środek;
 * granice_t = środek ± L × σ × pierwiastek z (λ / (2 − λ) × (1 − (1 − λ)^(2(t + 1)))).
 * Środek i σ z okresu bazowego (domyślnie całość). Wyłapuje małe, trwałe przesunięcia szybciej niż Shewhart.
 */
export function ewmaChart(xs: Numbers, options: { lambda?: number; L?: number; baselineLength?: number } = {}): { ewma: Float64Array; upper: Float64Array; lower: Float64Array; center: number; sigma: number; alarms: number[] } {
  const n = xs.length;
  const lambda = options.lambda ?? 0.2;
  const L = options.L ?? 3;
  const base = options.baselineLength ?? n;
  if (!(lambda > 0 && lambda <= 1)) throw new Error('ewmaChart: λ z (0, 1]');
  const baseline = Array.from({ length: base }, (_, i) => xs[i]);
  const center = mean(baseline);
  const sigma = Math.sqrt(variance(baseline));
  const ewma = new Float64Array(n);
  const upper = new Float64Array(n);
  const lower = new Float64Array(n);
  const alarms: number[] = [];
  let z = center;
  for (let t = 0; t < n; t++) {
    z = lambda * xs[t] + (1 - lambda) * z;
    ewma[t] = z;
    const half = L * sigma * Math.sqrt((lambda / (2 - lambda)) * (1 - (1 - lambda) ** (2 * (t + 1))));
    upper[t] = center + half;
    lower[t] = center - half;
    if (z > upper[t] || z < lower[t]) alarms.push(t);
  }
  return { ewma, upper, lower, center, sigma, alarms };
}

/**
 * Tabelaryczny CUSUM (lekcje 10.6, 10.7): sumuje małe odchylenia, aż uzbiera się dowód.
 * W jednostkach σ: u_t = (x_t − cel) / σ;
 *   górna_t = max(0, górna_{t−1} + u_t − k),  dolna_t = max(0, dolna_{t−1} − u_t − k),
 *   alarm, gdy górna albo dolna > h (domyślnie k = 0,5, h = 5: wykrywa przesunięcie o ok. 1 σ).
 * Po alarmie suma wraca do zera (reset = true). `changeStart` = ostatnia chwila, w której suma była zerem przed alarmem —
 * oszacowanie, kiedy zmiana się zaczęła.
 */
export function cusumChart(xs: Numbers, options: { target: number; sd: number; k?: number; h?: number; reset?: boolean }): { upper: Float64Array; lower: Float64Array; alarms: { index: number; direction: 'up' | 'down'; changeStart: number }[] } {
  const { target, sd } = options;
  if (!(sd > 0)) throw new Error('cusumChart: odchylenie musi być dodatnie');
  const k = options.k ?? 0.5;
  const h = options.h ?? 5;
  const reset = options.reset ?? true;
  const n = xs.length;
  const upper = new Float64Array(n);
  const lower = new Float64Array(n);
  const alarms: { index: number; direction: 'up' | 'down'; changeStart: number }[] = [];
  let up = 0, down = 0, lastZeroUp = -1, lastZeroDown = -1;
  for (let t = 0; t < n; t++) {
    const u = (xs[t] - target) / sd;
    up = Math.max(0, up + u - k);
    down = Math.max(0, down - u - k);
    if (up === 0) lastZeroUp = t;
    if (down === 0) lastZeroDown = t;
    upper[t] = up;
    lower[t] = down;
    if (up > h || down > h) {
      const direction = up > h ? 'up' : 'down';
      alarms.push({ index: t, direction, changeStart: (direction === 'up' ? lastZeroUp : lastZeroDown) + 1 });
      if (reset) {
        up = 0;
        down = 0;
        lastZeroUp = t;
        lastZeroDown = t;
      }
    }
  }
  return { upper, lower, alarms };
}

/**
 * Progi sezonowe (lekcja 10.6): osobny środek i rozrzut dla każdej pozycji w cyklu (np. godziny doby),
 * liczone z okresu bazowego. robust = true (domyślnie): mediana i MAD × 1,4826, inaczej średnia i odchylenie.
 * próg_t = środek(pozycja t) ± k × rozrzut(pozycja t). Alarm = punkt poza progami.
 */
export function seasonalThresholds(xs: Numbers, period: number, options: { k?: number; robust?: boolean; baselineLength?: number } = {}): { center: Float64Array; spread: Float64Array; lower: Float64Array; upper: Float64Array; alarms: number[] } {
  const n = xs.length;
  const k = options.k ?? 3;
  const robust = options.robust ?? true;
  const base = options.baselineLength ?? n;
  const center = new Float64Array(period);
  const spread = new Float64Array(period);
  for (let i = 0; i < period; i++) {
    const values: number[] = [];
    for (let t = i; t < base; t += period) values.push(xs[t]);
    if (values.length < 2) throw new Error('seasonalThresholds: za mało cykli w okresie bazowym');
    center[i] = robust ? median(values) : mean(values);
    spread[i] = robust ? mad(values) * MAD_TO_SD : Math.sqrt(variance(values));
  }
  const lower = Float64Array.from({ length: n }, (_, t) => center[t % period] - k * spread[t % period]);
  const upper = Float64Array.from({ length: n }, (_, t) => center[t % period] + k * spread[t % period]);
  const alarms: number[] = [];
  for (let t = 0; t < n; t++) if (xs[t] > upper[t] || xs[t] < lower[t]) alarms.push(t);
  return { center, spread, lower, upper, alarms };
}

/**
 * Odporny wynik z względem POPRZEDNIEGO okna (bez bieżącego punktu):
 *   z_t = (x_t − mediana z x_{t−window}…x_{t−1}) / (MAD tego okna × 1,4826). Pierwsze `window` punktów: NaN.
 * Pojedyncze wyskoki w oknie nie psują progu (w przeciwieństwie do średniej i odchylenia). MAD = 0 → NaN.
 */
export function rollingRobustZ(xs: Numbers, window: number): Float64Array {
  if (!Number.isInteger(window) || window < 3) throw new Error('rollingRobustZ: okno całkowite ≥ 3');
  const out = new Float64Array(xs.length).fill(NaN);
  for (let t = window; t < xs.length; t++) {
    const past = Array.from({ length: window }, (_, j) => xs[t - window + j]);
    const scale = mad(past) * MAD_TO_SD;
    out[t] = scale > 0 ? (xs[t] - median(past)) / scale : NaN;
  }
  return out;
}

/**
 * Oczekiwana liczba fałszywych alarmów (lekcje 10.6 i 2.7): przy progu k odchyleń i `checks` niezależnych
 * sprawdzeniach w okresie (np. 168 godzin w tygodniu) = sprawdzenia × szansa wyjścia czystego szumu poza próg
 * (dwustronnie: 2 × ogon normalny). Zakłada szum normalny i niezależny — autokorelacja zmienia rachunek.
 */
export function falseAlarmsPerPeriod(k: number, checks: number, twoSided = true): number {
  return checks * (twoSided ? 2 : 1) * normalSf(k);
}

/** Próg k (w odchyleniach) dający średnio najwyżej `maxAlarms` fałszywych alarmów na `checks` sprawdzeń. */
export function thresholdForFalseAlarms(maxAlarms: number, checks: number, twoSided = true): number {
  if (!(maxAlarms > 0 && maxAlarms < checks)) throw new Error('thresholdForFalseAlarms: liczba alarmów z (0, liczba sprawdzeń)');
  const tail = maxAlarms / checks / (twoSided ? 2 : 1);
  return normalQuantile(1 - tail);
}

// ═════════════════════════════ punkt zmiany ═════════════════════════════

/**
 * Ścieżka CUSUM do wykrywania zmiany: S_t = suma po i ≤ t (x_i − średnia całości).
 * Przed przesunięciem w górę suma spada (wartości poniżej średniej), potem rośnie — „dołek" wskazuje zmianę.
 * `changeIndex` = numer pierwszego punktu PO zmianie (pozycja największego |S| + 1).
 */
export function cusumPath(xs: Numbers): { path: Float64Array; changeIndex: number } {
  const n = xs.length;
  const m = mean(xs);
  const path = new Float64Array(n);
  let s = 0, best = -1, bestAbs = -1;
  for (let t = 0; t < n; t++) {
    s += xs[t] - m;
    path[t] = s;
    if (t < n - 1 && Math.abs(s) > bestAbs) {
      bestAbs = Math.abs(s);
      best = t;
    }
  }
  return { path, changeIndex: best + 1 };
}

export interface MeanShiftScan {
  /** Numer pierwszego punktu „po" w najlepszym podziale. */
  changeIndex: number;
  meanBefore: number;
  meanAfter: number;
  shift: number;
  /** Rozrzut bez podziału (suma kwadratów odchyleń od średniej całości) i przy najlepszym podziale. */
  totalCost: number;
  bestCost: number;
  /** Suma kwadratów odchyleń od średnich segmentów dla każdego możliwego podziału (NaN tam, gdzie segment za krótki). */
  cost: Float64Array;
  /** Szansa (rozkład a posteriori przy płaskim założeniu wstępnym), że zmiana nastąpiła w danym punkcie. */
  probability: Float64Array;
  /** Najmniejszy zbiór dat z łączną szansą ≥ level (przedział niepewności daty) — jako [od, do]. */
  dateRange: [number, number];
  level: number;
  steps: CalcStep[];
}

/**
 * Najlepszy pojedynczy punkt zmiany poziomu (lekcja 10.7).
 * Słownie: dla każdego możliwego podziału τ (segmenty mają co najmniej `minSize` punktów):
 *   koszt(τ) = suma kwadratów odchyleń „przed" od ich średniej + to samo dla „po";
 *   najlepszy τ = najmniejszy koszt.
 * Niepewność daty: przy normalnym szumie o wariancji σ² (σ² = najmniejszy koszt / (n − 2)) szansa daty τ
 *   jest proporcjonalna do e^(−(koszt(τ) − najmniejszy koszt) / (2σ²)) — daty z kosztem blisko minimum są „prawie tak samo dobre".
 * Koszty liczone z sum narastających (O(n)), więc skan 10 000 punktów jest natychmiastowy.
 */
export function meanShiftScan(xs: Numbers, minSize = 2, level = 0.95): MeanShiftScan {
  const n = xs.length;
  if (!Number.isInteger(minSize) || minSize < 1 || n < 2 * minSize + 1) throw new Error('meanShiftScan: za mało punktów na dwa segmenty');
  checkLevel(level, 'meanShiftScan');
  const cumSum = new Float64Array(n + 1);
  const cumSq = new Float64Array(n + 1);
  const m0 = mean(xs); // odejmujemy średnią przed sumowaniem kwadratów — mniej utraty cyfr
  for (let t = 0; t < n; t++) {
    cumSum[t + 1] = cumSum[t] + (xs[t] - m0);
    cumSq[t + 1] = cumSq[t] + (xs[t] - m0) ** 2;
  }
  const segmentCost = (a: number, b: number) => {
    const len = b - a;
    const s = cumSum[b] - cumSum[a];
    return cumSq[b] - cumSq[a] - (s * s) / len;
  };
  const cost = new Float64Array(n).fill(NaN);
  let best = -1;
  for (let tau = minSize; tau <= n - minSize; tau++) {
    cost[tau] = segmentCost(0, tau) + segmentCost(tau, n);
    if (best < 0 || cost[tau] < cost[best]) best = tau;
  }
  const sigma2 = cost[best] / (n - 2);
  const probability = new Float64Array(n);
  let total = 0;
  for (let tau = minSize; tau <= n - minSize; tau++) {
    probability[tau] = sigma2 > 0 ? Math.exp(-(cost[tau] - cost[best]) / (2 * sigma2)) : tau === best ? 1 : 0;
    total += probability[tau];
  }
  for (let tau = 0; tau < n; tau++) probability[tau] /= total;
  // najmniejszy zbiór najbardziej prawdopodobnych dat o łącznej szansie ≥ level, podany jako zakres
  const order = Array.from({ length: n }, (_, i) => i).filter((i) => probability[i] > 0).sort((a, b) => probability[b] - probability[a]);
  let acc = 0, lo = best, hi = best;
  for (const i of order) {
    acc += probability[i];
    lo = Math.min(lo, i);
    hi = Math.max(hi, i);
    if (acc >= level) break;
  }
  const meanBefore = cumSum[best] / best + m0;
  const meanAfter = (cumSum[n] - cumSum[best]) / (n - best) + m0;
  const totalCost = segmentCost(0, n);
  return {
    changeIndex: best, meanBefore, meanAfter, shift: meanAfter - meanBefore, totalCost, bestCost: cost[best], cost, probability, dateRange: [lo, hi], level,
    steps: [
      calcStep('totalCost', 'rozrzut bez podziału', totalCost, 'suma (wartość − średnia całości)²'),
      calcStep('bestCost', 'rozrzut przy najlepszym podziale', cost[best], 'suma kwadratów odchyleń w „przed" + w „po"'),
      calcStep('changeIndex', 'punkt zmiany', best, 'podział z najmniejszym rozrzutem'),
      calcStep('shift', 'przesunięcie poziomu', meanAfter - meanBefore, 'średnia po − średnia przed'),
      calcStep('sigma2', 'wariancja szumu', sigma2, 'najmniejszy koszt / (n − 2)'),
    ],
  };
}

/**
 * Podział binarny (binary segmentation): wiele punktów zmiany poziomu.
 * Słownie: znajdź najlepszy podział całości (jak meanShiftScan); jeśli zysk (spadek sumy kwadratów) > kara,
 * zatwierdź go i powtórz osobno w każdym kawałku; skończ, gdy żaden podział nie jest wart kary.
 * Kara domyślnie = 3 × σ² × ln n — ostrożniej niż kryterium BIC (2 × σ² × ln n), bo szukamy najlepszego z wielu podziałów (σ² odporne: (MAD różnic × 1,4826)² / 2 — nie psują jej same zmiany poziomu).
 */
export function binarySegmentation(xs: Numbers, options: { penalty?: number; minSize?: number; maxChanges?: number } = {}): { changes: number[]; segmentMeans: number[]; penalty: number } {
  const n = xs.length;
  const minSize = options.minSize ?? 3;
  const maxChanges = options.maxChanges ?? Math.floor(n / minSize);
  let penalty = options.penalty ?? NaN;
  if (Number.isNaN(penalty)) {
    const d = difference(xs);
    const s = mad(d) * MAD_TO_SD;
    penalty = 3 * ((s * s) / 2) * Math.log(n);
  }
  const changes: number[] = [];
  const queue: [number, number][] = [[0, n]];
  while (queue.length && changes.length < maxChanges) {
    const [a, b] = queue.shift()!;
    if (b - a < 2 * minSize + 1) continue;
    const part = Array.from({ length: b - a }, (_, i) => xs[a + i]);
    const scan = meanShiftScan(part, minSize);
    const gain = scan.totalCost - scan.bestCost;
    if (gain > penalty) {
      const tau = a + scan.changeIndex;
      changes.push(tau);
      queue.push([a, tau], [tau, b]);
    }
  }
  changes.sort((p, q) => p - q);
  const bounds = [0, ...changes, n];
  const segmentMeans = bounds.slice(0, -1).map((start, i) => mean(Array.from({ length: bounds[i + 1] - start }, (_, j) => xs[start + j])));
  return { changes, segmentMeans, penalty };
}

// ═════════════════════════════ higiena okien czasowych ═════════════════════════════

/**
 * Przycięcie okna dni [startDay, endDay) do pełnych tygodni zaczynających się w dniu tygodnia `weekStart`
 * (0 = poniedziałek, dzień tygodnia = dzień mod 7). Pełne tygodnie mają tyle samo każdego dnia tygodnia, więc
 * rytm tygodniowy nie przechyla porównania „przed" i „po" (lekcja 10.8).
 */
export function alignToFullWeeks(startDay: number, endDay: number, weekStart = 0): { start: number; end: number; weeks: number; droppedStart: number; droppedEnd: number } {
  if (!(Number.isInteger(startDay) && Number.isInteger(endDay) && endDay >= startDay)) throw new Error('alignToFullWeeks: dni całkowite, koniec ≥ początek');
  const start = startDay + ((((weekStart - startDay) % 7) + 7) % 7);
  const weeks = Math.max(0, Math.floor((endDay - start) / 7));
  const end = start + 7 * weeks;
  return { start, end: weeks > 0 ? end : start, weeks, droppedStart: Math.min(start, endDay) - startDay, droppedEnd: endDay - (weeks > 0 ? end : Math.min(start, endDay)) };
}

/** Ile razy każdy dzień tygodnia (0 = poniedziałek … 6 = niedziela) występuje w oknie [startDay, endDay). */
export function weekdayCounts(startDay: number, endDay: number): Int32Array {
  const counts = new Int32Array(7);
  for (let d = startDay; d < endDay; d++) counts[((d % 7) + 7) % 7]++;
  return counts;
}

/**
 * Pełne dni w danych: dane obejmują czasy od `firstTime` do `lastTime` (w godzinach albo dowolnej jednostce;
 * `dayLength` = długość dnia w tej jednostce, domyślnie 24). Dzień d jest pełny, gdy [d × dayLength, (d + 1) × dayLength)
 * leży w całości w zakresie danych. Wynik: okno pełnych dni [firstDay, endDay) i czy pierwszy / ostatni dzień był niepełny.
 */
export function completeDays(firstTime: number, lastTime: number, dayLength = 24): { firstDay: number; endDay: number; partialFirst: boolean; partialLast: boolean } {
  const firstDay = Math.ceil(firstTime / dayLength);
  const endDay = Math.floor(lastTime / dayLength);
  return { firstDay, endDay: Math.max(firstDay, endDay), partialFirst: firstTime % dayLength !== 0, partialLast: lastTime % dayLength !== 0 };
}

// ═════════════════════════════ bootstrap blokowy ═════════════════════════════

/** Zwyczajowa długość bloku: zaokrąglony pierwiastek trzeciego stopnia z n (co najmniej 1). Dłuższa przy silnym rytmie (np. cały tydzień). */
export function suggestBlockLength(n: number): number {
  return Math.max(1, Math.round(Math.cbrt(n)));
}

/**
 * JEDEN szereg wylosowany z bloków (do pokazania w lekcji, jak powstaje próba bootstrapowa):
 * losuj początki bloków, doklejaj po `blockLength` kolejnych wartości, aż uzbiera się n.
 * circular = false: początki 0…n − długość (jak blockBootstrap w estimate.ts); true: bloki zawijają się na końcu.
 * Zwraca też początki bloków (do podświetlenia). Pełny przedział ufności: blockBootstrap z estimate.ts.
 */
export function blockBootstrapSeries(xs: Numbers, blockLength: number, rng: Rng, circular = false): { series: Float64Array; starts: number[] } {
  const n = xs.length;
  if (!Number.isInteger(blockLength) || blockLength < 1 || blockLength > n) throw new Error('blockBootstrapSeries: długość bloku z zakresu 1…n');
  const series = new Float64Array(n);
  const starts: number[] = [];
  let filled = 0;
  while (filled < n) {
    const start = rng.int(0, circular ? n - 1 : n - blockLength);
    starts.push(start);
    for (let k = 0; k < blockLength && filled < n; k++) series[filled++] = xs[(start + k) % n];
  }
  return { series, starts };
}

