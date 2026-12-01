/**
 * Lekcja 11.10 — scena płaska (ortho). Góra: kropki dni (przed blue, po orange), pionowa przerywana „nowa kompresja”,
 * dwa pasy okna (blueSoft przed, orangeSoft po), kreski średnich okien z klamrą różnicy (ink), potem dwie proste (accent)
 * dopasowane w oknach, przedłużone do dnia progu, i odcinek skoku między nimi.
 * Dół (kroki od 4. i piaskownica): panel „wynik od szerokości okna” — różnica średnich (neutral), skok z prostych (accent),
 * kreski przedziałów 95%, prawda (muted, przerywana), po akcji „100 szeregów” średnia i rozrzut (ink).
 * Zawsze ten sam zestaw aktorów i kluczy — przejścia są płynne.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { SIM_RUNS, W_MAX, W_MIN, W_SIM, WEEK, rdFit, meanFit, type PanelData } from './model';

export interface Frame { w: number; h: number }
export const F_STEP: Frame = { w: 22, h: (22 * 631) / 684 };
export const F_TRAP: Frame = { w: 22, h: (22 * 450) / 667 };
export const F_TASK: Frame = { w: 22, h: (22 * 470) / 624 };
export const STEP_DOMAIN: [number, number] = [5.9, 7.7];
const W_TICKS = [3, 7, 14, 21, 28];

export interface SimPoint { w: number; mean: number; sd: number }
export interface ChartData {
  y: readonly number[]; t0: number; domain: [number, number];
  /** Tytuł osi pionowej, skrót jednostki, miejsca po przecinku w podpisach dni, podpis progu. */
  axis: string; unit: string; digits: number; threshold: string;
  panel: PanelData | null; sim: readonly SimPoint[] | null; weekends: boolean;
}
export interface Look {
  w: number; w2: number; win: number; win2: number; means: number; means2: number;
  lines: number; jump: number; dim: number; panel: number; sim: number;
}
export const LOOK0: Look = { w: 14, w2: 3, win: 0, win2: 0, means: 0, means2: 0, lines: 0, jump: 0, dim: 0, panel: 0, sim: 0 };

/** Dziedzina osi z danych (pełne pół jednostki z zapasem). */
export function domainOf(...series: ReadonlyArray<ArrayLike<number>>): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (let i = 0; i < s.length; i++) { const v = s[i]; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  return [Math.floor((lo - 0.1) * 2) / 2, Math.ceil((hi + 0.1) * 2) / 2];
}
function dayTicks(n: number): AxisTick[] {
  const out: AxisTick[] = [];
  for (let d = 0; d <= n - 1; d += WEEK) out.push({ t: d / (n - 1), label: d % (2 * WEEK) === 0 ? fmtInt(d) : undefined });
  return out;
}

export interface Geo {
  x: (d: number) => number; y: (v: number) => number; px: (w: number) => number; py: (v: number) => number;
  xL: number; xR: number; yT0: number; yT1: number; yB0: number; yB1: number; yBd: number;
}
export function geo(f: Frame, n: number, domain: [number, number], domainP: [number, number], p: number): Geo {
  const xL = -f.w / 2 + 3.7, xR = f.w / 2 - 0.9;
  const yT0 = lerp(-f.h / 2 + 2.6, -0.9, p), yT1 = f.h / 2 - 1.7;
  const yB0 = -f.h / 2 + 2.5, yB1 = -3.7, yBd = -4.6;
  const [a, b] = domain, [c, d] = domainP;
  const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
  return {
    x: (day) => xL + ((xR - xL) * day) / (n - 1),
    y: (v) => yT0 + ((clamp(v, a, b) - a) / (b - a)) * (yT1 - yT0),
    px: (w) => xL + 0.6 + ((w - W_MIN) / (W_MAX - W_MIN)) * (xR - xL - 1.2),
    py: (v) => yB0 + ((clamp(v, c, d) - c) / (d - c)) * (yBd - yB0),
    xL, xR, yT0, yT1, yB0, yB1, yBd,
  };
}

/** Wartość prostej o danej średniej i nachyleniu w punkcie u (dni od progu); tilt 0 = pozioma przez średnią, 1 = dopasowana. */
const lineVal = (mean: number, slope: number, ubar: number, u: number, tilt: number): number => mean + tilt * slope * (u - ubar);

export function chartScene(f: Frame, d: ChartData, L: Look, opts: { overlay?: OverlaySpec | null; caption: string }): SceneSpec {
  const n = d.y.length, t0 = d.t0, panel = d.panel;
  const g = geo(f, n, d.domain, panel?.domain ?? [-1, 1], panel ? L.panel : 0);
  const maxW = Math.min(t0, n - t0), wi = Math.max(W_MIN, Math.min(maxW, Math.round(L.w))), w2 = Math.max(W_MIN, Math.min(maxW, Math.round(L.w2)));
  const m = meanFit(d.y, wi, t0), fit = rdFit(d.y, wi, t0), m2 = meanFit(d.y, w2, t0);
  const xb = g.x(t0 - 0.5), H = g.yT1 - g.yT0, cy = (g.yT0 + g.yT1) / 2;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [g.xL - 0.5, g.yT0, 0], to: [g.xL - 0.5, g.yT1, 0], ticks: axisTicks(d.domain, 5, (v) => fmtFixed(v, 1)), tickDir: [-1, 0, 0], title: d.axis },
    { kind: 'axis', id: 'os-x', from: [g.xL, g.yT0 - 0.3, 0], to: [g.xR, g.yT0 - 0.3, 0], ticks: dayTicks(n), tickDir: [0, -1, 0], title: 'dzień' },
  ];
  for (let k = 0; k * WEEK + 5 < n; k++) {
    const a = g.x(k * WEEK + 4.5), b = g.x(Math.min(k * WEEK + 6.5, n - 0.5));
    actors.push({ kind: 'plane', id: `weekend-${k}`, center: [(a + b) / 2, cy, -0.1], size: [b - a, H], normal: 'z', color: 'muted', opacity: d.weekends ? 0.12 : 0 });
  }
  const band = (id: string, from: number, to: number, color: Color, opacity: number, outline: boolean): ActorSpec => {
    const a = g.x(from), b = g.x(to);
    return { kind: 'plane', id, center: [(a + b) / 2, cy, -0.05], size: [Math.max(0.01, b - a), H], normal: 'z', color, opacity, outline };
  };
  actors.push(
    band('okno-przed', t0 - L.w - 0.5, t0 - 0.5, 'blueSoft', 0.35 * L.win, false),
    band('okno-po', t0 - 0.5, t0 + L.w - 0.5, 'orangeSoft', 0.35 * L.win, false),
    band('okno2-przed', t0 - L.w2 - 0.5, t0 - 0.5, 'blueSoft', 0.3 * L.win2, true),
    band('okno2-po', t0 - 0.5, t0 + L.w2 - 0.5, 'orangeSoft', 0.3 * L.win2, true),
  );
  actors.push({ kind: 'lines', id: 'prog', series: [{ key: 'p', points: [[xb, g.yT0, 0.05], [xb, g.yT1, 0.05]], color: 'ink', width: 1.5, dashed: true }] });
  const meansOp = L.means * (1 - L.lines), meansOp2 = L.means2 * (1 - L.lines);
  const bars = (key: string, mf: { pre: number; post: number }, w: number, op: number): Array<{ key: string; points: Vec3[]; color: Color; width: number; opacity: number }> => [
    { key: `${key}-przed`, points: [[g.x(t0 - w), g.y(mf.pre), 0.08], [g.x(t0 - 1), g.y(mf.pre), 0.08]], color: 'ink', width: 3, opacity: op },
    { key: `${key}-po`, points: [[g.x(t0), g.y(mf.post), 0.08], [g.x(t0 + w - 1), g.y(mf.post), 0.08]], color: 'ink', width: 3, opacity: op },
    { key: `${key}-klamra`, points: [[xb, g.y(mf.pre), 0.08], [xb, g.y(mf.post), 0.08]], color: 'ink', width: 4, opacity: op },
  ];
  actors.push({ kind: 'lines', id: 'srednie', series: [...bars('m', m, wi, meansOp), ...bars('m2', m2, w2, meansOp2)] });
  const ubarA = -(wi + 1) / 2, ubarB = (wi - 1) / 2, tilt = L.lines;
  const yPre = (u: number): number => g.y(lineVal(m.pre, fit.pre.slope, ubarA, u, tilt)), yPost = (u: number): number => g.y(lineVal(m.post, fit.post.slope, ubarB, u, tilt));
  actors.push({ kind: 'lines', id: 'proste', series: [
    { key: 'przed', points: [[g.x(t0 - wi), yPre(-wi), 0.1], [g.x(t0), yPre(0), 0.1]], color: 'accent', width: 3, opacity: tilt > 0 ? 1 : 0 },
    { key: 'po', points: [[g.x(t0), yPost(0), 0.1], [g.x(t0 + wi - 1), yPost(wi - 1), 0.1]], color: 'accent', width: 3, opacity: tilt > 0 ? 1 : 0 },
    { key: 'skok', points: [[g.x(t0), yPre(0), 0.12], [g.x(t0), yPost(0), 0.12]], color: 'accent', width: 6, opacity: L.jump },
  ] });
  const dots: BlockItem[] = d.y.map((v, t) => {
    const inside = t >= t0 - wi && t < t0 + wi;
    return { key: `d${t}`, pos: [g.x(t), g.y(v), 0.2], size: 0.14, color: (t < t0 ? 'blue' : 'orange') as Color, opacity: inside ? 1 : 1 - 0.65 * L.dim, info: `dzień ${t}: ${fmtFixed(v, d.digits)} ${d.unit}` };
  });
  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots });
  const labels: LabelItem[] = [{ key: 'prog', pos: [xb + 0.15, g.yT1 - 0.3, 0.3], text: d.threshold, anchor: 'left', style: 'muted' }];
  if (panel) {
    const pOp = Math.max(0, Math.min(1, (L.panel - 0.7) / 0.3)), [dMin, dMax] = panel.domain;   // panel wchodzi, gdy układ prawie się ustalił
    const top = g.yBd, bottom = g.yB0, xa = g.px(W_MIN) - 0.3, xz = g.px(W_MAX) + 0.3;
    actors.push({ kind: 'axis', id: 'os-w', from: [xa, bottom - 0.2, 0], to: [xz, bottom - 0.2, 0], ticks: W_TICKS.map((w) => ({ t: (g.px(w) - xa) / (xz - xa), label: fmtInt(w) })), tickDir: [0, -1, 0], title: 'szerokość okna [dni]', opacity: pOp });
    actors.push({ kind: 'axis', id: 'os-wynik', from: [g.xL - 0.5, bottom, 0], to: [g.xL - 0.5, top, 0], ticks: axisTicks([dMin, dMax], 3, (v) => fmtFixed(v, 1)), tickDir: [-1, 0, 0], title: 'wynik [s]', opacity: pOp });
    const wLine = g.px(L.w);
    actors.push({ kind: 'lines', id: 'panel-linie', series: [
      { key: 'zero', points: [[xa, g.py(0), 0.01], [xz, g.py(0), 0.01]], color: 'grid', width: 1, opacity: pOp },
      { key: 'prawda', points: [[xa, g.py(panel.truth), 0.02], [xz, g.py(panel.truth), 0.02]], color: 'muted', width: 2, dashed: true, opacity: pOp },
      { key: 'okno', points: [[wLine, bottom, 0.02], [wLine, top, 0.02]], color: 'ink', width: 1.5, dashed: true, opacity: pOp },
    ] });
    actors.push({ kind: 'lines', id: 'panel-przedzialy', series: panel.w.flatMap((w, i) => [
      { key: `bm${w}`, points: [[g.px(w) - 0.12, g.py(panel.mean[i].lo), 0.05], [g.px(w) - 0.12, g.py(panel.mean[i].hi), 0.05]] as Vec3[], color: 'neutral' as Color, width: 2, opacity: pOp },
      { key: `bp${w}`, points: [[g.px(w) + 0.12, g.py(panel.line[i].lo), 0.05], [g.px(w) + 0.12, g.py(panel.line[i].hi), 0.05]] as Vec3[], color: 'accent' as Color, width: 2, opacity: pOp },
    ]) });
    actors.push({ kind: 'blocks', id: 'panel-punkty', shape: 'sphere', items: panel.w.flatMap((w, i) => [
      { key: `m${w}`, pos: [g.px(w) - 0.12, g.py(panel.mean[i].diff), 0.1] as Vec3, size: 0.24, color: 'neutral' as Color, opacity: pOp, info: `okno ${w} dni, różnica średnich: ${fmtSigned(panel.mean[i].diff, 2)} s` },
      { key: `p${w}`, pos: [g.px(w) + 0.12, g.py(panel.line[i].jump), 0.1] as Vec3, size: 0.24, color: 'accent' as Color, opacity: pOp, info: `okno ${w} dni, skok z prostych: ${fmtSigned(panel.line[i].jump, 2)} s` },
    ]) });
    const sim = (w: number): SimPoint => d.sim?.find((s) => s.w === w) ?? { w, mean: 0, sd: 0 };
    const sOp = pOp * L.sim;
    actors.push({ kind: 'lines', id: 'panel-sym-pasy', series: W_SIM.map((w) => ({ key: `sb${w}`, points: [[g.px(w), g.py(sim(w).mean - sim(w).sd), 0.06], [g.px(w), g.py(sim(w).mean + sim(w).sd), 0.06]] as Vec3[], color: 'ink' as Color, width: 5, opacity: sOp })) });
    actors.push({ kind: 'blocks', id: 'panel-sym', shape: 'sphere', items: W_SIM.map((w) => ({ key: `s${w}`, pos: [g.px(w), g.py(sim(w).mean), 0.12] as Vec3, size: 0.3, color: 'ink' as Color, opacity: sOp, info: `okno ${w} dni, ${fmtInt(SIM_RUNS)} szeregów: średnia ${fmtSigned(sim(w).mean, 2)} s, rozrzut ${fmtFixed(sim(w).sd, 2)} s` })) });
    const ly = g.yB1 - 0.3, yTruth = Math.min(g.yBd - 0.9, Math.max(g.yB0 + 0.4, g.py(panel.truth) + 0.3));
    labels.push(
      { key: 'l-srednie', pos: [g.xL + 1, ly, 0.3], text: 'różnica średnich', anchor: 'left', color: 'neutral', opacity: pOp },
      { key: 'l-proste', pos: [g.xL + 5.3, ly, 0.3], text: 'skok z prostych', anchor: 'left', color: 'accent', opacity: pOp },
      { key: 'l-sym', pos: [g.xL + 9.4, ly, 0.3], text: `${fmtInt(SIM_RUNS)} szeregów (± rozrzut)`, anchor: 'left', color: 'ink', opacity: sOp },
      { key: 'l-prawda', pos: [xz, yTruth, 0.3], text: `prawda ${fmtSigned(panel.truth, 1)} s: tylko w symulacji`, anchor: 'right', style: 'muted', opacity: pOp },
    );
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const camera: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w };
  return { camera, actors, overlays: opts.overlay ? [opts.overlay] : [], caption: opts.caption };
}
