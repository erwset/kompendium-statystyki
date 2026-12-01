/**
 * Lekcja 8.B6 — kluczowy obraz karty (scena autora na szablonie karty testu), wspólny z piaskownicą i pułapkami:
 *   TOP    — dwa rzędy klocków-sesji (niebieski przed, pomarańczowy po), przerywana kreska na medianie świata,
 *   MIDDLE — słupki „wygrane”: nad każdą sesją odsetek sesji drugiej grupy, które ta sesja pokonuje (ma większy czas klatki);
 *            od kroku „świat bez efektu” w tym pasie stoją słupki odsetka fałszywych alarmów (Mann–Whitney szary, Brunner–Munzel pomarańczowy)
 *            z linią 5%. Pas BOTTOM (świat bez efektu, symulacja) rysuje szablon.
 * Wszyscy aktorzy mają stałe id i klucze (znikają przez krycie i wysokość, nie przez usunięcie).
 */
import { fmtCount, fmtNum, fmtPct } from '../../engine/format';
import { BANDS, dotRows, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { MEDIAN_MS, SD_BEFORE, type Data, type Wins } from './model';

export const ms = (x: number, d = 1): string => `${fmtNum(x, d)} ms`;

/** Dziedzina osi wartości: okrągłe granice co 2 ms, co najmniej 6–20 ms (więcej, gdy dane wychodzą poza). */
export function domainOf(...groups: Array<ArrayLike<number>>): [number, number] {
  let lo = 6;
  let hi = 20;
  for (const g of groups) for (let i = 0; i < g.length; i++) {
    lo = Math.min(lo, Math.floor(g[i] / 2) * 2);
    hi = Math.max(hi, Math.ceil(g[i] / 2) * 2);
  }
  return [lo, hi];
}

export interface DataBand {
  actors: ActorSpec[];
  x: (v: number) => number;
}

/** Rzędy sesji z kreską mediany świata. `names` — podpisy rzędów (krótkie, do ok. 16 znaków). */
export function dataBand(d: Data, o: { band?: Band; id?: string; names: [string, string]; medianLine?: boolean }): DataBand {
  const id = o.id ?? 'dane';
  const band = o.band ?? BANDS.top;
  const rows = dotRows({
    id,
    groups: [
      { values: d.before, color: 'blue', name: o.names[0] },
      { values: d.after, color: 'orange', name: o.names[1] },
    ],
    domain: domainOf(d.before, d.after),
    band,
    axisTitle: 'średni czas klatki sesji (ms)',
  });
  const xm = rows.x(MEDIAN_MS);
  const show = o.medianLine === false ? 0 : 1;
  const line: LineSeries = { key: 'mediana', points: [[xm, rows.axisY, 0.05], [xm, band.y1 - 0.2, 0.05]], color: 'ink', width: 2, dashed: true, opacity: show };
  const label: LabelItem = { key: 'mediana', pos: [xm + 0.1, band.y1 + 0.05, 0], text: `mediana świata ${fmtNum(MEDIAN_MS, 1)} ms`, style: 'muted', anchor: 'left', opacity: show };
  return { actors: [...rows.actors, { kind: 'lines', id: `${id}-mediana`, series: [line] }, { kind: 'labels', id: `${id}-etykiety`, items: [label] }], x: rows.x };
}

/**
 * Słupki wygranych: nad każdą sesją odsetek sesji drugiej grupy, które ona pokonuje. `grow` 0…1 (wysokość i krycie).
 * `x` — ta sama skala co w pasie danych, żeby słupek stał pod swoim klockiem.
 */
export function winsActors(w: Wins, x: (v: number) => number, d: Data, band: Band, grow: number, id = 'wygrane'): ActorSpec[] {
  const base = band.y0 + 0.35;
  const full = band.y1 - base - 0.75;
  const bar = (key: string, value: number, frac: number, color: Color): BlockItem => {
    const h = Math.max(0.001, frac * full * grow);
    return { key, pos: [x(value), base + h / 2, 0], size: [0.12, h, 0.05], color, opacity: grow > 0 ? 0.85 : 0, tags: ['wygrane'] };
  };
  const items: BlockItem[] = [...d.before.map((v, i) => bar(`b${i}`, v, w.before[i], 'blue')), ...d.after.map((v, j) => bar(`a${j}`, v, w.after[j], 'orange'))];
  const half = base + 0.5 * full;
  const vis = grow > 0 ? 1 : 0;
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-polowa`, series: [{ key: 'polowa', points: [[band.x0, half, -0.02], [band.x1, half, -0.02]], color: 'ink', width: 1.5, dashed: true, opacity: 0.6 * vis, tags: ['wygrane'] }] },
    {
      kind: 'labels',
      id: `${id}-etykiety`,
      items: [
        { key: 'tytul', pos: [band.x0, band.y1 - 0.25, 0], text: 'odsetek pokonanych sesji drugiej grupy', style: 'muted', anchor: 'left', opacity: vis, tags: ['wygrane'], keepLit: true },
        { key: 'polowa', pos: [band.x1, half + 0.25, 0], text: 'połowa', style: 'muted', anchor: 'right', opacity: vis, tags: ['wygrane'] },
      ],
    },
  ];
}

export interface AlarmBar {
  key: string;
  name: string;
  color: Color;
  /** Odsetek 0…1; null = jeszcze nie policzony (słupek schowany). */
  rate: number | null;
}

export interface AlarmOptions {
  /** 0…1 — wzrost słupków. */
  grow: number;
  /** Odsetek, który wypełnia cały słupek (np. 0,2; przy mocy 1). */
  scaleMax: number;
  /** Tytuł pasa (do ok. 44 znaków dla pasa karty). */
  title: string;
  /** Dwie krótkie linie opisu świata po prawej (do ok. 16 znaków każda). */
  side: [string, string];
  /** Linia progu (domyślnie 5%). */
  threshold?: number;
  id?: string;
}

/** Słupki odsetka alarmów z linią progu. Kolejność słupków = kolejność od lewej; pas karty ma ok. 12 jednostek szerokości. */
export function alarmActors(bars: AlarmBar[], band: Band, o: AlarmOptions): ActorSpec[] {
  const id = o.id ?? 'alarmy';
  const thr = o.threshold ?? 0.05;
  const base = band.y0 + 0.85;
  const full = Math.max(0.5, band.y1 - base - 1.35);
  const h = (r: number): number => Math.max(0.001, (Math.min(r, o.scaleMax) / o.scaleMax) * full * o.grow);
  const cx = (i: number): number => band.x0 + 2.4 + 3.6 * i;
  const items: BlockItem[] = bars.map((b, i) => {
    const hh = b.rate === null ? 0.001 : h(b.rate);
    return { key: b.key, pos: [cx(i), base + hh / 2, 0], size: [1.4, hh, 0.1], color: b.color, opacity: b.rate !== null && o.grow > 0 ? 1 : 0, tags: ['alarmy'] };
  });
  const labels: LabelItem[] = [];
  bars.forEach((b, i) => {
    const on = b.rate !== null && o.grow > 0 ? 1 : 0;
    labels.push({ key: `nazwa-${b.key}`, pos: [cx(i), band.y0 + 0.4, 0], text: b.name, style: 'normal', color: b.color, anchor: 'center', opacity: o.grow > 0 ? 1 : 0, tags: ['alarmy'], keepLit: true });
    labels.push({ key: `wartosc-${b.key}`, pos: [cx(i), base + (b.rate === null ? 0 : h(b.rate)) + 0.4, 0], text: b.rate === null ? '–' : fmtPct(b.rate, 1), style: 'value', color: b.color, anchor: 'center', opacity: on, tags: ['alarmy'] });
  });
  labels.push({ key: 'tytul', pos: [band.x0, band.y1 - 0.25, 0], text: o.title, style: 'muted', anchor: 'left', opacity: o.grow > 0 ? 1 : 0, tags: ['alarmy'], keepLit: true });
  labels.push({ key: 'bok1', pos: [band.x1, base + full * 0.55, 0], text: o.side[0], style: 'muted', anchor: 'right', opacity: o.grow > 0 ? 1 : 0, tags: ['alarmy'] });
  labels.push({ key: 'bok2', pos: [band.x1, base + full * 0.55 - 0.65, 0], text: o.side[1], style: 'muted', anchor: 'right', opacity: o.grow > 0 ? 1 : 0, tags: ['alarmy'] });
  const thrY = base + (Math.min(thr, o.scaleMax) / o.scaleMax) * full;
  const vis = o.grow > 0 ? 1 : 0;
  labels.push({ key: 'prog', pos: [cx(bars.length - 1) + 1.1, thrY, 0], text: fmtPct(thr, 0), style: 'muted', anchor: 'left', opacity: vis, tags: ['alarmy'] });
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-prog`, series: [{ key: 'prog', points: [[band.x0, thrY, 0.05], [cx(bars.length - 1) + 1.0, thrY, 0.05]], color: 'ink', width: 2, dashed: true, opacity: vis, tags: ['alarmy'] }] },
    { kind: 'labels', id: `${id}-etykiety`, items: labels },
  ];
}

/** Opis świata po prawej stronie słupków alarmów: „60 + 20 sesji” i „odch. 1 i 3 ms”. */
export function sideOf(nBefore: number, nAfter: number, ratio: number): [string, string] {
  return [`${nBefore} + ${fmtCount(nAfter, 'sesja', 'sesje', 'sesji')}`, `odch. ${fmtNum(SD_BEFORE, 1)} i ${fmtNum(SD_BEFORE * ratio, 1)} ms`];
}
