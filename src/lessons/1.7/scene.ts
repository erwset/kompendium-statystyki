/**
 * Lekcja 1.7 — budowa obrazu. Czyste funkcje: opis panelu histogramu → aktorzy SceneSpec.
 *
 * Panel = oś wartości, oś liczby sesji, słupki w dwóch warstwach (dół: mocny sprzęt albo wszystkie sesje,
 * góra: słaby sprzęt), trójkąt średniej (`accent`) pod osią, przerywane linie miar pozycyjnych (`ink`)
 * z podpisami ułożonymi w rzędy bez nachodzenia, pas „średnia ± 1 ms”, klamra przedziału.
 * Bez podziału obie warstwy mają ten sam kolor, więc po włączeniu kolorów słupek „rozpada się” na dwie części.
 * `mixScenes` miesza dwa obrazy (wspólni aktorzy jadą i przenikają, pozostali gasną albo się pojawiają).
 */
import { lerp, lerp3, mixBlocks } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { SCENE_AREA, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';

// ───────────────────────────── odmiana i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const withUnit = (x: number, unit: string, d = 2): string => `${fmtFixed(x, d)} ${unit}`;
/** Odsetek z liczby sesji, jedno miejsce: 57 z 1000 → „5,7%”. */
export const pct1 = (count: number, n: number): string => `${fmtFixed((100 * count) / n, 1)}%`;
export const num = fmtNum;

// ───────────────────────────── kamery ─────────────────────────────

export interface View {
  cam: CameraSpec;
  area: PixelArea;
}
const cam = (viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight, viewWidth: 23.4 });
/** Kroki i piaskownica (684 × 631 px), pułapki (667 × 450), zadania (624 × 470). */
export const STEPS_VIEW: View = { cam: cam(21.6), area: SCENE_AREA.kroki };
export const TRAP_VIEW: View = { cam: cam(15.8), area: SCENE_AREA.pulapki };
export const TASK_VIEW: View = { cam: cam(17.7), area: SCENE_AREA.zadania };

/** Połowa widocznej szerokości kadru (jednostki sceny). */
export const halfWidth = (v: View): number => {
  const vh = Math.max(v.cam.viewHeight ?? 12, (v.cam.viewWidth ?? 0) / (v.area.W / v.area.H));
  return (vh * v.area.W) / v.area.H / 2;
};

// ───────────────────────────── panel histogramu ─────────────────────────────

export interface Marker {
  key: string;
  value: number;
  label: string;
  tag?: string;
  /** false — sam podpis w rzędzie, bez przerywanej linii (np. podpis pasa). */
  line?: boolean;
}

export interface Panel {
  id: string;
  view: View;
  /** Położenie wykresu w scenie: oś wartości od x0 do x1 na wysokości y0; najwyższy słupek sięga y1. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Dziedzina osi wartości i szerokość koszyka (koszyki zaczynają się od d0). */
  d0: number;
  d1: number;
  bw: number;
  values: readonly number[];
  /** Słaby sprzęt (warstwa górna); bez tego pola wszystkie sesje są w warstwie dolnej. */
  weak?: readonly boolean[];
  /** 'plain' — jeden kolor; 'hw' — mocny niebieski, słaby pomarańczowy; 'split' — kolor według progu. */
  mode?: 'plain' | 'hw' | 'split';
  split?: number;
  /** Górna granica osi liczby sesji (domyślnie zaokrąglony najwyższy słupek). */
  yMax?: number;
  mean?: { value: number; label: string };
  markers?: Marker[];
  band?: { lo: number; hi: number };
  bracket?: { lo: number; hi: number; label: string; tag?: string };
  title?: string;
  /** Wysokość tytułu (domyślnie nad najwyższym rzędem podpisów). */
  titleY?: number;
  axisTitle?: string;
  /** Podpis „za osią: k” przy prawym końcu, gdy część wartości wypada poza dziedzinę. */
  showOutside?: boolean;
  opacity?: number;
  extra?: LabelItem[];
}

const TICK_CHAR = 7;
const ROW_H = 0.66;
const BLOCK_Z = 0;

export const binCount = (p: Pick<Panel, 'd0' | 'd1' | 'bw'>): number => Math.max(1, Math.round((p.d1 - p.d0) / p.bw - 1e-9));
export const xOf = (p: Pick<Panel, 'x0' | 'x1' | 'd0' | 'd1'>, v: number): number => p.x0 + ((v - p.d0) * (p.x1 - p.x0)) / (p.d1 - p.d0);

/** Liczebności koszyków w dwóch warstwach i liczba wartości poza dziedziną. */
export function layerCounts(p: Pick<Panel, 'd0' | 'd1' | 'bw' | 'values' | 'weak'>): { bottom: number[]; top: number[]; outside: number } {
  const bins = binCount(p);
  const bottom = new Array<number>(bins).fill(0);
  const top = new Array<number>(bins).fill(0);
  let outside = 0;
  p.values.forEach((v, i) => {
    const k = Math.floor((v - p.d0) / p.bw + 1e-9);
    if (k < 0 || k >= bins) {
      outside++;
      return;
    }
    if (p.weak?.[i]) top[k]++;
    else bottom[k]++;
  });
  return { bottom, top, outside };
}

export function niceMax(top: number): number {
  const t = niceTicks(0, Math.max(1, top), 3);
  const last = t[t.length - 1];
  return last >= top ? last : top;
}

/** Szerokość podpisu w jednostkach sceny (szacunek: znak ok. 7 px, wcięcia 10 px). */
export const labelWidth = (v: View, text: string, char = TICK_CHAR): number => (text.length * char + 10) * unitsPerPixel(v.cam, v.area);

/** Rzędy podpisów linii: każda linia w najniższym rzędzie, w którym jej podpis nie zachodzi na wcześniejsze. */
export function markerRows(p: Panel, markers: readonly Marker[]): number[] {
  const order = markers.map((_, i) => i).sort((i, j) => markers[i].value - markers[j].value || i - j);
  const placed: Array<Array<[number, number]>> = [];
  const rows = new Array<number>(markers.length).fill(0);
  const gap = 6 * unitsPerPixel(p.view.cam, p.view.area);
  for (const i of order) {
    const w = labelWidth(p.view, markers[i].label);
    const cx = xOf(p, markers[i].value);
    const a = cx - w / 2 - gap;
    const b = cx + w / 2 + gap;
    let r = 0;
    while (placed[r]?.some(([x, y]) => Math.min(b, y) > Math.max(a, x))) r++;
    (placed[r] ??= []).push([a, b]);
    rows[i] = r;
  }
  return rows;
}

export const rowsUsed = (p: Panel): number => (p.markers && p.markers.length > 0 ? Math.max(...markerRows(p, p.markers)) + 1 : 0);

export function barColors(mode: Panel['mode'], bottom: boolean, splitLeft: boolean): Color {
  if (mode === 'hw') return bottom ? 'blue' : 'orange';
  if (mode === 'split') return splitLeft ? 'blue' : 'orange';
  return 'neutral';
}

/** Słupki panelu (klucze: `${id}-a${k}` warstwa dolna, `${id}-b${k}` górna). */
export function panelBars(p: Panel): BlockItem[] {
  const { bottom, top } = layerCounts(p);
  const yMax = p.yMax ?? niceMax(Math.max(...bottom.map((b, k) => b + top[k])));
  const hOf = (c: number): number => ((p.y1 - p.y0) * c) / yMax;
  const bwx = (p.x1 - p.x0) / binCount(p);
  const op = p.opacity ?? 1;
  const out: BlockItem[] = [];
  const mode = p.mode ?? 'plain';
  for (let k = 0; k < bottom.length; k++) {
    const lo = p.d0 + k * p.bw;
    const hi = lo + p.bw;
    const xc = p.x0 + (k + 0.5) * bwx;
    const left = p.split !== undefined && hi <= p.split + 1e-9;
    const range = `od ${num(lo)} do ${num(hi)}`;
    const hb = hOf(bottom[k]);
    if (bottom[k] > 0) {
      const tag = mode === 'hw' ? 'mocny' : mode === 'split' ? (left ? 'szybkie' : 'wolne') : 'sesje';
      const who = mode === 'hw' ? ', mocny sprzęt' : p.weak ? ', mocny sprzęt' : '';
      out.push({ key: `${p.id}-a${k}`, pos: [xc, p.y0 + hb / 2, BLOCK_Z], size: [bwx * 0.9, hb, 0.2], color: barColors(mode, true, left), opacity: op, tags: [tag], info: `${range}: ${sesji(bottom[k])}${who}` });
    }
    if (top[k] > 0) {
      const ht = hOf(top[k]);
      const tag = mode === 'hw' ? 'slaby' : mode === 'split' ? (left ? 'szybkie' : 'wolne') : 'sesje';
      out.push({ key: `${p.id}-b${k}`, pos: [xc, p.y0 + hb + ht / 2, BLOCK_Z], size: [bwx * 0.9, ht, 0.2], color: barColors(mode, false, left), opacity: op, tags: [tag], info: `${range}: ${sesji(top[k])}, słaby sprzęt` });
    }
  }
  return out;
}

/** Wszyscy aktorzy panelu. */
export function panelActors(p: Panel): ActorSpec[] {
  const op = p.opacity ?? 1;
  const { bottom, top, outside } = layerCounts(p);
  const yMax = p.yMax ?? niceMax(Math.max(...bottom.map((b, k) => b + top[k])));
  const width = p.x1 - p.x0;
  const xTicks = axisTicks([p.d0, p.d1], Math.max(3, Math.round(width / 2.3)), (v) => num(v, 1));
  const xAxis: AxisSpec = { kind: 'axis', id: `${p.id}-osx`, from: [p.x0, p.y0, 0], to: [p.x1, p.y0, 0], ticks: xTicks, opacity: op };
  const yAxis: AxisSpec = { kind: 'axis', id: `${p.id}-osy`, from: [p.x0, p.y0, 0], to: [p.x0, p.y1, 0], ticks: axisTicks([0, yMax], 3, (v) => fmtInt(v)), tickDir: [-1, 0, 0], opacity: op };
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const lab = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, ...extra, opacity: op * (extra.opacity ?? 1) });
  const u = unitsPerPixel(p.view.cam, p.view.area);
  const frameRight = halfWidth(p.view);

  if (p.mean) {
    const xm = xOf(p, p.mean.value);
    series.push({
      key: 'trojkat',
      points: [
        [xm, p.y0 - 1.15, 0.3],
        [xm + 0.24, p.y0 - 1.5, 0.3],
        [xm - 0.24, p.y0 - 1.5, 0.3],
        [xm, p.y0 - 1.15, 0.3],
      ],
      color: 'accent',
      width: 3,
      opacity: op,
      tags: ['srednia'],
    });
    const w = labelWidth(p.view, p.mean.label, 6.6);
    const right = xm + 0.3 + w + 4 * u > frameRight - 0.1;
    labels.push(lab('srednia', [right ? xm - 0.3 : xm + 0.3, p.y0 - 1.6, 0.3], p.mean.label, { style: 'muted', anchor: right ? 'right' : 'left', tags: ['srednia'] }));
  }
  const markers = p.markers ?? [];
  const rows = markerRows(p, markers);
  markers.forEach((m, i) => {
    const x = xOf(p, m.value);
    const topY = p.y1 + 0.35 + rows[i] * ROW_H;
    if (m.line !== false)
      series.push({
      key: `m-${m.key}`,
      points: [
        [x, p.y0, 0.3],
        [x, topY, 0.3],
      ],
      color: 'ink',
      width: 2,
      dashed: true,
      opacity: op,
      tags: m.tag ? [m.tag] : [],
    });
    labels.push(lab(`m-${m.key}`, [x, topY + 0.3, 0.3], m.label, { tags: m.tag ? [m.tag] : [] }));
  });
  if (p.bracket) {
    const a = xOf(p, Math.max(p.d0, p.bracket.lo));
    const b = xOf(p, Math.min(p.d1, p.bracket.hi));
    const y = p.y1 + 0.25;
    series.push({
      key: 'klamra',
      points: [
        [a, y - 0.2, 0.4],
        [a, y, 0.4],
        [b, y, 0.4],
        [b, y - 0.2, 0.4],
      ],
      color: 'blue',
      width: 3,
      opacity: op,
      tags: p.bracket.tag ? [p.bracket.tag] : [],
    });
    labels.push(lab('klamra', [(a + b) / 2, y + 0.42, 0.4], p.bracket.label, { color: 'blue', tags: p.bracket.tag ? [p.bracket.tag] : [] }));
  }
  if (p.title) {
    const titleY = p.titleY ?? p.y1 + 0.75 + rowsUsed(p) * ROW_H + (p.bracket ? 0.9 : 0);
    labels.push(lab('tytul', [p.x0 - 0.2, titleY, 0], p.title, { style: 'title', anchor: 'left', keepLit: true }));
  }
  if (p.axisTitle) labels.push(lab('os', [p.x1, p.y0 - 2.25, 0], p.axisTitle, { style: 'muted', anchor: 'right' }));
  if (p.showOutside && outside > 0) labels.push(lab('poza', [p.x1, p.y0 + 0.45, 0.3], `za osią: ${fmtInt(outside)}`, { style: 'muted', anchor: 'right' }));
  for (const e of p.extra ?? []) labels.push({ ...e, opacity: op * (e.opacity ?? 1) });

  const actors: ActorSpec[] = [xAxis, yAxis];
  if (p.band) {
    const a = xOf(p, Math.max(p.d0, p.band.lo));
    const b = xOf(p, Math.min(p.d1, p.band.hi));
    actors.push({ kind: 'plane', id: `${p.id}-pas`, center: [(a + b) / 2, (p.y0 + p.y1) / 2, -0.2], size: [Math.max(0.01, b - a), p.y1 - p.y0], normal: 'z', color: 'accent', opacity: 0.16 * op, tags: ['pas'] });
  }
  actors.push({ kind: 'blocks', id: `${p.id}-slupki`, shape: 'box', items: panelBars(p) });
  actors.push({ kind: 'lines', id: `${p.id}-linie`, series });
  actors.push({ kind: 'labels', id: `${p.id}-podpisy`, items: labels });
  return actors;
}

// ───────────────────────────── mieszanie obrazów ─────────────────────────────

export function fadeActor(a: ActorSpec, k: number): ActorSpec {
  switch (a.kind) {
    case 'blocks':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'labels':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'lines':
      return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
    case 'axis':
      return { ...a, opacity: (a.opacity ?? 1) * k };
    case 'plane':
      return { ...a, opacity: (a.opacity ?? 1) * k };
  }
}

function mixSeries(from: LineSeries[], to: LineSeries[], p: number): LineSeries[] {
  const prev = new Map(from.map((s) => [s.key, s]));
  const keys = new Set(to.map((s) => s.key));
  const out: LineSeries[] = to.map((b) => {
    const a = prev.get(b.key);
    if (!a) return { ...b, opacity: (b.opacity ?? 1) * p };
    const pts = a.points.length === b.points.length ? b.points.map((q, i) => lerp3(a.points[i], q, p)) : b.points;
    return { ...b, points: pts, opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) };
  });
  for (const a of from) if (!keys.has(a.key)) out.push({ ...a, opacity: (a.opacity ?? 1) * (1 - p) });
  return out;
}

/** Obraz pośredni: wspólni aktorzy (to samo id) jadą i przenikają, pozostali gasną albo się pojawiają. */
export function mixScenes(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const prev = new Map(a.actors.map((x) => [`${x.kind}:${x.id}`, x]));
  const seen = new Set<string>();
  const actors: ActorSpec[] = b.actors.map((y) => {
    const id = `${y.kind}:${y.id}`;
    seen.add(id);
    const x = prev.get(id);
    if (!x) return fadeActor(y, y.kind === 'labels' ? Math.max(0, 2 * p - 1) : p);
    if (x.kind === 'blocks' && y.kind === 'blocks') return { ...y, items: mixBlocks(x.items, y.items, p) };
    // podpisy nie jadą: stare gasną w pierwszej połowie, nowe pojawiają się w drugiej (nie stoją na sobie)
    if (x.kind === 'labels' && y.kind === 'labels') return p < 0.5 ? fadeActor(x, 1 - 2 * p) : fadeActor(y, 2 * p - 1);
    if (x.kind === 'lines' && y.kind === 'lines') return { ...y, series: mixSeries(x.series, y.series, p) };
    if (x.kind === 'axis' && y.kind === 'axis') return { ...y, from: lerp3(x.from, y.from, p), to: lerp3(x.to, y.to, p), opacity: lerp(x.opacity ?? 1, y.opacity ?? 1, p) };
    if (x.kind === 'plane' && y.kind === 'plane')
      return { ...y, center: lerp3(x.center, y.center, p), size: [lerp(x.size[0], y.size[0], p), lerp(x.size[1], y.size[1], p)], opacity: lerp(x.opacity ?? 1, y.opacity ?? 1, p) };
    return y;
  });
  for (const x of a.actors) if (!seen.has(`${x.kind}:${x.id}`)) actors.push(fadeActor(x, x.kind === 'labels' ? Math.max(0, 1 - 2 * p) : 1 - p));
  return { ...b, actors };
}
