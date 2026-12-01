/**
 * LEKCJA 3.11 „Rozkład gamma i Erlanga” — czas do k-tego zdarzenia, lustro Poissona, kształt i skala.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + pula liczb z generatora (u: 2 000 graczy × POOL przerw), pula do doczytywania (uL) i ustawienia
 * suwaków (k w kroku 2, kształt i skala w kroku 4). Czasy ukończenia, chwile interakcji, histogramy — z puli u.
 * Liczby o rozkładzie — ze wzoru (dystrybuanty z src/stats); liczby z danych z dopiskiem „w tym losowaniu”.
 */
import { lerp, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { poissonPmf } from '../../stats/dist';
import {
  DEFAULT_SEED,
  EXP0,
  K0,
  K_SLIDER,
  LOAD,
  LOAD_P0,
  LOAD_P1,
  LOAD_SPAN,
  MEAN0,
  MEDIAN0,
  MODE0,
  N,
  NB,
  P90_0,
  POOL,
  P_EXP,
  P_WIN,
  RATE0,
  ROWS,
  SCALE_SLIDER,
  SHAPE_SLIDER,
  SPAN0,
  STEP_ORDER,
  STREAM_LOAD,
  STREAM_MAIN,
  WINDOW,
  Z1,
  binCounts,
  completion,
  countAbove,
  drawUniforms,
  erlangOf,
  eventTimes,
  gammaFrom,
  gammaOf,
  gapsOfPlayer,
  mirrorTerms,
  residual,
  round,
  spanErlang,
  spanGamma,
  stepNo,
  summary,
  tallest,
  type StepId,
} from './model';
import { BIG_LAYOUT, STEP_LAYOUT, histTop, poInterakcjach, minText, p3, p4, rateText, sceneOf, secText, term, type Curve, type HistLook, type Layout, type Look, type TimelineLook, doczytan, graczy } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  u: Float64Array;
  uL: Float64Array;
  /** Liczba interakcji do celu (suwak w kroku 2, poza nim K0). */
  k: number;
  /** Kształt i skala doczytywania (suwaki w kroku 4, poza nim z pytania). */
  shape: number;
  scale: number;
}

export const PREDICT_MODE = '3.11-p-najwyzszy';
export const PREDICT_REST = '3.11-p-reszta';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const sliderK = (env: Env): number => Math.round(clamp(num(env.params.k, K0), K_SLIDER.min, K_SLIDER.max));
export const sliderShape = (env: Env): number => round(clamp(num(env.params.ksztalt, LOAD.shape), SHAPE_SLIDER.min, SHAPE_SLIDER.max), 1);
export const sliderScale = (env: Env): number => round(clamp(num(env.params.skala, LOAD.scale), SCALE_SLIDER.min, SCALE_SLIDER.max), 2);

function setup(env: Env): State {
  return { phase: 'pytanie', u: drawUniforms(env, N * POOL, STREAM_MAIN), uL: drawUniforms(env, LOAD.n, STREAM_LOAD), k: K0, shape: LOAD.shape, scale: LOAD.scale };
}

/** Czasy ukończenia 2 000 graczy (min) przy k z tego stanu. */
export const times = (s: State): Float64Array => completion(s.u, N, s.k, RATE0);
/** Czasy doczytywania (s) przy kształcie i skali z tego stanu. */
export const loads = (s: State): Float64Array => gammaFrom(s.uL, s.shape, s.scale);

const krok = (id: StepId): string => fmtInt(stepNo(id));
const R = rateText(RATE0);
const K = fmtInt(K0);
const W = fmtInt(WINDOW);
const BW0 = SPAN0 / NB;
const minRange = (i: number): string => `${fmtFixed(BW0 * i, 2)}–${fmtFixed(BW0 * (i + 1), 2)} min`;

// ───────────────────────────── obraz ─────────────────────────────

const X_TITLE = 'czas ukończenia zadania (min)';
const Y_TITLE = 'liczba graczy';
const LOAD_X = 'czas doczytywania (s)';
const LOAD_Y = 'liczba doczytań';
const LEGEND_TL = 'kreska: interakcja · niebieski odcinek: przerwa · kółko: zadanie ukończone';

/** Chwile interakcji ROWS pierwszych graczy do końca osi. */
const rowsOf = (s: State, span: number): number[][] => Array.from({ length: ROWS }, (_, i) => eventTimes(s.u, i, RATE0, span));

function timeline(s: State, o: Partial<TimelineLook> = {}): TimelineLook {
  const span = spanErlang(s.k, RATE0);
  return { rows: rowsOf(s, span), k: s.k, span, until: span, ...o };
}

/** Przerwy gracza 1 po zaokrągleniu do pokazanych 0,01 min i ich suma z pokazanych liczb. */
function playerOne(s: State): { gaps: number[]; shown: number[]; total: number } {
  const gaps = gapsOfPlayer(s.u, 0, K0, RATE0);
  const shown = gaps.map((g) => round(g, 2));
  return { gaps, shown, total: round(shown.reduce((a, b) => a + b, 0), 2) };
}

function erlHist(s: State, o: Partial<HistLook> = {}): HistLook {
  const span = spanErlang(s.k, RATE0);
  const counts = binCounts(times(s), span / NB, NB);
  const curves: Curve[] = [{ key: 'erlang', n: N, pdf: (x) => erlangOf(s.k).pdf(x), color: 'ink' }];
  return { span, counts, curves, markers: [], top: histTop(counts, span, curves), xTitle: X_TITLE, yTitle: Y_TITLE, ...o };
}

const emptyHist = (span: number): HistLook => ({ span, counts: new Array<number>(NB).fill(0), markers: [], top: 10, xTitle: X_TITLE, yTitle: Y_TITLE });

const meanMarker = (s: State) => ({ key: 'srednia', value: s.k / RATE0, text: `średnia ${minText(s.k / RATE0)}`, row: 0 });

/** Ile graczy ma czas dłuższy niż x (z danych tego stanu). */
const beyondSpan = (s: State): number => countAbove(times(s), spanErlang(s.k, RATE0));

function loadHist(s: State, o: Partial<HistLook> = {}): HistLook {
  const span = spanGamma(s.shape, s.scale);
  const counts = binCounts(loads(s), span / NB, NB);
  const g = gammaOf(s.shape, s.scale);
  const curves: Curve[] = [{ key: 'gamma', n: loads(s).length, pdf: (x) => g.pdf(x), color: 'ink' }];
  return { span, counts, curves, markers: [], top: histTop(counts, span, curves), xTitle: LOAD_X, yTitle: LOAD_Y, item: doczytan, ...o };
}

/** Histogram reszty czekania po LOAD.wait s, przeskalowany do udziałów (do liczby wszystkich doczytań). */
export function residHeights(xs: Float64Array, span: number): { heights: number[]; m: number } {
  const m = countAbove(xs, LOAD.wait);
  const raw = binCounts(xs, span / NB, NB, LOAD.wait);
  return { heights: raw.map((c) => (m > 0 ? (c * xs.length) / m : 0)), m };
}

const SHIFT = LOAD.wait / (LOAD_SPAN / NB);

/** Krok 5 w chwili p ∈ [0, 1]: ogon pomarańczowy, kopie słupków jadą o LOAD.wait s w lewo i rosną do udziałów. */
function memHist(s: State, p: number): HistLook {
  const xs = loads(s);
  const counts = binCounts(xs, LOAD_SPAN / NB, NB);
  const { heights, m } = residHeights(xs, LOAD_SPAN);
  const scale = m > 0 ? xs.length / m : 1;
  const move = phaseOf(p, 0.2, 0.6);
  const grow = phaseOf(p, 0.6, 0.95);
  const fade = phaseOf(p, 0.6, 1);
  const moving = counts.slice(SHIFT).map((c, j) => ({ key: `r${j}`, bin: j + SHIFT - SHIFT * move, h: c * lerp(1, scale, grow), opacity: lerp(0.95, 0.35, fade) }));
  const h = loadHist(s, { orangeFrom: SHIFT, vline: { x: LOAD.wait, text: `po ${fmtInt(LOAD.wait)} s czekania`, opacity: phaseOf(p, 0, 0.2) }, moving, resid: { heights, opacity: fade } });
  return { ...h, top: histTop(counts, LOAD_SPAN, h.curves, heights) };
}

const lookCache = new WeakMap<State, Look>();
function look(s: State): Look {
  let l = lookCache.get(s);
  if (!l) lookCache.set(s, (l = buildLook(s)));
  return l;
}

const layoutOf = (s: State): Layout => (s.phase === 'gamma' || s.phase === 'pamiec' ? BIG_LAYOUT : STEP_LAYOUT);

function buildLook(s: State): Look {
  const span = spanErlang(s.k, RATE0);
  const bw = span / NB;
  const tail = Math.round(WINDOW / bw);
  switch (s.phase) {
    case 'pytanie':
      return { title: 'Warsztat: osie czasu graczy', legend: LEGEND_TL, caption: 'Puste osie czasu u góry i pusty histogram na dole. Zadanie jeszcze się nie zaczęło.', timeline: timeline(s, { until: -1 }), hist: emptyHist(SPAN0) };
    case 'maszyna': {
      const p = playerOne(s);
      return {
        title: `Gracz 1: czas zadania ${minText(p.total)}`,
        legend: LEGEND_TL,
        caption: 'Przerwy gracza 1 ułożone jedna za drugą: długość paska to czas ukończenia zadania.',
        timeline: timeline(s),
        bar: { gaps: p.gaps, lift: p.gaps.map(() => 1), text: `suma ${fmtInt(K0)} przerw gracza 1` },
        hist: emptyHist(SPAN0),
      };
    }
    case 'erlang': {
      const beyond = beyondSpan(s);
      return {
        title: `${graczy(N)}: czas ukończenia zadania`,
        legend: 'słupki: czasy ukończenia z danych · linia: rozkład Erlanga ze wzoru · kreska: średnia',
        counter: beyond > 0 ? `dłuższych niż oś: ${fmtInt(beyond)}` : undefined,
        caption: `Każdy gracz dokłada jeden czas ukończenia do histogramu; kółko na osi to chwila ${fmtInt(s.k)}. interakcji.`,
        timeline: timeline(s),
        hist: erlHist(s, { markers: [meanMarker(s)] }),
      };
    }
    case 'lustro': {
      const over = countAbove(times(s), WINDOW);
      return {
        title: `Okno ${W} min: rzędy z najwyżej ${fmtInt(K0 - 1)} interakcjami`,
        legend: `pas: okno ${W} min · pomarańczowe rzędy i słupki: ${K}. interakcja po ${W} min`,
        counter: `dłużej niż ${W} min: ${fmtInt(over)} z ${fmtInt(N)}`,
        caption: `Rząd świeci, gdy w oknie ${verbFor(K0 - 1, 'była', 'były', 'było')} najwyżej ${fmtCount(K0 - 1, 'interakcja', 'interakcje', 'interakcji')}, czyli ${K}. przyszła później niż po ${W} min.`,
        timeline: timeline(s, { win: WINDOW, winOn: 1 }),
        hist: erlHist(s, { orangeFrom: tail, vline: { x: WINDOW, text: `${W} min` } }),
      };
    }
    case 'gamma': {
      const beyond = countAbove(loads(s), spanGamma(s.shape, s.scale));
      return {
        title: 'Doczytywanie zasobów przy wejściu do Tunelu',
        legend: `słupki: ${fmtInt(LOAD.n)} doczytań o wybranym kształcie i skali · linia: ten rozkład ze wzoru`,
        counter: beyond > 0 ? `dłuższych niż oś: ${fmtInt(beyond)}` : undefined,
        caption: 'Kształt zmienia wygląd krzywej (szczyt w zerze, garb, prawie dzwon), skala tylko ją rozciąga.',
        timeline: null,
        hist: loadHist(s, { markers: [{ key: 'srednia', value: s.shape * s.scale, text: `średnia ${secText(s.shape * s.scale)}`, row: 0 }] }),
      };
    }
    case 'pamiec':
      return {
        title: `Po ${fmtInt(LOAD.wait)} s czekania: co zostaje`,
        legend: `pomarańczowe: dłuższe niż ${fmtInt(LOAD.wait)} s · przerywany obrys: reszta po odjęciu ${fmtInt(LOAD.wait)} s (udziały)`,
        caption: 'Obrys reszty jest węższy niż słupki: doczytywanie, które trwa już kilka sekund, kończy się szybciej.',
        timeline: null,
        hist: memHist(s, 1),
      };
    default: {
      const over = countAbove(times(s), WINDOW);
      const curves: Curve[] = [
        { key: 'erlang', n: N, pdf: (x) => erlangOf(s.k).pdf(x), color: 'ink' },
        { key: 'wykladniczy', n: N, pdf: (x) => EXP0.pdf(x), color: 'muted', dashed: true },
      ];
      const counts = binCounts(times(s), bw, NB);
      return {
        title: 'Odpowiedź: Erlang kontra wzór wykładniczy',
        legend: `linia: Erlang · przerywana: wykładniczy o tej samej średniej · pomarańczowe: ponad ${W} min`,
        counter: `ponad ${W} min: ${fmtInt(over)} z ${fmtInt(N)}`,
        caption: 'Przerywana krzywa leży za wysoko przy zerze i w ogonie, a za nisko w garbie.',
        timeline: timeline(s),
        hist: { ...erlHist(s, { orangeFrom: tail, vline: { x: WINDOW, text: `${W} min` }, markers: [{ key: 'mediana', value: MEDIAN0, text: `mediana ${minText(MEDIAN0)}`, row: 0 }, { ...meanMarker(s), row: 1 }] }), curves, top: histTop(counts, span, curves) },
      };
    }
  }
}

const view = (s: State): SceneSpec => sceneOf(look(s), layoutOf(s));

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: interakcje pojawiają się na osiach, potem przerwy gracza 1 zjeżdżają do paska. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  const until = phaseOf(t, 0, 0.6) * base.timeline!.span;
  const done: number[] = [];
  const lift: number[] = [];
  let c = 0;
  gapsOfPlayer(next.u, 0, K0, RATE0).forEach((g, j) => {
    c += g;
    if (c <= until) {
      done.push(g);
      lift.push(phaseOf(t, 0.62 + 0.06 * j, 0.8 + 0.06 * j));
    }
  });
  return sceneOf({ ...base, title: 'Gracz 1: przerwy układają się w pasek', timeline: { ...base.timeline!, until }, bar: done.length ? { gaps: done, lift, text: base.bar!.text } : null, caption: 'Interakcje przychodzą w losowych chwilach; zakończone przerwy gracza 1 zjeżdżają do paska.' }, layoutOf(next));
}

/** Krok 2: pasek znika, histogram rośnie, krzywa się pojawia. Skala pionowa stała (końcowa). */
function erlangFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  const q = phaseOf(t, 0.1, 0.9);
  const shown = Math.round(N * q * q);
  const h = base.hist!;
  const counts = binCounts(times(next).subarray(0, shown), h.span / NB, NB);
  const lift = 1 - phaseOf(t, 0, 0.15);
  const p = playerOne(next);
  const bar = next.k === K0 && lift > 0 ? { gaps: p.gaps, lift: p.gaps.map(() => lift), text: `suma ${fmtInt(K0)} przerw gracza 1` } : null;
  const curves = (h.curves ?? []).map((c) => ({ ...c, opacity: phaseOf(t, 0.5, 1) }));
  return sceneOf({ ...base, counter: `na histogramie: ${fmtCount(shown, 'gracz', 'gracze', 'graczy')}`, bar, hist: { ...h, counts, curves, markers: t > 0.9 ? h.markers : [] } }, layoutOf(next));
}

/** Krok 3: pas okna rośnie od zera do 4 min, potem świecą rzędy i słupki ogona. */
function mirrorFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  const win = WINDOW * phaseOf(t, 0, 0.5);
  const on = phaseOf(t, 0.5, 0.8);
  const h = base.hist!;
  return sceneOf({ ...base, timeline: { ...base.timeline!, win: Math.max(win, 0.001), winOn: on }, hist: { ...h, orangeFrom: t > 0.8 ? h.orangeFrom : null, vline: h.vline ? { ...h.vline, opacity: phaseOf(t, 0.4, 0.6) } : null } }, layoutOf(next));
}

/** Krok 5: ogon pomarańczowy, przesunięcie o LOAD.wait s w lewo, przeskalowanie do udziałów. */
function memFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  return sceneOf({ ...look(next), hist: memHist(next, t) }, layoutOf(next));
}

// ───────────────────────────── liczby kroków ─────────────────────────────

/** Czasy ukończenia graczy 1…ROWS (z puli, niezależnie od długości osi). */
function shownRows(s: State): { min: number; max: number } {
  const xs = Array.from(times(s).subarray(0, ROWS), (v) => round(v, 2));
  return { min: Math.min(...xs), max: Math.max(...xs) };
}

/** Ile z ROWS pokazanych rzędów ma w oknie najwyżej K0 − 1 interakcji (świecą). */
export function litRows(s: State): number {
  return Array.from(times(s).subarray(0, ROWS)).filter((v) => v > WINDOW).length;
}

/** Średnie dalsze czekanie po LOAD.wait s z POKAZANYCH liczb: suma nadwyżek (całkowita) / liczba doczytań dłuższych. */
export function restShown(s: State): { m: number; excess: number; mean: number; within: number } {
  const r = residual(gammaFrom(s.uL, LOAD.shape, LOAD.scale), LOAD.wait, LOAD.next);
  const excess = Math.round(r.excess);
  return { m: r.n, excess, mean: r.n > 0 ? excess / r.n : 0, within: r.within };
}

/** Składniki lustra z pokazanych 4 miejsc i ich suma (też 4 miejsca). */
export function mirrorShown(k: number, rate: number, t: number): { terms: number[]; sum: number } {
  const terms = mirrorTerms(k, rate, t);
  return { terms, sum: round(terms.reduce((a, b) => a + b, 0), 4) };
}

const rzedow = (n: number): string => fmtCount(n, 'rząd', 'rzędy', 'rzędów');

/** Krok „pamiec”: średnie dalsze czekanie przez lustro Poissona (bez całki). */
function leftFormulas(): LiveFormula[] {
  const lam = LOAD.wait / LOAD.scale;
  const ps = Array.from({ length: LOAD.shape }, (_, j) => round(poissonPmf(j, lam), 4));
  const tail = round(ps.reduce((a, b) => a + b, 0), 4);
  const top = round(ps.reduce((a, p, j) => a + (LOAD.shape - j) * p, 0), 4);
  const left = round((top / tail) * LOAD.scale, 2);
  const expr: LiveFormula['expr'] = [];
  ps.forEach((p, j) => {
    if (j > 0) expr.push('+');
    expr.push(term(`brakujące paczki przy ${fmtInt(j)} gotowych`, LOAD.shape - j, fmtInt(LOAD.shape - j)), '×', term(`szansa ${fmtCountCase(j, 'paczki', 'paczek')} w ${fmtInt(LOAD.wait)} s`, p, p4(p)));
  });
  const topTerm = (): ReturnType<typeof term> => term('suma: brakujące paczki × ich szansa', top, p4(top));
  return [
    {
      result: topTerm(),
      expr,
      note: `Liczbę paczek gotowych po ${fmtInt(LOAD.wait)} s daje Poisson ze średnią ${fmtInt(LOAD.wait)} / ${fmtFixed(LOAD.scale, 1)} = ${fmtFixed(lam, 2)} (lustro z kroku ${krok('lustro')}).`,
    },
    {
      result: term('średnie dalsze czekanie ze wzoru (s)', left, fmtFixed(left, 2)),
      expr: [topTerm(), '/', term(`szansa, że trwa dłużej niż ${fmtInt(LOAD.wait)} s`, tail, p4(tail)), '×', term('średni czas paczki (s)', LOAD.scale, fmtFixed(LOAD.scale, 1))],
      note: `Dzielenie przez ${p4(tail)} zostawia tylko doczytania trwające dłużej niż ${fmtInt(LOAD.wait)} s. Rozpoczęta paczka nie pamięta, ile już trwa, więc każda brakująca to średnio ${fmtFixed(LOAD.scale, 1)} s.`,
    },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

const predictMode: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MODE,
  title: 'najwyższy słupek histogramu',
  prompt: `Zadanie zalicza się po ${poInterakcjach(K0)}, a interakcje przychodzą średnio ${R} na minutę, niezależnie od siebie. Za chwilę wpuścimy ${graczy(N)}, a każdy z nich da jeden czas ukończenia.\n\n**Gdzie będzie najwyższy słupek histogramu czasów ukończenia?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'zero', text: 'tuż przy zerze' },
      { id: 'ok2', text: `ok. ${fmtNum(MODE0)} min` },
      { id: 'ok25', text: `ok. ${fmtNum(MEAN0, 1)} min` },
      { id: 'ok5', text: `ok. ${fmtInt(K0)} min` },
    ],
  },
  hints: [
    'Jedna przerwa jest najczęściej krótka. Ale zadanie to suma kilku przerw. Czy czas bliski zera wymaga jednej krótkiej przerwy, czy wszystkich naraz?',
    'Czas bliski zera zdarza się, gdy WSZYSTKIE przerwy są krótkie naraz. Czas długi — gdy kilka jest długich. Najwięcej graczy dostaje mieszankę krótszych i dłuższych przerw.',
    `Najczęstszy czas = (liczba interakcji − 1) / tempo = (${K} − 1) / ${R} = ${fmtNum(MODE0)} min. Średnia to ${K} / ${R} = ${fmtNum(MEAN0, 1)} min i leży nieco na prawo od szczytu, bo rzadkie długie zadania ciągną ją w górę.`,
  ],
  explanation: `Najwyższy słupek stoi ok. ${fmtNum(MODE0)} min, na lewo od średniej ${fmtNum(MEAN0, 1)} min. Czas bliski zera wymagałby ${fmtInt(K0)} krótkich przerw naraz — to rzadkie, choć każda przerwa z osobna jest najczęściej krótka.`,
  reveal(answer, state) {
    const s = state as State;
    const top = tallest(binCounts(completion(s.u, N, K0, RATE0), BW0, NB));
    const data = top.length === 1 ? `w tym losowaniu najwyższy słupek to ${minRange(top[0])}` : `w tym losowaniu najwyższe słupki (remis): ${top.map(minRange).join(', ')}`;
    const truthText = `ze wzoru najczęstszy czas to ok. ${fmtNum(MODE0)} min; ${data}`;
    if (answer === 'ok2') return { truthText, verdict: 'trafione', comment: `Trafione: szczyt leży przy (${K} − 1) / ${R} = ${fmtNum(MODE0)} min. W tym losowaniu słupki mogą się różnić o jeden koszyk, bo ${graczy(N)} to tylko próba.` };
    if (answer === 'ok25') return { truthText, verdict: 'blisko', comment: `${fmtNum(MEAN0, 1)} min to średnia, a nie najczęstszy czas. Rachunek jest bliski, bo garb jest skośny: długie zadania ciągną średnią na prawo od szczytu, który stoi przy ${fmtNum(MODE0)} min.` };
    if (answer === 'zero') return { truthText, verdict: 'daleko', comment: `Każda przerwa z osobna jest najczęściej krótka, ale zadanie to suma ${fmtInt(K0)} przerw. Czas bliski zera wymaga, by wszystkie były krótkie naraz — to rzadkie. Szczyt stoi przy ${fmtNum(MODE0)} min.` };
    return { truthText, verdict: 'daleko', comment: `${fmtInt(K0)} to liczba interakcji, nie minuty. Przy tempie ${R} na minutę jedna przerwa trwa średnio ${fmtFixed(1 / RATE0, 2)} min, więc cała suma — ok. ${fmtNum(MEAN0, 1)} min, a szczyt przy ${fmtNum(MODE0)} min.` };
  },
  samples: { correct: 'ok2', wrong: 'zero' },
};

const predictRest: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_REST,
  title: 'doczytywanie po kilku sekundach',
  prompt: `Doczytywanie zasobów przy wejściu do Tunelu to ${fmtCount(LOAD.shape, 'paczka', 'paczki', 'paczek')} po średnio ${fmtFixed(LOAD.scale, 1)} s. Trwa już ${fmtInt(LOAD.wait)} s i jeszcze się nie skończyło.\n\n**Jak ma się szansa, że skończy się w najbliższej sekundzie, do szansy z początku, gdy doczytywanie dopiero ruszyło?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'mniej', text: 'jest mniejsza niż na początku' },
      { id: 'tyle', text: 'jest taka sama jak na początku' },
      { id: 'wiecej', text: 'jest większa niż na początku' },
    ],
  },
  hints: [
    'Doczytywanie ma kilka etapów (paczek). Co znaczy, że minęło już kilka sekund — ile paczek zwykle jest wtedy za nami?',
    'Na początku trzeba pobrać wszystkie paczki, więc skończyć w pierwszej sekundzie jest trudno. Po kilku sekundach zwykle zostaje już ostatnia.',
    `Szansa końca w pierwszej sekundzie wynosi ${p3(LOAD_P0)}. Po ${fmtInt(LOAD.wait)} s czekania w następnej sekundzie wynosi ${p3(LOAD_P1)}: ${krotnie(LOAD_P1 / LOAD_P0)} więcej.`,
  ],
  explanation: `Szansa końca w najbliższej sekundzie rośnie z ${p3(LOAD_P0)} do ${p3(LOAD_P1)}. Przy kilku etapach czekanie „pamięta”: im dłużej trwa, tym bliżej końca. Brak pamięci z lekcji 3.10 miał tylko czas do jednego zdarzenia.`,
  reveal(answer, state) {
    const s = state as State;
    const r = restShown(s);
    const truthText = `ze wzoru ${p3(LOAD_P0)} na starcie i ${p3(LOAD_P1)} po ${fmtInt(LOAD.wait)} s; w tym losowaniu wśród ${fmtCountCase(r.m, 'doczytania', 'doczytań')} dłuższych niż ${fmtInt(LOAD.wait)} s skończyło się ${fmtInt(r.within)}`;
    const tail = ` Ze wzoru: ${p3(LOAD_P0)} na starcie, ${p3(LOAD_P1)} po ${fmtInt(LOAD.wait)} s czekania.`;
    if (answer === 'wiecej') return { truthText, verdict: 'trafione', comment: `Trafione: po kilku sekundach zwykle zostaje ostatnia paczka.${tail}` };
    if (answer === 'tyle') return { truthText, verdict: 'daleko', comment: `To brak pamięci z lekcji 3.10, który ma tylko czekanie na jedno zdarzenie. Tu są ${fmtInt(LOAD.shape)} etapy i minione sekundy coś znaczą: im dłużej trwa, tym bliżej końca.${tail}` };
    return { truthText, verdict: 'daleko', comment: `Odwrotnie: kto czeka już kilka sekund, ma za sobą część paczek, więc koniec jest bliżej, nie dalej.${tail}` };
  },
  samples: { correct: 'wiecej', wrong: 'tyle' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: pięć czekań po kolei',
    what: (s) => {
      const p = playerOne(s);
      const r = shownRows(s);
      return `Na osiach u góry pracuje ${graczy(ROWS)} z Warsztatu. Zadanie zalicza się po ${poInterakcjach(K0)} z obiektami. Interakcje (pomarańczowe kreski) przychodzą ze stałym [[tempo|tempem]] ${R} na minutę, każda niezależnie od poprzednich — to [[proces Poissona]] z lekcji 3.6, więc przerwa między kreskami ma [[rozkład wykładniczy]] z lekcji 3.10. Kreska numer ${K} w rzędzie dostaje kółko: zadanie ukończone.\n\nPrzerwy gracza 1 (niebieskie odcinki) odrywają się od osi i układają jedna za drugą w pasek. Jego długość to czas zadania tego gracza: ${minText(p.total)}. W tym losowaniu najszybszy z ${fmtInt(ROWS)} graczy skończył po ${minText(r.min)}, najwolniejszy po ${minText(r.max)}.`;
    },
    why: () => `Nikt nie dostaje „${K} razy typowej przerwy”: jeden gracz może trafić na same krótkie przerwy, inny na jedną bardzo długą. Czas zadania jest SUMĄ ${fmtInt(K0)} losowych przerw, więc sam jest losowy, a jego wygląd wynika z tego mechanizmu. Zobaczymy go na ${graczy(N)} w kroku ${krok('erlang')}.`,
    formulas: (s) => {
      const p = playerOne(s);
      const expr: Array<string | ReturnType<typeof term>> = [];
      p.shown.forEach((g, j) => {
        if (j > 0) expr.push('+');
        expr.push(term(`przerwa ${j + 1} (min)`, g, fmtFixed(g, 2), 'dane'));
      });
      return [{ result: term('czas zadania gracza 1 (min)', p.total, fmtFixed(p.total, 2), 'dane'), expr, note: 'czas zadania = przerwa 1 + przerwa 2 + … + ostatnia przerwa' }];
    },
    apply: (s) => ({ ...s, phase: 'maszyna', k: K0 }),
    animate: { duration: 10, frame: machineFrame, lead: `Puszczamy zadanie ${graczy(ROWS)}. Patrz, jak przerwy gracza 1 układają się w pasek.` },
  },
  {
    id: 'erlang',
    title: `${fmtInt(N)} graczy i garb`,
    predict: predictMode,
    what: (s) => {
      const mean = s.k / RATE0;
      const variance = s.k * (1 / RATE0) ** 2;
      const sd = Math.sqrt(variance);
      const d = summary(times(s));
      return `Wpuszczamy ${graczy(N)}. Każdy ma własną oś czasu, a na histogramie odkładamy jego czas ukończenia. Przerwy są wykładnicze, najczęściej krótkie, ale suma kilku przerw ma już garb: krótkie i długie przerwy się wyrównują. Ten kształt to [[rozkład Erlanga]] (Erlang distribution): rozkład czasu do k-tego zdarzenia, gdy zdarzenia przychodzą niezależnie ze stałym tempem; k to liczba interakcji do celu.\n\nśrednia = k / tempo = ${fmtInt(s.k)} / ${R} = ${fmtFixed(mean, 2)} min. Wariancje niezależnych przerw się dodają ([[wariancja sumy]], lekcja 2.10), więc wariancja = k × (1 / tempo)² = ${fmtInt(s.k)} × ${fmtFixed((1 / RATE0) ** 2, 2)} = ${fmtFixed(variance, 2)}, a odchylenie = pierwiastek z wariancji = ${fmtFixed(sd, 2)} min.\n\nSuwak „Liczba interakcji do celu (k)” przestawia całą krzywą: k = 1 to krzywa z lekcji 3.10, k = ${K} to garb, k = ${fmtInt(K_SLIDER.max)} to prawie dzwon (suma wielu składników, jak w lekcji 3.9). W tym losowaniu: średnia ${fmtFixed(d.mean, 2)} min, odchylenie ${fmtFixed(d.sd, 2)} min.`;
    },
    why: (s) => {
      const mean = s.k / RATE0;
      const sd = Math.sqrt(s.k) / RATE0;
      return `Średnia rośnie proporcjonalnie do k, a odchylenie tylko jak pierwiastek z k, więc stosunek odchylenia do średniej maleje: przy k = ${fmtInt(s.k)} wynosi ${fmtFixed(round(sd, 2) / round(mean, 2), 2)}. Więcej etapów daje względnie mniejszy rozrzut. W kroku ${krok('lustro')} zamieniamy pytanie „po jakim czasie” na pytanie „ile zdarzeń w oknie”.`;
    },
    formulas: (s) => {
      const mean = s.k / RATE0;
      const gap = 1 / RATE0;
      const sq = round(gap * gap, 2);
      const variance = round(s.k * sq, 2);
      const sd = round(Math.sqrt(variance), 2);
      const meanShown = round(mean, 2);
      const d = summary(times(s));
      const sum = round(d.sum, 1);
      return [
        { result: term('średni czas zadania (min)', meanShown, fmtFixed(mean, 2), 'srednia'), expr: [term('liczba interakcji do celu (k)', s.k, fmtInt(s.k)), '/', term('tempo (interakcji na minutę)', RATE0, R)] },
        { result: term('kwadrat średniej przerwy (min²)', sq, fmtFixed(sq, 2)), expr: [term('średnia przerwa (min)', gap, fmtFixed(gap, 2)), '×', term('średnia przerwa (min)', gap, fmtFixed(gap, 2))], note: 'średnia przerwa = 1 / tempo' },
        { result: term('wariancja czasu zadania (min²)', variance, fmtFixed(variance, 2)), expr: [term('liczba interakcji do celu (k)', s.k, fmtInt(s.k)), '×', term('kwadrat średniej przerwy (min²)', sq, fmtFixed(sq, 2))], note: 'wariancje niezależnych przerw się dodają' },
        { result: term('odchylenie czasu zadania (min)', sd, fmtFixed(sd, 2)), expr: ['pierwiastek z', term('wariancji czasu zadania (min²)', variance, fmtFixed(variance, 2))] },
        { result: term('odchylenie / średnia', round(sd / meanShown, 2), fmtFixed(sd / meanShown, 2)), expr: [term('odchylenie (min)', sd, fmtFixed(sd, 2)), '/', term('średni czas zadania (min)', meanShown, fmtFixed(mean, 2))], note: 'to samo co 1 / pierwiastek z k' },
        { result: term('średni czas w tym losowaniu (min)', round(sum / N, 2), fmtFixed(sum / N, 2), 'dane'), expr: [term('suma czasów ukończenia (min)', sum, fmtFixed(sum, 1), 'dane'), '/', term('liczba graczy', N, fmtInt(N))] },
      ];
    },
    controls: ['k'],
    apply: (s, env) => ({ ...s, phase: 'erlang', k: sliderK(env) }),
    animate: { duration: 7, frame: erlangFrame, lead: 'Wpuszczamy graczy jeden po drugim i odkładamy ich czasy na histogramie.' },
  },
  {
    id: 'lustro',
    title: 'Próg bez całek: lustro Poissona',
    what: (s) => {
      const m = mirrorShown(K0, RATE0, WINDOW);
      const lit = litRows(s);
      const over = countAbove(times(s), WINDOW);
      const exp = RATE0 * WINDOW;
      const lead = lit === 0 ? `żaden z pokazanych ${fmtInt(ROWS)} rzędów nie świeci` : `${verbFor(lit, 'świeci', 'świecą', 'świeci')} ${rzedow(lit)} z ${fmtInt(ROWS)}`;
      const few = `${verbFor(K0 - 1, 'była', 'były', 'było')} najwyżej ${fmtCount(K0 - 1, 'interakcja', 'interakcje', 'interakcji')}`;
      return `Próg zamieniamy na pytanie o liczbę zdarzeń. Na osiach zaznaczamy okno ${W} min (pas). Zadanie trwa dłużej niż ${W} min dokładnie wtedy, gdy w tym oknie ${few}: ${K}. jeszcze nie przyszła. Takie rzędy świecą na pomarańczowo, a ich gracze na histogramie (czasy powyżej ${W} min) też.\n\nszansa, że ${K}. interakcja przyjdzie później niż po ${W} min = szansa, że w ${W} min ${few}.\n\nW oknie oczekujemy tempo × okno = ${R} × ${W} = ${fmtInt(exp)} interakcji, więc liczymy z [[rozkład Poissona|rozkładu Poissona]] (lekcja 3.5) ze średnią ${fmtInt(exp)}, dla 0, 1, 2, 3 i ${fmtInt(K0 - 1)} interakcji:\n\n${m.terms.map((v) => p4(v)).join(' + ')} = ${p4(m.sum)}.\n\nW tym losowaniu: ${lead}; na histogramie ${fmtInt(over)} z ${fmtInt(N)} graczy ma czas dłuższy niż ${W} min.`;
    },
    why: () => `Dwa pytania — „ile zdarzeń w oknie” i „kiedy k-te zdarzenie” — to jeden rachunek: odpowiedź na pierwsze daje odpowiedź na drugie bez całkowania krzywej. W kroku ${krok('odpowiedz')} użyjemy tego do odpowiedzi na pytanie lekcji, a najpierw poznamy rodzinę, w której liczba etapów nie musi być całkowita.`,
    formulas: (s) => {
      const m = mirrorShown(K0, RATE0, WINDOW);
      const over = countAbove(times(s), WINDOW);
      const exp = RATE0 * WINDOW;
      const expr: Array<string | ReturnType<typeof term>> = [];
      m.terms.forEach((v, j) => {
        if (j > 0) expr.push('+');
        expr.push(term(`szansa dokładnie ${fmtInt(j)} interakcji w oknie`, v, p4(v), 'ogon'));
      });
      return [
        { result: term('średnia liczba interakcji w oknie', exp, fmtInt(exp)), expr: [term('tempo (interakcji na minutę)', RATE0, R), '×', term('okno (min)', WINDOW, W)] },
        { result: term(`szansa, że ${K}. interakcja przyjdzie po ${W} min`, m.sum, p4(m.sum), 'ogon'), expr, note: `szansa Poissona ze średnią ${fmtInt(exp)}, dla 0 do ${fmtInt(K0 - 1)} interakcji` },
        { result: term(`odsetek graczy z czasem dłuższym niż ${W} min w tym losowaniu`, round(over / N, 4), p4(over / N), 'dane'), expr: [term(`gracze z czasem dłuższym niż ${W} min`, over, fmtInt(over), 'dane'), '/', term('liczba graczy', N, fmtInt(N))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'lustro', k: K0 }),
    animate: { duration: 6, frame: mirrorFrame, lead: `Zaznaczamy okno ${W} min i patrzymy, które rzędy mają w nim mało interakcji.` },
  },
  {
    id: 'gamma',
    title: 'Gamma: kształt nie musi być całkowity',
    what: (s) => {
      const d = summary(loads(s));
      const sd1 = Math.sqrt(s.shape);
      const sdShown = round(sd1, 3);
      const mean = round(s.shape * s.scale, 2);
      const sd = round(sdShown * s.scale, 2);
      const kind = s.shape < 1 ? `Kształt ${fmtFixed(s.shape, 1)} jest mniejszy niż 1: najwyższe słupki stoją przy zerze, a krzywa jest tam wyższa niż w rozkładzie wykładniczym o tej samej średniej.` : s.shape === 1 ? 'Kształt 1 to dokładnie rozkład wykładniczy z lekcji 3.10.' : `Kształt ${fmtFixed(s.shape, 1)} jest większy niż 1: krzywa ma garb.`;
      return `Zmieniamy przykład: doczytywanie zasobów przy wejściu do Tunelu. Gra pobiera ${fmtCount(LOAD.shape, 'paczkę', 'paczki', 'paczek')}, każda trwa średnio ${fmtFixed(LOAD.scale, 1)} s, niezależnie od pozostałych. To znów suma etapów, ale w danych liczby etapów zwykle nie znamy. Dlatego używamy [[rozkład gamma|rozkładu gamma]] (gamma distribution): to rozkład Erlanga, w którym liczba etapów może być niecałkowita. Ma dwa pokrętła: [[parametr kształtu]] (shape parameter) zmienia sam wygląd krzywej, a [[parametr skali]] (scale parameter) tylko rozciąga ją wzdłuż osi; tu to średni czas jednego etapu, czyli 1 / tempo.\n\nśrednia = kształt × skala = ${fmtFixed(s.shape, 1)} × ${fmtFixed(s.scale, 2)} = ${fmtFixed(mean, 2)} s, a odchylenie = pierwiastek z kształtu × skala = ${fmtFixed(sdShown, 3)} × ${fmtFixed(s.scale, 2)} = ${fmtFixed(sd, 2)} s.\n\nSuwaki kształtu (od ${fmtFixed(SHAPE_SLIDER.min, 1)} do ${fmtInt(SHAPE_SLIDER.max)}) i skali (od ${fmtFixed(SCALE_SLIDER.min, 2)} do ${fmtInt(SCALE_SLIDER.max)} s) przestawiają dane i krzywą. Poniżej 1 szczyt jest w zerze, przy 1 mamy wykładniczy, powyżej 1 garb. ${kind} W tym losowaniu: średnia ${fmtFixed(d.mean, 2)} s, odchylenie ${fmtFixed(d.sd, 2)} s.`;
    },
    why: () => `Gamma to rodzina do dopasowania danych, które „mają etapy”, choć ich liczby nie znamy: dwa pokrętła ustawiają średnią i rozrzut. Odwracając dwa wzory na średnią i odchylenie, kształt i skalę odczytujemy wprost z danych (sprawdź to w zadaniu z dopasowaniem). Krok ${krok('pamiec')} sprawdza, co przy kilku etapach dzieje się z „pamięcią” czekania.`,
    formulas: (s) => {
      const d = summary(loads(s));
      const sdRoot = round(Math.sqrt(s.shape), 3);
      const mean = round(s.shape * s.scale, 2);
      const sum = round(d.sum, 1);
      const m = round(d.mean, 2);
      const sd = round(d.sd, 2);
      const ratio = sd > 0 ? round(m / sd, 2) : 0;
      const fitShape = round(ratio * ratio, 2);
      const fitScale = m > 0 ? round((sd * sd) / m, 2) : 0;
      return [
        { result: term('średnia (s)', mean, fmtFixed(mean, 2), 'srednia'), expr: [term('kształt', s.shape, fmtFixed(s.shape, 1)), '×', term('skala (s)', s.scale, fmtFixed(s.scale, 2))] },
        { result: term('odchylenie (s)', round(sdRoot * s.scale, 2), fmtFixed(sdRoot * s.scale, 2)), expr: [term('pierwiastek z kształtu', sdRoot, fmtFixed(sdRoot, 3)), '×', term('skala (s)', s.scale, fmtFixed(s.scale, 2))] },
        { result: term('średnia z danych (s)', round(sum / s.uL.length, 2), fmtFixed(sum / s.uL.length, 2), 'dane'), expr: [term('suma czasów doczytywania (s)', sum, fmtFixed(sum, 1), 'dane'), '/', term('liczba doczytań', s.uL.length, fmtInt(s.uL.length))] },
        { result: term('iloraz średnia / odchylenie', ratio, fmtFixed(ratio, 2)), expr: [term('średnia z danych (s)', m, fmtFixed(m, 2), 'dane'), '/', term('odchylenie z danych (s)', sd, fmtFixed(sd, 2), 'dane')], note: 'odchylenie z danych liczone przez liczbę doczytań' },
        { result: term('kształt z danych', fitShape, fmtFixed(fitShape, 2)), expr: [term('iloraz', ratio, fmtFixed(ratio, 2)), '×', term('iloraz', ratio, fmtFixed(ratio, 2))], note: 'odwrócenie wzoru: kształt = (średnia / odchylenie)²' },
        { result: term('skala z danych (s)', fitScale, fmtFixed(fitScale, 2)), expr: [term('odchylenie z danych (s)', sd, fmtFixed(sd, 2), 'dane'), '×', term('odchylenie z danych (s)', sd, fmtFixed(sd, 2), 'dane'), '/', term('średnia z danych (s)', m, fmtFixed(m, 2), 'dane')], note: 'odwrócenie wzoru: skala = odchylenie² / średnia' },
      ];
    },
    controls: ['ksztalt', 'skala'],
    apply: (s, env) => ({ ...s, phase: 'gamma', k: K0, shape: sliderShape(env), scale: sliderScale(env) }),
  },
  {
    id: 'pamiec',
    title: 'Pamięć sumy czekań',
    predict: predictRest,
    what: (s) => {
      const r = restShown(s);
      const mean = LOAD.shape * LOAD.scale;
      return `Wracamy do doczytywania przy wejściu do Tunelu: ${fmtCount(LOAD.shape, 'paczka', 'paczki', 'paczek')} po średnio ${fmtFixed(LOAD.scale, 1)} s. Ten sam pokaz co w lekcji 3.10: zostawiamy tylko doczytania dłuższe niż ${fmtInt(LOAD.wait)} s (pomarańczowe; w tym losowaniu ${fmtCount(r.m, 'doczytanie', 'doczytania', 'doczytań')} z ${fmtInt(LOAD.n)}) i odejmujemy od każdego ${fmtInt(LOAD.wait)} s: zostaje to, ile jeszcze trzeba było czekać. Histogram reszty przesuwamy do zera i przeskalowujemy do udziałów, bo takich doczytań jest ${krotnie(LOAD.n / Math.max(1, r.m))} mniej.\n\nPrzerywany obrys jest węższy niż pierwotne słupki. Średnio zostaje ${fmtInt(r.excess)} / ${fmtInt(r.m)} = ${fmtFixed(r.mean, 2)} s, a od początku doczytywanie trwa średnio ${fmtFixed(mean, 2)} s. Szansa, że skończy się w najbliższej sekundzie: ${p3(LOAD_P0)} na starcie i ${p3(LOAD_P1)} po ${fmtInt(LOAD.wait)} s czekania (ze wzoru).`;
    },
    why: () => `Brak pamięci z lekcji 3.10 ma tylko kształt 1, czyli czekanie na jedno zdarzenie. Im więcej etapów za nami, tym bliżej końca: kto czeka już ${fmtInt(LOAD.wait)} s, ma za sobą najczęściej ${fmtInt(LOAD.shape - 1)} z ${fmtInt(LOAD.shape)} paczek i kończy znacznie szybciej niż ktoś, kto dopiero ruszył. W kroku ${krok('odpowiedz')} wracamy do pytania lekcji.`,
    formulas: (s) => {
      const r = restShown(s);
      const a = round(gammaOf(LOAD.shape, LOAD.scale).cdf(LOAD.wait + LOAD.next), 4);
      const b = round(gammaOf(LOAD.shape, LOAD.scale).cdf(LOAD.wait), 4);
      const c = round(gammaOf(LOAD.shape, LOAD.scale).sf(LOAD.wait), 4);
      const e = round((a - b) / c, 3);
      return [
        { result: term(`średnie dalsze czekanie po ${fmtInt(LOAD.wait)} s w tym losowaniu (s)`, round(r.mean, 2), fmtFixed(r.mean, 2), 'reszta'), expr: [term(`suma nadwyżek ponad ${fmtInt(LOAD.wait)} s (s)`, r.excess, fmtInt(r.excess), 'reszta'), '/', term(`doczytania dłuższe niż ${fmtInt(LOAD.wait)} s`, r.m, fmtInt(r.m), 'ogon')] },
        {
          result: term(`szansa końca w ${fmtInt(LOAD.wait)}–${fmtInt(LOAD.wait + LOAD.next)} s, gdy trwa już ${fmtInt(LOAD.wait)} s`, e, p3(e), 'reszta'),
          expr: ['(', term(`szansa końca do ${fmtInt(LOAD.wait + LOAD.next)} s`, a, p4(a)), '−', term(`szansa końca do ${fmtInt(LOAD.wait)} s`, b, p4(b)), ')', '/', term(`szansa, że trwa dłużej niż ${fmtInt(LOAD.wait)} s`, c, p4(c))],
          note: `Na starcie ta sama szansa (koniec w pierwszej sekundzie) wynosi tylko ${p3(LOAD_P0)}.`,
        },
        ...leftFormulas(),
      ];
    },
    apply: (s) => ({ ...s, phase: 'pamiec', k: K0, shape: LOAD.shape, scale: LOAD.scale }),
    animate: { duration: 7, frame: memFrame, lead: `Odcinamy doczytania krótsze niż ${fmtInt(LOAD.wait)} s, a resztę przesuwamy o ${fmtInt(LOAD.wait)} s w lewo.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź, gdzie i pokrewne',
    what: (s) => {
      const over = countAbove(times(s), WINDOW);
      const e1 = 1 - EXP0.sf(1);
      const p1 = mirrorShown(K0, RATE0, 1);
      return `Odpowiedź na pytanie lekcji, z rozkładu Erlanga (${fmtInt(K0)} interakcji, tempo ${R} na minutę). Średni czas zadania to ${K} / ${R} = ${fmtFixed(MEAN0, 2)} min. Połowa graczy kończy w ciągu ${minText(MEDIAN0)} (mediana), 90% w ciągu ${minText(P90_0)}, więc ponad ${W} min potrzebuje ok. ${fmtPct(round(P_WIN, 2))} graczy (dokładnie ${p4(mirrorShown(K0, RATE0, WINDOW).sum)}). W tym losowaniu: ${fmtInt(over)} z ${fmtInt(N)}. Mediany i percentyla nie policzymy na kartce, liczy je komputer (zakładka Ściąga).\n\nWzór wykładniczy ze średnią ${fmtFixed(MEAN0, 2)} min dałby ponad ${W} min: ${p3(P_EXP)} (ok. ${fmtPct(P_EXP)}), a poniżej minuty: ${p3(e1)} (ok. ${fmtPct(e1)}). Naprawdę poniżej minuty kończy tylko ułamek ${p4(round(1 - p1.sum, 4))} graczy, czyli ok. ${fmtPct(round(1 - p1.sum, 2))}. Zły kształt na obu końcach: za dużo bardzo krótkich i za dużo bardzo długich.\n\nGdzie w telemetrii: czas do k-tego błędu (alarm po ${K} błędach), do odznaki za ${fmtInt(Z1.k)} teleporty, czasy wieloetapowe (doczytywanie, kolejka do Areny), suma czasów kilku etapów. Pokrewne: wykładniczy (k = 1, lekcja 3.10), [[rozkład ujemny dwumianowy]] (to samo w sesjach zamiast minut, lekcja 3.3), Poissona (lustro, lekcja 3.5), chi-kwadrat (gamma o skali 2, lekcja 3.16), log-normalny i Weibulla (podobne garby z innego mechanizmu, lekcje 3.12 i 3.14).`;
    },
    why: () => `Ile średnio trwa zadanie, ile graczy przekracza ${W} min i dlaczego nie wystarczy wzór wykładniczy: liczba etapów (${K}) decyduje o garbie, a „czekamy na zdarzenie” opisuje tylko pierwszy etap. Zadania poniżej sprawdzą rachunek lustra i dopasowanie kształtu.`,
    formulas: () => {
      const e4 = round(P_EXP, 3);
      const e1 = round(EXP0.sf(1), 3);
      const p1 = mirrorShown(K0, RATE0, 1);
      return [
        { result: term(`szansa ponad ${W} min (wykładniczy)`, e4, p3(e4), 'porownanie'), expr: ['e do potęgi (', term(`minus próg (min)`, -WINDOW, `−${W}`), '/', term('średnia (min)', MEAN0, fmtFixed(MEAN0, 2), 'srednia'), ')'], note: 'Liczbę e do potęgi bierzemy z kalkulatora (przycisk eˣ).' },
        { result: term('szansa poniżej 1 min (wykładniczy)', round(1 - e1, 3), p3(1 - e1), 'porownanie'), expr: ['1', '−', term('szansa dłużej niż 1 min (wykładniczy)', e1, p3(e1), 'porownanie')] },
        { result: term('szansa poniżej 1 min (Erlang)', round(1 - p1.sum, 4), p4(1 - p1.sum), 'wzor'), expr: ['1', '−', term(`szansa najwyżej ${fmtInt(K0 - 1)} interakcji w minucie`, p1.sum, p4(p1.sum), 'wzor')], note: `Poisson ze średnią ${R} × 1 = ${R}; „poniżej 1 min” to co najmniej ${K} interakcji w minucie.` },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', k: K0 }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.11: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.11',
  title: 'Pięć interakcji do celu — ile to potrwa?',
  part: 3,
  level: 'pogłębienie',
  requires: ['3.10'],
  defaultSeed: DEFAULT_SEED,
  question: `Zadanie w Warsztacie zalicza się po ${poInterakcjach(K0)} z obiektami. Interakcje przychodzą średnio ${R} na minutę, niezależnie od siebie. Ile średnio trwa zadanie, jaki odsetek graczy potrzebuje na nie ponad ${W} minut i czy wystarczy wzór wykładniczy o tej samej średniej, „bo czekamy na zdarzenie”?`,
  params: [
    { id: 'k', label: 'Liczba interakcji do celu (k)', kind: 'slider', default: K0, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v) => fmtInt(v) },
    { id: 'ksztalt', label: 'Kształt', kind: 'slider', default: LOAD.shape, min: SHAPE_SLIDER.min, max: SHAPE_SLIDER.max, step: SHAPE_SLIDER.step, format: (v) => fmtFixed(v, 1) },
    { id: 'skala', label: 'Skala (s)', kind: 'slider', default: LOAD.scale, min: SCALE_SLIDER.min, max: SCALE_SLIDER.max, step: SCALE_SLIDER.step, format: (v) => `${fmtFixed(v, 2)} s` },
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
