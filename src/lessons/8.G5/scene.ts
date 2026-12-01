/**
 * Lekcja 8.G5 — kluczowy obraz karty (scena autora na szablonie karty testu), układ w pikselach obszaru kroków:
 *   kroki 0–3 : TOP — szereg A (czas klatki), MIDDLE — szereg B (aktywni gracze), przerywana średnia;
 *               pas BOTTOM przed światem bez efektu: krok „ADF” — dwa wykresy punktowe (odchylenie poziomu wczoraj × zmiana dziś)
 *               z prostą γ; krok „KPSS” — dwie linie narastających sum odchyleń od średniej (wypełnienie blueSoft);
 *   od „świata bez efektu”: TOP — oś η z granicami z tablicy i wynikami A i B (świat bez efektu KPSS),
 *               BOTTOM (szablon) — świat bez efektu ADF; dopisujemy tu wynik A, granice z tablicy;
 *   odpowiedź : tabela 2 × 2 „dwa testy, cztery wyniki” w miejsce wykresów szeregów, z zaznaczonymi polami A i B.
 * `seriesChart` służy też piaskownicy i pułapce.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import { unitsPerPixel } from '../../engine/pixels';
import { BANDS, CARD_AREA, CARD_CAMERA, bandFromPx, nullFrame, type Band, type CardCtx, type ContinuousNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { ADF_LEVELS, DIGITS_ETA, DIGITS_G, DIGITS_P, DIGITS_TAU, KPSS_LEVELS, N_DAYS, NULL_DOMAIN, P_FLOOR, analyse, cellOf, nullPdf, type Analysis, type CellId, type Data } from './model';

// ───────────────────────────── świat bez efektu ADF dla szablonu ─────────────────────────────

/** Poziom z tablicy jako napis: 10%, 2,5%. */
export const levelText = (level: number): string => fmtPct(level, (level * 100) % 1 === 0 ? 0 : 1);

export const NULL_DIST: ContinuousNull = {
  kind: 'continuous',
  name: () => `tau błądzenia losowego (${fmtInt(N_DAYS)} dni)`,
  short: () => 'błądzenie losowe',
  axisTitle: 'tau (miara ADF)',
  statLabel: 'tau B',
  digits: DIGITS_TAU,
  domain: () => NULL_DOMAIN,
  pdf: (x) => nullPdf(x),
};

// ───────────────────────────── wykres szeregu ─────────────────────────────

const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
const px = (x: number, y: number): Vec3 => {
  const b = bandFromPx(x, x, y, y);
  return [b.x0, b.y0, 0];
};
interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
const bandOf = (r: Rect): Band => bandFromPx(r.left, r.right, r.top, r.bottom);

export interface SeriesOptions {
  id: string;
  values: readonly number[];
  band: Band;
  domain: [number, number];
  yTitle: string;
  xTitle?: string;
  /** Kropki przy każdym dniu (domyślnie tak). */
  dots?: boolean;
  /** Bok kropki w jednostkach sceny. */
  dot?: number;
  /** Przerywana średnia. */
  meanLine?: boolean;
  yDigits?: number;
}

const dayTicks = (n: number): number[] => {
  const ticks = niceTicks(1, n, 6).filter((v) => Number.isInteger(v) && v >= 1 && v <= n);
  return ticks.includes(1) ? ticks : [1, ...ticks];
};

/** Wykres szeregu: oś dni, oś wartości, linia, kropki i przerywana średnia. */
export function seriesChart(o: SeriesOptions): ActorSpec[] {
  const n = o.values.length;
  const b = o.band;
  const x = linearScale([-0.5, n - 0.5], [b.x0, b.x1]);
  const y = linearScale(o.domain, [b.y0, b.y1]);
  const m = o.values.reduce((s, v) => s + v, 0) / n;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${o.id}-x`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: dayTicks(n).map((d) => ({ t: (d - 0.5) / n, label: fmtInt(d) })), ...(o.xTitle ? { title: o.xTitle } : {}) },
    { kind: 'axis', id: `${o.id}-y`, from: [b.x0 - 0.2, b.y0, 0], to: [b.x0 - 0.2, b.y1, 0], ticks: axisTicks(o.domain, 4, (v) => fmtNum(v, o.yDigits ?? 1)), tickDir: [-1, 0, 0], title: o.yTitle },
  ];
  if (o.meanLine !== false) actors.push({ kind: 'lines', id: `${o.id}-mean`, series: [{ key: 'm', points: [[b.x0, y(m), 0], [b.x1, y(m), 0]], color: 'ink', width: 2, dashed: true, tags: ['srednia'] }] });
  actors.push({ kind: 'lines', id: `${o.id}-line`, series: [{ key: 'l', points: o.values.map((v, i) => [x(i), y(v), 0.01] as Vec3), color: 'blue', width: 2, tags: ['szereg'] }] });
  if (o.dots !== false) {
    const dot = o.dot ?? 0.13;
    actors.push({ kind: 'blocks', id: `${o.id}-dots`, shape: 'box', items: o.values.map((v, i) => ({ key: `d${i}`, pos: [x(i), y(v), 0.02] as Vec3, size: dot, color: 'blue', tags: ['szereg'], info: `dzień ${fmtInt(i + 1)}: ${fmtNum(v, 2)}` })) });
  }
  return actors;
}

// ───────────────────────────── układ w pikselach ─────────────────────────────

const CHART_A: Rect = { left: 100, right: 366, top: 52, bottom: 150 };
const CHART_B: Rect = { left: 100, right: 366, top: 222, bottom: 290 };
const PANEL_A: Rect = { left: 100, right: 330, top: 392, bottom: 520 };
const PANEL_B: Rect = { left: 400, right: 630, top: 392, bottom: 520 };
export const DOMAIN_A: [number, number] = [18, 22];
export const DOMAIN_B: [number, number] = [220, 410];
const SUM_DOMAIN: [number, number] = [-5, 30];

const pad = (lo: number, hi: number): [number, number] => {
  const r = hi - lo;
  return [lo - 0.06 * r, hi + 0.06 * r];
};

/** Odcinek prostej y = a + b x w prostokącie dziedzin (przycięty, gdy wychodzi poza oś wartości). */
function clipLine(a: number, b: number, dx: [number, number], dy: [number, number]): [[number, number], [number, number]] {
  let x0 = dx[0];
  let x1 = dx[1];
  const inv = (v: number): number => (v - a) / b;
  if (b !== 0) {
    const lo = Math.min(inv(dy[0]), inv(dy[1]));
    const hi = Math.max(inv(dy[0]), inv(dy[1]));
    x0 = Math.max(x0, lo);
    x1 = Math.min(x1, hi);
  }
  return [[x0, a + b * x0], [x1, a + b * x1]];
}

// ───────────────────────────── wykres punktowy γ (krok ADF) ─────────────────────────────

function scatterGroup(id: string, y: readonly number[], rect: Rect, name: string, unit: string, opacity: number, shown: number, lineOpacity: number): ActorSpec[] {
  const an = analyse(y);
  const b = bandOf(rect);
  const dx = pad(Math.min(...an.dev), Math.max(...an.dev));
  const dy = pad(Math.min(...an.change), Math.max(...an.change));
  const x = linearScale(dx, [b.x0, b.x1]);
  const yy = linearScale(dy, [b.y0, b.y1]);
  const count = Math.round(shown * an.dev.length);
  const items: BlockItem[] = an.dev.map((d, i) => ({ key: `p${i}`, pos: [x(d), yy(an.change[i]), 0.02], size: 0.13, color: 'blue', opacity: i < count ? opacity : 0, tags: ['punkty'], info: `dzień ${fmtInt(i + 2)}: poziom wczoraj ${fmtNum(an.yesterday[i], 1)}, zmiana ${fmtNum(an.change[i], 1)}` }));
  const [[lx0, ly0], [lx1, ly1]] = clipLine(an.meanChange, an.gamma, dx, dy);
  const labels: LabelItem[] = [{ key: 'gamma', pos: [b.x1 - 0.1, b.y1 - 0.3, 0], text: `γ = ${fmtFixed(an.gamma, DIGITS_G)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['gamma'], opacity: lineOpacity * opacity }];
  return [
    { kind: 'axis', id: `${id}-x`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: axisTicks(dx, 4, (v) => fmtNum(v, 2)), title: 'odchylenie poziomu wczoraj', opacity },
    { kind: 'axis', id: `${id}-y`, from: [b.x0 - 0.2, b.y0, 0], to: [b.x0 - 0.2, b.y1, 0], ticks: axisTicks(dy, 4, (v) => fmtNum(v, 2)), tickDir: [-1, 0, 0], title: `${name}: zmiana dziś (${unit})`, opacity },
    { kind: 'lines', id: `${id}-zero`, series: [{ key: 'z', points: [[b.x0, yy(0), 0], [b.x1, yy(0), 0]], color: 'grid', width: 1, opacity }] },
    { kind: 'blocks', id: `${id}-pts`, shape: 'box', items },
    { kind: 'lines', id: `${id}-fit`, series: [{ key: 'f', points: [[x(lx0), yy(ly0), 0.03], [x(lx1), yy(ly1), 0.03]], color: 'accent', width: 4, opacity: lineOpacity * opacity, tags: ['gamma'] }] },
    { kind: 'labels', id: `${id}-lab`, items: labels },
  ];
}

// ───────────────────────────── narastające sumy (krok KPSS) ─────────────────────────────

function cusumGroup(id: string, y: readonly number[], rect: Rect, name: string, opacity: number, shown: number): ActorSpec[] {
  const an = analyse(y);
  const n = an.n;
  const b = bandOf(rect);
  const x = linearScale([-0.5, n - 0.5], [b.x0, b.x1]);
  const yy = linearScale(SUM_DOMAIN, [b.y0, b.y1]);
  const scaled = an.path.map((s) => s / an.sd0);
  const count = Math.max(1, Math.round(shown * n));
  const w = ((b.x1 - b.x0) / n) * 1.02;
  const fill: BlockItem[] = scaled.map((s, i) => {
    const h = Math.max(Math.abs(yy(s) - yy(0)), 0.001);
    return { key: `f${i}`, pos: [x(i), (yy(s) + yy(0)) / 2, -0.01], size: [w, h, 0.01], color: 'blueSoft', opacity: i < count ? opacity : 0, tags: ['sumy'] };
  });
  const line: LineSeries = { key: 'l', points: scaled.map((_, i) => [x(Math.min(i, count - 1)), yy(scaled[Math.min(i, count - 1)]), 0.01] as Vec3), color: 'blue', width: 3, opacity, tags: ['sumy'] };
  return [
    { kind: 'axis', id: `${id}-x`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: dayTicks(n).filter((d) => d === 1 || d % 20 === 0).map((d) => ({ t: (d - 0.5) / n, label: fmtInt(d) })), title: 'dzień', opacity },
    { kind: 'axis', id: `${id}-y`, from: [b.x0 - 0.2, b.y0, 0], to: [b.x0 - 0.2, b.y1, 0], ticks: axisTicks(SUM_DOMAIN, 4, (v) => fmtNum(v, 0)), tickDir: [-1, 0, 0], title: `${name}: suma narastająca`, opacity },
    { kind: 'blocks', id: `${id}-fill`, shape: 'box', items: fill },
    { kind: 'lines', id: `${id}-zero`, series: [{ key: 'z', points: [[b.x0, yy(0), 0], [b.x1, yy(0), 0]], color: 'ink', width: 1, dashed: true, opacity }] },
    { kind: 'lines', id: `${id}-line`, series: [line] },
    { kind: 'labels', id: `${id}-lab`, items: [{ key: 'eta', pos: [b.x1 - 0.1, b.y1 - 0.3, 0], text: `η = ${fmtFixed(an.eta, DIGITS_ETA)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['eta'], opacity: opacity * (count >= n ? 1 : 0) }] },
  ];
}

// ───────────────────────────── oś η (świat bez efektu KPSS) ─────────────────────────────

const ETA_AXIS = { left: 40, right: 360, y: 150, barTop: 112, max: 0.8 };

function etaGroup(data: Data): ActorSpec[] {
  const a = analyse(data.a);
  const b = analyse(data.b);
  const crit = a.kpssCritical; // 10%, 5%, 2,5%, 1%
  const names = KPSS_LEVELS.map(levelText);
  const X = (v: number): number => ETA_AXIS.left + (v / ETA_AXIS.max) * (ETA_AXIS.right - ETA_AXIS.left);
  const p0 = px(X(0), ETA_AXIS.y);
  const p5 = px(X(crit[1]), ETA_AXIS.y);
  const pEnd = px(X(ETA_AXIS.max), ETA_AXIS.y);
  const hBar = px(0, ETA_AXIS.barTop)[1] - p0[1];
  const mid = px(0, (ETA_AXIS.y + ETA_AXIS.barTop) / 2)[1];
  const stick = (key: string, v: number, color: 'accent' | 'muted', width: number, top: number): LineSeries => ({ key, points: [px(X(v), ETA_AXIS.y), px(X(v), top)], color, width, tags: key === 'A' || key === 'B' ? ['eta'] : ['tablica'] });
  const series: LineSeries[] = [
    ...crit.map((v, i) => stick(`g${i}`, v, 'muted', i === 1 ? 3 : 2, ETA_AXIS.barTop)),
    stick('A', a.eta, 'accent', 4, ETA_AXIS.barTop - 4),
    stick('B', b.eta, 'accent', 4, ETA_AXIS.barTop - 4),
  ];
  const labels: LabelItem[] = [
    { key: 'name', pos: px(ETA_AXIS.left, 52), text: 'KPSS: świat bez efektu = stały poziom', style: 'title', anchor: 'left', keepLit: true },
    ...crit.map((v, i) => ({ key: `n${i}`, pos: px(X(v), 98), text: names[i], style: 'muted' as const, anchor: 'center' as const, tags: ['tablica'] })),
    { key: 'A', pos: px(X(a.eta), 76), text: `A: ${fmtFixed(a.eta, DIGITS_ETA)}`, style: 'value', color: 'accent', anchor: 'center', tags: ['eta'] },
    { key: 'B', pos: px(X(b.eta), 76), text: `B: ${fmtFixed(b.eta, DIGITS_ETA)}`, style: 'value', color: 'accent', anchor: 'center', tags: ['eta'] },
  ];
  return [
    { kind: 'plane', id: 'eta-nie', center: [(p0[0] + p5[0]) / 2, mid, -0.05], size: [p5[0] - p0[0], hBar], normal: 'z', color: 'blueSoft', opacity: 0.55 },
    { kind: 'plane', id: 'eta-tak', center: [(p5[0] + pEnd[0]) / 2, mid, -0.05], size: [pEnd[0] - p5[0], hBar], normal: 'z', color: 'accent', opacity: 0.25 },
    {
      kind: 'axis',
      id: 'eta-os',
      from: p0,
      to: pEnd,
      ticks: [{ t: 0, label: '0' }, ...crit.map((v) => ({ t: v / ETA_AXIS.max, label: fmtFixed(v, 3) }))],
      title: 'η (miara KPSS) i granice z tablicy',
    },
    { kind: 'lines', id: 'eta-znaczniki', series },
    { kind: 'labels', id: 'eta-podpisy', items: labels },
  ];
}

// ───────────────────────────── dopiski do świata bez efektu ADF ─────────────────────────────

function adfExtras(c: CardCtx<Data>): ActorSpec[] {
  const f = nullFrame(NULL_DIST, c.result, BANDS.bottom);
  const a = analyse(c.data.a);
  const crit = a.critical;
  const names = ADF_LEVELS.map(levelText);
  const top = f.top - 0.2;
  const series: LineSeries[] = crit.map((v, i) => ({ key: `k${i}`, points: [[f.x(v), f.axisY, 0.015], [f.x(v), top, 0.015]], color: 'muted', width: i === 1 ? 3 : 2, dashed: true, tags: ['tablica'] }));
  series.push({ key: 'A', points: [[f.x(a.tau), f.axisY, 0.02], [f.x(a.tau), f.top + 0.35, 0.02]], color: 'accent', width: 3, tags: ['wynik'] });
  const labels: LabelItem[] = [
    ...crit.map((v, i) => ({ key: `k${i}`, pos: [f.x(v), f.axisY + (i === 2 ? 1.2 : 0.55), 0] as Vec3, text: names[i], style: 'muted' as const, anchor: 'center' as const, tags: ['tablica'] })),
    { key: 'A', pos: [f.x(a.tau), f.top + 0.7, 0], text: `tau A = ${fmtFixed(a.tau, DIGITS_TAU)}`, style: 'value', color: 'accent', anchor: 'center', tags: ['wynik'] },
  ];
  return [
    { kind: 'lines', id: 'adf-znaczniki', series },
    { kind: 'labels', id: 'adf-podpisy', items: labels },
  ];
}

// ───────────────────────────── tabela 2 × 2 ─────────────────────────────

const GRID = { left: 14, headW: 100, cellW: 127, top: 74, headH: 40, cellH: 98 };
const CELL_TEXT: Record<CellId, [string, string]> = {
  stacjonarny: ['stały poziom', 'szereg wraca'],
  bladzi: ['brak poziomu', 'błądzi albo dryf'],
  'trend-lub-zmiana': ['sprzeczne', 'obejrzyj wykres'],
  'za-malo': ['brak wniosku', 'za mało danych'],
};

/** Pole tabeli 2 × 2: wiersz = ADF odrzuca / nie, kolumna = KPSS nie odrzuca / odrzuca. */
export const cellPosition = (id: CellId): { row: number; col: number } => ({ stacjonarny: { row: 0, col: 0 }, bladzi: { row: 1, col: 1 }, 'trend-lub-zmiana': { row: 0, col: 1 }, 'za-malo': { row: 1, col: 0 } })[id];

function tableGroup(data: Data): ActorSpec[] {
  const ids: CellId[] = ['stacjonarny', 'trend-lub-zmiana', 'za-malo', 'bladzi'];
  const verdict = (y: readonly number[]): CellId => {
    const an = analyse(y);
    return cellOf(an.adfP < 0.05, an.kpssP < 0.05);
  };
  const mine: Array<[string, CellId]> = [['A', verdict(data.a)], ['B', verdict(data.b)]];
  const cellX = (col: number): number => GRID.left + GRID.headW + col * GRID.cellW;
  const cellY = (row: number): number => GRID.top + GRID.headH + row * GRID.cellH;
  const planes: ActorSpec[] = [];
  const labels: LabelItem[] = [
    { key: 'h-adf0', pos: px(GRID.left, cellY(0) + 40), text: 'ADF', style: 'title', anchor: 'left' },
    { key: 'h-adf0b', pos: px(GRID.left, cellY(0) + 60), text: 'odrzuca', style: 'normal', anchor: 'left' },
    { key: 'h-adf1', pos: px(GRID.left, cellY(1) + 40), text: 'ADF', style: 'title', anchor: 'left' },
    { key: 'h-adf1b', pos: px(GRID.left, cellY(1) + 60), text: 'nie odrzuca', style: 'normal', anchor: 'left' },
  ];
  ['nie odrzuca', 'odrzuca'].forEach((t, col) => {
    labels.push({ key: `h-k${col}`, pos: px(cellX(col) + GRID.cellW / 2, GRID.top + 12), text: 'KPSS', style: 'title', anchor: 'center' });
    labels.push({ key: `h-k${col}b`, pos: px(cellX(col) + GRID.cellW / 2, GRID.top + 30), text: t, style: 'normal', anchor: 'center' });
  });
  for (const id of ids) {
    const { row, col } = cellPosition(id);
    const cx = cellX(col);
    const cy = cellY(row);
    const hit = mine.filter(([, cell]) => cell === id);
    const p = px(cx + GRID.cellW / 2, cy + GRID.cellH / 2);
    planes.push({ kind: 'plane', id: `tab-${id}`, center: [p[0], p[1], -0.05], size: [GRID.cellW * U, GRID.cellH * U], normal: 'z', color: hit.length > 0 ? 'accent' : 'floor', opacity: hit.length > 0 ? 0.28 : 0.6, outline: true });
    labels.push({ key: `c-${id}-1`, pos: px(cx + GRID.cellW / 2, cy + 46), text: CELL_TEXT[id][0], style: 'value', anchor: 'center' });
    labels.push({ key: `c-${id}-2`, pos: px(cx + GRID.cellW / 2, cy + 68), text: CELL_TEXT[id][1], style: 'muted', anchor: 'center' });
    if (hit.length > 0) labels.push({ key: `m-${id}`, pos: px(cx + 14, cy + 16), text: hit.map(([name]) => name).join(' '), style: 'value', color: 'accent', anchor: 'left', tags: ['wynik'] });
  }
  return [...planes, { kind: 'labels', id: 'tab-podpisy', items: labels }];
}

// ───────────────────────────── scena kroków ─────────────────────────────

export interface KeyOptions {
  /** Krok „ADF”: ile punktów wykresu punktowego już widać (0…1) i krycie prostej γ. Podane = grupa rysowana. */
  scatter?: { opacity: number; shown: number; line: number };
  /** Krok „KPSS”: krycie i ile dni narastających sum już widać (0…1). */
  cusum?: { opacity: number; shown: number };
}

/** Aktorzy sceny autora dla stanu karty. */
export function keyImage(c: CardCtx<Data>, o: KeyOptions = {}): ActorSpec[] {
  const actors: ActorSpec[] = [];
  const late = c.reached('swiat');
  if (c.reached('odpowiedz')) return [...tableGroup(c.data), ...adfExtras(c)];
  if (!late) {
    actors.push(...seriesChart({ id: 'a', values: c.data.a, band: bandOf(CHART_A), domain: DOMAIN_A, yTitle: 'A: czas klatki (ms)', xTitle: 'dzień' }));
    actors.push(...seriesChart({ id: 'b', values: c.data.b, band: bandOf(CHART_B), domain: DOMAIN_B, yTitle: 'B: aktywni gracze', xTitle: 'dzień', yDigits: 0 }));
    const sc = o.scatter ?? (c.reached('adf') && !c.reached('kpss') ? { opacity: 1, shown: 1, line: 1 } : undefined);
    if (sc) {
      actors.push(...scatterGroup('sa', c.data.a, PANEL_A, 'A', 'ms', sc.opacity, sc.shown, sc.line));
      actors.push(...scatterGroup('sb', c.data.b, PANEL_B, 'B', 'gracze', sc.opacity, sc.shown, sc.line));
    }
    const cu = o.cusum ?? (c.reached('kpss') ? { opacity: 1, shown: 1 } : undefined);
    if (cu) {
      actors.push(...cusumGroup('ka', c.data.a, PANEL_A, 'A', cu.opacity, cu.shown));
      actors.push(...cusumGroup('kb', c.data.b, PANEL_B, 'B', cu.opacity, cu.shown));
    }
  } else {
    actors.push(...etaGroup(c.data), ...adfExtras(c));
  }
  return actors;
}

/** Wartość p z tablic MacKinnona / KPSS (1–10%): poza zakresem tablicy tylko ograniczenie. */
export function tablePText(r: TestResult): string {
  const v = fmtFixed(r.pValue, 2);
  if (r.warnings.length > 0) return r.pValue <= 0.05 ? `p < ${v}` : `p > ${v}`;
  return `p ≈ ${v}`;
}

/** Wartość p ADF z tablicy świata bez efektu (dla szeregu o długości z lekcji). */
export const pAdfText = (an: Analysis): string => (an.adfP < P_FLOOR ? `p < ${fmtFixed(P_FLOOR, 3)}` : `p = ${fmtFixed(an.adfP, DIGITS_P)}`);
/** Wartość p KPSS z tablicy; poza jej zakresem tylko ograniczenie. */
export const pKpssText = (an: Analysis): string =>
  an.eta <= an.kpssCritical[0] ? `p > ${fmtFixed(an.kpssP, DIGITS_P)}` : an.eta >= an.kpssCritical[3] ? `p < ${fmtFixed(an.kpssP, DIGITS_P)}` : `p ≈ ${fmtFixed(an.kpssP, DIGITS_P)}`;
