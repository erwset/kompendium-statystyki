/**
 * LEKCJA 3.9 „Rozkład normalny” — ile klatek przekroczy próg 60 FPS i kiedy dzwonu nie zakładać.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe wpływy wszystkich klatek (10 000 × 12) + czasy ładowania + ustawienia suwaków
 * (liczba wpływów w kroku 2, średnia i odchylenie w kroku 3). Czasy klatek, histogramy i odczyty z danych —
 * liczone z surowych liczb. Liczby o dzwonie — ze wzoru; liczby z danych z dopiskiem „w tym losowaniu”.
 */
import { ease, lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned, verbFor } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { normalCdf, normalPdf } from '../../stats/prob';
import {
  BIN,
  DEFAULT_SEED,
  DOMAIN,
  FPS_LIMIT,
  FPS_RUN,
  HALF_W,
  K_MAX,
  K_SLIDER,
  LOAD,
  LOAD_BELL_OVER,
  LOAD_NEG,
  LOAD_TRUE_OVER,
  MACHINE_ABOVE,
  MACHINE_ABOVE_SD,
  MACHINE_REACH,
  MS_PER_S,
  MU,
  MU_SLIDER,
  N,
  N_ANIM,
  P_SHOWN,
  BELL_ABOVE,
  RULE,
  SD,
  SD_ONE,
  SD_SLIDER,
  SEC_PER_MIN,
  SMALL_COUNT,
  STEP_ORDER,
  STREAM_LOAD,
  STREAM_MACHINE,
  THRESH,
  TWELVE,
  Z_THRESH,
  Z_ZERO,
  binCounts,
  countAbove,
  countBetween,
  dataStats,
  drawInfluences,
  drawLoads,
  frameTimes,
  onGrid,
  round,
  sdOfK,
  stepNo,
  type StepId,
} from './model';
import {
  BOX_FRAME,
  BOX_WIDE,
  STEP_CAM,
  Z_AXIS_Y,
  barsOf,
  bellPoints,
  chartActors,
  chartGeom,
  frame,
  klatek,
  loadChart,
  machineActors,
  ms2,
  pct1,
  shownValues,
  term,
  type Chart,
  type Marker,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Wpływy klatek: wiersz klatki = 12 kolejnych liczb (ms). */
  w: Float64Array;
  /** Czasy ładowania (s) do kroku 7. */
  load: Float64Array;
  /** Liczba wpływów w sumie (krok 2), średnia i odchylenie dzwonu (krok 3). */
  k: number;
  mu: number;
  sd: number;
}

export const PREDICT_SHAPE = '3.9-p-ksztalt';
export const PREDICT_BAND = '3.9-p-pas';
/** Klatka pokazywana na maszynie po kroku 1 (ostatnia z animowanych). */
export const SHOWN_FRAME = N_ANIM - 1;

function setup(env: Env): State {
  return { phase: 'pytanie', w: drawInfluences(env, STREAM_MACHINE), load: drawLoads(env, STREAM_LOAD), k: K_MAX, mu: MU, sd: SD };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const F1 = (x: number): string => fmtNum(x, 1);
const T_MU = F1(MU);
const T_SD = F1(SD);
const T_THR = F1(THRESH);
const T_SQ = fmtFixed(round(Math.sqrt(TWELVE), 3), 3);
const T_SD1 = fmtFixed(round(SD_ONE, 3), 3);
const P5 = fmtFixed(P_SHOWN, 5);
const RULE_T = RULE.map((p) => pct1(p));
const T_ZT = F1(Z_THRESH);
const T_N = fmtInt(N);

// ───────────────────────────── dane pokazywane ─────────────────────────────

export const framesOf = (s: State): Float64Array => frameTimes(s.w, s.k, s.mu, s.sd);
export const holFrames = (s: State): Float64Array => frameTimes(s.w);
export const rowOf = (s: State, i: number): number[] => Array.from(s.w.subarray(i * K_MAX, (i + 1) * K_MAX));
/** Suma pokazanych (zaokrąglonych) wpływów klatki i — tak, jak na torach maszyny. */
export const shownSum = (vals: number[], k = K_MAX): number => round(shownValues(vals).slice(0, k).reduce((a, b) => a + b, 0), 2);
export const shareWithin = (v: Float64Array, mu: number, sd: number, z: number): number => countBetween(v, mu - z * sd, mu + z * sd) / v.length;
/** Wartość klatki pokazana na maszynie: MU + suma pokazanych wpływów. */
const resultText = (vals: number[], k: number): string => {
  const s = shownSum(vals, k);
  return `klatka = ${T_MU} ${s < 0 ? '−' : '+'} ${fmtFixed(Math.abs(s), 2)} = ${ms2(MU + s)}`;
};

// ───────────────────────────── wykresy ─────────────────────────────

const UNIT_H = 0.45;
const TOP_BLOCKS = BOX_FRAME.h / UNIT_H;
const bellPeak = (n: number, sd: number): number => n * BIN * normalPdf(0, 0, sd);
/** Szczyt dzwonu Holu sięga 62% wysokości — nad nim zostaje miejsce na odcinki reguły. */
const TOP_BASE = bellPeak(N, SD) / 0.62;
const topFor = (shown: number, maxCount: number, sd: number): number => Math.max(TOP_BLOCKS, 1.15 * maxCount, 1.1 * bellPeak(shown, sd), (TOP_BASE * shown) / N);
const fixedPhase = (p: Phase): boolean => p === 'regula' || p === 'prog' || p === 'gdzie' || p === 'pokrewne';
const zPhase = (p: Phase): boolean => p === 'parametry' || fixedPhase(p);
const tailPhase = (p: Phase): boolean => p === 'prog' || p === 'pokrewne';

function zMarkers(mu: number, sd: number): Marker[] {
  return [-3, -2, -1, 0, 1, 2, 3].map((z) => ({ key: `z${z}`, value: mu + z * sd, text: z === 0 ? 'średnia' : fmtSigned(z), row: z === 0 || Math.abs(z) === 2 ? 1 : 0, tag: 'odchylenia' }));
}

const xTicksFrame = [6, 8, 10, 12, 14, 16, 18];

interface Frame {
  /** Ile klatek w histogramie. */
  shown?: number;
  /** Krycie krzywej. */
  curve?: number;
  /** Klocki pojedynczych klatek (krok 1). */
  blocks?: BlockItem[];
  /** Wartości na maszynie (animacja). */
  machine?: number[] | null;
}

function frameChart(s: State, f: Frame): Chart {
  const p = s.phase;
  const visible = p !== 'ladowanie';
  const single = p === 'pytanie' || p === 'maszyna';
  const shown = f.shown ?? (single ? 0 : N);
  const v = framesOf(s);
  const counts = single ? [] : binCounts(v, DOMAIN[0], DOMAIN[1], BIN, shown);
  const top = single ? TOP_BLOCKS : topFor(shown, Math.max(0, ...counts), s.sd);
  const curve = f.curve ?? (single ? 0 : 1);
  const bell = (x: number): number => shown * BIN * normalPdf(x, s.mu, s.sd);
  const markers: Marker[] = zPhase(p) ? zMarkers(s.mu, s.sd) : [];
  if (tailPhase(p)) markers.push({ key: 'prog', value: THRESH, text: `próg ${T_THR} ms`, row: 2, tag: 'prog' });
  return {
    id: 'h-',
    box: BOX_FRAME,
    visible,
    domain: DOMAIN,
    top,
    bars: barsOf(counts, DOMAIN[0], BIN, (c, a, b) => `${fmtNum(a, 2)}–${fmtNum(b, 2)} ms: ${klatek(c)}`),
    blocks: f.blocks ?? (p === 'maszyna' ? frameBlocks(s, N_ANIM) : undefined),
    lines: curve > 0 ? [{ key: 'dzwon', points: bellPoints(DOMAIN, s.mu, s.sd, shown * BIN), color: 'ink', width: 2.5, opacity: curve, tags: ['dzwon'] }] : [],
    markers,
    fills: tailPhase(p) ? [{ key: 'ogon', lo: THRESH, hi: DOMAIN[1], f: bell, color: 'orange', opacity: 0.7, tag: 'prog' }] : p === 'regula' ? [{ key: 'pas', lo: MU - SD, hi: MU + SD, f: bell, color: 'orange', opacity: 0.35, tag: 'pas1' }] : [],
    spans:
      p === 'regula'
        ? [1, 2, 3].map((z) => ({ key: `r${z}`, lo: MU - z * SD, hi: MU + z * SD, y: 0.62 + 0.1 * z, text: RULE_T[z - 1], tag: `pas${z}` }))
        : [],
    xTicks: xTicksFrame,
    xFmt: (x) => fmtInt(x),
    yTicks: niceTicks(0, top, 4),
    yFmt: fmtInt,
    xTitle: 'czas klatki (ms)',
    yTitle: 'klatki',
    z: { mu: s.mu, sd: s.sd, visible: zPhase(p), y: Z_AXIS_Y },
  };
}


// ───────────────────────────── obraz ─────────────────────────────

const TITLES: Record<Phase, string> = {
  pytanie: 'Hol, sprzęt średni: maszyna czasu klatki',
  maszyna: `Maszyna: ${fmtInt(K_MAX)} drobnych wpływów na każdą klatkę`,
  dzwon: `${klatek(N)} z maszyny`,
  parametry: 'Dwa parametry: średnia i odchylenie',
  regula: 'Reguła 68–95–99,7',
  prog: `Próg ${fmtInt(FPS_LIMIT)} FPS: ${T_THR} ms`,
  gdzie: 'Gdzie dzwon pasuje: sprawdzian kształtu',
  ladowanie: `Czas ładowania: średnia ${fmtInt(LOAD.mean)} s, odchylenie ${fmtInt(LOAD.sd)} s`,
  pokrewne: 'Krewni dzwonu',
};

function legendOf(p: Phase): string {
  if (p === 'pytanie' || p === 'maszyna') return 'wskaźnik pomarańczowy: wpływ wydłuża klatkę · niebieski: skraca · klocek: jedna klatka';
  if (p === 'ladowanie') return 'słupki: ładowania · przerywana: dzwon o tej samej średniej i odchyleniu · pomarańczowe: < 0 s';
  if (p === 'dzwon') return `słupki: klatki w koszykach po ${fmtNum(BIN, 2)} ms · krzywa: dzwon o tej samej średniej i odchyleniu`;
  if (p === 'regula') return `kreski: średnia i ±1, ±2, ±3 odchylenia · pomarańczowe pole: od ${F1(MU - SD)} do ${F1(MU + SD)} ms`;
  if (tailPhase(p)) return `kreski: średnia i ±1, ±2, ±3 odchylenia · pomarańczowe pole: klatki dłuższe niż ${T_THR} ms`;
  return 'słupki: klatki · krzywa: dzwon · kreski: średnia i ±1, ±2, ±3 odchylenia';
}

function captionOf(s: State): string {
  switch (s.phase) {
    case 'pytanie':
      return 'Z lewej maszyna z dwunastoma wpływami, z prawej pusty histogram czasu klatki.';
    case 'maszyna':
      return `Na histogramie ${klatek(N_ANIM)} jako pojedyncze klocki.`;
    case 'dzwon':
      return `Histogram ${klatek(N)} (suma ${fmtInt(s.k)} ${s.k === 1 ? 'wpływu' : 'wpływów'}) i krzywa dzwonu o tej samej średniej i odchyleniu.`;
    case 'parametry':
      return `Dzwon o średniej ${ms2(s.mu)} i odchyleniu ${ms2(s.sd)}; pod osią ms druga oś: wynik z.`;
    case 'ladowanie':
      return `Histogram ${fmtInt(LOAD.n)} czasów ładowania i dzwon o tej samej średniej i odchyleniu.`;
    default:
      return 'Histogram klatek z Holu, dzwon i kreski co jedno odchylenie; pod spodem oś wyniku z.';
  }
}

function build(s: State, f: Frame = {}): SceneSpec {
  const p = s.phase;
  const machineVals = f.machine !== undefined ? f.machine : p === 'pytanie' ? null : rowOf(s, SHOWN_FRAME);
  const k = p === 'dzwon' ? s.k : K_MAX;
  const m = machineActors({
    values: machineVals,
    k,
    result: machineVals ? resultText(machineVals, k) : `klatka = ${T_MU} ms + suma wpływów`,
    visible: p !== 'ladowanie',
  });
  const parts = [frameChart(s, f), loadChart(s.load, p === 'ladowanie', BOX_WIDE)].map(chartActors);
  const labels: LabelItem[] = [...m.labels, ...parts.flatMap((x) => x.labels)];
  const actors: ActorSpec[] = [...m.actors, ...parts.flatMap((x) => x.actors)];
  return frame(STEP_CAM, actors, labels, TITLES[p], legendOf(p), captionOf(s));
}

const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let v = viewCache.get(s);
  if (!v) viewCache.set(s, (v = build(s)));
  return v;
}

/** Klocki pojedynczych klatek ułożone w koszykach; klatka `fall` spada z góry (u: 0 → 1). */
function frameBlocks(s: State, count: number, fall?: { i: number; u: number }): BlockItem[] {
  const v = holFrames(s);
  const { X } = chartGeom({ box: BOX_FRAME, domain: DOMAIN, top: TOP_BLOCKS });
  const heights = new Map<number, number>();
  const out: BlockItem[] = [];
  const n = fall ? fall.i + 1 : count;
  for (let i = 0; i < n; i++) {
    const b = Math.floor((v[i] - DOMAIN[0]) / BIN);
    const j = heights.get(b) ?? 0;
    heights.set(b, j + 1);
    const slot = BOX_FRAME.y0 + (j + 0.5) * UNIT_H;
    const top = BOX_FRAME.y0 + BOX_FRAME.h - UNIT_H;
    const y = fall && i === fall.i ? lerp(top, slot, ease(fall.u)) : slot;
    out.push({ key: `k${i}`, pos: [X(DOMAIN[0] + (b + 0.5) * BIN), y, 0.2], size: [(X(BIN) - X(0)) * 0.86, UNIT_H * 0.9, 0.3], color: 'blue', tags: ['klatka'], info: `klatka ${fmtInt(i + 1)}: ${ms2(MU + shownSum(rowOf(s, i)))}` });
  }
  return out;
}

// ───────────────────────────── animacje ─────────────────────────────

function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const pos = t * N_ANIM;
  const f = Math.min(N_ANIM - 1, Math.floor(pos));
  const u = pos - f;
  const from = f > 0 ? rowOf(next, f - 1) : new Array<number>(K_MAX).fill(0);
  const to = rowOf(next, f);
  const q = ease(Math.min(1, u / 0.5));
  const cur = to.map((x, j) => lerp(from[j], x, q));
  const blocks = u < 0.5 ? frameBlocks(next, f) : frameBlocks(next, f, { i: f, u: (u - 0.5) / 0.5 });
  return build(next, { machine: cur, blocks });
}

function bellFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const shown = N_ANIM + Math.round((N - N_ANIM) * t * t);
  return build(next, { shown, curve: Math.max(0, Math.min(1, (t - 0.75) / 0.25)) });
}

// ───────────────────────────── predykcje ─────────────────────────────

const RANGE_LO = MU - K_MAX * HALF_W;
const RANGE_HI = MU + K_MAX * HALF_W;
/** Najkrótsza i najdłuższa wartość. */
export function extremes(v: Float64Array): [number, number] {
  let mn = Infinity;
  let mx = -Infinity;
  for (const x of v) {
    mn = Math.min(mn, x);
    mx = Math.max(mx, x);
  }
  return [mn, mx];
}
const rangeText = (s: State): string => {
  const [mn, mx] = extremes(holFrames(s));
  return `W tym losowaniu najkrótsza klatka ma ${ms2(mn)}, a najdłuższa ${ms2(mx)} — daleko od skrajności maszyny (${F1(RANGE_LO)} i ${F1(RANGE_HI)} ms).`;
};

const predictShape: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SHAPE,
  title: 'kształt sumy',
  prompt: `Każda klatka to ${T_MU} ms plus suma ${fmtInt(K_MAX)} niezależnych wpływów, a każdy wpływ jest płaski: od ${fmtSigned(-HALF_W, 2)} do ${fmtSigned(HALF_W, 2)} ms, każda wartość równie możliwa.\n\n**Jaki kształt da histogram ${klatek(N)}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'plaski', text: 'płaski prostokąt' },
      { id: 'trojkat', text: 'trójkąt' },
      { id: 'dzwon', text: 'symetryczny dzwon' },
      { id: 'garby', text: 'dwa garby' },
    ],
  },
  hints: [
    'Ile jest sposobów, żeby suma wyszła bardzo duża? A ile, żeby wyszła blisko zera?',
    'Bardzo długa klatka wymaga, żeby prawie wszystkie wpływy naraz pchnęły w górę. Klatkę blisko średniej da się złożyć na mnóstwo sposobów: część wpływów w górę, część w dół.',
    'Środek bardzo częsty, brzegi coraz rzadsze i tak samo po obu stronach, bo wpływy są symetryczne. Dwa wpływy dają trójkąt, kilka zaokrągla go w dzwon.',
  ],
  explanation: `Suma wielu niezależnych, drobnych wpływów układa się w symetryczny dzwon, choć każdy wpływ z osobna jest płaski. Skrajne klatki wymagają zgody prawie wszystkich wpływów, a środek da się złożyć na bardzo wiele sposobów.`,
  reveal(answer, state) {
    const s = state as State;
    const data = ` ${rangeText(s)}`;
    const truthText = 'symetryczny dzwon';
    if (answer === 'dzwon') return { truthText, verdict: 'trafione', comment: `Trafione: suma wielu drobnych, niezależnych wpływów daje dzwon.${data}` };
    if (answer === 'plaski') return { truthText, verdict: 'daleko', comment: `Kusi, bo każdy wpływ jest płaski. Ale suma — nie: skrajną klatkę daje tylko zgoda prawie wszystkich wpływów, a środek da się złożyć na bardzo wiele sposobów.${data}` };
    if (answer === 'trojkat') return { truthText, verdict: 'blisko', comment: `Trójkąt daje suma dwóch wpływów (lekcja 3.8, pułapka 1). Przy ${fmtInt(K_MAX)} wpływach brzegi zaokrąglają się w dzwon — sprawdź suwakiem „liczba wpływów”.${data}` };
    return { truthText, verdict: 'daleko', comment: `Dwa garby wychodzą, gdy pod jednym histogramem są dwie grupy (np. dwa rodzaje sprzętu, lekcja 1.7). Tu jest jedna grupa i jeden mechanizm.${data}` };
  },
  samples: { correct: 'dzwon', wrong: 'plaski' },
};

const BAND_PCT = 100 * RULE[0];
const predictBand: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BAND,
  title: `pas od ${F1(MU - SD)} do ${F1(MU + SD)} ms`,
  prompt: `Dzwon klatek w Holu: średnia ${T_MU} ms, odchylenie ${T_SD} ms.\n\n**Jaki odsetek klatek leży między ${F1(MU - SD)} a ${F1(MU + SD)} ms?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    `Ile odchyleń od średniej leży ${F1(MU - SD)} ms, a ile ${F1(MU + SD)} ms?`,
    'To pas od jednego odchylenia poniżej do jednego powyżej średniej. Dzwon jest najwyższy właśnie tam, więc pas łapie więcej niż wynikałoby z jego szerokości.',
    `Wynik z brzegów: (${F1(MU - SD)} − ${T_MU}) / ${T_SD} = −1 i (${F1(MU + SD)} − ${T_MU}) / ${T_SD} = 1. Pole dzwonu między −1 a 1 to ${RULE_T[0]}.`,
  ],
  explanation: `Od ${F1(MU - SD)} do ${F1(MU + SD)} ms to średnia ± jedno odchylenie, a w tym pasie leży ${RULE_T[0]} pola każdego dzwonu.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const d = shareWithin(holFrames(s), MU, SD, 1);
    const truthText = `ze wzoru ${RULE_T[0]}; w tym losowaniu ${pct1(d)}`;
    const data = ` W tym losowaniu w pasie ${verbFor(Math.round(d * N), 'leży', 'leżą', 'leży')} ${klatek(Math.round(d * N))} z ${T_N}.`;
    const miss = Math.abs(g - BAND_PCT);
    const verdict = miss <= 4 ? 'trafione' : miss <= 12 ? 'blisko' : 'daleko';
    let comment: string;
    if (Math.abs(g - 50) <= 5) comment = 'Połowa kusi, bo pas wygląda na „środek”. Ale dzwon jest najwyższy w środku, więc ten pas łapie wyraźnie więcej niż połowę klatek.';
    else if (g >= 90) comment = `Tyle łapie dopiero szerszy pas: ± 2 odchylenia (od ${F1(MU - 2 * SD)} do ${F1(MU + 2 * SD)} ms) to ${RULE_T[1]}.`;
    else if (verdict === 'trafione') comment = `Trafione: ± jedno odchylenie to ${RULE_T[0]} pola dzwonu.`;
    else comment = `Pas ± jedno odchylenie łapie ${RULE_T[0]} pola dzwonu.`;
    return { truthText, verdict, comment: comment + data };
  },
  samples: { correct: Math.round(BAND_PCT), wrong: 50 },
};

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const RANGE_T = (k: number): string => `od ${fmtNum(MU - k * HALF_W, 2)} do ${fmtNum(MU + k * HALF_W, 2)} ms`;
function shapeOf(k: number): string {
  if (k === 1) return `jeden wpływ: płaski prostokąt ${RANGE_T(1)} — [[rozkład jednostajny]] z lekcji 3.8`;
  if (k === 2) return 'dwa wpływy: trójkąt ze szczytem w środku';
  if (k <= 5) return `${fmtCount(k, 'wpływ', 'wpływy', 'wpływów')}: prawie dzwon, ale ogony jeszcze krótkie`;
  return `${fmtCount(k, 'wpływ', 'wpływy', 'wpływów')}: dzwon`;
}
const sqrtShown = (k: number): number => round(Math.sqrt(k), 3);
const sdShown = (k: number): number => round(round(SD_ONE, 3) * sqrtShown(k), 2);
const aboveCount = (s: State): number => countAbove(holFrames(s), THRESH);
const T_MACH = `${fmtInt(MACHINE_ABOVE)} ± ${fmtInt(MACHINE_ABOVE_SD)}`;
const SMALL_NEG = normalCdf(0, SMALL_COUNT, Math.sqrt(SMALL_COUNT));

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: suma drobnych wpływów',
    what: (s) => {
      const v = holFrames(s);
      const longer = countAbove(v.subarray(0, N_ANIM), MU);
      return `Czas klatki w Holu na sprzęcie średnim to średnio ${T_MU} ms. Do tego każda klatka dostaje ${fmtInt(K_MAX)} drobnych, niezależnych wpływów: fizyka, animacje, dźwięk, sieć i inne. Każdy wpływ to liczba z [[rozkład jednostajny|rozkładu jednostajnego]] (lekcja 3.8) od ${fmtSigned(-HALF_W, 2)} do ${fmtSigned(HALF_W, 2)} ms. Pomarańczowy wskaźnik wydłuża klatkę, niebieski ją skraca, a pasek „suma” zbiera wszystkie naraz.\n\nPuściliśmy ${klatek(N_ANIM)}: ${klatek(longer)} z ${fmtInt(N_ANIM)} ${verbFor(longer, 'wyszła', 'wyszły', 'wyszło')} ponad ${T_MU} ms. Ostatnia: ${resultText(rowOf(s, SHOWN_FRAME), K_MAX)}.\n\n[[odchylenie standardowe|Odchylenie]] jednego wpływu = szerokość / √${fmtInt(TWELVE)} = ${fmtNum(2 * HALF_W, 2)} / ${T_SQ} = ${T_SD1} ms. Wpływy są niezależne, więc ich wariancje się dodają (lekcja 2.10), a odchylenie sumy rośnie jak pierwiastek z liczby wpływów: ${T_SD1} × √${fmtInt(K_MAX)} = ${T_SD1} × ${T_SQ} = ${fmtFixed(sdShown(K_MAX), 2)} ms.`;
    },
    why: () => `Tak powstaje wiele wielkości w telemetrii: wynik to suma wielu małych, niezależnych składników, z których żaden nie rządzi. Odchylenie sumy znamy już z rachunku: ${T_SD} ms. Kształt histogramu weźmie się z tego mechanizmu, a nie z „natury” czasu klatki. W następnym kroku puścimy ${klatek(N)} i zobaczymy, jaki to kształt.`,
    formulas: (s) => {
      const vals = rowOf(s, SHOWN_FRAME);
      const sum = shownSum(vals);
      return [
        { result: term('czas tej klatki (ms)', MU + sum, fmtFixed(MU + sum, 2), 'klatka'), expr: [term('średnia w Holu', MU, T_MU), '+', term(`suma ${fmtInt(K_MAX)} wpływów`, sum, fmtFixed(sum, 2), 'suma')] },
        { result: term('odchylenie jednego wpływu (ms)', round(SD_ONE, 3), T_SD1), expr: [term('szerokość (ms)', 2 * HALF_W, fmtNum(2 * HALF_W, 2)), '/', term(`pierwiastek z ${fmtInt(TWELVE)}`, sqrtShown(TWELVE), T_SQ)] },
        { result: term(`odchylenie sumy ${fmtInt(K_MAX)} wpływów (ms)`, sdShown(K_MAX), fmtFixed(sdShown(K_MAX), 2)), expr: [term('odchylenie jednego', round(SD_ONE, 3), T_SD1), '×', term(`pierwiastek z liczby wpływów (${fmtInt(K_MAX)})`, sqrtShown(K_MAX), T_SQ)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'maszyna' }),
    animate: { duration: 9, frame: machineFrame, lead: 'Puszczamy kilka klatek przez maszynę. Patrz, jak wskaźniki ustawiają się losowo, a suma przesuwa klocek na histogram.' },
  },
  {
    id: 'dzwon',
    title: `${klatek(N)} i dzwon`,
    predict: predictShape,
    what: (s) => {
      const k = s.k;
      const [mn, mx] = extremes(framesOf(s));
      const bell = `Krzywa to [[rozkład normalny]] (normal (Gaussian) distribution), zwany dzwonem, o tej samej średniej (${T_MU} ms) i tym samym odchyleniu (${fmtFixed(sdShown(k), 2)} ms) co suma. To [[gęstość prawdopodobieństwa|gęstość]] (lekcja 2.11) przeliczona na klatki: klatek w koszyku ≈ liczba klatek × szerokość koszyka × wysokość krzywej.`;
      const head =
        k === K_MAX
          ? `Puściliśmy ${klatek(N)}. Histogram układa się w symetryczny dzwon: najwięcej klatek blisko średniej, coraz mniej dalej. ${bell}\n\nSuwak „liczba wpływów” pokazuje, jak ten kształt powstaje: jeden wpływ daje płaski prostokąt, dwa — trójkąt, kilka — prawie dzwon.`
          : `Puściliśmy ${klatek(N)}, ale suwak „liczba wpływów” zostawił w sumie tylko ${shapeOf(k)}. ${bell}`;
      return `${head} Maszyna pozwala na klatki ${RANGE_T(k)}, a w tym losowaniu najkrótsza ma ${ms2(mn)}, najdłuższa ${ms2(mx)}: skrajności prawie się nie zdarzają.`;
    },
    why: () =>
      `Suma wielu niezależnych, drobnych składników sama dąży do dzwonu, jakikolwiek kształt ma pojedynczy składnik: każdy wpływ jest płaski, a suma nie. Skrajna klatka wymaga zgody prawie wszystkich wpływów, a klatkę blisko średniej da się złożyć na bardzo wiele sposobów. Ogólne twierdzenie o tym poznamy w lekcji 6.3. W następnym kroku zobaczymy, że cały dzwon opisują dwie liczby.`,
    formulas: (s) => {
      const k = s.k;
      const h = round(normalPdf(0, 0, sdShown(k)), 4);
      return [
        { result: term(`odchylenie sumy ${fmtInt(k)} ${k === 1 ? 'wpływu' : 'wpływów'} (ms)`, sdShown(k), fmtFixed(sdShown(k), 2)), expr: [term('odchylenie jednego', round(SD_ONE, 3), T_SD1), '×', term(`pierwiastek z liczby wpływów (${fmtInt(k)})`, sqrtShown(k), fmtFixed(sqrtShown(k), 3))] },
        { result: term('klatek w koszyku przy średniej (dzwon)', Math.round(N * BIN * h), fmtInt(N * BIN * h), 'dzwon'), expr: [term('liczba klatek', N, T_N), '×', term('szerokość koszyka (ms)', BIN, fmtNum(BIN, 2)), '×', term('wysokość krzywej w środku (na ms)', h, fmtFixed(h, 4), 'dzwon')] },
      ];
    },
    controls: ['wplywy'],
    apply: (s, env) => {
      const k = Math.round(onGrid(env.params.wplywy, K_SLIDER, K_MAX));
      return { ...s, phase: 'dzwon', k, mu: MU, sd: sdOfK(k) };
    },
    animate: { duration: 8, frame: bellFrame, lead: `Puszczamy przez maszynę ${klatek(N)}. Patrz, jaki kształt układa histogram.` },
  },
  {
    id: 'parametry',
    title: 'Dwa parametry: średnia i odchylenie',
    what: (s) => {
      const z = round((THRESH - s.mu) / s.sd, 2);
      return `Wracamy do pełnej maszyny z ${fmtInt(K_MAX)} wpływami. Dzwon ma dwa [[parametr|parametry]]: średnią (gdzie stoi środek) i odchylenie (jak szeroko się rozlewa). Suwaki: średnia ${ms2(s.mu)}, odchylenie ${ms2(s.sd)}. Te same klatki przeliczamy: nowa wartość = średnia + odchylenie × (klatka − ${T_MU}) / ${T_SD}. Średnia przesuwa dzwon, odchylenie go rozciąga albo ściska, a kształt zostaje ten sam.\n\nPod osią ms stoi druga oś: [[wynik z]] (lekcja 1.9) = (wartość − średnia) / odchylenie. Kreski nad wykresem to średnia i wartości o 1, 2, 3 odchylenia od niej; na osi wyniku z zawsze stoją w tych samych miejscach: 0, ±1, ±2, ±3. Próg ${T_THR} ms ma teraz wynik z = (${T_THR} − ${fmtNum(s.mu, 2)}) / ${fmtNum(s.sd, 2)} = ${fmtFixed(z, 2)}.`;
    },
    why: () => `Skoro kształt jest zawsze ten sam, każdy dzwon to ten sam dzwon na innej podziałce. Szansę dla dowolnej wartości wystarczy znaleźć raz, na osi wyniku z: jedna tablica (albo jedna funkcja w Pythonie) obsłuży każdy czas klatki, każdą strefę i każdy sprzęt. W następnym kroku odczytamy z tej osi trzy najważniejsze pola.`,
    formulas: (s) => {
      const z = round((THRESH - s.mu) / s.sd, 2);
      return [
        { result: term('wynik z progu', z, fmtFixed(z, 2), 'prog'), expr: ['(', term('próg (ms)', THRESH, T_THR), '−', term('średnia (ms)', s.mu, fmtNum(s.mu, 2)), ')', '/', term('odchylenie (ms)', s.sd, fmtNum(s.sd, 2))] },
        { result: term('wartość o 2 odchylenia nad średnią (ms)', s.mu + 2 * s.sd, fmtNum(s.mu + 2 * s.sd, 2), 'odchylenia'), expr: [term('średnia', s.mu, fmtNum(s.mu, 2)), '+', '2', '×', term('odchylenie', s.sd, fmtNum(s.sd, 2))] },
      ];
    },
    controls: ['srednia', 'odchylenie'],
    apply: (s, env) => ({ ...s, phase: 'parametry', k: K_MAX, mu: onGrid(env.params.srednia, MU_SLIDER, MU), sd: onGrid(env.params.odchylenie, SD_SLIDER, SD) }),
  },
  {
    id: 'regula',
    title: 'Reguła 68–95–99,7',
    predict: predictBand,
    what: (s) => {
      const v = holFrames(s);
      const d = [1, 2, 3].map((z) => pct1(shareWithin(v, MU, SD, z)));
      const band = (z: number): string => `od ${T_MU} − ${fmtInt(z)} × ${T_SD} = ${F1(MU - z * SD)} do ${T_MU} + ${fmtInt(z)} × ${T_SD} = ${F1(MU + z * SD)} ms`;
      return `Wracamy do Holu: średnia ${T_MU} ms, odchylenie ${T_SD} ms. [[reguła 68–95–99,7|Reguła 68–95–99,7]] (empirical rule) mówi, ile pola dzwonu leży blisko średniej.\n\n±1 odchylenie, ${band(1)}: ${RULE_T[0]} klatek (pomarańczowe pole). ±2 odchylenia, ${band(2)}: ${RULE_T[1]}. ±3 odchylenia, ${band(3)}: ${RULE_T[2]}.\n\nW tym losowaniu: ${d[0]}, ${d[1]} i ${d[2]} klatek.`;
    },
    why: () => {
      const out2 = pct1((1 - RULE[1]) / 2);
      const per1000 = fmtNum(1000 * (1 - RULE[2]), 1);
      return `Trzy liczby wystarczą do szybkiej oceny bez kalkulatora: poza ±2 odchyleniami leży ok. 5% wartości, po ${out2} z każdej strony, a poza ±3 — ${per1000} na tysiąc. Działa to tylko wtedy, gdy kształt jest dzwonem. W następnym kroku policzymy szansę dla progu, który nie leży na żadnej kresce.`;
    },
    formulas: (s) => {
      const v = holFrames(s);
      const c = countBetween(v, MU - SD, MU + SD);
      return [
        { result: term('dolny brzeg pasu ±1 (ms)', MU - SD, F1(MU - SD), 'pas1'), expr: [term('średnia', MU, T_MU), '−', term('odchylenie', SD, T_SD)] },
        { result: term('górny brzeg pasu ±1 (ms)', MU + SD, F1(MU + SD), 'pas1'), expr: [term('średnia', MU, T_MU), '+', term('odchylenie', SD, T_SD)] },
        { result: term('część klatek w pasie ±1 w tym losowaniu', c / N, fmtFixed(c / N, 4), 'pas1'), expr: [term(`klatki od ${F1(MU - SD)} do ${F1(MU + SD)} ms`, c, fmtInt(c), 'pas1'), '/', term('wszystkie klatki', N, T_N)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'regula', k: K_MAX, mu: MU, sd: SD }),
  },
  {
    id: 'prog',
    title: `Odpowiedź 1: próg ${fmtInt(FPS_LIMIT)} FPS`,
    what: (s) => {
      const c = aboveCount(s);
      return `Próg ${fmtInt(FPS_LIMIT)} FPS to ${fmtInt(MS_PER_S)} / ${fmtInt(FPS_LIMIT)} = ${T_THR} ms na klatkę. Trzy kroki.\n\nWynik z = (${T_THR} − ${T_MU}) / ${T_SD} = ${T_ZT}: próg leży ${T_ZT} odchylenia nad średnią.\n\nSzansa przekroczenia = pole pod dzwonem na prawo od z = ${T_ZT} ≈ ${P5}, czyli ${fmtFixed(100 * P_SHOWN, 2)}% (pomarańczowe pole; odczyt z tablicy dzwonu albo z funkcji w Pythonie).\n\nKlatek na minutę przy ${fmtInt(FPS_RUN)} FPS = ${P5} × ${fmtInt(FPS_RUN)} × ${fmtInt(SEC_PER_MIN)} = ${fmtFixed(P_SHOWN * FPS_RUN * SEC_PER_MIN, 1)}, czyli ok. ${fmtInt(P_SHOWN * FPS_RUN * SEC_PER_MIN)}.\n\nW danych próg ${verbFor(c, 'przekroczyła', 'przekroczyły', 'przekroczyło')} ${klatek(c)} z ${T_N}. Wzór dzwonu daje ${fmtNum(BELL_ABOVE, 1)}; maszyna daje zwykle ${T_MACH}, bo jej ogon jest odrobinę chudszy niż dzwonu: dalej niż o ${fmtNum(MACHINE_REACH, 1)} ms od średniej w ogóle nie sięga.`;
    },
    why: () => `Z dwóch liczb, średniej i odchylenia, wychodzi szansa dowolnego progu — o ile kształt naprawdę jest dzwonem. Liczba z danych jest losowa i skacze o kilka klatek między przebiegami; wzór daje odpowiedź stałą. Zanim jednak użyjesz wzoru, sprawdź kształt: tym zajmuje się następny krok.`,
    formulas: (s) => {
      const c = aboveCount(s);
      return [
        { result: term('wynik z progu', Z_THRESH, T_ZT, 'prog'), expr: ['(', term('próg (ms)', THRESH, T_THR), '−', term('średnia (ms)', MU, T_MU), ')', '/', term('odchylenie (ms)', SD, T_SD)] },
        { result: term('szansa przekroczenia', P_SHOWN, P5, 'prog'), expr: [term(`pole dzwonu na prawo od z = ${T_ZT} (tablica)`, P_SHOWN, P5, 'prog')] },
        { result: term(`klatek na minutę przy ${fmtInt(FPS_RUN)} FPS`, P_SHOWN * FPS_RUN * SEC_PER_MIN, fmtFixed(P_SHOWN * FPS_RUN * SEC_PER_MIN, 1)), expr: [term('szansa przekroczenia', P_SHOWN, P5, 'prog'), '×', term('klatek na sekundę', FPS_RUN, fmtInt(FPS_RUN)), '×', term('sekund w minucie', SEC_PER_MIN, fmtInt(SEC_PER_MIN))] },
        { result: term('część ponad progiem w tym losowaniu', c / N, fmtFixed(c / N, 4), 'prog'), expr: [term('klatki ponad progiem', c, fmtInt(c), 'prog'), '/', term('wszystkie klatki', N, T_N)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'prog', k: K_MAX, mu: MU, sd: SD }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie dzwon pasuje',
    what: (s) => {
      const v = holFrames(s);
      const st = dataStats(v);
      return `Dzwon pasuje tam, gdzie wynik jest sumą wielu małych, niezależnych składników. W telemetrii: błąd pomiaru pozycji czujnika; drgania czasu klatki w spokojnej scenie (jak w naszej maszynie); **średnie** z wielu klatek albo wielu sesji, nawet gdy pojedyncze wartości dzwonem nie są (lekcja 6.3); suma wielu drobnych opóźnień.\n\nJak rozpoznać w danych: histogram symetryczny; średnia ≈ [[mediana]]; [[wykres kwantyl–kwantyl]] (lekcja 1.8) układa się w prostą; sprawdzian 68–95: w pasie ±1 odchylenie leży ok. 68% danych, w ±2 ok. 95%.\n\nW tym losowaniu: średnia ${ms2(st.mean)}, mediana ${ms2(st.median)}, odchylenie z danych ${ms2(st.sd)}; w pasie średnia z danych ± 1 odchylenie z danych leży ${pct1(shareWithin(v, st.mean, st.sd, 1))}, ± 2 — ${pct1(shareWithin(v, st.mean, st.sd, 2))} klatek. (Krok ${krok('regula')} liczył pasy wokół ${fmtNum(MU, 1)} ± ${fmtNum(SD, 1)} ms ze wzoru, stąd drobna różnica.)`;
    },
    why: () => `To lista kontrolna przed wzorem z kroku ${krok('prog')}. Wzór na szansę progu jest tylko tak dobry jak założenie o kształcie: przy innym kształcie liczby z ogona potrafią się mylić kilkakrotnie. W następnym kroku przykład, w którym dzwon zawodzi.`,
    formulas: (s) => {
      const st = dataStats(holFrames(s));
      const a = round(st.mean, 2);
      const b = round(st.median, 2);
      return [{ result: term('średnia − mediana w tym losowaniu (ms)', round(a - b, 2), fmtFixed(round(a - b, 2), 2)), expr: [term('średnia', a, fmtFixed(a, 2)), '−', term('mediana', b, fmtFixed(b, 2))], note: 'Przy dzwonie blisko zera: kształt jest symetryczny.' }];
    },
    apply: (s) => ({ ...s, phase: 'gdzie', k: K_MAX, mu: MU, sd: SD }),
  },
  {
    id: 'ladowanie',
    title: 'Odpowiedź 2: kiedy NIE zakładać dzwonu',
    what: (s) => {
      const over = countAbove(s.load, LOAD.limit) / LOAD.n;
      return `Czas ładowania sceny: średnia ${fmtInt(LOAD.mean)} s, odchylenie ${fmtInt(LOAD.sd)} s. Gdyby był dzwonem: wynik z zera = (0 − ${fmtInt(LOAD.mean)}) / ${fmtInt(LOAD.sd)} = ${fmtFixed(Z_ZERO, 2)}, a pole dzwonu na lewo od tego punktu to ${fmtFixed(LOAD_NEG, 3)}: ${pct1(LOAD_NEG)} ładowań trwałoby krócej niż zero sekund (pomarańczowe pole). To niemożliwe, więc dzwon tu nie pasuje.\n\nHistogram pokazuje ${fmtInt(LOAD.n)} ładowań o tej samej średniej i odchyleniu: nic poniżej zera, garb przesunięty w lewo i [[długi ogon]] w prawo. Ponad ${fmtInt(LOAD.limit)} s: dzwon mówi ${pct1(LOAD_BELL_OVER)}, prawdziwy kształt (logarytmiczno-normalny, lekcja 3.12) ${pct1(LOAD_TRUE_OVER)}, w tym losowaniu ${pct1(over)}.\n\nTak samo zachowują się inne wielkości dodatnie z długim ogonem (czasy, kwoty, rozmiary plików) i małe liczniki: przy średnio ${fmtNum(SMALL_COUNT, 1)} błędu na minutę dzwon dawałby ${pct1(SMALL_NEG)} minut z ujemną liczbą błędów, a błędów może być tylko 0, 1, 2…`;
    },
    why: () => `To najczęstszy błąd w raportach wydajności: „średnia ± 2 odchylenia” daje dla czasu ładowania ujemną dolną granicę, a udział długich ładowań wychodzi za mały. Dla wielkości dodatnich z długim ogonem licz percentyle wprost z danych albo przejdź na logarytmy (lekcja 3.12). W ostatnim kroku: krewni dzwonu.`,
    formulas: (s) => {
      const c = countAbove(s.load, LOAD.limit);
      const z = round(Z_ZERO, 2);
      return [
        { result: term('wynik z zera', z, fmtFixed(z, 2), 'ujemne'), expr: ['(', term('zero sekund', 0, '0'), '−', term('średnia (s)', LOAD.mean, fmtInt(LOAD.mean)), ')', '/', term('odchylenie (s)', LOAD.sd, fmtInt(LOAD.sd))] },
        { result: term('część dzwonu poniżej zera', round(LOAD_NEG, 3), fmtFixed(LOAD_NEG, 3), 'ujemne'), expr: [term(`pole dzwonu na lewo od z = ${fmtFixed(z, 2)} (tablica)`, round(LOAD_NEG, 3), fmtFixed(LOAD_NEG, 3), 'ujemne')] },
        { result: term(`część ładowań ponad ${fmtInt(LOAD.limit)} s w tym losowaniu`, c / LOAD.n, fmtFixed(c / LOAD.n, 4), 'limit'), expr: [term(`ładowania ponad ${fmtInt(LOAD.limit)} s`, c, fmtInt(c), 'limit'), '/', term('wszystkie ładowania', LOAD.n, fmtInt(LOAD.n))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'ladowanie' }),
  },
  {
    id: 'pokrewne',
    title: 'Krewni dzwonu',
    what: () =>
      'Dwumianowy i Poissona przy dużej średniej wyglądają jak dzwon (lekcje 3.2 i 3.5). Rozkład t to dzwon o grubszych ogonach, gdy odchylenie trzeba oszacować z małej próby (lekcja 3.16). Logarytmiczno-normalny: logarytm wartości jest dzwonem (lekcja 3.12). Normalny wielowymiarowy: dzwon w kilku wymiarach naraz, np. pozycja x, y, z (lekcja 3.18). Mieszanka dzwonów: kilka grup pod jednym histogramem (lekcja 3.17).',
    why: () =>
      `Na pytanie z początku: przy średniej ${T_MU} ms i odchyleniu ${T_SD} ms próg ${T_THR} ms przekracza ok. ${fmtFixed(100 * P_SHOWN, 2)}% klatek, czyli ok. ${fmtInt(P_SHOWN * FPS_RUN * SEC_PER_MIN)} klatek na minutę przy ${fmtInt(FPS_RUN)} FPS. Czasu ładowania (${fmtInt(LOAD.mean)} s ± ${fmtInt(LOAD.sd)} s) tą regułą liczyć nie wolno: wielkość jest dodatnia i ma długi ogon.`,
    apply: (s) => ({ ...s, phase: 'pokrewne', k: K_MAX, mu: MU, sd: SD }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.9: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.9',
  title: `Ile klatek przekroczy próg ${fmtInt(FPS_LIMIT)} FPS?`,
  part: 3,
  level: 'rdzeń',
  requires: ['2.11'],
  defaultSeed: DEFAULT_SEED,
  question: `Czas klatki w Holu na sprzęcie średnim: średnia ${T_MU} ms, odchylenie ${T_SD} ms. Jaki odsetek klatek przekroczy ${T_THR} ms (próg ${fmtInt(FPS_LIMIT)} FPS) i ile to klatek na minutę przy ${fmtInt(FPS_RUN)} FPS? I czy tę samą regułę wolno zastosować do czasu ładowania sceny, który ma średnią ${fmtInt(LOAD.mean)} s i odchylenie ${fmtInt(LOAD.sd)} s?`,
  params: [
    { id: 'wplywy', label: 'Liczba wpływów', kind: 'slider', default: K_MAX, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v) => fmtInt(v) },
    { id: 'srednia', label: 'Średnia (ms)', kind: 'slider', default: MU, min: MU_SLIDER.min, max: MU_SLIDER.max, step: MU_SLIDER.step, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'odchylenie', label: 'Odchylenie (ms)', kind: 'slider', default: SD, min: SD_SLIDER.min, max: SD_SLIDER.max, step: SD_SLIDER.step, format: (v) => `${fmtNum(v, 2)} ms` },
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

/** Do testów. */
export const _forTests = { formulasOf: (i: number, s: State, env: Env): LiveFormula[] => steps[i].formulas?.(s, env) ?? [] };
