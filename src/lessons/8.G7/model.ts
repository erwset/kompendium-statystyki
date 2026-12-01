/**
 * Lekcja 8.G7 „Test Chowa” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 40 sesji Areny (20 z buildem 1.5, 20 z buildem 1.6) — stałe ze specyfikacji
 * (świat: przed 12 + 0,25 × gracze, po 13 + 0,15 × gracze, szum 1 ms). Od ziarna zależą tylko światy pułapek,
 * zadania 3, piaskownica i tasowania.
 */
import { fQuantile, fSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

export const N_BEFORE = 20;
export const N_AFTER = 20;
export const N = N_BEFORE + N_AFTER;
/** Data wdrożenia: pierwsze BREAK sesji to „przed”. */
export const BREAK = N_BEFORE;
/** Ile liczb opisuje jedną prostą (przesunięcie i nachylenie). */
export const PARAMS = 2;
export const ALPHA = 0.05;
export const RESAMPLES = 10_000;
export const BUILDS = ['1.5', '1.6'] as const;

export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_DATES = 7;
export const STREAM_TRAP1 = 11;
export const STREAM_TRAP1_WORLDS = 12;
export const STREAM_TRAP2 = 13;
export const STREAM_TRAP2_WORLDS = 14;

const PLAYERS_BEFORE = [25, 14, 36, 10, 17, 16, 26, 21, 14, 10, 28, 15, 18, 40, 26, 34, 31, 13, 16, 16];
const FRAME_BEFORE = [18.2, 15.6, 20.6, 15.3, 16.3, 16.0, 16.5, 15.9, 14.8, 14.9, 18.1, 17.3, 16.6, 22.3, 18.6, 21.0, 20.7, 14.7, 17.6, 15.2];
const PLAYERS_AFTER = [12, 33, 10, 38, 19, 20, 14, 34, 23, 14, 31, 26, 24, 28, 32, 34, 23, 18, 33, 22];
const FRAME_AFTER = [15.3, 17.7, 14.3, 19.4, 16.1, 17.6, 14.6, 18.6, 17.0, 17.2, 19.3, 17.6, 18.3, 18.0, 17.0, 18.4, 17.7, 15.2, 19.5, 16.7];

/** Sesje w kolejności czasu: gracze (x) i średni czas klatki sesji w ms (y). */
export interface Data {
  x: number[];
  y: number[];
}

export const lessonData = (): Data => ({ x: [...PLAYERS_BEFORE, ...PLAYERS_AFTER], y: [...FRAME_BEFORE, ...FRAME_AFTER] });

// ───────────────────────────── proste i sumy kwadratów reszt ─────────────────────────────

/** Prosta czas klatki = a + b × gracze, z sumą kwadratów reszt i liczbą sesji. */
export interface Line {
  a: number;
  b: number;
  rss: number;
  n: number;
}

export const valueAt = (l: Line, x: number): number => l.a + l.b * x;

/** Prosta najmniejszych kwadratów przez sesje [from, to). */
export function fitLine(x: ArrayLike<number>, y: ArrayLike<number>, from = 0, to = x.length): Line {
  const n = to - from;
  let mx = 0;
  let my = 0;
  for (let i = from; i < to; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = from; i < to; i++) {
    sxx += (x[i] - mx) ** 2;
    sxy += (x[i] - mx) * (y[i] - my);
    syy += (y[i] - my) ** 2;
  }
  const b = sxx > 1e-12 ? sxy / sxx : 0;
  return { a: my - b * mx, b, rss: Math.max(0, syy - b * sxy), n };
}

export interface Fits {
  pooled: Line;
  before: Line;
  after: Line;
  /** Zysk dwóch prostych: suma reszt jednej prostej − suma reszt dwóch prostych. */
  gain: number;
  /** Suma reszt dwóch prostych razem. */
  two: number;
  /** Stopnie swobody mianownika: liczba sesji − 2 × liczba liczb jednej prostej. */
  df2: number;
  F: number;
  p: number;
}

export const fFrom = (pooled: number, r1: number, r2: number, n: number): number => (Math.max(0, pooled - r1 - r2) / PARAMS) / ((r1 + r2) / (n - 2 * PARAMS));

/** Dopasowania dla podziału po `k` pierwszych sesjach (k domyślnie = data wdrożenia). */
export function fitsOf(d: Data, k = BREAK): Fits {
  const n = d.x.length;
  const pooled = fitLine(d.x, d.y);
  const before = fitLine(d.x, d.y, 0, k);
  const after = fitLine(d.x, d.y, k, n);
  const F = fFrom(pooled.rss, before.rss, after.rss, n);
  const df2 = n - 2 * PARAMS;
  return { pooled, before, after, gain: pooled.rss - before.rss - after.rss, two: before.rss + after.rss, df2, F, p: fSf(F, PARAMS, df2) };
}

const critMemo = new Map<number, number>();
/** Granica F na poziomie ALPHA dla (PARAMS, df2) stopni swobody (pamięć podręczna — tysiące światów). */
export function critF(df2: number): number {
  let c = critMemo.get(df2);
  if (c === undefined) {
    c = fQuantile(1 - ALPHA, PARAMS, df2);
    critMemo.set(df2, c);
  }
  return c;
}

/** Sumy narastające — suma kwadratów reszt prostej na dowolnym odcinku sesji w czasie stałym. */
export class Prefix {
  private readonly sx: Float64Array;
  private readonly sy: Float64Array;
  private readonly sxx: Float64Array;
  private readonly sxy: Float64Array;
  private readonly syy: Float64Array;
  n = 0;

  constructor(capacity: number) {
    const mk = (): Float64Array => new Float64Array(capacity + 1);
    this.sx = mk();
    this.sy = mk();
    this.sxx = mk();
    this.sxy = mk();
    this.syy = mk();
  }

  load(x: ArrayLike<number>, y: ArrayLike<number>, n = x.length): void {
    this.n = n;
    for (let i = 0; i < n; i++) {
      this.sx[i + 1] = this.sx[i] + x[i];
      this.sy[i + 1] = this.sy[i] + y[i];
      this.sxx[i + 1] = this.sxx[i] + x[i] * x[i];
      this.sxy[i + 1] = this.sxy[i] + x[i] * y[i];
      this.syy[i + 1] = this.syy[i] + y[i] * y[i];
    }
  }

  rss(from: number, to: number): number {
    const m = to - from;
    const sx = this.sx[to] - this.sx[from];
    const sy = this.sy[to] - this.sy[from];
    const sxx = this.sxx[to] - this.sxx[from] - (sx * sx) / m;
    const sxy = this.sxy[to] - this.sxy[from] - (sx * sy) / m;
    const syy = this.syy[to] - this.syy[from] - (sy * sy) / m;
    return Math.max(0, sxx > 1e-9 ? syy - (sxy * sxy) / sxx : syy);
  }

  /** F testu Chowa przy podziale po `k` sesjach (dane wczytane przez `load`). */
  chowF(k: number): number {
    const n = this.n;
    return fFrom(this.rss(0, n), this.rss(0, k), this.rss(k, n), n);
  }
}

// ───────────────────────────── światy do pułapek, zadania 3 i piaskownicy ─────────────────────────────

export const LINE0 = (x: number): number => 12 + 0.25 * x;
export const CURVE_A = 10;
export const CURVE_B = 0.01;
export const CURVE = (x: number): number => CURVE_A + CURVE_B * x * x;

/** Świat: sesje „przed” i „po” z własnym zakresem graczy, funkcją średniego czasu klatki i szumem (ms). */
export interface WorldSpec {
  nb: number;
  na: number;
  loB: number;
  hiB: number;
  loA: number;
  hiA: number;
  fB: (x: number) => number;
  fA: (x: number) => number;
  sdB: number;
  sdA: number;
}

export function fillWorld(w: WorldSpec, rng: Rng, x: Float64Array, y: Float64Array): void {
  for (let i = 0; i < w.nb; i++) {
    x[i] = rng.int(w.loB, w.hiB);
    y[i] = w.fB(x[i]) + w.sdB * rng.normal();
  }
  for (let i = 0; i < w.na; i++) {
    x[w.nb + i] = rng.int(w.loA, w.hiA);
    y[w.nb + i] = w.fA(x[w.nb + i]) + w.sdA * rng.normal();
  }
}

/** Odsetek światów, w których test Chowa przy prawdziwej dacie daje p < ALPHA (i odsetek alarmów „po szybciej przy dużej liczbie graczy”). */
export function alarmRate(w: WorldSpec, worlds: number, rng: Rng): number {
  const n = w.nb + w.na;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const pf = new Prefix(n);
  const crit = critF(n - 2 * PARAMS);
  let alarms = 0;
  for (let i = 0; i < worlds; i++) {
    fillWorld(w, rng, x, y);
    pf.load(x, y);
    if (pf.chowF(w.nb) > crit) alarms++;
  }
  return alarms / worlds;
}

/** Pułapka 1: krzywa 10 + 0,01 × gracze² przed i po (inny zakres graczy) albo prosta przy tym samym zakresie. */
export function trap1Spec(curved: boolean): WorldSpec {
  return curved
    ? { nb: N_BEFORE, na: N_AFTER, loB: 10, hiB: 25, loA: 25, hiA: 40, fB: CURVE, fA: CURVE, sdB: 1, sdA: 1 }
    : { nb: N_BEFORE, na: N_AFTER, loB: 10, hiB: 40, loA: 10, hiA: 40, fB: LINE0, fA: LINE0, sdB: 1, sdA: 1 };
}

export const TRAP2_NOISE = [1, 2, 3];
export const TRAP2_FEW = 10;
export const TRAP2_MANY = 30;

/** Pułapka 2: bez zmiany, ale „po” (albo „przed” przy odwrotnym układzie) ma szum większy o `mult` razy. */
export function trap2Spec(mult: number, reversed: boolean): WorldSpec {
  const nb = reversed ? TRAP2_FEW : TRAP2_MANY;
  return { nb, na: N - nb, loB: 10, hiB: 40, loA: 10, hiA: 40, fB: LINE0, fA: LINE0, sdB: 1, sdA: mult };
}

/** Zadanie 3: bez żadnej zmiany; sprawdzamy m dat podziału równo rozłożonych między 5. a 35. sesją. */
export const DATE_COUNTS = [1, 3, 7, 15, 31];
export const DATE_FIRST = 5;
export const DATE_LAST = 35;
export const DATE_WORLDS = 4_000;
export const DATE_THRESHOLD = 0.2;

export function candidateDates(m: number): number[] {
  if (m === 1) return [BREAK];
  return Array.from({ length: m }, (_, i) => Math.round(DATE_FIRST + ((DATE_LAST - DATE_FIRST) * i) / (m - 1)));
}

/**
 * Odsetek światów bez zmiany, w których NAJLEPSZA z m dat daje p < ALPHA, dla każdego m z DATE_COUNTS.
 * Wspólne liczby losowe: F liczone raz dla wszystkich 31 całkowitych dat 5…35, każdy zestaw dat to jego część.
 */
export function dateSearchRates(rng: Rng, worlds = DATE_WORLDS): number[] {
  const spec: WorldSpec = { nb: N, na: 0, loB: 10, hiB: 40, loA: 10, hiA: 40, fB: LINE0, fA: LINE0, sdB: 1, sdA: 1 };
  const x = new Float64Array(N);
  const y = new Float64Array(N);
  const pf = new Prefix(N);
  const crit = critF(N - 2 * PARAMS);
  const sets = DATE_COUNTS.map(candidateDates);
  const hits = DATE_COUNTS.map(() => 0);
  const fs = new Float64Array(DATE_LAST + 1);
  for (let w = 0; w < worlds; w++) {
    fillWorld(spec, rng, x, y);
    pf.load(x, y);
    for (let d = DATE_FIRST; d <= DATE_LAST; d++) fs[d] = pf.chowF(d);
    sets.forEach((dates, k) => {
      let best = 0;
      for (const d of dates) best = Math.max(best, fs[d]);
      if (best > crit) hits[k]++;
    });
  }
  return hits.map((h) => h / worlds);
}

// ───────────────────────────── piaskownica ─────────────────────────────

export type RangeId = '10-25' | '10-40' | '25-40';
export const RANGES: Record<RangeId, [number, number]> = { '10-25': [10, 25], '10-40': [10, 40], '25-40': [25, 40] };

export interface SandboxSettings {
  nBefore: number;
  nAfter: number;
  dIntercept: number;
  dSlope: number;
  sdBefore: number;
  sdAfter: number;
  curved: boolean;
  rangeBefore: RangeId;
  rangeAfter: RangeId;
  /** Data podziału użyta w teście: liczba pierwszych sesji uznanych za „przed”. */
  at: number;
}

/** Prawdziwy świat piaskownicy: podstawa (prosta albo krzywa) przed, a po — podstawa plus zmiana przesunięcia i nachylenia. */
export function sandboxSpec(s: SandboxSettings): WorldSpec {
  const base = s.curved ? CURVE : LINE0;
  const [loB, hiB] = RANGES[s.rangeBefore];
  const [loA, hiA] = RANGES[s.rangeAfter];
  return { nb: s.nBefore, na: s.nAfter, loB, hiB, loA, hiA, fB: base, fA: (x) => base(x) + s.dIntercept + s.dSlope * x, sdB: s.sdBefore, sdA: s.sdAfter };
}

/** Test Chowa dla każdej daty z przedziału [from, to] (liczba pierwszych sesji „przed”); zwraca daty i F. */
export function scanDates(d: Data, from: number, to: number): Array<{ at: number; F: number }> {
  const pf = new Prefix(d.x.length);
  pf.load(d.x, d.y);
  const out: Array<{ at: number; F: number }> = [];
  for (let at = from; at <= to; at++) out.push({ at, F: pf.chowF(at) });
  return out;
}

// ───────────────────────────── tasowanie etykiet (odpowiednik symulacyjny) ─────────────────────────────

/** Jedno tasowanie: losowe N_BEFORE sesji udaje „przed”, reszta „po”; wynik = F testu Chowa na takim podziale. */
export function permutationF(d: Data): (rng: Rng) => number {
  const n = d.x.length;
  const order = new Int32Array(n);
  const pooled = fitLine(d.x, d.y).rss;
  const group = (idx: Int32Array, from: number, to: number): number => {
    const m = to - from;
    let sx = 0;
    let sy = 0;
    for (let i = from; i < to; i++) {
      sx += d.x[idx[i]];
      sy += d.y[idx[i]];
    }
    const mx = sx / m;
    const my = sy / m;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (let i = from; i < to; i++) {
      const dx = d.x[idx[i]] - mx;
      const dy = d.y[idx[i]] - my;
      sxx += dx * dx;
      sxy += dx * dy;
      syy += dy * dy;
    }
    return Math.max(0, sxx > 1e-12 ? syy - (sxy * sxy) / sxx : syy);
  };
  return (rng) => {
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = 0; i < n - 1; i++) {
      const j = rng.int(i, n - 1);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    return fFrom(pooled, group(order, 0, N_BEFORE), group(order, N_BEFORE, n), n);
  };
}

// ───────────────────────────── drobne pomocniki ─────────────────────────────

export const meanOf = (xs: ArrayLike<number>, from = 0, to = xs.length): number => {
  let m = 0;
  for (let i = from; i < to; i++) m += xs[i];
  return m / (to - from);
};
