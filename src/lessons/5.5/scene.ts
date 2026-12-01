/**
 * Lekcja 5.5 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena główna (płaska, kamera ortograficzna, obszar ok. 684 × 631 px):
 *   góra — „mozaika dnia”: 2 000 kolumn-użytkowników ułożonych grupami (od 800 użytkowników z 1 sesją u góry
 *          do 100 użytkowników z 29 sesjami u dołu). Wysokość kolumny = liczba sesji, więc pole całej mozaiki
 *          odpowiada 10 000 sesji. Sesja w próbie to pomarańczowa komórka w kolumnie swojego użytkownika;
 *          przy kluczu „użytkownik” pomarańczowa jest cała kolumna;
 *   dół  — histogram „liczba sesji w próbie” dla wielu dni, oś 300–700, przerywana kreska `ink` = oczekiwana
 *          liczba, pas `accent` = 95% dni, pomarańczowa kreska = wczorajsze 471. W krokach 1 i 6 w tym miejscu
 *          stoi powiększenie: pierwsze sesje dnia z ich liczbami 0–1.
 * Zestaw aktorów jest zawsze ten sam (puste, gdy nic nie ma), klucze stałe — przejścia są płynne.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, PlaneSpec, Vec3 } from '../../engine/types';
import { AXIS, BIN, USER_GROUPS, binCounts, firstSession, userSizes, type UserGroup } from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
export const uzytk = (n: number): string => fmtCount(n, 'użytkownik', 'użytkownicy', 'użytkowników');
/** Dopełniacz: „od 1 użytkownika”, „od 2 000 użytkowników”. */
export const uzytkDop = (n: number): string => fmtCountCase(n, 'użytkownika', 'użytkowników');
/** Miejscownik: „w 1 dniu”, „w 30 dniach”. */
export const wDniach = (n: number): string => (Math.round(n) === 1 ? `w ${fmtInt(n)} dniu` : `w ${fmtInt(n)} dniach`);
/** Liczba sesji z odmianą zależną tylko od tego, co pokazane. */
export const sessionsOf = (g: UserGroup): string => `${fmtInt(g.users)} × ${sesji(g.sessions)}`;

// ───────────────────────────── układ ─────────────────────────────

/** Kamera kroków i piaskownicy. */
export const CAM_MAIN: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };

/** Mozaika: 100 kolumn w rzędzie, szerokość kolumny, wysokość jednej sesji, odstępy. */
export const MOSAIC = { cols: 100, x0: -11.6, w: 0.18, h: 0.075, rowGap: 0.02, groupGap: 0.28, top: 9.9, fill: 0.82 };
/** Histogram dni. */
export const HIST = { x0: -10.4, x1: 10.4, base: -7.4, height: 5.4 };
export const histX = linearScale(AXIS, [HIST.x0, HIST.x1]);

export interface MosaicLayout {
  /** Lewy dolny róg kolumny użytkownika. */
  x: Float64Array;
  y: Float64Array;
  sizes: Uint8Array;
  first: Uint32Array;
  /** Środek (y) i nazwa każdej grupy — do podpisów. */
  groups: Array<{ y: number; text: string }>;
  bottom: number;
}

/** Układ mozaiki dla grup (użytkownicy w kolejności grup, rzędy po MOSAIC.cols). */
export function mosaicLayout(groups: readonly UserGroup[] = USER_GROUPS): MosaicLayout {
  const sizes = userSizes(groups);
  const x = new Float64Array(sizes.length);
  const y = new Float64Array(sizes.length);
  const out: MosaicLayout['groups'] = [];
  let top = MOSAIC.top;
  let u = 0;
  for (const g of groups) {
    const rowH = g.sessions * MOSAIC.h + MOSAIC.rowGap;
    const rows = Math.ceil(g.users / MOSAIC.cols);
    for (let k = 0; k < g.users; k++, u++) {
      const r = Math.floor(k / MOSAIC.cols);
      x[u] = MOSAIC.x0 + (k % MOSAIC.cols) * MOSAIC.w;
      y[u] = top - (r + 1) * rowH;
    }
    out.push({ y: top - (rows * rowH) / 2, text: sessionsOf(g) });
    top -= rows * rowH + MOSAIC.groupGap;
  }
  return { x, y, sizes, first: firstSession(sizes), groups: out, bottom: top + MOSAIC.groupGap };
}

export const LAYOUT = mosaicLayout();
/** Użytkownik każdej sesji i numer sesji u niego. */
export const SESSION_OWNER: { user: Uint16Array; k: Uint8Array } = (() => {
  const n = LAYOUT.first[LAYOUT.sizes.length - 1] + LAYOUT.sizes[LAYOUT.sizes.length - 1];
  const user = new Uint16Array(n);
  const k = new Uint8Array(n);
  for (let u = 0; u < LAYOUT.sizes.length; u++) for (let j = 0; j < LAYOUT.sizes[u]; j++) {
    user[LAYOUT.first[u] + j] = u;
    k[LAYOUT.first[u] + j] = j;
  }
  return { user, k };
})();

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });
export { label };

// ───────────────────────────── mozaika ─────────────────────────────

/** Kolumny użytkowników; `whole[u]` — cała kolumna w próbie (klucz „użytkownik”). */
export function userBlocks(whole: ArrayLike<number> | null, layout: MosaicLayout = LAYOUT): BlockItem[] {
  const out: BlockItem[] = new Array(layout.sizes.length);
  const w = MOSAIC.w * MOSAIC.fill;
  for (let u = 0; u < layout.sizes.length; u++) {
    const h = layout.sizes[u] * MOSAIC.h;
    const inS = whole ? whole[u] === 1 : false;
    out[u] = {
      key: u,
      pos: [layout.x[u] + MOSAIC.w / 2, layout.y[u] + h / 2, 0],
      size: [w, h * 0.96, 0.1],
      color: inS ? 'orange' : 'blueSoft',
      tags: inS ? ['uzytkownicy', 'w-probie'] : ['uzytkownicy'],
      info: `użytkownik ${fmtInt(u + 1)}: ${sesji(layout.sizes[u])}${inS ? ' — w próbie w całości' : ''}`,
    };
  }
  return out;
}

/** Pomarańczowe komórki sesji w próbie (decyzja po sesji): `sampled` — numery sesji. */
export function sessionCells(sampled: ArrayLike<number>, layout: MosaicLayout = LAYOUT): BlockItem[] {
  const out: BlockItem[] = [];
  const w = MOSAIC.w * MOSAIC.fill;
  for (let j = 0; j < sampled.length; j++) {
    const i = sampled[j];
    const u = SESSION_OWNER.user[i];
    const k = SESSION_OWNER.k[i];
    out.push({
      key: `s${i}`,
      pos: [layout.x[u] + MOSAIC.w / 2, layout.y[u] + (k + 0.5) * MOSAIC.h, 0.1],
      size: [w, MOSAIC.h * 0.86, 0.1],
      color: 'orange',
      tags: ['w-probie'],
      info: `sesja ${fmtInt(i + 1)} (użytkownik ${fmtInt(u + 1)}) — w próbie`,
    });
  }
  return out;
}

// ───────────────────────────── histogram ─────────────────────────────

export interface HistLayer {
  values: ArrayLike<number>;
  count: number;
  color: Color;
  opacity?: number;
  tag: string;
}

export function histPeak(...layers: Array<ArrayLike<number> | null>): number {
  let peak = 1;
  for (const v of layers) {
    if (!v) continue;
    const { counts } = binCounts(v, v.length);
    for (let k = 0; k < counts.length; k++) peak = Math.max(peak, counts[k]);
  }
  return peak;
}

/** Słupki histogramu dni (stałe klucze, jeden klocek na koszyk). */
export function histBlocks(id: string, layer: HistLayer | null, peak: number, z = 0): BlockItem[] {
  const { counts } = binCounts(layer?.values ?? [], layer ? layer.count : 0);
  const w = ((HIST.x1 - HIST.x0) / counts.length) * 0.86;
  const out: BlockItem[] = [];
  for (let k = 0; k < counts.length; k++) {
    const c = counts[k];
    const h = c > 0 ? Math.max(0.04, (HIST.height * c) / peak) : 0.01;
    const lo = AXIS[0] + k * BIN;
    out.push({
      key: `${id}${k}`,
      pos: [histX(lo + BIN / 2), HIST.base + h / 2, z],
      size: [w, h, 0.1],
      color: layer?.color ?? 'orange',
      opacity: c > 0 ? (layer?.opacity ?? 1) : 0,
      tags: [layer?.tag ?? id],
      info: `${dni(c)} z liczbą od ${fmtInt(lo)} do ${fmtInt(lo + BIN - 1)}`,
    });
  }
  return out;
}

/** Prostokąt pasu od lo do hi (włącznie) nad osią. */
export function bandPlane(id: string, band: [number, number] | null, opacity: number, color: Color = 'accent'): PlaneSpec {
  const [a, b] = band ?? [AXIS[0], AXIS[0]];
  const x0 = histX(Math.max(AXIS[0], a));
  const x1 = histX(Math.min(AXIS[1], b + 1));
  return {
    kind: 'plane',
    id,
    center: [(x0 + x1) / 2, HIST.base + HIST.height / 2 + 0.2, -0.2],
    size: [Math.max(0.01, x1 - x0), HIST.height + 0.4],
    normal: 'z',
    color,
    opacity: band ? opacity : 0,
    tags: [id],
  };
}

export const vline = (key: string, value: number, color: Color, dashed: boolean, y1 = HIST.base + HIST.height + 0.4, tags: string[] = [key]): LineSeries => ({
  key,
  points: [
    [histX(value), HIST.base, 0.3],
    [histX(value), y1, 0.3],
  ],
  color,
  width: dashed ? 2 : 3,
  dashed,
  tags,
});

// ───────────────────────────── cała scena ─────────────────────────────

export interface InsetRow {
  text: string;
  inSample: boolean;
}

export interface StageOptions {
  /** Tytuł nad mozaiką i licznik z prawej. */
  title: string;
  counter: string;
  /** Klucz „użytkownik”: 1 — kolumna w próbie. */
  whole: ArrayLike<number> | null;
  /** Sesje w próbie (numery), gdy decyzja po sesji. */
  sampled: ArrayLike<number>;
  inset: { title: string; rows: InsetRow[]; opacity?: number } | null;
  /** Histogramy: główny (pomarańczowy) i porównawczy (szary, z tyłu). */
  main: HistLayer | null;
  back: HistLayer | null;
  peak: number;
  histTitle: string;
  axis: number;
  band: [number, number] | null;
  bandOpacity?: number;
  bandText?: string;
  wideBand: [number, number] | null;
  wideText?: string;
  expected: number | null;
  marker: { value: number; text: string } | null;
  /** Krok 5: wszystkie dni na jednej liczbie. */
  fixed: { value: number; text: string } | null;
  /** Zakres przewidziany przez użytkownika (krok 2). */
  guess: [number, number] | null;
  legend: string;
  caption: string;
  overlay?: OverlaySpec;
  /** Gotowe klocki (pamięć podręczna klatek). */
  userItems?: BlockItem[];
  cellItems?: BlockItem[];
}

const TITLE_Y = 10.55;

export function stage(o: StageOptions): { camera: CameraSpec; actors: ActorSpec[]; caption: string; overlays?: OverlaySpec[] } {
  const labels: LabelItem[] = [
    label('tytul', [MOSAIC.x0, TITLE_Y, 0], o.title, { style: 'title', anchor: 'left', tags: ['uzytkownicy'], keepLit: true }),
    label('licznik', [11.6, TITLE_Y, 0], o.counter, { anchor: 'right', color: 'orange', tags: ['w-probie'] }),
    ...LAYOUT.groups.map((g, k) => label(`grupa${k}`, [MOSAIC.x0 + MOSAIC.cols * MOSAIC.w + 0.3, g.y, 0], g.text, { style: 'muted', anchor: 'left' })),
  ];
  const histTop = HIST.base + HIST.height;
  // trzy pasy podpisów nad histogramem: A — tytuł i szeroki pas, B — oczekiwana i pas 95%, C — wczorajszy wynik
  const rowA = histTop + 1.2;
  const rowB = histTop + 0.45;
  const rowC = histTop - 0.25;
  if (o.axis > 0) labels.push(label('tytul-hist', [HIST.x0, rowA, 0], o.histTitle, { style: 'title', anchor: 'left', tags: ['dni'], keepLit: true, opacity: o.axis }));
  if (o.legend) labels.push(label('legenda', [11.6, -10.3, 0], o.legend, { style: 'muted', anchor: 'right', opacity: o.axis }));
  const lines: LineSeries[] = [];
  if (o.expected !== null) {
    lines.push(vline('oczekiwana', o.expected, 'ink', true));
    labels.push(label('oczekiwana', [histX(o.expected) - 0.15, rowB, 0], `oczekiwana: ${fmtInt(o.expected)}`, { style: 'muted', anchor: 'right', tags: ['oczekiwana'] }));
  }
  if (o.band && o.bandText) labels.push(label('pas', [histX(Math.min(AXIS[1], o.band[1] + 1)) + 0.1, rowB, 0], o.bandText, { anchor: 'left', tags: ['pas'], style: 'muted' }));
  if (o.wideBand && o.wideText) labels.push(label('pas-szeroki', [11.6, rowA, 0], o.wideText, { anchor: 'right', tags: ['pas-szeroki'], style: 'muted' }));
  if (o.marker) {
    lines.push(vline('wczoraj', o.marker.value, 'orange', false, rowC - 0.25, ['wczoraj']));
    labels.push(label('wczoraj', [histX(o.marker.value) - 0.15, rowC, 0], o.marker.text, { anchor: 'right', color: 'orange', tags: ['wczoraj'] }));
  }
  if (o.guess) {
    const [a, b] = o.guess;
    lines.push({ key: 'typ', points: [[histX(a), HIST.base + 0.9, 0.35], [histX(b), HIST.base + 0.9, 0.35]], color: 'accent', width: 5, tags: ['typ'] });
    labels.push(label('typ', [histX((a + b) / 2), HIST.base + 1.4, 0], `Twój zakres: ${fmtInt(a)}–${fmtInt(b)}`, { anchor: 'bottom', tags: ['typ'] }));
  }
  const fixedItems: BlockItem[] = [];
  if (o.fixed) {
    fixedItems.push({ key: 'stala', pos: [histX(o.fixed.value), HIST.base + (HIST.height + 0.3) / 2, 0.2], size: [0.22, HIST.height + 0.3, 0.1], color: 'orange', tags: ['stala'], info: o.fixed.text });
    labels.push(label('stala', [histX(o.fixed.value) + 0.3, HIST.base + HIST.height * 0.55, 0], o.fixed.text, { anchor: 'left', color: 'orange', tags: ['stala'] }));
  }
  if (o.inset) {
    const op = o.inset.opacity ?? 1;
    labels.push(label('inset-tytul', [HIST.x0, -0.6, 0], o.inset.title, { style: 'title', anchor: 'left', opacity: op, keepLit: true }));
    o.inset.rows.forEach((r, k) =>
      labels.push(
        label(`inset${k}`, [HIST.x0, -1.45 - k * 0.72, 0], r.text, { anchor: 'left', color: r.inSample ? 'orange' : 'blue', opacity: op, tags: r.inSample ? ['w-probie'] : ['uzytkownicy'] }),
      ),
    );
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'uzytkownicy', shape: 'box', items: o.userItems ?? userBlocks(o.whole) },
    { kind: 'blocks', id: 'w-probie', shape: 'box', items: o.cellItems ?? sessionCells(o.sampled) },
    bandPlane('pas-szeroki', o.wideBand, 0.1),
    bandPlane('pas', o.band, o.bandOpacity ?? 0.22),
    { kind: 'blocks', id: 'hist-tlo', shape: 'box', items: histBlocks('t', o.back, o.peak, -0.05) },
    { kind: 'blocks', id: 'hist', shape: 'box', items: histBlocks('h', o.main, o.peak) },
    { kind: 'blocks', id: 'stala', shape: 'box', items: fixedItems },
    {
      kind: 'axis',
      id: 'os',
      from: [HIST.x0, HIST.base - 0.05, 0],
      to: [HIST.x1, HIST.base - 0.05, 0],
      ticks: axisTicks(AXIS, 8, (v) => fmtInt(v)),
      title: 'liczba sesji w próbie jednego dnia',
      opacity: o.axis,
    },
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM_MAIN, actors, caption: o.caption, ...(o.overlay ? { overlays: [o.overlay] } : {}) };
}

// ───────────────────────────── sceny płaskie (pułapki, zadania) ─────────────────────────────

/** Kamera pułapek (ok. 667 × 450 px) i zadań (ok. 624 × 470 px). */
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15, viewWidth: 22.4 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 21.4 };

/** Płaski histogram w dowolnym prostokącie (pułapki, zadania, piaskownica). */
export function flatHist(id: string, values: ArrayLike<number>, domain: [number, number], bins: number, box: { x0: number; x1: number; y0: number; height: number }, color: Color = 'orange', peakIn?: number, tag = id, opacity = 1): BlockItem[] {
  const c = new Uint32Array(bins);
  const bw = (domain[1] - domain[0]) / bins;
  for (let i = 0; i < values.length; i++) {
    const k = Math.floor((values[i] - domain[0]) / bw);
    if (k >= 0 && k < bins) c[k]++;
  }
  let peak = peakIn ?? 1;
  if (peakIn === undefined) for (let k = 0; k < bins; k++) peak = Math.max(peak, c[k]);
  const x = linearScale(domain, [box.x0, box.x1]);
  const w = ((box.x1 - box.x0) / bins) * 0.86;
  const out: BlockItem[] = [];
  for (let k = 0; k < bins; k++) {
    const h = c[k] > 0 ? Math.max(0.03, (box.height * c[k]) / peak) : 0.01;
    const lo = domain[0] + k * bw;
    out.push({
      key: `${id}${k}`,
      pos: [x(lo + bw / 2), box.y0 + h / 2, 0],
      size: [w, h, 0.1],
      color,
      opacity: c[k] > 0 ? opacity : 0,
      tags: [tag],
      info: `${dni(c[k])} od ${fmtNum(lo, 1)} do ${fmtNum(lo + bw, 1)}`,
    });
  }
  return out;
}

export const fmtSd = (x: number): string => fmtFixed(x, 1);
