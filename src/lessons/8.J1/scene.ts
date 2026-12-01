/**
 * Lekcja 8.J1 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — wartości w jednym rzędzie klocków (podejrzana pomarańczowa), średnia i pasy 1, 2, 3 odchylenia, odcinek od średniej
 *            do podejrzanej z podpisem „… ms = … odchylenia”; w kroku szarego odczytu — górny płotek z lekcji 1.6,
 *   MIDDLE — pasek „odległość od średniej w odchyleniach” (G każdej sesji) z progiem „3” i sufitem największego możliwego G,
 *   BOTTOM — świat bez efektu rysuje szablon; tu dokładamy tylko kreskę granicy odrzucenia.
 * Te same funkcje rysują piaskownicę, pułapki i zadania (inne pasy), więc nie znają kroków.
 */
import { clamp01, phase } from '../../engine/anim';
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { BANDS, nullFrame, type Band, type ContinuousNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { N, Z_RULE, grubbsCritical, maxG, nullPdf, suspectOf } from './model';

// ───────────────────────────── świat bez efektu (rozkład największego G) ─────────────────────────────

export const NULL_DOMAIN: [number, number] = [1, 3.5];
export const NULL_DIST: ContinuousNull = {
  kind: 'continuous',
  name: () => `największe G z ${fmtInt(N)} wartości z dzwonu`,
  short: () => `G z ${fmtInt(N)} wartości`,
  axisTitle: 'G (w odchyleniach)',
  statLabel: 'G',
  tails: 'greater',
  digits: 2,
  domain: () => NULL_DOMAIN,
  pdf: (x) => nullPdf(x),
};

/** Przerywana kreska granicy odrzucenia w pasie świata bez efektu (rysunek szablonu zostaje bez zmian). */
export function critActors(r: TestResult, show: number): ActorSpec[] {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const crit = grubbsCritical(N);
  const x = f.x(crit);
  return [
    { kind: 'lines', id: 'granica', series: [{ key: 'crit', points: [[x, f.axisY, 0.03], [x, f.top + 0.2, 0.03]], color: 'ink', width: 2, dashed: true, opacity: show, tags: ['granica'] }] },
    { kind: 'labels', id: 'granica-podpis', items: [{ key: 'crit', pos: [x, f.top - 0.35, 0], text: `granica ${fmtFixed(crit, 2)}`, style: 'value', anchor: 'right', opacity: show, tags: ['granica'] }] },
  ];
}

// ───────────────────────────── układ pasów ─────────────────────────────

export interface Bands {
  top: Band;
  middle: Band;
}
export const STEP_BANDS: Bands = { top: BANDS.top, middle: BANDS.middle };

/** Pasy poza kartą kroków: kamera o wysokości widoku 13, `half` — połowa szerokości pasów, `shiftY` — przesunięcie w pionie. */
export function bandsFor(half: number, shiftY = 0): Bands {
  return { top: { x0: -half, x1: half, y0: 0.7 + shiftY, y1: 6.04 + shiftY }, middle: { x0: -half, x1: half, y0: -3.6 + shiftY, y1: -0.32 + shiftY } };
}

/** Co jest już widać (0…1 każdy element); animacja kroku „Miara” przesuwa te liczby od 0 do 1. */
export interface Show {
  fence: number;
  mean: number;
  bands: [number, number, number];
  seg: number;
  strip: number;
}
export const SHOW_ALL: Show = { fence: 0, mean: 1, bands: [1, 1, 1], seg: 1, strip: 1 };
export const SHOW_DATA: Show = { fence: 0, mean: 0, bands: [0, 0, 0], seg: 0, strip: 0 };
export const SHOW_GREY: Show = { ...SHOW_DATA, fence: 1 };
/** Klatka t ∈ [0, 1] kroku, w którym pojawiają się średnia, pasy, odcinek i pasek (płotek znika). */
export function showAt(t: number): Show {
  return { fence: 1 - clamp01(t * 8), mean: phase(t, 0, 0.2), bands: [phase(t, 0.15, 0.35), phase(t, 0.3, 0.5), phase(t, 0.45, 0.65)], seg: phase(t, 0.1, 0.6), strip: phase(t, 0.65, 1) };
}

/** Dziedzina osi wartości: okrągłe granice co 2, z zapasem na podejrzaną. */
export function domainOf(values: readonly number[]): [number, number] {
  return [Math.floor((Math.min(...values) - 2) / 2) * 2, Math.ceil((Math.max(...values) + 1) / 2) * 2];
}

const PLANE_HEIGHT = 2.7;

/** Klocki w kolumnach: równe wartości piętrzą się, a piętrzenie ma wysokość nie większą niż `maxH`. */
function stack(values: readonly number[], x: (v: number) => number, x0: number, base: number, maxH: number, block: number): { pos: Array<[number, number]>; size: number } {
  const pitch = block * 1.06;
  const cols = values.map((v) => Math.round((x(v) - x0) / pitch));
  const counts = new Map<number, number>();
  for (const c of cols) counts.set(c, (counts.get(c) ?? 0) + 1);
  const tallest = Math.max(1, ...counts.values());
  const rise = Math.min(pitch, maxH / tallest);
  const size = Math.min(block, rise / 1.04);
  const rank = new Map<number, number>();
  const pos = values.map((v, i): [number, number] => {
    const r = rank.get(cols[i]) ?? 0;
    rank.set(cols[i], r + 1);
    return [x(v), base + size / 2 + r * rise];
  });
  return { pos, size };
}

export interface ImageOptions {
  bands: Bands;
  /** nazwa wartości w podpisach: 'sesja' | 'klatka' */
  unit: string;
  /** podpis na górze pasa */
  title: string;
  /** wartość górnego płotka z lekcji 1.6 (szary odczyt) — tylko gdy `show.fence` > 0 */
  fence?: number;
  /** domyślnie okrągła dziedzina z danych */
  domain?: [number, number];
}

const ms = (v: number, d: number): string => `${fmtFixed(v, d)} ms`;

/** Rząd wartości, pasy odchyleń, odcinek do podejrzanej i pasek G (wszystko ze stałymi kluczami). */
export function keyImage(values: readonly number[], show: Show, o: ImageOptions): ActorSpec[] {
  const s = suspectOf(values);
  const { top, middle } = o.bands;
  const domain = o.domain ?? domainOf(values);
  const x = linearScale(domain, [top.x0, top.x1]);
  const xc = (v: number): number => Math.min(top.x1, Math.max(top.x0, x(v)));
  const axisY = top.y0 + 0.9;
  const segY = axisY + 1.75;
  const dir = s.value >= s.mean ? 1 : -1;
  const actors: ActorSpec[] = [];

  // pasy 1, 2 i 3 odchylenia (od najszerszego, żeby się nie zasłaniały)
  [3, 2, 1].forEach((k) => {
    const lo = xc(s.mean - k * s.sd);
    const hi = xc(s.mean + k * s.sd);
    actors.push({ kind: 'plane', id: `pas${k}`, center: [(lo + hi) / 2, axisY + PLANE_HEIGHT / 2, -0.15], size: [Math.max(hi - lo, 0.001), PLANE_HEIGHT], normal: 'z', color: 'blueSoft', opacity: 0.2 * show.bands[k - 1], tags: ['pasy'] });
  });

  // rząd wartości
  const row = stack(values, x, top.x0, axisY + 0.35, 1.1, 0.26);
  const items: BlockItem[] = values.map((v, i) => ({
    key: `s${i}`,
    pos: [row.pos[i][0], row.pos[i][1], 0],
    size: row.size,
    color: i === s.index ? 'orange' : 'blue',
    tags: [i === s.index ? 'podejrzana' : 'sesja'],
    info: `${o.unit} ${i + 1}: ${ms(v, 1)}`,
  }));
  actors.push({ kind: 'blocks', id: 'wartosci', shape: 'box', items });
  actors.push({ kind: 'axis', id: 'os-wartosci', from: [top.x0, axisY, 0], to: [top.x1, axisY, 0], ticks: axisTicks(domain, 6, fmtInt), title: o.unit === 'sesja' ? 'średni czas klatki sesji (ms)' : 'czas klatki (ms)' });

  // średnia, odcinek do podejrzanej z kreskami co jedno odchylenie
  const series: LineSeries[] = [
    { key: 'srednia', points: [[x(s.mean), axisY - 0.1, 0.05], [x(s.mean), axisY + 2.9, 0.05]], color: 'accent', width: 3, opacity: show.mean, tags: ['srednia'] },
    { key: 'odcinek', points: [[x(s.mean), segY, 0.06], [x(s.mean) + (x(s.value) - x(s.mean)) * show.seg, segY, 0.06]], color: 'orange', width: 4, opacity: show.seg > 0 ? 1 : 0, tags: ['podejrzana', 'odleglosc'] },
  ];
  [1, 2, 3].forEach((k) => {
    const reach = s.dev * show.seg;
    const vx = x(s.mean + dir * k * s.sd);
    series.push({ key: `kreska${k}`, points: [[vx, segY - 0.2, 0.07], [vx, segY + 0.2, 0.07]], color: 'ink', width: 2, opacity: k * s.sd <= reach + 1e-9 && vx >= top.x0 && vx <= top.x1 ? 1 : 0, tags: ['odleglosc'] });
  });
  if (o.fence !== undefined) series.push({ key: 'plotek', points: [[x(o.fence), axisY, 0.04], [x(o.fence), axisY + PLANE_HEIGHT, 0.04]], color: 'muted', width: 2, dashed: true, opacity: show.fence, tags: ['plotek'] });
  actors.push({ kind: 'lines', id: 'znaczniki', series });

  const labels: LabelItem[] = [
    { key: 'tytul', pos: [top.x0, axisY + 4.6, 0], text: o.title, style: 'title', anchor: 'left', keepLit: true },
    { key: 'podsumowanie', pos: [top.x1, axisY + 3.8, 0], text: `średnia ${fmtFixed(s.mean, 2)} ms, odchylenie ${fmtFixed(s.sd, 3)} ms`, style: 'normal', anchor: 'right', opacity: show.mean, tags: ['srednia'] },
    { key: 'odcinek', pos: [(x(s.mean) + x(s.value)) / 2, segY + 0.45, 0], text: `${ms(s.dev, 2)} = ${fmtFixed(s.g, 2)} odchylenia`, style: 'value', color: 'orange', anchor: 'center', opacity: clamp01((show.seg - 0.6) / 0.4), tags: ['podejrzana', 'odleglosc'] },
  ];
  [1, 2, 3].forEach((k) => {
    const v = s.mean + dir * k * s.sd;
    labels.push({ key: `pas${k}`, pos: [x(v), axisY + PLANE_HEIGHT + 0.3, 0], text: `${dir > 0 ? '+' : '−'}${k}`, style: 'muted', anchor: 'center', opacity: v >= domain[0] && v <= domain[1] ? show.bands[k - 1] : 0, tags: ['pasy'] });
  });
  if (o.fence !== undefined) labels.push({ key: 'plotek', pos: [x(o.fence), axisY + PLANE_HEIGHT + 0.3, 0], text: `płotek ${fmtFixed(o.fence, 2)}`, style: 'muted', anchor: 'center', opacity: show.fence, tags: ['plotek'] });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });

  actors.push(...strip(values, s.mean, s.sd, show.strip, middle, top.x0, top.x1));
  return actors;
}

const STRIP_DOMAIN: [number, number] = [0, 4.5];

/** Pasek „odległość od średniej w odchyleniach” z progiem „3” (lekcja 1.6) i sufitem największego możliwego G. */
function strip(values: readonly number[], m: number, sdv: number, show: number, band: Band, x0: number, x1: number): ActorSpec[] {
  const axisY = band.y0 + 2.1;
  const x = linearScale(STRIP_DOMAIN, [x0, x1]);
  const xc = (v: number): number => Math.min(x1, Math.max(x0, x(v)));
  const gs = values.map((v) => Math.abs(v - m) / sdv);
  const top = Math.max(...gs);
  const st = stack(gs.map((g) => Math.min(g, STRIP_DOMAIN[1])), x, x0, axisY + 0.3, 0.55, 0.26);
  const ceiling = maxG(values.length);
  const items: BlockItem[] = gs.map((g, i) => ({ key: `g${i}`, pos: [st.pos[i][0], st.pos[i][1], 0], size: st.size, color: g === top ? 'orange' : 'blue', opacity: show, tags: [g === top ? 'podejrzana' : 'sesja'] }));
  const lineTop = axisY + 1.2;
  const low = ceiling < Z_RULE;
  return [
    { kind: 'axis', id: 'os-g', from: [x0, axisY, 0], to: [x1, axisY, 0], ticks: axisTicks(STRIP_DOMAIN, 4, fmtInt), title: 'odległość od średniej, w odchyleniach', opacity: show },
    { kind: 'blocks', id: 'wartosci-g', shape: 'box', items },
    {
      kind: 'lines',
      id: 'progi',
      series: [
        { key: 'prog', points: [[xc(Z_RULE), axisY, 0.03], [xc(Z_RULE), lineTop, 0.03]], color: 'ink', width: 2, dashed: true, opacity: show, tags: ['prog'] },
        { key: 'sufit', points: [[xc(ceiling), axisY, 0.03], [xc(ceiling), lineTop, 0.03]], color: 'muted', width: 3, opacity: show, tags: ['sufit'] },
      ],
    },
    {
      kind: 'labels',
      id: 'progi-podpisy',
      items: [
        { key: 'prog', pos: [xc(Z_RULE), axisY + 1.0, 0], text: `próg ${fmtInt(Z_RULE)}`, style: 'value', anchor: low ? 'left' : 'right', opacity: show, tags: ['prog'] },
        // podpis sufitu stoi z drugiej strony jego kreski niż podpis progu; gdy sufit leży za daleko (dużo wartości), zostaje sama kreska
        { key: 'sufit', pos: [xc(ceiling), axisY + 1.0, 0], text: `sufit ${fmtFixed(ceiling, 2)}`, style: 'normal', color: 'muted', anchor: low ? 'right' : 'left', opacity: low || ceiling <= 3.6 ? show : 0, tags: ['sufit'] },
      ],
    },
  ];
}
