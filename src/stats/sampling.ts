/**
 * Próbkowanie (część 5 planu) oraz narzędzia „Kalkulator liczebności" i „Laboratorium samplera" (rozdz. 6).
 *
 * Każdy schemat losowania zwraca te same trzy rzeczy (typ `SampleDraw`):
 *   • numery wylosowanych jednostek (0 … N − 1),
 *   • szansę wylosowania każdej z nich,
 *   • wagę każdej z nich: waga = 1 / szansa („ile jednostek całości reprezentuje ten jeden rekord").
 * Dzięki temu każdą próbę da się „odwrócić" tym samym kodem (Horvitz–Thompson, Hájek, skalowanie do całości).
 *
 * Kalkulatory liczebności zwracają wynik RAZEM z rozpisaniem rachunku na kroki (`CalcStep[]`) — gotowe wzory słowne
 * z podstawionymi liczbami (przecinek dziesiętny). Każdy kalkulator ma odpowiednik symulacyjny `simulate…`.
 *
 * Cała losowość przez przekazany obiekt Rng (src/stats/rng.ts): ten sam stan generatora → ten sam wynik.
 * Funkcje nie zmieniają wejścia. Poziom ufności i moc podajemy jako ułamek (0,95, nie 95).
 * Wartości wzorcowe: tests/fixtures/generate_sampling.py → sampling.json; testy: tests/stats/sampling.test.ts.
 */

/*
 * ═══════════════════════════════ SPIS FUNKCJI ═══════════════════════════════
 * Wspólne typy
 *   SampleDraw, CalcStep, Box  — wynik losowania (numery, szanse, wagi), krok rachunku, pudełko dla Monte Carlo
 *   drawFromProbabilities(probs, rng) — każda jednostka osobno z własną szansą (losowanie Poissona; podstawa reszty)
 *
 * Prosta próba losowa (5.3)
 *   simpleRandomSample(N, n, rng, replace?) — n z N bez zwracania (domyślnie) albo ze zwracaniem
 *   finitePopulationCorrection(n, N)       — poprawka dla populacji skończonej: 1 − n / N (i jej pierwiastek)
 *   srsMeanEstimate(values, N?, level?)    — średnia i suma z prostej próby: błąd z poprawką, przedział (t)
 *   srsProportionEstimate(k, n, N?, level?) — odsetek z prostej próby: błąd z poprawką, przedział (normalny)
 * Systematyczne (5.4)
 *   systematicStep(N, n)                   — krok k = N / n (zaokrąglony w dół)
 *   systematicSample(N, step, rng, start?) — co k-ty od losowego startu
 *   systematicAllStarts(values, step)      — średnia próby dla KAŻDEGO możliwego startu (pułapka rytmu)
 * Procentowe i przez skrót (5.5)
 *   bernoulliSample(N, rate, rng)          — każdy rekord z szansą rate (liczebność losowa)
 *   bernoulliSizeRange(N, rate, level?)    — jaka liczebność wyjdzie: średnia, odchylenie, zakres (dwumianowy)
 *   hashSample(ids, rate, salt?)           — przez skrót identyfikatora: stabilne między dniami, bez losowania
 * Poziom losowania (5.6)
 *   groupSample(groupKeys, groupsToDraw, rng)   — losowanie całych grup (sesji, użytkowników) — próba grupowa
 *   sampleAtLevel(sessionOf, userOf, level, rate, rng) — próba rekordów, sesji albo użytkowników z tą samą szansą
 *   groupCompleteness(groupKeys, indices)  — jaka część wylosowanych grup jest kompletna (lejki, trajektorie)
 * Warstwowe (5.7)
 *   stratumSizes(strataOf, strataCount)    — liczebność każdej warstwy w całości
 *   stratifiedAllocation(strata, n, method) — przydział: 'equal', 'proportional', 'neyman' (z krokami)
 *   stratifiedStandardError(strata, allocation) — błąd średniej warstwowej przy zadanym przydziale (z krokami)
 *   stratifiedSample(strataOf, allocation, rng) — losowanie w warstwach według przydziału
 *   stratifiedMeanEstimate(values, strataOf, stratumSizes, level?) — średnia warstwowa z próby i jej błąd
 * Grupowe i dwustopniowe, efekt schematu (5.8)
 *   twoStageSample(groupKeys, groupsToDraw, perGroup, rng) — losujemy grupy, potem rekordy w każdej
 *   intraclassCorrelation(values, groupKeys) — korelacja wewnątrzgrupowa z analizy wariancji (ICC(1))
 *   designEffect(icc, clusterSize)         — efekt schematu = 1 + (wielkość grupy − 1) × korelacja wewnątrzgrupowa
 *   effectiveSampleSize(n, deff)           — efektywna liczebność = liczba obserwacji / efekt schematu
 *   clusterMeanEstimate(values, groupKeys, populationGroups?) — średnia z próby grupowej, błąd grupowy i naiwny
 * Nierówne szanse (5.9, 5.10)
 *   horvitzThompsonTotal(values, probs)    — suma = suma (wartość / szansa); błąd dla losowania Poissona
 *   horvitzThompsonMean(values, probs, N)  — średnia = suma HT / N
 *   hajekMean(values, probs)               — średnia = suma (wartość / szansa) / suma (1 / szansa)
 *   kishEffectiveSize(weights)             — efektywna liczebność Kisha = (suma wag)² / suma kwadratów wag
 *   oversampleRare(isRare, rareRate, commonRate, rng) — nadpróbkowanie rzadkich + odtworzenie liczby i odsetka wagami
 *   ruleOfThree(n, level?)                 — zero zdarzeń w n próbach: przybliżenie 3 / n i dokładna górna granica
 * Adaptacyjne (5.11)
 *   adaptiveLimitSample(periodOf, limit, rng) — najwyżej `limit` rekordów na okres; szansa = min(1, limit / liczba)
 *   countsByPeriod(periodOf, indices, weights, periods) — liczby na okres: naiwne (z próby) i odtworzone wagami
 * Próbkowanie w czasie (5.13)
 *   samplePeriodicSignal(freq, sampleRate, duration, phase?) — próbki sygnału okresowego cos(2π f t + faza)
 *   aliasFrequency(freq, sampleRate)       — częstość pozorna (ze znakiem: ujemna = „kręci się wstecz")
 *   minimumSampleRate(maxFreq)             — reguła: próbkuj ponad 2 × najszybsza zmiana (granica Nyquista)
 *   isSampledFastEnough(freq, sampleRate)  — czy częstość próbkowania > 2 × częstość sygnału
 * Ile próbek potrzeba (5.20, kalkulator liczebności) — każda zwraca { n, exact, steps }
 *   sampleSizeMean(sd, margin, level?, N?)          — dla średniej z zadaną dokładnością ±margin
 *   sampleSizeProportion(p, margin, level?, N?)     — dla odsetka z dokładnością ±margin
 *   sampleSizePercentile(q, margin, level?, relative?) — dla percentyla (np. p99) z dokładnością rzędu kwantyla
 *   sampleSizeRareEvent(rate, relativeMargin, level?) — dla rzadkiego zdarzenia z błędem względnym
 *   sampleSizeToSeeEvent(rate, probability?)        — żeby zobaczyć zdarzenie choć raz z zadaną szansą
 *   sampleSizeTwoMeans(sd, difference, alpha?, power?)      — na grupę: wykrycie różnicy dwóch średnich
 *   sampleSizeTwoProportions(p1, p2, alpha?, power?)        — na grupę: wykrycie różnicy dwóch odsetków
 *   powerTwoMeans(nPerGroup, sd, difference, alpha?)        — moc przy danej liczebności (przybliżenie normalne)
 *   powerTwoProportions(nPerGroup, p1, p2, alpha?)          — moc dla odsetków
 *   simulateMeanMargin, simulateProportionMargin, simulatePercentileMargin,
 *   simulateRareEvent, simulatePowerTwoMeans, simulatePowerTwoProportions — symulacje potwierdzające
 * Skalowanie do całości (5.22)
 *   scaleUpCount(sampleCount, rate, level?) — szacunek liczby = liczba w próbie / szansa, z przedziałem i krokami
 * Reprezentatywność (5.23)
 *   compositionChiSquare(sampleCounts, populationShares) — chi-kwadrat zgodności składu próby z całością
 *   ksTwoSample(a, b)                      — Kołmogorow–Smirnow dwóch prób (dokładny albo asymptotyczny)
 *   sampleRatioMismatch(counts, expectedShares, threshold?) — niezgodność proporcji próby (SRM)
 * Podpróbka z dużej bazy (5.21)
 *   blockSample(rowCount, blockSize, rate, rng) — losowe bloki kolejnych wierszy (jak TABLESAMPLE SYSTEM)
 *   subsampleSurvival(values, rate, trials, rng, options?) — co przeżywa podpróbkowanie: obciążenie każdej miary
 *   categoryVanishChance(count, rate)      — szansa, że kategoria z `count` rekordami zniknie z próby
 *   sampledJoin(keyCount, rateA, rateB, rng, salt?) — złączenie dwóch osobno próbkowanych tabel: niezależnie i skrótem
 * Monte Carlo (5.24)
 *   monteCarloVolume(isInside, box, n, rng, level?) — pole / objętość przez rzucanie punktów, z błędem
 *   monteCarloIntegral(f, n, rng)          — zwykła średnia f(u), u jednostajne w (0, 1)
 *   stratifiedMonteCarlo(f, strata, perStratum, rng) — warstwy na odcinku (0, 1)
 *   antitheticMonteCarlo(f, pairs, rng)    — pary przeciwstawne u i 1 − u
 *   importanceMonteCarlo(f, density, sampler, n, rng) — losowanie ważone: średnia f(x) / gęstość(x)
 *   compareMonteCarlo(f, budget, rng)      — trzy metody przy tej samej liczbie wywołań f: błędy i „ile razy mniej próbek"
 *
 * KONWENCJE i odstępstwa od scipy / literatury
 *   • Poprawka dla populacji skończonej = 1 − n / N (Cochran, z wariancją z próby dzieloną przez n − 1).
 *     Niektóre podręczniki piszą (N − n) / (N − 1) — przy dużym N to praktycznie to samo.
 *   • Losowanie ze zwracaniem: `probability` = n / N to OCZEKIWANA liczba trafień jednostki (nie szansa „choć raz"),
 *     a waga = N / n na każde trafienie (estymator Hansena–Hurwitza). Szansa „choć raz" jest w polu `inclusionAtLeastOnce`.
 *   • Kwantyle rozkładu normalnego i t — z dist.ts; liczebności zaokrąglamy W GÓRĘ (ceil), jak w każdym kalkulatorze.
 *   • Liczebność z poprawką dla populacji skończonej: n = n0 / (1 + n0 / N) (spójne z poprawką 1 − n / N).
 *   • ksTwoSample: wartość p dokładna (jak scipy.stats.ks_2samp(method='exact')) gdy n·m ≤ 1 000 000; dla większych prób
 *     wzór graniczny Kołmogorowa sf(√(n·m/(n+m)) × D) (scipy.stats.kstwobign) — scipy w trybie 'asymp' używa rozkładu
 *     kstwo z zaokrągloną liczebnością, więc przy dużych próbach różnice są w 3.–4. cyfrze.
 *   • Błąd Horvitza–Thompsona liczymy wzorem dla losowania Poissona (każda jednostka niezależnie):
 *     wariancja = suma (1 − szansa) / szansa² × wartość². Dla prób o stałej liczebności to przybliżenie.
 *   • ICC z analizy wariancji (ICC(1)); przy nierównych grupach „typowa wielkość grupy" n0 = (N − suma n_i² / N) / (k − 1).
 *     Wynik może wyjść ujemny (zostawiamy go — przycięcie do zera ukryłoby szum).
 * ════════════════════════════════════════════════════════════════════════════
 */

import type { Rng } from './rng';
import { normalQuantile, tQuantile, binomialDist, sampleBinomial, chi2Sf } from './dist';
import { normalCdf } from './prob';
import { sampleIndices, hashBucket, chiSquareCounts } from './generators';
import { percentileSorted } from './describe';

// ═════════════════════════════ wspólne typy i pomocniki ═════════════════════════════

/** Wynik losowania: kogo wylosowano, z jaką szansą i jaką wagę ma każdy wylosowany. */
export interface SampleDraw {
  /** Nazwa schematu (do podpisów w laboratorium samplera). */
  scheme: string;
  /** Liczba jednostek w całości (N). */
  populationSize: number;
  /** Numery wylosowanych jednostek 0 … N − 1, rosnąco (ze zwracaniem: w kolejności losowania, mogą się powtarzać). */
  indices: number[];
  /** Szansa wylosowania jednostki indices[i]. */
  probability: Float64Array;
  /** Waga = 1 / szansa: ilu jednostek całości „zastępcą" jest ten rekord. */
  weight: Float64Array;
  /** Oczekiwana liczebność próby = suma szans po całej populacji. */
  expectedSize: number;
}

/** Jeden krok rachunku do wzoru słownego: nazwa, wzór z podstawionymi liczbami, wynik. */
export interface CalcStep {
  label: string;
  words: string;
  value: number;
}

/** Pudełko (prostokąt, prostopadłościan …) dla Monte Carlo: najmniejsze i największe współrzędne. */
export interface Box {
  min: readonly number[];
  max: readonly number[];
}

/**
 * Liczba po polsku do wzorów słownych: przecinek dziesiętny, spacja co trzy cyfry w części całkowitej.
 * `digits` — ile cyfr znaczących zostawić (domyślnie 4).
 */
function fmt(x: number, digits = 4): string {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'brak' : x > 0 ? '∞' : '−∞';
  let rounded = Number(x.toPrecision(digits));
  if (Math.abs(rounded) >= 10 ** digits) rounded = Math.round(rounded);
  const negative = rounded < 0;
  const text = Math.abs(rounded).toString();
  if (text.includes('e')) return (negative ? '−' : '') + text.replace('.', ',');
  const [whole, fraction] = text.split('.');
  let grouped = '';
  for (let i = 0; i < whole.length; i++) {
    if (i > 0 && (whole.length - i) % 3 === 0 && whole.length > 4) grouped += ' ';
    grouped += whole[i];
  }
  return (negative ? '−' : '') + grouped + (fraction ? ',' + fraction : '');
}

function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom ufności musi być z przedziału (0, 1), dostałem ${level}`);
}

function checkRate(rate: number, where: string): void {
  if (!(rate >= 0 && rate <= 1)) throw new Error(`${where}: szansa musi być z przedziału 0…1, dostałem ${rate}`);
}

function checkCount(n: number, where: string, what = 'liczba'): void {
  if (!Number.isInteger(n) || n < 0) throw new Error(`${where}: ${what} musi być nieujemną liczbą całkowitą, dostałem ${n}`);
}

/** Gotowy wynik losowania ze stałą szansą dla wszystkich wylosowanych. */
function drawWithConstantChance(scheme: string, populationSize: number, indices: number[], chance: number): SampleDraw {
  const probability = new Float64Array(indices.length).fill(chance);
  const weight = new Float64Array(indices.length).fill(chance > 0 ? 1 / chance : Infinity);
  return { scheme, populationSize, indices, probability, weight, expectedSize: chance * populationSize };
}

/** Średnia i wariancja z próby (dzielenie przez n − 1) w jednym przejściu po danych (algorytm Welforda). */
function meanAndVariance(values: ArrayLike<number>): { mean: number; variance: number } {
  let mean = 0;
  let sumSquares = 0;
  for (let i = 0; i < values.length; i++) {
    const delta = values[i] - mean;
    mean += delta / (i + 1);
    sumSquares += delta * (values[i] - mean);
  }
  const n = values.length;
  return { mean: n > 0 ? mean : NaN, variance: n > 1 ? sumSquares / (n - 1) : NaN };
}

/** Grupy jako numery 0 … liczba grup − 1 (w kolejności pierwszego pojawienia się) + liczebność każdej grupy. */
function groupCodes(groupKeys: ArrayLike<number | string>): { codes: Int32Array; sizes: number[]; keys: (number | string)[] } {
  const codeOf = new Map<number | string, number>();
  const codes = new Int32Array(groupKeys.length);
  const sizes: number[] = [];
  const keys: (number | string)[] = [];
  for (let i = 0; i < groupKeys.length; i++) {
    const key = groupKeys[i];
    let code = codeOf.get(key);
    if (code === undefined) {
      code = sizes.length;
      codeOf.set(key, code);
      sizes.push(0);
      keys.push(key);
    }
    codes[i] = code;
    sizes[code]++;
  }
  return { codes, sizes, keys };
}

/**
 * Losowanie Poissona: każda jednostka osobno, z WŁASNĄ szansą (probs[i]). Liczebność próby jest losowa,
 * jej średnia = suma szans. To wspólna podstawa próbkowania procentowego, adaptacyjnego i nadpróbkowania.
 * Zużywa dokładnie jedną liczbę z generatora na jednostkę.
 */
export function drawFromProbabilities(probs: ArrayLike<number>, rng: Rng, scheme = 'Poisson (nierówne szanse)'): SampleDraw {
  const indices: number[] = [];
  let expectedSize = 0;
  for (let i = 0; i < probs.length; i++) {
    const p = probs[i];
    checkRate(p, 'drawFromProbabilities');
    expectedSize += p;
    if (rng.float() < p) indices.push(i);
  }
  const probability = new Float64Array(indices.length);
  const weight = new Float64Array(indices.length);
  for (let j = 0; j < indices.length; j++) {
    probability[j] = probs[indices[j]];
    weight[j] = 1 / probability[j];
  }
  return { scheme, populationSize: probs.length, indices, probability, weight, expectedSize };
}

// ═════════════════════════════ prosta próba losowa (5.3) ═════════════════════════════

/**
 * Prosta próba losowa: n jednostek z N.
 *   bez zwracania — każdy zestaw n różnych jednostek równie prawdopodobny; szansa każdej = n / N;
 *   ze zwracaniem — n razy losujemy jedną z N (ta sama może wypaść kilka razy);
 *                   `probability` = n / N (oczekiwana liczba trafień), waga na trafienie = N / n,
 *                   a szansa trafienia choć raz = 1 − (1 − 1 / N)^n (pole inclusionAtLeastOnce).
 * Bez zwracania numery zwracamy rosnąco (kolejność losowania nie ma znaczenia dla próby).
 */
export function simpleRandomSample(
  populationSize: number,
  sampleSize: number,
  rng: Rng,
  replace = false,
): SampleDraw & { inclusionAtLeastOnce: number } {
  checkCount(populationSize, 'simpleRandomSample', 'liczebność populacji');
  checkCount(sampleSize, 'simpleRandomSample', 'liczebność próby');
  if (replace) {
    if (populationSize === 0 && sampleSize > 0) throw new Error('simpleRandomSample: nie da się losować z pustej populacji');
    const indices: number[] = new Array(sampleSize);
    for (let i = 0; i < sampleSize; i++) indices[i] = rng.int(0, populationSize - 1);
    const draw = drawWithConstantChance('prosta ze zwracaniem', populationSize, indices, sampleSize / populationSize);
    return { ...draw, inclusionAtLeastOnce: 1 - Math.pow(1 - 1 / populationSize, sampleSize) };
  }
  if (sampleSize > populationSize) throw new Error(`simpleRandomSample: nie da się wylosować ${sampleSize} z ${populationSize} bez zwracania`);
  const indices = sampleIndices(populationSize, sampleSize, rng).sort((a, b) => a - b);
  const chance = populationSize > 0 ? sampleSize / populationSize : 0;
  return { ...drawWithConstantChance('prosta bez zwracania', populationSize, indices, chance), inclusionAtLeastOnce: chance };
}

/**
 * Poprawka dla populacji skończonej (finite population correction).
 * Wzór słowny: poprawka wariancji = 1 − liczebność próby / liczebność populacji;
 *              błąd standardowy mnożymy przez pierwiastek z tej liczby.
 * Gdy losujemy mały ułamek całości (np. 1%), poprawka ≈ 1 i nic nie zmienia; gdy całość — błąd spada do zera.
 */
export function finitePopulationCorrection(sampleSize: number, populationSize: number): {
  samplingFraction: number;
  varianceFactor: number;
  standardErrorFactor: number;
  steps: CalcStep[];
} {
  if (!(populationSize > 0) || !(sampleSize >= 0) || sampleSize > populationSize) {
    throw new Error(`finitePopulationCorrection: potrzeba 0 ≤ n ≤ N i N > 0, dostałem n = ${sampleSize}, N = ${populationSize}`);
  }
  const samplingFraction = sampleSize / populationSize;
  const varianceFactor = 1 - samplingFraction;
  const standardErrorFactor = Math.sqrt(varianceFactor);
  return {
    samplingFraction,
    varianceFactor,
    standardErrorFactor,
    steps: [
      { label: 'ułamek losowania', words: `ułamek = liczebność próby / liczebność całości = ${fmt(sampleSize)} / ${fmt(populationSize)} = ${fmt(samplingFraction)}`, value: samplingFraction },
      { label: 'poprawka wariancji', words: `poprawka = 1 − ułamek = 1 − ${fmt(samplingFraction)} = ${fmt(varianceFactor)}`, value: varianceFactor },
      { label: 'mnożnik błędu', words: `mnożnik błędu = pierwiastek z poprawki = √${fmt(varianceFactor)} = ${fmt(standardErrorFactor)}`, value: standardErrorFactor },
    ],
  };
}

export interface SrsMeanEstimate {
  mean: number;
  /** Błąd standardowy średniej z poprawką dla populacji skończonej (bez poprawki, gdy N nie podano). */
  standardError: number;
  /** Ten sam błąd bez poprawki (jak dla nieskończonej populacji). */
  standardErrorNoCorrection: number;
  lower: number;
  upper: number;
  /** Szacunek sumy w całości = N × średnia (NaN bez N) i jego błąd. */
  total: number;
  totalStandardError: number;
  level: number;
}

/**
 * Średnia (i suma) z prostej próby losowej bez zwracania.
 * Wzór słowny:
 *   błąd bez poprawki = odchylenie z próby (n − 1) / pierwiastek z n,
 *   błąd = błąd bez poprawki × pierwiastek z (1 − n / N),
 *   przedział = średnia ± kwantyl t(n − 1) × błąd,
 *   suma w całości = N × średnia, jej błąd = N × błąd.
 */
export function srsMeanEstimate(values: ArrayLike<number>, populationSize = Infinity, level = 0.95): SrsMeanEstimate {
  checkLevel(level, 'srsMeanEstimate');
  const n = values.length;
  if (n > populationSize) throw new Error('srsMeanEstimate: próba większa niż populacja');
  const { mean, variance } = meanAndVariance(values);
  const standardErrorNoCorrection = Math.sqrt(variance / n);
  const correction = Number.isFinite(populationSize) ? 1 - n / populationSize : 1;
  const standardError = standardErrorNoCorrection * Math.sqrt(correction);
  const critical = n >= 2 ? tQuantile((1 + level) / 2, n - 1) : NaN;
  const finite = Number.isFinite(populationSize);
  return {
    mean,
    standardError,
    standardErrorNoCorrection,
    lower: mean - critical * standardError,
    upper: mean + critical * standardError,
    total: finite ? populationSize * mean : NaN,
    totalStandardError: finite ? populationSize * standardError : NaN,
    level,
  };
}

/**
 * Odsetek z prostej próby losowej bez zwracania.
 * Wzór słowny: odsetek = trafienia / n;  błąd = pierwiastek z (odsetek × (1 − odsetek) / n) × pierwiastek z (1 − n / N);
 *              przedział = odsetek ± z × błąd (przybliżenie normalne; przy rzadkich zdarzeniach użyj proportionCI z estimate.ts).
 */
export function srsProportionEstimate(successes: number, sampleSize: number, populationSize = Infinity, level = 0.95): {
  proportion: number; standardError: number; lower: number; upper: number; count: number; countStandardError: number;
} {
  checkLevel(level, 'srsProportionEstimate');
  checkCount(successes, 'srsProportionEstimate', 'liczba trafień');
  if (successes > sampleSize) throw new Error('srsProportionEstimate: więcej trafień niż próba');
  const proportion = successes / sampleSize;
  const correction = Number.isFinite(populationSize) ? 1 - sampleSize / populationSize : 1;
  const standardError = Math.sqrt((proportion * (1 - proportion)) / sampleSize) * Math.sqrt(correction);
  const z = normalQuantile((1 + level) / 2);
  const finite = Number.isFinite(populationSize);
  return {
    proportion,
    standardError,
    lower: proportion - z * standardError,
    upper: proportion + z * standardError,
    count: finite ? proportion * populationSize : NaN,
    countStandardError: finite ? standardError * populationSize : NaN,
  };
}

// ═════════════════════════════ systematyczne (5.4) ═════════════════════════════

/** Krok próbkowania systematycznego: k = liczebność całości / liczebność próby, zaokrąglone w dół (co najmniej 1). */
export function systematicStep(populationSize: number, sampleSize: number): number {
  if (!(sampleSize >= 1)) throw new Error('systematicStep: liczebność próby musi być co najmniej 1');
  return Math.max(1, Math.floor(populationSize / sampleSize));
}

/**
 * Próbkowanie systematyczne: losowy start z 0 … k − 1, potem co k-ty rekord: start, start + k, start + 2k, …
 * Każdy rekord ma szansę 1 / k (trafia do próby dokładnie przy jednym z k możliwych startów).
 * `start` można podać ręcznie (do kroków lekcji) — wtedy rng nie jest używany.
 */
export function systematicSample(populationSize: number, step: number, rng: Rng, start?: number): SampleDraw & { start: number } {
  checkCount(populationSize, 'systematicSample', 'liczebność populacji');
  if (!Number.isInteger(step) || step < 1) throw new Error(`systematicSample: krok musi być dodatnią liczbą całkowitą, dostałem ${step}`);
  const first = start ?? rng.int(0, step - 1);
  if (!Number.isInteger(first) || first < 0 || first >= step) throw new Error(`systematicSample: start musi być z 0 … ${step - 1}`);
  const indices: number[] = [];
  for (let i = first; i < populationSize; i += step) indices.push(i);
  return { ...drawWithConstantChance(`systematyczne co ${step}`, populationSize, indices, 1 / step), start: first };
}

/**
 * Średnia próby systematycznej dla KAŻDEGO z k możliwych startów — cały „rozkład" wyników schematu.
 * Gdy dane mają rytm zgodny z krokiem (np. szczyt co 24 rekordy, krok 24), średnie dla różnych startów
 * bardzo się różnią: wynik zależy od szczęścia przy starcie, a nie od liczebności próby.
 * Zwraca też rozrzut tych średnich (odchylenie przez k — to są WSZYSTKIE możliwe próby) i prawdziwą średnią.
 */
export function systematicAllStarts(values: ArrayLike<number>, step: number): {
  starts: { start: number; mean: number; size: number }[];
  trueMean: number;
  spread: number;
} {
  if (!Number.isInteger(step) || step < 1) throw new Error('systematicAllStarts: krok musi być dodatnią liczbą całkowitą');
  const starts: { start: number; mean: number; size: number }[] = [];
  let total = 0;
  for (let i = 0; i < values.length; i++) total += values[i];
  for (let s = 0; s < step; s++) {
    let sum = 0;
    let size = 0;
    for (let i = s; i < values.length; i += step) {
      sum += values[i];
      size++;
    }
    starts.push({ start: s, mean: size > 0 ? sum / size : NaN, size });
  }
  const valid = starts.filter((r) => r.size > 0);
  const avg = valid.reduce((a, r) => a + r.mean, 0) / valid.length;
  const spread = Math.sqrt(valid.reduce((a, r) => a + (r.mean - avg) ** 2, 0) / valid.length);
  return { starts, trueMean: values.length > 0 ? total / values.length : NaN, spread };
}

// ═════════════════════════════ procentowe i przez skrót (5.5) ═════════════════════════════

/**
 * Próbkowanie procentowe (Bernoulliego): każdy rekord osobno trafia do próby z szansą `rate`.
 * Liczebność próby jest LOSOWA: średnio N × rate, ale z rozrzutem (patrz bernoulliSizeRange).
 * Odpowiednik w SQL: WHERE RAND() < 0.05.
 */
export function bernoulliSample(populationSize: number, rate: number, rng: Rng): SampleDraw {
  checkCount(populationSize, 'bernoulliSample', 'liczebność populacji');
  checkRate(rate, 'bernoulliSample');
  const indices: number[] = [];
  for (let i = 0; i < populationSize; i++) if (rng.float() < rate) indices.push(i);
  return drawWithConstantChance(`procentowe ${fmt(rate * 100)}%`, populationSize, indices, rate);
}

/**
 * Jaka liczebność wyjdzie z próbkowania procentowego: liczba wylosowanych ma rozkład dwumianowy (N, rate).
 * Wzór słowny: średnio = N × szansa;  odchylenie = pierwiastek z (N × szansa × (1 − szansa));
 *              zakres = kwantyle rozkładu dwumianowego na poziomach (1 − poziom)/2 i (1 + poziom)/2.
 * Przykład z lekcji: 5% z 10 000 → średnio 500, odchylenie ok. 21,8, zakres 95% ok. 457…543.
 */
export function bernoulliSizeRange(populationSize: number, rate: number, level = 0.95): {
  expected: number; sd: number; lower: number; upper: number; steps: CalcStep[];
} {
  checkCount(populationSize, 'bernoulliSizeRange', 'liczebność populacji');
  checkRate(rate, 'bernoulliSizeRange');
  checkLevel(level, 'bernoulliSizeRange');
  const expected = populationSize * rate;
  const sd = Math.sqrt(populationSize * rate * (1 - rate));
  const dist = binomialDist(populationSize, rate);
  const lower = dist.quantile((1 - level) / 2);
  const upper = dist.quantile((1 + level) / 2);
  return {
    expected,
    sd,
    lower,
    upper,
    steps: [
      { label: 'średnia liczebność', words: `średnio = liczba rekordów × szansa = ${fmt(populationSize)} × ${fmt(rate)} = ${fmt(expected)}`, value: expected },
      { label: 'odchylenie', words: `odchylenie = √(liczba × szansa × (1 − szansa)) = √(${fmt(populationSize)} × ${fmt(rate)} × ${fmt(1 - rate)}) = ${fmt(sd)}`, value: sd },
      { label: 'zakres', words: `w ${fmt(level * 100)}% powtórzeń liczebność wypada między ${fmt(lower)} a ${fmt(upper)}`, value: upper - lower },
    ],
  };
}

/**
 * Próbkowanie przez skrót identyfikatora: rekord trafia do próby, gdy skrót(id, sól) modulo 10 000 < rate × 10 000.
 * Bez losowania: ten sam identyfikator jest w próbie każdego dnia (sesje użytkownika nie „migają"),
 * a próba 5% zawiera się w próbie 10% z tą samą solą. Rozdzielczość: 0,01 punktu procentowego.
 * Odpowiednik w BigQuery: WHERE MOD(ABS(FARM_FINGERPRINT(id)), 10000) < 500.
 * Skrót: hashBucket z generators.ts (FNV-1a + fmix32 dla napisów).
 */
export function hashSample(ids: ArrayLike<number | string>, rate: number, salt = 0): SampleDraw {
  checkRate(rate, 'hashSample');
  const threshold = Math.round(rate * 10000);
  const indices: number[] = [];
  for (let i = 0; i < ids.length; i++) if (hashBucket(ids[i], 10000, salt) < threshold) indices.push(i);
  return drawWithConstantChance(`przez skrót ${fmt(rate * 100)}%`, ids.length, indices, threshold / 10000);
}

// ═════════════════════════════ poziom losowania (5.6) ═════════════════════════════

/**
 * Próba grupowa: losujemy `groupsToDraw` z M grup (prosta próba bez zwracania), a do próby trafiają
 * WSZYSTKIE rekordy wylosowanych grup. Szansa każdego rekordu = szansa jego grupy = wylosowane grupy / M.
 * Grupy numerujemy w kolejności pierwszego pojawienia się klucza.
 */
export function groupSample(groupKeys: ArrayLike<number | string>, groupsToDraw: number, rng: Rng): SampleDraw & {
  groups: (number | string)[];
  groupCount: number;
} {
  const { codes, sizes, keys } = groupCodes(groupKeys);
  const groupCount = sizes.length;
  if (!Number.isInteger(groupsToDraw) || groupsToDraw < 0 || groupsToDraw > groupCount) {
    throw new Error(`groupSample: nie da się wylosować ${groupsToDraw} z ${groupCount} grup`);
  }
  const chosen = new Uint8Array(groupCount);
  const picked = sampleIndices(groupCount, groupsToDraw, rng).sort((a, b) => a - b);
  for (const g of picked) chosen[g] = 1;
  const indices: number[] = [];
  for (let i = 0; i < codes.length; i++) if (chosen[codes[i]]) indices.push(i);
  const draw = drawWithConstantChance('grupowe', groupKeys.length, indices, groupCount > 0 ? groupsToDraw / groupCount : 0);
  return { ...draw, groups: picked.map((g) => keys[g]), groupCount };
}

/**
 * Próba na wybranym poziomie, zawsze z tą samą szansą `rate` dla każdego rekordu:
 *   'event'   — każdy rekord (zdarzenie, próbka) osobno: rozrywa sesje;
 *   'session' — cała sesja naraz: sesje są kompletne, ale użytkownik może mieć tylko część sesji;
 *   'user'    — wszyscy rekordy użytkownika naraz: kompletne sesje i liczniki „na użytkownika".
 * Decyzja dla grupy zapada przy jej pierwszym rekordzie (jedna liczba z generatora na grupę).
 */
export function sampleAtLevel(
  sessionOf: ArrayLike<number | string>,
  userOf: ArrayLike<number | string>,
  level: 'event' | 'session' | 'user',
  rate: number,
  rng: Rng,
): SampleDraw {
  checkRate(rate, 'sampleAtLevel');
  if (sessionOf.length !== userOf.length) throw new Error('sampleAtLevel: kolumny sesji i użytkowników muszą mieć tę samą długość');
  const n = sessionOf.length;
  if (level === 'event') return { ...bernoulliSample(n, rate, rng), scheme: 'poziom zdarzeń' };
  const keys = level === 'session' ? sessionOf : userOf;
  const decision = new Map<number | string, boolean>();
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    let take = decision.get(keys[i]);
    if (take === undefined) {
      take = rng.float() < rate;
      decision.set(keys[i], take);
    }
    if (take) indices.push(i);
  }
  return drawWithConstantChance(level === 'session' ? 'poziom sesji' : 'poziom użytkowników', n, indices, rate);
}

/**
 * Kompletność grup po losowaniu: dla każdej grupy, z której coś trafiło do próby, sprawdzamy,
 * czy trafiły WSZYSTKIE jej rekordy. Wzór słowny: kompletność = kompletne grupy / grupy obecne w próbie.
 * Po losowaniu zdarzeń kompletność spada (lejki i trajektorie się rwą); po losowaniu sesji = 1.
 */
export function groupCompleteness(groupKeys: ArrayLike<number | string>, indices: ArrayLike<number>): {
  groupsPresent: number; completeGroups: number; completeness: number; meanShareKept: number;
} {
  const { codes, sizes } = groupCodes(groupKeys);
  const keptPerGroup = new Array<number>(sizes.length).fill(0);
  for (let j = 0; j < indices.length; j++) keptPerGroup[codes[indices[j]]]++;
  let groupsPresent = 0;
  let completeGroups = 0;
  let shareSum = 0;
  for (let g = 0; g < sizes.length; g++) {
    if (keptPerGroup[g] === 0) continue;
    groupsPresent++;
    if (keptPerGroup[g] === sizes[g]) completeGroups++;
    shareSum += keptPerGroup[g] / sizes[g];
  }
  return {
    groupsPresent,
    completeGroups,
    completeness: groupsPresent > 0 ? completeGroups / groupsPresent : NaN,
    meanShareKept: groupsPresent > 0 ? shareSum / groupsPresent : NaN,
  };
}

// ═════════════════════════════ warstwowe (5.7) ═════════════════════════════

/** Opis warstwy do przydziału: ile jednostek liczy w całości i jaki ma rozrzut (odchylenie) mierzonej wartości. */
export interface Stratum {
  name?: string;
  size: number;
  sd: number;
}

/** Liczebność każdej warstwy w całości; strataOf[i] = numer warstwy rekordu i (0 … strataCount − 1). */
export function stratumSizes(strataOf: ArrayLike<number>, strataCount: number): number[] {
  const sizes = new Array<number>(strataCount).fill(0);
  for (let i = 0; i < strataOf.length; i++) {
    const h = strataOf[i];
    if (!Number.isInteger(h) || h < 0 || h >= strataCount) throw new Error(`stratumSizes: zły numer warstwy ${h}`);
    sizes[h]++;
  }
  return sizes;
}

/**
 * Zaokrąglenie przydziału do liczb całkowitych metodą największych reszt: każdy dostaje część całkowitą,
 * a brakujące sztuki idą do warstw o największych resztach (bez przekraczania liczebności warstwy).
 */
function roundAllocation(exact: number[], total: number, caps: number[]): number[] {
  const result = exact.map((x, h) => Math.min(caps[h], Math.floor(x + 1e-9)));
  let missing = total - result.reduce((a, b) => a + b, 0);
  const order = exact.map((x, h) => ({ h, rest: x - Math.floor(x + 1e-9) })).sort((a, b) => b.rest - a.rest || a.h - b.h);
  while (missing > 0) {
    let progressed = false;
    for (const { h } of order) {
      if (missing === 0) break;
      if (result[h] < caps[h]) {
        result[h]++;
        missing--;
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  return result;
}

/**
 * Przydział próby o liczebności n między warstwy.
 *   'equal'        — po równo: n / liczba warstw;
 *   'proportional' — proporcjonalnie do wielkości: przydział warstwy = n × wielkość warstwy / wielkość całości;
 *   'neyman'       — optymalny (Neymana): przydział warstwy = n × wielkość × odchylenie / suma (wielkość × odchylenie),
 *                    czyli więcej tam, gdzie warstwa jest duża ORAZ zmienna; daje najmniejszy błąd średniej przy danym n.
 * Gdy przydział przekracza wielkość warstwy, bierzemy całą warstwę, a resztę dzielimy od nowa między pozostałe.
 * Zwraca przydział całkowity (największe reszty), dokładny (ułamkowy) i kroki do wzoru słownego.
 */
export function stratifiedAllocation(
  strata: readonly Stratum[],
  sampleSize: number,
  method: 'equal' | 'proportional' | 'neyman',
): { allocation: number[]; exact: number[]; steps: CalcStep[] } {
  checkCount(sampleSize, 'stratifiedAllocation', 'liczebność próby');
  const totalSize = strata.reduce((a, s) => a + s.size, 0);
  if (sampleSize > totalSize) throw new Error('stratifiedAllocation: próba większa niż całość');
  const sizeOf = (s: Stratum) => s.size;
  const scoreOf = (s: Stratum) => (method === 'equal' ? 1 : method === 'proportional' ? s.size : s.size * s.sd);
  const exact = new Array<number>(strata.length).fill(0);
  const capped = new Array<boolean>(strata.length).fill(false);
  // powtarzamy, dopóki któraś warstwa dostaje więcej, niż ma jednostek
  for (;;) {
    let remaining = sampleSize;
    let scoreSum = 0;
    strata.forEach((s, h) => {
      if (capped[h]) remaining -= s.size;
      else scoreSum += scoreOf(s);
    });
    let changed = false;
    strata.forEach((s, h) => {
      if (capped[h]) {
        exact[h] = s.size;
        return;
      }
      exact[h] = scoreSum > 0 ? (remaining * scoreOf(s)) / scoreSum : remaining / strata.filter((_, j) => !capped[j]).length;
      if (exact[h] > s.size) {
        capped[h] = true;
        changed = true;
      }
    });
    if (!changed) break;
  }
  const allocation = roundAllocation(exact, sampleSize, strata.map(sizeOf));
  const scoreSum = strata.reduce((a, s) => a + scoreOf(s), 0);
  const steps: CalcStep[] = strata.map((s, h) => {
    const name = s.name ?? `warstwa ${h + 1}`;
    let words: string;
    if (method === 'equal') words = `${name}: ${fmt(sampleSize)} / ${strata.length} = ${fmt(exact[h])}`;
    else if (method === 'proportional') words = `${name}: ${fmt(sampleSize)} × ${fmt(s.size)} / ${fmt(totalSize)} = ${fmt(exact[h])}`;
    else words = `${name}: ${fmt(sampleSize)} × ${fmt(s.size)} × ${fmt(s.sd)} / ${fmt(scoreSum)} = ${fmt(exact[h])}`;
    if (capped[h]) words += ' (cała warstwa — więcej się nie da)';
    return { label: name, words: `${words} → ${allocation[h]}`, value: allocation[h] };
  });
  return { allocation, exact, steps };
}

/**
 * Błąd standardowy średniej warstwowej przy ZADANYM przydziale (np. ustawionym suwakami w zadaniu 5.7).
 * Wzór słowny:
 *   udział warstwy = wielkość warstwy / wielkość całości,
 *   wkład warstwy = udział² × (1 − przydział / wielkość) × odchylenie² / przydział,
 *   błąd = pierwiastek z sumy wkładów.
 * Warstwa bez ani jednej próbki (a z rozrzutem > 0) daje błąd nieskończony — nic o niej nie wiemy.
 */
export function stratifiedStandardError(strata: readonly Stratum[], allocation: readonly number[]): {
  standardError: number; variance: number; contributions: number[]; steps: CalcStep[];
} {
  if (strata.length !== allocation.length) throw new Error('stratifiedStandardError: tyle przydziałów, ile warstw');
  const totalSize = strata.reduce((a, s) => a + s.size, 0);
  const contributions: number[] = [];
  const steps: CalcStep[] = [];
  strata.forEach((s, h) => {
    const n = allocation[h];
    const share = s.size / totalSize;
    let c: number;
    if (s.size === 0 || s.sd === 0) c = 0;
    else if (n <= 0) c = Infinity;
    else c = share * share * (1 - n / s.size) * (s.sd * s.sd) / n;
    contributions.push(c);
    const name = s.name ?? `warstwa ${h + 1}`;
    steps.push({
      label: name,
      words: `${name}: ${fmt(share)}² × (1 − ${fmt(n)} / ${fmt(s.size)}) × ${fmt(s.sd)}² / ${fmt(n)} = ${fmt(c)}`,
      value: c,
    });
  });
  const variance = contributions.reduce((a, b) => a + b, 0);
  const standardError = Math.sqrt(variance);
  steps.push({ label: 'błąd', words: `błąd = √(suma wkładów) = √${fmt(variance)} = ${fmt(standardError)}`, value: standardError });
  return { standardError, variance, contributions, steps };
}

/**
 * Losowanie warstwowe: w każdej warstwie osobna prosta próba bez zwracania o liczebności allocation[h].
 * strataOf[i] = numer warstwy rekordu i. Szansa rekordu z warstwy h = przydział / wielkość warstwy.
 */
export function stratifiedSample(strataOf: ArrayLike<number>, allocation: readonly number[], rng: Rng): SampleDraw {
  const members: number[][] = allocation.map(() => []);
  for (let i = 0; i < strataOf.length; i++) {
    const h = strataOf[i];
    if (!(h >= 0 && h < allocation.length)) throw new Error(`stratifiedSample: zły numer warstwy ${h}`);
    members[h].push(i);
  }
  const chanceOfStratum = allocation.map((n, h) => (members[h].length > 0 ? n / members[h].length : 0));
  const indices: number[] = [];
  members.forEach((list, h) => {
    if (allocation[h] > list.length) throw new Error(`stratifiedSample: warstwa ${h} ma tylko ${list.length} jednostek`);
    for (const j of sampleIndices(list.length, allocation[h], rng)) indices.push(list[j]);
  });
  indices.sort((a, b) => a - b);
  const probability = new Float64Array(indices.length);
  const weight = new Float64Array(indices.length);
  indices.forEach((idx, j) => {
    probability[j] = chanceOfStratum[strataOf[idx]];
    weight[j] = 1 / probability[j];
  });
  return { scheme: 'warstwowe', populationSize: strataOf.length, indices, probability, weight, expectedSize: allocation.reduce((a, b) => a + b, 0) };
}

/**
 * Średnia warstwowa z próby: w każdej warstwie zwykła średnia, potem średnia ważona udziałami warstw w CAŁOŚCI.
 * Wzór słowny: średnia = suma (udział warstwy × średnia w warstwie);
 *              błąd = pierwiastek z sumy (udział² × (1 − n_w / N_w) × wariancja w warstwie / n_w);
 *              przedział = średnia ± z × błąd.
 * values[i] i strataOf[i] opisują i-ty rekord PRÓBY; stratumSizes — wielkości warstw w całości.
 */
export function stratifiedMeanEstimate(
  values: ArrayLike<number>,
  strataOf: ArrayLike<number>,
  populationStratumSizes: readonly number[],
  level = 0.95,
): { mean: number; standardError: number; lower: number; upper: number; stratumMeans: number[]; stratumCounts: number[] } {
  checkLevel(level, 'stratifiedMeanEstimate');
  const H = populationStratumSizes.length;
  const grouped: number[][] = Array.from({ length: H }, () => []);
  for (let i = 0; i < values.length; i++) grouped[strataOf[i]].push(values[i]);
  const total = populationStratumSizes.reduce((a, b) => a + b, 0);
  let mean = 0;
  let variance = 0;
  const stratumMeans: number[] = [];
  const stratumCounts: number[] = [];
  grouped.forEach((g, h) => {
    const share = populationStratumSizes[h] / total;
    const mv = meanAndVariance(g);
    stratumMeans.push(mv.mean);
    stratumCounts.push(g.length);
    mean += share * mv.mean;
    const v = g.length > 1 ? mv.variance : 0;
    variance += (share * share * (1 - g.length / populationStratumSizes[h]) * v) / g.length;
  });
  const standardError = Math.sqrt(variance);
  const z = normalQuantile((1 + level) / 2);
  return { mean, standardError, lower: mean - z * standardError, upper: mean + z * standardError, stratumMeans, stratumCounts };
}

// ═════════════════════════════ grupowe, dwustopniowe, efekt schematu (5.8) ═════════════════════════════

/**
 * Próba dwustopniowa: najpierw prosta próba `groupsToDraw` grup z M (np. sesji), potem w każdej wylosowanej grupie
 * prosta próba `perGroup` rekordów (np. próbek pozycji; całą grupę, gdy jest mniejsza).
 * Szansa rekordu = (wylosowane grupy / M) × (wylosowane w grupie / wielkość grupy).
 */
export function twoStageSample(groupKeys: ArrayLike<number | string>, groupsToDraw: number, perGroup: number, rng: Rng): SampleDraw {
  const { codes, sizes } = groupCodes(groupKeys);
  const M = sizes.length;
  if (!Number.isInteger(groupsToDraw) || groupsToDraw < 0 || groupsToDraw > M) throw new Error(`twoStageSample: nie da się wylosować ${groupsToDraw} z ${M} grup`);
  checkCount(perGroup, 'twoStageSample', 'liczba rekordów na grupę');
  const members: number[][] = sizes.map(() => []);
  for (let i = 0; i < codes.length; i++) members[codes[i]].push(i);
  const pickedGroups = sampleIndices(M, groupsToDraw, rng).sort((a, b) => a - b);
  const firstStage = M > 0 ? groupsToDraw / M : 0;
  const chosen: { index: number; chance: number }[] = [];
  for (const g of pickedGroups) {
    const k = Math.min(perGroup, sizes[g]);
    const chance = firstStage * (k / sizes[g]);
    for (const j of sampleIndices(sizes[g], k, rng)) chosen.push({ index: members[g][j], chance });
  }
  chosen.sort((a, b) => a.index - b.index);
  let expectedSize = 0;
  for (let g = 0; g < M; g++) expectedSize += firstStage * Math.min(perGroup, sizes[g]);
  return {
    scheme: 'dwustopniowe',
    populationSize: groupKeys.length,
    indices: chosen.map((c) => c.index),
    probability: Float64Array.from(chosen, (c) => c.chance),
    weight: Float64Array.from(chosen, (c) => 1 / c.chance),
    expectedSize,
  };
}

/**
 * Korelacja wewnątrzgrupowa (intraclass correlation, ICC(1)) z jednoczynnikowej analizy wariancji.
 * Mówi, jak bardzo rekordy z tej samej grupy (sesji) są do siebie podobne: 0 — nic, 1 — identyczne.
 * Wzór słowny:
 *   zmienność między grupami (MSB) = suma (wielkość grupy × (średnia grupy − średnia całości)²) / (grupy − 1),
 *   zmienność wewnątrz grup (MSW) = suma (wartość − średnia jej grupy)² / (rekordy − grupy),
 *   typowa wielkość grupy n0 = (rekordy − suma wielkości² / rekordy) / (grupy − 1),
 *   ICC = (MSB − MSW) / (MSB + (n0 − 1) × MSW).
 */
export function intraclassCorrelation(values: ArrayLike<number>, groupKeys: ArrayLike<number | string>): {
  icc: number; betweenMeanSquare: number; withinMeanSquare: number; typicalGroupSize: number; groups: number;
} {
  if (values.length !== groupKeys.length) throw new Error('intraclassCorrelation: tyle wartości, ile kluczy grup');
  const { codes, sizes } = groupCodes(groupKeys);
  const k = sizes.length;
  const N = values.length;
  const sums = new Array<number>(k).fill(0);
  let grand = 0;
  for (let i = 0; i < N; i++) {
    sums[codes[i]] += values[i];
    grand += values[i];
  }
  grand /= N;
  const means = sums.map((s, g) => s / sizes[g]);
  let between = 0;
  for (let g = 0; g < k; g++) between += sizes[g] * (means[g] - grand) ** 2;
  let within = 0;
  for (let i = 0; i < N; i++) within += (values[i] - means[codes[i]]) ** 2;
  const betweenMeanSquare = between / (k - 1);
  const withinMeanSquare = within / (N - k);
  const sumSquaredSizes = sizes.reduce((a, m) => a + m * m, 0);
  const typicalGroupSize = (N - sumSquaredSizes / N) / (k - 1);
  const icc = (betweenMeanSquare - withinMeanSquare) / (betweenMeanSquare + (typicalGroupSize - 1) * withinMeanSquare);
  return { icc, betweenMeanSquare, withinMeanSquare, typicalGroupSize, groups: k };
}

/**
 * Efekt schematu (design effect) dla próby grupowej.
 * Wzór słowny: efekt schematu = 1 + (wielkość grupy − 1) × korelacja wewnątrzgrupowa.
 * Mówi, ile razy wariancja średniej jest większa niż przy tej samej liczbie NIEZALEŻNYCH obserwacji.
 * Przykład: 500 próbek na sesję, ICC = 0,2 → efekt = 1 + 499 × 0,2 = 100,8.
 */
export function designEffect(icc: number, clusterSize: number): { deff: number; steps: CalcStep[] } {
  const deff = 1 + (clusterSize - 1) * icc;
  return {
    deff,
    steps: [{ label: 'efekt schematu', words: `efekt schematu = 1 + (wielkość grupy − 1) × korelacja = 1 + (${fmt(clusterSize)} − 1) × ${fmt(icc)} = ${fmt(deff)}`, value: deff }],
  };
}

/**
 * Efektywna liczebność: ile niezależnych obserwacji „naprawdę" niesie próba.
 * Wzór słowny: efektywna liczebność = liczba obserwacji / efekt schematu.
 * Zadanie 5.8: 10 000 próbek z 20 sesji przy ICC 0,3 → efekt ≈ 150,7 → efektywnie ≈ 66 obserwacji.
 */
export function effectiveSampleSize(n: number, deff: number): { effective: number; steps: CalcStep[] } {
  const effective = n / deff;
  return {
    effective,
    steps: [{ label: 'efektywna liczebność', words: `efektywna liczebność = liczba obserwacji / efekt schematu = ${fmt(n)} / ${fmt(deff)} = ${fmt(effective)}`, value: effective }],
  };
}

/**
 * Średnia z próby grupowej (wylosowane całe grupy, np. sesje) z błędem liczonym NA GRUPACH.
 * Wzór słowny (estymator ilorazowy):
 *   średnia = suma wszystkich wartości / liczba wszystkich rekordów,
 *   reszta grupy = suma w grupie − średnia × wielkość grupy,
 *   błąd = pierwiastek z ((1 − k / K) × suma reszt² / (k × (k − 1))) / średnia wielkość grupy,
 *   naiwny błąd (jakby rekordy były niezależne) = odchylenie / pierwiastek z liczby rekordów,
 *   efekt schematu z danych = (błąd grupowy / błąd naiwny)² (bez poprawki 1 − k / K).
 * k — liczba grup w próbie, K — w całości (populationGroups; domyślnie nieskończenie wiele).
 */
export function clusterMeanEstimate(values: ArrayLike<number>, groupKeys: ArrayLike<number | string>, populationGroups = Infinity): {
  mean: number; standardError: number; naiveStandardError: number; deff: number; groups: number;
} {
  if (values.length !== groupKeys.length) throw new Error('clusterMeanEstimate: tyle wartości, ile kluczy grup');
  const { codes, sizes } = groupCodes(groupKeys);
  const k = sizes.length;
  const totals = new Array<number>(k).fill(0);
  for (let i = 0; i < values.length; i++) totals[codes[i]] += values[i];
  const n = values.length;
  const mean = totals.reduce((a, b) => a + b, 0) / n;
  const meanSize = n / k;
  let residualSquares = 0;
  for (let g = 0; g < k; g++) residualSquares += (totals[g] - mean * sizes[g]) ** 2;
  const varianceNoCorrection = residualSquares / (k * (k - 1)) / (meanSize * meanSize);
  const correction = Number.isFinite(populationGroups) ? 1 - k / populationGroups : 1;
  const naiveStandardError = Math.sqrt(meanAndVariance(values).variance / n);
  return {
    mean,
    standardError: Math.sqrt(varianceNoCorrection * correction),
    naiveStandardError,
    deff: varianceNoCorrection / (naiveStandardError * naiveStandardError),
    groups: k,
  };
}

// ═════════════════════════════ nierówne szanse i rzadkie zdarzenia (5.9, 5.10) ═════════════════════════════

function checkValuesAndProbs(values: ArrayLike<number>, probs: ArrayLike<number>, where: string): void {
  if (values.length !== probs.length) throw new Error(`${where}: tyle wartości, ile szans`);
  for (let i = 0; i < probs.length; i++) {
    if (!(probs[i] > 0 && probs[i] <= 1)) throw new Error(`${where}: szansa wylosowania musi być z przedziału (0, 1], dostałem ${probs[i]}`);
  }
}

/**
 * Estymator Horvitza–Thompsona sumy w całości.
 * Wzór słowny: suma w całości = suma po próbie (wartość / szansa wylosowania) = suma (wartość × waga).
 * Rekord wylosowany z szansą 1/10 „zastępuje" 10 rekordów całości. Nieobciążony przy DOWOLNYCH (znanych) szansach.
 * Błąd (dla losowania Poissona, każdy rekord niezależnie): pierwiastek z sumy ((1 − szansa) / szansa² × wartość²).
 * Liczba rekordów w całości: podaj same jedynki jako values.
 */
export function horvitzThompsonTotal(values: ArrayLike<number>, probs: ArrayLike<number>, level = 0.95): {
  total: number; standardError: number; lower: number; upper: number;
} {
  checkValuesAndProbs(values, probs, 'horvitzThompsonTotal');
  checkLevel(level, 'horvitzThompsonTotal');
  let total = 0;
  let variance = 0;
  for (let i = 0; i < values.length; i++) {
    const p = probs[i];
    total += values[i] / p;
    variance += ((1 - p) / (p * p)) * values[i] * values[i];
  }
  const standardError = Math.sqrt(variance);
  const z = normalQuantile((1 + level) / 2);
  return { total, standardError, lower: total - z * standardError, upper: total + z * standardError };
}

/** Średnia Horvitza–Thompsona: suma HT / znana liczebność całości N (błąd też dzielimy przez N). */
export function horvitzThompsonMean(values: ArrayLike<number>, probs: ArrayLike<number>, populationSize: number): { mean: number; standardError: number } {
  const ht = horvitzThompsonTotal(values, probs);
  return { mean: ht.total / populationSize, standardError: ht.standardError / populationSize };
}

/**
 * Estymator Hájka średniej — gdy liczebność całości nie jest znana (albo chcemy mniejszego rozrzutu).
 * Wzór słowny: średnia = suma (wartość / szansa) / suma (1 / szansa) = średnia ważona wagami 1 / szansa.
 * Mianownik to szacunek liczebności całości. Lekko obciążony przy małych próbach, ale zwykle stabilniejszy niż HT.
 * Błąd (linearyzacja, losowanie Poissona): pierwiastek z sumy ((1 − szansa) / szansa² × (wartość − średnia)²) / suma wag.
 */
export function hajekMean(values: ArrayLike<number>, probs: ArrayLike<number>): { mean: number; standardError: number; estimatedPopulation: number } {
  checkValuesAndProbs(values, probs, 'hajekMean');
  let weighted = 0;
  let weights = 0;
  for (let i = 0; i < values.length; i++) {
    weighted += values[i] / probs[i];
    weights += 1 / probs[i];
  }
  const mean = weighted / weights;
  let variance = 0;
  for (let i = 0; i < values.length; i++) {
    const p = probs[i];
    variance += ((1 - p) / (p * p)) * (values[i] - mean) ** 2;
  }
  return { mean, standardError: Math.sqrt(variance) / weights, estimatedPopulation: weights };
}

/**
 * Efektywna liczebność Kisha przy nierównych wagach.
 * Wzór słowny: efektywna liczebność = (suma wag)² / suma kwadratów wag;  efekt wag = liczba rekordów / efektywna liczebność.
 * Równe wagi → efektywna = liczba rekordów; kilka ogromnych wag → próba „działa" jak dużo mniejsza.
 */
export function kishEffectiveSize(weights: ArrayLike<number>): { effective: number; deff: number; steps: CalcStep[] } {
  let sum = 0;
  let sumSquares = 0;
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i];
    sumSquares += weights[i] * weights[i];
  }
  const effective = weights.length > 0 ? (sum * sum) / sumSquares : 0;
  const deff = weights.length / effective;
  return {
    effective,
    deff,
    steps: [
      { label: 'suma wag', words: `suma wag = ${fmt(sum)}`, value: sum },
      { label: 'suma kwadratów wag', words: `suma kwadratów wag = ${fmt(sumSquares)}`, value: sumSquares },
      { label: 'efektywna liczebność', words: `efektywna liczebność = (suma wag)² / suma kwadratów = ${fmt(sum)}² / ${fmt(sumSquares)} = ${fmt(effective)}`, value: effective },
    ],
  };
}

/**
 * Nadpróbkowanie rzadkich rekordów (np. błędów): rzadkie bierzemy z szansą rareRate (np. 1), zwykłe z commonRate (np. 0,1).
 * W próbie rzadkich jest „za dużo" — naiwny odsetek jest zawyżony. Korekta wagami:
 *   liczba rzadkich w całości = liczba rzadkich w próbie / rareRate,
 *   liczba wszystkich       = suma wag (rzadkie / rareRate + zwykłe / commonRate),
 *   odsetek rzadkich        = liczba rzadkich / liczba wszystkich   (estymator Hájka).
 */
export function oversampleRare(isRare: ArrayLike<number | boolean>, rareRate: number, commonRate: number, rng: Rng): SampleDraw & {
  trueRareCount: number; trueRareShare: number; naiveRareShare: number;
  estimatedRareCount: number; estimatedTotal: number; weightedRareShare: number;
} {
  checkRate(rareRate, 'oversampleRare');
  checkRate(commonRate, 'oversampleRare');
  const probs = new Float64Array(isRare.length);
  let trueRareCount = 0;
  for (let i = 0; i < isRare.length; i++) {
    const rare = Boolean(isRare[i]);
    if (rare) trueRareCount++;
    probs[i] = rare ? rareRate : commonRate;
  }
  const draw = drawFromProbabilities(probs, rng, 'nadpróbkowanie rzadkich');
  let rareInSample = 0;
  let estimatedRareCount = 0;
  let estimatedTotal = 0;
  draw.indices.forEach((idx, j) => {
    estimatedTotal += draw.weight[j];
    if (isRare[idx]) {
      rareInSample++;
      estimatedRareCount += draw.weight[j];
    }
  });
  return {
    ...draw,
    trueRareCount,
    trueRareShare: isRare.length > 0 ? trueRareCount / isRare.length : NaN,
    naiveRareShare: draw.indices.length > 0 ? rareInSample / draw.indices.length : NaN,
    estimatedRareCount,
    estimatedTotal,
    weightedRareShare: estimatedTotal > 0 ? estimatedRareCount / estimatedTotal : NaN,
  };
}

/**
 * Zero zdarzeń w n próbach — jak wysoka może być prawdziwa szansa?
 *   reguła trzech:     górna granica ≈ 3 / n  (dokładniej: −ln(1 − poziom) / n; dla 95% to 2,996 / n),
 *   dokładnie (jednostronnie): największa szansa p, przy której „zero na n" ma jeszcze szansę ≥ 1 − poziom:
 *                      (1 − p)^n = 1 − poziom  →  p = 1 − (1 − poziom)^(1/n)  (= scipy beta.ppf(poziom, 1, n)),
 *   dwustronny Clopper–Pearson (jak proportionCI 'clopper-pearson'): p = 1 − ((1 − poziom) / 2)^(1/n).
 * Zadanie 5.10: 0 awarii w 400 sesjach → szansa awarii najpewniej poniżej 3 / 400 = 0,75%.
 */
export function ruleOfThree(n: number, level = 0.95): {
  approximate: number; exactOneSided: number; exactTwoSided: number; steps: CalcStep[];
} {
  if (!(n >= 1)) throw new Error('ruleOfThree: liczba prób musi być co najmniej 1');
  checkLevel(level, 'ruleOfThree');
  const numerator = -Math.log(1 - level);
  const approximate = numerator / n;
  // 1 − (1 − poziom)^(1/n) liczone bez utraty cyfr dla dużych n: −expm1(ln(1 − poziom) / n)
  const exactOneSided = -Math.expm1(Math.log(1 - level) / n);
  const exactTwoSided = -Math.expm1(Math.log((1 - level) / 2) / n);
  return {
    approximate,
    exactOneSided,
    exactTwoSided,
    steps: [
      { label: 'licznik reguły', words: `licznik = −ln(1 − poziom) = −ln(${fmt(1 - level)}) = ${fmt(numerator)} (dla 95% to prawie 3)`, value: numerator },
      { label: 'reguła trzech', words: `górna granica ≈ licznik / liczba prób = ${fmt(numerator)} / ${fmt(n)} = ${fmt(approximate)}`, value: approximate },
      { label: 'dokładnie', words: `dokładnie: 1 − (1 − poziom)^(1 / liczba prób) = 1 − ${fmt(1 - level)}^(1 / ${fmt(n)}) = ${fmt(exactOneSided)}`, value: exactOneSided },
    ],
  };
}

// ═════════════════════════════ adaptacyjne (5.11) ═════════════════════════════

/**
 * Próbkowanie z limitem na okres (np. najwyżej 100 śladów na minutę): w okresie z c rekordami
 * bierzemy prostą próbę min(limit, c) rekordów. Szansa rekordu = min(1, limit / c) — w godzinach szczytu mniejsza.
 * Szansę zapisujemy przy każdym rekordzie; bez niej wykres liczby zdarzeń „spada" w szczycie (zadanie 5.11).
 * periodOf[i] — numer okresu rekordu i (dowolne liczby całkowite); okresy przetwarzamy rosnąco.
 */
export function adaptiveLimitSample(periodOf: ArrayLike<number>, limit: number, rng: Rng): SampleDraw & {
  periods: { period: number; count: number; kept: number; probability: number }[];
} {
  checkCount(limit, 'adaptiveLimitSample', 'limit');
  const members = new Map<number, number[]>();
  for (let i = 0; i < periodOf.length; i++) {
    const p = periodOf[i];
    let list = members.get(p);
    if (!list) {
      list = [];
      members.set(p, list);
    }
    list.push(i);
  }
  const periodsSorted = [...members.keys()].sort((a, b) => a - b);
  const chosen: { index: number; chance: number }[] = [];
  const periods: { period: number; count: number; kept: number; probability: number }[] = [];
  for (const p of periodsSorted) {
    const list = members.get(p)!;
    const kept = Math.min(limit, list.length);
    const chance = kept / list.length;
    for (const j of sampleIndices(list.length, kept, rng)) chosen.push({ index: list[j], chance });
    periods.push({ period: p, count: list.length, kept, probability: chance });
  }
  chosen.sort((a, b) => a.index - b.index);
  return {
    scheme: `limit ${limit} na okres`,
    populationSize: periodOf.length,
    indices: chosen.map((c) => c.index),
    probability: Float64Array.from(chosen, (c) => c.chance),
    weight: Float64Array.from(chosen, (c) => 1 / c.chance),
    expectedSize: chosen.length,
    periods,
  };
}

/**
 * Liczby rekordów w każdym okresie 0 … periods − 1 widziane z próby:
 *   naiwnie — ile rekordów próby wypadło w okresie (zależy od częstości próbkowania!),
 *   wagami  — suma wag rekordów próby w okresie (szacunek prawdziwej liczby, niezależny od częstości).
 * periodOf — numer okresu dla KAŻDEGO rekordu całości; indices i weights — z SampleDraw.
 */
export function countsByPeriod(periodOf: ArrayLike<number>, indices: ArrayLike<number>, weights: ArrayLike<number>, periods: number): {
  naive: number[]; weighted: number[];
} {
  const naive = new Array<number>(periods).fill(0);
  const weighted = new Array<number>(periods).fill(0);
  for (let j = 0; j < indices.length; j++) {
    const p = periodOf[indices[j]];
    if (p >= 0 && p < periods) {
      naive[p] += 1;
      weighted[p] += weights[j];
    }
  }
  return { naive, weighted };
}

// ═════════════════════════════ próbkowanie w czasie i aliasing (5.13) ═════════════════════════════

/**
 * Próbki sygnału okresowego wartość = cos(2π × częstość × czas + faza), brane co 1 / sampleRate sekundy
 * od chwili 0 do `duration` włącznie. Częstość w hercach (obrotach na sekundę), faza w radianach.
 */
export function samplePeriodicSignal(frequency: number, sampleRate: number, duration: number, phase = 0): { times: number[]; values: number[] } {
  if (!(sampleRate > 0)) throw new Error('samplePeriodicSignal: częstość próbkowania musi być dodatnia');
  const count = Math.floor(duration * sampleRate + 1e-9) + 1;
  const times: number[] = new Array(count);
  const values: number[] = new Array(count);
  for (let k = 0; k < count; k++) {
    const t = k / sampleRate;
    times[k] = t;
    values[k] = Math.cos(2 * Math.PI * frequency * t + phase);
  }
  return { times, values };
}

/**
 * Częstość pozorna (alias): jaką częstość „widać" po próbkowaniu z częstością sampleRate.
 * Wzór słowny: pozorna = częstość − częstość próbkowania × zaokrąglenie(częstość / częstość próbkowania);
 * wynik leży w przedziale (−połowa, +połowa częstości próbkowania]. Znak ma znaczenie dla obrotu:
 * ujemna pozorna = koło „kręci się wstecz". Dla zwykłego sygnału (cos) widać |pozorną|.
 * Przykład: koło 23 obroty/s filmowane 24 klatki/s → pozornie −1 obrót/s (wolno wstecz).
 */
export function aliasFrequency(frequency: number, sampleRate: number): number {
  if (!(sampleRate > 0)) throw new Error('aliasFrequency: częstość próbkowania musi być dodatnia');
  let apparent = frequency - sampleRate * Math.round(frequency / sampleRate);
  if (apparent <= -sampleRate / 2) apparent += sampleRate; // granica −połowa należy do +połowa
  return apparent;
}

/**
 * Najmniejsza częstość próbkowania, która zachowa zmianę o częstości maxFrequency.
 * Reguła: próbkuj PONAD dwa razy częściej niż najszybsza zmiana (granica Nyquista = 2 × częstość).
 * Dokładnie 2 × to za mało (można trafić zawsze w zera sygnału) — zwracamy granicę, którą trzeba przekroczyć.
 */
export function minimumSampleRate(maxFrequency: number): { nyquistRate: number; steps: CalcStep[] } {
  const nyquistRate = 2 * maxFrequency;
  return {
    nyquistRate,
    steps: [{ label: 'granica Nyquista', words: `próbkuj częściej niż 2 × najszybsza zmiana = 2 × ${fmt(maxFrequency)} = ${fmt(nyquistRate)} na sekundę`, value: nyquistRate }],
  };
}

/** Czy próbkowanie z częstością sampleRate zachowa sygnał o częstości frequency: częstość próbkowania > 2 × częstość. */
export function isSampledFastEnough(frequency: number, sampleRate: number): boolean {
  return sampleRate > 2 * Math.abs(frequency);
}

// ═════════════════════════════ ile próbek potrzeba (5.20) ═════════════════════════════

/** Wynik kalkulatora liczebności: liczba do użycia (w górę), wartość dokładna i rachunek krok po kroku. */
export interface SampleSizeResult {
  n: number;
  exact: number;
  steps: CalcStep[];
}

/** Zaokrąglenie liczebności w górę, odporne na szum zmiennoprzecinkowy (138,0000000001 → 138). */
function ceilSize(x: number): number {
  return Math.ceil(x - 1e-9) + 0; // „+ 0" zamienia −0 na 0
}

/** Mnożnik z: ile błędów standardowych w każdą stronę obejmuje dwustronny przedział na danym poziomie. */
function zStep(level: number): { z: number; step: CalcStep } {
  const z = normalQuantile((1 + level) / 2);
  return { z, step: { label: 'mnożnik z', words: `mnożnik z dla poziomu ${fmt(level * 100)}% = ${fmt(z)}`, value: z } };
}

/** Poprawka dla populacji skończonej w kalkulatorze: n = n0 / (1 + n0 / N). */
function finiteStep(n0: number, populationSize: number, steps: CalcStep[]): number {
  if (!Number.isFinite(populationSize)) return n0;
  const n = n0 / (1 + n0 / populationSize);
  steps.push({ label: 'poprawka dla populacji skończonej', words: `liczebność = n0 / (1 + n0 / całość) = ${fmt(n0)} / (1 + ${fmt(n0)} / ${fmt(populationSize)}) = ${fmt(n)}`, value: n });
  return n;
}

/**
 * Ile obserwacji, żeby średnia z próby leżała w odległości ±margin od prawdziwej (na danym poziomie ufności).
 * Wzór słowny: liczebność = (z × odchylenie / margines)².  Dwa razy mniejszy margines → cztery razy więcej danych.
 */
export function sampleSizeMean(sd: number, margin: number, level = 0.95, populationSize = Infinity): SampleSizeResult {
  checkLevel(level, 'sampleSizeMean');
  if (!(sd >= 0) || !(margin > 0)) throw new Error('sampleSizeMean: odchylenie ≥ 0 i margines > 0');
  const { z, step } = zStep(level);
  const n0 = ((z * sd) / margin) ** 2;
  const steps: CalcStep[] = [step, { label: 'liczebność', words: `n0 = (z × odchylenie / margines)² = (${fmt(z)} × ${fmt(sd)} / ${fmt(margin)})² = ${fmt(n0)}`, value: n0 }];
  const exact = finiteStep(n0, populationSize, steps);
  steps.push({ label: 'w górę', words: `zaokrąglamy w górę: ${ceilSize(exact)}`, value: ceilSize(exact) });
  return { n: ceilSize(exact), exact, steps };
}

/**
 * Ile obserwacji, żeby odsetek z próby leżał w odległości ±margin od prawdziwego.
 * Wzór słowny: liczebność = z² × odsetek × (1 − odsetek) / margines².
 * Najgorszy przypadek to odsetek 0,5. Zadanie 5.20: odsetek awarii ok. 2% z dokładnością ±0,5 punktu →
 * 1,96² × 0,02 × 0,98 / 0,005² ≈ 3012 sesji.
 */
export function sampleSizeProportion(p: number, margin: number, level = 0.95, populationSize = Infinity): SampleSizeResult {
  checkLevel(level, 'sampleSizeProportion');
  checkRate(p, 'sampleSizeProportion');
  if (!(margin > 0)) throw new Error('sampleSizeProportion: margines musi być dodatni');
  const { z, step } = zStep(level);
  const n0 = (z * z * p * (1 - p)) / (margin * margin);
  const steps: CalcStep[] = [step, {
    label: 'liczebność',
    words: `n0 = z² × odsetek × (1 − odsetek) / margines² = ${fmt(z)}² × ${fmt(p)} × ${fmt(1 - p)} / ${fmt(margin)}² = ${fmt(n0)}`,
    value: n0,
  }];
  const exact = finiteStep(n0, populationSize, steps);
  steps.push({ label: 'w górę', words: `zaokrąglamy w górę: ${ceilSize(exact)}`, value: ceilSize(exact) });
  return { n: ceilSize(exact), exact, steps };
}

/**
 * Ile obserwacji, żeby percentyl q z próby (np. q = 0,99 dla p99) był „na swoim miejscu":
 * żeby prawdziwy odsetek wartości poniżej niego różnił się od q najwyżej o margin.
 * Pomysł: liczba wartości poniżej prawdziwego percentyla ma rozkład dwumianowy (n, q), więc to ten sam rachunek co dla odsetka:
 *   liczebność = z² × q × (1 − q) / margines².
 * Z relative = true margines jest ułamkiem OGONA (1 − q): „p99 z błędem ±10% ogona" → margines = 0,1 × 0,01 = 0,001,
 *   liczebność = z² × q / ((1 − q) × względny margines²) — rośnie jak 1 / (1 − q): p99 wymaga ~5× więcej niż p95.
 * Dokładność wyrażona w JEDNOSTKACH wartości (ms) wymagałaby jeszcze gęstości rozkładu przy percentylu.
 */
export function sampleSizePercentile(q: number, margin: number, level = 0.95, relative = false): SampleSizeResult {
  checkLevel(level, 'sampleSizePercentile');
  if (!(q > 0 && q < 1)) throw new Error('sampleSizePercentile: q musi być z przedziału (0, 1)');
  if (!(margin > 0)) throw new Error('sampleSizePercentile: margines musi być dodatni');
  const { z, step } = zStep(level);
  const steps: CalcStep[] = [step];
  let absoluteMargin = margin;
  if (relative) {
    absoluteMargin = margin * (1 - q);
    steps.push({ label: 'margines w punktach', words: `margines = względny margines × ogon = ${fmt(margin)} × ${fmt(1 - q)} = ${fmt(absoluteMargin)}`, value: absoluteMargin });
  }
  const exact = (z * z * q * (1 - q)) / (absoluteMargin * absoluteMargin);
  steps.push({
    label: 'liczebność',
    words: `liczebność = z² × q × (1 − q) / margines² = ${fmt(z)}² × ${fmt(q)} × ${fmt(1 - q)} / ${fmt(absoluteMargin)}² = ${fmt(exact)}`,
    value: exact,
  });
  steps.push({ label: 'w górę', words: `zaokrąglamy w górę: ${ceilSize(exact)}`, value: ceilSize(exact) });
  return { n: ceilSize(exact), exact, steps };
}

/**
 * Ile obserwacji, żeby szansę rzadkiego zdarzenia zmierzyć z błędem WZGLĘDNYM ±relativeMargin (np. ±20%).
 * Wzór słowny: liczebność = z² × (1 − szansa) / (szansa × względny margines²);
 * w przybliżeniu trzeba zobaczyć z² / względny margines² zdarzeń (dla ±20% i 95%: ok. 96 zdarzeń).
 */
export function sampleSizeRareEvent(rate: number, relativeMargin: number, level = 0.95): SampleSizeResult & { expectedEvents: number } {
  checkLevel(level, 'sampleSizeRareEvent');
  if (!(rate > 0 && rate < 1)) throw new Error('sampleSizeRareEvent: szansa musi być z przedziału (0, 1)');
  if (!(relativeMargin > 0)) throw new Error('sampleSizeRareEvent: margines musi być dodatni');
  const { z, step } = zStep(level);
  const exact = (z * z * (1 - rate)) / (rate * relativeMargin * relativeMargin);
  const expectedEvents = exact * rate;
  return {
    n: ceilSize(exact),
    exact,
    expectedEvents,
    steps: [
      step,
      { label: 'liczebność', words: `liczebność = z² × (1 − szansa) / (szansa × margines²) = ${fmt(z)}² × ${fmt(1 - rate)} / (${fmt(rate)} × ${fmt(relativeMargin)}²) = ${fmt(exact)}`, value: exact },
      { label: 'oczekiwane zdarzenia', words: `trzeba zobaczyć ok. liczebność × szansa = ${fmt(expectedEvents)} zdarzeń`, value: expectedEvents },
    ],
  };
}

/**
 * Ile obserwacji, żeby zobaczyć zdarzenie o szansie `rate` CHOĆ RAZ z szansą `probability`.
 * Wzór słowny: szansa, że ani razu = (1 − szansa)^n;  chcemy ≤ 1 − probability  →  n = ln(1 − probability) / ln(1 − szansa).
 * Dla małych szans to ≈ 3 / szansa przy 95% (odwrotna strona reguły trzech).
 */
export function sampleSizeToSeeEvent(rate: number, probability = 0.95): SampleSizeResult {
  if (!(rate > 0 && rate < 1)) throw new Error('sampleSizeToSeeEvent: szansa musi być z przedziału (0, 1)');
  checkLevel(probability, 'sampleSizeToSeeEvent');
  const exact = Math.log1p(-probability) / Math.log1p(-rate);
  return {
    n: ceilSize(exact),
    exact,
    steps: [{
      label: 'liczebność',
      words: `liczebność = ln(1 − ${fmt(probability)}) / ln(1 − ${fmt(rate)}) = ${fmt(Math.log1p(-probability))} / ${fmt(Math.log1p(-rate))} = ${fmt(exact)} → ${ceilSize(exact)}`,
      value: exact,
    }],
  };
}

/** Mnożniki dla testu dwustronnego: z dla α/2 i z dla mocy. */
function powerSteps(alpha: number, power: number): { zAlpha: number; zPower: number; steps: CalcStep[] } {
  if (!(alpha > 0 && alpha < 1)) throw new Error(`poziom istotności musi być z przedziału (0, 1), dostałem ${alpha}`);
  if (!(power > 0 && power < 1)) throw new Error(`moc musi być z przedziału (0, 1), dostałem ${power}`);
  const zAlpha = normalQuantile(1 - alpha / 2);
  const zPower = normalQuantile(power);
  return {
    zAlpha,
    zPower,
    steps: [
      { label: 'mnożnik istotności', words: `z dla istotności ${fmt(alpha)} (dwustronnie) = ${fmt(zAlpha)}`, value: zAlpha },
      { label: 'mnożnik mocy', words: `z dla mocy ${fmt(power * 100)}% = ${fmt(zPower)}`, value: zPower },
    ],
  };
}

/**
 * Liczebność NA GRUPĘ do wykrycia różnicy dwóch średnich (test dwustronny, równe grupy, ten sam rozrzut).
 * Wzór słowny: na grupę = 2 × (z istotności + z mocy)² × odchylenie² / różnica².
 * Dla α = 0,05 i mocy 80%: 2 × (1,96 + 0,84)² ≈ 15,7, czyli na grupę ≈ 15,7 × (odchylenie / różnica)².
 */
export function sampleSizeTwoMeans(sd: number, difference: number, alpha = 0.05, power = 0.8): SampleSizeResult {
  if (!(sd > 0) || difference === 0) throw new Error('sampleSizeTwoMeans: odchylenie > 0 i różnica ≠ 0');
  const { zAlpha, zPower, steps } = powerSteps(alpha, power);
  const exact = (2 * (zAlpha + zPower) ** 2 * sd * sd) / (difference * difference);
  steps.push({
    label: 'na grupę',
    words: `na grupę = 2 × (${fmt(zAlpha)} + ${fmt(zPower)})² × ${fmt(sd)}² / ${fmt(difference)}² = ${fmt(exact)} → ${ceilSize(exact)}`,
    value: exact,
  });
  return { n: ceilSize(exact), exact, steps };
}

/**
 * Liczebność NA GRUPĘ do wykrycia różnicy dwóch odsetków (test dwustronny z łączonym odsetkiem, równe grupy).
 * Wzór słowny: średni odsetek = (p1 + p2) / 2;
 *   na grupę = (z istotności × √(2 × średni × (1 − średni)) + z mocy × √(p1 × (1 − p1) + p2 × (1 − p2)))² / (p1 − p2)².
 */
export function sampleSizeTwoProportions(p1: number, p2: number, alpha = 0.05, power = 0.8): SampleSizeResult {
  checkRate(p1, 'sampleSizeTwoProportions');
  checkRate(p2, 'sampleSizeTwoProportions');
  if (p1 === p2) throw new Error('sampleSizeTwoProportions: odsetki muszą się różnić');
  const { zAlpha, zPower, steps } = powerSteps(alpha, power);
  const average = (p1 + p2) / 2;
  const nullPart = zAlpha * Math.sqrt(2 * average * (1 - average));
  const altPart = zPower * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2));
  const exact = (nullPart + altPart) ** 2 / (p1 - p2) ** 2;
  steps.push({ label: 'średni odsetek', words: `średni odsetek = (${fmt(p1)} + ${fmt(p2)}) / 2 = ${fmt(average)}`, value: average });
  steps.push({
    label: 'na grupę',
    words: `na grupę = (${fmt(nullPart)} + ${fmt(altPart)})² / ${fmt(p1 - p2)}² = ${fmt(exact)} → ${ceilSize(exact)}`,
    value: exact,
  });
  return { n: ceilSize(exact), exact, steps };
}

/**
 * Moc testu różnicy dwóch średnich przy n na grupę (przybliżenie normalne, znany rozrzut).
 * Wzór słowny: błąd różnicy = odchylenie × √(2 / n);  moc = Φ(|różnica| / błąd − z) + Φ(−|różnica| / błąd − z),
 * Φ — dystrybuanta rozkładu normalnego, z — mnożnik istotności (dwustronnie).
 */
export function powerTwoMeans(nPerGroup: number, sd: number, difference: number, alpha = 0.05): number {
  const zAlpha = normalQuantile(1 - alpha / 2);
  const shift = Math.abs(difference) / (sd * Math.sqrt(2 / nPerGroup));
  return normalCdf(shift - zAlpha) + normalCdf(-shift - zAlpha);
}

/** Moc testu różnicy dwóch odsetków (łączony odsetek pod hipotezą zerową) — odwrotność sampleSizeTwoProportions. */
export function powerTwoProportions(nPerGroup: number, p1: number, p2: number, alpha = 0.05): number {
  const zAlpha = normalQuantile(1 - alpha / 2);
  const average = (p1 + p2) / 2;
  const nullSe = Math.sqrt((2 * average * (1 - average)) / nPerGroup);
  const altSe = Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / nPerGroup);
  const diff = Math.abs(p1 - p2);
  return normalCdf((diff - zAlpha * nullSe) / altSe) + normalCdf((-diff - zAlpha * nullSe) / altSe);
}

/** Wynik symulacji potwierdzającej: jaki odsetek powtórzeń „udał się" i z jakim błędem (Monte Carlo). */
export interface SimulationShare {
  share: number;
  trials: number;
  standardError: number;
}

function shareResult(successes: number, trials: number): SimulationShare {
  const share = successes / trials;
  return { share, trials, standardError: Math.sqrt((share * (1 - share)) / trials) };
}

/**
 * Symulacja do sampleSizeMean: `trials` razy losujemy n wartości z rozkładu normalnego (średnia 0, odchylenie sd)
 * i liczymy, jak często średnia z próby trafiła w ±margin. Przy n z kalkulatora wychodzi ≈ poziom ufności.
 */
export function simulateMeanMargin(sd: number, margin: number, n: number, trials: number, rng: Rng): SimulationShare {
  let hits = 0;
  for (let t = 0; t < trials; t++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += rng.normal(0, sd);
    if (Math.abs(sum / n) <= margin) hits++;
  }
  return shareResult(hits, trials);
}

/** Symulacja do sampleSizeProportion: jak często |odsetek z próby − p| ≤ margin (liczba trafień z rozkładu dwumianowego). */
export function simulateProportionMargin(p: number, margin: number, n: number, trials: number, rng: Rng): SimulationShare {
  let hits = 0;
  for (let t = 0; t < trials; t++) {
    const k = sampleBinomial(rng, n, p);
    if (Math.abs(k / n - p) <= margin + 1e-12) hits++;
  }
  return shareResult(hits, trials);
}

/**
 * Symulacja do sampleSizePercentile: dane jednostajne z (0, 1) (wtedy „prawdziwy odsetek poniżej x" = x),
 * percentyl z próby = wartość na miejscu k = ⌈q × n⌉ w szeregu. Sukces: leży w [q − margin, q + margin].
 * Zamiast sortować n liczb losujemy tylko, ILE z nich wpadło poniżej q − margin i ile w pas [q − margin, q + margin]
 * (to dokładnie ten sam rozkład: dwa losowania dwumianowe) — dzięki temu działa szybko także dla p99 i n ~ 100 000.
 */
export function simulatePercentileMargin(q: number, margin: number, n: number, trials: number, rng: Rng): SimulationShare {
  const low = Math.max(0, q - margin);
  const high = Math.min(1, q + margin);
  const rank = Math.max(1, Math.ceil(q * n - 1e-9));
  let hits = 0;
  for (let t = 0; t < trials; t++) {
    const below = sampleBinomial(rng, n, low);
    const restShare = low < 1 ? (high - low) / (1 - low) : 0;
    const inBand = sampleBinomial(rng, n - below, Math.min(1, restShare));
    // wartość na miejscu `rank` leży w pasie, gdy poniżej pasa jest mniej niż rank wartości, a z pasem — co najmniej rank
    if (below < rank && below + inBand >= rank) hits++;
  }
  return shareResult(hits, trials);
}

/**
 * Symulacja rzadkiego zdarzenia: `trials` razy n prób z szansą rate.
 * Zwraca: jak często zdarzenie pojawiło się choć raz (do sampleSizeToSeeEvent) i jak często
 * zmierzona szansa trafiła w ±relativeMargin × rate (do sampleSizeRareEvent).
 */
export function simulateRareEvent(rate: number, n: number, trials: number, rng: Rng, relativeMargin = 0.2): {
  seenAtLeastOnce: SimulationShare; withinMargin: SimulationShare;
} {
  let seen = 0;
  let within = 0;
  for (let t = 0; t < trials; t++) {
    const k = sampleBinomial(rng, n, rate);
    if (k > 0) seen++;
    if (Math.abs(k / n - rate) <= relativeMargin * rate + 1e-15) within++;
  }
  return { seenAtLeastOnce: shareResult(seen, trials), withinMargin: shareResult(within, trials) };
}

/**
 * Symulacja mocy dla dwóch średnich: dwie grupy po n wartości normalnych (różnica średnich `difference`, odchylenie sd),
 * test z = różnica średnich / √(wariancja A / n + wariancja B / n), odrzucamy, gdy |z| > mnożnik istotności.
 * Odsetek odrzuceń ≈ moc z powerTwoMeans (przy małym n trochę więcej, bo z zamiast t).
 */
export function simulatePowerTwoMeans(nPerGroup: number, sd: number, difference: number, alpha: number, trials: number, rng: Rng): SimulationShare {
  const zAlpha = normalQuantile(1 - alpha / 2);
  const a = new Float64Array(nPerGroup);
  const b = new Float64Array(nPerGroup);
  let rejections = 0;
  for (let t = 0; t < trials; t++) {
    for (let i = 0; i < nPerGroup; i++) a[i] = rng.normal(0, sd);
    for (let i = 0; i < nPerGroup; i++) b[i] = rng.normal(difference, sd);
    const A = meanAndVariance(a);
    const B = meanAndVariance(b);
    const z = (B.mean - A.mean) / Math.sqrt(A.variance / nPerGroup + B.variance / nPerGroup);
    if (Math.abs(z) > zAlpha) rejections++;
  }
  return shareResult(rejections, trials);
}

/** Symulacja mocy dla dwóch odsetków: liczby trafień z rozkładów dwumianowych, test z z łączonym odsetkiem. */
export function simulatePowerTwoProportions(nPerGroup: number, p1: number, p2: number, alpha: number, trials: number, rng: Rng): SimulationShare {
  const zAlpha = normalQuantile(1 - alpha / 2);
  let rejections = 0;
  for (let t = 0; t < trials; t++) {
    const k1 = sampleBinomial(rng, nPerGroup, p1);
    const k2 = sampleBinomial(rng, nPerGroup, p2);
    const pooled = (k1 + k2) / (2 * nPerGroup);
    const se = Math.sqrt((pooled * (1 - pooled) * 2) / nPerGroup);
    if (se > 0 && Math.abs((k1 - k2) / nPerGroup) / se > zAlpha) rejections++;
  }
  return shareResult(rejections, trials);
}

// ═════════════════════════════ skalowanie do całości (5.22) ═════════════════════════════

/**
 * Z próby procentowej do całości: ile takich rekordów jest w całej bazie.
 * Wzór słowny: szacunek = liczba w próbie / szansa wylosowania;
 *   błąd = pierwiastek z (liczba w próbie × (1 − szansa)) / szansa;
 *   przedział = szacunek ± z × błąd (dolna granica nie mniejsza niż liczba w próbie — tyle na pewno jest).
 * Zadanie 5.22: 37 błędów w próbie 2% → szacunek 1850, błąd ≈ 301, przedział ≈ 1260…2440.
 */
export function scaleUpCount(sampleCount: number, rate: number, level = 0.95): {
  estimate: number; standardError: number; lower: number; upper: number; steps: CalcStep[];
} {
  checkCount(sampleCount, 'scaleUpCount', 'liczba w próbie');
  if (!(rate > 0 && rate <= 1)) throw new Error('scaleUpCount: szansa wylosowania musi być z przedziału (0, 1]');
  checkLevel(level, 'scaleUpCount');
  const estimate = sampleCount / rate;
  const standardError = Math.sqrt(sampleCount * (1 - rate)) / rate;
  const { z, step } = zStep(level);
  const lower = Math.max(sampleCount, estimate - z * standardError);
  const upper = estimate + z * standardError;
  return {
    estimate,
    standardError,
    lower,
    upper,
    steps: [
      { label: 'szacunek', words: `szacunek = liczba w próbie / szansa = ${fmt(sampleCount)} / ${fmt(rate)} = ${fmt(estimate)}`, value: estimate },
      { label: 'błąd', words: `błąd = √(${fmt(sampleCount)} × (1 − ${fmt(rate)})) / ${fmt(rate)} = ${fmt(standardError)}`, value: standardError },
      step,
      { label: 'przedział', words: `przedział = ${fmt(estimate)} ± ${fmt(z)} × ${fmt(standardError)} = ${fmt(lower)} … ${fmt(upper)}`, value: upper - lower },
    ],
  };
}

// ═════════════════════════════ reprezentatywność (5.23) ═════════════════════════════

/**
 * Chi-kwadrat zgodności składu próby z całością (np. udziały klas sprzętu).
 * Wzór słowny: oczekiwane w kategorii = liczebność próby × udział w całości;
 *   statystyka = suma (obserwowane − oczekiwane)² / oczekiwane;  stopnie swobody = kategorie − 1;
 *   wartość p = szansa na tak dużą statystykę, gdyby próba była losowa (prawy ogon chi-kwadrat).
 * Zgodne ze scipy.stats.chisquare(obserwowane, oczekiwane).
 */
export function compositionChiSquare(sampleCounts: readonly number[], populationShares: readonly number[]): {
  statistic: number; df: number; pValue: number;
  rows: { observed: number; expected: number; observedShare: number; expectedShare: number }[];
} {
  if (sampleCounts.length !== populationShares.length) throw new Error('compositionChiSquare: tyle liczebności, ile udziałów');
  const base = chiSquareCounts(sampleCounts, populationShares);
  const total = sampleCounts.reduce((a, b) => a + b, 0);
  const shareTotal = populationShares.reduce((a, b) => a + b, 0);
  return {
    statistic: base.statistic,
    df: base.df,
    pValue: chi2Sf(base.statistic, base.df),
    rows: sampleCounts.map((observed, i) => ({
      observed,
      expected: base.expected[i],
      observedShare: observed / total,
      expectedShare: populationShares[i] / shareTotal,
    })),
  };
}

/**
 * Niezgodność proporcji próby (sample ratio mismatch, SRM): czy podział na grupy zgadza się z zamierzonym
 * (np. 50/50). To ten sam chi-kwadrat zgodności; przy dużych liczbach nawet 50,6% / 49,4% bywa alarmem.
 * Zwyczajowy próg alarmu: wartość p < 0,001 (wtedy nie ufamy wynikom eksperymentu — sampler jest popsuty).
 */
export function sampleRatioMismatch(counts: readonly number[], expectedShares: readonly number[], threshold = 0.001): {
  statistic: number; df: number; pValue: number; mismatch: boolean; observedShares: number[]; steps: CalcStep[];
} {
  const result = compositionChiSquare(counts, expectedShares);
  const steps: CalcStep[] = result.rows.map((r, i) => ({
    label: `grupa ${i + 1}`,
    words: `grupa ${i + 1}: (${fmt(r.observed)} − ${fmt(r.expected)})² / ${fmt(r.expected)} = ${fmt((r.observed - r.expected) ** 2 / r.expected)}`,
    value: (r.observed - r.expected) ** 2 / r.expected,
  }));
  steps.push({ label: 'statystyka', words: `statystyka = suma = ${fmt(result.statistic)}, wartość p = ${fmt(result.pValue)}`, value: result.statistic });
  return {
    statistic: result.statistic,
    df: result.df,
    pValue: result.pValue,
    mismatch: result.pValue < threshold,
    observedShares: result.rows.map((r) => r.observedShare),
    steps,
  };
}

/** Funkcja przeżycia rozkładu granicznego Kołmogorowa: szansa, że √n × D > x (scipy.stats.kstwobign.sf). */
function kolmogorovSf(x: number): number {
  if (x <= 0) return 1;
  if (x < 1) {
    // dla małych x szereg „z drugiej strony": 1 − √(2π) / x × suma exp(−(2k − 1)² π² / (8x²))
    let sum = 0;
    for (let k = 1; k <= 20; k++) sum += Math.exp(-((2 * k - 1) ** 2) * Math.PI * Math.PI / (8 * x * x));
    return 1 - (Math.sqrt(2 * Math.PI) / x) * sum;
  }
  // 2 × suma (−1)^(k − 1) × exp(−2 k² x²)
  let sum = 0;
  for (let k = 1; k <= 100; k++) {
    const term = Math.exp(-2 * k * k * x * x);
    sum += k % 2 === 1 ? term : -term;
    if (term < 1e-17) break;
  }
  return Math.min(1, Math.max(0, 2 * sum));
}

/**
 * Test Kołmogorowa–Smirnowa dla dwóch prób: czy obie pochodzą z tego samego rozkładu (np. czasy sesji w próbie i w całości).
 * Wzór słowny: statystyka D = największa pionowa odległość między schodkami (dystrybuantami empirycznymi) obu prób.
 * Wartość p:
 *   dokładna (n × m ≤ 1 000 000): szansa, że przy losowym przemieszaniu obu prób odległość będzie co najmniej taka;
 *     liczymy ją, przechodząc po wszystkich ścieżkach „bierz z A albo z B" (jak scipy ks_2samp(method='exact'));
 *   asymptotyczna (większe próby): wzór graniczny Kołmogorowa dla √(n × m / (n + m)) × D.
 * Zwraca też miejsce (wartość), w którym schodki są najdalej od siebie.
 */
export function ksTwoSample(a: ArrayLike<number>, b: ArrayLike<number>): {
  statistic: number; pValue: number; method: 'exact' | 'asymptotic'; location: number;
} {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) throw new Error('ksTwoSample: obie próby muszą być niepuste');
  const sa = Float64Array.from(a).sort();
  const sb = Float64Array.from(b).sort();
  // przejście po połączonym szeregu; przy remisach przesuwamy obie próby za całą grupę równych wartości
  let i = 0;
  let j = 0;
  let maxGap = 0; // w jednostkach 1 / (n × m): |i × m − j × n|
  let location = NaN;
  while (i < n || j < m) {
    const value = j >= m || (i < n && sa[i] <= sb[j]) ? sa[i] : sb[j];
    while (i < n && sa[i] === value) i++;
    while (j < m && sb[j] === value) j++;
    const gap = Math.abs(i * m - j * n);
    if (gap > maxGap) {
      maxGap = gap;
      location = value;
    }
  }
  const statistic = maxGap / (n * m);
  if (maxGap === 0) return { statistic: 0, pValue: 1, method: n * m <= 1e6 ? 'exact' : 'asymptotic', location };
  if (n * m <= 1e6) {
    // szansa, że losowa ścieżka przez siatkę (n + 1) × (m + 1) ani razu nie dotknie |i × m − j × n| ≥ maxGap
    const row = new Float64Array(m + 1);
    for (let x = 0; x <= n; x++) {
      for (let y = 0; y <= m; y++) {
        let p: number;
        if (x === 0 && y === 0) p = 1;
        else {
          p = 0;
          if (x > 0) p += row[y] * ((n - x + 1) / (n - x + 1 + m - y)); // przyszliśmy z (x − 1, y): krok „z A"
          if (y > 0) p += row[y - 1] * ((m - y + 1) / (n - x + m - y + 1)); // z (x, y − 1): krok „z B"
        }
        if (Math.abs(x * m - y * n) >= maxGap) p = 0;
        row[y] = p;
      }
    }
    return { statistic, pValue: Math.min(1, Math.max(0, 1 - row[m])), method: 'exact', location };
  }
  const effective = (n * m) / (n + m);
  return { statistic, pValue: kolmogorovSf(Math.sqrt(effective) * statistic), method: 'asymptotic', location };
}

// ═════════════════════════════ podpróbka z dużej bazy (5.21) ═════════════════════════════

/**
 * Losowe bloki: tabela pocięta na bloki po `blockSize` kolejnych wierszy; każdy blok trafia do próby z szansą rate
 * razem ze WSZYSTKIMI swoimi wierszami. Tak działa TABLESAMPLE SYSTEM w BigQuery (blokami danych) — to próba grupowa:
 * szybka, ale gdy wiersze w bloku są podobne (np. zapisane w tej samej godzinie), błąd jest dużo większy niż przy losowych wierszach.
 */
export function blockSample(rowCount: number, blockSize: number, rate: number, rng: Rng): SampleDraw & { blocksTaken: number[] } {
  checkCount(rowCount, 'blockSample', 'liczba wierszy');
  if (!Number.isInteger(blockSize) || blockSize < 1) throw new Error('blockSample: wielkość bloku musi być dodatnią liczbą całkowitą');
  checkRate(rate, 'blockSample');
  const indices: number[] = [];
  const blocksTaken: number[] = [];
  const blocks = Math.ceil(rowCount / blockSize);
  for (let block = 0; block < blocks; block++) {
    if (rng.float() < rate) {
      blocksTaken.push(block);
      const end = Math.min(rowCount, (block + 1) * blockSize);
      for (let i = block * blockSize; i < end; i++) indices.push(i);
    }
  }
  return { ...drawWithConstantChance(`bloki po ${blockSize}`, rowCount, indices, rate), blocksTaken };
}

/** Jedna miara w tabeli „co przeżywa podpróbkowanie". */
export interface SurvivalRow {
  name: string;
  /** Wartość policzona na całości. */
  full: number;
  /** Średnia wartość tej miary policzonej na podpróbkach (po ewentualnym przeskalowaniu). */
  meanEstimate: number;
  /** Obciążenie = średni szacunek − prawda; względne = obciążenie / |prawda|. */
  bias: number;
  relativeBias: number;
  /** Rozrzut szacunków między podpróbkami (odchylenie). */
  spread: number;
  /** Przeżywa = średnio myli się o mniej niż `tolerance` (domyślnie 3%) prawdziwej wartości. */
  survives: boolean;
}

/**
 * Co przeżywa podpróbkowanie: `trials` razy bierzemy próbę procentową (każdy wiersz z szansą rate)
 * i liczymy na niej miary. Porównanie ze średnią po podpróbkach pokazuje OBCIĄŻENIE na danych:
 *   średnia, odsetek powyżej progu, mediana, liczba / szansa — przeżywają (średnio trafiają w prawdę);
 *   maksimum, p99 przy małej próbie, liczba unikalnych (także podzielona przez szansę) — nie przeżywają.
 * options.threshold — próg dla odsetka (domyślnie 90. percentyl całości); options.keys — klucze do liczenia
 * unikalnych (domyślnie same wartości); options.tolerance — granica „przeżywa" dla |względnego obciążenia|.
 */
export function subsampleSurvival(
  values: ArrayLike<number>,
  rate: number,
  trials: number,
  rng: Rng,
  options: { threshold?: number; keys?: ArrayLike<number | string>; tolerance?: number } = {},
): SurvivalRow[] {
  checkRate(rate, 'subsampleSurvival');
  const N = values.length;
  const keys = options.keys ?? values;
  if (keys.length !== N) throw new Error('subsampleSurvival: tyle kluczy, ile wartości');
  const tolerance = options.tolerance ?? 0.03;
  const fullSorted = Float64Array.from(values).sort();
  const threshold = options.threshold ?? percentileSorted(fullSorted, 90);

  type Measure = { name: string; compute: (sorted: Float64Array, distinct: number, aboveShare: number) => number };
  const measures: Measure[] = [
    { name: 'średnia', compute: (s) => s.reduce((a, v) => a + v, 0) / s.length },
    { name: 'odsetek powyżej progu', compute: (_s, _d, above) => above },
    { name: 'mediana', compute: (s) => percentileSorted(s, 50) },
    { name: 'liczba / szansa', compute: (s) => s.length / rate },
    { name: 'p99', compute: (s) => percentileSorted(s, 99) },
    { name: 'maksimum', compute: (s) => s[s.length - 1] },
    { name: 'liczba unikalnych', compute: (_s, d) => d },
    { name: 'liczba unikalnych / szansa', compute: (_s, d) => d / rate },
  ];
  const countDistinct = (picked: ArrayLike<number>): number => {
    const set = new Set<number | string>();
    for (let j = 0; j < picked.length; j++) set.add(keys[picked[j]]);
    return set.size;
  };
  const shareAbove = (sorted: Float64Array): number => {
    let c = 0;
    for (let j = 0; j < sorted.length; j++) if (sorted[j] > threshold) c++;
    return c / sorted.length;
  };
  const allIndices = Array.from({ length: N }, (_, i) => i);
  const fullValues = measures.map((m) => m.compute(fullSorted, countDistinct(allIndices), shareAbove(fullSorted)));
  // dla miar „liczba / szansa" prawda to liczba w całości, nie podzielona przez szansę
  fullValues[3] = N;
  fullValues[7] = countDistinct(allIndices);

  const sums = new Array<number>(measures.length).fill(0);
  const sumSquares = new Array<number>(measures.length).fill(0);
  let validTrials = 0;
  for (let t = 0; t < trials; t++) {
    const picked: number[] = [];
    for (let i = 0; i < N; i++) if (rng.float() < rate) picked.push(i);
    if (picked.length === 0) continue;
    validTrials++;
    const sorted = Float64Array.from(picked, (i) => values[i]).sort();
    const distinct = countDistinct(picked);
    const above = shareAbove(sorted);
    measures.forEach((m, k) => {
      const v = m.compute(sorted, distinct, above);
      sums[k] += v;
      sumSquares[k] += v * v;
    });
  }
  return measures.map((m, k) => {
    const meanEstimate = sums[k] / validTrials;
    const variance = Math.max(0, sumSquares[k] / validTrials - meanEstimate * meanEstimate);
    const bias = meanEstimate - fullValues[k];
    const relativeBias = fullValues[k] !== 0 ? bias / Math.abs(fullValues[k]) : bias;
    return { name: m.name, full: fullValues[k], meanEstimate, bias, relativeBias, spread: Math.sqrt(variance), survives: Math.abs(relativeBias) < tolerance };
  });
}

/**
 * Szansa, że kategoria z `count` rekordami zniknie z próby procentowej (żaden jej rekord nie trafi).
 * Wzór słowny: szansa zniknięcia = (1 − szansa wylosowania)^liczba rekordów.
 * Kategoria z 10 rekordami przy próbie 5% znika w ok. 60% przypadków — rzadkie kategorie nie przeżywają.
 */
export function categoryVanishChance(count: number, rate: number): number {
  checkRate(rate, 'categoryVanishChance');
  return Math.pow(1 - rate, count);
}

/**
 * Złączenie dwóch osobno próbkowanych tabel po kluczu (np. sesje × zdarzenia po id sesji). Każda tabela ma po
 * jednym wierszu na klucz 0 … keyCount − 1.
 *   niezależnie (RAND() w każdej tabeli osobno): klucz przetrwa złączenie z szansą rateA × rateB — z 10% i 10% zostaje 1%;
 *   tym samym skrótem (ta sama sól, ten sam próg względem klucza): próby są zagnieżdżone, przetrwa min(rateA, rateB).
 * Zwraca liczby wierszy złączenia i ich wartości oczekiwane oraz „naiwne przeskalowanie" przez jedną szansę.
 */
export function sampledJoin(keyCount: number, rateA: number, rateB: number, rng: Rng, salt = 0): {
  fullJoin: number;
  independentJoin: number; independentExpected: number; naiveScaledIndependent: number;
  hashedJoin: number; hashedExpected: number;
} {
  checkCount(keyCount, 'sampledJoin', 'liczba kluczy');
  checkRate(rateA, 'sampledJoin');
  checkRate(rateB, 'sampledJoin');
  let independentJoin = 0;
  let hashedJoin = 0;
  const thresholdA = Math.round(rateA * 10000);
  const thresholdB = Math.round(rateB * 10000);
  for (let key = 0; key < keyCount; key++) {
    const inA = rng.float() < rateA;
    const inB = rng.float() < rateB;
    if (inA && inB) independentJoin++;
    const bucket = hashBucket(key, 10000, salt);
    if (bucket < thresholdA && bucket < thresholdB) hashedJoin++;
  }
  return {
    fullJoin: keyCount,
    independentJoin,
    independentExpected: keyCount * rateA * rateB,
    naiveScaledIndependent: rateA > 0 ? independentJoin / rateA : NaN,
    hashedJoin,
    hashedExpected: keyCount * Math.min(rateA, rateB),
  };
}

// ═════════════════════════════ Monte Carlo (5.24) ═════════════════════════════

/** Wynik szacunku Monte Carlo: wartość, błąd standardowy, liczba wywołań funkcji. */
export interface MonteCarloEstimate {
  estimate: number;
  standardError: number;
  evaluations: number;
}

/**
 * Pole albo objętość kształtu przez rzucanie punktów w pudełko, które go zawiera.
 * Wzór słowny: objętość ≈ objętość pudełka × trafienia / liczba punktów;
 *   błąd = objętość pudełka × pierwiastek z (odsetek trafień × (1 − odsetek) / liczba punktów).
 * isInside dostaje NOWĄ tablicę współrzędnych dla każdego punktu (można ją zapamiętać do rysowania).
 */
export function monteCarloVolume(isInside: (point: number[]) => boolean, box: Box, n: number, rng: Rng, level = 0.95): MonteCarloEstimate & {
  hits: number; boxVolume: number; lower: number; upper: number; steps: CalcStep[];
} {
  if (box.min.length !== box.max.length) throw new Error('monteCarloVolume: pudełko musi mieć tyle samo współrzędnych min i max');
  if (!(n >= 1)) throw new Error('monteCarloVolume: potrzeba co najmniej jednego punktu');
  checkLevel(level, 'monteCarloVolume');
  const dims = box.min.length;
  let boxVolume = 1;
  for (let d = 0; d < dims; d++) boxVolume *= box.max[d] - box.min[d];
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const point = new Array<number>(dims);
    for (let d = 0; d < dims; d++) point[d] = box.min[d] + (box.max[d] - box.min[d]) * rng.float();
    if (isInside(point)) hits++;
  }
  const share = hits / n;
  const estimate = boxVolume * share;
  const standardError = boxVolume * Math.sqrt((share * (1 - share)) / n);
  const { z, step } = zStep(level);
  return {
    estimate,
    standardError,
    evaluations: n,
    hits,
    boxVolume,
    lower: estimate - z * standardError,
    upper: estimate + z * standardError,
    steps: [
      { label: 'odsetek trafień', words: `odsetek trafień = trafienia / punkty = ${fmt(hits)} / ${fmt(n)} = ${fmt(share)}`, value: share },
      { label: 'szacunek', words: `objętość ≈ objętość pudełka × odsetek = ${fmt(boxVolume)} × ${fmt(share)} = ${fmt(estimate)}`, value: estimate },
      { label: 'błąd', words: `błąd = ${fmt(boxVolume)} × √(${fmt(share)} × ${fmt(1 - share)} / ${fmt(n)}) = ${fmt(standardError)}`, value: standardError },
      step,
    ],
  };
}

/** Zwykłe Monte Carlo całki f na odcinku (0, 1): średnia f(u) z n losowych u; błąd = odchylenie / √n. */
export function monteCarloIntegral(f: (u: number) => number, n: number, rng: Rng): MonteCarloEstimate {
  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) values[i] = f(rng.float());
  const { mean, variance } = meanAndVariance(values);
  return { estimate: mean, standardError: Math.sqrt(variance / n), evaluations: n };
}

/**
 * Monte Carlo warstwowe: odcinek (0, 1) dzielimy na `strata` równych kawałków i w każdym losujemy `perStratum` punktów.
 * Wzór słowny: szacunek = średnia ze średnich warstw;  błąd = pierwiastek z sumy (wariancja w warstwie / perStratum) / liczba warstw.
 * Losowość „rozkłada się równo" — znika rozrzut wynikający z tego, że punkty skupiły się w jednej części odcinka.
 */
export function stratifiedMonteCarlo(f: (u: number) => number, strata: number, perStratum: number, rng: Rng): MonteCarloEstimate {
  if (!(perStratum >= 2)) throw new Error('stratifiedMonteCarlo: potrzeba co najmniej 2 punktów na warstwę (do błędu)');
  let estimate = 0;
  let variance = 0;
  const values = new Float64Array(perStratum);
  for (let h = 0; h < strata; h++) {
    for (let i = 0; i < perStratum; i++) values[i] = f((h + rng.float()) / strata);
    const mv = meanAndVariance(values);
    estimate += mv.mean / strata;
    variance += mv.variance / perStratum / (strata * strata);
  }
  return { estimate, standardError: Math.sqrt(variance), evaluations: strata * perStratum };
}

/**
 * Pary przeciwstawne (antithetic variates): dla każdego losowego u liczymy f(u) i f(1 − u) i bierzemy ich średnią.
 * Gdy f jest rosnąca albo malejąca, błędy obu połówek się znoszą (jedna za duża, druga za mała).
 * Błąd = odchylenie średnich par / √(liczba par). Wywołań f: 2 × liczba par.
 */
export function antitheticMonteCarlo(f: (u: number) => number, pairs: number, rng: Rng): MonteCarloEstimate {
  const values = new Float64Array(pairs);
  for (let i = 0; i < pairs; i++) {
    const u = rng.float();
    values[i] = (f(u) + f(1 - u)) / 2;
  }
  const { mean, variance } = meanAndVariance(values);
  return { estimate: mean, standardError: Math.sqrt(variance / pairs), evaluations: 2 * pairs };
}

/**
 * Losowanie ważone (importance sampling): punkty losujemy z rozkładu o gęstości g (sampler), gęściej tam,
 * gdzie f jest duże, i poprawiamy wagą: szacunek = średnia f(x) / g(x). Błąd = odchylenie tych ilorazów / √n.
 * Całka f liczona po całej dziedzinie gęstości g (np. (0, 1) dla gęstości na odcinku).
 */
export function importanceMonteCarlo(
  f: (x: number) => number,
  density: (x: number) => number,
  sampler: (rng: Rng) => number,
  n: number,
  rng: Rng,
): MonteCarloEstimate {
  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = sampler(rng);
    values[i] = f(x) / density(x);
  }
  const { mean, variance } = meanAndVariance(values);
  return { estimate: mean, standardError: Math.sqrt(variance / n), evaluations: n };
}

/**
 * Porównanie metod przy TEJ SAMEJ liczbie wywołań f (budget, parzysta):
 * zwykłe, warstwowe (budget / 2 warstw po 2 punkty), pary przeciwstawne (budget / 2 par).
 * „Ile razy mniej próbek" = (błąd zwykłego / błąd metody)² — tyle razy mniejszy budżet daje metodzie ten sam błąd.
 */
export function compareMonteCarlo(f: (u: number) => number, budget: number, rng: Rng): {
  method: 'zwykłe' | 'warstwowe' | 'pary przeciwstawne'; estimate: number; standardError: number; evaluations: number; samplesSavedFactor: number;
}[] {
  if (!(budget >= 4) || budget % 2 !== 0) throw new Error('compareMonteCarlo: budżet musi być parzysty i ≥ 4');
  const plain = monteCarloIntegral(f, budget, rng);
  const stratified = stratifiedMonteCarlo(f, budget / 2, 2, rng);
  const antithetic = antitheticMonteCarlo(f, budget / 2, rng);
  const row = (method: 'zwykłe' | 'warstwowe' | 'pary przeciwstawne', r: MonteCarloEstimate) => ({
    method,
    ...r,
    samplesSavedFactor: r.standardError > 0 ? (plain.standardError / r.standardError) ** 2 : Infinity,
  });
  return [row('zwykłe', plain), row('warstwowe', stratified), row('pary przeciwstawne', antithetic)];
}
