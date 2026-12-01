/**
 * Lekcja 5.17 — sceny. Kroki i piaskownica: [3D] Arena z klockami pola, sondy (pomarańczowe kule), płaszczyzna
 * warstw (accent) i histogram oszacowań na podłodze przed Areną (oś 18–30 ms, prawda — przerywana kreska `ink`).
 * Pułapki i zadania: sceny płaskie (ortho).
 */
import { mixBlocks } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, SceneSpec, Vec3 } from '../../engine/types';
import { BOX, FIELD0, HIST_BIN, HIST_MAX, HIST_MIN, X_SPLIT, frameMsAt, type FieldCfg } from './model';

export const DIGITS_MS = 1;   // średnie i oszacowania w ms
export const DIGITS_SE = 2;   // rozrzut i błąd standardowy

export const CAM_3D: CameraSpec = { mode: 'persp', position: [-7.7, 15.9, 14.9], target: [3, 1, -3.5], fov: 40, viewWidth: 20 };

const HZ = 1.2, HMAX = 2.4;  // histogram: linia bazowa z = 1,2, najwyższy słupek 2,4 m
export const histX = (ms: number): number => BOX.min[0] + ((ms - HIST_MIN) / (HIST_MAX - HIST_MIN)) * (BOX.max[0] - BOX.min[0]);

function arenaActors(): ActorSpec[] {
  const [x0, y0, z0] = BOX.min, [x1, y1, z1] = BOX.max;
  const c: Vec3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const grid: Vec3[][] = [];
  for (let x = x0 + 1; x < x1; x++) grid.push([[x, 0.01, z0], [x, 0.01, z1]]);
  for (let z = z0 + 1; z < z1; z++) grid.push([[x0, 0.01, z], [x1, 0.01, z]]);
  return [
    { kind: 'plane', id: 'podloga', center: [(x0 + x1) / 2, 0, (z0 + z1) / 2], size: [x1 - x0, z1 - z0], normal: 'y', color: 'floor', opacity: 0.6 },
    { kind: 'lines', id: 'siatka-podlogi', series: grid.map((points, i) => ({ key: `g${i}`, points, color: 'grid' as Color, width: 1, opacity: 0.5 })) },
    { kind: 'lines', id: 'krawedzie', series: edges.map(([a, b], i) => ({ key: `e${i}`, points: [c[a], c[b]], color: 'neutral' as Color, width: 1.5, opacity: 0.6 })) },
    { kind: 'blocks', id: 'rzezba', shape: 'cylinder', items: [{ key: 'r', pos: [6.5, 1.5, -7], size: [1.2, 3, 1.2], color: 'muted', opacity: 0.5, info: 'rzeźba z efektami cząsteczkowymi' }] },
    { kind: 'labels', id: 'polowy', items: [
      { key: 'w', pos: [(x0 + X_SPLIT) / 2, y1 + 0.6, z0], text: 'zachód: spokojnie', style: 'muted' },
      { key: 'e', pos: [(X_SPLIT + x1) / 2, y1 + 0.6, z0], text: 'wschód: rzeźba z efektami', style: 'muted' },
    ] },
  ];
}

const fieldCache = new Map<string, ActorSpec>();
/** 504 klocki 1 × 1 × 1 m w środkach komórek; bok klocka rośnie z czasem klatki. */
export function fieldActor(c: FieldCfg = FIELD0): ActorSpec {
  const key = JSON.stringify(c);
  const hit = fieldCache.get(key);
  if (hit) return hit;
  const items: BlockItem[] = [];
  for (let x = BOX.min[0] + 0.5; x < BOX.max[0]; x++) for (let y = 0.5; y < BOX.max[1]; y++) for (let z = BOX.min[2] + 0.5; z < BOX.max[2]; z++) {
    const ms = frameMsAt([x, y, z], c), s = Math.min(0.95, Math.max(0.12, ms / 42));
    items.push({ key: `${x},${y},${z}`, pos: [x, y, z], size: s, color: 'neutral', opacity: 0.22, tags: ['pole'], info: `czas klatki ${fmtFixed(ms, DIGITS_MS)} ms` });
  }
  const a: ActorSpec = { kind: 'blocks', id: 'pole', shape: 'box', items };
  if (fieldCache.size > 50) fieldCache.clear();
  fieldCache.set(key, a);
  return a;
}

export function probeItems(points: readonly Vec3[], color: Color = 'orange', tag = 'sonda'): BlockItem[] {
  return points.map((p, i) => ({ key: `s${i}`, pos: p, size: 0.38, color, tags: [tag], info: `sonda ${i + 1}: ${fmtFixed(frameMsAt(p), DIGITS_MS)} ms` }));
}

export interface Hist { counts: readonly number[]; truth: number; truthLabel?: string; note?: string; mark?: number | null; markLabel?: string }

function histActors(h: Hist, grow = 1): ActorSpec[] {
  const maxC = Math.max(1, ...h.counts), w = histX(HIST_MIN + HIST_BIN) - histX(HIST_MIN);
  const ticks = [];
  for (let v = HIST_MIN; v <= HIST_MAX + 1e-9; v += 2) ticks.push({ t: (v - HIST_MIN) / (HIST_MAX - HIST_MIN), label: v + 2 > HIST_MAX ? `${fmtInt(v)} ms` : fmtInt(v) });
  const bars: BlockItem[] = [];
  h.counts.forEach((c, b) => {
    const hh = Math.max(0.001, (c / maxC) * HMAX * grow);
    bars.push({ key: `b${b}`, pos: [histX(HIST_MIN + (b + 0.5) * HIST_BIN), hh / 2, HZ], size: [w * 0.9, hh, 0.4], color: 'orange', opacity: c > 0 ? 0.9 : 0, tags: ['oszacowania'], info: `${fmtInt(c)} powtórzeń` });
  });
  const tx = histX(h.truth);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-hist', from: [BOX.min[0], 0, HZ + 0.4], to: [BOX.max[0], 0, HZ + 0.4], ticks, tickDir: [0, 0, 1] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[tx, 0, HZ], [tx, HMAX + 0.5, HZ]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] },
  ];
  const labels = [{ key: 'p', pos: [tx, HMAX + 0.9, HZ] as Vec3, text: h.truthLabel ?? `prawda ${fmtFixed(h.truth, DIGITS_MS)} ms`, style: 'value' as const, color: 'ink' as Color, tags: ['prawda'] }];
  if (h.note) labels.push({ key: 'n', pos: [BOX.max[0], HMAX + 0.9, HZ], text: h.note, style: 'value' as const, color: 'orange' as Color, tags: ['oszacowania'] });
  actors.push({ kind: 'labels', id: 'podpisy-hist', items: labels.map((l) => ({ ...l, anchor: l.key === 'n' ? 'right' as const : 'center' as const })) });
  return actors;
}

export interface ArenaView { probes: readonly Vec3[]; hist: Hist | null; plane: boolean; field?: FieldCfg; caption: string; probeColor?: Color }

export function arenaScene(v: ArenaView, grow = 1): SceneSpec {
  const actors: ActorSpec[] = [...arenaActors(), fieldActor(v.field)];
  if (v.plane) actors.push({ kind: 'plane', id: 'granica', center: [X_SPLIT, 3, (BOX.min[2] + BOX.max[2]) / 2], size: [BOX.max[2] - BOX.min[2], 6], normal: 'x', color: 'accent', opacity: 0.18, outline: true, tags: ['granica'] });
  actors.push({ kind: 'blocks', id: 'sondy', shape: 'sphere', items: probeItems(v.probes, v.probeColor) });
  if (v.hist) actors.push(...histActors(v.hist, grow));
  return { camera: CAM_3D, actors, caption: v.caption };
}

/** Klatka przejścia: sondy przesuwają się / pojawiają, słupki rosną; reszta jak po kroku. */
export function arenaFrame(prev: SceneSpec, next: SceneSpec, p: number): SceneSpec {
  const blocks = (s: SceneSpec, id: string): BlockItem[] => {
    const a = s.actors.find((x) => x.kind === 'blocks' && x.id === id);
    return a && a.kind === 'blocks' ? a.items : [];
  };
  return {
    ...next,
    actors: next.actors.map((a) => (a.kind === 'blocks' && (a.id === 'sondy' || a.id === 'slupki') ? { ...a, items: mixBlocks(blocks(prev, a.id), a.items, p) } : a)),
  };
}

// ───────────────────────────── sceny płaskie ─────────────────────────────

export const CAM_TOP: CameraSpec = { mode: 'ortho', position: [3, 30, -7], target: [3, 0, -7], viewHeight: 10, viewWidth: 17 };

/** Widok z góry: fala na wysokości 3 m (pole bez piętra) w kratkach 0,5 m i sondy siatki. */
export function topWaveScene(points: readonly Vec3[], caption: string): SceneSpec {
  const items: BlockItem[] = [];
  for (let x = BOX.min[0] + 0.25; x < BOX.max[0]; x += 0.5) for (let z = BOX.min[2] + 0.25; z < BOX.max[2]; z += 0.5) {
    const ms = frameMsAt([x, 3, z]), s = Math.min(0.48, Math.max(0.05, (ms / 42) * 0.5));
    items.push({ key: `${x},${z}`, pos: [x, 0, z], size: [s, 0.05, s], color: 'neutral', opacity: 0.6, tags: ['pole'] });
  }
  const seen = new Set<string>();
  const flat = points.filter((p) => { const k = `${p[0].toFixed(3)},${p[2].toFixed(3)}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return {
    camera: CAM_TOP,
    actors: [
      { kind: 'plane', id: 'podloga', center: [3, -0.05, -7], size: [14, 6], normal: 'y', color: 'floor', opacity: 0.6 },
      { kind: 'blocks', id: 'pole', shape: 'box', items },
      { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[X_SPLIT, 0.1, BOX.min[2]], [X_SPLIT, 0.1, BOX.max[2]]], color: 'accent', width: 2, dashed: true }] },
      { kind: 'blocks', id: 'sondy', shape: 'sphere', items: flat.map((p, i) => ({ key: `s${i}`, pos: [p[0], 0.3, p[2]], size: 0.3, color: 'orange', tags: ['sonda'] })) },
      { kind: 'labels', id: 'polowy', items: [
        { key: 'w', pos: [-0.5, 0.2, BOX.min[2] - 0.6], text: 'zachód', style: 'muted' },
        { key: 'e', pos: [6.5, 0.2, BOX.min[2] - 0.6], text: 'wschód', style: 'muted' },
      ] },
    ],
    caption,
  };
}

export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 17 };

export interface Bar { key: string; label: string; value: number; text: string; color: Color; tags?: string[] }
export interface HLine { key: string; value: number; text: string; color: Color; dashed?: boolean; tags?: string[] }

/** Wykres słupkowy (ortho): słupki od dołu osi, poziome linie odniesienia z podpisami po prawej. */
export function barScene(bars: readonly Bar[], lines: readonly HLine[], yMax: number, axisTitle: string, caption: string, tickStep = 5): SceneSpec {
  const X0 = -5.5, H = 6.5, Y0 = -3.6, DX = Math.min(3.2, 9 / bars.length), yOf = (v: number): number => Y0 + (v / yMax) * H;
  const right = X0 + 0.6 + bars.length * DX;
  const ticks = [];
  for (let v = 0; v <= yMax + 1e-9; v += tickStep) ticks.push({ t: v / yMax, label: fmtNum(v, 2) });
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'axis', id: 'os-y', from: [X0, Y0, 0], to: [X0, Y0 + H, 0], ticks, tickDir: [-1, 0, 0], title: axisTitle },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars.map((b, i) => {
        const h = Math.max(0.001, yOf(b.value) - Y0);
        return { key: b.key, pos: [X0 + 0.6 + (i + 0.5) * DX, Y0 + h / 2, 0], size: [DX * 0.6, h, 0.2], color: b.color, tags: b.tags, info: `${b.label}: ${b.text}` };
      }) },
      { kind: 'lines', id: 'odniesienia', series: lines.map((l) => ({ key: l.key, points: [[X0, yOf(l.value), 0.3], [right, yOf(l.value), 0.3]], color: l.color, width: 2.5, dashed: l.dashed, tags: l.tags })) },
      { kind: 'labels', id: 'podpisy', items: [
        ...bars.map((b, i) => ({ key: `n-${b.key}`, pos: [X0 + 0.6 + (i + 0.5) * DX, Y0 - 0.45, 0] as Vec3, text: b.label, style: 'normal' as const })),
        ...bars.map((b, i) => ({ key: `v-${b.key}`, pos: [X0 + 0.6 + (i + 0.5) * DX, yOf(b.value) + 0.4, 0] as Vec3, text: b.text, style: 'value' as const, color: b.color, tags: b.tags })),
        ...lines.map((l) => ({ key: `l-${l.key}`, pos: [right + 0.2, yOf(l.value), 0.3] as Vec3, text: l.text, style: 'value' as const, color: l.color, anchor: 'left' as const, tags: l.tags })),
      ] },
    ],
    caption,
  };
}
