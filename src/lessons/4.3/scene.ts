/**
 * Lekcja 4.3 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec. Scena płaska (kamera ortograficzna wzdłuż z).
 *
 *   tarcza       — m klocków-miejsc w kole (numery na zewnątrz), wskazówka od środka, przeskoki jako łuki ze strzałką;
 *   duża tarcza  — zegar 2^32 bez klocków: okrąg, zero u góry, dwie wskazówki (start i koniec) i łuk między nimi;
 *   pasek liczb  — oś z kreskami co jeden obieg zegara, znaczniki liczb i odcinki (pełne obiegi, reszta).
 *
 * Kolory części 4: niebieski = zwykły przebieg, pomarańczowy = to, na co uważamy (powtórka, przekręcenie),
 * `accent` = bieżący krok.
 */
import { fmtCount, fmtCountCase, fmtInt } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { mod } from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const miejsc = (n: number): string => fmtCount(n, 'miejsce', 'miejsca', 'miejsc');
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
export const obiegow = (n: number): string => fmtCount(n, 'pełny obieg', 'pełne obiegi', 'pełnych obiegów');
export const skokow = (n: number): string => fmtCount(n, 'skok', 'skoki', 'skoków');
export const klatek = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
export const krokow = (n: number): string => fmtCount(n, 'krok', 'kroki', 'kroków');
/** „po 4 skokach”, „po 1 skoku”. */
export const poSkokach = (n: number): string => `po ${fmtCountCase(n, 'skoku', 'skokach')}`;

// ───────────────────────────── kamery ─────────────────────────────

export function flatCam(area: PixelArea, viewWidth: number, cy = 0): CameraSpec {
  return { mode: 'ortho', position: [0, cy, 30], target: [0, cy, 0], viewHeight: (viewWidth * area.H) / area.W, viewWidth };
}
export const VIEW_W = 24;
export const CAM_STEPS = flatCam(SCENE_AREA.kroki, VIEW_W);
export const CAM_SANDBOX = flatCam(SCENE_AREA.piaskownica, VIEW_W);
export const CAM_TRAP = flatCam(SCENE_AREA.pulapki, VIEW_W);
export const CAM_TASK = flatCam(SCENE_AREA.zadania, VIEW_W);

export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, ...extra });

// ───────────────────────────── tarcza ─────────────────────────────

export interface DialGeo {
  c: [number, number];
  /** Promień koła klocków. */
  R: number;
  /** Bok klocka przy zegarze 16 (mniejszy przy gęstszym zegarze). */
  block: number;
}

export const DIAL: DialGeo = { c: [-5.6, 3.4], R: 4.4, block: 0.95 };

/** Kąt miejsca p na zegarze m: 0 u góry, dalej zgodnie z ruchem wskazówek. */
export const slotAngle = (p: number, m: number): number => Math.PI / 2 - (2 * Math.PI * p) / m;
export function slotPos(g: DialGeo, p: number, m: number, r: number, z = 0): Vec3 {
  const a = slotAngle(p, m);
  return [g.c[0] + r * Math.cos(a), g.c[1] + r * Math.sin(a), z];
}

export type SlotKind = 'pusty' | 'odwiedzony' | 'powtorka' | 'biezacy';
const SLOT_COLOR: Record<SlotKind, Color> = { pusty: 'muted', odwiedzony: 'blue', powtorka: 'orange', biezacy: 'accent' };

export interface Arc {
  key: string;
  from: number;
  to: number;
  color: Color;
  opacity?: number;
}

export interface DialLook {
  m: number;
  kind(p: number): SlotKind;
  /** Napis w środku klocka (np. numer próbki w buforze). */
  inner?(p: number): string | null;
  /** Położenie wskazówki (może być ułamkowe w animacji); null — bez wskazówki. */
  hand: number | null;
  arcs: Arc[];
  /** Opis klocka po najechaniu. */
  info?(p: number): string;
}

/** Co który numer podpisać, żeby podpisy na obwodzie się nie stykały. */
export const labelEvery = (m: number): number => (m <= 32 ? 1 : 2);

const ARC_POINTS = 13;

/** Łuk-strzałka z miejsca `from` do `to`: krzywa wygięta do środka tarczy i grot przy końcu. */
function arcSeries(g: DialGeo, m: number, a: Arc, r: number): LineSeries[] {
  const P = slotPos(g, a.from, m, r, 0.1);
  const Q = slotPos(g, a.to, m, r, 0.1);
  const pull = 0.45;
  const K: Vec3 = [g.c[0] + ((P[0] + Q[0]) / 2 - g.c[0]) * pull, g.c[1] + ((P[1] + Q[1]) / 2 - g.c[1]) * pull, 0.1];
  const at = (t: number): Vec3 => [
    (1 - t) * (1 - t) * P[0] + 2 * (1 - t) * t * K[0] + t * t * Q[0],
    (1 - t) * (1 - t) * P[1] + 2 * (1 - t) * t * K[1] + t * t * Q[1],
    0.1,
  ];
  const pts = Array.from({ length: ARC_POINTS }, (_, i) => at(i / (ARC_POINTS - 1)));
  const B = at(0.8);
  const dx = Q[0] - B[0];
  const dy = Q[1] - B[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const h = 0.38;
  const wing = (s: number): Vec3 => [Q[0] - h * (ux * Math.cos(0.45) - s * uy * Math.sin(0.45)), Q[1] - h * (uy * Math.cos(0.45) + s * ux * Math.sin(0.45)), 0.1];
  const tags = ['luki'];
  return [
    { key: a.key, points: pts, color: a.color, width: 2.5, opacity: a.opacity ?? 1, tags },
    { key: `${a.key}-g`, points: [wing(1), Q, wing(-1)], color: a.color, width: 2.5, opacity: a.opacity ?? 1, tags },
  ];
}

/** Aktory tarczy: klocki 'tarcza', podpisy 'tarcza-numery', linie 'tarcza-linie' (wskazówka i łuki). */
export function dialActors(look: DialLook, g: DialGeo = DIAL, opacity = 1): ActorSpec[] {
  const { m } = look;
  const size = Math.min(g.block, ((2 * Math.PI * g.R) / m) * 0.62);
  const every = labelEvery(m);
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (let p = 0; p < m; p++) {
    const k = look.kind(p);
    blocks.push({ key: `s${p}`, pos: slotPos(g, p, m, g.R), size: [size, size, 0.2], color: SLOT_COLOR[k], opacity, tags: ['tarcza', k], info: look.info?.(p) ?? `miejsce ${fmtInt(p)}` });
    if (p % every === 0) labels.push(label(`n${p}`, slotPos(g, p, m, g.R + 1.15, 0.3), fmtInt(p), { style: 'muted', opacity, tags: ['tarcza'] }));
    const inner = look.inner?.(p);
    if (inner) labels.push(label(`i${p}`, slotPos(g, p, m, g.R, 0.3), inner, { opacity, tags: ['tarcza', k] }));
  }
  const series: LineSeries[] = [];
  for (const a of look.arcs) if (mod(a.to - a.from, m) !== 0) series.push(...arcSeries(g, m, { ...a, opacity: (a.opacity ?? 1) * opacity }, g.R - 0.75));
  if (look.hand !== null) {
    series.push({ key: 'wskazowka', points: [[g.c[0], g.c[1], 0.15], slotPos(g, look.hand, m, g.R - 1.05, 0.15)], color: 'ink', width: 3.5, opacity, tags: ['wskazowka'] });
  }
  return [
    { kind: 'blocks', id: 'tarcza', shape: 'box', items: blocks },
    { kind: 'lines', id: 'tarcza-linie', series },
    { kind: 'labels', id: 'tarcza-numery', items: labels },
  ];
}

/** Rodzaje klocków dla ciągu miejsc: odwiedzone niebieskie, pierwsza powtórka pomarańczowa, nieodwiedzone wygaszone. */
export function walkKinds(path: readonly number[], m: number): (p: number) => SlotKind {
  const seen = new Set<number>();
  let repeat: number | null = null;
  for (const x of path) {
    if (seen.has(x) && repeat === null) repeat = x;
    seen.add(x);
  }
  return (p) => (p === repeat ? 'powtorka' : seen.has(mod(p, m)) ? 'odwiedzony' : 'pusty');
}

/** Łuki ciągu: ostatnie `current` przeskoków w kolorze `accent`, wcześniejsze niebieskie. */
export function walkArcs(path: readonly number[], current: number, prefix = 'a'): Arc[] {
  const n = path.length - 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => ({ key: `${prefix}${i}`, from: path[i], to: path[i + 1], color: (i >= n - current ? 'accent' : 'blue') as Color }));
}

// ───────────────────────────── duża tarcza (2^32) ─────────────────────────────

export const BIG = { c: [-2.0, 3.4] as [number, number], R: 4.6 };

export interface BigDialLook {
  word: number;
  start: number;
  /** Koniec (wartość po zawinięciu); null — bez drugiej wskazówki. */
  end: number | null;
  /** Ile wartości przeszła wskazówka od startu (łuk), może przekraczać zegar. */
  travelled: number;
  startText: string;
  endText: string;
  zeroText: string;
}

const bigPos = (frac: number, r: number, z = 0.1): Vec3 => {
  const a = Math.PI / 2 - 2 * Math.PI * frac;
  return [BIG.c[0] + r * Math.cos(a), BIG.c[1] + r * Math.sin(a), z];
};

/** Aktory dużej tarczy: linie 'duza-linie' i podpisy 'duza-podpisy'. */
export function bigDialActors(look: BigDialLook, opacity = 1): ActorSpec[] {
  const { word } = look;
  const circle: Vec3[] = Array.from({ length: 73 }, (_, i) => bigPos(i / 72, BIG.R, 0));
  const f0 = look.start / word;
  const arcPts: Vec3[] = Array.from({ length: 41 }, (_, i) => bigPos(f0 + ((look.travelled / word) * i) / 40, BIG.R + 0.3));
  const endFrac = mod(look.start + look.travelled, word) / word;
  const series: LineSeries[] = [
    { key: 'kolo', points: circle, color: 'muted', width: 2, opacity },
    { key: 'zero', points: [bigPos(0, BIG.R - 0.4), bigPos(0, BIG.R + 0.6)], color: 'orange', width: 3, opacity, tags: ['zero'] },
    { key: 'luk', points: arcPts, color: 'accent', width: 4, opacity, tags: ['luk'] },
    { key: 'start', points: [[BIG.c[0], BIG.c[1], 0.15], bigPos(f0, BIG.R - 0.6, 0.15)], color: 'blue', width: 3.5, opacity, tags: ['start'] },
    { key: 'koniec', points: [[BIG.c[0], BIG.c[1], 0.15], bigPos(endFrac, BIG.R - 0.6, 0.15)], color: 'accent', width: 3.5, opacity: look.end === null ? 0 : opacity, tags: ['koniec'] },
  ];
  const side = (frac: number): 'left' | 'right' => (mod(frac, 1) < 0.5 ? 'left' : 'right');
  const labels: LabelItem[] = [
    label('zero', bigPos(0, BIG.R + 1.25, 0.3), look.zeroText, { style: 'normal', color: 'orange', opacity, tags: ['zero'] }),
    label('start', bigPos(f0 - 0.04, BIG.R + 0.45, 0.3), look.startText, { anchor: side(f0 - 0.04), color: 'blue', opacity, tags: ['start'] }),
  ];
  if (look.end !== null) labels.push(label('koniec', bigPos(endFrac + 0.04, BIG.R + 0.45, 0.3), look.endText, { anchor: side(endFrac + 0.04), color: 'accent', opacity, tags: ['koniec'] }));
  return [
    { kind: 'lines', id: 'duza-linie', series },
    { kind: 'labels', id: 'duza-podpisy', items: labels },
  ];
}

// ───────────────────────────── pasek liczb ─────────────────────────────

export const BAR = { x0: -9.2, x1: 9.2, y: -6.6 };

export interface BarMarker {
  key: string;
  v: number;
  text: string;
  color: Color;
  /** Rząd podpisu nad osią (0 najniżej). */
  row?: number;
}

export interface BarSpan {
  key: string;
  from: number;
  to: number;
  color: Color;
}

export interface BarLook {
  lo: number;
  hi: number;
  ticks: Array<{ v: number; label?: string }>;
  markers: BarMarker[];
  spans: BarSpan[];
  title: string;
}

/** Okno paska: trzy obiegi zegara m, w których mieści się v (od zera, jeśli się da). */
export function barWindow(v: number, m: number, laps = 3): { lo: number; hi: number } {
  const k0 = Math.max(0, Math.ceil(v / m) - laps);
  return { lo: k0 * m, hi: (k0 + laps) * m };
}

/** Kreski co jeden obieg (z podpisem) i co ćwierć obiegu (bez podpisu). */
export function lapTicks(lo: number, hi: number, m: number): BarLook['ticks'] {
  const out: BarLook['ticks'] = [];
  const minor = m % 4 === 0 ? m / 4 : m;
  for (let v = lo; v <= hi + 1e-9; v += minor) out.push(mod(v - lo, m) === 0 ? { v, label: fmtInt(v) } : { v });
  return out;
}

/** Aktory paska: oś 'pasek-os', znaczniki 'pasek-znaczniki', odcinki 'pasek-linie', podpisy 'pasek-podpisy'. */
export function barActors(look: BarLook, opacity = 1): ActorSpec[] {
  const X = (v: number): number => BAR.x0 + ((v - look.lo) / (look.hi - look.lo)) * (BAR.x1 - BAR.x0);
  const ticks: AxisTick[] = look.ticks.map((t) => ({ t: (t.v - look.lo) / (look.hi - look.lo), ...(t.label ? { label: t.label } : {}) }));
  const blocks: BlockItem[] = look.markers.map((mk) => ({ key: mk.key, pos: [X(mk.v), BAR.y + 0.3, 0.1], size: 0.42, color: mk.color, opacity, tags: ['pasek', mk.key] }));
  const labels: LabelItem[] = look.markers.map((mk) => label(mk.key, [X(mk.v), BAR.y + 0.95 + (mk.row ?? 0) * 0.8, 0.3], mk.text, { color: mk.color, opacity, tags: ['pasek', mk.key] }));
  const series: LineSeries[] = look.spans.map((s) => ({ key: s.key, points: [[X(s.from), BAR.y + 0.12, 0.05], [X(s.to), BAR.y + 0.12, 0.05]], color: s.color, width: 6, opacity, tags: ['pasek', s.key] }));
  return [
    { kind: 'axis', id: 'pasek-os', from: [BAR.x0, BAR.y, 0], to: [BAR.x1, BAR.y, 0], ticks, title: look.title, opacity },
    { kind: 'lines', id: 'pasek-linie', series },
    { kind: 'blocks', id: 'pasek-znaczniki', shape: 'sphere', items: blocks },
    { kind: 'labels', id: 'pasek-podpisy', items: labels },
  ];
}

/** Wygaszenie gotowych aktorów (przenikanie w klatkach animacji). */
export function fadeActors(actors: ActorSpec[], p: number): ActorSpec[] {
  if (p >= 1) return actors;
  return actors.map((a): ActorSpec => {
    switch (a.kind) {
      case 'blocks':
        return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * p })) };
      case 'labels':
        return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * p })) };
      case 'lines':
        return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * p })) };
      case 'axis':
        return { ...a, opacity: (a.opacity ?? 1) * p };
      case 'plane':
        return { ...a, opacity: (a.opacity ?? 1) * p };
    }
  });
}
