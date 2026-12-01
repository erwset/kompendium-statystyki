/**
 * Lekcja 3.2 — budowa obrazu deski Galtona. Czyste funkcje: dane → SceneSpec.
 *
 * Deska stoi w płaszczyźnie x–y: u góry trójkąt kołków (20 rzędów, 210 walców), u dołu koszyki 0…n.
 * Kulka = jeden dzień; leży w koszyku k (x), na pozycji w stosie (y), w rzędzie głębi swojego dnia (z).
 *   - widok z przodu (kamera prawie na wprost, lekko z góry, wąski kąt): stosy tworzą histogram,
 *     głębia jest płytka (DEPTH_FRONT), żeby perspektywa nie rozmywała stosów;
 *   - widok z góry: kamera patrzy pionowo w dół, stosy kładą się na dnie, a głębia rozciąga się
 *     (DEPTH_TOP) — każdy rząd to jeden dzień, kulka w kolumnie swojego wyniku: oś czasu.
 * Obrys słupków dwumianowych (`ink`) stoi za stosami. Wszyscy aktorzy są w każdym obrazie (czasem pusto).
 */
import { lerp, lerpCamera } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { N0, pmf, theoryMean, theorySd } from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const awarii = (n: number): string => fmtCount(n, 'awaria', 'awarie', 'awarii');
/** Dopełniacz: „co najmniej 1 awarii”, „6 awarii”. */
export const awariiD = (n: number): string => `${fmtInt(n)} awarii`;
/** Narzędnik: „z 1 awarią”, „z 6 awariami”. */
export const awariami = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'awarią' : 'awariami'}`;
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
/** „w 1 dniu", „w 13 dniach" */
export const wDniach = (n: number): string => `w ${fmtCountCase(n, 'dniu', 'dniach')}`;

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── układ ─────────────────────────────

/** Dno koszyków, wysokość miejsca na stosy, kołki (dolny rząd, odstęp rzędów), głębia w obu widokach. */
export const Y_BASE = -9;
export const H_AVAIL = 12.6;
const PEG_BOTTOM = 4.3;
const PEG_DY = 0.36;
const PEG_Z = -0.6;
const DEPTH_FRONT = 3;
const DEPTH_TOP = 18;
/** Najmniejsza wysokość stosu, jaką przewiduje skala (200 dni: w koszyku 3 zwykle ok. 49 kulek). */
const MIN_STACK = 64;

export type ViewMode = 'przod' | 'gora';

export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [0, 9.8, 125.5], target: [0, 0.8, 1.5], fov: 12, viewWidth: 26 };
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, Y_BASE + 105, 8.6], target: [0, Y_BASE, 8.6], fov: 12, viewWidth: 29 };

/** Odstęp koszyków: 1 przy 20 rzędach, mniej przy większym n (deska ma stałą szerokość). */
export const binDx = (n: number): number => Math.min(1, N0 / Math.max(1, n));
export const binX = (k: number, n: number): number => (k - n / 2) * binDx(n);
const pegY = (row: number): number => PEG_BOTTOM + (N0 - 1 - row) * PEG_DY;
const START_Y = pegY(0) + 0.6;

/** Wysokość jednej kulki w stosie: tak, by zmieścił się najwyższy stos i najwyższy słupek obrysu. */
export function stackUnit(maxStack: number, expectedTop = 0): number {
  return H_AVAIL / Math.max(MIN_STACK, maxStack, expectedTop * 1.05);
}

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface BoardLook {
  /** Rzędy kołków = sesje w dniu; koszyki 0…n. */
  n: number;
  /** Parametr obrysu dwumianowego. */
  p: number;
  /** Liczba awarii w kolejnych dniach (wszystkie dni przebiegu). */
  counts: readonly number[];
  /** Numer kulki w stosie (dla każdego dnia). */
  stack: readonly number[];
  /** Ile pierwszych dni leży już w koszykach. */
  shown: number;
  /** Wysokość kulki w stosie. */
  unit: number;
  /** 0 = z przodu, 1 = z góry (wartości pośrednie w animacji). */
  top: number;
  /** Kołki widoczne (tylko deska o N0 rzędach). */
  pegs?: boolean;
  /** Kulka w locie: dzień, wyniki jego sesji (0/1), postęp 0…1 przez deskę i spadek do stosu. */
  flight?: { day: number; flags: ArrayLike<number>; s: number };
  /** Obrys słupków ze wzoru dla tylu dni (0 = bez obrysu) i jego krycie. */
  outlineDays?: number;
  outlineOpacity?: number;
  /** Krok 5: same słupki ze wzoru (bez kulek). */
  theoryOnly?: boolean;
  /** Koszyki od tego numeru w górę pomarańczowe. */
  orangeFrom?: number;
  /** Krok 4: podświetlony koszyk i kilka ścieżek do niego. */
  bin?: number;
  /** Krok 6: średnia i ± odchylenie. */
  meanMarks?: boolean;
  /** Krok 7: podpisy odsetka przy wybranych koszykach. */
  shares?: number[];
  /** Podpisy u góry: licznik i numer dnia. */
  counter?: string;
  dayLabel?: string;
  /** Podpis co tyle koszyków (pułapki i zadania mają mniejszy obszar). */
  tickEvery?: number;
  /** Kamery z przodu i z góry (inne dla mniejszych obszarów). */
  camFront?: CameraSpec;
  camTop?: CameraSpec;
  title: string;
  caption: string;
}

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

/** Położenie kulki w koszyku: przód (stos) i góra (dno, rząd dnia), zmieszane w chwili `top`. */
function ballPos(k: number, j: number, day: number, o: BoardLook): Vec3 {
  const days = Math.max(o.counts.length, 1);
  const x = binX(k, o.n);
  const yFront = Y_BASE + (j + 0.5) * o.unit;
  const zFront = ((day + 0.5) * DEPTH_FRONT) / days;
  const zTop = ((day + 0.5) * DEPTH_TOP) / days;
  return [x, lerp(yFront, Y_BASE + 0.05, o.top), lerp(zFront, zTop, o.top)];
}

/** Punkty toru kulki: start nad deską, nad każdym kołkiem, wylot z deski. */
export function pathPoints(flags: ArrayLike<number>, day: number, n: number): Vec3[] {
  const pts: Vec3[] = [[0, START_Y, PEG_Z]];
  let rights = 0;
  for (let r = 0; r < n; r++) {
    pts.push([(rights - r / 2) * binDx(n), pegY(r) + 0.24, PEG_Z]);
    rights += flags[day * n + r];
  }
  pts.push([(rights - n / 2) * binDx(n), pegY(n - 1) - 0.4, PEG_Z]);
  return pts;
}

/** Ścieżka zadana listą rzędów, w których kulka idzie w prawo (krok 4). */
export function pathFromRights(rightRows: readonly number[], n: number): Vec3[] {
  const flags = new Uint8Array(n);
  rightRows.forEach((r) => (flags[r] = 1));
  return pathPoints(flags, 0, n).map(([x, y]) => [x, y, PEG_Z + 0.15] as Vec3);
}

function pegItems(o: BoardLook, hit: { row: number; j: number; crash: boolean } | null): BlockItem[] {
  if (!o.pegs || o.n !== N0) return [];
  const out: BlockItem[] = [];
  const op = 1 - o.top;
  for (let r = 0; r < o.n; r++) {
    for (let j = 0; j <= r; j++) {
      const isHit = hit !== null && hit.row === r && hit.j === j;
      out.push({
        key: `${r}-${j}`,
        pos: [(j - r / 2) * binDx(o.n), pegY(r), PEG_Z],
        size: [0.2, 0.2, 0.2],
        color: isHit ? (hit!.crash ? 'orange' : 'blue') : 'muted',
        opacity: op,
        ...(isHit ? { glow: true, tags: [hit!.crash ? 'awaria' : 'bez'] } : {}),
      });
    }
  }
  return out;
}

/** Schodki obrysu: słupek k ma wysokość dni × szansa dokładnie k. */
function outlineSeries(o: BoardLook, days: number, opacity: number): LineSeries[] {
  const dx = binDx(o.n);
  const pts: Vec3[] = [[binX(0, o.n) - dx / 2, Y_BASE, -0.3]];
  for (let k = 0; k <= o.n; k++) {
    const h = Y_BASE + days * pmf(k, o.n, o.p) * o.unit;
    pts.push([binX(k, o.n) - dx / 2, h, -0.3], [binX(k, o.n) + dx / 2, h, -0.3]);
  }
  pts.push([binX(o.n, o.n) + dx / 2, Y_BASE, -0.3]);
  return [{ key: 'obrys', points: pts, color: 'ink', width: 2, opacity, tags: ['wzor'] }];
}

function binTicks(n: number, every = 1): AxisSpec['ticks'] {
  if (n <= N0) return Array.from({ length: n + 1 }, (_, k) => ({ t: n === 0 ? 0 : k / n, ...(k % every === 0 ? { label: fmtInt(k) } : {}) }));
  // kreski w środkach koszyków; oś biegnie od środka koszyka 0 do środka koszyka n
  return axisTicks([0, n], 6, fmtInt).filter((t) => Math.abs(t.t * n - Math.round(t.t * n)) < 1e-9);
}

export function boardScene(o: BoardLook): SceneSpec {
  const n = o.n;
  const dx = binDx(n);
  const front = 1 - o.top;
  /** Podpisy i osie jednego widoku widać tylko blisko niego — w trakcie obrotu kamery gasną. */
  const opFront = Math.min(1, Math.max(0, 1 - o.top * 8));
  const opTop = Math.min(1, Math.max(0, (o.top - 0.875) * 8));
  const balls: BlockItem[] = [];
  const shown = o.theoryOnly ? 0 : Math.min(o.shown, o.counts.length);
  for (let d = 0; d < shown; d++) {
    const k = o.counts[d];
    const orange = o.orangeFrom !== undefined && k >= o.orangeFrom;
    const tags = [orange ? 'ogon' : 'kulki'];
    if (o.bin !== undefined && k === o.bin) tags.push('kosz');
    balls.push({
      key: d,
      pos: ballPos(k, o.stack[d], d, o),
      size: [dx * 0.72, o.unit * 0.9, (DEPTH_TOP / Math.max(o.counts.length, 1)) * lerp(0.4, 0.85, o.top)],
      color: orange ? 'orange' : 'blue',
      tags,
      info: `dzień ${fmtInt(d + 1)}: ${awarii(k)} na ${sesji(n)}`,
    });
  }
  let hit: { row: number; j: number; crash: boolean } | null = null;
  const flying: BlockItem[] = [];
  if (o.flight) {
    const { day, flags, s } = o.flight;
    const pts = pathPoints(flags, day, n);
    const k = pts.length - 1;
    // tor: start → kołki → wylot (85% czasu), potem spadek do stosu
    let pos: Vec3;
    if (s < 0.85) {
      const u = (s / 0.85) * (k - 0);
      const i = Math.min(k - 1, Math.floor(u));
      const f = u - i;
      pos = [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f), PEG_Z];
      const row = i - 1;
      if (row >= 0 && row < n) {
        let rights = 0;
        for (let r = 0; r < row; r++) rights += flags[day * n + r];
        hit = { row, j: rights, crash: flags[day * n + row] === 1 };
      }
    } else {
      const end = ballPos(o.counts[day], o.stack[day], day, o);
      const f = (s - 0.85) / 0.15;
      pos = [lerp(pts[k][0], end[0], f), lerp(pts[k][1], end[1], f), lerp(PEG_Z, end[2], f)];
    }
    flying.push({ key: 'kulka', pos, size: 0.42, color: 'blue', tags: ['kulki'] });
  }

  const lines: LineSeries[] = [];
  const outlineDays = o.theoryOnly ? o.outlineDays ?? 0 : o.outlineDays ?? 0;
  if (outlineDays > 0) lines.push(...outlineSeries(o, outlineDays, (o.outlineOpacity ?? 1) * front));
  const theoryBars: BlockItem[] = [];
  if (o.theoryOnly) {
    for (let k = 0; k <= n; k++) {
      const h = outlineDays * pmf(k, n, o.p) * o.unit;
      if (h > 1e-3) theoryBars.push({ key: k, pos: [binX(k, n), Y_BASE + h / 2, -0.4], size: [dx * 0.86, h, 0.3], color: 'blueSoft', opacity: 0.8, tags: ['wzor'], info: `${fmtInt(k)}: szansa ${fmtFixed(pmf(k, n, o.p), 3)}` });
    }
  }
  const labels: LabelItem[] = [];
  labels.push(label('tytul', [0, 12.45, 0], o.title, { style: 'title', keepLit: true, opacity: opFront }));
  if (o.counter) labels.push(label('licznik', [9.6, 10.6, 0], o.counter, { style: 'value', color: 'orange', tags: ['awaria'], opacity: opFront }));
  if (o.dayLabel) labels.push(label('dzien', [-9.6, 10.6, 0], o.dayLabel, { style: 'muted', opacity: opFront }));
  const paths: LineSeries[] = [];
  if (o.bin !== undefined && o.pegs && n === N0) {
    const examples = [[0, 1, 2], [17, 18, 19], [3, 9, 15], [6, 7, 12]];
    examples.forEach((rows, i) => paths.push({ key: `sciezka-${i}`, points: pathFromRights(rows, n), color: 'accent', width: 2.5, opacity: front, tags: ['sciezki'] }));
    const h = Y_BASE + Math.max(outlineDays * pmf(o.bin, n, o.p), 0) * o.unit;
    labels.push(label('kosz', [binX(o.bin, n), h + 0.55, 0], fmtFixed(pmf(o.bin, n, o.p), 3), { style: 'value', color: 'accent', tags: ['kosz'], opacity: opFront }));
  }
  if (o.meanMarks) {
    const m = theoryMean(n, o.p);
    const sd = theorySd(n, o.p);
    const xm = binX(m, n);
    const yTop = Y_BASE + H_AVAIL * 0.95;
    const ySpan = Y_BASE + H_AVAIL * 0.82;
    lines.push({ key: 'srednia', points: [[xm, Y_BASE, 0.2], [xm, yTop, 0.2]], color: 'accent', width: 3, opacity: front, tags: ['srednia'] });
    lines.push({ key: 'rozrzut', points: [[binX(m - sd, n), ySpan, 0.2], [binX(m + sd, n), ySpan, 0.2]], color: 'accent', width: 3, dashed: true, opacity: front, tags: ['rozrzut'] });
    labels.push(label('srednia', [xm + 0.25, yTop, 0], `średnia ${fmtNum(m, 2)}`, { style: 'value', color: 'accent', anchor: 'left', tags: ['srednia'], opacity: opFront }));
    labels.push(label('rozrzut', [binX(m + sd, n) + 0.3, ySpan, 0], `± ${fmtFixed(sd, 2)}`, { style: 'value', color: 'accent', anchor: 'left', tags: ['rozrzut'], opacity: opFront }));
  }
  for (const k of o.shares ?? []) {
    // nad wyższym z dwóch: obrysem i stosem danych w tym koszyku
    let stack = 0;
    for (let d = 0; d < shown; d++) if (o.counts[d] === k) stack++;
    const yk = Y_BASE + Math.max(stack, outlineDays * pmf(k, n, o.p)) * o.unit + 0.55;
    labels.push(label(`odsetek-${k}`, [binX(k, n), yk, 0.5], `${fmtInt(k)} / ${fmtInt(n)} = ${fmtNum((k / n) * 100, 1)}%`, { style: 'muted', anchor: 'left', tags: ['odsetek'], opacity: opFront }));
  }
  if (o.orangeFrom !== undefined && o.orangeFrom <= n) {
    const right = binX(o.orangeFrom, n) > 2;
    labels.push(label('ogon', [binX(o.orangeFrom, n) + (right ? -0.1 - dx / 2 : -dx / 2), Y_BASE + H_AVAIL * 0.42, 0], `koszyki od ${fmtInt(o.orangeFrom)} w górę`, { style: 'normal', color: 'orange', anchor: right ? 'right' : 'left', tags: ['ogon'], opacity: opFront }));
  }
  // widok z góry: numery dni z lewej, tytuł
  const days = o.counts.length;
  const zTop = (d: number): number => ((d + 0.5) * DEPTH_TOP) / Math.max(days, 1);
  if (days > 0 && !o.theoryOnly) {
    labels.push(label('gora-tytul', [0, Y_BASE, -2.6], 'z góry: każdy rząd to jeden dzień, kolumna to liczba awarii', { style: 'title', opacity: opTop }));
    labels.push(label('gora-pierwszy', [binX(0, n) - 0.6, Y_BASE, zTop(0)], `dzień ${fmtInt(1)}`, { style: 'muted', anchor: 'right', opacity: opTop }));
    labels.push(label('gora-ostatni', [binX(0, n) - 0.6, Y_BASE, zTop(days - 1)], `dzień ${fmtInt(days)}`, { style: 'muted', anchor: 'right', opacity: opTop }));
  }

  const axisFrom: Vec3 = [binX(0, n), Y_BASE - 0.05, 0];
  const axisTo: Vec3 = [binX(n, n), Y_BASE - 0.05, 0];
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'kolki', shape: 'cylinder', items: pegItems(o, hit) },
    { kind: 'blocks', id: 'slupki-wzor', shape: 'box', items: theoryBars },
    { kind: 'blocks', id: 'kulki', shape: 'sphere', items: balls },
    { kind: 'blocks', id: 'lot', shape: 'sphere', items: flying, glowMinSize: 0.3 },
    { kind: 'lines', id: 'linie', series: [...lines, ...paths] },
    {
      kind: 'plane',
      id: 'dno',
      center: [0, Y_BASE - 0.02, lerp(DEPTH_FRONT, DEPTH_TOP, o.top) / 2],
      size: [binX(n, n) - binX(0, n) + dx, lerp(DEPTH_FRONT, DEPTH_TOP, o.top) + 0.4],
      normal: 'y',
      color: 'floor',
      opacity: 0.6,
    },
    { kind: 'axis', id: 'os-przod', from: axisFrom, to: axisTo, ticks: binTicks(n, o.tickEvery), title: 'koszyk = liczba awarii w dniu', opacity: opFront },
    { kind: 'axis', id: 'os-gora', from: [binX(0, n), Y_BASE, -0.5], to: [binX(n, n), Y_BASE, -0.5], ticks: binTicks(n, o.tickEvery), tickDir: [0, 0, -1], opacity: opTop },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: lerpCamera(o.camFront ?? CAM_FRONT, o.camTop ?? CAM_TOP, o.top), actors, caption: o.caption };
}
