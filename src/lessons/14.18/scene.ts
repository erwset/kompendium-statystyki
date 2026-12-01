/**
 * Scena 14.18 (płaska, 50 px na jednostkę): u góry taśma ośmiu etapów, pośrodku pole robocze zmieniające się z etapem
 * (siatka 100 × 100 graczy, kalkulator liczebności, kalendarz, słupki proporcji, wykres przedziałów), u dołu plan testu.
 * Budowniczowie pól dostają prostokąt (Box), więc te same rysunki służą krokom, piaskownicy i pokazom pułapek.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned, NO_VALUE, plural } from '../../engine/format';
import { axisTicks, linearScale, logAxisTicks, logScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { GRID, gridVariant, MATURE_DAYS, PLAN_DEFAULT, SALT_TEXT, CRASH_TOL_PP, SESSION_TOL_MIN, BASE, MDE_PP, Z_LEVEL5, Z_POWER5 } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12.62, viewWidth: 13.68 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 9, viewWidth: 13.34 };
export interface Box { x0: number; x1: number; y0: number; y1: number }
export const WORK: Box = { x0: -6.4, x1: 6.5, y0: -2.4, y1: 5.0 };

// ───────────── formaty wspólne dla lekcji ─────────────
/** „punkt procentowy” zawsze w pełni; forma do liczby POKAZANEJ (ułamek → „punktu procentowego”). */
export const ppWord = (shown: number): string => plural(shown, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego');
const ppShown = (x: number, d: number): number => (d > 0 ? 0.5 : Math.round(x));   // d > 0: zapis z przecinkiem, zawsze forma ułamkowa
/** „+2,4 punktu procentowego” — ze znakiem, d miejsc. */
export const ppS = (x: number, d = 0): string => `${fmtSigned(x, d)} ${ppWord(ppShown(x, d))}`;
/** „2,40 punktu procentowego” — d miejsc. */
export const ppF = (x: number, d: number): string => `${fmtFixed(x, d)} ${ppWord(ppShown(x, d))}`;
/** „2 punkty procentowe”, „1,5 punktu procentowego” — bez zbędnych zer. */
export const ppN = (x: number, d = 2): string => `${fmtNum(x, d)} ${ppWord(Math.round(x * 10 ** d) / 10 ** d)}`;
/** Różnica metryki głównej — zawsze jedno miejsce. */
export const ppMain = (x: number): string => ppS(x, 1);
/** Różnica awarii — zawsze dwa miejsca. */
export const ppCrash = (x: number): string => ppS(x, 2);
/** „p = 0,0007” albo „p < 0,001” (bez „p = < 0,001”). */
export const pText = (p: number): string => { const t = fmtPSmall(p); return t.startsWith('<') ? `p ${t}` : `p = ${t}`; };
/** Suma dokładnych kwantyli poziomu i mocy, jak ją pokazujemy: „1,95996 + 0,84162”. */
export const Q5 = `${fmtFixed(Z_LEVEL5, 5)} + ${fmtFixed(Z_POWER5, 5)}`;
/** Wartość p: poniżej 0,001 z jedną cyfrą znaczącą („0,0004”). */
export const fmtPSmall = (p: number): string => (p < 0.001 && p >= 0.0001 ? fmtFixed(p, 4) : fmtP(p));

// ───────────── taśma etapów ─────────────
export const TAPE_NAMES = ['jednostka', 'przydział', 'metryki', 'liczebność', 'proporcje', 'zbieranie', 'analiza', 'decyzja'];
function tape(stage: number): ActorSpec[] {
  const x = (i: number): number => -5.85 + i * 1.67;
  return [
    { kind: 'blocks', id: 'tasma', shape: 'box', items: TAPE_NAMES.map((n, i) => ({
      key: `e${i}`, pos: [x(i), 5.95, 0], size: [1.55, 0.16, 0.05], color: i < stage - 1 ? 'blue' : i === stage - 1 ? 'accent' : 'grid', info: `etap ${i + 1}: ${n}`,
    })) },
    { kind: 'labels', id: 'tasma-podpisy', items: TAPE_NAMES.map((n, i) => ({ key: `e${i}`, pos: [x(i), 5.55, 0] as Vec3, text: n, style: i === stage - 1 ? 'normal' : 'muted' })) },
  ];
}

// ───────────── siatka graczy ─────────────
const CELL = 0.064, GX0 = -6.3, GY0 = 4.55;
const gridCache = new Map<string, BlockItem[]>();
/** Siatka 100 × 100: szara przed przydziałem; przy przydziale wiersze do `rows` przekolorowane (A niebieski, B pomarańczowy). */
function gridItems(firstId: number, colored: boolean, rows: number, opacity: number): BlockItem[] {
  if (colored && rows > 0 && rows < GRID) {   // klatka animacji: gotowe klocki z dwóch pełnych siatek, bez liczenia od nowa
    const full = gridItems(firstId, true, GRID, opacity), gray = gridItems(firstId, false, GRID, opacity);
    return full.slice(0, rows * GRID).concat(gray.slice(rows * GRID));
  }
  const key = `${firstId}-${colored && rows > 0}-${opacity}`;
  const hit = gridCache.get(key);
  if (hit) return hit;
  const variant = gridVariant(firstId);
  const items: BlockItem[] = new Array(GRID * GRID);
  for (let i = 0; i < GRID * GRID; i++) {
    const r = Math.floor(i / GRID), c = i % GRID;
    const color: Color = colored && rows > 0 ? (variant[i] === 1 ? 'orange' : 'blue') : 'neutral';
    items[i] = { key: i, pos: [GX0 + c * CELL + CELL / 2, GY0 - r * CELL - CELL / 2, 0], size: [0.056, 0.056, 0.02], color, opacity };
  }
  if (gridCache.size > 30) gridCache.clear();
  gridCache.set(key, items);
  return items;
}
export const gridActor = (firstId: number, colored: boolean, rows = GRID, opacity = 1): ActorSpec =>
  ({ kind: 'blocks', id: 'siatka', shape: 'box', items: gridItems(firstId, colored, rows, opacity) });

/** Prawa kolumna obok siatki: wiersze tekstu od góry. */
export function sideLines(lines: Array<{ text: string; style?: LabelItem['style']; color?: Color }>, x = 0.6, y = 4.3, gap = 0.55): ActorSpec {
  return { kind: 'labels', id: 'podpisy', items: lines.map((l, i) => ({ key: `w${i}`, pos: [x, y - i * gap, 0] as Vec3, text: l.text, style: l.style ?? 'normal', color: l.color, anchor: 'left' })) };
}

// ───────────── kalkulator liczebności ─────────────
export interface ChartSpec { xDomain: [number, number]; yDomain: [number, number]; yTitle: string; f: (pp: number) => number; marker: number; info: string[] }
export function chartActors(b: Box, c: ChartSpec): ActorSpec[] {
  const ax = b.x0 + 1.8, ay = b.y0 + 1.3, top = b.y1 - 0.7, right = b.x1 - 0.3;
  const sx = linearScale(c.xDomain, [ax, right]), sy = logScale(c.yDomain, [ay, top]);
  const clampY = (v: number): number => Math.min(c.yDomain[1], Math.max(c.yDomain[0], v));
  const pts: Vec3[] = Array.from({ length: 41 }, (_, i) => {
    const pp = c.xDomain[0] + ((c.xDomain[1] - c.xDomain[0]) * i) / 40;
    return [sx(pp), sy(clampY(c.f(pp))), 0.05];
  });
  const mv = c.f(c.marker), mx = sx(c.marker), my = sy(clampY(mv));
  const leftSide = (mx - ax) / (right - ax) < 0.55;
  return [
    { kind: 'axis', id: 'os-y', from: [ax, ay, 0], to: [ax, top, 0], ticks: logAxisTicks(c.yDomain, 4, fmtInt), tickDir: [-1, 0, 0], title: c.yTitle },
    { kind: 'axis', id: 'os-x', from: [ax, ay, 0], to: [right, ay, 0], ticks: axisTicks(c.xDomain, 5, (v) => fmtNum(v, 1)), title: 'efekt minimalny [punkty procentowe]' },
    { kind: 'lines', id: 'krzywa', series: [{ key: 'n', points: pts, color: 'blue', width: 3 }] },
    { kind: 'blocks', id: 'znacznik', shape: 'sphere', items: [{ key: 'm', pos: [mx, my, 0.1], size: 0.3, color: 'accent', info: `${ppN(c.marker, 1)} → ${fmtInt(mv)}` }] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'm', pos: [leftSide ? mx + 0.25 : mx - 0.25, my + 0.4, 0.1], text: fmtInt(mv), style: 'value', color: 'accent', anchor: leftSide ? 'left' : 'right' },
      ...c.info.map((t, i) => ({ key: `w${i}`, pos: [b.x0 + 0.5 * (b.x1 - b.x0), b.y1 - 1.0 - i * 0.5, 0] as Vec3, text: t, anchor: 'left' as const })),
    ] },
  ];
}

// ───────────── kalendarz ─────────────
export function calendarActors(b: Box, signupDays: number, day: number, showButton: boolean): ActorSpec[] {
  const total = signupDays + MATURE_DAYS, rows = Math.ceil(total / 7);
  const cw = Math.min(1.3, (b.x1 - b.x0 - 2.2) / 7), ch = Math.min(0.9, (b.y1 - b.y0 - 2.6) / rows);
  const x = (c: number): number => b.x0 + 2.0 + cw * (c + 0.5), y = (r: number): number => b.y1 - 0.9 - ch * (r + 0.5);
  const items: BlockItem[] = [], labels: LabelItem[] = [];
  for (let d = 0; d < total; d++) {
    const signup = d < signupDays;
    items.push({ key: `d${d}`, pos: [x(d % 7), y(Math.floor(d / 7)), 0], size: [cw * 0.9, ch * 0.85, 0.05], color: signup ? 'blue' : 'neutral',
      opacity: d < day ? 0.9 : 0.2, info: `dzień ${d + 1}: ${signup ? 'zapisy' : 'dojrzewanie'}` });
    if (ch >= 0.5) labels.push({ key: `d${d}`, pos: [x(d % 7), y(Math.floor(d / 7)), 0.1], text: fmtInt(d + 1), style: 'muted' });
  }
  for (let r = 0; r < rows; r++) if (ch >= 0.35) labels.push({ key: `t${r}`, pos: [b.x0 + 1.85, y(r), 0], text: `tydzień ${r + 1}`, style: 'muted', anchor: 'right' });
  const ly = y(rows - 1) - ch / 2 - 0.5;
  labels.push(
    { key: 'dzien', pos: [b.x0 + 2.0, b.y1 - 0.4, 0], text: day >= total ? `dzień ${fmtInt(total)} — dzień analizy` : `dzień ${fmtInt(day)} z ${fmtInt(total)}`, style: 'title', anchor: 'left' },
    { key: 'zapisy', pos: [b.x0 + 2.5, ly, 0], text: `zapisy: dni 1–${fmtInt(signupDays)}`, anchor: 'left', color: 'blue' },
    { key: 'dojrz', pos: [b.x0 + 6.6, ly, 0], text: `dojrzewanie: dni ${fmtInt(signupDays + 1)}–${fmtInt(total)}`, anchor: 'left' },
  );
  items.push({ key: 'leg-a', pos: [b.x0 + 2.25, ly, 0], size: [0.3, 0.3, 0.05], color: 'blue' }, { key: 'leg-b', pos: [b.x0 + 6.35, ly, 0], size: [0.3, 0.3, 0.05], color: 'neutral' });
  const actors: ActorSpec[] = [{ kind: 'blocks', id: 'kalendarz', shape: 'box', items }];
  if (showButton) {
    const by = ly - 0.85;
    actors.push({ kind: 'plane', id: 'przycisk', center: [b.x0 + 3.9, by, 0], size: [3.8, 0.6], normal: 'z', color: 'grid', opacity: 0.8, outline: true });
    labels.push({ key: 'przycisk', pos: [b.x0 + 3.9, by, 0.1], text: 'sprawdź wynik dziś', style: 'muted' },
      { key: 'data', pos: [b.x0 + 6.1, by, 0], text: `data analizy: dzień ${fmtInt(total)}`, style: 'value', anchor: 'left' });
  }
  actors.push({ kind: 'labels', id: 'kalendarz-podpisy', items: labels });
  return actors;
}

// ───────────── słupki liczebności i kontrola proporcji ─────────────
export function barsActors(b: Box, counts: readonly number[], shares: readonly number[], info: Array<{ text: string; style?: LabelItem['style']; color?: Color }>): ActorSpec[] {
  const ax = b.x0 + 1.9, ay = b.y0 + 0.5, top = b.y1 - 0.8, total = counts[0] + counts[1];
  const yMax = Math.max(...counts) * 1.15, sy = linearScale([0, yMax], [ay, top]);
  const bx = [ax + 1.2, ax + 3.0], colors: Color[] = ['blue', 'orange'], names = ['A', 'B'];
  const exp = shares.map((s) => s * total);
  return [
    { kind: 'axis', id: 'os-y', from: [ax, ay, 0], to: [ax, top, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'liczba graczy' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: counts.map((n, i) => {
      const h = Math.max(0.001, sy(n) - ay);
      return { key: names[i], pos: [bx[i], ay + h / 2, 0], size: [1.2, h, 0.1], color: colors[i], info: `${names[i]}: ${fmtInt(n)} graczy` };
    }) },
    { kind: 'lines', id: 'plan', series: exp.map((e, i) => ({ key: `p${i}`, points: [[bx[i] - 0.75, sy(e), 0.1], [bx[i] + 0.75, sy(e), 0.1]] as Vec3[], color: 'ink', width: 2, dashed: true })) },
    { kind: 'labels', id: 'podpisy', items: [
      ...counts.map((n, i) => ({ key: `n${i}`, pos: [bx[i], sy(n) + 0.3, 0.1] as Vec3, text: fmtInt(n), style: 'value' as const, color: colors[i] })),
      ...names.map((n, i) => ({ key: `g${i}`, pos: [bx[i], ay - 0.3, 0] as Vec3, text: n, style: 'title' as const, color: colors[i] })),
      ...info.map((l, i) => ({ key: `w${i}`, pos: [ax + 4.2, top - 0.2 - i * 0.55, 0] as Vec3, text: l.text, style: l.style ?? 'normal', color: l.color, anchor: 'left' as const })),
    ] },
  ];
}

// ───────────── wykres przedziałów ─────────────
export interface IntervalRow { key: string; label: string; diff: number; lower: number; upper: number; text: string; status: string; tol?: number }
export function intervalActors(b: Box, rows: readonly IntervalRow[], headline: string | null): ActorSpec[] {
  const ax0 = b.x0 + 4.0, ax1 = b.x1 - 2.2, ay = b.y0 + 1.3;
  let lo = 0, hi = 0;
  for (const r of rows) { lo = Math.min(lo, r.lower, r.tol ?? 0); hi = Math.max(hi, r.upper, r.tol ?? 0); }
  const pad = Math.max(0.5, (hi - lo) * 0.12), dom: [number, number] = [lo - pad, hi + pad];
  const sx = linearScale(dom, [ax0, ax1]), top = headline ? b.y1 - 0.9 : b.y1 - 0.4;
  const gap = rows.length > 1 ? Math.min(1.8, (top - ay - 1.0) / (rows.length - 1)) : 0;
  const ry = (k: number): number => top - 0.5 - k * gap;
  const ticks = axisTicks(dom, 4, (v) => fmtNum(v, 2));
  const labels: LabelItem[] = [];
  const planes: ActorSpec[] = [];
  const tolLines: Vec3[][] = [];
  rows.forEach((r, k) => {
    const y = ry(k), cx = Math.min(ax1 - 1.6, Math.max(ax0 + 1.6, sx(r.diff)));
    labels.push({ key: `n${k}`, pos: [b.x0 + 0.1, y, 0], text: r.label, anchor: 'left' },
      { key: `v${k}`, pos: [cx, y + 0.42, 0.1], text: r.text, style: 'value' },
      { key: `s${k}`, pos: [ax1 + 0.2, y, 0], text: r.status, style: 'title', anchor: 'left' });
    if (r.tol !== undefined) {
      planes.push({ kind: 'plane', id: `pas-${r.key}`, center: [(sx(0) + sx(r.tol)) / 2, y, -0.05], size: [Math.abs(sx(r.tol) - sx(0)), 0.7], normal: 'z', color: 'orangeSoft', opacity: 0.7 });
      tolLines.push([[sx(r.tol), y - 0.4, 0.05], [sx(r.tol), y + 0.4, 0.05]]);
      labels.push({ key: `t${k}`, pos: [sx(r.tol), y - 0.47, 0], text: `tolerancja ${ppS(r.tol, 1)}`, style: 'muted', anchor: 'left' });
    }
  });
  if (headline) labels.push({ key: 'decyzja', pos: [(b.x0 + b.x1) / 2, b.y1 - 0.3, 0], text: headline, style: 'title' });
  return [
    { kind: 'axis', id: 'os-x', from: [ax0, ay, 0], to: [ax1, ay, 0], ticks, title: 'różnica B − A [punkty procentowe]' },
    ...planes,
    { kind: 'lines', id: 'przedzialy', series: [
      { key: 'zero', points: [[sx(0), ay, 0], [sx(0), top, 0]], color: 'muted', width: 2 },
      ...tolLines.map((p, i) => ({ key: `tol${i}`, points: p, color: 'orange' as Color, width: 2, dashed: true })),
      ...rows.map((r, k) => ({ key: r.key, points: [[sx(r.lower), ry(k), 0.1], [sx(r.upper), ry(k), 0.1]] as Vec3[], color: 'ink' as Color, width: 4 })),
    ] },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: rows.map((r, k) => ({ key: r.key, pos: [sx(r.diff), ry(k), 0.15], size: 0.28, color: 'orange', info: `${r.label}: ${r.text}` })) },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

// ───────────── plan testu (nakładka) ─────────────
const PLAN_TEXT = {
  unit: 'gracz', salt: SALT_TEXT, main: 'powrót w 7 dni', guards: `awarie ≤ ${ppS(CRASH_TOL_PP, 1)}; 1. sesja ≥ −${fmtInt(SESSION_TOL_MIN)} min`,
  mde: `${ppS(MDE_PP, 0)} (${fmtPct(BASE)} → ${fmtPct(BASE + MDE_PP / 100)})`, n: `${fmtInt(PLAN_DEFAULT.nA)} na grupę`,
  window: `${fmtInt(PLAN_DEFAULT.signupDays)} dni zapisów + ${fmtInt(MATURE_DAYS)} dojrzewania`, day: `dzień ${fmtInt(PLAN_DEFAULT.analysisDay)}`,
};
export function planCard(stage: number): OverlaySpec {
  const v = (from: number, text: string) => ({ text: stage >= from ? text : NO_VALUE });
  const f = (text: string) => ({ text, strong: true });
  return {
    kind: 'table', id: 'karta', placement: 'bottom', title: stage >= 8 ? 'Karta testu' : 'Plan testu (wypełniany etap po etapie)', columns: ['wpis', 'pole', 'wpis'],
    rows: [
      { header: 'jednostka', cells: [v(1, PLAN_TEXT.unit), f('sól'), v(2, PLAN_TEXT.salt)] },
      { header: 'metryka główna', cells: [v(3, PLAN_TEXT.main), f('zabezpieczające'), v(3, PLAN_TEXT.guards)] },
      { header: 'efekt minimalny', cells: [v(4, PLAN_TEXT.mde), f('liczebność'), v(4, PLAN_TEXT.n)] },
      { header: 'okno', cells: [v(4, PLAN_TEXT.window), f('data analizy'), v(4, PLAN_TEXT.day)] },
    ],
  };
}

/** Złożenie obrazu kroku: taśma + pole robocze + plan testu. */
export function lessonScene(stage: number, work: ActorSpec[], caption: string): SceneSpec {
  return { camera: CAM, actors: [...tape(stage), ...work], overlays: [planCard(stage)], caption };
}
