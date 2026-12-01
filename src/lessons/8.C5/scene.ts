/**
 * Lekcja 8.C5 — kluczowy obraz karty testu McNemara (scena autora na szablonie karty testu):
 *   TOP + MIDDLE — 400 klocków-graczy (górna połowa niebieska = awaria przed, dolna pomarańczowa = awaria po):
 *     „siatka” → mozaika tabeli zmian (pola proporcjonalne do liczebności) → „podział”: pary zgodne przygasają w małej
 *     mozaice, a pary niezgodne ustawiają się w jednym rzędzie z kreską „pół na pół”; od kroku z efektem pod spodem
 *     pasek przedziałów (dla par, a w odpowiedzi także zły rachunek dla grup),
 *   BOTTOM — świat bez efektu rysuje szablon; w kroku „Świat bez efektu” tu dochodzi tylko podgląd lewego ogona.
 * Te same pomocniki (planeMosaic, changeStack, marginBars, nullDistFor) obsługują piaskownicę i pokazy pułapek.
 */
import { ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { BANDS, nullActors, normalPdf, valueAxis, type CardCtx, type NullDistSpec } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import { HALF, Z_TEXT, cellsOf, changeOf, changes, groupsNumbers, total, yesAfter, yesBefore, type Cells, type Data } from './model';

type C = CardCtx<Data>;

/** Nazwy czterech pól tabeli zmian: wiersz = przed, kolumna = po; kod gracza 0…3 (jak w `Data.players`). */
export const CELL = ['tak → tak', 'tak → nie', 'nie → tak', 'nie → nie'] as const;
/** Wartość p testu McNemara: zawsze cztery miejsca, bardzo małe jako „< 0,0001”. */
export const pShow = (p: number): string => (p < 0.0001 ? '< 0,0001' : fmtFixed(p, 4));
/** Wartość p w słowach do zdań: cztery miejsca albo „poniżej 0,0001”. */
export const pWord = (p: number): string => (p < 0.0001 ? 'poniżej 0,0001' : fmtFixed(p, 4));
/** Zapis „p = …” do podpisów (bardzo małe: „p < 0,0001”). */
export const pEq = (p: number): string => (p < 0.0001 ? 'p < 0,0001' : `p = ${fmtFixed(p, 4)}`);
/** Nazwa pola z liczbą do opisów i podpisów. */
export const cellText = (code: number, count: number): string => `${CELL[code]} ${fmtInt(count)}`;

// ───────────────────────────── świat bez efektu (dla szablonu) ─────────────────────────────

/** Dla tylu zmian i mniej rysujemy słupki dwumianowe; wyżej ich przybliżenie dzwonem (piaskownica). */
const BARS_MAX = 100;

/** Rozkład liczby zmian „nie → tak” wśród `m` zmian bez efektu (środek m / 2). `observed` — liczba z danych (domyślnie wynik testu). */
export function nullDistFor(m: number, showFrom = 'p-wartosc', observed?: number): NullDistSpec {
  const base = {
    axisTitle: 'liczba zmian „nie → tak” wśród zmian',
    statLabel: 'nie → tak',
    digits: 0,
    center: m / 2,
    showFrom,
    ...(observed === undefined ? {} : { observed: () => observed }),
  };
  // Z podaną liczbą z danych (piaskownica) oś dostaje zapas tylko po tej stronie, przy której wynik leży bliżej niż `pad`
  // od końca (żeby wyśrodkowany podpis wyniku nie wychodził poza kadr); zwykle oś zaczyna się od 0, jak w krokach.
  const pad = observed === undefined ? 0 : Math.ceil(0.2 * (m + 1));
  const padL = observed === undefined ? 0 : Math.max(0, pad - observed);
  const padR = observed === undefined ? 0 : Math.max(0, pad - (m - observed));
  if (m <= BARS_MAX) {
    return {
      kind: 'discrete',
      name: () => `rozkład dwumianowy (${fmtInt(m)}; ${fmtNum(HALF, 1)})`,
      short: () => `dwumianowy (${fmtInt(m)}; ${fmtNum(HALF, 1)})`,
      pmf: () => Array.from({ length: m + 1 + padL + padR }, (_, i) => ({ x: i - padL, p: i - padL >= 0 && i - padL <= m ? binomialPmf(i - padL, m, HALF) : 0 })),
      ...base,
    };
  }
  const sd = Math.sqrt(m * HALF * HALF);
  const halfWidth = Math.max(4 * sd, Math.abs((observed ?? m / 2) - m / 2) / 0.6);
  return {
    kind: 'continuous',
    name: () => 'dzwon (przybliżenie rozkładu dwumianowego)',
    short: () => 'dzwon (przybliżenie)',
    domain: () => [m / 2 - halfWidth, m / 2 + halfWidth],
    pdf: (x) => normalPdf((x - m / 2) / sd) / sd,
    ...base,
  };
}

/** Podgląd w kroku „Świat bez efektu”: tylko lewy ogon (lustrzany dołoży krok z wartością p). */
export const oneSided = (m: number): NullDistSpec => ({ ...nullDistFor(m), tails: 'less' });

// ───────────────────────────── układ klocków-graczy ─────────────────────────────

export type Phase = 'grid' | 'mosaic' | 'split';

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Layout {
  slots: Slot[];
  /** Obrys pola dla kodu 0…3 (null — pola nie ma w tej fazie). */
  rects: Array<Rect | null>;
  /** Środek rzędu zmian (tylko faza „podział”). */
  rowY: number;
}

const R = { x0: BANDS.top.x0, x1: BANDS.top.x1, top: BANDS.top.y1, bottom: BANDS.middle.y0 };
const W = R.x1 - R.x0;
const GAP = 0.12;
const FILL = 0.88;
const ROW_DY = 5.3;

function fitPitch(fields: Array<{ n: number; w: number; h: number }>): number {
  let s = 0.5;
  const fits = (f: { n: number; w: number; h: number }): boolean => Math.floor((f.w + 1e-9) / s) * Math.floor((f.h + 1e-9) / s) >= f.n;
  while (s > 0.06 && !fields.every(fits)) s *= 0.98;
  return s;
}

function fill(rect: Rect, n: number, s: number): Slot[] {
  const cols = Math.max(1, Math.floor((rect.x1 - rect.x0 + 1e-9) / s));
  return Array.from({ length: n }, (_, k) => ({ x: rect.x0 + ((k % cols) + 0.5) * s, y: rect.y1 - (Math.floor(k / cols) + 0.5) * s, w: FILL * s, h: FILL * s }));
}

function mosaicRects(t: Cells): Rect[] {
  const yA = R.top - 2.0;
  const yB = R.bottom + 0.95;
  const H = yA - yB - GAP;
  const h0 = (H * yesBefore(t)) / total(t);
  const row0 = { y1: yA, y0: yA - h0 };
  const row1 = { y1: yA - h0 - GAP, y0: yB };
  const wc = W - GAP;
  const w0 = (wc * t.both) / (t.both + t.gone);
  const w1 = (wc * t.fresh) / (t.fresh + t.neither);
  return [
    { x0: R.x0, x1: R.x0 + w0, ...row0 },
    { x0: R.x0 + w0 + GAP, x1: R.x1, ...row0 },
    { x0: R.x0, x1: R.x0 + w1, ...row1 },
    { x0: R.x0 + w1 + GAP, x1: R.x1, ...row1 },
  ];
}

const cache = new WeakMap<readonly number[], Partial<Record<Phase, Layout>>>();

function buildLayout(players: readonly number[], phase: Phase): Layout {
  const t = cellsOf(players);
  const byCode: number[][] = [[], [], [], []];
  players.forEach((k, i) => byCode[k].push(i));
  const slots: Slot[] = new Array(players.length);
  const rowY = R.top - ROW_DY;
  if (phase === 'grid') {
    const cols = 25;
    const rows = Math.ceil(players.length / cols);
    const yA = R.top - 2.0;
    const s = Math.min(W / cols, (yA - (R.bottom + 0.95)) / rows);
    players.forEach((_, i) => (slots[i] = { x: R.x0 + ((i % cols) + 0.5) * s, y: yA - (Math.floor(i / cols) + 0.5) * s, w: FILL * s, h: FILL * s }));
    return { slots, rects: [null, null, null, null], rowY };
  }
  if (phase === 'mosaic') {
    const rects = mosaicRects(t);
    const s = fitPitch(rects.map((r, c) => ({ n: byCode[c].length, w: r.x1 - r.x0, h: r.y1 - r.y0 })));
    rects.forEach((r, c) => fill(r, byCode[c].length, s).forEach((sl, j) => (slots[byCode[c][j]] = sl)));
    return { slots, rects, rowY };
  }
  const y1 = R.top - 2.05;
  const y0 = R.top - 4.0;
  const w0 = ((W - GAP) * t.both) / (t.both + t.neither);
  const mini: Rect[] = [{ x0: R.x0, x1: R.x0 + w0, y0, y1 }, { x0: R.x0 + w0 + GAP, x1: R.x1, y0, y1 }];
  const s = fitPitch([{ n: t.both, w: w0, h: y1 - y0 }, { n: t.neither, w: R.x1 - R.x0 - w0 - GAP, h: y1 - y0 }]);
  fill(mini[0], t.both, s).forEach((sl, j) => (slots[byCode[0][j]] = sl));
  fill(mini[1], t.neither, s).forEach((sl, j) => (slots[byCode[3][j]] = sl));
  const m = changes(t);
  const step = W / m;
  [...byCode[1], ...byCode[2]].forEach((i, k) => (slots[i] = { x: R.x0 + (k + 0.5) * step, y: rowY, w: Math.min(0.17, step * 0.75), h: 0.5 }));
  return { slots, rects: [mini[0], null, null, mini[1]], rowY };
}

const layoutOf = (players: readonly number[], phase: Phase): Layout => {
  let entry = cache.get(players);
  if (!entry) cache.set(players, (entry = {}));
  return (entry[phase] ??= buildLayout(players, phase));
};

// ───────────────────────────── podpisy faz ─────────────────────────────

interface LabelDef {
  pos: [number, number];
  text: string;
  anchor: 'left' | 'right' | 'center';
  color?: Color;
  style?: 'normal' | 'muted';
  tags?: string[];
  hidden?: boolean;
}

function labelsOf(phase: Phase, t: Cells, L: Layout): Record<string, LabelDef> {
  const n = total(t);
  const hide = (): LabelDef => ({ pos: [R.x0, R.top], text: '·', anchor: 'left', hidden: true });
  const out: Record<string, LabelDef> = {};
  if (phase === 'grid') {
    out.lg1 = { pos: [R.x0, R.top - 0.3], text: `${fmtInt(n)} graczy; górna połowa klocka: awaria przed`, anchor: 'left', color: 'blue' };
    out.lg2 = { pos: [R.x0, R.top - 0.95], text: 'dolna połowa klocka: awaria po', anchor: 'left', color: 'orange' };
    for (const k of ['f0', 'f1', 'f2', 'f3', 'half']) out[k] = hide();
    return out;
  }
  if (phase === 'mosaic') {
    const [a, b, c, d] = L.rects as Rect[];
    out.lg1 = { pos: [R.x0, R.top - 0.3], text: 'wiersz = przed: góra awaria, dół bez awarii', anchor: 'left' };
    out.lg2 = { pos: [R.x0, R.top - 0.95], text: 'kolumna = po: lewa awaria, prawa bez awarii', anchor: 'left' };
    out.f0 = { pos: [a.x0, a.y1 + 0.4], text: cellText(0, t.both), anchor: 'left', tags: ['zgodne'] };
    out.f1 = { pos: [b.x0, b.y1 + 0.4], text: cellText(1, t.gone), anchor: 'left', tags: ['zmiana'] };
    out.f2 = { pos: [c.x0, c.y0 - 0.4], text: cellText(2, t.fresh), anchor: 'left', tags: ['zmiana'] };
    out.f3 = { pos: [d.x1, d.y0 - 0.4], text: cellText(3, t.neither), anchor: 'right', tags: ['zgodne'] };
    out.half = hide();
    return out;
  }
  const [a, , , d] = L.rects as Rect[];
  const rowLabelY = L.rowY + 0.8;
  out.lg1 = { pos: [R.x0, R.top - 0.3], text: 'pary zgodne przygasły: nie mówią o kierunku', anchor: 'left', style: 'muted' };
  out.lg2 = { pos: [R.x0, R.top - 0.95], text: `pary niezgodne: ${fmtInt(changes(t))} zmian w jednym rzędzie`, anchor: 'left' };
  out.f0 = { pos: [a.x0, a.y1 + 0.4], text: cellText(0, t.both), anchor: 'left', tags: ['zgodne'] };
  out.f3 = { pos: [d.x1, d.y1 + 0.4], text: cellText(3, t.neither), anchor: 'right', tags: ['zgodne'] };
  out.f1 = { pos: [R.x0, rowLabelY], text: cellText(1, t.gone), anchor: 'left', tags: ['zmiana'] };
  out.f2 = { pos: [R.x1, rowLabelY], text: cellText(2, t.fresh), anchor: 'right', tags: ['zmiana'] };
  out.half = { pos: [(R.x0 + R.x1) / 2, rowLabelY], text: 'pół na pół', anchor: 'center', style: 'muted', tags: ['zmiana'] };
  return out;
}

// ───────────────────────────── pasek przedziałów (efekt i odpowiedź) ─────────────────────────────

const STRIP_DOMAIN: [number, number] = [-12, 2];

function effectStrip(t: Cells, look: Look): ActorSpec[] {
  const axisY = R.bottom + 1.3;
  const xa = R.x0 + 0.8;
  const xb = R.x1 - 0.5;
  const x = (v: number): number => xa + ((v - STRIP_DOMAIN[0]) / (STRIP_DOMAIN[1] - STRIP_DOMAIN[0])) * (xb - xa);
  const ch = changeOf(t);
  const g = groupsNumbers(t);
  const pts = 100 * ch.delta;
  const rows = [
    { key: 'a', y: axisY + 0.6, lo: 100 * ch.lower, hi: 100 * ch.upper, color: 'orange' as Color, op: look.efekt, text: `dla par: ${fmtSigned(pts, 1)} pkt, przedział ${fmtSigned(100 * ch.lower, 1)} … ${fmtSigned(100 * ch.upper, 1)}`, tag: 'przedzial' },
    { key: 'b', y: axisY + 1.55, lo: pts - 100 * Z_TEXT * g.se, hi: pts + 100 * Z_TEXT * g.se, color: 'muted' as Color, op: look.groups, text: `jak dla grup (zły rachunek): ${fmtSigned(pts - 100 * Z_TEXT * g.se, 1)} … ${fmtSigned(pts + 100 * Z_TEXT * g.se, 1)}`, tag: 'grupy' },
  ];
  const series: LineSeries[] = [{ key: 'zero', points: [[x(0), axisY, 0.05], [x(0), axisY + 2.0, 0.05]], color: 'neutral', width: 2, dashed: true, opacity: look.efekt }];
  const labels: LabelItem[] = [{ key: 'title', pos: [R.x0, axisY + 2.6, 0], text: 'zmiana odsetka (pkt); kreska = bez zmiany', style: 'muted', anchor: 'left', opacity: look.efekt, tags: ['przedzial'] }];
  for (const r of rows) {
    const cap = (v: number, key: string): LineSeries => ({ key, points: [[x(v), r.y - 0.14, 0.05], [x(v), r.y + 0.14, 0.05]], color: r.color, width: 3, opacity: r.op, tags: [r.tag] });
    series.push(
      { key: `${r.key}-iv`, points: [[x(r.lo), r.y, 0.05], [x(r.hi), r.y, 0.05]], color: r.color, width: 5, opacity: r.op, tags: [r.tag] },
      cap(r.lo, `${r.key}-lo`),
      cap(r.hi, `${r.key}-hi`),
      { key: `${r.key}-pt`, points: [[x(pts), r.y - 0.24, 0.06], [x(pts), r.y + 0.24, 0.06]], color: 'ink', width: 3, opacity: r.op, tags: [r.tag] },
    );
    labels.push({ key: `${r.key}-txt`, pos: [R.x0, r.y + 0.42, 0], text: r.text, style: 'normal', color: r.key === 'a' ? 'orange' : 'muted', anchor: 'left', opacity: r.op, tags: [r.tag] });
  }
  return [
    { ...valueAxis('pasek-os', STRIP_DOMAIN, xa, xb, axisY, '', (v) => fmtNum(v, 0), 8), opacity: look.efekt },
    { kind: 'lines', id: 'pasek-linie', series },
    { kind: 'labels', id: 'pasek-podpisy', items: labels },
  ];
}

// ───────────────────────────── obraz ─────────────────────────────

export interface Look {
  /** Pasek przedziałów dla par (0 albo 1). */
  efekt: number;
  /** Przedział „jak dla grup” (0 albo 1). */
  groups: number;
  /** Krycie podglądu lewego ogona świata bez efektu (0 — brak). */
  preview: number;
}

const STORY: Record<number, { before: boolean; after: boolean; text: string }> = {
  0: { before: true, after: true, text: 'awaria przed i po' },
  1: { before: true, after: false, text: 'awaria przed, bez awarii po' },
  2: { before: false, after: true, text: 'bez awarii przed, awaria po' },
  3: { before: false, after: false, text: 'bez awarii w obu tygodniach' },
};

const TAGS = {
  u: { zmiana: ['przed', 'zmiana'], zgodne: ['przed', 'zgodne'] },
  d: { zmiana: ['po', 'zmiana'], zgodne: ['po', 'zgodne'] },
};
const infoCache = new WeakMap<readonly number[], string[]>();
const infosOf = (players: readonly number[]): string[] => {
  let infos = infoCache.get(players);
  if (!infos) infoCache.set(players, (infos = players.map((k, i) => `gracz ${i + 1}: ${STORY[k].text}`)));
  return infos;
};

/** Gracze i obrysy pól w chwili t ∈ [0, 1] przejścia z fazy `from` do `to`. */
function playersActors(players: readonly number[], from: Phase, to: Phase, t: number, t2: Cells): ActorSpec[] {
  const A = layoutOf(players, from);
  const B = layoutOf(players, to);
  const e = ease(t);
  const dim = lerp(from === 'split' ? 1 : 0, to === 'split' ? 1 : 0, e);
  const items: BlockItem[] = [];
  const infos = infosOf(players);
  players.forEach((k, i) => {
    const a = A.slots[i];
    const b = B.slots[i];
    const x = lerp(a.x, b.x, e);
    const y = lerp(a.y, b.y, e);
    const w = lerp(a.w, b.w, e);
    const h = lerp(a.h, b.h, e);
    const changed = k === 1 || k === 2;
    const grey = !changed && dim >= 0.5;
    const fade = changed ? 1 : 1 - 0.55 * dim;
    const kind: 'zmiana' | 'zgodne' = changed ? 'zmiana' : 'zgodne';
    const st = STORY[k];
    items.push(
      { key: `u${i}`, pos: [x, y + h / 4, 0], size: [w, (h / 2) * 0.94, 0.1], color: grey ? 'muted' : st.before ? 'blue' : 'neutral', opacity: (st.before ? 1 : 0.3) * fade, tags: TAGS.u[kind], info: infos[i] },
      { key: `d${i}`, pos: [x, y - h / 4, 0], size: [w, (h / 2) * 0.94, 0.1], color: grey ? 'muted' : st.after ? 'orange' : 'neutral', opacity: (st.after ? 1 : 0.3) * fade, tags: TAGS.d[kind] },
    );
  });
  const series: LineSeries[] = [0, 1, 2, 3].map((c) => {
    const ra = A.rects[c] ?? B.rects[c];
    const rb = B.rects[c] ?? A.rects[c];
    const vis = lerp(A.rects[c] ? 1 : 0, B.rects[c] ? 1 : 0, e);
    const r = ra && rb ? { x0: lerp(ra.x0, rb.x0, e), x1: lerp(ra.x1, rb.x1, e), y0: lerp(ra.y0, rb.y0, e), y1: lerp(ra.y1, rb.y1, e) } : { x0: R.x0, x1: R.x1, y0: R.bottom, y1: R.top };
    return { key: `r${c}`, points: [[r.x0, r.y1, 0.02], [r.x1, r.y1, 0.02], [r.x1, r.y0, 0.02], [r.x0, r.y0, 0.02], [r.x0, r.y1, 0.02]] as Array<[number, number, number]>, color: 'muted' as Color, width: 1.5, opacity: 0.7 * vis };
  });
  const half = lerp(from === 'split' ? 1 : 0, to === 'split' ? 1 : 0, e);
  const mid = (R.x0 + R.x1) / 2;
  const rowY = B.rowY;
  series.push({ key: 'half', points: [[mid, rowY - 0.4, 0.05], [mid, rowY + 0.4, 0.05]], color: 'ink', width: 2, dashed: true, opacity: half, tags: ['zmiana'] });
  const useTo = t >= 0.5;
  const defs = labelsOf(useTo ? to : from, t2, useTo ? B : A);
  const fade = t <= 0 || t >= 1 ? 1 : Math.abs(2 * t - 1);
  const labels: LabelItem[] = Object.entries(defs).map(([key, d]) => ({
    key,
    pos: [d.pos[0], d.pos[1], 0],
    text: d.text,
    style: d.style ?? 'normal',
    anchor: d.anchor,
    ...(d.color ? { color: d.color } : {}),
    opacity: d.hidden ? 0 : fade,
    ...(key.startsWith('lg') ? { keepLit: true } : { tags: d.tags ?? [] }),
  }));
  return [
    { kind: 'blocks', id: 'gracze', shape: 'box', items },
    { kind: 'lines', id: 'ramki', series },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

/** Faza obrazu dla miejsca w karcie. */
export function phaseOf(c: C): Phase {
  return !c.reached('dane') ? 'grid' : c.reached('swiat') ? 'split' : 'mosaic';
}

/** Wygląd obrazu dla miejsca w karcie. Od kroku „wartość p” świat bez efektu rysuje szablon. */
export function lookOf(c: C): Look {
  return { efekt: c.reached('efekt') ? 1 : 0, groups: c.reached('odpowiedz') ? 1 : 0, preview: c.reached('swiat') && !c.reached('p-wartosc') ? 1 : 0 };
}

/** Aktorzy sceny autora (przejście `from` → `to` w chwili t; bez argumentów — obraz stały dla miejsca w karcie). */
export function keyImage(c: C, look: Look = lookOf(c), from: Phase = phaseOf(c), to: Phase = from, t = 0): ActorSpec[] {
  const cells = cellsOf(c.data.players);
  const actors = [...playersActors(c.data.players, from, to, t, cells), ...effectStrip(cells, look)];
  if (look.preview > 0) actors.push(...nullActors(oneSided(changes(cells)), c.result, BANDS.bottom, { showP: false, opacity: look.preview }));
  return actors;
}

// ───────────────────────────── piaskownica i pułapki: mozaika z pól, paski ─────────────────────────────

/** Pola tabeli zmian jako prostokąty o polach proporcjonalnych do liczebności (wiersz = przed, kolumna = po), bez klocków. */
export function planeMosaic(id: string, x0: number, x1: number, yBottom: number, yTop: number, t: Cells): ActorSpec[] {
  const n = Math.max(1, total(t));
  const wRow = x1 - x0 - GAP;
  const hAll = yTop - yBottom - GAP;
  const rowYes = yesBefore(t);
  const h0 = (hAll * rowYes) / n;
  const h1 = hAll - h0;
  const frac = (a: number, b: number): number => (a + b > 0 ? a / (a + b) : 0.5);
  const w0 = wRow * frac(t.both, t.gone);
  const w1 = wRow * frac(t.fresh, t.neither);
  const cells: Array<{ cx: number; cy: number; w: number; h: number; color: Color; opacity: number }> = [
    { cx: x0 + w0 / 2, cy: yTop - h0 / 2, w: w0, h: h0, color: 'muted', opacity: 0.8 },
    { cx: x0 + w0 + GAP + (wRow - w0) / 2, cy: yTop - h0 / 2, w: wRow - w0, h: h0, color: 'blue', opacity: 0.85 },
    { cx: x0 + w1 / 2, cy: yBottom + h1 / 2, w: w1, h: h1, color: 'orange', opacity: 0.85 },
    { cx: x0 + w1 + GAP + (wRow - w1) / 2, cy: yBottom + h1 / 2, w: wRow - w1, h: h1, color: 'neutral', opacity: 0.3 },
  ];
  return cells.map((c, k) => ({ kind: 'plane', id: `${id}${k}`, center: [c.cx, c.cy, 0], size: [Math.max(0.001, c.w), Math.max(0.001, c.h)], normal: 'z', color: c.color, opacity: c.opacity, outline: true, tags: [k === 1 || k === 2 ? 'zmiana' : 'zgodne'] }));
}

/** Kolory pól do legend (jak w `planeMosaic`). */
export const CELL_COLORS: Color[] = ['muted', 'blue', 'orange', 'neutral'];

/** Pasek zmian: tak → nie (niebieski, lewa strona) i nie → tak (pomarańczowy, prawa strona), kreska „pół na pół”. */
export function changeStack(id: string, x0: number, x1: number, y: number, gone: number, fresh: number): ActorSpec[] {
  const m = gone + fresh;
  const width = x1 - x0;
  const share = m > 0 ? gone / m : 0.5;
  const blocks: BlockItem[] = [
    { key: 'gone', pos: [x0 + (share * width) / 2, y, 0], size: [Math.max(0.001, share * width), 0.5, 0.1], color: 'blue', tags: ['zmiana'] },
    { key: 'fresh', pos: [x0 + share * width + ((1 - share) * width) / 2, y, 0], size: [Math.max(0.001, (1 - share) * width), 0.5, 0.1], color: 'orange', tags: ['zmiana'] },
  ];
  const mid = (x0 + x1) / 2;
  const labels: LabelItem[] = [
    { key: 'gone', pos: [x0, y + 0.7, 0], text: m > 0 ? cellText(1, gone) : 'brak zmian', style: 'normal', color: 'blue', anchor: 'left', tags: ['zmiana'] },
    { key: 'fresh', pos: [x1, y + 0.7, 0], text: m > 0 ? cellText(2, fresh) : '·', style: 'normal', color: 'orange', anchor: 'right', tags: ['zmiana'], opacity: m > 0 ? 1 : 0 },
    { key: 'half', pos: [mid, y + 0.7, 0], text: 'pół na pół', style: 'muted', anchor: 'center', opacity: m > 0 ? 1 : 0 },
  ];
  return [
    { kind: 'blocks', id: `${id}-bloki`, shape: 'box', items: blocks },
    { kind: 'lines', id: `${id}-linie`, series: [{ key: 'half', points: [[mid, y - 0.4, 0.05], [mid, y + 0.4, 0.05]], color: 'ink', width: 2, dashed: true, opacity: m > 0 ? 1 : 0 }] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Dwa poziome słupki brzegów tabeli: odsetek graczy z awarią przed i po (skala od 0 do 100%). */
export function marginBars(id: string, x0: number, x1: number, y: number, t: Cells): ActorSpec[] {
  const n = total(t);
  const width = x1 - x0;
  const shares = [yesBefore(t) / n, yesAfter(t) / n];
  const blocks: BlockItem[] = shares.map((s, i) => ({ key: `m${i}`, pos: [x0 + (s * width) / 2, y - i * 0.85, 0], size: [Math.max(0.001, s * width), 0.5, 0.1], color: i === 0 ? 'blue' : 'orange', tags: ['brzeg'] }));
  const labels: LabelItem[] = shares.map((s, i) => ({
    key: `m${i}`,
    pos: [x0 + s * width + 0.2, y - i * 0.85, 0],
    text: `${i === 0 ? 'przed' : 'po'}: ${fmtInt(i === 0 ? yesBefore(t) : yesAfter(t))} z ${fmtInt(n)} (${fmtPct(s)})`,
    style: 'normal',
    anchor: 'left',
    tags: ['brzeg'],
  }));
  return [
    { kind: 'blocks', id: `${id}-bloki`, shape: 'box', items: blocks },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}
