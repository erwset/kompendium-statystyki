/**
 * Lekcja 8.D8 — kluczowy obraz karty i sceny pomocnicze.
 *   lewa kolumna (TOP + MIDDLE) — mozaika 600 klocków-awarii: szerokość kolumny ∝ suma kolumny (10 / 6 / 4 klocki
 *       w rzędzie), więc wysokość stosu ∝ odsetek z kolumny, a gdyby nie było związku, wszystkie stosy wiersza miałyby
 *       tę samą wysokość ∝ suma wiersza (kreska „tu byłoby”). Od kroku reszt — podbarwienie resztami skorygowanymi.
 *   pas BOTTOM przed światem bez związku — odsetki z wiersza (krok 1), tabela oczekiwana w tym samym układzie
 *       (kroki 2–4) i „termometr” chi-kwadrat 0–40 z granicą 5% (od kroku 3). Potem pas należy do szablonu.
 * Sceny bez nakładki (piaskownica, pułapki, zadania): siatka reszt, paski odsetków z wiersza, świat bez związku.
 */
import { clamp01, ease } from '../../engine/anim';
import { NO_VALUE, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { chi2Null, nullActors, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, TableOverlay } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { CHI_MAX, cellsOf, chiCritical, sumsOf, type Cell, type Table } from './model';

export const ROW_NAMES = ['słaby', 'średni', 'mocny'];
export const COL_NAMES = ['pamięć', 'GPU', 'sieć'];
export const MERGED_COLS = ['pamięć', 'GPU lub sieć'];
export const cellName = (c: { i: number; j: number }, cols: readonly string[] = COL_NAMES): string => `${ROW_NAMES[c.i]}/${cols[c.j]}`;

// ───────────────────────────── teksty liczb ─────────────────────────────

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
/** „3,8 × 10⁻⁷” (dla bardzo małych p); powyżej 0,001 — zwykły zapis. */
export function fmtSci(x: number, digits = 1): string {
  if (!Number.isFinite(x)) return NO_VALUE;
  if (x < 1e-300) return '< 10⁻³⁰⁰'; // p = 0 w arytmetyce komputera (log10(0) = −∞)
  if (x >= 0.001) return fmtFixed(x, 4);
  let e = Math.floor(Math.log10(x));
  let m = x / 10 ** e;
  if (Number(m.toFixed(digits)) >= 10) { m /= 10; e += 1; }
  return `${fmtFixed(m, digits)} × 10${String(e).split('').map((ch) => SUP[ch]).join('')}`;
}
/** „p = 0,0213”, „p = 3,8 × 10⁻⁷” */
export const pIs = (p: number): string => {
  const t = fmtSci(p);
  return t.startsWith('<') ? `p ${t}` : `p = ${t}`;
};
/** Reszta skorygowana ze znakiem, 2 miejsca („+5,00”, „−3,27”). */
export const fmtAdj = (r: number): string => (Number.isFinite(r) ? fmtSigned(r, 2) : NO_VALUE);

// ───────────────────────────── kluczowy obraz karty ─────────────────────────────

const ROW_LABEL_X = -11.2;
const GRID_X0 = -8.9;
const BLOCK_W = 0.46;
const COL_GAP = 0.25;
const ROW_PITCH = 0.235;
const ROW_GAP = 0.3;
const TOP_Y = 8.55;
const HEAD_Y = 9.0;
/** Pas BOTTOM przed światem bez związku. */
const EXP_TOP = -2.5;
const EXP_PITCH = 0.18;
const EXP_GAP = 0.25;
const TH_X0 = 2.0;
const TH_X1 = 10.2;
const TH_Y = -7.6;

export interface KeyOptions {
  /** krycie kresek „tu byłoby, gdyby nie było związku” */
  dash: number;
  /** drugi podpis w komórce: wkład albo reszta skorygowana */
  second: 'none' | 'contrib' | 'adj';
  secondOpacity: number;
  /** postęp podbarwienia resztami (0…1) */
  tint: number;
  /** próg reszty z poprawką (obrys accent) */
  threshold: number;
  /** pas BOTTOM: odsetki z wiersza / tabela oczekiwana / nic */
  bottom: 'pct' | 'exp' | 'none';
  /** postęp „termometru” (0 = ukryty) */
  thermo: number;
  /** wyróżnienie 4 „wolnych” komórek (0…1) */
  free: number;
}

/** Geometria mozaiki: klocków w rzędzie dla kolumn, lewe krawędzie kolumn, podstawy i wysokości pasów. */
function geometry(t: Table, pitch: number, top: number, gap: number, expOnly: boolean) {
  const s = sumsOf(t);
  const unit = s.total / 20;
  const bpr = s.cols.map((c) => Math.max(1, Math.round(c / unit)));
  const x0: number[] = [];
  let x = GRID_X0;
  bpr.forEach((b) => { x0.push(x); x += b * BLOCK_W + COL_GAP; });
  const cells = cellsOf(t);
  const base: number[] = [];
  const height: number[] = [];
  let y = top;
  t.forEach((row, i) => {
    let rows = 0;
    row.forEach((_, j) => {
      const c = cells[i * row.length + j];
      rows = Math.max(rows, c.exp / bpr[j], expOnly ? 0 : Math.ceil(c.obs / bpr[j]));
    });
    height.push(rows * pitch);
    base.push(y - rows * pitch);
    y = y - rows * pitch - gap;
  });
  return { s, bpr, x0, base, height, cells, w: (j: number) => bpr[j] * BLOCK_W };
}

const tintColor = (adj: number): Color => (adj >= 0 ? 'orange' : 'blue');
const tintOpacity = (adj: number): number => 0.2 + 0.8 * Math.min(1, Math.abs(adj) / 5);

export function keyImage(t: Table, o: KeyOptions): ActorSpec[] {
  const g = geometry(t, ROW_PITCH, TOP_Y, ROW_GAP, false);
  const items: BlockItem[] = [];
  const dashes: LineSeries[] = [];
  const frames: LineSeries[] = [];
  const labels: LabelItem[] = COL_NAMES.map((n, j) => ({ key: `h${j}`, pos: [g.x0[j] + g.w(j) / 2, HEAD_Y, 0], text: n, style: 'title', anchor: 'center', keepLit: true }));
  ROW_NAMES.forEach((n, i) => {
    const mid = g.base[i] + g.height[i] / 2;
    labels.push(
      { key: `r${i}`, pos: [ROW_LABEL_X, mid + 0.25, 0], text: n, style: 'title', anchor: 'left', keepLit: true },
      { key: `rs${i}`, pos: [ROW_LABEL_X, mid - 0.35, 0], text: fmtInt(g.s.rows[i]), style: 'muted', anchor: 'left' },
    );
  });
  for (const c of g.cells) {
    const b = g.bpr[c.j];
    const x0 = g.x0[c.j];
    const base = g.base[c.i];
    const tag = `k${c.i}${c.j}`;
    const p = ease(clamp01(o.tint));
    for (let k = 0; k < c.obs; k++) {
      const col = k % b;
      const row = Math.floor(k / b);
      items.push({
        key: `${tag}-${k}`,
        pos: [x0 + (col + 0.5) * BLOCK_W, base + (row + 0.5) * ROW_PITCH, 0],
        size: [BLOCK_W * 0.86, ROW_PITCH * 0.78, 0.05],
        color: p > 0 ? tintColor(c.adj) : 'orange',
        opacity: 1 - p + p * tintOpacity(c.adj),
        tags: [tag],
      });
    }
    const ye = base + (c.exp / b) * ROW_PITCH;
    dashes.push({ key: tag, points: [[x0 - 0.05, ye, 0.1], [x0 + g.w(c.j) + 0.05, ye, 0.1]], color: 'ink', width: 2, dashed: true, opacity: o.dash, tags: ['oczekiwane'] });
    const yt = base + Math.max(Math.ceil(c.obs / b) * ROW_PITCH, ye - base) + 0.06;
    const fx0 = x0 - 0.07;
    const fx1 = x0 + g.w(c.j) + 0.07;
    const over = Math.abs(c.adj) > o.threshold ? p : 0;
    frames.push({ key: tag, points: [[fx0, base - 0.06, 0.12], [fx1, base - 0.06, 0.12], [fx1, yt, 0.12], [fx0, yt, 0.12], [fx0, base - 0.06, 0.12]], color: 'accent', width: 3, opacity: over, tags: ['reszta'] });
    labels.push({ key: `n${tag}`, pos: [x0, base + 0.4, 0], text: fmtInt(c.obs), style: 'value', anchor: 'left', tags: [tag] });
    const second = o.second === 'contrib' ? fmtFixed(c.contrib, 1) : o.second === 'adj' ? fmtAdj(c.adj) : '';
    const wide = g.w(c.j) >= 3.5;
    labels.push({
      key: `w${tag}`,
      pos: wide ? [x0 + g.w(c.j), base + 0.4, 0] : [x0, base + 1.15, 0],
      text: second || '·',
      style: 'normal',
      color: o.second === 'adj' ? tintColor(c.adj) : 'accent',
      anchor: wide ? 'right' : 'left',
      opacity: second ? o.secondOpacity : 0,
      tags: [o.second === 'adj' ? 'reszta' : 'wklad'],
    });
  }
  return [
    { kind: 'blocks', id: 'mozaika', shape: 'box', items },
    { kind: 'lines', id: 'mozaika-oczekiwane', series: dashes },
    { kind: 'lines', id: 'mozaika-obrysy', series: frames },
    { kind: 'labels', id: 'mozaika-podpisy', items: labels },
    ...bottomActors(t, o),
  ];
}

/** Pas BOTTOM przed światem bez związku: odsetki z wiersza albo tabela oczekiwana + termometr. */
function bottomActors(t: Table, o: KeyOptions): ActorSpec[] {
  const g = geometry(t, EXP_PITCH, EXP_TOP, EXP_GAP, true);
  const show = o.bottom !== 'none' ? 1 : 0;
  const isExp = o.bottom === 'exp' ? 1 : 0;
  const labels: LabelItem[] = [
    { key: 'title', pos: [ROW_LABEL_X, -1.75, 0], text: o.bottom === 'pct' ? 'odsetki z wiersza (każdy wiersz = 100%)' : 'gdyby nie było związku: tabela oczekiwana', style: 'muted', anchor: 'left', opacity: show },
  ];
  const outline: LineSeries[] = [];
  const free: BlockItem[] = [];
  ROW_NAMES.forEach((n, i) => labels.push({ key: `r${i}`, pos: [ROW_LABEL_X, g.base[i] + g.height[i] / 2, 0], text: n, style: 'normal', anchor: 'left', opacity: show }));
  for (const c of g.cells) {
    const x0 = g.x0[c.j];
    const x1 = x0 + g.w(c.j);
    const y0 = g.base[c.i];
    const y1 = y0 + g.height[c.i];
    outline.push({ key: `${c.i}${c.j}`, points: [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, 0]], color: 'ink', width: 2, opacity: isExp, tags: ['oczekiwane'] });
    const isFree = c.i < t.length - 1 && c.j < t[0].length - 1;
    free.push({ key: `f${c.i}${c.j}`, pos: [(x0 + x1) / 2, (y0 + y1) / 2, -0.05], size: [x1 - x0 - 0.06, y1 - y0 - 0.06, 0.02], color: isFree ? 'highlight' : 'grid', opacity: isExp * o.free * (isFree ? 0.55 : 0.25), tags: isFree ? ['wolne'] : [] });
    const text = o.bottom === 'pct' ? fmtPct(c.obs / g.s.rows[c.i], 1) : fmtNum(c.exp, 1);
    labels.push({ key: `c${c.i}${c.j}`, pos: [(x0 + x1) / 2, (y0 + y1) / 2, 0.05], text, style: o.bottom === 'pct' ? 'normal' : 'value', anchor: 'center', opacity: show, tags: o.bottom === 'exp' ? ['oczekiwane'] : [] });
  }
  const yTot = g.base[t.length - 1] - 0.45;
  g.s.cols.forEach((c, j) => labels.push({ key: `t${j}`, pos: [g.x0[j] + g.w(j) / 2, yTot, 0], text: o.bottom === 'pct' ? fmtPct(c / g.s.total, 1) : fmtInt(c), style: 'muted', anchor: 'center', opacity: show }));
  labels.push({ key: 'tr', pos: [ROW_LABEL_X, yTot, 0], text: 'razem', style: 'muted', anchor: 'left', opacity: show });
  return [
    { kind: 'blocks', id: 'oczek-wolne', shape: 'box', items: free },
    { kind: 'lines', id: 'oczek-obrysy', series: outline },
    { kind: 'labels', id: 'oczek-podpisy', items: labels },
    ...thermometer(t, o.thermo),
  ];
}

/** Termometr: suma wkładów na osi 0–40, segment na komórkę (kolejno), kreska granicy 5%. */
function thermometer(t: Table, progress: number): ActorSpec[] {
  const cells = cellsOf(t);
  const show = progress > 0 ? 1 : 0;
  const sx = (v: number): number => TH_X0 + (Math.min(v, CHI_MAX) / CHI_MAX) * (TH_X1 - TH_X0);
  const items: BlockItem[] = [];
  let acc = 0;
  let shown = 0;
  cells.forEach((c, k) => {
    const f = ease(clamp01(progress * cells.length - k));
    const w = (sx(acc + c.contrib) - sx(acc)) * f;
    items.push({ key: `s${k}`, pos: [sx(acc) + w / 2, TH_Y + 0.55, 0], size: [Math.max(0.001, w - 0.03), 0.5, 0.05], color: 'accent', opacity: show * (k % 2 === 0 ? 1 : 0.6), tags: ['wklad'] });
    acc += c.contrib;
    shown += c.contrib * f;
  });
  const crit = chiCritical((t.length - 1) * (t[0].length - 1));
  return [
    { kind: 'axis', id: 'termometr-os', from: [TH_X0, TH_Y, 0], to: [TH_X1, TH_Y, 0], ticks: axisTicks([0, CHI_MAX], 4, (v) => fmtInt(v)), opacity: show },
    { kind: 'blocks', id: 'termometr', shape: 'box', items },
    { kind: 'lines', id: 'termometr-granica', series: [{ key: 'g', points: [[sx(crit), TH_Y, 0.1], [sx(crit), TH_Y + 1.9, 0.1]], color: 'ink', width: 2, dashed: true, opacity: show }] },
    {
      kind: 'labels',
      id: 'termometr-podpisy',
      items: [
        { key: 'title', pos: [TH_X0, -1.75, 0], text: 'termometr: suma wkładów', style: 'muted', anchor: 'left', opacity: show },
        { key: 'g', pos: [sx(crit), TH_Y + 2.25, 0], text: `granica 5%: ${fmtFixed(crit, 2)}`, style: 'muted', anchor: 'left', opacity: show },
        { key: 'v', pos: [Math.max(sx(shown), TH_X0 + 5.9), TH_Y + 1.5, 0], text: `chi-kwadrat = ${fmtFixed(shown, 1)}`, style: 'value', color: 'accent', anchor: 'right', opacity: show, tags: ['chi'] },
      ],
    },
  ];
}

// ───────────────────────────── sceny bez nakładki ─────────────────────────────

export const FLAT_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13, viewWidth: 20 };
export const SANDBOX_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 20 };

const FLAT_NULL = chi2Null({
  domain: (r) => [0, Math.max(15, 10 * Math.ceil((1.15 * (Number.isFinite(r.statistic) ? r.statistic : 0)) / 10))],
  axisTitle: 'miara chi-kwadrat',
});
/** Świat bez związku w scenie bez nakładki (gdy wynik istnieje). */
export const flatNull = (r: TestResult, band: Band): ActorSpec[] => (Number.isFinite(r.statistic) ? nullActors(FLAT_NULL, r, band) : []);

/** Siatka reszt skorygowanych: barwa = znak, nasycenie = wielkość, obrys accent ponad progiem. */
export function residualGrid(t: Table, band: Band, threshold: number, cols: readonly string[] = COL_NAMES, id = 'reszty'): ActorSpec[] {
  const cells = cellsOf(t);
  const nc = t[0].length;
  const labelW = 1.9;
  const cw = (band.x1 - band.x0 - labelW) / nc;
  const ch = (band.y1 - band.y0 - 0.7) / t.length;
  const items: BlockItem[] = [];
  const frames: LineSeries[] = [];
  const labels: LabelItem[] = cols.map((n, j) => ({ key: `h${j}`, pos: [band.x0 + labelW + (j + 0.5) * cw, band.y1 - 0.3, 0], text: n, style: 'muted', anchor: 'center' }));
  ROW_NAMES.forEach((n, i) => labels.push({ key: `r${i}`, pos: [band.x0, band.y1 - 0.7 - (i + 0.5) * ch, 0], text: n, style: 'muted', anchor: 'left' }));
  for (const c of cells) {
    const cx = band.x0 + labelW + (c.j + 0.5) * cw;
    const cy = band.y1 - 0.7 - (c.i + 0.5) * ch;
    const ok = Number.isFinite(c.adj);
    items.push({ key: `${c.i}${c.j}`, pos: [cx, cy, 0], size: [cw - 0.12, ch - 0.12, 0.05], color: ok ? tintColor(c.adj) : 'grid', opacity: ok ? tintOpacity(c.adj) : 0.3 });
    const x0 = cx - cw / 2 + 0.02;
    const x1 = cx + cw / 2 - 0.02;
    const y0 = cy - ch / 2 + 0.02;
    const y1 = cy + ch / 2 - 0.02;
    frames.push({ key: `${c.i}${c.j}`, points: [[x0, y0, 0.1], [x1, y0, 0.1], [x1, y1, 0.1], [x0, y1, 0.1], [x0, y0, 0.1]], color: 'accent', width: 3, opacity: ok && Math.abs(c.adj) > threshold ? 1 : 0 });
    labels.push({ key: `v${c.i}${c.j}`, pos: [cx, cy, 0.1], text: fmtAdj(c.adj), style: 'value', anchor: 'center' });
  }
  return [
    { kind: 'blocks', id: `${id}-pola`, shape: 'box', items },
    { kind: 'lines', id: `${id}-obrysy`, series: frames },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Paski 100% dla wierszy: części rodzajów (pamięć pomarańczowa, dalej coraz bledsze). */
export function shareBars(t: Table, band: Band, cols: readonly string[] = COL_NAMES, id = 'odsetki', title = 'odsetki z wiersza'): ActorSpec[] {
  const s = sumsOf(t);
  const colors: Color[] = ['orange', 'orangeSoft', 'blueSoft'];
  const labelW = 1.9;
  const w = band.x1 - band.x0 - labelW;
  const rowH = (band.y1 - band.y0 - 1.3) / t.length;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'title', pos: [band.x0, band.y1 - 0.3, 0], text: title, style: 'muted', anchor: 'left' }];
  t.forEach((row, i) => {
    const y = band.y1 - 0.8 - (i + 0.5) * rowH;
    let x = band.x0 + labelW;
    labels.push({ key: `r${i}`, pos: [band.x0, y, 0], text: ROW_NAMES[i], style: 'muted', anchor: 'left' });
    row.forEach((v, j) => {
      const share = s.rows[i] > 0 ? v / s.rows[i] : 0;
      const len = Math.max(0.001, share * w);
      items.push({ key: `${i}${j}`, pos: [x + len / 2, y, 0], size: [Math.max(0.001, len - 0.04), rowH * 0.62, 0.05], color: colors[j] });
      if (len >= 1.9) labels.push({ key: `v${i}${j}`, pos: [x + len / 2, y, 0.1], text: fmtPct(share, 1), style: 'normal', anchor: 'center' });
      x += len;
    });
  });
  labels.push({ key: 'legend', pos: [band.x0 + labelW, band.y0 + 0.2, 0], text: `od lewej: ${cols.join(', ')}`, style: 'muted', anchor: 'left' });
  return [
    { kind: 'blocks', id: `${id}-paski`, shape: 'box', items },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Nakładka: zaobserwowane (oczekiwane) w każdej komórce. */
export function tableOverlay(t: Table, cols: readonly string[] = COL_NAMES, title = 'zaobserwowane (oczekiwane)'): TableOverlay {
  const cells = cellsOf(t);
  const nc = t[0].length;
  const cell = (c: Cell): string => `${fmtInt(c.obs)} (${c.exp > 0 ? fmtNum(c.exp, 1) : NO_VALUE})`;
  return {
    kind: 'table',
    id: 'tabela-nakladka',
    title,
    columns: [...cols],
    rows: t.map((_, i) => ({ header: ROW_NAMES[i], cells: cells.slice(i * nc, (i + 1) * nc).map((c) => ({ text: cell(c) })) })),
  };
}

