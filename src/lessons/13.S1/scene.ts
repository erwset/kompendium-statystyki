/**
 * Lekcja 13.S1 — sceny (płaskie, ortho). Kroki i piaskownica: pasek etapów u góry; szereg dzienny w dwóch panelach
 * (Arena: przed `blue`, po `orange`; Hol `neutral`) ze wspólną osią czasu, weekendy szare, kreska „build 1.5”;
 * na dole po lewej skład sprzętu (przed / po), po prawej wodospad wartości oczekiwanych.
 * `accent` = wynik metody (przedłużona linia, przeniesiony Hol, klocek buildu), przerywana `muted` = prawda z generatora.
 * Pułapki i zadania: osobne, mniejsze kadry (słupki zmian, szereg samej Areny).
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { CLASS_NAMES, SHARES_BEFORE, WEEK, analyze, arenaNoBuildTruth, periodMean, sharesAfter, type Truth, type World } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 24, viewHeight: (24 * 631) / 684 };
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 16, viewHeight: (16 * 450) / 667 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 16, viewHeight: (16 * 470) / 624 };

interface Box { x0: number; x1: number; y0: number; y1: number }
const ARENA_BOX: Box = { x0: -7.6, x1: 11.3, y0: 5.2, y1: 8.6 };
const HOL_BOX: Box = { x0: -7.6, x1: 11.3, y0: 1.0, y1: 3.2 };
const TIME_Y = 0.5, STAGE_Y = 10.55;
const STAGES = ['naiwnie', 'zagrożenia', 'skład', 'szereg', 'Hol', 'sprawdziany', 'wniosek'];

export interface Look {
  stage: number;   // bieżący etap 1…7, 0 = przed startem, −1 = bez paska (piaskownica)
  dots: number; adjMix: number; holOp: number; holAdj: number; means: number; its: number; copy: number; truth: number; fake: number;
  wf: [number, number, number, number];
}
export const LOOK0: Look = { stage: 0, dots: 0, adjMix: 0, holOp: 0, holAdj: 0, means: 0, its: 0, copy: 0, truth: 0, fake: 0, wf: [0, 0, 0, 0] };
export function lookOf(phase: number, raw: boolean): Look {
  const adj = raw ? 0 : 1;
  const l: Look = { ...LOOK0, stage: phase, dots: phase >= 1 ? 1 : 0, means: phase >= 1 ? 1 : 0, wf: [phase >= 1 ? 1 : 0, phase >= 3 ? 1 : 0, phase >= 4 ? 1 : 0, phase >= 5 ? 1 : 0] };
  if (phase >= 3) l.adjMix = adj;
  if (phase >= 4) l.its = 1;
  if (phase >= 5) Object.assign(l, { holOp: 1, holAdj: adj, copy: 1, truth: 1, its: 0.3 });
  if (phase === 6) l.fake = 1;
  return l;
}
export function mixLook(a: Look, b: Look, p: number): Look {
  const m = (k: 'dots' | 'adjMix' | 'holOp' | 'holAdj' | 'means' | 'its' | 'copy' | 'truth' | 'fake'): number => lerp(a[k], b[k], p);
  return {
    stage: p < 0.5 ? a.stage : b.stage, dots: m('dots'), adjMix: m('adjMix'), holOp: m('holOp'), holAdj: m('holAdj'), means: m('means'), its: m('its'),
    copy: m('copy'), truth: m('truth'), fake: m('fake'), wf: a.wf.map((v, i) => lerp(v, b.wf[i], p)) as Look['wf'],
  };
}

const xDay = (b: Box, n: number) => (t: number): number => b.x0 + ((b.x1 - b.x0) * (t + 0.5)) / n;
const yVal = (b: Box, [lo, hi]: [number, number]) => (v: number): number => b.y0 + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (b.y1 - b.y0);
function domainOf(...series: ReadonlyArray<readonly number[]>): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (const v of s) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return [Math.floor(lo - 0.1), Math.ceil(hi + 0.1)];
}
const mix = (a: readonly number[], b: readonly number[], p: number): number[] => a.map((v, i) => lerp(v, b[i], p));

/** Oś czasu w tygodniach: −4 … −1 przed wdrożeniem, 1 … 4 po. */
function weekTicks(t0: number): { t: number; label: string }[] {
  const n = 2 * t0, out: { t: number; label: string }[] = [];
  for (let w = 0; w < n / WEEK; w++) out.push({ t: (w * WEEK + 3.5) / n, label: w < t0 / WEEK ? `−${t0 / WEEK - w}` : `${w - t0 / WEEK + 1}` });
  return out;
}

function stageLabels(stage: number): LabelItem[] {
  const ppu = 631 / CAM.viewHeight!;
  let x = -11.6;
  return STAGES.map((name, i) => {
    const text = `${i + 1} ${name}`, cur = i + 1 === stage;
    const item: LabelItem = { key: `etap${i + 1}`, pos: [x, STAGE_Y, 0.3], text, style: cur ? 'normal' : 'muted', color: cur ? 'accent' : 'muted', anchor: 'left', keepLit: true };
    x += (text.length * 7 + 26) / ppu;
    return item;
  });
}

export interface WaterBar { key: string; name: string; from: number; to: number; color: Color; text: string; op: number }
/** Słupki od `from` do `to` (wodospad albo zwykłe słupki od zera), oś zera i podpisy. */
export function barsActors(id: string, bars: WaterBar[], b: Box, scaleMax: number, extra: LineSeries[] = []): ActorSpec[] {
  const k = (b.y1 - b.y0 - 1.5) / Math.max(scaleMax, 0.5), y = (v: number): number => b.y1 + v * k;
  const dx = (b.x1 - b.x0) / bars.length, w = dx * 0.62;
  const items: BlockItem[] = [], labels: LabelItem[] = [];
  bars.forEach((bar, i) => {
    const cx = b.x0 + dx * (i + 0.5), lo = Math.min(bar.from, bar.to), hi = Math.max(bar.from, bar.to);
    const h = Math.max(0.001, (hi - lo) * k * bar.op);
    const top = bar.to >= bar.from ? y(bar.from) + h : y(bar.from);
    items.push({ key: bar.key, pos: [cx, top - h / 2, 0], size: [w, h, 0.2], color: bar.color, opacity: bar.op > 0 ? 1 : 0, info: `${bar.name}: ${bar.text} ms` });
    labels.push({ key: `w-${bar.key}`, pos: [cx, y(lo) - 0.42, 0.3], text: bar.text, style: 'value', color: bar.color === 'orangeSoft' ? 'orange' : bar.color, opacity: bar.op });
    labels.push({ key: `n-${bar.key}`, pos: [cx, b.y0 - 0.1, 0.3], text: bar.name, style: 'muted', opacity: bar.op > 0 ? 1 : 0.35 });
  });
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-zero`, series: [{ key: 'zero', points: [[b.x0, b.y1, 0.1], [b.x1, b.y1, 0.1]], color: 'ink', width: 1.5 }, ...extra] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}
export function waterfallBars(t: Truth, op: Look['wf']): WaterBar[] {
  const afterComp = t.naiveA - t.compA;
  return [
    { key: 'naiwnie', name: 'naiwnie', from: 0, to: t.naiveA, color: 'orange', text: fmtFixed(t.naiveA, 2), op: op[0] },
    { key: 'sklad', name: 'skład', from: t.naiveA, to: afterComp, color: 'orangeSoft', text: fmtSigned(-t.compA, 2), op: op[1] },
    { key: 'trend', name: 'trend', from: afterComp, to: afterComp - t.trendA, color: 'orangeSoft', text: fmtSigned(-t.trendA, 2), op: op[2] },
    { key: 'build', name: 'build', from: 0, to: t.build, color: 'accent', text: fmtFixed(t.build, 2), op: op[3] },
  ];
}
const wfMax = (t: Truth): number => Math.max(...[t.naiveA, t.naiveA - t.compA, t.build, t.build + t.trendA, 0].map(Math.abs));

/** Główna scena kroków i piaskownicy. */
export function mainScene(w: World, look: Look, truth: Truth, caption: string): SceneSpec {
  const a = analyze(w), { t0, days } = w;
  const noBuild = arenaNoBuildTruth(w.cfg);
  const gapB = periodMean(w.arena.adj, 0, t0) - periodMean(w.hol.adj, 0, t0);
  const copy = w.hol.adj.map((v) => v + gapB);
  const dA = domainOf(w.arena.raw, w.arena.adj, a.itsLine, noBuild, copy), dH = domainOf(w.hol.raw, w.hol.adj);
  const xA = xDay(ARENA_BOX, days), yA = yVal(ARENA_BOX, dA), yH = yVal(HOL_BOX, dH);
  const arenaShown = mix(w.arena.raw, w.arena.adj, look.adjMix), holShown = mix(w.hol.raw, w.hol.adj, look.holAdj);
  const mb = periodMean(arenaShown, 0, t0), ma = periodMean(arenaShown, t0, days);
  const xb = ARENA_BOX.x0 + ((ARENA_BOX.x1 - ARENA_BOX.x0) * t0) / days;
  const xFake = ARENA_BOX.x0 + ((ARENA_BOX.x1 - ARENA_BOX.x0) * (t0 + a.fakeDay)) / days;
  const weekend: BlockItem[] = [];
  for (let wk = 0; wk < days / WEEK; wk++) for (const [key, b] of [['a', ARENA_BOX], ['h', HOL_BOX]] as const) {
    const x0 = xA(wk * WEEK + 5) - (xA(1) - xA(0)) / 2, wd = 2 * (xA(1) - xA(0));
    weekend.push({ key: `${key}${wk}`, pos: [x0 + wd / 2, (b.y0 + b.y1) / 2, -0.3], size: [wd, b.y1 - b.y0, 0.01], color: 'grid', opacity: 0.55 });
  }
  const after = (xs: readonly number[], f: (v: number) => number): Vec3[] => xs.slice(t0).map((v, i) => [xA(t0 + i), f(v), 0.15]);
  const shA = sharesAfter(w.cfg.strongAfter);
  const comp = (row: string, sh: readonly number[], y: number): { items: BlockItem[]; labels: LabelItem[] } => {
    const x0 = -9.6, x1 = -2.6, colors: Color[] = ['muted', 'neutral', 'blueSoft'];
    let x = x0;
    const items: BlockItem[] = [], labels: LabelItem[] = [{ key: `r-${row}`, pos: [x0 - 0.15, y, 0.3], text: row, style: 'normal', anchor: 'right' }];
    sh.forEach((s, k) => {
      const wd = (x1 - x0) * s;
      items.push({ key: `${row}${k}`, pos: [x + wd / 2, y, 0], size: [Math.max(0.001, wd), 0.9, 0.2], color: colors[k], opacity: 0.6, info: `${row}: ${CLASS_NAMES[k]} ${fmtPct(s)}` });
      labels.push({ key: `p-${row}${k}`, pos: [x + wd / 2, y, 0.3], text: fmtPct(s), style: 'normal' });
      if (row === 'przed') labels.push({ key: `k${k}`, pos: [x + wd / 2, y + 0.85, 0.3], text: CLASS_NAMES[k], style: 'muted' });
      x += wd;
    });
    return { items, labels };
  };
  const cb = comp('przed', SHARES_BEFORE, -4.1), ca = comp('po', shA, -6.5);
  const labels: LabelItem[] = [
    ...(look.stage >= 0 ? stageLabels(look.stage) : []),
    { key: 'build', pos: [xb + 0.1, ARENA_BOX.y1 + 0.35, 0.3], text: 'build 1.5', style: 'muted', anchor: 'left' },
    { key: 'falszywa', pos: [xFake + 0.1, ARENA_BOX.y1 + 0.35, 0.3], text: 'fałszywa data', style: 'muted', anchor: 'left', opacity: look.fake },
    { key: 'sklad-tytul', pos: [-6.1, -2.3, 0.3], text: 'skład sprzętu w Arenie', style: 'title' },
    ...cb.labels, ...ca.labels,
    { key: 'wf-tytul', pos: [6, -2.3, 0.3], text: 'wodospad: wartości oczekiwane', style: 'title' },
  ];
  const series: LineSeries[] = [
    { key: 'srednia-przed', points: [[xA(0), yA(mb), 0.2], [xA(t0 - 1), yA(mb), 0.2]], color: 'blue', width: 3, opacity: look.means * 0.9 },
    { key: 'srednia-po', points: [[xA(t0), yA(ma), 0.2], [xA(days - 1), yA(ma), 0.2]], color: 'orange', width: 3, opacity: look.means * 0.9 },
    { key: 'its', points: a.itsLine.map((v, t) => [xA(t), yA(v), 0.25] as Vec3), color: 'accent', width: 2.5, opacity: look.its },
    { key: 'hol-kopia', points: after(copy, yA), color: 'accent', width: 2.5, dashed: true, opacity: look.copy },
    { key: 'prawda', points: after(noBuild, yA), color: 'muted', width: 2, dashed: true, opacity: look.truth },
    { key: 'build', points: [[xb, HOL_BOX.y0, 0.1], [xb, ARENA_BOX.y1 + 0.2, 0.1]], color: 'ink', width: 1.5, dashed: true },
    { key: 'falszywa', points: [[xFake, HOL_BOX.y0, 0.1], [xFake, ARENA_BOX.y1 + 0.2, 0.1]], color: 'muted', width: 1.5, dashed: true, opacity: look.fake },
  ];
  const fy = (v: number): string => fmtNum(v, 1);
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'weekendy', shape: 'box', items: weekend },
    { kind: 'axis', id: 'os-arena', from: [ARENA_BOX.x0 - 0.7, ARENA_BOX.y0, 0], to: [ARENA_BOX.x0 - 0.7, ARENA_BOX.y1, 0], ticks: axisTicks(dA, 3, fy), tickDir: [-1, 0, 0], title: 'Arena: czas klatki [ms]' },
    { kind: 'axis', id: 'os-hol', from: [HOL_BOX.x0 - 0.7, HOL_BOX.y0, 0], to: [HOL_BOX.x0 - 0.7, HOL_BOX.y1, 0], ticks: axisTicks(dH, 2, fy), tickDir: [-1, 0, 0], title: 'Hol: czas klatki [ms]' },
    { kind: 'axis', id: 'os-czasu', from: [ARENA_BOX.x0, TIME_Y, 0], to: [ARENA_BOX.x1, TIME_Y, 0], ticks: weekTicks(t0), title: 'tydzień przed (−) i po wdrożeniu' },
    { kind: 'blocks', id: 'arena', shape: 'sphere', items: arenaShown.map((v, t) => ({ key: `a${t}`, pos: [xA(t), yA(v), 0.1], size: 0.24, color: t < t0 ? 'blue' : 'orange', opacity: look.dots, tags: [t < t0 ? 'przed' : 'po'], info: `dzień ${t - t0}: ${fmtFixed(v, 2)} ms` })) },
    { kind: 'blocks', id: 'hol', shape: 'sphere', items: holShown.map((v, t) => ({ key: `h${t}`, pos: [xA(t), yH(v), 0.1], size: 0.22, color: 'neutral', opacity: look.holOp, tags: ['hol'], info: `Hol, dzień ${t - t0}: ${fmtFixed(v, 2)} ms` })) },
    { kind: 'lines', id: 'linie', series },
    { kind: 'blocks', id: 'sklad', shape: 'box', items: [...cb.items, ...ca.items] },
    { kind: 'labels', id: 'podpisy', items: labels },
    ...barsActors('wf', waterfallBars(truth, look.wf), { x0: 0.8, x1: 11.6, y0: -10.4, y1: -3.3 }, wfMax(truth)),
  ];
  return { camera: CAM, actors, caption };
}

/** Mały kadr: słupki zmian (pułapki). `truthLine` — przerywana prawda (efekt buildu). */
export function barsScene(bars: WaterBar[], title: string, caption: string, truthLine: number | null = null): SceneSpec {
  const box: Box = { x0: -6.5, x1: 7.4, y0: -4.6, y1: 2.6 };
  const maxAbs = Math.max(...bars.flatMap((b) => [Math.abs(b.from), Math.abs(b.to)]), truthLine === null ? 0 : Math.abs(truthLine));
  const k = (box.y1 - box.y0 - 1.5) / Math.max(maxAbs, 0.5);
  const extra: LineSeries[] = truthLine === null ? [] : [{ key: 'prawda', points: [[box.x0, box.y1 + truthLine * k, 0.2], [box.x1, box.y1 + truthLine * k, 0.2]], color: 'muted', width: 2, dashed: true }];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [0.4, 3.9, 0.3], text: title, style: 'title' }];
  if (truthLine !== null) labels.push({ key: 'prawda', pos: [box.x0 - 0.1, box.y1 + truthLine * k, 0.3], text: 'build', style: 'muted', anchor: 'right' });
  return { camera: CAM_SMALL, actors: [...barsActors('zm', bars, box, maxAbs, extra), { kind: 'labels', id: 'tytuly', items: labels }], caption };
}

/** Kadr zadania: szereg dzienny samej Areny (surowe średnie), bez wyniku. */
export function arenaScene(w: World, caption: string): SceneSpec {
  const box: Box = { x0: -5.6, x1: 7.4, y0: -3.6, y1: 3.8 }, { t0, days } = w;
  const d = domainOf(w.arena.raw), x = xDay(box, days), y = yVal(box, d);
  const xb = box.x0 + ((box.x1 - box.x0) * t0) / days;
  return {
    camera: CAM_TASK, caption,
    actors: [
      { kind: 'axis', id: 'os-y', from: [box.x0 - 0.5, box.y0, 0], to: [box.x0 - 0.5, box.y1, 0], ticks: axisTicks(d, 4, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
      { kind: 'axis', id: 'os-czasu', from: [box.x0, box.y0 - 0.4, 0], to: [box.x1, box.y0 - 0.4, 0], ticks: weekTicks(t0), title: 'tydzień przed (−) i po wdrożeniu' },
      { kind: 'blocks', id: 'arena', shape: 'sphere', items: w.arena.raw.map((v, t) => ({ key: `a${t}`, pos: [x(t), y(v), 0.1], size: 0.2, color: t < t0 ? 'blue' : 'orange', info: `dzień ${t - t0}: ${fmtFixed(v, 2)} ms` })) },
      { kind: 'lines', id: 'build', series: [{ key: 'build', points: [[xb, box.y0, 0.1], [xb, box.y1 + 0.2, 0.1]], color: 'ink', width: 1.5, dashed: true }] },
      { kind: 'labels', id: 'podpisy', items: [{ key: 'build', pos: [xb + 0.1, box.y1 + 0.4, 0.3], text: 'build 1.5', style: 'muted', anchor: 'left' }] },
    ],
  };
}
