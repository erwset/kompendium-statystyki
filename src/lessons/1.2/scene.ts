/**
 * Lekcja 1.2 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Wykres słupkowy na płasko (kamera ortograficzna): klocek = pomiar, wysokość = czas klatki (oś pionowa w ms),
 * oś pozioma = numer pomiaru w kolejności zapisu albo miejsce w szeregu. Miary pozycyjne (mediana, kwartyle,
 * percentyle) to poziome przerywane linie `ink` z podpisem po prawej stronie wykresu; podpisy rozsuwane są
 * w pionie, żeby nie nachodziły na siebie. Interpolację pokazuje „drabinka” między dwoma sąsiednimi słupkami.
 * Widok powtórzeń: dwie chmury kropek (mediany i wysoki percentyl), pas środkowych 90% i linia prawdy.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import { SCENE_AREA, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, LiveFormula, SceneSpec, Vec3 } from '../../engine/types';
import { BAND, band, type Clouds, type Reading } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const pomiarow = (n: number): string => fmtCount(n, 'pomiar', 'pomiary', 'pomiarów');
/** Dopełniacz: „z 1 pomiaru”, „z 50 pomiarów”. */
export const pomiarowGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiaru' : 'pomiarów'}`;
/** Miejscownik: „przy 1 pomiarze”, „przy 50 pomiarach”. */
export const pomiarowLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiarze' : 'pomiarach'}`;
export const powtorzen = (n: number): string => fmtCount(n, 'powtórzenie', 'powtórzenia', 'powtórzeń');
/** Milisekundy: „16,5 ms” (do trzech miejsc, bez zbędnych zer: dane z 0,1 ms × ułamek miejsca z 0,01 dają najwyżej trzy). */
export const ms = (x: number, d = 3): string => `${d === 1 ? fmtFixed(x, 1) : fmtNum(x, d)} ms`;
/** „p90”, „p25”. */
export const pName = (p: number): string => `p${fmtInt(p)}`;
/** Porządkowy numer miejsca: „18.”. */
export const ord = (k: number): string => `${fmtInt(k)}.`;
/** Liczba z dokładnie d miejscami albo bez przecinka, gdy jest całkowita i d = 0. */
export const fx = (x: number, d: number): string => fmtFixed(x, d);

// ───────────────────────────── rama wykresu i kamery ─────────────────────────────

export interface Frame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface Chart extends Frame {
  /** Liczba miejsc na osi poziomej (słupków). */
  slots: number;
  /** Górny koniec osi pionowej (ms). */
  yMax: number;
}

export interface View {
  cam: CameraSpec;
  frame: Frame;
  area: PixelArea;
}

const cam = (cy: number, viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [0, cy, 30], target: [0, cy, 0], viewHeight, viewWidth: 22 });

/** Kroki i piaskownica (ok. 684 × 631 px). */
export const STEPS_VIEW: View = { cam: cam(0, 20.3), frame: { x0: -8, x1: 6.7, y0: -7.6, y1: 7 }, area: SCENE_AREA.kroki };
/** Pułapki (ok. 667 × 450 px). */
export const TRAP_VIEW: View = { cam: cam(0, 14.84), frame: { x0: -8, x1: 6.7, y0: -5, y1: 4.8 }, area: SCENE_AREA.pulapki };
/** Zadania (ok. 624 × 470 px). */
export const TASK_VIEW: View = { cam: cam(0, 16.6), frame: { x0: -8, x1: 6.7, y0: -5.6, y1: 5.2 }, area: SCENE_AREA.zadania };

/** Domyślny górny koniec osi czasu klatki i krok zaokrąglania przy większych wartościach. */
export const Y_MAX = 45;
export const yMaxFor = (values: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > m) m = values[i];
  return Math.max(Y_MAX, 5 * Math.ceil(m / 5));
};

export const chartOf = (frame: Frame, slots: number, yMax: number): Chart => ({ ...frame, slots, yMax });
/** Środek słupka na miejscu `place` (od 1; może być ułamkowe). */
export const xOf = (c: Chart, place: number): number => c.x0 + ((place - 0.5) * (c.x1 - c.x0)) / c.slots;
export const yOf = (c: Chart, v: number): number => c.y0 + (v / c.yMax) * (c.y1 - c.y0);
const slotW = (c: Chart): number => (c.x1 - c.x0) / c.slots;

// ───────────────────────────── słupki ─────────────────────────────

export interface BarSpec {
  key: string;
  /** Miejsce na osi poziomej (od 1). */
  place: number;
  value: number;
  color: Color;
  tags: string[];
  info: string;
  opacity?: number;
}

export function barItems(c: Chart, bars: readonly BarSpec[]): BlockItem[] {
  const w = slotW(c) * 0.8;
  return bars.map((b) => {
    const h = Math.max(0.02, yOf(c, b.value) - c.y0);
    return { key: b.key, pos: [xOf(c, b.place), c.y0 + h / 2, 0], size: [w, h, 0.2], color: b.color, tags: b.tags, info: b.info, ...(b.opacity !== undefined ? { opacity: b.opacity } : {}) };
  });
}

/** Podpisane miejsca osi poziomej: do 20 słupków każde, więcej — 1 i okrągłe wartości. */
export function placeTicks(slots: number): number[] {
  if (slots <= 20) return Array.from({ length: slots }, (_, i) => i + 1);
  const t = niceTicks(0, slots, 5).filter((v) => v >= 1 && v <= slots);
  return t[0] === 1 ? t : [1, ...t];
}

export function axes(c: Chart, xTitle: string | null, opts: { yTitle?: string; sparse?: boolean } = {}): AxisSpec[] {
  const yAxis: AxisSpec = {
    kind: 'axis',
    id: 'os-y',
    from: [c.x0, c.y0, 0],
    to: [c.x0, c.y1, 0],
    ticks: axisTicks([0, c.yMax], 5, (v) => fmtInt(v)),
    title: opts.yTitle ?? 'czas klatki (ms)',
    tickDir: [-1, 0, 0],
    grid: { dir: [1, 0, 0], length: c.x1 - c.x0 },
  };
  if (xTitle === null) return [yAxis];
  const places = opts.sparse && c.slots <= 20 ? placeTicks(c.slots).filter((k) => k === 1 || k % 5 === 0) : placeTicks(c.slots);
  const ticks: AxisTick[] = places.map((k) => ({ t: (k - 0.5) / c.slots, label: fmtInt(k) }));
  return [yAxis, { kind: 'axis', id: 'os-x', from: [c.x0, c.y0, 0], to: [c.x1, c.y0, 0], ticks, title: xTitle }];
}

// ───────────────────────────── linie miar i podpisy ─────────────────────────────

export interface Mark {
  key: string;
  value: number;
  label: string;
  color?: Color;
  dashed?: boolean;
  tags?: string[];
  width?: number;
}

/**
 * Rozsuwa podpisy w pionie: każdy chce stać na wysokości `y`, sąsiednie muszą być co najmniej `gap` od siebie.
 * Kolejność zostaje; grupa ściśniętych podpisów rozsuwa się wokół swojego środka.
 */
export function spreadY(ys: readonly number[], gap: number): number[] {
  const idx = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  // proste rozsuwanie w górę, potem cofnięcie całych grup o połowę nadmiaru
  const pos = idx.map((o) => o.y);
  for (let k = 1; k < pos.length; k++) pos[k] = Math.max(pos[k], pos[k - 1] + gap);
  let start = 0;
  for (let k = 1; k <= pos.length; k++) {
    if (k === pos.length || pos[k] - pos[k - 1] > gap + 1e-9) {
      const want = idx.slice(start, k).reduce((s, o) => s + o.y, 0) / (k - start);
      const have = pos.slice(start, k).reduce((s, y) => s + y, 0) / (k - start);
      const shift = Math.min(0, want - have);
      const lowLimit = start > 0 ? pos[start - 1] + gap : -Infinity;
      const sh = Math.max(shift, lowLimit - pos[start]);
      for (let j = start; j < k; j++) pos[j] += sh;
      start = k;
    }
  }
  const out = new Array<number>(ys.length);
  idx.forEach((o, k) => (out[o.i] = pos[k]));
  return out;
}

/** Wysokość podpisu stylu 'normal' w pikselach z zapasem. */
const LABEL_GAP_PX = 20;

/** Linie miar (aktor 'miary') i ich podpisy po prawej stronie wykresu. */
export function markActors(c: Chart, v: View, marks: readonly Mark[]): { lines: LineSeries[]; labels: LabelItem[] } {
  const ys = marks.map((m) => yOf(c, m.value));
  const placed = spreadY(ys, LABEL_GAP_PX * unitsPerPixel(v.cam, v.area));
  const lines: LineSeries[] = marks.map((m, i) => ({
    key: m.key,
    points: [
      [c.x0, ys[i], 0.3],
      [c.x1, ys[i], 0.3],
    ],
    color: m.color ?? 'ink',
    width: m.width ?? 2,
    dashed: m.dashed ?? true,
    tags: m.tags ?? [m.key],
  }));
  const labels: LabelItem[] = marks.map((m, i) => ({
    key: `miara-${m.key}`,
    pos: [c.x1 + 0.15, placed[i], 0.3],
    text: m.label,
    anchor: 'left',
    color: m.color ?? 'ink',
    tags: m.tags ?? [m.key],
  }));
  return { lines, labels };
}

/** Szacowana szerokość podpisu (w jednostkach sceny) — do wyboru strony. */
export const labelWidth = (v: View, text: string, charPx = 6.6): number => (text.length * charPx + 10) * unitsPerPixel(v.cam, v.area);

/**
 * „Drabinka” interpolacji między słupkami na miejscach L i L + 1: pionowy odcinek od wartości L do wartości L + 1,
 * szczeble na obu końcach i kropka na wysokości wyniku (ułamek drogi). Podpis „0,1 z 10 ms” obok.
 */
export function ladder(c: Chart, v: View, r: Reading, key = 'drabinka'): { lines: LineSeries[]; dots: BlockItem[]; labels: LabelItem[] } {
  if (!Number.isFinite(r.value) || r.frac === 0 || r.hi === r.lo) return { lines: [], dots: [], labels: [] };
  const x = xOf(c, r.left + 0.5);
  const a = yOf(c, r.lo);
  const b = yOf(c, r.hi);
  const y = yOf(c, r.value);
  const rung = slotW(c) * 0.45;
  const lines: LineSeries[] = [
    {
      key: `${key}-pion`,
      points: [
        [x, a, 0.4],
        [x, b, 0.4],
      ],
      color: 'ink',
      width: 2,
      tags: ['drabinka'],
    },
    ...[a, b].map((yy, i) => ({
      key: `${key}-szczebel-${i}`,
      points: [
        [x - rung, yy, 0.4],
        [x + rung, yy, 0.4],
      ] as Vec3[],
      color: 'ink' as Color,
      width: 2,
      tags: ['drabinka'],
    })),
  ];
  const dots: BlockItem[] = [{ key: `${key}-wynik`, pos: [x, y, 0.5], size: Math.max(0.16, rung * 0.9), color: 'accent', tags: ['wynik'], info: `wynik: ${ms(r.value)}` }];
  const text = `${fmtNum(r.frac, 2)} z ${ms(r.hi - r.lo)}`;
  const leftRoom = x - c.x0 > labelWidth(v, text) + 0.3;
  const labels: LabelItem[] = [
    { key: `${key}-podpis`, pos: [leftRoom ? x - 0.25 : x + 0.25, (a + b) / 2, 0.5], text, style: 'muted', anchor: leftRoom ? 'right' : 'left', tags: ['drabinka'] },
  ];
  return { lines, dots, labels };
}

/** Tytuł nad wykresem. */
export const titleLabel = (c: Chart, text: string): LabelItem => ({ key: 'tytul', pos: [(c.x0 + c.x1) / 2 + 0.8, c.y1 + 1.75, 0], text, style: 'title', keepLit: true });

// ───────────────────────────── chmury powtórzeń ─────────────────────────────

export interface CloudOptions {
  /** Ile kropek każdej chmury pokazać (animacja). */
  shown: number;
  /** Krycie pasów, linii prawdy i ich podpisów (animacja). */
  extras: number;
  /** Nazwa wysokiego percentyla („p99”). */
  highName: string;
  truthMed: number;
  truthHigh: number;
}

/** Kolumny chmur w ramie wykresu: mediany z lewej, wysoki percentyl z prawej. */
function cloudColumns(c: Frame): [[number, number], [number, number]] {
  const w = c.x1 - c.x0;
  return [
    [c.x0 + 0.12 * w, c.x0 + 0.4 * w],
    [c.x0 + 0.55 * w, c.x0 + 0.83 * w],
  ];
}

/** Rozrzut kropek w kolumnie: stała sekwencja (złoty podział), bez losowania. */
const jitter = (i: number): number => ((i * 0.6180339887) % 1) - 0.5;

export function cloudActors(c: Chart, cl: Clouds, o: CloudOptions): { actors: ActorSpec[]; labels: LabelItem[] } {
  const cols = cloudColumns(c);
  const series = [
    { key: 'med', values: cl.medians, color: 'blue' as Color, soft: 'blueSoft' as Color, truth: o.truthMed, name: 'mediany' },
    { key: 'wys', values: cl.highs, color: 'orange' as Color, soft: 'orangeSoft' as Color, truth: o.truthHigh, name: o.highName },
  ];
  const dots: BlockItem[] = [];
  const bands: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  series.forEach((s, g) => {
    const [a, b] = cols[g];
    const cx = (a + b) / 2;
    const w = b - a;
    const k = Math.min(s.values.length, o.shown);
    for (let r = 0; r < k; r++) {
      const v = s.values[r];
      if (!Number.isFinite(v)) continue;
      dots.push({ key: `${s.key}-${r}`, pos: [cx + jitter(r) * w * 0.9, yOf(c, Math.min(v, c.yMax)), 0.2], size: 0.17, color: s.color, tags: [s.key], info: `powtórzenie ${fmtInt(r + 1)}: ${s.name} ${ms(v)}` });
    }
    const bd = band(s.values);
    const ok = Number.isFinite(bd.lo) && Number.isFinite(bd.hi);
    if (ok) {
      const y0 = yOf(c, bd.lo);
      const y1 = yOf(c, Math.min(bd.hi, c.yMax));
      bands.push({ key: `pas-${s.key}`, pos: [cx, (y0 + y1) / 2, -0.1], size: [w + 0.3, Math.max(0.02, y1 - y0), 0.05], color: s.soft, opacity: 0.45 * o.extras, tags: [`pas-${s.key}`], info: `środkowe ${fmtInt(BAND)}% wyników: od ${ms(bd.lo, 1)} do ${ms(bd.hi, 1)}` });
    }
    const yt = yOf(c, s.truth);
    lines.push({
      key: `prawda-${s.key}`,
      points: [
        [a - 0.2, yt, 0.3],
        [b + 0.2, yt, 0.3],
      ],
      color: 'muted',
      width: 2,
      dashed: true,
      opacity: o.extras,
      tags: ['prawda'],
    });
    labels.push(
      { key: `kol-${s.key}`, pos: [cx, c.y0 - 0.5, 0], text: s.name, style: 'title', tags: [s.key], keepLit: true },
      { key: `pas-${s.key}`, pos: [cx, c.y0 - 1.2, 0], text: ok ? `${fmtInt(BAND)}% wyników: ${fmtFixed(bd.lo, 1)}–${ms(bd.hi, 1)}` : 'brak wyników', style: 'muted', opacity: o.extras, tags: [`pas-${s.key}`] },
      { key: `prawda-${s.key}`, pos: [b + 0.3, yt, 0.3], text: `prawda ${ms(s.truth, 1)}`, style: 'muted', anchor: 'left', opacity: o.extras, tags: ['prawda'] },
    );
  });
  return {
    actors: [
      { kind: 'blocks', id: 'pasy', shape: 'box', items: bands },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
      { kind: 'lines', id: 'prawda', series: lines },
    ],
    labels,
  };
}

const fterm = (label: string, value: number, digits: number, tag?: string): FormulaTerm => ({ label, value, text: fmtNum(value, digits), ...(tag ? { tag } : {}) });

/**
 * Szerokości pasów obu chmur (z końców pokazanych na ekranie) i — gdy `withRatio` — ich iloraz.
 * Krok 8 pokazuje same szerokości: iloraz to odpowiedź na zadanie 5, więc pojawia się dopiero w jego scenie.
 */
export function bandFormulas(cl: Clouds, withRatio = true): LiveFormula[] {
  const bm = band(cl.medians);
  const bh = band(cl.highs);
  if (!Number.isFinite(bh.width) || !Number.isFinite(bm.width)) return [];
  const out: LiveFormula[] = [
    { result: fterm(`szerokość pasa median (${pomiarow(cl.n)})`, bm.width, 1, 'pas-med'), expr: [fterm('górny koniec', bm.hi, 1, 'pas-med'), '−', fterm('dolny koniec', bm.lo, 1, 'pas-med')] },
    { result: fterm(`szerokość pasa ${pName(cl.p)} (${pomiarow(cl.n)})`, bh.width, 1, 'pas-wys'), expr: [fterm('górny koniec', bh.hi, 1, 'pas-wys'), '−', fterm('dolny koniec', bh.lo, 1, 'pas-wys')] },
  ];
  if (withRatio && bm.width > 0) {
    out.push({
      result: fterm(`ile razy szerszy pas ${pName(cl.p)}`, bh.width / bm.width, 1),
      expr: [fterm(`szerokość pasa ${pName(cl.p)}`, bh.width, 1, 'pas-wys'), '/', fterm('szerokość pasa median', bm.width, 1, 'pas-med')],
    });
  }
  return out;
}

/** Cały obraz chmur powtórzeń: oś czasu klatki, kropki, pasy, linie prawdy, tytuł. */
export function cloudsScene(v: View, cl: Clouds, o: { shown?: number; extras?: number; truthMed: number; truthHigh: number }): SceneSpec {
  const chart = chartOf(v.frame, 1, yMaxFor(cl.highs));
  const c = cloudActors(chart, cl, { shown: o.shown ?? cl.medians.length, extras: o.extras ?? 1, highName: pName(cl.p), truthMed: o.truthMed, truthHigh: o.truthHigh });
  const reps = cl.medians.length;
  return {
    camera: v.cam,
    actors: [
      ...axes(chart, null),
      ...c.actors,
      { kind: 'labels', id: 'podpisy', items: [titleLabel(chart, `${fmtInt(reps)} ${plural(reps, 'losowanie', 'losowania', 'losowań')} po ${pomiarow(cl.n)}: mediana i ${pName(cl.p)}`), ...c.labels] },
    ],
    caption: `Każda kropka to wynik jednego losowania ${pomiarowGen(cl.n)}. Kolorowy pas: środkowe ${fmtInt(BAND)}% kropek. Przerywana linia: prawda z generatora.`,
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
      return { ...a, opacity: (a.opacity ?? 1) * k };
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

/**
 * Obraz pośredni między `a` i `b` w chwili p: wspólne klocki i podpisy jadą (mixBlocks, mixLabels), linie o tych
 * samych kluczach przesuwają się, reszta gaśnie albo się pojawia. Kamera, podpis sceny i panele — z `b`.
 */
export function crossfade(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const fromMap = new Map(a.actors.map((x) => [x.id, x]));
  const actors: ActorSpec[] = [];
  const seen = new Set<string>();
  for (const y of b.actors) {
    const x = fromMap.get(y.id);
    seen.add(y.id);
    if (!x || x.kind !== y.kind) actors.push(fadeActor(y, p));
    else if (x.kind === 'blocks' && y.kind === 'blocks') actors.push({ ...y, items: mixBlocks(x.items, y.items, p) });
    else if (x.kind === 'labels' && y.kind === 'labels') actors.push({ ...y, items: mixLabels(x.items, y.items, p) });
    else if (x.kind === 'lines' && y.kind === 'lines') actors.push({ ...y, series: mixLines(x.series, y.series, p) });
    else actors.push(p < 0.5 ? x : y);
  }
  for (const x of a.actors) if (!seen.has(x.id)) actors.push(fadeActor(x, 1 - p));
  return { ...b, actors };
}

/** Pamięć podręczna obrazów stanów (animacje liczą view raz na stan, nie w każdej klatce). */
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

export const scaleLin = linearScale;
