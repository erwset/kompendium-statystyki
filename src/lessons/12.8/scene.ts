/** Lekcja 12.8 — sceny: przelot (grzebień klatek + trzy średnie), minuta Areny (wykres + histogram), warstwy sprzętu. */
import { lerp } from '../../engine/anim';
import { NO_VALUE, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, TableOverlay, Vec3 } from '../../engine/types';
import { CLASS_FPS, type Layers, type Methods, type Series, zoneName } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 15.2 };
export const fps1 = (v: number): string => `${fmtFixed(v, 1)} FPS`;
const CLASS_NAMES = ['słaby', 'średni', 'mocny'];

// ───────────── przelot ─────────────

const TX0 = -5.5, TX1 = 6.5, BAND_Y = 3.15, COMB_Y = 3.5, COMB_H = 0.6, COMB_MAX = 2.2;
const BX0 = -3.4, BW = 8, ROWS = [0.7, -0.4, -1.5];
export type Method = 'odcinki' | 'czas' | 'chwilowe';
export const METHOD_TAG: Record<Method, string> = { odcinki: 'srednia-odcinkow', czas: 'srednia-dobra', chwilowe: 'srednia-chwilowych' };
export const METHOD_NAME: Record<Method, string> = { odcinki: 'średnia odcinków', czas: 'klatki / czas', chwilowe: 'średnia chwilowych FPS' };
const METHOD_COLOR = { odcinki: 'muted', czas: 'accent', chwilowe: 'orange' } as const;

export interface FlightOpts {
  /** Które średnie są już na scenie (0…3: odcinków, klatki/czas, chwilowych). */
  bars: number;
  /** Postęp ostatniego słupka 0…1 (animacja). */
  barGrow?: number;
  /** Grzebień: 0 = równe kreski, 1 = wysokość ∝ chwilowy FPS. */
  comb: number;
  table?: TableOverlay | null;
  emphasize?: string[];
  caption: string;
  cam?: CameraSpec;
}

/** Co która klatka trafia do grzebienia (najwyżej ok. 400 kresek). */
export const combEvery = (n: number): number => Math.max(100, Math.ceil(n / 400));

/** Kreski grzebienia (położenie, czas klatki, opis) — liczone raz na serię. */
const combCache = new WeakMap<Series, { i: number; x: number; ms: number; info: string }[] & { minMs?: number }>();
function combOf(s: Series, xOf: (sec: number) => number): { i: number; x: number; ms: number; info: string }[] & { minMs?: number } {
  let c = combCache.get(s);
  if (!c) {
    const every = combEvery(s.ms.length), out: { i: number; x: number; ms: number; info: string }[] & { minMs?: number } = [];
    let clock = 0, minMs = Infinity;
    for (let i = 0; i < s.ms.length; i++) {
      if (i % every === 0) out.push({ i, x: xOf(clock / 1000), ms: s.ms[i], info: `klatka ${fmtInt(i + 1)}: ${fmtFixed(s.ms[i], 1)} ms` });
      clock += s.ms[i];
      minMs = Math.min(minMs, s.ms[i]);
    }
    out.minMs = minMs;
    combCache.set(s, (c = out));
  }
  return c;
}

export function flightScene(s: Series, m: Methods, o: FlightOpts): SceneSpec {
  const total = s.seconds.reduce((a, b) => a + b, 0);
  const xOf = (sec: number): number => TX0 + (sec / total) * (TX1 - TX0);
  const comb = combOf(s, xOf);
  const fpsMax = Math.max(100, Math.ceil(Math.max(m.instant, m.overall, m.segMean, 1000 / comb.minMs!) / 25) * 25);
  const color = o.comb > 0.5 ? 'orange' : 'blue';
  const ticks: BlockItem[] = comb.map((c) => {
    const h = lerp(COMB_H, (1000 / c.ms / fpsMax) * COMB_MAX, o.comb);
    return { key: c.i, pos: [c.x, COMB_Y + h / 2, 0], size: [0.035, h, 0.01], color, tags: ['klatki'], info: c.info };
  });
  const band: ActorSpec[] = [];
  const bandLabels: LabelItem[] = [];
  let start = 0;
  s.zones.forEach((z, k) => {
    const a = xOf(start), b = xOf(start + s.seconds[k]);
    start += s.seconds[k];
    if (b - a < 1e-6) return;
    band.push({ kind: 'plane', id: `odcinek-${k}`, center: [(a + b) / 2, BAND_Y, -0.05], size: [b - a, 0.5], normal: 'z', color: k % 2 === 0 ? 'blueSoft' : 'floor', opacity: 0.8, outline: true, tags: [`odcinek-${k}`] });
    const full = `${zoneName(z)} · ${fmtInt(s.seconds[k])} s`;
    const text = (full.length * 7 + 10) / 45 < b - a ? full : (zoneName(z).length * 7 + 10) / 45 < b - a ? zoneName(z) : '';
    if (text) bandLabels.push({ key: `z${k}`, pos: [(a + b) / 2, BAND_Y, 0.05], text, keepLit: true });
  });
  const vals = [m.segMean, m.overall, m.instant];
  const keys: Method[] = ['odcinki', 'czas', 'chwilowe'];
  const bars: BlockItem[] = [];
  const barLabels: LabelItem[] = [];
  keys.forEach((k, i) => {
    if (i >= o.bars) return;
    const g = i === o.bars - 1 ? (o.barGrow ?? 1) : 1;
    const len = Math.max(0.001, (vals[i] / fpsMax) * BW * g);
    bars.push({ key: k, pos: [BX0 + len / 2, ROWS[i], 0], size: [len, 0.5, 0.1], color: METHOD_COLOR[k], tags: [METHOD_TAG[k]], info: `${METHOD_NAME[k]}: ${fps1(vals[i])}` });
    barLabels.push({ key: `n-${k}`, pos: [BX0 - 0.15, ROWS[i], 0.1], text: METHOD_NAME[k], anchor: 'right', tags: [METHOD_TAG[k]], opacity: g });
    barLabels.push({ key: `v-${k}`, pos: [BX0 + len + 0.1, ROWS[i], 0.1], text: fps1(vals[i]), style: 'value', anchor: 'left', color: k === 'chwilowe' ? 'orange' : k === 'czas' ? 'accent' : 'muted', tags: [METHOD_TAG[k]], opacity: g });
  });
  const actors: ActorSpec[] = [
    ...band,
    { kind: 'axis', id: 'os-czasu', from: [TX0, BAND_Y - 0.3, 0], to: [TX1, BAND_Y - 0.3, 0], ticks: axisTicks([0, total], 4, fmtInt), title: 'czas przelotu [s]' },
    { kind: 'blocks', id: 'grzebien', shape: 'box', items: ticks },
    { kind: 'labels', id: 'odcinki-podpisy', items: bandLabels },
    { kind: 'blocks', id: 'srednie', shape: 'box', items: bars },
    { kind: 'labels', id: 'srednie-podpisy', items: barLabels },
  ];
  const overlays: OverlaySpec[] = o.table ? [{ ...o.table, placement: 'bottom' }] : [];
  return { camera: o.cam ?? CAM, actors, overlays, emphasize: o.emphasize, caption: o.caption };
}

/** Tabela odcinków; FPS całości pojawia się, gdy lekcja go policzy. */
export function segmentTable(m: Methods, showOverall: boolean, title = 'Odcinki przelotu'): TableOverlay {
  return {
    kind: 'table', id: 'odcinki', title, columns: ['czas [s]', 'klatki', 'FPS odcinka'],
    rows: [
      ...m.rows.map((r, k) => ({ header: zoneName(r.zone), cells: [{ text: fmtInt(r.seconds) }, { text: fmtInt(r.frames), tag: 'klatki' }, { text: fmtFixed(r.fps, 1), tag: `odcinek-${k}` }] })),
      { header: 'razem', cells: [{ text: fmtInt(m.rows.reduce((a, r) => a + r.seconds, 0)) }, { text: fmtInt(m.frames), tag: 'klatki' }, { text: showOverall ? fmtFixed(m.overall, 1) : NO_VALUE, tag: 'srednia-dobra', strong: showOverall }] },
    ],
  };
}

// ───────────── minuta Areny ─────────────

const AX0 = -6, AX1 = 1.6, Y0 = -1.8, Y1 = 5.6, HX0 = 2.4, HW = 4, BIN = 5;

export interface ArenaOpts {
  threshold: number;
  showThreshold: boolean;
  median: number;
  worstMs: number;
  table?: TableOverlay | null;
  caption: string;
  cam?: CameraSpec;
  emphasize?: string[];
}

/** Indeksy punktów linii: co któryś punkt + wszystkie klatki ponad progiem; za dużo → najdłuższa klatka z każdej paczki. */
export function thinIndices(ms: ArrayLike<number>, thr: number, limit = 1900): number[] {
  const n = ms.length, step = Math.max(1, Math.ceil(n / 1500));
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (i % step === 0 || ms[i] > thr || i === n - 1) idx.push(i);
  if (idx.length <= limit) return idx;
  const pack = Math.ceil(n / (limit - 1)), out: number[] = [];
  for (let a = 0; a < n; a += pack) {
    let best = a;
    for (let i = a; i < Math.min(n, a + pack); i++) if (ms[i] > ms[best]) best = i;
    out.push(best);
  }
  return out;
}

export function arenaScene(ms: ArrayLike<number>, o: ArenaOpts): SceneSpec {
  const n = ms.length;
  let maxMs = 0;
  for (let i = 0; i < n; i++) maxMs = Math.max(maxMs, ms[i]);
  const yMax = Math.max(150, Math.ceil(maxMs / 50) * 50);
  const yOf = (v: number): number => Y0 + (Math.min(v, yMax) / yMax) * (Y1 - Y0);
  const xOf = (i: number): number => AX0 + (i / Math.max(1, n - 1)) * (AX1 - AX0);
  const pts: Vec3[] = thinIndices(ms, o.threshold).map((i) => [xOf(i), yOf(ms[i]), 0]);
  const spikes: BlockItem[] = [];
  for (let i = 0; i < n; i++) if (ms[i] > o.threshold) spikes.push({ key: i, pos: [xOf(i), yOf(ms[i]), 0.05], size: 0.13, color: 'orange', tags: ['przyciecia'], info: `klatka ${fmtInt(i + 1)}: ${fmtFixed(ms[i], 1)} ms` });
  const bins = new Array<number>(Math.ceil(yMax / BIN)).fill(0);
  for (let i = 0; i < n; i++) bins[Math.min(bins.length - 1, Math.floor(ms[i] / BIN))]++;
  const top = Math.max(...bins), unit = (Y1 - Y0) / yMax;
  const hist: BlockItem[] = [];
  bins.forEach((c, b) => {
    if (c === 0) return;
    const len = Math.max(0.06, (c / top) * HW);
    hist.push({ key: b, pos: [HX0 + len / 2, yOf((b + 0.5) * BIN), 0], size: [len, BIN * unit * 0.9, 0.05], color: b * BIN >= o.threshold ? 'orange' : 'blue', tags: ['histogram'], info: `${fmtInt(b * BIN)}–${fmtInt((b + 1) * BIN)} ms: ${fmtInt(c)} klatek` });
  });
  const series: LineSeries[] = [
    { key: 'mediana', points: [[HX0, yOf(o.median), 0.1], [HX0 + HW, yOf(o.median), 0.1]], color: 'ink', width: 2, dashed: true, tags: ['mediana'] },
    { key: 'najgorsze', points: [[HX0, yOf(o.worstMs), 0.1], [HX0 + HW, yOf(o.worstMs), 0.1]], color: 'orange', width: 3, tags: ['najgorsze'] },
  ];
  const labels: LabelItem[] = [
    { key: 'h', pos: [HX0 + HW / 2, Y1 + 0.42, 0], text: 'histogram czasu klatki', style: 'title', anchor: 'bottom', keepLit: true },
    { key: 'med', pos: [HX0 + HW + 0.3, yOf(o.median) - 0.25, 0.1], text: `mediana ${fmtFixed(o.median, 1)} ms`, anchor: 'right', tags: ['mediana'] },
    { key: 'najg', pos: [HX0 + HW + 0.3, yOf(o.worstMs) + 0.25, 0.1], text: `1% najgorszych ${fmtFixed(o.worstMs, 1)} ms`, anchor: 'right', color: 'orange', tags: ['najgorsze'] },
  ];
  if (o.showThreshold) {
    series.push({ key: 'prog', points: [[AX0, yOf(o.threshold), 0.08], [AX1, yOf(o.threshold), 0.08]], color: 'accent', width: 2, dashed: true, tags: ['prog'] });
    labels.push({ key: 'prog', pos: [AX1, yOf(o.threshold) + 0.25, 0.1], text: `próg ${fmtInt(o.threshold)} ms`, anchor: 'right', color: 'accent', tags: ['prog'] });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-ms', from: [AX0, Y0, 0], to: [AX0, Y1, 0], ticks: axisTicks([0, yMax], 5, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-klatki', from: [AX0, Y0, 0], to: [AX1, Y0, 0], ticks: axisTicks([0, Math.max(1, n - 1)], 3, fmtInt), title: 'numer klatki' },
    { kind: 'lines', id: 'przebieg', series: [{ key: 'ms', points: pts, color: 'blue', width: 1.5, tags: ['klatki'] }] },
    { kind: 'blocks', id: 'szpilki', shape: 'sphere', items: spikes },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: hist },
    { kind: 'lines', id: 'znaczniki', series },
    { kind: 'labels', id: 'arena-podpisy', items: labels },
  ];
  return { camera: o.cam ?? CAM, actors, overlays: o.table ? [{ ...o.table, placement: 'bottom' }] : [], emphasize: o.emphasize, caption: o.caption };
}

// ───────────── warstwy ─────────────

const SX0 = -5.6, SW = 5, FX0 = 0.9, FX1 = 6.6, ROW0 = 3.8, ROW_DY = 1.5, OFF = 0.3, TOTAL_Y = -0.7, FAXIS_Y = -1.8;

export function layersScene(L: Layers, o: { caption: string; cam?: CameraSpec; emphasize?: string[] }): SceneSpec {
  const fMax = Math.max(70, Math.ceil((Math.max(...L.fpsAfter, ...L.fpsBefore) + 1) / 10) * 10);
  const fx = (f: number): number => FX0 + ((f - 30) / (fMax - 30)) * (FX1 - FX0);
  const shares: BlockItem[] = [], marks: BlockItem[] = [], labels: LabelItem[] = [];
  labels.push(
    { key: 'h1', pos: [SX0 + SW / 2 - 0.4, ROW0 + 1.0, 0], text: 'udział czasu gry', style: 'title', keepLit: true },
    { key: 'h2', pos: [(FX0 + FX1) / 2, ROW0 + 1.0, 0], text: 'FPS w Arenie', style: 'title', keepLit: true },
  );
  for (let k = 0; k < 3; k++) {
    const y = ROW0 - k * ROW_DY;
    labels.push({ key: `kl${k}`, pos: [SX0 - 0.15, y, 0], text: CLASS_NAMES[k], anchor: 'right', keepLit: true });
    ([['przed', L.before[k], L.fpsBefore[k], y + OFF, 'blue'], ['po', L.after[k], L.fpsAfter[k], y - OFF, 'orange']] as const).forEach(([when, sh, f, yy, color]) => {
      const len = Math.max(0.001, sh * SW);
      shares.push({ key: `${when}${k}`, pos: [SX0 + len / 2, yy, 0], size: [len, 0.42, 0.05], color, tags: [when], info: `${CLASS_NAMES[k]}, ${when}: ${fmtPct(sh)} czasu gry` });
      labels.push({ key: `u-${when}${k}`, pos: [SX0 + len + 0.1, yy, 0.1], text: fmtPct(sh), style: 'muted', anchor: 'left', tags: [when] });
      marks.push({ key: `${when}${k}`, pos: [fx(f), yy, 0.05], size: 0.3, color, tags: [when], info: `${CLASS_NAMES[k]}, ${when}: ${fps1(f)}` });
      labels.push({ key: `f-${when}${k}`, pos: [when === 'przed' ? fx(f) - 0.25 : fx(f) + 0.25, yy, 0.1], text: fmtFixed(f, 1), style: 'value', anchor: when === 'przed' ? 'right' : 'left', color, tags: [when] });
    });
  }
  const totals: BlockItem[] = ([['przed', L.mBefore, TOTAL_Y + 0.35, 'blue'], ['po', L.mAfter, TOTAL_Y - 0.35, 'orange']] as const).map(([when, m, y, color]) => {
    const len = Math.max(0.001, fx(m) - FX0);
    labels.push({ key: `m-${when}`, pos: [fx(m) + 0.1, y, 0.1], text: `${fmtFixed(m, 2)} FPS`, anchor: 'left', color, tags: [when, 'calosc'] });
    return { key: `m-${when}`, pos: [FX0 + len / 2, y, 0], size: [len, 0.5, 0.05], color, tags: [when, 'calosc'], info: `średni FPS całości, ${when}: ${fmtFixed(m, 2)}` };
  });
  labels.push({ key: 'cal', pos: [FX0 - 0.15, TOTAL_Y, 0], text: 'cała Arena', anchor: 'right', keepLit: true, tags: ['calosc'] });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-fps', from: [FX0, FAXIS_Y, 0], to: [FX1, FAXIS_Y, 0], ticks: axisTicks([30, fMax], 5, fmtInt), title: 'FPS', grid: { dir: [0, 1, 0], length: ROW0 + 0.6 - FAXIS_Y } },
    { kind: 'blocks', id: 'udzialy', shape: 'box', items: shares },
    { kind: 'blocks', id: 'fps-klas', shape: 'sphere', items: marks },
    { kind: 'blocks', id: 'calosc', shape: 'box', items: totals },
    { kind: 'labels', id: 'warstwy-podpisy', items: labels },
  ];
  return { camera: o.cam ?? CAM, actors, emphasize: o.emphasize, caption: o.caption };
}

export const LAYERS_CAPTION = `Niebieskie = przed buildem, pomarańczowe = po. Lewa część: udział czasu gry klasy; prawa: FPS klasy (${CLASS_FPS.map((f) => fmtFixed(f, 1)).join(' / ')} przed) i średni FPS całej Areny.`;

// ───────────── pułapka 2: średni FPS i „1% najgorszych” wobec szansy przycięcia ─────────────

export const TRAP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 11, viewWidth: 17 };

export function lowChart(grid: readonly { chance: number; fps: number; low: number }[], current: number): SceneSpec {
  const X0 = -6, X1 = 5, Ya = -3.5, Yb = 4, cMax = grid[grid.length - 1].chance, fMax = 60;
  const x = (c: number): number => X0 + (c / cMax) * (X1 - X0), y = (f: number): number => Ya + (Math.min(f, fMax) / fMax) * (Yb - Ya);
  const last = grid[grid.length - 1];
  const cur = grid.reduce((b, g) => (Math.abs(g.chance - current) < Math.abs(b.chance - current) ? g : b), grid[0]);
  return {
    camera: TRAP_CAM,
    actors: [
      { kind: 'axis', id: 'os-fps', from: [X0, Ya, 0], to: [X0, Yb, 0], ticks: axisTicks([0, fMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'FPS' },
      { kind: 'axis', id: 'os-szansy', from: [X0, Ya, 0], to: [X1, Ya, 0], ticks: axisTicks([0, cMax * 100], 5, (v) => `${fmtInt(v)}%`), title: 'szansa przycięcia na klatkę' },
      { kind: 'lines', id: 'krzywe', series: [
        { key: 'fps', points: grid.map((g) => [x(g.chance), y(g.fps), 0]), color: 'accent', width: 3, tags: ['sredni-fps'] },
        { key: 'low', points: grid.map((g) => [x(g.chance), y(g.low), 0]), color: 'orange', width: 3, tags: ['najgorsze'] },
        { key: 'teraz', points: [[x(cur.chance), Ya, 0.05], [x(cur.chance), Yb, 0.05]], color: 'ink', width: 1.5, dashed: true },
      ] },
      { kind: 'blocks', id: 'punkty', shape: 'sphere', items: [
        { key: 'fps', pos: [x(cur.chance), y(cur.fps), 0.1], size: 0.25, color: 'accent', tags: ['sredni-fps'] },
        { key: 'low', pos: [x(cur.chance), y(cur.low), 0.1], size: 0.25, color: 'orange', tags: ['najgorsze'] },
      ] },
      { kind: 'labels', id: 'krzywe-podpisy', items: [
        { key: 'fps', pos: [X1 + 0.2, y(last.fps), 0.1], text: 'średni FPS', anchor: 'left', color: 'accent', tags: ['sredni-fps'] },
        { key: 'low', pos: [X1 + 0.2, y(last.low), 0.1], text: '1% najgorszych', anchor: 'left', color: 'orange', tags: ['najgorsze'] },
      ] },
    ],
    caption: 'Ta sama minuta Areny przy różnych szansach przycięcia. Przerywana linia: ustawienie suwaka.',
  };
}
