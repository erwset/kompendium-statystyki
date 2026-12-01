/**
 * Lekcja 2.9 — budowa obrazu: belka-waga z podziałką, trójkątna podpora, stosy klocków-sesji
 * (bryły 10 × 10 w podstawie), bloki-masy, słupki wkładów, znaczniki i wykres dziennych sum (krok 7).
 *
 * Belka przechyla się wokół wierzchołka podpory; wszystko, co na niej stoi, obraca się razem z nią
 * (klocki zachowują kształt prostopadłościanu — przesuwają się tylko ich środki). Kąt liczy model.ts.
 */
import { fmtCount, fmtDeg, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LiveFormula, SceneSpec, Vec3 } from '../../engine/types';
import { LAYER, LAYER_SIDE, SESSIONS, tiltDeg, type Table } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
/** Szansa / masa: zawsze dwa miejsca („0,50”, „0,05”). */
export const pr = (p: number): string => fmtFixed(p, 2);
/** Wartość oczekiwana i wkłady: dwa miejsca („0,90”, „0,30”, „2,25”). */
export const ev = (x: number): string => fmtFixed(x, 2);
/** Miejsca po przecinku dla szans tabeli: 2, gdy wszystkie są w setnych; inaczej 3 (np. po odrzuceniu pozycji), żeby suma się zgadzała. */
export const tableDigits = (t: Table): number => (t.probs.every((p) => Math.abs(p * 100 - Math.round(p * 100)) < 1e-9) ? 2 : 3);
/** „0,90 błędu” — ułamek bierze dopełniacz liczby pojedynczej. */
export const evBledu = (x: number): string => `${ev(x)} błędu`;

// ───────────────────────────── geometria belki ─────────────────────────────

/** Belka: podziałka 0…axisMax rozciągnięta na odcinku x0…x0 + len. */
export const BEAM = { x0: -7.2, len: 14.4, h: 0.22, d: 2.8, overhang: 1.1, segments: 64 };
/** Podpora: schodkowa piramida (wierzchołek w y = top). */
export const SUPPORT = { top: 1.6, steps: [1.3, 1.0, 0.7, 0.4], depth: 1.3 };
/** Klocek-sesja: odstęp w stosie i wielkość względem odstępu. */
const PITCH0 = 0.23;
const BLOCK = 0.86;
/** Bloki-masy: najszersza podstawa i wysokość bloku o masie 1 (ta sama podstawa dla wszystkich, więc objętość ∝ szansa). */
const MASS_BASE = 1.4;
export const MASS_H = 4;
/** Słupki wkładów: na podłodze przed belką; wysokość = wkład × scale. */
export const CONTRIB = { z: 6, w: 0.8, scale: 2.5 };
/** Kolejka przed krokiem 1: dwie warstwy po 50 × 10 klocków na podłodze przed belką. */
const QUEUE = { cols: 50, rows: 10, z0: 2.6, pitch: 0.22 };

export const unitOf = (axisMax: number): number => BEAM.len / axisMax;
export const xOf = (v: number, axisMax: number): number => BEAM.x0 + v * unitOf(axisMax);
const pitchOf = (axisMax: number): number => Math.min(PITCH0, (0.92 * unitOf(axisMax)) / LAYER_SIDE);
export const massBase = (axisMax: number): number => Math.min(MASS_BASE, 0.85 * unitOf(axisMax));

/** Układ obrotu: podpora w xs, kąt w radianach (dodatni = lewy koniec w dół). */
export interface Pose {
  xs: number;
  rad: number;
}
export const pose = (support: number, deg: number, axisMax: number): Pose => ({ xs: xOf(support, axisMax), rad: (deg * Math.PI) / 180 });

/** Punkt belki: (x sceny przy poziomej belce, wysokość nad wierzchołkiem podpory) → położenie po przechyle. */
export function onBeam(p: Pose, x: number, y: number, z: number): Vec3 {
  const lx = x - p.xs;
  const c = Math.cos(p.rad);
  const s = Math.sin(p.rad);
  return [p.xs + lx * c - y * s, SUPPORT.top + lx * s + y * c, z];
}

export const colorOf = (v: number): Color => (v > 0 ? 'orange' : 'blue');

// ───────────────────────────── aktory ─────────────────────────────

export function beamBlocks(p: Pose, axisMax: number): BlockItem[] {
  const from = BEAM.x0 - BEAM.overhang;
  const len = BEAM.len + 2 * BEAM.overhang;
  const seg = len / BEAM.segments;
  return Array.from({ length: BEAM.segments }, (_, k) => ({
    key: `b${k}`,
    pos: onBeam(p, from + (k + 0.5) * seg, BEAM.h / 2, 0),
    size: [seg * 1.04, BEAM.h, BEAM.d] as Vec3,
    color: 'neutral' as Color,
    info: `belka, podziałka 0–${fmtInt(axisMax)}`,
  }));
}

export function supportBlocks(xs: number, info: string): BlockItem[] {
  const h = SUPPORT.top / SUPPORT.steps.length;
  return SUPPORT.steps.map((w, k) => ({
    key: `p${k}`,
    pos: [xs, h * (k + 0.5), 0] as Vec3,
    size: [w, h, SUPPORT.depth] as Vec3,
    color: 'accent' as Color,
    tags: ['podpora'],
    info,
  }));
}

/** Wysokość stosu n klocków (pełne warstwy plus niepełna). */
export const stackHeight = (n: number, axisMax: number): number => Math.ceil(n / LAYER) * pitchOf(axisMax);

/**
 * Klocki sesji w stosach: sesja i stoi w stosie swojej wartości, na pozycji wynikającej z kolejki
 * (pierwsza w kolejce — dolna warstwa, z tyłu z lewej).
 */
export function stackPositions(queue: ArrayLike<number>, t: Table, p: Pose, axisMax: number): Vec3[] {
  const pitch = pitchOf(axisMax);
  const seen = new Array<number>(t.values.length).fill(0);
  const out: Vec3[] = new Array(queue.length);
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    const j = seen[k]++;
    const layer = Math.floor(j / LAYER);
    const r = j % LAYER;
    const col = r % LAYER_SIDE;
    const row = Math.floor(r / LAYER_SIDE);
    out[i] = onBeam(p, xOf(t.values[k], axisMax) + (col - (LAYER_SIDE - 1) / 2) * pitch, BEAM.h + (layer + 0.5) * pitch, (row - (LAYER_SIDE - 1) / 2) * pitch);
  }
  return out;
}

/** Kolejka przed krokiem 1: sesja i na podłodze przed belką. */
export function queuePosition(i: number): Vec3 {
  const per = QUEUE.cols * QUEUE.rows;
  const layer = Math.floor(i / per);
  const r = i % per;
  const col = r % QUEUE.cols;
  const row = Math.floor(r / QUEUE.cols);
  return [(col - (QUEUE.cols - 1) / 2) * QUEUE.pitch, (layer + 0.5) * QUEUE.pitch, QUEUE.z0 + row * QUEUE.pitch];
}
export const QUEUE_FRONT = QUEUE.z0 + QUEUE.rows * QUEUE.pitch;

export function sessionInfo(i: number, v: number | null): string {
  return v === null ? `sesja ${fmtInt(i + 1)}: jeszcze nie wiemy, ile błędów` : `sesja ${fmtInt(i + 1)}: ${bledow(v)}`;
}

export const sessionSize = (axisMax: number): number => pitchOf(axisMax) * BLOCK;

export function sessionBlocks(queue: ArrayLike<number>, t: Table, pos: Vec3[], axisMax: number): BlockItem[] {
  const s = sessionSize(axisMax);
  return Array.from(queue, (k, i) => {
    const v = t.values[k];
    return { key: i, pos: pos[i], size: s, color: colorOf(v), tags: [`w${k}`], info: sessionInfo(i, v) };
  });
}

/** Wymiary bloku-masy: wspólna podstawa, wysokość ∝ szansa (więc objętość ∝ szansa). */
export function massSize(p: number, axisMax: number): Vec3 {
  const b = massBase(axisMax);
  return [b, Math.max(0.02, p * MASS_H), b];
}

export function massBlocks(t: Table, p: Pose, axisMax: number, info: (k: number) => string, color: (v: number) => Color = colorOf): BlockItem[] {
  const out: BlockItem[] = [];
  t.values.forEach((v, k) => {
    if (!(t.probs[k] > 0)) return;
    const size = massSize(t.probs[k], axisMax);
    out.push({ key: `m${k}`, pos: onBeam(p, xOf(v, axisMax), BEAM.h + size[1] / 2, 0), size, color: color(v), tags: [`w${k}`], info: info(k) });
  });
  return out;
}

/** Bryła, którą zajmuje stos n klocków — początek przejścia „klocki → masa”. */
export function stackHull(k: number, n: number, t: Table, p: Pose, axisMax: number): BlockItem {
  const pitch = pitchOf(axisMax);
  const h = Math.max(0.02, (n / LAYER) * pitch);
  const side = LAYER_SIDE * pitch;
  return { key: `m${k}`, pos: onBeam(p, xOf(t.values[k], axisMax), BEAM.h + h / 2, 0), size: [side, h, side], color: colorOf(t.values[k]), tags: [`w${k}`] };
}

export function contribBlocks(t: Table, axisMax: number): BlockItem[] {
  const out: BlockItem[] = [];
  t.values.forEach((v, k) => {
    const x = v * t.probs[k];
    if (!(x > 0)) return;
    const h = x * CONTRIB.scale;
    out.push({
      key: `c${k}`,
      pos: [xOf(v, axisMax), h / 2, CONTRIB.z],
      size: [CONTRIB.w, h, CONTRIB.w],
      color: colorOf(v),
      tags: [`c${k}`],
      info: `wkład wartości ${fmtInt(v)}: ${fmtInt(v)} × ${pr(t.probs[k])} = ${ev(x)}`,
    });
  });
  return out;
}

/** Podpisy wkładów pod słupkami; co drugi niżej, żeby sąsiednie nie nachodziły na siebie przy gęstej podziałce. */
export function contribLabels(t: Table, axisMax: number): LabelItem[] {
  return t.values.map((v, k) => ({
    key: `wklad-${k}`,
    pos: [xOf(v, axisMax), 0, CONTRIB.z + CONTRIB.w / 2 + 0.2 + (k % 2) * 0.8] as Vec3,
    text: fmtFixed(v * t.probs[k], tableDigits(t)),
    style: 'normal' as const,
    color: colorOf(v),
    anchor: 'top' as const,
    tags: [`c${k}`],
  }));
}

/** Przy gęstej podziałce (wartości bliżej niż ok. 55 px) podpis co drugiej pozycji stoi wyżej. */
export const staggerLift = (k: number, axisMax: number): number => 0.35 + (unitOf(axisMax) < 1.6 && k % 2 === 1 ? 0.8 : 0);

export function axisActor(p: Pose, axisMax: number, title: string | undefined, labelOf: (v: number) => string = fmtInt): ActorSpec {
  const every = axisMax <= 12 ? 1 : 2;
  const ticks: AxisTick[] = [];
  for (let v = 0; v <= axisMax; v += every) ticks.push({ t: v / axisMax, label: labelOf(v) });
  const z = BEAM.d / 2 + 0.03;
  return {
    kind: 'axis',
    id: 'os',
    from: onBeam(p, xOf(0, axisMax), 0, z),
    to: onBeam(p, xOf(axisMax, axisMax), 0, z),
    ticks,
    tickDir: [Math.sin(p.rad), -Math.cos(p.rad), 0],
    ...(title ? { title } : {}),
  };
}

export function floorActor(): ActorSpec {
  return { kind: 'plane', id: 'podloga', center: [0, 0, 2.5], size: [BEAM.len + 5, 11], normal: 'y', color: 'floor' };
}

/** Punkt nad wierzchem stosu / bloku o wysokości `height` stojącego przy wartości v (do podpisu). */
export const labelAbove = (p: Pose, v: number, axisMax: number, height: number, lift = 0.35): Vec3 => onBeam(p, xOf(v, axisMax), BEAM.h + height + lift, 0);

/** Znacznik wartości oczekiwanej: podpis na podłodze przed podporą. */
export function evLabel(xs: number, text: string): LabelItem {
  return { key: 'oczekiwana', pos: [xs, 0.02, SUPPORT.depth / 2 + 2.2], text, style: 'value', color: 'accent', anchor: 'top', tags: ['podpora'] };
}

/** Podpis najczęstszej wartości nad jej stosem, w prawo od niego (przy lewym końcu belki nie wychodzi z kadru). */
export function modeLabel(p: Pose, v: number, axisMax: number, height: number, share: number, text = `najczęstsza wartość: ${fmtInt(v)} (${fmtPct(share)} sesji)`): LabelItem {
  const pos = labelAbove(p, v, axisMax, height, 1.5);
  return { key: 'najczestsza', pos: [pos[0] - massBase(axisMax) / 2, pos[1], pos[2]], text, style: 'muted', color: 'muted', anchor: 'left', tags: ['najczestsza'] };
}

// ───────────────────────────── kamery ─────────────────────────────

const camFrom = (target: Vec3, dist: number, elevDeg: number, viewWidth: number): CameraSpec => {
  const e = (elevDeg * Math.PI) / 180;
  return { mode: 'persp', position: [target[0], target[1] + dist * Math.sin(e), target[2] + dist * Math.cos(e)], target, fov: 34, viewWidth };
};

/** Kroki i piaskownica: z przodu i lekko z góry (25°), cała belka w kadrze. */
export const CAM_MAIN = camFrom([0, 2.4, 1.2], 30, 25, 19.6);
/** Krok 7: wyżej i dalej — nad belką wykres dziennych sum. */
export const CAM_DAY = camFrom([0, 4.8, -0.6], 34, 18, 21);
/** Widok z boku: kamera prostopadle do belki (odczyt podziałki). */
export const CAM_SIDE = camFrom([0, 2.4, 1.2], 30, 3, 19.6);
/** Pułapki i zadania: scena płaska (rzut prostokątny), z przodu i lekko z góry. */
export function flatCam(viewWidth = 19.6, targetY = 2.2): CameraSpec {
  const e = (25 * Math.PI) / 180;
  const target: Vec3 = [0, targetY, 1.2];
  return { mode: 'ortho', position: [0, targetY + 40 * Math.sin(e), 1.2 + 40 * Math.cos(e)], target, viewHeight: 8, viewWidth };
}
export const FLAT = flatCam();

// ───────────────────────────── cała belka ─────────────────────────────

export interface BeamOptions {
  table: Table;
  axisMax: number;
  support: number;
  /** Klocki-sesje (kolejka) albo bloki-masy. */
  queue?: ArrayLike<number>;
  masses?: boolean;
  contrib?: boolean;
  massInfo?: (k: number) => string;
  massColor?: (v: number) => Color;
  axisTitle?: string;
  axisLabel?: (v: number) => string;
  supportInfo: string;
  labels: LabelItem[];
  camera: CameraSpec;
  caption: string;
  /** Kąt podany z zewnątrz (np. belka trzymana poziomo). */
  tilt?: number;
  extra?: ActorSpec[];
}

export function beamScene(o: BeamOptions): SceneSpec {
  const deg = o.tilt ?? tiltDeg(o.table, o.support);
  const p = pose(o.support, deg, o.axisMax);
  const sessions = o.queue ? sessionBlocks(o.queue, o.table, stackPositions(o.queue, o.table, p, o.axisMax), o.axisMax) : [];
  const masses = o.masses ? massBlocks(o.table, p, o.axisMax, o.massInfo ?? (() => ''), o.massColor) : [];
  const actors: ActorSpec[] = [
    floorActor(),
    { kind: 'blocks', id: 'belka', shape: 'box', items: beamBlocks(p, o.axisMax) },
    { kind: 'blocks', id: 'podpora', shape: 'box', items: supportBlocks(p.xs, o.supportInfo) },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: sessions },
    { kind: 'blocks', id: 'masy', shape: 'box', items: masses },
    { kind: 'blocks', id: 'wklady', shape: 'box', items: o.contrib ? contribBlocks(o.table, o.axisMax) : [] },
    // tytuł osi tylko przy poziomej belce: przy przechyle wchodzi na podpisy kresek środka podziałki
    axisActor(p, o.axisMax, Math.abs(deg) < 0.5 ? o.axisTitle : undefined, o.axisLabel),
    { kind: 'labels', id: 'podpisy', items: [...o.labels, ...(o.contrib ? contribLabels(o.table, o.axisMax) : [])] },
    ...(o.extra ?? []),
  ];
  return { camera: o.camera, actors, caption: o.caption };
}

/** Słowny opis przechyłu: „belka stoi poziomo”, „belka jest przechylona w lewo o 4,2°”. */
export function tiltText(deg: number): string {
  const a = Math.abs(deg);
  if (fmtDeg(a, 1) === fmtDeg(0, 1)) return 'belka stoi poziomo';
  return `belka jest przechylona w ${deg > 0 ? 'lewo' : 'prawo'} o ${fmtDeg(a, 1)}`;
}

// ───────────────────────────── wykres dziennych sum (krok 7) ─────────────────────────────

/** Obszar wykresu nad belką, w pionowej płaszczyźnie za nią. */
export const DAY_CHART = { x0: -6.6, x1: 4.0, y0: 5.6, y1: 9.6, z: -2.2 };

/** Zakres osi dziennych sum: co najmniej oczekiwanie ± 300, zaokrąglony do setek tak, żeby objąć wszystkie dni. */
export function dayDomain(days: readonly number[], expectedDay: number): [number, number] {
  const lo = Math.min(expectedDay - 300, ...days);
  const hi = Math.max(expectedDay + 300, ...days);
  return [Math.floor(lo / 100) * 100, Math.ceil(hi / 100) * 100];
}

/** Aktory wykresu: osie, linia oczekiwania, kropki pierwszych `shown` dni (ostatnia może się pojawiać: `fade`). */
export function dayChartActors(days: readonly number[], expectedDay: number, shown: number, fade = 1, opacity = 1): ActorSpec[] {
  const C = DAY_CHART;
  const dom = dayDomain(days, expectedDay);
  const x = linearScale([0.5, days.length + 0.5], [C.x0, C.x1]);
  const y = linearScale(dom, [C.y0, C.y1]);
  const yTicks: AxisTick[] = [];
  for (let v = dom[0]; v <= dom[1] + 1e-9; v += 100) yTicks.push({ t: (v - dom[0]) / (dom[1] - dom[0]), label: (v - dom[0]) % 200 === 0 ? fmtInt(v) : undefined });
  const xTicks: AxisTick[] = [1, 10, 20, days.length].map((d) => ({ t: (x(d) - C.x0) / (C.x1 - C.x0), label: fmtInt(d) }));
  const dots: BlockItem[] = [];
  for (let d = 0; d < Math.min(shown, days.length); d++) {
    const last = d === Math.ceil(shown) - 1 && fade < 1;
    dots.push({
      key: `d${d}`,
      pos: [x(d + 1), y(days[d]), C.z + 0.1],
      size: 0.3,
      color: 'blue',
      tags: ['dni'],
      opacity: (last ? fade : 1) * opacity,
      info: `dzień ${fmtInt(d + 1)}: ${bledow(days[d])}`,
    });
  }
  return [
    { kind: 'plane', id: 'wykres-tlo', center: [(C.x0 + C.x1) / 2, (C.y0 + C.y1) / 2, C.z - 0.05], size: [C.x1 - C.x0, C.y1 - C.y0], normal: 'z', color: 'floor', opacity: 0.6 * opacity },
    { kind: 'axis', id: 'wykres-x', from: [C.x0, C.y0, C.z], to: [C.x1, C.y0, C.z], ticks: xTicks, title: 'dzień', opacity },
    {
      kind: 'axis',
      id: 'wykres-y',
      from: [C.x0, C.y0, C.z],
      to: [C.x0, C.y1, C.z],
      ticks: yTicks,
      tickDir: [-1, 0, 0],
      title: 'błędy w ciągu dnia',
      grid: { dir: [1, 0, 0], length: C.x1 - C.x0 },
      opacity,
    },
    {
      kind: 'lines',
      id: 'wykres-linia',
      series: [{ key: 'oczekiwanie', points: [[C.x0, y(expectedDay), C.z + 0.05], [C.x1, y(expectedDay), C.z + 0.05]], color: 'accent', width: 3, tags: ['dzien'], opacity }],
    },
    { kind: 'blocks', id: 'wykres-dni', shape: 'sphere', items: dots },
  ];
}

/** Podpis linii oczekiwania na wykresie (nad linią, przy prawym końcu). */
export function dayLineLabel(days: readonly number[], expectedDay: number, text: string, opacity = 1): LabelItem {
  const dom = dayDomain(days, expectedDay);
  const y = linearScale(dom, [DAY_CHART.y0, DAY_CHART.y1]);
  return { key: 'linia-dnia', pos: [DAY_CHART.x1 + 0.2, y(expectedDay), DAY_CHART.z + 0.1], text, style: 'value', color: 'accent', anchor: 'left', tags: ['dzien'], opacity };
}

// ───────────────────────────── podpisy stosów i mas ─────────────────────────────

/** Czy podziałka jest gęsta (sąsiednie wartości bliżej niż ok. 55 px): wtedy podpisy stoją w dwóch rzędach. */
export const denseAxis = (axisMax: number): boolean => unitOf(axisMax) < 1.6;

/**
 * Wysokości, nad którymi stoją podpisy stosów: przy zwykłej podziałce — wierzch każdego stosu; przy gęstej —
 * wierzch najwyższego (wszystkie w równych rzędach, co drugi wyżej).
 */
export const labelHeights = (heights: readonly number[], axisMax: number): number[] => (denseAxis(axisMax) ? heights.map(() => Math.max(...heights)) : [...heights]);

function stackLabels(t: Table, heights: readonly number[], text: (k: number) => string, support: number, deg: number, axisMax: number): LabelItem[] {
  const p = pose(support, deg, axisMax);
  const hs = labelHeights(heights, axisMax);
  return t.values.map((v, k) => ({
    key: `g${k}`,
    pos: labelAbove(p, v, axisMax, hs[k], staggerLift(k, axisMax)),
    text: text(k),
    style: 'value' as const,
    color: colorOf(v),
    anchor: 'bottom' as const,
    tags: [`w${k}`],
  }));
}

/** Liczby sesji nad stosami klocków. */
export const countLabels = (t: Table, counts: readonly number[], support: number, deg: number, axisMax: number): LabelItem[] =>
  stackLabels(t, counts.map((n) => stackHeight(n, axisMax)), (k) => fmtInt(counts[k]), support, deg, axisMax);

/** Szanse nad blokami-masami. */
export const probLabels = (t: Table, support: number, deg: number, axisMax: number): LabelItem[] =>
  stackLabels(t, t.probs.map((p) => massSize(p, axisMax)[1]), (k) => fmtFixed(t.probs[k], tableDigits(t)), support, deg, axisMax);

/** Wysokość, nad którą stoi podpis najczęstszej wartości: ponad rzędami podpisów stosów. */
export const modeLabelHeight = (heights: readonly number[], k: number, axisMax: number): number =>
  denseAxis(axisMax) ? Math.max(...heights) + 0.8 : heights[k];

// ───────────────────────────── wzory ─────────────────────────────

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

/** „wartość oczekiwana = 0 × 0,50 + 1 × 0,30 + …” z tabeli. */
export function expectedFormula(t: Table, label = 'wartość oczekiwana', valueLabel: (v: number) => string = bledow): LiveFormula {
  // szanse w setnych — dwa miejsca; inne (np. po odrzuceniu pozycji i przeliczeniu) — trzy, żeby suma się zgadzała
  const d = tableDigits(t);
  const expr: Array<string | FormulaTerm> = [];
  t.values.forEach((v, k) => {
    if (k > 0) expr.push('+');
    expr.push(term('wartość', v, fmtInt(v)), '×', term(`szansa: ${valueLabel(v)}`, t.probs[k], fmtFixed(t.probs[k], d), `w${k}`));
  });
  const total = t.probs.reduce((a, b) => a + b, 0);
  const e = t.values.reduce((a, v, k) => a + v * t.probs[k], 0) / total;
  return { result: term(label, e, ev(e), 'podpora'), expr };
}

/** „wartość oczekiwana = 0,00 + 0,30 + 0,30 + 0,30” — suma wkładów. */
export function contribFormula(t: Table): LiveFormula {
  const expr: Array<string | FormulaTerm> = [];
  t.values.forEach((v, k) => {
    if (k > 0) expr.push('+');
    expr.push(term(`wkład wartości ${fmtInt(v)}`, v * t.probs[k], ev(v * t.probs[k]), `c${k}`));
  });
  const e = t.values.reduce((a, v, k) => a + v * t.probs[k], 0);
  return { result: term('wartość oczekiwana', e, ev(e), 'podpora'), expr };
}

/** Liczba klocków-sesji — do podpisu stosu. */
export const SESSION_COUNT = SESSIONS;
