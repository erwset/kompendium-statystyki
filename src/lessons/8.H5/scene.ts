/**
 * Lekcja 8.H5 — scena. Szablon karty ma stałą kamerę ortograficzną, więc „widok z ukosa” to obrót samej bryły przed
 * rzutem (jak w 8.H4); przełącznik „rozsuń warstwy” podnosi kolejne warstwy wysokości o stałą wartość tylko dla czytelności.
 * Arena: sześciany wokseli w kolorze odchylenia, w środku kulka o średnicy rosnącej z |Gi*|, obrys woksela i jego otoczenia,
 * telebim. Pas dolny kroków (przed pojawieniem się świata bez efektu): suma otoczenia kontra oczekiwana, pasek Gi*
 * wszystkich wokseli, wykres procedury Benjaminiego–Hochberga.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { BANDS, valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ALPHA, ARENA, CELLS, EXAMPLE, NY, SCREEN, VOXEL_M, Z_RAW, centerOf, coordsOf, hoodInfo, pTwoSided, type Hit, type Hood } from './model';

/** Wartość p do pokazania: 4 miejsca, a dla p < 0,001 — 5 (żeby było widać różnicę progów Benjaminiego–Hochberga). */
export const fmtPv = (p: number): string => fmtFixed(p, p < 0.001 ? 5 : 4);

export interface View3 {
  yaw: number;
  pitch: number;
}
export const VIEW_OBLIQUE: View3 = { yaw: -0.45, pitch: 0.5 };
/** Rozsunięcie warstw (m na warstwę) po włączeniu przełącznika. */
export const LAYER_GAP = VOXEL_M / 2;
const CENTER: Vec3 = [0, 1, 2].map((k) => (ARENA.min[k] + ARENA.max[k]) / 2) as Vec3;

function rotate(p: Vec3, v: View3): Vec3 {
  const x = p[0] - CENTER[0];
  const y = p[1] - CENTER[1];
  const z = p[2] - CENTER[2];
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const x1 = x * c + z * s;
  const z1 = -x * s + z * c;
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
}

/** Rzut punktu z Areny (z numerem warstwy do rozsunięcia) na scenę. */
export type Projector = (p: Vec3, layer?: number) => Vec3;

/** Rzut Areny do ramki: skala dopasowana tak, żeby cała bryła (także rozsunięta) mieściła się w ramce. */
export function projector(frame: Band, gap = 0, view: View3 = VIEW_OBLIQUE): { proj: Projector; scale: number } {
  const lifted = (p: Vec3, layer: number): Vec3 => [p[0], p[1] + layer * gap, p[2]];
  const pts: Vec3[] = [];
  for (let layer = 0; layer < NY; layer++) for (const x of [ARENA.min[0], ARENA.max[0]]) for (const y of [ARENA.min[1] + layer * VOXEL_M, ARENA.min[1] + (layer + 1) * VOXEL_M]) for (const z of [ARENA.min[2], ARENA.max[2]]) pts.push(rotate(lifted([x, y, z], layer), view));
  const u0 = Math.min(...pts.map((p) => p[0]));
  const u1 = Math.max(...pts.map((p) => p[0]));
  const v0 = Math.min(...pts.map((p) => p[1]));
  const v1 = Math.max(...pts.map((p) => p[1]));
  const scale = Math.min((frame.x1 - frame.x0) / (u1 - u0), (frame.y1 - frame.y0) / (v1 - v0));
  const fx = (frame.x0 + frame.x1) / 2;
  const fy = (frame.y0 + frame.y1) / 2;
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  return {
    scale,
    proj: (p, layer = 0) => {
      const r = rotate(lifted(p, layer), view);
      return [fx + scale * (r[0] - cu), fy + scale * (r[1] - cv), scale * r[2]];
    },
  };
}

/** Obrys prostopadłościanu jednym łamanym (wszystkie 12 krawędzi). */
function boxPath(min: Vec3, max: Vec3, proj: Projector, layer: number): Vec3[] {
  const c = (xi: number, yi: number, zi: number): Vec3 => proj([xi ? max[0] : min[0], yi ? max[1] : min[1], zi ? max[2] : min[2]], layer);
  return [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1), c(0, 0, 0), c(0, 1, 0), c(1, 1, 0), c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0)];
}

const cubeBox = (voxel: number, h: number): { min: Vec3; max: Vec3 } => {
  const c = centerOf(voxel);
  return { min: [c[0] - h, c[1] - h, c[2] - h], max: [c[0] + h, c[1] + h, c[2] + h] };
};

/** Krycie sześcianu: 0,15 przy odchyleniu 0 do 0,9 przy 2,8 odchylenia mapy i więcej (jak 4 ms w 8.H4). */
export const cubeOpacity = (dev: number, sd: number): number => 0.15 + 0.75 * Math.min(1, Math.abs(dev) / (2.8 * Math.max(sd, 1e-9)));
export const CUBE_M = 1.6;
const MAX_NEIGHBORS = 26;
/** Średnica kulki Gi*: od 0,2 do 1 rozmiaru sześcianu, rośnie z |Gi*| do 4,5. */
export const sphereSize = (z: number): number => 0.2 + 0.8 * Math.min(1, Math.abs(z) / 4.5);

export interface SpheresOpts {
  z: ArrayLike<number>;
  /** Które woksele świecą. */
  lit: readonly boolean[];
  /** Które z świecących zostają po poprawce (domyślnie wszystkie). Reszta gaśnie wraz z `fade` od 0 do 1. */
  keep?: readonly boolean[];
  fade?: number;
  opacity: number;
}

export interface ArenaOpts {
  proj: Projector;
  scale: number;
  /** Rozsunięcie warstw (m) — to samo, które dostał `projector`. */
  gap: number;
  values: readonly number[];
  /** Odchylenie mapy (do krycia sześcianów). */
  sd: number;
  mean: number;
  /** Mnożnik krycia sześcianów (kulki widać lepiej przez bledsze sześciany). */
  cubes?: number;
  /** Obrys woksela i jego otoczenia (krycie 0 = schowany). */
  select?: { voxel: number; hood: Hood; opacity: number };
  spheres?: SpheresOpts;
}

/** Aktorzy Areny. Stałe id i klucze między krokami. */
export function arenaActors(o: ArenaOpts): ActorSpec[] {
  const { proj, scale, gap } = o;
  const layerOf = (v: number): number => coordsOf(v)[1];
  const box: LineSeries[] = [{ key: 'b', points: boxPath(ARENA.min, ARENA.max, proj, 0), color: 'ink', width: 1.5, opacity: gap > 0 ? 0 : 0.7 }];
  for (let layer = 0; layer < NY; layer++) {
    const lo: Vec3 = [ARENA.min[0], ARENA.min[1] + layer * VOXEL_M, ARENA.min[2]];
    const hi: Vec3 = [ARENA.max[0], ARENA.min[1] + (layer + 1) * VOXEL_M, ARENA.max[2]];
    box.push({ key: `w${layer}`, points: boxPath(lo, hi, proj, layer), color: 'ink', width: 1.5, opacity: gap > 0 ? 0.6 : 0 });
  }
  // telebim: prostokąt na wschodniej ścianie (x = max), kilka poziomych kresek jako wypełnienie (leży w dolnej warstwie)
  const x = ARENA.max[0];
  const sy = [SCREEN_Y[0], SCREEN_Y[1]];
  const sz = [SCREEN_Z[0], SCREEN_Z[1]];
  const screen: LineSeries[] = [0, 1, 2, 3, 4].map((k) => {
    const y = sy[0] + ((sy[1] - sy[0]) * k) / 4;
    return { key: `t${k}`, points: [proj([x, y, sz[0]]), proj([x, y, sz[1]])], color: 'neutral', width: k === 0 || k === 4 ? 2.5 : 1.5, opacity: 0.9, tags: ['telebim'] };
  });
  screen.push(...sz.map((z, k): LineSeries => ({ key: `s${k}`, points: [proj([x, sy[0], z]), proj([x, sy[1], z])], color: 'neutral', width: 2.5, opacity: 0.9, tags: ['telebim'] })));

  const cubes: BlockItem[] = o.values.map((v, i) => ({
    key: `v${i}`,
    pos: proj(centerOf(i), layerOf(i)),
    size: CUBE_M * scale,
    color: v > o.mean ? 'orange' : 'blue',
    opacity: cubeOpacity(v - o.mean, o.sd) * (o.cubes ?? 1),
    tags: ['woksel', v > o.mean ? 'wolny' : 'szybki'],
    info: `${fmtFixed(v, 2)} (odchylenie ${fmtNum(v - o.mean, 2)})`,
  }));

  const sp = o.spheres;
  const fade = sp?.fade ?? 0;
  const spheres: BlockItem[] = o.values.map((_, i) => {
    const z = sp ? sp.z[i] : 0;
    const lit = sp ? sp.lit[i] : false;
    const keep = lit && (sp?.keep ? sp.keep[i] : true);
    const dying = lit && !keep;
    const off = dying && fade >= 0.5;
    return {
      key: `g${i}`,
      pos: proj(centerOf(i), layerOf(i)),
      size: sphereSize(z) * CUBE_M * 0.95 * scale,
      color: off ? 'muted' : z > 0 ? 'orange' : 'blue',
      opacity: sp ? sp.opacity * (lit ? (dying ? 1 - 0.3 * fade : 1) : 0.75) : 0,
      glow: lit && !off,
      tags: i === EXAMPLE ? ['kula', 'wybrany'] : keep ? ['kula', z > 0 ? 'gorace' : 'zimne'] : ['kula'],
      ...(sp ? { info: `Gi* = ${fmtFixed(z, 2)}, p = ${fmtPv(pTwoSided(z))}` } : {}),
    };
  });

  const sel = o.select ?? { voxel: EXAMPLE, hood: 'sciana' as Hood, opacity: 0 };
  const nb = hoodInfo(sel.hood).list[sel.voxel];
  const h = (VOXEL_M / 2) * 0.95;
  const outline = (v: number, hh: number): Vec3[] => {
    const b = cubeBox(v, hh);
    return boxPath(b.min, b.max, proj, layerOf(v));
  };
  const own: LineSeries[] = [{ key: 'w', points: outline(sel.voxel, h), color: 'accent', width: 3, opacity: sel.opacity, tags: ['wybrany'] }];
  const others: LineSeries[] = [];
  const spokes: LineSeries[] = [];
  for (let k = 0; k < MAX_NEIGHBORS; k++) {
    const j = nb[k];
    const target = j === undefined ? sel.voxel : j;
    const visible = j === undefined ? 0 : sel.opacity;
    others.push({ key: `n${k}`, points: outline(target, h * 0.9), color: 'accent', width: 1.5, dashed: true, opacity: visible, tags: ['sasiad'] });
    spokes.push({ key: `o${k}`, points: [proj(centerOf(sel.voxel), layerOf(sel.voxel)), proj(centerOf(target), layerOf(target))], color: 'accent', width: 2.5, opacity: visible, tags: ['sasiad'] });
  }
  return [
    { kind: 'lines', id: 'arena-obrys', series: box },
    { kind: 'lines', id: 'telebim', series: screen },
    { kind: 'blocks', id: 'woksele', shape: 'box', items: cubes },
    { kind: 'blocks', id: 'gi-kule', shape: 'sphere', items: spheres },
    { kind: 'lines', id: 'wybrany', series: own },
    { kind: 'lines', id: 'sasiedzi', series: others },
    { kind: 'lines', id: 'odcinki', series: spokes },
  ];
}

/** Telebim na wschodniej ścianie: SCREEN ± 0,8 w pionie i ± 1,5 w poziomie (jak w 8.H4). */
const SCREEN_Y: [number, number] = [SCREEN[1] - 0.8, SCREEN[1] + 0.8];
const SCREEN_Z: [number, number] = [SCREEN[2] - 1.5, SCREEN[2] + 1.5];

/** Punkt telebimu na scenie (do podpisu). */
export const screenAt = (proj: Projector): Vec3 => proj([ARENA.max[0], SCREEN_Y[1], (SCREEN_Z[0] + SCREEN_Z[1]) / 2]);

// ───────────────────────────── pas dolny: wykresy kroków ─────────────────────────────

const B = BANDS.bottom;
const AX = B.y0 + 0.9;
const TOP = B.y1 - 1.6;
const FONT_VALUE = 'value' as const;

export interface SumsOpts {
  /** Suma otoczenia, oczekiwana suma, rozrzut sumy, Gi* (woksel przy telebimie). */
  sum: number;
  expected: number;
  spread: number;
  z: number;
  /** Krycie całości i kresek „co rozrzut sumy”. */
  opacity: number;
  ruler: number;
}

const SUM_DOMAIN: [number, number] = [70, 100];

/** Oś sum otoczenia z kreską oczekiwanej sumy, kreską sumy z danych i linijką „co rozrzut sumy”. */
export function sumsActors(o: SumsOpts): ActorSpec[] {
  const x = (v: number): number => B.x0 + ((v - SUM_DOMAIN[0]) / (SUM_DOMAIN[1] - SUM_DOMAIN[0])) * (B.x1 - B.x0);
  const mid = AX + (TOP - AX) * 0.5;
  const op = o.opacity;
  const ticks: LineSeries[] = [1, 2, 3, 4].map((j) => ({ key: `r${j}`, points: [[x(o.expected + j * o.spread), AX, 0], [x(o.expected + j * o.spread), AX + 0.45, 0]], color: 'ink', width: 2, opacity: o.ruler * op }));
  const lines: LineSeries[] = [
    { key: 'oczek', points: [[x(o.expected), AX, 0.02], [x(o.expected), TOP, 0.02]], color: 'muted', width: 3, opacity: op, tags: ['oczekiwana'] },
    { key: 'suma', points: [[x(o.sum), AX, 0.02], [x(o.sum), TOP, 0.02]], color: 'accent', width: 3, opacity: op, tags: ['wybrany'] },
    { key: 'luka', points: [[x(o.expected), mid, 0.02], [x(o.sum), mid, 0.02]], color: 'accent', width: 3, opacity: op, tags: ['wybrany'] },
    ...ticks,
  ];
  const labels: LabelItem[] = [
    { key: 'oczek', pos: [x(o.expected), TOP + 0.35, 0], text: `oczekiwana suma ${fmtFixed(o.expected, 2)} ms`, style: FONT_VALUE, color: 'muted', anchor: 'center', opacity: op, tags: ['oczekiwana'] },
    { key: 'suma', pos: [x(o.sum), TOP + 0.35, 0], text: `suma otoczenia ${fmtFixed(o.sum, 1)} ms`, style: FONT_VALUE, color: 'accent', anchor: 'center', opacity: op, tags: ['wybrany'] },
    { key: 'luka', pos: [(x(o.expected) + x(o.sum)) / 2, mid + 0.3, 0], text: `nadwyżka ${fmtFixed(o.sum - o.expected, 2)} ms`, style: FONT_VALUE, color: 'accent', anchor: 'center', opacity: op, tags: ['wybrany'] },
    { key: 'gi', pos: [(x(o.expected) + x(o.sum)) / 2, mid - 0.45, 0], text: `Gi* = ${fmtFixed(o.z, 2)}`, style: FONT_VALUE, color: 'accent', anchor: 'center', opacity: o.ruler * op, tags: ['wybrany'] },
    { key: 'linijka', pos: [B.x0, AX + 0.95, 0], text: `kreski co rozrzut sumy (${fmtFixed(o.spread, 2)} ms)`, style: 'muted', anchor: 'left', opacity: o.ruler * op },
    ...[1, 2, 3, 4].map((j): LabelItem => ({ key: `r${j}`, pos: [x(o.expected + j * o.spread), AX + 0.7, 0], text: fmtInt(j), style: 'muted', anchor: 'center', opacity: o.ruler * op })),
  ];
  return [
    { ...valueAxis('sumy-os', SUM_DOMAIN, B.x0, B.x1, AX, 'suma czasów klatki w otoczeniu (ms)', (v) => fmtNum(v), 6), opacity: op },
    { kind: 'lines', id: 'sumy-kreski', series: lines },
    { kind: 'labels', id: 'sumy-podpisy', items: labels },
  ];
}

/** Etykiety o krycie 0 znikają z obrazu (aktor zostaje, więc animacje i kontrola ciągłości widzą te same id). */
export function pruneHidden(actors: ActorSpec[]): ActorSpec[] {
  return actors.map((a) => (a.kind === 'labels' ? { ...a, items: a.items.filter((it) => it.opacity === undefined || it.opacity > 0.001) } : a));
}

const STRIP_DOMAIN: [number, number] = [-4.5, 4.5];

export interface StripOpts {
  z: ArrayLike<number>;
  opacity: number;
}

/** Pasek Gi* wszystkich wokseli: kropki jedna nad drugą, linie przy p = 0,05. */
export function stripActors(o: StripOpts): ActorSpec[] {
  const op = o.opacity;
  const x = (v: number): number => B.x0 + ((Math.min(STRIP_DOMAIN[1], Math.max(STRIP_DOMAIN[0], v)) - STRIP_DOMAIN[0]) / (STRIP_DOMAIN[1] - STRIP_DOMAIN[0])) * (B.x1 - B.x0);
  const block = 0.26;
  const pitch = block * 1.06;
  const cols = Array.from(o.z, (v) => Math.round((x(v) - B.x0) / pitch));
  const counts = new Map<number, number>();
  const rank: number[] = [];
  for (const c of cols) {
    const r = counts.get(c) ?? 0;
    rank.push(r);
    counts.set(c, r + 1);
  }
  const tallest = Math.max(1, ...counts.values());
  const rise = Math.min(pitch, (TOP - AX - 0.5) / tallest);
  const size = Math.min(block, rise / 1.04);
  let hot = 0;
  let cold = 0;
  const dots: BlockItem[] = Array.from(o.z, (v, i) => {
    if (Math.abs(v) >= Z_RAW) (v > 0 ? hot++ : cold++);
    return { key: `p${i}`, pos: [x(v), AX + 0.15 + size / 2 + rank[i] * rise, 0], size, color: v > 0 ? 'orange' : 'blue', opacity: op * (Math.abs(v) >= Z_RAW ? 1 : 0.55), tags: ['kropka', Math.abs(v) >= Z_RAW ? 'swieci' : 'cicho'], info: `Gi* = ${fmtFixed(v, 2)}` };
  });
  const guard: LineSeries[] = [-1, 1].map((s) => ({ key: `g${s}`, points: [[x(s * Z_RAW), AX, 0.02], [x(s * Z_RAW), TOP, 0.02]], color: 'ink', width: 2, dashed: true, opacity: op * 0.8, tags: ['granica'] }));
  const labels: LabelItem[] = [
    { key: 'sumaryczny', pos: [(B.x0 + B.x1) / 2, TOP + 0.35, 0], text: `poza liniami (p < ${fmtNum(ALPHA)}): ${fmtInt(hot + cold)} wokseli (${fmtInt(hot)} + ${fmtInt(cold)})`, style: FONT_VALUE, color: 'accent', anchor: 'center', opacity: op, tags: ['kropka'] },
    ...[-1, 1].map((s): LabelItem => ({ key: `g${s}`, pos: [x(s * Z_RAW), TOP - 0.85, 0], text: `${s < 0 ? '−' : ''}${fmtFixed(Z_RAW, 2)}`, style: 'muted', anchor: s < 0 ? 'right' : 'left', opacity: op * 0.9, tags: ['granica'] })),
  ];
  return [
    { ...valueAxis('pasek-os', STRIP_DOMAIN, B.x0, B.x1, AX, 'Gi* woksela (jednostki rozrzutu)', (v) => fmtNum(v), 9), opacity: op },
    { kind: 'blocks', id: 'pasek-kropki', shape: 'box', items: dots },
    { kind: 'lines', id: 'pasek-linie', series: guard },
    { kind: 'labels', id: 'pasek-podpisy', items: labels },
  ];
}

export interface BhOpts {
  hits: readonly Hit[];
  /** Ile wokseli przeszło poprawkę. */
  passed: number;
  opacity: number;
}

const BH_P: [number, number] = [5e-5, 0.1];

/** Wykres procedury Benjaminiego–Hochberga: k-te najmniejsze p kontra próg k × 0,05 / liczba wokseli (skala logarytmiczna). */
export function bhActors(o: BhOpts): ActorSpec[] {
  const op = o.opacity;
  const n = o.hits.length;
  const X0 = B.x0 + 2.6;
  const X1 = B.x1 - 0.4;
  const xr = (k: number): number => X0 + ((k - 0.5) / n) * (X1 - X0);
  const lg = (p: number): number => (Math.log10(p) - Math.log10(BH_P[0])) / (Math.log10(BH_P[1]) - Math.log10(BH_P[0]));
  const yp = (p: number): number => AX + lg(p) * (TOP - AX);
  const alpha = ALPHA;
  const rate = (k: number): number => (k * alpha) / CELLS;
  const dots: BlockItem[] = o.hits.map((h) => {
    const pass = h.rank <= o.passed;
    return { key: `h${h.rank}`, pos: [xr(h.rank), yp(Math.min(BH_P[1], Math.max(BH_P[0], h.p))), 0.1], size: pass ? 0.46 : 0.32, color: h.z > 0 ? 'orange' : 'blue', opacity: op * (pass ? 1 : 0.65), glow: pass && op > 0.99, tags: ['punkt', pass ? 'przechodzi' : 'odpada'], info: `miejsce ${h.rank}: Gi* = ${fmtFixed(h.z, 2)}, p = ${fmtPv(h.p)}, próg ${fmtFixed(h.threshold, 4)}` };
  });
  const line: Vec3[] = Array.from({ length: n + 1 }, (_, i) => [xr(i + 0.5), yp(rate(i + 0.5)), 0.05]);
  const bonf = yp(alpha / CELLS);
  const decades = [0.0001, 0.001, 0.01, 0.1];
  const yTicks: AxisTick[] = decades.map((v) => ({ t: lg(v), label: fmtNum(v, 4) }));
  const xTicks: AxisTick[] = o.hits.map((h) => ({ t: (h.rank - 0.5) / n, label: fmtInt(h.rank) }));
  const labels: LabelItem[] = [
    { key: 'prog', pos: [xr(n + 0.5), yp(rate(n + 0.5)) + 0.35, 0], text: `próg k × ${fmtNum(alpha)} / ${fmtInt(CELLS)}`, style: 'normal', color: 'accent', anchor: 'right', opacity: op, tags: ['prog'] },
    { key: 'bonf', pos: [X1, bonf - 0.4, 0], text: `Bonferroni: ${fmtNum(alpha)} / ${fmtInt(CELLS)} = ${fmtFixed(alpha / CELLS, 5)}`, style: 'muted', anchor: 'right', opacity: op },
    { key: 'ile', pos: [X1, TOP + 0.35, 0], text: `przechodzi ${fmtInt(o.passed)} z ${fmtInt(n)}`, style: FONT_VALUE, color: 'accent', anchor: 'right', opacity: op, tags: ['przechodzi'] },
  ];
  return [
    { kind: 'axis', id: 'bh-os-x', from: [X0, AX, 0], to: [X1, AX, 0], ticks: xTicks, title: `miejsce k wśród ${fmtInt(CELLS)} wokseli (od najmniejszego p)`, opacity: op },
    { kind: 'axis', id: 'bh-os-y', from: [X0, AX, 0], to: [X0, TOP, 0], ticks: yTicks, tickDir: [-1, 0, 0], title: 'wartość p, skala log', opacity: op },
    { kind: 'lines', id: 'bh-linie', series: [{ key: 'prog', points: line, color: 'accent', width: 3, opacity: op, tags: ['prog'] }, { key: 'bonf', points: [[X0, bonf, 0.03], [X1, bonf, 0.03]], color: 'muted', width: 2, dashed: true, opacity: op }] },
    { kind: 'blocks', id: 'bh-punkty', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'bh-podpisy', items: labels },
  ];
}
