/**
 * Lekcja 7.2 — budowa sceny. Lewa część: jeden eksperyment (histogram tasowań), taniec wartości p
 * albo dzwon różnic. Prawa część: histogram wartości p (20 koszyków po 0,05).
 * Te same id aktorów we wszystkich obrazach (animacje bez migania).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, binCounts, logAxisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { ALPHA, BINS, DANCE_N, MANY_TESTS, BIN_WIDTH, DANCE_MIN, EFFECT, EXPERIMENTS, POWER, P_REPORTED, SIZES, SMALL_EFFECT, pDigits, seDiff, sizeRow, stepNo, type Experiment } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22.2, viewWidth: 24 };

const BASE = -7;
const TOP = 6;
const TITLE_Y = 9.6;
const LX0 = -11;
const LX1 = -3.6;
const RX0 = -0.4;
const RX1 = 11;
const DIFF_MAX = 4;
const DIFF_BINS = 32;
const LEFT_H = 6;
const LEFT_COUNT_MAX = 32;

const lxOf = (d: number): number => LX0 + ((Math.max(-DIFF_MAX, Math.min(DIFF_MAX, d)) + DIFF_MAX) / (2 * DIFF_MAX)) * (LX1 - LX0);
const rxOf = (p: number): number => RX0 + p * (RX1 - RX0);
const logXOf = (p: number): number => LX0 + ((Math.log10(Math.max(DANCE_MIN, Math.min(1, p))) - Math.log10(DANCE_MIN)) / -Math.log10(DANCE_MIN)) * (LX1 - LX0);
const LCX = (LX0 + LX1) / 2;
const RCX = (RX0 + RX1) / 2;

/** Liczba ms w podpisach różnic (2 miejsca), wartość p (3 miejsca albo jedna cyfra znacząca). */
export const fmtMs = (x: number): string => `${fmtFixed(x, 2)} ms`;
export function fmtPv(p: number): string {
  const d = pDigits(p);
  if (d <= 12) return fmtFixed(p, d);
  // bardzo małe p (np. 3 × 10⁻¹³): jedna cyfra znacząca, zapis dziesiętny bez notacji wykładniczej
  const digit = Math.min(9, Math.max(1, Math.round(p * 10 ** d)));
  return `0,${'0'.repeat(d - 1)}${digit}`;
}

// ───────────────────────────── wejście ─────────────────────────────

export type Left =
  | { kind: 'tasowania'; exp: Experiment; title: string; grow?: number; marker?: boolean }
  | { kind: 'taniec'; ps: ArrayLike<number>; shown: number }
  | { kind: 'dzwon'; n: number; effect: number; p: number }
  | { kind: 'pusto' };

export interface Layer {
  key: string;
  ps: ArrayLike<number>;
  count: number;
  color: Color;
}

export interface Right {
  /** Warstwy od dołu (niebieska pod pomarańczową). */
  layers: Layer[];
  alpha: number;
  /** Stała skala osi pionowej (na czas animacji); domyślnie z danych. */
  yMax?: number;
  /** Krok 2: pojedynczy klocek spada z góry (0 = u góry, 1 = na miejscu). */
  drop?: number;
  /** Pułapka 3: podświetl koszyki z p ≥ alpha. */
  misses?: boolean;
  /** Podpis nad pierwszym koszykiem (np. „p < 0,05: 43”); null = bez. */
  alarmText?: string | null;
}

export interface SceneInput {
  left: Left;
  right: Right;
  caption: string;
  overlays?: OverlaySpec[];
  emphasize?: string[];
}

// ───────────────────────────── pomocnicze ─────────────────────────────

/** Górna granica osi pionowej: najbliższa „okrągła” kreska ≥ największy koszyk. */
export function niceMax(maxCount: number): number {
  const top = Math.max(4, maxCount);
  const ticks = niceTicks(0, top, 4);
  const last = ticks[ticks.length - 1];
  if (last >= top) return last;
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : top;
  return last + step;
}

export function layerBins(layers: readonly Layer[]): number[][] {
  return layers.map((l) => binCounts(l.ps, { min: 0, max: 1, bins: BINS, count: l.count }));
}

export function rightMax(layers: readonly Layer[]): number {
  const bins = layerBins(layers);
  let m = 0;
  for (let b = 0; b < BINS; b++) m = Math.max(m, bins.reduce((s, c) => s + c[b], 0));
  return niceMax(m);
}

function leftActors(left: Left, labels: LabelItem[]): ActorSpec[] {
  const bars: BlockItem[] = [];
  const dots: BlockItem[] = [];
  const marks: Array<{ key: string; points: Vec3[]; color: Color; width?: number; dashed?: boolean; tags?: string[] }> = [];
  const bell: Array<{ key: string; points: Vec3[]; color: Color; width?: number; tags?: string[] }> = [];
  let axis: ActorSpec;
  if (left.kind === 'taniec') {
    axis = { kind: 'axis', id: 'l-os', from: [LX0, BASE, 0], to: [LX1, BASE, 0], ticks: logAxisTicks([DANCE_MIN, 1], 3, (v) => fmtNum(v, 4)), title: 'wartość p (skala logarytmiczna)' };
    const n = Math.min(left.shown, left.ps.length);
    let below = 0;
    for (let i = 0; i < n; i++) {
      const p = left.ps[i];
      if (p < ALPHA) below++;
      dots.push({ key: `d${i}`, pos: [logXOf(p), BASE + 0.7 + i * 0.55, 0.1], size: 0.42, color: 'orange', glow: p < ALPHA, tags: p < ALPHA ? ['istotne'] : ['taniec'], info: `powtórzenie ${i + 1}: p = ${fmtPv(p)}` });
    }
    marks.push({ key: 'prog', points: [[logXOf(ALPHA), BASE, 0.05], [logXOf(ALPHA), BASE + 11.8, 0.05]], color: 'ink', dashed: true, width: 2 });
    labels.push({ key: 'tl', pos: [LCX, TITLE_Y, 0.2], text: `taniec: ${fmtCount(left.ps.length || DANCE_N, 'powtórzenie', 'powtórzenia', 'powtórzeń')}`, style: 'title' });
    labels.push({ key: 'lp', pos: [LCX, BASE + 12.5, 0.2], text: n > 0 ? `p < ${fmtNum(ALPHA)}: ${fmtInt(below)} z ${fmtInt(n)}` : `p < ${fmtNum(ALPHA)}: —`, style: 'value', color: 'accent', tags: ['istotne'] });
  } else if (left.kind === 'dzwon') {
    const se = seDiff(left.n);
    axis = { kind: 'axis', id: 'l-os', from: [LX0, BASE, 0], to: [LX1, BASE, 0], ticks: axisTicks([-DIFF_MAX, DIFF_MAX], 4, (v) => fmtNum(v)), title: 'różnica średnich [ms]' };
    const pts: Vec3[] = [[LX0, BASE, 0]];
    for (let i = 0; i <= 80; i++) {
      const z = -4 + i * 0.1;
      const x = Math.max(-DIFF_MAX, Math.min(DIFF_MAX, z * se));
      pts.push([lxOf(x), BASE + LEFT_H * Math.exp((-z * z) / 2), 0]);
    }
    pts.push([LX1, BASE, 0]);
    bell.push({ key: 'dzwon', points: pts, color: 'blue', width: 2, tags: ['dzwon'] });
    marks.push({ key: 'obs', points: [[lxOf(left.effect), BASE, 0.1], [lxOf(left.effect), BASE + LEFT_H + 0.8, 0.1]], color: 'accent', width: 3, tags: ['wynik'] });
    labels.push({ key: 'tl', pos: [LCX, TITLE_Y, 0.2], text: `${fmtInt(left.n)} + ${fmtInt(left.n)} sesji, z dzwonu`, style: 'title' });
    labels.push({ key: 'lo', pos: [LCX, BASE + LEFT_H + 2.6, 0.2], text: `różnica ${fmtNum(left.effect)} ms`, style: 'value', color: 'accent', tags: ['wynik'] });
    labels.push({ key: 'lp', pos: [LCX, BASE + LEFT_H + 1.5, 0.2], text: `p = ${fmtPv(left.p)}`, style: 'value', color: 'accent', tags: ['wynik'] });
  } else {
    axis = { kind: 'axis', id: 'l-os', from: [LX0, BASE, 0], to: [LX1, BASE, 0], ticks: axisTicks([-DIFF_MAX, DIFF_MAX], 4, (v) => fmtNum(v)), title: 'różnica z tasowania [ms]' };
    if (left.kind === 'tasowania') {
      const shown = Math.round((left.grow ?? 1) * left.exp.diffs.length);
      const counts = binCounts(left.exp.diffs, { min: -DIFF_MAX, max: DIFF_MAX, bins: DIFF_BINS, count: shown });
      const w = (LX1 - LX0) / DIFF_BINS;
      counts.forEach((c, b) => {
        if (c === 0) return;
        const h = (Math.min(c, LEFT_COUNT_MAX) / LEFT_COUNT_MAX) * LEFT_H;
        bars.push({ key: `t${b}`, pos: [LX0 + (b + 0.5) * w, BASE + h / 2, 0], size: [w * 0.92, h, 0.2], color: 'blue', tags: ['tasowania'], info: `${fmtInt(c)} tasowań` });
      });
      if (left.marker !== false) {
        const x = lxOf(left.exp.observed);
        marks.push({ key: 'obs', points: [[x, BASE, 0.15], [x, BASE + LEFT_H + 0.8, 0.15]], color: 'accent', width: 3, tags: ['wynik'] });
        labels.push({ key: 'lo', pos: [LCX, BASE + LEFT_H + 2.6, 0.2], text: `różnica ${fmtMs(left.exp.observed)}`, style: 'value', color: 'accent', tags: ['wynik'] });
        labels.push({ key: 'lp', pos: [LCX, BASE + LEFT_H + 1.5, 0.2], text: `p = ${fmtPv(left.exp.pValue)}`, style: 'value', color: 'accent', tags: ['wynik'] });
      }
      labels.push({ key: 'tl', pos: [LCX, TITLE_Y, 0.2], text: left.title, style: 'title' });
    }
  }
  return [
    axis,
    { kind: 'blocks', id: 'l-slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'l-kropki', shape: 'sphere', items: dots, glowMinSize: 0.3 },
    { kind: 'lines', id: 'l-dzwon', series: bell },
    { kind: 'lines', id: 'l-znaczniki', series: marks },
  ];
}

function rightActors(right: Right, labels: LabelItem[]): ActorSpec[] {
  const bins = layerBins(right.layers);
  const yMax = right.yMax ?? rightMax(right.layers);
  const unit = (TOP - BASE) / yMax;
  const w = (RX1 - RX0) / BINS;
  const items: BlockItem[] = [];
  const stack = new Array<number>(BINS).fill(0);
  const total = right.layers.reduce((s, l) => s + Math.min(l.count, l.ps.length), 0);
  right.layers.forEach((layer, li) => {
    bins[li].forEach((c, b) => {
      if (c === 0) return;
      const lo = b * BIN_WIDTH;
      const sig = lo + BIN_WIDTH <= right.alpha + 1e-9;
      const miss = right.misses === true && lo >= right.alpha - 1e-9;
      const h = c * unit;
      let y = BASE + stack[b] * unit + h / 2;
      if (right.drop !== undefined && total === 1) y += (1 - right.drop) * (TOP - BASE - h);
      items.push({
        key: `${layer.key}${b}`, pos: [rxOf(lo + BIN_WIDTH / 2), y, 0], size: [w * 0.9, h, 0.25], color: layer.color, glow: sig,
        tags: [layer.key, ...(sig ? ['istotne'] : []), ...(miss ? ['przeoczone'] : [])],
        info: `p od ${fmtNum(lo)} do ${fmtNum(lo + BIN_WIDTH)}: ${fmtInt(c)}`,
      });
      stack[b] += c;
    });
  });
  const lines: Array<{ key: string; points: Vec3[]; color: Color; width?: number; dashed?: boolean; tags?: string[] }> = [];
  const ax = rxOf(Math.min(1, right.alpha));
  lines.push({ key: 'prog', points: [[rxOf(0), BASE, 0.3], [rxOf(0), TOP, 0.3], [ax, TOP, 0.3], [ax, BASE, 0.3]], color: 'ink', dashed: true, width: 2, tags: ['istotne'] });
  const flat = total / BINS;
  const fy = BASE + Math.min(flat * unit, TOP - BASE);
  lines.push({ key: 'plasko', points: [[RX0, fy, 0.3], [RX1, fy, 0.3]], color: 'ink', dashed: true, width: 1.5, tags: ['plasko'] });
  if (total >= BINS) labels.push({ key: 'rf', pos: [RX1, fy + 0.45, 0.4], text: `poziom płaski: ${fmtNum(flat, 1)}`, style: 'muted', anchor: 'right', tags: ['plasko'] });
  if (right.alarmText) {
    const top0 = BASE + Math.min(stack[0] * unit, TOP - BASE);
    labels.push({ key: 'ra', pos: [RX0 + 0.1, Math.min(top0 + 0.6, TOP + 0.6), 0.4], text: right.alarmText, style: 'value', color: 'accent', anchor: 'left', tags: ['istotne'] });
  }
  labels.push({ key: 'tr', pos: [RCX + 1.2, TITLE_Y, 0.2], text: 'wartości p z wielu eksperymentów', style: 'title' });
  return [
    { kind: 'axis', id: 'r-os-x', from: [RX0, BASE, 0], to: [RX1, BASE, 0], ticks: axisTicks([0, 1], 4, (v) => fmtNum(v, 2)), title: 'wartość p' },
    { kind: 'axis', id: 'r-os-y', from: [RX0 - 0.25, BASE, 0], to: [RX0 - 0.25, TOP, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'liczba eksperymentów' },
    { kind: 'blocks', id: 'r-slupki', shape: 'box', items, glowMinSize: 0.3 },
    { kind: 'lines', id: 'r-linie', series: lines },
  ];
}

export function sceneOf(input: SceneInput): SceneSpec {
  const labels: LabelItem[] = [];
  const actors = [...leftActors(input.left, labels), ...rightActors(input.right, labels)];
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: input.caption, ...(input.overlays ? { overlays: input.overlays } : {}), ...(input.emphasize ? { emphasize: input.emphasize } : {}) };
}

// ───────────────────────────── zadanie 4: słupek istotnych wyników ─────────────────────────────

/** Jeden słupek: istotne prawdziwe (pomarańczowe, na dole) i fałszywe (niebieskie, na górze), kreska progu. */
export function mixBarScene(truePos: number, falsePos: number, target: number, caption: string): SceneSpec {
  const H = 12;
  const y0 = -6;
  const all = truePos + falsePos;
  const share = all > 0 ? truePos / all : 0;
  const ht = Math.max(0.001, share * H);
  const hf = Math.max(0.001, H - ht);
  const ty = y0 + target * H;
  return {
    camera: CAM,
    caption,
    actors: [
      { kind: 'axis', id: 'os', from: [-3.2, y0, 0], to: [-3.2, y0 + H, 0], ticks: axisTicks([0, 1], 4, (v) => `${fmtInt(v * 100)}%`), tickDir: [-1, 0, 0], title: 'część istotnych wyników' },
      { kind: 'blocks', id: 'slupek', shape: 'box', items: [
        { key: 'prawdziwe', pos: [0, y0 + ht / 2, 0], size: [4, ht, 0.3], color: 'orange', tags: ['prawdziwe'] },
        { key: 'falszywe', pos: [0, y0 + ht + hf / 2, 0], size: [4, hf, 0.3], color: 'blue', tags: ['falszywe'] },
      ] },
      { kind: 'lines', id: 'prog', series: [{ key: 'prog', points: [[-2.6, ty, 0.3], [2.6, ty, 0.3]], color: 'ink', dashed: true, width: 2 }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'p', pos: [2.6, y0 + Math.min(ht, H - 1.2) / 2, 0.3], text: `prawdziwe: ${fmtInt(truePos)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['prawdziwe'] },
        { key: 'f', pos: [2.6, y0 + H - 0.4, 0.3], text: `fałszywe: ${fmtInt(falsePos)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['falszywe'] },
        { key: 'cel', pos: [-2.6, ty + 0.5, 0.3], text: `próg ${fmtInt(target * 100)}%`, style: 'muted', anchor: 'left' },
        { key: 't', pos: [0, y0 + H + 2.2, 0.3], text: `istotne wyniki z ${fmtInt(EXPERIMENTS)} zmian (rachunek)`, style: 'title' },
      ] },
    ],
  };
}

// ───────────────────────────── dwanaście zdań (zadanie 1 i krok 9) ─────────────────────────────

export interface Statement {
  id: string;
  text: string;
  correct: boolean;
  /** Gdzie lekcja to rozstrzyga (krok, pułapka). */
  where: string;
  why: string;
}

const P4 = fmtPct(P_REPORTED);
const DROP = fmtNum(-EFFECT);
const k = stepNo;
const sizeP = SIZES.map((n) => fmtPv(sizeRow(n).p));

export const STATEMENTS: readonly Statement[] = [
  { id: 's1', correct: true, where: `krok ${k('definicja')}`,
    text: `Gdyby build nic nie zmieniał, różnica co najmniej tak duża (w którąkolwiek stronę) wychodziłaby w ok. ${P4} powtórzeń.`,
    why: `Tak: to dosłownie definicja wartości p z kroku ${k('definicja')} — szansa wyniku co najmniej tak skrajnego przy założeniu, że build nic nie robi.` },
  { id: 's2', correct: false, where: `krok ${k('mieszanka')}, pułapka 1`,
    text: `Jest ${P4} szans, że build nic nie dał.`,
    why: `Kusi, bo brzmi jak ta sama liczba czytana od drugiej strony. Ale wartość p liczy się przy założeniu, że build nic nie robi; szansa samego założenia zależy od tego, jaka część zmian w ogóle działa (krok ${k('mieszanka')}, pułapka 1).` },
  { id: 's3', correct: false, where: `krok ${k('mieszanka')}`,
    text: `Jest ${P4} szans, że różnica to dzieło przypadku.`,
    why: `Kusi, bo „przypadek” kojarzy się z wartością p. Ale „różnica to dzieło przypadku” znaczy „build nic nie dał” — to poprzednie zdanie w przebraniu, z odwróconym warunkiem (krok ${k('mieszanka')}).` },
  { id: 's4', correct: false, where: `krok ${k('taniec')}, pułapka 2`,
    text: `Powtórzone badanie na ${fmtPct(1 - P_REPORTED)} znów da p < ${fmtNum(ALPHA)}.`,
    why: `Kusi, bo ${fmtPct(1 - P_REPORTED)} to 100% − ${P4}. Ale nawet gdy prawdziwy efekt to dokładnie zmierzone −${DROP} ms, powtórzenie daje p < ${fmtNum(ALPHA)} tylko w ok. ${fmtPct(POWER)} przypadków (krok ${k('taniec')}, pułapka 2).` },
  { id: 's5', correct: false, where: `krok ${k('wielkosc')}`,
    text: 'Wynik jest istotny, więc efekt jest duży.',
    why: `Kusi, bo „istotny” w mowie potocznej znaczy „ważny”. Ale efekt ${fmtNum(SMALL_EFFECT)} ms przy ${fmtInt(SIZES[2])} sesjach na grupę też wychodzi istotny (krok ${k('wielkosc')}).` },
  { id: 's6', correct: false, where: `krok ${k('efekt')}, pułapka 3`,
    text: 'Gdyby wyszło p = 0,30, wiedzielibyśmy, że build nic nie zmienia.',
    why: `Kusi, bo „nieistotne” brzmi jak „brak”. Ale przy prawdziwym efekcie −${DROP} ms ok. ${fmtPct(1 - POWER)} eksperymentów daje p ≥ ${fmtNum(ALPHA)} (krok ${k('efekt')}, pułapka 3).` },
  { id: 's7', correct: true, where: `krok ${k('bez-efektu')}`,
    text: 'Przy braku efektu każda wartość p od 0 do 1 jest równie prawdopodobna.',
    why: `Tak: histogram wartości p ze świata bez efektu jest płaski (krok ${k('bez-efektu')}).` },
  { id: 's8', correct: true, where: `kroki ${k('bez-efektu')}–${k('prog')}`,
    text: `Przy braku efektu p < ${fmtNum(ALPHA)} wychodzi w ok. ${fmtPct(ALPHA)} eksperymentów.`,
    why: `Tak: to płaskość zapisana liczbą — pierwszy koszyk zajmuje ${fmtPct(ALPHA)} osi (kroki ${k('bez-efektu')}–${k('prog')}).` },
  { id: 's9', correct: false, where: `krok ${k('wielkosc')}`,
    text: 'Mniejsze p zawsze znaczy większy efekt.',
    why: `Kusi, bo przy tej samej liczbie sesji większy efekt zwykle daje mniejsze p. Ale p zależy też od liczby sesji: ten sam efekt ${fmtNum(SMALL_EFFECT)} ms daje p = ${sizeP[0]} przy ${fmtInt(SIZES[0])} sesjach na grupę i p = ${sizeP[3]} przy ${fmtInt(SIZES[3])} (krok ${k('wielkosc')}).` },
  { id: 's10', correct: false, where: `krok ${k('taniec')}`,
    text: 'p = 0,04 i p = 0,06 to jakościowo różne światy: efekt i brak efektu.',
    why: `Kusi, bo próg ${fmtNum(ALPHA)} dzieli je na „istotne” i „nieistotne”. Ale w tańcu wartości p jeden i ten sam świat z efektem daje raz jedną, raz drugą (krok ${k('taniec')}).` },
  { id: 's11', correct: true, where: `kroki ${k('definicja')} i ${k('mieszanka')}`,
    text: 'Wartość p liczy się przy założeniu hipotezy zerowej i nie mówi wprost, czy jest ona prawdziwa.',
    why: `Tak: założenie „build nic nie robi” jest punktem wyjścia rachunku, a nie jego wynikiem (kroki ${k('definicja')} i ${k('mieszanka')}).` },
  { id: 's12', correct: true, where: `krok ${k('prog')}`,
    text: `Testując ${fmtInt(MANY_TESTS)} zmian, z których żadna nic nie robi, spodziewam się ok. jednego wyniku p < ${fmtNum(ALPHA)}.`,
    why: `Tak: oczekiwane fałszywe alarmy = liczba testów bez efektu × poziom istotności = ${fmtInt(MANY_TESTS)} × ${fmtNum(ALPHA)} = ${fmtNum(MANY_TESTS * ALPHA)} (krok ${k('prog')}).` },
];

/** Tabela werdyktów (krok 9). */
export function statementsTable(): OverlaySpec {
  return {
    kind: 'table', id: 'zdania', placement: 'full', title: 'Dwanaście zdań z porannego spotkania',
    columns: ['zdanie', 'werdykt', 'gdzie to widać'],
    rows: STATEMENTS.map((s, i) => ({ header: `${i + 1}. ${s.text}`, cells: [{ text: s.correct ? 'prawda' : 'fałsz', strong: s.correct }, { text: s.where }] })),
  };
}
