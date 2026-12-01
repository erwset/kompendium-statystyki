/**
 * Przewidywanie i uczciwa ocena modeli (część 14 planu, lekcje 14.11–14.16): regresja logistyczna z karą
 * (grzbietową i lasso) liczona spadkiem po współrzędnych, ścieżka współczynników, walidacja krzyżowa po wierszach,
 * po graczach i po czasie, tabela pomyłek i koszty, krzywa ROC i AUC, krzywa precyzja–czułość, kalibracja
 * (koszyki, wynik Briera, metoda Platta, regresja izotoniczna), drzewo decyzyjne CART i prosty las losowy,
 * ważność cech.
 *
 * Zmienne objaśniające podajemy jako KOLUMNY (columns[j][i] = cecha j gracza i, jak w models.ts),
 * wynik jako 0/1 (albo prawda/fałsz): 1 = „zdarzenie" (np. gracz odszedł).
 * Cała losowość przez przekazany obiekt Rng (src/stats/rng.ts). Wartości wzorcowe:
 * tests/fixtures/generate_predict.py → predict.json. scikit-learn w środowisku NIE MA, więc wzorce są
 * policzone niezależnie: kary — scipy.optimize (L-BFGS-B, lasso jako zadanie z ograniczeniami), ROC/PR — liczenie
 * „wprost" dla każdego progu, AUC — scipy.stats.mannwhitneyu, izotoniczna — scipy.optimize.isotonic_regression,
 * CART — osobna rekurencyjna implementacja z maskami numpy.
 *
 * SPIS FUNKCJI
 *
 * Regresja logistyczna z karą (14.14):
 *   penalizedLogistic(columns, y, options)        współczynniki przy karze grzbietowej ('ridge') lub lasso ('lasso'), spadek po współrzędnych
 *   predictPenalized(fit, columns)                przewidywana szansa zdarzenia dla nowych graczy (fit albo wiersz ścieżki)
 *   lambdaMaxLasso(columns, y)                    najmniejsza kara lasso, przy której WSZYSTKIE współczynniki są zerowe
 *   lambdaGrid(lambdaMax, count?, ratio?)         siatka kar malejąco, równo w skali logarytmicznej
 *   coefficientPath(columns, y, lambdas, penalty) ścieżka współczynników: dopasowanie dla każdej kary (start z poprzedniego)
 *   crossValidatePenalty(columns, y, lambdas, penalty, splits, metric?)  błąd walidacyjny dla każdej kary + najlepsza i „1 SE"
 *
 * Podziały do walidacji (14.14, 14.16):
 *   rowFolds(n, k, rng)                           losowy podział WIERSZY na k części (numer części dla wiersza)
 *   groupFolds(groups, k, rng)                    podział po GRUPACH (np. graczach): wszystkie wiersze gracza w tej samej części
 *   foldSplits(folds)                             numery części → lista par {uczące, testowe}
 *   timeSplits(times, options)                    podział po CZASIE: okno kroczące (rosnące albo przesuwane), test zawsze później
 *   crossValidate(splits, y, fitPredict, metric)  ocena w każdej części + średnia + przewidywania „spoza części"
 *   takeRows(columns, indices)                    wybór wierszy z kolumn (pomocnicze)
 *
 * Tabela pomyłek i koszty (14.11):
 *   confusionMatrix(y, scores, threshold)         TP, FP, TN, FN przy progu (wynik ≥ próg → „zdarzenie")
 *   classificationMetrics(cm)                     trafność, precyzja, czułość, swoistość, F1, odsetek fałszywych alarmów…
 *   accuracy(y, scores, threshold?)               trafność przy progu (domyślnie 0,5)
 *   misclassificationCost(cm, costs)              koszt łączny = FP × koszt FP + FN × koszt FN (+ ewentualnie koszty trafień)
 *   thresholdTable(y, scores, costs?)             wszystkie progi: tabela pomyłek, miary i koszt dla każdego
 *   bestCostThreshold(y, scores, costs)           próg o najmniejszym koszcie łącznym
 *   bayesThreshold(costs)                         próg teoretyczny dla dobrze skalibrowanych szans: koszt FP / (koszt FP + koszt FN)
 *
 * ROC i precyzja–czułość (14.12):
 *   rocCurve(y, scores)                           punkty krzywej ROC (odsetek fałszywych alarmów, czułość) dla każdego progu
 *   areaUnderCurve(x, y)                          pole pod łamaną metodą trapezów
 *   rocAuc(y, scores)                             AUC = szansa, że losowy „1" ma wyższy wynik niż losowy „0" (remis = pół)
 *   precisionRecallCurve(y, scores)               punkty (czułość, precyzja) dla każdego progu
 *   averagePrecision(y, scores)                   średnia precyzja = suma (przyrost czułości × precyzja)
 *
 * Kalibracja (14.13):
 *   logLoss(y, p)                                 średnia strata logarytmiczna = −średnia(log szansy przypisanej temu, co się stało)
 *   brierScore(y, p)                              wynik Briera = średni kwadrat (szansa − wynik 0/1)
 *   calibrationBins(y, p, options?)               koszyki: średnia przewidywana i odsetek zaobserwowany w każdym
 *   expectedCalibrationError(bins)                średnia ważona |zaobserwowane − przewidywane| po koszykach
 *   plattScaling(scores, y, options?)             poprawa kalibracji krzywą S: szansa = 1 / (1 + e^−(a × wynik + b))
 *   applyPlatt(fit, scores)                       szanse po kalibracji Platta
 *   isotonicCalibration(scores, y)                poprawa kalibracji schodkową funkcją niemalejącą (algorytm PAV)
 *   applyIsotonic(fit, scores)                    szanse po kalibracji izotonicznej (interpolacja liniowa między schodkami)
 *
 * Drzewa i lasy (14.15):
 *   impurity(counts, criterion)                   nieczystość węzła: Gini = 1 − suma udziałów², entropia = −suma udział × log2(udział)
 *   evaluateSplits(column, y, options?)           wszystkie możliwe podziały jednej cechy z zyskiem (do budowy drzewa ręcznie)
 *   decisionTree(columns, y, options?)            drzewo CART z pełnym śladem podziałów (przycinanie głębokością i liczbą w liściu)
 *   treeLeaf(tree, row)                           liść, do którego trafia jeden gracz (wiersz cech)
 *   treeProbabilities(tree, columns, cls?)        szansa wybranej klasy (domyślnie ostatniej, np. 1) dla każdego wiersza
 *   treePredictClass(tree, columns)               przewidywana klasa (większość w liściu)
 *   treeImportance(tree)                          ważność cech = spadek nieczystości ważony liczbą graczy, znormalizowany do 1
 *   randomForest(columns, y, rng, options?)       las: bootstrap wierszy + losowy podzbiór cech w każdym węźle; ocena „poza workiem"
 *   forestProbabilities(forest, columns, cls?)    średnia szans z drzew
 *   permutationImportance(predict, columns, y, metric, rng, repeats?)  spadek miary po wymieszaniu jednej cechy
 *
 * KONWENCJE i odstępstwa od scikit-learn:
 *   • Funkcja celu kary (jak glmnet): średnia strata logarytmiczna + kara × (½ suma β² dla grzbietowej | suma |β| dla lasso).
 *     Przesunięcie (wyraz wolny) nie jest karane. Cechy standaryzowane wewnętrznie odchyleniem POPULACYJNYM (ddof = 0),
 *     kara dotyczy współczynników standaryzowanych. sklearn LogisticRegression(C) odpowiada karze λ = 1 / (n × C)
 *     i domyślnie NIE standaryzuje cech.
 *   • Próg: wynik ≥ próg → przewidujemy „zdarzenie" (sklearn roc_curve też używa ≥).
 *   • 0 / 0 w miarach (np. precyzja, gdy nikogo nie wskazano) → NaN; sklearn zwraca 0 z ostrzeżeniem.
 *   • rocCurve: jeden punkt na każdą różną wartość wyniku plus punkt startowy (0, 0) z progiem +∞ —
 *     jak sklearn roc_curve(drop_intermediate=False).
 *   • precisionRecallCurve: progi MALEJĄCO, bez dopisanego punktu (czułość 0, precyzja 1), który dokleja sklearn.
 *     averagePrecision bez interpolacji = sklearn average_precision_score.
 *   • logLoss: szanse przycinane do [1e-15, 1 − 1e-15].
 *   • calibrationBins zwraca też PUSTE koszyki (liczba 0, średnie NaN); sklearn calibration_curve je pomija.
 *     Wartość leżąca dokładnie na granicy trafia do NIŻSZEGO koszyka (jak sklearn: searchsorted, side='left').
 *   • Platt: domyślnie cele wygładzone jak w oryginale (N₊ + 1) / (N₊ + 2) i 1 / (N₋ + 2).
 *   • Drzewo: próg = środek między sąsiednimi różnymi wartościami; lewo, gdy wartość ≤ próg (jak sklearn).
 *     Remis zysku → wcześniejsza cecha, potem niższy próg (sklearn losuje kolejność cech, więc przy remisach bywa inaczej).
 *     Podział jest przyjmowany także przy zerowym zysku (jak sklearn przy min_impurity_decrease = 0), chyba że węzeł jest czysty.
 *     Entropia w bitach (log2), jak sklearn.
 *   • Las: max cech domyślnie floor(pierwiastek(liczba cech)); gdy w wylosowanym podzbiorze nie ma żadnego podziału,
 *     węzeł zostaje liściem (sklearn losuje wtedy dalsze cechy). Ważność = średnia znormalizowanych ważności drzew.
 */

import type { Rng } from './rng';
import { percentile, type Category, type Numbers } from './describe';
import { pairsWonByB } from './htest-effect';
import { kFoldIndices } from './models';

/** Wynik 0/1 albo prawda/fałsz. */
export type Binary = ArrayLike<number | boolean>;

// ═════════════════════════════ pomocnicze ═════════════════════════════

function toBinary(y: Binary, where: string): Uint8Array {
  const out = new Uint8Array(y.length);
  for (let i = 0; i < y.length; i++) {
    const v = y[i];
    if (v === true || v === 1) out[i] = 1;
    else if (v === false || v === 0) out[i] = 0;
    else throw new Error(`${where}: wynik musi być 0/1 albo prawda/fałsz, w wierszu ${i} jest ${String(v)}`);
  }
  return out;
}

function checkColumns(columns: readonly Numbers[], n: number, where: string): void {
  if (columns.length === 0) throw new Error(`${where}: brak cech`);
  for (let j = 0; j < columns.length; j++) {
    if (columns[j].length !== n) throw new Error(`${where}: cecha ${j} ma ${columns[j].length} wartości, a wyników jest ${n}`);
  }
}

function checkSameLength(a: ArrayLike<unknown>, b: ArrayLike<unknown>, where: string): void {
  if (a.length !== b.length) throw new Error(`${where}: różne długości (${a.length} i ${b.length})`);
}

function sigmoid(z: number): number {
  return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
}

/** Wybór wierszy (o podanych numerach) z każdej kolumny. */
export function takeRows(columns: readonly Numbers[], indices: ArrayLike<number>): Float64Array[] {
  return columns.map((column) => Float64Array.from({ length: indices.length }, (_, k) => column[indices[k]]));
}

function takeValues<T>(values: ArrayLike<T>, indices: ArrayLike<number>): T[] {
  return Array.from({ length: indices.length }, (_, k) => values[indices[k]]);
}

// ═════════════════════════════ regresja logistyczna z karą ═════════════════════════════

export type Penalty = 'ridge' | 'lasso';

export interface PenalizedOptions {
  penalty: Penalty;
  /** Siła kary λ ≥ 0. */
  lambda: number;
  /** Standaryzować cechy przed dopasowaniem (domyślnie tak). */
  standardize?: boolean;
  /** Start (np. z poprzedniej kary na ścieżce): przesunięcie i współczynniki standaryzowane. */
  start?: { intercept: number; coefficients: Numbers };
  maxIterations?: number;
  tolerance?: number;
}

export interface PenalizedFit {
  penalty: Penalty;
  lambda: number;
  /** Przesunięcie i współczynniki dla cech standaryzowanych (te są karane i porównywalne między sobą). */
  intercept: number;
  coefficients: Float64Array;
  /** To samo przeliczone na jednostki oryginalnych cech. */
  originalIntercept: number;
  originalCoefficients: Float64Array;
  /** Średnie i odchylenia użyte do standaryzacji (jedynki i zera, gdy standardize = false). */
  means: Float64Array;
  scales: Float64Array;
  /** Liczba niezerowych współczynników. */
  nonzero: number;
  /** Wartość funkcji celu: średnia strata logarytmiczna + kara. */
  objective: number;
  /** Sama średnia strata logarytmiczna na danych uczących. */
  meanLogLoss: number;
  /** Liczba zewnętrznych kroków (przybliżeń kwadratowych). */
  iterations: number;
  converged: boolean;
}

function standardizeColumns(columns: readonly Numbers[], standardize: boolean): { z: Float64Array[]; means: Float64Array; scales: Float64Array } {
  const p = columns.length;
  const means = new Float64Array(p);
  const scales = new Float64Array(p).fill(1);
  const z = columns.map((column, j) => {
    const n = column.length;
    if (!standardize) return Float64Array.from(column);
    let total = 0;
    for (let i = 0; i < n; i++) total += column[i];
    means[j] = total / n;
    let squares = 0;
    for (let i = 0; i < n; i++) squares += (column[i] - means[j]) ** 2;
    const sd = Math.sqrt(squares / n);
    scales[j] = sd > 0 ? sd : 1;
    return Float64Array.from(column, (v) => (v - means[j]) / scales[j]);
  });
  return { z, means, scales };
}

function softThreshold(value: number, threshold: number): number {
  if (value > threshold) return value - threshold;
  if (value < -threshold) return value + threshold;
  return 0;
}

function penaltyValue(coefficients: Numbers, penalty: Penalty): number {
  let total = 0;
  for (let j = 0; j < coefficients.length; j++) total += penalty === 'ridge' ? 0.5 * coefficients[j] ** 2 : Math.abs(coefficients[j]);
  return total;
}

function meanLogLossOf(z: readonly Float64Array[], y: Uint8Array, intercept: number, coefficients: Numbers): number {
  let total = 0;
  for (let i = 0; i < y.length; i++) {
    let eta = intercept;
    for (let j = 0; j < z.length; j++) eta += z[j][i] * coefficients[j];
    // −log szansy tego, co się stało, liczone stabilnie: log(1 + e^η) − y × η
    total += (eta > 0 ? eta + Math.log1p(Math.exp(-eta)) : Math.log1p(Math.exp(eta))) - y[i] * eta;
  }
  return total / y.length;
}

/**
 * Regresja logistyczna z karą za duże współczynniki. Minimalizujemy
 *   cel = średnia strata logarytmiczna + λ × kara,
 *   kara grzbietowa = ½ × suma współczynników², kara lasso = suma |współczynników|.
 * Algorytm (jak glmnet):
 *   zewnętrzna pętla — przybliżamy stratę parabolą wokół obecnych współczynników
 *     (wagi = szansa × (1 − szansa), „odpowiedź robocza" = η + (wynik − szansa) / waga),
 *   wewnętrzna pętla — spadek po współrzędnych: po kolei dla każdej cechy szukamy najlepszego współczynnika
 *     przy ustalonych pozostałych:
 *       grzbietowa: β = (średnia ważona cecha × reszta częściowa) / (średnia ważona cecha² + λ),
 *       lasso:      β = miękkie_przycięcie(to samo licznik, λ) / (średnia ważona cecha²),
 *     gdzie miękkie przycięcie zmniejsza |licznik| o λ, a gdy |licznik| ≤ λ, daje dokładnie 0 — stąd zera w lasso.
 */
export function penalizedLogistic(columns: readonly Numbers[], y: Binary, options: PenalizedOptions): PenalizedFit {
  const yy = toBinary(y, 'penalizedLogistic');
  const n = yy.length;
  if (n === 0) throw new Error('penalizedLogistic: brak danych');
  checkColumns(columns, n, 'penalizedLogistic');
  const { penalty, lambda } = options;
  if (!(lambda >= 0)) throw new Error(`penalizedLogistic: kara musi być ≥ 0, jest ${lambda}`);
  const maxIterations = options.maxIterations ?? 100;
  const tolerance = options.tolerance ?? 1e-10;
  const { z, means, scales } = standardizeColumns(columns, options.standardize ?? true);
  const p = z.length;
  let positives = 0;
  for (let i = 0; i < n; i++) positives += yy[i];
  const rate = Math.min(Math.max(positives / n, 1e-6), 1 - 1e-6);
  let intercept = options.start ? options.start.intercept : Math.log(rate / (1 - rate));
  const beta = options.start ? Float64Array.from(options.start.coefficients) : new Float64Array(p);
  const eta = new Float64Array(n);
  const weights = new Float64Array(n);
  const residual = new Float64Array(n); // odpowiedź robocza − obecne η
  let iterations = 0;
  let converged = false;
  while (iterations < maxIterations) {
    iterations++;
    // przybliżenie kwadratowe w obecnym punkcie
    for (let i = 0; i < n; i++) {
      let e = intercept;
      for (let j = 0; j < p; j++) e += z[j][i] * beta[j];
      eta[i] = e;
      const prob = sigmoid(e);
      const w = Math.max(prob * (1 - prob), 1e-5);
      weights[i] = w;
      residual[i] = (yy[i] - prob) / w;
    }
    const before = Float64Array.from(beta);
    const interceptBefore = intercept;
    // spadek po współrzędnych na ważonych najmniejszych kwadratach z karą
    for (let inner = 0; inner < 1000; inner++) {
      let maxChange = 0;
      // przesunięcie (bez kary): średnia ważona reszt
      let sw = 0;
      let swr = 0;
      for (let i = 0; i < n; i++) {
        sw += weights[i];
        swr += weights[i] * residual[i];
      }
      const shift = swr / sw;
      intercept += shift;
      for (let i = 0; i < n; i++) residual[i] -= shift;
      maxChange = Math.max(maxChange, Math.abs(shift));
      for (let j = 0; j < p; j++) {
        const x = z[j];
        let numerator = 0;
        let denominator = 0;
        for (let i = 0; i < n; i++) {
          numerator += weights[i] * x[i] * (residual[i] + x[i] * beta[j]);
          denominator += weights[i] * x[i] * x[i];
        }
        numerator /= n;
        denominator /= n;
        const updated = penalty === 'ridge' ? numerator / (denominator + lambda) : denominator > 0 ? softThreshold(numerator, lambda) / denominator : 0;
        const change = updated - beta[j];
        if (change !== 0) {
          for (let i = 0; i < n; i++) residual[i] -= x[i] * change;
          beta[j] = updated;
          maxChange = Math.max(maxChange, Math.abs(change));
        }
      }
      if (maxChange < tolerance) break;
    }
    let outerChange = Math.abs(intercept - interceptBefore);
    for (let j = 0; j < p; j++) outerChange = Math.max(outerChange, Math.abs(beta[j] - before[j]));
    if (outerChange < tolerance) {
      converged = true;
      break;
    }
  }
  const originalCoefficients = Float64Array.from(beta, (b, j) => b / scales[j]);
  let originalIntercept = intercept;
  for (let j = 0; j < p; j++) originalIntercept -= originalCoefficients[j] * means[j];
  let nonzero = 0;
  for (let j = 0; j < p; j++) if (beta[j] !== 0) nonzero++;
  const meanLogLoss = meanLogLossOf(z, yy, intercept, beta);
  return {
    penalty, lambda, intercept, coefficients: beta, originalIntercept, originalCoefficients, means, scales, nonzero,
    objective: meanLogLoss + lambda * penaltyValue(beta, penalty), meanLogLoss, iterations, converged,
  };
}

/** Przewidywana szansa = 1 / (1 + e^−(przesunięcie + suma współczynnik × cecha)), w jednostkach oryginalnych cech. */
export function predictPenalized(fit: Pick<PenalizedFit, 'originalIntercept' | 'originalCoefficients'>, columns: readonly Numbers[]): Float64Array {
  const n = columns.length ? columns[0].length : 0;
  checkColumns(columns, n, 'predictPenalized');
  return Float64Array.from({ length: n }, (_, i) => {
    let eta = fit.originalIntercept;
    for (let j = 0; j < columns.length; j++) eta += fit.originalCoefficients[j] * columns[j][i];
    return sigmoid(eta);
  });
}

/**
 * Najmniejsza kara lasso, przy której wszystkie współczynniki są zerem:
 *   λ_max = największa po cechach |średnia(cecha standaryzowana × (wynik − odsetek zdarzeń))|.
 * Powyżej niej żadna cecha „nie opłaca się" bardziej niż kosztuje.
 */
export function lambdaMaxLasso(columns: readonly Numbers[], y: Binary, standardize = true): number {
  const yy = toBinary(y, 'lambdaMaxLasso');
  checkColumns(columns, yy.length, 'lambdaMaxLasso');
  const n = yy.length;
  let rate = 0;
  for (let i = 0; i < n; i++) rate += yy[i] / n;
  const { z } = standardizeColumns(columns, standardize);
  let best = 0;
  for (const x of z) {
    let total = 0;
    for (let i = 0; i < n; i++) total += x[i] * (yy[i] - rate);
    best = Math.max(best, Math.abs(total / n));
  }
  return best;
}

/** Siatka kar malejąco od lambdaMax do lambdaMax × ratio, równo w skali logarytmicznej (count wartości). */
export function lambdaGrid(lambdaMax: number, count = 30, ratio = 1e-3): Float64Array {
  if (count === 1) return Float64Array.of(lambdaMax);
  return Float64Array.from({ length: count }, (_, k) => lambdaMax * Math.pow(ratio, k / (count - 1)));
}

export interface PathRow {
  lambda: number;
  intercept: number;
  /** Współczynniki standaryzowane. */
  coefficients: Float64Array;
  /** Te same współczynniki w jednostkach oryginalnych cech. */
  originalIntercept: number;
  originalCoefficients: Float64Array;
  nonzero: number;
  meanLogLoss: number;
}

/**
 * Ścieżka współczynników: dopasowanie dla każdej kary, od największej do najmniejszej; każde zaczyna od
 * wyniku poprzedniego (szybciej i płynnie). Zwraca wiersze w kolejności malejącej kary.
 */
export function coefficientPath(columns: readonly Numbers[], y: Binary, lambdas: Numbers, penalty: Penalty, standardize = true): PathRow[] {
  const sorted = Array.from(lambdas).sort((a, b) => b - a);
  const rows: PathRow[] = [];
  let start: { intercept: number; coefficients: Numbers } | undefined;
  for (const lambda of sorted) {
    const fit = penalizedLogistic(columns, y, { penalty, lambda, standardize, start });
    rows.push({
      lambda, intercept: fit.intercept, coefficients: fit.coefficients, originalIntercept: fit.originalIntercept,
      originalCoefficients: fit.originalCoefficients, nonzero: fit.nonzero, meanLogLoss: fit.meanLogLoss,
    });
    start = { intercept: fit.intercept, coefficients: fit.coefficients };
  }
  return rows;
}

export type CvMetric = 'logLoss' | 'brier' | 'auc';

export interface PenaltyCvRow {
  lambda: number;
  /** Średnia miary po częściach. */
  mean: number;
  /** Błąd standardowy średniej = odchylenie po częściach / pierwiastek(liczba części). */
  se: number;
  perFold: Float64Array;
}

/**
 * Wybór kary walidacją krzyżową: dla każdej kary i każdej części — dopasuj na części uczącej, oceń na testowej.
 * best = kara z najlepszą średnią (najmniejsza strata albo największe AUC);
 * oneSe = NAJWIĘKSZA kara, której średnia mieści się w jednym błędzie standardowym od najlepszej (prostszy model).
 */
export function crossValidatePenalty(
  columns: readonly Numbers[], y: Binary, lambdas: Numbers, penalty: Penalty, splits: readonly Split[], metric: CvMetric = 'logLoss',
): { rows: PenaltyCvRow[]; best: number; oneSe: number } {
  const yy = toBinary(y, 'crossValidatePenalty');
  const sorted = Array.from(lambdas).sort((a, b) => b - a);
  const perFold = sorted.map(() => new Float64Array(splits.length));
  splits.forEach((split, f) => {
    const trainColumns = takeRows(columns, split.train);
    const trainY = takeValues(yy, split.train);
    const testColumns = takeRows(columns, split.test);
    const testY = takeValues(yy, split.test);
    const path = coefficientPath(trainColumns, trainY, sorted, penalty);
    path.forEach((row, l) => {
      const probabilities = predictPenalized(row, testColumns);
      perFold[l][f] = metric === 'logLoss' ? logLoss(testY, probabilities) : metric === 'brier' ? brierScore(testY, probabilities) : rocAuc(testY, probabilities);
    });
  });
  const rows = sorted.map((lambda, l) => {
    const values = perFold[l];
    const k = values.length;
    let total = 0;
    for (const v of values) total += v;
    const mean = total / k;
    let squares = 0;
    for (const v of values) squares += (v - mean) ** 2;
    return { lambda, mean, se: k > 1 ? Math.sqrt(squares / (k - 1)) / Math.sqrt(k) : NaN, perFold: values };
  });
  const better = (a: number, b: number) => (metric === 'auc' ? a > b : a < b);
  let bestRow = rows[0];
  for (const row of rows) if (better(row.mean, bestRow.mean)) bestRow = row;
  let oneSe = bestRow.lambda;
  for (const row of rows) {
    const within = metric === 'auc' ? row.mean >= bestRow.mean - bestRow.se : row.mean <= bestRow.mean + bestRow.se;
    if (within && row.lambda > oneSe) oneSe = row.lambda;
  }
  return { rows, best: bestRow.lambda, oneSe };
}

// ═════════════════════════════ podziały do walidacji ═════════════════════════════

export interface Split {
  /** Numery wierszy uczących. */
  train: Int32Array;
  /** Numery wierszy testowych. */
  test: Int32Array;
}

/** Losowy podział WIERSZY na k części prawie równej wielkości (to samo co models.kFoldIndices). */
export function rowFolds(n: number, k: number, rng: Rng): Int32Array {
  return kFoldIndices(n, k, rng);
}

/**
 * Podział po GRUPACH (np. po graczach): grupy tasujemy, a potem każdą kolejną dokładamy do części,
 * która ma na razie najmniej wierszy (remis → niższy numer). Wszystkie wiersze jednego gracza trafiają
 * do tej samej części — model nie „zna" testowanego gracza z części uczącej.
 */
export function groupFolds(groups: ArrayLike<Category>, k: number, rng: Rng): Int32Array {
  const members = new Map<Category, number[]>();
  for (let i = 0; i < groups.length; i++) {
    const list = members.get(groups[i]);
    if (list) list.push(i);
    else members.set(groups[i], [i]);
  }
  if (!Number.isInteger(k) || k < 2 || k > members.size) throw new Error(`groupFolds: liczba części musi być z zakresu 2…${members.size} (liczba grup)`);
  const order = rng.shuffle([...members.keys()]);
  const sizes = new Int32Array(k);
  const folds = new Int32Array(groups.length);
  for (const group of order) {
    let smallest = 0;
    for (let f = 1; f < k; f++) if (sizes[f] < sizes[smallest]) smallest = f;
    for (const i of members.get(group) as number[]) folds[i] = smallest;
    sizes[smallest] += (members.get(group) as number[]).length;
  }
  return folds;
}

/** Numery części → lista par: część f jest testowa, pozostałe uczące (f = 0, 1, …). */
export function foldSplits(folds: ArrayLike<number>): Split[] {
  let k = 0;
  for (let i = 0; i < folds.length; i++) k = Math.max(k, folds[i] + 1);
  const splits: Split[] = [];
  for (let f = 0; f < k; f++) {
    const train: number[] = [];
    const test: number[] = [];
    for (let i = 0; i < folds.length; i++) (folds[i] === f ? test : train).push(i);
    splits.push({ train: Int32Array.from(train), test: Int32Array.from(test) });
  }
  return splits;
}

export interface TimeSplitOptions {
  /** Ile najwcześniejszych wierszy w pierwszej części uczącej. */
  initialTrain: number;
  /** Ile wierszy w każdej części testowej. */
  testSize: number;
  /** O ile wierszy przesuwamy się między częściami (domyślnie = testSize). */
  step?: number;
  /** 'expanding' — uczymy na całej przeszłości; 'rolling' — tylko na ostatnich initialTrain wierszach. */
  window?: 'expanding' | 'rolling';
  /** Przerwa (w wierszach) między końcem uczenia a początkiem testu — przeciw przeciekowi przez sąsiednie dni. */
  gap?: number;
}

/**
 * Podział po CZASIE (okno kroczące): wiersze porządkujemy po czasie; uczymy na przeszłości, testujemy na
 * następnym kawałku, przesuwamy się o krok i powtarzamy. Test zawsze leży PO uczeniu — jak w prawdziwym użyciu.
 * `times` — chwila każdego wiersza (remisy zachowują kolejność wierszy).
 */
export function timeSplits(times: Numbers, options: TimeSplitOptions): Split[] {
  const n = times.length;
  const { initialTrain, testSize } = options;
  const step = options.step ?? testSize;
  const gap = options.gap ?? 0;
  const window = options.window ?? 'expanding';
  if (!(initialTrain >= 1 && testSize >= 1 && step >= 1 && gap >= 0)) throw new Error('timeSplits: rozmiary muszą być dodatnie');
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => times[a] - times[b] || a - b);
  const splits: Split[] = [];
  for (let trainEnd = initialTrain; trainEnd + gap + testSize <= n; trainEnd += step) {
    const trainStart = window === 'rolling' ? trainEnd - initialTrain : 0;
    splits.push({
      train: Int32Array.from(order.slice(trainStart, trainEnd)),
      test: Int32Array.from(order.slice(trainEnd + gap, trainEnd + gap + testSize)),
    });
  }
  return splits;
}

/**
 * Walidacja krzyżowa dla dowolnego modelu: dla każdej pary {uczące, testowe} wołamy
 * fitPredict(uczące, testowe) → wyniki dla wierszy testowych, i liczymy miarę metric(wyniki prawdziwe, przewidziane).
 * Zwraca miarę w każdej części, średnią i przewidywania „spoza części" (NaN dla wierszy, które nigdy nie były testowe;
 * gdy wiersz był testowy kilka razy — ostatnie).
 */
export function crossValidate(
  splits: readonly Split[], y: Binary, fitPredict: (train: Int32Array, test: Int32Array) => Numbers, metric: (y: Binary, scores: Numbers) => number,
): { perFold: Float64Array; mean: number; outOfFold: Float64Array } {
  const yy = toBinary(y, 'crossValidate');
  const perFold = new Float64Array(splits.length);
  const outOfFold = new Float64Array(yy.length).fill(NaN);
  splits.forEach((split, f) => {
    const scores = fitPredict(split.train, split.test);
    if (scores.length !== split.test.length) throw new Error('crossValidate: liczba przewidywań ≠ liczba wierszy testowych');
    for (let k = 0; k < split.test.length; k++) outOfFold[split.test[k]] = scores[k];
    perFold[f] = metric(takeValues(yy, split.test), scores);
  });
  let total = 0;
  for (const v of perFold) total += v;
  return { perFold, mean: splits.length ? total / splits.length : NaN, outOfFold };
}

// ═════════════════════════════ tabela pomyłek i koszty ═════════════════════════════

export interface ConfusionMatrix {
  threshold: number;
  /** Prawdziwe alarmy: przewidziane 1, było 1. */
  tp: number;
  /** Fałszywe alarmy: przewidziane 1, było 0. */
  fp: number;
  /** Prawdziwe spokoje: przewidziane 0, było 0. */
  tn: number;
  /** Przeoczenia: przewidziane 0, było 1. */
  fn: number;
}

/** Tabela pomyłek: wynik ≥ próg → przewidujemy „zdarzenie" (1). */
export function confusionMatrix(y: Binary, scores: Numbers, threshold: number): ConfusionMatrix {
  const yy = toBinary(y, 'confusionMatrix');
  checkSameLength(yy, scores, 'confusionMatrix');
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (let i = 0; i < yy.length; i++) {
    const predicted = scores[i] >= threshold;
    if (predicted && yy[i] === 1) tp++;
    else if (predicted) fp++;
    else if (yy[i] === 1) fn++;
    else tn++;
  }
  return { threshold, tp, fp, tn, fn };
}

export interface ClassificationMetrics {
  /** Trafność = (TP + TN) / wszyscy. */
  accuracy: number;
  /** Precyzja = TP / (TP + FP): jaka część alarmów była prawdziwa. */
  precision: number;
  /** Czułość = TP / (TP + FN): jaką część prawdziwych zdarzeń złapaliśmy. */
  recall: number;
  /** To samo co czułość (nazwa z medycyny). */
  sensitivity: number;
  /** Swoistość = TN / (TN + FP): jaką część „spokojnych" poprawnie zostawiliśmy w spokoju. */
  specificity: number;
  /** F1 = 2 × precyzja × czułość / (precyzja + czułość). */
  f1: number;
  /** Odsetek fałszywych alarmów = FP / (FP + TN) = 1 − swoistość. */
  falsePositiveRate: number;
  /** Wartość predykcyjna ujemna = TN / (TN + FN). */
  negativePredictiveValue: number;
  /** Częstość zdarzeń = (TP + FN) / wszyscy. */
  prevalence: number;
  /** Odsetek wskazanych = (TP + FP) / wszyscy. */
  predictedPositiveRate: number;
}

function ratio(a: number, b: number): number {
  return b > 0 ? a / b : NaN;
}

/** Miary z tabeli pomyłek (0 / 0 → NaN). */
export function classificationMetrics(cm: ConfusionMatrix): ClassificationMetrics {
  const { tp, fp, tn, fn } = cm;
  const total = tp + fp + tn + fn;
  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  return {
    accuracy: ratio(tp + tn, total),
    precision,
    recall,
    sensitivity: recall,
    specificity: ratio(tn, tn + fp),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
    falsePositiveRate: ratio(fp, fp + tn),
    negativePredictiveValue: ratio(tn, tn + fn),
    prevalence: ratio(tp + fn, total),
    predictedPositiveRate: ratio(tp + fp, total),
  };
}

/** Trafność przy progu (domyślnie 0,5): odsetek graczy, dla których przewidywanie zgadza się z wynikiem. */
export function accuracy(y: Binary, scores: Numbers, threshold = 0.5): number {
  return classificationMetrics(confusionMatrix(y, scores, threshold)).accuracy;
}

export interface Costs {
  /** Koszt fałszywego alarmu (np. bonus dla gracza, który i tak by został). */
  falsePositive: number;
  /** Koszt przeoczenia (np. utracony gracz). */
  falseNegative: number;
  /** Koszt prawdziwego alarmu (domyślnie 0; np. bonus dla ratowanego gracza). */
  truePositive?: number;
  /** Koszt prawdziwego spokoju (domyślnie 0). */
  trueNegative?: number;
}

/** Koszt łączny = FP × koszt FP + FN × koszt FN + TP × koszt TP + TN × koszt TN; na gracza = łączny / liczba graczy. */
export function misclassificationCost(cm: ConfusionMatrix, costs: Costs): { total: number; perCase: number } {
  const total = cm.fp * costs.falsePositive + cm.fn * costs.falseNegative + cm.tp * (costs.truePositive ?? 0) + cm.tn * (costs.trueNegative ?? 0);
  const n = cm.tp + cm.fp + cm.tn + cm.fn;
  return { total, perCase: n > 0 ? total / n : NaN };
}

export interface ThresholdRow extends ConfusionMatrix {
  metrics: ClassificationMetrics;
  /** Koszt łączny (NaN, gdy nie podano kosztów). */
  cost: number;
}

/**
 * Wszystkie sensowne progi naraz: +∞ (nikogo nie wskazujemy) i każda różna wartość wyniku malejąco.
 * Liczone jednym przebiegiem po wynikach posortowanych malejąco (remisy razem).
 */
export function thresholdTable(y: Binary, scores: Numbers, costs?: Costs): ThresholdRow[] {
  const yy = toBinary(y, 'thresholdTable');
  checkSameLength(yy, scores, 'thresholdTable');
  const n = yy.length;
  let positives = 0;
  for (let i = 0; i < n; i++) positives += yy[i];
  const negatives = n - positives;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => scores[b] - scores[a]);
  const rows: ThresholdRow[] = [];
  const push = (threshold: number, tp: number, fp: number) => {
    const cm = { threshold, tp, fp, tn: negatives - fp, fn: positives - tp };
    rows.push({ ...cm, metrics: classificationMetrics(cm), cost: costs ? misclassificationCost(cm, costs).total : NaN });
  };
  push(Infinity, 0, 0);
  let tp = 0;
  let fp = 0;
  let k = 0;
  while (k < n) {
    const value = scores[order[k]];
    while (k < n && scores[order[k]] === value) {
      if (yy[order[k]] === 1) tp++;
      else fp++;
      k++;
    }
    push(value, tp, fp);
  }
  return rows;
}

/** Próg o najmniejszym koszcie łącznym (remis → wyższy próg, czyli mniej alarmów). */
export function bestCostThreshold(y: Binary, scores: Numbers, costs: Costs): ThresholdRow {
  const rows = thresholdTable(y, scores, costs);
  let best = rows[0];
  for (const row of rows) if (row.cost < best.cost) best = row;
  return best;
}

/**
 * Próg teoretyczny dla DOBRZE SKALIBROWANYCH szans: alarm opłaca się, gdy
 *   szansa × (koszt FN − koszt TP) > (1 − szansa) × (koszt FP − koszt TN),
 * czyli próg = (koszt FP − koszt TN) / ((koszt FP − koszt TN) + (koszt FN − koszt TP)).
 */
export function bayesThreshold(costs: Costs): number {
  const alarmCost = costs.falsePositive - (costs.trueNegative ?? 0);
  const missCost = costs.falseNegative - (costs.truePositive ?? 0);
  return alarmCost / (alarmCost + missCost);
}

// ═════════════════════════════ ROC i precyzja–czułość ═════════════════════════════

export interface RocCurve {
  /** Odsetek fałszywych alarmów (oś pozioma). */
  fpr: Float64Array;
  /** Czułość (oś pionowa). */
  tpr: Float64Array;
  /** Próg dla każdego punktu (pierwszy +∞). */
  thresholds: Float64Array;
}

/**
 * Krzywa ROC: przesuwamy próg od +∞ w dół przez każdą różną wartość wyniku i dla każdego progu zapisujemy
 *   odsetek fałszywych alarmów = FP / wszyscy „0",   czułość = TP / wszyscy „1".
 * Remisy wchodzą naraz (ukośny odcinek). Brak „0" albo „1" → NaN na odpowiedniej osi.
 */
export function rocCurve(y: Binary, scores: Numbers): RocCurve {
  const rows = thresholdTable(y, scores);
  return {
    fpr: Float64Array.from(rows, (r) => r.metrics.falsePositiveRate),
    tpr: Float64Array.from(rows, (r) => r.metrics.recall),
    thresholds: Float64Array.from(rows, (r) => r.threshold),
  };
}

/** Pole pod łamaną metodą trapezów: suma (x[k] − x[k−1]) × (y[k] + y[k−1]) / 2. */
export function areaUnderCurve(x: Numbers, y: Numbers): number {
  checkSameLength(x, y, 'areaUnderCurve');
  let area = 0;
  for (let k = 1; k < x.length; k++) area += ((x[k] - x[k - 1]) * (y[k] + y[k - 1])) / 2;
  return area;
}

/**
 * AUC = szansa, że losowy gracz z wynikiem 1 (np. odchodzący) ma wyższy wynik modelu niż losowy z wynikiem 0
 * (remis liczy się za pół) = szansa przewyższenia z htest-effect (pary wygrane przez „1" / wszystkie pary).
 * Równa polu pod krzywą ROC (z remisami jako odcinkami ukośnymi). Brak jednej z klas → NaN.
 */
export function rocAuc(y: Binary, scores: Numbers): number {
  const yy = toBinary(y, 'rocAuc');
  checkSameLength(yy, scores, 'rocAuc');
  const ones: number[] = [];
  const zeros: number[] = [];
  for (let i = 0; i < yy.length; i++) (yy[i] === 1 ? ones : zeros).push(scores[i]);
  if (ones.length === 0 || zeros.length === 0) return NaN;
  return pairsWonByB(zeros, ones) / (ones.length * zeros.length);
}

export interface PrecisionRecallCurve {
  precision: Float64Array;
  recall: Float64Array;
  /** Progi malejąco (każda różna wartość wyniku). */
  thresholds: Float64Array;
}

/** Krzywa precyzja–czułość: dla każdego progu (malejąco) precyzja = TP / (TP + FP) i czułość = TP / wszyscy „1". */
export function precisionRecallCurve(y: Binary, scores: Numbers): PrecisionRecallCurve {
  const rows = thresholdTable(y, scores).slice(1);
  return {
    precision: Float64Array.from(rows, (r) => r.metrics.precision),
    recall: Float64Array.from(rows, (r) => r.metrics.recall),
    thresholds: Float64Array.from(rows, (r) => r.threshold),
  };
}

/**
 * Średnia precyzja = suma po progach (czułość teraz − czułość przy poprzednim progu) × precyzja teraz.
 * Przy losowym modelu ≈ częstość zdarzeń — dlatego przy rzadkich zdarzeniach mówi więcej niż AUC.
 */
export function averagePrecision(y: Binary, scores: Numbers): number {
  const curve = precisionRecallCurve(y, scores);
  let total = 0;
  let previousRecall = 0;
  for (let k = 0; k < curve.recall.length; k++) {
    total += (curve.recall[k] - previousRecall) * curve.precision[k];
    previousRecall = curve.recall[k];
  }
  return curve.recall.length && Number.isFinite(curve.recall[0]) ? total : NaN;
}

// ═════════════════════════════ kalibracja ═════════════════════════════

/** Średnia strata logarytmiczna = −średnia(wynik × log(szansa) + (1 − wynik) × log(1 − szansa)); szanse przycięte do [1e-15, 1 − 1e-15]. */
export function logLoss(y: Binary, p: Numbers): number {
  const yy = toBinary(y, 'logLoss');
  checkSameLength(yy, p, 'logLoss');
  if (yy.length === 0) return NaN;
  let total = 0;
  for (let i = 0; i < yy.length; i++) {
    const q = Math.min(Math.max(p[i], 1e-15), 1 - 1e-15);
    total -= yy[i] === 1 ? Math.log(q) : Math.log(1 - q);
  }
  return total / yy.length;
}

/** Wynik Briera = średnia (szansa − wynik 0/1)². 0 = idealnie; zawsze 0,25 = „rzut monetą" przy szansie 0,5. */
export function brierScore(y: Binary, p: Numbers): number {
  const yy = toBinary(y, 'brierScore');
  checkSameLength(yy, p, 'brierScore');
  if (yy.length === 0) return NaN;
  let total = 0;
  for (let i = 0; i < yy.length; i++) total += (p[i] - yy[i]) ** 2;
  return total / yy.length;
}

export interface CalibrationBin {
  lower: number;
  upper: number;
  count: number;
  positives: number;
  /** Średnia przewidywana szansa w koszyku. */
  meanPredicted: number;
  /** Odsetek zdarzeń zaobserwowanych w koszyku. */
  observedRate: number;
}

/**
 * Koszyki kalibracji: dzielimy szanse na przedziały ('uniform' — równe szerokości 0…1, 'quantile' — po równo graczy)
 * i w każdym porównujemy średnią przewidywaną szansę z odsetkiem zdarzeń, które naprawdę zaszły.
 * Model dobrze skalibrowany: punkty leżą na przekątnej.
 */
export function calibrationBins(y: Binary, p: Numbers, options: { bins?: number; strategy?: 'uniform' | 'quantile' } = {}): CalibrationBin[] {
  const yy = toBinary(y, 'calibrationBins');
  checkSameLength(yy, p, 'calibrationBins');
  const bins = options.bins ?? 10;
  const edges = new Float64Array(bins + 1);
  if ((options.strategy ?? 'uniform') === 'uniform') {
    for (let b = 0; b <= bins; b++) edges[b] = b / bins;
  } else {
    if (yy.length === 0) throw new Error('calibrationBins: koszyki kwantylowe wymagają danych');
    for (let b = 0; b <= bins; b++) edges[b] = percentile(p, (100 * b) / bins);
  }
  const count = new Float64Array(bins);
  const positives = new Float64Array(bins);
  const sumPredicted = new Float64Array(bins);
  for (let i = 0; i < yy.length; i++) {
    // numer koszyka = ile WEWNĘTRZNYCH granic jest < szansa (wartość na granicy należy do niższego koszyka)
    let b = 0;
    while (b < bins - 1 && p[i] > edges[b + 1]) b++;
    count[b]++;
    positives[b] += yy[i];
    sumPredicted[b] += p[i];
  }
  return Array.from({ length: bins }, (_, b) => ({
    lower: edges[b], upper: edges[b + 1], count: count[b], positives: positives[b],
    meanPredicted: count[b] ? sumPredicted[b] / count[b] : NaN, observedRate: count[b] ? positives[b] / count[b] : NaN,
  }));
}

/** Oczekiwany błąd kalibracji = suma po koszykach (liczba w koszyku / wszyscy) × |zaobserwowane − przewidywane|. */
export function expectedCalibrationError(bins: readonly CalibrationBin[]): number {
  let n = 0;
  let total = 0;
  for (const bin of bins) {
    if (bin.count === 0) continue;
    n += bin.count;
    total += bin.count * Math.abs(bin.observedRate - bin.meanPredicted);
  }
  return n > 0 ? total / n : NaN;
}

export interface PlattFit {
  /** Nachylenie a: szansa = 1 / (1 + e^−(a × wynik + b)). */
  slope: number;
  /** Przesunięcie b. */
  intercept: number;
  iterations: number;
}

/**
 * Kalibracja Platta: dopasowujemy krzywą S do (wynik modelu → zaobserwowany wynik) metodą Newtona,
 * minimalizując stratę logarytmiczną. Cele wygładzone (domyślnie): zdarzenie = (N₊ + 1) / (N₊ + 2), brak = 1 / (N₋ + 2),
 * żeby model nie wierzył bezgranicznie w małe próbki.
 */
export function plattScaling(scores: Numbers, y: Binary, options: { smoothTargets?: boolean; maxIterations?: number } = {}): PlattFit {
  const yy = toBinary(y, 'plattScaling');
  checkSameLength(yy, scores, 'plattScaling');
  const n = yy.length;
  let nPos = 0;
  for (let i = 0; i < n; i++) nPos += yy[i];
  const nNeg = n - nPos;
  const smooth = options.smoothTargets ?? true;
  const hi = smooth ? (nPos + 1) / (nPos + 2) : 1;
  const lo = smooth ? 1 / (nNeg + 2) : 0;
  const targets = Float64Array.from(yy, (v) => (v === 1 ? hi : lo));
  const loss = (a: number, b: number) => {
    let total = 0;
    for (let i = 0; i < n; i++) {
      const eta = a * scores[i] + b;
      total += (eta > 0 ? eta + Math.log1p(Math.exp(-eta)) : Math.log1p(Math.exp(eta))) - targets[i] * eta;
    }
    return total;
  };
  let a = 0;
  let b = Math.log((nPos + 1) / (nNeg + 1));
  let current = loss(a, b);
  let iterations = 0;
  for (; iterations < (options.maxIterations ?? 100); iterations++) {
    // gradient i macierz drugich pochodnych (Hesjan) straty względem (a, b)
    let ga = 0;
    let gb = 0;
    let haa = 1e-12;
    let hab = 0;
    let hbb = 1e-12;
    for (let i = 0; i < n; i++) {
      const prob = sigmoid(a * scores[i] + b);
      const diff = prob - targets[i];
      const w = prob * (1 - prob);
      ga += diff * scores[i];
      gb += diff;
      haa += w * scores[i] * scores[i];
      hab += w * scores[i];
      hbb += w;
    }
    if (Math.abs(ga) < 1e-12 * n && Math.abs(gb) < 1e-12 * n) break;
    const det = haa * hbb - hab * hab;
    const da = (hbb * ga - hab * gb) / det;
    const db = (haa * gb - hab * ga) / det;
    // krok Newtona, skracany o połowę, gdyby strata wzrosła
    let stepSize = 1;
    let next = loss(a - da, b - db);
    while (next > current && stepSize > 1e-10) {
      stepSize /= 2;
      next = loss(a - stepSize * da, b - stepSize * db);
    }
    a -= stepSize * da;
    b -= stepSize * db;
    const improvement = current - next;
    current = next;
    if (Math.abs(stepSize * da) < 1e-13 && Math.abs(stepSize * db) < 1e-13) break;
    if (improvement < 0) break;
  }
  return { slope: a, intercept: b, iterations };
}

/** Szanse po kalibracji Platta: 1 / (1 + e^−(a × wynik + b)). */
export function applyPlatt(fit: PlattFit, scores: Numbers): Float64Array {
  return Float64Array.from(scores, (s) => sigmoid(fit.slope * s + fit.intercept));
}

export interface IsotonicFit {
  /** Różne wartości wyniku rosnąco. */
  x: Float64Array;
  /** Skalibrowana szansa dla każdej z nich (niemalejąca). */
  fitted: Float64Array;
  /** Bloki PAV: zakres numerów w x i wspólna wartość. */
  blocks: { from: number; to: number; value: number; weight: number }[];
  /** Ile razy algorytm scalał sąsiednie bloki. */
  merges: number;
}

/**
 * Kalibracja izotoniczna (algorytm PAV — „sąsiedzi łączą się, gdy psują kolejność"):
 *   1. ustaw graczy rosnąco po wyniku; równe wyniki połącz (wartość = odsetek zdarzeń, waga = liczba graczy),
 *   2. idź od lewej; gdy blok ma wyższą wartość niż następny, połącz je w jeden o wartości
 *      = średnia ważona ich wartości; łącz dalej w lewo, dopóki kolejność jest zepsuta,
 *   3. wynik to schodki niemalejące: najbliższe danym w sensie sumy kwadratów.
 */
export function isotonicCalibration(scores: Numbers, y: Binary): IsotonicFit {
  const yy = toBinary(y, 'isotonicCalibration');
  checkSameLength(yy, scores, 'isotonicCalibration');
  const order = Array.from({ length: yy.length }, (_, i) => i).sort((a, b) => scores[a] - scores[b]);
  const xs: number[] = [];
  const weights: number[] = [];
  const sums: number[] = [];
  for (const i of order) {
    if (xs.length && xs[xs.length - 1] === scores[i]) {
      weights[weights.length - 1]++;
      sums[sums.length - 1] += yy[i];
    } else {
      xs.push(scores[i]);
      weights.push(1);
      sums.push(yy[i]);
    }
  }
  const blocks: { from: number; to: number; value: number; weight: number }[] = [];
  let merges = 0;
  for (let k = 0; k < xs.length; k++) {
    blocks.push({ from: k, to: k, value: sums[k] / weights[k], weight: weights[k] });
    while (blocks.length > 1 && blocks[blocks.length - 2].value > blocks[blocks.length - 1].value) {
      const right = blocks.pop() as (typeof blocks)[number];
      const left = blocks[blocks.length - 1];
      left.value = (left.value * left.weight + right.value * right.weight) / (left.weight + right.weight);
      left.weight += right.weight;
      left.to = right.to;
      merges++;
    }
  }
  const fitted = new Float64Array(xs.length);
  for (const block of blocks) for (let k = block.from; k <= block.to; k++) fitted[k] = block.value;
  return { x: Float64Array.from(xs), fitted, blocks, merges };
}

/** Szanse po kalibracji izotonicznej: interpolacja liniowa między punktami (x, fitted), poza zakresem — wartość skrajna. */
export function applyIsotonic(fit: IsotonicFit, scores: Numbers): Float64Array {
  const { x, fitted } = fit;
  return Float64Array.from(scores, (s) => {
    if (x.length === 0) return NaN;
    if (s <= x[0]) return fitted[0];
    if (s >= x[x.length - 1]) return fitted[x.length - 1];
    let lo = 0;
    let hi = x.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (x[mid] <= s) lo = mid;
      else hi = mid;
    }
    const t = (s - x[lo]) / (x[hi] - x[lo]);
    return fitted[lo] + t * (fitted[hi] - fitted[lo]);
  });
}

// ═════════════════════════════ drzewa decyzyjne (CART) ═════════════════════════════

export type Criterion = 'gini' | 'entropy';

/**
 * Nieczystość węzła z liczebności klas:
 *   Gini = 1 − suma po klasach (udział klasy)²    — szansa pomyłki przy losowym etykietowaniu według udziałów,
 *   entropia = −suma po klasach udział × log2(udział)   — ile bitów niepewności.
 * Węzeł czysty (jedna klasa) → 0.
 */
export function impurity(counts: ArrayLike<number>, criterion: Criterion = 'gini'): number {
  let n = 0;
  for (let c = 0; c < counts.length; c++) n += counts[c];
  if (n === 0) return 0;
  let value = criterion === 'gini' ? 1 : 0;
  for (let c = 0; c < counts.length; c++) {
    const share = counts[c] / n;
    if (criterion === 'gini') value -= share * share;
    else if (share > 0) value -= share * Math.log2(share);
  }
  return value;
}

function encodeClasses(y: ArrayLike<number | boolean>, where: string): { codes: Int32Array; classes: number[] } {
  const numeric = Array.from({ length: y.length }, (_, i) => {
    const v = y[i];
    const num = v === true ? 1 : v === false ? 0 : v;
    if (typeof num !== 'number' || !Number.isFinite(num)) throw new Error(`${where}: zła etykieta w wierszu ${i}`);
    return num;
  });
  const classes = [...new Set(numeric)].sort((a, b) => a - b);
  const index = new Map(classes.map((c, k) => [c, k]));
  return { codes: Int32Array.from(numeric, (v) => index.get(v) as number), classes };
}

export interface SplitCandidate {
  threshold: number;
  /** Zysk = nieczystość rodzica − (n lewe / n) × nieczystość lewego − (n prawe / n) × nieczystość prawego. */
  gain: number;
  leftCount: number;
  rightCount: number;
  impurityLeft: number;
  impurityRight: number;
}

interface BestSplit extends SplitCandidate {
  feature: number;
}

/** Wszystkie podziały jednej cechy wśród podanych wierszy (wewnętrzne, na kodach klas). */
function scanFeature(column: Numbers, codes: Int32Array, k: number, rows: ArrayLike<number>, criterion: Criterion, minLeaf: number, collect: boolean): { best: SplitCandidate | null; all: SplitCandidate[] } {
  const order = Array.from(rows).sort((a, b) => column[a] - column[b]);
  const total = new Float64Array(k);
  for (const i of order) total[codes[i]]++;
  const n = order.length;
  const parent = impurity(total, criterion);
  const left = new Float64Array(k);
  const right = Float64Array.from(total);
  let best: SplitCandidate | null = null;
  const all: SplitCandidate[] = [];
  for (let m = 0; m < n - 1; m++) {
    const c = codes[order[m]];
    left[c]++;
    right[c]--;
    const here = column[order[m]];
    const next = column[order[m + 1]];
    if (here === next) continue; // próg tylko między RÓŻNYMI wartościami
    const leftCount = m + 1;
    const rightCount = n - leftCount;
    if (leftCount < minLeaf || rightCount < minLeaf) continue;
    const impurityLeft = impurity(left, criterion);
    const impurityRight = impurity(right, criterion);
    const gain = parent - (leftCount / n) * impurityLeft - (rightCount / n) * impurityRight;
    const candidate = { threshold: (here + next) / 2, gain, leftCount, rightCount, impurityLeft, impurityRight };
    if (collect) all.push(candidate);
    if (!best || gain > best.gain + 1e-12) best = candidate;
  }
  return { best, all };
}

/**
 * Wszystkie możliwe podziały jednej cechy (próg = środek między sąsiednimi różnymi wartościami) z zyskiem nieczystości
 * — do lekcji „zbuduj drzewo ręcznie". Opcjonalnie tylko dla wybranych wierszy (węzła) i z minimalną liczbą w liściu.
 */
export function evaluateSplits(column: Numbers, y: ArrayLike<number | boolean>, options: { criterion?: Criterion; rows?: ArrayLike<number>; minSamplesLeaf?: number } = {}): { parentImpurity: number; candidates: SplitCandidate[]; best: SplitCandidate | null } {
  checkSameLength(column, y, 'evaluateSplits');
  const { codes, classes } = encodeClasses(y, 'evaluateSplits');
  const rows = options.rows ?? Int32Array.from({ length: column.length }, (_, i) => i);
  const criterion = options.criterion ?? 'gini';
  const counts = new Float64Array(classes.length);
  for (let r = 0; r < rows.length; r++) counts[codes[rows[r]]]++;
  const { best, all } = scanFeature(column, codes, classes.length, rows, criterion, options.minSamplesLeaf ?? 1, true);
  return { parentImpurity: impurity(counts, criterion), candidates: all, best };
}

export interface TreeNode {
  id: number;
  depth: number;
  /** Liczba wierszy (z powtórzeniami przy bootstrapie) w węźle. */
  samples: number;
  /** Liczebność każdej klasy. */
  counts: number[];
  /** Udział każdej klasy. */
  probabilities: number[];
  /** Klasa większości (remis → niższa). */
  prediction: number;
  impurity: number;
  /** Podział (brak w liściu): idź w lewo, gdy cecha ≤ próg. */
  feature?: number;
  threshold?: number;
  gain?: number;
  left?: number;
  right?: number;
}

export interface TreeSplitStep {
  nodeId: number;
  depth: number;
  samples: number;
  feature: number;
  threshold: number;
  gain: number;
  impurityBefore: number;
  impurityLeft: number;
  impurityRight: number;
  leftSamples: number;
  rightSamples: number;
  /** Najlepszy podział dla każdej rozważanej cechy (do pokazania, czemu wygrała ta). */
  candidates: { feature: number; threshold: number; gain: number }[];
}

export interface DecisionTree {
  /** Węzły w kolejności tworzenia (w głąb, najpierw lewa gałąź); nodes[0] to korzeń. */
  nodes: TreeNode[];
  /** Ślad podziałów w kolejności wykonania. */
  splits: TreeSplitStep[];
  classes: number[];
  featureCount: number;
  criterion: Criterion;
  depth: number;
  leaves: number;
}

export interface TreeOptions {
  criterion?: Criterion;
  /** Największa głębokość (korzeń = 0); domyślnie bez limitu. */
  maxDepth?: number;
  /** Najmniejsza liczba wierszy w liściu (domyślnie 1). */
  minSamplesLeaf?: number;
  /** Najmniejsza liczba wierszy, żeby węzeł w ogóle dzielić (domyślnie 2). */
  minSamplesSplit?: number;
  /** Najmniejszy zysk nieczystości, żeby przyjąć podział (domyślnie 0). */
  minImpurityDecrease?: number;
  /** Ile losowych cech rozważać w każdym węźle (las); wymaga rng. Domyślnie wszystkie. */
  maxFeatures?: number;
  rng?: Rng;
  /** Wiersze, na których uczymy (np. próba bootstrapowa — z powtórzeniami). Domyślnie wszystkie. */
  rows?: ArrayLike<number>;
}

function chooseFeatures(p: number, maxFeatures: number | undefined, rng: Rng | undefined): number[] {
  const all = Array.from({ length: p }, (_, j) => j);
  if (maxFeatures === undefined || maxFeatures >= p) return all;
  if (!rng) throw new Error('decisionTree: losowy podzbiór cech wymaga obiektu rng');
  // częściowe tasowanie Fishera–Yatesa: pierwsze maxFeatures pozycji to losowy podzbiór; potem rosnąco
  for (let m = 0; m < maxFeatures; m++) {
    const j = rng.int(m, p - 1);
    const tmp = all[m];
    all[m] = all[j];
    all[j] = tmp;
  }
  return all.slice(0, maxFeatures).sort((a, b) => a - b);
}

/**
 * Drzewo decyzyjne CART: zaczynamy od wszystkich graczy w korzeniu i dla każdego węzła:
 *   1. jeśli węzeł jest czysty, za mały albo za głęboki — zostaje liściem,
 *   2. inaczej dla każdej cechy sprawdzamy każdy próg „cecha ≤ próg?" i liczymy zysk
 *      = nieczystość węzła − średnia ważona nieczystość dwóch dzieci,
 *   3. wybieramy pytanie o największym zysku i powtarzamy w obu dzieciach.
 * Przycinanie z góry: maxDepth, minSamplesLeaf, minSamplesSplit, minImpurityDecrease.
 */
export function decisionTree(columns: readonly Numbers[], y: ArrayLike<number | boolean>, options: TreeOptions = {}): DecisionTree {
  const n = y.length;
  if (n === 0) throw new Error('decisionTree: brak danych');
  checkColumns(columns, n, 'decisionTree');
  const { codes, classes } = encodeClasses(y, 'decisionTree');
  const k = classes.length;
  const criterion = options.criterion ?? 'gini';
  const maxDepth = options.maxDepth ?? Infinity;
  const minLeaf = Math.max(1, options.minSamplesLeaf ?? 1);
  const minSplit = Math.max(2, options.minSamplesSplit ?? 2);
  const minDecrease = options.minImpurityDecrease ?? 0;
  const nodes: TreeNode[] = [];
  const splits: TreeSplitStep[] = [];
  let depthReached = 0;
  const build = (rows: number[], depth: number): number => {
    const counts = new Array<number>(k).fill(0);
    for (const i of rows) counts[codes[i]]++;
    let prediction = 0;
    for (let c = 1; c < k; c++) if (counts[c] > counts[prediction]) prediction = c;
    const node: TreeNode = {
      id: nodes.length, depth, samples: rows.length, counts, probabilities: counts.map((c) => c / rows.length),
      prediction: classes[prediction], impurity: impurity(counts, criterion),
    };
    nodes.push(node);
    depthReached = Math.max(depthReached, depth);
    if (depth >= maxDepth || rows.length < minSplit || node.impurity <= 1e-15) return node.id;
    let best: BestSplit | null = null;
    const candidates: { feature: number; threshold: number; gain: number }[] = [];
    for (const feature of chooseFeatures(columns.length, options.maxFeatures, options.rng)) {
      const result = scanFeature(columns[feature], codes, k, rows, criterion, minLeaf, false).best;
      if (!result) continue;
      candidates.push({ feature, threshold: result.threshold, gain: result.gain });
      if (!best || result.gain > best.gain + 1e-12) best = { ...result, feature };
    }
    if (!best || best.gain < minDecrease - 1e-15) return node.id;
    const leftRows: number[] = [];
    const rightRows: number[] = [];
    for (const i of rows) (columns[best.feature][i] <= best.threshold ? leftRows : rightRows).push(i);
    node.feature = best.feature;
    node.threshold = best.threshold;
    node.gain = best.gain;
    splits.push({
      nodeId: node.id, depth, samples: rows.length, feature: best.feature, threshold: best.threshold, gain: best.gain,
      impurityBefore: node.impurity, impurityLeft: best.impurityLeft, impurityRight: best.impurityRight,
      leftSamples: leftRows.length, rightSamples: rightRows.length, candidates,
    });
    node.left = build(leftRows, depth + 1);
    node.right = build(rightRows, depth + 1);
    return node.id;
  };
  const rootRows = options.rows ? Array.from(options.rows) : Array.from({ length: n }, (_, i) => i);
  build(rootRows, 0);
  const leaves = nodes.filter((node) => node.feature === undefined).length;
  return { nodes, splits, classes, featureCount: columns.length, criterion, depth: depthReached, leaves };
}

/** Liść, do którego trafia jeden gracz: od korzenia — w lewo, gdy cecha ≤ próg, inaczej w prawo. */
export function treeLeaf(tree: DecisionTree, row: Numbers): TreeNode {
  let node = tree.nodes[0];
  while (node.feature !== undefined) {
    node = tree.nodes[(row[node.feature] <= (node.threshold as number) ? node.left : node.right) as number];
  }
  return node;
}

function rowOf(columns: readonly Numbers[], i: number): number[] {
  return columns.map((column) => column[i]);
}

/** Szansa wybranej klasy (domyślnie ostatniej, przy 0/1 — klasy 1) = jej udział w liściu gracza. */
export function treeProbabilities(tree: DecisionTree, columns: readonly Numbers[], cls: number = tree.classes[tree.classes.length - 1]): Float64Array {
  const index = tree.classes.indexOf(cls);
  const n = columns.length ? columns[0].length : 0;
  return Float64Array.from({ length: n }, (_, i) => (index < 0 ? 0 : treeLeaf(tree, rowOf(columns, i)).probabilities[index]));
}

/** Przewidywana klasa = klasa większości w liściu gracza. */
export function treePredictClass(tree: DecisionTree, columns: readonly Numbers[]): number[] {
  const n = columns.length ? columns[0].length : 0;
  return Array.from({ length: n }, (_, i) => treeLeaf(tree, rowOf(columns, i)).prediction);
}

/**
 * Ważność cech z drzewa (spadek nieczystości):
 *   dla każdego podziału: (wiersze w węźle / wiersze w korzeniu) × zysk, dodane do cechy podziału,
 *   na koniec dzielone przez sumę, żeby ważności sumowały się do 1 (drzewo bez podziałów → same zera).
 * Pułapka: faworyzuje cechy z wieloma różnymi wartościami (więcej progów do wyboru).
 */
export function treeImportance(tree: DecisionTree): Float64Array {
  const importance = new Float64Array(tree.featureCount);
  const rootSamples = tree.nodes[0].samples;
  for (const node of tree.nodes) {
    if (node.feature === undefined) continue;
    importance[node.feature] += (node.samples / rootSamples) * (node.gain as number);
  }
  let total = 0;
  for (const v of importance) total += v;
  return total > 0 ? importance.map((v) => v / total) : importance;
}

export interface RandomForest {
  trees: DecisionTree[];
  classes: number[];
  /** Wiersze użyte przez każde drzewo (z powtórzeniami). */
  bags: Int32Array[];
  /** Szansa ostatniej klasy liczona tylko z drzew, które danego wiersza NIE widziały (NaN, gdy takich brak). */
  oobProbability: Float64Array;
  /** Trafność „poza workiem" przy progu 0,5 (tylko wiersze z oceną). */
  oobAccuracy: number;
  /** Średnia znormalizowanych ważności drzew (suma 1). */
  importance: Float64Array;
}

/**
 * Las losowy: wiele drzew, każde
 *   • uczone na próbie bootstrapowej wierszy (n losowań ze zwracaniem),
 *   • w każdym węźle wybiera najlepszy podział tylko spośród losowego podzbioru cech (maxFeatures).
 * Przewidywanie = średnia szans z drzew. Wiersze, których drzewo nie wylosowało („poza workiem", out-of-bag),
 * dają uczciwą ocenę bez osobnego zbioru testowego.
 */
export function randomForest(columns: readonly Numbers[], y: ArrayLike<number | boolean>, rng: Rng, options: Omit<TreeOptions, 'rng' | 'rows'> & { trees?: number; bootstrap?: boolean } = {}): RandomForest {
  const n = y.length;
  checkColumns(columns, n, 'randomForest');
  const { codes, classes } = encodeClasses(y, 'randomForest');
  const p = columns.length;
  const count = options.trees ?? 100;
  const maxFeatures = options.maxFeatures ?? Math.max(1, Math.floor(Math.sqrt(p)));
  const bootstrap = options.bootstrap ?? true;
  const trees: DecisionTree[] = [];
  const bags: Int32Array[] = [];
  const oobSum = new Float64Array(n);
  const oobCount = new Int32Array(n);
  const importance = new Float64Array(p);
  const lastClass = classes[classes.length - 1];
  for (let t = 0; t < count; t++) {
    const bag = bootstrap ? Int32Array.from({ length: n }, () => rng.int(0, n - 1)) : Int32Array.from({ length: n }, (_, i) => i);
    const tree = decisionTree(columns, y, { ...options, maxFeatures, rng, rows: bag });
    trees.push(tree);
    bags.push(bag);
    const inBag = new Uint8Array(n);
    for (const i of bag) inBag[i] = 1;
    for (let i = 0; i < n; i++) {
      if (inBag[i]) continue;
      oobSum[i] += treeLeafProbability(tree, columns, i, lastClass);
      oobCount[i]++;
    }
    const treeImp = treeImportance(tree);
    for (let j = 0; j < p; j++) importance[j] += treeImp[j] / count;
  }
  const oobProbability = Float64Array.from(oobSum, (s, i) => (oobCount[i] ? s / oobCount[i] : NaN));
  let correct = 0;
  let judged = 0;
  for (let i = 0; i < n; i++) {
    if (!oobCount[i]) continue;
    judged++;
    if ((oobProbability[i] >= 0.5 ? classes.length - 1 : 0) === codes[i]) correct++;
  }
  let total = 0;
  for (const v of importance) total += v;
  return { trees, classes, bags, oobProbability, oobAccuracy: judged ? correct / judged : NaN, importance: total > 0 ? importance.map((v) => v / total) : importance };
}

function treeLeafProbability(tree: DecisionTree, columns: readonly Numbers[], i: number, cls: number): number {
  const index = tree.classes.indexOf(cls);
  return index < 0 ? 0 : treeLeaf(tree, rowOf(columns, i)).probabilities[index];
}

/** Szansa wybranej klasy (domyślnie ostatniej) = średnia szans ze wszystkich drzew lasu. */
export function forestProbabilities(forest: RandomForest, columns: readonly Numbers[], cls: number = forest.classes[forest.classes.length - 1]): Float64Array {
  const n = columns.length ? columns[0].length : 0;
  const out = new Float64Array(n);
  for (const tree of forest.trees) {
    for (let i = 0; i < n; i++) out[i] += treeLeafProbability(tree, columns, i, cls) / forest.trees.length;
  }
  return out;
}

/**
 * Ważność permutacyjna: o ile spada miara (np. trafność albo AUC — „im więcej, tym lepiej"), gdy wymieszamy
 * wartości jednej cechy między graczami (zrywając jej związek z wynikiem), a resztę zostawimy:
 *   ważność cechy = miara na danych prawdziwych − średnia miara po wymieszaniu tej cechy (repeats razy).
 * Liczona najlepiej na danych testowych. Pułapka: cechy skorelowane „zastępują się" i obie wychodzą mało ważne.
 */
export function permutationImportance(
  predict: (columns: readonly Numbers[]) => Numbers, columns: readonly Numbers[], y: Binary, metric: (y: Binary, scores: Numbers) => number, rng: Rng, repeats = 5,
): { baseline: number; mean: Float64Array; sd: Float64Array; drops: Float64Array[] } {
  const baseline = metric(y, predict(columns));
  const p = columns.length;
  const drops: Float64Array[] = [];
  const meanDrop = new Float64Array(p);
  const sdDrop = new Float64Array(p);
  for (let j = 0; j < p; j++) {
    const featureDrops = new Float64Array(repeats);
    for (let r = 0; r < repeats; r++) {
      const shuffled = rng.shuffle(Float64Array.from(columns[j]));
      const modified = columns.map((column, l) => (l === j ? shuffled : column));
      featureDrops[r] = baseline - metric(y, predict(modified));
    }
    let total = 0;
    for (const d of featureDrops) total += d;
    meanDrop[j] = total / repeats;
    let squares = 0;
    for (const d of featureDrops) squares += (d - meanDrop[j]) ** 2;
    sdDrop[j] = repeats > 1 ? Math.sqrt(squares / (repeats - 1)) : 0;
    drops.push(featureDrops);
  }
  return { baseline, mean: meanDrop, sd: sdDrop, drops };
}
