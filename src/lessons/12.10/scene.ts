/** Lekcja 12.10 — sceny: lejek (kroki 1–2) i kohorty na osi kalendarza z krzywymi powrotów (kroki 3–8, piaskownica). */
import { fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { ARENA_OTHER, DRAWN_PER_COHORT, FUNNEL, MAX_DAY, type Analysis, type CurveDay, type Obs, type Player } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };
/** Kamera pułapek (obszar niższy): lejek mieści się w pasie y od −6,5 do 9,5. */
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 1.5, 20], target: [0, 1.5, 0], viewHeight: 16.5, viewWidth: 24 };

// ═════════════ lejek ═════════════
const F_CX = -3, F_UNIT = 12 / FUNNEL.sessions, F_H = 1;
export interface FunnelOpts { cam?: CameraSpec; showPct: boolean; showOther: boolean; mode?: 'order' | 'visits'; other?: number }

export function funnelScene(o: FunnelOpts): SceneSpec {
  const other = o.other ?? ARENA_OTHER;
  const visits = o.mode === 'visits';
  const arena = visits ? FUNNEL.arenaAfter + other : FUNNEL.arenaAfter;
  const rows = [
    { key: 'sesje', name: 'Sesje dnia', count: FUNNEL.sessions, y: 6 },
    { key: 'tunel', name: 'Tunel', count: FUNNEL.tunnel, y: 3 },
    { key: 'arena', name: visits ? 'Arena (odwiedziny)' : 'Arena po Tunelu', count: arena, y: 0 },
    { key: 'zadanie', name: 'Zadanie po Arenie', count: FUNNEL.task, y: -3 },
  ];
  const bars: BlockItem[] = rows.map((r) => ({
    key: r.key, pos: [F_CX, r.y, 0], size: [Math.max(0.001, r.count * F_UNIT), F_H, 0.2], color: visits && r.key === 'arena' ? 'muted' : 'blue',
    tags: ['lejek'], info: `${r.name}: ${fmtInt(r.count)} sesji`,
  }));
  const labels: LabelItem[] = rows.map((r) => ({ key: `n-${r.key}`, pos: [F_CX, r.y + 0.9, 0.2], text: `${r.name}: ${fmtInt(r.count)} sesji`, style: 'title' }));
  if (o.showPct) rows.slice(1).forEach((r, i) => labels.push({
    key: `p-${r.key}`, pos: [F_CX, r.y - 0.9, 0.2], style: 'muted',
    text: `z poprzedniego ${fmtPct(r.count / rows[i].count)} · z początku ${fmtPct(r.count / FUNNEL.sessions)}`,
  }));
  const actors: ActorSpec[] = [{ kind: 'blocks', id: 'lejek', shape: 'box', items: bars }];
  if (o.showOther) {
    actors.push({ kind: 'blocks', id: 'arena-wszystkie', shape: 'box', items: [{ key: 'a', pos: [6.5, 0, 0], size: [FUNNEL.arenaAny * F_UNIT, F_H, 0.2], color: 'muted', tags: ['odwiedziny'], info: `Arena dowolną drogą: ${fmtInt(FUNNEL.arenaAny)} sesji` }] });
    const mid: Vec3 = [2.8, 1.55, 0.2];
    actors.push({ kind: 'lines', id: 'strzal', series: [
      { key: 's', points: [[0.6, 2.5, 0.2], [5, 0.6, 0.2]], color: 'muted', width: 2, dashed: true },
      { key: 'x1', points: [[mid[0] - 0.4, mid[1] - 0.4, 0.2], [mid[0] + 0.4, mid[1] + 0.4, 0.2]], color: 'ink', width: 3 },
      { key: 'x2', points: [[mid[0] - 0.4, mid[1] + 0.4, 0.2], [mid[0] + 0.4, mid[1] - 0.4, 0.2]], color: 'ink', width: 3 },
    ] });
    labels.push(
      { key: 'a-n', pos: [6.5, 0.9, 0.2], text: `Arena dowolną drogą: ${fmtInt(FUNNEL.arenaAny)}`, style: 'title', color: 'muted' },
      { key: 'a-p', pos: [6.5, -0.9, 0.2], text: `w tym ${fmtInt(FUNNEL.arenaAny - FUNNEL.arenaAfter)} spoza Tunelu`, style: 'muted' },
    );
  }
  actors.push({ kind: 'labels', id: 'lejek-podpisy', items: labels });
  const caption = visits
    ? 'Szary pas liczy wszystkie sesje z Areną, także te, które nie przeszły przez Tunel. To nie jest krok lejka.'
    : o.showOther ? 'Szary pas: sesje z Areną dowolną drogą. Do lejka wchodzą tylko te, które były w Arenie po Tunelu.' : 'Każdy pas to krok lejka; szerokość = liczba sesji, które doszły do tego kroku.';
  return { camera: o.cam ?? CAM, actors, caption };
}

// ═════════════ kohorty i krzywe ═════════════
const CAL_X0 = -7, CAL_W = 18, CAL_Y = 2;
const BAND = { '1.5': { top: 9.2, bottom: 6.4, color: 'blue' as Color, soft: 'blueSoft' as Color }, '1.6': { top: 5.4, bottom: 2.6, color: 'orange' as Color, soft: 'orangeSoft' as Color } };
const CX0 = -7, CW = 12.5, CY0 = -8, CH = 6.7;
export const xCurve = (d: number): number => CX0 + (d / MAX_DAY) * CW;

/** Gracze na rysunku: równo rozłożeni po kohorcie posortowanej według dnia startu. */
function drawnIndices(players: readonly Player[]): number[] {
  const order = players.map((_, i) => i).sort((i, j) => players[i].start - players[j].start || i - j);
  const k = Math.min(DRAWN_PER_COHORT, players.length);
  return Array.from({ length: k }, (_, j) => order[Math.floor(((j + 0.5) * players.length) / k)]);
}

export interface CohortOpts {
  a: Analysis; p15: readonly Player[]; p16: readonly Player[];
  /** Zakres osi kalendarza (dni). */
  days: [number, number];
  band15: string; band16: string;
  /** Przyciemnij graczy z oknem obserwacji krótszym niż `horizon`. */
  muteBelow: number | null;
  /** Panel krzywych: null — brak; liczba 0…1 — kurtyna (jaka część osi 0–14 dni jest odsłonięta). */
  curves: number | null;
  /** Dzień porównania (pionowa linia i odczyty), gdy panel krzywych jest widoczny. */
  day: number | null;
  yMax?: number;
  caption: string;
}

function bandActors(o: CohortOpts, build: '1.5' | '1.6', players: readonly Player[], obs: Obs, xOf: (d: number) => number): { lines: LineSeries[]; dots: BlockItem[]; ticks: BlockItem[] } {
  const b = BAND[build], idx = drawnIndices(players), lines: LineSeries[] = [], dots: BlockItem[] = [], ticks: BlockItem[] = [];
  const dy = idx.length > 1 ? (b.top - b.bottom) / (idx.length - 1) : 0;
  idx.forEach((i, j) => {
    const y = b.top - j * dy, p = players[i], w = obs.windows[i], back = obs.events[i] === 1;
    const off = o.muteBelow !== null && w < o.muteBelow;
    const color: Color = off ? 'muted' : b.color;
    const x0 = xOf(p.start), x1 = xOf(p.start + obs.times[i]);
    const tag = build === '1.5' ? 'b15' : 'b16';
    lines.push({ key: `${tag}-${j}`, points: [[x0, y, 0], [x1, y, 0]], color, width: 1.5, opacity: off ? 0.5 : 1, tags: [tag] });
    if (back) dots.push({ key: `${tag}-${j}`, pos: [x1, y, 0.05], size: [0.2, 0.2, 0.2], color, tags: [tag], info: `gracz buildu ${build}: start w dniu ${fmtInt(p.start)}, powrót po ${fmtInt(obs.times[i])} dn.` });
    else ticks.push({ key: `${tag}-${j}`, pos: [x1, y, 0.05], size: [0.06, Math.max(0.05, dy * 0.9), 0.06], color, tags: [tag, 'urwani'], info: `gracz buildu ${build}: start w dniu ${fmtInt(p.start)}, urwany po ${fmtInt(w)} dn. obserwacji` });
  });
  return { lines, dots, ticks };
}

/** Schodki krzywej: stała liczba punktów 2 × (MAX_DAY + 1); za końcem (obserwacji albo kurtyny) punkty powtarzają koniec. */
function curvePoints(c: readonly CurveDay[], end: number, yOf: (r: number) => number): Vec3[] {
  const pts: Vec3[] = [];
  const fl = Math.floor(end);
  for (let d = 0; d <= MAX_DAY; d++) {
    if (d <= end) {
      pts.push([xCurve(d), yOf(c[Math.max(0, d - 1)].retention), 0.1], [xCurve(d), yOf(c[d].retention), 0.1]);
    } else {
      const p: Vec3 = [xCurve(end), yOf(c[fl].retention), 0.1];
      pts.push(p, p);
    }
  }
  return pts;
}

function bandItems(c: readonly CurveDay[], end: number, yOf: (r: number) => number, tag: string, color: Color): BlockItem[] {
  const out: BlockItem[] = [];
  for (let d = 0; d < MAX_DAY; d++) {
    const x1 = Math.min(d + 1, end);
    if (x1 <= d || c[d].upper - c[d].lower <= 0) continue;
    const y0 = yOf(c[d].lower), y1 = yOf(c[d].upper);
    out.push({ key: `${tag}-${d}`, pos: [(xCurve(d) + xCurve(x1)) / 2, (y0 + y1) / 2, -0.05], size: [xCurve(x1) - xCurve(d), y1 - y0, 0.02], color, opacity: 0.55, tags: [tag] });
  }
  return out;
}

export function cohortScene(o: CohortOpts): SceneSpec {
  const [lo, hi] = o.days;
  const xOf = (d: number): number => CAL_X0 + ((Math.min(hi, Math.max(lo, d)) - lo) / (hi - lo)) * CAL_W;
  const s15 = bandActors(o, '1.5', o.p15, o.a.o15, xOf), s16 = bandActors(o, '1.6', o.p16, o.a.o16, xOf);
  const xe = xOf(o.a.exportDay);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'kalendarz', from: [CAL_X0, CAL_Y, 0], to: [CAL_X0 + CAL_W, CAL_Y, 0], ticks: axisTicks([lo, hi], 5, fmtInt), title: 'dzień kalendarza' },
    { kind: 'lines', id: 'gracze', series: [...s15.lines, ...s16.lines] },
    { kind: 'blocks', id: 'powroty', shape: 'sphere', items: [...s15.dots, ...s16.dots] },
    { kind: 'blocks', id: 'urwania', shape: 'box', items: [...s15.ticks, ...s16.ticks] },
    { kind: 'lines', id: 'eksport', series: [{ key: 'e', points: [[xe, CAL_Y, 0.1], [xe, 9.9, 0.1]], color: 'accent', width: 2.5, tags: ['eksport'] }] },
  ];
  const labels: LabelItem[] = [
    { key: 'eksport', pos: [xe, 10.5, 0.2], text: `eksport: dzień ${fmtInt(o.a.exportDay)}`, style: 'normal', color: 'accent', anchor: 'right', tags: ['eksport'] },
    { key: 'n15', pos: [CAL_X0 - 0.3, (BAND['1.5'].top + BAND['1.5'].bottom) / 2, 0.2], text: 'build 1.5', style: 'title', color: 'blue', anchor: 'right' },
    { key: 'n16', pos: [CAL_X0 - 0.3, (BAND['1.6'].top + BAND['1.6'].bottom) / 2, 0.2], text: 'build 1.6', style: 'title', color: 'orange', anchor: 'right' },
    { key: 'b15', pos: [CAL_X0, BAND['1.5'].top + 0.42, 0.2], text: o.band15, style: 'normal', color: 'blue', anchor: 'left' },
    { key: 'b16', pos: [CAL_X0, BAND['1.6'].top + 0.45, 0.2], text: o.band16, style: 'normal', color: 'orange', anchor: 'left' },
  ];
  if (o.curves !== null) {
    const yMax = o.yMax ?? 0.7;
    const yOf = (r: number): number => CY0 + (Math.min(r, yMax) / yMax) * CH;
    const reveal = o.curves * MAX_DAY;
    const end15 = Math.min(reveal, o.a.last15, MAX_DAY), end16 = Math.min(reveal, o.a.last16, MAX_DAY);
    actors.push(
      { kind: 'axis', id: 'krzywe-y', from: [CX0, CY0, 0], to: [CX0, CY0 + CH, 0], ticks: axisTicks([0, yMax], 4, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: 'odsetek, który wrócił' },
      { kind: 'axis', id: 'krzywe-x', from: [CX0, CY0, 0], to: [CX0 + CW, CY0, 0], ticks: [0, 7, 14].map((d) => ({ t: d / MAX_DAY, label: fmtInt(d) })), title: 'dni od pierwszej sesji' },
      { kind: 'blocks', id: 'pasy', shape: 'box', items: [...bandItems(o.a.curve15, end15, yOf, 'b15', 'blueSoft'), ...bandItems(o.a.curve16, end16, yOf, 'b16', 'orangeSoft')] },
      { kind: 'lines', id: 'krzywe', series: [
        { key: 'k15', points: curvePoints(o.a.curve15, end15, yOf), color: 'blue', width: 3, tags: ['b15'] },
        { key: 'k16', points: curvePoints(o.a.curve16, end16, yOf), color: 'orange', width: 3, tags: ['b16'] },
      ] },
    );
    if (o.day !== null) {
      const d = o.day, xd = xCurve(d);
      const val = (c: readonly CurveDay[], last: number): string => (d <= last ? fmtPct(c[d].retention, 1) : 'brak danych');
      actors.push({ kind: 'lines', id: 'dzien', series: [{ key: 'd', points: [[xd, CY0, 0.15], [xd, CY0 + CH, 0.15]], color: 'accent', width: 2, dashed: true, tags: ['dzien'] }] });
      labels.push(
        { key: 'dzien', pos: [xd, CY0 + CH + 0.35, 0.2], text: `dzień ${fmtInt(d)}`, style: 'muted', color: 'accent', tags: ['dzien'] },
        { key: 'l-naglowek', pos: [CX0 + CW + 0.5, -1.7, 0.2], text: `retencja do dnia ${fmtInt(d)}:`, style: 'muted', anchor: 'left' },
        { key: 'l15', pos: [CX0 + CW + 0.5, -2.5, 0.2], text: `build 1.5: ${val(o.a.curve15, o.a.last15)}`, style: 'normal', color: 'blue', anchor: 'left', tags: ['b15'] },
        { key: 'l16', pos: [CX0 + CW + 0.5, -3.3, 0.2], text: `build 1.6: ${val(o.a.curve16, o.a.last16)}`, style: 'normal', color: 'orange', anchor: 'left', tags: ['b16'] },
      );
    }
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}
