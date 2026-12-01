/**
 * Scena 14.22 (płaska). Góra: dzienne sesje Stacji (historia niebieska, prognoza pomarańczowa, pas `orangeSoft`,
 * naiwna i Holt–Winters `neutral`, weekendy jako jasne pasy). Dół: sumy tygodniowe z prostą trendu (`accent`)
 * i wąsami pasu, a od kroku 7 serwery i słupki „suma pasów / pas sumy”. Tabela tygodni w prawym górnym rogu.
 */
import { fmtInt } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, OverlaySpec, Vec3 } from '../../engine/types';
import { HIST_DAYS, HORIZON, WEEK, type Analysis, type Full } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20, viewWidth: 21.7 };
/** Pułapki i zadania: jeden wykres. */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 14.8 };
export const SMALL_X: [number, number] = [-4.9, 6.9], SMALL_Y: [number, number] = [-3.3, 3.1];

const X_MAIN: [number, number] = [-6.4, 10.2];
export const TOP: [number, number] = [0.2, 4.4], BOTTOM: [number, number] = [-7.5, -3.1];
const DAYS_SHOWN = HIST_DAYS + HORIZON * WEEK;

export const fmtSessions = (v: number): string => fmtInt(Math.round(v));
export const fmtHalf = (v: number): string => `±${fmtInt(Math.round(v))}`;

// ───────────────────────────── panel z osiami ─────────────────────────────

export interface Panel {
  xOf: (d: number) => number;
  yOf: (v: number) => number;
  actors: ActorSpec[];
  x: [number, number];
  y: [number, number];
}
export interface PanelOpts {
  id: string;
  x: [number, number];
  y: [number, number];
  /** Zakres osi poziomej (dzień, tydzień) i wartości wpisujące się w pionową oś. */
  dom: [number, number];
  values: readonly number[];
  xTicks: Array<{ v: number; label: string }>;
  xTitle: string;
  yTitle: string;
  zero?: boolean;
  opacity?: number;
}

/** Zakres pionowy domknięty do okrągłych kresek. */
export function niceRange(values: readonly number[], zero = false): [number, number] {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (zero) lo = Math.min(0, lo);
  if (hi - lo < 1e-9) hi = lo + 1;
  const t = niceTicks(lo, hi, 4), step = t.length > 1 ? t[1] - t[0] : hi - lo;
  return [Math.floor(lo / step + 1e-9) * step, Math.ceil(hi / step - 1e-9) * step];
}

export function panel(o: PanelOpts): Panel {
  const [x0, x1] = o.x, [y0, y1] = o.y, [d0, d1] = o.dom;
  const [v0, v1] = niceRange(o.values, o.zero);
  const xOf = (d: number): number => x0 + ((d - d0) / (d1 - d0)) * (x1 - x0);
  const yOf = (v: number): number => y0 + ((Math.min(v1, Math.max(v0, v)) - v0) / (v1 - v0)) * (y1 - y0);
  const ax0 = x0 - 0.3, op = o.opacity;
  return {
    xOf, yOf, x: o.x, y: o.y,
    actors: [
      { kind: 'axis', id: `${o.id}-os-x`, from: [ax0, y0, 0], to: [x1 + 0.1, y0, 0], ticks: o.xTicks.map((k) => ({ t: (xOf(k.v) - ax0) / (x1 + 0.1 - ax0), label: k.label })), title: o.xTitle, opacity: op },
      { kind: 'axis', id: `${o.id}-os-y`, from: [ax0, y0, 0], to: [ax0, y1, 0], ticks: axisTicks([v0, v1], 3, fmtInt), tickDir: [-1, 0, 0], title: o.yTitle, opacity: op },
    ],
  };
}

const dots = (id: string, p: Panel, xs: readonly number[], ys: readonly number[], color: Color, size: number, tag: string, info?: (i: number) => string, grow?: (i: number) => number): ActorSpec => ({
  kind: 'blocks', id, shape: 'sphere',
  items: ys.flatMap((v, i) => {
    const g = grow ? grow(i) : 1;
    return g > 0 ? [{ key: `${id}${i}`, pos: [p.xOf(xs[i]), p.yOf(v), 0.12] as Vec3, size: size * g, color, tags: [tag], info: info?.(i) }] : [];
  }),
});
const line = (key: string, p: Panel, xs: readonly number[], ys: readonly number[], color: Color, width: number, tag: string, dashed = false, opacity = 1) =>
  ({ key, points: ys.map((v, i): Vec3 => [p.xOf(xs[i]), p.yOf(v), 0.08]), color, width, dashed, opacity, tags: [tag] });
const band = (id: string, p: Panel, xs: readonly number[], lo: readonly number[], up: readonly number[], w: number, tag: string): ActorSpec => ({
  kind: 'blocks', id, shape: 'box',
  items: xs.map((x, i) => {
    const a = p.yOf(lo[i]), b = p.yOf(up[i]);
    return { key: `${id}${i}`, pos: [p.xOf(x), (a + b) / 2, -0.02] as Vec3, size: [w, Math.max(0.001, b - a), 0.01] as Vec3, color: 'orangeSoft' as Color, opacity: 0.7, tags: [tag] };
  }),
});
const range = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i);

/** Wąsy pasu: pionowa kreska i dwie poprzeczki na tydzień; `grow` 0…1 skraca je do środka. */
function whiskers(id: string, p: Panel, xs: readonly number[], mid: readonly number[], half: readonly number[], grow = 1): ActorSpec {
  const cap = 0.16;
  return {
    kind: 'lines', id,
    series: xs.flatMap((x, i) => {
      const lo = p.yOf(mid[i] - half[i] * grow), up = p.yOf(mid[i] + half[i] * grow), cx = p.xOf(x);
      return [
        { key: `w${i}`, points: [[cx, lo, 0.1], [cx, up, 0.1]] as Vec3[], color: 'orange' as Color, width: 3, tags: ['pas'] },
        { key: `d${i}`, points: [[cx - cap, lo, 0.1], [cx + cap, lo, 0.1]] as Vec3[], color: 'orange' as Color, width: 3, tags: ['pas'] },
        { key: `g${i}`, points: [[cx - cap, up, 0.1], [cx + cap, up, 0.1]] as Vec3[], color: 'orange' as Color, width: 3, tags: ['pas'] },
      ];
    }),
  };
}

// ───────────────────────────── wykres dzienny (góra) ─────────────────────────────

export interface DailyOpts {
  history: readonly number[];
  /** Ile dni historii widać (animacja kroku 1). */
  shown?: number;
  forecast?: { mean: readonly number[]; lower: readonly number[]; upper: readonly number[] } | null;
  naive?: readonly number[] | null;
  hw?: readonly number[] | null;
  /** Prawdziwe dni przyszłości (piaskownica „odsłoń przyszłość”). */
  future?: readonly number[] | null;
  /** Wartości, które muszą zmieścić się na osi (żeby oś nie skakała między krokami). */
  fit: readonly number[];
  days?: number;
  firstDay?: number;
  x?: [number, number];
  y?: [number, number];
  level?: number;
  title?: string;
}

export function dailyPanel(o: DailyOpts): Panel {
  const first = o.firstDay ?? 0, days = o.days ?? DAYS_SHOWN, last = first + days - 1;
  const step = days > 100 ? 28 : 14;
  const xTicks = range(0, Math.floor(days / step) + 1).map((k) => first + k * step).filter((d) => d <= last + 1).map((d) => ({ v: d, label: fmtInt(d) }));
  return panel({ id: 'dz', x: o.x ?? X_MAIN, y: o.y ?? TOP, dom: [first, last + 1], values: o.fit, xTicks, xTitle: 'dzień (0 = poniedziałek)', yTitle: o.title ?? 'sesje dziennie (wszystkie serwery)' });
}

export function dailyActors(o: DailyOpts): ActorSpec[] {
  const first = o.firstDay ?? 0, days = o.days ?? DAYS_SHOWN, last = first + days - 1, n = o.history.length;
  const p = dailyPanel(o);
  const dx = (p.x[1] - p.x[0]) / (last + 1 - first), [y0, y1] = p.y;
  const weekends: number[] = [];
  for (let d = first + 5; d < last; d += WEEK) weekends.push(d + 0.5);
  const actors: ActorSpec[] = [...p.actors,
    { kind: 'blocks', id: 'weekendy', shape: 'box', items: weekends.map((c, i) => ({ key: `we${i}`, pos: [p.xOf(c), (y0 + y1) / 2, -0.05] as Vec3, size: [2 * dx, y1 - y0, 0.01] as Vec3, color: 'neutral' as Color, opacity: 0.12, tags: ['weekend'] })) },
    { kind: 'lines', id: 'dz-granica', series: [{ key: 'g', points: [[p.xOf(first + n - 0.5), y0, 0.05], [p.xOf(first + n - 0.5), y1, 0.05]], color: 'muted', width: 2, dashed: true }] },
  ];
  const xsH = range(first, n), shown = Math.min(n, o.shown ?? n);
  const legend: LabelItem[] = [];
  if (shown > 0) {
    const lastShown = Math.max(0, Math.ceil(shown) - 1);
    actors.push(
      { kind: 'lines', id: 'dz-historia-linia', series: [{ key: 'h', points: o.history.map((v, i): Vec3 => (i <= lastShown ? [p.xOf(first + i), p.yOf(v), 0.08] : [p.xOf(first + lastShown), p.yOf(o.history[lastShown]), 0.08])), color: 'blue', width: 1.5, tags: ['historia'] }] },
      dots('dz-historia', p, xsH, o.history, 'blue', 0.09, 'historia', (i) => `dzień ${first + i}: ${fmtSessions(o.history[i])} sesji`, (i) => Math.max(0, Math.min(1, shown - i))),
    );
    legend.push({ key: 'l-h', pos: [0, 0, 0], text: '● historia', style: 'value', color: 'blue' });
  }
  const xsF = range(first + n, (o.forecast?.mean ?? o.naive ?? o.hw ?? o.future ?? []).length);
  if (o.naive) {
    actors.push({ kind: 'lines', id: 'dz-naiwna', series: [line('n', p, xsF, o.naive, 'neutral', 2, 'naiwna', true)] });
    legend.push({ key: 'l-n', pos: [0, 0, 0], text: '- - naiwna sezonowa', style: 'value', color: 'neutral', tags: ['naiwna'] });
  }
  if (o.forecast) {
    actors.push(band('dz-pas', p, xsF, o.forecast.lower, o.forecast.upper, dx, 'pas'),
      { kind: 'lines', id: 'dz-prognoza', series: [line('f', p, xsF, o.forecast.mean, 'orange', 2.5, 'prognoza')] });
    legend.push({ key: 'l-f', pos: [0, 0, 0], text: '— prognoza', style: 'value', color: 'orange', tags: ['prognoza'] },
      { key: 'l-p', pos: [0, 0, 0], text: `▮ pas ${fmtInt(Math.round((o.level ?? 0.95) * 100))}%`, style: 'value', color: 'orange', tags: ['pas'] });
  }
  if (o.hw) {
    actors.push({ kind: 'lines', id: 'dz-hw', series: [line('hw', p, xsF, o.hw, 'neutral', 2, 'hw')] });
    legend.push({ key: 'l-hw', pos: [0, 0, 0], text: '— Holt–Winters', style: 'value', color: 'neutral', tags: ['hw'] });
  }
  if (o.future) actors.push(dots('dz-przyszlosc', p, xsF, o.future, 'blue', 0.11, 'przyszlosc', (i) => `dzień ${xsF[i]}: ${fmtSessions(o.future![i])} sesji`));
  const lx = p.x[0] + 0.15;
  actors.push({ kind: 'labels', id: 'dz-legenda', items: legend.map((l, i) => ({ ...l, pos: [lx + Math.floor(i / 3) * 6, y1 - 0.2 - (i % 3) * 0.7, 0.2] as Vec3, anchor: 'left' as const })) });
  return actors;
}

// ───────────────────────────── sumy tygodniowe (dół) ─────────────────────────────

export interface WeeklyOpts {
  a: Analysis;
  /** Ile sum widać (0 = sama oś), czy prosta, wąsy (0…1), naiwna, prawdziwe tygodnie przyszłości. */
  sums?: number;
  trend?: boolean;
  whiskers?: number;
  naive?: boolean;
  future?: readonly number[] | null;
  /** Oś obejmuje te wartości (stała między krokami). */
  fit: readonly number[];
  /** Rozmiar kropek sum (animacja kroku 2). */
  grow?: number;
  x?: [number, number];
  y?: [number, number];
  firstWeek?: number;
  weeks?: number;
  opacity?: number;
}

export function weeklyPanel(o: WeeklyOpts): Panel {
  const first = o.firstWeek ?? 0, weeks = o.weeks ?? o.a.first + o.a.n + o.a.fc.length - first;
  const step = weeks > 12 ? 4 : 2;
  const xTicks = range(0, Math.floor((weeks - 1) / step) + 1).map((k) => ({ v: first + k * step, label: fmtInt(first + k * step) }));
  return panel({ id: 'ty', x: o.x ?? [X_MAIN[0] + 0.36, X_MAIN[1] - 0.36], y: o.y ?? BOTTOM, dom: [first, first + weeks - 1], values: o.fit, xTicks, xTitle: 'tydzień', yTitle: 'suma sesji w tygodniu', opacity: o.opacity });
}

export function weeklyActors(o: WeeklyOpts): ActorSpec[] {
  const a = o.a, p = weeklyPanel(o), actors = [...p.actors], [, y1] = p.y;
  const legend: LabelItem[] = [];
  const sums = Math.min(a.n, o.sums ?? a.n);
  if (sums > 0) {
    actors.push(dots('ty-sumy', p, a.weeks.slice(0, sums), a.weekly.slice(0, sums), 'blue', 0.2 * (o.grow ?? 1), 'suma', (i) => `tydzień ${a.weeks[i]}: ${fmtSessions(a.weekly[i])} sesji`));
    legend.push({ key: 'l-s', pos: [0, 0, 0], text: '● suma tygodnia', style: 'value', color: 'blue', tags: ['suma'] });
  }
  if (o.trend) {
    const end = a.weeks[a.n - 1], fl = a.fWeeks[a.fWeeks.length - 1];
    actors.push({ kind: 'lines', id: 'ty-trend', series: [
      line('t', p, [a.weeks[0], end], [a.weeks[0], end].map((w) => a.levelR + a.slopeR * w), 'accent', 2.5, 'trend'),
      line('tp', p, [end, fl], [end, fl].map((w) => a.levelR + a.slopeR * w), 'accent', 2.5, 'trend', true),
    ] }, dots('ty-prognoza', p, a.fWeeks, a.fc, 'orange', 0.2, 'prognoza', (i) => `tydzień ${a.fWeeks[i]}: prognoza ${fmtSessions(a.fc[i])} sesji`));
    legend.push({ key: 'l-t', pos: [0, 0, 0], text: '— prosta trendu', style: 'value', color: 'accent', tags: ['trend'] },
      { key: 'l-f', pos: [0, 0, 0], text: '● prognoza z pasem', style: 'value', color: 'orange', tags: ['prognoza'] });
  }
  if (o.whiskers !== undefined && o.whiskers > 0) {
    actors.push(whiskers('ty-wasy', p, a.fWeeks, a.fc, a.half, o.whiskers));
    const k = a.fWeeks.length - 1;
    actors.push({ kind: 'labels', id: 'ty-pas', items: [{ key: 'p', pos: [p.xOf(a.fWeeks[k]) + 0.1, p.yOf(a.fc[k] + a.half[k] * o.whiskers) + 0.4, 0.2], text: fmtHalf(a.half[k] * o.whiskers), style: 'value', color: 'orange', anchor: 'right', tags: ['pas'] }] });
  }
  if (o.naive) {
    actors.push({ kind: 'lines', id: 'ty-naiwna-linia', series: [line('n', p, [a.weeks[a.n - 1], ...a.fWeeks], [a.naive, ...a.fWeeks.map(() => a.naive)], 'neutral', 2, 'naiwna', true)] },
      dots('ty-naiwna', p, a.fWeeks, a.fWeeks.map(() => a.naive), 'neutral', 0.2, 'naiwna', (i) => `tydzień ${a.fWeeks[i]}: naiwna ${fmtSessions(a.naive)} sesji`));
    legend.push({ key: 'l-n', pos: [0, 0, 0], text: '● naiwna sezonowa', style: 'value', color: 'neutral', tags: ['naiwna'] });
  }
  if (o.future) actors.push(dots('ty-przyszlosc', p, a.fWeeks.slice(0, o.future.length), o.future, 'blue', 0.24, 'przyszlosc', (i) => `tydzień ${a.fWeeks[i]}: naprawdę ${fmtSessions(o.future![i])} sesji`));
  const lx = p.x[0] + 0.15;
  actors.push({ kind: 'labels', id: 'ty-legenda', items: legend.map((l, i) => ({ ...l, pos: [lx + Math.floor(i / 2) * 6, y1 - 0.15 - (i % 2) * 0.7, 0.2] as Vec3, anchor: 'left' as const, opacity: o.opacity })) });
  return actors;
}

/** Wartości osi tygodniowej: historia, prognozy z pasem i naiwna. */
export const weeklyFit = (a: Analysis): number[] => [...a.weekly, ...a.fc.map((f, i) => f + a.half[i]), ...a.fc.map((f, i) => f - a.half[i]), a.naive];
export const dailyFit = (f: Full, history: readonly number[]): number[] => [...history, ...f.band.upper, ...f.band.lower, ...f.naiveDay, ...f.hw];

/** Animacja kroku 2: kropki dni każdego tygodnia zjeżdżają do kropki sumy tego tygodnia (`p` 0…1). */
export function mergeActor(daily: DailyOpts, weekly: WeeklyOpts, p: number): ActorSpec {
  const dp = dailyPanel(daily), wp = weeklyPanel(weekly), a = weekly.a;
  return {
    kind: 'blocks', id: 'zlewanie', shape: 'sphere',
    items: daily.history.map((v, d) => {
      const w = Math.floor(d / WEEK), from = [dp.xOf(d), dp.yOf(v)], to = [wp.xOf(a.weeks[w]), wp.yOf(a.weekly[w])];
      return { key: `z${d}`, pos: [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p, 0.15] as Vec3, size: 0.09 + 0.06 * p, color: 'blue' as Color, opacity: 1 - 0.6 * p, tags: ['suma'] };
    }),
  };
}

// ───────────────────────────── serwery i słupki (dół od kroku 7) ─────────────────────────────

export function serverActors(f: Full, opacity = 1): ActorSpec[] {
  const a = f.a, s = f.srv, last = a.fWeeks[a.fWeeks.length - 1];
  const vals = [...s.weekly.flat(), ...s.line.flat()];
  const p = panel({ id: 'sr', x: [X_MAIN[0], 3.6], y: BOTTOM, dom: [0, last], values: vals, xTicks: [0, 4, 8, 12, 16, 20].map((v) => ({ v, label: fmtInt(v) })), xTitle: 'tydzień', yTitle: 'sesje serwera w tygodniu', opacity });
  const shade = [1, 0.8, 0.65, 0.5, 0.4, 0.3];
  const end = a.weeks[a.n - 1];
  const [b0, b1] = BOTTOM, top = Math.max(s.sumOfHalves, s.halfOfSum, 1) * 1.12;
  const bh = (v: number): number => Math.max(0.001, (v / top) * (b1 - b0 - 0.6));
  const bars: Array<[string, number, number, Color, string]> = [['suma pasów', s.sumOfHalves, 5.6, 'neutral', 'suma-pasow'], ['pas sumy', s.halfOfSum, 8.6, 'orange', 'pas-sumy']];
  return [...p.actors,
    { kind: 'lines', id: 'sr-linie', series: s.weekly.map((w, i) => ({ ...line(`s${i}`, p, a.weeks, w, 'blue', 1.8, 'serwer'), opacity: shade[i % shade.length] * opacity })) },
    { kind: 'lines', id: 'sr-prognozy', series: s.line.map((l, i) => line(`p${i}`, p, [end, ...a.fWeeks], [s.weekly[i][a.n - 1], ...l], 'orange', 1.8, 'prognoza', true, opacity)) },
    { kind: 'blocks', id: 'sr-slupki', shape: 'box', items: bars.map(([, v, x, c, tag]) => ({ key: tag, pos: [x, b0 + bh(v) / 2, 0] as Vec3, size: [1.6, bh(v), 0.2] as Vec3, color: c, opacity, tags: [tag], info: `${fmtHalf(v)} sesji` })) },
    { kind: 'labels', id: 'sr-podpisy', items: bars.flatMap(([name, v, x, c, tag]): LabelItem[] => [
      { key: `${tag}-v`, pos: [x, b0 + bh(v) + 0.3, 0.2], text: fmtHalf(v), style: 'value', color: c, tags: [tag], opacity },
      { key: `${tag}-n`, pos: [x, b0 - 0.4, 0.2], text: name, style: 'muted', tags: [tag], opacity },
    ]).concat([
      { key: 'l-s', pos: [p.x[0] + 0.15, b1 - 0.15, 0.2], text: '— serwery', style: 'value', color: 'blue', anchor: 'left', tags: ['serwer'], opacity },
      { key: 'l-p', pos: [p.x[0] + 0.15, b1 - 0.85, 0.2], text: '- - prognozy serwerów', style: 'value', color: 'orange', anchor: 'left', tags: ['prognoza'], opacity },
    ]) },
  ];
}

// ───────────────────────────── tabela tygodni ─────────────────────────────

export function weekTable(a: Analysis, o: { fc: boolean; half: boolean; naive: boolean; total: boolean }): OverlaySpec {
  const cols = a.fWeeks.map((w) => fmtInt(w));
  const rows: Array<{ header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> }> = [];
  const extra = (text: string, tag?: string): Array<{ text: string; tag?: string; strong?: boolean }> => (o.total ? [{ text, tag, strong: true }] : []);
  if (o.fc) rows.push({ header: 'prognoza', cells: [...a.fc.map((v) => ({ text: fmtSessions(v), tag: 'prognoza' })), ...extra(fmtSessions(a.sumFc), 'prognoza')] });
  if (o.half) rows.push({ header: 'pas', cells: [...a.half.map((v) => ({ text: fmtHalf(v), tag: 'pas' })), ...extra(fmtHalf(a.sumHalf), 'pas')] });
  if (o.naive) rows.push({ header: 'naiwna', cells: [...a.fWeeks.map(() => ({ text: fmtSessions(a.naive), tag: 'naiwna' })), ...extra(fmtSessions(a.naive * a.fWeeks.length), 'naiwna')] });
  return { kind: 'table', id: 'tygodnie', placement: 'corner', title: 'tydzień', columns: o.total ? [...cols, 'razem'] : cols, rows };
}
