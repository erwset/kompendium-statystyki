/**
 * Estymacja (część 6 planu): od próby do wniosku o całości.
 * Błędy standardowe, przedziały ufności (średnia, odsetek, różnice, tempo, percentyle), bootstrap
 * (zwykły, grupowy, blokowy, ilorazu), przedziały predykcji i tolerancji, metoda delta, największa wiarygodność,
 * metoda momentów, aktualizacja bayesowska beta–dwumianowa, własności estymatora z symulacji.
 *
 * Każda funkcja ma w komentarzu „wzór słowny". Poziom ufności podajemy jako ułamek (0,95, nie 95).
 * Cała losowość przez przekazany obiekt Rng (src/stats/rng.ts): ten sam stan generatora → ten sam wynik.
 * Wartości wzorcowe: tests/fixtures/generate_estimate.py → estimate.json; testy: tests/stats/estimate.test.ts.
 */

/*
 * SPIS FUNKCJI
 *
 * Błąd standardowy (lekcja 6.2):
 *   standardErrorMean          — odchylenie / pierwiastek z liczebności
 *   standardErrorProportion    — pierwiastek z (odsetek × (1 − odsetek) / liczebność)
 *   standardErrorDiffMeans     — błąd różnicy dwóch średnich (rozrzuty mogą być różne)
 *   standardErrorDiffProportions — błąd różnicy dwóch odsetków
 *
 * Przedziały ufności (lekcje 6.5–6.7):
 *   meanCI                     — średnia, z rozkładem t
 *   proportionCI               — odsetek: 'wald' (naiwny), 'wilson', 'clopper-pearson' (dokładny)
 *   diffMeansCI                — różnica średnich (Welch)
 *   diffProportionsCI          — różnica odsetków: 'wald' albo 'newcombe'
 *   rateCI                     — tempo zdarzeń (Poisson, dokładny)
 *   quantileCI                 — dowolny percentyl z pozycji w szeregu (rozkład dwumianowy)
 *   medianCI                   — mediana (to samo dla p = 0,5)
 *
 * Bootstrap (lekcje 6.8, 6.9, 6.13):
 *   resample                   — losowanie ze zwracaniem tylu wartości, ile jest danych
 *   bootstrap                  — rozkład dowolnej miary + przedział percentylowy albo podstawowy
 *   bootstrapInterval          — przedział z gotowego rozkładu bootstrapowego
 *   clusterBootstrap           — bootstrap grupowy: losuje całe grupy (sesje, użytkowników)
 *   blockBootstrap             — bootstrap blokowy: losuje kawałki szeregu czasowego
 *   ratioBootstrap             — bootstrap ilorazu suma licznika / suma mianownika po jednostkach
 *   ratioDeltaMethod           — przedział ilorazu dwóch średnich metodą delta
 *
 * Predykcja i tolerancja (lekcja 6.14):
 *   predictionInterval         — gdzie wypadnie NASTĘPNA obserwacja (dane normalne)
 *   toleranceInterval          — gdzie leży zadany odsetek CAŁOŚCI (dwustronnie, przybliżenie Howe'a)
 *   upperToleranceBound        — górna granica dla zadanego odsetka całości (dokładnie, niecentralny t)
 *
 * Największa wiarygodność (lekcja 6.10):
 *   logLikelihoodBernoulli, mleBernoulli
 *   logLikelihoodPoisson, mlePoisson
 *   logLikelihoodExponential, mleExponential
 *   logLikelihoodNormal, mleNormal
 *   logLikelihoodLogNormal, mleLogNormal
 *   logLikelihoodCurve         — wartości log-wiarygodności dla siatki jednego parametru („wzgórze" 1D)
 *   logLikelihoodSurfaceNormal — siatka (średnia × odchylenie) dla rozkładu normalnego („wzgórze" 2D)
 *
 * Metoda momentów (lekcja 6.11):
 *   momentsGamma, momentsBeta
 *
 * Bayes (lekcja 6.12):
 *   betaBelief                 — średnia, moda, odchylenie przekonania beta
 *   betaUpdate                 — przekonanie wstępne + sukcesy i porażki → zaktualizowane
 *   betaSequentialUpdate       — to samo obserwacja po obserwacji („klocek po klocku")
 *   betaCredibleInterval       — przedział wiarygodności (równe ogony)
 *
 * Własności estymatora (lekcje 6.1, 6.4):
 *   estimatorProperties        — obciążenie, wariancja, błąd średniokwadratowy z symulacji
 *
 * Funkcje rozkładów (kwantyl normalny, t, chi-kwadrat) — z dist.ts; ln Γ, ln k!, odwrotność niepełnej
 * funkcji beta (kwantyl beta) — z special.ts.
 */
import type { Rng } from './rng';
import { mean, percentileSorted, sortedCopy, variance, type Category, type Numbers } from './describe';
import { binomialAtLeast, binomialAtMost, normalCdf } from './prob';
import { chi2Quantile, normalQuantile, tQuantile } from './dist';
import { betaIncompleteInverse, logFactorial, logGamma } from './special';

// ───────────────────────────── typy i sprawdzanie argumentów ─────────────────────────────

/** Przedział: oszacowanie z dolną i górną granicą. */
export interface Interval {
  /** Oszacowanie punktowe (np. średnia z próby). */
  estimate: number;
  lower: number;
  upper: number;
  /** Poziom ufności, np. 0,95. */
  level: number;
}

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom musi być z zakresu (0, 1), dostałem ${level}`);
}

function checkCounts(successes: number, n: number, where: string): void {
  if (!Number.isInteger(n) || n < 1) throw new Error(`${where}: liczebność musi być dodatnią liczbą całkowitą, dostałem ${n}`);
  if (!Number.isInteger(successes) || successes < 0 || successes > n) {
    throw new Error(`${where}: liczba sukcesów musi być całkowita z zakresu 0…${n}, dostałem ${successes}`);
  }
}

// ───────────────────────────── błąd standardowy ─────────────────────────────

/**
 * Błąd standardowy średniej (standard error of the mean): typowa odległość średniej z próby od prawdziwej średniej.
 * Wzór słowny: błąd standardowy = odchylenie standardowe (z n − 1) / pierwiastek z liczebności.
 * Cztery razy więcej danych → błąd dwa razy mniejszy. Zgodne ze scipy.stats.sem(xs). n < 2 → NaN.
 */
export function standardErrorMean(xs: Numbers): number {
  return Math.sqrt(variance(xs, 1) / xs.length);
}

/**
 * Błąd standardowy odsetka.
 * Wzór słowny: odsetek = sukcesy / liczebność;  błąd = pierwiastek z (odsetek × (1 − odsetek) / liczebność).
 * Przy 0 albo n sukcesach wychodzi 0 — dlatego naiwny przedział Walda zawodzi przy rzadkich zdarzeniach.
 */
export function standardErrorProportion(successes: number, n: number): number {
  checkCounts(successes, n, 'standardErrorProportion');
  const p = successes / n;
  return Math.sqrt((p * (1 - p)) / n);
}

/**
 * Błąd standardowy różnicy dwóch średnich (grupy niezależne, rozrzuty mogą być różne — jak w teście Welcha).
 * Wzór słowny: błąd różnicy = pierwiastek z (wariancja A / liczebność A + wariancja B / liczebność B).
 * Niepewności dodają się „w kwadratach" (jak boki trójkąta prostokątnego), nie wprost.
 */
export function standardErrorDiffMeans(a: Numbers, b: Numbers): number {
  return Math.sqrt(variance(a, 1) / a.length + variance(b, 1) / b.length);
}

/**
 * Błąd standardowy różnicy dwóch odsetków (bez łączenia grup).
 * Wzór słowny: błąd = pierwiastek z (pA × (1 − pA) / nA + pB × (1 − pB) / nB).
 */
export function standardErrorDiffProportions(successesA: number, nA: number, successesB: number, nB: number): number {
  const seA = standardErrorProportion(successesA, nA);
  const seB = standardErrorProportion(successesB, nB);
  return Math.sqrt(seA * seA + seB * seB);
}

// ───────────────────────────── przedziały ufności ─────────────────────────────

export interface MeanInterval extends Interval {
  standardError: number;
  /** Liczba stopni swobody rozkładu t. */
  df: number;
  /** Mnożnik z rozkładu t: ile błędów standardowych w każdą stronę. */
  critical: number;
}

/**
 * Przedział ufności średniej z rozkładem t.
 * Wzór słowny:
 *   1. błąd standardowy = odchylenie / pierwiastek z n,
 *   2. mnożnik = kwantyl rozkładu t z (n − 1) stopniami swobody na poziomie (1 + poziom) / 2  (dla 95% i n = 20: 2,093),
 *   3. przedział = średnia ± mnożnik × błąd standardowy.
 * Rozkład t zamiast dzwonu, bo odchylenie też jest szacowane z próby (przy małym n mnożnik jest większy niż 1,96).
 * Zgodne ze scipy.stats.t.interval(poziom, n − 1, loc=średnia, scale=sem). n < 2 → granice NaN.
 */
export function meanCI(xs: Numbers, level = 0.95): MeanInterval {
  checkLevel(level, 'meanCI');
  const n = xs.length;
  const estimate = mean(xs);
  const standardError = standardErrorMean(xs);
  const df = n - 1;
  const critical = df >= 1 ? tQuantile((1 + level) / 2, df) : NaN;
  return { estimate, lower: estimate - critical * standardError, upper: estimate + critical * standardError, level, standardError, df, critical };
}

export type ProportionMethod = 'wald' | 'wilson' | 'clopper-pearson';

/**
 * Przedział ufności odsetka (sukcesy na n prób). Trzy metody (lekcja 6.6):
 *
 * 'wald' — naiwny: odsetek ± z × pierwiastek(odsetek × (1 − odsetek) / n), z = 1,96 dla 95%.
 *   Zawodzi przy rzadkich zdarzeniach: 0 sukcesów daje przedział [0, 0]; potrafi wyjść poza 0…1
 *   (NIE przycinamy granic — lekcja ma pokazać tę wadę).
 * 'wilson' (domyślna) — szukamy WSZYSTKICH prawdziwych odsetków p, dla których zaobserwowany wynik nie jest
 *   „zbyt daleko" (o więcej niż z błędów liczonych dla tego p). Wzór słowny:
 *     środek = (sukcesy + z²/2) / (n + z²),
 *     połowa szerokości = z / (n + z²) × pierwiastek(sukcesy × porażki / n + z²/4).
 *   Zgodne ze scipy.stats.binomtest(k, n).proportion_ci(poziom, method='wilson').
 * 'clopper-pearson' — „dokładny": dolna granica to takie p, przy którym szansa na co najmniej tyle sukcesów
 *   wynosi (1 − poziom)/2; górna — przy którym szansa na co najwyżej tyle wynosi (1 − poziom)/2.
 *   Liczone kwantylami rozkładu beta. Zawsze co najmniej deklarowane pokrycie (zwykle więcej — przedział szeroki).
 *   Zgodne ze scipy.stats.binomtest(k, n).proportion_ci(poziom, method='exact').
 */
export function proportionCI(successes: number, n: number, level = 0.95, method: ProportionMethod = 'wilson'): Interval & { method: ProportionMethod } {
  checkCounts(successes, n, 'proportionCI');
  checkLevel(level, 'proportionCI');
  const estimate = successes / n;
  const alpha = 1 - level;
  if (method === 'wald') {
    const z = normalQuantile(1 - alpha / 2);
    const se = Math.sqrt((estimate * (1 - estimate)) / n);
    return { estimate, lower: estimate - z * se, upper: estimate + z * se, level, method };
  }
  if (method === 'wilson') {
    const z = normalQuantile(1 - alpha / 2);
    const z2 = z * z;
    const failures = n - successes;
    const center = (successes + z2 / 2) / (n + z2);
    const halfWidth = (z / (n + z2)) * Math.sqrt((successes * failures) / n + z2 / 4);
    return { estimate, lower: center - halfWidth, upper: center + halfWidth, level, method };
  }
  if (method === 'clopper-pearson') {
    const lower = successes === 0 ? 0 : betaQuantile(alpha / 2, successes, n - successes + 1);
    const upper = successes === n ? 1 : betaQuantile(1 - alpha / 2, successes + 1, n - successes);
    return { estimate, lower, upper, level, method };
  }
  throw new Error(`proportionCI: nieznana metoda ${String(method)}`);
}

/**
 * Przedział ufności różnicy dwóch średnich: średnia B − średnia A (jak „po − przed" w permutation.ts), wersja Welcha.
 * Wzór słowny:
 *   1. różnica = średnia B − średnia A,
 *   2. błąd różnicy = pierwiastek z (wariancja A / nA + wariancja B / nB),
 *   3. stopnie swobody (Welcha–Satterthwaite'a) = błąd⁴ / ((wariancja A / nA)² / (nA − 1) + (wariancja B / nB)² / (nB − 1)),
 *   4. przedział = różnica ± kwantyl t × błąd różnicy.
 * Nie zakłada równych rozrzutów — dlatego jest domyślnym wyborem.
 * Zgodne ze scipy.stats.ttest_ind(B, A, equal_var=False).confidence_interval(poziom).
 */
export function diffMeansCI(a: Numbers, b: Numbers, level = 0.95): MeanInterval {
  checkLevel(level, 'diffMeansCI');
  const partA = variance(a, 1) / a.length;
  const partB = variance(b, 1) / b.length;
  const standardError = Math.sqrt(partA + partB);
  const df = (partA + partB) ** 2 / (partA ** 2 / (a.length - 1) + partB ** 2 / (b.length - 1));
  const critical = df > 0 ? tQuantile((1 + level) / 2, df) : NaN;
  const estimate = mean(b) - mean(a);
  return { estimate, lower: estimate - critical * standardError, upper: estimate + critical * standardError, level, standardError, df, critical };
}

export type DiffProportionsMethod = 'wald' | 'newcombe';

/**
 * Przedział ufności różnicy odsetków: pB − pA.
 * 'wald' (domyślna): różnica ± z × pierwiastek(pA(1 − pA)/nA + pB(1 − pB)/nB). Prosta, ale zawodzi przy rzadkich zdarzeniach.
 * 'newcombe': składa przedział z dwóch przedziałów Wilsona (lA…uA i lB…uB):
 *   dolna = różnica − pierwiastek((pB − lB)² + (uA − pA)²),  górna = różnica + pierwiastek((uB − pB)² + (pA − lA)²).
 *   Lepiej trzyma pokrycie przy małych liczbach (Newcombe 1998, metoda 10). scipy jej nie ma — wzorzec ze wzoru.
 */
export function diffProportionsCI(
  successesA: number, nA: number, successesB: number, nB: number, level = 0.95, method: DiffProportionsMethod = 'wald',
): Interval & { method: DiffProportionsMethod } {
  checkLevel(level, 'diffProportionsCI');
  checkCounts(successesA, nA, 'diffProportionsCI (A)');
  checkCounts(successesB, nB, 'diffProportionsCI (B)');
  const pA = successesA / nA;
  const pB = successesB / nB;
  const estimate = pB - pA;
  if (method === 'wald') {
    const z = normalQuantile((1 + level) / 2);
    const se = standardErrorDiffProportions(successesA, nA, successesB, nB);
    return { estimate, lower: estimate - z * se, upper: estimate + z * se, level, method };
  }
  if (method === 'newcombe') {
    const wA = proportionCI(successesA, nA, level, 'wilson');
    const wB = proportionCI(successesB, nB, level, 'wilson');
    const lower = estimate - Math.sqrt((pB - wB.lower) ** 2 + (wA.upper - pA) ** 2);
    const upper = estimate + Math.sqrt((wB.upper - pB) ** 2 + (pA - wA.lower) ** 2);
    return { estimate, lower, upper, level, method };
  }
  throw new Error(`diffProportionsCI: nieznana metoda ${String(method)}`);
}

/**
 * Przedział ufności tempa zdarzeń (Poisson, metoda dokładna Garwooda): zdarzenia na jednostkę ekspozycji.
 * Wzór słowny:
 *   tempo = liczba zdarzeń / ekspozycja (np. błędy / godziny gry),
 *   dolna granica = kwantyl chi-kwadrat(α/2, 2 × zdarzenia) / 2 / ekspozycja   (0, gdy zdarzeń jest 0),
 *   górna granica = kwantyl chi-kwadrat(1 − α/2, 2 × zdarzenia + 2) / 2 / ekspozycja,   α = 1 − poziom.
 * Chi-kwadrat pojawia się, bo czas do k-tego zdarzenia ma rozkład gamma, a ten jest przeskalowanym chi-kwadrat.
 * Przy 0 zdarzeń górna granica ≈ 3,69 / ekspozycja (95%) — kuzyn „reguły trzech".
 * scipy nie ma tej funkcji; wzorzec ze wzoru na scipy.stats.chi2.ppf.
 */
export function rateCI(events: number, exposure = 1, level = 0.95): Interval {
  checkLevel(level, 'rateCI');
  if (!Number.isInteger(events) || events < 0) throw new Error(`rateCI: liczba zdarzeń musi być całkowita i nieujemna, dostałem ${events}`);
  if (!(exposure > 0)) throw new Error(`rateCI: ekspozycja musi być dodatnia, dostałem ${exposure}`);
  const alpha = 1 - level;
  const lower = events === 0 ? 0 : chi2Quantile(alpha / 2, 2 * events) / 2 / exposure;
  const upper = chi2Quantile(1 - alpha / 2, 2 * events + 2) / 2 / exposure;
  return { estimate: events / exposure, lower, upper, level };
}

export interface QuantileInterval extends Interval {
  /** Który kwantyl (0…1). */
  p: number;
  /** Miejsce (od 1) w posortowanym szeregu dolnej granicy; NaN, gdy granica nie istnieje. */
  lowerRank: number;
  /** Miejsce (od 1) górnej granicy; NaN, gdy nie istnieje. */
  upperRank: number;
  /** Rzeczywiste pokrycie tej pary miejsc (zwykle trochę więcej niż poziom — miejsca są całkowite). */
  coverage: number;
}

/**
 * Najmniejsze k (0…n), dla którego warunek jest prawdziwy; warunek musi być „fałsz…fałsz, prawda…prawda". n + 1, gdy nigdy.
 * Szukanie połówkowe: za każdym razem połowa możliwości odpada.
 */
function firstTrue(n: number, condition: (k: number) => boolean): number {
  let lo = 0;
  let hi = n + 1;
  while (lo < hi) {
    const middle = (lo + hi) >> 1;
    if (condition(middle)) hi = middle;
    else lo = middle + 1;
  }
  return lo;
}

/**
 * Przedział ufności dowolnego kwantyla (percentyla) z pozycji w szeregu — bez żadnych założeń o kształcie rozkładu.
 * Pomysł: ile wartości próby leży poniżej PRAWDZIWEGO kwantyla p? Każda z n wartości „trafia" tam z szansą p,
 * więc ta liczba ma rozkład dwumianowy (n, p). Granice przedziału to wartości stojące w szeregu na takich miejscach,
 * że prawdziwy kwantyl leży między nimi z szansą co najmniej `level`.
 * Wzór słowny (α = 1 − poziom, B — liczba z rozkładu dwumianowego n, p):
 *   miejsce dolne (od 1) = najmniejsze k, dla którego szansa (B ≤ k) ≥ α/2;
 *   miejsce górne (od 1) = 1 + najmniejsze k, dla którego szansa (B > k) ≤ α/2;
 *   przedział = [k-ta najmniejsza wartość, …], pokrycie = szansa (dolne ≤ B < górne).
 * Gdy próba jest za mała, granica nie istnieje (NaN): np. dla p99 z 50 pomiarów nie ma górnej granicy (lekcja 1.2).
 * Zgodne ze scipy.stats.quantile_test(xs, p=p).confidence_interval(poziom).
 * `estimate` to zwykły percentyl z interpolacją (jak `percentile`).
 */
export function quantileCI(xs: Numbers, p: number, level = 0.95): QuantileInterval {
  checkLevel(level, 'quantileCI');
  if (!(p > 0 && p < 1)) throw new Error(`quantileCI: p musi być z zakresu (0, 1), dostałem ${p}`);
  const sorted = sortedCopy(xs);
  const n = sorted.length;
  if (n === 0) return { estimate: NaN, lower: NaN, upper: NaN, level, p, lowerRank: NaN, upperRank: NaN, coverage: NaN };
  const tail = (1 - level) / 2;
  const lowerK = firstTrue(n, (k) => binomialAtMost(k, n, p) >= tail); // miejsce od 1
  const upperIndex = firstTrue(n, (k) => binomialAtLeast(k + 1, n, p) <= tail); // miejsce od 0
  const lowerRank = lowerK >= 1 ? lowerK : NaN;
  const upperRank = upperIndex < n ? upperIndex + 1 : NaN;
  const coverage = Number.isNaN(lowerRank) || Number.isNaN(upperRank)
    ? NaN
    : binomialAtMost(upperRank - 1, n, p) - binomialAtMost(lowerRank - 1, n, p);
  return {
    estimate: percentileSorted(sorted, p * 100),
    lower: Number.isNaN(lowerRank) ? NaN : sorted[lowerRank - 1],
    upper: Number.isNaN(upperRank) ? NaN : sorted[upperRank - 1],
    level, p, lowerRank, upperRank, coverage,
  };
}

/** Przedział ufności mediany z pozycji w szeregu: `quantileCI(xs, 0.5, level)`. */
export function medianCI(xs: Numbers, level = 0.95): QuantileInterval {
  return quantileCI(xs, 0.5, level);
}

// ───────────────────────────── bootstrap ─────────────────────────────

/**
 * Miara liczona na próbie bootstrapowej. Dostaje tablicę ROBOCZĄ: wolno ją sortować w miejscu,
 * nie wolno jej zapamiętywać (zostanie nadpisana w następnym losowaniu). Przykłady:
 *   mean  (z describe.ts),   sampleMedian,   samplePercentile(95)   (dwie ostatnie — gotowe, szybkie, w tym pliku),
 *   albo dowolna własna, np. (s) => percentileSorted(s.sort(), 99).
 */
export type SampleStatistic = (sample: Float64Array) => number;

export type BootstrapMethod = 'percentile' | 'basic';

export interface BootstrapOptions {
  rng: Rng;
  /** Liczba losowań (domyślnie 10 000). */
  resamples?: number;
  /** Poziom ufności (domyślnie 0,95). */
  level?: number;
  /** 'percentile' (domyślnie) albo 'basic'. */
  method?: BootstrapMethod;
}

export interface BootstrapResult extends Interval {
  /** Wartości miary z kolejnych losowań, w kolejności losowania. */
  distribution: Float64Array;
  /** Błąd standardowy z bootstrapu = odchylenie (n − 1) rozkładu bootstrapowego. */
  standardError: number;
  method: BootstrapMethod;
}

/**
 * Losowanie ze zwracaniem (resampling): tyle losowań, ile jest miejsc w `out` (domyślnie tyle, ile danych);
 * w każdym losowaniu każda wartość ma tę samą szansę, a wylosowana wraca do puli.
 * Część wartości pojawi się kilka razy, część wcale (średnio ok. 37% nie trafia do próby).
 * Zwraca `out` — podaj własną tablicę, żeby nie tworzyć nowej w każdym z tysięcy powtórzeń.
 */
export function resample(xs: Numbers, rng: Rng, out: Float64Array = new Float64Array(xs.length)): Float64Array {
  if (xs.length === 0) throw new Error('resample: brak danych');
  const drawIndex = indexDrawer(rng, xs.length);
  for (let i = 0; i < out.length; i++) out[i] = xs[drawIndex()];
  return out;
}

const TWO32 = 4294967296;

/**
 * Losowanie numeru 0…n − 1 DOKŁADNIE tak jak rng.int(0, n − 1) (ten sam ciąg liczb), tylko szybciej:
 * próg odrzucania liczymy raz, a nie przy każdym z milionów losowań w bootstrapie.
 * Przypomnienie (rng.ts): „liczba modulo n" faworyzowałaby małe numery, więc odrzucamy początkowy nadmiarowy kawałek.
 */
function indexDrawer(rng: Rng, n: number): () => number {
  if (n === 1) return () => 0; // rng.int przy jednym możliwym wyniku nie zużywa liczby
  const threshold = (TWO32 - n) % n;
  return () => {
    for (;;) {
      const r = rng.next();
      if (r >= threshold) return r % n;
    }
  };
}

/**
 * Przedział z gotowego rozkładu bootstrapowego.
 * 'percentile' — wprost percentyle rozkładu: [percentyl α/2, percentyl 1 − α/2] (α = 1 − poziom).
 * 'basic' (odwrócony percentylowy) — odbija percentyle względem wyniku z próby:
 *   [2 × wynik − percentyl górny, 2 × wynik − percentyl dolny]. Poprawia przesunięcie, gdy rozkład bootstrapowy
 *   jest przesunięty względem wyniku z próby.
 * Percentyle z interpolacją liniową — jak scipy.stats.bootstrap(…, method='percentile' / 'basic').
 */
export function bootstrapInterval(distribution: Numbers, estimate: number, level = 0.95, method: BootstrapMethod = 'percentile'): { lower: number; upper: number } {
  checkLevel(level, 'bootstrapInterval');
  const sorted = sortedCopy(distribution);
  const alpha = 1 - level;
  const low = percentileSorted(sorted, (alpha / 2) * 100);
  const high = percentileSorted(sorted, (1 - alpha / 2) * 100);
  if (method === 'percentile') return { lower: low, upper: high };
  if (method === 'basic') return { lower: 2 * estimate - high, upper: 2 * estimate - low };
  throw new Error(`bootstrapInterval: nieznana metoda ${String(method)}`);
}

function finishBootstrap(estimate: number, distribution: Float64Array, options: BootstrapOptions): BootstrapResult {
  const level = options.level ?? 0.95;
  const method = options.method ?? 'percentile';
  const { lower, upper } = bootstrapInterval(distribution, estimate, level, method);
  return { estimate, lower, upper, level, method, distribution, standardError: Math.sqrt(variance(distribution, 1)) };
}

/**
 * Bootstrap (lekcja 6.8) — algorytm identyczny dla każdej miary:
 *   1. wynik = miara policzona na danych,
 *   2. wylosuj ze zwracaniem próbę tej samej wielkości co dane,
 *   3. policz na niej miarę, odłóż wynik („klocek na histogramie"),
 *   4. powtórz `resamples` razy — to jest rozkład bootstrapowy,
 *   5. przedział z percentyli tego rozkładu (`bootstrapInterval`); błąd standardowy = jego odchylenie.
 * Zakłada, że wartości są NIEZALEŻNE. Próbki z jednej sesji takie nie są → `clusterBootstrap`.
 * Zawodzi dla maksimum/minimum i przy bardzo małych próbach.
 * Wynik losowy: z tym samym ziarnem — ten sam; scipy.stats.bootstrap daje inne losowania, ale zgodny rozkład.
 */
export function bootstrap(xs: Numbers, statistic: SampleStatistic, options: BootstrapOptions): BootstrapResult {
  const resamples = options.resamples ?? 10000;
  const n = xs.length;
  if (n === 0) throw new Error('bootstrap: brak danych');
  const estimate = statistic(Float64Array.from(xs as ArrayLike<number>));
  const work = new Float64Array(n);
  const distribution = new Float64Array(resamples);
  for (let r = 0; r < resamples; r++) distribution[r] = statistic(resample(xs, options.rng, work));
  return finishBootstrap(estimate, distribution, options);
}

/**
 * Miara dla bootstrapu grupowego. `sample` — wartości z wylosowanych grup, sklejone; `slotOf[i]` — numer losowania
 * (0…liczba grup − 1), z którego pochodzi sample[i]. Ta sama grupa wylosowana dwa razy to DWA różne numery,
 * więc „średnią ze średnich grup" liczy się po `slotOf`. Obie tablice są robocze (jak w SampleStatistic).
 */
export type ClusterStatistic = (sample: Float64Array, slotOf: Int32Array) => number;

/**
 * Bootstrap grupowy (cluster bootstrap): losujemy ze zwracaniem CAŁE GRUPY (sesje, użytkowników), nie pojedyncze próbki.
 * Wzór słowny:
 *   1. G = liczba grup w danych,
 *   2. wylosuj ze zwracaniem G grup; sklej wszystkie ich wartości w jedną próbę,
 *   3. policz miarę, odłóż; powtórz — dalej jak w `bootstrap`.
 * Po co: próbki z jednej sesji są do siebie podobne. Losowanie pojedynczych próbek udaje, że mamy ich tysiące
 * niezależnych, i daje za wąski przedział (lekcje 6.9, 12.1). Liczebność próby zmienia się między losowaniami.
 * `groups[i]` — grupa wartości values[i].
 */
export function clusterBootstrap(values: Numbers, groups: ArrayLike<Category>, statistic: ClusterStatistic, options: BootstrapOptions): BootstrapResult {
  if (values.length !== groups.length) throw new Error('clusterBootstrap: wartości i grupy mają różne długości');
  if (values.length === 0) throw new Error('clusterBootstrap: brak danych');
  // członkowie każdej grupy
  const indexOf = new Map<Category, number>();
  const members: number[][] = [];
  for (let i = 0; i < groups.length; i++) {
    let g = indexOf.get(groups[i]);
    if (g === undefined) {
      g = members.length;
      indexOf.set(groups[i], g);
      members.push([]);
    }
    members[g].push(i);
  }
  const groupCount = members.length;
  let largest = 0;
  for (const m of members) largest = Math.max(largest, m.length);
  // tablice robocze na najgorszy przypadek: G razy największa grupa
  const work = new Float64Array(groupCount * largest);
  const slots = new Int32Array(groupCount * largest);
  const fill = (pick: (slot: number) => number): number => {
    let length = 0;
    for (let slot = 0; slot < groupCount; slot++) {
      const m = members[pick(slot)];
      for (let k = 0; k < m.length; k++) {
        work[length] = values[m[k]];
        slots[length] = slot;
        length++;
      }
    }
    return length;
  };
  const originalLength = fill((slot) => slot);
  const estimate = statistic(work.subarray(0, originalLength), slots.subarray(0, originalLength));
  const resamples = options.resamples ?? 10000;
  const distribution = new Float64Array(resamples);
  const drawGroup = indexDrawer(options.rng, groupCount);
  for (let r = 0; r < resamples; r++) {
    const length = fill(drawGroup);
    distribution[r] = statistic(work.subarray(0, length), slots.subarray(0, length));
  }
  return finishBootstrap(estimate, distribution, options);
}

/**
 * Bootstrap blokowy (moving block bootstrap) dla szeregu czasowego: losujemy kawałki kolejnych wartości.
 * Wzór słowny:
 *   1. blok = `blockLength` kolejnych wartości; może zaczynać się w dowolnym miejscu 0…n − długość bloku,
 *   2. losuj ze zwracaniem początki bloków i doklejaj całe bloki, aż uzbiera się n wartości (nadmiar ucinamy),
 *   3. policz miarę, odłóż; powtórz — dalej jak w `bootstrap`.
 * Po co: sąsiednie pomiary w czasie są powiązane (autokorelacja); blok zachowuje tę zależność wewnątrz siebie.
 * Długość bloku: dłuższa niż „zasięg pamięci" szeregu (np. 1 dzień przy rytmie dobowym). Blok długości 1 = zwykły bootstrap.
 * KONWENCJA: bloki nie zawijają się na końcu szeregu (wersja Künscha, nie „kołowa").
 */
export function blockBootstrap(xs: Numbers, blockLength: number, statistic: SampleStatistic, options: BootstrapOptions): BootstrapResult {
  const n = xs.length;
  if (!Number.isInteger(blockLength) || blockLength < 1 || blockLength > n) {
    throw new Error(`blockBootstrap: długość bloku musi być całkowita z zakresu 1…${n}, dostałem ${blockLength}`);
  }
  const estimate = statistic(Float64Array.from(xs as ArrayLike<number>));
  const lastStart = n - blockLength;
  const work = new Float64Array(n);
  const resamples = options.resamples ?? 10000;
  const distribution = new Float64Array(resamples);
  const drawStart = indexDrawer(options.rng, lastStart + 1);
  for (let r = 0; r < resamples; r++) {
    let filled = 0;
    while (filled < n) {
      const start = drawStart();
      for (let k = 0; k < blockLength && filled < n; k++) work[filled++] = xs[start + k];
    }
    distribution[r] = statistic(work);
  }
  return finishBootstrap(estimate, distribution, options);
}

/**
 * Bootstrap ilorazu po jednostkach (lekcja 6.13), np. zdarzenia na sesję albo czas gry na użytkownika.
 * Każda jednostka i ma licznik (np. liczba błędów) i mianownik (np. liczba sesji użytkownika).
 * Wzór słowny:
 *   iloraz = suma liczników / suma mianowników   (= średnia licznika / średnia mianownika),
 *   losujemy ze zwracaniem JEDNOSTKI (całe pary licznik–mianownik), liczymy iloraz, odkładamy, powtarzamy.
 * Po co: licznik i mianownik są oba losowe i powiązane — liczenie zdarzeń jako niezależnych zaniża niepewność.
 */
export function ratioBootstrap(numerators: Numbers, denominators: Numbers, options: BootstrapOptions): BootstrapResult {
  const n = numerators.length;
  if (n !== denominators.length) throw new Error('ratioBootstrap: liczniki i mianowniki mają różne długości');
  if (n === 0) throw new Error('ratioBootstrap: brak danych');
  let top = 0;
  let bottom = 0;
  for (let i = 0; i < n; i++) {
    top += numerators[i];
    bottom += denominators[i];
  }
  const estimate = top / bottom;
  const resamples = options.resamples ?? 10000;
  const distribution = new Float64Array(resamples);
  const drawUnit = indexDrawer(options.rng, n);
  for (let r = 0; r < resamples; r++) {
    top = 0;
    bottom = 0;
    for (let k = 0; k < n; k++) {
      const unit = drawUnit();
      top += numerators[unit];
      bottom += denominators[unit];
    }
    distribution[r] = top / bottom;
  }
  return finishBootstrap(estimate, distribution, options);
}

/**
 * Przedział ilorazu dwóch średnich metodą delta (delta method).
 * Dane: dla każdej jednostki i licznik x_i i mianownik y_i; iloraz R = średnia x / średnia y.
 * Wzór słowny (wszystkie wariancje i kowariancja z n − 1):
 *   wariancja ilorazu ≈ (1 / n) × ( wariancja x / (średnia y)²
 *                                   − 2 × średnia x × kowariancja(x, y) / (średnia y)³
 *                                   + (średnia x)² × wariancja y / (średnia y)⁴ ),
 *   przedział = R ± z × pierwiastek(wariancja ilorazu).
 * Idea: mała zmiana licznika i mianownika przekłada się na zmianę ilorazu w przybliżeniu liniowo, więc
 * niepewności składają się jak w sumie ważonej. Kowariancja jest kluczowa: zwykle licznik rośnie z mianownikiem.
 * Wzorzec ze wzoru (numpy); wymaga średniej mianownika wyraźnie różnej od 0.
 */
export function ratioDeltaMethod(numerators: Numbers, denominators: Numbers, level = 0.95): Interval & { standardError: number } {
  checkLevel(level, 'ratioDeltaMethod');
  const n = numerators.length;
  if (n !== denominators.length) throw new Error('ratioDeltaMethod: liczniki i mianowniki mają różne długości');
  const mx = mean(numerators);
  const my = mean(denominators);
  const vx = variance(numerators, 1);
  const vy = variance(denominators, 1);
  let products = 0;
  for (let i = 0; i < n; i++) products += (numerators[i] - mx) * (denominators[i] - my);
  const cxy = products / (n - 1);
  const estimate = mx / my;
  const ratioVariance = (vx / my ** 2 - (2 * mx * cxy) / my ** 3 + (mx ** 2 * vy) / my ** 4) / n;
  const standardError = Math.sqrt(ratioVariance);
  const z = normalQuantile((1 + level) / 2);
  return { estimate, lower: estimate - z * standardError, upper: estimate + z * standardError, level, standardError };
}

// ───────────────────────────── predykcja i tolerancja ─────────────────────────────

/**
 * Przedział predykcji (prediction interval): gdzie z szansą `level` wypadnie NASTĘPNA pojedyncza obserwacja.
 * Wzór słowny: średnia ± kwantyl t(n − 1) × odchylenie × pierwiastek z (1 + 1/n).
 * „1" to rozrzut samej nowej obserwacji, „1/n" — niepewność średniej. Przy dużym n zbliża się do średnia ± 1,96 × odchylenie,
 * czyli NIE zwęża się do zera jak przedział ufności średniej (lekcja 6.14). Zakłada dane z dzwonu.
 */
export function predictionInterval(xs: Numbers, level = 0.95): Interval {
  checkLevel(level, 'predictionInterval');
  const n = xs.length;
  const estimate = mean(xs);
  const s = Math.sqrt(variance(xs, 1));
  const half = n >= 2 ? tQuantile((1 + level) / 2, n - 1) * s * Math.sqrt(1 + 1 / n) : NaN;
  return { estimate, lower: estimate - half, upper: estimate + half, level };
}

export interface ToleranceInterval extends Interval {
  /** Odsetek populacji, który ma się zmieścić (np. 0,95). */
  coverage: number;
  /** Mnożnik odchylenia: granice = średnia ± k × odchylenie. */
  k: number;
}

/**
 * Przedział tolerancji (tolerance interval, dwustronny): z ufnością `level` obejmuje co najmniej `coverage` CAŁEJ populacji.
 * Wzór słowny (przybliżenie Howe'a, dane z dzwonu):
 *   z = kwantyl normalny na poziomie (1 + pokrycie) / 2,
 *   χ² = kwantyl chi-kwadrat z (n − 1) stopniami na poziomie 1 − ufność  (DOLNY ogon),
 *   k = pierwiastek z ((n − 1) × (1 + 1/n) × z² / χ²),
 *   przedział = średnia ± k × odchylenie.
 * Szerszy niż przedział predykcji: ma objąć nie jedną następną obserwację, lecz np. 95% wszystkich.
 * KONWENCJA: przybliżenie Howe'a (1969) — błąd mnożnika zwykle poniżej 0,5% dla n ≥ 5; dokładna wartość wymaga całkowania.
 */
export function toleranceInterval(xs: Numbers, coverage = 0.95, level = 0.95): ToleranceInterval {
  checkLevel(level, 'toleranceInterval');
  checkLevel(coverage, 'toleranceInterval (pokrycie)');
  const n = xs.length;
  const estimate = mean(xs);
  const s = Math.sqrt(variance(xs, 1));
  let k = NaN;
  if (n >= 2) {
    const z = normalQuantile((1 + coverage) / 2);
    const chi2 = chi2Quantile(1 - level, n - 1);
    k = Math.sqrt(((n - 1) * (1 + 1 / n) * z * z) / chi2);
  }
  return { estimate, lower: estimate - k * s, upper: estimate + k * s, level, coverage, k };
}

/**
 * Górna granica tolerancji (jednostronna): z ufnością `level` co najmniej `coverage` populacji leży PONIŻEJ niej.
 * Odpowiedź na wymaganie „czas klatki poniżej X dla 95% klatek" (lekcja 6.14). Zakłada dane z dzwonu.
 * Wzór słowny: granica = średnia + k × odchylenie, gdzie k dobieramy tak, żeby w `level` powtórzeń badania
 * granica leżała nad prawdziwym percentylem `coverage`. Słownie, jak liczymy k:
 *   „średnia + k × odchylenie ≥ prawdziwy percentyl" ⇔ (percentyl − średnia) / odchylenie ≤ k; ta wielkość pomnożona
 *   przez pierwiastek z n ma niecentralny rozkład t (n − 1 stopni, przesunięcie = kwantyl normalny pokrycia × pierwiastek z n),
 *   więc k = kwantyl tego rozkładu na poziomie `level` / pierwiastek z n.
 * Liczone DOKŁADNIE (całkowanie numeryczne, patrz `noncentralTCdf`); zgodne z
 * scipy.stats.nct.ppf(poziom, n − 1, z_pokrycia × pierwiastek(n)) / pierwiastek(n) do ok. 7 cyfr.
 * Dla n = 40, pokrycia i ufności 95%: k ≈ 2,13 (zwykłe „średnia + 1,645 × odchylenie" byłoby za nisko).
 */
export function upperToleranceBound(xs: Numbers, coverage = 0.95, level = 0.95): { estimate: number; upper: number; k: number; coverage: number; level: number } {
  checkLevel(level, 'upperToleranceBound');
  checkLevel(coverage, 'upperToleranceBound (pokrycie)');
  const n = xs.length;
  const estimate = mean(xs);
  const s = Math.sqrt(variance(xs, 1));
  let k = NaN;
  if (n >= 2) {
    const shift = normalQuantile(coverage) * Math.sqrt(n);
    const x = solveIncreasing((t) => noncentralTCdf(t, n - 1, shift), level, shift - 50, shift + 10);
    k = x / Math.sqrt(n);
  }
  return { estimate, upper: estimate + k * s, k, coverage, level };
}

/**
 * Dystrybuanta niecentralnego rozkładu t: szansa, że (Z + przesunięcie) / pierwiastek(V / df) ≤ x,
 * gdzie Z — dzwon standardowy, V — chi-kwadrat z df stopniami (niezależne).
 * Wzór słowny: dla ustalonego S = pierwiastek z V szansa wynosi normalCdf(x × S / pierwiastek(df) − przesunięcie);
 * uśredniamy ją po wszystkich wartościach S, ważąc gęstością S (rozkład chi):
 *   gęstość S w s = 2 × s^(df − 1) × e^(−s²/2) / (2^(df/2) × Γ(df/2)).
 * Całka metodą Simpsona tylko tam, gdzie gęstość S nie jest pomijalna (pierwiastek(df) ± 12). Kawałków co najmniej 4000
 * i tyle, żeby na szerokość „progu" funkcji normalCdf (ok. pierwiastek(df) / |x|) przypadało ich co najmniej 10.
 */
function noncentralTCdf(x: number, df: number, shift: number): number {
  const logNorm = Math.LN2 - (df / 2) * Math.LN2 - logGamma(df / 2);
  const lo = Math.max(0, Math.sqrt(df) - 12);
  const hi = Math.sqrt(df) + 12;
  const wanted = Math.ceil(((hi - lo) * Math.abs(x) * 10) / Math.sqrt(df));
  const steps = 2 * Math.ceil(Math.max(4000, Math.min(wanted, 200000)) / 2); // Simpson: liczba parzysta
  const h = (hi - lo) / steps;
  let total = 0;
  for (let i = 0; i <= steps; i++) {
    const s = lo + i * h;
    let density: number;
    if (s === 0) density = df === 1 ? Math.exp(logNorm) : 0; // s^0 = 1 tylko dla df = 1
    else density = Math.exp(logNorm + (df - 1) * Math.log(s) - (s * s) / 2);
    const weight = i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2;
    total += weight * density * normalCdf((x * s) / Math.sqrt(df) - shift);
  }
  return (total * h) / 3;
}

// ───────────────────────────── największa wiarygodność ─────────────────────────────

/**
 * Log-wiarygodność rozkładu zero-jedynkowego (Bernoulli) dla odsetka p.
 * Wzór słowny: suma po obserwacjach: ln(p) za każdy sukces (1) i ln(1 − p) za każdą porażkę (0)
 *   = sukcesy × ln p + porażki × ln(1 − p).
 * „Jak dobrze ten odsetek tłumaczy dane" — im wyżej, tym lepiej; szczyt w p = odsetek sukcesów.
 * Wartości różne od zera liczą się jako sukces. p = 0 przy jakimkolwiek sukcesie → −Infinity.
 */
export function logLikelihoodBernoulli(xs: ArrayLike<number | boolean>, p: number): number {
  let successes = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i]) successes++;
  const failures = xs.length - successes;
  // 0 × ln 0 = 0: brak sukcesów nic nie mówi przeciw p = 0
  const fromSuccesses = successes === 0 ? 0 : successes * Math.log(p);
  const fromFailures = failures === 0 ? 0 : failures * Math.log1p(-p);
  return fromSuccesses + fromFailures;
}

/** Największa wiarygodność dla rozkładu zero-jedynkowego: p = sukcesy / liczba obserwacji. */
export function mleBernoulli(xs: ArrayLike<number | boolean>): { p: number; logLikelihood: number } {
  let successes = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i]) successes++;
  const p = successes / xs.length;
  return { p, logLikelihood: logLikelihoodBernoulli(xs, p) };
}

/**
 * Log-wiarygodność rozkładu Poissona (liczby zdarzeń, np. błędy na sesję) dla tempa λ.
 * Wzór słowny: suma po obserwacjach k: k × ln λ − λ − ln(k!).
 * Zgodne z sumą scipy.stats.poisson.logpmf(k, λ).
 */
export function logLikelihoodPoisson(counts: Numbers, rate: number): number {
  let total = 0;
  for (let i = 0; i < counts.length; i++) {
    const k = counts[i];
    total += (k === 0 ? 0 : k * Math.log(rate)) - rate - logFactorial(k);
  }
  return total;
}

/** Największa wiarygodność dla Poissona: λ = średnia liczba zdarzeń. */
export function mlePoisson(counts: Numbers): { rate: number; logLikelihood: number } {
  const rate = mean(counts);
  return { rate, logLikelihood: logLikelihoodPoisson(counts, rate) };
}

/**
 * Log-wiarygodność rozkładu wykładniczego (czasy do następnego zdarzenia) dla tempa λ.
 * Wzór słowny: n × ln λ − λ × suma czasów. Zgodne z sumą scipy.stats.expon.logpdf(x, scale=1/λ).
 */
export function logLikelihoodExponential(xs: Numbers, rate: number): number {
  let total = 0;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] < 0) return -Infinity;
    total += xs[i];
  }
  return xs.length * Math.log(rate) - rate * total;
}

/** Największa wiarygodność dla wykładniczego: tempo = 1 / średni czas (średni czas = „skala" w scipy.stats.expon.fit z floc=0). */
export function mleExponential(xs: Numbers): { rate: number; scale: number; logLikelihood: number } {
  const scale = mean(xs);
  const rate = 1 / scale;
  return { rate, scale, logLikelihood: logLikelihoodExponential(xs, rate) };
}

const HALF_LN_2PI = 0.5 * Math.log(2 * Math.PI);

/**
 * Log-wiarygodność rozkładu normalnego dla średniej μ i odchylenia σ.
 * Wzór słowny: suma po obserwacjach: −ln σ − ½ ln(2π) − (x − μ)² / (2σ²).
 * Zgodne z sumą scipy.stats.norm.logpdf(x, μ, σ).
 */
export function logLikelihoodNormal(xs: Numbers, mu: number, sigma: number): number {
  if (!(sigma > 0)) return NaN;
  let squares = 0;
  for (let i = 0; i < xs.length; i++) squares += (xs[i] - mu) ** 2;
  return -xs.length * (Math.log(sigma) + HALF_LN_2PI) - squares / (2 * sigma * sigma);
}

/**
 * Największa wiarygodność dla rozkładu normalnego: μ = średnia, σ = odchylenie liczone przez n (NIE n − 1!).
 * To przykład estymatora obciążonego: najwiarygodniejsze σ jest trochę za małe (lekcja 1.5). Zgodne ze scipy.stats.norm.fit.
 */
export function mleNormal(xs: Numbers): { mean: number; sd: number; logLikelihood: number } {
  const mu = mean(xs);
  const sigma = Math.sqrt(variance(xs, 0));
  return { mean: mu, sd: sigma, logLikelihood: logLikelihoodNormal(xs, mu, sigma) };
}

/**
 * Log-wiarygodność rozkładu logarytmiczno-normalnego (czasy sesji, ładowania) dla μ i σ logarytmów.
 * Wzór słowny: suma po obserwacjach: −ln x − ln σ − ½ ln(2π) − (ln x − μ)² / (2σ²)
 * (czyli log-wiarygodność normalna logarytmów, minus suma ln x za zmianę skali).
 * Zgodne z sumą scipy.stats.lognorm.logpdf(x, s=σ, scale=e^μ). Wartości ≤ 0 → −Infinity.
 */
export function logLikelihoodLogNormal(xs: Numbers, mu: number, sigma: number): number {
  if (!(sigma > 0)) return NaN;
  let total = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!(xs[i] > 0)) return -Infinity;
    const lx = Math.log(xs[i]);
    total += -lx - Math.log(sigma) - HALF_LN_2PI - (lx - mu) ** 2 / (2 * sigma * sigma);
  }
  return total;
}

/**
 * Największa wiarygodność dla logarytmiczno-normalnego: μ = średnia logarytmów, σ = odchylenie logarytmów (przez n).
 * Mediana rozkładu = e^μ. Zgodne ze scipy.stats.lognorm.fit(x, floc=0) (s = σ, scale = e^μ).
 */
export function mleLogNormal(xs: Numbers): { mu: number; sigma: number; median: number; logLikelihood: number } {
  const logs = Float64Array.from(xs as ArrayLike<number>, (x) => Math.log(x));
  const mu = mean(logs);
  const sigma = Math.sqrt(variance(logs, 0));
  return { mu, sigma, median: Math.exp(mu), logLikelihood: logLikelihoodLogNormal(xs, mu, sigma) };
}

/**
 * Krzywa log-wiarygodności: wartość dla każdego parametru z siatki („wzgórze" do obejścia suwakiem w lekcji 6.10).
 * Przykład: logLikelihoodCurve(siatkaTemp, (λ) => logLikelihoodPoisson(dane, λ)).
 */
export function logLikelihoodCurve(params: Numbers, logLikelihood: (param: number) => number): Float64Array {
  const out = new Float64Array(params.length);
  for (let i = 0; i < params.length; i++) out[i] = logLikelihood(params[i]);
  return out;
}

/**
 * Powierzchnia log-wiarygodności rozkładu normalnego: wynik[i][j] = logLikelihoodNormal(dane, means[i], sds[j]).
 * Dwa parametry → „wzgórze" nad płaszczyzną (średnia, odchylenie); szczyt w (średnia, odchylenie przez n).
 */
export function logLikelihoodSurfaceNormal(xs: Numbers, means: Numbers, sds: Numbers): Float64Array[] {
  const out: Float64Array[] = [];
  for (let i = 0; i < means.length; i++) {
    const row = new Float64Array(sds.length);
    for (let j = 0; j < sds.length; j++) row[j] = logLikelihoodNormal(xs, means[i], sds[j]);
    out.push(row);
  }
  return out;
}

// ───────────────────────────── metoda momentów ─────────────────────────────

/**
 * Metoda momentów dla rozkładu gamma (np. czas do k-tego zdarzenia): dobieramy parametry tak,
 * żeby średnia i wariancja rozkładu zgadzały się ze średnią i wariancją danych.
 * Wzór słowny: w gamma średnia = kształt × skala, wariancja = kształt × skala², więc
 *   skala = wariancja / średnia,   kształt = średnia² / wariancja,   tempo = 1 / skala.
 * KONWENCJA: wariancja danych liczona przez n (moment z próby). Wzorzec ze wzoru (numpy).
 */
export function momentsGamma(xs: Numbers): { shape: number; scale: number; rate: number } {
  const m = mean(xs);
  const v = variance(xs, 0);
  const scale = v / m;
  return { shape: (m * m) / v, scale, rate: 1 / scale };
}

/**
 * Metoda momentów dla rozkładu beta (odsetki z zakresu 0…1, np. udział czasu w strefie).
 * Wzór słowny: wspólne = średnia × (1 − średnia) / wariancja − 1;  α = średnia × wspólne,  β = (1 − średnia) × wspólne.
 * Wymaga 0 < średnia < 1 i wariancji mniejszej niż średnia × (1 − średnia) — inaczej NaN.
 * KONWENCJA: wariancja danych liczona przez n.
 */
export function momentsBeta(xs: Numbers): { alpha: number; beta: number } {
  const m = mean(xs);
  const v = variance(xs, 0);
  if (!(m > 0 && m < 1 && v > 0 && v < m * (1 - m))) return { alpha: NaN, beta: NaN };
  const common = (m * (1 - m)) / v - 1;
  return { alpha: m * common, beta: (1 - m) * common };
}

// ───────────────────────────── Bayes: beta–dwumianowy ─────────────────────────────

/** Przekonanie o odsetku w postaci rozkładu beta. */
export interface BetaBelief {
  /** α = 1 + „sukcesy dotąd" (dla przekonania płaskiego). */
  alpha: number;
  /** β = 1 + „porażki dotąd". */
  beta: number;
  /** Średnia = α / (α + β). */
  mean: number;
  /** Najbardziej prawdopodobny odsetek = (α − 1) / (α + β − 2); NaN, gdy α ≤ 1 albo β ≤ 1 (szczyt na brzegu albo brak). */
  mode: number;
  /** Odchylenie = pierwiastek z (α × β / ((α + β)² × (α + β + 1))). */
  sd: number;
}

/**
 * Opis przekonania beta(α, β): średnia, moda, odchylenie.
 * Intuicja: α i β to „wirtualne" sukcesy i porażki; im ich więcej, tym przekonanie mocniejsze (węższe).
 */
export function betaBelief(alpha: number, beta: number): BetaBelief {
  if (!(alpha > 0 && beta > 0)) throw new Error(`betaBelief: α i β muszą być dodatnie, dostałem ${alpha}, ${beta}`);
  const total = alpha + beta;
  return {
    alpha, beta,
    mean: alpha / total,
    mode: alpha > 1 && beta > 1 ? (alpha - 1) / (total - 2) : NaN,
    sd: Math.sqrt((alpha * beta) / (total * total * (total + 1))),
  };
}

/**
 * Aktualizacja bayesowska beta–dwumianowa (lekcja 6.12).
 * Wzór słowny: przekonanie zaktualizowane = beta(α + sukcesy, β + porażki).
 * Tyle — dane po prostu dopisują się do wirtualnych sukcesów i porażek przekonania wstępnego.
 * Przekonanie płaskie (nic nie wiem): α = β = 1. Mocne przekonanie „ok. 2%": np. α = 2, β = 98.
 */
export function betaUpdate(prior: { alpha: number; beta: number }, successes: number, failures: number): BetaBelief {
  if (!(successes >= 0 && failures >= 0)) throw new Error('betaUpdate: liczby sukcesów i porażek muszą być nieujemne');
  return betaBelief(prior.alpha + successes, prior.beta + failures);
}

/**
 * Aktualizacja obserwacja po obserwacji: wynik[0] = przekonanie wstępne, wynik[i] = po i obserwacjach.
 * Każda obserwacja różna od zera / prawda to sukces. Kolejność nie wpływa na wynik końcowy — tylko na drogę.
 */
export function betaSequentialUpdate(prior: { alpha: number; beta: number }, outcomes: ArrayLike<number | boolean>): BetaBelief[] {
  const out: BetaBelief[] = [betaBelief(prior.alpha, prior.beta)];
  let alpha = prior.alpha;
  let beta = prior.beta;
  for (let i = 0; i < outcomes.length; i++) {
    if (outcomes[i]) alpha++;
    else beta++;
    out.push(betaBelief(alpha, beta));
  }
  return out;
}

/**
 * Przedział wiarygodności (credible interval) z równymi ogonami dla przekonania beta(α, β).
 * Wzór słowny: dolna = kwantyl beta na poziomie (1 − poziom)/2, górna = na poziomie (1 + poziom)/2.
 * Czytamy go wprost: „z szansą 95% odsetek leży w tym przedziale" — przy danym przekonaniu wstępnym.
 * Zgodne ze scipy.stats.beta.interval(poziom, α, β).
 */
export function betaCredibleInterval(belief: { alpha: number; beta: number }, level = 0.95): Interval {
  checkLevel(level, 'betaCredibleInterval');
  const { alpha, beta } = belief;
  return {
    estimate: alpha / (alpha + beta),
    lower: betaQuantile((1 - level) / 2, alpha, beta),
    upper: betaQuantile((1 + level) / 2, alpha, beta),
    level,
  };
}

// ───────────────────────────── własności estymatora ─────────────────────────────

export interface EstimatorProperties {
  /** Oszacowania z kolejnych symulowanych prób. */
  estimates: Float64Array;
  /** Średnia oszacowań. */
  mean: number;
  /** Obciążenie = średnia oszacowań − prawda („przesunięcie grupy strzałów na tarczy"). */
  bias: number;
  /** Wariancja oszacowań (przez liczbę powtórzeń) — „rozrzut strzałów". */
  variance: number;
  /** Błąd średniokwadratowy = średnia z (oszacowanie − prawda)² = obciążenie² + wariancja. */
  mse: number;
  /** Pierwiastek z błędu średniokwadratowego (w jednostkach danych). */
  rmse: number;
}

/**
 * Własności estymatora z symulacji (lekcje 6.1 i 6.4: tarcza).
 * Wzór słowny:
 *   1. wylosuj próbę ze znanego świata (`drawSample`), policz oszacowanie (`estimator`); powtórz `repetitions` razy,
 *   2. obciążenie = średnia oszacowań − prawdziwa wartość,
 *   3. wariancja = średnia z (oszacowanie − średnia oszacowań)²,
 *   4. błąd średniokwadratowy = średnia z (oszacowanie − prawdziwa wartość)² = obciążenie² + wariancja.
 * KONWENCJA: wariancja przez liczbę powtórzeń (nie − 1), żeby rozkład błędu na „obciążenie² + wariancja" był dokładny.
 */
export function estimatorProperties(
  drawSample: (rng: Rng) => Numbers,
  estimator: (sample: Numbers) => number,
  trueValue: number,
  options: { rng: Rng; repetitions?: number },
): EstimatorProperties {
  const repetitions = options.repetitions ?? 10000;
  const estimates = new Float64Array(repetitions);
  for (let r = 0; r < repetitions; r++) estimates[r] = estimator(drawSample(options.rng));
  const average = mean(estimates);
  let squaredErrors = 0;
  for (let r = 0; r < repetitions; r++) squaredErrors += (estimates[r] - trueValue) ** 2;
  const mse = squaredErrors / repetitions;
  return { estimates, mean: average, bias: average - trueValue, variance: variance(estimates, 0), mse, rmse: Math.sqrt(mse) };
}

// Pomocnicy do miar w bootstrapie — żeby lekcje nie musiały pisać ich same.

/**
 * k-ta najmniejsza wartość (k od 0) — „wybór Hoare'a" (quickselect). Przestawia tablicę w miejscu.
 * Algorytm słownie: weź wartość ze środka jako „oś"; przerzuć mniejsze na lewo, większe na prawo
 * (jak w sortowaniu szybkim); potem schodź TYLKO do tej części, w której leży miejsce k. Średnio ok. 2n porównań
 * zamiast n log n przy pełnym sortowaniu — w bootstrapie mediany to kilka razy szybciej.
 * Po zakończeniu wszystko na prawo od miejsca k jest ≥ wyniku (z tego korzystają mediana i percentyl).
 */
function selectInPlace(a: Float64Array, k: number): number {
  let lo = 0;
  let hi = a.length - 1;
  while (lo < hi) {
    const pivot = a[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < pivot) i++;
      while (a[j] > pivot) j--;
      if (i <= j) {
        const tmp = a[i];
        a[i] = a[j];
        a[j] = tmp;
        i++;
        j--;
      }
    }
    // teraz: a[lo…j] ≤ oś ≤ a[i…hi], a między j a i stoją wartości równe osi
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return a[k];
  }
  return a[k];
}

/** Najmniejsza wartość w a[from…koniec]. */
function minFrom(a: Float64Array, from: number): number {
  let best = a[from];
  for (let i = from + 1; i < a.length; i++) if (a[i] < best) best = a[i];
  return best;
}

/**
 * Percentyl p (0…100) z interpolacją liniową — ten sam wynik co `percentileSorted` po posortowaniu,
 * ale przez wybór zamiast sortowania. Przestawia tablicę roboczą.
 */
function percentileBySelection(a: Float64Array, p: number): number {
  const n = a.length;
  if (n === 0) return NaN;
  const position = ((n - 1) * p) / 100;
  const left = Math.floor(position);
  const fraction = position - left;
  const leftValue = selectInPlace(a, left);
  if (fraction === 0) return leftValue;
  const rightValue = minFrom(a, left + 1); // następna w szeregu = najmniejsza z tych na prawo
  return leftValue + (rightValue - leftValue) * fraction;
}

/** Miara „mediana" dla bootstrapu (przestawia tablicę roboczą; wynik jak `median`). */
export const sampleMedian: SampleStatistic = (s) => {
  const n = s.length;
  if (n === 0) return NaN;
  const middle = n >> 1;
  if (n % 2 === 1) return selectInPlace(s, middle);
  const lower = selectInPlace(s, middle - 1);
  return (lower + minFrom(s, middle)) / 2;
};

/** Miara „percentyl p" (0…100) dla bootstrapu (przestawia tablicę roboczą; wynik jak `percentile`). */
export function samplePercentile(p: number): SampleStatistic {
  if (!(p >= 0 && p <= 100)) throw new Error(`samplePercentile: p musi być z zakresu 0…100, dostałem ${p}`);
  return (s) => percentileBySelection(s, p);
}


// ═══════════════════════════════════════════════════════════════════════════════════════════════
// POMOCNIKI LOKALNE (funkcje rozkładów pochodzą z dist.ts i special.ts — patrz importy na górze)
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * Kwantyl rozkładu beta(a, b): takie x, że dystrybuanta beta w x równa się p.
 * To odwrotność niepełnej funkcji beta (special.ts); brzegi p = 0 i p = 1 dają 0 i 1.
 */
function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  return betaIncompleteInverse(a, b, p);
}

/**
 * Szukanie x, przy którym funkcja ROSNĄCA `f` osiąga wartość `target` — połowienie przedziału [lo, hi].
 * Gdy hi jest za małe, podwajamy przedział w prawo. Kończymy, gdy przedział jest węższy niż ~15 cyfr znaczących.
 */
function solveIncreasing(f: (x: number) => number, target: number, lo: number, hi: number): number {
  for (let i = 0; i < 2000 && f(hi) < target; i++) hi = lo + 2 * (hi - lo);
  for (let i = 0; i < 400; i++) {
    const middle = (lo + hi) / 2;
    if (middle === lo || middle === hi) break;
    const value = f(middle);
    if (value === target) return middle;
    if (value < target) lo = middle;
    else hi = middle;
    if (hi - lo <= 1e-15 * Math.abs(middle)) break;
  }
  return (lo + hi) / 2;
}
