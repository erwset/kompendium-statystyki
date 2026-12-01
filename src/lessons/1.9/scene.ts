/**
 * Lekcja 1.9 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Kroki 1–7: dwie poziome osie jedna nad drugą (czas klatki w ms, czas ładowania w s), kulki-sesje nad osiami
 * (równe wartości się piętrzą), sesja zgłoszona pomarańczowa. Każda oś ma tryb: 'raw' (jednostki), 'shift'
 * (odległość od średniej) albo 'z' (wynik z); położenie kulki to przekształcenie liniowe wartości, więc animacja
 * przesunięcia i rozciągnięcia to zwykłe przenikanie dwóch przekształceń, a kreski osi liczone są z bieżącego t.
 * Krok 8, piaskownica, pułapki, zadanie 2: histogramy (`histPanel`) — słupki na osi wartości albo wyników z.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import type { ActorSpec, AxisSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { histogram } from '../../stats/describe';
import { FLAG_FRAME, FLAG_LOAD, FRAME, LOAD, type RefStats } from './model';

// ───────────────────────────── liczby i odmiana ─────────────────────────────

export const num = (x: number, d = 2): string => fmtNum(x, d);
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const pct1 = (x: number): string => fmtPct(x, 1);
export const sesje = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const ladowania = (n: number): string => fmtCount(n, 'ładowanie', 'ładowania', 'ładowań');
/** Czyste zero (bez „−0”) dla sum, które z rachunku zmiennoprzecinkowego wychodzą 1e−15. */
export const clean = (x: number): number => (Math.abs(x) < 1e-9 ? 0 : x);

// ───────────────────────────── kamery ─────────────────────────────

const cam = (area: PixelArea): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: (22 * area.H) / area.W, viewWidth: 22 });
export const STEP_CAM = cam(SCENE_AREA.kroki);
export const TRAP_CAM = cam(SCENE_AREA.pulapki);
export const TASK_CAM = cam(SCENE_AREA.zadania);
export const SANDBOX_CAM = cam(SCENE_AREA.piaskownica);

// ───────────────────────────── dwie osie (kroki 1–7) ─────────────────────────────

export type Mode = 'raw' | 'shift' | 'z';

export const AX0 = -8.5;
export const AX1 = 8.5;
const AXW = AX1 - AX0;
/** Podziałka wyników z po standaryzacji (wspólna dla obu osi). */
export const Z_LO = -2;
export const Z_HI = 4;
const KZ = AXW / (Z_HI - Z_LO);
const XZ = AX0 - Z_LO * KZ;
const BALL = 0.5;

export interface RowDef {
  id: 'f' | 'l';
  lo: number;
  hi: number;
  unit: 'ms' | 's';
  name: string;
  st: RefStats;
  flag: number;
  y: number;
  /** Krok podpisów w jednostkach i w odległościach od średniej. */
  step: number;
}

export const ROWS: readonly RowDef[] = [
  { id: 'f', lo: 10, hi: 30, unit: 'ms', name: 'czas klatki', st: FRAME, flag: FLAG_FRAME, y: 2.2, step: 2 },
  { id: 'l', lo: 0, hi: 15, unit: 's', name: 'czas ładowania', st: LOAD, flag: FLAG_LOAD, y: -5, step: 1 },
];

/** Położenie wartości v na osi wiersza w danym trybie. */
export function rowX(r: RowDef, mode: Mode): (v: number) => number {
  if (mode === 'raw') {
    const k = AXW / (r.hi - r.lo);
    return (v) => AX0 + (v - r.lo) * k;
  }
  const k = mode === 'shift' ? AXW / (r.hi - r.lo) : KZ / r.st.sd;
  return (v) => XZ + (v - r.st.mean) * k;
}

/** Ile razy zmienia się długość jednej jednostki przy rozciąganiu (krok 4): > 1 — oś się rozciąga. */
export const stretchOf = (r: RowDef): number => KZ / r.st.sd / (AXW / (r.hi - r.lo));

const unitLabel = (r: RowDef, mode: Mode, v: number): string => {
  if (mode === 'raw') return `${num(v)} ${r.unit}`;
  if (mode === 'shift') return `${fmtSigned(clean(v - r.st.mean))} ${r.unit}`;
  return `z = ${f2(clean((v - r.st.mean) / r.st.sd))}`;
};

function axisTitle(r: RowDef, mode: Mode): string {
  if (mode === 'raw') return `${r.name} (${r.unit})`;
  if (mode === 'shift') return `${r.name}: odległość od średniej (${r.unit})`;
  return `${r.name}: wynik z`;
}

/** Kreski osi w danym trybie, położone przekształceniem x (może to być przekształcenie z chwili animacji). */
function rowAxis(r: RowDef, mode: Mode, x: (v: number) => number, id: string, opacity: number, grid = 0): AxisSpec {
  const ticks: AxisTick[] = [];
  const push = (v: number, label: string): void => {
    const xv = x(v);
    if (xv >= AX0 - 1e-9 && xv <= AX1 + 1e-9) ticks.push({ t: (xv - AX0) / AXW, label });
  };
  if (mode === 'raw') for (let v = r.lo; v <= r.hi + 1e-9; v += r.step) push(v, fmtInt(v));
  else if (mode === 'shift') for (let u = -40; u <= 40; u += r.step) push(r.st.mean + u, fmtSigned(u));
  else for (let u = -8; u <= 8; u++) push(r.st.mean + u * r.st.sd, fmtNum(u));
  return {
    kind: 'axis',
    id,
    from: [AX0, r.y, 0],
    to: [AX1, r.y, 0],
    ticks,
    title: axisTitle(r, mode),
    ...(grid > 0 ? { grid: { dir: [0, 1, 0] as Vec3, length: grid } } : {}),
    ...(opacity < 1 ? { opacity } : {}),
  };
}

export interface RowsOpts {
  title: string;
  caption: string;
  mode: Mode;
  /** Animacja: tryb wyjściowy i postęp 0…1 (bez — obraz stały w trybie `mode`). */
  from?: Mode;
  p?: number;
  mean: boolean;
  sd: boolean;
  /** Pionowe linie siatki przez obie osie (wspólna podziałka wyników z). */
  grid?: boolean;
  /** Krok 6: pionowe kreski przez pomarańczowe kulki. */
  flagLines?: boolean;
  /** Krok 7: próg w wynikach z. */
  thr?: number;
}

const TOP = ROWS[0].y + 4.3;

export function rowsScene(o: RowsOpts): SceneSpec {
  const p = o.from === undefined ? 1 : (o.p ?? 1);
  const from = o.from ?? o.mode;
  const blocks: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [0, 8.6, 0], text: o.title, style: 'title', keepLit: true }];
  const axes: AxisSpec[] = [];
  for (const r of ROWS) {
    const xa = rowX(r, from);
    const xb = rowX(r, o.mode);
    const x = (v: number): number => lerp(xa(v), xb(v), p);
    const shownMode = p < 0.5 ? from : o.mode;
    const grid = o.grid && r.id === 'l' ? ROWS[0].y - r.y : 0;
    if (from === o.mode || p >= 1) axes.push(rowAxis(r, o.mode, x, `os-${r.id}`, 1, grid));
    // stare podpisy gasną w pierwszej połowie ruchu, nowe pojawiają się w drugiej — nigdy nie stoją na sobie
    else axes.push(p < 0.5 ? rowAxis(r, from, x, `os-${r.id}`, 1 - 2 * p) : rowAxis(r, o.mode, x, `os-${r.id}`, 2 * p - 1));
    const seen = new Map<number, number>();
    r.st.values.forEach((v, i) => {
      const k = seen.get(v) ?? 0;
      seen.set(v, k + 1);
      blocks.push({ key: `${r.id}${i}`, pos: [x(v), r.y + BALL / 2 + BALL * k, 0], size: BALL, color: 'blue', tags: [`ref-${r.id}`], info: `sesja odniesienia: ${num(v)} ${r.unit}` });
    });
    blocks.push({ key: `${r.id}-flag`, pos: [x(r.flag), r.y + BALL / 2, 0], size: BALL, color: 'orange', tags: [`flag-${r.id}`], info: `sesja zgłoszona: ${num(r.flag)} ${r.unit}` });
    labels.push({ key: `flag-${r.id}`, pos: [x(r.flag), r.y + 1.9, 0.3], text: unitLabel(r, shownMode, r.flag), color: 'orange', tags: [`flag-${r.id}`] });
    const xm = x(r.st.mean);
    if (o.mean) {
      lines.push({ key: `sr-${r.id}`, points: [[xm, r.y, 0.2], [xm, r.y + 2.6, 0.2]], color: 'accent', width: 3, tags: [`srednia-${r.id}`] });
      labels.push({ key: `sr-${r.id}`, pos: [xm - 0.15, r.y + 3.1, 0.3], text: shownMode === 'raw' ? `średnia ${num(r.st.mean)} ${r.unit}` : 'średnia = 0', anchor: 'right', tags: [`srednia-${r.id}`] });
    }
    if (o.sd) {
      const xs = x(r.st.mean + r.st.sd);
      lines.push(
        { key: `od-${r.id}`, points: [[xm, r.y + 2.6, 0.2], [xs, r.y + 2.6, 0.2]], color: 'ink', width: 2.5, tags: [`odchylenie-${r.id}`] },
        { key: `od-${r.id}-k`, points: [[xs, r.y + 2.35, 0.2], [xs, r.y + 2.85, 0.2]], color: 'ink', width: 2.5, tags: [`odchylenie-${r.id}`] },
      );
      labels.push({ key: `od-${r.id}`, pos: [xm + 0.15, r.y + 3.1, 0.3], text: shownMode === 'z' ? 'odchylenie = 1' : `odchylenie ${num(r.st.sd)} ${r.unit}`, anchor: 'left', tags: [`odchylenie-${r.id}`] });
    }
  }
  const lo = ROWS[1].y;
  if (o.flagLines) {
    ROWS.forEach((r, k) => {
      const xf = rowX(r, 'z')(r.flag);
      const z = (r.flag - r.st.mean) / r.st.sd;
      lines.push({ key: `pion-${r.id}`, points: [[xf, lo, 0.25], [xf, TOP - 0.4, 0.25]], color: 'orange', width: 2, dashed: true, tags: [`flag-${r.id}`] });
      labels.push({ key: `pion-${r.id}`, pos: [xf + (k === 0 ? 0.12 : -0.12), TOP, 0.3], text: `${k === 0 ? 'klatka' : 'ładowanie'}: ${f2(z)}`, anchor: k === 0 ? 'left' : 'right', color: 'orange', tags: [`flag-${r.id}`] });
    });
  }
  if (o.thr !== undefined) {
    const xt = XZ + o.thr * KZ;
    const [f, l] = ROWS;
    lines.push({ key: 'prog', points: [[xt, lo, 0.25], [xt, TOP - 0.4, 0.25]], color: 'accent', width: 2.5, dashed: true, tags: ['prog'] });
    const text = `próg z = ${f1(o.thr)}: ${f1(f.st.mean + o.thr * f.st.sd)} ms i ${f1(l.st.mean + o.thr * l.st.sd)} s`;
    labels.push({ key: 'prog', pos: [xt + (o.thr <= 1.5 ? 0.12 : -0.12), TOP, 0.3], text, anchor: o.thr <= 1.5 ? 'left' : 'right', tags: ['prog'] });
  }
  const actors: ActorSpec[] = [...axes, { kind: 'lines', id: 'kreski', series: lines }, { kind: 'blocks', id: 'kulki', shape: 'sphere', items: blocks }, { kind: 'labels', id: 'podpisy', items: labels }];
  return { camera: STEP_CAM, actors, caption: o.caption };
}

// ───────────────────────────── histogramy ─────────────────────────────

export interface Marker {
  key: string;
  /** Położenie w jednostkach osi panelu. */
  v: number;
  label: string;
  color: Color;
  tag: string;
  /** 0 — podpis wyżej, 1 — niżej (dwa znaczniki blisko siebie). */
  row?: number;
}

export interface Panel {
  key: string;
  values: ArrayLike<number>;
  /** Zakres osi i liczba koszyków (koszyki dzielą zakres po równo). */
  lo: number;
  hi: number;
  bins: number;
  title: string;
  axisTitle: string;
  /** Podpisane kreski osi: wartość w jednostkach panelu i napis. */
  ticks: Array<{ v: number; label: string }>;
  markers: Marker[];
  /** Słupki z środkiem powyżej tej wartości — jaśniejsze (ponad progiem). */
  above?: number;
  /** Przesunięcie panelu w poziomie (krok 8: dwa panele obok siebie). */
  x0?: number;
  x1?: number;
}

export interface Slot {
  /** Dolna krawędź słupków i ich największa wysokość. */
  base: number;
  h: number;
}

/** Pionowy podział kadru na n paneli jeden pod drugim (tytuł sceny u góry). */
export function slots(c: CameraSpec, n: number): Slot[] {
  const half = (c.viewHeight ?? 10) / 2;
  const top = half - 1.7;
  const size = (top - (-half + 0.6)) / n;
  return Array.from({ length: n }, (_, k) => {
    const slotTop = top - k * size;
    const base = slotTop - size + 1.2 + 0.1 * half * 2;
    return { base, h: slotTop - 1.1 - base };
  });
}

export function histPanel(pn: Panel, s: Slot): ActorSpec[] {
  const x0 = pn.x0 ?? -9.5;
  const x1 = pn.x1 ?? 9.5;
  const at = (v: number): number => x0 + ((v - pn.lo) / (pn.hi - pn.lo)) * (x1 - x0);
  const hist = histogram(pn.values, { min: pn.lo, max: pn.hi, bins: pn.bins });
  const max = Math.max(1, ...Array.from(hist.counts));
  const w = (x1 - x0) / pn.bins;
  const bars: BlockItem[] = [];
  hist.counts.forEach((c, i) => {
    if (c === 0) return;
    const mid = (hist.edges[i] + hist.edges[i + 1]) / 2;
    const hi = pn.above !== undefined && mid > pn.above;
    const h = (c / max) * s.h;
    bars.push({ key: `${pn.key}-${i}`, pos: [x0 + (i + 0.5) * w, s.base + h / 2, 0], size: [w * 0.9, h, 0.2], color: hi ? 'blueSoft' : 'blue', tags: [hi ? 'ponad' : 'pod'], info: `${fmtInt(c)}` });
  });
  const ticks: AxisTick[] = pn.ticks.filter((t) => t.v >= pn.lo - 1e-9 && t.v <= pn.hi + 1e-9).map((t) => ({ t: (t.v - pn.lo) / (pn.hi - pn.lo), label: t.label }));
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [{ key: `${pn.key}-tytul`, pos: [x0, s.base + s.h + 0.75, 0.3], text: pn.title, anchor: 'left', style: 'title', keepLit: true }];
  for (const m of pn.markers) {
    const xm = at(Math.min(pn.hi, Math.max(pn.lo, m.v)));
    lines.push({ key: `${pn.key}-${m.key}`, points: [[xm, s.base, 0.3], [xm, s.base + s.h, 0.3]], color: m.color, width: 2.5, dashed: m.color === 'accent', tags: [m.tag] });
    const left = xm > (x0 + x1) / 2;
    labels.push({ key: `${pn.key}-${m.key}`, pos: [xm + (left ? -0.15 : 0.15), s.base + s.h - 0.25 - 0.75 * (m.row ?? 0), 0.4], text: m.label, anchor: left ? 'right' : 'left', ...(m.color === 'orange' ? { color: 'orange' as Color } : {}), tags: [m.tag] });
  }
  return [
    { kind: 'axis', id: `${pn.key}-os`, from: [x0, s.base, 0], to: [x1, s.base, 0], ticks, title: pn.axisTitle },
    { kind: 'blocks', id: `${pn.key}-slupki`, shape: 'box', items: bars },
    { kind: 'lines', id: `${pn.key}-znaczniki`, series: lines },
    { kind: 'labels', id: `${pn.key}-podpisy`, items: labels },
  ];
}

/** Kreski osi wyników z: liczby całkowite z zakresu. */
export const zTicks = (lo: number, hi: number): Array<{ v: number; label: string }> => {
  const out: Array<{ v: number; label: string }> = [];
  for (let z = Math.ceil(lo); z <= Math.floor(hi); z++) out.push({ v: z, label: fmtNum(z) });
  return out;
};

export function panelsScene(c: CameraSpec, panels: Panel[], title: string, caption: string): SceneSpec {
  const sl = slots(c, panels.length);
  const half = (c.viewHeight ?? 10) / 2;
  return {
    camera: c,
    actors: [...panels.flatMap((pn, k) => histPanel(pn, sl[k])), { kind: 'labels', id: 'tytul', items: [{ key: 'tytul', pos: [0, half - 0.7, 0], text: title, style: 'title', keepLit: true }] }],
    caption,
  };
}

// ───────────────────────────── przenikanie dwóch obrazów ─────────────────────────────

export function fadeActor(a: ActorSpec, k: number): ActorSpec {
  switch (a.kind) {
    case 'blocks':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'lines':
      return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
    case 'labels':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'axis':
    case 'plane':
      return { ...a, opacity: (a.opacity ?? 1) * k };
  }
}

function mixLines(a: LineSeries[], b: LineSeries[], p: number): LineSeries[] {
  const from = new Map(a.map((s) => [s.key, s]));
  const keys = new Set(b.map((s) => s.key));
  const out = b.map((s): LineSeries => {
    const f = from.get(s.key);
    return f && f.points.length === s.points.length ? { ...s, points: s.points.map((pt, i) => lerp3(f.points[i], pt, p)) } : { ...s, opacity: (s.opacity ?? 1) * p };
  });
  for (const s of a) if (!keys.has(s.key)) out.push({ ...s, opacity: (s.opacity ?? 1) * (1 - p) });
  return out;
}

/** Obraz pośredni: wspólni aktorzy (po id) jadą, reszta gaśnie albo się pojawia. */
export function crossfade(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const fromMap = new Map(a.actors.map((x) => [x.id, x]));
  const seen = new Set<string>();
  const actors: ActorSpec[] = b.actors.map((y) => {
    const x = fromMap.get(y.id);
    seen.add(y.id);
    if (!x || x.kind !== y.kind) return fadeActor(y, p);
    if (x.kind === 'blocks' && y.kind === 'blocks') return { ...y, items: mixBlocks(x.items, y.items, p) };
    if (x.kind === 'labels' && y.kind === 'labels') return { ...y, items: mixLabels(x.items, y.items, p) };
    if (x.kind === 'lines' && y.kind === 'lines') return { ...y, series: mixLines(x.series, y.series, p) };
    return p < 0.5 ? x : y;
  });
  for (const x of a.actors) if (!seen.has(x.id)) actors.push(fadeActor(x, 1 - p));
  return { ...b, actors };
}
