// Scena 14.21 (płaska). Lewy panel: przekonania beta o odsetku kliknięć A (niebieski) i B (pomarańczowy), kropki losowania Thompsona,
// prawdziwe odsetki (accent). Prawy panel: taśma graczy (udział B w kolejnych oknach) i wykres „łączna strata” w funkcji liczby graczy:
// prosta równego podziału (neutral, przerywana), krzywa bandyty (pomarańczowa) z pasem 10–90% (orangeSoft).
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { clamp01, lerp } from '../../engine/anim';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { betaDist } from '../../stats/dist';
import { type Beta, betaMean, credible95, POINTS, WINDOWS } from './model';

export const camera = (ty: number): CameraSpec => ({ mode: 'ortho', position: [0, ty, 20], target: [0, ty, 0], viewHeight: 12, viewWidth: 22 });
/** Wysokość środka kadru: kroki (z panelem u dołu) i sceny bez panelu (piaskownica, zadania). */
export const TY_STEPS = 3.2, TY_FREE = 6.5;

// układ (jednostki sceny; y liczone od dołu zawartości)
const L = { x0: -7.6, x1: -1.0, y0: 1.5, h: 6.2 };
const R = { x0: 2.2, x1: 9.9, y0: 1.5, top: 7.0 };
const TAPE = { y0: 8.5, h: 1.5 };
const P = (x: number, y: number, z = 0.1): Vec3 => [x, y, z];

export interface LossCurve { id: 'thompson' | 'epsilon'; points: readonly number[]; color: Color; label: string; band?: { lo: readonly number[]; hi: readonly number[] }; whisker?: [number, number]; grow?: number }
export interface SceneIn {
  rates: readonly [number, number];
  horizon: number;
  beliefs: readonly [Beta, Beta];
  truth?: boolean;
  draws?: { values: readonly [number, number]; arm: 0 | 1; text: string; drop?: number } | null;
  intervals?: boolean;
  windows?: readonly number[] | null;
  windowGrow?: number;
  equalLoss?: number | null;
  equalGrow?: number;
  curves?: readonly LossCurve[];
  marker?: { t: number; loss: number } | null;
  overlay?: OverlaySpec | null;
  caption?: string;
  ty?: number;
}

/** Odsetek z procentami o tylu miejscach, ile wymaga krok osi. */
const pctDigits = (step: number): number => (step >= 0.01 ? 0 : step >= 0.001 ? 1 : 2);
const sdOf = (b: Beta): number => Math.sqrt((b.a * b.b) / ((b.a + b.b) ** 2 * (b.a + b.b + 1)));

/** Zakres osi poziomej lewego panelu: obejmuje oba przekonania (średnia ± 4,5 odchylenia) i, gdy je pokazujemy, prawdziwe odsetki. */
export function beliefDomain(beliefs: readonly [Beta, Beta], rates: readonly [number, number], truth: boolean): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const b of beliefs) { lo = Math.min(lo, betaMean(b) - 4.5 * sdOf(b)); hi = Math.max(hi, betaMean(b) + 4.5 * sdOf(b)); }
  if (truth) for (const r of rates) { lo = Math.min(lo, r - 0.5 * (hi - lo) * 0.1); hi = Math.max(hi, r + 0.5 * (hi - lo) * 0.1); }
  lo = Math.max(0, lo); hi = Math.min(1, hi);
  return hi - lo < 0.02 ? [Math.max(0, lo - 0.01), Math.min(1, hi + 0.01)] : [lo, hi];
}

const CURVE_POINTS = 121;
function leftPanel(o: SceneIn): { actors: ActorSpec[]; labels: LabelItem[] } {
  const truth = o.truth ?? false, [d0, d1] = beliefDomain(o.beliefs, o.rates, truth);
  const xOf = (p: number): number => L.x0 + ((Math.min(d1, Math.max(d0, p)) - d0) / (d1 - d0)) * (L.x1 - L.x0);
  const dists = o.beliefs.map((b) => betaDist(b.a, b.b));
  const xsP = Array.from({ length: CURVE_POINTS }, (_, i) => d0 + ((d1 - d0) * i) / (CURVE_POINTS - 1));
  const dens = dists.map((d) => xsP.map((p) => d.pdf(p)));
  const peak = Math.max(1e-9, ...dens.flat().filter((v) => Number.isFinite(v)));
  const yOf = (v: number): number => L.y0 + (Math.min(v, peak) / peak) * L.h;
  let ticks = niceTicks(d0, d1, 3);
  while (ticks.length > 4) ticks = ticks.filter((_, i) => i % 2 === 0);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 0.1, dg = pctDigits(step);
  const axisT: AxisTick[] = ticks.map((v) => ({ t: (v - d0) / (d1 - d0), label: fmtPct(v, dg) }));
  const names = ['A', 'B'] as const, colors: Color[] = ['blue', 'orange'];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-beta', from: P(L.x0, L.y0, 0), to: P(L.x1, L.y0, 0), ticks: axisT, tickDir: [0, -1, 0], title: 'odsetek kliknięć' },
    { kind: 'lines', id: 'krzywe', series: dens.map((d, k): LineSeries => ({ key: names[k], points: d.map((v, i) => P(xOf(xsP[i]), yOf(v), 0.1 + 0.02 * k)), color: colors[k], width: 3.5, tags: [`beta-${names[k].toLowerCase()}`] })) },
  ];
  if (o.intervals) {
    actors.push({ kind: 'lines', id: 'przedzialy', series: o.beliefs.map((b, k): LineSeries => {
      const [lo, hi] = credible95(b), y = L.y0 + 0.25 + 0.3 * k;
      return { key: names[k], points: [P(xOf(lo), y, 0.2), P(xOf(hi), y, 0.2)], color: colors[k], width: 6, opacity: 0.55, tags: [`beta-${names[k].toLowerCase()}`] };
    }) });
  }
  if (truth) {
    actors.push({ kind: 'lines', id: 'prawda', series: o.rates.map((r, k): LineSeries => ({ key: names[k], points: [P(xOf(r), L.y0, 0.05), P(xOf(r), L.y0 + L.h + 0.3, 0.05)], color: 'accent', width: 2, dashed: true, tags: ['prawda'] })) });
  }
  if (o.draws) {
    const [x, y] = o.draws.values, drop = o.draws.drop ?? 1;
    const dotY = (k: number): number => { const on = yOf(dists[k].pdf(Math.min(d1, Math.max(d0, o.draws!.values[k])))); return lerp(L.y0 + L.h + 0.8, on, drop); };
    actors.push(
      { kind: 'lines', id: 'losowanie-kreski', series: [x, y].map((v, k): LineSeries => ({ key: names[k], points: [P(xOf(v), L.y0, 0.25), P(xOf(v), dotY(k), 0.25)], color: colors[k], width: 1.5, dashed: true, tags: ['losowanie'] })) },
      { kind: 'blocks', id: 'losowanie', shape: 'sphere', items: [x, y].map((v, k): BlockItem => ({ key: names[k], pos: P(xOf(v), dotY(k), 0.3), size: 0.38, color: colors[k], tags: ['losowanie'], info: `wylosowany odsetek ${names[k]}: ${fmtFixed(v * 100, 1)}%` })) },
    );
  }
  const labels: LabelItem[] = [{ key: 'tytul-beta', pos: P(L.x0, 10.5, 0.3), text: 'przekonanie o odsetku kliknięć', style: 'muted', anchor: 'left' }];
  if (truth) labels.push({ key: 'prawda', pos: P((L.x0 + L.x1) / 2, 8.55, 0.3), text: `prawda: A ${fmtPct(o.rates[0], rateDigits(o.rates))} · B ${fmtPct(o.rates[1], rateDigits(o.rates))}`, style: 'normal', color: 'accent', anchor: 'center', tags: ['prawda'] });
  if (o.draws && (o.draws.drop ?? 1) >= 1) labels.push({ key: 'losowanie', pos: P((L.x0 + L.x1) / 2, 9.45, 0.3), text: o.draws.text, style: 'value', anchor: 'center', tags: ['losowanie'] });
  return { actors, labels };
}
const rateDigits = (rates: readonly [number, number]): number => (rates.every((r) => Math.abs(r * 100 - Math.round(r * 100)) < 1e-9) ? 0 : 1);

/** Wartość krzywej w „punkcie ułamkowym” u ∈ [0, POINTS]. */
const at = (xs: readonly number[], u: number): number => { const i = Math.min(POINTS, Math.floor(u)), j = Math.min(POINTS, i + 1); return lerp(xs[i], xs[j], u - i); };

function rightPanel(o: SceneIn): { actors: ActorSpec[]; labels: LabelItem[] } {
  const curves = o.curves ?? [];
  const maxVal = Math.max(1, o.equalLoss ?? 0, ...curves.flatMap((c) => [...c.points, ...(c.band?.hi ?? []), ...(c.whisker ?? [])]), o.marker?.loss ?? 0);
  const top = Math.max(4, maxVal * 1.08), xOf = (t: number): number => R.x0 + (t / o.horizon) * (R.x1 - R.x0), yOf = (v: number): number => R.y0 + (v / top) * (R.top - R.y0);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-gracze', from: P(R.x0, R.y0, 0), to: P(R.x1, R.y0, 0), ticks: axisTicks([0, o.horizon], 2, fmtInt), tickDir: [0, -1, 0], title: 'liczba graczy' },
    { kind: 'axis', id: 'os-strata', from: P(R.x0, R.y0, 0), to: P(R.x0, R.top, 0), ticks: axisTicks([0, top], 4, fmtInt), tickDir: [-1, 0, 0], title: 'strata [kliknięcia]', grid: { dir: [1, 0, 0], length: R.x1 - R.x0 } },
  ];
  const labels: LabelItem[] = [{ key: 'tytul-tasma', pos: P(R.x0, 10.5, 0.3), text: 'udział B w kolejnych oknach', style: 'muted', anchor: 'left' }];
  // taśma graczy
  const w = (R.x1 - R.x0) / WINDOWS, ws = o.windows ?? [], g = o.windowGrow ?? 1, items: BlockItem[] = [];
  for (let i = 0; i < WINDOWS; i++) {
    const vis = clamp01(g * WINDOWS - i), s = i < ws.length ? ws[i] : 0, hB = Math.max(0.001, TAPE.h * s * vis), hA = Math.max(0.001, TAPE.h * (1 - s) * vis), cx = R.x0 + (i + 0.5) * w;
    const has = i < ws.length;
    items.push({ key: `a${i}`, pos: P(cx, TAPE.y0 + hA / 2, 0.1), size: [w * 0.86, hA, 0.05], color: 'blue', opacity: has ? 1 : 0.05, tags: ['taśma'], info: has ? `okno ${i + 1}: B dostało ${fmtPct(s)} graczy` : undefined });
    items.push({ key: `b${i}`, pos: P(cx, TAPE.y0 + hA + hB / 2, 0.1), size: [w * 0.86, hB, 0.05], color: 'orange', opacity: has ? 1 : 0.05, tags: ['taśma'] });
  }
  actors.push({ kind: 'blocks', id: 'tasma', shape: 'box', items });
  // krzywe straty
  const ends: Array<{ key: string; y: number; text: string; color: Color; tag: string }> = [];
  if (o.equalLoss !== null && o.equalLoss !== undefined) {
    const eg = o.equalGrow ?? 1;
    actors.push({ kind: 'lines', id: 'rowny', series: [{ key: 'r', points: [P(xOf(0), yOf(0), 0.1), P(xOf(o.horizon * eg), yOf(o.equalLoss * eg), 0.1)], color: 'neutral', width: 3, dashed: true, tags: ['rowny'] }] });
    ends.push({ key: 'rowny', y: yOf(o.equalLoss * eg), text: `równy podział: ${fmtNum(o.equalLoss, 0)}`, color: 'neutral', tag: 'rowny' });
  }
  for (const c of curves) {
    const u = (c.grow ?? 1) * POINTS, pts: Vec3[] = Array.from({ length: POINTS + 1 }, (_, i) => { const k = Math.min(i, u); return P(xOf((o.horizon * k) / POINTS), yOf(at(c.points, k)), 0.15); });
    if (c.band) {
      const step = 2, series: LineSeries[] = [];
      for (let i = 0; i <= POINTS; i += step) {
        const k = Math.min(i, u);
        series.push({ key: `p${i}`, points: [P(xOf((o.horizon * k) / POINTS), yOf(at(c.band.lo, k)), 0.08), P(xOf((o.horizon * k) / POINTS), yOf(at(c.band.hi, k)), 0.08)], color: 'orangeSoft', width: 6, opacity: 0.8, tags: [c.id] });
      }
      actors.push({ kind: 'lines', id: `pas-${c.id}`, series });
    }
    if (c.whisker) actors.push({ kind: 'lines', id: `zakres-${c.id}`, series: [{ key: 'z', points: [P(xOf(o.horizon), yOf(c.whisker[0]), 0.2), P(xOf(o.horizon), yOf(c.whisker[1]), 0.2)], color: c.color, width: 7, opacity: 0.5, tags: [c.id] }] });
    actors.push({ kind: 'lines', id: `strata-${c.id}`, series: [{ key: c.id, points: pts, color: c.color, width: 3.5, tags: [c.id] }] });
    ends.push({ key: c.id, y: yOf(at(c.points, u)), text: c.label, color: c.color, tag: c.id });
  }
  if (o.marker) actors.push({ kind: 'blocks', id: 'znacznik', shape: 'sphere', items: [{ key: 'm', pos: P(xOf(o.marker.t), yOf(o.marker.loss), 0.3), size: 0.34, color: 'orange', tags: ['bandyta'], info: `strata po ${fmtInt(o.marker.t)} graczach: ${fmtFixed(o.marker.loss, 1)} kliknięcia` }] });
  // podpisy końców krzywych: układamy od dołu i rozsuwamy w górę, żeby się nie nakładały ani nie wchodziły na oś
  ends.sort((a, b) => a.y - b.y);
  let prev = -Infinity;
  for (const e of ends) {
    const y = Math.max(e.y + 0.35, R.y0 + 0.65, prev + 0.95);
    prev = y;
    labels.push({ key: `koniec-${e.key}`, pos: P(R.x1, y, 0.3), text: e.text, style: 'value', color: e.color, anchor: 'right', tags: [e.tag] });
  }
  return { actors, labels };
}

export function sceneOf(o: SceneIn): SceneSpec {
  const l = leftPanel(o), r = rightPanel(o);
  const actors: ActorSpec[] = [...l.actors, ...r.actors, { kind: 'labels', id: 'podpisy', items: [...l.labels, ...r.labels] }];
  return { camera: camera(o.ty ?? TY_FREE), actors, overlays: o.overlay ? [o.overlay] : undefined, caption: o.caption };
}

/** Obraz w chwili p ∈ (0, 1) między dwoma ustawieniami sceny: przekonania się zmieniają, nowe elementy rosną (aktorzy są ci sami co po kroku). */
export function mixScene(a: SceneIn, b: SceneIn, p: number): SceneIn {
  const beliefs = [0, 1].map((k) => ({ a: lerp(a.beliefs[k].a, b.beliefs[k].a, p), b: lerp(a.beliefs[k].b, b.beliefs[k].b, p) })) as [Beta, Beta];
  const win = b.windows && a.windows ? b.windows.map((v, i) => lerp(a.windows![i] ?? v, v, clamp01(p * WINDOWS - i))) : b.windows;
  return {
    ...b, beliefs, windows: win, windowGrow: a.windows ? 1 : p,
    equalGrow: a.equalLoss !== null && a.equalLoss !== undefined ? 1 : p,
    draws: b.draws ? { ...b.draws, drop: a.draws ? 1 : p } : a.draws ? { ...a.draws, drop: 1 - p } : null,
    curves: b.curves?.map((c) => ({ ...c, grow: a.curves?.some((x) => x.id === c.id) ? 1 : p })),
  };
}

// ───────────── pułapka: rozkład naiwnej różnicy po powtórzeniach ─────────────
export const HIST = { lo: -6, hi: 12, bins: 36 };
export interface HistIn { equal: readonly number[] | null; bandit: readonly number[] | null; truthPp: number; reps: number }
const H = { x0: -7.8, x1: 9.8, y0: -5.0, y1: 4.4 };
/** Pas, do którego trafia różnica w punktach procentowych (wartości spoza zakresu wpadają do skrajnych pasów). */
export const binOf = (pp: number): number => Math.min(HIST.bins - 1, Math.max(0, Math.floor(((pp - HIST.lo) / (HIST.hi - HIST.lo)) * HIST.bins)));
export function histScene(o: HistIn): SceneSpec {
  const bw = (H.x1 - H.x0) / HIST.bins, share = (c: readonly number[] | null): number[] => Array.from({ length: HIST.bins }, (_, i) => (c && o.reps > 0 ? (100 * c[i]) / o.reps : 0));
  const se = share(o.equal), sb = share(o.bandit), top = Math.max(10, Math.max(...se, ...sb) * 1.15);
  const yOf = (v: number): number => H.y0 + (v / top) * (H.y1 - H.y0), xOf = (pp: number): number => H.x0 + ((pp - HIST.lo) / (HIST.hi - HIST.lo)) * (H.x1 - H.x0);
  const bars = (vals: number[], k: 0 | 1, color: Color, tag: string): BlockItem[] => vals.map((v, i) => {
    const h = Math.max(0.001, yOf(v) - H.y0);
    return { key: `${tag}${i}`, pos: P(H.x0 + (i + 0.5) * bw + (k === 0 ? -0.5 : 0.5) * bw * 0.46, H.y0 + h / 2, 0.1), size: [bw * 0.44, h, 0.05], color, tags: [tag], info: `${fmtNum(HIST.lo + (i * (HIST.hi - HIST.lo)) / HIST.bins, 1)} … ${fmtNum(HIST.lo + ((i + 1) * (HIST.hi - HIST.lo)) / HIST.bins, 1)} punktu procentowego: ${fmtFixed(v, 1)}% powtórzeń` };
  });
  const xt: AxisTick[] = [], yt: AxisTick[] = niceTicks(0, top, 4).map((v) => ({ t: v / top, label: `${fmtNum(v, 0)}%` }));
  for (let v = HIST.lo; v <= HIST.hi; v += 2) xt.push({ t: (v - HIST.lo) / (HIST.hi - HIST.lo), label: fmtNum(v, 0) });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-roznica', from: P(H.x0, H.y0, 0), to: P(H.x1, H.y0, 0), ticks: xt, tickDir: [0, -1, 0], title: 'naiwna różnica B − A [punkty procentowe]' },
    { kind: 'axis', id: 'os-powtorzenia', from: P(H.x0, H.y0, 0), to: P(H.x0, H.y1, 0), ticks: yt, tickDir: [-1, 0, 0], title: 'powtórzenia [%]', grid: { dir: [1, 0, 0], length: H.x1 - H.x0 } },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: [...bars(se, 0, 'neutral', 'rowny'), ...bars(sb, 1, 'orange', 'bandyta')] },
    { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [P(xOf(o.truthPp), H.y0, 0.05), P(xOf(o.truthPp), H.y1 + 0.3, 0.05)], color: 'accent', width: 2, dashed: true, tags: ['prawda'] }] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'prawda', pos: P(xOf(o.truthPp), H.y1 + 0.75, 0.3), text: `prawda: ${fmtFixed(o.truthPp, 1)} punktu procentowego`, style: 'normal', color: 'accent', anchor: 'center', tags: ['prawda'] },
      { key: 'rowny', pos: P(H.x1 - 2.9, H.y1 + 1.5, 0.3), text: 'równy podział', style: 'value', color: 'neutral', anchor: 'right', tags: ['rowny'] },
      { key: 'bandyta', pos: P(H.x1, H.y1 + 1.5, 0.3), text: 'bandyta', style: 'value', color: 'orange', anchor: 'right', tags: ['bandyta'] },
    ] },
  ];
  return { camera: camera(-0.2), actors, caption: o.reps > 0 ? undefined : 'Naciśnij „Powtórz”: test zostanie puszczony wiele razy i zobaczysz rozkład wyników.' };
}
