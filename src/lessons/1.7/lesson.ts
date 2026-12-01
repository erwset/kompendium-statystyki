/**
 * LEKCJA 1.7 „Kształt rozkładu” — co ukrywa jedna średnia czasu klatki.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe, losowanie trzech zbiorów ze świata, opis kształtu, prawda bez losowania,
 *   scene.ts   — panel histogramu (warstwy według sprzętu, linie miar, pas, klamra) i mieszanie obrazów,
 *   lesson.ts  — stan, sześć kroków, obraz i animacja kroku 5 (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + trzy zbiory po 1000 sesji z generatora świata. Rachunki skośności na małych zestawach
 * (10 czasów ładowania z lekcji 1.3, Hol z lekcji 1.4) są stałe.
 */
import { phase as phaseOf, mixBlocks } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BELL_TAIL,
  BW_MS,
  BW_S,
  DEFAULT_SEED_1_7,
  HOL5,
  LOAD_TRUTH,
  MIX,
  N,
  NEAR_MS,
  NEAR_TRUTH,
  SMALL,
  SMALL_HOL,
  SMALL_MAX_INDEX,
  STEP_ORDER,
  STREAM_DATA,
  stepNo,
  STRONG_MS,
  WEAK_MS,
  WEAK_SHARE,
  countIn,
  drawSets,
  meanShown,
  nearMean,
  roundTo,
  shapeOf,
  tailShown,
  type Sets,
  type Shape,
  type StepId,
} from './model';
import { STEPS_VIEW, f1, f2, mixScenes, niceMax, layerCounts, panelActors, panelBars, pct1, sesji, type Marker, type Panel } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  sets: Sets;
}

export const PREDICT_TAIL = '1.7-p-ogon';

function setup(env: Env): State {
  return { phase: 'pytanie', sets: drawSets(env.rng(STREAM_DATA)) };
}

const ms = (x: number): string => `${f2(x)} ms`;
const sec = (x: number): string => `${f2(x)} s`;

// ───────────────────────────── fakty o zbiorach (liczone raz) ─────────────────────────────

export interface Facts {
  hol: Shape;
  load: Shape;
  arena: Shape;
  /** Średnie pokazywane na ekranie: suma do 0,1 / liczba. */
  mHol: number;
  mLoad: number;
  mArena: number;
  strongVals: number[];
  weakVals: number[];
  sStrong: Shape;
  sWeak: Shape;
  mStrong: number;
  mWeak: number;
  near: { center: number; count: number; share: number };
  nearPeak: number;
  /** Wspólna skala słupków (c) w krokach 4–6. */
  yMaxArena: number;
}

const factsMemo = new WeakMap<Sets, Facts>();
export function factsOf(sets: Sets): Facts {
  const hit = factsMemo.get(sets);
  if (hit) return hit;
  const strongVals = sets.arena.filter((_, i) => !sets.weak[i]);
  const weakVals = sets.arena.filter((_, i) => sets.weak[i]);
  const lc = layerCounts({ d0: ARENA_D[0], d1: ARENA_D[1], bw: BW_MS, values: sets.arena, weak: sets.weak });
  const f: Facts = {
    hol: shapeOf(sets.hol),
    load: shapeOf(sets.load),
    arena: shapeOf(sets.arena),
    mHol: meanShown(sets.hol),
    mLoad: meanShown(sets.load),
    mArena: meanShown(sets.arena),
    strongVals,
    weakVals,
    sStrong: shapeOf(strongVals),
    sWeak: shapeOf(weakVals),
    mStrong: meanShown(strongVals),
    mWeak: meanShown(weakVals),
    near: nearMean(sets.arena),
    nearPeak: countIn(sets.arena, STRONG_MS - NEAR_MS, STRONG_MS + NEAR_MS),
    yMaxArena: niceMax(Math.max(...lc.bottom.map((b, k) => b + lc.top[k]))),
  };
  factsMemo.set(sets, f);
  return f;
}

// ───────────────────────────── panele ─────────────────────────────

const X0 = -9.8;
const X1 = 10.8;
export const HOL_D: [number, number] = [5, 20];
export const LOAD_D: [number, number] = [0, 30];
export const ARENA_D: [number, number] = [8, 33];
const LOAD_SMALL_D: [number, number] = [0, 20];
const V = STEPS_VIEW;

const median = (key: string, value: number, unit: string): Marker => ({ key, value, label: `mediana ${f2(value)} ${unit}`, tag: 'mediana' });
const quarts = (s: Shape, unit: string): Marker[] => [
  { key: 'p25', value: s.p25, label: `p25 ${f2(s.p25)} ${unit}`, tag: 'iqr' },
  median('mediana', s.median, unit),
  { key: 'p75', value: s.p75, label: `p75 ${f2(s.p75)} ${unit}`, tag: 'iqr' },
  { key: 'p99', value: s.p99, label: `p99 ${f2(s.p99)} ${unit}`, tag: 'p99' },
];

/** Krok 1: trzy małe histogramy obok siebie. */
function smallPanels(s: State, f: Facts): Panel[] {
  const base = { view: V, y0: -4.4, y1: 4.4, titleY: 5.81 };
  const q = (text: string, x: number): LabelItem => ({ key: 'pytanie', pos: [x, 6.55, 0], text, style: 'normal', color: 'accent', anchor: 'left', keepLit: true });
  return [
    { ...base, id: 'a', x0: -9.6, x1: -4.0, d0: HOL_D[0], d1: HOL_D[1], bw: BW_MS, values: s.sets.hol, mean: { value: f.mHol, label: `średnia ${f2(f.mHol)}` }, markers: [median('mediana', f.hol.median, '')].map((m) => ({ ...m, label: `mediana ${f2(m.value)}` })), title: '(a) Hol: czas klatki', axisTitle: 'ms', extra: [q('symetryczny?', -9.8)] },
    { ...base, id: 'b', x0: -2.0, x1: 3.6, d0: LOAD_SMALL_D[0], d1: LOAD_SMALL_D[1], bw: BW_S, values: s.sets.load, mean: { value: f.mLoad, label: `średnia ${f2(f.mLoad)}` }, markers: [{ ...median('mediana', f.load.median, ''), label: `mediana ${f2(f.load.median)}` }], title: '(b) Arena: ładowanie', axisTitle: 's', showOutside: true, extra: [q('gdzie ogon?', -2.2)] },
    { ...base, id: 'c', x0: 5.4, x1: 11.0, d0: ARENA_D[0], d1: ARENA_D[1], bw: BW_MS, values: s.sets.arena, weak: s.sets.weak, mean: { value: f.mArena, label: `średnia ${f2(f.mArena)}` }, markers: [{ ...median('mediana', f.arena.median, ''), label: `mediana ${f2(f.arena.median)}` }], title: '(c) Arena: czas klatki', axisTitle: 'ms', extra: [q('ile garbów?', 5.2)] },
  ];
}

const loadBig = (s: State, f: Facts, markers: Marker[]): Panel => ({
  id: 'b',
  view: V,
  x0: X0,
  x1: X1,
  y0: 2.6,
  y1: 7.4,
  d0: LOAD_D[0],
  d1: LOAD_D[1],
  bw: BW_S,
  values: s.sets.load,
  mean: { value: f.mLoad, label: `średnia ${sec(f.mLoad)}` },
  markers,
  title: `(b) czasy ładowania Areny: ${sesji(N)}`,
  axisTitle: 'czas ładowania (s)',
  showOutside: true,
});

const smallSet = (): Panel => ({
  id: 'zestaw',
  view: V,
  x0: X0,
  x1: X1,
  y0: -6.6,
  y1: -4.4,
  d0: LOAD_D[0],
  d1: LOAD_D[1],
  bw: 1,
  yMax: 3,
  values: SMALL.values,
  mean: { value: SMALL.mean, label: `średnia ${fmtNum(SMALL.mean)} s` },
  markers: [{ key: 'mediana', value: medianOf(SMALL.values), label: `mediana ${fmtNum(medianOf(SMALL.values))} s`, tag: 'mediana' }],
  title: `${fmtInt(SMALL.n)} czasów ładowania z lekcji 1.3`,
  axisTitle: 'czas ładowania (s)',
  extra: [{ key: 'z28', pos: [X1, -6.6 + 1.15, 0.3], text: `${fmtNum(SMALL.values[SMALL_MAX_INDEX])} s: wynik z ${f2(zMax())}`, anchor: 'right', color: 'orange', tags: ['z28'] }],
});

function medianOf(xs: readonly number[]): number {
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

const holBottom = (s: State, f: Facts): Panel => ({
  id: 'a',
  view: V,
  x0: X0,
  x1: X1,
  y0: -7.2,
  y1: -3.4,
  d0: HOL_D[0],
  d1: HOL_D[1],
  bw: BW_MS,
  values: s.sets.hol,
  mean: { value: f.mHol, label: `średnia ${ms(f.mHol)}` },
  markers: quarts(f.hol, 'ms'),
  title: `(a) Hol, jeden sprzęt: ${sesji(N)}`,
  axisTitle: 'czas klatki (ms)',
});

function arenaMain(s: State, f: Facts, phase: Phase): Panel {
  const colored = phase === 'mieszanka' || phase === 'odpowiedz';
  const big = phase === 'garby';
  const markers: Marker[] = [median('mediana', f.arena.median, 'ms')];
  if (big) markers.push({ key: 'pas', value: f.near.center, label: `średnia ± ${fmtInt(NEAR_MS)} ms: ${pct1(f.near.count, N)} sesji`, tag: 'pas', line: false });
  return {
    id: 'c',
    view: V,
    x0: X0,
    x1: X1,
    y0: big ? -2.5 : 2.6,
    y1: big ? 6.2 : 7.4,
    d0: ARENA_D[0],
    d1: ARENA_D[1],
    bw: BW_MS,
    yMax: f.yMaxArena,
    values: s.sets.arena,
    weak: s.sets.weak,
    mode: colored ? 'hw' : 'plain',
    mean: { value: f.mArena, label: `średnia ${ms(f.mArena)}` },
    markers,
    ...(big ? { band: { lo: f.near.center - NEAR_MS, hi: f.near.center + NEAR_MS } } : {}),
    title: phase === 'odpowiedz' ? `(c) Arena: ${sesji(N)}, ${f2(f.mArena)} ± ${ms(f.arena.sd)}` : `(c) Arena, czas klatki: ${sesji(N)}`,
    axisTitle: 'czas klatki (ms)',
  };
}

/** Dwa osobne histogramy grup pod głównym (kroki 5–6). Ta sama skala słupków co w głównym. */
export const GROUP_D: { strong: [number, number]; weak: [number, number] } = { strong: [8, 24], weak: [17, 33] };
function groupPanels(f: Facts, phase: Phase): Panel[] {
  const answer = phase === 'odpowiedz';
  const base = { view: V, y0: -7.2, y1: -3.6, bw: BW_MS, yMax: f.yMaxArena, axisTitle: 'ms' };
  return [
    {
      ...base,
      id: 'mocny',
      x0: -9.6,
      x1: -0.8,
      d0: GROUP_D.strong[0],
      d1: GROUP_D.strong[1],
      values: f.strongVals,
      mode: 'hw',
      mean: { value: f.mStrong, label: `średnia ${ms(f.mStrong)}` },
      title: answer ? `mocny: ${f2(f.mStrong)} ± ${ms(f.sStrong.sd)}` : `mocny sprzęt: ${sesji(f.strongVals.length)}`,
    },
    {
      ...base,
      id: 'slaby',
      x0: 1.6,
      x1: 10.8,
      d0: GROUP_D.weak[0],
      d1: GROUP_D.weak[1],
      values: f.weakVals,
      weak: f.weakVals.map(() => true),
      mode: 'hw',
      mean: { value: f.mWeak, label: `średnia ${ms(f.mWeak)}` },
      title: answer ? `słaby: ${f2(f.mWeak)} ± ${ms(f.sWeak.sd)}` : `słaby sprzęt: ${sesji(f.weakVals.length)}`,
    },
  ];
}

const CAPTIONS: Record<Phase, string> = {
  pytanie: `Trzy zbiory po ${sesji(N)}. Słupki: liczba sesji w koszyku. Trójkąt pod osią: średnia; przerywana linia: mediana.`,
  ksztalty: 'Trzy kształty. Trójkąt pod osią: średnia; przerywana linia: mediana.',
  skosnosc: `U góry czasy ładowania z długim ogonem w prawo. Na dole ${fmtInt(SMALL.n)} czasów z lekcji 1.3; pomarańczowy podpis przy najdłuższym.`,
  ogon: 'Przerywane linie: p25, mediana, p75 i p99. U góry czasy ładowania, na dole dzwon z Holu.',
  garby: `Dwa garby; trójkąt średniej stoi w dolinie. Zaznaczony pas: średnia ± ${fmtInt(NEAR_MS)} ms.`,
  mieszanka: 'Niebieska warstwa: mocny sprzęt, pomarańczowa: słaby. Na dole każda grupa osobno.',
  odpowiedz: 'Dwie grupy, każda w kształcie dzwonu. W tytułach: średnia ± odchylenie grupy.',
};

function panelsFor(s: State, p: Phase): Panel[] {
  const f = factsOf(s.sets);
  switch (p) {
    case 'pytanie':
    case 'ksztalty':
      return smallPanels(s, f);
    case 'skosnosc':
      return [loadBig(s, f, [median('mediana', f.load.median, 's')]), smallSet()];
    case 'ogon':
      return [loadBig(s, f, quarts(f.load, 's')), holBottom(s, f)];
    case 'garby':
      return [arenaMain(s, f, p)];
    case 'mieszanka':
    case 'odpowiedz':
      return [arenaMain(s, f, p), ...groupPanels(f, p)];
  }
}

const viewMemo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  const hit = viewMemo.get(s);
  if (hit) return hit;
  const spec: SceneSpec = { camera: V.cam, actors: panelsFor(s, s.phase).flatMap(panelActors), caption: CAPTIONS[s.phase] };
  viewMemo.set(s, spec);
  return spec;
}

// ───────────────────────────── animacja kroku 5 ─────────────────────────────

/** Słupki grup na starcie animacji: w miejscu swojej warstwy w głównym histogramie, przezroczyste. */
const flyMemo = new WeakMap<State, Map<string, BlockItem[]>>();
function flyFrom(next: State): Map<string, BlockItem[]> {
  const hit = flyMemo.get(next);
  if (hit) return hit;
  const f = factsOf(next.sets);
  const main = new Map(panelBars(arenaMain(next, f, 'mieszanka')).map((b) => [b.key, b]));
  const out = new Map<string, BlockItem[]>();
  for (const g of groupPanels(f, 'mieszanka')) {
    const offset = Math.round((g.d0 - ARENA_D[0]) / BW_MS);
    const layer = g.id === 'mocny' ? 'a' : 'b';
    const items = panelBars(g).map((b) => {
      const key = String(b.key);
      const k = Number(key.slice(key.lastIndexOf(layer) + 1)) + offset;
      const src = main.get(`c-${layer}${k}`) ?? b;
      return { ...b, pos: src.pos, size: src.size, opacity: 0 };
    });
    out.set(`${g.id}-slupki`, items);
  }
  flyMemo.set(next, out);
  return out;
}

function mixtureFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const a = view(prev);
  const b = view(next);
  const base = mixScenes(a, b, phaseOf(t, 0, 0.3));
  const from = flyFrom(next);
  const pFly = phaseOf(t, 0.3, 0.85);
  const pShow = phaseOf(t, 0.7, 1);
  const target = new Map(b.actors.map((x) => [x.id, x]));
  const actors: ActorSpec[] = base.actors.map((x) => {
    const start = from.get(x.id);
    if (start && x.kind === 'blocks') {
      const to = target.get(x.id);
      return { ...x, items: mixBlocks(start, to && to.kind === 'blocks' ? to.items : x.items, pFly) };
    }
    if (x.id.startsWith('mocny-') || x.id.startsWith('slaby-')) {
      const to = target.get(x.id)!;
      return fadeTo(to, pShow);
    }
    return x;
  });
  return { ...b, actors };
}

function fadeTo(a: ActorSpec, k: number): ActorSpec {
  switch (a.kind) {
    case 'labels':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'lines':
      return { ...a, series: a.series.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * k })) };
    case 'axis':
      return { ...a, opacity: (a.opacity ?? 1) * k };
    default:
      return a;
  }
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, d = 2, tag?: string): FormulaTerm => ({ label, value: roundTo(value, d), text: fmtFixed(value, d), ...(tag ? { tag } : {}) });
const intTerm = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: fmtInt(value), ...(tag ? { tag } : {}) });

/** Średnia − mediana z liczb pokazanych do 0,01. */
function gapFormula(name: string, m: number, med: number): LiveFormula {
  return { result: term(`odstęp średniej od mediany (${name})`, roundTo(m, 2) - roundTo(med, 2)), expr: [term('średnia', m, 2, 'srednia'), '−', term('mediana', med, 2, 'mediana')] };
}

/** Ciężkość ogona z liczb pokazanych do 0,01, wynik do 0,1. */
function tailFormula(name: string, s: Shape): LiveFormula {
  return {
    result: term(`ciężkość ogona (${name})`, tailShown(s), 1, 'p99'),
    expr: ['(', term('p99', s.p99, 2, 'p99'), '−', term('mediana', s.median, 2, 'mediana'), ')', '/', '(', term('p75', s.p75, 2, 'iqr'), '−', term('p25', s.p25, 2, 'iqr'), ')'],
  };
}

const zMax = (): number => SMALL.z[SMALL_MAX_INDEX];
const restCubes = (): number => SMALL.sumCubes - SMALL.cubes[SMALL_MAX_INDEX];
const cubesShown = (): number => roundTo(SMALL.cubes[SMALL_MAX_INDEX], 2) + roundTo(restCubes(), 2);

/** Średnia mieszanki z danych: udziały z liczby sesji, średnie grup do 0,01. */
export function mixDataFormula(f: Facts): LiveFormula {
  const w = f.weakVals.length / N;
  const value = roundTo(w * roundTo(f.mWeak, 2) + (1 - w) * roundTo(f.mStrong, 2), 2);
  return {
    result: { label: 'średnia całości z danych (ms)', value, text: f2(value), tag: 'srednia' },
    expr: [term('udział słabego', w, 1, 'slaby'), '×', term('średnia słabego', f.mWeak, 2, 'slaby'), '+', term('udział mocnego', 1 - w, 1, 'mocny'), '×', term('średnia mocnego', f.mStrong, 2, 'mocny')],
  };
}

export const mixTruthFormula = (w = WEAK_SHARE): LiveFormula => ({
  result: { label: 'średnia całości (ms)', value: roundTo(w * WEAK_MS + (1 - w) * STRONG_MS, 2), text: fmtNum(w * WEAK_MS + (1 - w) * STRONG_MS, 2), tag: 'srednia' },
  expr: [
    { label: 'udział słabego', value: w, text: fmtNum(w, 2), tag: 'slaby' },
    '×',
    { label: 'średnia słabego', value: WEAK_MS, text: fmtNum(WEAK_MS, 2), tag: 'slaby' },
    '+',
    { label: 'udział mocnego', value: roundTo(1 - w, 2), text: fmtNum(1 - w, 2), tag: 'mocny' },
    '×',
    { label: 'średnia mocnego', value: STRONG_MS, text: fmtNum(STRONG_MS, 2), tag: 'mocny' },
  ],
});

// ───────────────────────────── predykcja ─────────────────────────────

const TAIL_HIT = 0.75;
const TAIL_NEAR = 1.5;
const LT = LOAD_TRUTH;
const truthTailShown = tailShown(LT);

const predictTail: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TAIL,
  title: 'ciężkość ogona czasów ładowania',
  prompt: `W dzwonie p99 leży ${f1(BELL_TAIL)} szerokości pudełka (IQR, odległość p25–p75) nad medianą.\n\n**Ile szerokości pudełka dzieli p99 od mediany w czasach ładowania (b)?**`,
  input: { type: 'slider', min: 0, max: 10, step: 0.5, format: (v) => `${fmtNum(v, 1)} × IQR` },
  hints: [
    `Przypomnij sobie histogram czasów ładowania z kroku ${fmtInt(stepNo('skosnosc'))}: gdzie leży środek, a jak daleko w prawo sięga ogon?`,
    `W świecie generatora mediana ładowania to ${fmtNum(LT.median)} s, pudełko ma ${f2(roundTo(LT.p75, 2) - roundTo(LT.p25, 2))} s szerokości, a co setne ładowanie trwa dłużej niż ${f2(LT.p99)} s.`,
    `(${f2(LT.p99)} − ${f2(LT.median)}) / (${f2(LT.p75)} − ${f2(LT.p25)}) = ${f2(roundTo(LT.p99, 2) - roundTo(LT.median, 2))} / ${f2(roundTo(LT.p75, 2) - roundTo(LT.p25, 2))} = ${f2(truthTailShown)}, czyli ok. ${f1(LT.tail)} szerokości pudełka.`,
  ],
  explanation: `W świecie generatora p99 czasów ładowania leży ok. ${f1(LT.tail)} szerokości pudełka nad medianą, a w dzwonie ${f1(BELL_TAIL)}. Ogon jest ${krotnie(LT.tail / BELL_TAIL)} dłuższy niż w dzwonie.`,
  reveal(answer, state) {
    const f = factsOf((state as State).sets);
    const a = Number(answer);
    const data = tailShown(f.load);
    const truthText = `${f1(data)} z danych (w świecie generatora ${f1(LT.tail)})`;
    const facts = `p99 = ${sec(f.load.p99)}, mediana ${sec(f.load.median)}, pudełko od ${f2(f.load.p25)} do ${sec(f.load.p75)}. Ogon jest ${krotnie(data / BELL_TAIL)} dłuższy niż w dzwonie.`;
    const err = Math.min(Math.abs(a - data), Math.abs(a - LT.tail));
    if (err <= TAIL_HIT) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a < BELL_TAIL + TAIL_NEAR && a < data)
      return { truthText, verdict: err <= TAIL_NEAR ? 'blisko' : 'daleko', comment: `To typowy pierwszy strzał: „trochę dłuższy niż w dzwonie”. Ale długi ogon sięga dużo dalej, a pudełko zostaje wąskie, bo większość ładowań jest krótka. ${facts}` };
    return { truthText, verdict: err <= TAIL_NEAR ? 'blisko' : 'daleko', comment: `${a > data ? 'Za dużo' : 'Za mało'}. ${facts}` };
  },
  samples: { correct: 5, wrong: 2 },
};

// ───────────────────────────── kroki ─────────────────────────────

const H5 = HOL5;
const cubesList = (xs: readonly number[]): string => xs.map((v) => fmtNum(v, 3)).join(', ');

const steps: Array<Step<State>> = [
  {
    id: 'ksztalty',
    title: 'Trzy kształty',
    what: (s) => {
      const f = factsOf(s.sets);
      return `Trzy [[histogram|histogramy]] po ${sesji(N)} każdy: (a) czas klatki w Holu na jednym sprzęcie, (b) czasy ładowania w Arenie, (c) czas klatki w Arenie, gdzie grają słaby i mocny sprzęt. [[koszyk|Koszyk]] ma ${fmtNum(BW_MS)} ms, a przy ładowaniu ${fmtNum(BW_S)} s. Trójkąt pod osią to [[średnia]], przerywana linia — [[mediana]]. W (a) średnia ${ms(f.mHol)} i mediana ${ms(f.hol.median)} stoją prawie w jednym miejscu. W (b) średnia ${sec(f.mLoad)} leży na prawo od mediany ${sec(f.load.median)}. W (c) średnia ${ms(f.mArena)} wypada między dwoma szczytami.`;
    },
    why: 'Zanim streścisz dane jedną liczbą, popatrz na kształt [[rozkład|rozkładu]]. Trzy pytania nad wykresami porządkują to patrzenie: czy histogram jest symetryczny, w którą stronę i jak daleko sięga ogon, ile ma [[garb|garbów]]. Średnią da się policzyć dla każdego z tych kształtów, ale w każdym znaczy co innego. W następnym kroku pierwsze pytanie zamieniamy na liczbę.',
    formulas: (s) => {
      const f = factsOf(s.sets);
      return [gapFormula('a, ms', f.mHol, f.hol.median), gapFormula('b, s', f.mLoad, f.load.median), gapFormula('c, ms', f.mArena, f.arena.median)];
    },
    apply: (s) => ({ ...s, phase: 'ksztalty' }),
  },
  {
    id: 'skosnosc',
    title: 'Skośność',
    what: (s) => {
      const f = factsOf(s.sets);
      const big = SMALL.values[SMALL_MAX_INDEX];
      return `Duży histogram to czasy ładowania (b). Ogon ciągnie w prawo: rzadkie, bardzo długie ładowania odciągają średnią (${sec(f.mLoad)}) na prawo od mediany (${sec(f.load.median)}). Taki kształt to [[rozkład prawoskośny]] (right-skewed distribution). Jego niesymetrię mierzy [[skośność]] (skewness): średnia z sześcianów wyników z. [[wynik z|Wynik z]] (z-score, lekcja 1.6) mówi, o ile odchyleń standardowych wartość leży od średniej. Na dole ${fmtInt(SMALL.n)} czasów ładowania z lekcji 1.3: średnia ${fmtNum(SMALL.mean)} s, odchylenie ${f2(SMALL.sd)} s. Wynik z dla ${fmtNum(big)} s: ${fmtNum(big - SMALL.mean)} / ${f2(SMALL.sd)} = ${f2(zMax())}, a jego sześcian to ${f2(SMALL.cubes[SMALL_MAX_INDEX])}. Dziewięć pozostałych sześcianów daje razem ${f2(restCubes())}. Skośność = ${f2(cubesShown())} / ${fmtInt(SMALL.n)} = ${f2(cubesShown() / SMALL.n)}. W Holu z lekcji 1.4 (${SMALL_HOL.join(', ')} ms) wyniki z leżą symetrycznie, sześciany (${cubesList(H5.cubes)}) się znoszą i skośność wynosi ${fmtNum(Math.abs(H5.skew) < 1e-12 ? 0 : H5.skew)}.`;
    },
    why: (s) => {
      const f = factsOf(s.sets);
      return `Sześcian zachowuje znak: wartość na lewo od średniej daje ujemny sześcian, na prawo — dodatni. I wyolbrzymia dalekie wartości: wynik z równy 1 daje sześcian 1, a ${f2(zMax())} daje ${f2(SMALL.cubes[SMALL_MAX_INDEX])}. Dlatego jeden długi ogon przeważa całą resztę, a znak skośności mówi, w którą stronę ten ogon ciągnie. Dla ${sesji(N)} z (b) skośność wynosi ${f2(f.load.skew)}, w świecie generatora ${f2(LT.skew)}. Ta liczba wisi na kilku najdłuższych ładowaniach, więc z próby skacze od losowania do losowania. Skośność mówi, w którą stronę jest ogon, ale nie mówi, jak daleko sięga. To następny krok.`;
    },
    formulas: () => [
      {
        result: term(`wynik z dla ${fmtNum(SMALL.values[SMALL_MAX_INDEX])} s`, zMax(), 2, 'z28'),
        expr: ['(', intTerm('czas ładowania', SMALL.values[SMALL_MAX_INDEX], 'z28'), '−', intTerm('średnia', SMALL.mean, 'srednia'), ')', '/', term('odchylenie standardowe', SMALL.sd)],
      },
      { result: term('suma sześcianów wyników z', cubesShown()), expr: [term('sześcian najdłuższego', SMALL.cubes[SMALL_MAX_INDEX], 2, 'z28'), '+', term('sześciany dziewięciu pozostałych', restCubes())] },
      { result: term(`skośność ${fmtInt(SMALL.n)} czasów`, cubesShown() / SMALL.n), expr: [term('suma sześcianów', cubesShown()), '/', intTerm('liczba czasów', SMALL.n)] },
      {
        result: { label: 'skośność Holu z lekcji 1.4', value: 0, text: '0' },
        expr: [{ label: 'suma sześcianów wyników z', value: 0, text: '0' }, '/', intTerm('liczba sesji', SMALL_HOL.length)],
        note: `Sześciany: ${cubesList(H5.cubes)}. Pary po obu stronach średniej znoszą się.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'skosnosc' }),
  },
  {
    id: 'ogon',
    title: 'Jak daleko sięga ogon',
    predict: predictTail,
    what: (s) => {
      const f = factsOf(s.sets);
      return `Linie na obu histogramach: p25, mediana, p75 i p99 ([[percentyl]] 99: tylko co setna sesja ma więcej). Między p25 a p75 leży „pudełko”, środkowa połowa sesji; jego szerokość to [[rozstęp międzykwartylowy|IQR]]. [[ciężkość ogona|Ciężkość ogona]] (tail heaviness) mierzymy tu jako liczbę szerokości pudełka między medianą a p99: (p99 − mediana) / IQR. Czasy ładowania (b): ${f1(tailShown(f.load))}. Hol (a): ${f1(tailShown(f.hol))}. W świecie generatora: ${f1(LT.tail)} dla ładowania i ${f1(BELL_TAIL)} dla każdego dzwonu. Klasyczna miara ciężkości ogona to [[kurtoza]] (kurtosis). Jej wzór jest w ściądze; w krokach jej nie liczymy, bo przy długim ogonie skacze od losowania do losowania.`;
    },
    why: (s) => {
      const f = factsOf(s.sets);
      const ratio = tailShown(f.load) / tailShown(f.hol);
      return `Dzwon ma krótki ogon: p99 leży ok. ${f1(BELL_TAIL)} szerokości pudełka nad medianą, przy każdej średniej i każdym rozrzucie. W danych: ${f1(tailShown(f.load))} dla ładowania wobec ${f1(tailShown(f.hol))} w Holu, czyli ogon ${krotnie(ratio)} dłuższy. „Rzadkie, długie ładowanie” to więc co setny gracz, który czeka ponad ${sec(f.load.p99)}, ${krotnie(f.load.p99 / f.load.median)} dłużej niż typowy. Średnia ± odchylenie tego nie pokaże; przy długim ogonie podaj medianę i p99. Zostało trzecie pytanie z kroku ${fmtInt(stepNo('ksztalty'))}: ile garbów.`;
    },
    formulas: (s) => {
      const f = factsOf(s.sets);
      return [tailFormula('b, z danych', f.load), tailFormula('a, z danych', f.hol)];
    },
    apply: (s) => ({ ...s, phase: 'ogon' }),
  },
  {
    id: 'garby',
    title: 'Dwa garby',
    what: (s) => {
      const f = factsOf(s.sets);
      return `Histogram (c): czas klatki ${sesji(N)} w Arenie. Ma dwa wyraźne szczyty, przy ok. ${fmtNum(STRONG_MS)} i ${fmtNum(WEAK_MS)} ms. Taki kształt to [[rozkład dwugarbny]] (bimodal distribution). Średnia całości to ${ms(f.mArena)}, [[odchylenie standardowe]] ${ms(f.arena.sd)}, a trójkąt średniej stoi w dolinie między garbami. Zaznaczony pas to średnia ± ${fmtInt(NEAR_MS)} ms: leży w nim ${sesji(f.near.count)} z ${fmtInt(N)}, czyli ${fmtInt(f.near.count)} / ${fmtInt(N)} = ${pct1(f.near.count, N)} (w świecie generatora ${fmtFixed(100 * NEAR_TRUTH, 1)}%). Taki sam pas wokół szczytu przy ${fmtNum(STRONG_MS)} ms zebrałby ${sesji(f.nearPeak)} (${pct1(f.nearPeak, N)}).`;
    },
    why: (s) => {
      const f = factsOf(s.sets);
      const who = f.near.share < 0.1 ? 'niecały co dziesiąty gracz' : `${pct1(f.near.count, N)} graczy`;
      return `Średnia może opisywać sesję, której prawie nie ma. Raport „typowa sesja: ok. ${fmtInt(Math.round(f.mArena))} ms” mówi o czasie, który ma ${who}. Dwa garby zwykle znaczą dwie grupy sesji, które różnią się czymś, czego sam histogram nie pokazuje. W następnym kroku szukamy tej kolumny.`;
    },
    formulas: (s) => {
      const f = factsOf(s.sets);
      return [
        { result: term('sesje w pasie (%)', (100 * f.near.count) / N, 1, 'pas'), expr: ['100', '×', intTerm('sesje w średnia ± 1 ms', f.near.count, 'pas'), '/', intTerm('liczba sesji', N, 'sesje')] },
        { result: term(`sesje w ${fmtNum(STRONG_MS)} ± 1 ms (%)`, (100 * f.nearPeak) / N, 1), expr: ['100', '×', intTerm('sesje przy szczycie', f.nearPeak), '/', intTerm('liczba sesji', N, 'sesje')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'garby' }),
  },
  {
    id: 'mieszanka',
    title: 'Mieszanka',
    what: (s) => {
      const f = factsOf(s.sets);
      const d = mixDataFormula(f);
      const same = f2(d.result.value) === f2(f.mArena);
      const w = f.weakVals.length / N;
      return `Kolorujemy słupki według sprzętu: niebieska warstwa to mocny sprzęt (${sesji(f.strongVals.length)}), pomarańczowa — słaby (${sesji(f.weakVals.length)}). Każdy garb to jedna grupa, a każda grupa osobno ma kształt dzwonu (na dole dwa osobne histogramy). Zbiór złożony z kilku grup o różnych rozkładach to [[mieszanka]] (mixture). Średnia całości = udział słabego × średnia słabego + udział mocnego × średnia mocnego = ${fmtNum(WEAK_SHARE)} × ${fmtNum(WEAK_MS)} + ${fmtNum(1 - WEAK_SHARE)} × ${fmtNum(STRONG_MS)} = ${fmtNum(MIX.mean)} ms: ${fmtNum(WEAK_SHARE * WEAK_MS)} ms od słabych i ${fmtNum((1 - WEAK_SHARE) * STRONG_MS)} ms od mocnych. Z danych: ${f1(w)} × ${f2(f.mWeak)} + ${f1(1 - w)} × ${f2(f.mStrong)} = ${ms(d.result.value)}, ${same ? `tyle samo co średnia całości z kroku ${fmtInt(stepNo('garby'))}` : `a średnia całości z kroku ${fmtInt(stepNo('garby'))} to ${ms(f.mArena)}; różnica w ostatniej cyfrze to zaokrąglenie średnich grup`}.`;
    },
    why: 'Garb zwykle oznacza grupę. Gdy histogram ma kilka garbów, szukaj kolumny, która je tłumaczy: sprzęt, strefa, build, pora dnia. Średnia całości to średnia z udziałami grup jako wagami (szczegóły w lekcji 1.13). Zależy więc od składu: gdy zmieni się udział słabego sprzętu, zmieni się też średnia, choć żaden gracz nie przyspieszy (lekcja 1.14).',
    formulas: (s) => [mixTruthFormula(), mixDataFormula(factsOf(s.sets))],
    apply: (s) => ({ ...s, phase: 'mieszanka' }),
    animate: {
      duration: 3.5,
      lead: 'Kolorujemy słupki według klasy sprzętu i rozdzielamy grupy.',
      frame: (prev, next, t) => mixtureFrame(prev, next, t),
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const f = factsOf(s.sets);
      const gap = WEAK_MS - STRONG_MS;
      return `Raport mówił „typowa sesja: ok. ${fmtInt(Math.round(f.mArena))} ms”. W pasie średnia ± ${fmtInt(NEAR_MS)} ms leży tylko ${pct1(f.near.count, N)} sesji. Mocny sprzęt ma ${f2(f.mStrong)} ± ${ms(f.sStrong.sd)}, słaby ${f2(f.mWeak)} ± ${ms(f.sWeak.sd)}. Odchylenie całości (${ms(f.arena.sd)}) jest ponad dwa razy większe niż w każdej grupie, bo mierzy głównie odległość garbów: w świecie generatora odchylenie całości = pierwiastek z (${fmtNum(MIX.sd ** 2)} + ${fmtNum(WEAK_SHARE)} × ${fmtNum(1 - WEAK_SHARE)} × ${fmtNum(gap)} × ${fmtNum(gap)}) = ${ms(MIX.totalSd)}.`;
    },
    why: (s) => {
      const f = factsOf(s.sets);
      return `Arenę opisują dwie liczby z podziałem na sprzęt: ${fmtNum(STRONG_MS)} ± ${fmtNum(MIX.sd)} ms i ${fmtNum(WEAK_MS)} ± ${fmtNum(MIX.sd)} ms, a nie jedna średnia. Dla czasów ładowania z długim ogonem podaj medianę i p99 (${sec(f.load.median)} i ${sec(f.load.p99)}), nie średnią ± odchylenie. Zanim streścisz zbiór jedną liczbą, zadaj trzy pytania z kroku ${fmtInt(stepNo('ksztalty'))}: symetryczny? gdzie ogon? ile garbów?`;
    },
    formulas: () => {
      const gap = WEAK_MS - STRONG_MS;
      return [
        {
          result: { label: 'odchylenie całości (ms)', value: roundTo(MIX.totalSd, 2), text: f2(MIX.totalSd) },
          expr: [
            'pierwiastek z (',
            { label: 'kwadrat rozrzutu w grupie', value: MIX.sd ** 2, text: fmtNum(MIX.sd ** 2) },
            '+',
            { label: 'udział słabego', value: WEAK_SHARE, text: fmtNum(WEAK_SHARE), tag: 'slaby' },
            '×',
            { label: 'udział mocnego', value: roundTo(1 - WEAK_SHARE, 2), text: fmtNum(1 - WEAK_SHARE), tag: 'mocny' },
            '×',
            { label: 'odległość garbów', value: gap, text: fmtNum(gap) },
            '×',
            { label: 'odległość garbów', value: gap, text: fmtNum(gap) },
            ')',
          ],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.7: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.7',
  title: 'Co ukrywa jedna średnia czasu klatki?',
  part: 1,
  level: 'pogłębienie',
  requires: ['0.4'],
  defaultSeed: DEFAULT_SEED_1_7,
  question: (s) => {
    const f = factsOf(s.sets);
    return `Średni czas klatki w Arenie z ${sesji(N)}: ${fmtNum(f.mArena, 1)} ms, odchylenie ${fmtNum(f.arena.sd, 1)} ms. Raport mówi „typowa sesja: ok. ${fmtInt(Math.round(f.mArena))} ms”. Ilu graczy naprawdę ma ok. ${fmtInt(Math.round(f.mArena))} ms? Jak opisać kształt danych, zanim streścimy je jedną liczbą?`;
  },
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
