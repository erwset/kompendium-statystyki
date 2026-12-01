/**
 * LEKCJA 8.H3 „Funkcja K Ripleya z kopertą Monte Carlo” — model: stałe dane kroków (60 przycięć w Warsztacie),
 * czyste rachunki (K, L − r z poprawką przesunięciową, koperta z rozsiań, odczyt skali) i generatory światów
 * do pułapek, zadań i piaskownicy. Bez tekstów. Specyfikacja: docs/specs/8.H3.md.
 */
import { makeEnv } from '../../engine/env';
import { gridRuns } from '../../engine/format';
import { makeResult, step, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { boxVolume, zoneBox, type Box3, type Vec3 } from '../../world';

export const WARSZTAT: Box3 = zoneBox('warsztat');
export const VOLUME = boxVolume(WARSZTAT);
export const SIDE: Vec3 = [0, 1, 2].map((k) => WARSZTAT.max[k] - WARSZTAT.min[k]) as Vec3;
export const DEFAULT_SEED_H3 = 12;

/** Promienie 0,25–3 m co 0,25 m (12 promieni) — ustalone przed policzeniem krzywej. */
export const RADII: number[] = Array.from({ length: 12 }, (_, i) => 0.25 * (i + 1));
export const R_MAX = RADII[RADII.length - 1];
/** Promień z przykładu w krokach 2–3 i w odpowiedniku symulacyjnym. */
export const R_FOCUS = 1;
export const ENVELOPE_SIMS = 99;
export const SIM_RESAMPLES = 999;
/** Zdarzenie z kroku 2 (numer 7, czyli indeks 6). */
export const EXAMPLE_EVENT = 6;
/** Para odległa dokładnie o promień (0,6; 0,8 m) trafia do kuli — tolerancja na błąd zapisu liczb. */
export const TIE_EPS = 1e-9;
/** Objętość kuli o promieniu 1 m. */
export const BALL_1 = (4 * Math.PI) / 3;
export const ballVolume = (r: number): number => BALL_1 * r ** 3;

export const STREAM_ENVELOPE = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_SANDBOX_ENV = 3;
export const STREAM_TRAP_WORLDS = 4;
export const STREAM_SPREAD = 5;
export const STREAM_NORTH = 6;
export const STREAM_REF = 7;
export const STREAM_NN_REF = 8;
/** Koperta „referencyjna” zadania 3 i pułapki 1 — stała, żeby odpowiedzi nie zależały od ziarna koperty. */
export const REF_ENV_SEED = 1;
export const REF_ENV_STREAM_TASK = 21;
export const REF_ENV_STREAM_TRAP = 22;

/** 60 przycięć obrazu w Warsztacie (x, y, z w metrach; po 12 wokół czterech stołów + 12 losowych; zaokrąglone do 0,1 m). */
export const POINTS: Vec3[] = [
  [-9, 0.8, -6.6], [-8.2, 1.5, -6.4], [-8.8, 1, -6.1], [-7.5, 1.3, -7.2], [-9.1, 1.7, -6.4], [-9.5, 1.2, -7.2], [-8.9, 1.1, -6.9], [-8.2, 1.2, -6.9], [-8.3, 1.4, -7.5], [-8.7, 0.9, -6.6], [-9.3, 1.2, -6.5], [-8.7, 0.9, -6.7],
  [-6.2, 0.8, -5.9], [-6.2, 1.6, -5.6], [-6.7, 1.3, -6.7], [-5.5, 1.2, -7.2], [-5.6, 1.1, -5.4], [-6.2, 1.4, -6.7], [-5.7, 0.9, -5.1], [-5.2, 1.9, -5.6], [-5, 1.5, -6.4], [-5.5, 1.6, -6.2], [-5.4, 1.2, -5.6], [-5.7, 1.2, -5.9],
  [-8.4, 0.9, -1.5], [-9.3, 0.8, -2.8], [-7.9, 1.1, -2.6], [-9.2, 1.3, -2.6], [-9.3, 1.4, -2.7], [-8.7, 1.2, -2.3], [-8.5, 1.6, -2.3], [-9.3, 0.6, -2.1], [-8.7, 1.3, -2.3], [-8.8, 1, -2.3], [-8.4, 1.1, -1.9], [-7.4, 1.3, -2.9],
  [-4.5, 1.3, -2.1], [-5, 1.2, -1.9], [-5.9, 0.9, -1.5], [-4.9, 1.1, -1.2], [-4.4, 0.8, -1.3], [-5.7, 0.9, -2.1], [-5.5, 1.3, -1.8], [-5.5, 1.4, -1.3], [-5, 1.3, -1.2], [-4.4, 1.4, -1.4], [-5.1, 0.9, -1.7], [-5, 1.4, -0.6],
  [-7.7, 2.1, -5.3], [-5.1, 0.7, -1], [-7, 2.2, -3.7], [-8.1, 1.5, -7.6], [-9.7, 1.6, -4.2], [-5, 0.1, -3.5], [-7.1, 1.8, -2.2], [-6.9, 1.7, -4.1], [-6.3, 0.7, -3.6], [-6, 0.6, -0.1], [-5.5, 2.9, -5.6], [-7.3, 0.8, -7.6],
];
export const N = POINTS.length;
/** Skład danych: po CLUSTER_SIZE przycięć wokół każdego z czterech stołów i RANDOM_POINTS losowych. */
export const CLUSTER_SIZE = 12;
export const RANDOM_POINTS = 12;

/** Środki czterech stołów (x, z) — tylko orientacja i środki skupisk; przycięcia wokół stołu leżą na wysokości CLUSTER_Y. */
export const TABLE_XZ: Array<[number, number]> = [[-8.5, -6.5], [-5.5, -6], [-8.5, -2], [-5.5, -1.5]];
export const TABLE_Y = 0.8;
export const CLUSTER_Y = 1.2;
export const TABLE_SIZE: [number, number] = [1.2, 1];

export interface Data {
  points: Vec3[];
}
export const lessonData = (): Data => ({ points: POINTS.map((p) => [p[0], p[1], p[2]] as Vec3) });

export const dist3 = (p: ArrayLike<number>, q: ArrayLike<number>): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

// ───────────────────────────── K i L − r z poprawką przesunięciową ─────────────────────────────

export const flatten = (points: readonly Vec3[]): Float64Array => {
  const out = new Float64Array(3 * points.length);
  points.forEach((p, i) => out.set(p, 3 * i));
  return out;
};

/**
 * Sumy po parach (bliżej niż kolejne promienie): `sumW[k]` — suma wag UPORZĄDKOWANYCH par (każda para dwa razy),
 * `pairs[k]` — liczba par (nieuporządkowanych, bez wag). Waga pary = objętość Warsztatu / objętość części wspólnej
 * Warsztatu i jego kopii przesuniętej o wektor między przycięciami (poprawka przesunięciowa).
 */
export function pairSums(buf: ArrayLike<number>, n: number, radii: readonly number[], sumW: Float64Array, pairs?: Float64Array): void {
  const m = radii.length;
  sumW.fill(0);
  pairs?.fill(0);
  const bin = new Float64Array(m);
  const cnt = new Float64Array(m);
  const r2 = radii.map((r) => r * r + TIE_EPS);
  const rmax2 = r2[m - 1];
  for (let i = 0; i < n; i++) {
    const xi = buf[3 * i];
    const yi = buf[3 * i + 1];
    const zi = buf[3 * i + 2];
    for (let j = i + 1; j < n; j++) {
      const dx = xi - buf[3 * j];
      const dy = yi - buf[3 * j + 1];
      const dz = zi - buf[3 * j + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > rmax2) continue;
      let k = 0;
      while (d2 > r2[k]) k++;
      bin[k] += VOLUME / ((SIDE[0] - Math.abs(dx)) * (SIDE[1] - Math.abs(dy)) * (SIDE[2] - Math.abs(dz)));
      cnt[k]++;
    }
  }
  let cw = 0;
  let cc = 0;
  for (let k = 0; k < m; k++) {
    cw += bin[k];
    cc += cnt[k];
    sumW[k] = 2 * cw;
    if (pairs) pairs[k] = cc;
  }
}

/** L(r) − r dla zbioru n punktów zapisanych płasko; wynik w `out` (bez alokacji poza sumami). */
export function lMinusR(buf: ArrayLike<number>, n: number, radii: readonly number[], out: Float64Array, tmp: Float64Array = new Float64Array(radii.length)): void {
  pairSums(buf, n, radii, tmp);
  const norm = VOLUME / (n * (n - 1));
  for (let k = 0; k < radii.length; k++) out[k] = Math.cbrt((norm * tmp[k]) / BALL_1) - radii[k];
}

export interface KRow {
  r: number;
  /** Pary bliżej niż r (nieuporządkowane, bez wag). */
  pairs: number;
  /** Suma wag uporządkowanych par. */
  sumW: number;
  /** Średnia liczba sąsiadów w kuli (z wagami brzegowymi). */
  avg: number;
  K: number;
  L: number;
  lMinusR: number;
  /** Średnia liczba sąsiadów przy czystym przypadku: gęstość × objętość kuli. */
  chance: number;
}

export const densityOf = (n: number, volume: number = VOLUME): number => (n - 1) / volume;

/** Wiersze K i L − r dla zbioru punktów (rozbite na składniki do kroków i testów). */
export function kRows(points: readonly Vec3[], radii: readonly number[] = RADII): KRow[] {
  const n = points.length;
  const sumW = new Float64Array(radii.length);
  const pairs = new Float64Array(radii.length);
  pairSums(flatten(points), n, radii, sumW, pairs);
  const dens = densityOf(n);
  return radii.map((r, k) => {
    const avg = sumW[k] / n;
    const K = avg / dens;
    const L = Math.cbrt(K / BALL_1);
    return { r, pairs: pairs[k], sumW: sumW[k], avg, K, L, lMinusR: L - r, chance: dens * ballVolume(r) };
  });
}

export const DATA_ROWS: KRow[] = kRows(POINTS);
export const DATA_CURVE: number[] = DATA_ROWS.map((r) => r.lMinusR);
export const rowAt = (rows: readonly KRow[], r: number): KRow => rows.find((x) => Math.abs(x.r - r) < 1e-9) ?? rows[0];

/** Sąsiedzi punktu `i` w kuli o promieniu r (numery). */
export function neighboursIn(points: readonly Vec3[], i: number, r: number): number[] {
  const out: number[] = [];
  points.forEach((q, j) => {
    if (j !== i && dist3(points[i], q) * dist3(points[i], q) <= r * r + TIE_EPS) out.push(j);
  });
  return out;
}

/** Najbliższy sąsiad punktu `i` (przy remisie — pierwszy). */
export function nearestOf(points: readonly Vec3[], i: number): number {
  let best = -1;
  let bd = Infinity;
  points.forEach((q, j) => {
    if (j === i) return;
    const d = dist3(points[i], q);
    if (d < bd - 1e-12) {
      bd = d;
      best = j;
    }
  });
  return best;
}

/** Przykład wagi brzegowej: para (i, j) — różnice współrzędnych, część wspólna i waga. */
export function weightExample(points: readonly Vec3[], i: number, j: number): { delta: Vec3; overlap: number; weight: number } {
  const delta = [0, 1, 2].map((k) => Math.round(Math.abs(points[i][k] - points[j][k]) * 10) / 10) as Vec3;
  const overlap = (SIDE[0] - delta[0]) * (SIDE[1] - delta[1]) * (SIDE[2] - delta[2]);
  return { delta, overlap, weight: VOLUME / overlap };
}

/** Jaka część kuli (środek `p`, promień r) leży poza pudełkiem — siatka 16 × 16 × 16 w sześcianie opisanym na kuli. */
export function outsideShare(p: Vec3, r: number, box: Box3 = WARSZTAT, g = 16): number {
  let inBall = 0;
  let out = 0;
  for (let a = 0; a < g; a++) {
    for (let b = 0; b < g; b++) {
      for (let c = 0; c < g; c++) {
        const q: Vec3 = [p[0] + r * (2 * ((a + 0.5) / g) - 1), p[1] + r * (2 * ((b + 0.5) / g) - 1), p[2] + r * (2 * ((c + 0.5) / g) - 1)];
        if (dist3(p, q) > r) continue;
        inBall++;
        if (q.some((v, k) => v < box.min[k] || v > box.max[k])) out++;
      }
    }
  }
  return inBall === 0 ? 0 : out / inBall;
}

// ───────────────────────────── koperta z rozsiań ─────────────────────────────

export function fillUniform(buf: Float64Array, n: number, rng: Rng, box: Box3 = WARSZTAT): void {
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) buf[3 * i + k] = box.min[k] + rng.float() * (box.max[k] - box.min[k]);
}

export interface Envelope {
  /** Krzywe L − r z kolejnych rozsiań (po jednej liczbie na promień). */
  curves: number[][];
  lower: number[];
  upper: number[];
}

export function envelopeOf(curves: readonly number[][]): Envelope {
  const lower = RADII.map((_, k) => Math.min(...curves.map((c) => c[k])));
  const upper = RADII.map((_, k) => Math.max(...curves.map((c) => c[k])));
  return { curves: curves.map((c) => [...c]), lower, upper };
}

/** `sims` rozsiań n punktów w bryle Warsztatu: krzywe L − r i koperta (najmniejsza i największa przy każdym promieniu). */
export function drawEnvelope(n: number, sims: number, rng: Rng): Envelope {
  const buf = new Float64Array(3 * n);
  const tmp = new Float64Array(RADII.length);
  const out = new Float64Array(RADII.length);
  const curves: number[][] = [];
  for (let s = 0; s < sims; s++) {
    fillUniform(buf, n, rng);
    lMinusR(buf, n, RADII, out, tmp);
    curves.push(Array.from(out));
  }
  return envelopeOf(curves);
}

/** Koperta stała (zależna od numeru ziarna i strumienia, nie od ziarna lekcji); zapamiętana. */
const refEnvelopes = new Map<string, Envelope>();
export function referenceEnvelope(sims: number, stream: number, seed: number = REF_ENV_SEED): Envelope {
  const key = `${seed}/${stream}/${sims}`;
  let e = refEnvelopes.get(key);
  if (!e) {
    e = drawEnvelope(N, sims, makeEnv(seed, {}).rng(stream));
    refEnvelopes.set(key, e);
  }
  return e;
}

export interface Reading {
  above: number[];
  below: number[];
  aboveRuns: Array<[number, number]>;
  belowRuns: Array<[number, number]>;
  /** Najdłuższy ciągły zakres promieni nad kopertą (przy remisie — pierwszy); null, gdy żaden promień nie jest nad. */
  mainRun: [number, number] | null;
  peakR: number;
  peakValue: number;
}

/** Odczyt skali: które promienie wychodzą nad / pod kopertę, ciągły zakres nad nią i szczyt krzywej. */
export function readCurve(curve: readonly number[], env: Pick<Envelope, 'lower' | 'upper'>, radii: readonly number[] = RADII): Reading {
  const above = radii.filter((_, k) => curve[k] > env.upper[k]);
  const below = radii.filter((_, k) => curve[k] < env.lower[k]);
  const aboveRuns = gridRuns(above, radii);
  const belowRuns = gridRuns(below, radii);
  let mainRun: [number, number] | null = null;
  for (const run of aboveRuns) if (mainRun === null || run[1] - run[0] > mainRun[1] - mainRun[0] + 1e-9) mainRun = run;
  let peak = 0;
  curve.forEach((v, k) => {
    if (v > curve[peak]) peak = k;
  });
  return { above, below, aboveRuns, belowRuns, mainRun, peakR: radii[peak], peakValue: curve[peak] };
}

// ───────────────────────────── test: L(1) − 1 i jego świat bez efektu ─────────────────────────────

/** Rozsianie n punktów jednostajnie w Warsztacie i L(1) − 1 — „jedno losowanie” odpowiednika symulacyjnego. */
export function lAtFocusDraw(n: number): (rng: Rng) => number {
  const buf = new Float64Array(3 * n);
  const out = new Float64Array(1);
  const tmp = new Float64Array(1);
  return (rng) => {
    fillUniform(buf, n, rng);
    lMinusR(buf, n, [R_FOCUS], out, tmp);
    return out[0];
  };
}

let refP: number | null = null;
/** Wartość p z 999 rozsiań z ustalonego strumienia (do wyniku testu; w kroku liczy ją odpowiednik symulacyjny na ziarnie lekcji). */
export function referenceP(): number {
  if (refP === null) {
    const draw = lAtFocusDraw(N);
    const rng = makeEnv(REF_ENV_SEED, {}).rng(STREAM_REF);
    const obs = rowAt(DATA_ROWS, R_FOCUS).lMinusR;
    let extreme = 0;
    for (let i = 0; i < SIM_RESAMPLES; i++) if (draw(rng) >= obs - 1e-9) extreme++;
    refP = (extreme + 1) / (SIM_RESAMPLES + 1);
  }
  return refP;
}

/** Wynik „testu” karty: L(1) − 1 policzone na danych; p z odniesienia (999 rozsiań), strona „skupianie”. */
export function ripleyTest(d: Data): TestResult {
  const rows = kRows(d.points, [R_FOCUS]);
  const row = rows[0];
  return makeResult({
    test: 'ripley-l-focus',
    name: 'funkcja L Ripleya przy r = 1 m',
    statistic: row.lMinusR,
    statisticName: 'L − r',
    pValue: referenceP(),
    alternative: 'greater',
    method: 'monte-carlo',
    steps: [
      step('density', 'gęstość pozostałych przycięć', densityOf(d.points.length)),
      step('pairs', 'pary bliżej niż r', row.pairs),
      step('sumW', 'suma wag uporządkowanych par', row.sumW),
      step('avg', 'średnia liczba sąsiadów w kuli', row.avg),
      step('K', 'K(r)', row.K),
      step('L', 'L(r)', row.L),
      step('lMinusR', 'L(r) − r', row.lMinusR),
    ],
  });
}

// ───────────────────────────── pułapka 1: wiele promieni naraz ─────────────────────────────

export const TRAP_WORLDS = 100;

export interface TrapWorlds {
  envelope: Envelope;
  /** Krzywe L − r 100 światów bez żadnej struktury. */
  worlds: number[][];
}

export function trapWorlds(rng: Rng, worlds: number = TRAP_WORLDS): TrapWorlds {
  const envelope = referenceEnvelope(ENVELOPE_SIMS, REF_ENV_STREAM_TRAP);
  const buf = new Float64Array(3 * N);
  const tmp = new Float64Array(RADII.length);
  const out = new Float64Array(RADII.length);
  const curves: number[][] = [];
  for (let w = 0; w < worlds; w++) {
    fillUniform(buf, N, rng);
    lMinusR(buf, N, RADII, out, tmp);
    curves.push(Array.from(out));
  }
  return { envelope, worlds: curves };
}

/** Czy krzywa wychodzi poza kopertę (nad albo pod) przy którymś z pierwszych k promieni. */
export function outsideEnvelope(curve: readonly number[], env: Pick<Envelope, 'lower' | 'upper'>, k: number): boolean {
  for (let i = 0; i < Math.min(k, curve.length); i++) if (curve[i] > env.upper[i] || curve[i] < env.lower[i]) return true;
  return false;
}

// ───────────────────────────── pułapka 2: rozrzut skupisk ─────────────────────────────

export const SPREADS = [0.3, 0.6, 1.0];
export const SPREAD_WORLDS = 200;

/** Zbiór „jak w danych”: po 12 przycięć wokół czterech stołów (rozrzut `sd` w poziomie, `sd / 2` w pionie) i 12 losowych. */
export function fillClusters(buf: Float64Array, sd: number, rng: Rng): void {
  let i = 0;
  const inside = (p: number[]): boolean => p.every((v, k) => v >= WARSZTAT.min[k] && v <= WARSZTAT.max[k]);
  for (const [cx, cz] of TABLE_XZ) {
    for (let m = 0; m < CLUSTER_SIZE; m++, i++) {
      let p = [cx, CLUSTER_Y, cz];
      for (let t = 0; t < 50; t++) {
        const q = [rng.normal(cx, sd), rng.normal(CLUSTER_Y, sd / 2), rng.normal(cz, sd)];
        if (inside(q)) {
          p = q;
          break;
        }
      }
      buf.set(p, 3 * i);
    }
  }
  for (; i < N; i++) for (let k = 0; k < 3; k++) buf[3 * i + k] = WARSZTAT.min[k] + rng.float() * SIDE[k];
}

export interface SpreadWorlds {
  /** Pierwszy świat przy każdym rozrzucie (na scenę) i jego krzywa. */
  examples: Vec3[][];
  curves: number[][];
  /** Średnie położenie szczytu (promień) i średnia jego wysokość z 200 światów. */
  peakR: number[];
  peakValue: number[];
}

export function spreadWorlds(rng: Rng, worlds: number = SPREAD_WORLDS): SpreadWorlds {
  const buf = new Float64Array(3 * N);
  const tmp = new Float64Array(RADII.length);
  const out = new Float64Array(RADII.length);
  const examples: Vec3[][] = [];
  const curves: number[][] = [];
  const peakR: number[] = [];
  const peakValue: number[] = [];
  for (const sd of SPREADS) {
    let totalR = 0;
    let total = 0;
    for (let w = 0; w < worlds; w++) {
      fillClusters(buf, sd, rng);
      lMinusR(buf, N, RADII, out, tmp);
      let best = 0;
      for (let k = 1; k < out.length; k++) if (out[k] > out[best]) best = k;
      totalR += RADII[best];
      total += out[best];
      if (w === 0) {
        examples.push(Array.from({ length: N }, (_, i) => [buf[3 * i], buf[3 * i + 1], buf[3 * i + 2]] as Vec3));
        curves.push(Array.from(out));
      }
    }
    peakR.push(totalR / worlds);
    peakValue.push(total / worlds);
  }
  return { examples, curves, peakR, peakValue };
}

// ───────────────────────────── zadanie 3: przewaga północnej połowy ─────────────────────────────

export const NORTH_SHARES = [0.5, 0.6, 0.7, 0.8, 0.9];
export const NORTH_WORLDS = 200;
export const NORTH_ENV_SIMS = 39;
/** Północna połowa: z poniżej środka bryły (z < −4). */
export const NORTH_SPLIT = (WARSZTAT.min[2] + WARSZTAT.max[2]) / 2;
export const BIG_FROM = 2;
export const BIG_RADII = RADII.filter((r) => r >= BIG_FROM - 1e-9);

/** Zdarzenia losowe, ale odsetek `share` w północnej połowie; `u` — 4 liczby losowe na punkt (wspólne dla wszystkich udziałów). */
export function fillNorth(buf: Float64Array, n: number, share: number, u: ArrayLike<number>): void {
  const half = (WARSZTAT.max[2] - WARSZTAT.min[2]) / 2;
  for (let i = 0; i < n; i++) {
    buf[3 * i] = WARSZTAT.min[0] + u[4 * i] * SIDE[0];
    buf[3 * i + 1] = WARSZTAT.min[1] + u[4 * i + 1] * SIDE[1];
    const north = u[4 * i + 3] < share;
    buf[3 * i + 2] = (north ? WARSZTAT.min[2] : NORTH_SPLIT) + u[4 * i + 2] * half;
  }
}

export interface NorthWorlds {
  rates: number[];
  /** Pierwszy świat przy każdym udziale (na scenę). */
  examples: Vec3[][];
}

/** Odsetek światów, w których krzywa wychodzi NAD kopertę przy jakimś promieniu ≥ 2 m — dla każdego udziału, na wspólnych liczbach losowych. */
export function northWorlds(rng: Rng, worlds: number = NORTH_WORLDS): NorthWorlds {
  const env = referenceEnvelope(NORTH_ENV_SIMS, REF_ENV_STREAM_TASK);
  const bigIdx = RADII.map((r, k) => (r >= BIG_FROM - 1e-9 ? k : -1)).filter((k) => k >= 0);
  const hits = NORTH_SHARES.map(() => 0);
  const examples: Vec3[][] = NORTH_SHARES.map(() => []);
  const u = new Float64Array(4 * N);
  const buf = new Float64Array(3 * N);
  const tmp = new Float64Array(RADII.length);
  const out = new Float64Array(RADII.length);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < u.length; i++) u[i] = rng.float();
    NORTH_SHARES.forEach((s, si) => {
      fillNorth(buf, N, s, u);
      if (w === 0) for (let i = 0; i < N; i++) examples[si].push([buf[3 * i], buf[3 * i + 1], buf[3 * i + 2]]);
      lMinusR(buf, N, RADII, out, tmp);
      if (bigIdx.some((k) => out[k] > env.upper[k])) hits[si]++;
    });
  }
  return { rates: hits.map((h) => h / worlds), examples };
}

// ───────────────────────────── zadanie 1: Tunel ─────────────────────────────

export const TUNEL: Box3 = zoneBox('tunel');
export const TUNEL_VOLUME = boxVolume(TUNEL);
export const TUNEL_N = 5;
/** Pary bliżej niż 1 m (numery od 1) i ich odległości; reszta dalej. */
export const TUNEL_PAIRS: Array<{ a: number; b: number; d: number }> = [
  { a: 1, b: 2, d: 0.7 },
  { a: 2, b: 3, d: 0.62 },
  { a: 4, b: 5, d: 0.73 },
];

// ───────────────────────────── szary odczyt z 8.H2: najbliższy sąsiad ─────────────────────────────

/** Średnia odległość do najbliższego sąsiada dla n punktów zapisanych płasko. */
export function meanNearestFlat(buf: ArrayLike<number>, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i++) {
    let best = Infinity;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = buf[3 * j] - buf[3 * i];
      const dy = buf[3 * j + 1] - buf[3 * i + 1];
      const dz = buf[3 * j + 2] - buf[3 * i + 2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    total += Math.sqrt(best);
  }
  return total / n;
}

export const NN_DATA = meanNearestFlat(flatten(POINTS), N);
let nnSim: number | null = null;
/** Średnia odległość do najbliższego sąsiada w symulacji: SIM_RESAMPLES rozsiań N punktów w Warsztacie (stały strumień). */
export function nnSimMean(): number {
  if (nnSim === null) {
    const rng = makeEnv(REF_ENV_SEED, {}).rng(STREAM_NN_REF);
    const buf = new Float64Array(3 * N);
    let total = 0;
    for (let i = 0; i < SIM_RESAMPLES; i++) {
      fillUniform(buf, N, rng);
      total += meanNearestFlat(buf, N);
    }
    nnSim = total / SIM_RESAMPLES;
  }
  return nnSim;
}

/** Odległości między środkami stołów (do zdania o skali). */
export const TABLE_GAPS: number[] = TABLE_XZ.flatMap((a, i) => TABLE_XZ.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));

// ───────────────────────────── liczby odniesienia z symulacji offline (sprawdza je test lekcji) ─────────────────────────────

/**
 * Odsetek światów bez struktury, w których krzywa wychodzi poza kopertę z 99 rozsiań przy którymś z 12 promieni —
 * uśredniony po kopertach (za każdym razem nowa koperta; recenzja: 3000 powtórzeń → 12,8% ± 0,6). Jedna stała koperta
 * daje liczbę zależną od losu tej koperty (np. 17%).
 */
export const REF_FALSE_ALARM = 0.13;
/**
 * To samo przy jednym promieniu — teoria: dane muszą być najwyższą albo najniższą ze 100 wymiennych krzywych,
 * więc najwyżej 2 / (liczba rozsiań + 1) = 2%; remisy przy małym promieniu obniżają to jeszcze.
 */
export const REF_SINGLE_ALARM = 2 / (ENVELOPE_SIMS + 1);
/** Szczyt L − r przy rozrzucie skupisk 0,3 / 0,6 / 1,0 m: średnie położenie [m] i średnia wysokość [m] z 200 światów. */
export const SPREAD_REF = { peakR: [0.74, 1.07, 1.37], peakValue: [0.92, 0.49, 0.23] };
