/**
 * Lekcja 8.D4 — kluczowy obraz: macierz par. Na przekątnej build i jego średnia; nad przekątną różnica średnich
 * „wiersz − kolumna” z wartością p (albo „ponad próg”) i paskiem długości tej różnicy z kreską progu Tukeya;
 * pod przekątną przedział tej samej pary z kreską zera. Układ w pikselach obszaru (lewa kolumna kadru kroków,
 * obok nakładki „karta testu”); ta sama funkcja rysuje macierz w piaskownicy i w pułapce 1.
 */
import { fmtFixed, fmtSigned } from '../../engine/format';
import { frameBounds, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { CARD_AREA, CARD_CAMERA } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, Vec3 } from '../../engine/types';

export interface MatrixGeom {
  cam: CameraSpec;
  area: PixelArea;
  /** Lewy górny róg macierzy (px od lewej i od góry kadru). */
  x0: number;
  y0: number;
  cellW: number;
  cellH: number;
}

export interface MatrixData {
  /** Podpisy na przekątnej („build 1.4”). */
  names: string[];
  means: number[];
  unit: string;
  /** Pary w kolejności (0,1), (0,2), …: różnica wiersz − kolumna. */
  diffs: number[];
  showDiffs: boolean;
  /** Drugi wiersz kratki nad przekątną (np. „p = 0,068”); null — pusto. */
  pTexts: Array<string | null> | null;
  /** Przedziały pod przekątną; null — brak. */
  intervals: Array<[number, number] | null> | null;
  /** 0…1 — jak daleko urosły paski różnic (0 = niewidoczne). */
  bars: number;
  threshold: number | null;
  /** Kratki ponad progiem (kolor accent i napis w pTexts); null — jeszcze bez oceny. */
  over: boolean[] | null;
  /** Indeks pary wyróżnionej tagiem „para-max”. */
  top?: number;
  /** Wartość, przy której pasek wypełnia kratkę (ms). */
  barMax: number;
  /** Połowa zakresu osi przedziału w kratce (ms). */
  ciHalf: number;
  legend?: boolean;
}

export const STEP_GEOM: MatrixGeom = { cam: CARD_CAMERA, area: CARD_AREA, x0: 14, y0: 40, cellW: 86, cellH: 56 };

export function pxMap(cam: CameraSpec, area: PixelArea): (x: number, y: number, z?: number) => Vec3 {
  const b = frameBounds(cam, area);
  const u = unitsPerPixel(cam, area);
  return (x, y, z = 0) => [b.left + x * u, b.top - y * u, z];
}

export const pairTag = (a: number, b: number): string => `para-${a}-${b}`;

/** Aktorzy macierzy par (stałe id i klucze przy danym k — kratki chowają się przezroczystością). */
export function matrixActors(d: MatrixData, g: MatrixGeom): ActorSpec[] {
  const P = pxMap(g.cam, g.area);
  const u = unitsPerPixel(g.cam, g.area);
  const k = d.names.length;
  const cells: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const bars: BlockItem[] = [];
  const rulers: LineSeries[] = [];
  const cis: LineSeries[] = [];
  let pi = 0;
  const pairAt = new Map<string, number>();
  for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) pairAt.set(`${a}-${b}`, pi++);
  for (let r = 0; r < k; r++) {
    for (let c = 0; c < k; c++) {
      const left = g.x0 + c * g.cellW;
      const top = g.y0 + r * g.cellH;
      const cx = left + g.cellW / 2;
      const center = P(cx, top + g.cellH / 2, -0.02);
      const size: Vec3 = [(g.cellW - 4) * u, (g.cellH - 4) * u, 0.02];
      if (r === c) {
        cells.push({ key: `k${r}-${c}`, pos: center, size, color: 'floor', opacity: 0.6 });
        labels.push({ key: `n${r}`, pos: P(cx, top + 16, 0.05), text: d.names[r], style: 'muted', anchor: 'center', keepLit: true });
        labels.push({ key: `m${r}`, pos: P(cx, top + 36, 0.05), text: `${fmtFixed(d.means[r], 1)} ${d.unit}`, style: 'value', anchor: 'center', keepLit: true });
        continue;
      }
      const a = Math.min(r, c);
      const b = Math.max(r, c);
      const i = pairAt.get(`${a}-${b}`)!;
      const tags = [pairTag(a, b), ...(d.top === i ? ['para-max'] : [])];
      if (r < c) {
        const over = d.over ? d.over[i] : false;
        cells.push({ key: `k${r}-${c}`, pos: center, size, color: over ? 'accent' : 'neutral', opacity: !d.showDiffs ? 0.05 : over ? 0.3 : 0.12, tags });
        const diff = d.diffs[i];
        labels.push({ key: `d${a}-${b}`, pos: P(cx, top + 14, 0.05), text: fmtSigned(diff, 1), style: 'value', anchor: 'center', opacity: d.showDiffs ? 1 : 0, tags });
        const pt = d.pTexts?.[i] ?? null;
        labels.push({ key: `p${a}-${b}`, pos: P(cx, top + 33, 0.05), text: pt ?? '—', style: 'muted', anchor: 'center', opacity: pt ? 1 : 0, tags });
        const inner = g.cellW - 16;
        const len = Math.max(0.5, Math.min(1, Math.abs(diff) / d.barMax) * inner * d.bars);
        bars.push({ key: `b${a}-${b}`, pos: P(left + 8 + len / 2, top + 46, 0.03), size: [len * u, 5 * u, 0.02], color: 'orange', opacity: d.bars > 0 ? 1 : 0, tags });
        const tx = left + 8 + Math.min(1, (d.threshold ?? 0) / d.barMax) * inner;
        rulers.push({ key: `r${a}-${b}`, points: [P(tx, top + 40, 0.06), P(tx, top + 53, 0.06)], color: 'blue', width: 3, opacity: d.threshold === null ? 0 : 1, tags });
      } else {
        cells.push({ key: `k${r}-${c}`, pos: center, size, color: 'grid', opacity: 0.12, tags });
        const ci = d.intervals?.[i] ?? null;
        const half = g.cellW / 2 - 7;
        const xOf = (v: number): number => cx + (Math.max(-d.ciHalf, Math.min(d.ciHalf, v)) / d.ciHalf) * half;
        cis.push({ key: `z${a}-${b}`, points: [P(cx, top + 18, 0.04), P(cx, top + 42, 0.04)], color: 'ink', width: 1, opacity: ci ? 0.8 : 0, tags });
        cis.push({ key: `c${a}-${b}`, points: [P(xOf(ci ? ci[0] : 0), top + 30, 0.05), P(xOf(ci ? ci[1] : 0), top + 30, 0.05)], color: 'orange', width: 4, opacity: ci ? 1 : 0, tags });
      }
    }
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'kratki', shape: 'box', items: cells },
    { kind: 'blocks', id: 'paski', shape: 'box', items: bars },
    { kind: 'lines', id: 'linijka', series: rulers },
    { kind: 'lines', id: 'przedzialy', series: cis },
    { kind: 'labels', id: 'macierz', items: labels },
  ];
  if (d.legend !== false) {
    const y = g.y0 + k * g.cellH;
    actors.push({
      kind: 'labels',
      id: 'legenda',
      items: [
        { key: 'l1', pos: P(g.x0, y + 12, 0.05), text: 'nad przekątną: różnica wiersz − kolumna', style: 'muted', anchor: 'left' },
        { key: 'l2', pos: P(g.x0, y + 29, 0.05), text: 'pod przekątną: przedział różnicy, pion = 0', style: 'muted', anchor: 'left', opacity: d.intervals ? 1 : 0 },
        { key: 'l3', pos: P(g.x0, y + 46, 0.05), text: 'pasek: różnica; niebieska kreska: próg', style: 'muted', anchor: 'left', opacity: d.threshold === null ? 0 : 1 },
      ],
    });
  }
  return actors;
}

/** Ile miejsca (px) zajmuje macierz z legendą — do testów układu. */
export const matrixHeight = (k: number, g: MatrixGeom): number => k * g.cellH + 56;
