/**
 * Lekcja 8.A1 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — dziewięć klocków-sesji na osi czasu klatki, przerywana kreska normy, znacznik średniej z klamrą różnicy,
 *   MIDDLE — światy bez efektu: histogram średnich i dzwon na osi w ms oraz druga oś, dokładnie pod nią, w jednostkach z.
 * Pas BOTTOM (dzwon standardowy z ogonami) rysuje szablon.
 * Dalej: sceny pułapek, zadań i piaskownicy (płaskie, bez nakładki karty).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks, binCounts, linearScale } from '../../engine/scales';
import { BANDS, dotRows, flatCamera, normalPdf, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { N, N_MORE, REFERENCE_MS, SIGMA, WORLDS_SHOWN, Z_SPAN, Z_TWO, meanOf } from './model';

export const SE0 = SIGMA / Math.sqrt(N);
const TOP_DOMAIN: [number, number] = [10, 17];

// ───────────────────────────── pas górny: dane ─────────────────────────────

export interface TopOptions {
  /** 0 = klocki nad sceną i niewidoczne, 1 = leżą na osi. */
  drop: number;
  /** Krycie kreski normy, znacznika średniej i klamry. */
  marks: number;
  band?: Band;
}

export function topBand(xs: readonly number[], o: TopOptions): ActorSpec[] {
  const band = o.band ?? BANDS.top;
  const rows = dotRows({ id: 'dane', groups: [{ values: xs, color: 'blue', name: 'sesje Holu po poprawce' }], domain: TOP_DOMAIN, band, axisTitle: 'czas klatki sesji (ms)' });
  const actors: ActorSpec[] = rows.actors.map((a) =>
    a.kind === 'blocks' ? { ...a, items: a.items.map((b): BlockItem => ({ ...b, pos: [b.pos[0], b.pos[1] + (1 - o.drop) * 2.2, b.pos[2]], opacity: Math.min(1, o.drop * 2) })) } : a,
  );
  const m = meanOf(xs);
  const ay = rows.axisY;
  const top = ay + 1.3;
  const by = ay + 0.78;
  const series: LineSeries[] = [
    { key: 'ref', points: [[rows.x(REFERENCE_MS), ay - 0.1, 0.05], [rows.x(REFERENCE_MS), top, 0.05]], color: 'ink', width: 2, dashed: true, opacity: o.marks, tags: ['odniesienie'] },
    { key: 'mean', points: [[rows.x(m), ay - 0.1, 0.06], [rows.x(m), top, 0.06]], color: 'accent', width: 3, opacity: o.marks, tags: ['srednia'] },
    { key: 'brace', points: [[rows.x(REFERENCE_MS), by, 0.07], [rows.x(m), by, 0.07]], color: 'accent', width: 4, opacity: o.marks, tags: ['sygnal'] },
  ];
  const labels: LabelItem[] = [
    { key: 'ref', pos: [rows.x(REFERENCE_MS) - 0.1, ay + 1.0, 0], text: `norma ${fmtFixed(REFERENCE_MS, 1)} ms`, anchor: 'right', color: 'ink', opacity: o.marks, tags: ['odniesienie'] },
    { key: 'mean', pos: [rows.x(m) + 0.05, ay + 1.0, 0], text: `średnia ${fmtFixed(m, 1)} (${fmtSigned(m - REFERENCE_MS, 1)} ms)`, anchor: 'left', color: 'accent', opacity: o.marks, tags: ['srednia', 'sygnal'] },
  ];
  return [...actors, { kind: 'lines', id: 'dane-marks', series }, { kind: 'labels', id: 'dane-labels', items: labels }];
}

// ───────────────────────────── pas środkowy: światy bez efektu ─────────────────────────────

const BINS = 40;
const HMAX = 0.95;
const MS_DOMAIN: [number, number] = [REFERENCE_MS - Z_SPAN * SE0, REFERENCE_MS + Z_SPAN * SE0];

export interface WorldsOptions {
  /** Ile pierwszych światów pokazać w histogramie. */
  count: number;
  /** Krycie osi, histogramu i podpisu. */
  visible: number;
  /** Krycie krzywej dzwonu. */
  bell: number;
  /** Krycie dolnej osi (jednostki z) — pojawia się razem z miarą z. */
  zAxis: number;
  /** Krycie kreski normy (z = 0). */
  ref: number;
  /** Krycie znacznika wyniku (z = z naszych danych) i jego odbicia. */
  result: number;
  /** Czy rysować odbicie wyniku po drugiej stronie (test dwustronny). */
  mirror: boolean;
  /** Średnia z danych (znacznik wyniku). */
  mean: number;
  band?: Band;
}

export function worldsBand(worlds: ArrayLike<number>, o: WorldsOptions): ActorSpec[] {
  const band = o.band ?? BANDS.middle;
  // jednostki sceny w pasie kroków to ok. 29 px: oś ms 66 px nad dołem pasa, oś z 30 px nad dołem (podpisy kresek mieszczą się w pasie)
  const yMs = band.y0 + 2.25;
  const yZ = band.y0 + 1.03;
  const x = linearScale(MS_DOMAIN, [band.x0, band.x1]);
  const zTicks = [-3, -2, -1, 0, 1, 2, 3].map((z) => ({ t: (z + Z_SPAN) / (2 * Z_SPAN), msLabel: fmtFixed(REFERENCE_MS + z * SE0, 1), zLabel: `z=${fmtNum(z)}` }));
  const opts = { min: MS_DOMAIN[0], max: MS_DOMAIN[1], bins: BINS };
  const full = binCounts(worlds, opts);
  const counts = binCounts(worlds, { ...opts, count: o.count });
  const maxFull = Math.max(1, ...full);
  const binW = (MS_DOMAIN[1] - MS_DOMAIN[0]) / BINS;
  const barW = ((band.x1 - band.x0) / BINS) * 0.92;
  const bars: BlockItem[] = counts.map((c, i) => {
    const h = Math.max((c / maxFull) * HMAX, 0.001);
    return { key: `w${i}`, pos: [x(MS_DOMAIN[0] + (i + 0.5) * binW), yMs + h / 2, 0], size: [barW, h, 0.05], color: 'blue', opacity: c > 0 ? 0.9 * o.visible : 0, tags: ['swiaty'] };
  });
  const bell: Array<[number, number, number]> = Array.from({ length: 81 }, (_, i) => {
    const ms = MS_DOMAIN[0] + ((MS_DOMAIN[1] - MS_DOMAIN[0]) * i) / 80;
    const density = normalPdf((ms - REFERENCE_MS) / SE0) / SE0;
    return [x(ms), yMs + Math.min(((WORLDS_SHOWN * binW * density) / maxFull) * HMAX, HMAX * 1.12), 0.02];
  });
  const mark = (ms: number, key: string, color: 'ink' | 'accent', op: number, dashed: boolean): LineSeries => ({ key, points: [[x(ms), yMs, 0.05], [x(ms), yMs + HMAX + 0.05, 0.05]], color, width: dashed ? 2 : 3, dashed, opacity: op, tags: key === 'ref' ? ['odniesienie'] : ['z'] });
  const series: LineSeries[] = [
    { key: 'bell', points: bell, color: 'ink', width: 2, opacity: o.bell, tags: ['swiaty', 'szum'] },
    mark(REFERENCE_MS, 'ref', 'ink', o.ref, true),
    mark(o.mean, 'obs', 'accent', o.result, false),
    mark(2 * REFERENCE_MS - o.mean, 'mirror', 'accent', o.mirror ? o.result * 0.8 : 0, true),
  ];
  return [
    { kind: 'blocks', id: 'swiaty-hist', shape: 'box', items: bars },
    { kind: 'lines', id: 'swiaty-lines', series },
    { kind: 'axis', id: 'swiaty-ms', from: [band.x0, yMs, 0], to: [band.x1, yMs, 0], ticks: zTicks.map((t) => ({ t: t.t, label: t.msLabel })), opacity: o.visible },
    { kind: 'axis', id: 'swiaty-z', from: [band.x0, yZ, 0], to: [band.x1, yZ, 0], ticks: zTicks.map((t) => ({ t: t.t, label: t.zLabel })), opacity: Math.min(o.visible, o.zAxis) },
  ];
}

// ───────────────────────────── sceny płaskie: pułapki, zadania, piaskownica ─────────────────────────────

export const FLAT_CAM = flatCamera(22, 12, [0, 0.5, 0]);
const FB = { x0: -10, x1: 10, y0: -1.6, y1: 6.2 };
const CURVE_N = 161;
const SLIVERS = 100;

export interface AlarmSceneOptions {
  /** Błąd standardowy, który zakłada test (połowa szerokości granic alarmu = Z_TWO × ten błąd). */
  seTest: number;
  /** Prawdziwy błąd standardowy średnich w świecie bez efektu. */
  seTrue: number;
  /** Odsetek światów poza granicami (policzony wzorem). */
  rate: number;
  /** Podpis krzywej. */
  curveLabel: string;
  /** Podpis granic alarmu. */
  limitLabel: string;
  /** Odsetek z symulacji światów (opcjonalnie). */
  simRate?: { done: number; rate: number } | null;
  half?: number;
}

/** Dzwon średnich naprawdę (pomarańczowy) i granice alarmu testu; pola poza granicami (accent) to fałszywe alarmy. */
export function alarmScene(o: AlarmSceneOptions): ActorSpec[] {
  const half = o.half ?? 3;
  const dom: [number, number] = [REFERENCE_MS - half, REFERENCE_MS + half];
  const x = linearScale(dom, [FB.x0, FB.x1]);
  const axisY = FB.y0 + 0.9;
  const hb = 4.2;
  const limit = Z_TWO * o.seTest;
  const shape = (ms: number): number => axisY + normalPdf((ms - REFERENCE_MS) / o.seTrue) * hb;
  const curve: Array<[number, number, number]> = Array.from({ length: CURVE_N }, (_, i) => {
    const ms = dom[0] + ((dom[1] - dom[0]) * i) / (CURVE_N - 1);
    return [x(ms), shape(ms), 0.01];
  });
  const slivers: BlockItem[] = Array.from({ length: SLIVERS }, (_, i) => {
    const ms = dom[0] + ((dom[1] - dom[0]) * (i + 0.5)) / SLIVERS;
    const h = shape(ms) - axisY;
    return { key: `s${i}`, pos: [x(ms), axisY + h / 2, 0], size: [((FB.x1 - FB.x0) / SLIVERS) * 1.02, Math.max(h, 0.001), 0.01], color: 'accent', opacity: Math.abs(ms - REFERENCE_MS) >= limit ? 0.5 : 0, tags: ['alarm'] };
  });
  const lim = (sign: number): LineSeries => ({ key: sign < 0 ? 'lo' : 'hi', points: [[x(REFERENCE_MS + sign * limit), axisY, 0.05], [x(REFERENCE_MS + sign * limit), axisY + hb + 0.4, 0.05]], color: 'ink', width: 2, dashed: true, tags: ['granica'] });
  const labels: LabelItem[] = [
    { key: 'limit', pos: [x(REFERENCE_MS), axisY + hb + 0.95, 0], text: o.limitLabel, style: 'value', anchor: 'center', tags: ['granica'] },
    { key: 'curve', pos: [FB.x0, FB.y1 + 0.2, 0], text: o.curveLabel, style: 'muted', anchor: 'left', color: 'orange' },
    { key: 'rate', pos: [FB.x1, axisY + hb * 0.55, 0], text: `poza granicami: ${fmtPct(o.rate, 1)}`, style: 'value', anchor: 'right', color: 'accent', tags: ['alarm'] },
  ];
  if (o.simRate) labels.push({ key: 'sim', pos: [FB.x1, axisY + hb * 0.55 - 0.7, 0], text: `${fmtInt(o.simRate.done)} światów: ${fmtPct(o.simRate.rate, 1)}`, style: 'value', anchor: 'right', tags: ['alarm'] });
  return [
    { kind: 'blocks', id: 'alarm-pola', shape: 'box', items: slivers },
    { kind: 'lines', id: 'alarm-kreski', series: [{ key: 'curve', points: curve, color: 'orange', width: 3 }, lim(-1), lim(1)] },
    { kind: 'axis', id: 'alarm-os', from: [FB.x0, axisY, 0], to: [FB.x1, axisY, 0], ticks: axisTicks(dom, 6, (v) => fmtNum(v)), title: 'średnia z dziewięciu sesji (ms)' },
    { kind: 'labels', id: 'alarm-podpisy', items: labels },
  ];
}

export interface ZSceneOptions {
  z: number;
  oneSided: boolean;
  p: number;
  /** Histogram z światów (liczby w przedziałach od −Z_SPAN do +Z_SPAN) i ich liczba. */
  worlds?: { bins: number[]; done: number } | null;
}

const Z_BINS = 40;

/** Piaskownica: dzwon standardowy z ogonami, znacznik z i (opcjonalnie) histogram światów bez efektu. */
export function zScene(o: ZSceneOptions): ActorSpec[] {
  const dom: [number, number] = [-Z_SPAN, Z_SPAN];
  const x = linearScale(dom, [FB.x0, FB.x1]);
  const axisY = FB.y0 + 0.9;
  const hb = 4.2;
  const peak = normalPdf(0);
  const h = (z: number): number => (normalPdf(z) / peak) * hb;
  const curve: Array<[number, number, number]> = Array.from({ length: CURVE_N }, (_, i) => {
    const z = dom[0] + ((dom[1] - dom[0]) * i) / (CURVE_N - 1);
    return [x(z), axisY + h(z), 0.01];
  });
  const inTail = (z: number): boolean => (o.oneSided ? z >= o.z - 1e-9 : Math.abs(z) >= Math.abs(o.z) - 1e-9);
  const slivers: BlockItem[] = Array.from({ length: SLIVERS }, (_, i) => {
    const z = dom[0] + ((dom[1] - dom[0]) * (i + 0.5)) / SLIVERS;
    return { key: `t${i}`, pos: [x(z), axisY + h(z) / 2, 0], size: [((FB.x1 - FB.x0) / SLIVERS) * 1.02, Math.max(h(z), 0.001), 0.01], color: 'accent', opacity: inTail(z) ? 0.45 : 0, tags: ['ogon'] };
  });
  const bins = o.worlds?.bins ?? new Array<number>(Z_BINS).fill(0);
  const done = Math.max(1, o.worlds?.done ?? 0);
  const binW = (dom[1] - dom[0]) / Z_BINS;
  const bars: BlockItem[] = bins.map((c, i) => {
    const bh = Math.max(((c / done / binW) / peak) * hb, 0.001);
    return { key: `b${i}`, pos: [x(dom[0] + (i + 0.5) * binW), axisY + bh / 2, -0.02], size: [((FB.x1 - FB.x0) / Z_BINS) * 0.92, bh, 0.02], color: 'blueSoft', opacity: c > 0 ? 0.85 : 0, tags: ['swiaty'] };
  });
  const cl = Math.min(Z_SPAN, Math.max(-Z_SPAN, o.z));
  const outside = cl !== o.z;
  const mark = (zz: number, key: string, op: number, dashed: boolean): LineSeries => ({ key, points: [[x(zz), axisY, 0.05], [x(zz), axisY + hb + 0.3, 0.05]], color: 'accent', width: dashed ? 2 : 3, dashed, opacity: op, tags: ['wynik'] });
  const mirror = -o.z;
  const mirrorShown = !o.oneSided && Math.abs(mirror) <= Z_SPAN && Math.abs(o.z) > 1e-9;
  const labels: LabelItem[] = [
    { key: 'z', pos: [x(cl) + (cl > 1.5 ? -0.15 : cl < -1.5 ? 0.15 : 0), axisY + hb + 0.7, 0], text: `z = ${fmtFixed(o.z, 2)}${outside ? ' (poza osią)' : ''}`, style: 'value', anchor: cl > 1.5 ? 'right' : cl < -1.5 ? 'left' : 'center', color: 'accent', tags: ['wynik'] },
    { key: 'p', pos: [FB.x1, axisY + hb * 0.62, 0], text: `p = ${fmtP(o.p)} (${o.oneSided ? 'jednostronnie' : 'dwustronnie'})`, style: 'value', anchor: 'right', color: 'accent', tags: ['ogon'] },
  ];
  if (o.worlds && o.worlds.done > 0) labels.push({ key: 'worlds', pos: [FB.x0, FB.y1 + 0.2, 0], text: `${fmtInt(o.worlds.done)} światów bez efektu na tle dzwonu`, style: 'muted', anchor: 'left' });
  return [
    { kind: 'blocks', id: 'z-ogon', shape: 'box', items: slivers },
    { kind: 'blocks', id: 'z-swiaty', shape: 'box', items: bars },
    { kind: 'lines', id: 'z-linie', series: [{ key: 'curve', points: curve, color: 'ink', width: 2 }, mark(cl, 'obs', 1, false), mark(mirror, 'mirror', mirrorShown ? 0.8 : 0, true)] },
    { kind: 'axis', id: 'z-os', from: [FB.x0, axisY, 0], to: [FB.x1, axisY, 0], ticks: axisTicks(dom, 8, (v) => fmtNum(v)), title: 'miara z (liczba błędów standardowych od wartości odniesienia)' },
    { kind: 'labels', id: 'z-podpisy', items: labels },
  ];
}

export const Z_BIN_COUNT = Z_BINS;

/** Zadanie z predykcją: dzwon średnich dla n sesji (ta sama powierzchnia, więc mniejszy błąd standardowy = wyższy i węższy). */
export function narrowScene(n: number, mean: number): ActorSpec[] {
  const dom: [number, number] = [REFERENCE_MS - 3, REFERENCE_MS + 3];
  const x = linearScale(dom, [FB.x0, FB.x1]);
  const axisY = FB.y0 + 0.9;
  const se = SIGMA / Math.sqrt(n);
  const peakAll = normalPdf(0) / (SIGMA / Math.sqrt(N_MORE));
  const curve: Array<[number, number, number]> = Array.from({ length: CURVE_N }, (_, i) => {
    const ms = dom[0] + ((dom[1] - dom[0]) * i) / (CURVE_N - 1);
    return [x(ms), axisY + Math.min(1.1, normalPdf((ms - REFERENCE_MS) / se) / se / peakAll) * 4.4, 0.01];
  });
  const mk = (ms: number, key: string, color: 'ink' | 'accent', dashed: boolean): LineSeries => ({ key, points: [[x(ms), axisY, 0.05], [x(ms), axisY + 5, 0.05]], color, width: dashed ? 2 : 3, dashed });
  return [
    { kind: 'lines', id: 'wezsze-linie', series: [{ key: 'curve', points: curve, color: 'blue', width: 3 }, mk(REFERENCE_MS, 'ref', 'ink', true), mk(mean, 'obs', 'accent', false)] },
    { kind: 'axis', id: 'wezsze-os', from: [FB.x0, axisY, 0], to: [FB.x1, axisY, 0], ticks: axisTicks(dom, 6, (v) => fmtNum(v)), title: 'średnia z sesji w świecie bez efektu (ms)' },
    {
      kind: 'labels',
      id: 'wezsze-podpisy',
      items: [
        { key: 'ref', pos: [x(REFERENCE_MS) - 0.2, axisY + 5.3, 0], text: `norma ${fmtFixed(REFERENCE_MS, 1)} ms`, style: 'normal', anchor: 'right', color: 'ink' },
        { key: 'obs', pos: [x(mean) + 0.2, axisY + 5.3, 0], text: `średnia ${fmtFixed(mean, 1)} ms`, style: 'normal', anchor: 'left', color: 'accent' },
      ],
    },
  ];
}
