/**
 * Lekcja 7.14 — sceny: drzewo jako nakładka (łańcuch pięciu pytań → karta), mały rysunek danych bieżącego węzła
 * po prawej, a w pułapkach: histogramy, słupki odsetków i sesje w czasie.
 * Kolory: pomarańczowy = wybrana ścieżka, szary (neutral) = nieistotne/odrzucone, fioletowy (accent) = węzeł z predykcją.
 */
import { NO_VALUE, fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, TreeNode, Vec3 } from '../../engine/types';
import { LEVEL_IDS, LEVELS, SECOND, answeredDepth, cardLabel, leafFor, optionLabel, relevant, type Drawing, type LevelId, type Path } from './model';

/** Kadr przesunięty w lewo: rysunek odsuwa się od drzewa w lewym górnym rogu. */
export const CAM: CameraSpec = { mode: 'ortho', position: [-0.6, 0, 20], target: [-0.6, 0, 0], viewWidth: 22, viewHeight: 20.3 };
export const TRAP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 22, viewHeight: 14.8 };

// ───────────────────────────── drzewo ─────────────────────────────

export interface TreeOpts {
  placement: 'full' | 'corner-left';
  /** Ile poziomów jest już rozstrzygniętych (dalsze: „?”). */
  lit: number;
  /** Węzeł z predykcją (fioletowy). */
  accent?: LevelId;
  /** Pokaż liść (kartę). */
  leaf?: boolean;
  /** Przegląd bez ścieżki: przy węźle liczba gałęzi. */
  overview?: boolean;
  title?: string;
}

export function treeOverlay(p: Path, o: TreeOpts): OverlaySpec {
  const nodes: TreeNode[] = LEVEL_IDS.map((l, k) => {
    const n = l === 'miara' ? (p.typ === 'taknie' ? 2 : 5) : LEVELS[l].options.length; // miary dla tak–nie: odsetek przy dużych / małych liczbach
    if (o.overview) return { label: LEVELS[l].title, value: fmtCount(LEVELS[l].options.length,'gałąź', 'gałęzie', 'gałęzi'), color: 'neutral' };
    if (o.accent === l) return { label: LEVELS[l].title, value: '?', color: 'accent' };
    if (k >= o.lit) return { label: LEVELS[l].title, value: '?', color: 'neutral' };
    if (!relevant(l, p)) return { label: LEVELS[l].title, value: 'nie dotyczy', color: 'neutral' };
    if (!p[l]) return { label: LEVELS[l].title, value: '?', color: 'neutral' };
    return { label: LEVELS[l].title, value: optionLabel(l, p[l]), color: 'orange', edge: `odrzucone: ${fmtInt(n - 1)}` };
  });
  const leaf = leafFor(p);
  const last: TreeNode = o.leaf && answeredDepth(p) === LEVEL_IDS.length
    ? { label: 'Karta testu', value: leaf.card ? cardLabel(leaf.card) : 'brak karty', color: leaf.card ? 'orange' : 'neutral' }
    : { label: 'Karta testu', value: o.overview ? 'jedna z części 8' : '?', color: 'neutral' };
  nodes.push(last);
  for (let i = nodes.length - 2; i >= 0; i--) nodes[i] = { ...nodes[i], children: [nodes[i + 1]] };
  return { kind: 'tree', id: 'drzewo', title: o.title ?? 'Drzewo wyboru testu', root: nodes[0], placement: o.placement };
}

// ───────────────────────────── rysunki obok drzewa ─────────────────────────────

export type DrawKind = 'typ' | 'grupy' | 'pary' | 'ogon' | 'probki' | 'awarie' | 'pusty';
const X_AX = -1.5, Y0 = -6, Y1 = 6;

function msAxis(values: readonly number[], title: string): { axis: ActorSpec; y: (v: number) => number } {
  const lo = Math.floor(Math.min(...values) / 4) * 4, hi = Math.ceil(Math.max(...values) / 4) * 4;
  const top = hi > lo ? hi : lo + 4;
  return {
    axis: { kind: 'axis', id: 'os', from: [X_AX, Y0, 0], to: [X_AX, Y1, 0], ticks: axisTicks([lo, top], 4, fmtInt), tickDir: [-1, 0, 0], title },
    y: (v) => Y0 + ((v - lo) / (top - lo)) * (Y1 - Y0),
  };
}
const groupLabels = (xb: number, xa: number): LabelItem[] => [
  { key: 'przed', pos: [xb, Y0 - 0.9, 0], text: 'przed', color: 'blue' },
  { key: 'po', pos: [xa, Y0 - 0.9, 0], text: 'po', color: 'orange' },
];
const jitter = (i: number): number => ((i % 5) - 2) * 0.35;
const dot = (key: string, pos: Vec3, color: Color, size = 0.3, info?: string): BlockItem => ({ key, pos, size: [size, size, size], color, ...(info ? { info } : {}) });

function drawingActors(kind: DrawKind, d: Drawing | null): ActorSpec[] {
  if (kind === 'pusty' || !d) return [];
  if (kind === 'typ') {
    const cols = [0.6, 4.4, 8.0];
    const rowY = (i: number): number => 5 - i * 1.5;
    const items: BlockItem[] = [];
    d.typRows.forEach((r, i) => {
      const w = (r.ms / 30) * 3.2;
      items.push({ key: `ms${i}`, pos: [-1 + w / 2, rowY(i), 0], size: [w, 0.8, 0.2], color: 'blue', info: `${fmtFixed(r.ms, 1)} ms` });
      items.push({ key: `aw${i}`, pos: [cols[1], rowY(i), 0], size: [0.8, 0.8, 0.2], color: r.crash ? 'orange' : 'neutral', opacity: r.crash ? 1 : 0.35, info: r.crash ? 'awaria' : 'bez awarii' });
      for (let k = 0; k < r.errors; k++) items.push({ key: `bl${i}-${k}`, pos: [cols[2] - 0.9 + k * 0.55, rowY(i), 0], size: [0.4, 0.4, 0.2], color: 'blue' });
    });
    const head = ['czas klatki', 'awaria', 'błędy na godzinę'], foot = ['liczba ciągła', 'tak–nie', 'zliczenie w czasie'];
    const labels: LabelItem[] = [
      ...head.map((t, j) => ({ key: `h${j}`, pos: [cols[j], 6.5, 0] as Vec3, text: t, style: 'title' as const })),
      ...foot.map((t, j) => ({ key: `f${j}`, pos: [cols[j], -4.2, 0] as Vec3, text: t, color: (j === 0 ? 'orange' : 'neutral') as Color })),
    ];
    return [{ kind: 'blocks', id: 'klocki', shape: 'box', items }, { kind: 'labels', id: 'podpisy', items: labels }];
  }
  if (kind === 'grupy' || kind === 'pary') {
    const src = kind === 'grupy' ? d.groups : d.pairs;
    const { axis, y } = msAxis([...src.before, ...src.after], kind === 'grupy' ? 'średni czas klatki sesji [ms]' : 'średni czas klatki sektora [ms]');
    const xb = 1.5, xa = 6.5;
    const jb = (i: number): number => (kind === 'grupy' ? jitter(i) : 0);
    const items = [
      ...src.before.map((v, i) => dot(`b${i}`, [xb + jb(i), y(v), 0.1], 'blue', 0.3, `${fmtFixed(v, 1)} ms`)),
      ...src.after.map((v, i) => dot(`a${i}`, [xa + jb(i), y(v), 0.1], 'orange', 0.3, `${fmtFixed(v, 1)} ms`)),
    ];
    const actors: ActorSpec[] = [axis, { kind: 'blocks', id: 'klocki', shape: 'sphere', items }, { kind: 'labels', id: 'podpisy', items: groupLabels(xb, xa) }];
    if (kind === 'pary') {
      actors.push({ kind: 'lines', id: 'nitki', series: src.before.map((v, i) => ({ key: `n${i}`, points: [[xb, y(v), 0], [xa, y(src.after[i]), 0]] as Vec3[], color: 'neutral' as Color, opacity: 0.6 })) });
    }
    return actors;
  }
  if (kind === 'probki') {
    const all = d.sessions.flatMap((s) => s.samples);
    const { axis, y } = msAxis(all, 'czas klatki [ms]');
    const xOf = (i: number): number => (i < 4 ? i * 1.2 : 5 + (i - 4) * 1.2);
    const items: BlockItem[] = [];
    d.sessions.forEach((s, i) => {
      s.samples.forEach((v, k) => items.push(dot(`p${i}-${k}`, [xOf(i), y(v), 0], s.group ? 'orangeSoft' : 'blueSoft', 0.18)));
      items.push({ key: `m${i}`, pos: [xOf(i), y(s.mean), 0.2], size: [0.9, 0.1, 0.1], color: s.group ? 'orange' : 'blue', info: `sesja ${i + 1}: średnia ${fmtFixed(s.mean, 1)} ms` });
    });
    return [axis, { kind: 'blocks', id: 'klocki', shape: 'box', items }, { kind: 'labels', id: 'podpisy', items: groupLabels(1.8, 6.8) }];
  }
  if (kind === 'ogon') {
    const W = 8, BINS = 12, X0 = -1, X1 = 10, bw = (X1 - X0) / BINS;
    const counts = new Array<number>(BINS).fill(0);
    for (const v of d.tail) counts[Math.min(BINS - 1, Math.floor(v / W))]++;
    const top = Math.max(...counts), H = 11;
    const items: BlockItem[] = counts.map((c, i) => {
      const h = Math.max(0.001, (c / top) * H);
      return { key: `k${i}`, pos: [X0 + (i + 0.5) * bw, Y0 + h / 2, 0], size: [bw * 0.92, h, 0.2], color: 'blue', info: `${fmtInt(i * W)}–${fmtInt((i + 1) * W)} min: ${fmtCount(c, 'sesja', 'sesje', 'sesji')}` };
    });
    return [
      { kind: 'axis', id: 'os', from: [X0, Y0, 0], to: [X1, Y0, 0], ticks: axisTicks([0, BINS * W], 4, fmtInt), title: 'długość sesji [min]' },
      { kind: 'blocks', id: 'klocki', shape: 'box', items },
      { kind: 'labels', id: 'podpisy', items: [{ key: 'ogon', pos: [7.5, Y0 + 3, 0], text: 'długi ogon', color: 'orange' }] },
    ];
  }
  // awarie: dwa rzędy sesji testerów
  const items: BlockItem[] = [];
  const rows: Array<[string, number, number]> = [['przed', 2.5, SECOND.crashesBefore], ['po', -1.5, SECOND.crashesAfter]];
  const labels: LabelItem[] = [];
  for (const [name, yy, k] of rows) {
    for (let i = 0; i < SECOND.perGroup; i++) {
      const crash = i % 4 === 1 && Math.floor(i / 4) < k;
      items.push({ key: `${name}${i}`, pos: [-0.8 + i * 0.85, yy, 0], size: [0.7, 0.7, 0.2], color: crash ? 'orange' : 'neutral', opacity: crash ? 1 : 0.35, info: crash ? 'awaria' : 'bez awarii' });
    }
    labels.push({ key: name, pos: [-1.2, yy + 1, 0], anchor: 'left', text: `${name}: ${fmtCount(k, 'awaria', 'awarie', 'awarii')} na ${fmtCount(SECOND.perGroup, 'sesję', 'sesje', 'sesji')}` });
  }
  return [{ kind: 'blocks', id: 'klocki', shape: 'box', items }, { kind: 'labels', id: 'podpisy', items: labels }];
}

export function stepScene(kind: DrawKind, d: Drawing | null, overlays: OverlaySpec[], caption: string): SceneSpec {
  return { camera: CAM, actors: drawingActors(kind, d), overlays, caption };
}

// ───────────────────────────── pułapki ─────────────────────────────

export interface Bar {
  key: string;
  label: string;
  rate: number | null;
  color: Color;
}
/** Poziome słupki odsetków od x0 do x1 (0…max), wiersze od góry; opcjonalnie przerywana kreska odniesienia. */
export function barsActors(bars: readonly Bar[], x0: number, x1: number, yTop: number, max: number, ref?: number): ActorSpec[] {
  const sx = (r: number): number => x0 + (Math.min(r, max) / max) * (x1 - x0);
  const items: BlockItem[] = [], labels: LabelItem[] = [];
  bars.forEach((b, i) => {
    const y = yTop - i * 2.4, w = b.rate === null ? 0.001 : Math.max(0.001, sx(b.rate) - x0);
    items.push({ key: b.key, pos: [x0 + w / 2, y, 0], size: [w, 0.8, 0.2], color: b.color });
    labels.push({ key: `${b.key}-n`, pos: [x0, y + 0.85, 0], anchor: 'left', text: b.label });
    labels.push({ key: `${b.key}-v`, pos: [x1, y + 0.85, 0], anchor: 'right', style: b.rate === null ? 'muted' : 'value', text: b.rate === null ? NO_VALUE : fmtPct(b.rate, 1) });
  });
  const yBot = yTop - (bars.length - 1) * 2.4 - 0.9;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-odsetek', from: [x0, yBot, 0], to: [x1, yBot, 0], ticks: axisTicks([0, max], 4, (v) => fmtPct(v)) },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'labels', id: 'podpisy-slupkow', items: labels },
  ];
  if (ref !== undefined) actors.push({ kind: 'lines', id: 'odniesienie', series: [{ key: 'r', points: [[sx(ref), yBot, 0.2], [sx(ref), yTop + 1.4, 0.2]], color: 'ink', dashed: true }] });
  return actors;
}

/** Dwa histogramy (przed niebieski, po pomarańczowy) w przedziałach po `w`, ostatni zbiera dłuższe. */
export function pairHistActors(a: readonly number[], b: readonly number[], w: number, bins: number, x0: number, x1: number, title: string): ActorSpec[] {
  const count = (xs: readonly number[]): number[] => {
    const c = new Array<number>(bins).fill(0);
    for (const v of xs) c[Math.min(bins - 1, Math.max(0, Math.floor(v / w)))]++;
    return c;
  };
  const ca = count(a), cb = count(b), top = Math.max(...ca, ...cb, 1), bw = (x1 - x0) / bins, yb = -5, H = 8.5;
  const items: BlockItem[] = [];
  for (let i = 0; i < bins; i++) {
    for (const [k, c, col, off] of [['a', ca[i], 'blue', 0.25], ['b', cb[i], 'orange', 0.75]] as const) {
      const h = Math.max(0.001, (c / top) * H);
      items.push({ key: `${k}${i}`, pos: [x0 + (i + off) * bw, yb + h / 2, 0], size: [bw * 0.45, h, 0.2], color: col, info: `${fmtCount(c, 'sesja', 'sesje', 'sesji')}` });
    }
  }
  return [
    { kind: 'axis', id: 'os-hist', from: [x0, yb, 0], to: [x1, yb, 0], ticks: axisTicks([0, bins * w], 4, fmtInt), title },
    { kind: 'blocks', id: 'hist', shape: 'box', items },
    { kind: 'labels', id: 'legenda', items: [
      { key: 'a', pos: [x0, 5.2, 0], anchor: 'left', text: 'przed', color: 'blue' },
      { key: 'b', pos: [x0 + 2.2, 5.2, 0], anchor: 'left', text: 'po', color: 'orange' },
    ] },
  ];
}

/** Sesje w czasie: dzień od wdrożenia × średni czas klatki; linie średnich grup i przerywany trend (prawda generatora). */
export function trendActors(day: ArrayLike<number>, ms: ArrayLike<number>, group: ArrayLike<number>, trend: (d: number) => number): ActorSpec[] {
  const days = Array.from(day), vals = Array.from(ms);
  const dLo = Math.min(...days), dHi = Math.max(...days) + 1;
  const lo = Math.floor(Math.min(...vals) / 4) * 4, hi = Math.ceil(Math.max(...vals) / 4) * 4;
  const X0 = -7, X1 = 9, yb = -5, yt = 5;
  const sx = (d: number): number => X0 + ((d - dLo) / (dHi - dLo)) * (X1 - X0), sy = (v: number): number => yb + ((v - lo) / (hi - lo)) * (yt - yb);
  const items: BlockItem[] = vals.map((v, i) => dot(`s${i}`, [sx(days[i] + 0.15 + (i % 7) * 0.1), sy(v), 0.1], group[i] ? 'orange' : 'blue', 0.25, `dzień ${fmtInt(days[i])}: ${fmtFixed(v, 1)} ms`));
  const gm = (g: number): number => {
    let s = 0, n = 0;
    for (let i = 0; i < vals.length; i++) if (group[i] === g) { s += vals[i]; n++; }
    return s / n;
  };
  return [
    { kind: 'axis', id: 'os-x', from: [X0, yb, 0], to: [X1, yb, 0], ticks: axisTicks([dLo, dHi], 4, fmtInt), title: 'dzień (0 = wdrożenie)' },
    { kind: 'axis', id: 'os-y', from: [X0, yb, 0], to: [X0, yt, 0], ticks: axisTicks([lo, hi], 4, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki sesji [ms]' },
    { kind: 'blocks', id: 'sesje', shape: 'sphere', items },
    { kind: 'lines', id: 'srednie', series: [
      { key: 'b', points: [[sx(dLo), sy(gm(0)), 0.2], [sx(0), sy(gm(0)), 0.2]], color: 'blue', width: 3 },
      { key: 'a', points: [[sx(0), sy(gm(1)), 0.2], [sx(dHi), sy(gm(1)), 0.2]], color: 'orange', width: 3 },
      { key: 't', points: [[sx(dLo), sy(trend(dLo)), 0.3], [sx(dHi), sy(trend(dHi)), 0.3]], color: 'ink', dashed: true },
    ] },
  ];
}
