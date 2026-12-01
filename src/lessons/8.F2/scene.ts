/**
 * Lekcja 8.F2 — kluczowy obraz karty (lewa kolumna nad pasem szablonu, pasy TOP + MIDDLE razem):
 *   A (lewo)  — wykres punktowy „gracze w Holu” × „czas klatki (ms)”; sesja 5 pomarańczowa z podpisem;
 *              od kroku 5 w tym miejscu histogram „S z tasowań” z dzwonem, od kroku 6 — zestawienie trzech testów,
 *   B (prawo) — od kroku 2: wykres rang (1–12, kwadratowy) z przerywaną przekątną; w kroku 5 odcinki par
 *              (zgodne blueSoft cienkie, niezgodne pomarańczowe).
 * Pas BOTTOM (świat bez związku i histogram rho z tasowań) rysuje szablon.
 * Wszyscy aktorzy są obecni w każdym kroku (stałe id), pojawiają się i gasną przez krycie.
 */
import { lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { CARD_AREA, CARD_CAMERA, normalPdf, type ContinuousNull } from '../../engine/testCard';
import { frameBounds, unitsPerPixel } from '../../engine/pixels';
import type { ActorSpec, AxisSpec, AxisTick, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { ranks } from '../../stats/describe';
import { ODD, pairsOf, rNullPdf } from './model';

const FMT_DEG = (n: number): string => fmtCount(n, 'stopień', 'stopnie', 'stopni');

/** Świat bez związku dla rho: korelacja rang przy losowej kolejności (rozkład t o n − 2 stopniach na skali korelacji). */
export const rhoNull: ContinuousNull = {
  kind: 'continuous',
  name: (r) => `rho przy losowej kolejności (z rozkładu t, ${FMT_DEG(r.df ?? 0)} swobody)`,
  short: (r) => `rho z t (${FMT_DEG(r.df ?? 0)})`,
  axisTitle: 'rho (korelacja rang)',
  statLabel: 'rho',
  digits: 3,
  showFrom: 'miara-t',
  domain: () => [-1, 1],
  pdf: (x, r) => rNullPdf(x, (r.df ?? 1) + 2),
};

// ───────────────────────────── geometria ─────────────────────────────

export interface Box {
  /** Lewa krawędź (oś pionowa) i prawa. */
  x0: number;
  x1: number;
  /** Oś pozioma (dół) i góra. */
  y0: number;
  y1: number;
}

const FB = frameBounds(CARD_CAMERA, CARD_AREA);
const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
const px = (v: number): number => FB.left + v * U;
const py = (v: number): number => FB.top - v * U;

/** Wykres wartości (A) i rang (B) w lewej kolumnie kadru kroków. */
export const BOX_A: Box = { x0: px(68), x1: px(190), y0: py(272), y1: py(80) };
export const BOX_B: Box = { x0: px(222), x1: px(362), y0: py(272), y1: py(132) };
/** Histogram S (w miejscu wykresu A). */
const BOX_S: Box = { x0: px(22), x1: px(192), y0: py(272), y1: py(130) };
const Y_PEARSON = py(22);
const Y_RESULT = py(44);
const X_RIGHT = px(362);

export const X_DOMAIN: [number, number] = [0, 28];
export const Y_DOMAIN: [number, number] = [14, 40];

/** Kreski osi rang: 1, środek, n. */
export function rankTicks(n: number): AxisTick[] {
  const vals = [...new Set([1, Math.ceil(n / 2), n])];
  return vals.map((v) => ({ t: (v - 0.5) / n, label: fmtInt(v) }));
}

export interface AxesOptions {
  id: string;
  box: Box;
  xTicks: AxisTick[];
  yTicks: AxisTick[];
  xTitle: string;
  yTitle: string;
  opacity?: number;
}

export function axes(o: AxesOptions): AxisSpec[] {
  const op = o.opacity ?? 1;
  return [
    { kind: 'axis', id: `${o.id}-os-x`, from: [o.box.x0, o.box.y0, 0], to: [o.box.x1, o.box.y0, 0], ticks: o.xTicks, title: o.xTitle, opacity: op },
    { kind: 'axis', id: `${o.id}-os-y`, from: [o.box.x0, o.box.y0, 0], to: [o.box.x0, o.box.y1, 0], ticks: o.yTicks, tickDir: [-1, 0, 0], title: o.yTitle, opacity: op },
  ];
}

/** Skale wykresu wartości w pudełku (dziedziny osi). */
export function valueScales(box: Box, xd: [number, number], yd: [number, number]): { sx: (v: number) => number; sy: (v: number) => number } {
  return { sx: linearScale(xd, [box.x0, box.x1]), sy: linearScale(yd, [box.y0, box.y1]) };
}

/** Skale wykresu rang (ranga 1…n w środkach przedziałów). */
export function rankScales(box: Box, n: number): { sx: (v: number) => number; sy: (v: number) => number } {
  return { sx: linearScale([0.5, n + 0.5], [box.x0, box.x1]), sy: linearScale([0.5, n + 0.5], [box.y0, box.y1]) };
}

const valueTicks = (d: [number, number], n: number, step: number): AxisTick[] => axisTicks(d, Math.round((d[1] - d[0]) / step) || n, (v) => fmtInt(v));

/** Odcinki par na wykresie rang: zgodne blueSoft cienkie, niezgodne pomarańczowe. `shown` — ile pierwszych par widać. */
export function pairSeries(rx: ArrayLike<number>, ry: ArrayLike<number>, sx: (v: number) => number, sy: (v: number) => number, shown: number): LineSeries[] {
  const { pairs } = pairsOf(rx, ry);
  return pairs.map((p, k) => {
    const disc = p.sign < 0;
    return {
      key: `p${p.i}-${p.j}`,
      points: [[sx(rx[p.i]), sy(ry[p.i]), disc ? 0.02 : 0.01], [sx(rx[p.j]), sy(ry[p.j]), disc ? 0.02 : 0.01]],
      color: disc ? 'orange' : 'blueSoft',
      width: disc ? 2 : 1,
      opacity: k < shown ? (disc ? 0.95 : 0.6) : 0,
      tags: [disc ? 'niezgodne' : 'zgodne'],
    };
  });
}

// ───────────────────────────── obraz karty ─────────────────────────────

export interface CardSceneOptions {
  x: readonly number[];
  y: readonly number[];
  /** Szary odczyt nad wykresem (test, który tu nie pasuje). */
  pearsonText: string;
  /** Przełącznik „bez sesji 5”. */
  hideOdd: boolean;
  /** Krycie wykresu wartości (A). */
  valuesOp: number;
  /** Postęp przeskoku kulek na rangi (0 — na wykresie wartości, 1 — na wykresie rang); null — kulek rang nie ma. */
  rankMove: number | null;
  /** Krycie osi wykresu rang. */
  ranksOp: number;
  /** Ile par (z 66) widać. */
  pairsShown: number;
  /** Podpis nad wykresem rang (wynik). */
  result: string;
  /** Histogram S z tasowań: counts[D] (S = pary − 2D) i krycie. */
  sHist: { counts: readonly number[]; spread: number; total: number; observed: number; op: number } | null;
  /** Zestawienie trzech testów (krok 6+): wiersze [tekst, kolor]. */
  table: { rows: Array<[string, Color]>; op: number } | null;
}

export function cardActors(o: CardSceneOptions): ActorSpec[] {
  const n = o.x.length;
  const va = valueScales(BOX_A, X_DOMAIN, Y_DOMAIN);
  const rb = rankScales(BOX_B, n);
  const rx = ranks(o.x);
  const ry = ranks(o.y);
  const color = (i: number): Color => (i === ODD ? 'orange' : 'blue');
  const ballsA: BlockItem[] = o.x.map((xv, i) => ({
    key: `a${i}`, pos: [va.sx(xv), va.sy(o.y[i]), 0.05], size: 0.3, color: color(i),
    opacity: i === ODD && o.hideOdd ? 0 : o.valuesOp, tags: ['sesja'], info: `sesja ${i + 1}: ${fmtInt(xv)} graczy, ${fmtFixed(o.y[i], 1)} ms`,
  }));
  const m = o.rankMove ?? 0;
  const ballsB: BlockItem[] = o.x.map((xv, i) => ({
    key: `b${i}`, pos: [lerp(va.sx(xv), rb.sx(rx[i]), m), lerp(va.sy(o.y[i]), rb.sy(ry[i]), m), 0.06], size: 0.3, color: color(i),
    opacity: o.rankMove === null ? 0 : 1, tags: ['rangi'], info: `sesja ${i + 1}: ranga graczy ${fmtNum(rx[i])}, ranga czasu ${fmtNum(ry[i])}`,
  }));
  const oddA = ballsA[ODD].pos;
  const labels: LabelItem[] = [
    { key: 'pearson', pos: [px(14), Y_PEARSON, 0], text: o.pearsonText, style: 'muted', color: 'neutral', anchor: 'left', tags: ['pearson'] },
    { key: 'odd', pos: [oddA[0] + 0.25, py(72), 0], text: 'doczytywanie tekstur', style: 'normal', color: 'orange', anchor: 'left', opacity: o.hideOdd ? 0 : o.valuesOp, tags: ['sesja5'] },
    { key: 'wynik', pos: [X_RIGHT, Y_RESULT, 0], text: o.result || '—', style: 'value', color: 'accent', anchor: 'right', opacity: o.result ? 1 : 0, tags: ['wynik'] },
  ];
  const actors: ActorSpec[] = [
    ...axes({ id: 'wartosci', box: BOX_A, xTicks: valueTicks(X_DOMAIN, 3, 10), yTicks: valueTicks(Y_DOMAIN, 5, 5), xTitle: 'gracze w Holu', yTitle: 'czas klatki (ms)', opacity: o.valuesOp }),
    ...axes({ id: 'rangi', box: BOX_B, xTicks: rankTicks(n), yTicks: rankTicks(n), xTitle: 'ranga graczy', yTitle: 'ranga czasu klatki', opacity: o.ranksOp }),
    {
      kind: 'lines', id: 'przekatna',
      series: [{ key: 'd', points: [[rb.sx(0.5), rb.sy(0.5), 0], [rb.sx(n + 0.5), rb.sy(n + 0.5), 0]], color: 'ink', width: 1.5, dashed: true, opacity: 0.6 * o.ranksOp, tags: ['rangi'] }],
    },
    { kind: 'lines', id: 'pary', series: pairSeries(rx, ry, rb.sx, rb.sy, o.pairsShown) },
    { kind: 'blocks', id: 'kulki', shape: 'sphere', items: ballsA },
    { kind: 'blocks', id: 'kulki-rang', shape: 'sphere', items: ballsB },
    ...sHistActors(o.sHist),
    ...tableActors(o.table),
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return actors;
}

// ───────────────────────────── histogram S (krok 5) ─────────────────────────────

function sHistActors(h: CardSceneOptions['sHist']): ActorSpec[] {
  const total = h ? h.counts.length - 1 : 66;
  const op = h?.op ?? 0;
  const counts = h?.counts ?? new Array<number>(total + 1).fill(0);
  const spread = h?.spread ?? 1;
  const draws = Math.max(1, h?.total ?? 1);
  const obs = h?.observed ?? 0;
  const sx = linearScale([-total, total], [BOX_S.x0, BOX_S.x1]);
  const expected = (s: number): number => (draws * 2 * normalPdf(s / spread)) / spread;
  const peak = Math.max(1, ...counts, expected(0));
  const hh = (c: number): number => (c / peak) * (BOX_S.y1 - BOX_S.y0 - 0.4);
  const w = (sx(2) - sx(0)) * 0.8;
  const items: BlockItem[] = counts.map((c, d) => {
    const s = total - 2 * d;
    const height = Math.max(hh(c), 0.001);
    return { key: `s${d}`, pos: [sx(s), BOX_S.y0 + height / 2, 0], size: [w, height, 0.02], color: Math.abs(s) >= Math.abs(obs) ? 'accent' : 'blueSoft', opacity: c > 0 ? 0.85 * op : 0, tags: ['symulacja-s'], info: `S = ${fmtInt(s)}: ${fmtInt(c)} tasowań` };
  });
  const curve = Array.from({ length: 61 }, (_, i) => {
    const s = -total + (2 * total * i) / 60;
    return [sx(s), BOX_S.y0 + hh(expected(s)), 0.03] as [number, number, number];
  });
  const top = BOX_S.y1;
  return [
    { kind: 'axis', id: 's-os', from: [BOX_S.x0, BOX_S.y0, 0], to: [BOX_S.x1, BOX_S.y0, 0], ticks: axisTicks([-total, total], 3, (v) => fmtInt(v)), title: 'S Kendalla', opacity: op },
    { kind: 'blocks', id: 's-slupki', shape: 'box', items },
    {
      kind: 'lines', id: 's-linie',
      series: [
        { key: 'dzwon', points: curve, color: 'ink', width: 2, opacity: op, tags: ['symulacja-s'] },
        { key: 'obs', points: [[sx(obs), BOX_S.y0, 0.04], [sx(obs), top, 0.04]], color: 'accent', width: 3, opacity: op, tags: ['wynik'] },
        { key: 'mirror', points: [[sx(-obs), BOX_S.y0, 0.04], [sx(-obs), top, 0.04]], color: 'accent', width: 2, dashed: true, opacity: 0.8 * op, tags: ['wynik'] },
      ],
    },
    {
      kind: 'labels', id: 's-podpisy',
      items: [
        { key: 'tytul', pos: [BOX_S.x0, py(96), 0], text: `S z ${fmtInt(draws)} tasowań`, style: 'muted', anchor: 'left', opacity: op },
        { key: 'obs', pos: [sx(obs), top + 0.3, 0], text: `S = ${fmtInt(obs)}`, style: 'value', color: 'accent', anchor: 'right', opacity: op, tags: ['wynik'] },
      ],
    },
  ];
}

// ───────────────────────────── zestawienie trzech testów (krok 6+) ─────────────────────────────

function tableActors(t: CardSceneOptions['table']): ActorSpec[] {
  const op = t?.op ?? 0;
  const rows: Array<[string, Color]> = t?.rows ?? [['', 'ink'], ['', 'ink'], ['', 'ink']];
  return [{
    kind: 'labels', id: 'zestawienie',
    items: [
      { key: 'naglowek', pos: [px(16), py(140), 0], text: 'te same dane:', style: 'title', anchor: 'left', opacity: op },
      ...rows.map(([text, color], i): LabelItem => ({ key: `w${i}`, pos: [px(16), py(172 + 30 * i), 0], text: text || '—', style: 'muted', color, anchor: 'left', opacity: text ? op : 0, tags: ['zestawienie'] })),
    ],
  }];
}

// ───────────────────────────── wykresy dla piaskownicy i pułapek (kamera płaska) ─────────────────────────────

export interface PairPlotsOptions {
  id: string;
  x: readonly number[];
  y: readonly number[];
  boxA: Box;
  boxB: Box;
  xTitle: string;
  /** Tytuł osi poziomej wykresu rang (domyślnie „ranga graczy”). */
  rankXTitle?: string;
  yTitle: string;
  /** Kolor każdej sesji (domyślnie niebieski). */
  colors?: readonly Color[];
  /** Odcinki par (tylko przy małej liczbie sesji). */
  pairs: boolean;
  /** Czy pokazać wykres rang. */
  ranks?: boolean;
  label: string;
  labelPos: [number, number];
  size?: number;
}

/** Okrągła dziedzina osi z danych (co `step`), nie węższa niż `minSpan`. */
export function niceDomain(xs: readonly number[], step: number, minSpan: number): [number, number] {
  const lo = Math.floor(Math.min(...xs) / step) * step;
  return [lo, Math.max(Math.ceil(Math.max(...xs) / step) * step, lo + minSpan)];
}

export function pairPlots(o: PairPlotsOptions): ActorSpec[] {
  const n = o.x.length;
  const xd = niceDomain(o.x, 5, 10);
  const yd = niceDomain(o.y, 2, 6);
  const va = valueScales(o.boxA, xd, yd);
  const rb = rankScales(o.boxB, n);
  const rx = ranks(o.x);
  const ry = ranks(o.y);
  const showR = o.ranks !== false;
  const size = o.size ?? (n > 100 ? 0.12 : n > 30 ? 0.2 : 0.3);
  const col = (i: number): Color => o.colors?.[i] ?? 'blue';
  const yStep = yd[1] - yd[0] > 30 ? 10 : yd[1] - yd[0] > 12 ? 5 : 2;
  return [
    ...axes({ id: `${o.id}-w`, box: o.boxA, xTicks: valueTicks(xd, 4, xd[1] - xd[0] > 50 ? 20 : 5), yTicks: valueTicks(yd, 4, yStep), xTitle: o.xTitle, yTitle: o.yTitle }),
    ...axes({ id: `${o.id}-r`, box: o.boxB, xTicks: rankTicks(n), yTicks: rankTicks(n), xTitle: o.rankXTitle ?? 'ranga graczy', yTitle: 'ranga czasu klatki', opacity: showR ? 1 : 0 }),
    { kind: 'lines', id: `${o.id}-przekatna`, series: [{ key: 'd', points: [[rb.sx(0.5), rb.sy(0.5), 0], [rb.sx(n + 0.5), rb.sy(n + 0.5), 0]], color: 'ink', width: 1.5, dashed: true, opacity: showR ? 0.6 : 0 }] },
    { kind: 'lines', id: `${o.id}-pary`, series: o.pairs && showR ? pairSeries(rx, ry, rb.sx, rb.sy, Infinity) : [] },
    { kind: 'blocks', id: `${o.id}-kulki`, shape: 'sphere', items: o.x.map((xv, i) => ({ key: `a${i}`, pos: [va.sx(xv), va.sy(o.y[i]), 0.05], size, color: col(i), tags: ['sesja'], info: `${fmtNum(xv, 1)} × ${fmtFixed(o.y[i], 1)} ms` })) },
    { kind: 'blocks', id: `${o.id}-rangi`, shape: 'sphere', items: o.x.map((_, i) => ({ key: `b${i}`, pos: [rb.sx(rx[i]), rb.sy(ry[i]), 0.06], size, color: col(i), opacity: showR ? 1 : 0, tags: ['rangi'], info: `rangi: ${fmtNum(rx[i])} i ${fmtNum(ry[i])}` })) },
    { kind: 'labels', id: `${o.id}-podpis`, items: [{ key: 'w', pos: [o.labelPos[0], o.labelPos[1], 0], text: o.label, style: 'value', color: 'accent', anchor: 'left' }] },
  ];
}

/** Liczba z wykładnikiem dla bardzo małych p („2,1 × 10⁻¹¹”); powyżej 0,001 — trzy miejsca. */
export function pSci(p: number): string {
  if (p >= 0.001) return fmtFixed(p, 3);
  if (p >= 0.0001) return fmtFixed(p, 4);
  const e = Math.floor(Math.log10(p));
  let mant = p / 10 ** e;
  let ee = e;
  if (Number(mant.toFixed(1)) >= 10) {
    mant /= 10;
    ee += 1;
  }
  const sup = String(ee).replace('-', '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]);
  return `${fmtFixed(mant, 1)} × 10${sup}`;
}

/** p do zestawień: od 0,001 trzy miejsca, poniżej — cztery. */
export const pText = (p: number): string => (p >= 0.001 ? fmtFixed(p, 3) : fmtFixed(p, 4));
