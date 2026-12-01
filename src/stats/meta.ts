/**
 * METAANALIZA — łączenie wyników wielu testów A/B albo wielu buildów w jedno oszacowanie (lekcja 14.25).
 *
 * Wejście każdej funkcji to lista efektów (np. różnica średnich z każdego testu) i ich błędów standardowych.
 * Test z małym błędem (dużo graczy) waży więcej niż test z dużym błędem.
 *
 * SPIS FUNKCJI
 *   inverseVarianceWeights(ses, tau2?)        — wagi = 1 / (błąd² + τ²); τ² = 0 daje wagi efektu stałego
 *   heterogeneity(effects, ses)               — Q Cochrana, stopnie swobody, wartość p, I², H² (czy testy mówią to samo)
 *   fixedEffectMeta(effects, ses, level?)     — efekt stały: średnia ważona odwrotnością wariancji, przedział, p
 *   randomEffectsMeta(effects, ses, level?)   — efekty losowe DerSimonian–Laird: τ², wagi, przedział, p,
 *                                               przedział predykcji dla NOWEGO testu (Higgins: t z k − 2 st. swobody)
 *   forestPlotData(effects, ses, labels?, level?) — wiersze wykresu „lasu": efekt, przedział, waga % (stała i losowa) + dwa „romby"
 *   funnelPlotData(effects, ses, center?, level?) — punkty wykresu lejka (efekt × błąd) i linie „środek ± z × błąd"
 *   eggerTest(effects, ses, level?)           — test asymetrii lejka Eggera: regresja efekt/błąd na 1/błąd; wyraz wolny ≠ 0 → asymetria
 *   rosenthalFailSafeN(zs, alpha?)            — ile niepublikowanych testów z efektem 0 „zjadłoby" istotność (liczba z szuflady)
 *   simulateFileDrawer(config, rng)           — symulacja „szuflady": wiele testów, publikowane głównie istotne; łączny efekt
 *                                               ze wszystkich kontra z opublikowanych (zawyżenie) + Egger na opublikowanych
 *   DEFAULT_FILE_DRAWER                       — domyślne ustawienia symulacji szuflady
 *
 * KONWENCJE i odstępstwa (statsmodels w środowisku nie ma — wzorce w tests/fixtures/generate_experiments.py
 * przeliczone niezależnie w numpy; wzory jak w statsmodels.stats.meta_analysis.combine_effects, method_re='dl'):
 *   • Przedziały efektu łącznego: normalne (z), jak statsmodels (use_t=False). Przedział predykcji: t z k − 2 stopniami
 *     (Higgins, Thompson, Spiegelhalter 2009); przy k < 3 — NaN.
 *   • τ² metodą momentów DerSimonian–Laird, obcięte do 0. Ten sam rachunek jest w shrink.estimateNormalPrior('moments');
 *     tutaj jest rozpisany krok po kroku, bo w lekcji 14.25 to główny temat.
 *   • I² = max(0, (Q − df) / Q) × 100 (w procentach); przy Q = 0 → 0. H² = Q / df.
 *   • Test Eggera: zwykła MNK (bez wag) dla y = efekt / błąd i x = 1 / błąd, t z k − 2 stopniami (jak Egger 1997).
 * Losowość tylko w simulateFileDrawer — przez przekazany Rng.
 */
import { normalQuantile, normalSf, chi2Sf, tQuantile } from './dist';
import { calcStep, linearRegression, type CalcStep } from './models';
import type { Rng } from './rng';

type Numbers = ArrayLike<number>;

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom musi być z zakresu (0, 1), dostałem ${level}`);
}

function checkInputs(effects: Numbers, ses: Numbers, where: string): void {
  if (effects.length !== ses.length) throw new Error(`${where}: efekty i błędy muszą mieć tę samą długość`);
  if (effects.length === 0) throw new Error(`${where}: brak testów do połączenia`);
  for (let i = 0; i < ses.length; i++) {
    if (!Number.isFinite(effects[i])) throw new Error(`${where}: efekt testu ${i} nie jest liczbą`);
    if (!(ses[i] > 0) || !Number.isFinite(ses[i])) throw new Error(`${where}: błąd standardowy testu ${i} musi być dodatni`);
  }
}

/**
 * Wagi odwrotności wariancji.
 * Wzór słowny: waga testu = 1 / (błąd testu² + rozrzut prawdziwych efektów między testami τ²).
 * τ² = 0 → efekt stały (wszystkie testy mierzą to samo); τ² > 0 → wagi się wyrównują (duży test traci przewagę).
 */
export function inverseVarianceWeights(ses: Numbers, tau2 = 0): Float64Array {
  if (!(tau2 >= 0)) throw new Error('inverseVarianceWeights: τ² musi być ≥ 0');
  const w = new Float64Array(ses.length);
  for (let i = 0; i < ses.length; i++) w[i] = 1 / (ses[i] * ses[i] + tau2);
  return w;
}

/** Średnia ważona = suma (waga × efekt) / suma wag. */
function weightedAverage(effects: Numbers, weights: Numbers): number {
  let sw = 0;
  let swy = 0;
  for (let i = 0; i < effects.length; i++) {
    sw += weights[i];
    swy += weights[i] * effects[i];
  }
  return swy / sw;
}

export interface Heterogeneity {
  /** Q Cochrana = suma wag stałych × (efekt − średnia stała)². */
  q: number;
  /** Stopnie swobody = liczba testów − 1. */
  df: number;
  /** Wartość p: szansa tak dużego Q, gdyby wszystkie testy mierzyły ten sam efekt (chi² z df). */
  pValue: number;
  /** I² (%) = jaka część rozrzutu wyników to prawdziwe różnice, a nie szum: (Q − df) / Q × 100, obcięte do 0. */
  iSquared: number;
  /** H² = Q / df (1 = rozrzut zgodny z samym szumem). */
  hSquared: number;
}

/**
 * Niejednorodność (heterogeneity): czy testy różnią się bardziej, niż wynikałoby z ich błędów.
 * Wzór słowny:
 *   średnia stała = suma (efekt / błąd²) / suma (1 / błąd²),
 *   Q = suma ((efekt − średnia stała)² / błąd²)   — „ile błędów standardowych każdy test leży od średniej", w kwadratach,
 *   gdy wszystkie testy mierzą to samo, Q ≈ liczba testów − 1 (rozkład chi² z k − 1 stopniami).
 */
export function heterogeneity(effects: Numbers, ses: Numbers): Heterogeneity {
  checkInputs(effects, ses, 'heterogeneity');
  const k = effects.length;
  const w = inverseVarianceWeights(ses, 0);
  const pooled = weightedAverage(effects, w);
  let q = 0;
  for (let i = 0; i < k; i++) q += w[i] * (effects[i] - pooled) ** 2;
  const df = k - 1;
  const pValue = df > 0 ? chi2Sf(q, df) : NaN;
  const iSquared = q > 0 && df > 0 ? Math.max(0, (q - df) / q) * 100 : 0;
  const hSquared = df > 0 ? q / df : NaN;
  return { q, df, pValue, iSquared, hSquared };
}

export interface MetaResult {
  model: 'fixed' | 'random';
  /** Efekt łączny (średnia ważona). */
  estimate: number;
  standardError: number;
  lower: number;
  upper: number;
  /** z = efekt łączny / błąd; p dwustronne z rozkładu normalnego. */
  z: number;
  pValue: number;
  level: number;
  /** Wagi (surowe, 1 / (błąd² + τ²)) i ich udział w procentach. */
  weights: Float64Array;
  weightPercent: Float64Array;
  /** Rozrzut prawdziwych efektów między testami (0 w modelu stałym). */
  tau2: number;
  heterogeneity: Heterogeneity;
  steps: CalcStep[];
}

function poolWithTau2(effects: Numbers, ses: Numbers, tau2: number, level: number, model: 'fixed' | 'random', het: Heterogeneity): MetaResult {
  const weights = inverseVarianceWeights(ses, tau2);
  let sumW = 0;
  for (let i = 0; i < weights.length; i++) sumW += weights[i];
  const estimate = weightedAverage(effects, weights);
  const standardError = Math.sqrt(1 / sumW);
  const zCrit = normalQuantile(0.5 + level / 2);
  const z = estimate / standardError;
  const weightPercent = Float64Array.from(weights, (w) => (100 * w) / sumW);
  return {
    model, estimate, standardError, lower: estimate - zCrit * standardError, upper: estimate + zCrit * standardError,
    z, pValue: 2 * normalSf(Math.abs(z)), level, weights, weightPercent, tau2, heterogeneity: het,
    steps: [
      calcStep('weights', 'wagi testów', Array.from(weights), model === 'fixed' ? '1 / błąd²' : '1 / (błąd² + τ²)'),
      calcStep('sumWeights', 'suma wag', sumW),
      calcStep('estimate', 'efekt łączny', estimate, 'suma (waga × efekt) / suma wag'),
      calcStep('standardError', 'błąd efektu łącznego', standardError, 'pierwiastek z (1 / suma wag)'),
      calcStep('z', 'z', z, 'efekt łączny / błąd'),
    ],
  };
}

/**
 * Metaanaliza z efektem stałym (fixed effect): zakładamy, że wszystkie testy mierzą TEN SAM prawdziwy efekt.
 * Wzór słowny:
 *   waga = 1 / błąd²,  efekt łączny = suma (waga × efekt) / suma wag,
 *   błąd łączny = pierwiastek z (1 / suma wag),  przedział = efekt ± z × błąd.
 */
export function fixedEffectMeta(effects: Numbers, ses: Numbers, level = 0.95): MetaResult {
  checkInputs(effects, ses, 'fixedEffectMeta');
  checkLevel(level, 'fixedEffectMeta');
  return poolWithTau2(effects, ses, 0, level, 'fixed', heterogeneity(effects, ses));
}

export interface RandomEffectsResult extends MetaResult {
  tau: number;
  /** Przedział predykcji: gdzie wypadnie PRAWDZIWY efekt nowego, podobnego testu (NaN przy k < 3). */
  predictionLower: number;
  predictionUpper: number;
}

/**
 * Metaanaliza z efektami losowymi (random effects), metoda DerSimonian–Laird: każdy test ma własny prawdziwy efekt,
 * a te efekty rozrzucają się wokół wspólnej średniej z rozrzutem τ².
 * Wzór słowny:
 *   1. wagi stałe w = 1 / błąd², Q jak w heterogeneity,
 *   2. τ² = max(0, (Q − (k − 1)) / (suma w − suma w² / suma w))   — nadwyżka rozrzutu ponad szum, przeskalowana,
 *   3. nowe wagi = 1 / (błąd² + τ²), efekt łączny i błąd jak w modelu stałym, ale z nowymi wagami,
 *   4. przedział predykcji (nowy test) = efekt ± kwantyl t(k − 2) × pierwiastek z (τ² + błąd łączny²).
 */
export function randomEffectsMeta(effects: Numbers, ses: Numbers, level = 0.95): RandomEffectsResult {
  checkInputs(effects, ses, 'randomEffectsMeta');
  checkLevel(level, 'randomEffectsMeta');
  const k = effects.length;
  const het = heterogeneity(effects, ses);
  const w = inverseVarianceWeights(ses, 0);
  let sw = 0;
  let sw2 = 0;
  for (let i = 0; i < k; i++) {
    sw += w[i];
    sw2 += w[i] * w[i];
  }
  const scale = sw - sw2 / sw;
  const tau2 = k > 1 && scale > 0 ? Math.max(0, (het.q - het.df) / scale) : 0;
  const base = poolWithTau2(effects, ses, tau2, level, 'random', het);
  let predictionLower = NaN;
  let predictionUpper = NaN;
  if (k >= 3) {
    const t = tQuantile(0.5 + level / 2, k - 2);
    const half = t * Math.sqrt(tau2 + base.standardError ** 2);
    predictionLower = base.estimate - half;
    predictionUpper = base.estimate + half;
  }
  base.steps.unshift(
    calcStep('q', 'Q Cochrana', het.q, 'suma (efekt − średnia stała)² / błąd²'),
    calcStep('tau2', 'τ² (rozrzut prawdziwych efektów)', tau2, 'max(0, (Q − (k − 1)) / (suma w − suma w² / suma w))'),
  );
  base.steps.push(calcStep('prediction', 'przedział predykcji nowego testu', [predictionLower, predictionUpper], 'efekt ± t(k − 2) × pierwiastek z (τ² + błąd²)'));
  return { ...base, tau: Math.sqrt(tau2), predictionLower, predictionUpper };
}

export interface ForestRow {
  label: string;
  effect: number;
  standardError: number;
  lower: number;
  upper: number;
  /** Udział wagi w modelu stałym i losowym (%) — wielkość kwadratu na wykresie. */
  weightFixed: number;
  weightRandom: number;
}

export interface ForestPlotData {
  rows: ForestRow[];
  /** Romby: efekt łączny z przedziałem w obu modelach. */
  fixed: { estimate: number; lower: number; upper: number };
  random: { estimate: number; lower: number; upper: number; predictionLower: number; predictionUpper: number };
  heterogeneity: Heterogeneity;
  tau2: number;
  level: number;
}

/**
 * Dane do wykresu „lasu" (forest plot): jeden wiersz na test (efekt ± z × błąd, wielkość = waga)
 * i dwa romby na dole — efekt łączny stały i losowy.
 */
export function forestPlotData(effects: Numbers, ses: Numbers, labels?: readonly string[], level = 0.95): ForestPlotData {
  const fixed = fixedEffectMeta(effects, ses, level);
  const random = randomEffectsMeta(effects, ses, level);
  const z = normalQuantile(0.5 + level / 2);
  const rows: ForestRow[] = [];
  for (let i = 0; i < effects.length; i++) {
    rows.push({
      label: labels?.[i] ?? `test ${i + 1}`,
      effect: effects[i], standardError: ses[i], lower: effects[i] - z * ses[i], upper: effects[i] + z * ses[i],
      weightFixed: fixed.weightPercent[i], weightRandom: random.weightPercent[i],
    });
  }
  return {
    rows,
    fixed: { estimate: fixed.estimate, lower: fixed.lower, upper: fixed.upper },
    random: { estimate: random.estimate, lower: random.lower, upper: random.upper, predictionLower: random.predictionLower, predictionUpper: random.predictionUpper },
    heterogeneity: fixed.heterogeneity, tau2: random.tau2, level,
  };
}

export interface FunnelPlotData {
  points: { effect: number; standardError: number }[];
  center: number;
  /** Linie lejka dla błędów od 0 do największego: środek ± z × błąd. */
  lines: { standardError: number; lower: number; upper: number }[];
}

/**
 * Wykres lejka (funnel plot): oś pozioma = efekt, pionowa = błąd standardowy (małe testy na dole).
 * Bez szuflady punkty układają się symetrycznie w lejek wokół środka; brak „rogu" (małe testy z efektem bliskim 0) sugeruje szufladę.
 * Linie: środek ± z × błąd (domyślnie środek = efekt stały).
 */
export function funnelPlotData(effects: Numbers, ses: Numbers, center?: number, level = 0.95, linePoints = 21): FunnelPlotData {
  checkInputs(effects, ses, 'funnelPlotData');
  const c = center ?? fixedEffectMeta(effects, ses, level).estimate;
  const z = normalQuantile(0.5 + level / 2);
  let maxSe = 0;
  for (let i = 0; i < ses.length; i++) maxSe = Math.max(maxSe, ses[i]);
  const lines = [];
  for (let j = 0; j < linePoints; j++) {
    const se = (maxSe * 1.05 * j) / (linePoints - 1);
    lines.push({ standardError: se, lower: c - z * se, upper: c + z * se });
  }
  const points = Array.from({ length: effects.length }, (_, i) => ({ effect: effects[i], standardError: ses[i] }));
  return { points, center: c, lines };
}

export interface EggerResult {
  /** Wyraz wolny regresji = miara asymetrii (0 = lejek symetryczny). */
  intercept: number;
  interceptSe: number;
  /** Nachylenie ≈ efekt skorygowany o asymetrię. */
  slope: number;
  t: number;
  df: number;
  pValue: number;
  lower: number;
  upper: number;
  level: number;
  steps: CalcStep[];
}

/**
 * Test asymetrii lejka Eggera.
 * Wzór słowny: dla każdego testu y = efekt / błąd („ile błędów od zera"), x = 1 / błąd („precyzja");
 *   dopasuj prostą y = wyraz wolny + nachylenie × x zwykłą MNK.
 *   Bez szuflady prosta przechodzi przez 0 (małe testy nie są systematycznie „lepsze"); wyraz wolny ≠ 0 → asymetria.
 *   t = wyraz wolny / jego błąd, stopnie swobody = k − 2.
 */
export function eggerTest(effects: Numbers, ses: Numbers, level = 0.95): EggerResult {
  checkInputs(effects, ses, 'eggerTest');
  checkLevel(level, 'eggerTest');
  const k = effects.length;
  if (k < 3) throw new Error('eggerTest: potrzeba co najmniej 3 testów');
  const standardized = Float64Array.from({ length: k }, (_, i) => effects[i] / ses[i]);
  const precision = Float64Array.from({ length: k }, (_, i) => 1 / ses[i]);
  const fit = linearRegression([precision], standardized, { names: ['precyzja'], level });
  const row = fit.table[0];
  return {
    intercept: row.estimate, interceptSe: row.standardError, slope: fit.coefficients[1], t: row.statistic, df: fit.dfResidual,
    pValue: row.pValue, lower: row.lower, upper: row.upper, level,
    steps: [
      calcStep('standardized', 'efekt / błąd', Array.from(standardized)),
      calcStep('precision', '1 / błąd', Array.from(precision)),
      calcStep('intercept', 'wyraz wolny (asymetria)', row.estimate, 'prosta MNK: efekt/błąd = wyraz wolny + nachylenie × 1/błąd'),
      calcStep('t', 't', row.statistic, 'wyraz wolny / jego błąd'),
    ],
  };
}

/**
 * Liczba z szuflady Rosenthala (fail-safe N): ile niepublikowanych testów o średnim z = 0 trzeba by dołożyć,
 * żeby łączny wynik przestał być istotny (jednostronnie).
 * Wzór słowny: łączne z (Stouffer) = suma z / pierwiastek z (k + N);  szukamy N, przy którym = z krytyczne:
 *   N = (suma z / z krytyczne)² − k   (obcięte do 0).
 */
export function rosenthalFailSafeN(zs: Numbers, alpha = 0.05): { failSafeN: number; sumZ: number; zCritical: number } {
  if (zs.length === 0) throw new Error('rosenthalFailSafeN: brak testów');
  if (!(alpha > 0 && alpha < 1)) throw new Error('rosenthalFailSafeN: alfa z (0, 1)');
  let sumZ = 0;
  for (let i = 0; i < zs.length; i++) sumZ += zs[i];
  const zCritical = normalQuantile(1 - alpha);
  const failSafeN = Math.max(0, (sumZ / zCritical) ** 2 - zs.length);
  return { failSafeN, sumZ, zCritical };
}

export interface FileDrawerConfig {
  /** Ile testów naprawdę przeprowadzono. */
  studies: number;
  /** Prawdziwy efekt (ten sam we wszystkich testach), w jednostkach metryki. */
  trueEffect: number;
  /** Odchylenie metryki u pojedynczego gracza. */
  sd: number;
  /** Liczba graczy na grupę: losowo z zakresu min…max (włącznie). */
  minPerGroup: number;
  maxPerGroup: number;
  /** Próg istotności (dwustronny). */
  alpha: number;
  /** Szansa, że test NIEistotny (albo z efektem ujemnym) mimo wszystko trafi do raportu. */
  publishNonSignificant: number;
}

export const DEFAULT_FILE_DRAWER: FileDrawerConfig = {
  studies: 40, trueEffect: 0.1, sd: 1, minPerGroup: 30, maxPerGroup: 400, alpha: 0.05, publishNonSignificant: 0.1,
};

export interface FileDrawerResult {
  config: FileDrawerConfig;
  effects: Float64Array;
  standardErrors: Float64Array;
  perGroup: Uint32Array;
  pValues: Float64Array;
  /** 1 = test trafił do raportu. */
  published: Uint8Array;
  publishedCount: number;
  /** Efekt stały ze wszystkich testów (≈ prawda) i tylko z opublikowanych (zawyżony). */
  allMeta: MetaResult;
  publishedMeta: MetaResult | null;
  /** Zawyżenie = efekt z opublikowanych − prawdziwy efekt. */
  inflation: number;
  /** Test Eggera na opublikowanych (null przy < 3 opublikowanych). */
  egger: EggerResult | null;
}

/**
 * Symulacja „szuflady" (publication bias): przeprowadzamy wiele testów z tym samym prawdziwym efektem,
 * ale do raportu trafiają głównie te istotne z efektem dodatnim.
 * Każdy test: n graczy na grupę, błąd = odchylenie × pierwiastek z (2 / n), wynik = prawda + błąd × szum z dzwonu,
 * p dwustronne z rozkładu normalnego; publikujemy, gdy p < alfa i efekt > 0, a pozostałe z szansą publishNonSignificant.
 * Kolejność losowań na test: liczba graczy, szum, decyzja o publikacji (zawsze zużywana).
 */
export function simulateFileDrawer(config: Partial<FileDrawerConfig>, rng: Rng): FileDrawerResult {
  const c: FileDrawerConfig = { ...DEFAULT_FILE_DRAWER, ...config };
  if (!Number.isInteger(c.studies) || c.studies < 1) throw new Error('simulateFileDrawer: liczba testów musi być całkowita ≥ 1');
  if (!(c.sd > 0)) throw new Error('simulateFileDrawer: odchylenie musi być dodatnie');
  if (!(Number.isInteger(c.minPerGroup) && Number.isInteger(c.maxPerGroup) && c.minPerGroup >= 2 && c.maxPerGroup >= c.minPerGroup)) {
    throw new Error('simulateFileDrawer: liczebności grup całkowite, 2 ≤ min ≤ max');
  }
  if (!(c.publishNonSignificant >= 0 && c.publishNonSignificant <= 1)) throw new Error('simulateFileDrawer: szansa publikacji z [0, 1]');
  const k = c.studies;
  const effects = new Float64Array(k);
  const standardErrors = new Float64Array(k);
  const perGroup = new Uint32Array(k);
  const pValues = new Float64Array(k);
  const published = new Uint8Array(k);
  for (let i = 0; i < k; i++) {
    const n = rng.int(c.minPerGroup, c.maxPerGroup);
    const se = c.sd * Math.sqrt(2 / n);
    const estimate = c.trueEffect + se * rng.normal();
    const p = 2 * normalSf(Math.abs(estimate / se));
    const lucky = rng.float() < c.publishNonSignificant;
    perGroup[i] = n;
    standardErrors[i] = se;
    effects[i] = estimate;
    pValues[i] = p;
    published[i] = (p < c.alpha && estimate > 0) || lucky ? 1 : 0;
  }
  const pubEffects: number[] = [];
  const pubSes: number[] = [];
  for (let i = 0; i < k; i++) {
    if (published[i]) {
      pubEffects.push(effects[i]);
      pubSes.push(standardErrors[i]);
    }
  }
  const allMeta = fixedEffectMeta(effects, standardErrors);
  const publishedMeta = pubEffects.length > 0 ? fixedEffectMeta(pubEffects, pubSes) : null;
  return {
    config: c, effects, standardErrors, perGroup, pValues, published, publishedCount: pubEffects.length,
    allMeta, publishedMeta, inflation: publishedMeta ? publishedMeta.estimate - c.trueEffect : NaN,
    egger: pubEffects.length >= 3 ? eggerTest(pubEffects, pubSes) : null,
  };
}
