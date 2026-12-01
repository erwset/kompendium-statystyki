/**
 * Lekcja 5.6 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena (płaska, kamera ortograficzna, obszar ok. 684 × 631 px):
 *   z lewej  — fragment danych: 40 użytkowników (ramki), ich sesje (klocki, po trzy w kolumnie) i zdarzenia lejka
 *              w sesji (kropki: Galeria, Warsztat, zadanie — w kolejności czasu). Niebieski = pełne dane,
 *              pomarańczowy = zachowane w próbie, blady = odrzucone;
 *   z prawej — panel metryk: trzy przejścia lejka (pasek niebieski = pełne dane, pomarańczowy = próba) i odczyty;
 *   krok 7 i piaskownica — pasy z wynikami 100 prób (kropka = wynik jednej próby, przerywana kreska = pełne dane).
 * Zestaw aktorów jest zawsze ten sam (puste listy, gdy nic nie ma), klucze elementów stałe.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, Vec3 } from '../../engine/types';
import { G, GROUP_START, T, USER_PLAN, V, W, sessionsOfUser, type Level, type Population, type Sample } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const uzytkownikow = (n: number): string => fmtCount(n, 'użytkownik', 'użytkowników', 'użytkowników');
export const zdarzen = (n: number): string => fmtCount(n, 'zdarzenie', 'zdarzenia', 'zdarzeń');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
export const pct1 = (x: number): string => fmtPct(x, 1);
export const pct2 = (x: number): string => fmtPct(x, 2);
export const ms3 = (x: number): string => `${fmtFixed(x, 3)} ms`;
/** „10% zdarzeń”, „10% sesji”, „10% użytkowników”. */
export const LEVEL_GEN: Record<Level, string> = { zdarzenia: 'zdarzeń', sesje: 'sesji', uzytkownicy: 'użytkowników' };
/** Nazwa poziomu w mianowniku. */
export const LEVEL_NAME: Record<Level, string> = { zdarzenia: 'zdarzenia', sesje: 'sesje', uzytkownicy: 'użytkownicy' };

// ───────────────────────────── układ ─────────────────────────────

export const CAM_MAIN: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };

/** Siatka: obszar, komórka sesji, klocek, kropka zdarzenia, ramka. */
export const GRID = { x0: -11.6, x1: 3.0, top: 8.9, cell: 0.72, block: 0.6, dot: 0.15, pad: 0.12, rows: 3, gap: 0.2, shelfGap: 0.32 };
/** Panel metryk po prawej. */
export const PANEL = { x0: 3.9, title: 9.55, groupTop: 8.6, groupStep: 2.15, rowStep: 0.7, barLen: 4.5, barH: 0.34, readTop: 2.1, readStep: 0.85 };
/** Ilu użytkowników z każdej grupy planu stoi na scenie: 1/50 grupy (16, 10, 8, 4, 2 — razem 40 i 200 sesji). */
export const SCENE_SHARE = 50;

export interface FrameBox {
  user: number;
  k: number;
  center: Vec3;
  size: Vec3;
  /** Środki komórek sesji (kolejno: kolumna po kolumnie, trzy w kolumnie). */
  cells: Vec3[];
}

/** Użytkownicy na scenie i ich ramki: od największych, każda na pierwszej półce, na której się mieści. */
function buildLayout(): FrameBox[] {
  const users: number[] = [];
  USER_PLAN.forEach((c, g) => {
    for (let j = 0; j < c.n / SCENE_SHARE; j++) users.push(GROUP_START[g] + j);
  });
  users.sort((a, b) => sessionsOfUser(b) - sessionsOfUser(a) || a - b);
  const width = (k: number): number => Math.ceil(k / GRID.rows) * GRID.cell + 2 * GRID.pad;
  const height = GRID.rows * GRID.cell + 2 * GRID.pad;
  const shelves: number[] = []; // zajęta szerokość każdej półki
  const out: FrameBox[] = [];
  for (const u of users) {
    const k = sessionsOfUser(u);
    const w = width(k);
    let sh = shelves.findIndex((used) => used + w <= GRID.x1 - GRID.x0 + 1e-9);
    if (sh < 0) {
      shelves.push(0);
      sh = shelves.length - 1;
    }
    const left = GRID.x0 + shelves[sh];
    shelves[sh] += w + GRID.gap;
    const topY = GRID.top - sh * (height + GRID.shelfGap);
    const cells: Vec3[] = [];
    for (let j = 0; j < k; j++) {
      const col = Math.floor(j / GRID.rows);
      const row = j % GRID.rows;
      cells.push([left + GRID.pad + (col + 0.5) * GRID.cell, topY - GRID.pad - (row + 0.5) * GRID.cell, 0]);
    }
    out.push({ user: u, k, center: [left + w / 2, topY - height / 2, -0.2], size: [w, height, 0.04], cells });
  }
  // kolejność ramek do animacji: półka po półce, od lewej
  return out.sort((a, b) => b.center[1] - a.center[1] || a.center[0] - b.center[0]);
}

export const LAYOUT: FrameBox[] = buildLayout();
export const SCENE_USERS = LAYOUT.length;
export const SCENE_SESSIONS = LAYOUT.reduce((a, f) => a + f.k, 0);
/** Dolna krawędź siatki. */
export const GRID_BOTTOM = Math.min(...LAYOUT.map((f) => f.center[1] - f.size[1] / 2));

/** Numery sesji użytkowników ze sceny (rosnąco) — dla danej populacji. */
const sessionsCache = new WeakMap<Population, number[][]>();
export function sceneSessions(pop: Population): number[][] {
  const hit = sessionsCache.get(pop);
  if (hit) return hit;
  const at = new Map(LAYOUT.map((f, i) => [f.user, i]));
  const out: number[][] = LAYOUT.map(() => []);
  for (let s = 0; s < pop.user.length; s++) {
    const i = at.get(pop.user[s]);
    if (i !== undefined) out[i].push(s);
  }
  sessionsCache.set(pop, out);
  return out;
}

// ───────────────────────────── elementy siatki ─────────────────────────────

const DOT_BITS = [G, W, T] as const;
const DOT_NAMES = ['wejście do Galerii', 'wejście do Warsztatu', 'zadanie ukończone'];
const DOT_TAGS = ['galeria', 'warsztat', 'zadanie'];
const DOT_DX = [-0.17, 0, 0.17];

interface Look {
  color: Color;
  opacity: number;
  kept: boolean;
}
const FULL_FRAME: Look = { color: 'blueSoft', opacity: 0.3, kept: false };
const FULL_BLOCK: Look = { color: 'blueSoft', opacity: 0.9, kept: false };
const FULL_DOT: Look = { color: 'blue', opacity: 1, kept: false };
const KEPT_FRAME: Look = { color: 'orangeSoft', opacity: 0.5, kept: true };
const KEPT_BLOCK: Look = { color: 'orangeSoft', opacity: 1, kept: true };
const KEPT_DOT: Look = { color: 'orange', opacity: 1, kept: true };
const DROP_FRAME: Look = { color: 'muted', opacity: 0.1, kept: false };
const DROP_BLOCK: Look = { color: 'muted', opacity: 0.18, kept: false };
const DROP_DOT: Look = { color: 'muted', opacity: 0.3, kept: false };

/** Jeden element siatki: klocek gotowy do rysowania + numer porządkowy do animacji (0…1). */
export interface GridItems {
  frames: BlockItem[];
  blocks: BlockItem[];
  dots: BlockItem[];
}

/**
 * Elementy siatki dla próby `smp` (null = pełne dane, przed losowaniem). Klucze: ramka `u<numer>`,
 * sesja `s<ramka>-<komórka>`, kropka `d<ramka>-<komórka>-<krok lejka>`.
 */
const gridMemo = new WeakMap<object, GridItems>();
export function gridItems(pop: Population, smp: Sample | null): GridItems {
  const key: object = smp ?? pop;
  const hit = gridMemo.get(key);
  if (hit) return hit;
  const out = buildGrid(pop, smp);
  gridMemo.set(key, out);
  return out;
}

function buildGrid(pop: Population, smp: Sample | null): GridItems {
  const sess = sceneSessions(pop);
  const frames: BlockItem[] = [];
  const blocks: BlockItem[] = [];
  const dots: BlockItem[] = [];
  const lv = smp?.level ?? 'pelne';
  LAYOUT.forEach((f, i) => {
    const userKept = lv === 'uzytkownicy' ? smp!.userKept[f.user] === 1 : null;
    const fl = userKept === null ? FULL_FRAME : userKept ? KEPT_FRAME : DROP_FRAME;
    frames.push({
      key: `u${i}`,
      pos: f.center,
      size: f.size,
      color: fl.color,
      opacity: fl.opacity,
      tags: fl.kept ? ['uzytkownicy', 'uzytkownik-w-probie'] : ['uzytkownicy'],
      info: `użytkownik ${fmtInt(f.user + 1)}: ${sesji(f.k)}${userKept === null ? '' : userKept ? ' — w próbie' : ' — poza próbą'}`,
    });
    sess[i].forEach((s, j) => {
      const c = f.cells[j];
      const vis = smp ? smp.vis[s] : 0;
      const whole = lv === 'sesje' || lv === 'uzytkownicy';
      const bl = whole ? ((vis & V) !== 0 ? KEPT_BLOCK : DROP_BLOCK) : FULL_BLOCK;
      blocks.push({
        key: `s${i}-${j}`,
        pos: c,
        size: [GRID.block, GRID.block, 0.06],
        color: bl.color,
        opacity: bl.opacity,
        tags: bl.kept ? ['sesje', 'sesja-w-probie'] : ['sesje'],
        info: `sesja ${fmtInt(s + 1)} (użytkownik ${fmtInt(f.user + 1)})${whole ? ((vis & V) !== 0 ? ' — w próbie' : ' — poza próbą') : ''}`,
      });
      DOT_BITS.forEach((b, d) => {
        if (!(pop.funnel[s] & b)) return;
        const keptBit = lv === 'pelne' ? null : lv === 'zdarzenia' ? (vis & b) !== 0 : (vis & V) !== 0;
        const dl = keptBit === null ? FULL_DOT : keptBit ? KEPT_DOT : DROP_DOT;
        dots.push({
          key: `d${i}-${j}-${d}`,
          pos: [c[0] + DOT_DX[d], c[1], 0.12],
          size: GRID.dot,
          color: dl.color,
          opacity: dl.opacity,
          tags: dl.kept ? ['zdarzenia', DOT_TAGS[d], 'zdarzenie-w-probie'] : ['zdarzenia', DOT_TAGS[d]],
          info: `${DOT_NAMES[d]}, sesja ${fmtInt(s + 1)}${keptBit === null ? '' : keptBit ? ' — w próbie' : ' — odrzucone'}`,
        });
      });
    });
  });
  return { frames, blocks, dots };
}

/** Numer porządkowy elementu do animacji (0…1): według ramki, sesji albo kropki — zależnie od poziomu decyzji. */
function orderOf(key: string, unit: Level | 'pelne', counts: { frames: number }): number {
  const m = /^[usd](\d+)(?:-(\d+))?(?:-(\d+))?$/.exec(key);
  if (!m) return 0;
  const i = Number(m[1]);
  const j = m[2] === undefined ? 0 : Number(m[2]);
  const d = m[3] === undefined ? 0 : Number(m[3]);
  const base = i / counts.frames;
  if (unit === 'uzytkownicy' || unit === 'pelne') return base;
  // sesje i zdarzenia: przesunięcie w obrębie ramki (kolumna po kolumnie)
  return base + (j + (unit === 'zdarzenia' ? d / 3 : 0)) / (LAYOUT[i].k + 1) / counts.frames;
}

export interface SweepCache {
  a: GridItems;
  f: GridItems;
  b: GridItems;
}

/**
 * Klatka losowania: najpierw (t 0…0,25) elementy wracają do pełnych danych, potem (t 0,3…1) po kolei dostają
 * wygląd z nowej próby. `unit` — co gaśnie naraz (kropka, klocek, ramka). t = 0 → a, t = 1 → b.
 */
export function sweepItems(c: SweepCache, t: number, unit: Level): GridItems {
  const reset = phase(t, 0, 0.25);
  const go = phase(t, 0.3, 1);
  const counts = { frames: LAYOUT.length };
  const pick = (a: BlockItem[], f: BlockItem[], b: BlockItem[]): BlockItem[] =>
    a.map((x, n) => {
      if (t >= 1) return b[n];
      if (t <= 0) return x;
      const ord = orderOf(String(x.key), unit, counts);
      if (go > 0 && ord < go) return b[n];
      if (ord < reset) return f[n];
      return x;
    });
  return { frames: pick(c.a.frames, c.f.frames, c.b.frames), blocks: pick(c.a.blocks, c.f.blocks, c.b.blocks), dots: pick(c.a.dots, c.f.dots, c.b.dots) };
}

/** Zgaszenie siatki (krok 7): krycie × k. */
export function fadeItems(g: GridItems, k: number): GridItems {
  const f = (xs: BlockItem[]): BlockItem[] => xs.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * k }));
  return { frames: f(g.frames), blocks: f(g.blocks), dots: f(g.dots) };
}

export function gridActors(g: GridItems): ActorSpec[] {
  return [
    { kind: 'blocks', id: 'ramki', shape: 'box', items: g.frames },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: g.blocks },
    { kind: 'blocks', id: 'zdarzenia', shape: 'sphere', items: g.dots },
  ];
}

// ───────────────────────────── panel metryk ─────────────────────────────

export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

export const FUNNEL_HEADERS = ['Galeria: % wszystkich sesji', 'Warsztat: % sesji z Galerii', 'zadanie: % sesji z Warsztatu'];
const FUNNEL_TAGS = ['galeria', 'warsztat', 'zadanie'];

export interface Readline {
  key: string;
  title: string;
  text: string;
  tag?: string;
}

export interface PanelSpec {
  /** Przejścia lejka w pełnych danych. */
  full: readonly number[];
  /** Przejścia lejka w próbie (null — pasków próby nie pokazujemy). */
  sample: readonly number[] | null;
  /** Linie odczytów pod lejkiem (każda: tytuł + wartości). */
  lines: Readline[];
  /** Krycie całego panelu (animacja kroku 7). */
  opacity?: number;
  /** Bez lejka (krok 7, piaskownica przy innej metryce). */
  noFunnel?: boolean;
}

/** Klocki pasków lejka (zawsze sześć kluczy) i podpisy panelu. */
export function panelActors(spec: PanelSpec): ActorSpec[] {
  const op = spec.opacity ?? 1;
  const bars: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const showFunnel = !spec.noFunnel;
  if (showFunnel) labels.push(label('p-tytul', [PANEL.x0, PANEL.title, 0], 'Lejek: przejście do kroku', { style: 'title', anchor: 'left', opacity: op, keepLit: true }));
  for (let k = 0; k < 3; k++) {
    const top = PANEL.groupTop - k * PANEL.groupStep;
    const rows: Array<{ key: string; v: number | null; color: Color; y: number; word: string; tag: string }> = [
      { key: `b${k}-pelne`, v: showFunnel ? spec.full[k] : null, color: 'blue', y: top - PANEL.rowStep, word: 'pełne', tag: `${FUNNEL_TAGS[k]}-pelne` },
      { key: `b${k}-proba`, v: showFunnel && spec.sample ? spec.sample[k] : null, color: 'orange', y: top - 2 * PANEL.rowStep, word: 'próba', tag: `${FUNNEL_TAGS[k]}-proba` },
    ];
    if (showFunnel) labels.push(label(`h${k}`, [PANEL.x0, top, 0], FUNNEL_HEADERS[k], { anchor: 'left', opacity: op, keepLit: true }));
    for (const r of rows) {
      const ok = r.v !== null && Number.isFinite(r.v);
      const len = ok ? Math.max(0.02, r.v! * PANEL.barLen) : 0.02;
      bars.push({ key: r.key, pos: [PANEL.x0 + len / 2, r.y, 0], size: [len, PANEL.barH, 0.05], color: r.color, opacity: ok ? op : 0, tags: [r.tag] });
      if (ok) labels.push(label(`v-${r.key}`, [PANEL.x0 + len + 0.12, r.y, 0], `${r.word} ${pct1(r.v!)}`, { anchor: 'left', color: r.color, opacity: op, tags: [r.tag] }));
    }
  }
  spec.lines.forEach((l, n) => {
    const y = PANEL.readTop - n * 2 * PANEL.readStep;
    labels.push(label(`r-${l.key}-t`, [PANEL.x0, y, 0], l.title, { style: 'muted', anchor: 'left', opacity: op, keepLit: true }));
    labels.push(label(`r-${l.key}-v`, [PANEL.x0, y - PANEL.readStep, 0], l.text, { anchor: 'left', opacity: op, ...(l.tag ? { tags: [l.tag] } : {}) }));
  });
  return [
    { kind: 'blocks', id: 'paski', shape: 'box', items: bars },
    { kind: 'labels', id: 'panel', items: labels },
  ];
}

// ───────────────────────────── pasy wyników prób ─────────────────────────────

export interface StripRow {
  key: string;
  title: string;
  values: readonly number[];
  /** Podpis po prawej (np. rozrzut). */
  note: string;
  tag?: string;
}

export interface StripBox {
  x0: number;
  x1: number;
  /** Środek pierwszego (górnego) pasa i odstęp między pasami. */
  y0: number;
  step: number;
  /** Położenie podpisu po prawej (x). */
  noteX: number;
  axisTitle: string;
  /** Przybliżona liczba kresek osi (domyślnie 4). */
  ticks?: number;
  /** Kreski: wartość × tickScale z dopiskiem tickUnit (np. 100 i „%”); liczba miejsc z kroku kresek. */
  tickScale?: number;
  tickUnit?: string;
}

/** Podpis kreski z tyloma miejscami, ile wymaga krok kresek (bez powtórzeń typu „19,6 · 19,6”). */
function tickFormat(dom: [number, number], n: number, scale: number, unit: string): (v: number) => string {
  const t = niceTicks(dom[0] * scale, dom[1] * scale, n);
  const step = t.length > 1 ? t[1] - t[0] : 1;
  const digits = Math.min(4, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
  return (v) => `${fmtFixed(v * scale, digits)}${unit}`;
}

/** Wspólna dziedzina osi: wszystkie wyniki i prawda, zaokrąglone do „ładnych” kresek. */
export function stripDomain(rows: readonly StripRow[], truth: number): [number, number] {
  const all = rows.flatMap((r) => r.values.filter(Number.isFinite)).concat([truth]);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  const pad = Math.max((hi - lo) * 0.08, Math.abs(truth) * 1e-3, 1e-6);
  lo -= pad;
  hi += pad;
  return [lo, hi];
}

/** Rozsunięcie kropki w pionie w obrębie pasa (stałe dla numeru próby). */
const jitter = (n: number): number => (((n * 37) % 11) / 10 - 0.5) * 0.8;

/**
 * Pasy z wynikami prób: kropka = jedna próba, pomarańczowa; przerywana kreska `ink` = wynik pełnych danych.
 * `shown` — ile pierwszych wyników pokazać (animacja). Puste wiersze → puste aktory (stałe id).
 */
export function stripActors(rows: readonly StripRow[], truth: number, box: StripBox, fmtTick: (v: number) => string, shown = Infinity, opacity = 1): ActorSpec[] {
  const dots: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const has = rows.length > 0 && Number.isFinite(truth);
  const dom = has ? stripDomain(rows, truth) : ([0, 1] as [number, number]);
  const x = linearScale(dom, [box.x0, box.x1]);
  const axisY = box.y0 - (rows.length - 0.5) * box.step - 0.2;
  rows.forEach((r, k) => {
    const y = box.y0 - k * box.step;
    labels.push(label(`s-${r.key}-t`, [box.x0, y + box.step * 0.45, 0], r.title, { anchor: 'left', opacity, keepLit: true }));
    r.values.forEach((v, n) => {
      if (n >= shown || !Number.isFinite(v)) return;
      dots.push({ key: `${r.key}-${n}`, pos: [x(v), y + jitter(n) * box.step * 0.35, 0.1], size: 0.16, color: 'orange', opacity: 0.8 * opacity, tags: r.tag ? [r.tag] : [], info: `próba ${fmtInt(n + 1)}: ${fmtTick(v)}` });
    });
    if (r.note !== '' && shown >= r.values.length) labels.push(label(`s-${r.key}-n`, [box.noteX, y, 0], r.note, { anchor: 'left', style: 'value', color: 'orange', opacity, ...(r.tag ? { tags: [r.tag] } : {}) }));
  });
  const top = box.y0 + box.step * 0.45 + 0.7; // nad tytułem górnego pasa
  const lines: ActorSpec = {
    kind: 'lines',
    id: 'pasy-prawda',
    series: has ? [{ key: 'prawda', points: [[x(truth), axisY, 0.05], [x(truth), top, 0.05]], color: 'ink', dashed: true, width: 2, opacity, tags: ['prawda'] }] : [],
  };
  const axis: ActorSpec = {
    kind: 'axis',
    id: 'pasy-os',
    from: [box.x0, axisY, 0],
    to: [box.x1, axisY, 0],
    ticks: has ? axisTicks(dom, box.ticks ?? 4, tickFormat(dom, box.ticks ?? 4, box.tickScale ?? 1, box.tickUnit ?? '')) : [],
    title: box.axisTitle,
    opacity: has ? opacity : 0,
  };
  if (has) {
    const xt = x(truth);
    const anchor = xt > (box.x0 + box.x1) / 2 ? 'right' : 'left';
    labels.push(label('s-prawda', [xt, top, 0], `pełne dane: ${fmtTick(truth)}`, { anchor, style: 'muted', opacity, tags: ['prawda'], keepLit: true }));
  }
  return [{ kind: 'blocks', id: 'pasy', shape: 'sphere', items: dots }, lines, axis, { kind: 'labels', id: 'pasy-podpisy', items: labels }];
}
