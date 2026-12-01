/**
 * Scena 14.3 (płaska, ortho; ramka 13 × 12 jednostek, środek w (0, 0)).
 * Lewy panel: chmura graczy w rzucie na dwie pierwsze składowe główne, kolory skupisk jak w 14.1
 * (niebieski, pomarańczowy, neutralny…); `accent` = środki podziału pełnego (odniesienie).
 * Prawy panel: histogram skorygowanych indeksów Randa z prób bootstrapowych (klocki odkładają się po kolei,
 * pionowe linie progów 0,5 i 0,85 w kolorze `muted`). Pod chmurą (kroki 4–5): histogram jednej cechy z granicami skupisk.
 * Kroki 6–7: słupki średniej liczby sesji — segment (pomarańczowy) i reszta (niebieski) w dwóch okresach.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { AXIS, FALLS, STABLE, pairStatuses, type Boot, type Players, type Split } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 13 };
export const CLUSTER_COLORS: Color[] = ['blue', 'orange', 'neutral', 'blueSoft', 'orangeSoft', 'muted'];
export const clusterColor = (c: number): Color => CLUSTER_COLORS[c % CLUSTER_COLORS.length];
export const ari2 = (v: number): string => fmtFixed(v, 2);
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
export const graczy = (n: number): string => fmtCount(n, 'gracz', 'graczy', 'graczy');
const WORDS = ['zero', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć', 'sześć'];
/** Liczba słowami (0–6) z liczby; powyżej — cyfry. */
export const slowo = (n: number): string => WORDS[n] ?? fmtInt(n);

const z = (x: number, y: number, depth = 0): Vec3 => [x, y, depth];
const label = (key: string, pos: Vec3, text: string, style: LabelItem['style'] = 'muted', extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style, ...extra });
const BINS = 20;
export const ariBin = (v: number): number => Math.min(BINS - 1, Math.max(0, Math.floor(v * BINS + 1e-9)));

// ───────────────────────────── chmura graczy ─────────────────────────────

export interface CloudGeom { cx: number; cy: number; half: number }
export const CLOUD: CloudGeom = { cx: -3.7, cy: 3.0, half: 2.4 };

/** Środek skupiska w rzucie = średnia rzutów jego graczy (rzut jest liniowy). */
function projectedCenters(pl: Players, labels: readonly number[], k: number): Array<[number, number] | null> {
  const sum = Array.from({ length: k }, () => [0, 0, 0]);
  labels.forEach((l, i) => { sum[l][0] += pl.xy[i][0]; sum[l][1] += pl.xy[i][1]; sum[l][2]++; });
  return sum.map((s) => (s[2] > 0 ? [s[0] / s[2], s[1] / s[2]] : null));
}

/**
 * Chmura: kolor gracza = skupisko z `labels`; `mark` — podział z próby: gracze, których skupisko się różni od `labels`,
 * dostają obwódkę (`highlight`); środki skupisk z `labels` jako kwadraty `accent`.
 */
export function cloudActors(pl: Players, labels: readonly number[], k: number, o: { geom?: CloudGeom; mark?: readonly number[]; centers?: boolean } = {}): ActorSpec[] {
  const g = o.geom ?? CLOUD, n = pl.xy.length, size = n > 1000 ? 0.07 : 0.1;
  const at = (i: number): Vec3 => z(g.cx + pl.xy[i][0] * g.half, g.cy + pl.xy[i][1] * g.half, 0.05);
  const halo: BlockItem[] = [];
  if (o.mark) for (let i = 0; i < n; i++) if (o.mark[i] !== labels[i]) halo.push({ key: `h${i}`, pos: [at(i)[0], at(i)[1], 0.02], size: size * 2.3, color: 'highlight', opacity: 0.9 });
  const centers = o.centers === false ? [] : projectedCenters(pl, labels, k);
  return [
    { kind: 'plane', id: 'chmura-tlo', center: z(g.cx, g.cy, -0.1), size: [g.half * 2 + 0.2, g.half * 2 + 0.2], normal: 'z', color: 'floor', opacity: 0.6, outline: true },
    { kind: 'blocks', id: 'chmura-halo', shape: 'sphere', items: halo },
    { kind: 'blocks', id: 'chmura', shape: 'sphere', items: Array.from({ length: n }, (_, i): BlockItem => ({ key: `g${i}`, pos: at(i), size, color: clusterColor(labels[i]), opacity: 0.85 })) },
    { kind: 'blocks', id: 'chmura-srodki', shape: 'box', items: centers.flatMap((c, i): BlockItem[] => (c ? [{ key: `c${i}`, pos: z(g.cx + c[0] * g.half, g.cy + c[1] * g.half, 0.2), size: [0.32, 0.32, 0.1], color: 'accent' }] : [])) },
    { kind: 'labels', id: 'chmura-opis', items: [label('t', z(g.cx, g.cy + g.half + 0.3), 'gracze, rzut na dwie główne składowe')] },
  ];
}

// ───────────────────────────── histogram indeksów ─────────────────────────────

export interface HistGeom { ax: number; x0: number; x1: number; base: number; top: number }
export const HIST_STEPS: HistGeom = { ax: 1.3, x0: 1.5, x1: 5.9, base: -4.4, top: 3.9 };
export const HIST_SAND: HistGeom = { ax: 1.3, x0: 1.5, x1: 5.9, base: 1.1, top: 4.7 };

const TOPS = [5, 10, 15, 20, 30, 40, 50, 60, 80, 100, 120, 160, 200, 250, 300, 400, 500, 800, 1000];
/** Wysokość osi pionowej: pierwsza okrągła wartość nie mniejsza niż najwyższy stos klocków. */
export function stackTop(ari: readonly number[]): number {
  const c = new Array<number>(BINS).fill(0);
  for (const v of ari) c[ariBin(v)]++;
  const m = Math.max(...c, 1);
  return TOPS.find((t) => t >= m) ?? m;
}

export function ariActors(ari: readonly number[], shown: number, yTop: number, g: HistGeom = HIST_STEPS): ActorSpec[] {
  const bw = (g.x1 - g.x0) / BINS, unit = (g.top - g.base) / yTop;
  const xOf = (v: number): number => g.x0 + Math.min(1, Math.max(0, v)) * (g.x1 - g.x0);
  const level = new Array<number>(BINS).fill(0);
  const items: BlockItem[] = [];
  const upTo = Math.min(shown, ari.length);
  for (let d = 0; d < upTo; d++) {
    const b = ariBin(ari[d]);
    items.push({ key: `d${d}`, pos: z(g.x0 + (b + 0.5) * bw, g.base + (level[b] + 0.5) * unit, 0), size: [bw * 0.88, unit * 0.86, 0.2], color: 'blue', info: `próba ${fmtInt(d + 1)}: ${ari2(ari[d])}` });
    level[b]++;
  }
  const mean = upTo > 0 ? ari.slice(0, upTo).reduce((a, v) => a + v, 0) / upTo : null;
  return [
    { kind: 'axis', id: 'ari-os-y', from: z(g.ax, g.base), to: z(g.ax, g.top), ticks: axisTicks([0, yTop], 3, fmtInt), tickDir: [-1, 0, 0], title: 'liczba prób' },
    { kind: 'axis', id: 'ari-os-x', from: z(g.x0, g.base), to: z(g.x1, g.base), ticks: axisTicks([0, 1], 2, ari2), title: 'skorygowany indeks Randa' },
    { kind: 'blocks', id: 'ari-klocki', shape: 'box', items },
    { kind: 'lines', id: 'ari-progi', series: [FALLS, STABLE].map((v) => ({ key: `p${v}`, points: [z(xOf(v), g.base, -0.05), z(xOf(v), g.top, -0.05)], color: 'muted' as Color, width: 1.5, dashed: true })) },
    { kind: 'labels', id: 'ari-opisy', items: [FALLS, STABLE].map((v) => label(`p${v}`, z(xOf(v), g.top + 0.25), fmtFixed(v, v === STABLE ? 2 : 1))) },
    { kind: 'lines', id: 'ari-srednia', series: mean === null ? [] : [{ key: 'm', points: [z(xOf(mean), g.base, 0.25), z(xOf(mean), g.top, 0.25)], color: 'orange', width: 3 }] },
  ];
}

// ───────────────────────────── histogram jednej cechy z granicami ─────────────────────────────

const F = { x0: -6.0, x1: -1.2, base: -4.5, top: -1.5, max: 80, bins: 16 };
const featureBins = new WeakMap<object, number[]>();
function featureCounts(pl: Players): number[] {
  let c = featureBins.get(pl.rows);
  if (!c) {
    c = new Array<number>(F.bins).fill(0);
    for (const r of pl.rows) c[Math.min(F.bins - 1, Math.floor((r[AXIS] / F.max) * F.bins))]++;
    featureBins.set(pl.rows, c);
  }
  return c;
}
const xMin = (m: number): number => F.x0 + (Math.min(F.max, Math.max(0, m)) / F.max) * (F.x1 - F.x0);

/** Histogram długości sesji; granice podziału pełnego (`accent`) i granice z `shown` pierwszych prób bootstrapowych (pomarańczowe, przerywane). */
export function featureActors(pl: Players, boot: Boot, shown: number): ActorSpec[] {
  const counts = featureCounts(pl), top = Math.max(...counts, 1), bw = (F.x1 - F.x0) / F.bins;
  const bars: BlockItem[] = counts.map((c, i) => {
    const h = Math.max(0.001, ((F.top - F.base) * c) / top);
    return { key: `f${i}`, pos: z(F.x0 + (i + 0.5) * bw, F.base + h / 2, 0), size: [bw * 0.92, h, 0.2], color: 'blueSoft' };
  });
  const series: LineSeries[] = [];
  for (let d = 0; d < Math.min(shown, boot.draws.length); d++) boot.draws[d].cuts.forEach((c, i) => series.push({ key: `b${d}-${i}`, points: [z(xMin(c), F.base, 0.1), z(xMin(c), F.top, 0.1)], color: 'orange' as Color, width: 1.5, opacity: 0.4, dashed: true }));
  return [
    { kind: 'axis', id: 'cecha-os-x', from: z(F.x0, F.base), to: z(F.x1, F.base), ticks: axisTicks([0, F.max], 4, fmtInt), title: 'długość sesji [min]' },
    { kind: 'blocks', id: 'cecha-slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'cecha-ref', series: boot.refCuts.map((c, i) => ({ key: `r${i}`, points: [z(xMin(c), F.base, 0.3), z(xMin(c), F.top, 0.3)], color: 'accent' as Color, width: 3 })) },
    { kind: 'lines', id: 'cecha-proby', series },
    { kind: 'labels', id: 'cecha-opis', items: [label('t', z((F.x0 + F.x1) / 2, F.top + 0.35), 'jedna cecha: długość sesji')] },
  ];
}

export interface StabilityOpts {
  players: Players; boot: Boot; shown: number; yTop?: number;
  /** Obwódka graczy, którzy w pierwszej próbie zmienili skupisko. */
  mark?: boolean;
  /** Histogram jednej cechy z granicami (liczba pokazanych prób). */
  feature?: number | null;
  caption: string;
  geom?: { cloud: CloudGeom; hist: HistGeom };
}

/** Chmura + histogram indeksów (+ opcjonalnie histogram cechy). */
export function stabilityScene(o: StabilityOpts): SceneSpec {
  const yTop = o.yTop ?? stackTop(o.boot.draws.map((d) => d.ari));
  const actors: ActorSpec[] = [
    ...cloudActors(o.players, o.boot.ref.labels, o.boot.ref.k, { geom: o.geom?.cloud, mark: o.mark ? o.boot.firstLabels : undefined }),
    ...ariActors(o.boot.draws.map((d) => d.ari), o.shown, yTop, o.geom?.hist),
  ];
  if (o.feature !== undefined && o.feature !== null) actors.push(...featureActors(o.players, o.boot, o.feature));
  return { camera: CAM, actors, caption: o.caption };
}

// ───────────────────────────── słupki: segment i reszta w okresach ─────────────────────────────

export interface PeriodGeom { ax: number; base: number; top: number; domain: number }
export const PERIOD_STEPS: PeriodGeom = { ax: -4.9, base: -4.4, top: 3.8, domain: 7 };
export interface PeriodPanel {
  id: string; cx: number; title: string;
  values: readonly [number | null, number | null];
  grow?: number; ratio?: number | null; names?: readonly [string, string];
}

export function periodActors(g: PeriodGeom, panels: readonly PeriodPanel[]): ActorSpec[] {
  const unit = (g.top - g.base) / g.domain, bars: BlockItem[] = [], labels: LabelItem[] = [];
  for (const p of panels) {
    const grow = p.grow ?? 1, shown = grow >= 1, names = p.names ?? ['segment', 'reszta'];
    labels.push(label(`${p.id}-t`, z(p.cx, g.top + 1.7), p.title, 'title', { keepLit: true }));
    if (p.ratio !== undefined) labels.push(label(`${p.id}-q`, z(p.cx, g.top + 1.0), p.ratio === null ? 'brak graczy w segmencie' : `iloraz ${fmtFixed(p.ratio, 2)}`, 'value', { opacity: shown ? 1 : 0 }));
    [0, 1].forEach((j) => {
      const x = p.cx + (j === 0 ? -0.9 : 0.9), v = p.values[j], h = v === null ? 0 : Math.max(0.001, v * unit * grow);
      bars.push({ key: `${p.id}-${j}`, pos: z(x, g.base + h / 2, 0), size: [1.2, Math.max(h, 0.001), 0.2], color: j === 0 ? 'orange' : 'blue', opacity: v === null ? 0 : 1 });
      labels.push(label(`${p.id}-n${j}`, z(x, g.base - 0.4), names[j]));
      labels.push(label(`${p.id}-v${j}`, z(x, g.base + h + 0.3), v === null ? 'brak' : fmtFixed(v, 2), 'value', { opacity: shown || v === null ? 1 : 0 }));
    });
  }
  return [
    { kind: 'axis', id: 'okres-os', from: z(g.ax, g.base), to: z(g.ax, g.top), ticks: axisTicks([0, g.domain], 4, fmtInt), tickDir: [-1, 0, 0], title: 'sesje na gracza' },
    { kind: 'blocks', id: 'okres-slupki', shape: 'box', items: bars },
    { kind: 'labels', id: 'okres-opisy', items: labels },
  ];
}

// ───────────────────────────── ręczne podziały i pary ─────────────────────────────

const PLAYER_Y = { full: 3.9, sample: 2.4 };
/** Dwa podziały tych samych graczy w dwóch rzędach (numery skupisk = kolory); opcjonalnie siatka wszystkich par (zgodna = niebieska, niezgodna = jasnopomarańczowa). */
export function partitionScene(full: readonly number[], sample: readonly number[], o: { pairs: boolean; caption: string }): SceneSpec {
  const n = full.length, cx = -3.7, step = Math.min(0.9, 4.6 / n);
  const px = (i: number): number => cx + (i - (n - 1) / 2) * step;
  const dots: BlockItem[] = [], labels: LabelItem[] = [
    label('t1', z(cx, PLAYER_Y.full + 0.75), 'podział pełny'), label('t2', z(cx, PLAYER_Y.sample + 0.75), 'podział z próby'),
  ];
  [full, sample].forEach((part, r) => part.forEach((c, i) => {
    dots.push({ key: `${r}-${i}`, pos: z(px(i), r === 0 ? PLAYER_Y.full : PLAYER_Y.sample, 0), size: 0.6, color: clusterColor(c - 1) });
    if (r === 1) labels.push(label(`n${i}`, z(px(i), PLAYER_Y.sample - 0.65), fmtInt(i + 1)));
  }));
  labels.push(label('tn', z(cx, PLAYER_Y.sample - 1.25), 'numer gracza'));
  const cells: BlockItem[] = [], pl: LabelItem[] = [];
  if (o.pairs) {
    pairStatuses(full, sample).forEach((p, q) => {
      const x = 1.9 + (q % 5) * 0.95, y = 3.6 - Math.floor(q / 5);
      cells.push({ key: `p${q}`, pos: z(x, y, 0), size: [0.82, 0.62, 0.2], color: p.agree ? 'blue' : 'orangeSoft' });
      pl.push(label(`p${q}`, z(x, y, 0.3), `${p.i + 1}–${p.j + 1}`, 'muted', { keepLit: true }));
    });
    pl.push(label('pt', z(4.05, 4.6), 'wszystkie pary graczy'));
  }
  return { camera: CAM, actors: [
    { kind: 'blocks', id: 'reka-gracze', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'reka-opisy', items: labels },
    { kind: 'blocks', id: 'reka-pary', shape: 'box', items: cells },
    { kind: 'labels', id: 'reka-pary-opisy', items: pl },
  ], caption: o.caption };
}

// ───────────────────────────── przeszukiwanie podziałów (pułapka 2) ─────────────────────────────

/** Słupki różnic przychodu (segment − reszta) w tygodniu 1 dla każdego podziału; obok najlepszy podział w tygodniu 1 i 2. */
export function splitScene(splits: readonly Split[], best: number, caption: string): SceneSpec {
  const ax = -5.0, x0 = -4.5, x1 = 2.2, y0 = -4.0, y1 = 3.8, mid = (y0 + y1) / 2;
  const top = Math.max(2, ...splits.map((s) => Math.abs(s.d1)), ...splits.map((s) => Math.abs(s.d2)));
  const dom = Math.ceil(top * 1.3);
  const unit = (y1 - y0) / (2 * dom), cnt = Math.max(splits.length, 1);
  const bw = Math.min(0.4, ((x1 - x0) / cnt) * 0.8);
  const items: BlockItem[] = splits.map((s, i) => {
    const h = Math.max(0.001, Math.abs(s.d1) * unit);
    return { key: `s${i}`, pos: z(x0 + (i + 0.5) * ((x1 - x0) / cnt), mid + (s.d1 >= 0 ? h / 2 : -h / 2), 0), size: [bw, h, 0.2], color: i === best ? 'orange' : 'blue', info: `podział ${i + 1}: ${fmtFixed(s.d1, 2)} zł` };
  });
  const pair: BlockItem[] = [], labels: LabelItem[] = [label('t1', z((x0 + x1) / 2, y1 + 0.5), 'każdy podział, tydzień 1')];
  if (best >= 0) {
    [['t1', splits[best].d1, 3.6, 'orange'], ['t2', splits[best].d2, 5.7, 'neutral']].forEach(([k, v, x, c]) => {
      const h = Math.max(0.001, Math.abs(v as number) * unit);
      pair.push({ key: k as string, pos: z(x as number, mid + ((v as number) >= 0 ? h / 2 : -h / 2), 0), size: [1.0, h, 0.2], color: c as Color });
      labels.push(label(`v${k}`, z(x as number, mid + ((v as number) >= 0 ? h + 0.3 : -h - 0.3)), fmtFixed(v as number, 2), 'value'));
      labels.push(label(`n${k}`, z(x as number, y0 - 0.4), k === 't1' ? 'tydzień 1' : 'tydzień 2'));
    });
    labels.push(label('t2', z(4.65, y1 + 0.5), 'najlepszy podział'));
  }
  return { camera: CAM, caption, actors: [
    { kind: 'axis', id: 'podz-os', from: z(ax, y0), to: z(ax, y1), ticks: axisTicks([-dom, dom], 4, (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'różnica [zł]' },
    { kind: 'lines', id: 'podz-zero', series: [{ key: 'z', points: [z(ax, mid, -0.05), z(6.2, mid, -0.05)], color: 'muted', width: 1.5, dashed: true }] },
    { kind: 'blocks', id: 'podz-slupki', shape: 'box', items },
    { kind: 'blocks', id: 'podz-para', shape: 'box', items: pair },
    { kind: 'labels', id: 'podz-opisy', items: labels },
  ] };
}
