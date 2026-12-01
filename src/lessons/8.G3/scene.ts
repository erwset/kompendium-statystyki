/**
 * Lekcja 8.G3 — kluczowy obraz karty (scena autora) i pomocniki rysowania dla piaskownicy i pułapek.
 *   TOP    — wykres punktowy „gracze × czas klatki” z prostą (krok 1), potem reszty w kolejności minut jako słupki;
 *            w kroku DW między sąsiednimi słupkami pojawiają się pomarańczowe „schodki” zmian reszt,
 *   MIDDLE — zależnie od kroku: odczyt wzoru dla nachylenia (szary przedział), znaki reszt, ułamek DW z dwóch pasków,
 *            pasek 0–4 ze strefami z tablicy, porównanie przedziału „wzór” i „uczciwy”.
 * Pas BOTTOM (świat bez efektu, histogram symulacji) rysuje szablon.
 * Kolory: niebieski = dane i reszty; pomarańczowy = zmiany reszt i strefy alarmu; accent = wynik; blueSoft = świat bez pamięci.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { BANDS, valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { ALPHA, DW_LOWER, DW_UPPER, ZONE_TEXT, dwParts, honestOf, signPattern, type Fit, type Zone } from './model';

export const X_DOMAIN: [number, number] = [15, 42];
export const Y_DOMAIN: [number, number] = [16, 24];
export const SLOPE_DOMAIN: [number, number] = [0, 0.4];
const RESID_MAX = 3;

/** Lewy margines pasa na oś pionową (jej podpisy i tytuł wyśrodkowany nad osią). */
const LEFT = 1.9;

interface Plot {
  x0: number;
  x1: number;
  axisY: number;
  top: number;
}

/** Pole wykresu w pasie: oś pozioma 0,9 jednostki nad dołem, oś pionowa LEFT od lewej krawędzi, zapas nad tytułem osi. */
export function plotOf(band: Band, left = LEFT): Plot {
  return { x0: band.x0 + left, x1: band.x1 - 0.1, axisY: band.y0 + 0.9, top: band.y1 - 0.5 };
}

const text = (key: string, x: number, y: number, t: string, o: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [x, y, 0], text: t, anchor: 'left', ...o });

// ───────────────────────────── wykres punktowy z prostą ─────────────────────────────

export interface ScatterOptions {
  id: string;
  band: Band;
  x: readonly number[];
  y: readonly number[];
  fit: Fit;
  xDomain?: [number, number];
  yDomain?: [number, number];
  /** Krycie pionowych odcinków reszt. */
  segments?: number;
  /** Podpis prostej nad polem wykresu. */
  equation?: string;
  left?: number;
}

export function scatterActors(o: ScatterOptions): ActorSpec[] {
  const p = plotOf(o.band, o.left);
  const xd = o.xDomain ?? X_DOMAIN;
  const yd = o.yDomain ?? Y_DOMAIN;
  const sx = linearScale(xd, [p.x0, p.x1]);
  const sy = linearScale(yd, [p.axisY, p.top]);
  const seg = o.segments ?? 0;
  const items: BlockItem[] = o.x.map((xi, i) => ({
    key: `p${i}`,
    pos: [sx(xi), sy(o.y[i]), 0.05],
    size: 0.2,
    color: 'blue',
    tags: ['punkty'],
    info: `minuta ${i + 1}: ${fmtInt(xi)} graczy, ${fmtFixed(o.y[i], 1)} ms`,
  }));
  const series: LineSeries[] = [
    { key: 'prosta', points: [[p.x0, sy(o.fit.intercept + o.fit.slope * xd[0]), 0.02], [p.x1, sy(o.fit.intercept + o.fit.slope * xd[1]), 0.02]], color: 'ink', width: 3, tags: ['prosta'] },
    ...o.x.map((xi, i): LineSeries => ({ key: `r${i}`, points: [[sx(xi), sy(o.y[i]), 0.01], [sx(xi), sy(o.fit.fitted[i]), 0.01]], color: 'blueSoft', width: 2, opacity: seg, tags: ['reszty'] })),
  ];
  const actors: ActorSpec[] = [
    valueAxis(`${o.id}-x`, xd, p.x0, p.x1, p.axisY, 'gracze w Arenie', fmtInt, 4),
    { kind: 'axis', id: `${o.id}-y`, from: [p.x0, p.axisY, 0], to: [p.x0, p.top, 0], ticks: axisTicks(yd, 4, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
    { kind: 'blocks', id: `${o.id}-pts`, shape: 'sphere', items },
    { kind: 'lines', id: `${o.id}-lines`, series },
  ];
  if (o.equation !== undefined) actors.push({ kind: 'labels', id: `${o.id}-eq`, items: [text('eq', p.x0 + 0.25, p.top - 0.15, o.equation, { tags: ['prosta'] })] });
  return actors;
}

// ───────────────────────────── reszty w kolejności ─────────────────────────────

export interface BarsOptions {
  id: string;
  band: Band;
  e: readonly number[];
  /** Tytuł osi poziomej (kolejność reszt). */
  xTitle: string;
  /** Postęp pojawiania się „schodków” zmian: 0 = brak, 1 = wszystkie. */
  clamps?: number;
  /** Granica osi pionowej w ms (±). */
  yMax?: number;
  left?: number;
}

export function barsActors(o: BarsOptions): ActorSpec[] {
  const p = plotOf(o.band, o.left);
  const n = o.e.length;
  const ymax = o.yMax ?? RESID_MAX;
  const zero = (p.axisY + p.top) / 2;
  const k = (p.top - p.axisY) / (2 * ymax);
  const xa = p.x0 + 0.3;
  const xb = p.x1 - 0.1;
  const sx = linearScale([0.5, n + 0.5], [xa, xb]);
  const w = ((xb - xa) / n) * 0.7;
  const yOf = (v: number): number => zero + Math.max(-ymax, Math.min(ymax, v)) * k;
  const items: BlockItem[] = o.e.map((v, i) => {
    const h = Math.max(Math.abs(yOf(v) - zero), 0.001);
    return { key: `b${i}`, pos: [sx(i + 1), zero + (yOf(v) - zero) / 2, 0], size: [w, h, 0.1], color: 'blue', tags: ['reszty'], info: `minuta ${i + 1}: reszta ${fmtFixed(v, 2)} ms` };
  });
  const prog = o.clamps ?? 0;
  const steps: LineSeries[] = [];
  for (let i = 1; i < n; i++) {
    const shown = prog >= 1 ? 1 : phase(prog, (i - 1) / (n - 1), (i - 1) / (n - 1) + 0.04);
    const xm = (sx(i) + sx(i + 1)) / 2;
    steps.push({ key: `d${i}`, points: [[sx(i), yOf(o.e[i - 1]), 0.2], [xm, yOf(o.e[i - 1]), 0.2], [xm, yOf(o.e[i]), 0.2], [sx(i + 1), yOf(o.e[i]), 0.2]], color: 'orange', width: 2, opacity: shown, tags: ['zmiany'] });
  }
  const step = ymax <= 3 ? 2 : 4;
  return [
    valueAxis(`${o.id}-x`, [0.5, n + 0.5], xa, xb, p.axisY, o.xTitle, fmtInt, 4),
    { kind: 'axis', id: `${o.id}-y`, from: [p.x0, p.axisY, 0], to: [p.x0, p.top, 0], ticks: axisTicks([-ymax, ymax], 2 * ymax / step, (v) => fmtNum(v)), tickDir: [-1, 0, 0], title: 'reszta (ms)' },
    { kind: 'lines', id: `${o.id}-zero`, series: [{ key: 'zero', points: [[p.x0, zero, 0.01], [p.x1, zero, 0.01]], color: 'ink', width: 1.5 }] },
    { kind: 'blocks', id: `${o.id}-bars`, shape: 'box', items },
    { kind: 'lines', id: `${o.id}-steps`, series: steps },
  ];
}

// ───────────────────────────── panele pasa MIDDLE ─────────────────────────────

/** Znaki reszt: ile razy znak się zmienia, najdłuższa seria. */
export function signsActors(band: Band, e: readonly number[], op = 1): ActorSpec[] {
  const s = signPattern(e);
  const n = e.length;
  const y = band.y1 - 0.5;
  return [
    {
      kind: 'labels',
      id: 'znaki',
      items: [
        text('z1', band.x0 + 0.1, y, `znak reszty zmienia się ${fmtCount(s.changes, 'raz', 'razy', 'razy')} na ${fmtInt(n - 1)} przejść`, { opacity: op, tags: ['reszty'] }),
        text('z2', band.x0 + 0.1, y - 0.7, `bez pamięci: ok. ${krotnie((n - 1) / 2, 1)}`, { style: 'muted', opacity: op }),
        text('z3', band.x0 + 0.1, y - 1.4, `najdłuższa seria jednego znaku: ${fmtCount(s.longest, 'minuta', 'minuty', 'minut')}`, { opacity: op, tags: ['reszty'] }),
      ],
    },
  ];
}

/** DW jako ułamek: pasek sumy kwadratów zmian (pomarańczowy) na tle paska sumy kwadratów reszt (niebieski). */
export function ratioActors(band: Band, e: readonly number[], op = 1): ActorSpec[] {
  const { num, den, dw } = dwParts(e);
  const x0 = band.x0 + 0.1;
  const full = band.x1 - band.x0 - 0.2;
  const lenA = Math.min(full, (num / den) * full);
  const yA = band.y1 - 0.95;
  const yB = band.y1 - 2.15;
  const bars: BlockItem[] = [
    { key: 'zmiany', pos: [x0 + lenA / 2, yA, 0], size: [Math.max(lenA, 0.001), 0.5, 0.1], color: 'orange', opacity: op, tags: ['zmiany'] },
    { key: 'reszty', pos: [x0 + full / 2, yB, 0], size: [full, 0.5, 0.1], color: 'blue', opacity: op, tags: ['reszty'] },
  ];
  const labels: LabelItem[] = [
    text('a', x0, yA + 0.5, `suma kwadratów zmian reszt: ${fmtFixed(num, 2)}`, { opacity: op, tags: ['zmiany'] }),
    text('b', x0, yB + 0.5, `suma kwadratów reszt: ${fmtFixed(den, 2)}`, { opacity: op, tags: ['reszty'] }),
    text('dw', band.x1 - 0.1, yA + 0.5, `DW = ${fmtFixed(dw, 3)}`, { anchor: 'right', style: 'value', color: 'accent', opacity: op, tags: ['dw'] }),
  ];
  return [{ kind: 'blocks', id: 'ulamek', shape: 'box', items: bars }, { kind: 'labels', id: 'ulamek-podpisy', items: labels }];
}

const ZONE_LABEL: Record<'low' | 'mid' | 'high', string> = { low: 'pamięć dodatnia', mid: 'brak dowodu', high: 'naprzemienność' };

/** Pasek 0–4 ze strefami z tablicy i znacznikiem DW. `table` = czy granice tablicy są znane (tylko dla 40 punktów). */
export function zonesActors(id: string, band: Band, dw: number, o: { table?: boolean; op?: number; note?: string } = {}): ActorSpec[] {
  const op = o.op ?? 1;
  const table = o.table ?? true;
  const x0 = band.x0 + 0.2;
  const x1 = band.x1 - 0.2;
  const sx = linearScale([0, 4], [x0, x1]);
  // oś bez tytułu: tytuł schodziłby pod pas, na świat bez efektu (opis osi daje podpis przy znaczniku DW)
  const axisY = band.y0 + 0.9;
  const cy = axisY + 0.4;
  const zone = (key: string, a: number, b: number, color: Color): BlockItem => ({ key, pos: [sx((a + b) / 2), cy, 0], size: [Math.max(sx(b) - sx(a), 0.001), 0.5, 0.05], color, opacity: op, tags: ['strefa'] });
  const items: BlockItem[] = table
    ? [zone('z0', 0, DW_LOWER, 'orangeSoft'), zone('z1', DW_LOWER, DW_UPPER, 'neutral'), zone('z2', DW_UPPER, 4 - DW_UPPER, 'blueSoft'), zone('z3', 4 - DW_UPPER, 4 - DW_LOWER, 'neutral'), zone('z4', 4 - DW_LOWER, 4, 'orangeSoft')]
    : [zone('z0', 0, 4, 'blueSoft')];
  const labels: LabelItem[] = [];
  if (table) {
    labels.push(
      text('n0', sx(DW_LOWER / 2), cy, ZONE_LABEL.low, { anchor: 'center', opacity: op }),
      text('n2', sx(2), cy, ZONE_LABEL.mid, { anchor: 'center', style: 'muted', opacity: op }),
      text('n4', sx(4 - DW_LOWER / 2), cy, ZONE_LABEL.high, { anchor: 'center', opacity: op }),
      text('t0', sx(DW_LOWER), axisY + 1.1, fmtFixed(DW_LOWER, 2), { anchor: 'right', style: 'muted', opacity: op }),
      text('t1', sx(DW_UPPER) - 0.12, axisY + 1.1, fmtFixed(DW_UPPER, 2), { anchor: 'left', style: 'muted', opacity: op }),
      text('t2', sx(4 - DW_UPPER) + 0.12, axisY + 1.1, fmtFixed(4 - DW_UPPER, 2), { anchor: 'right', style: 'muted', opacity: op }),
      text('t3', sx(4 - DW_LOWER), axisY + 1.1, fmtFixed(4 - DW_LOWER, 2), { anchor: 'left', style: 'muted', opacity: op }),
    );
  }
  const mark = Math.min(x1, Math.max(x0, sx(dw)));
  labels.push(text('dw', mark, axisY + 1.8, `DW = ${fmtFixed(dw, 3)}`, { anchor: 'center', style: 'value', color: 'accent', opacity: op, tags: ['dw'] }));
  if (o.note) labels.push(text('note', x1, band.y1 - 0.2, o.note, { anchor: 'right', style: 'muted', opacity: op }));
  return [
    { kind: 'blocks', id: `${id}-strefy`, shape: 'box', items },
    { ...valueAxis(`${id}-os`, [0, 4], x0, x1, axisY, '', fmtInt, 5), opacity: op },
    { kind: 'lines', id: `${id}-znacznik`, series: [{ key: 'dw', points: [[mark, axisY, 0.05], [mark, axisY + 1.5, 0.05]], color: 'accent', width: 3, opacity: op, tags: ['dw'] }] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

export const zoneName = (z: Zone): string => ZONE_TEXT[z];

export interface IntervalNumbers {
  slope: number;
  naiveLo: number;
  naiveHi: number;
  honestLo: number;
  honestHi: number;
}

/** Przedział nachylenia ze wzoru (niebieski, „świat bez pamięci”) i uczciwy przedział (accent), który pojawia się, gdy `honest` > 0. */
export function intervalActors(band: Band, n: IntervalNumbers, honest: number): ActorSpec[] {
  const x0 = band.x0 + 0.2;
  const x1 = band.x1 - 0.2;
  const sx = linearScale(SLOPE_DOMAIN, [x0, x1]);
  const axisY = band.y0 + 0.9;
  const yN = axisY + 0.4;
  const yH = axisY + 1.4;
  const cap = 0.12;
  const seg = (key: string, a: number, b: number, y: number, color: Color, width: number, op: number, tag: string): LineSeries => ({ key, points: [[sx(a), y, 0.05], [sx(b), y, 0.05]], color, width, opacity: op, tags: [tag] });
  const caps = (key: string, a: number, b: number, y: number, color: Color, op: number, tag: string): LineSeries[] => [
    { key: `${key}a`, points: [[sx(a), y - cap, 0.05], [sx(a), y + cap, 0.05]], color, width: 3, opacity: op, tags: [tag] },
    { key: `${key}b`, points: [[sx(b), y - cap, 0.05], [sx(b), y + cap, 0.05]], color, width: 3, opacity: op, tags: [tag] },
  ];
  const series: LineSeries[] = [
    seg('wzor', n.naiveLo, n.naiveHi, yN, 'blueSoft', 6, 1, 'wzor'),
    ...caps('wzor', n.naiveLo, n.naiveHi, yN, 'blueSoft', 1, 'wzor'),
    seg('uczciwy', n.honestLo, n.honestHi, yH, 'accent', 6, honest, 'uczciwy'),
    ...caps('uczciwy', n.honestLo, n.honestHi, yH, 'accent', honest, 'uczciwy'),
    { key: 'nachylenie', points: [[sx(n.slope), axisY + 0.15, 0.06], [sx(n.slope), yH + 0.3, 0.06]], color: 'ink', width: 2, tags: ['prosta'] },
  ];
  const labels: LabelItem[] = [
    text('wzor', x0, yN + 0.45, `wzór: ${fmtFixed(n.naiveLo, 3)} … ${fmtFixed(n.naiveHi, 3)}`, { color: 'blue', tags: ['wzor'] }),
    text('jednostka', x1, axisY + 0.95, 'nachylenie (ms na gracza)', { anchor: 'right', style: 'muted' }),
    text('uczciwy', x0, yH + 0.45, `z pamięcią: ${fmtFixed(n.honestLo, 2)} … ${fmtFixed(n.honestHi, 2)}`, { color: 'accent', opacity: honest, tags: ['uczciwy'] }),
  ];
  return [
    { ...valueAxis('przedzial-os', SLOPE_DOMAIN, x0, x1, axisY, '', (v) => fmtFixed(v, 1), 4) },
    { kind: 'lines', id: 'przedzial', series },
    { kind: 'labels', id: 'przedzial-podpisy', items: labels },
  ];
}

// ───────────────────────────── obraz kroków ─────────────────────────────

export interface StepImage {
  /** 'scatter' do kroku „reszty”, potem słupki reszt. */
  top: 'scatter' | 'bars';
  /** Postęp „schodków” zmian reszt (0…1). */
  clamps: number;
  middle: 'wzor' | 'znaki' | 'ulamek' | 'strefy' | 'uczciwy';
  /** Krycia paneli pasa MIDDLE w klatkach animacji (domyślnie 1). */
  signsOp?: number;
  ratioOp?: number;
}

export function stepImage(d: { players: readonly number[]; ms: readonly number[]; residuals: readonly number[] }, fit: Fit, dw: number, img: StepImage): ActorSpec[] {
  const actors: ActorSpec[] = [];
  if (img.top === 'scatter') {
    actors.push(...scatterActors({ id: 'wykres', band: BANDS.top, x: d.players, y: d.ms, fit, equation: `czas klatki = ${fmtFixed(fit.intercept, 2)} + ${fmtFixed(fit.slope, 3)} × gracze` }));
  } else {
    actors.push(...barsActors({ id: 'reszty', band: BANDS.top, e: d.residuals, xTitle: 'minuta (kolejność w czasie)', clamps: img.clamps }));
  }
  const m = BANDS.middle;
  if (img.middle === 'znaki') actors.push(...signsActors(m, d.residuals, img.signsOp ?? 1));
  else if (img.middle === 'ulamek') actors.push(...ratioActors(m, d.residuals, img.ratioOp ?? 1));
  else if (img.middle === 'strefy') actors.push(...zonesActors('tablica', m, dw, { note: `tablica: ${fmtInt(d.residuals.length)} punktów, ${fmtInt(1)} cecha, ${fmtPct(ALPHA)}` }));
  else {
    // uczciwy przedział (symulacja światów) liczymy dopiero wtedy, gdy krok „skutek” jest za nami
    const h = img.middle === 'uczciwy' ? honestOf(fit) : null;
    actors.push(...intervalActors(m, { slope: fit.slope, naiveLo: fit.lower, naiveHi: fit.upper, honestLo: h ? h.lo : fit.lower, honestHi: h ? h.hi : fit.upper }, h ? 1 : 0));
  }
  // w klatkach animacji kroku „DW” oba panele muszą być obecne (znaki gasną, ułamek rośnie)
  if (img.signsOp !== undefined && img.middle !== 'znaki') actors.push(...signsActors(m, d.residuals, img.signsOp));
  if (img.ratioOp !== undefined && img.middle !== 'ulamek') actors.push(...ratioActors(m, d.residuals, img.ratioOp));
  return actors;
}

// ───────────────────────────── pułapka 2: szereg dniowy i korelogram ─────────────────────────────

export interface SeriesOptions {
  id: string;
  band: Band;
  y: readonly number[];
  domain: [number, number];
  /** Co który dzień (od końca okresu) kropka jest pomarańczowa (dzień kopii zapasowej); 0 = żaden. */
  every: number;
}

/** Szereg dniowy: kropki połączone cienką linią; dni z kopią zapasową pomarańczowe. */
export function seriesActors(o: SeriesOptions): ActorSpec[] {
  const p = plotOf(o.band);
  const n = o.y.length;
  const sx = linearScale([0.5, n + 0.5], [p.x0 + 0.3, p.x1 - 0.1]);
  const sy = linearScale(o.domain, [p.axisY, p.top]);
  const items: BlockItem[] = o.y.map((v, i) => {
    const backup = o.every > 0 && (i + 1) % o.every === 0;
    return { key: `s${i}`, pos: [sx(i + 1), sy(v), 0.05], size: 0.16, color: backup ? 'orange' : 'blue', tags: [backup ? 'kopia' : 'dni'], info: `dzień ${i + 1}: ${fmtFixed(v, 2)} ms` };
  });
  return [
    valueAxis(`${o.id}-x`, [0.5, n + 0.5], p.x0 + 0.3, p.x1 - 0.1, p.axisY, 'dzień', fmtInt, 4),
    { kind: 'axis', id: `${o.id}-y`, from: [p.x0, p.axisY, 0], to: [p.x0, p.top, 0], ticks: axisTicks(o.domain, 3, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
    { kind: 'lines', id: `${o.id}-line`, series: [{ key: 'szereg', points: o.y.map((v, i): [number, number, number] => [sx(i + 1), sy(v), 0.01]), color: 'muted', width: 1.5, opacity: 0.6 }] },
    { kind: 'blocks', id: `${o.id}-pts`, shape: 'sphere', items },
  ];
}

export interface CorrelogramOptions {
  id: string;
  band: Band;
  /** Autokorelacje dla opóźnień 0…h (indeks 0 pomijany). */
  acf: readonly number[];
  /** Pas szeregu bez pamięci: ± ta liczba. */
  noiseBand: number;
  /** Opóźnienie wyróżnione kolorem wyniku. */
  mark?: number;
}

/** Korelogram: słupki autokorelacji przy opóźnieniach 1…h i pas szeregu bez pamięci. */
export function correlogramActors(o: CorrelogramOptions): ActorSpec[] {
  const p = plotOf(o.band);
  const h = o.acf.length - 1;
  const dom: [number, number] = [-0.5, 1];
  const sy = linearScale(dom, [p.axisY, p.top]);
  const xa = p.x0 + 0.3;
  const xb = p.x1 - 0.1;
  const sx = linearScale([0.5, h + 0.5], [xa, xb]);
  const w = ((xb - xa) / h) * 0.6;
  const zero = sy(0);
  const items: BlockItem[] = [];
  for (let k = 1; k <= h; k++) {
    const v = Math.max(dom[0], Math.min(dom[1], o.acf[k]));
    const top = sy(v);
    items.push({ key: `a${k}`, pos: [sx(k), (zero + top) / 2, 0], size: [w, Math.max(Math.abs(top - zero), 0.001), 0.1], color: o.mark === k ? 'accent' : 'blue', tags: [o.mark === k ? 'wynik' : 'korelogram'], info: `opóźnienie ${k}: ${fmtFixed(o.acf[k], 2)}` });
  }
  const band = (v: number): LineSeries => ({ key: `pas${v > 0 ? 'g' : 'd'}`, points: [[xa, sy(v), 0.02], [xb, sy(v), 0.02]], color: 'muted', width: 1.5, dashed: true });
  return [
    valueAxis(`${o.id}-x`, [0.5, h + 0.5], xa, xb, p.axisY, 'opóźnienie (dni)', fmtInt, 4),
    { kind: 'axis', id: `${o.id}-y`, from: [p.x0, p.axisY, 0], to: [p.x0, p.top, 0], ticks: axisTicks(dom, 3, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'autokorelacja' },
    { kind: 'lines', id: `${o.id}-pas`, series: [band(o.noiseBand), band(-o.noiseBand), { key: 'zero', points: [[p.x0, zero, 0.01], [p.x1, zero, 0.01]], color: 'ink', width: 1.5 }] },
    { kind: 'blocks', id: `${o.id}-bars`, shape: 'box', items },
    { kind: 'labels', id: `${o.id}-podpis`, items: [text('pas', p.x1, sy(o.noiseBand) + 0.3, 'pas szeregu bez pamięci', { anchor: 'right', style: 'muted' })] },
  ];
}
