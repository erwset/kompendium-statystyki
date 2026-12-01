/**
 * Lekcja 2.5 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec (scena płaska, kamera ortograficzna).
 *
 * „Drzewo z klocków” czytane z góry na dół:
 *   - u góry pas wszystkich sesji (aktor 'gora', klucz = numer sesji),
 *   - niżej trzy pasy grup sprzętu, szerokości proporcjonalne do liczebności (aktor 'grupy', klucz
 *     `g<grupa>-<miejsce w grupie>`); w każdym pasie awarie stoją z lewej,
 *   - na dole pas wszystkich awarii z przerwami między grupami (aktor 'awarie', klucz `a<grupa>-<miejsce>`),
 *   - gałęzie (aktor 'galezie') z podpisami „× udział” i „× szansa”,
 *   - z prawej wykres „średnia ważona”: oś odsetka awarii, kropki grup (pole kropki ~ udział grupy)
 *     i znacznik wyniku ogólnego w kolorze `accent`.
 * Klucze klocków są stałe między krokami: pas grupy, który się zwęża, gubi klocki z końca.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { PerHardware } from '../../world';
import { HW_NAMES, type Tally, type World } from './model';

// ───────────────────────────── formaty ─────────────────────────────

/** Udział albo szansa jako ułamek z dwoma miejscami: „0,25”. */
export const f2 = (x: number): string => fmtFixed(x, 2);
/** Iloczyn udział × szansa (cztery miejsca, zawsze dokładny): „0,0675”. */
export const f4 = (x: number): string => fmtFixed(x, 4);
/** Odsetek ogólny z dwoma miejscami: „15,15%”. */
export const pct2 = (x: number): string => fmtPct(x, 2);
/** Odsetek grupy (szansa z dwoma miejscami jako procent bez miejsc po przecinku): „27%”. */
export const pct0 = (x: number): string => fmtPct(x);

export const HW_ID = ['slaby', 'sredni', 'mocny'] as const;

// ───────────────────────────── kamera i kadr ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21, viewWidth: 22.8 };
/** Kadr kroków przy obszarze 684 × 631 px (x od −11,4 do 11,4, y od −10,5 do 10,5) i piksele na jednostkę. */
export const FRAME = { left: -11.4, right: 11.4, top: 10.5, bottom: -10.5, ppu: 30 };

/** Szacowana szerokość podpisu w jednostkach sceny (te same średnie szerokości znaku co w testach). */
const CHAR_PX: Record<string, number> = { normal: 7, value: 8.8, title: 8, muted: 6.6 };
export const labelWidth = (text: string, style: string, ppu: number = FRAME.ppu): number => (text.length * (CHAR_PX[style] ?? 7) + 10) / ppu;

/**
 * Rozsuwa podpisy w jednym rzędzie: środki `xs` (rosnąco po kolei), szerokości `ws`; najpierw każdy nie
 * wychodzi za lewą krawędź i nie wchodzi na poprzedni, potem — gdy ostatni wystaje za prawą — cofamy od prawej.
 */
export function spread(xs: number[], ws: number[], lo: number, hi: number, gap = 0.15): number[] {
  const out = [...xs];
  for (let i = 0; i < out.length; i++) {
    const min = i === 0 ? lo + ws[0] / 2 : out[i - 1] + (ws[i - 1] + ws[i]) / 2 + gap;
    out[i] = Math.max(out[i], min);
  }
  for (let i = out.length - 1; i >= 0; i--) {
    const max = i === out.length - 1 ? hi - ws[i] / 2 : out[i + 1] - (ws[i + 1] + ws[i]) / 2 - gap;
    out[i] = Math.min(out[i], max);
  }
  return out;
}

// ───────────────────────────── układ drzewa ─────────────────────────────

/** Obszar drzewa (x) i rzędy (y). */
export const TREE = { x0: -11, x1: 2.6, gap: 0.55, crashGap: 0.25 };
export const ROW = {
  title: 9.75,
  topC: 8.0,
  branchFrom: 6.6,
  branch1Label: 5.5,
  branchEnd: 4.35,
  groupTitle: 3.95,
  groupTop: 3.6,
  groupCount: 0.75,
  branch2From: 0.35,
  branch2Label: -1.5,
  crashTop: -3.4,
  crashLabel: -6.35,
};

export interface Geometry {
  rows: number;
  pitch: number;
  /** Środek x pasa wszystkich sesji i pasa awarii. */
  xc: number;
}

/** Podziałka dla n sesji: 20 rzędów przy 2 000, proporcjonalnie więcej przy większym n (pasy mają tę samą wysokość). */
export function geometry(n: number): Geometry {
  const rows = Math.max(4, Math.round(20 * Math.sqrt(n / 2000)));
  const cols = Math.ceil(n / rows);
  const pitch = (TREE.x1 - TREE.x0 - 2 * TREE.gap) / (cols + 2);
  return { rows, pitch, xc: TREE.x0 + (cols * pitch + 2 * TREE.gap) / 2 };
}

/** Członkowie grup: w każdej najpierw sesje z awarią, potem bez, rosnąco po numerze. */
export function groupMembers(w: World): [number[], number[], number[]] {
  const crash: number[][] = [[], [], []];
  const ok: number[][] = [[], [], []];
  for (let i = 0; i < w.hw.length; i++) (w.crash[i] ? crash : ok)[w.hw[i]].push(i);
  return [
    [...crash[0], ...ok[0]],
    [...crash[1], ...ok[1]],
    [...crash[2], ...ok[2]],
  ];
}

export interface Layout {
  g: Geometry;
  t: Tally;
  members: [number[], number[], number[]];
  /** Lewa krawędź pasa grupy k. */
  gx: PerHardware;
  /** Kolumny pasa grupy k. */
  gcols: PerHardware;
  /** Lewa krawędź odcinka grupy k w pasie awarii. */
  ax: PerHardware;
  acols: PerHardware;
}

const cols = (count: number, rows: number): number => Math.ceil(count / rows);

export function layout(w: World, t: Tally): Layout {
  const g = geometry(t.n);
  const gcols = t.sizes.map((s) => cols(s, g.rows)) as PerHardware;
  const gx: PerHardware = [TREE.x0, TREE.x0 + gcols[0] * g.pitch + TREE.gap, TREE.x0 + (gcols[0] + gcols[1]) * g.pitch + 2 * TREE.gap];
  const acols = t.crashes.map((c) => cols(c, g.rows)) as PerHardware;
  const width = (acols[0] + acols[1] + acols[2]) * g.pitch + 2 * TREE.crashGap;
  const a0 = g.xc - width / 2;
  const ax: PerHardware = [a0, a0 + acols[0] * g.pitch + TREE.crashGap, a0 + (acols[0] + acols[1]) * g.pitch + 2 * TREE.crashGap];
  return { g, t, members: groupMembers(w), gx, gcols, ax, acols };
}

/** Środek klocka w pasie: kolumna po kolumnie, w kolumnie od góry. */
function cell(x0: number, yTop: number, idx: number, g: Geometry): Vec3 {
  const c = Math.floor(idx / g.rows);
  const r = idx % g.rows;
  return [x0 + (c + 0.5) * g.pitch, yTop - (r + 0.5) * g.pitch, 0];
}

export const topPos = (L: Layout, i: number): Vec3 => {
  const allCols = Math.ceil(L.t.n / L.g.rows);
  return cell(L.g.xc - (allCols * L.g.pitch) / 2, ROW.topC + (L.g.rows * L.g.pitch) / 2, i, L.g);
};
export const groupPos = (L: Layout, k: number, r: number): Vec3 => cell(L.gx[k], ROW.groupTop, r, L.g);
export const crashPos = (L: Layout, k: number, r: number): Vec3 => cell(L.ax[k], ROW.crashTop, r, L.g);
/** Środek x pasa grupy k i jego części z awariami. */
export const groupCenter = (L: Layout, k: number): number => L.gx[k] + (L.gcols[k] * L.g.pitch) / 2;
export const crashPartCenter = (L: Layout, k: number): number => L.gx[k] + (cols(L.t.crashes[k], L.g.rows) * L.g.pitch) / 2;
export const crashSegCenter = (L: Layout, k: number): number => L.ax[k] + (L.acols[k] * L.g.pitch) / 2;
/** Dół pasa grupy. */
export const groupBottom = (L: Layout): number => ROW.groupTop - L.g.rows * L.g.pitch;
export const topBottom = (L: Layout): number => ROW.topC - (L.g.rows * L.g.pitch) / 2;

// ───────────────────────────── klocki ─────────────────────────────

const blockSize = (g: Geometry): Vec3 => [g.pitch * 0.82, g.pitch * 0.82, 0.1];

export function sessionInfo(i: number, hw: number, crash: boolean): string {
  return `sesja ${fmtInt(i + 1)}: ${HW_NAMES[hw]} sprzęt, ${crash ? 'awaria' : 'bez awarii'}`;
}

/** Pas wszystkich sesji. `colored` = false — klocki szare (nic jeszcze nie wiadomo). */
/**
 * Gotowe listy klocków dla danego świata (klucz: tablica awarii, ta sama we wszystkich krokach z tym samym
 * składem). Listy są tylko czytane, więc kolejne obrazy mogą je współdzielić — klatki animacji są tańsze.
 */
const itemCache = new WeakMap<Uint8Array, Map<string, BlockItem[]>>();
function cached(w: World, key: string, make: () => BlockItem[]): BlockItem[] {
  let m = itemCache.get(w.crash);
  if (!m) itemCache.set(w.crash, (m = new Map()));
  let v = m.get(key);
  if (!v) m.set(key, (v = make()));
  return v;
}

export function topItems(w: World, L: Layout, colored: boolean): BlockItem[] {
  return cached(w, `gora-${colored}`, () => makeTopItems(w, L, colored));
}

function makeTopItems(w: World, L: Layout, colored: boolean): BlockItem[] {
  const size = blockSize(L.g);
  const out: BlockItem[] = [];
  for (let i = 0; i < w.hw.length; i++) {
    const c = w.crash[i] === 1;
    out.push({
      key: i,
      pos: topPos(L, i),
      size,
      color: !colored ? 'neutral' : c ? 'orange' : 'blue',
      tags: colored ? ['sesje', c ? 'awaria' : 'bez-awarii'] : ['sesje'],
      info: colored ? sessionInfo(i, w.hw[i], c) : `sesja ${fmtInt(i + 1)}`,
    });
  }
  return out;
}

/** Tagi klocka grupy k: grupa, awaria w grupie, awaria ogólnie. */
const groupTags = (k: number, c: boolean): string[] => ['sesje', HW_ID[k], c ? `awaria-${HW_ID[k]}` : `bez-${HW_ID[k]}`, c ? 'awaria' : 'bez-awarii'];

/** Położenie klocka: numer sesji, grupa, miejsce w grupie. */
export type At = (i: number, k: number, r: number) => Vec3;

/** Pasy grup; `at` — inne położenie (start animacji: klocki wyłaniają się z pasa wszystkich sesji). */
export function groupItems(w: World, L: Layout, at?: At): BlockItem[] {
  if (!at) return cached(w, 'grupy', () => makeGroupItems(w, L));
  return makeGroupItems(w, L, at);
}

function makeGroupItems(w: World, L: Layout, at?: At): BlockItem[] {
  const size = blockSize(L.g);
  const out: BlockItem[] = [];
  L.members.forEach((m, k) =>
    m.forEach((i, r) => {
      const c = w.crash[i] === 1;
      out.push({ key: `g${k}-${r}`, pos: at ? at(i, k, r) : groupPos(L, k, r), size, color: c ? 'orange' : 'blue', tags: groupTags(k, c), info: sessionInfo(i, k, c) });
    }),
  );
  return out;
}

/** Pas wszystkich awarii (kopie klocków z awarią z pasów grup); `at` jak wyżej. */
export function crashItems(w: World, L: Layout, at?: At): BlockItem[] {
  if (!at) return cached(w, 'awarie', () => makeCrashItems(L));
  return makeCrashItems(L, at);
}

function makeCrashItems(L: Layout, at?: At): BlockItem[] {
  const size = blockSize(L.g);
  const out: BlockItem[] = [];
  L.members.forEach((m, k) => {
    for (let r = 0; r < L.t.crashes[k]; r++) {
      out.push({ key: `a${k}-${r}`, pos: at ? at(m[r], k, r) : crashPos(L, k, r), size, color: 'orange', tags: ['awaria', `awaria-${HW_ID[k]}`], info: sessionInfo(m[r], k, true) });
    }
  });
  return out;
}

// ───────────────────────────── gałęzie i podpisy drzewa ─────────────────────────────

export interface TreeShow {
  /** Pasy grup i gałęzie pierwszego poziomu. */
  groups: boolean;
  /** Gałęzie drugiego poziomu i liczby awarii w grupach. */
  second: boolean;
  /** Pas wszystkich awarii. */
  crashBand: boolean;
}

export function branchLines(L: Layout, show: TreeShow, skip: number | null = null): LineSeries[] {
  const out: LineSeries[] = [];
  if (!show.groups) return out;
  for (let k = 0; k < 3; k++) {
    if (L.t.sizes[k] === 0 || k === skip) continue;
    out.push({
      key: `l1-${k}`,
      points: [
        [L.g.xc, ROW.branchFrom, -0.05],
        [groupCenter(L, k), ROW.branchEnd, -0.05],
      ],
      color: 'ink',
      width: 1.5,
      tags: [HW_ID[k]],
    });
  }
  if (!show.second) return out;
  for (let k = 0; k < 3; k++) {
    if (L.t.crashes[k] === 0 || k === skip) continue;
    out.push({
      key: `l2-${k}`,
      points: [
        [crashPartCenter(L, k), ROW.branch2From, -0.05],
        [show.crashBand ? crashSegCenter(L, k) : crashPartCenter(L, k), show.crashBand ? ROW.crashTop + 0.15 : ROW.branch2Label - 0.6, -0.05],
      ],
      color: 'orange',
      width: 1.5,
      tags: [`awaria-${HW_ID[k]}`],
    });
  }
  return out;
}

/** Trzy podpisy w rzędzie y: rozsunięte, żeby się nie nakładały i nie wychodziły z obszaru drzewa. */
function rowLabels(keys: string[], xs: number[], texts: string[], y: number, style: LabelItem['style'], extra: (k: number) => Partial<LabelItem>): LabelItem[] {
  const ws = texts.map((t) => labelWidth(t, style ?? 'normal'));
  const placed = spread(xs, ws, FRAME.left + 0.1, TREE.x1 + 1.6);
  return keys.map((key, j) => ({ key, pos: [placed[j], y, 0.1] as Vec3, text: texts[j], style, keepLit: true, ...extra(j) }));
}

export interface TreeTexts {
  title: string;
  /** Udziały pokazywane na gałęziach pierwszego poziomu. */
  shares: readonly number[];
  /** Szanse na gałęziach drugiego poziomu. */
  chances: readonly number[];
}

export function treeLabels(L: Layout, show: TreeShow, txt: TreeTexts, skip: number | null = null): LabelItem[] {
  const allCols = Math.ceil(L.t.n / L.g.rows);
  const out: LabelItem[] = [{ key: 'tytul', pos: [L.g.xc - (allCols * L.g.pitch) / 2, ROW.title, 0.1], text: txt.title, style: 'title', anchor: 'left', keepLit: true, tags: ['sesje'] }];
  if (!show.groups) return out;
  const ks = [0, 1, 2].filter((k) => L.t.sizes[k] > 0 && k !== skip);
  out.push(
    ...rowLabels(
      ks.map((k) => `g-${k}`),
      ks.map((k) => groupCenter(L, k)),
      ks.map((k) => `${HW_NAMES[k]}: ${fmtInt(L.t.sizes[k])}`),
      ROW.groupTitle,
      'normal',
      (j) => ({ tags: [HW_ID[ks[j]]] }),
    ),
    ...rowLabels(
      ks.map((k) => `b1-${k}`),
      ks.map((k) => (L.g.xc + groupCenter(L, k)) / 2),
      ks.map((k) => `× ${f2(txt.shares[k])}`),
      ROW.branch1Label,
      'value',
      (j) => ({ tags: [HW_ID[ks[j]]] }),
    ),
  );
  if (!show.second) return out;
  const kc = ks.filter((k) => L.t.crashes[k] > 0);
  out.push(
    ...rowLabels(
      ks.map((k) => `n-${k}`),
      ks.map((k) => groupCenter(L, k)),
      ks.map((k) => `awarie: ${fmtInt(L.t.crashes[k])}`),
      ROW.groupCount,
      'normal',
      (j) => ({ color: 'orange', tags: [`awaria-${HW_ID[ks[j]]}`] }),
    ),
    ...rowLabels(
      kc.map((k) => `b2-${k}`),
      kc.map((k) => (crashPartCenter(L, k) + (show.crashBand ? crashSegCenter(L, k) : crashPartCenter(L, k))) / 2),
      kc.map((k) => `× ${f2(txt.chances[k])}`),
      ROW.branch2Label,
      'value',
      (j) => ({ color: 'orange', tags: [`awaria-${HW_ID[kc[j]]}`] }),
    ),
  );
  if (!show.crashBand) return out;
  const parts = ks.map((k) => fmtInt(L.t.crashes[k]));
  const sum = ks.reduce((a, k) => a + L.t.crashes[k], 0);
  out.push({
    key: 'suma',
    pos: [L.g.xc, ROW.crashLabel, 0.1],
    text: parts.length > 1 ? `wszystkie awarie: ${parts.join(' + ')} = ${fmtInt(sum)}` : `wszystkie awarie: ${fmtInt(sum)}`,
    style: 'value',
    color: 'orange',
    keepLit: true,
    tags: ['awaria'],
  });
  return out;
}

// ───────────────────────────── wykres „średnia ważona” ─────────────────────────────

export const CH = { x: 6.4, y0: -7, y1: 7, mark: [5.5, 7.3] as [number, number], title: 9.75, result: 8.75, bottom: -7.9, bottom2: -8.75 };

export interface ChartOpts {
  /** Górny koniec osi (0,3 albo 0,5). */
  max: number;
  /** Szanse w grupach (kropki) i udziały (pole kropki); null — bez kropek. */
  dots: { shares: readonly number[]; chances: readonly number[] } | null;
  /** Wynik ogólny (znacznik accent) albo null. */
  result: number | null;
  /** Napis przy wyniku (domyślnie „ogólnie”). */
  resultLabel?: string;
  /** Dodatkowe poziome kreski przerywane z podpisem na dole wykresu (średnia prosta, stan przed zmianą). */
  refs: Array<{ key: string; value: number; text: string; tag: string; row?: number }>;
}

export function chartMax(chances: readonly number[]): number {
  return Math.max(...chances) > 0.3 + 1e-9 ? 0.5 : 0.3;
}

export function chartActors(o: ChartOpts): { axis: ActorSpec; lines: ActorSpec; dots: ActorSpec; labels: LabelItem[] } {
  const y = linearScale([0, o.max], [CH.y0, CH.y1]);
  const axis: ActorSpec = {
    kind: 'axis',
    id: 'os',
    from: [CH.x, CH.y0, 0],
    to: [CH.x, CH.y1, 0],
    ticks: axisTicks([0, o.max], o.max > 0.3 ? 5 : 3, (v) => fmtPct(v)),
    tickDir: [-1, 0, 0],
  };
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [{ key: 'w-tytul', pos: [CH.x, CH.title, 0.1], text: 'odsetek awarii w grupach', style: 'title', keepLit: true }];
  if (o.result !== null) {
    series.push({
      key: 'wynik',
      points: [
        [CH.mark[0], y(o.result), 0.3],
        [CH.mark[1], y(o.result), 0.3],
      ],
      color: 'accent',
      width: 3,
      tags: ['wynik'],
    });
    labels.push({ key: 'w-wynik', pos: [CH.x, CH.result, 0.1], text: `${o.resultLabel ?? 'ogólnie'}: ${pct2(o.result)}`, style: 'value', color: 'accent', keepLit: true, tags: ['wynik'] });
  }
  o.refs.forEach((r, j) => {
    series.push({
      key: r.key,
      points: [
        [CH.mark[0], y(r.value), 0.25],
        [CH.mark[1], y(r.value), 0.25],
      ],
      color: 'neutral',
      width: 2,
      dashed: true,
      tags: [r.tag],
    });
    labels.push({ key: `w-${r.key}`, pos: [CH.x, (r.row ?? j) === 0 ? CH.bottom : CH.bottom2, 0.1], text: r.text, style: 'muted', keepLit: true, tags: [r.tag] });
  });
  const items: BlockItem[] = [];
  if (o.dots) {
    const d = o.dots;
    const ks = [0, 1, 2].filter((k) => d.shares[k] > 0);
    const size = (k: number): number => 2.2 * Math.sqrt(d.shares[k]);
    for (const k of ks) {
      items.push({
        key: `d${k}`,
        pos: [CH.x, y(d.chances[k]), 0.2],
        size: size(k),
        color: 'neutral',
        opacity: 0.85,
        tags: [HW_ID[k]],
        info: `${HW_NAMES[k]}: awaria w ${pct0(d.chances[k])} sesji, udział ${f2(d.shares[k])}`,
      });
    }
    // podpisy z prawej, rozsunięte w pionie (przy równych szansach kropki stoją w jednym miejscu)
    const order = [...ks].sort((a, b) => d.chances[a] - d.chances[b] || a - b);
    const h = 0.75;
    const ys = spread(
      order.map((k) => y(d.chances[k])),
      order.map(() => h),
      CH.y0 - 0.6,
      CH.y1 + 0.6,
      0.05,
    );
    order.forEach((k, j) => {
      labels.push({ key: `w-d${k}`, pos: [CH.x + size(k) / 2 + 0.15, ys[j], 0.1], text: `${HW_NAMES[k]}: ${pct0(d.chances[k])}`, style: 'normal', anchor: 'left', keepLit: true, tags: [HW_ID[k]] });
    });
  }
  return {
    axis,
    lines: { kind: 'lines', id: 'znaczniki', series },
    dots: { kind: 'blocks', id: 'kropki', shape: 'sphere', items },
    labels,
  };
}

// ───────────────────────────── cała scena ─────────────────────────────

export interface TreeSceneOpts {
  world: World;
  tally: Tally;
  /** Czy klocki mają już kolory awarii. */
  colored: boolean;
  show: TreeShow;
  texts: TreeTexts;
  chart: ChartOpts;
  caption: string;
  overlays?: OverlaySpec[];
  /** Położenia startowe klocków grup / pasa awarii (klatki animacji). */
  at?: { groups?: At; crash?: At };
}

/** Scena drzewa z wykresem. Zawsze ci sami aktorzy w tej samej kolejności (puste, gdy niewidoczni). */
export function treeScene(o: TreeSceneOpts): SceneSpec {
  const L = layout(o.world, o.tally);
  // listy klocków pasów grup i awarii liczymy od razu (pamięć podręczna), żeby pierwsza klatka animacji
  // kolejnego kroku nie musiała ich budować
  groupItems(o.world, L);
  crashItems(o.world, L);
  const ch = chartActors(o.chart);
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'gora', shape: 'box', items: topItems(o.world, L, o.colored) },
    { kind: 'blocks', id: 'grupy', shape: 'box', items: o.show.groups ? groupItems(o.world, L, o.at?.groups) : [] },
    { kind: 'blocks', id: 'awarie', shape: 'box', items: o.show.crashBand ? crashItems(o.world, L, o.at?.crash) : [] },
    { kind: 'lines', id: 'galezie', series: branchLines(L, o.show) },
    ch.axis,
    ch.lines,
    ch.dots,
    { kind: 'labels', id: 'podpisy', items: [...treeLabels(L, o.show, o.texts), ...ch.labels] },
  ];
  return { camera: CAM, actors, caption: o.caption, ...(o.overlays ? { overlays: o.overlays } : {}) };
}

// ───────────────────────────── panele: drzewo i tabela ─────────────────────────────

export function treeOverlay(t: Tally, shares: readonly number[], chances: readonly number[], placement: 'corner' | 'full' = 'full'): OverlaySpec {
  return {
    kind: 'tree',
    id: 'drzewo',
    title: 'Te same liczby jako drzewo',
    placement,
    root: {
      label: 'wszystkie sesje',
      value: fmtInt(t.n),
      tag: 'sesje',
      children: [0, 1, 2].map((k) => ({
        label: HW_NAMES[k],
        value: fmtInt(t.sizes[k]),
        edge: `× ${f2(shares[k])}`,
        tag: HW_ID[k],
        children: [
          { label: 'awaria', value: fmtInt(t.crashes[k]), edge: `× ${f2(chances[k])}`, tag: `awaria-${HW_ID[k]}`, color: 'orange' as const },
          { label: 'bez awarii', value: fmtInt(t.sizes[k] - t.crashes[k]), edge: `× ${f2(1 - chances[k])}`, tag: `bez-${HW_ID[k]}`, color: 'blue' as const },
        ],
      })),
    },
  };
}

export function tableOverlay(t: Tally, placement: 'corner' | 'full' = 'full'): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title: 'Te same liczby jako tabela',
    placement,
    columns: ['awaria', 'bez awarii', 'razem'],
    rows: [
      ...[0, 1, 2].map((k) => ({
        header: HW_NAMES[k],
        cells: [
          { text: fmtInt(t.crashes[k]), tag: `awaria-${HW_ID[k]}` },
          { text: fmtInt(t.sizes[k] - t.crashes[k]), tag: `bez-${HW_ID[k]}` },
          { text: fmtInt(t.sizes[k]), tag: HW_ID[k], strong: true },
        ],
      })),
      {
        header: 'razem',
        cells: [
          { text: fmtInt(t.total), tag: 'awaria', strong: true },
          { text: fmtInt(t.n - t.total), tag: 'bez-awarii', strong: true },
          { text: fmtInt(t.n), tag: 'sesje', strong: true },
        ],
      },
    ],
  };
}

// ───────────────────────────── sceny pułapek i zadań: pasek wag + oś odsetka ─────────────────────────────

/** Kamera scen pułapek i zadań (obszar ok. 667 × 450 i 624 × 470 px). */
export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.2, viewWidth: 22.5 };
/** Piksele na jednostkę w scenie pułapki (najwęższy z obu obszarów). */
export const FLAT_PPU = 27.7;
export const WC = { x0: -9, x1: 9, barY: 4.2, barH: 0.9, barTitle: 5.9, barLabel: 2.95, axisY: -0.6, dotLabel: 0.75, res: -2.35, ref: -3.15, note: -4.6 };

export interface WeightChartOpts {
  weights: readonly number[];
  chances: readonly number[];
  /** Grupy pominięte (wyszarzone, poza wynikiem). */
  skip?: number | null;
  result: number;
  resultLabel: string;
  refs: Array<{ key: string; value: number; text: string; tag: string }>;
  note?: string;
  title: string;
  /** Napis wagi grupy na pasku (domyślnie udział w procentach). */
  weightText?: (k: number) => string;
}

/** Pasek wag grup (u góry) i oś odsetka awarii z kropkami grup, kreską wyniku i kreskami odniesienia (u dołu). */
export function weightChart(o: WeightChartOpts): SceneSpec {
  const x = linearScale([0, 0.3], [WC.x0, WC.x1]);
  const skip = o.skip ?? null;
  const total = o.weights.reduce((a, b) => a + b, 0);
  const bars: BlockItem[] = [];
  const barLabels: { key: string; x: number; text: string; k: number }[] = [];
  let left = WC.x0;
  [0, 1, 2].forEach((k) => {
    const w = total > 0 ? (o.weights[k] / total) * (WC.x1 - WC.x0) : 0;
    if (w <= 0) return;
    const off = k === skip;
    bars.push({ key: `w${k}`, pos: [left + w / 2, WC.barY, 0], size: [Math.max(0.02, w - 0.08), WC.barH, 0.2], color: off ? 'muted' : 'neutral', opacity: off ? 0.35 : 1, tags: [HW_ID[k]], info: `${HW_NAMES[k]}: udział ${f2(o.weights[k] / total)}${off ? ', pominięty' : ''}` });
    barLabels.push({ key: `wl${k}`, x: left + w / 2, text: `${HW_NAMES[k]}: ${o.weightText ? o.weightText(k) : pct0(o.weights[k])}${off ? ' (pominięty)' : ''}`, k });
    left += w;
  });
  const lo = -11.1;
  const hi = 11.1;
  const placeRow = (items: { key: string; x: number; text: string }[], y: number, style: string): LabelItem[] => {
    const ws = items.map((it) => labelWidth(it.text, style, FLAT_PPU));
    const xs = spread(
      items.map((it) => it.x),
      ws,
      lo,
      hi,
    );
    return items.map((it, j) => ({ key: it.key, pos: [xs[j], y, 0.1] as Vec3, text: it.text, style: style as LabelItem['style'], keepLit: true }));
  };
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [WC.x0, WC.barTitle, 0.1], text: o.title, style: 'title', anchor: 'left', keepLit: true },
    ...placeRow(barLabels, WC.barLabel, 'normal').map((l, j) => ({ ...l, tags: [HW_ID[barLabels[j].k]] })),
  ];
  const ks = [0, 1, 2].filter((k) => o.weights[k] > 0);
  const dots: BlockItem[] = ks.map((k) => ({
    key: `d${k}`,
    pos: [x(o.chances[k]), WC.axisY, 0.2],
    size: 1.5 * Math.sqrt(o.weights[k] / (total || 1)),
    color: k === skip ? 'muted' : 'neutral',
    opacity: k === skip ? 0.35 : 0.85,
    tags: [HW_ID[k]],
    info: `${HW_NAMES[k]}: awaria w ${pct0(o.chances[k])} sesji`,
  }));
  const dl = ks.map((k) => ({ key: `dl${k}`, x: x(o.chances[k]), text: `${HW_NAMES[k]}: ${pct0(o.chances[k])}`, k })).sort((a, b) => a.x - b.x);
  labels.push(...placeRow(dl, WC.dotLabel, 'normal').map((l, j) => ({ ...l, tags: [HW_ID[dl[j].k]] })));
  const vline = (key: string, v: number, color: 'accent' | 'neutral', dashed: boolean, tag: string): LineSeries => ({
    key,
    points: [
      [x(v), WC.axisY - 0.95, 0.3],
      [x(v), WC.axisY + 0.95, 0.3],
    ],
    color,
    width: color === 'accent' ? 3 : 2,
    dashed,
    tags: [tag],
  });
  const series: LineSeries[] = [vline('wynik', o.result, 'accent', false, 'wynik'), ...o.refs.map((r) => vline(r.key, r.value, 'neutral', true, r.tag))];
  labels.push(...placeRow([{ key: 'wynik', x: x(o.result), text: `${o.resultLabel}: ${pct2(o.result)}` }], WC.res, 'value').map((l) => ({ ...l, color: 'accent' as const, tags: ['wynik'] })));
  o.refs.forEach((r, j) => labels.push(...placeRow([{ key: `r-${r.key}`, x: x(r.value), text: r.text }], WC.ref - 0.8 * j, 'muted').map((l) => ({ ...l, tags: [r.tag] }))));
  if (o.note) labels.push({ key: 'uwaga', pos: [0, WC.note, 0.1], text: o.note, style: 'normal', keepLit: true });
  return {
    camera: FLAT,
    actors: [
      { kind: 'blocks', id: 'wagi', shape: 'box', items: bars },
      { kind: 'axis', id: 'os', from: [WC.x0, WC.axisY, 0], to: [WC.x1, WC.axisY, 0], ticks: axisTicks([0, 0.3], 4, (v) => fmtPct(v)) },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
      { kind: 'lines', id: 'linie', series },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: 'U góry pasek wag: szerokość części to udział grupy. Na dole oś odsetka awarii: kropki grup (pole ~ udział) i kreska wyniku ogólnego.',
  };
}
