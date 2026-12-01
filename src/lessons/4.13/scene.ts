/**
 * Lekcja 4.13 — sceny: oś ułamka (krok 1), wachlarz przypisań źródło → wynik ze słupkami (kroki 2, 3, 5, 6,
 * piaskownica, zadania, pułapka 2), tabela 1,5 mld wierszy z histogramem (kroki 4 i 7), wykres ilorazu
 * (pułapka 1) i odcinki zaokrąglania (pułapka 3). Lewy margines kadru (x < X0) trzyma podpisy wierszy i kreski uczciwej.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, MINUS } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import {
  BIN_ROWS, FAR_ROW, HIST_BINS, NEAR_ROW, ROWS, ROW_SPLIT, SAMPLE, TOY, TWO31, TWO32, ZONE_N, ZONE_NAMES,
  assignment, sourceCounts, type Method, type RowSample,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 18.5, viewWidth: 21 };
export const X0 = -6.5, X1 = 8.5;
const W = X1 - X0, Y_SRC = 6.8, Y_VAL = 2, BAR0 = -8, BAR_H = 7;

/** Liczba w zapisie „2,3 × 10^−10”. */
export function fmtSci(x: number, d = 1): string {
  const e = Math.floor(Math.log10(Math.abs(x)));
  let m = x / 10 ** e, ee = e;
  if (Number(fmtNum(m, d).replace(',', '.')) >= 10) { m /= 10; ee++; }
  return `${fmtNum(m, d)} × 10^${ee < 0 ? MINUS : ''}${Math.abs(ee)}`;
}
/** Iloraz obciążenia: 4 miejsca, przy różnicy poniżej 0,00005 dokładnie „1,0000”. */
export const fmtRatio = (r: number): string => (r - 1 < 5e-5 ? fmtFixed(r, 4) : fmtNum(r, 4));

/** Przygasza aktorów (klatki przejścia między scenami o różnych aktorach). */
export function fadeActors(actors: readonly ActorSpec[], k: number): ActorSpec[] {
  return actors.map((a): ActorSpec => {
    switch (a.kind) {
      case 'blocks': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
      case 'lines': return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
      case 'labels': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
      default: return { ...a, opacity: (a.opacity ?? 1) * k };
    }
  });
}

// ───────────── wachlarz przypisań ─────────────

export interface Fan {
  size: number;
  n: number;
  /** Podpisy wartości (domyślnie numery); pusty napis = bez podpisu. */
  names?: readonly string[];
  /** Wartość dla każdej liczby źródła (−1 = odrzucona); bez — bez linii. */
  target?: readonly number[];
  /** Wysokości słupków (liczba źródeł albo liczba losowań); bez — bez słupków. */
  bars?: readonly number[];
  barMax?: number;
  /** Wartości z dodatkowym źródłem (pomarańczowe). */
  extra?: readonly boolean[];
  fair?: number;
  fairText?: string;
  showCounts?: boolean;
  reject?: boolean;
  legend?: ReadonlyArray<{ text: string; color: Color }>;
  counter?: string;
  caption: string;
}

export const srcX = (u: number, size: number): number => X0 + ((u + 0.5) * W) / size;
const slots = (f: Fan): number => f.n + (f.reject ? 1 : 0);
export const valX = (v: number, f: Pick<Fan, 'n' | 'reject'>): number => X0 + ((v + 0.5) * W) / (f.n + (f.reject ? 1 : 0));
export const SRC_Y = Y_SRC, VAL_Y = Y_VAL;

export function fanActors(f: Fan): ActorSpec[] {
  const slotV = W / slots(f), barW = Math.min(slotV * 0.7, 2.8);
  const labels: LabelItem[] = [
    { key: 'r-zrodlo', pos: [X0 - 0.3, Y_SRC, 0], text: 'źródło', style: 'muted', anchor: 'right' },
    { key: 'r-wynik', pos: [X0 - 0.3, Y_VAL, 0], text: 'wynik', style: 'muted', anchor: 'right' },
  ];
  // źródła
  const src: BlockItem[] = [];
  if (f.size <= 256) {
    const w = Math.max(0.02, (W / f.size) * 0.8);
    for (let u = 0; u < f.size; u++) {
      const rejected = f.target !== undefined && f.target[u] < 0;
      src.push({ key: `u${u}`, pos: [srcX(u, f.size), Y_SRC, 0], size: [w, 0.8, 0.2], color: rejected ? 'neutral' : 'blueSoft', info: `liczba ${u}` });
    }
    if (f.size <= 16) for (let u = 0; u < f.size; u++) labels.push({ key: `u${u}`, pos: [srcX(u, f.size), Y_SRC + 0.85, 0], text: String(u), style: 'normal' });
    else labels.push({ key: 'u-lo', pos: [X0, Y_SRC + 0.85, 0], text: '0', anchor: 'left' }, { key: 'u-hi', pos: [X1, Y_SRC + 0.85, 0], text: fmtInt(f.size - 1), anchor: 'right' });
  } else {
    src.push({ key: 'u-pas', pos: [(X0 + X1) / 2, Y_SRC, 0], size: [W, 0.8, 0.2], color: 'blueSoft', info: `${fmtInt(f.size)} możliwości` });
    labels.push({ key: 'u-pas', pos: [(X0 + X1) / 2, Y_SRC + 0.85, 0], text: `${fmtInt(f.size)} możliwości źródła — za dużo na linie`, style: 'normal' });
  }
  // wyniki
  const names = f.names ?? Array.from({ length: f.n }, (_, v) => String(v));
  const vals: BlockItem[] = [];
  for (let v = 0; v < f.n; v++) {
    vals.push({ key: `v${v}`, pos: [valX(v, f), Y_VAL, 0], size: [Math.min(slotV * 0.85, 3.4), 1, 0.2], color: 'blueSoft', info: names[v] || `wartość ${v}` });
    if (names[v]) labels.push({ key: `v${v}`, pos: [valX(v, f), Y_VAL, 0.2], text: names[v], style: 'normal' });
  }
  if (f.reject) {
    vals.push({ key: 'odrz', pos: [valX(f.n, f), Y_VAL, 0], size: [Math.min(slotV * 0.85, 3.4), 1, 0.2], color: 'neutral', info: 'odrzucone: losujemy jeszcze raz' });
    labels.push(slots(f) > 6
      ? { key: 'odrz', pos: [X1, Y_VAL + 0.95, 0.2], text: 'odrzucone', style: 'normal', anchor: 'right' }
      : { key: 'odrz', pos: [valX(f.n, f), Y_VAL, 0.2], text: 'odrzucone', style: 'normal' });
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'zrodla', shape: 'box', items: src },
    { kind: 'blocks', id: 'wyniki', shape: 'box', items: vals },
  ];
  // linie
  if (f.target && f.size <= 256) {
    const many = f.size > 16;
    const series: LineSeries[] = [];
    for (let u = 0; u < f.size; u++) {
      const v = f.target[u];
      const color: Color = v < 0 ? 'neutral' : f.extra?.[v] ? 'orange' : 'blue';
      series.push({ key: `l${u}`, points: [[srcX(u, f.size), Y_SRC - 0.45, -0.1], [valX(v < 0 ? f.n : v, f), Y_VAL + 0.55, -0.1]], color, width: many ? 1 : 2, opacity: many ? 0.35 : 0.8, dashed: v < 0 });
    }
    actors.push({ kind: 'lines', id: 'linie', series });
  }
  // słupki
  if (f.bars) {
    const max = f.barMax ?? Math.max(1, ...f.bars);
    const hOf = (c: number): number => Math.max(0.001, (c / max) * BAR_H);
    actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items: f.bars.map((c, v) => {
      const h = hOf(c);
      return { key: `b${v}`, pos: [valX(v, f), BAR0 + h / 2, 0], size: [barW, h, 0.2], color: f.extra?.[v] ? 'orange' : 'blue', info: `${names[v] || `wartość ${v}`}: ${fmtInt(c)}` };
    }) });
    if (f.showCounts) f.bars.forEach((c, v) => labels.push({ key: `c${v}`, pos: [valX(v, f), BAR0 + hOf(c) + 0.45, 0.2], text: fmtInt(c), style: 'value', color: f.extra?.[v] ? 'orange' : 'blue' }));
    if (f.fair !== undefined) {
      const y = BAR0 + (f.fair / max) * BAR_H, xEnd = f.reject ? valX(f.n - 1, f) + slotV / 2 : X1;
      actors.push({ kind: 'lines', id: 'uczciwy', series: [{ key: 'u', points: [[X0 - 0.2, y, 0.2], [xEnd, y, 0.2]], color: 'accent', width: 3, dashed: true }] });
      labels.push({ key: 'uczciwy', pos: [X0 - 0.3, y, 0.2], text: f.fairText ?? `uczciwie: ${fmtNum(f.fair, 2)}`, style: 'muted', color: 'accent', anchor: 'right' });
    }
  }
  (f.legend ?? []).forEach((l, i) => labels.push({ key: `leg${i}`, pos: [X0, 0.85 - i * 0.8, 0.2], text: l.text, style: 'normal', color: l.color, anchor: 'left' }));
  if (f.counter) labels.push({ key: 'licznik', pos: [X1, 8.65, 0.2], text: f.counter, style: 'value', color: 'accent', anchor: 'right' });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return actors;
}

export const fanScene = (f: Fan): SceneSpec => ({ camera: CAM, actors: fanActors(f), caption: f.caption });

/** Kulka bieżącego losowania (animacja odrzucania). */
export function ballActor(pos: Vec3, opacity: number, color: Color = 'accent'): ActorSpec {
  return { kind: 'blocks', id: 'kulka', shape: 'sphere', items: [{ key: 'k', pos, size: 0.55, color, opacity }] };
}

// ───────────── krok 1: oś ułamka ─────────────

export function fracScene(): SceneSpec {
  const xOf = (f: number): number => X0 + f * W, y = 1;
  const dots: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'r', pos: [X0 - 0.3, y + 0.6, 0], text: '3 lampki', style: 'muted', anchor: 'right' }];
  for (let u = 0; u < TOY; u++) {
    dots.push({ key: `f${u}`, pos: [xOf(u / TOY), y + 0.6, 0], size: 0.45, color: 'blue', info: `liczba ${u} / ${TOY}` });
    labels.push({ key: `f${u}`, pos: [xOf(u / TOY), y + 1.5, 0], text: fmtNum(u / TOY, 3), style: 'normal' });
  }
  dots.push({ key: 'jeden', pos: [xOf(1), y + 0.6, 0], size: 0.45, color: 'orange', opacity: 0.3, info: 'ułamek 1 nie wypada nigdy' });
  labels.push({ key: 'jeden', pos: [xOf(1), y + 1.5, 0], text: '1: nigdy', style: 'normal', color: 'orange' });
  labels.push(
    { key: 'g1', pos: [X0, -2.5, 0], text: `32 lampki: ${fmtInt(TWO32)} równo odległych wartości`, style: 'normal', anchor: 'left' },
    { key: 'g2', pos: [X0, -3.4, 0], text: `krok: 1 / ${fmtInt(TWO32)} ≈ ${fmtSci(1 / TWO32)}`, style: 'normal', anchor: 'left' },
    { key: 'g3', pos: [X0, -4.3, 0], text: `największa: ${fmtInt(TWO32 - 1)} / ${fmtInt(TWO32)} ≈ ${fmtFixed((TWO32 - 1) / TWO32, 11)}`, style: 'normal', color: 'orange', anchor: 'left' },
  );
  return {
    camera: CAM,
    actors: [
      { kind: 'axis', id: 'os-ulamka', from: [X0, y, 0], to: [X1, y, 0], ticks: [0, 0.25, 0.5, 0.75, 1].map((t) => ({ t, label: fmtNum(t, 2) })), title: 'ułamek' },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
      { kind: 'labels', id: 'podpisy-ulamka', items: labels },
    ],
    caption: 'Niebieskie kropki: osiem ułamków z 3 lampek. Pomarańczowe: 1, którego nie da żadna liczba.',
  };
}

// ───────────── kroki 4 i 7: tabela 1,5 mld wierszy ─────────────

const xRow = (row: number): number => X0 + (row / ROWS) * W;
const H_MAX = 8000, HB0 = -6.5, HB_H = 7, SAMPLE_PER_BIN = SAMPLE / HIST_BINS;

export function tableScene(sample: RowSample, grow: number, counters: number, caption: string): SceneSpec {
  const cut = xRow(ROW_SPLIT.rest), hOf = (c: number): number => Math.max(0.001, (c / H_MAX) * HB_H * grow);
  const binW = (W / HIST_BINS) * 0.8;
  const fairY = HB0 + ((SAMPLE_PER_BIN) / H_MAX) * HB_H;
  const inFirst = sample.inFirst / SAMPLE;
  return {
    camera: CAM,
    actors: [
      { kind: 'blocks', id: 'pasy', shape: 'box', items: [
        { key: 'dwa', pos: [(X0 + cut) / 2, 5.5, 0], size: [cut - X0, 2, 0.2], color: 'orangeSoft', info: `wiersze 0 … ${fmtInt(ROW_SPLIT.rest - 1)}: po 2 źródła` },
        { key: 'jeden', pos: [(cut + X1) / 2, 5, 0], size: [X1 - cut, 1, 0.2], color: 'blueSoft', info: `wiersze ${fmtInt(ROW_SPLIT.rest)} … ${fmtInt(ROWS - 1)}: po 1 źródle` },
      ] },
      { kind: 'lines', id: 'znaczniki', series: [NEAR_ROW, FAR_ROW].map((r) => ({ key: `w${r}`, points: [[xRow(r), 4.3, 0.2], [xRow(r), 6.8, 0.2]] as Vec3[], color: 'accent' as Color, width: 3 })) },
      { kind: 'blocks', id: 'histogram', shape: 'box', items: sample.bins.map((c, k) => {
        const h = hOf(c);
        return { key: `h${k}`, pos: [X0 + ((k + 0.5) * W) / HIST_BINS, HB0 + h / 2, 0], size: [binW, h, 0.2], color: k * BIN_ROWS < ROW_SPLIT.rest ? 'orange' : 'blue', info: `wiersze ${fmtInt(k * BIN_ROWS)} … ${fmtInt((k + 1) * BIN_ROWS - 1)}: ${fmtInt(c)} losowań` };
      }) },
      { kind: 'lines', id: 'uczciwy-tab', series: [{ key: 'u', points: [[X0 - 0.2, fairY, 0.2], [X1, fairY, 0.2]], color: 'accent', width: 3, dashed: true, opacity: grow }] },
      { kind: 'axis', id: 'os-wierszy', from: [X0, HB0, 0], to: [X1, HB0, 0], ticks: [[0, '0'], [1 / 3, '500 mln'], [2 / 3, '1 mld'], [1, '1,5 mld']].map(([t, label]) => ({ t: t as number, label: label as string })), title: 'numer wiersza' },
      { kind: 'labels', id: 'podpisy-tabeli', items: [
        { key: 'dwa', pos: [(X0 + cut) / 2, 5.5, 0.2], text: '2 źródła na wiersz', style: 'normal' },
        { key: 'jeden', pos: [(cut + X1) / 2, 5, 0.2], text: '1 źródło na wiersz', style: 'normal' },
        { key: 'w-blisko', pos: [xRow(NEAR_ROW), 7.3, 0.2], text: `wiersz ${fmtInt(NEAR_ROW)}`, style: 'normal', color: 'accent', anchor: 'left' },
        { key: 'w-daleko', pos: [xRow(FAR_ROW), 7.3, 0.2], text: `wiersz ${fmtInt(FAR_ROW)}`, style: 'normal', color: 'accent' },
        { key: 'uczciwy', pos: [X0 - 0.3, fairY, 0.2], text: `uczciwie: ${fmtInt(SAMPLE_PER_BIN)}`, style: 'muted', color: 'accent', anchor: 'right', opacity: grow },
        { key: 'proba', pos: [X0, 2.6, 0.2], text: `z próby: ${fmtPct1(inFirst)} losowań w pomarańczowej części`, style: 'normal', color: 'orange', anchor: 'left', opacity: counters },
        { key: 'rachunek', pos: [X0, 1.8, 0.2], text: `z rachunku: ${fmtPct1((2 * ROW_SPLIT.rest) / TWO31)}, a ta część to ${fmtPct1(ROW_SPLIT.rest / ROWS)} wierszy`, style: 'normal', anchor: 'left', opacity: counters },
      ] },
    ],
    caption,
  };
}
const fmtPct1 = (x: number): string => `${fmtFixed(x * 100, 1)}%`;

// ───────────── pułapka 1: iloraz w funkcji zakresu (skala logarytmiczna) ─────────────

export interface RatioCurve { points: Array<{ n: number; ratio: number }> }
const LOG_LO = Math.log10(6), LOG_HI = Math.log10(TWO31);
const xLog = (n: number): number => X0 + ((Math.log10(n) - LOG_LO) / (LOG_HI - LOG_LO)) * W;
const yRatio = (r: number): number => -6 + ((Math.min(r, 2.1) - 1) / 1.1) * 10;

export function ratioScene(curve: RatioCurve, n: number, ratio: number, caption: string): SceneSpec {
  const series: LineSeries[] = [];
  let run: Vec3[] = [], hot = curve.points[0].ratio > 1.01;
  const flush = (): void => { if (run.length > 1) series.push({ key: `r${series.length}`, points: run, color: hot ? 'orange' : 'blue', width: 3 }); };
  for (const p of curve.points) {
    const pt: Vec3 = [xLog(p.n), yRatio(p.ratio), 0];
    const h = p.ratio > 1.01;
    if (h !== hot) { run.push(pt); flush(); run = [run[run.length - 1]]; hot = h; }
    run.push(pt);
  }
  flush();
  const x = xLog(n), y = yRatio(ratio), right = x > 2;
  return {
    camera: CAM,
    actors: [
      { kind: 'axis', id: 'os-x', from: [X0, -6, 0], to: [X1, -6, 0], title: 'zakres (skala logarytmiczna)',
        ticks: [[10, '10'], [1e3, '1 000'], [1e5, '100 000'], [1e7, '10 mln'], [1e9, '1 mld']].map(([v, label]) => ({ t: (Math.log10(v as number) - LOG_LO) / (LOG_HI - LOG_LO), label: label as string })) },
      { kind: 'axis', id: 'os-y', from: [X0, -6, 0], to: [X0, 4, 0], tickDir: [-1, 0, 0], title: 'najczęstsza / najrzadsza',
        ticks: [1, 1.25, 1.5, 1.75, 2].map((r) => ({ t: (r - 1) / 1.1, label: fmtFixed(r, 2) })) },
      { kind: 'lines', id: 'krzywa', series },
      { kind: 'blocks', id: 'punkt', shape: 'sphere', items: [{ key: 'p', pos: [x, y, 0.2], size: 0.5, color: 'accent', info: `zakres ${fmtInt(n)}` }] },
      { kind: 'labels', id: 'podpisy-ilorazu', items: [{ key: 'p', pos: [x + (right ? -0.4 : 0.4), y + 0.7, 0.2], text: `iloraz ${fmtRatio(ratio)}`, style: 'value', color: 'accent', anchor: right ? 'right' : 'left' }] },
    ],
    caption,
  };
}

// ───────────── pułapka 3: odcinki osi ułamka i histogram stref ─────────────

export function roundScene(shares: readonly number[], names: readonly string[], counts: readonly number[], fair: number, caption: string): SceneSpec {
  const fair0 = 1 / shares.length;
  const segs: BlockItem[] = [], labels: LabelItem[] = [];
  let a = 0;
  shares.forEach((s, v) => {
    const short = s < fair0 - 1e-9;
    segs.push({ key: `s${v}`, pos: [X0 + (a + s / 2) * W, 4.2, 0], size: [s * W * 0.96, 0.7, 0.2], color: short ? 'orange' : 'blue', info: `${names[v]}: ułamek od ${fmtNum(a, 2)} do ${fmtNum(a + s, 2)}` });
    labels.push({ key: `s${v}`, pos: [X0 + (a + s / 2) * W, v % 2 ? 6.05 : 5.15, 0.2], text: names[v], style: 'normal' });
    a += s;
  });
  const edges = [0]; shares.forEach((s) => edges.push(edges[edges.length - 1] + s));
  const max = Math.max(fair * 1.5, ...counts), hOf = (c: number): number => Math.max(0.001, (c / max) * 7);
  const slotW = W / shares.length, fairY = -6.5 + hOf(fair);
  const bars: BlockItem[] = counts.map((c, v) => ({ key: `b${v}`, pos: [X0 + (v + 0.5) * slotW, -6.5 + hOf(c) / 2, 0], size: [slotW * 0.6, hOf(c), 0.2], color: shares[v] < fair0 - 1e-9 ? 'orange' : 'blue', info: `${names[v]}: ${fmtInt(c)}` }));
  counts.forEach((c, v) => labels.push({ key: `c${v}`, pos: [X0 + (v + 0.5) * slotW, -6.5 + hOf(c) + 0.45, 0.2], text: fmtInt(c), style: 'normal' }));
  labels.push({ key: 'uczciwy', pos: [X0 - 0.3, fairY, 0.2], text: `uczciwie: ${fmtInt(fair)}`, style: 'muted', color: 'accent', anchor: 'right' });
  return {
    camera: CAM,
    actors: [
      { kind: 'axis', id: 'os-ulamka', from: [X0, 3.6, 0], to: [X1, 3.6, 0], ticks: edges.map((e) => ({ t: e, label: fmtNum(e, 2) })), title: 'ułamek' },
      { kind: 'blocks', id: 'odcinki', shape: 'box', items: segs },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'uczciwy', series: [{ key: 'u', points: [[X0 - 0.2, fairY, 0.2], [X1, fairY, 0.2]], color: 'accent', width: 3, dashed: true }] },
      { kind: 'labels', id: 'podpisy-stref', items: labels },
    ],
    caption,
  };
}

// ───────────── gotowe wachlarze lekcji ─────────────

/** „po 1 źródle”, „po 3 źródła”, „po 26 źródeł”. */
export const po = (k: number): string => (k === 1 ? 'po 1 źródle' : `po ${fmtCount(k, 'źródło', 'źródła', 'źródeł')}`);
/** „wartość 4”, „wartości 0–5”. */
export const valuesText = (a: number, b: number, word = 'wartości'): string => (a === b ? `${word === 'wartości' ? 'wartość' : word} ${fmtInt(a)}` : `${word} ${fmtInt(a)}–${fmtInt(b)}`);

/** Legenda słupków źródeł: najczęstsze (pomarańczowe) i pozostałe (niebieskie). */
export function countLegend(counts: readonly number[]): Array<{ text: string; color: Color }> {
  const max = Math.max(...counts), min = Math.min(...counts);
  if (max === min) return [{ text: `każda wartość: ${po(max)}`, color: 'blue' }];
  const others = counts.filter((c) => c < max), second = Math.max(...others);
  const rest = second === min ? po(min) : `od ${fmtInt(min)} do ${fmtInt(second)} źródeł`;
  return [{ text: `pomarańczowe: ${po(max)}`, color: 'orange' }, { text: `niebieskie: ${rest}${min === 0 ? ' (0 = nie wypada)' : ''}`, color: 'blue' }];
}

export const ZONE3 = (): string[] => ZONE_NAMES.slice(0, ZONE_N);

/** 8 liczb źródła → 3 strefy przepisem `method` (reszta albo mnożenie), słupki z liczbą źródeł. */
export function toyFan(method: Method, caption: string): Fan {
  const counts = sourceCounts(method, TOY, ZONE_N), min = Math.min(...counts);
  return { size: TOY, n: ZONE_N, names: ZONE3(), target: assignment(method, TOY, ZONE_N), bars: counts, extra: counts.map((c) => c > min),
    fair: TOY / ZONE_N, fairText: `uczciwie: ${fmtNum(TOY / ZONE_N, 2)}`, showCounts: true, caption };
}

/** Odrzucanie 8 → 3: liczby od granicy idą do pola „odrzucone”. */
export function rejectFan(counter: string, caption: string): Fan {
  const counts = sourceCounts('odrzucanie', TOY, ZONE_N);
  return { size: TOY, n: ZONE_N, names: ZONE3(), target: assignment('odrzucanie', TOY, ZONE_N), bars: counts, extra: counts.map(() => false),
    fair: counts[0], fairText: `uczciwie: ${fmtInt(counts[0])}`, showCounts: true, reject: true, counter, caption };
}

/** Źródło z `bits` lampek → zakres n przez resztę (krok 3, zadanie 2). */
export function generalFan(bits: number, n: number, caption: string): Fan {
  const size = 2 ** bits, counts = sourceCounts('reszta', size, n), min = Math.min(...counts);
  return { size, n, target: size <= 256 ? assignment('reszta', size, n) : undefined, bars: counts, extra: counts.map((c) => c > min),
    fair: size / n, fairText: 'uczciwie', legend: countLegend(counts), caption };
}
