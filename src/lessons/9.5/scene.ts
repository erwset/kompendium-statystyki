/**
 * Lekcja 9.5 — budowa obrazu. Kolory jak w całej części 9: dane `blue`, model `orange`, poprzednia / porównawcza prosta
 * `orangeSoft`, wyróżnienie `accent`, usunięte `muted`, prawda generatora `ink` przerywana (tylko w symulacji).
 * Pięć rodzajów obrazu:
 *   sesje / lejek / arena — wykres punktowy z prostą (góra) i panel reszt albo słupki wpływu (dół);
 *   mozaika               — cztery wykresy Anscombe’a 2 × 2 z miniaturami reszt;
 *   wspol                 — wykres jednej kolumny względem drugiej (góra) i płaszczyzna współczynników z bootstrapu (dół).
 * Wszystko sterowane opisem `Look` z wagami 0…1, więc klatki animacji to ten sam rysunek z innymi wagami.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned, plural } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LiveFormula, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import {
  ANSCOMBE, ANSCOMBE_LINES, ANSCOMBE_PICK, BAR_ORDER, COL_B, COL_MEAN, FULL, FUNNEL_NOISE, FUNNEL_X_REF, IDX_A, IDX_B, LOO, N17,
  leverageParts, type CollData, type CollFit, type Data, type Fit, type SeTable,
} from './model';

// ───────────────────────────── teksty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Liczba (już sformatowana) z odmienionym słowem: „3 setki”, „8 setek”, „5,69 setki”. */
export function withWord(text: string, one: string, few: string, many: string, fraction: string): string {
  if (text.includes(',')) return `${text} ${fraction}`;
  return `${text} ${plural(Number(text.replace(/\s/g, '').replace('−', '-')), one, few, many)}`;
}
export const setki = (text: string): string => withWord(text, 'setka', 'setki', 'setek', 'setki');
export const dziesiatki = (text: string): string => withWord(text, 'dziesiątka', 'dziesiątki', 'dziesiątek', 'dziesiątki');
/** Nachylenie: ms na 100 obiektów, dwa miejsca. */
export const slopeText = (v: number): string => fmtFixed(v, 2);
/** Dźwignia: trzy miejsca. Reszta i odległość Cooka: dwa miejsca. */
export const levText = (v: number): string => fmtFixed(v, 3);
export const resText = (v: number): string => fmtFixed(v, 2);
export const cookText = (v: number): string => fmtFixed(v, 2);
/** Wartość p: od 0,1 dwa miejsca, od 0,01 trzy, poniżej cztery; najmniejsze „< 0,0001”. */
export const pText = (p: number): string => (p < 0.0001 ? '< 0,0001' : p < 0.01 ? fmtFixed(p, 4) : p < 0.1 ? fmtFixed(p, 3) : fmtFixed(p, 2));
/** „p = 0,0045” albo „p < 0,0001” (znak równości tylko, gdy jest wartość). */
export const pEq = (p: number): string => (p < 0.0001 ? 'p < 0,0001' : `p = ${pText(p)}`);
export const sesjaName = (i: number): string => (i === IDX_A ? 'A' : i === IDX_B ? 'B' : String(i + 1));

// ───────────────────────────── układ ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const X0 = -6.2, X1 = 9.8, YAX = -7.0;
export const TOP: [number, number] = [2.4, 8.6];
export const BOT: [number, number] = [-8.6, -1.9];

interface Panel {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  xd: [number, number];
  yd: [number, number];
}
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const mk = (x0: number, x1: number, y0: number, y1: number, xd: [number, number], yd: [number, number]): Panel => ({ x0, x1, y0, y1, xd, yd });
const gx = (P: Panel, x: number): number => P.x0 + clamp((x - P.xd[0]) / (P.xd[1] - P.xd[0]), 0, 1) * (P.x1 - P.x0);
const gy = (P: Panel, y: number): number => P.y0 + clamp((y - P.yd[0]) / (P.yd[1] - P.yd[0]), 0, 1) * (P.y1 - P.y0);
const tickFmt = (lo: number, hi: number): ((v: number) => string) => (hi - lo <= 4 ? (v: number) => fmtNum(v, 1) : (v: number) => fmtInt(v));
const seg = (P: Panel, a: [number, number], b: [number, number], z = 0.1): Vec3[] => [[gx(P, a[0]), gy(P, a[1]), z], [gx(P, b[0]), gy(P, b[1]), z]];
const ring = (cx: number, cy: number, r: number): Vec3[] => Array.from({ length: 25 }, (_, i) => [cx + r * Math.cos((i / 24) * 2 * Math.PI), cy + r * Math.sin((i / 24) * 2 * Math.PI), 0.4] as Vec3);
const yAxis = (id: string, P: Panel, x: number, title: string | undefined, n = 4, opacity?: number): ActorSpec => ({
  kind: 'axis', id, from: [x, P.y0, 0], to: [x, P.y1, 0], ticks: axisTicks(P.yd, n, tickFmt(P.yd[0], P.yd[1])), tickDir: [-1, 0, 0], ...(title ? { title } : {}), ...(opacity !== undefined ? { opacity } : {}),
});
const xAxis = (id: string, P: Panel, y: number, title: string | undefined, n = 5): ActorSpec => ({
  kind: 'axis', id, from: [P.x0, y, 0], to: [P.x1, y, 0], ticks: axisTicks(P.xd, n, tickFmt(P.xd[0], P.xd[1])), ...(title ? { title } : {}),
});
const lineY = (f: { intercept: number; slope: number }, x: number): number => f.intercept + f.slope * x;

/** Zakres symetryczny wokół zera z listy okrągłych wartości. */
export function resDomain(res: readonly number[]): [number, number] {
  const m = Math.max(...res.map(Math.abs)) * 1.08;
  const b = [0.5, 1, 2, 3, 5, 8, 10, 15, 20, 30, 50].find((v) => v >= m) ?? Math.ceil(m);
  return [-b, b];
}
const yDomain = (ys: readonly number[], step: number): [number, number] => [Math.floor(Math.min(...ys) / step) * step, Math.ceil(Math.max(...ys) / step) * step];

// ───────────────────────────── sesje / lejek / arena ─────────────────────────────

export type SetKind = 'sesje' | 'lejek' | 'arena';
export interface SessionsLook {
  kind: SetKind;
  d: Data;
  /** Sesje wyszarzone (nie liczą się do prostej). */
  removed: readonly number[];
  fit: Fit;
  /** Poprzednia / porównawcza prosta: cienka przerywana `orangeSoft`. */
  ghost?: { fit: Fit; label: string } | null;
  /** Podpisy A i B oraz ich liczby (tylko 17 sesji): 'dzwignia' | 'reszta' | null. */
  names: 'dzwignia' | 'sesje' | null;
  /** Pionowa kreska średniej x (krok 2). */
  meanX: number;
  ring: number | null;
  /** Panel reszt (0…1). */
  resid: number;
  /** Słupki wpływu: krycie, liczba narysowanych słupków (ułamek = rosnący), numer sesji liczonej teraz. */
  bars: number;
  barShown: number;
  barCur: number | null;
  /** Klin prawdziwego rozrzutu w panelu reszt (siła lejka 0…1) albo null. */
  wedge: number | null;
  caption: string;
  emphasize?: string[];
}
export const baseSessions = (kind: SetKind, d: Data, fit: Fit, caption: string): SessionsLook => ({
  kind, d, removed: [], fit, names: null, meanX: 0, ring: null, resid: 0, bars: 0, barShown: 0, barCur: null, wedge: null, caption,
});

const X_OBJ = 'obiekty w kadrze (setki)', X_AV = 'liczba awatarów';
function frameOf(kind: SetKind, d: Data, res: readonly number[]): { xd: [number, number]; yd: [number, number]; rd: [number, number]; xTitle: string; ball: number } {
  if (kind === 'sesje') return { xd: [0, 20], yd: [10, 40], rd: resDomain(res), xTitle: X_OBJ, ball: 0.34 };
  if (kind === 'lejek') return { xd: [0, 10], yd: yDomain(d.y, 10), rd: resDomain(res), xTitle: X_OBJ, ball: 0.22 };
  return { xd: [0, 65], yd: [5, 30], rd: resDomain(res), xTitle: X_AV, ball: 0.3 };
}

export function sessionsScene(l: SessionsLook): SceneSpec {
  const { d, fit } = l;
  const gone = new Set(l.removed);
  const res = d.x.map((x, i) => d.y[i] - lineY(fit, x));
  const f = frameOf(l.kind, d, res);
  const T = mk(X0, X1, TOP[0], TOP[1], f.xd, f.yd), R = mk(X0, X1, BOT[0], BOT[1], f.xd, f.rd);
  const actors: ActorSpec[] = [yAxis('os-y', T, YAX, 'czas klatki (ms)'), xAxis('os-x', { ...T, y0: TOP[0] - 0.45, y1: TOP[0] - 0.45 }, TOP[0] - 0.45, f.xTitle, l.kind === 'arena' ? 6 : 5)];
  const labels: LabelItem[] = [];
  const lr = clamp((l.resid - 0.5) * 2, 0, 1), lb = clamp((l.bars - 0.5) * 2, 0, 1);
  const abOn = l.kind === 'sesje' && l.names !== null;
  const up = (v: readonly number[], i: number): boolean => { const o = v[i === IDX_A ? IDX_B : IDX_A]; return v[i] > o || (v[i] === o && i === IDX_A); };
  const color = (i: number): Color => (gone.has(i) ? 'muted' : 'blue');
  const lo = Math.min(...fit.keep.map((i) => d.x[i])), hi = Math.max(...fit.keep.map((i) => d.x[i]));

  // średnia x
  if (l.meanX > 0) {
    actors.push({ kind: 'lines', id: 'srednia-x', series: [{ key: 'm', points: [[gx(T, fit.meanX), TOP[0], 0.05], [gx(T, fit.meanX), TOP[1], 0.05]], color: 'muted', width: 2, dashed: true, opacity: l.meanX, tags: ['srednia'] }] });
    labels.push({ key: 'srednia-x', pos: [gx(T, fit.meanX), TOP[1] + 0.35, 0.3], text: `średnia x: ${fmtFixed(fit.meanX, 2)}`, style: 'muted', anchor: 'center', opacity: l.meanX, tags: ['srednia'] });
  }

  // proste
  const series: LineSeries[] = [{ key: 'model', points: seg(T, [lo, lineY(fit, lo)], [hi, lineY(fit, hi)]), color: 'orange', width: 3, tags: ['model'] }];
  if (l.ghost) {
    const g = l.ghost.fit, glo = Math.min(...g.keep.map((i) => d.x[i])), ghi = Math.max(...g.keep.map((i) => d.x[i]));
    series.push({ key: 'prosta', points: seg(T, [glo, lineY(g, glo)], [ghi, lineY(g, ghi)], 0.08), color: 'orangeSoft', width: 2, dashed: true, tags: ['prosta'] });
  }
  actors.push({ kind: 'lines', id: 'model', series });

  // wyróżnienie
  if (l.ring !== null) actors.push({ kind: 'lines', id: 'obwodka', series: [{ key: 'o', points: ring(gx(T, d.x[l.ring]), gy(T, d.y[l.ring]), f.ball * 1.1 + 0.12), color: 'accent', width: 3, tags: ['sesja'] }] });

  // sesje
  actors.push({ kind: 'blocks', id: 'kulki', shape: 'sphere', items: d.x.map((x, i): BlockItem => ({
    key: `b${i}`, pos: [gx(T, x), gy(T, d.y[i]), 0.2], size: f.ball, color: color(i), tags: ['sesja'],
    info: `${l.kind === 'arena' ? `${fmtInt(x)} awatarów` : `sesja ${abOn ? sesjaName(i) : i + 1}: ${setki(fmtNum(x, 1))} obiektów`}, ${fmtFixed(d.y[i], 1)} ms, reszta ${resText(res[i])} ms${gone.has(i) ? ' (usunięta)' : ''}`,
  })) });
  if (abOn) {
    // wyższa z dwóch kulek ma podpis nad sobą, niższa pod sobą: podpisy nie nachodzą na siebie nawet przy bliskich położeniach
    const at = (i: number, text: string, anchor: 'left' | 'right'): LabelItem => ({ key: `ab${i}`, pos: [gx(T, d.x[i]) + (anchor === 'left' ? 0.4 : -0.4), gy(T, d.y[i]) + (up(d.y, i) ? 0.5 : -0.5), 0.3], text, style: 'value', color: 'ink', anchor, tags: ['sesja'] });
    const pos = (i: number): 'left' | 'right' => (d.x[i] > 12 ? 'right' : 'left');
    for (const i of [IDX_A, IDX_B]) {
      const fi = fit.keep.indexOf(i);
      const h = fi >= 0 ? fit.leverage[fi] : NaN;
      labels.push(at(i, l.names === 'dzwignia' && Number.isFinite(h) ? `${sesjaName(i)}: dźwignia ${levText(h)}` : `sesja ${sesjaName(i)}`, pos(i)));
    }
  }

  // panel reszt
  if (l.resid > 0) {
    actors.push(
      yAxis('os-reszt', R, YAX, 'reszta (ms)', 4, l.resid),
      { kind: 'lines', id: 'zero', series: [{ key: 'z', points: seg(R, [f.xd[0], 0], [f.xd[1], 0], 0.05), color: 'ink', width: 2, opacity: l.resid, tags: ['zero'] }] },
      { kind: 'blocks', id: 'reszty', shape: 'sphere', items: d.x.map((x, i): BlockItem => ({ key: `r${i}`, pos: [gx(R, x), gy(R, res[i]), 0.2], size: f.ball * 0.8, color: color(i), opacity: l.resid, tags: ['reszta'], info: `reszta ${resText(res[i])} ms` })) },
    );
    if (abOn && l.names === 'dzwignia') {
      for (const i of [IDX_A, IDX_B]) labels.push({ key: `rb${i}`, pos: [gx(R, d.x[i]) + (d.x[i] > 12 ? -0.4 : 0.4), gy(R, res[i]) + (up(res, i) ? 0.5 : -0.5), 0.3], text: `${sesjaName(i)}: reszta ${resText(res[i])} ms`, style: 'normal', color: 'ink', anchor: d.x[i] > 12 ? 'right' : 'left', opacity: lr, tags: ['reszta'] });
    }
    if (l.wedge !== null) {
      const w = (x: number): number => 2 * FUNNEL_NOISE * (l.wedge! * x + (1 - l.wedge!) * FUNNEL_X_REF), [a, b] = f.xd;
      actors.push({ kind: 'lines', id: 'klin', series: [
        { key: 'g', points: seg(R, [a, w(a)], [b, w(b)], 0.08), color: 'ink', width: 2, dashed: true, opacity: l.resid, tags: ['prawda'] },
        { key: 'd', points: seg(R, [a, -w(a)], [b, -w(b)], 0.08), color: 'ink', width: 2, dashed: true, opacity: l.resid, tags: ['prawda'] },
      ] });
      labels.push({ key: 'klin', pos: [X0 + 0.1, BOT[0] + 0.3, 0.3], text: 'prawdziwy rozrzut ×2 (tylko w symulacji)', style: 'muted', anchor: 'left', opacity: lr, tags: ['prawda'] });
    }
  }

  // słupki wpływu
  if (l.bars > 0) {
    const B = mk(X0, X1, BOT[0], BOT[1], [0, N17], [-0.2, 1]);
    const pitch = (X1 - X0) / N17;
    actors.push(
      yAxis('os-slupki', B, YAX, 'nachylenie bez sesji', 6, l.bars),
      { kind: 'lines', id: 'zero-slupki', series: [{ key: 'z', points: seg(B, [0, 0], [N17, 0], 0.05), color: 'ink', width: 1, opacity: l.bars, tags: ['zero'] }] },
      { kind: 'lines', id: 'pelne', series: [{ key: 'p', points: seg(B, [0, FULL.slope], [N17, FULL.slope], 0.3), color: 'orange', width: 2, opacity: l.bars, tags: ['model'] }] },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: BAR_ORDER.map((s, pos): BlockItem => {
        const frac = clamp(l.barShown - pos, 0, 1), v = LOO[s].slope * frac;
        const y0 = gy(B, 0), y1 = gy(B, v);
        return { key: `w${s}`, pos: [X0 + (pos + 0.5) * pitch, (y0 + y1) / 2, 0.1], size: [pitch * 0.62, Math.max(Math.abs(y1 - y0), 0.001), 0.02], color: s === l.barCur ? 'accent' : 'blue', opacity: l.bars, tags: ['wplyw'], info: `bez sesji ${sesjaName(s)}: nachylenie ${slopeText(LOO[s].slope)}` };
      }) },
    );
    labels.push(
      { key: 'slupki-pelne', pos: [X0 + 0.1, BOT[1] + 0.1, 0.3], text: `kreska: wszystkie sesje, ${slopeText(FULL.slope)}`, style: 'normal', color: 'orange', anchor: 'left', opacity: lb, tags: ['model'] },
    );
    for (const s of [IDX_A, IDX_B]) {
      const pos = BAR_ORDER.indexOf(s), v = LOO[s].slope, done = l.barShown >= pos + 1;
      labels.push({ key: `wl${s}`, pos: [X0 + (pos + 0.5) * pitch, gy(B, v) + (v < 0 ? -0.4 : 0.4), 0.3], text: `${sesjaName(s)}: ${slopeText(v)}`, style: 'value', color: 'ink', anchor: 'center', opacity: done ? lb : 0, tags: ['wplyw'] });
    }
  }

  if (labels.length > 0) actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  // opis przerywanej prostej w podpisie sceny (podpis w kadrze zderzał się z podpisami sesji)
  const caption = l.ghost ? `${l.caption} Przerywana linia: ${l.ghost.label}.` : l.caption;
  return { camera: CAM, actors, caption, ...(l.emphasize ? { emphasize: l.emphasize } : {}) };
}

// ───────────────────────────── mozaika Anscombe’a ─────────────────────────────

export interface MosaicLook {
  kind: 'mozaika';
  /** Zbiory wyróżnione kolorem `accent` (punkt, który „robi” prostą). */
  pick: boolean;
  caption: string;
  emphasize?: string[];
}
const CELLS: Array<{ x0: number; x1: number; ys: [number, number]; yr: [number, number] }> = [
  { x0: -6.0, x1: 0.8, ys: [5.4, 8.8], yr: [3.5, 4.9] },
  { x0: 3.6, x1: 10.4, ys: [5.4, 8.8], yr: [3.5, 4.9] },
  { x0: -6.0, x1: 0.8, ys: [-1.6, 1.8], yr: [-3.5, -2.1] },
  { x0: 3.6, x1: 10.4, ys: [-1.6, 1.8], yr: [-3.5, -2.1] },
];
const CELL_TITLE = ['I — bezładne reszty', 'II — łuk', 'III — jeden punkt odstaje', 'IV — jeden punkt daleko'];

export function mosaicScene(l: MosaicLook): SceneSpec {
  const actors: ActorSpec[] = [], labels: LabelItem[] = [];
  ANSCOMBE.forEach((q, k) => {
    const c = CELLS[k], line = ANSCOMBE_LINES[k];
    const S = mk(c.x0, c.x1, c.ys[0], c.ys[1], [0, 20], [12, 24]), R = mk(c.x0, c.x1, c.yr[0], c.yr[1], [0, 20], [-3, 3]);
    const left = k % 2 === 0, ax = c.x0 - 0.6, bottom = k >= 2;
    actors.push(yAxis(`os-y${k}`, S, ax, k === 0 ? 'czas klatki (ms)' : undefined, 2),
      { kind: 'axis', id: `os-r${k}`, from: [ax, R.y0, 0], to: [ax, R.y1, 0], ticks: [{ t: 0, label: '−3' }, { t: 1, label: '3' }], tickDir: [-1, 0, 0] });
    if (bottom) actors.push(xAxis(`os-x${k}`, { ...R, y0: c.yr[0] - 0.4, y1: c.yr[0] - 0.4 }, c.yr[0] - 0.4, left ? undefined : 'obiekty w kadrze (setki)', 3));
    const lo = Math.min(...q.x), hi = Math.max(...q.x);
    actors.push(
      { kind: 'lines', id: `prosta${k}`, series: [{ key: 'm', points: seg(S, [lo, lineY(line, lo)], [hi, lineY(line, hi)]), color: 'orange', width: 3, tags: ['model'] }] },
      { kind: 'lines', id: `zero${k}`, series: [{ key: 'z', points: seg(R, [0, 0], [20, 0], 0.05), color: 'ink', width: 1, tags: ['zero'] }] },
      { kind: 'blocks', id: `kulki${k}`, shape: 'sphere', items: q.x.map((x, i): BlockItem => ({ key: `b${i}`, pos: [gx(S, x), gy(S, q.y[i]), 0.2], size: 0.24, color: l.pick && ANSCOMBE_PICK[k] === i ? 'accent' : 'blue', tags: ['sesja'], info: `zbiór ${q.name}: ${setki(fmtInt(x))} obiektów, ${fmtFixed(q.y[i], 2)} ms` })) },
      { kind: 'blocks', id: `reszty${k}`, shape: 'sphere', items: q.x.map((x, i): BlockItem => ({ key: `r${i}`, pos: [gx(R, x), gy(R, line.residuals[i]), 0.2], size: 0.18, color: l.pick && ANSCOMBE_PICK[k] === i ? 'accent' : 'blue', tags: ['reszta'], info: `reszta ${resText(line.residuals[i])} ms` })) },
    );
    labels.push({ key: `t${k}`, pos: [c.x0, c.ys[1] + 0.4, 0.3], text: CELL_TITLE[k], style: 'normal', anchor: 'left' });
  });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: l.caption, ...(l.emphasize ? { emphasize: l.emphasize } : {}) };
}

// ───────────────────────────── współliniowość ─────────────────────────────

export interface CollLook {
  kind: 'wspol';
  c: CollData;
  fit: CollFit;
  boots: ReadonlyArray<{ b1: number; b2: number }>;
  /** Ile punktów bootstrapu narysować (ułamek = ostatni pojawia się płynnie). */
  shown: number;
  caption: string;
  emphasize?: string[];
}
const niceDomain = (v: readonly number[]): [number, number] => [Math.floor(Math.min(...v, 0) - 0.2), Math.ceil(Math.max(...v, 1) + 0.2)];

export function collScene(l: CollLook): SceneSpec {
  const { c, fit } = l;
  const T = mk(X0, X1, TOP[0], TOP[1], [0, 10], [0, 10]);
  const dom = niceDomain([...l.boots.flatMap((b) => [b.b1, b.b2]), fit.b1, fit.b2, COL_B]);
  const B = mk(X0, X1, BOT[0] + 1.3, BOT[1], dom, dom);
  const sum = fit.b1 + fit.b2;
  const slope = fit.corr; // oba odchylenia równe: nachylenie prostej x2 względem x1 = korelacja
  const actors: ActorSpec[] = [
    yAxis('os-y', T, YAX, 'trójkąty (dziesiątki tys.)'), xAxis('os-x', { ...T, y0: TOP[0] - 0.45, y1: TOP[0] - 0.45 }, TOP[0] - 0.45, 'obiekty w kadrze (setki)'),
    { kind: 'lines', id: 'model', series: [{ key: 'm', points: seg(T, [1, COL_MEAN + slope * (1 - COL_MEAN)], [9, COL_MEAN + slope * (9 - COL_MEAN)]), color: 'orange', width: 3, tags: ['model'] }] },
    { kind: 'blocks', id: 'kulki', shape: 'sphere', items: c.x1.map((x, i): BlockItem => ({ key: `b${i}`, pos: [gx(T, x), gy(T, c.x2[i]), 0.2], size: 0.2, color: 'blue', tags: ['sesja'], info: `sesja ${i + 1}: ${setki(fmtFixed(x, 2))} obiektów, ${dziesiatki(fmtFixed(c.x2[i], 2))} tysięcy trójkątów` })) },
    yAxis('os-wsp', B, YAX, 'współczynnik przy trójkątach', 3), xAxis('os-wsp-x', { ...B, y0: B.y0 - 0.45, y1: B.y0 - 0.45 }, B.y0 - 0.45, 'współczynnik przy obiektach', 4),
    { kind: 'lines', id: 'suma', series: [{ key: 's', points: seg(B, [dom[0], sum - dom[0]], [dom[1], sum - dom[1]], 0.08), color: 'ink', width: 2, tags: ['suma'] }] },
    { kind: 'blocks', id: 'prawda', shape: 'sphere', items: [{ key: 'p', pos: [gx(B, COL_B), gy(B, COL_B), 0.3], size: 0.3, color: 'accent', tags: ['prawda'], info: `prawda generatora: ${fmtNum(COL_B, 1)} i ${fmtNum(COL_B, 1)} (tylko w symulacji)` }] },
    { kind: 'blocks', id: 'proby', shape: 'sphere', items: l.boots.map((b, i): BlockItem => ({ key: `p${i}`, pos: [gx(B, b.b1), gy(B, b.b2), 0.2], size: 0.24, color: 'blue', opacity: clamp(l.shown - i, 0, 1), tags: ['proba'], info: `próba ${i + 1}: ${fmtSigned(b.b1, 2)} przy obiektach, ${fmtSigned(b.b2, 2)} przy trójkątach` })) },
  ];
  const labels: LabelItem[] = [
    { key: 'korelacja', pos: [X0 + 0.2, TOP[1] - 0.3, 0.3], text: `korelacja ${fmtFixed(fit.corr, 2)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['model'] },
    { key: 'suma', pos: [X1, gy(B, dom[1]) - 0.35, 0.3], text: `kreska: suma obu = ${fmtFixed(sum, 2)}`, style: 'normal', color: 'ink', anchor: 'right', tags: ['suma'] },
    { key: 'prawda', pos: [gx(B, COL_B) + 0.4, gy(B, COL_B) - 0.1, 0.3], text: 'prawda (tylko w symulacji)', style: 'muted', anchor: 'left', tags: ['prawda'] },
  ];
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: l.caption, ...(l.emphasize ? { emphasize: l.emphasize } : {}) };
}

// ───────────────────────────── wzory na żywo ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

/** dźwignia = 1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x (podstawienie widoczne). */
export function leverageFormula(name: string, x: number, xs: readonly number[]): LiveFormula {
  const p = leverageParts(x, xs);
  return { result: term(`dźwignia sesji ${name}`, p.total, levText(p.total), 'dzwignia'),
    expr: ['1 /', term('liczba sesji', xs.length, fmtInt(xs.length)), '+ (', term('obiekty sesji (setki)', x, fmtNum(x, 1), 'sesja'), '−', term('średnia x', p.mean, fmtFixed(p.mean, 2), 'srednia'), ')² /', term('suma kwadratów odchyleń x', p.ssx, fmtFixed(p.ssx, 1))] };
}
/** odległość Cooka = (reszta standaryzowana)² / liczba współczynników × dźwignia / (1 − dźwignia). */
export function cookFormula(name: string, stdRes: number, h: number, cook: number): LiveFormula {
  return { result: term(`odległość Cooka sesji ${name}`, cook, cookText(cook), 'wplyw'),
    expr: [term('reszta standaryzowana', stdRes, fmtFixed(stdRes, 2), 'reszta'), '² /', term('liczba współczynników', 2, '2'), '×', term('dźwignia', h, levText(h), 'dzwignia'), '/ (1 −', term('dźwignia', h, levText(h), 'dzwignia'), ')'] };
}
/** Ile razy błąd odporny jest większy od zwykłego — z pokazanych (trzy miejsca) liczb. */
export function seRatioFormula(t: SeTable): LiveFormula {
  const a = Math.round(t.seHc3 * 1000) / 1000, b = Math.round(t.seOrdinary * 1000) / 1000;
  return { result: term('ile razy błąd odporny jest większy', a / b, fmtFixed(a / b, 2)),
    expr: [term('błąd odporny HC3', a, fmtFixed(a, 3), 'odporny'), '/', term('zwykły błąd standardowy', b, fmtFixed(b, 3), 'zwykly')] };
}
/** czynnik inflacji = 1 / (1 − korelacja²). */
export function vifFormula(r: number): LiveFormula {
  const v = 1 / (1 - r * r);
  return { result: term('czynnik inflacji', v, fmtFixed(v, 1), 'vif'), expr: ['1 / (1 −', term('korelacja kolumn', r, fmtFixed(r, 2), 'model'), '² )'] };
}

// ───────────────────────────── wspólne wejście ─────────────────────────────

export type Look = SessionsLook | MosaicLook | CollLook;
export function sceneOf(l: Look): SceneSpec {
  return l.kind === 'mozaika' ? mosaicScene(l) : l.kind === 'wspol' ? collScene(l) : sessionsScene(l);
}
