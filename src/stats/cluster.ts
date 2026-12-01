/**
 * Segmentacja i redukcja wymiaru (część 14 planu, lekcje 14.1–14.3): klastrowanie k-średnich krok po kroku,
 * wybór liczby skupisk (łokieć, sylwetka), standaryzacja cech, składowe główne (PCA) z wartościami własnymi
 * liczonymi metodą Jacobiego, stabilność skupisk przy bootstrapie (skorygowany indeks Randa).
 *
 * Dane podajemy jako WIERSZE: rows[i] = cechy i-tego gracza (np. [czas w Arenie, teleporty, długość sesji]).
 * Cała losowość przez przekazany obiekt Rng (src/stats/rng.ts). Wartości wzorcowe:
 * tests/fixtures/generate_cluster.py → cluster.json (numpy/scipy; scikit-learn w środowisku NIE MA, więc
 * k-średnich, sylwetka i indeks Randa są przeliczone w Pythonie niezależnie, a PCA przez numpy.linalg.eigh).
 *
 * SPIS FUNKCJI
 *
 * Odległości i standaryzacja:
 *   squaredDistance(a, b)                       kwadrat odległości euklidesowej = suma kwadratów różnic cech
 *   euclideanDistance(a, b)                     odległość euklidesowa = pierwiastek z sumy kwadratów różnic
 *   featureColumns(rows)                        wiersze → kolumny (cecha po cesze)
 *   standardizeFeatures(rows, ddof?)            każda cecha: (wartość − średnia) / odchylenie; zwraca też średnie i odchylenia
 *
 * k-średnich (14.1):
 *   initRandomCenters(rows, k, rng)             start losowy: k różnych graczy wylosowanych jako pierwsze środki
 *   initKMeansPlusPlus(rows, k, rng)            start k-means++: kolejny środek losowany z szansą ∝ kwadratowi odległości
 *   assignToNearest(rows, centers)              numer najbliższego środka dla każdego punktu (remis → niższy numer)
 *   computeCenters(rows, labels, k, previous?)  nowe środki = średnie punktów w skupisku (puste skupisko zostaje w miejscu)
 *   withinClusterSumOfSquares(rows, labels, centers)  suma kwadratów odległości punktów od środków (całość i na skupisko)
 *   kMeans(rows, k, options)                    algorytm Lloyda z pełnym śladem (przypisania i środki po każdej iteracji)
 *   kMeansBest(rows, k, rng, restarts?, init?)  kilka startów, zostaje podział o najmniejszej sumie kwadratów
 *   silhouettePoint(rows, labels, i)            sylwetka jednego punktu: a, b i s = (b − a) / większe z (a, b)
 *   silhouetteSamples(rows, labels)             sylwetka każdego punktu
 *   silhouetteScore(rows, labels)               średnia sylwetka (NaN, gdy jest tylko jedno skupisko)
 *   elbowCurve(rows, ks, rng, restarts?)        dla każdego k: suma kwadratów wewnątrz skupisk i średnia sylwetka
 *   elbowPoint(curve)                           „łokieć": k najdalej od prostej łączącej pierwszy i ostatni punkt krzywej
 *
 * Składowe główne (14.2):
 *   covarianceMatrix(rows, ddof?)               macierz kowariancji cech (suma iloczynów odchyleń / (n − 1))
 *   correlationMatrix(rows)                     macierz korelacji cech (kowariancja / iloczyn odchyleń)
 *   jacobiEigen(matrix, options?)               wartości i wektory własne macierzy symetrycznej metodą obrotów Jacobiego
 *   pca(rows, options?)                         PCA: wartości własne, kierunki, udział rozrzutu, ładunki, współrzędne punktów
 *   projectPoints(rows, fit, components?)       współrzędne nowych punktów na pierwszych składowych
 *   reconstructPoints(scores, fit)              powrót ze współrzędnych składowych do przestrzeni cech (cień punktu na płaszczyźnie)
 *
 * Czy segmenty są prawdziwe (14.3):
 *   contingencyTable(labelsA, labelsB)          tabela: ile punktów ma etykietę a w podziale A i etykietę b w podziale B
 *   randIndex(labelsA, labelsB)                 indeks Randa: odsetek par punktów, co do których podziały się zgadzają
 *   adjustedRandIndex(labelsA, labelsB)         skorygowany indeks Randa: zgodność ponad to, czego oczekujemy przy losowym podziale
 *   bootstrapClusterStability(rows, k, rng, options?)  stabilność: ARI i Jaccard skupisk między podziałem pełnym a bootstrapowymi
 *
 * KONWENCJE i odstępstwa od scikit-learn / scipy:
 *   • standardizeFeatures i pca({ standardize: true }) dzielą przez odchylenie z próby (ddof = 1), jak describe.zScores;
 *     sklearn StandardScaler dzieli przez odchylenie populacyjne (ddof = 0). Cecha stała → odchylenie 0 → wartości 0.
 *   • k-średnich: pusta grupa zostaje w poprzednim miejscu (sklearn przenosi ją do najdalszego punktu).
 *     Remis odległości → skupisko o niższym numerze.
 *   • k-means++: jedna próba na środek (klasyczna wersja Arthura i Vassilvitskiego); sklearn domyślnie
 *     losuje 2 + ln k kandydatów i bierze najlepszego.
 *   • Sylwetka: punkt sam w skupisku ma sylwetkę 0 (jak sklearn). Jedno skupisko → średnia NaN (sklearn rzuca wyjątek).
 *   • ARI: oba podziały trywialne (wszystko w jednym albo każdy osobno) → 1, jak sklearn.adjusted_rand_score.
 *   • Wektor własny ma długość 1, a znak dobrany tak, by jego największa co do wartości bezwzględnej
 *     współrzędna była dodatnia (numpy/sklearn mogą zwrócić wektor przeciwny — to ten sam kierunek).
 *   • Wartości własne PCA = rozrzut wzdłuż składowej z dzielnikiem n − 1 (jak sklearn explained_variance_).
 */

import type { Rng } from './rng';
import type { Category, Numbers } from './describe';

/** Wiersze danych: rows[i][j] = cecha j punktu i. */
export type Rows = readonly Numbers[];

// ═════════════════════════════ pomocnicze sprawdzenia ═════════════════════════════

function featureCount(rows: Rows, where: string): number {
  if (rows.length === 0) throw new Error(`${where}: brak danych`);
  const p = rows[0].length;
  if (p === 0) throw new Error(`${where}: punkty nie mają żadnej cechy`);
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].length !== p) throw new Error(`${where}: wiersz ${i} ma ${rows[i].length} cech, a pierwszy ${p}`);
  }
  return p;
}

function checkK(k: number, n: number, where: string): void {
  if (!Number.isInteger(k) || k < 1) throw new Error(`${where}: liczba skupisk musi być całkowita ≥ 1, jest ${k}`);
  if (k > n) throw new Error(`${where}: liczba skupisk (${k}) większa niż liczba punktów (${n})`);
}

// ═════════════════════════════ odległości i standaryzacja ═════════════════════════════

/** Kwadrat odległości euklidesowej = suma po cechach (a − b)². */
export function squaredDistance(a: Numbers, b: Numbers): number {
  let total = 0;
  for (let j = 0; j < a.length; j++) {
    const difference = a[j] - b[j];
    total += difference * difference;
  }
  return total;
}

/** Odległość euklidesowa = pierwiastek(suma po cechach (a − b)²). */
export function euclideanDistance(a: Numbers, b: Numbers): number {
  return Math.sqrt(squaredDistance(a, b));
}

/** Zamiana wierszy na kolumny: columns[j][i] = cecha j punktu i. */
export function featureColumns(rows: Rows): Float64Array[] {
  const p = featureCount(rows, 'featureColumns');
  const columns: Float64Array[] = [];
  for (let j = 0; j < p; j++) {
    const column = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i++) column[i] = rows[i][j];
    columns.push(column);
  }
  return columns;
}

export interface StandardizedFeatures {
  /** Wiersze po standaryzacji. */
  rows: Float64Array[];
  /** Średnia każdej cechy przed standaryzacją. */
  means: Float64Array;
  /** Odchylenie każdej cechy (dzielnik n − ddof). */
  sds: Float64Array;
}

/**
 * Standaryzacja cech — po to, żeby żadna cecha nie przeważała tylko dlatego, że jest w większych jednostkach:
 *   wartość standaryzowana = (wartość − średnia cechy) / odchylenie cechy.
 * Odchylenie z dzielnikiem n − ddof (domyślnie ddof = 1, sklearn StandardScaler: ddof = 0).
 * Cecha stała (odchylenie 0) → wszystkie wartości 0 (samo wyśrodkowanie).
 */
export function standardizeFeatures(rows: Rows, ddof = 1): StandardizedFeatures {
  const p = featureCount(rows, 'standardizeFeatures');
  const n = rows.length;
  const means = new Float64Array(p);
  const sds = new Float64Array(p);
  for (let j = 0; j < p; j++) {
    let total = 0;
    for (let i = 0; i < n; i++) total += rows[i][j];
    means[j] = total / n;
    let squares = 0;
    for (let i = 0; i < n; i++) squares += (rows[i][j] - means[j]) ** 2;
    sds[j] = n - ddof > 0 ? Math.sqrt(squares / (n - ddof)) : NaN;
  }
  const out: Float64Array[] = [];
  for (let i = 0; i < n; i++) {
    const row = new Float64Array(p);
    for (let j = 0; j < p; j++) {
      const centered = rows[i][j] - means[j];
      row[j] = sds[j] > 0 ? centered / sds[j] : 0;
    }
    out.push(row);
  }
  return { rows: out, means, sds };
}

// ═════════════════════════════ k-średnich ═════════════════════════════

/**
 * Start losowy (Forgy): k RÓŻNYCH punktów (różnych wierszy) wylosowanych bez zwracania jako pierwsze środki.
 * Losujemy częściowym tasowaniem Fishera–Yatesa.
 */
export function initRandomCenters(rows: Rows, k: number, rng: Rng): Float64Array[] {
  featureCount(rows, 'initRandomCenters');
  checkK(k, rows.length, 'initRandomCenters');
  const order = Array.from({ length: rows.length }, (_, i) => i);
  const centers: Float64Array[] = [];
  for (let c = 0; c < k; c++) {
    const j = rng.int(c, rows.length - 1);
    const tmp = order[c];
    order[c] = order[j];
    order[j] = tmp;
    centers.push(Float64Array.from(rows[order[c]]));
  }
  return centers;
}

/**
 * Start k-means++: pierwszy środek to losowy punkt; każdy następny losujemy z szansą
 *   szansa punktu = (kwadrat odległości do najbliższego już wybranego środka) / (suma tych kwadratów po wszystkich punktach),
 * więc punkty daleko od obecnych środków mają większą szansę. Gdy wszystkie odległości są zerowe
 * (same duplikaty), następny środek losujemy zwyczajnie.
 */
export function initKMeansPlusPlus(rows: Rows, k: number, rng: Rng): Float64Array[] {
  featureCount(rows, 'initKMeansPlusPlus');
  const n = rows.length;
  checkK(k, n, 'initKMeansPlusPlus');
  const centers: Float64Array[] = [Float64Array.from(rows[rng.int(0, n - 1)])];
  const nearestSquared = new Float64Array(n);
  for (let i = 0; i < n; i++) nearestSquared[i] = squaredDistance(rows[i], centers[0]);
  while (centers.length < k) {
    let total = 0;
    for (let i = 0; i < n; i++) total += nearestSquared[i];
    let chosen = n - 1;
    if (total > 0) {
      const target = rng.float() * total;
      let cumulative = 0;
      for (let i = 0; i < n; i++) {
        cumulative += nearestSquared[i];
        if (cumulative > target) {
          chosen = i;
          break;
        }
      }
    } else {
      chosen = rng.int(0, n - 1);
    }
    const center = Float64Array.from(rows[chosen]);
    centers.push(center);
    for (let i = 0; i < n; i++) {
      const d = squaredDistance(rows[i], center);
      if (d < nearestSquared[i]) nearestSquared[i] = d;
    }
  }
  return centers;
}

/** Każdy punkt dostaje numer najbliższego środka (najmniejszy kwadrat odległości; remis → niższy numer). */
export function assignToNearest(rows: Rows, centers: readonly Numbers[]): Int32Array {
  const labels = new Int32Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    let best = 0;
    let bestDistance = Infinity;
    for (let c = 0; c < centers.length; c++) {
      const d = squaredDistance(rows[i], centers[c]);
      if (d < bestDistance) {
        bestDistance = d;
        best = c;
      }
    }
    labels[i] = best;
  }
  return labels;
}

/**
 * Nowy środek skupiska = średnia punktów do niego przypisanych (cecha po cesze):
 *   środek[c][j] = suma cechy j w skupisku c / liczba punktów w skupisku c.
 * Puste skupisko: zostaje poprzedni środek (gdy go podano), inaczej NaN.
 */
export function computeCenters(rows: Rows, labels: ArrayLike<number>, k: number, previous?: readonly Numbers[]): Float64Array[] {
  const p = featureCount(rows, 'computeCenters');
  const sums: Float64Array[] = Array.from({ length: k }, () => new Float64Array(p));
  const counts = new Int32Array(k);
  for (let i = 0; i < rows.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < p; j++) sums[c][j] += rows[i][j];
  }
  return sums.map((sum, c) => {
    if (counts[c] === 0) return previous ? Float64Array.from(previous[c]) : new Float64Array(p).fill(NaN);
    for (let j = 0; j < p; j++) sum[j] /= counts[c];
    return sum;
  });
}

/**
 * Suma kwadratów wewnątrz skupisk (WCSS, „inercja" w sklearn):
 *   suma po punktach (kwadrat odległości punktu od środka jego skupiska).
 * Zwraca całość i rozbicie na skupiska.
 */
export function withinClusterSumOfSquares(rows: Rows, labels: ArrayLike<number>, centers: readonly Numbers[]): { total: number; perCluster: Float64Array } {
  const perCluster = new Float64Array(centers.length);
  for (let i = 0; i < rows.length; i++) perCluster[labels[i]] += squaredDistance(rows[i], centers[labels[i]]);
  let total = 0;
  for (let c = 0; c < centers.length; c++) total += perCluster[c];
  return { total, perCluster };
}

export interface KMeansStep {
  /** 0 = stan startowy (środki startowe i przypisanie do nich); dalej numer iteracji. */
  iteration: number;
  /** Środki, względem których policzono przypisanie w tym kroku. */
  centers: Float64Array[];
  labels: Int32Array;
  /** Suma kwadratów wewnątrz skupisk dla tej pary (środki, przypisanie). */
  wcss: number;
  /** Największe przesunięcie środka względem poprzedniego kroku (0 w kroku startowym). */
  maxShift: number;
  /** Ile punktów zmieniło skupisko względem poprzedniego kroku. */
  changed: number;
}

export interface KMeansOptions {
  /** 'plusplus' (domyślnie), 'random' albo gotowe środki startowe. */
  init?: 'random' | 'plusplus' | readonly Numbers[];
  /** Wymagany, gdy init to 'random' lub 'plusplus'. */
  rng?: Rng;
  maxIterations?: number;
  /** Zapisywać ślad kroków (domyślnie tak; w symulacjach wyłącz dla szybkości). */
  trace?: boolean;
}

export interface KMeansResult {
  labels: Int32Array;
  centers: Float64Array[];
  wcss: number;
  /** Liczba wykonanych iteracji (przesunięć środków). */
  iterations: number;
  /** Prawda, gdy przypisania przestały się zmieniać przed limitem iteracji. */
  converged: boolean;
  /** Liczebność każdego skupiska. */
  sizes: Int32Array;
  /** Ślad kroków (pusty, gdy trace = false). */
  trace: KMeansStep[];
}

/**
 * Algorytm Lloyda, krok po kroku:
 *   0. wybierz środki startowe i przypisz każdy punkt do najbliższego,
 *   1. przesuń każdy środek do średniej swoich punktów,
 *   2. przypisz każdy punkt do najbliższego (nowego) środka,
 *   3. powtarzaj 1–2, aż żaden punkt nie zmieni skupiska.
 * Każdy krok nie zwiększa sumy kwadratów wewnątrz skupisk, więc algorytm zawsze się zatrzymuje
 * (ale w minimum lokalnym — stąd kilka startów w kMeansBest).
 */
export function kMeans(rows: Rows, k: number, options: KMeansOptions = {}): KMeansResult {
  featureCount(rows, 'kMeans');
  checkK(k, rows.length, 'kMeans');
  const init = options.init ?? 'plusplus';
  const maxIterations = options.maxIterations ?? 300;
  const keepTrace = options.trace ?? true;
  let centers: Float64Array[];
  if (typeof init === 'string') {
    if (!options.rng) throw new Error('kMeans: start losowy wymaga obiektu rng');
    centers = init === 'random' ? initRandomCenters(rows, k, options.rng) : initKMeansPlusPlus(rows, k, options.rng);
  } else {
    if (init.length !== k) throw new Error(`kMeans: podano ${init.length} środków startowych, a k = ${k}`);
    centers = init.map((c) => Float64Array.from(c));
  }
  let labels = assignToNearest(rows, centers);
  const trace: KMeansStep[] = [];
  if (keepTrace) {
    trace.push({ iteration: 0, centers: centers.map((c) => c.slice()), labels: labels.slice(), wcss: withinClusterSumOfSquares(rows, labels, centers).total, maxShift: 0, changed: 0 });
  }
  let iterations = 0;
  let converged = false;
  while (iterations < maxIterations) {
    const newCenters = computeCenters(rows, labels, k, centers);
    let maxShift = 0;
    for (let c = 0; c < k; c++) maxShift = Math.max(maxShift, euclideanDistance(newCenters[c], centers[c]));
    const newLabels = assignToNearest(rows, newCenters);
    let changed = 0;
    for (let i = 0; i < rows.length; i++) if (newLabels[i] !== labels[i]) changed++;
    centers = newCenters;
    labels = newLabels;
    iterations++;
    if (keepTrace) {
      trace.push({ iteration: iterations, centers: centers.map((c) => c.slice()), labels: labels.slice(), wcss: withinClusterSumOfSquares(rows, labels, centers).total, maxShift, changed });
    }
    if (changed === 0) {
      converged = true;
      break;
    }
  }
  // Środki końcowe = średnie końcowego przypisania (po zbieżności to te same środki).
  if (!converged) centers = computeCenters(rows, labels, k, centers);
  const sizes = new Int32Array(k);
  for (let i = 0; i < labels.length; i++) sizes[labels[i]]++;
  return { labels, centers, wcss: withinClusterSumOfSquares(rows, labels, centers).total, iterations, converged, sizes, trace };
}

/** Kilka niezależnych startów k-średnich; zostaje podział o najmniejszej sumie kwadratów wewnątrz skupisk (bez śladu). */
export function kMeansBest(rows: Rows, k: number, rng: Rng, restarts = 5, init: 'random' | 'plusplus' = 'plusplus'): KMeansResult {
  let best: KMeansResult | undefined;
  for (let r = 0; r < Math.max(1, restarts); r++) {
    const result = kMeans(rows, k, { init, rng, trace: false });
    if (!best || result.wcss < best.wcss) best = result;
  }
  return best as KMeansResult;
}

// ═════════════════════════════ sylwetka ═════════════════════════════

export interface SilhouettePoint {
  /** Średnia odległość do pozostałych punktów własnego skupiska. */
  a: number;
  /** Średnia odległość do punktów najbliższego INNEGO skupiska. */
  b: number;
  /** Sylwetka: (b − a) / większe z (a, b); od −1 (źle przypisany) do 1 (wyraźnie u siebie). */
  s: number;
  ownCluster: number;
  /** Numer skupiska, które dało b (−1, gdy innych skupisk brak). */
  nearestCluster: number;
  /** Średnia odległość od punktu do każdego skupiska (dla własnego — bez samego punktu). */
  meanDistanceTo: Map<number, number>;
}

/**
 * Sylwetka jednego punktu:
 *   a = średnia odległość do pozostałych punktów jego skupiska,
 *   b = najmniejsza spośród średnich odległości do punktów każdego innego skupiska,
 *   sylwetka = (b − a) / większe z (a, b).
 * Punkt sam w skupisku → sylwetka 0 (konwencja sklearn).
 */
export function silhouettePoint(rows: Rows, labels: ArrayLike<Category>, i: number): SilhouettePoint {
  const sums = new Map<Category, number>();
  const counts = new Map<Category, number>();
  for (let other = 0; other < rows.length; other++) {
    if (other === i) continue;
    const label = labels[other];
    sums.set(label, (sums.get(label) ?? 0) + euclideanDistance(rows[i], rows[other]));
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const own = labels[i];
  const meanDistanceTo = new Map<number, number>();
  let b = Infinity;
  let nearestCluster: Category = -1;
  for (const [label, total] of sums) {
    const meanDistance = total / (counts.get(label) as number);
    meanDistanceTo.set(label as number, meanDistance);
    if (label !== own && meanDistance < b) {
      b = meanDistance;
      nearestCluster = label;
    }
  }
  const ownCount = counts.get(own) ?? 0;
  const a = ownCount > 0 ? (sums.get(own) as number) / ownCount : 0;
  let s: number;
  if (ownCount === 0 || !Number.isFinite(b)) s = 0;
  else s = Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0;
  return { a, b, s, ownCluster: own as number, nearestCluster: nearestCluster as number, meanDistanceTo };
}

/**
 * Sylwetka każdego punktu (ten sam wzór co silhouettePoint), liczona jednym przebiegiem po parach:
 * dla każdego punktu sumujemy odległości do punktów każdego skupiska.
 */
export function silhouetteSamples(rows: Rows, labels: ArrayLike<Category>): Float64Array {
  const n = rows.length;
  // Numerujemy etykiety 0, 1, 2, …, żeby sumy trzymać w tablicy.
  const index = new Map<Category, number>();
  const code = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!index.has(labels[i])) index.set(labels[i], index.size);
    code[i] = index.get(labels[i]) as number;
  }
  const k = index.size;
  const sizes = new Int32Array(k);
  for (let i = 0; i < n; i++) sizes[code[i]]++;
  const distanceSums = new Float64Array(n * k); // distanceSums[i·k + c] = suma odległości punktu i do skupiska c
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = euclideanDistance(rows[i], rows[j]);
      distanceSums[i * k + code[j]] += d;
      distanceSums[j * k + code[i]] += d;
    }
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const own = code[i];
    if (sizes[own] <= 1) {
      out[i] = 0;
      continue;
    }
    const a = distanceSums[i * k + own] / (sizes[own] - 1);
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== own) b = Math.min(b, distanceSums[i * k + c] / sizes[c]);
    out[i] = Number.isFinite(b) && Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0;
  }
  return out;
}

/** Średnia sylwetka = suma sylwetek punktów / liczba punktów. NaN przy jednym skupisku lub braku danych. */
export function silhouetteScore(rows: Rows, labels: ArrayLike<Category>): number {
  if (rows.length === 0) return NaN;
  const distinct = new Set<Category>();
  for (let i = 0; i < labels.length; i++) distinct.add(labels[i]);
  if (distinct.size < 2) return NaN;
  const samples = silhouetteSamples(rows, labels);
  let total = 0;
  for (let i = 0; i < samples.length; i++) total += samples[i];
  return total / samples.length;
}

export interface ElbowRow {
  k: number;
  /** Najmniejsza znaleziona suma kwadratów wewnątrz skupisk. */
  wcss: number;
  /** Średnia sylwetka tego podziału (NaN dla k = 1). */
  silhouette: number;
}

/** Dla każdego k z listy: k-średnich z kilkoma startami → suma kwadratów wewnątrz skupisk i średnia sylwetka. */
export function elbowCurve(rows: Rows, ks: readonly number[], rng: Rng, restarts = 5): ElbowRow[] {
  return ks.map((k) => {
    const fit = kMeansBest(rows, k, rng, restarts);
    return { k, wcss: fit.wcss, silhouette: k > 1 ? silhouetteScore(rows, fit.labels) : NaN };
  });
}

/**
 * „Łokieć" krzywej (heurystyka, nie test): obie osie skalujemy do 0…1, prowadzimy prostą od pierwszego
 * do ostatniego punktu krzywej i wybieramy k, którego punkt leży najdalej od tej prostej.
 */
export function elbowPoint(curve: readonly { k: number; wcss: number }[]): number {
  if (curve.length === 0) return NaN;
  if (curve.length <= 2) return curve[0].k;
  const k0 = curve[0].k;
  const k1 = curve[curve.length - 1].k;
  let wMin = Infinity;
  let wMax = -Infinity;
  for (const row of curve) {
    wMin = Math.min(wMin, row.wcss);
    wMax = Math.max(wMax, row.wcss);
  }
  const wSpan = wMax - wMin || 1;
  const kSpan = k1 - k0 || 1;
  const x0 = 0;
  const y0 = (curve[0].wcss - wMin) / wSpan;
  const x1 = 1;
  const y1 = (curve[curve.length - 1].wcss - wMin) / wSpan;
  const lineLength = Math.hypot(x1 - x0, y1 - y0);
  let bestK = curve[0].k;
  let bestDistance = -1;
  for (const row of curve) {
    const x = (row.k - k0) / kSpan;
    const y = (row.wcss - wMin) / wSpan;
    // odległość punktu od prostej = |iloczyn wektorowy| / długość odcinka
    const distance = Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / lineLength;
    if (distance > bestDistance + 1e-12) {
      bestDistance = distance;
      bestK = row.k;
    }
  }
  return bestK;
}

// ═════════════════════════════ składowe główne ═════════════════════════════

/**
 * Macierz kowariancji cech:
 *   kowariancja(j, l) = suma po punktach (cecha j − średnia j) × (cecha l − średnia l) / (n − ddof).
 * Na przekątnej leżą wariancje cech.
 */
export function covarianceMatrix(rows: Rows, ddof = 1): Float64Array[] {
  const p = featureCount(rows, 'covarianceMatrix');
  const n = rows.length;
  const means = new Float64Array(p);
  for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) means[j] += rows[i][j] / n;
  const out: Float64Array[] = Array.from({ length: p }, () => new Float64Array(p));
  for (let j = 0; j < p; j++) {
    for (let l = j; l < p; l++) {
      let total = 0;
      for (let i = 0; i < n; i++) total += (rows[i][j] - means[j]) * (rows[i][l] - means[l]);
      const value = n - ddof > 0 ? total / (n - ddof) : NaN;
      out[j][l] = value;
      out[l][j] = value;
    }
  }
  return out;
}

/** Macierz korelacji: korelacja(j, l) = kowariancja(j, l) / (odchylenie j × odchylenie l). Cecha stała → NaN w jej wierszu. */
export function correlationMatrix(rows: Rows): Float64Array[] {
  const cov = covarianceMatrix(rows, 1);
  return cov.map((row, j) => row.map((value, l) => (j === l && cov[j][j] > 0 ? 1 : value / Math.sqrt(cov[j][j] * cov[l][l]))));
}

export interface JacobiSweep {
  /** Numer przebiegu (1, 2, …). */
  sweep: number;
  /** Ile obrotów wykonano w tym przebiegu. */
  rotations: number;
  /** Pierwiastek z sumy kwadratów elementów poza przekątną PO przebiegu (dąży do 0). */
  offDiagonal: number;
}

export interface EigenResult {
  /** Wartości własne malejąco. */
  values: Float64Array;
  /** vectors[k] = wektor własny dla values[k] (długość 1, znak: największa |współrzędna| dodatnia). */
  vectors: Float64Array[];
  /** Liczba przebiegów (sweeps). */
  sweeps: number;
  /** Ślad: jak szybko znikają elementy poza przekątną. */
  trace: JacobiSweep[];
}

function offDiagonalNorm(a: Float64Array[]): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length; j++) if (i !== j) total += a[i][j] * a[i][j];
  return Math.sqrt(total);
}

/**
 * Wartości i wektory własne macierzy symetrycznej metodą Jacobiego.
 * Pomysł: obracamy układ współrzędnych w płaszczyźnie dwóch osi (p, q) o taki kąt, żeby element a[p][q]
 * stał się zerem. Kolejne obroty psują trochę wcześniejsze zera, ale suma kwadratów elementów poza
 * przekątną i tak maleje — po kilku przebiegach macierz jest prawie przekątna:
 *   na przekątnej zostają wartości własne, a iloczyn wszystkich obrotów daje wektory własne (kolumny).
 * Kąt obrotu dla pary (p, q):
 *   theta = (a[q][q] − a[p][p]) / (2 × a[p][q]),
 *   t = znak(theta) / (|theta| + pierwiastek(theta² + 1))   (tangens mniejszego z dwóch możliwych kątów),
 *   cos = 1 / pierwiastek(t² + 1), sin = t × cos.
 */
export function jacobiEigen(matrix: readonly Numbers[], options: { tolerance?: number; maxSweeps?: number } = {}): EigenResult {
  const p = matrix.length;
  if (p === 0) return { values: new Float64Array(0), vectors: [], sweeps: 0, trace: [] };
  for (let i = 0; i < p; i++) {
    if (matrix[i].length !== p) throw new Error('jacobiEigen: macierz musi być kwadratowa');
    for (let j = 0; j < i; j++) {
      const scale = Math.max(1, Math.abs(matrix[i][j]), Math.abs(matrix[j][i]));
      if (Math.abs(matrix[i][j] - matrix[j][i]) > 1e-9 * scale) throw new Error('jacobiEigen: macierz musi być symetryczna');
    }
  }
  const tolerance = options.tolerance ?? 1e-14;
  const maxSweeps = options.maxSweeps ?? 100;
  const a = Array.from({ length: p }, (_, i) => Float64Array.from(matrix[i]));
  const v = Array.from({ length: p }, (_, i) => {
    const row = new Float64Array(p);
    row[i] = 1;
    return row;
  });
  let scale = 0;
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) scale += a[i][j] * a[i][j];
  scale = Math.sqrt(scale) || 1;
  const trace: JacobiSweep[] = [];
  let sweeps = 0;
  while (sweeps < maxSweeps && offDiagonalNorm(a) > tolerance * scale) {
    sweeps++;
    let rotations = 0;
    for (let pp = 0; pp < p - 1; pp++) {
      for (let q = pp + 1; q < p; q++) {
        const apq = a[pp][q];
        if (Math.abs(apq) <= 1e-300) continue;
        const theta = (a[q][q] - a[pp][pp]) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const cos = 1 / Math.sqrt(t * t + 1);
        const sin = t * cos;
        // przekątna
        a[pp][pp] -= t * apq;
        a[q][q] += t * apq;
        a[pp][q] = 0;
        a[q][pp] = 0;
        // pozostałe wiersze i kolumny p, q
        for (let r = 0; r < p; r++) {
          if (r === pp || r === q) continue;
          const arp = a[r][pp];
          const arq = a[r][q];
          a[r][pp] = cos * arp - sin * arq;
          a[pp][r] = a[r][pp];
          a[r][q] = sin * arp + cos * arq;
          a[q][r] = a[r][q];
        }
        // nagromadzony obrót = wektory własne w kolumnach v
        for (let r = 0; r < p; r++) {
          const vrp = v[r][pp];
          const vrq = v[r][q];
          v[r][pp] = cos * vrp - sin * vrq;
          v[r][q] = sin * vrp + cos * vrq;
        }
        rotations++;
      }
    }
    trace.push({ sweep: sweeps, rotations, offDiagonal: offDiagonalNorm(a) });
  }
  const order = Array.from({ length: p }, (_, i) => i).sort((x, y) => a[y][y] - a[x][x] || x - y);
  const values = Float64Array.from(order, (i) => a[i][i]);
  const vectors = order.map((col) => {
    const vector = Float64Array.from(v, (row) => row[col]);
    let largest = 0;
    for (let r = 1; r < p; r++) if (Math.abs(vector[r]) > Math.abs(vector[largest]) + 1e-12) largest = r;
    if (vector[largest] < 0) for (let r = 0; r < p; r++) vector[r] = -vector[r];
    return vector;
  });
  return { values, vectors, sweeps, trace };
}

export interface PcaFit {
  /** Średnie cech (odejmowane przed rzutowaniem). */
  means: Float64Array;
  /** Dzielniki cech: odchylenia (gdy standardize) albo jedynki. */
  scales: Float64Array;
  standardized: boolean;
  /** Macierz, którą rozkładamy: kowariancji albo korelacji. */
  matrix: Float64Array[];
  /** Rozrzut wzdłuż każdej składowej (wartości własne, malejąco). */
  eigenvalues: Float64Array;
  /** components[k] = kierunek k-tej składowej w przestrzeni cech (długość 1). */
  components: Float64Array[];
  /** Udział składowej = jej rozrzut / rozrzut całości. */
  explainedRatio: Float64Array;
  /** Udział narastająco (pierwsze 1, 2, … składowe razem). */
  cumulativeRatio: Float64Array;
  /** loadings[k][j] = kierunek[k][j] × pierwiastek(rozrzut k) — przy standaryzacji to korelacja cechy j ze składową k. */
  loadings: Float64Array[];
  /** scores[i][k] = współrzędna punktu i na składowej k. */
  scores: Float64Array[];
  /** Ślad metody Jacobiego. */
  jacobi: JacobiSweep[];
}

/**
 * Składowe główne:
 *   1. wyśrodkuj cechy (odejmij średnie); przy standardize podziel też przez odchylenia,
 *   2. policz macierz kowariancji (= macierz korelacji, gdy cechy standaryzowane),
 *   3. jej wektory własne to kierunki składowych, a wartości własne — rozrzut wzdłuż nich,
 *   4. udział składowej = jej wartość własna / suma wszystkich wartości własnych,
 *   5. współrzędna punktu na składowej = suma po cechach (cecha po przekształceniu × współrzędna kierunku).
 */
export function pca(rows: Rows, options: { standardize?: boolean } = {}): PcaFit {
  const p = featureCount(rows, 'pca');
  if (rows.length < 2) throw new Error('pca: potrzeba co najmniej dwóch punktów');
  const standardized = options.standardize ?? false;
  const prepared = standardizeFeatures(rows, 1);
  const scales = standardized ? Float64Array.from(prepared.sds, (s) => (s > 0 ? s : 1)) : new Float64Array(p).fill(1);
  const transformed = rows.map((row) => Float64Array.from(row, (value, j) => (value - prepared.means[j]) / scales[j]));
  const matrix = covarianceMatrix(transformed, 1);
  const eigen = jacobiEigen(matrix);
  // drobne ujemne wartości własne z błędów zaokrągleń traktujemy jako zero
  const eigenvalues = eigen.values.map((value) => (value < 0 && value > -1e-12 * Math.max(1, eigen.values[0]) ? 0 : value));
  let total = 0;
  for (const value of eigenvalues) total += value;
  const explainedRatio = eigenvalues.map((value) => (total > 0 ? value / total : NaN));
  const cumulativeRatio = new Float64Array(p);
  let running = 0;
  for (let k = 0; k < p; k++) {
    running += explainedRatio[k];
    cumulativeRatio[k] = running;
  }
  const loadings = eigen.vectors.map((vector, k) => vector.map((value) => value * Math.sqrt(Math.max(0, eigenvalues[k]))));
  const scores = transformed.map((row) => Float64Array.from(eigen.vectors, (vector) => {
    let total2 = 0;
    for (let j = 0; j < p; j++) total2 += row[j] * vector[j];
    return total2;
  }));
  return { means: prepared.means, scales, standardized, matrix, eigenvalues, components: eigen.vectors, explainedRatio, cumulativeRatio, loadings, scores, jacobi: eigen.trace };
}

/** Współrzędne (nowych) punktów na pierwszych `components` składowych: (cecha − średnia) / skala, rzutowane na kierunki. */
export function projectPoints(rows: Rows, fit: PcaFit, components = fit.components.length): Float64Array[] {
  const p = fit.means.length;
  return rows.map((row) => {
    const out = new Float64Array(components);
    for (let k = 0; k < components; k++) {
      let total = 0;
      for (let j = 0; j < p; j++) total += ((row[j] - fit.means[j]) / fit.scales[j]) * fit.components[k][j];
      out[k] = total;
    }
    return out;
  });
}

/**
 * Powrót do przestrzeni cech z kilku pierwszych współrzędnych („cień" punktu na płaszczyźnie składowych):
 *   cecha j = średnia j + skala j × suma po składowych (współrzędna k × kierunek[k][j]).
 * Liczbę składowych wyznacza długość wierszy `scores`.
 */
export function reconstructPoints(scores: readonly Numbers[], fit: PcaFit): Float64Array[] {
  const p = fit.means.length;
  return scores.map((score) => {
    const out = new Float64Array(p);
    for (let j = 0; j < p; j++) {
      let total = 0;
      for (let k = 0; k < score.length; k++) total += score[k] * fit.components[k][j];
      out[j] = fit.means[j] + fit.scales[j] * total;
    }
    return out;
  });
}

// ═════════════════════════════ porównanie podziałów i stabilność ═════════════════════════════

export interface Contingency {
  /** Etykiety podziału A (wiersze) i B (kolumny) w kolejności pierwszego wystąpienia. */
  rowsLabels: Category[];
  columnLabels: Category[];
  /** counts[r][c] = liczba punktów z etykietą rowsLabels[r] w A i columnLabels[c] w B. */
  counts: number[][];
}

/** Tabela krzyżowa dwóch podziałów tych samych punktów. */
export function contingencyTable(labelsA: ArrayLike<Category>, labelsB: ArrayLike<Category>): Contingency {
  if (labelsA.length !== labelsB.length) throw new Error('contingencyTable: podziały mają różną liczbę punktów');
  const rowIndex = new Map<Category, number>();
  const columnIndex = new Map<Category, number>();
  for (let i = 0; i < labelsA.length; i++) {
    if (!rowIndex.has(labelsA[i])) rowIndex.set(labelsA[i], rowIndex.size);
    if (!columnIndex.has(labelsB[i])) columnIndex.set(labelsB[i], columnIndex.size);
  }
  const counts = Array.from({ length: rowIndex.size }, () => new Array<number>(columnIndex.size).fill(0));
  for (let i = 0; i < labelsA.length; i++) counts[rowIndex.get(labelsA[i]) as number][columnIndex.get(labelsB[i]) as number]++;
  return { rowsLabels: [...rowIndex.keys()], columnLabels: [...columnIndex.keys()], counts };
}

/** Liczba par z m elementów = m × (m − 1) / 2. */
function pairs(m: number): number {
  return (m * (m - 1)) / 2;
}

/**
 * Indeks Randa: weź wszystkie pary punktów; para „zgadza się", gdy oba podziały wkładają ją razem
 * albo oba rozdzielają. indeks = zgodne pary / wszystkie pary. Dla n < 2 → 1.
 */
export function randIndex(labelsA: ArrayLike<Category>, labelsB: ArrayLike<Category>): number {
  const n = labelsA.length;
  if (n < 2) return 1;
  const { counts } = contingencyTable(labelsA, labelsB);
  let together = 0; // pary razem w obu podziałach
  const rowTotals = counts.map((row) => row.reduce((s, x) => s + x, 0));
  const columnTotals = counts[0].map((_, c) => counts.reduce((s, row) => s + row[c], 0));
  for (const row of counts) for (const x of row) together += pairs(x);
  const togetherA = rowTotals.reduce((s, x) => s + pairs(x), 0);
  const togetherB = columnTotals.reduce((s, x) => s + pairs(x), 0);
  const all = pairs(n);
  const apartInBoth = all - togetherA - togetherB + together;
  return (together + apartInBoth) / all;
}

/**
 * Skorygowany indeks Randa (ARI): ile zgodności ponad to, co dałby przypadek.
 *   razem = suma po komórkach tabeli krzyżowej (pary w komórce),
 *   oczekiwane = (suma par w wierszach) × (suma par w kolumnach) / (pary wszystkich punktów),
 *   najwięcej = ((suma par w wierszach) + (suma par w kolumnach)) / 2,
 *   ARI = (razem − oczekiwane) / (najwięcej − oczekiwane).
 * 1 = identyczne podziały (z dokładnością do nazw), około 0 = zgodność przypadkowa, może być ujemny.
 */
export function adjustedRandIndex(labelsA: ArrayLike<Category>, labelsB: ArrayLike<Category>): number {
  const n = labelsA.length;
  const { counts } = contingencyTable(labelsA, labelsB);
  if (n < 2) return 1;
  let together = 0;
  for (const row of counts) for (const x of row) together += pairs(x);
  const sumRows = counts.reduce((s, row) => s + pairs(row.reduce((t, x) => t + x, 0)), 0);
  const sumColumns = counts[0].reduce((s, _, c) => s + pairs(counts.reduce((t, row) => t + row[c], 0)), 0);
  const expected = (sumRows * sumColumns) / pairs(n);
  const maximum = (sumRows + sumColumns) / 2;
  if (maximum === expected) return 1;
  return (together - expected) / (maximum - expected);
}

export interface ClusterStability {
  /** Podział na pełnych danych (odniesienie). */
  reference: KMeansResult;
  /** ARI między podziałem pełnym a podziałem z każdej próby bootstrapowej. */
  ari: Float64Array;
  meanAri: number;
  /** Dla każdego skupiska odniesienia: średnie (po próbach) najlepsze dopasowanie Jaccarda. */
  jaccardPerCluster: Float64Array;
}

/**
 * Stabilność skupisk przy bootstrapie:
 *   1. podziel pełne dane (odniesienie),
 *   2. powtarzaj: wylosuj n punktów ze zwracaniem, podziel tę próbę k-średnimi, przypisz WSZYSTKIE
 *      pierwotne punkty do najbliższych środków z próby, porównaj z odniesieniem:
 *        ARI całego podziału,
 *        Jaccard skupiska = |wspólne punkty| / |punkty w którymkolwiek z dwóch| dla najlepiej pasującego skupiska próby.
 * Skupisko prawdziwe wraca prawie takie samo (Jaccard ≳ 0,75); skupisko wycięte z szumu — za każdym razem inne.
 * (Uproszczenie metody Henniga „clusterboot": porównujemy na wszystkich punktach, nie tylko tych z próby.)
 */
export function bootstrapClusterStability(rows: Rows, k: number, rng: Rng, options: { resamples?: number; restarts?: number } = {}): ClusterStability {
  featureCount(rows, 'bootstrapClusterStability');
  const n = rows.length;
  const resamples = options.resamples ?? 50;
  const restarts = options.restarts ?? 3;
  const reference = kMeansBest(rows, k, rng, restarts);
  const ari = new Float64Array(resamples);
  const jaccardSums = new Float64Array(k);
  const sample: Numbers[] = new Array(n);
  for (let b = 0; b < resamples; b++) {
    for (let i = 0; i < n; i++) sample[i] = rows[rng.int(0, n - 1)];
    // próba może mieć mniej różnych punktów niż k — wtedy zmniejszamy k próby
    const distinct = new Set(sample).size;
    const fit = kMeansBest(sample, Math.min(k, distinct), rng, restarts);
    const labels = assignToNearest(rows, fit.centers);
    ari[b] = adjustedRandIndex(reference.labels, labels);
    for (let c = 0; c < k; c++) {
      let best = 0;
      for (let d = 0; d < fit.centers.length; d++) {
        let both = 0;
        let either = 0;
        for (let i = 0; i < n; i++) {
          const inA = reference.labels[i] === c;
          const inB = labels[i] === d;
          if (inA && inB) both++;
          if (inA || inB) either++;
        }
        if (either > 0) best = Math.max(best, both / either);
      }
      jaccardSums[c] += best;
    }
  }
  let total = 0;
  for (const value of ari) total += value;
  return { reference, ari, meanAri: resamples ? total / resamples : NaN, jaccardPerCluster: jaccardSums.map((s) => s / resamples) };
}
