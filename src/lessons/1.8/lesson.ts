/**
 * LEKCJA 1.8 „Dystrybuanta empiryczna i wykres kwantyl–kwantyl” — średnia ta sama, czy build nic nie zmienił?
 *
 * Układ plików lekcji:
 *   model.ts   — dane dwóch buildów, schodki i percentyle, generator czasów klatki z długim ogonem, zbiory zadania 2,
 *   scene.ts   — wykres schodków z klockami, wykres kwantyl–kwantyl, linie progów, przenikanie obrazów,
 *   lesson.ts  — stan, siedem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe losowanie (1000 pomiarów z generatora do kroku 6) + próg budżetu z suwaka kroku 4.
 * Kroki 1–5 i 7 liczą wszystko ze stałych zestawów BUILD_14 i BUILD_15.
 */
import { ease, lerp3, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, FormulaTerm, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, sd, sum } from '../../stats/describe';
import {
  BUDGET,
  BUDGET_HIGH,
  BUDGET_MAX,
  BUDGET_MIN,
  BUILD_14,
  BUILD_15,
  CROSS_HI,
  CROSS_LO,
  DEFAULT_SEED_1_8,
  DIFFS,
  FLOOR_MS,
  FPS_HIGH,
  FPS_LOW,
  LEVEL,
  N,
  NAME_14,
  NAME_15,
  N_BIG,
  PAIRS,
  S14,
  S15,
  SHOWN_PAIR,
  STEP_ORDER,
  STREAM_STEP,
  TRUTH_P95,
  bellPairs,
  countAbove,
  countAtMost,
  drawFrames,
  interpQuantile,
  stepQuantile,
  stepRank,
  type StepId,
} from './model';
import {
  QQ,
  ROW_Y,
  STAIRS,
  STEPS_VIEW,
  STYLE_14,
  STYLE_15,
  at,
  blockItem,
  budgetLabel,
  buildGen,
  buildName,
  cachedView,
  capFirst,
  crossfade,
  diagonal,
  frac2,
  gridStairLine,
  hLine,
  legend,
  ms,
  msF,
  msTicks,
  ord,
  pName,
  pct,
  pomiarow,
  pomiarowGen,
  qqDots,
  rowPos,
  shareTicks,
  stairAxes,
  stairLine,
  stairPos,
  sx,
  sy,
  titleLabel,
  vLine,
  xAxis,
  yAxis,
  type BlockStyle,
  type Chart,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 6: 1000 pomiarów z generatora, w kolejności zapisu. */
  gen: Float64Array;
  /** Próg budżetu (ms) ustawiony suwakiem w kroku 4; wcześniej — wartość domyślna. */
  budget: number;
}

export const PARAM_BUDGET = 'prog';
export const PREDICT_P95 = '1.8-p-p95';

const V = STEPS_VIEW;
const SUM14 = sum(BUILD_14);
const SUM15 = sum(BUILD_15);
const MEAN14 = mean(BUILD_14);
const MEAN15 = mean(BUILD_15);
const SD14 = sd(BUILD_14, 0);
const SD15 = sd(BUILD_15, 0);
const RANK = stepRank(N, LEVEL);
const P95_14 = stepQuantile(S14, LEVEL);
const P95_15 = stepQuantile(S15, LEVEL);
const P95_14_INTERP = interpQuantile(S14, LEVEL);
const MAX14 = S14[N - 1];
const ABOVE = DIFFS.filter((d) => d > 0).length;
const POS_DIFFS = DIFFS.filter((d) => d > 0);
const FIRST_NEG = DIFFS.findIndex((d) => d < 0) + 1;

function setup(env: Env): State {
  return { phase: 'pytanie', gen: drawFrames(env.rng(STREAM_STEP), N_BIG), budget: BUDGET };
}

const budgetOf = (env: Env): number => {
  const v = env.params[PARAM_BUDGET];
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(BUDGET_MAX, Math.max(BUDGET_MIN, v)) : BUDGET;
};

const b14 = buildName(NAME_14);
const b15 = buildName(NAME_15);
const g14 = buildGen(NAME_14);
const g15 = buildGen(NAME_15);
const B14 = capFirst(b14);
const B15 = capFirst(b15);
const bud = (x: number): string => msF(x, 1);

// ───────────────────────────── obraz: schodki ─────────────────────────────

interface StairsOptions {
  /** Postęp wspinaczki każdego klocka (0 = w rzędzie, 1 = na stopniu). */
  p14: number[];
  p15: number[];
  means: boolean;
  budget: number | null;
  /** Odczyt odwrotny z kroku 3: poziom 0,95 i spadek na oś przy p95 buildu 1.4. */
  level: boolean;
  /** Krok 7: poziom 0,95 i spadki obu buildów. */
  answer: boolean;
  title: string;
  caption: string;
}

const ALL = (v: number): number[] => Array.from({ length: N }, () => v);

function buildBlocks(c: Chart, sorted: Float64Array, st: BlockStyle, prog: number[], row: number): BlockItem[] {
  return prog.map((p, k) => blockItem(c, sorted, k, st, lerp3(rowPos(c, sorted, k, row), stairPos(c, sorted, k, st === STYLE_15 ? 0.05 : 0), ease(p))));
}

function stairsScene(o: StairsOptions): SceneSpec {
  const c = STAIRS;
  const climbed14 = o.p14.reduce((a, v) => a + v, 0);
  const climbed15 = o.p15.reduce((a, v) => a + v, 0);
  const lines: LineSeries[] = [];
  if (climbed14 > 0) lines.push(stairLine(c, S14, 'schodki-14', 'blue', ['b14'], climbed14));
  if (climbed15 > 0) lines.push(stairLine(c, S15, 'schodki-15', 'orange', ['b15'], climbed15, 0.32));
  const marks: LineSeries[] = [];
  const labels: LabelItem[] = [titleLabel(o.title)];
  const rows: Array<[BlockStyle, number, number, number]> = [
    [STYLE_14, ROW_Y[0], climbed14, MEAN14],
    [STYLE_15, ROW_Y[1], climbed15, MEAN15],
  ];
  for (const [st, base, climbed, m] of rows) {
    const left = 1 - climbed / N;
    if (left > 0.02) labels.push({ key: `rzad-${st.tag}`, pos: [c.x0 - 0.25, base + 0.25, 0], text: st.name, anchor: 'right', color: st.color, tags: [st.tag], keepLit: true, ...(left < 1 ? { opacity: left } : {}) });
    if (o.means) {
      labels.push(
        { key: `srednia-${st.tag}`, pos: [sx(c, m), base - 0.35, 0.3], text: '▲', color: 'accent', tags: ['srednia'] },
        { key: `srednia-txt-${st.tag}`, pos: [sx(c, m) + 0.3, base - 0.35, 0.3], text: `średnia ${ms(m)}`, anchor: 'left', style: 'muted', tags: ['srednia'] },
      );
    }
  }
  const leg = [
    ...(climbed14 > 0 ? [{ text: b14, color: STYLE_14.color, tag: STYLE_14.tag }] : []),
    ...(climbed15 > 0 ? [{ text: b15, color: STYLE_15.color, tag: STYLE_15.tag }] : []),
  ];
  labels.push(...legend(c, leg));
  if (o.budget !== null) {
    marks.push(vLine(c, 'prog', o.budget, 1, 'ink', ['prog']));
    labels.push(budgetLabel(c, o.budget, `budżet ${bud(o.budget)}`));
  }
  if (o.level) {
    marks.push(hLine(c, 'poziom', LEVEL, P95_14, 'ink', ['poziom']), vLine(c, 'spadek-14', P95_14, LEVEL, 'ink', ['wynik']));
    labels.push(
      { key: 'poziom-podpis', pos: [c.x0 + 0.15, sy(c, LEVEL) - 0.3, 0.5], text: `poziom ${fmtFixed(LEVEL, 2)}`, anchor: 'left', tags: ['poziom'] },
      { key: 'spadek-podpis-14', pos: [sx(c, P95_14) + 0.15, c.y0 + 2.2, 0.5], text: ms(P95_14), anchor: 'left', style: 'value', tags: ['wynik'] },
    );
  }
  if (o.answer) {
    marks.push(hLine(c, 'poziom', LEVEL, MAX14, 'ink', ['poziom']), vLine(c, 'spadek-14', P95_14, LEVEL, 'blue', ['b14']), vLine(c, 'spadek-15', P95_15, LEVEL, 'orange', ['b15']));
    labels.push(
      { key: 'poziom-podpis', pos: [c.x0 + 0.15, sy(c, LEVEL) - 0.3, 0.5], text: `poziom ${fmtFixed(LEVEL, 2)}`, anchor: 'left', tags: ['poziom'] },
      { key: 'spadek-podpis-14', pos: [sx(c, P95_14) + 0.15, c.y0 + 2.2, 0.5], text: `${pName(LEVEL)} ${ms(P95_14)}`, anchor: 'left', color: 'blue', tags: ['b14'] },
      { key: 'spadek-podpis-15', pos: [sx(c, P95_15) + 0.15, c.y0 + 2.2, 0.5], text: `${pName(LEVEL)} ${ms(P95_15)}`, anchor: 'left', color: 'orange', tags: ['b15'] },
    );
  }
  return {
    camera: V.cam,
    actors: [
      ...stairAxes(c, 1, 'czas klatki (ms)', climbed14 + climbed15 > 0 ? 'odsetek pomiarów ≤ x' : 'odsetek pomiarów'),
      { kind: 'blocks', id: 'build14', shape: 'box', items: buildBlocks(c, S14, STYLE_14, o.p14, ROW_Y[0]) },
      { kind: 'blocks', id: 'build15', shape: 'box', items: buildBlocks(c, S15, STYLE_15, o.p15, ROW_Y[1]) },
      { kind: 'blocks', id: 'qq', shape: 'sphere', items: [] },
      { kind: 'lines', id: 'schodki', series: lines },
      { kind: 'lines', id: 'miary', series: marks },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: o.caption,
  };
}

// ───────────────────────────── obraz: kwantyl–kwantyl ─────────────────────────────

const QQ_LEGEND = [`nad przekątną: ${buildName(NAME_15)} wolniejszy`, 'równolegle: przesunięcie', 'stromiej: większy rozrzut', 'zagięcie na końcu: ogon'];

function qqPoints(opacity: (i: number) => number = () => 1): BlockItem[] {
  return qqDots(
    QQ,
    PAIRS.map((p) => p[0]),
    PAIRS.map((p) => p[1]),
    'q',
    'neutral',
    0.24,
    (i) => `${ord(i + 1)} para: ${b14} ${ms(PAIRS[i][0])}, ${b15} ${ms(PAIRS[i][1])}`,
    (i) => ['pary', DIFFS[i] > 0 ? 'nad' : DIFFS[i] < 0 ? 'pod' : 'na', `para-${i + 1}`],
  ).map((b, i) => ({ ...b, ...(opacity(i) < 1 ? { opacity: opacity(i) } : {}) }));
}

/** Pary pokazane z różnicą do przekątnej: SHOWN_PAIR i dwie ostatnie. */
const SHOWN_DIFFS = [SHOWN_PAIR, N - 1, N];

function qqScene(): SceneSpec {
  const c = QQ;
  const marks: LineSeries[] = [diagonal(c)];
  const labels: LabelItem[] = [titleLabel(`Wykres kwantyl–kwantyl: ${b14} i ${b15}`)];
  for (const k of SHOWN_DIFFS) {
    const [x, y] = PAIRS[k - 1];
    marks.push({ key: `roznica-${k}`, points: [at(c, x, x, 0.4), at(c, x, y, 0.4)], color: 'ink', width: 2, dashed: true, tags: [`para-${k}`] });
    const d = y - x;
    const left = d > 0;
    labels.push({ key: `roznica-${k}`, pos: [sx(c, x) + (left ? -0.15 : 0.15), sy(c, (x + y) / 2), 0.5], text: d > 0 ? `+${fmtInt(d)}` : fmtInt(d), anchor: left ? 'right' : 'left', style: 'value', tags: [`para-${k}`] });
  }
  labels.push({ key: 'jak-czytac', pos: [c.x1 + 0.5, c.y1 - 0.4, 0], text: 'Jak czytać:', anchor: 'left', style: 'title', keepLit: true });
  QQ_LEGEND.forEach((t, i) => labels.push({ key: `jak-${i}`, pos: [c.x1 + 0.5, c.y1 - 1.25 - 0.75 * i, 0], text: t, anchor: 'left', style: 'muted', keepLit: true }));
  labels.push({ key: 'przekatna-podpis', pos: [sx(c, 40), sy(c, 43), 0.5], text: 'przekątna', anchor: 'right', style: 'muted', tags: ['przekatna'] });
  return {
    camera: V.cam,
    actors: [
      yAxis(c, 'qq-y', `pomiar ${g15} (ms)`, msTicks(c.dy)),
      xAxis(c, 'qq-x', `pomiar ${g14} (ms)`, msTicks(c.dx)),
      { kind: 'blocks', id: 'build14', shape: 'box', items: [] },
      { kind: 'blocks', id: 'build15', shape: 'box', items: [] },
      { kind: 'blocks', id: 'qq', shape: 'sphere', items: qqPoints() },
      { kind: 'lines', id: 'schodki', series: [] },
      { kind: 'lines', id: 'miary', series: marks },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: `Punkt = para pomiarów z tego samego miejsca w szeregu: w poziomie ${b14}, w pionie ${b15}. Szara przekątna: tu leżałyby punkty, gdyby zbiory były takie same. Przerywane odcinki: różnica pary.`,
  };
}

// ───────────────────────────── obraz: QQ względem dzwonu (krok 6) ─────────────────────────────

const BELL_DX: [number, number] = [5, 30];
const ECDF_DX: [number, number] = [10, 40];
const BELL_ECDF: Chart = { x0: 3.4, x1: 10.2, y0: -5.5, y1: 5.5, dx: ECDF_DX, dy: [0, 1] };

const ceil5 = (v: number): number => 5 * Math.ceil(v / 5);
const bellChart = (maxY: number): Chart => ({ x0: -7.6, x1: 0.4, y0: -5.5, y1: 5.5, dx: BELL_DX, dy: [5, Math.max(45, ceil5(maxY))] });

/** Liczby kroku 6 ze stanu: pary QQ, p95 ze schodków, końce chmury. */
export function bellReadings(s: State) {
  const b = bellPairs(s.gen);
  const sorted = b.y;
  const n = sorted.length;
  return {
    pairs: b,
    sorted,
    n,
    rank: stepRank(n, LEVEL),
    p95: stepQuantile(sorted, LEVEL),
    maxData: sorted[n - 1],
    maxBell: b.x[n - 1],
    minData: sorted[0],
    minBell: b.x[0],
  };
}

function bellScene(s: State): SceneSpec {
  const r = bellReadings(s);
  const c = bellChart(r.maxData);
  const e = BELL_ECDF;
  const dots = qqDots(c, r.pairs.x, r.pairs.y, 'g', 'blue', 0.12, (i) => `${ord(i + 1)} pomiar w szeregu: ${ms(r.pairs.y[i], 1)}; dzwon: ${ms(r.pairs.x[i], 1)}`, () => ['gen']);
  const labels: LabelItem[] = [
    titleLabel(`${pomiarow(r.n)} z generatora: QQ względem dzwonu i schodki`),
    { key: 'przekatna-podpis', pos: [sx(c, BELL_DX[1]) - 0.1, sy(c, BELL_DX[1]) - 0.35, 0.5], text: 'przekątna', anchor: 'right', style: 'muted', tags: ['przekatna'] },
    { key: 'max-podpis', pos: [sx(c, r.maxBell) - 0.2, sy(c, Math.min(c.dy[1], r.maxData)), 0.5], text: `największy: ${ms(r.maxData, 1)}`, anchor: 'right', tags: ['koniec'] },
    { key: 'p95-podpis', pos: [sx(e, r.p95) + 0.15, e.y0 + 0.45, 0.5], text: `${pName(LEVEL)} = ${ms(r.p95, 1)}`, anchor: 'left', style: 'value', tags: ['wynik'] },
  ];
  return {
    camera: V.cam,
    actors: [
      yAxis(c, 'dz-y', 'pomiar (ms)', msTicks(c.dy, 5)),
      xAxis(c, 'dz-x', 'kwantyl dzwonu (ms)', msTicks(c.dx, 5)),
      yAxis(e, 'ec-y', 'odsetek ≤ x', shareTicks()),
      xAxis(e, 'ec-x', 'czas klatki (ms)', msTicks(e.dx, 3)),
      { kind: 'blocks', id: 'build14', shape: 'box', items: [] },
      { kind: 'blocks', id: 'build15', shape: 'box', items: [] },
      { kind: 'blocks', id: 'qq', shape: 'sphere', items: dots },
      { kind: 'lines', id: 'schodki', series: [gridStairLine(e, r.sorted, 'schodki-gen', 'blue', ['gen'])] },
      {
        kind: 'lines',
        id: 'miary',
        series: [{ ...diagonal({ ...c, dy: [c.dy[0], BELL_DX[1]] }) }, hLine(e, 'poziom', LEVEL, r.p95, 'ink', ['poziom']), vLine(e, 'spadek', r.p95, LEVEL, 'ink', ['wynik'])],
      },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: `Z lewej: kropka = pomiar; w poziomie miejsce, w którym stałby w dzwonie o tej samej średniej i odchyleniu, w pionie jego czas. Z prawej: schodki tych samych pomiarów i odczyt ${pName(LEVEL)}.`,
  };
}

// ───────────────────────────── obraz dowolnego stanu ─────────────────────────────

const TITLE_STAIRS = `Czas klatki w Arenie: ${b14} i ${b15}, po ${pomiarowGen(N)}`;

function viewRaw(s: State): SceneSpec {
  const base = { means: false, budget: null, level: false, answer: false, title: TITLE_STAIRS };
  switch (s.phase) {
    case 'pytanie':
    case 'buildy':
      return stairsScene({ ...base, p14: ALL(0), p15: ALL(0), means: true, caption: 'Klocek = jeden pomiar, ustawiony nad swoją wartością na osi. Równe pomiary stoją jeden na drugim. Trójkąty: średnie obu buildów.' });
    case 'schodki':
      return stairsScene({ ...base, p14: ALL(1), p15: ALL(0), budget: BUDGET, caption: `Każdy klocek ${g14} podniósł linię o jeden stopień. Przerywana pionowa linia: budżet ${bud(BUDGET)}.` });
    case 'odwrotnie':
      return stairsScene({ ...base, p14: ALL(1), p15: ALL(0), level: true, caption: `Od wysokości ${fmtFixed(LEVEL, 2)} poziomo do pierwszego stopnia, który ją sięga, i w dół na oś.` });
    case 'dwa':
      return stairsScene({ ...base, p14: ALL(1), p15: ALL(1), budget: s.budget, caption: `Dwa schodki na jednym wykresie: ${b14} niebieski, ${b15} pomarańczowy. Suwak przesuwa próg budżetu.` });
    case 'qq':
      return qqScene();
    case 'dzwon':
      return bellScene(s);
    case 'odpowiedz':
      return stairsScene({ ...base, p14: ALL(1), p15: ALL(1), budget: BUDGET, answer: true, caption: `Poziom ${fmtFixed(LEVEL, 2)} i spadki na oś: ${pName(LEVEL)} obu buildów. Pionowa linia z podpisem: budżet ${bud(BUDGET)}.` });
  }
}

const view = cachedView((s: State, _env: Env) => viewRaw(s));

/** Klatka wspinaczki: klocki jednego buildu wchodzą po kolei, linia rośnie stopień po stopniu. */
function climbFrame(prev: State, next: State, t: number, env: Env, which: '14' | '15'): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const span = 0.18;
  const prog = Array.from({ length: N }, (_, k) => phaseOf(t, (k / N) * (1 - span), (k / N) * (1 - span) + span));
  const after = view(next, env);
  const sc = stairsScene({
    p14: which === '14' ? prog : ALL(1),
    p15: which === '15' ? prog : ALL(0),
    means: false,
    budget: next.phase === 'dwa' ? next.budget : BUDGET,
    level: false,
    answer: false,
    title: TITLE_STAIRS,
    caption: after.caption ?? '',
  });
  return crossfade(view(prev, env), sc, phaseOf(t, 0, 0.15));
}

/** Klatka kroku 5: pary klocków lecą ze schodków do punktów wykresu QQ. */
function qqFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const a = view(prev, env);
  const b = view(next, env);
  const strip = (sp: SceneSpec, ids: string[]): SceneSpec => ({ ...sp, actors: sp.actors.map((x) => (ids.includes(x.id) && x.kind === 'blocks' ? { ...x, items: [] } : x)) });
  const base = crossfade(strip(a, ['build14', 'build15']), strip(b, ['qq']), phaseOf(t, 0, 0.35));
  const fly = (k: number): number => phaseOf(t, 0.15 + (0.6 * k) / N, 0.15 + (0.6 * k) / N + 0.25);
  const target = (k: number) => at(QQ, PAIRS[k][0], PAIRS[k][1], 0.3);
  const move = (sorted: Float64Array, st: BlockStyle, k: number): BlockItem => {
    const p = fly(k);
    const item = blockItem(STAIRS, sorted, k, st, lerp3(stairPos(STAIRS, sorted, k), target(k), ease(p)), 1 - phaseOf(p, 0.75, 1));
    return { ...item, size: [0.24 + (0.27 - 0.24) * (1 - p), 0.24 + (0.39 - 0.24) * (1 - p), 0.2] };
  };
  const points = qqPoints((i) => phaseOf(fly(i), 0.75, 1));
  const actors: ActorSpec[] = base.actors.map((x) => {
    if (x.id === 'build14' && x.kind === 'blocks') return { ...x, items: Array.from({ length: N }, (_, k) => move(S14, STYLE_14, k)) };
    if (x.id === 'build15' && x.kind === 'blocks') return { ...x, items: Array.from({ length: N }, (_, k) => move(S15, STYLE_15, k)) };
    if (x.id === 'qq' && x.kind === 'blocks') return { ...x, items: points };
    return x;
  });
  return { ...base, actors };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const intTerm = (label: string, value: number, tag?: string): FormulaTerm => term(label, value, fmtInt(value), tag);
const countTerm = (n: number, tag?: string): FormulaTerm => intTerm('liczba pomiarów', n, tag);

function meanFormula(name: string, total: number, m: number, tag: string): LiveFormula {
  return { result: term(`średnia, ${buildName(name)}`, m, fmtNum(m, 2), 'srednia'), expr: [intTerm('suma pomiarów', total, tag), '/', countTerm(N, tag)] };
}

/** odsetek ≤ x = pomiary ≤ x / wszystkie pomiary */
function shareFormula(sorted: Float64Array, x: number, tag: string, name = ''): LiveFormula {
  const k = countAtMost(sorted, x);
  return {
    result: term(`odsetek ≤ ${fmtNum(x, 1)}${name}`, k / sorted.length, frac2(k / sorted.length), tag),
    expr: [intTerm(`pomiary ≤ ${ms(x, 1)}`, k, tag), '/', intTerm('wszystkie pomiary', sorted.length)],
  };
}

/** ponad budżetem = pomiary > próg / wszystkie pomiary (w procentach) */
function aboveFormula(sorted: Float64Array, x: number, name: string, tag: string): LiveFormula {
  const k = countAbove(sorted, x);
  return {
    result: term(`ponad budżetem, ${name}`, k / sorted.length, pct(k / sorted.length), tag),
    expr: [intTerm(`pomiary > ${ms(x, 1)}`, k, tag), '/', intTerm('wszystkie pomiary', sorted.length)],
  };
}

function medianFormula(sorted: Float64Array, name: string, tag: string): LiveFormula {
  const lo = sorted[N / 2 - 1];
  const hi = sorted[N / 2];
  return {
    result: term(`mediana, ${buildName(name)}`, (lo + hi) / 2, fmtNum((lo + hi) / 2, 2), tag),
    expr: ['(', intTerm(`${ord(N / 2)} pomiar`, lo, tag), '+', intTerm(`${ord(N / 2 + 1)} pomiar`, hi, tag), ')', '/', '2'],
  };
}

function pairFormula(k: number): LiveFormula {
  const [x, y] = PAIRS[k - 1];
  return {
    result: term(`różnica ${ord(k)} pary`, y - x, fmtInt(y - x), `para-${k}`),
    expr: [intTerm(`pomiar, ${b15}`, y, 'b15'), '−', intTerm(`pomiar, ${b14}`, x, 'b14')],
  };
}

// ───────────────────────────── predykcja ─────────────────────────────

const near = (a: number, b: number, tol = 0.05): boolean => Math.abs(a - b) <= tol;

const predictP95: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_P95,
  title: `Gdzie schodki sięgają ${fmtFixed(LEVEL, 2)}`,
  prompt: `Na scenie stoją schodki ${g14}. Idziemy w drugą stronę: od wysokości do czasu.\n\n**Przy jakim czasie klatki schodki ${g14} pierwszy raz sięgają wysokości ${fmtFixed(LEVEL, 2)}?** Wpisz liczbę milisekund.`,
  input: { type: 'number', min: 10, max: 45, step: 0.05, unit: 'ms', format: (v) => ms(v) },
  hints: [
    `Zacznij na osi pionowej przy ${fmtFixed(LEVEL, 2)} i idź poziomo w prawo, aż trafisz na stopień.`,
    `Każdy klocek to 1 / ${fmtInt(N)} = ${fmtFixed(1 / N, 2)} wysokości. Wysokość ${fmtFixed(LEVEL, 2)} to tyle klocków, ile mieści się w ${fmtFixed(LEVEL, 2)} × ${fmtInt(N)}.`,
    `${fmtInt(N)} × ${fmtFixed(LEVEL, 2)} = ${fmtInt(N * LEVEL)}, więc szukamy ${ord(RANK)} pomiaru w szeregu: ${Array.from(S14, (v) => fmtInt(v)).join(', ')}. ${ord(RANK)} to ${ms(P95_14)}; ${fmtInt(RANK)} / ${fmtInt(N)} = ${fmtFixed(RANK / N, 2)}.`,
  ],
  explanation: `Schodki sięgają ${fmtFixed(LEVEL, 2)} przy ${ord(RANK)} pomiarze, ${ms(P95_14)}: ${fmtInt(RANK)} / ${fmtInt(N)} = ${fmtFixed(RANK / N, 2)}. To ${pName(LEVEL)} odczytany ze schodków — zawsze jeden z pomiarów, bez interpolacji.`,
  reveal(answer) {
    const a = Number(answer);
    const truthText = ms(P95_14);
    if (near(a, P95_14)) return { truthText, verdict: 'trafione', comment: `Tak. ${ord(RANK)} klocek w szeregu podnosi schodki do ${fmtInt(RANK)} / ${fmtInt(N)} = ${fmtFixed(RANK / N, 2)}. Wcześniej, przy ${ms(S14[RANK - 2])}, stały na ${fmtFixed((RANK - 1) / N, 2)}.` };
    if (near(a, P95_14_INTERP))
      return {
        truthText,
        verdict: 'blisko',
        comment: `To ${pName(LEVEL)} z interpolacją z lekcji 1.2: dokłada część odstępu między ${ord(RANK)} a ${ord(RANK + 1)} pomiarem. Schodki nie interpolują — skaczą przy pomiarze i od ${ms(P95_14)} stoją już na ${fmtFixed(RANK / N, 2)}.`,
      };
    if (near(a, MAX14)) return { truthText, verdict: 'daleko', comment: `To największy pomiar: przy nim schodki sięgają ${fmtFixed(1, 2)}, a ${fmtFixed(LEVEL, 2)} osiągnęły o jeden stopień wcześniej, przy ${ms(P95_14)}.` };
    if (near(a, S14[RANK - 2])) return { truthText, verdict: 'blisko', comment: `To ${ord(RANK - 1)} pomiar: schodki stoją przy nim na ${fmtInt(RANK - 1)} / ${fmtInt(N)} = ${fmtFixed((RANK - 1) / N, 2)}, jeszcze poniżej ${fmtFixed(LEVEL, 2)}. Następny stopień, ${ms(P95_14)}, już sięga.` };
    return {
      truthText,
      verdict: Math.abs(a - P95_14) <= 2 ? 'blisko' : 'daleko',
      comment: `Schodki stoją na tej samej wysokości aż do następnego pomiaru, więc odpowiedzią jest zawsze jeden z pomiarów. ${fmtInt(N)} × ${fmtFixed(LEVEL, 2)} = ${fmtInt(N * LEVEL)}: ${ord(RANK)} pomiar w szeregu to ${ms(P95_14)}.`,
    };
  },
  samples: { correct: P95_14, wrong: P95_14_INTERP },
};

// ───────────────────────────── kroki ─────────────────────────────

const at60 = { a: countAbove(S14, BUDGET_HIGH) / N, b: countAbove(S15, BUDGET_HIGH) / N };
const at30 = { a: countAbove(S14, BUDGET) / N, b: countAbove(S15, BUDGET) / N };

const steps: Array<Step<State>> = [
  {
    id: 'buildy',
    title: 'Dwa buildy, jedna średnia',
    what: `Na scenie dwa rzędy klocków. Klocek to jeden pomiar czasu klatki w Arenie, ustawiony nad swoją wartością na osi; równe pomiary stoją jeden na drugim. Wyżej ${b14} (niebieski), niżej ${b15} (pomarańczowy), po ${pomiarow(N)}. Trójkąty pod rzędami to [[średnia|średnie]]: oba stoją w tym samym miejscu, ${ms(MEAN14)}.`,
    why: `Średnia jest ta sama, a rzędy wyglądają inaczej. ${B14} ma klocki zbite od ${ms(S14[0])} do ${ms(S14[N - 3])} i dwa daleko w prawo: ${ms(S14[N - 2])} i ${ms(MAX14)}. ${B15} mieści się cały między ${ms(S15[0])} a ${ms(S15[N - 1])}. Raport „bez zmian” patrzy tylko na trójkąty. Żeby porównać całe rzędy, zamienimy każdy na jedną linię.`,
    formulas: () => [meanFormula(NAME_14, SUM14, MEAN14, 'b14'), meanFormula(NAME_15, SUM15, MEAN15, 'b15')],
    apply: (s) => ({ ...s, phase: 'buildy' }),
  },
  {
    id: 'schodki',
    title: 'Schodki',
    what: `Klocki ${g14} wspięły się po kolei, od najmniejszego. Każdy podniósł linię o 1 / ${fmtInt(N)} = ${fmtFixed(1 / N, 2)}. Wysokość linii nad danym czasem x mówi, jaki odsetek pomiarów jest nie większy niż x. To [[dystrybuanta empiryczna]] (empirical cumulative distribution function, ECDF); dalej mówimy krótko: schodki. Przerywana pionowa linia to budżet ${bud(BUDGET)} (${fmtInt(FPS_LOW)} kl./s): schodki stoją przy niej na ${frac2(1 - at30.a)}, więc ponad budżetem jest ${pct(at30.a)} klatek.`,
    why: `Jedna linia odpowiada na pytanie „jaki odsetek klatek mieści się w budżecie” dla każdego budżetu naraz: wystarczy przesunąć pionową linię i odczytać wysokość schodków. Ten sam wykres da się czytać w drugą stronę, od wysokości do czasu — to zrobimy w następnym kroku.`,
    formulas: () => [shareFormula(S14, BUDGET, 'b14'), aboveFormula(S14, BUDGET, b14, 'b14')],
    apply: (s) => ({ ...s, phase: 'schodki' }),
    animate: {
      duration: 6,
      lead: `Klocki ${g14} wspinają się po kolei, od najmniejszego.`,
      frame: (prev, next, t, env) => climbFrame(prev, next, t, env, '14'),
    },
  },
  {
    id: 'odwrotnie',
    title: 'Odczyt w drugą stronę',
    predict: predictP95,
    what: `Od wysokości ${fmtFixed(LEVEL, 2)} idziemy poziomo w prawo do pierwszego stopnia, który ją sięga, i spadamy na oś: ${ms(P95_14)}. To ${ord(RANK)} pomiar w szeregu, bo ${fmtInt(RANK)} / ${fmtInt(N)} = ${fmtFixed(RANK / N, 2)}. Tak odczytany [[percentyl]] to ${pName(LEVEL)} ze schodków: najmniejszy pomiar, przy którym odsetek ≤ x wynosi co najmniej ${fmtFixed(LEVEL, 2)}.`,
    why: `Percentyl to ten sam wykres czytany od osi pionowej. Schodki dają metodę „najbliższe miejsce” z lekcji 1.2: wynik jest zawsze jednym z pomiarów. Interpolacja z lekcji 1.2 wygładza skok między ${ord(RANK)} a ${ord(RANK + 1)} klockiem i daje ${ms(P95_14_INTERP)}. Im więcej pomiarów, tym niższe stopnie i tym mniej te dwa przepisy się różnią. Teraz na ten sam wykres wejdzie drugi build.`,
    formulas: () => [
      { result: intTerm(`miejsce ${pName(LEVEL)} w szeregu`, RANK, 'wynik'), expr: [countTerm(N, 'b14'), '×', term('poziom', LEVEL, fmtFixed(LEVEL, 2), 'poziom')] },
      { result: intTerm(`${pName(LEVEL)} ze schodków (ms)`, P95_14, 'wynik'), expr: [intTerm(`${ord(RANK)} pomiar w szeregu`, P95_14, `b14-m${RANK}`)] },
      shareFormula(S14, P95_14, 'b14'),
    ],
    apply: (s) => ({ ...s, phase: 'odwrotnie' }),
  },
  {
    id: 'dwa',
    title: 'Drugi build na tym samym wykresie',
    controls: [PARAM_BUDGET],
    what: (s) =>
      `Wspięły się klocki ${g15} (pomarańczowe). Przy budżecie ${bud(BUDGET_HIGH)} (${fmtInt(FPS_HIGH)} kl./s) ponad budżetem jest ${pct(at60.a)} klatek ${g14} i ${pct(at60.b)} klatek ${g15}; przy ${bud(BUDGET)} — ${pct(at30.a)} i ${pct(at30.b)}. Schodki przecinają się między ${ms(CROSS_LO)} a ${ms(CROSS_HI)}: do ${ms(CROSS_LO)} wyżej stoi ${b14}, od ${ms(CROSS_HI)} — ${b15}. Suwak „próg budżetu” pod kartą przesuwa pionową linię; teraz przy ${bud(s.budget)} ponad budżetem jest ${pct(countAbove(S14, s.budget) / N)} i ${pct(countAbove(S15, s.budget) / N)}.`,
    why: `Wyżej stoją schodki tego buildu, w którym więcej klatek mieści się w budżecie. Przy ${bud(BUDGET_HIGH)} lepiej wypada ${b14}, przy ${bud(BUDGET)} — ${b15}. Pytanie „który build lepszy” nie ma jednej odpowiedzi: zależy od progu, a schodki pokazują wszystkie progi naraz. Teraz porównamy buildy inaczej: miejsce po miejscu w szeregu.`,
    formulas: (s) => [aboveFormula(S14, s.budget, b14, 'b14'), aboveFormula(S15, s.budget, b15, 'b15')],
    apply: (s, env) => ({ ...s, phase: 'dwa', budget: budgetOf(env) }),
    animate: {
      duration: 6,
      lead: `Teraz wspinają się klocki ${g15}.`,
      frame: (prev, next, t, env) => climbFrame(prev, next, t, env, '15'),
    },
  },
  {
    id: 'qq',
    title: 'Wykres kwantyl–kwantyl',
    what: `Klocki z tego samego miejsca w szeregu połączyły się w pary (${ord(1)} z ${ord(1)}, ${ord(2)} z ${ord(2)}, …, ${ord(N)} z ${ord(N)}). Każda para to punkt: w poziomie pomiar ${g14}, w pionie pomiar ${g15}. To [[wykres kwantyl–kwantyl]] (quantile–quantile plot, QQ plot). Szara przekątna to miejsca, gdzie leżałyby punkty, gdyby zbiory były takie same. Pierwsze ${fmtCount(ABOVE, 'punkt leży', 'punkty leżą', 'punktów leży')} nad nią: w tych miejscach szeregu ${b15} jest wolniejszy o ${fmtInt(Math.min(...POS_DIFFS))}–${ms(Math.max(...POS_DIFFS))}. Od ${ord(FIRST_NEG)} pary punkty leżą pod nią, ostatnie dwa daleko: ${fmtInt(PAIRS[N - 2][1])} − ${fmtInt(PAIRS[N - 2][0])} = ${fmtInt(DIFFS[N - 2])} i ${fmtInt(PAIRS[N - 1][1])} − ${fmtInt(PAIRS[N - 1][0])} = ${fmtInt(DIFFS[N - 1])} ms.`,
    why: `QQ porównuje zbiory miejsce po miejscu, a nie tylko środkiem. Kształt chmury punktów czytamy tak: równolegle do przekątnej, ale nad nią — przesunięcie (cały szereg wolniejszy); bardziej stromo niż przekątna — większy rozrzut w zbiorze na osi pionowej; zagięcie na końcu — ogon. Tu punkty idą łagodniej niż przekątna: ${b15} ma mniejszy rozrzut ([[odchylenie standardowe]] ${msF(SD15, 2)} zamiast ${msF(SD14, 2)}), a koniec nie podąża za dwoma najdłuższymi klatkami ${g14}: ${fmtInt(S14[N - 2])} i ${ms(MAX14)}. Następny krok zestawi w ten sam sposób zbiór pomiarów ze wzorcem — dzwonem.`,
    formulas: () => SHOWN_DIFFS.map(pairFormula),
    apply: (s) => ({ ...s, phase: 'qq' }),
    animate: {
      duration: 6,
      lead: 'Klocki z tego samego miejsca w szeregu łączą się w pary i lecą na nowy wykres.',
      frame: qqFrame,
    },
  },
  {
    id: 'dzwon',
    title: 'Ogon na QQ względem dzwonu',
    what: (s) => {
      const r = bellReadings(s);
      return `Bierzemy ${pomiarow(r.n)} z generatora czasu klatki (ten sam świat co w lekcji 1.2). Z lewej QQ: w poziomie miejsce, w którym stałby i-ty najmniejszy pomiar, gdyby pomiary układały się w dzwon (rozkład normalny — szczegóły w lekcji 3.9) o tej samej średniej (${ms(r.pairs.mean, 1)}) i odchyleniu (${ms(r.pairs.sd, 1)}); w pionie sam pomiar. Środek chmury leży przy przekątnej. Prawy koniec odbija w górę: największy pomiar to ${msF(r.maxData, 1)}, a dzwon przewiduje ${msF(r.maxBell, 1)}. Z prawej schodki tych pomiarów: ${pName(LEVEL)} ze schodków = ${msF(r.p95, 1)} (prawda generatora: ${msF(TRUTH_P95, 1)}).`;
    },
    why: (s) => {
      const r = bellReadings(s);
      return `Tak rozpoznaje się [[długi ogon]]: największe pomiary są dużo większe, niż przewiduje dzwon. Metoda, która zakłada dzwon, tu zaniży najgorsze klatki — dlatego QQ ogląda się, zanim się jej użyje. Lewy koniec leży nad przekątną z odwrotnego powodu: dzwon przewiduje najkrótszą klatkę ${msF(r.minBell, 1)}, a w danych żadna nie jest krótsza niż ${ms(FLOOR_MS)} (najkrótsza: ${msF(r.minData, 1)}). Najmniejsze wartości leżą bliżej środka niż w dzwonie: to [[krótki ogon]] (light tail).`;
    },
    formulas: (s) => {
      const r = bellReadings(s);
      return [
        { result: intTerm(`miejsce ${pName(LEVEL)} w szeregu`, r.rank, 'wynik'), expr: [countTerm(r.n, 'gen'), '×', term('poziom', LEVEL, fmtFixed(LEVEL, 2), 'poziom')] },
        (() => {
          const top = Math.round(r.maxData * 10) / 10;
          const bell = Math.round(r.maxBell * 10) / 10;
          const d = Math.round((top - bell) * 10) / 10;
          return {
            result: term('nadwyżka największego pomiaru (ms)', d, fmtFixed(d, 1), 'koniec'),
            expr: [term('największy pomiar', top, fmtFixed(top, 1), 'koniec'), '−', term('kwantyl dzwonu na tym miejscu', bell, fmtFixed(bell, 1), 'koniec')],
          };
        })(),
      ];
    },
    apply: (s) => ({ ...s, phase: 'dzwon' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: `${B15} nie jest „bez zmian”. Typowa klatka zwolniła: [[mediana]] wzrosła z ${ms(interpQuantile(S14, 0.5))} do ${ms(interpQuantile(S15, 0.5))}. Zniknął ogon: ${pName(LEVEL)} ze schodków spadł z ${ms(P95_14)} do ${ms(P95_15)}, a klatek ponad ${bud(BUDGET)} było ${pct(at30.a)}, jest ${pct(at30.b)}. Średnia nie drgnęła, bo jedno zrównoważyło drugie.`,
    why: `Jedna liczba ukryła dwie zmiany w przeciwne strony; schodki i QQ pokazują obie. Który build jest lepszy, zależy od budżetu: przy ${bud(BUDGET_HIGH)} ${b14}, przy ${bud(BUDGET)} ${b15}. Czy różnice są prawdziwe, czy przypadkowe przy ${pomiarowLoc(N)}, rozstrzygają testy z lekcji 5.23 i 7.1.`,
    formulas: () => [medianFormula(S14, NAME_14, 'b14'), medianFormula(S15, NAME_15, 'b15')],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

function pomiarowLoc(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'pomiarze' : 'pomiarach'}`;
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.8: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.8',
  title: 'Średnia ta sama — czy build naprawdę nic nie zmienił?',
  part: 1,
  level: 'pogłębienie',
  requires: ['1.2'],
  defaultSeed: DEFAULT_SEED_1_8,
  question: `${B14} i ${b15}: po ${pomiarow(N)} czasu klatki w Arenie z każdego. Średnia w obu wynosi dokładnie ${ms(MEAN14)}, więc raport mówi „bez zmian”. Jaki odsetek klatek przekracza budżet ${bud(BUDGET)} (${fmtInt(FPS_LOW)} kl./s) w każdym buildzie? I czy rozkłady naprawdę są takie same?`,
  params: [
    {
      id: PARAM_BUDGET,
      label: 'Próg budżetu',
      help: 'Czas klatki, którego nie powinna przekroczyć klatka (pionowa przerywana linia).',
      kind: 'slider',
      default: BUDGET,
      min: BUDGET_MIN,
      max: BUDGET_MAX,
      step: 0.1,
      format: (v) => bud(v),
    },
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

/** Do testów: liczby kroków ze stałych zestawów. */
export const STEP_VALUES = { MEAN14, MEAN15, SD14, SD15, P95_14, P95_15, P95_14_INTERP, RANK };
