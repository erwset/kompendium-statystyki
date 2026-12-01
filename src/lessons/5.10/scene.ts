/**
 * Lekcja 5.10 — sceny płaskie (widok z przodu, ortho).
 * 1. „Dzień Stacji”: siatka 10 000 sesji (klocek = 5 sesji, niebieskie), zawieszenia jako wyższe klocki-lampki (accent),
 *    z prawej pas próby (pomarańczowe = w próbie). Klasy sprzętu to trzy pasy siatki (od góry: słaby, średni, mocny).
 * 2. „Oś szans”: poziomo szansa zawieszenia, pionowo szansa zera w n sesjach (krzywa), kreska 5% i znaczniki.
 * 3. Pokazy pułapek: histogram liczby zawieszeń w testach i słupki odsetków z wagami i bez.
 * Kolory jak w części 5: niebieski populacja, pomarańczowy próba, ink prawda, accent zaznaczenie i granice.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import {
  BLOCK, CLASS_NAMES, LEVEL, N, P_HANG, SIZES, WEIGHT, classOf, shareNoWeights, shareWeighted, trueShare, zeroChance,
  type OverStats,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 22 };

/** Odsetek zawieszeń: zawsze dwa miejsca (0,30%; 13,10%). Szansa zdarzenia: do trzech miejsc bez zbędnych zer (0,3%; 0,746%). */
export const pct = (x: number): string => fmtPct(x, 2);
export const chance = (p: number): string => `${fmtNum(p * 100, 3)}%`;

// ───────────────────────────── siatka dnia Stacji ─────────────────────────────

const COLS = 50, CELL = 0.22, GX0 = -9.8, GTOP = 4.2, BLK = 0.17;
const cellX = (b: number): number => GX0 + ((b % COLS) + 0.5) * CELL;
const cellY = (b: number): number => GTOP - (Math.floor(b / COLS) + 0.5) * CELL;
const SCOLS = 12, SX0 = 6.15, SCELL = 0.3, SROW = 0.36, STOP = 4.2;
const LAMP_H = 0.34, SLOT_H = 0.2;

let populationCache: BlockItem[] | null = null;
function populationItems(): BlockItem[] {
  if (!populationCache) {
    populationCache = Array.from({ length: N / BLOCK }, (_, b) => ({
      key: `b${b}`, pos: [cellX(b), cellY(b), 0] as Vec3, size: [BLK, BLK, 0.2] as Vec3, color: 'blue' as const, tags: ['sesje'],
      info: `sesje ${fmtInt(b * BLOCK + 1)}–${fmtInt((b + 1) * BLOCK)}, ${CLASS_NAMES[classOf(b * BLOCK)]} sprzęt`,
    }));
  }
  return populationCache;
}

export interface GridOpts {
  hangs: readonly number[];
  /** Numery sesji w próbie albo null (jeszcze nie losowano). */
  sample: readonly number[] | null;
  /** 0…1: wzrost klocków próby (animacja). */
  grow?: number;
  table?: OverStats | null;
  caption: string;
}

export function gridScene(o: GridOpts): SceneSpec {
  const grow = o.grow ?? 1;
  const hangSet = new Set(o.hangs);
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'sesje', shape: 'box', items: populationItems() },
    {
      kind: 'blocks', id: 'lampy', shape: 'box', glowMinSize: 0.1,
      items: o.hangs.map((i) => {
        const b = Math.floor(i / BLOCK);
        return { key: `h${i}`, pos: [cellX(b), cellY(b) - BLK / 2 + LAMP_H / 2, 0.1] as Vec3, size: [BLK, LAMP_H, 0.2] as Vec3, color: 'accent' as const, glow: true, tags: ['zawieszenie'], info: `sesja ${fmtInt(i + 1)}: zawieszenie, ${CLASS_NAMES[classOf(i)]} sprzęt` };
      }),
    },
    {
      kind: 'lines', id: 'pasy',
      series: [SIZES[0], SIZES[0] + SIZES[1]].map((end, k) => {
        const y = GTOP - (end / BLOCK / COLS) * CELL;
        return { key: `p${k}`, points: [[GX0 - 0.1, y, 0], [GX0 + COLS * CELL + 0.2, y, 0]] as Vec3[], color: 'muted' as const, width: 1 };
      }),
    },
  ];
  let start = 0;
  const labels: LabelItem[] = [
    { key: 'tyt', pos: [GX0, 5.4, 0.2], text: `${fmtInt(N)} sesji, klocek = ${BLOCK} sesji`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'opis', pos: [GX0, 4.7, 0.2], text: 'wyższe klocki: zawieszenia', style: 'muted', anchor: 'left' },
    ...SIZES.map((size, c) => {
      const mid = start + size / BLOCK / COLS / 2;
      start += size / BLOCK / COLS;
      return { key: `k${c}`, pos: [GX0 + COLS * CELL + 0.25, GTOP - mid * CELL, 0.2] as Vec3, text: `${CLASS_NAMES[c]} ${fmtInt(size)}`, style: 'muted' as const, anchor: 'left' as const };
    }),
  ];
  if (o.sample) {
    const hangsIn = o.sample.filter((i) => hangSet.has(i)), rest = o.sample.filter((i) => !hangSet.has(i));
    const slot = (r: number): Vec3 => [SX0 + (r % SCOLS) * SCELL, STOP - 0.1 - Math.floor(r / SCOLS) * SROW, 0];
    const g = Math.max(0.001, grow);
    actors.push({
      kind: 'blocks', id: 'proba', shape: 'box',
      items: rest.map((i, k) => {
        const [x, y] = slot(hangsIn.length + k);
        return { key: `p${i}`, pos: [x, y, 0] as Vec3, size: [SLOT_H * g, SLOT_H * g, 0.2] as Vec3, color: 'orange' as const, tags: ['proba'], info: `w próbie: sesja ${fmtInt(i + 1)}` };
      }),
    });
    if (hangsIn.length) {
      actors.push({
        kind: 'blocks', id: 'proba-lampy', shape: 'box', glowMinSize: 0.1,
        items: hangsIn.map((i, k) => {
          const [x, y] = slot(k);
          return { key: `q${i}`, pos: [x, y - SLOT_H / 2 + (LAMP_H * g) / 2, 0.1] as Vec3, size: [SLOT_H * g, LAMP_H * g, 0.2] as Vec3, color: 'accent' as const, glow: true, tags: ['zawieszenie', 'proba'], info: `w próbie: sesja ${fmtInt(i + 1)} z zawieszeniem` };
        }),
      });
    }
    labels.push(
      { key: 'tyt-p', pos: [SX0 - 0.15, 5.4, 0.2], text: `próba: ${fmtInt(o.sample.length)} sesji`, style: 'title', color: 'orange', anchor: 'left', keepLit: true, opacity: grow },
      { key: 'zaw-p', pos: [SX0 - 0.15, 4.7, 0.2], text: `zawieszeń: ${fmtInt(hangsIn.length)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['zawieszenie'], opacity: grow },
    );
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, overlays: o.table ? [classTable(o.table)] : undefined, caption: o.caption };
}

/** Tabela klas sprzętu: wiersze próby z nadpróbkowania, odsetek bez wag i z wagami, prawda. */
export function classTable(st: OverStats): OverlaySpec {
  const row = (header: string, hang: number, common: number, truth: number) => ({
    header,
    cells: [
      { text: fmtInt(hang), tag: 'zawieszenie' }, { text: fmtInt(common) }, { text: pct(shareNoWeights(hang, common)) },
      { text: pct(shareWeighted(hang, common)), strong: true }, { text: pct(truth) },
    ],
  });
  return {
    kind: 'table', id: 'klasy', title: `Próba z nadpróbkowaniem: ${fmtInt(st.rows)} sesji`, placement: 'bottom',
    columns: ['zawieszeń w próbie', 'sesji bez zawieszenia', 'odsetek bez wag', `odsetek z wagami (waga ${fmtInt(WEIGHT)})`, 'prawda w całości'],
    rows: [
      ...CLASS_NAMES.map((name, c) => row(`${name} sprzęt`, st.byClass[c].hang, st.byClass[c].common, trueShare(c))),
      row('razem', st.hang, st.common, P_HANG),
    ],
  };
}

// ───────────────────────────── oś szans ─────────────────────────────

export const XL = -7.5, XR = 7, Y0 = -4.5, YH = 9;
export const xOf = (p: number, xMax: number): number => XL + (p / xMax) * (XR - XL);
export const yOf = (v: number): number => Y0 + v * YH;
const CURVE_POINTS = 60;
const NICE_MAX = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
/** Najmniejszy „okrągły” koniec osi poziomej, który mieści `need`. */
export const niceMax = (need: number): number => NICE_MAX.find((v) => v >= need) ?? 1;

export interface Mark {
  key: string;
  p: number;
  color: Color;
  shape?: 'sphere' | 'box';
  size?: number;
  /** Podpis przy znaczniku (po prawej, `dy` nad nim). */
  text?: string;
  dy?: number;
  textColor?: Color;
  /** Skala rozmiaru znacznika (animacja: 0…1). */
  grow?: number;
  /** Przezroczystość podpisu (animacja). */
  textOpacity?: number;
}
export interface ChartOpts {
  n: number;
  xMax: number;
  level?: number;
  marks?: Mark[];
  /** Pogrubiony odcinek osi poziomej od 0 do `band`. */
  band?: number;
  /** Podpisy w stałych miejscach (np. legenda w prawym górnym rogu). */
  labels?: LabelItem[];
  levelLabel?: string;
  overlays?: OverlaySpec[];
  caption: string;
}

export function chartScene(o: ChartOpts): SceneSpec {
  const level = o.level ?? LEVEL, marks = o.marks ?? [];
  const curve: Vec3[] = Array.from({ length: CURVE_POINTS + 1 }, (_, i) => {
    const p = (o.xMax * i) / CURVE_POINTS;
    return [xOf(p, o.xMax), yOf(zeroChance(p, o.n)), 0];
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [XL, Y0, 0], to: [XR, Y0, 0], ticks: axisTicks([0, o.xMax * 100], 4, (v) => `${fmtNum(v, 3)}%`), tickDir: [0, -1, 0], title: 'szansa zawieszenia w jednej sesji' },
    { kind: 'axis', id: 'os-y', from: [XL, Y0, 0], to: [XL, Y0 + YH, 0], ticks: axisTicks([0, 100], 4, (v) => `${fmtInt(v)}%`), tickDir: [-1, 0, 0], title: `szansa zera (${fmtInt(o.n)} sesji)` },
    { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: curve, color: 'orange', width: 3, tags: ['krzywa'] }] },
    { kind: 'lines', id: 'poziom', series: [{ key: 'l', points: [[XL, yOf(level), 0.1], [XR, yOf(level), 0.1]], color: 'ink', width: 2, dashed: true, tags: ['poziom'] }] },
  ];
  if (o.band !== undefined) {
    actors.push({ kind: 'lines', id: 'zakres', series: [{ key: 'z', points: [[XL, Y0, 0.2], [xOf(o.band, o.xMax), Y0, 0.2]], color: 'accent', width: 8, tags: ['granica'] }] });
  }
  const item = (m: Mark): BlockItem => {
    const s = m.size ?? 0.34;
    return { key: m.key, pos: [xOf(m.p, o.xMax), yOf(zeroChance(m.p, o.n)), 0.3], size: s * (m.grow === undefined ? 1 : Math.max(0.01, m.grow)), color: m.color, tags: [m.key] };
  };
  const spheres = marks.filter((m) => (m.shape ?? 'sphere') === 'sphere').map(item), boxes = marks.filter((m) => m.shape === 'box').map(item);
  if (spheres.length) actors.push({ kind: 'blocks', id: 'znaczniki', shape: 'sphere', items: spheres });
  if (boxes.length) actors.push({ kind: 'blocks', id: 'znaczniki-kw', shape: 'box', items: boxes });
  const labels: LabelItem[] = [
    { key: 'poziom', pos: [XR - 0.1, yOf(level) + 0.45, 0.2], text: o.levelLabel ?? `granica ${fmtPct(level)}`, style: 'muted', anchor: 'right', tags: ['poziom'] },
    ...marks.filter((m) => m.text).map((m): LabelItem => ({
      key: `t-${m.key}`, pos: [xOf(m.p, o.xMax) + 0.25, yOf(zeroChance(m.p, o.n)) + (m.dy ?? 0.55), 0.3], text: m.text!, style: 'normal', color: m.textColor ?? 'ink', anchor: 'left', tags: [m.key], opacity: m.textOpacity,
    })),
    ...(o.labels ?? []),
  ];
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, overlays: o.overlays, caption: o.caption };
}

/** Podpis starego buildu (szansa 0,3%) na osi szans — ten sam tekst we wszystkich krokach. */
export const oldBuildText = (n: number): string => `stary build ${chance(P_HANG)}: zero w ${pct(zeroChance(P_HANG, n))} prób`;

// ───────────────────────────── pokazy pułapek ─────────────────────────────

const BARS_W = XR - XL;
/** Histogram liczby zawieszeń w testach (0, 1, 2, … i „więcej”); słupek zera w kolorze accent, kreska = ile zer daje rachunek. */
export function histScene(o: { counts: readonly number[]; reps: number; expectedZero: number; testN: number; caption: string }): SceneSpec {
  const k = o.counts.length, cell = BARS_W / k, maxCount = Math.max(1, ...o.counts, o.expectedZero);
  const yMax = Math.max(10, Math.ceil((maxCount * 1.15) / 50) * 50);
  const hOf = (c: number): number => (c / yMax) * YH;
  const xc = (i: number): number => XL + (i + 0.5) * cell;
  const labelOf = (i: number): string => (i === k - 1 ? `${i}+` : fmtInt(i));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [XL, Y0, 0], to: [XR, Y0, 0], ticks: o.counts.map((_, i) => ({ t: (i + 0.5) / k, label: labelOf(i) })), tickDir: [0, -1, 0], title: `zawieszeń w teście ${fmtInt(o.testN)} sesji` },
    { kind: 'axis', id: 'os-y', from: [XL, Y0, 0], to: [XL, Y0 + YH, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: `testów (z ${fmtInt(o.reps)})` },
    {
      kind: 'blocks', id: 'slupki', shape: 'box',
      items: o.counts.map((c, i) => ({ key: `s${i}`, pos: [xc(i), Y0 + Math.max(0.001, hOf(c)) / 2, 0] as Vec3, size: [cell * 0.78, Math.max(0.001, hOf(c)), 0.2] as Vec3, color: i === 0 ? 'accent' as const : 'blue' as const, tags: [i === 0 ? 'zero' : 'testy'], info: `${labelOf(i)} zawieszeń: ${fmtInt(c)} testów` })),
    },
    { kind: 'lines', id: 'rachunek', series: [{ key: 'r', points: [[xc(0) - cell * 0.5, Y0 + hOf(o.expectedZero), 0.3], [xc(0) + cell * 0.5, Y0 + hOf(o.expectedZero), 0.3]], color: 'ink', width: 2, dashed: true, tags: ['rachunek'] }] },
    { kind: 'labels', id: 'podpisy', items: o.counts.map((c, i) => ({ key: `c${i}`, pos: [xc(i), Y0 + hOf(c) + 0.2, 0.3] as Vec3, text: fmtInt(c), style: 'value' as const, anchor: 'bottom' as const, color: i === 0 ? 'accent' as const : 'ink' as const, tags: [i === 0 ? 'zero' : 'testy'] })) },
  ];
  return { camera: CAM, actors, caption: o.caption };
}

/** Słupki odsetków zawieszeń w próbie z nadpróbkowaniem (klasy sprzętu i razem), z wagami albo bez; kreska ink = prawda. */
export function sharesScene(o: { rows: ReadonlyArray<{ name: string; hang: number; common: number; truth: number }>; weighted: boolean; caption: string }): SceneSpec {
  const k = o.rows.length, cell = BARS_W / k, yMax = 0.5;
  const hOf = (v: number): number => (Math.min(v, yMax) / yMax) * YH;
  const xc = (i: number): number => XL + (i + 0.5) * cell;
  const val = (r: { hang: number; common: number }): number => (o.weighted ? shareWeighted(r.hang, r.common) : shareNoWeights(r.hang, r.common));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [XL, Y0, 0], to: [XR, Y0, 0], ticks: o.rows.map((r, i) => ({ t: (i + 0.5) / k, label: r.name })), tickDir: [0, -1, 0], title: 'klasa sprzętu' },
    { kind: 'axis', id: 'os-y', from: [XL, Y0, 0], to: [XL, Y0 + YH, 0], ticks: axisTicks([0, yMax * 100], 3, (v) => `${fmtInt(v)}%`), tickDir: [-1, 0, 0], title: 'odsetek zawieszeń' },
    {
      kind: 'blocks', id: 'slupki', shape: 'box',
      items: o.rows.map((r, i) => ({ key: `s${i}`, pos: [xc(i), Y0 + Math.max(0.001, hOf(val(r))) / 2, 0] as Vec3, size: [cell * 0.6, Math.max(0.001, hOf(val(r))), 0.2] as Vec3, color: 'orange' as const, tags: ['proba'], info: `${r.name}: ${pct(val(r))}` })),
    },
    { kind: 'lines', id: 'prawda', series: o.rows.map((r, i) => ({ key: `t${i}`, points: [[xc(i) - cell * 0.42, Y0 + hOf(r.truth), 0.3], [xc(i) + cell * 0.42, Y0 + hOf(r.truth), 0.3]] as Vec3[], color: 'ink' as const, width: 2, dashed: true, tags: ['prawda'] })) },
    { kind: 'labels', id: 'podpisy', items: o.rows.map((r, i) => ({ key: `v${i}`, pos: [xc(i), Y0 + hOf(val(r)) + 0.2, 0.3] as Vec3, text: pct(val(r)), style: 'value' as const, anchor: 'bottom' as const, color: 'orange' as const, tags: ['proba'] })) },
  ];
  return { camera: CAM, actors, caption: o.caption };
}

