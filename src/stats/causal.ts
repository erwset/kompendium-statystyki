/**
 * Przed i po: wnioskowanie przyczynowe (część 11 planu, oraz regresja do średniej z 9.7).
 * Każda metoda to inny sposób odtworzenia „świata bez zmiany" (lekcja 11.2): przedłużona linia (przerwany
 * szereg czasowy), grupa bez zmiany (różnica w różnicach), mieszanka innych szeregów (syntetyczna grupa),
 * wąskie okno wokół progu (nieciągłość), wyrównany skład (standaryzacja, ważenie, pary), wartość sprzed zmiany (CUPED).
 * Do tego sprawdziany wiarygodności (fałszywa data, metryka, która nie powinna drgnąć, długość okna, dawka–efekt)
 * i analiza wrażliwości.
 *
 * Każda funkcja zwraca `steps` — rachunek rozpisany na kroki do wzoru słownego.
 * Cała losowość przez przekazany obiekt Rng. Wartości wzorcowe: tests/fixtures/generate_models.py → models.json
 * (numpy/scipy; syntetyczna grupa — scipy.optimize.minimize SLSQP; reszta przeliczona wzorami).
 *
 * SPIS FUNKCJI
 *
 * Świat bez zmiany (11.2):
 *   counterfactualGap(observed, counterfactual, from)   efekt w każdym punkcie, średni i skumulowany (jak CausalImpact)
 *
 * Przerwany szereg czasowy i nieciągłość (11.7, 11.10):
 *   interruptedTimeSeries(y, t0, options?)       regresja segmentowa: skok poziomu i zmiana nachylenia (+ rytm, + HAC)
 *   itsPlaceboDates(y, t0, options?)             test fałszywej daty: ten sam model na okresie „przed" z udawaną zmianą
 *   discontinuityInTime(y, t0, bandwidth, opts?) skok w wąskim oknie wokół progu (lokalne proste po obu stronach)
 *
 * Różnica w różnicach (11.8):
 *   diffInDiffFromMeans(tb, ta, cb, ca)          efekt z czterech liczb, krok po kroku
 *   diffInDiff(treated, control, t0, options?)   z dwóch szeregów: zmiana luki między nimi (+ błąd HAC)
 *   parallelTrends(treated, control, t0, lvl?)   czy przed zmianą luka była stała (nachylenie luki ≈ 0)
 *   diffInDiffPlacebo(treated, control, t0, fake)  różnica w różnicach z udawaną datą w okresie „przed"
 *
 * Syntetyczna grupa porównawcza (11.9):
 *   syntheticFit(treated, donors, weights, t0)   sobowtór z podanych wag (zadanie „dobierz wagi" ręcznie)
 *   syntheticControl(treated, donors, t0, opts?) wagi ≥ 0 sumujące się do 1, najlepiej odtwarzające okres „przed"
 *   syntheticControlPlacebo(treated, donors, t0) placebo „w przestrzeni": każdy dawca udaje leczoną grupę
 *
 * Wyrównywanie składu (11.11–11.12):
 *   directStandardization(after, groupsAfter, before, groupsBefore)   średnia „po" przeliczona na skład „przed"
 *   compositionDecomposition(before, gB, after, gA)                   rozkład zmiany: skład + zmiana wewnątrz grup (Kitagawa)
 *   inverseProbabilityWeighting(outcomes, treated, options)          ważenie odwrotnością szansy (Hájek), szansa z warstw albo logistycznie
 *   nearestNeighborMatching(tCols, tY, cCols, cY, opts?)             dopasowanie par (najbliższy sąsiad, ze zwracaniem) — efekt w grupie ze zmianą
 *
 * Pary i korekta pomiarem sprzed zmiany (11.13):
 *   pairedComparison(before, after, level?)      te same jednostki: przedział z par obok przedziału „jak niezależne"
 *   cupedAdjust(y, x)                            CUPED: y − θ × (x − średnia x), θ = kowariancja / wariancja x
 *   cupedDiffMeans(yA, xA, yB, xB, level?)       różnica średnich surowa i po CUPED, z przedziałami
 *
 * Regresja do średniej (9.7, 11.4):
 *   regressionToMeanExpected(first, reliability, center)   oczekiwany drugi pomiar bez żadnej interwencji
 *   selectAndRemeasure(first, second, count, which?)      „naprawiamy" skrajne jednostki i nic nie robimy — ile poprawy dał przypadek
 *
 * Sprawdziany wiarygodności (11.6, 11.14):
 *   naiveBeforeAfterFalseAlarms(series, rng, opts?)       test „A/A w czasie": odsetek „istotnych" wyników przy losowych datach
 *   placeboOutcomes(outcomes, t0, options?)               ten sam model na metrykach, które nie powinny drgnąć
 *   windowSensitivity(y, t0, windows, level?)             efekt przy różnych długościach okna przed/po
 *   doseResponse(exposure, effects, level?)               czy efekt rośnie z dawką (odsetek wdrożenia)
 *   rankPValue(actual, placebos)                          wartość p z miejsca prawdziwego wyniku wśród placebo
 *
 * Analiza wrażliwości i zmienne instrumentalne (11.14, 11.16):
 *   eValue(ratio, lower?, upper?)                         wartość E: jak silny musiałby być ukryty czynnik, by wyjaśnić iloraz
 *   omittedVariableBias(estimate, se, gammas, deltas, level?)   efekt po odjęciu obciążenia = siła × nierównowaga
 *   instrumentalVariableWald(y, treatment, instrument, level?)  estymator Walda / 2SLS z jednym instrumentem
 *
 * KONWENCJE:
 *   • t0 (interventionIndex) = numer PIERWSZEGO punktu po zmianie; „przed" = 0…t0 − 1.
 *   • Efekt = „po" − „przed" (albo grupa ze zmianą − bez zmiany); dodatni = metryka wzrosła.
 *   • Przedziały: rozkład t z n − k stopniami (regresje), Welch dla dwóch średnich, normalny dla IPW / dopasowania (przybliżenie).
 *   • Błędy HAC (Newey–West) przy `hacLag` > 0: kowariancja z models.neweyWestCovariance, df = n − k.
 */

import type { Rng } from './rng';
import { mean, pearson, variance, type Category, type Numbers } from './describe';
import { normalQuantile, normalSf, tQuantile, tSf } from './dist';
import {
  calcStep, coefficientTable, linearRegression, logisticRegression, neweyWestCovariance, simpleRegression,
  type CalcStep, type CoefficientRow, type LinearRegressionFit, type Matrix,
} from './models';

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom musi być z zakresu (0, 1), dostałem ${level}`);
}

function checkIntervention(n: number, t0: number, minEach: number, where: string): void {
  if (!Number.isInteger(t0) || t0 < minEach || n - t0 < minEach) {
    throw new Error(`${where}: data zmiany musi zostawić co najmniej ${minEach} punktów przed i po (n = ${n}, t0 = ${t0})`);
  }
}

function slice(xs: Numbers, from: number, to: number): Float64Array {
  return Float64Array.from({ length: to - from }, (_, i) => xs[from + i]);
}

/** Wariancja kombinacji liniowej współczynników: c' · kowariancja · c. */
function combinationVariance(c: readonly number[], covariance: Matrix): number {
  let s = 0;
  for (let i = 0; i < c.length; i++) for (let j = 0; j < c.length; j++) s += c[i] * covariance[i][j] * c[j];
  return s;
}

export interface Estimate {
  estimate: number;
  standardError: number;
  lower: number;
  upper: number;
  pValue: number;
  level: number;
}

/** Przedział i wartość p z oszacowania, błędu i stopni swobody (df = Infinity → rozkład normalny). */
function makeEstimate(estimate: number, standardError: number, df: number, level: number): Estimate {
  const crit = Number.isFinite(df) ? tQuantile(0.5 + level / 2, df) : normalQuantile(0.5 + level / 2);
  const stat = Math.abs(estimate / standardError);
  const pValue = Number.isFinite(df) ? 2 * tSf(stat, df) : 2 * normalSf(stat);
  return { estimate, standardError, lower: estimate - crit * standardError, upper: estimate + crit * standardError, pValue, level };
}

/** Welch: różnica średnich b − a z przedziałem i wartością p (prywatny pomocnik; katalog testów ma pełną wersję). */
function welch(a: Numbers, b: Numbers, level: number): Estimate & { df: number } {
  const va = variance(a) / a.length;
  const vb = variance(b) / b.length;
  const se = Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / ((va * va) / (a.length - 1) + (vb * vb) / (b.length - 1));
  return { ...makeEstimate(mean(b) - mean(a), se, df, level), df };
}

// ═════════════════════════════ świat bez zmiany ═════════════════════════════

/**
 * Efekt jako różnica między tym, co się stało, a „światem bez zmiany" (lekcja 11.2; podejście CausalImpact).
 * efekt_t = obserwowane_t − kontrfaktyczne_t (dla t ≥ from);  średni efekt = średnia efektów;
 * efekt skumulowany = suma efektów (np. łącznie „utracone sesje"); względny = suma efektów / suma kontrfaktycznych.
 */
export function counterfactualGap(observed: Numbers, counterfactual: Numbers, from: number): { pointwise: Float64Array; cumulative: Float64Array; average: number; total: number; relative: number; steps: CalcStep[] } {
  if (observed.length !== counterfactual.length) throw new Error('counterfactualGap: różne długości');
  const n = observed.length;
  const pointwise = new Float64Array(n).fill(NaN);
  const cumulative = new Float64Array(n).fill(NaN);
  let total = 0, cfTotal = 0;
  for (let t = from; t < n; t++) {
    pointwise[t] = observed[t] - counterfactual[t];
    total += pointwise[t];
    cfTotal += counterfactual[t];
    cumulative[t] = total;
  }
  const average = total / (n - from);
  return {
    pointwise, cumulative, average, total, relative: total / cfTotal,
    steps: [
      calcStep('total', 'efekt skumulowany', total, 'suma (obserwowane − świat bez zmiany) po zmianie'),
      calcStep('average', 'efekt średni', average, 'efekt skumulowany / liczba punktów po zmianie'),
      calcStep('relative', 'efekt względny', total / cfTotal, 'efekt skumulowany / suma świata bez zmiany'),
    ],
  };
}

// ═════════════════════════════ przerwany szereg czasowy ═════════════════════════════

export interface InterruptedTimeSeries {
  fit: LinearRegressionFit;
  /** Tabela z (ewentualnie) błędami HAC. Kolejność: przesunięcie, czas, skok, zmiana nachylenia, [sezon…]. */
  table: CoefficientRow[];
  levelChange: CoefficientRow;
  slopeChange: CoefficientRow;
  preSlope: number;
  /** Linia „przed" przedłużona na cały szereg (z rytmem, jeśli był w modelu) — świat bez zmiany. */
  counterfactual: Float64Array;
  fitted: Float64Array;
  /** Średni efekt w okresie „po" = skok + zmiana nachylenia × średni czas od zmiany, z przedziałem. */
  averageEffect: Estimate;
  /** Reszty: autokorelacja przy przesunięciu 1 (powinna być bliska 0, inaczej użyj hacLag). */
  residualLag1: number;
  steps: CalcStep[];
}

/**
 * Przerwany szereg czasowy (interrupted time series), lekcja 11.7 — regresja segmentowa.
 * Model słownie: wartość_t = przesunięcie + nachylenie × t + skok × [t ≥ t0] + zmiana nachylenia × (t − t0) × [t ≥ t0]
 *   (+ osobny poziom dla każdej pozycji w cyklu `seasonPeriod`, np. dnia tygodnia: zmienne zero-jedynkowe).
 * Świat bez zmiany = ta sama linia bez dwóch ostatnich składników. Efekt w chwili t = skok + zmiana nachylenia × (t − t0).
 * Poprawka na autokorelację: `hacLag` > 0 → błędy Neweya–Westa (sąsiednie dni są do siebie podobne,
 * więc zwykłe błędy są za małe). Domyślnie 0 (zwykłe błędy MNK).
 */
export function interruptedTimeSeries(y: Numbers, t0: number, options: { seasonPeriod?: number; hacLag?: number; level?: number } = {}): InterruptedTimeSeries {
  const n = y.length;
  checkIntervention(n, t0, 3, 'interruptedTimeSeries');
  const level = options.level ?? 0.95;
  checkLevel(level, 'interruptedTimeSeries');
  const time = Float64Array.from({ length: n }, (_, t) => t);
  const after = Float64Array.from({ length: n }, (_, t) => (t >= t0 ? 1 : 0));
  const since = Float64Array.from({ length: n }, (_, t) => (t >= t0 ? t - t0 : 0));
  const columns: Float64Array[] = [time, after, since];
  const names = ['czas', 'skok poziomu', 'zmiana nachylenia'];
  const period = options.seasonPeriod ?? 0;
  for (let p = 1; p < period; p++) {
    columns.push(Float64Array.from({ length: n }, (_, t) => (t % period === p ? 1 : 0)));
    names.push(`pozycja ${p} w cyklu`);
  }
  const fit = linearRegression(columns, y, { names, level });
  const hacLag = options.hacLag ?? 0;
  const covariance = hacLag > 0 ? neweyWestCovariance(fit, hacLag) : fit.covariance;
  const table = hacLag > 0 ? coefficientTable(fit.names, fit.coefficients, covariance, fit.dfResidual, level) : fit.table;
  const b = fit.coefficients;
  const counterfactual = Float64Array.from({ length: n }, (_, t) => {
    let v = b[0] + b[1] * t;
    if (period > 1 && t % period > 0) v += b[3 + (t % period)];
    return v;
  });
  let meanSince = 0;
  for (let t = t0; t < n; t++) meanSince += (t - t0) / (n - t0);
  const c = new Array(fit.k).fill(0);
  c[2] = 1;
  c[3] = meanSince;
  const avg = b[2] + b[3] * meanSince;
  const averageEffect = makeEstimate(avg, Math.sqrt(combinationVariance(c, covariance)), fit.dfResidual, level);
  let num = 0, den = 0;
  for (let t = 0; t < n; t++) {
    den += fit.residuals[t] ** 2;
    if (t > 0) num += fit.residuals[t] * fit.residuals[t - 1];
  }
  const steps = [
    calcStep('preSlope', 'nachylenie przed zmianą', b[1], 'o ile metryka rosła na krok przed zmianą'),
    calcStep('levelChange', 'skok poziomu', b[2], 'różnica między pierwszym punktem „po" a przedłużoną linią „przed"'),
    calcStep('slopeChange', 'zmiana nachylenia', b[3], 'nachylenie po − nachylenie przed'),
    calcStep('levelChangeSe', hacLag > 0 ? 'błąd skoku (Newey–West)' : 'błąd skoku', table[2].standardError),
    calcStep('averageEffect', 'średni efekt po zmianie', avg, 'skok + zmiana nachylenia × średni czas od zmiany'),
    calcStep('residualLag1', 'autokorelacja reszt', num / den, 'jeśli wyraźnie > 0, zwykłe błędy są za małe'),
  ];
  return { fit, table, levelChange: table[2], slopeChange: table[3], preSlope: b[1], counterfactual, fitted: fit.fitted, averageEffect, residualLag1: num / den, steps };
}

/**
 * Test fałszywej daty dla przerwanego szeregu (lekcje 11.7, 11.14).
 * Słownie: bierzemy TYLKO okres „przed" (0…t0 − 1), w którym zmiany na pewno nie było, i udajemy zmianę w każdej
 * z dat `candidates` (domyślnie co `step` punktów, zostawiając `minSegment` z każdej strony); dla każdej liczymy skok poziomu.
 * Jeśli prawdziwy skok nie wyróżnia się wśród fałszywych, metoda „widzi efekty" także tam, gdzie ich nie ma.
 * p rangowe = (1 + liczba fałszywych z |skok| ≥ |prawdziwy|) / (1 + liczba fałszywych).
 */
export function itsPlaceboDates(y: Numbers, t0: number, options: { candidates?: readonly number[]; minSegment?: number; step?: number; seasonPeriod?: number } = {}): { dates: number[]; placeboLevelChanges: Float64Array; actual: number; pValue: number } {
  const minSegment = options.minSegment ?? 5;
  const step = options.step ?? 1;
  const actual = interruptedTimeSeries(y, t0, { seasonPeriod: options.seasonPeriod }).levelChange.estimate;
  const pre = slice(y, 0, t0);
  const dates = options.candidates ? [...options.candidates] : [];
  if (!options.candidates) for (let d = minSegment; d <= t0 - minSegment; d += step) dates.push(d);
  if (dates.length === 0) throw new Error('itsPlaceboDates: okres „przed" za krótki na fałszywe daty');
  const placeboLevelChanges = Float64Array.from(dates, (d) => interruptedTimeSeries(pre, d, { seasonPeriod: options.seasonPeriod }).levelChange.estimate);
  return { dates, placeboLevelChanges, actual, pValue: rankPValue(actual, placeboLevelChanges) };
}

/**
 * Nieciągłość w czasie (regression discontinuity in time), lekcja 11.10: tylko punkty w oknie
 * [t0 − bandwidth, t0 + bandwidth); po każdej stronie osobna prosta; efekt = skok między nimi w t0.
 * Wąskie okno ogranicza wpływ trendu i sezonu, ale nie chroni przed innym zdarzeniem w tym samym dniu
 * ani przed efektem nowości. To ten sam model co przerwany szereg, tylko na wycinku danych.
 */
export function discontinuityInTime(y: Numbers, t0: number, bandwidth: number, options: { hacLag?: number; level?: number } = {}): InterruptedTimeSeries & { window: [number, number] } {
  const from = Math.max(0, t0 - bandwidth);
  const to = Math.min(y.length, t0 + bandwidth);
  const result = interruptedTimeSeries(slice(y, from, to), t0 - from, options);
  return { ...result, window: [from, to] };
}

// ═════════════════════════════ różnica w różnicach ═════════════════════════════

/**
 * Różnica w różnicach z czterech liczb (lekcja 11.8).
 * Wzór słowny: efekt = (po − przed w grupie ze zmianą) − (po − przed w grupie bez zmiany).
 * Druga różnica to „co działo się i tak" (sezon, inne wydarzenia) — przy założeniu równoległych trendów.
 */
export function diffInDiffFromMeans(treatedBefore: number, treatedAfter: number, controlBefore: number, controlAfter: number): { effect: number; treatedChange: number; controlChange: number; naiveEffect: number; steps: CalcStep[] } {
  const treatedChange = treatedAfter - treatedBefore;
  const controlChange = controlAfter - controlBefore;
  const effect = treatedChange - controlChange;
  return {
    effect, treatedChange, controlChange, naiveEffect: treatedChange,
    steps: [
      calcStep('treatedChange', 'zmiana w grupie ze zmianą', treatedChange, 'po − przed'),
      calcStep('controlChange', 'zmiana w grupie bez zmiany', controlChange, 'po − przed'),
      calcStep('effect', 'różnica w różnicach', effect, 'zmiana ze zmianą − zmiana bez zmiany'),
    ],
  };
}

export interface DiffInDiff {
  effect: Estimate;
  treatedBefore: number;
  treatedAfter: number;
  controlBefore: number;
  controlAfter: number;
  /** Luka = grupa ze zmianą − grupa bez zmiany, w każdej chwili. */
  gap: Float64Array;
  /** Naiwne przed/po w grupie ze zmianą (bez grupy porównawczej). */
  naive: number;
  steps: CalcStep[];
}

/**
 * Różnica w różnicach z dwóch szeregów (dzień po dniu) — lekcja 11.8.
 * Słownie: luka_t = ze zmianą_t − bez zmiany_t;  efekt = średnia luki po − średnia luki przed
 *   (= ta sama liczba co z czterech średnich). Błąd: regresja luki na [t ≥ t0];
 *   `hacLag` > 0 → Newey–West (luka zwykle ma autokorelację). Przy hacLag = 0 to zwykły test t o równych wariancjach.
 */
export function diffInDiff(treated: Numbers, control: Numbers, t0: number, options: { hacLag?: number; level?: number } = {}): DiffInDiff {
  const n = treated.length;
  if (control.length !== n) throw new Error('diffInDiff: szeregi muszą mieć tę samą długość');
  checkIntervention(n, t0, 2, 'diffInDiff');
  const level = options.level ?? 0.95;
  const gap = Float64Array.from({ length: n }, (_, t) => treated[t] - control[t]);
  const after = Float64Array.from({ length: n }, (_, t) => (t >= t0 ? 1 : 0));
  const fit = linearRegression([after], gap, { names: ['po zmianie'], level });
  const hacLag = options.hacLag ?? 0;
  const cov = hacLag > 0 ? neweyWestCovariance(fit, hacLag) : fit.covariance;
  const effect = makeEstimate(fit.coefficients[1], Math.sqrt(cov[1][1]), fit.dfResidual, level);
  const tb = mean(slice(treated, 0, t0)), ta = mean(slice(treated, t0, n));
  const cb = mean(slice(control, 0, t0)), ca = mean(slice(control, t0, n));
  const four = diffInDiffFromMeans(tb, ta, cb, ca);
  return {
    effect, treatedBefore: tb, treatedAfter: ta, controlBefore: cb, controlAfter: ca, gap, naive: ta - tb,
    steps: [...four.steps, calcStep('standardError', hacLag > 0 ? 'błąd (Newey–West)' : 'błąd', effect.standardError, 'z regresji luki na „po zmianie"')],
  };
}

/**
 * Sprawdzenie równoległych trendów przed zmianą (lekcja 11.8): nachylenie luki w okresie „przed".
 * Słownie: luka_t = ze zmianą_t − bez zmiany_t dla t < t0; dopasuj prostą do luki;
 *   nachylenie ≈ 0 (przedział obejmuje 0) — trendy wyglądają na równoległe; wyraźnie ≠ 0 — różnica w różnicach
 *   pomyli rozjeżdżanie się trendów z efektem. Brak dowodu rozjazdu ≠ dowód równoległości (mała próba!).
 */
export function parallelTrends(treated: Numbers, control: Numbers, t0: number, level = 0.95): { gapSlope: number; lower: number; upper: number; pValue: number; treatedSlope: number; controlSlope: number; steps: CalcStep[] } {
  if (t0 < 3) throw new Error('parallelTrends: potrzeba co najmniej 3 punktów przed zmianą');
  const time = Array.from({ length: t0 }, (_, t) => t);
  const gap = time.map((t) => treated[t] - control[t]);
  const g = simpleRegression(time, gap, level);
  const ts = simpleRegression(time, slice(treated, 0, t0)).slope;
  const cs = simpleRegression(time, slice(control, 0, t0)).slope;
  return {
    gapSlope: g.slope, lower: g.slopeCI[0], upper: g.slopeCI[1], pValue: g.pSlope, treatedSlope: ts, controlSlope: cs,
    steps: [
      calcStep('treatedSlope', 'nachylenie grupy ze zmianą (przed)', ts),
      calcStep('controlSlope', 'nachylenie grupy bez zmiany (przed)', cs),
      calcStep('gapSlope', 'nachylenie luki', g.slope, 'nachylenie ze zmianą − nachylenie bez zmiany'),
      calcStep('pValue', 'wartość p (nachylenie luki = 0)', g.pSlope),
    ],
  };
}

/** Różnica w różnicach z udawaną datą `fakeT0` < t0, policzona tylko na okresie „przed" — powinna dać ≈ 0. */
export function diffInDiffPlacebo(treated: Numbers, control: Numbers, t0: number, fakeT0: number, options: { hacLag?: number; level?: number } = {}): DiffInDiff {
  if (!(fakeT0 < t0)) throw new Error('diffInDiffPlacebo: fałszywa data musi być przed prawdziwą');
  return diffInDiff(slice(treated, 0, t0), slice(control, 0, t0), fakeT0, options);
}

// ═════════════════════════════ syntetyczna grupa porównawcza ═════════════════════════════

export interface SyntheticControl {
  weights: Float64Array;
  synthetic: Float64Array;
  /** Luka = obserwowane − sobowtór. */
  gap: Float64Array;
  /** Pierwiastek ze średniego kwadratu luki przed i po zmianie. */
  preRmspe: number;
  postRmspe: number;
  /** po / przed: duży = po zmianie sobowtór rozjeżdża się z obserwowanym bardziej niż przed. */
  ratio: number;
  averageEffect: number;
  steps: CalcStep[];
}

/**
 * Sobowtór z PODANYCH wag (lekcja 11.9, zadanie „dobierz wagi"): sobowtór_t = suma_j waga_j × dawca_j(t).
 * Zwraca lukę i błąd dopasowania przed zmianą (preRmspe) — im mniejszy, tym lepszy sobowtór.
 */
export function syntheticFit(treated: Numbers, donors: readonly Numbers[], weights: Numbers, t0: number): SyntheticControl {
  const n = treated.length;
  if (donors.length !== weights.length) throw new Error('syntheticFit: liczba wag ≠ liczba dawców');
  for (const d of donors) if (d.length !== n) throw new Error('syntheticFit: dawcy muszą mieć długość szeregu');
  checkIntervention(n, t0, 1, 'syntheticFit');
  const synthetic = new Float64Array(n);
  for (let j = 0; j < donors.length; j++) for (let t = 0; t < n; t++) synthetic[t] += weights[j] * donors[j][t];
  const gap = Float64Array.from({ length: n }, (_, t) => treated[t] - synthetic[t]);
  let pre = 0, post = 0, postSum = 0;
  for (let t = 0; t < t0; t++) pre += gap[t] * gap[t];
  for (let t = t0; t < n; t++) {
    post += gap[t] * gap[t];
    postSum += gap[t];
  }
  const preRmspe = Math.sqrt(pre / t0);
  const postRmspe = Math.sqrt(post / (n - t0));
  const averageEffect = postSum / (n - t0);
  return {
    weights: Float64Array.from(weights as ArrayLike<number>), synthetic, gap, preRmspe, postRmspe, ratio: postRmspe / preRmspe, averageEffect,
    steps: [
      calcStep('weights', 'wagi dawców', Array.from(weights as ArrayLike<number>), 'nieujemne, sumują się do 1'),
      calcStep('preRmspe', 'błąd dopasowania przed', preRmspe, 'pierwiastek ze średniej (obserwowane − sobowtór)² przed zmianą'),
      calcStep('averageEffect', 'średni efekt po', averageEffect, 'średnia (obserwowane − sobowtór) po zmianie'),
      calcStep('ratio', 'stosunek błędów po / przed', postRmspe / preRmspe),
    ],
  };
}

/** Rzut wektora na zbiór wag nieujemnych sumujących się do 1 (sympleks): odejmij wspólny próg, ucinając na zerze. */
function projectToSimplex(v: Float64Array): Float64Array {
  const sorted = Array.from(v).sort((a, b) => b - a);
  let cum = 0, theta = 0;
  for (let i = 0; i < sorted.length; i++) {
    cum += sorted[i];
    const t = (cum - 1) / (i + 1);
    if (sorted[i] - t > 0) theta = t;
  }
  return Float64Array.from(v, (x) => Math.max(0, x - theta));
}

/**
 * Syntetyczna grupa porównawcza (synthetic control), lekcja 11.9.
 * Szukamy wag w_j ≥ 0, suma = 1, dla których sobowtór = suma w_j × dawca_j najlepiej odtwarza szereg
 * leczony PRZED zmianą (najmniejsza suma kwadratów luki). Po zmianie sobowtór gra „świat bez zmiany".
 * Algorytm (czytelny): rzutowany spadek gradientu —
 *   1. gradient = −2 × suma po t < t0 (luka_t × dawca_j(t)),
 *   2. krok w stronę spadku o 1 / L (L = największa wartość własna 2 × D'D, metodą potęgową),
 *   3. rzut z powrotem na wagi nieujemne sumujące się do 1; powtarzaj do zbieżności.
 * Zgodne z scipy.optimize.minimize(SLSQP) z tymi samymi ograniczeniami (wersja „bez zmiennych objaśniających"
 * Abadiego — dopasowujemy same wartości szeregu).
 */
export function syntheticControl(treated: Numbers, donors: readonly Numbers[], t0: number, options: { maxIterations?: number; tolerance?: number } = {}): SyntheticControl & { iterations: number } {
  const J = donors.length;
  if (J < 1) throw new Error('syntheticControl: potrzeba co najmniej jednego dawcy');
  checkIntervention(treated.length, t0, 2, 'syntheticControl');
  const maxIterations = options.maxIterations ?? 50000;
  const tolerance = options.tolerance ?? 1e-13;
  // macierz D'D i wektor D'y z okresu przed
  const DtD: number[][] = Array.from({ length: J }, () => new Array(J).fill(0));
  const Dty = new Float64Array(J);
  for (let t = 0; t < t0; t++) {
    for (let a = 0; a < J; a++) {
      Dty[a] += donors[a][t] * treated[t];
      for (let b = 0; b < J; b++) DtD[a][b] += donors[a][t] * donors[b][t];
    }
  }
  // L = 2 × największa wartość własna D'D (metoda potęgowa)
  let v: Float64Array = new Float64Array(J).fill(1 / Math.sqrt(J));
  let lambda = 0;
  for (let it = 0; it < 100; it++) {
    const next = new Float64Array(J);
    for (let a = 0; a < J; a++) for (let b = 0; b < J; b++) next[a] += DtD[a][b] * v[b];
    let norm = 0;
    for (const x of next) norm += x * x;
    norm = Math.sqrt(norm);
    lambda = norm;
    if (norm === 0) break;
    v = next.map((x) => x / norm);
  }
  const L = 2 * lambda * 1.0001 + 1e-300;
  let w: Float64Array = new Float64Array(J).fill(1 / J);
  let iterations = 0;
  // przyspieszenie Nesterova (FISTA) — ta sama idea, tylko z „rozpędem", żeby nie czekać tysięcy kroków
  let z: Float64Array = w.slice();
  let tMomentum = 1;
  for (let it = 1; it <= maxIterations; it++) {
    iterations = it;
    const grad = new Float64Array(J);
    for (let a = 0; a < J; a++) {
      let s = -Dty[a];
      for (let b = 0; b < J; b++) s += DtD[a][b] * z[b];
      grad[a] = 2 * s;
    }
    const next = projectToSimplex(Float64Array.from(z, (x, a) => x - grad[a] / L));
    const tNext = (1 + Math.sqrt(1 + 4 * tMomentum * tMomentum)) / 2;
    let change = 0;
    for (let a = 0; a < J; a++) change = Math.max(change, Math.abs(next[a] - w[a]));
    z = Float64Array.from(next, (x, a) => x + ((tMomentum - 1) / tNext) * (x - w[a]));
    w = next;
    tMomentum = tNext;
    if (change < tolerance) break;
  }
  return { ...syntheticFit(treated, donors, w, t0), iterations };
}

/**
 * Placebo „w przestrzeni" dla syntetycznej grupy (lekcja 11.9): każdy dawca po kolei udaje leczony szereg,
 * a pozostali dawcy budują mu sobowtóra. Jeśli stosunek błędów po/przed prawdziwego szeregu jest największy,
 * efekt się wyróżnia. p rangowe = (1 + liczba placebo ze stosunkiem ≥ prawdziwego) / (1 + liczba placebo).
 */
export function syntheticControlPlacebo(treated: Numbers, donors: readonly Numbers[], t0: number): { actualRatio: number; placeboRatios: Float64Array; pValue: number } {
  if (donors.length < 2) throw new Error('syntheticControlPlacebo: potrzeba co najmniej 2 dawców');
  const actualRatio = syntheticControl(treated, donors, t0).ratio;
  const placeboRatios = Float64Array.from(donors, (_, j) => syntheticControl(donors[j], donors.filter((__, i) => i !== j), t0).ratio);
  let extreme = 0;
  for (const r of placeboRatios) if (r >= actualRatio) extreme++;
  return { actualRatio, placeboRatios, pValue: (1 + extreme) / (1 + placeboRatios.length) };
}

// ═════════════════════════════ wyrównywanie składu ═════════════════════════════

interface GroupSummary {
  levels: Category[];
  counts: Map<Category, number>;
  means: Map<Category, number>;
  n: number;
}

function summarize(values: Numbers, groups: ArrayLike<Category>): GroupSummary {
  if (values.length !== groups.length) throw new Error('liczba wartości ≠ liczba etykiet grup');
  const sums = new Map<Category, number>();
  const counts = new Map<Category, number>();
  for (let i = 0; i < values.length; i++) {
    sums.set(groups[i], (sums.get(groups[i]) ?? 0) + values[i]);
    counts.set(groups[i], (counts.get(groups[i]) ?? 0) + 1);
  }
  const means = new Map<Category, number>();
  for (const [g, s] of sums) means.set(g, s / counts.get(g)!);
  const levels = [...counts.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { levels, counts, means, n: values.length };
}

export interface GroupRow {
  group: Category;
  shareBefore: number;
  shareAfter: number;
  meanBefore: number;
  meanAfter: number;
}

/**
 * Standaryzacja bezpośrednia (direct standardization), lekcja 11.11: średnia „po" przeliczona na skład „przed".
 * Wzór słowny: średnia po (w składzie przed) = suma po grupach (udział grupy PRZED × średnia grupy PO).
 * Efekt surowy = średnia po − średnia przed; efekt wyrównany = średnia po w składzie przed − średnia przed.
 * Różnica między nimi = ile „zmiany" zrobiła sama zmiana składu (np. więcej słabego sprzętu).
 * Każda grupa z „przed" musi występować w „po".
 */
export function directStandardization(after: Numbers, groupsAfter: ArrayLike<Category>, before: Numbers, groupsBefore: ArrayLike<Category>): { rawBefore: number; rawAfter: number; standardizedAfter: number; rawEffect: number; adjustedEffect: number; rows: GroupRow[]; steps: CalcStep[] } {
  const A = summarize(after, groupsAfter);
  const B = summarize(before, groupsBefore);
  let standardizedAfter = 0;
  const rows: GroupRow[] = [];
  for (const g of B.levels) {
    if (!A.means.has(g)) throw new Error(`directStandardization: grupa ${String(g)} nie występuje w danych „po"`);
    const shareBefore = B.counts.get(g)! / B.n;
    standardizedAfter += shareBefore * A.means.get(g)!;
    rows.push({ group: g, shareBefore, shareAfter: A.counts.get(g)! / A.n, meanBefore: B.means.get(g)!, meanAfter: A.means.get(g)! });
  }
  const rawBefore = mean(before);
  const rawAfter = mean(after);
  return {
    rawBefore, rawAfter, standardizedAfter, rawEffect: rawAfter - rawBefore, adjustedEffect: standardizedAfter - rawBefore, rows,
    steps: [
      calcStep('rawEffect', 'efekt surowy', rawAfter - rawBefore, 'średnia po − średnia przed'),
      calcStep('standardizedAfter', 'średnia po w składzie przed', standardizedAfter, 'suma (udział grupy przed × średnia grupy po)'),
      calcStep('adjustedEffect', 'efekt po wyrównaniu składu', standardizedAfter - rawBefore, 'średnia po w składzie przed − średnia przed'),
    ],
  };
}

/**
 * Rozkład zmiany średniej na dwa składniki (Kitagawa), lekcja 11.12 — wodospad.
 * Dla każdej grupy:
 *   składnik „skład" = (udział po − udział przed) × (średnia przed + średnia po) / 2,
 *   składnik „wewnątrz" = (średnia po − średnia przed) × (udział przed + udział po) / 2.
 * Suma wszystkich składników = średnia po − średnia przed (dokładnie). Grupy muszą występować w obu okresach.
 */
export function compositionDecomposition(before: Numbers, groupsBefore: ArrayLike<Category>, after: Numbers, groupsAfter: ArrayLike<Category>): { totalChange: number; composition: number; within: number; rows: (GroupRow & { compositionPart: number; withinPart: number })[]; steps: CalcStep[] } {
  const A = summarize(after, groupsAfter);
  const B = summarize(before, groupsBefore);
  const levels = [...new Set([...A.levels, ...B.levels])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  let composition = 0, within = 0;
  const rows = levels.map((g) => {
    if (!A.means.has(g) || !B.means.has(g)) throw new Error(`compositionDecomposition: grupa ${String(g)} musi występować przed i po`);
    const sb = B.counts.get(g)! / B.n, sa = A.counts.get(g)! / A.n;
    const mb = B.means.get(g)!, ma = A.means.get(g)!;
    const compositionPart = (sa - sb) * ((mb + ma) / 2);
    const withinPart = (ma - mb) * ((sb + sa) / 2);
    composition += compositionPart;
    within += withinPart;
    return { group: g, shareBefore: sb, shareAfter: sa, meanBefore: mb, meanAfter: ma, compositionPart, withinPart };
  });
  const totalChange = mean(after) - mean(before);
  return {
    totalChange, composition, within, rows,
    steps: [
      calcStep('totalChange', 'zmiana średniej', totalChange, 'średnia po − średnia przed'),
      calcStep('composition', 'część z „innego składu"', composition, 'suma (zmiana udziału × przeciętna średnia grupy)'),
      calcStep('within', 'część „wewnątrz grup"', within, 'suma (zmiana średniej grupy × przeciętny udział)'),
    ],
  };
}

/**
 * Ważenie odwrotnością szansy przynależności (inverse probability weighting, IPW), lekcja 11.11.
 * „Leczeni" (treated = 1) to np. sesje po zmianie, „nieleczeni" — przed. Szansa przynależności e(x) = szansa,
 * że jednostka o cechach x jest „leczona":
 *   strata podane → e = odsetek leczonych w warstwie (np. klasie sprzętu);
 *   covariates podane → e z regresji logistycznej na te zmienne.
 * Wagi: leczeni 1 / e, nieleczeni 1 / (1 − e) — obie grupy przeważone do składu CAŁOŚCI.
 * Efekt (wersja Hájka, wagi normowane) = średnia ważona y leczonych − średnia ważona y nieleczonych.
 * Przy warstwach daje to samo, co standaryzacja do składu całości. Błąd: przybliżenie
 * pierwiastek z (suma w² (y − średnia ważona)² / (suma w)²) w każdej grupie (bez niepewności e) — normalny.
 */
export function inverseProbabilityWeighting(outcomes: Numbers, treated: ArrayLike<number | boolean>, options: { strata?: ArrayLike<Category>; covariates?: readonly Numbers[]; level?: number }): { effect: Estimate; rawDifference: number; propensity: Float64Array; weights: Float64Array; treatedMean: number; controlMean: number; steps: CalcStep[] } {
  const n = outcomes.length;
  const level = options.level ?? 0.95;
  const T = Float64Array.from(treated as ArrayLike<number | boolean>, (v) => (v === true || v === 1 ? 1 : 0));
  if (T.length !== n) throw new Error('inverseProbabilityWeighting: różne długości');
  let propensity: Float64Array;
  if (options.strata) {
    const s = summarize(T, options.strata);
    propensity = Float64Array.from(options.strata as ArrayLike<Category>, (g) => s.means.get(g)!);
  } else if (options.covariates) {
    propensity = logisticRegression(options.covariates, T).fitted;
  } else throw new Error('inverseProbabilityWeighting: podaj strata albo covariates');
  for (const e of propensity) if (!(e > 0 && e < 1)) throw new Error('inverseProbabilityWeighting: w którejś warstwie są tylko leczeni albo tylko nieleczeni (brak nakładania się)');
  const weights = Float64Array.from({ length: n }, (_, i) => (T[i] === 1 ? 1 / propensity[i] : 1 / (1 - propensity[i])));
  const weightedMeanAndVar = (flag: number) => {
    let sw = 0, swy = 0;
    for (let i = 0; i < n; i++) if (T[i] === flag) { sw += weights[i]; swy += weights[i] * outcomes[i]; }
    const m = swy / sw;
    let v = 0;
    for (let i = 0; i < n; i++) if (T[i] === flag) v += weights[i] ** 2 * (outcomes[i] - m) ** 2;
    return { m, v: v / (sw * sw) };
  };
  const t = weightedMeanAndVar(1);
  const c = weightedMeanAndVar(0);
  let rt = 0, nt = 0, rc = 0, nc = 0;
  for (let i = 0; i < n; i++) {
    if (T[i] === 1) { rt += outcomes[i]; nt++; } else { rc += outcomes[i]; nc++; }
  }
  const rawDifference = rt / nt - rc / nc;
  const effect = makeEstimate(t.m - c.m, Math.sqrt(t.v + c.v), Infinity, level);
  return {
    effect, rawDifference, propensity, weights, treatedMean: t.m, controlMean: c.m,
    steps: [
      calcStep('rawDifference', 'różnica surowa', rawDifference, 'średnia leczonych − średnia nieleczonych'),
      calcStep('treatedMean', 'ważona średnia leczonych', t.m, 'suma (y / e) / suma (1 / e)'),
      calcStep('controlMean', 'ważona średnia nieleczonych', c.m, 'suma (y / (1 − e)) / suma (1 / (1 − e))'),
      calcStep('effect', 'efekt po ważeniu', t.m - c.m, 'ważona średnia leczonych − ważona średnia nieleczonych'),
    ],
  };
}

/**
 * Dopasowanie par (nearest-neighbour matching), lekcja 11.11: każdej jednostce „ze zmianą" szukamy najbliższej
 * jednostki „bez zmiany" (ze zwracaniem — ta sama może posłużyć kilka razy).
 * Odległość = pierwiastek z sumy ((różnica zmiennej / odchylenie tej zmiennej w obu grupach razem)²).
 * Efekt w grupie ze zmianą (ATT) = średnia (y jednostki − y jej pary). Pary dalsze niż `caliper` (w odchyleniach) odrzucamy.
 * Błąd: odchylenie różnic / pierwiastek z liczby par (przybliżenie, ignoruje powtórne użycie par).
 */
export function nearestNeighborMatching(treatedColumns: readonly Numbers[], treatedOutcome: Numbers, controlColumns: readonly Numbers[], controlOutcome: Numbers, options: { caliper?: number; level?: number } = {}): { effect: Estimate; pairs: [number, number][]; unmatched: number[]; rawDifference: number; steps: CalcStep[] } {
  const level = options.level ?? 0.95;
  const caliper = options.caliper ?? Infinity;
  const p = treatedColumns.length;
  if (p !== controlColumns.length || p === 0) throw new Error('nearestNeighborMatching: ta sama, niezerowa liczba zmiennych w obu grupach');
  const nt = treatedOutcome.length;
  const nc = controlOutcome.length;
  const scale = treatedColumns.map((col, j) => Math.sqrt(variance([...Array.from(col as ArrayLike<number>), ...Array.from(controlColumns[j] as ArrayLike<number>)])) || 1);
  const pairs: [number, number][] = [];
  const unmatched: number[] = [];
  const diffs: number[] = [];
  for (let i = 0; i < nt; i++) {
    let best = -1, bestDist = Infinity;
    for (let c = 0; c < nc; c++) {
      let d = 0;
      for (let j = 0; j < p; j++) d += ((treatedColumns[j][i] - controlColumns[j][c]) / scale[j]) ** 2;
      if (d < bestDist) { bestDist = d; best = c; }
    }
    if (Math.sqrt(bestDist) <= caliper) {
      pairs.push([i, best]);
      diffs.push(treatedOutcome[i] - controlOutcome[best]);
    } else unmatched.push(i);
  }
  if (diffs.length < 2) throw new Error('nearestNeighborMatching: za mało dopasowanych par');
  const effect = makeEstimate(mean(diffs), Math.sqrt(variance(diffs) / diffs.length), Infinity, level);
  const rawDifference = mean(treatedOutcome) - mean(controlOutcome);
  return {
    effect, pairs, unmatched, rawDifference,
    steps: [
      calcStep('rawDifference', 'różnica surowa', rawDifference, 'średnia ze zmianą − średnia bez zmiany'),
      calcStep('pairs', 'liczba par', pairs.length),
      calcStep('effect', 'efekt z par', effect.estimate, 'średnia (y jednostki − y jej najbliższej pary)'),
    ],
  };
}

// ═════════════════════════════ pary i CUPED ═════════════════════════════

/**
 * Te same jednostki przed i po (lekcja 11.13): przedział z par obok przedziału „jak dwie niezależne grupy".
 * Wzór słowny: różnica jednostki = po − przed;  przedział z par = średnia różnic ± t(n − 1) × odchylenie różnic / √n;
 *   wariancja różnicy = wariancja przed + wariancja po − 2 × kowariancja — im silniej powiązane, tym węższy przedział.
 * `widthRatio` = szerokość z par / szerokość Welcha.
 */
export function pairedComparison(before: Numbers, after: Numbers, level = 0.95): { paired: Estimate; unpaired: Estimate; correlation: number; widthRatio: number; steps: CalcStep[] } {
  const n = before.length;
  if (after.length !== n || n < 3) throw new Error('pairedComparison: ta sama liczba par, co najmniej 3');
  const diffs = Float64Array.from({ length: n }, (_, i) => after[i] - before[i]);
  const paired = makeEstimate(mean(diffs), Math.sqrt(variance(diffs) / n), n - 1, level);
  const unpaired = welch(before, after, level);
  const correlation = pearson(before, after);
  const widthRatio = (paired.upper - paired.lower) / (unpaired.upper - unpaired.lower);
  return {
    paired, unpaired, correlation, widthRatio,
    steps: [
      calcStep('meanDiff', 'średnia różnica', paired.estimate, 'średnia (po − przed) dla każdej jednostki'),
      calcStep('correlation', 'korelacja przed–po', correlation),
      calcStep('pairedSe', 'błąd z par', paired.standardError, 'odchylenie różnic / pierwiastek z n'),
      calcStep('unpairedSe', 'błąd jak dla niezależnych', unpaired.standardError, 'pierwiastek z (wariancja przed / n + wariancja po / n)'),
      calcStep('widthRatio', 'szerokość z par / bez par', widthRatio),
    ],
  };
}

/**
 * CUPED (korekta pomiarem sprzed zmiany), lekcja 11.13.
 * Wzór słowny: θ = kowariancja(y, x) / wariancja(x);  y skorygowane = y − θ × (x − średnia x).
 * Średnia się nie zmienia, rozrzut spada o czynnik (1 − korelacja²): `varianceReduction` = korelacja².
 */
export function cupedAdjust(y: Numbers, x: Numbers): { theta: number; adjusted: Float64Array; varianceReduction: number } {
  if (y.length !== x.length) throw new Error('cupedAdjust: różne długości');
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < y.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
  }
  const theta = sxy / sxx;
  const adjusted = Float64Array.from({ length: y.length }, (_, i) => y[i] - theta * (x[i] - mx));
  const r = pearson(y, x);
  return { theta, adjusted, varianceReduction: r * r };
}

/**
 * Różnica średnich B − A surowa i po CUPED (lekcja 11.13). θ liczone ze WSPÓLNYCH danych obu grup
 * (y i x z obu razem), korekta wokół wspólnej średniej x. Przedziały Welcha; `widthRatio` = po CUPED / surowy.
 */
export function cupedDiffMeans(yA: Numbers, xA: Numbers, yB: Numbers, xB: Numbers, level = 0.95): { raw: Estimate; adjusted: Estimate; theta: number; widthRatio: number; steps: CalcStep[] } {
  const allY = [...Array.from(yA as ArrayLike<number>), ...Array.from(yB as ArrayLike<number>)];
  const allX = [...Array.from(xA as ArrayLike<number>), ...Array.from(xB as ArrayLike<number>)];
  const { theta, adjusted } = cupedAdjust(allY, allX);
  const adjA = adjusted.subarray(0, yA.length);
  const adjB = adjusted.subarray(yA.length);
  const raw = welch(yA, yB, level);
  const adj = welch(adjA, adjB, level);
  const widthRatio = (adj.upper - adj.lower) / (raw.upper - raw.lower);
  return {
    raw, adjusted: adj, theta, widthRatio,
    steps: [
      calcStep('theta', 'θ', theta, 'kowariancja(y, x) / wariancja(x) — z obu grup razem'),
      calcStep('rawDiff', 'różnica surowa', raw.estimate),
      calcStep('adjustedDiff', 'różnica po CUPED', adj.estimate, 'różnica średnich y − θ × (x − średnia x)'),
      calcStep('widthRatio', 'szerokość przedziału po / przed korektą', widthRatio),
    ],
  };
}

// ═════════════════════════════ regresja do średniej ═════════════════════════════

/**
 * Oczekiwany drugi pomiar bez żadnej interwencji (lekcje 9.7, 11.4).
 * Wzór słowny: oczekiwany drugi = środek + rzetelność × (pierwszy − środek),
 *   rzetelność = rozrzut prawdziwych wartości / (rozrzut prawdziwych + rozrzut szumu) (0…1) —
 *   im więcej szumu w pomiarze, tym mocniej skrajny wynik „wraca" do środka.
 */
export function regressionToMeanExpected(first: Numbers, reliability: number, center: number): Float64Array {
  if (!(reliability >= 0 && reliability <= 1)) throw new Error('regressionToMeanExpected: rzetelność z zakresu 0…1');
  return Float64Array.from(first as ArrayLike<number>, (v) => center + reliability * (v - center));
}

/**
 * „Naprawiamy" skrajne jednostki i nic nie robimy (lekcja 9.7): wybieramy `count` jednostek z najniższym
 * (which = 'lowest') albo najwyższym pierwszym pomiarem i patrzymy na ich drugi pomiar.
 * Słownie:
 *   pozorna poprawa = średnia drugiego pomiaru wybranych − średnia pierwszego pomiaru wybranych,
 *   rzetelność = korelacja pierwszego i drugiego pomiaru wszystkich jednostek,
 *   przewidywana z samego przypadku = (1 − rzetelność) × (średnia wszystkich − średnia pierwszego pomiaru wybranych)
 *   (przy założeniu, że średnia i rozrzut nie zmieniły się między pomiarami).
 */
export function selectAndRemeasure(first: Numbers, second: Numbers, count: number, which: 'lowest' | 'highest' = 'lowest'): { selected: number[]; meanFirst: number; meanSecond: number; apparentChange: number; reliability: number; expectedFromChance: number; steps: CalcStep[] } {
  const n = first.length;
  if (second.length !== n) throw new Error('selectAndRemeasure: różne długości');
  if (!Number.isInteger(count) || count < 1 || count >= n) throw new Error('selectAndRemeasure: liczba wybranych z zakresu 1…n − 1');
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (which === 'lowest' ? first[a] - first[b] : first[b] - first[a]) || a - b);
  const selected = order.slice(0, count);
  const meanFirst = mean(selected.map((i) => first[i]));
  const meanSecond = mean(selected.map((i) => second[i]));
  const reliability = pearson(first, second);
  const overall = mean(first);
  const expectedFromChance = (1 - reliability) * (overall - meanFirst);
  return {
    selected, meanFirst, meanSecond, apparentChange: meanSecond - meanFirst, reliability, expectedFromChance,
    steps: [
      calcStep('meanFirst', 'średnia wybranych w 1. pomiarze', meanFirst),
      calcStep('meanSecond', 'średnia wybranych w 2. pomiarze', meanSecond),
      calcStep('apparentChange', 'pozorna poprawa', meanSecond - meanFirst, '2. pomiar − 1. pomiar wybranych'),
      calcStep('reliability', 'rzetelność pomiaru', reliability, 'korelacja 1. i 2. pomiaru wszystkich'),
      calcStep('expectedFromChance', 'poprawa z samego przypadku', expectedFromChance, '(1 − rzetelność) × (średnia wszystkich − średnia wybranych)'),
    ],
  };
}

// ═════════════════════════════ sprawdziany wiarygodności ═════════════════════════════

/** Wartość p z miejsca prawdziwego wyniku wśród placebo: (1 + liczba |placebo| ≥ |prawdziwy|) / (1 + liczba placebo). */
export function rankPValue(actual: number, placebos: Numbers): number {
  let extreme = 0;
  for (let i = 0; i < placebos.length; i++) if (Math.abs(placebos[i]) >= Math.abs(actual) - 1e-12 * Math.abs(actual)) extreme++;
  return (1 + extreme) / (1 + placebos.length);
}

/**
 * Test „A/A w czasie" (lekcja 11.6): szereg BEZ żadnej zmiany dzielimy w losowej dacie na „przed" i „po"
 * i robimy naiwny test t (Welcha) różnicy średnich. Przy trendzie, rytmie albo autokorelacji „istotnych"
 * wyników jest dużo więcej niż alfa (5%) — to odsetek fałszywych alarmów naiwnego porównania.
 * Data losowana jednostajnie z minSegment…n − minSegment. Wynik: odsetek p < alfa i wszystkie wartości p.
 * Wydajność: jedno losowanie = jedno przejście po szeregu (sumy narastające) — 10 000 losowań na 1000 punktach to ułamek sekundy.
 */
export function naiveBeforeAfterFalseAlarms(series: Numbers, rng: Rng, options: { simulations?: number; minSegment?: number; alpha?: number } = {}): { falseAlarmRate: number; pValues: Float64Array; splits: Int32Array; alpha: number } {
  const n = series.length;
  const simulations = options.simulations ?? 2000;
  const minSegment = options.minSegment ?? Math.max(2, Math.floor(n / 10));
  const alpha = options.alpha ?? 0.05;
  if (n < 2 * minSegment) throw new Error('naiveBeforeAfterFalseAlarms: szereg za krótki');
  const cs = new Float64Array(n + 1);
  const cs2 = new Float64Array(n + 1);
  const m0 = mean(series);
  for (let t = 0; t < n; t++) {
    cs[t + 1] = cs[t] + (series[t] - m0);
    cs2[t + 1] = cs2[t] + (series[t] - m0) ** 2;
  }
  const pValues = new Float64Array(simulations);
  const splits = new Int32Array(simulations);
  let hits = 0;
  for (let s = 0; s < simulations; s++) {
    const tau = rng.int(minSegment, n - minSegment);
    splits[s] = tau;
    const n1 = tau, n2 = n - tau;
    const m1 = cs[tau] / n1, m2 = (cs[n] - cs[tau]) / n2;
    const v1 = (cs2[tau] - n1 * m1 * m1) / (n1 - 1);
    const v2 = (cs2[n] - cs2[tau] - n2 * m2 * m2) / (n2 - 1);
    const se2a = v1 / n1, se2b = v2 / n2;
    const tStat = (m2 - m1) / Math.sqrt(se2a + se2b);
    const df = (se2a + se2b) ** 2 / ((se2a * se2a) / (n1 - 1) + (se2b * se2b) / (n2 - 1));
    const p = 2 * tSf(Math.abs(tStat), df);
    pValues[s] = p;
    if (p < alpha) hits++;
  }
  return { falseAlarmRate: hits / simulations, pValues, splits, alpha };
}

/**
 * Metryki, które nie powinny drgnąć (lekcja 11.14): ten sam przerwany szereg czasowy na każdej z nich.
 * Wyraźny „skok" metryki niezwiązanej ze zmianą = coś innego wydarzyło się w tym czasie (albo zmienił się pomiar).
 */
export function placeboOutcomes(outcomes: Record<string, Numbers>, t0: number, options: { seasonPeriod?: number; hacLag?: number; level?: number } = {}): { name: string; levelChange: number; lower: number; upper: number; pValue: number }[] {
  return Object.entries(outcomes).map(([name, y]) => {
    const r = interruptedTimeSeries(y, t0, options).levelChange;
    return { name, levelChange: r.estimate, lower: r.lower, upper: r.upper, pValue: r.pValue };
  });
}

/**
 * Wrażliwość na długość okna (lekcja 11.14): dla każdej długości w porównujemy w punktów tuż przed zmianą
 * z w punktami tuż po (różnica średnich, Welch). Efekt stabilny przy różnych oknach — dobrze; zmieniający
 * znak albo rosnący z oknem — podejrzany (trend, sezon, efekt nowości).
 */
export function windowSensitivity(y: Numbers, t0: number, windows: readonly number[], level = 0.95): { window: number; effect: number; lower: number; upper: number; pValue: number }[] {
  return windows.map((w) => {
    if (!(Number.isInteger(w) && w >= 2 && t0 - w >= 0 && t0 + w <= y.length)) throw new Error(`windowSensitivity: okno ${w} nie mieści się w danych`);
    const e = welch(slice(y, t0 - w, t0), slice(y, t0, t0 + w), level);
    return { window: w, effect: e.estimate, lower: e.lower, upper: e.upper, pValue: e.pValue };
  });
}

/**
 * Zależność dawka–efekt (lekcja 11.14): przy stopniowym wdrożeniu efekt powinien rosnąć z odsetkiem objętych.
 * Prosta efekt = a + b × dawka; b > 0 z przedziałem nad zerem wspiera przyczynowość (kryterium Bradforda Hilla).
 */
export function doseResponse(exposure: Numbers, effects: Numbers, level = 0.95): { slope: number; lower: number; upper: number; pValue: number; intercept: number } {
  const fit = simpleRegression(exposure, effects, level);
  return { slope: fit.slope, lower: fit.slopeCI[0], upper: fit.slopeCI[1], pValue: fit.pSlope, intercept: fit.intercept };
}

// ═════════════════════════════ wrażliwość i instrumenty ═════════════════════════════

/**
 * Wartość E (E-value, VanderWeele i Ding 2017), lekcja 11.14: jak silnie ukryty czynnik musiałby być związany
 * i z „leczeniem", i z wynikiem (iloraz ryzyk), żeby w całości wyjaśnić obserwowany iloraz.
 * Wzór słowny (dla ilorazu < 1 najpierw bierzemy odwrotność): E = iloraz + pierwiastek z (iloraz × (iloraz − 1)).
 * Dla przedziału: E liczone z granicy bliższej 1; jeśli przedział obejmuje 1, E = 1.
 */
export function eValue(ratio: number, lower?: number, upper?: number): { point: number; interval: number } {
  if (!(ratio > 0)) throw new Error('eValue: iloraz musi być dodatni');
  const e = (rr: number) => {
    const r = rr < 1 ? 1 / rr : rr;
    return r + Math.sqrt(r * (r - 1));
  };
  let interval = NaN;
  if (lower !== undefined && upper !== undefined) {
    if (lower <= 1 && upper >= 1) interval = 1;
    else interval = e(ratio >= 1 ? lower : upper);
  }
  return { point: e(ratio), interval };
}

/**
 * Obciążenie przez pominiętą zmienną (lekcja 11.14), wersja „na palcach".
 * Wzór słowny: obciążenie = siła (o ile ukryty czynnik zmienia wynik na jednostkę) × nierównowaga
 *   (o ile czynnik różni się między „po" a „przed");  efekt poprawiony = efekt − obciążenie.
 * Siatka (gammas × deltas) do mapy „gdzie wniosek się odwraca". `nullifyingBias` = obciążenie, przy którym
 * dolna granica przedziału (dla efektu > 0) dotyka zera = efekt − kwantyl × błąd.
 */
export function omittedVariableBias(estimate: number, standardError: number, gammas: Numbers, deltas: Numbers, level = 0.95): { adjusted: Float64Array[]; nullifyingBias: number; explainingBias: number } {
  checkLevel(level, 'omittedVariableBias');
  const z = normalQuantile(0.5 + level / 2);
  const adjusted = Array.from(gammas as ArrayLike<number>, (g) => Float64Array.from(deltas as ArrayLike<number>, (d) => estimate - g * d));
  const sign = estimate >= 0 ? 1 : -1;
  return { adjusted, nullifyingBias: sign * (Math.abs(estimate) - z * standardError), explainingBias: estimate };
}

/**
 * Zmienna instrumentalna (lekcja 11.16): estymator Walda / dwustopniowe najmniejsze kwadraty z jednym instrumentem.
 * Instrument z wpływa na „leczenie" x, a na wynik y tylko przez x.
 * Wzór słowny: efekt = kowariancja(z, y) / kowariancja(z, x)
 *   (= wpływ z na y / wpływ z na x — ile zmiany y przypada na jednostkę zmiany x wywołaną przez instrument).
 * Błąd: reszty u = y − a − efekt × x;  σ² = suma u² / (n − 2);
 *   błąd = σ × pierwiastek z (suma (z − średnia z)²) / |suma (z − średnia z)(x − średnia x)|.
 * Siła instrumentu: F pierwszego stopnia (regresja x na z); < 10 — instrument słaby, wynik niewiarygodny.
 */
export function instrumentalVariableWald(y: Numbers, treatment: Numbers, instrument: Numbers, level = 0.95): { effect: Estimate; firstStageF: number; ols: number; steps: CalcStep[] } {
  const n = y.length;
  if (treatment.length !== n || instrument.length !== n || n < 4) throw new Error('instrumentalVariableWald: równe długości, co najmniej 4 punkty');
  const mz = mean(instrument), mx = mean(treatment), my = mean(y);
  let szy = 0, szx = 0, szz = 0;
  for (let i = 0; i < n; i++) {
    szy += (instrument[i] - mz) * (y[i] - my);
    szx += (instrument[i] - mz) * (treatment[i] - mx);
    szz += (instrument[i] - mz) ** 2;
  }
  const beta = szy / szx;
  const alpha = my - beta * mx;
  let su = 0;
  for (let i = 0; i < n; i++) su += (y[i] - alpha - beta * treatment[i]) ** 2;
  const sigma = Math.sqrt(su / (n - 2));
  const se = (sigma * Math.sqrt(szz)) / Math.abs(szx);
  const first = simpleRegression(instrument, treatment);
  const firstStageF = first.tSlope ** 2;
  const ols = simpleRegression(treatment, y).slope;
  return {
    effect: makeEstimate(beta, se, n - 2, level), firstStageF, ols,
    steps: [
      calcStep('reducedForm', 'wpływ instrumentu na wynik', szy / szz, 'kowariancja(z, y) / wariancja(z)'),
      calcStep('firstStage', 'wpływ instrumentu na leczenie', szx / szz, 'kowariancja(z, x) / wariancja(z)'),
      calcStep('effect', 'efekt (Wald)', beta, 'wpływ na wynik / wpływ na leczenie'),
      calcStep('firstStageF', 'F pierwszego stopnia', firstStageF, 't² nachylenia x na z; < 10 = instrument słaby'),
      calcStep('ols', 'zwykła regresja y na x (dla porównania)', ols),
    ],
  };
}
