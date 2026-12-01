/**
 * Lekcja 9.9 — scena płaska (ortho). Wykres główny: oś x długość sesji, oś y przycięcia w sesji; kulka = sesja
 * (build 1.4 niebieski, build 1.5 pomarańczowy — przed/po, wyjątek części 9, legenda przy scenie).
 * Lewy panel (x < −4,9): słupki „na sesję” i „na minutę” albo przedział iloraz temp. Model: promienie przerywane.
 * Oś pionowa ≥ 95 px od lewej krawędzi (x0 = −3,4 przy 31 px na jednostkę).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec } from '../../engine/types';
import { BUILD_A_NAME, BUILD_B_NAME, LEVEL, MEDIAN_B, type Sessions, capOf } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };
export const X0 = -3.4, X1 = 10.2;
/** Układ pionowy wykresu: dół osi x, góra osi y, najniższa wartość y (poniżej zera tylko w kroku z prostą). */
export interface Lay { yb: number; yt: number; ymin: number }
export const FULL: Lay = { yb: -5.2, yt: 4.6, ymin: -3 };
export const COMPACT: Lay = { yb: -3, yt: 5, ymin: 0 };
export const MAX_SHOWN = 200;
/** Poziom przedziałów jako napis („95%”). */
export const LEVEL_PCT = fmtPct(LEVEL);
const BALL = 0.24;
const buildColor = (b: number): Color => (b === 0 ? 'blue' : 'orange');
const buildTag = (b: number): string => (b === 0 ? 'build-a' : 'build-b');

export const yMaxOf = (d: Sessions | null): number => {
  let m = 0;
  if (d) for (const c of d.cuts) if (c > m) m = c;
  return Math.max(15, Math.ceil(m / 5) * 5);
};

export interface Curve { key: string; f: (minutes: number) => number; label: string }

/** Odcinek prostej y = f(x) obcięty do wykresu: [x1, y1, x2, y2]; zawsze dwa punkty. */
function span(f: (x: number) => number, cap: number, lo: number, hi: number): [number, number, number, number] {
  const y0 = f(0), y1 = f(cap), slope = (y1 - y0) / cap;
  let xa = 0, xb = cap;
  if (Math.abs(slope) > 1e-12) {
    const p = (lo - y0) / slope, q = (hi - y0) / slope;
    xa = Math.max(0, Math.min(p, q)); xb = Math.min(cap, Math.max(p, q));
  }
  if (xb < xa) xb = xa;
  const cl = (y: number): number => Math.min(hi, Math.max(lo, y));
  return [xa, cl(f(xa)), xb, cl(f(xb))];
}

export interface MainOpts {
  lay: Lay; data: Sessions | null; cap?: number; grow?: number;
  rays?: { curves: Curve[]; p: number }; lines?: Curve[]; panel?: ActorSpec[];
  caption: string; overlays?: OverlaySpec[]; negBand?: boolean;
}

export function mainScene(o: MainOpts): SceneSpec {
  const { lay, data } = o;
  const cap = data?.cap ?? o.cap ?? capOf(MEDIAN_B), ymax = yMaxOf(data), g = o.grow ?? 1;
  const xOf = (m: number): number => X0 + (m / cap) * (X1 - X0);
  const yOf = (c: number): number => lay.yb + ((c - lay.ymin) / (ymax - lay.ymin)) * (lay.yt - lay.yb);
  const yStep = ymax <= 20 ? 5 : ymax <= 50 ? 10 : 20, xStep = cap <= 60 ? 15 : 30;
  const yTicks = Array.from({ length: Math.floor(ymax / yStep) + 1 }, (_, i) => i * yStep);
  const xTicks = Array.from({ length: Math.floor(cap / xStep) + 1 }, (_, i) => i * xStep);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [X0, lay.yb, 0], to: [X1, lay.yb, 0], ticks: xTicks.map((m) => ({ t: m / cap, label: fmtInt(m) })), title: 'długość sesji (min)' },
    { kind: 'axis', id: 'os-y', from: [X0, lay.yb, 0], to: [X0, lay.yt, 0], ticks: yTicks.map((c) => ({ t: (c - lay.ymin) / (ymax - lay.ymin), label: fmtInt(c) })), tickDir: [-1, 0, 0], title: 'przycięcia w sesji' },
  ];
  if (lay.ymin < 0) actors.push({ kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[X0, yOf(0), 0], [X1, yOf(0), 0]], color: 'ink', width: 1.5, opacity: 0.6 }] });
  const labels: LabelItem[] = [];
  if (data) {
    const items: BlockItem[] = [];
    for (let b = 0; b < 2; b++) {
      const from = b * data.n;
      for (let i = 0; i < Math.min(data.n, MAX_SHOWN); i++) {
        const j = from + i, c = data.cuts[j], m = data.minutes[j];
        items.push({
          key: `${b === 0 ? 'a' : 'b'}${i}`, pos: [xOf(m), yOf(c + data.jy[j]) + (1 - g) * 4, 0] as [number, number, number], size: BALL, color: buildColor(b), opacity: 0.7 * g,
          tags: [buildTag(b)], info: `build ${b === 0 ? BUILD_A_NAME : BUILD_B_NAME}: ${fmtFixed(m, 1)} min, przycięć ${fmtInt(c)}`,
        });
      }
    }
    actors.push({ kind: 'blocks', id: 'sesje', shape: 'sphere', items });
    labels.push(
      { key: 'leg-b', pos: [X1, lay.yt + 0.55, 0], text: `build ${BUILD_B_NAME}`, style: 'normal', color: 'orange', anchor: 'right', tags: ['build-b'] },
      { key: 'leg-a', pos: [X1 - 2.7, lay.yt + 0.55, 0], text: `build ${BUILD_A_NAME}`, style: 'normal', color: 'blue', anchor: 'right', tags: ['build-a'] },
    );
  }
  if (o.rays || o.lines) {
    const seg = (c: Curve, p: number): { pts: [number, number, number][]; end: [number, number] } => {
      const [xa, ya, xb, yb] = span(c.f, cap, lay.ymin, ymax);
      const xe = xa + (xb - xa) * p, ye = ya + (yb - ya) * p;
      return { pts: [[xOf(xa), yOf(ya), 0.1], [xOf(xe), yOf(ye), 0.1]], end: [xOf(xe), yOf(ye)] };
    };
    if (o.rays) {
      const segs = o.rays.curves.map((c) => ({ c, ...seg(c, o.rays!.p) }));
      actors.push({ kind: 'lines', id: 'promienie', series: segs.map((s) => ({ key: s.c.key, points: s.pts, color: s.c.key === 'a' ? 'blue' : 'orange', width: 3, dashed: true, tags: [s.c.key === 'a' ? 'build-a' : 'build-b'] })) });
      const top = Math.max(...segs.map((s) => s.end[1]));
      for (const s of segs) labels.push({ key: `r${s.c.key}`, pos: [s.end[0], s.end[1] + (s.end[1] >= top - 1e-9 ? 0.55 : -0.55), 0.1], text: s.c.label, style: 'normal', color: s.c.key === 'a' ? 'blue' : 'orange', anchor: 'right', opacity: Math.min(1, Math.max(0, (o.rays.p - 0.7) / 0.3)), tags: [s.c.key === 'a' ? 'build-a' : 'build-b'] });
    }
    if (o.lines) actors.push({ kind: 'lines', id: 'proste', series: o.lines.map((c) => ({ key: c.key, points: seg(c, 1).pts, color: 'neutral' as Color, width: 3 })) });
  }
  if (o.negBand) labels.push({ key: 'ujemne', pos: [X1, yOf(-1.5), 0], text: 'poniżej zera: niemożliwe', style: 'muted', anchor: 'right' });
  if (o.panel) actors.push(...o.panel);
  if (labels.length) actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────── lewy panel: słupki ─────────────

const BAR_X = -10.2, BAR_MAX = 4.8, BAR_H = 0.5, TITLE_X = -7.5;
export interface BarRow { key: string; y: number; value: number; max: number; build: 0 | 1; text: string }

/** Słupki poziome: podpis „build X: wartość” stoi nad każdym słupkiem. */
export function barsPanel(id: string, title: string, titleY: number, rows: BarRow[], g = 1): ActorSpec[] {
  const lens = rows.map((r) => Math.max(0.001, (r.value / r.max) * BAR_MAX * g));
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items: rows.map((r, i) => ({ key: r.key, pos: [BAR_X + lens[i] / 2, r.y, 0], size: [lens[i], BAR_H, 0.2], color: buildColor(r.build), tags: [buildTag(r.build)] })) },
    { kind: 'labels', id: `${id}-podpisy`, items: [
      { key: 'tytul', pos: [TITLE_X, titleY, 0], text: title, style: 'title', keepLit: true, opacity: g },
      ...rows.map((r) => ({ key: `v-${r.key}`, pos: [BAR_X, r.y + 0.55, 0] as [number, number, number], text: `build ${r.build === 0 ? BUILD_A_NAME : BUILD_B_NAME}: ${r.text}`, style: 'normal' as const, color: buildColor(r.build), anchor: 'left' as const, opacity: g, tags: [buildTag(r.build)] })),
    ] },
  ];
}

// ───────────── lewy panel / pas: przedziały ilorazu ─────────────

export interface CiRow { key: string; label: string; est: number; lo: number; hi: number; color: Color; text: string }
export interface CiGeo { x0: number; x1: number; dom: [number, number]; ticks: number[]; yTop: number; labelX: number; titleX: number; title: string; marks?: Array<{ key: string; value: number; label: string }> }
export const CI_NARROW: Omit<CiGeo, 'title' | 'marks'> = { x0: -9.7, x1: -5.3, dom: [0.5, 1.5], ticks: [0.5, 1, 1.5], yTop: 4.3, labelX: -10.2, titleX: -7.5 };

export function ciPanel(rows: CiRow[], geo: CiGeo): ActorSpec[] {
  const { x0, x1, dom } = geo, gap = 1.9;
  const xr = (r: number): number => x0 + ((Math.min(dom[1], Math.max(dom[0], r)) - dom[0]) / (dom[1] - dom[0])) * (x1 - x0);
  const rowY = (i: number): number => geo.yTop - 1.3 - i * gap;
  const axisY = rowY(rows.length - 1) - 1.05;
  const top = geo.yTop - 0.75;
  const vlines = [{ key: 'bez-zmian', value: 1 }, ...(geo.marks ?? [])];
  return [
    { kind: 'axis', id: 'ci-os', from: [x0, axisY, 0], to: [x1, axisY, 0], ticks: geo.ticks.map((v) => ({ t: (v - dom[0]) / (dom[1] - dom[0]), label: fmtNum(v, 2) })) },
    { kind: 'lines', id: 'ci-linie', series: vlines.map((v, i) => ({ key: v.key, points: [[xr(v.value), axisY, 0], [xr(v.value), top, 0]] as [number, number, number][], color: 'ink' as Color, width: 1.5, opacity: i === 0 ? 0.6 : 1, dashed: i > 0 })) },
    { kind: 'blocks', id: 'ci-pasy', shape: 'box', items: rows.map((r, i) => ({ key: `p-${r.key}`, pos: [(xr(r.lo) + xr(r.hi)) / 2, rowY(i), 0] as [number, number, number], size: [Math.max(0.05, xr(r.hi) - xr(r.lo)), 0.3, 0.2] as [number, number, number], color: r.color, opacity: 0.5 })) },
    { kind: 'blocks', id: 'ci-punkty', shape: 'sphere', items: rows.map((r, i) => ({ key: `e-${r.key}`, pos: [xr(r.est), rowY(i), 0.2] as [number, number, number], size: 0.4, color: r.color })) },
    { kind: 'labels', id: 'ci-podpisy', items: [
      { key: 'tytul', pos: [geo.titleX, geo.yTop, 0], text: geo.title, style: 'title', keepLit: true },
      { key: 'zero-zmian', pos: [xr(1), axisY - 1.5, 0], text: 'bez zmian', style: 'muted' },
      ...(geo.marks ?? []).map((m) => ({ key: `m-${m.key}`, pos: [xr(m.value), axisY - 1.5, 0] as [number, number, number], text: m.label, style: 'muted' as const })),
      ...rows.flatMap((r, i) => [
        { key: `l-${r.key}`, pos: [geo.labelX, rowY(i) + 0.62, 0] as [number, number, number], text: r.label, style: 'muted' as const, anchor: 'left' as const },
        { key: `t-${r.key}`, pos: [geo.labelX, rowY(i) - 0.6, 0] as [number, number, number], text: r.text, style: 'normal' as const, color: r.color, anchor: 'left' as const },
      ]),
    ] },
  ];
}

/** Tabela rodziny modeli (krok 6): jedna część liniowa, różne funkcje łączące i rozkłady. */
export function familyTable(): OverlaySpec {
  return {
    kind: 'table', id: 'rodzina', placement: 'bottom', title: 'Jedna rodzina: część liniowa + funkcja łącząca + rozkład wyniku',
    columns: ['rozkład wyniku', 'funkcja łącząca', 'współczynnik czytamy jako', 'więcej w'],
    rows: [
      { header: 'czas klatki (ms)', cells: [{ text: 'normalny' }, { text: 'bez zmian' }, { text: 'ms na jednostkę kolumny' }, { text: 'lekcji 9.1' }] },
      { header: 'powrót: tak / nie', cells: [{ text: 'tak / nie' }, { text: 'logarytm kursu' }, { text: 'e^współczynnik = iloraz szans' }, { text: 'lekcji 9.8' }] },
      { header: 'przycięcia: zliczenie', cells: [{ text: 'Poissona', strong: true }, { text: 'logarytm', strong: true }, { text: 'e^współczynnik = iloraz temp', strong: true }, { text: 'lekcji 9.9', strong: true }] },
    ],
  };
}
