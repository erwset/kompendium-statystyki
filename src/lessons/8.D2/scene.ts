/**
 * Lekcja 8.D2 — kluczowy obraz karty (scena płaska, jeden duży pas obejmujący TOP i MIDDLE):
 *   trzy tory sesji jeden pod drugim (klocki `neutral`), przy każdej średniej znacznik i niebieski pasek ± błąd standardowy
 *   (szum jak w 8.D1), od kroku „wagi” znaczniki rosną z wagą, kreska średniej ważonej (`ink`) i przerywana średnia ogólna
 *   (`muted`), pomarańczowe odcinki „średnia − średnia ważona” (sygnał między grupami).
 * Pas BOTTOM (świat bez efektu) rysuje szablon. Ta sama funkcja rysuje piaskownicę i pokazy pułapek (inne pasy).
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { BANDS, dotRows, valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { BUILDS, DOMAIN, numsOf } from './model';

/** Pas na trzy tory: od góry TOP do dołu MIDDLE (cała lewa kolumna nad światem bez efektu); dół podniesiony, żeby tytuł osi nie wchodził w pas świata bez efektu. */
export const TRACK_BAND: Band = { x0: BANDS.top.x0, x1: BANDS.top.x1, y0: BANDS.middle.y0 + 1.4, y1: BANDS.top.y1 - 0.9 };

export type NoiseMode = 'none' | 'common' | 'own' | 'both';

export interface TrackOptions {
  id?: string;
  band?: Band;
  domain?: [number, number];
  /** Które paski szumu rysować przy średnich. */
  noise: NoiseMode;
  /** Krycie znaczników średnich. */
  marks: number;
  /** 0 = znaczniki jednakowe, 1 = wielkość proporcjonalna do wagi. */
  weights: number;
  /** Krycie kresek średniej ważonej i ogólnej. */
  center: number;
  /** Krycie pomarańczowych odcinków „średnia − średnia ważona”. */
  dist: number;
  /** Szary odczyt zwykłej analizy wariancji nad pasem (tekst i krycie). */
  reading?: { text: string; opacity: number };
  /** Nazwy torów (domyślnie „build …”). */
  names?: string[];
}

const ms = (x: number, d = 1): string => fmtFixed(x, d);
const MARK_UNIFORM = 0.3;
const MARK_BIGGEST = 0.62;
const MARK_SMALLEST = 0.06;

/** Domyślna oś z zakresem co najmniej 12–30 ms, rozszerzona o okrągłe granice dla wartości spoza. */
export function domainOf(groups: ReadonlyArray<ArrayLike<number>>): [number, number] {
  let lo = DOMAIN[0];
  let hi = DOMAIN[1];
  for (const g of groups) {
    for (let i = 0; i < g.length; i++) {
      lo = Math.min(lo, Math.floor(g[i] / 2) * 2);
      hi = Math.max(hi, Math.ceil(g[i] / 2) * 2);
    }
  }
  return [lo, hi];
}

/** Trzy tory sesji z paskami szumu, znacznikami średnich i kreskami środków. */
export function trackScene(groups: ReadonlyArray<ArrayLike<number>>, o: TrackOptions): ActorSpec[] {
  const id = o.id ?? 'tory';
  const band = o.band ?? TRACK_BAND;
  const domain = o.domain ?? domainOf(groups);
  const nm = numsOf(groups);
  const names = o.names ?? BUILDS.map((b) => `build ${b}`);
  const rows = dotRows({ id, groups: groups.map((g, j) => ({ values: g, color: 'neutral', name: names[j] ?? `grupa ${j + 1}` })), domain, band, axisTitle: 'średni czas klatki sesji (ms)' });
  const x = rows.x;
  const axisY = band.y0 + 0.9;
  const span = (band.y1 - axisY - 0.5) / groups.length;
  const wMax = Math.max(...nm.w);
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const items: BlockItem[] = [];
  groups.forEach((g, j) => {
    const my = rows.rowTop[j] + 0.35;
    const weighted = Math.max(MARK_SMALLEST, (MARK_BIGGEST * nm.w[j]) / wMax);
    items.push({ key: `m${j}`, pos: [x(nm.mean[j]), my, 0.1], size: lerp(MARK_UNIFORM, weighted, o.weights), color: 'ink', opacity: o.marks, tags: ['srednia', `srednia${j}`] });
    const whisker = (key: string, se: number, y: number, color: Color, tag: string, opacity: number): void => {
      series.push({ key: `${key}${j}`, points: [[x(nm.mean[j] - se), y, 0.06], [x(nm.mean[j] + se), y, 0.06]], color, width: 4, opacity, tags: [tag, `${tag}${j}`] });
    };
    whisker('own', nm.seOwn[j], my, 'blue', 'szum', o.noise === 'own' || o.noise === 'both' ? 1 : 0);
    whisker('com', nm.seCommon[j], o.noise === 'both' ? my - 0.24 : my, o.noise === 'both' ? 'muted' : 'blue', 'szum', o.noise === 'common' || o.noise === 'both' ? 1 : 0);
    const base = rows.rowBase[j];
    series.push({ key: `dist${j}`, points: [[x(nm.mw), base - 0.14, 0.07], [x(nm.mean[j]), base - 0.14, 0.07]], color: 'orange', width: 5, opacity: o.dist, tags: ['odleglosc', `odleglosc${j}`] });
    labels.push({ key: `cnt${j}`, pos: [band.x1, base + span - 0.55, 0], text: `${fmtInt(g.length)} sesji, odch. ${ms(nm.sd[j], 1)}`, style: 'muted', anchor: 'right' });
  });
  const top = band.y1 - 0.1;
  series.push(
    { key: 'mw', points: [[x(nm.mw), axisY - 0.05, 0.04], [x(nm.mw), top, 0.04]], color: 'ink', width: 3, opacity: o.center, tags: ['wazona'] },
    { key: 'mg', points: [[x(nm.grand), axisY - 0.05, 0.03], [x(nm.grand), top, 0.03]], color: 'muted', width: 2, dashed: true, opacity: o.center, tags: ['ogolna'] },
  );
  // podpisy kresek rozchodzą się na zewnątrz: ta z lewej kończy się przy kresce, ta z prawej zaczyna
  const weightedLeft = nm.mw <= nm.grand;
  labels.push(
    { key: 'lw', pos: [x(nm.mw) + (weightedLeft ? -0.1 : 0.1), band.y1 + 0.2, 0], text: `ważona ${ms(nm.mw, 2)}`, style: 'value', anchor: weightedLeft ? 'right' : 'left', opacity: o.center, tags: ['wazona'] },
    { key: 'lg', pos: [x(nm.grand) + (weightedLeft ? 0.1 : -0.1), band.y1 + 0.2, 0], text: `ogólna ${ms(nm.grand, 2)}`, style: 'value', color: 'muted', anchor: weightedLeft ? 'left' : 'right', opacity: o.center, tags: ['ogolna'] },
  );
  if (o.reading) labels.push({ key: 'reading', pos: [band.x1, band.y1 + 1.0, 0], text: o.reading.text, style: 'muted', color: 'neutral', anchor: 'right', opacity: o.reading.opacity, tags: ['zwykla'] });
  return [...rows.actors, { kind: 'lines', id: `${id}-lines`, series }, { kind: 'blocks', id: `${id}-marks`, shape: 'sphere', items }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

// ───────────────────────────── słupki odsetków alarmów (pułapki) ─────────────────────────────

export interface RateRow {
  name: string;
  rate: number;
  color: Color;
}

export interface RateBarsOptions {
  id: string;
  band: Band;
  rows: RateRow[];
  /** Najwyższa wartość osi w procentach. */
  max: number;
  axisTitle: string;
  /** Nominalny odsetek (kreska odniesienia), jeśli ma być. */
  ref?: number;
  /** Szerokość kolumny nazw (jednostki sceny). */
  nameW?: number;
  opacity?: number;
}

/** Poziome słupki odsetków (0–max%) z nazwami po lewej, kreską nominalnych 5% i osią. */
export function rateBars(o: RateBarsOptions): ActorSpec[] {
  const nameW = o.nameW ?? 5.2;
  const x0 = o.band.x0 + nameW;
  const axisY = o.band.y0 + 0.9;
  const pitch = (o.band.y1 - axisY - 0.3) / o.rows.length;
  const thick = Math.min(0.9, pitch * 0.6);
  const xOf = (pct: number): number => x0 + (Math.min(pct, o.max) / o.max) * (o.band.x1 - x0);
  const op = o.opacity ?? 1;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  o.rows.forEach((r, i) => {
    const yc = o.band.y1 - (i + 0.5) * pitch;
    const w = Math.max(0.001, xOf(r.rate * 100) - x0);
    items.push({ key: `b${i}`, pos: [x0 + w / 2, yc, 0], size: [w, thick, 0.1], color: r.color, opacity: op });
    labels.push({ key: `n${i}`, pos: [o.band.x0, yc, 0], text: r.name, style: 'title', anchor: 'left', color: r.color, opacity: op, keepLit: true });
    labels.push({ key: `v${i}`, pos: [x0 + w + 0.15, yc, 0], text: fmtPct(r.rate, 1), style: 'value', anchor: 'left', opacity: op });
  });
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${o.id}-bars`, shape: 'box', items },
    { kind: 'labels', id: `${o.id}-labels`, items: labels },
    { ...valueAxis(`${o.id}-axis`, [0, o.max], x0, o.band.x1, axisY, o.axisTitle, (v) => `${fmtInt(v)}%`, 4), opacity: op },
  ];
  if (o.ref !== undefined) {
    actors.push({ kind: 'lines', id: `${o.id}-ref`, series: [{ key: 'ref', points: [[xOf(o.ref), axisY, 0.05], [xOf(o.ref), o.band.y1, 0.05]], color: 'ink', dashed: true, width: 2, opacity: op }] });
  }
  return actors;
}
