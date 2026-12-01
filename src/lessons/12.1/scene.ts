/**
 * Lekcja 12.1 — sceny. Kroki: Arena (3D) z kropkami próbek na podłodze, kostki-sesje na piętrze 1 (y = 4),
 * kule-gracze na piętrze 2 (y = 8), linie hierarchii; w głębi trzy histogramy 1 000 światów bez różnicy.
 * Piaskownica, pułapki i zadania: wykresy płaskie (ortho).
 * Kolory: pomarańczowy = próbka w Arenie / alarm; niebieski = próbka poza Areną / świat bez alarmu;
 * blueSoft = pas „przypadek” świata bez różnicy; accent = wynik z danych.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, logAxisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { zoneBox } from '../../world';
import {
  ALPHA, COL_W, OUT_Z, SESSIONS, SHOWN_DOTS, SHOWN_PER_GROUP, Z95, alarmCount, colX, playerCount, playerTotal, samplesPerGroup, seAssumed,
  shownPlayers, type Dot, type Level, type Study, type Worlds,
} from './model';

const ARENA = zoneBox('arena');
const AX0 = ARENA.min[0], AX1 = ARENA.max[0], AZ0 = ARENA.min[2], AZ1 = ARENA.max[2];
const MIDX = (AX0 + AX1) / 2;
export const Y_SES = 4;
export const Y_PL = 8;
const H_SES = 2;
export const LEVEL_NAMES = ['po próbkach', 'po sesjach', 'po graczach'] as const;

// ───────────────────────────── kamery ─────────────────────────────

export type ViewMode = 'ukos' | 'gora' | 'bok';
const T_ALL: Vec3 = [MIDX, 3.6, -6];
export function hierarchyCamera(mode: ViewMode): CameraSpec {
  if (mode === 'gora') return { mode: 'persp', position: [MIDX, 40, -6], target: [MIDX, 0, -6], fov: 40, viewWidth: 24 };
  if (mode === 'bok') return { mode: 'persp', position: [MIDX, 4.5, 26], target: [MIDX, 4.5, -6], fov: 40, viewWidth: 22 };
  const d = 26, a = Math.PI / 6;
  return { mode: 'persp', position: [T_ALL[0], T_ALL[1] + d * Math.sin(a), T_ALL[2] + d * Math.cos(a)], target: T_ALL, fov: 40, viewWidth: 20.5 };
}

// ───────────────────────────── piętra hierarchii ─────────────────────────────

export interface Layout {
  /** środek ciężkości kropek każdej pokazanej sesji (x, z) */
  sessionXZ: Array<[number, number]>;
  /** gracz nad środkiem swoich sesji */
  playerXZ: Array<[number, number]>;
}
const layoutCache = new WeakMap<Dot[][], Layout>();
export function layoutOf(dots: Dot[][]): Layout {
  let l = layoutCache.get(dots);
  if (l) return l;
  const sessionXZ = dots.map((ds): [number, number] => {
    let x = 0, z = 0;
    for (const d of ds) { x += d.pos[0]; z += d.pos[2]; }
    return [x / ds.length, z / ds.length];
  });
  const playerXZ: Array<[number, number]> = [];
  for (let c = 0; c < 2 * SHOWN_PER_GROUP; c++) {
    let x = 0, z = 0;
    for (let j = 0; j < SESSIONS; j++) { x += sessionXZ[c * SESSIONS + j][0]; z += sessionXZ[c * SESSIONS + j][1]; }
    playerXZ.push([x / SESSIONS, z / SESSIONS]);
  }
  l = { sessionXZ, playerXZ };
  layoutCache.set(dots, l);
  return l;
}

const groupName = (c: number): string => (c < SHOWN_PER_GROUP ? 'słaby' : 'mocny');

export interface HierOpts {
  /** postęp wznoszenia: 0 = same kropki, 0,5 = sesje na piętrze 1, 1 = gracze na piętrze 2 */
  lift: number;
  /** przygaszone (gdy patrzymy na histogramy) */
  dim?: boolean;
  /** wyróżnione kolumny graczy (0…9) */
  focus?: number[];
  /** gracze w kolorze wyniku (krok „analiza na właściwym poziomie”) */
  playersLit?: boolean;
  /** widok z góry: bez podpisów pięter (nakładałyby się) */
  top?: boolean;
}

function floorActors(dim: boolean): ActorSpec[] {
  const op = dim ? 0.3 : 1;
  const top = ARENA.max[1];
  const corners: Vec3[] = [[AX0, 0, AZ0], [AX1, 0, AZ0], [AX1, 0, AZ1], [AX0, 0, AZ1]];
  const edges = [
    { key: 'dol', points: [...corners, corners[0]] },
    { key: 'gora', points: [...corners, corners[0]].map((p): Vec3 => [p[0], top, p[2]]) },
    ...corners.map((p, i) => ({ key: `slup${i}`, points: [p, [p[0], top, p[2]] as Vec3] })),
  ];
  return [
    { kind: 'plane', id: 'podloga-arena', center: [MIDX, 0, (AZ0 + AZ1) / 2], size: [AX1 - AX0, AZ1 - AZ0], normal: 'y', color: 'floor', opacity: 0.6 * op, outline: true },
    { kind: 'plane', id: 'podloga-poza', center: [MIDX, 0, (OUT_Z[0] + OUT_Z[1]) / 2], size: [AX1 - AX0, OUT_Z[1] - OUT_Z[0] + 0.2], normal: 'y', color: 'grid', opacity: 0.25 * op },
    { kind: 'lines', id: 'szkielet', series: edges.map((e) => ({ ...e, color: 'grid' as const, width: 1, opacity: 0.5 * op })) },
  ];
}

/**
 * Pamięć podręczna scen hierarchii (2 000 kropek — budowa jest droga, a klatki animacji kroku 5 proszą o nią co chwilę).
 * Wersję przygaszoną robimy z jasnej samym mnożeniem krycia — wynik identyczny jak przy budowie od zera.
 */
const hierCache = new WeakMap<Dot[][], { st: Study; map: Map<string, ActorSpec[]> }>();
const DIM_FLOOR = new Set(['podloga-arena', 'podloga-poza', 'szkielet']);
function dimmed(actors: ActorSpec[]): ActorSpec[] {
  return actors.filter((a) => a.id !== 'podpisy-pieter').map((a): ActorSpec => {
    const f = DIM_FLOOR.has(a.id) ? 0.3 : 0.25;
    if (a.kind === 'plane') return { ...a, opacity: (a.opacity ?? 1) * f };
    if (a.kind === 'lines') return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * f })) };
    if (a.kind === 'blocks') return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * f })) };
    return a;
  });
}
export function hierarchyActors(st: Study, dots: Dot[][], o: HierOpts): ActorSpec[] {
  let c = hierCache.get(dots);
  if (!c || c.st !== st) { c = { st, map: new Map() }; hierCache.set(dots, c); }
  const key = `${o.lift}|${(o.focus ?? []).join(',')}|${o.playersLit ? 1 : 0}|${o.top ? 1 : 0}`;
  const dk = `${key}|${o.dim ? 1 : 0}`;
  let out = c.map.get(dk);
  if (!out) {
    let bright = c.map.get(`${key}|0`);
    if (!bright) { bright = buildHierarchy(st, dots, { ...o, dim: false }); c.map.set(`${key}|0`, bright); }
    out = o.dim ? dimmed(bright) : bright;
    if (c.map.size > 64) c.map.clear();
    c.map.set(dk, out);
  }
  return [...out];
}
function buildHierarchy(st: Study, dots: Dot[][], o: HierOpts): ActorSpec[] {
  const L = layoutOf(dots), dim = o.dim ?? false, op = dim ? 0.25 : 1;
  const focus = o.focus ?? [];
  const faded = (c: number): number => (focus.length > 0 && !focus.includes(c) ? 0.3 : 1) * op;
  const k = st.design.sessions, m = st.design.samples;
  const players = shownPlayers(st.design);
  const pSes = Math.min(1, o.lift * 2), pPl = Math.max(0, o.lift * 2 - 1);
  const dotItems: BlockItem[] = [];
  dots.forEach((ds, s) => {
    const c = Math.floor(s / k);
    ds.forEach((d, n) => dotItems.push({ key: `d${s}-${n}`, pos: d.pos, size: 0.13, color: d.arena ? 'orange' : 'blue', opacity: faded(c), tags: [d.arena ? 'w-arenie' : 'poza'] }));
  });
  const actors: ActorSpec[] = [...floorActors(dim), { kind: 'blocks', id: 'probki', shape: 'sphere', items: dotItems }];
  const labels: LabelItem[] = [
    { key: 'arena', pos: [AX0 + 0.2, 0, AZ0 + 0.4], text: 'Arena', style: 'muted', anchor: 'left', opacity: op },
    { key: 'slaby', pos: [colX(2), 0, OUT_Z[1] + 0.7], text: 'słaby sprzęt', style: 'muted', anchor: 'center', opacity: op },
    { key: 'mocny', pos: [colX(7), 0, OUT_Z[1] + 0.7], text: 'mocny sprzęt', style: 'muted', anchor: 'center', opacity: op },
  ];
  const lv = !o.top;
  if (lv) labels.push({ key: 'poz-probki', pos: [AX0 - 0.4, 0, AZ0], text: 'próbki', style: 'muted', anchor: 'right', opacity: op });
  if (o.lift > 0) {
    const yS = lerp(0.05, Y_SES, pSes);
    const sesItems: BlockItem[] = [];
    const sesLines = dots.map((ds, s) => {
      const [x, z] = L.sessionXZ[s];
      const pts: Vec3[] = [];
      for (const d of ds) pts.push([x, yS, z], d.pos);
      return { key: `ls${s}`, points: pts, color: 'grid' as const, width: 1, opacity: 0.35 * faded(Math.floor(s / k)) };
    });
    players.forEach((i, c) => {
      for (let j = 0; j < k; j++) {
        const s = c * k + j, share = st.counts[i * k + j] / m, h = Math.max(0.02, share * H_SES);
        const [x, z] = L.sessionXZ[s];
        sesItems.push({
          key: `s${s}`, pos: [x, yS + h / 2, z], size: [Math.min(0.24, COL_W / (k + 1)), h, 0.24], color: 'orangeSoft', opacity: faded(c) * Math.max(0.2, pSes), tags: ['sesja'],
          info: `gracz ${c + 1} (${groupName(c)} sprzęt), sesja ${j + 1}: ${fmtPct(share, 1)} próbek w Arenie`,
        });
      }
    });
    actors.push({ kind: 'lines', id: 'linie-sesje', series: sesLines }, { kind: 'blocks', id: 'sesje', shape: 'box', items: sesItems });
    if (lv) labels.push({ key: 'poz-sesje', pos: [AX0 - 0.4, Y_SES, AZ0], text: 'sesje', style: 'muted', anchor: 'right', opacity: op * pSes });
    if (pPl > 0) {
      const yP = lerp(Y_SES, Y_PL, pPl);
      const plItems: BlockItem[] = [];
      const plLines = players.map((i, c) => {
        const [x, z] = L.playerXZ[c];
        const pts: Vec3[] = [];
        for (let j = 0; j < k; j++) { const [sx, sz] = L.sessionXZ[c * k + j]; pts.push([x, yP, z], [sx, Y_SES, sz]); }
        const share = playerCount(st, i) / playerTotal(st);
        plItems.push({
          key: `g${c}`, pos: [x, yP, z], size: 0.5, color: o.playersLit ? 'accent' : 'neutral', opacity: faded(c) * Math.max(0.2, pPl), tags: ['gracz'],
          info: `gracz ${c + 1} (${groupName(c)} sprzęt): ${fmtInt(playerCount(st, i))} z ${fmtInt(playerTotal(st))} próbek w Arenie (${fmtPct(share, 1)})`,
        });
        return { key: `lg${c}`, points: pts, color: 'grid' as const, width: 1.5, opacity: 0.5 * faded(c) };
      });
      actors.push({ kind: 'lines', id: 'linie-gracze', series: plLines }, { kind: 'blocks', id: 'gracze', shape: 'sphere', items: plItems });
      if (lv) labels.push({ key: 'poz-gracze', pos: [AX0 - 0.4, Y_PL, AZ0], text: 'gracze', style: 'muted', anchor: 'right', opacity: op * pPl });
    }
  }
  // przygaszona scena (kamera na histogramach): podpisy pięter poza kadrem — bez nich
  if (!dim) actors.push({ kind: 'labels', id: 'podpisy-pieter', items: labels });
  return actors;
}

export const dotsCaption = (): string =>
  `Pokazano ${fmtInt(2 * SHOWN_PER_GROUP * SESSIONS * SHOWN_DOTS)} z ${fmtInt(2 * samplesPerGroup({ group: 100, sessions: SESSIONS, samples: 1000, iccUser: 0, iccExtra: 0, diff: 0 }))} próbek: ${fmtInt(2 * SHOWN_PER_GROUP)} graczy × ${fmtInt(SESSIONS)} sesji × ${fmtInt(SHOWN_DOTS)} próbek. Pomarańczowa kropka — próbka w Arenie, niebieska — poza Areną.`;

// ───────────────────────────── histogram światów ─────────────────────────────

export interface HistOpts {
  id: string;
  /** środek panelu (x), podstawa (y), głębokość (z) */
  cx: number;
  base: number;
  z: number;
  width: number;
  height: number;
  /** zakres osi: ±range punktów procentowych */
  range: number;
  bins: number;
  /** wysokość jednego świata */
  perWorld: number;
  worlds: Worlds;
  level: Level;
  /** ile pierwszych światów pokazać */
  count: number;
  title: string;
  tickStep: number;
  /** prawdziwa różnica (pkt) do zaznaczenia, albo null */
  truth?: number | null;
}

const PKT = 100;
export function histActors(o: HistOpts): ActorSpec[] {
  const xOf = (pkt: number): number => o.cx + (Math.max(-o.range, Math.min(o.range, pkt)) / o.range) * (o.width / 2);
  const bw = (2 * o.range) / o.bins;
  const blue = new Array<number>(o.bins).fill(0), orange = new Array<number>(o.bins).fill(0);
  const n = Math.min(o.count, o.worlds.done);
  for (let i = 0; i < n; i++) {
    const b = Math.min(o.bins - 1, Math.max(0, Math.floor((o.worlds.diff[i] * PKT + o.range) / bw)));
    if (o.worlds.alarm[o.level][i]) orange[b]++;
    else blue[b]++;
  }
  const w = (o.width / o.bins) * 0.9, items: BlockItem[] = [];
  for (let b = 0; b < o.bins; b++) {
    const x = xOf(-o.range + (b + 0.5) * bw);
    const hb = Math.min(o.height, blue[b] * o.perWorld), ho = Math.min(o.height - hb, orange[b] * o.perWorld);
    items.push(
      { key: `${o.id}-n${b}`, pos: [x, o.base + Math.max(hb, 0.001) / 2, o.z], size: [w, Math.max(hb, 0.001), 0.2], color: 'blue', opacity: hb > 0 ? 1 : 0, tags: ['przypadek'] },
      { key: `${o.id}-a${b}`, pos: [x, o.base + hb + Math.max(ho, 0.001) / 2, o.z], size: [w, Math.max(ho, 0.001), 0.2], color: 'orange', opacity: ho > 0 ? 1 : 0, tags: ['alarm'] },
    );
  }
  const half = Math.min(o.range, Z95 * seAssumed(o.worlds.design, o.level) * PKT);
  const ticks = [];
  for (let v = -o.range; v <= o.range + 1e-9; v += o.tickStep) ticks.push({ t: (v + o.range) / (2 * o.range), label: fmtNum(v) });
  const alarms = (() => { let a = 0; for (let i = 0; i < n; i++) if (o.worlds.alarm[o.level][i]) a++; return a; })();
  const actors: ActorSpec[] = [
    { kind: 'plane', id: `${o.id}-pas`, center: [o.cx, o.base + o.height / 2, o.z - 0.2], size: [Math.max(0.04, (half / o.range) * o.width), o.height], normal: 'z', color: 'blueSoft', opacity: 0.55, tags: ['przypadek'] },
    { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items },
    { kind: 'axis', id: `${o.id}-os`, from: [o.cx - o.width / 2, o.base, o.z], to: [o.cx + o.width / 2, o.base, o.z], ticks, tickDir: [0, -1, 0] },
    { kind: 'labels', id: `${o.id}-podpisy`, items: [
      { key: 't', pos: [o.cx, o.base + o.height + 1.0, o.z], text: o.title, style: 'title', anchor: 'center' },
      { key: 'a', pos: [o.cx, o.base + o.height + 0.35, o.z], text: `alarmy: ${fmtInt(alarms)} z ${fmtInt(n)}`, style: 'value', color: 'orange', anchor: 'center', tags: ['alarm'] },
    ] },
  ];
  if (o.truth !== undefined && o.truth !== null) {
    actors.push({ kind: 'lines', id: `${o.id}-prawda`, series: [{ key: 'p', points: [[xOf(o.truth), o.base, o.z + 0.15], [xOf(o.truth), o.base + o.height, o.z + 0.15]], color: 'accent', width: 2, dashed: true }] });
  }
  return actors;
}

/** Trzy panele kroku 5 w głębi sceny, nad Areną. */
export const HIST_Z = AZ0 - 2.5;
export const HIST_BASE = 10;
const PANEL_W = 4;
const PANEL_X = [MIDX - 4.6, MIDX, MIDX + 4.6];
export const HIST_CAM: CameraSpec = { mode: 'persp', position: [MIDX, HIST_BASE + 3.5, 9], target: [MIDX, HIST_BASE + 2.4, HIST_Z], fov: 40, viewWidth: 15 };
export function stepHistActors(w: Worlds, count: number): ActorSpec[] {
  return [0, 1, 2].flatMap((l) => histActors({
    id: `h${l}`, cx: PANEL_X[l], base: HIST_BASE, z: HIST_Z, width: PANEL_W, height: 4.5, range: 8, bins: 32, perWorld: 4.5 / 110,
    worlds: w, level: l as Level, count, title: LEVEL_NAMES[l], tickStep: 4,
  }));
}

// ───────────────────────────── sceny płaskie ─────────────────────────────

export const FLAT_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 20 };

/** Piaskownica i pułapka 3: jeden histogram (wybrany poziom testu) z prawdziwą różnicą. */
export function flatHistScene(w: Worlds, level: Level, rangePkt: number, title: string, caption: string): SceneSpec {
  const range = niceRange(rangePkt), bins = 40;
  const expectedPeak = Math.max(1, (WORLDS_FOR_SCALE * ((2 * range) / bins)) / (Math.max(1e-9, Math.sqrt(2 * Math.PI)) * Math.max(1e-6, range / 4)));
  return {
    camera: FLAT_CAM,
    actors: histActors({ id: 'h', cx: 0.5, base: -4.2, z: 0, width: 15, height: 7.2, range, bins, perWorld: 7.2 / (expectedPeak * 1.5), worlds: w, level, count: w.done, title, tickStep: range / 4, truth: w.design.diff * PKT }),
    caption,
  };
}
const WORLDS_FOR_SCALE = 1000;
/** Zakres osi: okrągła liczba punktów ≥ 4 typowe rozrzuty. */
export function niceRange(x: number): number {
  for (const r of [0.2, 0.4, 0.8, 1, 2, 4, 8, 12, 16, 20, 40, 60, 80, 100]) if (r >= x) return r;
  return 100;
}

/** Pułapka 1 i zadanie 3: słupki odsetka alarmów dla kolejnych liczb sesji na gracza. */
export function barsScene(values: Array<{ k: number; rate: number } | null>, current: number, caption: string, showValues: boolean, goal?: number): SceneSpec {
  const n = values.length, X0 = -7.5, DX = 15 / n, Y0 = -4, H = 8, MAX = 0.4;
  const yOf = (r: number): number => Y0 + (r / MAX) * H;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  values.forEach((v, i) => {
    if (!v) return;
    const h = Math.max(0.001, yOf(v.rate) - Y0), x = X0 + (i + 0.5) * DX, on = v.k === current;
    items.push({ key: `k${v.k}`, pos: [x, Y0 + h / 2, 0], size: [DX * 0.6, h, 0.2], color: on ? 'orange' : 'orangeSoft', tags: ['alarm'], info: `${fmtInt(v.k)} sesji na gracza: ${fmtPct(v.rate, 1)} alarmów` });
    if (showValues || on) labels.push({ key: `v${v.k}`, pos: [x, Y0 + h + 0.4, 0], text: fmtPct(v.rate, 1), style: 'value', color: on ? 'orange' : undefined, anchor: 'center' });
  });
  const ticks = values.map((_, i) => ({ t: (i + 0.5) / n, label: fmtInt(i + 1) }));
  return {
    camera: FLAT_CAM,
    actors: [
      { kind: 'axis', id: 'os-y', from: [X0 - 0.3, Y0, 0], to: [X0 - 0.3, Y0 + H, 0], ticks: axisTicks([0, MAX * 100], 4, (v) => `${fmtInt(v)}%`), tickDir: [-1, 0, 0], title: 'fałszywe alarmy' },
      { kind: 'axis', id: 'os-x', from: [X0, Y0, 0], to: [X0 + 15, Y0, 0], ticks, tickDir: [0, -1, 0], title: 'sesji na gracza' },
      { kind: 'lines', id: 'piec', series: [{ key: 'p', points: [[X0, yOf(ALPHA), 0.1], [X0 + 15, yOf(ALPHA), 0.1]], color: 'accent', width: 2, dashed: true }] },
      { kind: 'blocks', id: 'slupki', shape: 'box', items },
      ...(goal === undefined ? [] : [{ kind: 'lines', id: 'cel', series: [{ key: 'c', points: [[X0, yOf(goal), 0.1], [X0 + 15, yOf(goal), 0.1]] as Vec3[], color: 'orange', width: 2, dashed: true }] } as ActorSpec]),
      { kind: 'labels', id: 'podpisy', items: [...labels, { key: 'piec', pos: [X0 + 15, yOf(ALPHA) - 0.45, 0.1], text: `uczciwe ${fmtPct(ALPHA, 0)}`, style: 'muted', color: 'accent', anchor: 'right' },
        ...(goal === undefined ? [] : [{ key: 'cel', pos: [X0 + 15, yOf(goal) + 0.45, 0.1] as Vec3, text: `próg ${fmtPct(goal, 0)}`, style: 'muted' as const, color: 'orange' as const, anchor: 'right' as const }])] },
    ],
    caption,
  };
}

/** Pułapka 2 i zadanie 4: efektywna liczebność w zależności od liczby próbek na sesję (oś log). */
export function effectiveScene(curve: Array<[number, number]>, current: [number, number] | null, limit: number, caption: string): SceneSpec {
  const X0 = -7, W = 14, Y0 = -4, H = 7.5, MAX = 800, lx = (m: number): number => X0 + ((Math.log10(m) - 1) / 3) * W;
  const yOf = (v: number): number => Y0 + (v / MAX) * H;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [X0 - 0.3, Y0, 0], to: [X0 - 0.3, Y0 + H, 0], ticks: axisTicks([0, MAX], 4, fmtInt), tickDir: [-1, 0, 0], title: 'efektywna liczebność' },
    { kind: 'axis', id: 'os-x', from: [X0, Y0, 0], to: [X0 + W, Y0, 0], ticks: logAxisTicks([10, 10000], 4, fmtInt), tickDir: [0, -1, 0], title: 'próbek na sesję' },
    { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[X0, yOf(limit), 0.1], [X0 + W, yOf(limit), 0.1]], color: 'accent', width: 2, dashed: true }] },
    { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: curve.map(([m, v]): Vec3 => [lx(m), yOf(v), 0]), color: 'blue', width: 3 }] },
  ];
  const labels: LabelItem[] = [{ key: 'g', pos: [X0 + W, yOf(limit) + 0.45, 0.1], text: `granica ${fmtFixed(limit, 1)}`, style: 'muted', color: 'accent', anchor: 'right' }];
  if (current) {
    actors.push({ kind: 'blocks', id: 'punkt', shape: 'sphere', items: [{ key: 'p', pos: [lx(current[0]), yOf(current[1]), 0.2], size: 0.35, color: 'orange' }] });
    labels.push({ key: 'p', pos: [lx(current[0]) + 0.35, yOf(current[1]) - 0.7, 0.2], text: fmtFixed(current[1], 1), style: 'value', color: 'orange', anchor: 'left' });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: FLAT_CAM, actors, caption };
}

// ───────────────────────────── pomocniki tekstów ─────────────────────────────

/** „2,2 punktu procentowego” — zawsze w pełni; liczba z miejscami po przecinku → dopełniacz l.p. */
export const pp = (x: number, d: number): string => `${fmtFixed(x, d)} punktu procentowego`;
/** Wartość p: bardzo małe jako „p < 10⁻⁵⁰” (dokładniej nie ma sensu — precyzja liczb w komputerze). */
export const pText = (p: number): string => (p < 1e-50 ? 'p < 10⁻⁵⁰' : p < 0.001 ? 'p < 0,001' : `p = ${fmtFixed(p, 3)}`);
/** Zaokrąglenie do d miejsc (liczby pokazywane i liczone dalej z pokazanych). */
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

export const tableOverlay =(id: string, title: string, columns: string[], rows: Array<[string, ...string[]]>, placement: OverlaySpec['placement'] = 'corner'): OverlaySpec => ({
  kind: 'table', id, title, columns, rows: rows.map(([header, ...cells]) => ({ header, cells: cells.map((text) => ({ text })) })), placement,
});
export { alarmCount };
