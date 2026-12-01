/**
 * Lekcja 11.14 — scena płaska (ortho): „teczka sprawdzianów”. Po lewej wykres bieżącego sprawdzianu
 * (szereg z kropkami: przed blue, po orange, przedłużona linia accent przerywana, pas blueSoft, data buildu ink),
 * siatka okien, wykres dawka–efekt, mapa ukrytej cechy, kafelki 100 światów albo dziesięć metryk placebo.
 * Po prawej kolumna sześciu kart (accent = przeszedł, orange obwiedziony = zawiódł, neutral = nie da się, grid = czeka).
 */
import { fmtFixed, fmtNum, fmtSigned, plural } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { AFTER_W, BEFORE_W, BUILD, BUILD_DOSE, COUNTER_EFFECTS, COUNTER_FIT, DAYS, DEPLOY, DOSES, DOSE_EFFECTS, DOSE_FIT, HW_BIAS, HW_GAP, HW_SHIFT, MAP_IMB, MAP_STR, NEED_1MS, NEED_ULTRA, SHOWN, TRAIT_MS, ULTRA_MS, WEEK, gridRange, rnd, type Cell, type Checks, type Fit } from './model';

export interface Frame { w: number; h: number }
export const F_STEP: Frame = { w: 22, h: (22 * 631) / 684 };
export const F_TRAP: Frame = { w: 22, h: (22 * 450) / 667 };
export const F_TASK: Frame = { w: 22, h: (22 * 470) / 624 };

export type CardStatus = 'czeka' | 'przeszedł' | 'zawiódł' | 'brak' | 'rachunek';
export interface Card { title: string; line: string; note: string; status: CardStatus }
const CARD_LOOK: Record<CardStatus, { color: Color; opacity: number }> = {
  czeka: { color: 'grid', opacity: 0.25 }, przeszedł: { color: 'accent', opacity: 0.22 }, zawiódł: { color: 'orange', opacity: 0.22 },
  brak: { color: 'neutral', opacity: 0.3 }, rachunek: { color: 'accent', opacity: 0.12 },
};

export interface SeriesRow { y: readonly number[]; f: Fit; title: string; digits: number; unit: string; hide?: boolean }
export type Panel =
  | { kind: 'series'; rows: SeriesRow[] }
  | { kind: 'fake'; jumps: readonly number[]; actual: number }
  | { kind: 'grid'; cells: readonly Cell[]; naive: readonly number[] }
  | { kind: 'dose'; counter: boolean }
  | { kind: 'map' }
  | { kind: 'worlds'; flags: readonly boolean[]; total: number }
  | { kind: 'metrics'; rows: ReadonlyArray<{ name: string; z: number; pass: boolean }>; onlyPass: boolean; k: number };

interface Box { x0: number; x1: number; y0: number; y1: number }
const f2 = (x: number): string => fmtFixed(x, 2);

function domainOf(vals: number[], pad: number): [number, number] {
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const step = 10 ** Math.floor(Math.log10(span)) / 2;
  return [Math.floor((lo - pad * span) / step) * step, Math.ceil((hi + pad * span) / step) * step];
}
const scale = (v: number, [a, b]: [number, number], p0: number, p1: number): number => p0 + ((Math.min(b, Math.max(a, v)) - a) / (b - a)) * (p1 - p0);
const rect = (x0: number, x1: number, y0: number, y1: number, z: number): Vec3[] => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [x0, y0, z]];

function seriesActors(rows: SeriesRow[], B: Box): { actors: ActorSpec[]; labels: LabelItem[] } {
  const actors: ActorSpec[] = [], labels: LabelItem[] = [];
  const gap = 1.9, rh = (B.y1 - B.y0 - gap * (rows.length - 1)) / rows.length;
  const xOf = (t: number): number => B.x0 + ((B.x1 - B.x0) * t) / (DAYS - 1), w = (B.x1 - B.x0) / (DAYS - 1), xb = xOf(DEPLOY - 0.5);
  rows.forEach((row, i) => {
    const top = B.y1 - i * (rh + gap), bot = top - rh, id = `s${i}`;
    const post = Array.from({ length: DAYS - DEPLOY }, (_, j) => DEPLOY + j);
    const dom = domainOf([...row.y, ...post.map((t) => row.f.cf[t] + row.f.band[t]), ...post.map((t) => row.f.cf[t] - row.f.band[t])], 0.08);
    const yOf = (v: number): number => scale(v, dom, bot, top);
    actors.push({ kind: 'axis', id: `${id}-os`, from: [B.x0 - 0.3, bot, 0], to: [B.x0 - 0.3, top, 0], ticks: axisTicks(dom, 3, (v) => fmtNum(v, 2)), tickDir: [-1, 0, 0], title: row.title });
    actors.push({ kind: 'lines', id: `${id}-build`, series: [{ key: 'b', points: [[xb, bot, 0.05], [xb, top, 0.05]], color: 'ink', width: 1.5, dashed: true }] });
    actors.push({ kind: 'blocks', id: `${id}-pas`, shape: 'box', items: post.map((t) => {
      const lo = yOf(row.f.cf[t] - row.f.band[t]), hi = yOf(row.f.cf[t] + row.f.band[t]);
      return { key: `p${t}`, pos: [xOf(t), (lo + hi) / 2, -0.05], size: [w, Math.max(0.01, hi - lo), 0.02], color: 'blueSoft', opacity: 0.4 };
    }) });
    actors.push({ kind: 'lines', id: `${id}-linia`, series: [{ key: 'ext', points: [DEPLOY - 1, ...post].map((t) => [xOf(t), yOf(row.f.cf[t]), 0.1] as Vec3), color: 'accent', width: 3, dashed: true }] });
    actors.push({ kind: 'blocks', id: `${id}-kropki`, shape: 'sphere', items: row.y.map((v, t) => ({
      key: `d${t}`, pos: [xOf(t), yOf(v), 0.2], size: 0.16, color: (t < DEPLOY ? 'blue' : 'orange') as Color, info: `dzień ${t}: ${fmtFixed(v, row.digits)} ${row.unit}`,
    })) });
    labels.push({ key: `${id}-build`, pos: [xb, bot + 0.3, 0.3], text: `build ${BUILD}`, anchor: 'right', style: 'muted' });
    if (!row.hide) labels.push(
      { key: `${id}-skok`, pos: [B.x1, top - 0.3, 0.3], text: `skok ${fmtSigned(row.f.level, row.digits)} ${row.unit}`, anchor: 'right', style: 'value', color: 'accent' },
      { key: `${id}-przedzial`, pos: [B.x1, top - 0.95, 0.3], text: `przedział ${fmtSigned(row.f.lo, row.digits)} … ${fmtSigned(row.f.hi, row.digits)}`, anchor: 'right', style: 'muted' },
    );
    if (i === rows.length - 1) {
      const ticks: AxisTick[] = [];
      for (let k = 0; k * WEEK + 3 <= DAYS - 1; k++) ticks.push({ t: (k * WEEK + 3) / (DAYS - 1), label: `${k + 1}` });
      actors.push({ kind: 'axis', id: 'os-tydzien', from: [B.x0, bot - 0.3, 0], to: [B.x1, bot - 0.3, 0], ticks, tickDir: [0, -1, 0], title: 'tydzień' });
    }
  });
  return { actors, labels };
}

const FAKE_RANGE: [number, number] = [-1.5, 1.5], FAKE_BINS = 30;
function fakeActors(jumps: readonly number[], actual: number, B: Box): { actors: ActorSpec[]; labels: LabelItem[] } {
  const y0 = B.y0 + 0.4, xOf = (v: number): number => scale(v, FAKE_RANGE, B.x0, B.x1), bw = (B.x1 - B.x0) / FAKE_BINS, d = Math.min(0.34, bw * 0.85);
  const stack = new Array<number>(FAKE_BINS).fill(0);
  const dots: BlockItem[] = jumps.map((j, i) => {
    const b = Math.min(FAKE_BINS - 1, Math.max(0, Math.floor(((j - FAKE_RANGE[0]) / (FAKE_RANGE[1] - FAKE_RANGE[0])) * FAKE_BINS)));
    const h = stack[b]++;
    return { key: `f${i}`, pos: [B.x0 + (b + 0.5) * bw, y0 + d * 0.6 + h * d * 1.1, 0.2], size: d, color: 'neutral', info: `fałszywa data ${i + 5}: skok ${fmtSigned(j, 2)} ms` };
  });
  const top = y0 + Math.max(4, Math.max(...stack) + 2) * d * 1.1 + 1.2, xa = xOf(actual), xm = xOf(-actual);
  return {
    actors: [
      { kind: 'axis', id: 'fake-os', from: [B.x0, y0, 0], to: [B.x1, y0, 0], ticks: axisTicks(FAKE_RANGE, 6, (v) => fmtNum(v, 1)), tickDir: [0, -1, 0], title: 'skok przy fałszywej dacie [ms]' },
      { kind: 'blocks', id: 'fake-kropki', shape: 'sphere', items: dots },
      { kind: 'lines', id: 'fake-linie', series: [
        { key: 'prawdziwy', points: [[xa, y0, 0.1], [xa, top, 0.1]], color: 'accent', width: 3 },
        { key: 'lustro', points: [[xm, y0, 0.1], [xm, top, 0.1]], color: 'accent', width: 2, dashed: true },
      ] },
    ],
    labels: [
      { key: 'fake-prawdziwy', pos: [xa, top + 0.35, 0.3], text: `prawdziwy skok ${f2(actual)} ms`, anchor: 'left', style: 'value', color: 'accent' },
      { key: 'fake-lustro', pos: [xm, top - 0.4, 0.3], text: `ta sama wielkość: ${fmtSigned(-actual, 2)}`, anchor: 'right', style: 'muted' },
      { key: 'fake-opis', pos: [B.x0, B.y1 - 0.3, 0.3], text: `${jumps.length} fałszywych dat w okresie „przed”`, anchor: 'left', style: 'muted' },
    ],
  };
}

function gridActors(cells: readonly Cell[], naive: readonly number[], B: Box): { actors: ActorSpec[]; labels: LabelItem[] } {
  const left = B.x0 + 0.3, right = B.x1, top = B.y1 - 0.9, bot = B.y0 + 2.2;
  const cw = (right - left) / AFTER_W.length, chh = (top - bot) / BEFORE_W.length;
  const labels: LabelItem[] = [];
  const tiles: BlockItem[] = cells.map((c) => {
    const i = BEFORE_W.indexOf(c.before as (typeof BEFORE_W)[number]), j = AFTER_W.indexOf(c.after as (typeof AFTER_W)[number]);
    const cx = left + (j + 0.5) * cw, cy = top - (i + 0.5) * chh;
    labels.push(
      { key: `k${i}-${j}`, pos: [cx, cy + 0.3, 0.3], text: f2(c.level), style: 'value' },
      { key: `k${i}-${j}-pm`, pos: [cx, cy - 0.45, 0.3], text: `± ${f2(c.half)}`, style: 'muted' },
    );
    return { key: `k${i}-${j}`, pos: [cx, cy, 0], size: [cw * 0.94, chh * 0.92, 0.02], color: c.zero ? 'blueSoft' : 'blue', opacity: c.zero ? 0.45 : 0.4, info: `przed ${c.before} dni, po ${c.after} dni: ${f2(c.lo)} … ${f2(c.hi)} ms` };
  });
  BEFORE_W.forEach((b, i) => labels.push({ key: `r${i}`, pos: [left - 0.15, top - (i + 0.5) * chh, 0.3], text: `przed ${b} dni`, anchor: 'right' }));
  AFTER_W.forEach((a, j) => labels.push(
    { key: `c${j}`, pos: [left + (j + 0.5) * cw, top + 0.45, 0.3], text: `po ${a} dni`, style: 'title' },
    { key: `n${j}`, pos: [left + (j + 0.5) * cw, bot - 0.6, 0.3], text: `naiwnie ±${a} dni`, style: 'muted' },
    { key: `n${j}-v`, pos: [left + (j + 0.5) * cw, bot - 1.3, 0.3], text: f2(naive[j]), style: 'value', color: 'orange' },
  ));
  return { actors: [{ kind: 'blocks', id: 'grid-kafelki', shape: 'box', items: tiles }], labels };
}

const DOSE_Y: [number, number] = [-1.5, 0.2];
function doseActors(counter: boolean, B: Box): { actors: ActorSpec[]; labels: LabelItem[] } {
  const xOf = (d: number): number => scale(d, [0, 100], B.x0, B.x1), yOf = (v: number): number => scale(v, DOSE_Y, B.y0, B.y1);
  const fit = counter ? COUNTER_FIT : DOSE_FIT, eff = counter ? COUNTER_EFFECTS : DOSE_EFFECTS;
  const mx = DOSES.reduce((a, b) => a + b, 0) / DOSES.length / 100, my = eff.reduce((a, b) => a + b, 0) / eff.length;
  const lineAt = (s: number, d: number): Vec3 => [xOf(d * 100), yOf(my + s * (d - mx)), 0.1];
  return {
    actors: [
      { kind: 'axis', id: 'dose-os-y', from: [B.x0 - 0.3, B.y0, 0], to: [B.x0 - 0.3, B.y1, 0], ticks: axisTicks(DOSE_Y, 4, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'zmiana średniej [ms]' },
      { kind: 'axis', id: 'dose-os-x', from: [B.x0, B.y0 - 0.3, 0], to: [B.x1, B.y0 - 0.3, 0], ticks: [0, 25, 50, 75, 100].map((d) => ({ t: d / 100, label: `${d}%` })), tickDir: [0, -1, 0], title: `odsetek sesji z buildem ${BUILD_DOSE}` },
      { kind: 'lines', id: 'dose-linie', series: [
        { key: 'zero', points: [[B.x0, yOf(0), 0], [B.x1, yOf(0), 0]], color: 'grid', width: 1 },
        { key: 'lo', points: [lineAt(fit.lower, 0), lineAt(fit.lower, 1)], color: 'blueSoft', width: 2, dashed: true },
        { key: 'hi', points: [lineAt(fit.upper, 0), lineAt(fit.upper, 1)], color: 'blueSoft', width: 2, dashed: true },
        { key: 'prosta', points: [[xOf(0), yOf(fit.intercept), 0.12], [xOf(100), yOf(fit.intercept + fit.slope), 0.12]], color: 'accent', width: 3 },
      ] },
      { kind: 'blocks', id: 'dose-kropki', shape: 'sphere', items: DOSES.map((d, i) => ({ key: `d${i}`, pos: [xOf(d), yOf(eff[i]), 0.2], size: 0.32, color: (counter ? 'orange' : 'blue') as Color, info: `tydzień ${i + 1}: ${d}% sesji, zmiana ${fmtSigned(eff[i], 2)} ms` })) },
    ],
    labels: [
      { key: 'dose-nachylenie', pos: [B.x1, B.y1 - 0.3, 0.3], text: `nachylenie ${f2(fit.slope)} ms na 100%`, anchor: 'right', style: 'value', color: 'accent' },
      { key: 'dose-przedzial', pos: [B.x1, B.y1 - 1.0, 0.3], text: `przedział ${f2(fit.lower)} … ${fmtSigned(fit.upper, 2)}`, anchor: 'right', style: 'muted' },
      { key: 'dose-zero', pos: [B.x1, B.y1 - 1.6, 0.3], text: `prosta przy 0%: ${f2(fit.intercept)} ms`, anchor: 'right', style: 'muted' },
      { key: 'dose-opis', pos: [B.x0 + 0.2, yOf(-1.5) + 0.4, 0.3], text: counter ? 'kontrprzykład: efekt z innego źródła' : `Taras, build ${BUILD_DOSE}, tygodnie 1–${DOSES.length}`, anchor: 'left', style: 'muted' },
    ],
  };
}

function mapActors(B: Box): { actors: ActorSpec[]; labels: LabelItem[] } {
  const xOf = (d: number): number => scale(d, [0, MAP_IMB], B.x0, B.x1), yOf = (s: number): number => scale(s, [0, MAP_STR], B.y0, B.y1);
  const curveAt = (d: number): number => (SHOWN.THRESH * 100) / d, dMin = (SHOWN.THRESH * 100) / MAP_STR, N = 30;
  const curve: Vec3[] = Array.from({ length: N }, (_, i) => { const d = dMin + ((MAP_IMB - dMin) * i) / (N - 1); return [xOf(d), yOf(curveAt(d)), 0.1]; });
  const cols: BlockItem[] = Array.from({ length: MAP_IMB }, (_, i) => {
    const d = i + 0.5, s = Math.min(MAP_STR, curveAt(d)), y0 = yOf(s), y1 = yOf(MAP_STR);
    return { key: `u${i}`, pos: [xOf(d), (y0 + y1) / 2, -0.05], size: [(B.x1 - B.x0) / MAP_IMB, Math.max(0.005, y1 - y0), 0.02], color: 'orangeSoft', opacity: 0.35 };
  });
  return {
    actors: [
      { kind: 'axis', id: 'map-os-y', from: [B.x0 - 0.3, B.y0, 0], to: [B.x0 - 0.3, B.y1, 0], ticks: axisTicks([0, MAP_STR], 7, (v) => fmtNum(v, 0)), tickDir: [-1, 0, 0], title: 'siła cechy [ms]' },
      { kind: 'axis', id: 'map-os-x', from: [B.x0, B.y0 - 0.3, 0], to: [B.x1, B.y0 - 0.3, 0], ticks: axisTicks([0, MAP_IMB], 4, (v) => fmtNum(v, 0)), tickDir: [0, -1, 0], title: 'nierównowaga [punkty procentowe]' },
      { kind: 'blocks', id: 'map-upada', shape: 'box', items: cols },
      { kind: 'lines', id: 'map-krzywa', series: [{ key: 'k', points: curve, color: 'accent', width: 3 }] },
      { kind: 'blocks', id: 'map-punkty', shape: 'sphere', items: [
        { key: 'ultra', pos: [xOf(NEED_ULTRA), yOf(ULTRA_MS), 0.2], size: 0.34, color: 'orange', info: `ultra: ${ULTRA_MS} ms × ${NEED_ULTRA} punktów` },
        { key: 'sprzet', pos: [xOf(HW_SHIFT), yOf(HW_GAP), 0.2], size: 0.34, color: 'blue', info: `słaby sprzęt: ${fmtNum(HW_GAP, 1)} ms × ${HW_SHIFT} punkt` },
      ] },
    ],
    labels: [
      { key: 'map-krzywa', pos: [xOf(MAP_IMB), yOf(curveAt(MAP_IMB)) + 0.45, 0.3], text: `obciążenie = ${f2(SHOWN.THRESH)} ms`, anchor: 'right', color: 'accent', style: 'value' },
      { key: 'map-upada', pos: [xOf(MAP_IMB * 0.75), yOf(MAP_STR * 0.85), 0.3], text: 'wniosek upada', style: 'title' },
      { key: 'map-stoi', pos: [xOf(MAP_IMB * 0.3), yOf(MAP_STR * 0.07), 0.3], text: 'wniosek stoi', style: 'title' },
      { key: 'map-ultra', pos: [xOf(NEED_ULTRA) + 0.3, yOf(ULTRA_MS) + 0.35, 0.3], text: `ultra ${ULTRA_MS} ms: ${NEED_ULTRA} pkt`, anchor: 'left', color: 'orange' },
      { key: 'map-sprzet', pos: [xOf(HW_SHIFT) + 0.3, yOf(HW_GAP), 0.3], text: `sprzęt: ${f2(HW_BIAS)} ms`, anchor: 'left', color: 'blue' },
      { key: 'map-1ms', pos: [B.x1, yOf(TRAIT_MS) - 0.45, 0.3], text: `${TRAIT_MS} ms: ${NEED_1MS} pkt, poza mapą →`, anchor: 'right', style: 'muted' },
    ],
  };
}

function worldsActors(flags: readonly boolean[], total: number, B: Box): { actors: ActorSpec[]; labels: LabelItem[] } {
  const side = Math.ceil(Math.sqrt(total)), top = B.y1 - 0.9, size = Math.min((B.x1 - B.x0) / side, (top - B.y0) / side);
  const x0 = (B.x0 + B.x1) / 2 - (side * size) / 2;
  const tiles: BlockItem[] = Array.from({ length: total }, (_, i) => {
    const done = i < flags.length, bad = done && flags[i];
    return { key: `w${i}`, pos: [x0 + ((i % side) + 0.5) * size, top - (Math.floor(i / side) + 0.5) * size, 0], size: [size * 0.86, size * 0.86, 0.02], color: (!done ? 'grid' : bad ? 'orange' : 'blue') as Color, opacity: done ? 0.6 : 0.25, info: done ? `świat ${i + 1}: ${bad ? 'co najmniej jedna karta zawiodła' : 'wszystkie karty przeszły'}` : `świat ${i + 1}: jeszcze nie policzony` };
  });
  return { actors: [{ kind: 'blocks', id: 'swiaty', shape: 'box', items: tiles }], labels: [{ key: 'swiaty-opis', pos: [B.x0, B.y1 - 0.3, 0.3], text: 'kafelek = świat bez zakłóceń', anchor: 'left', style: 'muted' }] };
}

const Z_RANGE: [number, number] = [-5, 3];
function metricsActors(rows: ReadonlyArray<{ name: string; z: number; pass: boolean }>, onlyPass: boolean, k: number, B: Box): { actors: ActorSpec[]; labels: LabelItem[] } {
  const x0 = B.x0 + 2.6, xOf = (z: number): number => scale(z, Z_RANGE, x0, B.x1), rh = (B.y1 - 0.6 - B.y0) / rows.length;
  const yOf = (i: number): number => B.y1 - 0.6 - (i + 0.5) * rh;
  return {
    actors: [
      { kind: 'axis', id: 'm-os', from: [x0, B.y0, 0], to: [B.x1, B.y0, 0], ticks: axisTicks(Z_RANGE, 8, (v) => fmtNum(v, 0)), tickDir: [0, -1, 0], title: 'skok metryki w błędach' },
      { kind: 'plane', id: 'm-pas', center: [(xOf(-k) + xOf(k)) / 2, (B.y0 + B.y1 - 0.6) / 2, -0.05], size: [xOf(k) - xOf(-k), B.y1 - 0.6 - B.y0], normal: 'z', color: 'blueSoft', opacity: 0.3 },
      { kind: 'blocks', id: 'm-kropki', shape: 'sphere', items: rows.map((r, i) => ({ key: `m${i}`, pos: [xOf(r.z), yOf(i), 0.2], size: 0.32, color: (r.pass ? 'blue' : 'orange') as Color, opacity: onlyPass && !r.pass ? 0 : 1, info: `${r.name}: ${fmtSigned(r.z, 1)} błędu` })) },
    ],
    labels: [
      ...rows.map((r, i): LabelItem => ({ key: `m${i}`, pos: [x0 - 0.2, yOf(i), 0.3], text: r.name, anchor: 'right', opacity: onlyPass && !r.pass ? 0 : 1 })),
      { key: 'm-pas', pos: [xOf(0), B.y1 - 0.3, 0.3], text: `przechodzi: |skok| ≤ ${fmtNum(k, 1)} ${plural(k, 'błąd', 'błędy', 'błędów', 'błędu')}`, style: 'muted' },
    ],
  };
}

function cardActors(cards: readonly Card[], current: number | null, f: Frame): { actors: ActorSpec[]; labels: LabelItem[] } {
  const x0 = f.w / 2 - 6.3, x1 = f.w / 2 - 0.2, top = f.h / 2 - 0.3, bot = -f.h / 2 + 0.3, ch = (top - bot) / cards.length, gap = 0.22;
  const ls = Math.min(0.72, ch * 0.28);
  const actors: ActorSpec[] = [], labels: LabelItem[] = [];
  cards.forEach((c, i) => {
    const y1 = top - i * ch, y0 = y1 - ch + gap, look = CARD_LOOK[c.status];
    actors.push({ kind: 'plane', id: `karta-${i}`, center: [(x0 + x1) / 2, (y0 + y1) / 2, -0.1], size: [x1 - x0, y1 - y0], normal: 'z', color: look.color, opacity: look.opacity, outline: c.status !== 'brak' });
    const ly = y1 - ls * 0.65;
    labels.push(
      { key: `k${i}-t`, pos: [x0 + 0.1, ly, 0.3], text: c.title, anchor: 'left', style: 'title', keepLit: true },
      { key: `k${i}-w`, pos: [x0 + 0.1, ly - ls, 0.3], text: c.line, anchor: 'left' },
      { key: `k${i}-s`, pos: [x0 + 0.1, ly - 2 * ls, 0.3], text: c.note, anchor: 'left', style: 'muted', color: c.status === 'zawiódł' ? 'orange' : undefined },
    );
  });
  const i = current ?? 0, y1 = top - i * ch, y0 = y1 - ch + gap;
  actors.push({ kind: 'lines', id: 'karta-biezaca', series: [{ key: 'r', points: rect(x0 - 0.06, x1 + 0.06, y0 - 0.06, y1 + 0.06, 0), color: 'highlight', width: 3, opacity: current === null ? 0 : 1 }] });
  return { actors, labels };
}

/** Cała scena: panel po lewej (albo na całą szerokość, gdy cards = null) i kolumna kart. */
export function teczkaScene(f: Frame, panel: Panel, cards: readonly Card[] | null, current: number | null, caption: string): SceneSpec {
  const B: Box = { x0: -f.w / 2 + 3.3, x1: cards ? f.w / 2 - 7.0 : f.w / 2 - 0.8, y0: -f.h / 2 + 2.6, y1: f.h / 2 - 1.4 };
  const part = panel.kind === 'series' ? seriesActors(panel.rows, B)
    : panel.kind === 'fake' ? fakeActors(panel.jumps, panel.actual, B)
    : panel.kind === 'grid' ? gridActors(panel.cells, panel.naive, B)
    : panel.kind === 'dose' ? doseActors(panel.counter, B)
    : panel.kind === 'map' ? mapActors(B)
    : panel.kind === 'worlds' ? worldsActors(panel.flags, panel.total, B)
    : metricsActors(panel.rows, panel.onlyPass, panel.k, B);
  const actors = [...part.actors], labels = [...part.labels];
  if (cards) { const c = cardActors(cards, current, f); actors.push(...c.actors); labels.push(...c.labels); }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const camera: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w };
  return { camera, actors, caption };
}

// ── karty teczki z wyników sprawdzianów ──
export const CARD_TITLES = ['fałszywa data', 'metryki placebo', 'grupa placebo: Hol', 'długość okna', 'ukryta cecha', 'dawka–efekt'] as const;
export const THREATS = ['sprawdza: metodę', 'pomiar, ruch, serwer', 'zdarzenie współbieżne', 'wybór analityka', 'skład graczy', 'czy przyczyna działa'] as const;
/** Zapas wniosku na ukrytą cechę z pokazanych liczb: |skok| − mnożnik × błąd. */
export const marginOf = (f: Fit): number => rnd(Math.abs(rnd(f.level, 2)) - rnd(f.tq, 2) * rnd(f.seAdj, 2), 2);
export function cardsFor(ch: Checks, done: number): Card[] {
  const st = (ok: boolean): CardStatus => (ok ? 'przeszedł' : 'zawiódł'), word = (ok: boolean): string => (ok ? 'przeszedł' : 'zawiódł');
  const [hi, lo] = gridRange(ch.grid), m = marginOf(ch.main), both = ch.pass.ladowanie && ch.pass.sesje, none = !ch.pass.ladowanie && !ch.pass.sesje;
  const full: Card[] = [
    { title: CARD_TITLES[0], line: `p = ${fmtFixed(ch.fake.p, 3)}`, note: word(ch.pass.data), status: st(ch.pass.data) },
    { title: CARD_TITLES[1], line: `${fmtSigned(ch.load.level, 2)} s; sesje ${fmtSigned(ch.sess.level, 1)}`, note: both ? 'obie przeszły' : none ? 'obie zawiodły' : 'jedna zawiodła', status: st(both) },
    { title: CARD_TITLES[2], line: `skok ${fmtSigned(ch.hol.level, 2)} ms`, note: word(ch.pass.hol), status: st(ch.pass.hol) },
    { title: CARD_TITLES[3], line: `od ${f2(hi)} do ${f2(lo)}`, note: word(ch.pass.okno), status: st(ch.pass.okno) },
    m > 0
      ? { title: CARD_TITLES[4], line: `próg ${f2(m)} ms`, note: `ultra: ${fmtNum(rnd((m / ULTRA_MS) * 100, 0), 0)} pkt`, status: 'rachunek' }
      : { title: CARD_TITLES[4], line: 'brak zapasu', note: 'wniosek nie stoi', status: 'zawiódł' },
    { title: CARD_TITLES[5], line: 'nie da się', note: 'wdrożenie jednego dnia', status: 'brak' },
  ];
  return full.map((c, i) => (i < done ? c : { title: c.title, line: done < 0 ? '…' : THREATS[i], note: 'czeka', status: 'czeka' }));
}
