/**
 * Lekcja 0.1 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Wykres płaski (kamera ortograficzna): oś pozioma — numer sesji w logu, oś pionowa — czas klatki (ms).
 * Sesja = niebieski słupek; sesja wyróżniona — pomarańczowa; wynik działania (średnia, suma, kropki-średnie)
 * — kolor `accent`; prawda generatora μ — przerywana linia `ink`.
 *
 * Kamera dopasowuje się do najwyższej wartości (krok 3, wieża sumy w kroku 5, piaskownica). Podpisy, które
 * mają stać w stałej odległości od czegoś (pasek symboli u góry, podpisy linii), są liczone w pikselach
 * obszaru sceny i przeliczane na jednostki przez `ppuOf` — dzięki temu nie zachodzą na siebie przy oddaleniu.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries } from '../../engine/types';
import { BAND_SHARE, SYM, xSub } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

/** Czas w ms z jednym miejscem: „18,6”, „20,0”. */
export const ms1 = (v: number): string => fmtFixed(v, 1);
/** Średnia (do dwóch miejsc, bez zbędnych zer): „20,4”, „20,37”. */
export const ms2 = (v: number): string => fmtNum(v, 2);
/** Średnia ze stałą liczbą miejsc (2): „17,95”, „21,80” — do zestawień najmniejsza/największa. */
export const ms2f = (v: number): string => fmtFixed(v, 2);
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Miejscownik: „przy 10 sesjach”, „przy 1 sesji”. */
export const sesjach = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'sesji' : 'sesjach'}`;
/** „95%” — jaka część średnich mieści się w przedziale z rachunku. */
export const BAND_TXT = fmtPct(BAND_SHARE);
/** Dopełniacz: „z 10 sesji”, „z 1 sesji” (ta sama forma dla każdej liczby). */
export const sesjiDop = (n: number): string => `${fmtInt(n)} sesji`;

// ───────────────────────────── obszary i kamera ─────────────────────────────

export interface Area {
  W: number;
  H: number;
  /** Zapas u góry (px) na pasek symboli i podpisy. */
  top: number;
  /** Zapas u dołu (px) na podpisy osi. */
  bottom: number;
}
export const AREA_STEPS: Area = { W: 684, H: 631, top: 215, bottom: 80 };
export const AREA_TRAP: Area = { W: 667, H: 450, top: 100, bottom: 72 };
export const AREA_TASK: Area = { W: 624, H: 470, top: 90, bottom: 72 };

/** Jednostki sceny na 1 ms. */
export const YS = 0.33;
/** Oś pionowa (x), koniec linii poziomych, środek kadru w poziomie. */
export const AX0 = -9.6;
export const RIGHT = 4.7;
export const CX = -0.4;
/** Najmniejsza szerokość kadru (jednostki): od podpisów osi pionowej do podpisów linii. */
const VIEW_W = 22.4;
/** Kolumna kropek-średnich i miejsce na wieżę sumy. */
export const DOTS = { x0: 5.3, x1: 6.7 };
export const TOWER = { x: 6.0, w: 2.0 };
/** Podpisy linii: bez kropek tuż za końcem linii, z kropkami — za kolumną kropek. */
export const LABEL_X = { plain: RIGHT + 0.2, dots: 7.0 };

/** Górny koniec osi pionowej (ms): co najmniej 30, z zapasem nad najwyższą wartością. */
export const axisTop = (maxMs: number): number => Math.max(30, Math.ceil((maxMs + 2) / 10) * 10);

/** Kamera wykresu: oś pionowa do `topMs` mieści się między zapasami obszaru. */
export function chartCam(topMs: number, a: Area = AREA_STEPS): CameraSpec {
  const topU = topMs * YS;
  const ppu = Math.min(a.W / VIEW_W, (a.H - a.top - a.bottom) / topU);
  const vh = a.H / ppu;
  const cy = -a.bottom / ppu + vh / 2;
  return { mode: 'ortho', position: [CX, cy, 30], target: [CX, cy, 0], viewHeight: vh, viewWidth: a.W / ppu };
}

/** Pikseli na jednostkę sceny przy danej kamerze i obszarze. */
export function ppuOf(cam: CameraSpec, a: Area = AREA_STEPS): number {
  const vh = Math.max(cam.viewHeight ?? 12, ((cam.viewWidth ?? 0) * a.H) / a.W);
  return a.H / vh;
}

/** Przy takim lub mniejszym ppu podpisy wartości nad słupkami zachodziłyby na siebie — chowamy je. */
export const PPU_LABELS = 28;

// ───────────────────────────── słupki i osie ─────────────────────────────

/** Odstęp słupków przy n sesjach (10 sesji: 1,4). */
export const barStep = (n: number): number => (n > 1 ? Math.min(1.4, 12.6 / (n - 1)) : 1.4);
/** Środek słupka sesji i (od 1). */
export const barX = (i: number, n: number): number => AX0 + 0.9 + (i - 1) * barStep(n);
/** Szerokość słupka. */
export const barW = (n: number): number => Math.min(0.8, barStep(n) * 0.6);

export interface AxesOptions {
  n: number;
  topMs: number;
  /** Podpis kreski pod sesją i ('' — bez podpisu). */
  tick?: (i: number) => string;
  /** Pikseli na jednostkę (przy oddaleniu podpisy kresek rzedną, żeby nie wchodziły na siebie). */
  ppu?: number;
  opacity?: number;
  /** Tytuł osi poziomej (domyślnie „numer sesji w logu”). */
  xTitle?: string;
}

/** Tytuł osi poziomej po ułożeniu słupków od najmniejszego. */
export const X_TITLE_SORTED = 'miejsce w szeregu (od najmniejszego)';

/** Najmniejszy odstęp podpisów kresek osi poziomej (px) — mieści „x₁₀”. */
const TICK_GAP_PX = 34;

/** Oś pozioma (numer sesji) i pionowa (czas klatki). Id stałe: 'os-x', 'os-y'. */
export function axesActors(o: AxesOptions): ActorSpec[] {
  const tick = o.tick ?? ((i: number) => fmtInt(i));
  const every = Math.max(1, Math.ceil(TICK_GAP_PX / (barStep(o.n) * (o.ppu ?? AREA_STEPS.W / VIEW_W))));
  const ticks = Array.from({ length: o.n }, (_, k) => {
    const i = k + 1;
    const label = (i - 1) % every === 0 ? tick(i) : '';
    return { t: (barX(i, o.n) - AX0) / (RIGHT - AX0), ...(label ? { label } : {}) };
  });
  const yTicks = axisTicks([0, o.topMs], 4, (v) => fmtInt(v));
  const op = o.opacity ?? 1;
  return [
    { kind: 'axis', id: 'os-x', from: [AX0, 0, 0], to: [RIGHT, 0, 0], ticks, title: o.xTitle ?? 'numer sesji w logu', opacity: op },
    {
      kind: 'axis',
      id: 'os-y',
      from: [AX0, 0, 0],
      to: [AX0, o.topMs * YS, 0],
      ticks: yTicks,
      title: 'czas klatki, ms',
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: RIGHT - AX0 },
      opacity: op,
    },
  ];
}

export interface BarLook {
  color?: (i: number) => Color;
  opacity?: (i: number) => number;
  tags?: (i: number) => string[];
  info?: (i: number) => string;
}

/** Tagi słupka sesji i: wszystkie sesje + numer (dla `i = 1` w pasku symboli). */
export const barTags = (i: number): string[] => ['sesje', `x${i}`];

/** Słupki sesji: klucz `s<i>`, stoją na osi poziomej. */
export function barItems(values: readonly number[], look: BarLook = {}): BlockItem[] {
  const n = values.length;
  return values.map((v, k) => {
    const i = k + 1;
    const h = v * YS;
    return {
      key: `s${i}`,
      pos: [barX(i, n), h / 2, 0],
      size: [barW(n), h, 0.4],
      color: look.color?.(i) ?? 'blue',
      opacity: look.opacity?.(i) ?? 1,
      tags: look.tags?.(i) ?? barTags(i),
      info: look.info?.(i) ?? `sesja ${fmtInt(i)}: ${ms1(v)} ms`,
    };
  });
}

/** Podpisy wartości nad słupkami (klucz `v<i>`), tylko gdy `show(i)`. */
export function valueLabels(
  values: readonly number[],
  show: (i: number) => boolean,
  color: (i: number) => Color = () => 'ink',
  opacity = 1,
  ppu: number = AREA_STEPS.W / VIEW_W,
): LabelItem[] {
  const n = values.length;
  const out: LabelItem[] = [];
  values.forEach((v, k) => {
    const i = k + 1;
    if (!show(i)) return;
    out.push(clearOfAxis({ key: `v${i}`, pos: [barX(i, n), v * YS, 0.3], text: ms1(v), style: 'normal', anchor: 'bottom', color: color(i), tags: barTags(i), opacity }, ppu));
  });
  return out;
}

/**
 * Podpis nad słupkiem przy lewym brzegu wykresu wchodziłby na podpisy osi pionowej: przesuwamy go w prawo,
 * aż jego lewy brzeg stanie za osią (szerokość szacowana z liczby znaków, jak w testach kadru).
 */
export function clearOfAxis(l: LabelItem, ppu: number): LabelItem {
  const charPx = l.style === 'value' ? 8.8 : l.style === 'muted' ? 6.6 : 7;
  const half = (l.text.length * charPx + 10) / 2 / ppu;
  const left = l.pos[0] - half;
  const min = AX0 + 0.15;
  return left >= min ? l : { ...l, pos: [l.pos[0] + (min - left), l.pos[1], l.pos[2]] };
}

/** Pozioma linia na wysokości `ms` od osi pionowej do końca wykresu. */
export function hLine(key: string, ms: number, color: Color, extra: Partial<LineSeries> = {}): LineSeries {
  return {
    key,
    points: [
      [AX0, ms * YS, 0.35],
      [RIGHT, ms * YS, 0.35],
    ],
    color,
    width: 2.5,
    ...extra,
  };
}

export interface LineLabel {
  key: string;
  text: string;
  ms: number;
  color: Color;
  style: LabelItem['style'];
  tags: string[];
}

/**
 * Podpisy linii poziomych przy prawym końcu. Najwyższa linia ma podpis nad sobą, pozostałe pod sobą —
 * dwie bliskie linie (średnia 20,4 i μ = 20,05) nie dostają podpisów jeden na drugim.
 */
export function lineLabels(entries: LineLabel[], x: number, ppu: number, opacity = 1): LabelItem[] {
  const sorted = [...entries].sort((a, b) => b.ms - a.ms || a.key.localeCompare(b.key));
  return sorted.map((e, k) => ({
    key: e.key,
    pos: [x, e.ms * YS + ((k === 0 ? 12 : -12) - (k > 1 ? 20 * (k - 1) : 0)) / ppu, 0.3],
    text: e.text,
    style: e.style,
    color: e.color,
    anchor: 'left',
    tags: e.tags,
    opacity,
  }));
}

/** Kropki-średnie innych zestawów sesji (klucz `d<j>`), w kolumnie obok wykresu. */
export function dotItems(means: readonly number[], setSize: number, opacity = 1): BlockItem[] {
  const m = means.length;
  return means.map((v, k) => ({
    key: `d${k + 1}`,
    pos: [DOTS.x0 + (m > 1 ? (((k * 7) % m) / (m - 1)) * (DOTS.x1 - DOTS.x0) : 0), v * YS, 0.4],
    size: 0.3,
    color: 'accent',
    opacity,
    tags: ['inne'],
    info: `inny zestaw ${fmtInt(k + 1)}: średnia z ${sesjiDop(setSize)} = ${ms2(v)} ms`,
  }));
}

// ───────────────────────────── pasek symboli ─────────────────────────────

/** Ile symboli już wprowadzono: 1 — xᵢ, 2 — Σ z zakresem, 3 — x̄ = 1/n ·, 4 — μ̂ =. */
export type SymbolLevel = 0 | 1 | 2 | 3 | 4;

/** Tagi elementów paska (do `emphasize` w kroku 8 i podświetlania klocków). */
export const SYMTAG = { xi: 'sym-xi', range: 'sym-zakres', sigma: 'sym-sigma', inv: 'sym-1n', xbar: 'sym-xbar', hat: 'sym-hat' };

interface SymbolSpec {
  key: string;
  text: string;
  dx: number;
  dy: number;
  style: LabelItem['style'];
  tags: string[];
  level: SymbolLevel;
}

const SYMBOLS: SymbolSpec[] = [
  { key: 'sym-muhat', text: SYM.muhat, dx: -156, dy: 0, style: 'value', tags: [SYMTAG.hat, 'srednia'], level: 4 },
  { key: 'sym-eq0', text: '=', dx: -128, dy: 0, style: 'value', tags: [SYMTAG.hat], level: 4 },
  { key: 'sym-xbar', text: SYM.xbar, dx: -100, dy: 0, style: 'value', tags: [SYMTAG.xbar, 'srednia'], level: 3 },
  { key: 'sym-eq', text: '=', dx: -72, dy: 0, style: 'value', tags: [SYMTAG.xbar], level: 3 },
  { key: 'sym-1n', text: '1/n', dx: -38, dy: 0, style: 'value', tags: [SYMTAG.inv, 'n'], level: 3 },
  { key: 'sym-dot', text: '·', dx: -6, dy: 0, style: 'value', tags: [SYMTAG.inv], level: 3 },
  { key: 'sym-sigma', text: SYM.sigma, dx: 20, dy: 0, style: 'value', tags: [SYMTAG.sigma, 'sesje'], level: 2 },
  { key: 'sym-n', text: 'n', dx: 20, dy: -20, style: 'muted', tags: [SYMTAG.range, 'n'], level: 2 },
  { key: 'sym-i1', text: 'i = 1', dx: 20, dy: 20, style: 'muted', tags: [SYMTAG.range, 'x1'], level: 2 },
  { key: 'sym-xi', text: SYM.xi, dx: 52, dy: 0, style: 'value', tags: [SYMTAG.xi, 'sesje'], level: 1 },
];

/** Środek paska symboli: 34 px pod górną krawędzią kadru. */
const BAR_TOP_PX = 34;

/** Punkt sceny przesunięty o (dx, dy) pikseli od środka paska symboli. */
export function symbolPoint(cam: CameraSpec, dx: number, dy: number, a: Area = AREA_STEPS): [number, number, number] {
  const ppu = ppuOf(cam, a);
  const vh = a.H / ppu;
  return [cam.target[0] + dx / ppu, cam.target[1] + vh / 2 - (BAR_TOP_PX + dy) / ppu, 1];
}

/** Pasek symboli: elementy do poziomu `level`; `xiTags` — dokąd prowadzi xᵢ (w kroku 4: do wybranej sesji). */
export function symbolBar(level: SymbolLevel, cam: CameraSpec, opts: { xiTags?: string[]; opacity?: number; only?: SymbolLevel } = {}): LabelItem[] {
  return SYMBOLS.filter((s) => (opts.only === undefined ? s.level <= level : s.level === opts.only)).map((s) => ({
    key: s.key,
    pos: symbolPoint(cam, s.dx, s.dy),
    text: s.text,
    style: s.style,
    color: s.style === 'value' ? 'accent' : 'ink',
    tags: s.key === 'sym-xi' && opts.xiTags ? [SYMTAG.xi, ...opts.xiTags] : s.tags,
    opacity: opts.opacity ?? 1,
  }));
}

/** Wiersz opisu pod paskiem symboli (krok 8 i legenda kroku 7): numer wiersza od 0. */
export function underBar(key: string, row: number, text: string, cam: CameraSpec, tags: string[] = [], opacity = 1): LabelItem {
  return { key, pos: symbolPoint(cam, -160, 46 + 18 * row), text, style: 'muted', anchor: 'left', tags, opacity };
}

/** Podpis „n = 10 sesji” przy prawym końcu osi poziomej (tag 'n' — łączy go z n w pasku symboli). */
export function nLabel(n: number, cam: CameraSpec, a: Area = AREA_STEPS, opacity = 1): LabelItem {
  return { key: 'n', pos: [RIGHT + 0.15, -14 / ppuOf(cam, a), 0.3], text: `n = ${sesji(n)}`, style: 'normal', anchor: 'left', tags: ['n'], opacity };
}

/** Indeksy pod słupkami (krok 4 i dalej): x₁ … x₁₀. */
export const indexTick = (i: number): string => xSub(i);
