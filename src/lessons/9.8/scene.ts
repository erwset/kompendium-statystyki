/**
 * Lekcja 9.8 — budowa scen. Wykres główny: czas pierwszej sesji (min) w poziomie, szansa powrotu w pionie;
 * gracze, którzy wrócili, leżą w pasie nad 100%, pozostali w pasie pod 0%. Pod nim (układ SPLIT) wykres
 * pomocniczy z logarytmem kursu. Trzy układy: TALL (kroki, piaskownica), SPLIT (kroki 3–5, wykres pomocniczy
 * albo tabela u dołu) i WIDE (pułapki i zadania — mniejszy obszar sceny).
 */
import { clamp01, ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BIN_ROWS, PER_BIN, binShares, chance, linZ, type Cloud } from './model';

export interface Lay { x0: number; w: number; y0: number; h: number; xMax: number; cam: CameraSpec }

const CAM_STEP: CameraSpec = { mode: 'ortho', position: [0.6, 0, 30], target: [0.6, 0, 0], viewHeight: 15.7, viewWidth: 17 };
const CAM_WIDE: CameraSpec = { mode: 'ortho', position: [0.4, -0.15, 30], target: [0.4, -0.15, 0], viewHeight: 10, viewWidth: 13.3 };
export const TALL: Lay = { x0: -5.4, w: 13, y0: -4.4, h: 9.4, xMax: 60, cam: CAM_STEP };
export const SPLIT: Lay = { ...TALL, y0: 0, h: 5.6 };
export const WIDE: Lay = { x0: -4.2, w: 10.8, y0: -2.4, h: 5, xMax: 60, cam: CAM_WIDE };

const sx = (l: Lay, m: number): number => l.x0 + (m / l.xMax) * l.w;
const sy = (l: Lay, p: number): number => l.y0 + p * l.h;
/** Grubość pasa „niemożliwe” nad 100% i pod 0%. */
const band = (l: Lay): number => 0.14 * l.h;
const upBand = (l: Lay, u: number): number => l.y0 + l.h + band(l) * (0.15 + 0.45 * u);
const dnBand = (l: Lay, u: number): number => l.y0 - band(l) * (0.15 + 0.45 * u);
const clampP = (l: Lay, p: number): number => Math.min(1 + band(l) / l.h, Math.max(-band(l) / l.h, p));
const axisBottom = (l: Lay): number => l.y0 - band(l) - 0.15;
const axisTop = (l: Lay): number => l.y0 + l.h + band(l) + 0.1;

// wykres pomocniczy: logarytm kursu −2…3 w dolnej części układu SPLIT
const AUX_Y0 = -7.2, AUX_H = 3.5, Z_LO = -2, Z_HI = 3;
const sz = (z: number): number => AUX_Y0 + ((z - Z_LO) / (Z_HI - Z_LO)) * AUX_H;

export interface Mark { m: number; p: number; text: string }
export interface AuxRow { m: number; z: number; text: string }
export interface CurveOpt { key: string; b0: number; b1: number; color: Color; grow?: number; dashed?: boolean; width?: number }
export interface Opts {
  lay: Lay;
  cloud?: Cloud | null; drop?: number;
  marks?: Mark[]; sq?: number;
  lin?: { a: number; b: number; grow: number; dashed: boolean };
  strips?: number;
  curves?: CurveOpt[];
  probes?: { b0: number; b1: number; ms: number[]; pair?: boolean; labels?: boolean };
  markLabels?: boolean;
  aux?: { fly: number; line: number; b0: number; b1: number; rows: AuxRow[]; probe?: number; probeLabel?: boolean } | null;
  vline?: number;
  table?: OverlaySpec;
  caption?: string;
}

export const BIN_MARKS: Mark[] = BIN_ROWS.map((r) => ({ m: r.minutes, p: r.share, text: `${r.yes} z ${PER_BIN}` }));
export const BIN_AUX: AuxRow[] = BIN_ROWS.map((r) => ({ m: r.minutes, z: r.logOdds, text: fmtFixed(r.logOdds, 3) }));

/** Kwadraty i wiersze wykresu pomocniczego z danych `c`: przedziały po 10 minut z co najmniej `minN` graczami i odsetkiem różnym od 0 i 1. */
export function binMarksOf(c: Cloud, xMax = 60, minN = 15): { marks: Mark[]; rows: AuxRow[] } {
  const bins = binShares(c, 10, xMax, minN).filter((b) => b.share > 0 && b.share < 1);
  return {
    marks: bins.map((b) => ({ m: b.mid, p: b.share, text: `${b.yes} z ${b.n}` })),
    rows: bins.map((b) => { const z = Math.log(b.share / (1 - b.share)); return { m: b.mid, z, text: fmtFixed(z, 3) }; }),
  };
}

function axes(l: Lay): ActorSpec[] {
  const yb = axisBottom(l), yt = axisTop(l);
  return [
    { kind: 'axis', id: 'os-x', from: [l.x0, yb, 0], to: [l.x0 + l.w, yb, 0], ticks: axisTicks([0, l.xMax], 6, fmtInt), title: 'czas pierwszej sesji (min)' },
    { kind: 'axis', id: 'os-y', from: [l.x0, yb, 0], to: [l.x0, yt, 0], tickDir: [-1, 0, 0], title: 'szansa powrotu',
      ticks: [0, 0.25, 0.5, 0.75, 1].map((p) => ({ t: (sy(l, p) - yb) / (yt - yb), label: fmtPct(p) })) },
    { kind: 'lines', id: 'odniesienie', series: [0, 1].map((p) => ({ key: `p${p}`, points: [[l.x0, sy(l, p), 0.02], [l.x0 + l.w, sy(l, p), 0.02]] as Vec3[], color: 'ink' as Color, width: 1, opacity: 0.45 })) },
  ];
}

function players(l: Lay, c: Cloud, drop: number): ActorSpec {
  const n = c.minutes.length, mid = sy(l, 0.5);
  return {
    kind: 'blocks', id: 'gracze', shape: 'sphere',
    items: c.minutes.map((m, i) => {
      const home = c.returned[i] === 1 ? upBand(l, c.jy[i]) : dnBand(l, c.jy[i]);
      const x = sx(l, Math.min(l.xMax, Math.max(0, m + c.jx[i])));
      return {
        key: `g${i}`, pos: [x, lerp(mid + (c.jy[i] - 0.5) * 0.3, home, drop), 0.05] as Vec3, size: n > 300 ? 0.15 : 0.2, color: 'blue' as Color,
        opacity: (n > 300 ? 0.6 : 0.8) * clamp01(drop * 5), tags: ['gracz'],
        info: `gracz ${i + 1}: pierwsza sesja ${fmtNum(m, 1)} min, ${c.returned[i] === 1 ? 'wrócił' : 'nie wrócił'}`,
      };
    }),
  };
}

export function curveSeries(l: Lay, o: CurveOpt): LineSeries {
  const last = (o.grow ?? 1) * l.xMax, N = 61;
  return {
    key: o.key, color: o.color, width: o.width ?? 3, dashed: o.dashed, tags: ['krzywa'],
    points: Array.from({ length: N }, (_, k) => { const m = Math.min((l.xMax * k) / (N - 1), last); return [sx(l, m), sy(l, chance(o.b0, o.b1, m)), 0.1] as Vec3; }),
  };
}

export function sceneOf(o: Opts): SceneSpec {
  const l = o.lay, actors: ActorSpec[] = axes(l), labels: LabelItem[] = [], overlays: OverlaySpec[] = [];
  const strips = o.strips ?? 0, bd = band(l);
  if (strips > 0) {
    for (const [id, y] of [['pas-gora', l.y0 + l.h + bd / 2], ['pas-dol', l.y0 - bd / 2]] as const) {
      actors.push({ kind: 'plane', id, center: [l.x0 + l.w / 2, y, -0.06], size: [l.w, bd], normal: 'z', color: 'muted', opacity: 0.22 * strips });
    }
    labels.push({ key: 'niemozliwe-gora', pos: [l.x0 + 0.1, l.y0 + l.h + bd * 0.82, 0.1], text: 'powyżej 100%: niemożliwe', style: 'muted', anchor: 'left', opacity: strips },
      { key: 'niemozliwe-dol', pos: [l.x0 + 0.1, l.y0 - bd * 0.5, 0.1], text: 'poniżej 0%: niemożliwe', style: 'muted', anchor: 'left', opacity: strips });
  }
  if (o.cloud) {
    actors.push(players(l, o.cloud, o.drop ?? 1));
    labels.push({ key: 'losowe', pos: [l.x0 + l.w, l.y0 - bd * 0.5, 0.1], text: 'położenie w pasie jest przypadkowe', style: 'muted', anchor: 'right', opacity: clamp01((o.drop ?? 1) * 2 - 0.5) });
  }
  if (o.vline !== undefined) {
    actors.push({ kind: 'lines', id: 'pionowa', series: [{ key: 'v', points: [[sx(l, o.vline), axisBottom(l), 0.04], [sx(l, o.vline), axisTop(l), 0.04]], color: 'accent', width: 2, dashed: true, opacity: 0.8 }] });
    labels.push({ key: 'pionowa', pos: [sx(l, o.vline) + 0.15, l.y0 + l.h * 0.5, 0.1], text: `${fmtInt(o.vline)} min`, style: 'value', color: 'accent', anchor: 'left' });
  }
  if (o.lin) {
    const { a, b, grow } = o.lin, xe = grow * l.xMax, pe = a + b * xe;
    actors.push({ kind: 'lines', id: 'prosta', series: [{ key: 'lin', points: [[sx(l, 0), sy(l, clampP(l, a)), 0.08], [sx(l, xe), sy(l, clampP(l, pe)), 0.08]], color: 'orangeSoft', width: 3, dashed: o.lin.dashed, tags: ['prosta'] }] });
    if (!o.lin.dashed) labels.push({ key: 'prosta', pos: [sx(l, xe) - 0.15, sy(l, clampP(l, pe)) - 0.45, 0.1], text: `${fmtInt(xe)} min: ${fmtPct(pe)}`, style: 'value', color: 'orangeSoft', anchor: 'right', opacity: clamp01((grow - 0.8) * 5), tags: ['prosta'] });
  }
  if (o.curves?.length) actors.push({ kind: 'lines', id: 'krzywa', series: o.curves.map((c) => curveSeries(l, c)) });
  if (o.marks?.length) {
    const sq = o.sq ?? 1;
    actors.push({ kind: 'blocks', id: 'koszyki', shape: 'box', items: o.marks.map((mk, i) => ({ key: `k${i}`, pos: [sx(l, mk.m), sy(l, mk.p), 0.12] as Vec3, size: [0.34 * Math.max(sq, 0.01), 0.34 * Math.max(sq, 0.01), 0.1] as Vec3, color: 'ink' as Color, tags: ['koszyk'], info: `koszyk ${fmtInt(mk.m)} min: ${mk.text}, odsetek ${fmtPct(mk.p, 1)}` })) });
    if (o.markLabels !== false) o.marks.forEach((mk, i) => labels.push({ key: `k${i}`, pos: [sx(l, mk.m) + 0.3, sy(l, mk.p) - 0.35, 0.12], text: mk.text, style: 'normal', anchor: 'left', opacity: clamp01((sq - 0.6) / 0.4), tags: ['koszyk'] }));
  }
  if (o.probes) {
    const { b0, b1, ms } = o.probes;
    actors.push({ kind: 'blocks', id: 'sondy', shape: 'sphere', items: ms.map((m) => ({ key: `s${m}`, pos: [sx(l, m), sy(l, chance(b0, b1, m)), 0.2] as Vec3, size: 0.3, color: 'accent' as Color, tags: ['sonda'] })) });
    if (o.probes.labels !== false) ms.forEach((m, i) => {
      const below = o.probes!.pair === true && i === 0, left = o.probes!.pair === true && i === 0 ? m >= 40 : m >= 20;
      labels.push({ key: `s${m}`, pos: [sx(l, m) + (left ? -0.3 : 0.3), sy(l, chance(b0, b1, m)) + (below ? -0.5 : 0.45), 0.2], text: `${fmtInt(m)} min: ${fmtPct(chance(b0, b1, m), 1)}`, style: 'value', color: 'accent', anchor: left ? 'right' : 'left', tags: ['sonda'] });
    });
  }
  if (o.aux) {
    const a = o.aux, yb = AUX_Y0, yt = AUX_Y0 + AUX_H;
    actors.push(
      { kind: 'axis', id: 'os-aux-x', from: [l.x0, yb, 0], to: [l.x0 + l.w, yb, 0], ticks: Array.from({ length: Math.floor(l.xMax / 10) + 1 }, (_, k) => ({ t: (10 * k) / l.xMax })) },
      { kind: 'axis', id: 'os-aux-y', from: [l.x0, yb, 0], to: [l.x0, yt, 0], tickDir: [-1, 0, 0], title: 'logarytm kursu', ticks: axisTicks([Z_LO, Z_HI], 5, fmtInt) },
      { kind: 'lines', id: 'zero-aux', series: [{ key: 'z0', points: [[l.x0, sz(0), 0.02], [l.x0 + l.w, sz(0), 0.02]], color: 'muted', width: 1.5, dashed: true }] },
      { kind: 'blocks', id: 'kwadraty-log', shape: 'box', items: a.rows.map((r, i) => {
        const e = ease(a.fly), from = o.marks?.[i];
        const px = lerp(from ? sx(l, from.m) : sx(l, r.m), sx(l, r.m), e), py = lerp(from ? sy(l, from.p) : sz(r.z), sz(r.z), e);
        return { key: `z${i}`, pos: [px, py, 0.12] as Vec3, size: [0.34, 0.34, 0.1] as Vec3, color: 'ink' as Color, tags: ['koszyk'], info: `koszyk ${fmtInt(r.m)} min: logarytm kursu ${r.text}` };
      }) },
      { kind: 'lines', id: 'prosta-log', series: [{ key: 'pl', points: [[sx(l, 0), sz(linZ(a.b0, a.b1, 0)), 0.1], [sx(l, l.xMax * a.line), sz(linZ(a.b0, a.b1, l.xMax * a.line)), 0.1]], color: 'orange', width: 3, tags: ['krzywa'] }] },
    );
    if (a.probe !== undefined) {
      const zp = linZ(a.b0, a.b1, a.probe);
      actors.push({ kind: 'blocks', id: 'sonda-aux', shape: 'sphere', items: [{ key: 'sa', pos: [sx(l, a.probe), sz(zp), 0.2] as Vec3, size: 0.3, color: 'accent' as Color, tags: ['sonda'] }] },
        { kind: 'lines', id: 'laczy', series: [{ key: 'l', points: [[sx(l, a.probe), sz(zp), 0.15], [sx(l, a.probe), sy(l, chance(a.b0, a.b1, a.probe)), 0.15]], color: 'accent', width: 1.5, dashed: true, opacity: 0.7, tags: ['sonda'] }] });
      if (a.probeLabel !== false) labels.push({ key: 'sonda-aux', pos: [sx(l, a.probe) - 0.3, sz(zp) + 0.4, 0.2], text: `${fmtInt(a.probe)} min: ${fmtFixed(zp, 4)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['sonda'] });
    }
    labels.push({ key: 'zero-aux', pos: [l.x0 + l.w, sz(0) - 0.3, 0.1], text: 'kurs 1 = szansa 50%', style: 'muted', anchor: 'right' });
    a.rows.forEach((r, i) => labels.push({ key: `z${i}`, pos: [sx(l, r.m) + 0.3, sz(r.z) - 0.3, 0.12], text: r.text, style: 'normal', anchor: 'left', opacity: clamp01((a.fly - 0.85) / 0.15), tags: ['koszyk'] }));
    labels.push({ key: 'rownanie', pos: [l.x0 + 0.2, sz(2.8), 0.1], text: `logarytm kursu = ${fmtFixed(a.b0, 3)} + ${fmtFixed(a.b1, 4)} × minuty`, style: 'value', color: 'orange', anchor: 'left', opacity: clamp01((a.line - 0.9) * 10), tags: ['krzywa'] });
  }
  if (labels.length) actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  if (o.table) overlays.push(o.table);
  return { camera: l.cam, actors, ...(overlays.length ? { overlays } : {}), caption: o.caption };
}

/** Tabela koszyków (krok 3): wrócili, nie wrócili, kurs. */
export function binsTable(): OverlaySpec {
  return {
    kind: 'table', id: 'koszyki', placement: 'bottom', columns: ['wrócili', 'nie wrócili', 'kurs = wrócili / nie wrócili'],
    rows: BIN_ROWS.map((r, i) => ({ header: `${fmtInt(r.minutes)} min`, cells: [
      { text: fmtInt(r.yes), tag: 'koszyk' }, { text: fmtInt(r.no), tag: 'koszyk' }, { text: `${fmtInt(r.yes)} / ${fmtInt(r.no)} = ${fmtNum(r.odds, 2)}`, tag: `kurs${i}`, strong: true },
    ] })),
  };
}
