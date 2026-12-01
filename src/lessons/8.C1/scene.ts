/**
 * Lekcja 8.C1 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — rzędy graczy przed (niebieski) i po (pomarańczowy) połączone nitkami (`ink` poprawa, `accent` pogorszenie);
 *            w kroku założeń przełącznik zamienia je na wykres kwantyl–kwantyl różnic,
 *   MIDDLE — klocki różnic na osi −2,5…+1 ms: kreska 0 (`ink`), średnia (`accent`), wąs ± błąd standardowy,
 *            pasek przedziału (`accent`, półprzezroczysty).
 * Pas BOTTOM (świat bez efektu) rysuje szablon.
 */
import { lerp3 } from '../../engine/anim';
import { fmtFixed, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { BANDS, dotRows, valueAxis, type Band } from '../../engine/testCard';
import { normalQuantile } from '../../stats/dist';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BUILDS, blomPositions, meanOf, sdOf } from './model';

export const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;

export const threadColor = (d: number): Color => (d < 0 ? 'ink' : d > 0 ? 'accent' : 'neutral');

export interface TopBand {
  actors: ActorSpec[];
  /** Środek nitki każdego gracza (start klocka różnicy w animacji). */
  mids: Vec3[];
}

/** Rzędy przed / po z nitkami łączącymi klocki tego samego gracza. */
export function topBand(before: readonly number[], after: readonly number[], o: { band?: Band; domain: [number, number]; id?: string; names?: [string, string] }): TopBand {
  const id = o.id ?? 'gracze';
  const band = o.band ?? BANDS.top;
  const rows = dotRows({
    id,
    groups: [
      { values: before, color: 'blue', name: o.names?.[0] ?? `przed (build ${BUILDS[0]})` },
      { values: after, color: 'orange', name: o.names?.[1] ?? `po (build ${BUILDS[1]})` },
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
    width: 2,
    tags: ['nitki'],
  }));
  const mids: Vec3[] = before.map((b, i) => [(rows.x(b) + rows.x(after[i])) / 2, (y0 + y1) / 2, 0.05]);
  const label: LabelItem = { key: 'means', pos: [band.x1, band.y1 + 0.2, 0], text: `średnie ${fmtNum(meanOf(before), 1)} → ${fmtNum(meanOf(after), 1)} ms`, style: 'value', anchor: 'right', tags: ['srednie'] };
  return { actors: [...rows.actors, { kind: 'lines', id: `${id}-nitki`, series }, { kind: 'labels', id: `${id}-labels`, items: [label] }], mids };
}

export interface StripOptions {
  band?: Band;
  domain: [number, number];
  id?: string;
  /** Krycie całego pasa (0 przed krokiem różnic). */
  show: number;
  /** Krycie znacznika średniej, wąsa ± błąd standardowy i paska przedziału. */
  mean: number;
  se: number;
  ci: number;
  /** Przedział (dolny, górny), gdy ma być rysowany. */
  interval?: [number, number];
  /** Położenia startowe klocków i postęp lotu (animacja „nitki zsuwają się”). */
  from?: Vec3[];
  fly?: number;
  summary: string;
}

/** Klocki różnic w pasie (stos przy bliskich wartościach), kreska 0, średnia, wąs, pasek przedziału, podpisy. */
export function diffStrip(diffs: readonly number[], o: StripOptions): ActorSpec[] {
  const id = o.id ?? 'roznice';
  const band = o.band ?? BANDS.middle;
  const axisY = band.y0 + 1.15; // podpisy kresek muszą zmieścić się nad nazwą świata bez efektu (pas BOTTOM)
  // oś wcięta z lewej: podpis skrajnej kreski („−2,5”) nie może wyjść poza kadr
  const ax0 = band.x0 + 0.7;
  const x = linearScale(o.domain, [ax0, band.x1]);
  const pitch = 0.28;
  const room = Math.max(0.3, band.y1 - axisY - 1.6);
  const cols = diffs.map((d) => Math.round((x(d) - ax0) / pitch));
  const counts = new Map<number, number>();
  for (const c of cols) counts.set(c, (counts.get(c) ?? 0) + 1);
  const tallest = Math.max(1, ...counts.values());
  const rise = Math.min(pitch, room / tallest);
  const size = Math.min(0.26, rise / 1.04);
  const rank = new Map<number, number>();
  const fly = o.fly ?? 1;
  const items: BlockItem[] = diffs.map((d, i) => {
    const r = rank.get(cols[i]) ?? 0;
    rank.set(cols[i], r + 1);
    const end: Vec3 = [x(d), axisY + 0.04 + size / 2 + r * rise, 0];
    const pos = o.from ? lerp3(o.from[i], end, fly) : end;
    return { key: `${id}-${i}`, pos, size, color: 'neutral', opacity: o.show, tags: ['roznice'] };
  });
  const m = meanOf(diffs);
  const s = sdOf(diffs, 1) / Math.sqrt(diffs.length);
  const top = axisY + 0.1 + tallest * rise;
  const wy = top + 0.25;
  const clampX = (v: number): number => Math.min(band.x1, Math.max(ax0, x(v)));
  const series: LineSeries[] = [
    { key: 'zero', points: [[x(0), axisY, 0.04], [x(0), wy + 0.35, 0.04]], color: 'ink', width: 2, opacity: o.show, tags: ['zero'] },
    { key: 'mean', points: [[clampX(m), axisY, 0.06], [clampX(m), wy + 0.2, 0.06]], color: 'accent', width: 3, opacity: o.show * o.mean, tags: ['srednia'] },
    { key: 'se', points: [[clampX(m - s), wy, 0.07], [clampX(m + s), wy, 0.07]], color: 'accent', width: 4, opacity: o.show * o.se, tags: ['szum'] },
  ];
  const iv = o.interval ?? [m, m];
  const ciW = Math.max(0.001, clampX(iv[1]) - clampX(iv[0]));
  const ci: BlockItem = { key: `${id}-ci`, pos: [(clampX(iv[0]) + clampX(iv[1])) / 2, wy + 0.32, -0.01], size: [ciW, 0.16, 0.02], color: 'accent', opacity: 0.4 * o.show * o.ci, tags: ['przedzial'] };
  const labels: LabelItem[] = [
    { key: 'title', pos: [band.x0, band.y1 - 0.3, 0], text: 'różnice (ms)', style: 'title', anchor: 'left', opacity: o.show, keepLit: true },
    { key: 'sum', pos: [band.x1, band.y1 - 0.3, 0], text: o.summary, style: 'value', color: 'accent', anchor: 'right', opacity: o.show * o.mean, tags: ['srednia'] },
  ];
  return [
    { kind: 'blocks', id: `${id}-blocks`, shape: 'box', items },
    { kind: 'blocks', id: `${id}-ci`, shape: 'box', items: [ci] },
    { ...valueAxis(`${id}-axis`, o.domain, ax0, band.x1, axisY, '', (v) => fmtNum(v, 1), 7), opacity: o.show },
    { kind: 'lines', id: `${id}-marks`, series },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}

/** Wykres kwantyl–kwantyl różnic w pasie: punkty (różnica, kwantyl dzwonu) i prosta średnia + odchylenie × kwantyl. */
export function qqBand(diffs: readonly number[], o: { band?: Band; domain: [number, number]; id?: string }): ActorSpec[] {
  const id = o.id ?? 'qq';
  const band = o.band ?? BANDS.top;
  const axisY = band.y0 + 0.9;
  const left = band.x0 + 1.3;
  const zDomain: [number, number] = [-2, 2];
  const x = linearScale(zDomain, [left, band.x1]);
  const y = linearScale(o.domain, [axisY + 0.3, band.y1 - 0.4]);
  const sorted = [...diffs].sort((a, b) => a - b);
  const z = blomPositions(sorted.length).map((p) => normalQuantile(p));
  const m = meanOf(diffs);
  const s = sdOf(diffs, 1);
  const items: BlockItem[] = sorted.map((d, i) => ({ key: `${id}-${i}`, pos: [x(z[i]), y(d), 0.05], size: 0.22, color: 'neutral', tags: ['roznice'] }));
  const line: LineSeries = { key: 'line', points: [[x(-2), y(m - 2 * s), 0.03], [x(2), y(m + 2 * s), 0.03]], color: 'ink', width: 2, tags: ['prosta'] };
  return [
    { kind: 'blocks', id: `${id}-points`, shape: 'box', items },
    { kind: 'lines', id: `${id}-line`, series: [line] },
    valueAxis(`${id}-axis`, zDomain, left, band.x1, axisY, 'kwantyl dzwonu', (v) => fmtNum(v), 5),
    { kind: 'axis', id: `${id}-yaxis`, from: [left, axisY + 0.3, 0], to: [left, band.y1 - 0.4, 0], ticks: axisTicks(o.domain, 4, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0] },
    { kind: 'labels', id: `${id}-labels`, items: [{ key: 'qq', pos: [band.x1, band.y1 + 0.2, 0], text: 'różnice (ms) wobec kwantyli dzwonu', style: 'normal', anchor: 'right' }] },
  ];
}
