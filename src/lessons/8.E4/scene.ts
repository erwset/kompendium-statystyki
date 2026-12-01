/**
 * Lekcja 8.E4 — scena: górny pas (wykres kwantyl–kwantyl / histogram / schodki), środkowy pas (histogramy D, zestawienie zestawów)
 * oraz wspólne pomocniki tekstów i wykresu kwantyl–kwantyl dla piaskownicy i pułapek.
 * Kolory (część 8 E): dane pomarańczowe, prosta i krzywa modelu `ink`, odstęp D `accent`, symulacja `blueSoft`.
 */
import { clamp01, lerp3, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import { SCENE_AREA, unitsPerPixel } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import { BANDS, CARD_CAMERA, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, Color, LabelItem, Vec3 } from '../../engine/types';
import { WORLD_N, N_A, WEAK_COUNT, ksCritical, lilliefors, lillieforsWorld, normalCurve, positions, setStats, sortedOf, type Data } from './model';
import { mean, sd } from '../../stats/describe';

export const PARAM_B = 'zestawB';

// ───────────────────────────── teksty ─────────────────────────────

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const sup = (n: number): string => String(n).split('').map((ch) => SUP[ch] ?? ch).join('');

/** Zapis naukowy wartości p: „5,6 × 10⁻¹³” (do p poniżej 0,001, gdzie „< 0,001” nic nie mówi). */
export function fmtSci(p: number, digits = 1): string {
  if (!(p > 0)) return '< 10⁻³⁰⁰';
  let exp = Math.floor(Math.log10(p));
  let m = Math.round((p / 10 ** exp) * 10 ** digits) / 10 ** digits;
  if (m >= 10) {
    m /= 10;
    exp += 1;
  }
  return `${fmtFixed(m, digits)} × 10${sup(exp)}`;
}

/** Wartość p do tekstu: zwykła do 0,001, niżej zapis naukowy. */
export const fmtPSci = (p: number): string => (p >= 0.001 ? fmtP(p) : fmtSci(p));

export const W_DIGITS = 3;
export const R2_DIGITS = 3;

// ───────────────────────────── geometria ─────────────────────────────

export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const U = unitsPerPixel(CARD_CAMERA, SCENE_AREA.kroki);
/** Obszar osi górnego pasa: oś pionowa 56 px od lewej krawędzi pasa (tytuł osi mieści się w kadrze). */
export const TOP_PLOT: Rect = { x0: BANDS.top.x0 + 56 * U, x1: BANDS.top.x1 - 6 * U, y0: BANDS.top.y0 + 0.9, y1: BANDS.top.y1 - 0.15 };
const MID = BANDS.middle;

const A_Y: [number, number] = [12, 22];
const A_Z: [number, number] = [-2.5, 2.5];
const B_Y: [number, number] = [10, 26];
const B_Z: [number, number] = [-4, 4];
const MAX_POINTS = 150;

const scaleTo = (dom: [number, number], a: number, b: number) => (v: number): number => a + ((v - dom[0]) / (dom[1] - dom[0])) * (b - a);

/** Numery punktów do narysowania: wszystkie albo pierwsze i ostatnie 25 oraz równo rozłożone środkowe (ogony zawsze pełne). */
export function thinIndices(n: number, max = MAX_POINTS): number[] {
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  const edge = 25;
  const mid = max - 2 * edge;
  const out: number[] = [];
  for (let i = 0; i < edge; i++) out.push(i);
  for (let k = 0; k < mid; k++) out.push(edge + Math.round((k * (n - 2 * edge - 1)) / (mid - 1)));
  for (let i = n - edge; i < n; i++) out.push(i);
  return out;
}

export interface QqOptions {
  id: string;
  sorted: ArrayLike<number>;
  rect: Rect;
  zDom: [number, number];
  yDom: [number, number];
  titleX?: string;
  titleY?: string;
  opacity?: number;
  color?: Color;
  /** z = położenia z pierwszego wykresu (gdy rysujemy punkty w innej skali) */
  tickCount?: number;
}

/** Wykres kwantyl–kwantyl względem dzwonu: osie, prosta odniesienia (średnia + odchylenie × położenie) i punkty (przy dużych próbach rzadsze, z pełnymi ogonami). */
export function qqActors(o: QqOptions): ActorSpec[] {
  const n = o.sorted.length;
  const z = positions(n);
  const m = mean(o.sorted);
  const s = sd(o.sorted, 1);
  const op = o.opacity ?? 1;
  const X = scaleTo(o.zDom, o.rect.x0, o.rect.x1);
  const Y = scaleTo(o.yDom, o.rect.y0, o.rect.y1);
  const lo = Math.max(o.zDom[0] + 0.1, (o.yDom[0] - m) / s);
  const hi = Math.min(o.zDom[1] - 0.1, (o.yDom[1] - m) / s);
  const idx = thinIndices(n);
  const size = idx.length > 60 ? 0.14 : 0.3;
  const items: BlockItem[] = idx.map((i) => ({ key: `${o.id}${i}`, pos: [X(z[i]), Y(o.sorted[i]), 0.05], size: [size, size, 0.1], color: o.color ?? 'orange', opacity: op, tags: ['sesja'] }));
  return [
    { kind: 'axis', id: `${o.id}-x`, from: [o.rect.x0, o.rect.y0, 0], to: [o.rect.x1, o.rect.y0, 0], ticks: axisTicks(o.zDom, o.tickCount ?? 5, fmtNum), ...(o.titleX ? { title: o.titleX } : {}), opacity: op },
    { kind: 'axis', id: `${o.id}-y`, from: [o.rect.x0, o.rect.y0, 0], to: [o.rect.x0, o.rect.y1, 0], ticks: axisTicks(o.yDom, 4, fmtNum), tickDir: [-1, 0, 0], ...(o.titleY ? { title: o.titleY } : {}), opacity: op },
    { kind: 'lines', id: `${o.id}-ref`, series: [{ key: 'ref', points: [[X(lo), Y(m + s * lo), 0.02], [X(hi), Y(m + s * hi), 0.02]], color: 'ink', width: 2, opacity: op }] },
    { kind: 'blocks', id: `${o.id}-pts`, shape: 'box', items },
  ];
}

// ───────────────────────────── górny pas karty ─────────────────────────────

export interface View {
  /** 0 na ekranie pytania, 1 później */
  dataVis: number;
  /** postęp od histogramu do wykresu kwantyl–kwantyl */
  qq: number;
  /** krycie prostej odniesienia */
  ref: number;
  /** podpis kwadratu korelacji */
  r2: number;
  /** wygaszenie wykresu kwantyl–kwantyl (krok Lillieforsa) */
  qqOut: number;
  /** krycie schodków i krzywej */
  stVis: number;
  /** krycie odcinka D */
  dSeg: number;
  /** krycie histogramów D (środkowy pas) */
  dVis: number;
  /** ile symulacji D narysowano */
  dCount: number;
  /** krycie zestawienia zestawów */
  cmp: number;
  showB: boolean;
}

/** Widok statyczny kroku (z kontekstu karty). */
export function viewOf(c: CardCtx<Data>): View {
  const lil = c.stepId === 'lilliefors';
  return {
    dataVis: c.index >= 1 ? 1 : 0,
    qq: c.reached('qq') ? 1 : 0,
    ref: c.reached('qq') ? 1 : 0,
    r2: c.reached('shapiro') ? 1 : 0,
    qqOut: lil ? 1 : 0,
    stVis: lil ? 1 : 0,
    dSeg: lil ? 1 : 0,
    dVis: lil ? 1 : 0,
    dCount: WORLD_N,
    cmp: c.reached('duza') ? 1 : 0,
    showB: c.stepId === 'duza' && c.env.params[PARAM_B] === true,
  };
}

const HIST_STEP = 0.5;

export function sceneActors(c: CardCtx<Data>, v: View = viewOf(c)): ActorSpec[] {
  return [...topActors(c.data, v), ...middleActors(c.data, v)];
}

/** Kafelki sesji zestawu A: histogram (kafelki w stosach co 0,5 ms) ↔ punkty wykresu kwantyl–kwantyl (po numerze w posortowanej próbie). */
function aBlocks(sorted: Float64Array, v: View): BlockItem[] {
  const P = TOP_PLOT;
  const Xh = scaleTo(A_Y, P.x0, P.x1);
  const Xq = scaleTo(A_Z, P.x0, P.x1);
  const Yq = scaleTo(A_Y, P.y0, P.y1);
  const z = positions(sorted.length);
  const size = 0.34;
  const ranks = new Map<number, number>();
  const vis = v.dataVis * (1 - v.qqOut) * (v.showB ? 0 : 1);
  return Array.from(sorted, (val, i) => {
    const bin = Math.floor((val - A_Y[0]) / HIST_STEP + 1e-9);
    const r = ranks.get(bin) ?? 0;
    ranks.set(bin, r + 1);
    const hist: Vec3 = [Xh(A_Y[0] + (bin + 0.5) * HIST_STEP), P.y0 + size / 2 + r * size, 0.05];
    const qq: Vec3 = [Xq(z[i]), Yq(val), 0.05];
    const e = clamp01(v.qq);
    return { key: `s${i}`, pos: lerp3(hist, qq, e), size: [size, size, 0.1], color: 'orange', opacity: vis, tags: i >= sorted.length - WEAK_COUNT ? ['sesja', 'slabe'] : ['sesja'], info: `sesja ${i + 1} od najszybszej: ${fmtFixed(val, 1)} ms` } as BlockItem;
  });
}

function topActors(data: Data, v: View): ActorSpec[] {
  const P = TOP_PLOT;
  const sorted = sortedOf(data.a);
  const n = sorted.length;
  const Xh = scaleTo(A_Y, P.x0, P.x1);
  const Yp = scaleTo([0, 1], P.y0, P.y1);
  const st = lilliefors(sorted);
  const aVis = (1 - v.qqOut) * (v.showB ? 0 : 1) * v.dataVis;
  const msAxis = v.dataVis * Math.max((1 - v.qq) * (1 - v.qqOut), v.stVis);
  const zAxis = v.dataVis * v.qq * aVis;
  const ticksP: AxisTick[] = [0, 0.5, 1].map((p) => ({ t: p, label: fmtNum(p) }));

  // schodki: 2n + 2 punktów (stała liczba)
  const stairs: Vec3[] = [[P.x0, Yp(0), 0.03]];
  for (let i = 0; i < n; i++) stairs.push([Xh(sorted[i]), Yp(i / n), 0.03], [Xh(sorted[i]), Yp((i + 1) / n), 0.03]);
  stairs.push([P.x1, Yp(1), 0.03]);
  const curve: Vec3[] = Array.from({ length: 61 }, (_, k) => {
    const x = A_Y[0] + ((A_Y[1] - A_Y[0]) * k) / 60;
    return [Xh(x), Yp(normalCurve(x, st.mean, st.sd)), 0.04] as Vec3;
  });
  const m = st.mean;
  const s = st.sd;
  const zLo = Math.max(A_Z[0] + 0.1, (A_Y[0] - m) / s);
  const zHi = Math.min(A_Z[1] - 0.1, (A_Y[1] - m) / s);
  const Xq = scaleTo(A_Z, P.x0, P.x1);
  const Yq = scaleTo(A_Y, P.y0, P.y1);
  const refOp = v.ref * aVis;
  const dx = Xh(st.at);

  const labels: LabelItem[] = [
    { key: 'r2', pos: [P.x1, P.y0 + 0.5, 0], text: `kwadrat korelacji ${fmtFixed(setStats(v.showB ? data.b : data.a).r2, R2_DIGITS)}`, style: 'value', color: 'ink', anchor: 'right', tags: ['r2'], opacity: v.r2 * v.dataVis * (1 - v.qqOut) },
    { key: 'd', pos: [dx + 0.2, Yp((st.stair + st.curve) / 2), 0], text: `D = ${fmtFixed(st.D, 3)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['d'], opacity: v.dSeg * v.stVis },
    { key: 'leg-st', pos: [P.x1, P.y0 + 1.15, 0], text: 'schodki danych', style: 'muted', color: 'orange', anchor: 'right', opacity: v.stVis },
    { key: 'leg-cu', pos: [P.x1, P.y0 + 0.5, 0], text: 'krzywa normalna z danych', style: 'muted', color: 'ink', anchor: 'right', opacity: v.stVis },
  ];

  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'ax-ms', from: [P.x0, P.y0, 0], to: [P.x1, P.y0, 0], ticks: axisTicks(A_Y, 5, fmtNum), title: 'czas klatki sesji (ms)', opacity: msAxis },
    { kind: 'axis', id: 'ax-z', from: [P.x0, P.y0, 0], to: [P.x1, P.y0, 0], ticks: axisTicks(A_Z, 5, fmtNum), title: 'położenie w idealnym dzwonie', opacity: zAxis },
    { kind: 'axis', id: 'ay-ms', from: [P.x0, P.y0, 0], to: [P.x0, P.y1, 0], ticks: axisTicks(A_Y, 4, fmtNum), tickDir: [-1, 0, 0], title: 'czas klatki (ms)', opacity: zAxis },
    { kind: 'axis', id: 'ay-p', from: [P.x0, P.y0, 0], to: [P.x0, P.y1, 0], ticks: ticksP, tickDir: [-1, 0, 0], title: 'odsetek sesji', opacity: v.stVis },
    { kind: 'blocks', id: 'dane', shape: 'box', items: aBlocks(sorted, v) },
    {
      kind: 'lines',
      id: 'top-lines',
      series: [
        { key: 'ref', points: [[Xq(zLo), Yq(m + s * zLo), 0.02], [Xq(zHi), Yq(m + s * zHi), 0.02]], color: 'ink', width: 2, opacity: refOp },
        { key: 'stairs', points: stairs, color: 'orange', width: 3, tags: ['d'], opacity: v.stVis },
        { key: 'curve', points: curve, color: 'ink', width: 2, tags: ['d'], opacity: v.stVis },
        { key: 'dseg', points: [[dx, Yp(st.curve), 0.06], [dx, Yp(st.stair), 0.06]], color: 'accent', width: 5, tags: ['d'], opacity: v.dSeg * v.stVis },
      ],
    },
    { kind: 'labels', id: 'top-labels', items: labels },
    ...qqActors({ id: 'qqb', sorted: sortedOf(data.b), rect: P, zDom: B_Z, yDom: B_Y, titleX: 'położenie w idealnym dzwonie', titleY: 'czas klatki (ms)', opacity: v.showB ? 1 : 0 }),
  ];
  return actors;
}

// ───────────────────────────── środkowy pas ─────────────────────────────

const D_DOMAIN: [number, number] = [0, 0.4];
const D_BINS = 32;

function dCounts(seq: Float64Array, k: number): number[] {
  const out = new Array<number>(D_BINS).fill(0);
  for (let i = 0; i < Math.min(k, seq.length); i++) {
    const b = Math.floor(((seq[i] - D_DOMAIN[0]) / (D_DOMAIN[1] - D_DOMAIN[0])) * D_BINS);
    if (b >= 0 && b < D_BINS) out[b]++;
  }
  return out;
}

/** Środkowy pas karty (histogramy D i zestawienie zestawów); `M` — inny pas, gdy ten sam obraz stoi w pułapce. */
export function middleActors(data: Data, v: View, M: Rect = MID): ActorSpec[] {
  // świat Lillieforsa liczymy dopiero, gdy histogramy są widoczne (w kroku Lillieforsa jest już policzony w apply)
  const w = v.dVis > 0 ? lillieforsWorld(N_A) : null;
  const st = lilliefors(data.a);
  const axisY = M.y0 + 0.9;
  const topY = M.y1 - 0.8;
  const H = topY - axisY;
  const X = scaleTo(D_DOMAIN, M.x0, M.x1);
  const k = Math.max(1, v.dCount);
  const none = new Float64Array(0);
  const fitSeq = w ? w.fittedSeq : none;
  const fixSeq = w ? w.fixedSeq : none;
  const maxShare = w ? Math.max(...dCounts(fitSeq, fitSeq.length), ...dCounts(fixSeq, fixSeq.length)) / fitSeq.length : 1;
  const fit = dCounts(fitSeq, k);
  const fix = dCounts(fixSeq, k);
  const hOf = (c: number): number => Math.min(1.1, c / k / maxShare) * H;
  const binW = (M.x1 - M.x0) / D_BINS;
  const fitItems: BlockItem[] = fit.map((c, i) => {
    const h = Math.max(hOf(c), 0.001);
    return { key: `df${i}`, pos: [M.x0 + (i + 0.5) * binW, axisY + h / 2, 0], size: [binW * 0.92, h, 0.05], color: 'blueSoft', opacity: c > 0 ? 0.85 * v.dVis : 0, tags: ['symulacja'] };
  });
  const outline: Vec3[] = [[M.x0, axisY, 0.02]];
  fix.forEach((c, i) => outline.push([M.x0 + i * binW, axisY + hOf(c), 0.02], [M.x0 + (i + 1) * binW, axisY + hOf(c), 0.02]));
  outline.push([M.x1, axisY, 0.02]);
  const ksC = ksCritical(N_A);
  const critFit = w ? w.crit : ksC / 1.5; // przed krokiem Lillieforsa histogramy są niewidoczne
  const vline = (d: number, color: Color, key: string, dashed: boolean): { key: string; points: Vec3[]; color: Color; width: number; dashed: boolean; opacity: number } => ({
    key,
    points: [[X(d), axisY, 0.04], [X(d), topY, 0.04]],
    color,
    width: dashed ? 2 : 3,
    dashed,
    opacity: v.dVis,
  });
  const dTicks: AxisTick[] = [
    { t: 0, label: '0' },
    { t: 0.1 / D_DOMAIN[1], label: fmtNum(0.1) },
    { t: critFit / D_DOMAIN[1], label: fmtFixed(critFit, 3) },
    { t: ksC / D_DOMAIN[1], label: fmtFixed(ksC, 3) },
    { t: 1, label: fmtNum(D_DOMAIN[1]) },
  ];
  const lines = [
    `D z dopasowaną krzywą`,
    `D z krzywą z góry`,
  ];
  const s = sortedOf(data.a);
  const sd0 = setStats(data.a);
  const rows: Array<[string, string, Color]> = [
    [`zestaw A, ${s.length} sesji: W = ${fmtFixed(sd0.W, W_DIGITS)}, p = ${fmtPSci(sd0.p)}`, 'a1', v.showB ? 'muted' : 'ink'],
    [`skośność ${fmtFixed(sd0.skew, 2)}, kwadrat korelacji ${fmtFixed(sd0.r2, R2_DIGITS)}`, 'a2', v.showB ? 'muted' : 'ink'],
  ];
  const sb = setStats(data.b);
  rows.push([`zestaw B, ${fmtInt(sb.n)} sesji: W = ${fmtFixed(sb.W, W_DIGITS)}, p = ${fmtPSci(sb.p)}`, 'b1', v.showB ? 'ink' : 'muted'], [`skośność ${fmtFixed(sb.skew, 2)}, kwadrat korelacji ${fmtFixed(sb.r2, R2_DIGITS)}`, 'b2', v.showB ? 'ink' : 'muted']);
  const cmpLabels: LabelItem[] = rows.map(([text, key, color], i) => ({ key, pos: [M.x0, M.y1 - 0.45 - i * 0.65, 0], text, style: 'muted', color, anchor: 'left', opacity: v.cmp }));
  return [
    { kind: 'axis', id: 'd-axis', from: [M.x0, axisY, 0], to: [M.x1, axisY, 0], ticks: dTicks, opacity: v.dVis },
    { kind: 'blocks', id: 'd-fit', shape: 'box', items: fitItems },
    {
      kind: 'lines',
      id: 'd-lines',
      series: [
        { key: 'fixed', points: outline, color: 'neutral', width: 2, opacity: v.dVis },
        vline(st.D, 'accent', 'obs', false),
        vline(critFit, 'blue', 'crit-fit', true),
        vline(ksC, 'neutral', 'crit-ks', true),
      ],
    },
    {
      kind: 'labels',
      id: 'd-labels',
      items: [
        { key: 'leg-fit', pos: [M.x0, M.y1 - 0.3, 0], text: lines[0], style: 'muted', color: 'blue', anchor: 'left', opacity: v.dVis },
        { key: 'leg-fix', pos: [M.x1, M.y1 - 0.3, 0], text: lines[1], style: 'muted', color: 'neutral', anchor: 'right', opacity: v.dVis },
      ],
    },
    { kind: 'labels', id: 'cmp-labels', items: cmpLabels },
  ];
}

/** Postęp animacji kroku Lillieforsa: kolejno wygaszenie wykresu kwantyl–kwantyl, schodki z krzywą, odcinek D, narastające histogramy. */
export function lillieforsView(next: View, t: number): View {
  const total = next.dCount;
  return {
    ...next,
    qqOut: phase(t, 0, 0.25),
    stVis: phase(t, 0.25, 0.45),
    dSeg: phase(t, 0.45, 0.55),
    dVis: phase(t, 0.4, 0.5),
    dCount: Math.max(1, Math.round(total * Math.pow(clamp01((t - 0.5) / 0.5), 2.2))),
  };
}
