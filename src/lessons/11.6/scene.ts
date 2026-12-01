import { lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec } from '../../engine/types';
import { ALPHA, BINS, type DayStats, type History, MARGIN, type Split, binsOf, rateOf, testSplit } from './model';

// Kadr kroków i piaskownicy (684 × 631 px): góra — historia dni, dół — histogram wartości p.
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20, viewWidth: 21.7 };
/** Sam histogram (pułapki: 667 × 450 px). */
export const CAM_HIST: CameraSpec = { mode: 'ortho', position: [0, -5.6, 20], target: [0, -5.6, 0], viewHeight: 14.6, viewWidth: 21.7 };
/** Sama historia (zadania: 624 × 470 px). */
export const CAM_TOP: CameraSpec = { mode: 'ortho', position: [0, 4.6, 20], target: [0, 4.6, 0], viewHeight: 16.4, viewWidth: 21.7 };

const X0 = -7.2, X1 = 10.2, AX = -7.5;
const MS_LO = 12, MS_HI = 28, T_LO = 0.9, T_H = 7.4;
const H_BASE = -7.9, H_H = 5.0;
const MAX_DOTS = 2400;
const yMs = (ms: number): number => T_LO + ((Math.min(MS_HI, Math.max(MS_LO, ms)) - MS_LO) / (MS_HI - MS_LO)) * T_H;
const xDay = (d: number, days: number): number => X0 + (d / days) * (X1 - X0);

/** Różnica i jej zapis liczone z pokazanych (zaokrąglonych) średnich — scena i wzór mówią to samo. */
export const rnd = (x: number, k: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** k * (1 + Number.EPSILON))) / 10 ** k;
export const r2 = (x: number): number => rnd(x, 2);
/** Odsetek w całych procentach (zaokrąglenie „od połowy w górę”, jak w sprawdzaniu działań). */
export const pctOf = (r: number): string => fmtPct(rnd(r * 100, 0) / 100, 0);
export const shownDiff = (s: Split): number => r2(r2(s.m2) - r2(s.m1));
export const diffText = (s: Split): string => `${fmtSigned(shownDiff(s), 2)} ms`;
/** „p = 0,010” albo „p < 0,001”. */
export const pEq = (p: number): string => (fmtP(p).startsWith('<') ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);

export interface TopOpts {
  date: number | null;
  /** 0 = kropki-sesje na swoich miejscach, 1 = ściągnięte do średnich dni. */
  collapse?: number;
  /** Widoczność klocków-średnich dni (0…1). */
  blocks?: number;
  /** Pokaż kropki (po kroku z dniami znikają). */
  dots?: boolean;
}

/** Ile kropek na dzień rysujemy (piaskownica: najwyżej ok. 2 400 kropek razem). */
export const dotsPerDay = (h: DayStats): number => Math.min(h.perDay, Math.max(1, Math.floor(MAX_DOTS / h.days)));
export const clippedCount = (h: History): number => {
  const k = dotsPerDay(h);
  let c = 0;
  for (let d = 0; d < h.days; d++) for (let j = 0; j < k; j++) { const v = h.sessions[d * h.perDay + j]; if (v < MS_LO || v > MS_HI) c++; }
  return c;
};

export function topActors(h: History, o: TopOpts): ActorSpec[] {
  const days = h.days, dx = (X1 - X0) / days, collapse = o.collapse ?? 0, k = dotsPerDay(h);
  const side = (d: number): 'blue' | 'orange' | 'neutral' => (o.date === null ? 'neutral' : d < o.date ? 'blue' : 'orange');
  const actors: ActorSpec[] = [];
  for (let d = 5; d < days; d += 7) {
    const w = Math.min(2, days - d) * dx;
    actors.push({ kind: 'plane', id: `weekend-${d}`, center: [xDay(d, days) + w / 2, T_LO + T_H / 2, -0.3], size: [w, T_H], normal: 'z', color: 'grid', opacity: 0.45, tags: ['weekend'] });
  }
  const weekTicks = Array.from({ length: Math.floor(days / 7) + 1 }, (_, i) => ({ t: (i * 7) / days, label: fmtInt(i * 7) }));
  actors.push(
    { kind: 'axis', id: 'os-ms', from: [AX, T_LO, 0], to: [AX, T_LO + T_H, 0], ticks: axisTicks([MS_LO, MS_HI], 4, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-dni', from: [X0, T_LO, 0], to: [X1, T_LO, 0], ticks: weekTicks, title: 'dzień' },
  );
  if (o.dots !== false) {
    const items: BlockItem[] = [];
    for (let d = 0; d < days; d++) {
      const cx = xDay(d + 0.5, days), cy = yMs(h.mean[d]);
      for (let j = 0; j < k; j++) {
        const i = d * h.perDay + j;
        items.push({ key: `s${i}`, pos: [lerp(cx + h.jitter[i] * dx, cx, collapse), lerp(yMs(h.sessions[i]), cy, collapse), 0], size: [0.07, 0.07, 0.07], color: side(d), opacity: 0.55 * (1 - 0.6 * collapse), tags: ['sesja'] });
      }
    }
    actors.push({ kind: 'blocks', id: 'sesje', shape: 'sphere', items });
  }
  if ((o.blocks ?? 0) > 0) {
    actors.push({ kind: 'blocks', id: 'dni', shape: 'box', items: h.mean.map((m, d) => ({
      key: `d${d}`, pos: [xDay(d + 0.5, days), yMs(m), 0.1], size: [dx * 0.8, 0.22, 0.1], color: side(d), opacity: o.blocks, tags: ['dzien'], info: `dzień ${d}: ${fmtFixed(m, 2)} ms`,
    })) });
  }
  actors.push({ kind: 'lines', id: 'srednie-dni', series: [{ key: 'm', points: h.mean.map((m, d) => [xDay(d + 0.5, days), yMs(m), 0.15]), color: 'ink', width: 1.5, opacity: 0.8, tags: ['dzien'] }] });
  if (o.date !== null) {
    const s = testSplit(h, o.date, 'sesje'), xd = xDay(o.date, days), y1 = yMs(r2(s.m1)), y2 = yMs(r2(s.m2));
    // podpisy po tej stronie linii, gdzie jest więcej miejsca
    const dir = o.date <= days / 2 ? 1 : -1, side1 = dir > 0 ? 'left' as const : 'right' as const;
    const labels: LabelItem[] = [
      { key: 'data', pos: [xd + 0.2 * dir, T_LO + T_H - 0.35, 0.3], text: `fałszywa data: dzień ${fmtInt(o.date)}`, style: 'value', color: 'accent', anchor: side1, tags: ['data'] },
      { key: 'roznica', pos: [xd + 0.3 * dir, (y1 + y2) / 2 + 1.1, 0.3], text: `różnica ${diffText(s)}`, style: 'value', color: 'accent', anchor: side1, tags: ['roznica'] },
    ];
    actors.push(
      { kind: 'lines', id: 'data', series: [{ key: 'd', points: [[xd, T_LO, 0.3], [xd, T_LO + T_H, 0.3]], color: 'accent', width: 2, dashed: true, tags: ['data'] }] },
      { kind: 'lines', id: 'okresy', series: [
        { key: 'przed', points: [[X0, y1, 0.25], [xd, y1, 0.25]], color: 'blue', width: 3, tags: ['przed'] },
        { key: 'po', points: [[xd, y2, 0.25], [X1, y2, 0.25]], color: 'orange', width: 3, tags: ['po'] },
        { key: 'klamra', points: [[xd + 0.15, y1, 0.3], [xd + 0.15, y2, 0.3]], color: 'accent', width: 4, tags: ['roznica'] },
      ] },
      { kind: 'labels', id: 'podpisy-gora', items: labels },
    );
  }
  return actors;
}

const UNIT_NAME: Record<string, string> = { sesje: 'test na sesjach', dni: 'test na dniach', nw: 'dni, błędy Neweya–Westa' };
export const unitName = (u: string): string => UNIT_NAME[u];

/** Najwyższy słupek osi histogramu: co najmniej 20%, zaokrąglony w górę do 10%. */
export const histMax = (ps: readonly number[]): number => {
  const b = binsOf(ps), top = ps.length ? Math.max(...b) / ps.length : 0;
  return Math.max(0.2, Math.ceil(top * 10 - 1e-9) / 10);
};

export interface HistOpts { ps: readonly number[]; unit: string; yMax: number; total?: number; mix?: { ps: readonly number[]; t: number }; note?: string }

/** Histogram wartości p z kolejnych fałszywych dat; pierwszy koszyk (p < 0,05) w kolorze akcentu. */
export function histActors(o: HistOpts): ActorSpec[] {
  const n = o.ps.length, bins = binsOf(o.ps), w = (X1 - X0) / BINS;
  const mixBins = o.mix ? binsOf(o.mix.ps) : null, mixN = o.mix?.ps.length ?? 0;
  const frac = (i: number): number => {
    const a = n ? bins[i] / n : 0;
    return mixBins && mixN ? lerp(a, mixBins[i] / mixN, o.mix!.t) : a;
  };
  const yOf = (f: number): number => H_BASE + (Math.min(f, o.yMax) / o.yMax) * H_H;
  const rate = o.mix ? lerp(rateOf(o.ps), rateOf(o.mix.ps), o.mix.t) : rateOf(o.ps);
  const fracTicks = axisTicks([0, o.yMax], 4, (v) => fmtPct(v, 0));
  const items: BlockItem[] = bins.map((c, i) => {
    const h = Math.max(0.001, yOf(frac(i)) - H_BASE);
    return { key: `k${i}`, pos: [X0 + (i + 0.5) * w, H_BASE + h / 2, 0], size: [w * 0.85, h, 0.1], color: i === 0 ? 'accent' : 'blueSoft', tags: [i === 0 ? 'alarmy' : 'p'],
      info: `p od ${fmtNum(i / BINS)} do ${fmtNum((i + 1) / BINS)}: ${fmtCount(c, 'data', 'daty', 'dat')}` };
  });
  const head = n === 0 ? 'fałszywe alarmy: —' : `fałszywe alarmy: ${pctOf(rate)}`;
  const sub = o.note ?? (n === 0 ? 'brak dat' : `${unitName(o.unit)}, ${fmtCount(o.total ?? n, 'data', 'daty', 'dat')}`);
  return [
    { kind: 'axis', id: 'os-p', from: [X0, H_BASE, 0], to: [X1, H_BASE, 0], ticks: [0, 0.25, 0.5, 0.75, 1].map((t) => ({ t, label: fmtNum(t) })), title: 'wartość p' },
    { kind: 'axis', id: 'os-udzial', from: [AX, H_BASE, 0], to: [AX, H_BASE + H_H, 0], ticks: fracTicks, tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'koszyki', shape: 'box', items },
    { kind: 'lines', id: 'obietnica', series: [{ key: 'p5', points: [[X0, yOf(ALPHA), 0.2], [X1, yOf(ALPHA), 0.2]], color: 'muted', width: 2, dashed: true, tags: ['obietnica'] }] },
    { kind: 'labels', id: 'podpisy-dol', items: [
      { key: 'odsetek', pos: [X1, H_BASE + H_H + 1.25, 0.3], text: head, style: 'title', color: 'accent', anchor: 'right', tags: ['alarmy'] },
      { key: 'jednostka', pos: [X1, H_BASE + H_H + 0.45, 0.3], text: sub, style: 'muted', anchor: 'right', tags: ['alarmy'] },
      { key: 'piec', pos: [X1, yOf(ALPHA) + 0.35, 0.3], text: 'obietnica progu: 5% w każdym koszyku', style: 'muted', anchor: 'right', tags: ['obietnica'] },
    ] },
  ];
}

export const scene = (actors: ActorSpec[], caption: string, overlays?: OverlaySpec[], camera: CameraSpec = CAM): SceneSpec => ({ camera, actors, caption, ...(overlays ? { overlays } : {}) });
export const marginText = (days: number): string => `${fmtInt(MARGIN)}–${fmtInt(days - MARGIN)}`;
