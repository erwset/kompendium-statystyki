// 13.1 — tablica sześciu metryk (po / przed, oś logarytmiczna „ile razy”), karta metryki, pasek u dołu.
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, SceneSpec } from '../../engine/types';
import { CUT_MS, DAYS, METRIC_IDS, RATIO_DIGITS, shownRatio, type MetricId, type Metrics } from './model';

export const METRIC_TITLE: Record<MetricId, string> = {
  m1: 'M1 czas klatki, po klatkach',
  m2: 'M2 czas klatki, po sesjach',
  m3: 'M3 sesje z przycięciem',
  m4: 'M4 przycięcia na sesję',
  m5: 'M5 przycięcia na godzinę',
  m6: 'M6 na godzinę, słaby sprzęt',
};

/** Wartość metryki po polsku (jedna liczba miejsc w całej lekcji). */
export function fmtMetric(id: MetricId, x: number): string {
  if (id === 'm1' || id === 'm2') return `${fmtFixed(x, 2)} ms`;
  if (id === 'm3') return fmtPct(x, 1);
  if (id === 'm4') return fmtFixed(x, 3);
  return `${fmtFixed(x, 2)} /h`;
}
export const fmtMetricBare = (id: MetricId, x: number): string => (id === 'm3' ? fmtFixed(x * 100, 1) : fmtMetric(id, x).replace(/ (ms|\/h)$/, ''));
export const fmtRatio = (r: number): string => (Number.isFinite(r) ? fmtFixed(r, RATIO_DIGITS) : '∞');

export interface Layout { cam: CameraSpec; x0: number; x1: number; yHead: number; rowH: number; barDy: number }
export const LESSON_LAYOUT: Layout = { cam: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 }, x0: -10.8, x1: 1.6, yHead: 9.4, rowH: 2.1, barDy: 0.75 };
export const FULL_LAYOUT: Layout = { ...LESSON_LAYOUT, x1: 10.8 };
export const WIDE_LAYOUT: Layout = { cam: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 17.5, viewWidth: 26 }, x0: -12.6, x1: 12.6, yHead: 8.1, rowH: 2, barDy: 0.9 };

const LO = -2, HI = Math.log2(6), TICKS = [0.25, 0.5, 1, 2, 4, 6];
const barRange = (L: Layout): [number, number] => [L.x0 + 0.4, L.x1 - 3];
function xOf(L: Layout, r: number): number {
  const [a, b] = barRange(L);
  const lr = Number.isFinite(r) && r > 0 ? Math.min(HI, Math.max(LO, Math.log2(r))) : r > 0 ? HI : LO;
  return a + ((lr - LO) / (HI - LO)) * (b - a);
}
const rowY = (L: Layout, i: number): number => L.yHead - 1.3 - i * L.rowH;
const axisY = (L: Layout): number => rowY(L, 5) - L.barDy - 0.85;

export type Tone = 'normal' | 'accent' | 'muted';
export interface BoardData { before: Metrics; after: Metrics }

function boardActors(L: Layout, data: BoardData | null, tone: Partial<Record<MetricId, Tone>>): ActorSpec[] {
  const labels: LabelItem[] = [{ key: 'naglowek', pos: [L.x0, L.yHead, 0], text: 'Sześć metryk „płynności”: przed → po', style: 'title', anchor: 'left', keepLit: true }];
  const before: BlockItem[] = [], after: BlockItem[] = [];
  const one = xOf(L, 1);
  METRIC_IDS.forEach((id, i) => {
    const y = rowY(L, i), yb = y - L.barDy, t = tone[id] ?? 'normal';
    const ink: Color | undefined = t === 'accent' ? 'accent' : t === 'muted' ? 'muted' : undefined;
    labels.push({ key: `t-${id}`, pos: [L.x0, y, 0], text: METRIC_TITLE[id], anchor: 'left', color: ink, style: t === 'muted' ? 'muted' : 'normal', tags: [id] });
    if (!data) return;
    const r = shownRatio(id, data.before[id], data.after[id]), xr = xOf(L, r);
    labels.push(
      { key: `v-${id}`, pos: [L.x1, y, 0], text: `${fmtMetric(id, data.before[id])} → ${fmtMetric(id, data.after[id])}`, anchor: 'right', color: ink, tags: [id] },
      { key: `r-${id}`, pos: [L.x1, yb, 0], text: `×${fmtRatio(r)}`, anchor: 'right', style: 'value', color: t === 'muted' ? 'muted' : r > 1 ? 'orange' : 'blue', tags: [id] },
    );
    before.push({ key: id, pos: [one, yb, 0.1], size: [0.18, 0.55, 0.1], color: t === 'muted' ? 'muted' : 'blue', tags: [id], info: `${METRIC_TITLE[id]}, przed: ${fmtMetric(id, data.before[id])}` });
    const w = Math.max(0.001, Math.abs(xr - one));
    after.push(
      { key: `pas-${id}`, pos: [(xr + one) / 2, yb, 0], size: [w, 0.3, 0.05], color: t === 'muted' ? 'muted' : t === 'accent' ? 'accent' : 'orangeSoft', tags: [id] },
      { key: `zn-${id}`, pos: [xr, yb, 0.15], size: [0.18, 0.55, 0.1], color: t === 'muted' ? 'muted' : 'orange', tags: [id], info: `${METRIC_TITLE[id]}, po: ${fmtMetric(id, data.after[id])} (×${fmtRatio(r)})` },
    );
  });
  const [a, b] = barRange(L), ay = axisY(L);
  return [
    { kind: 'labels', id: 'tablica', items: labels },
    { kind: 'lines', id: 'jeden', series: [{ key: 'j', points: [[one, ay, -0.1], [one, L.yHead - 0.7, -0.1]], color: 'muted', width: 1, dashed: true }] },
    { kind: 'blocks', id: 'przed', shape: 'box', items: before },
    { kind: 'blocks', id: 'po', shape: 'box', items: after },
    { kind: 'axis', id: 'os', from: [a, ay, 0], to: [b, ay, 0], ticks: TICKS.map((v) => ({ t: (Math.log2(v) - LO) / (HI - LO), label: fmtNum(v) })), title: 'po / przed (ile razy); w lewo = mniej' },
  ];
}

// ─── karta metryki (prawa część sceny kroków) ───
export const CARD_FIELDS = [
  { key: 'decyzja', label: 'decyzja', value: 'wydać build 1.6 słabemu sprzętowi?', phase: 2 },
  { key: 'co', label: 'co liczymy', value: `przycięcia (klatka > ${fmtInt(CUT_MS)} ms)`, phase: 3 },
  { key: 'na-czym', label: 'na czym', value: 'czas gry słabego sprzętu w Arenie', phase: 4 },
  { key: 'jednostka', label: 'miara', value: 'przycięcia na godzinę gry', phase: 5 },
  { key: 'mianownik', label: 'mianownik', value: 'suma godzin gry, nie liczba sesji', phase: 5 },
  { key: 'okno', label: 'okno', value: `${fmtInt(DAYS)} + ${fmtInt(DAYS)} dni z pełnych tygodni`, phase: 6 },
  { key: 'filtry', label: 'filtry', value: 'wersja z rekordu, bez ruchu testowego', phase: 6 },
  { key: 'straz', label: 'metryka zabezpieczająca', value: 'czas klatki w każdej klasie sprzętu', phase: 7 },
] as const;
const CARD_X = 2.2, CARD_Y0 = 8.4, CARD_DY = 1.85, CARD_W = 8.7;
const cardY = (k: number): number => CARD_Y0 - k * CARD_DY;

function cardActors(phase: number): ActorSpec[] {
  const items: LabelItem[] = [{ key: 'naglowek', pos: [CARD_X, 9.4, 0], text: 'Karta metryki', style: 'title', anchor: 'left', keepLit: true }];
  CARD_FIELDS.forEach((f, k) => {
    const on = phase >= f.phase;
    items.push(
      { key: `l-${f.key}`, pos: [CARD_X, cardY(k), 0], text: f.label, style: on ? 'title' : 'muted', anchor: 'left', tags: ['karta'] },
      { key: `w-${f.key}`, pos: [CARD_X, cardY(k) - 0.7, 0], text: on ? f.value : '…', style: on ? 'normal' : 'muted', color: on && phase === f.phase ? 'accent' : undefined, anchor: 'left', tags: ['karta'] },
    );
  });
  const out: ActorSpec[] = [{ kind: 'labels', id: 'karta', items }];
  const act = CARD_FIELDS.map((f, k) => (f.phase === phase || (phase >= 7 && f.phase <= 7) ? k : -1)).filter((k) => k >= 0);
  if (phase >= 2 && act.length) {
    const top = cardY(act[0]) + 0.45, bottom = cardY(act[act.length - 1]) - 1.15;
    out.push({ kind: 'plane', id: 'pole', center: [CARD_X - 0.1 + CARD_W / 2, (top + bottom) / 2, -0.2], size: [CARD_W, top - bottom], normal: 'z', color: 'accent', opacity: 0.12, outline: true, tags: ['karta'] });
  }
  return out;
}

// ─── pasek u dołu: udział klas w czasie gry albo jedna sesja słabego sprzętu ───
export type Bottom =
  | { kind: 'udzialy'; before: readonly number[]; after: readonly number[]; opacity?: number }
  | { kind: 'sesje'; durBefore: number; durAfter: number; rateBefore: number; rateAfter: number; maxDur: number; opacity?: number };
const Y_BT = -6.65, Y_B1 = -7.7, Y_B2 = -8.95;

/** Przycięcia na sesję z pokazanej (zaokrąglonej do minuty) długości. */
export const perSessionShown = (rate: number, dur: number): number => (rate * Math.round(dur)) / 60;

function bottomActors(L: Layout, b: Bottom): ActorSpec[] {
  const op = b.opacity ?? 1, bx0 = L.x0 + 1.8, len = 9.5;
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [L.x0, Y_BT, 0], text: b.kind === 'udzialy' ? 'Udział klas w czasie gry (pierwszy odcinek: słaby sprzęt)' : 'Jedna sesja słabego sprzętu: długość i przycięcia', style: 'title', anchor: 'left', opacity: op, keepLit: true },
    { key: 'przed', pos: [L.x0, Y_B1, 0], text: 'przed', anchor: 'left', color: 'blue', opacity: op },
    { key: 'po', pos: [L.x0, Y_B2, 0], text: 'po', anchor: 'left', color: 'orange', opacity: op },
  ];
  const items: BlockItem[] = [];
  if (b.kind === 'udzialy') {
    ([[b.before, Y_B1, ['blue', 'blueSoft', 'blueSoft']], [b.after, Y_B2, ['orange', 'orangeSoft', 'orangeSoft']]] as const).forEach(([sh, y, cols], row) => {
      let x = bx0;
      sh.forEach((s, k) => {
        const w = Math.max(0.001, s * len);
        items.push({ key: `u${row}-${k}`, pos: [x + w / 2, y, 0], size: [Math.max(0.001, w - 0.06), 0.7, 0.05], color: cols[k], opacity: op, tags: ['udzial'], info: `${['słaby', 'średni', 'mocny'][k]} sprzęt: ${fmtPct(s, 1)} czasu gry` });
        x += w;
      });
      labels.push({ key: `p${row}`, pos: [bx0 + (sh[0] * len) / 2, y, 0.2], text: fmtPct(sh[0], 1), anchor: 'center', style: 'normal', opacity: op, tags: ['udzial'] });
    });
  } else {
    ([[b.durBefore, b.rateBefore, Y_B1, 'blue'], [b.durAfter, b.rateAfter, Y_B2, 'orange']] as const).forEach(([d, rate, y, col], row) => {
      const w = Math.max(0.001, (d / b.maxDur) * len);
      items.push({ key: `s${row}`, pos: [bx0 + w / 2, y, 0], size: [w, 0.7, 0.05], color: col, opacity: op, tags: ['sesja'] });
      labels.push({ key: `d${row}`, pos: [bx0 + w, y, 0.2], text: `${fmtInt(Math.round(d))} min · ${fmtFixed(perSessionShown(rate, d), 3)} przycięcia na sesję`, anchor: 'left', opacity: op, tags: ['sesja'] });
    });
  }
  return [
    { kind: 'labels', id: `dol-${b.kind}`, items: labels },
    { kind: 'blocks', id: `paski-${b.kind}`, shape: 'box', items },
  ];
}

export interface SceneOpts {
  layout: Layout;
  board: BoardData | null;
  tone?: Partial<Record<MetricId, Tone>>;
  card?: number | null; // faza karty metryki (null — bez karty)
  bottom?: Bottom[];
  emphasize?: string[];
  caption: string;
}

export function sceneOf(o: SceneOpts): SceneSpec {
  const actors = boardActors(o.layout, o.board, o.tone ?? {});
  if (o.card !== undefined && o.card !== null) actors.push(...cardActors(o.card));
  for (const b of o.bottom ?? []) actors.push(...bottomActors(o.layout, b));
  return { camera: o.layout.cam, actors, caption: o.caption, ...(o.emphasize?.length ? { emphasize: o.emphasize } : {}) };
}
