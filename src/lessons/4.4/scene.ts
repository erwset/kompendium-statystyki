/**
 * Lekcja 4.4 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec (scena płaska, kamera ortograficzna).
 *
 *   tarcza     — stany 0 … zakres − 1 jako klocki w kole (0 u góry, dalej zgodnie z ruchem wskazówek),
 *                numery co ósmą część tarczy, cięciwy przejść „stan → następny stan”;
 *   pierścienie — każda pętla jako osobny pierścień klocków, od najdłuższej, z długością pod spodem;
 *   karta      — trzy warunki pełnego okresu z ✓/✗ i krótkim rachunkiem; wiersz niespełniony pomarańczowy;
 *   pary       — siatka zakres × zakres z punktami (stan, następny stan) — pułapka 1 i piaskownica.
 * Klocki mają stałe klucze `s-<stan>` we wszystkich widokach, więc silnik płynnie przesuwa je między
 * tarczą a pierścieniami. Kolory części 4: niebieski = zwykły przebieg, pomarańczowy = wada / powtórka,
 * `accent` = bieżące przejście.
 */
import { fmtCount, fmtInt, fmtList } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import type { BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { M, type Conditions } from './model';

// ───────────────────────────── odmiany i kamery ─────────────────────────────

export const stanow = (n: number): string => fmtCount(n, 'stan', 'stany', 'stanów');
export const petli = (n: number): string => fmtCount(n, 'pętla', 'pętle', 'pętli');
export const par = (n: number): string => fmtCount(n, 'para', 'pary', 'par');
export const recipe = (a: number, c: number, m: number = M): string => (c === 0 ? `(${fmtInt(a)} × stan) modulo ${fmtInt(m)}` : `(${fmtInt(a)} × stan + ${fmtInt(c)}) modulo ${fmtInt(m)}`);

export function flatCam(area: PixelArea, viewWidth: number): CameraSpec {
  return { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: (viewWidth * area.H) / area.W, viewWidth };
}
export const VIEW_W = 24;
export const CAM_STEPS = flatCam(SCENE_AREA.kroki, VIEW_W);
export const CAM_TRAP = flatCam(SCENE_AREA.pulapki, VIEW_W);
export const CAM_TASK = flatCam(SCENE_AREA.zadania, 22);
/** Górna krawędź kadru kroków (jednostki sceny). */
export const TOP = (CAM_STEPS.viewHeight ?? 22) / 2;

// ───────────────────────────── tarcza ─────────────────────────────

export interface Dial {
  cx: number;
  cy: number;
  r: number;
  m: number;
  size: number;
}

export const dialPos = (d: Dial, x: number): Vec3 => {
  const t = (2 * Math.PI * x) / d.m;
  return [d.cx + d.r * Math.sin(t), d.cy + d.r * Math.cos(t), 0];
};

/** Klocki tarczy: kolor i opis każdego stanu z funkcji. */
export function dialBlocks(d: Dial, color: (x: number) => Color, tags: (x: number) => string[] = () => ['tarcza']): BlockItem[] {
  return Array.from({ length: d.m }, (_, x) => ({
    key: `s-${x}`,
    pos: dialPos(d, x),
    size: [d.size, d.size, 0.2],
    color: color(x),
    tags: tags(x),
    info: `stan ${fmtInt(x)}`,
  }));
}

/** Numery na zewnątrz tarczy co ósmą część obwodu (przy zakresie 64: 0, 8, 16, …). */
export function dialNumbers(d: Dial, prefix = 'n'): LabelItem[] {
  const marks = [...new Set(Array.from({ length: 8 }, (_, k) => Math.round((k * d.m) / 8)))].filter((x) => x < d.m);
  const out: LabelItem[] = [];
  for (const x of marks) {
    const t = (2 * Math.PI * x) / d.m;
    const rr = d.r + 0.85;
    out.push({ key: `${prefix}-${x}`, pos: [d.cx + rr * Math.sin(t), d.cy + rr * Math.cos(t), 0], text: fmtInt(x), style: 'muted' });
  }
  return out;
}

/** Cięciwy przejść po kolejnych stanach `path` (stała liczba punktów `points` — do animacji). */
export function chords(key: string, path: readonly number[], posOf: (x: number) => Vec3, color: Color, points: number = path.length, width = 1.5, opacity = 0.75): LineSeries {
  const pts: Vec3[] = path.map((x) => {
    const p = posOf(x);
    return [p[0], p[1], 0.1];
  });
  while (pts.length < points) pts.push(pts[pts.length - 1]);
  return { key, points: pts.slice(0, Math.max(points, 1)), color, width, opacity, tags: ['przejscia'] };
}

/** Strzałka z grotem na końcu (ostatni odcinek). */
export function arrow(key: string, from: Vec3, to: Vec3, color: Color, inset = 0.3, tags: string[] = ['przejscia']): LineSeries[] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const a: Vec3 = [from[0] + ux * inset, from[1] + uy * inset, 0.15];
  const b: Vec3 = [to[0] - ux * inset, to[1] - uy * inset, 0.15];
  const s = 0.32;
  const head: Vec3[] = [
    [b[0] - ux * s - uy * s * 0.6, b[1] - uy * s + ux * s * 0.6, 0.15],
    b,
    [b[0] - ux * s + uy * s * 0.6, b[1] - uy * s - ux * s * 0.6, 0.15],
  ];
  return [
    { key, points: [a, b], color, width: 2.5, tags },
    { key: `${key}-grot`, points: head, color, width: 2.5, tags },
  ];
}

// ───────────────────────────── pierścienie ─────────────────────────────

export const RING = { sp: 0.72, size: 0.5, gapX: 0.85, labelGap: 0.55, rowGap: 1.15 };

export interface RingPlace {
  cx: number;
  cy: number;
  r: number;
  len: number;
}

const ringRadius = (len: number): number => (len <= 1 ? 0 : Math.max((len * RING.sp) / (2 * Math.PI), RING.sp / 2));

/** Ułożenie pętli w rzędach (od lewej, zawijane w pudełku [x0, x1]), rzędy wyśrodkowane, od wysokości yTop w dół. */
export function ringLayout(cycles: readonly number[][], x0: number, x1: number, yTop: number): { pos: Map<number, Vec3>; rings: RingPlace[]; bottom: number } {
  const rows: number[][] = [];
  let row: number[] = [];
  let width = 0;
  cycles.forEach((cyc, i) => {
    const d = 2 * ringRadius(cyc.length) + RING.size;
    const w = row.length === 0 ? d : width + RING.gapX + d;
    if (row.length > 0 && w > x1 - x0) {
      rows.push(row);
      row = [i];
      width = d;
    } else {
      row.push(i);
      width = w;
    }
  });
  if (row.length > 0) rows.push(row);
  const pos = new Map<number, Vec3>();
  const rings: RingPlace[] = new Array(cycles.length);
  let y = yTop;
  for (const r of rows) {
    const ds = r.map((i) => 2 * ringRadius(cycles[i].length) + RING.size);
    const total = ds.reduce((s, d) => s + d, 0) + RING.gapX * (r.length - 1);
    const h = Math.max(...ds);
    let x = (x0 + x1) / 2 - total / 2;
    r.forEach((i, k) => {
      const rad = ringRadius(cycles[i].length);
      const cx = x + ds[k] / 2;
      const cy = y - h / 2;
      cycles[i].forEach((s, j) => {
        const t = (2 * Math.PI * j) / cycles[i].length;
        pos.set(s, [cx + rad * Math.sin(t), cy + rad * Math.cos(t), 0]);
      });
      rings[i] = { cx, cy, r: rad, len: cycles[i].length };
      x += ds[k] + RING.gapX;
    });
    y -= h + RING.labelGap + RING.rowGap;
  }
  return { pos, rings, bottom: y + RING.rowGap };
}

/** Obwód pierścienia jako zamknięta łamana (najwyżej 2 000 punktów). */
export function ringLines(cycles: readonly number[][], pos: Map<number, Vec3>, color: (i: number) => Color): LineSeries[] {
  return cycles
    .map((cyc, i) => ({ cyc, i }))
    .filter(({ cyc }) => cyc.length > 1)
    .map(({ cyc, i }) => ({
      key: `ring-${i}`,
      points: [...cyc, cyc[0]].map((s) => {
        const p = pos.get(s)!;
        return [p[0], p[1], -0.05] as Vec3;
      }),
      color: color(i),
      width: 1.5,
      opacity: 0.6,
      tags: ['petle'],
    }));
}

/** Podpisy długości pętli pod pierścieniami. */
export function ringLabels(rings: readonly RingPlace[], color: (i: number) => Color): LabelItem[] {
  return rings.map((r, i) => ({ key: `rl-${i}`, pos: [r.cx, r.cy - r.r - RING.size / 2 - 0.42, 0], text: fmtInt(r.len), style: 'muted', color: color(i), tags: ['petle'] }));
}

// ───────────────────────────── karta warunków ─────────────────────────────

export const OK = '✓';
export const BAD = '✗';
const mark = (b: boolean): string => (b ? OK : BAD);

/** Trzy wiersze karty słowami (bez ✓/✗ w tytule). */
export function conditionRows(k: Conditions): Array<{ title: string; detail: string; ok: boolean }> {
  const row1 = k.inc ? `wspólny dzielnik ${fmtInt(k.c)} i ${fmtInt(k.m)}: tylko 1 ${OK}` : `wspólny dzielnik ${fmtInt(k.c)} i ${fmtInt(k.m)}: ${fmtInt(k.g)} ${BAD}`;
  const primes = k.primes.map((p) => `${fmtInt(p.p)} ${mark(p.ok)}`);
  const row2 = `${fmtInt(k.a)} − 1 = ${fmtInt(k.am1)}; przez ${fmtList(primes)}`;
  const row3 = !k.needs4
    ? `${fmtInt(k.m)} nie dzieli się przez 4: nie dotyczy ${OK}`
    : k.four
      ? `${fmtInt(k.m)} i ${fmtInt(k.am1)} dzielą się przez 4 ${OK}`
      : `${fmtInt(k.m)} dzieli się przez 4, a ${fmtInt(k.am1)} nie ${BAD}`;
  return [
    { title: '1. przyrost i zakres', detail: row1, ok: k.inc },
    { title: '2. mnożnik − 1 i liczby pierwsze', detail: row2, ok: k.prime },
    { title: '3. czwórka', detail: row3, ok: k.four },
  ];
}

export interface CardOpts {
  /** Klucz karty (dwie karty na jednej scenie). */
  id: string;
  x0: number;
  yTop: number;
  header: string;
  /** Wiersz pod kartą, np. „okres z ziarna 0: 16 stanów”. */
  footer?: string;
  opacity?: number;
}

/** Karta warunków jako podpisy: nagłówek, trzy wiersze (tytuł + rachunek), werdykt i stopka. */
export function card(k: Conditions, o: CardOpts): LabelItem[] {
  const op = o.opacity ?? 1;
  const out: LabelItem[] = [{ key: `${o.id}-h`, pos: [o.x0, o.yTop, 0], text: o.header, style: 'title', anchor: 'left', keepLit: true, opacity: op, tags: ['karta'] }];
  conditionRows(k).forEach((r, i) => {
    const y = o.yTop - 1.05 - i * 1.55;
    const tags = ['karta', `warunek-${i + 1}`];
    out.push({ key: `${o.id}-t${i}`, pos: [o.x0, y, 0], text: r.title, style: 'normal', anchor: 'left', color: r.ok ? 'ink' : 'orange', opacity: op, tags });
    out.push({ key: `${o.id}-d${i}`, pos: [o.x0 + 0.35, y - 0.62, 0], text: r.detail, style: 'muted', anchor: 'left', color: r.ok ? 'blue' : 'orange', opacity: op, tags });
  });
  const yv = o.yTop - 1.05 - 3 * 1.55;
  out.push({
    key: `${o.id}-v`,
    pos: [o.x0, yv, 0],
    text: k.full ? `${OK} pełny okres ${fmtInt(k.m)}` : `${BAD} okres krótszy niż ${fmtInt(k.m)}`,
    style: 'value',
    anchor: 'left',
    color: k.full ? 'blue' : 'orange',
    opacity: op,
    tags: ['karta', 'okres'],
  });
  if (o.footer) out.push({ key: `${o.id}-f`, pos: [o.x0, yv - 0.75, 0], text: o.footer, style: 'muted', anchor: 'left', opacity: op, tags: ['karta', 'okres'] });
  return out;
}

/** Wysokość karty (od nagłówka do stopki) w jednostkach sceny. */
export const CARD_HEIGHT = 1.05 + 3 * 1.55 + 0.75;

// ───────────────────────────── pary kolejnych stanów ─────────────────────────────

export interface PairBox {
  x0: number;
  y0: number;
  side: number;
  m: number;
}

/** Punkty (stan, następny stan) jako małe kulki i ramka siatki z podpisami osi. */
export function pairPlot(b: PairBox, next: (x: number) => number, color: Color): { blocks: BlockItem[]; lines: LineSeries[]; labels: LabelItem[] } {
  const u = b.side / b.m;
  const sz = Math.min(0.28, Math.max(0.07, u * 0.9));
  const blocks: BlockItem[] = Array.from({ length: b.m }, (_, x) => {
    const y = next(x);
    return { key: `p-${x}`, pos: [b.x0 + (x + 0.5) * u, b.y0 + (y + 0.5) * u, 0], size: sz, color, tags: ['pary'], info: `stan ${fmtInt(x)} → ${fmtInt(y)}` };
  });
  const x1 = b.x0 + b.side;
  const y1 = b.y0 + b.side;
  const lines: LineSeries[] = [{ key: 'ramka', points: [[b.x0, b.y0, -0.1], [x1, b.y0, -0.1], [x1, y1, -0.1], [b.x0, y1, -0.1], [b.x0, b.y0, -0.1]], color: 'grid', width: 1.2 }];
  const labels: LabelItem[] = [
    { key: 'os-x0', pos: [b.x0, b.y0 - 0.45, 0], text: '0', style: 'muted' },
    { key: 'os-x1', pos: [x1, b.y0 - 0.45, 0], text: fmtInt(b.m - 1), style: 'muted' },
    { key: 'os-x', pos: [(b.x0 + x1) / 2, b.y0 - 0.5, 0], text: 'stan', style: 'muted' },
    { key: 'os-y1', pos: [b.x0 - 0.25, y1, 0], text: fmtInt(b.m - 1), style: 'muted', anchor: 'right' },
    { key: 'os-y', pos: [b.x0, y1 + 0.45, 0], text: 'następny stan', style: 'muted', anchor: 'left' },
  ];
  return { blocks, lines, labels };
}
