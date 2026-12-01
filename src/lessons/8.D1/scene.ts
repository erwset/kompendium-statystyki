/**
 * Lekcja 8.D1 — kluczowy obraz: tory buildów w 3D.
 *   klocek = sesja; oś x = czas klatki; głębia (z) = build — tory jeden za drugim;
 *   pionowa kreska `ink` w średniej ogólnej przecina wszystkie tory, w każdym torze krótka kreska średniej toru;
 *   nad klockiem pionowy kwadrat: od średniej ogólnej (rozrzut całkowity, `neutral`), od średniej toru (wewnątrz, niebieski),
 *   od średniej ogólnej do średniej toru (między, pomarańczowy); z boku dwie wieże: całkowita oraz wewnątrz + między.
 * Obrót kamery wokół osi poziomej robimy obrotem geometrii przy stałej kamerze ortograficznej szablonu karty
 * (rzut ortograficzny daje ten sam obraz): kąt 0 = widok z przodu (tory się zlewają), THETA_MAX = widok ze skosu.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { BANDS, CARD_AREA, CARD_CAMERA, type Band } from '../../engine/testCard';
import { frameBounds, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries } from '../../engine/types';
import { parts } from './model';

export const THETA_MAX = (25 * Math.PI) / 180;

/** Lewa kolumna kadru kroków (pasy TOP i MIDDLE razem). */
export const CARD_REGION: Band = { x0: BANDS.top.x0, x1: BANDS.top.x1, y0: BANDS.middle.y0, y1: BANDS.top.y1 };
export const CARD_UPP = unitsPerPixel(CARD_CAMERA, CARD_AREA);

export type SquareMode = 'none' | 'total' | 'within' | 'split';

export interface LanesOptions {
  region: Band;
  /** Jednostek sceny na piksel (marginesy na podpisy liczone w pikselach). */
  upp: number;
  /** Podpisy torów, np. „build 1.4”. */
  names: readonly string[];
  domain: [number, number];
  /** Kąt widoku: 0 = z przodu, THETA_MAX = skos. */
  theta: number;
  /** Krycie kresek średnich (torów i ogólnej). */
  means: number;
  /** Kwadraty „własne”: 0 = od średniej ogólnej (neutral), 1 = od średniej toru (niebieskie). */
  own: number;
  /** Krycie kwadratów własnych (0 = brak). */
  ownAlpha: number;
  /** Kwadraty pomarańczowe (między): skala 0…1. */
  between: number;
  /** Wieże: całkowita, część wewnątrz, część między (0…1 — wzrost). */
  towers: { total: number; within: number; between: number };
  /** Podpis u góry kolumny. */
  summary: string;
  /** Czy zostawić miejsce na kwadraty (stały układ między krokami). */
  squareRoom: boolean;
  id?: string;
}

const BLOCK_PX = 9;

/** Aktorzy torów (stałe klucze; elementy ukryte mają krycie 0). */
export function lanes(groups: ReadonlyArray<readonly number[]>, o: LanesOptions): ActorSpec[] {
  const id = o.id ?? 'tory';
  const r = o.region;
  const u = o.upp;
  const p = parts(groups);
  const xL = r.x0 + 84 * u;
  const xR = r.x1 - 84 * u;
  const x = linearScale(o.domain, [xL, xR]);
  const s = (xR - xL) / (o.domain[1] - o.domain[0]);
  const axisY = r.y0 + 66 * u;
  const b = BLOCK_PX * u;
  const base0 = axisY + 12 * u;
  const top = r.y1 - 26 * u;
  let maxSide = 0;
  groups.forEach((g, j) => g.forEach((v) => (maxSide = Math.max(maxSide, Math.abs(v - p.grand), Math.abs(v - p.means[j])))));
  const sqH = o.squareRoom ? maxSide * s * Math.cos(THETA_MAX) : 0;
  const k = groups.length;
  const laneGap = k > 1 ? Math.max(0, Math.min(40 * u, (top - base0 - b - sqH - 14 * u) / (k - 1))) : 0;
  const dz = laneGap / Math.sin(THETA_MAX);
  const cos = Math.cos(o.theta);
  const sin = Math.sin(o.theta);
  const lit = Math.max(0, (Math.sin(o.theta) / Math.sin(THETA_MAX) - 0.8) / 0.2);
  const baseOf = (j: number): number => base0 + j * dz * sin;
  const depth = (j: number, yLocal: number): number => -j * dz * cos + yLocal * sin;

  const blocks: BlockItem[] = [];
  const squares: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  groups.forEach((g, j) => {
    const m = p.means[j];
    g.forEach((v, i) => {
      blocks.push({ key: `s${j}-${i}`, pos: [x(v), baseOf(j) + (b / 2) * cos, depth(j, b / 2)], size: b, color: 'ink', tags: ['sesje'], info: `${o.names[j]}, sesja ${fmtInt(i + 1)}: ${fmtFixed(v, 1)} ms` });
      // kwadrat własny: od średniej ogólnej (o.own = 0) do średniej toru (o.own = 1), drugi bok przy klocku
      const from = p.grand + (m - p.grand) * o.own;
      const a = Math.abs(v - from) * s;
      const shown = o.ownAlpha > 0 && a > 1e-6;
      squares.push({
        key: `w${j}-${i}`,
        pos: [(x(v) + x(from)) / 2, baseOf(j) + (b + a / 2) * cos, depth(j, b + a / 2) + 0.002 * i],
        size: [Math.max(a, 0.001), Math.max(a * cos, 0.001), 0.01],
        color: o.own >= 0.5 ? 'blue' : 'neutral',
        opacity: shown ? 0.22 * o.ownAlpha : 0,
        tags: [o.own >= 0.5 ? 'wewnatrz' : 'calkowita'],
      });
      const c = Math.abs(m - p.grand) * s * o.between;
      squares.push({
        key: `m${j}-${i}`,
        pos: [(x(m) + x(p.grand)) / 2, baseOf(j) + (b + c / 2) * cos, depth(j, b + c / 2) + 0.001 + 0.002 * i],
        size: [Math.max(c, 0.001), Math.max(c * cos, 0.001), 0.01],
        color: 'orange',
        opacity: o.between > 0 && c > 1e-6 ? 0.12 : 0,
        tags: ['miedzy'],
      });
    });
    series.push({ key: `m${j}`, points: [[x(m), baseOf(j) - 3 * u, depth(j, 0) + 0.05], [x(m), baseOf(j) + 16 * u * cos, depth(j, 0) + 0.05]], color: 'ink', width: 3, opacity: o.means, tags: ['srednia-toru'] });
    labels.push({ key: `n${j}`, pos: [r.x0 + 80 * u, baseOf(j) + b / 2, 0], text: o.names[j], style: 'normal', anchor: 'right', opacity: lit, keepLit: true });
  });
  const gTop = baseOf(k - 1) + 18 * u * cos;
  series.push({ key: 'ogolna', points: [[x(p.grand), axisY, 0.3], [x(p.grand), gTop, 0.3]], color: 'ink', width: 2, opacity: 0.7 * o.means, tags: ['srednia-ogolna'] });

  // wieże: wysokość ∝ suma kwadratów (całkowita = najwyższa możliwa)
  const H = Math.min(top - base0 - 6 * u, 200 * u);
  const tw = 26 * u;
  const tx1 = xR + 30 * u;
  const tx2 = tx1 + 36 * u;
  const hT = (H * o.towers.total) || 0;
  const hW = ((H * p.within) / p.total) * o.towers.within;
  const hB = ((H * p.between) / p.total) * o.towers.between;
  const tower = (key: string, xc: number, y0: number, h: number, color: 'neutral' | 'blue' | 'orange', tag: string): BlockItem => ({
    key,
    pos: [xc, y0 + Math.max(h, 0.001) / 2, 0],
    size: [tw, Math.max(h, 0.001), tw],
    color,
    opacity: h > 1e-6 ? 0.85 : 0,
    tags: [tag],
  });
  const towers: BlockItem[] = [
    tower('T', tx1, base0, hT, 'neutral', 'calkowita'),
    tower('W', tx2, base0, hW, 'blue', 'wewnatrz'),
    tower('B', tx2, base0 + hW, hB, 'orange', 'miedzy'),
  ];
  labels.push({ key: 'summary', pos: [r.x0, r.y1 - 12 * u, 0], text: o.summary, style: 'normal', anchor: 'left', keepLit: true });

  const ticks = axisTicks(o.domain, Math.min(6, Math.round((o.domain[1] - o.domain[0]) / 2) + 1), (v) => fmtInt(v));
  return [
    { kind: 'axis', id: `${id}-os`, from: [xL, axisY, 0], to: [xR, axisY, 0], ticks, title: 'czas klatki sesji (ms)' },
    { kind: 'blocks', id: `${id}-sesje`, shape: 'box', items: blocks },
    { kind: 'blocks', id: `${id}-kwadraty`, shape: 'box', items: squares },
    { kind: 'blocks', id: `${id}-wieze`, shape: 'box', items: towers },
    { kind: 'lines', id: `${id}-srednie`, series },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Zakres osi z okrągłymi brzegami co 2 ms, obejmujący dane i co najmniej DOMAIN kroków. */
export function domainOf(groups: ReadonlyArray<readonly number[]>, min: [number, number]): [number, number] {
  let lo = min[0];
  let hi = min[1];
  for (const g of groups) for (const v of g) (lo = Math.min(lo, Math.floor(v / 2) * 2)), (hi = Math.max(hi, Math.ceil(v / 2) * 2));
  return [lo, hi];
}

/** Ustawienie obrazu w danym miejscu lekcji (do interpolacji w animacjach). */
export interface Pose {
  theta: number;
  means: number;
  own: number;
  ownAlpha: number;
  between: number;
  towers: { total: number; within: number; between: number };
  summary: string;
}

const lerpN = (a: number, b: number, t: number): number => a + (b - a) * t;

export function mixPose(a: Pose, b: Pose, t: number): Pose {
  return {
    theta: lerpN(a.theta, b.theta, t),
    means: lerpN(a.means, b.means, t),
    own: lerpN(a.own, b.own, t),
    ownAlpha: lerpN(a.ownAlpha, b.ownAlpha, t),
    between: lerpN(a.between, b.between, t),
    towers: { total: lerpN(a.towers.total, b.towers.total, t), within: lerpN(a.towers.within, b.towers.within, t), between: lerpN(a.towers.between, b.towers.between, t) },
    summary: t < 0.5 ? a.summary : b.summary,
  };
}

export const SPLIT_POSE: Omit<Pose, 'summary'> = { theta: THETA_MAX, means: 1, own: 1, ownAlpha: 1, between: 1, towers: { total: 1, within: 1, between: 1 } };

/** Tory w płaskim kadrze (pułapki, zadania, piaskownica): cały kadr bez marginesu 14 px. */
export function flatLanes(
  groups: ReadonlyArray<readonly number[]>,
  pose: Pose,
  cam: CameraSpec,
  area: PixelArea,
  names: readonly string[],
  domain: [number, number],
  id: string,
  o: { squareRoom?: boolean; rightPx?: number } = {},
): ActorSpec[] {
  const u = unitsPerPixel(cam, area);
  const f = frameBounds(cam, area);
  const region: Band = { x0: f.left + 14 * u, x1: f.right - (14 + (o.rightPx ?? 0)) * u, y0: f.bottom + 10 * u, y1: f.top - 8 * u };
  return lanes(groups, { region, upp: u, names, domain, squareRoom: o.squareRoom ?? true, id, ...pose });
}
