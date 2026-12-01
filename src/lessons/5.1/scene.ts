/**
 * Lekcja 5.1 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska, trzy pola obok siebie: Stacja (populacja) | tabela `sesje` (operat) | próba.
 *   - klocek = 10 sesji (wierszy); sesje w klocku są posortowane tak, że awarie trzymają się razem,
 *     więc prawie każdy klocek jest „cały z awarią” albo „cały bez”; wysokość klocka rośnie z liczbą awarii
 *     w nim (klocek z samymi awariami jest dwa razy wyższy). Kolor niesie przynależność do zbioru;
 *   - pole Stacji ma trzy pasy klas sprzętu, klocki w pasie stoją w losowej (z ziarna) kolejności;
 *   - klocek w tabeli stoi w tym samym miejscu co w Stacji, więc brakujące sesje zostawiają w tabeli dziury;
 *   - pod każdym polem pasek „odsetek awarii” (0–30%) z przerywaną kreską prawdy w Stacji.
 */
import { fmtCount, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { Rng, streamSeed } from '../../stats/rng';
import { HW_NAMES, PCT_DIGITS, PER_BLOCK, STREAM_LAYOUT, rates, type Counts, type Day } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const wierszy = (n: number): string => fmtCount(n, 'wiersz', 'wiersze', 'wierszy');
export const awarii = (n: number): string => fmtCount(n, 'awaria', 'awarie', 'awarii');
/** Odsetek z dwoma miejscami: „13,43%”. */
export const pct = (x: number): string => fmtPct(x, PCT_DIGITS);
/** Punkty procentowe z odmianą (nazwa zawsze w pełni): „1,72 punktu procentowego”, „2 punkty procentowe”. */
export function punktow(x: number, digits = PCT_DIGITS): string {
  const v = Math.abs(x);
  const text = fmtPct(v / 100, digits).slice(0, -1);
  if (text.includes(',')) return `${text} punktu procentowego`;
  return fmtCount(Math.round(v), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');
}

// ───────────────────────────── układ ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.8, viewWidth: 23.6 };

/** Kolumny klocków w polu i podziałka. */
export const COLS = 25;
export const FIELD_W = 7.2;
export const PITCH = FIELD_W / COLS;
/** Lewe krawędzie pól: Stacja, tabela, próba. */
export const FIELD_X = [-11.4, -3.6, 4.2] as const;
export type FieldIx = 0 | 1 | 2;
/** Przesunięcie klocka ze Stacji do tabeli. */
export const TABLE_DX = FIELD_X[1] - FIELD_X[0];

export const TITLE_Y = 10.25;
/** Wiersz z podpisem pasa + rzędy klocków: górna krawędź pierwszego pasa. */
const TOP = 9.65;
const BAND_LABEL = 0.5;
const BAND_GAP = 0.25;
/** Rzędy w pasach sprzętu (2 500 / 4 500 / 3 000 sesji po 10 w rzędach po 25 klocków). */
export const BAND_ROWS = [10, 18, 12] as const;
/** Pas botów (tylko tabela): do 4 rzędów = 1 000 wierszy. */
export const BOT_ROWS = 4;

/** Górne krawędzie pasów (pod podpisem pasa zaczynają się rzędy klocków). */
export const BAND_TOP: number[] = (() => {
  const out: number[] = [];
  let y = TOP;
  for (const rows of [...BAND_ROWS, BOT_ROWS]) {
    out.push(y);
    y -= BAND_LABEL + rows * PITCH + BAND_GAP;
  }
  return out;
})();

export const BAR_Y = -6.95;
const BAR_H = 0.42;
/** Pasek odsetka: zakres 0–30%. */
export const BAR_MAX = 0.3;
export const barX = (f: FieldIx, rate: number): number => FIELD_X[f] + (Math.min(Math.max(rate, 0), BAR_MAX) / BAR_MAX) * FIELD_W;

/** Wysokość klocka bez awarii (z awariami — do dwóch razy więcej). */
const BLOCK_H = PITCH * 0.42;
const BLOCK_W = PITCH * 0.78;

export interface Slot {
  x: number;
  /** Dolna krawędź klocka. */
  y: number;
}

/** Miejsce numer s w pasie b pola f (rzędy od góry, po COLS klocków). */
export function slotAt(f: FieldIx, band: number, s: number): Slot {
  const col = s % COLS;
  const row = Math.floor(s / COLS);
  return { x: FIELD_X[f] + (col + 0.5) * PITCH, y: BAND_TOP[band] - BAND_LABEL - (row + 1) * PITCH + PITCH * 0.08 };
}

/** Miejsce klocka w polu próby (od góry, bez pasów). */
export function sampleSlot(j: number): Slot {
  return slotAt(2, 0, j);
}

export function blockItem(key: string, at: Slot, size: number, crashes: number, color: Color, tags: string[], info: string, opacity = 1): BlockItem {
  const h = BLOCK_H * (1 + (size > 0 ? crashes / size : 0));
  return { key, pos: [at.x, at.y + h / 2, 0], size: [BLOCK_W, h, 0.1], color, tags, info, ...(opacity < 1 ? { opacity } : {}) };
}

// ───────────────────────────── klocki Stacji ─────────────────────────────

export interface PopBlock {
  key: string;
  band: number;
  slot: number;
  /** Sesje w klocku (zwykle 10) i awarie wśród nich. */
  size: number;
  crashes: number;
  /** Ile sesji klocka ma wiersz w tabeli; klocek jest „w tabeli”, gdy co najmniej połowa. */
  inFrame: number;
  /** Numery sesji w klocku. */
  sessions: number[];
}

const layoutCache = new Map<number, Uint16Array[]>();

/** Kolejność miejsc w pasach (z ziarna): klocek j pasa b stoi na miejscu order[b][j]. */
export function bandOrder(seed: number): Uint16Array[] {
  let out = layoutCache.get(seed);
  if (!out) {
    const rng = new Rng(streamSeed(seed, STREAM_LAYOUT), STREAM_LAYOUT);
    out = BAND_ROWS.map((rows) => {
      const a = new Uint16Array(rows * COLS);
      for (let i = 0; i < a.length; i++) a[i] = i;
      return rng.shuffle(a);
    });
    if (layoutCache.size > 64) layoutCache.clear();
    layoutCache.set(seed, out);
  }
  return out;
}

const popCache = new WeakMap<Uint8Array, Map<number, PopBlock[]>>();

/**
 * Klocki Stacji: w każdej klasie sprzętu sesje posortowane (brakujące najpierw, w środku awarie najpierw)
 * i pocięte po PER_BLOCK. Tak klocek prawie zawsze ma jednolitą przynależność i jednolitą awarię.
 */
export function popBlocks(day: Day, old: Uint8Array, seed: number): PopBlock[] {
  let bySeed = popCache.get(old);
  if (!bySeed) {
    bySeed = new Map();
    popCache.set(old, bySeed);
  }
  const hit = bySeed.get(seed);
  if (hit) return hit;
  const order = bandOrder(seed);
  const out: PopBlock[] = [];
  for (let b = 0; b < 3; b++) {
    const ids: number[] = [];
    for (let i = 0; i < day.hardware.length; i++) if (day.hardware[i] === b) ids.push(i);
    ids.sort((i, j) => old[j] - old[i] || day.crash[j] - day.crash[i] || i - j);
    for (let j = 0; j * PER_BLOCK < ids.length; j++) {
      const sessions = ids.slice(j * PER_BLOCK, (j + 1) * PER_BLOCK);
      let crashes = 0;
      let inFrame = 0;
      for (const i of sessions) {
        crashes += day.crash[i];
        inFrame += 1 - old[i];
      }
      out.push({ key: `p${b}-${j}`, band: b, slot: order[b][j % order[b].length], size: sessions.length, crashes, inFrame, sessions });
    }
  }
  bySeed.set(seed, out);
  return out;
}

export const blockInFrame = (b: PopBlock): boolean => b.inFrame * 2 >= b.size;

/** Opis klocka po najechaniu. */
export function popInfo(b: PopBlock, where: 'stacja' | 'tabela', revealed: boolean): string {
  const head = `${sesji(b.size)}, sprzęt ${HW_NAMES[b.band]}, ${b.crashes === 0 ? 'bez awarii' : `z awarią: ${fmtInt(b.crashes)}`}`;
  if (where === 'tabela') return `${head} — wiersze w tabeli`;
  if (!revealed) return head;
  return blockInFrame(b) ? `${head} — są w tabeli` : `${head} — brak w tabeli (stary klient)`;
}

export function popTags(b: PopBlock, revealed: boolean): string[] {
  const tags = ['populacja'];
  if (b.crashes > 0) tags.push('awaria');
  if (revealed && !blockInFrame(b)) {
    tags.push('brak');
    if (b.crashes > 0) tags.push('brak-awaria');
  }
  return tags;
}

/** Klocek tabeli (kopia klocka Stacji) w położeniu `dx` od klocka Stacji. */
export function tableItem(b: PopBlock, at: Slot, color: Color = 'blue', opacity = 1): BlockItem {
  const tags = ['operat', 'operat-gracze'];
  if (b.crashes > 0) tags.push('operat-awaria');
  return blockItem(`t-${b.key}`, at, b.size, b.crashes, color, tags, popInfo(b, 'tabela', true), opacity);
}

export function popSlot(b: PopBlock): Slot {
  return slotAt(0, b.band, b.slot);
}
export function tableSlot(b: PopBlock): Slot {
  return slotAt(1, b.band, b.slot);
}

// ───────────────────────────── boty i próba ─────────────────────────────

/** Klocki botów: po PER_BLOCK wierszy, ostatni może być niepełny. */
export function botSizes(bots: number): number[] {
  const out: number[] = [];
  for (let left = bots; left > 0; left -= PER_BLOCK) out.push(Math.min(PER_BLOCK, left));
  return out;
}
export const botSlot = (j: number): Slot => slotAt(1, 3, j);

export function botItem(j: number, size: number, at: Slot = botSlot(j), opacity = 1, color: Color = 'neutral'): BlockItem {
  return blockItem(`b${j}`, at, size, 0, color, ['operat', 'boty'], `${wierszy(size)} botów testowych (bez awarii)`, opacity);
}

/** Klocki próby: wiersze posortowane (awarie najpierw) i pocięte po PER_BLOCK. */
export function sampleChunks(n: number, crashes: number): Array<{ size: number; crashes: number }> {
  const out: Array<{ size: number; crashes: number }> = [];
  for (let start = 0; start < n; start += PER_BLOCK) {
    const size = Math.min(PER_BLOCK, n - start);
    const c = Math.max(0, Math.min(size, crashes - start));
    out.push({ size, crashes: c });
  }
  return out;
}

export function sampleItems(n: number, crashes: number, at: (j: number) => Slot = sampleSlot, opacity = 1): BlockItem[] {
  return sampleChunks(n, crashes).map((c, j) =>
    blockItem(`s${j}`, at(j), c.size, c.crashes, 'orange', c.crashes > 0 ? ['proba', 'proba-awaria'] : ['proba'], `${wierszy(c.size)} z próby, ${c.crashes === 0 ? 'bez awarii' : `z awarią: ${fmtInt(c.crashes)}`}`, opacity),
  );
}

// ───────────────────────────── paski odsetka ─────────────────────────────

export interface BarSpec {
  field: FieldIx;
  rate: number;
  label: string;
  color: Color;
  tags: string[];
  /** Wyniki dodatkowych losowań (kropki nad paskiem). */
  dots?: number[];
}

/** Tor paska (zawsze, żeby stałe klucze nie migały) + wypełnienie. */
export function barItems(bars: BarSpec[], opacity = 1): BlockItem[] {
  const out: BlockItem[] = [];
  for (const f of [0, 1, 2] as FieldIx[]) {
    out.push({ key: `tor${f}`, pos: [FIELD_X[f] + FIELD_W / 2, BAR_Y, -0.05], size: [FIELD_W, BAR_H, 0.05], color: 'grid', opacity: 0.8 });
  }
  for (const b of bars) {
    if (!Number.isFinite(b.rate)) continue;
    const w = Math.max(0.001, barX(b.field, b.rate) - FIELD_X[b.field]);
    out.push({ key: `pas${b.field}`, pos: [FIELD_X[b.field] + w / 2, BAR_Y, 0], size: [w, BAR_H, 0.1], color: b.color, tags: b.tags, info: b.label, ...(opacity < 1 ? { opacity } : {}) });
    (b.dots ?? []).forEach((r, j, all) => {
      const x = barX(b.field, r);
      const stack = all.slice(0, j).filter((q) => Math.abs(barX(b.field, q) - x) < 0.13).length;
      out.push({ key: `kropka${j}`, pos: [x, BAR_Y + 0.42 + stack * 0.17, 0.1], size: 0.15, color: 'orangeSoft', tags: ['powtorki'], info: `losowanie ${fmtInt(j + 1)}: ${pct(r)}` });
    });
  }
  return out;
}

/** Przerywana kreska prawdy w Stacji przy każdym z podanych pól. */
export function truthLines(truth: number, fields: FieldIx[], opacity = 1): LineSeries[] {
  if (!Number.isFinite(truth)) return [];
  return fields.map((f) => ({
    key: `prawda${f}`,
    points: [
      [barX(f, truth), BAR_Y - 0.42, 0.2],
      [barX(f, truth), BAR_Y + 0.42, 0.2],
    ] as Vec3[],
    color: 'ink' as Color,
    width: 2,
    dashed: true,
    tags: ['prawda'],
    ...(opacity < 1 ? { opacity } : {}),
  }));
}

export function barLabel(b: BarSpec): LabelItem {
  return { key: `wynik${b.field}`, pos: [FIELD_X[b.field], BAR_Y - 0.72, 0.1], text: b.label, style: 'value', color: b.color === 'orange' ? 'orange' : 'blue', anchor: 'left', tags: b.tags };
}

// ───────────────────────────── podpisy ─────────────────────────────

export function fieldTitle(f: FieldIx, text: string, tags: string[] = []): LabelItem {
  return { key: `tytul${f}`, pos: [FIELD_X[f] + FIELD_W / 2, TITLE_Y, 0], text, style: 'title', tags, keepLit: true };
}

export function bandLabel(f: FieldIx, band: number, text: string, tags: string[] = []): LabelItem {
  return { key: `pas${f}-${band}`, pos: [FIELD_X[f], BAND_TOP[band] - BAND_LABEL * 0.45, 0], text, style: 'muted', anchor: 'left', tags };
}

export const truthLabel = (truth: number): LabelItem => ({
  key: 'prawda',
  pos: [barX(0, truth), BAR_Y + 0.62, 0.1],
  text: 'prawda',
  style: 'muted',
  anchor: 'bottom',
  tags: ['prawda'],
});

export const SCALE_TEXT = `1 klocek = ${fmtInt(PER_BLOCK)} sesji (wierszy) · wyższy klocek = awarie`;
export const scaleLabel = (): LabelItem => ({ key: 'skala', pos: [0, BAR_Y - 2.0, 0], text: SCALE_TEXT, style: 'muted' });

// ───────────────────────────── panele ─────────────────────────────

/** Kogo brakuje: klasy sprzętu, sesje w Stacji, brak w tabeli, awarie wśród brakujących. */
export function missingOverlay(c: Counts, placement: 'corner' | 'corner-left' = 'corner'): OverlaySpec {
  return {
    kind: 'table',
    id: 'braki',
    title: 'Kogo brakuje w tabeli',
    placement,
    columns: ['w Stacji', 'brak', 'awarie w brakujących'],
    rows: [
      ...c.byHw.map((h, k) => ({
        header: HW_NAMES[k],
        cells: [{ text: fmtInt(h.pop) }, { text: fmtInt(h.old), tag: 'brak' }, { text: fmtInt(h.oldCrash), tag: 'brak-awaria' }],
      })),
      { header: 'razem', cells: [{ text: fmtInt(c.pop), strong: true }, { text: fmtInt(c.old), tag: 'brak', strong: true }, { text: fmtInt(c.oldCrash), tag: 'brak-awaria', strong: true }] },
    ],
  };
}

/** Odpowiedź: zbiory, ich liczebności, awarie i odsetki. */
export function summaryOverlay(c: Counts): OverlaySpec {
  const r = rates(c);
  const row = (header: string, n: number, k: number, rate: number, tag: string) => ({ header, cells: [{ text: fmtInt(n), tag }, { text: fmtInt(k), tag }, { text: pct(rate), tag, strong: true }] });
  return {
    kind: 'table',
    id: 'zbiory',
    title: 'Ten sam dzień, cztery zbiory',
    placement: 'corner',
    columns: ['sesje / wiersze', 'awarie', 'odsetek'],
    rows: [
      row('Stacja', c.pop, c.popCrash, r.pop, 'populacja'),
      row('cała tabela', c.rows, c.realCrash, r.table, 'operat'),
      row('tabela bez botów', c.real, c.realCrash, r.real, 'operat-gracze'),
      row('brakujące', c.old, c.oldCrash, r.missing, 'brak'),
    ],
  };
}

const itemCache = new WeakMap<PopBlock[], { plain: BlockItem[]; revealed: BlockItem[]; table: BlockItem[] }>();

/**
 * Klocki Stacji (przed i po ujawnieniu braków) i klocki tabeli — te same we wszystkich fazach, więc liczone
 * raz na układ; klatki animacji tylko je przesuwają.
 */
export function blockItems(blocks: PopBlock[]): { plain: BlockItem[]; revealed: BlockItem[]; table: BlockItem[] } {
  let hit = itemCache.get(blocks);
  if (!hit) {
    hit = {
      plain: blocks.map((b) => blockItem(b.key, popSlot(b), b.size, b.crashes, 'blue', popTags(b, false), popInfo(b, 'stacja', false))),
      revealed: blocks.map((b) => blockItem(b.key, popSlot(b), b.size, b.crashes, blockInFrame(b) ? 'blue' : 'muted', popTags(b, true), popInfo(b, 'stacja', true))),
      table: blocks.filter(blockInFrame).map((b) => tableItem(b, tableSlot(b))),
    };
    itemCache.set(blocks, hit);
  }
  return hit;
}

// ───────────────────────────── trzy pola razem ─────────────────────────────

export interface StationInput {
  day: Day;
  seed: number;
  /** Zliczenia z botami policzonymi tak, jak w tej chwili liczy tabela (odfiltrowane = 0). */
  counts: Counts;
  titles: [string, string | null, string | null];
  revealMissing: boolean;
  table: boolean;
  /** Wiersze botów i ich stan na scenie. */
  bots: number;
  botsMode: 'brak' | 'w-tabeli' | 'odfiltrowane';
  /** Próba: liczba wierszy, awarie, wyniki dodatkowych losowań (ułamki), wynik tabeli, z której losowano. */
  sample: { n: number; k: number; reps: number[] | null; frameRate: number } | null;
  /** Pole próby jako spis pełny: bez klocków, pasek z wynikiem całej tabeli. */
  census?: boolean;
  bars: [boolean, boolean, boolean];
  /** Początek podpisu pod paskiem Stacji i tabeli (domyślnie „odsetek awarii: ”). */
  barPrefix?: [string, string];
}

export function stationParts(o: StationInput): Parts {
  const items = blockItems(popBlocks(o.day, o.day.old, o.seed));
  const c = o.counts;
  const r = rates(c);
  const pop = o.revealMissing ? items.revealed : items.plain;
  const table = o.table ? items.table : [];
  const sizes = o.botsMode === 'brak' ? [] : botSizes(o.bots);
  const bots = sizes.map((size, j) => (o.botsMode === 'odfiltrowane' ? botItem(j, size, botSlot(j), 0.25, 'muted') : botItem(j, size)));
  const st = o.sample;
  const sample = st && !o.census ? sampleItems(st.n, st.k) : [];
  const pre = o.barPrefix ?? ['odsetek awarii: ', 'odsetek awarii: '];
  const bars: BarSpec[] = [];
  if (o.bars[0]) bars.push({ field: 0, rate: r.pop, label: `${pre[0]}${pct(r.pop)}`, color: 'blue', tags: ['populacja', 'awaria'] });
  if (o.bars[1]) bars.push({ field: 1, rate: r.table, label: `${pre[1]}${pct(r.table)}`, color: 'blue', tags: ['operat', 'operat-awaria'] });
  if (o.bars[2] && o.census) bars.push({ field: 2, rate: r.table, label: `spis pełny: ${pct(r.table)}`, color: 'orange', tags: ['proba', 'operat'] });
  else if (o.bars[2] && st && st.n > 0) bars.push({ field: 2, rate: st.k / st.n, label: `w próbie: ${pct(st.k / st.n)}`, color: 'orange', tags: ['proba', 'proba-awaria'], ...(st.reps ? { dots: st.reps } : {}) });
  const truthFields = ([0, 1, 2] as FieldIx[]).filter((f) => o.bars[f] || (f === 1 && o.table));
  const lines = o.bars[0] ? truthLines(r.pop, truthFields) : [];
  if (st && !o.census && Number.isFinite(st.frameRate)) {
    const x = barX(2, st.frameRate);
    lines.push({ key: 'operat-kreska', points: [[x, BAR_Y - 0.42, 0.25], [x, BAR_Y + 0.42, 0.25]], color: 'blue', width: 2.5, tags: ['operat'] });
  }
  const labels: LabelItem[] = [fieldTitle(0, o.titles[0], ['populacja'])];
  if (o.titles[1]) labels.push(fieldTitle(1, o.titles[1], ['operat']));
  if (o.titles[2]) labels.push(fieldTitle(2, o.titles[2], ['proba']));
  c.byHw.forEach((h, k) => {
    labels.push(bandLabel(0, k, `${HW_NAMES[k]}: ${sesji(h.pop)}`));
    if (o.table) labels.push(bandLabel(1, k, `${HW_NAMES[k]}: ${wierszy(h.pop - h.old)}`, ['operat-gracze']));
  });
  if (o.botsMode !== 'brak' && o.bots > 0) labels.push(bandLabel(1, 3, o.botsMode === 'w-tabeli' ? `boty testowe: ${wierszy(o.bots)}` : `boty odfiltrowane: ${wierszy(o.bots)}`, ['boty']));
  bars.forEach((b) => labels.push(barLabel(b)));
  if (o.bars[0]) labels.push(truthLabel(r.pop));
  labels.push(scaleLabel());
  const frame = o.botsMode === 'w-tabeli' && o.bots > 0 ? 1 : o.botsMode === 'odfiltrowane' && o.bots > 0 ? 0.4 : 0;
  return { pop, table, bots, sample, bars: barItems(bars), lines, labels, botFrame: frame };
}

// ───────────────────────────── wykres odsetków (pułapki, zadania) ─────────────────────────────

export interface ChartRow {
  key: string;
  title: string;
  rate: number;
  color: Color;
  tags: string[];
  /** Wyniki dodatkowych losowań (kropki nad paskiem). */
  dots?: number[];
  info?: string;
}

export interface ChartBox {
  x0: number;
  x1: number;
  /** Środek pierwszego paska i odstęp między paskami. */
  top: number;
  pitch: number;
  /** Zakres osi (ułamek). */
  max: number;
}

/**
 * Poziome paski odsetka z przerywaną kreską prawdy w Stacji: tytuł nad paskiem z lewej, wynik z prawej,
 * oś 0…max na dole. Aktory o stałych id: 'wykres-tor', 'wykres', 'wykres-kreski', 'wykres-podpisy', 'wykres-os'.
 */
export function rateChart(rows: ChartRow[], truthRate: number, box: ChartBox, truthText = 'prawda w Stacji'): ActorSpec[] {
  const x = (r: number): number => box.x0 + (Math.min(Math.max(r, 0), box.max) / box.max) * (box.x1 - box.x0);
  const track: BlockItem[] = [];
  const fill: BlockItem[] = [];
  const labels: LabelItem[] = [];
  rows.forEach((row, i) => {
    const y = box.top - i * box.pitch;
    track.push({ key: `tor-${row.key}`, pos: [(box.x0 + box.x1) / 2, y, -0.05], size: [box.x1 - box.x0, 0.5, 0.05], color: 'grid', opacity: 0.8 });
    if (Number.isFinite(row.rate)) {
      const w = Math.max(0.001, x(row.rate) - box.x0);
      fill.push({ key: `pas-${row.key}`, pos: [box.x0 + w / 2, y, 0], size: [w, 0.5, 0.1], color: row.color, tags: row.tags, info: row.info ?? `${row.title}: ${pct(row.rate)}` });
    }
    (row.dots ?? []).forEach((r, j, all) => {
      const stack = all.slice(0, j).filter((q) => Math.abs(x(q) - x(r)) < 0.16).length;
      fill.push({ key: `kropka-${row.key}-${j}`, pos: [x(r), y + 0.45 + stack * 0.2, 0.1], size: 0.18, color: 'orangeSoft', tags: ['powtorki'], info: `losowanie ${fmtInt(j + 1)}: ${pct(r)}` });
    });
    labels.push({ key: `t-${row.key}`, pos: [box.x0, y + 0.75, 0.1], text: row.title, style: 'normal', anchor: 'left', tags: row.tags });
    labels.push({
      key: `v-${row.key}`,
      pos: [box.x1, y + 0.75, 0.1],
      text: Number.isFinite(row.rate) ? pct(row.rate) : '—',
      style: 'value',
      color: row.color === 'orange' ? 'orange' : 'blue',
      anchor: 'right',
      tags: row.tags,
    });
  });
  const yTop = box.top + 0.55;
  const yBot = box.top - (rows.length - 1) * box.pitch - 0.45;
  const xt = x(truthRate);
  labels.push({ key: 'prawda', pos: [xt, yBot - 0.35, 0.1], text: `${truthText}: ${pct(truthRate)}`, style: 'muted', anchor: 'top', tags: ['prawda'] });
  const ticks = [0, 0.1, 0.2, 0.3].filter((v) => v <= box.max + 1e-9);
  return [
    { kind: 'blocks', id: 'wykres-tor', shape: 'box', items: track },
    { kind: 'blocks', id: 'wykres', shape: 'box', items: fill },
    {
      kind: 'lines',
      id: 'wykres-kreski',
      series: [{ key: 'prawda', points: [[xt, yTop, 0.2], [xt, yBot, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }],
    },
    {
      kind: 'axis',
      id: 'wykres-os',
      from: [box.x0, yBot - 1.35, 0],
      to: [box.x1, yBot - 1.35, 0],
      ticks: ticks.map((v) => ({ t: v / box.max, label: fmtPct(v) })),
      title: 'odsetek awarii',
    },
    { kind: 'labels', id: 'wykres-podpisy', items: labels },
  ];
}

// ───────────────────────────── składanie sceny ─────────────────────────────

export interface Parts {
  pop: BlockItem[];
  table: BlockItem[];
  bots: BlockItem[];
  sample: BlockItem[];
  bars: BlockItem[];
  lines: LineSeries[];
  labels: LabelItem[];
  /** Ramka wokół pasa botów (0 = niewidoczna). */
  botFrame?: number;
}

/** Zawsze te same aktory (stałe id), także z pustymi listami — przejścia i animacje nie migają. */
export function assemble(p: Parts, cam: CameraSpec = CAM): Omit<SceneSpec, 'caption'> & { actors: ActorSpec[] } {
  const frame = p.botFrame ?? 0;
  const rows = BOT_ROWS;
  return {
    camera: cam,
    actors: [
      { kind: 'plane', id: 'ramka-botow', center: [FIELD_X[1] + FIELD_W / 2, BAND_TOP[3] - BAND_LABEL - (rows * PITCH) / 2, -0.2], size: [FIELD_W + 0.2, rows * PITCH + 0.2], normal: 'z', color: 'neutral', opacity: 0.12 * frame, outline: frame > 0, tags: ['boty'] },
      { kind: 'blocks', id: 'populacja', shape: 'box', items: p.pop },
      { kind: 'blocks', id: 'tabela', shape: 'box', items: p.table },
      { kind: 'blocks', id: 'boty', shape: 'box', items: p.bots },
      { kind: 'blocks', id: 'proba', shape: 'box', items: p.sample },
      { kind: 'blocks', id: 'paski', shape: 'box', items: p.bars },
      { kind: 'lines', id: 'kreski', series: p.lines },
      { kind: 'labels', id: 'podpisy', items: p.labels },
    ],
  };
}
