/**
 * Ciągi o niskiej rozbieżności i układy punktów — lekcje 4.18 („Ciągi o niskiej rozbieżności i szum niebieski"),
 * 5.17 („Próbkowanie w przestrzeni 3D") i 5.24 („Monte Carlo").
 *
 * Wszystkie punkty leżą w kostce jednostkowej [0, 1)^wymiar (do innej skali — scalePoints).
 * Punkt to tablica współrzędnych [x, y] albo [x, y, z]. Losowość tylko przez przekazane źródło { next(): number }
 * (Rng z ./rng.ts albo dowolny generator z ./generators.ts).
 *
 * ═══════════════════════════════ SPIS FUNKCJI ═══════════════════════════════
 *   FIRST_PRIMES                       — pierwsze liczby pierwsze (bazy ciągu Haltona)
 *   radicalInverse(i, base)            — „odbicie cyfr" numeru i w systemie o podstawie base za przecinek
 *   radicalInverseDigits(i, base)      — to samo rozpisane: cyfry, ich wagi i składniki sumy (do kroków lekcji)
 *   haltonPoint(index, bases)          — punkt numer index ciągu Haltona (jak scipy.stats.qmc.Halton bez tasowania)
 *   haltonSequence(count, bases, start)— count kolejnych punktów Haltona
 *   SOBOL_TABLE                        — liczby kierunkowe Sobola (Joe–Kuo, new-joe-kuo-6.21201) dla wymiarów 1–10
 *   sobolDirectionNumbers(dimension)   — 32 liczby kierunkowe jednego wymiaru (jako liczby 32-bitowe)
 *   sobolPoint(index, dims)            — punkt numer index ciągu Sobola (kolejność Graya, jak scipy.stats.qmc.Sobol)
 *   sobolSequence(count, dims)         — count kolejnych punktów Sobola (szybciej: jeden XOR na współrzędną)
 *   randomPoints(count, dims, src)     — punkty zwyczajnie losowe (do porównań)
 *   regularGrid(cellsPerAxis)          — środki kratek regularnej siatki
 *   jitteredGrid(cellsPerAxis, src)    — losowanie warstwowe z drganiem: jeden losowy punkt w każdej kratce
 *   poissonDisk(options, src)          — dysk Poissona (Bridson) w 2D albo 3D: żadne dwa punkty bliżej niż promień
 *   scalePoints(points, min, max)      — przeniesienie punktów z kostki [0, 1) do prostopadłościanu
 *   localDiscrepancy(points, corner)   — odsetek punktów w pudełku [0, róg) minus objętość pudełka
 *   starDiscrepancyGrid(points, steps) — największa |lokalna rozbieżność| po rogach na siatce (przybliżenie od dołu)
 *   l2StarDiscrepancy(points)          — rozbieżność L2-gwiazdkowa (Warnock) — jak scipy qmc.discrepancy(method='L2-star')
 *   centeredL2Discrepancy(points)      — rozbieżność centrowana (Hickernell) — jak scipy qmc.discrepancy(method='CD')
 *   nearestNeighborDistances(points)   — odległość każdego punktu do najbliższego sąsiada
 *   minPairDistance(points)            — najmniejsza odległość między dwoma punktami
 *   cellCounts(points, cellsPerAxis)   — ile punktów w każdej kratce + rozrzut liczebności (równość pokrycia)
 *   runningEstimate(points, f)         — średnia f(punkt) narastająco — tempo zbiegania szacunku Monte Carlo
 * ════════════════════════════════════════════════════════════════════════════
 */
import type { Uint32Source } from './generators';

export type Point = number[];

const TWO32 = 4294967296;

/** Losowa liczba z [0, 1) ze źródła 32-bitowego (dla Rng to dokładnie rng.float()). */
function uniform(src: Uint32Source): number {
  return src.next() / TWO32;
}

/** Liczba bez obciążenia z 0 … n − 1 — ta sama metoda co Rng.int (próg odrzucenia = 2^32 modulo n). */
function below(src: Uint32Source, n: number): number {
  if (n <= 1) return 0;
  const threshold = (TWO32 - n) % n;
  for (;;) {
    const r = src.next();
    if (r >= threshold) return r % n;
  }
}

// ═════════════════════════════ ciąg Haltona ═════════════════════════════

/** Pierwsze liczby pierwsze — kolejne bazy ciągu Haltona (wymiar 1 → 2, wymiar 2 → 3, …). */
export const FIRST_PRIMES: readonly number[] = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71];

/**
 * Odwrotność rodnikowa (radical inverse): zapisz i w systemie o podstawie `base` i odbij cyfry lustrzanie za przecinek.
 * Przykład: i = 6, podstawa 2: 6 = 110 dwójkowo → 0,011 dwójkowo = 0/2 + 1/4 + 1/8 = 0,375.
 * Wzór słowny: wynik = suma (cyfra numer k od końca) × (1 / podstawa)^(k + 1).
 * Kolejne liczby całkowite dają punkty, które zawsze wypełniają NAJWIĘKSZĄ dziurę w odcinku [0, 1).
 */
export function radicalInverse(index: number, base: number): number {
  if (!Number.isInteger(index) || index < 0) throw new Error(`radicalInverse: numer musi być nieujemną liczbą całkowitą, dostałem ${index}`);
  if (!Number.isInteger(base) || base < 2) throw new Error(`radicalInverse: podstawa musi być liczbą całkowitą ≥ 2`);
  let result = 0;
  let weight = 1 / base;
  let rest = index;
  while (rest > 0) {
    const digit = rest % base;
    result += digit * weight;
    rest = Math.floor(rest / base);
    weight /= base;
  }
  return result;
}

/** Odwrotność rodnikowa rozpisana: cyfry od najmłodszej, waga każdej (1/podstawa, 1/podstawa², …) i składniki sumy. */
export function radicalInverseDigits(index: number, base: number): { digits: number[]; weights: number[]; terms: number[]; value: number } {
  const digits: number[] = [];
  const weights: number[] = [];
  const terms: number[] = [];
  let rest = index;
  let weight = 1 / base;
  while (rest > 0) {
    const digit = rest % base;
    digits.push(digit);
    weights.push(weight);
    terms.push(digit * weight);
    rest = Math.floor(rest / base);
    weight /= base;
  }
  return { digits, weights, terms, value: radicalInverse(index, base) };
}

/** Punkt numer `index` ciągu Haltona: współrzędna k = odwrotność rodnikowa numeru w bazie bases[k]. */
export function haltonPoint(index: number, bases: readonly number[] = [2, 3]): Point {
  return bases.map((b) => radicalInverse(index, b));
}

/**
 * `count` kolejnych punktów Haltona, od numeru `start`.
 * Konwencja: jak scipy.stats.qmc.Halton(scramble=False) zaczynamy od numeru 0 — pierwszy punkt to (0, 0, …).
 * Wiele podręczników pomija punkt 0 (start = 1). Bazy muszą być względnie pierwsze (zwykle kolejne liczby pierwsze);
 * przy dużych bazach (wysokie wymiary) pierwsze punkty układają się w ukośne pasy — to znana wada ciągu Haltona.
 */
export function haltonSequence(count: number, bases: readonly number[] = [2, 3], start = 0): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < count; i++) out.push(haltonPoint(start + i, bases));
  return out;
}

// ═════════════════════════════ ciąg Sobola ═════════════════════════════

/**
 * Liczby kierunkowe Sobola (direction numbers) dla wymiarów 1–10 — z tabeli Joe i Kuo (2008), plik new-joe-kuo-6.21201,
 * tej samej, której używa scipy.stats.qmc.Sobol.
 * Każdy wymiar ma:
 *   degree      — stopień s wielomianu pierwotnego nad ciałem {0, 1} (wymiar 1 — szczególny: ciąg van der Corputa),
 *   polynomial  — liczba a: środkowe współczynniki wielomianu zapisane jako bity (bez skrajnych jedynek),
 *   initial     — startowe liczby m_1 … m_s (nieparzyste, m_k < 2^k).
 * Z nich powstają liczby kierunkowe v_k („ułamki dwójkowe"): v_k = m_k / 2^k dla k ≤ s, a dalej rekurencją
 * v_k = v_{k−s} XOR (v_{k−s} przesunięte o s) XOR (te v_{k−i}, przy których bit i wielomianu jest zapalony).
 */
export const SOBOL_TABLE: ReadonlyArray<{ dimension: number; degree: number; polynomial: number; initial: readonly number[] }> = [
  { dimension: 1, degree: 0, polynomial: 0, initial: [] },
  { dimension: 2, degree: 1, polynomial: 0, initial: [1] },
  { dimension: 3, degree: 2, polynomial: 1, initial: [1, 3] },
  { dimension: 4, degree: 3, polynomial: 1, initial: [1, 3, 1] },
  { dimension: 5, degree: 3, polynomial: 2, initial: [1, 1, 1] },
  { dimension: 6, degree: 4, polynomial: 1, initial: [1, 1, 3, 3] },
  { dimension: 7, degree: 4, polynomial: 4, initial: [1, 3, 5, 13] },
  { dimension: 8, degree: 5, polynomial: 2, initial: [1, 1, 5, 5, 17] },
  { dimension: 9, degree: 5, polynomial: 4, initial: [1, 1, 5, 5, 5] },
  { dimension: 10, degree: 5, polynomial: 7, initial: [1, 1, 7, 11, 19] },
];

/** Liczba bitów liczb kierunkowych: punkty mają 32 bity dokładności, ciąg wystarcza na 2^32 punktów. */
const SOBOL_BITS = 32;

const directionCache = new Map<number, Uint32Array>();

/**
 * 32 liczby kierunkowe wymiaru `dimension` (1 … 10), zapisane jako liczby 32-bitowe: v[k − 1] = v_k × 2^32.
 * Wymiar 1: v_k = 1/2^k (czyli zwykła odwrotność rodnikowa w bazie 2).
 */
export function sobolDirectionNumbers(dimension: number): Uint32Array {
  const cached = directionCache.get(dimension);
  if (cached) return cached;
  const row = SOBOL_TABLE[dimension - 1];
  if (!row) throw new Error(`Sobol: obsługiwane wymiary 1–${SOBOL_TABLE.length}, dostałem ${dimension}`);
  const v = new Uint32Array(SOBOL_BITS);
  if (dimension === 1) {
    for (let k = 1; k <= SOBOL_BITS; k++) v[k - 1] = 2 ** (SOBOL_BITS - k);
  } else {
    const s = row.degree;
    for (let k = 1; k <= s; k++) v[k - 1] = row.initial[k - 1] * 2 ** (SOBOL_BITS - k);
    for (let k = s + 1; k <= SOBOL_BITS; k++) {
      let value = v[k - s - 1] ^ (v[k - s - 1] >>> s);
      for (let i = 1; i < s; i++) {
        if ((row.polynomial >>> (s - 1 - i)) & 1) value ^= v[k - i - 1];
      }
      v[k - 1] = value >>> 0;
    }
  }
  directionCache.set(dimension, v);
  return v;
}

/**
 * Punkt numer `index` ciągu Sobola: zapisz numer kodem Graya (g = numer XOR (numer >> 1)) i dla każdego zapalonego
 * bitu k kodu Graya dołóż XOR-em liczbę kierunkową v_(k+1). Współrzędna = wynik / 2^32.
 * Kod Graya sprawia, że kolejne punkty różnią się jednym XOR-em — to kolejność scipy.stats.qmc.Sobol(scramble=False).
 * Najlepsze własności mają pierwsze 2^k punktów (np. 64, 128, 256) — scipy ostrzega przy innych liczbach.
 */
export function sobolPoint(index: number, dims = 2): Point {
  if (!Number.isInteger(index) || index < 0 || index >= TWO32) throw new Error('sobolPoint: numer od 0 do 2^32 − 1');
  const gray = (index ^ Math.floor(index / 2)) >>> 0;
  const point: Point = [];
  for (let d = 1; d <= dims; d++) {
    const v = sobolDirectionNumbers(d);
    let x = 0;
    for (let k = 0; k < SOBOL_BITS; k++) if ((gray >>> k) & 1) x ^= v[k];
    point.push((x >>> 0) / TWO32);
  }
  return point;
}

/**
 * `count` kolejnych punktów Sobola od numeru 0 (metoda Antonova–Saleeva): punkt n + 1 = punkt n XOR v_c,
 * gdzie c = pozycja najmłodszego ZERA w zapisie dwójkowym n (licząc od 1). Wynik identyczny z sobolPoint.
 */
export function sobolSequence(count: number, dims = 2): Point[] {
  const directions = Array.from({ length: dims }, (_, d) => sobolDirectionNumbers(d + 1));
  const x = new Uint32Array(dims);
  const out: Point[] = [];
  for (let n = 0; n < count; n++) {
    out.push(Array.from(x, (value) => value / TWO32));
    let c = 0;
    let rest = n;
    while (rest & 1) {
      rest >>>= 1;
      c++;
    }
    for (let d = 0; d < dims; d++) x[d] ^= directions[d][c];
  }
  return out;
}

// ═════════════════════════════ losowe, siatka, drganie, dysk Poissona ═════════════════════════════

/** `count` punktów zwyczajnie losowych w kostce [0, 1)^dims (każda współrzędna niezależnie). */
export function randomPoints(count: number, dims: number, src: Uint32Source): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < count; i++) {
    const p: Point = [];
    for (let d = 0; d < dims; d++) p.push(uniform(src));
    out.push(p);
  }
  return out;
}

/** Numery kratek w kolejności: pierwsza oś zmienia się najszybciej (x, potem y, potem z). */
function forEachCell(cellsPerAxis: readonly number[], visit: (cell: number[]) => void): void {
  const dims = cellsPerAxis.length;
  for (const n of cellsPerAxis) if (!Number.isInteger(n) || n < 1) throw new Error('liczba kratek na osi musi być dodatnią liczbą całkowitą');
  const cell = new Array<number>(dims).fill(0);
  const total = cellsPerAxis.reduce((p, n) => p * n, 1);
  for (let t = 0; t < total; t++) {
    visit(cell.slice());
    for (let d = 0; d < dims; d++) {
      cell[d]++;
      if (cell[d] < cellsPerAxis[d]) break;
      cell[d] = 0;
    }
  }
}

/** Środki kratek regularnej siatki, np. [4, 4] → 16 punktów (0,125; 0,125), (0,375; 0,125), … */
export function regularGrid(cellsPerAxis: readonly number[]): Point[] {
  const out: Point[] = [];
  forEachCell(cellsPerAxis, (cell) => out.push(cell.map((c, d) => (c + 0.5) / cellsPerAxis[d])));
  return out;
}

/**
 * Losowanie warstwowe z drganiem (jittered / stratified): kostkę dzielimy na kratki i w KAŻDEJ losujemy jeden punkt.
 * Współrzędna = (numer kratki na osi + losowa liczba z [0, 1)) / liczba kratek na osi.
 * Łączy zalety siatki (żadna okolica nie zostaje pusta) i losowania (brak regularnego wzoru, z którym coś mogłoby się zgrać).
 */
export function jitteredGrid(cellsPerAxis: readonly number[], src: Uint32Source): Point[] {
  const out: Point[] = [];
  forEachCell(cellsPerAxis, (cell) => out.push(cell.map((c, d) => (c + uniform(src)) / cellsPerAxis[d])));
  return out;
}

export interface PoissonDiskOptions {
  /** Rozmiar obszaru: [szerokość, wysokość] albo [szerokość, wysokość, głębokość]; punkty w [0, rozmiar). */
  size: readonly number[];
  /** Najmniejsza dozwolona odległość między punktami. */
  radius: number;
  /** Ile kandydatów próbować wokół punktu, zanim uznamy go za „wyczerpany" (Bridson: 30). */
  attempts?: number;
  /** Górny limit liczby punktów (domyślnie bez limitu). */
  maxPoints?: number;
}

export interface PoissonDiskResult {
  /** Punkty w kolejności dodawania (do animacji rośnięcia). */
  points: Point[];
  /** Ilu kandydatów sprawdzono łącznie. */
  candidates: number;
  /** Ilu kandydatów odrzucono (za blisko sąsiada albo poza obszarem). */
  rejected: number;
}

/**
 * Dysk Poissona (szum niebieski) — algorytm Bridsona (2007), działa w 2D i 3D:
 *   1. pierwszy punkt losowo w obszarze; trafia na listę „aktywnych",
 *   2. dopóki lista aktywnych nie jest pusta: wybierz z niej losowy punkt i spróbuj do `attempts` razy postawić
 *      kandydata w odległości od promienia do dwóch promieni od niego (równomiernie w pierścieniu / powłoce),
 *   3. kandydat jest dobry, gdy leży w obszarze i nie ma żadnego punktu bliżej niż promień — dodaj go jako aktywny;
 *      jeśli żaden z prób nie wyszedł — usuń punkt z aktywnych.
 * Szybkość: obszar dzielimy na kratki o boku promień / pierwiastek z wymiaru — w kratce mieści się najwyżej jeden punkt,
 * więc sprawdzamy tylko sąsiednie kratki (do dwóch w każdą stronę), a nie wszystkie punkty.
 */
export function poissonDisk(options: PoissonDiskOptions, src: Uint32Source): PoissonDiskResult {
  const { size, radius } = options;
  const dims = size.length;
  if (dims !== 2 && dims !== 3) throw new Error('poissonDisk: obsługiwane są 2 albo 3 wymiary');
  if (!(radius > 0)) throw new Error('poissonDisk: promień musi być dodatni');
  const attempts = options.attempts ?? 30;
  const maxPoints = options.maxPoints ?? Infinity;
  const cellSize = radius / Math.sqrt(dims);
  const gridSize = size.map((s) => Math.max(1, Math.ceil(s / cellSize)));
  const grid = new Int32Array(gridSize.reduce((p, n) => p * n, 1)).fill(-1);
  const points: Point[] = [];
  const active: number[] = [];
  const radius2 = radius * radius;

  const cellOf = (p: Point): number[] => p.map((v, d) => Math.min(gridSize[d] - 1, Math.floor(v / cellSize)));
  const cellIndex = (c: number[]): number => (dims === 2 ? c[0] + gridSize[0] * c[1] : c[0] + gridSize[0] * (c[1] + gridSize[1] * c[2]));

  const isFarEnough = (p: Point): boolean => {
    const c = cellOf(p);
    const lo = c.map((v) => Math.max(0, v - 2));
    const hi = c.map((v, d) => Math.min(gridSize[d] - 1, v + 2));
    const zLo = dims === 3 ? lo[2] : 0;
    const zHi = dims === 3 ? hi[2] : 0;
    for (let z = zLo; z <= zHi; z++) {
      for (let y = lo[1]; y <= hi[1]; y++) {
        for (let x = lo[0]; x <= hi[0]; x++) {
          const k = grid[dims === 2 ? x + gridSize[0] * y : x + gridSize[0] * (y + gridSize[1] * z)];
          if (k < 0) continue;
          const q = points[k];
          let d2 = 0;
          for (let d = 0; d < dims; d++) d2 += (p[d] - q[d]) ** 2;
          if (d2 < radius2) return false;
        }
      }
    }
    return true;
  };

  const add = (p: Point): void => {
    points.push(p);
    grid[cellIndex(cellOf(p))] = points.length - 1;
    active.push(points.length - 1);
  };

  add(size.map((s) => s * uniform(src)));
  let candidates = 0;
  let rejected = 0;
  while (active.length > 0 && points.length < maxPoints) {
    const slot = below(src, active.length);
    const center = points[active[slot]];
    let placed = false;
    for (let t = 0; t < attempts; t++) {
      candidates++;
      let offset: number[];
      if (dims === 2) {
        // pierścień między r a 2r, równomiernie po polu: promień² równomiernie między r² a 4r²
        const dist = Math.sqrt(radius2 * (1 + 3 * uniform(src)));
        const angle = 2 * Math.PI * uniform(src);
        offset = [dist * Math.cos(angle), dist * Math.sin(angle)];
      } else {
        // powłoka między r a 2r, równomiernie po objętości: promień³ równomiernie między r³ a 8r³
        const dist = radius * Math.cbrt(1 + 7 * uniform(src));
        const z = 2 * uniform(src) - 1;
        const angle = 2 * Math.PI * uniform(src);
        const ring = Math.sqrt(Math.max(0, 1 - z * z));
        offset = [dist * ring * Math.cos(angle), dist * ring * Math.sin(angle), dist * z];
      }
      const candidate = center.map((v, d) => v + offset[d]);
      const inside = candidate.every((v, d) => v >= 0 && v < size[d]);
      if (inside && isFarEnough(candidate)) {
        add(candidate);
        placed = true;
        break;
      }
      rejected++;
    }
    if (!placed) {
      // punkt wyczerpany: usuń go z aktywnych (zamiana z ostatnim)
      active[slot] = active[active.length - 1];
      active.pop();
    }
  }
  return { points, candidates, rejected };
}

/** Przeniesienie punktów z kostki [0, 1) do prostopadłościanu [min, max): współrzędna = min + (max − min) × u. */
export function scalePoints(points: readonly Point[], min: readonly number[], max: readonly number[]): Point[] {
  return points.map((p) => p.map((u, d) => min[d] + (max[d] - min[d]) * u));
}

// ═════════════════════════════ miary równomierności ═════════════════════════════

/**
 * Lokalna rozbieżność dla pudełka [0, róg): odsetek punktów w pudełku − objętość pudełka.
 * Dla idealnie równomiernego układu 0: pudełko o objętości 0,25 powinno zawierać 25% punktów.
 */
export function localDiscrepancy(points: readonly Point[], corner: readonly number[]): number {
  let inside = 0;
  for (const p of points) if (p.every((v, d) => v < corner[d])) inside++;
  const volume = corner.reduce((acc, c) => acc * c, 1);
  return inside / points.length - volume;
}

/**
 * Rozbieżność gwiazdkowa przybliżona na siatce: największa |lokalna rozbieżność| po wszystkich rogach (k1/steps, k2/steps, …).
 * Prawdziwa rozbieżność gwiazdkowa bierze maksimum po WSZYSTKICH rogach — siatka daje oszacowanie od dołu,
 * coraz lepsze przy większym `steps`. Liczymy szybko: punkty wrzucamy do kratek, a liczby punktów poniżej rogów
 * sumujemy narastająco po każdej osi.
 */
export function starDiscrepancyGrid(points: readonly Point[], steps = 32): { value: number; worstCorner: number[] } {
  if (points.length === 0) return { value: NaN, worstCorner: [] };
  const dims = points[0].length;
  const side = steps + 1; // indeks rogu 0 … steps
  const size = side ** dims;
  const counts = new Float64Array(size);
  for (const p of points) {
    // punkt z kratki c leży poniżej rogu k wtedy i tylko wtedy, gdy c < k — dopisujemy go do rogu c + 1
    let index = 0;
    for (let d = dims - 1; d >= 0; d--) index = index * side + Math.min(steps, Math.floor(p[d] * steps) + 1);
    counts[index]++;
  }
  // sumy narastające po każdej osi: counts[róg] = liczba punktów z kratkami < róg na wszystkich osiach
  let stride = 1;
  for (let d = 0; d < dims; d++) {
    for (let i = 0; i < size; i++) {
      if (Math.floor(i / stride) % side !== 0) counts[i] += counts[i - stride];
    }
    stride *= side;
  }
  let best = 0;
  let bestIndex = 0;
  for (let i = 0; i < size; i++) {
    let volume = 1;
    let rest = i;
    for (let d = 0; d < dims; d++) {
      volume *= (rest % side) / steps;
      rest = Math.floor(rest / side);
    }
    const value = Math.abs(counts[i] / points.length - volume);
    if (value > best) {
      best = value;
      bestIndex = i;
    }
  }
  const worstCorner: number[] = [];
  let rest = bestIndex;
  for (let d = 0; d < dims; d++) {
    worstCorner.push((rest % side) / steps);
    rest = Math.floor(rest / side);
  }
  return { value: best, worstCorner };
}

/**
 * Rozbieżność L2-gwiazdkowa (Warnock): pierwiastek ze średniego kwadratu lokalnej rozbieżności po wszystkich rogach.
 *   kwadrat = (1/3)^wymiar − (2/n) × suma po punktach iloczyn po osiach (1 − x²)/2
 *           + (1/n²) × suma po parach punktów iloczyn po osiach (1 − większa z dwóch współrzędnych).
 * Zgodne ze scipy.stats.qmc.discrepancy(points, method='L2-star') (scipy też zwraca pierwiastek). Koszt: n² × wymiar.
 */
export function l2StarDiscrepancy(points: readonly Point[]): number {
  const n = points.length;
  if (n === 0) return NaN;
  const dims = points[0].length;
  let single = 0;
  for (const p of points) {
    let prod = 1;
    for (let d = 0; d < dims; d++) prod *= (1 - p[d] * p[d]) / 2;
    single += prod;
  }
  let pairs = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let prod = 1;
      for (let d = 0; d < dims; d++) prod *= 1 - Math.max(points[i][d], points[j][d]);
      pairs += prod;
    }
  }
  return Math.sqrt(Math.max(0, (1 / 3) ** dims - (2 / n) * single + pairs / (n * n)));
}

/**
 * Rozbieżność centrowana L2 (Hickernell) — nie zależy od tego, który róg kostki uznamy za początek.
 *   wynik = (13/12)^wymiar − (2/n) × suma po punktach iloczyn (1 + |x − ½|/2 − |x − ½|²/2)
 *         + (1/n²) × suma po parach iloczyn (1 + |x − ½|/2 + |y − ½|/2 − |x − y|/2).
 * Konwencja scipy: scipy.stats.qmc.discrepancy(method='CD') zwraca TĘ wielkość bez pierwiastka (kwadrat rozbieżności) —
 * robimy tak samo, żeby liczby się zgadzały.
 */
export function centeredL2Discrepancy(points: readonly Point[]): number {
  const n = points.length;
  if (n === 0) return NaN;
  const dims = points[0].length;
  let single = 0;
  for (const p of points) {
    let prod = 1;
    for (let d = 0; d < dims; d++) {
      const a = Math.abs(p[d] - 0.5);
      prod *= 1 + 0.5 * a - 0.5 * a * a;
    }
    single += prod;
  }
  let pairs = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let prod = 1;
      for (let d = 0; d < dims; d++) {
        const x = points[i][d];
        const y = points[j][d];
        prod *= 1 + 0.5 * Math.abs(x - 0.5) + 0.5 * Math.abs(y - 0.5) - 0.5 * Math.abs(x - y);
      }
      pairs += prod;
    }
  }
  return (13 / 12) ** dims - (2 / n) * single + pairs / (n * n);
}

/** Odległość każdego punktu do najbliższego innego punktu (porównanie wszystkich par: dla kilku tysięcy punktów). */
export function nearestNeighborDistances(points: readonly Point[]): Float64Array {
  const n = points.length;
  const best = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let d2 = 0;
      for (let d = 0; d < points[i].length; d++) d2 += (points[i][d] - points[j][d]) ** 2;
      if (d2 < best[i]) best[i] = d2;
      if (d2 < best[j]) best[j] = d2;
    }
  }
  for (let i = 0; i < n; i++) best[i] = Math.sqrt(best[i]);
  return best;
}

/** Najmniejsza odległość między dwoma punktami układu (dla dysku Poissona ≥ promień). */
export function minPairDistance(points: readonly Point[]): number {
  let min = Infinity;
  for (const d of nearestNeighborDistances(points)) if (d < min) min = d;
  return min;
}

/**
 * Równość pokrycia: ile punktów wpadło do każdej kratki (pierwsza oś zmienia się najszybciej) i jak bardzo
 * liczebności się różnią: współczynnik zmienności = odchylenie standardowe liczebności / średnia liczebność
 * (0 = każda kratka ma tyle samo), plus liczba pustych kratek.
 */
export function cellCounts(points: readonly Point[], cellsPerAxis: readonly number[]): { counts: Int32Array; mean: number; coefficientOfVariation: number; empty: number } {
  const total = cellsPerAxis.reduce((p, n) => p * n, 1);
  const counts = new Int32Array(total);
  for (const p of points) {
    let index = 0;
    for (let d = cellsPerAxis.length - 1; d >= 0; d--) {
      const c = Math.min(cellsPerAxis[d] - 1, Math.max(0, Math.floor(p[d] * cellsPerAxis[d])));
      index = index * cellsPerAxis[d] + c;
    }
    counts[index]++;
  }
  const mean = points.length / total;
  let ss = 0;
  let empty = 0;
  for (let i = 0; i < total; i++) {
    ss += (counts[i] - mean) ** 2;
    if (counts[i] === 0) empty++;
  }
  const sd = Math.sqrt(ss / total);
  return { counts, mean, coefficientOfVariation: mean > 0 ? sd / mean : NaN, empty };
}

/**
 * Szacunek Monte Carlo narastająco: po k punktach szacunek = średnia f z pierwszych k punktów.
 * Dla punktów losowych błąd maleje jak 1 / pierwiastek z k, dla ciągów o niskiej rozbieżności zwykle prawie jak 1 / k.
 */
export function runningEstimate(points: readonly Point[], f: (p: Point) => number): Float64Array {
  const out = new Float64Array(points.length);
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    sum += f(points[i]);
    out[i] = sum / (i + 1);
  }
  return out;
}
