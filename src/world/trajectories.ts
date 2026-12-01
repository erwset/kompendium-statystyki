/**
 * RUCH AWATARA PO STACJI — trajektorie „prawdziwe" i to, co z nich zostaje po próbkowaniu
 * (plan: 2.16, 5.13–5.16, 12.5, 12.6, 12.9; studium przypadku 5).
 *
 * Model (prawda znana lekcji):
 *   1. Między strefami: łańcuch Markowa. Przy wyjściu ze strefy awatar wybiera następną strefę według
 *      tabeli szans przejścia (tylko przez drzwi do sąsiadów). Czas jednej wizyty =
 *      najkrótszy czas + losowy dodatek o rozkładzie wykładniczym, więc średni czas wizyty jest znany dokładnie.
 *      Długofalowe udziały liczymy bez symulacji (stationaryDistribution, chainTruth).
 *   2. Wewnątrz strefy: płynna droga z zakrętami (łuki Béziera między losowymi punktami) i postojami;
 *      wizyta trwa dokładnie wylosowany czas — nadmiar czasu awatar spędza na postojach.
 *      Krótkie wizyty (Tunel: średnio 8 s) i ostre zakręty to dokładnie to, co gubi rzadkie próbkowanie.
 *   3. Trajektoria prawdziwa jest zapisana gęsto (domyślnie co 0,05 s) i dodatkowo jako dokładny plan
 *      (lista kawałków drogi), z którego próbkowanie odczytuje położenie w dowolnej chwili.
 *
 * Jednostki: metry, sekundy. Pozycja = głowa awatara [x, y, z] (y ≈ 1,4–1,8 m nad podłogą).
 *
 * SPIS FUNKCJI
 *   Łańcuch stref
 *     DEFAULT_ZONE_CHAIN            — domyślna tabela przejść i czasów wizyt.
 *     chainMatrix(chain)            — tabela przejść jako macierz 6 × 6 (wiersze sumują się do 1).
 *     stationaryDistribution(P)     — rozkład stacjonarny dowolnej macierzy przejść (dokładnie, eliminacją Gaussa).
 *     stepDistributions(P, start, steps) — rozkład położenia po 0, 1, …, steps krokach.
 *     chainTruth(chain)             — udziały wizyt, udziały czasu, wizyty na godzinę (prawda długofalowa).
 *     withTransition(chain, from, to, p) — kopia łańcucha z jedną zmienioną szansą przejścia (2.16).
 *     simulateZoneWalk(P, start, steps, rng) — błądzenie po strefach krok po kroku (numery stref).
 *   Trajektoria prawdziwa
 *     DEFAULT_TRAJECTORY            — domyślne ustawienia generatora.
 *     generateTrajectory(config, rng) — trajektoria: gęsty zapis + plan + kierunek patrzenia + prawda.
 *     truePositionAt(traj, t)       — dokładne położenie w chwili t (z planu).
 *     trueZoneAt(traj, t)           — strefa w chwili t (z planu).
 *   Próbkowanie
 *     sampleEveryInterval(traj, options, rng?) — co stały czas, z opcjonalnym drżeniem zegara.
 *     sampleEveryFrame(traj, options, rng)     — co klatkę (czas klatki zależy od strefy i klasy sprzętu).
 *     sampleOnMovement(traj, options)          — tylko gdy awatar przesunął się o próg (plus „bicie serca").
 *   Miary trajektorii (dla gęstej prawdy i dla próbek — ten sam kod)
 *     trackPathLength(track)        — długość drogi = suma odległości między kolejnymi próbkami.
 *     trackSegmentSpeeds(track)     — prędkość na każdym odcinku = odległość / czas.
 *     trackMeanSpeed(track)         — średnia prędkość = droga / czas od pierwszej do ostatniej próbki.
 *     trackTortuosity(track, window?) — krętość = droga / odległość w linii prostej (całość albo średnia z okien).
 *     trackStopTime(track, threshold) — czas postoju = suma czasów odcinków wolniejszych niż próg.
 *     trackTimeInZones(track, method) — czas w strefach: ważony czasem albo liczony po próbkach.
 *     trackZoneVisits(track)        — kolejne wizyty w strefach (wejście, wyjście).
 *     trackVisitCounts(track)       — liczba wizyt w każdej strefie.
 *     segmentWallCrossings(a, b)    — czy odcinek prosty a→b przechodzi przez ścianę albo poza Stację.
 *     trackWallCrossings(track)     — wszystkie takie przejścia po interpolacji liniowej między próbkami.
 *
 * Wszystko deterministyczne: te same ustawienia i to samo ziarno Rng → ta sama trajektoria i te same próbki.
 */
import type { Rng } from '../stats/rng';
import { BASE_FRAME_MS, FRAME_FACTOR, SPAWN_POINTS, ZONES, type HardwareIndex, type Vec3, type ZoneId } from './defaults';
import {
  ZONE_IDS,
  ZONE_NEIGHBORS,
  doorBetween,
  isInDoorway,
  randomVonMisesFisher,
  shrinkBox,
  vecDistance,
  zoneBox,
  zoneIndexAt,
  zoneIndexOf,
  type Box3,
  type ScalarField,
} from './space';

// ───────────────────────────── łańcuch stref ─────────────────────────────

/** Tabela przejść i czasów wizyt. */
export interface ZoneChain {
  /**
   * Szanse przejścia przy wyjściu ze strefy: next[skąd][dokąd]. Wolno wskazywać tylko sąsiadów
   * (ZONE_NEIGHBORS); brak wpisu = 0. Wiersz nie musi sumować się do 1 — jest normowany.
   */
  next: Record<ZoneId, Partial<Record<ZoneId, number>>>;
  /**
   * Czas jednej wizyty (s): czas = min + dodatek wykładniczy o średniej (mean − min).
   * `min` musi wystarczyć na przejście między najdalszymi drzwiami strefy (inaczej awatar przyspiesza).
   */
  dwell: Record<ZoneId, { min: number; mean: number }>;
}

/**
 * Domyślny ruch: z Holu najczęściej do Tunelu i Galerii, Taras to ślepa uliczka (powrót do Holu),
 * Arena — najdłuższe wizyty, Tunel — krótkie przejście (średnio 8 s).
 */
export const DEFAULT_ZONE_CHAIN: ZoneChain = {
  next: {
    hol: { galeria: 0.35, taras: 0.25, tunel: 0.4 },
    galeria: { hol: 0.5, warsztat: 0.5 },
    warsztat: { galeria: 0.45, arena: 0.55 },
    taras: { hol: 1 },
    tunel: { hol: 0.45, arena: 0.55 },
    arena: { warsztat: 0.35, tunel: 0.65 },
  },
  dwell: {
    hol: { min: 8, mean: 30 },
    galeria: { min: 8, mean: 45 },
    warsztat: { min: 10, mean: 70 },
    taras: { min: 5, mean: 40 },
    tunel: { min: 5, mean: 8 },
    arena: { min: 10, mean: 90 },
  },
};

function checkChain(chain: ZoneChain): void {
  for (const from of ZONE_IDS) {
    const row = chain.next[from] ?? {};
    let sum = 0;
    for (const [to, p] of Object.entries(row) as Array<[ZoneId, number]>) {
      if (!(p >= 0) || !Number.isFinite(p)) throw new Error(`Ruch: szansa przejścia ${from}→${to} musi być nieujemna, dostałem ${p}`);
      if (p > 0 && !ZONE_NEIGHBORS[from].includes(to)) throw new Error(`Ruch: ze strefy ${from} nie ma drzwi do ${to}`);
      sum += p;
    }
    if (!(sum > 0)) throw new Error(`Ruch: ze strefy ${from} musi dać się gdzieś wyjść`);
    const d = chain.dwell[from];
    if (!d || !(d.min >= 0) || !(d.mean >= d.min) || !(d.mean > 0)) {
      throw new Error(`Ruch: czas wizyty w ${from} musi spełniać 0 ≤ min ≤ średnia, średnia > 0`);
    }
  }
}

/** Tabela przejść jako macierz 6 × 6 w kolejności ZONE_IDS: wiersz = skąd, kolumna = dokąd; wiersze znormowane. */
export function chainMatrix(chain: ZoneChain): number[][] {
  checkChain(chain);
  return ZONE_IDS.map((from) => {
    const row = ZONE_IDS.map((to) => chain.next[from][to] ?? 0);
    const sum = row.reduce((a, b) => a + b, 0);
    return row.map((p) => p / sum);
  });
}

function checkMatrix(P: readonly (readonly number[])[]): void {
  const n = P.length;
  if (n === 0) throw new Error('Ruch: macierz przejść jest pusta');
  for (const row of P) {
    if (row.length !== n) throw new Error('Ruch: macierz przejść musi być kwadratowa');
    let sum = 0;
    for (const p of row) {
      if (!(p >= 0)) throw new Error(`Ruch: szansa przejścia musi być nieujemna, dostałem ${p}`);
      sum += p;
    }
    if (Math.abs(sum - 1) > 1e-9) throw new Error(`Ruch: wiersz macierzy przejść musi sumować się do 1, suma = ${sum}`);
  }
}

/**
 * Rozkład stacjonarny (długofalowy) łańcucha: takie udziały stanów, które po jednym kroku się nie zmieniają.
 * Warunek słownie: udział stanu j = suma po wszystkich i (udział stanu i × szansa przejścia i → j),
 * a udziały sumują się do 1. To układ równań liniowych — rozwiązujemy go eliminacją Gaussa
 * (jedno z równań, zawsze zbędne, zastępujemy warunkiem „suma = 1").
 * Wymaga łańcucha nieprzywiedlnego (z każdego stanu da się dojść do każdego); inaczej rzuca błąd.
 * Dla łańcucha z przejściami tylko do innych stref daje udział WIZYT, nie czasu (czas: chainTruth).
 */
export function stationaryDistribution(P: readonly (readonly number[])[]): number[] {
  checkMatrix(P);
  const n = P.length;
  // A × udziały = prawa strona; wiersz j: suma_i udział_i × (P[i][j] − [i = j]) = 0
  const A: number[][] = [];
  const rhs: number[] = [];
  for (let j = 0; j < n; j++) {
    A.push(P.map((row, i) => row[j] - (i === j ? 1 : 0)));
    rhs.push(0);
  }
  A[n - 1] = new Array<number>(n).fill(1);
  rhs[n - 1] = 1;
  // eliminacja Gaussa z wyborem największego elementu w kolumnie
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    if (Math.abs(A[pivot][col]) < 1e-12) throw new Error('Ruch: łańcuch nie ma jednego rozkładu stacjonarnego (jest przywiedlny)');
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [rhs[col], rhs[pivot]] = [rhs[pivot], rhs[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col] / A[col][col];
      if (factor === 0) continue;
      for (let c = col; c < n; c++) A[r][c] -= factor * A[col][c];
      rhs[r] -= factor * rhs[col];
    }
  }
  return rhs.map((v, i) => v / A[i][i]);
}

/**
 * Rozkład położenia po kolejnych krokach: zaczynamy od `start` (numer stanu albo rozkład)
 * i w każdym kroku: nowy udział stanu j = suma_i (stary udział i × szansa i → j).
 * Wynik ma steps + 1 wierszy (wiersz 0 = start). Do pokazania, jak łańcuch „zapomina" start.
 */
export function stepDistributions(P: readonly (readonly number[])[], start: number | readonly number[], steps: number): number[][] {
  checkMatrix(P);
  const n = P.length;
  let current: number[];
  if (typeof start === 'number') {
    if (!Number.isInteger(start) || start < 0 || start >= n) throw new Error(`Ruch: zły stan startowy ${start}`);
    current = new Array<number>(n).fill(0);
    current[start] = 1;
  } else {
    if (start.length !== n) throw new Error('Ruch: rozkład startowy ma złą długość');
    current = [...start];
  }
  const out = [current];
  for (let s = 0; s < steps; s++) {
    const next = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      if (current[i] === 0) continue;
      for (let j = 0; j < n; j++) next[j] += current[i] * P[i][j];
    }
    out.push(next);
    current = next;
  }
  return out;
}

/** Prawda długofalowa o ruchu między strefami. */
export interface ChainTruth {
  /** Macierz przejść (kolejność ZONE_IDS). */
  matrix: number[][];
  /** Jaka część wszystkich wizyt przypada na strefę (rozkład stacjonarny macierzy przejść). */
  visitShares: Record<ZoneId, number>;
  /** Średni czas jednej wizyty (s). */
  meanDwell: Record<ZoneId, number>;
  /**
   * Jaka część CZASU przypada na strefę:
   * udział czasu = udział wizyt × średni czas wizyty / suma tych iloczynów po wszystkich strefach.
   */
  timeShares: Record<ZoneId, number>;
  /** Liczba wizyt w strefie na godzinę ruchu = udział wizyt × 3600 / średni czas między przejściami. */
  visitsPerHour: Record<ZoneId, number>;
  /** Średni czas jednej wizyty w dowolnej strefie (s) = suma (udział wizyt × średni czas wizyty). */
  meanVisitSeconds: number;
}

/** Udziały wizyt, udziały czasu i liczba wizyt na godzinę — dokładnie, bez symulacji. */
export function chainTruth(chain: ZoneChain = DEFAULT_ZONE_CHAIN): ChainTruth {
  const matrix = chainMatrix(chain);
  const visits = stationaryDistribution(matrix);
  const means = ZONE_IDS.map((id) => chain.dwell[id].mean);
  const meanVisitSeconds = visits.reduce((acc, v, k) => acc + v * means[k], 0);
  const visitShares = {} as Record<ZoneId, number>;
  const meanDwell = {} as Record<ZoneId, number>;
  const timeShares = {} as Record<ZoneId, number>;
  const visitsPerHour = {} as Record<ZoneId, number>;
  ZONE_IDS.forEach((id, k) => {
    visitShares[id] = visits[k];
    meanDwell[id] = means[k];
    timeShares[id] = (visits[k] * means[k]) / meanVisitSeconds;
    visitsPerHour[id] = (visits[k] * 3600) / meanVisitSeconds;
  });
  return { matrix, visitShares, meanDwell, timeShares, visitsPerHour, meanVisitSeconds };
}

/**
 * Kopia łańcucha z jedną zmienioną szansą: przejście from → to dostaje szansę p, a pozostałe przejścia
 * z `from` zachowują swoje proporcje i razem dostają 1 − p. (Lekcja 2.16: „zmień jedno przejście".)
 */
export function withTransition(chain: ZoneChain, from: ZoneId, to: ZoneId, p: number): ZoneChain {
  if (!(p >= 0 && p <= 1)) throw new Error(`Ruch: szansa musi być z przedziału 0…1, dostałem ${p}`);
  if (!ZONE_NEIGHBORS[from].includes(to)) throw new Error(`Ruch: ze strefy ${from} nie ma drzwi do ${to}`);
  const row = chain.next[from];
  let others = 0;
  for (const [z, q] of Object.entries(row) as Array<[ZoneId, number]>) if (z !== to) others += q;
  if (p < 1 && others === 0) throw new Error(`Ruch: ze strefy ${from} nie ma innych przejść, którym można oddać szansę`);
  const newRow: Partial<Record<ZoneId, number>> = {};
  for (const z of ZONE_NEIGHBORS[from]) {
    newRow[z] = z === to ? p : others > 0 ? ((row[z] ?? 0) / others) * (1 - p) : 0;
  }
  return { next: { ...chain.next, [from]: newRow }, dwell: { ...chain.dwell } };
}

/** Sumy narastające wierszy macierzy (ostatnia dokładnie 1) — do losowania następnego stanu. */
function cumulativeRows(P: readonly (readonly number[])[]): number[][] {
  return P.map((row) => {
    const cum: number[] = [];
    let acc = 0;
    for (const p of row) cum.push((acc += p));
    let last = row.length - 1;
    while (last > 0 && !(row[last] > 0)) last--;
    for (let k = last; k < cum.length; k++) cum[k] = 1;
    return cum;
  });
}

function pickFrom(cum: readonly number[], u: number): number {
  for (let k = 0; k < cum.length - 1; k++) if (u < cum[k]) return k;
  return cum.length - 1;
}

/**
 * Błądzenie losowe po stanach (lekcja 2.16): zaczynamy w `start`, w każdym kroku losujemy następny stan
 * z wiersza obecnego stanu. Wynik: numery stanów po 0, 1, …, steps krokach (długość steps + 1).
 */
export function simulateZoneWalk(P: readonly (readonly number[])[], start: number, steps: number, rng: Rng): Uint8Array {
  checkMatrix(P);
  if (!Number.isInteger(start) || start < 0 || start >= P.length) throw new Error(`Ruch: zły stan startowy ${start}`);
  const cum = cumulativeRows(P);
  const out = new Uint8Array(steps + 1);
  out[0] = start;
  for (let s = 1; s <= steps; s++) out[s] = pickFrom(cum[out[s - 1]], rng.float());
  return out;
}

// ───────────────────────────── trajektoria prawdziwa ─────────────────────────────

export interface TrajectoryConfig {
  /** Długość sesji (s). */
  duration: number;
  /** Krok gęstego zapisu prawdy (s). */
  dt: number;
  /** Start: 'spawn' = losowy punkt startowy Stacji (jak w lekcji 2.1), albo losowy punkt w podanej strefie. */
  start: ZoneId | 'spawn';
  /** Ruch między strefami. */
  chain: ZoneChain;
  /** Typowa prędkość marszu (m/s). */
  walkSpeed: number;
  /** Rozrzut prędkości między odcinkami: prędkość = walkSpeed × (1 ± speedSpread), jednostajnie. */
  speedSpread: number;
  /** Szansa postoju po dojściu do punktu pośredniego. */
  pauseChance: number;
  /** Średnia długość postoju (s; rozkład wykładniczy, przycinany, żeby zdążyć do drzwi). */
  pauseMean: number;
  /** Zakres wysokości głowy nad podłogą (m). */
  eyeHeight: [number, number];
  /** Odstęp drogi od ścian (m). */
  wallMargin: number;
  /** Skupienie kierunku patrzenia wokół kierunku ruchu (kappa rozkładu von Misesa–Fishera; 0 = całkiem losowo). */
  gazeKappa: number;
}

export const DEFAULT_TRAJECTORY: TrajectoryConfig = {
  duration: 600, // 10 minut
  dt: 0.05, // 20 zapisów na sekundę
  start: 'spawn',
  chain: DEFAULT_ZONE_CHAIN,
  walkSpeed: 1.4,
  speedSpread: 0.2,
  pauseChance: 0.35,
  pauseMean: 4,
  eyeHeight: [1.4, 1.8],
  wallMargin: 0.4,
  gazeKappa: 10, // typowe odchylenie wzroku od kierunku ruchu ok. 18°
};

/** Liczba odcinków, na które dzielimy każdy łuk Béziera (prawdziwa droga to ta łamana). */
const ARC_SEGMENTS = 16;

/** Kawałek planu drogi: marsz po łamanej ze stałą prędkością albo postój w miejscu. */
export interface PathPiece {
  kind: 'walk' | 'pause';
  zone: ZoneId;
  /** Początek i koniec kawałka (s). */
  start: number;
  end: number;
  /** Punkty łamanej (postój: jeden punkt). */
  points: Vec3[];
  /** Droga przebyta od początku kawałka do kolejnych punktów (pierwsza 0, ostatnia = długość kawałka). */
  cumLength: number[];
}

/** Jedna wizyta w strefie. */
export interface ZoneVisit {
  zone: ZoneId;
  /** Chwila wejścia (s). */
  enter: number;
  /** Chwila wyjścia (s); dla wizyty urwanej końcem sesji — koniec sesji. */
  exit: number;
}

/** Postój: awatar stoi w jednym miejscu. */
export interface Pause {
  zone: ZoneId;
  start: number;
  end: number;
  position: Vec3;
}

/**
 * Ślad ruchu: próbki w chwilach `times` (rosnąco). Tak samo wygląda gęsta prawda i każda próbka.
 * Pozycje to [x, y, z] — wprost do sceny.
 */
export interface Track {
  /** Chwile próbek (s), rosnąco. */
  times: Float64Array;
  /** Położenie w każdej chwili. */
  positions: Vec3[];
  /** Strefa w każdej chwili (null poza Stacją — generator tego nie wytwarza). */
  zones: (ZoneId | null)[];
  /** Kierunek patrzenia (wektor długości 1) w każdej chwili, jeśli zapisany. */
  gaze?: Vec3[];
  /** Koniec obserwacji (s): ostatnia próbka „trwa" do tej chwili. */
  duration: number;
  /** Opis schematu zapisu, np. „co 1 s". */
  scheme: string;
}

/** Prawda o jednej trajektorii (liczona z planu, dokładnie). */
export interface TrajectoryTruth {
  visits: ZoneVisit[];
  pauses: Pause[];
  /** Czas w każdej strefie (s), sumy wizyt w oknie 0…duration. */
  timeInZone: Record<ZoneId, number>;
  /** Udział czasu = czas w strefie / długość sesji. */
  timeShares: Record<ZoneId, number>;
  /** Liczba wizyt w każdej strefie (także urwanej końcem sesji). */
  visitCount: Record<ZoneId, number>;
  /** Długość drogi (m) — dokładna, z planu. */
  pathLength: number;
  /** Łączny czas postojów (s). */
  stopTime: number;
  /** Prawda długofalowa łańcucha (dla bardzo długiej sesji udziały czasu dążą do chain.timeShares). */
  chain: ChainTruth;
}

/** Trajektoria z generatora: gęsty ślad + plan + prawda. */
export interface TrueTrajectory extends Track {
  /** Kierunek patrzenia w każdej chwili gęstego zapisu. */
  gaze: Vec3[];
  config: TrajectoryConfig;
  /** Dokładny plan drogi; z niego próbkowanie odczytuje położenie w dowolnej chwili. */
  pieces: PathPiece[];
  truth: TrajectoryTruth;
}

function checkPositive(name: string, x: number): void {
  if (!(x > 0) || !Number.isFinite(x)) throw new Error(`Ruch: ${name} musi być liczbą dodatnią, dostałem ${x}`);
}

function emptyRecord(): Record<ZoneId, number> {
  const out = {} as Record<ZoneId, number>;
  for (const id of ZONE_IDS) out[id] = 0;
  return out;
}

/** Łuk Béziera a → (c) → b zamieniony na łamaną: punkt(u) = (1−u)² × a + 2u(1−u) × c + u² × b. */
function bezierPolyline(a: Vec3, c: Vec3, b: Vec3): Vec3[] {
  const pts: Vec3[] = [];
  for (let s = 0; s <= ARC_SEGMENTS; s++) {
    const u = s / ARC_SEGMENTS;
    const wa = (1 - u) * (1 - u);
    const wc = 2 * u * (1 - u);
    const wb = u * u;
    pts.push([wa * a[0] + wc * c[0] + wb * b[0], wa * a[1] + wc * c[1] + wb * b[1], wa * a[2] + wc * c[2] + wb * b[2]]);
  }
  return pts;
}

function cumulativeLengths(points: readonly Vec3[]): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + vecDistance(points[i - 1], points[i]));
  return cum;
}

/** Losowa liczba z rozkładu wykładniczego o podanej średniej: −średnia × ln(1 − u). */
function exponential(mean: number, rng: Rng): number {
  return mean > 0 ? -mean * Math.log(1 - rng.float()) : 0;
}

/** Pudełko, w którym wybieramy punkty drogi: strefa minus odstęp od ścian, wysokość = zakres wysokości głowy. */
function walkBox(zone: ZoneId, cfg: TrajectoryConfig): Box3 {
  const box = shrinkBox(zoneBox(zone), cfg.wallMargin);
  const full = zoneBox(zone);
  box.min[1] = Math.min(cfg.eyeHeight[0], full.max[1] - 0.2);
  box.max[1] = Math.min(cfg.eyeHeight[1], full.max[1] - 0.2);
  return box;
}

function randomIn(box: Box3, rng: Rng): Vec3 {
  return [
    box.min[0] + rng.float() * (box.max[0] - box.min[0]),
    box.min[1] + rng.float() * (box.max[1] - box.min[1]),
    box.min[2] + rng.float() * (box.max[2] - box.min[2]),
  ];
}

/** Punkt przejścia przez drzwi: na płaszczyźnie ściany, w otworze, ok. 0,3 m od framugi, na wysokości głowy. */
function doorCrossingPoint(from: ZoneId, to: ZoneId, cfg: TrajectoryConfig, rng: Rng): Vec3 {
  const door = doorBetween(from, to);
  if (!door) throw new Error(`Ruch: ze strefy ${from} nie ma drzwi do ${to}`);
  const side = door.axis === 0 ? 2 : 0;
  const half = Math.max(0, door.width / 2 - 0.3);
  const p: Vec3 = [door.center[0], 0, door.center[2]];
  p[side] = door.center[side] + (2 * rng.float() - 1) * half;
  const top = door.max[1] - 0.2;
  p[1] = Math.min(top, cfg.eyeHeight[0] + rng.float() * (cfg.eyeHeight[1] - cfg.eyeHeight[0]));
  return p;
}

function walkPiece(zone: ZoneId, start: number, end: number, points: Vec3[]): PathPiece {
  return { kind: 'walk', zone, start, end, points, cumLength: cumulativeLengths(points) };
}

function pausePiece(zone: ZoneId, start: number, end: number, at: Vec3): PathPiece {
  return { kind: 'pause', zone, start, end, points: [at], cumLength: [0] };
}

/**
 * Plan jednej wizyty: od punktu wejścia do punktu wyjścia, w czasie `dwell`.
 * Dopóki starcza czasu, idziemy łukiem do kolejnego losowego punktu (czasem z postojem);
 * zawsze zostawiamy tyle czasu, ile trzeba na prosty marsz do wyjścia. Resztę czasu awatar stoi
 * tuż przed ostatnim odcinkiem. Zwraca chwilę faktycznego wyjścia.
 */
function planVisit(zone: ZoneId, entry: Vec3, exit: Vec3, startTime: number, dwell: number, cfg: TrajectoryConfig, rng: Rng, out: PathPiece[]): number {
  const box = walkBox(zone, cfg);
  const end = startTime + dwell;
  const v = cfg.walkSpeed;
  let t = startTime;
  let pos = entry;
  for (;;) {
    const target = randomIn(box, rng);
    const control = randomIn(box, rng);
    const points = bezierPolyline(pos, control, target);
    const length = cumulativeLengths(points)[ARC_SEGMENTS];
    const speed = v * (1 + cfg.speedSpread * (2 * rng.float() - 1));
    const legTime = length / speed;
    if (t + legTime + vecDistance(target, exit) / v > end) break;
    out.push(walkPiece(zone, t, t + legTime, points));
    t += legTime;
    pos = target;
    if (rng.float() < cfg.pauseChance) {
      const room = end - t - vecDistance(pos, exit) / v;
      const pause = Math.min(exponential(cfg.pauseMean, rng), room);
      if (pause > 0) {
        out.push(pausePiece(zone, t, t + pause, pos));
        t += pause;
      }
    }
  }
  // ostatni odcinek: łukiem, jeśli się zmieści; inaczej prosto
  let points = bezierPolyline(pos, randomIn(box, rng), exit);
  let length = cumulativeLengths(points)[ARC_SEGMENTS];
  if (t + length / v > end) {
    points = [pos, exit];
    length = vecDistance(pos, exit);
  }
  const slack = end - t - length / v;
  if (slack > 0) {
    out.push(pausePiece(zone, t, t + slack, pos));
    t += slack;
  }
  if (length > 0) {
    // gdy wejście i wyjście leżą dalej, niż pozwala `min` czasu wizyty, awatar przyspiesza (najwyżej 3 ×)
    const walkTime = Math.max(end - t, length / (3 * v));
    out.push(walkPiece(zone, t, t + walkTime, points));
    t += walkTime;
  } else if (end > t) {
    out.push(pausePiece(zone, t, end, pos));
    t = end;
  }
  return t;
}

/** Numer kawałka planu obejmującego chwilę t (wyszukiwanie połówkowe po początkach kawałków). */
function pieceIndexAt(pieces: readonly PathPiece[], t: number): number {
  let lo = 0;
  let hi = pieces.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pieces[mid].start <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Położenie w kawałku w chwili t oraz kierunek ruchu (null na postoju). */
function evalPiece(piece: PathPiece, t: number): { pos: Vec3; dir: Vec3 | null } {
  const pts = piece.points;
  if (piece.kind === 'pause' || pts.length === 1) return { pos: [pts[0][0], pts[0][1], pts[0][2]], dir: null };
  const span = piece.end - piece.start;
  const frac = span > 0 ? Math.min(1, Math.max(0, (t - piece.start) / span)) : 1;
  const total = piece.cumLength[piece.cumLength.length - 1];
  const s = frac * total; // stała prędkość: przebyta droga rośnie proporcjonalnie do czasu
  let j = 1;
  while (j < pts.length - 1 && piece.cumLength[j] < s) j++;
  const segLen = piece.cumLength[j] - piece.cumLength[j - 1];
  const u = segLen > 0 ? (s - piece.cumLength[j - 1]) / segLen : 1;
  const a = pts[j - 1];
  const b = pts[j];
  const pos: Vec3 = [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1]), a[2] + u * (b[2] - a[2])];
  const dir: Vec3 | null = segLen > 0 ? [(b[0] - a[0]) / segLen, (b[1] - a[1]) / segLen, (b[2] - a[2]) / segLen] : null;
  return { pos, dir };
}

/** Dokładne położenie awatara w chwili t (0 ≤ t ≤ duration), odczytane z planu. */
export function truePositionAt(traj: TrueTrajectory, t: number): Vec3 {
  return evalPiece(traj.pieces[pieceIndexAt(traj.pieces, t)], t).pos;
}

/** Strefa, w której awatar jest w chwili t (według planu; na progu drzwi — strefa, do której wchodzi). */
export function trueZoneAt(traj: TrueTrajectory, t: number): ZoneId {
  return traj.pieces[pieceIndexAt(traj.pieces, t)].zone;
}

function resolveTrajectory(config: Partial<TrajectoryConfig>): TrajectoryConfig {
  const cfg = { ...DEFAULT_TRAJECTORY, ...config };
  if (!(cfg.duration >= 0) || !Number.isFinite(cfg.duration)) throw new Error(`Ruch: długość sesji musi być nieujemna, dostałem ${cfg.duration}`);
  checkPositive('krok zapisu dt', cfg.dt);
  checkPositive('prędkość marszu', cfg.walkSpeed);
  if (!(cfg.speedSpread >= 0 && cfg.speedSpread < 1)) throw new Error(`Ruch: rozrzut prędkości musi być z przedziału 0…1, dostałem ${cfg.speedSpread}`);
  if (!(cfg.pauseChance >= 0 && cfg.pauseChance <= 1)) throw new Error(`Ruch: szansa postoju musi być z przedziału 0…1, dostałem ${cfg.pauseChance}`);
  if (!(cfg.pauseMean >= 0)) throw new Error(`Ruch: średni postój musi być nieujemny, dostałem ${cfg.pauseMean}`);
  if (!(cfg.gazeKappa >= 0)) throw new Error(`Ruch: skupienie wzroku musi być nieujemne, dostałem ${cfg.gazeKappa}`);
  if (!(cfg.eyeHeight[0] <= cfg.eyeHeight[1])) throw new Error('Ruch: zakres wysokości głowy jest odwrócony');
  if (cfg.start !== 'spawn') zoneIndexOf(cfg.start);
  checkChain(cfg.chain);
  return cfg;
}

/**
 * Generuje trajektorię jednej sesji.
 * Kolejność: start → [wylosuj następną strefę, drzwi i czas wizyty → zaplanuj wizytę] → … aż do końca sesji.
 * Potem gęsty zapis co dt i kierunek patrzenia: wokół kierunku ruchu (na postoju — ostatniego kierunku),
 * z rozrzutem gazeKappa, losowany niezależnie w każdej chwili zapisu.
 * Uwaga: pierwsza wizyta ma zwykły (pełny) czas, a nie „resztę" wizyty — sesja zaczyna się od wejścia do strefy.
 */
export function generateTrajectory(config: Partial<TrajectoryConfig>, rng: Rng): TrueTrajectory {
  const cfg = resolveTrajectory(config);
  const rPlan = rng.fork(1);
  const rGaze = rng.fork(2);
  const cumRows = cumulativeRows(chainMatrix(cfg.chain));

  // punkt i strefa startu
  let zone: ZoneId;
  let entry: Vec3;
  if (cfg.start === 'spawn') {
    const spawn = SPAWN_POINTS[rPlan.int(0, SPAWN_POINTS.length - 1)];
    zone = spawn.zone;
    entry = [spawn.pos[0], cfg.eyeHeight[0] + rPlan.float() * (cfg.eyeHeight[1] - cfg.eyeHeight[0]), spawn.pos[2]];
  } else {
    zone = cfg.start;
    entry = randomIn(walkBox(zone, cfg), rPlan);
  }

  // plan: wizyta po wizycie, aż przekroczymy koniec sesji
  const pieces: PathPiece[] = [];
  const visits: ZoneVisit[] = [];
  let t = 0;
  do {
    const next = ZONE_IDS[pickFrom(cumRows[zoneIndexOf(zone)], rPlan.float())];
    const exit = doorCrossingPoint(zone, next, cfg, rPlan);
    const d = cfg.chain.dwell[zone];
    const dwell = d.min + exponential(d.mean - d.min, rPlan);
    const exitTime = planVisit(zone, entry, exit, t, dwell, cfg, rPlan, pieces);
    visits.push({ zone, enter: t, exit: exitTime });
    t = exitTime;
    zone = next;
    entry = exit;
  } while (t <= cfg.duration);
  if (pieces.length === 0) pieces.push(pausePiece(zone, 0, 0, entry));

  // gęsty zapis
  const n = Math.floor(cfg.duration / cfg.dt + 1e-9) + 1;
  const times = new Float64Array(n);
  const positions: Vec3[] = new Array(n);
  const zones: ZoneId[] = new Array(n);
  const gaze: Vec3[] = new Array(n);
  let heading: Vec3 = [0, 0, -1];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const ti = Math.min(cfg.duration, i * cfg.dt);
    while (k < pieces.length - 1 && pieces[k + 1].start <= ti) k++;
    const { pos, dir } = evalPiece(pieces[k], ti);
    if (dir) heading = dir;
    times[i] = ti;
    positions[i] = pos;
    zones[i] = pieces[k].zone;
    gaze[i] = randomVonMisesFisher(heading, cfg.gazeKappa, rGaze);
  }

  // prawda w oknie 0…duration
  const T = cfg.duration;
  const clipped = visits.filter((v) => v.enter <= T).map((v) => ({ zone: v.zone, enter: v.enter, exit: Math.min(v.exit, T) }));
  const timeInZone = emptyRecord();
  const visitCount = emptyRecord();
  for (const v of clipped) {
    timeInZone[v.zone] += v.exit - v.enter;
    visitCount[v.zone]++;
  }
  const timeShares = emptyRecord();
  for (const id of ZONE_IDS) timeShares[id] = T > 0 ? timeInZone[id] / T : 0;
  let pathLength = 0;
  let stopTime = 0;
  const pauses: Pause[] = [];
  for (const p of pieces) {
    if (p.start >= T) continue;
    const span = p.end - p.start;
    const visible = Math.min(p.end, T) - p.start;
    if (p.kind === 'walk') pathLength += span > 0 ? p.cumLength[p.cumLength.length - 1] * (visible / span) : 0;
    else if (visible > 0) {
      stopTime += visible;
      pauses.push({ zone: p.zone, start: p.start, end: Math.min(p.end, T), position: p.points[0] });
    }
  }

  return {
    times,
    positions,
    zones,
    gaze,
    duration: T,
    scheme: `prawda co ${cfg.dt} s`,
    config: cfg,
    pieces,
    truth: { visits: clipped, pauses, timeInZone, timeShares, visitCount, pathLength, stopTime, chain: chainTruth(cfg.chain) },
  };
}

// ───────────────────────────── próbkowanie ─────────────────────────────

/** Ślad z próbek w podanych chwilach (rosnąco); strefa z geometrii, wzrok z najbliższego gęstego zapisu. */
function trackAt(traj: TrueTrajectory, times: Float64Array, scheme: string): Track {
  const positions: Vec3[] = new Array(times.length);
  const zones: (ZoneId | null)[] = new Array(times.length);
  const gaze: Vec3[] = new Array(times.length);
  const dt = traj.config.dt;
  const last = traj.gaze.length - 1;
  for (let i = 0; i < times.length; i++) {
    const p = truePositionAt(traj, times[i]);
    positions[i] = p;
    const z = zoneIndexAt(p);
    zones[i] = z < 0 ? null : ZONE_IDS[z];
    gaze[i] = traj.gaze[Math.min(last, Math.round(times[i] / dt))];
  }
  return { times, positions, zones, gaze, duration: traj.duration, scheme };
}

export interface IntervalSamplingOptions {
  /** Odstęp między próbkami (s). */
  interval: number;
  /** Chwila pierwszej próbki (s). Domyślnie 0. */
  phase?: number;
  /**
   * Drżenie zegara: odchylenie standardowe (s) przesunięcia każdej próbki względem planu (rozkład normalny).
   * Próbka jest robiona i opisana w chwili faktycznej. Wymaga rng. Domyślnie 0.
   */
  clockJitterSd?: number;
}

/**
 * Zapis co stały czas: chwile = faza + numer × odstęp (dopóki nie minie koniec sesji),
 * każda przesunięta o losowe drżenie zegara; chwile poza sesją są przycinane do 0…duration.
 */
export function sampleEveryInterval(traj: TrueTrajectory, options: IntervalSamplingOptions, rng?: Rng): Track {
  checkPositive('odstęp próbkowania', options.interval);
  const phase = options.phase ?? 0;
  const jitter = options.clockJitterSd ?? 0;
  if (jitter > 0 && !rng) throw new Error('Ruch: drżenie zegara wymaga generatora Rng');
  const list: number[] = [];
  for (let k = 0; ; k++) {
    const planned = phase + k * options.interval;
    if (planned > traj.duration + 1e-9) break;
    const actual = jitter > 0 && rng ? rng.normal(planned, jitter) : planned;
    list.push(Math.min(traj.duration, Math.max(0, actual)));
  }
  list.sort((a, b) => a - b);
  const scheme = jitter > 0 ? `co ${options.interval} s, drżenie ${jitter} s` : `co ${options.interval} s`;
  return trackAt(traj, Float64Array.from(list), scheme);
}

export interface FrameSamplingOptions {
  /** Klasa sprzętu: 0 = słaby, 1 = średni, 2 = mocny. */
  hardware: HardwareIndex;
  /**
   * Obciążenie: 'zone' = stałe obciążenie strefy z defaults.ts; albo pole obciążenia (np. renderLoadField()).
   * czas klatki = 12,5 ms × obciążenie × mnożnik sprzętu × losowy czynnik.
   */
  load?: 'zone' | ScalarField;
  /** Rozrzut czasu klatki: odchylenie w skali logarytmicznej (losowy czynnik ma średnią dokładnie 1). Domyślnie 0,2. */
  frameSdLog?: number;
  /** Zapisuj co n-tą klatkę. Domyślnie 1 (każdą). */
  framesPerSample?: number;
}

/**
 * Zapis co klatkę: następna chwila = obecna + czas klatki, a czas klatki zależy od strefy (i sprzętu).
 * Szybki sprzęt i lekkie strefy dają WIĘCEJ próbek — obciążenie ukryte w samym schemacie (lekcja 5.15).
 * Losowy czynnik = e^(σ × z − σ²/2) dla z z dzwonu: średnio dokładnie 1, zawsze dodatni.
 */
export function sampleEveryFrame(traj: TrueTrajectory, options: FrameSamplingOptions, rng: Rng): Track {
  const factor = FRAME_FACTOR[options.hardware];
  if (factor === undefined) throw new Error(`Ruch: nieznana klasa sprzętu ${options.hardware}`);
  const sdLog = options.frameSdLog ?? 0.2;
  const every = options.framesPerSample ?? 1;
  if (!Number.isInteger(every) || every < 1) throw new Error(`Ruch: co ile klatek — liczba całkowita ≥ 1, dostałem ${every}`);
  const load = options.load ?? 'zone';
  const list: number[] = [];
  let t = 0;
  for (let frame = 0; t <= traj.duration; frame++) {
    if (frame % every === 0) list.push(t);
    const zoneLoad =
      load === 'zone' ? ZONES[zoneIndexOf(trueZoneAt(traj, t))].load : Math.max(0.05, load(truePositionAt(traj, t)));
    const noise = sdLog > 0 ? Math.exp(sdLog * rng.normal() - (sdLog * sdLog) / 2) : 1;
    t += (BASE_FRAME_MS * zoneLoad * factor * noise) / 1000;
  }
  return trackAt(traj, Float64Array.from(list), `co ${every === 1 ? '' : `${every}. `}klatkę, sprzęt ${options.hardware}`);
}

export interface MovementSamplingOptions {
  /** Zapisz, gdy awatar oddalił się od ostatniego zapisu o co najmniej tyle metrów. */
  minDistance: number;
  /** Jak często klient sprawdza położenie (s). Domyślnie krok gęstego zapisu. */
  checkInterval?: number;
  /** „Bicie serca": zapisz także wtedy, gdy od ostatniego zapisu minęło tyle sekund. Domyślnie nigdy. */
  heartbeat?: number;
}

/**
 * Zapis przy zmianie (z progiem ruchu): pierwsza próbka zawsze; potem klient co checkInterval sprawdza
 * położenie i zapisuje je, gdy odległość od ostatniego zapisu ≥ minDistance albo minął czas heartbeat.
 * Na postojach nie powstaje żadna próbka (chyba że bije serce) — odstępy są nierówne.
 */
export function sampleOnMovement(traj: TrueTrajectory, options: MovementSamplingOptions): Track {
  if (!(options.minDistance >= 0)) throw new Error(`Ruch: próg ruchu musi być nieujemny, dostałem ${options.minDistance}`);
  const step = options.checkInterval ?? traj.config.dt;
  checkPositive('odstęp sprawdzania', step);
  const heartbeat = options.heartbeat ?? Infinity;
  const list: number[] = [0];
  let last = truePositionAt(traj, 0);
  let lastT = 0;
  for (let k = 1; k * step <= traj.duration + 1e-9; k++) {
    const t = Math.min(traj.duration, k * step);
    const p = truePositionAt(traj, t);
    if (vecDistance(p, last) >= options.minDistance || t - lastT >= heartbeat) {
      list.push(t);
      last = p;
      lastT = t;
    }
  }
  return trackAt(traj, Float64Array.from(list), `przy ruchu o ${options.minDistance} m`);
}

// ───────────────────────────── miary trajektorii ─────────────────────────────

/** Długość drogi = suma odległości w linii prostej między kolejnymi próbkami. Rzadkie próbki ścinają zakręty. */
export function trackPathLength(track: Track): number {
  let total = 0;
  for (let i = 1; i < track.positions.length; i++) total += vecDistance(track.positions[i - 1], track.positions[i]);
  return total;
}

/** Prędkość na każdym odcinku = odległość / czas między próbkami (m/s); odcinek o zerowym czasie daje NaN. */
export function trackSegmentSpeeds(track: Track): Float64Array {
  const n = track.positions.length;
  const out = new Float64Array(Math.max(0, n - 1));
  for (let i = 1; i < n; i++) {
    const dt = track.times[i] - track.times[i - 1];
    out[i - 1] = dt > 0 ? vecDistance(track.positions[i - 1], track.positions[i]) / dt : NaN;
  }
  return out;
}

/** Średnia prędkość = długość drogi / czas od pierwszej do ostatniej próbki (NaN, gdy próbek < 2). */
export function trackMeanSpeed(track: Track): number {
  const n = track.times.length;
  if (n < 2) return NaN;
  const span = track.times[n - 1] - track.times[0];
  return span > 0 ? trackPathLength(track) / span : NaN;
}

/**
 * Krętość (tortuosity) = długość drogi / odległość w linii prostej od początku do końca (1 = prosto).
 * Bez `windowSeconds`: dla całego śladu (dla sesji, która wraca w pobliże startu, wychodzi bardzo dużo).
 * Z `windowSeconds`: ślad dzielimy na kolejne okna po tyle sekund (licząc od pierwszej próbki),
 * w każdym oknie z co najmniej dwiema próbkami i niezerową odległością prostą liczymy krętość,
 * wynik = średnia z okien. Odcinki łączące sąsiednie okna nie są liczone. NaN, gdy nie ma czego liczyć.
 */
export function trackTortuosity(track: Track, windowSeconds?: number): number {
  const n = track.positions.length;
  if (n < 2) return NaN;
  const ratio = (from: number, to: number): number => {
    let path = 0;
    for (let i = from + 1; i <= to; i++) path += vecDistance(track.positions[i - 1], track.positions[i]);
    const straight = vecDistance(track.positions[from], track.positions[to]);
    return straight > 1e-9 ? path / straight : NaN;
  };
  if (windowSeconds === undefined) return ratio(0, n - 1);
  checkPositive('okno krętości', windowSeconds);
  const t0 = track.times[0];
  let sum = 0;
  let count = 0;
  let from = 0;
  for (let i = 1; i <= n; i++) {
    const sameWindow = i < n && Math.floor((track.times[i] - t0) / windowSeconds) === Math.floor((track.times[from] - t0) / windowSeconds);
    if (sameWindow) continue;
    if (i - 1 > from) {
      const r = ratio(from, i - 1);
      if (!Number.isNaN(r)) {
        sum += r;
        count++;
      }
    }
    from = i;
  }
  return count > 0 ? sum / count : NaN;
}

/**
 * Czas postoju = suma czasów tych odcinków między próbkami, na których prędkość była mniejsza niż próg
 * (domyślnie 0,2 m/s). Z rzadkich próbek krótkie postoje giną (odcinek łączy postój z marszem).
 */
export function trackStopTime(track: Track, speedThreshold = 0.2): number {
  let total = 0;
  for (let i = 1; i < track.positions.length; i++) {
    const dt = track.times[i] - track.times[i - 1];
    if (dt <= 0) continue;
    if (vecDistance(track.positions[i - 1], track.positions[i]) / dt < speedThreshold) total += dt;
  }
  return total;
}

/** Czas w strefach z próbek. */
export interface ZoneTimes {
  /** Sekundy w każdej strefie. */
  seconds: Record<ZoneId, number>;
  /** Udziały (sumują się do 1 razem z `outsideShare`). */
  shares: Record<ZoneId, number>;
  /** Udział przypisany próbkom poza Stacją. */
  outsideShare: number;
}

/**
 * Czas w strefach na dwa sposoby (lekcja 5.15):
 *  'timeWeighted' — ważony czasem: każda próbka „trwa" do następnej (ostatnia do końca obserwacji),
 *                   czas w strefie = suma tych odcinków czasu. Czas przed pierwszą próbką nie jest liczony.
 *  'perSample'    — po próbkach: udział strefy = liczba próbek w strefie / liczba wszystkich próbek,
 *                   sekundy = udział × czas od pierwszej próbki do końca obserwacji.
 * Przy stałym odstępie oba sposoby prawie się zgadzają; przy zapisie co klatkę „po próbkach" zaniża
 * czas w ciężkich strefach (tam klatki są dłuższe, więc próbek mniej).
 */
export function trackTimeInZones(track: Track, method: 'timeWeighted' | 'perSample' = 'timeWeighted'): ZoneTimes {
  const seconds = emptyRecord();
  const shares = emptyRecord();
  const n = track.times.length;
  if (n === 0) return { seconds, shares, outsideShare: 0 };
  const observed = track.duration - track.times[0];
  let outside = 0;
  if (method === 'timeWeighted') {
    for (let i = 0; i < n; i++) {
      const hold = (i < n - 1 ? track.times[i + 1] : track.duration) - track.times[i];
      const z = track.zones[i];
      if (z) seconds[z] += hold;
      else outside += hold;
    }
    const total = observed > 0 ? observed : 0;
    for (const id of ZONE_IDS) shares[id] = total > 0 ? seconds[id] / total : 0;
    return { seconds, shares, outsideShare: total > 0 ? outside / total : 0 };
  }
  for (let i = 0; i < n; i++) {
    const z = track.zones[i];
    if (z) shares[z] += 1 / n;
    else outside += 1 / n;
  }
  for (const id of ZONE_IDS) seconds[id] = shares[id] * observed;
  return { seconds, shares, outsideShare: outside };
}

/**
 * Wizyty widoczne w próbkach: kolejne próbki w tej samej strefie tworzą jedną wizytę;
 * wejście = chwila pierwszej próbki wizyty, wyjście = chwila pierwszej próbki następnej wizyty
 * (dla ostatniej — koniec obserwacji). Próbki poza Stacją przerywają wizytę i same wizytą nie są.
 */
export function trackZoneVisits(track: Track): ZoneVisit[] {
  const visits: ZoneVisit[] = [];
  let current: ZoneVisit | null = null;
  for (let i = 0; i < track.times.length; i++) {
    const z = track.zones[i];
    if (current && z === current.zone) continue;
    if (current) {
      current.exit = track.times[i];
      visits.push(current);
      current = null;
    }
    if (z) current = { zone: z, enter: track.times[i], exit: track.duration };
  }
  if (current) visits.push(current);
  return visits;
}

/** Liczba wizyt w każdej strefie (według trackZoneVisits). Rzadkie próbki gubią krótkie wizyty. */
export function trackVisitCounts(track: Track): Record<ZoneId, number> {
  const out = emptyRecord();
  for (const v of trackZoneVisits(track)) out[v.zone]++;
  return out;
}

/** Przejście odcinka prostego przez ścianę albo poza Stację. */
export interface WallCrossing {
  /** Numer odcinka (od próbki `segment` do `segment + 1`); w segmentWallCrossings zawsze 0. */
  segment: number;
  /** 'wall' — z jednej strefy do drugiej poza drzwiami; 'outside' — odcinek wychodzi poza Stację. */
  kind: 'wall' | 'outside';
  /** Punkt przejścia (dla 'outside' — miejsce wyjścia ze Stacji). */
  point: Vec3;
  /** Strefa przed przejściem i po nim (null = poza Stacją). */
  from: ZoneId | null;
  to: ZoneId | null;
}

/**
 * Przejścia odcinka prostego a→b przez ściany. Algorytm (dokładny, bez kroków):
 *   1. Dla każdej strefy wyznacz, jaki kawałek odcinka leży w jej pudełku (przycinanie odcinka
 *      do pudełka: na każdej osi kawałek, w którym współrzędna mieści się w zakresie; część wspólna trzech osi).
 *   2. Ułóż kawałki wzdłuż odcinka. Luka między kawałkami = odcinek wychodzi poza Stację ('outside').
 *      Styk dwóch kawałków różnych stref = przejście ze strefy do strefy: dozwolone tylko przez drzwi
 *      tych dwóch stref; inaczej 'wall'.
 * Kawałki o zerowej długości (muśnięcie krawędzi) pomijamy.
 */
export function segmentWallCrossings(a: Vec3, b: Vec3): WallCrossing[] {
  const pieces: Array<{ zone: number; t0: number; t1: number }> = [];
  for (let z = 0; z < ZONE_IDS.length; z++) {
    const box = zoneBox(ZONE_IDS[z]);
    let t0 = 0;
    let t1 = 1;
    for (let k = 0; k < 3 && t0 <= t1; k++) {
      const d = b[k] - a[k];
      if (Math.abs(d) < 1e-15) {
        if (a[k] < box.min[k] || a[k] > box.max[k]) t0 = 2; // poza zakresem na tej osi: brak części wspólnej
        continue;
      }
      let enter = (box.min[k] - a[k]) / d;
      let leave = (box.max[k] - a[k]) / d;
      if (enter > leave) [enter, leave] = [leave, enter];
      t0 = Math.max(t0, enter);
      t1 = Math.min(t1, leave);
    }
    if (t1 - t0 > 1e-12) pieces.push({ zone: z, t0, t1 });
  }
  pieces.sort((x, y) => x.t0 - y.t0 || x.t1 - y.t1);
  const at = (t: number): Vec3 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
  const out: WallCrossing[] = [];
  let cursor = 0;
  let prev = -1;
  for (const piece of pieces) {
    if (piece.t1 <= cursor + 1e-12) continue;
    if (piece.t0 > cursor + 1e-9) {
      out.push({ segment: 0, kind: 'outside', point: at(cursor), from: prev < 0 ? null : ZONE_IDS[prev], to: ZONE_IDS[piece.zone] });
    } else if (prev >= 0 && prev !== piece.zone) {
      const door = doorBetween(ZONE_IDS[prev], ZONE_IDS[piece.zone]);
      const point = at(piece.t0);
      if (!door || !isInDoorway(door, point, 1e-6)) out.push({ segment: 0, kind: 'wall', point, from: ZONE_IDS[prev], to: ZONE_IDS[piece.zone] });
    }
    prev = piece.zone;
    cursor = Math.max(cursor, piece.t1);
  }
  if (cursor < 1 - 1e-9) out.push({ segment: 0, kind: 'outside', point: at(cursor), from: prev < 0 ? null : ZONE_IDS[prev], to: null });
  return out;
}

/**
 * Przejścia przez ściany po interpolacji liniowej (lekcja 5.14): między każdą parą kolejnych próbek
 * rysujemy odcinek prosty i sprawdzamy segmentWallCrossings. Odcinek z oboma końcami w tej samej strefie
 * pomijamy od razu — strefa jest prostopadłościanem, więc taki odcinek cały leży w środku.
 */
export function trackWallCrossings(track: Track): WallCrossing[] {
  const out: WallCrossing[] = [];
  for (let i = 1; i < track.positions.length; i++) {
    const a = track.positions[i - 1];
    const b = track.positions[i];
    const za = zoneIndexAt(a);
    if (za >= 0 && za === zoneIndexAt(b)) continue;
    for (const c of segmentWallCrossings(a, b)) out.push({ ...c, segment: i - 1 });
  }
  return out;
}
