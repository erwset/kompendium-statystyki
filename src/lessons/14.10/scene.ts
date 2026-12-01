/**
 * Lekcja 14.10 — obrazy.
 *  • Siatka meczów (3D): każdy mecz to płytka, na niej dwa rzędy po T słupków (bliższy rząd = drużyna 1). Słupek to gracz:
 *    wysokość = wynik ponad średnią jego meczu (zero = przezroczysty poziom), kolor = ma karabin (pomarańczowy) albo nie (niebieski).
 *  • Płaskie wykresy (pułapki i zadania): słupki z wąsami przedziału i linie prawdy, histogram różnic z powtórzeń.
 * Każdy obraz ma ten sam komplet aktorów (puste, gdy niepotrzebne).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned, krotnie } from '../../engine/format';
import { axisTicks, binCounts } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LiveFormula, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { DIRECT, GRID_COLS, HAND_LEVEL, SPILL, UNIT_OF, playerScore, type Summary, type Unit, type World } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** Pomiar: dwa miejsca. Prawda (stała z ustawień): jedno miejsce. */
export const pts = (x: number): string => fmtSigned(x, 2);
export const tr = (x: number): string => fmtSigned(x, 1);
export const interval = (b: readonly [number, number]): string => `od ${fmtFixed(b[0], 2)} do ${fmtFixed(b[1], 2)}`;
export const jednostek = (n: number): string => fmtCount(n, 'jednostka', 'jednostki', 'jednostek');
export const meczow = (n: number): string => fmtCount(n, 'mecz', 'mecze', 'meczów');
export const graczy = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
export const num1 = (x: number): string => fmtFixed(x, 1);
export const spillText = (x: number): string => (x < 0 ? `(−${num1(-x)})` : num1(x));
export const termOf = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
/** „graczy” albo „graczy z drużyn / meczów / serwerów” — do nazw średnich. */
export const grpText = (unit: Unit): string => (unit === 'player' ? 'graczy' : `graczy z ${UNIT_OF[unit]}`);

export function diffFormula(sum: Summary, unit: Unit): LiveFormula {
  const sh = sum.shown, grp = grpText(unit);
  return { result: termOf('różnica', sh.diff, pts(sh.diff)),
    expr: [termOf(`średnia ${grp} z karabinem`, sh.meanT, fmtFixed(sh.meanT, 2), 'z-karabinem'), '−', termOf(`średnia ${grp} bez karabinu`, sh.meanC, fmtFixed(sh.meanC, 2), 'bez-karabinu')],
    note: 'Średnie z całych grup; różnica pokazuje zysk „z karabinem” względem „bez karabinu”.' };
}
export function schemeFormulas(sum: Summary): LiveFormula[] {
  const sh = sum.shown;
  return [
    { result: termOf('efekt schematu', sh.deff, fmtFixed(sh.deff, 2)), expr: ['(', termOf('błąd grupowy', sh.clusterSe, fmtFixed(sh.clusterSe, 2)), '/', termOf('błąd naiwny', sh.naiveSe, fmtFixed(sh.naiveSe, 2)), ')²'],
      note: `Ile razy naiwny rachunek zaniża wariancję (kwadrat błędu). Sam przedział jest za wąski tyle razy, ile wynosi błąd grupowy / błąd naiwny: tu ${fmtFixed(sh.clusterSe, 2)} / ${fmtFixed(sh.naiveSe, 2)} ≈ ${krotnie(sh.clusterSe / sh.naiveSe)}.` },
    { result: termOf('połowa przedziału grupowego', sh.halfCluster, fmtFixed(sh.halfCluster, 2)), expr: [termOf('mnożnik przedziału', sh.tCluster, fmtFixed(sh.tCluster, 2)), '×', termOf('błąd grupowy', sh.clusterSe, fmtFixed(sh.clusterSe, 2))] },
  ];
}

// ───────────────────────────── siatka meczów ─────────────────────────────

export type BarColor = 'neutral' | 'orange' | 'blue';
const PITCH = 1.4, TILE = 1.2, ROW_Z = 0.3, Y0 = 2.2, HS = 0.05, H_MAX = 2.4, H_MIN = -2.1;
const HAND_X = -2.8, HAND_HS = 0.35;

const EL = (40 * Math.PI) / 180, AZ = (35 * Math.PI) / 180;
const camAt = (cx: number, cz: number, d: number, viewWidth: number): CameraSpec => ({
  mode: 'persp', fov: 40, viewWidth, orbit: true, target: [cx, 1.2, cz],
  position: [cx + d * Math.cos(EL) * Math.sin(AZ), 1.2 + d * Math.sin(EL), cz + d * Math.cos(EL) * Math.cos(AZ)],
});
/** Ok. 5 × 5 meczów z rogu siatki; obracanie i oddalanie włączone. */
export const CAM_CLOSE = camAt(2 * PITCH, 2 * PITCH, 11, 8.5);
/** Ok. 10 × 10 meczów (kroki z jednostkami losowania). */
export const CAM_MID = camAt(4.5 * PITCH, 4.5 * PITCH, 21, 15);
export const CAM_HAND = camAt(HAND_X, 0, 6.5, 4.6);

const barHeight = (dev: number): number => Math.max(H_MIN, Math.min(H_MAX, dev * HS));
/** Gotowe (niezmienne) klocki słupka w każdym z trzech kolorów — klatka animacji tylko wybiera, nic nie alokuje. */
type BarItems = Record<BarColor, BlockItem>;
const bases = new WeakMap<World, BarItems[]>();
function baseOf(w: World): BarItems[] {
  const hit = bases.get(w);
  if (hit) return hit;
  const T = w.cfg.teamSize, per = 2 * T, bp = 1 / Math.max(T, 4), bw = 0.78 * bp, bd = Math.min(0.24, bw * 1.3);
  const out: BarItems[] = new Array(w.rows);
  for (let i = 0; i < w.rows; i++) {
    const m = Math.floor(i / per), j = i % per, team = j < T ? 0 : 1, k = j % T;
    const x = (m % GRID_COLS) * PITCH + (k - (T - 1) / 2) * bp, z = Math.floor(m / GRID_COLS) * PITCH + (team === 0 ? ROW_Z : -ROW_Z), h = barHeight(w.dev[i]);
    const pos: Vec3 = [x, Y0 + h / 2, z], size: Vec3 = [bw, Math.max(0.012, Math.abs(h)), bd];
    const info = `mecz ${m + 1}, drużyna ${team + 1}: ${w.m.treated[i] ? 'ma karabin' : 'bez karabinu'}, ${fmtSigned(w.dev[i], 1)} pkt ponad średnią meczu`;
    const mk = (color: BarColor): BlockItem => ({ key: `g${i}`, pos, size, color, tags: TAGS[color], info });
    out[i] = { neutral: mk('neutral'), orange: mk('orange'), blue: mk('blue') };
  }
  bases.set(w, out);
  return out;
}

/** Kolory słupków i płytek dla danego światła przydziału: `part` = ułamek graczy już przekolorowanych (animacja). */
export const colorsOf = (w: World): ((i: number) => BarColor) => (i) => (w.m.treated[i] ? 'orange' : 'blue');
/** Płytki: przy losowaniu drużyn, meczów i serwerów kolor całej drużyny; przy losowaniu graczy płytka bez koloru. */
export const tilesOf = (w: World): ((m: number, team: 0 | 1) => BarColor) => (m, team) => {
  if (w.cfg.unit === 'player') return 'neutral';
  const r = m * 2 * w.cfg.teamSize + team * w.cfg.teamSize;
  return w.m.treated[r] ? 'orange' : 'blue';
};

/** Buduje pamięć podręczną słupków i płytek świata (wołane w apply, żeby pierwsza klatka animacji nie płaciła za jej budowę). */
export function warm(w: World): void {
  baseOf(w);
  tileGeom(w);
}

export interface TileOpts {
  color: (i: number) => BarColor;
  tile?: (m: number, team: 0 | 1) => BarColor;
  /** Obrys płytek meczów z serwera 1 (przy losowaniu serwerów). */
  outlineServer?: boolean;
  hand?: boolean;
  camera: CameraSpec;
  table?: OverlaySpec | null;
  caption: string;
}

const TILE_SIZE: Vec3 = [TILE, 0.06, TILE / 2 - 0.02];
const TILE_COLOR: Record<BarColor, [Color, number]> = { neutral: ['grid', 0.55], orange: ['orangeSoft', 0.95], blue: ['blueSoft', 0.95] };
const tileGeoms = new WeakMap<World, BarItems[]>();
/** Połówki płytek (drużyna 1 bliżej kamery) w trzech kolorach, indeks 2 × mecz + drużyna. */
function tileGeom(w: World): BarItems[] {
  let g = tileGeoms.get(w);
  if (!g) {
    g = [];
    for (let m = 0; m < w.cfg.matches; m++) for (const team of [0, 1]) {
      const pos: Vec3 = [(m % GRID_COLS) * PITCH, -0.03, Math.floor(m / GRID_COLS) * PITCH + (team === 0 ? 1 : -1) * (TILE / 4)];
      const mk = (c: BarColor): BlockItem => ({ key: `p${m}-${team}`, pos, size: TILE_SIZE, color: TILE_COLOR[c][0], opacity: TILE_COLOR[c][1] });
      g.push({ neutral: mk('neutral'), orange: mk('orange'), blue: mk('blue') });
    }
    tileGeoms.set(w, g);
  }
  return g;
}
const TAGS: Record<BarColor, string[]> = { orange: ['z-karabinem'], blue: ['bez-karabinu'], neutral: ['gracze'] };
export const handScores = (): [number, number] => [playerScore(HAND_LEVEL, DIRECT, 1, SPILL, 0), playerScore(HAND_LEVEL, DIRECT, 0, SPILL, 1)];

function handActors(on: boolean): { blocks: BlockItem[]; labels: LabelItem[] } {
  if (!on) return { blocks: [], labels: [] };
  const [a, b] = handScores(), mid = (a + b) / 2, bp = 0.25, bw = 0.2;
  const blocks: BlockItem[] = [0, 1].map((t) => ({ key: `ht${t}`, pos: [HAND_X, -0.03, (t === 0 ? 1 : -1) * (TILE / 4)] as Vec3, size: [TILE, 0.06, TILE / 2 - 0.02] as Vec3, color: 'grid', opacity: 0.55 }));
  const labels: LabelItem[] = [{ key: 'ht', pos: [HAND_X, 0, 0.95], text: 'mecz ręczny', style: 'muted', anchor: 'top' }];
  [a, b].forEach((score, t) => {
    const h = (score - mid) * HAND_HS, ah = Math.max(0.012, Math.abs(h)), z = t === 0 ? ROW_Z : -ROW_Z;
    for (let k = 0; k < 4; k++) blocks.push({ key: `hb${t}${k}`, pos: [HAND_X + (k - 1.5) * bp, Y0 + h / 2, z], size: [bw, ah, 0.22], color: t === 0 ? 'orange' : 'blue', tags: TAGS[t === 0 ? 'orange' : 'blue'], info: `drużyna ${t + 1} w meczu ręcznym: ${fmtNum(score)} pkt` });
    labels.push({ key: `hl${t}`, pos: [HAND_X, Y0 + (t === 0 ? Math.max(h, 0) + 0.2 : 0.2), z], text: `drużyna ${t + 1}: ${fmtNum(score)}`, style: 'value', color: t === 0 ? 'orange' : 'blue', anchor: 'bottom', tags: TAGS[t === 0 ? 'orange' : 'blue'] });
  });
  return { blocks, labels };
}

export function tileScene(w: World, o: TileOpts): SceneSpec {
  const T = w.cfg.teamSize, per = 2 * T, cols = Math.min(GRID_COLS, w.cfg.matches), rows = Math.ceil(w.cfg.matches / GRID_COLS);
  const base = baseOf(w);
  const bars: BlockItem[] = new Array(w.rows);
  for (let i = 0; i < w.rows; i++) bars[i] = base[i][o.color(i)];
  const tiles: BlockItem[] = [], outline: BlockItem[] = [], geom = tileGeom(w);
  for (let m = 0; m < w.cfg.matches; m++) {
    const x = (m % GRID_COLS) * PITCH, z = Math.floor(m / GRID_COLS) * PITCH;
    for (const team of [0, 1] as const) tiles.push(geom[2 * m + team][o.tile ? o.tile(m, team) : 'neutral']);
    if (o.outlineServer && w.m.server[m * per] === 0) outline.push({ key: `o${m}`, pos: [x, -0.07, z], size: [TILE + 0.16, 0.04, TILE + 0.16], color: 'accent' });
  }
  const hand = handActors(!!o.hand);
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [((cols - 1) * PITCH) / 2, -0.1, ((rows - 1) * PITCH) / 2], size: [cols * PITCH + 2, rows * PITCH + 2], normal: 'y', color: 'floor' },
    { kind: 'plane', id: 'poziom', center: [((cols - 1) * PITCH) / 2, Y0, ((rows - 1) * PITCH) / 2], size: [cols * PITCH, rows * PITCH], normal: 'y', color: 'grid', opacity: 0.16 },
    { kind: 'blocks', id: 'plytki', shape: 'box', items: tiles },
    { kind: 'blocks', id: 'obrys', shape: 'box', items: outline },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'reczny', shape: 'box', items: hand.blocks },
    { kind: 'labels', id: 'podpisy', items: hand.labels },
  ];
  return { camera: o.camera, actors, overlays: o.table ? [o.table] : [], caption: o.caption };
}

// ───────────────────────────── tabela jednostek ─────────────────────────────

export interface TableRow { name: string; s: Summary; truth: number | null; strong?: boolean }
export function unitTable(rows: readonly TableRow[], title: string): OverlaySpec {
  const withTruth = rows.some((r) => r.truth !== null);
  return {
    kind: 'table', id: 'tabela', placement: 'corner', title,
    columns: ['różnica', 'przedział naiwny', 'przedział grupowy', ...(withTruth ? ['prawda całkowita'] : [])],
    rows: rows.map((r) => ({ header: r.name, cells: [
      { text: pts(r.s.shown.diff), strong: r.strong }, { text: interval(r.s.shown.naive) }, { text: interval(r.s.shown.clustered) },
      ...(withTruth ? [{ text: r.truth === null ? '—' : tr(r.truth) }] : []),
    ] })),
  };
}

// ───────────────────────────── płaskie wykresy ─────────────────────────────

export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 18 };
const FY0 = -3.4, FH = 7.6, AX = -5.6;

export interface FlatBar { key: string; label: string; value: number; color: Color; text: string; lo?: number; hi?: number }
export interface FlatTruth { key: string; label: string; value: number }

const truthLabels = (truths: readonly FlatTruth[], yOf: (v: number) => number, x: number): LabelItem[] => {
  const out: LabelItem[] = [];
  for (const t of truths) {
    const same = out.find((l) => l.pos[1] === yOf(t.value));
    if (same) same.text = `${same.text} = ${t.label}`;
    else out.push({ key: t.key, pos: [x, yOf(t.value) + 0.05, 0.2], text: t.label, style: 'value', color: 'accent', anchor: 'right', tags: ['prawda'] });
  }
  return out;
};

/** Słupki z wąsami przedziału i poziome linie prawdy (`accent`). */
export function barChartScene(bars: readonly FlatBar[], truths: readonly FlatTruth[], domain: [number, number], caption: string): SceneSpec {
  const yOf = (v: number): number => FY0 + ((v - domain[0]) / (domain[1] - domain[0])) * FH;
  const slot = 11.4 / Math.max(1, bars.length), xs = bars.map((_, i) => AX + 1 + slot * (i + 0.5)), bw = Math.min(2, slot * 0.5);
  const items: BlockItem[] = bars.map((b, i) => {
    const a = yOf(0), c = yOf(b.value), h = Math.max(0.02, Math.abs(c - a));
    return { key: b.key, pos: [xs[i], (a + c) / 2, 0], size: [bw, h, 0.2], color: b.color, tags: [b.key], info: `${b.label}: ${b.text}` };
  });
  const whiskers = bars.flatMap((b, i) => (b.lo === undefined || b.hi === undefined ? [] : [{ key: `w-${b.key}`, color: 'ink' as Color, width: 2,
    points: [[xs[i] - 0.3, yOf(b.lo), 0.2], [xs[i] + 0.3, yOf(b.lo), 0.2], [xs[i], yOf(b.lo), 0.2], [xs[i], yOf(b.hi), 0.2], [xs[i] - 0.3, yOf(b.hi), 0.2], [xs[i] + 0.3, yOf(b.hi), 0.2]] as Vec3[] }]));
  const labels: LabelItem[] = bars.flatMap((b, i): LabelItem[] => {
    const top = b.value >= 0, tip = yOf(top ? Math.max(b.value, b.hi ?? b.value) : Math.min(b.value, b.lo ?? b.value));
    return [
      { key: `n-${b.key}`, pos: [xs[i], FY0 - 0.2, 0], text: b.label, style: 'normal', anchor: 'top' },
      { key: `v-${b.key}`, pos: [xs[i], tip + (top ? 0.1 : -0.1), 0.2], text: b.text, style: 'value', anchor: top ? 'bottom' : 'top', tags: [b.key] },
    ];
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [AX, FY0, 0], to: [AX, FY0 + FH, 0], ticks: axisTicks(domain, 4, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'różnica [pkt]' },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[AX, yOf(0), 0], [AX + 12, yOf(0), 0]], color: 'muted', width: 1 }] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'wasy', series: whiskers },
    { kind: 'lines', id: 'prawda', series: truths.map((t) => ({ key: t.key, points: [[AX, yOf(t.value), 0.1], [AX + 12, yOf(t.value), 0.1]] as Vec3[], color: 'accent' as Color, width: 3, dashed: true, tags: ['prawda'] })) },
    { kind: 'labels', id: 'podpisy', items: [...labels, ...truthLabels(truths, yOf, AX + 11.9)] },
  ];
  return { camera: FLAT, actors, caption };
}

/** Histogram różnic z powtórzeń z liniami prawdy; liczba powtórzeń na osi pionowej. */
export function histScene(diffs: readonly number[], truths: readonly FlatTruth[], caption: string): SceneSpec {
  const vals = [...diffs, ...truths.map((t) => t.value)];
  const lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5), span = hi - lo;
  const bw = span <= 6 ? 0.25 : span <= 12 ? 0.5 : 1, bins = Math.round(span / bw);
  const counts = binCounts(diffs, { min: lo, max: hi, bins }), top = Math.max(5, ...counts), cTop = Math.ceil(top / 10) * 10;
  const xOf = (v: number): number => AX + ((v - lo) / span) * 11.6, yOf = (c: number): number => FY0 + (c / cTop) * FH;
  const items: BlockItem[] = counts.map((c, i) => ({ key: `b${i}`, pos: [xOf(lo + (i + 0.5) * bw), yOf(c) / 2 + FY0 / 2, 0], size: [(11.6 / bins) * 0.92, Math.max(0.001, yOf(c) - FY0), 0.2], color: 'blue', tags: ['powtorzenia'],
    info: `od ${fmtNum(lo + i * bw, 2)} do ${fmtNum(lo + (i + 1) * bw, 2)}: ${fmtCount(c, 'test', 'testy', 'testów')}` }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [AX, FY0, 0], to: [AX, FY0 + FH, 0], ticks: axisTicks([0, cTop], 4, fmtInt), tickDir: [-1, 0, 0], title: 'liczba testów' },
    { kind: 'axis', id: 'os-x', from: [AX, FY0, 0], to: [AX + 11.6, FY0, 0], ticks: axisTicks([lo, hi], 6, (v) => fmtNum(v, 1)), tickDir: [0, -1, 0], title: 'różnica w teście [pkt]' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'prawda', series: truths.map((t) => ({ key: t.key, points: [[xOf(t.value), FY0, 0.1], [xOf(t.value), FY0 + FH, 0.1]] as Vec3[], color: 'accent' as Color, width: 3, dashed: true, tags: ['prawda'] })) },
    { kind: 'labels', id: 'podpisy', items: truths.map((t, i): LabelItem => ({ key: t.key, pos: [xOf(t.value), FY0 + FH - 0.1 - i * 0.7, 0.2], text: t.label, style: 'value', color: 'accent', anchor: t.value >= (lo + hi) / 2 ? 'right' : 'left', tags: ['prawda'] })) },
  ];
  return { camera: FLAT, actors, caption };
}
