/**
 * Lekcja 5.16 — sceny płaskie: mapa Stacji z góry z trajektorią i zapisanymi wierszami, oś czasu sesji z kreskami wierszy
 * i szarym tłem postojów (plus lupa na 30 s), tabela udziałów czasu, wykres prędkości odcinków (drżenie zegara)
 * i trzy karty doboru schematu. Pomarańczowy = zapisane, szary = postoje, `ink` przerywana = prawda, fioletowy = wyróżnienie.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { ZONES, zoneBox, type Track, type TrueTrajectory, type ZoneId } from '../../world';
import {
  DRAW_MAX, DURATION, FPS_HZ, FPS_SECONDS, SPIKE_MS, WINDOW_S, ZONE_LOG, LOG_END,
  eventTimes, frameSeries, lupaStart, segmentSpeeds, spikeFrames, trajectoryFor, trueSpeedsIn, walkWindowStart, weightedShare, windowsOf,
  type Stats,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };

// ───────────────────────────── mapa i oś czasu ─────────────────────────────

interface Layout {
  K: number; // jednostek sceny na metr (góra mapy = −z)
  MX0: number;
  MY0: number;
  main: { y: number; h: number; axis: number };
  lupa: { y: number; h: number; axis: number } | null;
  legendY: [number, number];
}
/** Pełny układ (kroki, piaskownica: obszar 684 × 631) i zwarty (pułapki: 667 × 450, bez lupy). */
const FULL: Layout = { K: 0.5, MX0: -5.9, MY0: 4.8, main: { y: -2.5, h: 1.2, axis: -3.5 }, lupa: { y: -6.5, h: 1.2, axis: -7.5 }, legendY: [-9.0, -9.7] };
const COMPACT: Layout = { K: 0.36, MX0: -7.2, MY0: 3.3, main: { y: -3.2, h: 1, axis: -4.2 }, lupa: null, legendY: [-6.1, -6.8] };
const TX0 = -10, TW = 20;
const tx = (t: number, w0 = 0, len = DURATION): number => TX0 + ((t - w0) / len) * TW;
const ZONE_NAME = Object.fromEntries(ZONES.map((z) => [z.id, z.name])) as Record<ZoneId, string>;
export const zoneName = (z: ZoneId): string => ZONE_NAME[z];
const pct1 = (x: number): string => `${fmtFixed(x * 100, 1)}%`;
/** Udział w procentach dokładnie taki, jak pokazuje go `pct1` (jedno miejsce): różnice liczymy z liczb pokazanych. */
export const shownPct = (x: number): number => Number(fmtFixed(x * 100, 1).replace(/\s/g, '').replace(',', '.').replace('−', '-'));
/** Różnica dwóch pokazanych udziałów ze znakiem, w punktach procentowych; zero bez znaku. */
export const signedDiff = (shown: number, truth: number): string => {
  const d = Math.round((shownPct(shown) - shownPct(truth)) * 10) / 10;
  return d === 0 ? '0,0' : `${d < 0 ? '−' : '+'}${fmtFixed(Math.abs(d), 1)}`;
};

const mapCache = new Map<Layout, ActorSpec[]>();
function mapActors(L: Layout): ActorSpec[] {
  let a = mapCache.get(L);
  if (!a) {
    const pt = (p: Vec3, z = 0): Vec3 => [L.MX0 + p[0] * L.K, L.MY0 - p[2] * L.K, z];
    a = [
      ...ZONES.map((z): ActorSpec => {
        const b = zoneBox(z.id);
        return { kind: 'plane', id: `podloga-${z.id}`, center: pt([(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2], -0.1), size: [(b.max[0] - b.min[0]) * L.K, (b.max[2] - b.min[2]) * L.K], normal: 'z', color: 'floor', outline: true };
      }),
      { kind: 'labels', id: 'strefy', items: ZONES.map((z): LabelItem => {
        const b = zoneBox(z.id);
        return { key: z.id, pos: pt([(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2], 0.02), text: z.name, style: 'muted' };
      }) },
    ];
    mapCache.set(L, a);
  }
  return a;
}

const lineCache = new WeakMap<TrueTrajectory, Map<Layout, Vec3[]>>();
function truthLine(traj: TrueTrajectory, L: Layout): Vec3[] {
  let m = lineCache.get(traj);
  if (!m) lineCache.set(traj, (m = new Map()));
  let l = m.get(L);
  if (!l) {
    l = [];
    for (let i = 0; i < traj.positions.length; i += 5) l.push([L.MX0 + traj.positions[i][0] * L.K, L.MY0 - traj.positions[i][2] * L.K, 0.04]);
    m.set(L, l);
  }
  return l;
}

/** Indeksy wierszy o czasie ≤ upTo; przy zbyt wielu rysujemy co k-ty (wszystkie liczymy). */
export function drawnRows(track: Track | undefined, upTo = Infinity): { idx: number[]; stride: number } {
  if (!track) return { idx: [], stride: 1 };
  let n = 0;
  while (n < track.times.length && track.times[n] <= upTo) n++;
  const stride = Math.max(1, Math.ceil(n / DRAW_MAX));
  const idx: number[] = [];
  for (let i = 0; i < n; i += stride) idx.push(i);
  return { idx, stride };
}

export interface SessionOpts {
  seed: number;
  track?: Track;
  /** pokaż tylko wiersze o czasie ≤ upTo (animacja) */
  upTo?: number;
  /** wiersze pulsu (kolor wyróżnienia) */
  flags?: readonly boolean[];
  /** przedział do zaznaczenia tłem wyróżnienia (najdłuższa cisza, koniec sesji bez wierszy) */
  silence?: { from: number; to: number };
  maxGap?: number;
  rows?: number;
  caption: string;
  table?: OverlaySpec;
  legendBeat?: boolean;
  /** zwarty układ (pułapki): mniejsza mapa, bez lupy */
  compact?: boolean;
}

export function sessionScene(o: SessionOpts): SceneSpec {
  const L = o.compact ? COMPACT : FULL, MAIN = L.main, LUPA = L.lupa;
  const mapPt = (p: Vec3, z = 0): Vec3 => [L.MX0 + p[0] * L.K, L.MY0 - p[2] * L.K, z];
  const traj = trajectoryFor(o.seed), w0 = lupaStart(traj), w1 = w0 + WINDOW_S;
  const { idx, stride } = drawnRows(o.track, o.upTo);
  const isBeat = (i: number): boolean => o.flags?.[i] === true;

  const dots: BlockItem[] = idx.map((i) => ({ key: `r${i}`, pos: mapPt(o.track!.positions[i], 0.1), size: [0.11, 0.11, 0.11], color: isBeat(i) ? 'accent' : 'orange', tags: ['wiersze'] }));
  const marks: BlockItem[] = idx.map((i) => ({ key: `r${i}`, pos: [tx(o.track!.times[i]), MAIN.y, 0.1], size: [0.03, MAIN.h * 0.9, 0.05], color: isBeat(i) ? 'accent' : 'orange', opacity: 0.9, tags: ['wiersze'] }));
  const lupaMarks: BlockItem[] = [];
  if (o.track && LUPA) {
    for (let i = 0; i < o.track.times.length; i++) {
      const t = o.track.times[i];
      if (t < w0 || t > w1 || t > (o.upTo ?? Infinity)) continue;
      lupaMarks.push({ key: `l${i}`, pos: [tx(t, w0, WINDOW_S), LUPA.y, 0.1], size: [0.07, LUPA.h * 0.9, 0.05], color: isBeat(i) ? 'accent' : 'orange', tags: ['wiersze'] });
    }
  }
  const pausesMain: BlockItem[] = [], pausesLupa: BlockItem[] = [];
  traj.truth.pauses.forEach((p, k) => {
    pausesMain.push({ key: `p${k}`, pos: [(tx(p.start) + tx(p.end)) / 2, MAIN.y, 0], size: [Math.max(0.02, tx(p.end) - tx(p.start)), MAIN.h * 1.1, 0.02], color: 'muted', opacity: 0.45, tags: ['postoje'] });
    const a = Math.max(p.start, w0), b = Math.min(p.end, w1);
    if (LUPA && b > a) pausesLupa.push({ key: `p${k}`, pos: [(tx(a, w0, WINDOW_S) + tx(b, w0, WINDOW_S)) / 2, LUPA.y, 0], size: [tx(b, w0, WINDOW_S) - tx(a, w0, WINDOW_S), LUPA.h * 1.1, 0.02], color: 'muted', opacity: 0.45, tags: ['postoje'] });
  });
  const silence: BlockItem[] = [];
  if (o.silence) {
    const { from, to } = o.silence;
    silence.push({ key: 'g', pos: [(tx(from) + tx(to)) / 2, MAIN.y, 0.03], size: [Math.max(0.05, tx(to) - tx(from)), MAIN.h * 1.4, 0.02], color: 'accent', opacity: 0.22, tags: ['cisza'] });
    const a = Math.max(from, w0), b = Math.min(to, w1);
    if (LUPA && b > a) silence.push({ key: 'gl', pos: [(tx(a, w0, WINDOW_S) + tx(b, w0, WINDOW_S)) / 2, LUPA.y, 0.03], size: [tx(b, w0, WINDOW_S) - tx(a, w0, WINDOW_S), LUPA.h * 1.4, 0.02], color: 'accent', opacity: 0.22, tags: ['cisza'] });
  }

  const labels: LabelItem[] = [
    { key: 'naglowek', pos: [TX0, MAIN.y + MAIN.h + 0.1, 0.2], text: 'oś czasu sesji', style: 'muted', anchor: 'left' },
    { key: 'l1', pos: [TX0, L.legendY[0], 0.2], text: 'pomarańczowy: zapisany wiersz', style: 'muted', anchor: 'left' },
    { key: 'l2', pos: [TX0, L.legendY[1], 0.2], text: 'szare tło: postój', style: 'muted', anchor: 'left' },
    { key: 'l3', pos: [TX0 + 10.5, L.legendY[0], 0.2], text: 'przerywana linia: prawdziwa droga', style: 'muted', anchor: 'left' },
  ];
  if (LUPA) labels.push({ key: 'lupa', pos: [TX0, LUPA.y + 1.05, 0.2], text: `lupa: ${fmtInt(WINDOW_S)} s od ${fmtInt(w0)} s`, style: 'muted', anchor: 'left' });
  if (o.legendBeat) labels.push({ key: 'l4', pos: [TX0 + 10.5, L.legendY[1], 0.2], text: 'fioletowy: bicie serca', style: 'muted', anchor: 'left' });
  if (o.rows !== undefined) labels.push({ key: 'wierszy', pos: [TX0 + TW, MAIN.y + MAIN.h + 0.1, 0.2], text: `wierszy: ${fmtInt(o.rows)}${stride > 1 ? ` (rysujemy co ${fmtInt(stride)}.)` : ''}`, style: 'value', color: 'orange', anchor: 'right' });
  if (o.maxGap !== undefined && LUPA) labels.push({ key: 'odstep', pos: [TX0 + TW, LUPA.y + 1.05, 0.2], text: `najdłuższy odstęp: ${fmtFixed(o.maxGap, 2)} s`, style: 'value', color: 'orange', anchor: 'right' });

  const actors: ActorSpec[] = [
    ...mapActors(L),
    { kind: 'lines', id: 'prawda', series: [{ key: 'droga', points: truthLine(traj, L), color: 'ink', width: 1.5, opacity: 0.6, dashed: true, tags: ['prawda'] }] },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'blocks', id: 'tlo-postoje', shape: 'box', items: pausesMain },
    { kind: 'blocks', id: 'cisza', shape: 'box', items: silence },
    { kind: 'blocks', id: 'kreski', shape: 'box', items: marks },
    { kind: 'axis', id: 'os-czasu', from: [TX0, MAIN.axis, 0], to: [TX0 + TW, MAIN.axis, 0], ticks: axisTicks([0, DURATION], 6, (v) => fmtInt(v)), tickDir: [0, -1, 0] },
  ];
  if (LUPA) {
    actors.push(
      { kind: 'blocks', id: 'tlo-postoje-lupa', shape: 'box', items: pausesLupa },
      { kind: 'blocks', id: 'kreski-lupa', shape: 'box', items: lupaMarks },
      { kind: 'plane', id: 'lupa-ramka', center: [tx(w0 + WINDOW_S / 2), MAIN.y, 0.04], size: [(WINDOW_S / DURATION) * TW, MAIN.h * 1.5], normal: 'z', color: 'accent', opacity: 0.12, outline: true, tags: ['lupa'] },
      { kind: 'lines', id: 'lupa-linie', series: [
        { key: 'a', points: [[tx(w0), MAIN.y - MAIN.h * 0.75, 0], [TX0, LUPA.y + LUPA.h * 0.75, 0]], color: 'ink', width: 1, opacity: 0.35, tags: ['lupa'] },
        { key: 'b', points: [[tx(w1), MAIN.y - MAIN.h * 0.75, 0], [TX0 + TW, LUPA.y + LUPA.h * 0.75, 0]], color: 'ink', width: 1, opacity: 0.35, tags: ['lupa'] },
      ] },
      { kind: 'axis', id: 'os-lupa', from: [TX0, LUPA.axis, 0], to: [TX0 + TW, LUPA.axis, 0], ticks: axisTicks([w0, w1], 6, (v) => fmtInt(v)), tickDir: [0, -1, 0] },
    );
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, overlays: o.table ? [o.table] : undefined, caption: o.caption };
}

/** Tabela udziałów czasu w strefach: prawda, z liczby wierszy, ważone czasem (z pokazanych sekund). */
export function sharesTable(st: Stats, mark: 'wiersze' | 'czas' | 'oba' = 'oba'): OverlaySpec {
  const rows = ZONES.map((z) => ({
    header: z.name,
    cells: [
      { text: pct1(st.truth[z.id]) },
      { text: pct1(st.byRows[z.id]), tag: 'wiersze', strong: mark !== 'czas' },
      { text: pct1(weightedShare(st, z.id)), strong: mark !== 'wiersze' },
    ],
  }));
  rows.push({ header: 'błąd (punkty procentowe)', cells: [{ text: '—' }, { text: fmtFixed(st.errRows, 1), tag: 'wiersze', strong: true }, { text: fmtFixed(st.errTime, 1), strong: true }] });
  return { kind: 'table', id: 'udzialy', title: 'Udziały czasu w strefach', columns: ['strefa', 'prawda', 'z liczby wierszy', 'ważone czasem'], rows };
}

/** Tabela jednej metody liczenia (pułapka 1): prawda, wynik metody i różnica w punktach procentowych. */
export function methodTable(st: Stats, weighted: boolean): OverlaySpec {
  const val = (z: ZoneId): number => (weighted ? weightedShare(st, z) : st.byRows[z]);
  const rows = ZONES.map((z) => ({
    header: z.name,
    cells: [{ text: pct1(st.truth[z.id]) }, { text: pct1(val(z.id)), strong: true }, { text: signedDiff(val(z.id), st.truth[z.id]) }],
  }));
  rows.push({ header: 'błąd (punkty procentowe)', cells: [{ text: '—' }, { text: '—' }, { text: fmtFixed(weighted ? st.errTime : st.errRows, 1), strong: true }] });
  return { kind: 'table', id: 'metoda', title: weighted ? 'Udziały ważone czasem' : 'Udziały z liczby wierszy', columns: ['strefa', 'prawda', weighted ? 'ważone czasem' : 'z liczby wierszy', 'różnica'], rows };
}

// ───────────────────────────── drżenie zegara: prędkości odcinków ─────────────────────────────

const SX0 = -7.4, SW = 17.4, SY0 = -6, SV = 4.2, SV_MAX = 2.4;
const sx = (t: number, w0: number): number => SX0 + ((t - w0) / WINDOW_S) * SW;
const sy = (v: number): number => SY0 + Math.min(v, SV_MAX) * SV;

export function speedScene(seed: number, track: Track, nominal: number, caption: string, showPlanned = true): SceneSpec {
  const traj = trajectoryFor(seed), w0 = walkWindowStart(traj), w1 = w0 + WINDOW_S;
  const { actual, planned } = segmentSpeeds(track, nominal);
  const inWin = (p: { t: number }): boolean => p.t >= w0 && p.t <= w1;
  const line = (ps: Array<{ t: number; v: number }>): Vec3[] => ps.filter(inWin).map((p): Vec3 => [sx(p.t, w0), sy(p.v), 0.1]);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-v', from: [SX0 - 0.3, SY0, 0], to: [SX0 - 0.3, sy(SV_MAX), 0], ticks: axisTicks([0, SV_MAX], 4, (v) => fmtFixed(v, 1)), tickDir: [-1, 0, 0], title: 'prędkość odcinka [m/s]' },
    { kind: 'axis', id: 'os-t', from: [SX0, SY0, 0], to: [SX0 + SW, SY0, 0], ticks: axisTicks([w0, w1], 6, (v) => fmtInt(v)), tickDir: [0, -1, 0], title: 'czas sesji [s]' },
    { kind: 'lines', id: 'predkosci', series: [
      { key: 'prawda', points: trueSpeedsIn(traj, w0, WINDOW_S).map((p): Vec3 => [sx(p.t, w0), sy(p.v), 0.05]), color: 'ink', width: 1.5, opacity: 0.6, dashed: true, tags: ['prawda'] },
      { key: 'faktyczny', points: line(actual), color: 'orange', width: 3, tags: ['faktyczny'] },
      ...(showPlanned ? [{ key: 'planowany', points: line(planned), color: 'accent' as const, width: 2.5, tags: ['planowany'] }] : []),
    ] },
    { kind: 'labels', id: 'legenda', items: [
      { key: 'a', pos: [SX0, 8.4, 0.2], text: 'przerywana linia: prawdziwa prędkość', style: 'normal', anchor: 'left' },
      { key: 'b', pos: [SX0, 7.5, 0.2], text: 'pomarańczowa: z czasu faktycznego', style: 'normal', color: 'orange', anchor: 'left', tags: ['faktyczny'] },
      ...(showPlanned ? [{ key: 'c', pos: [SX0, 6.6, 0.2] as Vec3, text: 'fioletowa: z czasu planowanego', style: 'normal' as const, color: 'accent' as const, anchor: 'left' as const, tags: ['planowany'] }] : []),
    ] },
  ];
  return { camera: CAM, actors, caption };
}

// ───────────────────────────── trzy karty ─────────────────────────────

export type CardMode = 'rodzaj' | 'schemat';
const CARD_TOP = [9.7, 3.3, -3.1], CARD_H = 6, CX0 = -3.6, CW = 13.6, LX = -10.4;
export interface CardTexts { pos: [string, string, string]; fps: [string, string, string]; evt: [string, string, string] }

export function cardsScene(seed: number, mode: CardMode, track: Track, texts: CardTexts): SceneSpec {
  const traj = trajectoryFor(seed), ms = frameSeries(seed), wins = windowsOf(ms), evs = eventTimes(seed);
  const schemat = mode === 'schemat';
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  const yb = CARD_TOP.map((t) => t - 5.3);
  const cardTexts = [texts.pos, texts.fps, texts.evt];
  CARD_TOP.forEach((top, k) => {
    actors.push({ kind: 'plane', id: `karta-${k}`, center: [0, top - CARD_H / 2, -0.2], size: [21.4, CARD_H], normal: 'z', color: 'floor', outline: true });
    labels.push({ key: `t${k}`, pos: [LX, top - 0.8, 0.2], text: cardTexts[k][0], style: 'title', anchor: 'left' });
    labels.push({ key: `a${k}`, pos: [LX, top - 1.7, 0.2], text: cardTexts[k][1], style: 'muted', anchor: 'left' });
    labels.push({ key: `b${k}`, pos: [LX, top - 2.4, 0.2], text: cardTexts[k][2], style: schemat ? 'value' : 'muted', color: schemat ? 'orange' : undefined, anchor: 'left' });
    labels.push({ key: `s${k}`, pos: [CX0, top - 5.75, 0.2], text: '0 s', style: 'muted', anchor: 'left' });
    labels.push({ key: `e${k}`, pos: [CX0 + CW, top - 5.75, 0.2], text: k === 1 ? `${fmtInt(FPS_SECONDS)} s` : `${fmtInt(DURATION)} s`, style: 'muted', anchor: 'right' });
  });

  // karta 1: współrzędna x gracza w czasie (stan ciągły), postoje szare, w trybie „schemat” kreski wierszy
  const xT = (t: number): number => CX0 + (CW * t) / DURATION;
  const pauseItems: BlockItem[] = traj.truth.pauses.map((p, i) => ({ key: `p${i}`, pos: [(xT(p.start) + xT(p.end)) / 2, yb[0] + 2.05, 0], size: [Math.max(0.02, xT(p.end) - xT(p.start)), 4.1, 0.02], color: 'muted', opacity: 0.3 }));
  actors.push({ kind: 'blocks', id: 'k1-postoje', shape: 'box', items: pauseItems });
  const curve: Vec3[] = [];
  for (let i = 0; i < traj.positions.length; i += 20) curve.push([xT(traj.times[i]), yb[0] + 2.8 + traj.positions[i][0] * 0.13, 0.05]);
  actors.push({ kind: 'lines', id: 'k1-krzywa', series: [{ key: 'x', points: curve, color: 'blue', width: 2 }] });
  if (schemat) {
    actors.push({ kind: 'blocks', id: 'k1-kreski', shape: 'box', items: Array.from(track.times, (t, i) => ({ key: `r${i}`, pos: [xT(t), yb[0] + 0.55, 0.1] as Vec3, size: [0.03, 0.8, 0.05] as Vec3, color: 'orange' as const, opacity: 0.9 })) });
  }

  // karta 2: czas klatki co klatkę (niebieski); w trybie „schemat” średnia i maksimum z każdej sekundy
  const xF = (i: number): number => CX0 + (CW * i) / (ms.length - 1);
  const yF = (v: number): number => yb[1] + 0.3 + (Math.min(v, 60) / 60) * 3.7;
  actors.push({ kind: 'lines', id: 'k2-klatki', series: [{ key: 'ms', points: Array.from(ms, (v, i): Vec3 => [xF(i), yF(v), 0.05]), color: 'blue', width: 1.5, opacity: 0.8 }] });
  const sp = spikeFrames(ms)[0];
  if (sp !== undefined) labels.push({ key: 'spike', pos: [xF(sp), yF(SPIKE_MS) + 0.45, 0.2], text: `przycięcie ${fmtInt(SPIKE_MS)} ms`, style: 'muted', anchor: sp < ms.length / 2 ? 'left' : 'right' });
  if (schemat) {
    const step: Vec3[] = [];
    wins.forEach((w, s) => { step.push([xF(s * FPS_HZ), yF(w.mean), 0.1], [xF((s + 1) * FPS_HZ - 1), yF(w.mean), 0.1]); });
    actors.push({ kind: 'lines', id: 'k2-srednia', series: [{ key: 'srednia', points: step, color: 'orange', width: 3 }] });
    actors.push({ kind: 'blocks', id: 'k2-maks', shape: 'sphere', items: wins.map((w, s) => ({ key: `m${s}`, pos: [xF(s * FPS_HZ + FPS_HZ / 2), yF(w.max), 0.12] as Vec3, size: [0.2, 0.2, 0.2] as Vec3, color: 'orange' as const })) });
  }

  // karta 3: zdarzenia punktowe (niebieskie; w trybie „schemat” każde jako wiersz — pomarańczowe, z czasem)
  actors.push({ kind: 'lines', id: 'k3-os', series: [{ key: 'os', points: [[CX0, yb[2] + 0.8, 0.05], [CX0 + CW, yb[2] + 0.8, 0.05]], color: 'muted', width: 1.5 }] });
  actors.push({ kind: 'blocks', id: 'k3-zdarzenia', shape: 'box', items: evs.map((t, i) => ({ key: `z${i}`, pos: [xT(t), yb[2] + 1.9, 0.1] as Vec3, size: [0.14, 2.2, 0.05] as Vec3, color: schemat ? 'orange' as const : 'blue' as const })) });
  evs.forEach((t, i) => labels.push({ key: `zt${i}`, pos: [xT(t), yb[2] + 3.4, 0.2], text: `${fmtFixed(t, 1)} s`, style: 'value', color: schemat ? 'orange' : 'ink', anchor: 'center' }));

  actors.push({ kind: 'labels', id: 'podpisy-kart', items: labels });
  return { camera: CAM, actors, caption: schemat ? 'Wybrany schemat przy każdej karcie; pomarańczowe: to, co trafia do tabeli.' : 'Trzy rodzaje danych: ciągły stan, szybki sygnał i zdarzenia punktowe. Niebieskie: dane bez zapisu.' };
}

// ───────────────────────────── zapis zmian strefy (zadanie 2) ─────────────────────────────

/** Oś czasu 0…koniec sesji z wierszami zapisu przy zmianie strefy: czas i strefa przy każdym wierszu, bez czasu trwania. */
export function zoneLogScene(): SceneSpec {
  const x = (t: number): number => -9 + (t / LOG_END) * 18;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [-9, -1, 0], to: [9, -1, 0], ticks: axisTicks([0, LOG_END], 6, (v) => fmtInt(v)), tickDir: [0, -1, 0], title: 'czas sesji [s]' },
    { kind: 'blocks', id: 'wiersze', shape: 'box', items: ZONE_LOG.map((r, i) => ({ key: `w${i}`, pos: [x(r.t), 0.4, 0] as Vec3, size: [0.14, 2.8, 0.05] as Vec3, color: 'orange' as const })) },
    { kind: 'lines', id: 'koniec', series: [{ key: 'k', points: [[x(LOG_END), -0.9, 0], [x(LOG_END), 1.8, 0]], color: 'ink', width: 1.5, dashed: true }] },
    { kind: 'labels', id: 'podpisy', items: [
      ...ZONE_LOG.map((r, i): LabelItem => ({ key: `n${i}`, pos: [x(r.t), 2.3 + [0, 1, 2, 0, 1][i % 5] * 1.2, 0.2], text: `${r.zone}, ${fmtInt(r.t)} s`, style: 'value', color: 'orange', anchor: i === 0 ? 'left' : 'center' })),
      { key: 'koniec', pos: [x(LOG_END), 4.7, 0.2], text: `koniec sesji, ${fmtInt(LOG_END)} s`, style: 'muted', anchor: 'right' },
    ] },
  ];
  return { camera: CAM, actors, caption: 'Pięć wierszy zapisu przy zmianie strefy. Linia przerywana: koniec sesji.' };
}
