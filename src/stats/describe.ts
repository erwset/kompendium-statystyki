/**
 * Statystyka opisowa: suma, średnia, mediana, percentyle, rozrzut, histogram, wartości narastające.
 *
 * Każda funkcja ma w komentarzu „wzór słowny" — kod ma być czytelnym wzorcem algorytmu.
 * Wejście: dowolna tablica liczb (zwykła albo typowana, np. Float64Array). Funkcje NIE zmieniają wejścia.
 * Pusta tablica: suma = 0, pozostałe miary = NaN („nie ma czego liczyć").
 * Zgodność z numpy sprawdza tests/stats/describe.test.ts (wartości wzorcowe w tests/fixtures/describe.json).
 */

/*
 * SPIS FUNKCJI
 *
 * Podstawy (pilot):
 *   sum                  — suma wartości
 *   mean                 — średnia = suma / liczba
 *   min, max             — najmniejsza / największa wartość
 *   sortedCopy           — posortowana rosnąco kopia (Float64Array)
 *   percentileSorted     — percentyl z tablicy już posortowanej (interpolacja liniowa jak numpy)
 *   percentile           — percentyl p (0…100)
 *   median, medianSorted — mediana
 *   variance, sd         — wariancja / odchylenie z wyborem ddof (domyślnie 1, czyli n − 1)
 *   histogram            — liczebności w równych koszykach + wartości spoza zakresu
 *   runningMean          — średnia narastająco
 *   runningFrequency     — odsetek trafień narastająco
 *   runningCount         — liczba trafień narastająco
 *
 * Rozrzut i miary odporne (lekcje 1.3, 1.4, 1.6, 1.9):
 *   range                — rozstęp = max − min
 *   quartiles            — kwartyl 1, mediana, kwartyl 3
 *   iqr                  — rozstęp międzykwartylowy = kwartyl 3 − kwartyl 1
 *   variancePopulation   — wariancja dzielona przez n
 *   varianceSample       — wariancja dzielona przez n − 1
 *   sdPopulation         — odchylenie przez n
 *   sdSample             — odchylenie przez n − 1
 *   deviations           — odchylenia od średniej (wartość − średnia)
 *   mad                  — mediana odchyleń bezwzględnych od mediany
 *   madNormal            — MAD × 1,4826 (skala odchylenia standardowego); stała MAD_TO_SD
 *   zScores              — wyniki z = (wartość − średnia) / odchylenie
 *   standardize          — wynik z jednej wartości
 *   unstandardize        — z wyniku z z powrotem na wartość
 *   robustZScores        — odporne wyniki z = (wartość − mediana) / (MAD × 1,4826)
 *   trimmedMean          — średnia ucinana (odcięty udział z każdego końca)
 *   winsorize            — skrajne wartości przyciągnięte do granic
 *   winsorizedMean       — średnia po winsoryzacji
 *   geometricMean        — średnia geometryczna = exp(średnia logarytmów)
 *
 * Kształt (lekcja 1.7):
 *   skewness             — skośność (domyślnie jak scipy, bias=True)
 *   kurtosis             — kurtoza (domyślnie nadwyżkowa, jak scipy)
 *
 * Wykres pudełkowy, schodki, kwantyl–kwantyl (lekcje 1.6, 1.8):
 *   boxplotStats         — kwartyle, płoty 1,5 × IQR, wąsy, wartości odstające
 *   ecdf                 — dystrybuanta empiryczna (schodki): wartości i odsetki ≤
 *   ecdfAtSorted         — wysokość schodków w punkcie x (tablica posortowana)
 *   quantileFromEcdf     — kwantyl odczytany ze schodków (bez interpolacji)
 *   qqTwoSamples         — pary kwantyl–kwantyl dwóch zbiorów
 *   plottingPositions    — pozycje (k − a) / (n + 1 − 2a)
 *   qqTheoretical        — pary kwantyl–kwantyl: rozkład teoretyczny kontra dane
 *
 * Dwie zmienne (lekcje 1.10, 1.11):
 *   covariance           — kowariancja (ddof 1 albo 0)
 *   pearson              — korelacja Pearsona
 *   ranks                — rangi od 1, remisy uśrednione
 *   spearman             — korelacja Spearmana (Pearson na rangach)
 *   kendallTauB          — tau-b Kendalla (z remisami)
 *
 * Kategorie i średnie grup (lekcje 1.12, 1.13):
 *   crossTable           — tabela krzyżowa z odsetkami z całości / wiersza / kolumny
 *   weightedMean         — średnia ważona
 *   groupMeans           — średnia, suma i liczebność w każdej grupie
 *   meanOfGroupMeans     — średnia ze średnich grup („po sesjach")
 *
 * Czas (lekcja 1.16):
 *   movingAverage        — średnia krocząca (okno liczby punktów; końcowe albo wyśrodkowane)
 *   exponentialSmoothing — wygładzanie wykładnicze z parametrem α
 *   timeWindowMean       — średnia z okna o stałej długości w czasie (nierówne odstępy)
 *   timeBinMeans         — średnie w kolejnych przedziałach czasu
 *   cyclicMeans          — średnie w rytmie (np. godzina doby)
 *
 * Przestrzeń (lekcje 1.15, 3.18, 5.18):
 *   pointsFromFlat       — płaska tablica [x, y, z, x, y, z, …] → lista punktów
 *   centroid             — środek ciężkości chmury
 *   covarianceMatrix     — macierz kowariancji chmury
 *   symmetricEigen       — wartości i wektory własne macierzy symetrycznej (Jacobi)
 *   spreadEllipsoid      — elipsa/elipsoida rozrzutu: środek, osie, półosie
 *   voxelCounts          — zliczenia w wokselach o zadanym rozmiarze i przesunięciu
 *
 * Gęstość jądrowa i histogram (lekcje 0.4, 1.15):
 *   gaussianKernel       — jądro Gaussa
 *   kde1d                — gęstość jądrowa 1D w podanych punktach
 *   kdeNd                — gęstość jądrowa 2D/3D (jądro wzdłuż osi)
 *   silvermanBandwidth   — reguła kciuka Silvermana (0,9 × min(odchylenie, IQR / 1,34) × n^(−1/5))
 *   normalReferenceBandwidth — szerokość „z założenia dzwonu" dla każdej osi (jak 'silverman' w scipy)
 *   sturgesBins          — liczba koszyków wg Sturgesa
 *   freedmanDiaconisWidth — szerokość koszyka wg Freedmana–Diaconisa
 *   histogramBinsByRule  — gotowe {min, max, bins} wg reguły (jak numpy)
 *   histogramPeaks       — garby histogramu: szczyty zliczeń z wybitnością ≥ progu (jak scipy.signal.find_peaks)
 *   modes                — wszystkie najczęstsze wartości (przy remisie kilka) i ich liczność
 *
 * Przekształcenia (lekcje 0.5, 3.20):
 *   logTransform         — logarytm z przesunięciem, z odwrotnością
 *   sqrtTransform        — pierwiastek z przesunięciem, z odwrotnością
 *   rankTransform        — rangi względem zbioru odniesienia, z odwrotnością
 *   applyTransform       — przekształć każdą wartość
 *   invertTransform      — odwróć przekształcenie każdej wartości
 */

/** Tablica liczb: zwykła albo typowana. */
export type Numbers = ArrayLike<number>;

/**
 * Suma.
 * Wzór słowny: suma = pierwsza wartość + druga + … + ostatnia.
 */
export function sum(xs: Numbers): number {
  let total = 0;
  for (let i = 0; i < xs.length; i++) total += xs[i];
  return total;
}

/**
 * Średnia (mean).
 * Wzór słowny: średnia = suma wszystkich wartości / liczba wszystkich wartości.
 */
export function mean(xs: Numbers): number {
  if (xs.length === 0) return NaN;
  return sum(xs) / xs.length;
}

/**
 * Najmniejsza wartość.
 * Wzór słowny: idziemy po kolei i pamiętamy najmniejszą dotąd widzianą.
 */
export function min(xs: Numbers): number {
  if (xs.length === 0) return NaN;
  let best = xs[0];
  for (let i = 1; i < xs.length; i++) if (xs[i] < best) best = xs[i];
  return best;
}

/**
 * Największa wartość.
 * Wzór słowny: idziemy po kolei i pamiętamy największą dotąd widzianą.
 */
export function max(xs: Numbers): number {
  if (xs.length === 0) return NaN;
  let best = xs[0];
  for (let i = 1; i < xs.length; i++) if (xs[i] > best) best = xs[i];
  return best;
}

/** Posortowana rosnąco KOPIA wartości (wejście zostaje nietknięte). */
export function sortedCopy(xs: Numbers): Float64Array {
  return Float64Array.from(xs as ArrayLike<number>).sort();
}

/**
 * Percentyl z tablicy JUŻ POSORTOWANEJ rosnąco (bez kopiowania — do pętli, w których liczy się szybkość).
 *
 * Wzór słowny (interpolacja liniowa, domyślna w numpy):
 *   1. pozycja = (liczba wartości − 1) × p / 100      — miejsca numerujemy od 0,
 *   2. jeśli pozycja jest całkowita: wynik to wartość stojąca na tym miejscu,
 *   3. jeśli wypada między dwoma miejscami: bierzemy wartość z lewego miejsca i dokładamy
 *      taką część odstępu do prawej, jaką częścią drogi jest ułamek pozycji:
 *      wynik = lewa + (prawa − lewa) × ułamek.
 * Przykład: 6 wartości, p = 95 → pozycja = 5 × 95 / 100 = 4,75 → trzy czwarte drogi między 5. a 6. wartością.
 */
export function percentileSorted(sorted: Numbers, p: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  if (!(p >= 0 && p <= 100)) throw new Error(`percentyl: p musi być z zakresu 0…100, dostałem ${p}`);
  const position = ((n - 1) * p) / 100;
  const left = Math.floor(position);
  const fraction = position - left;
  if (fraction === 0) return sorted[left];
  const a = sorted[left];
  const b = sorted[left + 1];
  return a + (b - a) * fraction;
}

/**
 * Percentyl (percentile): wartość, poniżej której leży p procent danych; p z zakresu 0…100.
 * Wzór słowny: ustaw wartości w szeregu od najmniejszej, potem jak w `percentileSorted`.
 * p = 0 daje minimum, p = 50 medianę, p = 100 maksimum.
 */
export function percentile(xs: Numbers, p: number): number {
  return percentileSorted(sortedCopy(xs), p);
}

/**
 * Mediana (median): wartość środkowa.
 * Wzór słowny: ustaw wartości w szeregu od najmniejszej; przy nieparzystej liczbie weź środkową,
 * przy parzystej — średnią z dwóch środkowych. To to samo, co 50. percentyl.
 */
export function median(xs: Numbers): number {
  return medianSorted(sortedCopy(xs));
}

/** Mediana z tablicy JUŻ POSORTOWANEJ rosnąco (bez kopiowania). */
export function medianSorted(sorted: Numbers): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const middle = n >> 1;
  return n % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Wariancja (variance): średnie pole kwadratu zbudowanego na odległości od średniej.
 * Wzór słowny:
 *   1. policz średnią,
 *   2. dla każdej wartości: odległość od średniej, podniesiona do kwadratu,
 *   3. wariancja = suma tych kwadratów / (liczba wartości − ddof).
 * ddof = 1 (domyślnie): dzielimy przez n − 1 — szacujemy rozrzut całości na podstawie próby.
 * ddof = 0: dzielimy przez n — opisujemy dokładnie te dane, które mamy.
 */
export function variance(xs: Numbers, ddof = 1): number {
  const n = xs.length;
  if (n - ddof <= 0) return NaN;
  const m = mean(xs);
  let squares = 0;
  for (let i = 0; i < n; i++) {
    const distance = xs[i] - m;
    squares += distance * distance;
  }
  return squares / (n - ddof);
}

/**
 * Odchylenie standardowe (standard deviation).
 * Wzór słowny: odchylenie = pierwiastek z wariancji — „typowa odległość od średniej",
 * w tych samych jednostkach co dane.
 */
export function sd(xs: Numbers, ddof = 1): number {
  return Math.sqrt(variance(xs, ddof));
}

export interface HistogramOptions {
  /** Lewa krawędź pierwszego koszyka. */
  min: number;
  /** Prawa krawędź ostatniego koszyka. */
  max: number;
  /** Liczba koszyków (wszystkie tej samej szerokości). */
  bins: number;
}

export interface Histogram {
  /** Krawędzie koszyków: bins + 1 liczb, od min do max. */
  edges: Float64Array;
  /** Liczba wartości w każdym koszyku. */
  counts: Uint32Array;
  /** Ile wartości było poniżej min (nie trafiły do żadnego koszyka). */
  below: number;
  /** Ile wartości było powyżej max (nie trafiły do żadnego koszyka). */
  above: number;
}

/**
 * Histogram: ile wartości wpada do każdego z równych koszyków.
 * Wzór słowny:
 *   szerokość koszyka = (max − min) / liczba koszyków,
 *   numer koszyka     = część całkowita z (wartość − min) / szerokość koszyka.
 * Koszyk obejmuje swoją lewą krawędź, a prawej już nie — z jednym wyjątkiem: wartość równa `max`
 * wpada do OSTATNIEGO koszyka (inaczej największa wartość danych zawsze by wypadała).
 * Wartości spoza zakresu min…max nie giną po cichu: liczymy je w `below` i `above`.
 * Zgodne z numpy.histogram(xs, bins, range=(min, max)).
 */
export function histogram(xs: Numbers, options: HistogramOptions): Histogram {
  const { min: lo, max: hi, bins } = options;
  if (!Number.isInteger(bins) || bins < 1) throw new Error(`histogram: zła liczba koszyków ${bins}`);
  if (!(hi > lo)) throw new Error(`histogram: max (${hi}) musi być większe od min (${lo})`);
  const width = (hi - lo) / bins;
  const edges = new Float64Array(bins + 1);
  for (let i = 0; i < bins; i++) edges[i] = lo + i * width;
  edges[bins] = hi;
  const counts = new Uint32Array(bins);
  let below = 0;
  let above = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    if (x < lo) {
      below++;
    } else if (x > hi) {
      above++;
    } else if (x >= lo) {
      let bin = Math.floor(((x - lo) / (hi - lo)) * bins);
      if (bin >= bins) bin = bins - 1; // wartość równa max
      // Poprawka na zaokrąglenia: krawędzie są liczbami przybliżonymi, więc numer koszyka
      // z dzielenia może się różnić o 1 od tego, co wynika z porównania z krawędziami.
      if (x < edges[bin]) bin--;
      else if (bin < bins - 1 && x >= edges[bin + 1]) bin++;
      counts[bin]++;
    }
    // NaN nie spełnia żadnego warunku — pomijamy
  }
  return { edges, counts, below, above };
}

/**
 * Średnia narastająco (running mean): średnia z pierwszej wartości, z pierwszych dwóch, trzech…
 * Wzór słowny: średnia po k wartościach = suma pierwszych k wartości / k.
 * Wynik ma tyle samo pozycji co wejście; pozycja i (od 0) to średnia z wartości 0…i.
 */
export function runningMean(xs: Numbers): Float64Array {
  const out = new Float64Array(xs.length);
  let total = 0;
  for (let i = 0; i < xs.length; i++) {
    total += xs[i];
    out[i] = total / (i + 1);
  }
  return out;
}

/**
 * Częstość narastająco (running frequency): jaki odsetek dotychczasowych prób był „trafieniem".
 * Wzór słowny: częstość po k próbach = liczba trafień wśród pierwszych k prób / k.
 * Wejście: tablica wyników prób — prawda/fałsz albo 1/0 (każda wartość różna od zera liczy się jako trafienie).
 * Lekcja 2.1: „odsetek przycięć do tej pory" w funkcji liczby wejść.
 */
export function runningFrequency(hits: ArrayLike<number | boolean>): Float64Array {
  const out = new Float64Array(hits.length);
  let count = 0;
  for (let i = 0; i < hits.length; i++) {
    if (hits[i]) count++;
    out[i] = count / (i + 1);
  }
  return out;
}

/**
 * Liczba trafień narastająco: ile trafień było wśród pierwszych k prób (pozycja i to trafienia w próbach 0…i).
 * Przydaje się, gdy lekcja pokazuje licznik i mianownik częstości osobno.
 */
export function runningCount(hits: ArrayLike<number | boolean>): Uint32Array {
  const out = new Uint32Array(hits.length);
  let count = 0;
  for (let i = 0; i < hits.length; i++) {
    if (hits[i]) count++;
    out[i] = count;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// Część 0 i 1 planu: rozrzut, miary odporne, kształt, wykres pudełkowy, dystrybuanta empiryczna,
// zależność dwóch zmiennych, tabele krzyżowe, średnie ważone, szeregi w czasie, dane przestrzenne,
// gęstość jądrowa, szerokość koszyka histogramu, przekształcenia.
// Wartości wzorcowe: tests/fixtures/generate_describe2.py → describe2.json, testy: tests/stats/describe2.test.ts.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/** Sprawdza, że dwie kolumny mają tyle samo wartości (para = jeden wiersz danych). */
function checkSameLength(a: { length: number }, b: { length: number }, where: string): void {
  if (a.length !== b.length) throw new Error(`${where}: kolumny mają różne długości (${a.length} i ${b.length})`);
}

// ───────────────────────────── rozrzut ─────────────────────────────

/**
 * Rozstęp (range).
 * Wzór słowny: rozstęp = największa wartość − najmniejsza wartość.
 * Jedna wartość odstająca zmienia go całkowicie — dlatego obok podaje się IQR.
 */
export function range(xs: Numbers): number {
  if (xs.length === 0) return NaN;
  return max(xs) - min(xs);
}

export interface Quartiles {
  /** Pierwszy kwartyl: 25. percentyl. */
  q1: number;
  /** Mediana: 50. percentyl. */
  median: number;
  /** Trzeci kwartyl: 75. percentyl. */
  q3: number;
}

/**
 * Kwartyle (quartiles): wartości, które dzielą uporządkowany szereg na cztery równe części.
 * Wzór słowny: kwartyl 1 = 25. percentyl, kwartyl 2 = mediana, kwartyl 3 = 75. percentyl
 * (interpolacja liniowa jak w `percentile`, czyli jak domyślnie w numpy).
 */
export function quartiles(xs: Numbers): Quartiles {
  const sorted = sortedCopy(xs);
  return {
    q1: percentileSorted(sorted, 25),
    median: percentileSorted(sorted, 50),
    q3: percentileSorted(sorted, 75),
  };
}

/**
 * Rozstęp międzykwartylowy (interquartile range, IQR): szerokość środkowej połowy danych.
 * Wzór słowny: IQR = trzeci kwartyl − pierwszy kwartyl = 75. percentyl − 25. percentyl.
 * Zgodne ze scipy.stats.iqr(xs) (domyślna interpolacja liniowa).
 */
export function iqr(xs: Numbers): number {
  if (xs.length === 0) return NaN;
  const q = quartiles(xs);
  return q.q3 - q.q1;
}

/**
 * Wariancja „populacji" — dzielimy przez n.
 * Wzór słowny: wariancja = suma kwadratów odległości od średniej / liczba wartości.
 * Opisuje DOKŁADNIE te dane, które mamy (np. wszystkie sesje dnia). To samo co `variance(xs, 0)`.
 */
export function variancePopulation(xs: Numbers): number {
  return variance(xs, 0);
}

/**
 * Wariancja „z próby" — dzielimy przez n − 1.
 * Wzór słowny: wariancja = suma kwadratów odległości od średniej / (liczba wartości − 1).
 * Szacuje rozrzut CAŁOŚCI na podstawie próby; dzielenie przez n zaniżałoby go (lekcja 1.5).
 * To samo co `variance(xs)` albo `variance(xs, 1)`.
 */
export function varianceSample(xs: Numbers): number {
  return variance(xs, 1);
}

/** Odchylenie standardowe „populacji": pierwiastek z wariancji dzielonej przez n. */
export function sdPopulation(xs: Numbers): number {
  return Math.sqrt(variance(xs, 0));
}

/** Odchylenie standardowe „z próby": pierwiastek z wariancji dzielonej przez n − 1. */
export function sdSample(xs: Numbers): number {
  return Math.sqrt(variance(xs, 1));
}

/**
 * Odchylenia od średniej (deviations): dla każdej wartości jej odległość od średniej, ze znakiem.
 * Wzór słowny: odchylenie = wartość − średnia. Suma wszystkich odchyleń zawsze wynosi 0
 * (z dokładnością do zaokrągleń) — to właśnie definicja punktu podparcia belki z lekcji 1.1.
 */
export function deviations(xs: Numbers): Float64Array {
  const m = mean(xs);
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = xs[i] - m;
  return out;
}

/** Ile razy MAD trzeba pomnożyć, żeby dla danych z dzwonu wyszło odchylenie standardowe: 1 / 0,67449 (kwartyl rozkładu normalnego). */
export const MAD_TO_SD = 1.482602218505602;

/**
 * MAD — mediana odchyleń bezwzględnych (median absolute deviation).
 * Wzór słowny:
 *   1. policz medianę,
 *   2. dla każdej wartości: odległość od mediany bez znaku,
 *   3. MAD = mediana tych odległości.
 * Jedna wartość odstająca prawie go nie rusza — to odporny odpowiednik odchylenia standardowego.
 * Zgodne ze scipy.stats.median_abs_deviation(xs) (scale = 1, bez przeliczania).
 */
export function mad(xs: Numbers): number {
  const n = xs.length;
  if (n === 0) return NaN;
  const center = median(xs);
  const distances = new Float64Array(n);
  for (let i = 0; i < n; i++) distances[i] = Math.abs(xs[i] - center);
  return medianSorted(distances.sort());
}

/**
 * MAD przeliczone na skalę odchylenia standardowego.
 * Wzór słowny: MAD w skali odchylenia = MAD × 1,4826.
 * Dla danych z dzwonu wychodzi wtedy mniej więcej odchylenie standardowe, ale wartości odstające go nie psują.
 * Zgodne ze scipy.stats.median_abs_deviation(xs, scale='normal').
 */
export function madNormal(xs: Numbers): number {
  return mad(xs) * MAD_TO_SD;
}

/**
 * Wynik z (z-score, standaryzacja): „ile odchyleń standardowych od średniej" leży każda wartość.
 * Wzór słowny: wynik z = (wartość − średnia) / odchylenie standardowe.
 * KONWENCJA: domyślnie odchylenie z próby (ddof = 1, jak w `sd`). scipy.stats.zscore domyślnie używa ddof = 0
 * — żeby dostać to samo, wywołaj zScores(xs, 0). Gdy wszystkie wartości są równe, wynik to NaN (0 / 0).
 */
export function zScores(xs: Numbers, ddof = 1): Float64Array {
  const m = mean(xs);
  const s = sd(xs, ddof);
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = (xs[i] - m) / s;
  return out;
}

/** Wynik z jednej wartości: (wartość − średnia) / odchylenie. */
export function standardize(x: number, center: number, spread: number): number {
  return (x - center) / spread;
}

/** Odwrotność standaryzacji: wartość = średnia + wynik z × odchylenie. */
export function unstandardize(z: number, center: number, spread: number): number {
  return center + z * spread;
}

/**
 * Odporny wynik z (robust z-score): to samo co wynik z, tylko na medianie i MAD.
 * Wzór słowny: odporny wynik z = (wartość − mediana) / (MAD × 1,4826).
 * To dokładnie „zmodyfikowany wynik z" Iglewicza–Hoaglina: 0,6745 × (wartość − mediana) / MAD.
 * Gdy MAD = 0 (ponad połowa wartości równa), dzielimy przez zero: wartości różne od mediany dają ±Infinity,
 * równe medianie — NaN. scipy nie ma tej funkcji; wzorzec liczony w numpy.
 */
export function robustZScores(xs: Numbers): Float64Array {
  const center = median(xs);
  const spread = madNormal(xs);
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = (xs[i] - center) / spread;
  return out;
}

// ───────────────────────────── średnie odporne ─────────────────────────────

/** Ile wartości odciąć z każdego końca: część całkowita z (udział × liczba) — tak jak scipy. */
function cutCount(n: number, proportion: number, where: string): number {
  if (!(proportion >= 0 && proportion < 0.5)) {
    throw new Error(`${where}: udział do odcięcia musi być z zakresu 0…0,5 (bez 0,5), dostałem ${proportion}`);
  }
  return Math.floor(proportion * n);
}

/**
 * Średnia ucinana (trimmed mean).
 * Wzór słowny:
 *   1. ustaw wartości w szeregu,
 *   2. odetnij z KAŻDEGO końca tyle wartości: część całkowita z (udział × liczba wartości),
 *   3. średnia ucinana = średnia z tego, co zostało w środku.
 * Przykład: 20 wartości, udział 0,1 → odcinamy po 2 z każdej strony, średnia z 16 środkowych.
 * Zgodne ze scipy.stats.trim_mean(xs, proportion). Udział 0 daje zwykłą średnią.
 */
export function trimmedMean(xs: Numbers, proportion: number): number {
  const n = xs.length;
  if (n === 0) return NaN;
  const cut = cutCount(n, proportion, 'trimmedMean');
  const sorted = sortedCopy(xs);
  let total = 0;
  for (let i = cut; i < n - cut; i++) total += sorted[i];
  return total / (n - 2 * cut);
}

/**
 * Winsoryzacja (winsorizing): skrajne wartości nie są usuwane, tylko „przyciągane" do granicy.
 * Wzór słowny:
 *   1. ile = część całkowita z (udział × liczba wartości),
 *   2. dolna granica = wartość stojąca na miejscu „ile" w szeregu (od 0), górna = na miejscu „liczba − 1 − ile",
 *   3. każda wartość poniżej dolnej granicy staje się dolną granicą, powyżej górnej — górną.
 * Wynik w KOLEJNOŚCI WEJŚCIA. Zgodne ze scipy.stats.mstats.winsorize(xs, limits=(udział, udział)).
 */
export function winsorize(xs: Numbers, proportion: number): Float64Array {
  const n = xs.length;
  const out = Float64Array.from(xs as ArrayLike<number>);
  if (n === 0) return out;
  const cut = cutCount(n, proportion, 'winsorize');
  const sorted = sortedCopy(xs);
  const lower = sorted[cut];
  const upper = sorted[n - 1 - cut];
  for (let i = 0; i < n; i++) {
    if (out[i] < lower) out[i] = lower;
    else if (out[i] > upper) out[i] = upper;
  }
  return out;
}

/**
 * Średnia winsoryzowana: średnia po winsoryzacji (patrz `winsorize`).
 * W odróżnieniu od średniej ucinanej liczba wartości zostaje ta sama — skrajne „ważą" tyle, co granica.
 */
export function winsorizedMean(xs: Numbers, proportion: number): number {
  if (xs.length === 0) return NaN;
  return mean(winsorize(xs, proportion));
}

/**
 * Średnia geometryczna (geometric mean).
 * Wzór słowny: średnia geometryczna = e do potęgi (średnia z logarytmów wartości).
 * To „średnia po zlogarytmowaniu, przeliczona z powrotem" — dla czasów z długim ogonem leży blisko mediany.
 * Wymaga wartości dodatnich (zero daje 0, wartość ujemna — NaN). Zgodne ze scipy.stats.gmean.
 */
export function geometricMean(xs: Numbers): number {
  const n = xs.length;
  if (n === 0) return NaN;
  let logs = 0;
  for (let i = 0; i < n; i++) logs += Math.log(xs[i]);
  return Math.exp(logs / n);
}

// ───────────────────────────── kształt rozkładu ─────────────────────────────

/**
 * Momenty centralne: średnie potęg odchyleń od średniej (dzielone przez n).
 * moment k = suma (wartość − średnia)^k / liczba wartości.
 */
function centralMoments(xs: Numbers): { n: number; mean: number; m2: number; m3: number; m4: number } {
  const n = xs.length;
  const m = mean(xs);
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  for (let i = 0; i < n; i++) {
    const d = xs[i] - m;
    const d2 = d * d;
    s2 += d2;
    s3 += d2 * d;
    s4 += d2 * d2;
  }
  return { n, mean: m, m2: s2 / n, m3: s3 / n, m4: s4 / n };
}

/** Czy wszystkie wartości są (prawie) równe — wtedy skośność i kurtoza nie istnieją. Próg jak w scipy. */
function isConstant(m2: number, center: number): boolean {
  const eps = Number.EPSILON * Math.abs(center);
  return m2 <= eps * eps;
}

export interface ShapeOptions {
  /**
   * false (domyślnie): wersja „opisowa" — momenty dzielone przez n (scipy: bias=True).
   * true: wersja poprawiona na małą próbę (scipy: bias=False; Excel SKEW/KURT, pandas .skew()/.kurt()).
   */
  adjusted?: boolean;
}

/**
 * Skośność (skewness): czy ogon jest dłuższy w prawo (dodatnia) czy w lewo (ujemna).
 * Wzór słowny:
 *   moment 2 = średnia z (odchylenie)²,   moment 3 = średnia z (odchylenie)³,
 *   skośność = moment 3 / (moment 2)^(3/2).
 * Sześcian zachowuje znak, więc daleki ogon po jednej stronie przeważa.
 * KONWENCJA: domyślnie jak scipy.stats.skew(xs) (bias=True). adjusted: true → × pierwiastek(n × (n − 1)) / (n − 2),
 * jak scipy.stats.skew(xs, bias=False); wymaga n ≥ 3. Wszystkie wartości równe → NaN.
 */
export function skewness(xs: Numbers, options: ShapeOptions = {}): number {
  const { n, mean: center, m2, m3 } = centralMoments(xs);
  if (n === 0 || isConstant(m2, center)) return NaN;
  const g1 = m3 / Math.pow(m2, 1.5);
  if (!options.adjusted) return g1;
  if (n < 3) return NaN;
  return (g1 * Math.sqrt(n * (n - 1))) / (n - 2);
}

export interface KurtosisOptions extends ShapeOptions {
  /**
   * true (domyślnie): kurtoza NADWYŻKOWA (excess) — odejmujemy 3, więc dzwon ma 0 (scipy: fisher=True).
   * false: kurtoza „surowa" Pearsona — dzwon ma 3 (scipy: fisher=False).
   */
  excess?: boolean;
}

/**
 * Kurtoza (kurtosis): „ciężkość ogonów" — jak często zdarzają się wartości bardzo dalekie od średniej.
 * Wzór słowny:
 *   moment 4 = średnia z (odchylenie)⁴,
 *   kurtoza = moment 4 / (moment 2)²,  a kurtoza nadwyżkowa = kurtoza − 3  (dzwon ma nadwyżkę 0).
 * Dodatnia nadwyżka: ogony cięższe niż w dzwonie (typowe dla czasów i liczników telemetrii).
 * KONWENCJA: domyślnie jak scipy.stats.kurtosis(xs) — nadwyżkowa, bias=True.
 * adjusted: true → wersja poprawiona na małą próbę ((n + 1) × nadwyżka + 6) × (n − 1) / ((n − 2)(n − 3)),
 * jak scipy.stats.kurtosis(xs, bias=False); wymaga n ≥ 4. Wszystkie wartości równe → NaN.
 */
export function kurtosis(xs: Numbers, options: KurtosisOptions = {}): number {
  const { n, mean: center, m2, m4 } = centralMoments(xs);
  if (n === 0 || isConstant(m2, center)) return NaN;
  const excessWanted = options.excess ?? true;
  let excess = m4 / (m2 * m2) - 3;
  if (options.adjusted) {
    if (n < 4) return NaN;
    excess = (((n + 1) * excess + 6) * (n - 1)) / ((n - 2) * (n - 3));
  }
  return excessWanted ? excess : excess + 3;
}

// ───────────────────────────── wykres pudełkowy ─────────────────────────────

export interface BoxplotStats {
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  /** Dolny płot: kwartyl 1 − mnożnik × IQR. */
  lowerFence: number;
  /** Górny płot: kwartyl 3 + mnożnik × IQR. */
  upperFence: number;
  /** Koniec dolnego wąsa: najmniejsza wartość danych, która nie wychodzi poza dolny płot. */
  whiskerLow: number;
  /** Koniec górnego wąsa: największa wartość danych, która nie wychodzi poza górny płot. */
  whiskerHigh: number;
  /** Wartości odstające (poza płotami), rosnąco. */
  outliers: Float64Array;
  /** Numery (w kolejności wejścia) wartości odstających, rosnąco. */
  outlierIndices: Int32Array;
  min: number;
  max: number;
}

/**
 * Statystyki wykresu pudełkowego (boxplot) z regułą 1,5 × IQR.
 * Wzór słowny:
 *   1. pudełko: od kwartyla 1 do kwartyla 3, kreska w medianie,
 *   2. płoty: dolny = kwartyl 1 − 1,5 × IQR, górny = kwartyl 3 + 1,5 × IQR,
 *   3. wąsy sięgają do NAJDALSZEJ WARTOŚCI DANYCH, która jeszcze mieści się w płotach,
 *   4. wszystko za płotami to wartości odstające (rysowane osobno jako kropki).
 * Zgodne z matplotlib.cbook.boxplot_stats(xs, whis=1.5), łącznie z jego konwencją: jeśli żadna wartość
 * nie leży między brzegiem pudełka a płotem, wąs kończy się na brzegu pudełka (nie wchodzi do środka).
 */
export function boxplotStats(xs: Numbers, whiskerFactor = 1.5): BoxplotStats {
  const n = xs.length;
  if (n === 0) {
    return {
      q1: NaN, median: NaN, q3: NaN, iqr: NaN, lowerFence: NaN, upperFence: NaN,
      whiskerLow: NaN, whiskerHigh: NaN, outliers: new Float64Array(0), outlierIndices: new Int32Array(0), min: NaN, max: NaN,
    };
  }
  const { q1, median: middle, q3 } = quartiles(xs);
  const spread = q3 - q1;
  const lowerFence = q1 - whiskerFactor * spread;
  const upperFence = q3 + whiskerFactor * spread;
  let whiskerLow = Infinity;
  let whiskerHigh = -Infinity;
  const outlierIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = xs[i];
    if (x < lowerFence || x > upperFence) {
      outlierIdx.push(i);
    } else {
      if (x < whiskerLow) whiskerLow = x;
      if (x > whiskerHigh) whiskerHigh = x;
    }
  }
  if (!(whiskerLow <= q1)) whiskerLow = q1;
  if (!(whiskerHigh >= q3)) whiskerHigh = q3;
  const outliers = Float64Array.from(outlierIdx, (i) => xs[i]).sort();
  return {
    q1, median: middle, q3, iqr: spread, lowerFence, upperFence, whiskerLow, whiskerHigh,
    outliers, outlierIndices: Int32Array.from(outlierIdx), min: min(xs), max: max(xs),
  };
}

// ───────────────────────────── dystrybuanta empiryczna i kwantyl–kwantyl ─────────────────────────────

export interface Ecdf {
  /** Różne wartości danych, rosnąco — w tych miejscach schodki robią krok w górę. */
  values: Float64Array;
  /** Wysokość schodka zaraz za wartością: odsetek danych mniejszych lub równych tej wartości. */
  probabilities: Float64Array;
}

/**
 * Dystrybuanta empiryczna (empirical CDF, ECDF): schodki „jaki odsetek danych leży na lewo od x (włącznie)".
 * Wzór słowny: wysokość schodków w x = liczba wartości mniejszych lub równych x / liczba wszystkich wartości.
 * Przy każdej wartości danych schodki skaczą o 1 / n (przy remisie k wartości — o k / n).
 * Zgodne ze scipy.stats.ecdf(xs).cdf (quantiles = values, probabilities = probabilities).
 */
export function ecdf(xs: Numbers): Ecdf {
  const sorted = sortedCopy(xs);
  const n = sorted.length;
  const values: number[] = [];
  const probabilities: number[] = [];
  for (let i = 0; i < n; i++) {
    // wartość wpisujemy przy jej OSTATNIM wystąpieniu — wtedy wiemy, ile wartości jest ≤ niej
    if (i === n - 1 || sorted[i + 1] !== sorted[i]) {
      values.push(sorted[i]);
      probabilities.push((i + 1) / n);
    }
  }
  return { values: Float64Array.from(values), probabilities: Float64Array.from(probabilities) };
}

/** Ile wartości z tablicy POSORTOWANEJ jest mniejszych lub równych x (szukanie połówkowe). */
function countAtMostSorted(sorted: Numbers, x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const middle = (lo + hi) >> 1;
    if (sorted[middle] <= x) lo = middle + 1;
    else hi = middle;
  }
  return lo;
}

/**
 * Wysokość schodków dystrybuanty empirycznej w punkcie x, dla tablicy JUŻ POSORTOWANEJ rosnąco.
 * Wzór słowny: odsetek = liczba wartości ≤ x / liczba wszystkich.
 */
export function ecdfAtSorted(sorted: Numbers, x: number): number {
  if (sorted.length === 0) return NaN;
  return countAtMostSorted(sorted, x) / sorted.length;
}

/**
 * Kwantyl odczytany ze schodków: najmniejsza wartość danych, przy której schodki sięgają co najmniej p (p z 0…1).
 * Wzór słowny: idź po szeregu od najmniejszej; zatrzymaj się na pierwszej wartości, dla której
 * odsetek wartości ≤ niej wynosi co najmniej p. Bez interpolacji — wynik jest zawsze jedną z wartości danych.
 * Zgodne z numpy.quantile(xs, p, method='inverted_cdf'). (Zwykły `percentile` interpoluje — patrz lekcja 1.8.)
 */
export function quantileFromEcdf(xs: Numbers, p: number): number {
  if (!(p >= 0 && p <= 1)) throw new Error(`quantileFromEcdf: p musi być z zakresu 0…1, dostałem ${p}`);
  const sorted = sortedCopy(xs);
  const n = sorted.length;
  if (n === 0) return NaN;
  // pierwsze miejsce k (od 1), dla którego k / n ≥ p, czyli k = sufit z (n × p); dla p = 0 bierzemy minimum
  const k = Math.max(1, Math.ceil(n * p));
  return sorted[k - 1];
}

export interface QQPairs {
  /** Kwantyle pierwszego zbioru (oś pozioma). */
  x: Float64Array;
  /** Kwantyle drugiego zbioru albo rozkładu teoretycznego (oś pionowa). */
  y: Float64Array;
}

/**
 * Pary kwantyl–kwantyl dwóch zbiorów (QQ plot): punkt k = (k-ty kwantyl zbioru A, k-ty kwantyl zbioru B).
 * Wzór słowny:
 *   1. ustaw oba zbiory w szeregu,
 *   2. przy równej liczebności: pary to po prostu (k-ta najmniejsza z A, k-ta najmniejsza z B),
 *   3. przy różnej: m = liczebność MNIEJSZEGO zbioru; z niego bierzemy wszystkie wartości, a z większego —
 *      m percentyli rozłożonych równo od minimum do maksimum (p = k / (m − 1) × 100, k = 0…m − 1,
 *      z interpolacją liniową jak w `percentile`).
 * Punkty na przekątnej = zbiory o tym samym kształcie; ucieczka w górę na końcu = dłuższy ogon w B.
 * KONWENCJA: jak funkcja qqplot w R (scipy nie ma wersji dla dwóch prób). Gdy mniejszy zbiór ma 1 wartość,
 * z większego bierzemy medianę.
 */
export function qqTwoSamples(a: Numbers, b: Numbers): QQPairs {
  const sa = sortedCopy(a);
  const sb = sortedCopy(b);
  if (sa.length === 0 || sb.length === 0) return { x: new Float64Array(0), y: new Float64Array(0) };
  const m = Math.min(sa.length, sb.length);
  const atLevels = (sorted: Float64Array): Float64Array => {
    if (sorted.length === m) return sorted;
    const out = new Float64Array(m);
    for (let k = 0; k < m; k++) out[k] = percentileSorted(sorted, m === 1 ? 50 : Math.min(100, (k / (m - 1)) * 100));
    return out;
  };
  return { x: atLevels(sa), y: atLevels(sb) };
}

/**
 * Pozycje wykresu (plotting positions): jaki odsetek „przypada" na k-tą najmniejszą z n wartości.
 * Wzór słowny: pozycja k = (k − a) / (n + 1 − 2a), k = 1…n.
 *   a = 0,5 (domyślnie, Hazen): (k − 0,5) / n — środek „swojego" kawałka;
 *   a = 0 (Weibull): k / (n + 1);   a = 0,375 (Blom): dobre dla rozkładu normalnego.
 * Zgodne ze scipy.stats.mstats.plotting_positions(dane, alpha=a, beta=a).
 */
export function plottingPositions(n: number, a = 0.5): Float64Array {
  const out = new Float64Array(n);
  for (let k = 1; k <= n; k++) out[k - 1] = (k - a) / (n + 1 - 2 * a);
  return out;
}

/**
 * Pary kwantyl–kwantyl: dane kontra rozkład teoretyczny.
 * Wzór słowny: k-ta najmniejsza wartość danych ↔ kwantyl rozkładu na pozycji (k − a) / (n + 1 − 2a).
 * `quantile` to funkcja kwantylowa rozkładu (odsetek 0…1 → wartość), np. normalQuantile z dist.ts
 * albo dla rozkładu wykładniczego p ↦ −ln(1 − p) / tempo.
 * x = kwantyle teoretyczne, y = posortowane dane. Linia prosta = dane mają kształt tego rozkładu.
 * KONWENCJA: scipy.stats.probplot używa innych pozycji (przybliżenie Fillibena); tu domyślnie Hazen (a = 0,5).
 */
export function qqTheoretical(xs: Numbers, quantile: (p: number) => number, a = 0.5): QQPairs {
  const sorted = sortedCopy(xs);
  const positions = plottingPositions(sorted.length, a);
  const theoretical = new Float64Array(sorted.length);
  for (let k = 0; k < sorted.length; k++) theoretical[k] = quantile(positions[k]);
  return { x: theoretical, y: sorted };
}

// ───────────────────────────── dwie zmienne ─────────────────────────────

/**
 * Kowariancja (covariance): czy duże x chodzą w parze z dużymi y.
 * Wzór słowny:
 *   1. dla każdej pary: (x − średnia x) × (y − średnia y) — pole prostokąta od środka chmury,
 *      dodatnie w ćwiartkach „oba duże / oba małe", ujemne w pozostałych,
 *   2. kowariancja = suma pól / (liczba par − ddof).
 * ddof = 1 (domyślnie, jak numpy.cov) albo 0 (dzielenie przez n).
 */
export function covariance(xs: Numbers, ys: Numbers, ddof = 1): number {
  checkSameLength(xs, ys, 'covariance');
  const n = xs.length;
  if (n - ddof <= 0) return NaN;
  const mx = mean(xs);
  const my = mean(ys);
  let areas = 0;
  for (let i = 0; i < n; i++) areas += (xs[i] - mx) * (ys[i] - my);
  return areas / (n - ddof);
}

/**
 * Korelacja Pearsona (Pearson correlation): kowariancja po standaryzacji obu zmiennych, zawsze od −1 do 1.
 * Wzór słowny: korelacja = suma pól prostokątów / pierwiastek z (suma kwadratów odchyleń x × suma kwadratów odchyleń y).
 * (To samo co kowariancja / (odchylenie x × odchylenie y) — mianowniki n − 1 się skracają.)
 * Mierzy tylko zależność LINIOWĄ. Gdy jedna zmienna jest stała → NaN. Zgodne ze scipy.stats.pearsonr(xs, ys).statistic.
 */
export function pearson(xs: Numbers, ys: Numbers): number {
  checkSameLength(xs, ys, 'pearson');
  const n = xs.length;
  if (n < 2) return NaN;
  const mx = mean(xs);
  const my = mean(ys);
  let areas = 0;
  let squaresX = 0;
  let squaresY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    areas += dx * dy;
    squaresX += dx * dx;
    squaresY += dy * dy;
  }
  if (squaresX === 0 || squaresY === 0) return NaN;
  const r = areas / Math.sqrt(squaresX * squaresY);
  return Math.max(-1, Math.min(1, r)); // zaokrąglenia potrafią dać 1,0000000000000002
}

/**
 * Rangi (ranks): miejsce każdej wartości w szeregu od najmniejszej, numerowane od 1.
 * Remisy: wszystkie równe wartości dostają ŚREDNIĄ z miejsc, które razem zajmują
 * (np. dwie równe wartości na miejscach 3 i 4 dostają po 3,5). Suma rang zawsze = n × (n + 1) / 2.
 * Wynik w kolejności wejścia. Zgodne ze scipy.stats.rankdata(xs) (method='average').
 */
export function ranks(xs: Numbers): Float64Array {
  const n = xs.length;
  const order = new Int32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  order.sort((i, j) => xs[i] - xs[j]);
  const out = new Float64Array(n);
  let start = 0;
  while (start < n) {
    // grupa remisów: miejsca start…end − 1 (od 0) mają tę samą wartość
    let end = start + 1;
    while (end < n && xs[order[end]] === xs[order[start]]) end++;
    const averageRank = (start + 1 + end) / 2; // średnia z miejsc start + 1 … end (numerowanych od 1)
    for (let k = start; k < end; k++) out[order[k]] = averageRank;
    start = end;
  }
  return out;
}

/**
 * Korelacja Spearmana (Spearman's rho): korelacja Pearsona policzona na RANGACH zamiast na wartościach.
 * Wzór słowny: zamień x na miejsca w szeregu, zamień y na miejsca w szeregu, policz korelację Pearsona miejsc.
 * Wynosi 1 dla każdej zależności stale rosnącej, nawet krzywej. Remisy: rangi uśrednione.
 * Zgodne ze scipy.stats.spearmanr(xs, ys).statistic.
 */
export function spearman(xs: Numbers, ys: Numbers): number {
  checkSameLength(xs, ys, 'spearman');
  return pearson(ranks(xs), ranks(ys));
}

/**
 * Tau-b Kendalla (Kendall's tau-b): przewaga par „zgodnych" nad „niezgodnymi".
 * Wzór słowny:
 *   1. bierzemy KAŻDĄ parę wierszy (i, j),
 *   2. zgodna: x i y rosną w tę samą stronę; niezgodna: w przeciwne; remis w x albo w y — osobno,
 *   3. tau-b = (zgodne − niezgodne) / pierwiastek z ((pary bez remisu w x) × (pary bez remisu w y)).
 * Bez remisów to po prostu (zgodne − niezgodne) / liczba par.
 * Liczymy wprost po wszystkich parach: n × (n − 1) / 2 porównań (dla n = 2000 to 2 mln — ok. 20–35 ms).
 * scipy ma szybszy algorytm (n log n), wynik ten sam: scipy.stats.kendalltau(xs, ys).statistic (variant='b').
 */
export function kendallTauB(xs: Numbers, ys: Numbers): number {
  checkSameLength(xs, ys, 'kendallTauB');
  const n = xs.length;
  if (n < 2) return NaN;
  let concordant = 0;
  let discordant = 0;
  let tiedOnlyX = 0;
  let tiedOnlyY = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = xs[j] - xs[i];
      const dy = ys[j] - ys[i];
      if (dx === 0 && dy === 0) continue; // remis w obu — nie liczy się nigdzie
      if (dx === 0) tiedOnlyX++;
      else if (dy === 0) tiedOnlyY++;
      else if (dx * dy > 0) concordant++;
      else discordant++;
    }
  }
  const untiedX = concordant + discordant + tiedOnlyY; // pary, w których x się różni
  const untiedY = concordant + discordant + tiedOnlyX; // pary, w których y się różni
  if (untiedX === 0 || untiedY === 0) return NaN;
  return (concordant - discordant) / Math.sqrt(untiedX * untiedY);
}

// ───────────────────────────── tabela krzyżowa ─────────────────────────────

export type Category = string | number | boolean;

export interface CrossTableOptions {
  /** Kolejność wierszy (domyślnie: kolejność pierwszego wystąpienia). Wartość spoza listy zgłasza błąd. */
  rowLabels?: readonly Category[];
  /** Kolejność kolumn (jw.). */
  columnLabels?: readonly Category[];
}

export interface CrossTable {
  rowLabels: Category[];
  columnLabels: Category[];
  /** counts[wiersz][kolumna] — liczba wierszy danych z tą parą kategorii. */
  counts: number[][];
  rowTotals: number[];
  columnTotals: number[];
  total: number;
  /** Odsetek z całości: komórka / wszystko. Suma całej tabeli = 1. */
  shareOfTotal: number[][];
  /** Odsetek z wiersza: komórka / suma wiersza. Każdy wiersz sumuje się do 1 (pusty wiersz: NaN). */
  shareOfRow: number[][];
  /** Odsetek z kolumny: komórka / suma kolumny. Każda kolumna sumuje się do 1 (pusta kolumna: NaN). */
  shareOfColumn: number[][];
}

function labelIndex(values: ArrayLike<Category>, given: readonly Category[] | undefined, where: string): { labels: Category[]; index: Map<Category, number> } {
  const labels: Category[] = given ? [...given] : [];
  const index = new Map<Category, number>();
  labels.forEach((label, i) => index.set(label, i));
  for (let i = 0; i < values.length; i++) {
    if (index.has(values[i])) continue;
    if (given) throw new Error(`crossTable: wartość ${String(values[i])} spoza podanej listy (${where})`);
    index.set(values[i], labels.length);
    labels.push(values[i]);
  }
  return { labels, index };
}

/**
 * Tabela krzyżowa (cross tabulation, contingency table) dwóch kolumn kategorii.
 * Wzór słowny: komórka (wiersz A, kolumna B) = liczba wierszy danych, w których pierwsza kolumna ma A, a druga B.
 * Trzy rodzaje odsetków — każdy odpowiada na INNE pytanie (lekcja 1.12):
 *   z całości:  komórka / wszystko          — „jaka część wszystkich sesji to słaby sprzęt z awarią",
 *   z wiersza:  komórka / suma wiersza      — „jaki odsetek sesji na słabym sprzęcie miał awarię",
 *   z kolumny:  komórka / suma kolumny      — „jaki odsetek awarii przypadł na słaby sprzęt".
 * Zgodne z pandas.crosstab(wiersze, kolumny, normalize='all' / 'index' / 'columns') przy tej samej kolejności etykiet
 * (pandas sortuje etykiety; tu domyślnie kolejność pierwszego wystąpienia).
 */
export function crossTable(rows: ArrayLike<Category>, columns: ArrayLike<Category>, options: CrossTableOptions = {}): CrossTable {
  checkSameLength(rows, columns, 'crossTable');
  const r = labelIndex(rows, options.rowLabels, 'wiersze');
  const c = labelIndex(columns, options.columnLabels, 'kolumny');
  const nr = r.labels.length;
  const nc = c.labels.length;
  const counts = Array.from({ length: nr }, () => new Array<number>(nc).fill(0));
  for (let i = 0; i < rows.length; i++) counts[r.index.get(rows[i])!][c.index.get(columns[i])!]++;
  const rowTotals = counts.map((row) => row.reduce((a, b) => a + b, 0));
  const columnTotals = c.labels.map((_, j) => counts.reduce((acc, row) => acc + row[j], 0));
  const total = rows.length;
  return {
    rowLabels: r.labels,
    columnLabels: c.labels,
    counts,
    rowTotals,
    columnTotals,
    total,
    shareOfTotal: counts.map((row) => row.map((v) => v / total)),
    shareOfRow: counts.map((row, i) => row.map((v) => v / rowTotals[i])),
    shareOfColumn: counts.map((row) => row.map((v, j) => v / columnTotals[j])),
  };
}

// ───────────────────────────── średnie ważone i średnie grup ─────────────────────────────

/**
 * Średnia ważona (weighted mean): belka z klockami o różnej masie.
 * Wzór słowny: średnia ważona = suma (waga × wartość) / suma wag.
 * Wagi równe → zwykła średnia. Suma wag 0 → NaN. Zgodne z numpy.average(xs, weights=ws).
 */
export function weightedMean(xs: Numbers, weights: Numbers): number {
  checkSameLength(xs, weights, 'weightedMean');
  let weighted = 0;
  let totalWeight = 0;
  for (let i = 0; i < xs.length; i++) {
    weighted += weights[i] * xs[i];
    totalWeight += weights[i];
  }
  if (totalWeight === 0) return NaN;
  return weighted / totalWeight;
}

export interface GroupMeans {
  /** Etykiety grup w kolejności pierwszego wystąpienia. */
  labels: Category[];
  /** Liczba wartości w każdej grupie. */
  counts: number[];
  /** Suma wartości w każdej grupie. */
  sums: number[];
  /** Średnia każdej grupy: suma / liczba. */
  means: number[];
}

/**
 * Średnie w grupach (np. średni czas klatki w każdej sesji).
 * Wzór słowny: dla każdej grupy osobno: średnia grupy = suma wartości grupy / liczba wartości grupy.
 * `groups[i]` mówi, do której grupy należy `values[i]` (numer sesji, identyfikator użytkownika…).
 */
export function groupMeans(values: Numbers, groups: ArrayLike<Category>): GroupMeans {
  checkSameLength(values, groups, 'groupMeans');
  const index = new Map<Category, number>();
  const labels: Category[] = [];
  const counts: number[] = [];
  const sums: number[] = [];
  for (let i = 0; i < values.length; i++) {
    let g = index.get(groups[i]);
    if (g === undefined) {
      g = labels.length;
      index.set(groups[i], g);
      labels.push(groups[i]);
      counts.push(0);
      sums.push(0);
    }
    counts[g]++;
    sums[g] += values[i];
  }
  return { labels, counts, sums, means: sums.map((s, g) => s / counts[g]) };
}

/**
 * Średnia ze średnich grup (mean of group means) — „średnia po sesjach" albo „po użytkownikach".
 * Wzór słowny: 1. policz średnią w każdej grupie, 2. weź zwykłą średnią z tych średnich (każda grupa waży tyle samo).
 * Porównaj ze zwykłą `mean(values)` — „średnią po próbkach", w której grupa waży tyle, ile ma próbek.
 * Obie liczby są poprawne, ale odpowiadają na różne pytania (lekcja 1.13):
 *   po próbkach: „jak wygląda typowa klatka",  po sesjach: „jak wygląda typowa sesja".
 * Zachodzi: średnia po próbkach = weightedMean(średnie grup, liczebności grup).
 */
export function meanOfGroupMeans(values: Numbers, groups: ArrayLike<Category>): number {
  if (values.length === 0) return NaN;
  return mean(groupMeans(values, groups).means);
}

// ───────────────────────────── szeregi w czasie ─────────────────────────────

export type WindowAlign = 'trailing' | 'centered';

/**
 * Średnia krocząca (moving average) z okna o stałej liczbie punktów.
 * Wzór słowny: wynik w punkcie i = średnia z `window` kolejnych wartości:
 *   'trailing' (domyślnie): wartości i − window + 1 … i  — tylko przeszłość, jak na żywym wykresie,
 *   'centered': okno wyśrodkowane, od i − część całkowita(window / 2) do tego miejsca + window − 1.
 * Tam, gdzie okno nie mieści się w danych, wynik to NaN (nie udajemy średniej z niepełnego okna).
 * Liczymy z „biegnącą sumą": przy przesunięciu okna dokładamy wartość wchodzącą i odejmujemy wychodzącą.
 * Zgodne z pandas Series.rolling(window, center=…).mean().
 */
export function movingAverage(xs: Numbers, window: number, align: WindowAlign = 'trailing'): Float64Array {
  if (!Number.isInteger(window) || window < 1) throw new Error(`movingAverage: okno musi być dodatnią liczbą całkowitą, dostałem ${window}`);
  const n = xs.length;
  const out = new Float64Array(n).fill(NaN);
  // shift: o ile pozycja wyniku jest przesunięta względem KOŃCA okna
  const shift = align === 'centered' ? window - 1 - Math.floor(window / 2) : 0;
  let windowSum = 0;
  for (let end = 0; end < n; end++) {
    windowSum += xs[end];
    if (end >= window) windowSum -= xs[end - window];
    if (end >= window - 1) out[end - shift] = windowSum / window;
  }
  return out;
}

/**
 * Wygładzanie wykładnicze (exponential smoothing): każda nowa wartość przesuwa wygładzoną linię o część drogi.
 * Wzór słowny: wygładzona(0) = wartość(0);
 *   wygładzona(i) = α × wartość(i) + (1 − α) × wygładzona(i − 1).
 * α bliskie 1: szybko reaguje, mało wygładza; α bliskie 0: gładko, ale z opóźnieniem (lekcja 10.3).
 * Zgodne z pandas Series.ewm(alpha=α, adjust=False).mean().
 */
export function exponentialSmoothing(xs: Numbers, alpha: number): Float64Array {
  if (!(alpha > 0 && alpha <= 1)) throw new Error(`exponentialSmoothing: α musi być z zakresu (0, 1], dostałem ${alpha}`);
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = i === 0 ? xs[0] : alpha * xs[i] + (1 - alpha) * out[i - 1];
  return out;
}

/** Sprawdza, że czasy nie maleją (algorytmy okien czasowych tego wymagają). */
function checkNondecreasing(times: Numbers, where: string): void {
  for (let i = 1; i < times.length; i++) {
    if (!(times[i] >= times[i - 1])) throw new Error(`${where}: czasy muszą być uporządkowane rosnąco (pozycja ${i})`);
  }
}

/**
 * Średnia w oknie czasowym (time-window mean): dla każdego punktu średnia z wartości z ostatnich `windowLength` jednostek czasu.
 * Wzór słowny: wynik w chwili t = średnia z wartości, których czas leży w (t − długość okna, t] — prawy koniec
 * włącznie, lewy nie. W odróżnieniu od `movingAverage` okno ma stałą DŁUGOŚĆ W CZASIE, nie stałą liczbę punktów
 * — działa przy nierównych odstępach (np. zapis „przy zmianie"). Okno kończy się na BIEŻĄCYM wierszu: gdy dwa
 * wiersze mają ten sam czas, w wyniku pierwszego drugiego jeszcze nie ma.
 * Czasy muszą być uporządkowane rosnąco. Dwa wskaźniki (początek i koniec okna) przesuwają się tylko do przodu.
 * Zgodne z pandas Series.rolling('<długość>s').mean() na indeksie czasowym.
 */
export function timeWindowMean(times: Numbers, values: Numbers, windowLength: number): Float64Array {
  checkSameLength(times, values, 'timeWindowMean');
  checkNondecreasing(times, 'timeWindowMean');
  if (!(windowLength > 0)) throw new Error(`timeWindowMean: długość okna musi być dodatnia, dostałem ${windowLength}`);
  const n = times.length;
  const out = new Float64Array(n);
  let start = 0;
  let windowSum = 0;
  for (let end = 0; end < n; end++) {
    windowSum += values[end];
    while (times[start] <= times[end] - windowLength) {
      windowSum -= values[start];
      start++;
    }
    out[end] = windowSum / (end - start + 1);
  }
  return out;
}

export interface TimeBins {
  /** Początek każdego przedziału czasu. */
  starts: Float64Array;
  /** Liczba punktów w przedziale. */
  counts: Uint32Array;
  /** Średnia wartości w przedziale (pusty przedział: NaN). */
  means: Float64Array;
}

/**
 * Średnie w kolejnych przedziałach czasu (np. „średni FPS w każdej godzinie").
 * Wzór słowny: numer przedziału = część całkowita z ((czas − początek) / szerokość przedziału);
 * w każdym przedziale: średnia = suma wartości / liczba wartości.
 * Przedziały od tego, w który wpada najwcześniejszy czas, do tego, w który wpada najpóźniejszy — puste też są w wyniku.
 * Kolejność czasów dowolna.
 */
export function timeBinMeans(times: Numbers, values: Numbers, binWidth: number, origin = 0): TimeBins {
  checkSameLength(times, values, 'timeBinMeans');
  if (!(binWidth > 0)) throw new Error(`timeBinMeans: szerokość przedziału musi być dodatnia, dostałem ${binWidth}`);
  if (times.length === 0) return { starts: new Float64Array(0), counts: new Uint32Array(0), means: new Float64Array(0) };
  const first = Math.floor((min(times) - origin) / binWidth);
  const last = Math.floor((max(times) - origin) / binWidth);
  const bins = last - first + 1;
  const counts = new Uint32Array(bins);
  const sums = new Float64Array(bins);
  for (let i = 0; i < times.length; i++) {
    const b = Math.floor((times[i] - origin) / binWidth) - first;
    counts[b]++;
    sums[b] += values[i];
  }
  const starts = new Float64Array(bins);
  const means = new Float64Array(bins);
  for (let b = 0; b < bins; b++) {
    starts[b] = origin + (first + b) * binWidth;
    means[b] = counts[b] > 0 ? sums[b] / counts[b] : NaN;
  }
  return { starts, counts, means };
}

export interface CyclicMeans {
  /** Początek każdego kawałka cyklu (np. 0, 1, …, 23 dla godzin doby). */
  phaseStarts: Float64Array;
  counts: Uint32Array;
  /** Średnia w każdym kawałku cyklu (pusty: NaN). */
  means: Float64Array;
}

/**
 * Średnie w rytmie (np. rytm dobowy: średnia liczba sesji o każdej godzinie, ze wszystkich dni razem).
 * Wzór słowny:
 *   faza = reszta z dzielenia (czas − początek) przez długość cyklu   — „która godzina doby",
 *   kawałek = część całkowita z (faza / (długość cyklu / liczba kawałków)),
 *   w każdym kawałku: średnia = suma wartości / liczba wartości.
 * Przykład: czasy w godzinach, cykl 24, kawałków 24 → średnia dla każdej godziny doby.
 */
export function cyclicMeans(times: Numbers, values: Numbers, period: number, parts: number, origin = 0): CyclicMeans {
  checkSameLength(times, values, 'cyclicMeans');
  if (!(period > 0) || !Number.isInteger(parts) || parts < 1) throw new Error('cyclicMeans: zły cykl albo liczba kawałków');
  const width = period / parts;
  const counts = new Uint32Array(parts);
  const sums = new Float64Array(parts);
  for (let i = 0; i < times.length; i++) {
    let phase = (times[i] - origin) % period;
    if (phase < 0) phase += period; // reszta z liczby ujemnej w JS jest ujemna
    const part = Math.min(parts - 1, Math.floor(phase / width));
    counts[part]++;
    sums[part] += values[i];
  }
  const phaseStarts = new Float64Array(parts);
  const means = new Float64Array(parts);
  for (let k = 0; k < parts; k++) {
    phaseStarts[k] = k * width;
    means[k] = counts[k] > 0 ? sums[k] / counts[k] : NaN;
  }
  return { phaseStarts, counts, means };
}

// ───────────────────────────── chmura punktów 2D/3D ─────────────────────────────

/** Punkt: [x, y] albo [x, y, z] (np. Vec3 ze src/world). */
export type Point = ArrayLike<number>;
/** Chmura punktów: tablica punktów o tym samym wymiarze. */
export type Points = ArrayLike<Point>;

/** Zamienia płaską tablicę [x0, y0, z0, x1, y1, z1, …] na tablicę punktów o wymiarze `dim`. */
export function pointsFromFlat(flat: Numbers, dim: number): Float64Array[] {
  if (!Number.isInteger(dim) || dim < 1 || flat.length % dim !== 0) throw new Error(`pointsFromFlat: długość ${flat.length} nie dzieli się przez wymiar ${dim}`);
  const out: Float64Array[] = [];
  for (let i = 0; i < flat.length; i += dim) {
    const p = new Float64Array(dim);
    for (let d = 0; d < dim; d++) p[d] = flat[i + d];
    out.push(p);
  }
  return out;
}

function dimensionOf(points: Points, where: string): number {
  if (points.length === 0) return 0;
  const dim = points[0].length;
  for (let i = 1; i < points.length; i++) {
    if (points[i].length !== dim) throw new Error(`${where}: punkty mają różne wymiary (${dim} i ${points[i].length})`);
  }
  return dim;
}

/**
 * Środek ciężkości (centroid) chmury punktów.
 * Wzór słowny: każda współrzędna środka = średnia tej współrzędnej po wszystkich punktach
 * (środek x = średnia z x, środek y = średnia z y, środek z = średnia z z).
 * Pusta chmura → pusty wynik.
 */
export function centroid(points: Points): Float64Array {
  const dim = dimensionOf(points, 'centroid');
  const out = new Float64Array(dim);
  const n = points.length;
  for (let i = 0; i < n; i++) for (let d = 0; d < dim; d++) out[d] += points[i][d];
  for (let d = 0; d < dim; d++) out[d] /= n;
  return out;
}

/**
 * Macierz kowariancji (covariance matrix) chmury punktów: tabela dim × dim.
 * Wzór słowny: komórka (a, b) = kowariancja współrzędnej a ze współrzędną b
 *   = suma ((a − środek a) × (b − środek b)) / (liczba punktów − ddof).
 * Na przekątnej leżą wariancje współrzędnych, poza nią — jak współrzędne „chodzą razem".
 * ddof = 1 (domyślnie, jak numpy.cov). Zgodne z numpy.cov(punkty.T, ddof=ddof).
 */
export function covarianceMatrix(points: Points, ddof = 1): number[][] {
  const dim = dimensionOf(points, 'covarianceMatrix');
  const n = points.length;
  const center = centroid(points);
  const out = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < dim; a++) {
      const da = points[i][a] - center[a];
      for (let b = a; b < dim; b++) out[a][b] += da * (points[i][b] - center[b]);
    }
  }
  for (let a = 0; a < dim; a++) {
    for (let b = a; b < dim; b++) {
      out[a][b] = n - ddof > 0 ? out[a][b] / (n - ddof) : NaN;
      out[b][a] = out[a][b];
    }
  }
  return out;
}

export interface Eigen {
  /** Wartości własne malejąco. */
  values: number[];
  /** vectors[k] — wektor własny (długości 1) dla values[k]. */
  vectors: number[][];
}

/**
 * Wartości i wektory własne macierzy SYMETRYCZNEJ (np. macierzy kowariancji 2 × 2 albo 3 × 3) — metoda Jacobiego.
 * Po co: wektory własne macierzy kowariancji to kierunki osi elipsy/elipsoidy rozrzutu,
 * a wartości własne — wariancje chmury wzdłuż tych osi.
 * Algorytm słownie:
 *   1. znajdź największy co do wielkości element POZA przekątną,
 *   2. obróć układ współrzędnych w płaszczyźnie tych dwóch osi o taki kąt, żeby ten element stał się zerem,
 *   3. powtarzaj, aż wszystko poza przekątną będzie (prawie) zerem — na przekątnej zostają wartości własne,
 *      a złożenie wszystkich obrotów daje wektory własne.
 * KONWENCJA ZNAKU: wektor własny jest wyznaczony z dokładnością do znaku; tu jego największa co do wielkości
 * współrzędna jest dodatnia (numpy.linalg.eigh może zwrócić wektor przeciwny). Wartości własne jak w eigh, ale malejąco.
 */
export function symmetricEigen(matrix: ArrayLike<ArrayLike<number>>): Eigen {
  const dim = matrix.length;
  const a = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => matrix[i][j]));
  for (let i = 0; i < dim; i++) {
    for (let j = 0; j < i; j++) {
      const scale = Math.max(Math.abs(a[i][j]), Math.abs(a[j][i]), 1e-300);
      if (Math.abs(a[i][j] - a[j][i]) > 1e-9 * scale) throw new Error('symmetricEigen: macierz nie jest symetryczna');
    }
  }
  // v — złożenie obrotów; na początku macierz jednostkowa (kolumny = wektory własne)
  const v: number[][] = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100 * dim * dim; sweep++) {
    // 1. największy element poza przekątną
    let p = 0;
    let q = 1;
    let largest = 0;
    for (let i = 0; i < dim; i++) {
      for (let j = i + 1; j < dim; j++) {
        if (Math.abs(a[i][j]) > largest) {
          largest = Math.abs(a[i][j]);
          p = i;
          q = j;
        }
      }
    }
    let diagonalSize = 0;
    for (let i = 0; i < dim; i++) diagonalSize = Math.max(diagonalSize, Math.abs(a[i][i]));
    if (largest <= 1e-15 * diagonalSize || largest === 0) break;
    // 2. kąt obrotu, który zeruje a[p][q]: tangens kąta z równania kwadratowego (wersja stabilna numerycznie)
    const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
    const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
    const c = 1 / Math.sqrt(t * t + 1);
    const s = t * c;
    // obrót: a ← obrót^T × a × obrót, v ← v × obrót
    for (let k = 0; k < dim; k++) {
      const akp = a[k][p];
      const akq = a[k][q];
      a[k][p] = c * akp - s * akq;
      a[k][q] = s * akp + c * akq;
    }
    for (let k = 0; k < dim; k++) {
      const apk = a[p][k];
      const aqk = a[q][k];
      a[p][k] = c * apk - s * aqk;
      a[q][k] = s * apk + c * aqk;
    }
    for (let k = 0; k < dim; k++) {
      const vkp = v[k][p];
      const vkq = v[k][q];
      v[k][p] = c * vkp - s * vkq;
      v[k][q] = s * vkp + c * vkq;
    }
  }
  const order = Array.from({ length: dim }, (_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  const values = order.map((i) => a[i][i]);
  const vectors = order.map((col) => {
    const vec = Array.from({ length: dim }, (_, k) => v[k][col]);
    let biggest = 0;
    for (let k = 1; k < dim; k++) if (Math.abs(vec[k]) > Math.abs(vec[biggest])) biggest = k;
    return vec[biggest] < 0 ? vec.map((x) => -x) : vec;
  });
  return { values, vectors };
}

export interface SpreadAxis {
  /** Kierunek osi (wektor długości 1). */
  direction: number[];
  /** Wariancja chmury wzdłuż tej osi (wartość własna). */
  variance: number;
  /** Długość PÓŁOSI: liczba odchyleń × pierwiastek z wariancji. */
  radius: number;
}

export interface SpreadEllipsoid {
  /** Środek ciężkości chmury. */
  center: Float64Array;
  /** Macierz kowariancji (ddof = 1). */
  covariance: number[][];
  /** Osie od najdłuższej do najkrótszej. */
  axes: SpreadAxis[];
}

/**
 * Elipsa (2D) albo elipsoida (3D) rozrzutu chmury punktów.
 * Wzór słowny:
 *   1. środek = środek ciężkości,
 *   2. macierz kowariancji punktów,
 *   3. osie = wektory własne macierzy kowariancji (kierunki największego i najmniejszego rozrzutu),
 *   4. długość półosi = liczba odchyleń × pierwiastek z wartości własnej (odchylenie wzdłuż tej osi).
 * `sdCount` — ile odchyleń standardowych (domyślnie 2). Dla danych z normalnego wielowymiarowego elipsa
 * „2 odchylenia" obejmuje ok. 86% punktów w 2D i ok. 74% w 3D; żeby objąć odsetek p, weź
 * sdCount = pierwiastek z chi2Quantile(p, wymiar) (dist.ts) — w 2D to pierwiastek z (−2 × ln(1 − p)).
 */
export function spreadEllipsoid(points: Points, sdCount = 2): SpreadEllipsoid {
  const center = centroid(points);
  const cov = covarianceMatrix(points, 1);
  const { values, vectors } = symmetricEigen(cov);
  const axes = values.map((variance, k) => ({
    direction: vectors[k],
    variance,
    radius: sdCount * Math.sqrt(Math.max(0, variance)),
  }));
  return { center, covariance: cov, axes };
}

// ───────────────────────────── woksele ─────────────────────────────

export interface VoxelCell {
  /** Numer komórki wzdłuż każdej osi (może być ujemny). */
  index: number[];
  /** Liczba punktów w komórce. */
  count: number;
  /** Narożnik komórki o najmniejszych współrzędnych. */
  min: number[];
  /** Środek komórki. */
  center: number[];
}

export interface VoxelGrid {
  /** Rozmiar komórki wzdłuż każdej osi. */
  size: number[];
  /** Przesunięcie siatki wzdłuż każdej osi (gdzie zaczyna się komórka numer 0). */
  offset: number[];
  /** Tylko NIEPUSTE komórki, uporządkowane po numerach (najpierw x, potem y, potem z). */
  cells: VoxelCell[];
}

function perAxis(value: number | ArrayLike<number>, dim: number, where: string): number[] {
  if (typeof value === 'number') return new Array<number>(dim).fill(value);
  if (value.length !== dim) throw new Error(`${where}: podano ${value.length} wartości dla wymiaru ${dim}`);
  return Array.from(value);
}

/**
 * Zliczanie w wokselach (voxels): dzielimy przestrzeń na sześcienne (albo prostopadłościenne) komórki
 * i liczymy, ile punktów wpadło do każdej. Działa też w 2D (piksele).
 * Wzór słowny: numer komórki wzdłuż osi = część całkowita z ((współrzędna − przesunięcie) / rozmiar komórki).
 * Komórka zawiera swoją dolną ściankę, a górnej nie (jak koszyk histogramu).
 * `size` i `offset` — jedna liczba dla wszystkich osi albo osobno dla każdej.
 * Przesunięcie siatki o pół komórki potrafi zmienić mapę — to sedno lekcji 5.18.
 */
export function voxelCounts(points: Points, size: number | ArrayLike<number>, offset: number | ArrayLike<number> = 0): VoxelGrid {
  const dim = dimensionOf(points, 'voxelCounts');
  const sizes = perAxis(size, dim, 'voxelCounts (rozmiar)');
  const offsets = perAxis(offset, dim, 'voxelCounts (przesunięcie)');
  if (sizes.some((s) => !(s > 0))) throw new Error('voxelCounts: rozmiar komórki musi być dodatni');
  const cellsByKey = new Map<string, VoxelCell>();
  for (let i = 0; i < points.length; i++) {
    const index = new Array<number>(dim);
    for (let d = 0; d < dim; d++) index[d] = Math.floor((points[i][d] - offsets[d]) / sizes[d]);
    const key = index.join(',');
    const cell = cellsByKey.get(key);
    if (cell) {
      cell.count++;
    } else {
      const lower = index.map((k, d) => offsets[d] + k * sizes[d]);
      cellsByKey.set(key, { index, count: 1, min: lower, center: lower.map((m, d) => m + sizes[d] / 2) });
    }
  }
  const cells = [...cellsByKey.values()].sort((p, q) => {
    for (let d = 0; d < dim; d++) if (p.index[d] !== q.index[d]) return p.index[d] - q.index[d];
    return 0;
  });
  return { size: sizes, offset: offsets, cells };
}

// ───────────────────────────── gęstość jądrowa ─────────────────────────────

const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

/** Jądro Gaussa: wysokość standardowego dzwonu w punkcie u = exp(−u² / 2) / pierwiastek z 2π. */
export function gaussianKernel(u: number): number {
  return Math.exp(-0.5 * u * u) * INV_SQRT_2PI;
}

/**
 * Gęstość jądrowa 1D (kernel density estimate, KDE) z jądrem Gaussa — „wygładzony histogram".
 * Wzór słowny: na każdą wartość danych kładziemy mały dzwon o szerokości h (odchyleniu standardowym h);
 *   gęstość w punkcie x = suma wysokości wszystkich dzwonów w x / liczba wartości
 *                      = (1 / (n × h)) × suma jądra((x − wartość) / h).
 * Pole pod krzywą = 1. Małe h: szum (każdy klocek widać osobno), duże h: zatarty kształt.
 * Liczy gęstość w każdym punkcie `at`. Koszt: liczba danych × liczba punktów `at`.
 * Zgodne ze scipy.stats.gaussian_kde(xs, bw_method=h / odchylenie(xs, ddof=1)) — scipy podaje szerokość jako
 * mnożnik odchylenia danych, tu podajemy ją wprost w jednostkach danych.
 */
export function kde1d(xs: Numbers, bandwidth: number, at: Numbers): Float64Array {
  if (!(bandwidth > 0)) throw new Error(`kde1d: szerokość musi być dodatnia, dostałem ${bandwidth}`);
  const n = xs.length;
  const out = new Float64Array(at.length);
  if (n === 0) return out.fill(NaN);
  for (let j = 0; j < at.length; j++) {
    let heights = 0;
    for (let i = 0; i < n; i++) heights += gaussianKernel((at[j] - xs[i]) / bandwidth);
    out[j] = heights / (n * bandwidth);
  }
  return out;
}

/**
 * Gęstość jądrowa w 2D albo 3D (dowolny wymiar) z jądrem Gaussa „iloczynowym": dzwon w każdej osi osobno.
 * Wzór słowny: gęstość w punkcie q = (1 / n) × suma po punktach danych z
 *   [ jądro((q_x − p_x) / h_x) / h_x ] × [ jądro((q_y − p_y) / h_y) / h_y ] × [ to samo dla z ].
 * `bandwidth` — jedna szerokość dla wszystkich osi albo osobno dla każdej (np. inna w pionie).
 * Wynik: gęstość na jednostkę pola (2D) albo objętości (3D). Koszt: liczba danych × liczba punktów `at`
 * (siatka 20 × 20 × 20 i 2000 punktów: ok. 0,4 s; siatka 40 × 40 × 40 — ok. 3 s; liczyć raz, nie co klatkę).
 * KONWENCJA: scipy.stats.gaussian_kde w wielu wymiarach kształtuje dzwon według kowariancji danych (pochylona elipsa);
 * tu dzwon jest ustawiony wzdłuż osi, z szerokościami podanymi wprost. Wzorzec liczony w numpy.
 */
export function kdeNd(points: Points, bandwidth: number | ArrayLike<number>, at: Points): Float64Array {
  const dim = dimensionOf(points, 'kdeNd');
  const out = new Float64Array(at.length);
  if (points.length === 0) return out.fill(NaN);
  const h = perAxis(bandwidth, dim, 'kdeNd (szerokość)');
  if (h.some((v) => !(v > 0))) throw new Error('kdeNd: szerokość musi być dodatnia');
  let volume = 1; // iloczyn szerokości — mianownik jądra
  for (let d = 0; d < dim; d++) volume *= h[d];
  const n = points.length;
  const norm = Math.pow(INV_SQRT_2PI, dim) / (n * volume);
  for (let j = 0; j < at.length; j++) {
    const q = at[j];
    if (q.length !== dim) throw new Error('kdeNd: punkt zapytania ma inny wymiar niż dane');
    let heights = 0;
    for (let i = 0; i < n; i++) {
      // iloczyn exp(−u²/2) po osiach = exp(−(suma u²)/2)
      let squares = 0;
      for (let d = 0; d < dim; d++) {
        const u = (q[d] - points[i][d]) / h[d];
        squares += u * u;
      }
      heights += Math.exp(-0.5 * squares);
    }
    out[j] = heights * norm;
  }
  return out;
}

/**
 * Szerokość wygładzania według reguły kciuka Silvermana (podpowiedź na start suwaka).
 * Wzór słowny: h = 0,9 × mniejsza z liczb (odchylenie standardowe, IQR / 1,34) × liczba wartości^(−1/5).
 * „Mniejsza z dwóch" chroni przed za dużym h, gdy rozkład ma dwa garby albo długi ogon.
 * KONWENCJA: to wariant z R (bw.nrd0), nie scipy — w scipy 'silverman' to 1,06 × odchylenie × n^(−1/5),
 * patrz `normalReferenceBandwidth`. Gdy obie miary są 0 (wszystkie wartości równe): NaN.
 */
export function silvermanBandwidth(xs: Numbers): number {
  const n = xs.length;
  if (n < 2) return NaN;
  const s = sd(xs, 1);
  const robust = iqr(xs) / 1.34;
  let spread = Math.min(s, robust);
  if (!(spread > 0)) spread = s > 0 ? s : robust;
  if (!(spread > 0)) return NaN;
  return 0.9 * spread * Math.pow(n, -0.2);
}

/**
 * Szerokość wygładzania „z założenia dzwonu" (normal reference rule) — osobno dla każdej osi.
 * Wzór słowny: h_oś = odchylenie standardowe tej osi × (4 / ((wymiar + 2) × liczba punktów))^(1 / (wymiar + 4)).
 * W 1D: ≈ 1,06 × odchylenie × n^(−1/5). Najlepsza, gdy dane naprawdę są dzwonem; przy dwóch garbach za duża.
 * Zgodne z mnożnikiem 'silverman' w scipy.stats.gaussian_kde × odchylenie danej osi (ddof = 1).
 * Wejście: tablica liczb (1D) albo chmura punktów.
 */
export function normalReferenceBandwidth(data: Numbers | Points): number[] {
  const n = data.length;
  if (n < 2) return [NaN];
  const first = data[0] as number | Point;
  const columns: Float64Array[] = [];
  if (typeof first === 'number') {
    columns.push(Float64Array.from(data as Numbers));
  } else {
    const pts = data as Points;
    const dim = dimensionOf(pts, 'normalReferenceBandwidth');
    for (let d = 0; d < dim; d++) columns.push(Float64Array.from({ length: n }, (_, i) => pts[i][d]));
  }
  const dim = columns.length;
  const factor = Math.pow(4 / ((dim + 2) * n), 1 / (dim + 4));
  return columns.map((col) => sd(col, 1) * factor);
}

// ───────────────────────────── szerokość koszyka histogramu ─────────────────────────────

/**
 * Liczba koszyków wg reguły Sturgesa.
 * Wzór słowny: koszyki = sufit z (log₂(liczba wartości) + 1).  100 wartości → 8 koszyków, 1000 → 11.
 * Dobra dla małych prób z dzwonu; przy dużych danych daje za mało koszyków.
 */
export function sturgesBins(n: number): number {
  if (!(n >= 1)) return 1;
  return Math.ceil(Math.log2(n) + 1);
}

/**
 * Szerokość koszyka wg reguły Freedmana–Diaconisa.
 * Wzór słowny: szerokość = 2 × IQR / pierwiastek sześcienny z liczby wartości.
 * Opiera się na IQR, więc długi ogon jej nie rozdmuchuje. IQR = 0 → szerokość 0 (reguła nie działa).
 */
export function freedmanDiaconisWidth(xs: Numbers): number {
  const n = xs.length;
  if (n === 0) return NaN;
  return (2 * iqr(xs)) / Math.cbrt(n);
}

/**
 * Ustawienia histogramu (min, max, liczba koszyków) według reguły — gotowe do przekazania do `histogram`.
 * Wzór słowny: zakres = od najmniejszej do największej wartości;
 *   'sturges': szerokość = rozstęp / (log₂ n + 1);   'fd': szerokość = 2 × IQR / pierwiastek sześcienny z n;
 *   liczba koszyków = sufit z (rozstęp / szerokość), co najmniej 1.
 * Zgodne z numpy.histogram_bin_edges(xs, bins='sturges' / 'fd'). Gdy wszystkie wartości są równe,
 * zakres poszerzamy o 0,5 w każdą stronę (jak numpy).
 */
export function histogramBinsByRule(xs: Numbers, rule: 'sturges' | 'fd'): HistogramOptions {
  const n = xs.length;
  if (n === 0) throw new Error('histogramBinsByRule: brak danych');
  let lo = min(xs);
  let hi = max(xs);
  if (lo === hi) {
    lo -= 0.5;
    hi += 0.5;
  }
  const spread = max(xs) - min(xs);
  const width = rule === 'sturges' ? spread / (Math.log2(n) + 1) : freedmanDiaconisWidth(xs);
  const bins = width > 0 ? Math.max(1, Math.ceil((hi - lo) / width)) : 1;
  return { min: lo, max: hi, bins };
}

// ───────────────────────────── garby histogramu i wartości najczęstsze ─────────────────────────────

/** Jeden garb histogramu. Numery koszyków od 0; −1 i counts.length to dopisane zera za krawędziami. */
export interface HistogramPeak {
  /** Koszyk szczytu; przy równym rzędzie najwyższych słupków — środkowy (lewy z dwóch środkowych). */
  index: number;
  /** Wysokość szczytu (liczba wartości w koszyku). */
  height: number;
  /** Wybitność: o ile trzeba zejść, żeby dojść do wyższego garbu albo do krawędzi wykresu. */
  prominence: number;
  /** Najniższy słupek po lewej (dołek), od którego liczona jest wybitność; −1 = zero za lewą krawędzią. */
  leftBase: number;
  /** Najniższy słupek po prawej; counts.length = zero za prawą krawędzią. */
  rightBase: number;
}

/**
 * Garby histogramu — szczyty zliczeń, które wystają co najmniej o `minProminence`.
 *
 * Algorytm (jak scipy.signal.find_peaks(zliczenia dopełnione zerem z obu stron, prominence=próg)):
 *   1. Dopisz koszyk 0 przed pierwszym i za ostatnim — histogram „opada do zera" za krawędziami.
 *   2. Szczyt = słupek (albo równy rząd słupków) wyższy od obu sąsiadów. W rzędzie bierzemy środkowy.
 *   3. Idź od szczytu w lewo, póki słupki nie są wyższe od szczytu; zapamiętaj najniższy (lewy dołek).
 *      To samo w prawo (prawy dołek).
 *   4. Wybitność = wysokość szczytu − wyższy z dwóch dołków.
 *   5. Zostaw szczyty z wybitnością ≥ minProminence (0 = wszystkie szczyty).
 * Przykład: [1, 5, 2, 4, 1] → szczyty w koszykach 1 (wybitność 5 − 0 = 5: wyższego garbu nie ma, schodzimy
 * do zera za krawędzią) i 3 (wybitność 4 − 2 = 2: na lewo leży wyższy garb, dołek między nimi to 2).
 * Przy remisie dołków wybieramy ten bliższy szczytu (jak scipy).
 */
export function histogramPeaks(counts: Numbers, minProminence = 0): HistogramPeak[] {
  const n = counts.length;
  const x = new Float64Array(n + 2);
  for (let i = 0; i < n; i++) x[i + 1] = counts[i];
  const out: HistogramPeak[] = [];
  let i = 1;
  while (i < x.length - 1) {
    if (x[i - 1] < x[i]) {
      let ahead = i + 1;
      while (ahead < x.length - 1 && x[ahead] === x[i]) ahead++;
      if (x[ahead] < x[i]) {
        const at = Math.floor((i + ahead - 1) / 2);
        const h = x[at];
        let leftMin = h;
        let leftBase = at;
        for (let j = at; j >= 0 && x[j] <= h; j--) {
          if (x[j] < leftMin) {
            leftMin = x[j];
            leftBase = j;
          }
        }
        let rightMin = h;
        let rightBase = at;
        for (let j = at; j < x.length && x[j] <= h; j++) {
          if (x[j] < rightMin) {
            rightMin = x[j];
            rightBase = j;
          }
        }
        const prominence = h - Math.max(leftMin, rightMin);
        if (prominence >= minProminence) out.push({ index: at - 1, height: h, prominence, leftBase: leftBase - 1, rightBase: rightBase - 1 });
        i = ahead;
      }
    }
    i++;
  }
  return out;
}

/**
 * Wartości najczęstsze (dominanta, ang. mode): policz, ile razy występuje każda wartość, i weź wszystkie
 * z największą licznością. Przy remisie jest ich kilka. Wynik rosnąco.
 * Przykład: [3, 1, 3, 2, 1] → wartości [1, 3], liczność 2.  Pusta tablica → wartości [], liczność 0.
 * Zgodne z statistics.multimode z Pythona (po posortowaniu). Wartości porównywane dokładnie (bez koszyków —
 * dla danych ciągłych najpierw histogram).
 */
export function modes(xs: Numbers): { values: number[]; count: number } {
  const tally = new Map<number, number>();
  for (let i = 0; i < xs.length; i++) tally.set(xs[i], (tally.get(xs[i]) ?? 0) + 1);
  let count = 0;
  for (const c of tally.values()) if (c > count) count = c;
  const values = [...tally.keys()].filter((v) => tally.get(v) === count).sort((a, b) => a - b);
  return { values, count };
}

// ───────────────────────────── przekształcenia ─────────────────────────────

/** Przekształcenie z odwrotnością: forward zamienia wartość na nową skalę, inverse wraca. */
export interface Transform {
  name: string;
  forward(x: number): number;
  inverse(y: number): number;
}

/**
 * Logarytm (z przesunięciem): y = log_podstawa(x + przesunięcie);  odwrotnie: x = podstawa^y − przesunięcie.
 * Po co: długi ogon (czasy sesji, ładowania) staje się dzwonem; krok na osi = „razy podstawa" (lekcje 0.5, 3.20).
 * Przesunięcie (np. 1) pozwala zlogarytmować zera w licznikach. x + przesunięcie ≤ 0 → NaN (0 → −Infinity).
 * Uwaga: średnia po zlogarytmowaniu przeliczona z powrotem to średnia GEOMETRYCZNA, nie zwykła.
 */
export function logTransform(base = 10, offset = 0): Transform {
  if (!(base > 0) || base === 1) throw new Error(`logTransform: zła podstawa ${base}`);
  const log = base === 10 ? Math.log10 : base === 2 ? Math.log2 : base === Math.E ? Math.log : (v: number) => Math.log(v) / Math.log(base);
  return {
    name: `log${base === Math.E ? '' : base}(x${offset ? ` + ${offset}` : ''})`,
    forward: (x) => log(x + offset),
    inverse: (y) => Math.pow(base, y) - offset,
  };
}

/**
 * Pierwiastek (z przesunięciem): y = pierwiastek z (x + przesunięcie);  odwrotnie: x = y² − przesunięcie.
 * Łagodniejszy niż logarytm; typowy dla zliczeń (wyrównuje rozrzut liczb z rozkładu Poissona). Ujemne → NaN.
 */
export function sqrtTransform(offset = 0): Transform {
  return {
    name: `sqrt(x${offset ? ` + ${offset}` : ''})`,
    forward: (x) => Math.sqrt(x + offset),
    inverse: (y) => (y < 0 ? NaN : y * y - offset),
  };
}

/**
 * Przekształcenie na rangi względem zbioru odniesienia (rank transform).
 * forward(x): miejsce x w szeregu zbioru odniesienia (od 1, remisy uśrednione jak w `ranks`); dla x leżącego
 *   między wartościami zbioru — interpolacja liniowa między ich rangami; poniżej minimum → ranga minimum,
 *   powyżej maksimum → ranga maksimum.
 * inverse(r): wartość stojąca w szeregu na miejscu r (od 1); dla r ułamkowego — interpolacja liniowa między sąsiadami.
 * Dla wartości ze zbioru: forward(xs) = ranks(xs), a inverse(forward(x)) = x.
 * Po co: zależność „stale rosnąca" staje się liniowa; ranga nie pamięta odległości — ogon przestaje dominować.
 */
export function rankTransform(reference: Numbers): Transform {
  const sorted = sortedCopy(reference);
  const n = sorted.length;
  if (n === 0) throw new Error('rankTransform: pusty zbiór odniesienia');
  // różne wartości i ich średnie rangi
  const distinct: number[] = [];
  const distinctRanks: number[] = [];
  let start = 0;
  while (start < n) {
    let end = start + 1;
    while (end < n && sorted[end] === sorted[start]) end++;
    distinct.push(sorted[start]);
    distinctRanks.push((start + 1 + end) / 2);
    start = end;
  }
  const forward = (x: number): number => {
    if (Number.isNaN(x)) return NaN;
    if (x <= distinct[0]) return distinctRanks[0];
    const last = distinct.length - 1;
    if (x >= distinct[last]) return distinctRanks[last];
    const k = countAtMostSorted(distinct, x) - 1; // distinct[k] ≤ x < distinct[k + 1]
    if (distinct[k] === x) return distinctRanks[k];
    const fraction = (x - distinct[k]) / (distinct[k + 1] - distinct[k]);
    return distinctRanks[k] + fraction * (distinctRanks[k + 1] - distinctRanks[k]);
  };
  const inverse = (r: number): number => {
    if (!(r >= 1 && r <= n)) return NaN;
    const position = r - 1;
    const left = Math.floor(position);
    const fraction = position - left;
    if (fraction === 0) return sorted[left];
    return sorted[left] + fraction * (sorted[left + 1] - sorted[left]);
  };
  return { name: 'ranga(x)', forward, inverse };
}

/** Stosuje przekształcenie do każdej wartości: wynik[i] = forward(xs[i]). */
export function applyTransform(xs: Numbers, transform: Transform): Float64Array {
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = transform.forward(xs[i]);
  return out;
}

/** Odwraca przekształcenie dla każdej wartości: wynik[i] = inverse(ys[i]). */
export function invertTransform(ys: Numbers, transform: Transform): Float64Array {
  const out = new Float64Array(ys.length);
  for (let i = 0; i < ys.length; i++) out[i] = transform.inverse(ys[i]);
  return out;
}
