/**
 * Lekcja 11.8 — sceny. Kroki i piaskownica: [3D] trzy płaszczyzny w głąb — przednia (z = +2) Arena, która się
 * wydarzyła (kropki przed `blue`, po `orange`), środkowa (z = 0) Hol (`neutral`), tylna (z = −2) świat bez zmiany
 * Areny: przeniesiony Hol (`accent`, przerywana) i prawda z generatora (`muted`, przerywana, „tylko w symulacji”).
 * Szczeble luki (krok 5) stoją na wspólnej podstawie między płaszczyzną przednią a środkową: przed `blue`, po `orange`.
 * Pułapki i zadania: wykres płaski (ortho).
 */
import { lerp, lerpCamera } from '../../engine/anim';
import { fmtFixed, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LinesSpec, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { WEEK, type World } from './model';

export const XL = -10, XR = 10, H = 5.5, Z_A = 2, Z_H = 0, Z_B = -2, Z_RB = 1.3, Z_RA = 0.7;
const T_OBL: Vec3 = [0, 2.6, 0];
const DIST = 36, YAW = (35 * Math.PI) / 180, ELEV = (20 * Math.PI) / 180;
export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [0, 2.75, 40], target: [0, 2.75, 0], fov: 40, viewWidth: 25, orbit: false };
export const CAM_OBLIQUE: CameraSpec = {
  mode: 'persp', target: T_OBL, fov: 40, viewWidth: 27, orbit: true,
  position: [T_OBL[0] + DIST * Math.cos(ELEV) * Math.sin(YAW), T_OBL[1] + DIST * Math.sin(ELEV), T_OBL[2] + DIST * Math.cos(ELEV) * Math.cos(YAW)],
};
/** Widok z boku: kamera wzdłuż osi x (daleko i wąsko — prawie bez perspektywy), oś czasu znika. */
export const CAM_SIDE: CameraSpec = { mode: 'persp', position: [130, 2.3, 0.9], target: [0, 2.3, 0.9], fov: 10, viewWidth: 9, orbit: false };

export interface Look {
  cam: CameraSpec;
  seriesOp: number;   // linie, kropki, osie, płyty — wszystko, co ma oś czasu
  meansOp: number;    // kreski średnich na płaszczyznach Areny i Holu
  copyLift: number;   // 0…1: kopia Holu podniesiona o lukę przed
  copyZ: number;      // głębokość kopii (0 → −2)
  copyOp: number;
  backMeansOp: number;
  truthOp: number;
  rungOp: number;
  overlay: OverlaySpec | null;
  caption: string;
}
export const LOOK0: Look = { cam: CAM_FRONT, seriesOp: 1, meansOp: 0, copyLift: 0, copyZ: Z_H, copyOp: 0, backMeansOp: 0, truthOp: 0, rungOp: 0, overlay: null, caption: '' };
export function mixLook(a: Look, b: Look, p: number): Look {
  const m = (k: keyof Look): number => lerp(a[k] as number, b[k] as number, p);
  return {
    cam: lerpCamera(a.cam, b.cam, p), seriesOp: m('seriesOp'), meansOp: m('meansOp'), copyLift: m('copyLift'), copyZ: m('copyZ'), copyOp: m('copyOp'),
    backMeansOp: m('backMeansOp'), truthOp: m('truthOp'), rungOp: m('rungOp'), overlay: p < 0.5 ? a.overlay : b.overlay, caption: p < 0.5 ? a.caption : b.caption,
  };
}

export interface WorldView { w: World; domain: [number, number]; holiday: boolean; campaign: boolean }

const xOf = (n: number) => (i: number): number => XL + ((XR - XL) * i) / (n - 1);
const yOf = ([a, b]: [number, number]) => (v: number): number => ((Math.min(b, Math.max(a, v)) - a) / (b - a)) * H;
const meanOf = (xs: readonly number[], a: number, b: number): number => { let s = 0; for (let i = a; i < b; i++) s += xs[i]; return s / (b - a); };
const weekday = (i: number, t0: number): number => (((i - t0) % WEEK) + WEEK) % WEEK;

/** Kreski tygodni: „−4 … −1” przed wdrożeniem, „1 … 4” po (tylko pełne tygodnie). */
export function weekTicks(n: number, t0: number): AxisTick[] {
  const out: AxisTick[] = [];
  for (let k = 1; t0 - WEEK * k >= 0; k++) out.push({ t: (t0 - WEEK * k + 3) / (n - 1), label: `−${k}` });
  for (let k = 1; t0 + WEEK * k <= n; k++) out.push({ t: (t0 + WEEK * (k - 1) + 3) / (n - 1), label: `${k}` });
  return out.sort((p, q) => p.t - q.t);
}
/** Dziedzina osi z danych: pełne pół milisekundy z zapasem. */
export function domainOf(...series: ReadonlyArray<readonly number[]>): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (const v of s) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return [Math.floor((lo - 0.2) * 2) / 2, Math.ceil((hi + 0.2) * 2) / 2];
}
/** Pasy weekendów (sobota–niedziela) jako [od, do] w indeksach dni. */
function weekends(n: number, t0: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) if (weekday(i, t0) === 5 || (i === 0 && weekday(i, t0) === 6)) out.push([Math.max(-0.5, i - 0.5), Math.min(n - 0.5, i + (weekday(i, t0) === 5 ? 1.5 : 0.5))]);
  return out;
}

/** Scena [3D] trzech płaszczyzn — zawsze ten sam zestaw aktorów (płynne przejścia). */
export function worldScene(v: WorldView, look: Look, gapText: [string, string]): SceneSpec {
  const { arena, hol, noChange, n, t0 } = v.w;
  const x = xOf(n), y = yOf(v.domain), so = look.seriesOp, k = H / (v.domain[1] - v.domain[0]);
  const gb = meanOf(arena, 0, t0) - meanOf(hol, 0, t0), ga = meanOf(arena, t0, n) - meanOf(hol, t0, n);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [XL - 0.6, 0, Z_A], to: [XL - 0.6, H, Z_A], ticks: axisTicks(v.domain, 4, (u) => fmtNum(u, 1)), tickDir: [-1, 0, 0], title: 'czas klatki [ms]', opacity: so },
    { kind: 'axis', id: 'os-x', from: [XL, 0, Z_A + 0.6], to: [XR, 0, Z_A + 0.6], ticks: weekTicks(n, t0), tickDir: [0, -1, 0], title: 'tydzień', opacity: so },
  ];
  weekends(n, t0).forEach(([a, b], j) => actors.push({ kind: 'plane', id: `weekend-${j}`, center: [(x(a) + x(b)) / 2, -0.02, 0], size: [x(b) - x(a), 6], normal: 'y', color: 'muted', opacity: 0.12 * so }));
  if (v.holiday && t0 + 3 < n) {
    const a = x(t0 + 2.5), b = x(Math.min(t0 + 6.5, n - 0.5));
    actors.push({ kind: 'plane', id: 'swieto', center: [(a + b) / 2, -0.01, 0], size: [b - a, 6], normal: 'y', color: 'orangeSoft', opacity: 0.45 * so });
  }
  if (v.campaign) {
    const a = x(t0 - 0.5), b = x(Math.min(t0 + 13.5, n - 0.5));
    actors.push({ kind: 'plane', id: 'kampania', center: [(a + b) / 2, 0, Z_A], size: [b - a, 1.6], normal: 'y', color: 'orange', opacity: 0.2 * so });
  }
  actors.push({ kind: 'plane', id: 'wdrozenie', center: [x(t0 - 0.5), H / 2, 0], size: [6, H + 0.4], normal: 'x', color: 'neutral', opacity: 0.16 * so, outline: so > 0.5 });
  const line = (vals: readonly number[], a: number, b: number, z: number, lift = 0): Vec3[] => {
    const out: Vec3[] = [];
    for (let i = a; i < b; i++) out.push([x(i), y(vals[i] + lift), z]);
    return out.length >= 2 ? out : [out[0] ?? [XL, 0, z], out[0] ?? [XL, 0, z]];
  };
  actors.push({ kind: 'lines', id: 'arena', series: [
    { key: 'przed', points: line(arena, 0, t0, Z_A), color: 'blue', width: 2.5, opacity: so },
    { key: 'po', points: line(arena, t0, n, Z_A), color: 'orange', width: 2.5, opacity: so },
  ] });
  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items: arena.map((u, i): BlockItem => ({
    key: `d${i}`, pos: [x(i), y(u), Z_A], size: 0.16, color: i < t0 ? 'blue' : 'orange', opacity: so, info: `Arena, dzień ${i - t0}: ${fmtFixed(u, 2)} ms`,
  })) });
  actors.push({ kind: 'lines', id: 'hol', series: [{ key: 'h', points: line(hol, 0, n, Z_H), color: 'neutral', width: 2.5, opacity: so }] });
  actors.push({ kind: 'lines', id: 'kopia', series: [{ key: 'k', points: line(hol, 0, n, look.copyZ, look.copyLift * gb), color: 'accent', width: 3, dashed: true, opacity: look.copyOp * so }] });
  actors.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: line(noChange, t0, n, Z_B - 0.05), color: 'muted', width: 2.5, dashed: true, opacity: look.truthOp * so }] });
  const bar = (key: string, a: number, b: number, val: number, z: number, color: Color, op: number): LinesSpec['series'][number] =>
    ({ key, points: [[x(a), y(val), z + 0.05], [x(b - 1), y(val), z + 0.05]], color, width: 3, opacity: op });
  const tb = meanOf(arena, 0, t0), cb = meanOf(hol, 0, t0), ca = meanOf(hol, t0, n);
  actors.push({ kind: 'lines', id: 'srednie', series: [
    bar('a-przed', 0, t0, tb, Z_A, 'ink', look.meansOp * so), bar('a-po', t0, n, meanOf(arena, t0, n), Z_A, 'ink', look.meansOp * so),
    bar('h-przed', 0, t0, cb, Z_H, 'ink', look.meansOp * so), bar('h-po', t0, n, ca, Z_H, 'ink', look.meansOp * so),
    bar('b-przed', 0, t0, tb, Z_B, 'ink', look.backMeansOp * so), bar('b-po', t0, n, tb + ca - cb, Z_B, 'ink', look.backMeansOp * so),
  ] });
  actors.push({ kind: 'lines', id: 'szczeble', series: arena.map((u, i) => ({
    key: `s${i}`, points: [[x(i), 0, i < t0 ? Z_RB : Z_RA], [x(i), Math.max(0, (u - hol[i]) * k), i < t0 ? Z_RB : Z_RA]] as Vec3[],
    color: (i < t0 ? 'blue' : 'orange') as Color, width: 2, opacity: 0.4 * look.rungOp,
  })) });
  actors.push({ kind: 'lines', id: 'luki', series: [
    { key: 'przed', points: [[0, gb * k, Z_RB - 0.35], [0, gb * k, Z_RB + 0.35]], color: 'ink', width: 3, opacity: look.rungOp },
    { key: 'po', points: [[0, ga * k, Z_RA - 0.35], [0, ga * k, Z_RA + 0.35]], color: 'ink', width: 3, opacity: look.rungOp },
  ] });
  const side = look.rungOp * (1 - so);
  const items: LabelItem[] = [
    { key: 'n-arena', pos: [XL, H + 0.45, Z_A], text: 'Arena: dostała cienie', anchor: 'left', color: 'ink', opacity: so },
    { key: 'n-hol', pos: [XR, y(Math.max(...hol)) + 0.45, Z_H], text: 'Hol: bez zmiany', anchor: 'right', color: 'neutral', opacity: so },
    { key: 'n-tyl', pos: [XL, H + 1.25, Z_B], text: 'świat bez zmiany Areny', anchor: 'left', color: 'accent', opacity: look.copyOp * so * (look.copyZ < -1 ? 1 : 0) },
    { key: 'wdrozenie', pos: [x(t0 - 0.5), H + 0.45, Z_A + 1], text: 'wdrożenie', anchor: 'left', style: 'muted', opacity: t0 > 0.6 * n ? 0 : so },
    { key: 'prawda', pos: [XR, y(noChange[n - 1]) + 0.6, Z_B], text: 'prawda (tylko w symulacji)', anchor: 'right', style: 'muted', opacity: look.truthOp * so },
    { key: 'l-przed', pos: [0, gb * k, Z_RB + 0.5], text: gapText[0], anchor: 'right', style: 'value', color: 'blue', opacity: side },
    { key: 'l-po', pos: [0, ga * k, Z_RA - 0.5], text: gapText[1], anchor: 'left', style: 'value', color: 'orange', opacity: side },
  ];
  actors.push({ kind: 'labels', id: 'podpisy', items });
  return { camera: look.cam, actors, overlays: look.overlay ? [look.overlay] : [], caption: look.caption };
}

/** Tabela 2 × 2 (Arena / Hol × przed / po) z różnicami w wierszach i kolumnach. */
export function table22(s: { tb: number; ta: number; cb: number; ca: number; tCh: number; cCh: number; gb: number; ga: number; did: number }, title = 'Cztery średnie [ms]'): OverlaySpec {
  const f = (u: number): string => fmtFixed(u, 2);
  return {
    kind: 'table', id: 'tabela', placement: 'corner', title, columns: ['przed', 'po', 'po − przed'],
    rows: [
      { header: 'Arena', cells: [{ text: f(s.tb) }, { text: f(s.ta) }, { text: f(s.tCh) }] },
      { header: 'Hol', cells: [{ text: f(s.cb) }, { text: f(s.ca) }, { text: f(s.cCh) }] },
      { header: 'luka', cells: [{ text: f(s.gb) }, { text: f(s.ga) }, { text: f(s.did), strong: true }] },
    ],
  };
}

// ───────────── wykres płaski (pułapki, zadania) ─────────────

export interface Frame { w: number; h: number }
export const F_TRAP: Frame = { w: 22.2, h: 15 };
export const F_TASK: Frame = { w: 20.8, h: 15.7 };
export interface FlatLine { key: string; values: readonly number[]; from: number; to: number; color: Color; dashed?: boolean; opacity?: number }
export function flatScene(f: Frame, n: number, t0: number, domain: [number, number], lines: FlatLine[], labels: LabelItem[], caption: string, shade?: { from: number; to: number; color: Color }): SceneSpec {
  const x0 = -f.w / 2 + 3.4, x1 = f.w / 2 - 0.8, y0 = -f.h / 2 + 2.8, y1 = f.h / 2 - 2.2;
  const x = (i: number): number => x0 + ((x1 - x0) * i) / (n - 1);
  const y = (u: number): number => y0 + ((Math.min(domain[1], Math.max(domain[0], u)) - domain[0]) / (domain[1] - domain[0])) * (y1 - y0);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [x0 - 0.3, y0, 0], to: [x0 - 0.3, y1, 0], ticks: axisTicks(domain, 5, (u) => fmtNum(u, 1)), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-x', from: [x0, y0 - 0.3, 0], to: [x1, y0 - 0.3, 0], ticks: weekTicks(n, t0), tickDir: [0, -1, 0], title: 'tydzień względem wdrożenia' },
  ];
  if (shade) {
    const a = x(shade.from - 0.5), b = x(Math.min(shade.to + 0.5, n - 0.5));
    actors.push({ kind: 'plane', id: 'pas', center: [(a + b) / 2, (y0 + y1) / 2, -0.05], size: [b - a, y1 - y0], normal: 'z', color: shade.color, opacity: 0.18 });
  }
  actors.push({ kind: 'lines', id: 'wdrozenie', series: [{ key: 'w', points: [[x(t0 - 0.5), y0, 0.05], [x(t0 - 0.5), y1, 0.05]], color: 'neutral', width: 2, dashed: true }] });
  actors.push({ kind: 'lines', id: 'linie', series: lines.map((l) => {
    const p: Vec3[] = [];
    for (let i = l.from; i < l.to; i++) p.push([x(i), y(l.values[i]), 0.1]);
    return { key: l.key, points: p.length >= 2 ? p : [[x0, y0, 0], [x0, y0, 0]], color: l.color, width: 2, dashed: l.dashed, opacity: l.opacity };
  }) });
  actors.push({ kind: 'labels', id: 'podpisy', items: [{ key: 'w', pos: [x(t0 - 0.5), y1 + 0.5, 0], text: 'wdrożenie', anchor: 'left', style: 'muted' }, ...labels.map((l) => ({ ...l, pos: [x(l.pos[0]), y(l.pos[1]), 0.2] as Vec3 }))] });
  return { camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w }, actors, caption };
}

/** Arena i Hol na wykresie płaskim (pułapki 1–2, zadanie-predykcja). Podpisy w danych (indeks dnia, wartość). */
export function twoZones(f: Frame, w: World, caption: string, shade?: { from: number; to: number; color: Color }): SceneSpec {
  const d = domainOf(w.arena, w.hol);
  const labels: LabelItem[] = [
    { key: 'a', pos: [0, Math.max(...w.arena.slice(0, 7)) + 0.6, 0], text: 'Arena', anchor: 'left', color: 'ink' },
    { key: 'h', pos: [0, Math.max(...w.hol.slice(0, 7)) + 0.6, 0], text: 'Hol', anchor: 'left', color: 'neutral' },
  ];
  return flatScene(f, w.n, w.t0, d, [
    { key: 'a-przed', values: w.arena, from: 0, to: w.t0, color: 'blue' }, { key: 'a-po', values: w.arena, from: w.t0, to: w.n, color: 'orange' },
    { key: 'h', values: w.hol, from: 0, to: w.n, color: 'neutral' },
  ], labels, caption, shade);
}

/** Pułapka 3: wynik różnicy w różnicach z każdym kandydatem (kropka) i prawdziwy efekt (przerywana). */
export function candidateScene(f: Frame, ids: readonly string[], dids: readonly number[], alarms: readonly boolean[] | null, effect: number, caption: string): SceneSpec {
  const domain: [number, number] = [Math.min(-2.5, Math.floor(Math.min(...dids) * 2) / 2 - 0.5), Math.max(0, Math.ceil(Math.max(...dids) * 2) / 2 + 0.5)];
  const x0 = -f.w / 2 + 3.4, x1 = f.w / 2 - 0.8, y0 = -f.h / 2 + 2.8, y1 = f.h / 2 - 2.2;
  const x = (i: number): number => x0 + ((x1 - x0) * (i + 0.5)) / ids.length;
  const y = (u: number): number => y0 + ((u - domain[0]) / (domain[1] - domain[0])) * (y1 - y0);
  const ticks = axisTicks(domain, 5, (u) => fmtNum(u, 1));
  const colorOf = (i: number): Color => (alarms === null ? 'accent' : alarms[i] ? 'muted' : 'accent');
  return {
    camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w },
    actors: [
      { kind: 'axis', id: 'os-y', from: [x0 - 0.3, y0, 0], to: [x0 - 0.3, y1, 0], ticks, tickDir: [-1, 0, 0], title: 'wynik [ms]' },
      { kind: 'axis', id: 'os-x', from: [x0, y0 - 0.3, 0], to: [x1, y0 - 0.3, 0], ticks: ids.map((id, i) => ({ t: (i + 0.5) / ids.length, label: `strefa ${id}` })), tickDir: [0, -1, 0], title: 'kandydat na grupę porównawczą' },
      { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[x0, y(effect), 0], [x1, y(effect), 0]], color: 'muted', width: 2, dashed: true }] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dids.map((u, i) => ({ key: `k${i}`, pos: [x(i), y(u), 0.1] as Vec3, size: 0.5, color: colorOf(i), info: `strefa ${ids[i]}: ${fmtFixed(u, 2)} ms` })) },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'p', pos: [x1, y(effect) + 0.45, 0.2], text: 'prawdziwy efekt', anchor: 'right', style: 'muted' },
        ...dids.map((u, i) => ({ key: `w${i}`, pos: [x(i), y(u) + 0.7, 0.2] as Vec3, text: fmtFixed(u, 2), style: 'value' as const, color: colorOf(i) })),
      ] },
    ],
    caption: `${caption} Przerywana: prawdziwy efekt (tylko w symulacji).`,
  };
}
