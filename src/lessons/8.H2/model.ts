/**
 * LEKCJA 8.H2 „Test najbliższego sąsiada (Clarka–Evansa)” — model: stałe dane kroków (30 przenikań w Warsztacie),
 * czyste rachunki (odległości do najbliższego sąsiada, wzór Clarka–Evansa) i generatory światów do symulacji,
 * pułapek, zadań i piaskownicy. Bez tekstów. Specyfikacja: docs/specs/8.H2.md.
 */
import type { Rng } from '../../stats/rng';
import { clarkEvans, nearestNeighborDistances, quadratCountTest, type TestResult } from '../../stats/htest';
import { logGamma } from '../../stats/special';
import { boxVolume, randomPointInBox, randomUnitVector, regularEvents, homogeneousPoissonEvents, zoneBox, type Box3, type Vec3, type ZoneId } from '../../world';

export const WARSZTAT: Box3 = zoneBox('warsztat');
export const VOLUME = boxVolume(WARSZTAT);
export const DEFAULT_SEED_H2 = 3;
export const ALPHA = 0.05;
/** Para „tuż obok”: sąsiad bliżej niż tyle metrów (pomarańczowe odcinki). */
export const PAIR_MAX = 0.45;
export const SIM_RESAMPLES = 999;

export const STREAM_SANDBOX = 2;
export const STREAM_SANDBOX_SIM = 3;
export const STREAM_TRAP_WALLS = 4;
export const STREAM_TRAP_TRAFFIC = 5;
export const STREAM_DUPLICATES = 6;
export const STREAM_CLOSE = 7;

/** 30 przenikań przez obiekt w Warsztacie (x, y, z w metrach; zaokrąglone do 0,1 m). */
export const POINTS: Vec3[] = [
  [-7.5, 2.0, -5.6], [-7.7, 2.3, -5.4], [-6.6, 1.4, -6.7], [-6.9, 1.7, -6.6], [-4.7, 0.5, -2.3], [-4.9, 0.5, -2.1], [-6.3, 2.1, -7.5], [-6.0, 2.0, -7.6], [-6.4, 1.6, -4.8], [-6.4, 1.5, -4.5],
  [-6.3, 2.3, -6.7], [-6.2, 2.0, -6.7], [-8.6, 1.3, -2.5], [-8.5, 1.1, -2.7], [-9.9, 0.4, -2.0], [-8.0, 1.0, -5.2], [-8.6, 2.8, -0.5], [-4.4, 2.2, -2.8], [-6.6, 1.2, -2.4], [-6.8, 2.3, -2.1],
  [-6.3, 1.5, -2.2], [-5.5, 2.1, -6.8], [-8.5, 2.0, -2.5], [-6.4, 2.0, -0.6], [-9.6, 1.5, -5.3], [-9.9, 2.0, -7.6], [-9.8, 0.8, -7.3], [-5.6, 0.0, -2.8], [-8.0, 2.9, -3.4], [-6.0, 2.6, -6.2],
];

/** Komórki szarego odczytu (test zliczeń z 8.H1): 2 × 3 × 2 m — cała wysokość Warsztatu, 3 × 4 komórki w rzucie. */
export const CELL: Vec3 = [2, 3, 2];

export interface Data {
  points: Vec3[];
}

export const lessonData = (): Data => ({ points: POINTS.map((p) => [p[0], p[1], p[2]] as Vec3) });

/** Test Clarka–Evansa na stronę „skupione” (sąsiedzi bliżej niż przy przypadku), bez poprawki brzegowej. */
export const ceTest = (d: Data): TestResult => clarkEvans(d.points, VOLUME, { alternative: 'less' });

// ───────────────────────────── stałe wzoru (3D) ─────────────────────────────

/** Oczekiwana odległość do najbliższego sąsiada = C3 / pierwiastek sześcienny z gęstości; C3 = Γ(4/3) × (4π/3)^(−1/3) ≈ 0,554. */
export const C3 = Math.exp(logGamma(4 / 3)) * ((4 * Math.PI) / 3) ** (-1 / 3);
/** Odchylenie odległości przy przypadku / jej średnia: pierwiastek(Γ(5/3) − Γ(4/3)²) / Γ(4/3) ≈ 0,363. */
export const SD_RATIO = Math.sqrt(Math.exp(logGamma(5 / 3)) - Math.exp(2 * logGamma(4 / 3))) / Math.exp(logGamma(4 / 3));

export interface Formula {
  n: number;
  volume: number;
  density: number;
  cbrtDensity: number;
  expected: number;
  sd: number;
  se: number;
}

export function formulaFor(n: number, volume: number): Formula {
  const density = n / volume;
  const cbrtDensity = Math.cbrt(density);
  const expected = C3 / cbrtDensity;
  const sd = SD_RATIO * expected;
  return { n, volume, density, cbrtDensity, expected, sd, se: sd / Math.sqrt(n) };
}

export const FORMULA = formulaFor(POINTS.length, VOLUME);

// ───────────────────────────── poprawka pasa brzegowego ─────────────────────────────

/** Ile zdarzeń odniesienia uznajemy za „kilkanaście” (próg sensownego wyniku poprawki). */
export const BORDER_MIN_USED = 12;
/** Szerokość pasa jak w clarkEvansCorrected: 2 × oczekiwana odległość do najbliższego sąsiada. */
export const borderBuffer = (n: number, volume: number): number => 2 * formulaFor(n, volume).expected;
/** Oczekiwana liczba zdarzeń dalej od każdej ściany niż pas (przy rozsianiu jednostajnym). */
export function borderExpectedUsed(n: number, box: Box3): number {
  const b = borderBuffer(n, boxVolume(box));
  let inner = 1;
  for (let k = 0; k < 3; k++) inner *= Math.max(0, box.max[k] - box.min[k] - 2 * b);
  return (n * inner) / boxVolume(box);
}
/** Najmniejsza liczba zdarzeń (na siatce suwaka piaskownicy), przy której poprawka zostawia średnio co najmniej BORDER_MIN_USED zdarzeń; brak → NaN. */
export function borderMinEvents(box: Box3, from = 10, to = 150, step = 5): number {
  for (let n = from; n <= to; n += step) if (borderExpectedUsed(n, box) >= BORDER_MIN_USED) return n;
  return NaN;
}

// ───────────────────────────── odległości ─────────────────────────────

export interface Neighbours {
  dist: number[];
  /** Numer najbliższego sąsiada (przy remisie — pierwszy na liście). */
  nb: number[];
  sum: number;
  mean: number;
  close: number;
}

export function neighbours(points: readonly Vec3[]): Neighbours {
  const dist = Array.from(nearestNeighborDistances(points));
  const nb = points.map((p, i) => {
    let best = -1;
    let bd = Infinity;
    points.forEach((q, j) => {
      if (j === i) return;
      const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (d < bd - 1e-12) {
        bd = d;
        best = j;
      }
    });
    return best;
  });
  const sum = dist.reduce((a, b) => a + b, 0);
  return { dist, nb, sum, mean: sum / points.length, close: dist.filter((d) => d < PAIR_MAX).length };
}

export const DATA_NN = neighbours(POINTS);

/** Szary odczyt: liczby zdarzeń w komórkach 2 × 3 × 2 m i test zliczeń (strona „skupione”). */
export function cellCounts(points: readonly Vec3[]): number[] {
  const nx = Math.round((WARSZTAT.max[0] - WARSZTAT.min[0]) / CELL[0]);
  const nz = Math.round((WARSZTAT.max[2] - WARSZTAT.min[2]) / CELL[2]);
  const out = new Array<number>(nx * nz).fill(0);
  for (const p of points) {
    const ix = Math.min(nx - 1, Math.floor((p[0] - WARSZTAT.min[0]) / CELL[0]));
    const iz = Math.min(nz - 1, Math.floor((p[2] - WARSZTAT.min[2]) / CELL[2]));
    out[ix * nz + iz]++;
  }
  return out;
}
export const QUADRAT = quadratCountTest(cellCounts(POINTS), 'greater');

/** Średnia odległość do najbliższego sąsiada dla punktów zapisanych płasko [x0, y0, z0, x1, …] (bez alokacji). */
export function meanNearest(buf: Float64Array, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i++) {
    let best = Infinity;
    const xi = buf[3 * i];
    const yi = buf[3 * i + 1];
    const zi = buf[3 * i + 2];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = buf[3 * j] - xi;
      const dy = buf[3 * j + 1] - yi;
      const dz = buf[3 * j + 2] - zi;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    total += Math.sqrt(best);
  }
  return total / n;
}

/** Wypełnia bufor n jednostajnymi punktami pudełka. */
export function fillUniform(buf: Float64Array, n: number, box: Box3, rng: Rng): void {
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) buf[3 * i + k] = box.min[k] + rng.float() * (box.max[k] - box.min[k]);
}

/** Jedno rozsianie: średnia odległość n jednostajnych punktów w pudełku (bufor wielokrotnego użytku). */
export function uniformMeanDraw(n: number, box: Box3): (rng: Rng) => number {
  const buf = new Float64Array(3 * n);
  return (rng) => {
    fillUniform(buf, n, box, rng);
    return meanNearest(buf, n);
  };
}

export function nullMeans(n: number, box: Box3, rng: Rng, count: number): Float64Array {
  const draw = uniformMeanDraw(n, box);
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) out[i] = draw(rng);
  return out;
}

export function quantile(values: ArrayLike<number>, q: number): number {
  const s = Float64Array.from(values).sort();
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (pos - lo);
}

export const meanOf = (xs: ArrayLike<number>): number => {
  let t = 0;
  for (let i = 0; i < xs.length; i++) t += xs[i];
  return t / xs.length;
};

// ───────────────────────────── stoły i strefy ─────────────────────────────

export type SandboxZone = 'warsztat' | 'taras' | 'arena';
export const ZONE_LIST: SandboxZone[] = ['warsztat', 'taras', 'arena'];
export const boxOf = (z: ZoneId): Box3 => zoneBox(z);

/** Cztery stoły (tylko orientacja): położenia jako ułamki pudełka strefy; w Warsztacie x = −8,5, z = −7, −5, −3, −1. */
export const TABLE_SIZE: [number, number] = [1.2, 1];
export const TABLE_HEIGHT = 0.8;
export function tablesIn(box: Box3): Vec3[] {
  return [0.125, 0.375, 0.625, 0.875].map((f) => [box.min[0] + 0.25 * (box.max[0] - box.min[0]), TABLE_HEIGHT, box.min[2] + f * (box.max[2] - box.min[2])] as Vec3);
}
export const TABLES = tablesIn(WARSZTAT);

const inside = (p: Vec3, b: Box3): boolean => p.every((v, k) => v >= b.min[k] && v <= b.max[k]);

// ───────────────────────────── układy do piaskownicy ─────────────────────────────

export type Pattern = 'losowy' | 'pary' | 'skupiska' | 'regularny' | 'stoly';
export const CLUSTER_SIZE = 6;

/** Punkt w odległości `dist` od `p` w losowym kierunku 3D, wewnątrz pudełka (najwyżej 50 prób, potem sam środek). */
function partnerOf(p: Vec3, dist: number, box: Box3, rng: Rng): Vec3 {
  for (let t = 0; t < 50; t++) {
    const u = randomUnitVector(rng);
    const q: Vec3 = [p[0] + dist * u[0], p[1] + dist * u[1], p[2] + dist * u[2]];
    if (inside(q, box)) return q;
  }
  return [p[0], p[1], p[2]];
}

export function drawPattern(pattern: Pattern, n: number, box: Box3, zone: ZoneId, spread: number, rng: Rng): Vec3[] {
  switch (pattern) {
    case 'pary': {
      const out: Vec3[] = [];
      while (out.length < n) {
        const p = randomPointInBox(box, rng);
        out.push(p);
        if (out.length < n) out.push(partnerOf(p, spread, box, rng));
      }
      return out;
    }
    case 'skupiska': {
      const out: Vec3[] = [];
      let c: Vec3 = box.min;
      for (let i = 0; i < n; i++) {
        if (i % CLUSTER_SIZE === 0) c = randomPointInBox(box, rng);
        let p: Vec3 = c;
        for (let t = 0; t < 50; t++) {
          const q: Vec3 = [rng.normal(c[0], spread), rng.normal(c[1], spread), rng.normal(c[2], spread)];
          if (inside(q, box)) {
            p = q;
            break;
          }
        }
        out.push(p);
      }
      return out;
    }
    case 'regularny': {
      const minDistance = 0.7 * Math.cbrt(boxVolume(box) / n);
      return regularEvents({ count: n, minDistance, region: [zone] }, rng).events.map((e) => e.pos);
    }
    case 'stoly': {
      const tables = tablesIn(box);
      const w = (p: Vec3): number => 1 + 5 * Math.max(...tables.map((t) => Math.exp(-((p[0] - t[0]) ** 2 + (p[2] - t[2]) ** 2) / (2 * 0.8 * 0.8))));
      const out: Vec3[] = [];
      while (out.length < n) {
        const p = randomPointInBox(box, rng);
        if (rng.float() * 6 < w(p)) out.push(p);
      }
      return out;
    }
    default:
      return homogeneousPoissonEvents({ region: [zone], fixedCount: n }, rng).events.map((e) => e.pos);
  }
}

/** Duplikaty: ostatnie d zapisów zastąpione kopiami pierwszych d (najwyżej połowa zapisów). */
export function withDuplicates(points: readonly Vec3[], d: number): { points: Vec3[]; used: number } {
  const used = Math.max(0, Math.min(Math.round(d), Math.floor(points.length / 2)));
  const out = points.map((p) => [p[0], p[1], p[2]] as Vec3);
  for (let j = 0; j < used; j++) out[out.length - used + j] = [...out[j]] as Vec3;
  return { points: out, used };
}

// ───────────────────────────── pułapka 1: ściany ─────────────────────────────

export const WALL_DAYS = 100;
export const WALL_NULLS = 999;
export const WALL_ZONES: Array<{ zone: SandboxZone; n: number }> = [
  { zone: 'warsztat', n: 30 },
  { zone: 'taras', n: 40 },
];

export interface WallWorlds {
  n: number;
  box: Box3;
  formula: Formula;
  /** Średnia odległość w każdym ze 100 „dni” (czysty przypadek). */
  days: Float64Array;
  /** Pierwszy dzień do pokazania. */
  example: Vec3[];
  /** Granica „równomierne” z symulacji w tej bryle: 95. centyl średnich z rozsiań. */
  simUpper: number;
}

export function wallWorlds(zone: SandboxZone, n: number, rng: Rng): WallWorlds {
  const box = boxOf(zone);
  const buf = new Float64Array(3 * n);
  const days = new Float64Array(WALL_DAYS);
  let example: Vec3[] = [];
  for (let d = 0; d < WALL_DAYS; d++) {
    fillUniform(buf, n, box, rng);
    days[d] = meanNearest(buf, n);
    if (d === 0) example = Array.from({ length: n }, (_, i) => [buf[3 * i], buf[3 * i + 1], buf[3 * i + 2]] as Vec3);
  }
  const sims = nullMeans(n, box, rng, WALL_NULLS);
  return { n, box, formula: formulaFor(n, boxVolume(box)), days, example, simUpper: quantile(sims, 1 - ALPHA) };
}

/** z ze wzoru bez ścian i próg „równomierne” (dwustronnie 5%: z > 1,96). */
export const Z_CRIT = 1.959963984540054;
export const zOf = (mean: number, f: Formula): number => (mean - f.expected) / f.se;

// ───────────────────────────── pułapka 2: nierówny ruch ─────────────────────────────

export const TRAFFIC_VALUES = [1, 2, 3, 4, 6, 8];
export const TRAFFIC_WORLDS = 1000;
/** Granica stanowisk: x < −7 (połowa Warsztatu przy stołach). */
export const TRAFFIC_SPLIT = (WARSZTAT.min[0] + WARSZTAT.max[0]) / 2;

export interface TrafficWorlds {
  /** Średnia odległość z symulacji jednostajnej (odniesienie R) i jej 5. centyl (próg alarmu). */
  nullMean: number;
  simLower: number;
  /** Dla każdego k: średnie R względem symulacji i odsetek alarmów. */
  ratio: number[];
  alarm: number[];
  /** Pierwszy świat przy każdym k (na scenę). */
  examples: Vec3[][];
}

function trafficPoint(u: number, v: number, w: number, s: number, k: number): Vec3 {
  const half = TRAFFIC_SPLIT - WARSZTAT.min[0];
  const x = s < k / (k + 1) ? WARSZTAT.min[0] + half * u : TRAFFIC_SPLIT + half * u;
  return [x, WARSZTAT.min[1] + v * (WARSZTAT.max[1] - WARSZTAT.min[1]), WARSZTAT.min[2] + w * (WARSZTAT.max[2] - WARSZTAT.min[2])];
}

export function trafficWorlds(rng: Rng, worlds = TRAFFIC_WORLDS): TrafficWorlds {
  const n = POINTS.length;
  const sims = nullMeans(n, WARSZTAT, rng, worlds);
  const nullMean = meanOf(sims);
  const simLower = quantile(sims, ALPHA);
  const sums = TRAFFIC_VALUES.map(() => 0);
  const alarms = TRAFFIC_VALUES.map(() => 0);
  const examples: Vec3[][] = TRAFFIC_VALUES.map(() => []);
  const u = new Float64Array(4 * n);
  const buf = new Float64Array(3 * n);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < u.length; i++) u[i] = rng.float();
    TRAFFIC_VALUES.forEach((k, s) => {
      for (let i = 0; i < n; i++) {
        const p = trafficPoint(u[4 * i], u[4 * i + 1], u[4 * i + 2], u[4 * i + 3], k);
        buf.set(p, 3 * i);
        if (w === 0) examples[s].push(p);
      }
      const m = meanNearest(buf, n);
      sums[s] += m;
      if (m <= simLower) alarms[s]++;
    });
  }
  return { nullMean, simLower, ratio: sums.map((t) => t / worlds / nullMean), alarm: alarms.map((a) => a / worlds), examples };
}

// ───────────────────────────── zadanie 3: duplikaty ─────────────────────────────

export const DUP_VALUES = [0, 1, 2, 3, 4, 5];
export const DUP_WORLDS = 2000;
export const DUP_THRESHOLD = 0.25;

/** Odsetek alarmów „skupione” (symulacja w bryle, jednostronnie 5%) przy każdej liczbie duplikatów — wspólne liczby losowe. */
export function duplicateRates(rng: Rng, worlds = DUP_WORLDS): number[] {
  const n = POINTS.length;
  const lower = quantile(nullMeans(n, WARSZTAT, rng, worlds), ALPHA);
  const alarms = DUP_VALUES.map(() => 0);
  const base = new Float64Array(3 * n);
  const buf = new Float64Array(3 * n);
  for (let w = 0; w < worlds; w++) {
    fillUniform(base, n, WARSZTAT, rng);
    DUP_VALUES.forEach((d, s) => {
      buf.set(base);
      for (let j = 0; j < d; j++) buf.copyWithin(3 * (n - d + j), 3 * j, 3 * j + 3);
      if (meanNearest(buf, n) <= lower) alarms[s]++;
    });
  }
  return alarms.map((a) => a / worlds);
}

// ───────────────────────────── zadanie 4: bliskie pary przy przypadku ─────────────────────────────

export const CLOSE_WORLDS = 999;

/** Średnio ile z n zdarzeń ma sąsiada bliżej niż PAIR_MAX, gdy rozsiać je czysto losowo w Warsztacie. */
export function chanceClose(rng: Rng, worlds = CLOSE_WORLDS, n = POINTS.length): number {
  let total = 0;
  for (let w = 0; w < worlds; w++) {
    const pts = Array.from({ length: n }, () => randomPointInBox(WARSZTAT, rng));
    total += neighbours(pts).close;
  }
  return total / worlds;
}

// ───────────────────────────── zadanie 1: Tunel ─────────────────────────────

export const TUNEL: Box3 = zoneBox('tunel');
export const TUNEL_Z = [-3.5, -3.2, -1.0, 0.2, 0.6];
export const TUNEL_POINTS: Vec3[] = TUNEL_Z.map((z) => [0, 1, z] as Vec3);
