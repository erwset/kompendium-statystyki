/**
 * Lekcja 12.6 — obrazy. Plan Stacji (podłogi stref) z łukami przepływów nad drzwiami: grubość, krycie i wysokość łuku ∝ liczba
 * przejść, przeciwne kierunki przesunięte w bok (prawa strona kierunku ruchu) i na różnej wysokości; słupek nad strefą = łączny
 * czas w strefie (niebieski). Płaski panel „linie wizyt”: wizyta = pozioma linia od 0 do jej długości, pomarańczowa kulka =
 * wyszedł, niebieska kreska = urwana końcem sesji; kurtyna (accent) i schodkowa krzywa Kaplana–Meiera obok.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { KaplanMeierRow } from '../../stats/survival';
import { kaplanMeier } from '../../stats/survival';
import type { TransitionTable } from '../../stats/spatial';
import { ZONE_IDS, doorBetween, zoneBox, type Door, type ZoneId } from '../../world';
import { ARCS, TRUE_MEDIAN, ZONE_NAME, flowCount, type Dwell } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** Mediany i czasy z jednym miejscem: „65,0 s”. */
export const sek = (x: number): string => `${fmtFixed(x, 1)} s`;
export const pct1 = (x: number): string => fmtPct(x, 1);
export const wizyt = (n: number): string => fmtCount(n, 'wizyta', 'wizyty', 'wizyt');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const przejsc = (n: number): string => fmtCount(n, 'przejście', 'przejścia', 'przejść');
export const zoneName = (z: string): string => ZONE_NAME[z as ZoneId];

/** Odsetki wiersza z jednym miejscem, sumujące się do 100,0% (metoda największych reszt); pusty wiersz → „—”. */
export function pctRow(counts: readonly number[]): string[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return counts.map(() => '—');
  const raw = counts.map((c) => (c / total) * 1000), base = raw.map(Math.floor);
  let left = 1000 - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; base[i]++; left--; }
  return base.map((b, i) => (counts[i] === 0 ? '—' : fmtPct(b / 1000, 1)));
}

// ───────────────────────────── kamery ─────────────────────────────

/** Od południa, 40° w dół: Hol i Taras z przodu, Arena w głębi. */
export const CAM_SIDE: CameraSpec = { mode: 'persp', position: [-1, 18.5, 22], target: [-1, 0.8, -1], fov: 32, viewWidth: 25, orbit: true };
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 40, 0.01], target: [0, 0, 0], fov: 32, viewWidth: 23, orbit: true };
/** Płaski plan z góry (pułapki, zadania). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 40, 0.01], target: [0, 0, 0], viewHeight: 23, viewWidth: 24 };
export const CAM_PANEL: CameraSpec = { mode: 'ortho', position: [0, -1.5, 30], target: [0, -1.5, 0], viewHeight: 20, viewWidth: 25 };

// ───────────────────────────── plan i łuki ─────────────────────────────

const center = (z: ZoneId): [number, number] => { const b = zoneBox(z); return [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2]; };

function anchor(z: ZoneId, door: Door): [number, number] {
  const p: [number, number] = [door.center[0], door.center[2]], k = door.axis === 0 ? 0 : 1;
  p[k] += Math.sign(center(z)[k] - door.plane) * 1.5;
  return p;
}

const K = 16;
/** Łuk a → b: punkty krzywej i grot. `g` — wzrost (animacja). */
export function arcGeometry(a: ZoneId, b: ZoneId, share: number, g: number): { curve: Vec3[]; head: Vec3[] } {
  const door = doorBetween(a, b)!;
  const A = anchor(a, door), B = anchor(b, door);
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
  const rx = -uz * 0.4, rz = ux * 0.4;                          // w prawo od kierunku ruchu
  const S: Vec3 = [A[0] + rx, 0.05, A[1] + rz], E: Vec3 = [B[0] + rx, 0.05, B[1] + rz];
  const h = (0.6 + 3.4 * share) * g, C: Vec3 = [(S[0] + E[0]) / 2, 0.05 + 2 * h, (S[2] + E[2]) / 2];
  const curve: Vec3[] = [];
  for (let i = 0; i <= K; i++) {
    const t = i / K, u = 1 - t;
    curve.push([u * u * S[0] + 2 * t * u * C[0] + t * t * E[0], u * u * S[1] + 2 * t * u * C[1] + t * t * E[1], u * u * S[2] + 2 * t * u * C[2] + t * t * E[2]]);
  }
  const d = [E[0] - C[0], E[1] - C[1], E[2] - C[2]], dl = Math.hypot(...d) || 1, s = 0.6 * g;
  const back: Vec3 = [E[0] - (s * d[0]) / dl, E[1] - (s * d[1]) / dl, E[2] - (s * d[2]) / dl];
  const head: Vec3[] = [[back[0] + rx * 0.8 * g, back[1], back[2] + rz * 0.8 * g], E, [back[0] - rx * 0.8 * g, back[1], back[2] - rz * 0.8 * g]];
  return { curve, head };
}

export const floors = (): ActorSpec[] => ZONE_IDS.map((id) => {
  const b = zoneBox(id);
  return { kind: 'plane', id: `podloga-${id}`, center: [(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2], size: [b.max[0] - b.min[0], b.max[2] - b.min[2]], normal: 'y', color: 'floor', outline: true };
});
const zoneLabels = (): LabelItem[] => ZONE_IDS.map((id) => {
  const b = zoneBox(id);
  if (id === 'tunel') return { key: `n-${id}`, pos: [b.max[0] + 0.2, 0, (b.min[2] + b.max[2]) / 2], text: zoneName(id), style: 'muted', anchor: 'left' };
  return { key: `n-${id}`, pos: [(b.min[0] + b.max[0]) / 2, 0, b.max[2] - 0.4], text: zoneName(id), style: 'muted', anchor: 'top' };
});

export interface PlanOpts {
  table?: TransitionTable | null;
  /** Łączny czas w strefach (kolejność ZONE_IDS) — słupki. */
  times?: readonly number[] | null;
  g?: number;
  top?: boolean;
  flat?: boolean;
  /** Tylko te łuki (domyślnie wszystkie 12). */
  arcs?: ReadonlyArray<[ZoneId, ZoneId]>;
  overlays?: OverlaySpec[];
  caption: string;
}

export function planScene(o: PlanOpts): SceneSpec {
  const g = o.g ?? 1, actors: ActorSpec[] = [...floors()], labels: LabelItem[] = zoneLabels();
  if (o.table) {
    const arcs = o.arcs ?? ARCS, max = Math.max(1, ...arcs.map(([a, b]) => flowCount(o.table!, a, b)));
    const curves: LineSeries[] = [], heads: LineSeries[] = [];
    for (const [a, b] of arcs) {
      const c = flowCount(o.table, a, b), share = c / max, geo = arcGeometry(a, b, share, g), key = `${a}-${b}`, tags = [`luk-${key}`];
      const opacity = 0.3 + 0.7 * share;
      curves.push({ key, points: geo.curve, color: 'ink', width: 1 + 6 * share, opacity, tags });
      heads.push({ key, points: geo.head, color: 'ink', width: 1 + 3 * share, opacity, tags });
    }
    actors.push({ kind: 'lines', id: 'luki', series: curves }, { kind: 'lines', id: 'groty', series: heads });
  }
  if (o.times) {
    const total = o.times.reduce((a, b) => a + b, 0), maxT = Math.max(...o.times);
    const items: BlockItem[] = ZONE_IDS.map((id, k) => {
      const [x, z] = center(id), h = Math.max(0.001, (4 * o.times![k]) / maxT * g);
      return { key: id, pos: [x, h / 2, z], size: [0.8, h, 0.8], color: 'blue', tags: ['czas'], info: `${zoneName(id)}: ${pct1(o.times![k] / total)} łącznego czasu` };
    });
    actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items });
    ZONE_IDS.forEach((id, k) => {
      const [x, z] = center(id);   // udział czasu na podłodze przed słupkiem (nad słupkiem wchodziłby na nazwy stref z tyłu)
      labels.push({ key: `u-${id}`, pos: [x, 0.02, z + 0.75], text: pct1(o.times![k] / total), style: 'value', color: 'blue', anchor: 'top', tags: ['czas'] });
    });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: o.flat ? CAM_FLAT : o.top ? CAM_TOP : CAM_SIDE, actors, overlays: o.overlays, caption: o.caption };
}

/** Tabela przejść z danych: odsetki w wierszach i kolumna „koniec sesji”. */
export function transitionOverlay(t: TransitionTable, id = 'tabela', placement: OverlaySpec['placement'] = 'bottom', hi?: [ZoneId, ZoneId]): OverlaySpec {
  return {
    kind: 'table', id, placement, title: 'Tabela przejść z danych: ze strefy w wierszu do strefy w kolumnie',
    columns: ['ze strefy', ...ZONE_IDS.map(zoneName), 'koniec sesji'],
    rows: ZONE_IDS.map((a, i) => {
      const p = pctRow(t.counts[i]);
      return { header: zoneName(a), cells: [...ZONE_IDS.map((b, j) => ({ text: p[j], ...(hi && hi[0] === a && hi[1] === b ? { tag: 'przejscie', strong: true } : {}) })), { text: fmtInt(t.endings[i]) }] };
    }),
  };
}

// ───────────────────────────── panel „linie wizyt” ─────────────────────────────

const LX0 = -11.5, LX1 = -1.2, RX0 = 1.5, RX1 = 11.5, Y0 = -7, Y1 = 3, MAX_LINES = 600;
export type PanelPhase = 'linie' | 'mediany' | 'km' | 'koniec';

/** Zakres osi czasu: 97. percentyl długości zaokrąglony w górę do 50 s (najmniej 50 s). */
export function tmaxOf(times: readonly number[]): number {
  const s = [...times].sort((a, b) => a - b), q = s[Math.min(s.length - 1, Math.floor(0.97 * s.length))] ?? 50;
  return Math.max(50, Math.ceil(q / 50) * 50);
}

const naiveCache = new WeakMap<Dwell, KaplanMeierRow[]>();
const naiveRows = (d: Dwell): KaplanMeierRow[] => {
  let r = naiveCache.get(d);
  if (!r) { r = kaplanMeier(d.times, d.times.map(() => 1)).rows; naiveCache.set(d, r); }
  return r;
};
const survAt = (rows: readonly KaplanMeierRow[], t: number): number => { let s = 1; for (const r of rows) { if (r.time > t) break; s = r.survival; } return s; };

function stepCurve(rows: readonly KaplanMeierRow[], upTo: number, x: (t: number) => number, y: (s: number) => number): Vec3[] {
  const pts: Array<[number, number]> = [[0, 1]];
  let prev = 1;
  for (const r of rows) { pts.push([r.time, prev], [r.time, r.survival]); prev = r.survival; }
  pts.push([Number.POSITIVE_INFINITY, prev]);
  const su = survAt(rows, upTo);
  return pts.map(([t, s]) => (t > upTo ? [x(upTo), y(su), 0.02] : [x(t), y(s), 0.02]));
}

export interface PanelOpts { phase: PanelPhase; curtain?: number | null; overlays?: OverlaySpec[]; caption: string; title: string; truth?: number }

/** Panel Areny (albo innej strefy): linie wizyt po lewej, krzywa „odsetek wizyt jeszcze trwających” po prawej. */
export function panelScene(d: Dwell, o: PanelOpts): SceneSpec {
  const tmax = tmaxOf(d.times), n = d.n;
  const xl = (t: number): number => LX0 + (Math.min(t, tmax) / tmax) * (LX1 - LX0);
  const xr = (t: number): number => RX0 + (Math.min(t, tmax) / tmax) * (RX1 - RX0);
  const yr = (s: number): number => Y0 + s * (Y1 - Y0);
  const order = d.times.map((_, i) => i).sort((i, j) => d.times[j] - d.times[i] || d.events[i] - d.events[j]);
  const every = Math.max(1, Math.ceil(n / MAX_LINES)), shown = order.filter((_, k) => k % every === 0), dy = (Y1 - Y0) / Math.max(shown.length, 1);
  const lines: LineSeries[] = [], exits: BlockItem[] = [], cuts: BlockItem[] = [];
  const dot = Math.min(0.24, Math.max(0.09, 0.9 * dy));
  shown.forEach((i, k) => {
    const y = Y1 - (k + 0.5) * dy, t = d.times[i];
    lines.push({ key: k, points: [[LX0, y, 0], [xl(t), y, 0]], color: 'blueSoft', width: 1, tags: ['wizyta'] });
    if (t > tmax) return;
    if (d.events[i] === 1) exits.push({ key: k, pos: [xl(t), y, 0.05], size: [dot, dot, dot], color: 'orange', tags: ['wyjscie'] });
    else cuts.push({ key: k, pos: [xl(t), y, 0.05], size: [0.08, Math.max(0.12, 0.9 * dy), 0.05], color: 'blue', tags: ['urwana'] });
  });
  const ph = o.phase, after5 = ph !== 'linie', curtain = o.curtain ?? null;
  const kmUpTo = ph === 'koniec' ? Number.POSITIVE_INFINITY : ph === 'km' ? (curtain ?? d.km) : 0;
  const atRisk = curtain === null ? n : d.times.filter((t) => t >= curtain).length;
  const vline = (key: string, t: number, color: LineSeries['color'], on: boolean, extra: Partial<LineSeries> = {}): LineSeries =>
    ({ key, points: [[xr(t), Y0, 0.03], [xr(t), yr(0.5), 0.03]], color, width: 2, opacity: on && Number.isFinite(t) ? 1 : 0, ...extra });
  const kmOn = ph === 'koniec' || (ph === 'km' && (curtain ?? d.km) >= d.km);
  const cx = curtain ?? 0;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-l', from: [LX0, Y0 - 0.25, 0], to: [LX1, Y0 - 0.25, 0], ticks: axisTicks([0, tmax], 4, fmtInt), tickDir: [0, -1, 0], title: 'czas od wejścia [s]' },
    { kind: 'axis', id: 'os-r', from: [RX0, Y0 - 0.25, 0], to: [RX1, Y0 - 0.25, 0], ticks: axisTicks([0, tmax], 4, fmtInt), tickDir: [0, -1, 0], title: 'czas od wejścia [s]' },
    { kind: 'axis', id: 'os-s', from: [RX0 - 0.25, Y0, 0], to: [RX0 - 0.25, Y1, 0], ticks: [{ t: 0, label: '0' }, { t: 0.5, label: '0,5' }, { t: 1, label: '1' }], tickDir: [-1, 0, 0], title: 'odsetek trwających' },
    { kind: 'lines', id: 'wizyty', series: lines },
    { kind: 'blocks', id: 'wyjscia', shape: 'sphere', items: exits },
    { kind: 'blocks', id: 'urwane', shape: 'box', items: cuts },
    { kind: 'lines', id: 'krzywe', series: [
      { key: 'naiwna', points: stepCurve(naiveRows(d), after5 ? Number.POSITIVE_INFINITY : 0, xr, yr), color: 'muted', width: 2, opacity: after5 ? 1 : 0, tags: ['naiwna'] },
      { key: 'km', points: stepCurve(d.rows, kmUpTo, xr, yr), color: 'blue', width: 3, opacity: ph === 'km' || ph === 'koniec' ? 1 : 0, tags: ['km'] },
    ] },
    { kind: 'lines', id: 'mediany', series: [
      { key: 'polowa', points: [[RX0, yr(0.5), 0.03], [RX1, yr(0.5), 0.03]], color: 'accent', width: 1, dashed: true, opacity: after5 ? 1 : 0 },
      vline('naiwna', d.naive, 'muted', after5, { tags: ['naiwna'] }),
      vline('bez', d.dropped, 'muted', after5, { dashed: true, tags: ['bez'] }),
      vline('prawda', o.truth ?? TRUE_MEDIAN, 'ink', after5, { dashed: true, width: 1, tags: ['prawda'] }),
      vline('km', d.km, 'accent', kmOn, { width: 3, tags: ['km'] }),
    ] },
    { kind: 'lines', id: 'kurtyna', series: [
      { key: 'l', points: [[xl(cx), Y0, 0.1], [xl(cx), Y1 + 0.4, 0.1]], color: 'accent', width: 2.5, opacity: curtain === null ? 0 : 1 },
      { key: 'r', points: [[xr(cx), Y0, 0.1], [xr(cx), Y1, 0.1]], color: 'accent', width: 2.5, opacity: curtain === null ? 0 : 1 },
    ] },
    { kind: 'labels', id: 'opisy', items: [
      { key: 'tytul', pos: [LX0, Y1 + 2.8, 0], text: o.title, style: 'title', anchor: 'left' },
      { key: 'legenda', pos: [LX0, Y1 + 1.9, 0], text: 'kulka: wyszedł ze strefy · kreska: urwana końcem sesji', style: 'muted', anchor: 'left' },
      { key: 'narazeni', pos: [Math.max(xl(cx), LX0 + 2), Y1 + 0.6, 0.1], text: `narażonych: ${fmtInt(atRisk)}`, style: 'value', color: 'accent', anchor: 'bottom', opacity: curtain === null ? 0 : 1 },
    ] },
  ];
  return { camera: CAM_PANEL, actors, overlays: o.overlays, caption: o.caption };
}

/** Tabela median obok panelu. */
export function medianOverlay(d: Dwell, withKm: boolean, placement: OverlaySpec['placement'] = 'corner', where = 'w Arenie', truth = TRUE_MEDIAN): OverlaySpec {
  const rows: Array<{ header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> }> = [
    { header: 'urwane jak zakończone', cells: [{ text: sek(d.naive), tag: 'naiwna' }] },
    { header: 'urwane wyrzucone', cells: [{ text: sek(d.dropped), tag: 'bez' }] },
    { header: 'prawda modelu', cells: [{ text: sek(truth), tag: 'prawda' }] },
  ];
  if (withKm) rows.push(
    { header: 'Kaplan–Meier', cells: [{ text: sek(d.km), tag: 'km', strong: true }] },
    { header: `${CI_LABEL} ${CI_METHOD}`, cells: [{ text: ciRange(d), tag: 'km' }] },
  );
  return { kind: 'table', id: 'mediany', placement, title: `Mediana wizyty ${where}`, columns: ['metoda', 'mediana'], rows };
}
export const CI_LABEL = 'przedział 95%', CI_METHOD = '(wizyty jak niezależne)';
const ciRange = (d: Dwell): string => (Number.isFinite(d.lower) && Number.isFinite(d.upper) ? `${fmtFixed(d.lower, 1)}–${fmtFixed(d.upper, 1)} s` : 'nieznany');
/** Przedział mediany KM z poziomem; `method` dopisuje, że traktuje każdą wizytę jak niezależną. */
export const ciText = (d: Dwell, method = true): string => `${CI_LABEL}${method ? ` ${CI_METHOD}` : ''}: ${ciRange(d)}`;

// ───────────────────────────── płaskie wykresy (pułapki, zadania) ─────────────────────────────

const CAM_CHART: CameraSpec = { mode: 'ortho', position: [1, 0, 30], target: [1, 0, 0], viewHeight: 9, viewWidth: 24 };
const MX0 = -3, MX1 = 11;

/** Trzy mediany w rzędach na osi sekund i pionowa linia prawdy modelu; przedział Kaplana–Meiera jako odcinek. */
export function methodsScene(d: Dwell, truth: number, caption: string, tmax = 120): SceneSpec {
  const x = (t: number): number => MX0 + (Math.min(Math.max(t, 0), tmax) / tmax) * (MX1 - MX0);
  const rows: Array<{ key: string; label: string; v: number; color: 'muted' | 'accent'; y: number }> = [
    { key: 'naiwna', label: 'urwane jak zakończone', v: d.naive, color: 'muted', y: 2 },
    { key: 'bez', label: 'urwane wyrzucone', v: d.dropped, color: 'muted', y: 0 },
    { key: 'km', label: 'Kaplan–Meier', v: d.km, color: 'accent', y: -2 },
  ];
  const lo = Number.isFinite(d.lower) ? d.lower : 0, hi = Number.isFinite(d.upper) ? d.upper : tmax;
  return {
    camera: CAM_CHART, caption,
    actors: [
      { kind: 'axis', id: 'os', from: [MX0, -3.2, 0], to: [MX1, -3.2, 0], ticks: axisTicks([0, tmax], 6, fmtInt), tickDir: [0, -1, 0], title: 'mediana wizyty [s]' },
      { kind: 'lines', id: 'linie', series: [
        { key: 'prawda', points: [[x(truth), -3.2, 0], [x(truth), 3.4, 0]], color: 'ink', width: 1.5, dashed: true, tags: ['prawda'] },
        { key: 'przedzial', points: [[x(lo), -2, 0], [x(hi), -2, 0]], color: 'accent', width: 3, opacity: 0.5, tags: ['km'] },
      ] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: rows.map((r) => ({ key: r.key, pos: [x(Number.isFinite(r.v) ? r.v : 0), r.y, 0.1] as Vec3, size: [0.45, 0.45, 0.45] as Vec3, color: r.color, opacity: Number.isFinite(r.v) ? 1 : 0, tags: [r.key], info: `${r.label}: ${sek(r.v)}` })) },
      { kind: 'labels', id: 'podpisy', items: [
        ...rows.map((r): LabelItem => ({ key: `n-${r.key}`, pos: [MX0 - 0.4, r.y, 0], text: r.label, style: 'normal', anchor: 'right', tags: [r.key] })),
        ...rows.map((r): LabelItem => ({ key: `v-${r.key}`, pos: [x(Number.isFinite(r.v) ? r.v : 0), r.y + 0.45, 0.1], text: sek(r.v), style: 'value', anchor: 'bottom', color: r.color, tags: [r.key] })),
        { key: 'prawda', pos: [x(truth), 3.5, 0], text: `prawda modelu ${sek(truth)}`, style: 'value', anchor: 'bottom', tags: ['prawda'] },
      ] },
    ],
  };
}
