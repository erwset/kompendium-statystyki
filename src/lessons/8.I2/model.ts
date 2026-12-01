/**
 * Lekcja 8.I2 „Test log-rank” — stałe i czyste obliczenia (bez tekstów).
 * Dane kroków 2–5: 8 + 8 graczy z pierwszego dnia premiery (stałe). Kohorty 200 + 200: lokalny generator
 * (ryzyko skumulowane Weibulla (dni / 12)^0,7 odwracane przy wykładniczej(1); dołączenia jednostajne w oknie,
 * eksport na końcu okna, więc czas obserwacji gracza = okno × liczba jednostajna).
 * Szybki log-rank (`lrZ`) do symulacji; wynik karty — logRankTest z src/stats.
 */
import { normalSf, openUniform } from '../../stats/dist';
import type { TestResult } from '../../stats/htest';
import { twoProportionZTest } from '../../stats/htest-tables';
import type { Rng } from '../../stats/rng';
import { kaplanMeier, logRankTest } from '../../stats/survival';

// ───────────────────────────── 8 + 8 graczy ─────────────────────────────
export const BUILD_A = 'v1.5';
export const BUILD_B = 'v1.6';
/** Dni do odejścia; zdarzenie 1 = odszedł, 0 = obserwacja urwana. */
export const T_A = [1, 2, 3, 4, 5, 7, 8, 9] as const;
export const E_A = [1, 1, 1, 0, 1, 1, 1, 0] as const;
export const T_B = [2, 4, 6, 8, 9, 10, 12, 14] as const;
export const E_B = [1, 1, 0, 1, 0, 1, 0, 0] as const;
export const DAYS_SMALL = 15;
export const EXAMPLE_DAY = 2;
export const ALPHA = 0.05;

// ───────────────────────────── kohorty ─────────────────────────────
export const N_COHORT = 200;
export const SHAPE = 0.7;
export const SCALE = 12;
export const WINDOW_A = 40;
export const WINDOW_B = 20;
export const RISK_B = 0.7;
export const DAY = 7;
export const DAY2 = 14;
export const STREAM_COHORT = 1;
export const STREAM_TRAP = 2;
export const STREAM_TASK3 = 3;
export const STREAM_SANDBOX_WORLDS = 4;
export const NULL_RESAMPLES = 1000;
export const DEFAULT_SEED_I2 = 28;

// krzyżowanie (zadanie 3, piaskownica): ryzyko 1.6 przez pierwsze dni × EARLY, potem × m
export const CROSS_DAYS = 5;
export const EARLY = 0.5;
export const M_VALUES = [1, 1.3, 1.6, 2, 2.5];
export const TASK3_WORLDS = 400;
export const TASK3_WINDOW = 40;
export const MISS_THRESHOLD = 0.85;
export const EARLY_DAY = 3;
export const LATE_DAY = 20;
// pułapka 1: kohorta 1.5 dołączyła w święta — więcej przypadkowych graczy
export const HOLIDAY = 1.3;
export const TRAP_WORLDS = 400;
// pułapka 2: dane kroków powielone
export const COPIES = [1, 2, 3, 5, 25];

export interface Survival {
  times: number[];
  events: number[];
}
export const S_A: Survival = { times: [...T_A], events: [...E_A] };
export const S_B: Survival = { times: [...T_B], events: [...E_B] };

/** Ryzyko 1.6: stały mnożnik `mult` albo krzyżowanie (EARLY do CROSS_DAYS, potem `cross`), razy `mult`. */
export interface Hazard {
  mult: number;
  cross: number | null;
}
const H0 = (t: number): number => (t / SCALE) ** SHAPE;
const H0inv = (h: number): number => SCALE * h ** (1 / SHAPE);
/** Czas do odejścia z ryzyka skumulowanego e ~ wykładnicza(1). */
export function timeFrom(e: number, hz: Hazard = { mult: 1, cross: null }): number {
  if (hz.cross === null) return H0inv(e / hz.mult);
  const h5 = H0(CROSS_DAYS);
  const early = hz.mult * EARLY * h5;
  return e <= early ? H0inv(e / (hz.mult * EARLY)) : H0inv(h5 + (e - early) / (hz.mult * hz.cross));
}
/** Prawdziwy odsetek przetrwania w dniu t (bez losowania). */
export function trueSurvival(t: number, hz: Hazard = { mult: 1, cross: null }): number {
  if (hz.cross === null) return Math.exp(-hz.mult * H0(t));
  const h5 = H0(CROSS_DAYS);
  return Math.exp(-hz.mult * (t <= CROSS_DAYS ? EARLY * H0(t) : EARLY * h5 + hz.cross * (H0(t) - h5)));
}

/** Surowe losowanie grupy: ryzyko skumulowane i ułamek okna obserwacji (wspólne liczby losowe). */
export interface GroupRaw {
  e: number[];
  u: number[];
}
export function drawGroup(rng: Rng, n: number): GroupRaw {
  const e: number[] = [];
  const u: number[] = [];
  for (let i = 0; i < n; i++) e.push(-Math.log(openUniform(rng)));
  for (let i = 0; i < n; i++) u.push(rng.float());
  return { e, u };
}
export function observeGroup(g: GroupRaw, window: number, hz: Hazard = { mult: 1, cross: null }): Survival {
  const times: number[] = [];
  const events: number[] = [];
  for (let i = 0; i < g.e.length; i++) {
    const t = timeFrom(g.e[i], hz);
    const c = window * g.u[i];
    times.push(Math.min(t, c));
    events.push(t <= c ? 1 : 0);
  }
  return { times, events };
}

// ───────────────────────────── rachunki ─────────────────────────────
export const countEvents = (s: Survival): number => s.events.reduce((a, b) => a + b, 0);
export const kmAt = (s: Survival, t: number): number => kaplanMeier(s.times, s.events).survivalAt(t);

export interface LogRankRow {
  time: number;
  atRiskA: number;
  atRiskB: number;
  eventsA: number;
  eventsB: number;
  expectedA: number;
  variance: number;
}
export function lrTable(a: Survival, b: Survival): LogRankRow[] {
  const r = logRankTest(a.times, a.events, b.times, b.events);
  const table = (r.details as { table: Array<Omit<LogRankRow, 'variance'>> }).table;
  return table.map((row) => {
    const n = row.atRiskA + row.atRiskB;
    const d = row.eventsA + row.eventsB;
    return { ...row, variance: n > 1 ? (d * (row.atRiskA / n) * (row.atRiskB / n) * (n - d)) / (n - 1) : 0 };
  });
}

/** Szybki log-rank (do symulacji): z i składniki. Grupa 0 = a. Remisy: odejścia przed urwaniami. */
export function lrZ(times: ArrayLike<number>, events: ArrayLike<number>, group: ArrayLike<number>): LrSums {
  // cztery listy (odejścia / urwania × grupa), każda posortowana natywnie, potem jeden przebieg scalający
  const lists: number[][] = [[], [], [], []];
  for (let i = 0; i < times.length; i++) lists[(group[i] === 0 ? 0 : 2) + (events[i] === 1 ? 0 : 1)].push(times[i]);
  const [dAs, cAs, dBs, cBs] = lists.map((l) => Float64Array.from(l).sort());
  const ptr = [0, 0, 0, 0];
  const arr = [dAs, cAs, dBs, cBs];
  let nA = dAs.length + cAs.length;
  let nB = dBs.length + cBs.length;
  let O = 0;
  let E = 0;
  let V = 0;
  for (;;) {
    let t = Infinity;
    for (let q = 0; q < 4; q++) if (ptr[q] < arr[q].length && arr[q][ptr[q]] < t) t = arr[q][ptr[q]];
    if (t === Infinity) break;
    const cnt = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) while (ptr[q] < arr[q].length && arr[q][ptr[q]] === t) {
      cnt[q]++;
      ptr[q]++;
    }
    const d = cnt[0] + cnt[2];
    const N = nA + nB;
    if (d > 0) {
      O += cnt[0];
      E += (d * nA) / N;
      if (N > 1) V += (d * (nA / N) * (nB / N) * (N - d)) / (N - 1);
    }
    nA -= cnt[0] + cnt[1];
    nB -= cnt[2] + cnt[3];
  }
  return { O, E, V, z: V > 0 ? (O - E) / Math.sqrt(V) : 0 };
}
export interface LrSums {
  O: number;
  E: number;
  V: number;
  z: number;
}
/** Log-rank na danych już posortowanych po czasie. */
export function lrSorted(times: ArrayLike<number>, events: ArrayLike<number>, group: ArrayLike<number>): LrSums {
  const n = times.length;
  let nA = 0;
  for (let i = 0; i < n; i++) if (group[i] === 0) nA++;
  let nB = n - nA;
  let O = 0;
  let E = 0;
  let V = 0;
  let k = 0;
  while (k < n) {
    const t = times[k];
    let dA = 0;
    let dB = 0;
    let cA = 0;
    let cB = 0;
    while (k < n && times[k] === t) {
      const i = k;
      if (events[i] === 1) {
        if (group[i] === 0) dA++;
        else dB++;
      } else if (group[i] === 0) cA++;
      else cB++;
      k++;
    }
    const d = dA + dB;
    const N = nA + nB;
    if (d > 0) {
      O += dA;
      E += (d * nA) / N;
      if (N > 1) V += (d * (nA / N) * (nB / N) * (N - d)) / (N - 1);
    }
    nA -= dA + cA;
    nB -= dB + cB;
  }
  return { O, E, V, z: V > 0 ? (O - E) / Math.sqrt(V) : 0 };
}
export function lrPair(a: Survival, b: Survival): LrSums {
  return lrZ([...a.times, ...b.times], [...a.events, ...b.events], [...a.times.map(() => 0), ...b.times.map(() => 1)]);
}
export const twoSidedP = (z: number): number => Math.min(1, 2 * normalSf(Math.abs(z)));

/** Stosunki zaobserwowane / oczekiwane w obu grupach. */
export function oeRatios(a: Survival, b: Survival): { oA: number; eA: number; oB: number; eB: number; ratioA: number; ratioB: number } {
  const r = lrPair(a, b);
  const oB = countEvents(b);
  const eB = r.O + oB - r.E;
  return { oA: r.O, eA: r.E, oB, eB, ratioA: r.O / r.E, ratioB: oB / eB };
}

/** Arkusz: odsetek odeszłych w każdej grupie i test dwóch odsetków. */
export function sheetCompare(a: Survival, b: Survival): { leftA: number; leftB: number; p: number } {
  const dA = countEvents(a);
  const dB = countEvents(b);
  return { leftA: dA / a.times.length, leftB: dB / b.times.length, p: twoProportionZTest(dA, a.times.length, dB, b.times.length).pValue };
}

// ───────────────────────────── dane karty ─────────────────────────────
export interface Data {
  rawA: GroupRaw;
  rawB: GroupRaw;
  a: Survival;
  b: Survival;
}
const dataMemo = new Map<number, Data>();
export function cohortData(seed: number, rng: Rng): Data {
  let d = dataMemo.get(seed);
  if (!d) {
    const rawA = drawGroup(rng, N_COHORT);
    const rawB = drawGroup(rng, N_COHORT);
    d = {
      rawA, rawB,
      a: observeGroup(rawA, WINDOW_A),
      b: observeGroup(rawB, WINDOW_B, { mult: RISK_B, cross: null }),
    };
    dataMemo.set(seed, d);
  }
  return d;
}
export const cohortTest = (d: Data): TestResult => logRankTest(d.a.times, d.a.events, d.b.times, d.b.events);

/** Tasowanie etykiet buildów: gracze (czas, odejście) zostają, losowo zmieniamy, kto jest z 1.5, a kto z 1.6. Jedno tasowanie → z. */
export function permutationZ(d: Data): (rng: Rng) => number {
  const t = [...d.a.times, ...d.b.times];
  const e = [...d.a.events, ...d.b.events];
  const order = t.map((_, i) => i).sort((i, j) => t[i] - t[j]);
  const times = Float64Array.from(order, (i) => t[i]);
  const events = Uint8Array.from(order, (i) => e[i]);
  const base = Uint8Array.from(order, (i) => (i < d.a.times.length ? 0 : 1));
  const group = new Uint8Array(base.length);
  return (rng) => {
    group.set(base);
    for (let i = group.length - 1; i > 0; i--) {
      const j = Math.floor(rng.float() * (i + 1));
      const tmp = group[i];
      group[i] = group[j];
      group[j] = tmp;
    }
    return lrSorted(times, events, group).z;
  };
}

// ───────────────────────────── światy (pułapka 1, zadanie 3) ─────────────────────────────
const n2 = N_COHORT * 2;
const GROUP = Array.from({ length: n2 }, (_, i) => (i < N_COHORT ? 0 : 1));
function pairZ(a: Survival, b: Survival, t: Float64Array, e: Uint8Array): number {
  for (let i = 0; i < N_COHORT; i++) {
    t[i] = a.times[i];
    e[i] = a.events[i];
    t[i + N_COHORT] = b.times[i];
    e[i + N_COHORT] = b.events[i];
  }
  return lrZ(t, e, GROUP).z;
}
const Z_CRIT = 1.959963984540054;

/** Zadanie 3: odsetek światów, w których log-rank NIE alarmuje, dla każdego m (wspólne liczby losowe; obie grupy 40 dni). */
export function missRates(rng: Rng, worlds = TASK3_WORLDS): number[] {
  const miss = M_VALUES.map(() => 0);
  const t = new Float64Array(n2);
  const e = new Uint8Array(n2);
  for (let w = 0; w < worlds; w++) {
    const a = observeGroup(drawGroup(rng, N_COHORT), TASK3_WINDOW);
    const rb = drawGroup(rng, N_COHORT);
    M_VALUES.forEach((m, k) => {
      if (Math.abs(pairZ(a, observeGroup(rb, TASK3_WINDOW, { mult: 1, cross: m }), t, e)) <= Z_CRIT) miss[k]++;
    });
  }
  return miss.map((v) => v / worlds);
}

/** Pułapka 1: build bez wpływu; odsetek alarmów bez świąt i ze świętami (kohorta 1.5 × HOLIDAY), okna jak w lekcji. */
export function holidayRates(rng: Rng, worlds = TRAP_WORLDS): { plain: number; holiday: number } {
  let plain = 0;
  let holiday = 0;
  const t = new Float64Array(n2);
  const e = new Uint8Array(n2);
  for (let w = 0; w < worlds; w++) {
    const ra = drawGroup(rng, N_COHORT);
    const b = observeGroup(drawGroup(rng, N_COHORT), WINDOW_B);
    if (Math.abs(pairZ(observeGroup(ra, WINDOW_A), b, t, e)) > Z_CRIT) plain++;
    if (Math.abs(pairZ(observeGroup(ra, WINDOW_A, { mult: HOLIDAY, cross: null }), b, t, e)) > Z_CRIT) holiday++;
  }
  return { plain: plain / worlds, holiday: holiday / worlds };
}

/** Dane kroków powielone k razy (pułapka 2). */
export function copies(s: Survival, k: number): Survival {
  const times: number[] = [];
  const events: number[] = [];
  for (let c = 0; c < k; c++) {
    times.push(...s.times);
    events.push(...s.events);
  }
  return { times, events };
}

/** Krzywa schodkowa jako punkty od dnia 0 do `end` (stała liczba punktów nie jest potrzebna — bez animacji krzywej). */
export function stepPoints(s: Survival, end: number): Array<[number, number]> {
  const rows = kaplanMeier(s.times, s.events).rows;
  const pts: Array<[number, number]> = [[0, 1]];
  let v = 1;
  for (const r of rows) {
    if (r.time > end) break;
    pts.push([r.time, v], [r.time, r.survival]);
    v = r.survival;
  }
  pts.push([end, v]);
  return pts;
}
