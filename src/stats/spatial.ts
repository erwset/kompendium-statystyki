/**
 * Statystyka przestrzeni 3D (część 12 planu, tabela 8.H, lekcje 5.17–5.19): mapy gęstości z normalizacją, ich niepewność
 * i porównanie, skupianie punktów z poprawką brzegową, autokorelacja i efektywna liczebność, problem zmiennej jednostki,
 * miary trajektorii niezależne od kroku zapisu, podobieństwo tras, przepływy między strefami i czasy przebywania.
 * Punkty to tablice współrzędnych [x, y] albo [x, y, z]. Moduł nie zna Stacji: pudełko, siatkę i strefy podaje lekcja
 * (np. z src/world/space.ts: STATION_BOX, zoneBox).
 *
 * SPIS FUNKCJI
 *   Siatka komórek (wokseli)
 *     makeGrid(box, cellSize, offset?)           regularna siatka sześciennych komórek nad pudełkiem (przesunięcie = lekcja 5.18)
 *     cellIndexOf(grid, point)                   numer komórki z punktem (−1 poza siatką)
 *     cellCoords(grid, index) / cellCenter(grid, index)  numery wzdłuż osi / środek komórki
 *     cellVolumesInBox(grid, box)                jaka objętość każdej komórki leży w pudełku (komórki brzegowe są „przycięte")
 *     gridNeighbors(grid, index)                 sąsiedzi przez ściankę (4 w 2D, 6 w 3D)
 *     countPointsInGrid(grid, points, weights?)  liczba (albo suma wag, np. sekund) punktów w każdej komórce
 *   Mapy gęstości (12.2)
 *     sessionMaps(sessions, grid, weights?)      osobna mapa dla każdej sesji (liczby próbek albo sekundy w komórce)
 *     densityMap(maps, options?)                 mapa łączna: suma / na sesję / każda sesja waży tyle samo / odsetek sesji; z limitem na sesję
 *     sessionDominance(maps)                     w każdej komórce: udział największej sesji i liczba sesji z wkładem
 *     exposureRateMap(events, exposure, options?) zdarzenia w komórce / czas spędzony w komórce, z przedziałem Poissona
 *     smoothMap(grid, values, radius)            wygładzenie: średnia z komórek w kostce o promieniu `radius` komórek
 *   Niepewność i porównanie map (12.3, 12.4)
 *     bootstrapDensityMap(maps, options)         bootstrap po SESJACH: błąd, przedział i odsetek map nad progiem dla każdej komórki
 *     gridClusters(grid, values, threshold)      skupiska sąsiadujących komórek z |wartość| ≥ próg i tym samym znakiem
 *     compareDensityMaps(before, after, options) różnica i iloraz map; test permutacyjny po sesjach z poprawką „maksimum" i skupiskową
 *   Skupianie punktów (12.7, 8.H)
 *     regionIntensities(regions, level?)         intensywność na jednostkę objętości i na jednostkę ekspozycji, z przedziałami
 *     quadratChiSquare(counts, cellVolumes?)     zgodność liczebności w komórkach z rozsianiem losowym (chi² Pearsona, nierówne komórki)
 *     clarkEvansCorrected(points, box, options?) Clark–Evans z poprawką brzegową (Donnelly w 2D, pas brzegowy w 2D/3D)
 *     ripleyKCorrected(points, box, radii, options?) K i L Ripleya z poprawką brzegową (translacyjna / brzegowa) i kopertą symulacyjną
 *   Autokorelacja i efektywna liczebność (5.19)
 *     gridAdjacencyWeights(grid, cells?)         macierz sąsiedztwa komórek (do moransI z htest-spatial)
 *     spatialCorrelogram(points, values, edges)  I Morana w kolejnych pierścieniach odległości: jak szybko zanika podobieństwo
 *     exponentialCorrelation(range)              funkcja korelacji e^(−odległość / zasięg)
 *     effectiveSampleSizeForMean(points, corr)   ile niezależnych punktów „wart" jest zbiór: n² / suma korelacji wszystkich par
 *     effectiveSampleSizeMoran(n, I)             przybliżenie z I Morana: n × (1 − I) / (1 + I)
 *   Problem zmiennej jednostki (5.18)
 *     gridSensitivity(points, box, cellSizes, offsets) ta sama chmura w różnych siatkach: najgorętsza komórka, rozproszenie
 *   Trajektorie (12.5, 5.14)
 *     resampleTrackByTime(times, positions, step)       przepróbkowanie do stałego kroku czasu (interpolacja liniowa)
 *     resampleTrackByDistance(positions, spacing)       punkty co stałą odległość wzdłuż drogi
 *     trackSummaryAtStep(times, positions, step, stopSpeed) miary policzone po sprowadzeniu do WSPÓLNEGO kroku (porównywalne między buildami)
 *     discreteFrechet(a, b)                      dyskretna odległość Frécheta („najkrótsza smycz" między dwiema trasami)
 *     dynamicTimeWarping(a, b)                   DTW: suma odległości przy najlepszym dopasowaniu punktów w czasie
 *   Przepływy między strefami (12.6)
 *     zoneVisitsFromSamples(times, zones, endTime) kolejne wizyty w strefach z flagą „urwana końcem sesji"
 *     transitionTable(sequences, labels)         tabela przejść między strefami (liczby i odsetki w wierszach) + zakończenia sesji
 *     dwellTimeData(visitsBySession, zone)       czasy przebywania w strefie jako dane z cenzurowaniem (do survival.ts)
 *     dwellTimeSummary(visitsBySession, zone, level?) mediana czasu w strefie: naiwna i Kaplana–Meiera z przedziałem
 *
 * KONWENCJE I RÓŻNICE:
 *   - Komórka zawiera swoją dolną ściankę, a górnej nie; punkt dokładnie na górnej granicy pudełka należy do ostatniej komórki.
 *   - Mapy sesji porównujemy przez UDZIAŁY (każda sesja sumuje się do 1), żeby długa sesja nie ważyła więcej niż krótka.
 *   - Wartości p z permutacji: (liczba co najmniej tak skrajnych + 1) / (permutacje + 1).
 *   - K Ripleya: estymator z λ² = n(n − 1) / objętość² (jak spatstat Kest z poprawką 'translate'; 'border' — wersja „border" spatstat
 *     z λ = n / objętość). scipy tego nie ma; wzorce z niezależnego rachunku numpy (generate_spatial.py).
 *   - Clark–Evans 'border': punkty odniesienia to tylko te dalej od ściany niż pas (domyślnie 2 × oczekiwana odległość);
 *     sąsiadów szukamy wśród wszystkich. Oczekiwana średnia i błąd ze wzorów dla losowego rozsiania przy λ = n / objętość.
 *   - DTW: odległość euklidesowa punktów, krok (1,0), (0,1), (1,1), bez okna; Fréchet: algorytm Eitera–Mannili.
 *   - effectiveSampleSizeMoran to przybliżenie (jak dla szeregu AR(1)), nie dokładny wzór.
 */

import { chi2Sf } from './dist';
import { median } from './describe';
import { bootstrapInterval, rateCI } from './estimate';
import { makeResult, emptyResult, pValueNormal, step, type Alternative, type TestResult } from './htest-core';
import { nearestNeighborDistances } from './htest-spatial';
import { logGamma } from './special';
import type { Rng } from './rng';
import { survivalQuantile } from './survival';

type Point = ArrayLike<number>;
type Points = readonly Point[];

export interface Box {
  min: ArrayLike<number>;
  max: ArrayLike<number>;
}

function distance(a: Point, b: Point): number {
  let s = 0;
  for (let d = 0; d < a.length; d++) s += (a[d] - b[d]) ** 2;
  return Math.sqrt(s);
}

function boxDimension(box: Box, where: string): number {
  const dim = box.min.length;
  if ((dim !== 2 && dim !== 3) || box.max.length !== dim) throw new Error(`${where}: pudełko musi mieć 2 albo 3 wymiary`);
  for (let d = 0; d < dim; d++) if (!(box.max[d] > box.min[d])) throw new Error(`${where}: pudełko musi mieć dodatnie wymiary`);
  return dim;
}

function boxVolume(box: Box): number {
  let v = 1;
  for (let d = 0; d < box.min.length; d++) v *= box.max[d] - box.min[d];
  return v;
}

/** Objętość kuli o promieniu 1: π w 2D (pole koła), 4π/3 w 3D. */
function unitBall(dim: number): number {
  return dim === 2 ? Math.PI : (4 * Math.PI) / 3;
}

// ═════════════════════════════ siatka komórek ═════════════════════════════

export interface Grid {
  dim: number;
  /** Narożnik komórki numer 0 (najmniejsze współrzędne). */
  origin: number[];
  cellSize: number;
  /** Liczba komórek wzdłuż każdej osi. */
  shape: number[];
  cellCount: number;
  /** Pudełko, nad którym zbudowano siatkę. */
  box: { min: number[]; max: number[] };
}

/**
 * Regularna siatka komórek o boku `cellSize` nad pudełkiem.
 *   początek siatki = dolny narożnik pudełka − przesunięcie  (przesunięcie z [0, bok) — przesuwa wszystkie granice komórek),
 *   komórek wzdłuż osi = zaokrąglenie w górę ((górna granica pudełka − początek) / bok).
 * Komórki przy brzegu mogą wystawać poza pudełko — ich część wewnątrz podaje cellVolumesInBox.
 */
export function makeGrid(box: Box, cellSize: number, offset: number | ArrayLike<number> = 0): Grid {
  const dim = boxDimension(box, 'makeGrid');
  if (!(cellSize > 0)) throw new Error('makeGrid: bok komórki musi być dodatni');
  const origin: number[] = [];
  const shape: number[] = [];
  for (let d = 0; d < dim; d++) {
    const shift = typeof offset === 'number' ? offset : offset[d];
    if (!(shift >= 0 && shift < cellSize)) throw new Error('makeGrid: przesunięcie musi leżeć w [0, bok komórki)');
    origin.push(box.min[d] - shift);
    // drobna tolerancja: 10 / 2 = 5 komórek, a nie 6 przez błąd zaokrąglenia
    shape.push(Math.max(1, Math.ceil((box.max[d] - origin[d]) / cellSize - 1e-9)));
  }
  return { dim, origin, cellSize, shape, cellCount: shape.reduce((a, b) => a * b, 1), box: { min: Array.from(box.min), max: Array.from(box.max) } };
}

/** Numer komórki = kx + nx × (ky + ny × kz), gdzie k = część całkowita((współrzędna − początek) / bok). −1 poza siatką. */
export function cellIndexOf(grid: Grid, point: Point): number {
  let index = 0;
  let stride = 1;
  for (let d = 0; d < grid.dim; d++) {
    let k = Math.floor((point[d] - grid.origin[d]) / grid.cellSize);
    // punkt dokładnie na górnej granicy pudełka liczymy do ostatniej komórki
    if (k === grid.shape[d] && point[d] <= grid.box.max[d]) k = grid.shape[d] - 1;
    if (!(k >= 0 && k < grid.shape[d])) return -1;
    index += k * stride;
    stride *= grid.shape[d];
  }
  return index;
}

/** Numery komórki wzdłuż osi [kx, ky(, kz)]. */
export function cellCoords(grid: Grid, index: number): number[] {
  const out: number[] = [];
  let rest = index;
  for (let d = 0; d < grid.dim; d++) {
    out.push(rest % grid.shape[d]);
    rest = Math.floor(rest / grid.shape[d]);
  }
  return out;
}

/** Środek komórki = początek + (numer + ½) × bok. */
export function cellCenter(grid: Grid, index: number): number[] {
  return cellCoords(grid, index).map((k, d) => grid.origin[d] + (k + 0.5) * grid.cellSize);
}

/** Objętość części każdej komórki leżącej w pudełku = iloczyn po osiach długości wspólnego odcinka. */
export function cellVolumesInBox(grid: Grid, box: Box = grid.box): Float64Array {
  const out = new Float64Array(grid.cellCount);
  for (let c = 0; c < grid.cellCount; c++) {
    const k = cellCoords(grid, c);
    let v = 1;
    for (let d = 0; d < grid.dim; d++) {
      const lo = grid.origin[d] + k[d] * grid.cellSize;
      const hi = lo + grid.cellSize;
      v *= Math.max(0, Math.min(hi, box.max[d]) - Math.max(lo, box.min[d]));
    }
    out[c] = v;
  }
  return out;
}

/** Sąsiedzi komórki przez wspólną ściankę (bez przekątnych). */
export function gridNeighbors(grid: Grid, index: number): number[] {
  const k = cellCoords(grid, index);
  const out: number[] = [];
  let stride = 1;
  for (let d = 0; d < grid.dim; d++) {
    if (k[d] > 0) out.push(index - stride);
    if (k[d] < grid.shape[d] - 1) out.push(index + stride);
    stride *= grid.shape[d];
  }
  return out;
}

/** Liczba punktów (albo suma ich wag, np. sekund między próbkami) w każdej komórce. Punkty poza siatką pomijamy. */
export function countPointsInGrid(grid: Grid, points: Points, weights?: ArrayLike<number>): Float64Array {
  if (weights && weights.length !== points.length) throw new Error('countPointsInGrid: wagi i punkty mają różne długości');
  const out = new Float64Array(grid.cellCount);
  for (let i = 0; i < points.length; i++) {
    const c = cellIndexOf(grid, points[i]);
    if (c >= 0) out[c] += weights ? weights[i] : 1;
  }
  return out;
}

// ═════════════════════════════ mapy gęstości ═════════════════════════════

/** Osobna mapa dla każdej sesji: liczba próbek (albo suma wag — np. sekund) w każdej komórce. */
export function sessionMaps(sessions: readonly Points[], grid: Grid, weights?: readonly ArrayLike<number>[]): Float64Array[] {
  if (weights && weights.length !== sessions.length) throw new Error('sessionMaps: wag musi być tyle, ile sesji');
  return sessions.map((points, s) => countPointsInGrid(grid, points, weights ? weights[s] : undefined));
}

/**
 * Sposób łączenia map sesji:
 *   'total'         — suma po sesjach (surowa mapa: długa sesja waży najwięcej),
 *   'perSession'    — suma / liczba sesji (średnio na sesję),
 *   'equalSessions' — każdą sesję najpierw zamieniamy na udziały (dzielimy przez jej sumę), potem średnia: każda sesja waży tyle samo,
 *   'presence'      — odsetek sesji, które w ogóle zajrzały do komórki.
 */
export type DensityNormalization = 'total' | 'perSession' | 'equalSessions' | 'presence';

export interface DensityMapOptions {
  normalization?: DensityNormalization;
  /** Limit wkładu jednej sesji w jedną komórkę (przed łączeniem): wkład = min(wkład, limit). Ogranicza dominację jednej sesji. */
  capPerSession?: number;
}

/** Mapa łączna z map sesji (patrz DensityNormalization). Sesje o sumie 0 pomijamy w 'equalSessions'. */
export function densityMap(maps: readonly ArrayLike<number>[], options: DensityMapOptions = {}): Float64Array {
  const normalization = options.normalization ?? 'perSession';
  const cap = options.capPerSession ?? Infinity;
  if (!(cap > 0)) throw new Error('densityMap: limit na sesję musi być dodatni');
  const cells = maps.length ? maps[0].length : 0;
  const out = new Float64Array(cells);
  if (maps.length === 0) return out;
  let used = 0;
  for (const m of maps) {
    if (m.length !== cells) throw new Error('densityMap: wszystkie mapy muszą mieć te same komórki');
    if (normalization === 'presence') {
      for (let c = 0; c < cells; c++) if (m[c] > 0) out[c] += 1;
      used++;
      continue;
    }
    let total = 0;
    for (let c = 0; c < cells; c++) total += Math.min(m[c], cap);
    if (normalization === 'equalSessions') {
      if (total <= 0) continue;
      for (let c = 0; c < cells; c++) out[c] += Math.min(m[c], cap) / total;
    } else {
      for (let c = 0; c < cells; c++) out[c] += Math.min(m[c], cap);
    }
    used++;
  }
  if (normalization !== 'total' && used > 0) for (let c = 0; c < cells; c++) out[c] /= used;
  return out;
}

export interface SessionDominance {
  /** Udział największej pojedynczej sesji w sumie komórki (NaN dla pustej komórki). */
  topShare: Float64Array;
  /** Numer sesji o największym wkładzie (−1 dla pustej komórki). */
  topSession: Int32Array;
  /** Ile sesji ma w komórce niezerowy wkład. */
  contributors: Int32Array;
}

/** Czy komórka „gorąca", bo była tam jedna długa sesja? topShare blisko 1 = tak. */
export function sessionDominance(maps: readonly ArrayLike<number>[]): SessionDominance {
  const cells = maps.length ? maps[0].length : 0;
  const total = new Float64Array(cells);
  const best = new Float64Array(cells);
  const topSession = new Int32Array(cells).fill(-1);
  const contributors = new Int32Array(cells);
  maps.forEach((m, s) => {
    for (let c = 0; c < cells; c++) {
      if (m[c] <= 0) continue;
      total[c] += m[c];
      contributors[c]++;
      if (m[c] > best[c]) {
        best[c] = m[c];
        topSession[c] = s;
      }
    }
  });
  const topShare = new Float64Array(cells);
  for (let c = 0; c < cells; c++) topShare[c] = total[c] > 0 ? best[c] / total[c] : NaN;
  return { topShare, topSession, contributors };
}

export interface ExposureRateMap {
  /** Tempo = zdarzenia / ekspozycja (NaN, gdy ekspozycja poniżej minimum). */
  rate: Float64Array;
  lower: Float64Array;
  upper: Float64Array;
  level: number;
}

/**
 * Mapa tempa zdarzeń na jednostkę ekspozycji (12.2, 12.7):
 *   tempo w komórce = zdarzenia w komórce / czas spędzony w komórce,
 *   przedział — dokładny Poissona (rateCI z estimate.ts). Komórki z ekspozycją < minExposure dostają NaN
 *   (tempo z 2 sekund obecności to szum, nie informacja).
 */
export function exposureRateMap(
  events: ArrayLike<number>, exposure: ArrayLike<number>, options: { level?: number; minExposure?: number } = {},
): ExposureRateMap {
  if (events.length !== exposure.length) throw new Error('exposureRateMap: mapy zdarzeń i ekspozycji mają różne długości');
  const level = options.level ?? 0.95;
  const minExposure = options.minExposure ?? 0;
  const n = events.length;
  const rate = new Float64Array(n).fill(NaN);
  const lower = new Float64Array(n).fill(NaN);
  const upper = new Float64Array(n).fill(NaN);
  for (let c = 0; c < n; c++) {
    if (!(exposure[c] > 0) || exposure[c] < minExposure) continue;
    const ci = rateCI(events[c], exposure[c], level);
    rate[c] = ci.estimate;
    lower[c] = ci.lower;
    upper[c] = ci.upper;
  }
  return { rate, lower, upper, level };
}

/**
 * Wygładzanie mapy: wartość komórki = średnia wartości komórek w kostce (2 × promień + 1) komórek wokół niej
 * (przy brzegu — tylko tych, które istnieją). Promień 0 = bez zmian.
 */
export function smoothMap(grid: Grid, values: ArrayLike<number>, radius: number): Float64Array {
  if (values.length !== grid.cellCount) throw new Error('smoothMap: mapa nie pasuje do siatki');
  if (!Number.isInteger(radius) || radius < 0) throw new Error('smoothMap: promień musi być nieujemną liczbą całkowitą');
  const out = new Float64Array(grid.cellCount);
  for (let c = 0; c < grid.cellCount; c++) {
    const k = cellCoords(grid, c);
    let sum = 0;
    let count = 0;
    const visit = (d: number, index: number, stride: number): void => {
      if (d === grid.dim) {
        sum += values[index];
        count++;
        return;
      }
      for (let o = -radius; o <= radius; o++) {
        const kk = k[d] + o;
        if (kk < 0 || kk >= grid.shape[d]) continue;
        visit(d + 1, index + kk * stride, stride * grid.shape[d]);
      }
    };
    visit(0, 0, 1);
    out[c] = sum / count;
  }
  return out;
}

// ═════════════════════════════ niepewność mapy ═════════════════════════════

export interface BootstrapMapOptions extends DensityMapOptions {
  rng: Rng;
  /** Liczba losowań (domyślnie 500). */
  resamples?: number;
  level?: number;
  /** Jeśli podany: odsetek map bootstrapowych, w których komórka przekracza ten próg. */
  threshold?: number;
}

export interface BootstrapMap {
  /** Mapa z danych (densityMap). */
  estimate: Float64Array;
  /** Odchylenie standardowe map bootstrapowych w każdej komórce. */
  standardError: Float64Array;
  /** Błąd względny = błąd / wartość (NaN dla pustych komórek): duży = obraz w tym miejscu to szum. */
  relativeError: Float64Array;
  lower: Float64Array;
  upper: Float64Array;
  /** Odsetek map bootstrapowych z wartością > próg (puste, gdy nie podano progu). */
  exceedance: Float64Array;
  level: number;
  resamples: number;
}

/**
 * Niepewność mapy przez bootstrap po SESJACH (12.3):
 *   1. losujemy ze zwracaniem tyle sesji, ile jest (sesja to jednostka — próbki jednej sesji nie są niezależne),
 *   2. z wylosowanych sesji składamy mapę tym samym sposobem (densityMap),
 *   3. powtarzamy; w każdej komórce: błąd = odchylenie map, przedział = percentyle (jak bootstrapInterval).
 */
export function bootstrapDensityMap(maps: readonly ArrayLike<number>[], options: BootstrapMapOptions): BootstrapMap {
  const resamples = options.resamples ?? 500;
  const level = options.level ?? 0.95;
  const estimate = densityMap(maps, options);
  const cells = estimate.length;
  const S = maps.length;
  // Przyspieszenie: wkład każdej sesji do mapy (po limicie i normalizacji) liczymy raz — densityMap z wylosowanych sesji
  // to wtedy suma wkładów / liczba użytych sesji (dla 'total' bez dzielenia). Wynik ten sam co densityMap(wylosowane).
  const contributions = maps.map((m) => densityMap([m], options));
  const usable = maps.map((m) => {
    if (options.normalization !== 'equalSessions') return 1;
    let total = 0;
    for (let c = 0; c < cells; c++) total += Math.min(m[c], options.capPerSession ?? Infinity);
    return total > 0 ? 1 : 0;
  });
  const draws = new Float64Array(resamples * cells); // wiersz = jedna mapa bootstrapowa
  for (let r = 0; r < resamples; r++) {
    const row = r * cells;
    let used = 0;
    for (let k = 0; k < S; k++) {
      const s = options.rng.int(0, S - 1);
      if (!usable[s]) continue;
      used++;
      const add = contributions[s];
      for (let c = 0; c < cells; c++) draws[row + c] += add[c];
    }
    if (options.normalization !== 'total' && used > 0) for (let c = 0; c < cells; c++) draws[row + c] /= used;
  }
  const standardError = new Float64Array(cells);
  const relativeError = new Float64Array(cells);
  const lower = new Float64Array(cells);
  const upper = new Float64Array(cells);
  const exceedance = new Float64Array(options.threshold === undefined ? 0 : cells);
  const column = new Float64Array(resamples);
  for (let c = 0; c < cells; c++) {
    let mean = 0;
    let above = 0;
    for (let r = 0; r < resamples; r++) {
      column[r] = draws[r * cells + c];
      mean += column[r] / resamples;
      if (options.threshold !== undefined && column[r] > options.threshold) above++;
    }
    let ss = 0;
    for (let r = 0; r < resamples; r++) ss += (column[r] - mean) ** 2;
    standardError[c] = resamples > 1 ? Math.sqrt(ss / (resamples - 1)) : NaN;
    relativeError[c] = estimate[c] > 0 ? standardError[c] / estimate[c] : NaN;
    const ci = resamples > 0 ? bootstrapInterval(column, estimate[c], level) : { lower: NaN, upper: NaN };
    lower[c] = ci.lower;
    upper[c] = ci.upper;
    if (options.threshold !== undefined) exceedance[c] = above / resamples;
  }
  return { estimate, standardError, relativeError, lower, upper, exceedance, level, resamples };
}

// ═════════════════════════════ porównanie map ═════════════════════════════

export interface GridCluster {
  /** Komórki skupiska. */
  cells: number[];
  /** +1 — wartości dodatnie, −1 — ujemne. */
  sign: number;
  /** „Masa" = suma |wartości| w skupisku. */
  mass: number;
}

/**
 * Skupiska: komórki z |wartość| ≥ próg, połączone ściankami i o tym samym znaku (przeszukiwanie wszerz od każdej nieodwiedzonej).
 * Zwraca skupiska od największej masy.
 */
export function gridClusters(grid: Grid, values: ArrayLike<number>, threshold: number): GridCluster[] {
  if (values.length !== grid.cellCount) throw new Error('gridClusters: mapa nie pasuje do siatki');
  const seen = new Uint8Array(grid.cellCount);
  const clusters: GridCluster[] = [];
  for (let start = 0; start < grid.cellCount; start++) {
    if (seen[start] || !(Math.abs(values[start]) >= threshold) || values[start] === 0) continue;
    const sign = Math.sign(values[start]);
    const cells: number[] = [];
    let mass = 0;
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const c = queue.pop()!;
      cells.push(c);
      mass += Math.abs(values[c]);
      for (const nb of gridNeighbors(grid, c)) {
        if (!seen[nb] && Math.abs(values[nb]) >= threshold && Math.sign(values[nb]) === sign) {
          seen[nb] = 1;
          queue.push(nb);
        }
      }
    }
    cells.sort((a, b) => a - b);
    clusters.push({ cells, sign, mass });
  }
  return clusters.sort((a, b) => b.mass - a.mass);
}

export interface CompareMapsOptions {
  rng: Rng;
  /** Liczba tasowań (domyślnie 999). */
  permutations?: number;
  /** Siatka — potrzebna do poprawki skupiskowej. */
  grid?: Grid;
  /** Próg |różnicy udziałów| tworzący skupiska (np. 0,01 = 1 punkt procentowy). Bez progu — bez poprawki skupiskowej. */
  clusterThreshold?: number;
}

export interface MapComparisonCluster extends GridCluster {
  /** p z poprawką: odsetek tasowań, w których NAJWIĘKSZE skupisko na całej mapie miało masę ≥ tej. */
  pValue: number;
}

export interface MapComparison {
  /** Średni udział komórki w sesji „przed" i „po" (densityMap 'equalSessions'). */
  before: Float64Array;
  after: Float64Array;
  /** Różnica po − przed. */
  difference: Float64Array;
  /** Iloraz po / przed (Infinity, gdy przed = 0 i po > 0; NaN, gdy oba 0). */
  ratio: Float64Array;
  /** p dla każdej komórki osobno (bez poprawki — przy tysiącach komórek część „wyjdzie" przypadkiem). */
  pValueUncorrected: Float64Array;
  /** p z poprawką „maksimum": odsetek tasowań, w których największa |różnica| na CAŁEJ mapie ≥ |różnica tej komórki|. */
  pValueMax: Float64Array;
  clusters: MapComparisonCluster[];
  permutations: number;
  warnings: string[];
}

function shareMatrix(maps: readonly ArrayLike<number>[], cells: number): Float64Array {
  const out = new Float64Array(maps.length * cells);
  maps.forEach((m, s) => {
    if (m.length !== cells) throw new Error('compareDensityMaps: wszystkie mapy muszą mieć te same komórki');
    let total = 0;
    for (let c = 0; c < cells; c++) total += m[c];
    if (total > 0) for (let c = 0; c < cells; c++) out[s * cells + c] = m[c] / total;
  });
  return out;
}

/**
 * Porównanie map „przed" i „po" (12.4, 8.H):
 *   1. każdą sesję zamieniamy na udziały komórek (sesja sumuje się do 1),
 *   2. różnica w komórce = średni udział „po" − średni udział „przed",
 *   3. tasujemy CAŁE SESJE między grupami (liczebności zostają) i liczymy różnice od nowa,
 *   4. poprawka „maksimum": w każdym tasowaniu zapamiętujemy największą |różnicę| na całej mapie; p komórki =
 *      odsetek tasowań z maksimum ≥ |jej różnica| — chroni przed fałszywymi alarmami w tysiącach komórek naraz,
 *   5. poprawka skupiskowa (gdy podano siatkę i próg): skupisko = sąsiadujące komórki z |różnicą| ≥ próg;
 *      p skupiska = odsetek tasowań, w których największe skupisko na mapie było co najmniej tak „masywne".
 * Test zbiorczy „czy mapy w ogóle się różnią" — densityMapComparison w htest-spatial.ts.
 */
export function compareDensityMaps(before: readonly ArrayLike<number>[], after: readonly ArrayLike<number>[], options: CompareMapsOptions): MapComparison {
  if (before.length === 0 || after.length === 0) throw new Error('compareDensityMaps: każda grupa potrzebuje co najmniej jednej sesji');
  const cells = before[0].length;
  const all = [...before, ...after];
  const shares = shareMatrix(all, cells);
  const S = all.length;
  const nA = before.length;
  const nB = after.length;
  const permutations = options.permutations ?? 999;
  const useClusters = options.grid !== undefined && options.clusterThreshold !== undefined;
  if (useClusters && options.grid!.cellCount !== cells) throw new Error('compareDensityMaps: siatka nie pasuje do map');

  // różnica dla podziału: pierwsze nA pozycji w `order` to „przed"
  const diffFor = (order: Int32Array, out: Float64Array): void => {
    out.fill(0);
    for (let k = 0; k < S; k++) {
      const s = order[k];
      const factor = k < nA ? -1 / nA : 1 / nB;
      const row = s * cells;
      for (let c = 0; c < cells; c++) out[c] += factor * shares[row + c];
    }
  };
  const order = Int32Array.from({ length: S }, (_, i) => i);
  const difference = new Float64Array(cells);
  diffFor(order, difference);
  const beforeMap = densityMap(before, { normalization: 'equalSessions' });
  const afterMap = densityMap(after, { normalization: 'equalSessions' });
  const ratio = new Float64Array(cells);
  for (let c = 0; c < cells; c++) ratio[c] = beforeMap[c] > 0 ? afterMap[c] / beforeMap[c] : afterMap[c] > 0 ? Infinity : NaN;

  const observedClusters = useClusters ? gridClusters(options.grid!, difference, options.clusterThreshold!) : [];
  const tolerance = 1e-12;
  const exceedCell = new Float64Array(cells);
  const exceedMax = new Float64Array(cells);
  const clusterExceed = new Float64Array(observedClusters.length);
  const work = new Float64Array(cells);
  for (let p = 0; p < permutations; p++) {
    options.rng.shuffle(order);
    diffFor(order, work);
    let maxAbs = 0;
    for (let c = 0; c < cells; c++) {
      const a = Math.abs(work[c]);
      if (a > maxAbs) maxAbs = a;
      if (a >= Math.abs(difference[c]) - tolerance) exceedCell[c]++;
    }
    for (let c = 0; c < cells; c++) if (maxAbs >= Math.abs(difference[c]) - tolerance) exceedMax[c]++;
    if (useClusters && observedClusters.length) {
      const largest = gridClusters(options.grid!, work, options.clusterThreshold!)[0]?.mass ?? 0;
      observedClusters.forEach((cl, i) => {
        if (largest >= cl.mass - tolerance) clusterExceed[i]++;
      });
    }
  }
  const pValueUncorrected = new Float64Array(cells);
  const pValueMax = new Float64Array(cells);
  for (let c = 0; c < cells; c++) {
    pValueUncorrected[c] = (exceedCell[c] + 1) / (permutations + 1);
    pValueMax[c] = (exceedMax[c] + 1) / (permutations + 1);
  }
  const warnings: string[] = [];
  if (S < 10) warnings.push('Mało sesji — możliwych przetasowań jest niewiele, wartości p są zgrubne.');
  return {
    before: beforeMap, after: afterMap, difference, ratio, pValueUncorrected, pValueMax,
    clusters: observedClusters.map((cl, i) => ({ ...cl, pValue: (clusterExceed[i] + 1) / (permutations + 1) })),
    permutations, warnings,
  };
}

// ═════════════════════════════ intensywność i skupianie ═════════════════════════════

export interface RegionInput {
  name: string;
  events: number;
  /** Objętość obszaru (m³). */
  volume: number;
  /** Ekspozycja: łączny czas spędzony w obszarze (np. sekundy wszystkich sesji). */
  exposure: number;
}

export interface RegionIntensity {
  name: string;
  events: number;
  /** Zdarzenia na jednostkę objętości, z przedziałem Poissona. */
  perVolume: number;
  perVolumeLower: number;
  perVolumeUpper: number;
  /** Zdarzenia na jednostkę ekspozycji (np. na sekundę obecności), z przedziałem. */
  perExposure: number;
  perExposureLower: number;
  perExposureUpper: number;
  /** Tempo na ekspozycję względem tempa całości (1 = jak wszędzie). */
  relativeRisk: number;
}

/**
 * Intensywność dwiema miarami (12.7: „czy błędy skupiają się w Tunelu, czy jest tam po prostu więcej ruchu"):
 *   na objętość = zdarzenia / objętość  (gdzie zdarzeń jest gęsto),
 *   na ekspozycję = zdarzenia / czas spędzony w obszarze  (gdzie jest RYZYKOWNIE, gdy już się tam jest),
 *   ryzyko względne = tempo obszaru / (wszystkie zdarzenia / cała ekspozycja).
 */
export function regionIntensities(regions: readonly RegionInput[], level = 0.95): RegionIntensity[] {
  let allEvents = 0;
  let allExposure = 0;
  for (const r of regions) {
    allEvents += r.events;
    allExposure += r.exposure;
  }
  const overall = allExposure > 0 ? allEvents / allExposure : NaN;
  return regions.map((r) => {
    const v = rateCI(r.events, r.volume, level);
    const e = rateCI(r.events, r.exposure, level);
    return {
      name: r.name, events: r.events,
      perVolume: v.estimate, perVolumeLower: v.lower, perVolumeUpper: v.upper,
      perExposure: e.estimate, perExposureLower: e.lower, perExposureUpper: e.upper,
      relativeRisk: e.estimate / overall,
    };
  });
}

/**
 * Zgodność liczebności w komórkach z czysto losowym rozsianiem, gdy komórki mają RÓŻNE objętości (np. przycięte przy ścianach):
 *   oczekiwana w komórce = wszystkie punkty × objętość komórki / suma objętości,
 *   chi² = suma (zaobserwowana − oczekiwana)² / oczekiwana,  stopnie swobody = komórki − 1.
 * Bez objętości — komórki równe (wtedy to samo co scipy.stats.chisquare). Komórki o objętości 0 pomijamy.
 * Test wskaźnika rozproszenia (wariancja / średnia) dla równych komórek: quadratCountTest w htest-spatial.ts.
 */
export function quadratChiSquare(counts: ArrayLike<number>, cellVolumes?: ArrayLike<number>): TestResult {
  if (cellVolumes && cellVolumes.length !== counts.length) throw new Error('quadratChiSquare: objętości i liczebności mają różne długości');
  const used: number[] = [];
  let total = 0;
  let volumeSum = 0;
  for (let c = 0; c < counts.length; c++) {
    const v = cellVolumes ? cellVolumes[c] : 1;
    if (!(v > 0)) continue;
    used.push(c);
    total += counts[c];
    volumeSum += v;
  }
  if (used.length < 2 || total === 0) return emptyResult('quadrat-chi2', 'zliczeń w komórkach (chi² Pearsona)', 'chi²', 'Potrzeba co najmniej 2 komórek i 1 punktu.');
  let chi2 = 0;
  const expected: number[] = [];
  for (const c of used) {
    const e = (total * (cellVolumes ? cellVolumes[c] : 1)) / volumeSum;
    expected.push(e);
    chi2 += (counts[c] - e) ** 2 / e;
  }
  const df = used.length - 1;
  const warnings = expected.some((e) => e < 5) ? ['Część oczekiwanych liczebności < 5 — przybliżenie chi² jest słabe; użyj większych komórek albo symulacji.'] : [];
  return makeResult({
    test: 'quadrat-chi2', name: 'zliczeń w komórkach (chi² Pearsona)', statistic: chi2, statisticName: 'chi²', df, pValue: chi2Sf(chi2, df), method: 'asymptotic',
    warnings,
    steps: [step('total', 'wszystkie punkty', total), step('expected', 'oczekiwane liczebności', expected, 'wszystkie × objętość komórki / suma objętości'),
      step('chi2', 'chi²', chi2, 'suma (zaobserwowana − oczekiwana)² / oczekiwana'), step('df', 'stopnie swobody', df, 'komórki − 1')],
  });
}

function distanceToBoxEdge(p: Point, box: Box): number {
  let m = Infinity;
  for (let d = 0; d < box.min.length; d++) m = Math.min(m, p[d] - box.min[d], box.max[d] - p[d]);
  return m;
}

export interface ClarkEvansCorrectedOptions {
  /** 'donnelly' (tylko 2D, domyślnie w 2D) albo 'border' (2D i 3D, domyślnie w 3D). */
  correction?: 'donnelly' | 'border';
  /** Szerokość pasa dla 'border' (domyślnie 2 × oczekiwana odległość do najbliższego sąsiada). */
  buffer?: number;
  alternative?: Alternative;
}

/**
 * Clark–Evans z poprawką brzegową. Bez poprawki punkty przy ścianach „nie widzą" sąsiadów za ścianą, więc ich odległości
 * są za duże i wzór pokazuje fałszywą równomierność.
 *   'donnelly' (2D, prostokąt o polu A i obwodzie P; Donnelly 1978):
 *     oczekiwana średnia = 0,5 × pierwiastek(A / n) + (0,0514 + 0,041 / pierwiastek(n)) × P / n,
 *     błąd = pierwiastek(0,0703 × A / n² + 0,037 × P × pierwiastek(A / n⁵)).
 *   'border' (2D i 3D): średnią liczymy tylko dla punktów dalej od ściany niż pas; sąsiadów szukamy wśród wszystkich;
 *     oczekiwana średnia i błąd jak w zwykłym Clarku–Evansie (λ = n / objętość, n = liczba punktów odniesienia w błędzie).
 *   R = średnia zaobserwowana / oczekiwana;  z = (zaobserwowana − oczekiwana) / błąd. 'less' = skupione.
 */
export function clarkEvansCorrected(points: Points, box: Box, options: ClarkEvansCorrectedOptions = {}): TestResult {
  const dim = boxDimension(box, 'clarkEvansCorrected');
  const alternative = options.alternative ?? 'two-sided';
  const correction = options.correction ?? (dim === 2 ? 'donnelly' : 'border');
  if (correction === 'donnelly' && dim !== 2) throw new Error('clarkEvansCorrected: poprawka Donnelly’ego działa tylko w 2D');
  const name = `najbliższego sąsiada (Clark–Evans, poprawka ${correction === 'donnelly' ? 'Donnelly’ego' : 'pasa brzegowego'})`;
  const n = points.length;
  if (n < 3) return emptyResult('clark-evans-corrected', name, 'R', 'Potrzeba co najmniej 3 punktów.', alternative);
  for (const p of points) if (p.length !== dim) throw new Error('clarkEvansCorrected: punkty muszą mieć tyle wymiarów co pudełko');
  const volume = boxVolume(box);
  const nn = nearestNeighborDistances(points);
  const lambda = n / volume;
  const scale = lambda * unitBall(dim);
  const moment = (k: number): number => Math.exp(logGamma(1 + k / dim)) * scale ** (-k / dim);
  let observed: number;
  let expected: number;
  let se: number;
  let used = n;
  let buffer = NaN;
  if (correction === 'donnelly') {
    const perimeter = 2 * (box.max[0] - box.min[0] + box.max[1] - box.min[1]);
    observed = nn.reduce((a, b) => a + b, 0) / n;
    expected = 0.5 * Math.sqrt(volume / n) + ((0.0514 + 0.041 / Math.sqrt(n)) * perimeter) / n;
    se = Math.sqrt((0.0703 * volume) / (n * n) + 0.037 * perimeter * Math.sqrt(volume / n ** 5));
  } else {
    buffer = options.buffer ?? 2 * moment(1);
    let sum = 0;
    used = 0;
    for (let i = 0; i < n; i++) {
      if (distanceToBoxEdge(points[i], box) >= buffer) {
        sum += nn[i];
        used++;
      }
    }
    if (used < 2) return emptyResult('clark-evans-corrected', name, 'R', 'Za mało punktów dalej od ściany niż pas — zmniejsz pas.', alternative);
    observed = sum / used;
    expected = moment(1);
    se = Math.sqrt(moment(2) - expected * expected) / Math.sqrt(used);
  }
  const R = observed / expected;
  const z = (observed - expected) / se;
  return makeResult({
    test: 'clark-evans-corrected', name, statistic: R, statisticName: 'R', pValue: pValueNormal(z, alternative), alternative, method: 'asymptotic',
    effects: [{ key: 'R', name: 'R (zaobserwowana / oczekiwana)', value: R }],
    steps: [
      step('density', 'gęstość', lambda, 'punkty / objętość'),
      ...(correction === 'border' ? [step('buffer', 'szerokość pasa brzegowego', buffer), step('used', 'punkty odniesienia (dalej od ściany niż pas)', used)] : []),
      step('observedMean', 'średnia odległość do najbliższego sąsiada', observed), step('expectedMean', 'oczekiwana przy losowym rozsianiu', expected),
      step('standardError', 'błąd', se), step('R', 'R', R, 'zaobserwowana / oczekiwana'), step('z', 'z', z, '(zaobserwowana − oczekiwana) / błąd'),
    ],
    details: { distances: nn },
  });
}

export interface RipleyCorrectedOptions {
  /** 'translation' (domyślnie), 'border' albo 'none'. */
  correction?: 'translation' | 'border' | 'none';
  /** Generator do koperty: tyle samo punktów losowo w tym samym pudełku. */
  rng?: Rng;
  /** Liczba symulacji koperty (domyślnie 99). */
  simulations?: number;
}

export interface RipleyCorrectedResult {
  radii: number[];
  K: number[];
  /** L(r) = (K(r) / objętość kuli 1)^(1/wymiar): przy losowym rozsianiu ≈ r. */
  L: number[];
  /** L(r) − r: nad zerem skupianie, pod zerem odpychanie. */
  LminusR: number[];
  /** Koperta L z symulacji (min, max); puste, gdy nie podano rng. */
  lower: number[];
  upper: number[];
  clusteredAt: number[];
  regularAt: number[];
  correction: 'translation' | 'border' | 'none';
}

function ripleyCurveCorrected(points: Points, box: Box, radii: readonly number[], correction: 'translation' | 'border' | 'none'): number[] {
  const n = points.length;
  const dim = box.min.length;
  const volume = boxVolume(box);
  const sides: number[] = [];
  for (let d = 0; d < dim; d++) sides.push(box.max[d] - box.min[d]);
  // promienie posortowane: odległość pary dodajemy do pierwszego promienia ≥ odległość, potem sumy narastające
  const sorted = radii.map((r, i) => ({ r, i })).sort((a, b) => a.r - b.r);
  const R = sorted.length;
  const firstRadiusAtLeast = (d: number): number => {
    let lo = 0;
    let hi = R;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid].r >= d) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  const K = new Array<number>(radii.length).fill(0);
  if (correction === 'border') {
    // K(r) = objętość / n × (1 / liczba punktów dalej od ściany niż r) × suma po tych punktach: sąsiedzi bliżej niż r
    const edge = points.map((p) => distanceToBoxEdge(p, box));
    const perRadius = new Float64Array(R);
    for (let k = 0; k < R; k++) {
      const r = sorted[k].r;
      let centres = 0;
      let pairs = 0;
      for (let i = 0; i < n; i++) {
        if (edge[i] < r) continue;
        centres++;
        for (let j = 0; j < n; j++) if (j !== i && distance(points[i], points[j]) <= r) pairs++;
      }
      perRadius[k] = centres > 0 ? (volume / n) * (pairs / centres) : NaN;
    }
    sorted.forEach(({ i }, k) => (K[i] = perRadius[k]));
    return K;
  }
  const bins = new Float64Array(R + 1);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let s = 0;
      let overlap = 1;
      for (let d = 0; d < dim; d++) {
        const delta = points[i][d] - points[j][d];
        s += delta * delta;
        overlap *= sides[d] - Math.abs(delta);
      }
      // waga translacyjna = objętość / objętość części wspólnej pudełka i pudełka przesuniętego o wektor pary
      const weight = correction === 'translation' ? volume / overlap : 1;
      bins[firstRadiusAtLeast(Math.sqrt(s))] += 2 * weight;
    }
  }
  let cumulative = 0;
  for (let k = 0; k < R; k++) {
    cumulative += bins[k];
    K[sorted[k].i] = (volume * cumulative) / (n * (n - 1));
  }
  return K;
}

/**
 * Funkcja K Ripleya z poprawką brzegową — w jakiej skali punkty się skupiają (12.7)?
 *   K(r) = objętość / (n(n − 1)) × suma po uporządkowanych parach bliżej niż r: waga pary;
 *   'translation': waga = objętość pudełka / objętość części wspólnej pudełka i jego kopii przesuniętej o wektor pary
 *     (para daleko od środka „mogła wypaść" poza pudełko — liczymy ją mocniej),
 *   'border': tylko punkty dalej od ściany niż r są środkami (wtedy cała kula leży w pudełku),
 *   'none': waga 1 (jak ripleyK w htest-spatial).
 *   L(r) = (K / objętość kuli 1)^(1/wymiar);  przy losowym rozsianiu L(r) ≈ r.
 * Koperta: `simulations` razy tyle samo punktów losowo w pudełku, ta sama poprawka; min i max L dla każdego promienia.
 */
export function ripleyKCorrected(points: Points, box: Box, radii: readonly number[], options: RipleyCorrectedOptions = {}): RipleyCorrectedResult {
  const dim = boxDimension(box, 'ripleyKCorrected');
  for (const p of points) if (p.length !== dim) throw new Error('ripleyKCorrected: punkty muszą mieć tyle wymiarów co pudełko');
  const correction = options.correction ?? 'translation';
  const n = points.length;
  const toL = (K: number[]): number[] => K.map((k) => (k / unitBall(dim)) ** (1 / dim));
  const K = n < 2 ? radii.map(() => NaN) : ripleyCurveCorrected(points, box, radii, correction);
  const L = toL(K);
  const lower: number[] = [];
  const upper: number[] = [];
  if (options.rng && n >= 2) {
    const sims = options.simulations ?? 99;
    lower.push(...radii.map(() => Infinity));
    upper.push(...radii.map(() => -Infinity));
    for (let s = 0; s < sims; s++) {
      const fake = Array.from({ length: n }, () => Array.from({ length: dim }, (_, d) => box.min[d] + options.rng!.float() * (box.max[d] - box.min[d])));
      toL(ripleyCurveCorrected(fake, box, radii, correction)).forEach((v, i) => {
        if (v < lower[i]) lower[i] = v;
        if (v > upper[i]) upper[i] = v;
      });
    }
  }
  return {
    radii: [...radii], K, L, LminusR: L.map((l, i) => l - radii[i]), lower, upper,
    clusteredAt: lower.length ? radii.filter((_, i) => L[i] > upper[i]) : [],
    regularAt: lower.length ? radii.filter((_, i) => L[i] < lower[i]) : [],
    correction,
  };
}

// ═════════════════════════════ autokorelacja i efektywna liczebność ═════════════════════════════

/** Macierz sąsiedztwa komórek (1 = wspólna ścianka) dla wybranych komórek (domyślnie wszystkich) — wejście do moransI. */
export function gridAdjacencyWeights(grid: Grid, cells?: readonly number[]): number[][] {
  const list = cells ?? Array.from({ length: grid.cellCount }, (_, i) => i);
  const position = new Map<number, number>();
  list.forEach((c, i) => position.set(c, i));
  return list.map((c) => {
    const row = new Array<number>(list.length).fill(0);
    for (const nb of gridNeighbors(grid, c)) {
      const j = position.get(nb);
      if (j !== undefined) row[j] = 1;
    }
    return row;
  });
}

export interface CorrelogramRow {
  from: number;
  to: number;
  /** Liczba (nieuporządkowanych) par w pierścieniu. */
  pairs: number;
  /** I Morana dla par w pierścieniu: dodatnie = punkty w tej odległości mają podobne wartości. */
  moranI: number;
}

/**
 * Korelogram: I Morana osobno dla par w kolejnych pierścieniach odległości (od < odległość ≤ do):
 *   I = (n / liczba uporządkowanych par w pierścieniu) × suma po tych parach (wartość_i − średnia)(wartość_j − średnia) / suma (wartość − średnia)².
 * Pokazuje, na jaką odległość punkty „mówią to samo" (lekcja 5.19).
 */
export function spatialCorrelogram(points: Points, values: ArrayLike<number>, edges: readonly number[]): CorrelogramRow[] {
  if (points.length !== values.length) throw new Error('spatialCorrelogram: punkty i wartości mają różne długości');
  const n = points.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i] / n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (values[i] - mean) ** 2;
  const rows: CorrelogramRow[] = [];
  for (let k = 0; k + 1 < edges.length; k++) {
    let pairs = 0;
    let cross = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = distance(points[i], points[j]);
        if (d > edges[k] && d <= edges[k + 1]) {
          pairs++;
          cross += (values[i] - mean) * (values[j] - mean);
        }
      }
    }
    // uporządkowane pary = 2 × pary, suma iloczynów też 2 ×
    rows.push({ from: edges[k], to: edges[k + 1], pairs, moranI: pairs > 0 && ss > 0 ? (n / (2 * pairs)) * ((2 * cross) / ss) : NaN });
  }
  return rows;
}

/** Korelacja malejąca wykładniczo z odległością: e^(−odległość / zasięg). Przy odległości = zasięg korelacja ≈ 0,37. */
export function exponentialCorrelation(range: number): (d: number) => number {
  if (!(range > 0)) throw new Error('exponentialCorrelation: zasięg musi być dodatni');
  return (d: number) => Math.exp(-d / range);
}

/**
 * Efektywna liczebność do szacowania ŚREDNIEJ, gdy wartości są skorelowane według odległości:
 *   wariancja średniej = rozrzut² / n² × suma po WSZYSTKICH parach (i, j, także i = j) korelacja(odległość),
 *   więc  n_eff = n² / suma korelacji.
 * Niezależne punkty (korelacja 0 poza i = j) → n_eff = n; wszystkie identyczne → n_eff = 1.
 */
export function effectiveSampleSizeForMean(points: Points, correlation: (d: number) => number): number {
  const n = points.length;
  if (n === 0) return 0;
  let sum = n; // przekątna: korelacja punktu z sobą = 1
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) sum += 2 * correlation(distance(points[i], points[j]));
  return (n * n) / sum;
}

/**
 * Przybliżona efektywna liczebność z I Morana (jak dla szeregu z autokorelacją I):  n_eff = n × (1 − I) / (1 + I),
 * obcięta do przedziału [1, n] (ujemne I nie „dodaje" obserwacji). Zgrubna reguła — dokładniej: effectiveSampleSizeForMean.
 */
export function effectiveSampleSizeMoran(n: number, moranI: number): number {
  if (n <= 0) return 0;
  if (!(moranI > -1 && moranI < 1)) return moranI >= 1 ? 1 : n;
  return Math.min(n, Math.max(1, (n * (1 - moranI)) / (1 + moranI)));
}

// ═════════════════════════════ problem zmiennej jednostki ═════════════════════════════

export interface GridSensitivityRow {
  cellSize: number;
  offset: number;
  /** Komórki mające część w pudełku. */
  cells: number;
  /** Największa gęstość = liczba punktów / objętość części komórki w pudełku. */
  maxDensity: number;
  maxCount: number;
  /** Środek najgęstszej komórki. */
  hottestCenter: number[];
  /** Wskaźnik rozproszenia liczebności (wariancja / średnia, wariancja z n − 1): 1 ≈ losowo, > 1 skupienia. */
  dispersionIndex: number;
  /** Udział wszystkich punktów w najgęstszej komórce. */
  hottestShare: number;
}

/**
 * Ta sama chmura punktów w różnych siatkach (lekcja 5.18, problem zmiennej jednostki — MAUP):
 * dla każdego boku komórki i każdego przesunięcia (ułamek boku, np. 0, 0,25, 0,5) liczymy, gdzie wypada najgorętsza komórka
 * i jak bardzo mapa jest „skupiona". Gorący punkt, który znika po przesunięciu siatki o pół komórki, był artefaktem siatki.
 * Gęstość dzielimy przez objętość części komórki w pudełku — inaczej komórki brzegowe wyglądają na zimne (efekt brzegu).
 */
export function gridSensitivity(points: Points, box: Box, cellSizes: readonly number[], offsets: readonly number[] = [0]): GridSensitivityRow[] {
  const rows: GridSensitivityRow[] = [];
  for (const size of cellSizes) {
    for (const fraction of offsets) {
      if (!(fraction >= 0 && fraction < 1)) throw new Error('gridSensitivity: przesunięcie podaje się jako ułamek boku z [0, 1)');
      const grid = makeGrid(box, size, fraction * size);
      const counts = countPointsInGrid(grid, points);
      const volumes = cellVolumesInBox(grid, box);
      let best = -1;
      let bestDensity = -Infinity;
      let cells = 0;
      let mean = 0;
      for (let c = 0; c < grid.cellCount; c++) {
        if (!(volumes[c] > 0)) continue;
        cells++;
        mean += counts[c];
        const density = counts[c] / volumes[c];
        if (density > bestDensity) {
          bestDensity = density;
          best = c;
        }
      }
      mean /= cells;
      let ss = 0;
      for (let c = 0; c < grid.cellCount; c++) if (volumes[c] > 0) ss += (counts[c] - mean) ** 2;
      const variance = cells > 1 ? ss / (cells - 1) : NaN;
      rows.push({
        cellSize: size, offset: fraction * size, cells, maxDensity: bestDensity, maxCount: counts[best], hottestCenter: cellCenter(grid, best),
        dispersionIndex: mean > 0 ? variance / mean : NaN, hottestShare: points.length ? counts[best] / points.length : NaN,
      });
    }
  }
  return rows;
}

// ═════════════════════════════ trajektorie ═════════════════════════════

export interface ResampledTrack {
  times: Float64Array;
  positions: number[][];
}

function checkTrack(times: ArrayLike<number>, positions: Points, where: string): void {
  if (times.length !== positions.length) throw new Error(`${where}: czasy i położenia mają różne długości`);
  for (let i = 1; i < times.length; i++) if (!(times[i] >= times[i - 1])) throw new Error(`${where}: czasy muszą rosnąć`);
}

/**
 * Przepróbkowanie do stałego kroku czasu: chwile t₀, t₀ + krok, t₀ + 2 × krok, … (nie dalej niż ostatnia próbka);
 * położenie w każdej chwili = interpolacja liniowa między sąsiednimi zapisanymi próbkami.
 */
export function resampleTrackByTime(times: ArrayLike<number>, positions: Points, timeStep: number): ResampledTrack {
  checkTrack(times, positions, 'resampleTrackByTime');
  if (!(timeStep > 0)) throw new Error('resampleTrackByTime: krok musi być dodatni');
  const n = times.length;
  if (n === 0) return { times: new Float64Array(0), positions: [] };
  const t0 = times[0];
  const count = Math.floor((times[n - 1] - t0) / timeStep + 1e-9) + 1;
  const outTimes = new Float64Array(count);
  const out: number[][] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const t = t0 + k * timeStep;
    while (seg < n - 2 && times[seg + 1] < t) seg++;
    outTimes[k] = t;
    if (n === 1) {
      out.push(Array.from(positions[0]));
      continue;
    }
    const span = times[seg + 1] - times[seg];
    const f = span > 0 ? Math.min(1, Math.max(0, (t - times[seg]) / span)) : 0;
    const a = positions[seg];
    const b = positions[seg + 1];
    out.push(Array.from({ length: a.length }, (_, d) => a[d] + f * (b[d] - a[d])));
  }
  return { times: outTimes, positions: out };
}

/** Punkty co stałą odległość `spacing` wzdłuż łamanej (od pierwszego punktu); ostatni punkt łamanej dokładany na końcu. */
export function resampleTrackByDistance(positions: Points, spacing: number): number[][] {
  if (!(spacing > 0)) throw new Error('resampleTrackByDistance: odstęp musi być dodatni');
  if (positions.length === 0) return [];
  const out: number[][] = [Array.from(positions[0])];
  let carried = 0; // droga przebyta od ostatniego postawionego punktu
  for (let i = 1; i < positions.length; i++) {
    const a = positions[i - 1];
    const b = positions[i];
    const length = distance(a, b);
    let along = spacing - carried; // gdzie na tym odcinku wypada następny punkt
    while (along <= length + 1e-12 && length > 0) {
      const f = along / length;
      out.push(Array.from({ length: a.length }, (_, d) => a[d] + f * (b[d] - a[d])));
      along += spacing;
    }
    carried = length - (along - spacing);
  }
  const last = positions[positions.length - 1];
  if (distance(out[out.length - 1], last) > 1e-9) out.push(Array.from(last));
  return out;
}

export interface TrackSummary {
  timeStep: number;
  samples: number;
  duration: number;
  /** Droga = suma odległości między kolejnymi punktami po przepróbkowaniu (zależy od kroku! — dlatego krok wspólny). */
  pathLength: number;
  /** Przemieszczenie = odległość początek–koniec (od kroku prawie nie zależy). */
  netDisplacement: number;
  /** Prostoliniowość = przemieszczenie / droga (0…1; odwrotność krętości). */
  straightness: number;
  /** Średnia prędkość = droga / czas trwania. */
  meanSpeed: number;
  /** Czas postoju = suma czasów odcinków wolniejszych niż próg. */
  stopTime: number;
}

/**
 * Miary trasy policzone po sprowadzeniu do WSPÓLNEGO kroku czasu (12.5): dwa buildy zapisują pozycję co 0,05 s i co 0,2 s —
 * surowa droga z gęstszego zapisu wychodzi dłuższa, bo łamana lepiej łapie zakręty. Gdy obie trasy przepróbkujemy do tego samego,
 * RZADSZEGO kroku (≥ kroku obu zapisów), miary stają się porównywalne.
 */
export function trackSummaryAtStep(times: ArrayLike<number>, positions: Points, timeStep: number, stopSpeed = 0.1): TrackSummary {
  const track = resampleTrackByTime(times, positions, timeStep);
  const m = track.times.length;
  let pathLength = 0;
  let stopTime = 0;
  for (let k = 1; k < m; k++) {
    const d = distance(track.positions[k - 1], track.positions[k]);
    const dt = track.times[k] - track.times[k - 1];
    pathLength += d;
    if (dt > 0 && d / dt < stopSpeed) stopTime += dt;
  }
  const duration = m > 0 ? track.times[m - 1] - track.times[0] : 0;
  const netDisplacement = m > 0 ? distance(track.positions[0], track.positions[m - 1]) : NaN;
  return {
    timeStep, samples: m, duration, pathLength, netDisplacement,
    straightness: pathLength > 0 ? netDisplacement / pathLength : NaN,
    meanSpeed: duration > 0 ? pathLength / duration : NaN,
    stopTime,
  };
}

/**
 * Dyskretna odległość Frécheta (Eiter i Mannila 1994): pies i właściciel idą po swoich trasach od początku do końca,
 * każdy krok to przejście jednego z nich (albo obu) do następnego punktu, nikt się nie cofa; szukamy najkrótszej smyczy.
 *   c[i][j] = max(odległość(a_i, b_j), min(c[i−1][j], c[i−1][j−1], c[i][j−1])),  wynik = c[ostatni][ostatni].
 * Czuła na kolejność punktów (trasa przebyta wstecz jest „daleka").
 */
export function discreteFrechet(a: Points, b: Points): number {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return NaN;
  let prev = new Float64Array(m);
  let curr = new Float64Array(m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const d = distance(a[i], b[j]);
      if (i === 0 && j === 0) curr[j] = d;
      else if (i === 0) curr[j] = Math.max(d, curr[j - 1]);
      else if (j === 0) curr[j] = Math.max(d, prev[0]);
      else curr[j] = Math.max(d, Math.min(prev[j], prev[j - 1], curr[j - 1]));
    }
    [prev, curr] = [curr, prev];
  }
  return prev[m - 1];
}

export interface DtwResult {
  /** Suma odległości dopasowanych par przy najlepszym dopasowaniu. */
  distance: number;
  /** Liczba dopasowanych par (długość ścieżki dopasowania). */
  pathLength: number;
  /** Średnia odległość dopasowanej pary = suma / liczba par (porównywalna dla tras różnej długości). */
  meanDistance: number;
}

/**
 * Dynamiczne dopasowanie w czasie (dynamic time warping, DTW): punkty tras łączymy w pary tak, by suma odległości była najmniejsza,
 * pozwalając jednej trasie „poczekać" (ten sam punkt w kilku parach).
 *   D[i][j] = odległość(a_i, b_j) + min(D[i−1][j], D[i−1][j−1], D[i][j−1]),  wynik = D[ostatni][ostatni].
 * W przeciwieństwie do Frécheta sumuje wszystkie odstępy (mierzy podobieństwo „średnio", nie najgorszy moment).
 * Przy remisie wybieramy przekątną, potem krok w a, potem w b (to ustala liczbę par).
 */
export function dynamicTimeWarping(a: Points, b: Points): DtwResult {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return { distance: NaN, pathLength: 0, meanDistance: NaN };
  const cost = new Float64Array(n * m);
  const steps = new Int32Array(n * m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const d = distance(a[i], b[j]);
      const k = i * m + j;
      if (i === 0 && j === 0) {
        cost[k] = d;
        steps[k] = 1;
        continue;
      }
      let best = Infinity;
      let bestSteps = 0;
      const consider = (c: number, s: number): void => {
        if (c < best) {
          best = c;
          bestSteps = s;
        }
      };
      if (i > 0 && j > 0) consider(cost[k - m - 1], steps[k - m - 1]);
      if (i > 0) consider(cost[k - m], steps[k - m]);
      if (j > 0) consider(cost[k - 1], steps[k - 1]);
      cost[k] = d + best;
      steps[k] = bestSteps + 1;
    }
  }
  const total = cost[n * m - 1];
  const pathLength = steps[n * m - 1];
  return { distance: total, pathLength, meanDistance: total / pathLength };
}

// ═════════════════════════════ przepływy między strefami ═════════════════════════════

export type ZoneLabel = string | number;

export interface ZoneVisitRecord {
  zone: ZoneLabel;
  enter: number;
  exit: number;
  duration: number;
  /** true — wizytę przerwał koniec sesji (nie wiemy, jak długo jeszcze by trwała): obserwacja cenzurowana. */
  censored: boolean;
}

/**
 * Wizyty z próbek: kolejne próbki w tej samej strefie to jedna wizyta;
 *   wejście = chwila pierwszej próbki wizyty, wyjście = chwila pierwszej próbki poza nią (dla ostatniej wizyty — koniec sesji),
 *   ostatnia wizyta jest URWANA (censored), bo sesja skończyła się, zanim gracz wyszedł.
 * Próbka z null (poza strefami) kończy wizytę i sama wizytą nie jest.
 */
export function zoneVisitsFromSamples(times: ArrayLike<number>, zones: readonly (ZoneLabel | null)[], endTime: number): ZoneVisitRecord[] {
  if (times.length !== zones.length) throw new Error('zoneVisitsFromSamples: czasy i strefy mają różne długości');
  const visits: ZoneVisitRecord[] = [];
  let current: { zone: ZoneLabel; enter: number } | null = null;
  for (let i = 0; i < times.length; i++) {
    const z = zones[i];
    if (current && z === current.zone) continue;
    if (current) visits.push({ zone: current.zone, enter: current.enter, exit: times[i], duration: times[i] - current.enter, censored: false });
    current = z === null ? null : { zone: z, enter: times[i] };
  }
  if (current) visits.push({ zone: current.zone, enter: current.enter, exit: endTime, duration: endTime - current.enter, censored: true });
  return visits;
}

export interface TransitionTable {
  labels: ZoneLabel[];
  /** counts[i][j] = ile razy po wizycie w strefie i następna była w strefie j. */
  counts: number[][];
  /** Odsetki w wierszach: szansa, że następną strefą będzie j, gdy jesteśmy w i (NaN dla wiersza bez przejść). */
  proportions: number[][];
  /** Ile sesji skończyło się w danej strefie (ostatnia wizyta). */
  endings: number[];
  /** Ile sesji zaczęło się w danej strefie. */
  starts: number[];
}

/**
 * Tabela przejść między strefami (12.6): dla każdej sesji bierzemy kolejne strefy wizyt i liczymy pary (ta, następna).
 *   odsetek w wierszu = przejścia z i do j / wszystkie przejścia z i.
 * Strefy spoza listy `labels` pomijamy (przerywają łańcuch).
 */
export function transitionTable(sequences: readonly (readonly ZoneLabel[])[], labels: readonly ZoneLabel[]): TransitionTable {
  const index = new Map<ZoneLabel, number>();
  labels.forEach((l, i) => index.set(l, i));
  const L = labels.length;
  const counts = Array.from({ length: L }, () => new Array<number>(L).fill(0));
  const endings = new Array<number>(L).fill(0);
  const starts = new Array<number>(L).fill(0);
  for (const seq of sequences) {
    if (seq.length === 0) continue;
    const first = index.get(seq[0]);
    if (first !== undefined) starts[first]++;
    const last = index.get(seq[seq.length - 1]);
    if (last !== undefined) endings[last]++;
    for (let k = 1; k < seq.length; k++) {
      const from = index.get(seq[k - 1]);
      const to = index.get(seq[k]);
      if (from !== undefined && to !== undefined) counts[from][to]++;
    }
  }
  const proportions = counts.map((row) => {
    const total = row.reduce((a, b) => a + b, 0);
    return row.map((c) => (total > 0 ? c / total : NaN));
  });
  return { labels: [...labels], counts, proportions, endings, starts };
}

/**
 * Czasy przebywania w jednej strefie jako dane z cenzurowaniem (do survival.ts):
 *   czas = długość wizyty, zdarzenie = 1, gdy gracz WYSZEDŁ ze strefy, 0, gdy wizytę urwał koniec sesji.
 */
export function dwellTimeData(visitsBySession: readonly (readonly ZoneVisitRecord[])[], zone: ZoneLabel): { times: Float64Array; events: Uint8Array } {
  const times: number[] = [];
  const events: number[] = [];
  for (const visits of visitsBySession) {
    for (const v of visits) {
      if (v.zone !== zone) continue;
      times.push(v.duration);
      events.push(v.censored ? 0 : 1);
    }
  }
  return { times: Float64Array.from(times), events: Uint8Array.from(events) };
}

export interface DwellTimeSummary {
  zone: ZoneLabel;
  visits: number;
  censored: number;
  /** ZŁA mediana: zwykła mediana długości wizyt, urwane traktowane jak zakończone (zaniżona). */
  naiveMedian: number;
  /** Mediana Kaplana–Meiera (uwzględnia urwane wizyty) i jej przedział (Brookmeyer–Crowley). */
  median: number;
  lower: number;
  upper: number;
  level: number;
}

/** Mediana czasu w strefie z cenzurowaniem (zadanie lekcji 12.6) obok naiwnej mediany. */
export function dwellTimeSummary(visitsBySession: readonly (readonly ZoneVisitRecord[])[], zone: ZoneLabel, level = 0.95): DwellTimeSummary {
  const { times, events } = dwellTimeData(visitsBySession, zone);
  let censored = 0;
  for (let i = 0; i < events.length; i++) if (events[i] === 0) censored++;
  if (times.length === 0) return { zone, visits: 0, censored: 0, naiveMedian: NaN, median: NaN, lower: NaN, upper: NaN, level };
  const km = survivalQuantile(times, events, 0.5, level);
  return { zone, visits: times.length, censored, naiveMedian: median(times), median: km.time, lower: km.lower, upper: km.upper, level };
}
