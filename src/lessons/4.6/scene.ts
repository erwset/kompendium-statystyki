/**
 * Lekcja 4.6 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec (scena płaska, kamera ortograficzna).
 *
 * Układ kroków (obszar ok. 684 × 631 px, widoczne x od −12,5 do 12,5, y od −11,5 do 11,5):
 *   - kroki 1–3: TAŚMA pionowa — wiersz = kolejny stan (stany glibc mają po 10 cyfr i nie mieszczą się
 *     w poziomym rzędzie), z prawej kolumny reszt z 2, 4, 8 (i z 2^k z suwaka); pomarańczowa klamra obejmuje
 *     powtarzający się kawałek kolumny, pod kolumną podpis „okres …”, klocki powtórki w kolorze orangeSoft;
 *   - krok 4: z lewej PAS 20 botów (niebieski = strefa parzysta, szary = nieparzysta), z prawej histogram stref
 *     i TABELA PAR 6 × 6 (wysokość słupka w komórce = liczba par; pusta komórka = pomarańczowy obrys);
 *   - kroki 5–6: dwie tabele par obok siebie: `stan % 6` i górna część.
 * Kolory części 4: niebieski = zwykły przebieg, pomarańczowy = wada / powtórka, accent = bieżący krok.
 */
import { fmtCount, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { ZONE_N, ZONE_NAMES } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 23, viewWidth: 25 };
/** Mniejszy kadr dla pułapek i zadań (obszar ok. 667 × 450 px): widoczne x od −11 do 11, y od −7,5 do 7,5. */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15, viewWidth: 21 };

/** Kolor klocka bota na pasie: strefa parzysta niebieska, nieparzysta szara. */
export const parityColor = (zone: number): Color => (zone % 2 === 0 ? 'blueSoft' : 'neutral');
/** Krótka nazwa strefy do nagłówków kolumn (trzy litery). */
export const shortName = (zone: number): string => ZONE_NAMES[zone].slice(0, 3);

// ───────────────────────────── taśma (kroki 1–3) ─────────────────────────────

export const TP = {
  titleY: 10.6,
  groupY: 9.95,
  headY: 9.25,
  row0: 8.3,
  pitch: 1.36,
  nrX: -11.5,
  stateX: -6.7,
  stateW: 6.2,
  cell: 1.08,
  cols: [-1.3, 2.3, 5.9, 9.5],
  footY: -8.4,
};

export const rowY = (i: number): number => TP.row0 - i * TP.pitch;

/** Jedna kolumna reszt na taśmie. */
export interface ResidueColumn {
  /** Klucz kolumny (stały między krokami), np. 'd2'. */
  key: string;
  header: string;
  values: readonly number[];
  /** Okres kolumny (klamra i podpis); null — brak klamry. */
  period: number | null;
  /** Szerokość klocka (liczby czterocyfrowe potrzebują szerszego). */
  width?: number;
  opacity?: number;
}

export interface TapeLook {
  title: string;
  stateHeader: string;
  states: readonly string[];
  /** Podpis nad kolumnami reszt. */
  group: string;
  columns: ResidueColumn[];
  /** Wiersz wyróżniony (accent), np. rachunek z wzoru. */
  focus?: number;
}

export function tapeActors(o: TapeLook): { blocks: BlockItem[]; labels: LabelItem[]; lines: LineSeries[] } {
  const blocks: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [
    { key: 't-tytul', pos: [-12.2, TP.titleY, 0], text: o.title, style: 'title', anchor: 'left', tags: ['tasma'], keepLit: true },
    { key: 't-h-nr', pos: [TP.nrX, TP.headY, 0], text: 'nr', style: 'muted' },
    { key: 't-h-stan', pos: [TP.stateX, TP.headY, 0], text: o.stateHeader, style: 'muted', tags: ['stan'] },
  ];
  if (o.columns.length > 0) {
    labels.push({ key: 't-grupa', pos: [TP.cols[0] - 0.8, TP.groupY, 0], text: o.group, style: 'muted', anchor: 'left', tags: ['reszta'] });
  }
  o.states.forEach((text, i) => {
    const y = rowY(i);
    const focus = o.focus === i;
    blocks.push({ key: `s-${i}`, pos: [TP.stateX, y, 0], size: [TP.stateW, TP.cell, 0.2], color: focus ? 'accent' : 'blueSoft', tags: ['stan'], info: `stan numer ${fmtInt(i + 1)}: ${text}` });
    labels.push({ key: `s-v-${i}`, pos: [TP.stateX, y, 0.3], text, style: 'normal', tags: ['stan'] });
    labels.push({ key: `s-n-${i}`, pos: [TP.nrX, y, 0], text: fmtInt(i + 1), style: 'muted' });
  });
  o.columns.forEach((col, ci) => {
    const x = TP.cols[ci];
    const op = col.opacity ?? 1;
    const w = col.width ?? TP.cell;
    const tag = `reszta-${col.key}`;
    labels.push({ key: `${col.key}-h`, pos: [x, TP.headY, 0], text: col.header, style: 'muted', tags: [tag], opacity: op });
    col.values.forEach((v, i) => {
      const repeat = col.period !== null && i >= col.period;
      const color: Color = o.focus === i || o.focus === i - 1 ? 'accent' : repeat ? 'orangeSoft' : 'blue';
      const tags = repeat ? [tag, 'powtorka'] : [tag];
      blocks.push({ key: `${col.key}-${i}`, pos: [x, rowY(i), 0], size: [w, TP.cell, 0.2], color, opacity: op, tags, info: `${col.header}, wiersz ${fmtInt(i + 1)}: ${fmtInt(v)}` });
      labels.push({ key: `${col.key}-v-${i}`, pos: [x, rowY(i), 0.3], text: fmtInt(v), style: 'normal', tags, opacity: op });
    });
    if (col.period !== null) {
      const rows = Math.min(col.period, col.values.length);
      const bx = x + w / 2 + 0.28;
      const y0 = rowY(0) + TP.cell / 2;
      const y1 = rowY(rows - 1) - TP.cell / 2;
      const closed = col.period <= col.values.length;
      const pts: Vec3[] = [[bx - 0.2, y0, 0.2], [bx, y0, 0.2], [bx, y1, 0.2]];
      if (closed) pts.push([bx - 0.2, y1, 0.2]);
      lines.push({ key: `${col.key}-klamra`, points: pts, color: 'orange', width: 3, opacity: op, tags: ['powtorka'] });
      labels.push({ key: `${col.key}-okres`, pos: [x, TP.footY, 0], text: `okres ${fmtInt(col.period)}`, style: 'value', color: 'orange', tags: ['powtorka'], opacity: op });
    }
  });
  return { blocks, labels, lines };
}

// ───────────────────────────── tabela par i histogram ─────────────────────────────

export interface GridLook {
  /** Przedrostek kluczy i id, np. 'a' (reszta) albo 'b' (górna część). */
  id: string;
  /** Lewy brzeg komórek. */
  x0: number;
  /** Górny brzeg komórek. */
  yTop: number;
  pitch: number;
  n: number;
  pairs: readonly number[];
  pairMax: number;
  hist: readonly number[];
  histMax: number;
  histH: number;
  title: string;
  rowHeaders: boolean;
  /** Nazwy stref (n = 6) albo numery. */
  names?: (z: number) => string;
  colName?: (z: number) => string;
  opacity?: number;
  /** Podpisy liczebności nad słupkami histogramu. */
  histValues?: boolean;
  /** false — bez histogramu nad tabelą (tytuł tuż nad kolumnami). */
  withHist?: boolean;
}

export interface Piece {
  blocks: BlockItem[];
  labels: LabelItem[];
  lines: LineSeries[];
  planes: ActorSpec[];
}

export const emptyPiece = (): Piece => ({ blocks: [], labels: [], lines: [], planes: [] });
export const mergePieces = (...ps: Piece[]): Piece => ({
  blocks: ps.flatMap((p) => p.blocks),
  labels: ps.flatMap((p) => p.labels),
  lines: ps.flatMap((p) => p.lines),
  planes: ps.flatMap((p) => p.planes),
});

/** Tabela par n × n z histogramem stref nad kolumnami. */
export function pairGrid(g: GridLook): Piece {
  const op = g.opacity ?? 1;
  const name = g.names ?? ((z: number) => (g.n === ZONE_N ? ZONE_NAMES[z] : fmtInt(z)));
  const col = g.colName ?? ((z: number) => (g.n === ZONE_N ? shortName(z) : fmtInt(z)));
  const p = g.pitch;
  const cx = (c: number): number => g.x0 + (c + 0.5) * p;
  const cy = (r: number): number => g.yTop - (r + 0.5) * p;
  const piece = emptyPiece();
  const tag = `tabela-${g.id}`;
  const withHist = g.withHist !== false;
  const histBase = g.yTop + 1.0;
  piece.labels.push({ key: `${g.id}-tytul`, pos: [g.x0, withHist ? histBase + g.histH + 1.05 : g.yTop + 1.1, 0], text: g.title, style: 'title', anchor: 'left', keepLit: true, opacity: op });
  for (let z = 0; z < g.n; z++) {
    if (withHist) {
      const h = Math.max(0.001, (g.hist[z] / g.histMax) * g.histH);
      piece.blocks.push({ key: `${g.id}-h-${z}`, pos: [cx(z), histBase + h / 2, 0], size: [p * 0.6, h, 0.2], color: 'blue', opacity: op, tags: [`hist-${g.id}`], info: `${name(z)}: ${fmtInt(g.hist[z])}` });
      if (g.histValues !== false) piece.labels.push({ key: `${g.id}-h-v-${z}`, pos: [cx(z), histBase + h + 0.38, 0], text: fmtInt(g.hist[z]), style: 'muted', tags: [`hist-${g.id}`], opacity: op });
    }
    piece.labels.push({ key: `${g.id}-k-${z}`, pos: [cx(z), g.yTop + 0.45, 0], text: col(z), style: 'muted', opacity: op });
    if (g.rowHeaders) piece.labels.push({ key: `${g.id}-w-${z}`, pos: [g.x0 - 0.25, cy(z), 0], text: name(z), style: 'muted', anchor: 'right', opacity: op });
  }
  const x1 = g.x0 + g.n * p;
  const yb = g.yTop - g.n * p;
  if (withHist) piece.lines.push({ key: `${g.id}-h-os`, points: [[g.x0, histBase, 0.1], [x1, histBase, 0.1]], color: 'ink', width: 1.5, opacity: op });
  for (let i = 0; i <= g.n; i++) {
    piece.lines.push({ key: `${g.id}-sr-${i}`, points: [[g.x0, g.yTop - i * p, 0], [x1, g.yTop - i * p, 0]], color: 'grid', width: 1, opacity: op });
    piece.lines.push({ key: `${g.id}-sk-${i}`, points: [[g.x0 + i * p, g.yTop, 0], [g.x0 + i * p, yb, 0]], color: 'grid', width: 1, opacity: op });
  }
  for (let r = 0; r < g.n; r++) {
    for (let c = 0; c < g.n; c++) {
      const v = g.pairs[r * g.n + c];
      const info = `${name(r)} → ${name(c)}: ${fmtCount0(v)}`;
      if (v === 0) {
        piece.planes.push({ kind: 'plane', id: `${g.id}-pusta-${r}-${c}`, center: [cx(c), cy(r), 0.05], size: [p * 0.84, p * 0.84], normal: 'z', color: 'orange', opacity: 0.18 * op, outline: true, tags: ['pusta'] });
        continue;
      }
      const h = Math.max(0.02, (v / g.pairMax) * p * 0.84);
      piece.blocks.push({ key: `${g.id}-${r}-${c}`, pos: [cx(c), cy(r) - p * 0.42 + h / 2, 0], size: [p * 0.6, h, 0.2], color: 'blue', opacity: op, tags: [tag], info });
    }
  }
  return piece;
}

const fmtCount0 = (v: number): string => fmtCount(v, 'para', 'pary', 'par');

/** Pas botów: pierwsze `n` stref, klocek bota w kolorze parzystości strefy, podpis nazwą strefy. */
export const SP = { x: -9.4, w: 3.3, h: 0.82, nrX: -11.75, row0: 9.35, pitch: 0.97 };

export function strip(zones: readonly number[], shown: number, opacity = 1, names: (z: number) => string = (z) => ZONE_NAMES[z]): Piece {
  const piece = emptyPiece();
  piece.labels.push({ key: 'pas-tytul', pos: [-12.2, 10.6, 0], text: `pierwsze ${fmtCount(zones.length, 'bot', 'boty', 'botów')}`, style: 'title', anchor: 'left', keepLit: true, opacity });
  zones.forEach((z, i) => {
    const op = Math.max(0, Math.min(1, shown - i)) * opacity;
    if (op <= 0) return;
    const y = SP.row0 - i * SP.pitch;
    const tags = [z % 2 === 0 ? 'parzysta' : 'nieparzysta'];
    piece.blocks.push({ key: `bot-${i}`, pos: [SP.x, y, 0], size: [SP.w, SP.h, 0.2], color: parityColor(z), opacity: op, tags, info: `bot ${fmtInt(i + 1)}: ${names(z)} (strefa ${fmtInt(z)})` });
    piece.labels.push({ key: `bot-v-${i}`, pos: [SP.x, y, 0.3], text: names(z), style: 'normal', tags, opacity: op });
    piece.labels.push({ key: `bot-n-${i}`, pos: [SP.nrX, y, 0], text: fmtInt(i + 1), style: 'muted', opacity: op });
  });
  return piece;
}

/** Złożenie kawałków w obraz. */
export function compose(piece: Piece, caption: string, camera: CameraSpec = CAM): SceneSpec {
  return {
    camera,
    actors: [
      ...piece.planes,
      { kind: 'lines', id: 'linie', series: piece.lines },
      { kind: 'blocks', id: 'klocki', shape: 'box', items: piece.blocks },
      { kind: 'labels', id: 'podpisy', items: piece.labels },
    ],
    caption,
  };
}

/** Przygaszenie całego obrazu (klatki przejścia w animacji). */
export function fadeScene(spec: SceneSpec, k: number): SceneSpec {
  const f = (o: number | undefined): number => (o ?? 1) * k;
  return {
    ...spec,
    actors: spec.actors.map((a): ActorSpec => {
      if (a.kind === 'blocks') return { ...a, items: a.items.map((b) => ({ ...b, opacity: f(b.opacity) })) };
      if (a.kind === 'labels') return { ...a, items: a.items.map((l) => ({ ...l, opacity: f(l.opacity) })) };
      if (a.kind === 'lines') return { ...a, series: a.series.map((s) => ({ ...s, opacity: f(s.opacity) })) };
      if (a.kind === 'plane') return { ...a, opacity: f(a.opacity) };
      return { ...a, opacity: f(a.opacity) };
    }),
  };
}

/** Skala słupków: zaokrąglona w górę „okrągła” liczba ponad największą wartość. */
export const niceMax = (v: number): number => {
  const step = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  return Math.ceil((v * 1.08) / (step / 2)) * (step / 2);
};

/** Linijki legendy: jeden podpis na linijkę, od `y` w dół (kolor tekstu = kolor znaczka z opisu). */
export function legend(lines: ReadonlyArray<{ text: string; color?: Color }>, x: number, y: number, pitch = 0.78, keyPrefix = 'leg'): LabelItem[] {
  return lines.map((l, i) => ({ key: `${keyPrefix}-${i}`, pos: [x, y - i * pitch, 0], text: l.text, style: 'normal', anchor: 'left', color: l.color, keepLit: true }));
}

/** Rząd klocków z cyframi 0/1 (ciąg wartości bitu): jedynki niebieskie, zera szare. */
export function bitRow(bits: readonly number[], x0: number, y: number, pitch: number, opacity = 1): Piece {
  const piece = emptyPiece();
  bits.forEach((b, i) => {
    const x = x0 + i * pitch;
    piece.blocks.push({ key: `bit-${i}`, pos: [x, y, 0], size: [pitch * 0.82, 0.8, 0.2], color: b === 1 ? 'blue' : 'neutral', opacity, tags: ['bit'], info: `wynik ${fmtInt(i + 1)}: ${b}` });
    piece.labels.push({ key: `bit-v-${i}`, pos: [x, y, 0.3], text: String(b), style: 'normal', tags: ['bit'], opacity });
  });
  return piece;
}
