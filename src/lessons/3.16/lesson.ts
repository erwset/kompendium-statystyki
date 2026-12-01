/**
 * LEKCJA 3.16 „Rozkłady „testowe”: t, chi-kwadrat, F” — skąd biorą się trzy rozkłady miar z prób normalnych
 * i dlaczego przy pięciu sesjach granica to nie 1,96.
 *
 * Układ plików: model.ts (stałe, losowanie, miary, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe sesje 10 000 powtórzeń „5 sesji” (x5), macierz wyników z do sumy kwadratów (zs; pierwsze 5 kolumn to
 * wyniki z tych samych sesji), dwie grupy po 10 sesji do F (xa, xb), wynik kroku 4 (tn: t dla wybranej liczby sesji).
 * Histogramy i odczyty z danych — liczone z surowych liczb. Liczby o rozkładach — ze wzorów (scipy); liczby z danych
 * z dopiskiem „w tym losowaniu”.
 */
import { clamp01, ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { ActorSpec, Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { chi2Pdf, fPdf, normalSf, tPdf } from '../../stats/dist';
import { normalPdf } from '../../stats/prob';
import {
  DEFAULT_SEED_X,
  F_N,
  FACTOR_TWO,
  HALF,
  K_DEFAULT,
  K_MAX,
  K_SLIDER,
  MU,
  N5,
  N_DEFAULT,
  N_SLIDER,
  REPS,
  SHOW_REP,
  SIGMA,
  SLOW_REPS,
  STEP_ORDER,
  STREAM,
  Z_LIMIT,
  chiDomain,
  chiTheory,
  countAbove,
  countAbs,
  countRatioBeyond,
  drawData,
  edgesOf,
  fTheory,
  fValues,
  histCounts,
  meanOf,
  rowStats,
  round,
  sdOf,
  sdRange90,
  smallSdShare,
  stepNo,
  sumSquares,
  tTheory,
  tValues,
  zValues,
  type Rows,
  type StepId,
} from './model';
import {
  BOX_R,
  STEP_CAM,
  dfGen,
  dfLoc,
  frame,
  histActors,
  label,
  limitActors,
  pct1,
  sesji,
  squareActors,
  tapeActors,
  term,
  type Curve,
  type HistSpec,
  type Marker,
  type TapeLook,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Sesje powtórzeń „5 sesji”: wiersz = 5 kolejnych liczb (ms). */
  x5: Float64Array;
  /** Wyniki z do sumy kwadratów: wiersz = K_MAX liczb; pierwsze N5 to wyniki z sesji z x5 (od normy). */
  zs: Float64Array;
  /** Dwie grupy po F_N sesji, REPS powtórzeń. */
  xa: Float64Array;
  xb: Float64Array;
  /** Krok 2: liczba składników sumy kwadratów. */
  k: number;
  /** Krok 4: liczba sesji i t z REPS powtórzeń takiej liczby sesji. */
  n: number;
  tn: Float64Array;
}

export const PREDICT_HALF = '3.16-p-polowa';
export const PREDICT_T = '3.16-p-t';

function setup(env: Env): State {
  const x5 = drawData(env.rng(STREAM.sesje), REPS * N5, MU, SIGMA);
  const zs = new Float64Array(REPS * K_MAX);
  const extra = env.rng(STREAM.dodatkowe);
  for (let r = 0; r < REPS; r++) for (let j = 0; j < K_MAX; j++) zs[r * K_MAX + j] = j < N5 ? (x5[r * N5 + j] - MU) / SIGMA : extra.normal();
  return {
    phase: 'pytanie',
    x5,
    zs,
    xa: drawData(env.rng(STREAM.grupaA), REPS * F_N, MU, SIGMA),
    xb: drawData(env.rng(STREAM.grupaB), REPS * F_N, MU, SIGMA),
    k: K_DEFAULT,
    n: N_DEFAULT,
    tn: new Float64Array(0),
  };
}

// ───────────────────────────── dane pochodne (pamięć podręczna) ─────────────────────────────

const store = new WeakMap<object, Record<string, unknown>>();
function memo<T>(owner: object, key: string, make: () => T): T {
  let m = store.get(owner);
  if (!m) store.set(owner, (m = {}));
  if (!(key in m)) m[key] = make();
  return m[key] as T;
}
export const rows5 = (s: State): Rows => memo(s.x5, 'rows', () => rowStats(s.x5, REPS, N5));
export const z5 = (s: State): Float64Array => memo(s.x5, 'z', () => zValues(rows5(s), MU, SIGMA));
export const t5 = (s: State): Float64Array => memo(s.x5, 't', () => tValues(rows5(s), MU));
export const sums = (s: State): Float64Array => memo(s.zs, `suma${s.k}`, () => sumSquares(s.zs, REPS, s.k));
export const rowsA = (s: State): Rows => memo(s.xa, 'rows', () => rowStats(s.xa, REPS, F_N));
export const rowsB = (s: State): Rows => memo(s.xb, 'rows', () => rowStats(s.xb, REPS, F_N));
export const fRatios = (s: State): Float64Array => memo(s.xa, 'f', () => fValues(rowsA(s), rowsB(s)));

/** Sesje powtórzenia r. */
const rep5 = (s: State, r: number): number[] => Array.from(s.x5.subarray(r * N5, (r + 1) * N5));
const repG = (x: Float64Array, r: number): number[] => Array.from(x.subarray(r * F_N, (r + 1) * F_N));

// ───────────────────────────── liczby pokazywane ─────────────────────────────

const F1 = (x: number): string => fmtNum(x, 1);
const F2 = (x: number): string => fmtFixed(x, 2);
const F3 = (x: number): string => fmtFixed(x, 3);
const T_MU = F1(MU);
const T_SIGMA = F1(SIGMA);
const T_Z = fmtNum(Z_LIMIT, 2);
const T_REPS = fmtInt(REPS);
const SQRT5 = round(Math.sqrt(N5), 3);
const T_SQRT5 = F3(SQRT5);
/** Typowy rozrzut średniej z 5 sesji przy znanym odchyleniu, jak pokazany. */
const SE_TRUE = round(SIGMA / SQRT5, 2);
const TH5 = tTheory(N5 - 1);
const DF5 = N5 - 1;
const P_NORMAL = 2 * normalSf(Z_LIMIT);
const P_HALF = smallSdShare(N5, HALF);
const SD_RANGE5 = sdRange90(N5);
const T_DF = (df: number): string => fmtCount(df, 'stopień swobody', 'stopnie swobody', 'stopni swobody');
const skladnikow = (k: number): string => fmtCount(k, 'składnik', 'składniki', 'składników');
const krok = (id: StepId): string => fmtInt(stepNo(id));

/** Powtórzenie r pokazane na taśmie: liczby zaokrąglone tak, jak na ekranie, wynik liczony z pokazanych. */
export interface Shown {
  mean: number;
  sd: number;
  num: number;
  z: number;
  tDen: number;
  t: number;
}
export function shownRep(s: State, r: number): Shown {
  const rows = rows5(s);
  const mean = round(rows.mean[r], 2);
  const sd = round(rows.sd[r], 2);
  const num = round(mean - MU, 2);
  const tDen = Math.max(0.01, round(sd / SQRT5, 2));
  return { mean, sd, num, z: round(num / SE_TRUE, 2), tDen, t: round(num / tDen, 2) };
}
/** Wyniki z sesji powtórzenia r (od normy), ich kwadraty i suma — z pokazanych zaokrągleń. */
export function shownSquares(s: State, r: number): { z: number[]; sq: number[]; total: number } {
  const z = rep5(s, r).map((x) => round((x - MU) / SIGMA, 2));
  const sq = z.map((v) => round(v * v, 2));
  return { z, sq, total: round(sq.reduce((a, b) => a + b, 0), 2) };
}
export function shownGroups(s: State, r: number): { a: number; b: number; f: number } {
  const a = round(rowsA(s).sd[r] ** 2, 2);
  const b = Math.max(0.01, round(rowsB(s).sd[r] ** 2, 2));
  return { a, b, f: round(a / b, 2) };
}

// ───────────────────────────── konfiguracja histogramu ─────────────────────────────

const Z_DOMAIN: [number, number] = [-6, 6];
const W_Z = 0.25;
const F_DOMAIN: [number, number] = [0, 6];
const W_F = 0.125;
const sgn = (v: number): string => fmtNum(v, 1);

const beyond = (limit: number) => (lo: number, hi: number): boolean => lo >= limit - 1e-9 || hi <= -limit + 1e-9;
const above = (limit: number) => (lo: number): boolean => lo >= limit - 1e-9;
const mk = (key: string, value: number, text: string, row: number, color: Marker['color'] = 'muted', tag?: string): Marker => ({ key, value, text, row, color, tag });
const bell: Curve = { key: 'dzwon', f: (x) => normalPdf(x, 0, 1), color: 'muted', dashed: true, tag: 'dzwon' };

interface Cfg {
  key: string;
  values: ArrayLike<number>;
  domain: [number, number];
  width: number;
  collect: boolean;
  cuts: number[];
  orange: (lo: number, hi: number) => boolean;
  curves: Curve[];
  markers: Marker[];
  xTicks: number[];
  xTitle: string;
  unit: string;
  owner: object;
}

/** Histogram t dla df stopni swobody: krzywa t, dzwon, kreski 1,96 i granicy z tablicy. */
function tCfg(values: Float64Array, df: number, key: string, xTitle: string): Cfg {
  const th = tTheory(df);
  return {
    key,
    owner: values,
    values,
    domain: Z_DOMAIN,
    width: W_Z,
    collect: true,
    cuts: [-Z_LIMIT, Z_LIMIT],
    orange: beyond(Z_LIMIT),
    curves: [{ key: 't', f: (x) => tPdf(x, df), color: 'ink', tag: 't' }, bell],
    markers: [
      mk('z-', -Z_LIMIT, fmtFixed(-Z_LIMIT, 2), 0),
      mk('z+', Z_LIMIT, fmtFixed(Z_LIMIT, 2), 0),
      mk('l-', -th.limit, fmtFixed(-th.limit, 3), 1, 'ink'),
      mk('l+', th.limit, fmtFixed(th.limit, 3), 1, 'ink'),
    ],
    xTicks: [-6, -4, -2, 0, 2, 4, 6],
    xTitle,
    unit: 't',
  };
}

function cfgOf(s: State): Cfg {
  switch (s.phase) {
    case 'pytanie':
    case 'z':
      return {
        key: 'z',
        owner: z5(s),
        values: z5(s),
        domain: Z_DOMAIN,
        width: W_Z,
        collect: true,
        cuts: [-Z_LIMIT, Z_LIMIT],
        orange: beyond(Z_LIMIT),
        curves: [{ key: 'dzwon-ink', f: (x) => normalPdf(x, 0, 1), color: 'ink', tag: 'dzwon' }],
        markers: [mk('z-', -Z_LIMIT, fmtFixed(-Z_LIMIT, 2), 0), mk('z+', Z_LIMIT, fmtFixed(Z_LIMIT, 2), 0)],
        xTicks: [-6, -4, -2, 0, 2, 4, 6],
        xTitle: `wynik z średniej z ${fmtInt(N5)} sesji`,
        unit: 'wynik z',
      };
    case 'chi2': {
      const { lo, hi, w } = chiDomain(s.k);
      const th = chiTheory(s.k);
      return {
        key: `chi${s.k}`,
        owner: s.zs,
        values: sums(s),
        domain: [lo, hi],
        width: w,
        collect: false,
        cuts: [th.limit],
        orange: above(th.limit),
        curves: [{ key: 'chi', f: (x) => chi2Pdf(x, s.k), color: 'ink', tag: 'chi' }],
        markers: [mk('sr', th.mean, `średnia ${fmtInt(th.mean)}`, 1, 'accent'), mk('gr', th.limit, `granica 5%: ${F2(th.limit)}`, 2, 'ink')],
        xTicks: niceTicks(lo, hi, 7),
        xTitle: `suma kwadratów wyników z (${skladnikow(s.k)})`,
        unit: 'suma',
      };
    }
    case 'swobody':
      return tCfg(s.tn, s.n - 1, `t${s.n}`, `t (${T_DF(s.n - 1)})`);
    case 'f': {
      const th = fTheory(F_N - 1, F_N - 1);
      return {
        key: 'f',
        owner: s.xa,
        values: fRatios(s),
        domain: F_DOMAIN,
        width: W_F,
        collect: true,
        cuts: [th.limit],
        orange: above(th.limit),
        curves: [{ key: 'f', f: (x) => fPdf(x, F_N - 1, F_N - 1), color: 'ink', tag: 'f' }],
        markers: [
          mk('p', 1 / FACTOR_TWO, F1(1 / FACTOR_TWO), 1),
          mk('d', FACTOR_TWO, fmtInt(FACTOR_TWO), 1),
          mk('gr', th.limit, F2(th.limit), 1, 'ink'),
          mk('sr', th.mean, `średnia ${F2(th.mean)}`, 2, 'accent'),
        ],
        xTicks: [0, 1, 2, 3, 4, 5, 6],
        xTitle: 'F = wariancja przed / wariancja po',
        unit: 'F',
      };
    }
    default:
      return tCfg(t5(s), DF5, 't5', `t (odchylenie z ${fmtInt(N5)} sesji)`);
  }
}

/** Wysokość osi: 1,18 × (największy słupek albo szczyt krzywej), policzona raz dla pełnych danych. */
function topOf(c: Cfg): number {
  return memo(c.owner, `top-${c.key}`, () => {
    const edges = edgesOf(c.domain[0], c.domain[1], c.width, c.cuts);
    const counts = histCounts(c.values, REPS, edges, c.collect);
    let peak = 1;
    counts.forEach((n, i) => (peak = Math.max(peak, (n * c.width) / (edges[i + 1] - edges[i]))));
    for (const cv of c.curves) {
      for (let i = 0; i <= 160; i++) {
        const v = cv.f(c.domain[0] + ((c.domain[1] - c.domain[0]) * i) / 160) * REPS * c.width;
        if (Number.isFinite(v) && v < 3 * peak) peak = Math.max(peak, v);
      }
    }
    const nice = niceTicks(0, 1.18 * peak, 4);
    return Math.max(nice[nice.length - 1], 1.18 * peak);
  });
}

// ───────────────────────────── odczyty z danych (prawa strona) ─────────────────────────────

const sd2 = (x: number): string => fmtFixed(x, 2);

/** Dwa wiersze nad histogramem: dane (z pierwszych `upTo` powtórzeń) i wzór. */
function readoutLines(s: State, upTo: number): [string, string] | null {
  if (s.phase === 'pytanie') return null;
  const take = (v: Float64Array): Float64Array => v.subarray(0, upTo);
  switch (s.phase) {
    case 'z':
      return [`poza ±${T_Z}: ${pct1(countAbs(take(z5(s)), Z_LIMIT) / upTo)} (wzór ${pct1(P_NORMAL)})`, `średnia ${sd2(meanOf(take(z5(s))))}, odchylenie ${sd2(sdOf(take(z5(s))))}`];
    case 'chi2': {
      const th = chiTheory(s.k);
      const v = take(sums(s));
      return [`średnia: ${sd2(meanOf(v))} (wzór ${fmtInt(th.mean)})`, `odchylenie: ${sd2(sdOf(v))} (wzór ${sd2(th.sd)})`];
    }
    case 'f': {
      const th = fTheory(F_N - 1, F_N - 1);
      const v = take(fRatios(s));
      return [`${fmtInt(FACTOR_TWO)} razy lub więcej: ${pct1(countRatioBeyond(v, FACTOR_TWO) / upTo)} (wzór ${pct1(th.twice)})`, `powyżej ${F2(th.limit)}: ${pct1(countAbove(v, th.limit) / upTo)} (wzór ${pct1(0.05)})`];
    }
    default: {
      const df = s.phase === 'swobody' ? s.n - 1 : DF5;
      const th = tTheory(df);
      const v = take(s.phase === 'swobody' ? s.tn : t5(s));
      return [`poza ±${T_Z}: ${pct1(countAbs(v, Z_LIMIT) / upTo)} (wzór ${pct1(th.outside)})`, `poza ±${F3(th.limit)}: ${pct1(countAbs(v, th.limit) / upTo)} (wzór ${pct1(0.05)})`];
    }
  }
}

// ───────────────────────────── obraz ─────────────────────────────

interface Frame {
  /** Ile powtórzeń na histogramie. */
  upTo?: number;
  /** Które powtórzenie pokazuje taśma. */
  rep?: number;
  /** Czy widać średnią i wynik z taśmy. */
  result?: boolean;
  /** Postęp odcinków, kwadratów i słupka (0…1). */
  seg?: number;
  sq?: number;
  stack?: number;
  /** Krycie krzywej. */
  curve?: number;
  /** Czy pokazać odczyty nad histogramem. */
  readouts?: boolean;
}

const TITLES: Record<Phase, string> = {
  pytanie: `${sesji(N5)} po poprawce w Holu`,
  z: 'Wynik z średniej: odchylenie znane',
  chi2: 'Suma kwadratów wyników z',
  t: 'Wynik t: odchylenie z próby',
  swobody: 'Granica 95% a liczba sesji',
  f: 'Iloraz dwóch wariancji: F',
  odpowiedz: `Odpowiedź: granica ${T_Z} przy ${fmtCountCase(N5, 'sesji', 'sesjach')}`,
};

function legendOf(p: Phase): string {
  switch (p) {
    case 'pytanie':
      return `klocki: sesje · kreska: norma ${T_MU} ms · z prawej pojawią się wyniki powtórzeń`;
    case 'z':
      return `słupki: ${T_REPS} wyników z · krzywa: dzwon standardowy · pomarańczowe: poza ±${T_Z}`;
    case 'chi2':
      return 'kwadraty wyników z · słupki: sumy · krzywa: chi-kwadrat · pomarańczowe: za granicą 5%';
    case 'swobody':
      return `słupki: t · krzywa: t · przerywana: dzwon · kreski: ±${T_Z} i granica 5% z tablicy t`;
    case 'f':
      return `dwie grupy: przed i po · słupki: F · krzywa: rozkład F · pomarańczowe: za granicą 5%`;
    default:
      return `słupki: t · krzywa: t · przerywana: dzwon · kreski: ±${T_Z} i granica 5% z tablicy t`;
  }
}

function captionOf(s: State): string {
  switch (s.phase) {
    case 'pytanie':
      return 'Z lewej taśma pięciu sesji, z prawej pusty histogram wyników.';
    case 'z':
      return `Histogram ${T_REPS} wyników z i dzwon standardowy; poza kreskami ±${T_Z} są pomarańczowe słupki.`;
    case 'chi2':
      return `Sumy kwadratów z ${skladnikow(s.k)} w ${T_REPS} powtórzeniach i krzywa chi-kwadrat.`;
    case 'swobody':
      return `${sesji(s.n)}: histogram t, krzywa t i granica z tablicy; z lewej granica 95% dla każdej liczby sesji.`;
    case 'f':
      return `Dwie grupy po ${fmtInt(F_N)} sesji z tego samego dzwonu i histogram ilorazu ich wariancji.`;
    default:
      return `Histogram t z ${T_REPS} powtórzeń ${sesji(N5)}: ogony grubsze niż w dzwonie (przerywana).`;
  }
}

const TAPE_A = { top: 5.9, step: 1, blockH: 0.5, axisY: 0.9, normLabelY: 6.75, meanLabelY: 7.5 };
const TAPE_F1 = { top: 6.2, step: 0.38, blockH: 0.3, axisY: 2.2, normLabelY: 0, meanLabelY: 0 };
const TAPE_F2 = { top: -0.1, step: 0.38, blockH: 0.3, axisY: -4.1, normLabelY: 0, meanLabelY: 0 };
const HEAD_Y = 8.5;
/** Odczyty nad histogramem zaczynają się trochę przed jego lewą krawędzią, żeby dłuższe napisy mieściły się w kadrze. */
const READ_X = -0.4;
const LEFT_X = -10.6;

function tapeFor(s: State, f: Frame): { actors: ActorSpec[]; labels: LabelItem[] } {
  const p = s.phase;
  const r = f.rep ?? SHOW_REP;
  const out: { actors: ActorSpec[]; labels: LabelItem[] }[] = [];
  const labels: LabelItem[] = [];
  const showA = p !== 'swobody' && p !== 'f';
  const sh = shownRep(s, r);
  const showResult = f.result ?? (p !== 'pytanie' && p !== 'chi2');
  const base: Omit<TapeLook, 'id' | 'vals' | 'color' | 'top' | 'step' | 'blockH' | 'axisY' | 'normLabelY' | 'meanLabelY'> = {
    norm: p !== 'f',
    normText: `norma ${T_MU}`,
    mean: null,
    meanText: '',
    segTo: null,
    segP: 0,
    rowLabels: null,
    visible: showA,
  };
  const a: TapeLook = { ...base, ...TAPE_A, id: 'a', vals: rep5(s, r), color: 'blue' };
  if (p === 'z' || p === 't' || p === 'odpowiedz') {
    a.mean = showResult ? rows5(s).mean[r] : null;
    a.meanText = `średnia ${F2(sh.mean)}`;
  }
  if (p === 'chi2') {
    a.segTo = MU;
    a.segP = f.seg ?? 1;
    a.rowLabels = (f.seg ?? 1) > 0.95 ? shownSquares(s, r).z.map((z) => fmtFixed(z, 2)) : null;
  }
  out.push(tapeActors(a));
  // dwie taśmy po 10 sesji (krok F)
  const fa: TapeLook = { ...base, ...TAPE_F1, id: 'fa', vals: repG(s.xa, r), color: 'blue', norm: false, mean: meanOf(repG(s.xa, r)), segTo: meanOf(repG(s.xa, r)), segP: 1, visible: p === 'f' };
  const fb: TapeLook = { ...base, ...TAPE_F2, id: 'fb', vals: repG(s.xb, r), color: 'orange', norm: false, mean: meanOf(repG(s.xb, r)), segTo: meanOf(repG(s.xb, r)), segP: 1, visible: p === 'f' };
  out.push(tapeActors(fa), tapeActors(fb));
  const sq = shownSquares(s, r);
  out.push(squareActors(sq.z, f.sq ?? 1, f.stack ?? 1, p === 'chi2'));
  // podpisy lewej strony
  if (p === 'pytanie') labels.push(label('naglowek', [LEFT_X, HEAD_Y, 0], `taśma: ${sesji(N5)} z jednego powtórzenia`, { style: 'muted', anchor: 'left' }));
  if (p === 'z' && showResult) {
    labels.push(label('wynik-1', [LEFT_X, -2, 0], `wynik z = ${F2(sh.z)}`, { style: 'value', anchor: 'left', tags: ['wynik'] }));
    labels.push(label('wynik-2', [LEFT_X, -2.8, 0], `typowy rozrzut średniej: ${F2(SE_TRUE)} ms`, { style: 'muted', anchor: 'left' }));
  }
  if ((p === 't' || p === 'odpowiedz') && showResult) {
    labels.push(label('wynik-1', [LEFT_X, -2, 0], `t = ${F2(sh.t)}`, { style: 'value', anchor: 'left', tags: ['wynik'] }));
    labels.push(label('wynik-2', [LEFT_X, -2.8, 0], `odchylenie z próby: ${F2(sh.sd)} ms`, { style: 'muted', anchor: 'left' }));
    labels.push(label('wynik-3', [LEFT_X, -3.5, 0], `prawdziwe odchylenie: ${T_SIGMA} ms`, { style: 'muted', anchor: 'left' }));
  }
  if (p === 'z' || p === 't' || p === 'odpowiedz') labels.push(label('naglowek-taśmy', [LEFT_X, HEAD_Y, 0], `taśma: ${sesji(N5)} z jednego powtórzenia`, { style: 'muted', anchor: 'left' }));
  if (p === 'chi2') {
    labels.push(label('naglowek-chi', [LEFT_X, HEAD_Y, 0], 'odcinek / prawdziwe odchylenie = wynik z', { style: 'muted', anchor: 'left' }));
    labels.push(label('naglowek-kw', [LEFT_X, -2.4, 0], 'kwadraty wyników z i ich suma', { style: 'muted', anchor: 'left' }));
    if ((f.sq ?? 1) > 0.95) sq.sq.forEach((v, i) => labels.push(label(`kw${i}`, [-10.2 + i * 1.45, -5.95, 0], F2(v), { style: 'muted', anchor: 'center', tags: ['kwadrat'] })));
    if ((f.stack ?? 1) > 0.95) labels.push(label('suma-kw', [-2.9, -6.6, 0], `suma ${F2(sq.total)}`, { style: 'value', anchor: 'center', tags: ['suma'] }));
  }
  if (p === 'f') {
    const g = shownGroups(s, r);
    labels.push(label('naglowek-f', [LEFT_X, HEAD_Y, 0], `dwie grupy po ${fmtInt(F_N)} sesji z jednego dzwonu`, { style: 'muted', anchor: 'left' }));
    labels.push(label('f-przed', [LEFT_X, -6.8, 0], `przed (niebieskie): wariancja ${F2(g.a)} ms²`, { style: 'normal', anchor: 'left', tags: ['przed'] }));
    labels.push(label('f-po', [LEFT_X, -7.6, 0], `po (pomarańczowe): wariancja ${F2(g.b)} ms²`, { style: 'normal', anchor: 'left', tags: ['po'] }));
    labels.push(label('f-wynik', [LEFT_X, -8.5, 0], `F = ${F2(g.f)}`, { style: 'value', anchor: 'left', tags: ['wynik'] }));
  }
  return { actors: out.flatMap((o) => o.actors), labels: [...out.flatMap((o) => o.labels), ...labels] };
}

function hist(s: State, f: Frame): { actors: ActorSpec[]; labels: LabelItem[] } {
  const c = cfgOf(s);
  const upTo = f.upTo ?? (s.phase === 'pytanie' ? 0 : REPS);
  const curveOp = f.curve ?? (s.phase === 'pytanie' ? 0 : 1);
  const spec: HistSpec = {
    id: 'h-',
    box: BOX_R,
    visible: true,
    domain: c.domain,
    width: c.width,
    collect: c.collect,
    values: c.values,
    upTo,
    cuts: c.cuts,
    orange: c.orange,
    top: topOf(c),
    curves: c.curves.map((cv) => ({ ...cv, opacity: curveOp })),
    curveCount: REPS,
    markers: s.phase === 'pytanie' || curveOp <= 0 ? [] : c.markers,
    xTicks: c.xTicks,
    xFmt: sgn,
    xTitle: c.xTitle,
    yTitle: 'powtórzeń',
    unit: c.unit,
  };
  const out = histActors(spec);
  const lines = (f.readouts ?? upTo >= REPS) && upTo > 0 ? readoutLines(s, upTo) : null;
  if (lines) {
    out.labels.push(label('odczyt-1', [READ_X, 8.6, 0], lines[0], { style: 'value', anchor: 'left', tags: ['odczyt'] }));
    out.labels.push(label('odczyt-2', [READ_X, 7.8, 0], lines[1], { style: 'value', anchor: 'left', tags: ['odczyt'] }));
  }
  return out;
}

const limitOf = (n: number): number => tTheory(n - 1).limit;

function build(s: State, f: Frame = {}): SceneSpec {
  const p = s.phase;
  const h = hist(s, f);
  const t = tapeFor(s, f);
  const th = tTheory(s.n - 1);
  const lim = limitActors(s.n, limitOf, `${sesji(s.n)}: ${F3(th.limit)}`, p === 'swobody', Z_LIMIT);
  return frame(STEP_CAM, [...t.actors, ...lim.actors, ...h.actors], [...t.labels, ...lim.labels, ...h.labels], TITLES[p], legendOf(p), captionOf(s));
}

const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let v = viewCache.get(s);
  if (!v) viewCache.set(s, (v = build(s)));
  return v;
}

// ───────────────────────────── animacje ─────────────────────────────

const SLOW_SHARE = 0.4;
/** Powtórzenia jedno po drugim (taśma żyje), potem histogram rośnie szybko. */
function repsFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  if (t < SLOW_SHARE) {
    const pos = (t / SLOW_SHARE) * SLOW_REPS;
    const j = Math.min(SLOW_REPS - 1, Math.floor(pos));
    const u = pos - j;
    return build(next, { rep: j, result: u > 0.3, upTo: j + (u > 0.75 ? 1 : 0), curve: 0, readouts: false });
  }
  const q = (t - SLOW_SHARE) / (1 - SLOW_SHARE);
  return build(next, { rep: SHOW_REP, result: true, upTo: SLOW_REPS + Math.round((REPS - SLOW_REPS) * ease(q) ** 2), curve: clamp01((q - 0.8) / 0.2), readouts: false });
}

function chiFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const seg = clamp01(t / 0.12);
  const sq = clamp01((t - 0.12) / 0.18);
  const stack = clamp01((t - 0.3) / 0.15);
  const q = clamp01((t - 0.45) / 0.55);
  return build(next, { seg, sq, stack, upTo: Math.round(REPS * ease(q) ** 2), curve: clamp01((q - 0.8) / 0.2), readouts: false });
}

// ───────────────────────────── predykcje ─────────────────────────────

const HALF_SD = HALF * SIGMA;
const T_HALF_SD = fmtFixed(HALF_SD, 2);
const smallSdData = (s: State): number => {
  const rows = rows5(s);
  let c = 0;
  for (let i = 0; i < rows.sd.length; i++) if (rows.sd[i] < HALF_SD) c++;
  return c / REPS;
};

const predictHalf: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_HALF,
  title: 'odchylenie z małej próby',
  prompt: `Sesje z Holu mają prawdziwe odchylenie ${T_SIGMA} ms. Analityk liczy odchylenie z ${sesji(N5)}, więc ono samo jest losowe.\n\n**W jakim odsetku powtórzeń odchylenie policzone z ${sesji(N5)} wyjdzie mniejsze niż połowa prawdziwego** (mniejsze niż ${T_HALF_SD} ms)?`,
  input: { type: 'slider', min: 0, max: 30, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Odchylenie z kilku sesji liczy się z kilku losowych liczb, więc raz wyjdzie za duże, raz za małe.',
    `Żeby wyszło poniżej połowy, wszystkie ${fmtInt(N5)} sesji muszą przypadkiem leżeć blisko swojej średniej. To nie jest codzienność, ale też nie rzadkość rzędu 1 na 100.`,
    `Odchylenie poniżej ${T_HALF_SD} ms znaczy: (liczba sesji − 1) × wariancja z próby / prawdziwa wariancja jest mniejsza niż ${fmtInt(DF5)} × ${fmtNum(HALF * HALF, 2)} = ${fmtNum(DF5 * HALF * HALF, 0)}. Ta suma ma rozkład chi-kwadrat o ${dfLoc(DF5)}, a szansa, że jest poniżej ${fmtNum(DF5 * HALF * HALF, 0)}, to ${pct1(P_HALF)}.`,
  ],
  explanation: `Kwadrat odchylenia z próby, pomnożony przez (liczba sesji − 1) i podzielony przez prawdziwą wariancję, ma rozkład chi-kwadrat o ${dfLoc(DF5)}. Mniej niż połowa prawdziwego odchylenia to suma poniżej ${fmtNum(DF5 * HALF * HALF, 0)}: ${pct1(P_HALF)} powtórzeń.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const truth = 100 * P_HALF;
    const data = smallSdData(s);
    const truthText = `ze wzoru ${pct1(P_HALF)}; w tym losowaniu ${pct1(data)}`;
    const miss = Math.abs(g - truth);
    const verdict = g <= 2.5 ? 'daleko' : miss <= 3 ? 'trafione' : miss <= 6 ? 'blisko' : 'daleko';
    let comment: string;
    if (g <= 2.5) comment = `Kusi, bo odchylenie z próby wygląda na „prawie prawdziwe”. Ale z ${fmtInt(N5)} sesji ono samo mocno się waha, więc tak małe wartości zdarzają się wyraźnie częściej niż w 1–2 powtórzeniach na 100.`;
    else if (verdict === 'trafione') comment = `Trafione: szansa wynosi ${pct1(P_HALF)}. Odchylenie z ${fmtInt(N5)} sesji potrafi wyjść bardzo małe, bo samo ma rozkład chi-kwadrat.`;
    else comment = `Szansa wynosi ${pct1(P_HALF)}: odchylenie z ${fmtInt(N5)} sesji samo jest losowe i bywa zaniżone o połowę.`;
    return { truthText, verdict, comment: `${comment} W tym losowaniu: ${pct1(data)} z ${T_REPS} powtórzeń.` };
  },
  samples: { correct: Math.round(100 * P_HALF), wrong: 0 },
};

const dataBeyondOne = (s: State): number => countAbs(t5(s), Z_LIMIT) / REPS;
const predictT: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_T,
  title: `ile razy wynik przekroczy ±${T_Z}`,
  prompt: `Po poprawce w Holu, która nic nie zmieniła, analityk ma ${sesji(N5)} z dzwonu o średniej ${T_MU} ms. Liczy wynik z ich średniej, ale z odchyleniem policzonym z tych ${fmtInt(N5)} sesji, i ogłasza zmianę, gdy wynik przekroczy ${T_Z} w którąkolwiek stronę.\n\n**W ilu na 100 takich powtórzeń ogłosi zmianę, choć nic się nie zmieniło?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)} na 100` },
  hints: [
    `Gdyby odchylenie było prawdziwe, odpowiedź byłaby taka jak w kroku ${krok('z')}. Tu odchylenie jest zgadywane z kilku sesji, więc samo się zmienia.`,
    'Gdy odchylenie z próby przypadkiem wyjdzie małe, mianownik się kurczy i wynik wystrzela daleko poza granicę. Gdy wyjdzie duże, wynik chowa się w środku, ale to nie wyrównuje strat.',
    `Szansa wynosi 2 × (pole rozkładu t o ${dfLoc(DF5)} na prawo od ${T_Z}) = ${pct1(TH5.outside)}, czyli ok. ${fmtInt(100 * TH5.outside)} na 100.`,
  ],
  explanation: `Rozkład t o ${dfLoc(DF5)} ma grubsze ogony niż dzwon, więc granica ${T_Z} zostaje przekroczona w ${pct1(TH5.outside)} powtórzeń zamiast w ${pct1(P_NORMAL)}.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const truth = 100 * TH5.outside;
    const data = dataBeyondOne(s);
    const miss = Math.abs(g - truth);
    const verdict = g <= 7.5 ? 'daleko' : miss <= 3 ? 'trafione' : miss <= 7 ? 'blisko' : 'daleko';
    const truthText = `ze wzoru ${pct1(TH5.outside)}; w tym losowaniu ${pct1(data)}`;
    let comment: string;
    if (g <= 7.5) comment = `${fmtNum(100 * P_NORMAL, 0)} na 100 to odpowiedź dla znanego odchylenia z kroku ${krok('z')}. Tu odchylenie jest policzone z ${fmtInt(N5)} sesji, więc czasem wychodzi małe i wynik ucieka poza ${T_Z} częściej.`;
    else if (verdict === 'trafione') comment = `Trafione: ${pct1(TH5.outside)}. Nieznane odchylenie oznacza grubsze ogony, więc granica ${T_Z} jest przekraczana ponad dwa razy częściej niż w dzwonie.`;
    else comment = `Szansa wynosi ${pct1(TH5.outside)}. Granica ${T_Z} pasuje do dzwonu, a t ma grubsze ogony.`;
    return { truthText, verdict, comment: `${comment} W tym losowaniu: ${fmtInt(Math.round(100 * data))} na 100.` };
  },
  samples: { correct: Math.round(100 * TH5.outside), wrong: 5 },
};

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const sg = (x: number): string => fmtFixed(x, 2);
const sumExpr = (sq: number[]): string => sq.map((v) => sg(v)).join(' + ');
const onInt = (v: unknown, def: number, lo: number, hi: number): number => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def;
};
const tableLine = (n: number): string => {
  const th = tTheory(n - 1);
  return `${sesji(n)}: granica ${F3(th.limit)} i ${pct1(th.outside)}`;
};
const TABLE_N = [5, 10, 30, 100];

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'z',
    title: 'Punkt wyjścia: znane odchylenie',
    what: (s) => {
      const sh = shownRep(s, SHOW_REP);
      const share = countAbs(z5(s), Z_LIMIT) / REPS;
      return `Bierzemy ${sesji(N5)} z Holu (sprzęt średni) po poprawce, która nic nie zmieniła: czas klatki każdej sesji pochodzi z tego samego dzwonu, średnia ${T_MU} ms (norma), odchylenie między sesjami ${T_SIGMA} ms. Średnia z ${fmtInt(N5)} sesji nie wypada dokładnie na normie, bo sesje są losowe. Typowy rozrzut takiej średniej to odchylenie / pierwiastek z liczby sesji = ${T_SIGMA} / ${T_SQRT5} = ${F2(SE_TRUE)} ms ([[wariancja sumy]], lekcja 2.10).\n\n[[wynik z|Wynik z]] średniej mówi, ile takich rozrzutów dzieli ją od normy: (średnia − norma) / typowy rozrzut średniej. Na taśmie: ${F2(sh.mean)} − ${T_MU} = ${F2(sh.num)} i ${F2(sh.num)} / ${F2(SE_TRUE)} = ${F2(sh.z)}.\n\nPowtarzamy to ${T_REPS} razy, za każdym razem z nowymi ${sesji(N5)}. Wyniki układają się w [[rozkład normalny|dzwon]] standardowy (lekcja 3.9): poza ±${T_Z} w tym losowaniu wypadło ${pct1(share)} wyników, a według dzwonu ma być ${pct1(P_NORMAL)}.`;
    },
    why: () =>
      `To wzorzec: gdy prawdziwe odchylenie znamy, wynik z średniej jest dzwonem standardowym, a granica ${T_Z} daje dokładnie ${pct1(P_NORMAL)} [[fałszywy alarm|fałszywych alarmów]]. Analityk z ${sesji(N5)} zwykle nie zna prawdziwego odchylenia i podstawia odchylenie z tych samych sesji. W kroku ${krok('chi2')} zobaczymy, czym to odchylenie jest.`,
    formulas: (s) => {
      const sh = shownRep(s, SHOW_REP);
      const c = countAbs(z5(s), Z_LIMIT);
      return [
        { result: term('typowy rozrzut średniej (ms)', SE_TRUE, F2(SE_TRUE), 'srednia'), expr: [term('odchylenie między sesjami (ms)', SIGMA, T_SIGMA), '/', term('pierwiastek z liczby sesji', SQRT5, T_SQRT5)] },
        { result: term('(średnia − norma) (ms)', sh.num, F2(sh.num), 'srednia'), expr: [term('średnia z 5 sesji (ms)', sh.mean, F2(sh.mean), 'srednia'), '−', term('norma (ms)', MU, T_MU, 'norma')] },
        { result: term('wynik z średniej', sh.z, F2(sh.z), 'wynik'), expr: [term('(średnia − norma) (ms)', sh.num, F2(sh.num)), '/', term('typowy rozrzut średniej (ms)', SE_TRUE, F2(SE_TRUE))] },
        { result: term(`część wyników poza ±${T_Z} w tym losowaniu`, c / REPS, fmtFixed(c / REPS, 4), 'alarm'), expr: [term(`powtórzenia z wynikiem poza ±${T_Z}`, c, fmtInt(c), 'alarm'), '/', term('wszystkie powtórzenia', REPS, T_REPS)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'z' }),
    animate: { duration: 10, frame: repsFrame, lead: `Losujemy ${sesji(N5)} i liczymy wynik z ich średniej. Patrz, gdzie ląduje; potem robimy to samo wiele razy.` },
  },
  {
    id: 'chi2',
    title: 'Suma kwadratów: chi-kwadrat',
    predict: predictHalf,
    what: (s) => {
      const sq = shownSquares(s, SHOW_REP);
      const th = chiTheory(s.k);
      const v = sums(s);
      const share = smallSdData(s);
      const skl = `${skladnikow(s.k)}`;
      return `Odcinek od każdej z ${sesji(N5)} do normy dzielimy przez prawdziwe odchylenie ${T_SIGMA} ms: to wynik z sesji (liczby przy odcinkach). Podnosimy go do kwadratu, żeby sesje poniżej i powyżej normy liczyły się tak samo: odcinki zamieniają się w kwadraty, a te układają się w słupek. Wysokość słupka to suma kwadratów wyników z: ${sumExpr(sq.sq)} = ${sg(sq.total)}.\n\nPowtórzone ${T_REPS} razy daje to [[rozkład chi-kwadrat]] (chi-squared distribution). Jego średnia to liczba składników, a odchylenie = √(2 × liczba składników). Suwak „liczba składników” pokazuje ${skl}: średnia ${fmtInt(th.mean)} (w tym losowaniu ${sg(meanOf(v))}), odchylenie √(2 × ${fmtInt(s.k)}) = ${sg(th.sd)} (w tym losowaniu ${sg(sdOf(v))}).\n\nDo tej pory mierzyliśmy od normy: ${skladnikow(N5)}. Gdy zamiast normy użyjemy średniej z tych samych ${fmtInt(N5)} sesji, jeden składnik ginie: odchylenia od własnej średniej zawsze sumują się do zera, więc ostatnie wynika z pozostałych. Zostają ${T_DF(DF5)} ([[stopnie swobody]], lekcja 1.5). Wtedy wariancja z próby × (liczba sesji − 1) / prawdziwa wariancja ma rozkład chi-kwadrat o ${dfLoc(DF5)}. Dlatego odchylenie z ${sesji(N5)} w 90% powtórzeń leży od ${F2(SD_RANGE5[0])} do ${F2(SD_RANGE5[1])} prawdziwego, a mniejsze niż połowa prawdziwego wychodzi w ${pct1(P_HALF)} powtórzeń (w tym losowaniu ${pct1(share)}).`;
    },
    why: () => `Odchylenie z małej próby samo jest losowe, i to w rozkładzie chi-kwadrat: raz zaniżone, raz zawyżone. W kroku ${krok('t')} ta zmienność wejdzie do mianownika wyniku z.`,
    formulas: (s) => {
      const sq = shownSquares(s, SHOW_REP);
      const th = chiTheory(s.k);
      return [
        { result: term('suma kwadratów na taśmie', sq.total, sg(sq.total), 'suma'), expr: sq.sq.flatMap((v, i) => (i === 0 ? [term(`kwadrat wyniku z sesji ${i + 1}`, v, sg(v), 'kwadrat')] : ['+', term(`kwadrat wyniku z sesji ${i + 1}`, v, sg(v), 'kwadrat')])) },
        { result: term('odchylenie sumy', round(th.sd, 2), sg(th.sd), 'chi'), expr: ['√', '(', '2', '×', term('liczba składników', s.k, fmtInt(s.k)), ')'] },
      ];
    },
    controls: ['skladniki'],
    apply: (s, env) => ({ ...s, phase: 'chi2', k: onInt(env.params.skladniki, K_DEFAULT, K_SLIDER.min, K_SLIDER.max) }),
    animate: { duration: 12, frame: chiFrame, lead: 'Odcinki od sesji do normy zamieniamy w kwadraty i układamy je w słupek. Potem robimy to samo wiele razy.' },
  },
  {
    id: 't',
    title: 'Odchylenie z próby w mianowniku: t',
    predict: predictT,
    what: (s) => {
      const sh = shownRep(s, SHOW_REP);
      const share = countAbs(t5(s), Z_LIMIT) / REPS;
      const lim = countAbs(t5(s), TH5.limit) / REPS;
      return `Ten sam wzór, ale prawdziwe odchylenie ${T_SIGMA} ms zastępujemy odchyleniem policzonym z tych samych ${sesji(N5)} (przez (liczba sesji − 1)): t = (średnia − norma) / (odchylenie z próby / pierwiastek z liczby sesji). Na taśmie odchylenie z próby to ${F2(sh.sd)} ms zamiast ${T_SIGMA} ms. Licznik: ${F2(sh.mean)} − ${T_MU} = ${F2(sh.num)}. Mianownik: ${F2(sh.sd)} / ${T_SQRT5} = ${F2(sh.tDen)}. Wynik: ${F2(sh.num)} / ${F2(sh.tDen)} = ${F2(sh.t)}.\n\nGdy odchylenie z próby przypadkiem wyjdzie małe, mianownik się kurczy i wynik skacze daleko od zera. Dlatego histogram ma grubsze ogony niż dzwon (przerywana krzywa). To jest [[rozkład t]] (Student's t distribution): wynik z średniej, w którym prawdziwe odchylenie zastąpiono odchyleniem z próby. Inaczej: t = wynik z średniej / pierwiastek z (chi-kwadrat / stopnie swobody), bo kwadrat odchylenia z próby podzielony przez prawdziwą wariancję to chi-kwadrat o ${dfLoc(DF5)} (koniec kroku ${krok('chi2')}), podzielone przez ${fmtInt(DF5)}.\n\nOdpowiedź na pytanie z kroku: poza ±${T_Z} jest ${pct1(TH5.outside)} powtórzeń (w tym losowaniu ${pct1(share)}), a nie ${pct1(P_NORMAL)}. Granica, za którą jest tylko 5%, to ${F3(TH5.limit)} (w tym losowaniu za nią ${pct1(lim)}). Skrajne słupki zbierają wszystko, co wypadło poza ±6.`;
    },
    why: () => `Tablica t koryguje to, że rozrzut też zgadujemy z danych: przy ${dfLoc(DF5)} granica 5% leży dalej niż ${T_Z}, bo ogony są grubsze. W kroku ${krok('swobody')} sprawdzimy, jak ta granica zależy od liczby sesji.`,
    formulas: (s) => {
      const sh = shownRep(s, SHOW_REP);
      const c = countAbs(t5(s), Z_LIMIT);
      return [
        { result: term('mianownik (ms)', sh.tDen, F2(sh.tDen), 'srednia'), expr: [term('odchylenie z próby (ms)', sh.sd, F2(sh.sd)), '/', term('pierwiastek z liczby sesji', SQRT5, T_SQRT5)] },
        { result: term('(średnia − norma) (ms)', sh.num, F2(sh.num), 'srednia'), expr: [term('średnia z 5 sesji (ms)', sh.mean, F2(sh.mean), 'srednia'), '−', term('norma (ms)', MU, T_MU, 'norma')] },
        { result: term('t', sh.t, F2(sh.t), 'wynik'), expr: [term('(średnia − norma) (ms)', sh.num, F2(sh.num)), '/', term('mianownik (ms)', sh.tDen, F2(sh.tDen))] },
        { result: term(`część wyników poza ±${T_Z} w tym losowaniu`, c / REPS, fmtFixed(c / REPS, 4), 'alarm'), expr: [term(`powtórzenia z |t| większym niż ${T_Z}`, c, fmtInt(c), 'alarm'), '/', term('wszystkie powtórzenia', REPS, T_REPS)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 't' }),
    animate: { duration: 10, frame: repsFrame, lead: `To samo, ale z odchyleniem policzonym z tych ${fmtInt(N5)} sesji. Patrz, jak daleko od zera ląduje wynik.` },
  },
  {
    id: 'swobody',
    title: 'Średnia, rozrzut i liczba sesji',
    what: (s) => {
      const df = s.n - 1;
      const th = tTheory(df);
      const share = countAbs(s.tn, Z_LIMIT) / REPS;
      const spread =
        df > 2
          ? `Odchylenie t = √(stopnie swobody / (stopnie swobody − 2)) = √(${fmtInt(df)} / ${fmtInt(df - 2)}) = ${F2(th.sd)} (w tym losowaniu ${F2(sdOf(s.tn))}), czyli więcej niż odchylenie dzwonu, które wynosi 1.`
          : `Przy ${dfLoc(df)} odchylenie t w ogóle nie istnieje: ogony są tak grube, że rozrzut nie ma skończonej wartości.`;
      return `Rozkład t ma średnią 0, jak dzwon. Ale jego rozrzut zależy od liczby stopni swobody (liczba sesji − 1): im mniej stopni, tym szerzej. ${spread}\n\nSuwak „liczba sesji” ustawia teraz ${sesji(s.n)}, czyli ${T_DF(df)}. Granica, za którą jest 5%: ${F3(th.limit)}. Poza ±${T_Z} jest ${pct1(th.outside)} wyników (w tym losowaniu ${pct1(share)}).\n\nDla porównania: ${TABLE_N.map(tableLine).join(' · ')}.`;
    },
    why: () => `Przy ok. 30 sesjach różnica z dzwonem jest już mała (granica ${F3(tTheory(29).limit)} zamiast ${T_Z}), przy ${fmtInt(N5)} sesjach jest ogromna. Gdy sesji jest mało, trzeba brać granicę z tablicy t dla właściwych stopni swobody, a nie ${T_Z}.`,
    formulas: (s) => {
      const df = s.n - 1;
      const th = tTheory(df);
      const out: LiveFormula[] = [
        { result: term('stopnie swobody', df, fmtInt(df), 'granica'), expr: [term('liczba sesji', s.n, fmtInt(s.n)), '−', '1'] },
        { result: term('granica 5% (tablica t)', round(th.limit, 3), F3(th.limit), 'granica'), expr: [term(`granica dla ${dfGen(df)}`, round(th.limit, 3), F3(th.limit), 'granica')] },
      ];
      if (df > 2) out.push({ result: term('odchylenie t', round(th.sd, 2), F2(th.sd), 'dzwon'), expr: ['√', '(', term('stopnie swobody', df, fmtInt(df)), '/', term('(stopnie swobody − 2)', df - 2, fmtInt(df - 2)), ')'] });
      return out;
    },
    controls: ['sesje'],
    apply: (s, env) => {
      const n = onInt(env.params.sesje, N_DEFAULT, N_SLIDER.min, N_SLIDER.max);
      const tn = tValues(rowStats(drawData(env.rng(STREAM.krok4), REPS * n, MU, SIGMA), REPS, n), MU);
      return { ...s, phase: 'swobody', n, tn };
    },
  },
  {
    id: 'f',
    title: 'Iloraz wariancji: F',
    what: (s) => {
      const g = shownGroups(s, SHOW_REP);
      const th = fTheory(F_N - 1, F_N - 1);
      const v = fRatios(s);
      return `Dwie grupy po ${fmtInt(F_N)} sesji z Holu, obie z tego samego dzwonu: „przed” i „po”, bez żadnej różnicy. Dla każdej liczymy [[wariancja|wariancję]] z próby (kwadrat odchylenia, przez (liczba sesji − 1)): na taśmie przed ${F2(g.a)} ms², po ${F2(g.b)} ms². Dzielimy je: F = wariancja przed / wariancja po = ${F2(g.a)} / ${F2(g.b)} = ${F2(g.f)}. Powtarzamy to ${T_REPS} razy.\n\nWyniki układają się w [[rozkład F]] (F distribution): iloraz dwóch „chi-kwadrat podzielonych przez stopnie swobody”, tu o (${fmtInt(F_N - 1)}, ${fmtInt(F_N - 1)}) stopniach swobody. Średnia F to ${fmtInt(F_N - 1)} / ${fmtInt(F_N - 3)} = ${F2(th.mean)}, a nie 1: dzielenie przez małą wariancję ciągnie wynik w górę. Granica, za którą jest 5%: ${F2(th.limit)}.\n\nW ${pct1(th.twice)} powtórzeń jedna wariancja jest co najmniej ${krotnie(FACTOR_TWO)} większa od drugiej, w którąkolwiek stronę, mimo że nic się nie zmieniło; w tym losowaniu w ${pct1(countRatioBeyond(v, FACTOR_TWO) / REPS)}.`;
    },
    why: () => `Informacja „rozrzut czasu klatki wzrósł dwukrotnie” przy ${fmtInt(F_N)} sesjach w grupie to jeszcze nic niezwykłego: samo losowanie daje taki iloraz w prawie co trzeciej parze grup. Żeby uznać zmianę rozrzutu za sygnał, iloraz musi przekroczyć granicę z tablicy F (${F2(fTheory(F_N - 1, F_N - 1).limit)} dla tych dwóch grup).`,
    formulas: (s) => {
      const g = shownGroups(s, SHOW_REP);
      const th = fTheory(F_N - 1, F_N - 1);
      return [
        { result: term('F', g.f, F2(g.f), 'wynik'), expr: [term('wariancja przed (ms²)', g.a, F2(g.a), 'przed'), '/', term('wariancja po (ms²)', g.b, F2(g.b), 'po')] },
        { result: term('średnia F', round(th.mean, 2), F2(th.mean), 'srednia'), expr: [term('stopnie swobody grupy „po”', F_N - 1, fmtInt(F_N - 1)), '/', term('(stopnie swobody grupy „po” − 2)', F_N - 3, fmtInt(F_N - 3))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'f' }),
    animate: { duration: 10, frame: repsFrame, lead: `Dwie grupy po ${fmtInt(F_N)} sesji z tego samego dzwonu. Dzielimy wariancję jednej przez drugą i powtarzamy to wiele razy.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź, gdzie i pokrewne',
    what: (s) => {
      const a = countAbs(t5(s), Z_LIMIT) / REPS;
      const b = countAbs(t5(s), TH5.limit) / REPS;
      return `Odpowiedź: przy ${fmtCountCase(N5, 'sesji', 'sesjach')} granica ${T_Z} daje ok. ${fmtInt(100 * TH5.outside)}% fałszywych alarmów zamiast ${fmtInt(100 * P_NORMAL)}% (wzór ${pct1(TH5.outside)}, w tym losowaniu ${pct1(a)}). Właściwa granica to ${F3(TH5.limit)}: za nią jest ${pct1(0.05)} (w tym losowaniu ${pct1(b)}).\n\nGdzie to wraca. Rozkład t: przedziały dla średniej (lekcja 6.6) i testy t (8.A, 8.B, 8.C). Chi-kwadrat: testy zgodności i tabel (8.B, 8.D, 8.E), test dla wariancji (8.A) i odległość od środka chmury (lekcja 3.18). F: analiza wariancji (8.D) i porównanie rozrzutów (8.B).\n\nPokrewne: chi-kwadrat to [[rozkład gamma]] o kształcie stopnie swobody / 2 i skali 2 (lekcja 3.11); t² to F o (1, stopnie swobody); t przechodzi w dzwon przy wielu stopniach swobody (lekcja 3.19).`;
    },
    why: () => `Tak powstają tablice, których każą używać testy z części 8: to nie wzory z kapelusza, tylko rozkłady miar liczonych z małych prób normalnych. Przy małej liczbie sesji zawsze bierz granicę dla właściwych stopni swobody, a nie ${T_Z}.`,
    formulas: (s) => {
      const a = countAbs(t5(s), Z_LIMIT);
      const b = countAbs(t5(s), TH5.limit);
      return [
        { result: term(`odsetek poza ±${T_Z} w tym losowaniu`, a / REPS, fmtFixed(a / REPS, 4), 'alarm'), expr: [term('powtórzenia poza granicą', a, fmtInt(a), 'alarm'), '/', term('wszystkie powtórzenia', REPS, T_REPS)] },
        { result: term(`odsetek poza ±${F3(TH5.limit)} w tym losowaniu`, b / REPS, fmtFixed(b / REPS, 4), 'granica'), expr: [term('powtórzenia poza granicą', b, fmtInt(b), 'granica'), '/', term('wszystkie powtórzenia', REPS, T_REPS)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.16: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const WORD: Record<number, string> = { 5: 'pięciu' };

const lesson: Lesson<State> = {
  id: '3.16',
  title: `Dlaczego przy ${WORD[N5]} sesjach granica to nie ${T_Z}?`,
  part: 3,
  level: 'pogłębienie',
  requires: ['3.9'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Po poprawce w Holu analityk ma dopiero ${sesji(N5)}. Liczy wynik z ich średniego czasu klatki: (średnia − norma ${T_MU} ms) / (odchylenie z tych ${fmtInt(N5)} sesji / √${fmtInt(N5)}) i ogłasza zmianę, gdy wynik przekroczy ${T_Z} w którąkolwiek stronę. Jak często ogłosi zmianę, gdy poprawka nic nie zmieniła? Skąd biorą się trzy rozkłady, których tablic każą używać testy z części 8: [[rozkład t]] (Student's t distribution), [[rozkład chi-kwadrat]] (chi-squared distribution) i [[rozkład F]] (F distribution)?`,
  params: [
    { id: 'skladniki', label: 'Liczba składników', kind: 'slider', default: K_DEFAULT, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v) => fmtInt(v) },
    { id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: N_DEFAULT, min: N_SLIDER.min, max: N_SLIDER.max, step: N_SLIDER.step, format: (v) => fmtInt(v) },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
