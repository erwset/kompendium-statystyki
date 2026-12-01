/**
 * Lekcja 8.G4 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP+    — szereg 16 tygodni (kropki niebieskie, awaria w tygodniu 3 z podpisem), odcinki 120 par
 *             (niebieskie: późniejszy większy, pomarańczowe: późniejszy mniejszy), szara linia trendu z arkusza,
 *             prosta o nachyleniu Sena (accent),
 *   MIDDLE  — liczniki par i S; od kroku Sena wachlarz nachyleń (120 odcinków ze wspólnego początku) z medianą.
 * Pas BOTTOM (świat bez efektu, histogram tasowań) rysuje szablon. `chart` służy też pułapkom, zadaniom i piaskownicy.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import { bandFromPx, type Band, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { DIGITS_S, DIGITS_SLOPE, OUTAGE, pairsOf, senLine, sheetLine, type Data } from './model';

export interface ChartLine {
  key: string;
  slope: number;
  intercept: number;
  color: Color;
  opacity?: number;
  width?: number;
  dashed?: boolean;
  tags?: string[];
}

export interface ChartOptions {
  id: string;
  values: readonly number[];
  band: Band;
  domain: [number, number];
  yTitle: string;
  xTitle: string;
  /** Ile pierwszych par pokazać (kolejność: wcześniejszy rosnąco, potem późniejszy); false — bez par. */
  pairs?: { shown: number; fade?: boolean } | false;
  lines?: ChartLine[];
  note?: { index: number; text: string } | null;
  dot?: number;
}

const pairCache = new WeakMap<readonly number[], ReturnType<typeof pairsOf>>();
function pairsCached(xs: readonly number[]): ReturnType<typeof pairsOf> {
  let p = pairCache.get(xs);
  if (!p) {
    p = pairsOf(xs);
    pairCache.set(xs, p);
  }
  return p;
}

/** Wykres szeregu: oś czasu (punkty 1…n), oś wartości, kropki, opcjonalnie pary i proste. */
export function chart(o: ChartOptions): { actors: ActorSpec[]; x: (i: number) => number; y: (v: number) => number } {
  const n = o.values.length;
  const b = o.band;
  const x = linearScale([-0.5, n - 0.5], [b.x0, b.x1]);
  const y = linearScale(o.domain, [b.y0, b.y1]);
  const dot = o.dot ?? 0.2;
  const weekTicks = niceTicks(1, n, 5).filter((w) => w >= 1 && w <= n && Number.isInteger(w));
  if (!weekTicks.includes(1)) weekTicks.unshift(1);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${o.id}-xaxis`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: weekTicks.map((w) => ({ t: (w - 0.5) / n, label: fmtInt(w) })), title: o.xTitle },
    { kind: 'axis', id: `${o.id}-yaxis`, from: [b.x0 - 0.2, b.y0, 0], to: [b.x0 - 0.2, b.y1, 0], ticks: axisTicks(o.domain, 4, (v) => fmtNum(v, 2)), tickDir: [-1, 0, 0], title: o.yTitle },
  ];
  if (o.pairs) {
    const { shown, fade } = o.pairs;
    const series: LineSeries[] = pairsCached(o.values).map((p, k) => ({
      key: `p${p.i}-${p.j}`,
      points: [[x(p.i), y(o.values[p.i]), -0.02], [x(p.j), y(o.values[p.j]), -0.02]] as Vec3[],
      color: p.sign > 0 ? 'blue' : p.sign < 0 ? 'orange' : 'muted',
      width: p.sign < 0 ? 2 : 1,
      opacity: k < shown ? (p.sign > 0 ? 0.45 : 0.9) * (fade ? 0.35 : 1) : 0,
      tags: [p.sign > 0 ? 'pary-gora' : 'pary-dol'],
    }));
    actors.push({ kind: 'lines', id: `${o.id}-pairs`, series });
  }
  const items: BlockItem[] = o.values.map((v, i) => ({ key: `${o.id}-d${i}`, pos: [x(i), y(v), 0.02], size: dot, color: 'blue', tags: ['tydzien'], info: `${fmtInt(i + 1)}: ${fmtFixed(v, DIGITS_S)} s` }));
  actors.push({ kind: 'blocks', id: `${o.id}-dots`, shape: 'box', items });
  if (o.lines && o.lines.length > 0) {
    const series: LineSeries[] = o.lines.map((l) => ({
      key: l.key,
      points: [[x(0), y(l.intercept + l.slope), 0.01], [x(n - 1), y(l.intercept + l.slope * n), 0.01]] as Vec3[],
      color: l.color,
      width: l.width ?? 3,
      opacity: l.opacity ?? 1,
      ...(l.dashed ? { dashed: true } : {}),
      ...(l.tags ? { tags: l.tags } : {}),
    }));
    actors.push({ kind: 'lines', id: `${o.id}-lines`, series });
  }
  const labels: LabelItem[] = o.note ? [{ key: 'note', pos: [x(o.note.index) + 0.3, y(o.values[o.note.index]), 0], text: o.note.text, style: 'muted', anchor: 'left' }] : [];
  actors.push({ kind: 'labels', id: `${o.id}-labels`, items: labels });
  return { actors, x, y };
}

/** Dziedzina osi wartości: od min do max szeregu (i prostych) z marginesem, zaokrąglona do 0,1. */
export function domainOf(values: readonly number[], extra: number[] = []): [number, number] {
  const all = [...values, ...extra];
  const lo = Math.floor((Math.min(...all) - 0.05) * 10) / 10;
  const hi = Math.ceil((Math.max(...all) + 0.05) * 10) / 10;
  return [lo, Math.max(hi, lo + 0.2)];
}

/** Wartości prostej na brzegach szeregu (do dziedziny osi). */
export const lineEnds = (l: { slope: number; intercept: number }, n: number): number[] => [l.intercept + l.slope, l.intercept + l.slope * n];

// ───────────────────────────── scena kroków ─────────────────────────────

const pt = (xPx: number, yPx: number): Vec3 => {
  const b = bandFromPx(xPx, xPx, yPx, yPx);
  return [b.x0, b.y0, 0];
};

/** Wykres główny: lewa kolumna od ok. 52 px (nad osią wartości jej tytuł) do 200 px (oś czasu), oś wartości 100 px od lewej. */
export const CHART: Band = bandFromPx(100, 366, 52, 200);
export const DOMAIN: [number, number] = [3.0, 6.6];
const FAN = { x0: 205, len: 105, y: 300, half: 32, clip: 0.3 };

export interface KeyOptions {
  /** Ile par pokazać (animacja kroku „pary”); domyślnie wszystkie po kroku „pary”. */
  shown?: number;
}

interface Derived {
  pairs: ReturnType<typeof pairsOf>;
  sen: ReturnType<typeof senLine>;
  all: ReturnType<typeof sheetLine>;
  no3: ReturnType<typeof sheetLine>;
}
const derived = new WeakMap<readonly number[], Derived>();
/** Pary, nachylenie Sena i proste z arkusza liczone raz na zestaw danych (klatki animacji). */
function derive(xs: readonly number[]): Derived {
  let d = derived.get(xs);
  if (!d) {
    d = { pairs: pairsOf(xs), sen: senLine(xs), all: sheetLine(xs), no3: sheetLine(xs, OUTAGE) };
    derived.set(xs, d);
  }
  return d;
}

/** Aktorzy sceny autora dla stanu karty. */
export function keyImage(c: CardCtx<Data>, o: KeyOptions = {}): ActorSpec[] {
  const xs = c.data.x;
  const { pairs, sen, all, no3 } = derive(xs);
  const shown = o.shown ?? (c.reached('pary') ? pairs.length : 0);
  const sheet = c.env.params.bez3 === true ? no3 : all;
  const late = c.reached('efekt');
  const g = chart({
    id: 'tyg',
    values: xs,
    band: CHART,
    domain: DOMAIN,
    yTitle: 'mediana ładowania (s)',
    xTitle: 'tydzień',
    pairs: { shown, fade: late },
    lines: [
      { key: 'arkusz', ...sheet, color: 'neutral', width: 2, opacity: c.index === 1 || late ? 1 : 0, tags: ['arkusz'] },
      { key: 'sen', ...sen, color: 'accent', width: 5, opacity: late ? 1 : 0, tags: ['sen'] },
    ],
    note: { index: OUTAGE, text: 'awaria serwera' },
  });
  let up = 0;
  let down = 0;
  pairs.forEach((p, k) => {
    if (k < shown) {
      if (p.sign > 0) up++;
      else if (p.sign < 0) down++;
    }
  });
  const counters: LabelItem[] = [
    { key: 'up', pos: pt(14, 272), text: `w górę: ${fmtInt(up)}`, style: 'value', color: 'blue', anchor: 'left', opacity: shown > 0 ? 1 : 0, tags: ['pary-gora'] },
    { key: 'down', pos: pt(14, 296), text: `w dół: ${fmtInt(down)}`, style: 'value', color: 'orange', anchor: 'left', opacity: shown > 0 ? 1 : 0, tags: ['pary-dol'] },
    { key: 'S', pos: pt(14, 320), text: `S = ${fmtInt(up)} − ${fmtInt(down)} = ${fmtInt(up - down)}`, style: 'value', anchor: 'left', opacity: c.reached('miara') ? 1 : 0, tags: ['S'] },
  ];
  // wachlarz nachyleń: odcinki ze wspólnego początku, nachylenie → wychylenie (ucięte na ±FAN.clip s/tydz.)
  const o0 = pt(FAN.x0, FAN.y);
  const unit = pt(FAN.x0 + FAN.len, FAN.y - FAN.half);
  const L = unit[0] - o0[0];
  const H = unit[1] - o0[1];
  const end = (s: number): Vec3 => {
    const k = Math.min(1, FAN.clip / Math.max(Math.abs(s), 1e-12));
    return [o0[0] + L * k, o0[1] + (H * s * k) / FAN.clip, 0];
  };
  const fan: LineSeries[] = pairs.map((p) => ({ key: `f${p.i}-${p.j}`, points: [[o0[0], o0[1], 0], end(p.slope)], color: p.sign > 0 ? 'blue' : p.sign < 0 ? 'orange' : 'muted', width: 1, opacity: late ? 0.5 : 0, tags: ['wachlarz'] }));
  fan.push({ key: 'mediana', points: [[o0[0], o0[1], 0.01], end(sen.slope)], color: 'accent', width: 4, opacity: late ? 1 : 0, tags: ['sen'] });
  const fanLabel: LabelItem = { key: 'sen', pos: [end(sen.slope)[0] + 0.15, end(sen.slope)[1], 0], text: fmtFixed(sen.slope, DIGITS_SLOPE), style: 'value', color: 'accent', anchor: 'left', opacity: late ? 1 : 0, tags: ['sen'] };
  return [...g.actors, { kind: 'lines', id: 'wachlarz', series: fan }, { kind: 'labels', id: 'liczniki', items: [...counters, fanLabel] }];
}
