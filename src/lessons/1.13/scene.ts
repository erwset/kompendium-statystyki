/**
 * Lekcja 1.13 — budowa obrazu: płaska belka-waga z klockami-sesjami, punkt podparcia i znaczniki innych średnich.
 * Czyste funkcje: opis wyglądu (BeamLook) → aktorzy SceneSpec. Ten sam rysunek służy krokom, piaskownicy,
 * pułapkom i zadaniom (różnią się układem `Layout` i kamerą).
 *
 * Układ: oś czasu klatki (albo odsetka) na y = axisY; belka — gruba linia na y = beamY; klocki stoją na belce
 * w miejscu swojej wartości. Pole klocka ∝ waga (bok ∝ √udział wagi), więc „cięższy” jest widocznie większy.
 * Klocki, które zachodzą na siebie w poziomie, stają jeden na drugim. Punkt podparcia — trójkąt `accent`
 * (w części 1 `accent` = średnia) od osi do belki; inne średnie — niskie trójkąty `muted` przy osi z podpisem
 * w osobnym wierszu pod osią.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, TableOverlay } from '../../engine/types';
import { simpleFraction } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
export const graczy = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
/** Milisekundy z podaną liczbą miejsc. */
export const ms = (v: number, d: number): string => `${fmtFixed(v, d)} ms`;
/** Waga jako ułamek prosty („1/2”), liczba całkowita albo liczba z dwoma miejscami. */
export function weightText(w: number): string {
  const f = simpleFraction(w);
  if (f && (f[1] === 1 || f[1] <= 6)) return f[1] === 1 ? fmtInt(f[0]) : `${fmtInt(f[0])}/${fmtInt(f[1])}`;
  return fmtNum(w, 2);
}

// ───────────────────────────── układ i kamery ─────────────────────────────

export interface Layout {
  x0: number;
  x1: number;
  beamY: number;
  axisY: number;
  /** Bok klocka o udziale wagi 1 (bok = K × √udział). */
  K: number;
}

/** Kroki i piaskownica (ok. 684 × 631 px): widoczna wysokość ok. 21,2 jednostki. */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.2, viewWidth: 23 };
export const MAIN: Layout = { x0: -10.5, x1: 10.5, beamY: -1.8, axisY: -4.8, K: 3 };
/** Lewy górny róg kadru kroków (podpisy-nagłówki). */
export const TOP_LEFT = { x: -11.2, y: 9.8, row: 0.8 };

/** Pułapki (ok. 667 × 450 px) i zadania (ok. 624 × 470 px). */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0.6, 30], target: [0, 0.6, 0], viewHeight: 17.2, viewWidth: 23 };
export const SMALL: Layout = { x0: -10.5, x1: 10.5, beamY: -0.6, axisY: -3.4, K: 3 };
export const SMALL_TOP = { x: -11.2, y: 8.2, row: 0.75 };

const BEAM_HALF = 0.07;
const ROW_NAMES = 1.5;
const ROW_MARK0 = 2.4;
const ROW_MARK = 0.75;

// ───────────────────────────── opis wyglądu ─────────────────────────────

export interface BeamItem {
  key: string;
  value: number;
  weight: number;
  color?: Color;
  tags: string[];
  /** Podpis nad klockiem (np. „s1”). */
  label?: string;
  info: string;
}

export interface Marker {
  key: string;
  value: number;
  /** Podpis w wierszu pod osią (np. „po sesjach: 18,5 ms”). */
  text: string;
  /** Numer wiersza pod osią (0, 1, 2…). */
  row: number;
  tags?: string[];
}

export interface BeamLook {
  layout: Layout;
  domain: [number, number];
  items: BeamItem[];
  /** Punkt podparcia: wartość (NaN = brak), krycie i podpis obok trójkąta. */
  fulcrum: { value: number; opacity: number; text?: string };
  markers?: Marker[];
  /** Podpisy grup (graczy) pod osią w miejscu wartości. */
  groups?: Array<{ key: string; value: number; text: string; tags?: string[] }>;
  axisTitle: string;
  tickFormat?: (v: number) => string;
  /** Najmniejsza widoczna szerokość klocka (żeby klocek o małej wadze nie znikał). */
  minSide?: number;
  /** Podpis klocka, na którym coś stoi: z lewej (domyślnie) albo wcale (piaskownica: układ dowolny). */
  hideCovered?: boolean;
}

export interface Placed {
  item: BeamItem;
  x: number;
  side: number;
  bottom: number;
  /** Czy coś stoi na tym klocku. */
  covered: boolean;
}

/** Położenia klocków: bok ∝ √udział wagi; klocki zachodzące na siebie w poziomie stają jeden na drugim. */
export function placeItems(l: BeamLook): Placed[] {
  const x = linearScale(l.domain, [l.layout.x0, l.layout.x1]);
  const total = l.items.reduce((a, it) => a + Math.max(0, it.weight), 0);
  const placed: Placed[] = [];
  for (const it of l.items) {
    const share = total > 0 ? Math.max(0, it.weight) / total : 0;
    const side = share > 0 ? Math.max(l.layout.K * Math.sqrt(share), l.minSide ?? 0.12) : 0;
    const xc = x(Math.min(Math.max(it.value, l.domain[0]), l.domain[1]));
    let bottom = l.layout.beamY + BEAM_HALF;
    if (side > 0) {
      for (const p of placed) {
        if (p.side > 0 && Math.abs(p.x - xc) < (p.side + side) / 2 - 1e-6) {
          if (p.bottom + p.side > bottom) bottom = p.bottom + p.side;
        }
      }
      for (const p of placed) {
        if (p.side > 0 && Math.abs(p.x - xc) < (p.side + side) / 2 - 1e-6 && Math.abs(p.bottom + p.side - bottom) < 1e-6) p.covered = true;
      }
    }
    placed.push({ item: it, x: xc, side, bottom, covered: false });
  }
  return placed;
}

function triangle(xf: number, yBase: number, yTop: number, half: number, z: number): [number, number, number][] {
  return [
    [xf - half, yBase, z],
    [xf, yTop, z],
    [xf + half, yBase, z],
    [xf - half, yBase, z],
  ];
}

/** Aktorzy belki: klocki, linie (belka, podparcie, znaczniki), oś i podpisy. `extraLabels` dopisuje się do podpisów. */
export function beamActors(l: BeamLook, extraLabels: LabelItem[] = []): ActorSpec[] {
  const L = l.layout;
  const x = linearScale(l.domain, [L.x0, L.x1]);
  const placed = placeItems(l);
  const blocks: BlockItem[] = placed.map((p) => {
    const s = Math.max(p.side, 0.001);
    return {
      key: p.item.key,
      pos: [p.x, p.bottom + s / 2, 0],
      size: [s, s, 0.3],
      color: p.item.color ?? 'blue',
      opacity: p.side > 0 ? 1 : 0,
      tags: p.item.tags,
      info: p.item.info,
    };
  });

  const fv = l.fulcrum.value;
  const hasF = Number.isFinite(fv);
  const xf = hasF ? x(Math.min(Math.max(fv, l.domain[0]), l.domain[1])) : (L.x0 + L.x1) / 2;
  const series: LineSeries[] = [
    { key: 'belka', points: [[L.x0 - 0.3, L.beamY, 0], [L.x1 + 0.3, L.beamY, 0]], color: 'ink', width: 7, tags: ['belka'] },
    { key: 'podparcie', points: triangle(xf, L.axisY, L.beamY - BEAM_HALF, 0.55, 0.06), color: 'accent', width: 3, opacity: hasF ? l.fulcrum.opacity : 0, tags: ['srednia'] },
  ];
  for (const m of l.markers ?? []) {
    const xm = x(Math.min(Math.max(m.value, l.domain[0]), l.domain[1]));
    series.push({ key: `znacznik-${m.key}`, points: triangle(xm, L.axisY, L.axisY + 1.1, 0.35, 0.03), color: 'muted', width: 2, tags: m.tags ?? [m.key] });
  }

  const labels: LabelItem[] = [];
  for (const p of placed) {
    if (!p.item.label || p.side <= 0 || (p.covered && l.hideCovered)) continue;
    const pos: [number, number, number] = p.covered ? [p.x - p.side / 2 - 0.12, p.bottom + p.side / 2, 0.1] : [p.x, p.bottom + p.side + 0.32, 0.1];
    labels.push({ key: `nad-${p.item.key}`, pos, text: p.item.label, style: 'muted', anchor: p.covered ? 'right' : 'center', tags: p.item.tags });
  }
  if (hasF && l.fulcrum.text && l.fulcrum.opacity > 0.05) {
    const right = xf < L.x1 - 3.2;
    labels.push({
      key: 'podparcie',
      pos: [right ? xf + 0.5 : xf - 0.5, L.beamY - 0.75, 0.1],
      text: l.fulcrum.text,
      style: 'value',
      color: 'accent',
      anchor: right ? 'left' : 'right',
      tags: ['srednia'],
      opacity: l.fulcrum.opacity,
    });
  }
  for (const g of l.groups ?? []) {
    labels.push({ key: `grupa-${g.key}`, pos: [x(g.value), L.axisY - ROW_NAMES, 0.1], text: g.text, style: 'normal', tags: g.tags });
  }
  for (const m of l.markers ?? []) {
    const xm = x(Math.min(Math.max(m.value, l.domain[0]), l.domain[1]));
    const right = xm < L.x1 - 7;
    labels.push({ key: `znacznik-${m.key}`, pos: [right ? xm - 0.3 : xm + 0.3, L.axisY - ROW_MARK0 - ROW_MARK * m.row, 0.1], text: m.text, style: 'muted', anchor: right ? 'left' : 'right', tags: m.tags ?? [m.key] });
  }
  labels.push({ key: 'os-tytul', pos: [L.x1, L.axisY + 0.45, 0.1], text: l.axisTitle, style: 'muted', anchor: 'right' });
  labels.push(...extraLabels);

  return [
    { kind: 'blocks', id: 'klocki', shape: 'box', items: blocks },
    { kind: 'lines', id: 'linie', series },
    { kind: 'axis', id: 'os', from: [L.x0, L.axisY, 0], to: [L.x1, L.axisY, 0], ticks: axisTicks(l.domain, 8, l.tickFormat ?? ((v) => fmtNum(v))) },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

/** Podpisy-nagłówki w lewym górnym rogu kadru, wiersz pod wierszem. */
export function headLines(lines: Array<{ key: string; text: string; style?: LabelItem['style']; color?: Color; tags?: string[] }>, top = TOP_LEFT): LabelItem[] {
  return lines.map((l, i) => ({ key: l.key, pos: [top.x, top.y - i * top.row, 0.1], text: l.text, style: l.style ?? (i === 0 ? 'title' : 'normal'), color: l.color, anchor: 'left', tags: l.tags, keepLit: i === 0 }));
}

/** Tabela w rogu: wiersze sesji (albo graczy) i kolumny z tekstem. */
export function cornerTable(title: string, columns: string[], rows: Array<{ header: string; cells: string[]; tag?: string; strong?: boolean }>): TableOverlay & { placement: 'corner' } {
  return {
    kind: 'table',
    id: 'tabela',
    title,
    placement: 'corner',
    columns,
    rows: rows.map((r) => ({ header: r.header, cells: r.cells.map((text) => ({ text, ...(r.tag ? { tag: r.tag } : {}), ...(r.strong ? { strong: true } : {}) })) })),
  };
}
