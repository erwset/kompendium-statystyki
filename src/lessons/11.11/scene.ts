/**
 * Lekcja 11.11 — sceny płaskie.
 * tableScene (kroki, piaskownica): tablica składu (kolumny = klasy sprzętu, wiersze = przed/po, 1 klocek = 1/60 sesji
 * okresu), z lewej średnie z klamrą różnicy, pod tablicą poziome słupki „wynik metody” z kreskami prawdy.
 * compactScene (pułapki, zadania — mniejszy kadr): same słupki + tabela składu w pasie u dołu.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BLOCKS, HW_NAMES, counts, r2, type Ref, type Result } from './model';

export type Method = 'raw' | 'restd' | 'strata' | 'pairs' | 'ipw';
export const METHODS: readonly Method[] = ['raw', 'restd', 'strata', 'pairs', 'ipw'];
export const METHOD_NAME: Record<Method, string> = { raw: 'surowo', restd: 'przeliczenie', strata: 'warstwy', pairs: 'pary', ipw: 'ważenie' };
export type Mode = 'raw' | 'diff' | 'restd' | 'weights' | 'pairs';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_C: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 22 };

export const ms2 = (x: number | null): string => (x === null || !Number.isFinite(x) ? '—' : `${fmtFixed(r2(x), 2)} ms`);
/** Wynik metody tak, jak go pokazujemy (efekt surowy = różnica pokazanych średnich). */
export function methodValue(r: Result, m: Method): number | null {
  if (m === 'raw') return r2(r.meanA) - r2(r.meanB);
  const v = m === 'restd' ? r.restd : m === 'strata' ? r.strata : m === 'pairs' ? r.pairs : r.ipw;
  return v === null ? null : r2(v);
}
/** Skład, do którego odnosi się metoda (do kreski prawdy). */
export const methodRef = (r: Result, m: Method): Ref => (m === 'pairs' ? 'po' : m === 'ipw' ? 'razem' : r.ref);

// ───────────── słupki metod ─────────────
interface BarLayout { header: number | null; y0: number; dy: number; x0: number; x1: number }
const BAR_T: BarLayout = { header: -1.2, y0: -2.0, dy: 1.05, x0: -7, x1: 7.2 };
const BAR_C: BarLayout = { header: 6.2, y0: 5.3, dy: 1.15, x0: -7, x1: 7.2 };
const NAME_X = -10.9, VAL_X = 7.6;

function barActors(r: Result, shown: readonly Method[], L: BarLayout): ActorSpec[] {
  const vals = METHODS.map((m) => methodValue(r, m)), truths = METHODS.map((m) => r.truth[methodRef(r, m)]);
  const all = [0, ...vals.filter((v): v is number => v !== null), ...truths];
  let lo = Math.floor(Math.min(...all) + 1e-9), hi = Math.ceil(Math.max(...all) - 1e-9);
  if (hi - lo < 1) hi = lo + 1;
  const x = (v: number): number => L.x0 + ((v - lo) / (hi - lo)) * (L.x1 - L.x0);
  const yRow = (i: number): number => L.y0 - i * L.dy;
  const bars: BlockItem[] = [], labels: LabelItem[] = [], marks: LineSeries[] = [];
  METHODS.forEach((m, i) => {
    const v = vals[i], on = shown.includes(m), y = yRow(i);
    labels.push({ key: `n-${m}`, pos: [NAME_X, y, 0], text: METHOD_NAME[m], anchor: 'left', style: on ? 'normal' : 'muted' });
    if (!on) return;
    marks.push({ key: `t-${m}`, points: [[x(truths[i]), y - 0.4, 0.2], [x(truths[i]), y + 0.4, 0.2]], color: 'muted', width: 2, dashed: true });
    if (v === null) { labels.push({ key: `v-${m}`, pos: [L.x1, y, 0.2], text: 'niemożliwe: brak nakładania się', style: 'muted', anchor: 'right' }); return; }
    const a = x(0), b = x(v);
    bars.push({ key: `b-${m}`, pos: [(a + b) / 2, y, 0], size: [Math.max(Math.abs(b - a), 0.001), 0.5, 0.1], color: m === 'raw' ? 'neutral' : 'accent', info: `${METHOD_NAME[m]}: ${ms2(v)}` });
    labels.push({ key: `v-${m}`, pos: [VAL_X, y, 0], text: ms2(v), style: 'value', anchor: 'left', color: m === 'raw' ? 'ink' : 'accent' });
  });
  const yAxis = yRow(METHODS.length - 1) - 0.7;
  labels.push({ key: 'legenda', pos: [0, yAxis - 1.6, 0], text: 'przerywane kreski: prawda dla składu metody (tylko w symulacji)', style: 'muted' });
  if (L.header !== null) labels.push({ key: 'naglowek', pos: [0, L.header, 0], text: 'wynik metody: efekt buildu [ms]', style: 'title' });
  return [
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'prawda', series: marks },
    { kind: 'axis', id: 'os-wyniku', from: [L.x0, yAxis, 0], to: [L.x1, yAxis, 0], ticks: axisTicks([lo, hi], 6, (v) => fmtNum(v, 1)), tickDir: [0, -1, 0] },
    { kind: 'labels', id: 'podpisy-slupkow', items: labels },
  ];
}

// ───────────── tablica składu ─────────────
const Y_B = 5.5, Y_A = 0.1, H_MAX = 2.9, SP = 0.5;
const colsX = (nc: number): number[] => (nc === 3 ? [-2.9, 2.2, 7.3] : [-3.4, 0.5, 4.4, 8.3]);
const cellW = (nc: number): number => (nc === 3 ? 4.4 : 3.4);
const gridCols = (nc: number): number => (nc === 3 ? 8 : 6);

interface Stack { h: number; post: number; count: number; real: number; base: number; sp: number; x: number }
function blockPos(s: Stack, j: number, gc: number): Vec3 {
  const per = Math.min(Math.max(s.count, 1), gc), col = j % gc, row = Math.floor(j / gc);
  return [s.x + (col - (per - 1) / 2) * s.sp, s.base + s.sp / 2 + row * s.sp, 0];
}

export interface TableOpts { res: Result; mode: Mode; p?: number; shown: readonly Method[]; caption: string }

export function tableScene(o: TableOpts): SceneSpec {
  const r = o.res, p = o.p ?? 1, cells = r.cells, nc = cells.length, X = colsX(nc), gc = gridCols(nc);
  const totB = cells.reduce((a, c) => a + c.nB, 0), totA = cells.reduce((a, c) => a + c.nA, 0);
  const cB = counts(BLOCKS, cells.map((c) => c.nB / totB)), cA = counts(BLOCKS, cells.map((c) => c.nA / totA));
  const refShares = cells.map((c) => (r.ref === 'przed' ? c.nB / totB : r.ref === 'po' ? c.nA / totA : (c.nA + c.nB) / (totA + totB)));
  const cR = counts(BLOCKS, refShares);
  // wagi: pole klocka ∝ waga; wspólny współczynnik k mieści największy stos w komórce
  const wOf = (h: number, post: number): number => {
    const w = post ? cells[h].wA : cells[h].wB;
    return o.mode === 'weights' && Number.isFinite(w) ? w : 1;
  };
  let k = 1;
  if (o.mode === 'weights') cells.forEach((_, h) => [0, 1].forEach((post) => {
    const c = post ? cA[h] : cB[h], s = SP * Math.sqrt(wOf(h, post));
    if (c > 0) k = Math.min(k, (cellW(nc) * 0.95) / (Math.min(c, gc) * s), H_MAX / (Math.ceil(c / gc) * s));
  }));
  const stacks: Stack[] = [];
  cells.forEach((_, h) => [0, 1].forEach((post) => {
    const real = post ? cA[h] : cB[h], count = post && o.mode === 'restd' ? Math.max(cR[h], real) : real;
    const sp = SP * Math.sqrt(lerp(1, wOf(h, post), p)) * lerp(1, k, p);
    stacks.push({ h, post, count, real, base: post ? Y_A : Y_B, sp, x: X[h] });
  }));
  const blocks: BlockItem[] = [], pairLines: LineSeries[] = [];
  for (const s of stacks) {
    const n = s.post && o.mode === 'restd' ? cR[s.h] : s.real;
    for (let j = 0; j < n; j++) {
      const extra = j >= s.real;
      blocks.push({ key: `${s.post ? 'a' : 'b'}${s.h}-${j}`, pos: blockPos(s, j, gc), size: [s.sp * 0.84, s.sp * 0.84, 0.1], color: s.post ? 'orange' : 'blue', opacity: extra ? 0.35 : 1,
        tags: [s.post ? 'po' : 'przed', `k${s.h}`], info: `${s.post ? 'po' : 'przed'}, ${HW_NAMES[s.h]} sprzęt${extra ? ' (dołożony przy przeliczeniu)' : ''}` });
    }
  }
  if (o.mode === 'pairs') for (const s of stacks.filter((t) => t.post === 1)) {
    const b = stacks.find((t) => t.post === 0 && t.h === s.h)!;
    if (b.real === 0) continue;
    for (let j = 0; j < s.real; j++) {
      const a = blockPos(s, j, gc), e = blockPos(b, j % b.real, gc);
      pairLines.push({ key: `p${s.h}-${j}`, points: [[a[0], a[1], 0.15], lerp3([a[0], a[1], 0.15], [e[0], e[1], 0.15], p)], color: 'ink', width: 1, opacity: 0.45 });
    }
  }
  const labels: LabelItem[] = [];
  cells.forEach((c, h) => {
    labels.push({ key: `h${h}`, pos: [X[h], 9.6, 0], text: HW_NAMES[h], style: 'title' });
    labels.push({ key: `mb${h}`, pos: [X[h], Y_B + H_MAX + 0.45, 0], text: c.nB > 0 ? ms2(c.mB) : 'brak sesji', style: c.nB > 0 ? 'value' : 'muted', color: 'blue' });
    labels.push({ key: `ma${h}`, pos: [X[h], Y_A + H_MAX + 0.45, 0], text: c.nA > 0 ? ms2(c.mA) : 'brak sesji', style: c.nA > 0 ? 'value' : 'muted', color: 'orange' });
    const wTxt = (n: number, w: number): string => (o.mode === 'weights' ? `${fmtInt(n)} × ${Number.isFinite(w) ? fmtFixed(w, 2) : '—'}` : fmtCount(n, 'sesja', 'sesje', 'sesji'));
    labels.push({ key: `nb${h}`, pos: [X[h], Y_B - 0.45, 0], text: wTxt(c.nB, c.wB), style: 'muted' });
    labels.push({ key: `na${h}`, pos: [X[h], Y_A - 0.45, 0], text: wTxt(c.nA, c.wA), style: 'muted' });
    if (o.mode === 'diff' && c.nA > 0 && c.nB > 0) labels.push({ key: `d${h}`, pos: [X[h], 4.25, 0], text: `różnica ${fmtFixed(r2(c.mA) - r2(c.mB), 2)}`, style: 'value', color: 'accent' });
  });
  const LX = -8.4;
  labels.push(
    { key: 'lb', pos: [LX, 8.0, 0], text: 'przed', style: 'title', color: 'blue' },
    { key: 'lbm', pos: [LX, 7.2, 0], text: `średnia ${ms2(r.meanB)}`, style: 'value', color: 'blue' },
    { key: 'la', pos: [LX, 2.6, 0], text: 'po', style: 'title', color: 'orange' },
    { key: 'lam', pos: [LX, 1.8, 0], text: `średnia ${ms2(r.meanA)}`, style: 'value', color: 'orange' },
    { key: 'klamra', pos: [-10.55, 4.5, 0], text: ms2(methodValue(r, 'raw')), style: 'value', color: 'accent', anchor: 'left' },
  );
  if (o.mode === 'restd' && r.restdMean !== null) labels.push(
    { key: 'lr', pos: [LX, 1.0, 0], text: `w składzie ${r.ref === 'razem' ? 'obu grup' : r.ref}`, style: 'muted' },
    { key: 'lrm', pos: [LX, 0.3, 0], text: ms2(r.restdMean), style: 'value', color: 'accent' },
  );
  const brace: LineSeries[] = [
    { key: 'pion', points: [[-10.75, 7.2, 0], [-10.75, 1.8, 0]], color: 'accent', width: 2 },
    { key: 'g', points: [[-10.75, 7.2, 0], [-10.45, 7.2, 0]], color: 'accent', width: 2 },
    { key: 'd', points: [[-10.75, 1.8, 0], [-10.45, 1.8, 0]], color: 'accent', width: 2 },
  ];
  return {
    camera: CAM,
    actors: [
      { kind: 'blocks', id: 'klocki', shape: 'box', items: blocks },
      { kind: 'lines', id: 'pary', series: pairLines },
      { kind: 'lines', id: 'klamra', series: brace },
      { kind: 'labels', id: 'tablica', items: labels },
      ...barActors(r, o.shown, BAR_T),
    ],
    caption: o.caption,
  };
}

/** Odsetki całkowite sumujące się do 100 (metoda największych reszt): pokazane udziały wiersza dopełniają się. */
export function pctRow(counts: readonly number[]): number[] {
  const tot = counts.reduce((a, b) => a + b, 0);
  if (tot <= 0) return counts.map(() => 0);
  const exact = counts.map((n) => (100 * n) / tot), base = exact.map((x) => Math.floor(x + 1e-9));
  let left = 100 - base.reduce((a, b) => a + b, 0);
  const order = exact.map((_, i) => i).sort((i, j) => (exact[j] - base[j]) - (exact[i] - base[i]) || i - j);
  for (const i of order) { if (left <= 0) break; base[i] += 1; left -= 1; }
  return base;
}

/** Kadr pułapek i zadań: słupki metod + tabela składu u dołu. */
export function compactScene(r: Result, shown: readonly Method[], caption: string, headline?: string): SceneSpec {
  const cell = (n: number, pct: number, m: number): { text: string } => ({ text: n > 0 ? `${pct}% · ${ms2(m)}` : 'brak' });
  const pB = pctRow(r.cells.map((c) => c.nB)), pA = pctRow(r.cells.map((c) => c.nA));
  const table: OverlaySpec = {
    kind: 'table', id: 'sklad', placement: 'bottom', columns: ['', ...r.cells.map((c) => HW_NAMES[c.h])],
    rows: [
      { header: 'przed', cells: r.cells.map((c, i) => cell(c.nB, pB[i], c.mB)) },
      { header: 'po', cells: r.cells.map((c, i) => cell(c.nA, pA[i], c.mA)) },
    ],
  };
  const actors = barActors(r, shown, BAR_C);
  const top: LabelItem = { key: 'naglowek-sredniej', pos: [0, 7.0, 0], text: headline ?? `średnia przed ${ms2(r.meanB)} · po ${ms2(r.meanA)}`, style: 'value' };
  (actors[3] as { items: LabelItem[] }).items.push(top);
  return { camera: CAM_C, actors, overlays: [table], caption };
}

/** Przejście między dwoma obrazami (te same aktory): klocki i podpisy po kluczach, linie po punktach. */
export function mixScenes(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const prev = new Map(a.actors.map((x) => [`${x.kind}:${x.id}`, x]));
  const actors = b.actors.map((x): ActorSpec => {
    const y = prev.get(`${x.kind}:${x.id}`);
    if (!y) return x;
    if (x.kind === 'blocks' && y.kind === 'blocks') return { ...x, items: mixBlocks(y.items, x.items, p) };
    if (x.kind === 'labels' && y.kind === 'labels') return { ...x, items: mixLabels(y.items, x.items, p) };
    if (x.kind === 'lines' && y.kind === 'lines') {
      const old = new Map(y.series.map((s) => [s.key, s]));
      const series = x.series.map((s) => {
        const q = old.get(s.key);
        return q && q.points.length === s.points.length ? { ...s, points: s.points.map((pt, i) => lerp3(q.points[i], pt, p)) } : { ...s, opacity: (s.opacity ?? 1) * p };
      });
      const keys = new Set(x.series.map((s) => s.key));
      for (const q of y.series) if (!keys.has(q.key)) series.push({ ...q, opacity: (q.opacity ?? 1) * (1 - p) });
      return { ...x, series };
    }
    return p < 0.5 ? y : x;
  });
  return { ...b, actors };
}

