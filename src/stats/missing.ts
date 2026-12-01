/**
 * Braki danych (lekcje 14.4 „Dlaczego brakuje danych" i 14.5 „Uzupełnianie braków").
 *
 *   14.4 — nakładanie braków trzema mechanizmami (z maską, żeby znać prawdę), wzorce braków,
 *          co robi usunięcie wierszy z brakami (analiza pełnych wierszy) w porównaniu z prawdą,
 *   14.5 — uzupełnianie: średnią, z regresji, z regresji z losowym składnikiem, wielokrotne uzupełnianie
 *          z łączeniem regułami Rubina, ważenie odwrotnością szansy obserwacji, analiza wrażliwości (przesunięcie o delta).
 *
 * Brak zapisujemy jako NaN. Maska `observed`: 1 = wartość widoczna, 0 = brak.
 * Czyste funkcje: bez DOM, bez Math.random — losowość tylko z przekazanego Rng. Funkcje nie zmieniają wejścia.
 * Wartości wzorcowe: numpy / scipy (tests/fixtures/generate_missing.py → missing.json, sekcja "missing").
 */

/*
 * SPIS FUNKCJI
 *
 * Mechanizmy braków (14.4):
 *   missingChances(driver, rate, strength) — szansa braku dla każdego wiersza: krzywa S od wystandaryzowanego „sprawcy",
 *                                            przesunięta tak, żeby średnio brakowało `rate`
 *   applyMissingCompletelyAtRandom(values, rate, rng) — braki zupełnie losowe (MCAR): każdy wiersz z tą samą szansą
 *   applyMissingAtRandom(values, driver, rate, strength, rng) — braki zależne od innej, widocznej kolumny (MAR)
 *   applyMissingNotAtRandom(values, rate, strength, rng) — braki zależne od samej brakującej wartości (MNAR)
 *   applyMissing(values, mechanism, opts, rng) — jedno wejście dla trzech mechanizmów (do przełącznika w lekcji)
 *   observedMask(values)                   — maska: 1 = liczba widoczna, 0 = NaN / brak
 *   missingPatterns(columns)               — wzorce braków w wierszach (np. „✓✓✗") i ich liczebności
 *   driverByMissingness(driver, observed)  — średnia innej kolumny w wierszach z brakiem i bez (zdradza MAR)
 *   completeCaseComparison(trueValues, observed, level?) — średnia z pełnych wierszy kontra prawda: obciążenie, przedział
 * Uzupełnianie (14.5):
 *   naiveMeanInterval(values, level?)      — przedział t dla średniej, traktujący wszystkie wartości jak prawdziwe
 *   meanImputation(values)                 — wstawienie średniej widocznych (zaniża rozrzut)
 *   regressionImputation(target, predictors, opts?) — wstawienie przewidywania z regresji (opcjonalnie + losowy szum)
 *   stochasticRegressionImputation(target, predictors, rng) — przewidywanie z regresji + losowa reszta
 *   multipleImputation(target, predictors, m, rng, opts?) — m wersji danych (parametry modelu też losowane) + reguły Rubina
 *   rubinPool(estimates, variances, opts?) — łączenie m wyników: niepewność = średni rozrzut w wersji + rozrzut między wersjami × (1 + 1/m)
 *   observationChances(observed, predictors) — szansa, że wartość jest widoczna, z regresji logistycznej na widocznych kolumnach
 *   inverseProbabilityWeightedMean(values, observed, chances) — średnia ważona odwrotnością szansy obserwacji (Hájek)
 *   shiftImputed(values, imputed, delta)   — analiza wrażliwości: uzupełnione wartości przesunięte o delta
 *   deltaSensitivity(datasets, imputed, deltas, opts?) — wynik wielokrotnego uzupełniania dla każdej delty („co, jeśli brakujące są gorsze")
 *
 * KONWENCJE:
 *   • missingChances standaryzuje „sprawcę" odchyleniem populacyjnym (dzielonym przez n); siła = zmiana ln szans braku
 *     na jedno odchylenie sprawcy. Siła > 0: większa wartość → częściej brak. Przesunięcie dobieramy bisekcją.
 *   • Nakładanie braków zużywa DOKŁADNIE jedną liczbę losową na wiersz (rng.float()), we wszystkich trzech mechanizmach —
 *     to samo ziarno daje porównywalne układy braków.
 *   • Regresja w uzupełnianiu: zwykłe najmniejsze kwadraty z przesunięciem (models.linearRegression) na wierszach,
 *     gdzie cel i wszystkie predyktory są widoczne. Predyktory w wierszach do uzupełnienia muszą być widoczne.
 *   • multipleImputation to „właściwe" uzupełnianie bayesowskie (jak mice.norm / Rubin 1987): w każdej wersji losujemy
 *     σ² = suma kwadratów reszt / chi-kwadrat(n − k), potem współczynniki z normalnego(β̂, σ² (X'X)⁻¹), potem wartości + szum.
 *   • rubinPool: stopnie swobody Rubina (m − 1)(1 + 1/r)²; z podanym `dfComplete` — poprawka Barnarda–Rubina (1999).
 *     Gdy rozrzut między wersjami = 0, stopnie swobody = dfComplete (albo ∞ → przedział z).
 *   • Średnia ważona odwrotnością szansy: wersja Hájka (dzielimy przez sumę wag, nie przez n).
 */

import { Rng } from './rng';
import { normalQuantile, sampleStandardGamma, tQuantileUpper } from './dist';
import { linearRegression, logisticRegression } from './models';

type Numbers = ArrayLike<number>;
export type MissingMechanism = 'MCAR' | 'MAR' | 'MNAR';

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom ufności musi być z przedziału (0, 1), dostałem ${level}`);
}
function checkRate(rate: number, where: string): void {
  if (!(rate >= 0 && rate <= 1)) throw new Error(`${where}: odsetek braków musi być z przedziału 0…1, dostałem ${rate}`);
}
function logistic(x: number): number {
  return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
}
/** Wartość krytyczna: z dla df = ∞, inaczej t. */
function criticalValue(level: number, df: number): number {
  return Number.isFinite(df) ? tQuantileUpper((1 - level) / 2, df) : normalQuantile((1 + level) / 2);
}

// ═══════════════════════════════ Mechanizmy braków (14.4) ═══════════════════════════════

/**
 * Szansa braku dla każdego wiersza:
 *   z = (sprawca − średnia sprawcy) / odchylenie sprawcy        (wystandaryzowany „sprawca" braku),
 *   szansa braku = krzywa S(przesunięcie + siła × z)            (krzywa S = 1 / (1 + e^(−x))),
 *   przesunięcie dobrane tak, żeby średnia szans = rate.
 * Siła 0 → wszystkie szanse równe rate (braki zupełnie losowe). Siła 2 → przy sprawcy o 1 odchylenie wyżej
 * szanse braku rosną e² ≈ 7,4 raza. Sprawca stały (zerowy rozrzut) → wszystkie szanse = rate.
 */
export function missingChances(driver: Numbers, rate: number, strength: number): Float64Array {
  checkRate(rate, 'missingChances');
  const n = driver.length;
  const chances = new Float64Array(n);
  if (n === 0) return chances;
  if (rate === 0 || rate === 1) return chances.fill(rate);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += driver[i];
  mean /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (driver[i] - mean) ** 2;
  const sd = Math.sqrt(ss / n);
  if (!(sd > 0) || strength === 0) return chances.fill(rate);
  const z = Float64Array.from(driver, (d) => (d - mean) / sd);
  const averageChance = (shift: number): number => {
    let s = 0;
    for (let i = 0; i < n; i++) s += logistic(shift + strength * z[i]);
    return s / n;
  };
  // średnia szans rośnie z przesunięciem — bisekcja na szerokim przedziale
  let lo = -50 - Math.abs(strength) * 50;
  let hi = 50 + Math.abs(strength) * 50;
  for (let iter = 0; iter < 200 && hi - lo > 1e-13; iter++) {
    const mid = (lo + hi) / 2;
    if (averageChance(mid) < rate) lo = mid;
    else hi = mid;
  }
  const shift = (lo + hi) / 2;
  for (let i = 0; i < n; i++) chances[i] = logistic(shift + strength * z[i]);
  return chances;
}

export interface MissingResult {
  mechanism: MissingMechanism;
  /** Wartości z brakami (NaN = brak). */
  values: Float64Array;
  /** Maska: 1 = widoczne, 0 = brak. */
  observed: Uint8Array;
  /** Szansa braku, z jaką losowano każdy wiersz. */
  chances: Float64Array;
  missingCount: number;
  /** Odsetek braków, który faktycznie wyszedł. */
  missingRate: number;
}

/** Losuje braki z podanymi szansami: wiersz znika, gdy liczba losowa < szansa braku (jedna liczba na wiersz). */
function drawMissing(values: Numbers, chances: Float64Array, mechanism: MissingMechanism, rng: Rng): MissingResult {
  const n = values.length;
  const out = new Float64Array(n);
  const observed = new Uint8Array(n);
  let missingCount = 0;
  for (let i = 0; i < n; i++) {
    const missing = rng.float() < chances[i];
    if (missing) {
      out[i] = NaN;
      missingCount++;
    } else {
      out[i] = values[i];
      observed[i] = 1;
    }
  }
  return { mechanism, values: out, observed, chances, missingCount, missingRate: n === 0 ? NaN : missingCount / n };
}

/**
 * Braki zupełnie losowe (missing completely at random, MCAR): każdy wiersz znika z tą samą szansą `rate`,
 * niezależnie od czegokolwiek (np. losowo zgubione pakiety). Usunięcie wierszy z brakami NIE przesuwa średniej
 * — tylko zmniejsza próbę.
 */
export function applyMissingCompletelyAtRandom(values: Numbers, rate: number, rng: Rng): MissingResult {
  checkRate(rate, 'applyMissingCompletelyAtRandom');
  return drawMissing(values, new Float64Array(values.length).fill(rate), 'MCAR', rng);
}

/**
 * Braki zależne od innej, WIDOCZNEJ kolumny (missing at random, MAR): szansa braku zależy od `driver`
 * (np. słaby sprzęt rzadziej wysyła telemetrię → strength < 0 przy kolumnie „moc sprzętu").
 * Usunięcie wierszy przesuwa średnią, ale da się to naprawić, bo sprawcę widać (model, wagi).
 */
export function applyMissingAtRandom(values: Numbers, driver: Numbers, rate: number, strength: number, rng: Rng): MissingResult {
  if (driver.length !== values.length) throw new Error('applyMissingAtRandom: driver musi mieć długość jak values');
  return drawMissing(values, missingChances(driver, rate, strength), 'MAR', rng);
}

/**
 * Braki zależne od SAMEJ brakującej wartości (missing not at random, MNAR): np. sesja z awarią nie wysyła logu,
 * więc długie czasy klatek giną częściej (strength > 0). Ani usunięcie wierszy, ani zwykłe uzupełnianie
 * tego nie naprawia — zostaje analiza wrażliwości.
 */
export function applyMissingNotAtRandom(values: Numbers, rate: number, strength: number, rng: Rng): MissingResult {
  return drawMissing(values, missingChances(values, rate, strength), 'MNAR', rng);
}

/** Jedno wejście dla trzech mechanizmów. Dla 'MAR' wymagany `driver`; `strength` domyślnie 1,5. */
export function applyMissing(values: Numbers, mechanism: MissingMechanism, options: { rate: number; strength?: number; driver?: Numbers }, rng: Rng): MissingResult {
  const strength = options.strength ?? 1.5;
  if (mechanism === 'MCAR') return applyMissingCompletelyAtRandom(values, options.rate, rng);
  if (mechanism === 'MAR') {
    if (!options.driver) throw new Error('applyMissing: mechanizm MAR wymaga kolumny driver');
    return applyMissingAtRandom(values, options.driver, options.rate, strength, rng);
  }
  return applyMissingNotAtRandom(values, options.rate, strength, rng);
}

/** Maska widoczności: 1 = liczba skończona, 0 = NaN (albo ±Infinity). */
export function observedMask(values: Numbers): Uint8Array {
  return Uint8Array.from(values as ArrayLike<number>, (v) => (Number.isFinite(v) ? 1 : 0));
}

/**
 * Wzorce braków: dla każdego wiersza napis z „✓" (widoczne) i „✗" (brak) po kolumnach, zliczony.
 * Wynik posortowany od najczęstszego wzorca. Pierwszy zwykle „✓✓✓" — pełne wiersze.
 */
export function missingPatterns(columns: readonly Numbers[]): { pattern: string; count: number; share: number }[] {
  if (columns.length === 0) return [];
  const n = columns[0].length;
  for (const col of columns) if (col.length !== n) throw new Error('missingPatterns: kolumny muszą mieć tę samą długość');
  const counts = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    let pattern = '';
    for (const col of columns) pattern += Number.isFinite(col[i]) ? '✓' : '✗';
    counts.set(pattern, (counts.get(pattern) ?? 0) + 1);
  }
  return Array.from(counts, ([pattern, count]) => ({ pattern, count, share: count / n })).sort((a, b) => b.count - a.count || (a.pattern < b.pattern ? -1 : 1));
}

/**
 * Średnia innej (widocznej) kolumny w wierszach, gdzie badana wartość jest widoczna, i tam, gdzie jej brak.
 * Duża różnica = braki zależą od tej kolumny (MAR albo MNAR), a nie są zupełnie losowe.
 * Uwaga: przy MNAR różnica może być mała — mechanizmu zależnego od samej wartości nie da się wykryć z danych.
 */
export function driverByMissingness(driver: Numbers, observed: ArrayLike<number>): { meanWhenObserved: number; meanWhenMissing: number; difference: number; observedCount: number; missingCount: number } {
  if (driver.length !== observed.length) throw new Error('driverByMissingness: driver i observed muszą mieć tę samą długość');
  let so = 0;
  let no = 0;
  let sm = 0;
  let nm = 0;
  for (let i = 0; i < driver.length; i++) {
    if (observed[i]) {
      so += driver[i];
      no++;
    } else {
      sm += driver[i];
      nm++;
    }
  }
  const meanWhenObserved = no === 0 ? NaN : so / no;
  const meanWhenMissing = nm === 0 ? NaN : sm / nm;
  return { meanWhenObserved, meanWhenMissing, difference: meanWhenMissing - meanWhenObserved, observedCount: no, missingCount: nm };
}

export interface MeanInterval {
  n: number;
  mean: number;
  sd: number;
  standardError: number;
  lower: number;
  upper: number;
}

/**
 * Przedział t dla średniej: średnia ± t × odchylenie / √n. Pomija NaN.
 * „Naiwny", bo traktuje KAŻDĄ wartość jak prawdziwą — po wstawieniu średniej albo przewidywań
 * przedział wychodzi za wąski (udaje, że wiemy więcej, niż wiemy).
 */
export function naiveMeanInterval(values: Numbers, level = 0.95): MeanInterval {
  checkLevel(level, 'naiveMeanInterval');
  let n = 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) {
    n++;
    sum += values[i];
  }
  const mean = n === 0 ? NaN : sum / n;
  let ss = 0;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) ss += (values[i] - mean) ** 2;
  const sd = n >= 2 ? Math.sqrt(ss / (n - 1)) : NaN;
  const standardError = sd / Math.sqrt(n);
  const half = n >= 2 ? tQuantileUpper((1 - level) / 2, n - 1) * standardError : NaN;
  return { n, mean, sd, standardError, lower: mean - half, upper: mean + half };
}

/**
 * Co robi usunięcie wierszy z brakami (analiza pełnych wierszy, complete-case analysis):
 * porównanie średniej z widocznych wartości z prawdziwą średnią wszystkich.
 *   obciążenie = średnia z pełnych wierszy − prawdziwa średnia,
 *   czy przedział t z pełnych wierszy obejmuje prawdę.
 * W lekcji prawdę znamy, bo braki nałożyliśmy sami.
 */
export function completeCaseComparison(trueValues: Numbers, observed: ArrayLike<number>, level = 0.95): { truth: { n: number; mean: number; sd: number }; completeCase: MeanInterval; bias: number; relativeBias: number; coversTruth: boolean } {
  if (trueValues.length !== observed.length) throw new Error('completeCaseComparison: trueValues i observed muszą mieć tę samą długość');
  const truthInterval = naiveMeanInterval(trueValues, level);
  const kept = Float64Array.from(trueValues as ArrayLike<number>, (v, i) => (observed[i] ? v : NaN));
  const completeCase = naiveMeanInterval(kept, level);
  const bias = completeCase.mean - truthInterval.mean;
  return {
    truth: { n: truthInterval.n, mean: truthInterval.mean, sd: truthInterval.sd },
    completeCase,
    bias,
    relativeBias: bias / truthInterval.mean,
    coversTruth: completeCase.lower <= truthInterval.mean && truthInterval.mean <= completeCase.upper,
  };
}

// ═══════════════════════════════ Uzupełnianie (14.5) ═══════════════════════════════

export interface Imputation {
  /** Dane po uzupełnieniu (bez NaN w uzupełnionych wierszach). */
  values: Float64Array;
  /** 1 = wartość wstawiona, 0 = oryginalna. */
  imputed: Uint8Array;
  fillCount: number;
}

/**
 * Wstawienie średniej (mean imputation): każdy brak zastępujemy średnią widocznych wartości.
 * Średnia się nie zmienia (przy MCAR), ale rozrzut maleje — wszystkie wstawione wartości są identyczne —
 * a przedziały wychodzą za wąskie, bo próba „udaje" większą.
 */
export function meanImputation(values: Numbers): Imputation & { fillValue: number } {
  let n = 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) {
    n++;
    sum += values[i];
  }
  if (n === 0) throw new Error('meanImputation: brak jakiejkolwiek widocznej wartości');
  const fillValue = sum / n;
  const imputed = new Uint8Array(values.length);
  const out = Float64Array.from(values as ArrayLike<number>, (v, i) => {
    if (Number.isFinite(v)) return v;
    imputed[i] = 1;
    return fillValue;
  });
  return { values: out, imputed, fillValue, fillCount: values.length - n };
}

interface RegressionSetup {
  fitRows: number[];
  fillRows: number[];
  coefficients: Float64Array;
  residualSd: number;
  dfResidual: number;
  unscaledCovariance: number[][];
}

/** Wspólny początek uzupełniania z regresji: które wiersze do dopasowania, które do uzupełnienia, model MNK. */
function setupRegression(target: Numbers, predictors: readonly Numbers[], where: string): RegressionSetup {
  const n = target.length;
  for (const col of predictors) if (col.length !== n) throw new Error(`${where}: predyktory muszą mieć długość jak target`);
  const fitRows: number[] = [];
  const fillRows: number[] = [];
  for (let i = 0; i < n; i++) {
    const predictorsVisible = predictors.every((col) => Number.isFinite(col[i]));
    if (Number.isFinite(target[i])) {
      if (predictorsVisible) fitRows.push(i);
    } else {
      if (!predictorsVisible) throw new Error(`${where}: w wierszu ${i} brakuje celu i predyktora — nie ma z czego przewidzieć`);
      fillRows.push(i);
    }
  }
  const fit = linearRegression(predictors.map((col) => Float64Array.from(fitRows, (i) => col[i])), Float64Array.from(fitRows, (i) => target[i]));
  return { fitRows, fillRows, coefficients: Float64Array.from(fit.coefficients), residualSd: fit.sigma, dfResidual: fit.dfResidual, unscaledCovariance: fit.unscaledCovariance.map((r) => Array.from(r)) };
}

/** Przewidywanie z modelu: przesunięcie + Σ współczynnik × predyktor (wiersz `row`). */
function predictRow(coefficients: ArrayLike<number>, predictors: readonly Numbers[], row: number): number {
  let value = coefficients[0];
  for (let j = 0; j < predictors.length; j++) value += coefficients[j + 1] * predictors[j][row];
  return value;
}

/**
 * Wstawienie z regresji: dopasowujemy prostą (albo płaszczyznę) celu na predyktorach w wierszach, gdzie wszystko widać,
 * i w miejsce braku wstawiamy przewidywanie = przesunięcie + Σ współczynnik × predyktor.
 * Bez szumu wstawione punkty leżą idealnie na linii → zawyżona korelacja i za mały rozrzut.
 * opts.rng — gdy podany, do każdego przewidywania dodajemy losową resztę z normalnego(0, odchylenie reszt).
 */
export function regressionImputation(target: Numbers, predictors: readonly Numbers[], options: { rng?: Rng } = {}): Imputation & { coefficients: Float64Array; residualSd: number; stochastic: boolean } {
  const setup = setupRegression(target, predictors, 'regressionImputation');
  const values = Float64Array.from(target as ArrayLike<number>);
  const imputed = new Uint8Array(target.length);
  for (const row of setup.fillRows) {
    const prediction = predictRow(setup.coefficients, predictors, row);
    values[row] = options.rng ? prediction + options.rng.normal(0, setup.residualSd) : prediction;
    imputed[row] = 1;
  }
  return { values, imputed, fillCount: setup.fillRows.length, coefficients: setup.coefficients, residualSd: setup.residualSd, stochastic: !!options.rng };
}

/**
 * Wstawienie z regresji z losowym składnikiem: przewidywanie + losowa reszta o rozrzucie reszt modelu.
 * Przywraca naturalny rozrzut danych, ale jedna taka wersja nadal udaje pewność (przedział za wąski).
 */
export function stochasticRegressionImputation(target: Numbers, predictors: readonly Numbers[], rng: Rng): Imputation & { coefficients: Float64Array; residualSd: number; stochastic: boolean } {
  return regressionImputation(target, predictors, { rng });
}

export interface RubinPooled {
  m: number;
  /** Wynik łączny = średnia wyników z m wersji. */
  estimate: number;
  /** Średni rozrzut w wersji = średnia wariancji (kwadratów błędów) z m wersji. */
  within: number;
  /** Rozrzut między wersjami = wariancja wyników z m wersji (n − 1). */
  between: number;
  /** Niepewność łączna = w wersji + (1 + 1/m) × między wersjami. */
  total: number;
  standardError: number;
  /** Względny wzrost wariancji przez braki r = (1 + 1/m) × między / w wersji. */
  relativeIncrease: number;
  /** Odsetek informacji utraconej przez braki (fraction of missing information). */
  fractionMissingInfo: number;
  df: number;
  lower: number;
  upper: number;
  level: number;
}

/**
 * Reguły Rubina — łączenie wyników z m uzupełnionych wersji danych:
 *   wynik = średnia wyników,
 *   w wersji = średnia kwadratów błędów (wariancji) z wersji,
 *   między wersjami = wariancja wyników,
 *   niepewność = w wersji + rozrzut między wersjami × (1 + 1/m),
 *   stopnie swobody = (m − 1) × (1 + 1/r)², gdzie r = (1 + 1/m) × między / w wersji;
 *   opts.dfComplete (stopnie swobody pełnych danych, np. n − 1) → poprawka Barnarda–Rubina dla małych prób.
 * Przedział: wynik ± t(df) × √niepewność.
 */
export function rubinPool(estimates: Numbers, variances: Numbers, options: { level?: number; dfComplete?: number } = {}): RubinPooled {
  const level = options.level ?? 0.95;
  checkLevel(level, 'rubinPool');
  const m = estimates.length;
  if (m < 2) throw new Error(`rubinPool: potrzeba co najmniej 2 wersji, dostałem ${m}`);
  if (variances.length !== m) throw new Error('rubinPool: estimates i variances muszą mieć tę samą długość');
  let estimate = 0;
  let within = 0;
  for (let i = 0; i < m; i++) {
    estimate += estimates[i] / m;
    within += variances[i] / m;
  }
  let between = 0;
  for (let i = 0; i < m; i++) between += (estimates[i] - estimate) ** 2 / (m - 1);
  const inflation = (1 + 1 / m) * between;
  const total = within + inflation;
  const relativeIncrease = inflation / within;
  let df: number;
  if (between === 0) df = options.dfComplete ?? Infinity;
  else {
    df = (m - 1) * (1 + 1 / relativeIncrease) ** 2;
    if (options.dfComplete !== undefined) {
      // Barnard–Rubin: λ = (1 + 1/m) × między / niepewność, df_obs = (dfc + 1)/(dfc + 3) × dfc × (1 − λ)
      const dfc = options.dfComplete;
      const lambda = inflation / total;
      const dfObserved = ((dfc + 1) / (dfc + 3)) * dfc * (1 - lambda);
      df = 1 / (1 / df + 1 / dfObserved);
    }
  }
  const fractionMissingInfo = Number.isFinite(df) ? (relativeIncrease + 2 / (df + 3)) / (relativeIncrease + 1) : relativeIncrease / (relativeIncrease + 1);
  const standardError = Math.sqrt(total);
  const half = criticalValue(level, df) * standardError;
  return { m, estimate, within, between, total, standardError, relativeIncrease, fractionMissingInfo, df, lower: estimate - half, upper: estimate + half, level };
}

/** Rozkład Choleskiego A = L·L' (dolna trójkątna L) — do losowania współczynników z rozkładu normalnego wielowymiarowego. */
function cholesky(A: number[][]): number[][] {
  const n = A.length;
  const L = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) {
        if (!(s > 0)) throw new Error('multipleImputation: macierz kowariancji współczynników nie jest dodatnio określona');
        L[i][i] = Math.sqrt(s);
      } else L[i][j] = s / L[j][j];
    }
  }
  return L;
}

/** Domyślna analiza jednej wersji: średnia i jej wariancja = wariancja danych / n. */
function meanEstimator(values: Float64Array): { estimate: number; variance: number } {
  const n = values.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (values[i] - mean) ** 2;
  return { estimate: mean, variance: ss / (n - 1) / n };
}

export type Estimator = (values: Float64Array) => { estimate: number; variance: number };

/**
 * Wielokrotne uzupełnianie (multiple imputation): m wersji danych, w każdej braki wypełnione INACZEJ.
 * W każdej wersji (słownie):
 *   1. losujemy rozrzut szumu: σ² = suma kwadratów reszt / liczba z rozkładu chi-kwadrat(n − k)
 *      (niepewność, jak duży jest szum),
 *   2. losujemy współczynniki z rozkładu normalnego wokół oszacowanych, o kowariancji σ² × (X'X)⁻¹
 *      (niepewność, gdzie leży linia),
 *   3. wstawiamy przewidywanie z wylosowanej linii + losową resztę o odchyleniu σ.
 * Potem w każdej wersji liczymy wynik (domyślnie średnią i jej wariancję = s²/n) i łączymy regułami Rubina.
 * Rozrzut między wersjami to właśnie „cena" braków, której jedno uzupełnienie nie pokazuje.
 * opts.dfComplete domyślnie n − 1 (dla średniej); podaj inny przy własnym estymatorze.
 */
export function multipleImputation(target: Numbers, predictors: readonly Numbers[], m: number, rng: Rng, options: { estimator?: Estimator; level?: number; dfComplete?: number } = {}): { datasets: Float64Array[]; imputed: Uint8Array; estimates: Float64Array; variances: Float64Array; pooled: RubinPooled; coefficients: Float64Array; residualSd: number } {
  if (!(Number.isInteger(m) && m >= 2)) throw new Error(`multipleImputation: liczba wersji m musi być całkowita ≥ 2, dostałem ${m}`);
  const setup = setupRegression(target, predictors, 'multipleImputation');
  const estimator = options.estimator ?? meanEstimator;
  const L = cholesky(setup.unscaledCovariance);
  const k = setup.coefficients.length;
  const rss = setup.residualSd * setup.residualSd * setup.dfResidual;
  const imputed = new Uint8Array(target.length);
  for (const row of setup.fillRows) imputed[row] = 1;
  const datasets: Float64Array[] = [];
  const estimates = new Float64Array(m);
  const variances = new Float64Array(m);
  const z = new Float64Array(k);
  const drawnCoefficients = new Float64Array(k);
  for (let version = 0; version < m; version++) {
    // 1. σ² = RSS / chi-kwadrat(df); chi-kwadrat(df) = 2 × gamma(df/2)
    const chiSquared = 2 * sampleStandardGamma(rng, setup.dfResidual / 2);
    const sigma = Math.sqrt(rss / chiSquared);
    // 2. współczynniki = β̂ + σ × L × z, z ~ normalny standardowy
    for (let j = 0; j < k; j++) z[j] = rng.normal();
    for (let j = 0; j < k; j++) {
      let s = 0;
      for (let q = 0; q <= j; q++) s += L[j][q] * z[q];
      drawnCoefficients[j] = setup.coefficients[j] + sigma * s;
    }
    // 3. przewidywanie + reszta
    const values = Float64Array.from(target as ArrayLike<number>);
    for (const row of setup.fillRows) values[row] = predictRow(drawnCoefficients, predictors, row) + rng.normal(0, sigma);
    datasets.push(values);
    const result = estimator(values);
    estimates[version] = result.estimate;
    variances[version] = result.variance;
  }
  const pooled = rubinPool(estimates, variances, { level: options.level, dfComplete: options.dfComplete ?? (options.estimator ? undefined : target.length - 1) });
  return { datasets, imputed, estimates, variances, pooled, coefficients: setup.coefficients, residualSd: setup.residualSd };
}

/**
 * Szansa, że wartość jest widoczna, z regresji logistycznej maski na widocznych kolumnach (models.logisticRegression).
 * To „model obserwacji": kto częściej wysyła telemetrię.
 */
export function observationChances(observed: ArrayLike<number>, predictors: readonly Numbers[]): Float64Array {
  const y = Float64Array.from(observed as ArrayLike<number>, (v) => (v ? 1 : 0));
  return Float64Array.from(logisticRegression(predictors, y).fitted);
}

/**
 * Ważenie odwrotnością szansy obserwacji (inverse probability weighting):
 *   waga = 1 / szansa, że ta wartość jest widoczna,
 *   średnia = suma (waga × wartość) / suma wag     (po widocznych wierszach; wersja Hájka).
 * Gracz ze słabym sprzętem, który rzadko wysyła dane, „mówi" za siebie i za podobnych, których nie widać.
 * Efektywna liczebność (Kish) = (suma wag)² / suma kwadratów wag — ile „pełnowartościowych" obserwacji zostało.
 */
export function inverseProbabilityWeightedMean(values: Numbers, observed: ArrayLike<number>, chances: Numbers): { mean: number; naiveMean: number; weights: Float64Array; sumWeights: number; effectiveSize: number } {
  const n = values.length;
  if (observed.length !== n || chances.length !== n) throw new Error('inverseProbabilityWeightedMean: tablice muszą mieć tę samą długość');
  const weights = new Float64Array(n);
  let sw = 0;
  let swy = 0;
  let sw2 = 0;
  let naiveSum = 0;
  let naiveCount = 0;
  for (let i = 0; i < n; i++) {
    if (!observed[i]) continue;
    if (!(chances[i] > 0)) throw new Error(`inverseProbabilityWeightedMean: szansa obserwacji w wierszu ${i} musi być dodatnia`);
    const w = 1 / chances[i];
    weights[i] = w;
    sw += w;
    sw2 += w * w;
    swy += w * values[i];
    naiveSum += values[i];
    naiveCount++;
  }
  return { mean: swy / sw, naiveMean: naiveSum / naiveCount, weights, sumWeights: sw, effectiveSize: (sw * sw) / sw2 };
}

/**
 * Analiza wrażliwości (delta adjustment): uzupełnione wartości przesuwamy o delta
 * („co, jeśli brakujące sesje były o delta ms gorsze, niż przewiduje model"). Oryginalne zostają.
 */
export function shiftImputed(values: Numbers, imputed: ArrayLike<number>, delta: number): Float64Array {
  if (values.length !== imputed.length) throw new Error('shiftImputed: values i imputed muszą mieć tę samą długość');
  return Float64Array.from(values as ArrayLike<number>, (v, i) => (imputed[i] ? v + delta : v));
}

/**
 * Wynik wielokrotnego uzupełniania dla kolejnych delt: w każdej wersji przesuwamy wstawione wartości o delta,
 * liczymy wynik i łączymy regułami Rubina. Odczyt: przy jakiej delcie wniosek się zmienia (np. przedział przestaje
 * obejmować próg) — to „punkt przełomu", o którym trzeba umieć powiedzieć, czy jest wiarygodny.
 */
export function deltaSensitivity(datasets: readonly Float64Array[], imputed: ArrayLike<number>, deltas: Numbers, options: { estimator?: Estimator; level?: number; dfComplete?: number } = {}): { delta: number; pooled: RubinPooled }[] {
  if (datasets.length < 2) throw new Error('deltaSensitivity: potrzeba co najmniej 2 wersji danych');
  const estimator = options.estimator ?? meanEstimator;
  const dfComplete = options.dfComplete ?? (options.estimator ? undefined : datasets[0].length - 1);
  const rows: { delta: number; pooled: RubinPooled }[] = [];
  for (let d = 0; d < deltas.length; d++) {
    const estimates = new Float64Array(datasets.length);
    const variances = new Float64Array(datasets.length);
    datasets.forEach((data, i) => {
      const r = estimator(shiftImputed(data, imputed, deltas[d]));
      estimates[i] = r.estimate;
      variances[i] = r.variance;
    });
    rows.push({ delta: deltas[d], pooled: rubinPool(estimates, variances, { level: options.level, dfComplete }) });
  }
  return rows;
}
