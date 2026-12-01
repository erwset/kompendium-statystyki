/**
 * Lekcja 4.10 — sceny płaskie: tablica stanu (624 klocki), rzędy lampek, wykres udziału jedynek, atak (odtworzony stan
 * i dwa rzędy identyfikatorów). Każdy obraz składa `assemble`, więc wszystkie sceny mają te same id aktorów (puste,
 * gdy niepotrzebne) — przejścia i animacje między krokami nie migają.
 * Kolory części 4: niebieski = zwykły przebieg, pomarańczowy = wada, `accent` = bieżące słowo / uczciwy poziom.
 */
import { fmtCount, fmtInt, fmtPct, plural } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, BlocksSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { toBits } from '../../stats/generators';
import { COLS, MASK_B, MASK_C, ROWS, SHIFTS, STATE_LAMPS, WORDS, WORD_BITS, drawnBatches, hex, hexPlain, ones } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.4, viewWidth: 22 };
/** Pułapki (667 × 450 px) i zadania (624 × 470 px). */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 22 };
export const PERIOD = `2^${fmtInt(STATE_LAMPS)} − 1`;
/** Odmiana przy liczbie wyników (mianownik/biernik): „624 wyniki”, „1 000 wyników”. */
export const resultsText = (k: number): string => fmtCount(k, 'wynik', 'wyniki', 'wyników');
/** „624 kolejne identyfikatory” (mianownik/biernik). */
export const nextIdsText = (k: number): string => `${fmtInt(k)} ${plural(k, 'kolejny identyfikator', 'kolejne identyfikatory', 'kolejnych identyfikatorów')}`;
/** „624 kolejne wyniki” (mianownik/biernik). */
export const nextResultsText = (k: number): string => `${fmtInt(k)} ${plural(k, 'kolejny wynik', 'kolejne wyniki', 'kolejnych wyników')}`;

const EMPTY: ActorSpec[] = [
  { kind: 'blocks', id: 'tablica', shape: 'box', items: [] },
  { kind: 'blocks', id: 'klocki', shape: 'box', items: [] },
  { kind: 'blocks', id: 'lampki', shape: 'sphere', items: [] },
  { kind: 'plane', id: 'ramka', center: [0, 0, -0.2], size: [0, 0], normal: 'z', color: 'orange', opacity: 0 },
  { kind: 'lines', id: 'linie', series: [] },
  { kind: 'axis', id: 'os-x', from: [0, 0, 0], to: [1, 0, 0], ticks: [], opacity: 0 },
  { kind: 'axis', id: 'os-y', from: [0, 0, 0], to: [0, 1, 0], ticks: [], opacity: 0 },
  { kind: 'labels', id: 'podpisy', items: [] },
];
function assemble(cam: CameraSpec, parts: ActorSpec[], extra: { caption: string; overlays?: OverlaySpec[] }): SceneSpec {
  const byId = new Map(parts.map((a) => [`${a.kind}:${a.id}`, a]));
  return { camera: cam, actors: EMPTY.map((e) => byId.get(`${e.kind}:${e.id}`) ?? e), ...extra };
}
const blocks = (id: string, shape: BlocksSpec['shape'], items: BlockItem[]): BlocksSpec => ({ kind: 'blocks', id, shape, items });

// ───────────────────────────── podpisy ─────────────────────────────

export interface Note {
  text: string;
  style?: LabelItem['style'];
  color?: Color;
}
const label = (key: string, x: number, y: number, text: string, style: LabelItem['style'] = 'normal', color?: Color, anchor: LabelItem['anchor'] = 'left'): LabelItem => ({ key, pos: [x, y, 0.3], text, style, color, anchor });
function noteColumn(x: number, yTop: number, notes: Note[], step = 0.9): LabelItem[] {
  return notes.map((n, i) => label(`n${i}`, x, yTop - i * step, n.text, n.style, n.color));
}

// ───────────────────────────── tablica stanu ─────────────────────────────

export interface Board {
  ox: number;
  top: number;
  cell: number;
}
export const BOARD_STEPS: Board = { ox: -10.5, top: 9.8, cell: 0.42 };
export const BOARD_WIDE: Board = { ox: -10.5, top: 9.7, cell: 0.3 };
export const BOARD_COMPACT: Board = { ox: -10.5, top: 7, cell: 0.26 };
export const BOARD_TINY: Board = { ox: -10.5, top: 7, cell: 0.2 };

const BOARD_TAGS = ['stan'];
const wordOpacity = (lit: number): number => 0.14 + 0.86 * Math.min(1, lit / WORD_BITS / 0.75);
export function wordPos(b: Board, i: number): Vec3 {
  const col = i % COLS;
  return [b.ox + (col + 0.5) * b.cell, b.top - ((i - col) / COLS + 0.5) * b.cell, 0];
}
export interface BoardOpts {
  /** Zapalone lampki w słowach (0…32). */
  pops: ArrayLike<number>;
  marks?: Record<number, Color>;
  /** Słowa, których jeszcze nie znamy, rysujemy blado. */
  known?: (i: number) => boolean;
}
function boardBlocks(b: Board, o: BoardOpts): BlocksSpec {
  const items: BlockItem[] = [];
  for (let i = 0; i < WORDS; i++) {
    const mark = o.marks?.[i];
    const unknown = o.known !== undefined && !o.known(i);
    items.push({
      key: `w${i}`,
      pos: wordPos(b, i),
      size: [b.cell * 0.88, b.cell * 0.88, 0.2],
      color: mark ?? (unknown ? 'neutral' : 'blue'),
      opacity: mark ? 1 : unknown ? 0.2 : wordOpacity(o.pops[i]),
      tags: BOARD_TAGS,
    });
  }
  return blocks('tablica', 'box', items);
}
const boardRight = (b: Board): number => b.ox + COLS * b.cell;

// ───────────────────────────── rzędy lampek ─────────────────────────────

const LAMP_X0 = -3.2;
const LAMP_GAP = 0.3;
const LAMP_DX = (10.2 - LAMP_X0 - 3 * LAMP_GAP) / (WORD_BITS - 1);
const LAMP_SIZE = 0.34;
const lampX = (c: number): number => LAMP_X0 + c * LAMP_DX + Math.floor(c / 8) * LAMP_GAP;
/** Numery lampek (0 = najwyższa, z lewej), na których dwa słowa się różnią. */
export function changedCols(a: number, b: number): number[] {
  const x = toBits(a, WORD_BITS);
  const y = toBits(b, WORD_BITS);
  return x.flatMap((v, i) => (v !== y[i] ? [i] : []));
}
function lampItems(id: string, value: number, y: number, halo: readonly number[]): BlockItem[] {
  const out: BlockItem[] = [];
  toBits(value, WORD_BITS).forEach((bit, c) => {
    if (halo.includes(c)) out.push({ key: `${id}h${c}`, pos: [lampX(c), y, -0.1], size: LAMP_SIZE * 1.5, color: 'orange', opacity: 0.95 });
    out.push({ key: `${id}c${c}`, pos: [lampX(c), y, 0], size: LAMP_SIZE, color: bit ? 'accent' : 'muted', opacity: bit ? 1 : 0.45, glow: bit === 1 || undefined, tags: ['lampka'] });
  });
  return out;
}

export interface RowSpec {
  id: string;
  y: number;
  value: number;
  /** Opis rzędu (nad lampkami w trybie szerokim, nad liczbą w ciasnym). */
  name: string;
  halo?: readonly number[];
  /** Dopisek pod liczbą (tylko tryb szeroki). */
  note?: string;
}
function rowParts(r: RowSpec, wide: boolean): { items: BlockItem[]; labels: LabelItem[] } {
  const items = lampItems(r.id, r.value, r.y, r.halo ?? []);
  const labels = wide
    ? [label(`${r.id}-op`, -10.5, r.y + 1, r.name), label(`${r.id}-hex`, -10.5, r.y + 0.05, `0x${hexPlain(r.value)}`, 'value'), ...(r.note ? [label(`${r.id}-nt`, -10.5, r.y - 0.85, r.note, 'muted')] : [])]
    : [label(`${r.id}-op`, -10.5, r.y + 0.35, r.name), label(`${r.id}-hex`, -10.5, r.y - 0.45, `0x${hexPlain(r.value)}`, 'value')];
  return { items, labels };
}

// ───────────────────────────── kroki 1–2: tablica i wskaźnik ─────────────────────────────

export interface BoardSceneOpts extends BoardOpts {
  pointer: number;
  rows: RowSpec[];
  notes: Note[];
  /** Dwie kreski ze słów 1 i 397 do słowa 0 (przekręcenie) i ich krycie 0…1. */
  links?: number;
  caption: string;
}
export function boardScene(o: BoardSceneOpts): SceneSpec {
  const b = BOARD_STEPS;
  const marks: Record<number, Color> = { ...o.marks, [o.pointer]: 'accent' };
  const rows = o.rows.map((r) => rowParts(r, false));
  const links: LineSeries[] = (o.links ?? 0) > 0
    ? [1, 397].map((w) => ({ key: `z${w}`, points: [wordPos(b, w), wordPos(b, 0)].map((p) => [p[0], p[1], 0.25] as Vec3), color: 'highlight' as Color, width: 2, dashed: true, opacity: o.links }))
    : [];
  return assemble(CAM, [
    boardBlocks(b, { ...o, marks }),
    blocks('lampki', 'sphere', rows.flatMap((r) => r.items)),
    { kind: 'lines', id: 'linie', series: links },
    { kind: 'labels', id: 'podpisy', items: [...rows.flatMap((r) => r.labels), ...noteColumn(boardRight(b) + 0.6, 9.3, o.notes)] },
  ], { caption: o.caption });
}

// ───────────────────────────── krok 3: cztery kroki wygładzania ─────────────────────────────

/** Opisy pięciu rzędów wygładzania (słowo stanu i cztery kroki). */
export const TEMPER_NAMES = [
  'słowo stanu',
  `krok 1: XOR z tym samym słowem przesuniętym w prawo o ${SHIFTS[0]} lampek`,
  `krok 2: XOR z przesuniętym w lewo o ${SHIFTS[1]} i zamaskowanym ${hex(MASK_B)}`,
  `krok 3: XOR z przesuniętym w lewo o ${SHIFTS[2]} i zamaskowanym ${hex(MASK_C)}`,
  `krok 4: XOR z tym samym słowem przesuniętym w prawo o ${SHIFTS[3]} lampek`,
];
export interface TemperSceneOpts {
  words: number[];
  names: string[];
  caption: string;
}
export function temperScene(o: TemperSceneOpts): SceneSpec {
  const ys = [6.9, 3.45, 0, -3.45, -6.9];
  const parts = o.words.map((w, k) =>
    rowParts({ id: `r${k}`, y: ys[k], value: w, name: o.names[k], halo: k > 0 ? changedCols(o.words[k - 1], w) : [], note: `${ones(w)} zapalonych lampek` }, true));
  return assemble(CAM, [
    blocks('lampki', 'sphere', parts.flatMap((p) => p.items)),
    { kind: 'labels', id: 'podpisy', items: parts.flatMap((p) => p.labels) },
  ], { caption: o.caption });
}

// ───────────────────────────── krok 4: udział jedynek w paczce ─────────────────────────────

interface ChartBox {
  x0: number;
  x1: number;
  yBase: number;
  yTop: number;
}
const CHART_WIDE: ChartBox = { x0: -7.8, x1: 10, yBase: -7.8, yTop: 0.4 };
const CHART_COMPACT: ChartBox = { x0: -7.8, x1: 10, yBase: -5.2, yTop: 0.6 };
const Y_MAX = 55;

export interface Level {
  pct: number;
  label: string;
  color?: Color;
}
export interface WarmSceneOpts {
  wide: boolean;
  xMax: number;
  /** shares[b] = udział jedynek w paczce b. */
  shares: ArrayLike<number>;
  /** Do której paczki rysujemy krzywą (krzywa ma stale tyle punktów — reszta stoi w głowie). */
  upto: number;
  /** Zapalone lampki w słowach — obraz tablicy; null = bez tablicy. */
  pops: ArrayLike<number> | null;
  color: Color;
  /** Poziomy: kreski poziome z podpisem (50% = uczciwy generator). */
  levels: Level[];
  notes: Note[];
  caption: string;
  /** Podpis osi poziomej. */
  xTitle: string;
}
export function warmScene(o: WarmSceneOpts): SceneSpec {
  const ch = o.wide ? CHART_WIDE : CHART_COMPACT;
  const cam = o.wide ? CAM : CAM_SMALL;
  const board = o.wide ? BOARD_WIDE : BOARD_TINY;
  const px = (b: number): number => ch.x0 + (b / o.xMax) * (ch.x1 - ch.x0);
  const py = (pct: number): number => ch.yBase + (pct / Y_MAX) * (ch.yTop - ch.yBase);
  const head = Math.min(o.upto, o.xMax);
  const points: Vec3[] = drawnBatches(o.xMax).map((b) => {
    const at = Math.min(b, head);
    return [px(at), py((at >= 1 ? o.shares[at] : 0) * 100), 0.2];
  });
  const headShare = head >= 1 ? o.shares[head] * 100 : 0;
  const series: LineSeries[] = [
    { key: 'krzywa', points, color: o.color, width: 3, tags: ['krzywa'] },
    ...o.levels.map((l, i) => ({ key: `p${i}`, points: [[ch.x0, py(l.pct), 0.1], [ch.x1, py(l.pct), 0.1]] as Vec3[], color: l.color ?? ('accent' as Color), width: 2, dashed: true })),
  ];
  const labels: LabelItem[] = [
    ...o.levels.map((l, i) => label(`lv${i}`, ch.x1, py(l.pct) + 0.45, l.label, 'normal', l.color ?? 'accent', 'right')),
    ...noteColumn(o.wide ? boardRight(board) + 0.7 : boardRight(board) + 0.6, o.wide ? 9.2 : 6.6, o.notes, o.wide ? 0.9 : 0.85),
  ];
  return assemble(cam, [
    o.pops ? boardBlocks(board, { pops: o.pops }) : blocks('tablica', 'box', []),
    blocks('lampki', 'sphere', head >= 1 ? [{ key: 'glowa', pos: [px(head), py(headShare), 0.3], size: 0.45, color: 'accent' }] : []),
    { kind: 'lines', id: 'linie', series },
    { kind: 'axis', id: 'os-x', from: [ch.x0, ch.yBase, 0], to: [ch.x1, ch.yBase, 0], ticks: axisTicks([0, o.xMax], 5, fmtInt), title: o.xTitle },
    { kind: 'axis', id: 'os-y', from: [ch.x0, ch.yBase, 0], to: [ch.x0, ch.yTop, 0], ticks: axisTicks([0, Y_MAX], 5, (v) => `${fmtInt(v)}%`), tickDir: [-1, 0, 0], title: 'udział jedynek w paczce' },
    { kind: 'labels', id: 'podpisy', items: labels },
  ], { caption: o.caption });
}
export const shareText = (share: number): string => fmtPct(share, 1);

// ───────────────────────────── kroki 5–6: atak ─────────────────────────────

export interface AttackSceneOpts {
  wide: boolean;
  /** Pokazuj liczby szesnastkowe pod i nad identyfikatorami (tylko tryb szeroki). */
  hexLabels: boolean;
  observed: number;
  /** Czy słowo okna (0…623) jest odtworzone, i ile ich jest. */
  known: (j: number) => boolean;
  knownCount: number;
  recovered: Uint32Array;
  actual: number[];
  predicted: number[];
  /** Ile par identyfikatorów pokazać (0…10). */
  shown: number;
  /** Stan odtworzony w całości (pomarańczowa ramka wokół tablicy). */
  full: boolean;
  /** Pasek postępu i napisy po prawej stronie tablicy (w kroku z tabelą bilansu wyłączone). */
  info: boolean;
  caption: string;
  overlays?: OverlaySpec[];
}
export function attackScene(o: AttackSceneOpts): SceneSpec {
  const wide = o.wide;
  const b = wide ? BOARD_WIDE : BOARD_COMPACT;
  const cam = wide ? CAM : CAM_SMALL;
  const right = boardRight(b) + 0.7;
  const barW = 10.2 - right;
  const frac = Math.min(1, o.observed / WORDS);
  const pops = Array.from(o.recovered, (w) => ones(w));
  const yb = wide ? { title: 8.4, bar: 7.5, a: [0.6, -0.6, -1.8], b: [-6, -7.2, -8.5], notes: 6.3 } : { title: 6.4, bar: 5.5, a: [-0.9, 0, -2.3], b: [-5.5, 0, -6.9], notes: 4.4 };
  const n = o.predicted.length;
  const xs = Array.from({ length: n }, (_, i) => -9.45 + i * 2.1);
  const size = 1.1;
  const items: BlockItem[] = o.info ? [
    { key: 'pasek-tlo', pos: [right + barW / 2, yb.bar, 0], size: [barW, 0.45, 0.2], color: 'neutral', opacity: 0.3 },
    { key: 'pasek', pos: [right + (barW * frac) / 2, yb.bar, 0.05], size: [Math.max(0.001, barW * frac), 0.45, 0.2], color: o.full ? 'accent' : 'orange' },
  ] : [];
  const labels: LabelItem[] = [
    ...(o.info ? [
      label('t0', right, yb.title, `zaobserwowano ${fmtInt(o.observed)} z ${fmtInt(WORDS)} wyników`, 'value'),
      label('t1', right, yb.notes, `odtworzone słowa stanu: ${fmtInt(o.knownCount)} z ${fmtInt(WORDS)}`),
      label('t2', right, yb.notes - 0.9, o.full ? 'stan odtworzony' : 'stan niepełny — brakuje słów', 'normal', o.full ? 'accent' : 'orange'),
    ] : []),
    label('ta', -10.5, yb.a[0], 'identyfikatory prawdziwe (następne po obserwowanych)', 'normal'),
    label('tb', -10.5, yb.b[2], 'identyfikatory przewidziane z odtworzonego stanu', 'normal'),
  ];
  const yA = yb.a[2];
  const yB = yb.b[0];
  const lines: LineSeries[] = [];
  for (let i = 0; i < n; i++) {
    const shown = i < o.shown;
    const match = o.predicted[i] === o.actual[i];
    items.push({ key: `a${i}`, pos: [xs[i], yA, 0], size: [size, size, 0.2], color: shown ? 'blue' : 'neutral', opacity: shown ? 1 : 0.25 });
    items.push({ key: `b${i}`, pos: [xs[i], yB, 0], size: [size, size, 0.2], color: shown ? (match ? 'blue' : 'orange') : 'neutral', opacity: shown ? 1 : 0.25 });
    if (shown && match) lines.push({ key: `m${i}`, points: [[xs[i], yA - size / 2 - 0.05, 0.1], [xs[i], yB + size / 2 + 0.05, 0.1]], color: 'accent', width: 3 });
    if (shown && o.hexLabels && wide) {
      // sąsiednie liczby na przemian wyżej i niżej, żeby ośmiocyfrowe zapisy się nie stykały
      const dy = i % 2 === 0 ? 0.2 : -0.35;
      labels.push(label(`ha${i}`, xs[i], yb.a[1] + dy, hexPlain(o.actual[i]), 'muted', undefined, 'center'));
      labels.push(label(`hb${i}`, xs[i], yb.b[1] + dy, hexPlain(o.predicted[i]), 'muted', undefined, 'center'));
    }
  }
  const w = COLS * b.cell;
  const h = ROWS * b.cell;
  return assemble(cam, [
    boardBlocks(b, { pops, known: o.known }),
    blocks('klocki', 'box', items),
    { kind: 'plane', id: 'ramka', center: [b.ox + w / 2, b.top - h / 2, -0.2], size: [w + 0.3, h + 0.3], normal: 'z', color: 'orange', opacity: o.full ? 0.12 : 0, outline: true },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ], { caption: o.caption, overlays: o.overlays });
}
