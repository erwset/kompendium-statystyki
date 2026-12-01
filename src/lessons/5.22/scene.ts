/**
 * Lekcja 5.22 — scena płaska (widok z przodu). U góry pas „baza miesiąca” (1 890 niebieskich klocków po 10 000 zdarzeń)
 * i pas podpróbki (pomarańczowe klocki po 10 000 wierszy; po skalowaniu szerokość × waga 50). Na dole oś liczby błędów
 * renderowania w miesiącu, przerywana kreska prawdy (`ink`), histogram oszacowań z 1 000 podpróbek i wąsy
 * „oszacowanie ± dokładność”. W kroku 6 zamiast osi dwie karty-szkice.
 */
import { axisTicks, binCounts } from '../../engine/scales';
import { fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import { BLOCK, N_BLOCKS, N_EVENTS, P, SAMPLE_ROWS, WEIGHT, accuracy } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 16 };
export const X0 = -7, LEN = 14;
export const DOMAIN: [number, number] = [6_000, 12_000];
const Y_BASE = 5.6, Y_SAMPLE = 4.0, H_STRIP = 0.5, Y_AX = -5.6, HH = 5.2, Y_TRUTH_TOP = 2.8;
export const Y_W1 = 1.6, Y_W2 = -1.0;
export const BINS = 30;
export const HIST_MAX = 130;
/** Środek podpisu przesunięty tak, żeby podpis wyśrodkowany nad punktem nie wychodził poza kadr. */
const fitX = (x: number, text: string): number => Math.min(Math.max(x, X0 - 0.6 + 0.11 * text.length), X0 + LEN + 0.6 - 0.11 * text.length);

const xOf = (v: number, dom: readonly [number, number]): number => X0 + ((Math.min(Math.max(v, dom[0]), dom[1]) - dom[0]) / (dom[1] - dom[0])) * LEN;

let baseCache: BlockItem[] | null = null;
function baseItems(): BlockItem[] {
  if (!baseCache) {
    const w = LEN / N_BLOCKS;
    baseCache = Array.from({ length: N_BLOCKS }, (_, i) => ({
      key: `b${i}`, pos: [X0 + (i + 0.5) * w, Y_BASE + H_STRIP / 2, 0], size: [w * 0.999, H_STRIP, 0.2], color: 'blue' as Color, tags: ['baza'],
      info: `${fmtInt(BLOCK)} zdarzeń miesiąca`,
    }));
  }
  return baseCache;
}

/** Klocki podpróbki: po 10 000 wierszy (ostatni niepełny); szerokość = wiersze × (1 + 49 × stretch) w skali bazy. */
function sampleItems(stretch: number): BlockItem[] {
  const n = Math.ceil(SAMPLE_ROWS / BLOCK), unit = (LEN / N_EVENTS) * (1 + (WEIGHT - 1) * stretch);
  const out: BlockItem[] = [];
  let x = X0;
  for (let i = 0; i < n; i++) {
    const rows = Math.min(BLOCK, SAMPLE_ROWS - i * BLOCK), w = rows * unit;
    out.push({ key: `p${i}`, pos: [x + w / 2, Y_SAMPLE + H_STRIP / 2, 0], size: [Math.max(1e-4, w * 0.98), H_STRIP, 0.2], color: 'orange', tags: ['proba'],
      info: `${fmtInt(rows)} wierszy podpróbki${stretch >= 1 ? `, waga ${fmtInt(WEIGHT)}` : ''}` });
    x += w;
  }
  return out;
}

export interface Whisker { key: string; est: number; se: number; y: number; label: string }
export interface ViewOpts {
  /** Liczba render_error w podpróbce (null — pasa podpróbki jeszcze nie ma). */
  k: number | null;
  stretch: number;
  /** Pasy u góry (bazy i podpróbki); piaskownica ich nie rysuje. */
  strips: boolean;
  domain: [number, number];
  truth: number;
  hist: { sims: readonly number[]; n: number; max: number; note: string } | null;
  /** Sam znacznik oszacowania (bez wąsów). */
  marker: number | null;
  whiskers: Whisker[];
  cards: boolean;
  caption: string;
}

function whiskerActors(ws: Whisker[], dom: [number, number]): ActorSpec[] {
  const series: LineSeries[] = [], dots: BlockItem[] = [], labels: LabelItem[] = [];
  for (const w of ws) {
    const acc = accuracy(w.se), a = xOf(w.est - acc, dom), b = xOf(w.est + acc, dom), c = xOf(w.est, dom);
    series.push(
      { key: `${w.key}l`, points: [[a, w.y, 0.3], [b, w.y, 0.3]], color: 'orange', width: 3, tags: ['zakres'] },
      { key: `${w.key}a`, points: [[a, w.y - 0.25, 0.3], [a, w.y + 0.25, 0.3]], color: 'orange', width: 3, tags: ['zakres'] },
      { key: `${w.key}b`, points: [[b, w.y - 0.25, 0.3], [b, w.y + 0.25, 0.3]], color: 'orange', width: 3, tags: ['zakres'] },
    );
    dots.push({ key: w.key, pos: [c, w.y, 0.35], size: [0.3, 0.3, 0.2], color: 'orange', tags: ['oszacowanie'], info: w.label });
    labels.push({ key: w.key, pos: [fitX(c, w.label), w.y + 0.4, 0.3], text: w.label, style: 'value', color: 'orange', anchor: 'bottom', tags: ['zakres'] });
  }
  return [
    { kind: 'lines', id: 'wasy', series },
    { kind: 'blocks', id: 'znacznik', shape: 'box', items: dots },
    { kind: 'labels', id: 'podpisy-wasow', items: labels },
  ];
}

/** HyperLogLog: pięć skrótów po 8 bitów; zera na początku pomarańczowe, najdłuższa seria wyróżniona. */
const HLL_BITS = ['10110010', '01101001', '00010110', '01001110', '00110101'];
const leadingZeros = (s: string): number => s.length - s.replace(/^0+/, '').length;
/** t-digest: środki grup — małe przy końcach rozkładu, duże w środku. */
const TD_SIZES = [0.12, 0.18, 0.3, 0.48, 0.7, 0.85, 0.85, 0.7, 0.48, 0.3, 0.18, 0.12];

function cardActors(): ActorSpec[] {
  const cx = [-3.625, 3.625], cy = -2.1, W = 6.75, H = 9;
  const bits: BlockItem[] = [], cent: BlockItem[] = [], labels: LabelItem[] = [];
  const best = Math.max(...HLL_BITS.map(leadingZeros));
  HLL_BITS.forEach((s, r) => {
    const y = 0.8 - r * 0.8, z = leadingZeros(s);
    for (let i = 0; i < s.length; i++) {
      const zero = i < z;
      bits.push({ key: `h${r}-${i}`, pos: [cx[0] - 2.9 + i * 0.55, y, 0], size: [0.45, 0.45, 0.2], color: zero ? (z === best ? 'accent' : 'orange') : 'blueSoft',
        tags: ['hll'], info: `bit ${s[i]}` });
    }
    labels.push({ key: `hz${r}`, pos: [cx[0] + 1.6, y, 0.2], text: `zer: ${fmtInt(z)}`, style: z === best ? 'value' : 'muted', anchor: 'left' });
  });
  const total = TD_SIZES.reduce((a, b) => a + b, 0) + 0.06 * (TD_SIZES.length - 1);
  let x = cx[1] - total / 2;
  TD_SIZES.forEach((d, i) => {
    cent.push({ key: `t${i}`, pos: [x + d / 2, -0.8, 0], size: d, color: 'orange', tags: ['tdigest'], info: `grupa ${i + 1}` });
    x += d + 0.06;
  });
  labels.push(
    { key: 'th', pos: [cx[0], 1.9, 0.2], text: 'HyperLogLog: liczba unikalnych', style: 'title', anchor: 'center', keepLit: true },
    { key: 'tt', pos: [cx[1], 1.9, 0.2], text: 't-digest: percentyle', style: 'title', anchor: 'center', keepLit: true },
    { key: 'h1', pos: [cx[0], -3.5, 0.2], text: 'skrót identyfikatora jako bity', style: 'muted', anchor: 'center' },
    { key: 'h2', pos: [cx[0], -4.4, 0.2], text: `najdłuższa seria zer: ${fmtInt(best)}`, anchor: 'center' },
    { key: 'h3', pos: [cx[0], -5.3, 0.2], text: 'rzadka seria = wielu graczy', anchor: 'center' },
    { key: 't0', pos: [cx[1] + total / 2 - 0.3, 0.2, 0.2], text: 'p99', style: 'value', color: 'orange', anchor: 'bottom' },
    { key: 't1', pos: [cx[1], -3.5, 0.2], text: 'kółko = środek grupy wartości', style: 'muted', anchor: 'center' },
    { key: 't2', pos: [cx[1], -4.4, 0.2], text: 'przy końcach grupy małe', anchor: 'center' },
    { key: 't3', pos: [cx[1], -5.3, 0.2], text: 'więc p1 i p99 są dokładniejsze', anchor: 'center' },
  );
  return [
    ...cx.map((c, i): ActorSpec => ({ kind: 'plane', id: `karta${i}`, center: [c, cy, -0.2], size: [W, H], normal: 'z', color: 'floor', outline: true })),
    { kind: 'blocks', id: 'hll', shape: 'box', items: bits },
    { kind: 'lines', id: 'td-os', series: [{ key: 'o', points: [[cx[1] - 3, -0.8, -0.1], [cx[1] + 3, -0.8, -0.1]], color: 'ink', width: 2 }] },
    { kind: 'blocks', id: 'td', shape: 'sphere', items: cent },
    { kind: 'labels', id: 'karty', items: labels },
  ];
}

export function sceneOf(o: ViewOpts): SceneSpec {
  const actors: ActorSpec[] = [];
  const top: LabelItem[] = [];
  if (o.strips) {
    actors.push({ kind: 'blocks', id: 'baza', shape: 'box', items: baseItems() });
    top.push({ key: 'baza', pos: [X0, Y_BASE + 0.95, 0.2], text: `baza miesiąca: ${fmtInt(N_EVENTS)} zdarzeń (klocek = ${fmtInt(BLOCK)})`, style: 'title', anchor: 'left', keepLit: true });
    if (o.k !== null) {
      actors.push({ kind: 'blocks', id: 'proba', shape: 'box', items: sampleItems(o.stretch) });
      top.push(
        { key: 'proba', pos: [X0, Y_SAMPLE + 0.95, 0.2], text: `podpróbka ${fmtInt(P * 100)}%: ok. ${fmtInt(SAMPLE_ROWS)} wierszy${o.stretch >= 1 ? `, waga ${fmtInt(WEIGHT)}` : ''}`, style: 'title', anchor: 'left', keepLit: true },
        { key: 'k', pos: [X0 + LEN, Y_SAMPLE + 0.95, 0.2], text: `${fmtInt(o.k)} × render_error`, style: 'value', color: 'orange', anchor: 'right', tags: ['proba'] },
      );
    }
    actors.push({ kind: 'labels', id: 'pasy', items: top });
  }
  if (o.cards) {
    actors.push(...cardActors());
    return { camera: CAM, actors, caption: o.caption };
  }
  const dom = o.domain;
  actors.push({ kind: 'axis', id: 'os', from: [X0, Y_AX, 0], to: [X0 + LEN, Y_AX, 0], ticks: axisTicks(dom, 6, fmtInt), title: 'liczba błędów renderowania w miesiącu' });
  if (o.hist) {
    const counts = binCounts(o.hist.sims, { min: dom[0], max: dom[1], bins: BINS, count: o.hist.n }), w = LEN / BINS;
    actors.push({ kind: 'blocks', id: 'hist', shape: 'box', items: counts.map((c, i) => {
      const h = Math.max(0.001, (c / o.hist!.max) * HH);
      return { key: `h${i}`, pos: [X0 + (i + 0.5) * w, Y_AX + h / 2, 0], size: [w * 0.9, h, 0.15], color: 'orangeSoft' as Color, tags: ['hist'],
        info: `${fmtInt(c)} z ${fmtInt(o.hist!.n)} oszacowań od ${fmtInt(dom[0] + i * ((dom[1] - dom[0]) / BINS))} do ${fmtInt(dom[0] + (i + 1) * ((dom[1] - dom[0]) / BINS))}` };
    }) });
    actors.push({ kind: 'labels', id: 'hist-podpis', items: [{ key: 'n', pos: [X0, Y_AX + HH + 0.55, 0.2], text: o.hist.note, style: 'muted', anchor: 'left', tags: ['hist'] }] });
  }
  const xt = xOf(o.truth, dom), truthText = `prawda: ${fmtInt(o.truth)} (zna ją tylko generator)`;
  actors.push(
    { kind: 'lines', id: 'prawda', series: [{ key: 't', points: [[xt, Y_AX, 0.25], [xt, Y_TRUTH_TOP, 0.25]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] },
    { kind: 'labels', id: 'prawda-podpis', items: [{ key: 't', pos: [fitX(xt, truthText), Y_TRUTH_TOP + 0.15, 0.25], text: truthText, color: 'ink', anchor: 'bottom', tags: ['prawda'] }] },
  );
  if (o.marker !== null) {
    const c = xOf(o.marker, dom);
    actors.push({ kind: 'blocks', id: 'znacznik', shape: 'box', items: [{ key: 'm', pos: [c, Y_W1, 0.35], size: [0.3, 0.3, 0.2], color: 'orange', tags: ['oszacowanie'], info: `oszacowanie ${fmtInt(o.marker)}` }] });
    actors.push({ kind: 'labels', id: 'podpisy-wasow', items: [{ key: 'm', pos: [fitX(c, `oszacowanie ${fmtInt(o.marker)}`), Y_W1 + 0.4, 0.3], text: `oszacowanie ${fmtInt(o.marker)}`, style: 'value', color: 'orange', anchor: 'bottom', tags: ['oszacowanie'] }] });
  }
  if (o.whiskers.length) actors.push(...whiskerActors(o.whiskers, dom));
  return { camera: CAM, actors, caption: o.caption };
}

/** Podpis wąsów: „oszacowanie ± dokładność”. */
export const whiskerLabel = (prefix: string, est: number, se: number): string => `${prefix}${fmtInt(est)} ± ${fmtInt(accuracy(se))}`;
export const seText = (se: number): string => fmtFixed(se, 1);
