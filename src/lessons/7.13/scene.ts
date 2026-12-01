/**
 * Lekcja 7.13 — budowa obrazu (scena płaska, kamera ortograficzna). Czyste funkcje: dane → SceneSpec.
 *
 * Widok główny (kroki 1–3 i 5, piaskownica): u góry oś „odsetek sesji z awarią” z dwiema krzywymi przekonań
 * zaktualizowanych (niebieska — build 1.4, pomarańczowa — 1.5) i szarą przerywaną krzywą przekonania wstępnego;
 * u dołu histogram różnicy „przed − po” z par losowań (pomarańczowe słupki = poprawa, niebieskie = brak poprawy).
 * Widok kroku 4: dwa słupki „jak dobrze opowieść przewidziała te dane”.
 * Wszyscy aktorzy mają stałe id między krokami (animacje i przejścia po kluczach).
 */
import { ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import {
  BUILD_AFTER, BUILD_BEFORE, DRAWS, FALLING, PRIORS, PRIOR_IDS, PRIOR_NAME, THRESHOLD_PP, bayesFactor, chanceDifferent, chanceSame, countAbove, distOf, histCounts, meanOf, summarize,
  type Counts, type Draws, type HistSpec, type Prior, type PriorId,
} from './model';

// ───────────────────────────── formaty i odmiany ─────────────────────────────

/** Odsetek buildu z danych: „15%”, „11,25%”. */
export const rate2 = (x: number): string => `${fmtNum(x * 100, 2)}%`;
/** Średnia przekonania i szansa poprawy: zawsze jedno miejsce po przecinku. */
export const pct1 = (x: number): string => fmtPct(x, 1);
/** Przedział wiarygodności: „11,8–18,8%”. */
export const rangeText = (ci: readonly [number, number]): string => `${fmtFixed(ci[0] * 100, 1)}–${pct1(ci[1])}`;
/** Czynnik Bayesa: dwa miejsca; skraje słownie, bez zapisu wykładniczego i pozornej dokładności. */
export const BF_MAX = 1000, BF_MIN = 0.001;
export const bf2 = (x: number): string => (x >= BF_MAX ? `ponad ${fmtInt(BF_MAX)}` : x < BF_MIN ? `poniżej ${fmtNum(BF_MIN, 3)}` : fmtFixed(x, 2));
/** Wartość do odczytu: tylko gdy napis jest liczbą (na skrajach napis słowny, bez wartości). */
export const bfValue = (x: number): number | undefined => (x >= BF_MAX || x < BF_MIN ? undefined : x);
/** „beta(61, 341)”. */
export const betaText = (p: Prior): string => `beta(${fmtNum(p.a, 2)}, ${fmtNum(p.b, 2)})`;
/** Odmiana „punkt procentowy” do pokazanej liczby: 1 punkt procentowy, 2 punkty procentowe, 5 punktów procentowych, 0,5 punktu procentowego. */
export const ppWord = (shown: string): string => {
  if (/[,.]/.test(shown)) return 'punktu procentowego';
  const n = Math.abs(Number(shown.replace(/[^\d]/g, '')));
  if (n === 1) return 'punkt procentowy';
  const d = n % 10, dd = n % 100;
  return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'punkty procentowe' : 'punktów procentowych';
};
/** Punkty procentowe różnicy: „1 punkt procentowy”, „0,5 punktu procentowego”. */
export const pkt = (x: number): string => { const s = fmtNum(x, 1); return `${s} ${ppWord(s)}`; };
/** Szansa danych na 10 000: „4,61”. */
export const per10k = (x: number): string => fmtFixed(x * 10_000, 2);

// ───────────────────────────── kamera i układ ─────────────────────────────

/** Kroki i piaskownica (684 × 631): oś pionowa histogramu ok. 100 px od lewej krawędzi. */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.2, viewWidth: 23 };
/** Pułapki (667 × 450) i zadania (624 × 470): ta sama szerokość, mniej wysokości. */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };
export const X0 = -8;
export const X1 = 10.6;
/** Oś odsetków kroków: 5–25%. */
export const CURVE_DOM: [number, number] = [0.05, 0.25];
const N_PTS = 161;

export interface Geo {
  y0: number;
  h: number;
}
export const GEO_TOP: Geo = { y0: 3.2, h: 5.0 };
export const GEO_HIST: Geo = { y0: -8.0, h: 4.2 };
/** Wykres krzywych samodzielny (demo zadania 3). */
export const GEO_ALONE: Geo = { y0: -4.2, h: 8.0 };

// ───────────────────────────── krzywe ─────────────────────────────

const curveCache = new Map<string, Float64Array>();
/** Gęstość przekonania na siatce osi (pamięć podręczna: klatki animacji nie liczą jej od nowa). */
export function curveOf(p: Prior, dom: readonly [number, number]): Float64Array {
  const key = `${p.a}|${p.b}|${dom[0]}|${dom[1]}`;
  let c = curveCache.get(key);
  if (!c) {
    if (curveCache.size > 300) curveCache.clear();
    const d = distOf(p);
    c = new Float64Array(N_PTS);
    for (let i = 0; i < N_PTS; i++) {
      const v = d.pdf(dom[0] + ((dom[1] - dom[0]) * i) / (N_PTS - 1));
      c[i] = Number.isFinite(v) ? v : 1e6;
    }
    curveCache.set(key, c);
  }
  return c;
}
const peakOf = (c: Float64Array): number => c.reduce((m, v, i) => (i === 0 ? m : Math.max(m, v)), 0);

/** Oś odsetków dopasowana do przekonań (piaskownica): środkowe 99,9%, w pełnych 5%, najwęziej 10 punktów procentowych. */
export function curveDomain(posts: readonly Prior[]): [number, number] {
  let lo = 1;
  let hi = 0;
  for (const p of posts) {
    const d = distOf(p);
    lo = Math.min(lo, d.quantile(0.0005));
    hi = Math.max(hi, d.quantile(0.9995));
  }
  let a = Math.max(0, Math.floor(lo / 0.05 + 1e-9) * 0.05);
  let b = Math.min(1, Math.ceil(hi / 0.05 - 1e-9) * 0.05);
  if (b - a < 0.1 - 1e-9) b = Math.min(1, a + 0.1);
  if (b - a < 0.1 - 1e-9) a = Math.max(0, b - 0.1);
  return [Math.round(a * 1e6) / 1e6, Math.round(b * 1e6) / 1e6];
}

export interface ChartIn {
  geo: Geo;
  dom: [number, number];
  /** Przekonanie wstępne (zawsze rysowane) i zaktualizowane (od kroku 1). */
  prior: Prior;
  posts: { before: Prior; after: Prior } | null;
  /** 0 → krzywe zaktualizowane leżą na wstępnej, 1 → na swoim miejscu. */
  grow: number;
  /** Dane do legendy (liczby awarii i sesji). */
  counts: Counts;
  priorLabel: string;
  title: string;
  /** Pokaż tytuł i legendę. */
  legend: boolean;
}

/** Skala wysokości: szczyt wyższej z krzywych zaktualizowanych (wstępna najwyżej 2,5 raza wyżej od nich). */
function yMaxOf(c: ChartIn): number {
  const post = c.posts ? Math.max(peakOf(curveOf(c.posts.before, c.dom)), peakOf(curveOf(c.posts.after, c.dom))) : 0;
  const pri = peakOf(curveOf(c.prior, c.dom));
  return (post > 0 ? Math.max(post, Math.min(pri, 2.5 * post)) : pri) * 1.4;
}

export interface Chart {
  actors: ActorSpec[];
  labels: LabelItem[];
  xOf: (p: number) => number;
  yOf: (density: number) => number;
  yMax: number;
}

export function curveChart(c: ChartIn): Chart {
  const { y0, h } = c.geo;
  const xOf = linearScale(c.dom, [X0, X1]);
  const yMax = yMaxOf(c);
  const yOf = (v: number): number => y0 + Math.min(v / yMax, 1.04) * h;
  const gridX = Array.from({ length: N_PTS }, (_, i) => c.dom[0] + ((c.dom[1] - c.dom[0]) * i) / (N_PTS - 1));
  const priorC = curveOf(c.prior, c.dom);
  const pts = (v: ArrayLike<number>): Vec3[] => gridX.map((x, i) => [xOf(x), yOf(v[i]), 0.1] as Vec3);
  const series: LineSeries[] = [{ key: 'wstepne', points: pts(priorC), color: 'neutral', width: 2, dashed: true, tags: ['wstepne'] }];
  const ci: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const top = y0 + h;
  if (c.title) labels.push({ key: 'tytul', pos: [-11.2, top + 1.9, 0], text: c.title, style: 'title', anchor: 'left', keepLit: true });
  const legendX = X1 + 0.2;
  if (c.posts) {
    const mix = (post: Prior): Vec3[] => {
      const pc = curveOf(post, c.dom);
      return gridX.map((x, i) => [xOf(x), yOf(lerp(priorC[i], pc[i], c.grow)), 0.12] as Vec3);
    };
    series.push({ key: 'przed', points: mix(c.posts.before), color: 'blue', width: 2.5, tags: ['przed'] });
    series.push({ key: 'po', points: mix(c.posts.after), color: 'orange', width: 2.5, tags: ['po'] });
    const sides: Array<['przed' | 'po', Prior, 'blue' | 'orange', number]> = [['przed', c.posts.before, 'blue', 0.2], ['po', c.posts.after, 'orange', 0.5]];
    const close = Math.abs(xOf(meanOf(c.posts.before)) - xOf(meanOf(c.posts.after))) < 1.8;
    for (const [id, post, color, dy] of sides) {
      const d = distOf(post);
      ci.push({ key: `ci-${id}`, points: [[xOf(d.quantile(0.025)), y0 + dy, 0.25], [xOf(d.quantile(0.975)), y0 + dy, 0.25]], color, width: 5, opacity: c.grow, tags: [id] });
      const m = meanOf(post);
      labels.push({ key: `srednia-${id}`, pos: [xOf(m), yOf(d.pdf(m)) + 0.5 + (close && id === 'po' ? 0.8 : 0), 0.3], text: pct1(m), style: 'value', color, tags: [id], opacity: c.grow });
    }
  }
  if (c.legend) {
    const lines: Array<[string, 'blue' | 'orange' | 'neutral', string]> = [];
    if (c.posts) {
      lines.push([`niebieska: build ${BUILD_BEFORE} (przed), ${fmtInt(c.counts.kB)} z ${fmtInt(c.counts.nB)} sesji`, 'blue', 'przed']);
      lines.push([`pomarańczowa: build ${BUILD_AFTER} (po), ${fmtInt(c.counts.kA)} z ${fmtInt(c.counts.nA)} sesji`, 'orange', 'po']);
    }
    lines.push([`szara przerywana: ${c.priorLabel}`, 'neutral', 'wstepne']);
    lines.forEach(([text, color, tag], i) => labels.push({ key: `legenda-${tag}`, pos: [legendX, top + 0.6 + (lines.length - 1 - i) * 0.65, 0.3], text, style: 'muted', color, anchor: 'right', tags: [tag], keepLit: true }));
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-odsetek', from: [X0, y0, 0], to: [X1, y0, 0], ticks: axisTicks(c.dom, 5, (v) => fmtPct(v)), title: 'odsetek sesji z awarią' },
    { kind: 'lines', id: 'krzywe', series },
    { kind: 'lines', id: 'przedzialy', series: ci },
  ];
  return { actors, labels, xOf, yOf, yMax };
}

// ───────────────────────────── histogram różnic ─────────────────────────────

export interface HistIn {
  geo: Geo;
  spec: HistSpec;
  /** Liczby par w słupkach (dla pełnych danych) i skala wysokości. */
  counts: number[];
  scaleMax: number;
  /** Jaka część słupków jest już narosła (0…1) i jak widoczny jest cały wykres (0…1). */
  frac: number;
  vis: number;
  /** Próg ważności w punktach (null — bez progu). */
  thr: number | null;
  /** Odczyty par (z pełnych danych) i krycie podpisów liczników. */
  better: number;
  above: number | null;
  total: number;
  countOpacity: number;
}

export const histScaleMax = (counts: readonly number[]): number => {
  const ticks = niceTicks(0, Math.max(...counts, 1) * 1.05, 3);
  return ticks[ticks.length - 1];
};

export function histChart(c: HistIn): { actors: ActorSpec[]; labels: LabelItem[] } {
  const { y0, h } = c.geo;
  const { lo, bw, bins } = c.spec;
  const hi = lo + bw * bins;
  const xOf = linearScale([lo, hi], [X0, X1]);
  const colW = ((X1 - X0) / bins) * 0.92;
  const g = ease(c.frac);
  const items: BlockItem[] = c.counts.map((n, i) => {
    const center = lo + (i + 0.5) * bw;
    const hh = Math.max(0.001, (n / c.scaleMax) * h * g);
    const good = center > 0;
    const big = c.thr === null || center > c.thr;
    return {
      key: `k${i}`,
      pos: [xOf(center), y0 + hh / 2, 0],
      size: [colW, hh, 0.2],
      color: !good ? 'blue' : big ? 'orange' : 'orangeSoft',
      opacity: c.vis,
      tags: ['pary', good ? 'poprawa' : 'bez-poprawy', ...(good && big && c.thr !== null ? ['powyzej-progu'] : [])],
      info: `różnica od ${fmtNum(center - bw / 2, 2)} do ${fmtNum(center + bw / 2, 2)} ${ppWord(fmtNum(center + bw / 2, 2))}: ${fmtInt(n)} par`,
    };
  });
  const yTicks = niceTicks(0, c.scaleMax, 3).filter((v) => v > 0 && v <= c.scaleMax + 1e-9).map((v) => ({ t: v / c.scaleMax, label: fmtInt(v) }));
  const vline = (key: string, x: number, tag: string): LineSeries => ({ key, points: [[xOf(x), y0, 0.15], [xOf(x), y0 + h, 0.15]], color: 'ink', width: 1.5, dashed: true, opacity: c.vis, tags: [tag] });
  const lines: LineSeries[] = [vline('zero', 0, 'zero')];
  if (c.thr !== null) lines.push(vline('prog', c.thr, 'prog'));
  const top = y0 + h;
  const op = c.vis * c.countOpacity;
  const labels: LabelItem[] = [
    { key: 'h-tytul', pos: [-11.2, top + 2.9, 0], text: `${fmtInt(c.total)} par losowań: odsetek przed − odsetek po`, style: 'title', anchor: 'left', keepLit: true, opacity: c.vis },
    { key: 'h-lewo', pos: [xOf(0) - 0.12, top + 0.3, 0.3], text: '← bez poprawy', style: 'muted', anchor: 'right', tags: ['bez-poprawy'], opacity: c.vis },
    { key: 'h-prawo', pos: [xOf(0) + 0.12, top + 0.3, 0.3], text: 'poprawa →', color: 'orange', anchor: 'left', tags: ['poprawa'], opacity: c.vis },
    { key: 'h-licznik', pos: [X1 + 0.2, top + 2.35, 0.3], text: `poprawa: ${fmtInt(c.better)} z ${fmtInt(c.total)} par`, style: 'value', color: 'orange', anchor: 'right', tags: ['poprawa'], opacity: op },
  ];
  if (c.thr !== null) {
    const progText = `próg ważności: ${pkt(c.thr)}`;
    const flip = xOf(c.thr) > X1 - 0.22 * progText.length;
    labels.push({ key: 'h-prog', pos: [xOf(c.thr) + (flip ? -0.12 : 0.12), top + 0.95, 0.3], text: progText, style: 'muted', anchor: flip ? 'right' : 'left', tags: ['prog'], opacity: c.vis });
    if (c.above !== null) labels.push({ key: 'h-licznik-prog', pos: [X1 + 0.2, top + 1.65, 0.3], text: `poprawa > ${pkt(c.thr)}: ${fmtInt(c.above)} z ${fmtInt(c.total)} par`, style: 'value', color: 'orange', anchor: 'right', tags: ['powyzej-progu'], opacity: op });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-roznica', from: [X0, y0, 0], to: [X1, y0, 0], ticks: axisTicks([lo, hi], 5, (v) => fmtNum(v, 1)), title: 'różnica odsetków przed − po (punkty procentowe)', opacity: c.vis },
    { kind: 'axis', id: 'os-pary', from: [X0, y0, 0], to: [X0, y0 + h, 0], ticks: yTicks, title: 'liczba par', tickDir: [-1, 0, 0], opacity: c.vis },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'progi', series: lines },
  ];
  return { actors, labels };
}

// ───────────────────────────── kropki spadające z krzywych ─────────────────────────────

/** Pary kropek (jedna z niebieskiej, jedna z pomarańczowej krzywej) lądujące na histogramie; p = postęp animacji 0…1. */
export function fallingDots(d: Draws, chart: Chart, posts: { before: Prior; after: Prior }, histX: (diff: number) => number, landY: number, p: number): BlockItem[] {
  const out: BlockItem[] = [];
  const dB = distOf(posts.before);
  const dA = distOf(posts.after);
  const spread = 0.6;
  for (let i = 0; i < FALLING; i++) {
    const q = Math.min(1, Math.max(0, p * (1 + spread) - (i / FALLING) * spread));
    if (q >= 1) continue;
    const e = ease(q);
    const end: [number, number] = [histX(d.diff[i]), landY];
    const sb: [number, number] = [chart.xOf(d.before[i]), chart.yOf(dB.pdf(d.before[i]))];
    const sa: [number, number] = [chart.xOf(d.after[i]), chart.yOf(dA.pdf(d.after[i]))];
    const op = Math.min(1, p * 10);
    out.push(
      { key: `kb${i}`, pos: [lerp(sb[0], end[0], e), lerp(sb[1], end[1], e), 0.4], size: 0.3, color: 'blue', opacity: op, tags: ['przed'] },
      { key: `ka${i}`, pos: [lerp(sa[0], end[0], e), lerp(sa[1], end[1], e), 0.4], size: 0.3, color: 'orange', opacity: op, tags: ['po'] },
    );
  }
  return out;
}

// ───────────────────────────── widok główny ─────────────────────────────

export interface MainIn {
  chart: ChartIn;
  hist: HistIn | null;
  dots?: BlockItem[];
  overlays?: OverlaySpec[];
  caption?: string;
}

export function mainScene(m: MainIn): SceneSpec {
  const ch = curveChart(m.chart);
  const actors: ActorSpec[] = [...ch.actors];
  const labels: LabelItem[] = [...ch.labels];
  const empty: HistIn = { geo: GEO_HIST, spec: { lo: -6, bw: 0.5, bins: 40 }, counts: new Array<number>(40).fill(0), scaleMax: 1, frac: 0, vis: 0, thr: null, better: 0, above: null, total: DRAWS, countOpacity: 0 };
  const hc = histChart(m.hist ?? empty);
  actors.push(...hc.actors, { kind: 'blocks', id: 'kropki', shape: 'sphere', items: m.dots ?? [] });
  labels.push(...(m.hist ? hc.labels : []));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, overlays: m.overlays, caption: m.caption };
}

/** Obraz histogramu dla pełnych danych (kroki 2–3, 5 bez histogramu, piaskownica). */
export function histInOf(d: Draws, spec: HistSpec, thr: number | null, frac = 1, vis = 1, countOpacity = 1): HistIn {
  const counts = histCounts(d.diff, spec);
  return {
    geo: GEO_HIST, spec, counts, scaleMax: histScaleMax(counts), frac, vis, thr,
    better: countAbove(d.diff, 0), above: thr === null ? null : countAbove(d.diff, thr), total: d.diff.length, countOpacity,
  };
}

// ───────────────────────────── krok 4: dwie opowieści ─────────────────────────────

const BAR = { base: -6, maxH: 9, xs: [-5, 5] as const, w: 3.2, title: 10.1, prior: 9.4, ratio: 6.3 };
/** Układ dla pułapek (667 × 450): niższy, żeby podpisy nie zachodziły na siebie. */
const BAR_SMALL = { base: -4.4, maxH: 6, xs: [-5, 5] as const, w: 3.2, title: 6.9, prior: 6.2, ratio: 3.2 };

/** Dwa słupki „jak dobrze opowieść przewidziała dokładnie te liczby awarii” i ich iloraz. */
export function bayesScene(prior: Prior, priorName: string, c: Counts, parts = true, compact = false): SceneSpec {
  const B = compact ? BAR_SMALL : BAR;
  const same = chanceSame(prior, c);
  const diff = chanceDifferent(prior, c);
  const top = Math.max(same, diff);
  const hOf = (v: number): number => Math.max(0.001, (v / top) * B.maxH);
  const bars = [
    { key: 'same', x: B.xs[0], v: same, color: 'neutral' as const, name: 'opowieść „takie same”', note: 'jeden wspólny odsetek awarii' },
    { key: 'diff', x: B.xs[1], v: diff, color: 'orange' as const, name: 'opowieść „różne”', note: 'każdy build ma swój odsetek' },
  ];
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [-11.2, B.title, 0], text: 'jak dobrze każda opowieść przewidziała te dane', style: 'title', anchor: 'left', keepLit: true },
    { key: 'przekonanie', pos: [-11.2, B.prior, 0], text: `przekonanie wstępne w obu opowieściach: ${priorName} ${betaText(prior)}`, style: 'muted', anchor: 'left', keepLit: true },
    { key: 'iloraz', pos: [0, B.ratio, 0.3], text: parts ? `czynnik Bayesa = ${per10k(diff)} / ${per10k(same)} = ${bf2(bayesFactor(prior, c))}` : `czynnik Bayesa = ${bf2(bayesFactor(prior, c))}`, style: 'value', anchor: 'center', tags: ['iloraz'] },
  ];
  for (const b of bars) {
    if (parts) labels.push(
      { key: `${b.key}-wartosc`, pos: [b.x, B.base + hOf(b.v) + 0.6, 0.3], text: `${per10k(b.v)} na ${fmtInt(10_000)}`, style: 'value', color: b.color === 'orange' ? 'orange' : 'neutral', tags: [b.key] },
    );
    labels.push(
      { key: `${b.key}-nazwa`, pos: [b.x, B.base - 0.7, 0.3], text: b.name, style: 'normal', tags: [b.key] },
      { key: `${b.key}-opis`, pos: [b.x, B.base - 1.4, 0.3], text: b.note, style: 'muted', tags: [b.key] },
    );
  }
  const actors: ActorSpec[] = [
    {
      kind: 'blocks', id: 'opowiesci', shape: 'box',
      items: bars.map((b): BlockItem => ({ key: b.key, pos: [b.x, B.base + hOf(b.v) / 2, 0], size: [B.w, hOf(b.v), 0.2], color: b.color, tags: [b.key], info: `${b.name}: ${per10k(b.v)} na ${fmtInt(10_000)}` })),
    },
    { kind: 'lines', id: 'podstawa', series: [{ key: 'linia', points: [[-8, B.base, 0], [8, B.base, 0]], color: 'ink', width: 1.5 }, { key: 'mniejszy', points: [[B.xs[0] - B.w / 2, B.base + hOf(Math.min(same, diff)), 0.1], [B.xs[1] + B.w / 2, B.base + hOf(Math.min(same, diff)), 0.1]], color: 'ink', width: 1.2, dashed: true, opacity: 0.7 }] },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: compact ? CAM_SMALL : CAM, actors, caption: `Wysokość słupka: jak dobrze opowieść przewidziała dokładnie takie liczby awarii (${fmtInt(c.kB)} i ${fmtInt(c.kA)}), zanim je zobaczyła.` };
}

// ───────────────────────────── krok 5: tabela ─────────────────────────────

export function answerTable(c: Counts, thr: number = THRESHOLD_PP): OverlaySpec {
  const rows = PRIOR_IDS.map((id: PriorId) => ({ id, s: summarize(PRIORS[id], c, thr) }));
  return {
    kind: 'table',
    id: 'odpowiedz',
    placement: 'bottom',
    title: `Odpowiedź przy trzech przekonaniach wstępnych (build ${BUILD_AFTER} kontra build ${BUILD_BEFORE})`,
    columns: ['szansa poprawy', `szansa poprawy > ${pkt(thr)}`, 'czynnik Bayesa'],
    rows: rows.map(({ id, s }) => ({
      header: `${PRIOR_NAME[id]} ${betaText(PRIORS[id])}`,
      cells: [{ text: pct1(s.chance), tag: 'poprawa', strong: true }, { text: pct1(s.chanceAbove), tag: 'powyzej-progu' }, { text: bf2(s.bf), tag: 'iloraz' }],
    })),
  };
}
