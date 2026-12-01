/**
 * Lekcja 8.H8 — dane i rachunek (bez tekstów). Kierunek patrzenia gracza to dwa kąty: w poziomie (0° = na wprost w głąb
 * Areny, dodatni = w lewo) i w pionie (dodatni = w górę); `yawPitchToVector` zamienia je na strzałkę długości 1
 * (x w prawo, y w górę, z do widza; „na wprost” to −z).
 * Dane kroków są stałe; od ziarna zależą: losowe zestawy kroku „losowe”, symulacja szablonu, piaskownica, pułapki, zadanie 3.
 */
import type { Env } from '../../engine/types';
import { chi2QuantileUpper, chi2Sf } from '../../stats/dist';
import { rayleighTest, toRadians, vectorToYawPitch, yawPitchToVector } from '../../stats/circular';
import type { Rng } from '../../stats/rng';
import { randomUnitVector, randomVonMisesFisher, vonMisesFisherMeanLength } from '../../world';

export type Vec = [number, number, number];

/** 30 graczy: (odchylenie w poziomie, odchylenie w pionie) w stopniach, każdy gracz raz, w chwili przekroczenia wejścia. */
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [29, 38], [-83, 59], [15, -29], [-21, -22], [-93, 32], [-172, 14], [-175, -58], [109, 64], [108, 12], [-60, 11], [-42, 0], [-71, 18], [-55, -29], [115, -50], [-23, -29],
  [71, 15], [-58, 49], [32, 18], [-2, 35], [-13, -16], [83, 35], [-162, -81], [0, 27], [-26, -33], [176, 60], [154, 12], [-28, 6], [20, 23], [-27, 7], [50, 22],
];
export const N = DIRS.length;
export const ALPHA = 0.05;
/** Tablica wyników wisi na wprost i tyle stopni w górę. */
export const BOARD = { yaw: 0, pitch: 22 };
/** Skupienie, z którego powstały dane kroków (mechanizm: kierunki wokół tablicy, słabe skupienie). */
export const KAPPA_DATA = 1.1;
/** Stopnie swobody miary 3 × n × R̄² (trzy składowe sumy). */
export const DF = 3;
/** Przy całkiem losowych kierunkach R̄ ≈ ten współczynnik / pierwiastek z liczby kierunków (3D): pierwiastek z (8 / (3π)). */
export const RANDOM_COEF = Math.sqrt(8 / (3 * Math.PI));
/** Liczba losowych zestawów w kroku „losowe” i w symulacji szablonu. */
export const RANDOM_SETS = 1000;
export const RESAMPLES = 2000;

export const STREAM_RANDOM = 41;
export const STREAM_EXAMPLE = 42;
export const STREAM_SANDBOX = 51;
export const STREAM_SANDBOX_SETS = 52;
export const STREAM_TRAP1 = 61;
export const STREAM_TRAP2 = 62;
export const STREAM_TASK3 = 71;

/** Dwaj gracze z kroku „katy”: tyle stopni w lewo i tyle w prawo od kierunku „na wprost”. */
export const DEMO_YAW = 170;
/** Odstęp między próbkami tego samego gracza (s). */
export const SAMPLE_GAP_S = 0.5;

export const STEP_ORDER = ['dane', 'katy', 'wypadkowa', 'losowe', 'p', 'symulacja', 'zalozenia', 'efekt', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── kierunki i wypadkowa ─────────────────────────────

export interface Data {
  /** Kąty w stopniach (poziomy, pionowy). */
  degrees: ReadonlyArray<readonly [number, number]>;
  /** Strzałki długości 1. */
  vectors: Vec[];
}

export const unitOf = (yawDeg: number, pitchDeg: number): Vec => yawPitchToVector(toRadians(yawDeg), toRadians(pitchDeg));
export const boardVector = (pitch: number = BOARD.pitch): Vec => unitOf(BOARD.yaw, pitch);
export const lengthOf = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2]);
export const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function lessonData(): Data {
  return { degrees: DIRS, vectors: DIRS.map(([yaw, pitch]) => unitOf(yaw, pitch)) };
}

export function sumOf(vs: readonly Vec[]): Vec {
  const s: Vec = [0, 0, 0];
  for (const v of vs) {
    s[0] += v[0];
    s[1] += v[1];
    s[2] += v[2];
  }
  return s;
}

export interface Summary {
  n: number;
  sum: Vec;
  length: number;
  rbar: number;
  /** 3 × n × R̄². */
  stat: number;
  p: number;
  /** Kierunek średni w stopniach (poziom: dodatni = w lewo; pion: dodatni = w górę); NaN, gdy suma jest zerowa. */
  yaw: number;
  pitch: number;
  meanVector: Vec;
}

export const measureOf = (rbar: number, n: number): number => DF * n * rbar * rbar;
export const pOf = (stat: number): number => chi2Sf(stat, DF);
/** Miara, od której p < ALPHA. */
export const CRITICAL = chi2QuantileUpper(ALPHA, DF);

export function summarize(vs: readonly Vec[]): Summary {
  const n = vs.length;
  const sum = sumOf(vs);
  const length = lengthOf(sum);
  const rbar = n > 0 ? length / n : 0;
  const stat = measureOf(rbar, n);
  const dir = length > 1e-12 ? vectorToYawPitch(sum) : { yaw: NaN, pitch: NaN };
  const meanVector: Vec = length > 1e-12 ? [sum[0] / length, sum[1] / length, sum[2] / length] : [0, 0, 0];
  return { n, sum, length, rbar, stat, p: pOf(stat), yaw: (dir.yaw * 180) / Math.PI, pitch: (dir.pitch * 180) / Math.PI, meanVector };
}

/** Odległość kątowa między strzałkami (stopnie). */
export const angleDeg = (a: readonly number[], b: readonly number[]): number => (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (lengthOf(a) * lengthOf(b))))) * 180) / Math.PI;

/** Kierunek patrzy w „przednią połowę”: w głąb Areny (składowa z ujemna). */
export const isFront = (v: readonly number[]): boolean => v[2] < 0;
export const countFront = (vs: readonly Vec[]): number => vs.filter(isFront).length;
/** Ile kierunków leży po tej samej stronie co `dir` (kąt mniejszy niż 90°). */
export const countToward = (vs: readonly Vec[], dir: readonly number[]): number => vs.filter((v) => dot(v, dir) > 0).length;
export const countUp = (vs: readonly Vec[]): number => vs.filter((v) => v[1] > 0).length;

/** Poziomy kąt strzałki w stopniach (dodatni = w lewo), ta sama konwencja co w 3D. */
export const yawOf = (v: readonly number[]): number => (Math.atan2(-v[0], -v[2]) * 180) / Math.PI;

export interface Flat {
  n: number;
  rbar: number;
  /** Z = n × R̄². */
  z: number;
  p: number;
  yaw: number;
}

/** Wersja 2D: tylko kąty poziome (rzut na podłogę); `double` — kąty poziome podwojone (dane osiowe). */
export function summarizeFlat(vs: readonly Vec[], double = false): Flat {
  const angles = vs.map((v) => toRadians(yawOf(v) * (double ? 2 : 1)));
  const r = rayleighTest(angles);
  const meanAngle = (r.details as { meanAngle?: number } | undefined)?.meanAngle;
  return { n: vs.length, rbar: r.effects[0].value, z: r.statistic, p: r.pValue, yaw: meanAngle === undefined ? NaN : (meanAngle * 180) / Math.PI };
}

// ───────────────────────────── losowe zestawy (świat bez efektu) ─────────────────────────────

export function randomSet(rng: Rng, n: number): Vec[] {
  return Array.from({ length: n }, () => randomUnitVector(rng));
}

/** R̄ jednego zestawu n całkiem losowych kierunków (bez zapamiętywania strzałek). */
export function randomRbar(rng: Rng, n: number): number {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < n; i++) {
    const v = randomUnitVector(rng);
    x += v[0];
    y += v[1];
    z += v[2];
  }
  return Math.hypot(x, y, z) / n;
}

/** Jedno losowanie symulacji szablonu: miara 3 × n × R̄² dla n całkiem losowych kierunków. */
export const randomMeasure = (rng: Rng, n: number): number => measureOf(randomRbar(rng, n), n);

export interface RandomWorld {
  /** R̄ kolejnych losowych zestawów. */
  rbars: Float64Array;
  /** Jeden zestaw do pokazania na drugiej sferze. */
  example: Vec[];
  exampleRbar: number;
  mean: number;
  /** R̄, poniżej którego leży 95% zestawów. */
  q95: number;
}

const randomMemo = new Map<number, RandomWorld>();
/** Losowe zestawy z kroku „losowe” (strumienie z ziarna; liczone raz na ziarno). */
export function randomWorld(env: Env): RandomWorld {
  const hit = randomMemo.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_RANDOM);
  const rbars = new Float64Array(RANDOM_SETS);
  for (let i = 0; i < RANDOM_SETS; i++) rbars[i] = randomRbar(rng, N);
  const example = randomSet(env.rng(STREAM_EXAMPLE), N);
  const sorted = Array.from(rbars).sort((a, b) => a - b);
  const mean = rbars.reduce((a, b) => a + b, 0) / RANDOM_SETS;
  const world: RandomWorld = { rbars, example, exampleRbar: summarize(example).rbar, mean, q95: sorted[Math.ceil(0.95 * RANDOM_SETS) - 1] };
  randomMemo.set(env.seed, world);
  return world;
}

/** Ile losowych zestawów miało R̄ co najmniej tyle, ile dane. */
export const countAtLeast = (w: RandomWorld, rbar: number): number => w.rbars.reduce((k, r) => k + (r >= rbar ? 1 : 0), 0);

// ───────────────────────────── światy (piaskownica, pułapki) ─────────────────────────────

export type Layout = 'jeden' | 'dwa' | 'pas';
export interface WorldSpec {
  players: number;
  /** Próbek z jednego gracza (co 0,5 s): pierwsza to jego kierunek, kolejne trochę się od niego odchylają. */
  perPlayer: number;
  kappa: number;
  boardPitch: number;
  layout: Layout;
}
/** Odchylenie kolejnych próbek tego samego gracza (składowa strzałki przed normalizacją). */
export const JITTER = 0.1;

const norm = (v: Vec): Vec => {
  const l = lengthOf(v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const drift = (v: Vec, g: readonly [number, number, number]): Vec => norm([v[0] + JITTER * g[0], v[1] + JITTER * g[1], v[2] + JITTER * g[2]]);

/** Kierunki `players × perPlayer`. Losowania gracza po kolei, więc zwiększenie liczby graczy dokłada nowych na końcu. */
export function drawWorld(spec: WorldSpec, rng: Rng): Vec[] {
  const board = boardVector(spec.boardPitch);
  const back: Vec = [-board[0], -board[1], -board[2]];
  const out: Vec[] = [];
  for (let j = 0; j < spec.players; j++) {
    let base: Vec;
    if (spec.layout === 'pas') base = unitOf(360 * rng.float() - 180, Math.max(-60, Math.min(60, rng.normal(0, 15))));
    else if (spec.layout === 'dwa' && j % 2 === 1) base = randomVonMisesFisher(back, spec.kappa, rng);
    else base = randomVonMisesFisher(board, spec.kappa, rng);
    out.push(base);
    for (let s = 1; s < spec.perPlayer; s++) out.push(drift(base, [rng.normal(), rng.normal(), rng.normal()]));
  }
  return out;
}

/** R̄ jednej grupy skupionej z `kappa` (średnia z modelu, bez losowania). */
export const expectedRbar = (kappa: number): number => vonMisesFisherMeanLength(kappa);

// ───────────────────────────── pułapka 1: dwa przeciwne zwroty ─────────────────────────────

/** Dwie grupy po połowie graczy, pierwsza na wprost w poziomie, druga do tyłu; każda silnie skupiona. */
export const TRAP1_WORLD: WorldSpec = { players: N, perPlayer: 1, kappa: 4, boardPitch: 0, layout: 'dwa' };
export const TRAP1_SINGLE: WorldSpec = { ...TRAP1_WORLD, layout: 'jeden' };
/** Zdanie z pułapki: „R̄ = 0,07, p = …”. */
export const CLAIM1 = { rbar: 0.07, n: N };
export const claimP1 = (): number => pOf(measureOf(CLAIM1.rbar, CLAIM1.n));

export interface Alarms {
  done: number;
  /** Test Rayleigha w 3D. */
  rayleigh: number;
  /** Test po podwojeniu kątów poziomych (2D). */
  doubled: number;
  rbarSum: number;
}
export const noAlarms = (): Alarms => ({ done: 0, rayleigh: 0, doubled: 0, rbarSum: 0 });

export function addWorld(a: Alarms, vs: readonly Vec[]): Alarms {
  const s = summarize(vs);
  return {
    done: a.done + 1,
    rayleigh: a.rayleigh + (s.stat > CRITICAL ? 1 : 0),
    doubled: a.doubled + (summarizeFlat(vs, true).p < ALPHA ? 1 : 0),
    rbarSum: a.rbarSum + s.rbar,
  };
}

/** Wyniki obu testów w `worlds` światach (offline, do stałych REF i testu). */
export function alarmsOver(spec: WorldSpec, rng: Rng, worlds: number): Alarms {
  let a = noAlarms();
  for (let i = 0; i < worlds; i++) a = addWorld(a, drawWorld(spec, rng));
  return a;
}

/**
 * Wartości liczone offline (4 000 światów, 30 graczy): dwa przeciwne zwroty — wspólne R̄ średnio, odsetek alarmów testu
 * Rayleigha w 3D i po podwojeniu kątów poziomych; test sprawdza je świeżą symulacją.
 */
export const REF1 = { rbar: 0.109, rayleighBelow: 0.001, doubled: 0.985 };

// ───────────────────────────── pułapka 2: dużo graczy, słabe skupienie ─────────────────────────────

export const TRAP2_KAPPA = 0.18;
export const TRAP2_PLAYERS = [30, 100, 300, 1000, 2000];
export const TRAP2_MAX = 2000;
export const CLAIM2 = { rbar: 0.06, n: 2000 };
export const claimP2 = (): number => pOf(measureOf(CLAIM2.rbar, CLAIM2.n));
/** Prawdziwy odsetek patrzących w półkulę wokół średniego kierunku, gdy gęstość kierunków jest proporcjonalna do e^(κ cos kąta): (e^κ − 1) / (e^κ − e^−κ). */
export const hemisphereShare = (kappa: number): number => (Math.exp(kappa) - 1) / (Math.exp(kappa) - Math.exp(-kappa));

const trap2Memo = new Map<number, Vec[]>();
/** Wszystkie TRAP2_MAX kierunków świata pułapki 2 (kolejni gracze dokładają się na końcu). */
export function trap2Directions(env: Env): Vec[] {
  const hit = trap2Memo.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_TRAP2);
  const mean = boardVector();
  const vs = Array.from({ length: TRAP2_MAX }, () => randomVonMisesFisher(mean, TRAP2_KAPPA, rng));
  trap2Memo.set(env.seed, vs);
  return vs;
}

// ───────────────────────────── zadanie 3: kilka próbek z jednego gracza ─────────────────────────────

export const T3_SAMPLES = [1, 2, 5, 10, 15];
export const T3_WORLDS = 2000;
export const T3_THRESHOLD = 0.5;
/** Offline (20 000 światów, wspólne liczby losowe): odsetek fałszywych alarmów przy kolejnych ustawieniach. */
export const T3_REF = [0.049, 0.275, 0.688, 0.892, 0.916];

/** Odsetek światów z fałszywym alarmem dla każdej liczby próbek na gracza; razem zawsze N kierunków, ten sam zbiór losowań. */
export function t3Rates(rng: Rng, worlds: number = T3_WORLDS): number[] {
  const alarms = T3_SAMPLES.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    const base = randomSet(rng, N);
    const noise = Array.from({ length: N }, () => [rng.normal(), rng.normal(), rng.normal()] as const);
    T3_SAMPLES.forEach((k, i) => {
      const players = N / k;
      const vs: Vec[] = [];
      for (let j = 0; j < players; j++) {
        vs.push(base[j]);
        for (let s = 1; s < k; s++) vs.push(drift(base[j], noise[j * k + s]));
      }
      if (summarize(vs).stat > CRITICAL) alarms[i]++;
    });
  }
  return alarms.map((a) => a / worlds);
}

// ───────────────────────────── zadanie 1: ręczny rachunek ─────────────────────────────

/** Sześciu graczy: trzech na wprost, jeden w górę, jeden w lewo, jeden w prawo (x w prawo, y w górę, z do widza). */
export const Z1_VECTORS: Vec[] = [[0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 1, 0], [-1, 0, 0], [1, 0, 0]];
