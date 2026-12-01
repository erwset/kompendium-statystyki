/**
 * Lekcja 3.4 — obraz: pula (lewa góra), tacka próby (prawa góra), histogram liczby awarii w próbie (dół).
 * Czyste funkcje: opis → SceneSpec. Kamera ortograficzna, obszar ok. 684 × 631 px.
 *
 * Aktorzy (stałe id, w każdym obrazie): 'miejsca' (puste pola puli i tacki, obrys `muted`), 'sesje' (klocek = sesja,
 * klucz = numer sesji w puli — wylosowana sesja jedzie z puli na tackę), 'slupki' (histogram: dane albo wzór),
 * 'linie' (obrysy: ciągły — bez zwracania, przerywany — ze zwracaniem; średnia i ± odchylenie; próbki legendy),
 * 'os' i 'podpisy'.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, LiveFormula, SceneSpec, Vec3 } from '../../engine/types';
import { binPmf, binSd, factor, hyperPmf, meanOf, round } from './model';

// ───────────────────────────── odmiany i składniki ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const przegladow = (n: number): string => fmtCount(n, 'przegląd', 'przeglądy', 'przeglądów');
/** „z 1 awarią", „z 6 awariami" */
export const awariami = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'awarią' : 'awariami'}`;
/** Dopełniacz: „co najmniej 6 awarii". */
export const awariiD = (n: number): string => `${fmtInt(n)} awarii`;

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

/** Odchylenie dwumianowe, czynnik części puli i ich iloczyn — rachunek z pokazanych liczb (3 i 4 miejsca). */
export function sdFormulas(N: number, K: number, n: number): LiveFormula[] {
  const p = K / N;
  const sdB = round(binSd(N, K, n), 3);
  const f = round(factor(N, n), 4);
  const sdH = sdB * f;
  return [
    {
      result: term('odchylenie dwumianowe', sdB, fmtFixed(sdB, 3), 'dwum'),
      expr: ['pierwiastek z (', term('wielkość próby n', n, fmtInt(n)), '×', term('udział awarii w puli p', p, fmtNum(p, 4)), '×', term('(1 − p)', 1 - p, fmtNum(1 - p, 4)), ')'],
    },
    {
      result: term('czynnik części puli', f, fmtFixed(f, 4), 'czynnik'),
      expr: ['pierwiastek z (', term('(N − n)', N - n, fmtInt(N - n)), '/', term('(N − 1)', N - 1, fmtInt(N - 1)), ')'],
    },
    { result: term('odchylenie bez zwracania', sdH, fmtFixed(sdH, 3), 'hiper'), expr: [term('odchylenie dwumianowe', sdB, fmtFixed(sdB, 3), 'dwum'), '×', term('czynnik części puli', f, fmtFixed(f, 4), 'czynnik')] },
  ];
}

// ───────────────────────────── układ ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 24, viewWidth: 25 };

const POOL = { x0: -11, y0: 7.6, d: 0.95, cols: 6, size: 0.78 };
const TRAY = { x0: -2.2, y0: 6.9, dx: 1.05, dy: 1.15, cols: 10, slots: 20, size: 0.78 };
/** Histogram: oś od HX0 do HX1, linia bazowa HY0, wysokość HH. */
export const HIST = { x0: -11, x1: 12, y0: -9.2, h: 7.1 };
const COL_X = 1.0;
const COL_Y = [-2.4, -3.2, -4.0];
const LEG_Y = [-5.0, -5.8, -6.6];

export const poolPos = (i: number): Vec3 => [POOL.x0 + (i % POOL.cols) * POOL.d, POOL.y0 - Math.floor(i / POOL.cols) * POOL.d, 0.3];
export const trayPos = (j: number): Vec3 => [TRAY.x0 + (j % TRAY.cols) * TRAY.dx, TRAY.y0 - Math.floor(j / TRAY.cols) * TRAY.dy, 0.3];

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface HistLook {
  /** Pula, wyróżnione i próba dla obrysów ze wzoru. */
  N: number;
  K: number;
  n: number;
  /** Ostatni koszyk osi (0…kMax). */
  kMax: number;
  /** Liczba przeglądów, na którą skalujemy obrysy (słupki ze wzoru = przeglądy × szansa). */
  reps: number;
  /** Dane: ile przeglądów w każdym koszyku (brak = bez słupków danych). */
  totals?: readonly number[];
  /** Słupki ze wzoru (bez zwracania) zamiast danych. */
  theoryBars?: boolean;
  /** Krycie obrysów 0…1 (0 = bez obrysów). */
  outlines: number;
  /** Koszyki od tego numeru pomarańczowe. */
  tailFrom?: number;
  /** Średnia i ± odchylenie obu modeli nad histogramem. */
  marks?: { sdH: number; sdB: number };
  /** Legenda obrysów (od kroku, w którym pada nazwa rozkładu). */
  legend?: boolean;
  /** Stała skala wysokości (liczba przeglądów odpowiadająca pełnej wysokości) — bez niej z danych i wzoru. */
  top?: number;
  /** Tytuł osi. */
  axisTitle?: string;
}

export interface Look {
  /** Flagi awarii sesji puli (rysujemy siatkę 6 × 10). */
  pool: ArrayLike<number>;
  /** Numery sesji leżących na tacce (po kolei). */
  tray: readonly number[];
  /** Numery sesji wyjętych z puli, których nie ma na tacce (krok 5: próba większa niż tacka). */
  out?: readonly number[];
  /** Sesja w locie: numer, miejsce na tacce, postęp 0…1. */
  flying?: { idx: number; slot: number; s: number };
  /** Krycie klocków puli (duża pula: rysunek tylko dla przykładu). */
  poolOpacity?: number;
  poolTitle: string;
  poolReading: string;
  trayTitle: string;
  trayReading?: string;
  trayNote?: string;
  hist: HistLook;
  /** Podpisy w prawej kolumnie nad histogramem (do trzech). */
  side?: Array<{ text: string; tag?: string }>;
  caption: string;
}

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

/** Wysokość skali histogramu: największy słupek danych albo wzoru (oba modele) z zapasem. */
export function histTop(h: HistLook): number {
  if (h.top) return h.top;
  let top = 1;
  for (const v of h.totals ?? []) top = Math.max(top, v);
  if (h.outlines > 0 || h.theoryBars) {
    for (let k = 0; k <= h.kMax; k++) top = Math.max(top, h.reps * hyperPmf(k, h.N, h.K, h.n), h.reps * binPmf(k, h.n, h.K / h.N));
  }
  return top * 1.08;
}

export function binX(k: number, kMax: number): number {
  const bw = (HIST.x1 - HIST.x0) / (kMax + 1);
  return HIST.x0 + bw * (k + 0.5);
}

/** Schodki obrysu: szerokość koszyka × (przeglądy × szansa). Stała liczba punktów przy danym kMax. */
function outline(h: HistLook, pmf: (k: number) => number, yOf: (v: number) => number, z: number): Vec3[] {
  const bw = (HIST.x1 - HIST.x0) / (h.kMax + 1);
  const pts: Vec3[] = [[HIST.x0, HIST.y0, z]];
  for (let k = 0; k <= h.kMax; k++) {
    const y = yOf(h.reps * pmf(k));
    pts.push([binX(k, h.kMax) - bw / 2, y, z], [binX(k, h.kMax) + bw / 2, y, z]);
  }
  pts.push([HIST.x1, HIST.y0, z]);
  return pts;
}

function ticks(kMax: number): AxisSpec['ticks'] {
  const every = kMax <= 20 ? 1 : [2, 5, 10, 20, 50, 100].find((e) => kMax / e <= 12) ?? 100;
  return Array.from({ length: kMax + 1 }, (_, k) => ({ t: (k + 0.5) / (kMax + 1), ...(k % every === 0 ? { label: fmtInt(k) } : {}) }));
}

export function histActors(h: HistLook, labels: LabelItem[]): { bars: BlockItem[]; lines: LineSeries[]; axis: AxisSpec } {
  const top = histTop(h);
  const yOf = (v: number): number => HIST.y0 + (HIST.h * v) / top;
  const bw = (HIST.x1 - HIST.x0) / (h.kMax + 1);
  const p = h.N > 0 ? h.K / h.N : 0;
  const bars: BlockItem[] = [];
  const values = h.theoryBars ? Array.from({ length: h.kMax + 1 }, (_, k) => h.reps * hyperPmf(k, h.N, h.K, h.n)) : h.totals ?? [];
  values.forEach((v, k) => {
    if (v <= 0 || k > h.kMax) return;
    const ht = yOf(v) - HIST.y0;
    if (ht < 0.004) return;
    const tail = h.tailFrom !== undefined && k >= h.tailFrom;
    bars.push({
      key: k,
      pos: [binX(k, h.kMax), HIST.y0 + ht / 2, 0],
      size: [bw * 0.82, ht, 0.3],
      color: tail ? 'orange' : h.theoryBars ? 'blueSoft' : 'blue',
      tags: [tail ? 'ogon' : 'dane'],
      info: h.theoryBars ? `${fmtInt(k)} z awarią: ${fmtFixed(v / h.reps, 3)} (wzór)` : `${fmtInt(k)} z awarią: ${przegladow(v)}`,
    });
  });
  const lines: LineSeries[] = [];
  if (h.outlines > 0) {
    lines.push({ key: 'hiper', points: outline(h, (k) => hyperPmf(k, h.N, h.K, h.n), yOf, 0.5), color: 'ink', width: 2.5, opacity: h.outlines, tags: ['hiper'] });
    lines.push({ key: 'dwum', points: outline(h, (k) => binPmf(k, h.n, p), yOf, 0.45), color: 'ink', width: 2, dashed: true, opacity: h.outlines, tags: ['dwum'] });
  }
  if (h.marks) {
    const m = meanOf(h.N, h.K, h.n);
    const xm = binX(m, h.kMax);
    const sx = (s: number): number => s * bw;
    const yH = HIST.y0 + HIST.h * 0.98;
    const yB = HIST.y0 + HIST.h * 1.05;
    lines.push({ key: 'srednia', points: [[xm, HIST.y0, 0.6], [xm, yB + 0.3, 0.6]], color: 'accent', width: 3, tags: ['srednia'] });
    lines.push({ key: 'rozrzut-h', points: [[xm - sx(h.marks.sdH), yH, 0.6], [xm + sx(h.marks.sdH), yH, 0.6]], color: 'accent', width: 3, tags: ['rozrzut-h'] });
    lines.push({ key: 'rozrzut-b', points: [[xm - sx(h.marks.sdB), yB, 0.6], [xm + sx(h.marks.sdB), yB, 0.6]], color: 'accent', width: 3, dashed: true, tags: ['rozrzut-b'] });
  }
  if (h.legend && h.outlines > 0) {
    const sample = (key: string, y: number, dashed: boolean, tag: string): LineSeries => ({ key, points: [[COL_X, y, 0.5], [COL_X + 1.1, y, 0.5]], color: 'ink', width: dashed ? 2 : 2.5, dashed, opacity: h.outlines, tags: [tag] });
    lines.push(sample('leg-hiper', LEG_Y[0], false, 'hiper'), sample('leg-dwum', LEG_Y[1], true, 'dwum'));
    labels.push(label('leg-hiper', [COL_X + 1.25, LEG_Y[0], 0], 'bez zwracania (hipergeometryczny)', { anchor: 'left', tags: ['hiper'], opacity: h.outlines }));
    labels.push(label('leg-dwum', [COL_X + 1.25, LEG_Y[1], 0], 'ze zwracaniem (dwumianowy)', { anchor: 'left', tags: ['dwum'], opacity: h.outlines }));
    if (h.theoryBars) labels.push(label('leg-slupki', [COL_X, LEG_Y[2], 0], `słupki: wzór na ${przegladow(h.reps)}`, { anchor: 'left', style: 'muted' }));
    else if (h.totals) labels.push(label('leg-slupki', [COL_X, LEG_Y[2], 0], `słupki: ${przegladow(h.totals.reduce((a, b) => a + b, 0))} z losowania`, { anchor: 'left', style: 'muted', tags: ['dane'] }));
  }
  const axis: AxisSpec = { kind: 'axis', id: 'os', from: [HIST.x0, HIST.y0 - 0.05, 0], to: [HIST.x1, HIST.y0 - 0.05, 0], ticks: ticks(h.kMax), title: h.axisTitle ?? 'liczba sesji z awarią w próbie' };
  return { bars, lines, axis };
}

export function scene(o: Look): SceneSpec {
  const slots: BlockItem[] = [];
  for (let i = 0; i < o.pool.length && i < 60; i++) slots.push({ key: `p${i}`, pos: [...poolPos(i).slice(0, 2), 0] as Vec3, size: [POOL.size, POOL.size, 0.05], color: 'muted', opacity: 0.25 * (o.poolOpacity ?? 1) });
  for (let j = 0; j < TRAY.slots; j++) slots.push({ key: `t${j}`, pos: [...trayPos(j).slice(0, 2), 0] as Vec3, size: [TRAY.size, TRAY.size, 0.05], color: 'muted', opacity: 0.25 });
  const away = new Set<number>([...o.tray, ...(o.out ?? [])]);
  if (o.flying) away.add(o.flying.idx);
  const sessions: BlockItem[] = [];
  const block = (i: number, pos: Vec3, opacity = 1): BlockItem => {
    const crash = o.pool[i] === 1;
    return { key: i, pos, size: [POOL.size, POOL.size, 0.3], color: crash ? 'orange' : 'blue', opacity, tags: [crash ? 'awaria' : 'bez'], info: `sesja ${fmtInt(i + 1)}: ${crash ? 'awaria' : 'bez awarii'}` };
  };
  for (let i = 0; i < o.pool.length && i < 60; i++) if (!away.has(i)) sessions.push(block(i, poolPos(i), o.poolOpacity ?? 1));
  o.tray.forEach((i, j) => sessions.push(block(i, trayPos(j))));
  if (o.flying) {
    const { idx, slot, s } = o.flying;
    const a = poolPos(idx);
    const b = trayPos(slot);
    const lift = Math.sin(Math.PI * s) * 1.2;
    sessions.push({ ...block(idx, [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s + lift, 0.8]), glow: true });
  }
  const labels: LabelItem[] = [
    label('pula', [-11.5, 10.7, 0], o.poolTitle, { style: 'title', anchor: 'left', keepLit: true }),
    label('pula-odczyt', [-11.5, 9.6, 0], o.poolReading, { anchor: 'left', tags: ['pula'] }),
    label('tacka', [-2.8, 10.7, 0], o.trayTitle, { style: 'title', anchor: 'left', keepLit: true }),
  ];
  if (o.trayReading) labels.push(label('szansa', [-2.8, 9.6, 0], o.trayReading, { anchor: 'left', color: 'orange', tags: ['szansa'] }));
  if (o.trayNote) labels.push(label('tacka-odczyt', [-2.8, 4.5, 0], o.trayNote, { anchor: 'left', style: 'muted', tags: ['tacka'] }));
  (o.side ?? []).slice(0, COL_Y.length).forEach((s, i) => labels.push(label(`bok-${i}`, [COL_X, COL_Y[i], 0], s.text, { anchor: 'left', style: 'value', tags: s.tag ? [s.tag] : [] })));
  const h = histActors(o.hist, labels);
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'miejsca', shape: 'box', items: slots },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: sessions, glowMinSize: 0.5 },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: h.bars },
    { kind: 'lines', id: 'linie', series: h.lines },
    h.axis,
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption: o.caption };
}

// ───────────────────────────── mały wykres (pułapki, zadania) ─────────────────────────────

export interface ChartLook {
  /** Koszyki lo…hi (liczba wyróżnionych w próbie). */
  lo: number;
  hi: number;
  /** Wysokości słupków (dla koszyków lo…hi), np. liczba przeglądów albo szansa. */
  bars: readonly number[];
  barColor: 'blue' | 'blueSoft';
  barTag: string;
  /** Obrysy w tych samych jednostkach co słupki: ciągły (bez zwracania) i przerywany (ze zwracaniem). */
  solid?: readonly number[];
  dashed?: readonly number[];
  /** Koszyki od tego numeru pomarańczowe. */
  tailFrom?: number;
  /** Pionowe kreski (np. średnia danych i średnia obrysu) z podpisami nad wykresem. */
  marks?: Array<{ x: number; text: string; tag: string; dashed?: boolean }>;
  title: string;
  legend: Array<{ text: string; dashed: boolean; tag: string }>;
  axisTitle: string;
  caption: string;
  cam: CameraSpec;
}

const CH = { x0: -10, x1: 10, y0: -5, h: 8.6 };

export function chartScene(o: ChartLook): SceneSpec {
  const cnt = o.hi - o.lo + 1;
  const bw = (CH.x1 - CH.x0) / cnt;
  const x = (k: number): number => CH.x0 + bw * (k - o.lo + 0.5);
  let top = 1e-12;
  for (const arr of [o.bars, o.solid ?? [], o.dashed ?? []]) for (const v of arr) top = Math.max(top, v);
  const y = (v: number): number => CH.y0 + (CH.h * v) / (top * 1.3);
  const bars: BlockItem[] = [];
  o.bars.forEach((v, i) => {
    const k = o.lo + i;
    const ht = y(v) - CH.y0;
    if (ht < 0.004) return;
    const tail = o.tailFrom !== undefined && k >= o.tailFrom;
    bars.push({ key: k, pos: [x(k), CH.y0 + ht / 2, 0], size: [bw * 0.82, ht, 0.3], color: tail ? 'orange' : o.barColor, tags: [tail ? 'ogon' : o.barTag], info: `${fmtInt(k)}: ${fmtNum(v, 3)}` });
  });
  const steps = (vals: readonly number[], z: number): Vec3[] => {
    const pts: Vec3[] = [[CH.x0, CH.y0, z]];
    vals.forEach((v, i) => pts.push([x(o.lo + i) - bw / 2, y(v), z], [x(o.lo + i) + bw / 2, y(v), z]));
    pts.push([CH.x1, CH.y0, z]);
    return pts;
  };
  const lines: LineSeries[] = [];
  if (o.solid) lines.push({ key: 'hiper', points: steps(o.solid, 0.5), color: 'ink', width: 2.5, tags: ['hiper'] });
  if (o.dashed) lines.push({ key: 'dwum', points: steps(o.dashed, 0.45), color: 'ink', width: 2, dashed: true, tags: ['dwum'] });
  const labels: LabelItem[] = [label('tytul', [0, CH.y0 + CH.h + 1.5, 0], o.title, { style: 'title', keepLit: true })];
  o.legend.forEach((l, i) => {
    const ly = CH.y0 + CH.h + 0.3 - i * 0.8;
    lines.push({ key: `leg-${i}`, points: [[0.9, ly, 0.5], [1.9, ly, 0.5]], color: 'ink', width: l.dashed ? 2 : 2.5, dashed: l.dashed, tags: [l.tag] });
    labels.push(label(`leg-${i}`, [2.05, ly, 0], l.text, { anchor: 'left', tags: [l.tag] }));
  });
  (o.marks ?? []).forEach((m, i) => {
    const xm = x(m.x);
    const ym = CH.y0 + CH.h * (0.82 - i * 0.12);
    lines.push({ key: `kreska-${i}`, points: [[xm, CH.y0, 0.6], [xm, ym, 0.6]], color: 'accent', width: 2.5, dashed: m.dashed, tags: [m.tag] });
    const right = xm > 3;
    labels.push(label(`kreska-${i}`, [xm + (right ? -0.15 : 0.15), ym, 0], m.text, { anchor: right ? 'right' : 'left', style: 'value', color: 'accent', tags: [m.tag] }));
  });
  const every = cnt <= 21 ? 1 : [2, 5, 10, 20, 50, 100].find((e) => (cnt - 1) / e <= 10) ?? 100;
  const axisTicks = Array.from({ length: cnt }, (_, i) => ({ t: (i + 0.5) / cnt, ...((o.lo + i) % every === 0 ? { label: fmtInt(o.lo + i) } : {}) }));
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'axis', id: 'os', from: [CH.x0, CH.y0 - 0.05, 0], to: [CH.x1, CH.y0 - 0.05, 0], ticks: axisTicks, title: o.axisTitle },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.cam, actors, caption: o.caption };
}

/** Kamera pułapek i zadań (obszar ok. 667 × 450 i 624 × 470 px). */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0.6, 30], target: [0, 0.6, 0], viewHeight: 15.6, viewWidth: 23 };
