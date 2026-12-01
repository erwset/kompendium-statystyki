/**
 * Lekcja 5.13 — sceny: karuzela z helisą czasu [3D], płaskie wykresy (czas klatki, obroty narastająco)
 * i pomocniki formatowania wspólne dla kroków, piaskownicy, pułapek i zadań.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, SceneSpec, Vec3 } from '../../engine/types';
import { HELIX_SECONDS, TRUTH_POINTS, TURN, UNIT_PER_S, angleAt, replayAt, replayTurns, type JoinMode } from './model';

// ───────────────────────────── formaty (jedna wielkość = jedna liczba miejsc) ─────────────────────────────

/** Częstotliwość (obroty/s, Hz) — dwa miejsca. */
export const fHz = (f: number): string => fmtFixed(f, 2);
/** Odstęp zapisu z suwaka — dwa miejsca. */
export const fDt = (dt: number): string => fmtFixed(dt, 2);
/** Granica z reguły i odstęp 1 / częstotliwość — trzy miejsca. */
export const fLim = (x: number): string => fmtFixed(x, 3);
/** Obrót między próbkami (obroty) — trzy miejsca. */
export const fRev = (r: number): string => fmtFixed(r, 3);
/** Obrót w stopniach — jedno miejsce. */
export const fDeg = (d: number): string => fmtFixed(d, 1);
/** Prędkość obrotu (obroty/s) — dwa miejsca. */
export const fSpeed = (v: number): string => fmtFixed(v, 2);
/** Czas klatki — jedno miejsce. */
export const fMs = (ms: number): string => fmtFixed(ms, 1);

/** Opis kierunku pozornego ruchu. */
export const dirWord = (v: number): string => (Math.abs(v) < 1e-9 ? 'stoi' : v > 0 ? 'w prawo' : 'w lewo');

// ───────────────────────────── scena 3D: karuzela i helisa ─────────────────────────────

const R = 2, CX = -4.5, HX = 2.5, Y0 = 0.3;
const TARGET: Vec3 = [-1, 2.6, 0];
const EL = (25 * Math.PI) / 180, AZ = (40 * Math.PI) / 180, DIST = 21;
export const CAM_3D: CameraSpec = {
  mode: 'persp',
  position: [TARGET[0] + DIST * Math.cos(EL) * Math.sin(AZ), TARGET[1] + DIST * Math.sin(EL), TARGET[2] + DIST * Math.cos(EL) * Math.cos(AZ)],
  target: TARGET, fov: 40, viewWidth: 15,
};
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [-1, 90, 0.05], target: [-1, 0, 0], fov: 10, viewWidth: 15, orbit: false };

/** Punkt na okręgu: kąt 0° u góry (−z), rośnie w prawo (zgodnie z ruchem wskazówek zegara patrząc z góry). */
const onCircle = (cx: number, r: number, deg: number, y: number): Vec3 => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), y, -r * Math.cos(a)];
};
const helixPoint = (deg: number, t: number): Vec3 => onCircle(HX, R, deg, Y0 + t * UNIT_PER_S);

export interface HelixOpts {
  f: number;
  times: readonly number[];
  mode?: JoinMode;
  /** Czas „teraz” (0…10 s): do tej chwili rośnie helisa i pojawiają się próbki. */
  T?: number;
  samples?: boolean;
  replay?: boolean;
  top?: boolean;
  caption?: string;
  emphasize?: string[];
}

/** Pamięć podręczna gęstych punktów prawdy (zależą tylko od częstotliwości). */
const truthCache = new Map<number, Vec3[]>();
function truthPoints(f: number): Vec3[] {
  let p = truthCache.get(f);
  if (!p) {
    p = Array.from({ length: TRUTH_POINTS }, (_, i) => {
      const t = (HELIX_SECONDS * i) / (TRUTH_POINTS - 1);
      return helixPoint(angleAt(f, t), t);
    });
    truthCache.set(f, p);
  }
  return p;
}

export function helixScene(o: HelixOpts): SceneSpec {
  const T = o.T ?? HELIX_SECONDS, mode = o.mode ?? 'shortest';
  const turns = replayTurns(o.f, o.times, mode);
  const full = T >= HELIX_SECONDS;
  const dense = full ? truthPoints(o.f) : Array.from({ length: TRUTH_POINTS }, (_, i) => {
    const t = Math.min(T, (HELIX_SECONDS * i) / (TRUTH_POINTS - 1));
    return helixPoint(angleAt(o.f, t), t);
  });
  const rep: Vec3[] = Array.from({ length: TRUTH_POINTS }, (_, i) => {
    const t = Math.min(T, (HELIX_SECONDS * i) / (TRUTH_POINTS - 1));
    return helixPoint(replayAt(t, o.times, turns) * TURN, t);
  });
  const shown = o.samples ? o.times.map((t, k) => ({ t, k })).filter(({ t }) => T > 0 && t <= T + 1e-9) : [];
  const balls: BlockItem[] = shown.map(({ t, k }) => ({
    key: `p${k}`, pos: helixPoint(turns[k] * TURN, t), size: 0.28, color: 'orange', tags: ['probki'],
    info: `próbka ${fmtInt(k + 1)}: ${fmtFixed(t, 2)} s`,
  }));
  const markers: BlockItem[] = [{ key: 'gra', pos: onCircle(CX, R * 0.92, angleAt(o.f, T), 0.32), size: 0.36, color: 'ink', tags: ['prawda'], info: 'karuzela w grze' }];
  if (o.samples) markers.push({ key: 'odtw', pos: onCircle(CX, R * 0.6, replayAt(T, o.times, turns) * TURN, 0.32), size: 0.36, color: 'orange', tags: ['odtworzenie'], info: 'karuzela na odtworzeniu' });
  const top = o.top ?? false;
  const ticks = axisTicks([0, HELIX_SECONDS], 5, fmtInt);
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [-1, 0, 0], size: [16, 7], normal: 'y', color: 'floor', opacity: 0.6 },
    { kind: 'blocks', id: 'karuzela', shape: 'cylinder', items: [{ key: 'tarcza', pos: [CX, 0.08, 0], size: [2 * R, 0.16, 2 * R], color: 'neutral', info: 'karuzela w Arenie' }] },
    { kind: 'blocks', id: 'znaczniki', shape: 'sphere', items: markers },
    { kind: 'lines', id: 'helisa', series: [
      { key: 'prawda', points: dense, color: 'ink', width: 1.2, opacity: T > 0 ? 0.8 : 0, tags: ['prawda'] },
      { key: 'odtworzenie', points: rep, color: 'orange', width: 3, opacity: o.replay ? 1 : 0, tags: ['odtworzenie'] },
    ] },
    { kind: 'blocks', id: 'probki', shape: 'sphere', items: balls },
    { kind: 'axis', id: 'os-czasu', from: [HX - R - 0.7, Y0, 0], to: [HX - R - 0.7, Y0 + HELIX_SECONDS * UNIT_PER_S, 0],
      ticks: ticks.map((tk) => ({ ...tk, label: tk.label ? `${tk.label} s` : tk.label })), tickDir: [-1, 0, 0], opacity: top || T <= 0 ? 0 : 1 },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'karuzela', pos: [CX, 0.2, R + 0.9], text: 'karuzela w grze', style: 'title' },
      { key: 'helisa', pos: [HX, Y0 + HELIX_SECONDS * UNIT_PER_S + 0.7, 0], text: 'helisa czasu: czas w górę', style: 'title', opacity: top || T <= 0 ? 0 : 1 },
    ] },
  ];
  return { camera: top ? CAM_TOP : CAM_3D, actors, caption: o.caption, emphasize: o.emphasize };
}

// ───────────────────────────── płaskie wykresy ─────────────────────────────

export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0.5, 0, 20], target: [0.5, 0, 0], viewHeight: 13, viewWidth: 22 };
const PX0 = -8, PX1 = 9.5, PY0 = -4.5, PY1 = 3;

export interface ChartLine { key: string; pts: ReadonlyArray<readonly [number, number]>; color: Color; width?: number; dashed?: boolean; opacity?: number; tags?: string[] }
export interface ChartDots { key: string; pts: ReadonlyArray<readonly [number, number]>; color: Color; info?: (i: number) => string; tags?: string[] }
export interface ChartOpts {
  x: [number, number];
  y: [number, number];
  xTicks: number;
  yTicks: number;
  yFmt: (v: number) => string;
  yTitle: string;
  lines: ChartLine[];
  dots?: ChartDots[];
  legend: { key: string; text: string; color: Color }[];
  caption?: string;
  emphasize?: string[];
}

/** Płaski wykres w stałym kadrze: oś czasu u dołu, oś wartości z lewej, legenda w dwóch kolumnach nad wykresem. */
export function chartScene(o: ChartOpts): SceneSpec {
  const sx = (t: number): number => PX0 + ((t - o.x[0]) / (o.x[1] - o.x[0])) * (PX1 - PX0);
  const sy = (v: number): number => PY0 + ((Math.min(o.y[1], Math.max(o.y[0], v)) - o.y[0]) / (o.y[1] - o.y[0])) * (PY1 - PY0);
  const xt = axisTicks(o.x, o.xTicks, fmtInt);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [PX0, PY0, 0], to: [PX1, PY0, 0], ticks: xt.map((tk) => ({ ...tk, label: tk.label ? `${tk.label} s` : tk.label })), tickDir: [0, -1, 0] },
    { kind: 'axis', id: 'os-y', from: [PX0, PY0, 0], to: [PX0, PY1, 0], ticks: axisTicks(o.y, o.yTicks, o.yFmt), tickDir: [-1, 0, 0], title: o.yTitle, grid: { dir: [1, 0, 0], length: PX1 - PX0 } },
    { kind: 'lines', id: 'linie', series: o.lines.map((l) => ({ key: l.key, points: l.pts.map(([t, v]) => [sx(t), sy(v), 0.1] as Vec3), color: l.color, width: l.width ?? 2, dashed: l.dashed, opacity: l.opacity, tags: l.tags })) },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: (o.dots ?? []).flatMap((d) => d.pts.map(([t, v], i) => ({ key: `${d.key}${i}`, pos: [sx(t), sy(v), 0.2] as Vec3, size: 0.26, color: d.color, tags: d.tags, info: d.info?.(i) }))) },
    { kind: 'labels', id: 'legenda', items: o.legend.map((l, i) => ({ key: l.key, pos: [i % 2 === 0 ? -5.2 : 2.6, 4.4 + 0.7 * Math.floor(i / 2), 0] as Vec3, text: l.text, color: l.color, anchor: 'left' as const, keepLit: true })) },
  ];
  return { camera: CAM_FLAT, actors, caption: o.caption, emphasize: o.emphasize };
}

/** Wykres „rozwiniętej helisy”: obroty narastająco w czasie (prawda i odtworzenie) — wersja płaska do zadań i pułapek. */
export function turnsChart(f: number, times: readonly number[], o: { mode?: JoinMode; replay?: boolean; caption?: string; yMax?: number } = {}): SceneSpec {
  const turns = replayTurns(f, times, o.mode ?? 'shortest');
  const yMax = o.yMax ?? 9;
  const truth: [number, number][] = [[0, 0], [HELIX_SECONDS, f * HELIX_SECONDS]];
  const rep: [number, number][] = times.map((t, k) => [t, turns[k]]);
  const lines: ChartLine[] = [{ key: 'prawda', pts: truth, color: 'ink', width: 1.5, dashed: true, tags: ['prawda'] }];
  if (o.replay) lines.push({ key: 'odtworzenie', pts: rep, color: 'orange', width: 3, tags: ['odtworzenie'] });
  const legend = [{ key: 'prawda', text: 'w grze', color: 'ink' as Color }];
  if (o.replay) legend.push({ key: 'odtworzenie', text: 'odtworzenie z próbek', color: 'orange' });
  return chartScene({
    x: [0, HELIX_SECONDS], y: [-yMax, yMax], xTicks: 5, yTicks: 6, yFmt: (v) => fmtInt(v), yTitle: 'obroty (w prawo +)',
    lines, legend, caption: o.caption,
    dots: [{ key: 'p', pts: o.replay ? rep : times.map((t) => [t, f * t] as [number, number]), color: 'orange', tags: ['probki'], info: (i) => `próbka ${fmtInt(i + 1)}: ${fmtFixed(times[i], 2)} s` }],
  });
}
