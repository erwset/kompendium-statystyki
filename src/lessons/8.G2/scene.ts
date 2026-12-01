/**
 * Lekcja 8.G2 — kluczowy obraz karty (lewa kolumna i dolny pas przed „światem bez efektu”):
 *   szereg minut (linia z kropkami) z kopią przesuniętą o opóźnienie i nitkami łączącymi pary,
 *   wykres par (minuta t, minuta t + k) z przekątną,
 *   korelogram: słupki autokorelacji dla opóźnień 1…h na tle pasa ± 1,96 / pierwiastek z liczby punktów.
 * Te same funkcje rysują piaskownicę i pułapki (inne prostokąty).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { unitsPerPixel } from '../../engine/pixels';
import { CARD_AREA, CARD_CAMERA, bandFromPx, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';

/** Jednostek sceny na piksel w kadrze kroków (piaskownica i pułapki mają ten sam rozmiar kadru). */
export const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);

/** Prostokąty kroków (piksele obszaru 684 × 631, lewa kolumna i dolny pas). */
export const RECT = {
  series: bandFromPx(76, 356, 44, 136),
  corr: bandFromPx(90, 352, 225, 305),
  pairs: bandFromPx(120, 283, 385, 548),
};
/** Dziedzina korelogramu w krokach. */
export const CORR_DOMAIN: [number, number] = [-0.25, 0.75];

const ms1 = (v: number): string => fmtInt(v);

export interface SeriesOptions {
  id: string;
  xs: ArrayLike<number>;
  rect: Band;
  domain: [number, number];
  /** Opóźnienie kopii (k) i jej bieżące przesunięcie (0…k, w animacji); null = bez kopii. */
  copy?: { lag: number; offset: number; opacity: number; threads: number } | null;
  /** Pokaż przerywaną średnią. */
  mean?: boolean;
  /** Podpis osi czasu. */
  timeTitle?: string;
}

/** Szereg w czasie: linia z kropkami, przerywana średnia, kopia przesunięta o opóźnienie i nitki par. */
export function seriesActors(o: SeriesOptions): ActorSpec[] {
  const n = o.xs.length;
  const x = linearScale([1, Math.max(2, n)], [o.rect.x0, o.rect.x1]);
  const y = linearScale(o.domain, [o.rect.y0, o.rect.y1]);
  const clampY = (v: number): number => y(Math.min(o.domain[1], Math.max(o.domain[0], v)));
  const pts: Vec3[] = Array.from({ length: n }, (_, i) => [x(i + 1), clampY(o.xs[i]), 0.02]);
  const series: LineSeries[] = [{ key: 'dane', points: pts, color: 'blue', width: n > 200 ? 1.5 : 2, tags: ['dane'] }];
  let m = 0;
  for (let i = 0; i < n; i++) m += o.xs[i];
  m /= n;
  if (o.mean !== false) series.push({ key: 'srednia', points: [[o.rect.x0, clampY(m), 0.01], [o.rect.x1, clampY(m), 0.01]], color: 'ink', width: 2, dashed: true, tags: ['srednia'] });
  const actors: ActorSpec[] = [];
  if (n <= 120) {
    const items: BlockItem[] = pts.map((p, i) => ({ key: `m${i}`, pos: p, size: 0.13, color: 'blue', tags: ['dane'], info: `minuta ${i + 1}: ${fmtNum(o.xs[i], 2)} ms` }));
    actors.push({ kind: 'blocks', id: `${o.id}-kropki`, shape: 'sphere', items });
  }
  const c = o.copy;
  if (c) {
    const k = c.lag;
    const copyPts: Vec3[] = Array.from({ length: n - k }, (_, i) => [x(i + 1 + c.offset), clampY(o.xs[i]), 0.01]);
    series.push({ key: 'kopia', points: copyPts, color: 'blueSoft', width: 2, opacity: c.opacity, tags: ['kopia'] });
    const threads: LineSeries[] = Array.from({ length: n - k }, (_, i) => ({
      key: `n${i}`,
      points: [[x(i + 1 + k), clampY(o.xs[i]), 0], [x(i + 1 + k), clampY(o.xs[i + k]), 0]],
      color: 'muted',
      width: 1,
      opacity: c.threads,
      tags: ['pary'],
    }));
    actors.push({ kind: 'lines', id: `${o.id}-nitki`, series: threads });
  }
  const left = o.rect.x0 - 16 * U;
  actors.push(
    { kind: 'lines', id: `${o.id}-linie`, series },
    { kind: 'axis', id: `${o.id}-os-ms`, from: [left, o.rect.y0, 0], to: [left, o.rect.y1, 0], ticks: axisTicks(o.domain, 3, ms1), tickDir: [-1, 0, 0], title: 'ms' },
    { kind: 'axis', id: `${o.id}-os-t`, from: [o.rect.x0, o.rect.y0 - 8 * U, 0], to: [o.rect.x1, o.rect.y0 - 8 * U, 0], ticks: axisTicks([1, Math.max(2, n)], 6, ms1), title: o.timeTitle ?? 'minuta' },
  );
  return actors;
}

export interface PairsOptions {
  id: string;
  xs: ArrayLike<number>;
  lag: number;
  rect: Band;
  domain: [number, number];
  /** Podpisy obok chmury (tekst, styl) — od góry. */
  notes: Array<{ text: string; tag?: string }>;
  /** Gdzie zacząć podpisy (lewy brzeg, jednostki). */
  notesX: number;
  unit?: string;
  /** Nazwa kroku czasu w podpisach osi (minuta, godzina). */
  timeWord?: string;
}

/** Wykres par: minuta t na osi poziomej, minuta t + k na pionowej; przekątna przerywana. */
export function pairsActors(o: PairsOptions): ActorSpec[] {
  const n = o.xs.length;
  const k = o.lag;
  const x = linearScale(o.domain, [o.rect.x0, o.rect.x1]);
  const y = linearScale(o.domain, [o.rect.y0, o.rect.y1]);
  const cl = (v: number): number => Math.min(o.domain[1], Math.max(o.domain[0], v));
  const items: BlockItem[] = Array.from({ length: Math.max(0, n - k) }, (_, i) => ({
    key: `p${i}`,
    pos: [x(cl(o.xs[i])), y(cl(o.xs[i + k])), 0.02],
    size: n > 300 ? 0.07 : 0.12,
    color: 'blue',
    tags: ['pary'],
  }));
  const u = o.unit ?? 'ms';
  const tickFmt = (v: number): string => fmtNum(v, 1);
  const labels: LabelItem[] = o.notes.map((note, i) => ({ key: `opis${i}`, pos: [o.notesX, o.rect.y1 - (0.6 + i * 1.1), 0], text: note.text, style: 'value', anchor: 'left', ...(note.tag ? { tags: [note.tag] } : {}) }));
  return [
    { kind: 'blocks', id: `${o.id}-kropki`, shape: 'sphere', items },
    { kind: 'lines', id: `${o.id}-przekatna`, series: [{ key: 'd', points: [[o.rect.x0, o.rect.y0, 0], [o.rect.x1, o.rect.y1, 0]], color: 'ink', width: 2, dashed: true }] },
    { kind: 'axis', id: `${o.id}-os-y`, from: [o.rect.x0 - 12 * U, o.rect.y0, 0], to: [o.rect.x0 - 12 * U, o.rect.y1, 0], ticks: axisTicks(o.domain, 3, tickFmt), tickDir: [-1, 0, 0], title: `${o.timeWord ?? 'minuta'} t + ${fmtInt(k)} (${u})` },
    { kind: 'axis', id: `${o.id}-os-x`, from: [o.rect.x0, o.rect.y0 - 8 * U, 0], to: [o.rect.x1, o.rect.y0 - 8 * U, 0], ticks: axisTicks(o.domain, 3, tickFmt), title: `${o.timeWord ?? 'minuta'} t (${u})` },
    { kind: 'labels', id: `${o.id}-opisy`, items: labels },
  ];
}

export interface CorrOptions {
  id: string;
  acf: readonly number[];
  band: number;
  rect: Band;
  domain: [number, number];
  /** Numery opóźnień nad słupkami (przy wielu słupkach co piąty). */
  numbers?: boolean;
}

/** Korelogram: słupki autokorelacji (poza pasem — accent), szary pas ± band, oś autokorelacji po lewej. */
export function corrActors(o: CorrOptions): ActorSpec[] {
  const h = o.acf.length;
  const y = linearScale(o.domain, [o.rect.y0, o.rect.y1]);
  const step = (o.rect.x1 - o.rect.x0) / Math.max(1, h);
  const xOf = (k: number): number => o.rect.x0 + (k - 0.5) * step;
  const y0 = y(0);
  const cl = (v: number): number => Math.min(o.domain[1], Math.max(o.domain[0], v));
  const bars: BlockItem[] = o.acf.map((r, i) => {
    const top = y(cl(r));
    const hh = Math.max(Math.abs(top - y0), 0.001);
    const out = Math.abs(r) > o.band;
    return { key: `b${i + 1}`, pos: [xOf(i + 1), (top + y0) / 2, 0.02], size: [step * 0.55, hh, 0.05], color: out ? 'accent' : 'blue', tags: out ? ['acf', 'poza'] : ['acf'], info: `opóźnienie ${i + 1}: ${fmtFixed(r, 3)}` };
  });
  const bandTop = y(Math.min(o.band, o.domain[1]));
  const bandBottom = y(Math.max(-o.band, o.domain[0]));
  const numbers: LabelItem[] = o.numbers === false ? [] : o.acf.flatMap((_, i) => (h <= 12 || (i + 1) % 5 === 0 || i === 0 ? [{ key: `k${i + 1}`, pos: [xOf(i + 1), o.rect.y1 + 7 * U, 0] as Vec3, text: fmtInt(i + 1), style: 'muted' as const, anchor: 'center' as const }] : []));
  const zero = (0 - o.domain[0]) / (o.domain[1] - o.domain[0]);
  const half = 0.5 - o.domain[0];
  const ticks = [{ t: zero, label: '0' }, ...(half / (o.domain[1] - o.domain[0]) <= 1 ? [{ t: half / (o.domain[1] - o.domain[0]), label: fmtNum(0.5, 1) }] : [])];
  if (o.domain[0] <= -0.5) ticks.unshift({ t: (-0.5 - o.domain[0]) / (o.domain[1] - o.domain[0]), label: fmtNum(-0.5, 1) });
  return [
    { kind: 'plane', id: `${o.id}-pas`, center: [(o.rect.x0 + o.rect.x1) / 2, (bandTop + bandBottom) / 2, -0.01], size: [o.rect.x1 - o.rect.x0, Math.max(bandTop - bandBottom, 0.001)], normal: 'z', color: 'neutral', opacity: 0.3, tags: ['pas'] },
    { kind: 'lines', id: `${o.id}-zero`, series: [{ key: 'z', points: [[o.rect.x0, y0, 0], [o.rect.x1, y0, 0]], color: 'muted', width: 1 }] },
    { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items: bars },
    { kind: 'axis', id: `${o.id}-os`, from: [o.rect.x0 - 30 * U, o.rect.y0, 0], to: [o.rect.x0 - 30 * U, o.rect.y1, 0], ticks, tickDir: [-1, 0, 0], title: 'autokorelacja' },
    { kind: 'labels', id: `${o.id}-podpisy`, items: [...numbers, { key: 'pas', pos: [o.rect.x1, o.rect.y0 - 15 * U, 0], text: `pas ± ${fmtFixed(o.band, 3)}`, style: 'muted', anchor: 'right', tags: ['pas'] }] },
  ];
}
