/**
 * Lekcja 6.13 — budowa obrazu. Czyste funkcje: dane → SceneSpec. Scena płaska (kamera ortograficzna).
 *
 * Zawsze ten sam zestaw aktorów (puste, gdy nieużywane), żeby przejścia między krokami były płynne:
 *   tlo (podświetlenie graczy wylosowanych w bootstrapie), slupki (gracze), kropki (błędy), hist (wyniki bootstrapu),
 *   os-pion, os-dol, kreski, podpisy.
 * Góra: kolumna na gracza (posortowani po czasie gry). Niebieski słupek = oczekiwana liczba błędów przy wspólnym
 * tempie (tempo × godziny, więc jego wysokość rośnie z czasem gry), cienka kreska `ink` na jego szczycie;
 * pomarańczowe kropki = błędy gracza, po dwie w rzędzie. W kroku 5 te same słupki stają się resztami
 * (w górę pomarańczowe, w dół niebieskie).
 * Dół: oś „błędy na godzinę gry”, trzy przedziały jeden pod drugim (szary Poisson, pomarańczowe bootstrap i delta),
 * przerywana `ink` = prawdziwe tempo, pionowa `muted` = tempo z poprzedniego tygodnia, histogram bootstrapu.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import type { Iv, Week } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
export const graczy = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
export const losowan = (n: number): string => fmtCount(n, 'losowanie', 'losowania', 'losowań');
export const tygodni = (n: number): string => fmtCount(n, 'tydzień', 'tygodnie', 'tygodni');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const razy = (n: number): string => fmtCount(n, 'raz', 'razy', 'razy');
/** „z 1 losowania”, „z 10 000 losowań”. */
export const zLosowan = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'losowania' : 'losowań'}`;
/** Godziny: „6,7 h”. */
export const godz = (x: number, d = 1): string => `${fmtFixed(x, d)} h`;
/** Tempo: „0,375”. */
export const rate = (x: number, d = 3): string => fmtFixed(x, d);
/** Przedział: „0,319–0,440”. */
export const ivText = (iv: Iv, d = 3): string => `${fmtFixed(iv.lo, d)}–${fmtFixed(iv.hi, d)}`;

// ───────────────────────────── kamera i układ ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, -0.35, 30], target: [0, -0.35, 0], viewHeight: 21.7, viewWidth: 22.6 };
export const LEFT = -11;
export const RIGHT = 11;

/** Góra: kolumny graczy. */
const XC0 = -8.4;
const XC1 = 10.9;
const TOP0 = 1.9;
const TOP1 = 9.0;
const AXIS_X = -8.7;

/** Dół: oś tempa, przedziały, histogram. */
export const HX0 = -9.6;
export const HX1 = 10.4;
export const AXIS_Y = -8.5;
const HIST_TOP = -4.6;
const LINE_TOP = -0.2;
const LINE_LABEL_Y = 0.35;
export const ROWS = {
  poisson: { label: -0.6, seg: -1.15 },
  boot: { label: -1.9, seg: -2.45 },
  delta: { label: -3.2, seg: -3.75 },
} as const;
export type RowId = keyof typeof ROWS;

export const STEP_DOMAIN: [number, number] = [0.1, 0.7];
/** Najwięcej kolumn graczy na scenie. */
export const MAX_COLS = 60;

// ───────────────────────────── skład sceny ─────────────────────────────

export interface Parts {
  tlo?: BlockItem[];
  slupki?: BlockItem[];
  kropki?: BlockItem[];
  hist?: BlockItem[];
  osPion?: AxisSpec;
  osDol?: AxisSpec;
  lines?: LineSeries[];
  labels?: LabelItem[];
  caption: string;
  emphasize?: string[];
}

const hiddenAxis = (id: string): AxisSpec => ({ kind: 'axis', id, from: [0, 0, 0], to: [1, 0, 0], ticks: [], opacity: 0 });

export function compose(p: Parts): SceneSpec {
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'tlo', shape: 'box', items: p.tlo ?? [] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: p.slupki ?? [] },
    { kind: 'blocks', id: 'hist', shape: 'box', items: p.hist ?? [] },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: p.kropki ?? [] },
    { ...(p.osPion ?? hiddenAxis('os-pion')), id: 'os-pion' },
    { ...(p.osDol ?? hiddenAxis('os-dol')), id: 'os-dol' },
    { kind: 'lines', id: 'kreski', series: p.lines ?? [] },
    { kind: 'labels', id: 'podpisy', items: p.labels ?? [] },
  ];
  return { camera: CAM, actors, caption: p.caption, ...(p.emphasize ? { emphasize: p.emphasize } : {}) };
}

export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'value', ...extra });

// ───────────────────────────── góra: gracze ─────────────────────────────

export interface PlayersOptions {
  week: Week;
  /** Numery pokazanych graczy, rosnąco po czasie gry. */
  order: readonly number[];
  /** Tempo, z którego liczymy oczekiwane (iloraz sum z danych). */
  R: number;
  mode: 'kropki' | 'reszty';
  /** Słowa do podpisów: licznik i mianownik („błąd”, „h”). */
  unit: { count: (n: number) => string; den: (x: number) => string; who: string };
  /** Ile razy każdy gracz (numer gracza) trafił do bieżącego losowania bootstrapu. */
  hits?: ArrayLike<number> | null;
  title: string;
  /** Tytuł osi pionowej w trybie kropek (domyślnie „błędy”). */
  countTitle?: string;
  /** Podpis pod kolumnami (domyślnie „gracze od najkrótszego do najdłuższego czasu gry →”). */
  note?: string;
}

export interface PlayersParts {
  tlo: BlockItem[];
  slupki: BlockItem[];
  kropki: BlockItem[];
  osPion: AxisSpec;
  lines: LineSeries[];
  labels: LabelItem[];
}

const colX = (count: number, j: number): number => XC0 + ((XC1 - XC0) * (j + 0.5)) / count;
const colW = (count: number): number => (XC1 - XC0) / count;

const baseCache = new WeakMap<Week, Map<string, Omit<PlayersParts, 'tlo'>>>();

/** Słupki, kropki, oś i podpisy — liczone raz na tydzień i tryb (podświetlenia nakładane osobno). */
function playersBase(o: PlayersOptions): Omit<PlayersParts, 'tlo'> {
  const key = `${o.mode}|${o.R}|${o.order.length}|${o.title}|${o.note ?? ''}|${o.countTitle ?? ''}`;
  let byKey = baseCache.get(o.week);
  if (!byKey) {
    byKey = new Map();
    baseCache.set(o.week, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;
  const { num, den } = o.week;
  const count = o.order.length;
  const w = colW(count);
  const lines: LineSeries[] = [{ key: 'podstawa', points: [[XC0, TOP0, 0], [XC1, TOP0, 0]], color: 'grid', width: 1.5 }];
  const slupki: BlockItem[] = [];
  const kropki: BlockItem[] = [];
  let osPion: AxisSpec;
  const info = (i: number): string =>
    `${o.unit.who} ${fmtInt(i + 1)}: ${o.unit.den(den[i])}, ${o.unit.count(num[i])}, oczekiwano ${fmtFixed(o.R * den[i], 1)}`;
  if (o.mode === 'kropki') {
    let maxStack = 2;
    for (const i of o.order) maxStack = Math.max(maxStack, num[i], o.R * den[i]);
    const u = Math.min(0.3, (TOP1 - TOP0) / (2 * Math.ceil(maxStack / 2)));
    const dot = Math.min(0.42 * w, 1.6 * u);
    o.order.forEach((i, j) => {
      const x = colX(count, j);
      const hExp = Math.max(0.001, o.R * den[i] * u);
      slupki.push({ key: `b${i}`, pos: [x, TOP0 + hExp / 2, 0], size: [w * 0.78, hExp, 0.1], color: 'blue', opacity: 0.55, tags: ['godziny'], info: info(i) });
      lines.push({ key: `ocz${i}`, points: [[x - w * 0.42, TOP0 + hExp, 0.3], [x + w * 0.42, TOP0 + hExp, 0.3]], color: 'ink', width: 1.5, tags: ['oczekiwane'] });
      for (let k = 0; k < Math.round(num[i]); k++) {
        const r = Math.floor(k / 2);
        const y = TOP0 + (r + 0.5) * 2 * u;
        kropki.push({ key: `d${i}_${k}`, pos: [x + ((k % 2) - 0.5) * 0.45 * w, Math.min(TOP1 + 0.2, y), 0.2], size: dot, color: 'orange', tags: ['bledy'], info: info(i) });
      }
    });
    osPion = { kind: 'axis', id: 'os-pion', from: [AXIS_X, TOP0, 0], to: [AXIS_X, TOP1, 0], ticks: axisTicks([0, (TOP1 - TOP0) / u], 4, fmtInt), tickDir: [-1, 0, 0], title: o.countTitle ?? 'błędy' };
  } else {
    let pos = 1;
    let neg = 1;
    for (const i of o.order) {
      const r = num[i] - o.R * den[i];
      pos = Math.max(pos, r);
      neg = Math.max(neg, -r);
    }
    const u = Math.min(0.3, (TOP1 - TOP0) / (pos + neg));
    const y0 = TOP0 + neg * u;
    o.order.forEach((i, j) => {
      const r = num[i] - o.R * den[i];
      const h = Math.max(0.001, Math.abs(r) * u);
      slupki.push({
        key: `b${i}`,
        pos: [colX(count, j), r >= 0 ? y0 + h / 2 : y0 - h / 2, 0],
        size: [w * 0.78, h, 0.1],
        color: (r >= 0 ? 'orange' : 'blue') as Color,
        opacity: 0.85,
        tags: ['reszty'],
        info: `${info(i)}; reszta ${fmtFixed(r, 2)}`,
      });
      for (let k = 0; k < Math.round(num[i]); k++) kropki.push({ key: `d${i}_${k}`, pos: [colX(count, j), y0, 0.2], size: 0.05, color: 'orange', opacity: 0 });
    });
    lines.push({ key: 'zero', points: [[XC0, y0, 0.3], [XC1, y0, 0.3]], color: 'ink', width: 1.5, tags: ['reszty'] });
    osPion = { kind: 'axis', id: 'os-pion', from: [AXIS_X, TOP0, 0], to: [AXIS_X, TOP1, 0], ticks: axisTicks([-neg, (TOP1 - TOP0) / u - neg], 5, fmtInt), tickDir: [-1, 0, 0], title: 'reszta' };
  }
  const labels: LabelItem[] = [
    label('tytul-gora', [RIGHT, 10.05, 0], o.title, { style: 'title', anchor: 'right', keepLit: true }),
    label('gracze', [LEFT, 1.3, 0], o.note ?? 'gracze od najkrótszego do najdłuższego czasu gry →', { style: 'muted', anchor: 'left', keepLit: true }),
  ];
  const out = { slupki, kropki, osPion, lines, labels };
  if (byKey.size > 12) byKey.clear();
  byKey.set(key, out);
  return out;
}

export function players(o: PlayersOptions): PlayersParts {
  const base = playersBase(o);
  const tlo: BlockItem[] = [];
  if (o.hits) {
    const count = o.order.length;
    const w = colW(count);
    o.order.forEach((i, j) => {
      const h = o.hits![i];
      tlo.push({ key: `t${i}`, pos: [colX(count, j), (TOP0 + TOP1) / 2, -0.3], size: [w * 0.95, TOP1 - TOP0, 0.05], color: 'orangeSoft', opacity: h === 0 ? 0 : Math.min(0.9, 0.3 + 0.25 * h), tags: ['losowanie'], info: `${o.unit.who} ${fmtInt(i + 1)}: w losowaniu ${razy(h)}` });
    });
  }
  return { ...base, tlo };
}

// ───────────────────────────── dół: przedziały i histogram ─────────────────────────────

export interface RowSpec {
  iv: Iv | null;
  text: string;
}

export interface BottomOptions {
  domain: [number, number];
  axisTitle: string;
  rows: Partial<Record<RowId, RowSpec>>;
  truth: { value: number; text: string } | null;
  prev: { value: number; text: string } | null;
  /** Wyniki bootstrapu (pierwsze `count`) do histogramu. */
  hist?: { values: ArrayLike<number>; count: number } | null;
  digits?: number;
}

const ROW_COLOR: Record<RowId, Color> = { poisson: 'neutral', boot: 'orange', delta: 'orange' };
const ROW_TAG: Record<RowId, string> = { poisson: 'poisson', boot: 'bootstrap', delta: 'delta' };
const HIST_BINS = 60;

export function histBlocks(values: ArrayLike<number> | null, count: number, domain: [number, number]): BlockItem[] {
  const counts = new Uint32Array(HIST_BINS);
  const bin = (domain[1] - domain[0]) / HIST_BINS;
  const n = values ? Math.min(count, values.length) : 0;
  for (let i = 0; i < n; i++) counts[Math.min(HIST_BINS - 1, Math.max(0, Math.floor((values![i] - domain[0]) / bin)))]++;
  let peak = 1;
  for (const c of counts) peak = Math.max(peak, c);
  const x = linearScale(domain, [HX0, HX1]);
  const w = ((HX1 - HX0) / HIST_BINS) * 0.9;
  const out: BlockItem[] = [];
  for (let b = 0; b < HIST_BINS; b++) {
    const c = counts[b];
    const h = Math.max(0.001, ((HIST_TOP - AXIS_Y) * c) / peak);
    const lo = domain[0] + b * bin;
    out.push({
      key: `h${b}`,
      pos: [x(lo + bin / 2), AXIS_Y + h / 2, 0],
      size: [w, h, 0.2],
      color: 'orange',
      opacity: c > 0 ? 0.75 : 0,
      tags: ['bootstrap'],
      info: `${fmtCount(c, 'wynik', 'wyniki', 'wyników')} od ${fmtFixed(lo, 3)} do ${fmtFixed(lo + bin, 3)}`,
    });
  }
  return out;
}

export function bottom(o: BottomOptions): Pick<Parts, 'hist' | 'osDol' | 'lines' | 'labels'> {
  const x = linearScale(o.domain, [HX0, HX1]);
  const cl = (v: number): number => x(Math.min(o.domain[1], Math.max(o.domain[0], v)));
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  for (const id of ['poisson', 'boot', 'delta'] as RowId[]) {
    const row = o.rows[id];
    const g = ROWS[id];
    const iv = row?.iv ?? null;
    const a = iv ? cl(iv.lo) : x((o.domain[0] + o.domain[1]) / 2);
    const b = iv ? cl(iv.hi) : a + 0.001;
    const op = iv ? 1 : 0;
    const c = ROW_COLOR[id];
    const tag = ROW_TAG[id];
    lines.push(
      { key: `iv-${id}`, points: [[a, g.seg, 0.3], [b, g.seg, 0.3]], color: c, width: 4, opacity: op, tags: [tag] },
      { key: `iv-${id}-l`, points: [[a, g.seg - 0.22, 0.3], [a, g.seg + 0.22, 0.3]], color: c, width: 2, opacity: op, tags: [tag] },
      { key: `iv-${id}-p`, points: [[b, g.seg - 0.22, 0.3], [b, g.seg + 0.22, 0.3]], color: c, width: 2, opacity: op, tags: [tag] },
    );
    if (row) labels.push(label(`iv-${id}`, [LEFT, g.label, 0], row.text, { style: 'normal', anchor: 'left', color: c, tags: [tag] }));
  }
  if (o.prev) {
    const xp = x(o.prev.value);
    lines.push({ key: 'poprzedni', points: [[xp, AXIS_Y, 0.4], [xp, LINE_TOP, 0.4]], color: 'muted', width: 2.5, tags: ['poprzedni'] });
    labels.push(label('poprzedni', [xp - 0.1, LINE_LABEL_Y, 0.3], o.prev.text, { style: 'muted', anchor: 'right', tags: ['poprzedni'] }));
  }
  if (o.truth) {
    const xt = x(o.truth.value);
    lines.push({ key: 'prawda', points: [[xt, AXIS_Y, 0.5], [xt, LINE_TOP, 0.5]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    labels.push(label('prawda', [xt + 0.1, LINE_LABEL_Y, 0.3], o.truth.text, { style: 'muted', anchor: 'left', tags: ['prawda'] }));
  }
  const d = o.digits ?? 1;
  const osDol: AxisSpec = { kind: 'axis', id: 'os-dol', from: [HX0, AXIS_Y, 0], to: [HX1, AXIS_Y, 0], ticks: axisTicks(o.domain, 6, (v) => fmtFixed(v, d)), title: o.axisTitle };
  return { hist: histBlocks(o.hist?.values ?? null, o.hist?.count ?? 0, o.domain), osDol, lines, labels };
}

// ───────────────────────────── pokrycie: 100 tygodni z generatora ─────────────────────────────

export interface BandSpec {
  method: 'poisson' | 'delta' | 'boot';
  title: string;
}

const XW0 = -8.4;
const XW1 = 10.8;

/**
 * Pasy jeden pod drugim (jeden na metodę): w każdym tygodniu pionowa kreska od dolnej do górnej granicy.
 * Trafienie: gruba i pełna; chybienie: cienka, półprzezroczysta, z lampką nad pasem. Przerywana `ink` = prawda.
 */
export function coverageScene(o: {
  weeks: ReadonlyArray<{ poisson: Iv | null; delta: Iv; boot: Iv | null }>;
  total: number;
  truth: number;
  bands: BandSpec[];
  domain: [number, number];
  caption: string;
  empty: string;
}): SceneSpec {
  const k = o.bands.length;
  const top = 9.2;
  const bottomY = -7.0;
  const titleH = 1.0;
  const bandH = (top - bottomY) / k - titleH;
  const x = linearScale([0, o.total], [XW0, XW1]);
  const lines: LineSeries[] = [];
  const lamps: BlockItem[] = [];
  const labels: LabelItem[] = [];
  o.bands.forEach((band, b) => {
    const y1 = top - b * (bandH + titleH) - titleH;
    const y0 = y1 - bandH;
    const y = linearScale(o.domain, [y0, y1]);
    const cl = (v: number): number => y(Math.min(o.domain[1], Math.max(o.domain[0], v)));
    const color: Color = band.method === 'poisson' ? 'neutral' : 'orange';
    let hits = 0;
    o.weeks.forEach((w, i) => {
      const iv = w[band.method];
      if (!iv) return;
      const hit = iv.lo <= o.truth && o.truth <= iv.hi;
      if (hit) hits++;
      const xi = x(i + 0.5);
      lines.push({ key: `${band.method}${i}`, points: [[xi, cl(iv.lo), 0.2], [xi, cl(iv.hi), 0.2]], color, width: hit ? 2.5 : 1, opacity: hit ? 1 : 0.45, tags: [hit ? 'trafienie' : 'chybienie'] });
      lamps.push({ key: `l${band.method}${i}`, pos: [xi, y1 + 0.2, 0.3], size: 0.13, color: 'orange', opacity: hit ? 0 : 1, glow: !hit, tags: ['chybienie'] });
    });
    const yt = y(o.truth);
    lines.push({ key: `prawda-${band.method}`, points: [[XW0, yt, 0.4], [XW1, yt, 0.4]], color: 'ink', width: 1.5, dashed: true, tags: ['prawda'] });
    lines.push({ key: `rama-${band.method}`, points: [[XW0, y0, 0], [XW1, y0, 0]], color: 'grid', width: 1 });
    const n = o.weeks.length;
    labels.push(label(`pas-${band.method}`, [LEFT, y1 + 0.5, 0], n > 0 ? `${band.title}: ${band.method === 'delta' ? 'objęła' : 'objął'} prawdę ${razy(hits)} na ${fmtInt(n)}` : `${band.title}: ${o.empty}`, { style: 'normal', anchor: 'left', color, keepLit: true }));
    labels.push(label(`prawda-${band.method}`, [XW0 - 0.3, yt, 0.3], fmtFixed(o.truth, 3), { style: 'muted', anchor: 'right', tags: ['prawda'] }));
  });
  const osDol: AxisSpec = { kind: 'axis', id: 'os-dol', from: [XW0, bottomY - 0.15, 0], to: [XW1, bottomY - 0.15, 0], ticks: axisTicks([0, o.total], 5, fmtInt).filter((t) => t.t > 0), title: 'tydzień z generatora' };
  return compose({ kropki: lamps, osDol, lines, labels, caption: o.caption });
}

/** Do testów. */
export const _layout = { XC0, XC1, TOP0, TOP1 };
