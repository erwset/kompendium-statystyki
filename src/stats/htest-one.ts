/**
 * Katalog testów, część 8.A (jedna próba kontra wartość odniesienia) i 8.C (pary: te same jednostki przed i po).
 *
 * SPIS FUNKCJI
 * ── A. Jedna próba ──
 *   zTest(xs, reference, sigma, alternative?, level?)         z: średnia kontra norma przy ZNANYM odchyleniu
 *   oneSampleTTest(xs, reference?, alternative?, level?)      t dla jednej próby: odchylenie szacowane z próby
 *   signTest(xs, reference?, alternative?, level?)            znaków: ile wartości powyżej normy (mediana), rzuty monetą
 *   wilcoxonSignedRank(xs, reference?, options?)              Wilcoxona rangowanych znaków (+ estymator Hodgesa–Lehmanna)
 *   wilcoxonExactCounts(n)                                    rozkład dokładny sumy rang dodatnich (liczby układów)
 *   binomialTest(successes, n, p0?, alternative?, level?)     dwumianowy dokładny: odsetek kontra zakładany
 *   proportionZTest(successes, n, p0?, alternative?, level?)  z dla odsetka (przybliżenie dzwonem)
 *   poissonRateTest(events, exposure, rate0, alternative?, level?)  tempo zdarzeń kontra norma (Poisson, dokładny)
 *   varianceChiSquareTest(xs, sigma0, alternative?, level?)   chi-kwadrat dla wariancji: rozrzut kontra norma
 * ── C. Pary ──
 *   pairedTTest(before, after, alternative?, level?)          t dla par = t dla jednej próby na różnicach (po − przed)
 *   pairedWilcoxon(before, after, options?)                   Wilcoxon na różnicach
 *   pairedSignTest(before, after, alternative?)               ilu się poprawiło, ilu pogorszyło
 *   signFlipTest(diffs, options)                              permutacyjny dla par / jednej próby: losowe odwracanie znaków
 *   pairedPermutationTest(before, after, options)             to samo na różnicach po − przed
 *   mcNemarTest(table, options?)                              McNemara: tak/nie przed i po — liczą się tylko zmiany stanu
 *
 * ODPOWIEDNIKI SYMULACYJNE: z, t, Wilcoxon, znaków → signFlipTest (odwracanie znaków, ten sam zbiór danych);
 * przedział średniej / wariancji z bootstrapu → `bootstrap(xs, mean | variance, …)` z estimate.ts.
 *
 * ZGODNOŚĆ ZE SCIPY (tests/stats/htest-one.test.ts, wartości z tests/fixtures/generate_htest.py):
 *   oneSampleTTest = scipy.stats.ttest_1samp; signTest/binomialTest = scipy.stats.binomtest (dwustronnie: suma
 *   szans nie większych niż zaobserwowana, z tolerancją 1e-7 jak w scipy); wilcoxonSignedRank = scipy.stats.wilcoxon
 *   (zero_method='wilcox', method 'exact' / 'asymptotic'). ODSTĘPSTWO: zawsze zwracamy sumę rang DODATNICH (W+);
 *   scipy dla testu dwustronnego zwraca min(W+, W−) — wartość p ta sama. pairedTTest(before, after) =
 *   scipy.stats.ttest_rel(after, before). McNemar jak statsmodels (exact: 2 × ogon dwumianowy; inaczej chi² z poprawką).
 *   zTest, proportionZTest, poissonRateTest, varianceChiSquareTest — scipy ich nie ma; wzorzec ze wzorów na scipy.stats.
 * ODSTĘPSTWA: przedział binomialTest (proportionCI z estimate.ts) jest zawsze dwustronny z α/2 po każdej stronie — scipy
 *   proportion_ci daje przedział jednostronny dla testu jednostronnego, a przy 0 lub n sukcesach całe α po jednej stronie.
 *   McNemar chi² z poprawką: (|b − c| − 1) nie schodzi poniżej 0 (przy b = c wynik 0, p = 1); statsmodels liczy wtedy 1/(b + c).
 */

import { proportionCI, rateCI } from './estimate';
import {
  binomialCdf, binomialPmf, binomialSf, chi2Cdf, chi2Quantile, chi2Sf, normalQuantile, poissonCdf, poissonPmf, poissonSf, tQuantile,
} from './dist';
import { median } from './describe';
import { countExtreme, tieTolerance } from './permutation';
import type { Rng } from './rng';
import {
  checkAlternative, checkLevel, emptyResult, makeResult, meanAndVariance, pValueFromTails, pValueNormal, pValueT, step, tieCorrectionSum,
  tieGroups, toArray, type Alternative, type TestResult,
} from './htest-core';
import { cohensDOneSample, cohensH } from './htest-effect';

// ═════════════════════════════ z i t ═════════════════════════════

/**
 * Test z (znane odchylenie σ) — „szkolny" wstęp do testu t.
 *   błąd standardowy = σ / pierwiastek(n),
 *   z = (średnia − wartość odniesienia) / błąd standardowy,
 *   wartość p z dzwonu standardowego. Przedział: średnia ± kwantyl z × błąd.
 */
export function zTest(xs: ArrayLike<number>, reference: number, sigma: number, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'zTest');
  checkLevel(level, 'zTest');
  if (!(sigma > 0)) throw new Error(`zTest: znane odchylenie musi być dodatnie, dostałem ${sigma}`);
  const data = toArray(xs, 'zTest');
  if (data.length < 1) return emptyResult('z', 'test z', 'z', 'Brak danych.', alternative);
  const { n, mean } = meanAndVariance(data);
  const se = sigma / Math.sqrt(n);
  const zValue = (mean - reference) / se;
  const q = normalQuantile((1 + level) / 2);
  return makeResult({
    test: 'z', name: 'test z (znane odchylenie)', statistic: zValue, statisticName: 'z', pValue: pValueNormal(zValue, alternative), alternative,
    estimate: mean - reference, ci: { lower: mean - q * se, upper: mean + q * se, level }, method: 'exact',
    effects: [{ key: 'cohensD', name: 'd Cohena', value: (mean - reference) / sigma }],
    steps: [
      step('n', 'liczebność', n), step('mean', 'średnia', mean, 'suma / liczebność'),
      step('difference', 'różnica od normy', mean - reference, 'średnia − wartość odniesienia'),
      step('standardError', 'błąd standardowy', se, 'znane odchylenie / pierwiastek z liczebności'),
      step('z', 'z', zValue, 'różnica / błąd standardowy'),
    ],
  });
}

/**
 * Test t dla jednej próby (scipy.stats.ttest_1samp):
 *   odchylenie s z próby (dzielnik n − 1), błąd standardowy = s / pierwiastek(n),
 *   t = (średnia − wartość odniesienia) / błąd standardowy, df = n − 1.
 * Przedział: średnia ± kwantyl t(df) × błąd. Wielkość efektu: d = (średnia − odniesienie) / s.
 */
export function oneSampleTTest(xs: ArrayLike<number>, reference = 0, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'oneSampleTTest');
  checkLevel(level, 'oneSampleTTest');
  const data = toArray(xs, 'oneSampleTTest');
  if (data.length < 2) return emptyResult('t-one-sample', 't dla jednej próby', 't', 'Potrzeba co najmniej 2 wartości.', alternative);
  const { n, mean, variance } = meanAndVariance(data);
  const s = Math.sqrt(variance);
  const se = s / Math.sqrt(n);
  const t = (mean - reference) / se;
  const df = n - 1;
  const q = tQuantile((1 + level) / 2, df);
  const warnings: string[] = [];
  if (n < 15) warnings.push('Mała próba: test t zakłada, że średnia ma rozkład bliski normalnemu — przy skośnych danych sprawdź wynik testem permutacyjnym.');
  if (s === 0) warnings.push('Wszystkie wartości są równe — odchylenie wynosi 0, test nie ma sensu.');
  return makeResult({
    test: 't-one-sample', name: 't dla jednej próby', statistic: t, statisticName: 't', df, pValue: pValueT(t, df, alternative), alternative,
    estimate: mean - reference, ci: { lower: mean - q * se, upper: mean + q * se, level }, method: 'exact',
    effects: [cohensDOneSample(data, reference, level)], warnings,
    steps: [
      step('n', 'liczebność', n), step('mean', 'średnia', mean, 'suma / liczebność'),
      step('sd', 'odchylenie standardowe', s, 'pierwiastek(suma kwadratów odchyleń / (liczebność − 1))'),
      step('standardError', 'błąd standardowy', se, 'odchylenie / pierwiastek z liczebności'),
      step('difference', 'różnica od normy', mean - reference, 'średnia − wartość odniesienia'),
      step('t', 't', t, 'różnica / błąd standardowy'), step('df', 'stopnie swobody', df, 'liczebność − 1'),
    ],
  });
}

// ═════════════════════════════ dokładne testy dwustronne „sumy mniej prawdopodobnych" ═════════════════════════════

/**
 * Dwustronna wartość p metodą „sumy wyników nie bardziej prawdopodobnych niż zaobserwowany" (jak scipy.binomtest
 * i R binom.test / poisson.test): p = suma szans wszystkich wyników k', dla których szansa(k') ≤ szansa(k) × (1 + 1e-7).
 * Po drugiej stronie środka szanse maleją monotonicznie, więc szukamy granicy wyszukiwaniem binarnym.
 */
function twoSidedMinLikelihood(
  k: number, expected: number, pmf: (i: number) => number, cdf: (i: number) => number, sf: (i: number) => number, maxSupport: number,
): number {
  const observedProb = pmf(k);
  const limit = observedProb * (1 + 1e-7);
  if (k === expected) return 1;
  if (k < expected) {
    // szukamy najmniejszego i ≥ ceil(oczekiwana) z pmf(i) ≤ limit
    let lo = Math.ceil(expected);
    let hi = maxSupport;
    if (pmf(hi) > limit) return Math.min(1, cdf(k));
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (pmf(mid) <= limit) hi = mid;
      else lo = mid + 1;
    }
    return Math.min(1, cdf(k) + sf(lo - 1));
  }
  // k > oczekiwana: największe i ≤ floor(oczekiwana) z pmf(i) ≤ limit
  let lo = 0;
  let hi = Math.floor(expected);
  if (pmf(0) > limit) return Math.min(1, sf(k - 1));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (pmf(mid) <= limit) lo = mid;
    else hi = mid - 1;
  }
  return Math.min(1, cdf(lo) + sf(k - 1));
}

function checkCount(k: number, n: number, where: string): void {
  if (!Number.isInteger(n) || n < 1) throw new Error(`${where}: liczebność musi być dodatnią liczbą całkowitą, dostałem ${n}`);
  if (!Number.isInteger(k) || k < 0 || k > n) throw new Error(`${where}: liczba sukcesów musi być całkowita z zakresu 0…${n}, dostałem ${k}`);
}

/**
 * Dwumianowy test dokładny (scipy.stats.binomtest): czy odsetek sukcesów różni się od zakładanego p0?
 *   'greater': szansa co najmniej k sukcesów przy p0;  'less': co najwyżej k;
 *   'two-sided': suma szans wyników nie bardziej prawdopodobnych niż k.
 * Przedział: Clopper–Pearson (dokładny). Wielkość efektu: h Cohena.
 */
export function binomialTest(successes: number, n: number, p0 = 0.5, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkCount(successes, n, 'binomialTest');
  checkAlternative(alternative, 'binomialTest');
  if (!(p0 >= 0 && p0 <= 1)) throw new Error(`binomialTest: zakładany odsetek musi leżeć w [0, 1], dostałem ${p0}`);
  const k = successes;
  const lower = binomialCdf(k, n, p0);
  const upper = k === 0 ? 1 : binomialSf(k - 1, n, p0);
  let pValue: number;
  if (alternative === 'two-sided') {
    if (p0 === 0) pValue = k === 0 ? 1 : 0;
    else if (p0 === 1) pValue = k === n ? 1 : 0;
    else
      pValue = twoSidedMinLikelihood(k, n * p0, (i) => binomialPmf(i, n, p0), (i) => binomialCdf(i, n, p0), (i) => (i < 0 ? 1 : binomialSf(i, n, p0)), n);
  } else pValue = pValueFromTails(lower, upper, alternative);
  const ci = proportionCI(k, n, level, 'clopper-pearson');
  const warnings: string[] = [];
  if (p0 === 0 || p0 === 1) warnings.push('Zakładany odsetek 0 lub 1: jeden „niemożliwy" wynik wystarcza do odrzucenia.');
  return makeResult({
    test: 'binomial', name: 'dwumianowy test dokładny', statistic: k, statisticName: 'liczba sukcesów', pValue, alternative,
    estimate: k / n, ci: { lower: ci.lower, upper: ci.upper, level }, method: 'exact', warnings,
    effects: [cohensH(p0, k / n), { key: 'proportion', name: 'odsetek', value: k / n, lower: ci.lower, upper: ci.upper, level }],
    steps: [
      step('n', 'liczba prób', n), step('successes', 'sukcesy', k), step('proportion', 'odsetek', k / n, 'sukcesy / próby'),
      step('expected', 'oczekiwane sukcesy przy normie', n * p0, 'próby × zakładany odsetek'),
      step('lowerTail', 'szansa co najwyżej tylu', lower), step('upperTail', 'szansa co najmniej tylu', upper),
    ],
  });
}

/**
 * Test z dla odsetka (przybliżenie dzwonem; dla dużych prób):
 *   błąd przy normie = pierwiastek(p0 × (1 − p0) / n),   z = (odsetek − p0) / błąd.
 * Błąd liczymy z p0 (jak w teście chi-kwadrat zgodności: z² = chi²), a nie z odsetka z próby.
 * Przedział: Wilsona. Psuje się, gdy n × p0 lub n × (1 − p0) < 10 — wtedy binomialTest.
 */
export function proportionZTest(successes: number, n: number, p0 = 0.5, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkCount(successes, n, 'proportionZTest');
  checkAlternative(alternative, 'proportionZTest');
  if (!(p0 > 0 && p0 < 1)) throw new Error(`proportionZTest: zakładany odsetek musi leżeć w (0, 1), dostałem ${p0}`);
  const phat = successes / n;
  const se = Math.sqrt((p0 * (1 - p0)) / n);
  const zValue = (phat - p0) / se;
  const ci = proportionCI(successes, n, level, 'wilson');
  const warnings: string[] = [];
  if (n * p0 < 10 || n * (1 - p0) < 10) warnings.push('Oczekiwana liczba sukcesów lub porażek poniżej 10 — przybliżenie dzwonem jest słabe; użyj testu dwumianowego.');
  return makeResult({
    test: 'proportion-z', name: 'z dla odsetka', statistic: zValue, statisticName: 'z', pValue: pValueNormal(zValue, alternative), alternative,
    estimate: phat, ci: { lower: ci.lower, upper: ci.upper, level }, method: 'asymptotic', warnings, effects: [cohensH(p0, phat)],
    steps: [
      step('proportion', 'odsetek', phat, 'sukcesy / próby'),
      step('standardError', 'błąd przy normie', se, 'pierwiastek(zakładany odsetek × (1 − zakładany) / próby)'),
      step('z', 'z', zValue, '(odsetek − zakładany) / błąd'),
    ],
  });
}

/**
 * Test tempa Poissona: czy liczba zdarzeń w czasie `exposure` zgadza się z normą `rate0` zdarzeń na jednostkę czasu?
 *   oczekiwana liczba = norma × ekspozycja;  'greater': szansa co najmniej k zdarzeń;  'less': co najwyżej k;
 *   'two-sided': suma szans wyników nie bardziej prawdopodobnych niż k (jak R poisson.test).
 * Przedział tempa: dokładny (Garwooda). Wielkość efektu: iloraz tempa zaobserwowanego do normy.
 */
export function poissonRateTest(events: number, exposure: number, rate0: number, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'poissonRateTest');
  if (!Number.isInteger(events) || events < 0) throw new Error(`poissonRateTest: liczba zdarzeń musi być całkowita i nieujemna, dostałem ${events}`);
  if (!(exposure > 0) || !(rate0 > 0)) throw new Error('poissonRateTest: ekspozycja i norma muszą być dodatnie');
  const mu = rate0 * exposure;
  const k = events;
  const lower = poissonCdf(k, mu);
  const upper = k === 0 ? 1 : poissonSf(k - 1, mu);
  let pValue: number;
  if (alternative === 'two-sided') {
    const maxSupport = Math.ceil(mu + 40 * Math.sqrt(mu) + 50 + 2 * k);
    pValue = twoSidedMinLikelihood(k, mu, (i) => poissonPmf(i, mu), (i) => poissonCdf(i, mu), (i) => (i < 0 ? 1 : poissonSf(i, mu)), maxSupport);
  } else pValue = pValueFromTails(lower, upper, alternative);
  const ci = rateCI(k, exposure, level);
  return makeResult({
    test: 'poisson-rate', name: 'test tempa Poissona', statistic: k, statisticName: 'liczba zdarzeń', pValue, alternative,
    estimate: k / exposure, ci: { lower: ci.lower, upper: ci.upper, level }, method: 'exact',
    effects: [{ key: 'rateRatio', name: 'iloraz tempa (zaobserwowane / norma)', value: k / exposure / rate0, lower: ci.lower / rate0, upper: ci.upper / rate0, level }],
    warnings: k < 5 ? ['Bardzo mało zdarzeń — wynik zależy od kilku pojedynczych zdarzeń.'] : [],
    steps: [
      step('events', 'zdarzenia', k), step('exposure', 'ekspozycja', exposure),
      step('rate', 'tempo zaobserwowane', k / exposure, 'zdarzenia / ekspozycja'),
      step('expected', 'oczekiwana liczba zdarzeń', mu, 'norma tempa × ekspozycja'),
      step('lowerTail', 'szansa co najwyżej tylu', lower), step('upperTail', 'szansa co najmniej tylu', upper),
    ],
  });
}

/**
 * Test chi-kwadrat dla wariancji: czy rozrzut odbiega od normy σ0?
 *   miara = (n − 1) × wariancja z próby / σ0²,  rozkład chi² o n − 1 stopniach (TYLKO dla danych normalnych!).
 *   'two-sided' = 2 × mniejszy ogon. Przedział wariancji: [(n − 1)s² / kwantyl górny, (n − 1)s² / kwantyl dolny].
 * Bardzo wrażliwy na nienormalność — przy telemetrii zwykle lepszy bootstrap wariancji (estimate.ts).
 */
export function varianceChiSquareTest(xs: ArrayLike<number>, sigma0: number, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'varianceChiSquareTest');
  checkLevel(level, 'varianceChiSquareTest');
  if (!(sigma0 > 0)) throw new Error('varianceChiSquareTest: odchylenie odniesienia musi być dodatnie');
  const data = toArray(xs, 'varianceChiSquareTest');
  if (data.length < 2) return emptyResult('chi2-variance', 'chi-kwadrat dla wariancji', 'chi²', 'Potrzeba co najmniej 2 wartości.', alternative);
  const { n, variance } = meanAndVariance(data);
  const df = n - 1;
  const stat = (df * variance) / (sigma0 * sigma0);
  const alpha = 1 - level;
  return makeResult({
    test: 'chi2-variance', name: 'chi-kwadrat dla wariancji', statistic: stat, statisticName: 'chi²', df,
    pValue: pValueFromTails(chi2Cdf(stat, df), chi2Sf(stat, df), alternative), alternative, estimate: variance,
    ci: { lower: (df * variance) / chi2Quantile(1 - alpha / 2, df), upper: (df * variance) / chi2Quantile(alpha / 2, df), level }, method: 'exact',
    effects: [{ key: 'varianceRatio', name: 'iloraz wariancji (próba / norma)', value: variance / (sigma0 * sigma0) }],
    warnings: ['Test zakłada rozkład normalny danych; przy skośnych danych lub ciężkich ogonach fałszywe alarmy bywają częste.'],
    steps: [
      step('variance', 'wariancja z próby', variance, 'suma kwadratów odchyleń / (liczebność − 1)'),
      step('referenceVariance', 'wariancja normy', sigma0 * sigma0, 'odchylenie normy²'),
      step('chi2', 'chi²', stat, '(liczebność − 1) × wariancja / wariancja normy'), step('df', 'stopnie swobody', df, 'liczebność − 1'),
    ],
  });
}

// ═════════════════════════════ znaków i Wilcoxona ═════════════════════════════

/**
 * Test znaków: czy mediana różni się od normy?
 *   1. odrzucamy wartości równe normie,  2. liczymy wartości powyżej (k) spośród pozostałych (n),
 *   3. przy braku różnicy każda wartość jest „rzutem monetą": k ma rozkład dwumianowy(n, ½) → binomialTest.
 * 'greater' = mediana większa od normy.
 */
export function signTest(xs: ArrayLike<number>, reference = 0, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'signTest');
  const data = toArray(xs, 'signTest');
  let above = 0;
  let below = 0;
  for (const v of data) {
    if (v > reference) above++;
    else if (v < reference) below++;
  }
  const n = above + below;
  if (n === 0) return emptyResult('sign', 'test znaków', 'liczba powyżej', 'Wszystkie wartości równe normie (albo brak danych).', alternative);
  const inner = binomialTest(above, n, 0.5, alternative, level);
  const warnings: string[] = [];
  if (data.length - n > 0) warnings.push(`Pominięto ${data.length - n} wartości równych normie.`);
  return makeResult({
    ...inner, test: 'sign', name: 'test znaków', statisticName: 'liczba powyżej normy', estimate: median(data), ci: inner.ci, warnings,
    effects: [{ key: 'proportionAbove', name: 'odsetek powyżej normy', value: above / n, lower: inner.ci!.lower, upper: inner.ci!.upper, level }],
    steps: [step('above', 'powyżej normy', above), step('below', 'poniżej normy', below), step('ties', 'równe normie (pominięte)', data.length - n),
      step('n', 'liczba „rzutów"', n, 'powyżej + poniżej'), ...inner.steps.slice(3)],
  });
}

/**
 * Rozkład dokładny sumy rang dodatnich W+ przy n różnicach bez remisów: counts[w] = liczba z 2^n układów znaków,
 * w których W+ = w. Budujemy go dokładając po jednej randze r = 1…n: każda ranga trafia do W+ albo nie.
 */
export function wilcoxonExactCounts(n: number): Float64Array {
  const maxW = (n * (n + 1)) / 2;
  let counts = new Float64Array(maxW + 1);
  counts[0] = 1;
  for (let r = 1; r <= n; r++) {
    const next = new Float64Array(maxW + 1);
    const reach = (r * (r - 1)) / 2;
    for (let w = 0; w <= reach; w++) {
      if (counts[w] === 0) continue;
      next[w] += counts[w]; // ranga r ze znakiem minus
      next[w + r] += counts[w]; // ranga r ze znakiem plus
    }
    counts = next;
  }
  return counts;
}

export interface WilcoxonOptions {
  alternative?: Alternative;
  /** 'exact' (rozkład dokładny; tylko bez remisów), 'asymptotic' (dzwon z poprawką na remisy), 'auto' (domyślnie). */
  method?: 'auto' | 'exact' | 'asymptotic';
  /** Poprawka na ciągłość ±0,5 w wersji asymptotycznej (domyślnie nie — jak scipy). */
  correction?: boolean;
}

/** Mediana wszystkich średnich par (x_i + x_j)/2 dla i ≤ j — estymator Hodgesa–Lehmanna „środka" różnic. */
function hodgesLehmannOneSample(data: Float64Array): number {
  const walsh: number[] = [];
  for (let i = 0; i < data.length; i++) for (let j = i; j < data.length; j++) walsh.push((data[i] + data[j]) / 2);
  return median(walsh);
}

/**
 * Test Wilcoxona rangowanych znaków (scipy.stats.wilcoxon(xs − norma, zero_method='wilcox')):
 *   1. odchylenia od normy; zera odrzucamy,
 *   2. rangi WARTOŚCI BEZWZGLĘDNYCH odchyleń (remisy: rangi średnie),
 *   3. W+ = suma rang odchyleń dodatnich, W− = suma rang ujemnych,
 *   4. przy braku różnicy znak każdej rangi to rzut monetą: średnia W+ = n(n+1)/4,
 *      wariancja = [n(n+1)(2n+1) − ½ × suma(t³ − t) po grupach remisów] / 24.
 * 'auto': dokładnie, gdy n ≤ 50 i nie ma remisów ani zer; inaczej dzwon.
 * Wielkość efektu: korelacja rangowo-dwuseryjna (W+ − W−) / (W+ + W−); oszacowanie: Hodges–Lehmann.
 */
export function wilcoxonSignedRank(xs: ArrayLike<number>, reference = 0, options: WilcoxonOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'wilcoxonSignedRank');
  const data = toArray(xs, 'wilcoxonSignedRank');
  const shifted = Array.from(data, (v) => v - reference);
  const nonzero = shifted.filter((d) => d !== 0);
  const zeros = shifted.length - nonzero.length;
  const n = nonzero.length;
  if (n === 0) return emptyResult('wilcoxon', 'Wilcoxona rangowanych znaków', 'W+', 'Brak odchyleń różnych od zera.', alternative);
  // rangi wartości bezwzględnych (średnie przy remisach)
  const order = nonzero.map((_, i) => i).sort((i, j) => Math.abs(nonzero[i]) - Math.abs(nonzero[j]));
  const rank = new Float64Array(n);
  const absSorted = order.map((i) => Math.abs(nonzero[i]));
  let start = 0;
  while (start < n) {
    let end = start + 1;
    while (end < n && absSorted[end] === absSorted[start]) end++;
    for (let k = start; k < end; k++) rank[order[k]] = (start + 1 + end) / 2;
    start = end;
  }
  let wPlus = 0;
  for (let i = 0; i < n; i++) if (nonzero[i] > 0) wPlus += rank[i];
  const total = (n * (n + 1)) / 2;
  const wMinus = total - wPlus;
  const ties = tieGroups(absSorted);
  const method = options.method ?? 'auto';
  const useExact = method === 'exact' ? ties.length === 0 : method === 'auto' ? n <= 50 && ties.length === 0 && zeros === 0 : false;
  const meanW = total / 2;
  const varW = (n * (n + 1) * (2 * n + 1) - tieCorrectionSum(ties) / 2) / 24;
  const warnings: string[] = [];
  if (zeros > 0) warnings.push(`Pominięto ${zeros} odchyleń równych zeru.`);
  if (ties.length > 0) warnings.push('Remisy w wartościach bezwzględnych — wartość p z przybliżenia dzwonem z poprawką na remisy.');
  if (method === 'exact' && ties.length > 0) warnings.push('Rozkład dokładny wymaga braku remisów — użyto przybliżenia.');
  let pValue: number;
  let zValue = NaN;
  if (useExact) {
    const counts = wilcoxonExactCounts(n);
    const all = 2 ** n;
    let lower = 0;
    let upper = 0;
    for (let w = 0; w < counts.length; w++) {
      if (w <= wPlus) lower += counts[w];
      if (w >= wPlus) upper += counts[w];
    }
    pValue = pValueFromTails(lower / all, upper / all, alternative);
  } else {
    let shift = 0;
    if (options.correction) shift = alternative === 'two-sided' ? 0.5 * Math.sign(wPlus - meanW) : alternative === 'less' ? -0.5 : 0.5;
    zValue = (wPlus - meanW - shift) / Math.sqrt(varW);
    pValue = pValueNormal(zValue, alternative);
  }
  return makeResult({
    test: 'wilcoxon', name: 'Wilcoxona rangowanych znaków', statistic: wPlus, statisticName: 'W+', pValue, alternative,
    estimate: hodgesLehmannOneSample(Float64Array.from(shifted)), method: useExact ? 'exact' : 'asymptotic', warnings,
    effects: [{ key: 'rankBiserial', name: 'korelacja rangowo-dwuseryjna (pary)', value: (wPlus - wMinus) / total }],
    steps: [
      step('n', 'odchylenia różne od zera', n), step('ranks', 'rangi |odchyleń| (w kolejności danych)', Array.from(rank)),
      step('wPlus', 'suma rang dodatnich W+', wPlus), step('wMinus', 'suma rang ujemnych W−', wMinus),
      step('meanW', 'oczekiwana W+ bez efektu', meanW, 'n × (n + 1) / 4'),
      step('sdW', 'odchylenie W+ bez efektu', Math.sqrt(varW), 'pierwiastek([n(n+1)(2n+1) − ½·suma(t³ − t)] / 24)'),
      ...(useExact ? [] : [step('z', 'z', zValue, '(W+ − oczekiwana) / odchylenie')]),
    ],
  });
}

// ═════════════════════════════ C. pary ═════════════════════════════

function pairedDiffs(before: ArrayLike<number>, after: ArrayLike<number>, where: string): Float64Array {
  if (before.length !== after.length) throw new Error(`${where}: „przed" i „po" muszą mieć tyle samo wartości (pary)`);
  const b = toArray(before, where);
  const a = toArray(after, where);
  return a.map((v, i) => v - b[i]);
}

/**
 * t dla par (scipy.stats.ttest_rel(after, before)): różnice po − przed dla każdej jednostki, potem t dla jednej próby
 * z normą 0. Pary usuwają zmienność MIĘDZY jednostkami — dlatego wykrywają efekty niewidoczne dla testu grup.
 * Wielkość efektu: d_z = średnia różnica / odchylenie różnic.
 */
export function pairedTTest(before: ArrayLike<number>, after: ArrayLike<number>, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  const diffs = pairedDiffs(before, after, 'pairedTTest');
  const inner = oneSampleTTest(diffs, 0, alternative, level);
  return { ...inner, test: 't-paired', name: 't dla par', steps: [step('diffs', 'różnice po − przed', Array.from(diffs)), ...inner.steps] };
}

/** Wilcoxon dla par = wilcoxonSignedRank na różnicach po − przed (scipy.stats.wilcoxon(after, before)). */
export function pairedWilcoxon(before: ArrayLike<number>, after: ArrayLike<number>, options: WilcoxonOptions = {}): TestResult {
  const diffs = pairedDiffs(before, after, 'pairedWilcoxon');
  const inner = wilcoxonSignedRank(diffs, 0, options);
  return { ...inner, test: 'wilcoxon-paired', name: 'Wilcoxona dla par', steps: [step('diffs', 'różnice po − przed', Array.from(diffs)), ...inner.steps] };
}

/** Test znaków dla par: ilu się poprawiło (po > przed), ilu pogorszyło; remisy pomijamy. 'greater' = częściej „po" większe. */
export function pairedSignTest(before: ArrayLike<number>, after: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  const inner = signTest(pairedDiffs(before, after, 'pairedSignTest'), 0, alternative);
  return { ...inner, test: 'sign-paired', name: 'test znaków dla par' };
}

export interface SignFlipOptions {
  rng?: Rng;
  /** Liczba losowań (domyślnie 10 000); ignorowana w wersji dokładnej. */
  resamples?: number;
  /** Miara: 'mean' (domyślnie), 'median' albo własna funkcja tablicy. */
  statistic?: 'mean' | 'median' | ((values: Float64Array) => number);
  alternative?: Alternative;
  /** Wartość odniesienia (domyślnie 0): odwracamy znaki odchyleń od niej. */
  reference?: number;
  /** true — wszystkie 2^n układy znaków (n ≤ 20); domyślnie dokładnie, gdy n ≤ 12 i nie podano rng. */
  exact?: boolean;
}

function signFlipStatistic(statistic: SignFlipOptions['statistic']): (values: Float64Array) => number {
  if (typeof statistic === 'function') return statistic;
  if (statistic === 'median') return (v) => median(v);
  return (v) => {
    let s = 0;
    for (let i = 0; i < v.length; i++) s += v[i];
    return s / v.length;
  };
}

/**
 * Test permutacyjny dla par / jednej próby — losowe odwracanie znaku różnic (sign-flip):
 *   1. odchylenia d = wartość − norma (dla par: po − przed); miara zaobserwowana = miara(d),
 *   2. sceptyk: „zmiana nie ma kierunku" — wtedy każda różnica równie dobrze mogła mieć znak przeciwny,
 *   3. losowo odwracamy znaki (każdy z szansą ½) i liczymy miarę; powtarzamy wiele razy,
 *   4. wartość p = (liczba co najmniej tak skrajnych + 1) / (liczba losowań + 1); wersja dokładna: odsetek z 2^n układów.
 * Odpowiednik symulacyjny testów t, z i Wilcoxona na tych samych danych. Zgodne ze scipy.stats.permutation_test
 * (permutation_type='samples'); dwustronnie |miara| ≥ |zaobserwowana| (rozkład symetryczny, więc to samo co scipy).
 */
export function signFlipTest(diffs: ArrayLike<number>, options: SignFlipOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'signFlipTest');
  const reference = options.reference ?? 0;
  const data = toArray(diffs, 'signFlipTest').map((v) => v - reference);
  const n = data.length;
  if (n === 0) return emptyResult('sign-flip', 'permutacyjny dla par (odwracanie znaków)', 'miara', 'Brak danych.', alternative);
  const measure = signFlipStatistic(options.statistic);
  const observed = measure(Float64Array.from(data));
  const exact = options.exact ?? (n <= 12 && options.rng === undefined);
  if (exact && n > 20) throw new Error('signFlipTest: wersja dokładna tylko dla n ≤ 20 (2^20 układów)');
  if (!exact && options.rng === undefined) throw new Error('signFlipTest: wersja losowa wymaga generatora rng');
  const work = new Float64Array(n);
  let distribution: Float64Array;
  if (exact) {
    const all = 2 ** n;
    distribution = new Float64Array(all);
    for (let mask = 0; mask < all; mask++) {
      for (let i = 0; i < n; i++) work[i] = (mask >> i) & 1 ? -data[i] : data[i];
      distribution[mask] = measure(work);
    }
  } else {
    const resamples = options.resamples ?? 10000;
    const rng = options.rng!;
    distribution = new Float64Array(resamples);
    for (let r = 0; r < resamples; r++) {
      for (let i = 0; i < n; i++) work[i] = rng.next() & 1 ? -data[i] : data[i];
      distribution[r] = measure(work);
    }
  }
  let scale = 0;
  for (const v of data) scale = Math.max(scale, Math.abs(v));
  const extreme = countExtreme(distribution, observed, alternative, distribution.length, tieTolerance(observed, scale));
  const pValue = exact ? extreme / distribution.length : (extreme + 1) / (distribution.length + 1);
  return makeResult({
    test: 'sign-flip', name: 'permutacyjny dla par (odwracanie znaków)', statistic: observed, statisticName: 'miara różnic', pValue, alternative,
    estimate: observed, method: exact ? 'exact' : 'monte-carlo',
    steps: [step('n', 'liczba różnic', n), step('observed', 'miara zaobserwowana', observed),
      step('resamples', exact ? 'układy znaków (wszystkie)' : 'losowania', distribution.length), step('extreme', 'co najmniej tak skrajne', extreme)],
    details: { distribution, extreme, exact },
  });
}

/** Permutacyjny dla par: signFlipTest na różnicach po − przed. */
export function pairedPermutationTest(before: ArrayLike<number>, after: ArrayLike<number>, options: SignFlipOptions = {}): TestResult {
  const inner = signFlipTest(pairedDiffs(before, after, 'pairedPermutationTest'), options);
  return { ...inner, test: 'permutation-paired', name: 'permutacyjny dla par' };
}

export interface McNemarOptions {
  /** true (domyślnie) — dokładny test dwumianowy na zmianach; false — chi² (z poprawką `correction`). */
  exact?: boolean;
  /** Poprawka na ciągłość w wersji chi² (domyślnie true, jak statsmodels). */
  correction?: boolean;
  level?: number;
}

/**
 * Test McNemara: tak/nie u tych samych jednostek przed i po.
 * Tabela [[tak→tak, tak→nie], [nie→tak, nie→nie]] (wiersz = przed, kolumna = po).
 * Liczą się tylko ZMIANY: b = tak→nie, c = nie→tak. Bez efektu każda zmiana to rzut monetą w którąś stronę.
 *   dokładny: wartość p = min(1, 2 × szansa co najwyżej min(b, c) sukcesów w b + c próbach przy ½),
 *   chi²: (|b − c| − 1)² / (b + c) z poprawką albo (b − c)² / (b + c) bez niej; 1 stopień swobody.
 * Zgodne ze statsmodels.stats.contingency_tables.mcnemar (poza b = c, patrz nagłówek). Efekt: iloraz zmian c / b (przedział ln ± z·pierwiastek(1/b + 1/c))
 * i zmiana odsetka „tak" = (c − b) / wszyscy.
 */
export function mcNemarTest(table: readonly [readonly [number, number], readonly [number, number]], options: McNemarOptions = {}): TestResult {
  const [[a, b], [c, d]] = table;
  for (const v of [a, b, c, d]) if (!Number.isInteger(v) || v < 0) throw new Error('mcNemarTest: liczebności muszą być całkowite i nieujemne');
  const level = options.level ?? 0.95;
  const discordant = b + c;
  const N = a + b + c + d;
  if (discordant === 0) return emptyResult('mcnemar', 'McNemara', 'zmiany', 'Nikt nie zmienił stanu — test nie ma czego porównać.');
  const exact = options.exact ?? true;
  const zq = normalQuantile((1 + level) / 2);
  const ratio = c / b;
  const seLog = Math.sqrt(1 / b + 1 / c);
  const effects = [
    { key: 'changeRatio', name: 'iloraz zmian (nie→tak) / (tak→nie)', value: ratio,
      lower: b > 0 && c > 0 ? Math.exp(Math.log(ratio) - zq * seLog) : NaN, upper: b > 0 && c > 0 ? Math.exp(Math.log(ratio) + zq * seLog) : NaN, level },
    { key: 'proportionChange', name: 'zmiana odsetka „tak" (po − przed)', value: (c - b) / N },
  ];
  if (exact) {
    const p = Math.min(1, 2 * binomialCdf(Math.min(b, c), discordant, 0.5));
    return makeResult({
      test: 'mcnemar', name: 'McNemara (dokładny)', statistic: Math.min(b, c), statisticName: 'mniejsza liczba zmian', pValue: p, method: 'exact', effects,
      steps: [step('b', 'tak → nie', b), step('c', 'nie → tak', c), step('discordant', 'wszystkie zmiany', discordant, 'b + c')],
    });
  }
  const correction = options.correction ?? true;
  const stat = (Math.max(0, Math.abs(b - c) - (correction ? 1 : 0)) ** 2) / discordant;
  return makeResult({
    test: 'mcnemar', name: 'McNemara (chi²)', statistic: stat, statisticName: 'chi²', df: 1, pValue: chi2Sf(stat, 1), method: 'asymptotic', effects,
    warnings: discordant < 25 ? ['Mniej niż 25 zmian — lepszy wariant dokładny.'] : [],
    steps: [step('b', 'tak → nie', b), step('c', 'nie → tak', c),
      step('chi2', 'chi²', stat, correction ? '(|b − c| − 1)² / (b + c)' : '(b − c)² / (b + c)')],
  });
}
