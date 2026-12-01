/**
 * Lekcja 1.12 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna). Trzy bloki klocków-sesji, jeden na klasę sprzętu, po 20 rzędów;
 * szerokość bloku ∝ liczbie sesji. W bloku najpierw (od dołu) sesje z przycięciem — pomarańczowe, potem
 * bez przycięcia — niebieskie. Dzięki temu wysokość pomarańczowej części bloku to odsetek z wiersza, a blok
 * przechodzi w kolumnę mozaiki bez przesuwania klocków (klocki gasną, prostokąty się pojawiają).
 * Tabela krzyżowa stoi w pasie u dołu sceny (kroki 1–4); od kroku 7 pod mozaiką stoją paski czasu gry.
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, parseNumber, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec } from '../../engine/types';
import { CLASSES, pctRow, type Exposure, type Sessions, type Table } from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const przyciec = (n: number): string => fmtCount(n, 'przycięcie', 'przycięcia', 'przycięć');
/** „25 punktów procentowych”, „3 punkty procentowe”, „0,5 punktu procentowego” (odmiana według liczby pokazanej). */
export function ppText(x: number, d: number): string {
  const text = fmtNum(Math.abs(x), d);
  return `${text} ${plural(parseNumber(text) ?? Math.abs(x), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;
}
/** Odsetek albo kreska przy pustym mianowniku. */
export const pctOr = (x: number, digits: number): string => (Number.isFinite(x) ? fmtPct(x, digits) : '—');

// ───────────────────────────── kamera i obszar ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px): widoczna wysokość ok. 21,2 jednostki. */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.2, viewWidth: 23 };

/** Obszar bloków i mozaiki: lewa i prawa krawędź, dół, wysokość, przerwa między klasami. */
export interface Frame {
  x0: number;
  x1: number;
  y0: number;
  h: number;
  gap: number;
}
export const MAIN: Frame = { x0: -10.6, x1: 10.6, y0: -3.2, h: 8, gap: 0.6 };
/** Liczba rzędów klocków w bloku. */
export const ROWS = 20;

/** Szerokość znaku (px) w stylach podpisów — szacunek jak w testach (scene.css, Segoe UI). */
const CHAR_PX: Record<string, number> = { normal: 7, value: 8.8, title: 8, muted: 6.6 };
/**
 * Środek podpisu przesunięty tak, żeby cały podpis został w kadrze kroków (obszar ok. 684 px, `CAM.viewWidth`):
 * podpis nad wąską skrajną kolumną (piaskownica) nie wychodzi za brzeg sceny.
 */
export function fitX(x: number, text: string, style: keyof typeof CHAR_PX = 'normal'): number {
  const upp = (CAM.viewWidth ?? 23) / 684;
  const half = ((text.length * CHAR_PX[style]) / 2 + 6) * upp;
  const edge = (CAM.viewWidth ?? 23) / 2;
  return Math.min(edge - half, Math.max(-edge + half, x));
}

/** Pasy podpisów (y). */
export const ROW = { title: 9.7, pct: 6.2, head: 5.4, below: -3.75 };

/** Położenie kolumn (bloków) klas: lewa krawędź i szerokość; szerokość ∝ liczbie sesji. Pusta klasa: szerokość 0. */
export interface Columns {
  x: number[];
  w: number[];
}

export function columnsOf(counts: readonly number[], f: Frame = MAIN): Columns {
  const total = counts.reduce((a, b) => a + b, 0);
  const used = counts.filter((c) => c > 0).length;
  const free = f.x1 - f.x0 - f.gap * Math.max(0, used - 1);
  const w = counts.map((c) => (total > 0 ? (c / total) * free : 0));
  const x: number[] = [];
  let at = f.x0;
  w.forEach((wk) => {
    x.push(at);
    if (wk > 0) at += wk + f.gap;
  });
  return { x, w };
}

/** Środek kolumny klasy k. */
export const colCenter = (c: Columns, k: number): number => c.x[k] + c.w[k] / 2;

// ───────────────────────────── klocki-sesje ─────────────────────────────

/** Etykiety logiczne sesji (łączą klocki z komórkami tabeli i składnikami wzorów). */
export const cellTag = (k: number, clipped: boolean): string => `${k}-${clipped ? 'p' : 'g'}`;
export function sessionTags(k: number, clipped: boolean): string[] {
  return ['sesje', `klasa-${k}`, clipped ? 'przyciecie' : 'gladko', cellTag(k, clipped)];
}

export interface Placed {
  key: number;
  k: number;
  clipped: boolean;
  x: number;
  y: number;
  size: number;
}

/**
 * Położenia klocków: w każdej klasie `ROWS` rzędów, kolumn tyle, ile trzeba; podziałka wspólna dla wszystkich
 * klas (największa, przy której wszystko mieści się w obszarze). W klasie najpierw sesje z przycięciem (od dołu,
 * od lewej), potem bez. Bloki stoją na lewych krawędziach kolumn mozaiki (`columnsOf`).
 */
export function placeSessions(s: Sessions, f: Frame = MAIN): Placed[] {
  const counts = [0, 0, 0];
  for (let i = 0; i < s.hw.length; i++) counts[s.hw[i]]++;
  const cols = counts.map((c) => Math.ceil(c / ROWS));
  const totalCols = cols.reduce((a, b) => a + b, 0);
  const used = counts.filter((c) => c > 0).length;
  const pitch = Math.min(f.h / ROWS, totalCols > 0 ? (f.x1 - f.x0 - f.gap * Math.max(0, used - 1)) / totalCols : 1);
  // lewe krawędzie bloków: jak kolumny mozaiki, gdy bloki mają dokładnie ich szerokość; inaczej — dosunięte i wyśrodkowane
  const widths = cols.map((c) => c * pitch);
  const span = widths.reduce((a, b) => a + b, 0) + f.gap * Math.max(0, used - 1);
  let at = (f.x0 + f.x1) / 2 - span / 2;
  const left = widths.map((w) => {
    const x = at;
    if (w > 0) at += w + f.gap;
    return x;
  });
  const rank = [0, 0, 0];
  const out: Placed[] = [];
  // dwa przejścia: najpierw sesje z przycięciem, potem bez — w każdej klasie w kolejności numerów sesji
  for (const pass of [1, 0]) {
    for (let i = 0; i < s.hw.length; i++) {
      if (s.clip[i] !== pass) continue;
      const k = s.hw[i];
      const r = rank[k]++;
      const col = r % cols[k];
      const row = Math.floor(r / cols[k]);
      out.push({ key: i, k, clipped: pass === 1, x: left[k] + (col + 0.5) * pitch, y: f.y0 + (row + 0.5) * pitch, size: pitch * 0.8 });
    }
  }
  return out;
}

/** Klocki-sesje. `opacity(p)` — krycie klocka (np. gasnące niebieskie w kroku 4). */
export function sessionBlocks(placed: readonly Placed[], opacity: (p: Placed) => number = () => 1): BlockItem[] {
  return placed.map((p) => ({
    key: p.key,
    pos: [p.x, p.y, 0],
    size: [p.size, p.size, p.size],
    color: p.clipped ? 'orange' : 'blue',
    opacity: opacity(p),
    tags: sessionTags(p.k, p.clipped),
    info: `sesja ${fmtInt(p.key + 1)}: ${CLASSES[p.k]} sprzęt, ${p.clipped ? 'z przycięciem' : 'bez przycięcia'}`,
  }));
}

// ───────────────────────────── mozaika ─────────────────────────────

/**
 * Mozaika: dla każdej klasy dwa prostokąty (stałe id): dolny pomarańczowy o wysokości = odsetek z wiersza × h
 * i górny niebieski. Pusta klasa: prostokąty o zerowej szerokości są pomijane (krycie 0 zostawia aktora).
 */
export function mosaicActors(t: Table, f: Frame = MAIN, opacity = 1): ActorSpec[] {
  const c = columnsOf(t.n, f);
  const out: ActorSpec[] = [];
  for (let k = 0; k < 3; k++) {
    const w = Math.max(c.w[k], 1e-3);
    const p = Number.isFinite(pctRow(t, k)) ? pctRow(t, k) : 0;
    const ho = Math.max(p * f.h, 1e-3);
    const hb = Math.max(f.h - p * f.h, 1e-3);
    const op = c.w[k] > 0 ? opacity : 0;
    out.push(
      { kind: 'plane', id: `m-${k}-p`, center: [c.x[k] + w / 2, f.y0 + ho / 2, -0.05], size: [w, ho], normal: 'z', color: 'orange', opacity: p > 0 ? op : 0, outline: true, tags: sessionTags(k, true) },
      { kind: 'plane', id: `m-${k}-g`, center: [c.x[k] + w / 2, f.y0 + p * f.h + hb / 2, -0.05], size: [w, hb], normal: 'z', color: 'blue', opacity: p < 1 ? op : 0, outline: true, tags: sessionTags(k, false) },
    );
  }
  return out;
}

/** Podpis odsetka z wiersza w kolumnie mozaiki: tuż nad pomarańczową częścią (albo w niej, gdy sięga pod sam wierzch). */
export function mosaicRowLabel(t: Table, c: Columns, k: number, digits: number, f: Frame = MAIN): LabelItem | null {
  const p = pctRow(t, k);
  if (!Number.isFinite(p)) return null;
  const top = f.y0 + p * f.h;
  const inside = top > f.y0 + f.h - 0.9;
  return {
    key: `wys-${k}`,
    pos: [colCenter(c, k), inside ? top - 0.45 : top + 0.45, 0.1],
    text: fmtPct(p, digits),
    style: 'value',
    color: inside ? 'ink' : 'orange',
    tags: [cellTag(k, true)],
  };
}

// ───────────────────────────── tabela ─────────────────────────────

/**
 * Tabela krzyżowa: wiersze — klasy sprzętu i „razem”, kolumny — z przycięciem / bez / razem.
 * `extra(k, kolumna)` dopisuje odsetek w nawiasie (piaskownica).
 */
export function tableOverlay(t: Table, placement: 'bottom' | 'full', title: string, extra?: (row: number, col: 'p' | 'g' | 'r') => string): OverlaySpec {
  const cell = (n: number, row: number, col: 'p' | 'g' | 'r'): string => {
    const e = extra?.(row, col);
    return e ? `${fmtInt(n)} (${e})` : fmtInt(n);
  };
  return {
    kind: 'table',
    id: 'tabela',
    title,
    placement,
    columns: ['z przycięciem', 'bez przycięcia', 'razem'],
    rows: [
      ...CLASSES.map((name, k) => ({
        header: name,
        cells: [
          { text: cell(t.clip[k], k, 'p'), tag: cellTag(k, true) },
          { text: cell(t.smooth[k], k, 'g'), tag: cellTag(k, false) },
          { text: cell(t.n[k], k, 'r'), tag: `klasa-${k}`, strong: true },
        ],
      })),
      {
        header: 'razem',
        cells: [
          { text: cell(t.totalClip, 3, 'p'), tag: 'przyciecie', strong: true },
          { text: cell(t.totalSmooth, 3, 'g'), tag: 'gladko', strong: true },
          { text: cell(t.total, 3, 'r'), tag: 'sesje', strong: true },
        ],
      },
    ],
  };
}

// ───────────────────────────── paski czasu gry (krok 7) ─────────────────────────────

export const TIME = { x0: -6.4, len: 8.6, y: [-5.3, -6.7, -8.1], h: 0.8, title: -4.45 };

/** Paski czasu gry (długość ∝ godzinom) i podpisy: nazwa z lewej, godziny i przycięcia z prawej. */
export function timeBars(e: Exposure, opacity = 1): { blocks: BlockItem[]; labels: LabelItem[] } {
  const max = Math.max(...e.hours, 1e-9);
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [
    { key: 'czas-tytul', pos: [TIME.x0, TIME.title, 0], text: 'czas gry w godzinach i liczba przycięć', style: 'muted', anchor: 'left', opacity, tags: ['czas'] },
  ];
  e.hours.forEach((h, k) => {
    const len = Math.max((h / max) * TIME.len, 0.02);
    blocks.push({
      key: `czas-${k}`,
      pos: [TIME.x0 + len / 2, TIME.y[k], 0],
      size: [len, TIME.h, 0.2],
      color: 'neutral',
      opacity,
      tags: [`czas-${k}`, 'czas'],
      info: `${CLASSES[k]} sprzęt: ${fmtNum(h, 1)} h gry, ${przyciec(e.events[k])}`,
    });
    labels.push(
      { key: `czas-${k}-n`, pos: [TIME.x0 - 0.2, TIME.y[k], 0], text: CLASSES[k], style: 'normal', anchor: 'right', opacity, tags: [`czas-${k}`] },
      { key: `czas-${k}-v`, pos: [TIME.x0 + len + 0.2, TIME.y[k], 0], text: `${fmtNum(h, 1)} h, ${przyciec(e.events[k])}`, style: 'normal', anchor: 'left', opacity, tags: [`czas-${k}`] },
    );
  });
  return { blocks, labels };
}
