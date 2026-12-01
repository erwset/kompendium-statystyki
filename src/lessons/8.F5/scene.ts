/**
 * Lekcja 8.F5 — kluczowy obraz karty (pasy autora na szablonie karty testu), liczony w pikselach obszaru kroków:
 *   TOP    — kroki 1–2: plan hali z sondami (kulka, litera, czas klatki) i wybraną parą; od kroku 3: wykres punktowy 28 par
 *            (odległość × różnica czasów klatki), prosta trendu, odczyt r,
 *   MIDDLE — od kroku 2: dwie macierze odległości 8 × 8 (metry, milisekundy; intensywność = wielkość, dymek = liczba),
 *            zawsze: tabela czasów klatki sond (po tasowaniu — przestawiona).
 * Pas BOTTOM (świat bez związku i histogram tasowań) rysuje szablon.
 * Ogólne pomocniki (wykres punktowy, histogram r z krzywą naiwną) używają też piaskownica i pułapka.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { frameBounds, unitsPerPixel } from '../../engine/pixels';
import { axisTicks, linearScale } from '../../engine/scales';
import { CARD_AREA, CARD_CAMERA, valueAxis, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { HALL, LETTERS, identity, naivePdf, numsOf, pairCount, pairList, pairName, permutedPairs, rOf, type Data, type Nums } from './model';

export type C = CardCtx<Data>;

const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
const F = frameBounds(CARD_CAMERA, CARD_AREA);
/** Piksele obszaru kroków (od lewej / od góry kadru) → jednostki sceny. */
const X = (px: number): number => F.left + px * U;
const Y = (px: number): number => F.top - px * U;

export const ms = (v: number): string => `${fmtFixed(v, 1)} ms`;

/** Para wybrana suwakiem „para sond” (domyślnie pierwsza: A–B). */
export function pairIndex(c: C): number {
  const m = pairCount(c.data.x.length);
  const v = Math.round(Number(c.env.params.para ?? 0));
  return Number.isFinite(v) ? Math.max(0, Math.min(m - 1, v)) : 0;
}

// ───────────────────────────── plan hali (TOP, kroki 1–2) ─────────────────────────────

const MAP = { left: 14, top: 52, k: 3.6 };

function mapActors(d: Data, sel: [number, number] | null): ActorSpec[] {
  const px = (x: number): number => MAP.left + x * MAP.k;
  const py = (z: number): number => MAP.top + z * MAP.k;
  const spheres: BlockItem[] = d.x.map((x, i) => ({ key: `s${i}`, pos: [X(px(x)), Y(py(d.z[i])), 0.05], size: 0.36, color: 'blue', tags: ['sonda'], info: `sonda ${LETTERS[i]}: ${fmtFixed(d.v[i], 1)} ms (${fmtInt(x)} m, ${fmtInt(d.z[i])} m)` }));
  const labels: LabelItem[] = d.x.map((x, i) => ({ key: `s${i}`, pos: [X(px(x) + 9), Y(py(d.z[i])), 0], text: `${LETTERS[i]} ${fmtFixed(d.v[i], 1)}`, style: 'normal', anchor: 'left', tags: ['sonda'] }));
  labels.push({ key: 'hala', pos: [X(MAP.left - 4), Y(34), 0], text: `plan Galerii (${fmtInt(HALL.w)} × ${fmtInt(HALL.d)} m), z góry`, style: 'muted', anchor: 'left', keepLit: true });
  const segment: LineSeries[] = [];
  if (sel) {
    const [i, j] = sel;
    segment.push({ key: 'para', points: [[X(px(d.x[i])), Y(py(d.z[i])), 0.03], [X(px(d.x[j])), Y(py(d.z[j])), 0.03]], color: 'ink', width: 3, tags: ['para'] });
    const len = Math.hypot(d.x[i] - d.x[j], d.z[i] - d.z[j]);
    labels.push({ key: 'para', pos: [X(368), Y(33), 0], text: `${pairName(i, j)}: ${fmtFixed(len, 1)} m`, style: 'value', anchor: 'right', tags: ['para'] });
  }
  const actors: ActorSpec[] = [{ kind: 'plane', id: 'hala', center: [X(MAP.left + (HALL.w * MAP.k) / 2), Y(MAP.top + (HALL.d * MAP.k) / 2), -0.05], size: [HALL.w * MAP.k * U, HALL.d * MAP.k * U], normal: 'z', color: 'neutral', opacity: 0.16, outline: true }];
  if (segment.length > 0) actors.push({ kind: 'lines', id: 'plan-para', series: segment });
  actors.push({ kind: 'blocks', id: 'sondy', shape: 'sphere', items: spheres }, { kind: 'labels', id: 'plan-podpisy', items: labels });
  return actors;
}

// ───────────────────────────── wykres punktowy ─────────────────────────────

export interface ScatterOptions {
  id: string;
  a: ArrayLike<number>;
  b: ArrayLike<number>;
  xDomain: [number, number];
  yDomain: [number, number];
  /** Jednostki sceny: lewa i prawa krawędź osi x, wysokość osi x i górny koniec osi y. */
  left: number;
  right: number;
  axisY: number;
  top: number;
  xTitle: string;
  yTitle: string;
  xFormat?: (v: number) => string;
  yFormat?: (v: number) => string;
  xTicks?: number;
  yTicks?: number;
  size?: number;
  colors?: readonly Color[];
  infos?: readonly string[];
  /** Indeks pary wyróżnionej kolorem accent. */
  selected?: number | null;
  fit?: boolean;
}

export function scatterPlot(o: ScatterOptions): ActorSpec[] {
  const sx = linearScale(o.xDomain, [o.left, o.right]);
  const sy = linearScale(o.yDomain, [o.axisY, o.top]);
  const clampY = (v: number): number => Math.min(o.yDomain[1], Math.max(o.yDomain[0], v));
  const m = o.a.length;
  const size = o.size ?? 0.22;
  const dots: BlockItem[] = [];
  for (let k = 0; k < m; k++) {
    const sel = o.selected === k;
    dots.push({ key: `p${k}`, pos: [sx(o.a[k]), sy(clampY(o.b[k])), 0.05], size: sel ? size * 1.6 : size, color: sel ? 'accent' : o.colors?.[k] ?? 'blue', opacity: sel ? 1 : 0.85, tags: ['para'], ...(o.infos ? { info: o.infos[k] } : {}) });
  }
  const actors: ActorSpec[] = [
    valueAxis(`${o.id}-os-x`, o.xDomain, o.left, o.right, o.axisY, o.xTitle, o.xFormat ?? ((v) => fmtInt(v)), o.xTicks ?? 4),
    { kind: 'axis', id: `${o.id}-os-y`, from: [o.left, o.axisY, 0], to: [o.left, o.top, 0], ticks: axisTicks(o.yDomain, o.yTicks ?? 5, o.yFormat ?? ((v) => fmtFixed(v, 1))), tickDir: [-1, 0, 0], title: o.yTitle },
  ];
  if (o.fit) {
    let ma = 0;
    let mb = 0;
    for (let k = 0; k < m; k++) {
      ma += o.a[k];
      mb += o.b[k];
    }
    ma /= m;
    mb /= m;
    let sab = 0;
    let saa = 0;
    for (let k = 0; k < m; k++) {
      sab += (o.a[k] - ma) * (o.b[k] - mb);
      saa += (o.a[k] - ma) ** 2;
    }
    const slope = saa > 0 ? sab / saa : 0;
    const at = (x: number): number => clampY(mb + slope * (x - ma));
    actors.push({ kind: 'lines', id: `${o.id}-trend`, series: [{ key: 'trend', points: [[o.left, sy(at(o.xDomain[0])), 0.02], [o.right, sy(at(o.xDomain[1])), 0.02]], color: 'ink', width: 2, dashed: true, tags: ['trend'] }] });
  }
  actors.push({ kind: 'blocks', id: `${o.id}-kropki`, shape: 'sphere', items: dots });
  return actors;
}

// ───────────────────────────── macierze i tabela czasów (MIDDLE) ─────────────────────────────

const CELL = 8;
const MATRIX_TOP = 262;
const MATRICES = [{ id: 'd', left: 24, title: 'metry', color: 'blue' as Color }, { id: 't', left: 112, title: 'milisekundy', color: 'blue' as Color }];

function matrixActors(k: Nums, order: ArrayLike<number>, sel: [number, number] | null): ActorSpec[] {
  const n = k.n;
  const maxA = Math.max(...k.a);
  const maxB = Math.max(...k.b);
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const dist = (i: number, j: number): number => (i === j ? 0 : k.a[pairIndexOf(n, Math.min(i, j), Math.max(i, j))]);
  const diff = (i: number, j: number): number => k.setup.B[order[i] * n + order[j]];
  MATRICES.forEach((mx, g) => {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = g === 0 ? dist(i, j) : diff(i, j);
        const top = i === j ? 0 : v / (g === 0 ? maxA : maxB);
        const hit = sel !== null && ((i === sel[0] && j === sel[1]) || (i === sel[1] && j === sel[0]));
        items.push({
          key: `${mx.id}${i}-${j}`,
          pos: [X(mx.left + (j + 0.5) * CELL), Y(MATRIX_TOP + (i + 0.5) * CELL), 0],
          size: [CELL * U * 0.92, CELL * U * 0.92, 0.02],
          color: i === j ? 'neutral' : hit ? 'accent' : mx.color,
          opacity: i === j ? 0.15 : hit ? 1 : 0.12 + 0.88 * top,
          tags: ['macierz'],
          ...(i === j ? {} : { info: `${pairName(Math.min(i, j), Math.max(i, j))}: ${g === 0 ? `${fmtFixed(v, 1)} m` : `${fmtFixed(v, 1)} ms`}` }),
        });
      }
    labels.push({ key: mx.id, pos: [X(mx.left + (n * CELL) / 2), Y(250), 0], text: mx.title, style: 'title', anchor: 'center', keepLit: true });
  });
  return [{ kind: 'blocks', id: 'macierze', shape: 'box', items }, { kind: 'labels', id: 'macierze-podpisy', items: labels }];
}

function pairIndexOf(n: number, i: number, j: number): number {
  return i * n - (i * (i + 1)) / 2 + (j - i - 1);
}

function timesTable(d: Data, order: ArrayLike<number>, shuffled: boolean): ActorSpec[] {
  const n = d.x.length;
  const rows = Math.ceil(n / 2);
  const items: LabelItem[] = d.x.map((_, i) => ({
    key: `c${i}`,
    pos: [X(201 + (i < rows ? 0 : 85)), Y(268 + (i % rows) * 19.5), 0],
    text: `${LETTERS[i]} ${fmtFixed(d.v[order[i]], 1)}`,
    style: 'normal',
    anchor: 'left',
    tags: ['sonda'],
  }));
  items.push({ key: 'tytul', pos: [X(201), Y(250), 0], text: shuffled ? 'czasy po tasowaniu' : 'czasy klatki sond', style: 'title', anchor: 'left', keepLit: true });
  return [{ kind: 'labels', id: 'czasy', items }];
}

// ───────────────────────────── obraz kroków ─────────────────────────────

/** Obraz karty. `order` — przestawienie sond (animacja tasowania): czas sondy order[i] trafia do sondy i. */
export function keyImage(c: C, order?: Int32Array): ActorSpec[] {
  const d = c.data;
  const k = numsOf(d);
  const n = k.n;
  const ord = order ?? identity(n);
  const pairs = pairList(n);
  const sel = pairIndex(c);
  const actors: ActorSpec[] = [];
  if (!c.reached('korelacja')) {
    actors.push(...mapActors(d, c.reached('macierze') ? pairs[sel] : null));
  } else {
    const b = order ? permutedPairs(k.setup, ord) : k.b;
    const east = c.reached('efekt');
    const colors = pairs.map(([i, j]): Color => (east && (i >= n - 2 || j >= n - 2) ? 'orange' : 'blue'));
    actors.push(
      ...scatterPlot({
        id: 'wykres',
        a: k.a,
        b,
        xDomain: [0, 75],
        yDomain: [0, 2.5],
        left: X(98),
        right: X(358),
        axisY: Y(170),
        top: Y(76),
        xTitle: 'odległość między sondami (m)',
        yTitle: 'różnica czasu klatki (ms)',
        xTicks: 3,
        colors,
        infos: pairs.map(([i, j], p) => `${pairName(i, j)}: ${fmtFixed(k.a[p], 1)} m, ${fmtFixed(b[p], 1)} ms`),
        selected: order ? null : sel,
        fit: true,
      }),
      { kind: 'labels', id: 'wykres-r', items: [{ key: 'r', pos: [X(368), Y(33), 0], text: `r = ${fmtFixed(rOf(k.setup, ord), 3)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['wynik'] }] },
    );
  }
  if (c.reached('macierze')) actors.push(...matrixActors(k, ord, c.reached('macierze') && !order ? pairs[sel] : null));
  actors.push(...timesTable(d, ord, order !== undefined));
  return actors;
}

// ───────────────────────────── histogram r z krzywą rachunku naiwnego (piaskownica, pułapka) ─────────────────────────────

export interface HistOptions {
  id: string;
  rs: Float64Array;
  obs: number;
  /** Liczba par w rachunku naiwnym (szara krzywa) i czy ją pokazać. */
  naiveM: number;
  showNaive: boolean;
  domain: [number, number];
  bins: number;
  x0: number;
  x1: number;
  axisY: number;
  top: number;
  obsText: string;
}

export function rHistogram(o: HistOptions): ActorSpec[] {
  const [lo, hi] = o.domain;
  const w = (hi - lo) / o.bins;
  const counts = new Float64Array(o.bins);
  for (const v of o.rs) {
    const b = Math.floor((v - lo) / w);
    if (b >= 0 && b < o.bins) counts[b]++;
  }
  const dens = counts.map((c) => c / (o.rs.length * w));
  const curve = (x: number): number => naivePdf(x, o.naiveM);
  const POINTS = 81;
  const xs = Array.from({ length: POINTS }, (_, i) => lo + ((hi - lo) * i) / (POINTS - 1));
  const peak = Math.max(...dens, ...xs.map(curve), 1e-9);
  const sx = linearScale([lo, hi], [o.x0, o.x1]);
  const h = (v: number): number => (v / peak) * (o.top - o.axisY);
  const items: BlockItem[] = Array.from({ length: o.bins }, (_, i) => {
    const mid = lo + (i + 0.5) * w;
    const hh = Math.max(h(dens[i]), 0.001);
    const tail = mid >= o.obs - w / 2 + 1e-9;
    return { key: `h${i}`, pos: [sx(mid), o.axisY + hh / 2, -0.02], size: [((o.x1 - o.x0) / o.bins) * 0.92, hh, 0.02], color: tail ? 'accent' : 'blueSoft', opacity: dens[i] > 0 ? (tail ? 0.7 : 0.85) : 0, tags: ['swiat'] };
  });
  const ox = Math.min(o.x1, Math.max(o.x0, sx(o.obs)));
  const lines: LineSeries[] = [
    { key: 'obs', points: [[ox, o.axisY, 0.02], [ox, o.top + 0.3, 0.02]], color: 'accent', width: 3, tags: ['wynik'] },
    { key: 'naiwny', points: xs.map((x) => [sx(x), o.axisY + h(curve(x)), 0.03] as [number, number, number]), color: 'neutral', width: 2, dashed: true, opacity: o.showNaive ? 1 : 0, tags: ['naiwny'] },
  ];
  const right = ox > (o.x0 + o.x1) / 2;
  return [
    { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items },
    valueAxis(`${o.id}-os`, o.domain, o.x0, o.x1, o.axisY, 'korelacja par r w świecie bez związku', (v) => fmtFixed(v, 1), 4),
    { kind: 'lines', id: `${o.id}-linie`, series: lines },
    { kind: 'labels', id: `${o.id}-podpisy`, items: [{ key: 'obs', pos: [ox, o.top + 0.7, 0], text: o.obsText, style: 'value', color: 'accent', anchor: right ? 'right' : 'left', tags: ['wynik'] }] },
  ];
}
