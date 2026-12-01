/**
 * Lekcja 5.23 — scena płaska, cztery panele: liczebność (rozkład liczby sesji zdrowego samplera, pas 95%,
 * znacznik próby), skład (pary słupków całość / próba, wkłady do chi-kwadrat, „termometr” z granicą 5,99,
 * opcjonalnie para „awarie”), rozkład (schodki długości sesji: całość / próba, odstęp `accent`) oraz wykres
 * kontrolny (dni w pasie ± 3 rozrzuty i pod nim linia sumy odchyleń z lejkiem ± 3 rozrzuty sumy).
 * Kolory części 5: niebieski — całość, pomarańczowy — próba, `accent` — granice, `ink` — środek.
 */
import { clamp01 } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { binomialCdf } from '../../stats/dist';
import { ecdfAtSorted } from '../../stats/describe';
import { BAND_K, CHI_LIMIT, HW_NAMES, type Pop, band95 } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20, viewWidth: 22 };
const XA = -7.8, XR = 9.5, Y0 = -5, H = 12;
const scene = (actors: ActorSpec[], caption: string, overlays?: SceneSpec['overlays']): SceneSpec => ({ camera: CAM, actors, caption, ...(overlays ? { overlays } : {}) });
export const fmtChi = (x: number): string => (Number.isFinite(x) ? fmtFixed(x, 2) : '—');
export const fmtShare = (x: number): string => (Number.isFinite(x) ? fmtPct(x, 1) : '—');
export const fmtCrash = (x: number): string => (Number.isFinite(x) ? fmtPct(x, 2) : '—');

// ───────────────────────── skład ─────────────────────────
const S_MAX = 0.8, PAIR_X = [-5.2, -2.2, 0.8], CRASH_X = 4.2, TH_X = 8, TH_MAX = 20;
const yS = (s: number): number => Y0 + (Math.min(s, S_MAX) / S_MAX) * H;
const yChi = (v: number): number => Y0 + (Math.min(v, TH_MAX) / TH_MAX) * H;
export interface SkladOpts {
  /** Udziały klas w całości. */ shares: readonly number[];
  /** Liczebności klas w próbie (null — próby jeszcze nie ma). */ obs: readonly number[] | null;
  /** Wkłady do chi-kwadrat i termometr. */ chi: { parts: readonly number[]; stat: number } | null;
  /** Para „awarie”: odsetek w całości i w próbie. */ crash: { pop: number; sample: number } | null;
  grow?: number;
}
export function skladActors(o: SkladOpts): ActorSpec[] {
  const g = o.grow ?? 1, nObs = o.obs ? o.obs.reduce((a, b) => a + b, 0) : 0;
  const bars: BlockItem[] = [], labels: LabelItem[] = [];
  const bar = (key: string, x: number, s: number, color: 'blue' | 'orange', info: string, tag: string): void => {
    const h = Math.max(0.001, yS(Number.isFinite(s) ? s : 0) - Y0);
    bars.push({ key, pos: [x, Y0 + h / 2, 0], size: [0.9, h, 0.2], color, tags: [tag], info });
  };
  o.shares.forEach((s, k) => {
    bar(`c${k}`, PAIR_X[k] - 0.5, s, 'blue', `${HW_NAMES[k]} w całości: ${fmtShare(s)}`, 'calosc');
    labels.push({ key: `n${k}`, pos: [PAIR_X[k], Y0 - 0.6, 0.2], text: HW_NAMES[k], style: 'normal' });
    if (o.obs) {
      const sh = nObs > 0 ? o.obs[k] / nObs : 0;
      bar(`p${k}`, PAIR_X[k] + 0.5, sh * g, 'orange', `${HW_NAMES[k]} w próbie: ${fmtShare(sh)}`, 'proba');
      if (o.chi && g >= 1) labels.push({ key: `w${k}`, pos: [PAIR_X[k], Math.max(yS(s), yS(sh)) + 0.5, 0.2], text: fmtChi(o.chi.parts[k]), style: 'value', color: 'orange', tags: ['wklad'] });
    }
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-udzial', from: [XA, Y0, 0], to: [XA, Y0 + H, 0], ticks: axisTicks([0, S_MAX], 4, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: 'udział sesji' },
  ];
  if (o.crash) {
    bar('ac', CRASH_X - 0.5, o.crash.pop, 'blue', `awarie w całości: ${fmtCrash(o.crash.pop)}`, 'awarie');
    bar('ap', CRASH_X + 0.5, o.crash.sample * g, 'orange', `awarie w próbie: ${fmtCrash(o.crash.sample)}`, 'awarie');
    labels.push({ key: 'an', pos: [CRASH_X, Y0 - 0.6, 0.2], text: 'awarie', style: 'normal' },
      { key: 'av', pos: [CRASH_X, Y0 - 1.8, 0.2], text: `${fmtCrash(o.crash.pop)} → ${fmtCrash(o.crash.sample)}`, style: 'value', color: 'orange', tags: ['awarie'] });
  }
  if (o.chi) {
    const v = o.chi.stat * g;
    bars.push({ key: 'th', pos: [TH_X, Y0 + Math.max(0.001, yChi(v) - Y0) / 2, 0], size: [0.7, Math.max(0.001, yChi(v) - Y0), 0.2], color: 'orange', tags: ['chi'], info: `chi-kwadrat ${fmtChi(o.chi.stat)}` });
    actors.push(
      { kind: 'plane', id: 'rurka', center: [TH_X, Y0 + H / 2, -0.1], size: [0.9, H], normal: 'z', color: 'grid', opacity: 0.35, outline: true },
      { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[TH_X - 0.6, yChi(CHI_LIMIT), 0.3], [TH_X + 0.6, yChi(CHI_LIMIT), 0.3]], color: 'accent', width: 3, tags: ['granica'] }] },
    );
    labels.push({ key: 'gl', pos: [TH_X - 0.7, yChi(CHI_LIMIT), 0.2], text: `granica ${fmtChi(CHI_LIMIT)}`, style: 'muted', anchor: 'right', tags: ['granica'] },
      { key: 'cl', pos: [TH_X, Y0 + H + 0.6, 0.2], text: g >= 1 ? `chi-kwadrat ${fmtChi(o.chi.stat)}` : 'chi-kwadrat', style: 'value', color: 'orange', tags: ['chi'] });
  }
  actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items: bars }, { kind: 'labels', id: 'podpisy', items: labels });
  return actors;
}
export const skladScene = (o: SkladOpts, caption: string, overlays?: SceneSpec['overlays']): SceneSpec => scene(skladActors(o), caption, overlays);

// ───────────────────────── liczebność ─────────────────────────
const K_BINS = 49;
interface Hist { lo: number; w: number; mass: number[]; band: [number, number] }
const histCache = new Map<string, Hist>();
function histOf(n: number, rate: number): Hist {
  const key = `${n}/${rate}`, hit = histCache.get(key);
  if (hit) return hit;
  const e = n * rate, sd = Math.sqrt(n * rate * (1 - rate)), w = Math.max(1, Math.round((9 * sd) / K_BINS));
  const lo = Math.max(0, Math.round(e) - Math.floor(K_BINS / 2) * w - Math.floor(w / 2));
  const mass = Array.from({ length: K_BINS }, (_, k) => binomialCdf(lo + (k + 1) * w - 1, n, rate) - (lo + k * w > 0 ? binomialCdf(lo + k * w - 1, n, rate) : 0));
  const h: Hist = { lo, w, mass, band: band95(n, rate) };
  histCache.set(key, h);
  return h;
}
export function countScene(n: number, rate: number, obs: number | null, obsLabel: string, caption: string): SceneSpec {
  const h = histOf(n, rate), hi = h.lo + K_BINS * h.w, maxM = Math.max(...h.mass), HH = 10;
  const xOf = (v: number): number => XA + ((Math.min(Math.max(v, h.lo), hi) - h.lo) / (hi - h.lo)) * (XR - XA);
  const bw = (XR - XA) / K_BINS;
  const items: BlockItem[] = h.mass.map((m, k) => {
    const hh = Math.max(0.001, (m / maxM) * HH);
    const a = h.lo + k * h.w;
    return { key: `h${k}`, pos: [XA + (k + 0.5) * bw, Y0 + hh / 2, 0], size: [bw * 0.9, hh, 0.2], color: 'blueSoft', tags: ['rozklad'], info: h.w > 1 ? `${fmtInt(a)}–${fmtInt(a + h.w - 1)} sesji: ${fmtPct(m, 1)} dni` : `${fmtInt(a)} sesji: ${fmtPct(m, 1)} dni` };
  });
  const [b0, b1] = h.band, xb0 = xOf(b0 - 0.5), xb1 = xOf(b1 + 0.5);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-liczba', from: [XA, Y0, 0], to: [XR, Y0, 0], ticks: axisTicks([h.lo, hi], 5, fmtInt), title: 'sesji w próbie' },
    { kind: 'plane', id: 'pas', center: [(xb0 + xb1) / 2, Y0 + (HH + 1) / 2, -0.1], size: [xb1 - xb0, HH + 1], normal: 'z', color: 'accent', opacity: 0.15, tags: ['pas'] },
    { kind: 'blocks', id: 'histogram', shape: 'box', items },
    { kind: 'lines', id: 'srodek', series: [{ key: 'e', points: [[xOf(n * rate), Y0, 0.2], [xOf(n * rate), Y0 + HH + 1, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['oczekiwane'] }] },
  ];
  const labels: LabelItem[] = [{ key: 'pas', pos: [(xb0 + xb1) / 2, Y0 + HH + 2.4, 0.2], text: `pas 95%: ${fmtInt(b0)}–${fmtInt(b1)}`, style: 'muted', tags: ['pas'] }];
  if (obs !== null) {
    const x = xOf(obs);
    actors.push({ kind: 'lines', id: 'znacznik', series: [{ key: 'o', points: [[x, Y0, 0.3], [x, Y0 + HH + 1, 0.3]], color: 'orange', width: 4, tags: ['proba'] }] });
    labels.push({ key: 'o', pos: [x, Y0 + HH + 1.4, 0.2], text: obsLabel, style: 'value', color: 'orange', anchor: x > 5 ? 'right' : x < -4 ? 'left' : 'center', tags: ['proba'] });
  }
  actors.push({ kind: 'labels', id: 'podpisy-liczby', items: labels });
  return scene(actors, caption);
}

// ───────────────────────── rozkład (schodki) ─────────────────────────
const X_MIN_MAX = 120, G = 241, YE = -5, HE = 11;
const xMin = (m: number): number => XA + (Math.min(Math.max(m, 0), X_MIN_MAX) / X_MIN_MAX) * (XR - XA);
const yF = (p: number): number => YE + clamp01(p) * HE;
const GRID = Array.from({ length: G }, (_, i) => (i / (G - 1)) * X_MIN_MAX);
const stepCache = new WeakMap<object, Vec3[]>();
function stepPoints(sorted: Float64Array, z: number): Vec3[] {
  const hit = stepCache.get(sorted);
  if (hit) return hit;
  const pts = GRID.map((m): Vec3 => [xMin(m), yF(ecdfAtSorted(sorted, m)), z]);
  stepCache.set(sorted, pts);
  return pts;
}
export function ecdfScene(pop: Pop, sample: Float64Array | null, gap: { d: number; at: number } | null, caption: string, overlays?: SceneSpec['overlays']): SceneSpec {
  const series: LineSeries[] = [{ key: 'c', points: stepPoints(pop.sorted, 0.1), color: 'blue', width: 3, tags: ['calosc'] }];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-dlugosc', from: [XA, YE, 0], to: [XR, YE, 0], ticks: axisTicks([0, X_MIN_MAX], 4, fmtInt), title: 'długość sesji [min]' },
    { kind: 'axis', id: 'os-odsetek', from: [XA, YE, 0], to: [XA, YE + HE, 0], ticks: axisTicks([0, 1], 4, (v) => fmtNum(v, 2)), tickDir: [-1, 0, 0], title: 'odsetek sesji' },
  ];
  const labels: LabelItem[] = [];
  if (sample) {
    const s = isSorted(sample) ? sample : Float64Array.from(sample).sort();
    series.push({ key: 'p', points: stepPoints(s, 0.2), color: 'orange', width: 3, tags: ['proba'] });
    if (gap && Number.isFinite(gap.d)) {
      const at = Math.min(gap.at, X_MIN_MAX), x = xMin(at), y1 = yF(ecdfAtSorted(pop.sorted, at)), y2 = yF(ecdfAtSorted(s, at));
      series.push({ key: 'g', points: [[x, y1, 0.3], [x, y2, 0.3]], color: 'accent', width: 5, tags: ['odstep'] });
      labels.push({ key: 'g', pos: [x + (x > 4 ? -0.4 : 0.4), Math.min(y1, y2) - 0.8, 0.3], text: `odstęp ${fmtFixed(gap.d, 3)}`, style: 'value', color: 'accent', anchor: x > 4 ? 'right' : 'left', tags: ['odstep'] });
    }
  }
  actors.push({ kind: 'lines', id: 'schodki', series }, { kind: 'labels', id: 'podpisy-schodkow', items: labels });
  return scene(actors, caption, overlays);
}
function isSorted(a: Float64Array): boolean {
  for (let i = 1; i < a.length; i++) if (a[i] < a[i - 1]) return false;
  return true;
}

// ───────────────────────── wykres kontrolny ─────────────────────────
export interface ControlOpts { days: readonly number[]; expected: number; varDay: number; showSum: boolean; grow?: number }
const YT0 = 1.4, YT1 = 8.4, YB0 = -7.4, YB1 = -1.6, XD0 = -7, XD1 = 9.6;
export function controlActors(o: ControlOpts): ActorSpec[] {
  const D = o.days.length, sd = Math.sqrt(o.varDay), lo = o.expected - 5 * sd, hi = o.expected + 5 * sd;
  const shown = Math.max(1, Math.ceil(clamp01(o.grow ?? 1) * D));
  const xDay = (d: number): number => XD0 + ((d - 1) / Math.max(1, D - 1)) * (XD1 - XD0);
  const yC = (v: number): number => YT0 + ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * (YT1 - YT0);
  const bLo = o.expected - BAND_K * sd, bHi = o.expected + BAND_K * sd, r = D > 40 ? 0.16 : 0.28;
  const dots: BlockItem[] = o.days.map((v, i) => ({ key: `d${i}`, pos: [xDay(i + 1), yC(v), 0.3], size: i < shown ? r : 0.001, color: 'orange', tags: ['dni'], info: `dzień ${i + 1}: ${fmtInt(v)} sesji` }));
  const dayLine: Vec3[] = o.days.map((_, i): Vec3 => { const j = Math.min(i, shown - 1); return [xDay(j + 1), yC(o.days[j]), 0.2]; });
  const tickStep = D > 40 ? 15 : 5;
  const dayTicks = [1, ...Array.from({ length: Math.floor(D / tickStep) }, (_, k) => (k + 1) * tickStep)].map((d) => ({ t: (d - 1) / (D - 1), label: fmtInt(d) }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-dni-g', from: [XA, YT0, 0], to: [XA, YT1, 0], ticks: axisTicks([lo, hi], 4, fmtInt), tickDir: [-1, 0, 0], title: 'sesji w próbie' },
    { kind: 'plane', id: 'pas-dni', center: [(XD0 + XD1) / 2, (yC(bLo) + yC(bHi)) / 2, -0.1], size: [XD1 - XD0 + 0.6, yC(bHi) - yC(bLo)], normal: 'z', color: 'accent', opacity: 0.18, tags: ['pas'] },
    { kind: 'lines', id: 'srodek-dni', series: [
      { key: 'e', points: [[XD0 - 0.3, yC(o.expected), 0.1], [XD1 + 0.3, yC(o.expected), 0.1]], color: 'ink', width: 2, tags: ['srodek'] },
      { key: 'l', points: dayLine, color: 'orange', width: 1, opacity: 0.5, tags: ['dni'] },
    ] },
    { kind: 'blocks', id: 'dni', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'podpisy-pasa', items: [{ key: 'b', pos: [XD0, yC(bHi) + 0.35, 0.3], text: `pas ${fmtInt(Math.round(bLo))}–${fmtInt(Math.round(bHi))}`, style: 'muted', anchor: 'left', tags: ['pas'] }] },
  ];
  if (o.showSum) {
    const cum: number[] = [];
    let s = 0;
    for (const v of o.days) cum.push((s += v - o.expected));
    const lim = BAND_K * Math.sqrt(D * o.varDay), cLo = Math.min(-lim, ...cum) * 1.08, cHi = Math.max(lim, ...cum) * 1.08;
    const yS2 = (v: number): number => YB0 + ((v - cLo) / (cHi - cLo)) * (YB1 - YB0);
    const funnel = (sign: number): Vec3[] => o.days.map((_, i): Vec3 => [xDay(i + 1), yS2(sign * BAND_K * Math.sqrt((i + 1) * o.varDay)), 0.1]);
    actors.push(
      { kind: 'axis', id: 'os-dni', from: [XD0, YB0, 0], to: [XD1, YB0, 0], ticks: dayTicks, title: 'dzień' },
      { kind: 'axis', id: 'os-suma', from: [XA, YB0, 0], to: [XA, YB1, 0], ticks: axisTicks([cLo, cHi], 4, fmtInt), tickDir: [-1, 0, 0], title: 'suma odchyleń' },
      { kind: 'lines', id: 'suma', series: [
        { key: 'z', points: [[XD0, yS2(0), 0.1], [XD1, yS2(0), 0.1]], color: 'ink', width: 2, tags: ['srodek'] },
        { key: 'f+', points: funnel(1), color: 'accent', width: 2, dashed: true, tags: ['lejek'] },
        { key: 'f-', points: funnel(-1), color: 'accent', width: 2, dashed: true, tags: ['lejek'] },
        { key: 's', points: cum.map((_, i): Vec3 => { const j = Math.min(i, shown - 1); return [xDay(j + 1), yS2(cum[j]), 0.3]; }), color: 'orange', width: 4, tags: ['suma'] },
      ] },
    );
  } else {
    actors.push({ kind: 'axis', id: 'os-dni', from: [XD0, YT0 - 0.6, 0], to: [XD1, YT0 - 0.6, 0], ticks: dayTicks, title: 'dzień' });
  }
  return actors;
}
export const controlScene = (o: ControlOpts, caption: string, overlays?: SceneSpec['overlays']): SceneSpec => scene(controlActors(o), caption, overlays);

/** Przenikanie dwóch obrazów o różnych aktorach: stary gaśnie w pierwszej połowie, nowy pojawia się w drugiej. */
export function crossfade(prev: SceneSpec, next: SceneSpec, t: number): SceneSpec {
  const a = clamp01(1 - 2 * t), b = clamp01(2 * t - 1);
  return { ...next, actors: [...prev.actors.map((x) => fade(x, a)), ...next.actors.map((x) => fade(x, b))], caption: t < 0.5 ? prev.caption : next.caption };
}
function fade(x: ActorSpec, k: number): ActorSpec {
  switch (x.kind) {
    case 'blocks': return { ...x, items: x.items.map((i) => ({ ...i, opacity: (i.opacity ?? 1) * k })) };
    case 'lines': return { ...x, series: x.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
    case 'labels': return { ...x, items: x.items.map((i) => ({ ...i, opacity: (i.opacity ?? 1) * k })) };
    case 'axis': return { ...x, opacity: (x.opacity ?? 1) * k };
    default: return { ...x, opacity: (x.opacity ?? 1) * k };
  }
}

/** Trzy małe wykresy kontrolne jeden pod drugim (zadanie 1); z `withSum` po prawej każdego linia sumy z granicami. */
export function threeChartsScene(charts: ReadonlyArray<{ name: string; days: readonly number[] }>, expected: number, varDay: number, withSum: boolean, caption: string): SceneSpec {
  const sd = Math.sqrt(varDay), lo = expected - 4.5 * sd, hi = expected + 4.5 * sd, RH = 5.2, GAP = 1.3, top = 8.6;
  const x0 = -7, x1 = withSum ? 1.6 : 9.6, s0 = 3.4, s1 = 9.6;
  const series: LineSeries[] = [], dots: BlockItem[] = [], labels: LabelItem[] = [], actors: ActorSpec[] = [];
  charts.forEach((c, r) => {
    const yb = top - (r + 1) * RH - r * GAP, D = c.days.length;
    const yC = (v: number): number => yb + ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * RH;
    const xD = (d: number, a: number, b: number): number => a + ((d - 1) / (D - 1)) * (b - a);
    const bLo = expected - BAND_K * sd, bHi = expected + BAND_K * sd;
    actors.push(
      { kind: 'axis', id: `os-${r}`, from: [x0 - 0.5, yb, 0], to: [x0 - 0.5, yb + RH, 0], ticks: [bLo, expected, bHi].map((v) => ({ t: (v - lo) / (hi - lo), label: fmtInt(Math.round(v)) })), tickDir: [-1, 0, 0] },
      { kind: 'plane', id: `pas-${r}`, center: [(x0 + x1) / 2, (yC(bLo) + yC(bHi)) / 2, -0.1], size: [x1 - x0 + 0.4, yC(bHi) - yC(bLo)], normal: 'z', color: 'accent', opacity: 0.18, tags: ['pas'] },
    );
    series.push({ key: `e${r}`, points: [[x0 - 0.2, yC(expected), 0.1], [x1 + 0.2, yC(expected), 0.1]], color: 'ink', width: 2, tags: ['srodek'] });
    c.days.forEach((v, i) => dots.push({ key: `${r}-${i}`, pos: [xD(i + 1, x0, x1), yC(v), 0.3], size: 0.22, color: 'orange', tags: ['dni'], info: `${c.name}, dzień ${i + 1}: ${fmtInt(v)} sesji` }));
    labels.push({ key: `n${r}`, pos: [x0 - 2.6, yb + RH / 2, 0.2], text: c.name, style: 'title', anchor: 'right', keepLit: true });
    if (withSum) {
      let s = 0;
      const cum = c.days.map((v) => (s += v - expected)), lim = BAND_K * Math.sqrt(D * varDay), m = Math.max(lim, ...cum.map(Math.abs)) * 1.1;
      const yS3 = (v: number): number => yb + ((v + m) / (2 * m)) * RH;
      series.push(
        { key: `z${r}`, points: [[s0, yS3(0), 0.1], [s1, yS3(0), 0.1]], color: 'ink', width: 1, tags: ['srodek'] },
        { key: `f${r}+`, points: cum.map((_, i): Vec3 => [xD(i + 1, s0, s1), yS3(BAND_K * Math.sqrt((i + 1) * varDay)), 0.1]), color: 'accent', width: 2, dashed: true, tags: ['lejek'] },
        { key: `f${r}-`, points: cum.map((_, i): Vec3 => [xD(i + 1, s0, s1), yS3(-BAND_K * Math.sqrt((i + 1) * varDay)), 0.1]), color: 'accent', width: 2, dashed: true, tags: ['lejek'] },
        { key: `s${r}`, points: cum.map((v, i): Vec3 => [xD(i + 1, s0, s1), yS3(v), 0.3]), color: 'orange', width: 3, tags: ['suma'] },
      );
      if (r === 0) labels.push({ key: 'sum', pos: [(s0 + s1) / 2, top + 0.5, 0.2], text: 'linia sumy', style: 'muted' });
    }
  });
  if (withSum) labels.push({ key: 'dni', pos: [(x0 + x1) / 2, top + 0.5, 0.2], text: 'sesji w próbie dziennie', style: 'muted' });
  actors.push({ kind: 'lines', id: 'linie', series }, { kind: 'blocks', id: 'dni', shape: 'sphere', items: dots }, { kind: 'labels', id: 'nazwy', items: labels });
  return scene(actors, caption);
}
