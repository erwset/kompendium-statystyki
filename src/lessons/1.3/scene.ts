/**
 * Lekcja 1.3 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna): pozioma oś czasu ładowania (s). Gracze to klocki stojące na osi; równe
 * (albo przy rozciągniętej osi — bardzo bliskie) wartości piętrzą się. Zamiast klocków może stać histogram
 * (koszyki 0,5 s). Miary:
 *   - średnie (zwykła, ucinana, winsoryzowana) — trójkąt w kolorze `accent` pod osią, podpis niżej,
 *   - miary pozycyjne (mediana, p90) — przerywana pionowa linia `ink` nad osią, podpis nad nią.
 * Podpisy stoją w stałych rzędach (nad i pod wykresem), przesunięte tak, żeby nie wychodziły poza kadr.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtInt, fmtNum } from '../../engine/format';
import { SCENE_AREA, frameBounds, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { BIN_S } from './model';

// ───────────────────────────── liczby i odmiana ─────────────────────────────

/** Sekundy: „3,75 s” (do d miejsc, bez zbędnych zer). */
export const sek = (x: number, d = 2): string => `${fmtNum(x, d)} s`;
export const graczy = (n: number): string => fmtCount(n, 'gracz', 'graczy', 'graczy');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Dopełniacz: „z 1 sesji”, „z 1 000 sesji”. */
export const sesjiGen = (n: number): string => `${fmtInt(n)} sesji`;
/** Miejscownik: „przy 1 sesji”, „przy 1 000 sesjach”. */
export const sesjiLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'sesji' : 'sesjach'}`;
/** Procent z dwóch liczb całkowitych, bez miejsc po przecinku. */
export const pctOf = (a: number, b: number): string => (b > 0 ? `${fmtInt((100 * a) / b)}%` : '0%');

// ───────────────────────────── układ ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  area: PixelArea;
  x0: number;
  x1: number;
  /** Wysokość osi (na niej stoją klocki i słupki). */
  axisY: number;
  /** Wysokość obszaru słupków histogramu. */
  plotH: number;
  titleY: number;
  /** Rzędy podpisów nad wykresem (miary pozycyjne) i pod osią (średnie). */
  upRows: number[];
  downRows: number[];
}

const cam = (viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight, viewWidth: 22 });

export const STEPS_LAYOUT: Layout = { cam: cam(20.3), area: SCENE_AREA.kroki, x0: -9, x1: 9, axisY: 1, plotH: 5, titleY: 8.7, upRows: [6.75, 7.5], downRows: [-1.6, -2.3, -3] };
export const TRAP_LAYOUT: Layout = { cam: cam(14.84), area: SCENE_AREA.pulapki, x0: -9, x1: 9, axisY: -1.2, plotH: 4.3, titleY: 5.9, upRows: [3.85, 4.6], downRows: [-3.8, -4.5, -5.2] };
export const TASK_LAYOUT: Layout = { cam: cam(16.6), area: SCENE_AREA.zadania, x0: -9, x1: 9, axisY: -1.4, plotH: 4.6, titleY: 6.6, upRows: [3.95, 4.7], downRows: [-4, -4.7] };

export const xOf = (L: Layout, v: number, D: number): number => L.x0 + (Math.min(Math.max(v, 0), D) / D) * (L.x1 - L.x0);

/** Pozioma oś czasu ładowania 0…D sekund. */
export function timeAxis(L: Layout, D: number, opacity = 1): AxisSpec {
  return { kind: 'axis', id: 'os-czasu', from: [L.x0, L.axisY, 0], to: [L.x1, L.axisY, 0], ticks: axisTicks([0, D], 7, (v) => fmtInt(v)), title: 'czas ładowania (s)', opacity };
}

export const titleLabel = (L: Layout, text: string): LabelItem => ({ key: 'tytul', pos: [0, L.titleY, 0], text, style: 'title', keepLit: true });

// ───────────────────────────── klocki-gracze ─────────────────────────────

export interface Brick {
  key: string;
  value: number;
  color: Color;
  tags: string[];
  info: string;
  opacity?: number;
  /** Przy równych wartościach: mniejsze stoi niżej (potem numer w kolejności zapisu). */
  order?: number;
}

export const BRICK = 0.5;

/** Klocki na osi: wartości bliższe niż szerokość klocka piętrzą się w jednym stosie. */
export function brickItems(L: Layout, bricks: readonly Brick[], D: number): BlockItem[] {
  const idx = bricks.map((b, i) => ({ b, i })).sort((p, q) => p.b.value - q.b.value || (p.b.order ?? 0) - (q.b.order ?? 0) || p.i - q.i);
  const out: BlockItem[] = [];
  let stackX = -Infinity;
  let level = 0;
  for (const { b } of idx) {
    const x = xOf(L, b.value, D);
    if (x - stackX < BRICK * 0.98) level += 1;
    else {
      stackX = x;
      level = 0;
    }
    out.push({ key: b.key, pos: [stackX, L.axisY + BRICK / 2 + 0.02 + level * BRICK * 1.04, 0], size: [BRICK * 0.92, BRICK * 0.98, 0.3], color: b.color, tags: b.tags, info: b.info, ...(b.opacity !== undefined ? { opacity: b.opacity } : {}) });
  }
  return out;
}

// ───────────────────────────── histogram ─────────────────────────────

export interface Hist {
  counts: number[];
  /** Sesje dłuższe niż koniec osi. */
  over: number;
}

export function histCounts(values: ArrayLike<number>, D: number, bin: number = BIN_S): Hist {
  const bins = Math.round(D / bin);
  const counts = new Array<number>(bins).fill(0);
  let over = 0;
  for (let i = 0; i < values.length; i++) {
    const k = Math.floor(values[i] / bin + 1e-9);
    if (k >= bins) over += 1;
    else counts[Math.max(0, k)] += 1;
  }
  return { counts, over };
}

/** Górny koniec skali słupków: okrągła liczba nie mniejsza niż najwyższy słupek. */
export function countMax(max: number): number {
  const t = niceTicks(0, Math.max(1, max), 4);
  return Math.max(1, t[t.length - 1] < max ? t[t.length - 1] + (t[1] - t[0]) : t[t.length - 1]);
}

export interface Segment {
  /** Liczba w każdym koszyku. */
  counts: number[];
  color: Color;
  opacity?: number;
  tag: string;
  name: string;
}

/** Słupki histogramu: kilka warstw (segmentów) postawionych jedna na drugiej w każdym koszyku. */
export function histItems(L: Layout, segs: readonly Segment[], D: number, yMax: number, bin: number = BIN_S): BlockItem[] {
  const bins = segs[0]?.counts.length ?? 0;
  const w = ((L.x1 - L.x0) * bin) / D;
  const out: BlockItem[] = [];
  for (let k = 0; k < bins; k++) {
    let base = 0;
    segs.forEach((s, j) => {
      const c = s.counts[k];
      if (c <= 0) return;
      const h = (c / yMax) * L.plotH;
      const y0 = L.axisY + (base / yMax) * L.plotH;
      base += c;
      out.push({
        key: `b${k}-${j}`,
        pos: [L.x0 + (k + 0.5) * w, y0 + h / 2, 0],
        size: [w * 0.9, Math.max(0.02, h), 0.2],
        color: s.color,
        tags: [s.tag],
        info: `od ${fmtNum(k * bin, 1)} do ${fmtNum((k + 1) * bin, 1)} s: ${sesji(c)}${segs.length > 1 ? ` (${s.name})` : ''}`,
        ...(s.opacity !== undefined ? { opacity: s.opacity } : {}),
      });
    });
  }
  return out;
}

/** Podpis „poza osią” przy prawym końcu, gdy część sesji leży dalej niż koniec osi. */
export function overLabel(L: Layout, over: number, D: number): LabelItem[] {
  if (over <= 0) return [];
  return [{ key: 'poza', pos: [L.x1, L.axisY + L.plotH * 0.45, 0], text: `dłużej niż ${fmtInt(D)} s: ${sesji(over)}`, style: 'muted', anchor: 'right' }];
}

// ───────────────────────────── miary ─────────────────────────────

export interface Mark {
  key: string;
  value: number;
  text: string;
  row: number;
  color?: Color;
  tags?: string[];
  opacity?: number;
}

/** Szacowana połowa szerokości podpisu w jednostkach sceny. */
const halfWidth = (L: Layout, text: string, charPx: number): number => ((text.length * charPx + 10) / 2) * unitsPerPixel(L.cam, L.area);

function labelX(L: Layout, x: number, text: string, charPx: number): number {
  const fb = frameBounds(L.cam, L.area);
  const hw = halfWidth(L, text, charPx) + 0.1;
  return Math.min(Math.max(x, fb.left + hw), fb.right - hw);
}

/**
 * Miary na scenie: `ups` — przerywane pionowe linie nad osią (mediana, percentyl) z podpisami w rzędach nad
 * wykresem; `downs` — trójkąty pod osią (średnie) z podpisami w rzędach pod osią.
 */
export function markActors(L: Layout, D: number, ups: readonly Mark[], downs: readonly Mark[]): { lines: LineSeries[]; labels: LabelItem[] } {
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  for (const m of ups) {
    const x = xOf(L, m.value, D);
    const y = L.upRows[m.row];
    lines.push({
      key: `linia-${m.key}`,
      points: [
        [x, L.axisY, 0.4],
        [x, y - 0.4, 0.4],
      ],
      color: m.color ?? 'ink',
      width: 2,
      dashed: true,
      tags: m.tags ?? [m.key],
      ...(m.opacity !== undefined ? { opacity: m.opacity } : {}),
    });
    labels.push({ key: `podpis-${m.key}`, pos: [labelX(L, x, m.text, 7), y, 0.4], text: m.text, color: m.color ?? 'ink', tags: m.tags ?? [m.key], ...(m.opacity !== undefined ? { opacity: m.opacity } : {}) });
  }
  for (const m of downs) {
    const x = xOf(L, m.value, D);
    const apex = L.axisY - 1.2;
    const base = L.axisY - 1.95;
    const pts: Vec3[] = [
      [x, apex, 0.4],
      [x - 0.3, base, 0.4],
      [x + 0.3, base, 0.4],
      [x, apex, 0.4],
    ];
    lines.push({ key: `trojkat-${m.key}`, points: pts, color: m.color ?? 'accent', width: 3, tags: m.tags ?? [m.key], ...(m.opacity !== undefined ? { opacity: m.opacity } : {}) });
    labels.push({ key: `podpis-${m.key}`, pos: [labelX(L, x, m.text, 7), L.downRows[m.row], 0.4], text: m.text, color: m.color ?? 'accent', tags: m.tags ?? [m.key], ...(m.opacity !== undefined ? { opacity: m.opacity } : {}) });
  }
  return { lines, labels };
}

/** Cały obraz z aktorów w stałej kolejności (stałe id między krokami). */
export function compose(L: Layout, parts: { axis: AxisSpec; bricks: BlockItem[]; bars: BlockItem[]; lines: LineSeries[]; labels: LabelItem[]; caption: string; overlays?: SceneSpec['overlays'] }): SceneSpec {
  return {
    camera: L.cam,
    actors: [
      parts.axis,
      { kind: 'blocks', id: 'gracze', shape: 'box', items: parts.bricks },
      { kind: 'blocks', id: 'histogram', shape: 'box', items: parts.bars },
      { kind: 'lines', id: 'miary', series: parts.lines },
      { kind: 'labels', id: 'podpisy', items: parts.labels },
    ],
    ...(parts.overlays ? { overlays: parts.overlays } : {}),
    caption: parts.caption,
  };
}

// ───────────────────────────── przenikanie dwóch obrazów ─────────────────────────────

function fadeActor(a: ActorSpec, k: number): ActorSpec {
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
  const seen = new Set<string | number>();
  const out: LineSeries[] = [];
  for (const s of b) {
    const f = from.get(s.key);
    seen.add(s.key);
    if (f && f.points.length === s.points.length) out.push({ ...s, points: s.points.map((pt, i) => lerp3(f.points[i], pt, p)), opacity: lerp(f.opacity ?? 1, s.opacity ?? 1, p) });
    else out.push({ ...s, opacity: (s.opacity ?? 1) * p });
  }
  for (const s of a) if (!seen.has(s.key)) out.push({ ...s, opacity: (s.opacity ?? 1) * (1 - p) });
  return out;
}

/** Obraz pośredni: klocki, podpisy i linie o tych samych kluczach jadą; reszta gaśnie albo się pojawia. */
export function crossfade(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const fromMap = new Map(a.actors.map((x) => [x.id, x]));
  const seen = new Set<string>();
  const actors: ActorSpec[] = [];
  for (const y of b.actors) {
    const x = fromMap.get(y.id);
    seen.add(y.id);
    if (!x || x.kind !== y.kind) actors.push(fadeActor(y, p));
    else if (x.kind === 'blocks' && y.kind === 'blocks') actors.push({ ...y, items: mixBlocks(x.items, y.items, p) });
    else if (x.kind === 'labels' && y.kind === 'labels') actors.push({ ...y, items: mixLabels(x.items, y.items, p) });
    else if (x.kind === 'lines' && y.kind === 'lines') actors.push({ ...y, series: mixLines(x.series, y.series, p) });
    else if (x.kind === 'axis' && y.kind === 'axis') actors.push(p < 0.5 ? { ...x, opacity: 1 - 2 * p } : { ...y, opacity: 2 * p - 1 });
    else actors.push(p < 0.5 ? x : y);
  }
  for (const x of a.actors) if (!seen.has(x.id)) actors.push(fadeActor(x, 1 - p));
  return { ...b, actors };
}

/** Pamięć podręczna obrazów (animacje liczą view raz na stan, nie w każdej klatce). */
export function cachedView<S extends object, E>(fn: (s: S, env: E) => SceneSpec): (s: S, env: E) => SceneSpec {
  const memo = new WeakMap<S, { env: E; spec: SceneSpec }>();
  return (s, env) => {
    const hit = memo.get(s);
    if (hit && hit.env === env) return hit.spec;
    const spec = fn(s, env);
    memo.set(s, { env, spec });
    return spec;
  };
}
