/**
 * Lekcja 7.6 — budowa scen. Jedna funkcja `mainScene` dla kroków, piaskownicy i zadania 2: zawsze ten sam
 * zestaw aktorów (puste listy, gdy czegoś nie ma), więc przejścia nie migają.
 *
 * Górny pas: oś różnicy (−5 … +1,5 ms), pomarańczowy przedział z kropką wyniku, przerywana `ink` na zerze,
 * przerywane `neutral` na ±0,5 (próg ważności), niebieski dzwon błędu wokół sprawdzanej wartości h.
 * Dolny pas: krzywa wartości p nad tą samą osią (szara pod progiem, pomarańczowa nad nim), linia `accent`
 * na progu, znacznik h z odczytem p(h).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { BEFORE_MEAN, CURVE_N, H_MAX, H_MIN, MATERIAL, PER_GROUP, P_PLOT_MAX, type Pair, SIM_WINDOW, type SimState, groupIntervals, inWindow, isConflict, pOf, zExact } from './model';

const ortho = (viewHeight: number, cy = 0): CameraSpec => ({ mode: 'ortho', position: [0, cy, 20], target: [0, cy, 0], viewHeight, viewWidth: 22 });
export const CAM_STEPS = ortho(20.3);
export const CAM_TASK = ortho(16.6, -3.6);
export const CAM_TRAP = ortho(14.9);

const X0 = -7.3;
const X1 = 9.6;
const AXIS_Y = 3.2;
const ROW_Y = 6.3;
const BELL_H = 2.2;
const P0_Y = -7.5;
const P1_Y = 0.4;
const BELL_N = 61;
const ORANGE_N = 100;

const clampH = (h: number): number => Math.max(H_MIN, Math.min(H_MAX, h));
export const xOf = (h: number): number => X0 + ((clampH(h) - H_MIN) / (H_MAX - H_MIN)) * (X1 - X0);
const yP = (p: number): number => P0_Y + Math.max(0, Math.min(1, p)) * (P1_Y - P0_Y);
const msTicks = axisTicks([H_MIN, H_MAX], 7, (v) => fmtNum(v));
export const ms2 = (v: number): string => fmtSigned(v, 2);
export const range2 = (lo: number, hi: number): string => `${ms2(lo)} … ${ms2(hi)}`;

export interface MainOpts {
  cam: CameraSpec;
  /** Górny pas (oś różnicy i przedział); zadanie 2 pokazuje tylko krzywą. */
  upper: boolean;
  d: number;
  se: number;
  /** Przedział narysowany w górnym pasie (null — bez przedziału). */
  ci: { lo: number; hi: number } | null;
  ciLabel: string;
  dotLabel: string;
  /** Środek dzwonu błędu (null — bez dzwonu). */
  bell: number | null;
  /** Dolny pas z osiami krzywej. */
  lower: boolean;
  /** Krzywa: brak, dwukolorowa (nad progiem pomarańczowa) albo jednolita (zadanie 2). */
  curve: 'none' | 'split' | 'plain';
  /** Krzywa narysowana do tej wartości h (animacja kroku 3). */
  trace?: number;
  /** Znacznik sprawdzanej wartości h. */
  marker: number | null;
  /** Próg istotności (linia `accent`). */
  alpha: number;
  /** Szary pas „za mało, żeby się liczyło” między −0,5 a +0,5 (krok 6). */
  band: boolean;
  caption: string;
}

const emptyLines = (id: string): ActorSpec => ({ kind: 'lines', id, series: [] });

export function mainScene(o: MainOpts): SceneSpec {
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  const dots: BlockItem[] = [];
  const zE = zExact(1 - o.alpha);
  const pAt = (h: number): number => pOf(h, o.d, o.se);
  const significantAt = (h: number): boolean => pAt(h) < o.alpha;

  // ── górny pas
  if (o.upper) {
    actors.push({ kind: 'axis', id: 'os-roznicy', from: [X0, AXIS_Y, 0], to: [X1, AXIS_Y, 0], ticks: msTicks, title: 'różnica: po − przed (ms)' });
    const zx = xOf(0);
    const guides: LineSeries[] = [
      { key: 'zero', points: [[zx, AXIS_Y, 0.1], [zx, 8.6, 0.1]], color: 'ink', dashed: true, width: 2, tags: ['zero'] },
      { key: 'wazn-l', points: [[xOf(-MATERIAL), AXIS_Y, 0.1], [xOf(-MATERIAL), 7.8, 0.1]], color: 'neutral', dashed: true, width: 1.5, tags: ['wazne'] },
      { key: 'wazn-p', points: [[xOf(MATERIAL), AXIS_Y, 0.1], [xOf(MATERIAL), 7.8, 0.1]], color: 'neutral', dashed: true, width: 1.5, tags: ['wazne'] },
    ];
    actors.push({ kind: 'lines', id: 'prowadnice', series: guides });
    labels.push(
      { key: 'brak', pos: [zx, 9.1, 0.1], text: 'brak zmiany', style: 'muted', anchor: 'center', tags: ['zero'] },
      { key: 'prog', pos: [xOf(MATERIAL) + 0.2, 8.1, 0.1], text: 'próg ważności', style: 'muted', anchor: 'left', tags: ['wazne'] },
    );
    actors.push({
      kind: 'plane', id: 'pas-wazn', center: [(xOf(-MATERIAL) + xOf(MATERIAL)) / 2, (AXIS_Y + 7.8) / 2, -0.1],
      size: [xOf(MATERIAL) - xOf(-MATERIAL), 7.8 - AXIS_Y], normal: 'z', color: 'neutral', opacity: o.band ? 0.25 : 0, tags: ['wazne'],
    });
    if (o.ci) {
      actors.push({ kind: 'lines', id: 'przedzial', series: [{ key: 'ci', points: [[xOf(o.ci.lo), ROW_Y, 0.2], [xOf(o.ci.hi), ROW_Y, 0.2]], color: 'orange', width: 6, tags: ['przedzial'] }] });
      const glow = o.bell !== null && significantAt(o.bell);
      dots.push({ key: 'wynik', pos: [xOf(o.d), ROW_Y, 0.3], size: 0.42, color: glow ? 'accent' : 'orange', glow, tags: ['wynik'], info: `wynik: ${fmtNum(o.d, 2)} ms` });
      const cx = Math.max(-5.8, Math.min(5.8, xOf((o.ci.lo + o.ci.hi) / 2)));
      labels.push(
        { key: 'przedzial', pos: [cx, ROW_Y + 0.75, 0.2], text: o.ciLabel, style: 'value', color: 'orange', anchor: 'center', tags: ['przedzial'] },
        { key: 'wynik', pos: [Math.max(-8, Math.min(8, xOf(o.d))), ROW_Y - 0.7, 0.2], text: o.dotLabel, style: 'value', color: glow ? 'accent' : 'orange', anchor: 'center', tags: ['wynik'] },
      );
    } else actors.push(emptyLines('przedzial'));
    if (o.bell !== null) {
      const c = o.bell;
      const pts: Vec3[] = Array.from({ length: BELL_N }, (_, i) => {
        const h = c - 4 * o.se + (8 * o.se * i) / (BELL_N - 1);
        const hc = clampH(h);
        return [xOf(hc), AXIS_Y + BELL_H * Math.exp(-0.5 * ((hc - c) / o.se) ** 2), 0.05];
      });
      const lim = (h: number): Vec3[] => [[xOf(h), AXIS_Y, 0.15], [xOf(h), AXIS_Y + 1.2, 0.15]];
      actors.push({ kind: 'lines', id: 'dzwon', series: [
        { key: 'dzwon', points: pts, color: 'blue', width: 2.5, tags: ['dzwon'] },
        { key: 'gr-l', points: lim(c - zE * o.se), color: 'ink', dashed: true, width: 1.5, tags: ['dzwon'] },
        { key: 'gr-p', points: lim(c + zE * o.se), color: 'ink', dashed: true, width: 1.5, tags: ['dzwon'] },
      ] });
    } else actors.push(emptyLines('dzwon'));
  }

  // ── dolny pas
  if (o.lower) {
    actors.push(
      { kind: 'axis', id: 'os-h', from: [X0, P0_Y, 0], to: [X1, P0_Y, 0], ticks: msTicks, title: 'sprawdzana wartość h (ms)' },
      { kind: 'axis', id: 'os-p', from: [X0 - 0.5, P0_Y, 0], to: [X0 - 0.5, P1_Y, 0], ticks: axisTicks([0, 1], 2, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'wartość p' },
    );
    actors.push({ kind: 'lines', id: 'prog-p', series: [{ key: 'alfa', points: [[X0, yP(o.alpha), 0.1], [X1, yP(o.alpha), 0.1]], color: 'accent', width: 2, tags: ['alfa'] }] });
    labels.push({ key: 'alfa', pos: [X1, yP(o.alpha) + 0.4, 0.1], text: `próg ${fmtNum(o.alpha, 2)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['alfa'] });
    const trace = o.trace ?? H_MAX;
    const at = (h: number): Vec3 => {
      const hh = Math.min(h, trace);
      return [xOf(hh), yP(pAt(hh)), 0.2];
    };
    const series: LineSeries[] = [];
    if (o.curve !== 'none') {
      series.push({ key: 'krzywa', points: Array.from({ length: CURVE_N }, (_, i) => at(H_MIN + ((H_MAX - H_MIN) * i) / (CURVE_N - 1))), color: o.curve === 'plain' ? 'orange' : 'neutral', width: 2.5, tags: ['krzywa'] });
      if (o.curve === 'split') {
        const lo = clampH(o.d - zE * o.se);
        const hi = clampH(o.d + zE * o.se);
        series.push({ key: 'nad-progiem', points: Array.from({ length: ORANGE_N }, (_, i) => at(lo + ((hi - lo) * i) / (ORANGE_N - 1))).map(([x, y]) => [x, y, 0.25] as Vec3), color: 'orange', width: 4, tags: ['krzywa', 'przedzial'] });
      }
    }
    actors.push({ kind: 'lines', id: 'krzywa', series });
    if (o.marker !== null) {
      const h = o.marker;
      const p = pAt(h);
      actors.push({ kind: 'lines', id: 'znacznik', series: [{ key: 'h', points: [[xOf(h), P0_Y, 0.3], [xOf(h), P1_Y, 0.3]], color: 'ink', width: 2, tags: ['h'] }] });
      dots.push({ key: 'ph', pos: [xOf(h), yP(p), 0.4], size: 0.34, color: p >= o.alpha ? 'orange' : 'neutral', tags: ['h'], info: `p(${fmtNum(h, 1)}) = ${fmtP(p)}` });
      labels.push({ key: 'h-odczyt', pos: [Math.max(-4.8, Math.min(7.6, xOf(h))), P1_Y + 0.3, 0.3], text: `h = ${fmtFixed(h, 1)} · p = ${fmtFixed(p, 3)}`, style: 'value', anchor: 'center', tags: ['h'] });
    } else actors.push(emptyLines('znacznik'));
  }

  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots }, { kind: 'labels', id: 'podpisy', items: labels });
  return { camera: o.cam, actors, caption: o.caption };
}

// ───────────────────────────── pułapka 1: przedziały grup obok przedziału różnicy ─────────────────────────────

const G0 = 16;
const G1 = 24;
const GX0 = -5;
const GX1 = 9.5;
const gx = (ms: number): number => GX0 + ((Math.max(G0, Math.min(G1, ms)) - G0) / (G1 - G0)) * (GX1 - GX0);
const dx = (h: number): number => GX0 + ((clampH(h) - H_MIN) / (H_MAX - H_MIN)) * (GX1 - GX0);

export function groupsScene(diff: number, ci: { lo: number; hi: number }): SceneSpec {
  const g = groupIntervals(diff);
  const after = BEFORE_MEAN + diff;
  const row = (key: string, iv: [number, number], y: number, color: 'blue' | 'orange'): LineSeries => ({ key, points: [[gx(iv[0]), y, 0.2], [gx(iv[1]), y, 0.2]], color, width: 6, tags: [key] });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-ms', from: [GX0, 2, 0], to: [GX1, 2, 0], ticks: axisTicks([G0, G1], 4, (v) => fmtNum(v)), title: 'średni czas klatki (ms)' },
    { kind: 'lines', id: 'grupy', series: [row('przed', g.before, 5, 'blue'), row('po', g.after, 3.7, 'orange')] },
    { kind: 'plane', id: 'wspolne', center: [(gx(g.before[0]) + gx(g.after[1])) / 2, 4.35, -0.1], size: [Math.max(0, gx(g.after[1]) - gx(g.before[0])), 2.2], normal: 'z', color: 'neutral', opacity: g.overlap ? 0.3 : 0, tags: ['wspolne'] },
    { kind: 'axis', id: 'os-roznicy', from: [GX0, -4, 0], to: [GX1, -4, 0], ticks: msTicks, title: 'różnica: po − przed (ms)' },
    { kind: 'lines', id: 'roznica', series: [
      { key: 'ci', points: [[dx(ci.lo), -2, 0.2], [dx(ci.hi), -2, 0.2]], color: 'orange', width: 6, tags: ['przedzial'] },
      { key: 'zero', points: [[dx(0), -4, 0.1], [dx(0), -0.8, 0.1]], color: 'ink', dashed: true, width: 2, tags: ['zero'] },
    ] },
    { kind: 'blocks', id: 'srednie', shape: 'sphere', items: [
      { key: 'przed', pos: [gx(BEFORE_MEAN), 5, 0.3], size: 0.38, color: 'blue', tags: ['przed'] },
      { key: 'po', pos: [gx(after), 3.7, 0.3], size: 0.38, color: 'orange', tags: ['po'] },
      { key: 'd', pos: [dx(diff), -2, 0.3], size: 0.38, color: 'orange', tags: ['przedzial'] },
    ] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'przed', pos: [-10.7, 5, 0.2], text: `przed: ${fmtFixed(g.before[0], 1)} … ${fmtFixed(g.before[1], 1)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['przed'] },
      { key: 'po', pos: [-10.7, 3.7, 0.2], text: `po: ${fmtFixed(g.after[0], 1)} … ${fmtFixed(g.after[1], 1)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['po'] },
      { key: 'ci', pos: [-10.7, -2, 0.2], text: `różnica: ${range2(ci.lo, ci.hi)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['przedzial'] },
      { key: 'zero', pos: [dx(0), -0.4, 0.1], text: 'zero', style: 'muted', anchor: 'center', tags: ['zero'] },
    ] },
  ];
  return { camera: CAM_TRAP, actors, caption: 'U góry przedziały 95% dla średnich grup osobno, na dole 95% przedział dla różnicy.' };
}

// ───────────────────────────── pułapka 2: p z tasowania kontra przedział z bootstrapu ─────────────────────────────

const SX0 = -6.8;
const SX1 = 9.8;
const SY0 = -4.6;
const SY1 = 4.6;
const HI_MIN = -2;
const HI_MAX = 1;
const sx = (p: number): number => SX0 + (Math.max(0, Math.min(P_PLOT_MAX, p)) / P_PLOT_MAX) * (SX1 - SX0);
const sy = (hi: number): number => SY0 + ((Math.max(HI_MIN, Math.min(HI_MAX, hi)) - HI_MIN) / (HI_MAX - HI_MIN)) * (SY1 - SY0);

export function simScene(sim: SimState | null): SceneSpec {
  const items: BlockItem[] = (sim?.dots ?? []).map((q: Pair, i) => {
    const c = isConflict(q);
    return {
      key: i, pos: [sx(q.p), sy(q.hi), c ? 0.4 : 0.3], size: c ? 0.26 : 0.18, color: c ? 'accent' : inWindow(q.p) ? 'orange' : 'muted', glow: c,
      tags: [c ? 'sprzeczne' : 'zgodne'], info: `różnica ${fmtNum(q.diff, 2)} ms, p = ${fmtFixed(q.p, 3)}, przedział ${range2(q.lo, q.hi)}`,
    };
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-p', from: [SX0, SY0, 0], to: [SX1, SY0, 0], ticks: axisTicks([0, P_PLOT_MAX], 4, (v) => fmtNum(v, 2)), title: 'wartość p z tasowania' },
    { kind: 'axis', id: 'os-hi', from: [SX0, SY0, 0], to: [SX0, SY1, 0], ticks: axisTicks([HI_MIN, HI_MAX], 3, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'górny koniec przedziału (ms)' },
    { kind: 'plane', id: 'okno', center: [(sx(SIM_WINDOW[0]) + sx(SIM_WINDOW[1])) / 2, 0, -0.1], size: [sx(SIM_WINDOW[1]) - sx(SIM_WINDOW[0]), SY1 - SY0], normal: 'z', color: 'neutral', opacity: 0.15, tags: ['okno'] },
    { kind: 'lines', id: 'granice', series: [
      { key: 'p05', points: [[sx(0.05), SY0, 0.1], [sx(0.05), SY1, 0.1]], color: 'ink', dashed: true, width: 2, tags: ['granice'] },
      { key: 'zero', points: [[SX0, sy(0), 0.1], [SX1, sy(0), 0.1]], color: 'ink', dashed: true, width: 2, tags: ['granice'] },
    ] },
    { kind: 'blocks', id: 'porownania', shape: 'sphere', items },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'lg', pos: [sx(0.05) - 0.3, SY1 - 0.4, 0.2], text: 'test: istotne', style: 'muted', anchor: 'right' },
      { key: 'pg', pos: [sx(0.05) + 0.3, SY1 - 0.4, 0.2], text: 'test: nieistotne', style: 'muted', anchor: 'left' },
      { key: 'zw', pos: [SX1, sy(0) + 0.45, 0.2], text: 'zero w przedziale', style: 'muted', anchor: 'right' },
      { key: 'zp', pos: [SX1, sy(0) - 0.45, 0.2], text: 'zero poza przedziałem', style: 'muted', anchor: 'right' },
    ] },
  ];
  const caption = sim === null
    ? `Uruchom akcję. Każda kropka to jedno porównanie ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji z ujemną różnicą i p do ${fmtFixed(P_PLOT_MAX, 2)}.`
    : `Fioletowe kropki: test i przedział mówią co innego. Szary pas: p między ${fmtFixed(SIM_WINDOW[0], 2)} a ${fmtFixed(SIM_WINDOW[1], 2)}.`;
  return { camera: CAM_TRAP, actors, caption };
}
