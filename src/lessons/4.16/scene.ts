/**
 * Lekcja 4.16 — sceny płaskie (kamera ortograficzna). Wszystkie rysunki to wykres w ramce `Frame`:
 * szerokość i wysokość ramki w jednostkach sceny dobrane do obszaru (kroki i piaskownica, pułapki, zadania).
 * Kolory części 4: niebieski = zwykły przebieg i przyjęte, pomarańczowy = wada i odrzucone, accent = bieżąca liczba, kreska oczekiwana, obszar.
 */
import { ease, lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, MINUS } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, AxisTick, BlocksSpec, CameraSpec, Color, LabelItem, LinesSpec, SceneSpec, Vec3 } from '../../engine/types';
import type { RejectionPoint } from '../../stats/generators';
import {
  DRAWS_PER_SECOND, FRAME_MEAN, FRAME_SD, GAP_BIN, GAP_MAX, MEAN_GAP, LAMPS, REJ, REJ_BIN, REJ_BINS, SUM_REACH, ZONE_NAMES,
  bellPdf, cumulativeShares, expCdf, gapOf, sumPdf, type AliasColumn, type BmPoint, type Density,
} from './model';
import type { AliasTable } from '../../stats/generators';

// ───────────── ramka, wykres, pomocniki ─────────────

export interface Frame { w: number; h: number }
export const F_STEP: Frame = { w: 21, h: 19.4 };
export const F_TRAP: Frame = { w: 21, h: 14.2 };
export const F_TASK: Frame = { w: 21, h: 15.8 };
export const camOf = (f: Frame): CameraSpec => ({ mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w });

export interface Plot { x0: number; x1: number; y0: number; y1: number; X: (v: number) => number; Y: (v: number) => number }
export function plotOf(f: Frame, xd: [number, number], yd: [number, number], m: { l?: number; r?: number; t?: number; b?: number } = {}): Plot {
  const x0 = -f.w / 2 + (m.l ?? 3.6), x1 = f.w / 2 - (m.r ?? 1.1), y0 = -f.h / 2 + (m.b ?? 2.6), y1 = f.h / 2 - (m.t ?? 1.7);
  return {
    x0, x1, y0, y1,
    X: (v) => x0 + ((v - xd[0]) / (xd[1] - xd[0])) * (x1 - x0),
    Y: (v) => y0 + ((v - yd[0]) / (yd[1] - yd[0])) * (y1 - y0),
  };
}
const hAxis = (id: string, p: Plot, ticks: AxisTick[], title?: string, y: number = p.y0): AxisSpec => ({ kind: 'axis', id, from: [p.x0, y, 0], to: [p.x1, y, 0], ticks, title, tickDir: [0, -1, 0] });
const vAxis = (id: string, p: Plot, ticks: AxisTick[], title?: string, x: number = p.x0, y0: number = p.y0, opacity?: number): AxisSpec => ({ kind: 'axis', id, from: [x, y0, 0], to: [x, p.y1, 0], ticks, title, tickDir: [-1, 0, 0], opacity });
const lab = (key: string, x: number, y: number, text: string, o: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [x, y, 0.3], text, ...o });
const labels = (id: string, items: LabelItem[]): ActorSpec => ({ kind: 'labels', id, items });
const line = (key: string, pts: Array<[number, number]>, color: Color, o: { width?: number; dashed?: boolean; opacity?: number } = {}): LinesSpec['series'][number] => ({
  key, points: pts.map(([x, y]): Vec3 => [x, y, 0.1]), color, width: o.width ?? 2, dashed: o.dashed, opacity: o.opacity,
});
const lines = (id: string, series: LinesSpec['series']): ActorSpec => ({ kind: 'lines', id, series });
const blocks = (id: string, shape: BlocksSpec['shape'], items: BlocksSpec['items']): ActorSpec => ({ kind: 'blocks', id, shape, items });
const fmtDens = (v: number): string => fmtNum(v, 3);
/** Szansa zapisana naukowo: „6,3 × 10^−5” (dwie cyfry znaczące); zero to „0”. */
export function fmtSci(p: number): string {
  if (!(p > 0)) return '0';
  let e = Math.floor(Math.log10(p)), m = Math.round((p / 10 ** e) * 10) / 10;
  if (m >= 10) { m = 1; e += 1; }
  return `${fmtNum(m, 1)} × 10^${e < 0 ? MINUS : ''}${Math.abs(e)}`;
}

/** Słupki histogramu stojące na dole wykresu; `perCount` — wysokość jednego losowania. */
function bars(id: string, p: Plot, counts: readonly number[], lo: number, binW: number, perCount: number, color: Color, opacity = 0.6, base: number = p.y0): ActorSpec {
  const w = (p.X(lo + binW) - p.X(lo)) * 0.9;
  return blocks(id, 'box', counts.map((c, i) => {
    const h = Math.max(0.001, c * perCount);
    return { key: `${id}${i}`, pos: [p.X(lo + (i + 0.5) * binW), base + h / 2, 0], size: [w, h, 0.1], color, opacity };
  }));
}
const ZERO_LINE: [number, number][] = [[0, 0], [0, 0]];

// ───────────── płynne przejścia między obrazami (animacje kroków) ─────────────

const scaleOpacity = (a: ActorSpec, f: number): ActorSpec => {
  switch (a.kind) {
    case 'blocks': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * f })) };
    case 'labels': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * f })) };
    case 'lines': return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * f })) };
    default: return { ...a, opacity: (a.opacity ?? 1) * f };
  }
};
function mixActor(a: ActorSpec, b: ActorSpec, p: number): ActorSpec {
  if (a.kind === 'blocks' && b.kind === 'blocks') return { ...b, items: mixBlocks(a.items, b.items, p) };
  if (a.kind === 'labels' && b.kind === 'labels') return { ...b, items: mixLabels(a.items, b.items, p) };
  if (a.kind === 'lines' && b.kind === 'lines') {
    const out: LinesSpec['series'] = [], bk = new Map(b.series.map((s) => [s.key, s]));
    for (const s of a.series) {
      const t = bk.get(s.key);
      if (!t) out.push({ ...s, opacity: (s.opacity ?? 1) * (1 - p) });
      else if (t.points.length === s.points.length) out.push({ ...t, opacity: lerp(s.opacity ?? 1, t.opacity ?? 1, p), points: t.points.map((q, i) => lerp3(s.points[i], q, p)) });
      else out.push({ ...s, key: `${s.key}~`, opacity: (s.opacity ?? 1) * (1 - p) }, { ...t, opacity: (t.opacity ?? 1) * p });
    }
    for (const t of b.series) if (!a.series.some((s) => s.key === t.key)) out.push({ ...t, opacity: (t.opacity ?? 1) * p });
    return { ...b, series: out };
  }
  if (a.kind === 'plane' && b.kind === 'plane') return { ...b, center: lerp3(a.center, b.center, p), size: [lerp(a.size[0], b.size[0], p), lerp(a.size[1], b.size[1], p)], opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) };
  if (a.kind === 'axis' && b.kind === 'axis') {
    if (JSON.stringify([a.from, a.to, a.ticks, a.title]) === JSON.stringify([b.from, b.to, b.ticks, b.title])) return { ...b, opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) };
    return p < 0.5 ? { ...a, opacity: (a.opacity ?? 1) * (1 - 2 * p) } : { ...b, opacity: (b.opacity ?? 1) * (2 * p - 1) };
  }
  return b;
}
/** Obraz w chwili p między a i b: wspólni aktorzy płyną, reszta gaśnie albo się pojawia. */
export function blend(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const key = (x: ActorSpec): string => `${x.kind}:${x.id}`;
  const A = new Map(a.actors.map((x) => [key(x), x])), B = new Map(b.actors.map((x) => [key(x), x]));
  const actors: ActorSpec[] = [];
  for (const [k, x] of A) actors.push(B.has(k) ? mixActor(x, B.get(k) as ActorSpec, p) : scaleOpacity(x, 1 - p));
  for (const [k, x] of B) if (!A.has(k)) actors.push(scaleOpacity(x, p));
  return { camera: b.camera, actors, overlays: p < 0.5 ? a.overlays : b.overlays, emphasize: b.emphasize, caption: p < 0.5 ? a.caption : b.caption };
}
/** Klatka animacji: krótkie wygaszanie poprzedniego obrazu, potem `mid(q)` rośnie do obrazu po kroku. */
export function appear(prev: SceneSpec, next: SceneSpec, mid: (q: number) => SceneSpec, t: number): SceneSpec {
  if (t <= 0) return prev;
  if (t >= 1) return next;
  const lead = 0.15;
  return t < lead ? blend(prev, mid(0), ease(t / lead)) : mid(ease((t - lead) / (1 - lead)));
}
/** Część odcinka 0…1 ułamka `q`: do rysowania rosnących linii. */
const part = (q: number, a: number, b: number): number => Math.min(1, Math.max(0, (q - a) / (b - a)));

// ───────────── krok 1: dystrybuanta i przerwy ─────────────

export interface CdfOpts {
  f?: Frame;
  curve: boolean;
  hist: { counts: readonly number[]; over: number; color: Color } | null;
  /** Klocek z liczbą u: biegnie od osi pionowej do krzywej i w dół (q: 0…1). */
  mark: { u: number; q: number; text: boolean } | null;
  mean: boolean;
  caption: string;
}
const HIST_REF = 700;
export function cdfScene(o: CdfOpts): SceneSpec {
  const f = o.f ?? F_STEP, p = plotOf(f, [0, GAP_MAX], [0, 1]), H = p.y1 - p.y0;
  const curve: Array<[number, number]> = Array.from({ length: 61 }, (_, i) => [p.X((i * GAP_MAX) / 60), p.Y(expCdf((i * GAP_MAX) / 60))]);
  const actors: ActorSpec[] = [
    hAxis('os-t', p, axisTicks([0, GAP_MAX], 5, fmtInt), 'przerwa [s]'),
    vAxis('os-u', p, axisTicks([0, 1], 5, (v) => fmtNum(v, 1)), 'ułamek u z generatora', p.x0, p.y0, o.curve ? 1 : 0),
    lines('krzywa', [line('cdf', curve, 'blue', { width: 3, opacity: o.curve ? 1 : 0 })]),
  ];
  actors.push(o.hist ? bars('slupki', p, o.hist.counts, 0, GAP_BIN, (0.36 * H) / HIST_REF, o.hist.color, 0.55) : bars('slupki', p, [], 0, GAP_BIN, 1, 'blue'));
  const items: LabelItem[] = [];
  if (o.hist) {
    items.push(lab('opis', p.x1, p.y0 + 1.6, `słupki: ile przerw w kawałku osi po ${fmtInt(GAP_BIN)} s`, { style: 'muted', anchor: 'right' }));
    if (o.hist.over > 0) items.push(lab('poza', p.x1, p.y0 + 0.4, `dłuższe niż ${fmtInt(GAP_MAX)} s: ${fmtInt(o.hist.over)}`, { style: 'muted', anchor: 'right' }));
  }
  const m = o.mark, A: [number, number] = m ? [p.x0, p.Y(m.u)] : [p.x0, p.y0], t = m ? gapOf(m.u) : 0;
  const Bp: [number, number] = m ? [p.X(t), p.Y(m.u)] : A, C: [number, number] = m ? [p.X(t), p.y0] : A;
  const L1 = Math.abs(Bp[0] - A[0]), L2 = Math.abs(Bp[1] - C[1]), at = m ? m.q * (L1 + L2) : 0;
  const head: [number, number] = at <= L1 ? [A[0] + (Bp[0] - A[0]) * (L1 ? at / L1 : 1), A[1]] : [Bp[0], Bp[1] - (Bp[1] - C[1]) * (L2 ? (at - L1) / L2 : 1)];
  const trail: Array<[number, number]> = at <= L1 ? [A, head] : [A, Bp, head];
  actors.push(lines('rzut', [line('sciezka', m ? trail : [[p.x0, p.y0], [p.x0, p.y0]], 'accent', { width: 3, dashed: true, opacity: m ? 1 : 0 })]));
  actors.push(blocks('klocek', 'box', m ? [{ key: 'u', pos: [head[0], head[1], 0.2], size: 0.5, color: 'accent' }] : []));
  if (m) {
    items.push(lab('u', p.x0 + 0.3, p.Y(m.u) + 0.55, `u = ${fmtNum(m.u, 2)}`, { style: 'value', color: 'accent', anchor: 'left' }));
    if (m.text && m.q >= 1) items.push(lab('wynik', p.X(t) + 0.2, p.y0 + 0.6, `${fmtFixed(t, 2)} s`, { style: 'value', color: 'accent', anchor: 'left' }));
  }
  actors.push(lines('srednia', [line('m', [[p.X(MEAN_GAP), p.y0], [p.X(MEAN_GAP), p.y0 + 0.5 * H]], 'accent', { width: 2, dashed: true, opacity: o.mean ? 1 : 0 })]));
  if (o.mean) {
    items.push(lab('srednia', p.X(MEAN_GAP) + 0.2, p.y0 + 0.5 * H + 0.1, `średnia ${fmtInt(MEAN_GAP)} s`, { style: 'normal', color: 'accent', anchor: 'left' }));
  }
  actors.push(labels('podpisy', items));
  return { camera: camOf(f), actors, caption: o.caption };
}

// ───────────── krok 2: odcinki osi (kategorie) ─────────────

export interface ZoneOpts { f?: Frame; shares: readonly number[]; counts: readonly number[]; u: number | null; caption: string }
export function zoneScene(o: ZoneOpts): SceneSpec {
  const f = o.f ?? F_STEP, p = plotOf(f, [0, 1], [0, 1]), H = p.y1 - p.y0, cum = cumulativeShares(o.shares);
  const total = o.counts.reduce((a, b) => a + b, 0), n = o.shares.length;
  const hit = o.u === null ? -1 : cum.findIndex((c) => (o.u as number) < c);
  const sx = p.x0 + 0.9, bx0 = p.x0 + 6.9, Lmax = p.x1 - bx0 - 1.7, ref = Math.max(...o.shares) * Math.max(total, 1) * 1.2;
  const seg = [], names: LabelItem[] = [], bar = [], ticks = [], cnt: LabelItem[] = [];
  for (let i = 0; i < n; i++) {
    const lo = i === 0 ? 0 : cum[i - 1], hi = cum[i], yc = p.Y((lo + hi) / 2);
    seg.push({ key: `o${i}`, pos: [sx, yc, 0] as Vec3, size: [1.3, Math.max(0.001, (hi - lo) * H * 0.99), 0.1] as Vec3, color: (i === hit ? 'accent' : i % 2 ? 'blueSoft' : 'blue') as Color });
    names.push(lab(`n${i}`, p.x0 + 1.9, yc, `${ZONE_NAMES[i]} ${fmtFixed(lo, 2)}–${fmtFixed(hi, 2)}`, { anchor: 'left' }));
    const len = ((o.counts[i] ?? 0) / ref) * Lmax;
    bar.push({ key: `b${i}`, pos: [bx0 + len / 2, yc, 0] as Vec3, size: [Math.max(0.001, len), 0.5, 0.1] as Vec3, color: 'blue' as Color, opacity: 0.85 });
    ticks.push(line(`e${i}`, [[bx0 + ((o.shares[i] * Math.max(total, 1)) / ref) * Lmax, yc - 0.45], [bx0 + ((o.shares[i] * Math.max(total, 1)) / ref) * Lmax, yc + 0.45]], 'accent', { width: 3, opacity: total > 0 ? 1 : 0 }));
    if (total > 0) cnt.push(lab(`c${i}`, bx0 + len + 0.2, yc, fmtInt(o.counts[i] ?? 0), { anchor: 'left' }));
  }
  const actors: ActorSpec[] = [
    vAxis('os-u', p, axisTicks([0, 1], 2, (v) => fmtNum(v, 1)), 'ułamek u z generatora'),
    blocks('odcinki', 'box', seg), lines('oczekiwane', ticks), blocks('slupki', 'box', bar),
    lines('rzut', [line('u', o.u === null ? [[p.x0, p.y0], [p.x0, p.y0]] : [[p.x0 - 0.2, p.Y(o.u)], [sx + 0.9, p.Y(o.u)]], 'accent', { width: 3, opacity: o.u === null ? 0 : 1 })]),
  ];
  const items: LabelItem[] = [...names, ...cnt];
  if (o.u !== null) items.push(lab('u', p.x0 - 0.4, p.Y(o.u), `u = ${fmtNum(o.u, 2)}`, { style: 'value', color: 'accent', anchor: 'right' }));
  if (total > 0) items.push(lab('opis', bx0, p.y1 + 0.5, 'kreska: ile powinno wypaść', { style: 'muted', anchor: 'left' }));
  actors.push(labels('podpisy', items));
  return { camera: camOf(f), actors, caption: o.caption };
}

// ───────────── krok 3: kolumny aliasów ─────────────

export interface AliasOpts {
  f?: Frame; table: AliasTable; columns: AliasColumn[]; showTable: boolean; example: { column: number; u2: number } | null; caption: string;
}
export function aliasScene(o: AliasOpts): SceneSpec {
  const f = o.f ?? F_STEP, n = o.columns.length;
  const top = Math.max(2, Math.ceil(Math.max(...o.columns.map((c) => c.own + c.fill)) * 2) / 2);
  const p = plotOf(f, [0, n], [0, top], { b: 3.6 }), cw = (p.X(1) - p.X(0)) * 0.78;
  const own: BlocksSpec['items'] = [], fill: BlocksSpec['items'] = [], names: LabelItem[] = [];
  o.columns.forEach((c, j) => {
    const cx = p.X(j + 0.5), h1 = Math.max(0.001, p.Y(c.own) - p.y0), h2 = Math.max(0.001, p.Y(c.fill) - p.y0);
    own.push({ key: `w${j}`, pos: [cx, p.y0 + h1 / 2, 0] as Vec3, size: [cw, h1, 0.1] as Vec3, color: 'blue' as Color });
    fill.push({ key: `d${j}`, pos: [cx, p.y0 + h1 + h2 / 2, 0] as Vec3, size: [cw, h2, 0.1] as Vec3, color: 'orange' as Color, opacity: c.fill > 0 ? 1 : 0 });
    names.push(lab(`n${j}`, cx, p.y0 - 0.5, ZONE_NAMES[j], { anchor: 'top' }));
    if (o.showTable) {
      const th = o.table.threshold[j];
      names.push(lab(`t${j}`, cx, p.y0 - 1.2, `próg ${fmtNum(th, 2)}`, { anchor: 'top', style: 'muted' }));
      names.push(lab(`a${j}`, cx, p.y0 - 1.85, th < 1 ? `alias ${ZONE_NAMES[o.table.alias[j]]}` : 'bez aliasu', { anchor: 'top', style: 'muted', color: th < 1 ? 'orange' : undefined }));
    }
  });
  const actors: ActorSpec[] = [
    vAxis('os-h', p, axisTicks([0, top], 4, (v) => fmtNum(v, 1)), 'wysokość kolumny'),
    lines('poziom1', [line('1', [[p.x0, p.Y(1)], [p.x1, p.Y(1)]], 'accent', { width: 2, dashed: true })]),
    blocks('wlasne', 'box', own), blocks('dopelnienie', 'box', fill),
  ];
  const ex = o.example;
  actors.push(blocks('losowanie', 'sphere', ex ? [{ key: 'u2', pos: [p.X(ex.column + 0.5), p.Y(ex.u2), 0.3], size: 0.45, color: 'accent' }] : []));
  actors.push(lines('rzut', [line('u2', ex ? [[p.X(ex.column + 0.5) - cw / 2, p.Y(ex.u2)], [p.X(ex.column + 0.5) + cw / 2, p.Y(ex.u2)]] : [[p.x0, p.y0], [p.x0, p.y0]], 'accent', { width: 3, dashed: true, opacity: ex ? 1 : 0 })]));
  const items = [...names];
  if (ex) items.push(lab('druga', p.X(ex.column + 0.5), p.Y(1) + 0.65, `druga liczba ${fmtNum(ex.u2, 2)}`, { style: 'value', color: 'accent', anchor: 'bottom' }));
  actors.push(labels('podpisy', items));
  return { camera: camOf(f), actors, caption: o.caption };
}

// ───────────── krok 4: odrzucanie pod krzywą ─────────────

export interface RejectOpts {
  f?: Frame; d: Density; ceiling: number; points: readonly RejectionPoint[]; accepted: readonly number[]; total: number; bad: boolean; tries?: number; caption: string;
}
export function rejectScene(o: RejectOpts): SceneSpec {
  const f = o.f ?? F_STEP, band = f.h * 0.215, ymax = Math.max(o.ceiling, o.d.peak) * 1.06;
  const p = plotOf(f, [REJ.lo, REJ.hi], [0, 1]), ry0 = p.y0 + band + 1.0, Yr = (v: number): number => ry0 + (v / ymax) * (p.y1 - ry0);
  const curve: Array<[number, number]> = Array.from({ length: 81 }, (_, i) => {
    const x = REJ.lo + ((REJ.hi - REJ.lo) * i) / 80;
    return [p.X(x), Yr(o.d.f(x))];
  });
  const rectH = Yr(o.ceiling) - ry0;
  const pts = o.points.map((q, i) => ({ key: `p${i}`, pos: [p.X(q.x), Yr(q.y), 0.1] as Vec3, size: 0.17, color: (q.accepted ? 'blue' : 'orange') as Color, opacity: 0.85 }));
  const perCount = (band * 0.85) / Math.max(1, o.total * o.d.peak * REJ_BIN * 1.15);
  const ref = (): Array<[number, number]> => Array.from({ length: 41 }, (_, i) => {
    const x = REJ.lo + ((REJ.hi - REJ.lo) * i) / 40;
    return [p.X(x), p.y0 + o.total * o.d.f(x) * REJ_BIN * perCount];
  });
  const hist = Array.from({ length: REJ_BINS }, () => 0);
  for (const x of o.accepted) hist[Math.min(REJ_BINS - 1, Math.floor((x - REJ.lo) / REJ_BIN))]++;
  const actors: ActorSpec[] = [
    hAxis('os-x', p, axisTicks([REJ.lo, REJ.hi], 5, fmtInt), 'czas ładowania tekstury [ms]'),
    vAxis('os-g', p, axisTicks([0, ymax], 3, fmtDens), 'gęstość [na ms]', p.x0, ry0),
    { kind: 'plane', id: 'prostokat', center: [(p.x0 + p.x1) / 2, ry0 + rectH / 2, -0.1], size: [p.x1 - p.x0, rectH], normal: 'z', color: 'accent', opacity: 0.1, outline: true },
    lines('krzywa', [line('f', curve, 'ink', { width: 3 })]),
    blocks('punkty', 'sphere', pts),
    bars('hist', p, hist, REJ.lo, REJ_BIN, perCount, o.bad ? 'orange' : 'blue', 0.75),
    lines('wzorzec', [line('ref', ref(), 'accent', { width: 2 })]),
    labels('podpisy', [
      lab('stan', p.x1, p.y1 + 0.5, `przyjęte: ${fmtInt(o.accepted.length)} z ${fmtInt(o.tries ?? o.points.length)}`, { style: 'value', anchor: 'right' }),
      lab('hist', p.x1, p.y0 + band + 0.35, 'histogram przyjętych x', { style: 'muted', anchor: 'right' }),
    ]),
  ];
  return { camera: camOf(f), actors, caption: o.caption };
}

// ───────────── krok 5: koło Box–Mullera ─────────────

export interface BmOpts { f?: Frame; cloud: ReadonlyArray<readonly [number, number]>; point: BmPoint | null; q: number; ring: number | null; range?: number; caption: string }
export function bmScene(o: BmOpts): SceneSpec {
  const f = o.f ?? F_STEP, range = o.range ?? 3.5, S = (Math.min(f.w, f.h) / 2 - 1.9) / range, R = range * S;
  const whole = Array.from({ length: 2 * Math.floor(range) + 1 }, (_, i) => i - Math.floor(range));
  const tk: AxisTick[] = whole.map((v) => ({ t: (v + range) / (2 * range), label: fmtInt(v) }));
  const ring = (r: number): Array<[number, number]> => Array.from({ length: 73 }, (_, i) => [r * S * Math.cos((i * Math.PI) / 36), r * S * Math.sin((i * Math.PI) / 36)]);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-z1', from: [-R, 0, 0], to: [R, 0, 0], ticks: tk, tickDir: [0, -1, 0] },
    { kind: 'axis', id: 'os-z2', from: [0, -R, 0], to: [0, R, 0], ticks: tk, tickDir: [-1, 0, 0] },
    lines('kola', whole.filter((v) => v >= 1).map((r) => line(`r${r}`, ring(r), 'grid', { width: 1, dashed: true }))),
    blocks('chmura', 'sphere', o.cloud.map(([a, b], i) => ({ key: `c${i}`, pos: [a * S, b * S, 0] as Vec3, size: 0.11, color: 'blue' as Color, opacity: 0.4 }))),
  ];
  const pt = o.point, q = o.q, items: LabelItem[] = [lab('z1', R - 0.1, 0.55, 'z₁', { style: 'muted', anchor: 'left' }), lab('z2', 0.45, R + 0.1, 'z₂', { style: 'muted', anchor: 'left' })];
  const px = pt ? pt.z1 * S : 0, py = pt ? pt.z2 * S : 0;
  const a1 = part(q, 0, 0.3), a2 = part(q, 0.3, 0.5), a3 = part(q, 0.5, 1);
  const arcN = pt ? Math.max(2, Math.round(24 * a2)) : 2;
  const arc: Array<[number, number]> = pt ? Array.from({ length: arcN }, (_, i) => {
    const ang = (pt.angle * a2 * i) / (arcN - 1);
    return [1.0 * S * Math.cos(ang), 1.0 * S * Math.sin(ang)];
  }) : ZERO_LINE;
  const rad: Array<[number, number]> = [[0, 0], [px * a1, py * a1]];
  actors.push(lines('kolo', [
    line('promien', rad, 'accent', { width: 3, opacity: pt ? 1 : 0 }),
    line('kat', arc, 'orange', { width: 3, opacity: pt && a2 > 0 ? 1 : 0 }),
    line('rzut1', [[px, py], [px, py * (1 - a3)]], 'accent', { width: 2, dashed: true, opacity: pt && a3 > 0 ? 1 : 0 }),
    line('rzut2', [[px, py], [px * (1 - a3), py]], 'accent', { width: 2, dashed: true, opacity: pt && a3 > 0 ? 1 : 0 }),
    line('pierscien', o.ring === null ? ZERO_LINE : ring(o.ring), 'accent', { width: 2, dashed: true, opacity: o.ring === null ? 0 : 1 }),
  ]));
  actors.push(blocks('punkt', 'sphere', pt && q > 0 ? [{ key: 'pt', pos: [px * a1, py * a1, 0.3], size: 0.36, color: 'accent' }] : []));
  actors.push(blocks('klocki-z', 'box', pt && a3 >= 1 ? [
    { key: 'k1', pos: [px, 0, 0.2], size: [0.42, 0.42, 0.2], color: 'blue' }, { key: 'k2', pos: [0, py, 0.2], size: [0.42, 0.42, 0.2], color: 'blue' }] : []));
  if (pt && a1 >= 1) items.push(lab('promien', px + 0.6, py / 2 + 0.4, `promień ${fmtFixed(pt.radius, 3)}`, { anchor: 'left' }));
  if (pt && a2 >= 1) items.push(lab('kat', 1.2 * S * Math.cos(pt.angle / 2) + 0.15, 0.2 * S * Math.sin(pt.angle / 2) + 0.15, `kąt: ${fmtNum(pt.turn, 2)} obrotu`, { anchor: 'left', style: 'muted' }));
  if (pt && a3 >= 1) {
    items.push(lab('t1', px, 0.7, `z₁ = ${fmtFixed(pt.z1, 3)} → ${fmtFixed(pt.t1, 2)} ms`, { anchor: 'bottom', style: 'value', color: 'accent' }));
    items.push(lab('t2', -0.45, py, `z₂ = ${fmtFixed(pt.z2, 3)} → ${fmtFixed(pt.t2, 2)} ms`, { anchor: 'right', style: 'value', color: 'accent' }));
  }
  if (o.ring !== null) items.push(lab('ring', 0.4, o.ring * S + 0.45, `promień ${fmtFixed(o.ring, 3)}`, { anchor: 'left' }));
  actors.push(labels('podpisy', items));
  return { camera: camOf(f), actors, caption: o.caption };
}

// ───────────── krok 6: mapa sposobów ─────────────

export function mapScene(): SceneSpec {
  return {
    camera: camOf(F_STEP), actors: [],
    overlays: [{
      kind: 'table', id: 'mapa', placement: 'full', title: 'Który sposób do czego',
      columns: ['Co losujemy', 'Sposób', 'Przepis'],
      rows: [
        { header: 'przerwa między błędami', cells: [{ text: 'odwracanie dystrybuanty', strong: true }, { text: `−${fmtInt(MEAN_GAP)} × ln(1 − u)` }] },
        { header: 'strefa startowa', cells: [{ text: 'odcinki osi 0–1; aliasy, gdy kategorii jest dużo', strong: true }, { text: 'strefa, w której odcinku leży u' }] },
        { header: 'czas klatki (dzwon)', cells: [{ text: 'Box–Muller', strong: true }, { text: `${fmtInt(FRAME_MEAN)} + ${fmtNum(FRAME_SD, 1)} × z` }] },
        { header: 'wartość z narysowanej krzywej', cells: [{ text: 'odrzucanie pod krzywą', strong: true }, { text: 'przyjmij x, gdy punkt leży pod krzywą' }] },
      ],
    }],
    caption: 'Cztery wielkości z pytania i sposób dla każdej.',
  };
}

// ───────────── piaskownica: histogram z krzywą ─────────────

export interface HistOpts {
  f?: Frame; lo: number; hi: number; counts: readonly number[]; expected: (x: number) => number; xTitle: string; xTicks: AxisTick[];
  marks: Array<{ x: number; text: string; color: Color }>; over: string | null; caption: string; barColor?: Color;
}
export function histScene(o: HistOpts): SceneSpec {
  const f = o.f ?? F_STEP, bins = o.counts.length, bw = (o.hi - o.lo) / bins;
  const curve: number[] = Array.from({ length: 81 }, (_, i) => o.expected(o.lo + ((o.hi - o.lo) * i) / 80));
  const top = Math.max(1, ...o.counts, ...curve) * 1.15;
  const p = plotOf(f, [o.lo, o.hi], [0, top]);
  const actors: ActorSpec[] = [
    hAxis('os-x', p, o.xTicks, o.xTitle),
    vAxis('os-n', p, axisTicks([0, top], 4, fmtInt), 'losowań w kawałku osi'),
    bars('slupki', p, o.counts, o.lo, bw, (p.y1 - p.y0) / top, o.barColor ?? 'blue', 0.7),
    lines('wzorzec', [line('f', curve.map((v, i): [number, number] => [p.X(o.lo + ((o.hi - o.lo) * i) / 80), p.Y(v)]), 'accent', { width: 3 })]),
    lines('kreski', o.marks.map((m, i) => line(`m${i}`, [[p.X(m.x), p.y0], [p.X(m.x), p.y1]], m.color, { width: 2, dashed: true }))),
  ];
  const items: LabelItem[] = o.marks.map((m, i) => lab(`m${i}`, p.X(m.x) + 0.15, p.y1 - 0.2 - i * 0.8, m.text, { anchor: 'left', color: m.color }));
  if (o.over) items.push(lab('poza', p.x1, p.y0 + 0.4, o.over, { style: 'muted', anchor: 'right' }));
  actors.push(labels('podpisy', items));
  return { camera: camOf(f), actors, caption: o.caption };
}

// ───────────── pułapka 1: losowania do pierwszego zera ─────────────

const pow10 = (k: number): string => (k <= 4 ? fmtInt(10 ** k) : `10^${k}`);
export interface ZeroOpts { lamps: number; mean: number; sim: number | null; wrong: boolean }
export function zeroScene(o: ZeroOpts): SceneSpec {
  const f = F_TRAP, p = plotOf(f, [0, 10], [0, 1], { l: 3.4 }), at = (v: number): number => p.X(Math.log10(v));
  const ticks: AxisTick[] = [0, 2, 4, 6, 8, 10].map((k) => ({ t: k / 10, label: pow10(k) }));
  const mk = (key: string, v: number, h: number, color: Color) => line(key, [[at(v), p.y0], [at(v), p.y0 + h]], color, { width: 3, dashed: true });
  const side = (x: number): 'left' | 'right' => (x > 0 ? 'right' : 'left'), off = (x: number): number => (x > 0 ? -0.2 : 0.2);
  const items: LabelItem[] = [
    lab('sek', at(DRAWS_PER_SECOND) + off(at(DRAWS_PER_SECOND)), p.y0 + 1.2, `jedna sekunda przy ${fmtSci(DRAWS_PER_SECOND)} losowań na sekundę`, { style: 'muted', anchor: side(at(DRAWS_PER_SECOND)) }),
    lab('srednio', at(o.mean) + off(at(o.mean)), p.y0 + 2.8, `średnio: ${fmtInt(o.mean)} losowań`, { style: 'value', anchor: side(at(o.mean)), color: 'accent' }),
  ];
  if (o.sim !== null) items.push(lab('tu', at(o.sim) + off(at(o.sim)), p.y0 + 4.4, `w tym losowaniu: ${fmtInt(o.sim)}`, { style: 'value', anchor: side(at(o.sim)), color: 'orange' }));
  items.push(lab('wynik', 0, p.y1 - 1.3, o.wrong ? 'przerwa = ∞' : 'przerwa = 0 s', { style: 'title', color: o.wrong ? 'orange' : 'blue', anchor: 'center' }));
  items.push(lab('wzor', 0, p.y1 - 0.4, o.wrong ? `−${fmtInt(MEAN_GAP)} × ln(0): logarytm zera nie istnieje` : `−${fmtInt(MEAN_GAP)} × ln(1 − 0) = −${fmtInt(MEAN_GAP)} × ln(1) = 0 s`, { style: 'muted', anchor: 'center' }));
  return {
    camera: camOf(f),
    actors: [
      hAxis('os-n', p, ticks, 'losowania do pierwszego u = 0 (skala logarytmiczna)'),
      lines('kreski', [mk('sek', DRAWS_PER_SECOND, 1.2, 'neutral'), mk('sr', o.mean, 2.8, 'accent'), line('tu', o.sim === null ? [[p.x0, p.y0], [p.x0, p.y0]] : [[at(o.sim), p.y0], [at(o.sim), p.y0 + 4.4]], 'orange', { width: 3, dashed: true, opacity: o.sim === null ? 0 : 1 })]),
      labels('podpisy', items),
    ],
    caption: o.sim === null ? `Przy ${fmtInt(LAMPS[LAMPS.length - 1])} lampkach zera nie da się doczekać na żywo; liczy się rachunek.` : 'Pomarańczowa kreska: losowanie na żywo. Druga kreska: średnia z rachunku.',
  };
}

// ───────────── pułapka 2: ogony ─────────────

const LOG_LO = -9;
export interface TailOpts { f?: Frame; k: number; bell: readonly number[]; sum: readonly number[]; n: number; bw: number }
export function tailScene(o: TailOpts): SceneSpec {
  const f = o.f ?? F_TRAP, p = plotOf(f, [-7, 7], [0, 1], { l: 3.8 }), Yl = (v: number): number => p.y0 + ((Math.log10(v) - LOG_LO) / -LOG_LO) * (p.y1 - p.y0);
  const xs = Array.from({ length: 141 }, (_, i) => -7 + i * 0.1);
  const bell = xs.map((x): [number, number] => [p.X(x), Yl(Math.max(1e-9, bellPdf(x)))]);
  const sumPts = xs.filter((x) => Math.abs(x) < SUM_REACH && sumPdf(SUM_REACH + x) >= 1e-9).map((x): [number, number] => [p.X(x), Yl(sumPdf(SUM_REACH + x))]);
  const ticks: AxisTick[] = [0, -2, -4, -6, -8].map((k) => ({ t: (k - LOG_LO) / -LOG_LO, label: k === 0 ? '1' : k === -2 ? '0,01' : `10^${MINUS}${-k}` }));
  const hticks: AxisTick[] = [-6, -4, -2, 0, 2, 4, 6].map((v) => ({ t: (v + 7) / 14, label: fmtInt(v) }));
  const dots = (id: string, counts: readonly number[], dx: number, color: Color): ActorSpec => blocks(id, 'box', counts.flatMap((c, i) => c > 0
    ? [{ key: `${id}${i}`, pos: [p.X(-7 + (i + 0.5) * o.bw) + dx, Yl(c / (o.n * o.bw)), 0.1] as Vec3, size: [0.24, 0.24, 0.1] as Vec3, color }] : []));
  const k = o.k;
  return {
    camera: camOf(f),
    actors: [
      hAxis('os-x', p, hticks, 'odchylenia od średniej'),
      vAxis('os-g', p, ticks, 'gęstość (skala logarytmiczna)'),
      lines('krzywe', [line('dzwon', bell, 'blue', { width: 3 }), line('suma', sumPts.length > 1 ? sumPts : [[p.x0, p.y0], [p.x0, p.y0]], 'orange', { width: 3 })]),
      dots('probka-dzwon', o.bell, -0.12, 'blue'), dots('probka-suma', o.sum, 0.12, 'orange'),
      lines('prog', [line('minus', [[p.X(-k), p.y0], [p.X(-k), p.y1]], 'accent', { width: 2, dashed: true }), line('plus', [[p.X(k), p.y0], [p.X(k), p.y1]], 'accent', { width: 2, dashed: true })]),
      labels('podpisy', [
        lab('prog', p.X(k) + (k >= 5 ? -0.15 : 0.15), p.y1 - 0.3, `dalej niż ${fmtInt(k)}`, { anchor: k >= 5 ? 'right' : 'left', color: 'accent' }),
        lab('l1', p.X(-6.8), p.y1 - 0.3, 'dzwon (Box–Muller)', { anchor: 'left', color: 'blue' }),
        lab('l2', p.X(-6.8), p.y1 - 1.1, 'suma 12 liczb minus 6', { anchor: 'left', color: 'orange' }),
      ]),
    ],
    caption: 'Linie: gęstość z rachunku. Kwadraciki: losowania w kawałkach po pół odchylenia; pusty kawałek nie ma kwadracika.',
  };
}
