/**
 * Lekcja 9.3 — budowa obrazu. Dwa płaskie panele: u góry wykres punktowy (kulki `blue`, prosta `orange`,
 * wiązka `blueSoft`, pas ufności `blueSoft` wypełniony, pas predykcji obrysem przerywanym `neutral`, prawda `ink` przerywana),
 * u dołu histogram nachyleń z prób (klocki `blueSoft`, nachylenia ≤ 0 `accent`, kreska zera `ink`,
 * klamra przedziału percentylowego `orange`, klamra przedziału ze wzoru `neutral`).
 * Wszystko z jednego opisu `Look` z wagami 0…1, więc klatki animacji to ten sam rysunek z innymi wagami.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import type { Line } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** Nachylenie i jego błędy: zawsze trzy miejsca; ms: dwa; przedział nachylenia „od … do …”. */
export const f3 = (v: number): string => fmtFixed(v, 3);
export const f2 = (v: number): string => fmtFixed(v, 2);
export const ciText = (ci: readonly [number, number], d = 3): string => `od ${fmtFixed(ci[0], d)} do ${fmtFixed(ci[1], d)}`;
/** Podpis przy kresce x0: „średnio 14,40 ± 2,24 ms”. */
export const pmText = (lead: string, center: number, half: number): string => `${lead} ${f2(center)} ± ${f2(half)} ms`;

// ───────────────────────────── układ ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
const PX0 = -6.6, PX1 = 9.6, PY0 = 1.9, PY1 = 8.5;
const HY0 = -7.4, HY1 = -3.6;
const BAND_PTS = 37;

export interface Hist {
  lo: number;
  hi: number;
  counts: readonly number[];
  /** Licznik odpowiadający pełnej wysokości panelu. */
  scaleMax: number;
  grow: number;
  /** Krycie kreski zera i wyróżnienia nachyleń ≤ 0. */
  zero: number;
  pct?: { ci: readonly [number, number]; text: string; opacity: number };
  tci?: { ci: readonly [number, number]; text: string; opacity: number };
  title: string;
}
export interface Band {
  /** Granice przy x (pas ufności i predykcji) — z dopasowania. */
  at: (x: number) => { meanLower: number; meanUpper: number; predLower: number; predUpper: number };
  from: number;
  to: number;
  conf: number;
  pred: number;
}
export interface Marker {
  x0: number;
  yHat: number;
  mean: readonly [number, number];
  pred: readonly [number, number];
  meanText: string;
  predText: string;
  meanOpacity: number;
  predOpacity: number;
}
export interface Look {
  x: readonly number[];
  y: readonly number[];
  xd: [number, number];
  yd: [number, number];
  /** Krotności sesji w próbie bootstrapowej i waga ich pokazania (0 — zwykłe kulki). */
  times?: readonly number[];
  timesMix?: number;
  ball?: number;
  fit?: Line;
  fitOpacity?: number;
  truth?: Line;
  single?: Line;
  singleOpacity?: number;
  bundle?: readonly Line[];
  /** Ile prostych wiązki widać (ułamek ostatniej — wygasza). */
  bundleShown?: number;
  bundleOpacity?: number;
  hist?: Hist;
  band?: Band;
  marker?: Marker;
  /** Położenie wykresu punktowego w scenie (domyślnie górny panel), przedrostek id aktorów, tytuły osi. */
  panel?: { x0: number; x1: number; y0: number; y1: number };
  prefix?: string;
  titles?: { x: string; y: string; top?: string };
  caption: string;
  emphasize?: string[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Zakres osi obejmujący wszystkie wartości, z zapasem, do pełnych liczb. */
export const domainOf = (vs: readonly number[], pad = 1): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (const v of vs) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return [Math.floor(lo - pad), Math.ceil(hi + pad + 0.15 * (hi - lo))];
};
const panelOf = (L: Look): { x0: number; x1: number; y0: number; y1: number } => L.panel ?? { x0: PX0, x1: PX1, y0: PY0, y1: PY1 };
const sx = (L: Look, x: number): number => { const P = panelOf(L); return P.x0 + clamp((x - L.xd[0]) / (L.xd[1] - L.xd[0]), 0, 1) * (P.x1 - P.x0); };
const sy = (L: Look, y: number): number => { const P = panelOf(L); return P.y0 + clamp((y - L.yd[0]) / (L.yd[1] - L.yd[0]), 0, 1) * (P.y1 - P.y0); };
const hx = (h: Hist, v: number): number => PX0 + clamp((v - h.lo) / (h.hi - h.lo), 0, 1) * (PX1 - PX0);

/** Prosta przycięta do prostokąta wykresu: zawsze dwa punkty (pusta — oba w jednym miejscu). */
function clipLine(L: Look, l: Line, z: number): Vec3[] {
  let [x0, x1] = L.xd;
  const [y0, y1] = L.yd;
  if (Math.abs(l.b) > 1e-12) {
    const xa = (y0 - l.a) / l.b, xb = (y1 - l.a) / l.b;
    x0 = Math.max(x0, Math.min(xa, xb));
    x1 = Math.min(x1, Math.max(xa, xb));
  } else if (l.a < y0 || l.a > y1) x1 = x0;
  if (x1 < x0) x1 = x0;
  return [[sx(L, x0), sy(L, l.a + l.b * x0), z], [sx(L, x1), sy(L, l.a + l.b * x1), z]];
}

/** Kreski osi z formatem dopasowanym do kroku kresek. */
function ticksFor(d: [number, number], n: number): ReturnType<typeof axisTicks> {
  const span = d[1] - d[0];
  const f = span <= 1.2 ? (v: number) => fmtNum(v, 2) : span <= 6 ? (v: number) => fmtNum(v, 1) : (v: number) => fmtInt(v);
  return axisTicks(d, n, f);
}

export function sceneOf(L: Look): SceneSpec {
  const ball = L.ball ?? 0.34, mix = L.timesMix ?? 0;
  const balls: BlockItem[] = L.x.map((x, i) => {
    const k = L.times ? L.times[i] : 1;
    const scale = 1 + mix * ((k === 0 ? 0.55 : 1 + 0.3 * (k - 1)) - 1);
    return {
      key: `s${i}`, pos: [sx(L, x), sy(L, L.y[i]), 0.1], size: ball * scale, color: k === 0 && mix > 0.5 ? 'muted' : 'blue',
      opacity: 1 - 0.75 * mix * (k === 0 ? 1 : 0), tags: ['sesja'],
      info: `${fmtNum(x * 100, 0)} obiektów, ${fmtFixed(L.y[i], 1)} ms${L.times && mix > 0 ? `, w próbie ${k}×` : ''}`,
    };
  });
  const lines: LineSeries[] = [];
  const shown = L.bundleShown ?? 0;
  (L.bundle ?? []).forEach((l, i) => {
    const op = clamp(shown - i, 0, 1) * (L.bundleOpacity ?? 0.15);
    lines.push({ key: `b${i}`, points: clipLine(L, l, 0.02), color: 'blueSoft', width: 1, opacity: op, tags: ['wiazka'] });
  });
  if (L.single) lines.push({ key: 'jedna', points: clipLine(L, L.single, 0.04), color: 'blueSoft', width: 3, opacity: L.singleOpacity ?? 1, tags: ['wiazka'] });
  if (L.truth) lines.push({ key: 'prawda', points: clipLine(L, L.truth, 0.05), color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
  if (L.fit) lines.push({ key: 'prosta', points: clipLine(L, L.fit, 0.06), color: 'orange', width: 3, opacity: L.fitOpacity ?? 1, tags: ['prosta'] });

  const P = panelOf(L), id = (s: string): string => `${L.prefix ?? ''}${s}`, T = L.titles ?? { x: 'obiekty w kadrze [setki]', y: 'czas klatki [ms]' };
  const actors: ActorSpec[] = [
    { kind: 'axis', id: id('os-y'), from: [P.x0 - 0.4, P.y0, 0], to: [P.x0 - 0.4, P.y1, 0], ticks: ticksFor(L.yd, 5), tickDir: [-1, 0, 0], title: T.y },
    { kind: 'axis', id: id('os-x'), from: [P.x0, P.y0 - 0.35, 0], to: [P.x1, P.y0 - 0.35, 0], ticks: ticksFor(L.xd, 6), title: T.x },
  ];

  const labels: LabelItem[] = [];
  if (T.top) labels.push({ key: 'naglowek', pos: [(P.x0 + P.x1) / 2, P.y1 + 0.5, 0.2], text: T.top, style: 'title' });
  if (L.band) {
    const b = L.band, step = (b.to - b.from) / (BAND_PTS - 1), cols: BlockItem[] = [];
    const lo: Vec3[] = [], hi: Vec3[] = [];
    for (let i = 0; i < BAND_PTS; i++) {
      const x = b.from + i * step, p = b.at(x);
      const y0 = sy(L, p.meanLower), y1 = sy(L, p.meanUpper), w = (sx(L, b.from + step) - sx(L, b.from)) * 1.02;
      cols.push({ key: `p${i}`, pos: [sx(L, x), (y0 + y1) / 2, 0.01], size: [w, Math.max(0.001, y1 - y0), 0.02], color: 'blueSoft', opacity: 0.45 * b.conf, tags: ['pas-ufnosci'] });
      lo.push([sx(L, x), sy(L, p.predLower), 0.03]);
      hi.push([sx(L, x), sy(L, p.predUpper), 0.03]);
    }
    actors.push({ kind: 'blocks', id: id('pas-ufnosci'), shape: 'box', items: cols });
    lines.push(
      { key: 'pred-dol', points: lo, color: 'neutral', width: 2, dashed: true, opacity: b.pred, tags: ['pas-predykcji'] },
      { key: 'pred-gora', points: hi, color: 'neutral', width: 2, dashed: true, opacity: b.pred, tags: ['pas-predykcji'] },
    );
  }
  if (L.marker) {
    const m = L.marker, x = sx(L, m.x0), op = Math.max(m.meanOpacity, m.predOpacity);
    lines.push(
      { key: 'kreska-x0', points: [[x, P.y0, 0.07], [x, P.y1, 0.07]], color: 'ink', width: 1, opacity: 0.5 * op, tags: ['x0'] },
      { key: 'odc-pred', points: [[x + 0.22, sy(L, m.pred[0]), 0.08], [x + 0.22, sy(L, m.pred[1]), 0.08]], color: 'neutral', width: 5, opacity: m.predOpacity, tags: ['pas-predykcji'] },
      { key: 'odc-sred', points: [[x, sy(L, m.mean[0]), 0.09], [x, sy(L, m.mean[1]), 0.09]], color: 'orange', width: 7, opacity: m.meanOpacity, tags: ['pas-ufnosci'] },
    );
    labels.push(
      x > (P.x0 + P.x1) / 2
        ? { key: 'sred', pos: [x - 0.35, sy(L, m.yHat), 0.2], text: m.meanText, style: 'value', color: 'orange', anchor: 'right', opacity: m.meanOpacity, tags: ['pas-ufnosci'] }
        : { key: 'sred', pos: [x + 0.6, sy(L, m.yHat), 0.2], text: m.meanText, style: 'value', color: 'orange', anchor: 'left', opacity: m.meanOpacity, tags: ['pas-ufnosci'] },
      { key: 'pred', pos: [clamp(x, P.x0 + 4, P.x1 - 4.4), Math.min(P.y1 + 0.45, sy(L, m.pred[1]) + 0.6), 0.2], text: m.predText, style: 'value', color: 'neutral', anchor: 'center', opacity: m.predOpacity, tags: ['pas-predykcji'] },
    );
  }
  actors.push({ kind: 'blocks', id: id('sesje'), shape: 'sphere', items: balls }, { kind: 'lines', id: id('linie'), series: lines });

  if (L.hist) {
    const h = L.hist, w = (PX1 - PX0) / h.counts.length, bw = (h.hi - h.lo) / h.counts.length;
    const items: BlockItem[] = h.counts.map((c, i) => {
      const hgt = Math.max(0.001, (c / h.scaleMax) * (HY1 - HY0) * h.grow);
      const below = h.lo + (i + 1) * bw <= 1e-9;
      return { key: `h${i}`, pos: [PX0 + (i + 0.5) * w, HY0 + hgt / 2, 0], size: [w * 0.9, hgt, 0.1], color: below && h.zero > 0.5 ? 'accent' : 'blueSoft', opacity: c > 0 ? 1 : 0, tags: below ? ['ponizej-zera'] : ['nachylenia'] };
    });
    const series: LineSeries[] = [
      { key: 'zero', points: [[hx(h, 0), HY0, 0.1], [hx(h, 0), HY1 + 0.3, 0.1]], color: 'ink', width: 2, opacity: h.zero, tags: ['zero'] },
    ];
    const bracket = (key: string, ci: readonly [number, number], y: number, color: 'orange' | 'neutral', op: number, tag: string): void => {
      const a = hx(h, ci[0]), b = hx(h, ci[1]);
      series.push({ key, points: [[a, y - 0.25, 0.1], [a, y, 0.1], [b, y, 0.1], [b, y - 0.25, 0.1]], color, width: 3, opacity: op, tags: [tag] });
    };
    actors.push(
      { kind: 'axis', id: 'os-h', from: [PX0, HY0, 0], to: [PX1, HY0, 0], ticks: ticksFor([h.lo, h.hi], 6), title: 'nachylenie [ms na 100 obiektów]' },
      { kind: 'blocks', id: 'histogram', shape: 'box', items },
    );
    labels.push({ key: 'h-tytul', pos: [PX0, HY1 + 0.15, 0.2], text: h.title, style: 'muted', anchor: 'left' });
    if (h.pct) {
      bracket('klamra-pct', h.pct.ci, HY1 + 0.75, 'orange', h.pct.opacity, 'percentylowy');
      labels.push({ key: 'pct', pos: [clamp((hx(h, h.pct.ci[0]) + hx(h, h.pct.ci[1])) / 2, PX0 + 3.5, PX1 - 3.5), HY1 + 1.2, 0.2], text: h.pct.text, style: 'value', color: 'orange', opacity: h.pct.opacity, tags: ['percentylowy'] });
    }
    if (h.tci) {
      bracket('klamra-t', h.tci.ci, HY1 + 1.95, 'neutral', h.tci.opacity, 'przedzial-t');
      labels.push({ key: 'tci', pos: [clamp((hx(h, h.tci.ci[0]) + hx(h, h.tci.ci[1])) / 2, PX0 + 3.5, PX1 - 3.5), HY1 + 2.4, 0.2], text: h.tci.text, style: 'value', color: 'neutral', opacity: h.tci.opacity, tags: ['przedzial-t'] });
    }
    actors.push({ kind: 'lines', id: 'linie-h', series });
  }
  actors.push({ kind: 'labels', id: id('podpisy'), items: labels });
  return { camera: CAM, actors, caption: L.caption, emphasize: L.emphasize };
}
