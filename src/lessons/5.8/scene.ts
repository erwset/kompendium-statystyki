/**
 * Lekcja 5.8 — sceny. Krok i piaskownica: Stacja z góry pod kątem (persp), smugi próbek sesji na „piętrach”,
 * histogram powtórzeń w głębi sceny, tabela udziałów w rogu. Pułapki i zadania: wykresy płaskie (ortho).
 * Kolory: pomarańczowa kulka = próbka w Arenie, niebieska = poza Areną (wyjątek części 5, legenda na scenie).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, binCounts, logAxisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { ZONES } from '../../world';
import { P_ARENA, SHOWN_SESSIONS, type Study } from './model';

// ───────────────────────────── Stacja (3D) ─────────────────────────────

export const CAM_STATION: CameraSpec = { mode: 'persp', position: [1, 23, 27], target: [1, 2, -2.5], fov: 40, viewWidth: 28 };
const FLOOR_STEP = 0.3;
const floorY = (i: number, flat: boolean): number => (flat ? 0.12 : (i + 1) * FLOOR_STEP);

function stationActors(): ActorSpec[] {
  return [
    ...ZONES.map((z): ActorSpec => ({
      kind: 'plane', id: `strefa-${z.id}`, center: [z.center[0], 0, z.center[2]], size: [z.size[0], z.size[2]], normal: 'y',
      color: z.id === 'arena' ? 'accent' : 'floor', opacity: z.id === 'arena' ? 0.18 : 0.5, outline: true, tags: [z.id === 'arena' ? 'arena' : 'strefa'],
    })),
    { kind: 'labels', id: 'strefy', items: ZONES.map((z): LabelItem => ({
      key: z.id, pos: z.id === 'arena' ? [z.center[0] + 4, 0, z.center[2] + z.size[2] / 2 + 0.6] : z.id === 'tunel' ? [z.center[0] + 1.6, 0, z.center[2]] : [z.center[0], 0, z.center[2] + z.size[2] / 2 - 0.6],
      text: z.name, style: z.id === 'arena' ? 'title' : 'muted', color: z.id === 'arena' ? 'accent' : undefined, anchor: z.id === 'tunel' ? 'left' : 'center', tags: [z.id === 'arena' ? 'arena' : 'strefa'],
    })) },
  ];
}

export interface SamplesOpts {
  flat: boolean;
  /** Postęp pojawiania się sesji (0…1) — animacja kroku 1. */
  appear?: number;
}

/** Kulki próbek: sesja i na piętrze i (albo na podłodze po „spłaszcz”). */
export function sampleItems(study: Study, opts: SamplesOpts): BlockItem[] {
  const items: BlockItem[] = [];
  const n = study.shown.length;
  study.shown.forEach((s, i) => {
    let lift = 0;
    let op = 1;
    if (opts.appear !== undefined) {
      const p = Math.min(1, Math.max(0, (opts.appear * (n + 2) - i) / 3));
      if (p <= 0) return;
      lift = (1 - p) * 3;
      op = p;
    }
    const y = floorY(i, opts.flat) + lift;
    const pct = fmtPct(study.counts[i] / study.m, 1);
    s.flags.forEach((f, k) => {
      items.push({
        key: `p${i}-${k}`, pos: [s.xz[2 * k], y, s.xz[2 * k + 1]], size: 0.2, color: f ? 'orange' : 'blue', opacity: op,
        tags: [`s${i}`, f ? 'w-arenie' : 'poza'], info: `sesja ${i + 1}: ${pct} próbek w Arenie`,
      });
    });
  });
  return items;
}

/** Legenda w lewym górnym rogu kadru (nad histogramem w głębi sceny). */
function legend(): ActorSpec {
  return { kind: 'labels', id: 'legenda', items: [
    { key: 'a', pos: [-12, 10.6, HZ], text: '● pomarańczowa: próbka w Arenie', color: 'orange', anchor: 'left', tags: ['w-arenie'] },
    { key: 'b', pos: [-12, 9.3, HZ + 1.4], text: '● niebieska: próbka poza Areną', color: 'blue', anchor: 'left', tags: ['poza'] },
  ] };
}

// histogram powtórzeń w głębi sceny
const HZ = -13.5;
const HX0 = -10.5;
const HX1 = 2.5;
const H_MAX = 60;
const BINS = 30;
/** Wysokość histogramu: 200 powtórzeń w koszyku = 5 jednostek; wyższy koszyk zmniejsza skalę. */
const H_REF = 200;
const H_TALL = 5;
const hx = (pct: number): number => HX0 + (pct / H_MAX) * (HX1 - HX0);

export interface HistOpts {
  results: readonly number[];
  count?: number;
  /** Etykieta nad histogramem (np. typowy rozrzut). */
  label?: string;
  /** Pasy wokół wyniku: [środek, półszerokość, kolor] w procentach. */
  bands?: Array<{ id: string; center: number; half: number; color: 'accent' | 'blueSoft'; tag: string }>;
}

export function histogramActors(h: HistOpts): ActorSpec[] {
  const counts = binCounts(h.results, { min: 0, max: H_MAX, bins: BINS, count: h.count });
  const w = (HX1 - HX0) / BINS;
  const per = H_TALL / Math.max(H_REF, ...counts);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'hist-os', from: [HX0, 0, HZ], to: [HX1, 0, HZ], ticks: axisTicks([0, H_MAX], 6, (v) => `${fmtInt(v)}%`), title: 'wynik badania (udział w Arenie)', tickDir: [0, -1, 0] },
    { kind: 'blocks', id: 'hist', shape: 'box', items: counts.map((c, k) => {
      const ht = Math.max(0.001, c * per);
      return { key: `b${k}`, pos: [HX0 + (k + 0.5) * w, ht / 2, HZ], size: [w * 0.9, ht, 0.3], color: 'neutral', tags: ['hist'], info: `${fmtInt(2 * k)}–${fmtInt(2 * k + 2)}%: ${fmtInt(c)} powtórzeń` };
    }) },
    { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[hx(P_ARENA * 100), 0, HZ + 0.25], [hx(P_ARENA * 100), 5.2, HZ + 0.25]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] },
  ];
  for (const b of h.bands ?? []) {
    const x0 = hx(Math.max(0, b.center - b.half));
    const x1 = hx(Math.min(H_MAX, b.center + b.half));
    actors.push({ kind: 'plane', id: `pas-${b.id}`, center: [(x0 + x1) / 2, 2.6, HZ - 0.3], size: [Math.max(0.02, x1 - x0), 5.2], normal: 'z', color: b.color, opacity: 0.35, outline: true, tags: [b.tag] });
  }
  if (h.label) actors.push({ kind: 'labels', id: 'hist-podpis', items: [{ key: 'l', pos: [(HX0 + HX1) / 2, 6.2, HZ], text: h.label, style: 'value', anchor: 'center', tags: ['hist'] }] });
  return actors;
}

/** Tabela w rogu: udział próbek w Arenie dla pokazanych sesji (dwie kolumny po 10) i średnia wszystkich sesji. */
export function sessionsTable(study: Study, meanText: string): OverlaySpec {
  const n = Math.min(study.counts.length, SHOWN_SESSIONS);
  const half = Math.ceil(n / 2);
  const cell = (i: number): string => (i < n ? fmtPct(study.counts[i] / study.m, 1) : '');
  const rows: Array<{ header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> }> = Array.from({ length: half }, (_, r) => ({
    header: `${r + 1}`,
    cells: [{ text: cell(r), tag: `s${r}` }, { text: r + half < n ? `${r + half + 1}` : '' }, { text: cell(r + half), tag: r + half < n ? `s${r + half}` : undefined }],
  }));
  rows.push({ header: 'średnia', cells: [{ text: meanText, tag: 'srednia', strong: true }, { text: '' }, { text: '' }] });
  const title = study.counts.length > n ? `Udział w Arenie: pierwsze ${fmtInt(n)} z ${fmtInt(study.counts.length)} sesji` : 'Udział próbek sesji w Arenie';
  return { kind: 'table', id: 'sesje', title, columns: ['udział', 'sesja', 'udział'], rows, placement: 'corner' };
}

export interface StationOpts {
  study: Study | null;
  flat: boolean;
  appear?: number;
  hist?: HistOpts;
  table?: OverlaySpec;
  emphasize?: string[];
  caption: string;
}

export function stationScene(o: StationOpts): SceneSpec {
  const actors: ActorSpec[] = [...stationActors()];
  if (o.study) actors.push({ kind: 'blocks', id: 'probki', shape: 'sphere', items: sampleItems(o.study, { flat: o.flat, appear: o.appear }) });
  actors.push(legend());
  if (o.hist) actors.push(...histogramActors(o.hist));
  return { camera: CAM_STATION, actors, overlays: o.table ? [o.table] : undefined, emphasize: o.emphasize, caption: o.caption };
}

// ───────────────────────────── wykresy płaskie (pułapki, zadania) ─────────────────────────────

export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 15 };
const FX0 = -5.2;
const FX1 = 6.4;
const FY0 = -3.2;
const FH = 5.6;

/** Histogram płaski: wyniki powtórzeń (%), opcjonalny pas ±. */
export function flatHistogram(o: { values: readonly number[]; min: number; max: number; bins: number; title: string; tickFmt: (v: number) => string;
  band?: { center: number; half: number; color: 'accent' | 'blueSoft'; tag: string }; truth?: number; yMax: number; caption: string; label?: string }): SceneSpec {
  const counts = binCounts(o.values, { min: o.min, max: o.max, bins: o.bins });
  const w = (FX1 - FX0) / o.bins;
  const xOf = (v: number): number => FX0 + ((v - o.min) / (o.max - o.min)) * (FX1 - FX0);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [FX0, FY0, 0], to: [FX1, FY0, 0], ticks: axisTicks([o.min, o.max], 6, o.tickFmt), title: o.title, tickDir: [0, -1, 0] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: counts.map((c, k) => {
      const ht = Math.max(0.001, (c / o.yMax) * FH);
      return { key: `b${k}`, pos: [FX0 + (k + 0.5) * w, FY0 + ht / 2, 0], size: [w * 0.9, ht, 0.1], color: 'neutral', tags: ['hist'], info: `${fmtInt(c)} powtórzeń` };
    }) },
  ];
  if (o.band) {
    const x0 = xOf(Math.max(o.min, o.band.center - o.band.half));
    const x1 = xOf(Math.min(o.max, o.band.center + o.band.half));
    actors.push({ kind: 'plane', id: 'pas', center: [(x0 + x1) / 2, FY0 + FH / 2, -0.2], size: [Math.max(0.02, x1 - x0), FH], normal: 'z', color: o.band.color, opacity: 0.35, outline: true, tags: [o.band.tag] });
  }
  if (o.truth !== undefined) actors.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[xOf(o.truth), FY0, 0.2], [xOf(o.truth), FY0 + FH, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] });
  if (o.label) actors.push({ kind: 'labels', id: 'podpis', items: [{ key: 'l', pos: [(FX0 + FX1) / 2, FY0 + FH + 0.5, 0], text: o.label, style: 'value', anchor: 'center' }] });
  return { camera: CAM_FLAT, actors, caption: o.caption };
}

/** Krzywa efektywnej liczebności przy stałej liczbie sesji (pułapka 2): oś próbek w sesji logarytmiczna. */
export function effCurveScene(o: { curve: Array<[number, number]>; mark: [number, number]; limit: number; mMin: number; mMax: number; yMax: number; caption: string; markText: string; limitText: string }): SceneSpec {
  const lx = (m: number): number => FX0 + (Math.log10(m / o.mMin) / Math.log10(o.mMax / o.mMin)) * (FX1 - FX0);
  const ly = (e: number): number => FY0 + (e / o.yMax) * FH;
  const ticksY = axisTicks([0, o.yMax], 5, (v) => fmtInt(v));
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'axis', id: 'os-x', from: [FX0, FY0, 0], to: [FX1, FY0, 0], ticks: logAxisTicks([o.mMin, o.mMax], 5, (v) => fmtInt(v)), title: 'próbek w sesji (skala logarytmiczna)', tickDir: [0, -1, 0] },
      { kind: 'axis', id: 'os-y', from: [FX0, FY0, 0], to: [FX0, FY0 + FH, 0], ticks: ticksY, title: 'efektywna liczebność', tickDir: [-1, 0, 0] },
      { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: o.curve.map(([m, e]) => [lx(m), ly(e), 0] as Vec3), color: 'blue', width: 3, tags: ['krzywa'] }] },
      { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[FX0, ly(o.limit), 0.1], [FX1, ly(o.limit), 0.1]], color: 'ink', width: 2, dashed: true, tags: ['granica'] }] },
      { kind: 'blocks', id: 'punkt', shape: 'sphere', items: [{ key: 'm', pos: [lx(o.mark[0]), ly(o.mark[1]), 0.2], size: 0.32, color: 'accent', tags: ['punkt'] }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'g', pos: [FX1, ly(o.limit) + 0.45, 0.2], text: o.limitText, style: 'muted', anchor: 'right', tags: ['granica'] },
        { key: 'm', pos: [lx(o.mark[0]), ly(o.mark[1]) - 0.75, 0.2], text: o.markText, style: 'value', color: 'accent', anchor: 'center', tags: ['punkt'] },
      ] },
    ],
    caption: o.caption,
  };
}

/** Dwa paski względem celu (zadanie 3): wiersze wobec budżetu, efektywna liczebność wobec celu. */
export function barsScene(o: { rows: number; budget: number; eff: number; target: number; caption: string }): SceneSpec {
  const W = FX1 - FX0;
  const scaleMax = 2;
  const bar = (key: string, y: number, frac: number, color: 'blue' | 'orange' | 'accent'): BlockItem => {
    const len = Math.max(0.001, Math.min(scaleMax, frac) / scaleMax * W);
    return { key, pos: [FX0 + len / 2, y, 0], size: [len, 0.9, 0.1], color, tags: [key] };
  };
  const goal = FX0 + W / scaleMax;
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'blocks', id: 'paski', shape: 'box', items: [bar('wiersze', 1.2, o.rows / o.budget, o.rows <= o.budget ? 'blue' : 'accent'), bar('efektywna', -1.6, o.eff / o.target, 'orange')] },
      { kind: 'lines', id: 'cel', series: [{ key: 'c', points: [[goal, -3, 0.1], [goal, 3, 0.1]], color: 'ink', width: 2, dashed: true, tags: ['cel'] }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'w', pos: [FX0, 2.25, 0], text: `wiersze: ${fmtInt(o.rows)} (budżet ${fmtInt(o.budget)})`, anchor: 'left', tags: ['wiersze'] },
        { key: 'e', pos: [FX0, -0.55, 0], text: `efektywnie: ${fmtFixed(o.eff, 1)} (cel ${fmtInt(o.target)})`, anchor: 'left', tags: ['efektywna'] },
        { key: 'c', pos: [goal, 3.4, 0.1], text: 'granica: budżet / cel', style: 'muted', anchor: 'center', tags: ['cel'] },
      ] },
    ],
    caption: o.caption,
  };
}

/** Punkty procentowe w pełni; liczba zawsze z miejscami po przecinku, więc forma „punktu procentowego”. */
export const fmtPts = (x: number, d: number): string => `${fmtFixed(x, d)} punktu procentowego`;
