/**
 * Zależności i modele (część 9 planu): regresja liniowa prosta i wieloraka, reszty i R², niepewność
 * współczynników i przewidywań, błędy odporne (na nierówny rozrzut, autokorelację, grupy), diagnostyka,
 * zmienne zero-jedynkowe i interakcje, regresja logistyczna i Poissona (uogólnione modele liniowe, IRLS),
 * regresja kwantylowa, model z losowym poziomem grupy, wygładzanie (LOESS, krzywe sklejane),
 * przeuczenie i walidacja krzyżowa.
 *
 * Każda funkcja ma w komentarzu „wzór słowny". Wyniki zawierają `steps` — nazwane wielkości pośrednie
 * w kolejności algorytmu (do karty „rachunek krok po kroku" w lekcji).
 * Cała losowość przez przekazany obiekt Rng (src/stats/rng.ts). Wartości wzorcowe:
 * tests/fixtures/generate_models.py → models.json (numpy/scipy; statsmodels w środowisku nie ma, więc
 * błędy odporne, GLM, LOESS itd. są przeliczane w Pythonie niezależnie ze wzorów albo przez scipy.optimize).
 *
 * SPIS FUNKCJI
 *
 * Wspólne:
 *   CalcStep, calcStep(key, label, value, formula)   jeden nazwany krok rachunku (ten sam kształt co TestStep w htest-core)
 *
 * Algebra (czytelne cegiełki, używane przez resztę):
 *   qrDecomposition(X)              rozkład X = Q·R metodą Grama–Schmidta (zmodyfikowaną); wykrywa współliniowość
 *   solveUpperTriangular(R, b)      rozwiązanie R·x = b „od dołu"
 *   invertUpperTriangular(R)        odwrotność macierzy trójkątnej górnej
 *   solveLinearSystem(A, b)         układ A·x = b eliminacją Gaussa z wyborem wiersza (np. równania normalne)
 *   normalEquations(X, y)           X'X i X'y — „równania normalne" do pokazania w lekcji (9.1, 9.4)
 *   leastSquaresCore(X, y, w?)      najmniejsze kwadraty (opcjonalnie ważone) przez QR: współczynniki, reszty, (X'WX)⁻¹
 *
 * Regresja prosta (9.1–9.3):
 *   sumSquaredErrors(x, y, intercept, slope)   suma kwadratów błędów dla dowolnej linii (suwaki 9.1)
 *   errorBowl(x, y, intercepts, slopes)        siatka sum kwadratów błędów — „miska błędu" [3D]
 *   simpleRegression(x, y, level?)             prosta MNK: nachylenie, przesunięcie, R², błędy, przedziały, kroki
 *   bootstrapRegressionLines(x, y, rng, opts)  wiązka linii z bootstrapu par + przedział nachylenia
 *
 * Regresja wieloraka (9.4–9.6):
 *   linearRegression(columns, y, options)      MNK z wieloma zmiennymi: tabela współczynników, R², F, AIC, dźwignie…
 *   predictLinear(fit, newColumns, level?)     przewidywanie: przedział dla średniej (linii) i dla nowej obserwacji
 *   coefficientTable(fit, covariance, df, lvl) tabela współczynników z dowolną macierzą kowariancji (np. odporną)
 *   robustCovariance(fit, type)                błędy odporne na nierówny rozrzut: 'HC0' | 'HC1' | 'HC3'
 *   clusterCovariance(fit, groups)             błędy grupowe (po sesjach / użytkownikach), poprawka CR1
 *   neweyWestCovariance(fit, maxLag)           błędy odporne na autokorelację i nierówny rozrzut (HAC, Bartlett)
 *   addedVariable(columns, y, j)               „wpływ jednej zmiennej przy ustalonych pozostałych" (Frisch–Waugh)
 *   dummyCode(categories, reference?)          zmienne zero-jedynkowe z kategorii (bez kategorii odniesienia)
 *   interactionColumn(a, b)                    kolumna interakcji = a × b
 *   polynomialColumns(x, degree)               kolumny x, x², …, x^stopień (wyśrodkowane opcjonalnie)
 *   groupLines(x, y, groups)                   osobna prosta dla każdej grupy (nierównoległość linii, 9.6)
 *
 * Diagnostyka (9.2, 9.5):
 *   regressionDiagnostics(fit)                 dźwignie, reszty standaryzowane i studentyzowane, odległość Cooka
 *   varianceInflation(columns)                 VIF — współliniowość: 1 / (1 − R² zmiennej z pozostałych)
 *   breuschPagan(fit)                          test nierównego rozrzutu (wersja Koenkera, odporna)
 *   durbinWatson(residuals)                    statystyka Durbina–Watsona (autokorelacja reszt)
 *   leaveOneOut(columns, y, j?)                współczynnik po usunięciu każdego punktu z osobna (punkty wpływowe)
 *   anscombeQuartet()                          kwartet Anscombe'a: cztery zbiory o tych samych statystykach
 *
 * Uogólnione modele liniowe (9.8, 9.9):
 *   logistic(z), logit(p)                      krzywa S i jej odwrotność
 *   glm(columns, y, options)                   IRLS dla rodzin 'gaussian' | 'binomial' | 'poisson' (z ekspozycją)
 *   logisticRegression(columns, y, options)    regresja logistyczna + ilorazy szans z przedziałami
 *   poissonRegression(columns, counts, opts)   regresja Poissona z czasem ekspozycji + ilorazy tempa
 *   predictGlm(fit, newColumns, level?)        przewidywana szansa / tempo z przedziałem (przez skalę liniową)
 *
 * Regresja kwantylowa (9.10):
 *   quantileLoss(residuals, tau)               strata „sprawdzianowa" (pinball): kara za błąd nad i pod kwantylem
 *   quantileRegression(columns, y, tau, opts)  model dla kwantyla rzędu tau (np. p95) — IRLS + dokładne domknięcie
 *
 * Modele wielopoziomowe (9.11):
 *   randomInterceptModel(values, groups, lvl?) model z losowym poziomem grupy: rozrzut między / wewnątrz,
 *                                              ICC, efekt schematu, ściąganie średnich grup, przedział naiwny i grupowy
 *
 * Wygładzanie (9.12):
 *   loess(x, y, options)                       lokalna regresja z wagami trójkubicznymi (jak lowess, bez iteracji odpornych)
 *   splineBasis(x, knots)                      baza krzywej sklejanej sześciennej (obcięte potęgi)
 *   splineRegression(x, y, knots, newX?)       krzywa sklejana dopasowana MNK
 *
 * Przeuczenie i walidacja (9.13):
 *   kFoldIndices(n, folds, rng)                losowy podział na k części (numer części dla każdego punktu)
 *   polynomialFit(x, y, degree)                wielomian MNK (współczynniki + funkcja przewidująca)
 *   crossValidatePolynomial(x, y, degrees, folds, rng)   błąd uczący i walidacyjny dla każdego stopnia
 *
 * KONWENCJE i odstępstwa (porównanie ze statsmodels opisane przy funkcjach):
 *   • Kolumny zmiennych podajemy BEZ kolumny jedynek; `intercept: true` (domyślnie) dokłada ją na początku.
 *   • R² bez przesunięcia (intercept: false) liczony od zera (niecentrowany), jak w statsmodels.
 *   • AIC/BIC regresji liniowej liczą k = liczba współczynników (bez σ), jak statsmodels OLS.
 *   • Błędy odporne HC/HAC: przedziały z rozkładu t o n − k stopniach; grupowe: t o G − 1 stopniach
 *     (konwencja Staty; statsmodels domyślnie używa rozkładu normalnego).
 *   • GLM: przedziały Walda (na skali liniowej, potem exp dla ilorazów) — jak statsmodels conf_int().
 *   • Zbyt mało danych albo współliniowość → wyjątek z opisem po polsku (nie NaN), bo zwykle to błąd w lekcji.
 */

import type { Rng } from './rng';
import { mean, variance, type Category, type Numbers } from './describe';
import { chi2Sf, fSf, normalQuantile, normalSf, tQuantile, tSf } from './dist';
import { bootstrapInterval } from './estimate';

// ═════════════════════════════ wspólne ═════════════════════════════

/** Jeden krok rachunku: nazwana wielkość pośrednia (np. „suma kwadratów reszt = 12,4"). */
export interface CalcStep {
  /** Klucz maszynowy (angielski), np. 'slope'. */
  key: string;
  /** Nazwa po polsku do pokazania w lekcji. */
  label: string;
  value: number | readonly number[];
  /** Wzór słowny, z którego ta wielkość powstaje. */
  formula?: string;
}

export function calcStep(key: string, label: string, value: number | readonly number[], formula?: string): CalcStep {
  return formula === undefined ? { key, label, value } : { key, label, value, formula };
}

/** Macierz jako lista wierszy. */
export type Matrix = number[][];

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom ufności musi być z zakresu (0, 1), dostałem ${level}`);
}

function checkSameLength(a: Numbers, b: Numbers, where: string): void {
  if (a.length !== b.length) throw new Error(`${where}: dane mają różne długości (${a.length} i ${b.length})`);
}

/** Wiersze macierzy planu z kolumn zmiennych (+ opcjonalna kolumna jedynek na początku). */
function rowsFromColumns(columns: readonly Numbers[], n: number, intercept: boolean): Matrix {
  const rows: Matrix = [];
  for (let i = 0; i < n; i++) {
    const row: number[] = intercept ? [1] : [];
    for (const col of columns) row.push(col[i]);
    rows.push(row);
  }
  return rows;
}

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** x' · M · x dla wektora x i macierzy kwadratowej M. */
function quadraticForm(x: ArrayLike<number>, M: Matrix): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) for (let j = 0; j < x.length; j++) s += x[i] * M[i][j] * x[j];
  return s;
}

/** A · M · A' dla macierzy „kanapki" (A i M kwadratowe p × p). */
function sandwich(bread: Matrix, meat: Matrix): Matrix {
  const p = bread.length;
  const left: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) left[i][j] += bread[i][k] * meat[k][j];
  const out: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) out[i][j] += left[i][k] * bread[j][k];
  return out;
}

// ═════════════════════════════ algebra ═════════════════════════════

export interface QR {
  /** Q jako lista KOLUMN (każda długości n, wzajemnie prostopadłe, długości 1). */
  qColumns: Float64Array[];
  /** R: macierz p × p trójkątna górna. */
  R: Matrix;
}

/**
 * Rozkład QR (QR decomposition) metodą Grama–Schmidta (wersja zmodyfikowana, stabilniejsza).
 * Słownie: bierzemy kolejne kolumny X i od każdej odejmujemy jej „cień" na kolumny już przerobione;
 *   to, co zostało, skalujemy do długości 1 → kolejna kolumna Q; długości cieni i reszty zapisujemy w R.
 * Wtedy X = Q·R, a najmniejsze kwadraty sprowadzają się do R·b = Q'·y (bez mnożenia X'X, więc bez utraty cyfr).
 * Jeśli kolumna prawie cała jest cieniem poprzednich (reszta < 1e-10 × długość), to zmienne są współliniowe
 * (np. pułapka zmiennych zero-jedynkowych) → wyjątek.
 */
export function qrDecomposition(X: ArrayLike<ArrayLike<number>>): QR {
  const n = X.length;
  const p = n === 0 ? 0 : X[0].length;
  if (n < p) throw new Error(`qrDecomposition: mniej wierszy (${n}) niż kolumn (${p})`);
  const work: Float64Array[] = [];
  for (let j = 0; j < p; j++) {
    const col = new Float64Array(n);
    for (let i = 0; i < n; i++) col[i] = X[i][j];
    work.push(col);
  }
  const R: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  const qColumns: Float64Array[] = [];
  for (let j = 0; j < p; j++) {
    const v = work[j];
    const originalLength = Math.sqrt(dot(v, v));
    for (let k = 0; k < j; k++) {
      const shadow = dot(qColumns[k], v); // długość cienia na k-tą kolumnę Q
      R[k][j] = shadow;
      for (let i = 0; i < n; i++) v[i] -= shadow * qColumns[k][i];
    }
    const restLength = Math.sqrt(dot(v, v));
    if (!(restLength > 1e-10 * Math.max(originalLength, 1e-300))) {
      throw new Error(`qrDecomposition: kolumna ${j + 1} jest kombinacją poprzednich (współliniowość) — usuń zbędną zmienną`);
    }
    R[j][j] = restLength;
    for (let i = 0; i < n; i++) v[i] /= restLength;
    qColumns.push(v);
  }
  return { qColumns, R };
}

/** Rozwiązanie R·x = b dla R trójkątnej górnej: od ostatniego równania do pierwszego. */
export function solveUpperTriangular(R: Matrix, b: ArrayLike<number>): Float64Array {
  const p = R.length;
  const x = new Float64Array(p);
  for (let i = p - 1; i >= 0; i--) {
    let rest = b[i];
    for (let k = i + 1; k < p; k++) rest -= R[i][k] * x[k];
    x[i] = rest / R[i][i];
  }
  return x;
}

/** Odwrotność macierzy trójkątnej górnej (kolumna po kolumnie: R·x = kolejny wektor jednostkowy). */
export function invertUpperTriangular(R: Matrix): Matrix {
  const p = R.length;
  const inv: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let j = 0; j < p; j++) {
    const unit = new Float64Array(p);
    unit[j] = 1;
    const col = solveUpperTriangular(R, unit);
    for (let i = 0; i < p; i++) inv[i][j] = col[i];
  }
  return inv;
}

/**
 * Układ równań A·x = b eliminacją Gaussa z wyborem największego elementu w kolumnie.
 * Słownie: w każdej kolumnie bierzemy wiersz z największą liczbą (najpewniejszy dzielnik), odejmujemy go od
 * wierszy niżej tak, by pod przekątną zostały zera, a potem rozwiązujemy od końca.
 * Macierz osobliwa (brak jednego rozwiązania) → wyjątek.
 */
export function solveLinearSystem(A: ArrayLike<ArrayLike<number>>, b: ArrayLike<number>): Float64Array {
  const p = A.length;
  const M: Matrix = [];
  for (let i = 0; i < p; i++) {
    const row = Array.from(A[i] as ArrayLike<number>);
    row.push(b[i]);
    M.push(row);
  }
  for (let col = 0; col < p; col++) {
    let best = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(M[r][col]) > Math.abs(M[best][col])) best = r;
    if (!(Math.abs(M[best][col]) > 1e-300)) throw new Error('solveLinearSystem: macierz osobliwa (równania sprzeczne albo zależne)');
    [M[col], M[best]] = [M[best], M[col]];
    for (let r = col + 1; r < p; r++) {
      const factor = M[r][col] / M[col][col];
      for (let c = col; c <= p; c++) M[r][c] -= factor * M[col][c];
    }
  }
  const x = new Float64Array(p);
  for (let i = p - 1; i >= 0; i--) {
    let rest = M[i][p];
    for (let k = i + 1; k < p; k++) rest -= M[i][k] * x[k];
    x[i] = rest / M[i][i];
  }
  return x;
}

/**
 * Równania normalne (normal equations): X'X · b = X'y.
 * Słownie: X'X[j][k] = suma po wierszach (kolumna j × kolumna k); X'y[j] = suma (kolumna j × y).
 * Najlepsze współczynniki to rozwiązanie tego układu (solveLinearSystem) — tu tylko liczymy obie strony,
 * żeby lekcja mogła je pokazać. Do samego dopasowania używamy QR (dokładniejsze).
 */
export function normalEquations(X: ArrayLike<ArrayLike<number>>, y: Numbers): { XtX: Matrix; Xty: Float64Array } {
  const n = X.length;
  const p = n === 0 ? 0 : X[0].length;
  const XtX: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty = new Float64Array(p);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      Xty[j] += X[i][j] * y[i];
      for (let k = 0; k < p; k++) XtX[j][k] += X[i][j] * X[i][k];
    }
  }
  return { XtX, Xty };
}

export interface LeastSquaresCore {
  coefficients: Float64Array;
  fitted: Float64Array;
  residuals: Float64Array;
  /** (X'WX)⁻¹ — po pomnożeniu przez σ² daje macierz kowariancji współczynników. */
  unscaledCovariance: Matrix;
  /** Dźwignie (leverage): przekątna macierzy „kapelusza" = suma kwadratów wiersza Q. */
  leverage: Float64Array;
}

/**
 * Najmniejsze kwadraty (least squares), opcjonalnie ważone wagami w.
 * Słownie: szukamy współczynników b, dla których suma (waga × (y − X·b)²) jest najmniejsza.
 *   1. mnożymy każdy wiersz X i y przez pierwiastek z wagi,
 *   2. rozkładamy X = Q·R, 3. rozwiązujemy R·b = Q'·y,
 *   4. (X'WX)⁻¹ = R⁻¹·(R⁻¹)'; dźwignia punktu = suma kwadratów jego wiersza w Q.
 * Reszty zwracamy na skali oryginalnej (y − X·b, bez wag).
 */
export function leastSquaresCore(X: ArrayLike<ArrayLike<number>>, y: Numbers, weights?: Numbers): LeastSquaresCore {
  const n = X.length;
  checkSameLength(X as unknown as Numbers, y, 'leastSquaresCore');
  const p = n === 0 ? 0 : X[0].length;
  const scaledX: Matrix = [];
  const scaledY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = weights ? Math.sqrt(weights[i]) : 1;
    const row: number[] = new Array(p);
    for (let j = 0; j < p; j++) row[j] = X[i][j] * s;
    scaledX.push(row);
    scaledY[i] = y[i] * s;
  }
  const { qColumns, R } = qrDecomposition(scaledX);
  const qty = new Float64Array(p);
  for (let j = 0; j < p; j++) qty[j] = dot(qColumns[j], scaledY);
  const coefficients = solveUpperTriangular(R, qty);
  const Rinv = invertUpperTriangular(R);
  const unscaledCovariance: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) for (let k = Math.max(i, j); k < p; k++) unscaledCovariance[i][j] += Rinv[i][k] * Rinv[j][k];
  const fitted = new Float64Array(n);
  const residuals = new Float64Array(n);
  const leverage = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    fitted[i] = dot(X[i], coefficients);
    residuals[i] = y[i] - fitted[i];
    let h = 0;
    for (let j = 0; j < p; j++) h += qColumns[j][i] * qColumns[j][i];
    leverage[i] = h;
  }
  return { coefficients, fitted, residuals, unscaledCovariance, leverage };
}

// ═════════════════════════════ regresja prosta ═════════════════════════════

/**
 * Suma kwadratów błędów dla dowolnej linii (suwaki w lekcji 9.1).
 * Wzór słowny: błąd punktu = y − (przesunięcie + nachylenie × x);  wynik = suma błąd².
 */
export function sumSquaredErrors(x: Numbers, y: Numbers, intercept: number, slope: number): number {
  checkSameLength(x, y, 'sumSquaredErrors');
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    const e = y[i] - (intercept + slope * x[i]);
    s += e * e;
  }
  return s;
}

/**
 * „Miska błędu" (lekcja 9.1, [3D]): suma kwadratów błędów dla każdej pary (przesunięcie, nachylenie) z siatki.
 * Wynik: wiersz = przesunięcie, kolumna = nachylenie. Dno miski = linia najmniejszych kwadratów.
 * Liczone ze stałych sum (Σy², Σx, Σxy, …), więc siatka 100 × 100 kosztuje tyle co kilka przejść po danych.
 *   SSE(a, b) = Σy² − 2a·Σy − 2b·Σxy + n·a² + 2ab·Σx + b²·Σx².
 */
export function errorBowl(x: Numbers, y: Numbers, intercepts: Numbers, slopes: Numbers): Float64Array[] {
  checkSameLength(x, y, 'errorBowl');
  const n = x.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; syy += y[i] * y[i];
  }
  return Array.from(intercepts as ArrayLike<number>, (a) => {
    const row = new Float64Array(slopes.length);
    for (let j = 0; j < slopes.length; j++) {
      const b = slopes[j];
      row[j] = syy - 2 * a * sy - 2 * b * sxy + n * a * a + 2 * a * b * sx + b * b * sxx;
    }
    return row;
  });
}

export interface SimpleRegression {
  n: number;
  intercept: number;
  slope: number;
  meanX: number;
  meanY: number;
  /** Suma kwadratów odchyleń x od średniej. */
  sxx: number;
  /** Suma iloczynów odchyleń x i y. */
  sxy: number;
  /** Korelacja Pearsona; R² = r². */
  r: number;
  rSquared: number;
  /** Suma kwadratów reszt (co zostało), wyjaśniona (co model wyjaśnił) i całkowita. */
  rss: number;
  ess: number;
  tss: number;
  /** Odchylenie reszt = pierwiastek z (suma kwadratów reszt / (n − 2)). */
  residualSd: number;
  df: number;
  seSlope: number;
  seIntercept: number;
  tSlope: number;
  /** Wartość p dla „nachylenie = 0" (dwustronnie). */
  pSlope: number;
  pIntercept: number;
  level: number;
  slopeCI: [number, number];
  interceptCI: [number, number];
  fitted: Float64Array;
  residuals: Float64Array;
  /** Przewidywanie w punkcie x0: średnia na linii, przedział dla linii i dla nowej obserwacji. */
  predict(x0: number): { mean: number; meanLower: number; meanUpper: number; predLower: number; predUpper: number };
  steps: CalcStep[];
}

/**
 * Regresja liniowa prosta (simple linear regression) metodą najmniejszych kwadratów (lekcje 9.1–9.3).
 * Wzór słowny:
 *   nachylenie = suma((x − średnia x) × (y − średnia y)) / suma((x − średnia x)²),
 *   przesunięcie = średnia y − nachylenie × średnia x,
 *   R² = 1 − suma kwadratów reszt / suma kwadratów odchyleń y od średniej,
 *   odchylenie reszt = pierwiastek z (suma kwadratów reszt / (n − 2)),
 *   błąd nachylenia = odchylenie reszt / pierwiastek z suma((x − średnia x)²),
 *   błąd przesunięcia = odchylenie reszt × pierwiastek z (1/n + średnia x² / suma((x − średnia x)²)),
 *   przedział = współczynnik ± kwantyl t(n − 2) × błąd.
 * Zgodne ze scipy.stats.linregress (nachylenie, przesunięcie, r, p, błędy).
 * Potrzeba co najmniej 3 punktów i niejednakowych x.
 */
export function simpleRegression(x: Numbers, y: Numbers, level = 0.95): SimpleRegression {
  checkSameLength(x, y, 'simpleRegression');
  checkLevel(level, 'simpleRegression');
  const n = x.length;
  if (n < 3) throw new Error(`simpleRegression: potrzeba co najmniej 3 punktów, jest ${n}`);
  const meanX = mean(x);
  const meanY = mean(y);
  let sxx = 0, sxy = 0, tss = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    tss += dy * dy;
  }
  if (!(sxx > 0)) throw new Error('simpleRegression: wszystkie x są równe — nie da się wyznaczyć nachylenia');
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const fitted = new Float64Array(n);
  const residuals = new Float64Array(n);
  let rss = 0;
  for (let i = 0; i < n; i++) {
    fitted[i] = intercept + slope * x[i];
    residuals[i] = y[i] - fitted[i];
    rss += residuals[i] * residuals[i];
  }
  const ess = tss - rss;
  const rSquared = tss > 0 ? 1 - rss / tss : NaN;
  const r = tss > 0 ? sxy / Math.sqrt(sxx * tss) : NaN;
  const df = n - 2;
  const residualSd = Math.sqrt(rss / df);
  const seSlope = residualSd / Math.sqrt(sxx);
  const seIntercept = residualSd * Math.sqrt(1 / n + (meanX * meanX) / sxx);
  const tSlope = slope / seSlope;
  const tIntercept = intercept / seIntercept;
  const pSlope = 2 * tSf(Math.abs(tSlope), df);
  const pIntercept = 2 * tSf(Math.abs(tIntercept), df);
  const tCrit = tQuantile(0.5 + level / 2, df);
  const predict = (x0: number) => {
    const m = intercept + slope * x0;
    const seMean = residualSd * Math.sqrt(1 / n + ((x0 - meanX) * (x0 - meanX)) / sxx);
    const sePred = residualSd * Math.sqrt(1 + 1 / n + ((x0 - meanX) * (x0 - meanX)) / sxx);
    return { mean: m, meanLower: m - tCrit * seMean, meanUpper: m + tCrit * seMean, predLower: m - tCrit * sePred, predUpper: m + tCrit * sePred };
  };
  const steps = [
    calcStep('meanX', 'średnia x', meanX, 'suma x / liczba punktów'),
    calcStep('meanY', 'średnia y', meanY, 'suma y / liczba punktów'),
    calcStep('sxy', 'suma iloczynów odchyleń', sxy, 'suma((x − średnia x) × (y − średnia y))'),
    calcStep('sxx', 'suma kwadratów odchyleń x', sxx, 'suma((x − średnia x)²)'),
    calcStep('slope', 'nachylenie', slope, 'suma iloczynów odchyleń / suma kwadratów odchyleń x'),
    calcStep('intercept', 'przesunięcie', intercept, 'średnia y − nachylenie × średnia x'),
    calcStep('rss', 'suma kwadratów reszt (co zostało)', rss, 'suma (y − przewidywane)²'),
    calcStep('tss', 'suma kwadratów całkowita', tss, 'suma (y − średnia y)²'),
    calcStep('rSquared', 'R² (część wyjaśniona)', rSquared, '1 − suma kwadratów reszt / suma kwadratów całkowita'),
    calcStep('residualSd', 'odchylenie reszt', residualSd, 'pierwiastek z (suma kwadratów reszt / (n − 2))'),
    calcStep('seSlope', 'błąd standardowy nachylenia', seSlope, 'odchylenie reszt / pierwiastek z sumy kwadratów odchyleń x'),
    calcStep('tSlope', 't nachylenia', tSlope, 'nachylenie / błąd nachylenia'),
    calcStep('pSlope', 'wartość p (nachylenie = 0)', pSlope, '2 × szansa, że t(n − 2) przekroczy |t|'),
  ];
  return {
    n, intercept, slope, meanX, meanY, sxx, sxy, r, rSquared, rss, ess, tss, residualSd, df, seSlope, seIntercept, tSlope, pSlope, pIntercept, level,
    slopeCI: [slope - tCrit * seSlope, slope + tCrit * seSlope],
    interceptCI: [intercept - tCrit * seIntercept, intercept + tCrit * seIntercept],
    fitted, residuals, predict, steps,
  };
}

export interface BootstrapLines {
  intercepts: Float64Array;
  slopes: Float64Array;
  slope: number;
  slopeCI: [number, number];
  level: number;
}

/**
 * Wiązka linii z bootstrapu (lekcja 9.3): losujemy ze zwracaniem PARY (x, y), dopasowujemy prostą, powtarzamy.
 * Rozrzut wiązki pokazuje niepewność linii; przedział percentylowy nachylenia = środkowe `level` nachyleń.
 * Próby, w których wszystkie x wypadły równe, pomijamy i losujemy ponownie.
 * Wydajność: jedno powtórzenie to dwa przejścia po n punktach (bez tworzenia obiektów).
 */
export function bootstrapRegressionLines(x: Numbers, y: Numbers, rng: Rng, options: { resamples?: number; level?: number } = {}): BootstrapLines {
  checkSameLength(x, y, 'bootstrapRegressionLines');
  const n = x.length;
  if (n < 3) throw new Error('bootstrapRegressionLines: potrzeba co najmniej 3 punktów');
  const resamples = options.resamples ?? 2000;
  const level = options.level ?? 0.95;
  checkLevel(level, 'bootstrapRegressionLines');
  const intercepts = new Float64Array(resamples);
  const slopes = new Float64Array(resamples);
  const idx = new Int32Array(n);
  for (let r = 0; r < resamples; r++) {
    for (;;) {
      let sx = 0, sy = 0;
      for (let i = 0; i < n; i++) {
        idx[i] = rng.int(0, n - 1);
        sx += x[idx[i]];
        sy += y[idx[i]];
      }
      const mx = sx / n;
      const my = sy / n;
      let sxx = 0, sxy = 0;
      for (let i = 0; i < n; i++) {
        const dx = x[idx[i]] - mx;
        sxx += dx * dx;
        sxy += dx * (y[idx[i]] - my);
      }
      if (sxx > 0) {
        slopes[r] = sxy / sxx;
        intercepts[r] = my - slopes[r] * mx;
        break;
      }
    }
  }
  const full = simpleRegression(x, y);
  const ci = bootstrapInterval(slopes, full.slope, level, 'percentile');
  return { intercepts, slopes, slope: full.slope, slopeCI: [ci.lower, ci.upper], level };
}

// ═════════════════════════════ regresja wieloraka ═════════════════════════════

export interface CoefficientRow {
  name: string;
  estimate: number;
  standardError: number;
  /** t (albo z dla GLM) = współczynnik / błąd. */
  statistic: number;
  pValue: number;
  lower: number;
  upper: number;
}

export interface LinearRegressionOptions {
  /** Dokładać kolumnę jedynek (przesunięcie)? Domyślnie tak. */
  intercept?: boolean;
  /** Nazwy zmiennych (bez przesunięcia); domyślnie x1, x2, … */
  names?: readonly string[];
  /** Poziom ufności przedziałów, domyślnie 0,95. */
  level?: number;
  /** Wagi obserwacji (ważone najmniejsze kwadraty); domyślnie wszystkie 1. */
  weights?: Numbers;
}

export interface LinearRegressionFit {
  n: number;
  /** Liczba współczynników (z przesunięciem). */
  k: number;
  intercept: boolean;
  names: string[];
  /** Macierz planu (wiersze z kolumną jedynek, jeśli jest). */
  X: Matrix;
  y: Float64Array;
  weights?: Float64Array;
  coefficients: Float64Array;
  /** Macierz kowariancji współczynników = σ² × (X'X)⁻¹. */
  covariance: Matrix;
  /** (X'X)⁻¹ — do błędów odpornych. */
  unscaledCovariance: Matrix;
  table: CoefficientRow[];
  fitted: Float64Array;
  residuals: Float64Array;
  leverage: Float64Array;
  rss: number;
  tss: number;
  rSquared: number;
  adjustedRSquared: number;
  /** Oszacowanie odchylenia szumu: pierwiastek z (suma kwadratów reszt / (n − k)). */
  sigma: number;
  dfResidual: number;
  fStatistic: number;
  fPValue: number;
  logLikelihood: number;
  aic: number;
  bic: number;
  level: number;
  steps: CalcStep[];
}

/**
 * Tabela współczynników z dowolnej macierzy kowariancji: błąd = pierwiastek z przekątnej,
 * t = współczynnik / błąd, p = 2 × ogon t(df), przedział = współczynnik ± kwantyl t × błąd.
 * df = Infinity → rozkład normalny.
 */
export function coefficientTable(names: readonly string[], coefficients: Numbers, covariance: Matrix, df: number, level = 0.95): CoefficientRow[] {
  checkLevel(level, 'coefficientTable');
  const crit = Number.isFinite(df) ? tQuantile(0.5 + level / 2, df) : normalQuantile(0.5 + level / 2);
  return Array.from({ length: coefficients.length }, (_, j) => {
    const estimate = coefficients[j];
    const standardError = Math.sqrt(covariance[j][j]);
    const statistic = estimate / standardError;
    const pValue = Number.isFinite(df) ? 2 * tSf(Math.abs(statistic), df) : 2 * normalSf(Math.abs(statistic));
    return { name: names[j], estimate, standardError, statistic, pValue, lower: estimate - crit * standardError, upper: estimate + crit * standardError };
  });
}

/**
 * Regresja liniowa wieloraka (multiple linear regression), lekcje 9.4–9.6.
 * Wzór słowny:
 *   przewidywane = przesunięcie + współczynnik₁ × zmienna₁ + współczynnik₂ × zmienna₂ + …,
 *   współczynniki wybieramy tak, by suma kwadratów reszt była najmniejsza (QR, patrz leastSquaresCore),
 *   współczynnik zmiennej = o ile zmienia się średnie y, gdy ta zmienna rośnie o 1, a POZOSTAŁE stoją w miejscu,
 *   σ² = suma kwadratów reszt / (n − liczba współczynników),  kowariancja = σ² × (X'X)⁻¹,
 *   R² = 1 − suma kwadratów reszt / suma kwadratów odchyleń y od średniej,
 *   R² skorygowany = 1 − (1 − R²) × (n − 1) / (n − k),
 *   F = (wyjaśnione / (k − 1)) / (suma kwadratów reszt / (n − k)) — „czy model w ogóle coś wyjaśnia".
 * Zgodne ze statsmodels OLS / WLS (params, bse, tvalues, pvalues, conf_int, rsquared, fvalue, llf, aic, bic).
 * Przy wagach R², F i log-wiarygodność liczone jak w statsmodels WLS (ważone sumy kwadratów).
 */
export function linearRegression(columns: readonly Numbers[], y: Numbers, options: LinearRegressionOptions = {}): LinearRegressionFit {
  const intercept = options.intercept ?? true;
  const level = options.level ?? 0.95;
  checkLevel(level, 'linearRegression');
  const n = y.length;
  for (const col of columns) checkSameLength(col, y, 'linearRegression');
  const X = rowsFromColumns(columns, n, intercept);
  const k = columns.length + (intercept ? 1 : 0);
  if (n <= k) throw new Error(`linearRegression: za mało punktów (${n}) na ${k} współczynników`);
  const names = [...(intercept ? ['przesunięcie'] : []), ...columns.map((_, j) => options.names?.[j] ?? `x${j + 1}`)];
  const weights = options.weights ? Float64Array.from(options.weights as ArrayLike<number>) : undefined;
  const core = leastSquaresCore(X, y, weights);
  const w = (i: number) => (weights ? weights[i] : 1);
  let rss = 0;
  let sumW = 0;
  let weightedMeanY = 0;
  for (let i = 0; i < n; i++) {
    rss += w(i) * core.residuals[i] * core.residuals[i];
    sumW += w(i);
    weightedMeanY += w(i) * y[i];
  }
  weightedMeanY /= sumW;
  let tss = 0;
  for (let i = 0; i < n; i++) tss += intercept ? w(i) * (y[i] - weightedMeanY) ** 2 : w(i) * y[i] * y[i];
  const dfResidual = n - k;
  const sigma2 = rss / dfResidual;
  const covariance = core.unscaledCovariance.map((row) => row.map((v) => v * sigma2));
  const table = coefficientTable(names, core.coefficients, covariance, dfResidual, level);
  const rSquared = 1 - rss / tss;
  const dfModel = k - (intercept ? 1 : 0);
  const adjustedRSquared = 1 - ((1 - rSquared) * (n - (intercept ? 1 : 0))) / dfResidual;
  const fStatistic = dfModel > 0 ? ((tss - rss) / dfModel) / sigma2 : NaN;
  const fPValue = dfModel > 0 ? fSf(fStatistic, dfModel, dfResidual) : NaN;
  let sumLogW = 0;
  if (weights) for (let i = 0; i < n; i++) sumLogW += Math.log(weights[i]);
  const logLikelihood = -0.5 * n * (Math.log(2 * Math.PI) + Math.log(rss / n) + 1) + 0.5 * sumLogW;
  const aic = -2 * logLikelihood + 2 * k;
  const bic = -2 * logLikelihood + Math.log(n) * k;
  const steps = [
    calcStep('coefficients', 'współczynniki', Array.from(core.coefficients), 'te, przy których suma kwadratów reszt jest najmniejsza'),
    calcStep('rss', 'suma kwadratów reszt', rss, 'suma (y − przewidywane)²'),
    calcStep('tss', 'suma kwadratów całkowita', tss, intercept ? 'suma (y − średnia y)²' : 'suma y² (bez przesunięcia)'),
    calcStep('rSquared', 'R²', rSquared, '1 − suma kwadratów reszt / suma kwadratów całkowita'),
    calcStep('sigma', 'odchylenie reszt', Math.sqrt(sigma2), 'pierwiastek z (suma kwadratów reszt / (n − liczba współczynników))'),
    calcStep('standardErrors', 'błędy standardowe', table.map((r) => r.standardError), 'odchylenie reszt × pierwiastek z przekątnej (X\'X)⁻¹'),
    calcStep('fStatistic', 'F (czy model coś wyjaśnia)', fStatistic, '(wyjaśnione / (k − 1)) / (reszty / (n − k))'),
  ];
  return {
    n, k, intercept, names, X, y: Float64Array.from(y as ArrayLike<number>), weights, coefficients: core.coefficients, covariance,
    unscaledCovariance: core.unscaledCovariance, table, fitted: core.fitted, residuals: core.residuals, leverage: core.leverage,
    rss, tss, rSquared, adjustedRSquared, sigma: Math.sqrt(sigma2), dfResidual, fStatistic, fPValue, logLikelihood, aic, bic, level, steps,
  };
}

export interface LinearPrediction {
  /** Przewidywana średnia y (punkt na linii / płaszczyźnie). */
  mean: Float64Array;
  /** Przedział dla linii (gdzie leży prawdziwa średnia y przy tych x). */
  meanLower: Float64Array;
  meanUpper: Float64Array;
  /** Przedział dla nowej obserwacji (gdzie wypadnie pojedynczy nowy pomiar) — zawsze szerszy. */
  predLower: Float64Array;
  predUpper: Float64Array;
  level: number;
}

/**
 * Przewidywanie z regresji liniowej (lekcja 9.3) dla nowych wartości zmiennych (kolumny jak przy dopasowaniu).
 * Wzór słowny (x0 = wiersz nowych wartości z jedynką na początku):
 *   średnia = x0 · współczynniki,
 *   błąd linii = σ × pierwiastek z (x0' (X'X)⁻¹ x0),
 *   błąd nowej obserwacji = σ × pierwiastek z (1 + x0' (X'X)⁻¹ x0)   — dochodzi szum pojedynczego pomiaru,
 *   przedział = średnia ± kwantyl t(n − k) × błąd.
 * Zgodne ze statsmodels get_prediction().summary_frame() (mean_ci, obs_ci). Dla dopasowania z wagami
 * przedział nowej obserwacji zakłada wagę 1.
 */
export function predictLinear(fit: LinearRegressionFit, newColumns: readonly Numbers[], level = fit.level): LinearPrediction {
  checkLevel(level, 'predictLinear');
  const m = newColumns.length === 0 ? 0 : newColumns[0].length;
  const rows = rowsFromColumns(newColumns, m, fit.intercept);
  const crit = tQuantile(0.5 + level / 2, fit.dfResidual);
  const out: LinearPrediction = {
    mean: new Float64Array(m), meanLower: new Float64Array(m), meanUpper: new Float64Array(m),
    predLower: new Float64Array(m), predUpper: new Float64Array(m), level,
  };
  for (let i = 0; i < m; i++) {
    const mu = dot(rows[i], fit.coefficients);
    const q = quadraticForm(rows[i], fit.unscaledCovariance);
    const seMean = fit.sigma * Math.sqrt(q);
    const sePred = fit.sigma * Math.sqrt(1 + q);
    out.mean[i] = mu;
    out.meanLower[i] = mu - crit * seMean;
    out.meanUpper[i] = mu + crit * seMean;
    out.predLower[i] = mu - crit * sePred;
    out.predUpper[i] = mu + crit * sePred;
  }
  return out;
}

export type RobustType = 'HC0' | 'HC1' | 'HC3';

/**
 * Błędy odporne na nierówny rozrzut (heteroskedasticity-consistent, „kanapka"), lekcja 9.5.
 * Wzór słowny: kowariancja = (X'X)⁻¹ × [suma po punktach (reszta² × x_i x_i')] × (X'X)⁻¹,
 *   HC0 — jak wyżej; HC1 — razy n / (n − k); HC3 — reszta² zastąpiona (reszta / (1 − dźwignia))².
 * Zgodne ze statsmodels cov_type='HC0' | 'HC1' | 'HC3'. Tabelę dostaniesz z coefficientTable(…, fit.dfResidual).
 * Dla dopasowania z wagami nie obsługiwane (wyjątek).
 */
export function robustCovariance(fit: LinearRegressionFit, type: RobustType = 'HC1'): Matrix {
  if (fit.weights) throw new Error('robustCovariance: dla regresji ważonej nieobsługiwane');
  const { X, residuals, leverage, n, k } = fit;
  const meat: Matrix = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    let e2 = residuals[i] * residuals[i];
    if (type === 'HC3') e2 /= (1 - leverage[i]) ** 2;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += e2 * X[i][a] * X[i][b];
  }
  const cov = sandwich(fit.unscaledCovariance, meat);
  const factor = type === 'HC1' ? n / (n - k) : 1;
  return cov.map((row) => row.map((v) => v * factor));
}

/**
 * Błędy grupowe (cluster-robust, CR1), lekcja 9.11: punkty z jednej sesji / jednego użytkownika nie są niezależne.
 * Wzór słowny: dla każdej grupy g policz wektor s_g = suma po jej punktach (x_i × reszta_i);
 *   kowariancja = (X'X)⁻¹ × [suma po grupach s_g s_g'] × (X'X)⁻¹ × G/(G − 1) × (n − 1)/(n − k).
 * Zgodne ze statsmodels cov_type='cluster' (use_correction=True). Do przedziałów używaj df = G − 1
 * (zwracane jako `df`) — konwencja Staty; statsmodels domyślnie bierze rozkład normalny.
 */
export function clusterCovariance(fit: LinearRegressionFit, groups: ArrayLike<Category>): { covariance: Matrix; groups: number; df: number } {
  if (groups.length !== fit.n) throw new Error('clusterCovariance: liczba etykiet grup różna od liczby punktów');
  const { X, residuals, n, k } = fit;
  const scores = new Map<Category, number[]>();
  for (let i = 0; i < n; i++) {
    let s = scores.get(groups[i]);
    if (!s) {
      s = new Array(k).fill(0);
      scores.set(groups[i], s);
    }
    for (let a = 0; a < k; a++) s[a] += X[i][a] * residuals[i];
  }
  const G = scores.size;
  if (G < 2) throw new Error('clusterCovariance: potrzeba co najmniej 2 grup');
  const meat: Matrix = Array.from({ length: k }, () => new Array(k).fill(0));
  for (const s of scores.values()) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += s[a] * s[b];
  const factor = (G / (G - 1)) * ((n - 1) / (n - k));
  const covariance = sandwich(fit.unscaledCovariance, meat).map((row) => row.map((v) => v * factor));
  return { covariance, groups: G, df: G - 1 };
}

/**
 * Błędy Neweya–Westa (HAC: odporne na autokorelację i nierówny rozrzut), lekcje 10 i 11.7.
 * Wzór słowny: s_t = x_t × reszta_t;  środek kanapki = suma s_t s_t'
 *   + suma po przesunięciach l = 1…L: waga_l × suma_t (s_t s_{t−l}' + s_{t−l} s_t'),   waga_l = 1 − l / (L + 1),
 *   kowariancja = (X'X)⁻¹ × środek × (X'X)⁻¹ × n / (n − k)   (poprawka małej próby, jak statsmodels use_correction=True).
 * Zgodne ze statsmodels cov_type='HAC', cov_kwds={'maxlags': L}. Punkty muszą być w kolejności czasu.
 */
export function neweyWestCovariance(fit: LinearRegressionFit, maxLag: number, smallSampleCorrection = true): Matrix {
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new Error('neweyWestCovariance: liczba przesunięć musi być całkowita ≥ 0');
  const { X, residuals, n, k } = fit;
  const s: Float64Array[] = [];
  for (let t = 0; t < n; t++) {
    const row = new Float64Array(k);
    for (let a = 0; a < k; a++) row[a] = X[t][a] * residuals[t];
    s.push(row);
  }
  const meat: Matrix = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let t = 0; t < n; t++) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += s[t][a] * s[t][b];
  for (let l = 1; l <= maxLag; l++) {
    const weight = 1 - l / (maxLag + 1);
    for (let t = l; t < n; t++) {
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += weight * (s[t][a] * s[t - l][b] + s[t - l][a] * s[t][b]);
    }
  }
  const factor = smallSampleCorrection ? n / (n - k) : 1;
  return sandwich(fit.unscaledCovariance, meat).map((row) => row.map((v) => v * factor));
}

/**
 * Wykres „zmiennej dodanej" (added-variable, twierdzenie Frischa–Waugha), lekcja 9.4:
 * „wpływ zmiennej j przy ustalonych pozostałych" jako zwykła prosta.
 * Wzór słowny: 1. reszty y po regresji na pozostałe zmienne (y „oczyszczone"),
 *   2. reszty zmiennej j po regresji na pozostałe (zmienna j „oczyszczona"),
 *   3. nachylenie prostej przez punkty (oczyszczona zmienna j, oczyszczone y) = współczynnik j z pełnej regresji.
 */
export function addedVariable(columns: readonly Numbers[], y: Numbers, j: number): { xResidual: Float64Array; yResidual: Float64Array; slope: number } {
  if (!(j >= 0 && j < columns.length)) throw new Error('addedVariable: zły numer zmiennej');
  const others = columns.filter((_, i) => i !== j);
  const n = y.length;
  const Xo = rowsFromColumns(others, n, true);
  const yResidual = leastSquaresCore(Xo, y).residuals;
  const xResidual = leastSquaresCore(Xo, columns[j]).residuals;
  return { xResidual, yResidual, slope: dot(xResidual, yResidual) / dot(xResidual, xResidual) };
}

/**
 * Zmienne zero-jedynkowe (dummy / one-hot) z kategorii, lekcja 9.6.
 * Dla każdej kategorii poza ODNIESIENIEM kolumna: 1, gdy punkt jest w tej kategorii, inaczej 0.
 * Kategorię odniesienia pomijamy, bo razem z przesunięciem dałaby współliniowość („pułapka zmiennych zero-jedynkowych");
 * współczynnik kolumny = różnica średnich względem kategorii odniesienia (przy ustalonych innych zmiennych).
 * Kolejność kategorii: rosnąco (jak pandas get_dummies, drop_first); odniesienie domyślnie pierwsza.
 */
export function dummyCode(categories: ArrayLike<Category>, reference?: Category): { columns: Float64Array[]; names: string[]; levels: Category[]; reference: Category } {
  const levels = [...new Set(Array.from(categories))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (levels.length < 2) throw new Error('dummyCode: potrzeba co najmniej 2 różnych kategorii');
  const ref = reference ?? levels[0];
  if (!levels.includes(ref)) throw new Error(`dummyCode: brak kategorii odniesienia ${String(ref)}`);
  const kept = levels.filter((l) => l !== ref);
  const columns = kept.map((level) => Float64Array.from(categories as ArrayLike<Category>, (c) => (c === level ? 1 : 0)));
  return { columns, names: kept.map(String), levels, reference: ref };
}

/** Kolumna interakcji (interaction): iloczyn dwóch zmiennych; jej współczynnik = o ile zmienia się nachylenie a, gdy b rośnie o 1. */
export function interactionColumn(a: Numbers, b: Numbers): Float64Array {
  checkSameLength(a, b, 'interactionColumn');
  return Float64Array.from({ length: a.length }, (_, i) => a[i] * b[i]);
}

/**
 * Kolumny wielomianu: x, x², …, x^stopień (lekcja 9.13). `center` (domyślnie 0) odejmujemy przed potęgowaniem —
 * przy wysokich stopniach wyśrodkowanie i przeskalowanie (`scale`) chroni przed utratą cyfr.
 */
export function polynomialColumns(x: Numbers, degree: number, center = 0, scale = 1): Float64Array[] {
  if (!Number.isInteger(degree) || degree < 1) throw new Error('polynomialColumns: stopień musi być całkowity ≥ 1');
  return Array.from({ length: degree }, (_, d) => Float64Array.from(x as ArrayLike<number>, (v) => ((v - center) / scale) ** (d + 1)));
}

/**
 * Osobna prosta w każdej grupie (lekcja 9.6): jeśli nachylenia wyraźnie się różnią, potrzebna jest interakcja.
 * Grupy z mniej niż 3 punktami albo jednakowymi x pomijamy (brak w wyniku).
 */
export function groupLines(x: Numbers, y: Numbers, groups: ArrayLike<Category>): { group: Category; n: number; intercept: number; slope: number; seSlope: number }[] {
  checkSameLength(x, y, 'groupLines');
  const byGroup = new Map<Category, number[]>();
  for (let i = 0; i < x.length; i++) {
    const list = byGroup.get(groups[i]);
    if (list) list.push(i);
    else byGroup.set(groups[i], [i]);
  }
  const out: { group: Category; n: number; intercept: number; slope: number; seSlope: number }[] = [];
  for (const [group, idx] of [...byGroup.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const gx = idx.map((i) => x[i]);
    if (idx.length < 3 || variance(gx) === 0) continue;
    const fit = simpleRegression(gx, idx.map((i) => y[i]));
    out.push({ group, n: idx.length, intercept: fit.intercept, slope: fit.slope, seSlope: fit.seSlope });
  }
  return out;
}

// ═════════════════════════════ diagnostyka ═════════════════════════════

export interface RegressionDiagnostics {
  leverage: Float64Array;
  /** Reszta standaryzowana (wewnętrznie studentyzowana) = reszta / (σ × pierwiastek z (1 − dźwignia)). */
  standardizedResiduals: Float64Array;
  /** Reszta studentyzowana zewnętrznie: jak wyżej, ale σ liczone BEZ tego punktu. */
  studentizedResiduals: Float64Array;
  /** Odległość Cooka: jak bardzo przesuwają się wszystkie przewidywania po usunięciu punktu. */
  cooksDistance: Float64Array;
  /** Numery punktów z odległością Cooka > 4 / n (zwyczajowy próg „przyjrzyj się"). */
  influential: number[];
}

/**
 * Diagnostyka punktów (lekcja 9.5).
 * Wzory słowne:
 *   dźwignia = jak daleko x punktu leży od środka chmury x (0…1; średnio k / n),
 *   reszta standaryzowana r = reszta / (σ × pierwiastek z (1 − dźwignia)),
 *   reszta studentyzowana t = r × pierwiastek z ((n − k − 1) / (n − k − r²)),
 *   odległość Cooka = r² / k × dźwignia / (1 − dźwignia).
 * Zgodne ze statsmodels OLSInfluence (resid_studentized_internal / _external, cooks_distance).
 */
export function regressionDiagnostics(fit: LinearRegressionFit): RegressionDiagnostics {
  const { n, k, leverage, residuals, sigma } = fit;
  const standardizedResiduals = new Float64Array(n);
  const studentizedResiduals = new Float64Array(n);
  const cooksDistance = new Float64Array(n);
  const influential: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = leverage[i];
    const r = residuals[i] / (sigma * Math.sqrt(1 - h));
    standardizedResiduals[i] = r;
    studentizedResiduals[i] = r * Math.sqrt((n - k - 1) / (n - k - r * r));
    cooksDistance[i] = ((r * r) / k) * (h / (1 - h));
    if (cooksDistance[i] > 4 / n) influential.push(i);
  }
  return { leverage, standardizedResiduals, studentizedResiduals, cooksDistance, influential };
}

/**
 * Współczynnik inflacji wariancji (VIF), lekcja 9.5 — współliniowość.
 * Wzór słowny: VIF zmiennej = 1 / (1 − R² regresji tej zmiennej na wszystkie pozostałe (z przesunięciem)).
 * VIF = 1: brak powiązania; > 5–10: błąd współczynnika rozdmuchany, bo inne zmienne „mówią to samo".
 * Zgodne ze statsmodels variance_inflation_factor na macierzy z kolumną jedynek.
 */
export function varianceInflation(columns: readonly Numbers[]): Float64Array {
  if (columns.length < 2) throw new Error('varianceInflation: potrzeba co najmniej 2 zmiennych');
  return Float64Array.from(columns, (col, j) => {
    const others = columns.filter((_, i) => i !== j);
    const fit = linearRegression(others, col);
    return 1 / (1 - fit.rSquared);
  });
}

/**
 * Test Breuscha–Pagana na nierówny rozrzut (wersja Koenkera, odporna na nienormalność), lekcja 9.5.
 * Wzór słowny: regresja kwadratów reszt na te same zmienne; LM = n × R² tej regresji;
 *   wartość p z rozkładu chi-kwadrat o (k − 1) stopniach. Duże LM = rozrzut zależy od zmiennych.
 * Zgodne ze statsmodels het_breuschpagan(resid, exog) (domyślnie robust=True). Wymaga przesunięcia w modelu.
 */
export function breuschPagan(fit: LinearRegressionFit): { statistic: number; df: number; pValue: number; steps: CalcStep[] } {
  if (!fit.intercept) throw new Error('breuschPagan: model musi mieć przesunięcie');
  const squared = Float64Array.from(fit.residuals, (e) => e * e);
  const columns: Float64Array[] = [];
  for (let j = 1; j < fit.k; j++) columns.push(Float64Array.from(fit.X, (row) => row[j]));
  const aux = linearRegression(columns, squared);
  const statistic = fit.n * aux.rSquared;
  const df = fit.k - 1;
  const pValue = chi2Sf(statistic, df);
  return {
    statistic, df, pValue,
    steps: [
      calcStep('auxRSquared', 'R² regresji kwadratów reszt', aux.rSquared, 'jak dobrze zmienne przewidują reszta²'),
      calcStep('statistic', 'LM', statistic, 'liczba punktów × R²'),
      calcStep('pValue', 'wartość p', pValue, 'szansa, że chi-kwadrat(k − 1) przekroczy LM'),
    ],
  };
}

/**
 * Statystyka Durbina–Watsona: suma (reszta_t − reszta_{t−1})² / suma reszta².
 * Około 2 — brak autokorelacji; bliżej 0 — sąsiednie reszty podobne (dodatnia autokorelacja); bliżej 4 — naprzemienne.
 * DW ≈ 2 × (1 − autokorelacja reszt przy przesunięciu 1). Zgodne ze statsmodels durbin_watson.
 */
export function durbinWatson(residuals: Numbers): number {
  let num = 0, den = 0;
  for (let t = 0; t < residuals.length; t++) {
    den += residuals[t] * residuals[t];
    if (t > 0) num += (residuals[t] - residuals[t - 1]) ** 2;
  }
  return num / den;
}

/**
 * „Usuń jeden punkt" (lekcja 9.5): współczynnik numer `j` (domyślnie ostatni — przy jednej zmiennej to nachylenie)
 * po dopasowaniu bez każdego punktu z osobna, z jego wartością p. Pokazuje, który punkt sam zmienia wniosek.
 * Liczone wprost (n dopasowań) — czytelnie; dla n do kilkuset to ułamek sekundy. Gdy bez punktu współczynnika
 * nie da się wyznaczyć (np. wszystkie pozostałe x równe — zbiór IV Anscombe'a), wynik dla tego punktu to NaN.
 */
export function leaveOneOut(columns: readonly Numbers[], y: Numbers, j = columns.length): { estimate: Float64Array; pValue: Float64Array; full: number } {
  const n = y.length;
  const estimate = new Float64Array(n);
  const pValue = new Float64Array(n);
  for (let drop = 0; drop < n; drop++) {
    const keep = (_: number, i: number) => i !== drop;
    try {
      const fit = linearRegression(columns.map((c) => Array.from(c as ArrayLike<number>).filter(keep)), Array.from(y as ArrayLike<number>).filter(keep));
      estimate[drop] = fit.coefficients[j];
      pValue[drop] = fit.table[j].pValue;
    } catch {
      // bez tego punktu współczynnika nie da się wyznaczyć (np. pozostałe x są równe) — punkt „trzyma" cały wynik
      estimate[drop] = NaN;
      pValue[drop] = NaN;
    }
  }
  return { estimate, pValue, full: linearRegression(columns, y).coefficients[j] };
}

/**
 * Kwartet Anscombe'a (Anscombe 1973): cztery zbiory po 11 punktów o niemal tej samej średniej, wariancji,
 * korelacji (0,816) i prostej (y = 3 + 0,5x) — a zupełnie różnych kształtach (lekcja 9.5: „zawsze narysuj").
 * Tu wyjątkowo dane spoza Stacji: to klasyczny przykład, rozpoznawany pod tą nazwą.
 */
export function anscombeQuartet(): { name: string; x: number[]; y: number[] }[] {
  const x123 = [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5];
  return [
    { name: 'I', x: x123, y: [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68] },
    { name: 'II', x: x123, y: [9.14, 8.14, 8.74, 8.77, 9.26, 8.1, 6.13, 3.1, 9.13, 7.26, 4.74] },
    { name: 'III', x: x123, y: [7.46, 6.77, 12.74, 7.11, 7.81, 8.84, 6.08, 5.39, 8.15, 6.42, 5.73] },
    { name: 'IV', x: [8, 8, 8, 8, 8, 8, 8, 19, 8, 8, 8], y: [6.58, 5.76, 7.71, 8.84, 8.47, 7.04, 5.25, 12.5, 5.56, 7.91, 6.89] },
  ];
}

// ═════════════════════════════ uogólnione modele liniowe ═════════════════════════════

/** Krzywa S (funkcja logistyczna): szansa = 1 / (1 + e^(−z)); liczona bez przepełnienia dla dużych |z|. */
export function logistic(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

/** Logit (log szans): ln(p / (1 − p)) — odwrotność krzywej S. */
export function logit(p: number): number {
  return Math.log(p / (1 - p));
}

export type GlmFamily = 'gaussian' | 'binomial' | 'poisson';

export interface GlmOptions {
  family: GlmFamily;
  intercept?: boolean;
  names?: readonly string[];
  level?: number;
  /** Tylko Poisson: czas ekspozycji (np. godziny sesji); model liczy TEMPO = zliczenie / ekspozycja. */
  exposure?: Numbers;
  maxIterations?: number;
  /** Zbieżność: zmiana dewiancji względnie mniejsza niż tolerancja. Domyślnie 1e-10. */
  tolerance?: number;
}

export interface GlmIteration {
  iteration: number;
  coefficients: number[];
  deviance: number;
}

export interface GlmFit {
  family: GlmFamily;
  n: number;
  k: number;
  intercept: boolean;
  names: string[];
  X: Matrix;
  offset?: Float64Array;
  coefficients: Float64Array;
  covariance: Matrix;
  /** Tabela z testem z (Walda); przedziały na skali liniowej (log szans / log tempa). */
  table: CoefficientRow[];
  /** Dla binomial: ilorazy szans; dla poisson: ilorazy tempa — exp(współczynnik) z przedziałem. */
  ratios: { name: string; ratio: number; lower: number; upper: number }[];
  /** Przewidywana średnia: szansa (binomial), oczekiwane zliczenie (poisson), wartość (gaussian). */
  fitted: Float64Array;
  linearPredictor: Float64Array;
  deviance: number;
  nullDeviance: number;
  /** Suma kwadratów reszt Pearsona; / dfResidual = rozproszenie (≈ 1 dla Poissona bez nadmiernego rozrzutu). */
  pearsonChi2: number;
  dispersion: number;
  dfResidual: number;
  logLikelihood: number;
  aic: number;
  /** Pseudo-R² McFaddena = 1 − log-wiarygodność modelu / log-wiarygodność modelu z samym przesunięciem. */
  pseudoRSquared: number;
  iterations: GlmIteration[];
  converged: boolean;
  warnings: string[];
  level: number;
  steps: CalcStep[];
}

function logFactorialInt(k: number): number {
  let s = 0;
  for (let i = 2; i <= k; i++) s += Math.log(i);
  return s;
}

/** Wkład jednego punktu do log-wiarygodności. */
function glmLogLik(family: GlmFamily, y: number, mu: number, scale: number): number {
  if (family === 'binomial') return y * Math.log(Math.max(mu, 1e-300)) + (1 - y) * Math.log(Math.max(1 - mu, 1e-300));
  if (family === 'poisson') return y * Math.log(Math.max(mu, 1e-300)) - mu - logFactorialInt(y);
  return -0.5 * (Math.log(2 * Math.PI * scale) + ((y - mu) * (y - mu)) / scale);
}

/** Wkład jednego punktu do dewiancji (2 × (log-wiarygodność modelu idealnego − modelu)). */
function glmDevianceUnit(family: GlmFamily, y: number, mu: number): number {
  if (family === 'binomial') {
    const a = y > 0 ? y * Math.log(y / mu) : 0;
    const b = y < 1 ? (1 - y) * Math.log((1 - y) / (1 - mu)) : 0;
    return 2 * (a + b);
  }
  if (family === 'poisson') return 2 * ((y > 0 ? y * Math.log(y / mu) : 0) - (y - mu));
  return (y - mu) * (y - mu);
}

/**
 * Uogólniony model liniowy (GLM) dopasowany metodą IRLS (iteracyjnie ważone najmniejsze kwadraty), lekcje 9.8–9.9.
 * Model: skala liniowa η = przesunięcie + Σ współczynnik × zmienna (+ ln ekspozycji),
 *   średnia μ = η (gaussian), krzywa S(η) (binomial: szansa), e^η (poisson: oczekiwane zliczenie).
 * IRLS słownie — powtarzaj, aż dewiancja przestanie spadać:
 *   1. z obecnych współczynników policz η i μ,
 *   2. waga punktu = jak pewny jest punkt na skali liniowej: μ(1 − μ) dla binomial, μ dla poisson, 1 dla gaussian,
 *   3. „robocze y" z = η + (y − μ) / (pochodna μ po η)   — linearyzacja wokół obecnego dopasowania,
 *   4. nowe współczynniki = ważone najmniejsze kwadraty z na zmienne (ekspozycję odejmujemy jako stałe przesunięcie).
 * Kowariancja = (X'WX)⁻¹ × rozproszenie (1 dla binomial/poisson; dla gaussian = Pearson χ² / (n − k)).
 * Zgodne ze statsmodels GLM(…, family=Binomial()/Poisson()/Gaussian(), exposure=…).fit().
 * Rozdzielenie (separation): gdy jakaś zmienna idealnie dzieli tak/nie, współczynniki uciekają do nieskończoności —
 *   wtedy `converged` = false i ostrzeżenie w `warnings`.
 */
export function glm(columns: readonly Numbers[], y: Numbers, options: GlmOptions): GlmFit {
  const { family } = options;
  const intercept = options.intercept ?? true;
  const level = options.level ?? 0.95;
  checkLevel(level, 'glm');
  const maxIterations = options.maxIterations ?? 50;
  const tolerance = options.tolerance ?? 1e-10;
  const n = y.length;
  for (const col of columns) checkSameLength(col, y, 'glm');
  for (let i = 0; i < n; i++) {
    if (family === 'binomial' && !(y[i] === 0 || y[i] === 1)) throw new Error('glm: dla rodziny binomial y musi być 0 albo 1');
    if (family === 'poisson' && !(Number.isInteger(y[i]) && y[i] >= 0)) throw new Error('glm: dla rodziny poisson y musi być całkowite ≥ 0');
  }
  if (options.exposure && family !== 'poisson') throw new Error('glm: ekspozycja ma sens tylko dla rodziny poisson');
  const offset = options.exposure ? Float64Array.from(options.exposure as ArrayLike<number>, (e) => {
    if (!(e > 0)) throw new Error('glm: ekspozycja musi być dodatnia');
    return Math.log(e);
  }) : undefined;
  const X = rowsFromColumns(columns, n, intercept);
  const k = X[0]?.length ?? 0;
  if (n <= k) throw new Error(`glm: za mało punktów (${n}) na ${k} współczynników`);
  const names = [...(intercept ? ['przesunięcie'] : []), ...columns.map((_, j) => options.names?.[j] ?? `x${j + 1}`)];
  const off = (i: number) => (offset ? offset[i] : 0);
  const meanFromEta = (eta: number) => (family === 'binomial' ? logistic(eta) : family === 'poisson' ? Math.exp(eta) : eta);
  const yMean = mean(y);

  // start: μ przesunięte od krawędzi (jak statsmodels: (y + ½)/2 dla binomial, (y + średnia)/2 dla poisson)
  const mu = new Float64Array(n);
  const eta = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    mu[i] = family === 'binomial' ? (y[i] + 0.5) / 2 : family === 'poisson' ? (y[i] + yMean) / 2 : y[i];
    eta[i] = family === 'binomial' ? logit(mu[i]) : family === 'poisson' ? Math.log(mu[i]) : mu[i];
  }
  const deviance = () => {
    let d = 0;
    for (let i = 0; i < n; i++) d += glmDevianceUnit(family, y[i], mu[i]);
    return d;
  };
  let currentDeviance = deviance();
  const iterations: GlmIteration[] = [];
  let coefficients: Float64Array = new Float64Array(k);
  let unscaled: Matrix = [];
  let converged = false;
  const work = new Float64Array(n);
  const weights = new Float64Array(n);
  for (let it = 1; it <= maxIterations; it++) {
    for (let i = 0; i < n; i++) {
      const derivative = family === 'binomial' ? mu[i] * (1 - mu[i]) : family === 'poisson' ? mu[i] : 1; // dμ/dη
      weights[i] = family === 'gaussian' ? 1 : Math.max(derivative, 1e-300);
      work[i] = eta[i] - off(i) + (y[i] - mu[i]) / Math.max(derivative, 1e-300);
    }
    const core = leastSquaresCore(X, work, weights);
    coefficients = core.coefficients;
    unscaled = core.unscaledCovariance;
    for (let i = 0; i < n; i++) {
      eta[i] = dot(X[i], coefficients) + off(i);
      mu[i] = meanFromEta(eta[i]);
    }
    const newDeviance = deviance();
    iterations.push({ iteration: it, coefficients: Array.from(coefficients), deviance: newDeviance });
    if (Math.abs(newDeviance - currentDeviance) <= tolerance * (Math.abs(newDeviance) + 0.1)) {
      currentDeviance = newDeviance;
      converged = true;
      break;
    }
    currentDeviance = newDeviance;
  }
  // kowariancja z wagami w punkcie końcowym
  for (let i = 0; i < n; i++) weights[i] = family === 'binomial' ? mu[i] * (1 - mu[i]) : family === 'poisson' ? mu[i] : 1;
  const warnings: string[] = [];
  try {
    unscaled = leastSquaresCore(X, work, weights).unscaledCovariance;
  } catch {
    warnings.push('Macierz wag jest prawie osobliwa — błędy standardowe niewiarygodne.');
  }
  let pearsonChi2 = 0;
  for (let i = 0; i < n; i++) {
    const v = family === 'binomial' ? mu[i] * (1 - mu[i]) : family === 'poisson' ? mu[i] : 1;
    pearsonChi2 += ((y[i] - mu[i]) * (y[i] - mu[i])) / v;
  }
  const dfResidual = n - k;
  const dispersion = family === 'gaussian' ? pearsonChi2 / dfResidual : 1;
  const covariance = unscaled.map((row) => row.map((v) => v * dispersion));
  const table = coefficientTable(names, coefficients, covariance, Infinity, level);
  if (!converged) warnings.push('IRLS nie osiągnął zbieżności — możliwe idealne rozdzielenie grup (współczynnik ucieka do nieskończoności).');
  for (let i = 0; i < n && family === 'binomial'; i++) {
    if (mu[i] < 1e-8 || mu[i] > 1 - 1e-8) {
      warnings.push('Niektóre przewidywane szanse są praktycznie 0 albo 1 — możliwe rozdzielenie grup.');
      break;
    }
  }
  // model z samym przesunięciem (do dewiancji zerowej i pseudo-R²)
  // Model zerowy: z samym przesunięciem (średnia μ wszędzie taka sama, dla Poissona — to samo tempo),
  // a bez przesunięcia: η = 0 (μ = ½ dla binomial, ekspozycja dla poisson, 0 dla gaussian).
  let totalY = 0;
  let totalExposure = 0;
  for (let i = 0; i < n; i++) {
    totalY += y[i];
    totalExposure += offset ? Math.exp(offset[i]) : 1;
  }
  const exposureOf = (i: number) => (offset ? Math.exp(offset[i]) : 1);
  const muNull = (i: number) =>
    intercept
      ? family === 'poisson' ? (totalY / totalExposure) * exposureOf(i) : yMean
      : family === 'binomial' ? 0.5 : family === 'poisson' ? exposureOf(i) : 0;
  let nullDeviance = 0;
  for (let i = 0; i < n; i++) nullDeviance += glmDevianceUnit(family, y[i], muNull(i));
  // Log-wiarygodność: dla gaussian skala = suma kwadratów reszt / n (największa wiarygodność, jak OLS).
  const scale = family === 'gaussian' ? currentDeviance / n : 1;
  const nullScale = family === 'gaussian' ? nullDeviance / n : 1;
  let logLikelihood = 0;
  let nullLogLik = 0;
  for (let i = 0; i < n; i++) {
    logLikelihood += glmLogLik(family, y[i], mu[i], scale);
    nullLogLik += glmLogLik(family, y[i], muNull(i), nullScale);
  }
  const aic = -2 * logLikelihood + 2 * k;
  const crit = normalQuantile(0.5 + level / 2);
  const ratios = family === 'gaussian' ? [] : table.map((row) => ({ name: row.name, ratio: Math.exp(row.estimate), lower: Math.exp(row.estimate - crit * row.standardError), upper: Math.exp(row.estimate + crit * row.standardError) }));
  const steps = [
    calcStep('iterations', 'liczba kroków IRLS', iterations.length, 'powtarzaj ważone najmniejsze kwadraty, aż dewiancja przestanie spadać'),
    calcStep('coefficients', family === 'binomial' ? 'współczynniki (log szans)' : family === 'poisson' ? 'współczynniki (log tempa)' : 'współczynniki', Array.from(coefficients)),
    calcStep('deviance', 'dewiancja', currentDeviance, '2 × (log-wiarygodność modelu idealnego − modelu)'),
    calcStep('nullDeviance', 'dewiancja modelu z samym przesunięciem', nullDeviance),
    ...(family === 'gaussian' ? [] : [calcStep('ratios', family === 'binomial' ? 'ilorazy szans' : 'ilorazy tempa', ratios.map((r) => r.ratio), 'e do potęgi współczynnik')]),
  ];
  return {
    family, n, k, intercept, names, X, offset, coefficients, covariance, table, ratios, fitted: mu, linearPredictor: eta,
    deviance: currentDeviance, nullDeviance, pearsonChi2, dispersion: family === 'gaussian' ? dispersion : pearsonChi2 / dfResidual, dfResidual,
    logLikelihood, aic, pseudoRSquared: 1 - logLikelihood / nullLogLik, iterations, converged, warnings, level, steps,
  };
}

/**
 * Regresja logistyczna (logistic regression), lekcja 9.8: tak/nie (np. powrót następnego dnia) jako krzywa S.
 * szansa = 1 / (1 + e^−(przesunięcie + współczynnik × zmienna));  iloraz szans (odds ratio) = e^współczynnik:
 *   „o ile razy rosną szanse (p / (1 − p)), gdy zmienna rośnie o 1". Zgodne ze statsmodels Logit / GLM Binomial.
 */
export function logisticRegression(columns: readonly Numbers[], y: ArrayLike<number | boolean>, options: Omit<GlmOptions, 'family' | 'exposure'> = {}): GlmFit {
  return glm(columns, Float64Array.from(y as ArrayLike<number | boolean>, (v) => (v === true ? 1 : v === false ? 0 : (v as number))), { ...options, family: 'binomial' });
}

/**
 * Regresja Poissona (lekcja 9.9): zliczenia (np. błędy w sesji) z czasem ekspozycji (długość sesji).
 * oczekiwane zliczenie = ekspozycja × e^(przesunięcie + współczynnik × zmienna);
 * iloraz tempa (rate ratio) = e^współczynnik: „ile razy częściej zdarzenie na jednostkę czasu".
 * `dispersion` wyraźnie > 1 = nadmierny rozrzut: błędy są zaniżone (użyj ujemnego dwumianowego albo bootstrapu).
 */
export function poissonRegression(columns: readonly Numbers[], counts: Numbers, options: Omit<GlmOptions, 'family'> = {}): GlmFit {
  return glm(columns, counts, { ...options, family: 'poisson' });
}

/**
 * Przewidywanie z GLM z przedziałem: przedział liczymy na skali liniowej (η ± z × błąd), a potem
 * przekładamy przez krzywą S / funkcję wykładniczą — dzięki temu szansa zostaje w 0…1.
 * Dla poissona bez `exposure` przewidujemy tempo na jednostkę ekspozycji.
 */
export function predictGlm(fit: GlmFit, newColumns: readonly Numbers[], level = fit.level, exposure?: Numbers): { mean: Float64Array; lower: Float64Array; upper: Float64Array } {
  checkLevel(level, 'predictGlm');
  const m = newColumns.length === 0 ? 0 : newColumns[0].length;
  const rows = rowsFromColumns(newColumns, m, fit.intercept);
  const crit = normalQuantile(0.5 + level / 2);
  const inv = (eta: number) => (fit.family === 'binomial' ? logistic(eta) : fit.family === 'poisson' ? Math.exp(eta) : eta);
  const out = { mean: new Float64Array(m), lower: new Float64Array(m), upper: new Float64Array(m) };
  for (let i = 0; i < m; i++) {
    const eta = dot(rows[i], fit.coefficients) + (exposure ? Math.log(exposure[i]) : 0);
    const se = Math.sqrt(quadraticForm(rows[i], fit.covariance));
    out.mean[i] = inv(eta);
    out.lower[i] = inv(eta - crit * se);
    out.upper[i] = inv(eta + crit * se);
  }
  return out;
}

// ═════════════════════════════ regresja kwantylowa ═════════════════════════════

/**
 * Strata sprawdzianowa (pinball / check loss) dla kwantyla rzędu tau:
 *   reszta > 0 (punkt nad linią): kara = tau × reszta;  reszta < 0 (pod linią): kara = (1 − tau) × |reszta|.
 * Dla tau = 0,95 punkty nad linią kosztują 19 razy więcej — linia ustawia się tak, by nad nią było ok. 5% punktów.
 */
export function quantileLoss(residuals: Numbers, tau: number): number {
  let s = 0;
  for (let i = 0; i < residuals.length; i++) s += residuals[i] >= 0 ? tau * residuals[i] : (tau - 1) * residuals[i];
  return s;
}

/**
 * Regresja kwantylowa (quantile regression), lekcja 9.10: linia dla p95 (albo mediany) zamiast średniej.
 * Szukamy współczynników z najmniejszą stratą sprawdzianową (quantileLoss).
 * Algorytm (czytelny, nie najszybszy):
 *   1. IRLS: powtarzaj ważone najmniejsze kwadraty z wagą punktu = (tau albo 1 − tau) / max(|reszta|, ε) —
 *      duże reszty dostają małą wagę, jak w medianie,
 *   2. domknięcie: najlepsze rozwiązanie przechodzi dokładnie przez k punktów — bierzemy k punktów z najmniejszymi
 *      resztami, prowadzimy przez nie płaszczyznę i zostawiamy ją, jeśli strata nie wzrosła; potem wymieniamy po
 *      jednym punkcie, dopóki strata spada.
 * Wynik zgodny z dokładnym programem liniowym (scipy.optimize.linprog) przy danych bez remisów.
 * Błędów standardowych nie podajemy — do przedziału użyj bootstrapu par (estimate.bootstrap).
 */
export function quantileRegression(columns: readonly Numbers[], y: Numbers, tau: number, options: { intercept?: boolean; maxIterations?: number } = {}): { coefficients: Float64Array; loss: number; fitted: Float64Array; residuals: Float64Array; shareBelow: number; iterations: number } {
  if (!(tau > 0 && tau < 1)) throw new Error('quantileRegression: tau musi być z (0, 1)');
  const intercept = options.intercept ?? true;
  const n = y.length;
  const X = rowsFromColumns(columns, n, intercept);
  const k = X[0]?.length ?? 0;
  if (n <= k) throw new Error('quantileRegression: za mało punktów');
  const lossOf = (b: Float64Array) => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const e = y[i] - dot(X[i], b);
      s += e >= 0 ? tau * e : (tau - 1) * e;
    }
    return s;
  };
  let b = leastSquaresCore(X, y).coefficients;
  const weights = new Float64Array(n);
  const maxIterations = options.maxIterations ?? 200;
  let iterations = 0;
  let scale = 0;
  for (let i = 0; i < n; i++) scale += Math.abs(y[i]);
  const eps = Math.max(1e-12, (1e-9 * scale) / n);
  for (let it = 0; it < maxIterations; it++) {
    iterations = it + 1;
    for (let i = 0; i < n; i++) {
      const e = y[i] - dot(X[i], b);
      weights[i] = (e >= 0 ? tau : 1 - tau) / Math.max(Math.abs(e), eps);
    }
    const next = leastSquaresCore(X, y, weights).coefficients;
    let change = 0;
    for (let j = 0; j < k; j++) change = Math.max(change, Math.abs(next[j] - b[j]) / (1 + Math.abs(b[j])));
    b = next;
    if (change < 1e-12) break;
  }
  // domknięcie: płaszczyzna przez k punktów
  let bestLoss = lossOf(b);
  const throughPoints = (idx: number[]): Float64Array | null => {
    try {
      return solveLinearSystem(idx.map((i) => X[i]), idx.map((i) => y[i]));
    } catch {
      return null;
    }
  };
  const order = Array.from({ length: n }, (_, i) => i).sort((a, c) => Math.abs(y[a] - dot(X[a], b)) - Math.abs(y[c] - dot(X[c], b)));
  let basis = order.slice(0, k);
  const candidate = throughPoints(basis);
  if (candidate) {
    const l = lossOf(candidate);
    if (l <= bestLoss + 1e-12 * (1 + bestLoss)) {
      b = candidate;
      bestLoss = l;
    }
  }
  let improved = true;
  let swaps = 0;
  while (improved && swaps < 50 * n) {
    improved = false;
    for (let pos = 0; pos < k && !improved; pos++) {
      for (const cand of order.slice(0, Math.min(n, 4 * k + 10))) {
        if (basis.includes(cand)) continue;
        const trial = basis.slice();
        trial[pos] = cand;
        const bt = throughPoints(trial);
        swaps++;
        if (!bt) continue;
        const l = lossOf(bt);
        if (l < bestLoss - 1e-12 * (1 + bestLoss)) {
          b = bt;
          bestLoss = l;
          basis = trial;
          improved = true;
          break;
        }
      }
    }
  }
  const fitted = Float64Array.from(X, (row) => dot(row, b));
  const residuals = Float64Array.from({ length: n }, (_, i) => y[i] - fitted[i]);
  let below = 0;
  for (let i = 0; i < n; i++) if (residuals[i] < 0) below++;
  return { coefficients: b, loss: bestLoss, fitted, residuals, shareBelow: below / n, iterations };
}

// ═════════════════════════════ model z losowym poziomem grupy ═════════════════════════════

export interface RandomInterceptModel {
  groups: Category[];
  groupSizes: number[];
  groupMeans: number[];
  /** Średnie grup „ściągnięte" do średniej ogólnej (częściowe łączenie, partial pooling). */
  shrunkenMeans: number[];
  /** Ile każdej grupie ufamy: τ² / (τ² + σ² / liczebność grupy), 0…1. */
  shrinkage: number[];
  grandMean: number;
  /** Rozrzut między grupami (wariancja prawdziwych poziomów grup). */
  betweenVariance: number;
  /** Rozrzut wewnątrz grup (szum pomiaru wokół poziomu grupy). */
  withinVariance: number;
  /** Korelacja wewnątrzgrupowa ICC = między / (między + wewnątrz). */
  icc: number;
  /** Efekt schematu (design effect) = 1 + (średnia liczebność grupy − 1) × ICC. */
  designEffect: number;
  /** Efektywna liczba niezależnych obserwacji = n / efekt schematu. */
  effectiveN: number;
  /** Przedział średniej ogólnej udający, że wszystkie punkty są niezależne. */
  naiveCI: [number, number];
  /** Przedział uwzględniający grupy (z wag modelu, rozkład t o G − 1 stopniach). */
  groupedCI: [number, number];
  level: number;
  steps: CalcStep[];
}

/**
 * Model z losowym poziomem grupy (random intercept), lekcja 9.11: powtarzane pomiary na użytkownika.
 * Model słownie: pomiar = średnia ogólna + poziom użytkownika (losowy, rozrzut τ²) + szum (rozrzut σ²).
 * Oszacowanie metodą momentów z analizy wariancji (ANOVA, wersja dla nierównych grup):
 *   wewnątrz = suma kwadratów odchyleń od średnich grup / (n − G),
 *   między-średni-kwadrat = suma (liczebność × (średnia grupy − średnia ogólna)²) / (G − 1),
 *   n₀ = (n − suma liczebność² / n) / (G − 1)   („typowa" liczebność grupy),
 *   τ² = max(0, (między-średni-kwadrat − wewnątrz) / n₀),
 *   waga grupy = 1 / (τ² + σ² / liczebność),  średnia ogólna = średnia ważona średnich grup,
 *   ściągnięta średnia grupy = średnia ogólna + ufność × (średnia grupy − średnia ogólna).
 * Przedział grupowy: błąd = pierwiastek z (1 / suma wag); kwantyl t(G − 1).
 * Niezależne przeliczenie w generate_models.py (statsmodels MixedLM w środowisku nie ma; MixedLM używa REML,
 * które dla grup równej wielkości daje te same τ² i σ², jeśli τ² > 0).
 */
export function randomInterceptModel(values: Numbers, groups: ArrayLike<Category>, level = 0.95): RandomInterceptModel {
  checkSameLength(values, groups as unknown as Numbers, 'randomInterceptModel');
  checkLevel(level, 'randomInterceptModel');
  const byGroup = new Map<Category, number[]>();
  for (let i = 0; i < values.length; i++) {
    const list = byGroup.get(groups[i]);
    if (list) list.push(values[i]);
    else byGroup.set(groups[i], [values[i]]);
  }
  const keys = [...byGroup.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const G = keys.length;
  const n = values.length;
  if (G < 2 || n <= G) throw new Error('randomInterceptModel: potrzeba co najmniej 2 grup i więcej punktów niż grup');
  const groupSizes = keys.map((g) => byGroup.get(g)!.length);
  const groupMeans = keys.map((g) => mean(byGroup.get(g)!));
  const overallMean = mean(values);
  let within = 0;
  keys.forEach((g, j) => {
    for (const v of byGroup.get(g)!) within += (v - groupMeans[j]) ** 2;
  });
  const withinVariance = within / (n - G);
  let between = 0;
  for (let j = 0; j < G; j++) between += groupSizes[j] * (groupMeans[j] - overallMean) ** 2;
  const betweenMeanSquare = between / (G - 1);
  let sumSq = 0;
  for (const m of groupSizes) sumSq += m * m;
  const n0 = (n - sumSq / n) / (G - 1);
  const betweenVariance = Math.max(0, (betweenMeanSquare - withinVariance) / n0);
  const weights = groupSizes.map((m) => 1 / (betweenVariance + withinVariance / m));
  let sumW = 0, sumWM = 0;
  for (let j = 0; j < G; j++) {
    sumW += weights[j];
    sumWM += weights[j] * groupMeans[j];
  }
  const grandMean = sumWM / sumW;
  const shrinkage = groupSizes.map((m) => (betweenVariance === 0 ? 0 : betweenVariance / (betweenVariance + withinVariance / m)));
  const shrunkenMeans = groupMeans.map((gm, j) => grandMean + shrinkage[j] * (gm - grandMean));
  const icc = betweenVariance / (betweenVariance + withinVariance);
  const designEffect = 1 + (n / G - 1) * icc;
  const naiveSe = Math.sqrt(variance(values) / n);
  const zt = tQuantile(0.5 + level / 2, n - 1);
  const groupedSe = Math.sqrt(1 / sumW);
  const gt = tQuantile(0.5 + level / 2, G - 1);
  const steps = [
    calcStep('withinVariance', 'rozrzut wewnątrz grup', withinVariance, 'suma kwadratów odchyleń od średnich grup / (n − liczba grup)'),
    calcStep('betweenMeanSquare', 'średni kwadrat między grupami', betweenMeanSquare, 'suma (liczebność × (średnia grupy − średnia)²) / (liczba grup − 1)'),
    calcStep('n0', 'typowa liczebność grupy', n0, '(n − suma liczebność² / n) / (liczba grup − 1)'),
    calcStep('betweenVariance', 'rozrzut między grupami', betweenVariance, '(średni kwadrat między − rozrzut wewnątrz) / typowa liczebność'),
    calcStep('icc', 'ICC', icc, 'między / (między + wewnątrz)'),
    calcStep('designEffect', 'efekt schematu', designEffect, '1 + (średnia liczebność grupy − 1) × ICC'),
    calcStep('naiveSe', 'błąd naiwny', naiveSe, 'odchylenie / pierwiastek z liczby punktów'),
    calcStep('groupedSe', 'błąd z uwzględnieniem grup', groupedSe, 'pierwiastek z (1 / suma wag grup)'),
  ];
  return {
    groups: keys, groupSizes, groupMeans, shrunkenMeans, shrinkage, grandMean, betweenVariance, withinVariance, icc, designEffect,
    effectiveN: n / designEffect,
    naiveCI: [overallMean - zt * naiveSe, overallMean + zt * naiveSe],
    groupedCI: [grandMean - gt * groupedSe, grandMean + gt * groupedSe],
    level, steps,
  };
}

// ═════════════════════════════ wygładzanie ═════════════════════════════

/**
 * LOESS / lowess — lokalna regresja (lekcja 9.12).
 * Słownie, dla każdego punktu docelowego x0:
 *   1. weź `span` × n najbliższych punktów (sąsiedztwo),
 *   2. waga sąsiada = (1 − (odległość / największa odległość w sąsiedztwie)³)³   (trójkubiczna: blisko = ważny),
 *   3. dopasuj ważoną prostą (degree 1) albo stałą (degree 0) i odczytaj jej wartość w x0.
 * Zgodne ze statsmodels lowess(y, x, frac=span, it=0, delta=0) dla degree 1 (bez iteracji odpornych).
 * `at` — punkty, w których liczymy krzywą (domyślnie same x).
 */
export function loess(x: Numbers, y: Numbers, options: { span?: number; degree?: 0 | 1; at?: Numbers } = {}): Float64Array {
  checkSameLength(x, y, 'loess');
  const n = x.length;
  const span = options.span ?? 2 / 3;
  const degree = options.degree ?? 1;
  const at = options.at ?? x;
  const neighbours = Math.min(n, Math.max(degree + 1, Math.floor(span * n + 1e-5)));
  if (neighbours < 2) throw new Error('loess: za mało punktów w sąsiedztwie');
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => x[a] - x[b]);
  const xs = order.map((i) => x[i]);
  const ys = order.map((i) => y[i]);
  const out = new Float64Array(at.length);
  for (let t = 0; t < at.length; t++) {
    const x0 = at[t];
    // okno k najbliższych w posortowanych danych: przesuwamy, dopóki dalszy koniec jest bliżej niż bliższy
    let lo = 0;
    while (lo + neighbours < n && Math.abs(xs[lo + neighbours] - x0) < Math.abs(xs[lo] - x0)) lo++;
    const hi = lo + neighbours - 1;
    const maxDist = Math.max(Math.abs(xs[lo] - x0), Math.abs(xs[hi] - x0));
    let sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0;
    for (let i = lo; i <= hi; i++) {
      const u = maxDist > 0 ? Math.abs(xs[i] - x0) / maxDist : 0;
      const w = u < 1 ? (1 - u ** 3) ** 3 : 0;
      sw += w; swx += w * xs[i]; swy += w * ys[i]; swxx += w * xs[i] * xs[i]; swxy += w * xs[i] * ys[i];
    }
    const mx = swx / sw;
    const my = swy / sw;
    const varX = swxx / sw - mx * mx;
    if (degree === 0 || !(varX > 1e-12 * (mx * mx + 1))) out[t] = my;
    else out[t] = my + ((swxy / sw - mx * my) / varX) * (x0 - mx);
  }
  return out;
}

/**
 * Baza krzywej sklejanej sześciennej (cubic regression spline) w postaci obciętych potęg:
 *   kolumny x, x², x³, oraz dla każdego węzła w: (x − w)³ gdy x > w, inaczej 0.
 * Każdy kawałek między węzłami to wielomian 3. stopnia; w węzłach kawałki stykają się gładko.
 */
export function splineBasis(x: Numbers, knots: Numbers): Float64Array[] {
  const cols = [1, 2, 3].map((d) => Float64Array.from(x as ArrayLike<number>, (v) => v ** d));
  for (let j = 0; j < knots.length; j++) cols.push(Float64Array.from(x as ArrayLike<number>, (v) => (v > knots[j] ? (v - knots[j]) ** 3 : 0)));
  return cols;
}

/** Krzywa sklejana dopasowana najmniejszymi kwadratami: zwraca współczynniki i wartości w punktach `at` (domyślnie x). */
export function splineRegression(x: Numbers, y: Numbers, knots: Numbers, at: Numbers = x): { coefficients: Float64Array; fitted: Float64Array; curve: Float64Array } {
  const fit = linearRegression(splineBasis(x, knots), y);
  const curve = predictLinear(fit, splineBasis(at, knots)).mean;
  return { coefficients: fit.coefficients, fitted: fit.fitted, curve };
}

// ═════════════════════════════ przeuczenie i walidacja krzyżowa ═════════════════════════════

/** Losowy podział n punktów na `folds` części prawie równej wielkości: numer części (0…folds − 1) dla każdego punktu. */
export function kFoldIndices(n: number, folds: number, rng: Rng): Int32Array {
  if (!Number.isInteger(folds) || folds < 2 || folds > n) throw new Error('kFoldIndices: liczba części musi być z zakresu 2…n');
  const fold = Int32Array.from({ length: n }, (_, i) => i % folds);
  rng.shuffle(fold);
  return fold;
}

/**
 * Wielomian stopnia `degree` dopasowany MNK (x wyśrodkowane i przeskalowane wewnątrz, dla stabilności).
 * `predict(x0)` zwraca wartość wielomianu w nowym punkcie. `coefficients` są dla zmiennej (x − środek) / skala.
 */
export function polynomialFit(x: Numbers, y: Numbers, degree: number): { coefficients: Float64Array; center: number; scale: number; predict: (x0: number) => number; trainMse: number } {
  const center = mean(x);
  const scale = Math.sqrt(variance(x, 0)) || 1;
  const fit = linearRegression(polynomialColumns(x, degree, center, scale), y);
  const coefficients = fit.coefficients;
  const predict = (x0: number) => {
    const u = (x0 - center) / scale;
    let s = 0;
    for (let d = degree; d >= 0; d--) s = s * u + coefficients[d];
    return s;
  };
  return { coefficients, center, scale, predict, trainMse: fit.rss / x.length };
}

/**
 * Walidacja krzyżowa wielomianów (lekcja 9.13): dla każdego stopnia
 *   błąd uczący = średni kwadrat błędu na danych, do których dopasowano wielomian (spada ze stopniem),
 *   błąd walidacyjny = dla każdej części: dopasuj na pozostałych, policz średni kwadrat błędu na tej części;
 *   uśrednij po wszystkich punktach (rośnie, gdy model zaczyna „uczyć się szumu").
 * Ten sam podział na części dla wszystkich stopni (uczciwe porównanie). Najlepszy stopień = najmniejszy błąd walidacyjny.
 */
export function crossValidatePolynomial(x: Numbers, y: Numbers, degrees: readonly number[], folds: number, rng: Rng): { degree: number; trainMse: number; validationMse: number }[] & { best: number } {
  checkSameLength(x, y, 'crossValidatePolynomial');
  const n = x.length;
  const fold = kFoldIndices(n, folds, rng);
  const rows = degrees.map((degree) => {
    const trainMse = polynomialFit(x, y, degree).trainMse;
    let sse = 0;
    for (let f = 0; f < folds; f++) {
      const trainX: number[] = [], trainY: number[] = [];
      for (let i = 0; i < n; i++) if (fold[i] !== f) { trainX.push(x[i]); trainY.push(y[i]); }
      const model = polynomialFit(trainX, trainY, degree);
      for (let i = 0; i < n; i++) if (fold[i] === f) sse += (y[i] - model.predict(x[i])) ** 2;
    }
    return { degree, trainMse, validationMse: sse / n };
  });
  let best = rows[0]?.degree ?? NaN;
  let bestMse = Infinity;
  for (const r of rows) if (r.validationMse < bestMse) { bestMse = r.validationMse; best = r.degree; }
  return Object.assign(rows, { best });
}
