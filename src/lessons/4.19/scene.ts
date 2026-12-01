/**
 * Lekcja 4.19 — sceny: stół sprawdzianów (karty testów po lewej, panel bieżącego testu po prawej)
 * i pomocniki tekstów. Kolory części 4: niebieski = zgodnie z oczekiwaniem, pomarańczowy = niezgodność,
 * accent = próg i wartość oczekiwana.
 */
import { axisTicks } from '../../engine/scales';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { chi2Pdf } from '../../stats/dist';
import { ZONES } from '../../world';
import {
  ALPHA, BDAY_MEAN, BINS, BIAS, BIAS_P, BOTS, TESTS, CELLS, CELLS_AXIS, DF, EXPECTED_BIN, STRIP, THRESHOLD, failsPmf, type TripleSummary,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20, viewWidth: 22 };
export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 22 };

/** „10^−13” jako napis; liczby bardzo małe w tekście. */
export const fmtPow = (x: number): string => `10^${x < 0 ? '−' : ''}${Math.abs(x)}`;
/** Szansa tak dużej niezgodności: zwykła do 0,001, poniżej rząd wielkości. */
export function fmtChance(p: number): string {
  if (!(p > 0) || p < 1e-10) return `< ${fmtPow(-10)}`;
  if (p >= 0.001) return fmtFixed(p, 3);
  return `ok. ${fmtPow(Math.round(Math.log10(p)))}`;
}
export const fmtStat = (x: number): string => fmtFixed(x, 2);
export const pct1 = (x: number): string => `${fmtNum(x * 100, 1)}%`;

// ───────────── klocki pomocnicze ─────────────
type Lbl = { key: string; pos: Vec3; text: string; style?: 'normal' | 'value' | 'title' | 'muted'; color?: Color; anchor?: 'left' | 'right' | 'top' | 'bottom' | 'center'; opacity?: number };
const labels = (id: string, items: Lbl[]): ActorSpec => ({ kind: 'labels', id, items });
const seg = (id: string, series: Array<{ key: string; points: Vec3[]; color: Color; width?: number; dashed?: boolean; opacity?: number }>): ActorSpec => ({ kind: 'lines', id, series });
const box = (id: string, items: BlockItem[]): ActorSpec => ({ kind: 'blocks', id, shape: 'box', items });

/** Ściszenie aktorów (do przejść). */
export function fade(actors: ActorSpec[], k: number): ActorSpec[] {
  return actors.map((a) => {
    switch (a.kind) {
      case 'blocks': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
      case 'lines': return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
      case 'labels': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
      default: return { ...a, opacity: (a.opacity ?? 1) * k };
    }
  });
}

// ───────────── karty sprawdzianów ─────────────
export const TEST_NAMES = ['chi-kwadrat', 'serie', 'odstępy', 'korelacja', 'trójki', 'urodziny'] as const;
export type CardState = 'zwykla' | 'biezaca' | 'zgodnie' | 'wada';
const cardY = (i: number): number => 7 - i * 2;
export function cardsActors(states: readonly CardState[]): ActorSpec[] {
  const color = (s: CardState): Color => (s === 'biezaca' ? 'accent' : s === 'wada' ? 'orange' : s === 'zgodnie' ? 'blue' : 'neutral');
  return [
    ...TEST_NAMES.map((_, i): ActorSpec => ({ kind: 'plane', id: `karta-${i}`, center: [-8.6, cardY(i), -0.1], size: [4.4, 1.6], normal: 'z', color: color(states[i]), opacity: states[i] === 'zwykla' ? 0.18 : 0.45, outline: true })),
    labels('karty-podpisy', [
      { key: 'naglowek', pos: [-8.8, 9.2, 0], text: 'sprawdziany', style: 'title' },
      ...TEST_NAMES.map((n, i): Lbl => ({ key: `k${i}`, pos: [-8.6, cardY(i), 0.1], text: n, style: states[i] === 'zwykla' ? 'muted' : 'normal' })),
    ]),
  ];
}
const cardsFor = (current: number[], marks: Partial<Record<number, CardState>> = {}): ActorSpec[] =>
  cardsActors(TEST_NAMES.map((_, i) => marks[i] ?? (current.includes(i) ? 'biezaca' : 'zwykla')));

// ───────────── krok 1: szkic ─────────────
export const SKETCH = ['1. wybierz jedną regularność', '2. policz z wyników jedną miarę', '3. porównaj z generatorem doskonałym', '4. tak skrajne bywa bardzo rzadko? podejrzany'];
export function sketchActors(): ActorSpec[] {
  const ys = [6.8, 3.4, 0, -3.4];
  return [
    ...ys.map((y, i): ActorSpec => ({ kind: 'plane', id: `szkic-${i}`, center: [2.6, y, -0.1], size: [14, 2.2], normal: 'z', color: i === 3 ? 'orange' : 'blue', opacity: 0.2, outline: true })),
    seg('szkic-strzalki', ys.slice(1).map((y, i) => ({ key: `s${i}`, points: [[2.6, ys[i] - 1.15, 0], [2.6, y + 1.15, 0]] as Vec3[], color: 'ink', width: 2 }))),
    labels('szkic-podpisy', [
      ...SKETCH.map((t, i): Lbl => ({ key: `t${i}`, pos: [2.6, ys[i], 0.1], text: t })),
      { key: 'uwaga', pos: [2.6, -6.6, 0.1], text: 'każdy test patrzy na jedną rzecz', style: 'muted' },
    ]),
  ];
}

// ───────────── histogram 10 koszyków + krzywa chi-kwadrat ─────────────
const HX0 = -3.3, HDX = 1.25, HB = 1, HH = 7.4;
const hx = (i: number): number => HX0 + i * HDX;
/** Histogram z obciętą osią: wartości [lo, hi] na wysokość HH nad HB. */
export function histActors(values: readonly number[], expected: number, lo: number, hi: number, ticks: number[], fmt: (v: number) => string, title: string, grow = 1, trueMarks?: readonly number[]): ActorSpec[] {
  const y = (v: number): number => HB + (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * HH;
  const left = hx(0) - HDX / 2, right = hx(values.length - 1) + HDX / 2, ey = y(expected);
  const top = (v: number): number => HB + (y(v) - HB) * grow;
  const out: ActorSpec[] = [
    { kind: 'axis', id: 'hist-y', from: [left - 0.4, HB, 0], to: [left - 0.4, HB + HH, 0], ticks: ticks.map((v) => ({ t: (v - lo) / (hi - lo), label: fmt(v) })), tickDir: [-1, 0, 0], title },
    { kind: 'axis', id: 'hist-x', from: [left, HB, 0], to: [right, HB, 0], ticks: [{ t: 0, label: '0' }, { t: 0.5, label: '0,5' }, { t: 1, label: '1' }], title: 'liczba z generatora' },
    box('hist-slupki', values.map((v, i) => {
      const h = Math.max(0.001, top(v) - HB);
      return { key: `b${i}`, pos: [hx(i), HB + h / 2, 0], size: [HDX * 0.7, h, 0.2], color: 'blue', opacity: 0.75, info: `koszyk ${i + 1}: ${fmt(v)}` };
    })),
    seg('hist-oczekiwane', [{ key: 'e', points: [[left, ey, 0.3], [right, ey, 0.3]], color: 'accent', width: 3 }]),
    seg('hist-odchylenia', values.map((v, i) => ({ key: `d${i}`, points: [[hx(i), top(v), 0.35], [hx(i), grow < 1 ? top(v) : ey, 0.35]] as Vec3[], color: 'orange' as Color, width: 4, opacity: grow < 1 ? 0 : 1 }))),
    labels('hist-podpisy', [{ key: 'e', pos: [right, ey + 0.45, 0.3], text: 'oczekiwane', color: 'accent', anchor: 'right' }]),
  ];
  if (trueMarks) {
    out.push(seg('hist-szanse', trueMarks.map((v, i) => ({ key: `p${i}`, points: [[hx(i) - HDX * 0.45, y(v), 0.4], [hx(i) + HDX * 0.45, y(v), 0.4]] as Vec3[], color: 'orange' as Color, width: 2, dashed: true }))));
  }
  return out;
}

const CX0 = hx(0) - HDX / 2, CW = 13, CB = -7.6, CHT = 4.6;
/** Krzywa rozkładu chi-kwadrat (9 stopni swobody) z progiem i znacznikami statystyk. */
export function curveActors(xMax: number, marks: Array<{ key: string; value: number; text: string; color: Color; row: number }>, show = 1): ActorSpec[] {
  const pts: Vec3[] = [], n = 60, peak = chi2Pdf(DF - 2, DF);
  const cx = (x: number): number => CX0 + (Math.min(x, xMax) / xMax) * CW;
  for (let i = 0; i <= n; i++) { const x = (i / n) * xMax; pts.push([cx(x), CB + (chi2Pdf(x, DF) / peak) * CHT, 0]); }
  const step = xMax <= 30 ? 10 : 25;
  const ticks = Array.from({ length: Math.floor(xMax / step) + 1 }, (_, i) => ({ t: (i * step) / xMax, label: fmtInt(i * step) }));
  return [
    { kind: 'axis', id: 'krzywa-x', from: [CX0, CB, 0], to: [CX0 + CW, CB, 0], ticks, title: 'statystyka chi-kwadrat' },
    seg('krzywa', [
      { key: 'gestosc', points: pts, color: 'blue', width: 2 },
      { key: 'prog', points: [[cx(THRESHOLD), CB, 0.2], [cx(THRESHOLD), CB + CHT + 0.3, 0.2]], color: 'accent', width: 3 },
      ...marks.map((m) => ({ key: m.key, points: [[cx(m.value), CB, 0.3], [cx(m.value), CB + CHT * 0.9, 0.3]] as Vec3[], color: m.color, width: 4, opacity: show })),
    ]),
    labels('krzywa-podpisy', [
      { key: 'prog', pos: [cx(THRESHOLD), CB + CHT + 0.45, 0.2], text: `próg ${fmtStat(THRESHOLD)}`, color: 'accent', anchor: 'left' },
      ...marks.map((m): Lbl => ({ key: m.key, pos: [cx(m.value), m.row === 0 ? CB + CHT + 1.25 : CB + 0.6, 0.3], text: m.text, style: 'value', color: m.color, anchor: m.value / xMax > 0.6 ? 'right' : 'left', opacity: show })),
    ]),
  ];
}
const CHI_TICKS = [900, 950, 1000, 1050, 1100];
export function chiScene(counts: readonly number[], stat: number, toy: number | null, grow = 1, prevPanel: ActorSpec[] = [], prevK = 0): SceneSpec {
  const marks = [{ key: 'pcg', value: stat, text: `PCG: ${fmtStat(stat)}`, color: (stat > THRESHOLD ? 'orange' : 'blue') as Color, row: 0 }];
  if (toy !== null) marks.push({ key: 'zabawka', value: toy, text: `zabawka: ${fmtStat(toy)}`, color: 'orange', row: 1 });
  return {
    camera: CAM,
    actors: [
      ...cardsFor([0]), ...fade(prevPanel, prevK),
      ...histActors(counts, EXPECTED_BIN, CHI_TICKS[0], CHI_TICKS[4], CHI_TICKS, fmtInt, 'liczebność', grow),
      ...curveActors(30, marks, grow >= 1 ? 1 : 0),
    ],
    caption: `Słupki: ile liczb PCG w każdym koszyku (oś od ${fmtInt(CHI_TICKS[0])}). Pomarańczowe odcinki: odchylenia od oczekiwanych ${fmtInt(EXPECTED_BIN)}. Na dole krzywa: jak rozkłada się statystyka u generatora doskonałego.`,
  };
}

// ───────────── krok 3: ile danych ─────────────
export function dataScene(counts: readonly number[], n: number, stat: number): SceneSpec {
  const e = n / BINS, ratios = counts.map((c) => c / e), xMax = 50;
  const shown = Math.min(stat, xMax);
  return {
    camera: CAM,
    actors: [
      ...cardsFor([0]),
      ...histActors(ratios, 1, 0.8, 1.2, [0.8, 0.9, 1, 1.1, 1.2], (v) => fmtFixed(v, 1), 'liczebność / oczekiwana', 1, BIAS_P.map((p) => p * BINS)),
      ...curveActors(xMax, [{ key: 'bajt', value: shown, text: `statystyka ${fmtStat(stat)}${stat > xMax ? ' →' : ''}`, color: stat > THRESHOLD ? 'orange' : 'blue', row: 0 }]),
    ],
    caption: `Bajt → 10 punktów, ${fmtInt(n)} losowań. Słupki: liczebność podzielona przez oczekiwaną. Przerywane kreski: prawdziwe szanse punktów (pierwsze po ${BIAS.rows[0].sources}/${BIAS.sourceSize}, ostatnie po ${BIAS.rows[BINS - 1].sources}/${BIAS.sourceSize}).`,
  };
}

// ───────────── krok 4: serie ─────────────
const LX0 = -4, LDX = 0.32;
function stripActors(id: string, bits: readonly number[], y: number, title: string): ActorSpec[] {
  const b = bits.slice(0, STRIP), runs: Array<[number, number]> = [];
  b.forEach((v, i) => { if (i === 0 || v !== b[i - 1]) runs.push([i, i]); else runs[runs.length - 1][1] = i; });
  return [
    box(`${id}-lampki`, b.map((v, i) => ({ key: `l${i}`, pos: [LX0 + i * LDX, y, 0], size: [0.24, 0.6, 0.2], color: v ? 'accent' : 'neutral', opacity: v ? 1 : 0.35, info: `liczba ${i + 1}: lampka ${v}` }))),
    seg(`${id}-serie`, runs.map(([a, z], k) => ({ key: `r${k}`, points: [[LX0 + a * LDX - 0.12, y - 0.55, 0], [LX0 + z * LDX + 0.12, y - 0.55, 0]] as Vec3[], color: (k % 2 ? 'orange' : 'blue') as Color, width: 4 }))),
    labels(`${id}-tytul`, [{ key: 't', pos: [LX0 - 0.2, y + 0.75, 0], text: title, anchor: 'left' }]),
  ];
}
export function runsScene(low: readonly number[], high: readonly number[], lowRuns: number, highRuns: number, expected: number, sdRuns: number): SceneSpec {
  const lo = 4000, hi = 11000, ax0 = -4, aw = 12.4, ay = -5.6, x = (v: number): number => ax0 + ((v - lo) / (hi - lo)) * aw;
  return {
    camera: CAM,
    actors: [
      ...cardsFor([1]),
      ...stripActors('niska', low, 6.6, `najniższa lampka: pierwsze ${STRIP} z ${fmtInt(low.length)}`),
      ...stripActors('wysoka', high, 2.4, `najwyższa lampka: pierwsze ${STRIP} z ${fmtInt(high.length)}`),
      { kind: 'axis', id: 'serie-os', from: [ax0, ay, 0], to: [ax0 + aw, ay, 0], ticks: axisTicks([lo, hi], 7, fmtInt), title: `liczba serii na ${fmtInt(BOTS)} liczb` },
      { kind: 'plane', id: 'serie-pas', center: [x(expected), ay + 0.9, -0.1], size: [x(expected + 2 * sdRuns) - x(expected - 2 * sdRuns), 1.8], normal: 'z', color: 'accent', opacity: 0.35 },
      seg('serie-znaczniki', [
        { key: 'niska', points: [[x(lowRuns), ay, 0.2], [x(lowRuns), ay + 2.2, 0.2]], color: 'orange', width: 4 },
        { key: 'wysoka', points: [[x(highRuns), ay, 0.2], [x(highRuns), ay + 2.2, 0.2]], color: 'blue', width: 4 },
      ]),
      labels('serie-podpisy', [
        { key: 'pas', pos: [x(expected), ay + 4.6, 0.2], text: `doskonale ok. ${fmtInt(Math.round(expected))} ± ${fmtInt(Math.round(sdRuns))}`, color: 'accent' },
        { key: 'wysoka', pos: [x(highRuns), ay + 3.7, 0.2], text: `najwyższa: ${fmtInt(highRuns)}`, color: 'blue', anchor: 'left', style: 'value' },
        { key: 'niska', pos: [x(lowRuns), ay + 2.8, 0.2], text: `najniższa: ${fmtInt(lowRuns)}`, color: 'orange', anchor: 'right', style: 'value' },
      ]),
    ],
    caption: `Zapalona lampka = 1, wygaszona = 0. Kreski pod lampkami: kolejne serie (kawałki tej samej wartości). Na dole: ile serii na ${fmtInt(BOTS)} liczb; pas = doskonały generator ± 2 typowe rozrzuty.`,
  };
}

// ───────────── krok 5: odstępy ─────────────
export function gapScene(shares: readonly number[], ideal: readonly number[]): SceneSpec {
  const yMax = 0.35, b = -5, h = 11, y = (v: number): number => b + (v / yMax) * h, n = shares.length;
  const left = hx(0) - HDX / 2, right = hx(n - 1) + HDX / 2;
  return {
    camera: CAM,
    actors: [
      ...cardsFor([2]),
      { kind: 'axis', id: 'odst-y', from: [left - 0.4, b, 0], to: [left - 0.4, b + h, 0], ticks: axisTicks([0, yMax], 7, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: 'część odstępów' },
      { kind: 'axis', id: 'odst-x', from: [left, b, 0], to: [right, b, 0], ticks: shares.map((_, i) => ({ t: (i + 0.5) / n, label: String(i) })), title: 'odstęp: ile innych stref między wizytami w Holu' },
      box('odst-slupki', shares.map((s, i) => {
        const hh = Math.max(0.001, y(s) - b), off = Math.abs(s - ideal[i]) > 0.02;
        return { key: `g${i}`, pos: [hx(i), b + hh / 2, 0], size: [HDX * 0.7, hh, 0.2], color: off ? 'orange' : 'blue', opacity: 0.8, info: `odstęp ${i}: ${pct1(s)} (doskonale ${pct1(ideal[i])})` };
      })),
      seg('odst-oczekiwane', [{ key: 'e', points: ideal.map((v, i) => [hx(i), y(v), 0.3] as Vec3), color: 'accent', width: 3 }]),
      labels('odst-podpisy', [{ key: 'e', pos: [hx(0), y(ideal[0]) + 0.5, 0.3], text: 'doskonały generator', color: 'accent', anchor: 'left' }]),
    ],
    caption: 'Słupki: jaka część przerw między wizytami w Holu ma daną długość (pomarańczowe — wyraźnie inaczej niż u doskonałego). Linia: doskonały generator.',
  };
}

// ───────────── krok 6: korelacja ─────────────
export function corrScene(us: ArrayLike<number>, count: number, r: number): SceneSpec {
  const x0 = -3.2, y0 = -7.2, s = 11.5, items: BlockItem[] = [];
  for (let i = 0; i < count; i++) items.push({ key: i, pos: [x0 + us[i] * s, y0 + us[i + 1] * s, 0], size: [0.09, 0.09, 0.09], color: 'blue', opacity: 0.8 });
  const t = [{ t: 0, label: '0' }, { t: 0.5, label: '0,5' }, { t: 1, label: '1' }];
  return {
    camera: CAM,
    actors: [
      ...cardsFor([3]),
      { kind: 'axis', id: 'kor-x', from: [x0, y0, 0], to: [x0 + s, y0, 0], ticks: t, title: 'liczba n' },
      { kind: 'axis', id: 'kor-y', from: [x0, y0, 0], to: [x0, y0 + s, 0], ticks: t, tickDir: [-1, 0, 0], title: 'liczba n + 1' },
      { kind: 'blocks', id: 'kor-punkty', shape: 'sphere', items },
      labels('kor-podpisy', [{ key: 'r', pos: [x0 + s, y0 + s + 0.6, 0], text: `korelacja ${fmtFixed(r, 2)}`, style: 'value', color: 'orange', anchor: 'right' }]),
    ],
    caption: `Każdy punkt to para (liczba, następna liczba) z LCG 3 × stan modulo 2^31; pokazane pierwsze ${fmtInt(count)} par. U doskonałego generatora punkty wypełniają kwadrat równo.`,
  };
}

// ───────────── krok 7: trójki i urodziny ─────────────
export function triplesScene(counts: readonly number[], randu: TripleSummary, pcg: TripleSummary, lcg24: number, pcgBday: number): SceneSpec {
  const cs = 0.145, tile = CELLS_AXIS * cs, gap = 0.2, gx0 = -4.6, gy0 = 8.6, e = randu.tuples / CELLS, items: BlockItem[] = [];
  for (let a = 0; a < CELLS_AXIS; a++) for (let b = 0; b < CELLS_AXIS; b++) for (let c = 0; c < CELLS_AXIS; c++) {
    const v = counts[(a * CELLS_AXIS + b) * CELLS_AXIS + c], tx = c % 4, ty = Math.floor(c / 4);
    items.push({ key: `${a}-${b}-${c}`, pos: [gx0 + tx * (tile + gap) + (a + 0.5) * cs, gy0 - ty * (tile + gap) - (b + 0.5) * cs, 0], size: [cs * 0.9, cs * 0.9, 0.05], color: v === 0 ? 'orange' : 'blue', opacity: v === 0 ? 1 : 0.15 + 0.85 * Math.min(1, v / (3 * e)) });
  }
  const bx0 = -1.2, bw = 3.6, by = (i: number): number => -5.4 - i * 1.1, bx = (v: number): number => bx0 + v * bw;
  const rows = [{ k: 'ideal', name: 'doskonały', v: BDAY_MEAN, c: 'accent' as Color }, { k: 'lcg24', name: 'LCG 2^24', v: lcg24, c: 'orange' as Color }, { k: 'pcg', name: 'PCG', v: pcgBday, c: 'blue' as Color }];
  const rx = gx0 + 4 * tile + 3 * gap + 0.4;
  return {
    camera: CAM,
    actors: [
      ...cardsFor([4, 5]),
      { kind: 'blocks', id: 'kratki', shape: 'box', items },
      labels('kratki-podpisy', [
        { key: 'randu', pos: [rx, 7.8, 0], text: `RANDU: ${fmtInt(Math.round(randu.stat))}`, style: 'value', color: 'orange', anchor: 'left' },
        { key: 'puste', pos: [rx, 6.8, 0], text: `pustych: ${fmtInt(randu.empty)}`, color: 'orange', anchor: 'left' },
        { key: 'pcg', pos: [rx, 5.4, 0], text: `PCG: ${fmtInt(Math.round(pcg.stat))}`, style: 'value', color: 'blue', anchor: 'left' },
        { key: 'pcg-puste', pos: [rx, 4.4, 0], text: `pustych: ${fmtInt(pcg.empty)}`, color: 'blue', anchor: 'left' },
        { key: 'ideal', pos: [rx, 3.0, 0], text: `doskonale ok. ${fmtInt(CELLS - 1)}`, color: 'accent', anchor: 'left' },
        { key: 'urodziny', pos: [-4.6, -4.1, 0], text: 'odstępy urodzinowe: powtórzone odstępy na rok (średnio)', anchor: 'left' },
        ...rows.map((r, i): Lbl => ({ key: `n-${r.k}`, pos: [bx0 - 0.3, by(i), 0], text: r.name, anchor: 'right' })),
        ...rows.map((r, i): Lbl => ({ key: `v-${r.k}`, pos: [bx(r.v) + 0.2, by(i), 0], text: fmtFixed(r.v, 2), style: 'value', color: r.c, anchor: 'left' })),
      ]),
      box('urodziny-slupki', rows.map((r, i) => ({ key: r.k, pos: [bx0 + (r.v * bw) / 2, by(i), 0], size: [Math.max(0.001, r.v * bw), 0.7, 0.2], color: r.c, opacity: 0.75 }))),
      { kind: 'axis', id: 'urodziny-os', from: [bx0, by(2) - 0.6, 0], to: [bx(2.5), by(2) - 0.6, 0], ticks: [0, 1, 2].map((v) => ({ t: v / 2.5, label: String(v) })) },
    ],
    caption: `Kratki: zachodzące trójki RANDU w ${fmtInt(CELLS)} kratkach (16 × 16 × 16). Każdy kwadrat to jedna warstwa trzeciej liczby; pomarańczowe kratki są puste. Na dole: odstępy urodzinowe.`,
  };
}

// ───────────── krok 8: baterie ─────────────
export const BATTERY_TABLE: OverlaySpec = {
  kind: 'table', id: 'baterie', placement: 'bottom', title: 'Znane wyniki baterii TestU01 (z literatury)',
  columns: ['wynik', 'co oblewa'],
  rows: [
    { header: 'RANDU', cells: [{ text: 'oblewa już SmallCrush' }, { text: 'trójki i płaszczyzny, odstępy urodzinowe' }] },
    { header: 'xorshift32', cells: [{ text: 'oblewa' }, { text: 'testy liniowości' }] },
    { header: 'Mersenne Twister', cells: [{ text: 'BigCrush: 2 porażki' }, { text: '2 testy liniowości' }] },
    { header: 'PCG32', cells: [{ text: 'przechodzi BigCrush', strong: true }, { text: '—' }] },
    { header: 'xoshiro256**', cells: [{ text: 'przechodzi BigCrush', strong: true }, { text: '—' }] },
  ],
};
export function batteryScene(): SceneSpec {
  const kMax = 15, x0 = -3.6, dx = 0.82, base = -0.4, h = 7.4, peak = failsPmf(5);
  return {
    camera: CAM,
    actors: [
      ...cardsFor([0, 1, 2, 3, 4, 5]),
      { kind: 'axis', id: 'dwum-x', from: [x0 - dx / 2, base, 0], to: [x0 + kMax * dx + dx / 2, base, 0], ticks: [0, 5, 10, 15].map((k) => ({ t: (k + 0.5) / (kMax + 1), label: String(k) })), title: `ile testów na ${fmtInt(TESTS)} przekroczy próg ${fmtPct(ALPHA)}` },
      box('dwum', Array.from({ length: kMax + 1 }, (_, k) => {
        const hh = Math.max(0.001, (failsPmf(k) / peak) * h);
        return { key: `k${k}`, pos: [x0 + k * dx, base + hh / 2, 0], size: [dx * 0.75, hh, 0.2], color: k === 0 ? 'orange' : 'blue', opacity: 0.75, info: `${k} przekroczeń: szansa ${pct1(failsPmf(k))}` };
      })),
      labels('dwum-podpisy', [{ key: 't', pos: [x0 - dx / 2, base + h + 1.1, 0], text: `doskonały generator, ${fmtInt(TESTS)} testów z progiem ${fmtPct(ALPHA)}`, anchor: 'left' }]),
    ],
    overlays: [BATTERY_TABLE],
    caption: `Słupki: jak często doskonały generator przekracza próg ${fmtPct(ALPHA)} w 0, 1, 2… testach na ${fmtInt(TESTS)}. Tabela: znane wyniki prawdziwych baterii.`,
  };
}

// ───────────── krok 9: odpowiedź ─────────────
export function answerScene(zones: readonly number[], table: OverlaySpec | null): SceneSpec {
  const x0 = -3.1, dx = 2.2, base = 0.8, h = 7.6, yMax = 2000, e = zones.reduce((a, b) => a + b, 0) / zones.length, y = (v: number): number => base + (v / yMax) * h;
  return {
    camera: CAM,
    actors: [
      ...cardsFor([], table ? { 0: 'zgodnie', 1: 'wada', 2: 'wada' } : {}),
      { kind: 'axis', id: 'strefy-y', from: [x0 - 1.5, base, 0], to: [x0 - 1.5, base + h, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'boty w strefie' },
      { kind: 'axis', id: 'strefy-x', from: [x0 - 1.1, base, 0], to: [x0 + 5 * dx + 1.1, base, 0], ticks: ZONES.map((z, i) => ({ t: (i * dx + 1.1) / (5 * dx + 2.2), label: z.name })) },
      box('strefy', zones.map((c, i) => ({ key: `z${i}`, pos: [x0 + i * dx, base + (y(c) - base) / 2, 0], size: [1.4, y(c) - base, 0.2], color: 'blue', opacity: 0.75, info: `${ZONES[i].name}: ${fmtInt(c)}` }))),
      seg('strefy-oczekiwane', [{ key: 'e', points: [[x0 - 1.1, y(e), 0.3], [x0 + 5 * dx + 1.1, y(e), 0.3]], color: 'accent', width: 3 }]),
    ],
    ...(table ? { overlays: [table] } : {}),
    caption: table ? 'Histogram stref jest równy, a mimo to dwa sprawdziany z sześciu wykrywają wadę.' : `Wykres zespołu: ${fmtInt(zones.reduce((a, b) => a + b, 0))} botów w sześciu strefach. Kreska: równy podział.`,
  };
}

