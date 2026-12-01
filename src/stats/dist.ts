/**
 * Rozkłady prawdopodobieństwa dla części 3 kompendium (oraz testów z części 8 i przedziałów z części 6).
 *
 * SPIS FUNKCJI
 *
 * ── Jedno API dla wszystkich rozkładów jednowymiarowych ──
 *   Każda fabryka zwraca obiekt `Distribution` (ciągły albo dyskretny) z tymi samymi polami i metodami:
 *     id, kind ('continuous' | 'discrete'), name (po polsku), englishName, params, scipy (odpowiednik w Pythonie),
 *     support [min, max], mean, variance, sd,
 *     density(x) / logDensity(x)   gęstość (ciągłe) albo szansa punktowa (dyskretne); dodatkowo alias pdf/logPdf albo pmf/logPmf,
 *     cdf(x)                       dystrybuanta: szansa, że wynik ≤ x,
 *     sf(x)                        funkcja przeżycia: szansa, że wynik > x — liczona wprost, dokładna w dalekim ogonie,
 *     quantile(p)                  kwantyl: najmniejsze x, dla którego cdf(x) ≥ p (odwrotność dystrybuanty),
 *     quantileUpper(q)             kwantyl „od góry": x, dla którego sf(x) = q (scipy: isf) — dokładny dla maleńkich q,
 *     sample(rng)                  jedna losowa wartość (cała losowość z przekazanego Rng),
 *     sampleMany(rng, n)           n wartości jako Float64Array — DOKŁADNIE te same, co n wywołań sample(rng) po kolei.
 *
 * ── Fabryki rozkładów (parametry słownie; w nawiasie odpowiednik scipy.stats) ──
 *   bernoulliDist(p)                         zero-jedynkowy: 1 z szansą p, 0 z szansą 1 − p          (bernoulli(p))
 *   binomialDist(n, p)                       dwumianowy: liczba sukcesów w n próbach                (binom(n, p))
 *   geometricDist(p)                         geometryczny: numer próby, w której pada 1. sukces (1, 2, …)  (geom(p))
 *   negativeBinomialDist(r, p)               ujemny dwumianowy: liczba PORAŻEK przed r-tym sukcesem (0, 1, …)  (nbinom(r, p))
 *   hypergeometricDist(total, marked, draws) hipergeometryczny: ile oznaczonych w losowaniu bez zwracania  (hypergeom(M=total, n=marked, N=draws))
 *   poissonDist(mean)                        Poissona: liczba zdarzeń przy średniej `mean`           (poisson(mu))
 *   discreteUniformDist(min, max)            jednostajny dyskretny: liczby całkowite min…max (OBA końce włącznie)  (randint(min, max + 1))
 *   uniformDist(min, max)                    jednostajny ciągły na odcinku min…max                  (uniform(loc=min, scale=max − min))
 *   normalDist(mean, sd)                     normalny („dzwon")                                     (norm(loc=mean, scale=sd))
 *   exponentialDist(rate)                    wykładniczy: czas do zdarzenia przy tempie `rate`       (expon(scale=1/rate))
 *   gammaDist(shape, scale)                  gamma                                                  (gamma(a=shape, scale=scale))
 *   erlangDist(k, rate)                      Erlanga: czas do k-tego zdarzenia przy tempie `rate`    (erlang(a=k, scale=1/rate))
 *   logNormalDist(mu, sigma)                 logarytmiczno-normalny: ln X ma rozkład normalny(mu, sigma)  (lognorm(s=sigma, scale=exp(mu)))
 *   paretoDist(shape, scale)                 Pareto: wartości ≥ scale, ogon jak x^(−shape)           (pareto(b=shape, scale=scale))
 *   weibullDist(shape, scale)                Weibulla                                               (weibull_min(c=shape, scale=scale))
 *   betaDist(a, b)                           beta na odcinku 0…1                                    (beta(a, b))
 *   studentTDist(df)                         t Studenta o df stopniach swobody                      (t(df))
 *   chiSquaredDist(df)                       chi-kwadrat                                            (chi2(df))
 *   fisherFDist(d1, d2)                      F Fishera–Snedecora                                    (f(dfn=d1, dfd=d2))
 *   mixtureDist(components, weights)         mieszanka dowolnych składników jednego rodzaju; ma też
 *                                            sampleWithComponent, responsibilities(x), assignComponent(x)
 *   multinomialDist(n, probs)                wielomianowy (osobne API: pmf(liczebności), sample → tablica liczebności)
 *   multivariateNormalDist(mean, covariance) normalny wielowymiarowy (2D, 3D, …): pdf, logPdf, mahalanobis, sample
 *                                            (przez rozkład Choleskiego), ellipsoid(poziom), ellipsePoints(poziom, n), marginal(i)
 *   makeDistribution(id, params)             fabryka po nazwie (dla piaskownicy rozkładów); DISTRIBUTION_CATALOG — opisy i suwaki
 *
 * ── Skróty (szybkie funkcje bez tworzenia obiektu; inne moduły importują je pod TYMI nazwami) ──
 *   normalQuantile(p, mean?, sd?)   normalQuantileUpper(q, mean?, sd?)   normalSf(x, mean?, sd?)
 *   tPdf(x, df)  tCdf(x, df)  tSf(x, df)  tQuantile(p, df)  tQuantileUpper(q, df)
 *   chi2Pdf(x, df)  chi2Cdf(x, df)  chi2Sf(x, df)  chi2Quantile(p, df)  chi2QuantileUpper(q, df)
 *   fPdf(x, d1, d2)  fCdf(x, d1, d2)  fSf(x, d1, d2)  fQuantile(p, d1, d2)  fQuantileUpper(q, d1, d2)
 *   binomialPmf(k, n, p)  binomialCdf(k, n, p)  binomialSf(k, n, p)       (sf = szansa wyniku > k)
 *   poissonPmf(k, mean)   poissonCdf(k, mean)   poissonSf(k, mean)
 *   (normalPdf i normalCdf są w prob.ts; normalSf tutaj jest dokładny w górnym ogonie.)
 *   Skróty przy złych parametrach zwracają NaN; fabryki rzucają wyjątek z opisem po polsku.
 *
 * ── Losowanie „krok po kroku" (część 4, lekcja 4.16) i szybkie generatory ──
 *   openUniform(rng)                         liczba z przedziału (0, 1) — bez zera i jedynki (do odwracania dystrybuanty)
 *   sampleByInversion(dist, rng)             odwracanie dystrybuanty: u z (0, 1) → dist.quantile(u)
 *   boxMullerPair(rng)                       Box–Muller: dwie liczby normalne standardowe z dwóch jednostajnych
 *   rejectionTrial(rng, pdf, min, max, top)  jedna próba metody odrzucania: punkt (x, y) i czy leży pod krzywą
 *   sampleByRejection(rng, pdf, min, max, top)  metoda odrzucania do skutku: { value, attempts }
 *   sampleIndex(rng, weights)                losowanie numeru kategorii przez sumy narastające (czytelne, O(k))
 *   buildAliasTable(weights), sampleAlias(table, rng)   metoda aliasów Walkera–Vose'a (O(1) na losowanie)
 *   sampleStandardGamma(rng, shape)          gamma o skali 1 (Marsaglia–Tsang)
 *   sampleBeta(rng, a, b)                    beta (z dwóch gamma)
 *   sampleBinomial(rng, n, p)                dwumianowy (dokładny; podział przez rozkład beta dla dużych n·p)
 *   samplePoisson(rng, mean)                 Poissona (dokładny; podział przez rozkład gamma dla dużych średnich)
 *   sampleDirichlet(rng, alphas)             Dirichleta (wagi sumujące się do 1, np. bootstrap bayesowski)
 *
 * ── Mapa pokrewieństw (lekcja 3.19) ──
 *   DISTRIBUTION_NODES       węzły grafu: id, nazwa, rodzaj, lekcja
 *   DISTRIBUTION_RELATIONS   krawędzie: z którego w który, rodzaj związku, opis słowny, suwak i granica,
 *                            opcjonalnie para konkretnych parametrów do porównania dystrybuant (sprawdzane w testach)
 *
 * KONWENCJE i odstępstwa od scipy (sprawdzane w tests/stats/dist.test.ts względem tests/fixtures/dist.json):
 *   • Kwantyl dyskretny = najmniejsze k z cdf(k) ≥ p (jak scipy), ALE quantile(0) zwraca najmniejszą wartość nośnika
 *     (scipy zwraca o jeden mniej, np. binom.ppf(0) = −1). quantileUpper(q) = najmniejsze k z sf(k) ≤ q (jak scipy.isf).
 *   • geometricDist liczy numer próby (1, 2, …), negativeBinomialDist liczy porażki (0, 1, …) — obie jak scipy.
 *     „Liczba prób do r-tego sukcesu" = wynik negativeBinomialDist + r.
 *   • discreteUniformDist(min, max) ma OBA końce włącznie (scipy.randint wyklucza górny), tak jak Rng.int.
 *   • exponentialDist i erlangDist biorą TEMPO (zdarzenia na jednostkę czasu); scipy bierze skalę = 1 / tempo.
 *   • Momenty, które nie istnieją: nieskończone → Infinity, nieokreślone → NaN. ODSTĘPSTWO: scipy podaje Infinity
 *     także dla średniej t przy df ≤ 1 i wariancji F przy d2 ≤ 2 — my NaN (tam średnia nie istnieje wcale).
 *   • geometricDist(1).quantile(p) = 1 (jedyna możliwa wartość); scipy.geom(1).ppf zwraca 0, czyli wartość spoza nośnika.
 *   • Tam, gdzie scipy gubi cyfry (poisson/binom przy parametrach ~1e6, isf rozkładów F i t w dalekim ogonie,
 *     betaincc przy x < 1e-16), testy porównują z mpmath; nasze wyniki są dokładniejsze od scipy.
 *   • Losowanie używa Rng.float() o rozdzielczości 2^−32: najdalszy możliwy wynik z odwracania dystrybuanty to
 *     kwantyl rzędu 1 − 2^−32 (np. dla wykładniczego ok. 22 średnie). Do symulacji w lekcjach w zupełności wystarcza.
 */

import type { Rng } from './rng';
import {
  betaIncompleteInverseXY,
  betaIncompleteXY,
  binomialDeviance,
  erfc,
  erfcInverse,
  gammaFunction,
  gammaP,
  gammaPInverse,
  gammaQ,
  gammaQInverse,
  logBeta,
  logFactorial,
  stirlingCorrection,
} from './special';

const LOG_2PI = Math.log(2 * Math.PI);
const LOG_SQRT_2PI = 0.5 * LOG_2PI;
const TWO32 = 4294967296;

// ═════════════════════════════ typy wspólnego API ═════════════════════════════

export type DistributionId =
  | 'bernoulli' | 'binomial' | 'geometric' | 'negativeBinomial' | 'hypergeometric' | 'poisson' | 'discreteUniform'
  | 'uniform' | 'normal' | 'exponential' | 'gamma' | 'erlang' | 'logNormal' | 'pareto' | 'weibull' | 'beta'
  | 'studentT' | 'chiSquared' | 'fisherF' | 'mixture' | 'multinomial' | 'multivariateNormal';

interface DistributionCommon {
  readonly id: DistributionId;
  /** Nazwa po polsku, np. „normalny". */
  readonly name: string;
  readonly englishName: string;
  /** Parametry pod nazwami z fabryki, np. { mean: 16.7, sd: 2.4 }. */
  readonly params: Readonly<Record<string, number>>;
  /** Ten sam rozkład w Pythonie, np. "scipy.stats.norm(loc=16.7, scale=2.4)" — do ściągi z kodem. */
  readonly scipy: string;
  /** Najmniejsza i największa możliwa wartość (może być ±Infinity). */
  readonly support: readonly [number, number];
  /** Wartość oczekiwana (średnia „w długim biegu"). */
  readonly mean: number;
  /** Wariancja = średni kwadrat odchylenia od wartości oczekiwanej. */
  readonly variance: number;
  /** Odchylenie standardowe = pierwiastek z wariancji. */
  readonly sd: number;
  density(x: number): number;
  logDensity(x: number): number;
  cdf(x: number): number;
  sf(x: number): number;
  quantile(p: number): number;
  quantileUpper(q: number): number;
  sample(rng: Rng): number;
  sampleMany(rng: Rng, n: number): Float64Array;
}

export interface ContinuousDistribution extends DistributionCommon {
  readonly kind: 'continuous';
  /** Gęstość (wysokość krzywej) w punkcie x — to samo co density. */
  pdf(x: number): number;
  logPdf(x: number): number;
}

export interface DiscreteDistribution extends DistributionCommon {
  readonly kind: 'discrete';
  /** Szansa, że wynik wynosi dokładnie k — to samo co density. Dla k niecałkowitego: 0. */
  pmf(k: number): number;
  logPmf(k: number): number;
}

export type Distribution = ContinuousDistribution | DiscreteDistribution;

/** Opis rozkładu przekazywany budowniczym (metody wołane tylko dla argumentów już sprawdzonych). */
interface Spec {
  id: DistributionId;
  name: string;
  englishName: string;
  params: Record<string, number>;
  scipy: string;
  support: [number, number];
  mean: number;
  variance: number;
  /** log gęstości / szansy dla x z nośnika (dla dyskretnych: całkowitego) */
  logDensity(x: number): number;
  /** opcjonalnie gęstość wprost (gdy dokładniejsza niż e^log) */
  density?(x: number): number;
  /** cdf i sf dla x wewnątrz nośnika (dla dyskretnych: całkowitego, min ≤ x < max) */
  cdf(x: number): number;
  sf(x: number): number;
  /** kwantyle dla p, q z przedziału (0, 1) */
  quantile(p: number): number;
  quantileUpper(q: number): number;
  sample(rng: Rng): number;
}

function sampleManyWith(sample: (rng: Rng) => number): (rng: Rng, n: number) => Float64Array {
  return (rng, n) => {
    if (!Number.isInteger(n) || n < 0) throw new Error(`sampleMany: liczba losowań musi być całkowita i nieujemna, dostałem ${n}`);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = sample(rng);
    return out;
  };
}

/** Składa obiekt rozkładu ciągłego: pilnuje brzegów nośnika i złych argumentów, resztę oddaje specyfikacji. */
function continuous(spec: Spec): ContinuousDistribution {
  const [min, max] = spec.support;
  const logPdf = (x: number): number => {
    if (Number.isNaN(x)) return NaN;
    if (x < min || x > max) return -Infinity;
    return spec.logDensity(x);
  };
  const pdf = (x: number): number => {
    if (Number.isNaN(x)) return NaN;
    if (x < min || x > max) return 0;
    return spec.density ? spec.density(x) : Math.exp(spec.logDensity(x));
  };
  return {
    kind: 'continuous',
    id: spec.id,
    name: spec.name,
    englishName: spec.englishName,
    params: Object.freeze({ ...spec.params }),
    scipy: spec.scipy,
    support: [min, max],
    mean: spec.mean,
    variance: spec.variance,
    sd: Math.sqrt(spec.variance),
    pdf,
    logPdf,
    density: pdf,
    logDensity: logPdf,
    cdf: (x) => (Number.isNaN(x) ? NaN : x <= min ? 0 : x >= max ? 1 : spec.cdf(x)),
    sf: (x) => (Number.isNaN(x) ? NaN : x <= min ? 1 : x >= max ? 0 : spec.sf(x)),
    quantile: (p) => (!(p >= 0 && p <= 1) ? NaN : p === 0 ? min : p === 1 ? max : spec.quantile(p)),
    quantileUpper: (q) => (!(q >= 0 && q <= 1) ? NaN : q === 0 ? max : q === 1 ? min : spec.quantileUpper(q)),
    sample: spec.sample,
    sampleMany: sampleManyWith(spec.sample),
  };
}

/** Składa obiekt rozkładu dyskretnego (wartości całkowite). cdf(x) dla niecałkowitego x = cdf(część całkowita x). */
function discrete(spec: Spec): DiscreteDistribution {
  const [min, max] = spec.support;
  const logPmf = (k: number): number => {
    if (Number.isNaN(k)) return NaN;
    if (!Number.isInteger(k) || k < min || k > max) return -Infinity;
    return spec.logDensity(k);
  };
  const pmf = (k: number): number => {
    if (Number.isNaN(k)) return NaN;
    if (!Number.isInteger(k) || k < min || k > max) return 0;
    return spec.density ? spec.density(k) : Math.exp(spec.logDensity(k));
  };
  return {
    kind: 'discrete',
    id: spec.id,
    name: spec.name,
    englishName: spec.englishName,
    params: Object.freeze({ ...spec.params }),
    scipy: spec.scipy,
    support: [min, max],
    mean: spec.mean,
    variance: spec.variance,
    sd: Math.sqrt(spec.variance),
    pmf,
    logPmf,
    density: pmf,
    logDensity: logPmf,
    cdf: (x) => (Number.isNaN(x) ? NaN : x < min ? 0 : x >= max ? 1 : spec.cdf(Math.floor(x))),
    sf: (x) => (Number.isNaN(x) ? NaN : x < min ? 1 : x >= max ? 0 : spec.sf(Math.floor(x))),
    quantile: (p) => (!(p >= 0 && p <= 1) ? NaN : p === 0 ? min : p === 1 ? max : spec.quantile(p)),
    quantileUpper: (q) => (!(q >= 0 && q <= 1) ? NaN : q === 0 ? max : q === 1 ? min : spec.quantileUpper(q)),
    sample: spec.sample,
    sampleMany: sampleManyWith(spec.sample),
  };
}

// ─────────────────────────── sprawdzanie parametrów ───────────────────────────

function requirePositive(value: number, what: string): void {
  if (!(value > 0) || !Number.isFinite(value)) throw new Error(`${what} musi być dodatnie i skończone, dostałem ${value}`);
}

function requireProbability(p: number, what: string): void {
  if (!(p >= 0 && p <= 1)) throw new Error(`${what}: szansa musi być z zakresu 0…1, dostałem ${p}`);
}

function requireCount(n: number, what: string): void {
  if (!Number.isInteger(n) || n < 0) throw new Error(`${what} musi być liczbą całkowitą nieujemną, dostałem ${n}`);
}

function requireFinite(value: number, what: string): void {
  if (!Number.isFinite(value)) throw new Error(`${what} musi być skończoną liczbą, dostałem ${value}`);
}

/** Zapis liczby do napisu scipy: bez zbędnych zer, z kropką dziesiętną (to jest kod Pythona). */
function py(x: number): string {
  return Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(12)));
}

// ─────────────────────────── wspólne pomocniki ───────────────────────────

/** Liczba z przedziału (0, 1) — nigdy dokładnie 0 ani 1: (liczba całkowita + ½) / 2^32. */
export function openUniform(rng: Rng): number {
  return (rng.next() + 0.5) / TWO32;
}

/**
 * Najmniejsza liczba całkowita k z przedziału lo…hi, dla której warunek(k) jest prawdziwy.
 * Warunek musi być „monotoniczny": fałsz, fałsz, …, prawda, prawda (np. „cdf(k) ≥ p"). Dla k = hi zakładamy prawdę.
 * Jak szukamy: od zgadniętego punktu skaczemy krokami 1, 2, 4, 8, … aż warunek zmieni wartość,
 * potem połowimy przedział. Przy dobrym zgadnięciu to kilka sprawdzeń.
 */
function smallestIntegerWhere(test: (k: number) => boolean, guess: number, lo: number, hi: number): number {
  let k = Number.isFinite(guess) ? Math.round(guess) : lo;
  k = Math.min(hi, Math.max(lo, k));
  let below: number; // ostatnie znane k z fałszem (albo lo − 1)
  let above: number; // pierwsze znane k z prawdą
  if (test(k)) {
    above = k;
    let step = 1;
    for (;;) {
      const candidate = above - step;
      if (candidate < lo) {
        below = lo - 1;
        break;
      }
      if (test(candidate)) {
        above = candidate;
        step *= 2;
      } else {
        below = candidate;
        break;
      }
    }
  } else {
    below = k;
    let step = 1;
    for (;;) {
      const candidate = below + step;
      if (candidate >= hi) {
        above = hi;
        break;
      }
      if (test(candidate)) {
        above = candidate;
        break;
      }
      below = candidate;
      step *= 2;
    }
  }
  while (above - below > 1) {
    const middle = Math.floor((below + above) / 2);
    if (test(middle)) above = middle;
    else below = middle;
  }
  return above;
}

/** Kwantyl rozkładu dyskretnego z dystrybuanty: najmniejsze k z cdf(k) ≥ p; start z przybliżenia normalnego. */
function discreteQuantile(cdf: (k: number) => number, p: number, mean: number, sd: number, lo: number, hi: number): number {
  const guess = mean + sd * standardNormalQuantile(p);
  return smallestIntegerWhere((k) => cdf(k) >= p, guess, lo, hi);
}

/** Kwantyl „od góry" rozkładu dyskretnego: najmniejsze k z sf(k) ≤ q (jak scipy.isf). */
function discreteQuantileUpper(sf: (k: number) => number, q: number, mean: number, sd: number, lo: number, hi: number): number {
  const guess = mean - sd * standardNormalQuantile(q);
  return smallestIntegerWhere((k) => sf(k) <= q, guess, lo, hi);
}

/**
 * log szansy dwumianowej „k sukcesów w n próbach" (k, n mogą być niecałkowite — tak liczą też rozkłady
 * ujemny dwumianowy, hipergeometryczny, beta i F). Metoda Loadera (ta sama, co w R i bibliotekach scipy):
 *   szansa = pierwiastek z (n / (2π·k·(n − k))) × e^( popr(n) − popr(k) − popr(n − k) − dev(k, n·p) − dev(n − k, n·q) ),
 * gdzie popr = stirlingCorrection, dev = binomialDeviance. Nie traci cyfr nawet przy n rzędu miliardów.
 * Słownie to wciąż: liczba sposobów × p^k × (1 − p)^(n − k).
 */
function logBinomialTerm(k: number, n: number, p: number, q: number): number {
  if (p === 0) return k === 0 ? 0 : -Infinity;
  if (q === 0) return k === n ? 0 : -Infinity;
  if (k === 0) {
    if (n === 0) return 0;
    return p < 0.1 ? -binomialDeviance(n, n * q) - n * p : n * Math.log(q);
  }
  if (k === n) return q < 0.1 ? -binomialDeviance(n, n * p) - n * q : n * Math.log(p);
  if (k < 0 || k > n) return -Infinity;
  const exponent =
    stirlingCorrection(n) - stirlingCorrection(k) - stirlingCorrection(n - k) - binomialDeviance(k, n * p) - binomialDeviance(n - k, n * q);
  return exponent - 0.5 * (LOG_2PI + Math.log(k) + Math.log1p(-k / n));
}

/**
 * log szansy Poissona „dokładnie k zdarzeń przy średniej λ" (k może być niecałkowite — tak liczy gęstość gamma):
 *   szansa = λ^k · e^(−λ) / k!  =  e^(−popr(k) − dev(k, λ)) / pierwiastek z (2π·k)   (metoda Loadera).
 */
function logPoissonTerm(k: number, mean: number): number {
  if (mean === 0) return k === 0 ? 0 : -Infinity;
  if (k === 0) return -mean;
  if (k < 0) return -Infinity;
  return -stirlingCorrection(k) - binomialDeviance(k, mean) - 0.5 * (LOG_2PI + Math.log(k));
}

// ═════════════════════════════ skróty: rozkład normalny ═════════════════════════════

function standardNormalQuantile(p: number): number {
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  return -Math.SQRT2 * erfcInverse(2 * p);
}

/**
 * Kwantyl rozkładu normalnego: wartość, poniżej której leży ułamek p wszystkich wyników.
 * Wzór słowny: kwantyl = średnia + odchylenie × z, gdzie z to kwantyl dzwonu standardowego
 * (np. z = 1,96 dla p = 0,975). Odpowiednik: scipy.stats.norm.ppf(p, loc=mean, scale=sd).
 */
export function normalQuantile(p: number, mean = 0, sd = 1): number {
  if (!(p >= 0 && p <= 1) || !(sd > 0)) return NaN;
  return mean + sd * standardNormalQuantile(p);
}

/** Kwantyl „od góry": wartość, POWYŻEJ której leży ułamek q wyników (scipy.stats.norm.isf). Dokładny dla maleńkich q. */
export function normalQuantileUpper(q: number, mean = 0, sd = 1): number {
  if (!(q >= 0 && q <= 1) || !(sd > 0)) return NaN;
  return mean - sd * standardNormalQuantile(q);
}

/**
 * Szansa wyniku WIĘKSZEGO niż x w rozkładzie normalnym (funkcja przeżycia, scipy.stats.norm.sf).
 * Wzór słowny: z = (x − średnia) / odchylenie;  szansa = ½ × erfc(z / pierwiastek z 2).
 * Liczona wprost, więc np. dla z = 10 daje 7,6e-24, a nie 0 (jak dałoby „1 − dystrybuanta").
 */
export function normalSf(x: number, mean = 0, sd = 1): number {
  if (!(sd > 0)) return NaN;
  return 0.5 * erfc((x - mean) / (sd * Math.SQRT2));
}

function normalLowerTail(x: number, mean: number, sd: number): number {
  return 0.5 * erfc(-(x - mean) / (sd * Math.SQRT2));
}

// ═════════════════════════════ skróty: t, chi-kwadrat, F ═════════════════════════════

/**
 * Gęstość rozkładu t Studenta o df stopniach swobody.
 * Wzór słowny: gęstość = (1 + t²/df) do potęgi −(df + 1)/2 / (pierwiastek z df × B(df/2, ½)).
 */
export function tPdf(x: number, df: number): number {
  if (!(df > 0) || Number.isNaN(x)) return NaN;
  return Math.exp(tLogPdf(x, df));
}

function tLogPdf(x: number, df: number): number {
  return -0.5 * Math.log(df) - logBeta(0.5 * df, 0.5) - 0.5 * (df + 1) * Math.log1p((x * x) / df);
}

/**
 * Szansa, że |T| > |x| (oba ogony) i jej dopełnienie, przez niepełną funkcję beta:
 *   szansa obu ogonów = I_u(df/2, ½),   u = df / (df + x²).
 */
function tTails(x: number, df: number): { bothTails: number; middle: number } {
  const x2 = x * x;
  const { lower, upper } = betaIncompleteXY(0.5 * df, 0.5, df / (df + x2), x2 / (df + x2));
  return { bothTails: lower, middle: upper };
}

/**
 * Dystrybuanta rozkładu t Studenta: szansa wyniku ≤ x. Odpowiednik: scipy.stats.t.cdf(x, df).
 * Wzór słowny: ogon = ½ × (szansa obu ogonów poza ±x); dla x < 0 dystrybuanta = ogon, dla x ≥ 0: 1 − ogon.
 */
export function tCdf(x: number, df: number): number {
  if (!(df > 0) || Number.isNaN(x)) return NaN;
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  const { bothTails, middle } = tTails(x, df);
  return x < 0 ? 0.5 * bothTails : 0.5 + 0.5 * middle;
}

/** Szansa wyniku > x w rozkładzie t (scipy.stats.t.sf) — dokładna w górnym ogonie. */
export function tSf(x: number, df: number): number {
  return tCdf(-x, df);
}

/** t ≥ 0, dla którego szansa wyniku > t wynosi `tail` (tail ≤ ½); odwracamy I_u(df/2, ½) = 2 × tail. */
function tUpperTailQuantile(tail: number, df: number): number {
  if (tail === 0) return Infinity;
  if (tail === 0.5) return 0;
  const twoTails = 2 * tail;
  const { x, y } = betaIncompleteInverseXY(0.5 * df, 0.5, twoTails, 1 - twoTails);
  return Math.sqrt((df * y) / x); // bo u = df/(df + t²) → t² = df × (1 − u) / u
}

/**
 * Kwantyl rozkładu t Studenta (scipy.stats.t.ppf(p, df)). Przykład: tQuantile(0,975, 9) ≈ 2,262 —
 * mnożnik do 95% przedziału ufności dla średniej z 10 pomiarów.
 */
export function tQuantile(p: number, df: number): number {
  if (!(p >= 0 && p <= 1) || !(df > 0)) return NaN;
  return p < 0.5 ? -tUpperTailQuantile(p, df) : tUpperTailQuantile(1 - p, df);
}

/** Kwantyl „od góry" t: wartość, powyżej której leży ułamek q (scipy.stats.t.isf). */
export function tQuantileUpper(q: number, df: number): number {
  if (!(q >= 0 && q <= 1) || !(df > 0)) return NaN;
  return q <= 0.5 ? tUpperTailQuantile(q, df) : -tUpperTailQuantile(1 - q, df);
}

/** Gęstość chi-kwadrat (scipy.stats.chi2.pdf). Chi-kwadrat(df) = gamma(kształt df/2, skala 2). */
export function chi2Pdf(x: number, df: number): number {
  if (!(df > 0) || Number.isNaN(x)) return NaN;
  if (x < 0) return 0;
  return Math.exp(gammaLogPdf(x, 0.5 * df, 2));
}

/**
 * Dystrybuanta chi-kwadrat: szansa, że suma df kwadratów niezależnych wartości normalnych standardowych jest ≤ x.
 * Wzór: P(df/2, x/2) — dolna niepełna funkcja gamma. Odpowiednik: scipy.stats.chi2.cdf(x, df).
 */
export function chi2Cdf(x: number, df: number): number {
  if (!(df > 0) || Number.isNaN(x)) return NaN;
  return x <= 0 ? 0 : gammaP(0.5 * df, 0.5 * x);
}

/** Szansa wyniku > x w rozkładzie chi-kwadrat (scipy.stats.chi2.sf) — to jest wartość p testu chi-kwadrat. */
export function chi2Sf(x: number, df: number): number {
  if (!(df > 0) || Number.isNaN(x)) return NaN;
  return x <= 0 ? 1 : gammaQ(0.5 * df, 0.5 * x);
}

/** Kwantyl chi-kwadrat (scipy.stats.chi2.ppf). Przykład: chi2Quantile(0,95, 1) ≈ 3,841. */
export function chi2Quantile(p: number, df: number): number {
  if (!(p >= 0 && p <= 1) || !(df > 0)) return NaN;
  return 2 * gammaPInverse(0.5 * df, p);
}

/** Kwantyl „od góry" chi-kwadrat (scipy.stats.chi2.isf) — wartość krytyczna dla poziomu istotności q. */
export function chi2QuantileUpper(q: number, df: number): number {
  if (!(q >= 0 && q <= 1) || !(df > 0)) return NaN;
  return 2 * gammaQInverse(0.5 * df, q);
}

/** Gęstość rozkładu F (scipy.stats.f.pdf). */
export function fPdf(x: number, d1: number, d2: number): number {
  if (!(d1 > 0) || !(d2 > 0) || Number.isNaN(x)) return NaN;
  if (x < 0) return 0;
  return Math.exp(fLogPdf(x, d1, d2));
}

/**
 * log gęstości F przez szansę dwumianową (jak w R): przy dużych stopniach swobody nie gubi cyfr.
 *   f = 1/(d2 + x·d1),  q = d2·f,  p = x·d1·f,  gęstość = (d1·q/2) × szansa dwumianowa((d1 − 2)/2 z (d1 + d2 − 2)/2 przy p).
 */
function fLogPdf(x: number, d1: number, d2: number): number {
  if (x === 0) return d1 > 2 ? -Infinity : d1 === 2 ? 0 : Infinity;
  if (x === Infinity) return -Infinity;
  const f = 1 / (d2 + x * d1);
  const q = d2 * f;
  const p = x * d1 * f;
  if (d1 >= 2) return Math.log((d1 * q) / 2) + logBinomialTerm((d1 - 2) / 2, (d1 + d2 - 2) / 2, p, q);
  return Math.log((d1 * d1 * q) / (2 * p * (d1 + d2))) + logBinomialTerm(d1 / 2, (d1 + d2) / 2, p, q);
}

function fTails(x: number, d1: number, d2: number): { lower: number; upper: number } {
  const denominator = d1 * x + d2;
  return betaIncompleteXY(0.5 * d1, 0.5 * d2, (d1 * x) / denominator, d2 / denominator);
}

/**
 * Dystrybuanta rozkładu F (iloraz dwóch średnich kwadratów): szansa wyniku ≤ x.
 * Wzór: I_u(d1/2, d2/2), u = d1·x / (d1·x + d2). Odpowiednik: scipy.stats.f.cdf(x, d1, d2).
 */
export function fCdf(x: number, d1: number, d2: number): number {
  if (!(d1 > 0) || !(d2 > 0) || Number.isNaN(x)) return NaN;
  if (x <= 0) return 0;
  if (x === Infinity) return 1;
  return fTails(x, d1, d2).lower;
}

/** Szansa wyniku > x w rozkładzie F (scipy.stats.f.sf) — wartość p analizy wariancji. */
export function fSf(x: number, d1: number, d2: number): number {
  if (!(d1 > 0) || !(d2 > 0) || Number.isNaN(x)) return NaN;
  if (x <= 0) return 1;
  if (x === Infinity) return 0;
  return fTails(x, d1, d2).upper;
}

function fFromBeta(x: number, y: number, d1: number, d2: number): number {
  return (d2 * x) / (d1 * y); // u = d1·F / (d1·F + d2)  →  F = (d2 / d1) × u / (1 − u)
}

/** Kwantyl rozkładu F (scipy.stats.f.ppf). */
export function fQuantile(p: number, d1: number, d2: number): number {
  if (!(p >= 0 && p <= 1) || !(d1 > 0) || !(d2 > 0)) return NaN;
  const { x, y } = betaIncompleteInverseXY(0.5 * d1, 0.5 * d2, p, 1 - p);
  return fFromBeta(x, y, d1, d2);
}

/** Kwantyl „od góry" F (scipy.stats.f.isf) — wartość krytyczna analizy wariancji. */
export function fQuantileUpper(q: number, d1: number, d2: number): number {
  if (!(q >= 0 && q <= 1) || !(d1 > 0) || !(d2 > 0)) return NaN;
  const { x, y } = betaIncompleteInverseXY(0.5 * d1, 0.5 * d2, 1 - q, q);
  return fFromBeta(x, y, d1, d2);
}

// ═════════════════════════════ skróty: dwumianowy i Poissona ═════════════════════════════

function binomialArgsValid(n: number, p: number): boolean {
  return Number.isInteger(n) && n >= 0 && p >= 0 && p <= 1;
}

/**
 * Szansa dokładnie k sukcesów w n próbach o szansie p (scipy.stats.binom.pmf).
 * Wzór słowny: liczba sposobów wyboru k prób z n × p^k × (1 − p)^(n − k) — liczone metodą Loadera.
 */
export function binomialPmf(k: number, n: number, p: number): number {
  if (!binomialArgsValid(n, p) || Number.isNaN(k)) return NaN;
  if (!Number.isInteger(k) || k < 0 || k > n) return 0;
  return Math.exp(logBinomialTerm(k, n, p, 1 - p));
}

/**
 * Szansa CO NAJWYŻEJ k sukcesów (scipy.stats.binom.cdf). Liczona przez niepełną funkcję beta:
 *   P(X ≤ k) = I_(1−p)(n − k, k + 1)  — zamiast sumowania k + 1 składników.
 */
export function binomialCdf(k: number, n: number, p: number): number {
  if (!binomialArgsValid(n, p) || Number.isNaN(k)) return NaN;
  const j = Math.floor(k);
  if (j < 0) return 0;
  if (j >= n) return 1;
  return betaIncompleteXY(n - j, j + 1, 1 - p, p).lower;
}

/** Szansa WIĘCEJ niż k sukcesów, P(X > k) (scipy.stats.binom.sf) — dokładna w górnym ogonie. */
export function binomialSf(k: number, n: number, p: number): number {
  if (!binomialArgsValid(n, p) || Number.isNaN(k)) return NaN;
  const j = Math.floor(k);
  if (j < 0) return 1;
  if (j >= n) return 0;
  return betaIncompleteXY(n - j, j + 1, 1 - p, p).upper;
}

/** Szansa dokładnie k zdarzeń w rozkładzie Poissona o średniej `mean` (scipy.stats.poisson.pmf). Wzór: średnia^k × e^(−średnia) / k!. */
export function poissonPmf(k: number, mean: number): number {
  if (!(mean >= 0) || !Number.isFinite(mean) || Number.isNaN(k)) return NaN;
  if (!Number.isInteger(k) || k < 0) return 0;
  return Math.exp(logPoissonTerm(k, mean));
}

/** Szansa CO NAJWYŻEJ k zdarzeń (scipy.stats.poisson.cdf) = Q(k + 1, średnia) — górna niepełna funkcja gamma. */
export function poissonCdf(k: number, mean: number): number {
  if (!(mean >= 0) || !Number.isFinite(mean) || Number.isNaN(k)) return NaN;
  const j = Math.floor(k);
  if (j < 0) return 0;
  if (mean === 0) return 1;
  return gammaQ(j + 1, mean);
}

/** Szansa WIĘCEJ niż k zdarzeń, P(X > k) (scipy.stats.poisson.sf) = P(k + 1, średnia). */
export function poissonSf(k: number, mean: number): number {
  if (!(mean >= 0) || !Number.isFinite(mean) || Number.isNaN(k)) return NaN;
  const j = Math.floor(k);
  if (j < 0) return 1;
  if (mean === 0) return 0;
  return gammaP(j + 1, mean);
}

// ═════════════════════════════ szybkie generatory ═════════════════════════════

/**
 * Gamma o kształcie `shape` i skali 1 — metoda Marsaglii i Tsanga (2000).
 * Pomysł: wartość gamma to prawie „d × (1 + c·z)³" dla normalnego z; drobne odchylenia poprawia odrzucanie.
 * Dla kształtu < 1: gamma(shape) = gamma(shape + 1) × u^(1/shape).
 */
export function sampleStandardGamma(rng: Rng, shape: number): number {
  if (shape < 1) return sampleStandardGamma(rng, shape + 1) * Math.pow(1 - rng.float(), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let z: number;
    let v: number;
    do {
      z = rng.normal();
      v = 1 + c * z;
    } while (v <= 0);
    v = v * v * v;
    const u = rng.float();
    if (u < 1 - 0.0331 * z * z * z * z) return d * v;
    if (Math.log(u) < 0.5 * z * z + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** ln(gamma(shape)) — wersja logarytmiczna dla maleńkich kształtów, gdzie sama wartość mogłaby wyjść 0. */
function sampleLogStandardGamma(rng: Rng, shape: number): number {
  if (shape >= 1) return Math.log(sampleStandardGamma(rng, shape));
  return Math.log(sampleStandardGamma(rng, shape + 1)) + Math.log(1 - rng.float()) / shape;
}

/** Beta(a, b) z dwóch gamma: X / (X + Y). Przy kształtach < 1 liczymy na logarytmach. */
export function sampleBeta(rng: Rng, a: number, b: number): number {
  if (a >= 1 && b >= 1) {
    const x = sampleStandardGamma(rng, a);
    const y = sampleStandardGamma(rng, b);
    return x / (x + y);
  }
  const logX = sampleLogStandardGamma(rng, a);
  const logY = sampleLogStandardGamma(rng, b);
  return 1 / (1 + Math.exp(logY - logX));
}

/** Dwumianowy dla małej średniej: odwracanie dystrybuanty krok po kroku (szansa k+1 z szansy k). */
function binomialByInversion(rng: Rng, n: number, p: number): number {
  if (p > 0.5) return n - binomialByInversion(rng, n, 1 - p);
  const q = 1 - p;
  const odds = p / q;
  let u = rng.float();
  let k = 0;
  let prob = Math.exp(n * Math.log1p(-p)); // szansa zera sukcesów
  while (u > prob && k < n) {
    u -= prob;
    prob *= ((n - k) / (k + 1)) * odds;
    k++;
  }
  return k;
}

/**
 * Dwumianowy (n, p), dokładnie. Dla n·p < 30 — odwracanie dystrybuanty. Dla większych — podział Devroye'a:
 * wyobraź sobie n liczb jednostajnych; sukces = liczba < p. Losujemy od razu i-tą co do wielkości (rozkład beta)
 * i wiemy, po której stronie p leży — zostaje mniejszy problem tego samego typu. Kilka pięter wystarcza.
 */
export function sampleBinomial(rng: Rng, n: number, p: number): number {
  if (n === 0 || p === 0) return 0;
  if (p === 1) return n;
  if (p > 0.5) return n - sampleBinomial(rng, n, 1 - p);
  let offset = 0;
  while (n * Math.min(p, 1 - p) >= 30) {
    const i = Math.floor((n + 1) / 2);
    const x = sampleBeta(rng, i, n + 1 - i); // i-ta co do wielkości z n liczb jednostajnych
    if (x >= p) {
      n = i - 1; // sukcesy są tylko wśród i − 1 liczb poniżej x, każda < p z szansą p/x
      p = p / x;
    } else {
      offset += i; // i liczb (z tą i-tą) to sukcesy; pozostałe n − i leżą powyżej x
      n -= i;
      p = (p - x) / (1 - x);
    }
  }
  return offset + binomialByInversion(rng, n, p);
}

/** Poissona dla małej średniej: odwracanie dystrybuanty (szansa k+1 = szansa k × średnia / (k+1)). */
function poissonByInversion(rng: Rng, mean: number): number {
  let u = rng.float();
  let k = 0;
  let prob = Math.exp(-mean);
  while (u > prob && k < 10000) {
    u -= prob;
    k++;
    prob *= mean / k;
  }
  return k;
}

/**
 * Poissona o średniej `mean`, dokładnie. Dla średniej < 30 — odwracanie dystrybuanty. Dla większych:
 * czas m-tego zdarzenia w procesie Poissona ma rozkład gamma(m); jeśli wypadł za średnią, wcześniejsze m − 1
 * zdarzeń rozłożyło się równomiernie (dwumianowy), a jeśli przed — liczymy m i losujemy resztę.
 */
export function samplePoisson(rng: Rng, mean: number): number {
  let offset = 0;
  while (mean >= 30) {
    const m = Math.floor((7 / 8) * mean);
    const arrival = sampleStandardGamma(rng, m);
    if (arrival > mean) return offset + sampleBinomial(rng, m - 1, mean / arrival);
    offset += m;
    mean -= arrival;
  }
  return offset + poissonByInversion(rng, mean);
}

/** Dirichlet(α1, …, αk): wagi dodatnie sumujące się do 1 — gamma(αi) podzielone przez ich sumę. */
export function sampleDirichlet(rng: Rng, alphas: readonly number[]): number[] {
  const draws = alphas.map((alpha) => {
    requirePositive(alpha, 'sampleDirichlet: każde α');
    return sampleStandardGamma(rng, alpha);
  });
  const total = draws.reduce((s, v) => s + v, 0);
  return draws.map((v) => v / total);
}

// ═════════════════════════════ rozkłady dyskretne ═════════════════════════════

/**
 * Zero-jedynkowy (Bernoulli): jedno „tak/nie" — 1 (np. awaria w sesji) z szansą p, 0 z szansą 1 − p.
 * Średnia = p,  wariancja = p × (1 − p).  scipy.stats.bernoulli(p).
 */
export function bernoulliDist(p: number): DiscreteDistribution {
  requireProbability(p, 'bernoulliDist');
  const q = 1 - p;
  return discrete({
    id: 'bernoulli', name: 'zero-jedynkowy', englishName: 'Bernoulli', params: { p },
    scipy: `scipy.stats.bernoulli(p=${py(p)})`, support: [0, 1], mean: p, variance: p * q,
    logDensity: (k) => Math.log(k === 1 ? p : q),
    density: (k) => (k === 1 ? p : q),
    cdf: () => q, // jedyna wartość wewnątrz nośnika to k = 0
    sf: () => p,
    quantile: (u) => (u <= q ? 0 : 1),
    quantileUpper: (v) => (p <= v ? 0 : 1),
    sample: (rng) => (rng.float() < p ? 1 : 0),
  });
}

/**
 * Dwumianowy: liczba sukcesów w n niezależnych próbach o tej samej szansie p (deska Galtona; liczba awarii w n sesjach).
 * Szansa dokładnie k = liczba sposobów × p^k × (1 − p)^(n − k).  Średnia = n·p,  wariancja = n·p·(1 − p).
 * scipy.stats.binom(n, p).
 */
export function binomialDist(n: number, p: number): DiscreteDistribution {
  requireCount(n, 'binomialDist: n');
  requireProbability(p, 'binomialDist');
  const q = 1 - p;
  const mean = n * p;
  const variance = n * p * q;
  const sd = Math.sqrt(variance);
  const cdf = (k: number): number => betaIncompleteXY(n - k, k + 1, q, p).lower;
  const sf = (k: number): number => betaIncompleteXY(n - k, k + 1, q, p).upper;
  return discrete({
    id: 'binomial', name: 'dwumianowy', englishName: 'binomial', params: { n, p },
    scipy: `scipy.stats.binom(n=${n}, p=${py(p)})`, support: [0, n], mean, variance,
    logDensity: (k) => logBinomialTerm(k, n, p, q),
    cdf, sf,
    quantile: (u) => discreteQuantile((k) => (k >= n ? 1 : cdf(k)), u, mean, sd, 0, n),
    quantileUpper: (v) => discreteQuantileUpper((k) => (k >= n ? 0 : sf(k)), v, mean, sd, 0, n),
    sample: (rng) => sampleBinomial(rng, n, p),
  });
}

/**
 * Geometryczny: numer próby, w której pada PIERWSZY sukces (1, 2, 3, …) — np. numer wejścia do Tunelu z pierwszym przycięciem.
 * Szansa dokładnie k = (1 − p)^(k − 1) × p   („k − 1 porażek, potem sukces").
 * Szansa więcej niż k = (1 − p)^k.  Średnia = 1/p,  wariancja = (1 − p)/p².  scipy.stats.geom(p).
 */
export function geometricDist(p: number): DiscreteDistribution {
  requireProbability(p, 'geometricDist');
  if (p === 0) throw new Error('geometricDist: szansa sukcesu musi być większa od zera (inaczej czekamy w nieskończoność)');
  const logQ = Math.log1p(-p); // ln(1 − p)
  const cdf = (k: number): number => -Math.expm1(k * logQ);
  const sf = (k: number): number => Math.exp(k * logQ);
  return discrete({
    id: 'geometric', name: 'geometryczny', englishName: 'geometric', params: { p },
    scipy: `scipy.stats.geom(p=${py(p)})`, support: [1, Infinity], mean: 1 / p, variance: (1 - p) / (p * p),
    logDensity: (k) => (k === 1 ? Math.log(p) : Math.log(p) + (k - 1) * logQ),
    cdf, sf,
    quantile: (u) => {
      // odwracanie wzoru: 1 − (1 − p)^k ≥ u  ⇔  k ≥ ln(1 − u) / ln(1 − p); potem poprawka o zaokrąglenia
      if (p === 1) return 1;
      let k = Math.max(1, Math.ceil(Math.log1p(-u) / logQ));
      if (k > 1 && cdf(k - 1) >= u) k--;
      return k;
    },
    quantileUpper: (v) => {
      if (p === 1) return 1;
      let k = Math.max(1, Math.ceil(Math.log(v) / logQ));
      if (k > 1 && sf(k - 1) <= v) k--;
      return k;
    },
    sample: (rng) => (p === 1 ? 1 : Math.max(1, Math.ceil(Math.log(1 - rng.float()) / logQ))),
  });
}

/**
 * Ujemny dwumianowy: liczba PORAŻEK przed r-tym sukcesem (0, 1, 2, …) — konwencja scipy.stats.nbinom(r, p).
 * (Liczba wszystkich prób do r-tego sukcesu = wynik + r.) r może być niecałkowite — wtedy to „Poisson
 * o losowym tempie z rozkładu gamma", typowy model zliczeń z większym rozrzutem niż Poisson.
 * Szansa dokładnie k = (k + r − 1 po k) × p^r × (1 − p)^k.  Średnia = r(1 − p)/p,  wariancja = r(1 − p)/p².
 */
export function negativeBinomialDist(r: number, p: number): DiscreteDistribution {
  requirePositive(r, 'negativeBinomialDist: r (liczba sukcesów)');
  requireProbability(p, 'negativeBinomialDist');
  if (p === 0) throw new Error('negativeBinomialDist: szansa sukcesu musi być większa od zera');
  const q = 1 - p;
  const mean = (r * q) / p;
  const variance = (r * q) / (p * p);
  const sd = Math.sqrt(variance);
  // P(X ≤ k) = I_p(r, k + 1)
  const cdf = (k: number): number => betaIncompleteXY(r, k + 1, p, q).lower;
  const sf = (k: number): number => betaIncompleteXY(r, k + 1, p, q).upper;
  return discrete({
    id: 'negativeBinomial', name: 'ujemny dwumianowy', englishName: 'negative binomial', params: { r, p },
    scipy: `scipy.stats.nbinom(n=${py(r)}, p=${py(p)})`, support: [0, p === 1 ? 0 : Infinity], mean, variance,
    // szansa = r/(r + k) × szansa dwumianowa „r sukcesów w r + k próbach" (jak w R)
    logDensity: (k) => (k === 0 ? r * Math.log(p) : Math.log(r / (r + k)) + logBinomialTerm(r, r + k, p, q)),
    cdf, sf,
    quantile: (u) => discreteQuantile(cdf, u, mean, sd, 0, Infinity),
    quantileUpper: (v) => discreteQuantileUpper(sf, v, mean, sd, 0, Infinity),
    sample: (rng) => (p === 1 ? 0 : samplePoisson(rng, sampleStandardGamma(rng, r) * (q / p))),
  });
}

/**
 * Hipergeometryczny: z puli `total` elementów, w tym `marked` oznaczonych, losujemy `draws` BEZ zwracania;
 * wynik = liczba oznaczonych w losowaniu (np. ile z 20 sprawdzonych sesji z 200 ma błąd, gdy błędnych jest 30).
 * Szansa dokładnie k = (marked po k) × (total − marked po draws − k) / (total po draws).
 * Średnia = draws × marked/total;  wariancja = średnia × (1 − marked/total) × (total − draws)/(total − 1)
 *   — mniejsza niż w dwumianowym: „poprawka na skończoną populację".
 * scipy.stats.hypergeom(M=total, n=marked, N=draws) — uwaga: w scipy litery znaczą co innego niż w wielu podręcznikach.
 */
export function hypergeometricDist(total: number, marked: number, draws: number): DiscreteDistribution {
  requireCount(total, 'hypergeometricDist: total (wielkość puli)');
  requireCount(marked, 'hypergeometricDist: marked (oznaczone)');
  requireCount(draws, 'hypergeometricDist: draws (losowane)');
  if (marked > total || draws > total) throw new Error('hypergeometricDist: oznaczonych i losowanych nie może być więcej niż całej puli');
  const lo = Math.max(0, draws - (total - marked));
  const hi = Math.min(draws, marked);
  const fraction = total > 0 ? marked / total : 0;
  const mean = draws * fraction;
  const variance = total > 1 ? mean * (1 - fraction) * ((total - draws) / (total - 1)) : 0;
  const sd = Math.sqrt(variance);
  // szansa przez trzy szanse dwumianowe przy p = draws/total (jak w R) — bez wielkich silni
  const drawFraction = total > 0 ? draws / total : 0;
  const drawRest = total > 0 ? (total - draws) / total : 1;
  const logDensity = (k: number): number =>
    logBinomialTerm(k, marked, drawFraction, drawRest) +
    logBinomialTerm(draws - k, total - marked, drawFraction, drawRest) -
    logBinomialTerm(draws, total, drawFraction, drawRest);
  /** szansa (k + 1) / szansa k */
  const ratioUp = (k: number): number => ((marked - k) * (draws - k)) / ((k + 1) * (total - marked - draws + k + 1));
  /** Suma szans od k w dół do lo — zaczynamy od k i dokładamy coraz mniejsze składniki (k ≤ wartość najczęstsza). */
  const sumDown = (k: number): number => {
    let term = Math.exp(logDensity(k));
    let sum = term;
    for (let j = k; j > lo; j--) {
      term /= ratioUp(j - 1);
      if (sum + term === sum) break;
      sum += term;
    }
    return sum;
  };
  /** Suma szans od k w górę do hi (k ≥ wartość najczęstsza). */
  const sumUp = (k: number): number => {
    let term = Math.exp(logDensity(k));
    let sum = term;
    for (let j = k; j < hi; j++) {
      term *= ratioUp(j);
      if (sum + term === sum) break;
      sum += term;
    }
    return sum;
  };
  const mode = Math.floor(((draws + 1) * (marked + 1)) / (total + 2));
  const cdf = (k: number): number => (k <= mode ? Math.min(1, sumDown(k)) : Math.max(0, 1 - sumUp(k + 1)));
  const sf = (k: number): number => (k + 1 > mode ? Math.min(1, sumUp(k + 1)) : Math.max(0, 1 - sumDown(k)));
  return discrete({
    id: 'hypergeometric', name: 'hipergeometryczny', englishName: 'hypergeometric', params: { total, marked, draws },
    scipy: `scipy.stats.hypergeom(M=${total}, n=${marked}, N=${draws})`, support: [lo, hi], mean, variance,
    logDensity,
    cdf, sf,
    quantile: (u) => discreteQuantile((k) => (k >= hi ? 1 : cdf(k)), u, mean, sd, lo, hi),
    quantileUpper: (v) => discreteQuantileUpper((k) => (k >= hi ? 0 : sf(k)), v, mean, sd, lo, hi),
    sample: (rng) => sampleHypergeometric(rng, total, marked, draws),
  });
}

/**
 * Losowanie z urny krok po kroku: przy każdym wyciągnięciu szansa trafienia oznaczonego =
 * oznaczone, które zostały / wszystkie, które zostały. Koszt: tyle kroków, ile losowań (albo ile zostaje w urnie —
 * wtedy liczymy oznaczone, które NIE zostały wylosowane, i odejmujemy).
 */
function sampleHypergeometric(rng: Rng, total: number, marked: number, draws: number): number {
  if (draws > total / 2) return marked - sampleHypergeometric(rng, total, marked, total - draws);
  let markedLeft = marked;
  let left = total;
  let hits = 0;
  for (let i = 0; i < draws; i++) {
    if (rng.float() * left < markedLeft) {
      hits++;
      markedLeft--;
    }
    left--;
  }
  return hits;
}

/**
 * Poissona: liczba zdarzeń padających losowo i niezależnie, przy średniej liczbie `mean` (np. błędy na minutę).
 * Szansa dokładnie k = średnia^k × e^(−średnia) / k!.  Średnia = wariancja = mean.  scipy.stats.poisson(mu).
 * To granica dwumianowego przy wielu próbach i małej szansie (n·p = średnia).
 */
export function poissonDist(mean: number): DiscreteDistribution {
  if (!(mean >= 0) || !Number.isFinite(mean)) throw new Error(`poissonDist: średnia musi być nieujemna i skończona, dostałem ${mean}`);
  const sd = Math.sqrt(mean);
  const cdf = (k: number): number => (mean === 0 ? 1 : gammaQ(k + 1, mean));
  const sf = (k: number): number => (mean === 0 ? 0 : gammaP(k + 1, mean));
  return discrete({
    id: 'poisson', name: 'Poissona', englishName: 'Poisson', params: { mean },
    scipy: `scipy.stats.poisson(mu=${py(mean)})`, support: [0, mean === 0 ? 0 : Infinity], mean, variance: mean,
    logDensity: (k) => logPoissonTerm(k, mean),
    cdf, sf,
    quantile: (u) => discreteQuantile(cdf, u, mean, sd, 0, Infinity),
    quantileUpper: (v) => discreteQuantileUpper(sf, v, mean, sd, 0, Infinity),
    sample: (rng) => samplePoisson(rng, mean),
  });
}

/**
 * Jednostajny dyskretny: każda liczba całkowita od min do max (OBA końce włącznie) równie prawdopodobna.
 * Szansa każdej = 1 / liczba wartości.  Średnia = (min + max)/2,  wariancja = (liczba wartości² − 1)/12.
 * scipy.stats.randint(min, max + 1) — scipy wyklucza górny koniec, my nie.
 */
export function discreteUniformDist(min: number, max: number): DiscreteDistribution {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) throw new Error(`discreteUniformDist: zły zakres ${min}…${max}`);
  const count = max - min + 1;
  const cdf = (k: number): number => (k - min + 1) / count;
  return discrete({
    id: 'discreteUniform', name: 'jednostajny dyskretny', englishName: 'discrete uniform', params: { min, max },
    scipy: `scipy.stats.randint(${min}, ${max + 1})`, support: [min, max], mean: (min + max) / 2, variance: (count * count - 1) / 12,
    logDensity: () => -Math.log(count),
    density: () => 1 / count,
    cdf,
    sf: (k) => (max - k) / count,
    quantile: (u) => {
      let k = Math.max(min, min - 1 + Math.ceil(u * count));
      if (k > min && cdf(k - 1) >= u) k--;
      return Math.min(k, max);
    },
    quantileUpper: (v) => {
      let k = Math.max(min, max - Math.floor(v * count));
      if (k > min && (max - (k - 1)) / count <= v) k--;
      return Math.min(k, max);
    },
    sample: (rng) => rng.int(min, max),
  });
}

// ═════════════════════════════ rozkłady ciągłe ═════════════════════════════

/**
 * Jednostajny ciągły na odcinku min…max: każdy kawałek odcinka tej samej długości jest równie prawdopodobny
 * (wyjście generatora losowego: min = 0, max = 1). Gęstość = 1 / (max − min).
 * Średnia = (min + max)/2,  wariancja = (max − min)²/12.  scipy.stats.uniform(loc=min, scale=max − min).
 */
export function uniformDist(min = 0, max = 1): ContinuousDistribution {
  requireFinite(min, 'uniformDist: min');
  requireFinite(max, 'uniformDist: max');
  if (!(max > min)) throw new Error(`uniformDist: max musi być większe od min, dostałem ${min}…${max}`);
  const width = max - min;
  return continuous({
    id: 'uniform', name: 'jednostajny', englishName: 'uniform', params: { min, max },
    scipy: `scipy.stats.uniform(loc=${py(min)}, scale=${py(width)})`, support: [min, max],
    mean: (min + max) / 2, variance: (width * width) / 12,
    logDensity: () => -Math.log(width),
    density: () => 1 / width,
    cdf: (x) => (x - min) / width,
    sf: (x) => (max - x) / width,
    quantile: (p) => min + p * width,
    quantileUpper: (q) => max - q * width,
    sample: (rng) => min + width * rng.float(),
  });
}

/**
 * Normalny (Gaussa, „dzwon"): suma wielu drobnych, niezależnych wpływów. Reguła 68–95–99,7.
 * Gęstość = e^(−z²/2) / (odchylenie × pierwiastek z 2π),  z = (x − średnia)/odchylenie.
 * scipy.stats.norm(loc=mean, scale=sd). Losowanie: Box–Muller, identyczne z Rng.normal(mean, sd).
 */
export function normalDist(mean = 0, sd = 1): ContinuousDistribution {
  requireFinite(mean, 'normalDist: średnia');
  requirePositive(sd, 'normalDist: odchylenie');
  return continuous({
    id: 'normal', name: 'normalny', englishName: 'normal (Gaussian)', params: { mean, sd },
    scipy: `scipy.stats.norm(loc=${py(mean)}, scale=${py(sd)})`, support: [-Infinity, Infinity],
    mean, variance: sd * sd,
    logDensity: (x) => {
      const z = (x - mean) / sd;
      return -0.5 * z * z - Math.log(sd) - LOG_SQRT_2PI;
    },
    density: (x) => {
      const z = (x - mean) / sd;
      return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
    },
    cdf: (x) => normalLowerTail(x, mean, sd),
    sf: (x) => normalSf(x, mean, sd),
    quantile: (p) => mean + sd * standardNormalQuantile(p),
    quantileUpper: (q) => mean - sd * standardNormalQuantile(q),
    sample: (rng) => rng.normal(mean, sd),
  });
}

/**
 * Wykładniczy: czas do następnego zdarzenia, gdy zdarzenia padają losowo w stałym tempie `rate` (na jednostkę czasu).
 * Gęstość = tempo × e^(−tempo × x);  szansa czekania dłużej niż x = e^(−tempo × x)   („brak pamięci").
 * Średnia = 1/tempo,  wariancja = 1/tempo².  scipy.stats.expon(scale=1/rate) — scipy bierze skalę, nie tempo.
 * Losowanie: odwracanie dystrybuanty x = −ln(1 − u)/tempo.
 */
export function exponentialDist(rate = 1): ContinuousDistribution {
  requirePositive(rate, 'exponentialDist: tempo');
  return continuous({
    id: 'exponential', name: 'wykładniczy', englishName: 'exponential', params: { rate },
    scipy: `scipy.stats.expon(scale=${py(1 / rate)})`, support: [0, Infinity], mean: 1 / rate, variance: 1 / (rate * rate),
    logDensity: (x) => Math.log(rate) - rate * x,
    cdf: (x) => -Math.expm1(-rate * x),
    sf: (x) => Math.exp(-rate * x),
    quantile: (p) => -Math.log1p(-p) / rate,
    quantileUpper: (q) => -Math.log(q) / rate,
    sample: (rng) => -Math.log(1 - rng.float()) / rate,
  });
}

/** log gęstości gamma (kształt, skala) dla x ≥ 0 — przez szansę Poissona, jak w R (dokładne dla dużych kształtów). */
function gammaLogPdf(x: number, shape: number, scale: number): number {
  if (x === 0) return shape < 1 ? Infinity : shape === 1 ? -Math.log(scale) : -Infinity;
  if (x === Infinity) return -Infinity;
  const y = x / scale;
  if (shape < 1) return logPoissonTerm(shape, y) + Math.log(shape / x);
  return logPoissonTerm(shape - 1, y) - Math.log(scale);
}

function gammaLike(
  shape: number, scale: number,
  meta: { id: DistributionId; name: string; englishName: string; params: Record<string, number>; scipy: string },
): ContinuousDistribution {
  return continuous({
    ...meta,
    support: [0, Infinity], mean: shape * scale, variance: shape * scale * scale,
    logDensity: (x) => gammaLogPdf(x, shape, scale),
    cdf: (x) => gammaP(shape, x / scale),
    sf: (x) => gammaQ(shape, x / scale),
    quantile: (p) => scale * gammaPInverse(shape, p),
    quantileUpper: (q) => scale * gammaQInverse(shape, q),
    sample: (rng) => scale * sampleStandardGamma(rng, shape),
  });
}

/**
 * Gamma (kształt, skala): dla całkowitego kształtu k — czas do k-tego zdarzenia, gdy średni odstęp między zdarzeniami = skala.
 * Gęstość = x^(kształt − 1) × e^(−x/skala) / (Γ(kształt) × skala^kształt).
 * Średnia = kształt × skala,  wariancja = kształt × skala².  scipy.stats.gamma(a=shape, scale=scale).
 */
export function gammaDist(shape: number, scale = 1): ContinuousDistribution {
  requirePositive(shape, 'gammaDist: kształt');
  requirePositive(scale, 'gammaDist: skala');
  return gammaLike(shape, scale, {
    id: 'gamma', name: 'gamma', englishName: 'gamma', params: { shape, scale },
    scipy: `scipy.stats.gamma(a=${py(shape)}, scale=${py(scale)})`,
  });
}

/**
 * Erlanga (k, tempo): czas do k-tego zdarzenia w procesie Poissona o tempie `rate` = suma k niezależnych czasów wykładniczych.
 * To gamma z kształtem k i skalą 1/tempo.  Średnia = k/tempo,  wariancja = k/tempo².  scipy.stats.erlang(a=k, scale=1/rate).
 */
export function erlangDist(k: number, rate = 1): ContinuousDistribution {
  if (!Number.isInteger(k) || k < 1) throw new Error(`erlangDist: k musi być całkowite ≥ 1, dostałem ${k}`);
  requirePositive(rate, 'erlangDist: tempo');
  return gammaLike(k, 1 / rate, {
    id: 'erlang', name: 'Erlanga', englishName: 'Erlang', params: { k, rate },
    scipy: `scipy.stats.erlang(a=${k}, scale=${py(1 / rate)})`,
  });
}

/**
 * Chi-kwadrat o df stopniach swobody: suma df kwadratów niezależnych wartości normalnych standardowych.
 * To gamma(kształt df/2, skala 2).  Średnia = df,  wariancja = 2·df.  scipy.stats.chi2(df).
 */
export function chiSquaredDist(df: number): ContinuousDistribution {
  requirePositive(df, 'chiSquaredDist: stopnie swobody');
  return gammaLike(0.5 * df, 2, {
    id: 'chiSquared', name: 'chi-kwadrat', englishName: 'chi-squared', params: { df },
    scipy: `scipy.stats.chi2(df=${py(df)})`,
  });
}

/**
 * Logarytmiczno-normalny: iloczyn wielu drobnych wpływów; czasy sesji i ładowania. Po zlogarytmowaniu — dzwon.
 * Parametry mu, sigma to średnia i odchylenie LOGARYTMU wartości (nie samej wartości!).
 * Mediana = e^mu,  średnia = e^(mu + sigma²/2),  wariancja = (e^(sigma²) − 1) × e^(2mu + sigma²).
 * scipy.stats.lognorm(s=sigma, scale=exp(mu)).
 */
export function logNormalDist(mu = 0, sigma = 1): ContinuousDistribution {
  requireFinite(mu, 'logNormalDist: mu');
  requirePositive(sigma, 'logNormalDist: sigma');
  return continuous({
    id: 'logNormal', name: 'logarytmiczno-normalny', englishName: 'log-normal', params: { mu, sigma },
    scipy: `scipy.stats.lognorm(s=${py(sigma)}, scale=np.exp(${py(mu)}))`, support: [0, Infinity],
    mean: Math.exp(mu + 0.5 * sigma * sigma),
    variance: Math.expm1(sigma * sigma) * Math.exp(2 * mu + sigma * sigma),
    logDensity: (x) => {
      if (x === 0) return -Infinity;
      const z = (Math.log(x) - mu) / sigma;
      return -0.5 * z * z - Math.log(x * sigma) - LOG_SQRT_2PI;
    },
    cdf: (x) => normalLowerTail(Math.log(x), mu, sigma),
    sf: (x) => normalSf(Math.log(x), mu, sigma),
    quantile: (p) => Math.exp(mu + sigma * standardNormalQuantile(p)),
    quantileUpper: (q) => Math.exp(mu - sigma * standardNormalQuantile(q)),
    sample: (rng) => Math.exp(rng.normal(mu, sigma)),
  });
}

/**
 * Pareto (prawo potęgowe): wartości od `scale` w górę; szansa przekroczenia x = (scale / x)^shape.
 * „1% użytkowników generuje połowę ruchu". Przy shape ≤ 1 średnia jest nieskończona, przy shape ≤ 2 — wariancja.
 * Średnia = shape × scale / (shape − 1),  wariancja = scale² × shape / ((shape − 1)² × (shape − 2)).
 * scipy.stats.pareto(b=shape, scale=scale).
 */
export function paretoDist(shape: number, scale = 1): ContinuousDistribution {
  requirePositive(shape, 'paretoDist: kształt');
  requirePositive(scale, 'paretoDist: skala (najmniejsza wartość)');
  return continuous({
    id: 'pareto', name: 'Pareto', englishName: 'Pareto', params: { shape, scale },
    scipy: `scipy.stats.pareto(b=${py(shape)}, scale=${py(scale)})`, support: [scale, Infinity],
    mean: shape > 1 ? (shape * scale) / (shape - 1) : Infinity,
    variance: shape > 2 ? (scale * scale * shape) / ((shape - 1) * (shape - 1) * (shape - 2)) : Infinity,
    logDensity: (x) => Math.log(shape) + shape * Math.log(scale) - (shape + 1) * Math.log(x),
    // ln(x / scale) jako log1p((x − scale) / scale): różnica x − scale jest dokładna, więc tuż nad progiem
    // (x = scale × (1 + 1e-10)) nie gubimy cyfr, jak przy ln(scale / x).
    cdf: (x) => -Math.expm1(-shape * Math.log1p((x - scale) / scale)),
    sf: (x) => Math.exp(-shape * Math.log1p((x - scale) / scale)),
    quantile: (p) => scale * Math.exp(-Math.log1p(-p) / shape),
    quantileUpper: (q) => scale * Math.pow(q, -1 / shape),
    sample: (rng) => scale * Math.pow(1 - rng.float(), -1 / shape),
  });
}

/**
 * Weibulla (kształt, skala): czas do odejścia/awarii, gdy ryzyko rośnie (kształt > 1) albo maleje (kształt < 1) z czasem;
 * kształt = 1 to wykładniczy. Szansa przetrwania dłużej niż x = e^(−(x/skala)^kształt).
 * Średnia = skala × Γ(1 + 1/kształt),  wariancja = skala² × [Γ(1 + 2/kształt) − Γ(1 + 1/kształt)²].
 * scipy.stats.weibull_min(c=shape, scale=scale).
 */
export function weibullDist(shape: number, scale = 1): ContinuousDistribution {
  requirePositive(shape, 'weibullDist: kształt');
  requirePositive(scale, 'weibullDist: skala');
  const g1 = gammaFunction(1 + 1 / shape);
  const g2 = gammaFunction(1 + 2 / shape);
  return continuous({
    id: 'weibull', name: 'Weibulla', englishName: 'Weibull', params: { shape, scale },
    scipy: `scipy.stats.weibull_min(c=${py(shape)}, scale=${py(scale)})`, support: [0, Infinity],
    mean: scale * g1, variance: scale * scale * (g2 - g1 * g1),
    logDensity: (x) => {
      if (x === 0) return shape < 1 ? Infinity : shape === 1 ? -Math.log(scale) : -Infinity;
      const y = x / scale;
      return Math.log(shape / scale) + (shape - 1) * Math.log(y) - Math.pow(y, shape);
    },
    cdf: (x) => -Math.expm1(-Math.pow(x / scale, shape)),
    sf: (x) => Math.exp(-Math.pow(x / scale, shape)),
    quantile: (p) => scale * Math.pow(-Math.log1p(-p), 1 / shape),
    quantileUpper: (q) => scale * Math.pow(-Math.log(q), 1 / shape),
    sample: (rng) => scale * Math.pow(-Math.log(1 - rng.float()), 1 / shape),
  });
}

/**
 * Beta(a, b) na odcinku 0…1: niepewność co do odsetka. Po zaobserwowaniu s sukcesów i f porażek
 * beta(a, b) zmienia się w beta(a + s, b + f) (lekcja 3.15). beta(1, 1) = jednostajny.
 * Gęstość = x^(a−1) × (1 − x)^(b−1) / B(a, b).  Średnia = a/(a + b),  wariancja = a·b / ((a + b)² × (a + b + 1)).
 * scipy.stats.beta(a, b).
 */
export function betaDist(a: number, b: number): ContinuousDistribution {
  requirePositive(a, 'betaDist: a');
  requirePositive(b, 'betaDist: b');
  const logB = logBeta(a, b);
  const c = a + b;
  return continuous({
    id: 'beta', name: 'beta', englishName: 'beta', params: { a, b },
    scipy: `scipy.stats.beta(a=${py(a)}, b=${py(b)})`, support: [0, 1],
    mean: a / c, variance: (a * b) / (c * c * (c + 1)),
    logDensity: (x) => {
      if (x === 0) return a < 1 ? Infinity : a === 1 ? Math.log(b) : -Infinity;
      if (x === 1) return b < 1 ? Infinity : b === 1 ? Math.log(a) : -Infinity;
      if (a <= 2 || b <= 2) return (a - 1) * Math.log(x) + (b - 1) * Math.log1p(-x) - logB;
      return Math.log(c - 1) + logBinomialTerm(a - 1, c - 2, x, 1 - x); // jak w R: bez utraty cyfr dla dużych a, b
    },
    cdf: (x) => betaIncompleteXY(a, b, x, 1 - x).lower,
    sf: (x) => betaIncompleteXY(a, b, x, 1 - x).upper,
    quantile: (p) => betaIncompleteInverseXY(a, b, p, 1 - p).x,
    quantileUpper: (q) => betaIncompleteInverseXY(a, b, 1 - q, q).x,
    sample: (rng) => sampleBeta(rng, a, b),
  });
}

/**
 * t Studenta o df stopniach swobody: (średnia z próby − prawda) / szacowany błąd standardowy, gdy dane są normalne.
 * Jak dzwon, ale z grubszymi ogonami; przy df → ∞ przechodzi w normalny standardowy.
 * Budowa: Z / pierwiastek z (chi-kwadrat(df)/df).  Średnia = 0 (df > 1),  wariancja = df/(df − 2) (df > 2).
 * scipy.stats.t(df).
 */
export function studentTDist(df: number): ContinuousDistribution {
  requirePositive(df, 'studentTDist: stopnie swobody');
  return continuous({
    id: 'studentT', name: 't Studenta', englishName: "Student's t", params: { df },
    scipy: `scipy.stats.t(df=${py(df)})`, support: [-Infinity, Infinity],
    mean: df > 1 ? 0 : NaN, variance: df > 2 ? df / (df - 2) : df > 1 ? Infinity : NaN,
    logDensity: (x) => tLogPdf(x, df),
    cdf: (x) => tCdf(x, df),
    sf: (x) => tCdf(-x, df),
    quantile: (p) => tQuantile(p, df),
    quantileUpper: (q) => tQuantileUpper(q, df),
    sample: (rng) => rng.normal() / Math.sqrt((2 * sampleStandardGamma(rng, 0.5 * df)) / df),
  });
}

/**
 * F (Fishera–Snedecora) o (d1, d2) stopniach swobody: iloraz (chi-kwadrat(d1)/d1) / (chi-kwadrat(d2)/d2) —
 * „rozrzut między grupami / rozrzut wewnątrz grup" w analizie wariancji.
 * Średnia = d2/(d2 − 2) (d2 > 2),  wariancja = 2·d2²·(d1 + d2 − 2) / (d1·(d2 − 2)²·(d2 − 4)) (d2 > 4).
 * scipy.stats.f(dfn=d1, dfd=d2).
 */
export function fisherFDist(d1: number, d2: number): ContinuousDistribution {
  requirePositive(d1, 'fisherFDist: d1');
  requirePositive(d2, 'fisherFDist: d2');
  return continuous({
    id: 'fisherF', name: 'F Fishera–Snedecora', englishName: 'F (Fisher–Snedecor)', params: { d1, d2 },
    scipy: `scipy.stats.f(dfn=${py(d1)}, dfd=${py(d2)})`, support: [0, Infinity],
    mean: d2 > 2 ? d2 / (d2 - 2) : Infinity,
    variance: d2 > 4 ? (2 * d2 * d2 * (d1 + d2 - 2)) / (d1 * (d2 - 2) * (d2 - 2) * (d2 - 4)) : d2 > 2 ? Infinity : NaN,
    logDensity: (x) => fLogPdf(x, d1, d2),
    cdf: (x) => fTails(x, d1, d2).lower,
    sf: (x) => fTails(x, d1, d2).upper,
    quantile: (p) => fQuantile(p, d1, d2),
    quantileUpper: (q) => fQuantileUpper(q, d1, d2),
    sample: (rng) => {
      const top = (2 * sampleStandardGamma(rng, 0.5 * d1)) / d1;
      const bottom = (2 * sampleStandardGamma(rng, 0.5 * d2)) / d2;
      return top / bottom;
    },
  });
}

// ═════════════════════════════ mieszanka ═════════════════════════════

export type MixtureDistribution = Distribution & {
  readonly components: readonly Distribution[];
  /** Wagi po znormalizowaniu (sumują się do 1). */
  readonly weights: readonly number[];
  /** Losowanie z informacją, z którego składnika pochodzi wartość (numer od 0). */
  sampleWithComponent(rng: Rng): { value: number; component: number };
  /**
   * „Przypisanie składnika" (responsibilities): szansa, że wartość x pochodzi z danego składnika.
   * Wzór słowny: szansa składnika i = waga i × gęstość i w x / suma po wszystkich składnikach (wag × gęstości).
   */
  responsibilities(x: number): number[];
  /** Numer składnika o największej szansie dla x. */
  assignComponent(x: number): number;
};

/**
 * Mieszanka: najpierw losujemy składnik (z wagami), potem wartość z tego składnika
 * (np. czasy klatki: 60% sprzętu mocnego ~ normalny(12, 2) i 40% słabego ~ normalny(25, 4) — dwa garby).
 * Gęstość = waga1 × gęstość1 + waga2 × gęstość2 + …   (tak samo dystrybuanta i funkcja przeżycia).
 * Średnia = suma (waga × średnia składnika);
 * wariancja = suma (waga × wariancja składnika) + suma (waga × (średnia składnika − średnia całości)²)
 *   — „rozrzut wewnątrz składników + rozrzut między nimi".
 * Wszystkie składniki muszą być tego samego rodzaju (ciągłe albo dyskretne). Wagi nie muszą sumować się do 1.
 * Kwantyl: przedział między najmniejszym a największym kwantylem składników zawsze zawiera kwantyl mieszanki — połowimy go.
 * W scipy nie ma gotowej mieszanki (scikit-learn: GaussianMixture do dopasowania).
 */
export function mixtureDist(components: readonly Distribution[], weights?: readonly number[]): MixtureDistribution {
  if (components.length === 0) throw new Error('mixtureDist: potrzebny co najmniej jeden składnik');
  const kind = components[0].kind;
  if (components.some((c) => c.kind !== kind)) throw new Error('mixtureDist: składniki muszą być wszystkie ciągłe albo wszystkie dyskretne');
  const rawWeights = weights ?? components.map(() => 1);
  if (rawWeights.length !== components.length) throw new Error('mixtureDist: liczba wag musi być równa liczbie składników');
  const totalWeight = rawWeights.reduce((s, w) => {
    if (!(w >= 0) || !Number.isFinite(w)) throw new Error(`mixtureDist: wagi muszą być nieujemne, dostałem ${w}`);
    return s + w;
  }, 0);
  if (!(totalWeight > 0)) throw new Error('mixtureDist: suma wag musi być dodatnia');
  const w = rawWeights.map((x) => x / totalWeight);
  const logW = w.map((x) => Math.log(x));
  const mean = components.reduce((s, c, i) => s + w[i] * c.mean, 0);
  const variance = components.reduce((s, c, i) => s + w[i] * (c.variance + (c.mean - mean) ** 2), 0);
  const support: [number, number] = [
    Math.min(...components.map((c) => c.support[0])),
    Math.max(...components.map((c) => c.support[1])),
  ];
  const weightedSum = (f: (c: Distribution) => number): number => components.reduce((s, c, i) => (w[i] > 0 ? s + w[i] * f(c) : s), 0);
  const logDensity = (x: number): number => {
    // log(suma wag × gęstości) liczony jako „największy składnik + log(suma e^(różnic))" — bez niedomiaru
    const terms = components.map((c, i) => logW[i] + c.logDensity(x));
    const top = Math.max(...terms);
    if (top === -Infinity || !Number.isFinite(top)) return top;
    return top + Math.log(terms.reduce((s, t) => s + Math.exp(t - top), 0));
  };
  const cdf = (x: number): number => Math.min(1, weightedSum((c) => c.cdf(x)));
  const sf = (x: number): number => Math.min(1, weightedSum((c) => c.sf(x)));
  const bracket = (values: number[]): [number, number] => [Math.min(...values), Math.max(...values)];
  const quantile = (p: number): number => {
    const [lo, hi] = bracket(components.filter((_, i) => w[i] > 0).map((c) => c.quantile(p)));
    if (kind === 'discrete') return smallestIntegerWhere((k) => cdf(k) >= p, lo, lo, hi);
    return bisect((x) => cdf(x) >= p, lo, hi);
  };
  const quantileUpper = (q: number): number => {
    const [lo, hi] = bracket(components.filter((_, i) => w[i] > 0).map((c) => c.quantileUpper(q)));
    if (kind === 'discrete') return smallestIntegerWhere((k) => sf(k) <= q, lo, lo, hi);
    return bisect((x) => sf(x) <= q, lo, hi);
  };
  const pickComponent = (rng: Rng): number => sampleIndex(rng, w);
  const sampleWithComponent = (rng: Rng): { value: number; component: number } => {
    const component = pickComponent(rng);
    return { value: components[component].sample(rng), component };
  };
  const sample = (rng: Rng): number => sampleWithComponent(rng).value;
  const responsibilities = (x: number): number[] => {
    const terms = components.map((c, i) => logW[i] + c.logDensity(x));
    const top = Math.max(...terms);
    if (top === -Infinity) return w.map(() => NaN);
    const scaled = terms.map((t) => Math.exp(t - top));
    const total = scaled.reduce((s, v) => s + v, 0);
    return scaled.map((v) => v / total);
  };
  const assignComponent = (x: number): number => {
    const r = responsibilities(x);
    let best = 0;
    for (let i = 1; i < r.length; i++) if (r[i] > r[best]) best = i;
    return best;
  };
  const spec: Spec = {
    id: 'mixture', name: 'mieszanka', englishName: 'mixture',
    params: Object.fromEntries(w.map((x, i) => [`w${i}`, x])),
    scipy: `# mieszanka: ${components.map((c, i) => `${py(w[i])} × ${c.scipy}`).join(' + ')}`,
    support, mean, variance, logDensity,
    density: (x) => weightedSum((c) => c.density(x)),
    cdf, sf, quantile, quantileUpper, sample,
  };
  const base = kind === 'continuous' ? continuous(spec) : discrete(spec);
  return Object.assign(base, { components, weights: w, sampleWithComponent, responsibilities, assignComponent });
}

/** Połowienie przedziału [lo, hi] dla monotonicznego warunku (fałsz → prawda); zwraca najmniejsze x z prawdą. */
function bisect(test: (x: number) => boolean, lo: number, hi: number): number {
  if (lo === hi) return lo;
  for (let i = 0; i < 400; i++) {
    const middle = 0.5 * (lo + hi);
    if (middle === lo || middle === hi) break;
    if (test(middle)) hi = middle;
    else lo = middle;
  }
  return hi;
}

// ═════════════════════════════ wielomianowy ═════════════════════════════

export interface MultinomialDistribution {
  readonly id: 'multinomial';
  readonly kind: 'multinomial';
  readonly name: string;
  readonly englishName: string;
  readonly scipy: string;
  /** Liczba losowań (np. 200 sesji). */
  readonly n: number;
  /** Szanse kategorii po znormalizowaniu (np. sześć stref startowych). */
  readonly probs: readonly number[];
  /** Średnie liczebności: n × szansa kategorii. */
  readonly mean: readonly number[];
  /** Macierz kowariancji: na przekątnej n·p·(1 − p), poza nią −n·pi·pj (więcej w jednej = mniej w innych). */
  readonly covariance: readonly (readonly number[])[];
  /** Szansa dokładnie tych liczebności (muszą sumować się do n). */
  pmf(counts: readonly number[]): number;
  logPmf(counts: readonly number[]): number;
  /** Jedno losowanie: tablica liczebności kategorii. */
  sample(rng: Rng): number[];
  sampleMany(rng: Rng, count: number): number[][];
}

/**
 * Wielomianowy: n niezależnych wyborów jednej z k kategorii (np. strefa startowa z sześciu) — ile razy padła każda.
 * Szansa liczebności (x1, …, xk) = n! / (x1! × … × xk!) × p1^x1 × … × pk^xk.
 * Losowanie: kategoria po kategorii z rozkładu dwumianowego — „ile z pozostałych losowań trafi tutaj".
 * scipy.stats.multinomial(n, p). Szanse są normalizowane (mogą być np. liczebnościami).
 */
export function multinomialDist(n: number, probs: readonly number[]): MultinomialDistribution {
  requireCount(n, 'multinomialDist: n');
  if (probs.length === 0) throw new Error('multinomialDist: potrzebna co najmniej jedna kategoria');
  const total = probs.reduce((s, p) => {
    if (!(p >= 0) || !Number.isFinite(p)) throw new Error(`multinomialDist: szanse muszą być nieujemne, dostałem ${p}`);
    return s + p;
  }, 0);
  if (!(total > 0)) throw new Error('multinomialDist: suma szans musi być dodatnia');
  const p = probs.map((x) => x / total);
  const logPmf = (counts: readonly number[]): number => {
    if (counts.length !== p.length) return NaN;
    let sum = 0;
    let result = logFactorial(n);
    for (let i = 0; i < p.length; i++) {
      const x = counts[i];
      if (!Number.isInteger(x) || x < 0) return -Infinity;
      sum += x;
      result -= logFactorial(x);
      if (x > 0) result += p[i] === 0 ? -Infinity : x * Math.log(p[i]); // 0 × ln 0 = 0
    }
    return sum === n ? result : -Infinity;
  };
  const sample = (rng: Rng): number[] => {
    const counts = new Array<number>(p.length).fill(0);
    let remaining = n;
    let remainingProb = 1;
    for (let i = 0; i < p.length - 1 && remaining > 0; i++) {
      const share = remainingProb > 0 ? Math.min(1, Math.max(0, p[i] / remainingProb)) : 1;
      counts[i] = sampleBinomial(rng, remaining, share);
      remaining -= counts[i];
      remainingProb -= p[i];
    }
    counts[p.length - 1] += remaining;
    return counts;
  };
  return {
    id: 'multinomial', kind: 'multinomial', name: 'wielomianowy', englishName: 'multinomial',
    scipy: `scipy.stats.multinomial(n=${n}, p=[${p.map(py).join(', ')}])`,
    n, probs: p,
    mean: p.map((x) => n * x),
    covariance: p.map((pi, i) => p.map((pj, j) => (i === j ? n * pi * (1 - pi) : -n * pi * pj))),
    pmf: (counts) => Math.exp(logPmf(counts)),
    logPmf,
    sample,
    sampleMany: (rng, count) => {
      requireCount(count, 'sampleMany: liczba losowań');
      const out: number[][] = [];
      for (let i = 0; i < count; i++) out.push(sample(rng));
      return out;
    },
  };
}

// ═════════════════════════════ normalny wielowymiarowy ═════════════════════════════

export interface EllipsoidAxis {
  /** Kierunek osi (wektor jednostkowy). */
  direction: number[];
  /** Połowa długości osi: pierwiastek z (wariancja wzdłuż osi × promień²). */
  halfLength: number;
  /** Wariancja wzdłuż tej osi (wartość własna macierzy kowariancji). */
  variance: number;
}

export interface Ellipsoid {
  center: number[];
  /** Osie od najdłuższej do najkrótszej. */
  axes: EllipsoidAxis[];
  /** Promień w „odchyleniach": pierwiastek z kwantylu chi-kwadrat(poziom, wymiar). */
  radius: number;
  /** Jaka część chmury leży w środku (= żądany poziom). */
  level: number;
}

export interface MultivariateNormalDistribution {
  readonly id: 'multivariateNormal';
  readonly kind: 'multivariate';
  readonly name: string;
  readonly englishName: string;
  readonly scipy: string;
  readonly dimension: number;
  readonly mean: readonly number[];
  readonly covariance: readonly (readonly number[])[];
  /** Macierz współczynników korelacji. */
  readonly correlation: readonly (readonly number[])[];
  /** Dolnotrójkątny „pierwiastek" macierzy kowariancji L (L × Lᵀ = kowariancja) z rozkładu Choleskiego. */
  readonly cholesky: readonly (readonly number[])[];
  pdf(point: readonly number[]): number;
  logPdf(point: readonly number[]): number;
  /** Kwadrat odległości Mahalanobisa: „ile odchyleń" od środka, z uwzględnieniem pochylenia chmury. */
  mahalanobisSquared(point: readonly number[]): number;
  /** Jedna losowa pozycja: środek + L × (niezależne wartości normalne standardowe). */
  sample(rng: Rng): number[];
  sampleMany(rng: Rng, count: number): number[][];
  /** Elipsa (2D) / elipsoida (3D) rozrzutu zawierająca ułamek `level` chmury (np. 0,95). */
  ellipsoid(level: number): Ellipsoid;
  /** Punkty obrysu elipsy (tylko 2D) — do narysowania linią. */
  ellipsePoints(level: number, segments?: number): number[][];
  /** Rozkład jednej współrzędnej (brzegowy): normalny(średnia i, pierwiastek z wariancji i). */
  marginal(index: number): ContinuousDistribution;
  /** Szansa, że punkt leży w odległości Mahalanobisa ≤ r od środka = chi-kwadrat(wymiar).cdf(r²). */
  fractionWithin(radius: number): number;
}

/**
 * Rozkład Choleskiego: macierz kowariancji = L × Lᵀ, L dolnotrójkątna. To „pierwiastek" z macierzy:
 * jeśli z ma niezależne współrzędne normalne standardowe, to L × z ma kowariancję dokładnie taką, jak zadana.
 * Kolumna po kolumnie: L[j][j] = pierwiastek z (cov[j][j] − suma L[j][k]²),  L[i][j] = (cov[i][j] − suma L[i][k]·L[j][k]) / L[j][j].
 * Rzuca wyjątek, gdy macierz nie jest dodatnio określona (np. korelacja ±1 albo sprzeczne korelacje).
 */
export function choleskyDecomposition(matrix: readonly (readonly number[])[]): number[][] {
  const n = matrix.length;
  const L = matrix.map(() => new Array<number>(n).fill(0));
  for (let j = 0; j < n; j++) {
    let diagonal = matrix[j][j];
    for (let k = 0; k < j; k++) diagonal -= L[j][k] * L[j][k];
    if (!(diagonal > 0)) throw new Error('choleskyDecomposition: macierz kowariancji nie jest dodatnio określona');
    L[j][j] = Math.sqrt(diagonal);
    for (let i = j + 1; i < n; i++) {
      let value = matrix[i][j];
      for (let k = 0; k < j; k++) value -= L[i][k] * L[j][k];
      L[i][j] = value / L[j][j];
    }
  }
  return L;
}

/**
 * Wartości i wektory własne macierzy symetrycznej metodą Jacobiego: obracamy układ współrzędnych tak długo,
 * aż macierz stanie się przekątniowa; na przekątnej zostają wariancje wzdłuż osi, kolumny obrotu to kierunki osi.
 * Wynik posortowany malejąco po wartości własnej.
 */
export function symmetricEigen(matrix: readonly (readonly number[])[]): { values: number[]; vectors: number[][] } {
  const n = matrix.length;
  const a = matrix.map((row) => [...row]);
  const v = matrix.map((_, i) => matrix.map((__, j): number => (i === j ? 1 : 0))); // na start: brak obrotu
  for (let sweep = 0; sweep < 100; sweep++) {
    let offDiagonal = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) offDiagonal += a[i][j] * a[i][j];
    if (offDiagonal < 1e-30) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        // kąt obrotu, który zeruje a[p][q]
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k];
          const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p];
          const vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = a.map((_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  return {
    values: order.map((i) => a[i][i]),
    vectors: order.map((i) => v.map((row) => row[i])),
  };
}

/**
 * Normalny wielowymiarowy (2D, 3D, …): chmura pozycji o zadanym środku i macierzy kowariancji
 * (na przekątnej wariancje współrzędnych, poza nią kowariancje — „pochylenie" chmury).
 * Gęstość = e^(−odległość Mahalanobisa² / 2) / pierwiastek z ((2π)^wymiar × wyznacznik kowariancji).
 * Losowanie: środek + L × z, gdzie L z rozkładu Choleskiego, z — niezależne normalne standardowe.
 * scipy.stats.multivariate_normal(mean, cov).
 */
export function multivariateNormalDist(mean: readonly number[], covariance: readonly (readonly number[])[]): MultivariateNormalDistribution {
  const d = mean.length;
  if (d === 0) throw new Error('multivariateNormalDist: potrzebny co najmniej jeden wymiar');
  if (covariance.length !== d || covariance.some((row) => row.length !== d)) {
    throw new Error(`multivariateNormalDist: macierz kowariancji musi mieć wymiar ${d}×${d}`);
  }
  for (let i = 0; i < d; i++) {
    requireFinite(mean[i], 'multivariateNormalDist: średnia');
    for (let j = 0; j < d; j++) {
      if (Math.abs(covariance[i][j] - covariance[j][i]) > 1e-12 * (Math.abs(covariance[i][j]) + 1e-300)) {
        throw new Error('multivariateNormalDist: macierz kowariancji musi być symetryczna');
      }
    }
  }
  const L = choleskyDecomposition(covariance);
  let logDeterminant = 0;
  for (let i = 0; i < d; i++) logDeterminant += 2 * Math.log(L[i][i]);
  const center = [...mean];
  const cov = covariance.map((row) => [...row]);
  /** odległość Mahalanobisa²: rozwiązujemy L × z = (punkt − środek), wynik = suma z². */
  const mahalanobisSquared = (point: readonly number[]): number => {
    if (point.length !== d) return NaN;
    const z = new Array<number>(d);
    let total = 0;
    for (let i = 0; i < d; i++) {
      let value = point[i] - center[i];
      for (let k = 0; k < i; k++) value -= L[i][k] * z[k];
      z[i] = value / L[i][i];
      total += z[i] * z[i];
    }
    return total;
  };
  const logPdf = (point: readonly number[]): number => -0.5 * (d * LOG_2PI + logDeterminant + mahalanobisSquared(point));
  const sample = (rng: Rng): number[] => {
    const z = new Array<number>(d);
    for (let i = 0; i < d; i++) z[i] = rng.normal();
    const point = new Array<number>(d);
    for (let i = 0; i < d; i++) {
      let value = center[i];
      for (let k = 0; k <= i; k++) value += L[i][k] * z[k];
      point[i] = value;
    }
    return point;
  };
  const ellipsoid = (level: number): Ellipsoid => {
    if (!(level > 0 && level < 1)) throw new Error(`ellipsoid: poziom musi być z przedziału (0, 1), dostałem ${level}`);
    const radius = Math.sqrt(chi2Quantile(level, d));
    const { values, vectors } = symmetricEigen(cov);
    return {
      center: [...center],
      axes: values.map((variance, i) => ({ direction: vectors[i], variance, halfLength: radius * Math.sqrt(Math.max(0, variance)) })),
      radius,
      level,
    };
  };
  return {
    id: 'multivariateNormal', kind: 'multivariate', name: 'normalny wielowymiarowy', englishName: 'multivariate normal',
    scipy: `scipy.stats.multivariate_normal(mean=[${center.map(py).join(', ')}], cov=[${cov.map((r) => `[${r.map(py).join(', ')}]`).join(', ')}])`,
    dimension: d,
    mean: center,
    covariance: cov,
    correlation: cov.map((row, i) => row.map((c, j) => c / Math.sqrt(cov[i][i] * cov[j][j]))),
    cholesky: L,
    pdf: (point) => Math.exp(logPdf(point)),
    logPdf,
    mahalanobisSquared,
    sample,
    sampleMany: (rng, count) => {
      requireCount(count, 'sampleMany: liczba losowań');
      const out: number[][] = [];
      for (let i = 0; i < count; i++) out.push(sample(rng));
      return out;
    },
    ellipsoid,
    ellipsePoints: (level, segments = 64) => {
      if (d !== 2) throw new Error('ellipsePoints: tylko dla dwóch wymiarów (dla 3D użyj ellipsoid)');
      const { axes } = ellipsoid(level);
      const points: number[][] = [];
      for (let i = 0; i <= segments; i++) {
        const angle = (2 * Math.PI * i) / segments;
        const a = axes[0].halfLength * Math.cos(angle);
        const b = axes[1].halfLength * Math.sin(angle);
        points.push([
          center[0] + a * axes[0].direction[0] + b * axes[1].direction[0],
          center[1] + a * axes[0].direction[1] + b * axes[1].direction[1],
        ]);
      }
      return points;
    },
    marginal: (index) => {
      if (!(index >= 0 && index < d) || !Number.isInteger(index)) throw new Error(`marginal: zły numer współrzędnej ${index}`);
      return normalDist(center[index], Math.sqrt(cov[index][index]));
    },
    fractionWithin: (radius) => chi2Cdf(radius * radius, d),
  };
}

// ═════════════════════════════ losowanie krok po kroku (część 4) ═════════════════════════════

/**
 * Odwracanie dystrybuanty (inverse transform sampling): losujemy liczbę u z przedziału (0, 1) — „wysokość na osi
 * pionowej wykresu dystrybuanty" — i rzutujemy na oś poziomą: wynik = kwantyl(u).
 * Działa dla każdego rozkładu, ale bywa wolne (kwantyl trzeba liczyć numerycznie). Dla rozkładu dyskretnego
 * daje najmniejsze k, przy którym schodki dystrybuanty sięgają u.
 */
export function sampleByInversion(dist: Distribution, rng: Rng): number {
  return dist.quantile(openUniform(rng));
}

/**
 * Metoda Boxa–Mullera: z dwóch liczb jednostajnych u1, u2 dwie niezależne liczby normalne standardowe.
 *   promień = pierwiastek z (−2 × ln u1),  kąt = 2π × u2,  wynik = (promień × cos kąta, promień × sin kąta).
 * Pierwsza liczba jest identyczna z Rng.normal() (zużywa te same dwie liczby generatora).
 */
export function boxMullerPair(rng: Rng): [number, number] {
  const u1 = 1 - rng.float(); // (0, 1] — logarytm z zera nie istnieje
  const u2 = rng.float();
  const radius = Math.sqrt(-2 * Math.log(u1));
  const angle = 2 * Math.PI * u2;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

/**
 * Jedna próba metody odrzucania (rejection sampling): rzucamy punkt równomiernie w prostokąt
 * [min, max] × [0, top] i sprawdzamy, czy wypadł POD krzywą gęstości. `top` musi być ≥ największej wartości gęstości.
 */
export function rejectionTrial(
  rng: Rng, pdf: (x: number) => number, min: number, max: number, top: number,
): { x: number; y: number; accepted: boolean } {
  const x = min + (max - min) * rng.float();
  const y = top * rng.float();
  return { x, y, accepted: y < pdf(x) };
}

/**
 * Metoda odrzucania do skutku: powtarzamy rejectionTrial, aż punkt trafi pod krzywą; jego x jest wynikiem.
 * Średnio potrzeba (pole prostokąta / pole pod krzywą) prób. Zwraca też liczbę prób (do pokazania kosztu).
 */
export function sampleByRejection(
  rng: Rng, pdf: (x: number) => number, min: number, max: number, top: number, maxAttempts = 1_000_000,
): { value: number; attempts: number } {
  for (let attempts = 1; attempts <= maxAttempts; attempts++) {
    const trial = rejectionTrial(rng, pdf, min, max, top);
    if (trial.accepted) return { value: trial.x, attempts };
  }
  throw new Error(`sampleByRejection: brak trafienia w ${maxAttempts} próbach — czy „top" i przedział pasują do krzywej?`);
}

/**
 * Losowanie numeru kategorii z wagami przez sumy narastające: u = losowa × suma wag; idziemy po kolei,
 * dodając wagi, aż suma przekroczy u. Czytelne; koszt rośnie z liczbą kategorii (dla wielu — metoda aliasów).
 */
export function sampleIndex(rng: Rng, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  if (!(total > 0)) throw new Error('sampleIndex: suma wag musi być dodatnia');
  let u = rng.float() * total;
  for (let i = 0; i < weights.length; i++) {
    if (u < weights[i]) return i;
    u -= weights[i];
  }
  // zaokrąglenia mogły zostawić maleńką resztę — zwracamy ostatnią kategorię o dodatniej wadze
  for (let i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i;
  return weights.length - 1;
}

export interface AliasTable {
  /** Szansa zatrzymania „własnej" kategorii w każdej szufladzie. */
  probability: Float64Array;
  /** Kategoria-zastępca w każdej szufladzie. */
  alias: Int32Array;
}

/**
 * Tablica aliasów (Walker, wariant Vose'a): k szuflad jednakowej wysokości; w każdej mieści się kawałek „własnej"
 * kategorii i co najwyżej jeden zastępca, który wypełnia resztę. Budowa: kategorie za małe łatamy nadmiarem
 * kategorii za dużych. Losowanie: wybierz szufladę, potem rzut monetą o szansie probability[szuflada].
 */
export function buildAliasTable(weights: readonly number[]): AliasTable {
  const k = weights.length;
  const total = weights.reduce((s, w) => s + w, 0);
  if (k === 0 || !(total > 0)) throw new Error('buildAliasTable: potrzebna co najmniej jedna dodatnia waga');
  const scaled = weights.map((w) => (w * k) / total); // średnio 1 na szufladę
  const probability = new Float64Array(k);
  const alias = new Int32Array(k);
  const small: number[] = [];
  const large: number[] = [];
  scaled.forEach((s, i) => (s < 1 ? small : large).push(i));
  while (small.length > 0 && large.length > 0) {
    const s = small.pop() as number;
    const l = large.pop() as number;
    probability[s] = scaled[s];
    alias[s] = l;
    scaled[l] = scaled[l] + scaled[s] - 1; // duża oddała kawałek, żeby dopełnić szufladę małej
    (scaled[l] < 1 ? small : large).push(l);
  }
  for (const i of large) probability[i] = 1;
  for (const i of small) probability[i] = 1; // tylko resztki zaokrągleń
  return { probability, alias };
}

/** Losowanie z tablicy aliasów: jedna szuflada + jeden rzut — stały koszt bez względu na liczbę kategorii. */
export function sampleAlias(table: AliasTable, rng: Rng): number {
  const column = rng.int(0, table.probability.length - 1);
  return rng.float() < table.probability[column] ? column : table.alias[column];
}

// ═════════════════════════════ katalog i fabryka po nazwie ═════════════════════════════

export interface ParameterSpec {
  key: string;
  /** Etykieta suwaka po polsku. */
  label: string;
  min: number;
  max: number;
  step: number;
  /** Wartość domyślna. */
  value: number;
  integer?: boolean;
}

export interface CatalogEntry {
  id: DistributionId;
  name: string;
  englishName: string;
  kind: 'discrete' | 'continuous' | 'multivariate' | 'mixture';
  /** Numer lekcji w części 3. */
  lesson: string;
  /** Mechanizm, który wytwarza ten rozkład (jednym zdaniem). */
  mechanism: string;
  /** Gdzie występuje w telemetrii Stacji. */
  telemetry: string;
  /** Suwaki parametrów (puste dla rozkładów o złożonych parametrach: mieszanka, wielomianowy, wielowymiarowy). */
  parameters: ParameterSpec[];
}

const P = (key: string, label: string, min: number, max: number, step: number, value: number, integer = false): ParameterSpec => ({
  key, label, min, max, step, value, integer,
});

export const DISTRIBUTION_CATALOG: readonly CatalogEntry[] = [
  { id: 'bernoulli', name: 'zero-jedynkowy', englishName: 'Bernoulli', kind: 'discrete', lesson: '3.1',
    mechanism: 'Jedno „tak/nie" z szansą p.', telemetry: 'Czy w sesji wystąpiła awaria.',
    parameters: [P('p', 'szansa „tak"', 0, 1, 0.01, 0.3)] },
  { id: 'binomial', name: 'dwumianowy', englishName: 'binomial', kind: 'discrete', lesson: '3.2',
    mechanism: 'Liczba „tak" w n niezależnych próbach o tej samej szansie.', telemetry: 'Liczba sesji z awarią wśród n sprawdzonych.',
    parameters: [P('n', 'liczba prób', 1, 200, 1, 20, true), P('p', 'szansa sukcesu', 0, 1, 0.01, 0.3)] },
  { id: 'geometric', name: 'geometryczny', englishName: 'geometric', kind: 'discrete', lesson: '3.3',
    mechanism: 'Numer próby z pierwszym sukcesem.', telemetry: 'Numer wejścia do Tunelu, przy którym pierwszy raz wystąpiło przycięcie.',
    parameters: [P('p', 'szansa sukcesu', 0.01, 1, 0.01, 0.2)] },
  { id: 'negativeBinomial', name: 'ujemny dwumianowy', englishName: 'negative binomial', kind: 'discrete', lesson: '3.3',
    mechanism: 'Liczba porażek przed r-tym sukcesem; albo Poisson o losowym tempie.', telemetry: 'Liczba błędów na użytkownika, gdy użytkownicy różnią się skłonnością do błędów.',
    parameters: [P('r', 'liczba sukcesów r', 0.5, 50, 0.5, 3), P('p', 'szansa sukcesu', 0.01, 1, 0.01, 0.4)] },
  { id: 'hypergeometric', name: 'hipergeometryczny', englishName: 'hypergeometric', kind: 'discrete', lesson: '3.4',
    mechanism: 'Liczba oznaczonych przy losowaniu bez zwracania z małej puli.', telemetry: 'Ile z 20 skontrolowanych sesji z puli 200 ma błąd.',
    parameters: [P('total', 'wielkość puli', 1, 500, 1, 200, true), P('marked', 'oznaczonych w puli', 0, 500, 1, 30, true), P('draws', 'losowanych', 0, 500, 1, 20, true)] },
  { id: 'poisson', name: 'Poissona', englishName: 'Poisson', kind: 'discrete', lesson: '3.5',
    mechanism: 'Liczba zdarzeń padających losowo i niezależnie w ustalonym oknie.', telemetry: 'Liczba błędów na minutę.',
    parameters: [P('mean', 'średnia liczba zdarzeń', 0, 50, 0.1, 4)] },
  { id: 'multinomial', name: 'wielomianowy', englishName: 'multinomial', kind: 'multivariate', lesson: '3.7',
    mechanism: 'n wyborów jednej z k kategorii; liczebność każdej.', telemetry: 'Wybór strefy startowej z sześciu przez 200 sesji.',
    parameters: [] },
  { id: 'discreteUniform', name: 'jednostajny dyskretny', englishName: 'discrete uniform', kind: 'discrete', lesson: '3.8',
    mechanism: 'Każda liczba całkowita z zakresu równie prawdopodobna.', telemetry: 'Losowy numer serwera z puli.',
    parameters: [P('min', 'najmniejsza', -20, 20, 1, 1, true), P('max', 'największa', -20, 40, 1, 6, true)] },
  { id: 'uniform', name: 'jednostajny', englishName: 'uniform', kind: 'continuous', lesson: '3.8',
    mechanism: 'Każdy kawałek odcinka tej samej długości równie prawdopodobny.', telemetry: 'Wyjście generatora liczb losowych.',
    parameters: [P('min', 'początek', -10, 10, 0.1, 0), P('max', 'koniec', -10, 20, 0.1, 1)] },
  { id: 'normal', name: 'normalny', englishName: 'normal', kind: 'continuous', lesson: '3.9',
    mechanism: 'Suma wielu drobnych, niezależnych wpływów.', telemetry: 'Czas klatki na jednym typie sprzętu w spokojnej strefie.',
    parameters: [P('mean', 'średnia', -50, 50, 0.1, 16.7), P('sd', 'odchylenie', 0.1, 20, 0.1, 2.4)] },
  { id: 'exponential', name: 'wykładniczy', englishName: 'exponential', kind: 'continuous', lesson: '3.10',
    mechanism: 'Czas do następnego zdarzenia przy stałym tempie; brak pamięci.', telemetry: 'Czas między kolejnymi błędami.',
    parameters: [P('rate', 'tempo (zdarzenia na jednostkę czasu)', 0.05, 10, 0.05, 0.5)] },
  { id: 'gamma', name: 'gamma', englishName: 'gamma', kind: 'continuous', lesson: '3.11',
    mechanism: 'Czas do k-tego zdarzenia (dla całkowitego kształtu); elastyczny kształt dla dodatnich wartości.', telemetry: 'Czas do trzeciego teleportu.',
    parameters: [P('shape', 'kształt', 0.1, 30, 0.1, 3), P('scale', 'skala', 0.1, 10, 0.1, 2)] },
  { id: 'erlang', name: 'Erlanga', englishName: 'Erlang', kind: 'continuous', lesson: '3.11',
    mechanism: 'Suma k niezależnych czasów wykładniczych.', telemetry: 'Czas do k-tego błędu przy stałym tempie błędów.',
    parameters: [P('k', 'numer zdarzenia k', 1, 30, 1, 3, true), P('rate', 'tempo', 0.05, 10, 0.05, 0.5)] },
  { id: 'logNormal', name: 'logarytmiczno-normalny', englishName: 'log-normal', kind: 'continuous', lesson: '3.12',
    mechanism: 'Iloczyn wielu drobnych wpływów; logarytm ma rozkład normalny.', telemetry: 'Czasy sesji i czasy ładowania.',
    parameters: [P('mu', 'średnia logarytmu', -3, 6, 0.05, 2.6), P('sigma', 'odchylenie logarytmu', 0.05, 3, 0.05, 0.9)] },
  { id: 'pareto', name: 'Pareto', englishName: 'Pareto', kind: 'continuous', lesson: '3.13',
    mechanism: 'Prawo potęgowe: „bogaci się bogacą"; bardzo ciężki ogon.', telemetry: 'Ruch generowany przez użytkownika (garstka robi połowę).',
    parameters: [P('shape', 'kształt (grubość ogona)', 0.5, 6, 0.05, 1.5), P('scale', 'najmniejsza wartość', 0.1, 20, 0.1, 1)] },
  { id: 'weibull', name: 'Weibulla', englishName: 'Weibull', kind: 'continuous', lesson: '3.14',
    mechanism: 'Czas do awarii, gdy ryzyko rośnie lub maleje z czasem.', telemetry: 'Czas do odejścia z sesji.',
    parameters: [P('shape', 'kształt', 0.2, 6, 0.05, 1.5), P('scale', 'skala', 0.1, 50, 0.1, 10)] },
  { id: 'beta', name: 'beta', englishName: 'beta', kind: 'continuous', lesson: '3.15',
    mechanism: 'Niepewność co do odsetka; aktualizacja po każdej obserwacji.', telemetry: 'Przekonanie o odsetku sesji z awarią.',
    parameters: [P('a', 'a (sukcesy + 1)', 0.1, 100, 0.1, 2), P('b', 'b (porażki + 1)', 0.1, 100, 0.1, 8)] },
  { id: 'studentT', name: 't Studenta', englishName: "Student's t", kind: 'continuous', lesson: '3.16',
    mechanism: 'Normalna podzielona przez pierwiastek ze średniego kwadratu niezależnych normalnych.', telemetry: 'Miara w teście t dla średniego czasu klatki.',
    parameters: [P('df', 'stopnie swobody', 0.5, 100, 0.5, 5)] },
  { id: 'chiSquared', name: 'chi-kwadrat', englishName: 'chi-squared', kind: 'continuous', lesson: '3.16',
    mechanism: 'Suma kwadratów niezależnych normalnych standardowych.', telemetry: 'Miara w teście chi-kwadrat zgodności rozkładu stref.',
    parameters: [P('df', 'stopnie swobody', 0.5, 100, 0.5, 4)] },
  { id: 'fisherF', name: 'F Fishera–Snedecora', englishName: 'F', kind: 'continuous', lesson: '3.16',
    mechanism: 'Iloraz dwóch średnich kwadratów (chi-kwadrat / stopnie swobody).', telemetry: 'Miara w analizie wariancji czasów klatki między strefami.',
    parameters: [P('d1', 'stopnie swobody licznika', 0.5, 100, 0.5, 5), P('d2', 'stopnie swobody mianownika', 0.5, 200, 0.5, 20)] },
  { id: 'mixture', name: 'mieszanka', englishName: 'mixture', kind: 'mixture', lesson: '3.17',
    mechanism: 'Najpierw losujemy grupę, potem wartość z rozkładu tej grupy.', telemetry: 'Czasy klatki dla sprzętu słabego i mocnego pod jednym histogramem.',
    parameters: [] },
  { id: 'multivariateNormal', name: 'normalny wielowymiarowy', englishName: 'multivariate normal', kind: 'multivariate', lesson: '3.18',
    mechanism: 'Kilka współrzędnych normalnych, powiązanych korelacjami.', telemetry: 'Chmura pozycji w strefie i jej elipsoida.',
    parameters: [] },
];

/**
 * Fabryka po nazwie — dla piaskownicy rozkładów: makeDistribution('normal', { mean: 16.7, sd: 2.4 }).
 * Brakujące parametry biorą wartość domyślną z DISTRIBUTION_CATALOG. Mieszanka, wielomianowy i wielowymiarowy
 * mają złożone parametry — dla nich użyj fabryk wprost.
 */
export function makeDistribution(id: DistributionId, params: Record<string, number> = {}): Distribution {
  const entry = DISTRIBUTION_CATALOG.find((e) => e.id === id);
  if (!entry) throw new Error(`makeDistribution: nieznany rozkład ${id}`);
  const v = (key: string): number => {
    if (key in params) return params[key];
    const spec = entry.parameters.find((p) => p.key === key);
    if (!spec) throw new Error(`makeDistribution: rozkład ${id} nie ma parametru ${key}`);
    return spec.value;
  };
  switch (id) {
    case 'bernoulli': return bernoulliDist(v('p'));
    case 'binomial': return binomialDist(v('n'), v('p'));
    case 'geometric': return geometricDist(v('p'));
    case 'negativeBinomial': return negativeBinomialDist(v('r'), v('p'));
    case 'hypergeometric': return hypergeometricDist(v('total'), v('marked'), v('draws'));
    case 'poisson': return poissonDist(v('mean'));
    case 'discreteUniform': return discreteUniformDist(v('min'), v('max'));
    case 'uniform': return uniformDist(v('min'), v('max'));
    case 'normal': return normalDist(v('mean'), v('sd'));
    case 'exponential': return exponentialDist(v('rate'));
    case 'gamma': return gammaDist(v('shape'), v('scale'));
    case 'erlang': return erlangDist(v('k'), v('rate'));
    case 'logNormal': return logNormalDist(v('mu'), v('sigma'));
    case 'pareto': return paretoDist(v('shape'), v('scale'));
    case 'weibull': return weibullDist(v('shape'), v('scale'));
    case 'beta': return betaDist(v('a'), v('b'));
    case 'studentT': return studentTDist(v('df'));
    case 'chiSquared': return chiSquaredDist(v('df'));
    case 'fisherF': return fisherFDist(v('d1'), v('d2'));
    default:
      throw new Error(`makeDistribution: rozkład ${id} ma złożone parametry — użyj jego fabryki wprost`);
  }
}

// ═════════════════════════════ mapa pokrewieństw (lekcja 3.19) ═════════════════════════════

export interface DistributionNode {
  id: DistributionId;
  name: string;
  englishName: string;
  kind: CatalogEntry['kind'];
  lesson: string;
}

/** Węzły grafu = wszystkie rozkłady z katalogu. */
export const DISTRIBUTION_NODES: readonly DistributionNode[] = DISTRIBUTION_CATALOG.map(({ id, name, englishName, kind, lesson }) => ({
  id, name, englishName, kind, lesson,
}));

export type RelationKind =
  /** „to" jest szczególnym przypadkiem „from" przy konkretnej wartości parametru */
  | 'special-case'
  /** „from" zbliża się do „to", gdy parametr dąży do granicy */
  | 'limit'
  /** suma niezależnych wartości z „from" ma rozkład „to" */
  | 'sum'
  /** przekształcenie wartości (logarytm, potęga, iloraz, odwrócenie dystrybuanty) */
  | 'transformation'
  /** parametr „to" sam jest losowy z rozkładu „from" */
  | 'mixing'
  /** „from" opisuje niepewność parametru, „to" — dane; po obserwacji „from" zostaje „from" (aktualizacja bayesowska) */
  | 'conjugate'
  /** ten sam proces losowy, inne pytanie o niego */
  | 'process';

export interface DistributionRelation {
  from: DistributionId;
  to: DistributionId;
  kind: RelationKind;
  /** Opis słowny związku. */
  description: string;
  /** Który suwak (parametr rozkładu „from") przesunąć i dokąd, żeby zobaczyć przejście. */
  slider?: { parameter: string; toward: string };
  /**
   * Konkretny przykład do porównania dystrybuant: cdf_from(x) ≈ cdf_to(offset + scale × x)
   * na kwantylach „from"; maxCdfDifference — największa oczekiwana różnica (sprawdzana w testach).
   */
  compare?: {
    fromParams: Record<string, number>;
    toParams: Record<string, number>;
    offset?: number;
    scale?: number;
    maxCdfDifference: number;
  };
}

export const DISTRIBUTION_RELATIONS: readonly DistributionRelation[] = [
  { from: 'bernoulli', to: 'binomial', kind: 'sum',
    description: 'Suma n niezależnych prób zero-jedynkowych o tej samej szansie p ma rozkład dwumianowy (n, p).' },
  { from: 'binomial', to: 'bernoulli', kind: 'special-case',
    description: 'Dwumianowy z jedną próbą (n = 1) to zero-jedynkowy.', slider: { parameter: 'n', toward: '1' },
    compare: { fromParams: { n: 1, p: 0.3 }, toParams: { p: 0.3 }, maxCdfDifference: 1e-12 } },
  { from: 'bernoulli', to: 'geometric', kind: 'process',
    description: 'Powtarzamy próby zero-jedynkowe aż do pierwszego sukcesu; numer tej próby ma rozkład geometryczny.' },
  { from: 'negativeBinomial', to: 'geometric', kind: 'special-case',
    description: 'Ujemny dwumianowy z r = 1 to geometryczny przesunięty o jeden: porażki przed 1. sukcesem = numer próby z sukcesem − 1.',
    slider: { parameter: 'r', toward: '1' },
    compare: { fromParams: { r: 1, p: 0.2 }, toParams: { p: 0.2 }, offset: 1, maxCdfDifference: 1e-12 } },
  { from: 'geometric', to: 'negativeBinomial', kind: 'sum',
    description: 'Suma r niezależnych czasów oczekiwania (geometrycznych) to czas do r-tego sukcesu (ujemny dwumianowy + r).' },
  { from: 'binomial', to: 'poisson', kind: 'limit',
    description: 'Wiele prób, każda z maleńką szansą: n → ∞, p → 0 przy stałej średniej n·p = λ. Rzadkie zdarzenia liczy się Poissonem.',
    slider: { parameter: 'n', toward: '∞ (przy stałym n·p)' },
    compare: { fromParams: { n: 2000, p: 0.001 }, toParams: { mean: 2 }, maxCdfDifference: 1e-3 } },
  { from: 'binomial', to: 'normal', kind: 'limit',
    description: 'Przy dużym n (n·p·(1 − p) co najmniej ok. 10) słupki układają się w dzwon o średniej n·p i odchyleniu pierwiastek z n·p·(1 − p); pół słupka przesunięcia to „poprawka na ciągłość".',
    slider: { parameter: 'n', toward: '∞' },
    compare: { fromParams: { n: 400, p: 0.5 }, toParams: { mean: 200, sd: 10 }, offset: 0.5, maxCdfDifference: 2e-3 } },
  { from: 'hypergeometric', to: 'binomial', kind: 'limit',
    description: 'Losowanie bez zwracania z ogromnej puli prawie nie zmienia składu puli — działa jak losowanie ze zwracaniem: total → ∞ przy stałym odsetku oznaczonych.',
    slider: { parameter: 'total', toward: '∞ (przy stałym marked/total)' },
    compare: { fromParams: { total: 100000, marked: 30000, draws: 20 }, toParams: { n: 20, p: 0.3 }, maxCdfDifference: 1e-3 } },
  { from: 'poisson', to: 'normal', kind: 'limit',
    description: 'Przy dużej średniej λ słupki Poissona układają się w dzwon o średniej λ i odchyleniu pierwiastek z λ.',
    slider: { parameter: 'mean', toward: '∞' },
    compare: { fromParams: { mean: 400 }, toParams: { mean: 400, sd: 20 }, offset: 0.5, maxCdfDifference: 4e-3 } },
  { from: 'negativeBinomial', to: 'poisson', kind: 'limit',
    description: 'Gdy r → ∞ przy stałej średniej, rozrzut tempa między jednostkami znika i zostaje zwykły Poisson.',
    slider: { parameter: 'r', toward: '∞ (przy stałej średniej)' },
    compare: { fromParams: { r: 2000, p: 2000 / 2002 }, toParams: { mean: 2 }, maxCdfDifference: 1e-3 } },
  { from: 'gamma', to: 'negativeBinomial', kind: 'mixing',
    description: 'Poisson, którego tempo jest losowe z rozkładu gamma (każdy użytkownik ma własną skłonność do błędów), daje ujemny dwumianowy.' },
  { from: 'multinomial', to: 'binomial', kind: 'special-case',
    description: 'Wielomianowy z dwiema kategoriami (albo „ta kategoria kontra reszta") to dwumianowy.' },
  { from: 'discreteUniform', to: 'uniform', kind: 'limit',
    description: 'Coraz więcej równo rozstawionych wartości na tym samym odcinku daje jednostajny ciągły.',
    slider: { parameter: 'max', toward: '∞ (po przeskalowaniu do odcinka)' } },
  { from: 'uniform', to: 'exponential', kind: 'transformation',
    description: 'Odwracanie dystrybuanty: −ln(U) / tempo dla U jednostajnego na (0, 1) ma rozkład wykładniczy. Tak samo kwantyl(U) daje dowolny rozkład.' },
  { from: 'uniform', to: 'normal', kind: 'transformation',
    description: 'Box–Muller: dwie liczby jednostajne zamienione na promień i kąt dają dwie niezależne liczby normalne.' },
  { from: 'beta', to: 'uniform', kind: 'special-case',
    description: 'Beta(1, 1) to jednostajny na odcinku 0…1 — „nic jeszcze nie wiemy o odsetku".',
    slider: { parameter: 'a, b', toward: '1, 1' },
    compare: { fromParams: { a: 1, b: 1 }, toParams: { min: 0, max: 1 }, maxCdfDifference: 1e-12 } },
  { from: 'poisson', to: 'exponential', kind: 'process',
    description: 'W procesie Poissona liczba zdarzeń w oknie ma rozkład Poissona, a czas między zdarzeniami — wykładniczy (tempo = średnia na jednostkę czasu).' },
  { from: 'exponential', to: 'erlang', kind: 'sum',
    description: 'Suma k niezależnych czasów wykładniczych o tym samym tempie to czas do k-tego zdarzenia — rozkład Erlanga.' },
  { from: 'gamma', to: 'exponential', kind: 'special-case',
    description: 'Gamma o kształcie 1 to wykładniczy (tempo = 1 / skala).', slider: { parameter: 'shape', toward: '1' },
    compare: { fromParams: { shape: 1, scale: 2 }, toParams: { rate: 0.5 }, maxCdfDifference: 1e-12 } },
  { from: 'gamma', to: 'erlang', kind: 'special-case',
    description: 'Gamma o całkowitym kształcie k to Erlang(k, tempo = 1 / skala).', slider: { parameter: 'shape', toward: 'liczba całkowita' },
    compare: { fromParams: { shape: 3, scale: 0.5 }, toParams: { k: 3, rate: 2 }, maxCdfDifference: 1e-12 } },
  { from: 'gamma', to: 'chiSquared', kind: 'special-case',
    description: 'Chi-kwadrat o df stopniach swobody to gamma o kształcie df/2 i skali 2.', slider: { parameter: 'scale', toward: '2' },
    compare: { fromParams: { shape: 2.5, scale: 2 }, toParams: { df: 5 }, maxCdfDifference: 1e-12 } },
  { from: 'gamma', to: 'normal', kind: 'limit',
    description: 'Przy rosnącym kształcie gamma traci skośność i zbliża się do dzwonu (średnia = kształt × skala, odchylenie = pierwiastek z kształtu × skala).',
    slider: { parameter: 'shape', toward: '∞' },
    compare: { fromParams: { shape: 400, scale: 1 }, toParams: { mean: 400, sd: 20 }, maxCdfDifference: 8e-3 } },
  { from: 'normal', to: 'chiSquared', kind: 'sum',
    description: 'Suma kwadratów df niezależnych normalnych standardowych ma rozkład chi-kwadrat o df stopniach swobody.' },
  { from: 'chiSquared', to: 'normal', kind: 'limit',
    description: 'Przy wielu stopniach swobody chi-kwadrat zbliża się do dzwonu o średniej df i odchyleniu pierwiastek z 2·df.',
    slider: { parameter: 'df', toward: '∞' },
    compare: { fromParams: { df: 2000 }, toParams: { mean: 2000, sd: Math.sqrt(4000) }, maxCdfDifference: 6e-3 } },
  { from: 'normal', to: 'logNormal', kind: 'transformation',
    description: 'e do potęgi wartości normalnej ma rozkład logarytmiczno-normalny; logarytm wartości logarytmiczno-normalnej wraca do dzwonu.' },
  { from: 'normal', to: 'studentT', kind: 'transformation',
    description: 'Normalna standardowa podzielona przez pierwiastek z (chi-kwadrat(df) / df), niezależną od niej, ma rozkład t.' },
  { from: 'studentT', to: 'normal', kind: 'limit',
    description: 'Przy rosnącej liczbie stopni swobody ogony t chudną i rozkład przechodzi w normalny standardowy.',
    slider: { parameter: 'df', toward: '∞' },
    compare: { fromParams: { df: 1000 }, toParams: { mean: 0, sd: 1 }, maxCdfDifference: 5e-4 } },
  { from: 'chiSquared', to: 'fisherF', kind: 'transformation',
    description: 'Iloraz dwóch niezależnych chi-kwadrat, każdy podzielony przez swoje stopnie swobody, ma rozkład F(d1, d2).' },
  { from: 'studentT', to: 'fisherF', kind: 'transformation',
    description: 'Kwadrat wartości t o df stopniach swobody ma rozkład F(1, df) — test t dla dwóch grup to analiza wariancji dla dwóch grup.' },
  { from: 'fisherF', to: 'chiSquared', kind: 'limit',
    description: 'Gdy d2 → ∞, mianownik przestaje się wahać i d1 × F ma rozkład chi-kwadrat(d1).',
    slider: { parameter: 'd2', toward: '∞' },
    compare: { fromParams: { d1: 5, d2: 100000 }, toParams: { df: 5 }, scale: 5, maxCdfDifference: 1e-3 } },
  { from: 'gamma', to: 'beta', kind: 'transformation',
    description: 'Dla niezależnych X ~ gamma(a) i Y ~ gamma(b) (ta sama skala) udział X / (X + Y) ma rozkład beta(a, b).' },
  { from: 'beta', to: 'normal', kind: 'limit',
    description: 'Po wielu obserwacjach (a, b → ∞) niepewność co do odsetka ma kształt dzwonu.',
    slider: { parameter: 'a, b', toward: '∞' },
    compare: { fromParams: { a: 400, b: 600 }, toParams: { mean: 0.4, sd: Math.sqrt((400 * 600) / (1000 * 1000 * 1001)) }, maxCdfDifference: 1e-2 } },
  { from: 'beta', to: 'binomial', kind: 'conjugate',
    description: 'Przekonanie beta(a, b) o szansie p plus s sukcesów i f porażek z danych dwumianowych daje przekonanie beta(a + s, b + f).' },
  { from: 'gamma', to: 'poisson', kind: 'conjugate',
    description: 'Przekonanie gamma o tempie zdarzeń plus zliczenia Poissona daje znów przekonanie gamma (kształt + suma zliczeń).' },
  { from: 'weibull', to: 'exponential', kind: 'special-case',
    description: 'Weibull o kształcie 1 to wykładniczy: ryzyko odejścia nie zależy od tego, jak długo już trwa sesja.',
    slider: { parameter: 'shape', toward: '1' },
    compare: { fromParams: { shape: 1, scale: 2 }, toParams: { rate: 0.5 }, maxCdfDifference: 1e-12 } },
  { from: 'pareto', to: 'exponential', kind: 'transformation',
    description: 'Logarytm z (wartość Pareto / skala) ma rozkład wykładniczy o tempie równym kształtowi.' },
  { from: 'geometric', to: 'exponential', kind: 'limit',
    description: 'Gdy szansa sukcesu w pojedynczej próbie maleje (p → 0), a próby są coraz gęstsze, czas oczekiwania p × X staje się wykładniczy.',
    slider: { parameter: 'p', toward: '0' },
    compare: { fromParams: { p: 0.001 }, toParams: { rate: 1 }, scale: 0.001, maxCdfDifference: 2e-3 } },
  { from: 'normal', to: 'multivariateNormal', kind: 'special-case',
    description: 'Normalny wielowymiarowy to kilka współrzędnych normalnych naraz; każda osobno (rozkład brzegowy) jest zwykłym normalnym.' },
  { from: 'normal', to: 'mixture', kind: 'mixing',
    description: 'Mieszanka dzwonów: grupa losowana z wagami, potem wartość z dzwonu tej grupy — dwa garby pod jednym histogramem.' },
];
