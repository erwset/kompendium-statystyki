/**
 * Lekcja 13.S3 — sceny płaskie (ortho). Po lewej plan Stacji z góry (prostokąty `zoneBox` w rzucie x–z, „góra” = −z):
 * wypełnienie = minuty, udział albo różnica udziałów; od etapu 6 strzałki przejść przez drzwi. Po prawej panel:
 * tabela (nakładka), wykres różnic z zasięgiem szumu, wodospad bilansu albo krzywe Kaplana–Meiera pobytu na Tarasie.
 * Kolory: `blue` = przed / mniej po, `orange` = po / więcej po, `accent` = wynik etapu, `muted` = nieistotne / odrzucone.
 */
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { DOORS, ZONES, zoneBox, type ZoneId } from '../../world';
import { ARE, GAL, HOL, STAGES, TAR, TUN, WAR, Z, type Dwell, type Flows, halfWidths } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 24, viewHeight: (24 * 631) / 684 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 18, viewHeight: (18 * 450) / 667 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 18, viewHeight: (18 * 470) / 624 };

export const NAMES = ZONES.map((z) => z.name);
export const STAGE_NAMES = ['mapa minut', 'ruch testowy', 'udział czasu gry', 'test różnicy', 'bilans stref', 'przepływy', 'czas pobytu', 'odpowiedź'];
export const pct1 = (v: number): string => `${fmtFixed(v, 1)}%`;
export const pts = (v: number): string => fmtSigned(v, 1);
export const sec1 = (v: number): string => `${fmtFixed(v, 1)} s`;

// ───────────── plan Stacji ─────────────
export interface Frame { x0: number; y0: number; s: number }
export const PLAN_MAIN: Frame = { x0: -6, y0: 1.6, s: 0.55 };
export const PLAN_SMALL: Frame = { x0: -3.6, y0: 0.3, s: 0.5 };
const at = (f: Frame, x: number, z: number, d = 0): Vec3 => [f.x0 + x * f.s, f.y0 - z * f.s, d];
const centerOf = (z: number): [number, number] => { const b = zoneBox(Z[z]); return [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2]; };

export type MapMode = 'pusty' | 'minuty' | 'udzial' | 'roznica';
export interface PlanLook {
  mode: MapMode;
  values: number[];                 // minuty „po”, udział „po” albo różnica (pkt)
  texts: string[];                  // podpis wartości w każdej strefie
  scaleMax: number;                 // wartość odpowiadająca pełnej jasności
  sig?: boolean[] | null;           // tylko różnica: istotne po poprawce Holma
  tester?: string | null;           // podpis sesji testera na Tarasie (odrzuconej)
  flows?: { before: Flows; after: Flows } | null;
  corridor?: boolean;               // przejście Galeria–Taras „w projekcie”
  accent?: number[];                // strefy obramowane w kolorze akcentu
}

function zoneFill(look: PlanLook, z: number): { color: Color; opacity: number } {
  const v = look.values[z] ?? 0;
  if (look.mode === 'pusty') return { color: 'floor', opacity: 0.5 };
  if (look.mode !== 'roznica') return { color: 'blue', opacity: 0.12 + 0.75 * Math.min(1, v / look.scaleMax) };
  if (look.sig && !look.sig[z]) return { color: 'muted', opacity: 0.3 };
  if (v === 0) return { color: 'muted', opacity: 0.2 };
  return { color: v > 0 ? 'orange' : 'blue', opacity: 0.2 + 0.7 * Math.min(1, Math.abs(v) / look.scaleMax) };
}

/** Szerokość strzałki (piksele) z liczby przejść na godzinę gry. */
export const arrowWidth = (perHour: number): number => Math.min(12, 1 + perHour / 2.5);
function arrow(key: string, pts3: Vec3[], width: number, color: Color, dashed = false): LineSeries {
  const n = pts3.length, a = pts3[n - 2], b = pts3[n - 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, h = 0.32;
  const w1: Vec3 = [b[0] - h * ux - h * 0.6 * uy, b[1] - h * uy + h * 0.6 * ux, b[2]];
  const w2: Vec3 = [b[0] - h * ux + h * 0.6 * uy, b[1] - h * uy - h * 0.6 * ux, b[2]];
  return { key, points: [...pts3, w1, b, w2], color, width, dashed, tags: ['przejscia'] };
}
const flowColor = (before: number, after: number): Color => (after - before >= 0.5 ? 'orange' : before - after >= 0.5 ? 'blue' : 'muted');

export function planActors(look: PlanLook, f: Frame = PLAN_MAIN): ActorSpec[] {
  const planes: ActorSpec[] = Z.map((id, z) => {
    const b = zoneBox(id), fill = zoneFill(look, z), [cx, cz] = centerOf(z);
    return { kind: 'plane', id: `strefa-${id}`, center: at(f, cx, cz, -0.2), size: [(b.max[0] - b.min[0]) * f.s, (b.max[2] - b.min[2]) * f.s], normal: 'z', color: fill.color, opacity: fill.opacity, outline: true, tags: [id] };
  });
  const labels: LabelItem[] = [];
  Z.forEach((id, z) => {
    const [cx, cz] = centerOf(z), p = at(f, cx, cz, 0.3);
    labels.push({ key: `n-${id}`, pos: [p[0], p[1] + 0.38, 0.3], text: NAMES[z], style: 'title', keepLit: true, tags: [id] });
    if (look.texts[z]) labels.push({ key: `v-${id}`, pos: [p[0], p[1] - 0.38, 0.3], text: look.texts[z], style: look.mode === 'roznica' ? 'value' : 'normal', tags: [id] });
  });
  const actors: ActorSpec[] = [...planes];
  const lines: LineSeries[] = [];
  if (look.flows) {
    const { before, after } = look.flows;
    for (const d of DOORS) {
      const [a, b] = d.zones.map((id) => Z.indexOf(id as ZoneId));
      const ax = d.axis, sgn = Math.sign(centerOf(b)[ax === 0 ? 0 : 1] - centerOf(a)[ax === 0 ? 0 : 1]);
      for (const [from, to, side] of [[a, b, 1], [b, a, -1]] as const) {
        const dir = from === a ? sgn : -sgn, off = 0.55 * side;
        const c = [d.center[0], d.center[2]];
        const p0 = ax === 0 ? at(f, c[0] - 1.3 * dir, c[1] + off, 0.1) : at(f, c[0] + off, c[1] - 1.3 * dir, 0.1);
        const p1 = ax === 0 ? at(f, c[0] + 1.3 * dir, c[1] + off, 0.1) : at(f, c[0] + off, c[1] + 1.3 * dir, 0.1);
        const rB = before.counts[from][to] / before.hours, rA = after.counts[from][to] / after.hours;
        lines.push(arrow(`p-${Z[from]}-${Z[to]}`, [p0, p1], arrowWidth(rA), flowColor(rB, rA)));
      }
    }
    if (look.corridor) {
      const rGT = after.counts[GAL][TAR] / after.hours, rTG = after.counts[TAR][GAL] / after.hours;
      const y1 = 10.7, y2 = 11.5;
      lines.push(arrow('p-galeria-taras', [at(f, -7.5, 9.6, 0.1), at(f, -7.5, y1, 0.1), at(f, 7.5, y1, 0.1), at(f, 7.5, 9.6, 0.1)], arrowWidth(rGT), rGT >= 0.5 ? 'orange' : 'muted', true));
      lines.push(arrow('p-taras-galeria', [at(f, 6.5, 9.6, 0.1), at(f, 6.5, y2, 0.1), at(f, -6.5, y2, 0.1), at(f, -6.5, 9.6, 0.1)], arrowWidth(rTG), rTG >= 0.5 ? 'orange' : 'muted', true));
    }
  } else if (look.corridor) {
    lines.push({ key: 'projekt', points: [at(f, -7, 9.6, 0.1), at(f, -7, 11, 0.1), at(f, 7, 11, 0.1), at(f, 7, 9.6, 0.1)], color: 'muted', width: 2, dashed: true, tags: ['przejscia'] });
  }
  if (lines.length) actors.push({ kind: 'lines', id: 'przejscia', series: lines });
  if (look.tester) {
    const p = at(f, 8.6, 1.4, 0.2);
    actors.push({ kind: 'blocks', id: 'tester', shape: 'box', items: [{ key: 't', pos: p, size: [0.5, 0.5, 0.1], color: 'muted', tags: ['tester'], info: 'sesja z listy kont testowych' }] });
    labels.push({ key: 'tester', pos: [p[0] - 0.4, p[1], 0.3], text: look.tester, style: 'muted', anchor: 'right', tags: ['tester'] });
  }
  if (look.accent?.length) {
    actors.push({ kind: 'lines', id: 'akcent', series: look.accent.map((z) => {
      const b = zoneBox(Z[z]), q = [at(f, b.min[0], b.min[2], 0.15), at(f, b.max[0], b.min[2], 0.15), at(f, b.max[0], b.max[2], 0.15), at(f, b.min[0], b.max[2], 0.15)];
      return { key: `a-${Z[z]}`, points: [...q, q[0]], color: 'accent' as Color, width: 3, tags: [Z[z]] };
    }) });
  }
  actors.push({ kind: 'labels', id: 'plan-podpisy', items: labels });
  return actors;
}

// ───────────── panel: różnice z zasięgiem szumu i wodospad ─────────────
export interface ChartBox { xL: number; xR: number; yTop: number; dy: number; nameX: number; valueX: number; lo: number; hi: number }
export const CHART_MAIN: ChartBox = { xL: 3.2, xR: 8.6, yTop: 5.6, dy: 1.45, nameX: 2.8, valueX: 11.8, lo: -6, hi: 8 };
export const CHART_TRAP: ChartBox = { xL: -3.5, xR: 4.5, yTop: 3.6, dy: 1.15, nameX: -3.9, valueX: 8.8, lo: -8, hi: 8 };
const xOf = (c: ChartBox, v: number): number => c.xL + ((Math.max(c.lo, Math.min(c.hi, v)) - c.lo) / (c.hi - c.lo)) * (c.xR - c.xL);
const FOREST_ORDER = [HOL, GAL, WAR, TAR, TUN, ARE];
const FALL_ORDER = [GAL, WAR, ARE, TUN, HOL, TAR];

export interface ForestLook {
  d: number[];              // pokazane różnice (pkt)
  diffs?: readonly number[] | null;  // różnice z tasowań (do zasięgu szumu)
  k: number;                // ile tasowań pokazać
  showCi: number;           // 0…1 — przedziały
  sig?: boolean[] | null;
  counter?: string;
  title: string;
}
function chartAxis(c: ChartBox, title: string, yBottom: number): ActorSpec[] {
  return [
    { kind: 'axis', id: 'os-roznic', from: [c.xL, yBottom, 0], to: [c.xR, yBottom, 0], ticks: axisTicks([c.lo, c.hi], 4, (v) => fmtSigned(v, 0)), title },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[xOf(c, 0), yBottom, 0], [xOf(c, 0), c.yTop + 0.6, 0]], color: 'grid', width: 1 }] },
  ];
}
export function forestActors(look: ForestLook, c: ChartBox = CHART_MAIN): ActorSpec[] {
  const half = look.diffs ? halfWidths(look.diffs, look.k) : null;
  const yB = c.yTop - 6 * c.dy + 0.3;
  const bars: BlockItem[] = [], band: LineSeries[] = [], ci: LineSeries[] = [], labels: LabelItem[] = [];
  FOREST_ORDER.forEach((z, r) => {
    const y = c.yTop - r * c.dy, v = look.d[z], x0 = xOf(c, 0), x1 = xOf(c, v);
    const color: Color = look.sig && !look.sig[z] ? 'muted' : v >= 0 ? 'orange' : 'blue';
    bars.push({ key: Z[z], pos: [(x0 + x1) / 2, y, 0], size: [Math.max(0.02, Math.abs(x1 - x0)), 0.42, 0.1], color, tags: [Z[z]], info: `${NAMES[z]}: ${pts(v)} punktu procentowego` });
    labels.push({ key: `n-${Z[z]}`, pos: [c.nameX, y, 0], text: NAMES[z], anchor: 'right', tags: [Z[z]] });
    if (half) {
      const h = half[z];
      band.push({ key: Z[z], points: [[xOf(c, -h), y - 0.36, 0.05], [xOf(c, h), y - 0.36, 0.05]], color: 'muted', width: 5, opacity: 0.8, tags: ['szum'] });
      ci.push({ key: Z[z], points: [[xOf(c, v - h), y, 0.2], [xOf(c, v + h), y, 0.2]], color: 'accent', width: 2, opacity: look.showCi, tags: ['przedzial'] });
      labels.push({ key: `v-${Z[z]}`, pos: [c.valueX, y, 0], text: look.showCi > 0.5 ? `${pts(v)} ± ${fmtFixed(h, 1)}` : pts(v), style: 'value', anchor: 'right', tags: [Z[z]] });
    } else labels.push({ key: `v-${Z[z]}`, pos: [c.valueX, y, 0], text: pts(v), style: 'value', anchor: 'right', tags: [Z[z]] });
  });
  labels.push({ key: 'tytul', pos: [(c.xL + c.valueX) / 2, c.yTop + 1.1, 0], text: look.title, style: 'title', keepLit: true });
  if (look.counter) labels.push({ key: 'licznik', pos: [(c.xL + c.valueX) / 2, yB - 2.7, 0], text: look.counter, style: 'muted', keepLit: true });
  const actors: ActorSpec[] = [...chartAxis(c, 'zmiana udziału (punkty procentowe)', yB), { kind: 'blocks', id: 'slupki', shape: 'box', items: bars }];
  if (half) actors.push({ kind: 'lines', id: 'szum', series: band }, { kind: 'lines', id: 'przedzialy', series: ci });
  actors.push({ kind: 'labels', id: 'panel-podpisy', items: labels });
  return actors;
}
/** Wodospad: przyrost Tarasu złożony ze zmian pozostałych stref (strata strefy = dodatni wkład). */
export function waterfallActors(d: number[], c: ChartBox = CHART_MAIN): ActorSpec[] {
  const yB = c.yTop - 6 * c.dy + 0.3, bars: BlockItem[] = [], labels: LabelItem[] = [], links: LineSeries[] = [];
  let cum = 0;
  FALL_ORDER.forEach((z, r) => {
    const y = c.yTop - r * c.dy;
    const [a, b] = z === TAR ? [0, d[TAR]] : [cum, cum - d[z]];
    const x0 = xOf(c, a), x1 = xOf(c, b);
    bars.push({ key: Z[z], pos: [(x0 + x1) / 2, y, 0], size: [Math.max(0.02, Math.abs(x1 - x0)), 0.42, 0.1], color: z === TAR ? 'accent' : d[z] > 0 ? 'orange' : d[z] < 0 ? 'blue' : 'muted', tags: [Z[z]] });
    labels.push({ key: `n-${Z[z]}`, pos: [c.nameX, y, 0], text: NAMES[z], anchor: 'right', tags: [Z[z]] });
    labels.push({ key: `v-${Z[z]}`, pos: [c.valueX, y, 0], text: z === TAR ? `= ${pts(d[TAR])}` : pts(-d[z]), style: 'value', anchor: 'right', color: z === TAR ? 'accent' : undefined, tags: [Z[z]] });
    if (z !== TAR) { links.push({ key: Z[z], points: [[x1, y, 0], [x1, y - c.dy, 0]], color: 'grid', width: 1, dashed: true }); cum -= d[z]; }
  });
  labels.push({ key: 'tytul', pos: [(c.xL + c.valueX) / 2, c.yTop + 1.1, 0], text: 'wkład do przyrostu Tarasu', style: 'title', keepLit: true });
  return [...chartAxis(c, 'zmiana udziału (punkty procentowe)', yB), { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'szum', series: links }, { kind: 'labels', id: 'panel-podpisy', items: labels }];
}

// ───────────── panel: Kaplan–Meier ─────────────
export const KM_MAX_S = 150;
export function kmActors(B: Dwell, A: Dwell): ActorSpec[] {
  const xL = 2.2, xR = 11.2, yb = -3.4, yt = 5.2;
  const X = (t: number): number => xL + (Math.min(t, KM_MAX_S) / KM_MAX_S) * (xR - xL), Y = (s: number): number => yb + s * (yt - yb);
  const curve = (w: Dwell): Vec3[] => {
    const out: Vec3[] = [[X(0), Y(1), 0]];
    let prev = 1;
    for (const [t, s] of w.curve) { if (t > KM_MAX_S) break; out.push([X(t), Y(prev), 0], [X(t), Y(s), 0]); prev = s; }
    out.push([X(KM_MAX_S), Y(prev), 0]);
    return out;
  };
  const ticks: BlockItem[] = [];
  for (const [w, tag, color] of [[B, 'przed', 'blue'], [A, 'po', 'orange']] as const) {
    w.cens.forEach(([t, s], i) => { if (t <= KM_MAX_S) ticks.push({ key: `${tag}${i}`, pos: [X(t), Y(s), 0.1], size: [0.05, 0.32, 0.05], color, tags: [tag] }); });
  }
  const med = (w: Dwell, key: string, color: Color, dy: number): LabelItem => ({ key, pos: [X(w.km) + 0.15, Y(0.5) + dy, 0.2], text: `mediana ${sec1(w.km)}`, style: 'value', color, anchor: 'left', tags: [key] });
  return [
    { kind: 'axis', id: 'km-x', from: [xL, yb, 0], to: [xR, yb, 0], ticks: axisTicks([0, KM_MAX_S], 5, fmtInt), title: 'czas wizyty na Tarasie [s]' },
    { kind: 'axis', id: 'km-y', from: [xL, yb, 0], to: [xL, yt, 0], ticks: axisTicks([0, 1], 4, (v) => fmtFixed(v, 2)), tickDir: [-1, 0, 0] },
    { kind: 'lines', id: 'km', series: [
      { key: 'przed', points: curve(B), color: 'blue', width: 2.5, tags: ['przed'] },
      { key: 'po', points: curve(A), color: 'orange', width: 2.5, tags: ['po'] },
      { key: 'pol', points: [[xL, Y(0.5), 0.1], [xR, Y(0.5), 0.1]], color: 'accent', width: 1.5, dashed: true, tags: ['mediana'] },
    ] },
    { kind: 'blocks', id: 'km-urwane', shape: 'box', items: ticks },
    { kind: 'labels', id: 'panel-podpisy', items: [
      { key: 'tytul', pos: [(xL + xR) / 2, yt + 0.9, 0], text: 'jaka część wizyt jeszcze trwa', style: 'title', keepLit: true },
      med(B, 'przed', 'blue', -0.55), med(A, 'po', 'orange', 0.55),
      { key: 'leg', pos: [xR, yt - 0.4, 0], text: 'kreska = wizyta urwana końcem sesji', style: 'muted', anchor: 'right' },
    ] },
  ];
}

// ───────────── pasek etapów i legenda ─────────────
export function stageBar(stage: number): ActorSpec[] {
  const items: BlockItem[] = STAGES.map((_, i) => ({ key: `e${i + 1}`, pos: [-11.2 + i * 0.75, 9.9, 0], size: [0.55, 0.3, 0.1], color: (i + 1 === stage ? 'accent' : i + 1 < stage ? 'blueSoft' : 'grid') as Color }));
  const text = stage >= 1 ? `etap ${stage} z ${STAGES.length}: ${STAGE_NAMES[stage - 1]}` : 'Stacja z góry: sześć stref';
  return [{ kind: 'blocks', id: 'etapy', shape: 'box', items }, { kind: 'labels', id: 'etap-tytul', items: [{ key: 't', pos: [-11.5, 8.95, 0], text, style: 'title', anchor: 'left', keepLit: true }] }];
}
export const legend = (text: string, y = -5.3, x = -11.5): ActorSpec => ({ kind: 'labels', id: 'legenda', items: [{ key: 'l', pos: [x, y, 0], text, style: 'muted', anchor: 'left', keepLit: true }] });

export const table = (id: string, title: string, columns: string[], rows: Array<[string, ...string[]]>, strong: number[] = []): OverlaySpec => ({
  kind: 'table', id, title, columns, placement: 'corner',
  rows: rows.map(([header, ...cells], i) => ({ header, cells: cells.map((text) => ({ text, strong: strong.includes(i) })) })),
});

export function scene(actors: ActorSpec[], caption: string, overlays: OverlaySpec[] = [], camera: CameraSpec = CAM): SceneSpec {
  return { camera, actors, overlays, caption };
}
