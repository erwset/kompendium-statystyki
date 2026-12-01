/**
 * Lekcja 5.7 — scena płaska: trzy pionowe pasy (słaby / średni / mocny) o szerokości proporcjonalnej do liczby
 * sesji, w nich 500 klocków (1 klocek = 20 sesji, wysokość = średni czas klatki). Pomarańczowe znaczniki =
 * sesje wylosowane do próby. Pod pasami oś szacunków z kreską prawdy (`ink`, przerywana) i „wąsami”
 * szacunek ± 2 błędy standardowe dla schematów.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import { BLOCKS, BLOCK_TOTAL, CLASS_SD, H3, MIXED_SLOT, PER_BLOCK, SIZES, SHARES, blockValues, type Drawn } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };
export const CLASS_LABELS = ['słaby', 'średni', 'mocny'] as const;

const X0 = -8, X1 = 11, SLOT = (X1 - X0) / BLOCK_TOTAL, Y0 = -1.5, YS = 0.08, Y_MAX = 80;
const AX_X = -8.6, ROW_LABEL_X = -5.3, RX0 = -5, RX1 = 10;
const ROW_Y = [-3.7, -5.0, -6.3], RES_Y = -7.8, TRUTH_TOP = -3.0;
const LAB_Y = { title: 10.5, info: 9.5, count: 8.5, part: 7.5 };

const stripStart = (h: number): number => X0 + SLOT * (h === 0 ? 0 : h === 1 ? BLOCKS[0] : BLOCKS[0] + BLOCKS[1]);
const stripCenter = (h: number): number => stripStart(h) + (SLOT * BLOCKS[h]) / 2;
const blockX = (h: number, b: number, mix: number): number =>
  lerp(X0 + SLOT * (MIXED_SLOT[h][b] + 0.5), stripStart(h) + SLOT * (b + 0.5), mix);
const yOf = (ms: number): number => Y0 + Math.max(0, ms) * YS;

/** Wiersz pod pasami: schemat losowania i jego wąs. */
export interface Row {
  slot: 0 | 1 | 2;
  key: string;
  name: string;
  center: number;
  /** Połowa wąsa (2 błędy standardowe); null — sam szacunek bez wąsa. */
  half: number | null;
  est: number | null;
}

export interface ResultAxis {
  min: number;
  max: number;
  title: string;
  truth: number;
  truthText: string;
}

export interface SceneOpts {
  /** 0 — klocki wymieszane, 1 — pogrupowane w pasy (animacja kroku 1). */
  mix: number;
  sds?: readonly number[];
  sample?: Drawn | null;
  /** Liczby w próbie nad pasami (gdy inne niż w próbie, np. przydział bez losowania). */
  counts?: readonly number[] | null;
  parts?: readonly string[] | null;
  axis?: ResultAxis | null;
  rows?: Row[];
  caption: string;
  emphasize?: string[];
}

export function sceneOf(o: SceneOpts): SceneSpec {
  const sds = o.sds ?? CLASS_SD;
  const mix = o.mix;
  const blocks: BlockItem[] = [];
  for (const h of H3) {
    const vals = blockValues(h, sds[h]);
    for (let b = 0; b < BLOCKS[h]; b++) {
      const ht = Math.max(0.02, Math.max(0, vals[b]) * YS);
      blocks.push({ key: `${h}-${b}`, pos: [blockX(h, b, mix), Y0 + ht / 2, 0], size: [SLOT * 0.75, ht, 0.05], color: 'blue', tags: [`w${h}`],
        info: `${CLASS_LABELS[h]} sprzęt, ${fmtInt(PER_BLOCK)} sesji: ${fmtFixed(vals[b], 1)} ms` });
    }
  }
  const actors: ActorSpec[] = [];
  for (const h of H3) {
    const w = SLOT * BLOCKS[h];
    actors.push({ kind: 'plane', id: `pas-${h}`, center: [stripStart(h) + w / 2, Y0 + (Y_MAX * YS) / 2, -0.1], size: [w - 0.08, Y_MAX * YS],
      normal: 'z', color: 'floor', opacity: 0.55 * mix, outline: mix > 0.5, tags: [`w${h}`] });
  }
  actors.push(
    { kind: 'axis', id: 'os-ms', from: [AX_X, Y0, 0], to: [AX_X, Y0 + Y_MAX * YS, 0], ticks: axisTicks([0, Y_MAX], 4, (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'czas klatki sesji [ms]' },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: blocks },
  );
  const head: LabelItem[] = [{ key: 'all', pos: [(X0 + X1) / 2, LAB_Y.info, 0.3], text: `${fmtInt(BLOCK_TOTAL * PER_BLOCK)} sesji w Arenie`, style: 'title', opacity: Math.max(0, 1 - 2 * mix), keepLit: true }];
  for (const h of H3) {
    const x = stripCenter(h);
    head.push(
      { key: `t${h}`, pos: [x, LAB_Y.title, 0.3], text: CLASS_LABELS[h], style: 'title', opacity: Math.max(0, 2 * mix - 1), keepLit: true, tags: [`w${h}`] },
      { key: `i${h}`, pos: [x, LAB_Y.info, 0.3], text: `${fmtInt(SIZES[h])} sesji · ${fmtPct(SHARES[h])}`, style: 'muted', opacity: Math.max(0, 2 * mix - 1), keepLit: true, tags: [`w${h}`] },
    );
    const n = o.counts ?? o.sample?.alloc;
    if (n) head.push({ key: `n${h}`, pos: [x, LAB_Y.count, 0.3], text: `próba: ${fmtInt(n[h])}`, style: 'value', color: 'orange', tags: ['proba', `w${h}`] });
    if (o.parts) head.push({ key: `p${h}`, pos: [x, LAB_Y.part, 0.3], text: `wkład ${o.parts[h]}`, style: 'muted', tags: ['wklad', `w${h}`] });
  }
  actors.push({ kind: 'labels', id: 'naglowki', items: head });
  if (o.sample) {
    const dots: BlockItem[] = [];
    for (const h of H3) {
      const vals = blockValues(h, sds[h]);
      o.sample.blocks[h].forEach((b, i) => dots.push({ key: `${h}-${i}`, pos: [blockX(h, b, 1), yOf(vals[b]), 0.2], size: [0.16, 0.16, 0.1], color: 'orange', tags: ['proba', `w${h}`] }));
    }
    actors.push({ kind: 'blocks', id: 'proba', shape: 'sphere', items: dots });
  }
  let clipped = false;
  if (o.axis) {
    const ax = o.axis;
    const xr = (v: number): number => RX0 + ((v - ax.min) / (ax.max - ax.min)) * (RX1 - RX0);
    const clip = (v: number): number => {
      const c = Math.min(ax.max, Math.max(ax.min, v));
      if (c !== v) clipped = true;
      return xr(c);
    };
    actors.push(
      { kind: 'axis', id: 'os-wyniki', from: [RX0, RES_Y, 0], to: [RX1, RES_Y, 0], ticks: axisTicks([ax.min, ax.max], 6, (v) => fmtInt(v)), title: ax.title },
      { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[xr(ax.truth), RES_Y, 0.1], [xr(ax.truth), TRUTH_TOP, 0.1]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] },
    );
    const rows = o.rows ?? [];
    const whisk: LineSeries[] = [], marks: BlockItem[] = [];
    const labels: LabelItem[] = [{ key: 'prawda', pos: [xr(ax.truth), TRUTH_TOP + 0.4, 0.3], text: ax.truthText, style: 'muted', tags: ['prawda'] }];
    for (const r of rows) {
      const y = ROW_Y[r.slot];
      labels.push({ key: r.key, pos: [ROW_LABEL_X, y, 0.3], text: r.name, style: 'muted', anchor: 'right', tags: [r.key] });
      if (r.half !== null) {
        const a = clip(r.center - r.half), b = clip(r.center + r.half);
        whisk.push(
          { key: `${r.key}-w`, points: [[a, y, 0.1], [b, y, 0.1]], color: 'orange', width: 3, opacity: 0.7, tags: [r.key] },
          { key: `${r.key}-a`, points: [[a, y - 0.25, 0.1], [a, y + 0.25, 0.1]], color: 'orange', width: 3, opacity: 0.7, tags: [r.key] },
          { key: `${r.key}-b`, points: [[b, y - 0.25, 0.1], [b, y + 0.25, 0.1]], color: 'orange', width: 3, opacity: 0.7, tags: [r.key] },
        );
      }
      if (r.est !== null) marks.push({ key: r.key, pos: [clip(r.est), y, 0.2], size: [0.32, 0.32, 0.1], color: 'orange', tags: [r.key], info: `szacunek z tej próby` });
    }
    if (whisk.length > 0) actors.push({ kind: 'lines', id: 'wasy', series: whisk });
    if (marks.length > 0) actors.push({ kind: 'blocks', id: 'szacunki', shape: 'sphere', items: marks });
    actors.push({ kind: 'labels', id: 'wiersze', items: labels });
  }
  const caption = clipped ? `${o.caption} Wąs dłuższy niż oś jest ucięty na jej końcu.` : o.caption;
  return o.emphasize ? { camera: CAM, actors, caption, emphasize: o.emphasize } : { camera: CAM, actors, caption };
}

/** Oś szacunków czasu klatki (ms) i odsetka awarii (punkty procentowe). */
export const MS_AXIS = (truth: number): ResultAxis => ({ min: 18, max: 24, title: 'szacunek średniego czasu klatki [ms]', truth, truthText: `prawda ${fmtFixed(truth, 2)} ms` });
export const CRASH_AXIS = (truth: number): ResultAxis => ({ min: 8, max: 22, title: 'szacunek odsetka awarii [%]', truth: truth * 100, truthText: `prawda ${fmtPct(truth, 2)}` });
