/**
 * Lekcja 7.5 — budowa scen (płaskie, kamera ortograficzna) i pomocniki napisów.
 * Cztery obrazy: oś różnic z przedziałami (kroki 1, 6–8, pułapka 1, piaskownica), dwa histogramy sesji
 * z parami (kroki 2–3), słupki 100% awarii (kroki 4–5, piaskownica), wykres ilorazu szans i ryzyka względnego (krok 5, pułapka 2).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';
import { type RateMeasures, type Sessions, odds } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 22 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 16.6, viewWidth: 22 };

// ───────────────────────────── napisy liczb ─────────────────────────────

export const msText = (x: number): string => `${fmtFixed(x, 2)} ms`;
export const ciText = (lo: number, hi: number, d = 2): string => `${fmtFixed(lo, d)} … ${fmtFixed(hi, d)}`;
export const ppText = (x: number): string => `${fmtFixed(x * 100, 1)} punktu procentowego`;
/** Wartość p: trzy miejsca, a poniżej 0,001 — pięć (raport B: 0,00005); jeszcze mniejsze jako „< 0,00001”. */
export const pText = (p: number): string => (p >= 0.0005 ? fmtFixed(p, 3) : p >= 0.000005 ? fmtFixed(p, 5) : '< 0,00001');

// ───────────────────────────── oś różnic z przedziałami ─────────────────────────────

export interface DiffRow { key: string; title: string; diff: number; lo: number; hi: number; y: number; note?: string; noteColor?: Color; glow?: boolean }
export interface DiffOpts {
  camera: CameraSpec;
  domain: [number, number];
  x0: number;
  x1: number;
  axisY: number;
  bandTop: number;
  thr: number;
  rows: DiffRow[];
  caption: string;
  bandText?: string;
  axisTitle?: string;
  ticks?: number;
}

export function diffScene(o: DiffOpts): SceneSpec {
  const [d0, d1] = o.domain;
  const clampD = (v: number): number => Math.min(d1, Math.max(d0, v));
  const xOf = (v: number): number => o.x0 + ((clampD(v) - d0) / (d1 - d0)) * (o.x1 - o.x0);
  const bl = xOf(-o.thr), br = xOf(o.thr);
  const labels: LabelItem[] = [];
  if (o.bandText) labels.push({ key: 'pas', pos: [(bl + br) / 2, o.bandTop + 0.5, 0.2], text: o.bandText, style: 'muted', keepLit: true });
  for (const r of o.rows) {
    labels.push({ key: `t-${r.key}`, pos: [o.x0, r.y + 0.75, 0.2], text: r.title, anchor: 'left', tags: [r.key] });
    if (r.note) labels.push({ key: `n-${r.key}`, pos: [o.x0, r.y - 0.75, 0.2], text: r.note, anchor: 'left', color: r.noteColor ?? 'ink', tags: [r.key, 'werdykt'] });
  }
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'pas', center: [(bl + br) / 2, (o.bandTop + o.axisY) / 2, -0.2], size: [Math.max(0.001, br - bl), o.bandTop - o.axisY], normal: 'z', color: 'neutral', opacity: 0.22, tags: ['prog'] },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[xOf(0), o.axisY, 0], [xOf(0), o.bandTop, 0]], color: 'ink', width: 1.5, dashed: true }] },
    {
      kind: 'axis', id: 'os-roznic', from: [o.x0, o.axisY, 0], to: [o.x1, o.axisY, 0],
      ticks: axisTicks(o.domain, o.ticks ?? 6, (v) => fmtNum(v, 2)), tickDir: [0, -1, 0], title: o.axisTitle ?? 'różnica średnich: po − przed (ms)',
    },
    {
      kind: 'lines', id: 'przedzialy',
      series: o.rows.map((r): LineSeries => ({ key: r.key, points: [[xOf(r.lo), r.y, 0.1], [xOf(r.hi), r.y, 0.1]], color: 'orange', width: 4, tags: [r.key, 'przedzial'] })),
    },
    { kind: 'blocks', id: 'wyniki', shape: 'sphere', items: o.rows.map((r) => ({ key: r.key, pos: [xOf(r.diff), r.y, 0.2], size: 0.38, color: 'orange', glow: r.glow, tags: [r.key], info: `${r.title}` })) },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.camera, actors, caption: o.caption };
}

// ───────────────────────────── dwa histogramy i pary ─────────────────────────────

const H_MIN = 8, H_MAX = 32, H_X0 = -9, H_X1 = 9, H_BASE = 1, H_UNIT = 0.6;
const hx = (ms: number): number => H_X0 + ((Math.min(H_MAX, Math.max(H_MIN, ms)) - H_MIN) / (H_MAX - H_MIN)) * (H_X1 - H_X0);
const BIN_W = (H_X1 - H_X0) / (H_MAX - H_MIN);
const ROW_BEFORE = -2.3, ROW_AFTER = -6.2;

function binCountsOf(xs: readonly number[]): number[] {
  const c = new Array<number>(H_MAX - H_MIN).fill(0);
  for (const v of xs) c[Math.min(c.length - 1, Math.max(0, Math.floor(v - H_MIN)))]++;
  return c;
}

export interface HistOpts {
  s: Sessions;
  mb: number;
  ma: number;
  sdPooled: number;
  /** Pary do narysowania i ile z nich już widać (0 = bez par). */
  pairs?: ReadonlyArray<readonly [number, number]>;
  shown?: number;
  grow?: number;
  caption: string;
  camera?: CameraSpec;
  base?: number;
}

export function histScene(o: HistOpts): SceneSpec {
  const cb = binCountsOf(o.s.before), ca = binCountsOf(o.s.after), g = o.grow ?? 1;
  const bars = (counts: number[], side: number, color: Color, tag: string, who: string) =>
    counts.map((c, i) => {
      const h = Math.max(0.001, c * H_UNIT * g);
      return { key: `${tag}${i}`, pos: [H_X0 + (i + 0.5) * BIN_W + side * BIN_W * 0.22, base + h / 2, 0] as [number, number, number], size: [BIN_W * 0.42, h, 0.2] as [number, number, number], color, opacity: 0.85, tags: [tag], info: `${who}: ${fmtCount(c, 'sesja', 'sesje', 'sesji')} od ${fmtInt(H_MIN + i)} do ${fmtInt(H_MIN + i + 1)} ms` };
    });
  const base = o.base ?? H_BASE, top = base + 5.6;
  const left = Math.min(o.mb, o.ma), right = Math.max(o.mb, o.ma);
  const pairs = o.pairs ?? [];
  const shown = Math.min(o.shown ?? 0, pairs.length);
  let faster = 0;
  const pairSeries: LineSeries[] = pairs.map(([i, j], k) => {
    const fast = o.s.after[j] < o.s.before[i];
    if (k < shown && fast) faster++;
    return { key: `p${k}`, points: [[hx(o.s.before[i]), ROW_BEFORE, 0.1], [hx(o.s.after[j]), ROW_AFTER, 0.1]], color: fast ? 'orange' : 'muted', width: fast ? 3 : 1.5, opacity: k < shown ? (fast ? 1 : 0.6) : 0, tags: fast ? ['szybsza'] : [] };
  });
  const dots = (xs: readonly number[], y: number, color: Color, tag: string) => xs.map((v, i) => ({ key: `${tag}${i}`, pos: [hx(v), y, 0] as [number, number, number], size: 0.22, color, tags: [tag], info: `${tag === 'przed' ? 'przed' : 'po'}: ${fmtFixed(v, 1)} ms` }));
  const labels: LabelItem[] = [
    { key: 'leg-przed', pos: [-10.7, top + 2.55, 0.2], text: 'przed', anchor: 'left', color: 'blue', keepLit: true },
    { key: 'leg-po', pos: [-10.7, top + 1.85, 0.2], text: 'po', anchor: 'left', color: 'orange', keepLit: true },
    { key: 'roznica', pos: [hx((left + right) / 2), top + 1.15, 0.2], text: `różnica średnich: ${fmtFixed(o.mb - o.ma, 2)} ms`, tags: ['roznica'] },
    { key: 'odchylenie', pos: [hx(o.mb + o.sdPooled / 2), top + 2.55, 0.2], text: `jedno odchylenie: ${fmtFixed(o.sdPooled, 2)} ms`, tags: ['odchylenie'] },
  ];
  if (pairs.length) {
    labels.push(
      { key: 'rz-przed', pos: [-10.7, ROW_BEFORE, 0.2], text: 'przed', anchor: 'left', color: 'blue', opacity: 1 },
      { key: 'rz-po', pos: [-10.7, ROW_AFTER, 0.2], text: 'po', anchor: 'left', color: 'orange', opacity: 1 },
      { key: 'licznik', pos: [0, ROW_AFTER - 1.3, 0.2], text: `pokazane pary: ${fmtInt(shown)}, w tym po szybsza: ${fmtInt(faster)}`, style: 'value', tags: ['szybsza'] },
    );
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-czasu', from: [H_X0, base, 0], to: [H_X1, base, 0], ticks: axisTicks([H_MIN, H_MAX], 6, (v) => fmtInt(v)), tickDir: [0, -1, 0], title: 'czas klatki sesji (ms)' },
    { kind: 'blocks', id: 'hist-przed', shape: 'box', items: bars(cb, -1, 'blue', 'przed', 'przed') },
    { kind: 'blocks', id: 'hist-po', shape: 'box', items: bars(ca, 1, 'orange', 'po', 'po') },
    {
      kind: 'lines', id: 'klamry',
      series: [
        { key: 'm-przed', points: [[hx(o.mb), base, 0.15], [hx(o.mb), top + 2.1, 0.15]], color: 'blue', width: 2, dashed: true, tags: ['roznica'] },
        { key: 'm-po', points: [[hx(o.ma), base, 0.15], [hx(o.ma), top + 0.7, 0.15]], color: 'orange', width: 2, dashed: true, tags: ['roznica'] },
        { key: 'roznica', points: [[hx(left), top + 0.6, 0.15], [hx(right), top + 0.6, 0.15]], color: 'ink', width: 3, tags: ['roznica'] },
        { key: 'odchylenie', points: [[hx(o.mb), top + 2, 0.15], [hx(o.mb + o.sdPooled), top + 2, 0.15]], color: 'ink', width: 3, tags: ['odchylenie'] },
      ],
    },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  if (pairs.length) {
    actors.push(
      { kind: 'blocks', id: 'rzad-przed', shape: 'sphere', items: dots(o.s.before, ROW_BEFORE, 'blue', 'przed') },
      { kind: 'blocks', id: 'rzad-po', shape: 'sphere', items: dots(o.s.after, ROW_AFTER, 'orange', 'po') },
      { kind: 'lines', id: 'pary', series: pairSeries },
    );
  }
  return { camera: o.camera ?? CAM, actors, caption: o.caption };
}

// ───────────────────────────── słupki 100% i tabela miar ─────────────────────────────

export function rateTable(m: RateMeasures, placement: OverlaySpec['placement'] = 'corner'): OverlaySpec {
  return {
    kind: 'table', id: 'miary', title: 'Pięć liczb o tej samej zmianie', placement, columns: ['wartość'],
    rows: [
      { header: 'różnica ryzyk', cells: [{ text: ppText(m.rd), tag: 'rd' }] },
      { header: 'ryzyko względne', cells: [{ text: fmtFixed(m.rr, 2), tag: 'rr' }] },
      { header: 'kurs przed', cells: [{ text: fmtFixed(m.odds0, 3), tag: 'kurs' }] },
      { header: 'kurs po', cells: [{ text: fmtFixed(m.odds1, 3), tag: 'kurs' }] },
      { header: 'iloraz szans', cells: [{ text: fmtFixed(m.or, 2), tag: 'or', strong: true }] },
    ],
  };
}

/** Dwa słupki 100% (przed / po): dół pomarańczowy = awarie, góra niebieska = bez awarii. */
export function barActors(p0: number, p1: number, x0: number, y0: number, h: number): ActorSpec[] {
  const w = 2.2, gap = 3.6;
  const items = [p0, p1].flatMap((p, k) => {
    const x = x0 + k * gap, hc = Math.max(0.001, p * h), ho = Math.max(0.001, h - p * h), who = k === 0 ? 'przed' : 'po';
    return [
      { key: `${who}-awaria`, pos: [x, y0 + hc / 2, 0] as [number, number, number], size: [w, hc, 0.2] as [number, number, number], color: 'orange' as Color, tags: ['awaria'], info: `${who}: awarie ${fmtPct(p, 1)}` },
      { key: `${who}-ok`, pos: [x, y0 + hc + ho / 2, 0] as [number, number, number], size: [w, ho, 0.2] as [number, number, number], color: 'blue' as Color, opacity: 0.55, tags: ['bez'], info: `${who}: bez awarii ${fmtPct(1 - p, 1)}` },
    ];
  });
  return [
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    {
      kind: 'labels', id: 'podpisy-slupkow',
      items: [
        { key: 'przed', pos: [x0, y0 + h + 0.6, 0.2], text: 'przed', color: 'blue' },
        { key: 'po', pos: [x0 + gap, y0 + h + 0.6, 0.2], text: 'po', color: 'orange' },
        { key: 'p-przed', pos: [x0, y0 - 0.6, 0.2], text: `${fmtPct(p0, 1)} awarii`, color: 'orange', tags: ['awaria'] },
        { key: 'p-po', pos: [x0 + gap, y0 - 0.6, 0.2], text: `${fmtPct(p1, 1)} awarii`, color: 'orange', tags: ['awaria'] },
      ],
    },
  ];
}

// ───────────────────────────── iloraz szans kontra ryzyko względne ─────────────────────────────

export const CHART_P_MAX = 0.5;
const CURVE_N = 50;
/** Wykres: oś pozioma = odsetek awarii przed (0…50%), pionowa = 0,6…1,0; dwie linie i znaczniki przy p0. */
export function ratioChart(p0: number, rr: number, box: { x0: number; x1: number; y0: number; y1: number }): ActorSpec[] {
  const Y0 = 0.6, Y1 = 1.0;
  const px = (p: number): number => box.x0 + (p / CHART_P_MAX) * (box.x1 - box.x0);
  const py = (v: number): number => box.y0 + ((Math.min(Y1, Math.max(Y0, v)) - Y0) / (Y1 - Y0)) * (box.y1 - box.y0);
  const orOf = (p: number): number => odds(rr * p) / odds(p);
  const ps = Array.from({ length: CURVE_N }, (_, i) => 0.005 + (i / (CURVE_N - 1)) * (CHART_P_MAX - 0.005));
  return [
    { kind: 'axis', id: 'os-odsetka', from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: axisTicks([0, 50], 5, (v) => `${fmtInt(v)}%`), tickDir: [0, -1, 0], title: 'odsetek awarii przed' },
    { kind: 'axis', id: 'os-ilorazu', from: [box.x0, box.y0, 0], to: [box.x0, box.y1, 0], ticks: axisTicks([Y0, Y1], 4, (v) => fmtFixed(v, 1)), tickDir: [-1, 0, 0], title: 'iloraz' },
    {
      kind: 'lines', id: 'krzywe',
      series: [
        { key: 'rr', points: ps.map((p) => [px(p), py(rr), 0.1]), color: 'blue', width: 3, tags: ['rr'] },
        { key: 'or', points: ps.map((p) => [px(p), py(orOf(p)), 0.1]), color: 'orange', width: 3, tags: ['or'] },
        { key: 'kreska', points: [[px(p0), box.y0, 0.05], [px(p0), box.y1, 0.05]], color: 'muted', width: 1.5, dashed: true },
      ],
    },
    {
      kind: 'blocks', id: 'znaczniki', shape: 'sphere',
      items: [
        { key: 'rr', pos: [px(p0), py(rr), 0.2], size: 0.34, color: 'blue', tags: ['rr'], info: `ryzyko względne ${fmtFixed(rr, 2)}` },
        { key: 'or', pos: [px(p0), py(orOf(p0)), 0.2], size: 0.34, color: 'orange', tags: ['or'], info: `iloraz szans ${fmtFixed(orOf(p0), 2)}` },
      ],
    },
    {
      kind: 'labels', id: 'podpisy-krzywych',
      items: [
        { key: 'rr', pos: [box.x1, py(rr) + 0.55, 0.2], text: 'ryzyko względne', anchor: 'right', color: 'blue', tags: ['rr'] },
        { key: 'or', pos: [box.x1, py(orOf(CHART_P_MAX)) - 0.55, 0.2], text: 'iloraz szans', anchor: 'right', color: 'orange', tags: ['or'] },
      ],
    },
  ];
}
