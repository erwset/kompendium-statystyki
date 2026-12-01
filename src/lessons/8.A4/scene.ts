/**
 * Lekcja 8.A4 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — odchylenia sesji od normy jako klocki na osi z przerwą (żeby sesja +9,0 ms nie spłaszczyła reszty);
 *            niebieskie = szybciej niż norma, pomarańczowe = wolniej; od kroku „efekt” znaczniki pseudomediany i średniej,
 *   MIDDLE — te same sesje ustawione od najmniejszej odległości od normy; każda dostaje kafelek z rangą ze znakiem
 *            (animacja: słupki wysokości ∝ odległość wyrównują się do jednakowych kafelków — skrajność przestaje ważyć),
 *            potem suma rang ujemnych i wypisane układy znaków z małą sumą.
 * Pas BOTTOM (świat bez efektu) rysuje szablon. Aktorzy mają stałe id i klucze między krokami.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtNum } from '../../engine/format';
import { BANDS, type Band } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { byRank, meanOf, pseudomedian, rankRows, smallArrangements, type RankRow } from './model';

const LEFT_LO = -2;
const LEFT_HI = 3;
const LEFT_FRAC = 0.69;
const GAP_END_FRAC = 0.77;
const DOT = 0.3;
const PITCH = 0.34;
const RISE = 0.32;

interface Layout {
  x: (v: number) => number;
  ticks: AxisTick[];
  /** Środek przerwy osi (null, gdy osi nie przerywamy). */
  breakX: number | null;
  axisY: number;
}

/** Oś odchyleń: lewy odcinek −2…3 ms, przerwa, prawy odcinek ±1 ms wokół największej wartości (gdy wychodzi poza 3 ms). */
function layoutOf(devs: readonly number[], band: Band): Layout {
  const W = band.x1 - band.x0;
  const hi = Math.max(...devs);
  const big = hi > LEFT_HI ? Math.round(hi) : null;
  const leftW = big === null ? W : W * LEFT_FRAC;
  const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
  const x = (v: number): number => {
    if (big === null || v <= LEFT_HI) return band.x0 + ((clamp(v, LEFT_LO, LEFT_HI) - LEFT_LO) / (LEFT_HI - LEFT_LO)) * leftW;
    if (v < big - 1) return band.x0 + leftW + ((v - LEFT_HI) / (big - 1 - LEFT_HI)) * (W * (GAP_END_FRAC - LEFT_FRAC)); // wartość z przerwy (np. średnia): wewnątrz przerwy osi
    return band.x0 + W * GAP_END_FRAC + ((clamp(v, big - 1, big + 1) - (big - 1)) / 2) * (W * (1 - GAP_END_FRAC));
  };
  const ticks: AxisTick[] = [];
  for (let v = LEFT_LO; v <= LEFT_HI; v++) ticks.push({ t: (x(v) - band.x0) / W, label: fmtNum(v, 0) });
  if (big !== null) for (let v = big - 1; v <= big + 1; v++) ticks.push({ t: (x(v) - band.x0) / W, label: fmtNum(v, 0) });
  return { x, ticks, breakX: big === null ? null : band.x0 + W * ((LEFT_FRAC + GAP_END_FRAC) / 2), axisY: band.y0 + 0.9 };
}

/** Położenie klocków-sesji na osi: kolumny według x, piętra, gdy klocki by się nakładały. Zwraca środki klocków. */
export function dotPositions(devs: readonly number[], band: Band): Array<[number, number]> {
  const lay = layoutOf(devs, band);
  const order = devs.map((_, i) => i).sort((a, b) => lay.x(devs[a]) - lay.x(devs[b]));
  const placed: Array<{ x: number; level: number }> = [];
  const out: Array<[number, number]> = new Array(devs.length);
  for (const i of order) {
    const px = lay.x(devs[i]);
    let level = 0;
    while (placed.some((p) => p.level === level && Math.abs(p.x - px) < PITCH)) level++;
    placed.push({ x: px, level });
    out[i] = [px, lay.axisY + 0.2 + DOT / 2 + level * RISE];
  }
  return out;
}

export interface TopOptions {
  /** Pokaż znaczniki pseudomediany i średniej (krok „efekt”). */
  marks: boolean;
  band?: Band;
  id?: string;
}

const signColor = (dev: number): 'blue' | 'orange' => (dev < 0 ? 'blue' : 'orange');
const msText = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;

/** Górny pas: klocki-sesje, oś z przerwą, norma, legenda; opcjonalnie pseudomediana i średnia. */
export function topBand(devs: readonly number[], normLabel: string, o: TopOptions): ActorSpec[] {
  const band = o.band ?? BANDS.top;
  const id = o.id ?? 'dane';
  const lay = layoutOf(devs, band);
  const pos = dotPositions(devs, band);
  const items: BlockItem[] = devs.map((d, i) => ({ key: `${id}-s${i}`, pos: [pos[i][0], pos[i][1], 0], size: [DOT, DOT, 0.1], color: signColor(d), tags: ['sesja'] }));
  const top = band.y0 + 4.0;
  const pm = pseudomedian(devs);
  const mean = meanOf(devs);
  const marksOpacity = o.marks ? 1 : 0;
  const series: LineSeries[] = [
    { key: 'norma', points: [[lay.x(0), lay.axisY, 0.01], [lay.x(0), top, 0.01]], color: 'ink', dashed: true, width: 2, tags: ['norma'] },
    { key: 'pseudo', points: [[lay.x(pm), lay.axisY - 0.1, 0.02], [lay.x(pm), band.y0 + 3.1, 0.02]], color: 'accent', width: 4, opacity: marksOpacity, tags: ['efekt'] },
    { key: 'srednia', points: [[lay.x(mean), lay.axisY - 0.1, 0.02], [lay.x(mean), band.y0 + 3.1, 0.02]], color: 'muted', dashed: true, width: 3, opacity: marksOpacity, tags: ['efekt'] },
  ];
  const slashes = lay.breakX ?? band.x0;
  for (const k of [0, 1]) {
    const x = slashes + (k - 0.5) * 0.28;
    series.push({ key: `przerwa${k}`, points: [[x - 0.1, lay.axisY - 0.25, 0.03], [x + 0.1, lay.axisY + 0.25, 0.03]], color: 'ink', width: 3, opacity: lay.breakX === null ? 0 : 1 });
  }
  const labels: LabelItem[] = [
    { key: 'norma', pos: [lay.x(0), top + 0.3, 0], text: normLabel, style: 'normal', anchor: 'center', tags: ['norma'] },
    { key: 'legenda', pos: [band.x0, band.y1 - 0.2, 0], text: 'niebieski = szybciej, pomarańczowy = wolniej', style: 'muted', anchor: 'left', keepLit: true },
    { key: 'efekt', pos: [band.x1, band.y0 + 3.5, 0], text: `pseudomediana ${msText(pm)} · średnia ${msText(mean)}`, style: 'value', color: 'accent', anchor: 'right', opacity: marksOpacity, tags: ['efekt'] },
  ];
  return [
    { kind: 'blocks', id: `${id}-blocks`, shape: 'box', items },
    { kind: 'axis', id: `${id}-axis`, from: [band.x0, lay.axisY, 0], to: [band.x1, lay.axisY, 0], ticks: lay.ticks, title: 'odchylenie od normy (ms)' },
    { kind: 'lines', id: `${id}-lines`, series },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}

// ───────────────────────────── pas środkowy: rangi ze znakiem ─────────────────────────────

export interface MiddleOptions {
  /** Kafelki rang widoczne (po kroku „rangi”). */
  ranks: boolean;
  /** Po kroku „suma”: kafelki z plusem przygaszone, tytuł = suma rang ujemnych. */
  sum: boolean;
  /** Po kroku „swiat”: wypisane układy znaków z małą sumą. */
  sets: boolean;
  /** Krok „rangi” w animacji: 0…1 (wtedy kafelki wylatują z klocków górnego pasa). */
  anim?: number;
  /** Krok 1: wyniki wcześniejszych testów jako szare podpisy. */
  compare?: { sign: string; t: string };
  /** Pas środkowy (domyślnie BANDS.middle) i pas z klockami źródłowymi (BANDS.top). */
  band?: Band;
  topBand?: Band;
  id?: string;
}

const fmtSet = (s: readonly number[]): string => `{${s.join(', ')}}`;
const signed = (r: RankRow): string => `${r.dev < 0 ? '−' : '+'}${fmtNum(r.rank, 0)}`;

/** Pas środkowy: kafelki z rangą ze znakiem, odległości pod nimi, tytuł, układy znaków. */
export function middleBand(devs: readonly number[], wMinusLimit: number, o: MiddleOptions): ActorSpec[] {
  const band = o.band ?? BANDS.middle;
  const id = o.id ?? 'rangi';
  const rows = rankRows(devs);
  const sorted = byRank(rows);
  const n = sorted.length;
  const W = band.x1 - band.x0;
  const pitch = (W - 1.2) / Math.max(1, n - 1);
  const base = band.y0 + 0.5;
  const slotX = (s: number): number => band.x0 + 0.6 + s * pitch;
  const maxDist = Math.max(...sorted.map((r) => r.dist));
  const barH = (r: RankRow): number => Math.max(0.04, (r.dist / maxDist) * 1.9);
  const dots = dotPositions(devs, o.topBand ?? BANDS.top);
  const t = o.anim;
  const eA = t === undefined ? 1 : ease(phase(t, 0, 0.45));
  const eB = t === undefined ? 1 : ease(phase(t, 0.4, 0.8));
  const labelsOn = t === undefined ? (o.ranks ? 1 : 0) : phase(t, 0.8, 1);
  const tilesOn = t === undefined ? (o.ranks ? 1 : 0) : 1;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  sorted.forEach((r, s) => {
    const dot = dots[r.index];
    const w = lerp(DOT, 0.98, eA);
    const h = t === undefined ? 1 : eB > 0 ? lerp(barH(r), 1, eB) : lerp(DOT, barH(r), eA);
    const cx = t === undefined ? slotX(s) : lerp(dot[0], slotX(s), eA);
    const cy = t === undefined ? base + 0.5 : eB > 0 ? base + h / 2 : lerp(dot[1], base + h / 2, eA);
    const faded = o.sum && r.dev > 0;
    items.push({ key: `${id}-t${r.index}`, pos: [cx, cy, 0], size: [w, h, 0.1], color: signColor(r.dev), opacity: tilesOn * (faded ? 0.35 : 1), tags: ['kafelek'] });
    labels.push({ key: `rank${r.index}`, pos: [slotX(s), base + 0.5, 0.2], text: signed(r), style: 'value', anchor: 'center', opacity: labelsOn, tags: ['kafelek'] });
    labels.push({ key: `dist${r.index}`, pos: [slotX(s), band.y0 + 0.2, 0], text: fmtFixed(r.dist, 1), style: 'muted', anchor: 'center', opacity: labelsOn, tags: ['kafelek'] });
  });
  const negatives = sorted.filter((r) => r.dev < 0).map((r) => fmtNum(r.rank, 0));
  const wMinus = sorted.filter((r) => r.dev < 0).reduce((a, r) => a + r.rank, 0);
  const title = o.sets ? `układy z sumą rang ujemnych ≤ ${fmtNum(wMinusLimit, 0)}:` : o.sum ? `suma rang ujemnych = ${negatives.join(' + ')} = ${fmtNum(wMinus, 0)}` : o.ranks || t !== undefined ? 'rangi ze znakiem' : 'wcześniejsze wyniki (inne pytanie)';
  const compareOn = o.ranks || t !== undefined ? (t === undefined ? 0 : 1 - phase(t, 0, 0.15)) : 1;
  const setsText = smallArrangements(n, wMinusLimit).map(fmtSet).join('   ');
  labels.push(
    { key: 'tytul', pos: [band.x0, band.y1 - 0.4, 0], text: title, style: 'title', anchor: 'left', keepLit: true },
    { key: 'uklady', pos: [band.x0, band.y0 + 2.1, 0], text: setsText, style: 'normal', anchor: 'left', opacity: o.sets ? 1 : 0, tags: ['uklady'] },
    { key: 'znaki', pos: [band.x0, band.y0 + 2.0, 0], text: o.compare?.sign ?? '', style: 'normal', color: 'neutral', anchor: 'left', opacity: compareOn },
    { key: 'student', pos: [band.x0, band.y0 + 1.3, 0], text: o.compare?.t ?? '', style: 'normal', color: 'neutral', anchor: 'left', opacity: compareOn },
  );
  return [
    { kind: 'blocks', id: `${id}-tiles`, shape: 'box', items },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}
