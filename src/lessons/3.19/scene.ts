/**
 * Lekcja 3.19 — sceny: graf pokrewieństw (góra) i panel porównania dwóch rozkładów (dół).
 * Położenia liczone w pikselach obszaru kroków (684 × 631) i przeliczane na jednostki sceny.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, binCounts, niceTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, Vec3 } from '../../engine/types';
import { DISTRIBUTION_NODES, DISTRIBUTION_RELATIONS, exponentialDist, type RelationKind } from '../../stats/dist';
import { MARKED_SHARE, DRAWS, CRASH_P, PLACE, RARE_MEAN, nodeOf, pPois, relKey, relationOf, type CdfGap, type Pair } from './model';

// ─────────────────────────── kamera i piksele ───────────────────────────

const VH = 21.3, PPU = 631 / VH, CX = 342, CY = 315.5;
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: VH, viewWidth: 23 };
const wx = (px: number): number => (px - CX) / PPU;
const wy = (py: number): number => (CY - py) / PPU;

// ─────────────────────────── teksty pomocnicze ───────────────────────────

export const KIND_LABEL: Record<RelationKind, string> = {
  limit: 'granica', 'special-case': 'przypadek szczególny', sum: 'suma', transformation: 'przekształcenie',
  mixing: 'mieszanie', conjugate: 'aktualizacja', process: 'ten sam proces',
};
export const nodeName = (id: string): string => nodeOf(id).name;
/** „dwumianowy → Poissona (granica)”. */
export function relLabel(key: string): string {
  const r = relationOf(key)!;
  return `${nodeName(r.from)} → ${nodeName(r.to)} (${KIND_LABEL[r.kind]})`;
}
/** Różnica dystrybuant: 4 miejsca, poniżej 0,001 — 5 miejsc, zero — „0”. */
export function fmtGap(d: number): string {
  if (d < 0.000005) return '0';
  return d < 0.001 ? fmtFixed(d, 5) : fmtFixed(d, 4);
}
export const fmtCdf = (x: number): string => fmtFixed(x, 5);

/** Parametry pary słownie, np. „n = 2 000, p = 0,001”. */
export function pairParams(key: string, v: number): string {
  const n = Math.round(v);
  switch (key) {
    case 'binomial>bernoulli': return `n = ${fmtInt(n)}, p = 0,3`;
    case 'negativeBinomial>geometric': return `r = ${fmtNum(v)}, p = 0,2`;
    case 'binomial>poisson': return `n = ${fmtInt(n)}, p = ${fmtNum(pPois(n), 4)}, średnia ${fmtNum(RARE_MEAN)}`;
    case 'binomial>normal': return `n = ${fmtInt(n)}, p = ${fmtNum(CRASH_P)}`;
    case 'hypergeometric>binomial': return `pula ${fmtInt(n)}, wyróżnionych ${fmtInt(Math.round(MARKED_SHARE * n))}, próba ${fmtInt(DRAWS)}`;
    case 'poisson>normal': return `średnia ${fmtNum(v, 1)}`;
    case 'negativeBinomial>poisson': return `r = ${fmtNum(v)}, średnia ${fmtNum(RARE_MEAN)}`;
    case 'discreteUniform>uniform': return `liczby od 1 do ${fmtInt(n)}`;
    case 'beta>uniform': return `a = b = ${fmtNum(v)}`;
    case 'gamma>exponential': case 'gamma>erlang': case 'gamma>normal': case 'weibull>exponential': return `kształt ${fmtNum(v)}`;
    case 'gamma>chiSquared': return `kształt 2,5, skala ${fmtNum(v)}`;
    case 'chiSquared>normal': case 'studentT>normal': return `${fmtInt(n)} st. swobody`;
    case 'fisherF>chiSquared': return `stopnie swobody 5 i ${fmtInt(n)}`;
    case 'beta>normal': return `a + b = ${fmtInt(n)}`;
    case 'geometric>exponential': return `p = ${fmtNum(v, 3)}`;
    default: return fmtNum(v);
  }
}

// ─────────────────────────── graf ───────────────────────────

const COL_PX = [112, 235, 360, 600];
const rowPy = (r: number): number => 50 + r * 42;
const NODE_R = 0.24;
export const nodePos = (id: string): Vec3 => {
  const p = PLACE[id];
  return [wx(COL_PX[p.col]), wy(rowPy(p.row)), 0];
};
const HEADERS = ['zliczenia', 'czasy i wielkości dodatnie', 'dzwon i jego rodzina', '0–1'];

interface ArrowStyle { color: Color; dashed: boolean }
export const ARROW_STYLE: Record<RelationKind, ArrowStyle> = {
  limit: { color: 'orange', dashed: true },
  'special-case': { color: 'blue', dashed: false },
  sum: { color: 'ink', dashed: false },
  process: { color: 'ink', dashed: false },
  transformation: { color: 'ink', dashed: true },
  mixing: { color: 'muted', dashed: true },
  conjugate: { color: 'muted', dashed: true },
};
const LEGEND: Array<{ kinds: RelationKind[]; text: string }> = [
  { kinds: ['limit'], text: 'granica (przybliżenie)' },
  { kinds: ['special-case'], text: 'przypadek szczególny' },
  { kinds: ['sum', 'process'], text: 'suma / ten sam proces' },
  { kinds: ['transformation'], text: 'przekształcenie' },
  { kinds: ['mixing', 'conjugate'], text: 'mieszanie / aktualizacja' },
];

/** Punkty strzałki: łuk (kwadratowy, 9 punktów) skrócony o promień węzłów, plus grot. */
function arrowPoints(from: string, to: string): { body: Vec3[]; head: Vec3[] } {
  const a = nodePos(from), b = nodePos(to);
  const same = PLACE[from].col === PLACE[to].col;
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, px = -uy, py = ux;
  const bow = same ? 0.35 + 0.2 * Math.abs(PLACE[from].row - PLACE[to].row) : 0.18;
  const c: Vec3 = [(a[0] + b[0]) / 2 + px * bow, (a[1] + b[1]) / 2 + py * bow, 0];
  const q = (t: number): Vec3 => [
    (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
    (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1], -0.05];
  const tr = Math.min(0.4, NODE_R / len);
  const body = Array.from({ length: 9 }, (_, i) => q(tr + ((1 - 2 * tr) * i) / 8));
  const e = body[8], d = body[7];
  const l = Math.hypot(e[0] - d[0], e[1] - d[1]), vx = (e[0] - d[0]) / l, vy = (e[1] - d[1]) / l;
  const head: Vec3[] = [[e[0] - 0.22 * vx - 0.1 * vy, e[1] - 0.22 * vy + 0.1 * vx, -0.05], e, [e[0] - 0.22 * vx + 0.1 * vy, e[1] - 0.22 * vy - 0.1 * vx, -0.05]];
  return { body, head };
}

export interface GraphOpts {
  /** Widoczność kolumn 0…1 (animacja kroku 1). */
  cols: readonly number[];
  arrows: number;
  selected: string | null;
}

export function graphActors(o: GraphOpts): ActorSpec[] {
  const colOp = (id: string): number => o.cols[PLACE[id].col] ?? 0;
  const sel = o.selected ? relationOf(o.selected) : undefined;
  const lit = new Set(sel ? [sel.from, sel.to] : []);
  const headers: LabelItem[] = HEADERS.map((text, i) => ({
    key: `h${i}`, pos: [wx(COL_PX[i]), wy(i % 2 === 0 ? 14 : 38), 0], text, style: 'title', keepLit: true,
  }));
  const actors: ActorSpec[] = [{ kind: 'labels', id: 'naglowki', items: headers }];
  actors.push({
    kind: 'blocks', id: 'wezly', shape: 'box', items: DISTRIBUTION_NODES.map((n) => ({
      key: n.id, pos: nodePos(n.id), size: [0.34, 0.34, 0.12], color: lit.has(n.id) ? 'accent' : 'neutral', opacity: colOp(n.id),
      tags: [`node:${n.id}`], info: `${n.name} (${n.englishName}), lekcja ${n.lesson}`,
    })),
  });
  actors.push({
    kind: 'labels', id: 'nazwy', items: DISTRIBUTION_NODES.map((n) => ({
      key: n.id, pos: [nodePos(n.id)[0], nodePos(n.id)[1] - 0.17, 0] as Vec3, text: `${n.name} lekcja ${n.lesson}`, style: 'muted',
      anchor: 'top', color: lit.has(n.id) ? 'accent' : undefined, opacity: colOp(n.id), tags: [`node:${n.id}`],
    })),
  });
  const series: LineSeries[] = [];
  for (const r of DISTRIBUTION_RELATIONS) {
    const key = relKey(r), st = ARROW_STYLE[r.kind], { body, head } = arrowPoints(r.from, r.to);
    const w = key === o.selected ? 4 : 1.5, tags = [`rel:${key}`, `kind:${r.kind}`];
    series.push({ key, points: body, color: st.color, dashed: st.dashed, width: w, opacity: o.arrows, tags },
      { key: `${key}^`, points: head, color: st.color, width: w, opacity: o.arrows, tags });
  }
  actors.push({ kind: 'lines', id: 'strzalki', series });
  const legY = (i: number): number => wy(rowPy(3.5 + i) + 16.5);
  actors.push({
    kind: 'lines', id: 'legenda-linie', series: LEGEND.map((l, i) => ({
      key: i, points: [[wx(470), legY(i), 0], [wx(500), legY(i), 0]] as Vec3[], color: ARROW_STYLE[l.kinds[0]].color,
      dashed: ARROW_STYLE[l.kinds[0]].dashed, width: 2, opacity: o.arrows, tags: l.kinds.map((k) => `kind:${k}`),
    })),
  });
  actors.push({
    kind: 'labels', id: 'legenda', items: LEGEND.map((l, i) => ({
      key: i, pos: [wx(502), legY(i), 0] as Vec3, text: l.text, style: 'muted', anchor: 'left', opacity: o.arrows, keepLit: true,
    })),
  });
  return actors;
}

// ─────────────────────────── panel porównania ───────────────────────────

export interface PanelBox { l0: number; l1: number; r0: number; r1: number; base: number; top: number; titleY: number; gapY: number; tick: number }
export const MAIN_BOX: PanelBox = { l0: wx(85), l1: wx(325), r0: wx(380), r1: wx(660), base: wy(590), top: wy(450), titleY: wy(420), gapY: wy(440), tick: 0.41 };
/** Kamera samego panelu (pułapki i zadania): 13 × 9,4 jednostki. */
export const PANEL_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 9.4, viewWidth: 13 };
export const SMALL_BOX: PanelBox = { l0: -4.9, l1: -0.6, r0: 0.9, r1: 6.0, base: -3.5, top: 2.6, titleY: 3.75, gapY: 3.15, tick: 0.18 };

export interface PanelInput {
  range: [number, number];
  bars: Array<{ x: number; h: number }>;
  barWidth: number;
  fromCurve: Array<[number, number]>;
  toCurve: Array<[number, number]>;
  fromCdf: Array<[number, number]>;
  toCdf: Array<[number, number]>;
  gap: CdfGap;
  gapText: string;
  threshold?: number;
  logY?: boolean;
}

const LOG_FLOOR = -6;
const grid = (a: number, b: number, n: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

/** Dane panelu dla pary rozkładów (krzywe w jednostkach rozkładu „skąd”). */
export function pairPanel(p: Pair, gap: CdfGap, gapText: string, extra: { threshold?: number; logY?: boolean } = {}): PanelInput {
  const toX = (q: number): number => (p.to.quantile(q) - p.offset) / p.scale;
  let xa = Math.min(p.from.quantile(0.02), toX(0.005)), xb = Math.max(p.from.quantile(0.98), toX(0.995));
  const disc = p.from.kind === 'discrete';
  if (disc) { xa = Math.floor(xa) - 0.5; xb = Math.ceil(xb) + 0.5; }
  xa = Math.min(xa, gap.x - 0.5 * (disc ? 1 : 0)); xb = Math.max(xb, gap.x + (disc ? 0.5 : 0));
  if (extra.threshold !== undefined) { xa = Math.min(xa, extra.threshold); xb = Math.max(xb, extra.threshold + (disc ? 0.5 : 0)); }
  if (!(xb > xa)) xb = xa + 1;
  const toDens = (x: number): number => (p.to.kind === 'continuous' ? p.to.density(p.offset + p.scale * x) * p.scale : p.to.density(p.offset + p.scale * x));
  const toCdf = (x: number): number => p.to.cdf(p.offset + p.scale * x);
  const xs = grid(xa, xb, 161);
  const ints: number[] = [];
  if (disc) for (let k = Math.ceil(xa); k <= Math.floor(xb); k++) ints.push(k);
  const fewBars = disc && ints.length <= 150;
  const stepPts = (F: (k: number) => number, ks: number[]): Array<[number, number]> => {
    const out: Array<[number, number]> = [[xa, F(ks[0] - 1)]];
    for (const k of ks) out.push([k, F(k - 1)], [k, F(k)]);
    out.push([xb, F(ks[ks.length - 1])]);
    return out;
  };
  const sparse = (ks: number[]): number[] => (ks.length <= 300 ? ks : grid(0, ks.length - 1, 300).map((i) => ks[Math.round(i)]));
  return {
    range: [xa, xb],
    bars: fewBars ? ints.map((k) => ({ x: k, h: p.from.density(k) })) : [],
    barWidth: 0.8,
    fromCurve: fewBars ? [] : disc ? sparse(ints).map((k) => [k, p.from.density(k)]) : xs.map((x) => [x, p.from.density(x)]),
    toCurve: p.to.kind === 'continuous' ? xs.map((x) => [x, toDens(x)]) : ints.map((k) => [k, toDens(k)]),
    fromCdf: disc ? (ints.length <= 300 ? stepPts((k) => p.from.cdf(k), ints) : sparse(ints).map((k) => [k, p.from.cdf(k)])) : xs.map((x) => [x, p.from.cdf(x)]),
    toCdf: p.to.kind === 'continuous' ? xs.map((x) => [x, toCdf(x)]) : stepPts(toCdf, ints),
    gap, gapText, threshold: extra.threshold, logY: extra.logY,
  };
}

/** Dane panelu dla próby −ln(U) kontra wykładniczy (tempo 1). */
export function samplePanel(xs: readonly number[], gap: CdfGap, gapText: string): PanelInput {
  const E = exponentialDist(1), xb = Math.max(E.quantile(0.99), ...xs.filter((x) => x < 8)), bins = 16;
  const counts = binCounts(xs as number[], { min: 0, max: xb, bins });
  const w = xb / bins, n = xs.length, ys = [...xs].sort((a, b) => a - b);
  const ecdf: Array<[number, number]> = [[0, 0]];
  ys.forEach((y, i) => { if (y <= xb) ecdf.push([y, i / n], [y, (i + 1) / n]); });
  ecdf.push([xb, ys.filter((y) => y <= xb).length / n]);
  const gx = grid(0, xb, 161);
  return {
    range: [0, xb], bars: counts.map((c, i) => ({ x: (i + 0.5) * w, h: c / (n * w) })), barWidth: w * 0.9,
    fromCurve: [], toCurve: gx.map((x) => [x, E.density(x)]), fromCdf: ecdf, toCdf: gx.map((x) => [x, E.cdf(x)]), gap, gapText,
  };
}

function tickFormat(lo: number, hi: number): (v: number) => string {
  const t = niceTicks(lo, hi, 4), step = t.length > 1 ? t[1] - t[0] : 1;
  const d = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
  return (v) => fmtFixed(v, d);
}

/** Aktorzy panelu: lewy wykres — rozkłady, prawy — dystrybuanty z odcinkiem największej różnicy. */
export function panelActors(inp: PanelInput, box: PanelBox): ActorSpec[] {
  const [xa, xb] = inp.range;
  const lx = (x: number): number => box.l0 + ((x - xa) / (xb - xa)) * (box.l1 - box.l0);
  const rx = (x: number): number => box.r0 + ((x - xa) / (xb - xa)) * (box.r1 - box.r0);
  const H = box.top - box.base;
  const finite = (v: number): boolean => Number.isFinite(v) && v >= 0;
  const maxTo = Math.max(0, ...inp.toCurve.map((p) => p[1]).filter(finite));
  const maxAll = Math.max(1e-12, maxTo, ...inp.bars.map((b) => b.h).filter(finite), ...inp.fromCurve.map((p) => p[1]).filter(finite));
  const yMax = maxTo > 0 ? Math.min(maxAll, 3 * maxTo) : maxAll;
  const top = inp.logY ? Math.log10(yMax) : yMax, bottom = inp.logY ? LOG_FLOOR : 0;
  const ly = (v: number): number => {
    const u = inp.logY ? Math.log10(Math.max(v, 10 ** LOG_FLOOR)) : v;
    return box.base + Math.min(1, Math.max(0, (u - bottom) / (top - bottom))) * H;
  };
  const ry = (v: number): number => box.base + v * H;
  const tagged = ['panel'];
  const fmtX = tickFormat(xa, xb);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-l', from: [box.l0, box.base, 0], to: [box.l1, box.base, 0], ticks: axisTicks([xa, xb], 4, fmtX) },
    { kind: 'axis', id: 'os-r', from: [box.r0, box.base, 0], to: [box.r1, box.base, 0], ticks: axisTicks([xa, xb], 4, fmtX) },
    { kind: 'axis', id: 'os-r-y', from: [box.r0, box.base, 0], to: [box.r0, box.top, 0], tickDir: [-1, 0, 0], ticks: [{ t: 0, label: '0' }, { t: 0.5, label: '0,5' }, { t: 1, label: '1' }] },
  ];
  const logTicks = inp.logY ? [0, -2, -4, -6].filter((e) => e <= top + 1e-9).map((e) => ({ t: (e - bottom) / (top - bottom), label: e === 0 ? '1' : fmtFixed(10 ** e, -e) })) : [];
  actors.push({ kind: 'axis', id: 'os-l-y', from: [box.l0, box.base, 0], to: [box.l0, box.top, 0], tickDir: [-1, 0, 0], ticks: logTicks });
  const hb = (h: number): number => Math.max(0.001, ly(h) - box.base);
  const bw = (inp.barWidth / (xb - xa)) * (box.l1 - box.l0);
  actors.push({
    kind: 'blocks', id: 'slupki', shape: 'box', items: inp.bars.map((b, i) => ({
      key: i, pos: [lx(b.x), box.base + hb(b.h) / 2, 0] as Vec3, size: [Math.max(0.01, bw), hb(b.h), 0.05] as Vec3, color: 'blue', opacity: 0.85, tags: tagged,
    })),
  });
  const thr = inp.threshold;
  const lines: LineSeries[] = [
    { key: 'skad', points: inp.fromCurve.length ? inp.fromCurve.map(([x, y]) => [lx(x), ly(y), 0.05] as Vec3) : [[lx(xa), box.base, 0.05], [lx(xa), box.base, 0.05]], color: 'blue', width: 3, opacity: inp.fromCurve.length ? 1 : 0, tags: tagged },
    { key: 'dokad', points: inp.toCurve.map(([x, y]) => [lx(x), ly(y), 0.1] as Vec3), color: 'ink', width: 2.5, tags: tagged },
    { key: 'F-skad', points: inp.fromCdf.map(([x, y]) => [rx(x), ry(y), 0.05] as Vec3), color: 'blue', width: 3, tags: tagged },
    { key: 'F-dokad', points: inp.toCdf.map(([x, y]) => [rx(x), ry(y), 0.1] as Vec3), color: 'ink', width: 2.5, tags: tagged },
    { key: 'roznica', points: [[rx(inp.gap.x), ry(inp.gap.fromCdf), 0.15], [rx(inp.gap.x), ry(inp.gap.toCdf), 0.15]], color: 'accent', width: 5, tags: tagged },
    { key: 'prog', points: thr === undefined ? [[lx(xa), box.base, 0.15], [lx(xa), box.base, 0.15]] : [[lx(thr), box.base, 0.15], [lx(thr), box.top, 0.15]], color: 'accent', dashed: true, width: 2, opacity: thr === undefined ? 0 : 1, tags: tagged },
  ];
  actors.push({ kind: 'lines', id: 'krzywe', series: lines });
  actors.push({
    kind: 'labels', id: 'panel-podpisy', items: [
      { key: 'tl', pos: [box.l0, box.titleY, 0], text: inp.logY ? 'rozkład (oś pionowa logarytmiczna)' : 'rozkład: słupki — skąd, linia — dokąd', style: 'muted', anchor: 'left', keepLit: true },
      { key: 'tr', pos: [box.r0, box.titleY, 0], text: 'dystrybuanta (szansa poniżej x)', style: 'muted', anchor: 'left', keepLit: true },
      { key: 'gap', pos: [box.r1, box.gapY, 0], text: `największa różnica ${inp.gapText}`, style: 'value', color: 'accent', anchor: 'right', tags: tagged },
    ],
  });
  return actors;
}

// ─────────────────────────── tabela kroku 8 ───────────────────────────

export function rulesTable(rows: Array<{ header: string; when: string; gap: string }>): OverlaySpec {
  return { kind: 'table', id: 'reguly', placement: 'bottom', columns: ['kiedy wolno', 'różnica na granicy reguły'], rows: rows.map((r) => ({ header: r.header, cells: [{ text: r.when }, { text: r.gap, strong: true }] })) };
}
