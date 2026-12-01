/**
 * Lekcja 11.9 — scena płaska (ortho). Góra: oś dni × czas klatki — Arena (kropki przed `blue`, po `orange`),
 * dawcy jako cienkie linie `neutral`, sobowtór `accent` (ciągły przed, przerywany po), prawda z generatora `muted`.
 * Dół, lewy panel: słupki wag dawców (`accent` dla niezerowych) albo słupki stosunku błędów po / przed
 * (Arena `orange`, dawcy `neutral`); dół, prawy panel: luka „obserwowane − sobowtór” dzień po dniu (przed `neutral`, po `orange`).
 * Wszystkie ramki (kroki, piaskownica, pułapki, zadania) liczy ta sama funkcja; rozmiary w jednostkach sceny
 * dobrano tak, by 1 jednostka ≈ 31,5 px w każdej ramce (podpisy mają stałą wielkość w pikselach).
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { WEEK, meanOf, postShown, rmspeShown, type World } from './model';

export interface Frame { w: number; h: number }
export const F_STEP: Frame = { w: 21.7, h: 20 };
export const F_TRAP: Frame = { w: 21.1, h: 14.3 };
export const F_TASK: Frame = { w: 19.8, h: 14.9 };

const DOM: [number, number] = [11, 26], GAP_DOM: [number, number] = [-3, 2], SLOT = 1.75;
const MS_TICKS = [12, 16, 20, 24], GAP_TICKS = [-3, -2, -1, 0, 1, 2];

/** Dane sceny: `synth` i `gap` dotyczą jednostki w centrum uwagi (Arena, gdy `focus` = −1, albo dawca o tym numerze). */
export interface SceneData {
  w: World;
  weights: readonly number[];
  synth: readonly number[];
  gap: readonly number[];
  focus: number;
  /** Stosunki błędów po / przed: [Arena, dawcy…]. */
  ratios: readonly number[] | null;
}
/** Wygląd: krycie sobowtóra (i paneli dolnych), części „po”, prawdy z generatora, panelu stosunków; liczba odsłoniętych słupków stosunku. */
export interface Look { synth: number; post: number; truth: number; ratio: number; ratioCount: number; overlay: OverlaySpec | null; caption: string }
export const LOOK0: Look = { synth: 0, post: 0, truth: 0, ratio: 0, ratioCount: 0, overlay: null, caption: '' };
export function mixLook(a: Look, b: Look, p: number): Look {
  const m = (k: 'synth' | 'post' | 'truth' | 'ratio' | 'ratioCount'): number => lerp(a[k], b[k], p);
  return { synth: m('synth'), post: m('post'), truth: m('truth'), ratio: m('ratio'), ratioCount: m('ratioCount'), overlay: p < 0.5 ? a.overlay : b.overlay, caption: p < 0.5 ? a.caption : b.caption };
}

export const cameraOf = (f: Frame): CameraSpec => ({ mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w });

/** Odsuwa podpisy od siebie o co najmniej `gap` (jednostek), zachowując ich kolejność. */
export function spread(ys: readonly number[], gap: number): number[] {
  const idx = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b] || a - b), out = [...ys];
  for (let it = 0; it < 60; it++) {
    let moved = false;
    for (let k = 1; k < idx.length; k++) {
      const a = idx[k - 1], b = idx[k], d = out[b] - out[a];
      if (d < gap - 1e-9) { const m = (gap - d) / 2; out[a] -= m; out[b] += m; moved = true; }
    }
    if (!moved) break;
  }
  return out;
}

const WEEKDAY = (day: number): number => ((day % WEEK) + WEEK) % WEEK;
const clamp = (v: number, [a, b]: [number, number]): number => Math.min(b, Math.max(a, v));

interface Layout {
  big: boolean; top: number; topBot: number; axisY: number; plotL: number; plotR: number;
  titleY: number; readY: number; lowTop: number; lowBot: number; xl0: number; wAxis: number; rAxis: number; rL: number;
}
function layoutOf(f: Frame, J: number): Layout {
  const big = f.h >= 18, top = f.h / 2 - 1.6, topBot = top - f.h * (big ? 0.38 : 0.31);
  const axisY = -f.w / 2 + 2.8, wAxis = -f.w / 2 + 1.9, xl0 = wAxis + 1.1, rAxis = xl0 + SLOT * J + 2.1;
  const titleY = topBot - (big ? 3.0 : 1.9);
  return { big, top, topBot, axisY, plotL: axisY + 0.3, plotR: f.w / 2 - 2.7, titleY, readY: titleY - 0.75, lowTop: titleY - 1.6, lowBot: -f.h / 2 + (big ? 2.2 : 2.0), xl0, wAxis, rAxis, rL: rAxis + 0.3 };
}

/** Kreski dni co dwa tygodnie (numery dni od początku obserwacji; dzień 0 = poniedziałek). */
function dayTicks(w: World): AxisTick[] {
  const out: AxisTick[] = [];
  for (let d = w.day0; d < w.day0 + w.n; d++) if (d % (2 * WEEK) === 0) out.push({ t: (d - w.day0) / (w.n - 1), label: fmtInt(d) });
  return out;
}
const tail = (xs: readonly number[]): number => meanOf(xs, Math.max(0, xs.length - WEEK), xs.length);
const stepTicks = (rmax: number): number[] => { const s = Math.ceil(rmax / 4); return Array.from({ length: Math.floor(rmax / s) + 1 }, (_, i) => i * s); };

/** Cała scena (zawsze ten sam zestaw aktorów — płynne przejścia i animacje). */
export function sceneOf(f: Frame, d: SceneData, look: Look): SceneSpec {
  const { w, focus } = d, n = w.n, t0 = w.t0, J = w.donors.length, L = layoutOf(f, J);
  const x = (i: number): number => L.plotL + ((L.plotR - L.plotL) * i) / (n - 1);
  const y = (v: number): number => L.topBot + ((clamp(v, DOM) - DOM[0]) / (DOM[1] - DOM[0])) * (L.top - L.topBot);
  const lowH = L.lowTop - L.lowBot, gx = (i: number): number => L.rL + ((L.plotR - L.rL) * i) / (n - 1);
  const gy = (v: number): number => L.lowBot + ((clamp(v, GAP_DOM) - GAP_DOM[0]) / (GAP_DOM[1] - GAP_DOM[0])) * lowH;
  const synthOp = look.synth, wOp = look.synth * (1 - look.ratio), rOp = look.ratio, post = look.post;
  const rmax = d.ratios ? Math.max(2, Math.ceil(Math.max(...d.ratios))) : 2, rt = stepTicks(rmax);
  const slotX = (k: number): number => L.xl0 + SLOT * k;
  const acts: ActorSpec[] = [];

  // — góra: osie, weekendy, wdrożenie
  acts.push({ kind: 'axis', id: 'os-y', from: [L.axisY, L.topBot, 0], to: [L.axisY, L.top, 0], ticks: MS_TICKS.map((v) => ({ t: (v - DOM[0]) / (DOM[1] - DOM[0]), label: fmtInt(v) })), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' });
  acts.push({ kind: 'axis', id: 'os-x', from: [L.plotL, L.topBot - 0.3, 0], to: [L.plotR, L.topBot - 0.3, 0], ticks: dayTicks(w), tickDir: [0, -1, 0], title: L.big ? 'dzień (0 = poniedziałek)' : undefined });
  for (let i = 0, k = 0; i < n; i++) {
    if (WEEKDAY(w.day0 + i) !== 5) continue;
    const a = x(Math.max(-0.5, i - 0.5)), b = x(Math.min(n - 0.5, i + 1.5));
    acts.push({ kind: 'plane', id: `weekend-${k++}`, center: [(a + b) / 2, (L.top + L.topBot) / 2, -0.05], size: [b - a, L.top - L.topBot], normal: 'z', color: 'muted', opacity: 0.12 });
  }
  const xd = x(t0 - 0.5);
  acts.push({ kind: 'lines', id: 'wdrozenie', series: [
    { key: 'gora', points: [[xd, L.topBot, 0.05], [xd, L.top, 0.05]], color: 'neutral', width: 2, dashed: true },
    { key: 'dol', points: [[gx(t0 - 0.5), L.lowBot, 0.05], [gx(t0 - 0.5), L.lowTop, 0.05]], color: 'neutral', width: 1.5, dashed: true, opacity: synthOp },
  ] });

  // — góra: dawcy, Arena, sobowtór, prawda
  const line = (vals: readonly number[], a: number, b: number): Vec3[] => Array.from({ length: b - a }, (_, k): Vec3 => [x(a + k), y(vals[a + k]), 0.1]);
  acts.push({ kind: 'lines', id: 'dawcy', series: w.donors.map((v, j) => ({ key: w.ids[j], points: line(v, 0, n), color: (j === focus ? 'orange' : 'neutral') as Color, width: j === focus ? 3 : 1.5, opacity: j === focus ? 1 : 0.85 })) });
  acts.push({ kind: 'blocks', id: 'arena', shape: 'sphere', items: w.arena.map((v, i): BlockItem => ({ key: `a${i}`, pos: [x(i), y(v), 0.15], size: 0.14, color: i < t0 ? 'blue' : 'orange', opacity: focus < 0 ? 1 : 0.2, info: `Arena, dzień ${fmtInt(w.day0 + i)}: ${fmtFixed(v, 2)} ms` })) });
  acts.push({ kind: 'lines', id: 'sobowtor', series: [
    { key: 'przed', points: line(d.synth, 0, t0), color: 'accent', width: 3, opacity: synthOp },
    { key: 'po', points: line(d.synth, t0 - 1, n), color: 'accent', width: 3, dashed: true, opacity: synthOp * post },
  ] });
  acts.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: line(w.truth, t0 - 1, n), color: 'muted', width: 2.5, dashed: true, opacity: look.truth * (focus < 0 ? 1 : 0) }] });

  // — dół, lewy panel: wagi
  acts.push({ kind: 'axis', id: 'os-w', from: [L.wAxis, L.lowBot, 0], to: [L.wAxis, L.lowTop, 0], ticks: [0, 0.5, 1].map((v) => ({ t: v, label: fmtNum(v, 1) })), tickDir: [-1, 0, 0], opacity: wOp });
  acts.push({ kind: 'blocks', id: 'slupki-wag', shape: 'box', items: d.weights.map((v, j): BlockItem => {
    const h = Math.max(0.001, v * lowH);
    return { key: `w${j}`, pos: [slotX(j), L.lowBot + h / 2, 0], size: [1, h, 0.2], color: v > 0.005 ? 'accent' : 'neutral', opacity: wOp, info: `${w.names[j]}: waga ${fmtFixed(v, 2)}` };
  }) });
  // — dół, lewy panel: stosunki błędów (Arena i pięciu dawców)
  acts.push({ kind: 'axis', id: 'os-r', from: [L.wAxis, L.lowBot, 0], to: [L.wAxis, L.lowTop, 0], ticks: rt.map((v) => ({ t: v / rmax, label: fmtInt(v) })), tickDir: [-1, 0, 0], opacity: rOp });
  const units = ['Arena', ...w.names], ratios = d.ratios ?? units.map(() => 0);
  const grown = (k: number): number => Math.min(1, Math.max(0, look.ratioCount - k));
  acts.push({ kind: 'blocks', id: 'slupki-stosunkow', shape: 'box', items: ratios.map((v, k): BlockItem => {
    const h = Math.max(0.001, (v / rmax) * lowH * grown(k));
    return { key: `r${k}`, pos: [slotX(k), L.lowBot + h / 2, 0], size: [1, h, 0.2], color: k === 0 ? 'orange' : 'neutral', opacity: rOp * (grown(k) > 0 ? 1 : 0), info: `${units[k]}: stosunek ${fmtFixed(v, 2)}` };
  }) });

  // — dół, prawy panel: luka
  acts.push({ kind: 'axis', id: 'os-l', from: [L.rAxis, L.lowBot, 0], to: [L.rAxis, L.lowTop, 0], ticks: GAP_TICKS.map((v) => ({ t: (v - GAP_DOM[0]) / (GAP_DOM[1] - GAP_DOM[0]), label: fmtInt(v) })), tickDir: [-1, 0, 0], opacity: synthOp });
  acts.push({ kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[L.rL, gy(0), 0], [L.plotR, gy(0), 0]], color: 'grid', width: 1.5, opacity: synthOp }] });
  const meanPost = meanOf(d.gap, t0, n);
  acts.push({ kind: 'blocks', id: 'luka', shape: 'sphere', items: d.gap.map((v, i): BlockItem => ({
    key: `g${i}`, pos: [gx(i), gy(v), 0.1], size: 0.1, color: i < t0 ? 'neutral' : 'orange', opacity: i < t0 ? synthOp : synthOp * post, info: `dzień ${fmtInt(w.day0 + i)}: luka ${fmtFixed(v, 2)} ms`,
  })) });
  acts.push({ kind: 'lines', id: 'srednia-luki', series: [{ key: 'po', points: [[gx(t0), gy(meanPost), 0.2], [gx(n - 1), gy(meanPost), 0.2]], color: 'orange', width: 3, opacity: synthOp * post }] });

  // — podpisy
  const tips = [...w.donors.map((v) => tail(v)), tail(w.arena), tail(d.synth)];
  const ys = spread(tips.map(y), 0.62);
  const items: LabelItem[] = [
    ...w.names.map((name, j): LabelItem => ({ key: `n-${w.ids[j]}`, pos: [L.plotR + 0.2, ys[j], 0.3], text: name, anchor: 'left', color: j === focus ? 'orange' : 'neutral' })),
    { key: 'n-arena', pos: [L.plotR + 0.2, ys[J], 0.3], text: 'Arena', anchor: 'left', color: 'ink', opacity: focus < 0 ? 1 : 0.4 },
    { key: 'n-sobowtor', pos: [L.plotR + 0.2, ys[J + 1], 0.3], text: 'sobowtór', anchor: 'left', color: 'accent', opacity: synthOp },
    { key: 'wdrozenie', pos: [xd, L.top + 0.45, 0.3], text: 'cząsteczki', anchor: 'left', style: 'muted' },
    { key: 'prawda', pos: [L.plotR, y(25.2), 0.3], text: 'prawda (tylko w symulacji)', anchor: 'right', style: 'muted', opacity: look.truth * (focus < 0 ? 1 : 0) },
    { key: 't-wagi', pos: [L.wAxis - 0.5, L.titleY, 0.3], text: 'wagi dawców (suma = 1)', anchor: 'left', style: 'title', opacity: wOp },
    { key: 't-stosunki', pos: [L.wAxis - 0.5, L.titleY, 0.3], text: 'stosunek błędów po / przed', anchor: 'left', style: 'title', opacity: rOp },
    { key: 't-luka', pos: [L.rAxis - 0.6, L.titleY, 0.3], text: `luka: ${focus < 0 ? 'Arena' : w.names[focus]} − sobowtór [ms]`, anchor: 'left', style: 'title', opacity: synthOp },
    { key: 'blad', pos: [L.rAxis - 0.6, L.readY, 0.3], text: `błąd dopasowania przed: ${fmtFixed(rmspeShown(d.gap, 0, t0).err, 2)} ms`, anchor: 'left', opacity: synthOp },
    { key: 'srednia-po', pos: [L.plotR, gy(meanPost) + (meanPost < 0 ? 0.5 : -0.5), 0.3], text: `średnia po ${fmtFixed(postShown(d.gap, d.synth, t0).effect, 2)} ms`, anchor: 'right', color: 'orange', opacity: synthOp * post },
  ];
  d.weights.forEach((v, j) => items.push(
    { key: `ww-${j}`, pos: [slotX(j), L.lowBot - 0.5, 0.3], text: w.names[j], anchor: 'top', style: 'muted', opacity: wOp },
    { key: `wv-${j}`, pos: [slotX(j), L.lowBot + Math.max(0.001, v * lowH) + 0.45, 0.3], text: fmtFixed(v, 2), style: 'value', opacity: wOp },
  ));
  ratios.forEach((v, k) => items.push(
    { key: `rw-${k}`, pos: [slotX(k), L.lowBot - 0.5, 0.3], text: units[k], anchor: 'top', style: 'muted', opacity: rOp },
    { key: `rv-${k}`, pos: [slotX(k), L.lowBot + Math.max(0.001, (v / rmax) * lowH * grown(k)) + 0.45, 0.3], text: fmtFixed(v, 2), style: 'value', opacity: rOp * grown(k) },
  ));
  acts.push({ kind: 'labels', id: 'podpisy', items });
  return { camera: cameraOf(f), actors: acts, overlays: look.overlay ? [look.overlay] : [], caption: look.caption };
}
