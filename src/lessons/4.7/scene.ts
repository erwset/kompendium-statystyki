/**
 * Lekcja 4.7 — sceny: rzędy lampek (kule), wagi, numery lampek, podpisy wartości po prawej.
 * Jedna funkcja `rowsScene` obsługuje kroki, piaskownicę, pułapki i zadania (różne układy `Layout`).
 * Klucze lampek: `r{rząd}c{kolumna}` — stałe dla pozycji; animacje przestawiają wartości, a lampki
 * w ruchu to osobne klocki „duchy”.
 */
import { lerp } from '../../engine/anim';
import { fmtInt } from '../../engine/format';
import type { BlockItem, CameraSpec, Color, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { toBits } from '../../stats/generators';
import { MEANINGS, W, hex } from './model';

export interface Layout {
  cam: CameraSpec;
  /** Środek lewej i prawej skrajnej lampki. */
  xl: number;
  xr: number;
  /** Lewy brzeg podpisów wartości. */
  labelX: number;
  /** Wysokości kolejnych rzędów. */
  ys: number[];
  /** Mnożnik odstępów między wierszami podpisów (mniejsze sceny: więcej jednostek na wiersz). */
  line?: number;
}

/** Kroki i piaskownica (684 × 631 px). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.4, viewWidth: 22 };
export const L1: Layout = { cam: CAM, xl: -8.2, xr: 3.7, labelX: 5.2, ys: [4] };
export const L2: Layout = { ...L1, ys: [5.6, 1.6] };
export const L3: Layout = { ...L1, ys: [5.6, 1.6, -2.4] };
/** Pułapki (667 × 450 px) i zadania (624 × 470 px): węższa scena, podpisy po prawej. */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 22 };

export interface Row {
  name: string;
  value: number;
  /** Szerokość słowa (domyślnie 8). */
  w?: number;
  /** Lampki z pomarańczową obwódką (kolumny, 0 = lewa). */
  halo?: number[];
  /** Rząd zakryty (zadanie): szare kule bez wartości. */
  cover?: boolean;
  /** Własny dopisek pod wartością (zamiast zapisu szesnastkowego). */
  note?: string;
  noteColor?: Color;
  /** Własne lampki (np. 8-bitowy obraz liczby ujemnej) zamiast `value`. */
  bits?: number[];
  /** Własny napis wartości. */
  valueText?: string;
}

export interface SceneOpts {
  caption: string;
  /** Wagi nad pierwszym rzędem (tylko 8 lampek). */
  weights?: boolean;
  /** Numery lampek pod wskazanym rzędem. */
  numbersUnder?: number;
  /** Znaczenia flag pod wskazanym rzędem (dla podanych numerów lampek). */
  meanings?: { row: number; bits: number[] };
  /** Napis działania po lewej stronie rzędu. */
  op?: { row: number; text: string };
  /** Dodatkowe podpisy. */
  notes?: LabelItem[];
  /** Rzędy wyniku pokazywane stopniowo w animacji (p = 0 → zgaszone, 1 → wynik). */
  reveal?: { rows: number[]; p: number };
  ghosts?: BlockItem[];
}

export const rowBits = (r: Row): number[] => r.bits ?? toBits(r.value, r.w ?? W);

/** Położenie kolumny c w słowie o szerokości w (przerwa co 4 lampki przy 8, co 8 przy szerszych). */
export function colX(c: number, w: number, L: Layout): number {
  const g = w <= 8 ? 4 : 8;
  const gap = w <= 8 ? 0.35 : 0.3;
  const gaps = Math.max(0, Math.ceil(w / g) - 1);
  const dx = (L.xr - L.xl - gaps * gap) / Math.max(1, w - 1);
  const cc = Math.min(Math.max(c, 0), w - 1);
  return L.xl + c * dx + Math.floor(cc / g) * gap;
}
export function lampSize(w: number, L: Layout): number {
  return Math.min(1.05, ((L.xr - L.xl) / Math.max(1, w - 1)) * 0.75);
}

/** Kolumny, w których dwa rzędy różnią się lampką. */
export function changedCols(a: number, b: number, w: number = W): number[] {
  const x = toBits(a, w);
  const y = toBits(b, w);
  return x.flatMap((v, i) => (v !== y[i] ? [i] : []));
}

export function rowsScene(rows: Row[], L: Layout, o: SceneOpts): SceneSpec {
  const lamps: BlockItem[] = [];
  const halos: BlockItem[] = [];
  const labels: LabelItem[] = [];
  rows.forEach((row, r) => {
    const w = row.w ?? W;
    const y = L.ys[r];
    const s = lampSize(w, L);
    const bits = rowBits(row);
    const rev = o.reveal?.rows.includes(r) ? o.reveal.p : 1;
    bits.forEach((b, c) => {
      const no = w - 1 - c;
      const on = !row.cover && b === 1 && rev >= 0.5;
      lamps.push({
        key: `r${r}c${c}`,
        pos: [colX(c, w, L), y, 0],
        size: s,
        color: row.cover ? 'neutral' : on ? 'accent' : 'muted',
        opacity: row.cover ? 0.35 : on ? 1 : 0.45,
        glow: on || undefined,
        info: row.cover ? `lampka ${no}: zakryta` : `lampka ${no}: ${b ? 'zapalona' : 'zgaszona'}`,
      });
    });
    for (const c of row.halo ?? []) {
      halos.push({ key: `r${r}c${c}`, pos: [colX(c, w, L), y, -0.5], size: s * 1.5, color: 'orange', opacity: 0.45 * rev });
    }
    if (row.name === '') return;
    const ln = L.line ?? 1;
    labels.push({ key: `n${r}`, pos: [L.labelX, y + 0.55 * ln, 0], text: row.name, style: 'muted', anchor: 'left' });
    labels.push({
      key: `v${r}`,
      pos: [L.labelX, y - 0.1 * ln, 0],
      text: row.cover ? '?' : (row.valueText ?? fmtInt(row.value)),
      style: 'value',
      anchor: 'left',
      opacity: rev,
    });
    const note = row.cover ? undefined : (row.note ?? hex(row.value, w));
    if (note) labels.push({ key: `h${r}`, pos: [L.labelX, y - 0.7 * ln, 0], text: note, style: 'muted', anchor: 'left', color: row.noteColor, opacity: rev });
  });
  const top = rows[0];
  if (o.weights && (top.w ?? W) === W) {
    for (let c = 0; c < W; c++) labels.push({ key: `wg${c}`, pos: [colX(c, W, L), L.ys[0] + 0.95, 0], text: fmtInt(2 ** (W - 1 - c)), style: 'muted' });
  }
  if (o.numbersUnder !== undefined) {
    const y = L.ys[o.numbersUnder] - 0.95;
    for (let c = 0; c < W; c++) labels.push({ key: `nr${c}`, pos: [colX(c, W, L), y, 0], text: String(W - 1 - c), style: 'muted' });
  }
  if (o.meanings) {
    const base = L.ys[o.meanings.row] - (o.numbersUnder === o.meanings.row ? 1.75 : 1.0);
    for (const no of o.meanings.bits) {
      const c = W - 1 - no;
      labels.push({ key: `zn${no}`, pos: [colX(c, W, L), base - (c % 2) * 0.7, 0], text: MEANINGS[no], style: 'muted', color: 'blue' });
    }
  }
  if (o.op) labels.push({ key: 'op', pos: [L.xl - 0.9, L.ys[o.op.row], 0], text: o.op.text, style: 'value', color: 'accent', anchor: 'right' });
  labels.push(...(o.notes ?? []));
  const actors: SceneSpec['actors'] = [
    { kind: 'blocks', id: 'obwodki', shape: 'sphere', items: halos },
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  if (o.ghosts) actors.push({ kind: 'blocks', id: 'duchy', shape: 'sphere', items: o.ghosts });
  return { camera: L.cam, actors, caption: o.caption };
}

// ───────────────────────────── duchy (lampki w ruchu) ─────────────────────────────

export type GhostKind = 'move' | 'lost' | 'wrap';
export interface GhostMove {
  key: string;
  from: [number, number];
  to: [number, number];
  kind: GhostKind;
  size: number;
}

/** Klocek ducha w chwili p (0…1): ruch po prostej, „wrap” po łuku; „lost” gaśnie pod koniec. */
export function ghostAt(g: GhostMove, p: number, fadeOut: number): BlockItem {
  const x = lerp(g.from[0], g.to[0], p);
  const arc = g.kind === 'wrap' ? 1.4 * Math.sin(Math.PI * p) : 0;
  const y = lerp(g.from[1], g.to[1], p) + arc;
  const lostFade = g.kind === 'lost' ? 1 - Math.max(0, (p - 0.5) / 0.5) : 1;
  const color: Color = g.kind === 'lost' ? 'orange' : g.kind === 'wrap' ? 'blue' : 'accent';
  const pos: Vec3 = [x, y, 0.4];
  return { key: g.key, pos, size: g.size, color, opacity: Math.max(0, Math.min(1, lostFade * (1 - fadeOut))) };
}
