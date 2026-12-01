/**
 * LEKCJA 3.8 „Rozkład jednostajny” — o ile spóźnia się zapis pozycji co 100 ms.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + pule liczb z generatora (model.ts: Draws) + ustawienia suwaków tej fazy (początek, koniec, x).
 * Spóźnienia, błędy przy najbliższym zapisie, histogramy i odczyty z danych — liczone z pul.
 * Liczby o rozkładzie — ze wzoru; liczby z danych z dopiskiem „w tym losowaniu”.
 */
import { ease } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AXIS2_MAX,
  BIN_MS,
  CYCLE,
  DEFAULT_SEED,
  GEN_BINS,
  HALF,
  HI_SLIDER,
  LO_SLIDER,
  MEAN_ABS_NEAR,
  MIN_WIDTH,
  MSQ,
  N_EV,
  N_GEN,
  P90,
  P_Q,
  Q,
  SPEED,
  SQRT12_SHOWN,
  SD_SHOWN,
  STEP_ORDER,
  TL_SPAN,
  TWELVE,
  X_DEFAULT,
  X_SLIDER,
  binCounts,
  countBetween,
  dataStats,
  delays,
  drawMain,
  meters,
  nearestErrors,
  onGrid,
  round,
  stepNo,
  stretch,
  type Draws,
  type StepId,
} from './model';
import {
  BOX_FULL,
  BOX_GEN,
  BOX_LEFT,
  BOX_RIGHT,
  STEP_CAM,
  TL,
  barsOf,
  chartActors,
  frame,
  liczb,
  ms1,
  stepOutline,
  term,
  timelineActors,
  visibleEvents,
  yTicksFor,
  zdarzen,
  type Box,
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
  d: Draws;
  /** Krok 2: początek i koniec przedziału (ms). */
  lo: number;
  hi: number;
  /** Krok 5: wartość x (ms) do odczytu z dystrybuanty. */
  x: number;
}

export const PREDICT_SHARE = '3.8-p-odcinek';
export const PREDICT_MEAN = '3.8-p-srednia';
export const PREDICT_NEAR = '3.8-p-najblizszy';

/** Suwaki kroku 2: koniec co najmniej MIN_WIDTH za początkiem. */
export function sliderRange(env: Env): { lo: number; hi: number; clamped: boolean } {
  const lo = onGrid(env.params.poczatek, LO_SLIDER, 0);
  const raw = onGrid(env.params.koniec, HI_SLIDER, CYCLE);
  const hi = Math.max(raw, lo + MIN_WIDTH);
  return { lo, hi, clamped: hi !== raw };
}
export const sliderX = (env: Env): number => onGrid(env.params.x, X_SLIDER, X_DEFAULT);

function setup(env: Env): State {
  return { phase: 'pytanie', d: drawMain(env), lo: 0, hi: CYCLE, x: X_DEFAULT };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const C = fmtInt(CYCLE);
const HALF_T = fmtInt(HALF);
const P2 = (x: number): string => fmtNum(x, 2);
const SQ = fmtFixed(SQRT12_SHOWN, 2);
const SD = fmtFixed(SD_SHOWN, 1);
const MEAN = CYCLE / 2;
/** Krok 1: typowy rozrzut liczby trafień w odcinek: pierwiastek z (n × p × (1 − p)). */
const HIT_MEAN = N_GEN * P_Q;
const HIT_SD = Math.round(Math.sqrt(N_GEN * P_Q * (1 - P_Q)));
const PER_BIN = (N_EV * BIN_MS) / CYCLE;
const isNear = (p: Phase): boolean => p === 'najblizszy' || p === 'odpowiedz' || p === 'gdzie';
const RES_MS = 1;

// ───────────────────────────── dane pokazywane ─────────────────────────────

export const lastDelays = (s: State): Float64Array => delays(s.d.t);
export const nearErr = (s: State): Float64Array => nearestErrors(s.d.t);
export const hitsQ = (s: State, upto = N_GEN): number => countBetween(s.d.u, Q.lo, Q.hi, upto);
/** Odsetek spóźnień poniżej x w danych. */
export const shareBelow = (s: State, x: number): number => countBetween(lastDelays(s), -Infinity, x) / N_EV;

// ───────────────────────────── wykresy ─────────────────────────────

const GEN_TOP = (1.25 * N_GEN) / GEN_BINS;
const H_TOP = 1.35 * PER_BIN;
const binInfo = (unit: string) => (_i: number, c: number, a: number, b: number): string => `${fmtNum(a, 2)}–${fmtNum(b, 2)}${unit}: ${c}`;

function genChart(s: State, shown: number): Chart {
  const visible = s.phase === 'pytanie' || s.phase === 'maszyna' || s.phase === 'gestosc';
  if (s.phase === 'gestosc') {
    const w = s.hi - s.lo;
    const H = 1 / w;
    const v = stretch(s.d.u, s.lo, s.hi);
    const scale = GEN_BINS / (N_GEN * w);
    const top = 1.3 * H;
    return {
      id: 'g-',
      box: BOX_GEN,
      visible,
      domain: [0, AXIS2_MAX],
      top,
      bars: barsOf(binCounts(v, s.lo, s.hi, GEN_BINS), s.lo, s.hi, scale, binInfo(' ms')),
      lines: [{ key: 'model', points: [[s.lo, 0], [s.lo, H], [s.hi, H], [s.hi, 0]], color: 'ink', width: 2.5, tags: ['model'] }],
      notes: [{ key: 'wys', x: (s.lo + s.hi) / 2, y: H * 1.1, text: `wysokość ${heightText(w)} na ms`, anchor: 'bottom', color: 'ink', style: 'value', tags: ['model'] }],
      xTicks: [0, 50, 100, 150, 200, 250, 300].filter((v2) => v2 <= AXIS2_MAX),
      yTicks: yTicksFor(top, 4),
      yFmt: (v2) => fmtNum(v2, 4),
      xTitle: 'wartość (ms)',
      yTitle: 'gęstość (na ms)',
    };
  }
  const counts = binCounts(s.d.u, 0, 1, GEN_BINS, shown);
  const full = shown >= N_GEN;
  return {
    id: 'g-',
    box: BOX_GEN,
    visible,
    domain: [0, 1],
    top: GEN_TOP,
    bars: s.phase === 'pytanie' && shown === 0 ? [] : barsOf(counts, 0, 1, 1, binInfo('')),
    lines: full ? [{ key: 'model', points: stepOutline([0, 1], [N_GEN / GEN_BINS]), color: 'ink', width: 2.5, tags: ['model'] }] : [],
    region: s.phase === 'pytanie' ? null : { lo: Q.lo, hi: Q.hi, text: `między ${P2(Q.lo)} a ${P2(Q.hi)}: ${liczb(hitsQ(s, shown))}` },
    xTicks: Array.from({ length: GEN_BINS + 1 }, (_, i) => i / GEN_BINS),
    xFmt: (v) => fmtNum(v, 1),
    yTicks: yTicksFor(GEN_TOP, 5),
    yFmt: fmtInt,
    xTitle: 'liczba z generatora',
    yTitle: 'ile liczb',
  };
}

function heightText(w: number): string {
  return fmtNum(1 / w, 5);
}

/** Histogram spóźnień ostatniego zapisu (lewy albo na całą szerokość). */
function lastChart(s: State, shown: number, box: Box, visible: boolean): Chart {
  const half = box !== BOX_FULL;
  const markers = s.phase === 'srednia' || isNear(s.phase) ? [{ key: 'srednia', value: MEAN, text: `średnia ${fmtInt(MEAN)} ms`, row: 0 }] : [];
  return {
    id: 'h1-',
    box,
    visible,
    domain: [0, CYCLE],
    top: H_TOP,
    bars: barsOf(binCounts(lastDelays(s), 0, CYCLE, CYCLE / BIN_MS, shown), 0, CYCLE, 1, binInfo(' ms')),
    lines: shown >= N_EV ? [{ key: 'model', points: stepOutline([0, CYCLE], [PER_BIN]), color: 'ink', width: 2.5, tags: ['model'] }] : [],
    markers,
    spread: s.phase === 'srednia' || isNear(s.phase) ? { mean: MEAN, sd: SD_SHOWN, text: `± ${SD} ms` } : undefined,
    region: s.phase === 'dystrybuanta' ? { lo: s.x, hi: CYCLE, text: `powyżej ${fmtInt(s.x)} ms` } : null,
    xTicks: Array.from({ length: (half ? 5 : 10) + 1 }, (_, i) => (i * CYCLE) / (half ? 5 : 10)),
    yTicks: yTicksFor(H_TOP, 5),
    yFmt: fmtInt,
    xTitle: half ? 'spóźnienie: ostatni zapis (ms)' : 'spóźnienie ostatniego zapisu (ms)',
    yTitle: 'liczba zdarzeń',
  };
}

function nearChart(s: State, shown: number, visible: boolean): Chart {
  return {
    id: 'h2-',
    box: BOX_RIGHT,
    visible,
    domain: [-HALF, HALF],
    top: H_TOP,
    bars: visible ? barsOf(binCounts(nearErr(s), -HALF, HALF, CYCLE / BIN_MS, shown), -HALF, HALF, 1, binInfo(' ms')) : [],
    lines: shown >= N_EV ? [{ key: 'model', points: stepOutline([-HALF, HALF], [PER_BIN]), color: 'ink', width: 2.5, tags: ['model'] }] : [],
    markers: shown >= N_EV ? [{ key: 'srednia', value: 0, text: 'średnia 0 ms', row: 0 }] : [],
    spread: shown >= N_EV ? { mean: 0, sd: SD_SHOWN, text: `± ${SD} ms` } : undefined,
    xTicks: [-HALF, -HALF / 2, 0, HALF / 2, HALF],
    yTicks: yTicksFor(H_TOP, 5),
    yFmt: fmtInt,
    xTitle: 'błąd: najbliższy zapis (ms)',
    yTitle: 'liczba zdarzeń',
  };
}

const ecdfCache = new WeakMap<Float64Array, Array<[number, number]>>();
function ecdfPoints(d: Float64Array): Array<[number, number]> {
  let p = ecdfCache.get(d);
  if (!p) {
    const sorted = Float64Array.from(d).sort();
    p = [];
    let k = 0;
    for (let x = 0; x <= CYCLE; x += 1) {
      while (k < sorted.length && sorted[k] < x) k++;
      p.push([x, k / sorted.length]);
    }
    ecdfCache.set(d, p);
  }
  return p;
}

function cdfChart(s: State, visible: boolean): Chart {
  const F = s.x / CYCLE;
  return {
    id: 'c-',
    box: BOX_RIGHT,
    visible,
    domain: [0, CYCLE],
    top: 1.12,
    bars: [],
    lines: [
      { key: 'dane', points: ecdfPoints(lastDelays(s)), color: 'blue', width: 4, opacity: 0.6, tags: ['dane'] },
      { key: 'model', points: [[0, 0], [CYCLE, 1]], color: 'ink', width: 2, tags: ['model'] },
      { key: 'odczyt', points: [[s.x, 0], [s.x, F], [0, F]], color: 'accent', width: 2.5, dashed: true, tags: ['odczyt'] },
    ],
    notes: [{ key: 'odczyt', x: CYCLE * 0.03, y: 1.04, text: `poniżej ${fmtInt(s.x)} ms: ${P2(F)}`, anchor: 'left', color: 'accent', style: 'value', tags: ['odczyt'] }],
    xTicks: [0, 20, 40, 60, 80, 100].map((v) => (v * CYCLE) / 100),
    yTicks: [0, 0.2, 0.4, 0.6, 0.8, 1],
    yFmt: (v) => fmtNum(v, 1),
    xTitle: 'spóźnienie x (ms)',
    yTitle: 'część poniżej x',
  };
}

// ───────────────────────────── obraz ─────────────────────────────

interface Frame {
  genShown?: number;
  drops?: number;
  evUntil?: number;
  evShown?: number;
  flipUntil?: number;
  nearShown?: number;
}

const TITLES: Record<Phase, string> = {
  pytanie: 'Generator: liczby od 0 do 1',
  maszyna: `Generator: ${liczb(N_GEN)} od 0 do 1`,
  gestosc: 'Krzywa gęstości: płaski prostokąt',
  spoznienie: `Zapis co ${C} ms i spóźnienia ${zdarzen(N_EV)}`,
  srednia: 'Średnia i odchylenie spóźnienia',
  dystrybuanta: 'Histogram i dystrybuanta spóźnienia',
  najblizszy: 'Ostatni zapis (z lewej) i najbliższy zapis (z prawej)',
  odpowiedz: 'Ostatni zapis (z lewej) i najbliższy zapis (z prawej)',
  gdzie: 'Ostatni zapis (z lewej) i najbliższy zapis (z prawej)',
};

const LEGEND_TL = `szare kreski: zapisy co ${C} ms · pomarańczowe: zdarzenia · strzałka: do użytego zapisu`;

function build(s: State, f: Frame = {}): SceneSpec {
  const p = s.phase;
  const gen = genChart(s, f.genShown ?? (p === 'pytanie' ? 0 : N_GEN));
  const tlVisible = !(p === 'pytanie' || p === 'maszyna' || p === 'gestosc');
  const split = p === 'dystrybuanta' || isNear(p);
  const h1 = lastChart(s, f.evShown ?? N_EV, split ? BOX_LEFT : BOX_FULL, tlVisible);
  const h2 = nearChart(s, f.nearShown ?? N_EV, isNear(p));
  const cdf = cdfChart(s, p === 'dystrybuanta');
  const parts = [gen, h1, h2, cdf].map(chartActors);
  const labels: LabelItem[] = parts.flatMap((x) => x.labels);
  const drops: BlockItem[] = [];
  if (f.drops !== undefined && f.genShown !== undefined) {
    const { x0, x1, y0, h } = BOX_GEN;
    for (let j = 0; j < f.drops; j++) {
      const i = f.genShown + j;
      if (i >= N_GEN) break;
      const u = s.d.u[i];
      drops.push({ key: i, pos: [x0 + u * (x1 - x0), y0 + h + 0.2 - (j / f.drops) * 1.2 + 0.6, 0.4], size: [0.18, 0.18, 0.1], color: 'blue', tags: ['dane'], info: `liczba ${fmtNum(u, 3)}` });
    }
  }
  const actors: ActorSpec[] = [
    ...parts.flatMap((x) => x.actors),
    { kind: 'blocks', id: 'g-krople', shape: 'box', items: drops },
    ...timelineActors(TL, { t: s.d.t, mode: tlVisible ? (isNear(p) ? 'near' : 'last') : null, until: f.evUntil, flipUntil: f.flipUntil, visible: tlVisible }),
  ];
  const legend = tlVisible ? LEGEND_TL : p === 'gestosc' ? 'słupki: dane z generatora · obrys: prostokąt gęstości' : `słupki: liczby w koszykach po ${fmtNum(1 / GEN_BINS, 1)} · obrys: tyle samo w każdym koszyku`;
  return frame(STEP_CAM, actors, labels, TITLES[p], legend, captionOf(s));
}

function captionOf(s: State): string {
  switch (s.phase) {
    case 'pytanie':
      return 'Pusta oś od 0 do 1. Liczby z generatora jeszcze nie spadły.';
    case 'maszyna':
      return `Słupki: ${liczb(N_GEN)} z generatora w ${fmtInt(GEN_BINS)} koszykach. Pomarańczowe pole: odcinek z pytania.`;
    case 'gestosc':
      return `Ten sam zestaw ${liczb(N_GEN)} rozciągnięty na przedział od ${fmtInt(s.lo)} do ${fmtInt(s.hi)} ms; obrys to gęstość modelu.`;
    case 'spoznienie':
      return `U góry pierwsze ${fmtInt(TL_SPAN)} ms osi czasu. Na dole spóźnienia wszystkich ${zdarzen(N_EV)}; obrys: model.`;
    case 'srednia':
      return 'Kreska: średnia ze wzoru. Odcinek przerywany: średnia ± odchylenie standardowe.';
    case 'dystrybuanta':
      return 'Z lewej histogram z polem „powyżej x”. Z prawej dystrybuanta: prosta modelu i niebieska linia z danych.';
    default:
      return 'Oba histogramy w tej samej skali: prostokąty tej samej szerokości, prawy przesunięty do zera.';
  }
}

const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let v = viewCache.get(s);
  if (!v) viewCache.set(s, (v = build(s)));
  return v;
}

// ───────────────────────────── animacje ─────────────────────────────

const DROPS = 14;
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const shown = Math.round(N_GEN * t * t);
  return build(next, { genShown: shown, drops: DROPS });
}

function delayFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const q = ease(t);
  return build(next, { evUntil: TL_SPAN * q, evShown: Math.round(N_EV * q) });
}

function nearFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const q = ease(t);
  return build(next, { flipUntil: TL_SPAN * q, nearShown: Math.round(N_EV * q) });
}

// ───────────────────────────── predykcje ─────────────────────────────

const PCT_Q = Math.round(P_Q * 100);

const predictShare: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SHARE,
  title: `odcinek od ${P2(Q.lo)} do ${P2(Q.hi)}`,
  prompt: `Generator wypluje ${liczb(N_GEN)} od 0 do 1. Żadne miejsce osi nie jest uprzywilejowane.\n\n**Jaki odsetek liczb wypadnie między ${P2(Q.lo)} a ${P2(Q.hi)}?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Liczy się położenie odcinka na osi czy jego długość?',
    'Cała oś od 0 do 1 ma długość 1. Ile z tej długości zajmuje odcinek z pytania?',
    `długość odcinka = ${P2(Q.hi)} − ${P2(Q.lo)} = ${P2(P_Q)}; szansa = ${P2(P_Q)} / 1 = ${P2(P_Q)}, czyli ${fmtInt(PCT_Q)}%.`,
  ],
  explanation: `Każde miejsce osi jest równie możliwe, więc szansa odcinka to jego długość podzielona przez długość całej osi: (${P2(Q.hi)} − ${P2(Q.lo)}) / 1 = ${P2(P_Q)}, czyli ${fmtInt(PCT_Q)}%.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const c = hitsQ(s);
    const truthText = `ze wzoru ${fmtInt(PCT_Q)}%; w tym losowaniu ${fmtPct(c / N_GEN, 1)}`;
    const data = ` W tym losowaniu: ${liczb(c)} z ${fmtInt(N_GEN)}; zwykle wypada ${fmtInt(HIT_MEAN)} ± ${fmtInt(HIT_SD)}.`;
    const miss = Math.abs(g - PCT_Q);
    // nazwane pomyłki (początek albo koniec odcinka zamiast jego długości) zawsze „daleko”, przed progami
    const named = Math.abs(g - Q.lo * 100) <= 3 || Math.abs(g - Q.hi * 100) <= 3;
    const verdict = named ? 'daleko' : miss <= 3 ? 'trafione' : miss <= 10 ? 'blisko' : 'daleko';
    let comment: string;
    if (Math.abs(g - Q.hi * 100) <= 3) comment = `${fmtInt(Q.hi * 100)}% kusi, bo ${P2(Q.hi)} to połowa osi. Ale pytanie jest o odcinek od ${P2(Q.lo)} do ${P2(Q.hi)}, a ten ma długość ${P2(P_Q)}.`;
    else if (Math.abs(g - Q.lo * 100) <= 3) comment = `${fmtInt(Q.lo * 100)}% to początek odcinka, a nie jego długość. Odcinek od ${P2(Q.lo)} do ${P2(Q.hi)} ma długość ${P2(P_Q)}.`;
    else if (verdict === 'trafione') comment = `Trafione: szansa = długość odcinka / długość osi = ${P2(P_Q)}.`;
    else comment = `Szansa odcinka to jego długość: ${P2(Q.hi)} − ${P2(Q.lo)} = ${P2(P_Q)}, czyli ${fmtInt(PCT_Q)}%.`;
    return { truthText, verdict, comment: comment + data };
  },
  samples: { correct: PCT_Q, wrong: Q.hi * 100 },
};

const predictMean: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MEAN,
  title: 'średnie spóźnienie',
  prompt: `Zapis pozycji co ${C} ms. Zdarzenie pada w losowej chwili, a raport bierze ostatni zapis przed nim.\n\n**Jakie będzie średnie spóźnienie tego zapisu (ms)?**`,
  input: { type: 'number', min: 0, max: CYCLE, step: 1, unit: 'ms', format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Jakie jest najkrótsze możliwe spóźnienie, a jakie najdłuższe? Czy któreś miejsce cyklu jest bardziej prawdopodobne?',
    'Spóźnienie jest równie możliwe w każdym miejscu cyklu, więc histogram będzie płaski. Gdzie leży środek płaskiego prostokąta?',
    `Spóźnienie od 0 do ${C} ms, każde równie możliwe; średnia = (0 + ${C}) / 2 = ${fmtInt(MEAN)} ms.`,
  ],
  explanation: `Spóźnienie jest jednostajne od 0 do ${C} ms, a średnia płaskiego prostokąta leży w jego środku: (0 + ${C}) / 2 = ${fmtInt(MEAN)} ms.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const m = dataStats(lastDelays(s)).mean;
    const truthText = `ze wzoru ${fmtInt(MEAN)} ms; w tym losowaniu ${ms1(m)}`;
    const data = ` W tym losowaniu średnia z ${zdarzen(N_EV)} to ${ms1(m)}.`;
    const miss = Math.abs(g - MEAN);
    const verdict = miss <= 5 ? 'trafione' : miss <= 15 ? 'blisko' : 'daleko';
    let comment: string;
    if (g >= CYCLE * 0.9) comment = `${C} ms to najdłuższe możliwe spóźnienie, a nie typowe: zdarza się tylko, gdy zdarzenie padnie tuż przed kolejnym zapisem.`;
    else if (g <= CYCLE * 0.1) comment = 'Spóźnienie bliskie zera wychodzi tylko wtedy, gdy zdarzenie padnie tuż po zapisie. Zwykle pada gdzieś w środku cyklu.';
    else if (verdict === 'trafione') comment = `Trafione: środek przedziału od 0 do ${C} ms.`;
    else comment = `Histogram jest płaski od 0 do ${C} ms, więc średnia leży w środku: ${fmtInt(MEAN)} ms.`;
    return { truthText, verdict, comment: comment + data };
  },
  samples: { correct: MEAN, wrong: CYCLE },
};

const predictNear: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NEAR,
  title: 'najbliższy zapis',
  prompt: `Zamiast ostatniego zapisu bierzemy najbliższy — czasem ten, który przyszedł chwilę po zdarzeniu. Błąd może być wtedy ujemny.\n\n**Co stanie się z odchyleniem standardowym błędu?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'polowa', text: 'spadnie o połowę' },
      { id: 'bez', text: 'zostanie bez zmian' },
      { id: 'wzrosnie', text: 'wzrośnie' },
    ],
  },
  hints: [
    'Od jakiej do jakiej wartości sięga błąd przy najbliższym zapisie? Jaka jest szerokość tego przedziału?',
    'Odchylenie jednostajnego zależy tylko od szerokości przedziału, nie od jego położenia.',
    `Błąd od −${HALF_T} do +${HALF_T} ms: szerokość ${C} ms, tyle samo co od 0 do ${C}. Odchylenie = ${C} / √${fmtInt(TWELVE)} ≈ ${SD} ms w obu przypadkach.`,
  ],
  explanation: `Przedział błędu przesuwa się z 0…${C} ms na −${HALF_T}…+${HALF_T} ms, ale jego szerokość zostaje ${C} ms, więc odchylenie = ${C} / √${fmtInt(TWELVE)} ≈ ${SD} ms bez zmian. O połowę spada średni błąd bez znaku (z ${fmtInt(MEAN)} do ${fmtInt(MEAN_ABS_NEAR)} ms), nie odchylenie.`,
  reveal(answer, state) {
    const s = state as State;
    const a = dataStats(lastDelays(s)).sd;
    const b = dataStats(nearErr(s)).sd;
    const truthText = `bez zmian: ${SD} ms ze wzoru; w tym losowaniu ${ms1(a)} i ${ms1(b)}`;
    const data = ` W tym losowaniu odchylenie: ostatni zapis ${ms1(a)}, najbliższy ${ms1(b)}.`;
    if (answer === 'bez') return { truthText, verdict: 'trafione', comment: `Trafione: szerokość przedziału zostaje ${C} ms, więc odchylenie też.${data}` };
    if (answer === 'polowa') return { truthText, verdict: 'daleko', comment: `Kusi, bo największy błąd spada ze ${C} do ${HALF_T} ms. Ale przedział tylko się przesuwa: od −${HALF_T} do +${HALF_T} ms to wciąż ${C} ms szerokości. O połowę spada średni błąd bez znaku, nie rozrzut.${data}` };
    return { truthText, verdict: 'daleko', comment: `Błąd może być teraz ujemny, ale zakres się nie poszerza: od −${HALF_T} do +${HALF_T} ms to ${C} ms, tyle samo co wcześniej.${data}` };
  },
  samples: { correct: 'bez', wrong: 'polowa' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: wyjście generatora',
    predict: predictShare,
    what: (s) => {
      const c = hitsQ(s);
      return `Generator liczb losowych (random number generator) wypluwa liczby od 0 do 1. Puszczamy ${liczb(N_GEN)}; każda spada na oś i trafia do jednego z ${fmtInt(GEN_BINS)} koszyków po ${fmtNum(1 / GEN_BINS, 1)}. Słupki rosną prawie równo. Tak wygląda [[rozkład jednostajny]] (uniform distribution): każda wartość z przedziału jest równie możliwa.\n\nszansa = długość odcinka / długość całego przedziału = (${P2(Q.hi)} − ${P2(Q.lo)}) / 1 = ${P2(P_Q)}. W tym losowaniu między ${P2(Q.lo)} a ${P2(Q.hi)} ${verbFor(c, 'wypadła', 'wypadły', 'wypadło')} ${liczb(c)} z ${fmtInt(N_GEN)}.`;
    },
    why: (s) => {
      const c = hitsQ(s);
      const inside = Math.abs(c - HIT_MEAN) <= HIT_SD;
      return `Skoro żadne miejsce nie jest lepsze, szansa zależy tylko od długości odcinka, a nie od tego, gdzie leży. Liczba z danych nie jest dokładnie ${fmtInt(HIT_MEAN)}: przy ${fmtCountCase(N_GEN, 'liczbie', 'liczbach')} zwykle wypada ${fmtInt(HIT_MEAN)} ± ${fmtInt(HIT_SD)}, a w tym losowaniu ${fmtInt(c)} — ${inside ? 'mieści się w tym pasie' : 'trochę poza pasem, co zdarza się mniej więcej co trzecie losowanie'}. W następnym kroku zamienimy liczby z generatora na milisekundy.`;
    },
    formulas: (s) => {
      const c = hitsQ(s);
      return [
        { result: term('szansa odcinka', P_Q, P2(P_Q), 'pytanie'), expr: ['(', term('koniec odcinka', Q.hi, P2(Q.hi)), '−', term('początek odcinka', Q.lo, P2(Q.lo)), ')', '/', term('długość przedziału 0–1', 1, '1')] },
        { result: term('odsetek w tym losowaniu', c / N_GEN, fmtFixed(c / N_GEN, 4), 'pytanie'), expr: [term('liczby między końcami odcinka', c, fmtInt(c), 'pytanie'), '/', term('wszystkie liczby', N_GEN, fmtInt(N_GEN))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'maszyna' }),
    animate: { duration: 8, frame: machineFrame, lead: `Puszczamy ${liczb(N_GEN)} z generatora. Patrz, jak rosną słupki.` },
  },
  {
    id: 'gestosc',
    title: 'Gęstość: wysokość = 1 / szerokość',
    what: (s, env) => {
      const w = s.hi - s.lo;
      const clamp = sliderRange(env).clamped ? ` Koniec musi leżeć co najmniej ${fmtInt(MIN_WIDTH)} ms za początkiem, więc ustawiliśmy go na ${fmtInt(s.hi)} ms.` : '';
      return `Na krzywej [[gęstość prawdopodobieństwa|gęstości]] (lekcja 2.11) rozkład jednostajny to płaski prostokąt. Pole pod krzywą ma wynosić 1, więc wysokość = 1 / (koniec − początek). Liczby z generatora rozciągamy: wartość = początek + (koniec − początek) × liczba z generatora. Dla spóźnienia zapisu to spóźnienie = ${C} ms × liczba z generatora: prostokąt od 0 do ${C} ms o wysokości ${heightText(CYCLE)} na ms.\n\nSuwaki: od ${fmtInt(s.lo)} do ${fmtInt(s.hi)} ms, wysokość = 1 / ${fmtInt(w)} = ${heightText(w)} na ms.${clamp} Słupki z tych samych ${fmtCountCase(N_GEN, 'liczby', 'liczb')} trzymają się prostokąta.`;
    },
    why: () => 'Jeden przepis działa dla każdego przedziału: szerszy przedział daje niższy prostokąt, bo cała szansa (pole 1) rozkłada się na dłuższy odcinek. Szansa odcinka to pole nad nim: wysokość × długość odcinka, czyli znowu długość odcinka / długość przedziału. W następnym kroku zostajemy przy przedziale od 0 do ' + C + ' ms i sprawdzamy, skąd spóźnienie bierze się w telemetrii.',
    formulas: (s) => {
      const w = s.hi - s.lo;
      const H = round(1 / w, 5);
      return [
        { result: term('wysokość prostokąta (na ms)', 1 / w, heightText(w), 'model'), expr: ['1', '/', '(', term('koniec (ms)', s.hi, fmtInt(s.hi)), '−', term('początek (ms)', s.lo, fmtInt(s.lo)), ')'] },
        { result: term('pole prostokąta', H * w, fmtFixed(H * w, 2), 'model'), expr: [term('wysokość', H, heightText(w), 'model'), '×', term('szerokość (ms)', w, fmtInt(w))], note: 'Pole równe 1 to cała szansa.' },
      ];
    },
    controls: ['poczatek', 'koniec'],
    apply: (s, env) => {
      const r = sliderRange(env);
      return { ...s, phase: 'gestosc', lo: r.lo, hi: r.hi };
    },
  },
  {
    id: 'spoznienie',
    title: 'Spóźnienie zapisu',
    predict: predictMean,
    what: (s) => {
      const st = dataStats(lastDelays(s));
      const k = visibleEvents(s.d.t).length;
      return `Oś czasu u góry: szare kreski to zapisy pozycji co ${C} ms. Pomarańczowe kreski to zdarzenia (przycięcia) w losowych chwilach. Od każdego zdarzenia niebieska strzałka biegnie wstecz do ostatniego zapisu; jej długość to spóźnienie zapisu. Na osi widać pierwsze ${fmtInt(TL_SPAN)} ms (${zdarzen(k)}), a histogram zbiera spóźnienia wszystkich ${zdarzen(N_EV)} w koszykach po ${fmtInt(BIN_MS)} ms. Obrys to model: ${fmtInt(N_EV)} × ${fmtInt(BIN_MS)} / ${C} = ${fmtInt(PER_BIN)} zdarzeń na koszyk.\n\nW tym losowaniu: średnie spóźnienie ${ms1(st.mean)}, najkrótsze ${ms1(st.min)}, najdłuższe ${ms1(st.max)}.`;
    },
    why: () => `Zdarzenie nie wie, kiedy był ostatni zapis. Jego miejsce w cyklu zapisu (faza, phase) zachowuje się jak liczba z generatora razy ${C} ms, więc histogram spóźnień jest płaski od 0 do ${C} ms — to ten sam prostokąt co w kroku ${krok('gestosc')}. W następnym kroku policzymy jego średnią i rozrzut samym wzorem, bez danych.`,
    formulas: (s) => {
      const d = lastDelays(s);
      let sum = 0;
      for (let i = 0; i < d.length; i++) sum += d[i];
      const shown = Math.round(sum);
      return [{ result: term('średnie spóźnienie w tym losowaniu (ms)', shown / N_EV, fmtFixed(shown / N_EV, 1), 'dane'), expr: [term('suma spóźnień (ms)', shown, fmtInt(shown), 'dane'), '/', term('liczba zdarzeń', N_EV, fmtInt(N_EV))] }];
    },
    apply: (s) => ({ ...s, phase: 'spoznienie' }),
    animate: { duration: 8, frame: delayFrame, lead: `Zdarzenia padają na oś czasu. Patrz na strzałki do ostatniego zapisu i na histogram.` },
  },
  {
    id: 'srednia',
    title: 'Średnia i rozrzut słownie',
    what: (s) => {
      const st = dataStats(lastDelays(s));
      return `średnia = (początek + koniec) / 2 = (0 + ${C}) / 2 = ${fmtInt(MEAN)} ms — środek prostokąta. [[odchylenie standardowe|Odchylenie standardowe]] = szerokość / √${fmtInt(TWELVE)} = ${C} / ${SQ} = ${SD} ms (√${fmtInt(TWELVE)} ≈ ${SQ}).\n\nSkąd √${fmtInt(TWELVE)}: [[wariancja]] to średni kwadrat odległości od środka. Odległości od środka rozkładają się równo od 0 do połowy szerokości, a średni kwadrat takiej odległości to (połowa szerokości)² / 3 = ${HALF_T} × ${HALF_T} / 3 = ${fmtInt(MSQ)}. Pierwiastek z ${fmtInt(MSQ)} to ok. ${SD} ms — to samo co ${C} / √${fmtInt(TWELVE)}, bo (szerokość / 2)² / 3 = szerokość² / ${fmtInt(TWELVE)}.\n\nW tym losowaniu: średnia ${ms1(st.mean)}, odchylenie ${ms1(st.sd)}.`;
    },
    why: () => `Średnia zależy od położenia przedziału, a odchylenie tylko od jego szerokości: przesuń przedział w prawo albo w lewo, a odchylenie zostanie ${SD} ms. To przyda się w kroku ${krok('najblizszy')}, gdzie przedział się przesunie, ale nie zwęzi. Najdłuższe możliwe spóźnienie to koniec przedziału, ${C} ms. W następnym kroku zapytamy o szanse progów.`,
    formulas: () => [
      { result: term('średnia (ms)', MEAN, fmtInt(MEAN), 'srednia'), expr: ['(', term('początek', 0, '0'), '+', term('koniec', CYCLE, C), ')', '/', '2'] },
      { result: term('odchylenie standardowe (ms)', CYCLE / SQRT12_SHOWN, SD, 'rozrzut'), expr: [term('szerokość', CYCLE, C), '/', term(`pierwiastek z ${fmtInt(TWELVE)}`, SQRT12_SHOWN, SQ)] },
      { result: term('średni kwadrat odległości od środka', MSQ, fmtInt(MSQ)), expr: [term('połowa szerokości', HALF, HALF_T), '×', term('połowa szerokości', HALF, HALF_T), '/', '3'] },
      { result: term('odchylenie z tej drogi (ms)', Math.sqrt(Math.round(MSQ)), fmtFixed(Math.sqrt(Math.round(MSQ)), 1), 'rozrzut'), expr: ['pierwiastek z (', term('średni kwadrat', Math.round(MSQ), fmtInt(MSQ)), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 'srednia' }),
  },
  {
    id: 'dystrybuanta',
    title: 'Dystrybuanta',
    what: (s) => {
      const F = round(s.x / CYCLE, 2);
      const share = shareBelow(s, s.x);
      return `[[dystrybuanta|Dystrybuanta]] (cumulative distribution function, CDF) mówi dla każdej wartości x, jaka część rozkładu leży poniżej x. To teoretyczny odpowiednik schodków [[dystrybuanta empiryczna|dystrybuanty empirycznej]] z lekcji 1.8. Dla spóźnienia to prosta linia: część spóźnień poniżej x = (x − początek) / (koniec − początek) = x / ${C}.\n\nSuwak x = ${fmtInt(s.x)} ms: ${fmtInt(s.x)} / ${C} = ${P2(F)}, więc powyżej ${fmtInt(s.x)} ms leży 1 − ${P2(F)} = ${P2(1 - F)}. W tym losowaniu poniżej ${fmtInt(s.x)} ms ${verbFor(Math.round(share * N_EV), 'leży', 'leżą', 'leży')} ${zdarzen(Math.round(share * N_EV))} z ${fmtInt(N_EV)}, czyli ${fmtFixed(share, 3)}; niebieska linia to dystrybuanta z danych, prawie na prostej.\n\nOdwrotnie, z dystrybuanty czytamy [[percentyl|percentyle]]: [[mediana]] = 0,5 × ${C} = ${fmtInt(CYCLE / 2)} ms, p${fmtInt(P90)} = ${fmtNum(P90 / 100, 1)} × ${C} = ${fmtInt((P90 / 100) * CYCLE)} ms.`;
    },
    why: () => `Z jednej linii czytamy każdą szansę („powyżej ${fmtInt(X_DEFAULT)} ms” to ${P2(1 - X_DEFAULT / CYCLE)}) i każdy percentyl, bez liczenia koszyków. W lekcji 4.16 ta sama linia, czytana od strony osi pionowej, posłuży do zamiany liczb z generatora na dowolny rozkład. W następnym kroku zmienimy regułę wyboru zapisu.`,
    formulas: (s) => {
      const F = round(s.x / CYCLE, 2);
      const share = shareBelow(s, s.x);
      return [
        { result: term('część spóźnień poniżej x', s.x / CYCLE, P2(s.x / CYCLE), 'odczyt'), expr: [term('x (ms)', s.x, fmtInt(s.x), 'odczyt'), '/', term('szerokość (ms)', CYCLE, C)] },
        { result: term('część powyżej x', 1 - F, P2(1 - F), 'pytanie'), expr: ['1', '−', term('część poniżej x', F, P2(F), 'odczyt')] },
        { result: term(`p${fmtInt(P90)} (ms)`, (P90 / 100) * CYCLE, fmtInt((P90 / 100) * CYCLE)), expr: [term('początek', 0, '0'), '+', term('rząd percentyla', P90 / 100, fmtNum(P90 / 100, 1)), '×', term('szerokość', CYCLE, C)] },
        { result: term('część poniżej x w tym losowaniu', share, fmtFixed(share, 3), 'dane'), expr: [term('zdarzenia ze spóźnieniem poniżej x', share * N_EV, fmtInt(share * N_EV), 'dane'), '/', term('liczba zdarzeń', N_EV, fmtInt(N_EV))] },
      ];
    },
    controls: ['x'],
    apply: (s, env) => ({ ...s, phase: 'dystrybuanta', x: sliderX(env) }),
  },
  {
    id: 'najblizszy',
    title: 'Ostatni czy najbliższy zapis',
    predict: predictNear,
    what: (s) => {
      const a = dataStats(lastDelays(s));
      const b = dataStats(nearErr(s));
      return `Zamiast ostatniego zapisu bierzemy najbliższy: zdarzenie z drugiej połowy cyklu dostaje zapis, który przyszedł po nim. Błąd = chwila zdarzenia − chwila zapisu, od −${HALF_T} do +${HALF_T} ms (ujemny: zapis po zdarzeniu). Prawy histogram ma tę samą skalę co lewy: prostokąt tej samej szerokości ${C} ms, tylko przesunięty.\n\nśrednia = (−${HALF_T} + ${HALF_T}) / 2 = 0 ms. Odchylenie = szerokość / √${fmtInt(TWELVE)} = ${C} / ${SQ} = ${SD} ms — bez zmian. Zmienia się średni błąd bez znaku: (0 + ${HALF_T}) / 2 = ${fmtInt(MEAN_ABS_NEAR)} ms zamiast ${fmtInt(MEAN)} ms.\n\nW tym losowaniu odchylenie: ostatni zapis ${ms1(a.sd)}, najbliższy ${ms1(b.sd)}; średni błąd bez znaku ${ms1(a.meanAbs)} i ${ms1(b.meanAbs)}.`;
    },
    why: () => `Najbliższy zapis usuwa przesunięcie (średnia spada z ${fmtInt(MEAN)} do 0 ms), ale nie rozrzut: odchylenie zależy tylko od szerokości przedziału, a ta wciąż wynosi ${C} ms. Typowy błąd bez znaku maleje o połowę, ale rozrzut wokół średniej zostaje. Rozrzut zmniejszy tylko częstszy zapis albo wstawianie pozycji między zapisami (interpolacja). W następnym kroku zbieramy liczby do odpowiedzi.`,
    formulas: () => {
      return [
        { result: term('średnia błędu (ms)', 0, '0', 'srednia'), expr: ['(', term('początek', -HALF, `−${HALF_T}`), '+', term('koniec', HALF, HALF_T), ')', '/', '2'] },
        { result: term('odchylenie standardowe (ms)', CYCLE / SQRT12_SHOWN, SD, 'rozrzut'), expr: [term('szerokość', CYCLE, C), '/', term(`pierwiastek z ${fmtInt(TWELVE)}`, SQRT12_SHOWN, SQ)] },
        { result: term('średni błąd bez znaku (ms)', MEAN_ABS_NEAR, fmtInt(MEAN_ABS_NEAR)), expr: ['(', term('najmniejszy', 0, '0'), '+', term('największy', HALF, HALF_T), ')', '/', '2'] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'najblizszy' }),
    animate: { duration: 7, frame: nearFrame, lead: 'Przestawiamy strzałki na najbliższy zapis i zbieramy błędy na prawym histogramie.' },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    what: () =>
      `Ostatni zapis: spóźnienie średnio ${fmtInt(MEAN)} ms, odchylenie ${SD} ms, najwyżej ${C} ms. Najbliższy zapis: błąd średnio 0 ms, odchylenie ${SD} ms, najwyżej ${HALF_T} ms (bez znaku średnio ${fmtInt(MEAN_ABS_NEAR)} ms).\n\nPrzy biegu ${fmtInt(SPEED)} m/s: odległość = prędkość × czas = ${fmtInt(SPEED)} × ${fmtNum(MEAN / 1000, 3)} = ${fmtNum(meters(MEAN), 3)} m, czyli średnio ${fmtNum(meters(MEAN) * 100, 1)} cm przy ostatnim zapisie, a najwyżej ${fmtInt(SPEED)} × ${fmtNum(CYCLE / 1000, 3)} = ${fmtNum(meters(CYCLE), 3)} m. Przy najbliższym: średnio ${fmtInt(SPEED)} × ${fmtNum(MEAN_ABS_NEAR / 1000, 3)} = ${fmtNum(meters(MEAN_ABS_NEAR), 3)} m (${fmtNum(meters(MEAN_ABS_NEAR) * 100, 1)} cm), najwyżej ${fmtInt(SPEED)} × ${fmtNum(HALF / 1000, 3)} = ${fmtNum(meters(HALF), 3)} m.`,
    why: () => `To liczby do opisu danych: „pozycja zdarzenia jest spóźniona średnio o ${fmtInt(MEAN)} ms, czyli ${fmtNum(meters(MEAN) * 100, 1)} cm przy biegu”. Przy ostatnim zapisie pozycja jest stale z tyłu: na mapie przycięć wszystko przesuwa się o ok. ${fmtNum(meters(MEAN) * 100, 1)} cm w stronę, z której gracz nadbiegł. Najbliższy zapis tego przesunięcia nie ma. W ostatnim kroku: gdzie jeszcze spotkasz ten rozkład.`,
    formulas: () => [
      { result: term('odległość średnio, ostatni zapis (m)', meters(MEAN), fmtNum(meters(MEAN), 3), 'srednia'), expr: [term('prędkość (m/s)', SPEED, fmtInt(SPEED)), '×', term('średnie spóźnienie (s)', MEAN / 1000, fmtNum(MEAN / 1000, 3))] },
      { result: term('odległość najwyżej, ostatni zapis (m)', meters(CYCLE), fmtNum(meters(CYCLE), 3)), expr: [term('prędkość (m/s)', SPEED, fmtInt(SPEED)), '×', term('najdłuższe spóźnienie (s)', CYCLE / 1000, fmtNum(CYCLE / 1000, 3))] },
      { result: term('odległość średnio, najbliższy zapis (m)', meters(MEAN_ABS_NEAR), fmtNum(meters(MEAN_ABS_NEAR), 3)), expr: [term('prędkość (m/s)', SPEED, fmtInt(SPEED)), '×', term('średni błąd bez znaku (s)', MEAN_ABS_NEAR / 1000, fmtNum(MEAN_ABS_NEAR / 1000, 3))] },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie, jak rozpoznać, pokrewne',
    what: () =>
      `Telemetria: miejsce zdarzenia w cyklu zapisu; błąd zaokrąglenia znaczników czasu (rozdzielczość ${fmtInt(RES_MS)} ms → odchylenie ${fmtInt(RES_MS)} / ${SQ} = ${fmtFixed(round(RES_MS / SQRT12_SHOWN, 2), 2)} ms); wyjście generatora; losowy punkt na odcinku (start w losowym miejscu korytarza); wartości p, gdy efektu nie ma (lekcja 7.2).\n\nJak rozpoznać: płaski histogram z ostrymi brzegami, dystrybuanta z danych prawie prosta.`,
    why: () =>
      `Pokrewne: rozkład kategoryczny o równych szansach to wersja dyskretna (lekcja 3.7); suma kilku jednostajnych daje dzwon (lekcja 3.9, zobacz pułapkę 1); najmniejsza z kilku liczb z generatora — rozkład beta (lekcja 3.15); −ln(liczba z generatora) × średnia daje rozkład wykładniczy (lekcje 3.10 i 4.16). Na pytanie z początku: zapis co ${C} ms spóźnia się średnio o ${fmtInt(MEAN)} ms, typowo ± ${SD} ms, najwyżej o ${C} ms.`,
    formulas: () => [
      { result: term('odchylenie błędu zaokrąglenia (ms)', RES_MS / SQRT12_SHOWN, fmtFixed(round(RES_MS / SQRT12_SHOWN, 2), 2)), expr: [term('rozdzielczość znacznika (ms)', RES_MS, fmtInt(RES_MS)), '/', term(`pierwiastek z ${fmtInt(TWELVE)}`, SQRT12_SHOWN, SQ)] },
    ],
    apply: (s) => ({ ...s, phase: 'gdzie' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.8: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.8',
  title: `O ile spóźnia się zapis co ${C} ms?`,
  part: 3,
  level: 'rdzeń',
  requires: ['2.11'],
  defaultSeed: DEFAULT_SEED,
  question: `Pozycja awatara jest zapisywana co ${C} ms, a przycięcie może wypaść w dowolnej chwili między zapisami. Raport przypisuje zdarzeniu pozycję z ostatniego zapisu przed nim. O ile ten zapis jest spóźniony — średnio, typowo i najwyżej? Co się zmieni, gdy weźmiemy zapis najbliższy, a nie ostatni? Ile to centymetrów przy biegu ${fmtInt(SPEED)} m/s?`,
  params: [
    { id: 'poczatek', label: 'Początek przedziału (ms)', kind: 'slider', default: 0, min: LO_SLIDER.min, max: LO_SLIDER.max, step: LO_SLIDER.step, format: (v) => `${fmtInt(v)} ms` },
    { id: 'koniec', label: 'Koniec przedziału (ms)', kind: 'slider', default: CYCLE, min: HI_SLIDER.min, max: HI_SLIDER.max, step: HI_SLIDER.step, format: (v) => `${fmtInt(v)} ms` },
    { id: 'x', label: 'x — próg spóźnienia (ms)', kind: 'slider', default: X_DEFAULT, min: X_SLIDER.min, max: X_SLIDER.max, step: X_SLIDER.step, format: (v) => `${fmtInt(v)} ms` },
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

