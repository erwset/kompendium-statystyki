/**
 * Metryki z mnóstwem zer, kohorty, wartość gracza w czasie i ściąganie do średniej (lekcje 14.6–14.9).
 *
 *   14.6 — zakupy w grze: większość graczy 0, nieliczni dużo; rozbicie średniej na dwie części,
 *          przedziały (metoda delta i bootstrap), porównanie „która część się zmieniła", model dwuczęściowy,
 *   14.7 — tabela kohort: dzień pierwszej sesji × dzień od startu; retencja, przychód, przekątne (kalendarz),
 *   14.8 — wartość gracza w czasie (LTV) z dopasowanej krzywej retencji, z przedziałem bootstrapowym,
 *   14.9 — empiryczny Bayes: ściąganie odsetków (beta–dwumianowy) i średnich (normalny–normalny), wykres lejka.
 *
 * Czyste funkcje: bez DOM, bez Math.random — losowość tylko z przekazanego Rng. Funkcje nie zmieniają wejścia.
 * Wartości wzorcowe: numpy / scipy (tests/fixtures/generate_missing.py → missing.json, sekcja "shrink").
 */

/*
 * SPIS FUNKCJI
 *
 * Metryki z mnóstwem zer (14.6):
 *   zeroHeavySummary(values)               — liczba graczy, odsetek niezerowych, średnia niezerowych, średnia, udział największej wartości
 *   decompositionDelta(values, level?)     — średnia = odsetek niezerowych × średnia niezerowych; przedziały metodą delta
 *   decompositionBootstrap(values, rng, opts?) — te same trzy wielkości z przedziałami bootstrapowymi (percentylowymi)
 *   compareDecomposition(before, after, level?) — różnice i ilorazy każdej części; ln(iloraz średnich) = suma ln ilorazów części
 *   twoPartTest(a, b, level?)              — model dwuczęściowy dla dwóch grup: test odsetków + test Welcha na logarytmach niezerowych
 *   twoPartModel(columns, values, opts?)   — model dwuczęściowy z cechami: logistyczny (czy > 0) × liniowy na ln (ile), z poprawką Duana
 * Kohorty (14.7):
 *   cohortTable(startDays, activityPlayer, activityDay, opts?) — tabela kohorta × dzień od startu: aktywni, retencja, przychód
 *   averageRetention(table)                — średnia krzywa retencji ze wszystkich kohort (tylko komórki już widoczne)
 *   cohortDiagonals(table, metric?)        — komórki zgrupowane po dniu kalendarza (przekątne tabeli)
 *   cohortEffects(table, metric?, minAge?) — wskaźnik kohorty (wiersz) i wskaźnik dnia kalendarza (przekątna) względem średniej krzywej
 * Wartość gracza w czasie (14.8):
 *   fitRetentionCurve(ages, retention, model, weights?) — krzywa potęgowa a·t^(−b) albo wykładnicza a·e^(−b·t) (MNK na logarytmach)
 *   lifetimeValue(retentionAt, revenuePerActive, horizon) — LTV = suma po dniach (szansa, że gra × przychód aktywnego)
 *   retentionFromPlayers(activeAges, observedUntil, maxAge) — retencja z danych graczy z uwzględnieniem uciętych (młodych) kohort
 *   lifetimeValueFromPlayers(data, opts)   — LTV z danych graczy: retencja → dopasowanie krzywej → przedłużenie do horyzontu
 *   bootstrapLifetimeValue(data, opts, rng) — LTV z przedziałem bootstrapowym (losujemy graczy) i pasem dla każdego dnia
 * Empiryczny Bayes (14.9):
 *   betaBinomialLogLikelihood(k, n, a, b)  — log-wiarygodność rozkładu beta–dwumianowego (wszystkie grupy razem)
 *   estimateBetaPrior(successes, trials, method?) — rozkład wstępny beta z danych: 'mle' (domyślnie) albo 'moments'
 *   shrinkRates(successes, trials, opts?)  — odsetek ściągnięty = waga × odsetek grupy + (1 − waga) × średnia; przedziały wiarygodne
 *   estimateNormalPrior(means, ses, method?) — średnia i rozrzut prawdziwych średnich grup: 'moments' (DerSimonian–Laird) albo 'mle'
 *   shrinkMeans(means, ses, opts?)         — średnia ściągnięta = waga × średnia grupy + (1 − waga) × średnia wszystkich
 *   funnelLimitsProportion(center, trials, level?, exact?) — granice wykresu lejka dla odsetków (normalne albo dokładne dwumianowe)
 *   funnelLimitsMean(center, sd, sizes, level?) — granice lejka dla średnich: środek ± z × odchylenie / √n
 *
 * KONWENCJE i odstępstwa:
 *   • Przedziały „metodą delta" i dla różnic są normalne (z), nie t.
 *   • Bootstrap: przedział percentylowy, interpolacja liniowa jak numpy.percentile.
 *   • Krzywa retencji: dopasowanie MNK do LOGARYTMU retencji (a nie scipy.optimize.curve_fit na skali zwykłej),
 *     komórki z retencją 0 pomijamy. Model potęgowy wymaga dni ≥ 1. W LTV retencja dnia 0 = 1 (każdy gra w dniu startu),
 *     a przewidywanie z krzywej obcinamy do 1.
 *   • estimateBetaPrior 'moments': średnia i wariancja odsetków grup BEZ wag; szum dwumianowy = średnia × (1 − średnia) × średnia(1/n).
 *     Gdy grupy nie różnią się bardziej niż szum, siła rozkładu wstępnego (α + β) dochodzi do górnej granicy 1e8
 *     — każdy wynik jest wtedy ściągany całkowicie do średniej. To samo ograniczenie ma 'mle'.
 *   • estimateNormalPrior 'mle' maksymalizuje wiarygodność brzegową (nie REML); 'moments' = DerSimonian–Laird.
 *   • twoPartModel: część „ile" to regresja liniowa ln(wartość) dla wartości > 0; średnia ze skali logarytmów
 *     wraca na zwykłą przez poprawkę Duana (smearing): × średnia(e^reszta).
 */

import { Rng } from './rng';
import { betaDist, binomialDist, normalQuantile, normalSf, tQuantileUpper, tSf } from './dist';
import { logBeta, logChoose } from './special';
import { percentileSorted } from './describe';
import { linearRegression, logisticRegression } from './models';
import { minimizeNelderMead, minimizeScalar } from './extremes';

type Numbers = ArrayLike<number>;

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom ufności musi być z przedziału (0, 1), dostałem ${level}`);
}
function zFor(level: number): number {
  return normalQuantile((1 + level) / 2);
}
function percentileInterval(samples: Float64Array, level: number): [number, number] {
  const finite = Float64Array.from(samples.filter((v) => Number.isFinite(v))).sort();
  if (finite.length === 0) return [NaN, NaN];
  const alpha = (1 - level) / 2;
  return [percentileSorted(finite, 100 * alpha), percentileSorted(finite, 100 * (1 - alpha))];
}
function sdOf(xs: Numbers): number {
  const n = xs.length;
  if (n < 2) return NaN;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let s = 0;
  for (let i = 0; i < n; i++) s += (xs[i] - m) ** 2;
  return Math.sqrt(s / (n - 1));
}

// ═══════════════════════════════ Metryki z mnóstwem zer (14.6) ═══════════════════════════════

export interface ZeroHeavySummary {
  n: number;
  nonZeroCount: number;
  /** Odsetek niezerowych (np. płacących) = liczba niezerowych / liczba wszystkich. */
  shareNonZero: number;
  /** Średnia wśród niezerowych (np. średnia na płacącego). */
  meanNonZero: number;
  /** Odchylenie standardowe niezerowych (n − 1). */
  sdNonZero: number;
  /** Średnia na gracza = suma / liczba wszystkich (= odsetek × średnia niezerowych). */
  mean: number;
  total: number;
  /** Największa pojedyncza wartość i jej udział w sumie („jedna duża wpłata"). */
  largest: number;
  largestShareOfTotal: number;
}

/**
 * Podsumowanie metryki z mnóstwem zer:
 *   średnia na gracza = odsetek niezerowych × średnia na niezerowego
 *   (bo suma / wszyscy = (niezerowi / wszyscy) × (suma / niezerowi)).
 */
export function zeroHeavySummary(values: Numbers): ZeroHeavySummary {
  const n = values.length;
  let nonZeroCount = 0;
  let total = 0;
  let largest = -Infinity;
  const nonZero: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = values[i];
    total += v;
    if (v !== 0) {
      nonZeroCount++;
      nonZero.push(v);
    }
    if (v > largest) largest = v;
  }
  return {
    n,
    nonZeroCount,
    shareNonZero: n === 0 ? NaN : nonZeroCount / n,
    meanNonZero: nonZeroCount === 0 ? NaN : total / nonZeroCount,
    sdNonZero: sdOf(nonZero),
    mean: n === 0 ? NaN : total / n,
    total,
    largest: n === 0 ? NaN : largest,
    largestShareOfTotal: total === 0 ? NaN : largest / total,
  };
}

export interface PartInterval {
  estimate: number;
  standardError: number;
  lower: number;
  upper: number;
}

export interface Decomposition {
  n: number;
  nonZeroCount: number;
  share: PartInterval;
  meanNonZero: PartInterval;
  mean: PartInterval;
  level: number;
}

/**
 * Rozbicie średniej z przedziałami metodą delta (delta method).
 *   błąd odsetka            = √(odsetek × (1 − odsetek) / liczba wszystkich),
 *   błąd średniej niezerowych = odchylenie niezerowych / √(liczba niezerowych),
 *   błąd średniej (iloczynu) ≈ √(średnia niezerowych² × błąd odsetka² + odsetek² × błąd średniej niezerowych²)
 *   (metoda delta: mała zmiana iloczynu ≈ zmiana pierwszego czynnika × drugi + pierwszy × zmiana drugiego).
 * Przedziały: oszacowanie ± z × błąd.
 */
export function decompositionDelta(values: Numbers, level = 0.95): Decomposition {
  checkLevel(level, 'decompositionDelta');
  const s = zeroHeavySummary(values);
  const z = zFor(level);
  const p = s.shareNonZero;
  const mu = s.meanNonZero;
  const seShare = Math.sqrt((p * (1 - p)) / s.n);
  const seMeanNonZero = s.sdNonZero / Math.sqrt(s.nonZeroCount);
  const seMean = Math.sqrt(mu * mu * seShare * seShare + p * p * seMeanNonZero * seMeanNonZero);
  const part = (estimate: number, se: number): PartInterval => ({ estimate, standardError: se, lower: estimate - z * se, upper: estimate + z * se });
  return { n: s.n, nonZeroCount: s.nonZeroCount, share: part(p, seShare), meanNonZero: part(mu, seMeanNonZero), mean: part(s.mean, seMean), level };
}

/**
 * Rozbicie średniej z przedziałami bootstrapowymi: losujemy graczy ze zwracaniem `resamples` razy,
 * w każdej próbie liczymy odsetek niezerowych, średnią niezerowych i średnią. Błąd = odchylenie wyników,
 * przedział = percentyle (1 − poziom)/2 i (1 + poziom)/2. Próby bez żadnej wartości niezerowej
 * mają średnią niezerowych NaN i są pomijane przy tej jednej wielkości.
 */
export function decompositionBootstrap(values: Numbers, rng: Rng, options: { resamples?: number; level?: number } = {}): Decomposition & { samples: { share: Float64Array; meanNonZero: Float64Array; mean: Float64Array } } {
  const resamples = options.resamples ?? 1000;
  const level = options.level ?? 0.95;
  checkLevel(level, 'decompositionBootstrap');
  const s = zeroHeavySummary(values);
  const n = values.length;
  if (n === 0) throw new Error('decompositionBootstrap: puste dane');
  const share = new Float64Array(resamples);
  const meanNonZero = new Float64Array(resamples);
  const mean = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) {
    let count = 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const v = values[rng.int(0, n - 1)];
      if (v !== 0) {
        count++;
        total += v;
      }
    }
    share[b] = count / n;
    meanNonZero[b] = count === 0 ? NaN : total / count;
    mean[b] = total / n;
  }
  const part = (estimate: number, samples: Float64Array): PartInterval => {
    const [lower, upper] = percentileInterval(samples, level);
    return { estimate, standardError: sdOf(samples.filter((v) => Number.isFinite(v))), lower, upper };
  };
  return {
    n, nonZeroCount: s.nonZeroCount, level,
    share: part(s.shareNonZero, share),
    meanNonZero: part(s.meanNonZero, meanNonZero),
    mean: part(s.mean, mean),
    samples: { share, meanNonZero, mean },
  };
}

export interface PartComparison {
  before: number;
  after: number;
  /** Różnica = po − przed, z przedziałem normalnym (błędy obu grup dodane w kwadratach). */
  difference: number;
  standardError: number;
  lower: number;
  upper: number;
  /** Iloraz = po / przed. */
  ratio: number;
  /** ln(iloraz) — wkład tej części do zmiany średniej na skali logarytmów. */
  logRatio: number;
}

/**
 * Która część rozbicia zmieniła się po buildzie?
 *   średnia = odsetek × średnia niezerowych, więc ln(iloraz średnich) = ln(iloraz odsetków) + ln(iloraz średnich niezerowych)
 * — zmiana średniej rozkłada się DOKŁADNIE na sumę dwóch wkładów. Do tego różnice z przedziałami:
 *   błąd różnicy = √(błąd przed² + błąd po²) (grupy niezależne), przedział = różnica ± z × błąd.
 */
export function compareDecomposition(before: Numbers, after: Numbers, level = 0.95): { share: PartComparison; meanNonZero: PartComparison; mean: PartComparison; level: number } {
  checkLevel(level, 'compareDecomposition');
  const a = decompositionDelta(before, level);
  const b = decompositionDelta(after, level);
  const z = zFor(level);
  const compare = (x: PartInterval, y: PartInterval): PartComparison => {
    const difference = y.estimate - x.estimate;
    const se = Math.sqrt(x.standardError ** 2 + y.standardError ** 2);
    return { before: x.estimate, after: y.estimate, difference, standardError: se, lower: difference - z * se, upper: difference + z * se, ratio: y.estimate / x.estimate, logRatio: Math.log(y.estimate / x.estimate) };
  };
  return { share: compare(a.share, b.share), meanNonZero: compare(a.meanNonZero, b.meanNonZero), mean: compare(a.mean, b.mean), level };
}

export interface TwoPartTestResult {
  /** Część 1 — czy wartość > 0: dwa odsetki, test z (błąd wspólny), przedział różnicy (błędy osobne). */
  part1: { shareA: number; shareB: number; difference: number; z: number; pValue: number; lower: number; upper: number };
  /** Część 2 — ile, gdy > 0: test t Welcha na ln(wartość); iloraz średnich geometrycznych B / A z przedziałem. */
  part2: { meanLogA: number; meanLogB: number; difference: number; t: number; df: number; pValue: number; ratio: number; ratioLower: number; ratioUpper: number };
  /** Całość: średnie na gracza i ich iloraz. */
  combined: { meanA: number; meanB: number; ratio: number };
  level: number;
}

/**
 * Model dwuczęściowy (two-part / hurdle) dla dwóch grup:
 *   część 1: czy gracz zapłacił — porównanie odsetków testem z:
 *            z = (odsetek B − odsetek A) / √(p_wspólne × (1 − p_wspólne) × (1/n_A + 1/n_B)),
 *   część 2: ile zapłacił płacący — test t Welcha na logarytmach wartości > 0
 *            (logarytm „uspokaja" długi ogon; różnica średnich logarytmów = ln ilorazu średnich geometrycznych).
 * Wartości ujemne są niedozwolone (zakupy, czas). p-wartości dwustronne.
 * Zgodność: część 2 = scipy.stats.ttest_ind(ln a⁺, ln b⁺, equal_var=False).
 */
export function twoPartTest(a: Numbers, b: Numbers, level = 0.95): TwoPartTestResult {
  checkLevel(level, 'twoPartTest');
  const positiveLogs = (xs: Numbers, name: string): number[] => {
    const out: number[] = [];
    for (let i = 0; i < xs.length; i++) {
      if (xs[i] < 0) throw new Error(`twoPartTest: grupa ${name} ma wartość ujemną ${xs[i]}`);
      if (xs[i] > 0) out.push(Math.log(xs[i]));
    }
    return out;
  };
  const la = positiveLogs(a, 'A');
  const lb = positiveLogs(b, 'B');
  const nA = a.length;
  const nB = b.length;
  if (nA === 0 || nB === 0) throw new Error('twoPartTest: obie grupy muszą mieć dane');
  if (la.length < 2 || lb.length < 2) throw new Error('twoPartTest: każda grupa potrzebuje co najmniej 2 wartości > 0');
  const z = zFor(level);
  // część 1
  const pA = la.length / nA;
  const pB = lb.length / nB;
  const pooled = (la.length + lb.length) / (nA + nB);
  const sePooled = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  const zStat = (pB - pA) / sePooled;
  const seDiff = Math.sqrt((pA * (1 - pA)) / nA + (pB * (1 - pB)) / nB);
  // część 2 (Welch)
  const meanOf = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
  const mA = meanOf(la);
  const mB = meanOf(lb);
  const vA = sdOf(la) ** 2 / la.length;
  const vB = sdOf(lb) ** 2 / lb.length;
  const seLog = Math.sqrt(vA + vB);
  const t = (mB - mA) / seLog;
  // stopnie swobody Welcha–Satterthwaite'a = (vA + vB)² / (vA²/(nA⁺ − 1) + vB²/(nB⁺ − 1))
  const df = (vA + vB) ** 2 / ((vA * vA) / (la.length - 1) + (vB * vB) / (lb.length - 1));
  const tCrit = tQuantileUpper((1 - level) / 2, df);
  let sumA = 0;
  for (let i = 0; i < nA; i++) sumA += a[i];
  let sumB = 0;
  for (let i = 0; i < nB; i++) sumB += b[i];
  return {
    part1: { shareA: pA, shareB: pB, difference: pB - pA, z: zStat, pValue: 2 * normalSf(Math.abs(zStat)), lower: pB - pA - z * seDiff, upper: pB - pA + z * seDiff },
    part2: { meanLogA: mA, meanLogB: mB, difference: mB - mA, t, df, pValue: 2 * tSf(Math.abs(t), df), ratio: Math.exp(mB - mA), ratioLower: Math.exp(mB - mA - tCrit * seLog), ratioUpper: Math.exp(mB - mA + tCrit * seLog) },
    combined: { meanA: sumA / nA, meanB: sumB / nB, ratio: sumB / nB / (sumA / nA) },
    level,
  };
}

export interface TwoPartModelFit {
  /** Część 1: współczynniki regresji logistycznej „czy > 0" (pierwszy = przesunięcie). */
  hurdleCoefficients: Float64Array;
  /** Część 2: współczynniki regresji liniowej ln(wartość) dla wartości > 0 (pierwszy = przesunięcie). */
  amountCoefficients: Float64Array;
  /** Poprawka Duana = średnia e^reszta z części 2 (powrót ze skali logarytmów). */
  smearing: number;
  /** Dla każdego wiersza: szansa > 0, oczekiwana wartość gdy > 0, oczekiwana wartość = iloczyn. */
  probabilityPositive: Float64Array;
  expectedIfPositive: Float64Array;
  expected: Float64Array;
  /** Przewidywanie dla nowych wierszy (kolumny cech w tej samej kolejności). */
  predict(newColumns: readonly Numbers[]): { probabilityPositive: Float64Array; expectedIfPositive: Float64Array; expected: Float64Array };
}

/**
 * Model dwuczęściowy z cechami (np. sprzęt, staż):
 *   oczekiwany przychód = szansa, że gracz płaci × oczekiwana kwota płacącego,
 *   szansa płacenia: regresja logistyczna na wskaźniku (wartość > 0) — models.logisticRegression,
 *   kwota: regresja liniowa ln(wartość) na tych samych cechach, tylko wiersze > 0 — models.linearRegression,
 *   powrót ze skali logarytmów: e^(przewidywany ln) × średnia(e^reszta) (poprawka Duana; bez niej zaniżamy średnią).
 */
export function twoPartModel(columns: readonly Numbers[], values: Numbers): TwoPartModelFit {
  const n = values.length;
  const indicator = new Float64Array(n);
  const positiveRows: number[] = [];
  for (let i = 0; i < n; i++) {
    if (values[i] < 0) throw new Error(`twoPartModel: wartość ujemna ${values[i]} w wierszu ${i}`);
    if (values[i] > 0) {
      indicator[i] = 1;
      positiveRows.push(i);
    }
  }
  const hurdle = logisticRegression(columns, indicator);
  const logY = Float64Array.from(positiveRows, (i) => Math.log(values[i]));
  const amountColumns = columns.map((col) => Float64Array.from(positiveRows, (i) => col[i]));
  const amount = linearRegression(amountColumns, logY);
  let smearing = 0;
  for (let i = 0; i < amount.residuals.length; i++) smearing += Math.exp(amount.residuals[i]);
  smearing /= amount.residuals.length;
  const hurdleCoefficients = Float64Array.from(hurdle.coefficients);
  const amountCoefficients = Float64Array.from(amount.coefficients);
  const predict = (newColumns: readonly Numbers[]) => {
    const m = newColumns.length === 0 ? 0 : newColumns[0].length;
    const probabilityPositive = new Float64Array(m);
    const expectedIfPositive = new Float64Array(m);
    const expected = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      let eta = hurdleCoefficients[0];
      let logMean = amountCoefficients[0];
      for (let j = 0; j < newColumns.length; j++) {
        eta += hurdleCoefficients[j + 1] * newColumns[j][i];
        logMean += amountCoefficients[j + 1] * newColumns[j][i];
      }
      probabilityPositive[i] = 1 / (1 + Math.exp(-eta));
      expectedIfPositive[i] = Math.exp(logMean) * smearing;
      expected[i] = probabilityPositive[i] * expectedIfPositive[i];
    }
    return { probabilityPositive, expectedIfPositive, expected };
  };
  const own = predict(columns);
  return { hurdleCoefficients, amountCoefficients, smearing, ...own, predict };
}

// ═══════════════════════════════ Kohorty (14.7) ═══════════════════════════════

export interface CohortTable {
  /** Dni startu kohort, rosnąco (wiersze tabeli). */
  cohortDays: number[];
  /** Liczba graczy w każdej kohorcie. */
  sizes: number[];
  /** Ostatni dzień danych — komórki z dniem kalendarza > lastDay są jeszcze „w przyszłości" (NaN). */
  lastDay: number;
  /** Największy dzień od startu (kolumny 0…maxAge). */
  maxAge: number;
  /** Aktywni gracze: [kohorta][dzień od startu] (gracz liczony raz na dzień); NaN = nie widać jeszcze. */
  active: number[][];
  /** Retencja = aktywni / liczba graczy kohorty. */
  retention: number[][];
  /** Przychód z komórki (suma). */
  revenue: number[][];
  /** Przychód na gracza kohorty = przychód / liczba graczy kohorty. */
  revenuePerPlayer: number[][];
  /** Przychód narastająco na gracza (dni 0…wiek). */
  cumulativeRevenuePerPlayer: number[][];
  /** Dzień kalendarza komórki = dzień startu kohorty + dzień od startu. */
  calendarDay: number[][];
}

/**
 * Tabela kohort: wiersz = dzień pierwszej sesji (kohorta), kolumna = dzień od startu (0 = dzień startu).
 * Wejście:
 *   startDays[gracz]           — dzień startu każdego gracza (liczba całkowita, np. numer dnia),
 *   activityPlayer[i], activityDay[i] — wiersze aktywności: który gracz, w którym dniu KALENDARZA był aktywny,
 *   opts.revenue[i]            — przychód z wiersza aktywności (opcjonalnie; sumowany),
 *   opts.lastDay               — ostatni dzień danych (domyślnie największy dzień aktywności albo startu),
 *   opts.maxAge                — ile kolumn (domyślnie lastDay − najwcześniejszy start).
 * Gracz aktywny kilka razy jednego dnia liczy się raz. Aktywność przed startem albo po maxAge jest pomijana.
 *   retencja w komórce = liczba aktywnych tego dnia od startu / liczba graczy kohorty.
 */
export function cohortTable(startDays: Numbers, activityPlayer: Numbers, activityDay: Numbers, options: { revenue?: Numbers; lastDay?: number; maxAge?: number } = {}): CohortTable {
  if (activityPlayer.length !== activityDay.length) throw new Error('cohortTable: activityPlayer i activityDay muszą mieć tę samą długość');
  if (options.revenue && options.revenue.length !== activityDay.length) throw new Error('cohortTable: revenue musi mieć długość jak activityDay');
  const players = startDays.length;
  if (players === 0) throw new Error('cohortTable: brak graczy');
  let minStart = Infinity;
  let maxSeen = -Infinity;
  for (let i = 0; i < players; i++) {
    if (!Number.isInteger(startDays[i])) throw new Error(`cohortTable: dzień startu musi być całkowity (gracz ${i})`);
    minStart = Math.min(minStart, startDays[i]);
    maxSeen = Math.max(maxSeen, startDays[i]);
  }
  for (let i = 0; i < activityDay.length; i++) maxSeen = Math.max(maxSeen, activityDay[i]);
  const lastDay = options.lastDay ?? maxSeen;
  const maxAge = options.maxAge ?? lastDay - minStart;
  const cohortDays = Array.from(new Set(Array.from(startDays))).sort((x, y) => x - y);
  const rowOf = new Map<number, number>();
  cohortDays.forEach((d, r) => rowOf.set(d, r));
  const sizes = new Array(cohortDays.length).fill(0);
  for (let i = 0; i < players; i++) sizes[rowOf.get(startDays[i])!]++;
  const columns = maxAge + 1;
  const activeCount = cohortDays.map(() => new Array(columns).fill(0));
  const revenueSum = cohortDays.map(() => new Array(columns).fill(0));
  const seen = new Set<number>(); // gracz × dzień od startu, żeby liczyć gracza raz na dzień
  for (let i = 0; i < activityPlayer.length; i++) {
    const player = activityPlayer[i];
    if (!(Number.isInteger(player) && player >= 0 && player < players)) throw new Error(`cohortTable: zły numer gracza ${player} w wierszu ${i}`);
    const age = activityDay[i] - startDays[player];
    if (age < 0 || age > maxAge || activityDay[i] > lastDay) continue;
    const row = rowOf.get(startDays[player])!;
    if (options.revenue) revenueSum[row][age] += options.revenue[i];
    const key = player * columns + age;
    if (!seen.has(key)) {
      seen.add(key);
      activeCount[row][age]++;
    }
  }
  const active: number[][] = [];
  const retention: number[][] = [];
  const revenue: number[][] = [];
  const revenuePerPlayer: number[][] = [];
  const cumulativeRevenuePerPlayer: number[][] = [];
  const calendarDay: number[][] = [];
  for (let r = 0; r < cohortDays.length; r++) {
    const aRow: number[] = [];
    const retRow: number[] = [];
    const revRow: number[] = [];
    const rppRow: number[] = [];
    const cumRow: number[] = [];
    const calRow: number[] = [];
    let cumulative = 0;
    for (let age = 0; age < columns; age++) {
      const day = cohortDays[r] + age;
      calRow.push(day);
      if (day > lastDay) {
        aRow.push(NaN); retRow.push(NaN); revRow.push(NaN); rppRow.push(NaN); cumRow.push(NaN);
        continue;
      }
      aRow.push(activeCount[r][age]);
      retRow.push(activeCount[r][age] / sizes[r]);
      revRow.push(revenueSum[r][age]);
      rppRow.push(revenueSum[r][age] / sizes[r]);
      cumulative += revenueSum[r][age] / sizes[r];
      cumRow.push(cumulative);
    }
    active.push(aRow); retention.push(retRow); revenue.push(revRow); revenuePerPlayer.push(rppRow); cumulativeRevenuePerPlayer.push(cumRow); calendarDay.push(calRow);
  }
  return { cohortDays, sizes, lastDay, maxAge, active, retention, revenue, revenuePerPlayer, cumulativeRevenuePerPlayer, calendarDay };
}

/**
 * Średnia krzywa retencji: dla każdego dnia od startu
 *   retencja = suma aktywnych we wszystkich WIDOCZNYCH komórkach / suma graczy tych kohort
 * (młode kohorty jeszcze nie doszły do dalekich dni — pomijamy je zamiast liczyć jako zero).
 */
export function averageRetention(table: CohortTable): { ages: number[]; retention: number[]; playersAtRisk: number[] } {
  const ages: number[] = [];
  const retention: number[] = [];
  const playersAtRisk: number[] = [];
  for (let age = 0; age <= table.maxAge; age++) {
    let activeSum = 0;
    let sizeSum = 0;
    for (let r = 0; r < table.cohortDays.length; r++) {
      if (Number.isNaN(table.active[r][age])) continue;
      activeSum += table.active[r][age];
      sizeSum += table.sizes[r];
    }
    ages.push(age);
    retention.push(sizeSum === 0 ? NaN : activeSum / sizeSum);
    playersAtRisk.push(sizeSum);
  }
  return { ages, retention, playersAtRisk };
}

export type CohortMetric = 'retention' | 'revenuePerPlayer';

/**
 * Przekątne tabeli kohort: komórki z tym samym DNIEM KALENDARZA (dzień startu + dzień od startu).
 * Efekt kalendarza (święto, zły build) dotyka całej przekątnej naraz; gorsza kohorta — całego wiersza.
 */
export function cohortDiagonals(table: CohortTable, metric: CohortMetric = 'retention'): { day: number; cells: { cohort: number; age: number; value: number }[] }[] {
  const byDay = new Map<number, { cohort: number; age: number; value: number }[]>();
  for (let r = 0; r < table.cohortDays.length; r++) {
    for (let age = 0; age <= table.maxAge; age++) {
      const value = table[metric][r][age];
      if (Number.isNaN(value)) continue;
      const day = table.calendarDay[r][age];
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day)!.push({ cohort: r, age, value });
    }
  }
  return Array.from(byDay.keys()).sort((a, b) => a - b).map((day) => ({ day, cells: byDay.get(day)! }));
}

export interface CohortEffects {
  /** Średnia wartość dla każdego dnia od startu (ważona liczbą graczy kohort, tylko widoczne komórki). */
  ageCurve: number[];
  /** Wskaźnik komórki = wartość / średnia dla jej dnia od startu (1 = typowo, 0,8 = o 20% gorzej). */
  cellIndex: number[][];
  /** Wskaźnik kohorty = średnia wskaźników komórek w wierszu (dni od startu ≥ minAge). */
  cohortIndex: number[];
  /** Dni kalendarza i ich wskaźnik = średnia wskaźników komórek na przekątnej. */
  calendarDays: number[];
  calendarIndex: number[];
}

/**
 * Efekt kohorty kontra efekt kalendarza (prosty rozkład mnożnikowy):
 *   1. średnia krzywa: dla każdego dnia od startu — suma (wartość × liczba graczy) / suma liczby graczy,
 *   2. wskaźnik komórki = wartość komórki / średnia krzywa w tym dniu od startu,
 *   3. wskaźnik kohorty = średnia wskaźników w wierszu, wskaźnik dnia kalendarza = średnia wskaźników na przekątnej.
 * Gorsza kohorta: niski wskaźnik CAŁEGO wiersza. Zły dzień: niski wskaźnik jednej przekątnej we wszystkich kohortach.
 * Dzień 0 domyślnie pomijamy (minAge = 1), bo retencja dnia startu to zawsze 1.
 */
export function cohortEffects(table: CohortTable, metric: CohortMetric = 'retention', minAge = 1): CohortEffects {
  const values = table[metric];
  const rows = table.cohortDays.length;
  const ageCurve: number[] = [];
  for (let age = 0; age <= table.maxAge; age++) {
    let weighted = 0;
    let weight = 0;
    for (let r = 0; r < rows; r++) {
      if (Number.isNaN(values[r][age])) continue;
      weighted += values[r][age] * table.sizes[r];
      weight += table.sizes[r];
    }
    ageCurve.push(weight === 0 ? NaN : weighted / weight);
  }
  const cellIndex = values.map((row) => row.map((v, age) => (Number.isNaN(v) || !(ageCurve[age] > 0) ? NaN : v / ageCurve[age])));
  const meanOfFinite = (xs: number[]) => {
    const ok = xs.filter((v) => Number.isFinite(v));
    return ok.length === 0 ? NaN : ok.reduce((s, v) => s + v, 0) / ok.length;
  };
  const cohortIndex = cellIndex.map((row) => meanOfFinite(row.filter((_, age) => age >= minAge)));
  const byDay = new Map<number, number[]>();
  for (let r = 0; r < rows; r++) for (let age = minAge; age <= table.maxAge; age++) {
    const v = cellIndex[r][age];
    if (!Number.isFinite(v)) continue;
    const day = table.calendarDay[r][age];
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push(v);
  }
  const calendarDays = Array.from(byDay.keys()).sort((a, b) => a - b);
  const calendarIndex = calendarDays.map((d) => meanOfFinite(byDay.get(d)!));
  return { ageCurve, cellIndex, cohortIndex, calendarDays, calendarIndex };
}

// ═══════════════════════════════ Wartość gracza w czasie (14.8) ═══════════════════════════════

export type RetentionModel = 'power' | 'exponential';

export interface RetentionCurveFit {
  model: RetentionModel;
  /** Poziom: retencja w dniu 1 (potęgowa) albo „w dniu 0" krzywej (wykładnicza). */
  a: number;
  /** Tempo spadku: wykładnik (potęgowa) albo tempo dzienne (wykładnicza). */
  b: number;
  /** Ile punktów weszło do dopasowania (retencja > 0). */
  pointsUsed: number;
  /** Retencja z krzywej w dniu `age` (dla potęgowej age ≥ 1). */
  predict(age: number): number;
}

/**
 * Dopasowanie krzywej retencji metodą najmniejszych kwadratów na logarytmach:
 *   potęgowa:    retencja = a × dzień^(−b)  ⇔  ln retencja = ln a − b × ln dzień,
 *   wykładnicza: retencja = a × e^(−b × dzień)  ⇔  ln retencja = ln a − b × dzień.
 * Obie to prosta na odpowiednim wykresie, więc wystarczy (ważona) regresja liniowa.
 * Wagi (np. liczba graczy, których komórka dotyczy) — opcjonalnie. Punkty z retencją ≤ 0 albo NaN pomijamy.
 * Potęgowa zwykle lepiej pasuje do gier (szybki spadek na początku, długi ogon).
 */
export function fitRetentionCurve(ages: Numbers, retention: Numbers, model: RetentionModel, weights?: Numbers): RetentionCurveFit {
  if (ages.length !== retention.length) throw new Error('fitRetentionCurve: ages i retention muszą mieć tę samą długość');
  const xs: number[] = [];
  const ys: number[] = [];
  const ws: number[] = [];
  for (let i = 0; i < ages.length; i++) {
    const r = retention[i];
    const w = weights ? weights[i] : 1;
    if (!(r > 0) || !(w > 0)) continue;
    if (model === 'power' && !(ages[i] >= 1)) {
      if (ages[i] === 0) continue; // dzień 0 nie ma logarytmu — pomijamy go po cichu
      throw new Error(`fitRetentionCurve: model potęgowy wymaga dni ≥ 1, dostałem ${ages[i]}`);
    }
    xs.push(model === 'power' ? Math.log(ages[i]) : ages[i]);
    ys.push(Math.log(r));
    ws.push(w);
  }
  if (xs.length < 2) throw new Error('fitRetentionCurve: potrzeba co najmniej 2 punktów z retencją > 0');
  // ważona prosta: nachylenie = Σ w (x − x̄)(y − ȳ) / Σ w (x − x̄)²
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < xs.length; i++) {
    sw += ws[i];
    sx += ws[i] * xs[i];
    sy += ws[i] * ys[i];
  }
  const mx = sx / sw;
  const my = sy / sw;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += ws[i] * (xs[i] - mx) * (ys[i] - my);
    sxx += ws[i] * (xs[i] - mx) ** 2;
  }
  if (!(sxx > 0)) throw new Error('fitRetentionCurve: wszystkie punkty w tym samym dniu');
  const slope = sxy / sxx;
  const a = Math.exp(my - slope * mx);
  const b = -slope;
  const predict = model === 'power'
    ? (age: number) => a * Math.pow(age, -b)
    : (age: number) => a * Math.exp(-b * age);
  return { model, a, b, pointsUsed: xs.length, predict };
}

/**
 * Wartość gracza w czasie (lifetime value, LTV) do horyzontu `horizon` dni (dni 0 … horyzont − 1):
 *   wartość = suma po dniach (szansa, że gracz jeszcze gra × średni przychód aktywnego gracza tego dnia).
 * `retentionAt(dzień)` — np. fit.predict; retencja dnia 0 = 1, pozostałe obcięte do przedziału 0…1.
 * `revenuePerActive` — jedna liczba albo tablica na każdy dzień.
 */
export function lifetimeValue(retentionAt: (age: number) => number, revenuePerActive: number | Numbers, horizon: number): { value: number; cumulative: Float64Array; retention: Float64Array } {
  if (!(Number.isInteger(horizon) && horizon >= 1)) throw new Error(`lifetimeValue: horyzont musi być liczbą całkowitą ≥ 1, dostałem ${horizon}`);
  const cumulative = new Float64Array(horizon);
  const retention = new Float64Array(horizon);
  let value = 0;
  for (let age = 0; age < horizon; age++) {
    const r = age === 0 ? 1 : Math.min(1, Math.max(0, retentionAt(age)));
    const revenue = typeof revenuePerActive === 'number' ? revenuePerActive : revenuePerActive[age];
    if (revenue === undefined) throw new Error(`lifetimeValue: brak przychodu dla dnia ${age}`);
    retention[age] = r;
    value += r * revenue;
    cumulative[age] = value;
  }
  return { value, cumulative, retention };
}

/**
 * Retencja z danych pojedynczych graczy z uwzględnieniem ucięcia (młode kohorty widać krócej):
 *   gracze „w grze" dnia t = ci, których obserwujemy co najmniej do dnia t (observedUntil ≥ t),
 *   retencja dnia t = liczba aktywnych dnia t spośród nich / ich liczba.
 * activeAges[gracz] — dni od startu, w których gracz był aktywny (powtórzenia liczone raz).
 */
export function retentionFromPlayers(activeAges: readonly Numbers[], observedUntil: Numbers, maxAge: number): { ages: number[]; retention: number[]; atRisk: number[]; active: number[] } {
  if (activeAges.length !== observedUntil.length) throw new Error('retentionFromPlayers: activeAges i observedUntil muszą mieć tę samą długość');
  const atRisk = new Array(maxAge + 1).fill(0);
  const active = new Array(maxAge + 1).fill(0);
  const unique = uniqueAges(activeAges);
  for (let p = 0; p < activeAges.length; p++) addPlayer(unique[p], observedUntil[p], maxAge, atRisk, active);
  const ages = atRisk.map((_, t) => t);
  return { ages, retention: atRisk.map((n, t) => (n === 0 ? NaN : active[t] / n)), atRisk, active };
}

/** Dni aktywności każdego gracza bez powtórzeń, rosnąco (robione raz, żeby bootstrap nie musiał tego powtarzać). */
function uniqueAges(activeAges: readonly Numbers[]): Int32Array[] {
  return activeAges.map((ages) => Int32Array.from(new Set(Array.from(ages))).sort());
}

/** Dolicza jednego gracza do liczników „w grze" i „aktywny" (dni `ages` już bez powtórzeń). */
function addPlayer(ages: Int32Array, until: number, maxAge: number, atRisk: number[], active: number[]): void {
  const last = Math.min(maxAge, until);
  for (let t = 0; t <= last; t++) atRisk[t]++;
  for (let i = 0; i < ages.length; i++) {
    const t = ages[i];
    if (t >= 0 && t <= last) active[t]++;
  }
}

export interface PlayerLtvData {
  /** Dni od startu, w których gracz był aktywny. */
  activeAges: readonly Numbers[];
  /** Do którego dnia od startu gracza obserwujemy (ostatni dzień danych − dzień startu). */
  observedUntil: Numbers;
  /** Przychód gracza w obserwowanym okresie (suma). */
  revenue: Numbers;
}

export interface LtvOptions {
  model: RetentionModel;
  /** Horyzont w dniach (np. 90). */
  horizon: number;
  /** Od którego dnia dopasowujemy krzywą (domyślnie 1). */
  fitFromAge?: number;
  /** Do którego dnia (domyślnie: najdalszy dzień z co najmniej `minAtRisk` graczami). */
  fitToAge?: number;
  /** Minimalna liczba obserwowanych graczy, żeby dzień wszedł do dopasowania (domyślnie 20). */
  minAtRisk?: number;
}

export interface LtvEstimate {
  value: number;
  cumulative: Float64Array;
  retention: Float64Array;
  /** Średni przychód aktywnego gracza = suma przychodu / liczba aktywnych dni graczy. */
  revenuePerActiveDay: number;
  curve: RetentionCurveFit;
  observedRetention: number[];
  atRisk: number[];
}

/** Rdzeń LTV dla liczników (wspólny dla oszacowania i bootstrapu). */
function ltvFromCounts(atRisk: number[], active: number[], revenueTotal: number, activeDays: number, options: LtvOptions): LtvEstimate {
  const fitFrom = options.fitFromAge ?? 1;
  const minAtRisk = options.minAtRisk ?? 20;
  let fitTo = options.fitToAge ?? -1;
  if (fitTo < 0) for (let t = atRisk.length - 1; t >= 0; t--) if (atRisk[t] >= minAtRisk) {
    fitTo = t;
    break;
  }
  const ages: number[] = [];
  const ret: number[] = [];
  const w: number[] = [];
  for (let t = fitFrom; t <= Math.min(fitTo, atRisk.length - 1); t++) {
    if (atRisk[t] < minAtRisk) continue;
    ages.push(t);
    ret.push(active[t] / atRisk[t]);
    w.push(atRisk[t]);
  }
  const curve = fitRetentionCurve(ages, ret, options.model, w);
  const revenuePerActiveDay = activeDays === 0 ? 0 : revenueTotal / activeDays;
  const { value, cumulative, retention } = lifetimeValue(curve.predict, revenuePerActiveDay, options.horizon);
  return { value, cumulative, retention, revenuePerActiveDay, curve, observedRetention: atRisk.map((n, t) => (n === 0 ? NaN : active[t] / n)), atRisk };
}

function countActiveDays(active: number[]): number {
  return active.reduce((s, v) => s + v, 0);
}

/**
 * LTV z danych graczy:
 *   1. retencja z uwzględnieniem uciętych kohort (retentionFromPlayers),
 *   2. dopasowanie krzywej (ważone liczbą obserwowanych graczy) w dniach fitFromAge…fitToAge,
 *   3. średni przychód aktywnego gracza = suma przychodu / suma aktywnych dni (obserwowanych),
 *   4. LTV = suma po dniach 0…horyzont − 1 (retencja z krzywej × przychód aktywnego) — także poza zakresem danych.
 */
export function lifetimeValueFromPlayers(data: PlayerLtvData, options: LtvOptions): LtvEstimate {
  const n = data.activeAges.length;
  if (data.observedUntil.length !== n || data.revenue.length !== n) throw new Error('lifetimeValueFromPlayers: tablice danych muszą mieć tę samą długość');
  let maxAge = 0;
  for (let i = 0; i < n; i++) maxAge = Math.max(maxAge, data.observedUntil[i]);
  const { atRisk, active } = retentionFromPlayers(data.activeAges, data.observedUntil, maxAge);
  let revenueTotal = 0;
  for (let i = 0; i < n; i++) revenueTotal += data.revenue[i];
  return ltvFromCounts(atRisk, active, revenueTotal, countActiveDays(active), options);
}

/**
 * LTV z przedziałem bootstrapowym: losujemy GRACZY ze zwracaniem, dla każdej próby liczymy LTV od nowa
 * (retencja → krzywa → przedłużenie). Pas dla każdego dnia (cumulativeLower/Upper) pokazuje,
 * jak niepewność rośnie z horyzontem — dalej od danych krzywa jest coraz mniej pewna.
 */
export function bootstrapLifetimeValue(data: PlayerLtvData, options: LtvOptions & { resamples?: number; level?: number }, rng: Rng): LtvEstimate & { lower: number; upper: number; level: number; samples: Float64Array; cumulativeLower: Float64Array; cumulativeUpper: Float64Array } {
  const resamples = options.resamples ?? 500;
  const level = options.level ?? 0.95;
  checkLevel(level, 'bootstrapLifetimeValue');
  const estimate = lifetimeValueFromPlayers(data, options);
  const n = data.activeAges.length;
  const maxAge = estimate.atRisk.length - 1;
  const samples = new Float64Array(resamples);
  const perDay = Array.from({ length: options.horizon }, () => new Float64Array(resamples));
  const atRisk = new Array(maxAge + 1);
  const active = new Array(maxAge + 1);
  const unique = uniqueAges(data.activeAges);
  for (let b = 0; b < resamples; b++) {
    atRisk.fill(0);
    active.fill(0);
    let revenueTotal = 0;
    for (let i = 0; i < n; i++) {
      const p = rng.int(0, n - 1);
      addPlayer(unique[p], data.observedUntil[p], maxAge, atRisk, active);
      revenueTotal += data.revenue[p];
    }
    try {
      const r = ltvFromCounts(atRisk, active, revenueTotal, countActiveDays(active), options);
      samples[b] = r.value;
      for (let t = 0; t < options.horizon; t++) perDay[t][b] = r.cumulative[t];
    } catch {
      samples[b] = NaN;
      for (let t = 0; t < options.horizon; t++) perDay[t][b] = NaN;
    }
  }
  const [lower, upper] = percentileInterval(samples, level);
  const cumulativeLower = new Float64Array(options.horizon);
  const cumulativeUpper = new Float64Array(options.horizon);
  for (let t = 0; t < options.horizon; t++) [cumulativeLower[t], cumulativeUpper[t]] = percentileInterval(perDay[t], level);
  return { ...estimate, lower, upper, level, samples, cumulativeLower, cumulativeUpper };
}

// ═══════════════════════════════ Empiryczny Bayes (14.9) ═══════════════════════════════

/** Górna granica siły rozkładu wstępnego α + β (brak różnic między grupami → całkowite ściągnięcie). */
const MAX_PRIOR_STRENGTH = 1e8;

export interface BetaPrior {
  alpha: number;
  beta: number;
  /** Średnia rozkładu wstępnego = α / (α + β) — „średnia wszystkich", do której ściągamy. */
  mean: number;
  /** Siła = α + β: „ile sesji jest wart rozkład wstępny". */
  strength: number;
  method: 'mle' | 'moments' | 'given';
}

function checkCounts(successes: Numbers, trials: Numbers, where: string): void {
  if (successes.length !== trials.length) throw new Error(`${where}: successes i trials muszą mieć tę samą długość`);
  if (successes.length === 0) throw new Error(`${where}: brak grup`);
  for (let i = 0; i < trials.length; i++) {
    if (!(trials[i] >= 1) || !(successes[i] >= 0 && successes[i] <= trials[i])) throw new Error(`${where}: zła grupa ${i}: ${successes[i]} z ${trials[i]}`);
  }
}

/**
 * Log-wiarygodność beta–dwumianowa: każda grupa ma własny prawdziwy odsetek z rozkładu beta(α, β),
 * a liczba sukcesów jest dwumianowa przy tym odsetku. Dla jednej grupy:
 *   ln szansy = ln(n po k) + ln B(k + α, n − k + β) − ln B(α, β);  wynik = suma po grupach.
 * Zgodne z scipy.stats.betabinom(n, α, β).logpmf(k).
 */
export function betaBinomialLogLikelihood(successes: Numbers, trials: Numbers, alpha: number, beta: number): number {
  if (!(alpha > 0 && beta > 0)) return -Infinity;
  const base = logBeta(alpha, beta);
  let total = 0;
  for (let i = 0; i < successes.length; i++) {
    const k = successes[i];
    const n = trials[i];
    total += logChoose(n, k) + logBeta(k + alpha, n - k + beta) - base;
  }
  return total;
}

/**
 * Rozkład wstępny beta oszacowany z danych wszystkich grup (stąd „empiryczny" Bayes).
 * 'moments' (słownie):
 *   średnia = średnia odsetków grup, rozrzut = wariancja odsetków grup (n − 1),
 *   szum losowy = średnia × (1 − średnia) × średnia(1 / liczba sesji),
 *   rozrzut prawdziwych odsetków = rozrzut − szum (jeśli ≤ 0: grupy nie różnią się ponad szum),
 *   siła α + β = średnia × (1 − średnia) / rozrzut prawdziwych − 1,  α = średnia × siła, β = (1 − średnia) × siła.
 * 'mle' (domyślnie): α i β maksymalizujące log-wiarygodność beta–dwumianową (sympleks po ln średniej-szansach i ln sile).
 */
export function estimateBetaPrior(successes: Numbers, trials: Numbers, method: 'mle' | 'moments' = 'mle'): BetaPrior {
  checkCounts(successes, trials, 'estimateBetaPrior');
  const g = successes.length;
  let totalK = 0;
  let totalN = 0;
  for (let i = 0; i < g; i++) {
    totalK += successes[i];
    totalN += trials[i];
  }
  const rates = Array.from({ length: g }, (_, i) => successes[i] / trials[i]);
  const meanRate = rates.reduce((s, v) => s + v, 0) / g;
  const fromMeanStrength = (mean: number, strength: number, m: BetaPrior['method']): BetaPrior => ({ alpha: mean * strength, beta: (1 - mean) * strength, mean, strength, method: m });
  if (method === 'moments') {
    if (meanRate <= 0 || meanRate >= 1) throw new Error('estimateBetaPrior: wszystkie odsetki są 0 albo wszystkie 1 — rozkład wstępny nie istnieje');
    const rateVariance = g > 1 ? rates.reduce((s, v) => s + (v - meanRate) ** 2, 0) / (g - 1) : 0;
    let meanInverseN = 0;
    for (let i = 0; i < g; i++) meanInverseN += 1 / trials[i] / g;
    const noise = meanRate * (1 - meanRate) * meanInverseN;
    const trueVariance = rateVariance - noise;
    const strength = trueVariance > 0 ? Math.min(MAX_PRIOR_STRENGTH, Math.max(1e-6, (meanRate * (1 - meanRate)) / trueVariance - 1)) : MAX_PRIOR_STRENGTH;
    return fromMeanStrength(meanRate, strength, 'moments');
  }
  const pooled = totalK / totalN;
  if (pooled <= 0 || pooled >= 1) throw new Error('estimateBetaPrior: wszystkie odsetki są 0 albo wszystkie 1 — rozkład wstępny nie istnieje');
  // parametry: logit średniej i ln siły (bez ograniczeń); siłę przycinamy do MAX_PRIOR_STRENGTH
  const unpack = (p: number[]) => {
    const mean = 1 / (1 + Math.exp(-p[0]));
    const strength = Math.exp(Math.min(p[1], Math.log(MAX_PRIOR_STRENGTH)));
    return { mean, strength };
  };
  const negLogLik = (p: number[]) => {
    const { mean, strength } = unpack(p);
    const ll = betaBinomialLogLikelihood(successes, trials, mean * strength, (1 - mean) * strength);
    return Number.isFinite(ll) ? -ll : Infinity;
  };
  // start: średnia łączna, siła z metody momentów (jeśli się da), inaczej 10
  let startStrength = 10;
  if (meanRate > 0 && meanRate < 1) startStrength = Math.min(1e6, estimateBetaPrior(successes, trials, 'moments').strength);
  const best = minimizeNelderMead(negLogLik, [Math.log(pooled / (1 - pooled)), Math.log(startStrength)], [0.2, 0.5]);
  const { mean, strength } = unpack(best.point);
  return fromMeanStrength(mean, strength, 'mle');
}

export interface ShrunkRate {
  successes: number;
  trials: number;
  /** Surowy odsetek grupy = sukcesy / sesje. */
  rawRate: number;
  /** Waga grupy = sesje / (sesje + siła rozkładu wstępnego) — rośnie z liczbą sesji. */
  weight: number;
  /** Odsetek ściągnięty = (sukcesy + α) / (sesje + α + β) = waga × surowy + (1 − waga) × średnia wstępna. */
  shrunkRate: number;
  /** Przedział wiarygodny z rozkładu beta(sukcesy + α, porażki + β). */
  lower: number;
  upper: number;
}

/**
 * Ściąganie odsetków do średniej (empiryczny Bayes, beta–dwumianowy):
 *   wynik ściągnięty = waga × wynik grupy + (1 − waga) × średnia wszystkich,
 *   waga = liczba sesji grupy / (liczba sesji grupy + siła rozkładu wstępnego).
 * Mała grupa (20 sesji) jest ściągana mocno, duża (20 000) prawie wcale.
 * opts.prior — gotowy rozkład wstępny (np. z innych danych); domyślnie estimateBetaPrior(…, opts.method).
 */
export function shrinkRates(successes: Numbers, trials: Numbers, options: { prior?: { alpha: number; beta: number }; method?: 'mle' | 'moments'; level?: number } = {}): { prior: BetaPrior; groups: ShrunkRate[] } {
  checkCounts(successes, trials, 'shrinkRates');
  const level = options.level ?? 0.95;
  checkLevel(level, 'shrinkRates');
  const prior: BetaPrior = options.prior
    ? { alpha: options.prior.alpha, beta: options.prior.beta, mean: options.prior.alpha / (options.prior.alpha + options.prior.beta), strength: options.prior.alpha + options.prior.beta, method: 'given' }
    : estimateBetaPrior(successes, trials, options.method ?? 'mle');
  const tail = (1 - level) / 2;
  const groups: ShrunkRate[] = [];
  for (let i = 0; i < successes.length; i++) {
    const k = successes[i];
    const n = trials[i];
    const weight = n / (n + prior.strength);
    const posterior = betaDist(k + prior.alpha, n - k + prior.beta);
    groups.push({ successes: k, trials: n, rawRate: k / n, weight, shrunkRate: (k + prior.alpha) / (n + prior.strength), lower: posterior.quantile(tail), upper: posterior.quantileUpper(tail) });
  }
  return { prior, groups };
}

export interface NormalPrior {
  /** Średnia wszystkich (do niej ściągamy). */
  mean: number;
  /** Rozrzut PRAWDZIWYCH średnich grup (wariancja τ²) — po odjęciu szumu z błędów standardowych. */
  variance: number;
  sd: number;
  method: 'mle' | 'moments' | 'given';
}

function checkMeans(means: Numbers, ses: Numbers, where: string): void {
  if (means.length !== ses.length) throw new Error(`${where}: means i standardErrors muszą mieć tę samą długość`);
  if (means.length === 0) throw new Error(`${where}: brak grup`);
  for (let i = 0; i < ses.length; i++) if (!(ses[i] > 0)) throw new Error(`${where}: błąd standardowy grupy ${i} musi być dodatni`);
}

/** Średnia ważona wagami 1 / (błąd² + τ²) — najlepsza średnia wszystkich przy danym τ². */
function precisionWeightedMean(means: Numbers, ses: Numbers, tau2: number): number {
  let sw = 0;
  let swy = 0;
  for (let i = 0; i < means.length; i++) {
    const w = 1 / (ses[i] * ses[i] + tau2);
    sw += w;
    swy += w * means[i];
  }
  return swy / sw;
}

/**
 * Rozkład wstępny normalny dla średnich grup: prawdziwe średnie ~ normalny(średnia, τ²),
 * zaobserwowana średnia grupy = prawdziwa + szum o odchyleniu = błąd standardowy grupy.
 * 'moments' (DerSimonian–Laird, jak w metaanalizie):
 *   wagi w = 1 / błąd², średnia stała = Σ w × y / Σ w, Q = Σ w × (y − średnia stała)²,
 *   τ² = max(0, (Q − (liczba grup − 1)) / (Σ w − Σ w² / Σ w)).
 * 'mle': τ² maksymalizujące wiarygodność brzegową −½ Σ [ln(błąd² + τ²) + (y − średnia)² / (błąd² + τ²)].
 * W obu: średnia = Σ y / (błąd² + τ²) / Σ 1 / (błąd² + τ²).
 */
export function estimateNormalPrior(means: Numbers, standardErrors: Numbers, method: 'mle' | 'moments' = 'moments'): NormalPrior {
  checkMeans(means, standardErrors, 'estimateNormalPrior');
  const g = means.length;
  let tau2: number;
  if (method === 'moments') {
    let sw = 0;
    let sw2 = 0;
    for (let i = 0; i < g; i++) {
      const w = 1 / standardErrors[i] ** 2;
      sw += w;
      sw2 += w * w;
    }
    const fixed = precisionWeightedMean(means, standardErrors, 0);
    let q = 0;
    for (let i = 0; i < g; i++) q += (means[i] - fixed) ** 2 / standardErrors[i] ** 2;
    tau2 = g > 1 ? Math.max(0, (q - (g - 1)) / (sw - sw2 / sw)) : 0;
  } else {
    const negLogLik = (tau: number) => {
      const t2 = tau * tau;
      const mu = precisionWeightedMean(means, standardErrors, t2);
      let s = 0;
      for (let i = 0; i < g; i++) {
        const v = standardErrors[i] ** 2 + t2;
        s += Math.log(v) + (means[i] - mu) ** 2 / v;
      }
      return 0.5 * s;
    };
    let lo = Infinity;
    let hi = -Infinity;
    let maxSe = 0;
    for (let i = 0; i < g; i++) {
      lo = Math.min(lo, means[i]);
      hi = Math.max(hi, means[i]);
      maxSe = Math.max(maxSe, standardErrors[i]);
    }
    const best = minimizeScalar(negLogLik, 0, Math.max(hi - lo, maxSe) * 2, 80);
    tau2 = best.x * best.x;
    if (negLogLik(0) <= best.value) tau2 = 0;
  }
  const mean = precisionWeightedMean(means, standardErrors, tau2);
  return { mean, variance: tau2, sd: Math.sqrt(tau2), method };
}

export interface ShrunkMean {
  mean: number;
  standardError: number;
  /** Waga = τ² / (τ² + błąd²): duża grupa (mały błąd) → waga bliska 1. */
  weight: number;
  /** Średnia ściągnięta = waga × średnia grupy + (1 − waga) × średnia wszystkich. */
  shrunkMean: number;
  /** Odchylenie po ściągnięciu = √(waga × błąd²). */
  posteriorSd: number;
  lower: number;
  upper: number;
}

/**
 * Ściąganie średnich grup do średniej wszystkich (empiryczny Bayes, normalny–normalny):
 *   waga = rozrzut prawdziwych średnich / (rozrzut prawdziwych średnich + błąd grupy²),
 *   średnia ściągnięta = waga × średnia grupy + (1 − waga) × średnia wszystkich.
 * Przedział: średnia ściągnięta ± z × √(waga × błąd²) (ignoruje niepewność samego rozkładu wstępnego).
 */
export function shrinkMeans(means: Numbers, standardErrors: Numbers, options: { prior?: { mean: number; variance: number }; method?: 'mle' | 'moments'; level?: number } = {}): { prior: NormalPrior; groups: ShrunkMean[] } {
  checkMeans(means, standardErrors, 'shrinkMeans');
  const level = options.level ?? 0.95;
  checkLevel(level, 'shrinkMeans');
  const prior: NormalPrior = options.prior
    ? { mean: options.prior.mean, variance: options.prior.variance, sd: Math.sqrt(options.prior.variance), method: 'given' }
    : estimateNormalPrior(means, standardErrors, options.method ?? 'moments');
  const z = zFor(level);
  const groups: ShrunkMean[] = [];
  for (let i = 0; i < means.length; i++) {
    const se2 = standardErrors[i] ** 2;
    const weight = prior.variance / (prior.variance + se2);
    const shrunkMean = weight * means[i] + (1 - weight) * prior.mean;
    const posteriorSd = Math.sqrt(weight * se2);
    groups.push({ mean: means[i], standardError: standardErrors[i], weight, shrunkMean, posteriorSd, lower: shrunkMean - z * posteriorSd, upper: shrunkMean + z * posteriorSd });
  }
  return { prior, groups };
}

/**
 * Granice wykresu lejka (funnel plot) dla odsetków: jaki zakres wyników daje SAM PRZYPADEK przy danej liczbie sesji,
 * gdy prawdziwy odsetek wszędzie = center.
 *   normalne: center ± z × √(center × (1 − center) / liczba sesji),  obcięte do 0…1,
 *   dokładne (exact = true): kwantyle rozkładu dwumianowego (scipy binom.ppf) podzielone przez liczbę sesji.
 * Grupy poza lejkiem są podejrzane; najlepsze i najgorsze wyniki prawie zawsze leżą w wąskiej części — przy małych grupach.
 */
export function funnelLimitsProportion(center: number, trials: Numbers, level = 0.95, exact = false): { trials: number; lower: number; upper: number }[] {
  checkLevel(level, 'funnelLimitsProportion');
  if (!(center >= 0 && center <= 1)) throw new Error('funnelLimitsProportion: środek musi być odsetkiem 0…1');
  const z = zFor(level);
  const tail = (1 - level) / 2;
  const out: { trials: number; lower: number; upper: number }[] = [];
  for (let i = 0; i < trials.length; i++) {
    const n = trials[i];
    if (exact) {
      const d = binomialDist(n, center);
      out.push({ trials: n, lower: d.quantile(tail) / n, upper: d.quantile(1 - tail) / n });
    } else {
      const half = z * Math.sqrt((center * (1 - center)) / n);
      out.push({ trials: n, lower: Math.max(0, center - half), upper: Math.min(1, center + half) });
    }
  }
  return out;
}

/** Granice lejka dla średnich: środek ± z × odchylenie / √(liczebność grupy). */
export function funnelLimitsMean(center: number, sd: number, sizes: Numbers, level = 0.95): { size: number; lower: number; upper: number }[] {
  checkLevel(level, 'funnelLimitsMean');
  const z = zFor(level);
  return Array.from(sizes, (n) => ({ size: n, lower: center - (z * sd) / Math.sqrt(n), upper: center + (z * sd) / Math.sqrt(n) }));
}
