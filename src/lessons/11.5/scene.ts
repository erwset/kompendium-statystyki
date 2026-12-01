/**
 * Lekcja 11.5 — sceny. Kroki i piaskownica: [3D] x = przyczyna, y = czas klatki, z (w głąb) = trzecia zmienna.
 * Świat 1: warstwy sprzętu z = −3 / 0 / +3; świat 2: pamięć GPU 2–5 GB w głąb; świat 3: z = −2 bez zgłoszenia, +2 zgłoszenie.
 * Kolory: blue = niskie cienie / stary build, orange = wysokie cienie / nowy build; świat 3: neutral, zgłoszone accent.
 * Kreski średnich ink, klamra różnicy accent. Pułapki i zadania: wykresy płaskie (ortho).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { Stats1, Stats2, Stats3, World1, World2, World3 } from './model';

export const H = 6, Y_LO = 10, Y_HI = 32, XB = 2, XW = 5;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const yOf = (ms: number): number => ((clamp(ms, Y_LO, Y_HI) - Y_LO) / (Y_HI - Y_LO)) * H;
export const LAYER_Z = [-3, 0, 3];
export const LAYER_NAMES = ['słaby', 'średni', 'mocny'];
export const zMem = (gb: number): number => (clamp(gb, 2, 5) - 3.5) * 2;
export const LOAD_LO = 2, LOAD_HI = 11;
const x3 = (load: number): number => clamp(load, LOAD_LO, LOAD_HI) - (LOAD_LO + LOAD_HI) / 2;
export const Z_FRONT = 3.8, Z_REP = 2;
const TARGET: Vec3 = [0, 3, 0];
const DIST = 27;
function camAt(yawDeg: number, elevDeg: number): CameraSpec {
  const yw = (yawDeg * Math.PI) / 180, el = (elevDeg * Math.PI) / 180;
  return { mode: 'persp', target: TARGET, fov: 40, viewWidth: 14.5, orbit: true,
    position: [TARGET[0] + DIST * Math.cos(el) * Math.sin(yw), TARGET[1] + DIST * Math.sin(el), TARGET[2] + DIST * Math.cos(el) * Math.cos(yw)] };
}
export const CAM_FRONT = camAt(0, 10);
export const CAM_OBLIQUE = camAt(-40, 22);

export interface WorldsView { w1: World1; s1: Stats1; w2: World2; s2: Stats2; w3: World3; rep: readonly boolean[]; s3: Stats3 }
export interface Look {
  world: 1 | 2 | 3;
  cam: CameraSpec;
  fade: number;     // krycie całego świata (przejścia między światami)
  overall: number;  // kreski średnich w całości / prosta wszystkich sesji
  layers: number;   // kreski w warstwach / w plastrze / prosta zgłoszonych
  zAxis: number;    // oś głębokości (z przodu niewidoczna)
  slice: number;    // płyta przekroju
  sliceZ: number;
  dim: number;      // przygaszenie punktów poza plastrem / bez zgłoszenia
  overlays: OverlaySpec[];
  caption: string;
}

const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
const DUMMY: Vec3[] = [[0, 0, 0], [0, 0, 0]];
const seg = (key: string, a: Vec3, b: Vec3, color: Color, opacity: number, width = 3, dashed = false): LineSeries =>
  ({ key, points: Number.isFinite(a[1]) && Number.isFinite(b[1]) ? [a, b] : DUMMY, color, width, opacity: Number.isFinite(a[1]) && Number.isFinite(b[1]) ? opacity : 0, dashed });
const tickAt = (x: number, label: string): AxisTick => ({ t: (x + XW) / (2 * XW), label });

// punkty bazowe (bez krycia) — liczone raz na świat
const BASE = new WeakMap<object, BlockItem[]>();
function base<W extends object>(w: W, make: (w: W) => BlockItem[]): BlockItem[] {
  let b = BASE.get(w);
  if (!b) { b = make(w); BASE.set(w, b); }
  return b;
}
const pts1 = (w: World1): BlockItem[] => w.ms.map((v, i) => ({
  key: `a${i}`, pos: [(w.high[i] ? XB : -XB) + w.jit[i], yOf(v), LAYER_Z[w.hw[i]] + w.jit[(i + 7) % w.jit.length] * 0.6], size: 0.15,
  color: (w.high[i] ? 'orange' : 'blue') as Color, info: `${w.high[i] ? 'wysokie' : 'niskie'} cienie, sprzęt ${LAYER_NAMES[w.hw[i]]}: ${fmtFixed(v, 1)} ms`,
}));
const pts2 = (w: World2): BlockItem[] => w.ms.map((v, i) => ({
  key: `b${i}`, pos: [(w.build[i] ? XB : -XB) + w.jit[i], yOf(v), zMem(w.mem[i])], size: 0.15,
  color: (w.build[i] ? 'orange' : 'blue') as Color, info: `${w.build[i] ? 'nowy' : 'stary'} build, pamięć ${fmtFixed(w.mem[i], 1)} GB: ${fmtFixed(v, 1)} ms`,
}));
function pts3(w: World3, rep: readonly boolean[]): BlockItem[] {
  return w.ms.map((v, i) => ({
    key: `c${i}`, pos: [x3(w.load[i]), yOf(v), rep[i] ? Z_REP : -Z_REP], size: 0.15, color: (rep[i] ? 'accent' : 'neutral') as Color,
    info: `ładowanie ${fmtFixed(w.load[i], 1)} s, klatka ${fmtFixed(v, 1)} ms${rep[i] ? ', zgłoszenie' : ''}`,
  }));
}
const REP_BASE = new WeakMap<object, BlockItem[]>();
const repBase = (d: WorldsView): BlockItem[] => {
  let b = REP_BASE.get(d.rep);
  if (!b) { b = pts3(d.w3, d.rep); REP_BASE.set(d.rep, b); }
  return b;
};
/** Punkty trzech światów (pozycje, kolory, podpisy) liczone z góry, żeby klatka animacji zmieniała tylko krycie. */
export function warmPoints(d: WorldsView): void {
  base(d.w1, pts1); base(d.w2, pts2); repBase(d);
}

/** Para kresek średnich (lewy pas, prawy pas) z klamrą różnicy pośrodku. */
function pairLines(prefix: string, lo: number, hi: number, z: number, op: number): LineSeries[] {
  return [
    seg(`${prefix}-lo`, [-XB - 0.6, yOf(lo), z], [-XB + 0.6, yOf(lo), z], 'ink', op),
    seg(`${prefix}-hi`, [XB - 0.6, yOf(hi), z], [XB + 0.6, yOf(hi), z], 'ink', op),
    seg(`${prefix}-k`, [0, yOf(lo), z], [0, yOf(hi), z], 'accent', op, 3),
    seg(`${prefix}-k1`, [-0.25, yOf(lo), z], [0.25, yOf(lo), z], 'accent', op, 2),
    seg(`${prefix}-k2`, [-0.25, yOf(hi), z], [0.25, yOf(hi), z], 'accent', op, 2),
  ];
}
const fitLine = (key: string, f: { slope: number; intercept: number }, z: number, color: Color, op: number): LineSeries => {
  const y = (l: number): number => f.intercept + f.slope * l;
  return seg(key, [x3(LOAD_LO), yOf(y(LOAD_LO)), z], [x3(LOAD_HI), yOf(y(LOAD_HI)), z], color, op, 3);
};

export function worldScene(d: WorldsView, look: Look): SceneSpec {
  const { world, fade } = look;
  let items: BlockItem[];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  let xTicks: AxisTick[], xTitle: string, zTicks: AxisTick[], zTitle: string;
  const zt = (z: number, label: string): AxisTick => ({ t: (z + 3.5) / 7, label });
  if (world === 1) {
    items = base(d.w1, pts1).map((b) => ({ ...b, opacity: fade }));
    const s = d.s1, o = look.overall * fade, l = look.layers * fade;
    lines.push(...pairLines('o', s.meanLow, s.meanHigh, Z_FRONT, o));
    labels.push(
      { key: 'o-lo', pos: [-XB + 0.6, H + 0.4, Z_FRONT], anchor: 'right', text: `niskie: ${ms2(s.meanLow)}`, style: 'value', color: 'blue', opacity: look.layers > 0.05 ? 0 : o },
      { key: 'o-hi', pos: [XB - 0.6, H + 0.4, Z_FRONT], anchor: 'left', text: `wysokie: ${ms2(s.meanHigh)}`, style: 'value', color: 'orange', opacity: look.layers > 0.05 ? 0 : o },
      { key: 'o-k', pos: [0, Math.max(yOf(s.meanLow), yOf(s.meanHigh)) + 0.9, Z_FRONT], text: `różnica ${fmtFixed(s.naive, 2)} ms`, style: 'value', color: 'accent', opacity: look.layers > 0.05 ? 0 : o },
    );
    s.layers.forEach((ly, h) => {
      lines.push(...pairLines(`l${h}`, ly.meanLow, ly.meanHigh, LAYER_Z[h], l));
      labels.push({ key: `l${h}-k`, pos: [0.35, Math.max(yOf(ly.meanLow), yOf(ly.meanHigh)) + 0.35, LAYER_Z[h]], text: `${ly.diff >= 0 ? '+' : ''}${fmtFixed(ly.diff, 2)} ms`, style: 'value', color: 'accent', anchor: 'left', opacity: l });
    });
    xTicks = [tickAt(-XB, 'niskie cienie'), tickAt(XB, 'wysokie cienie')]; xTitle = 'cienie';
    zTicks = LAYER_Z.map((z, h) => zt(z, LAYER_NAMES[h])); zTitle = 'sprzęt';
  } else if (world === 2) {
    const s = d.s2, o = look.overall * fade, l = look.layers * fade;
    const lo = s.slice.lo, hi = s.slice.hi;
    items = base(d.w2, pts2).map((b, i) => {
      const inside = d.w2.mem[i] >= lo && d.w2.mem[i] <= hi;
      return { ...b, opacity: fade * (inside ? 1 : 1 - 0.85 * look.dim) };
    });
    lines.push(...pairLines('o', s.meanOld, s.meanNew, Z_FRONT, o));
    lines.push(...pairLines('s', s.slice.meanOld, s.slice.meanNew, look.sliceZ, l));
    labels.push(
      { key: 'o-lo', pos: [-XB + 0.6, H + 0.4, Z_FRONT], anchor: 'right', text: `stary: ${ms2(s.meanOld)}`, style: 'value', color: 'blue', opacity: look.layers > 0.05 ? 0 : o },
      { key: 'o-hi', pos: [XB - 0.6, H + 0.4, Z_FRONT], anchor: 'left', text: `nowy: ${ms2(s.meanNew)}`, style: 'value', color: 'orange', opacity: look.layers > 0.05 ? 0 : o },
      { key: 'o-k', pos: [0, Math.max(yOf(s.meanOld), yOf(s.meanNew)) + 0.9, Z_FRONT], text: `różnica ${fmtFixed(s.total, 2)} ms`, style: 'value', color: 'accent', opacity: look.layers > 0.05 ? 0 : o },
      { key: 's-k', pos: [-1.5, H + 1.1, look.sliceZ], text: Number.isFinite(s.slice.diff) ? `w plastrze: ${fmtFixed(s.slice.diff, 2)} ms` : 'w plastrze brak jednej z grup', style: 'value', color: 'accent', opacity: l },
    );
    xTicks = [tickAt(-XB, 'stary build'), tickAt(XB, 'nowy build')]; xTitle = 'build';
    zTicks = [2, 3, 4, 5].map((g) => zt(zMem(g), `${fmtInt(g)} GB`)); zTitle = 'pamięć GPU';
  } else {
    items = repBase(d).map((p, i) => ({ ...p, opacity: fade * (d.rep[i] ? 1 : 1 - 0.85 * look.dim) }));
    const s = d.s3, o = look.overall * fade, l = look.layers * fade;
    lines.push(fitLine('f-all', s.all, 0, 'ink', o), fitLine('f-rep', s.rep, Z_REP, 'accent', l));
    const corr = (x: number): string => (Number.isFinite(x) ? fmtFixed(x, 2) : '—');
    labels.push(
      { key: 'f-all', pos: [0, H + 0.4, 0], text: `wszystkie: korelacja ${corr(s.all.corr)}`, style: 'value', opacity: o },
      { key: 'f-rep', pos: [-XW, H + 1.1, Z_REP], text: `zgłoszone: korelacja ${corr(s.rep.corr)}`, style: 'value', color: 'accent', anchor: 'left', opacity: look.layers > 0.95 ? l : 0 },
    );
    xTicks = [2, 4, 6, 8, 10].map((v) => tickAt(x3(v), `${fmtInt(v)} s`)); xTitle = 'czas ładowania [s]';
    zTicks = [zt(-Z_REP, 'bez zgłoszenia'), zt(Z_REP, 'zgłoszenie')]; zTitle = 'zgłoszenie';
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [XW + 0.4, 0, Z_FRONT], to: [XW + 0.4, H, Z_FRONT], ticks: axisTicks([Y_LO, Y_HI], 5, fmtInt), tickDir: [1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-x', from: [-XW, 0, Z_FRONT], to: [XW, 0, Z_FRONT], ticks: xTicks, tickDir: [0, -1, 0], title: look.zAxis > 0.5 ? undefined : xTitle, opacity: Math.max(0.06, fade) },
    { kind: 'axis', id: 'os-z', from: [-XW - 0.4, 0, -3.5], to: [-XW - 0.4, 0, 3.5], ticks: zTicks, tickDir: [-1, 0, 0], title: zTitle, opacity: look.zAxis > 0.999 ? fade : 0 },
    { kind: 'plane', id: 'przekroj', center: [0, H / 2, look.sliceZ], size: [2 * XW, H + 0.6], normal: 'z', color: 'accent', opacity: 0.14 * look.slice, outline: look.slice > 0.5 },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items },
    { kind: 'lines', id: 'srednie', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: look.cam, actors, overlays: look.overlays, caption: look.caption };
}

// ───────────── wykresy płaskie (pułapki, zadania) ─────────────

export interface Frame { w: number; h: number }
export const F_TRAP: Frame = { w: 22.2, h: 15 };
export const F_TASK: Frame = { w: 20.8, h: 15.7 };
export interface FlatPanel {
  id: string; box: [number, number, number, number];  // x0, x1, y0, y1 w jednostkach sceny
  xDom: [number, number]; xTicks: { v: number; label: string }[]; xTitle: string; yAxis: boolean;
  points: { key: string; x: number; y: number; color: Color; opacity?: number; info?: string }[];
  segs: { key: string; a: [number, number]; b: [number, number]; color: Color; width?: number; dashed?: boolean; opacity?: number }[];
  labels: { key: string; x: number; y: number; text: string; color?: Color; anchor?: LabelItem['anchor']; style?: LabelItem['style'] }[];
  rects?: { key: string; x0: number; x1: number; y0: number; y1: number; color: Color; opacity: number }[];
  title?: string; titleDy?: number;
}
export function flatScene(f: Frame, panels: FlatPanel[], caption: string, overlays: OverlaySpec[] = []): SceneSpec {
  const actors: ActorSpec[] = [];
  for (const p of panels) {
    const [x0, x1, y0, y1] = p.box;
    const X = (v: number): number => x0 + ((v - p.xDom[0]) / (p.xDom[1] - p.xDom[0])) * (x1 - x0);
    const Y = (ms: number): number => y0 + ((clamp(ms, Y_LO, Y_HI) - Y_LO) / (Y_HI - Y_LO)) * (y1 - y0);
    if (p.yAxis) actors.push({ kind: 'axis', id: `${p.id}-os-y`, from: [x0 - 0.3, y0, 0], to: [x0 - 0.3, y1, 0], ticks: axisTicks([Y_LO, Y_HI], 5, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' });
    actors.push({ kind: 'axis', id: `${p.id}-os-x`, from: [x0, y0 - 0.3, 0], to: [x1, y0 - 0.3, 0], ticks: p.xTicks.map((t) => ({ t: (t.v - p.xDom[0]) / (p.xDom[1] - p.xDom[0]), label: t.label })), tickDir: [0, -1, 0], title: p.xTitle });
    for (const r of p.rects ?? []) {
      const a = X(r.x0), b = X(r.x1), c = Y(r.y0), e = Y(r.y1);
      actors.push({ kind: 'plane', id: `${p.id}-${r.key}`, center: [(a + b) / 2, (c + e) / 2, -0.05], size: [Math.max(0.01, b - a), Math.max(0.01, e - c)], normal: 'z', color: r.color, opacity: r.opacity });
    }
    actors.push({ kind: 'blocks', id: `${p.id}-punkty`, shape: 'sphere', items: p.points.map((q) => ({ key: q.key, pos: [X(q.x), Y(q.y), 0], size: 0.13, color: q.color, opacity: q.opacity, info: q.info })) });
    actors.push({ kind: 'lines', id: `${p.id}-linie`, series: p.segs.map((s) => ({ key: s.key, points: [[X(s.a[0]), Y(s.a[1]), 0.1], [X(s.b[0]), Y(s.b[1]), 0.1]] as Vec3[], color: s.color, width: s.width ?? 3, dashed: s.dashed, opacity: s.opacity })) });
    const lab: LabelItem[] = p.labels.map((l) => ({ key: l.key, pos: [X(l.x), Y(l.y), 0.2], text: l.text, color: l.color, anchor: l.anchor, style: l.style ?? 'value' }));
    if (p.title) lab.push({ key: 'tytul', pos: [(x0 + x1) / 2, y1 + (p.titleDy ?? 0.7), 0], text: p.title, style: 'title', keepLit: true });
    actors.push({ kind: 'labels', id: `${p.id}-podpisy`, items: lab });
  }
  return { camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w }, actors, overlays, caption };
}
export const fmtMs = (x: number): string => `${fmtNum(x, 2)} ms`;

/** Diagram jako tabela „skąd → dokąd”; zmienna kontrolowana w ramce [ ]. */
export function diagram(title: string, rows: [string, string][], ctrl?: string): OverlaySpec {
  return { kind: 'table', id: 'diagram', placement: 'corner-left', title, columns: ['skąd', '→ dokąd'],
    rows: rows.map(([a, b]) => {
      const to = b.split(', ').map((x) => (x === ctrl ? `[${x}]` : x)).join(', ');
      return { header: a === ctrl ? `[${a}]` : a, cells: [{ text: to, strong: a === ctrl || to !== b }] };
    }) };
}
