/**
 * Lekcja 8.B12 — kluczowy obraz karty i sceny bez nakładki.
 *   TOP    — tabela z klocków: 20 sesji w dwóch rzędach (niebieski przed, pomarańczowy po), awaria = pełny klocek; sumy,
 *   pod TOP — galeria 8 miniaturowych tabel o tych samych sumach (zaobserwowana w obrysie accent),
 *   MIDDLE — słupki szansy każdej tabeli pod jej miniaturą; ogony accent i przerywana kreska „nie wyżej niż zaobserwowana”,
 *   BOTTOM — szablon (świat bez efektu, histogram tasowań).
 * Sceny piaskownicy i pułapek: flatCamera, cały kadr autora.
 */
import { clamp01, ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtFraction, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { BANDS, flatCamera, nullActors, nullFrame, type Band, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import type { Alternative, TestResult } from '../../stats/htest';
import { ALPHA, allTables, crashes, total, type Data, type TableRow } from './model';

const ROW_COLORS: readonly [Color, Color] = ['blue', 'orange'];
const SOFT_COLORS: readonly [Color, Color] = ['blueSoft', 'orangeSoft'];
export const ROW_NAMES = ['przed', 'po'] as const;

/** Świat bez efektu: rozkład liczby awarii w grupie przed przy ustalonych sumach. */
export function nullSpec(d: Data, alt: Alternative = 'two-sided'): DiscreteNull {
  const rows = allTables(d);
  const isTail = (x: number): boolean => {
    if (alt === 'less') return x <= d.kBefore;
    if (alt === 'greater') return x >= d.kBefore;
    return rows.find((r) => r.k === x)?.tail ?? false;
  };
  return {
    kind: 'discrete',
    name: () => `rozkład hipergeometryczny (${fmtCount(total(d), 'sesja', 'sesje', 'sesji')}, ${fmtCount(crashes(d), 'awaria', 'awarie', 'awarii')}, ${fmtInt(d.nBefore)} przed)`,
    short: () => 'hipergeometryczny',
    axisTitle: 'k — awarie przed',
    statLabel: 'k',
    observed: () => d.kBefore,
    tails: alt,
    center: (d.nBefore * crashes(d)) / total(d),
    digits: 0,
    pmf: () => rows.map((r) => ({ x: r.k, p: r.prob })),
    extreme: isTail,
  };
}

// ───────────────────────────── kluczowy obraz karty ─────────────────────────────

const T = BANDS.top;
const M = BANDS.middle;
const L = T.x0;
const R = T.x1;
const ROW_Y = [8.35, 7.5];
const BLOCK_X0 = L + 2;
const PITCH = 0.62;
const GAL_TOP = 5.35;
const GAL_ROWS = [5.0, 4.4];
const GAL_DX = 1.5;
const galX = (i: number): number => L + 0.75 + i * GAL_DX;
const BAR_BASE = M.y0 + 0.35;
const BAR_MAX = 2.1;

export interface KeyOptions {
  /** krycie galerii tabel */
  gallery: number;
  /** krycie słupków i ich podpisów */
  bars: number;
  /** wzrost słupka każdej tabeli (0…1); pusta tablica = brak słupków */
  grow: number[];
  /** ogony i kreska reguły widoczne */
  tails: boolean;
}

/** Tabela z klocków: 2 rzędy po n sesji, awarie na początku rzędu. */
function blockTable(d: Data): ActorSpec[] {
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'leg', pos: [L, 9.15, 0], text: 'pełny klocek = awaria', style: 'muted', anchor: 'left' }];
  const groups: Array<[number, number]> = [[d.kBefore, d.nBefore], [d.kAfter, d.nAfter]];
  groups.forEach(([k, n], g) => {
    for (let i = 0; i < n; i++) {
      const crash = i < k;
      items.push({ key: `s${g}-${i}`, pos: [BLOCK_X0 + i * PITCH, ROW_Y[g], 0], size: [0.5, 0.5, 0.1], color: crash ? ROW_COLORS[g] : SOFT_COLORS[g], opacity: crash ? 1 : 0.5, tags: crash ? [ROW_NAMES[g], 'awaria'] : [ROW_NAMES[g]], info: `${ROW_NAMES[g]}, sesja ${i + 1}: ${crash ? 'awaria' : 'bez awarii'}` });
    }
    labels.push(
      { key: `n${g}`, pos: [L, ROW_Y[g], 0], text: ROW_NAMES[g], style: 'title', color: ROW_COLORS[g], anchor: 'left', keepLit: true },
      { key: `f${g}`, pos: [BLOCK_X0 + (n - 1) * PITCH + 0.6, ROW_Y[g], 0], text: fmtFraction(k, n), style: 'value', color: ROW_COLORS[g], anchor: 'left', tags: [ROW_NAMES[g]] },
    );
  });
  const K = crashes(d);
  labels.push({ key: 'sumy', pos: [L, 6.65, 0], text: `sumy: ${fmtCount(K, 'awaria', 'awarie', 'awarii')} · ${fmtInt(total(d) - K)} bez awarii · ${fmtCount(total(d), 'sesja', 'sesje', 'sesji')}`, style: 'normal', anchor: 'left', tags: ['sumy'] });
  return [
    { kind: 'blocks', id: 'sesje', shape: 'box', items },
    { kind: 'labels', id: 'sesje-podpisy', items: labels },
  ];
}

/** Miniatury wszystkich tabel o tych sumach: w każdej awarie / bez awarii dla przed (góra) i po (dół). */
function gallery(d: Data, rows: TableRow[], op: number): ActorSpec[] {
  const K = crashes(d);
  const labels: LabelItem[] = [{ key: 'title', pos: [L, 5.8, 0], text: 'tabele o tych sumach (k = awarie przed)', style: 'muted', anchor: 'left', opacity: op }];
  const lines: LineSeries[] = [];
  rows.forEach((r, i) => {
    const x = galX(i);
    const cells = [[r.k, d.nBefore - r.k], [K - r.k, d.nAfter - (K - r.k)]];
    cells.forEach((row, g) => row.forEach((v, j) => labels.push({ key: `t${i}-${g}${j}`, pos: [x + (j === 0 ? -0.37 : 0.37), GAL_ROWS[g], 0], text: fmtInt(v), style: 'normal', color: ROW_COLORS[g], anchor: 'center', opacity: op, tags: [`k${r.k}`] })));
    const obs = r.k === d.kBefore;
    const [x0, x1, y0, y1] = [x - 0.68, x + 0.68, GAL_TOP - 1.3, GAL_TOP];
    lines.push({ key: `o${i}`, points: [[x0, y0, 0.05], [x1, y0, 0.05], [x1, y1, 0.05], [x0, y1, 0.05], [x0, y0, 0.05]], color: obs ? 'accent' : 'muted', width: obs ? 3 : 1, opacity: op, tags: obs ? ['wynik'] : [] });
  });
  return [
    { kind: 'lines', id: 'galeria-obrysy', series: lines },
    { kind: 'labels', id: 'galeria-liczby', items: labels },
  ];
}

/** Słupki szansy każdej tabeli pod jej miniaturą. */
function probBars(d: Data, rows: TableRow[], shown: number, grow: number[], tails: boolean): ActorSpec[] {
  const peak = Math.max(...rows.map((r) => r.prob));
  const hOf = (p: number): number => (p / peak) * BAR_MAX;
  const obs = rows.find((r) => r.k === d.kBefore)!;
  const items: BlockItem[] = rows.map((r, i) => {
    const h = Math.max(0.001, hOf(r.prob) * ease(clamp01(grow[i] ?? 0)));
    const tail = tails && r.tail;
    return { key: `b${i}`, pos: [galX(i), BAR_BASE + h / 2, 0], size: [0.9, h, 0.05], color: tail ? 'accent' : 'blueSoft', opacity: shown, tags: tail ? ['ogon'] : [], info: `k = ${fmtInt(r.k)}: ${fmtInt(r.ways)} podziałów, szansa ${fmtFixed(r.prob, 4)}` };
  });
  const obsI = rows.indexOf(obs);
  const yObs = BAR_BASE + hOf(obs.prob);
  const labels: LabelItem[] = [
    { key: 'title', pos: [L, M.y1 - 0.15, 0], text: 'szansa tabeli', style: 'muted', anchor: 'left', opacity: shown },
    { key: 'obs', pos: [galX(obsI), yObs + 0.4, 0], text: fmtFixed(obs.prob, 4), style: 'value', color: 'accent', anchor: 'center', opacity: shown * clamp01(grow[obsI] ?? 0), tags: ['wynik'] },
    { key: 'rule', pos: [R, M.y1 - 0.15, 0], text: `ogon: nie wyżej niż k = ${fmtInt(d.kBefore)}`, style: 'muted', color: 'accent', anchor: 'right', opacity: tails ? 1 : 0, tags: ['ogon'] },
    ...rows.map((r, i): LabelItem => ({ key: `k${i}`, pos: [galX(i), BAR_BASE - 0.25, 0], text: fmtInt(r.k), style: 'muted', anchor: 'center', opacity: shown })),
  ];
  const rule: LineSeries = { key: 'rule', points: [[galX(0) - 0.6, yObs, 0.06], [galX(rows.length - 1) + 0.6, yObs, 0.06]], color: 'accent', width: 2, dashed: true, opacity: tails ? 1 : 0, tags: ['ogon'] };
  return [
    { kind: 'blocks', id: 'szanse', shape: 'box', items },
    { kind: 'lines', id: 'szanse-regula', series: [rule] },
    { kind: 'labels', id: 'szanse-podpisy', items: labels },
  ];
}

export function keyImage(d: Data, o: KeyOptions): ActorSpec[] {
  const rows = allTables(d);
  return [...blockTable(d), ...gallery(d, rows, o.gallery), ...probBars(d, rows, o.bars, o.grow, o.tails)];
}

// ───────────────────────────── sceny bez nakładki ─────────────────────────────

export const FLAT_CAM = flatCamera(20, 12, [0, 0, 0]);
const FLAT_NULL: Band = { x0: -8.8, x1: 8.8, y0: -5.7, y1: 2.4 };
export const MAX_MINIS = 12;

/** Piaskownica: miniatury tabel (do 12), słupki szans z ogonami, kreski z tasowań (udział tasowań z danym k). */
export function sandboxScene(d: Data, r: TestResult, alt: Alternative, shuffles: number[] | null, caption: string): SceneSpec {
  const rows = allTables(d);
  const spec = nullSpec(d, alt);
  const actors: ActorSpec[] = [];
  const K = crashes(d);
  const labels: LabelItem[] = [];
  const lines: LineSeries[] = [];
  if (rows.length <= MAX_MINIS) {
    const dx = 1.5;
    const x0 = -((rows.length - 1) * dx) / 2;
    labels.push({ key: 'title', pos: [-9.6, 5.5, 0], text: `${fmtCount(rows.length, 'tabela', 'tabele', 'tabel')} o tych sumach (k = awarie przed)`, style: 'muted', anchor: 'left' });
    rows.forEach((row, i) => {
      const x = x0 + i * dx;
      const cells = [[row.k, d.nBefore - row.k], [K - row.k, d.nAfter - (K - row.k)]];
      cells.forEach((c, g) => c.forEach((v, j) => labels.push({ key: `t${i}-${g}${j}`, pos: [x + (j === 0 ? -0.37 : 0.37), 4.6 - g * 0.6, 0], text: fmtInt(v), style: 'normal', color: ROW_COLORS[g], anchor: 'center' })));
      const obs = row.k === d.kBefore;
      lines.push({ key: `o${i}`, points: [[x - 0.68, 3.95, 0.05], [x + 0.68, 3.95, 0.05], [x + 0.68, 5.0, 0.05], [x - 0.68, 5.0, 0.05], [x - 0.68, 3.95, 0.05]], color: obs ? 'accent' : 'muted', width: obs ? 3 : 1 });
    });
  } else {
    labels.push({ key: 'title', pos: [-9.6, 5.5, 0], text: `${fmtCount(rows.length, 'tabela', 'tabele', 'tabel')} o tych sumach — za dużo na miniatury, został wykres`, style: 'muted', anchor: 'left' });
  }
  actors.push({ kind: 'lines', id: 'mini-obrysy', series: lines }, { kind: 'labels', id: 'mini-liczby', items: labels });
  actors.push(...nullActors(spec, r, FLAT_NULL));
  if (shuffles) {
    const f = nullFrame(spec, r, FLAT_NULL);
    const n = shuffles.reduce((a, b) => a + b, 0);
    const w = Math.min(0.8, ((FLAT_NULL.x1 - FLAT_NULL.x0) / rows.length) * 0.8);
    const marks: LineSeries[] = rows.map((row, i) => {
      const y = f.axisY + f.h(n > 0 ? shuffles[i] / n : 0);
      return { key: `h${i}`, points: [[f.x(row.k) - w / 2, y, 0.08], [f.x(row.k) + w / 2, y, 0.08]], color: 'orange', width: 3, opacity: n > 0 ? 1 : 0, tags: ['symulacja'] };
    });
    actors.push({ kind: 'lines', id: 'tasowania', series: marks });
  }
  return { camera: FLAT_CAM, actors, caption };
}

export interface RateBar {
  key: string;
  label: string;
  value: number;
  color: Color;
  /** wyróżniony (np. wybrany przełącznikiem) */
  strong?: boolean;
}

const RATE_CAM = flatCamera(14, 9, [0, 0.6, 0]);

/** Słupki odsetków fałszywych alarmów na tle obiecanych 5% (pułapki). */
export function rateScene(bars: RateBar[], title: string, caption: string, threshold = ALPHA): SceneSpec {
  const scaleMax = 0.1;
  const base = -2.4;
  const h = (v: number): number => (Math.min(v, scaleMax) / scaleMax) * 5.5;
  const dx = 12 / bars.length;
  const xs = bars.map((_, i) => -6 + dx / 2 + i * dx);
  const items: BlockItem[] = bars.map((b, i) => ({ key: b.key, pos: [xs[i], base + Math.max(h(b.value), 0.001) / 2, 0], size: [Math.min(2.4, dx * 0.6), Math.max(h(b.value), 0.001), 0.1], color: b.color, opacity: b.strong === false ? 0.45 : 1, tags: [b.key] }));
  const labels: LabelItem[] = [
    { key: 'title', pos: [-6.4, base + 6.6, 0], text: title, style: 'title', anchor: 'left', keepLit: true },
  ];
  bars.forEach((b, i) => labels.push(
    { key: `v${i}`, pos: [xs[i], base + h(b.value) + 0.45, 0], text: pctText(b.value), style: 'value', anchor: 'center', tags: [b.key] },
    { key: `n${i}`, pos: [xs[i], base - 0.5, 0], text: b.label, style: 'normal', anchor: 'center', tags: [b.key] },
  ));
  return {
    camera: RATE_CAM,
    actors: [
      { kind: 'blocks', id: 'odsetki', shape: 'box', items },
      { kind: 'lines', id: 'prog', series: [{ key: 'thr', points: [[-6.4, base + h(threshold), 0.1], [6.6, base + h(threshold), 0.1]], color: 'ink', dashed: true, width: 2 }] },
      { kind: 'labels', id: 'odsetki-podpisy', items: labels },
    ],
    caption,
  };
}

/** Odsetek fałszywych alarmów: zawsze 2 miejsca (krok 6, pułapki, zadanie 2). */
export const pctText = (x: number): string => (Number.isFinite(x) ? fmtPct(x, 2) : '—');
export const numOrDash = (x: number, d: number): string => (Number.isFinite(x) ? fmtNum(x, d) : '—');
