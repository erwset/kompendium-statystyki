/**
 * Lekcja 8.B11 — kluczowy obraz karty i sceny pomocnicze.
 *   TOP (+ odstęp pod nim) — tabela 2 × 2 z klocków (1 klocek = BLOCK sesji; kratki „bez awarii” zwinięte z przerwą osi),
 *                            obrys liczebności oczekiwanej (ink), nadmiar / brak klocków (accent),
 *   MIDDLE — paski „wkład do χ²” pod kolumnami tabeli i suma,
 *   BOTTOM (szablon rysuje świat bez efektu) — tu tylko druga oś „z” nad osią χ² (od kroku „swiat”).
 * Sceny piaskownicy, pułapek i zadań: odsetki awarii w wierszach (paski 100%) + świat bez efektu (chi-kwadrat, 1 stopień).
 */
import { ease } from '../../engine/anim';
import { NO_VALUE, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { BANDS, chi2Null, flatCamera, nullActors, nullFrame, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, SceneSpec, TableOverlay } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { BLOCK, BREAK_BLOCKS, cellsOf, sumsOf, type Cell, type Table } from './model';

export const CHI_DOMAIN: [number, number] = [0, 10];
export const NULL_SPEC = chi2Null({ domain: () => CHI_DOMAIN, axisTitle: 'miara chi-kwadrat' });
/** Sceny bez nakładki (piaskownica, pułapki, zadania): oś rośnie, gdy wynik wychodzi poza 0–10 (np. tabela × 10). */
const FLAT_NULL_SPEC = chi2Null({
  domain: (r) => [0, Math.max(CHI_DOMAIN[1], 10 * Math.ceil((1.2 * (Number.isFinite(r.statistic) ? r.statistic : 0)) / 10))],
  axisTitle: 'miara chi-kwadrat',
});

const PITCH = 0.17;
const BAR_H = 0.8;
const COL_W = 0.6;
const ROW_COLORS: readonly [Color, Color] = ['blue', 'orange'];
const SOFT_COLORS: readonly [Color, Color] = ['blueSoft', 'orangeSoft'];
export const ROW_NAMES = ['przed', 'po'] as const;
export const COL_NAMES = ['awaria', 'bez awarii'] as const;

const L = BANDS.top.x0;
const HEAD_Y = BANDS.top.y1 - 0.25;
const BASE = [HEAD_Y - 2.95, HEAD_Y - 5.95];
const CX = [L + 3.5, L + 7.3];
const MID = BANDS.middle;
const BAR_SCALE = 1;

const isCompressed = (j: number): boolean => j === 1;
/** Wysokość stosu dla liczby klocków (kratki „bez awarii”: pasek za BREAK_BLOCKS klocków + reszta pojedynczo). */
const stackH = (j: number, blocks: number): number => (isCompressed(j) ? BAR_H + (blocks - BREAK_BLOCKS) * PITCH : blocks * PITCH);
const blockY = (j: number, base: number, i: number): number => base + (isCompressed(j) ? BAR_H + (i - BREAK_BLOCKS + 0.5) * PITCH : (i + 0.5) * PITCH);

export interface KeyImageOptions {
  /** Krycie obrysów oczekiwanych i podświetlenia nadmiaru / braku (0…1). */
  expected: number;
  /** Postęp pasków wkładów (0 = brak, 1 = pełne). */
  contrib: number;
}

/** Tabela 2 × 2 z klocków (pasy TOP/MIDDLE kroków karty). */
export function keyImage(t: Table, o: KeyImageOptions): ActorSpec[] {
  const cells = cellsOf(t);
  const s = sumsOf(t);
  const items: BlockItem[] = [];
  const outline: LineSeries[] = [];
  const labels: LabelItem[] = [
    { key: 'h0', pos: [CX[0] - 0.4, HEAD_Y, 0], text: `${COL_NAMES[0]} · ${fmtInt(s.cols[0])}`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'h1', pos: [CX[1] - 0.4, HEAD_Y, 0], text: `${COL_NAMES[1]} · ${fmtInt(s.cols[1])}`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'tot', pos: [L, HEAD_Y, 0], text: `razem ${fmtInt(s.total)}`, style: 'muted', anchor: 'left' },
  ];
  for (let i = 0; i < 2; i++) {
    const base = BASE[i];
    labels.push(
      { key: `r${i}`, pos: [L, base + 1.25, 0], text: ROW_NAMES[i], style: 'title', anchor: 'left', color: ROW_COLORS[i], keepLit: true },
      { key: `rs${i}`, pos: [L, base + 0.5, 0], text: fmtInt(s.rows[i]), style: 'muted', anchor: 'left' },
    );
    for (let j = 0; j < 2; j++) {
      const c = cells[i * 2 + j];
      const cx = CX[j];
      const k = Math.round(c.obs / BLOCK);
      const e = c.exp / BLOCK;
      const tag = `k${i}${j}`;
      const color = j === 0 ? ROW_COLORS[i] : SOFT_COLORS[i];
      if (isCompressed(j)) items.push({ key: `${tag}-bar`, pos: [cx, base + BAR_H / 2, 0], size: [COL_W, BAR_H - 0.04, 0.1], color, tags: [tag], info: `${fmtInt(BREAK_BLOCKS * BLOCK)} sesji (zwinięte)` });
      const first = isCompressed(j) ? BREAK_BLOCKS : 0;
      const top = Math.max(k, Math.ceil(e));
      for (let b = first; b < top; b++) {
        const real = b < k;
        const odd = real ? b >= e : b < e;
        items.push({
          key: `${tag}-${b}`,
          pos: [cx, blockY(j, base, b), 0],
          size: [COL_W, PITCH * 0.85, 0.1],
          color: odd && o.expected > 0 ? 'accent' : color,
          opacity: real ? 1 : 0.35 * o.expected,
          tags: odd ? [tag, 'odstep'] : [tag],
        });
      }
      if (isCompressed(j)) {
        const y = base + BAR_H / 2;
        outline.push({ key: `${tag}-brk`, points: [[cx - 0.36, y - 0.06, 0.08], [cx - 0.12, y + 0.06, 0.08], [cx + 0.12, y - 0.06, 0.08], [cx + 0.36, y + 0.06, 0.08]], color: 'ink', width: 2 });
      }
      const hE = stackH(j, e);
      const x0 = cx - 0.38;
      const x1 = cx + 0.38;
      outline.push({ key: `${tag}-exp`, points: [[x0, base, 0.09], [x1, base, 0.09], [x1, base + hE, 0.09], [x0, base + hE, 0.09], [x0, base, 0.09]], color: 'ink', width: 2, opacity: o.expected, tags: ['oczekiwane'] });
      labels.push(
        { key: `n${tag}`, pos: [cx - 0.45, base + 0.3, 0], text: fmtInt(c.obs), style: 'value', color: ROW_COLORS[i], anchor: 'right', tags: [tag] },
        { key: `e${tag}`, pos: [cx + 0.45, base + hE, 0], text: `oczek. ${fmtNum(c.exp, 1)}`, style: 'normal', color: 'ink', anchor: 'left', opacity: o.expected, tags: ['oczekiwane'] },
      );
    }
  }
  return [
    { kind: 'blocks', id: 'tabela', shape: 'box', items },
    { kind: 'lines', id: 'tabela-obrysy', series: outline },
    { kind: 'labels', id: 'tabela-podpisy', items: labels },
    ...contribActors(cells, o.contrib),
  ];
}

/** Paski „wkład do χ²” pod kolumnami tabeli (pas MIDDLE) i suma. */
function contribActors(cells: Cell[], grow: number): ActorSpec[] {
  const p = ease(Math.max(0, Math.min(1, grow)));
  const op = grow > 0 ? 1 : 0;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [
    { key: 'title', pos: [L, MID.y1 - 0.25, 0], text: 'wkłady kratek do χ²', style: 'title', anchor: 'left', opacity: op, keepLit: true },
  ];
  const ys = [MID.y1 - 0.95, MID.y1 - 1.65];
  let total = 0;
  cells.forEach((c, idx) => {
    const i = Math.floor(idx / 2);
    const j = idx % 2;
    total += c.contrib;
    const len = Math.max(0.001, c.contrib * BAR_SCALE * p);
    const x0 = CX[j] - 0.4;
    items.push({ key: `w${idx}`, pos: [x0 + len / 2, ys[i], 0], size: [len, 0.3, 0.1], color: ROW_COLORS[i], opacity: op, tags: ['wklad'] });
    labels.push({ key: `w${idx}`, pos: [x0 + len + 0.12, ys[i], 0], text: fmtFixed(c.contrib, 3), style: 'value', anchor: 'left', opacity: op * p, tags: ['wklad'] });
  });
  ROW_NAMES.forEach((n, i) => labels.push({ key: `wr${i}`, pos: [L, ys[i], 0], text: n, style: 'muted', anchor: 'left', color: ROW_COLORS[i], opacity: op }));
  labels.push({ key: 'sum', pos: [L, MID.y0 + 0.3, 0], text: `suma wkładów: χ² = ${fmtFixed(total, 3)}`, style: 'value', color: 'accent', anchor: 'left', opacity: op * p, tags: ['chi'] });
  return [
    { kind: 'blocks', id: 'wklady', shape: 'box', items },
    { kind: 'labels', id: 'wklady-podpisy', items: labels },
  ];
}

/** Oś „z” nad osią χ² w pasie świata bez efektu: kreska z = k stoi nad χ² = k². */
export function zAxis(r: TestResult, z: number, opacity: number): ActorSpec[] {
  const f = nullFrame(NULL_SPEC, r, BANDS.bottom);
  const y = f.axisY + 2.4;
  const zMax = Math.sqrt(CHI_DOMAIN[1]);
  const span = f.x(CHI_DOMAIN[1]) - f.x(CHI_DOMAIN[0]);
  const ticks = [0, 1, 2, 3].filter((v) => v <= zMax).map((v) => ({ t: (f.x(v * v) - f.x(0)) / span, label: fmtInt(v) }));
  const xz = f.x(z * z);
  return [
    { kind: 'axis', id: 'os-z', from: [f.x(0), y, 0], to: [f.x(CHI_DOMAIN[1]), y, 0], ticks, opacity },
    {
      kind: 'lines',
      id: 'os-z-znak',
      series: [{ key: 'zz', points: [[xz, f.axisY, 0.03], [xz, y, 0.03]], color: 'accent', width: 2, dashed: true, opacity, tags: ['z'] }],
    },
    {
      kind: 'labels',
      id: 'os-z-podpisy',
      items: [
        { key: 'zt', pos: [f.x(0) + 0.1, y + 0.45, 0], text: 'oś z (zob. 8.B10): kreska z stoi nad χ² = z²', style: 'muted', anchor: 'left', opacity },
        { key: 'zv', pos: [xz + 0.15, y + 0.45, 0], text: `z = ${fmtFixed(z, 3)}`, style: 'value', color: 'accent', anchor: 'left', opacity, tags: ['z'] },
      ],
    },
  ];
}

// ───────────────────────────── sceny bez nakładki (piaskownica, pułapki, zadania) ─────────────────────────────

export const FLAT_W = 20;
export const FLAT_H = 12;
const FLAT_CAM = flatCamera(FLAT_W, FLAT_H, [0, 0, 0]);
/** Paski wierszy po lewej; prawy górny róg zostaje dla tabeli-nakładki (tableOverlay). */
const SHARE_BAND = { x0: -6.5, x1: -0.3, y0: 1.2, y1: 5.4 };
const NULL_BAND: Band = { x0: -6.3, x1: 8.6, y0: -5.7, y1: 0.4 }; // lewy zapas na podpis wyniku przy χ² bliskim 0

/** Paski 100% dla wierszy: część „awaria” (pełna) i „bez awarii” (blada); przerywana kreska = wspólny odsetek awarii. */
export function shareActors(t: Table, id = 'udzialy', band = SHARE_BAND): ActorSpec[] {
  const s = sumsOf(t);
  const w = band.x1 - band.x0;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const ys = [band.y1 - 1.2, band.y1 - 2.6];
  for (let i = 0; i < 2; i++) {
    const n = s.rows[i];
    const share = n > 0 ? t[i][0] / n : 0;
    const a = Math.max(0.001, share * w);
    const b = Math.max(0.001, (1 - share) * w);
    items.push(
      { key: `a${i}`, pos: [band.x0 + a / 2, ys[i], 0], size: [a, 0.8, 0.1], color: ROW_COLORS[i], tags: [`w${i}`] },
      { key: `b${i}`, pos: [band.x0 + a + b / 2, ys[i], 0], size: [b, 0.8, 0.1], color: SOFT_COLORS[i], tags: [`w${i}`] },
    );
    labels.push(
      { key: `n${i}`, pos: [band.x0 - 0.3, ys[i] + 0.32, 0], text: ROW_NAMES[i], style: 'title', color: ROW_COLORS[i], anchor: 'right', keepLit: true },
      { key: `c${i}`, pos: [band.x0 - 0.3, ys[i] - 0.32, 0], text: `${fmtNum(t[i][0], 1)} / ${fmtNum(n, 1)}`, style: 'muted', anchor: 'right' },
    );
  }
  const pooled = s.total > 0 ? s.cols[0] / s.total : 0;
  const xp = band.x0 + pooled * w;
  labels.push(
    { key: 'title', pos: [band.x0, band.y1, 0], text: 'część wiersza z awarią', style: 'muted', anchor: 'left' },
    { key: 'pool', pos: [Math.min(band.x1 - 1.7, Math.max(band.x0 + 1.7, xp)), ys[1] - 0.8, 0], text: 'wspólny odsetek', style: 'muted', anchor: 'center' },
  );
  return [
    { kind: 'blocks', id: `${id}-paski`, shape: 'box', items },
    { kind: 'lines', id: `${id}-wspolny`, series: [{ key: 'p', points: [[xp, ys[1] - 0.55, 0.12], [xp, ys[0] + 0.55, 0.12]], color: 'ink', width: 2, dashed: true, tags: ['oczekiwane'] }] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Scena bez nakładki: paski wierszy + świat bez efektu z wynikiem `r` (gdy r ma liczbę). */
export function flatScene(t: Table, r: TestResult | null, caption: string, title = 'w kratkach: liczba (oczekiwana)'): SceneSpec {
  const actors: ActorSpec[] = [...shareActors(t)];
  if (r && Number.isFinite(r.statistic)) actors.push(...nullActors(FLAT_NULL_SPEC, r, NULL_BAND));
  return { camera: FLAT_CAM, actors, overlays: [tableOverlay(t, title)], caption };
}

/** Tabela-nakładka: zaobserwowane (w nawiasie oczekiwane) w każdej kratce. */
export function tableOverlay(t: Table, title: string): TableOverlay {
  const cells = cellsOf(t);
  const cell = (c: Cell): string => `${fmtNum(c.obs, 1)} (${fmtNum(c.exp, 1)})`;
  return {
    kind: 'table',
    id: 'tabela-nakladka',
    title,
    columns: [...COL_NAMES],
    rows: ROW_NAMES.map((n, i) => ({ header: n, cells: [{ text: cell(cells[i * 2]) }, { text: cell(cells[i * 2 + 1]) }] })),
  };
}

/** Wartość p testu chi-kwadrat / Fishera w tej lekcji: zawsze 4 miejsca (0,0213 i 0,0235 różnią się dopiero w tysięcznych). */
export const pText = (p: number): string => (!Number.isFinite(p) ? NO_VALUE : p < 0.0001 ? '< 0,0001' : fmtFixed(p, 4));
/** „p = 0,0213” albo „p < 0,0001” — jeden znak relacji. */
export const pIs = (p: number): string => (Number.isFinite(p) && p < 0.0001 ? `p ${pText(p)}` : `p = ${pText(p)}`);
