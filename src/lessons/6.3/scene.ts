/**
 * Lekcja 6.3 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), dwa piętra:
 *   góra — histogram populacji (niebieski): udział obserwacji w koszykach policzony z rozkładu (bez losowania),
 *          albo — w pułapce 2 — histogram konkretnych danych; znaczniki mediany i średniej,
 *   dół  — histogram średnich z prób (pomarańczowy) na osi dopasowanej do ich zakresu; cienka linia `ink` = dzwon
 *          o środku w prawdzie i szerokości odchylenie / pierwiastek z n; szare pola = ogony poza ± 1,96 błędu
 *          z odczytami „z prawej: 4,0% (dzwon: 2,5%)”; przerywana `ink` = prawdziwa średnia populacji.
 * Pułapka 1 ma własny obraz: 100 przedziałów „± 2 błędy standardowe” jeden nad drugim.
 * Dwa układy: L_STEPS (Kroki, Piaskownica: 684×631) i L_SMALL (Pułapki 667×450, Zadania 624×470).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { axisTicks, binCounts, linearScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, LiveFormula, OverlaySpec, SceneSpec } from '../../engine/types';
import { normalPdf } from '../../stats/prob';
import { ANCHOR_REPS, BAND, CLIP, CRASH, CUT_PCT, BELL_TAIL, MEDIAN, N_BELL, N_RULE, PARETO, anchorAt, popCdf, tailsOf, truthOf, typicalCounts, type PopId, type Sim } from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const sesjiGen = (n: number): string => fmtCountCase(n, 'sesji', 'sesji');
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
export const srednich = (n: number): string => fmtCount(n, 'średnia', 'średnie', 'średnich');
export const srednichGen = (n: number): string => fmtCountCase(n, 'średniej', 'średnich');
/** Przyimek przed liczbą: „ze 100”, „ze 100 000”, „ze 7”, ale „z 30”, „z 1 000”. */
export function zZe(n: number): string {
  let g = Math.round(Math.abs(n));
  while (g >= 1000) g = Math.floor(g / 1000);
  return (g >= 100 && g < 200) || String(g).startsWith('7') ? 'ze' : 'z';
}
export const klatek = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
export const klatkach = (n: number): string => fmtCountCase(n, 'klatce', 'klatkach');
export const klatekGen = (n: number): string => fmtCountCase(n, 'klatki', 'klatek');
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
/** Odsetek z jednym miejscem: „4,0%”. */
export const p1 = (x: number): string => fmtPct(x, 1);
/** Liczba obserwacji w próbie z odmianą dla populacji. */
export const unitName = (pop: PopId, n: number): string =>
  pop === 'jedna' ? klatek(n) : pop === 'pareto' ? fmtCount(n, 'zawieszenie', 'zawieszenia', 'zawieszeń') : sesji(n);

export const UNIT: Record<PopId, string> = { sesja: 'min', klatka: 'ms', jedna: 'ms', pareto: 's', przyciecie: '', awaria: '' };
/** Wartość z jednostką (odsetek dla tak/nie). */
export function val(pop: PopId, x: number, d = 2): string {
  if (pop === 'przyciecie' || pop === 'awaria') return fmtPct(x, d - 1 < 0 ? 0 : d - 1);
  return `${fmtFixed(x, d)} ${UNIT[pop]}`;
}
/** Nazwa populacji w mianowniku i z czym się kojarzy. */
export const POP_NAME: Record<PopId, string> = {
  sesja: 'czas sesji',
  klatka: 'średni czas klatki sesji (Arena)',
  przyciecie: `przycięcie tak/nie (szansa ${fmtPct(CLIP)})`,
  awaria: `awaria tak/nie (szansa ${fmtPct(CRASH)})`,
  pareto: 'czas zawieszenia klienta (Pareto)',
  jedna: 'klatki z jednej sesji',
};

// ───────────────────────────── układy ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  topAxis: number;
  topMax: number;
  /** Dwa wiersze podpisów nad górnym histogramem. */
  topRows: [number, number];
  botAxis: number;
  botMax: number;
  truthRow: number;
  tailRow: number;
}

const cam = (vh: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: 23.4 });

export const L_STEPS: Layout = { cam: cam(21.6), topAxis: 3.4, topMax: 4.2, topRows: [8.05, 8.85], botAxis: -8.0, botMax: 5.8, truthRow: -1.55, tailRow: -0.75 };
export const L_SMALL: Layout = { cam: cam(17.6), topAxis: 2.5, topMax: 3.0, topRows: [5.95, 6.75], botAxis: -6.3, botMax: 4.2, truthRow: -1.45, tailRow: -0.65 };

export const X: [number, number] = [-9.5, 9.5];

// ───────────────────────────── górny histogram ─────────────────────────────

interface TopAxis {
  domain: [number, number];
  /** Krawędzie koszyków; ostatni koszyk „i więcej” (gdy `overflow`). */
  edges: number[];
  overflow: boolean;
  ticks: AxisTick[];
  title: string;
}

function rangeEdges(a: number, b: number, w: number): number[] {
  const out: number[] = [];
  for (let k = 0; a + k * w <= b + 1e-9; k++) out.push(a + k * w);
  return out;
}

const TOP_AXES: Record<PopId, TopAxis> = (() => {
  const mk = (domain: [number, number], edges: number[], overflow: boolean, ticks: number[], title: string, last?: string): TopAxis => {
    const x = linearScale(domain, [0, 1]);
    const t: AxisTick[] = ticks.map((v) => ({ t: x(v), label: fmtInt(v) }));
    if (last) t.push({ t: x((edges[edges.length - 1] + domain[1]) / 2), label: last });
    return { domain, edges, overflow, ticks: t, title };
  };
  const flags = (title: string): TopAxis => ({
    domain: [-0.6, 1.6],
    edges: [],
    overflow: false,
    ticks: [
      { t: 0.6 / 2.2, label: '0 (nie)' },
      { t: 1.6 / 2.2, label: '1 (tak)' },
    ],
    title,
  });
  return {
    sesja: mk([0, 125], rangeEdges(0, 120, 5), true, [0, 20, 40, 60, 80, 100], 'czas jednej sesji (min)', `${fmtInt(120)}+`),
    klatka: mk([10, 32], rangeEdges(10, 32, 0.5), false, [10, 14, 18, 22, 26, 30], 'średni czas klatki jednej sesji (ms)'),
    jedna: mk([0, 42], rangeEdges(0, 42, 1), false, [0, 10, 20, 30, 40], 'czas jednej klatki (ms)'),
    pareto: mk([PARETO.min, 11.5], rangeEdges(PARETO.min, 11, 0.5), true, [1, 3, 5, 7, 9], 'czas jednego zawieszenia (s)', `${fmtInt(11)}+`),
    przyciecie: flags('przycięcie w jednej sesji'),
    awaria: flags('awaria w jednej sesji'),
  };
})();

export interface TopLook {
  pop: PopId;
  /** Konkretne dane zamiast rozkładu (pułapka 2). */
  values?: ArrayLike<number>;
  marks: Array<{ value: number; text: string }>;
  title?: string;
}

const topCache = new Map<string, BlockItem[]>();

function topBars(L: Layout, top: TopLook): BlockItem[] {
  const key = `${L.topAxis}|${top.pop}`;
  if (!top.values && topCache.has(key)) return topCache.get(key)!;
  const ax = TOP_AXES[top.pop];
  const x = linearScale(ax.domain, X);
  const bars: Array<{ c: number; w: number; p: number }> = [];
  if (top.pop === 'przyciecie' || top.pop === 'awaria') {
    const ones = top.values ? Array.from(top.values).filter((v) => v === 1).length / top.values.length : 1 - popCdf(top.pop, 0.5);
    bars.push({ c: 0, w: 0.5, p: 1 - ones }, { c: 1, w: 0.5, p: ones });
  } else {
    const e = ax.edges;
    const counts = top.values ? binCounts(top.values, { min: e[0], max: e[e.length - 1], bins: e.length - 1 }) : null;
    let over = 0;
    if (top.values) for (let i = 0; i < top.values.length; i++) if (top.values[i] > e[e.length - 1]) over++;
    const total = top.values ? top.values.length : 1;
    for (let i = 0; i + 1 < e.length; i++) {
      const p = counts ? counts[i] / total : popCdf(top.pop, e[i + 1]) - popCdf(top.pop, e[i]);
      bars.push({ c: (e[i] + e[i + 1]) / 2, w: e[i + 1] - e[i], p });
    }
    if (ax.overflow) {
      const last = e[e.length - 1];
      bars.push({ c: (last + ax.domain[1]) / 2, w: ax.domain[1] - last, p: top.values ? over / total : 1 - popCdf(top.pop, last) });
    }
  }
  const pMax = Math.max(...bars.map((b) => b.p));
  const out: BlockItem[] = [];
  bars.forEach((b, i) => {
    if (b.p <= 0) return;
    const h = Math.max(0.03, (b.p / pMax) * L.topMax);
    const w = Math.abs(x(b.c + b.w / 2) - x(b.c - b.w / 2)) * 0.9;
    out.push({ key: `t${i}`, pos: [x(b.c), L.topAxis + h / 2, 0], size: [w, h, 0.05], color: 'blue', tags: ['populacja'], info: fmtPct(b.p, 1) });
  });
  if (!top.values) topCache.set(key, out);
  return out;
}

// ───────────────────────────── dolny histogram ─────────────────────────────

export interface BotLook {
  sim: Sim;
  /** Ile pierwszych średnich (histogram narastający). */
  count?: number;
  /** Krycie linii dzwonu i pól ogonów (0 — brak). */
  bell: number;
  tails: number;
  title: string;
  truthText: string;
}

interface BotAxis {
  lo: number;
  hi: number;
  bins: number;
  w: number;
  /** Ile średnich poza osią z prawej (tylko Pareto: oś ucięta na 99. percentylu). */
  beyond: number;
  scaleMax: number;
}

const axisCache = new WeakMap<Float64Array, BotAxis>();
/** Czas sesji: oś średnich kończy się na 99,9. percentylu (pojedyncze ogromne średnie przy małych próbach). */
const SESSION_CUT_PCT = 99.9;

/** Oś dolna dopasowana do zakresu średnich; tak/nie — koszyki na wartościach k / n. */
export function botAxis(sim: Sim): BotAxis {
  const hit = axisCache.get(sim.means);
  if (hit) return hit;
  let lo = Infinity;
  let hi = -Infinity;
  for (const m of sim.means) {
    if (m < lo) lo = m;
    if (m > hi) hi = m;
  }
  let beyond = 0;
  if (sim.pop === 'pareto' || sim.pop === 'sesja') {
    // długi ogon: oś kończy się na percentylu średnich (Pareto: 99., czas sesji: 99,9.), reszta w podpisie „dalej”
    const sorted = Float64Array.from(sim.means).sort();
    const cut = sorted[Math.floor(((sim.pop === 'pareto' ? CUT_PCT : SESSION_CUT_PCT) / 100) * (sorted.length - 1))];
    const t = truthOf(sim.pop, sim.n);
    hi = sim.pop === 'pareto' ? cut : Math.max(cut, t.mean + 3.5 * t.se);
    if (sim.pop === 'sesja') lo = Math.min(lo, t.mean - 3.5 * t.se);
    for (const m of sim.means) if (m > hi) beyond++;
  } else if (sim.pop !== 'jedna') {
    const t = truthOf(sim.pop, sim.n);
    lo = Math.min(lo, t.mean - 3.5 * t.se);
    hi = Math.max(hi, t.mean + 3.5 * t.se);
  }
  if (sim.pop === 'sesja' || sim.pop === 'przyciecie' || sim.pop === 'awaria') lo = Math.max(0, lo);
  if (sim.pop === 'przyciecie' || sim.pop === 'awaria') hi = Math.min(1, hi);
  let w: number;
  let bins: number;
  if (sim.pop === 'przyciecie' || sim.pop === 'awaria') {
    const step = 1 / sim.n;
    w = step * Math.max(1, Math.ceil((hi - lo) / 50 / step));
    lo = (Math.round(lo / step) - 0.5) * step;
    bins = Math.max(1, Math.ceil((hi + 0.5 * step - lo) / w));
    hi = lo + bins * w;
  } else {
    bins = 50;
    const pad = (hi - lo) * 0.02;
    lo = sim.pop === 'pareto' ? lo : lo - pad;
    hi += sim.pop === 'pareto' || beyond > 0 ? 0 : pad;
    w = (hi - lo) / bins;
  }
  const counts = binCounts(sim.means, { min: lo, max: hi, bins });
  const out = { lo, hi, bins, w, beyond, scaleMax: Math.max(1, ...counts) };
  axisCache.set(sim.means, out);
  return out;
}

function botTicks(lo: number, hi: number, pop: PopId): AxisTick[] {
  if (pop === 'przyciecie' || pop === 'awaria') {
    const fmt = (v: number): string => fmtPct(v, hi - lo < 0.05 ? 1 : 0);
    return axisTicks([lo, hi], 6, fmt);
  }
  const span = hi - lo;
  return axisTicks([lo, hi], 7, (v) => (span < 4 ? fmtFixed(v, 1) : fmtInt(v)));
}

// ───────────────────────────── obraz ─────────────────────────────

export interface Look {
  top: TopLook | null;
  bot: BotLook | null;
  table?: OverlaySpec | null;
  caption: string;
}

/** Podpis ogona: „z prawej: 4,0% (dzwon: 2,5%)”. */
export const tailText = (side: 'prawej' | 'lewej', share: number): string => `z ${side}: ${p1(share)} (dzwon: ${p1(BELL_TAIL)})`;

const BELL_POINTS = 161;

export function scene(L: Layout, look: Look): SceneSpec {
  const topBlocks: BlockItem[] = [];
  const topLines: LineSeries[] = [];
  const topLabels: LabelItem[] = [];
  let topAxisSpec: ActorSpec = { kind: 'axis', id: 'os-gora', from: [X[0], L.topAxis, 0], to: [X[1], L.topAxis, 0], ticks: [], opacity: 0 };
  if (look.top) {
    const ax = TOP_AXES[look.top.pop];
    const x = linearScale(ax.domain, X);
    topBlocks.push(...topBars(L, look.top));
    topAxisSpec = { ...topAxisSpec, ticks: ax.ticks, title: look.top.title ?? ax.title, opacity: 1 };
    look.top.marks.forEach((m, i) => {
      const mx = x(Math.min(ax.domain[1], Math.max(ax.domain[0], m.value)));
      const y = L.topRows[i % 2];
      topLines.push({ key: `z${i}`, points: [[mx, L.topAxis, 0.15], [mx, y - 0.3, 0.15]], color: 'ink', width: 1.5, tags: ['populacja'] });
      topLabels.push({ key: `z${i}`, pos: [mx - 0.1, y, 0], text: m.text, anchor: 'left', tags: ['populacja'], keepLit: true });
    });
  }
  const bars: BlockItem[] = [];
  const botLines: LineSeries[] = [];
  const botLabels: LabelItem[] = [];
  const planes: ActorSpec[] = [];
  let botAxisSpec: ActorSpec = { kind: 'axis', id: 'os-dol', from: [X[0], L.botAxis, 0], to: [X[1], L.botAxis, 0], ticks: [], opacity: 0 };
  let leftPlane = { c: X[0], w: 0.001, o: 0 };
  let rightPlane = { c: X[1], w: 0.001, o: 0 };
  if (look.bot) {
    const b = look.bot;
    const A = botAxis(b.sim);
    const x = linearScale([A.lo, A.hi], X);
    const t = truthOf(b.sim.pop, b.sim.n);
    botAxisSpec = { ...botAxisSpec, ticks: botTicks(A.lo, A.hi, b.sim.pop), title: b.title, opacity: 1 };
    const counts = binCounts(b.sim.means, { min: A.lo, max: A.hi, bins: A.bins, count: b.count });
    const bw = Math.abs(x(A.lo + A.w) - x(A.lo)) * 0.9;
    counts.forEach((k, i) => {
      if (k === 0) return;
      const h = (k / A.scaleMax) * L.botMax;
      bars.push({ key: `b${i}`, pos: [x(A.lo + (i + 0.5) * A.w), L.botAxis + h / 2, 0], size: [bw, h, 0.05], color: 'orange', tags: ['srednie'], info: srednich(k) });
    });
    const tx = x(t.mean);
    botLines.push({ key: 'prawda', points: [[tx, L.botAxis, 0.12], [tx, L.truthRow - 0.35, 0.12]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    const right = b.truthText.length * 0.26;
    const anchor: 'left' | 'right' | 'center' = tx - right / 2 < X[0] ? 'left' : tx + right / 2 > X[1] ? 'right' : 'center';
    botLabels.push({ key: 'prawda', pos: [anchor === 'left' ? tx - 0.1 : anchor === 'right' ? tx + 0.1 : tx, L.truthRow, 0], text: b.truthText, anchor, tags: ['prawda'], keepLit: true });
    if (Number.isFinite(t.se)) {
      const total = b.sim.means.length;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i < BELL_POINTS; i++) {
        const v = A.lo + ((A.hi - A.lo) * i) / (BELL_POINTS - 1);
        const k = total * A.w * normalPdf(v, t.mean, t.se);
        pts.push([x(v), L.botAxis + Math.min(L.botMax * 1.08, (k / A.scaleMax) * L.botMax), 0.18]);
      }
      botLines.push({ key: 'dzwon', points: pts, color: 'ink', width: 1.5, opacity: b.bell, tags: ['dzwon'] });
      const T = tailsOf(b.sim);
      const lx = x(Math.max(A.lo, Math.min(A.hi, T.lo)));
      const rx = x(Math.max(A.lo, Math.min(A.hi, T.hi)));
      leftPlane = { c: (X[0] + lx) / 2, w: Math.max(0.001, lx - X[0]), o: 0.16 * b.tails };
      rightPlane = { c: (rx + X[1]) / 2, w: Math.max(0.001, X[1] - rx), o: 0.16 * b.tails };
      botLabels.push(
        { key: 'ogon-l', pos: [X[0] - 0.1, L.tailRow, 0], text: tailText('lewej', T.left / T.count), anchor: 'left', tags: ['ogon-lewy'], keepLit: true, opacity: b.tails },
        { key: 'ogon-p', pos: [X[1] + 0.1, L.tailRow, 0], text: tailText('prawej', T.right / T.count), anchor: 'right', tags: ['ogon-prawy'], keepLit: true, opacity: b.tails },
      );
    }
    if (A.beyond > 0) botLabels.push({ key: 'dalej', pos: [X[1] + 0.1, L.botAxis + 0.55, 0], text: `dalej: ${srednich(A.beyond)}`, anchor: 'right', tags: ['srednie'], keepLit: true });
  }
  const yMid = L.botAxis + L.botMax / 2;
  planes.push(
    { kind: 'plane', id: 'ogon-lewy', center: [leftPlane.c, yMid, -0.05], size: [leftPlane.w, L.botMax], normal: 'z', color: 'neutral', opacity: leftPlane.o, tags: ['ogon-lewy'] },
    { kind: 'plane', id: 'ogon-prawy', center: [rightPlane.c, yMid, -0.05], size: [rightPlane.w, L.botMax], normal: 'z', color: 'neutral', opacity: rightPlane.o, tags: ['ogon-prawy'] },
  );
  const actors: ActorSpec[] = [
    topAxisSpec,
    { kind: 'blocks', id: 'populacja', shape: 'box', items: topBlocks },
    { kind: 'lines', id: 'gora-linie', series: topLines },
    { kind: 'labels', id: 'gora-podpisy', items: topLabels },
    ...planes,
    botAxisSpec,
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'dol-linie', series: botLines },
    { kind: 'labels', id: 'dol-podpisy', items: botLabels },
  ];
  return { camera: L.cam, actors, overlays: look.table ? [look.table] : [], caption: look.caption };
}

/** Tytuł dolnej osi: „średnia z próby 30 sesji (min)”. */
export function botTitle(pop: PopId, n: number): string {
  if (pop === 'przyciecie' || pop === 'awaria') return `odsetek ${pop === 'awaria' ? 'awarii' : 'przycięć'} w próbie ${sesjiGen(n)}`;
  if (pop === 'jedna') return `średnia ${zZe(n)} ${klatekGen(n)} jednej sesji (ms)`;
  if (pop === 'pareto') return `średnia ${zZe(n)} ${fmtCountCase(n, 'zawieszenia', 'zawieszeń')} (s)`;
  return `średnia z próby ${sesjiGen(n)} (${UNIT[pop]})`;
}

/** Znaczniki górnego histogramu: mediana i średnia populacji. */
export function popMarks(pop: PopId): TopLook['marks'] {
  const t = truthOf(pop, 1);
  switch (pop) {
    case 'sesja':
      return [
        { value: MEDIAN, text: `mediana: ${fmtInt(MEDIAN)} min` },
        { value: t.mean, text: `średnia: ${val(pop, t.mean)}` },
      ];
    case 'pareto':
      return [
        { value: PARETO.min * 2 ** (1 / PARETO.shape), text: `mediana: ${val(pop, PARETO.min * 2 ** (1 / PARETO.shape))}` },
        { value: t.mean, text: `średnia: ${val(pop, t.mean)}` },
      ];
    case 'przyciecie':
    case 'awaria':
      return [{ value: 1, text: `odsetek: ${fmtPct(t.mean)}` }];
    default:
      return [{ value: t.mean, text: `średnia: ${val(pop, t.mean)}` }];
  }
}

// ───────────────────────────── wspólne wzory ─────────────────────────────

export const fterm = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

export function tailFormula(sim: Sim, side: 'right' | 'left', label?: string): LiveFormula {
  const t = tailsOf(sim);
  const k = side === 'right' ? t.right : t.left;
  return {
    result: fterm(label ?? (side === 'right' ? 'odsetek średnich w prawym ogonie' : 'odsetek średnich w lewym ogonie'), k / t.count, p1(k / t.count), side === 'right' ? 'ogon-prawy' : 'ogon-lewy'),
    expr: [fterm(side === 'right' ? 'średnie powyżej prawej granicy' : 'średnie poniżej lewej granicy', k, fmtInt(k), side === 'right' ? 'ogon-prawy' : 'ogon-lewy'), '/', fterm('wszystkie średnie', t.count, fmtInt(t.count), 'srednie')],
  };
}

/** „z prawej 4,4%, z lewej 0,0%”. */
export function tailPair(sim: Sim): string {
  const t = tailsOf(sim);
  return `z prawej ${p1(t.right / t.count)}, z lewej ${p1(t.left / t.count)}`;
}

// ───────────────────────────── kotwice i ocena przewidywania ─────────────────────────────

/** Ogony kotwicy z dwoma miejscami: przy 150 sesjach lewy ogon (1,45%) leży tuż pod progiem 1,5%, a jedno miejsce by to zamazało. */
export const anchorPair = (n: number): string => `${fmtFixed(anchorAt(n).right, 2)}% / ${fmtFixed(anchorAt(n).left, 2)}%`;
export const BAND_TEXT = `od ${p1(BAND[0])} do ${p1(BAND[1])}`;

export const PRED_HIT: [number, number] = [150, 400];
export const PRED_NEAR: [number, number] = [90, 1000];
const RULE_NEAR: [number, number] = [25, 35];

/** Ocena liczby „od ilu sesji dzwon” (krok 3 i zadanie 1). */
export function judgeGuess(a: number): { verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const facts = `Kotwice ${zZe(ANCHOR_REPS)} ${fmtInt(ANCHOR_REPS)} prób: przy ${sesjach(100)} ogony ${anchorPair(100)}, przy ${sesjach(150)} ${anchorPair(150)} (lewy tuż pod progiem), przy ${sesjach(N_BELL)} ${anchorPair(N_BELL)}, przy ${sesjach(400)} ${anchorPair(400)}. Kryterium (oba ogony ${BAND_TEXT}) spełnia pierwsza liczebność ${fmtInt(N_BELL)}.`;
  if (a >= PRED_HIT[0] && a <= PRED_HIT[1]) return { verdict: 'trafione', comment: `Tak, rząd wielkości się zgadza. ${facts}` };
  if (a >= RULE_NEAR[0] && a <= RULE_NEAR[1])
    return { verdict: 'daleko', comment: `Reguła ${fmtInt(N_RULE)} działa dla danych bez długiego ogona. Tu przy ${sesjach(N_RULE)} prawy ogon ma ${fmtFixed(anchorAt(N_RULE).right, 1)}%, a lewy ${fmtFixed(anchorAt(N_RULE).left, 1)}%. ${facts}` };
  if (a >= PRED_NEAR[0] && a <= PRED_NEAR[1]) return { verdict: 'blisko', comment: `${a < PRED_HIT[0] ? `Trochę za mało: lewy ogon dorasta do ${p1(BAND[0])} wolniej, niż się wydaje.` : 'Trochę za dużo: dzwon zaczyna pasować wcześniej.'} ${facts}` };
  return { verdict: 'daleko', comment: `${a < PRED_HIT[0] ? 'Za mało: przy tak małej próbie histogram średnich wciąż dziedziczy ogon danych.' : 'Za dużo: przy takiej liczebności dzwon pasuje już od dawna.'} ${facts}` };
}


/** „0, 1 albo 2 awarie” — typowe liczby awarii w próbie n. */
export function crashTypical(n: number): string {
  const ks = typicalCounts(CRASH, n);
  const last = ks[ks.length - 1];
  return `${fmtList(ks.map(fmtInt), 'albo')} ${last === 1 ? 'awarię' : last >= 2 && last <= 4 ? 'awarie' : 'awarii'}`;
}

