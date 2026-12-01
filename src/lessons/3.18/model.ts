/**
 * Lekcja 3.18 — model: stałe, czyste obliczenia, bez tekstów.
 *
 * Chmura pozycji głowy przy długim stole w Warsztacie: normalny wielowymiarowy (x, y, z) w metrach.
 * Chmura powstaje z „maszyny”: każda pozycja ma trzy niezależne liczby a, c, e z dzwonu standardowego
 * (zapis w stanie lekcji), a współrzędne to środek + kolumny współczynników × (a, c, e):
 *   x = środek x + 0,8 × a;   z = środek z + 0,4 × a + 0,3 × c;   y = środek y + (−0,075) × a + … × c + … × e.
 * Kolejność (x, z, y) jest kolejnością rozkładu Choleskiego, więc ta sama chmura (te same a, c, e) pochyla się
 * i obraca przy zmianie korelacji — piaskownica i kroki liczą te same pozycje.
 */
import type { Vec3 } from '../../engine/types';
import { chi2Cdf, chi2Quantile, choleskyDecomposition, multivariateNormalDist, symmetricEigen } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── stałe lekcji ─────────────────────────────

export const N = 400; // pozycji w krokach
export const STREAM_DATA = 1;
export const STREAM_CLUSTER = 2;
export const STREAM_RING = 3;
/** Ziarno domyślne wybrane tak, by przebieg był „książkowy”: korelacja 0,81, 74% w elipsoidzie, 5% poza granicą 95%, skupisko maskuje 30% glitchów. */
export const DEFAULT_SEED_X = 292;

/** Środek chmury (m): Warsztat to [−7; 1,5; −4], głowa ok. 1,6 m. */
export const MU: Vec3 = [-7, 1.6, -4];
/** Odchylenia wzdłuż osi x, y, z (m). */
export const SD: Vec3 = [0.8, 0.25, 0.5];
export const R_XZ = 0.8;
export const R_XY = -0.3;
export const R_YZ = -0.5;

/** Maszyna 2D (podłoga): x = MU + A_X × a; z = MU + Z_A × a + Z_C × c. */
export const A_X = 0.8;
export const Z_A = 0.4;
export const Z_C = 0.3;
/** Maszyna bez wspólnego składnika (krok 1, część pierwsza): z = MU + SD_Z × c. */
export const Z_ALONE = SD[2];

/** Reguła z raportu: „którakolwiek współrzędna dalej niż 2 odchylenia od środka”. */
export const K_RULE = 2;
/** Poziom granicy odległości (95%). */
export const LEVEL = 0.95;

/** Glitch: wyniki z (+1,5; 0; −1,5) — na każdej osi osobno w normie. */
export const G_Z: Vec3 = [1.5, 0, -1.5];
/** Punkt wzdłuż stołu: wyniki z (+2,2; 0; +2,2). */
export const ALONG_Z: Vec3 = [2.2, 0, 2.2];
const devOf = (z: Vec3): Vec3 => [z[0] * SD[0], z[1] * SD[1], z[2] * SD[2]];
const atOf = (z: Vec3): Vec3 => [MU[0] + z[0] * SD[0], MU[1] + z[1] * SD[1], MU[2] + z[2] * SD[2]];
export const GLITCH_DEV = devOf(G_Z);
export const GLITCH = atOf(G_Z);
export const ALONG_DEV = devOf(ALONG_Z);
export const ALONG = atOf(ALONG_Z);

/** Przekrój: x = średnia + 1 odchylenie (−6,2 m); pas ±SLICE_HALF m do wyróżnienia pozycji. */
export const SLICE_Z = 1;
export const SLICE_X = MU[0] + SLICE_Z * SD[0];
export const SLICE_HALF = 0.12;

/** Pułapka 2: skupisko 40 glitchów wokół punktu glitcha (rozrzut 0,09 m na każdej osi). */
export const CLUSTER_N = 40;
export const CLUSTER_SD = 0.09;
/** Przeliczone w Pythonie (3 000 powtórzeń po 400 zwykłych + 40 glitchów): średnio 28,7% glitchów oznaczonych, gdy środek i kowariancja liczone z wszystkich; z czystych — 100%. */
export const MASK_RATE = 0.287;
export const MASK_REPS = 3000;
/** Liczba wymiarów chmury pozycji. */
export const DIM = 3;
/** Pułapka 1: pierścień wokół filaru, promień 1,5 m ± 0,15. */
export const RING_R = 1.5;
export const RING_SD = 0.15;
export const RING_N = 5000;
/** Przeliczone w Pythonie (pierścień 5 000 pozycji): korelacja |x| z |z| ≈ −0,84, a korelacja x–z ≈ 0,00. */
export const RING_ABS_CORR = -0.84;

/** Granice kąta kamery: widok z przodu (0°), z boku (90°), wzdłuż stołu (ok. 60°). */
export const ANGLE_MAX = 180;

// ───────────────────────────── niezależne liczby (a, c, e) ─────────────────────────────

/** Trzy niezależne liczby z dzwonu standardowego dla jednej pozycji. */
export type Latent = readonly [number, number, number];

export function drawLatent(rng: Rng, n: number): Latent[] {
  const out: Latent[] = [];
  for (let i = 0; i < n; i++) out.push([rng.normal(), rng.normal(), rng.normal()]);
  return out;
}

// ───────────────────────────── macierz kowariancji ─────────────────────────────

export type Mat = number[][];

/** Współczynniki wysokości y: y zależy od a i c tak, by przy korelacji 0,8 wyszły korelacje x–y −0,3 i y–z −0,5. */
export const Y_A = (R_XY * SD[1] * SD[0]) / A_X;
export const Y_C = (R_YZ * SD[1] * SD[2] - Y_A * Z_A) / Z_C;
export const Y_E = Math.sqrt(SD[1] * SD[1] - Y_A * Y_A - Y_C * Y_C);

/** Macierz współczynników L (wiersze x, z, y; kolumny a, c, e) dla korelacji x–z równej r. Współczynniki y stałe. */
export function loadings(r: number = R_XZ): Mat {
  const nominal = Math.abs(r - R_XZ) < 1e-9;
  const za = nominal ? Z_A : SD[2] * r;
  const zc = nominal ? Z_C : SD[2] * Math.sqrt(Math.max(0, 1 - r * r));
  return [
    [A_X, 0, 0],
    [za, zc, 0],
    [Y_A, Y_C, Y_E],
  ];
}

const IDX = [0, 2, 1]; // wiersz L → numer osi (x, z, y → 0, 2, 1)

/** Kowariancja (kolejność x, y, z) z macierzy współczynników L (kolejność x, z, y): L × Lᵀ. */
export function covFromLoadings(L: Mat): Mat {
  const out: Mat = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += L[i][k] * L[j][k];
      out[IDX[i]][IDX[j]] = s;
    }
  }
  return out;
}

/** Kowariancja z odchyleń i korelacji (kolejność x, y, z). */
export function covFromParams(sd: readonly number[], rxz: number, rxy: number, ryz: number): Mat {
  const r = [[1, rxy, rxz], [rxy, 1, ryz], [rxz, ryz, 1]];
  return r.map((row, i) => row.map((v, j) => v * sd[i] * sd[j]));
}

export const COV: Mat = covFromLoadings(loadings());
/** Rozkład z lekcji (do odległości Mahalanobisa bez ponownego rozkładu macierzy). */
export const MODEL = multivariateNormalDist(MU, COV);

export const STEP_ORDER = ['maszyna', 'parametry', 'cienie', 'odleglosc', 'odpowiedz', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
/** Korelacja pary osi (numery 0, 1, 2 = x, y, z) z macierzy kowariancji. */
export const corrOfCov = (c: Mat, i: number, j: number): number => c[i][j] / Math.sqrt(c[i][i] * c[j][j]);

/** Macierz współczynników z kowariancji (kolejność x, y, z) — rozkład Choleskiego w kolejności x, z, y. Rzuca wyjątek, gdy macierz nie jest dodatnio określona. */
export function loadingsFromCov(cov: Mat): Mat {
  const p = IDX.map((i) => IDX.map((j) => cov[i][j]));
  return choleskyDecomposition(p);
}

/** Pozycje (x, y, z) w metrach: środek + L × (a, c, e). */
export function positions(lat: readonly Latent[], L: Mat, mu: Vec3 = MU): Vec3[] {
  return lat.map(([a, c, e]) => [
    mu[0] + L[0][0] * a,
    mu[1] + L[2][0] * a + L[2][1] * c + L[2][2] * e,
    mu[2] + L[1][0] * a + L[1][1] * c,
  ]);
}

/** Podłoga w kroku 1: x i z z maszyny 2D; tilt 0 = bez wspólnego składnika, 1 = z pochyleniem. Wysokość nie istnieje (0). */
export function floorPositions(lat: readonly Latent[], tilt: number): Vec3[] {
  return lat.map(([a, c]) => [MU[0] + A_X * a, 0, MU[2] + (1 - tilt) * Z_ALONE * c + tilt * (Z_A * a + Z_C * c)]);
}

// ───────────────────────────── rachunki na danych ─────────────────────────────

export interface Moments {
  mean: Vec3;
  cov: Mat;
  sd: Vec3;
  corr: Mat;
}

/** Średnia, kowariancja (przez liczbę pozycji − 1), odchylenia i korelacje chmury trzech współrzędnych. */
export function momentsOf(pts: readonly Vec3[]): Moments {
  const n = pts.length;
  const mean: Vec3 = [0, 0, 0];
  for (const p of pts) for (let k = 0; k < 3; k++) mean[k] += p[k] / n;
  const cov: Mat = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pts) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] += ((p[i] - mean[i]) * (p[j] - mean[j])) / (n - 1);
  const sd: Vec3 = [Math.sqrt(cov[0][0]), Math.sqrt(cov[1][1]), Math.sqrt(cov[2][2])];
  const corr = cov.map((row, i) => row.map((v, j) => v / (sd[i] * sd[j])));
  return { mean, cov, sd, corr };
}

/** Korelacja dwóch kolumn liczona wprost (bez gotowych funkcji). */
export function corrOf(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i] / n;
    my += ys[i] / n;
  }
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

/** Odległość Mahalanobisa glitcha i punktu wzdłuż stołu (3 osie), liczona z rozkładu lekcji: 5,06 i 2,59. */
export const GLITCH_D3 = Math.sqrt(MODEL.mahalanobisSquared(GLITCH));
export const ALONG_D3 = Math.sqrt(MODEL.mahalanobisSquared(ALONG));

/** Reguła osi: którakolwiek współrzędna dalej niż K_RULE odchyleń od środka. */
export function axisFlag(p: Vec3, mean: readonly number[], sd: readonly number[]): boolean {
  for (let k = 0; k < 3; k++) if (Math.abs(p[k] - mean[k]) > K_RULE * sd[k]) return true;
  return false;
}

/** Kwadrat odległości Mahalanobisa punktu od środka chmury o zadanej kowariancji. */
export function mahalanobisSq(p: Vec3, mean: readonly number[], cov: Mat): number {
  return multivariateNormalDist(mean, cov).mahalanobisSquared(p);
}

/** Granica odległości Mahalanobisa obejmująca poziom `level` chmury w `dim` wymiarach: 1,96 / 2,45 / 2,80 dla 95%. */
export const radiusFor = (dim: number, level: number = LEVEL): number => Math.sqrt(chi2Quantile(level, dim));
/** Jaka część chmury leży w odległości Mahalanobisa ≤ radius od środka. */
export const insideShare = (dim: number, radius: number = K_RULE): number => chi2Cdf(radius * radius, dim);
export const R95_1 = radiusFor(1);
export const R95_2 = radiusFor(2);
export const R95_3 = radiusFor(3);

/** Przeliczone w Pythonie (scipy: prawdopodobieństwo prostopadłościanu ±2 odchylenia dla korelacji z lekcji): reguła osi oznacza 10,77% zwykłych pozycji. */
export const P_AXIS_RULE = 0.1077;
/** Gdyby osie były niezależne: 1 − (pokrycie ±2 odchyleń w jednym wymiarze)³ = 13,0%. */
/** Typowy rozrzut częstości (pierwiastek z p × (1 − p) / n) dla odsetka 73,9% w elipsoidzie przy 400 pozycjach. */
export const RIGHT_SD = Math.sqrt((insideShare(3) * (1 - insideShare(3))) / N);
export const P_AXIS_INDEP = 1 - insideShare(1) ** 3;

// ───────────────────────────── widok (kamera) i rzut na ekran ─────────────────────────────

/** Kamera na okręgu wokół chmury: az — kąt wokół pionu (0° z przodu, 90° z boku), el — wysokość nad poziomem. */
export interface View {
  az: number;
  el: number;
}
export const V_FRONT: View = { az: 0, el: 0 };
export const V_SIDE: View = { az: 90, el: 0 };
/** Stół biegnie pod kątem ok. 29° do osi x; patrząc pod kątem 60° patrzymy dokładnie wzdłuż niego (60,7° z rachunku). */
export const V_ALONG: View = { az: 60, el: 0 };
export const V_TOP: View = { az: 0, el: 90 };
export const V_OBLIQUE: View = { az: 35, el: 25 };

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Osie ekranu: w prawo, w górę (jednostkowe wektory w świecie). z góry (el = 90°) „góra ekranu” = −z. */
export function viewBasis(v: View): { right: Vec3; up: Vec3 } {
  const a = rad(v.az);
  const e = rad(v.el);
  return { right: [Math.cos(a), 0, -Math.sin(a)], up: [-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)] };
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const quad = (c: Mat, a: Vec3, b: Vec3): number => {
  let s = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += a[i] * c[i][j] * b[j];
  return s;
};

/** Kowariancja chmury widzianej z danego miejsca (dwie współrzędne ekranu). */
export function screenCov(cov: Mat, v: View): number[][] {
  const { right, up } = viewBasis(v);
  return [[quad(cov, right, right), quad(cov, right, up)], [quad(cov, up, right), quad(cov, up, up)]];
}

/** Odległość Mahalanobisa punktu (odchylenie od środka) w rzucie na ekran z danego miejsca — dwuwymiarowo. */
export function projectedDistance(cov: Mat, dev: Vec3, v: View): number {
  const { right, up } = viewBasis(v);
  const s = screenCov(cov, v);
  const q0 = dot(right, dev);
  const q1 = dot(up, dev);
  const det = s[0][0] * s[1][1] - s[0][1] * s[1][0];
  return Math.sqrt(Math.max(0, (s[1][1] * q0 * q0 - 2 * s[0][1] * q0 * q1 + s[0][0] * q1 * q1) / det));
}

/** Obrys elipsy 95% rzutu: punkty w płaszczyźnie ekranu przez `center`. */
export function projectionEllipse(cov: Mat, v: View, center: Vec3, segments = 64): Vec3[] {
  const { right, up } = viewBasis(v);
  const pts = multivariateNormalDist([0, 0], screenCov(cov, v)).ellipsePoints(LEVEL, segments);
  return pts.map(([h, u]) => [center[0] + h * right[0] + u * up[0], center[1] + h * right[1] + u * up[1], center[2] + h * right[2] + u * up[2]]);
}

/** Kąty całkowite (0…180°, patrzenie poziomo), przy których glitch leży poza elipsą 95% rzutu. */
export function anglesOutside(cov: Mat = COV, dev: Vec3 = GLITCH_DEV): number[] {
  const out: number[] = [];
  for (let az = 0; az <= ANGLE_MAX; az++) if (projectedDistance(cov, dev, { az, el: 0 }) > R95_2) out.push(az);
  return out;
}
export const OUTSIDE = anglesOutside();
export const ANGLE_LO = OUTSIDE[0];
export const ANGLE_HI = OUTSIDE[OUTSIDE.length - 1];

// ───────────────────────────── elipsoida ─────────────────────────────

export interface EllipsoidAxisSpec {
  dir: Vec3;
  half: number;
}

/** Osie elipsoidy o promieniu `radius` (odległość Mahalanobisa): kierunki i półosie, od najdłuższej. */
export function ellipsoidAxes(cov: Mat, radius: number): EllipsoidAxisSpec[] {
  const { values, vectors } = symmetricEigen(cov);
  return values.map((v, i) => ({ dir: [vectors[i][0], vectors[i][1], vectors[i][2]] as Vec3, half: radius * Math.sqrt(Math.max(0, v)) }));
}

/** Kąt (stopnie) osi stołu względem osi x w płaszczyźnie podłogi — główna oś chmury w rzucie z góry. */
export const TABLE_ANGLE = (() => {
  const { vectors } = symmetricEigen([[COV[0][0], COV[0][2]], [COV[2][0], COV[2][2]]]);
  return (Math.atan2(vectors[0][1], vectors[0][0]) * 180) / Math.PI;
})();

// ───────────────────────────── pułapki: pierścień i skupisko ─────────────────────────────

/** Pozycje na pierścieniu wokół filaru (kąty równomiernie rozłożone z losowym przesunięciem, promień 1,5 m ± 0,15). */
export function drawRing(rng: Rng, n: number, cx: number, cz: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const phi = (2 * Math.PI * (i + rng.float())) / n;
    const r = rng.normal(RING_R, RING_SD);
    out.push([cx + r * Math.cos(phi), rng.normal(MU[1], SD[1]), cz + r * Math.sin(phi)]);
  }
  return out;
}

/** Skupisko glitchów wokół punktu glitcha. */
export function drawCluster(rng: Rng, n: number = CLUSTER_N, center: Vec3 = GLITCH): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) out.push([rng.normal(center[0], CLUSTER_SD), rng.normal(center[1], CLUSTER_SD), rng.normal(center[2], CLUSTER_SD)]);
  return out;
}

/** Ile punktów z `pts` leży dalej niż granica 95% (3D) od środka i kowariancji — flagi dla każdego punktu. */
export function flagsByDistance(pts: readonly Vec3[], mean: readonly number[], cov: Mat, radius: number = R95_3): boolean[] {
  const dist = multivariateNormalDist(mean, cov);
  const r2 = radius * radius;
  return pts.map((p) => dist.mahalanobisSquared(p) > r2);
}
