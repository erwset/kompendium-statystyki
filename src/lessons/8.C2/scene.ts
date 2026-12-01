/**
 * Lekcja 8.C2 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — gracze przed (niebieski) i po (pomarańczowy) połączeni nitkami (`ink` poprawa, `accent` pogorszenie);
 *            nitka gracza 9 długa, w kolorze akcentu,
 *   MIDDLE — różnice po − przed jako szare klocki na osi z przerwą (żeby +5,7 ms nie spłaszczyło reszty);
 *            od kroku „rangi” te same klocki ustawiają się w szereg według odległości od zera i stają się
 *            kafelkami rang (dodatnie `accent`, ujemne `ink`), nad kafelkiem ranga, pod nim odległość.
 * Pas BOTTOM (rozkład sumy rang bez efektu) rysuje szablon. Ids aktorów i klucze stałe między krokami.
 */
import { ease, lerp, lerp3, phase } from '../../engine/anim';
import { fmtFixed, fmtNum } from '../../engine/format';
import { BANDS, dotRows, type Band } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BUILDS, byRank, rankRows } from './model';

export const threadColor = (d: number): Color => (d < 0 ? 'ink' : d > 0 ? 'accent' : 'neutral');

/** Rzędy przed / po z nitkami łączącymi klocki tego samego gracza; `note` — podpis nad pasem (prawa strona). */
export function topBand(before: readonly number[], after: readonly number[], o: { band?: Band; domain: [number, number]; id?: string; note?: string; noteOn?: boolean; threads?: number }): ActorSpec[] {
  const id = o.id ?? 'gracze';
  const band = o.band ?? BANDS.top;
  const rows = dotRows({
    id,
    groups: [
      { values: before, color: 'blue', name: `przed (build ${BUILDS[0]})` },
      { values: after, color: 'orange', name: `po (build ${BUILDS[1]})` },
    ],
    domain: o.domain,
    band,
    axisTitle: 'średni czas klatki gracza (ms)',
  });
  const y0 = rows.rowBase[0] - 0.04;
  const y1 = rows.rowTop[1] + 0.04;
  const series: LineSeries[] = before.map((b, i) => ({
    key: `n${i}`,
    points: [[rows.x(b), y0, 0.03], [rows.x(after[i]), y1, 0.03]],
    color: threadColor(after[i] - b),
    width: after[i] - b > 1 ? 3 : 2,
    opacity: o.threads ?? 1,
    tags: ['nitki'],
  }));
  const labels: LabelItem[] = o.note ? [{ key: 'note', pos: [band.x1, band.y1 + 0.2, 0], text: o.note, style: 'normal', color: 'accent', anchor: 'right', opacity: o.noteOn === false ? 0 : 1, tags: ['efekt'] }] : [];
  return [...rows.actors, { kind: 'lines', id: `${id}-nitki`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

// ───────────────────────────── oś różnic z przerwą ─────────────────────────────

export interface AxisLayout {
  x: (v: number) => number;
  ticks: AxisTick[];
  /** Środek przerwy osi (null bez przerwy). */
  breakX: number | null;
}

const LEFT_FRAC = 0.74;
const GAP_END = 0.82;

/**
 * Oś: lewy odcinek `core` (kreski co 1 ms), a gdy największa wartość `big` wychodzi poza niego — przerwa
 * i prawy odcinek od pełnego ms poniżej `big` do pełnego ms nad nim. Wartości z przerwy (np. średnia) leżą w przerwie.
 */
export function axisLayout(core: [number, number], big: number | null, x0: number, x1: number): AxisLayout {
  const W = x1 - x0;
  const brk = big !== null && big > core[1] + 0.5;
  const leftW = brk ? W * LEFT_FRAC : W;
  const [lo, hi] = core;
  const rLo = brk ? Math.floor(big!) : 0;
  const rHi = rLo + 1;
  const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
  const x = (v: number): number => {
    if (!brk || v <= hi) return x0 + ((clamp(v, lo, hi) - lo) / (hi - lo)) * leftW;
    if (v < rLo) return x0 + leftW + ((v - hi) / (rLo - hi)) * W * (GAP_END - LEFT_FRAC);
    return x0 + W * GAP_END + ((clamp(v, rLo, rHi) - rLo) / (rHi - rLo)) * W * (1 - GAP_END);
  };
  const step = Math.max(1, Math.ceil((hi - lo) / 7));
  const ticks: AxisTick[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push({ t: (x(v) - x0) / W, label: fmtNum(v, 0) });
  if (brk) for (const v of [rLo, rHi]) ticks.push({ t: (x(v) - x0) / W, label: fmtNum(v, 0) });
  return { x, ticks, breakX: brk ? x0 + W * ((LEFT_FRAC + GAP_END) / 2) : null };
}

export interface MiddleOptions {
  band?: Band;
  id?: string;
  /** Lewy odcinek osi i wartość, wokół której jest prawy odcinek (null — bez przerwy). */
  core: [number, number];
  big: number | null;
  /** 0 = klocki na osi różnic, 1 = kafelki rang w szeregu; ułamek — animacja przejścia. */
  ranked: number;
  /** Przygaś kafelki ujemne (krok sumy rang dodatnich). */
  plusOnly?: boolean;
  title: string;
  /** Szary odczyt testu, który tu nie pasuje (krok 1). */
  grey?: string;
  /** Znaczniki na osi różnic: pseudomediana (`accent`) i średnia (przerywana). */
  marks?: { pseudo: number; mean: number };
  /** Podpis po prawej stronie tytułu (np. wartości znaczników). */
  summary?: string;
}

const DOT = 0.26;
const PITCH = 0.28;

/** Pas środkowy: klocki różnic na osi ↔ kafelki rang ze znakiem (stałe klucze `<id>-<para>`). */
export function middleBand(diffs: readonly number[], o: MiddleOptions): ActorSpec[] {
  const band = o.band ?? BANDS.middle;
  const id = o.id ?? 'roznice';
  const ax0 = band.x0 + 0.4;
  const lay = axisLayout(o.core, o.big, ax0, band.x1 - 0.2);
  const axisY = band.y0 + 1.15;
  const t = o.ranked;
  const move = ease(phase(t, 0, 0.8));
  const tileOn = phase(t, 0.75, 1);
  const axisOn = 1 - phase(t, 0, 0.3);
  // klocki na osi: kolumny co PITCH, piętra przy bliskich wartościach
  const cols = diffs.map((d) => Math.round((lay.x(d) - ax0) / PITCH));
  const counts = new Map<number, number>();
  for (const c of cols) counts.set(c, (counts.get(c) ?? 0) + 1);
  const tallest = Math.max(1, ...counts.values());
  const rise = Math.min(DOT + 0.03, (band.y1 - 0.75 - axisY) / tallest);
  const dot = Math.min(DOT, rise / 1.04);
  const level = new Map<number, number>();
  const dotPos: Vec3[] = diffs.map((d, i) => {
    const l = level.get(cols[i]) ?? 0;
    level.set(cols[i], l + 1);
    return [lay.x(d), axisY + 0.04 + dot / 2 + l * rise, 0];
  });
  // kafelki: szereg według rangi
  const rows = byRank(rankRows(diffs));
  const n = Math.max(1, rows.length);
  const pitch = (band.x1 - band.x0 - 0.8) / Math.max(1, n - 1);
  const tw = Math.min(0.8, pitch * 0.82);
  const th = 0.55;
  const slot = new Map<number, { x: number; rank: number; dist: number }>();
  rows.forEach((r, s) => slot.set(r.index, { x: band.x0 + 0.4 + s * pitch, rank: r.rank, dist: r.dist }));
  const tileY = band.y0 + 1.25;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  diffs.forEach((d, i) => {
    const sl = slot.get(i);
    const end: Vec3 = sl ? [sl.x, tileY, 0] : dotPos[i];
    const pos = lerp3(dotPos[i], end, move);
    const size: Vec3 = sl ? [lerp(dot, tw, move), lerp(dot, th, move), 0.1] : [dot, dot, 0.1];
    const color: Color = t < 0.5 || !sl ? 'neutral' : d > 0 ? 'accent' : 'ink';
    const dim = o.plusOnly && d < 0 ? 0.35 : 1;
    items.push({ key: `${id}-${i}`, pos, size, color, opacity: sl ? dim : 1 - tileOn, tags: [d > 0 ? 'plus' : 'minus', 'kafelek'] });
    if (sl) {
      labels.push({ key: `r${i}`, pos: [sl.x, band.y0 + 1.9, 0.2], text: fmtNum(sl.rank, 1), style: 'normal', color: d > 0 ? 'accent' : 'ink', anchor: 'center', opacity: tileOn * dim, tags: [d > 0 ? 'plus' : 'minus'] });
      labels.push({ key: `d${i}`, pos: [sl.x, band.y0 + 0.62, 0], text: fmtFixed(sl.dist, 1), style: 'muted', anchor: 'center', opacity: tileOn });
    }
  });
  const series: LineSeries[] = [{ key: 'zero', points: [[lay.x(0), axisY, 0.04], [lay.x(0), axisY + 0.95, 0.04]], color: 'ink', width: 2, dashed: true, opacity: axisOn, tags: ['zero'] }];
  const bx = lay.breakX ?? ax0;
  for (const k of [0, 1]) {
    const x = bx + (k - 0.5) * 0.2;
    series.push({ key: `przerwa${k}`, points: [[x - 0.07, axisY - 0.18, 0.05], [x + 0.07, axisY + 0.18, 0.05]], color: 'ink', width: 3, opacity: lay.breakX === null ? 0 : axisOn });
  }
  const m = o.marks;
  series.push(
    { key: 'pseudo', points: [[lay.x(m?.pseudo ?? 0), axisY - 0.05, 0.06], [lay.x(m?.pseudo ?? 0), axisY + 1.0, 0.06]], color: 'accent', width: 3, opacity: m ? axisOn : 0, tags: ['efekt'] },
    { key: 'mean', points: [[lay.x(m?.mean ?? 0), axisY - 0.05, 0.06], [lay.x(m?.mean ?? 0), axisY + 1.0, 0.06]], color: 'muted', width: 3, dashed: true, opacity: m ? axisOn : 0, tags: ['srednia'] },
  );
  labels.push({ key: 'tytul', pos: [band.x0, band.y1 - 0.3, 0], text: o.title, style: 'title', anchor: 'left', keepLit: true });
  if (o.grey) labels.push({ key: 'szary', pos: [band.x0, band.y0 + 2.2, 0], text: o.grey, style: 'normal', color: 'neutral', anchor: 'left', opacity: axisOn });
  if (o.summary) labels.push({ key: 'suma', pos: [band.x1, band.y1 - 0.3, 0], text: o.summary, style: 'normal', color: 'accent', anchor: 'right', tags: ['efekt'] });
  return [
    { kind: 'blocks', id: `${id}-blocks`, shape: 'box', items },
    { kind: 'axis', id: `${id}-axis`, from: [ax0, axisY, 0], to: [band.x1 - 0.2, axisY, 0], ticks: lay.ticks, opacity: axisOn },
    { kind: 'lines', id: `${id}-marks`, series },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}
