/**
 * Lekcja 7.3 — sceny (płaskie, kamera z przodu). Oś pozioma: różnica średnich po − przed (ms), od −5 do +3.
 * Pola pod dzwonami to cienkie słupki o stałych kluczach (numer słupka), więc suwaki płynnie przesuwają wypełnienie.
 * Kolory: niebieski = świat bez efektu, pomarańczowy = świat z efektem, fioletowy (accent) = wynik 7.1 i przewidywanie.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, SceneSpec } from '../../engine/types';
import { BARS, BAR_W, EFFECT, N, RESULT_7_1, SD, X_MAX, X_MIN, barX, bellPdf, observedPowerFromP, seDiff, type Fields } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [-1, 0.6, 20], target: [-1, 0.6, 0], viewHeight: 10.2, viewWidth: 11 };
const AXIS_Y = -1.5, HP = 4, BOUND_TOP = 2.6, BOUND_LABEL_Y = 2.85, MARK_TOP = 3.2, MARK_LABEL_Y = 3.45, GUESS_Y = 3.85;
const ORANGE_ROW = 4.35, BLUE_ROW = 4.95, LEFT_X = -6.3, RIGHT_X = 4.2;
const SE_REF = seDiff(SD, N);
const SQRT_2PI = Math.sqrt(2 * Math.PI);
/** Skala wysokości: dzwon przy 40 sesjach ma wysokość HP; węższe dzwony skalujemy w dół, żeby zmieściły się w kadrze. */
export const heightScale = (se: number): number => HP * Math.min(se, SE_REF) * SQRT_2PI;
export const pctText = (v: number): string => `${fmtFixed(v, 1)}%`;
export const msText = (v: number, d = 2): string => fmtFixed(v, d);

export const xAxis = (title = 'różnica średnich: po − przed (ms)'): ActorSpec => ({
  kind: 'axis', id: 'os-x', from: [X_MIN, AXIS_Y, 0], to: [X_MAX, AXIS_Y, 0], tickDir: [0, -1, 0], title,
  ticks: Array.from({ length: X_MAX - X_MIN + 1 }, (_, k) => ({ t: k / (X_MAX - X_MIN), label: fmtNum(X_MIN + k) })),
});

export interface BellView {
  se: number;
  /** Granica odrzucenia: położenie (dokładne) i napis (z pokazanego rachunku). */
  thr: number;
  thrText: string;
  /** Gęstości niebieskich słupków (BARS wartości). */
  blue: readonly number[];
  blueSplit: boolean;
  orange: null | { center: number; opacity: number; split: boolean };
  bounds: boolean;
  /** Które wiersze etykiet pól pokazać. */
  fields: null | { f: Fields; blue: boolean; orange: boolean };
  table: boolean;
  guess: number | null;
  caption: string;
}

export function bellScene(v: BellView): SceneSpec {
  const k = heightScale(v.se), cap = HP * 1.2;
  const bar = (i: number, d: number, z: number, color: BlockItem['color'], opacity: number, tag: string): BlockItem => {
    const h = Math.min(cap, Math.max(0.001, d * k));
    return { key: i, pos: [barX(i), AXIS_Y + h / 2, z], size: [BAR_W * 0.9, h, 0.05], color, opacity, tags: [tag] };
  };
  const outside = (x: number): boolean => v.bounds && Math.abs(x) > v.thr;
  const actors: ActorSpec[] = [
    xAxis(),
    { kind: 'blocks', id: 'niebieski', shape: 'box', items: v.blue.map((d, i) => {
      const out = v.blueSplit && Math.abs(barX(i)) > v.thr;
      return bar(i, d, 0, out ? 'blue' : v.blueSplit ? 'blueSoft' : 'blue', out ? 0.9 : v.blueSplit ? 0.5 : 0.75, out ? 'fa' : 'spokoj');
    }) },
  ];
  if (v.orange) {
    const o = v.orange;
    actors.push({ kind: 'blocks', id: 'pomaranczowy', shape: 'box', items: Array.from({ length: BARS }, (_, i) => {
      const out = o.split && outside(barX(i));
      return bar(i, bellPdf(barX(i), o.center, v.se), 0.2, out ? 'orange' : o.split ? 'orangeSoft' : 'orange', (out ? 0.85 : o.split ? 0.5 : 0.7) * o.opacity, out ? 'moc' : 'przeoczenie');
    }) });
  }
  const leftIn = -v.thr >= X_MIN, rightIn = v.thr <= X_MAX, bo = v.bounds ? 1 : 0;
  actors.push(
    { kind: 'lines', id: 'granice', series: [
      { key: 'l', points: [[Math.max(X_MIN, -v.thr), AXIS_Y, 0.4], [Math.max(X_MIN, -v.thr), BOUND_TOP, 0.4]], color: 'ink', width: 2, dashed: true, opacity: leftIn ? bo : 0, tags: ['granica'] },
      { key: 'r', points: [[Math.min(X_MAX, v.thr), AXIS_Y, 0.4], [Math.min(X_MAX, v.thr), BOUND_TOP, 0.4]], color: 'ink', width: 2, dashed: true, opacity: rightIn ? bo : 0, tags: ['granica'] },
    ] },
    { kind: 'lines', id: 'wynik', series: [{ key: 'w', points: [[RESULT_7_1, AXIS_Y, 0.5], [RESULT_7_1, MARK_TOP, 0.5]], color: 'accent', width: 3, tags: ['wynik'] }] },
  );
  const labels: LabelItem[] = [
    { key: 'wynik', pos: [RESULT_7_1, MARK_LABEL_Y, 0.5], text: `wynik z lekcji 7.1: ${fmtNum(RESULT_7_1, 1)} ms`, color: 'accent', tags: ['wynik'] },
    { key: 'gl', pos: [-v.thr, BOUND_LABEL_Y, 0.5], text: `granica −${v.thrText}`, style: 'muted', anchor: 'right', opacity: leftIn ? bo : 0, tags: ['granica'] },
    { key: 'gr', pos: [v.thr, BOUND_LABEL_Y, 0.5], text: `granica +${v.thrText}`, style: 'muted', anchor: 'left', opacity: rightIn ? bo : 0, tags: ['granica'] },
  ];
  if (v.fields) {
    const { f } = v.fields, b = v.fields.blue ? 1 : 0, o = v.fields.orange ? 1 : 0;
    labels.push(
      { key: 'spokoj', pos: [LEFT_X, BLUE_ROW, 0.5], text: `poprawny spokój ${pctText(f.calm)}`, style: 'value', color: 'blue', anchor: 'left', opacity: b, tags: ['spokoj'] },
      { key: 'fa', pos: [RIGHT_X, BLUE_ROW, 0.5], text: `fałszywy alarm ${pctText(f.fa)}`, style: 'value', color: 'blue', anchor: 'right', opacity: b, tags: ['fa'] },
      { key: 'moc', pos: [LEFT_X, ORANGE_ROW, 0.5], text: `wykrycie (moc) ${pctText(f.power)}`, style: 'value', color: 'orange', anchor: 'left', opacity: o, tags: ['moc'] },
      { key: 'przeoczenie', pos: [RIGHT_X, ORANGE_ROW, 0.5], text: `przeoczenie ${pctText(f.miss)}`, style: 'value', color: 'orange', anchor: 'right', opacity: o, tags: ['przeoczenie'] },
    );
  }
  if (v.guess !== null) labels.push({ key: 'zgadywanie', pos: [LEFT_X, GUESS_Y, 0.5], text: `Twoje przewidywanie: ${fmtNum(v.guess, 1)}%`, color: 'accent', anchor: 'left' });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const spec: SceneSpec = { camera: CAM, actors, caption: v.caption };
  if (v.table && v.fields) {
    const { f } = v.fields;
    spec.overlays = [{
      kind: 'table', id: 'pola', placement: 'bottom', columns: ['decyzja: alarm', 'decyzja: brak alarmu'],
      rows: [
        { header: 'prawda: bez efektu', cells: [{ text: `fałszywy alarm ${pctText(f.fa)}`, tag: 'fa' }, { text: `poprawny spokój ${pctText(f.calm)}`, tag: 'spokoj' }] },
        { header: 'prawda: z efektem', cells: [{ text: `wykrycie (moc) ${pctText(f.power)}`, tag: 'moc', strong: true }, { text: `przeoczenie ${pctText(f.miss)}`, tag: 'przeoczenie' }] },
      ],
    }];
  }
  return spec;
}

// ───────────────────────────── pułapka 1: kropki eksperymentów ─────────────────────────────

const DOT = 0.2;
/** Kropki 100 eksperymentów (różnica po − przed), ułożone w słupki co 0,2 ms; przeoczone podświetlone. */
export function dotsScene(diffs: ArrayLike<number>, pValues: ArrayLike<number>, alpha: number, highlight: boolean, thr: number, thrText: string, se: number, center: number): SceneSpec {
  const stack = new Map<number, number>();
  const items: BlockItem[] = [];
  for (let i = 0; i < diffs.length; i++) {
    const x = Math.min(X_MAX, Math.max(X_MIN, diffs[i]));
    const b = Math.round(x / DOT);
    const h = stack.get(b) ?? 0;
    stack.set(b, h + 1);
    const missed = pValues[i] >= alpha;
    items.push({ key: i, pos: [b * DOT, AXIS_Y + DOT / 2 + h * DOT, 0.2], size: [DOT * 0.85, DOT * 0.85, 0.05],
      color: highlight ? (missed ? 'highlight' : 'orangeSoft') : 'orange', opacity: highlight && !missed ? 0.6 : 0.9,
      tags: [missed ? 'przeoczenie' : 'moc'], info: `eksperyment ${i + 1}: ${fmtFixed(diffs[i], 2)} ms, p = ${fmtFixed(pValues[i], 3)}` });
  }
  const curve = Array.from({ length: 161 }, (_, j): [number, number, number] => {
    const x = X_MIN + (j * (X_MAX - X_MIN)) / 160;
    return [x, AXIS_Y + diffs.length * DOT * bellPdf(x, center, se), 0.1];
  });
  return {
    camera: CAM,
    actors: [
      xAxis(),
      { kind: 'blocks', id: 'kropki', shape: 'box', items },
      { kind: 'lines', id: 'dzwon', series: [{ key: 'd', points: curve, color: 'orange', width: 2, opacity: 0.6 }] },
      { kind: 'lines', id: 'granice', series: [
        { key: 'l', points: [[-thr, AXIS_Y, 0.4], [-thr, BOUND_TOP, 0.4]], color: 'ink', width: 2, dashed: true, tags: ['granica'] },
        { key: 'r', points: [[thr, AXIS_Y, 0.4], [thr, BOUND_TOP, 0.4]], color: 'ink', width: 2, dashed: true, tags: ['granica'] },
      ] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'gl', pos: [-thr, BOUND_LABEL_Y, 0.5], text: `granica −${thrText}`, style: 'muted', anchor: 'right' },
        { key: 'gr', pos: [thr, BOUND_LABEL_Y, 0.5], text: `granica +${thrText}`, style: 'muted', anchor: 'left' },
      ] },
    ],
    caption: highlight ? 'Każdy kwadrat to jeden eksperyment w świecie z efektem. Podświetlone: test nie dał alarmu (przeoczenie).' : 'Każdy kwadrat to jeden eksperyment w świecie z efektem; linia — pomarańczowy dzwon z kroków.',
  };
}

// ───────────────────────────── pułapka 3: moc obserwowana a p ─────────────────────────────

const PX0 = -5, PX1 = 3, PY0 = AXIS_Y, PY1 = AXIS_Y + 5;
const px = (p: number): number => PX0 + p * (PX1 - PX0);
const py = (pw: number): number => PY0 + pw * (PY1 - PY0);

export function observedScene(points: ReadonlyArray<{ p: number; power: number }>, curve: boolean, alpha: number): SceneSpec {
  const line = Array.from({ length: 101 }, (_, j): [number, number, number] => {
    const p = Math.max(1e-4, Math.min(1 - 1e-9, j / 100));
    return [px(p), py(observedPowerFromP(p, alpha)), 0.1];
  });
  const half = observedPowerFromP(alpha, alpha);
  return {
    camera: CAM,
    actors: [
      { kind: 'axis', id: 'os-p', from: [PX0, PY0, 0], to: [PX1, PY0, 0], tickDir: [0, -1, 0], title: 'wartość p eksperymentu',
        ticks: [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => ({ t, label: fmtFixed(t, 1) })) },
      { kind: 'axis', id: 'os-moc', from: [PX0, PY0, 0], to: [PX0, PY1, 0], tickDir: [-1, 0, 0], title: 'moc obserwowana',
        ticks: [0, 0.5, 1].map((t) => ({ t, label: `${fmtNum(t * 100)}%` })) },
      { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: line, color: 'ink', width: 2, opacity: curve ? 0.8 : 0 }] },
      { kind: 'lines', id: 'pomocnicze', series: [
        { key: 'p', points: [[px(alpha), PY0, 0.05], [px(alpha), PY1, 0.05]], color: 'muted', width: 1, dashed: true },
        { key: 'm', points: [[PX0, py(half), 0.05], [PX1, py(half), 0.05]], color: 'muted', width: 1, dashed: true },
      ] },
      { kind: 'blocks', id: 'eksperymenty', shape: 'box', items: points.map((q, i) => ({
        key: i, pos: [px(q.p), py(q.power), 0.2], size: [0.1, 0.1, 0.05], color: 'orange', opacity: 0.85, tags: ['eksperyment'],
        info: `eksperyment ${i + 1}: p = ${fmtFixed(q.p, 3)}, moc obserwowana ${pctText(q.power * 100)}` })) },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'pol', pos: [px(alpha) + 0.15, py(half) + 0.35, 0.3], text: `p = ${fmtNum(alpha)} ↔ moc obserwowana ${fmtNum(half * 100, 0)}%`, style: 'muted', anchor: 'left' },
      ] },
    ],
    caption: `Każdy punkt to jeden eksperyment w świecie z efektem ${fmtNum(EFFECT, 1)} ms: jego wartość p i moc policzona z jego własnego wyniku.`,
  };
}
