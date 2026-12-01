/**
 * Lekcja 3.15 — budowa obrazów. Scena płaska (ortho): wykres krzywej beta z osią x „prawdziwy odsetek przycięć" 0–100%.
 * Układ głównej sceny (kroki): góra — taśma 20 sesji Tarasu z licznikami a i b; środek — wykres; nad wykresem rzędy podpisów znaczników.
 * Kolory: pomarańczowy = przycięcie i prawy ogon (powyżej progu), niebieski = dane i gładkie sesje, `ink` = krzywa (model),
 * `accent` = średnia i próg, `muted` przerywany = odsetek z danych, `blueSoft` / `orangeSoft` = pole na lewo / na prawo od progu.
 * Wszystkie sceny mają ten sam zestaw aktorów (puste listy, gdy czegoś nie ma), więc animacje nie migają.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, LiveFormula, SceneSpec } from '../../engine/types';
import {
  BINS, COLUMNS, CURVE_POINTS, HITS, ORDER, SESSIONS, SMOOTH, THRESHOLD, A0, B0,
  type Machine, barDensity, columnY, curveY, hitsFor, summary,
} from './model';

export const F3 = (x: number): string => fmtFixed(x, 3);
export const PCT1 = (x: number): string => fmtPct(x, 1);

// ───────────────────────────── układ ─────────────────────────────

const camOf = (viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight, viewWidth: 22 });
export interface Layout {
  cam: CameraSpec;
  y0: number; // dół wykresu
  y1: number; // góra wykresu
  counterY: number; // wiersz liczników a i b
  tapeY: number; // taśma sesji
  titleY: number; // podpis nad taśmą
}
export const LAY_MAIN: Layout = { cam: camOf(20.3), y0: -7.5, y1: 4.0, counterY: 6.9, tapeY: 8.05, titleY: 9.2 };
export const LAY_SAND: Layout = { cam: camOf(20.3), y0: -7.5, y1: 6.2, counterY: 9, tapeY: 9, titleY: 9 };
export const LAY_TRAP: Layout = { cam: camOf(14.9), y0: -4.6, y1: 2.4, counterY: 9, tapeY: 9, titleY: 9 };
export const LAY_TASK: Layout = { cam: camOf(16.6), y0: -5.6, y1: 2.6, counterY: 5.3, tapeY: 6.4, titleY: 7.4 };
export const X0 = -7.8;
export const X1 = 9.8;
const ROW0 = 0.55; // wysokość pierwszego rzędu podpisów nad wykresem
const ROW_STEP = 0.72;
const TAPE_PITCH = (X1 - X0) / SESSIONS;

const YMAX_STEPS = [3, 6, 9, 12, 15, 20, 30, 40, 60, 100];
/** Najmniejsza „okrągła" wysokość osi, na której mieści się szczyt z zapasem. */
export function yMaxFor(peak: number): number {
  const need = peak * 1.12;
  return YMAX_STEPS.find((v) => v >= need) ?? Math.ceil(need / 100) * 100;
}
const countMax = (m: Machine): number => Math.max(100, Math.ceil((Math.max(...m.kept) * 1.15) / 100) * 100);
const COUNT_FULL = 2500;

// ───────────────────────────── wykres ─────────────────────────────

export interface Mark {
  key: string;
  x: number;
  color: Color;
  text: string;
  row: 0 | 1 | 2;
  dashed?: boolean;
  width?: number;
  tag?: string;
  labelX?: number; // gdzie stoi podpis (domyślnie przy kresce)
}
export interface Extra {
  key: string;
  a: number;
  b: number;
  color: Color;
  width?: number;
  opacity?: number;
  dashed?: boolean;
}
export interface ChartOpts {
  lay: Layout;
  yMax: number;
  yTitle: string;
  caption: string;
  bars?: { heights: number[]; colors: Color[]; ghost?: number[]; ghostColor?: Color; opacity?: number };
  curve?: { a: number; b: number };
  traces?: Array<{ a: number; b: number }>;
  fill?: { a: number; b: number; thr: number };
  extras?: Extra[];
  marks?: Mark[];
  tape?: { seq: readonly number[]; lit: number };
  tapeTitle?: string;
  counters?: { hits: number; smooth: number };
  note?: string;
  legend?: Array<{ text: string; color: Color }>;
}

/** Podpisy liczników: a = 1 + przycięcia, b = 1 + sesje gładkie (z podstawionymi liczbami). */
export const counterA = (hits: number): string => `a = 1 + przycięcia = 1 + ${fmtInt(hits)} = ${fmtInt(1 + hits)}`;
export const counterB = (smooth: number): string => `b = 1 + sesje gładkie = 1 + ${fmtInt(smooth)} = ${fmtInt(1 + smooth)}`;

export function chart(o: ChartOpts): SceneSpec {
  const { lay, yMax } = o;
  const W = X1 - X0;
  const H = lay.y1 - lay.y0;
  const xAt = (p: number): number => X0 + p * W;
  const yAt = (v: number): number => lay.y0 + Math.min(1, Math.max(0, v / yMax)) * H;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [X0, lay.y0, 0], to: [X1, lay.y0, 0], ticks: axisTicks([0, 1], 5, (v) => fmtPct(v)), tickDir: [0, -1, 0], title: 'prawdziwy odsetek przycięć' },
    { kind: 'axis', id: 'os-y', from: [X0, lay.y0, 0], to: [X0, lay.y1, 0], ticks: axisTicks([0, yMax], 3, fmtInt), tickDir: [-1, 0, 0], title: o.yTitle, grid: { dir: [1, 0, 0], length: W } },
  ];

  // taśma sesji
  const tape: BlockItem[] = [];
  if (o.tape) {
    o.tape.seq.forEach((v, i) => {
      const lit = i < o.tape!.lit;
      tape.push({
        key: `t${i}`, pos: [X0 + (i + 0.5) * TAPE_PITCH, lay.tapeY, 0], size: [TAPE_PITCH * 0.82, 0.7, 0.2],
        color: !lit ? 'muted' : v ? 'orange' : 'blue', opacity: lit ? 1 : 0.3, tags: [!lit ? 'sesja' : v ? 'przyciecie' : 'gladka'],
        info: `sesja ${i + 1}: ${v ? 'przycięcie' : 'gładko'}`,
      });
    });
  }
  actors.push({ kind: 'blocks', id: 'tasma', shape: 'box', items: tape });

  // histogram światów (słupki szerokości 1 / BINS, w osobnej warstwie rejestr odrzuconych)
  const bars: BlockItem[] = [];
  if (o.bars) {
    const bw = (W / BINS) * 0.9;
    const op = o.bars.opacity ?? 1;
    o.bars.heights.forEach((v, i) => {
      const h = yAt(v) - lay.y0;
      bars.push({ key: `s${i}`, pos: [xAt((i + 0.5) / BINS), lay.y0 + h / 2, 0], size: [bw, h, 0.2], color: o.bars!.colors[i], opacity: op, tags: ['swiaty'] });
      const g = o.bars!.ghost?.[i] ?? 0;
      if (g > 0) {
        const top = yAt(v + g) - lay.y0;
        bars.push({ key: `r${i}`, pos: [xAt((i + 0.5) / BINS), lay.y0 + h + (top - h) / 2, 0], size: [bw, top - h, 0.2], color: o.bars!.ghostColor ?? 'muted', opacity: op, tags: ['odrzucone'] });
      }
    });
  }
  actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items: bars });

  // pole pod krzywą: na lewo od progu blueSoft, na prawo orangeSoft
  const cols: BlockItem[] = [];
  if (o.fill) {
    const ys = columnY(o.fill.a, o.fill.b);
    const cw = W / COLUMNS;
    ys.forEach((v, i) => {
      const h = yAt(v) - lay.y0;
      cols.push({ key: `p${i}`, pos: [xAt((i + 0.5) / COLUMNS), lay.y0 + h / 2, -0.1], size: [cw, h, 0.05], color: (i + 0.5) / COLUMNS < o.fill!.thr ? 'blueSoft' : 'orangeSoft', opacity: 0.9, tags: ['pole'] });
    });
  }
  actors.push({ kind: 'blocks', id: 'pole', shape: 'box', items: cols });

  // linie: ślady, krzywa, dodatkowe krzywe, znaczniki
  const series: LineSeries[] = [];
  const line = (key: string, a: number, b: number, color: Color, width: number, opacity = 1, dashed = false): void => {
    series.push({ key, points: curveY(a, b).map((v, i) => [xAt(i / (CURVE_POINTS - 1)), yAt(v), 0.3]), color, width, opacity, dashed });
  };
  (o.traces ?? []).forEach((t, k) => line(`slad${k}`, t.a, t.b, 'ink', 1, 0.22));
  for (const e of o.extras ?? []) line(e.key, e.a, e.b, e.color, e.width ?? 3, e.opacity ?? 1, e.dashed ?? false);
  if (o.curve) line('krzywa', o.curve.a, o.curve.b, 'ink', 3);
  for (const m of o.marks ?? []) {
    series.push({ key: `z-${m.key}`, points: [[xAt(m.x), lay.y0, 0.2], [xAt(m.x), lay.y1, 0.2]], color: m.color, width: m.width ?? 2, dashed: m.dashed ?? false, tags: m.tag ? [m.tag] : undefined });
  }
  actors.push({ kind: 'lines', id: 'linie', series });

  // podpisy
  const labels: LabelItem[] = [];
  for (const m of o.marks ?? []) {
    const lx = Math.min(1, Math.max(0.125, m.labelX ?? m.x));
    labels.push({ key: `z-${m.key}`, pos: [xAt(lx), lay.y1 + ROW0 + m.row * ROW_STEP, 0.3], text: m.text, style: 'normal', color: m.color, anchor: lx < 0.6 ? 'left' : 'right', tags: m.tag ? [m.tag] : undefined });
  }
  if (o.tapeTitle) labels.push({ key: 'tytul-tasmy', pos: [X0, lay.titleY, 0], text: o.tapeTitle, style: 'title', anchor: 'left', keepLit: true });
  if (o.counters) {
    labels.push({ key: 'licznik-a', pos: [X0, lay.counterY, 0], text: counterA(o.counters.hits), style: 'normal', color: 'orange', anchor: 'left', tags: ['przyciecie'] });
    labels.push({ key: 'licznik-b', pos: [X1, lay.counterY, 0], text: counterB(o.counters.smooth), style: 'normal', color: 'blue', anchor: 'right', tags: ['gladka'] });
  }
  (o.legend ?? []).forEach((l, i) => labels.push({ key: `legenda${i}`, pos: [X1, lay.y1 - 0.45 - i * 0.68, 0.3], text: l.text, style: 'normal', color: l.color, anchor: 'right' }));
  if (o.note) labels.push({ key: 'uwaga', pos: [X1, lay.y1 - 0.45, 0.3], text: o.note, style: 'muted', anchor: 'right' });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });

  return { camera: lay.cam, actors, caption: o.caption };
}

// ───────────────────────────── znaczniki wspólne ─────────────────────────────

export const thrMark = (thr: number, text?: string, row: 0 | 1 | 2 = 2): Mark => ({ key: 'prog', x: thr, color: 'accent', text: text ?? `próg ${fmtPct(thr)}`, row, dashed: true, tag: 'prog' });
export const meanMark = (mean: number, row: 0 | 1 | 2 = 0): Mark => ({ key: 'srednia', x: mean, color: 'accent', text: `średnia ${F3(mean)}`, row, width: 3, tag: 'srednia' });
export const dataMark = (share: number, text: string, row: 0 | 1 | 2 = 1): Mark => ({ key: 'dane', x: share, color: 'muted', text, row, dashed: true, tag: 'dane' });

const TAPE_ALL = { seq: ORDER, lit: SESSIONS };
const TAPE_TITLE = 'Sesje Tarasu: pomarańczowa = przycięcie, niebieska = gładko';
const yTitleCurve = 'wysokość krzywej';

// ───────────────────────────── obrazy kroków ─────────────────────────────

/** Krok 1 w chwili t (m = null albo t = 0: przed maszyną; t = 1: po maszynie). */
export function machineScene(m: Machine | null, t: number): SceneSpec {
  const base = { lay: LAY_MAIN, yTitle: 'liczba światów', tape: TAPE_ALL, tapeTitle: TAPE_TITLE, marks: [thrMark(THRESHOLD)] };
  const caption = `Taras po przebudowie: ${fmtInt(SESSIONS)} sesji, w ${fmtInt(HITS)} było przycięcie.`;
  if (!m || t <= 0) return chart({ ...base, yMax: COUNT_FULL, caption });
  const appear = phase(t, 0, 0.12);
  const reject = phase(t, 0.22, 0.6);
  const zoom = phase(t, 0.6, 1);
  const yMax = lerp(COUNT_FULL, countMax(m), zoom);
  const ghost = m.all.map((v, i) => (v - m.kept[i]) * (1 - reject));
  return chart({
    ...base, yMax,
    bars: { heights: m.kept, colors: m.kept.map(() => 'blue' as Color), ghost: reject >= 1 ? undefined : ghost, ghostColor: t < 0.22 ? 'blue' : 'muted', opacity: appear },
    caption: t >= 1
      ? `Histogram światów, w których były dokładnie ${fmtInt(HITS)} przycięcia: oś pozioma to prawdziwy odsetek w tym świecie.`
      : 'Szare słupki: światy z innym wynikiem niż nasz. Odpadają.',
  });
}

/** Krok 2: histogram zachowanych światów (gęstość) i krzywa beta; słupki na prawo od progu pomarańczowe. */
export function shapeScene(m: Machine): SceneSpec {
  const dens = barDensity(m);
  const s = summary(A0, B0);
  return chart({
    lay: LAY_MAIN, yMax: yMaxFor(Math.max(s.peak, ...dens)), yTitle: yTitleCurve, tape: TAPE_ALL, tapeTitle: TAPE_TITLE, counters: { hits: HITS, smooth: SMOOTH },
    bars: { heights: dens, colors: dens.map((_, i) => ((i + 0.5) / BINS > THRESHOLD ? 'orange' : 'blue') as Color) },
    curve: { a: A0, b: B0 }, marks: [thrMark(THRESHOLD)],
    caption: `Słupki: zachowane światy. Krzywa: rozkład beta z a = ${fmtInt(A0)} i b = ${fmtInt(B0)}.`,
  });
}

/** Krok 3: krzywa po `seen` pierwszych sesjach, z przygaszonymi śladami wcześniejszych krzywych. */
export function updateScene(seen: number): SceneSpec {
  const hits = ORDER.slice(0, seen).reduce((s, v) => s + v, 0);
  const smooth = seen - hits;
  const traces = Array.from({ length: seen }, (_, k) => {
    const h = ORDER.slice(0, k).reduce((s, v) => s + v, 0);
    return { a: 1 + h, b: 1 + k - h };
  });
  return chart({
    lay: LAY_MAIN, yMax: yMaxFor(summary(A0, B0).peak), yTitle: yTitleCurve, tape: { seq: ORDER, lit: seen }, tapeTitle: TAPE_TITLE, counters: { hits, smooth },
    curve: { a: 1 + hits, b: 1 + smooth }, traces, fill: { a: 1 + hits, b: 1 + smooth, thr: THRESHOLD }, marks: [thrMark(THRESHOLD)],
    caption: seen === 0 ? 'Płaska krzywa: przed pierwszą sesją nic nie wiemy.' : `Krzywa po ${fmtInt(seen)} z ${fmtInt(SESSIONS)} sesji; szare ślady to krzywe po wcześniejszych sesjach.`,
  });
}

/** Krok 4: średnia, szczyt (= odsetek z danych) i rozrzut. */
export function meanScene(): SceneSpec {
  const s = summary(A0, B0);
  return chart({
    lay: LAY_MAIN, yMax: yMaxFor(s.peak), yTitle: yTitleCurve, tape: TAPE_ALL, tapeTitle: TAPE_TITLE, counters: { hits: HITS, smooth: SMOOTH },
    curve: { a: A0, b: B0 }, fill: { a: A0, b: B0, thr: THRESHOLD },
    marks: [meanMark(s.mean), dataMark(HITS / SESSIONS, `szczyt = dane: ${fmtPct(HITS / SESSIONS)}`), thrMark(THRESHOLD)],
    caption: 'Fioletowa linia: średnia krzywej. Szara przerywana: odsetek z danych, czyli szczyt krzywej.',
  });
}

/** Krok 5 i 6: pole na lewo od progu przy `n` sesjach i tym samym odsetku z danych. */
export function answerScene(n: number): SceneSpec {
  const h = hitsFor(n);
  const a = 1 + h, b = 1 + n - h;
  const s = summary(a, b);
  return chart({
    lay: LAY_MAIN, yMax: yMaxFor(s.peak), yTitle: yTitleCurve,
    tapeTitle: `Przy tym samym odsetku z danych: ${fmtInt(n)} sesji, w tym ${fmtInt(h)} z przycięciem`, counters: { hits: h, smooth: n - h },
    curve: { a, b }, fill: { a, b, thr: THRESHOLD },
    marks: [
      { key: 'lo', x: s.lo, color: 'ink', text: `środkowe 90% pola: od ${PCT1(s.lo)}`, row: 0, dashed: true },
      { key: 'hi', x: s.hi, color: 'ink', text: `do ${PCT1(s.hi)}`, row: 1, dashed: true },
      thrMark(THRESHOLD, `na lewo od ${fmtPct(THRESHOLD)}: ${F3(s.below)} pola`),
    ],
    caption: 'Niebieskie pole leży na lewo od progu, pomarańczowe na prawo; szansa poniżej progu to wielkość niebieskiego pola.',
  });
}

// ───────────────────────────── żywe wzory (kroki i piaskownica) ─────────────────────────────

export const PTS = (x: number): string => fmtCount(Math.round(x * 100), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
export const int = (label: string, v: number, tag?: string): FormulaTerm => term(label, v, fmtInt(v), tag);

/** a = płaski start + przycięcia, b = płaski start + sesje gładkie. */
export function abFormulas(hits: number, smooth: number): LiveFormula[] {
  return [
    { result: int('a', 1 + hits), expr: [int('płaski start', 1), '+', int('liczba przycięć', hits, 'przyciecie')], note: 'Płaski start dokłada 1, żeby krzywa bez żadnych danych była płaska.' },
    { result: int('b', 1 + smooth), expr: [int('płaski start', 1), '+', int('liczba sesji gładkich', smooth, 'gladka')] },
  ];
}

export function momentsFormulas(a: number, b: number, notes = true): LiveFormula[] {
  const s = summary(a, b);
  const aT = int('a', a), bT = int('b', b);
  const f: LiveFormula[] = [
    { result: term('średnia krzywej', s.mean, F3(s.mean), 'srednia'), expr: [aT, '/', '(', aT, '+', bT, ')'], note: notes ? `To ${fmtPct(s.mean, 1)}: średnia leży nieco bliżej 50% niż odsetek z danych.` : undefined },
  ];
  if (s.mode !== null) {
    f.push({
      result: term('szczyt krzywej', s.mode, F3(s.mode), 'dane'),
      expr: ['(', aT, '−', '1', ')', '/', '(', aT, '+', bT, '−', '2', ')'],
      note: notes ? 'Szczyt to najwyższy punkt krzywej; tu równa się odsetkowi z danych.' : undefined,
    });
  }
  f.push({
    result: term('odchylenie krzywej', s.sd, F3(s.sd)),
    expr: ['√', '(', aT, '×', bT, '/', '(', int('(a + b)', a + b), '²', '×', int('(a + b + 1)', a + b + 1), ')', ')'],
    note: notes ? `To ${PTS(s.sd)}: tyle mniej więcej może się mylić średnia krzywej.` : undefined,
  });
  return f;
}

export function answerFormulas(n: number): LiveFormula[] {
  const s = summary(1 + hitsFor(n), 1 + n - hitsFor(n));
  const pct = fmtPct(THRESHOLD);
  return [
    { result: term(`szansa, że odsetek < ${pct}`, s.below, F3(s.below), 'pole'), expr: [term(`pole pod krzywą na lewo od ${pct}`, s.below, F3(s.below), 'pole')], note: 'Pole całej krzywej wynosi 1, więc pole na lewo od progu jest szansą.' },
    { result: term('początek środkowych 90% pola', s.lo, PCT1(s.lo)), expr: [term('punkt, na lewo od którego leży 5% pola', s.lo, PCT1(s.lo))] },
    { result: term('koniec środkowych 90% pola', s.hi, PCT1(s.hi)), expr: [term('punkt, na prawo od którego leży 5% pola', s.hi, PCT1(s.hi))] },
  ];
}
