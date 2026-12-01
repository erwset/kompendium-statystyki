/**
 * LEKCJA 6.10 „Która krzywa najlepiej tłumaczy nasze dane?” — największa wiarygodność (docs/specs/6.10.md).
 *
 * Układ plików: model.ts (stałe i rachunki), scene.ts (wykresy płaskie i wzgórze), lesson.ts (stan, kroki,
 * animacje — ten plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + ustawienia kandydata (średnia, odchylenie), wybór danych kroku 4, przełączniki kroku 6
 * i surowe dane losowe: 30 dodatkowych sesji (krok 6). Wszystko inne liczone w view/formulas.
 */
import { ease, lerpCamera, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CLIMB_START,
  CLIP,
  DATA,
  DEFAULT_SEED_6_10,
  DROP,
  DROP_EXACT,
  LEVEL,
  MEAN_RANGE,
  MEAN_STEP,
  N_BIG,
  PROP,
  SD_RANGE,
  SD_STEP,
  START,
  STEP_GAPS,
  STREAM_EXTRA,
  TIME_AXIS,
  Z95,
  bellHeight,
  climb,
  dropInterval,
  llNormal,
  llProp,
  meanDrop,
  mleCoverage,
  normalPeak,
  propPeak,
  ratePeak,
  roundTo,
  strongSessions,
  sum,
  type NormalPeak,
} from './model';
import {
  CAM_FLAT,
  CAM_FRONT,
  CAM_HILL,
  CAM_HILL_TOP,
  LOW_X,
  NORMAL_AXES,
  TOP,
  bellLines,
  curveChart,
  curveLines,
  dataBlocks,
  heightTable,
  hillScene,
  ll2,
  ms1,
  ms2,
  msX,
  sesji,
  timeAxis,
} from './scene';
import { axisTicks, linearScale } from '../../engine/scales';
import { tQuantile } from '../../stats/dist';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type StepId = 'kandydat' | 'liczba' | 'szczyt' | 'inne' | 'wzgorze' | 'ostrosc' | 'odpowiedz';
export type Phase = 'pytanie' | StepId;
export type Dane = 'odsetek' | 'przerwy';

export interface State {
  phase: Phase;
  /** Kandydat: średnia i odchylenie dzwonu (ms). */
  mean: number;
  sd: number;
  /** Dane kroku 4. */
  dane: Dane;
  /** Krok 6: 40 sesji zamiast 10. */
  big: boolean;
  /** Wzgórze z góry (poziomice). */
  top: boolean;
  /** 30 dodatkowych sesji mocnego sprzętu w Arenie (krok 6), czas klatki w ms. */
  extra: Float64Array;
}

const ORDER: StepId[] = ['kandydat', 'liczba', 'szczyt', 'inne', 'wzgorze', 'ostrosc', 'odpowiedz'];
const stepNo = (p: Phase): number => (p === 'pytanie' ? 0 : ORDER.indexOf(p) + 1);
const atLeast = (s: State, id: StepId): boolean => stepNo(s.phase) >= stepNo(id);

export const PREDICT_PEAK = '6.10-p-szczyt';
const N0 = DATA.length;
const DATA_ARR = Float64Array.from(DATA);

function setup(env: Env): State {
  return { phase: 'pytanie', mean: START.mean, sd: START.sd, dane: 'odsetek', big: false, top: false, extra: strongSessions(N_BIG - N0, env.rng(STREAM_EXTRA)) };
}

const snap = (v: unknown, r: [number, number], step: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? roundTo(Math.min(r[1], Math.max(r[0], Math.round(v / step) * step)), 2) : fallback;
const meanParam = (env: Env): number => snap(env.params.mean, MEAN_RANGE, MEAN_STEP, START.mean);
const sdParam = (env: Env): number => snap(env.params.sd, SD_RANGE, SD_STEP, START.sd);
const daneParam = (env: Env): Dane => (env.params.dane === 'przerwy' ? 'przerwy' : 'odsetek');

// ───────────────────────────── wartości pochodne ─────────────────────────────

const bigCache = new WeakMap<Float64Array, Float64Array>();
/** Dane, na których liczymy wzgórze: 10 sesji z pytania albo 40 (te same 10 + 30 nowych). */
export function dataOf(s: Pick<State, 'big' | 'extra'>): Float64Array {
  if (!s.big) return DATA_ARR;
  let d = bigCache.get(s.extra);
  if (!d) {
    d = new Float64Array(N0 + s.extra.length);
    d.set(DATA_ARR);
    d.set(s.extra, N0);
    bigCache.set(s.extra, d);
  }
  return d;
}

const peakCache = new WeakMap<Float64Array, NormalPeak>();
export function peakOf(xs: Float64Array): NormalPeak {
  let p = peakCache.get(xs);
  if (!p) peakCache.set(xs, (p = normalPeak(xs)));
  return p;
}

/** Siatka średnich dolnego wykresu: 13,0; 13,1; …; 19,0. */
export const MEAN_GRID: number[] = Array.from({ length: Math.round((MEAN_RANGE[1] - MEAN_RANGE[0]) / MEAN_STEP) + 1 }, (_, k) => roundTo(MEAN_RANGE[0] + k * MEAN_STEP, 2));
const meanCurveCache = new Map<number, number[]>();
function meanCurve(sd: number): number[] {
  let c = meanCurveCache.get(sd);
  if (!c) meanCurveCache.set(sd, (c = MEAN_GRID.map((m) => llNormal(DATA_ARR, m, sd))));
  return c;
}

/** Wysokości krzywej kandydata nad pomiarami z pytania. */
export const heightsOf = (m: number, sd: number): number[] => DATA.map((x) => bellHeight(x, m, sd));

/** Liczba w zapisie „1,9 × 10⁻¹⁰”. */
const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
export const sup = (n: number): string => String(n).replace(/[-0-9]/g, (c) => SUP[c]);
export function sci(x: number): { text: string; exp: number } {
  let e = Math.floor(Math.log10(x));
  let m = x / 10 ** e;
  if (roundTo(m, 1) >= 10) {
    e += 1;
    m /= 10;
  }
  return { text: `${fmtFixed(m, 1)} × 10${sup(e)}`, exp: e };
}

/** Szczyt odsetka i krzywa wiarygodności kroku 4. */
const P_GRID = Array.from({ length: 101 }, (_, k) => roundTo(k * 0.005, 3));
const RATE_GRID = Array.from({ length: 80 }, (_, k) => roundTo(0.01 * (k + 1), 2));
const GAP_SUM = sum(STEP_GAPS);
const llRate = (r: number): number => STEP_GAPS.length * Math.log(r) - r * GAP_SUM;
const GAP_AXIS: [number, number] = [0, 10];
const hX = linearScale(GAP_AXIS, [msX(TIME_AXIS[0]), msX(TIME_AXIS[1])]);
const P_X = linearScale([0, 0.5], LOW_X);
const R_X = linearScale([0, 0.8], LOW_X);

/** Droga „wspinaczki” po wzgórzu 10 sesji (krok 7) — stała, więc liczona raz. */
const CLIMB = climb((p) => llNormal(DATA_ARR, p[0], p[1]), [...CLIMB_START], [MEAN_RANGE, SD_RANGE]);

// ───────────────────────────── obraz ─────────────────────────────

const labelsActor = (items: LabelItem[]): ActorSpec => ({ kind: 'labels', id: 'etykiety', items });

function flatNormal(s: State, upTo?: number, moving?: number): SceneSpec {
  const m = moving ?? s.mean;
  const actors: ActorSpec[] = [timeAxis(), { kind: 'blocks', id: 'dane', shape: 'box', items: dataBlocks(DATA, msX, TOP.y0, (i) => `sesja ${i + 1}: ${ms1(DATA[i])}`) }];
  const labels: LabelItem[] = [];
  const showBell = s.phase !== 'pytanie';
  actors.push({ kind: 'lines', id: 'krzywa', series: showBell ? bellLines(DATA, { mean: m, sd: s.sd }) : [] });
  const overlays = showBell ? [heightTable(DATA, heightsOf(m, s.sd), atLeast(s, 'liczba'))] : [];
  if (atLeast(s, 'liczba')) {
    const values = meanCurve(s.sd);
    const llM = llNormal(DATA_ARR, m, s.sd);
    const peak = peakOf(DATA_ARR);
    const full = s.phase === 'szczyt' && moving === undefined;
    const c = curveChart({
      grid: MEAN_GRID,
      values,
      toX: msX,
      ticks: axisTicks(MEAN_RANGE, 6, fmtInt),
      xTitle: 'średnia kandydata (ms)',
      yTitle: 'log-wiarygodność',
      upTo: s.phase === 'liczba' ? MEAN_RANGE[0] - 1 : (upTo ?? MEAN_RANGE[1]),
      dot: { at: m, value: llM, text: ll2(llM) },
      peak: full ? { at: peak.mean, value: peak.ll, text: `szczyt: ${ms1(peak.mean)}` } : undefined,
    });
    actors.push(...c.actors);
    labels.push(...c.labels);
  }
  actors.push(labelsActor(labels));
  return {
    camera: CAM_FLAT,
    actors,
    overlays,
    caption: captionFlat(s),
  };
}

function captionFlat(s: State): string {
  switch (s.phase) {
    case 'pytanie':
      return `Niebieskie klocki: ${sesji(N0)} testowych mocnego sprzętu w Arenie, na osi czasu klatki.`;
    case 'kandydat':
      return 'Pomarańczowa krzywa: kandydat. Pionowe kreski: wysokość krzywej nad każdym pomiarem; liczby w tabeli.';
    case 'liczba':
      return 'Dolny wykres: log-wiarygodność. Kropka to ocena bieżącego kandydata.';
    default:
      return 'Pomarańczowy ślad: log-wiarygodność każdej średniej przy stałym odchyleniu. Przerywana kreska: szczyt.';
  }
}

function flatOther(s: State): SceneSpec {
  const labels: LabelItem[] = [];
  const actors: ActorSpec[] = [];
  let c: ReturnType<typeof curveChart>;
  if (s.dane === 'odsetek') {
    const blocks: BlockItem[] = Array.from({ length: PROP.n }, (_, i) => {
      const hit = i < PROP.k;
      return { key: `d${i}`, pos: [msX(TIME_AXIS[0]) + 0.4 + i * 0.85, TOP.y0 + 0.3, 0.3], size: [0.6, 0.6, 0.6], color: 'blue', glow: hit, tags: ['dane'], info: `sesja ${i + 1}: ${hit ? 'z przycięciem' : 'bez przycięcia'}` };
    });
    actors.push({ kind: 'axis', id: 'os-czas', from: [msX(TIME_AXIS[0]), TOP.y0, 0], to: [msX(TIME_AXIS[1]), TOP.y0, 0], ticks: [], title: `${sesji(PROP.n)}, lampka = przycięcie klatek` });
    actors.push({ kind: 'blocks', id: 'dane', shape: 'box', items: blocks });
    actors.push({ kind: 'lines', id: 'krzywa', series: [] });
    const peak = propPeak(PROP.k, PROP.n);
    c = curveChart({
      grid: P_GRID,
      values: P_GRID.map((p) => llProp(PROP.k, PROP.n, p)),
      toX: P_X,
      ticks: axisTicks([0, 0.5], 5, (v) => fmtNum(v, 1)),
      xTitle: 'odsetek sesji z przycięciem (kandydat)',
      yTitle: 'log-wiarygodność',
      peak: { at: peak, value: llProp(PROP.k, PROP.n, peak), text: `szczyt: ${fmtFixed(peak, 2)}` },
    });
  } else {
    const rate = ratePeak(STEP_GAPS);
    const dens = (v: number): number => rate * Math.exp(-rate * v);
    actors.push({ kind: 'axis', id: 'os-czas', from: [msX(TIME_AXIS[0]), TOP.y0, 0], to: [msX(TIME_AXIS[1]), TOP.y0, 0], ticks: axisTicks(GAP_AXIS, 6, fmtInt), title: 'przerwa między awariami serwera (h)' });
    actors.push({ kind: 'blocks', id: 'dane', shape: 'box', items: dataBlocks(STEP_GAPS, hX, TOP.y0, (i) => `przerwa ${i + 1}: ${fmtInt(STEP_GAPS[i])} h`) });
    actors.push({ kind: 'lines', id: 'krzywa', series: curveLines(STEP_GAPS, dens, hX, GAP_AXIS, 0.27) });
    c = curveChart({
      grid: RATE_GRID,
      values: RATE_GRID.map(llRate),
      toX: R_X,
      ticks: axisTicks([0, 0.8], 5, (v) => fmtNum(v, 1)),
      xTitle: 'tempo awarii na godzinę (kandydat)',
      yTitle: 'log-wiarygodność',
      peak: { at: rate, value: llRate(rate), text: `szczyt: ${fmtFixed(rate, 2)}` },
    });
  }
  actors.push(...c.actors);
  labels.push(...c.labels);
  actors.push(labelsActor(labels));
  return {
    camera: CAM_FLAT,
    actors,
    caption:
      s.dane === 'odsetek'
        ? 'U góry: sesje, lampka oznacza przycięcie. Na dole: log-wiarygodność każdego odsetka; przerywana kreska — szczyt.'
        : 'U góry: przerwy i krzywa wykładnicza w szczycie. Na dole: log-wiarygodność każdego tempa; przerywana kreska — szczyt.',
  };
}

function hill(s: State, extra: { grow?: number; pathUpTo?: number } = {}): { actors: ActorSpec[]; labels: LabelItem[] } {
  const xs = dataOf(s);
  const pk = peakOf(xs);
  const path = s.phase === 'odpowiedz' ? CLIMB.slice(0, Math.max(1, extra.pathUpTo ?? CLIMB.length)) : undefined;
  return hillScene({
    ...NORMAL_AXES,
    f: (a, b) => llNormal(xs, a, b),
    key: xs,
    peak: [pk.mean, pk.sd],
    peakLL: pk.ll,
    cand: s.phase === 'odpowiedz' ? undefined : [s.mean, s.sd],
    showPeak: true,
    peakText: `szczyt: ${ms1(pk.mean)}; ${ms2(pk.sd)}`,
    band: atLeast(s, 'ostrosc') ? DROP_EXACT : undefined,
    path: path && path.length > 1 ? [...path, ...Array.from({ length: CLIMB.length - path.length }, () => path[path.length - 1])] : path,
    grow: extra.grow,
    top: s.top,
  });
}

function hillView(s: State): SceneSpec {
  const h = hill(s);
  return { camera: s.top ? CAM_HILL_TOP : CAM_HILL, actors: [...h.actors, labelsActor(h.labels)], caption: captionHill(s) };
}

function captionHill(s: State): string {
  const base = `Siatka: log-wiarygodność każdej pary (średnia, odchylenie); niżej niż ${fmtInt(CLIP)} pod szczytem — na podłodze. Przerywany pręt: szczyt.`;
  if (s.phase === 'odpowiedz') return `${base} Pomarańczowa droga: wspinaczka komputera.`;
  if (s.phase === 'ostrosc') return `${base} Gruba poziomica: kandydaci mniej niż ${fmtNum(DROP, 2)} pod szczytem.`;
  return `${base} Pomarańczowa kulka: kandydat z suwaków.`;
}

function view(s: State): SceneSpec {
  if (s.phase === 'inne') return flatOther(s);
  if (atLeast(s, 'wzgorze')) return hillView(s);
  return flatNormal(s);
}

// ───────────────────────────── animacje ─────────────────────────────

function sweepFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const m = roundTo(MEAN_RANGE[0] + (MEAN_RANGE[1] - MEAN_RANGE[0]) * t, 2);
  return flatNormal(next, m, m);
}

/** Przygaszenie aktorów obrazu płaskiego (klatki przejścia do wzgórza). */
function fade(actors: ActorSpec[], a: number): ActorSpec[] {
  return actors.map((x): ActorSpec => {
    switch (x.kind) {
      case 'blocks':
        return { ...x, items: x.items.map((i) => ({ ...i, opacity: (i.opacity ?? 1) * a })) };
      case 'lines':
        return { ...x, series: x.series.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * a })) };
      case 'axis':
        return { ...x, opacity: (x.opacity ?? 1) * a };
      case 'labels':
        return { ...x, id: `${x.id}-plaskie`, items: x.items.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * a })) };
      default:
        return x;
    }
  });
}

const flatCache = new WeakMap<State, SceneSpec>();
/** Liczy z góry części klatek przejścia niezależne od t (płaski obraz, siatka i poziomice wzgórza), żeby pierwsza klatka nie płaciła za nie. */
function warmRise(prev: State, next: State): void {
  if (!flatCache.has(prev)) flatCache.set(prev, view(prev));
  hill(next);
}
function riseFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let flat = flatCache.get(prev);
  if (!flat) flatCache.set(prev, (flat = view(prev)));
  const a = 1 - phase(t, 0, 0.3);
  const h = hill(next, { grow: ease(phase(t, 0.3, 1)) });
  const late = phase(t, 0.6, 1);
  h.actors = h.actors.map((x) => (x.kind === 'axis' ? { ...x, opacity: (x.opacity ?? 1) * late } : x));
  const actors = [...(a > 0 ? fade(flat.actors, a) : fade(flat.actors, 0)), ...h.actors, labelsActor(h.labels.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * phase(t, 0.6, 1) })))];
  return { camera: lerpCamera(CAM_FRONT, next.top ? CAM_HILL_TOP : CAM_HILL, ease(phase(t, 0.15, 1))), actors, caption: 'Płaski wykres zamienia się w mapę: średnia wzdłuż, odchylenie w głąb.' };
}

function climbFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const h = hill(next, { pathUpTo: 1 + Math.floor((CLIMB.length - 1) * t) });
  return { camera: next.top ? CAM_HILL_TOP : CAM_HILL, actors: [...h.actors, labelsActor(h.labels)], caption: 'Komputer idzie po wzgórzu w stronę najszybszego wzrostu.' };
}

// ───────────────────────────── wzory ─────────────────────────────

const t2 = (label: string, value: number, digits: number, tag?: string) => {
  const v = roundTo(value + Math.sign(value) * 1e-9, digits);
  return { label, value: v, text: fmtFixed(v, digits), ...(tag ? { tag } : {}) };
};

/** log-wiarygodność = ln h₁ + ln h₂ + ln h₃ + (pozostałe) — składniki z trzema miejscami, jak w tabeli pod wykresem. */
export function llFormula(m: number, sd: number): LiveFormula {
  const hs = heightsOf(m, sd);
  const logs = hs.map((h) => roundTo(Math.log(h), 3));
  const total = roundTo(hs.reduce((a, h) => a + Math.log(h), 0), 2);
  const shownN = 3;
  // suma pozostałych z liczb pokazanych w tabeli — czytelnik może ją sprawdzić
  const rest = roundTo(logs.slice(shownN).reduce((a, b) => a + b, 0), 3);
  const expr: LiveFormula['expr'] = [];
  logs.slice(0, shownN).forEach((l, i) => {
    if (i > 0) expr.push('+');
    expr.push(t2(`ln wysokości nad ${fmtFixed(DATA[i], 1)}`, l, 3, `pomiar-${i}`));
  });
  expr.push('+', t2(`suma ${fmtInt(DATA.length - shownN)} pozostałych logarytmów`, rest, 3));
  return {
    result: t2('log-wiarygodność kandydata', total, 2, 'kandydat'),
    expr,
    note: 'Każdy logarytm jest w tabeli pod wykresem; trzy pierwsze stoją we wzorze osobno.',
  };
}

const meanFormula = (xs: Float64Array): LiveFormula => {
  const total = roundTo(sum(xs), 1);
  return { result: t2('średnia danych (ms)', total / xs.length, 1, 'szczyt'), expr: [t2('suma czasów klatki (ms)', total, 1, 'dane'), '/', { label: 'liczba sesji', value: xs.length, text: fmtInt(xs.length) }] };
};

/** Spadek log-wiarygodności o 1 ms od szczytu: liczba × odległość² / (2 × odchylenie²). */
function dropFormula(sd: number): LiveFormula {
  const v = meanDrop(N0, 1, sd);
  return {
    result: t2('spadek log-wiarygodności o 1 ms od szczytu', v, 2),
    expr: [{ label: 'liczba sesji', value: N0, text: fmtInt(N0) }, '×', { label: 'odległość² (ms²)', value: 1, text: '1' }, '/', '(', { label: 'dwa', value: 2, text: '2' }, '×', t2('odchylenie² (ms²)', sd * sd, 2), ')'],
  };
}

/** Spadek bieżącego kandydata: log-wiarygodność szczytu − kandydata (z pokazanych liczb). */
function candDropFormula(peakLL: number, candLL: number): LiveFormula {
  const a = roundTo(peakLL, 2);
  const b = roundTo(candLL, 2);
  return { result: t2('kandydat niżej od szczytu o', a - b, 2, 'kandydat'), expr: [t2('log-wiarygodność szczytu', a, 2, 'szczyt'), '−', t2('log-wiarygodność kandydata', b, 2, 'kandydat')] };
}

function sdFormulas(pk: NormalPeak): LiveFormula[] {
  const ss = roundTo(pk.ss, 1);
  const n = pk.n;
  return [
    { result: t2('odchylenie w szczycie (ms)', Math.sqrt(ss / n), 2, 'szczyt'), expr: ['pierwiastek z (', t2('suma kwadratów odchyleń (ms²)', ss, 1), '/', { label: 'liczba sesji', value: n, text: fmtInt(n) }, ')'] },
    { result: t2('odchylenie z dzieleniem przez n − 1 (ms)', Math.sqrt(ss / (n - 1)), 2), expr: ['pierwiastek z (', t2('suma kwadratów odchyleń (ms²)', ss, 1), '/', '(', { label: 'liczba sesji', value: n, text: fmtInt(n) }, '−', { label: 'jeden', value: 1, text: '1' }, ')', ')'] },
  ];
}

/** Połowa przedziału „spadek o 1,92” dla średniej: pierwiastek z (2 × 1,92 × odchylenie² / liczba). */
export function halfFormula(pk: NormalPeak): LiveFormula {
  const sd2 = roundTo(pk.sd * pk.sd, 2);
  const v = Math.sqrt((2 * DROP * sd2) / pk.n);
  return {
    result: t2('połowa szerokości przedziału średniej (ms)', v, 2, 'przedzial'),
    expr: ['pierwiastek z (', { label: 'dwa', value: 2, text: '2' }, '×', t2('spadek', DROP, 2), '×', t2('odchylenie² w szczycie (ms²)', sd2, 2), '/', { label: 'liczba sesji', value: pk.n, text: fmtInt(pk.n) }, ')'],
  };
}
export const halfOf = (pk: NormalPeak): number => roundTo(Math.sqrt((2 * DROP * roundTo(pk.sd * pk.sd, 2)) / pk.n), 2);

/** Przedział 1,92 dla odchylenia przy średniej w szczycie (krok 7). */
const SD_BAND = ((): [number, number] => {
  const pk = normalPeak(DATA_ARR);
  return dropInterval((v) => llNormal(DATA_ARR, pk.mean, v), pk.sd, 0.3, 10);
})();

// ───────────────────────────── predykcja ─────────────────────────────

const MEDIAN = (DATA[4] + DATA[5]) / 2;
/** Odległości kandydata od szczytu w zdaniu o spadku (krok 3). */
const D1 = 1;
const D2 = 2;

const predictPeak: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PEAK,
  title: 'gdzie szczyt log-wiarygodności',
  prompt: `Odchylenie kandydata zostaje ${ms1(START.sd)}, przesuwamy tylko jego średnią od ${fmtInt(MEAN_RANGE[0])} do ${fmtInt(MEAN_RANGE[1])} ms. **Przy jakiej średniej log-wiarygodność będzie największa?**`,
  input: { type: 'slider', min: MEAN_RANGE[0], max: MEAN_RANGE[1], step: MEAN_STEP, format: (v) => ms1(v) },
  hints: [
    'Log-wiarygodność to suma logarytmów wysokości. Gdzie postawić środek dzwonu, żeby żaden pomiar nie wpadł głęboko w ogon?',
    'Logarytm wysokości dzwonu nad pomiarem to stała minus kwadrat odległości pomiaru od środka (podzielony przez 2 × odchylenie²). Szukamy środka z najmniejszą sumą kwadratów odległości.',
    'Najmniejszą sumę kwadratów odległości daje średnia arytmetyczna danych: suma czasów / liczba sesji.',
  ],
  explanation: `Szczyt wypada w średniej danych: ${fmtFixed(sum(DATA), 1)} / ${fmtInt(N0)} = ${ms1(sum(DATA) / N0)}. Log-wiarygodność dzwonu zależy od średniej tylko przez sumę kwadratów odległości pomiarów od środka, a tę sumę najmniejszą robi właśnie średnia arytmetyczna.`,
  reveal(answer) {
    const a = Number(answer);
    const truth = peakOf(DATA_ARR).mean;
    const d = Math.abs(a - truth);
    const lost = meanDrop(N0, a - truth, START.sd);
    // nazwana pomyłka (mediana danych) — „daleko” przed progiem „blisko”
    const isMedian = Math.abs(a - MEDIAN) < 0.05 && d > 0.1 + 1e-9;
    const verdict = isMedian ? 'daleko' : d <= 0.1 + 1e-9 ? 'trafione' : d <= 0.5 + 1e-9 ? 'blisko' : 'daleko';
    let comment: string;
    if (verdict === 'trafione') comment = 'Szczyt leży w średniej danych — tak samo jak w Twoim przewidywaniu.';
    else if (isMedian)
      comment = `${ms1(MEDIAN)} to mediana danych. Przy dzwonie liczą się kwadraty odległości, więc daleki pomiar ${ms1(DATA[DATA.length - 1])} ciągnie szczyt mocniej niż w medianie. Kandydat ${ms1(a)} leży ${fmtFixed(lost, 2)} pod szczytem.`;
    else if (a >= DATA[4] && a <= DATA[7])
      comment = `Między ${ms1(DATA[4])} a ${ms1(DATA[7])} pomiary leżą najgęściej, ale szczyt zależy od wszystkich odległości, także od dalekich pomiarów w ogonach. Kandydat ${ms1(a)} leży ${fmtFixed(lost, 2)} pod szczytem.`;
    else comment = `Kandydat ${ms1(a)} leży ${fmtFixed(lost, 2)} pod szczytem: część pomiarów wpada mu w ogon, gdzie krzywa jest nisko.`;
    return { truthText: ms1(truth), verdict, comment };
  },
  samples: { correct: 16, wrong: 13.5 },
};

// ───────────────────────────── teksty ─────────────────────────────

const exps = (k: number, n: number): string => `odsetek${sup(k)} × (1 − odsetek)${sup(n - k)}`;

function extremes(s: State): { hi: number; lo: number } {
  const hs = heightsOf(s.mean, s.sd);
  let hi = 0;
  let lo = 0;
  hs.forEach((h, i) => {
    if (h > hs[hi]) hi = i;
    if (h < hs[lo]) lo = i;
  });
  return { hi, lo };
}

function candSentence(s: State, xs: Float64Array): string {
  const pk = peakOf(xs);
  const ll = llNormal(xs, s.mean, s.sd);
  const drop = roundTo(pk.ll, 2) - roundTo(ll, 2);
  const tail = roundTo(drop, 2) <= 0 ? ' — to szczyt' : `, ${fmtFixed(drop, 2)} pod szczytem`;
  return `log-wiarygodność ${ll2(ll)}${tail}`;
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'kandydat',
    title: 'Kandydat i wysokości',
    what: (s) => {
      const { hi, lo } = extremes(s);
      const hs = heightsOf(s.mean, s.sd);
      return `Bierzemy pierwszego kandydata: dzwon (rozkład normalny, lekcja 3.9) o średniej ${ms1(s.mean)} i odchyleniu ${ms1(s.sd)} — pomarańczowa krzywa. Pod nią ${sesji(N0)} — niebieskie klocki. Od każdego klocka pionowa kreska sięga do krzywej: to wysokość krzywej nad pomiarem, czyli [[gęstość prawdopodobieństwa|gęstość]] (lekcja 2.11). Wszystkie wysokości są w tabeli. Najwyżej krzywa stoi nad pomiarem ${ms1(DATA[hi])} (${fmtFixed(hs[hi], 3)}), najniżej nad ${ms1(DATA[lo])} (${fmtFixed(hs[lo], 3)}).`;
    },
    why: (s) => {
      const { lo } = extremes(s);
      return `Krzywa, która dobrze tłumaczy dane, stoi wysoko tam, gdzie leżą pomiary. Ten kandydat ma środek w ${ms1(s.mean)}, a pomiar ${ms1(DATA[lo])} leży ${ms1(Math.abs(DATA[lo] - s.mean))} dalej, w ogonie krzywej — tam krzywa „nie spodziewa się” pomiarów. Dziesięć wysokości to jeszcze nie ocena. Następny krok składa je w jedną liczbę.`;
    },
    formulas: (s) => {
      const { lo } = extremes(s);
      return [{ result: t2('odległość pomiaru od środka kandydata (ms)', DATA[lo] - s.mean, 1, `pomiar-${lo}`), expr: [t2('pomiar (ms)', DATA[lo], 1, `pomiar-${lo}`), '−', t2('średnia kandydata (ms)', s.mean, 1, 'krzywa')], note: 'Im dalej od środka, tym niżej krzywa: to pomiar z najniższą kreską.' }];
    },
    apply: (s) => ({ ...s, phase: 'kandydat', mean: START.mean, sd: START.sd }),
  },
  {
    id: 'liczba',
    title: 'Jedna liczba dla kandydata',
    what: (s) => {
      const ll = llNormal(DATA_ARR, s.mean, s.sd);
      const p = sci(Math.exp(ll));
      const zeros = -p.exp - 1;
      return `Pomiary są niezależne, więc „krzywa tłumaczy wszystkie naraz” liczymy jak szansę „i” w lekcji 2.4: mnożąc. Iloczyn dziesięciu wysokości to [[wiarygodność]] (likelihood) kandydata: ${p.text}, czyli ${fmtCount(zeros, 'zero', 'zera', 'zer')} po przecinku. Taka liczba jest niewygodna, a przy setkach pomiarów komputer zaokrągla ją do zera. Dlatego bierzemy logarytm naturalny (lekcja 3.12), który zamienia iloczyn w sumę. Suma logarytmów wysokości to [[log-wiarygodność]] (log-likelihood): ${ll2(ll)}. Kropka na dolnym wykresie pokazuje ją dla tego kandydata.`;
    },
    why: () =>
      'Każdy kandydat dostaje jedną ocenę, którą da się porównać z innymi: im wyżej, tym lepiej krzywa tłumaczy dane. Logarytm nie zmienia kolejności — większa wiarygodność to zawsze większa log-wiarygodność — więc najlepszego kandydata możemy szukać na samej sumie. Liczba jest ujemna, bo wysokości są tu ułamkami, a logarytm ułamka jest ujemny. Teraz pozostaje sprawdzić wielu kandydatów.',
    formulas: (s) => [llFormula(s.mean, s.sd)],
    apply: (s) => ({ ...s, phase: 'liczba' }),
  },
  {
    id: 'szczyt',
    title: 'Szukamy szczytu w jednym parametrze',
    what: (s) => {
      const pk = peakOf(DATA_ARR);
      return `Przesuwamy średnią kandydata od ${fmtInt(MEAN_RANGE[0])} do ${fmtInt(MEAN_RANGE[1])} ms co ${fmtNum(MEAN_STEP, 1)} ms; odchylenie zostaje ${ms1(s.sd)}. Pomarańczowy ślad na dolnym wykresie to log-wiarygodność każdego położenia. Układa się w odwrócone „U” ze szczytem przy ${ms1(pk.mean)}, czyli dokładnie w średniej danych. Suwakiem pod kartą ustawiasz własnego kandydata: teraz ${ms1(s.mean)}, ${candSentence(s, DATA_ARR)}.`;
    },
    why: (s) =>
      `Szczyt wypada w średniej arytmetycznej: znany wzór okazuje się „najlepszym tłumaczeniem” danych przy dzwonie. Spadek od szczytu rośnie z kwadratem odległości: kandydat o ${fmtInt(D1)} ms obok traci ${fmtFixed(meanDrop(N0, D1, s.sd), 2)}, a o ${fmtInt(D2)} ms obok — ${fmtFixed(meanDrop(N0, D2, s.sd), 2)}, czyli ${krotnie(meanDrop(N0, D2, s.sd) / meanDrop(N0, D1, s.sd))} więcej. Szczyt to przepis na oszacowanie z danych. Następny krok nada mu nazwę i sprawdzi go na innych rozkładach.`,
    predict: predictPeak,
    controls: ['mean'],
    formulas: (s) => {
      const pk = peakOf(DATA_ARR);
      return [meanFormula(DATA_ARR), dropFormula(s.sd), candDropFormula(pk.ll, llNormal(DATA_ARR, s.mean, s.sd))];
    },
    apply: (s, env) => ({ ...s, phase: 'szczyt', mean: meanParam(env) }),
    animate: {
      duration: 5,
      frame: (p, n, t) => sweepFrame(p, n, t),
      lead: `Przesuwamy średnią kandydata od ${fmtInt(MEAN_RANGE[0])} do ${fmtInt(MEAN_RANGE[1])} ms i zapisujemy log-wiarygodność każdego położenia.`,
    },
  },
  {
    id: 'inne',
    title: 'Nazwa i inne rozkłady',
    what: (s) => {
      const head =
        'Szczyt wiarygodności to [[estymator największej wiarygodności]] (maximum likelihood estimator, MLE): [[estymator]] z lekcji 6.4, czyli przepis „weź kandydata, przy którym nasze dane są najbardziej prawdopodobne”. Przepis działa dla każdego rozkładu; przełącznik pod kartą zmienia dane.';
      if (s.dane === 'odsetek') {
        const pk = propPeak(PROP.k, PROP.n);
        return `${head} Teraz: ${sesji(PROP.n)}, ${fmtCount(PROP.k, 'sesja', 'sesje', 'sesji')} z przycięciem klatek (lampki). Kandydatem jest odsetek sesji z przycięciem. Tu wysokość krzywej jest zwykłą szansą: sesja z przycięciem ma szansę „odsetek”, sesja bez — „1 − odsetek”. Wiarygodność to więc ${exps(PROP.k, PROP.n)} — krzywa z lekcji 3.15. Jej szczyt: ${fmtFixed(pk, 2)}.`;
      }
      const r = ratePeak(STEP_GAPS);
      return `${head} Teraz: ${fmtCount(STEP_GAPS.length, 'przerwa', 'przerwy', 'przerw')} między awariami serwera Galerii, razem ${fmtInt(GAP_SUM)} h. Czas do zdarzenia opisuje rozkład wykładniczy (lekcja 3.10); jego parametr to tempo, czyli liczba awarii na godzinę. Wysokość krzywej nad przerwą to tempo × e do potęgi (−tempo × przerwa). Szczyt: ${fmtFixed(r, 2)} awarii na godzinę.`;
    },
    why: () =>
      'Ten sam przepis „szukaj szczytu wiarygodności” dał dla dzwonu średnią danych, dla odsetka — odsetek z danych, a dla przerw — liczbę przerw podzieloną przez ich sumę. Znane wzory okazują się szczytami. Dzwon ma jednak dwa parametry, a do tej pory ruszaliśmy tylko średnią. Następny krok szuka szczytu dla średniej i odchylenia naraz.',
    controls: ['dane'],
    formulas: (s) => {
      if (s.dane === 'odsetek') {
        return [{ result: t2('szczyt: odsetek sesji z przycięciem', propPeak(PROP.k, PROP.n), 2, 'szczyt'), expr: [{ label: 'sesje z przycięciem', value: PROP.k, text: fmtInt(PROP.k), tag: 'dane' }, '/', { label: 'wszystkie sesje', value: PROP.n, text: fmtInt(PROP.n), tag: 'dane' }] }];
      }
      return [{ result: t2('szczyt: tempo awarii na godzinę', ratePeak(STEP_GAPS), 2, 'szczyt'), expr: [{ label: 'liczba przerw', value: STEP_GAPS.length, text: fmtInt(STEP_GAPS.length), tag: 'dane' }, '/', { label: 'suma przerw (h)', value: GAP_SUM, text: fmtInt(GAP_SUM), tag: 'dane' }] }];
    },
    apply: (s, env) => ({ ...s, phase: 'inne', dane: daneParam(env) }),
  },
  {
    id: 'wzgorze',
    title: 'Dwa parametry: wzgórze',
    what: (s) => {
      const pk = peakOf(DATA_ARR);
      return `Teraz ruszamy oba parametry dzwonu. Podłoga to wszystkie pary: średnia kandydata od ${fmtInt(MEAN_RANGE[0])} do ${fmtInt(MEAN_RANGE[1])} ms (wzdłuż) i jego odchylenie od ${fmtInt(SD_RANGE[0])} do ${fmtInt(SD_RANGE[1])} ms (w głąb). Wysokość siatki nad parą to log-wiarygodność tego kandydata; pary niżej niż ${fmtInt(CLIP)} pod szczytem leżą na podłodze. Szczyt (przerywany pręt): średnia ${ms1(pk.mean)}, odchylenie ${ms2(pk.sd)}. Pomarańczowa kulka to kandydat z suwaków: ${ms1(s.mean)} i ${ms2(s.sd)}, ${candSentence(s, DATA_ARR)}.`;
    },
    why: () => {
      const pk = peakOf(DATA_ARR);
      return `Szczyt odchylenia dzieli sumę kwadratów odchyleń przez liczbę sesji. Wersja z lekcji 1.5 dzieli przez n − 1 i daje ${ms2(pk.sd1)}. Szczyt przy małej próbie średnio lekko zaniża rozrzut: jest obciążony (lekcja 6.4), ale zgodny — przy dużej próbie różnica znika. Zobacz też kształt wzgórza: w stronę małych odchyleń opada stromo, w stronę dużych łagodnie. Za mały rozrzut dane wykluczają mocno, za duży słabiej. Jak szeroki jest szczyt, zmierzymy w następnym kroku.`;
    },
    controls: ['mean', 'sd', 'top'],
    formulas: (s) => {
      const pk = peakOf(DATA_ARR);
      return [meanFormula(DATA_ARR), ...sdFormulas(pk), candDropFormula(pk.ll, llNormal(DATA_ARR, s.mean, s.sd))];
    },
    apply: (s, env) => {
      const next: State = { ...s, phase: 'wzgorze', mean: meanParam(env), sd: sdParam(env), top: env.params.top === true };
      warmRise(s, next);
      return next;
    },
    animate: {
      duration: 4,
      frame: (p, n, t) => riseFrame(p, n, t),
      lead: 'Kamera unosi się nad płaszczyzną: na jednej osi średnia kandydata, na drugiej jego odchylenie.',
    },
  },
  {
    id: 'ostrosc',
    title: 'Ostrość szczytu',
    what: (s) => {
      const xs = dataOf(s);
      const pk = peakOf(xs);
      const h = halfOf(pk);
      const now = `Wąski szczyt znaczy, że dane mocno wskazują parametr; płaski — że słabo. Mierzymy to tak: którzy kandydaci leżą mniej niż ${fmtNum(DROP, 2)} pod szczytem? Na podłodze otacza ich gruba poziomica. Dla samej średniej (odchylenie stałe, równe szczytowemu) wychodzi szczyt ± ${ms2(h)}, czyli średnie od ${ms2(pk.mean - h)} do ${ms2(pk.mean + h)}.`;
      if (!s.big) return `${now} Przełącznik pod kartą dokłada ${sesji(N_BIG - N0)} z tej samej populacji.`;
      const h10 = halfOf(peakOf(DATA_ARR));
      return `${now} Przy ${fmtCountCase(N_BIG, 'sesji', 'sesjach')} szczyt przesunął się do ${ms2(pk.mean)} i ${ms2(pk.sd)}, a przedział jest ${krotnie(h10 / h)} węższy niż przy ${fmtCountCase(N0, 'sesji', 'sesjach')} (${ms2(h10)}).`;
    },
    why: (s) => {
      const pk = peakOf(dataOf(s));
      const sqrtN = roundTo(Math.sqrt(pk.n), 3);
      const sd = roundTo(pk.sd, 2);
      const sd1 = roundTo(pk.sd1, 2);
      const tq = roundTo(tQuantile(1 - (1 - LEVEL) / 2, pk.n - 1), 2);
      const cover = Math.round(mleCoverage(pk.n) * 100);
      return `Ma ten sam kształt co przedział z lekcji 6.5, tylko z odchyleniem ze szczytu (dzielonym przez liczbę sesji): ${fmtNum(Z95, 2)} × ${fmtFixed(sd, 2)} / ${fmtFixed(sqrtN, 3)} = ${fmtFixed((Z95 * sd) / sqrtN, 2)} ms. Liczba ${fmtNum(DROP, 2)} to połowa progu ${fmtNum(2 * DROP, 2)} z rozkładu chi-kwadrat (lekcja 3.16), dobranego tak, żeby przy dużej próbie przedział łapał prawdę w ${fmtPct(LEVEL)} przypadków. Przy ${fmtCountCase(pk.n, 'sesji', 'sesjach')} jest za wąski: łapie prawdę ok. ${fmtInt(cover)} razy na 100 prób, bo odchylenie z małej próby samo się waha. Uczciwszy jest przedział z mnożnikiem t z lekcji 6.6 i odchyleniem przez (liczba sesji − 1): ${fmtFixed(tq, 2)} × ${fmtFixed(sd1, 2)} / ${fmtFixed(sqrtN, 3)} = ${fmtFixed((tq * sd1) / sqrtN, 2)} ms. Wiarygodność daje więc nie tylko oszacowanie, ale i jego niepewność. ${krotnie(N_BIG / N0, 0)} więcej danych to szczyt ${krotnie(Math.sqrt(N_BIG / N0), 0)} węższy, bo szerokość maleje jak 1 / pierwiastek z liczby sesji (lekcja 6.2).`;
    },
    controls: ['wiecej', 'top'],
    formulas: (s) => [halfFormula(peakOf(dataOf(s)))],
    apply: (s, env) => ({ ...s, phase: 'ostrosc', big: env.params.wiecej === true, top: env.params.top === true }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: () => {
      const pk = peakOf(DATA_ARR);
      return `Do symulatora wstawiamy szczyt: średnia ${ms1(pk.mean)}, odchylenie ${ms2(pk.sd)}. Wersja z dzieleniem przez n − 1 dałaby ${ms2(pk.sd1)}. Różnica jest dużo mniejsza od niepewności: przy ${fmtCountCase(N0, 'sesji', 'sesjach')} mniej niż ${fmtNum(DROP, 2)} pod szczytem leżą odchylenia od ${ms2(SD_BAND[0])} do ${ms2(SD_BAND[1])}. Dla rozkładu gamma czasu doczytywania nie ma prostego wzoru na szczyt. Wtedy komputer „wspina się” po wzgórzu: pomarańczowa droga zaczyna się w ${ms1(CLIMB_START[0])} i ${ms2(CLIMB_START[1])} i w ${fmtCount(CLIMB.length - 1, 'kroku', 'krokach', 'krokach')} dochodzi do szczytu. Tak działa \`scipy.stats.gamma.fit\`.`;
    },
    why: () =>
      'Jeden przepis działa dla każdego rozkładu: policz wysokość krzywej nad każdym pomiarem, zsumuj logarytmy, znajdź szczyt — wzorem, jeśli jest, albo wspinaczką. Kształt szczytu mówi przy tym, jak pewne jest oszacowanie.',
    controls: ['top'],
    formulas: () => {
      const pk = peakOf(DATA_ARR);
      const a = roundTo(pk.sd1, 2);
      const b = roundTo(pk.sd, 2);
      return [{ result: t2('różnica dwóch odchyleń (ms)', a - b, 2), expr: [t2('odchylenie przez n − 1 (ms)', a, 2), '−', t2('odchylenie w szczycie (ms)', b, 2, 'szczyt')] }];
    },
    apply: (s, env) => ({ ...s, phase: 'odpowiedz', big: false, top: env.params.top === true }),
    animate: { duration: 4, frame: (p, n, t) => climbFrame(p, n, t), lead: 'Komputer zaczyna od przypadkowego kandydata i idzie w stronę najszybszego wzrostu.' },
  },
];

if (steps.some((s, k) => s.id !== ORDER[k])) throw new Error('Lekcja 6.10: ORDER nie zgadza się z kolejnością kroków.');

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.10',
  title: 'Która krzywa najlepiej tłumaczy nasze dane?',
  part: 6,
  level: 'pogłębienie',
  requires: [],
  defaultSeed: DEFAULT_SEED_6_10,
  question: `Symulator obciążenia ma losować czas klatki mocnego sprzętu w Arenie z dzwonu (rozkład normalny, lekcja 3.9). Z ${sesji(N0)} testowych mamy: ${DATA.map((x) => fmtFixed(x, 1)).join('; ')} ms. **Jaką średnią i jakie odchylenie wstawić — i dlaczego akurat te?** Za tydzień trzeba będzie dopasować rozkład gamma czasu doczytywania (lekcja 3.11), dla którego nie ma prostych wzorów. Jaki jeden przepis działa dla każdego rozkładu?`,
  params: [
    { id: 'mean', label: 'Średnia kandydata', kind: 'slider', default: START.mean, min: MEAN_RANGE[0], max: MEAN_RANGE[1], step: MEAN_STEP, format: (v) => ms1(v) },
    { id: 'sd', label: 'Odchylenie kandydata', kind: 'slider', default: START.sd, min: SD_RANGE[0], max: SD_RANGE[1], step: SD_STEP, format: (v) => ms2(v) },
    {
      id: 'dane',
      label: 'Dane',
      kind: 'choice',
      default: 'odsetek',
      options: [
        { value: 'odsetek', label: `odsetek: ${fmtInt(PROP.k)} przycięcia na ${fmtInt(PROP.n)} sesji` },
        { value: 'przerwy', label: `przerwy między awariami: ${fmtInt(STEP_GAPS.length)}, razem ${fmtInt(GAP_SUM)} h` },
      ],
    },
    { id: 'wiecej', label: `${fmtInt(N_BIG)} sesji zamiast ${fmtInt(N0)}`, kind: 'toggle', default: false },
    { id: 'top', label: 'Widok z góry (poziomice)', kind: 'toggle', default: false },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const _test = { CLIMB, SD_BAND, MEAN_GRID, sweepFrame, riseFrame };
