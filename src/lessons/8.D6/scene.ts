/**
 * Lekcja 8.D6 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — nitki testerów przez kolumny buildów (czas klatki), pomarańczowa łamana średnich buildów,
 *   MIDDLE — krok 1–2: szary odczyt z 8.D1; od kroku 3: nitki po odjęciu średniej testera (niebieskie) i wspólny spadek
 *            (pomarańczowy); od kroku Friedmana: mozaika rang w wierszu (testerzy w kolumnach, buildy w rzędach) i sumy rang,
 *   BOTTOM — od kroku 2 do świata bez efektu: pasek i tabela rozbicia sum kwadratów (potem pas zajmuje szablon).
 * Wszystkie id aktorów są stałe; to, co jeszcze się nie pojawiło, ma krycie 0.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { unitsPerPixel } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import { BANDS, CARD_AREA, CARD_CAMERA, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { fSf } from '../../stats/dist';
import { BUILDS, Y_DOMAIN, groupsF, meanOf, partsOfRows, rankMatrix, rankSums, type Parts } from './model';

export const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
export const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
/** Wartość p: trzy miejsca, poniżej 0,001 cztery, poniżej 0,0001 zapis naukowy („1,2 × 10⁻⁶”). */
export function fmtPx(p: number): string {
  if (p >= 0.001) return fmtP(p);
  if (!(p > 1e-99)) return '< 10⁻⁹⁹';
  if (p >= 0.0001) return fmtFixed(p, 4);
  let e = Math.floor(Math.log10(p));
  let m = Number((p / 10 ** e).toFixed(1));
  if (m >= 10) { m = 1; e += 1; }
  return `${fmtFixed(m, 1)} × 10${String(e).replace(/./g, (c) => SUP[c])}`;
}
/** Kamera płaska o tej samej skali (jednostek na piksel) co kroki karty, dla obszaru o dowolnym rozmiarze (pułapki, zadania). */
export const camFor = (area: { W: number; H: number }): CameraSpec => ({ mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: area.H * U, viewWidth: area.W * U });
export const buildName = (j: number): string => (j < BUILDS.length ? BUILDS[j] : `1.${5 + j}`);
/** Numer wersji zawsze ze słowem „build” (numer wersji, nie ułamek). */
export const buildLabel = (j: number): string => `build ${buildName(j)}`;

/** Prostokąt wykresu w pasie: marginesy w pikselach (od lewej, góry, dołu, prawej). */
export interface Box { band: Band; domain: [number, number]; left: number; top: number; bottom: number; right: number }
export const RAW_BOX: Box = { band: BANDS.top, domain: Y_DOMAIN, left: 100, top: 6, bottom: 28, right: 30 };
export const CEN_BOX: Box = { band: BANDS.middle, domain: [-1.2, 1.2], left: 100, top: 36, bottom: 6, right: 30 };

const widthPx = (b: Band): number => (b.x1 - b.x0) / U;
/** Punkt pasa: dx pikseli od lewej, dy od góry. */
export const at = (b: Band, dx: number, dy: number): [number, number] => [b.x0 + dx * U, b.y1 - dy * U];

export function geom(box: Box, k: number): { ax: number; yb: number; yt: number; x: (j: number) => number; y: (v: number) => number } {
  const w = widthPx(box.band);
  const first = box.left + 60;
  const last = w - box.right;
  const yb = box.band.y0 + box.bottom * U;
  const yt = box.band.y1 - box.top * U;
  return {
    ax: box.band.x0 + box.left * U,
    yb,
    yt,
    x: (j) => box.band.x0 + (k === 1 ? first : first + (j * (last - first)) / (k - 1)) * U,
    y: (v) => yb + ((v - box.domain[0]) / (box.domain[1] - box.domain[0])) * (yt - yb),
  };
}

/** Dziedzina osi czasu dla świata: całkowite granice wokół danych, rozpiętość co najmniej 6 ms (kreski osi okrągłe). */
export function rawDomain(x: ArrayLike<number>): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < x.length; i++) { lo = Math.min(lo, x[i]); hi = Math.max(hi, x[i]); }
  const mid = (lo + hi) / 2;
  const half = Math.max(3, Math.ceil((hi - lo) / 2) + 1);
  return [Math.floor(mid - half), Math.ceil(mid + half)];
}

/** Dziedzina osi odchyleń: ±1,2 ms albo szerzej, gdy dane tego wymagają. */
export function centerDomain(rows: ReadonlyArray<ArrayLike<number>>): [number, number] {
  let m = 0;
  for (const r of rows) {
    const mu = meanOf(r);
    for (let j = 0; j < r.length; j++) m = Math.max(m, Math.abs(r[j] - mu));
  }
  const h = Math.max(1.2, Math.ceil(m * 2) / 2 + 0.2);
  return [-h, h];
}

// ───────────────────────────── TOP: nitki ─────────────────────────────

export function rawActors(rows: ReadonlyArray<ArrayLike<number>>, box: Box = RAW_BOX, id = ''): ActorSpec[] {
  const k = rows[0].length;
  const g = geom(box, k);
  const nodes = rows.length <= 12;
  const lines: LineSeries[] = rows.map((r, i) => ({ key: `n${i}`, points: Array.from(r, (v, j) => [g.x(j), g.y(v), 0.02] as Vec3), color: 'ink', width: 2, opacity: 0.85, tags: ['nitki'] }));
  const means: Vec3[] = Array.from({ length: k }, (_, j) => [g.x(j), g.y(meanOf(rows.map((r) => r[j]))), 0.05]);
  lines.push({ key: 'srednie', points: means, color: 'orange', width: 4, tags: ['buildy'] });
  const items: BlockItem[] = [];
  if (nodes) rows.forEach((r, i) => Array.from(r).forEach((v, j) => items.push({ key: `w${i}-${j}`, pos: [g.x(j), g.y(v), 0.03], size: 0.16, color: 'neutral', tags: ['nitki'] })));
  const names: LabelItem[] = Array.from({ length: k }, (_, j) => ({ key: `b${j}`, pos: [g.x(j), g.yb - 10 * U, 0], text: buildLabel(j), style: 'normal', anchor: 'center', keepLit: true }));
  return [
    { kind: 'axis', id: `${id}os-y`, from: [g.ax, g.yb, 0], to: [g.ax, g.yt, 0], ticks: axisTicks(box.domain, 4, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
    { kind: 'lines', id: `${id}nitki`, series: lines },
    { kind: 'blocks', id: `${id}wezly`, shape: 'sphere', items },
    { kind: 'labels', id: `${id}nazwy`, items: names },
  ];
}

// ───────────────────────────── MIDDLE: odjęcie średniej testera ─────────────────────────────

export interface CenterLook {
  /** Postęp zjazdu nitek z położenia surowego (0) na wspólną oś (1). */
  move: number;
  /** Krycie całego wykresu odchyleń i krycie łamanej wspólnego spadku. */
  opacity: number;
  avg: number;
}

export function centeredActors(rows: ReadonlyArray<ArrayLike<number>>, look: CenterLook, cbox: Box = CEN_BOX, rbox: Box = RAW_BOX, id = ''): ActorSpec[] {
  const k = rows[0].length;
  const box: Box = { ...cbox, domain: centerDomain(rows) };
  const g = geom(box, k);
  const gr = geom(rbox, k);
  const grand = meanOf(rows.map((r) => meanOf(r)));
  const lines: LineSeries[] = rows.map((r, i) => {
    const mu = meanOf(r);
    return { key: `c${i}`, points: Array.from(r, (v, j) => [g.x(j), lerp(gr.y(v), g.y(v - mu), look.move), 0.02] as Vec3), color: 'blue', width: 2, opacity: 0.75 * look.opacity, tags: ['reszta'] };
  });
  const condMeans = Array.from({ length: k }, (_, j) => meanOf(rows.map((r) => r[j])));
  lines.push({ key: 'wspolny', points: condMeans.map((m, j) => [g.x(j), g.y(m - grand), 0.05] as Vec3), color: 'orange', width: 5, opacity: look.avg * look.opacity, tags: ['buildy'] });
  lines.push({ key: 'zero', points: [[g.ax, g.y(0), 0.01], [g.x(k - 1) + 8 * U, g.y(0), 0.01]], color: 'muted', width: 1, dashed: true, opacity: look.opacity });
  return [
    { kind: 'axis', id: `${id}cn-os`, from: [g.ax, g.yb, 0], to: [g.ax, g.yt, 0], ticks: axisTicks(box.domain, 3, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'odchylenie od średniej (ms)', opacity: look.opacity },
    { kind: 'lines', id: `${id}cn-nitki`, series: lines },
  ];
}

// ───────────────────────────── MIDDLE: szary odczyt z 8.D1 ─────────────────────────────

export function grayActors(p: Parts, opacity: number): ActorSpec[] {
  const g = groupsF(p);
  const pv = fSf(g.F, p.dfCond, g.df2);
  const lines = [`odczyt z 8.D1 (bez testerów):`, `F = ${fmtFixed(g.F, 2)}, p = ${fmtPx(pv)}`, `szum wewnątrz grup = ${fmtFixed(g.within, 2)}`];
  const band = BANDS.middle;
  const items: LabelItem[] = lines.map((text, i) => ({ key: `g${i}`, pos: at(band, 8, 18 + i * 26).concat(0) as Vec3, text, style: 'value', color: 'neutral', anchor: 'left', opacity }));
  return [{ kind: 'labels', id: 'szary', items }];
}

// ───────────────────────────── MIDDLE: mozaika rang ─────────────────────────────

export interface RankLook {
  /** Krycie rang każdego testera (0…1) i krycie sum rang. */
  perTester: number[];
  sums: number;
}

export function rankActors(rows: ReadonlyArray<ArrayLike<number>>, look: RankLook): ActorSpec[] {
  const k = rows[0].length;
  const band = BANDS.middle;
  const ranks = rankMatrix(rows);
  const sums = rankSums(rows);
  const tiles: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const rowY = (j: number): number => 40 + j * 21;
  const colX = (i: number): number => 96 + i * 25;
  ranks.forEach((r, i) => {
    const op = look.perTester[i] ?? 0;
    labels.push({ key: `t${i}`, pos: at(band, colX(i), 17).concat(0) as Vec3, text: `T${i + 1}`, style: 'muted', anchor: 'center', opacity: op });
    r.forEach((v, j) => {
      tiles.push({ key: `k${i}-${j}`, pos: [...at(band, colX(i), rowY(j)), 0] as Vec3, size: [16 * U, 16 * U, 0.05], color: 'neutral', opacity: 0.45 * op, tags: ['rangi'] });
      labels.push({ key: `r${i}-${j}`, pos: at(band, colX(i), rowY(j)).concat(0.1) as Vec3, text: fmtNum(v, 1), style: 'normal', anchor: 'center', opacity: op, tags: ['rangi'] });
    });
  });
  for (let j = 0; j < k; j++) {
    labels.push({ key: `b${j}`, pos: at(band, 6, rowY(j)).concat(0) as Vec3, text: buildLabel(j), style: 'normal', anchor: 'left', opacity: look.sums });
    labels.push({ key: `s${j}`, pos: at(band, colX(ranks.length - 1) + 20, rowY(j)).concat(0) as Vec3, text: fmtNum(sums[j], 1), style: 'value', anchor: 'left', opacity: look.sums, tags: ['rangi'] });
  }
  labels.push({ key: 'sh', pos: at(band, colX(ranks.length - 1) + 20, 17).concat(0) as Vec3, text: 'suma', style: 'muted', anchor: 'left', opacity: look.sums });
  return [{ kind: 'blocks', id: 'rangi-kafle', shape: 'box', items: tiles }, { kind: 'labels', id: 'rangi-opis', items: labels }];
}

// ───────────────────────────── BOTTOM: rozbicie sum kwadratów ─────────────────────────────

export function ssActors(p: Parts, opacity: number): ActorSpec[] {
  const band = BANDS.bottom;
  const barW = 600;
  const parts: Array<{ key: string; label: string; ss: number; color: 'neutral' | 'orange' | 'blue' }> = [
    { key: 'testerzy', label: 'testerzy (różnice między ludźmi)', ss: p.ssSubj, color: 'neutral' },
    { key: 'buildy', label: 'buildy (to, co chcemy zmierzyć)', ss: p.ssCond, color: 'orange' },
    { key: 'reszta', label: 'reszta (nitki nie są równoległe)', ss: p.ssErr, color: 'blue' },
  ];
  const segs: BlockItem[] = [];
  const chips: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: at(band, 0, 10).concat(0) as Vec3, text: 'rozrzut całkowity = testerzy + buildy + reszta', style: 'title', anchor: 'left', opacity, keepLit: true }];
  let x = 0;
  parts.forEach((q, i) => {
    const w = (q.ss / p.ssTotal) * barW;
    segs.push({ key: q.key, pos: [...at(band, x + w / 2, 48), 0] as Vec3, size: [Math.max(w * U, 0.02), 30 * U, 0.05], color: q.color, opacity, tags: [q.key] });
    x += w;
    const dy = 104 + i * 30;
    chips.push({ key: q.key, pos: [...at(band, 14, dy), 0] as Vec3, size: [14 * U, 14 * U, 0.05], color: q.color, opacity, tags: [q.key] });
    labels.push({ key: `n${i}`, pos: at(band, 30, dy).concat(0) as Vec3, text: q.label, style: 'value', anchor: 'left', opacity, tags: [q.key] });
    labels.push({ key: `v${i}`, pos: at(band, barW, dy).concat(0) as Vec3, text: `${fmtFixed(q.ss, 2)} (${fmtPct(q.ss / p.ssTotal, 1)})`, style: 'value', anchor: 'right', color: q.color === 'neutral' ? 'ink' : q.color, opacity, tags: [q.key] });
  });
  labels.push({ key: 'nc', pos: at(band, 30, 194).concat(0) as Vec3, text: 'całkowita', style: 'value', anchor: 'left', opacity });
  labels.push({ key: 'vc', pos: at(band, barW, 194).concat(0) as Vec3, text: `${fmtFixed(p.ssTotal, 2)} (${fmtPct(1, 0)})`, style: 'value', anchor: 'right', opacity });
  return [{ kind: 'blocks', id: 'ss-pasek', shape: 'box', items: segs }, { kind: 'blocks', id: 'ss-znaczki', shape: 'box', items: chips }, { kind: 'labels', id: 'ss-opis', items: labels }];
}

// ───────────────────────────── całość ─────────────────────────────

export interface Look {
  /** Krycie szarego odczytu z 8.D1 i tabeli rozbicia (BOTTOM). */
  gray: number;
  ss: number;
  center: CenterLook;
  rank: RankLook;
}

export const HIDDEN: Look = { gray: 1, ss: 0, center: { move: 1, opacity: 0, avg: 0 }, rank: { perTester: [], sums: 0 } };

export function stepActors(rows: ReadonlyArray<ArrayLike<number>>, look: Look): ActorSpec[] {
  const p = partsOfRows(rows);
  const rank: RankLook = { perTester: rows.map((_, i) => look.rank.perTester[i] ?? 0), sums: look.rank.sums };
  return [...rawActors(rows), ...grayActors(p, look.gray), ...centeredActors(rows, look.center), ...rankActors(rows, rank), ...ssActors(p, look.ss)];
}
