/** Lekcja 5.15 — sceny: oś czasu sesji z grzebieniem klatek, poziome słupki dwóch metod liczenia, pasy sprzętu. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import {
  BASE, COMB_STRIDE, HW_DEMO_S, HW_MEAN_ROWS, HW_MEAN_TIME, HW_MS, HW_TIME, INTERVAL_S, SESSION_S, type Session, hwRowShares, hwTicks, rowsPerSecond,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 18.4, viewWidth: 20 };

// ─────────────── formaty (jedna wielkość = jedna liczba miejsc) ───────────────
export const pct = (x: number): string => fmtPct(x, 1);
export const fMs = (x: number): string => `${fmtNum(x, 2)} ms`; // czas klatki strefy (ustawienie)
export const fMean = (x: number): string => `${fmtFixed(x, 2)} ms`; // średni czas klatki
export const fSec = (x: number): string => `${fmtFixed(x, 1)} s`;
export const fMin = (s: number): string => `${fmtNum(s / 60, 2)} min`;
export const fFps = (x: number): string => fmtFixed(x, 1);
export const HW_NAMES = ['słaby', 'średni', 'mocny'] as const;

// ─────────────── oś czasu i grzebień ───────────────
const TL_X0 = -5.6, TL_W = 14.8, STRIP_Y = 5.3, COMB_Y0 = 5.75, COMB_Y1 = 6.75;
const tx = (s: number, total: number): number => TL_X0 + (s / total) * TL_W;

export interface TimelineOpts { rates?: boolean; minutes?: boolean }

export function timelineActors(sess: Session, o: TimelineOpts, labels: LabelItem[]): ActorSpec[] {
  const total = sess.totalS, aEnd = tx(sess.framesA * sess.msA / 1000, total);
  const strip = (key: string, x0: number, x1: number, info: string): { key: string; pos: Vec3; size: Vec3; color: Color; opacity: number; tags: string[]; info: string } => ({
    key, pos: [(x0 + x1) / 2, STRIP_Y, 0], size: [Math.max(0.001, x1 - x0 - 0.04), 0.6, 0.1], color: 'neutral', opacity: 0.35, tags: [key], info,
  });
  // grzebień: kreska co COMB_STRIDE wierszy (co klatkę albo co 0,1 s)
  const series: Array<{ key: string; points: Vec3[]; color: Color; width: number; tags: string[] }> = [];
  const holdA = sess.mode === 'frame' ? sess.msA / 1000 : INTERVAL_S, holdT = sess.mode === 'frame' ? sess.msT / 1000 : INTERVAL_S;
  const stride = sess.mode === 'frame' ? COMB_STRIDE : COMB_STRIDE / 10;
  for (let k = 0; k < sess.rows; k += stride) {
    const inA = k < sess.rowsA, t = inA ? k * holdA : sess.rowsA * holdA + (k - sess.rowsA) * holdT, x = tx(t, total);
    series.push({ key: `k${k}`, points: [[x, COMB_Y0, 0], [x, COMB_Y1, 0]], color: 'blue', width: 1, tags: [inA ? 'arena' : 'taras'] });
  }
  const zone = (name: string, key: string, s: number, x0: number, x1: number): void => {
    if (s <= 0) return;
    labels.push({ key: `pas-${key}`, pos: [(x0 + x1) / 2, STRIP_Y, 0.2], text: o.minutes ? `${name} · ${fMin(s)}` : name, style: 'normal', anchor: 'center', tags: [key] });
    if (o.rates) {
      const per = sess.mode === 'frame' ? rowsPerSecond(key === 'arena' ? sess.msA : sess.msT) : 1 / INTERVAL_S;
      labels.push({ key: `tempo-${key}`, pos: [(x0 + x1) / 2, COMB_Y1 + 0.4, 0.2], text: `${fmtNum(per, 1)} wierszy/s`, style: 'value', anchor: 'center', color: 'blue', tags: [key] });
    }
  };
  zone('Arena', 'arena', sess.arenaS, TL_X0, aEnd);
  zone('Taras', 'taras', sess.tarasS, aEnd, TL_X0 + TL_W);
  labels.push({ key: 'grzebien', pos: [TL_X0 - 0.2, (COMB_Y0 + COMB_Y1) / 2, 0.2], text: sess.mode === 'frame' ? `co ${fmtInt(COMB_STRIDE)}. klatka` : `co ${fmtInt(stride)}. wiersz`, style: 'muted', anchor: 'right' });
  return [
    { kind: 'axis', id: 'os-czas', from: [TL_X0, 4.75, 0], to: [TL_X0 + TL_W, 4.75, 0], tickDir: [0, -1, 0], title: 'czas sesji [s]',
      ticks: [0, 100, 200, 300, 400, 500, 600].filter((s) => s <= total + 1e-9).map((s) => ({ t: s / total, label: fmtInt(s) })) },
    { kind: 'blocks', id: 'pasek', shape: 'box', items: [
      strip('arena', TL_X0, aEnd, `Arena: ${fSec(sess.framesA * sess.msA / 1000)}, ${fmtInt(sess.rowsA)} wierszy`),
      strip('taras', aEnd, TL_X0 + TL_W, `Taras: ${fSec(sess.framesT * sess.msT / 1000)}, ${fmtInt(sess.rowsT)} wierszy`)] },
    { kind: 'lines', id: 'grzebien', series },
  ];
}

// ─────────────── poziome słupki ───────────────
const BX0 = -3, BW = 10.5;
export interface Bar { key: string; label: string; value: number; text: string; color: Color; y: number; grow?: number; info?: string }
export interface Chart { title: string; legend: Array<{ text: string; color: Color }>; max: number; ticks: number[]; tickText: (v: number) => string; bars: Bar[]; truth?: { value: number; text: string; y0: number; y1: number; color?: Color }; axisY: number; h: number }

export function chart(c: Chart, labels: LabelItem[]): ActorSpec[] {
  const xOf = (v: number): number => BX0 + (Math.min(v, c.max) / c.max) * BW;
  labels.push({ key: 'tytul', pos: [-9.5, 2.3, 0.2], text: c.title, style: 'title', anchor: 'left', keepLit: true });
  c.legend.forEach((l, i) => labels.push({ key: `legenda-${i}`, pos: [-9.5, 1.5 - 0.75 * i, 0.2], text: l.text, style: 'normal', color: l.color, anchor: 'left', keepLit: true }));
  const items = c.bars.map((b) => {
    const w = Math.max(0.001, (xOf(b.value) - BX0) * (b.grow ?? 1));
    if (b.label) labels.push({ key: `et-${b.key}`, pos: [BX0 - 0.3, b.y, 0.2], text: b.label, style: 'normal', anchor: 'right', tags: [b.key] });
    labels.push({ key: `w-${b.key}`, pos: [Math.min(BX0 + w + 0.2, BX0 + BW + 0.2), b.y, 0.3], text: b.text, style: 'value', color: b.color, anchor: 'left', tags: [b.key], opacity: b.grow ?? 1 });
    return { key: b.key, pos: [BX0 + w / 2, b.y, 0] as Vec3, size: [w, c.h, 0.2] as Vec3, color: b.color, tags: [b.key], info: b.info ?? `${b.label}: ${b.text}` };
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-slupki', from: [BX0, c.axisY, 0], to: [BX0 + BW, c.axisY, 0], tickDir: [0, -1, 0], ticks: c.ticks.map((v) => ({ t: v / c.max, label: c.tickText(v) })) },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
  ];
  if (c.truth) {
    const x = xOf(c.truth.value);
    actors.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[x, c.truth.y0, 0.4], [x, c.truth.y1, 0.4]], color: c.truth.color ?? 'ink', width: 2, dashed: true, tags: ['prawda'] }] });
    labels.push({ key: 'prawda', pos: [x, c.truth.y0 + 0.1, 0.4], text: c.truth.text, style: 'muted', anchor: 'bottom', tags: ['prawda'] });
  }
  return actors;
}

const LEG_ROWS = { text: 'niebieski: po wierszach (surowa tabela)', color: 'blue' as Color };
const LEG_TIME = { text: 'pomarańczowy: ważone czasem klatki (korekta)', color: 'orange' as Color };
const PCT_TICKS = [0, 0.25, 0.5, 0.75, 1];

/** Udział Areny: po wierszach (zawsze), ważony czasem i prawda (gdy `weighted`). */
export function shareChart(sess: Session, weighted: boolean, growRows = 1, growTime = 1, labels: LabelItem[] = []): ActorSpec[] {
  const bars: Bar[] = [{ key: 'wiersze', label: 'po wierszach', value: sess.rowShareA, text: pct(sess.rowShareA), color: 'blue', y: -1.0, grow: growRows }];
  if (weighted) bars.push({ key: 'czas', label: 'ważony czasem', value: sess.timeShareA, text: pct(sess.timeShareA), color: 'orange', y: -2.4, grow: growTime });
  return chart({
    title: 'Udział Areny w sesji', legend: weighted ? [LEG_ROWS, LEG_TIME] : [LEG_ROWS], max: 1, ticks: PCT_TICKS, tickText: (v) => fmtPct(v), bars, h: 0.9, axisY: -3.4,
    truth: weighted ? { value: sess.truthShareA, text: `prawda ${pct(sess.truthShareA)}`, y0: -0.35, y1: -3.0 } : undefined,
  }, labels);
}

/** Dwie średnie czasu klatki (krok 5). */
export function meanChart(sess: Session, labels: LabelItem[]): ActorSpec[] {
  const max = Math.max(20, Math.ceil(Math.max(sess.meanMsRows, sess.meanMsTime) / 10) * 10);
  return chart({
    title: 'Średni czas klatki [ms]', legend: [LEG_ROWS, LEG_TIME], max, ticks: [0, 0.25, 0.5, 0.75, 1].map((f) => f * max), tickText: (v) => fmtNum(v, 1), h: 0.9, axisY: -3.4,
    bars: [
      { key: 'sr-wiersze', label: 'przeciętna klatka', value: sess.meanMsRows, text: fMean(sess.meanMsRows), color: 'blue', y: -1.0 },
      { key: 'sr-czas', label: 'przeciętna chwila', value: sess.meanMsTime, text: fMean(sess.meanMsTime), color: 'orange', y: -2.4 },
    ],
  }, labels);
}

// ─────────────── widoki kroków ───────────────
export type Phase = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

function tableOverlay(): OverlaySpec {
  const s = BASE, row = (k: number): { header: string; cells: Array<{ text: string }> } => {
    const inA = k <= s.framesA, ts = inA ? ((k - 1) * s.msA) / 1000 : s.arenaS + ((k - s.framesA - 1) * s.msT) / 1000, ms = inA ? s.msA : s.msT;
    return { header: fmtInt(k), cells: [{ text: fmtFixed(ts, 3) }, { text: inA ? 'arena' : 'taras' }, { text: fmtNum(ms, 2) }, { text: fmtNum(1000 / ms, 1) }] };
  };
  const dots = { header: '…', cells: [{ text: '…' }, { text: '…' }, { text: '…' }, { text: '…' }] };
  return { kind: 'table', id: 'tabela', title: `Tabela klatki: ${fmtInt(s.rows)} wierszy`, placement: 'bottom', columns: ['wiersz', 'czas [s]', 'strefa', 'czas_klatki_ms', 'fps'],
    rows: [row(1), row(2), dots, row(s.framesA), row(s.framesA + 1), dots, row(s.rows)] };
}

const CAPTIONS: Record<number, string> = {
  0: 'Sesja testowa: 10 minut, dwie strefy. Pasek to oś czasu, kreski nad nim to wiersze tabeli.',
  1: 'Każda kreska grzebienia to jedna klatka, czyli jeden wiersz tabeli (rysujemy co 500.).',
  2: 'Niebieski słupek: udział wierszy z Areny w całej tabeli.',
  3: 'W Arenie kreski są rzadsze: klatka trwa dłużej, więc na sekundę przypada mniej wierszy.',
  4: 'Pomarańczowy słupek: każdy wiersz ważony czasem swojej klatki. Kreska przerywana to prawdziwy udział czasu.',
  5: 'Dwie średnie czasu klatki z tych samych wierszy: przeciętna klatka i przeciętna chwila gry.',
  7: 'Udział wierszy zaniża czas w wolnej Arenie; suma czasów klatek daje prawdziwy czas.',
};

export function stepScene(phase: Phase, grow = 1): SceneSpec {
  const labels: LabelItem[] = [];
  if (phase === 6) return hwScene();
  const actors = timelineActors(BASE, { rates: phase >= 3, minutes: phase >= 4 }, labels);
  if (phase >= 2 && phase !== 5) actors.push(...shareChart(BASE, phase >= 4, phase === 2 ? grow : 1, phase === 4 ? grow : 1, labels));
  if (phase === 5) actors.push(...meanChart(BASE, labels));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const caption = (CAPTIONS[phase] ?? CAPTIONS[0]).replace('500', fmtInt(COMB_STRIDE)).replace('10 minut', `${fmtInt(SESSION_S / 60)} minut`);
  return { camera: CAM, actors, overlays: phase === 1 ? [tableOverlay()] : undefined, caption };
}

// ─────────────── krok 6: trzy klasy sprzętu ───────────────
const BAND_Y = [7.6, 6.2, 4.8];
/** Pasy sprzętu z grzebieniami. `times` — udziały czasu gry; `showRows` — słupki udziałów wierszy (wynik) i liczby kresek. */
export function hwScene(times: readonly number[] = HW_TIME, showRows = true): SceneSpec {
  const labels: LabelItem[] = [];
  const unit = TL_W / (HW_DEMO_S * 1000); // jednostek sceny na 1 ms
  const blocks: Array<{ key: string; pos: Vec3; size: Vec3; color: Color; opacity: number; tags: string[]; info: string }> = [];
  const series: Array<{ key: string; points: Vec3[]; color: Color; width: number; tags: string[] }> = [];
  const rowShare = hwRowShares(times);
  let x0 = TL_X0;
  times.forEach((share, i) => {
    const w = share * HW_DEMO_S * 1000 * unit, y = BAND_Y[i], n = hwTicks(i, times), key = `hw${i}`;
    blocks.push({ key, pos: [x0 + w / 2, y, 0], size: [w - 0.04, 0.4, 0.1], color: 'neutral', opacity: 0.35, tags: [key], info: `${HW_NAMES[i]}: ${pct(share)} czasu gry, klatka ${fMs(HW_MS[i])}` });
    for (let k = 0; k < n; k++) {
      const x = x0 + (k + 0.5) * HW_MS[i] * unit;
      series.push({ key: `${key}-${k}`, points: [[x, y + 0.3, 0], [x, y + 0.9, 0]], color: 'blue', width: 1, tags: [key] });
    }
    labels.push({ key: `nazwa-${key}`, pos: [TL_X0 - 0.2, y + 0.3, 0.2], text: `${HW_NAMES[i]} ${fMs(HW_MS[i])}`, style: 'normal', anchor: 'right', tags: [key] });
    labels.push({ key: `ile-${key}`, pos: [x0 + w / 2, y - 0.45, 0.2], text: showRows ? `${fmtInt(n)} wierszy · ${pct(share)} czasu` : `${pct(share)} czasu`, style: 'muted', anchor: 'center', tags: [key] });
    x0 += w;
  });
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'pasy', shape: 'box', items: blocks },
    { kind: 'lines', id: 'grzebien-sprzet', series },
  ];
  if (showRows) {
    const bars: Bar[] = [];
    times.forEach((share, i) => {
      bars.push({ key: `w${i}`, label: HW_NAMES[i], value: rowShare[i], text: pct(rowShare[i]), color: 'blue', y: -0.9 - 1.7 * i, info: `${HW_NAMES[i]}: ${pct(rowShare[i])} wierszy` });
      bars.push({ key: `c${i}`, label: '', value: share, text: pct(share), color: 'orange', y: -1.55 - 1.7 * i, info: `${HW_NAMES[i]}: ${pct(share)} czasu gry` });
    });
    actors.push(...chart({ title: 'Arena: udział według sprzętu', legend: [{ text: 'niebieski: udział wierszy', color: 'blue' }, { text: 'pomarańczowy: udział czasu gry', color: 'orange' }], max: 0.5,
      ticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5], tickText: (v) => fmtPct(v), bars, h: 0.5, axisY: -5.6 }, labels));
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const caption = showRows
    ? `Wycinek ${fmtNum(HW_DEMO_S, 1)} s gry w Arenie: każda kreska to jedna klatka, czyli jeden wiersz. Średnio po wierszach ${fMean(HW_MEAN_ROWS)}, ważona czasem ${fMean(HW_MEAN_TIME)}.`
    : `Wycinek ${fmtNum(HW_DEMO_S, 1)} s gry w Arenie: każda kreska to jedna klatka, czyli jeden wiersz. Szerokość pasa to udział czasu gry.`;
  return { camera: CAM, actors, caption };
}
