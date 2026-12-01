/**
 * 14.16 — sceny: u góry oś czasu z dniem odcięcia i belkami okien cech, po lewej siatka gracz × tydzień
 * podzielona na dane uczące i testowe (schemat: 5 graczy), po prawej słupki AUC (na teście i po wdrożeniu)
 * z linią granicy możliwości. Wersja „zwarta” (pułapki, zadania) bez osi czasu. Histogram zwycięzców
 * („powtórz 200 razy”) zastępuje siatkę.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { AXIS_DAYS, CUTOFF, D_AUC, EMAIL_DAYS, TIME_SPLIT_DAY, WEEKS, WINDOW_DAYS, type SplitKind } from './model';

export const fa = (x: number): string => fmtFixed(x, D_AUC);
const VIEW_W = 22, FULL_H = (VIEW_W * SCENE_AREA.kroki.H) / SCENE_AREA.kroki.W, BOTTOM = -FULL_H / 2;
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: FULL_H, viewWidth: VIEW_W };
/** Kamera bez osi czasu dla obszaru o wymiarach W × H (pułapki, zadania): ten sam dół kadru. */
export function compactCam(area: { W: number; H: number }): CameraSpec {
  const h = (VIEW_W * area.H) / area.W;
  return { mode: 'ortho', position: [0, BOTTOM + h / 2, 20], target: [0, BOTTOM + h / 2, 0], viewHeight: h, viewWidth: VIEW_W };
}

// ── oś czasu ──
const TL0 = -8.6, TL1 = 9.6, TL_Y = 4.6, TOP = FULL_H / 2;
export const dayX = (d: number): number => TL0 + ((TL1 - TL0) * d) / AXIS_DAYS;
export interface FeatureBar { key: string; label: string; from: number; to: number; color: Color; opacity?: number }
const BAR_Y = [5.5, 6.55, 7.6, 8.65];
/** Belka e-maila: jak w opisie modelu, prawdziwe okno (przeciek), wyłączona, brak. */
export type EmailBar = 'opis' | 'wyciek' | 'wylaczony' | 'brak';
export const EMAIL_TO = CUTOFF + WINDOW_DAYS;
export function featureBars(email: EmailBar, gapDelay: number | null, emailTo: number = EMAIL_TO, emailOpacity?: number): FeatureBar[] {
  const out: FeatureBar[] = [
    { key: 'sesje', label: `minuty sesji i Areny (${fmtInt(WINDOW_DAYS)} dni)`, from: CUTOFF - WINDOW_DAYS, to: CUTOFF, color: 'blue' },
    { key: 'sprzet', label: 'sprzęt i płatności', from: 0, to: CUTOFF, color: 'blue' },
  ];
  if (email !== 'brak') out.push({ key: 'email', label: email === 'wylaczony' ? 'e-mail „Wróć” (wyłączony)' : 'e-mail „Wróć do Stacji”', from: CUTOFF - EMAIL_DAYS,
    to: email === 'opis' ? CUTOFF : emailTo, color: email === 'opis' ? 'neutral' : 'orange', opacity: emailOpacity ?? (email === 'wylaczony' ? 0.4 : 1) });
  if (gapDelay !== null) out.push({ key: 'eksport', label: 'dni bez sesji w dniu eksportu', from: CUTOFF - WINDOW_DAYS, to: CUTOFF + gapDelay, color: gapDelay > 0 ? 'orange' : 'blue' });
  return out;
}

function timeline(features: readonly FeatureBar[]): ActorSpec[] {
  const cx = dayX(CUTOFF);
  return [
    { kind: 'plane', id: 'przyszlosc', center: [(cx + TL1) / 2, (TL_Y + TOP) / 2, -0.1], size: [TL1 - cx, TOP - TL_Y], normal: 'z', color: 'orangeSoft', opacity: 0.35, tags: ['przyszlosc'] },
    { kind: 'axis', id: 'os-dni', from: [TL0, TL_Y, 0], to: [TL1, TL_Y, 0], tickDir: [0, -1, 0], title: 'dzień',
      ticks: [0, 20, 40, 60, 80, 100].map((d) => ({ t: d / AXIS_DAYS, label: fmtInt(d) })) },
    { kind: 'lines', id: 'odciecie', series: [{ key: 'o', points: [[cx, TL_Y, 0.1], [cx, TOP - 0.2, 0.1]], color: 'accent', width: 3, tags: ['odciecie'] }] },
    { kind: 'blocks', id: 'okna', shape: 'box', items: features.map((f, k): BlockItem => {
      const w = Math.max(0.001, dayX(f.to) - dayX(f.from));
      return { key: f.key, pos: [dayX(f.from) + w / 2, BAR_Y[k], 0], size: [w, 0.28, 0.1], color: f.color, opacity: f.opacity ?? 1, tags: ['okno'],
        info: `${f.label}: dni ${fmtInt(f.from)}–${fmtInt(f.to)}` };
    }) },
    { kind: 'labels', id: 'opisy-okien', items: [
      ...features.map((f, k): LabelItem => ({ key: f.key, pos: [TL0 - 0.1, BAR_Y[k] + 0.42, 0.1], text: f.label, anchor: 'left', style: 'normal', opacity: f.opacity ?? 1, tags: ['okno'] })),
      { key: 'odciecie', pos: [cx - 0.1, TOP - 0.45, 0.1], text: 'dzień odcięcia', anchor: 'right', style: 'normal', color: 'accent', tags: ['odciecie'] },
      { key: 'przyszlosc', pos: [cx + 0.1, TOP - 0.45, 0.1], text: 'przyszłość', anchor: 'left', style: 'muted', tags: ['przyszlosc'] },
    ] },
  ];
}

// ── siatka gracz × tydzień (schemat) ──
export const SHOWN_PLAYERS = [15, 16, 17, 18, 19] as const;
export const SPLIT_PLAYER = 17, SPLIT_WEEK = 3, LATE_PLAYERS: readonly number[] = [18, 19];
const ROW_Y = (j: number): number => 0.9 - 1.3 * j, TRAIN_X = -7.9, TEST_X = -1.9, CELL_DX = 1.2;
const inTestCell = (player: number, week: number, split: SplitKind): boolean =>
  split === 'czas' ? LATE_PLAYERS.includes(player) : player === SPLIT_PLAYER && (split === 'gracze' || week === SPLIT_WEEK);
const bothSides = (player: number, split: SplitKind): boolean => split === 'wiersze' && player === SPLIT_PLAYER;

export function gridBlocks(split: SplitKind): BlockItem[] {
  const out: BlockItem[] = [];
  SHOWN_PLAYERS.forEach((p, j) => {
    for (let w = 0; w < WEEKS; w++) {
      const test = inTestCell(p, w, split);
      out.push({ key: `c${p}-${w}`, pos: [(test ? TEST_X : TRAIN_X) + w * CELL_DX, ROW_Y(j), 0], size: [1, 0.85, 0.1], color: test ? 'orange' : 'blueSoft',
        tags: [test ? 'testowe' : 'uczace'], info: `gracz ${fmtInt(p)}, tydzień ${fmtInt(w + 1)}: dane ${test ? 'testowe' : 'uczące'}` });
    }
  });
  return out;
}

function grid(split: SplitKind, blocks: BlockItem[] = gridBlocks(split)): ActorSpec[] {
  const j17 = SHOWN_PLAYERS.indexOf(SPLIT_PLAYER);
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'obwodka', center: [-2.95, ROW_Y(j17), -0.05], size: [11.6, 1.1], normal: 'z', color: 'accent', opacity: bothSides(SPLIT_PLAYER, split) ? 0.3 : 0.001, outline: true, tags: ['gracz-17'] },
    { kind: 'blocks', id: 'wiersze', shape: 'box', items: blocks },
    { kind: 'labels', id: 'opisy-siatki', items: [
      ...SHOWN_PLAYERS.map((p, j): LabelItem => ({ key: `g${p}`, pos: [-10.8, ROW_Y(j), 0.1], text: `gracz ${fmtInt(p)}`, anchor: 'left', style: 'normal', tags: p === SPLIT_PLAYER ? ['gracz-17'] : [] })),
      { key: 'uczace', pos: [TRAIN_X + 1.5 * CELL_DX, 2.1, 0.1], text: split === 'czas' ? `uczące: dni 0–${fmtInt(TIME_SPLIT_DAY - 1)}` : 'dane uczące', style: 'title', color: 'blue', tags: ['uczace'] },
      { key: 'testowe', pos: [TEST_X + 1.5 * CELL_DX, 2.1, 0.1], text: split === 'czas' ? `testowe: dni ${fmtInt(TIME_SPLIT_DAY)}–${fmtInt(CUTOFF)}` : 'dane testowe', style: 'title', color: 'orange', tags: ['testowe'] },
    ] },
  ];
  return actors;
}

// ── słupki AUC ──
const AX_X = 5.4, B0 = -8.5, B1 = 1.8, X_TEST = 6.9, X_DEP = 9.3;
const yAuc = (a: number): number => B0 + ((Math.max(0.5, Math.min(1, a)) - 0.5) / 0.5) * (B1 - B0);
export interface Bars { test: number; deploy: number; bound: number }

function bars(b: Bars | null, bound: number): ActorSpec[] {
  const bar = (key: string, x: number, v: number, color: Color, tag: string, info: string): BlockItem => {
    const h = Math.max(0.001, yAuc(v) - B0);
    return { key, pos: [x, B0 + h / 2, 0], size: [1.3, h, 0.2], color, tags: [tag], info };
  };
  return [
    { kind: 'axis', id: 'os-auc', from: [AX_X, B0, 0], to: [AX_X, B1, 0], tickDir: [-1, 0, 0], title: 'AUC',
      ticks: [0.5, 0.6, 0.7, 0.8, 0.9, 1].map((v) => ({ t: (v - 0.5) / 0.5, label: fmtFixed(v, 1) })) },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: b ? [
      bar('test', X_TEST, b.test, 'orange', 'test', `na teście, jak w raporcie: AUC ${fa(b.test)}`),
      bar('wdrozenie', X_DEP, b.deploy, 'blue', 'wdrozenie', `po wdrożeniu: AUC ${fa(b.deploy)}`),
    ] : [] },
    { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[AX_X + 0.1, yAuc(bound), 0.3], [10.4, yAuc(bound), 0.3]], color: 'accent', width: 3, dashed: true, tags: ['granica'] }] },
    { kind: 'labels', id: 'opisy-slupkow', items: [
      ...(b ? [
        { key: 'v-test', pos: [X_TEST, yAuc(b.test) + 0.4, 0.3], text: fa(b.test), style: 'value', color: 'orange', tags: ['test'] },
        { key: 'v-wdr', pos: [X_DEP, yAuc(b.deploy) + 0.4, 0.3], text: fa(b.deploy), style: 'value', color: 'blue', tags: ['wdrozenie'] },
      ] as LabelItem[] : []),
      { key: 'test', pos: [X_TEST, B0 - 0.6, 0.1], text: 'test', style: 'normal', tags: ['test'] },
      { key: 'wdrozenie', pos: [X_DEP, B0 - 0.6, 0.1], text: 'wdrożenie', style: 'normal', tags: ['wdrozenie'] },
      { key: 'granica', pos: [8.1, B0 - 1.25, 0.1], text: `linia: granica ${fa(bound)}`, style: 'normal', color: 'accent', tags: ['granica'] },
    ] },
  ];
}

// ── histogram zwycięzców ──
export interface Hist { winners: readonly number[]; truth: number }
const H_X0 = -9.8, H_X1 = 3.0, H_Y0 = -5.2, H_Y1 = 0.3, H_LO = 0.5, H_HI = 0.9, H_BINS = 40;
const side = (a: number): 'left' | 'right' => (hx(a) < -3 ? 'left' : 'right');
const hx = (a: number): number => H_X0 + ((Math.max(H_LO, Math.min(H_HI, a)) - H_LO) / (H_HI - H_LO)) * (H_X1 - H_X0);
export function histActors(h: Hist): ActorSpec[] {
  const counts = new Array<number>(H_BINS).fill(0);
  for (const v of h.winners) counts[Math.min(H_BINS - 1, Math.max(0, Math.floor(((v - H_LO) / (H_HI - H_LO)) * H_BINS)))]++;
  const top = Math.max(1, ...counts), bw = (H_X1 - H_X0) / H_BINS;
  const mean = h.winners.length ? h.winners.reduce((a, b) => a + b, 0) / h.winners.length : null;   // bez losowań nie ma średniej
  return [
    { kind: 'axis', id: 'os-zwyciezcy', from: [H_X0, H_Y0, 0], to: [H_X1, H_Y0, 0], tickDir: [0, -1, 0], title: 'AUC zwycięzcy na teście',
      ticks: [0.5, 0.6, 0.7, 0.8, 0.9].map((v) => ({ t: (v - H_LO) / (H_HI - H_LO), label: fmtFixed(v, 1) })) },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: counts.map((c, k): BlockItem => {
      const hh = Math.max(0.001, (c / top) * (H_Y1 - H_Y0));
      return { key: `b${k}`, pos: [H_X0 + (k + 0.5) * bw, H_Y0 + hh / 2, 0], size: [bw * 0.9, hh, 0.1], color: 'orange', opacity: c ? 0.85 : 0, tags: ['zwyciezcy'],
        info: `${fmtFixed(H_LO + k * (H_HI - H_LO) / H_BINS, 2)}–${fmtFixed(H_LO + (k + 1) * (H_HI - H_LO) / H_BINS, 2)}: ${fmtInt(c)}` };
    }) },
    { kind: 'lines', id: 'linie-hist', series: [
      { key: 'prawda', points: [[hx(h.truth), H_Y0, 0.2], [hx(h.truth), H_Y1 + 0.3, 0.2]], color: 'blue', width: 3, tags: ['wdrozenie'] },
      ...(mean === null ? [] : [{ key: 'srednia', points: [[hx(mean), H_Y0, 0.2], [hx(mean), H_Y1 + 0.3, 0.2]] as Vec3[], color: 'orange' as const, width: 3, dashed: true, tags: ['zwyciezcy'] }]),
    ] },
    { kind: 'labels', id: 'opisy-hist', items: [
      { key: 'prawda', pos: [hx(h.truth), H_Y1 + 0.7, 0.2], text: `naprawdę ${fa(h.truth)}`, anchor: side(h.truth), style: 'normal', color: 'blue', tags: ['wdrozenie'] },
      ...(mean === null ? [] : [{ key: 'srednia', pos: [hx(mean), H_Y1 + 1.3, 0.2], text: `zwycięzca średnio ${fa(mean)}`, anchor: side(mean), style: 'normal', color: 'orange', tags: ['zwyciezcy'] } as LabelItem]),
    ] },
  ];
}

export interface Picture {
  features?: readonly FeatureBar[];      // bez osi czasu, gdy brak (wersja zwarta)
  split: SplitKind;
  blocks?: BlockItem[];                  // klocki siatki w animacji
  bars: Bars | null;
  bound: number;
  hist?: Hist;
  camera?: CameraSpec;
  caption: string;
}

export function sceneOf(p: Picture): SceneSpec {
  const actors: ActorSpec[] = [
    ...(p.features ? timeline(p.features) : []),
    ...(p.hist ? histActors(p.hist) : grid(p.split, p.blocks)),
    ...bars(p.bars, p.bound),
  ];
  return { camera: p.camera ?? CAM, actors, caption: p.caption };
}
