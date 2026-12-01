/**
 * Część 7 planu — narzędzia logiki testowania: moc i liczebność (7.3, 7.7), równoważność i „nie gorzej niż" (7.12),
 * podglądanie wyników i granice sekwencyjne (7.10), rozkład wartości p z efektem i bez (7.2).
 * Poprawki na wiele porównań są w htest-multiple.ts, wielkości efektu w htest-effect.ts.
 *
 * SPIS FUNKCJI
 * ── moc i liczebność ──
 *   powerTTest(options)                       moc testu t (jedna próba / pary / dwie grupy) — rachunkiem, przez niecentralny t
 *   sampleSizeTTest(options)                  najmniejsza liczebność dająca żądaną moc testu t
 *   minimumDetectableEffectT(options)         najmniejszy wykrywalny efekt (d Cohena) przy danej liczebności i mocy
 *   powerProportions(options)                 moc testu dwóch odsetków (przybliżenie dzwonem)
 *   sampleSizeProportions(options)            liczebność na grupę dla dwóch odsetków
 *   minimumDetectableProportion(options)      najmniejszy wykrywalny odsetek w b przy danym odsetku w a
 *   simulatePower(simulateOnce, options)      moc z symulacji dowolnego testu (odsetek odrzuceń) z błędem Monte Carlo
 *   simulatePowerTTest(options)               moc testu t z symulacji (sprawdzian rachunku)
 *   simulatePowerProportions(options)         moc testu dwóch odsetków z symulacji
 * ── równoważność ──
 *   tostTwoSample(a, b, low, high, options?)  TOST: czy różnica b − a leży w marginesie (low, high)? Dwa testy jednostronne
 *   tostPaired(before, after, low, high, options?)  TOST dla par
 *   tostOneSample(xs, low, high, options?)    TOST dla jednej próby (średnia w marginesie)
 *   nonInferiorityTest(a, b, margin, options?)  „nie gorzej niż": czy b nie jest gorsze od a o więcej niż margines
 * ── podglądanie i sekwencyjność ──
 *   simulatePeeking(options)                  odsetek fałszywych alarmów przy sprawdzaniu testu po każdej porcji danych
 *   groupSequentialCrossing(boundaries)       szansa przekroczenia granic |Z_k| ≥ c_k przy braku efektu (rachunek rekurencyjny)
 *   pocockBoundary(looks, alpha?)             stała granica Pococka dla zadanej liczby podejrzeń
 *   obrienFlemingBoundary(looks, alpha?)      granica O'Briena–Fleminga (surowa na początku, łagodna na końcu)
 * ── rozkład wartości p ──
 *   simulatePValues(options)                  wartości p testu t z wielu symulowanych eksperymentów (płaskie bez efektu)
 *   pValueDensity(p, shift, alternative?)     teoretyczna gęstość wartości p testu z przy przesunięciu `shift` (w błędach standardowych)
 *
 * ZGODNOŚĆ: moc t = statsmodels TTestPower / TTestIndPower (niecentralny t, z „drugim ogonem"); wzorzec: scipy.stats.nct.
 * Moc odsetków — wzór klasyczny z błędem pod hipotezą zerową (wspólny odsetek) i alternatywną (osobne); statsmodels używa
 * h Cohena (arcsin) — wyniki różnią się o ułamek punktu procentowego. Granice Pococka/O'Briena–Fleminga sprawdzane z tablicami
 * (Jennison i Turnbull 2000) i ze scipy.stats.multivariate_normal.cdf.
 */

import { normalQuantile, normalQuantileUpper, normalSf, tQuantile } from './dist';
import { erfc } from './special';
import type { Rng } from './rng';
import { checkAlternative, checkLevel, makeResult, meanAndVariance, noncentralTCdf, noncentralTSf, pValueT, step, type Alternative, type TestResult } from './htest-core';
import { oneSampleTTest } from './htest-one';
import { welchTTest, studentTTest } from './htest-two';

// ═════════════════════════════ moc testu t ═════════════════════════════

export type TDesign = 'one-sample' | 'paired' | 'two-sample';

export interface PowerTOptions {
  /** Efekt w odchyleniach standardowych (d Cohena); dla par — d_z (średnia zmiana / odchylenie zmian). */
  effect: number;
  /** Liczebność: jednostki (jedna próba / pary) albo grupa a (dwie grupy). */
  n: number;
  /** Dla dwóch grup: liczebność b = ratio × n (domyślnie 1). */
  ratio?: number;
  alpha?: number;
  alternative?: Alternative;
  design?: TDesign;
}

function tSetup(o: { n: number; ratio?: number; design?: TDesign }): { df: number; scale: number } {
  const design = o.design ?? 'two-sample';
  if (design === 'two-sample') {
    const nB = (o.ratio ?? 1) * o.n;
    return { df: o.n + nB - 2, scale: 1 / Math.sqrt(1 / o.n + 1 / nB) };
  }
  return { df: o.n - 1, scale: Math.sqrt(o.n) };
}

/**
 * Moc testu t: szansa odrzucenia hipotezy zerowej, gdy efekt naprawdę wynosi `effect`.
 *   przesunięcie (niecentralność) = efekt × pierwiastek(n)  [dwie grupy: efekt / pierwiastek(1/nA + 1/nB)],
 *   próg = kwantyl t(1 − α/2) (dwustronnie) albo t(1 − α),
 *   moc = szansa, że niecentralny t przekroczy próg (dwustronnie: + szansa wpadnięcia w drugi ogon).
 */
export function powerTTest(options: PowerTOptions): number {
  const alpha = options.alpha ?? 0.05;
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'powerTTest');
  checkLevel(alpha, 'powerTTest (alfa)');
  const { df, scale } = tSetup(options);
  if (!(df > 0)) return NaN;
  const shift = options.effect * scale;
  if (alternative === 'two-sided') {
    const crit = tQuantile(1 - alpha / 2, df);
    return noncentralTSf(crit, df, shift) + noncentralTCdf(-crit, df, shift);
  }
  const crit = tQuantile(1 - alpha, df);
  return alternative === 'greater' ? noncentralTSf(crit, df, shift) : noncentralTCdf(-crit, df, shift);
}

export interface SampleSizeTOptions {
  effect: number;
  power?: number;
  alpha?: number;
  alternative?: Alternative;
  design?: TDesign;
  ratio?: number;
}

/** Najmniejsza liczebność n (całkowita), przy której moc ≥ żądanej (domyślnie 0,8). Start z przybliżenia dzwonem, potem krok po kroku. */
export function sampleSizeTTest(options: SampleSizeTOptions): number {
  const power = options.power ?? 0.8;
  const alpha = options.alpha ?? 0.05;
  const alternative = options.alternative ?? 'two-sided';
  if (!(power > 0 && power < 1)) throw new Error('sampleSizeTTest: moc musi leżeć w (0, 1)');
  if (options.effect === 0) return Infinity;
  const design = options.design ?? 'two-sample';
  const zAlpha = normalQuantile(1 - (alternative === 'two-sided' ? alpha / 2 : alpha));
  const zBeta = normalQuantile(power);
  const ratio = options.ratio ?? 1;
  const factor = design === 'two-sample' ? 1 + 1 / ratio : 1;
  let n = Math.max(2, Math.ceil((factor * (zAlpha + zBeta) ** 2) / options.effect ** 2));
  const powerAt = (m: number) => powerTTest({ ...options, n: m, design, alpha, alternative });
  while (n > 2 && powerAt(n - 1) >= power) n--;
  while (powerAt(n) < power) n++;
  return n;
}

export interface MdeTOptions {
  n: number;
  power?: number;
  alpha?: number;
  alternative?: Alternative;
  design?: TDesign;
  ratio?: number;
}

/** Najmniejszy wykrywalny efekt (d Cohena): najmniejsze d, przy którym moc ≥ żądanej — szukane połowieniem przedziału. */
export function minimumDetectableEffectT(options: MdeTOptions): number {
  const power = options.power ?? 0.8;
  let lo = 0;
  let hi = 1;
  const powerAt = (d: number) => powerTTest({ ...options, effect: options.alternative === 'less' ? -d : d });
  while (powerAt(hi) < power) {
    hi *= 2;
    if (hi > 1e3) return NaN;
  }
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (powerAt(mid) >= power) hi = mid;
    else lo = mid;
  }
  return hi;
}

// ═════════════════════════════ moc dla odsetków ═════════════════════════════

export interface PowerProportionsOptions {
  /** Odsetek w a i w b. */
  pA: number;
  pB: number;
  /** Liczebność na grupę. */
  n: number;
  alpha?: number;
  alternative?: Alternative;
}

function phi(z: number): number {
  return 0.5 * erfc(-z / Math.SQRT2);
}

/**
 * Moc testu dwóch odsetków (przybliżenie dzwonem):
 *   błąd bez efektu  = pierwiastek(2 × p̄(1 − p̄) / n), p̄ = (pA + pB)/2,
 *   błąd przy efekcie = pierwiastek((pA(1 − pA) + pB(1 − pB)) / n),
 *   moc = Φ((|różnica| − z_(α/2) × błąd bez efektu) / błąd przy efekcie)  (+ drugi ogon dwustronnie).
 */
export function powerProportions(options: PowerProportionsOptions): number {
  const { pA, pB, n } = options;
  const alpha = options.alpha ?? 0.05;
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'powerProportions');
  const pBar = (pA + pB) / 2;
  const se0 = Math.sqrt((2 * pBar * (1 - pBar)) / n);
  const se1 = Math.sqrt((pA * (1 - pA) + pB * (1 - pB)) / n);
  const delta = pB - pA;
  if (alternative === 'two-sided') {
    const z = normalQuantile(1 - alpha / 2);
    return phi((delta - z * se0) / se1) + phi((-delta - z * se0) / se1);
  }
  const z = normalQuantile(1 - alpha);
  return alternative === 'greater' ? phi((delta - z * se0) / se1) : phi((-delta - z * se0) / se1);
}

/**
 * Liczebność na grupę dla dwóch odsetków:
 *   n = (z_(α/2) × pierwiastek(2p̄(1 − p̄)) + z_(moc) × pierwiastek(pA(1 − pA) + pB(1 − pB)))² / różnica², w górę do całkowitej.
 */
export function sampleSizeProportions(options: { pA: number; pB: number; power?: number; alpha?: number; alternative?: Alternative }): number {
  const power = options.power ?? 0.8;
  const alpha = options.alpha ?? 0.05;
  const alternative = options.alternative ?? 'two-sided';
  const { pA, pB } = options;
  if (pA === pB) return Infinity;
  const pBar = (pA + pB) / 2;
  const zA = normalQuantile(1 - (alternative === 'two-sided' ? alpha / 2 : alpha));
  const zB = normalQuantile(power);
  return Math.ceil(((zA * Math.sqrt(2 * pBar * (1 - pBar)) + zB * Math.sqrt(pA * (1 - pA) + pB * (1 - pB))) ** 2) / (pB - pA) ** 2);
}

/** Najmniejszy odsetek w b (powyżej pA, a dla alternative 'less' — poniżej), wykrywalny z żądaną mocą przy n na grupę. */
export function minimumDetectableProportion(options: { pA: number; n: number; power?: number; alpha?: number; alternative?: Alternative }): number {
  const power = options.power ?? 0.8;
  const down = options.alternative === 'less';
  let lo = options.pA;
  let hi = down ? 0 : 1;
  const powerAt = (p: number) => powerProportions({ pA: options.pA, pB: p, n: options.n, alpha: options.alpha, alternative: options.alternative });
  if (powerAt(hi) < power) return NaN;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (powerAt(mid) >= power) hi = mid;
    else lo = mid;
  }
  return hi;
}

// ═════════════════════════════ moc z symulacji ═════════════════════════════

export interface SimulatedPower {
  /** Odsetek symulacji z wartością p ≤ alfa. */
  power: number;
  /** Błąd Monte Carlo: pierwiastek(moc × (1 − moc) / symulacje). */
  standardError: number;
  pValues: Float64Array;
}

/**
 * Moc z symulacji dowolnego testu: `simulateOnce(rng)` tworzy jeden świat z efektem, przeprowadza test i zwraca wartość p.
 * moc = odsetek światów, w których p ≤ alfa. (Bez efektu ten sam odsetek to częstość fałszywych alarmów.)
 */
export function simulatePower(simulateOnce: (rng: Rng) => number, options: { rng: Rng; simulations?: number; alpha?: number }): SimulatedPower {
  const sims = options.simulations ?? 2000;
  const alpha = options.alpha ?? 0.05;
  const pValues = new Float64Array(sims);
  let hits = 0;
  for (let s = 0; s < sims; s++) {
    pValues[s] = simulateOnce(options.rng);
    if (pValues[s] <= alpha) hits++;
  }
  const power = hits / sims;
  return { power, standardError: Math.sqrt((power * (1 - power)) / sims), pValues };
}

/** Szybka wartość p testu t (jedna próba albo Student dla dwóch grup) — bez kroków i ostrzeżeń, do tysięcy symulacji. */
function quickTPValue(a: Float64Array, b: Float64Array | null, alternative: Alternative): number {
  if (!b) {
    const { n, mean, variance } = meanAndVariance(a);
    return pValueT(mean / Math.sqrt(variance / n), n - 1, alternative);
  }
  const A = meanAndVariance(a);
  const B = meanAndVariance(b);
  const pooled = ((A.n - 1) * A.variance + (B.n - 1) * B.variance) / (A.n + B.n - 2);
  return pValueT((B.mean - A.mean) / Math.sqrt(pooled * (1 / A.n + 1 / B.n)), A.n + B.n - 2, alternative);
}

/** Moc testu t z symulacji (dane normalne o odchyleniu 1, efekt `effect`): sprawdzian dla powerTTest. */
export function simulatePowerTTest(options: PowerTOptions & { rng: Rng; simulations?: number }): SimulatedPower {
  const design = options.design ?? 'two-sample';
  const alternative = options.alternative ?? 'two-sided';
  const n = options.n;
  const nB = Math.round((options.ratio ?? 1) * n);
  const a = new Float64Array(n);
  const b = design === 'two-sample' ? new Float64Array(nB) : null;
  return simulatePower(
    (rng) => {
      if (b) {
        for (let i = 0; i < n; i++) a[i] = rng.normal();
        for (let i = 0; i < nB; i++) b[i] = rng.normal(options.effect, 1);
      } else for (let i = 0; i < n; i++) a[i] = rng.normal(options.effect, 1);
      return quickTPValue(a, b, alternative);
    },
    { rng: options.rng, simulations: options.simulations, alpha: options.alpha },
  );
}

/** Moc testu dwóch odsetków z symulacji (test z ze wspólnym odsetkiem). */
export function simulatePowerProportions(options: PowerProportionsOptions & { rng: Rng; simulations?: number }): SimulatedPower {
  const alternative = options.alternative ?? 'two-sided';
  const n = options.n;
  return simulatePower(
    (rng) => {
      let kA = 0;
      let kB = 0;
      for (let i = 0; i < n; i++) {
        if (rng.float() < options.pA) kA++;
        if (rng.float() < options.pB) kB++;
      }
      const pooled = (kA + kB) / (2 * n);
      const se = Math.sqrt((pooled * (1 - pooled) * 2) / n);
      if (se === 0) return 1;
      const z = (kB - kA) / n / se;
      return alternative === 'greater' ? normalSf(z) : alternative === 'less' ? normalSf(-z) : Math.min(1, 2 * normalSf(Math.abs(z)));
    },
    { rng: options.rng, simulations: options.simulations, alpha: options.alpha },
  );
}

// ═════════════════════════════ równoważność ═════════════════════════════

export interface TostOptions {
  alpha?: number;
  /** Dla dwóch grup: Welch (domyślnie) albo Student. */
  equalVariances?: boolean;
}

function tostFromParts(name: string, test: string, lowP: number, highP: number, estimate: number, lower: number, upper: number, alpha: number, low: number, high: number, lowT: number, highT: number, df: number): TestResult {
  const pValue = Math.max(lowP, highP);
  const equivalent = pValue <= alpha;
  return makeResult({
    test, name, statistic: Math.abs(lowT) < Math.abs(highT) ? lowT : highT, statisticName: 't (słabszy z dwóch testów)', df, pValue, alternative: 'two-sided',
    estimate, ci: { lower, upper, level: 1 - 2 * alpha }, method: 'exact',
    warnings: equivalent ? [] : ['Brak dowodu równoważności to NIE dowód różnicy — przedział wychodzi poza margines.'],
    steps: [
      step('margin', 'margines równoważności', [low, high]), step('estimate', 'różnica', estimate),
      step('lowerTest', 't dla „różnica > dolny margines"', lowT, '(różnica − dolny margines) / błąd'), step('lowerP', 'wartość p (dolny)', lowP),
      step('upperTest', 't dla „różnica < górny margines"', highT, '(różnica − górny margines) / błąd'), step('upperP', 'wartość p (górny)', highP),
      step('pValue', 'wartość p TOST', pValue, 'większa z dwóch wartości p'), step('interval', `przedział ${Math.round((1 - 2 * alpha) * 100)}%`, [lower, upper], 'równoważne ⇔ przedział w marginesie'),
    ],
    details: { equivalent },
  });
}

/**
 * TOST — dwa testy jednostronne (równoważność, lekcja 7.12):
 *   test 1: czy różnica (b − a) jest WIĘKSZA od dolnego marginesu?  test 2: czy MNIEJSZA od górnego?
 *   wartość p = większa z dwóch; równoważne, gdy obie ≤ α ⇔ przedział (1 − 2α) mieści się w marginesie.
 */
export function tostTwoSample(a: ArrayLike<number>, b: ArrayLike<number>, low: number, high: number, options: TostOptions = {}): TestResult {
  if (!(low < high)) throw new Error('tostTwoSample: dolny margines musi być mniejszy od górnego');
  const alpha = options.alpha ?? 0.05;
  const run = options.equalVariances ? studentTTest : welchTTest;
  const shiftedB = (shift: number) => Array.from(b, (v) => v - shift);
  const lowTest = run(a, shiftedB(low), 'greater');
  const highTest = run(a, shiftedB(high), 'less');
  const base = run(a, b, 'two-sided', 1 - 2 * alpha);
  return tostFromParts('TOST (dwie grupy)', 'tost-2samp', lowTest.pValue, highTest.pValue, base.estimate!, base.ci!.lower, base.ci!.upper, alpha, low, high, lowTest.statistic, highTest.statistic, base.df!);
}

/** TOST dla jednej próby: czy średnia leży w (low, high)? */
export function tostOneSample(xs: ArrayLike<number>, low: number, high: number, options: TostOptions = {}): TestResult {
  if (!(low < high)) throw new Error('tostOneSample: dolny margines musi być mniejszy od górnego');
  const alpha = options.alpha ?? 0.05;
  const lowTest = oneSampleTTest(xs, low, 'greater');
  const highTest = oneSampleTTest(xs, high, 'less');
  const base = oneSampleTTest(xs, 0, 'two-sided', 1 - 2 * alpha);
  return tostFromParts('TOST (jedna próba)', 'tost-1samp', lowTest.pValue, highTest.pValue, base.estimate!, base.ci!.lower, base.ci!.upper, alpha, low, high, lowTest.statistic, highTest.statistic, base.df!);
}

/** TOST dla par: tostOneSample na różnicach po − przed. */
export function tostPaired(before: ArrayLike<number>, after: ArrayLike<number>, low: number, high: number, options: TostOptions = {}): TestResult {
  if (before.length !== after.length) throw new Error('tostPaired: „przed" i „po" muszą mieć tyle samo wartości');
  const diffs = Array.from(after, (v, i) => v - before[i]);
  return { ...tostOneSample(diffs, low, high, options), test: 'tost-paired', name: 'TOST (pary)' };
}

export interface NonInferiorityOptions {
  alpha?: number;
  /** true (domyślnie): większe = lepsze (np. FPS); false: mniejsze = lepsze (np. czas klatki). */
  higherIsBetter?: boolean;
  equalVariances?: boolean;
}

/**
 * „Nie gorzej niż" (non-inferiority): czy b nie jest gorsze od a o więcej niż margines (> 0)?
 *   większe = lepsze:  test jednostronny, czy różnica b − a > −margines;
 *   mniejsze = lepsze: test jednostronny, czy różnica b − a < +margines.
 * Odrzucenie (p ≤ α) = wykazaliśmy, że pogorszenie (jeśli jest) jest mniejsze niż margines.
 */
export function nonInferiorityTest(a: ArrayLike<number>, b: ArrayLike<number>, margin: number, options: NonInferiorityOptions = {}): TestResult {
  if (!(margin > 0)) throw new Error('nonInferiorityTest: margines musi być dodatni');
  const alpha = options.alpha ?? 0.05;
  const higher = options.higherIsBetter ?? true;
  const run = options.equalVariances ? studentTTest : welchTTest;
  const bound = higher ? -margin : margin;
  const test = run(a, Array.from(b, (v) => v - bound), higher ? 'greater' : 'less');
  const base = run(a, b, 'two-sided', 1 - 2 * alpha);
  return makeResult({
    test: 'non-inferiority', name: '„nie gorzej niż"', statistic: test.statistic, statisticName: 't', df: test.df, pValue: test.pValue, alternative: higher ? 'greater' : 'less',
    estimate: base.estimate, ci: base.ci, method: 'exact',
    steps: [step('difference', 'różnica (b − a)', base.estimate!), step('bound', 'granica „gorzej"', bound, higher ? '− margines' : '+ margines'),
      step('t', 't', test.statistic, '(różnica − granica) / błąd'), step('interval', `przedział ${Math.round((1 - 2 * alpha) * 100)}%`, [base.ci!.lower, base.ci!.upper])],
    details: { nonInferior: test.pValue <= alpha },
  });
}

// ═════════════════════════════ podglądanie i granice sekwencyjne ═════════════════════════════

export interface PeekingOptions {
  rng: Rng;
  /** Liczba podejrzeń (np. dni). */
  looks: number;
  /** Nowe obserwacje w KAŻDEJ grupie między podejrzeniami. */
  perLook: number;
  simulations?: number;
  alpha?: number;
  /** Prawdziwa różnica średnich (w odchyleniach); 0 = świat bez efektu. */
  effect?: number;
  /** Progi |z| dla kolejnych podejrzeń (np. z pocockBoundary); domyślnie zwykły próg dwustronny przy każdym. */
  boundaries?: readonly number[];
}

export interface PeekingResult {
  /** Szansa zatrzymania (odrzucenia) do podejrzenia k włącznie, k = 1…looks. */
  cumulativeRejection: number[];
  /** Odsetek odrzuceń, gdyby patrzeć tylko raz, na końcu. */
  fixedDesignRejection: number;
  /** Średni numer podejrzenia, przy którym zatrzymano (wśród zatrzymanych). */
  meanStopLook: number;
}

/**
 * Symulacja podglądania wyników (lekcja 7.10): dwie grupy (odchylenie 1, znane), po każdej porcji danych liczymy
 * z = (średnia b − średnia a) / pierwiastek(2 / n) i zatrzymujemy się przy pierwszym |z| ≥ próg.
 * Bez efektu odsetek zatrzymań to częstość fałszywych alarmów — przy 20 podejrzeniach i progu 1,96 ponad 20%, nie 5%.
 */
export function simulatePeeking(options: PeekingOptions): PeekingResult {
  const { rng, looks, perLook } = options;
  const sims = options.simulations ?? 2000;
  const alpha = options.alpha ?? 0.05;
  const effect = options.effect ?? 0;
  const thresholds = options.boundaries ?? new Array<number>(looks).fill(normalQuantile(1 - alpha / 2));
  if (thresholds.length !== looks) throw new Error('simulatePeeking: potrzeba progu dla każdego podejrzenia');
  const fixedThreshold = normalQuantile(1 - alpha / 2);
  const stopsAt = new Array<number>(looks).fill(0);
  let fixedHits = 0;
  for (let s = 0; s < sims; s++) {
    let sumA = 0;
    let sumB = 0;
    let stopped = false;
    for (let k = 1; k <= looks; k++) {
      for (let i = 0; i < perLook; i++) {
        sumA += rng.normal();
        sumB += rng.normal(effect, 1);
      }
      const n = k * perLook;
      const z = (sumB / n - sumA / n) / Math.sqrt(2 / n);
      if (!stopped && Math.abs(z) >= thresholds[k - 1]) {
        stopsAt[k - 1]++;
        stopped = true;
      }
      if (k === looks && Math.abs(z) >= fixedThreshold) fixedHits++;
    }
  }
  const cumulativeRejection: number[] = [];
  let acc = 0;
  let weighted = 0;
  stopsAt.forEach((c, k) => {
    acc += c;
    weighted += c * (k + 1);
    cumulativeRejection.push(acc / sims);
  });
  return { cumulativeRejection, fixedDesignRejection: fixedHits / sims, meanStopLook: acc ? weighted / acc : NaN };
}

/** Węzły i wagi Simpsona na odcinku [−b, b] (parzysta liczba przedziałów). */
function simpsonGrid(b: number, step0: number): { x: Float64Array; w: Float64Array } {
  let m = Math.ceil((2 * b) / step0);
  if (m % 2 === 1) m++;
  const h = (2 * b) / m;
  const x = new Float64Array(m + 1);
  const w = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) {
    x[i] = -b + i * h;
    w[i] = (h / 3) * (i === 0 || i === m ? 1 : i % 2 === 1 ? 4 : 2);
  }
  return { x, w };
}

/**
 * Szansa, że przy BRAKU efektu statystyka Z_k = S_k / pierwiastek(k) (S_k — suma k niezależnych przyrostów z dzwonu) przekroczy
 * |Z_k| ≥ c_k przy którymś podejrzeniu k = 1…K (równe porcje danych). Liczymy rekurencyjnie (Armitage–McPherson–Rowe):
 *   gęstość S_k w obszarze „jeszcze nie zatrzymano" = splot gęstości S_(k−1) z dzwonem, obciętej do |S| < c·pierwiastek(k − 1),
 *   szansa zatrzymania przy k = masa, która wychodzi poza granicę. Zwraca szanse dla kolejnych podejrzeń i ich sumę.
 */
export function groupSequentialCrossing(boundaries: readonly number[]): { perLook: number[]; total: number } {
  const K = boundaries.length;
  const perLook: number[] = [];
  const outside = (b: number, u: number) => 0.5 * erfc((b - u) / Math.SQRT2) + 0.5 * erfc((b + u) / Math.SQRT2);
  // podejrzenie 1: S_1 ~ dzwon standardowy
  const b1 = boundaries[0];
  perLook.push(outside(b1, 0));
  let grid = simpsonGrid(b1, 0.05);
  let density = grid.x.map((s) => Math.exp(-0.5 * s * s) / Math.sqrt(2 * Math.PI));
  for (let k = 2; k <= K; k++) {
    const bk = boundaries[k - 1] * Math.sqrt(k);
    let crossing = 0;
    for (let i = 0; i < grid.x.length; i++) crossing += grid.w[i] * density[i] * outside(bk, grid.x[i]);
    perLook.push(crossing);
    if (k === K) break;
    const next = simpsonGrid(bk, 0.05);
    const nextDensity = new Float64Array(next.x.length);
    for (let j = 0; j < next.x.length; j++) {
      let s = 0;
      for (let i = 0; i < grid.x.length; i++) {
        const d = next.x[j] - grid.x[i];
        s += grid.w[i] * density[i] * Math.exp(-0.5 * d * d);
      }
      nextDensity[j] = s / Math.sqrt(2 * Math.PI);
    }
    grid = next;
    density = nextDensity;
  }
  return { perLook, total: perLook.reduce((a, b) => a + b, 0) };
}

function solveConstant(alpha: number, shape: (c: number) => number[]): number {
  let lo = 1;
  let hi = 6;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (groupSequentialCrossing(shape(mid)).total > alpha) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-5) break;
  }
  return (lo + hi) / 2;
}

export interface SequentialBoundary {
  /** Progi |z| dla kolejnych podejrzeń. */
  boundaries: number[];
  /** Nominalna (lokalna) wartość p odpowiadająca każdemu progowi. */
  nominalAlpha: number[];
  /** Szansa fałszywego alarmu „wydana" przy każdym podejrzeniu (suma = alfa). */
  spent: number[];
}

function describeBoundary(boundaries: number[]): SequentialBoundary {
  return { boundaries, nominalAlpha: boundaries.map((c) => 2 * normalSf(c)), spent: groupSequentialCrossing(boundaries).perLook };
}

/** Granica Pococka: ten sam próg |z| ≥ c przy każdym z `looks` podejrzeń, dobrany tak, by łączna szansa fałszywego alarmu = alfa. */
export function pocockBoundary(looks: number, alpha = 0.05): SequentialBoundary {
  if (!Number.isInteger(looks) || looks < 1) throw new Error('pocockBoundary: liczba podejrzeń musi być dodatnia i całkowita');
  const c = solveConstant(alpha, (x) => new Array<number>(looks).fill(x));
  return describeBoundary(new Array<number>(looks).fill(c));
}

/** Granica O'Briena–Fleminga: próg c × pierwiastek(K / k) — bardzo surowy na początku, prawie zwykły na końcu. */
export function obrienFlemingBoundary(looks: number, alpha = 0.05): SequentialBoundary {
  if (!Number.isInteger(looks) || looks < 1) throw new Error('obrienFlemingBoundary: liczba podejrzeń musi być dodatnia i całkowita');
  const shape = (x: number) => Array.from({ length: looks }, (_, k) => x * Math.sqrt(looks / (k + 1)));
  return describeBoundary(shape(solveConstant(alpha, shape)));
}

// ═════════════════════════════ rozkład wartości p ═════════════════════════════

export interface PValueSimulationOptions {
  rng: Rng;
  simulations?: number;
  /** Liczebność każdej z dwóch grup. */
  n: number;
  /** Prawdziwa różnica średnich w odchyleniach (0 = brak efektu). */
  effect?: number;
  alternative?: Alternative;
}

/**
 * Wartości p testu t (dwie grupy po n, dane normalne) z wielu symulowanych eksperymentów.
 * Bez efektu są jednostajne na (0, 1) („płaski histogram": p < 0,05 w 5% eksperymentów), z efektem — stłoczone przy zerze.
 */
export function simulatePValues(options: PValueSimulationOptions): Float64Array {
  return simulatePowerTTest({ rng: options.rng, simulations: options.simulations ?? 2000, n: options.n, effect: options.effect ?? 0, alternative: options.alternative, design: 'two-sample' }).pValues;
}

/**
 * Gęstość rozkładu wartości p testu z, gdy prawdziwe przesunięcie wynosi `shift` błędów standardowych:
 *   jednostronnie ('greater'): z_p = kwantyl(1 − p), gęstość = e^(shift × z_p − shift²/2),
 *   dwustronnie: z_p = kwantyl(1 − p/2), gęstość = e^(−shift²/2) × cosh(shift × z_p).
 * shift = 0 → gęstość 1 wszędzie (rozkład jednostajny).
 */
export function pValueDensity(p: number, shift: number, alternative: Alternative = 'two-sided'): number {
  if (!(p > 0 && p < 1)) return NaN;
  if (alternative === 'two-sided') {
    const z = normalQuantileUpper(p / 2); // = kwantyl(1 − p/2), liczony bez utraty cyfr dla maleńkich p
    return Math.exp(-0.5 * shift * shift) * Math.cosh(shift * z);
  }
  const s = alternative === 'greater' ? shift : -shift;
  const z = normalQuantileUpper(p);
  return Math.exp(s * z - 0.5 * s * s);
}
