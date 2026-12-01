/**
 * Lekcja 8.I1 — kluczowy obraz karty: linie życia (pas TOP), krzywa przetrwania (pas MIDDLE),
 * a do kroku „świat bez efektu” — tabela rachunku i trzy sposoby liczenia (pas BOTTOM, który potem bierze szablon).
 * Sceny piaskownicy, pułapek i zadań: lifeScene / curveScene na własnym kadrze (flatCamera).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { BANDS, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { kaplanMeier } from '../../stats/survival';
import { DAY, DAYS12, E12, T12, atRiskAt, kmTable, naiveDropped, naiveLost, stepPoints, type Survival } from './model';

const TOP = BANDS.top;
const MID = BANDS.middle;
const BOT = BANDS.bottom;
export const S12: Survival = { times: [...T12], events: [...E12] };
export const ROWS12 = kmTable(S12);
export const NAIVE_LOST12 = naiveLost(S12);
export const NAIVE_DROP12 = naiveDropped(S12);
export const KM7_12 = ROWS12.filter((r) => r.time <= DAY).at(-1)!.survival;

/** Geometria wykresu: linie życia w `life`, krzywa w `curve`, wspólna skala dni. */
export interface Frame {
  life: Band;
  curve: Band;
  maxDay: number;
  x: (day: number) => number;
  axisY: number;
  yS: (s: number) => number;
}

export function frameOf(life: Band, curve: Band, maxDay: number): Frame {
  const x0 = life.x0 + 0.9;
  const x1 = life.x1 - 0.25;
  const y0 = curve.y0 + 0.25;
  const y1 = curve.y1 - 0.25;
  return { life, curve, maxDay, x: (d) => x0 + (Math.min(d, maxDay) / maxDay) * (x1 - x0), axisY: life.y0 + 0.9, yS: (s) => y0 + s * (y1 - y0) };
}

/** Pasy scen bez nakładki (piaskownica, pułapki, zadania) dla kamery flatCamera(20, 14). */
export const SOLO_LIFE: Band = { x0: -9.4, x1: 9.6, y0: 0.4, y1: 6.2 };
export const SOLO_CURVE: Band = { x0: -9.4, x1: 9.6, y0: -5.9, y1: -1.0 };

export const CARD_FRAME_12 = frameOf(TOP, MID, DAYS12);
export const CARD_FRAME_30 = frameOf(TOP, MID, 30);

const order = (s: Survival): number[] => s.times.map((_, i) => i).sort((a, b) => s.times[a] - s.times[b] || s.events[b] - s.events[a] || a - b);

/** Linie życia: od dnia 0 do końca obserwacji; pomarańczowa kulka = odszedł, niebieska kreska = urwany. */
export function lifelines(f: Frame, s: Survival, opts: { curtain?: number | null; fade?: (i: number) => number } = {}): ActorSpec[] {
  const idx = order(s);
  const n = idx.length;
  const top = f.life.y1 - 0.15;
  const bottom = f.axisY + 0.3;
  const pitch = (top - bottom) / Math.max(1, n);
  const dense = n > 40;
  const series: LineSeries[] = [];
  const items: BlockItem[] = [];
  idx.forEach((i, r) => {
    const y = top - (r + 0.5) * pitch;
    const t = s.times[i];
    const risk = opts.curtain === null || opts.curtain === undefined || t >= opts.curtain - 1e-9;
    const op = (risk ? 1 : 0.25) * (opts.fade ? opts.fade(i) : 1);
    series.push({ key: `g${i}`, points: [[f.x(0), y, 0], [f.x(t), y, 0]], color: 'blue', width: dense ? 1 : 2, opacity: dense ? 0.55 * op : op, tags: ['gracz'] });
    if (s.events[i] === 1) {
      items.push({ key: `o${i}`, pos: [f.x(t), y, 0.05], size: dense ? [0.07, Math.max(0.02, pitch), 0.02] : 0.2, color: 'orange', opacity: op, tags: ['odejscie'] });
    } else if (!dense) {
      series.push({ key: `c${i}`, points: [[f.x(t), y - 0.13, 0.05], [f.x(t), y + 0.13, 0.05]], color: 'blue', width: 3, opacity: op, tags: ['urwany'] });
    }
  });
  if (items.length === 0) items.push({ key: 'brak', pos: [f.x(0), bottom, 0], size: 0.01, color: 'orange', opacity: 0 });
  return [
    { kind: 'lines', id: 'linie', series },
    { kind: 'blocks', id: 'odejscia', shape: 'sphere', items },
    { kind: 'axis', id: 'os-dni', from: [f.x(0), f.axisY, 0], to: [f.x(f.maxDay), f.axisY, 0], ticks: axisTicks([0, f.maxDay], 6, (v) => fmtInt(v)), title: 'dni od pierwszej sesji' },
  ];
}

/** Krzywa przetrwania (schodki) z kreskami urwań; `clip` — dokąd ją już narysowano (kurtyna). */
export function curve(f: Frame, s: Survival, opts: { clip?: number; visible?: boolean; band?: boolean; ticks?: boolean; median?: number | null; mark?: number | null; truth?: (t: number) => number; ci?: 'log-log' | 'linear' } = {}): ActorSpec[] {
  const km = kaplanMeier(s.times, s.events, { ciMethod: opts.ci ?? 'log-log' });
  // Krzywą i pas rysujemy tylko do najdłuższej obserwacji — dalej krzywa jest nieokreślona (0 narażonych).
  const lastObs = s.times.reduce((m, t) => Math.max(m, t), 0);
  const clip = Math.min(opts.clip ?? f.maxDay, lastObs);
  const vis = opts.visible ?? true;
  const pts = stepPoints(km.rows, f.maxDay, clip).map(([d, v]) => [f.x(d), f.yS(v), 0.02] as Vec3);
  const series: LineSeries[] = [
    { key: 'km', points: pts, color: 'blue', width: 3, opacity: vis ? 1 : 0, tags: ['krzywa'] },
    { key: 'polowa', points: [[f.x(0), f.yS(0.5), 0], [f.x(f.maxDay), f.yS(0.5), 0]], color: 'muted', width: 1, dashed: true },
  ];
  if (opts.ticks) {
    s.times.forEach((t, i) => {
      if (s.events[i] !== 0) return;
      const y = f.yS(km.survivalAt(t));
      series.push({ key: `kc${i}`, points: [[f.x(t), y - 0.12, 0.03], [f.x(t), y + 0.12, 0.03]], color: 'blue', width: 2, opacity: vis && t <= clip + 1e-9 ? 1 : 0 });
    });
  }
  const med = opts.median ?? null;
  series.push({ key: 'mediana', points: [[f.x(med ?? 0), f.yS(0), 0.03], [f.x(med ?? 0), f.yS(0.5), 0.03]], color: 'accent', width: 2, dashed: true, opacity: med === null ? 0 : 1, tags: ['mediana'] });
  const mark = opts.mark ?? null;
  series.push({ key: 'dzien', points: [[f.x(mark ?? 0), f.yS(0), -0.01], [f.x(mark ?? 0), f.life.y1, -0.01]], color: 'muted', width: 2, dashed: true, opacity: mark === null ? 0 : 1, tags: ['dzien7'] });
  if (opts.truth) {
    const tr = opts.truth;
    series.push({ key: 'prawda', points: Array.from({ length: 61 }, (_, k) => [f.x((k / 60) * f.maxDay), f.yS(tr((k / 60) * f.maxDay)), 0.01] as Vec3), color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
  }
  const labels: LabelItem[] = [
    { key: 'jeden', pos: [f.x(0) - 0.15, f.yS(1), 0], text: '1', style: 'muted', anchor: 'right' },
    { key: 'pol', pos: [f.x(0) - 0.15, f.yS(0.5), 0], text: fmtFixed(0.5, 1), style: 'muted', anchor: 'right' },
    { key: 'zero', pos: [f.x(0) - 0.15, f.yS(0), 0], text: '0', style: 'muted', anchor: 'right' },
    { key: 'tytul', pos: [f.x(f.maxDay), f.yS(1), 0], text: 'odsetek przetrwałych', style: 'muted', anchor: 'right', keepLit: true },
  ];
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'krzywa', series },
    { kind: 'labels', id: 'krzywa-podpisy', items: labels },
  ];
  if (opts.band) {
    const items: BlockItem[] = [];
    km.rows.forEach((r, k) => {
      if (r.time > f.maxDay || !(r.lower >= 0) || !(r.upper >= 0)) return;
      const end = Math.min(f.maxDay, lastObs, k + 1 < km.rows.length ? km.rows[k + 1].time : f.maxDay);
      const w = Math.max(0.001, f.x(end) - f.x(r.time));
      const h = Math.max(0.001, f.yS(r.upper) - f.yS(r.lower));
      items.push({ key: `p${k}`, pos: [(f.x(end) + f.x(r.time)) / 2, f.yS(r.lower) + h / 2, -0.02], size: [w, h, 0.01], color: 'blueSoft', opacity: 0.6, tags: ['pas'] });
    });
    if (items.length === 0) items.push({ key: 'p0', pos: [f.x(0), f.yS(1), -0.02], size: 0.001, color: 'blueSoft', opacity: 0 });
    actors.push({ kind: 'blocks', id: 'pas', shape: 'box', items });
  }
  return actors;
}

/** Kurtyna na dniu `day` i licznik narażonych (ten sam aktor zawsze — w krokach bez kurtyny przezroczysty). */
export function curtain(f: Frame, s: Survival, day: number | null): ActorSpec[] {
  const d = day ?? 0;
  const h = f.life.y1 - f.curve.y0;
  return [
    { kind: 'plane', id: 'kurtyna', center: [f.x(d), (f.life.y1 + f.curve.y0) / 2, -0.05], size: [0.14, h], normal: 'z', color: 'accent', opacity: day === null ? 0 : 0.35, tags: ['kurtyna'] },
    { kind: 'labels', id: 'licznik', items: [{ key: 'n', pos: [f.life.x0, f.life.y1 + 0.38, 0], text: `narażonych: ${fmtInt(atRiskAt(s, d))}`, style: 'value', color: 'accent', anchor: 'left', opacity: day === null ? 0 : 1, tags: ['narazeni'] }] },
  ];
}

// ───────────────────────────── pas BOTTOM do kroku „świat bez efektu” ─────────────────────────────

const COLS = [0.8, 3.2, 5.7, 8.0, 10.3, 12.6];
const RIGHT = 14.0;
const rowY = (k: number): number => BOT.y1 - 0.45 - k * 0.85;

/** Tabela rachunku 12 graczy (wiersze do dnia `upTo`) i trzy sposoby liczenia dnia 7 (pierwsze `ways`). */
export function table12(upTo: number | null, ways: number, sheetLost: number): ActorSpec[] {
  const head = ['dzień', 'narażeni', 'odeszli', 'urwani', 'szansa', 'odsetek'];
  const shown = upTo === null ? 0 : ROWS12.filter((r) => r.time <= upTo + 1e-9).length;
  const items: LabelItem[] = head.map((h, j) => ({ key: `h${j}`, pos: [BOT.x0 + COLS[j], rowY(0), 0], text: h, style: 'title', anchor: 'center', opacity: upTo === null ? 0 : 1, keepLit: true }));
  ROWS12.forEach((r, k) => {
    const cells = [fmtInt(r.time), fmtInt(r.atRisk), fmtInt(r.events), fmtInt(r.censoredAfter), fmtFixed(1 - r.events / r.atRisk, 3), fmtFixed(r.survival, 3)];
    cells.forEach((text, j) => items.push({ key: `r${k}c${j}`, pos: [BOT.x0 + COLS[j], rowY(k + 1), 0], text, style: k === shown - 1 ? 'value' : 'normal', color: j === 5 ? 'blue' : undefined, anchor: 'center', opacity: k < shown ? 1 : 0, tags: ['wiersz'] }));
  });
  items.push({ key: 'uwaga', pos: [BOT.x0, rowY(7) - 0.2, 0], text: 'urwani: do następnego dnia z odejściem', style: 'muted', anchor: 'left', opacity: upTo === null ? 0 : 1 });
  const lines = [
    `urwany = odszedł: ${fmtInt(NAIVE_LOST12.alive)} / ${fmtInt(NAIVE_LOST12.n)} = ${fmtPct(NAIVE_LOST12.value)}`,
    `wyrzuć urwanych: ${fmtInt(NAIVE_DROP12.alive)} / ${fmtInt(NAIVE_DROP12.kept)} = ${fmtPct(NAIVE_DROP12.value)}`,
    `Kaplan–Meier: ${fmtPct(KM7_12, 1)}`,
  ];
  items.push({ key: 'w-tytul', pos: [BOT.x0 + RIGHT, rowY(0), 0], text: `12 graczy, dzień ${DAY}:`, style: 'title', anchor: 'left', keepLit: true });
  lines.forEach((text, k) => items.push({ key: `w${k}`, pos: [BOT.x0 + RIGHT, rowY(k + 1), 0], text, style: k === 2 ? 'normal' : 'muted', color: k === 2 ? 'blue' : undefined, anchor: 'left', opacity: k < ways ? 1 : 0 }));
  items.push({ key: 'arkusz', pos: [BOT.x0 + RIGHT, rowY(5), 0], text: `arkusz kohorty: ${fmtPct(sheetLost)}`, style: 'muted', anchor: 'left' });
  return [{ kind: 'labels', id: 'tabela', items }];
}

export interface CohortRow {
  day: number;
  survival: number;
  lower: number;
  upper: number;
  atRisk: number;
}

/** Tabela kohorty: odsetek, przedział i narażeni w dniach 7–28 oraz dwa arkusze obok Kaplana–Meiera. */
export function tableCohort(rows: CohortRow[], lost: number, dropped: number, km7: number, n: number): ActorSpec[] {
  const head = ['dzień', 'odsetek', 'przedział 95%', 'narażeni'];
  const cols = [0.8, 3.2, 6.6, 10.0];
  const items: LabelItem[] = head.map((h, j) => ({ key: `h${j}`, pos: [BOT.x0 + cols[j], rowY(0), 0], text: h, style: 'title', anchor: 'center', keepLit: true }));
  rows.forEach((r, k) => {
    const cells = [fmtInt(r.day), fmtPct(r.survival, 1), `${fmtPct(r.lower, 1)} – ${fmtPct(r.upper, 1)}`, fmtInt(r.atRisk)];
    cells.forEach((text, j) => items.push({ key: `r${k}c${j}`, pos: [BOT.x0 + cols[j], rowY(k + 1), 0], text, style: 'normal', color: j === 1 ? 'blue' : undefined, anchor: 'center', tags: ['wiersz'] }));
  });
  items.push({ key: 'w-tytul', pos: [BOT.x0 + RIGHT, rowY(0), 0], text: `${fmtInt(n)} graczy, dzień ${DAY}:`, style: 'title', anchor: 'left', keepLit: true });
  const lines: Array<[string, boolean]> = [
    [`urwany = odszedł: ${fmtPct(lost, 1)}`, false],
    [`wyrzuć urwanych: ${fmtPct(dropped, 1)}`, false],
    [`Kaplan–Meier: ${fmtPct(km7, 1)}`, true],
  ];
  lines.forEach(([text, km], k) => items.push({ key: `w${k}`, pos: [BOT.x0 + RIGHT, rowY(k + 1), 0], text, style: km ? 'normal' : 'muted', color: km ? 'blue' : undefined, anchor: 'left' }));
  return [{ kind: 'labels', id: 'tabela', items }];
}
