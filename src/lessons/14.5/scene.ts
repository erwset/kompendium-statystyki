/**
 * Scena 14.5 (płaska). Górny pas: histogram czasu klatki sesji (słupki po 1 ms; niebieski = wartość zmierzona,
 * pomarańczowy = wartość wstawiona, półprzezroczysty pomarańczowy z prawej = wciąż puste miejsca). Dolny pas:
 * „drabina przedziałów” — poziome odcinki przedziałów 95% dla średniej każdej metody, pionowa linia prawdy (`accent`).
 * W kroku 5 górny pas zajmują cienkie pasy wersji danych (każda ze swoim wynikiem).
 * Oś pionowa histogramu 95 px od lewej krawędzi, podpisy odcinków w kolumnie z lewej albo obok odcinka.
 */
import { mixBlocks, mixLabels } from '../../engine/anim';
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { BIN_MS, DIGITS, Z95 } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 13 };
const HX0 = -4.4, HX1 = 4.6, HY0 = 0.55, HH = 4.3, AXIS_X = -4.6, POCKET_X = 5.7, POCKET_W = 1;
/** Układ drabiny: pełny (pod histogramem; obszar kroków i piaskownicy 684 × 631) albo zwarty (sama drabina; pułapki i zadania). */
interface Geo { camera: CameraSpec; ppu: number; nameX: number; lx0: number; lx1: number; ly0: number; ldy: number; axisY: number; headY: number; right: number }
const CAM_WIDE: CameraSpec = { ...CAM, viewWidth: 16.5 };
const FULL_GEO: Geo = { camera: CAM, ppu: 52.6, nameX: -6.4, lx0: -1.3, lx1: 6, ly0: -1.6, ldy: 0.58, axisY: -5, headY: -1.05, right: 6.3 };
const COMPACT_GEO: Geo = { camera: CAM_WIDE, ppu: 36, nameX: -8.1, lx0: -0.9, lx1: 7.2, ly0: 2.4, ldy: 0.95, axisY: -3.2, headY: 3.6, right: 7.6 };
export const LADDER_DOMAIN: [number, number] = [17, 23];

export interface HistData {
  /** Liczba (albo waga) sesji w kolejnych słupkach po BIN_MS ms. */
  visible: readonly number[];
  imputed: readonly number[];
  /** Puste miejsca, które jeszcze nie dostały wartości. */
  pocket: number;
  msMax: number;
  yMax: number;
  yTitle?: string;
  marks?: Array<{ key: string; ms: number; text: string }>;
}
export interface RowSpec { key: string; name: string; est: number; lo?: number; hi?: number; color: 'blue' | 'orange'; note?: string }
export interface StripsData { estimates: readonly number[]; se: number }
export interface Layout {
  hist: HistData | null;
  strips?: StripsData | null;
  rows: RowSpec[];
  truth: number | null;
  domain?: [number, number];
  caption: string;
  /** Sama drabina na całym kadrze (pułapki i zadania). */
  compact?: boolean;
}

/** Wysokość osi pionowej zaokrąglona w górę do okrągłej kreski. */
export function niceCeil(v: number): number {
  const step = niceTicks(0, Math.max(v, 1), 4)[1] ?? 1;
  return Math.ceil(v / step - 1e-9) * step;
}
export const ms = (v: number): string => `${fmtFixed(v, DIGITS)} ms`;
export const intervalText = (lo: number, hi: number): string => `[${fmtFixed(lo, DIGITS)}; ${fmtFixed(hi, DIGITS)}]`;
const labelW = (text: string, char: number, ppu: number): number => (text.length * char + 10) / ppu;

function histActors(h: HistData): ActorSpec[] {
  const unitX = (HX1 - HX0) / h.msMax, bw = BIN_MS * unitX * 0.9, yOf = (c: number): number => (c / h.yMax) * HH;
  const items: BlockItem[] = [];
  h.visible.forEach((c, b) => {
    const hv = yOf(c), hi = yOf(h.imputed[b] ?? 0), x = HX0 + (b + 0.5) * BIN_MS * unitX, from = fmtInt(b * BIN_MS), to = fmtInt((b + 1) * BIN_MS);
    if (c > 0.0005) items.push({ key: `v${b}`, pos: [x, HY0 + hv / 2, 0], size: [bw, hv, 0.05], color: 'blue', info: `${from}–${to} ms: ${fmtFixed(c, c % 1 ? 1 : 0)} sesji zmierzonych` });
    if (hi > 0.0005) items.push({ key: `i${b}`, pos: [x, HY0 + hv + hi / 2, 0], size: [bw, hi, 0.05], color: 'orange', info: `${from}–${to} ms: ${fmtInt(h.imputed[b])} sesji z wstawioną wartością` });
  });
  const labels: LabelItem[] = [];
  if (h.pocket > 0) {
    const hp = yOf(h.pocket);
    items.push({ key: 'brak', pos: [POCKET_X, HY0 + hp / 2, 0], size: [POCKET_W, hp, 0.05], color: 'orangeSoft', opacity: 0.45, info: `${fmtInt(h.pocket)} sesji bez czasu klatki` });
    labels.push({ key: 'brak', pos: [6.4, HY0 + Math.min(hp, HH) + 0.3, 0], text: 'brak wartości', style: 'muted', color: 'orange', anchor: 'right' });
  }
  for (const m of h.marks ?? []) {
    const b = Math.min(h.msMax / BIN_MS - 1, Math.max(0, Math.floor(m.ms / BIN_MS)));
    labels.push({ key: `m-${m.key}`, pos: [HX0 + m.ms * unitX, HY0 + yOf((h.visible[b] ?? 0) + (h.imputed[b] ?? 0)) + 0.3, 0], text: m.text, style: 'value', color: 'orange' });
  }
  return [
    { kind: 'axis', id: 'os-x', from: [HX0, HY0, 0], to: [HX1, HY0, 0], ticks: axisTicks([0, h.msMax], 6, fmtInt), tickDir: [0, -1, 0], title: 'czas klatki sesji [ms]' },
    { kind: 'axis', id: 'os-y', from: [AXIS_X, HY0, 0], to: [AXIS_X, HY0 + HH, 0], ticks: axisTicks([0, h.yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: h.yTitle ?? 'liczba sesji' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'labels', id: 'slupki-podpisy', items: labels },
  ];
}

function stripsActors(s: StripsData, xOf: (v: number) => number, nameX: number): ActorSpec[] {
  const bars: BlockItem[] = [], dots: BlockItem[] = [], labels: LabelItem[] = [];
  const half = Z95 * s.se;
  s.estimates.forEach((e, k) => {
    const y = 4.6 - 0.62 * k;
    bars.push({ key: `w${k}`, pos: [xOf(e), y, 0], size: [xOf(e + half) - xOf(e - half), 0.16, 0.05], color: 'blue', opacity: 0.5, info: `wersja ${k + 1}: ${ms(e)}, przedział ${intervalText(e - half, e + half)}` });
    dots.push({ key: `w${k}`, pos: [xOf(e), y, 0.1], size: 0.24, color: 'blue', info: `wersja ${k + 1}: ${ms(e)}` });
    labels.push({ key: `w${k}`, pos: [nameX, y, 0], text: `wersja ${k + 1}: ${fmtFixed(e, DIGITS)} ms`, style: 'normal', anchor: 'left' });
  });
  return [
    { kind: 'blocks', id: 'wersje', shape: 'box', items: bars },
    { kind: 'blocks', id: 'wersje-kropki', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'wersje-podpisy', items: labels },
  ];
}

function ladderActors(rows: RowSpec[], truth: number | null, domain: [number, number], g: Geo): ActorSpec[] {
  const [d0, d1] = domain, xOf = (v: number): number => g.lx0 + ((v - d0) / (d1 - d0)) * (g.lx1 - g.lx0);
  const bars: BlockItem[] = [], dots: BlockItem[] = [], labels: LabelItem[] = [];
  const ticks0 = niceTicks(d0, d1, 6), step = ticks0.length > 1 ? ticks0[1] - ticks0[0] : 1;
  rows.forEach((r, k) => {
    const y = g.ly0 - g.ldy * k, name = r.note ? `${r.name} · ${r.note}` : r.name;
    labels.push({ key: `n-${r.key}`, pos: [g.nameX, y, 0], text: name, style: 'normal', anchor: 'left', color: r.color });
    const hasBar = r.lo !== undefined && r.hi !== undefined;
    const lo = hasBar ? r.lo! : r.est, hi = hasBar ? r.hi! : r.est;
    if (hasBar) bars.push({ key: `s-${r.key}`, pos: [xOf((lo + hi) / 2), y, 0], size: [Math.max(0.02, xOf(hi) - xOf(lo)), 0.2, 0.05], color: r.color, info: `${r.name}: ${intervalText(lo, hi)}` });
    dots.push({ key: `c-${r.key}`, pos: [xOf(r.est), y, 0.1], size: hasBar ? 0.16 : 0.26, color: hasBar ? 'ink' : r.color, info: `${r.name}: ${ms(r.est)}` });
    const text = hasBar ? intervalText(lo, hi) : fmtFixed(r.est, DIGITS), w = labelW(text, 6.6, g.ppu);
    const nameEnd = g.nameX + labelW(name, 7, g.ppu);
    const right = xOf(hi) + 0.12 + w <= g.right, left = xOf(lo) - 0.12 - w >= nameEnd + 0.1;
    // obok odcinka: z prawej, a gdy brak miejsca — z lewej; gdy nigdzie nie wchodzi, wsunięty w kadr nad końcem odcinka
    labels.push(!right && left
      ? { key: `t-${r.key}`, pos: [xOf(lo) - 0.12, y, 0], text, style: 'muted', anchor: 'right' }
      : { key: `t-${r.key}`, pos: [Math.min(xOf(hi) + 0.12, g.right - w - 0.1), y, 0], text, style: 'muted', anchor: 'left' });
  });
  labels.push({ key: 'naglowek', pos: [g.nameX, g.headY, 0], text: 'przedziały 95% [ms]', style: 'muted', anchor: 'left' });
  const series: Array<{ key: string; points: Vec3[]; color: 'accent'; width: number; tags: string[] }> = [];
  if (truth !== null) {
    const x = xOf(truth), text = `prawda ${ms(truth)}`, w = labelW(text, 8.8, g.ppu), onLeft = x + 0.2 + w > g.right;
    series.push({ key: 'prawda', points: [[x, g.headY - 0.25, 0.2], [x, g.axisY + 0.1, 0.2]], color: 'accent', width: 3, tags: ['prawda'] });
    labels.push({ key: 'prawda', pos: [x + (onLeft ? -0.1 : 0.1), g.headY, 0], text, style: 'value', color: 'accent', anchor: onLeft ? 'right' : 'left', tags: ['prawda'] });
  }
  const axisLabels = axisTicks(domain, 6, (v) => fmtFixed(v, step < 1 ? 1 : 0));
  return [
    { kind: 'axis', id: 'os-drabiny', from: [g.lx0, g.axisY, 0], to: [g.lx1, g.axisY, 0], ticks: axisLabels, tickDir: [0, -1, 0] },
    { kind: 'blocks', id: 'drabina', shape: 'box', items: bars },
    { kind: 'blocks', id: 'srodki', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'prawda', series },
    { kind: 'labels', id: 'drabina-podpisy', items: labels },
  ];
}

export function sceneOf(l: Layout): SceneSpec {
  const domain = l.domain ?? LADDER_DOMAIN, [d0, d1] = domain, g = l.compact ? COMPACT_GEO : FULL_GEO;
  const xOf = (v: number): number => g.lx0 + ((v - d0) / (d1 - d0)) * (g.lx1 - g.lx0);
  const actors: ActorSpec[] = [];
  if (l.hist) actors.push(...histActors(l.hist));
  if (l.strips) actors.push(...stripsActors(l.strips, xOf, g.nameX));
  actors.push(...ladderActors(l.rows, l.truth, domain, g));
  return { camera: g.camera, actors, caption: l.caption };
}

/** Klatka animacji: płynne przejście między dwoma obrazami (klocki i podpisy po kluczach, reszta z obrazu docelowego). */
export function mixScenes(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const key = (x: ActorSpec): string => `${x.kind}:${x.id}`;
  const from = new Map(a.actors.map((x) => [key(x), x])), to = new Map(b.actors.map((x) => [key(x), x]));
  const actors: ActorSpec[] = [];
  for (const k of new Set([...from.keys(), ...to.keys()])) {
    const x = from.get(k), y = to.get(k);
    const base = (y ?? x)!;
    if (base.kind === 'blocks') actors.push({ ...base, items: mixBlocks(x?.kind === 'blocks' ? x.items : [], y?.kind === 'blocks' ? y.items : [], p) });
    else if (base.kind === 'labels') actors.push({ ...base, items: mixLabels(x?.kind === 'labels' ? x.items : [], y?.kind === 'labels' ? y.items : [], p) });
    else actors.push(base);
  }
  return { ...b, actors, caption: p < 0.5 ? a.caption : b.caption };
}
