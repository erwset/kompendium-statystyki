/**
 * Lekcja 2.6 — budowa obrazu. Czyste funkcje: liczby → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna wzdłuż osi z: x w prawo, y w górę). Cztery obrazy na tej samej scenie,
 * zawsze z tym samym zestawem aktorów (stałe id), żeby przejścia między krokami były płynne:
 *   - wykres: oś pozioma „liczba sesji”, pionowa „szansa”; niebieska krzywa „ani razu”, pomarańczowa
 *     „co najmniej raz”, szara przerywana prosta „n × p” (dodawanie), kreska `accent` w bieżącym n;
 *   - kwadrat jednostkowy dwóch wejść do Tunelu (kształt L = przycięcie co najmniej raz);
 *   - pasek przetrwania: pas „jeszcze bez przycięcia” kurczy się przy każdym wejściu, ścięte kawałki
 *     (pomarańczowe) zjeżdżają w dół do własnych rzędów;
 *   - kalendarz: klocek = dzień; pomarańczowy — był co najmniej jeden błąd, niebieski — dzień bez błędu.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale, logAxisTicks, logScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { P_CLIP, WEEK, roundTo } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Miejscownik: „przy 1 sesji”, „przy 200 sesjach”. */
export const sesjachLoc = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
export const wejsc = (n: number): string => fmtCount(n, 'wejście', 'wejścia', 'wejść');
/** Miejscownik: „w 3 wejściach”. */
export const wejsciachLoc = (n: number): string => fmtCountCase(n, 'wejściu', 'wejściach');
/** Szansa z krzywej: cztery miejsca po przecinku. */
export const P4 = 4;
export const f4 = (x: number): string => fmtFixed(x, P4);
/** Szansa dnia (5 000 sesji): pięć miejsc — inaczej 365 × 0,0067 nie dałoby 2,45. */
export const P5 = 5;
export const f5 = (x: number): string => fmtFixed(x, P5);
/** Szanse Tunelu są dokładne (0,3; 0,21; 0,147) — bez zbędnych zer, najwyżej trzy miejsca. */
export const ft = (x: number): string => fmtNum(x, 3);
/** Szansa w jednym powtórzeniu (0,001; 0,3; 0,0001) — dokładnie, bez zbędnych zer. */
export const fp = (x: number): string => fmtNum(x, 4);
/** Wynik dodawania n × p obok szansy z krzywej: poniżej 1 cztery miejsca (jak krzywa), od 1 w górę bez zbędnych zer. */
export const fadd = (x: number): string => (x < 1 ? fmtFixed(x, P4) : fmtNum(x, 4));
/** Para „ani razu” / „co najmniej raz” z d miejscami: druga liczba to dopełnienie pierwszej, pokazanej. */
export function pair(noneValue: number, d: number): { none: number; least: number; noneText: string; leastText: string } {
  const n = roundTo(noneValue, d);
  const l = roundTo(1 - n, d);
  return { none: n, least: l, noneText: fmtFixed(n, d), leastText: fmtFixed(l, d) };
}

// ───────────────────────────── kamery ─────────────────────────────

/** Kroki i piaskownica (684 × 631 px): widać x ∈ [−11,7; 11,7], y ∈ [−10,8; 10,8]. */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
/** Pułapki (667 × 450 px): y ∈ [−7,9; 7,9]. */
export const CAM_TRAP: CameraSpec = { ...CAM, viewHeight: 15.8 };
/** Zadania (624 × 470 px): y ∈ [−8,8; 8,8]. */
export const CAM_TASK: CameraSpec = { ...CAM, viewHeight: 17.6 };

// ───────────────────────────── wykres ─────────────────────────────

export interface ChartFrame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Zakres osi liczby sesji. */
  domain: [number, number];
  log: boolean;
}

export const CHART_STEPS: ChartFrame = { x0: -8.4, x1: 9.6, y0: -5.6, y1: 6.4, domain: [0, 10000], log: false };
export const CHART_SANDBOX: ChartFrame = { x0: -8.4, x1: 9.6, y0: -1.4, y1: 7.0, domain: [1, 10000], log: true };
export const CHART_TRAP: ChartFrame = { x0: -8.4, x1: 9.6, y0: -4.2, y1: 4.6, domain: [0, 2000], log: false };
export const CHART_TASK: ChartFrame = { x0: -8.4, x1: 9.6, y0: -4.6, y1: 5.2, domain: [0, 6000], log: false };

export const withDomain = (f: ChartFrame, domain: [number, number]): ChartFrame => ({ ...f, domain });

export function xOf(f: ChartFrame, n: number): number {
  return (f.log ? logScale(f.domain, [f.x0, f.x1]) : linearScale(f.domain, [f.x0, f.x1]))(n);
}
export const yOf = (f: ChartFrame, v: number): number => f.y0 + (f.y1 - f.y0) * v;

/** Liczba punktów każdej krzywej (stała — silnik nie przebudowuje geometrii przy zmianie suwaka). */
const CURVE_POINTS = 241;

function sampleN(f: ChartFrame, i: number, end = f.domain[1]): number {
  const u = i / (CURVE_POINTS - 1);
  const [a] = f.domain;
  return f.log ? Math.exp(Math.log(a) + (Math.log(end) - Math.log(a)) * u) : a + (end - a) * u;
}

const curveCache = new Map<string, Vec3[]>();

/**
 * Punkty krzywej „ani razu” (which = 'none') albo „co najmniej raz” ('least') dla szansy p i paczek po k:
 * szansa braku przy n sesjach = (1 − p) do potęgi (n / k). Rysunek — wykładnik może być ułamkiem.
 */
export function curvePoints(f: ChartFrame, p: number, k: number, which: 'none' | 'least'): Vec3[] {
  const key = `${f.x0}|${f.x1}|${f.y0}|${f.y1}|${f.domain}|${f.log}|${p}|${k}|${which}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const lq = Math.log1p(-p);
  const out: Vec3[] = [];
  for (let i = 0; i < CURVE_POINTS; i++) {
    const n = sampleN(f, i);
    const q = Math.exp((n / k) * lq);
    out.push([xOf(f, n), yOf(f, which === 'none' ? q : 1 - q), 0.05]);
  }
  if (curveCache.size > 300) curveCache.clear();
  curveCache.set(key, out);
  return out;
}

/** Prosta „n × p” (dodawanie) — do miejsca, w którym dochodzi do 1 (dalej szansy nie ma). */
export function linePoints(f: ChartFrame, p: number): Vec3[] {
  const end = Math.min(f.domain[1], 1 / p);
  const out: Vec3[] = [];
  for (let i = 0; i < CURVE_POINTS; i++) {
    const n = sampleN(f, i, Math.max(end, f.domain[0]));
    out.push([xOf(f, n), yOf(f, Math.min(1, n * p)), 0.04]);
  }
  return out;
}

export interface CurveOptions {
  p: number;
  k?: number;
  none?: boolean;
  least?: boolean;
  line?: boolean;
  opacity?: number;
}

/** Serie krzywych (stałe klucze; schowana seria ma krycie 0). */
export function curveSeries(f: ChartFrame, o: CurveOptions): LineSeries[] {
  const k = o.k ?? 1;
  const op = o.opacity ?? 1;
  return [
    { key: 'ani', points: curvePoints(f, o.p, k, 'none'), color: 'blue', width: 3, opacity: o.none === false ? 0 : op, tags: ['ani-razu'] },
    { key: 'co-najmniej', points: curvePoints(f, o.p, k, 'least'), color: 'orange', width: 3, opacity: o.least === false ? 0 : op, tags: ['co-najmniej'] },
    { key: 'prosta', points: linePoints(f, o.p), color: 'neutral', width: 2, dashed: true, opacity: o.line ? op : 0, tags: ['dodawanie'] },
  ];
}

/** Kreski osi liczby sesji. */
function nTicks(f: ChartFrame): AxisTick[] {
  return f.log ? logAxisTicks(f.domain, 5, fmtInt) : axisTicks(f.domain, 5, fmtInt);
}

/** Tło i dwie osie wykresu (stałe id); `opacity` 0 chowa wykres razem z podpisami kresek. */
export function chartBase(f: ChartFrame, opacity = 1, nTitle = 'liczba sesji'): ActorSpec[] {
  const w = f.x1 - f.x0;
  return [
    { kind: 'plane', id: 'tlo', center: [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, -0.05], size: [w, f.y1 - f.y0], normal: 'z', color: 'floor', opacity: 0.5 * opacity },
    { kind: 'axis', id: 'os-n', from: [f.x0, f.y0, 0], to: [f.x1, f.y0, 0], ticks: nTicks(f), title: f.log ? `${nTitle} (skala logarytmiczna)` : nTitle, opacity },
    {
      kind: 'axis',
      id: 'os-szansa',
      from: [f.x0, f.y0, 0],
      to: [f.x0, f.y1, 0],
      ticks: axisTicks([0, 1], 5, (v) => fmtFixed(v, 1)),
      title: 'szansa',
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: w },
      opacity,
    },
  ];
}

/** Pozioma przerywana linia progu (np. 50%) z podpisem za prawą krawędzią wykresu. */
export function thresholdParts(f: ChartFrame, v: number, key: string, text: string): { series: LineSeries; label: LabelItem } {
  const y = yOf(f, v);
  return {
    series: { key: `prog-${key}`, points: [[f.x0, y, 0.03], [f.x1, y, 0.03]], color: 'ink', width: 1.5, dashed: true, opacity: 0.8, tags: ['prog'] },
    label: { key: `prog-${key}`, pos: [f.x1 + 0.15, y, 0], text, style: 'muted', anchor: 'left', keepLit: true },
  };
}

export interface MarkerValues {
  n: number;
  /** Pokazane wartości (już zaokrąglone) i ich napisy. */
  noneText: string;
  leastText: string;
  none: number;
  least: number;
  /** Dodawanie n × p (null — bez podpisu prostej). */
  add?: { value: number; text: string } | null;
  /** Podpis przy dole kreski (domyślnie „N sesji”). */
  nText?: string;
}

/**
 * Kreska `accent` w bieżącym n, kropki na krzywych i podpisy wartości. Podpisy stoją na wysokości kropek,
 * rozsunięte tak, żeby na siebie nie wchodziły; przy prawej krawędzi przechodzą na lewą stronę kreski.
 */
export function markerParts(f: ChartFrame, m: MarkerValues, opacity = 1): { series: LineSeries[]; dots: BlockItem[]; labels: LabelItem[] } {
  const x = xOf(f, m.n);
  const right = x < (f.x0 + f.x1) / 2 + 2.6;
  const lx = right ? x + 0.25 : x - 0.25;
  const anchor = right ? 'left' : 'right';
  const want: Array<{ key: string; y: number; text: string; color: Color; tag: string }> = [
    { key: 'w-ani', y: yOf(f, m.none), text: `ani razu: ${m.noneText}`, color: 'blue', tag: 'ani-razu' },
    { key: 'w-co', y: yOf(f, m.least), text: `co najmniej raz: ${m.leastText}`, color: 'orange', tag: 'co-najmniej' },
  ];
  if (m.add) want.push({ key: 'w-dod', y: yOf(f, Math.min(1, m.add.value)), text: `dodawanie: ${m.add.text}`, color: 'neutral', tag: 'dodawanie' });
  // rozsunięcie w pionie: co najmniej GAP między sąsiadami, w granicach [dół, góra]
  const GAP = 0.72;
  const lo = f.y0 + 1.25;
  const hi = f.y1 + 0.2;
  const order = want.map((w, i) => ({ i, y: Math.min(hi, Math.max(lo, w.y)) })).sort((a, b) => a.y - b.y);
  for (let j = 1; j < order.length; j++) order[j].y = Math.max(order[j].y, order[j - 1].y + GAP);
  // za wysoko: najwyższy dosuwamy do góry, niższe rozsuwamy w dół tylko tyle, ile trzeba
  order[order.length - 1].y = Math.min(order[order.length - 1].y, hi);
  for (let j = order.length - 2; j >= 0; j--) order[j].y = Math.min(order[j].y, order[j + 1].y - GAP);
  const placed = new Map(order.map((o) => [o.i, o.y]));
  const labels: LabelItem[] = want.map((w, i) => ({ key: w.key, pos: [lx, placed.get(i)!, 0.1], text: w.text, style: 'value', color: w.color, anchor, tags: [w.tag], opacity, keepLit: true }));
  labels.push({ key: 'w-n', pos: [lx, f.y0 + 0.4, 0.1], text: m.nText ?? sesji(m.n), style: 'muted', anchor, tags: ['n'], opacity, keepLit: true });
  const dot = (key: string, v: number, color: Color, tag: string): BlockItem => ({ key, pos: [x, yOf(f, Math.min(1, v)), 0.12], size: 0.3, color, opacity, tags: [tag], info: `${sesji(m.n)}: ${tag === 'ani-razu' ? `ani razu ${m.noneText}` : tag === 'co-najmniej' ? `co najmniej raz ${m.leastText}` : `dodawanie ${m.add?.text ?? ''}`}` });
  const dots: BlockItem[] = [dot('k-ani', m.none, 'blue', 'ani-razu'), dot('k-co', m.least, 'orange', 'co-najmniej')];
  if (m.add && m.add.value <= 1) dots.push(dot('k-dod', m.add.value, 'neutral', 'dodawanie'));
  const series: LineSeries[] = [{ key: 'znacznik', points: [[x, f.y0, 0.08], [x, f.y1, 0.08]], color: 'accent', width: 2.5, opacity, tags: ['n'] }];
  return { series, dots, labels };
}

// ───────────────────────────── kwadrat dwóch wejść (krok 2) ─────────────────────────────

/** Kwadrat jednostkowy: lewy dolny róg i bok. */
export const SQ = { x0: -3.5, y0: -5.5, side: 10 };

/** Cztery pola kwadratu: oba przycięcia, tylko wejście 1, tylko wejście 2, oba gładko. */
export function squareBlocks(opacity = 1): BlockItem[] {
  const a = P_CLIP * SQ.side;
  const top = SQ.y0 + SQ.side;
  const rect = (key: string, x0: number, x1: number, y0: number, y1: number, color: Color, tags: string[], info: string): BlockItem => ({
    key,
    pos: [(x0 + x1) / 2, (y0 + y1) / 2, 0],
    size: [x1 - x0 - 0.06, y1 - y0 - 0.06, 0.1],
    color,
    opacity,
    tags,
    info,
  });
  const x1 = SQ.x0 + SQ.side;
  return [
    rect('sq-oba', SQ.x0, SQ.x0 + a, top - a, top, 'orange', ['co-najmniej', 'oba'], `przycięcie przy obu wejściach: ${ft(P_CLIP * P_CLIP)}`),
    rect('sq-1', SQ.x0, SQ.x0 + a, SQ.y0, top - a, 'orange', ['co-najmniej'], `przycięcie tylko przy wejściu 1: ${ft(P_CLIP * (1 - P_CLIP))}`),
    rect('sq-2', SQ.x0 + a, x1, top - a, top, 'orange', ['co-najmniej'], `przycięcie tylko przy wejściu 2: ${ft(P_CLIP * (1 - P_CLIP))}`),
    rect('sq-nic', SQ.x0 + a, x1, SQ.y0, top - a, 'blue', ['ani-razu'], `oba wejścia gładko: ${ft((1 - P_CLIP) ** 2)}`),
  ];
}

/** Podpisy kwadratu: nagłówki kolumn i wierszy, pola w środku prostokątów. */
export function squareLabels(opacity = 1): LabelItem[] {
  const a = P_CLIP * SQ.side;
  const top = SQ.y0 + SQ.side;
  const x1 = SQ.x0 + SQ.side;
  const cxA = SQ.x0 + a / 2;
  const cxB = (SQ.x0 + a + x1) / 2;
  const cyA = top - a / 2;
  const cyB = (SQ.y0 + top - a) / 2;
  const L = (key: string, pos: Vec3, text: string, style: LabelItem['style'], anchor: LabelItem['anchor'] = 'center', tags: string[] = []): LabelItem => ({ key, pos, text, style, anchor, tags, opacity, keepLit: true });
  return [
    L('sq-t1', [(SQ.x0 + x1) / 2, top + 1.35, 0.1], 'wejście 1', 'title'),
    L('sq-c1', [cxA, top + 0.5, 0.1], 'przycięcie', 'normal'),
    L('sq-c2', [cxB, top + 0.5, 0.1], 'gładko', 'normal'),
    L('sq-t2', [SQ.x0 - 0.25, top + 0.5, 0.1], 'wejście 2', 'title', 'right'),
    L('sq-r1', [SQ.x0 - 0.25, cyA, 0.1], 'przycięcie', 'normal', 'right'),
    L('sq-r2', [SQ.x0 - 0.25, cyB, 0.1], 'gładko', 'normal', 'right'),
    L('sq-v-oba', [cxA, cyA, 0.1], ft(P_CLIP * P_CLIP), 'value', 'center', ['oba']),
    L('sq-v-1', [cxA, cyB, 0.1], ft(P_CLIP * (1 - P_CLIP)), 'value', 'center', ['co-najmniej']),
    L('sq-v-2', [cxB, cyA, 0.1], ft(P_CLIP * (1 - P_CLIP)), 'value', 'center', ['co-najmniej']),
    L('sq-v-nic', [cxB, cyB, 0.1], ft((1 - P_CLIP) ** 2), 'value', 'center', ['ani-razu']),
  ];
}

// ───────────────────────────── pasek przetrwania (kroki 3–4) ─────────────────────────────

/** Pasek: lewa krawędź, pełna długość (= szansa 1), wysokość; rzędy ściętych kawałków pod nim. */
export const SURV = { x0: -8, w: 16, y: 4.6, h: 0.9, rowGap: 1.9 };
export const survX = (v: number): number => SURV.x0 + SURV.w * v;
export const rowY = (row: number): number => SURV.y - row * SURV.rowGap;

export interface Piece {
  /** Numer wejścia (od 1). */
  k: number;
  /** Zakres na osi „szansa” (0…1). */
  from: number;
  to: number;
  /** Wysokość środka (y). */
  y: number;
  opacity?: number;
}

/** Pas „jeszcze bez przycięcia” o długości `len`, tor pełnej długości i ścięte kawałki. */
export function survivalBlocks(len: number, pieces: Piece[], opacity = 1): BlockItem[] {
  const out: BlockItem[] = [
    { key: 'tor', pos: [survX(0.5), SURV.y, -0.02], size: [SURV.w, SURV.h + 0.12, 0.04], color: 'neutral', opacity: 0.25 * opacity, info: 'pełna długość = szansa 1' },
    {
      key: 'przetrwanie',
      pos: [survX(len / 2), SURV.y, 0],
      size: [Math.max(SURV.w * len, 0.001), SURV.h, 0.1],
      color: 'blue',
      opacity,
      tags: ['ani-razu'],
      info: `jeszcze bez przycięcia: ${ft(len)}`,
    },
  ];
  for (const p of pieces) {
    out.push({
      key: `cut-${p.k}`,
      pos: [survX((p.from + p.to) / 2), p.y, 0],
      size: [Math.max(SURV.w * (p.to - p.from) - 0.04, 0.001), SURV.h, 0.1],
      color: p.k % 2 === 1 ? 'orange' : 'orangeSoft',
      opacity: (p.opacity ?? 1) * opacity,
      tags: ['co-najmniej', `cut-${p.k}`],
      info: `przycięcie przy wejściu nr ${fmtInt(p.k)}: ${ft(p.to - p.from)}`,
    });
  }
  return out;
}

// ───────────────────────────── kalendarz ─────────────────────────────

export interface CalendarLayout {
  x0: number;
  /** Górna krawędź pierwszego rzędu. */
  top: number;
  pitch: number;
  rows: number;
}

/** Rok w krokach: 53 tygodnie × 7 dni, klocek 0,4. */
export const CAL_YEAR: CalendarLayout = { x0: -10.6, top: 2.2, pitch: 0.4, rows: WEEK };
/** Rok w piaskownicy (pod wykresem). */
export const CAL_SANDBOX: CalendarLayout = { x0: -9.54, top: -4.6, pitch: 0.36, rows: WEEK };
/** Rok w pułapce. */
export const CAL_TRAP: CalendarLayout = { x0: -10.6, top: 2.0, pitch: 0.4, rows: WEEK };
/** Miesiąc w zadaniu 5: 10 kolumn × 3 rzędy. */
export const CAL_MONTH: CalendarLayout = { x0: -6.5, top: 2.6, pitch: 1.3, rows: 3 };

export function dayPos(L: CalendarLayout, d: number): Vec3 {
  const col = Math.floor(d / L.rows);
  const row = d % L.rows;
  return [L.x0 + (col + 0.5) * L.pitch, L.top - (row + 0.5) * L.pitch, 0];
}

/** Liczba kolumn kalendarza dla `days` dni. */
export const calendarCols = (L: CalendarLayout, days: number): number => Math.ceil(days / L.rows);

/**
 * Klocki-dni. `errors[d]` — liczba sesji z błędem w dniu d; dni od `filled` w górę (albo bez wyniku) są szare.
 * Rozmiar klocka 0,85 podziałki.
 */
export function calendarBlocks(L: CalendarLayout, days: number, errors: readonly number[] | null, filled = days, opacity = 1): BlockItem[] {
  const out: BlockItem[] = [];
  const s = L.pitch * 0.85;
  for (let d = 0; d < days; d++) {
    const known = errors !== null && d < filled && d < errors.length;
    const zero = known && errors![d] === 0;
    out.push({
      key: `d${d}`,
      pos: dayPos(L, d),
      size: [s, s, 0.1],
      color: !known ? 'neutral' : zero ? 'blue' : 'orange',
      opacity: known ? opacity : 0.45 * opacity,
      tags: ['dni', ...(known ? [zero ? 'bez-bledu' : 'z-bledem'] : [])],
      info: known ? `dzień ${fmtInt(d + 1)}: ${zero ? 'bez błędu' : `${sesji(errors![d])} z błędem`}` : `dzień ${fmtInt(d + 1)}: jeszcze nie wylosowany`,
    });
  }
  return out;
}

// ───────────────────────────── cała scena ─────────────────────────────

export interface Parts {
  camera: CameraSpec;
  /** Wykres (null — schowany). */
  frame: ChartFrame | null;
  chartOpacity?: number;
  nTitle?: string;
  series?: LineSeries[];
  blocks?: BlockItem[];
  dots?: BlockItem[];
  labels?: LabelItem[];
  caption: string;
  emphasize?: string[];
}

/**
 * Złożenie obrazu. Zestaw aktorów jest zawsze ten sam (tło, dwie osie, linie, klocki, kropki, podpisy),
 * schowany wykres ma krycie 0 — dzięki temu przejścia między krokami nie mają skoków.
 */
export function assemble(p: Parts): SceneSpec {
  const frame = p.frame ?? CHART_STEPS;
  const op = p.frame ? (p.chartOpacity ?? 1) : 0;
  return {
    camera: p.camera,
    actors: [
      ...chartBase(frame, op, p.nTitle),
      { kind: 'lines', id: 'linie', series: p.series ?? [] },
      { kind: 'blocks', id: 'klocki', shape: 'box', items: p.blocks ?? [] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: p.dots ?? [] },
      { kind: 'labels', id: 'podpisy', items: p.labels ?? [] },
    ],
    ...(p.emphasize ? { emphasize: p.emphasize } : {}),
    caption: p.caption,
  };
}

/** Podpis-nagłówek nad sceną i legenda pod nią. */
export const titleLabel = (text: string, y: number, opacity = 1): LabelItem => ({ key: 'tytul', pos: [0, y, 0.1], text, style: 'title', opacity, keepLit: true });
export const legendLabel = (text: string, y: number, opacity = 1): LabelItem => ({ key: 'legenda', pos: [0, y, 0.1], text, style: 'muted', opacity, keepLit: true });
