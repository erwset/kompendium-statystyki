/**
 * Lekcja 1.6 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Na płasko (kamera ortograficzna): z lewej pomiary (słupki w szeregu, przy setkach pomiarów — pasek kropek),
 * oś pionowa to czas klatki w ms. Z prawej wykres pudełkowy na tej samej osi: półprzezroczysty niebieski
 * prostokąt od p25 do p75, przerywana kreska mediany, wąsy (linie ciągłe), płotki (cienkie przerywane linie),
 * pomarańczowe kropki poza płotkami. Podpisy miar w kolumnie po prawej, rozsuwane w pionie.
 * Pod wykresem opcjonalne poziome osie „wynik z” / „odporny wynik z” z pasem progu i kropkami pomiarów.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { SCENE_AREA, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { Rules } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const pomiarow = (n: number): string => fmtCount(n, 'pomiar', 'pomiary', 'pomiarów');
/** Dopełniacz: „z 1 pomiaru”, „z 20 pomiarów”. */
export const pomiarowGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiaru' : 'pomiarów'}`;
/** Miejscownik: „przy 1 pomiarze”, „przy 20 pomiarach”. */
export const pomiarowLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiarze' : 'pomiarach'}`;
/** Liczba bez zbędnych zer (dane i kwartyle mają najwyżej cztery miejsca). */
export const num = (x: number, d = 4): string => fmtNum(x, d);
export const ms = (x: number, d = 4): string => `${fmtNum(x, d)} ms`;
/** Dokładnie d miejsc (liczby stojące obok siebie). */
export const fx = (x: number, d = 2): string => fmtFixed(x, d);

// ───────────────────────────── układ ─────────────────────────────

export interface Frame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface View {
  cam: CameraSpec;
  /** Wykres pomiarów (z lewej); pudełko stoi na tej samej osi pionowej, na prawo od niego. */
  frame: Frame;
  /** Środek i szerokość pudełka. */
  boxX: number;
  boxW: number;
  /** Lewy brzeg kolumny podpisów miar. */
  labelX: number;
  /** Poziome osie wyników z: wysokości (najwyżej dwie). */
  rows: number[];
  /** Zakres osi wyników z w poziomie. */
  zx0: number;
  zx1: number;
  /** Przesunięcie tytułu w prawo (żeby nie wchodził na tytuł osi pionowej). */
  titleDx: number;
  area: PixelArea;
}

const cam = (cy: number, viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [0, cy, 30], target: [0, cy, 0], viewHeight, viewWidth: 22 });

/** Kroki (ok. 684 × 631 px): wykres u góry, jedna oś wyników z pod nim. */
export const STEPS_VIEW: View = { cam: cam(0, 20.3), frame: { x0: -8, x1: 1.6, y0: -2.9, y1: 7.6 }, boxX: 3.4, boxW: 1.5, labelX: 5, rows: [-7.9], zx0: -8, zx1: 9.6, titleDx: 0, area: SCENE_AREA.kroki };
/** Piaskownica: dwie osie (wynik z i odporny wynik z). */
export const SANDBOX_VIEW: View = { cam: cam(0, 20.3), frame: { x0: -8, x1: 1.6, y0: -1.1, y1: 7.6 }, boxX: 3.4, boxW: 1.5, labelX: 5, rows: [-4.7, -8.0], zx0: -8, zx1: 9.6, titleDx: 0, area: SCENE_AREA.piaskownica };
/** Pułapki (ok. 667 × 450 px): sam wykres. */
export const TRAP_VIEW: View = { cam: cam(0, 14.84), frame: { x0: -8, x1: 1.6, y0: -5.6, y1: 5.2 }, boxX: 3.4, boxW: 1.5, labelX: 5, rows: [], zx0: -8, zx1: 9.6, titleDx: 1.6, area: SCENE_AREA.pulapki };
/** Zadania (ok. 624 × 470 px): wykres i jedna oś wyników z. */
export const TASK_VIEW: View = { cam: cam(0, 16.6), frame: { x0: -8, x1: 1.6, y0: -1.6, y1: 5.6 }, boxX: 3.4, boxW: 1.5, labelX: 5, rows: [-6], zx0: -8, zx1: 9.6, titleDx: 0, area: SCENE_AREA.zadania };

/** Oś czasu klatki: 0–50 ms (liniowa) albo 10–50 ms (logarytmiczna); wyżej, gdy dane sięgają dalej. */
export const Y_MAX = 50;
export const LOG_MIN = 10;
export const yMaxFor = (values: readonly number[]): number => Math.max(Y_MAX, 10 * Math.ceil(Math.max(...values) / 10));

export interface YScale {
  max: number;
  log: boolean;
  at(v: number): number;
}

export function yScale(f: Frame, max: number, log: boolean): YScale {
  const lo = log ? Math.log(LOG_MIN) : 0;
  const hi = log ? Math.log(max) : max;
  return { max, log, at: (v) => f.y0 + (((log ? Math.log(Math.max(v, LOG_MIN)) : v) - lo) / (hi - lo)) * (f.y1 - f.y0) };
}

const LOG_TICKS = [10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100];

function yAxis(f: Frame, ys: YScale, gridTo: number): AxisSpec {
  const ticks: AxisTick[] = ys.log
    ? LOG_TICKS.filter((v) => v <= ys.max).map((v) => ({ t: (ys.at(v) - f.y0) / (f.y1 - f.y0), label: fmtInt(v) }))
    : axisTicks([0, ys.max], 5, (v) => fmtInt(v));
  return {
    kind: 'axis',
    id: 'os-y',
    from: [f.x0, f.y0, 0],
    to: [f.x0, f.y1, 0],
    ticks,
    title: ys.log ? 'czas klatki (ms, log)' : 'czas klatki (ms)',
    tickDir: [-1, 0, 0],
    grid: { dir: [1, 0, 0], length: gridTo - f.x0 },
  };
}

// ───────────────────────────── podpisy rozsuwane w pionie ─────────────────────────────

/** Rozsuwa podpisy w pionie (kolejność zostaje, ściśnięta grupa rozsuwa się wokół swojego środka). */
export function spreadY(ys: readonly number[], gap: number): number[] {
  const idx = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const pos = idx.map((o) => o.y);
  for (let k = 1; k < pos.length; k++) pos[k] = Math.max(pos[k], pos[k - 1] + gap);
  let start = 0;
  for (let k = 1; k <= pos.length; k++) {
    if (k === pos.length || pos[k] - pos[k - 1] > gap + 1e-9) {
      const want = idx.slice(start, k).reduce((s, o) => s + o.y, 0) / (k - start);
      const have = pos.slice(start, k).reduce((s, y) => s + y, 0) / (k - start);
      const lowLimit = start > 0 ? pos[start - 1] + gap : -Infinity;
      const sh = Math.max(Math.min(0, want - have), lowLimit - pos[start]);
      for (let j = start; j < k; j++) pos[j] += sh;
      start = k;
    }
  }
  const out = new Array<number>(ys.length);
  idx.forEach((o, k) => (out[o.i] = pos[k]));
  return out;
}

const LABEL_GAP_PX = 20;

// ───────────────────────────── obraz ─────────────────────────────

/** Etap budowy pudełka: 0 — same pomiary, 1 — pudełko i mediana, 2 — płotki i wąsy, 3 — wskazani poza płotkami. */
export type Stage = 0 | 1 | 2 | 3;

export interface ZRow {
  title: string;
  scores: ArrayLike<number>;
  thr: number;
  domain: [number, number];
  /** Ile największych pomiarów podpisać przy kropkach (wartość i wynik). */
  labelTop: number;
}

export interface SceneData {
  values: readonly number[];
  /** Stała tożsamość pomiaru (klucz klocka i kropek). */
  keys: readonly string[];
  /** Miejsce na osi poziomej (od 1); null — pasek kropek bez osi poziomej. */
  places: readonly number[] | null;
  xTitle?: string;
  rules: Rules | null;
  stage: Stage;
  log: boolean;
  yMax: number;
  rows: ZRow[];
  title: string;
  caption: string;
  overlays?: OverlaySpec[];
  /** Podpisy wartości przy kropkach poza płotkami (tylko przy kilku pomiarach). */
  outlierLabels?: boolean;
}

/** Rozrzut w pasku kropek: stała sekwencja (złoty podział), bez losowania. */
const jitter = (i: number): number => ((i * 0.6180339887) % 1) - 0.5;

/** Kolejne podpisane kreski osi wyników z. */
function zTicks(domain: [number, number]): AxisTick[] {
  const [a, b] = domain;
  const step = b - a > 14 ? 4 : 2;
  const out: AxisTick[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push({ t: (v - a) / (b - a), label: fmtInt(v) });
  return out;
}

export function zDomain(scores: ArrayLike<number>): [number, number] {
  let m = 0;
  for (let i = 0; i < scores.length; i++) m = Math.max(m, Math.abs(scores[i]));
  return [-4, Math.max(8, 2 * Math.ceil((m + 0.5) / 2))];
}

export function boxScene(v: View, d: SceneData): SceneSpec {
  const f = v.frame;
  const ys = yScale(f, d.yMax, d.log);
  const n = d.values.length;
  const r = d.rules;
  const bars: BlockItem[] = [];
  const dots: BlockItem[] = [];
  const flagged = (i: number): boolean => d.stage >= 3 && !!r && r.byIqr[i];
  if (d.places) {
    const slot = (f.x1 - f.x0) / n;
    const base = d.log ? ys.at(LOG_MIN) : f.y0;
    d.values.forEach((val, i) => {
      const h = Math.max(0.02, ys.at(val) - base);
      bars.push({
        key: d.keys[i],
        pos: [f.x0 + (d.places![i] - 0.5) * slot, base + h / 2, 0],
        size: [slot * 0.8, h, 0.2],
        color: flagged(i) ? 'orange' : 'blue',
        tags: ['pomiary', flagged(i) ? 'poza' : 'wewnatrz'],
        info: `pomiar ${fmtInt(i + 1)}: ${ms(val, 1)}`,
      });
    });
  } else {
    const big = n > 200;
    d.values.forEach((val, i) => {
      dots.push({
        key: d.keys[i],
        pos: [(f.x0 + f.x1) / 2 + jitter(i) * (f.x1 - f.x0) * 0.9, ys.at(Math.min(val, d.yMax)), 0],
        size: big ? 0.13 : 0.22,
        color: flagged(i) ? 'orange' : 'blue',
        opacity: big ? 0.65 : 1,
        tags: ['pomiary', flagged(i) ? 'poza' : 'wewnatrz'],
        info: `pomiar ${fmtInt(i + 1)}: ${ms(val, 1)}`,
      });
    });
  }

  // pudełko, mediana, wąsy, płotki
  const boxItems: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const outDots: BlockItem[] = [];
  const marks: Array<{ key: string; y: number; text: string; tags: string[]; color?: Color }> = [];
  const bx0 = v.boxX - v.boxW / 2;
  const bx1 = v.boxX + v.boxW / 2;
  const hl = (key: string, y: number, x0: number, x1: number, o: Partial<LineSeries> = {}): LineSeries => ({
    key,
    points: [
      [x0, y, 0.3],
      [x1, y, 0.3],
    ],
    color: 'ink',
    width: 2,
    tags: [key],
    ...o,
  });
  if (r && d.stage >= 1) {
    const y1 = ys.at(r.q1);
    const y3 = ys.at(r.q3);
    boxItems.push({ key: 'pudelko', pos: [v.boxX, (y1 + y3) / 2, 0], size: [v.boxW, Math.max(0.02, y3 - y1), 0.05], color: 'blue', opacity: 0.3, tags: ['pudelko'], info: `pudełko: od ${ms(r.q1)} do ${ms(r.q3)}` });
    lines.push(hl('brzeg-d', y1, bx0, bx1, { width: 1.5, tags: ['pudelko'] }), hl('brzeg-g', y3, bx0, bx1, { width: 1.5, tags: ['pudelko'] }), hl('mediana', ys.at(r.med), bx0, bx1, { dashed: true, width: 2.5 }));
    marks.push(
      { key: 'p75', y: y3, text: `p75 ${fx(r.q3)}`, tags: ['pudelko'] },
      { key: 'mediana', y: ys.at(r.med), text: `mediana ${fx(r.med)}`, tags: ['mediana'] },
      { key: 'p25', y: y1, text: `p25 ${fx(r.q1)}`, tags: ['pudelko'] },
    );
    if (d.stage >= 2) {
      const cap = v.boxW * 0.3;
      const whisk = (key: string, from: number, to: number): LineSeries[] => [
        { key, points: [[v.boxX, from, 0.3], [v.boxX, to, 0.3]] as Vec3[], color: 'ink', width: 2, tags: ['was'] },
        hl(`${key}-koniec`, to, v.boxX - cap, v.boxX + cap, { tags: ['was'] }),
      ];
      lines.push(...whisk('was-g', y3, ys.at(r.whiskHi)), ...whisk('was-d', y1, ys.at(r.whiskLo)));
      const fl = (key: string, val: number): LineSeries => hl(key, ys.at(val), bx0 - 0.5, bx1 + 0.4, { dashed: true, width: 1, tags: ['plotek'] });
      const visible = (val: number): boolean => (d.log ? val >= LOG_MIN : val >= 0) && val <= d.yMax;
      if (visible(r.fenceHi)) {
        lines.push(fl('plotek-g', r.fenceHi));
        marks.push({ key: 'plotek-g', y: ys.at(r.fenceHi), text: `płotek ${num(r.fenceHi, d.log ? 1 : 2)}`, tags: ['plotek'] });
      }
      if (visible(r.fenceLo)) {
        lines.push(fl('plotek-d', r.fenceLo));
        marks.push({ key: 'plotek-d', y: ys.at(r.fenceLo), text: `płotek ${num(r.fenceLo, d.log ? 1 : 2)}`, tags: ['plotek'] });
      }
      marks.push({ key: 'was-g', y: ys.at(r.whiskHi), text: `wąs ${num(r.whiskHi, 1)}`, tags: ['was'] }, { key: 'was-d', y: ys.at(r.whiskLo), text: `wąs ${num(r.whiskLo, 1)}`, tags: ['was'] });
    }
    if (d.stage >= 3) {
      const idx = d.values.map((_, i) => i).filter((i) => r.byIqr[i]);
      idx.forEach((i, k) => {
        const val = d.values[i];
        outDots.push({
          key: `o-${d.keys[i]}`,
          pos: [v.boxX + (idx.length > 8 ? jitter(k) * v.boxW * 0.9 : 0), ys.at(Math.min(val, d.yMax)), 0.4],
          size: idx.length > 8 ? 0.16 : 0.3,
          color: 'orange',
          tags: ['poza'],
          info: `poza płotkami: ${ms(val, 1)}`,
        });
        if (d.outlierLabels) marks.push({ key: `o-${d.keys[i]}`, y: ys.at(val), text: ms(val, 1), tags: ['poza'], color: 'orange' });
      });
    }
  }
  const placed = spreadY(
    marks.map((m) => m.y),
    LABEL_GAP_PX * unitsPerPixel(v.cam, v.area),
  );
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [(f.x0 + v.zx1) / 2 + v.titleDx, f.y1 + 1.3, 0], text: d.title, style: 'title', keepLit: true },
    ...marks.map((m, i): LabelItem => ({ key: `m-${m.key}`, pos: [v.labelX, placed[i], 0.3], text: m.text, anchor: 'left', tags: m.tags, ...(m.color ? { color: m.color } : {}) })),
  ];

  // osie wyników z
  const zActors: ActorSpec[] = [];
  const zDots: BlockItem[] = [];
  const bands: BlockItem[] = [];
  d.rows.forEach((row, k) => {
    const y = v.rows[k];
    const [a, b] = row.domain;
    const xz = (z: number): number => v.zx0 + ((Math.min(Math.max(z, a), b) - a) / (b - a)) * (v.zx1 - v.zx0);
    zActors.push({ kind: 'axis', id: `os-z${k}`, from: [v.zx0, y, 0], to: [v.zx1, y, 0], ticks: zTicks(row.domain), title: row.title });
    const band = (key: string, from: number, to: number): void => {
      if (to <= from) return;
      bands.push({ key, pos: [(xz(from) + xz(to)) / 2, y + 0.42, -0.1], size: [xz(to) - xz(from), 0.84, 0.05], color: 'orangeSoft', opacity: 0.4, tags: ['prog'], info: `próg: ${num(row.thr)}` });
    };
    band(`pas-${k}-p`, row.thr, b);
    band(`pas-${k}-l`, a, -row.thr);
    const many = row.scores.length > 60;
    for (let i = 0; i < row.scores.length; i++) {
      const z = row.scores[i];
      const over = Math.abs(z) > row.thr;
      zDots.push({
        key: `z${k}-${d.keys[i]}`,
        pos: [xz(z), y + 0.42 + (many ? jitter(i) * 0.6 : 0), 0.2],
        size: many ? 0.12 : 0.28,
        color: over ? 'orange' : 'blue',
        opacity: many ? 0.65 : 1,
        tags: [over ? 'ponad-prog' : 'pod-progiem'],
        info: `${ms(d.values[i], 1)}: ${fx(z)}`,
      });
    }
    const top = d.values
      .map((val, i) => ({ val, i }))
      .sort((p, q) => q.val - p.val || q.i - p.i)
      .slice(0, row.labelTop);
    top.forEach((o, j) => {
      labels.push({ key: `zl${k}-${d.keys[o.i]}`, pos: [xz(row.scores[o.i]), y + 1.05 + 0.62 * (row.labelTop - 1 - j), 0.3], text: `${ms(o.val, 1)}: ${fx(row.scores[o.i])}`, style: 'muted', tags: [Math.abs(row.scores[o.i]) > row.thr ? 'ponad-prog' : 'pod-progiem'] });
    });
  });

  const actors: ActorSpec[] = [yAxis(f, ys, bx1 + 0.4)];
  if (d.places) {
    const ticks: AxisTick[] = [1, 5, 10, 15, 20, 25].filter((k) => k <= n).map((k) => ({ t: (k - 0.5) / n, label: fmtInt(k) }));
    actors.push({ kind: 'axis', id: 'os-x', from: [f.x0, f.y0, 0], to: [f.x1, f.y0, 0], ticks, title: d.xTitle ?? 'miejsce w szeregu' });
  }
  actors.push(
    { kind: 'blocks', id: 'pomiary', shape: 'box', items: bars },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'blocks', id: 'pudelko', shape: 'box', items: boxItems },
    { kind: 'blocks', id: 'zsuw', shape: 'box', items: [] },
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'blocks', id: 'odstajace', shape: 'sphere', items: outDots },
    ...zActors,
    { kind: 'blocks', id: 'pasy', shape: 'box', items: bands },
    { kind: 'blocks', id: 'kropki-z', shape: 'sphere', items: zDots },
    { kind: 'labels', id: 'podpisy', items: labels },
  );
  return { camera: v.cam, actors, caption: d.caption, ...(d.overlays ? { overlays: d.overlays } : {}) };
}

/** Środek słupka na miejscu `place` (od 1) — do animacji zsuwania. */
export const barX = (v: View, n: number, place: number): number => v.frame.x0 + ((place - 0.5) * (v.frame.x1 - v.frame.x0)) / n;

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

/** Obraz pośredni między `a` i `b` w chwili p: wspólne klocki, linie i podpisy jadą, reszta gaśnie albo się pojawia. */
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
