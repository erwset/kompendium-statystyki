/**
 * Lekcja 1.8 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Dwa układy na płasko (kamera ortograficzna):
 *   - schodki: oś pozioma czas klatki (ms), pionowa „odsetek pomiarów ≤ x” 0…1; klocek-pomiar o szerokości
 *     0,6 ms i wysokości 1 / liczba pomiarów stoi w miejscu swojego stopnia, więc klocki same budują schodki;
 *     przed wspinaczką klocki leżą w rzędach pod osią (build 1.4 wyżej, build 1.5 niżej);
 *   - kwantyl–kwantyl: punkt = para pomiarów o tym samym miejscu w szeregu, przekątna `muted` (y = x).
 * Kolory: build 1.4 niebieski, build 1.5 pomarańczowy; progi i poziomy — przerywana `ink`; średnia — `accent`.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { countAtMost, truthCdf } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const pomiarow = (n: number): string => fmtCount(n, 'pomiar', 'pomiary', 'pomiarów');
/** Dopełniacz: „z 1 pomiaru”, „z 20 pomiarów”. */
export const pomiarowGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiaru' : 'pomiarów'}`;
/** Miejscownik: „przy 1 pomiarze”, „przy 20 pomiarach”. */
export const pomiarowLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiarze' : 'pomiarach'}`;
/** Milisekundy: „34 ms”, „22,7 ms” (do d miejsc, bez zbędnych zer). */
export const ms = (x: number, d = 2): string => `${fmtNum(x, d)} ms`;
/** Milisekundy z dokładnie d miejscami (liczby stojące obok siebie). */
export const msF = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
/** Odsetek jako ułamek z dwoma miejscami: „0,90”. */
export const frac2 = (x: number): string => fmtFixed(x, 2);
/** Odsetek w procentach: „10%”. */
export const pct = (x: number): string => fmtPct(x, 0);
/** Porządkowy numer miejsca: „19.”. */
export const ord = (k: number): string => `${fmtInt(k)}.`;
/** „p95” z poziomu 0,95. */
export const pName = (p: number): string => `p${fmtInt(Math.round(p * 100))}`;
/** Nazwa buildu: „build 1.4”. */
export const buildName = (v: string): string => `build ${v}`;
/** Dopełniacz: „buildu 1.4”. */
export const buildGen = (v: string): string => `buildu ${v}`;
/** Miejscownik: „w buildzie 1.4”. */
export const buildLoc = (v: string): string => `buildzie ${v}`;
/** Wielka litera na początku zdania. */
export const capFirst = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

// ───────────────────────────── kamery ─────────────────────────────

export interface View {
  cam: CameraSpec;
  area: PixelArea;
}

const cam = (viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight, viewWidth: 22 });

/** Kroki i piaskownica (ok. 684 × 631 px): widać y od −10,15 do 10,15. */
export const STEPS_VIEW: View = { cam: cam(20.3), area: SCENE_AREA.kroki };
/** Pułapki (ok. 667 × 450 px): y od −7,42 do 7,42. */
export const TRAP_VIEW: View = { cam: cam(14.84), area: SCENE_AREA.pulapki };
/** Zadania (ok. 624 × 470 px): y od −8,3 do 8,3. */
export const TASK_VIEW: View = { cam: cam(16.6), area: SCENE_AREA.zadania };

// ───────────────────────────── wykres ─────────────────────────────

/** Prostokąt wykresu w jednostkach sceny i zakresy osi w jednostkach danych. */
export interface Chart {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  dx: [number, number];
  dy: [number, number];
}

export const sx = (c: Chart, v: number): number => c.x0 + ((v - c.dx[0]) / (c.dx[1] - c.dx[0])) * (c.x1 - c.x0);
export const sy = (c: Chart, v: number): number => c.y0 + ((v - c.dy[0]) / (c.dy[1] - c.dy[0])) * (c.y1 - c.y0);
export const at = (c: Chart, x: number, y: number, z = 0): Vec3 => [sx(c, x), sy(c, y), z];

/** Zakres czasu klatki na osiach schodków. */
export const MS_DOMAIN: [number, number] = [10, 45];
/** Szerokość klocka-pomiaru w ms. */
export const BLOCK_MS = 0.6;

/** Schodki w krokach: wykres 10–45 ms × 0…1, pod nim dwa rzędy klocków. */
export const STAIRS: Chart = { x0: -7.6, x1: 8.2, y0: -2.2, y1: 6.4, dx: MS_DOMAIN, dy: [0, 1] };
/** Podstawy rzędów klocków pod osią (build 1.4 wyżej). */
export const ROW_Y: [number, number] = [-5.0, -7.3];
/** Wykres kwantyl–kwantyl w krokach: kwadrat 10–45 × 10–45 ms. */
export const QQ: Chart = { x0: -7.6, x1: 2.4, y0: -6.0, y1: 4.0, dx: MS_DOMAIN, dy: MS_DOMAIN };
/** Tytuł nad wykresem w krokach. */
export const TITLE_Y = 8.6;

export function yAxis(c: Chart, id: string, title: string, ticks: AxisSpec['ticks'], opacity = 1): AxisSpec {
  return { kind: 'axis', id, from: [c.x0, c.y0, 0], to: [c.x0, c.y1, 0], ticks, title, tickDir: [-1, 0, 0], grid: { dir: [1, 0, 0], length: c.x1 - c.x0 }, ...(opacity < 1 ? { opacity } : {}) };
}

export function xAxis(c: Chart, id: string, title: string, ticks: AxisSpec['ticks'], opacity = 1): AxisSpec {
  return { kind: 'axis', id, from: [c.x0, c.y0, 0], to: [c.x1, c.y0, 0], ticks, title, ...(opacity < 1 ? { opacity } : {}) };
}

export const msTicks = (d: [number, number], count = 7): AxisSpec['ticks'] => axisTicks(d, count, (v) => fmtInt(v));
export const shareTicks = (): AxisSpec['ticks'] => axisTicks([0, 1], 4, (v) => fmtFixed(v, 2));

/** Osie schodków (id 'os-x', 'os-y'). */
export function stairAxes(c: Chart, opacity = 1, xTitle = 'czas klatki (ms)', yTitle = 'odsetek pomiarów ≤ x'): AxisSpec[] {
  return [yAxis(c, 'os-y', yTitle, shareTicks(), opacity), xAxis(c, 'os-x', xTitle, msTicks(c.dx), opacity)];
}

// ───────────────────────────── klocki-pomiary ─────────────────────────────

export interface BlockStyle {
  /** Przedrostek kluczy klocków („a” dla 1.4, „b” dla 1.5). */
  key: string;
  color: Color;
  tag: string;
  name: string;
}

export const STYLE_14: BlockStyle = { key: 'a', color: 'blue', tag: 'b14', name: buildName('1.4') };
export const STYLE_15: BlockStyle = { key: 'b', color: 'orange', tag: 'b15', name: buildName('1.5') };

const blockW = (c: Chart): number => (BLOCK_MS / (c.dx[1] - c.dx[0])) * (c.x1 - c.x0);
const blockH = (c: Chart, n: number): number => (c.y1 - c.y0) / n;

/** Klocek k (od 0) posortowanego zbioru na swoim stopniu: od (k) / n do (k + 1) / n. */
export function stairPos(c: Chart, sorted: ArrayLike<number>, k: number, z = 0): Vec3 {
  return [sx(c, sorted[k]), sy(c, (k + 0.5) / sorted.length), z];
}

/** Klocek k w rzędzie pod osią: równe wartości stoją jeden na drugim. */
export function rowPos(c: Chart, sorted: ArrayLike<number>, k: number, base: number): Vec3 {
  let j = 0;
  while (k - j - 1 >= 0 && sorted[k - j - 1] === sorted[k]) j++;
  return [sx(c, sorted[k]), base + blockH(c, sorted.length) * (j + 0.5), 0];
}

export function blockItem(c: Chart, sorted: ArrayLike<number>, k: number, st: BlockStyle, pos: Vec3, opacity = 1): BlockItem {
  return {
    key: `${st.key}${k}`,
    pos,
    size: [blockW(c), blockH(c, sorted.length) * 0.92, 0.2],
    color: st.color,
    tags: [st.tag, `${st.tag}-m${k + 1}`],
    info: `${st.name}: ${ord(k + 1)} pomiar w szeregu, ${ms(sorted[k])}`,
    ...(opacity < 1 ? { opacity } : {}),
  };
}

/**
 * Schodki jako jedna linia: start na lewym końcu osi, dwa punkty na pomiar (przed skokiem i po nim), koniec na
 * prawym końcu. `climbed` (0…n, może być ułamkowe) — ile klocków już się wspięło: wyższe stopnie leżą na tej
 * samej wysokości (stała liczba punktów między klatkami animacji).
 */
export function stairLine(c: Chart, sorted: ArrayLike<number>, key: string, color: Color, tags: string[], climbed = sorted.length, z = 0.3, opacity = 1): LineSeries {
  const n = sorted.length;
  const lvl = (k: number): number => Math.min(k, climbed) / n;
  const pts: Vec3[] = [at(c, c.dx[0], 0, z)];
  for (let k = 0; k < n; k++) {
    const x = Math.min(c.dx[1], Math.max(c.dx[0], sorted[k]));
    pts.push(at(c, x, lvl(k), z), at(c, x, lvl(k + 1), z));
  }
  pts.push(at(c, c.dx[1], lvl(n), z));
  return { key, points: pts, color, width: 2.5, tags, ...(opacity < 1 ? { opacity } : {}) };
}

/** Schodki dużej próby jako łamana na siatce osi (`count` punktów) — przy 1000 pomiarów tyle wystarcza oku. */
export function gridStairLine(c: Chart, sorted: ArrayLike<number>, key: string, color: Color, tags: string[], count = 601, z = 0.3, opacity = 1, width = 2): LineSeries {
  const pts: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const x = c.dx[0] + ((c.dx[1] - c.dx[0]) * i) / (count - 1);
    pts.push(at(c, x, countAtMost(sorted, x) / sorted.length, z));
  }
  return { key, points: pts, color, width, tags, ...(opacity < 1 ? { opacity } : {}) };
}

/** Krzywa prawdy generatora (odsetek ≤ x w świecie), szara. */
export function truthLine(c: Chart, count = 141): LineSeries {
  const pts: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const x = c.dx[0] + ((c.dx[1] - c.dx[0]) * i) / (count - 1);
    pts.push(at(c, x, truthCdf(x), 0.25));
  }
  return { key: 'prawda', points: pts, color: 'muted', width: 3, tags: ['prawda'] };
}

/** Pionowy odcinek przerywany na wartości x (od dołu wykresu do poziomu `top` w jednostkach osi y). */
export function vLine(c: Chart, key: string, x: number, top: number = c.dy[1], color: Color = 'ink', tags: string[] = [key], bottom: number = c.dy[0]): LineSeries {
  return { key, points: [at(c, x, bottom, 0.4), at(c, x, top, 0.4)], color, width: 2, dashed: true, tags };
}

/** Poziomy odcinek przerywany na wysokości y (od lewego brzegu do x). */
export function hLine(c: Chart, key: string, y: number, right: number = c.dx[1], color: Color = 'ink', tags: string[] = [key], left: number = c.dx[0]): LineSeries {
  return { key, points: [at(c, left, y, 0.4), at(c, right, y, 0.4)], color, width: 2, dashed: true, tags };
}

/** Przekątna wykresu QQ (y = x) w zakresie wspólnym obu osi. */
export function diagonal(c: Chart, opacity = 1): LineSeries {
  const lo = Math.max(c.dx[0], c.dy[0]);
  const hi = Math.min(c.dx[1], c.dy[1]);
  return { key: 'przekatna', points: [at(c, lo, lo, 0.2), at(c, hi, hi, 0.2)], color: 'muted', width: 2.5, tags: ['przekatna'], ...(opacity < 1 ? { opacity } : {}) };
}

/** Podpis progu budżetu przy górze wykresu: z prawej strony linii, a przy prawym brzegu — z lewej. */
export function budgetLabel(c: Chart, x: number, text: string, opacity = 1): LabelItem {
  const right = sx(c, x) > c.x1 - (text.length * 7 + 14) / 31;
  return { key: 'prog-podpis', pos: [sx(c, x) + (right ? -0.12 : 0.12), c.y1 - 0.35, 0.5], text, anchor: right ? 'right' : 'left', tags: ['prog'], ...(opacity < 1 ? { opacity } : {}) };
}

/** Legenda w prawym dolnym rogu wykresu (pusty róg schodków). */
export function legend(c: Chart, items: Array<{ text: string; color: Color; tag: string }>, opacity = 1): LabelItem[] {
  return items.map((it, i) => ({
    key: `legenda-${it.tag}`,
    pos: [c.x1 - 0.2, c.y0 + 0.35 + 0.72 * (items.length - 1 - i), 0.5],
    text: it.text,
    anchor: 'right',
    color: it.color,
    tags: [it.tag],
    keepLit: true,
    ...(opacity < 1 ? { opacity } : {}),
  }));
}

export const titleLabel = (text: string, y = TITLE_Y, opacity = 1): LabelItem => ({ key: 'tytul', pos: [0.3, y, 0], text, style: 'title', keepLit: true, ...(opacity < 1 ? { opacity } : {}) });

/** Kropki wykresu QQ. */
export function qqDots(c: Chart, xs: ArrayLike<number>, ys: ArrayLike<number>, key: string, color: Color, size: number, info: (i: number) => string, tags: (i: number) => string[] = () => [key]): BlockItem[] {
  const out: BlockItem[] = [];
  for (let i = 0; i < xs.length; i++) {
    const y = Math.min(c.dy[1], Math.max(c.dy[0], ys[i]));
    const x = Math.min(c.dx[1], Math.max(c.dx[0], xs[i]));
    out.push({ key: `${key}${i}`, pos: at(c, x, y, 0.3), size, color, tags: tags(i), info: info(i) });
  }
  return out;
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
  const out: LineSeries[] = [];
  const seen = new Set<string | number>();
  for (const s of b) {
    const f = from.get(s.key);
    seen.add(s.key);
    if (f && f.points.length === s.points.length) out.push({ ...s, points: s.points.map((pt, i) => lerp3(f.points[i], pt, p)), opacity: lerp(f.opacity ?? 1, s.opacity ?? 1, p) });
    else out.push({ ...s, opacity: (s.opacity ?? 1) * p });
  }
  for (const s of a) if (!seen.has(s.key)) out.push({ ...s, opacity: (s.opacity ?? 1) * (1 - p) });
  return out;
}

/** Obraz pośredni: wspólne klocki, podpisy i linie jadą, reszta gaśnie albo się pojawia. Kamera i podpis — z `b`. */
export function crossfade(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const fromMap = new Map(a.actors.map((x) => [x.id, x]));
  const actors: ActorSpec[] = [];
  const seen = new Set<string>();
  for (const y of b.actors) {
    const x = fromMap.get(y.id);
    seen.add(y.id);
    if (!x || x.kind !== y.kind) actors.push(fadeActor(y, y.kind === 'axis' ? Math.max(0, 2 * p - 1) : p));
    else if (x.kind === 'blocks' && y.kind === 'blocks') actors.push({ ...y, items: mixBlocks(x.items, y.items, p) });
    else if (x.kind === 'labels' && y.kind === 'labels') actors.push({ ...y, items: mixLabels(x.items, y.items, p) });
    else if (x.kind === 'lines' && y.kind === 'lines') actors.push({ ...y, series: mixLines(x.series, y.series, p) });
    else if (x.kind === 'axis' && y.kind === 'axis') actors.push(p < 0.5 ? fadeActor(x, 1 - 2 * p) : fadeActor(y, 2 * p - 1));
    else actors.push(p < 0.5 ? x : y);
  }
  for (const x of a.actors) if (!seen.has(x.id)) actors.push(fadeActor(x, x.kind === 'axis' ? Math.max(0, 1 - 2 * p) : 1 - p));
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
