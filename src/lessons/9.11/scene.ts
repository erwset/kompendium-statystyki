/**
 * Lekcja 9.11 — sceny płaskie (ortho). Oś pionowa ≥ 106 px od lewej krawędzi (x = −7,6 przy 31 px na jednostkę).
 * Kolory części 9: blue = sesje i gracze (dane), orange = model, przedział grupowy, poziom z modelu,
 * ink = średnia gracza i budżet, muted = przedział naiwny, accent = wyróżniony gracz, blueSoft / orangeSoft = pasek rozrzutu.
 */
import { lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import { BUDGET, D_MS, MAX_DOTS, PLAYER_17, type Dataset, type Fit, type Reg, type ShrinkDemo, type Sim } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 18, viewWidth: 22 };
export const AX = -7.6, XR = 10.6, YB = -6.4, YT = 7;
export const MS_TITLE = 'czas klatki sesji (ms)';

export interface Dom { lo: number; hi: number }
/** Dziedzina osi czasu: 10–26 ms, a gdy dane wychodzą poza nią — poszerzona co 4 ms. */
export function msDomain(vals: ArrayLike<number>): Dom {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < vals.length; i++) { if (vals[i] < min) min = vals[i]; if (vals[i] > max) max = vals[i]; }
  return { lo: Math.min(10, 4 * Math.floor(min / 4)), hi: Math.max(26, 4 * Math.ceil(max / 4)) };
}
export const yOf = (dom: Dom, ms: number): number => YB + ((ms - dom.lo) / (dom.hi - dom.lo)) * (YT - YB);
const clampMs = (dom: Dom, ms: number): number => Math.min(dom.hi, Math.max(dom.lo, ms));

const line = (key: string, pts: Array<[number, number, number?]>, color: Color, width: number, extra: Partial<LineSeries> = {}): LineSeries =>
  ({ key, points: pts.map(([x, y, z]) => [x, y, z ?? 0.1]), color, width, ...extra });
/** Klamra pionowa (dwa zakończenia i kreska) w x, od ms lo do hi. */
function bracketV(key: string, dom: Dom, x: number, lo: number, hi: number, color: Color, width: number, cap: number, extra: Partial<LineSeries> = {}): LineSeries[] {
  const a = yOf(dom, clampMs(dom, lo)), b = yOf(dom, clampMs(dom, hi));
  return [line(`${key}-p`, [[x, a], [x, b]], color, width, extra), line(`${key}-d`, [[x - cap, a], [x + cap, a]], color, width, extra), line(`${key}-g`, [[x - cap, b], [x + cap, b]], color, width, extra)];
}
const ticksMs = (dom: Dom) => axisTicks([dom.lo, dom.hi], 4, fmtInt);
const yAxis = (dom: Dom, title: string = MS_TITLE): ActorSpec => ({ kind: 'axis', id: 'os-y', from: [AX, YB, 0], to: [AX, YT, 0], ticks: ticksMs(dom), tickDir: [-1, 0, 0], title });
const budgetLine = (dom: Dom): ActorSpec => ({ kind: 'lines', id: 'budzet', series: [line('b', [[AX, yOf(dom, BUDGET)], [XR, yOf(dom, BUDGET)]], 'ink', 2, { dashed: true, opacity: 0.8 })] });
const budgetLabel = (dom: Dom): LabelItem => ({ key: 'budzet', pos: [XR, yOf(dom, BUDGET) + 0.55, 0], text: `budżet ${fmtInt(BUDGET)} ms`, style: 'normal', color: 'ink', anchor: 'right' });
const msText = (v: number): string => fmtFixed(v, D_MS);
export const rangeText = (lo: number, hi: number): string => `[${msText(lo)}; ${msText(hi)}]`;

// ───────────────────────────── sesje i gracze ─────────────────────────────

export interface Dot { y: number; col: number; jx: number; hi?: boolean }
export interface Col { mean: number; level?: number }
const COL0 = AX + 0.5, COL1 = XR - 0.2, XC = -2.8, HALF = 3.4;
const colW = (G: number): number => (COL1 - COL0) / G;
const colX = (c: number, G: number): number => COL0 + (c + 0.5) * colW(G);

export interface ColsOpts { dom: Dom; G: number; dots: Dot[]; cols: Col[]; blend: number; grow: number; dash: number; levels: boolean; dotSize: number }
/** Kulki (jedna szeroka kolumna ↔ kolumny graczy, blend 0…1), kreski średnich graczy (ink) i poziomów z modelu (orange). */
export function columnsActors(o: ColsOpts): ActorSpec[] {
  const { dom, G } = o, w = colW(G);
  const items: BlockItem[] = o.dots.map((d, i) => {
    const x = lerp(XC + d.jx * HALF, colX(d.col, G) + d.jx * 0.4 * w, o.blend);
    const y = YB + (yOf(dom, d.y) - YB) * o.grow;
    return { key: `s${i}`, pos: [x, y, 0], size: o.dotSize, color: d.hi ? 'accent' : 'blue', opacity: (d.hi ? 0.9 : 0.6) * o.grow, tags: d.hi ? ['wyrozniony'] : ['sesje'], info: `${msText(d.y)} ms` };
  });
  const out: ActorSpec[] = [{ kind: 'blocks', id: 'sesje', shape: 'sphere', items }];
  const half = Math.min(0.45 * w, 0.5);
  if (o.dash > 0.001) {
    out.push({ kind: 'lines', id: 'srednie-graczy', series: o.cols.map((c, j) => line(`m${j}`, [[colX(j, G) - half, yOf(dom, c.mean)], [colX(j, G) + half, yOf(dom, c.mean)]], 'ink', 3, { opacity: o.dash, tags: ['gracz'] })) });
    if (o.levels) out.push({ kind: 'lines', id: 'poziomy', series: o.cols.map((c, j) => line(`l${j}`, [[colX(j, G) - half, yOf(dom, c.level ?? c.mean)], [colX(j, G) + half, yOf(dom, c.level ?? c.mean)]], 'orange', 3, { opacity: o.dash, tags: ['poziom'] })) });
  }
  return out;
}
const dotsOf = (d: Dataset): Dot[] => (d.n <= MAX_DOTS ? Array.from(d.values, (y, i) => ({ y, col: d.players[i], jx: d.jx[i] })) : []);
const meanDots = (cols: readonly Col[]): Dot[] => cols.map((c, j) => ({ y: c.mean, col: j, jx: ((j * 0.6180339887) % 1) * 2 - 1 }));

export interface SessionsOpts {
  /** 0 = jedna szeroka kolumna, 1 = kolumny graczy. */
  blend: number;
  grow: number;
  /** Przezroczystość średniej ogólnej i klamer. */
  over: number;
  dash: number;
  caption: string;
  /** Klamry przedziałów w widoku „sesje”: [dolny, górny, kolor, x]. */
  brackets: Array<{ lo: number; hi: number; color: Color; x: number; tag: string; name: string }>;
  /** Podpisy średniej i przedziału (kroki); w piaskownicy wyłączone. */
  labels: boolean;
  levels?: boolean;
}

export function sessionsScene(d: Dataset, f: Fit, o: SessionsOpts): SceneSpec {
  const dom = msDomain(d.values), few = d.n <= MAX_DOTS;
  const cols: Col[] = f.groupMeans.map((m, j) => ({ mean: m, level: f.shrunken[j] }));
  const ym = yOf(dom, f.mean), x1 = lerp(0.9, XR - 0.1, o.blend);
  const actors: ActorSpec[] = [yAxis(dom), ...columnsActors({ dom, G: d.G, dots: few ? dotsOf(d) : meanDots(cols), cols, blend: o.blend, grow: o.grow, dash: o.dash, levels: Boolean(o.levels), dotSize: few ? 0.2 : 0.3 }), budgetLine(dom)];
  actors.push({ kind: 'axis', id: 'os-x', from: [COL0, YB, 0], to: [COL1, YB, 0], ticks: [], title: 'gracz (od najniższej średniej do najwyższej)', opacity: o.blend });
  actors.push({ kind: 'lines', id: 'srednia', series: [line('m', [[AX + 0.2, ym], [x1, ym]], 'orange', 3, { opacity: o.over, tags: ['srednia'] })] });
  if (o.brackets.length) actors.push({ kind: 'lines', id: 'przedzialy', series: o.brackets.flatMap((b) => bracketV(b.tag, dom, b.x, b.lo, b.hi, b.color, 3, 0.3, { opacity: o.over * (1 - o.blend), tags: [b.tag] })) });
  const labels: LabelItem[] = [budgetLabel(dom)];
  if (!o.labels) for (const b of o.brackets) labels.push({ key: `nm-${b.tag}`, pos: [b.x, yOf(dom, clampMs(dom, b.hi)) + 0.55, 0], text: b.name, style: 'muted', anchor: 'center', opacity: o.over * (1 - o.blend), tags: [b.tag] });
  if (o.labels) {
    const b = o.brackets[0];
    labels.push(
      { key: 'sr', pos: [b.x + 0.5, ym, 0], text: `średnia ${msText(f.mean)} ms`, style: 'value', color: 'orange', anchor: 'left', opacity: o.over * (1 - o.blend), tags: ['srednia'] },
      { key: 'pr', pos: [b.x + 0.5, ym - 1.8, 0], text: `przedział ${rangeText(b.lo, b.hi)}`, style: 'muted', anchor: 'left', opacity: o.over * (1 - o.blend), tags: [b.tag] },
      { key: 'sr-g', pos: [XR, ym - 0.85, 0], text: `średnia ogólna ${msText(f.mean)} ms`, style: 'value', color: 'orange', anchor: 'right', opacity: o.over * o.blend, tags: ['srednia'] },
    );
  }
  if (!few) labels.push({ key: 'za-duzo', pos: [(AX + XR) / 2, YT + 0.2, 0], text: 'za dużo kulek — pokazujemy średnie graczy', style: 'muted', anchor: 'center' });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}

/** Obraz przed pierwszym krokiem: sama oś i budżet. */
export function emptyScene(caption: string): SceneSpec {
  const dom: Dom = { lo: 10, hi: 26 };
  return { camera: CAM, actors: [yAxis(dom), budgetLine(dom), { kind: 'labels', id: 'podpisy', items: [budgetLabel(dom)] }], caption };
}

// ───────────────────────────── pasek rozrzutu i efektywna liczebność ─────────────────────────────

export function varianceScene(f: Fit, caption: string): SceneSpec {
  const total = f.between + f.within, k = 14 / total, x0 = -6.4, kN = 14 / f.n;
  const box = (key: string, x: number, y: number, w: number, h: number, color: Color, tag: string): BlockItem => ({ key, pos: [x + w / 2, y, 0], size: [Math.max(w, 0.02), h, 0.1], color, tags: [tag] });
  const wBetween = f.between * k, wWithin = f.within * k;
  const bars: BlockItem[] = [
    box('miedzy', x0, 3.2, wBetween, 1.2, 'blueSoft', 'miedzy'),
    box('wewnatrz', x0 + wBetween, 3.2, wWithin, 1.2, 'orangeSoft', 'wewnatrz'),
    box('n-wiersze', x0, -1.2, f.n * kN, 0.9, 'blue', 'wiersze'),
    box('n-efektywna', x0, -3, f.effN * kN, 0.9, 'orange', 'efektywna'),
    box('n-gracze', x0, -4.8, f.G * kN, 0.9, 'blueSoft', 'gracze'),
  ];
  const labels: LabelItem[] = [
    { key: 't1', pos: [x0, 6.3, 0], text: 'Z czego składa się rozrzut czasu klatki sesji', style: 'title', anchor: 'left', keepLit: true },
    { key: 'miedzy', pos: [x0, 4.9, 0], text: `między graczami ${fmtFixed(f.between, 2)}`, style: 'normal', color: 'blue', anchor: 'left', tags: ['miedzy'] },
    { key: 'wewnatrz', pos: [x0 + wBetween + wWithin / 2, 4.9, 0], text: `wewnątrz gracza ${fmtFixed(f.within, 2)}`, style: 'normal', color: 'orange', anchor: 'center', tags: ['wewnatrz'] },
    { key: 'razem', pos: [x0, 2.2, 0], text: `razem ${fmtFixed(total, 2)} (między + wewnątrz, ms²)`, style: 'muted', anchor: 'left' },
    { key: 't2', pos: [x0, 0.7, 0], text: 'Ilu niezależnym sesjom odpowiada ta tabela', style: 'title', anchor: 'left', keepLit: true },
    { key: 'l-wiersze', pos: [x0 + f.n * kN + 0.3, -1.2, 0], text: `${fmtInt(f.n)} wierszy`, style: 'normal', anchor: 'left', tags: ['wiersze'] },
    { key: 'l-efektywna', pos: [x0 + f.effN * kN + 0.3, -3, 0], text: `${fmtInt(f.effN)} niezależnych sesji (efektywna liczebność)`, style: 'normal', color: 'orange', anchor: 'left', tags: ['efektywna'] },
    { key: 'l-gracze', pos: [x0 + f.G * kN + 0.3, -4.8, 0], text: `${fmtInt(f.G)} graczy`, style: 'normal', anchor: 'left', tags: ['gracze'] },
  ];
  return { camera: CAM, actors: [{ kind: 'blocks', id: 'paski', shape: 'box', items: bars }, { kind: 'labels', id: 'podpisy', items: labels }], caption };
}

// ───────────────────────────── dwa przedziały obok siebie ─────────────────────────────

/** Dziedzina osi w scenach z przedziałami: stała dla kroków, żeby zmiany było widać. */
export const INTERVAL_DOM: Dom = { lo: 16.5, hi: 19 };
export const WIDE_DOM: Dom = { lo: 16, hi: 19.4 };

export function intervalsScene(f: Fit, dom: Dom, caption: string): SceneSpec {
  const xn = -2, xg = 3.4;
  const series = [
    ...bracketV('n', dom, xn, f.naiveLo, f.naiveHi, 'muted', 3, 0.4, { tags: ['naiwny'] }),
    ...bracketV('g', dom, xg, f.groupedLo, f.groupedHi, 'orange', 6, 0.5, { tags: ['grupowy'] }),
  ];
  const dot = (key: string, x: number, v: number, color: Color): BlockItem => ({ key, pos: [x, yOf(dom, clampMs(dom, v)), 0.2], size: 0.3, color, tags: [key] });
  const labels: LabelItem[] = [
    budgetLabel(dom),
    { key: 'n-gora', pos: [xn, yOf(dom, clampMs(dom, f.naiveHi)) + 0.5, 0], text: `naiwny ${rangeText(f.naiveLo, f.naiveHi)}`, style: 'normal', anchor: 'center', tags: ['naiwny'] },
    { key: 'g-gora', pos: [xg, yOf(dom, clampMs(dom, f.groupedHi)) + 0.5, 0], text: `grupowy ${rangeText(f.groupedLo, f.groupedHi)}`, style: 'normal', color: 'orange', anchor: 'center', tags: ['grupowy'] },
    { key: 'n-dol', pos: [xn, yOf(dom, clampMs(dom, f.naiveLo)) - 0.5, 0], text: 'wszystkie sesje niezależne', style: 'muted', anchor: 'center', tags: ['naiwny'] },
    { key: 'g-dol', pos: [xg, yOf(dom, clampMs(dom, f.groupedLo)) - 0.5, 0], text: `${fmtInt(f.G)} niezależnych graczy`, style: 'muted', anchor: 'center', tags: ['grupowy'] },
  ];
  return {
    camera: CAM, caption,
    actors: [
      yAxis(dom, 'średni czas klatki (ms)'), budgetLine(dom),
      { kind: 'lines', id: 'przedzialy', series },
      { kind: 'blocks', id: 'srodki', shape: 'sphere', items: [dot('naiwny', xn, f.mean, 'muted'), dot('grupowy', xg, f.grand, 'orange')] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
  };
}

/** Dwa układy danych obok siebie: dla każdego przedział naiwny (cienka klamra) i grupowy (gruba); porównanie „przed” i „po”. */
export function compareScene(a: Fit, b: Fit, nameA: string, nameB: string, caption: string): SceneSpec {
  const dom = WIDE_DOM, xs = [-5.4, -2.4, 1.2, 4.2];
  const sets = [{ f: a, xn: xs[0], xg: xs[1], name: nameA, k: 0 }, { f: b, xn: xs[2], xg: xs[3], name: nameB, k: 1 }];
  const series: LineSeries[] = [], dots: BlockItem[] = [], labels: LabelItem[] = [budgetLabel(dom)];
  const half = (v: number): string => `±${fmtFixed(v, 3)}`;
  for (const { f, xn, xg, name, k } of sets) {
    series.push(...bracketV(`n${k}`, dom, xn, f.naiveLo, f.naiveHi, 'muted', 3, 0.35, { tags: ['naiwny'] }), ...bracketV(`g${k}`, dom, xg, f.groupedLo, f.groupedHi, 'orange', 6, 0.45, { tags: ['grupowy'] }));
    dots.push({ key: `dn${k}`, pos: [xn, yOf(dom, clampMs(dom, f.mean)), 0.2], size: 0.3, color: 'muted', tags: ['naiwny'] }, { key: `dg${k}`, pos: [xg, yOf(dom, clampMs(dom, f.grand)), 0.2], size: 0.3, color: 'orange', tags: ['grupowy'] });
    labels.push(
      { key: `n${k}-dol`, pos: [xn, yOf(dom, clampMs(dom, f.naiveLo)) - 0.5, 0], text: `naiwny ${half(f.naiveHalf)}`, style: 'normal', anchor: 'center', tags: ['naiwny'] },
      { key: `g${k}-gora`, pos: [xg, yOf(dom, clampMs(dom, f.groupedHi)) + 0.5, 0], text: `grupowy ${half(f.groupedHalf)}`, style: 'normal', color: 'orange', anchor: 'center', tags: ['grupowy'] },
      { key: `t${k}`, pos: [(xn + xg) / 2, -5.6, 0], text: name, style: 'normal', anchor: 'center', keepLit: true },
    );
  }
  return {
    camera: CAM, caption,
    actors: [
      yAxis(dom, 'średni czas klatki (ms)'), budgetLine(dom),
      { kind: 'lines', id: 'przedzialy', series },
      { kind: 'blocks', id: 'srodki', shape: 'sphere', items: dots },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
  };
}

// ───────────────────────────── 100 przedziałów jeden pod drugim ─────────────────────────────

export function simScene(sim: Sim, mu: number, caption: string): SceneSpec {
  let r = 1;
  for (const p of sim.shown) r = Math.max(r, Math.abs(p.cn - mu) + p.hn, Math.abs(p.cg - mu) + p.hg);
  const R = Math.ceil(r * 2) / 2, lo = mu - R, hi = mu + R;
  const panels = [
    { id: 'naiwny', x0: -7.4, x1: -1.0, color: 'muted' as Color, w: 1.5, pick: (p: Sim['shown'][number]) => ({ c: p.cn, h: p.hn, ok: p.okN }), hits: sim.naive, name: 'naiwny' },
    { id: 'grupowy', x0: 1.4, x1: 7.8, color: 'orange' as Color, w: 2, pick: (p: Sim['shown'][number]) => ({ c: p.cg, h: p.hg, ok: p.okG }), hits: sim.grouped, name: 'grupowy' },
  ];
  const yTop = 5.2, yBot = -5.2, row = (i: number): number => yTop + ((yBot - yTop) * (i + 0.5)) / Math.max(1, sim.shown.length);
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  const fmt = (v: number): string => fmtFixed(v, R <= 1.5 ? 1 : 0);
  for (const pn of panels) {
    const xOf = (ms: number): number => pn.x0 + ((Math.min(hi, Math.max(lo, ms)) - lo) / (hi - lo)) * (pn.x1 - pn.x0);
    actors.push({ kind: 'axis', id: `os-${pn.id}`, from: [pn.x0, yBot - 0.5, 0], to: [pn.x1, yBot - 0.5, 0], ticks: axisTicks([lo, hi], 4, fmt), title: 'średni czas klatki (ms)' });
    actors.push({ kind: 'lines', id: `powt-${pn.id}`, series: sim.shown.map((p, i) => { const q = pn.pick(p); return line(`p${i}`, [[xOf(q.c - q.h), row(i)], [xOf(q.c + q.h), row(i)]], pn.color, pn.w, { opacity: q.ok ? 0.9 : 0.25, tags: [pn.id] }); }) });
    actors.push({ kind: 'lines', id: `prawda-${pn.id}`, series: [line('t', [[xOf(mu), yBot - 0.3], [xOf(mu), yTop + 0.3]], 'ink', 2, { dashed: true })] });
    labels.push({ key: `t-${pn.id}`, pos: [(pn.x0 + pn.x1) / 2, yTop + 1.0, 0], text: `${pn.name}: obejmuje prawdę w ${fmtPct(pn.hits / sim.done, 1)}`, style: 'normal', color: pn.id === 'grupowy' ? 'orange' : 'ink', anchor: 'center', tags: [pn.id] });
  }
  labels.push({ key: 'prawda', pos: [XR, yTop + 1.9, 0], text: `przerywana linia: prawdziwa średnia ${fmtFixed(mu, 1)} ms (tylko w symulacji)`, style: 'muted', anchor: 'right' });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption };
}

// ───────────────────────────── regresja ze sprzętem ─────────────────────────────

const PLAN_L = -4.6, PLAN_R = -0.4, PANEL0 = 4.2, PANEL1 = 10.4, COEF_DOM: Dom = { lo: -4, hi: 1 };

export function regressionScene(r: Reg, caption: string): SceneSpec {
  const dom = msDomain(r.y), half = r.playerMeans.length / 2;
  const items: BlockItem[] = Array.from(r.y, (y, i) => ({ key: `s${i}`, pos: [(r.x[i] ? PLAN_R : PLAN_L) + r.jx[i] * 1.5, yOf(dom, y), 0], size: 0.2, color: 'blue' as Color, opacity: 0.55, tags: ['sesje'], info: `${msText(y)} ms` }));
  const pm = r.playerMeans.map((m, j) => [(j < half ? PLAN_L : PLAN_R) + ((j % half) - (half - 1) / 2) * 0.3, yOf(dom, m)] as [number, number]);
  const cx = (v: number): number => PANEL0 + ((Math.min(COEF_DOM.hi, Math.max(COEF_DOM.lo, v)) - COEF_DOM.lo) / (COEF_DOM.hi - COEF_DOM.lo)) * (PANEL1 - PANEL0);
  const hBracket = (key: string, y: number, lo: number, hi: number, color: Color, w: number, tag: string): LineSeries[] =>
    [line(`${key}-p`, [[cx(lo), y], [cx(hi), y]], color, w, { tags: [tag] }), line(`${key}-d`, [[cx(lo), y - 0.25], [cx(lo), y + 0.25]], color, w, { tags: [tag] }), line(`${key}-g`, [[cx(hi), y - 0.25], [cx(hi), y + 0.25]], color, w, { tags: [tag] })];
  const range2 = (a: number, b: number): string => `${fmtSigned(a, 2)} … ${fmtSigned(b, 2)}`;
  const actors: ActorSpec[] = [
    yAxis(dom),
    { kind: 'axis', id: 'os-x', from: [AX, YB, 0], to: [1.8, YB, 0], ticks: [{ t: (PLAN_L - AX) / (1.8 - AX), label: 'słaby sprzęt' }, { t: (PLAN_R - AX) / (1.8 - AX), label: 'mocny sprzęt' }] },
    { kind: 'blocks', id: 'sesje', shape: 'sphere', items },
    { kind: 'lines', id: 'srednie-graczy', series: pm.map(([x, y], j) => line(`m${j}`, [[x - 0.12, y], [x + 0.12, y]], 'ink', 3, { tags: ['gracz'] })) },
    { kind: 'lines', id: 'prosta', series: [line('p', [[PLAN_L, yOf(dom, r.intercept)], [PLAN_R, yOf(dom, r.intercept + r.slope)]], 'orange', 3, { tags: ['prosta'] })] },
    { kind: 'axis', id: 'os-wsp', from: [PANEL0, 0.6, 0], to: [PANEL1, 0.6, 0], ticks: axisTicks([COEF_DOM.lo, COEF_DOM.hi], 5, fmtInt), title: 'efekt sprzętu (ms)' },
    { kind: 'lines', id: 'zero', series: [line('z', [[cx(0), 0.6], [cx(0), 6.2]], 'ink', 2, { opacity: 0.7 })] },
    { kind: 'lines', id: 'wsp', series: [...hBracket('o', 2.6, r.ordLo, r.ordHi, 'muted', 3, 'zwykly'), ...hBracket('c', 4.6, r.cluLo, r.cluHi, 'orange', 6, 'grupowy')] },
    {
      kind: 'labels', id: 'podpisy', items: [
        { key: 'o', pos: [cx((r.ordLo + r.ordHi) / 2), 1.8, 0], text: `zwykły: ${range2(r.ordLo, r.ordHi)}`, style: 'normal', anchor: 'center', tags: ['zwykly'] },
        { key: 'c', pos: [cx((r.cluLo + r.cluHi) / 2), 3.8, 0], text: `grupowy: ${range2(r.cluLo, r.cluHi)}`, style: 'normal', color: 'orange', anchor: 'center', tags: ['grupowy'] },
        { key: 'z', pos: [cx(0), 6.7, 0], text: 'bez efektu', style: 'muted', anchor: 'center' },
      ],
    },
  ];
  return { camera: CAM, actors, caption };
}

// ───────────────────────────── pułapka 2: poziomy z modelu ─────────────────────────────

export function shrinkScene(s: ShrinkDemo, caption: string): SceneSpec {
  const G = s.players.length, vals = s.players.flatMap((p) => p.values), dom = msDomain(vals);
  let i = 0;
  const dots: Dot[] = s.players.flatMap((p, col) => p.values.map((y) => ({ y, col, jx: s.jx[i++], hi: p.id === PLAYER_17.id })));
  const cols: Col[] = s.players.map((p) => ({ mean: p.mean, level: p.level }));
  const c17 = s.players.findIndex((p) => p.id === PLAYER_17.id), p17 = s.players[c17];
  const labels: LabelItem[] = [
    budgetLabel(dom),
    { key: 'g17', pos: [colX(c17, G) - 0.2, yOf(dom, Math.max(p17.mean, p17.level)) + 0.9, 0], text: `gracz ${PLAYER_17.id}: ${fmtCount(p17.sessions, 'sesja', 'sesje', 'sesji')}`, style: 'normal', color: 'accent', anchor: 'right', tags: ['wyrozniony'] },
  ];
  return {
    camera: CAM, caption,
    actors: [
      yAxis(dom), ...columnsActors({ dom, G, dots, cols, blend: 1, grow: 1, dash: 1, levels: true, dotSize: 0.2 }), budgetLine(dom),
      { kind: 'axis', id: 'os-x', from: [COL0, YB, 0], to: [COL1, YB, 0], ticks: [], title: 'gracz (od najniższej średniej do najwyższej)' },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
  };
}
