/** Lekcja 13.3 — scena płaska: lewo „wykres w raporcie”, prawo „co widzi czytelnik”. */
import { axisTicks } from '../../engine/scales';
import { fmtFixed, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, ColorRole, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import {
  DAY_16, DAY_TEST, DAYS, type Daily, GAMMA_SHAPE, type GroupSummary, N_GROUP, RATE_HOLD, RATE_TEST, SD_HOLD, TAIL_CUT, THRESHOLD, type Whisker,
  barHeight, overlapOf, whiskerHalf,
} from './model';

// Kroki i piaskownica 684 × 631 px; pułapki 667 × 450 px; zadania 624 × 470 px.
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.84, viewWidth: 22 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 16.57, viewWidth: 22 };

export interface Rect { x0: number; x1: number; y0: number; y1: number }
/** Lewa część sceny kroków (60%). */
export const LEFT: Rect = { x0: -7.6, x1: 1.8, y0: -6.6, y1: 7 };
export const TRAP_RECT: Rect = { x0: -7.4, x1: 8.6, y0: -5, y1: 5 };
export const TASK_RECT: Rect = { x0: -7.4, x1: 8.6, y0: -5.6, y1: 5.6 };

// ── formaty (jedna wielkość = jedna liczba miejsc) ──
export const fmtRate = (v: number): string => fmtFixed(v, 1);                 // średnie przycięć na godzinę
export const fmtEff = (v: number): string => fmtSigned(v, 2);                 // efekt i granice przedziału
export const fmtQ = (v: number): string => fmtFixed(v, 2);                    // mediana, kwartyle
export const fmtSe = (v: number): string => fmtFixed(v, 3);
export const fmtHalf = (v: number): string => fmtFixed(v, 2);
export const fmtShare = (v: number): string => fmtPct(v, 1);
export const fmtLook = (v: number): string => fmtPct(v, 0);
export const WHISKER_NAME: Record<Whisker, string> = { sd: 'odchylenie standardowe', se: 'błąd standardowy', ci: 'przedział 95%' };
export const fmtWhisker = (kind: Whisker, h: number): string => (kind === 'sd' ? fmtRate(h) : kind === 'se' ? fmtSe(h) : fmtHalf(h));

const lin = (v: number, d0: number, d1: number, r0: number, r1: number): number => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const yAxis = (id: string, r: Rect, domain: [number, number], n: number, fmt: (v: number) => string, title: string): ActorSpec =>
  ({ kind: 'axis', id, from: [r.x0, r.y0, 0], to: [r.x0, r.y1, 0], ticks: axisTicks(domain, n, fmt), tickDir: [-1, 0, 0], title });
const hLine = (key: string, x0: number, x1: number, y: number, color: ColorRole, o: Partial<LineSeries> = {}): LineSeries =>
  ({ key, points: [[x0, y, 0.1], [x1, y, 0.1]], color, ...o });
const vSeg = (key: string, x: number, ya: number, yb: number, color: ColorRole, o: Partial<LineSeries> = {}): LineSeries =>
  ({ key, points: [[x, ya, 0.2], [x, yb, 0.2]], color, ...o });

/** Przygaszenie aktorów (klatki animacji przejścia między wykresami). */
export function fade(actors: readonly ActorSpec[], a: number): ActorSpec[] {
  return actors.map((x): ActorSpec => {
    if (x.kind === 'blocks') return { ...x, items: x.items.map((i) => ({ ...i, opacity: (i.opacity ?? 1) * a })) };
    if (x.kind === 'lines') return { ...x, series: x.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * a })) };
    if (x.kind === 'labels') return { ...x, items: x.items.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * a })) };
    if (x.kind === 'axis') return { ...x, opacity: (x.opacity ?? 1) * a };
    return { ...x, opacity: (x.opacity ?? 1) * a };
  });
}

// ── 1. słupki średnich (z wąsami albo bez) ──
export interface BarsOpts {
  start: number; whisker?: Whisker | null; n?: number; title?: string;
  /** Inne dane (zadanie 1): wartości, nazwy, góra osi i jej tytuł. */
  values?: [number, number]; names?: [string, string]; top?: number; axisTitle?: string;
}
export const BARS_TOP = 7, BARS_TOP_SD = 12;
/** Góra osi słupków średnich: zapas nad najdłuższym wąsem (przy małych grupach przedział sięga ponad 7). */
export function barsTop(whisker: Whisker | null | undefined, n: number = N_GROUP): number {
  if (whisker === 'sd') return BARS_TOP_SD;
  const reach = whisker ? RATE_HOLD + whiskerHalf(whisker, RATE_HOLD / Math.sqrt(GAMMA_SHAPE), n) : RATE_HOLD;
  return Math.max(BARS_TOP, Math.ceil(reach + 0.6));
}
export function barsChart(r: Rect, o: BarsOpts): ActorSpec[] {
  const top = o.top ?? barsTop(o.whisker, o.n), y = (v: number): number => lin(clamp(v, o.start, top), o.start, top, r.y0, r.y1);
  const w = r.x1 - r.x0, bw = 0.22 * w;
  const [vA, vB] = o.values ?? [RATE_HOLD, RATE_TEST], [nA, nB] = o.names ?? ['build 1.6', 'build 1.7'];
  const bars = [{ key: 'b16', v: vA, x: r.x0 + 0.32 * w, color: 'blue' as ColorRole, name: nA }, { key: 'b17', v: vB, x: r.x0 + 0.72 * w, color: 'orange' as ColorRole, name: nB }];
  const items: BlockItem[] = bars.map((b) => {
    const h = Math.max(0.001, y(b.v) - r.y0);
    return { key: b.key, pos: [b.x, r.y0 + h / 2, 0], size: [bw, h, 0.2], color: b.color, tags: [b.key], info: `${b.name}: ${fmtRate(b.v)}; nad początkiem osi ${fmtRate(barHeight(b.v, o.start))}` };
  });
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  bars.forEach((b) => {
    const hw = o.whisker ? whiskerHalf(o.whisker, b.v / Math.sqrt(GAMMA_SHAPE), o.n ?? N_GROUP) : 0;   // rozrzut grupy przy tym samym kształcie
    const topY = o.whisker ? y(b.v + hw) : y(b.v);
    if (o.whisker) series.push(vSeg(`${b.key}-w`, b.x, y(b.v - hw), y(b.v + hw), 'ink', { width: 2 }), hLine(`${b.key}-c`, b.x - 0.3, b.x + 0.3, y(b.v + hw), 'ink', { width: 2 }));
    labels.push({ key: `${b.key}-v`, pos: [b.x, topY + 0.45, 0.3], text: fmtRate(b.v), style: 'value', color: b.color, tags: [b.key] },
      { key: `${b.key}-n`, pos: [b.x, r.y0 - 0.5, 0.3], text: b.name, style: 'muted', tags: [b.key] });
  });
  const actors: ActorSpec[] = [yAxis('b-os', r, [o.start, top], 5, (v) => fmtNum(v, 1), o.axisTitle ?? 'przycięcia na godzinę'), { kind: 'blocks', id: 'b-slupki', shape: 'box', items }];
  if (o.start > 0) {
    const zig: Vec3[] = Array.from({ length: 13 }, (_, i) => [r.x0 + (i / 12) * w, r.y0 - 0.95 + (i % 2 ? 0.18 : -0.18), 0.1]);
    series.push({ key: 'ciecie', points: zig, color: 'muted', width: 2, tags: ['uciete'] });
    labels.push({ key: 'ciecie', pos: [r.x0 + w / 2, r.y0 - 1.55, 0.3], text: `oś ucięta: od 0 do ${fmtNum(o.start, 1)} nie narysowano`, style: 'muted', tags: ['uciete'] });
  }
  if (o.title) labels.push({ key: 'tytul', pos: [r.x0 + 0.3, r.y1 + 1.6, 0.3], text: o.title, style: 'title', anchor: 'left' });
  actors.push({ kind: 'lines', id: 'b-linie', series: series.length ? series : [hLine('baza', r.x0, r.x1, r.y0, 'grid')] }, { kind: 'labels', id: 'b-podpisy', items: labels });
  return actors;
}

// ── 2. punkty z wąsami: grupa z buildem 1.6 i grupa ze zmianą o `effect` ──
export interface WhiskOpts { effect: number; n: number; kind: Whisker; names?: [string, string] }
export function whiskChart(r: Rect, o: WhiskOpts): ActorSpec[] {
  const ov = overlapOf(o.effect, o.n), hw = whiskerHalf(o.kind, SD_HOLD, o.n);
  const mA = RATE_HOLD, mB = RATE_HOLD + o.effect;
  const lo = Math.min(mA, mB) - hw, hi = Math.max(mA, mB) + hw;
  const ticks = axisTicks([lo, hi], 5, (v) => fmtNum(v, 2));
  const step = ticks.length > 1 ? (hi - lo) / 5 : 1;
  const d0 = lo - 0.15 * step, d1 = hi + 0.6 * step;   // zapas u góry na podpisy nad wąsami
  const y = (v: number): number => lin(v, d0, d1, r.y0, r.y1);
  const w = r.x1 - r.x0, xA = r.x0 + 0.28 * w, xB = r.x0 + 0.78 * w;
  const [nA, nB] = o.names ?? ['build 1.6', 'ze zmianą'];
  const series: LineSeries[] = [];
  const pts: BlockItem[] = [];
  const labels: LabelItem[] = [];
  ([[xA, mA, 'blue', nA, 'a'], [xB, mB, 'orange', nB, 'b']] as const).forEach(([x, m, color, name, key]) => {
    series.push(vSeg(`${key}-w`, x, y(m - hw), y(m + hw), color, { width: 3 }), hLine(`${key}-g`, x - 0.25, x + 0.25, y(m + hw), color, { width: 3 }), hLine(`${key}-d`, x - 0.25, x + 0.25, y(m - hw), color, { width: 3 }));
    pts.push({ key, pos: [x, y(m), 0.3], size: 0.3, color, tags: [key], info: `${name}: średnia ${fmtFixed(m, 2)}, wąs ±${fmtWhisker(o.kind, hw)}` });
    labels.push({ key: `${key}-v`, pos: [x, y(m + hw) + 0.5, 0.3], text: `${fmtFixed(m, 2)} ± ${fmtWhisker(o.kind, hw)}`, style: 'value', color, tags: [key] },
      { key: `${key}-n`, pos: [x, r.y0 - 0.5, 0.3], text: name, style: 'muted', tags: [key] });
  });
  const actors: ActorSpec[] = [{ kind: 'axis', id: 'w-os', from: [r.x0, r.y0, 0], to: [r.x0, r.y1, 0], ticks: ticks.map((t) => ({ ...t, t: (lo + t.t * (hi - lo) - d0) / (d1 - d0) })), tickDir: [-1, 0, 0], title: 'przycięcia na godzinę' }];
  if (o.kind === 'ci' && ov.overlaps) {
    const ya = y(Math.max(ov.a[0], ov.b[0])), yb = y(Math.min(ov.a[1], ov.b[1]));
    actors.push({ kind: 'plane', id: 'w-wspolne', center: [(xA + xB) / 2, (ya + yb) / 2, -0.1], size: [xB - xA, Math.max(0.02, yb - ya)], normal: 'z', color: 'orangeSoft', opacity: 0.6, tags: ['wspolne'] });
  }
  actors.push({ kind: 'lines', id: 'w-wasy', series }, { kind: 'blocks', id: 'w-punkty', shape: 'sphere', items: pts }, { kind: 'labels', id: 'w-podpisy', items: labels });
  return actors;
}

// ── 3. wykres efektu: różnica z przedziałem, zero i próg ──
export interface EffectOpts { est: number; lo: number; hi: number; mini?: boolean }
export const EFF_LO = -2, EFF_HI = 0.5;
export function effectChart(r: Rect, o: EffectOpts): ActorSpec[] {
  const y = (v: number): number => lin(clamp(v, EFF_LO, EFF_HI), EFF_LO, EFF_HI, r.y0, r.y1), x = r.x0 + 0.38 * (r.x1 - r.x0);
  const labels: LabelItem[] = [
    { key: 'est', pos: [x + 0.4, y(o.est), 0.3], text: o.mini ? fmtEff(o.est) : `${fmtEff(o.est)} (${fmtEff(o.lo)} … ${fmtEff(o.hi)})`, style: 'value', color: 'accent', anchor: 'left', tags: ['efekt'] },
    { key: 'zero', pos: [r.x1, y(0) + 0.35, 0.3], text: o.mini ? 'zero' : 'brak zmiany', style: 'muted', anchor: 'right', tags: ['zero'] },
    { key: 'prog', pos: [r.x1, y(-THRESHOLD) - 0.4, 0.3], text: o.mini ? 'próg' : 'próg ważności', style: 'normal', color: 'accent', anchor: 'right', tags: ['prog'] },
  ];
  return [
    yAxis('e-os', r, [EFF_LO, EFF_HI], 5, (v) => fmtNum(v, 1), o.mini ? 'efekt [/h]' : 'build 1.7 − build 1.6 [/h]'),
    { kind: 'lines', id: 'e-linie', series: [
      hLine('zero', r.x0, r.x1, y(0), 'neutral', { width: 2, tags: ['zero'] }),
      hLine('prog', r.x0, r.x1, y(-THRESHOLD), 'accent', { width: 2, dashed: true, tags: ['prog'] }),
      vSeg('przedzial', x, y(o.lo), y(o.hi), 'accent', { width: 4, tags: ['efekt'] }),
      hLine('kg', x - 0.25, x + 0.25, y(o.hi), 'accent', { width: 3, tags: ['efekt'] }),
      hLine('kd', x - 0.25, x + 0.25, y(o.lo), 'accent', { width: 3, tags: ['efekt'] }),
    ] },
    { kind: 'blocks', id: 'e-punkt', shape: 'sphere', items: [{ key: 'est', pos: [x, y(o.est), 0.3], size: 0.36, color: 'accent', tags: ['efekt'], info: `efekt ${fmtEff(o.est)}, przedział 95% od ${fmtEff(o.lo)} do ${fmtEff(o.hi)}` }] },
    { kind: 'labels', id: 'e-podpisy', items: labels },
  ];
}

// ── 4. punkty graczy z pudełkami ──
export interface StripGroup { key: string; values: readonly number[]; color: ColorRole; name: string; sum: GroupSummary }
export const STRIP_TOP = 40;
export function stripChart(r: Rect, groups: readonly StripGroup[], jit: readonly number[], mini = false): ActorSpec[] {
  const y = (v: number): number => lin(clamp(v, 0, STRIP_TOP), 0, STRIP_TOP, r.y0, r.y1), w = r.x1 - r.x0;
  const items: BlockItem[] = [], series: LineSeries[] = [], labels: LabelItem[] = [];
  const dot = mini ? 0.07 : 0.1, colW = w / groups.length;
  groups.forEach((g, k) => {
    const cx = r.x0 + colW * (k + 0.5) + 0.15, spread = colW * 0.55, bw = colW * 0.42;
    g.values.forEach((v, i) => items.push({ key: `${g.key}${i}`, pos: [cx + (jit[(k * g.values.length + i) % jit.length] - 0.5) * spread, y(v), 0], size: dot, color: g.color, opacity: 0.35, tags: [g.key] }));
    const s = g.sum, xa = cx - bw / 2, xb = cx + bw / 2;
    series.push(
      { key: `${g.key}-pud`, points: [[xa, y(s.q1), 0.2], [xb, y(s.q1), 0.2], [xb, y(s.q3), 0.2], [xa, y(s.q3), 0.2], [xa, y(s.q1), 0.2]], color: 'ink', width: 2, tags: [g.key] },
      hLine(`${g.key}-med`, xa, xb, y(s.median), 'ink', { width: 4, tags: [g.key] }),
      vSeg(`${g.key}-wd`, cx, y(s.whiskerLow), y(s.q1), 'ink', { width: 1 }),
      vSeg(`${g.key}-wg`, cx, y(s.q3), y(s.whiskerHigh), 'ink', { width: 1 }),
      hLine(`${g.key}-sr`, xa - 0.2, xb + 0.2, y(s.mean), 'accent', { width: 2, dashed: true, tags: [g.key, 'srednia'] }),
    );
    labels.push({ key: `${g.key}-n`, pos: [cx, r.y0 - 0.5, 0.3], text: g.name, style: 'muted', tags: [g.key] });
    if (!mini) labels.push({ key: `${g.key}-m`, pos: [cx, y(s.whiskerHigh) + 0.45, 0.3], text: `mediana ${fmtQ(s.median)}`, style: 'normal', tags: [g.key] });
  });
  series.push(hLine('ogon', r.x0, r.x1, y(TAIL_CUT), 'muted', { dashed: true, width: 1, tags: ['ogon'] }));
  if (!mini) labels.push({ key: 'ogon', pos: [r.x0 + 0.1, y(TAIL_CUT) + 0.35, 0.3], text: `${fmtNum(TAIL_CUT)}/h`, style: 'muted', anchor: 'left', tags: ['ogon'] });
  return [
    yAxis('s-os', r, [0, STRIP_TOP], 4, (v) => fmtNum(v), mini ? 'gracze [/h]' : 'przycięcia gracza na godzinę'),
    { kind: 'blocks', id: 's-gracze', shape: 'sphere', items },
    { kind: 'lines', id: 's-pudelka', series },
    { kind: 'labels', id: 's-podpisy', items: labels },
  ];
}

// ── 5. linia dzienna z oknem ──
export const DAILY_TOP = 8;
const weekOf = (day: number): number => (day - DAY_TEST) / 7;
export function dailyChart(r: Rect, d: Daily, startDay: number, mini = false): ActorSpec[] {
  const x = (day: number): number => lin(day, startDay, DAYS - 1, r.x0 + 0.2, r.x1), y = (v: number): number => lin(clamp(v, 0, DAILY_TOP), 0, DAILY_TOP, r.y0, r.y1);
  const hold: Vec3[] = [], test: Vec3[] = [];
  for (let day = startDay; day < DAYS; day++) hold.push([x(day), y(d.hold[day]), 0.1]);
  for (let day = DAY_TEST; day < DAYS; day++) test.push([x(day), y(d.test[day - DAY_TEST]), 0.15]);
  const w0 = Math.ceil(weekOf(startDay) - 1e-9), w1 = Math.floor(weekOf(DAYS - 1));
  const every = w1 - w0 > 5 ? 2 : 1;
  const ticks = [];
  for (let wk = w1 - (((w1 - w0) % every) + every) % every; wk >= w0; wk -= every) ticks.push({ t: (x(DAY_TEST + 7 * wk) - r.x0) / (r.x1 - r.x0), label: wk === 0 ? '0' : fmtSigned(wk) });
  const marks: LineSeries[] = [], labels: LabelItem[] = [];
  for (const [key, day, text] of [['m16', DAY_16, 'build 1.6'], ['mtest', DAY_TEST, 'start testu']] as const) {
    if (day < startDay) continue;
    marks.push(vSeg(key, x(day), r.y0, r.y1, 'muted', { dashed: true, width: 1, tags: [key] }));
    const first = key === 'm16';   // „start testu” na lewo od kreski i niżej — nie wchodzi w prawą część sceny
    if (!mini) labels.push({ key, pos: [x(day) + (first ? 0.12 : -0.12), r.y1 - (first ? 0.3 : 1), 0.3], text, style: 'muted', anchor: first ? 'left' : 'right', tags: [key] });
  }
  return [
    yAxis('d-os', r, [0, DAILY_TOP], 4, (v) => fmtNum(v), mini ? 'dzień [/h]' : 'przycięcia na godzinę'),
    { kind: 'axis', id: 'd-czas', from: [r.x0, r.y0, 0], to: [r.x1, r.y0, 0], ticks, title: mini ? undefined : 'tydzień względem startu testu' },
    { kind: 'lines', id: 'd-linie', series: [
      { key: 'hold', points: hold, color: 'blue', width: 2, tags: ['wstrzymana'] },
      { key: 'test', points: test, color: 'orange', width: 2, tags: ['test'] },
      ...marks,
    ] },
    ...(labels.length ? [{ kind: 'labels' as const, id: 'd-podpisy', items: labels }] : []),
  ];
}

// ── 6. podwójna oś ──
export const ACTIVE_LO = 800, ACTIVE_HI = 1400;
export function dualChart(r: Rect, d: Daily, lo: number, hi: number): ActorSpec[] {
  const x = (day: number): number => lin(day, 0, DAYS - 1, r.x0 + 0.2, r.x1 - 0.2);
  const yL = (v: number): number => lin(clamp(v, ACTIVE_LO, ACTIVE_HI), ACTIVE_LO, ACTIVE_HI, r.y0, r.y1);
  const yR = (v: number): number => lin(clamp(v, lo, hi), lo, hi, r.y0, r.y1);
  return [
    yAxis('p-lewa', r, [ACTIVE_LO, ACTIVE_HI], 3, (v) => fmtNum(v), 'aktywni gracze'),
    { kind: 'axis', id: 'p-prawa', from: [r.x1, r.y0, 0], to: [r.x1, r.y1, 0], ticks: axisTicks([lo, hi], 4, (v) => fmtNum(v)), tickDir: [1, 0, 0], title: 'przycięcia/h' },
    { kind: 'lines', id: 'p-linie', series: [
      { key: 'aktywni', points: d.active.map((v, day): Vec3 => [x(day), yL(v), 0.1]), color: 'neutral', width: 2, tags: ['aktywni'] },
      { key: 'przyciecia', points: d.hold.slice(0, DAYS).map((v, day): Vec3 => [x(day), yR(v), 0.15]), color: 'orange', width: 2, tags: ['przyciecia'] },
      vSeg('m16', x(DAY_16), r.y0, r.y1, 'muted', { dashed: true, width: 1 }),
    ] },
    { kind: 'labels', id: 'p-podpisy', items: [{ key: 'm16', pos: [x(DAY_16) + 0.12, r.y1 - 0.3, 0.3], text: 'build 1.6', style: 'muted', anchor: 'left' }] },
  ];
}

// ── raport (kroki 1–3) ──
export const PART_NAMES = ['1. odpowiedź na pytanie decyzyjne', '2. liczba z przedziałem i pewnością', '3. metoda i założenia', '4. ograniczenia', '5. dodatek'] as const;
export function reportActors(contents: readonly (string | null)[], current: readonly number[]): ActorSpec[] {
  const X = -10.5, Y0 = 6.6, DY = 2.3;
  const items: LabelItem[] = [{ key: 'tytul', pos: [X, Y0 + 1.5, 0.3], text: 'szkic raportu dla producenta', style: 'title', anchor: 'left' }];
  contents.forEach((c, i) => items.push(
    { key: `n${i}`, pos: [X, Y0 - i * DY, 0.3], text: PART_NAMES[i], style: 'normal', anchor: 'left', tags: [`czesc${i + 1}`] },
    { key: `c${i}`, pos: [X + 0.4, Y0 - i * DY - 0.8, 0.3], text: c ?? '…', style: c === null ? 'muted' : 'normal', color: c === null ? undefined : 'ink', anchor: 'left', tags: [`czesc${i + 1}`] },
  ));
  const box = (i: number): Vec3[] => {
    const yt = Y0 - i * DY + 0.5, yb = Y0 - i * DY - 1.3, x0 = X - 0.2, x1 = 2.2;
    return [[x0, yb, 0.2], [x1, yb, 0.2], [x1, yt, 0.2], [x0, yt, 0.2], [x0, yb, 0.2]];
  };
  return [
    { kind: 'labels', id: 'r-raport', items },
    { kind: 'lines', id: 'r-ramki', series: current.length ? current.map((i) => ({ key: `r${i}`, points: box(i - 1), color: 'accent' as ColorRole, width: 2 })) : [{ key: 'pusta', points: box(0), color: 'accent', width: 2, opacity: 0 }] },
  ];
}

// ── „co widzi czytelnik” ──
export interface PanelRow { text: string; kind: 'label' | 'value' | 'note'; color?: ColorRole; boxed?: boolean }
export const row = (text: string, kind: PanelRow['kind'] = 'note', color?: ColorRole, boxed?: boolean): PanelRow => ({ text, kind, color, boxed });
export function panelActors(rows: readonly PanelRow[], title = 'co widzi czytelnik'): ActorSpec[] {
  const X = 2.75, Y0 = 7.4, DY = 0.9;
  const items: LabelItem[] = [{ key: 'tytul', pos: [X, Y0 + 1.1, 0.3], text: title, style: 'title', anchor: 'left' }];
  const series: LineSeries[] = [];
  rows.forEach((r, i) => {
    const yy = Y0 - i * DY;
    items.push({ key: `w${i}`, pos: [X, yy, 0.3], text: r.text, style: r.kind === 'value' ? 'value' : r.kind === 'label' ? 'muted' : 'normal', color: r.color, anchor: 'left' });
    if (r.boxed) series.push({ key: `ramka${i}`, points: [[X - 0.15, yy - 0.42, 0.2], [10.85, yy - 0.42, 0.2], [10.85, yy + 0.42, 0.2], [X - 0.15, yy + 0.42, 0.2], [X - 0.15, yy - 0.42, 0.2]], color: 'orange', width: 2 });
  });
  if (!series.length) series.push({ key: 'brak', points: [[X, Y0, 0], [X, Y0, 0]], color: 'orange', opacity: 0 });
  return [{ kind: 'labels', id: 'c-panel', items }, { kind: 'lines', id: 'c-ramki', series }];
}

export const scene = (actors: ActorSpec[], caption: string, camera: CameraSpec = CAM): SceneSpec => ({ camera, actors, caption });
