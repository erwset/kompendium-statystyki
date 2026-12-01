/**
 * EKSPERYMENTY A/B I BANDYCI — lekcje 14.10 (efekty sieciowe), 14.18 (A/B od początku do końca),
 * 14.19 (efekt nowości), 14.20 (efekty w segmentach), 14.21 (bandyci).
 *
 * Umowa kierunku (jak w całym katalogu testów): grupa A = kontrola (wariant 0), B = zmiana (wariant 1),
 * różnica = B − A; dodatnia różnica = metryka w B większa.
 *
 * SPIS FUNKCJI
 *   Przydział i kontrola proporcji (14.18)
 *     assignByHash(ids, shares?, salt?)           — wariant z koszyka skrótu identyfikatora (stały między dniami, bez losowania)
 *     sampleRatioMismatch(counts, shares?, alpha?) — kontrola proporcji (SRM): test chi² liczebności wariantów względem planu
 *   Porównanie wariantów (14.18)
 *     compareProportions(sA, nA, sB, nB, level?)  — różnica odsetków z przedziałem (Wald i Newcombe), test z, wzrost względny z przedziałem
 *     compareMeans(a, b, level?)                  — różnica średnich (Welch) z przedziałem, wzrost względny z przedziałem (metoda delta)
 *     guardrailCheck(metrics, level?)             — metryki zabezpieczające: czy pogorszenie mieści się w tolerancji ('ok' | 'harm' | 'unclear')
 *     analyzeABTest(input)                        — cały test: liczebności, SRM, metryka główna (+ CUPED z causal.ts), zabezpieczenia, decyzja
 *   Efekt w czasie ekspozycji (14.19)
 *     effectByExposureDay(day, variant, values, level?) — różnica B − A osobno dla każdego dnia od pierwszego kontaktu
 *     fitNoveltyCurve(days, effects, weights?, halfLives?) — efekt(dzień) = trwały + nowość × 0,5^(dzień / półokres); MNK + siatka półokresów
 *   Efekty w segmentach (14.20)
 *     segmentEffects(values, variant, segments, options?) — efekt w każdym segmencie, poprawka na wiele porównań (htest-multiple),
 *                                                          ściąganie do średniej (shrink.shrinkMeans), niejednorodność Q (meta.ts)
 *   Losowanie po klastrach (14.10)
 *     clusterRobustComparison(values, variant, clusters, level?) — różnica z błędem naiwnym i z błędem grupowym (CR1), ICC, efekt schematu
 *     simulateInterference(config, rng)          — mecze z efektem przelewającym się na przeciwników: losowanie graczy / drużyn / meczów
 *     DEFAULT_INTERFERENCE                        — domyślne ustawienia tej symulacji
 *   Bandyci (14.21)
 *     thompsonSampling(rates, horizon, rng, prior?) — losowanie Thompsona z przekonaniami beta–dwumianowymi
 *     epsilonGreedy(rates, horizon, epsilon, rng)    — epsilon-zachłanny: z szansą ε losowy wariant, inaczej najlepszy dotąd
 *     equalSplit(rates, horizon, rng)                — równy podział (po kolei A, B, A, B, …) jako punkt odniesienia
 *     compareBandits(rates, horizon, reps, rng, epsilon?) — średnia strata (regret) w czasie dla trzech strategii z wielu powtórzeń
 *     probabilityBest(successes, failures, draws, rng, prior?) — szansa, że każdy wariant jest najlepszy (Monte Carlo z przekonań beta)
 *
 * KONWENCJE i odstępstwa od scipy / statsmodels (statsmodels w środowisku nie ma; wzorce z numpy/scipy):
 *   • compareProportions: przedział Walda bez łączenia grup; wartość p z testu z Z ŁĄCZONYM odsetkiem
 *     (jak statsmodels proportions_ztest) — przedział i test mogą się więc minimalnie nie zgadzać przy granicy.
 *     Wzrost względny = pB / pA − 1, przedział z ln(pB / pA) ± z × pierwiastek z ((1 − pA)/sA + (1 − pB)/sB) (metoda delta).
 *   • compareMeans: Welch (scipy.stats.ttest_ind(b, a, equal_var=False)); wzrost względny = różnica / średnia A,
 *     przedział normalny z metody delta (bez kowariancji — grupy niezależne).
 *   • sampleRatioMismatch: domyślne alfa = 0,001 (zwyczaj w praktyce A/B: SRM to alarm, nie odkrycie).
 *   • guardrailCheck: przedział dwustronny na poziomie `level`; 'ok' = najgorszy koniec przedziału pogarsza o ≤ tolerancja;
 *     'harm' = cały przedział po stronie pogorszenia (i nie 'ok'); inaczej 'unclear'.
 *   • effectByExposureDay: błąd jak u Welcha, przedział NORMALNY (z), dni z < 2 graczami w grupie → NaN.
 *   • clusterRobustComparison: regresja wartość ~ wariant; błąd grupowy CR1 (models.clusterCovariance), przedział t z G − 1 stopniami
 *     (jak Stata / statsmodels cov_type='cluster' z use_t); błąd naiwny = klasyczny MNK (równe rozrzuty).
 *   • Bandyci: strata (regret) = suma po krokach (najlepsza prawdziwa szansa − prawdziwa szansa wybranego wariantu)
 *     — „oczekiwana" strata, bez szumu nagród. Remisy przy wyborze → wariant o mniejszym numerze.
 */
import { normalQuantile, normalSf, sampleBeta, tQuantile, tSf } from './dist';
import { mean, variance, type Category } from './describe';
import { diffProportionsCI, standardErrorDiffMeans } from './estimate';
import { hashBucket } from './generators';
import { chiSquareGoodnessOfFit } from './htest-fit';
import { adjustPValues, type AdjustMethod } from './htest-multiple';
import { welchTTest } from './htest-two';
import { calcStep, clusterCovariance, linearRegression, type CalcStep } from './models';
import { cupedDiffMeans } from './causal';
import { shrinkMeans, type NormalPrior } from './shrink';
import { intraclassCorrelation } from './sampling';
import { heterogeneity, type Heterogeneity } from './meta';
import type { Rng } from './rng';

type Numbers = ArrayLike<number>;

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom musi być z zakresu (0, 1), dostałem ${level}`);
}

function zFor(level: number): number {
  return normalQuantile(0.5 + level / 2);
}

// ═══════════════════════════════ przydział i SRM ═══════════════════════════════

const HASH_BUCKETS = 10000;

/**
 * Przydział przez skrót identyfikatora (hash-based assignment).
 * Wzór słowny: koszyk = skrót(identyfikator, sól) modulo 10 000;  wariant = pierwszy, dla którego koszyk < 10 000 × suma udziałów do niego.
 * Ten sam gracz zawsze trafia do tego samego wariantu (bez losowania i bez zapamiętywania), a inna „sól"
 * (salt) daje inny, niezależny podział — każdy eksperyment powinien mieć własną sól.
 */
export function assignByHash(ids: ArrayLike<number | string>, shares: readonly number[] = [0.5, 0.5], salt = 0): Uint8Array {
  if (shares.length < 1 || shares.length > 255) throw new Error('assignByHash: od 1 do 255 wariantów');
  let total = 0;
  for (const s of shares) {
    if (!(s >= 0)) throw new Error('assignByHash: udziały muszą być nieujemne');
    total += s;
  }
  if (!(total > 0)) throw new Error('assignByHash: suma udziałów musi być dodatnia');
  const limits: number[] = [];
  let acc = 0;
  for (const s of shares) {
    acc += s / total;
    limits.push(Math.round(acc * HASH_BUCKETS));
  }
  limits[limits.length - 1] = HASH_BUCKETS;
  const out = new Uint8Array(ids.length);
  for (let i = 0; i < ids.length; i++) {
    const bucket = hashBucket(ids[i], HASH_BUCKETS, salt);
    let v = 0;
    while (bucket >= limits[v]) v++;
    out[i] = v;
  }
  return out;
}

export interface SrmResult {
  counts: number[];
  expected: number[];
  observedShares: number[];
  expectedShares: number[];
  statistic: number;
  df: number;
  pValue: number;
  alpha: number;
  /** true = proporcje niezgodne z planem — wyniku testu nie wolno interpretować, trzeba naprawić przydział. */
  mismatch: boolean;
  steps: CalcStep[];
}

/**
 * Kontrola proporcji (sample ratio mismatch, SRM): czy liczebności wariantów pasują do planowanego podziału.
 * Wzór słowny: oczekiwana liczebność = wszyscy × planowany udział;  chi² = suma (zaobserwowana − oczekiwana)² / oczekiwana;
 *   p z rozkładu chi² o (liczba wariantów − 1) stopniach. Bardzo małe p = przydział albo zbieranie danych jest zepsute.
 */
export function sampleRatioMismatch(counts: readonly number[], shares?: readonly number[], alpha = 0.001): SrmResult {
  if (counts.length < 2) throw new Error('sampleRatioMismatch: potrzeba co najmniej 2 wariantów');
  const expectedShares = shares ? [...shares] : new Array<number>(counts.length).fill(1 / counts.length);
  if (expectedShares.length !== counts.length) throw new Error('sampleRatioMismatch: tyle udziałów, ile wariantów');
  const shareSum = expectedShares.reduce((a, b) => a + b, 0);
  const normShares = expectedShares.map((s) => s / shareSum);
  const total = counts.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new Error('sampleRatioMismatch: brak jednostek');
  const test = chiSquareGoodnessOfFit(counts, normShares);
  const expected = normShares.map((s) => s * total);
  return {
    counts: [...counts], expected, observedShares: counts.map((c) => c / total), expectedShares: normShares,
    statistic: test.statistic, df: test.df ?? counts.length - 1, pValue: test.pValue, alpha, mismatch: test.pValue < alpha,
    steps: [
      calcStep('expected', 'oczekiwane liczebności', expected, 'wszyscy × planowany udział'),
      calcStep('chi2', 'chi²', test.statistic, 'suma (zaobserwowana − oczekiwana)² / oczekiwana'),
      calcStep('pValue', 'wartość p', test.pValue),
    ],
  };
}

// ═══════════════════════════════ porównanie wariantów ═══════════════════════════════

export interface ProportionComparison {
  pA: number;
  pB: number;
  /** pB − pA. */
  difference: number;
  standardError: number;
  lower: number;
  upper: number;
  /** Przedział Newcombe'a (lepszy przy rzadkich zdarzeniach). */
  newcombeLower: number;
  newcombeUpper: number;
  /** Test z łączonym odsetkiem. */
  z: number;
  pValue: number;
  /** Wzrost względny pB / pA − 1 i jego przedział (NaN, gdy sA = 0 albo sB = 0). */
  relativeLift: number;
  relativeLower: number;
  relativeUpper: number;
  level: number;
  steps: CalcStep[];
}

/**
 * Porównanie odsetków (np. odsetek graczy, którzy ukończyli samouczek).
 * Wzór słowny:
 *   odsetek = sukcesy / liczba graczy;  różnica = odsetek B − odsetek A,
 *   błąd różnicy = pierwiastek z (pA(1 − pA)/nA + pB(1 − pB)/nB),  przedział = różnica ± z × błąd,
 *   test: odsetek łączny = (sA + sB) / (nA + nB),  z = różnica / pierwiastek z (łączny × (1 − łączny) × (1/nA + 1/nB)).
 */
export function compareProportions(successesA: number, nA: number, successesB: number, nB: number, level = 0.95): ProportionComparison {
  checkLevel(level, 'compareProportions');
  const wald = diffProportionsCI(successesA, nA, successesB, nB, level, 'wald');
  const newcombe = diffProportionsCI(successesA, nA, successesB, nB, level, 'newcombe');
  const pA = successesA / nA;
  const pB = successesB / nB;
  const difference = pB - pA;
  const standardError = Math.sqrt((pA * (1 - pA)) / nA + (pB * (1 - pB)) / nB);
  const pooled = (successesA + successesB) / (nA + nB);
  const pooledSe = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  const z = pooledSe > 0 ? difference / pooledSe : difference === 0 ? 0 : NaN;
  const pValue = Number.isNaN(z) ? NaN : pooledSe > 0 ? 2 * normalSf(Math.abs(z)) : 1;
  let relativeLift = NaN, relativeLower = NaN, relativeUpper = NaN;
  if (successesA > 0 && successesB > 0) {
    const logRatio = Math.log(pB / pA);
    const seLog = Math.sqrt((1 - pA) / successesA + (1 - pB) / successesB);
    const zc = zFor(level);
    relativeLift = pB / pA - 1;
    relativeLower = Math.exp(logRatio - zc * seLog) - 1;
    relativeUpper = Math.exp(logRatio + zc * seLog) - 1;
  }
  return {
    pA, pB, difference, standardError, lower: wald.lower, upper: wald.upper, newcombeLower: newcombe.lower, newcombeUpper: newcombe.upper,
    z, pValue, relativeLift, relativeLower, relativeUpper, level,
    steps: [
      calcStep('pA', 'odsetek A', pA, 'sukcesy A / gracze A'),
      calcStep('pB', 'odsetek B', pB, 'sukcesy B / gracze B'),
      calcStep('difference', 'różnica', difference, 'odsetek B − odsetek A'),
      calcStep('standardError', 'błąd różnicy', standardError, 'pierwiastek z (pA(1 − pA)/nA + pB(1 − pB)/nB)'),
      calcStep('pooled', 'odsetek łączny', pooled, '(sukcesy A + sukcesy B) / (gracze A + gracze B)'),
      calcStep('z', 'z', z, 'różnica / pierwiastek z (łączny × (1 − łączny) × (1/nA + 1/nB))'),
    ],
  };
}

export interface MeansComparison {
  meanA: number;
  meanB: number;
  nA: number;
  nB: number;
  difference: number;
  standardError: number;
  df: number;
  lower: number;
  upper: number;
  t: number;
  pValue: number;
  relativeLift: number;
  relativeLower: number;
  relativeUpper: number;
  level: number;
  steps: CalcStep[];
}

/**
 * Porównanie średnich (np. minuty gry na gracza) testem Welcha.
 * Wzór słowny: różnica = średnia B − średnia A;  błąd = pierwiastek z (wariancja A / nA + wariancja B / nB);
 *   przedział = różnica ± kwantyl t(df Welcha) × błąd;  wzrost względny = różnica / średnia A,
 *   błąd wzrostu ≈ pierwiastek z (błąd B² / średnia A² + średnia B² × błąd A² / średnia A⁴)   (metoda delta).
 */
export function compareMeans(a: Numbers, b: Numbers, level = 0.95): MeansComparison {
  checkLevel(level, 'compareMeans');
  if (a.length < 2 || b.length < 2) throw new Error('compareMeans: potrzeba co najmniej 2 wartości w każdej grupie');
  const test = welchTTest(a, b, 'two-sided', level);
  const meanA = mean(a);
  const meanB = mean(b);
  const difference = meanB - meanA;
  const standardError = standardErrorDiffMeans(a, b);
  const df = test.df ?? NaN;
  const seA2 = variance(a) / a.length;
  const seB2 = variance(b) / b.length;
  const relativeLift = difference / meanA;
  const relSe = Math.sqrt(seB2 / meanA ** 2 + (meanB ** 2 * seA2) / meanA ** 4);
  const zc = zFor(level);
  return {
    meanA, meanB, nA: a.length, nB: b.length, difference, standardError, df,
    lower: test.ci?.lower ?? NaN, upper: test.ci?.upper ?? NaN, t: test.statistic, pValue: test.pValue,
    relativeLift, relativeLower: relativeLift - zc * relSe, relativeUpper: relativeLift + zc * relSe, level,
    steps: [
      calcStep('meanA', 'średnia A', meanA),
      calcStep('meanB', 'średnia B', meanB),
      calcStep('difference', 'różnica', difference, 'średnia B − średnia A'),
      calcStep('standardError', 'błąd różnicy', standardError, 'pierwiastek z (wariancja A / nA + wariancja B / nB)'),
      calcStep('df', 'stopnie swobody (Welch)', df),
      calcStep('t', 't', test.statistic, 'różnica / błąd'),
    ],
  };
}

export interface GuardrailMetric {
  name: string;
  a: Numbers;
  b: Numbers;
  /** Czy większa wartość jest lepsza (np. retencja: tak; czas klatki, awarie: nie). */
  higherIsBetter: boolean;
  /** Największe akceptowalne pogorszenie (w jednostkach metryki, ≥ 0). */
  tolerance: number;
}

export type GuardrailStatus = 'ok' | 'harm' | 'unclear';

export interface GuardrailRow {
  name: string;
  difference: number;
  lower: number;
  upper: number;
  /** Najgorszy możliwy (w przedziale) wpływ, wyrażony jako pogorszenie (dodatnie = gorzej). */
  worstHarm: number;
  /** Najłagodniejszy wpływ w przedziale, jako pogorszenie. */
  leastHarm: number;
  tolerance: number;
  status: GuardrailStatus;
}

/**
 * Metryki zabezpieczające (guardrails): zmiana nie może czegoś zepsuć.
 * Wzór słowny: pogorszenie = −różnica, gdy większe jest lepsze; = różnica, gdy mniejsze jest lepsze.
 *   najgorszy koniec przedziału ≤ tolerancja → 'ok' (wykazaliśmy, że szkoda jest najwyżej do przyjęcia);
 *   cały przedział po stronie pogorszenia → 'harm';  inaczej → 'unclear' (za mało danych, żeby rozstrzygnąć).
 */
export function guardrailCheck(metrics: readonly GuardrailMetric[], level = 0.95): GuardrailRow[] {
  checkLevel(level, 'guardrailCheck');
  return metrics.map((m) => {
    if (!(m.tolerance >= 0)) throw new Error(`guardrailCheck: tolerancja metryki „${m.name}" musi być ≥ 0`);
    const c = compareMeans(m.a, m.b, level);
    const worstHarm = m.higherIsBetter ? -c.lower : c.upper;
    const leastHarm = m.higherIsBetter ? -c.upper : c.lower;
    const status: GuardrailStatus = worstHarm <= m.tolerance ? 'ok' : leastHarm > 0 ? 'harm' : 'unclear';
    return { name: m.name, difference: c.difference, lower: c.lower, upper: c.upper, worstHarm, leastHarm, tolerance: m.tolerance, status };
  });
}

export interface ABTestInput {
  /** Wariant każdego gracza: 0 = A (kontrola), 1 = B (zmiana). */
  variant: ArrayLike<number>;
  /** Metryka główna każdego gracza. */
  primary: Numbers;
  /** Ta sama metryka sprzed testu (do CUPED); opcjonalnie. */
  covariate?: Numbers;
  primaryHigherIsBetter?: boolean;
  /** Planowany podział [A, B], domyślnie [0,5; 0,5]. */
  expectedShares?: [number, number];
  guardrails?: { name: string; values: Numbers; higherIsBetter: boolean; tolerance: number }[];
  level?: number;
  srmAlpha?: number;
}

export type ABDecision = 'ship' | 'dont-ship' | 'inconclusive' | 'fix-assignment';

export interface ABTestReport {
  counts: [number, number];
  srm: SrmResult;
  primary: MeansComparison;
  cuped: ReturnType<typeof cupedDiffMeans> | null;
  guardrails: GuardrailRow[];
  decision: ABDecision;
  /** Uzasadnienie decyzji słowami, po polsku. */
  reasons: string[];
  steps: CalcStep[];
}

function splitByVariant(values: Numbers, variant: ArrayLike<number>): [number[], number[]] {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (variant[i] === 0) a.push(values[i]);
    else if (variant[i] === 1) b.push(values[i]);
    else throw new Error(`analyzeABTest: wariant musi być 0 albo 1, dostałem ${variant[i]}`);
  }
  return [a, b];
}

/**
 * Analiza testu A/B od początku do końca (lekcja 14.18), w kolejności, w jakiej robi ją analityk:
 *   1. policz graczy w wariantach i sprawdź proporcje (SRM) — przy alarmie STOP: wynik jest niewiarygodny,
 *   2. metryka główna: różnica z przedziałem (Welch); jeśli jest pomiar sprzed testu — także po CUPED (węższy przedział),
 *   3. metryki zabezpieczające: czy nic się nie zepsuło,
 *   4. decyzja: 'fix-assignment' (SRM) → 'dont-ship' (szkoda w zabezpieczeniach albo przedział cały po złej stronie)
 *      → 'ship' (przedział cały po dobrej stronie) → 'inconclusive'.
 */
export function analyzeABTest(input: ABTestInput): ABTestReport {
  const level = input.level ?? 0.95;
  const higherIsBetter = input.primaryHigherIsBetter ?? true;
  if (input.variant.length !== input.primary.length) throw new Error('analyzeABTest: wariant i metryka muszą mieć tę samą długość');
  const [pa, pb] = splitByVariant(input.primary, input.variant);
  const counts: [number, number] = [pa.length, pb.length];
  const srm = sampleRatioMismatch(counts, input.expectedShares ?? [0.5, 0.5], input.srmAlpha ?? 0.001);
  const primary = compareMeans(pa, pb, level);
  let cuped: ABTestReport['cuped'] = null;
  if (input.covariate) {
    if (input.covariate.length !== input.primary.length) throw new Error('analyzeABTest: pomiar sprzed testu musi mieć tę samą długość');
    const [xa, xb] = splitByVariant(input.covariate, input.variant);
    cuped = cupedDiffMeans(pa, xa, pb, xb, level);
  }
  const guardrails = guardrailCheck(
    (input.guardrails ?? []).map((g) => {
      const [ga, gb] = splitByVariant(g.values, input.variant);
      return { name: g.name, a: ga, b: gb, higherIsBetter: g.higherIsBetter, tolerance: g.tolerance };
    }),
    level,
  );
  const lower = cuped ? cuped.adjusted.lower : primary.lower;
  const upper = cuped ? cuped.adjusted.upper : primary.upper;
  const good = higherIsBetter ? lower > 0 : upper < 0;
  const bad = higherIsBetter ? upper < 0 : lower > 0;
  const reasons: string[] = [];
  let decision: ABDecision;
  const harmed = guardrails.filter((g) => g.status === 'harm');
  if (srm.mismatch) {
    decision = 'fix-assignment';
    reasons.push(`Proporcje wariantów ${counts[0]} : ${counts[1]} nie pasują do planu (p = ${srm.pValue.toExponential(2)}) — najpierw napraw przydział albo zbieranie danych.`);
  } else if (harmed.length > 0) {
    decision = 'dont-ship';
    reasons.push(`Metryki zabezpieczające pogorszone: ${harmed.map((g) => g.name).join(', ')}.`);
  } else if (bad) {
    decision = 'dont-ship';
    reasons.push('Cały przedział metryki głównej leży po złej stronie zera.');
  } else if (good) {
    decision = 'ship';
    reasons.push('Cały przedział metryki głównej leży po dobrej stronie zera, a zabezpieczenia nie pokazują szkody.');
  } else {
    decision = 'inconclusive';
    reasons.push('Przedział metryki głównej obejmuje zero — za mało danych, żeby rozstrzygnąć.');
  }
  const unclear = guardrails.filter((g) => g.status === 'unclear');
  if (!srm.mismatch && unclear.length > 0) reasons.push(`Nierozstrzygnięte zabezpieczenia: ${unclear.map((g) => g.name).join(', ')}.`);
  return {
    counts, srm, primary, cuped, guardrails, decision, reasons,
    steps: [
      calcStep('counts', 'gracze w wariantach', counts),
      calcStep('srmP', 'wartość p kontroli proporcji', srm.pValue),
      calcStep('difference', 'różnica metryki głównej', primary.difference, 'średnia B − średnia A'),
      calcStep('interval', 'przedział użyty do decyzji', [lower, upper], cuped ? 'po CUPED' : 'surowy (Welch)'),
    ],
  };
}

// ═══════════════════════════════ efekt w czasie ekspozycji ═══════════════════════════════

export interface ExposureDayRow {
  day: number;
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  difference: number;
  standardError: number;
  lower: number;
  upper: number;
}

/**
 * Efekt po dniu od pierwszego kontaktu ze zmianą (lekcja 14.19).
 * Każdy wiersz danych: dzień ekspozycji (0 = dzień pierwszego kontaktu), wariant, wartość metryki.
 * Dla każdego dnia osobno: różnica = średnia B − średnia A,  błąd = pierwiastek z (wariancja A / nA + wariancja B / nB),
 *   przedział = różnica ± z × błąd. Spadająca krzywa = efekt nowości (gracze reagują na „nowe", potem się przyzwyczajają).
 */
export function effectByExposureDay(day: ArrayLike<number>, variant: ArrayLike<number>, values: Numbers, level = 0.95): ExposureDayRow[] {
  checkLevel(level, 'effectByExposureDay');
  if (day.length !== values.length || variant.length !== values.length) throw new Error('effectByExposureDay: różne długości kolumn');
  let maxDay = -1;
  for (let i = 0; i < day.length; i++) {
    if (!(Number.isInteger(day[i]) && day[i] >= 0)) throw new Error('effectByExposureDay: dzień ekspozycji musi być całkowity ≥ 0');
    if (day[i] > maxDay) maxDay = day[i];
  }
  const D = maxDay + 1;
  // sumy i sumy kwadratów w jednym przejściu, osobno dla (dzień, wariant)
  const n = [new Float64Array(D), new Float64Array(D)];
  const s = [new Float64Array(D), new Float64Array(D)];
  const s2 = [new Float64Array(D), new Float64Array(D)];
  for (let i = 0; i < values.length; i++) {
    const v = variant[i];
    if (v !== 0 && v !== 1) throw new Error('effectByExposureDay: wariant musi być 0 albo 1');
    n[v][day[i]]++;
    s[v][day[i]] += values[i];
    s2[v][day[i]] += values[i] * values[i];
  }
  const z = zFor(level);
  const rows: ExposureDayRow[] = [];
  for (let d = 0; d < D; d++) {
    const nA = n[0][d], nB = n[1][d];
    const meanA = nA > 0 ? s[0][d] / nA : NaN;
    const meanB = nB > 0 ? s[1][d] / nB : NaN;
    // wariancja (n − 1) = (suma kwadratów − n × średnia²) / (n − 1)
    const varA = nA > 1 ? Math.max(0, s2[0][d] - nA * meanA * meanA) / (nA - 1) : NaN;
    const varB = nB > 1 ? Math.max(0, s2[1][d] - nB * meanB * meanB) / (nB - 1) : NaN;
    const standardError = Math.sqrt(varA / nA + varB / nB);
    const difference = meanB - meanA;
    rows.push({ day: d, nA, nB, meanA, meanB, difference, standardError, lower: difference - z * standardError, upper: difference + z * standardError });
  }
  return rows;
}

export interface NoveltyFit {
  /** Efekt trwały (po wygaśnięciu nowości). */
  longRun: number;
  /** Dodatek nowości w dniu 0. */
  novelty: number;
  /** Po ilu dniach dodatek nowości spada o połowę. */
  halfLife: number;
  /** Ważona suma kwadratów reszt przy najlepszym półokresie. */
  sse: number;
  /** Krzywa SSE dla każdego sprawdzanego półokresu (do wykresu). */
  halfLives: Float64Array;
  sseByHalfLife: Float64Array;
  /** Efekt przewidywany przez model w dniu d. */
  curve(day: number): number;
}

/**
 * Dopasowanie krzywej efektu nowości: efekt(dzień) = trwały + nowość × 0,5^(dzień / półokres).
 * Algorytm: dla każdego półokresu z siatki x = 0,5^(dzień / półokres) i zwykła (ważona) prosta MNK y = trwały + nowość × x
 *   (wzory zamknięte: nachylenie = kowariancja ważona / wariancja ważona x); wybieramy półokres z najmniejszą sumą kwadratów reszt.
 * Wagi zwykle = 1 / błąd² z effectByExposureDay (dni z mniejszą liczbą graczy ważą mniej).
 */
export function fitNoveltyCurve(days: Numbers, effects: Numbers, weights?: Numbers, halfLives?: Numbers): NoveltyFit {
  if (days.length !== effects.length || (weights && weights.length !== effects.length)) throw new Error('fitNoveltyCurve: różne długości');
  const grid = halfLives ? Float64Array.from(halfLives as ArrayLike<number>) : Float64Array.from({ length: 60 }, (_, i) => (i + 1) * 0.5);
  const idx: number[] = [];
  for (let i = 0; i < days.length; i++) {
    const w = weights ? weights[i] : 1;
    if (Number.isFinite(effects[i]) && Number.isFinite(w) && w > 0) idx.push(i);
  }
  if (idx.length < 3) throw new Error('fitNoveltyCurve: potrzeba co najmniej 3 dni z efektem');
  const sseByHalfLife = new Float64Array(grid.length);
  let best = { sse: Infinity, longRun: NaN, novelty: NaN, halfLife: NaN };
  for (let g = 0; g < grid.length; g++) {
    const h = grid[g];
    if (!(h > 0)) throw new Error('fitNoveltyCurve: półokresy muszą być dodatnie');
    let sw = 0, sx = 0, sy = 0;
    for (const i of idx) {
      const w = weights ? weights[i] : 1;
      const x = Math.pow(0.5, days[i] / h);
      sw += w;
      sx += w * x;
      sy += w * effects[i];
    }
    const mx = sx / sw, my = sy / sw;
    let sxx = 0, sxy = 0;
    for (const i of idx) {
      const w = weights ? weights[i] : 1;
      const x = Math.pow(0.5, days[i] / h);
      sxx += w * (x - mx) ** 2;
      sxy += w * (x - mx) * (effects[i] - my);
    }
    const novelty = sxx > 0 ? sxy / sxx : 0;
    const longRun = my - novelty * mx;
    let sse = 0;
    for (const i of idx) {
      const w = weights ? weights[i] : 1;
      sse += w * (effects[i] - longRun - novelty * Math.pow(0.5, days[i] / h)) ** 2;
    }
    sseByHalfLife[g] = sse;
    if (sse < best.sse) best = { sse, longRun, novelty, halfLife: h };
  }
  const { longRun, novelty, halfLife } = best;
  return { ...best, halfLives: grid, sseByHalfLife, curve: (d: number) => longRun + novelty * Math.pow(0.5, d / halfLife) };
}

// ═══════════════════════════════ efekty w segmentach ═══════════════════════════════

export interface SegmentRow {
  segment: Category;
  nA: number;
  nB: number;
  difference: number;
  standardError: number;
  lower: number;
  upper: number;
  pValue: number;
  /** p po poprawce na wiele porównań. */
  adjustedP: number;
  rejected: boolean;
  /** Efekt ściągnięty do średniej efektów (empiryczny Bayes) i jego przedział. */
  shrunkEffect: number;
  shrunkLower: number;
  shrunkUpper: number;
  /** Waga własnego wyniku segmentu w ściąganiu (0…1). */
  shrinkWeight: number;
}

export interface SegmentEffects {
  rows: SegmentRow[];
  /** Segmenty pominięte (mniej niż 2 graczy w którejś grupie). */
  skipped: Category[];
  overall: MeansComparison;
  /** Czy efekty segmentów różnią się bardziej niż szum (Q Cochrana, I²). */
  heterogeneity: Heterogeneity;
  prior: NormalPrior;
  method: AdjustMethod;
  alpha: number;
}

/**
 * Efekty w segmentach (lekcja 14.20): ten sam test A/B rozbity na grupy (sprzęt, staż…).
 * Dla każdego segmentu: różnica B − A, błąd i p (Welch). Potem:
 *   • poprawka na wiele porównań (domyślnie Holm): przy 12 segmentach kilka „wygranych" pojawi się z samego przypadku,
 *   • ściąganie: efekt ściągnięty = waga × efekt segmentu + (1 − waga) × średnia efektów,
 *     waga = rozrzut prawdziwych efektów / (rozrzut prawdziwych efektów + błąd segmentu²) — mały segment ściągany mocniej,
 *   • niejednorodność Q: czy segmenty w ogóle różnią się bardziej, niż wynikałoby z szumu.
 */
export function segmentEffects(
  values: Numbers, variant: ArrayLike<number>, segments: ArrayLike<Category>,
  options: { level?: number; method?: AdjustMethod; alpha?: number } = {},
): SegmentEffects {
  const level = options.level ?? 0.95;
  const method = options.method ?? 'holm';
  const alpha = options.alpha ?? 0.05;
  if (values.length !== variant.length || values.length !== segments.length) throw new Error('segmentEffects: różne długości kolumn');
  const groups = new Map<Category, [number[], number[]]>();
  const allA: number[] = [];
  const allB: number[] = [];
  for (let i = 0; i < values.length; i++) {
    let g = groups.get(segments[i]);
    if (!g) {
      g = [[], []];
      groups.set(segments[i], g);
    }
    if (variant[i] === 0) {
      g[0].push(values[i]);
      allA.push(values[i]);
    } else if (variant[i] === 1) {
      g[1].push(values[i]);
      allB.push(values[i]);
    } else throw new Error('segmentEffects: wariant musi być 0 albo 1');
  }
  const used: { segment: Category; c: MeansComparison }[] = [];
  const skipped: Category[] = [];
  for (const [segment, [a, b]] of groups) {
    if (a.length < 2 || b.length < 2) skipped.push(segment);
    else used.push({ segment, c: compareMeans(a, b, level) });
  }
  if (used.length < 2) throw new Error('segmentEffects: potrzeba co najmniej 2 segmentów z ≥ 2 graczami w każdej grupie');
  const effects = used.map((u) => u.c.difference);
  const ses = used.map((u) => u.c.standardError);
  const adjusted = adjustPValues(used.map((u) => u.c.pValue), method, alpha);
  const shrunk = shrinkMeans(effects, ses, { level });
  const rows: SegmentRow[] = used.map((u, i) => ({
    segment: u.segment, nA: u.c.nA, nB: u.c.nB, difference: u.c.difference, standardError: u.c.standardError,
    lower: u.c.lower, upper: u.c.upper, pValue: u.c.pValue, adjustedP: adjusted.adjusted[i], rejected: adjusted.rejected[i],
    shrunkEffect: shrunk.groups[i].shrunkMean, shrunkLower: shrunk.groups[i].lower, shrunkUpper: shrunk.groups[i].upper,
    shrinkWeight: shrunk.groups[i].weight,
  }));
  return { rows, skipped, overall: compareMeans(allA, allB, level), heterogeneity: heterogeneity(effects, ses), prior: shrunk.prior, method, alpha };
}

// ═══════════════════════════════ losowanie po klastrach i interferencja ═══════════════════════════════

export interface ClusterComparison {
  difference: number;
  /** Błąd i przedział „jak gdyby gracze byli niezależni" (zwykła MNK). */
  naive: { standardError: number; lower: number; upper: number; pValue: number; df: number };
  /** Błąd grupowy CR1 i przedział t z G − 1 stopniami. */
  clustered: { standardError: number; lower: number; upper: number; pValue: number; df: number };
  clusters: number;
  averageClusterSize: number;
  /** Korelacja wewnątrzgrupowa metryki (ICC(1)) i efekt schematu = 1 + (średnia wielkość − 1) × ICC. */
  icc: number;
  designEffect: number;
  /** Błąd grupowy / błąd naiwny — ile razy naiwny przedział jest za wąski. */
  seRatio: number;
  level: number;
  steps: CalcStep[];
}

/**
 * Porównanie wariantów, gdy losowano CAŁE grupy (mecze, serwery, drużyny) — lekcja 14.10.
 * Gracze z jednego meczu są do siebie podobni, więc „niezależnych" informacji jest mniej niż graczy.
 * Wzór słowny: różnica = średnia B − średnia A (współczynnik regresji wartość ~ wariant);
 *   błąd grupowy: dla każdej grupy suma (x × reszta), „kanapka" (X'X)⁻¹ × suma iloczynów × (X'X)⁻¹ × G/(G − 1) × (n − 1)/(n − 2);
 *   przybliżenie: błąd grupowy² ≈ błąd naiwny² × efekt schematu.
 */
export function clusterRobustComparison(values: Numbers, variant: ArrayLike<number>, clusters: ArrayLike<number | string>, level = 0.95): ClusterComparison {
  checkLevel(level, 'clusterRobustComparison');
  if (values.length !== variant.length || values.length !== clusters.length) throw new Error('clusterRobustComparison: różne długości kolumn');
  for (let i = 0; i < variant.length; i++) if (variant[i] !== 0 && variant[i] !== 1) throw new Error('clusterRobustComparison: wariant 0 albo 1');
  const fit = linearRegression([variant], values, { names: ['wariant B'], level });
  const difference = fit.coefficients[1];
  const naiveRow = fit.table[1];
  const cl = clusterCovariance(fit, clusters);
  const clusteredSe = Math.sqrt(cl.covariance[1][1]);
  const tCrit = tQuantile(0.5 + level / 2, cl.df);
  const tStat = difference / clusteredSe;
  const iccResult = intraclassCorrelation(values, clusters);
  const averageClusterSize = values.length / cl.groups;
  const deff = 1 + (averageClusterSize - 1) * iccResult.icc;
  return {
    difference,
    naive: { standardError: naiveRow.standardError, lower: naiveRow.lower, upper: naiveRow.upper, pValue: naiveRow.pValue, df: fit.dfResidual },
    clustered: { standardError: clusteredSe, lower: difference - tCrit * clusteredSe, upper: difference + tCrit * clusteredSe, pValue: 2 * tSf(Math.abs(tStat), cl.df), df: cl.df },
    clusters: cl.groups, averageClusterSize, icc: iccResult.icc, designEffect: deff, seRatio: clusteredSe / naiveRow.standardError, level,
    steps: [
      calcStep('difference', 'różnica', difference, 'średnia B − średnia A'),
      calcStep('naiveSe', 'błąd naiwny', naiveRow.standardError, 'jak gdyby każdy gracz był niezależny'),
      calcStep('clusteredSe', 'błąd grupowy', clusteredSe, 'kanapka z sum po grupach (CR1)'),
      calcStep('icc', 'korelacja wewnątrzgrupowa', iccResult.icc),
      calcStep('designEffect', 'efekt schematu', deff, '1 + (średnia wielkość grupy − 1) × korelacja'),
    ],
  };
}

export type InterferenceDesign = 'player' | 'team' | 'match';

export interface InterferenceConfig {
  /** Liczba meczów w jednym teście. */
  matches: number;
  /** Graczy w drużynie (mecz = dwie drużyny). */
  teamSize: number;
  /** Udział jednostek dostających zmianę. */
  treatShare: number;
  /** Efekt bezpośredni: o ile rośnie wynik gracza, który ma zmianę. */
  directEffect: number;
  /** Efekt przelewający się: o ile zmienia się wynik gracza, gdy WSZYSCY przeciwnicy mają zmianę (proporcjonalnie do ich udziału). */
  spilloverEffect: number;
  /** Rozrzut wyniku pojedynczego gracza i rozrzut „poziomu" meczu. */
  noiseSd: number;
  matchSd: number;
  /** Ile razy powtarzamy test (dla rozkładu oszacowań). */
  reps: number;
}

export const DEFAULT_INTERFERENCE: InterferenceConfig = {
  matches: 200, teamSize: 4, treatShare: 0.5, directEffect: 2, spilloverEffect: -1.5, noiseSd: 5, matchSd: 2, reps: 200,
};

export interface InterferenceResult {
  config: InterferenceConfig;
  /** Prawda: efekt bezpośredni, przelewający się i całkowity (wszyscy ze zmianą kontra nikt) = bezpośredni + przelewający się. */
  truth: { direct: number; spillover: number; total: number };
  designs: Record<InterferenceDesign, { estimates: Float64Array; mean: number; sd: number; biasVsTotal: number }>;
}

/**
 * Symulacja interferencji (efektów sieciowych) w meczach dwóch drużyn (lekcja 14.10).
 * Wynik gracza = poziom meczu + efekt bezpośredni × (czy ma zmianę) + efekt przelewający się × (udział przeciwników ze zmianą) + szum.
 * Trzy plany losowania, w każdym oszacowanie = średnia graczy ze zmianą − średnia graczy bez:
 *   'player' — każdy gracz osobno; 'team' — cała drużyna; 'match' — cały mecz (obie drużyny razem).
 * Przy 'player' i 'team' udział przeciwników ze zmianą nie zależy od własnej grupy → oszacowanie ≈ sam efekt bezpośredni;
 * przy 'match' gracze ze zmianą grają tylko przeciw graczom ze zmianą → oszacowanie ≈ efekt całkowity (to, co da wdrożenie u wszystkich).
 * Kolejność losowań w powtórzeniu: dla każdego planu po kolei — poziomy meczów, przydział, szum graczy.
 */
export function simulateInterference(config: Partial<InterferenceConfig>, rng: Rng): InterferenceResult {
  const c: InterferenceConfig = { ...DEFAULT_INTERFERENCE, ...config };
  if (!Number.isInteger(c.matches) || c.matches < 2) throw new Error('simulateInterference: co najmniej 2 mecze');
  if (!Number.isInteger(c.teamSize) || c.teamSize < 1) throw new Error('simulateInterference: drużyna co najmniej 1-osobowa');
  if (!(c.treatShare > 0 && c.treatShare < 1)) throw new Error('simulateInterference: udział zmiany z (0, 1)');
  if (!Number.isInteger(c.reps) || c.reps < 1) throw new Error('simulateInterference: co najmniej 1 powtórzenie');
  const perMatch = 2 * c.teamSize;
  const N = c.matches * perMatch;
  const treated = new Uint8Array(N);
  const designs: InterferenceDesign[] = ['player', 'team', 'match'];
  const out = {} as InterferenceResult['designs'];
  for (const d of designs) out[d] = { estimates: new Float64Array(c.reps), mean: NaN, sd: NaN, biasVsTotal: NaN };
  for (let r = 0; r < c.reps; r++) {
    for (const design of designs) {
      let sumT = 0, nT = 0, sumC = 0, nC = 0;
      for (let m = 0; m < c.matches; m++) {
        const level = c.matchSd * rng.normal();
        const base = m * perMatch;
        // przydział
        if (design === 'match') {
          const t = rng.float() < c.treatShare ? 1 : 0;
          for (let j = 0; j < perMatch; j++) treated[base + j] = t;
        } else if (design === 'team') {
          for (let team = 0; team < 2; team++) {
            const t = rng.float() < c.treatShare ? 1 : 0;
            for (let j = 0; j < c.teamSize; j++) treated[base + team * c.teamSize + j] = t;
          }
        } else {
          for (let j = 0; j < perMatch; j++) treated[base + j] = rng.float() < c.treatShare ? 1 : 0;
        }
        // udział przeciwników ze zmianą dla każdej drużyny
        const treatedInTeam = [0, 0];
        for (let team = 0; team < 2; team++) for (let j = 0; j < c.teamSize; j++) treatedInTeam[team] += treated[base + team * c.teamSize + j];
        for (let j = 0; j < perMatch; j++) {
          const team = j < c.teamSize ? 0 : 1;
          const opponentShare = treatedInTeam[1 - team] / c.teamSize;
          const t = treated[base + j];
          const y = level + c.directEffect * t + c.spilloverEffect * opponentShare + c.noiseSd * rng.normal();
          if (t) { sumT += y; nT++; } else { sumC += y; nC++; }
        }
      }
      out[design].estimates[r] = nT > 0 && nC > 0 ? sumT / nT - sumC / nC : NaN;
    }
  }
  const total = c.directEffect + c.spilloverEffect;
  for (const d of designs) {
    const e = out[d].estimates;
    const finite = Array.from(e).filter((v) => Number.isFinite(v));
    out[d].mean = mean(finite);
    out[d].sd = finite.length > 1 ? Math.sqrt(variance(finite)) : NaN;
    out[d].biasVsTotal = out[d].mean - total;
  }
  return { config: c, truth: { direct: c.directEffect, spillover: c.spilloverEffect, total }, designs: out };
}

// ═══════════════════════════════ bandyci ═══════════════════════════════

export interface BanditRun {
  strategy: string;
  /** Wybrany wariant w każdym kroku. */
  choices: Uint8Array;
  /** Nagroda (0/1) w każdym kroku. */
  rewards: Uint8Array;
  /** Ile razy wybrano każdy wariant i ile było sukcesów. */
  pulls: number[];
  successes: number[];
  /** Strata narastająco: suma (najlepsza prawdziwa szansa − prawdziwa szansa wybranego). */
  cumulativeRegret: Float64Array;
  /** Nagrody narastająco. */
  cumulativeReward: Float64Array;
  /** Udział wyborów najlepszego wariantu narastająco (0…1). */
  bestArmShare: Float64Array;
}

function checkRates(rates: Numbers, horizon: number, where: string): void {
  if (rates.length < 2) throw new Error(`${where}: potrzeba co najmniej 2 wariantów`);
  for (let i = 0; i < rates.length; i++) if (!(rates[i] >= 0 && rates[i] <= 1)) throw new Error(`${where}: szanse z [0, 1]`);
  if (!Number.isInteger(horizon) || horizon < 1) throw new Error(`${where}: liczba kroków całkowita ≥ 1`);
}

/** Wspólna pętla bandyty: `choose(krok, pulls, successes)` zwraca wariant; nagroda = rng.float() < szansa. */
function runBandit(strategy: string, rates: Numbers, horizon: number, rng: Rng, choose: (t: number, pulls: number[], successes: number[]) => number): BanditRun {
  const k = rates.length;
  let bestRate = -Infinity;
  for (let i = 0; i < k; i++) if (rates[i] > bestRate) bestRate = rates[i];
  const pulls = new Array<number>(k).fill(0);
  const successes = new Array<number>(k).fill(0);
  const choices = new Uint8Array(horizon);
  const rewards = new Uint8Array(horizon);
  const cumulativeRegret = new Float64Array(horizon);
  const cumulativeReward = new Float64Array(horizon);
  const bestArmShare = new Float64Array(horizon);
  let regret = 0, reward = 0, bestPulls = 0;
  for (let t = 0; t < horizon; t++) {
    const arm = choose(t, pulls, successes);
    const r = rng.float() < rates[arm] ? 1 : 0;
    pulls[arm]++;
    successes[arm] += r;
    choices[t] = arm;
    rewards[t] = r;
    regret += bestRate - rates[arm];
    reward += r;
    if (rates[arm] === bestRate) bestPulls++;
    cumulativeRegret[t] = regret;
    cumulativeReward[t] = reward;
    bestArmShare[t] = bestPulls / (t + 1);
  }
  return { strategy, choices, rewards, pulls, successes, cumulativeRegret, cumulativeReward, bestArmShare };
}

/**
 * Losowanie Thompsona (Thompson sampling) dla nagród 0/1.
 * Przekonanie o szansie wariantu = rozkład beta(sukcesy + a, porażki + b) (start: a = b = 1, czyli „nic nie wiem").
 * W każdym kroku: wylosuj JEDNĄ możliwą szansę z przekonania każdego wariantu i pokaż graczowi wariant z największą.
 * Lepszy wariant częściej wygrywa losowanie, więc dostaje coraz więcej graczy, ale słabszy nigdy nie jest całkiem porzucony.
 * Kolejność losowań w kroku: po jednej liczbie beta dla wariantów 0, 1, …, potem nagroda.
 */
export function thompsonSampling(rates: Numbers, horizon: number, rng: Rng, prior: { a: number; b: number } = { a: 1, b: 1 }): BanditRun & { posterior: { a: number; b: number }[] } {
  checkRates(rates, horizon, 'thompsonSampling');
  if (!(prior.a > 0 && prior.b > 0)) throw new Error('thompsonSampling: parametry przekonania wstępnego muszą być dodatnie');
  const run = runBandit('thompson', rates, horizon, rng, (_t, pulls, successes) => {
    let best = 0, bestDraw = -Infinity;
    for (let i = 0; i < pulls.length; i++) {
      const draw = sampleBeta(rng, successes[i] + prior.a, pulls[i] - successes[i] + prior.b);
      if (draw > bestDraw) { bestDraw = draw; best = i; }
    }
    return best;
  });
  const posterior = run.pulls.map((p, i) => ({ a: run.successes[i] + prior.a, b: p - run.successes[i] + prior.b }));
  return { ...run, posterior };
}

/**
 * Epsilon-zachłanny (epsilon-greedy): z szansą ε pokaż losowy wariant (zwiad), inaczej ten z najlepszym odsetkiem sukcesów dotąd
 * (warianty jeszcze niepokazane idą pierwsze). Kolejność losowań w kroku: liczba „czy zwiad", [numer wariantu przy zwiadzie], nagroda.
 */
export function epsilonGreedy(rates: Numbers, horizon: number, epsilon: number, rng: Rng): BanditRun {
  checkRates(rates, horizon, 'epsilonGreedy');
  if (!(epsilon >= 0 && epsilon <= 1)) throw new Error('epsilonGreedy: ε z [0, 1]');
  return runBandit(`epsilon-greedy(${epsilon})`, rates, horizon, rng, (_t, pulls, successes) => {
    if (rng.float() < epsilon) return rng.int(0, pulls.length - 1);
    let best = 0, bestRate = -Infinity;
    for (let i = 0; i < pulls.length; i++) {
      const observed = pulls[i] === 0 ? Infinity : successes[i] / pulls[i];
      if (observed > bestRate) { bestRate = observed; best = i; }
    }
    return best;
  });
}

/** Równy podział (klasyczny test A/B): wariant = numer kroku modulo liczba wariantów. Losowe są tylko nagrody. */
export function equalSplit(rates: Numbers, horizon: number, rng: Rng): BanditRun {
  checkRates(rates, horizon, 'equalSplit');
  return runBandit('equal-split', rates, horizon, rng, (t, pulls) => t % pulls.length);
}

export interface BanditComparison {
  strategies: string[];
  /** Średnia strata narastająco dla każdej strategii (kolejność jak `strategies`). */
  meanRegret: Float64Array[];
  /** Strata na końcu: średnia i odchylenie między powtórzeniami. */
  finalRegretMean: number[];
  finalRegretSd: number[];
  /** Średni udział graczy, którzy dostali najlepszy wariant. */
  bestArmShare: number[];
}

/**
 * Porównanie strategii (lekcja 14.21): `reps` powtórzeń każdej z trzech strategii (równy podział, epsilon-zachłanny, Thompson)
 * na tych samych prawdziwych szansach; uśredniona strata narastająco w czasie.
 * Każde powtórzenie każdej strategii dostaje własny generator rng.fork() (w kolejności: powtórzenie, strategia).
 */
export function compareBandits(rates: Numbers, horizon: number, reps: number, rng: Rng, epsilon = 0.1): BanditComparison {
  checkRates(rates, horizon, 'compareBandits');
  if (!Number.isInteger(reps) || reps < 1) throw new Error('compareBandits: co najmniej 1 powtórzenie');
  const strategies = ['equal-split', `epsilon-greedy(${epsilon})`, 'thompson'];
  const meanRegret = strategies.map(() => new Float64Array(horizon));
  const finals = strategies.map(() => new Float64Array(reps));
  const share = strategies.map(() => 0);
  for (let r = 0; r < reps; r++) {
    const runs = [
      equalSplit(rates, horizon, rng.fork()),
      epsilonGreedy(rates, horizon, epsilon, rng.fork()),
      thompsonSampling(rates, horizon, rng.fork()),
    ];
    runs.forEach((run, s) => {
      for (let t = 0; t < horizon; t++) meanRegret[s][t] += run.cumulativeRegret[t] / reps;
      finals[s][r] = run.cumulativeRegret[horizon - 1];
      share[s] += run.bestArmShare[horizon - 1] / reps;
    });
  }
  return {
    strategies, meanRegret,
    finalRegretMean: finals.map((f) => mean(f)),
    finalRegretSd: finals.map((f) => (reps > 1 ? Math.sqrt(variance(f)) : NaN)),
    bestArmShare: share,
  };
}

/**
 * Szansa, że każdy wariant jest najlepszy, przy przekonaniach beta(sukcesy + a, porażki + b).
 * Monte Carlo: `draws` razy wylosuj szansę z każdego przekonania i zapisz, który wariant wygrał; szansa = wygrane / draws.
 */
export function probabilityBest(successes: readonly number[], failures: readonly number[], draws: number, rng: Rng, prior: { a: number; b: number } = { a: 1, b: 1 }): number[] {
  if (successes.length !== failures.length || successes.length < 2) throw new Error('probabilityBest: co najmniej 2 warianty, tyle sukcesów co porażek');
  if (!Number.isInteger(draws) || draws < 1) throw new Error('probabilityBest: liczba losowań całkowita ≥ 1');
  const wins = new Array<number>(successes.length).fill(0);
  for (let d = 0; d < draws; d++) {
    let best = 0, bestDraw = -Infinity;
    for (let i = 0; i < successes.length; i++) {
      const x = sampleBeta(rng, successes[i] + prior.a, failures[i] + prior.b);
      if (x > bestDraw) { bestDraw = x; best = i; }
    }
    wins[best]++;
  }
  return wins.map((w) => w / draws);
}
