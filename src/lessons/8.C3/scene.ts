/**
 * Lekcja 8.C3 — kluczowy obraz karty testu znaków dla par (scena autora na szablonie karty testu):
 *   TOP    — 40 kafelków-testerów (strzałka „←” płynniej, „→” gorzej, „=” bez różnicy; znaczenie niesie kształt znaku, nie kolor);
 *            w kroku 2 kafelki „=” odsuwają się na bok, reszta zamyka luki,
 *   MIDDLE — pasek 36 zmienionych testerów podzielony na „płynniej” i „gorzej”, kreska „pół na pół”, przedział Wilsona;
 *            w odpowiedzi — porównanie wartości p trzech testów par na tych samych 12 graczach w ms,
 *   BOTTOM — świat bez efektu rysuje szablon; tu dochodzi tylko przerywany dzwon.
 * Te same pomocniki (shareBar, diffStrip, pCompare) obsługują piaskownicę i pokazy pułapek.
 */
import { ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { BANDS, nullActors, nullFrame, stepOf, valueAxis, type Band, type CardCtx, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import type { TestResult } from '../../stats/htest';
import { ALPHA, HALF, MS_BASE, N_PLAYERS, bell, countDirections, wilson, type Data, type Directions } from './model';

type C = CardCtx<Data>;

export const ARROW = { better: '←', worse: '→', same: '=' } as const;
export const mOf = (r: TestResult): number => Math.round(stepOf(r, 'n'));
const PX = 29.2; // pikseli na jednostkę sceny kroków i piaskownicy
const textWidth = (text: string, charPx: number): number => (text.length * charPx) / PX;

// ───────────────────────────── świat bez efektu (dla szablonu) ─────────────────────────────

/** Rozkład dwumianowy(m; ½) liczby „gorzej” wśród m zmienionych; środek m / 2 (dla piaskownicy: nullDistFor). */
export function nullDistFor(m: number, showFrom = 'p-wartosc'): DiscreteNull {
  return {
    kind: 'discrete',
    name: () => `rozkład dwumianowy (${fmtInt(m)}; ${fmtNum(HALF, 1)})`,
    short: () => `dwumianowy (${fmtInt(m)}; ${fmtNum(HALF, 1)})`,
    axisTitle: 'liczba „gorzej” wśród zmienionych',
    statLabel: 'gorzej',
    digits: 0,
    center: m / 2,
    showFrom,
    pmf: () => Array.from({ length: m + 1 }, (_, k) => ({ x: k, p: binomialPmf(k, m, HALF) })),
  };
}

/** Szablon dostaje rozkład dla liczby zmienionych z danych lekcji (stała 36). */
export const NULL_DIST = (m: number): DiscreteNull => nullDistFor(m);
/** Podgląd w kroku „Świat bez efektu”: tylko lewy ogon (lustrzany dołoży krok z wartością p). */
export const oneSided = (m: number): DiscreteNull => ({ ...nullDistFor(m), tails: 'less' });

// ───────────────────────────── górny pas: kafelki testerów ─────────────────────────────

const COLS = 10;
const ROW_PITCH = 0.82;

type Pos = [number, number];

/** Miejsca kafelków: siatka w kolejności danych (from) i układ po odsunięciu „bez różnicy” na dolny rząd (to). */
function tileSlots(diffs: readonly number[], band: Band): { from: Pos[]; to: Pos[]; pitchX: number; sideY: number } {
  const pitchX = (band.x1 - band.x0) / COLS;
  const slot = (j: number): Pos => [band.x0 + pitchX * ((j % COLS) + 0.5), band.y1 - 1.05 - ROW_PITCH * Math.floor(j / COLS)];
  const sideY = band.y1 - 1.05 - ROW_PITCH * 4;
  let changed = 0;
  let side = 0;
  const to = diffs.map((d): Pos => (d === 0 ? [band.x0 + pitchX * (side++ + 0.5), sideY] : slot(changed++)));
  return { from: diffs.map((_, i) => slot(i)), to, pitchX, sideY };
}

/** 40 kafelków; `aside` ∈ [0, 1] — postęp odsuwania kafelków „bez różnicy”. */
export function topBand(diffs: readonly number[], aside: number, band: Band = BANDS.top, id = 'dane'): ActorSpec[] {
  const { from, to, pitchX, sideY } = tileSlots(diffs, band);
  const e = ease(aside);
  const c = countDirections(diffs);
  // w ruchu strzałki bledną (kafelki mijają się), po zatrzymaniu wracają
  const glyphOpacity = e <= 0 || e >= 1 ? 1 : Math.max(0, 1 - 20 * Math.min(e, 1 - e));
  const items: BlockItem[] = [];
  const glyphs: LabelItem[] = [];
  diffs.forEach((d, i) => {
    const kind = d < 0 ? 'better' : d > 0 ? 'worse' : 'same';
    const x = lerp(from[i][0], to[i][0], e);
    const y = lerp(from[i][1], to[i][1], e);
    const word = d < 0 ? 'płynniej' : d > 0 ? 'gorzej' : 'bez różnicy';
    items.push({
      key: `t${i}`,
      pos: [x, y, 0],
      size: [pitchX * 0.84, 0.62, 0.1],
      color: d === 0 ? 'neutral' : 'muted',
      opacity: d === 0 ? lerp(1, 0.6, e) : 1,
      tags: d < 0 ? ['plynniej', 'zmienione'] : d > 0 ? ['gorzej', 'zmienione'] : ['remis'],
      info: `tester ${i + 1}: ${word}`,
    });
    glyphs.push({ key: `g${i}`, pos: [x, y, 0.1], text: ARROW[kind], style: 'value', color: d < 0 ? 'ink' : d > 0 ? 'accent' : 'ink', anchor: 'center', opacity: glyphOpacity, tags: d < 0 ? ['plynniej', 'zmienione'] : d > 0 ? ['gorzej', 'zmienione'] : ['remis'] });
  });
  const legend =
    e < 0.5
      ? `${ARROW.better} ${fmtInt(c.better)} płynniej · ${ARROW.worse} ${fmtInt(c.worse)} gorzej · ${ARROW.same} ${fmtInt(c.same)} bez różnicy`
      : `zmienionych: ${fmtInt(c.better + c.worse)} (${ARROW.better} ${fmtInt(c.better)} płynniej, ${ARROW.worse} ${fmtInt(c.worse)} gorzej)`;
  const labels: LabelItem[] = [
    { key: 'legend', pos: [band.x0, band.y1 - 0.25, 0], text: legend, style: 'normal', anchor: 'left', keepLit: true },
    { key: 'side', pos: [band.x0 + pitchX * (c.same + 0.15), sideY, 0], text: `${ARROW.same} bez różnicy: nie liczą się`, style: 'normal', anchor: 'left', opacity: e, tags: ['remis'] },
  ];
  return [
    { kind: 'blocks', id: `${id}-tiles`, shape: 'box', items },
    { kind: 'labels', id: `${id}-glyphs`, items: glyphs },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}

// ───────────────────────────── środkowy pas: odsetek poprawionych ─────────────────────────────

/** Pasek zmienionych testerów (płynniej po lewej, gorzej po prawej) na osi odsetka; kreska „pół na pół”; przedział Wilsona. */
export function changedBar(better: number, worse: number, interval: number, band: Band = BANDS.middle): ActorSpec[] {
  const m = better + worse;
  const share = better / m;
  // oś kończy się 0,6 jednostki przed krawędzią pasa: podpis kreski „100%” nie wejdzie pod nakładkę karty
  const x0 = band.x0;
  const x1 = band.x1 - 0.6;
  const x = (f: number): number => x0 + f * (x1 - x0);
  const axisY = band.y0 + 0.9;
  const barY = axisY + 0.65;
  const w = wilson(better, m);
  const blocks: BlockItem[] = [
    { key: 'better', pos: [x(share / 2), barY, 0], size: [Math.max(0.001, share * (x1 - x0)), 0.5, 0.1], color: 'ink', tags: ['plynniej', 'zmienione'] },
    { key: 'worse', pos: [x(share + (1 - share) / 2), barY, 0], size: [Math.max(0.001, (1 - share) * (x1 - x0)), 0.5, 0.1], color: 'accent', tags: ['gorzej', 'zmienione'] },
  ];
  const ivY = axisY + 1.65;
  const series: LineSeries[] = [
    { key: 'half', points: [[x(0.5), axisY, 0.05], [x(0.5), axisY + 0.85, 0.05]], color: 'ink', width: 2, dashed: true, tags: ['pol'] },
    { key: 'iv', points: [[x(w.lower), ivY, 0.05], [x(w.upper), ivY, 0.05]], color: 'orange', width: 5, opacity: interval, tags: ['przedzial'] },
    { key: 'ivL', points: [[x(w.lower), ivY - 0.14, 0.05], [x(w.lower), ivY + 0.14, 0.05]], color: 'orange', width: 3, opacity: interval, tags: ['przedzial'] },
    { key: 'ivR', points: [[x(w.upper), ivY - 0.14, 0.05], [x(w.upper), ivY + 0.14, 0.05]], color: 'orange', width: 3, opacity: interval, tags: ['przedzial'] },
    { key: 'ivM', points: [[x(share), ivY - 0.24, 0.06], [x(share), ivY + 0.24, 0.06]], color: 'ink', width: 3, opacity: interval, tags: ['przedzial', 'odsetek'] },
  ];
  const labels: LabelItem[] = [
    { key: 'better', pos: [x0, axisY + 1.1, 0], text: `${ARROW.better} płynniej ${fmtInt(better)}`, style: 'normal', color: 'ink', anchor: 'left', tags: ['plynniej'] },
    { key: 'worse', pos: [x1, axisY + 1.1, 0], text: `gorzej ${fmtInt(worse)} ${ARROW.worse}`, style: 'normal', color: 'accent', anchor: 'right', tags: ['gorzej'] },
    { key: 'half', pos: [x(0.5), axisY + 1.1, 0], text: 'pół na pół', style: 'muted', anchor: 'center', tags: ['pol'] },
    { key: 'iv', pos: [x(w.upper), ivY + 0.5, 0], text: `przedział Wilsona ${fmtPct(w.lower)} … ${fmtPct(w.upper)}`, style: 'normal', color: 'orange', anchor: 'right', opacity: interval, tags: ['przedzial'] },
  ];
  return [
    { kind: 'blocks', id: 'pasek-bloki', shape: 'box', items: blocks },
    valueAxis('pasek-os', [0, 100], x0, x1, axisY, '', (v) => `${fmtNum(v, 0)}%`, 5),
    { kind: 'lines', id: 'pasek-linie', series },
    { kind: 'labels', id: 'pasek-podpisy', items: labels },
  ];
}

// ───────────────────────────── dzwon w pasie świata bez efektu ─────────────────────────────

/** Przerywany dzwon o środku m / 2 i odchyleniu pierwiastek z (m / 4) na osi świata bez efektu. */
export function bellActors(r: TestResult, z: number, p: number, opacity: number): ActorSpec[] {
  const m = mOf(r);
  const spec = nullDistFor(m);
  const f = nullFrame(spec, r, BANDS.bottom);
  const sd = Math.sqrt(m * HALF * HALF);
  const pdf = (v: number): number => Math.exp(-((v - m / 2) ** 2) / (2 * sd * sd)) / (sd * Math.sqrt(2 * Math.PI));
  const [d0, d1] = f.domain;
  const pts = Array.from({ length: 121 }, (_, i): [number, number, number] => {
    const v = d0 + ((d1 - d0) * i) / 120;
    return [f.x(v), f.axisY + f.h(pdf(v)), 0.03];
  });
  return [
    { kind: 'lines', id: 'dzwon', series: [{ key: 'bell', points: pts, color: 'neutral', width: 3, dashed: true, opacity, tags: ['dzwon'] }] },
    { kind: 'labels', id: 'dzwon-podpis', items: [{ key: 'bell', pos: [BANDS.bottom.x1, BANDS.bottom.y1 - 0.6, 0], text: `przerywany dzwon: z = ${fmtFixed(z, 1)}, p = ${fmtFixed(p, 4)}`, style: 'muted', color: 'neutral', anchor: 'right', opacity, tags: ['dzwon'] }] },
  ];
}

// ───────────────────────────── porównanie trzech testów par (wartości p) ─────────────────────────────

export interface PRow {
  name: string;
  p: number;
}

const P_DOMAIN: [number, number] = [-3.5, 0];
const P_MIN = 10 ** P_DOMAIN[0];

/** Wartości p na osi logarytmicznej (0,001 … 1): jedna kropka na test, kreska progu 0,05; tytuł osi jest w podpisie u góry. */
export function pCompare(rows: readonly PRow[], band: Band, title: string, id = 'porownanie'): ActorSpec[] {
  const { x0, x1 } = band;
  const x = (p: number): number => x0 + ((Math.log10(Math.max(p, P_MIN)) - P_DOMAIN[0]) / (P_DOMAIN[1] - P_DOMAIN[0])) * (x1 - x0);
  const compact = band.y1 - band.y0 < 5;
  const axisY = band.y0 + (compact ? 0.7 : 0.9);
  const pitch = compact ? 0.62 : Math.min(0.8, (band.y1 - axisY - 1.2) / Math.max(1, rows.length));
  const tickVals = [1e-3, 1e-2, 1e-1, 1];
  const ticks = tickVals.map((v) => ({ t: (Math.log10(v) - P_DOMAIN[0]) / (P_DOMAIN[1] - P_DOMAIN[0]), label: fmtNum(v, 3) }));
  const top = axisY + 0.45 + pitch * (rows.length - 1) + 0.3;
  const dots: BlockItem[] = rows.map((r, i) => ({ key: `p${i}`, pos: [x(r.p), axisY + 0.45 + pitch * i, 0], size: 0.3, color: 'accent', tags: ['porownanie'], info: `${r.name}: p = ${fmtFixed(r.p, 4)}` }));
  const labels: LabelItem[] = [{ key: 'title', pos: [x0, top + 0.8, 0], text: title, style: 'muted', anchor: 'left', keepLit: true }];
  rows.forEach((r, i) => {
    const y = axisY + 0.45 + pitch * i;
    const right = x(r.p) < (x0 + x1) / 2;
    labels.push({ key: `n${i}`, pos: [x0, y, 0], text: r.name, style: 'normal', anchor: 'left', keepLit: true });
    labels.push({ key: `v${i}`, pos: [x(r.p) + (right ? 0.3 : -0.3), y, 0], text: `p = ${r.p < P_MIN ? `< ${fmtFixed(P_MIN, 4)}` : fmtFixed(r.p, 4)}`, style: 'normal', color: 'accent', anchor: right ? 'left' : 'right', tags: ['porownanie'] });
  });
  const series: LineSeries[] = [{ key: 'alpha', points: [[x(0.05), axisY, 0.05], [x(0.05), top, 0.05]], color: 'ink', width: 2, dashed: true }];
  labels.push({ key: 'alpha', pos: [x(0.05) + 0.15, top + 0.2, 0], text: `próg ${fmtNum(ALPHA, 2)}`, style: 'muted', anchor: 'left' });
  return [
    { kind: 'axis', id: `${id}-os`, from: [x0, axisY, 0], to: [x1, axisY, 0], ticks },
    { kind: 'blocks', id: `${id}-kropki`, shape: 'sphere', items: dots },
    { kind: 'lines', id: `${id}-linie`, series },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Trzy testy par na dwunastu graczach z 8.C1 (liczby stałe lekcji). */
export const baseRows = (): PRow[] => [
  { name: 'znaków', p: MS_BASE.pSign },
  { name: 'Wilcoxon', p: MS_BASE.pWilcoxon },
  { name: 't dla par', p: MS_BASE.pT },
];

// ───────────────────────────── pasek udziałów (piaskownica, pułapka 2) ─────────────────────────────

export interface Seg {
  key: string;
  count: number;
  color: Color;
  text: string;
  tags?: string[];
}

/** Poziomy pasek z odcinków proporcjonalnych do liczebności; podpisy nad odcinkami (w razie ciasnoty w drugim rzędzie). */
export function shareBar(id: string, band: Band, segs: readonly Seg[], y: number, height = 0.8): ActorSpec[] {
  const total = Math.max(1, segs.reduce((a, s) => a + s.count, 0));
  const W = band.x1 - band.x0;
  let at = band.x0;
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const rowEnd = [-Infinity, -Infinity];
  for (const s of segs) {
    const w = (s.count / total) * W;
    blocks.push({ key: s.key, pos: [at + w / 2, y, 0], size: [Math.max(0.001, w), height, 0.1], color: s.color, tags: s.tags ?? [] });
    if (s.count > 0) {
      const tw = textWidth(s.text, 7);
      const cx = Math.min(band.x1 - tw / 2, Math.max(band.x0 + tw / 2, at + w / 2));
      const row = cx - tw / 2 >= rowEnd[0] + 0.2 ? 0 : 1;
      rowEnd[row] = cx + tw / 2;
      labels.push({ key: s.key, pos: [cx, y + height / 2 + 0.4 + 0.6 * row, 0], text: s.text, style: 'normal', anchor: 'center', tags: s.tags ?? [] });
    }
    at += w;
  }
  return [
    { kind: 'blocks', id: `${id}-bloki`, shape: 'box', items: blocks },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Trzy odcinki: płynniej, gorzej, bez różnicy (z liczbą i odsetkiem wszystkich). */
export function directionSegs(c: Directions): Seg[] {
  const n = Math.max(1, c.better + c.worse + c.same);
  const pct = (k: number): string => fmtPct(k / n);
  return [
    { key: 'better', count: c.better, color: 'ink', text: `${ARROW.better} płynniej ${fmtInt(c.better)} (${pct(c.better)})`, tags: ['plynniej'] },
    { key: 'worse', count: c.worse, color: 'accent', text: `gorzej ${fmtInt(c.worse)} (${pct(c.worse)}) ${ARROW.worse}`, tags: ['gorzej'] },
    { key: 'same', count: c.same, color: 'neutral', text: `${ARROW.same} bez różnicy ${fmtInt(c.same)} (${pct(c.same)})`, tags: ['remis'] },
  ];
}

// ───────────────────────────── różnice w milisekundach (dwunastu graczy) ─────────────────────────────

/** Oś zmiany czasu klatki i klocki-gracze (jeden na gracza): poprawa „ink”, pogorszenie „accent”; kreska zera i średniej. */
export function diffStrip(id: string, diffs: readonly number[], band: Band): ActorSpec[] {
  const hi = Math.max(1.5, Math.ceil(Math.max(...diffs) + 0.5));
  const domain: [number, number] = [-2.5, hi];
  const axisY = band.y0 + 0.9;
  const x = (v: number): number => band.x0 + ((v - domain[0]) / (domain[1] - domain[0])) * (band.x1 - band.x0);
  const size = 0.5;
  const pitch = size * 1.1;
  const counts = new Map<number, number>();
  const items: BlockItem[] = diffs.map((d, i) => {
    const col = Math.round((x(d) - band.x0) / pitch);
    const r = counts.get(col) ?? 0;
    counts.set(col, r + 1);
    return { key: `${id}${i}`, pos: [x(d), axisY + 0.35 + size / 2 + r * pitch, 0], size, color: d < 0 ? 'ink' : d > 0 ? 'accent' : 'neutral', tags: ['gracz'], info: `gracz ${i + 1}: ${fmtSigned(d, 1)} ms` };
  });
  const mean = diffs.reduce((a, b) => a + b, 0) / Math.max(1, diffs.length);
  const top = band.y1 - 1.6;
  const series: LineSeries[] = [
    { key: 'zero', points: [[x(0), axisY, 0.05], [x(0), top, 0.05]], color: 'neutral', width: 2, dashed: true },
    { key: 'mean', points: [[x(mean), axisY, 0.06], [x(mean), top, 0.06]], color: 'orange', width: 4, tags: ['srednia'] },
  ];
  const labels: LabelItem[] = [
    { key: 'mean', pos: [x(mean), top + 0.4, 0], text: `średnia zmiana ${fmtSigned(mean, 2)} ms`, style: 'value', color: 'orange', anchor: x(mean) > (band.x0 + band.x1) / 2 ? 'right' : 'left', tags: ['srednia'] },
    { key: 'zero', pos: [x(0) + (x(mean) > x(0) ? -0.15 : 0.15), top - 0.35, 0], text: 'bez zmiany', style: 'muted', anchor: x(mean) > x(0) ? 'right' : 'left' },
    { key: 'cnt', pos: [band.x0, band.y1 - 0.25, 0], text: `${fmtInt(diffs.filter((d) => d < 0).length)} z ${fmtInt(diffs.length)} graczy przyspieszyło`, style: 'normal', anchor: 'left', keepLit: true },
  ];
  return [
    { kind: 'blocks', id: `${id}-bloki`, shape: 'box', items },
    valueAxis(`${id}-os`, domain, band.x0, band.x1, axisY, 'zmiana czasu klatki gracza „po − przed” (ms)', (v) => fmtFixed(v, 1), 6),
    { kind: 'lines', id: `${id}-linie`, series },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

// ───────────────────────────── kluczowy obraz kroków ─────────────────────────────

export interface Look {
  aside: number;
  nullMode: 'none' | 'one';
  interval: number;
}

/** Wygląd obrazu dla danego miejsca w karcie. Od kroku „wartość p” świat bez efektu rysuje szablon. */
export function lookOf(c: C): Look {
  return {
    aside: c.reached('bez-roznicy') ? 1 : 0,
    nullMode: !c.reached('p-wartosc') && c.reached('swiat') ? 'one' : 'none',
    interval: c.reached('efekt') ? 1 : 0,
  };
}

/** Aktorzy sceny autora: kafelki, pasek zmienionych (od „świata bez efektu”), odczyt z milisekund (odpowiedź), dzwon. */
export function keyImage(c: C, look: Look = lookOf(c)): ActorSpec[] {
  const actors = topBand(c.data.diffs, look.aside);
  const d = countDirections(c.data.diffs);
  if (c.reached('odpowiedz')) actors.push(...pCompare(baseRows(), BANDS.middle, `wartość p (skala log.): ${fmtInt(N_PLAYERS)} graczy w ms, trzy testy`));
  else if (c.reached('swiat')) actors.push(...changedBar(d.better, d.worse, look.interval));
  if (look.nullMode === 'one') actors.push(...nullActors(oneSided(d.better + d.worse), c.result, BANDS.bottom, { showP: false }));
  if (c.reached('p-wartosc') && !c.reached('efekt')) {
    const b = bell(stepOf(c.result, 'above'), mOf(c.result));
    actors.push(...bellActors(c.result, b.z, b.p, 1));
  }
  return actors;
}
