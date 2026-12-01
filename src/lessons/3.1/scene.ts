/**
 * Lekcja 3.1 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna):
 *   - lewa góra: MASZYNA — pasek 0…1, pomarańczowa część o długości p („awaria”), niebieska 1 − p;
 *     wskaźnik spada w miejsce liczby z generatora;
 *   - prawa góra: KOLUMNA DANYCH — sesje w siatce po 10 w rzędzie (pomarańczowy = 1, niebieski = 0);
 *   - dół: WYKRES ROZKŁADU — dwa słupki z klocków nad wartościami 0 i 1 (wysokość = odsetek wierszy),
 *     obrys modelu (`ink`), średnia (pionowa kreska `accent`), odcinki do średniej i kwadraty (krok 5);
 *   - prawy dół (krok 6): krzywa „odchylenie = pierwiastek z (p × (1 − p))”.
 * Wszyscy aktorzy są w każdym obrazie (czasem z pustą listą) — przejścia i animacje nie migają.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, LiveFormula, SceneSpec, Vec3 } from '../../engine/types';
import { GRID_COLS, columnStats, countOnes, exactDigits, machineDigits, outcome, theorySd, type ColumnStats } from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const jedynek = (n: number): string => fmtCount(n, 'jedynka', 'jedynki', 'jedynek');
export const zer = (n: number): string => fmtCount(n, 'zero', 'zera', 'zer');
export const awarii = (n: number): string => fmtCount(n, 'awaria', 'awarie', 'awarii');

/** Liczba z dwoma miejscami, gdy wystarczą (p, średnia przy 50 wierszach), inaczej z czterema. */
export const fmtShare = (x: number): string => fmtFixed(x, Math.max(2, exactDigits(x, 4)));
/** Liczba z generatora — tyle miejsc, żeby porównanie z p było widać. */
export const fmtU = (u: number, p: number): string => fmtFixed(u, machineDigits(u, p));

// ───────────────────────────── układ ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.2, viewWidth: 23 };

/** Maszyna: pasek od x0 do x0 + len, na wysokości y; wskaźnik spada z wysokości `drop`. */
export const MACH = { x0: -10.5, len: 8, y: 6.3, h: 0.7, drop: 9.2 };
/** Siatka sesji: pierwszy klocek (x0, y0), kolejne rzędy w dół. */
export const GRID = { x0: 1.6, y0: 8.6, pitch: 0.98, size: 0.76 };
/** Wykres rozkładu: wartość 0 w x0, 1 w x0 + len; odsetek 0…1 od y0 do y0 + h. */
export const CH = { x0: -8, len: 8, y0: -7.6, h: 8, bw: 1.3, yAxisX: -9.4 };
/** Krzywa odchylenia (krok 6): p od 0 do 1, odchylenie od 0 do `max`. */
export const CURVE = { x0: 3.2, len: 7.3, y0: -7.6, h: 6, max: 0.5 };

export const machX = (v: number): number => MACH.x0 + MACH.len * v;
export const chartX = (v: number): number => CH.x0 + CH.len * v;
export const chartY = (share: number): number => CH.y0 + CH.h * share;
export const curveX = (p: number): number => CURVE.x0 + CURVE.len * p;
export const curveY = (sd: number): number => CURVE.y0 + (CURVE.h * sd) / CURVE.max;
const pointerRest = MACH.y + MACH.h / 2 + 0.25;

export function gridPos(i: number): Vec3 {
  return [GRID.x0 + (i % GRID_COLS) * GRID.pitch, GRID.y0 - Math.floor(i / GRID_COLS) * GRID.pitch, 0];
}

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface Look {
  /** Liczby z generatora (jedna na sesję). */
  u: ArrayLike<number>;
  /** Szansa awarii maszyny (długość pomarańczowej części; próg dla danych). */
  p: number;
  /** Ile sesji jest już wylosowanych (0…n). */
  shown: number;
  /** Wskaźnik maszyny: wartość z generatora, wysokość spadku 0…1 (1 = leży na pasku). */
  pointer?: { u: number; fall: number; result: boolean };
  /** Kotwica „oczekujemy średnio…” pod maszyną. */
  expected?: boolean;
  /** Pionowa kreska średniej. */
  mean?: boolean;
  /** Obrys słupków modelu dla parametru p (null = bez obrysu). */
  model?: number | null;
  /** Odcinki do średniej (0…1 — długość) i kwadraty (0…1 — wielkość). */
  segments?: number;
  squares?: number;
  /** Krzywa odchylenia z kropką w p (krok 6). */
  curve?: number | null;
  caption: string;
}

function machineActors(o: Look): { blocks: BlockItem[]; labels: LabelItem[] } {
  const p = o.p;
  const blocks: BlockItem[] = [];
  if (p > 0) blocks.push({ key: 'awaria', pos: [MACH.x0 + (MACH.len * p) / 2, MACH.y, 0], size: [MACH.len * p, MACH.h, 0.2], color: 'orange', tags: ['jedynki'], info: `liczby mniejsze niż ${fmtNum(p)}: awaria, wynik 1` });
  if (p < 1) blocks.push({ key: 'brak', pos: [MACH.x0 + MACH.len * p + (MACH.len * (1 - p)) / 2, MACH.y, 0], size: [MACH.len * (1 - p), MACH.h, 0.2], color: 'blue', tags: ['zera'], info: `liczby od ${fmtNum(p)} w górę: bez awarii, wynik 0` });
  const labels: LabelItem[] = [label('maszyna', [MACH.x0, 9.85, 0], `maszyna: szansa awarii ${fmtNum(p)}`, { style: 'title', anchor: 'left', keepLit: true })];
  if (o.pointer) {
    const { u, fall, result } = o.pointer;
    const y = MACH.drop + (pointerRest - MACH.drop) * fall;
    blocks.push({ key: 'wskaznik', pos: [machX(u), y, 0.4], size: 0.42, color: 'accent', tags: ['wskaznik'], info: `liczba z generatora: ${fmtU(u, p)}` });
    if (result) {
      const hit = outcome(u, p);
      const x = Math.min(-4.8, Math.max(-8.2, machX(u)));
      labels.push(label('wynik', [x, 4.5, 0], `${fmtU(u, p)} ${hit ? '<' : '≥'} ${fmtNum(p)} → ${hit}`, { style: 'value', color: hit ? 'orange' : 'blue', tags: [hit ? 'jedynki' : 'zera'] }));
    }
  }
  if (o.expected) {
    const n = o.u.length;
    labels.push(label('oczekiwane', [-6.3, 3.7, 0], `oczekujemy średnio ${fmtInt(n)} × ${fmtNum(o.p)} = ${fmtNum(n * o.p, 2)}`, { style: 'muted' }));
  }
  return { blocks, labels };
}

function gridItems(o: Look): BlockItem[] {
  const out: BlockItem[] = [];
  for (let i = 0; i < o.u.length; i++) {
    const done = i < o.shown;
    const v = outcome(o.u[i], o.p);
    out.push({
      key: i,
      pos: gridPos(i),
      size: GRID.size,
      color: !done ? 'neutral' : v ? 'orange' : 'blue',
      opacity: done ? 1 : 0.3,
      tags: done ? [v ? 'jedynki' : 'zera', 'wiersze'] : ['wiersze'],
      info: done ? `sesja ${fmtInt(i + 1)}: ${v ? 'awaria, w kolumnie 1' : 'bez awarii, w kolumnie 0'}` : `sesja ${fmtInt(i + 1)}: jeszcze nie wylosowana`,
    });
  }
  return out;
}

/** Klocki słupków: j-ta jedynka (zero) stoi na wysokości j w swoim słupku. Zwraca też środek każdego klocka. */
function barItems(o: Look): { items: BlockItem[]; centers: Array<{ v: 0 | 1; y: number }> } {
  const n = o.u.length;
  const step = CH.h / n;
  const items: BlockItem[] = [];
  const centers: Array<{ v: 0 | 1; y: number }> = [];
  const level = [0, 0];
  for (let i = 0; i < o.shown; i++) {
    const v = outcome(o.u[i], o.p);
    const y = CH.y0 + (level[v] + 0.5) * step;
    level[v] += 1;
    centers.push({ v, y });
    items.push({ key: i, pos: [chartX(v), y, 0], size: [CH.bw, step * 0.86, 0.3], color: v ? 'orange' : 'blue', tags: [v ? 'jedynki' : 'zera', 'wiersze'], info: `sesja ${fmtInt(i + 1)}: wartość ${v}` });
  }
  return { items, centers };
}

function rect(key: string, x0: number, x1: number, y0: number, y1: number, extra: Partial<LineSeries>): LineSeries {
  return { key, points: [[x0, y0, 0.5], [x1, y0, 0.5], [x1, y1, 0.5], [x0, y1, 0.5], [x0, y0, 0.5]], color: 'ink', width: 2, ...extra };
}

const ticks01: AxisTick[] = [
  { t: 0, label: '0' },
  { t: 0.5, label: fmtNum(0.5) },
  { t: 1, label: '1' },
];

export function sceneOf(o: Look): SceneSpec {
  const n = o.u.length;
  const k = countOnes(o.u, o.p, o.shown);
  const st = columnStats(n, countOnes(o.u, o.p));
  const mach = machineActors(o);
  const bars = barItems(o);
  const labels: LabelItem[] = [...mach.labels, label('kolumna', [6, 9.85, 0], `kolumna awaria: ${sesji(n)}`, { style: 'title', keepLit: true })];
  if (o.shown > 0) {
    labels.push(label('licznik', [6, 3.8, 0], `jedynki: ${fmtInt(k)}, zera: ${fmtInt(o.shown - k)}`, { style: 'normal' }));
    const zeros = o.shown - k;
    if (o.shown === n) labels.push(label('slupek-0', [chartX(0), chartY(zeros / n) + 0.45, 0], fmtShare(zeros / n), { style: 'value', color: 'blue', tags: ['zera'] }));
    if (o.shown === n) labels.push(label('slupek-1', [chartX(1), chartY(k / n) + 0.45, 0], fmtShare(k / n), { style: 'value', color: 'orange', tags: ['jedynki'] }));
  }
  const lines: LineSeries[] = [];
  const squares: BlockItem[] = [];
  const xm = chartX(st.mean);
  if (o.model !== undefined && o.model !== null) {
    const p = o.model;
    const w = CH.bw / 2 + 0.14;
    lines.push(rect('model-0', chartX(0) - w, chartX(0) + w, CH.y0, chartY(1 - p), { tags: ['model'] }));
    lines.push(rect('model-1', chartX(1) - w, chartX(1) + w, CH.y0, chartY(p), { tags: ['model'] }));
    if (o.curve === undefined || o.curve === null) {
      labels.push(label('legenda-1', [6.8, 1.0, 0], 'klocki: dane', { style: 'muted' }));
      labels.push(label('legenda-2', [6.8, 0.3, 0], `obrys: model, p = ${fmtNum(p)}`, { style: 'muted', tags: ['model'] }));
    }
  }
  if (o.mean) {
    lines.push({ key: 'srednia', points: [[xm, CH.y0, 0.6], [xm, chartY(1) + 1, 0.6]], color: 'accent', width: 3, tags: ['srednia'] });
    labels.push(label('srednia', [xm + 0.15, 1.8, 0], `średnia ${fmtShare(st.mean)}`, { style: 'value', color: 'accent', anchor: 'left', tags: ['srednia'] }));
  }
  const seg = o.segments ?? 0;
  if (seg > 0) {
    bars.centers.forEach((c, j) => {
      const x0 = chartX(c.v);
      lines.push({ key: `odc-${j}`, points: [[x0, c.y, 0.55], [x0 + (xm - x0) * seg, c.y, 0.55]], color: c.v ? 'orange' : 'blue', width: 1.5, tags: [c.v ? 'odl-1' : 'odl-0'] });
    });
  }
  const sq = o.squares ?? 0;
  if (sq > 0) {
    const s1 = CH.len * st.d1 * sq;
    const s0 = CH.len * st.d0 * sq;
    if (st.ones > 0 && s1 > 0) squares.push({ key: 'kw-1', pos: [xm + s1 / 2, CH.y0 + s1 / 2, -0.3], size: [s1, s1, 0.05], color: 'orangeSoft', opacity: 0.35, tags: ['kw-1'], info: `kwadrat odległości jedynki: ${fmtShare(st.d1)} × ${fmtShare(st.d1)}` });
    if (st.zeros > 0 && s0 > 0) squares.push({ key: 'kw-0', pos: [xm - s0 / 2, CH.y0 + s0 / 2, -0.3], size: [s0, s0, 0.05], color: 'blueSoft', opacity: 0.45, tags: ['kw-0'], info: `kwadrat odległości zera: ${fmtShare(st.d0)} × ${fmtShare(st.d0)}` });
    const d = exactDigits(st.mean, 4);
    const sqText = (x: number): string => `${fmtShare(x)} × ${fmtShare(x)} = ${fmtFixed(x * x, Math.max(4, 2 * d))}`;
    const op = sq >= 1 ? 1 : 0;
    if (st.ones > 0) {
      const cy = CH.y0 + (CH.len * st.d1) / 2;
      const cx = (xm + chartX(1)) / 2;
      labels.push(label('kw-1', [cx, cy + 0.35, 0], sqText(st.d1), { style: 'muted', tags: ['kw-1'], opacity: op }));
      labels.push(label('kw-1-razy', [cx, cy - 0.35, 0], `tyle razy: ${fmtInt(st.ones)}`, { style: 'muted', tags: ['kw-1'], opacity: op }));
    }
    if (st.zeros > 0) {
      labels.push(label('kw-0', [xm + 0.2, CH.y0 + 1.15, 0], sqText(st.d0), { style: 'muted', anchor: 'left', tags: ['kw-0'], opacity: op }));
      labels.push(label('kw-0-razy', [xm + 0.2, CH.y0 + 0.5, 0], `tyle razy: ${fmtInt(st.zeros)}`, { style: 'muted', anchor: 'left', tags: ['kw-0'], opacity: op }));
    }
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'maszyna', shape: 'box', items: mach.blocks.filter((b) => b.key !== 'wskaznik') },
    { kind: 'blocks', id: 'wskaznik', shape: 'sphere', items: mach.blocks.filter((b) => b.key === 'wskaznik') },
    { kind: 'axis', id: 'os-maszyny', from: [MACH.x0, MACH.y - MACH.h / 2 - 0.05, 0], to: [MACH.x0 + MACH.len, MACH.y - MACH.h / 2 - 0.05, 0], ticks: ticks01 },
    { kind: 'blocks', id: 'siatka', shape: 'box', items: gridItems(o) },
    { kind: 'blocks', id: 'kwadraty', shape: 'box', items: squares },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars.items },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'axis', id: 'os-x', from: [CH.x0, CH.y0, 0], to: [CH.x0 + CH.len, CH.y0, 0], ticks: ticks01, title: 'wartość w kolumnie awaria; wysokość = odsetek wierszy' },
    { kind: 'axis', id: 'os-y', from: [CH.yAxisX, CH.y0, 0], to: [CH.yAxisX, CH.y0 + CH.h, 0], ticks: ticks01, tickDir: [-1, 0, 0] },
  ];
  if (o.curve !== undefined && o.curve !== null) actors.push(...curveActors(o.curve, labels));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}

/** Krzywa „odchylenie = pierwiastek z (p × (1 − p))”, przerywana kreska w 0,5 i kropka w bieżącym p. */
function curveActors(p: number, labels: LabelItem[]): ActorSpec[] {
  const pts: Vec3[] = [];
  for (let j = 0; j <= 100; j++) pts.push([curveX(j / 100), curveY(theorySd(j / 100)), 0.2]);
  const sd = theorySd(p);
  labels.push(label('krzywa-tytul', [curveX(0.5), -0.6, 0], `p = ${fmtNum(p)}: odchylenie ${fmtFixed(sd, 3)}`, { style: 'value', color: 'accent', tags: ['krzywa'] }));
  return [
    {
      kind: 'lines',
      id: 'krzywa',
      series: [
        { key: 'krzywa', points: pts, color: 'ink', width: 2.5, tags: ['krzywa'] },
        { key: 'szczyt', points: [[curveX(0.5), CURVE.y0, 0.1], [curveX(0.5), curveY(0.5), 0.1]], color: 'muted', width: 1.5, dashed: true },
      ],
    },
    { kind: 'blocks', id: 'kropka', shape: 'sphere', items: [{ key: 'kropka', pos: [curveX(p), curveY(sd), 0.4], size: 0.4, color: 'accent', tags: ['krzywa'], info: `p = ${fmtNum(p)}: odchylenie ${fmtFixed(sd, 3)}` }] },
    { kind: 'axis', id: 'os-p', from: [CURVE.x0, CURVE.y0, 0], to: [CURVE.x0 + CURVE.len, CURVE.y0, 0], ticks: ticks01, title: 'parametr p' },
    {
      kind: 'axis',
      id: 'os-odch',
      from: [CURVE.x0, CURVE.y0, 0],
      to: [CURVE.x0, CURVE.y0 + CURVE.h, 0],
      ticks: [
        { t: 0, label: '0' },
        { t: 0.5, label: fmtNum(0.25) },
        { t: 1, label: fmtNum(0.5) },
      ],
      tickDir: [-1, 0, 0],
    },
  ];
}

// ───────────────────────────── wzory (wspólne dla kroków i piaskownicy) ─────────────────────────────

/** Średnia i dopełnienie z tą samą liczbą miejsc: „0,14 i 0,86”. */
export const pair = (m: number): [string, string] => {
  const d = Math.max(2, exactDigits(m, 4));
  return [fmtFixed(m, d), fmtFixed(1 - m, d)];
};
/** Wariancja z liczbą miejsc, przy której zapis jest dokładny (dwa razy więcej niż średnia). */
export const varText = (st: ColumnStats): string => fmtFixed(st.variance, Math.max(4, 2 * exactDigits(st.mean, 4)));

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

export function meanFormula(st: ColumnStats, label = 'średnia'): LiveFormula {
  return {
    result: term(label, st.mean, fmtShare(st.mean), 'srednia'),
    expr: [term('suma wartości', st.ones, fmtInt(st.ones), 'jedynki'), '/', term('liczba wierszy', st.n, fmtInt(st.n), 'wiersze')],
  };
}

export function longVarFormula(st: ColumnStats): LiveFormula {
  const d = Math.max(2, exactDigits(st.mean, 4));
  const sq = (x: number): string => fmtFixed(x * x, 2 * d);
  return {
    result: term('wariancja', st.variance, varText(st)),
    expr: [
      '(',
      term('liczba jedynek', st.ones, fmtInt(st.ones), 'jedynki'),
      '×',
      term(`kwadrat odległości jedynki (${fmtFixed(st.d1, d)} × ${fmtFixed(st.d1, d)})`, st.d1 * st.d1, sq(st.d1), 'kw-1'),
      '+',
      term('liczba zer', st.zeros, fmtInt(st.zeros), 'zera'),
      '×',
      term(`kwadrat odległości zera (${fmtFixed(st.d0, d)} × ${fmtFixed(st.d0, d)})`, st.d0 * st.d0, sq(st.d0), 'kw-0'),
      ')',
      '/',
      term('liczba wierszy', st.n, fmtInt(st.n), 'wiersze'),
    ],
  };
}

export function shortVarFormula(st: ColumnStats): LiveFormula {
  const [m, q] = pair(st.mean);
  return {
    result: term('wariancja', st.variance, varText(st)),
    expr: [term('odsetek jedynek', st.mean, m, 'srednia'), '×', '(', '1', '−', term('odsetek jedynek', st.mean, m, 'srednia'), ')'],
    note: `1 − ${m} = ${q}: to odległość jedynki od średniej, a ${m} — odległość zera.`,
  };
}

export function sdFormula(st: ColumnStats, note?: string): LiveFormula {
  return {
    result: term('odchylenie standardowe', st.sd, fmtFixed(st.sd, 3)),
    expr: ['pierwiastek z (', term('wariancja', st.variance, varText(st)), ')'],
    ...(note ? { note } : {}),
  };
}

