/**
 * Lekcja 8.B7 — sceny (płaskie, kamera ortograficzna).
 *   keyImage     — kluczowy obraz karty w lewej kolumnie kadru kroków (x 14–368 px, y 40–336 px, pasy TOP i MIDDLE razem):
 *                  u góry sesje na osi logarytmicznej (dwa rzędy albo jeden szereg) z pionową linią na wspólnej medianie;
 *                  klocki powyżej linii mają pełne wypełnienie, poniżej — blade; pod spodem tabela 2 × 2 „powyżej / nie powyżej”,
 *                  do której wpadają kopie klocków (tabela rysowana tu, bo szablon karty ma tylko jedną nakładkę),
 *   ratesChart   — dwa słupki alarmów (Mood, Mann–Whitney) w tym samym obszarze (krok „różne rozrzuty”),
 *   holActors    — dane Holu z remisami (pułapka 2, zadanie 3): rzędy klocków na osi liniowej + linia mediany + wynik.
 * Układ liczony w „pikselach lokalnych” obszaru (354 × 296) i przeliczany na jednostki sceny. Pas BOTTOM rysuje szablon.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { bandFromPx, dotRows, type Band } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, BlocksSpec, Color, LabelItem, LineSeries } from '../../engine/types';
import { TIES_LABEL, moodP, moodTable, type Data, type Ties } from './model';

export const REGION_PX = { left: 14, right: 368, top: 40, bottom: 336 };
export const CARD_REGION: Band = bandFromPx(REGION_PX.left, REGION_PX.right, REGION_PX.top, REGION_PX.bottom);
const LW = REGION_PX.right - REGION_PX.left;
const LH = REGION_PX.bottom - REGION_PX.top;

export const sec = (x: number): string => `${fmtNum(x, 2)} s`;

// ───────────────────────────── kluczowy obraz ─────────────────────────────

const DOMAIN: [number, number] = [2, 12];
const TICKS = [2, 3, 4, 6, 8, 12];
const AX0 = 20;
const AX1 = 340;
const AXIS_Y = 104;
const BASE_SEP = [54, 96];
const BASE_JOIN = 75;
const BLOCK = 8;
const PITCH = 9;
const lxOf = (v: number): number => AX0 + (Math.log(v / DOMAIN[0]) / Math.log(DOMAIN[1] / DOMAIN[0])) * (AX1 - AX0);

// tabela: kolumny (powyżej, nie powyżej, razem) i wiersze (przed, po, razem)
const COL_X = [65, 151, 237, 323];
const ROW_Y = [184, 217, 250, 283];
const HEADER_Y = 170;
const colCenter = (c: number): number => (COL_X[c] + COL_X[c + 1]) / 2;
const rowCenter = (r: number): number => (ROW_Y[r] + ROW_Y[r + 1]) / 2;
const SLOT_COLS = 6;

export interface KeyImageOptions {
  before: ArrayLike<number>;
  after: ArrayLike<number>;
  /** Wspólna mediana (linia i podział na „powyżej”). */
  grand: number;
  /** 0 = dwa rzędy (przed, po), 1 = jeden szereg wszystkich sesji. */
  join: number;
  /** 0 = brak wskaźnika, 0…1 = wskaźnik jedzie do mediany, 1 = linia na medianie i blade klocki poniżej. */
  line: number;
  /** 0 = tabela ukryta, 0…1 = kopie klocków wpadają do kratek. */
  table: number;
  region?: Band;
  id?: string;
}

/** Numer w stosie klocków w kolumnie osi (sesje o bliskich wartościach układają się jedna na drugiej). */
function stackIndex(values: readonly number[]): number[] {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  const count = new Map<number, number>();
  const out = new Array<number>(values.length).fill(0);
  for (const i of order) {
    const c = Math.round((lxOf(values[i]) - AX0) / PITCH);
    const k = count.get(c) ?? 0;
    count.set(c, k + 1);
    out[i] = k;
  }
  return out;
}

export function keyImage(o: KeyImageOptions): ActorSpec[] {
  const id = o.id ?? 'b7';
  const R = o.region ?? CARD_REGION;
  const sx = (R.x1 - R.x0) / LW;
  const sy = (R.y1 - R.y0) / LH;
  const X = (lx: number): number => R.x0 + lx * sx;
  const Y = (ly: number): number => R.y1 - ly * sy;
  const groups = [Array.from(o.before), Array.from(o.after)];
  const colors: Color[] = ['blue', 'orange'];
  const soft: Color[] = ['blueSoft', 'orangeSoft'];
  const names = ['przed', 'po'];
  const joined = [...groups[0], ...groups[1]];
  const stackSep = groups.map(stackIndex);
  const stackJoin = stackIndex(joined);
  const up = (v: number): boolean => v > o.grand;
  const markerX = o.line >= 1 ? lxOf(o.grand) : lerp(AX0, lxOf(o.grand), ease(o.line));
  const sortedAll = joined.slice().sort((a, b) => a - b);
  const middle = [sortedAll[sortedAll.length / 2 - 1], sortedAll[sortedAll.length / 2]];

  // ── dane na osi ──
  const ticks: AxisTick[] = TICKS.map((v) => ({ t: Math.log(v / DOMAIN[0]) / Math.log(DOMAIN[1] / DOMAIN[0]), label: fmtNum(v) }));
  const dataItems: BlockItem[] = [];
  const sepPos = (g: number, i: number): [number, number] => [lxOf(groups[g][i]), BASE_SEP[g] - BLOCK / 2 - stackSep[g][i] * PITCH];
  groups.forEach((vals, g) => {
    vals.forEach((v, i) => {
      const [px, pySep] = sepPos(g, i);
      const pyJoin = BASE_JOIN - BLOCK / 2 - stackJoin[g * groups[0].length + i] * PITCH;
      const pale = o.line >= 1 ? !up(v) : o.line > 0 && !up(v) && px < markerX;
      const mid = o.line >= 1 && (v === middle[0] || v === middle[1]);
      dataItems.push({
        key: `${id}d${g}-${i}`,
        pos: [X(px), Y(lerp(pySep, pyJoin, o.join)), 0],
        size: [BLOCK * sx, BLOCK * sy, 0.05],
        color: pale ? soft[g] : colors[g],
        tags: mid ? [names[g], 'srodek'] : [names[g]],
        info: `${names[g]}: ${sec(v)}`,
      });
    });
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${id}-os`, from: [X(AX0), Y(AXIS_Y), 0], to: [X(AX1), Y(AXIS_Y), 0], ticks },
    { kind: 'blocks', id: `${id}-dane`, shape: 'box', items: dataItems },
  ];
  const lineSeries: LineSeries[] = [{ key: 'm', points: [[X(markerX), Y(18), 0.1], [X(markerX), Y(AXIS_Y), 0.1]], color: 'ink', width: 3, opacity: o.line > 0 ? 1 : 0, tags: ['mediana'] }];
  actors.push({ kind: 'lines', id: `${id}-mediana`, series: lineSeries });

  const labels: LabelItem[] = [
    { key: 'os', pos: [X(AX0), Y(148), 0], text: 'czas ładowania (s)', style: 'muted', anchor: 'left' },
    { key: 'mediana', pos: [X(lxOf(o.grand)), Y(8), 0], text: `wspólna mediana ${sec(o.grand)}`, style: 'value', color: 'ink', anchor: 'center', opacity: phase(o.line, 0.5, 1), tags: ['mediana'] },
    { key: 'n0', pos: [X(0), Y(BASE_SEP[0] - 22), 0], text: names[0], style: 'title', color: 'blue', anchor: 'left', opacity: 1 - o.join, keepLit: true },
    { key: 'n1', pos: [X(0), Y(BASE_SEP[1] - 22), 0], text: names[1], style: 'title', color: 'orange', anchor: 'left', opacity: 1 - o.join, keepLit: true },
  ];

  // ── tabela 2 × 2 z klockami wpadającymi do kratek ──
  const tOp = o.table > 0 ? 1 : 0;
  const rank = new Map<string, number>();
  joined
    .map((v, k) => ({ v, k }))
    .sort((a, b) => a.v - b.v || a.k - b.k)
    .forEach((e, r) => rank.set(String(e.k), r));
  const slotOf: number[][] = groups.map((vals) => new Array<number>(vals.length).fill(0));
  const cellCount = [[0, 0], [0, 0]];
  groups.forEach((vals, g) => {
    vals
      .map((v, i) => ({ v, i }))
      .sort((a, b) => a.v - b.v)
      .forEach((e) => {
        const c = up(e.v) ? 0 : 1;
        slotOf[g][e.i] = cellCount[g][c]++;
      });
  });
  const arrived = [[0, 0], [0, 0]];
  const cloneItems: BlockItem[] = [];
  groups.forEach((vals, g) => {
    vals.forEach((v, i) => {
      const c = up(v) ? 0 : 1;
      const frac = (rank.get(String(g * groups[0].length + i)) ?? 0) / joined.length;
      const q = Math.min(1, Math.max(0, (o.table - 0.5 * frac) / 0.5));
      if (q >= 1) arrived[g][c]++;
      const s = slotOf[g][i];
      const endX = COL_X[c] + 8 + (s % SLOT_COLS) * PITCH + BLOCK / 2;
      const endY = rowCenter(g) - 5 + Math.min(1, Math.floor(s / SLOT_COLS)) * 10;
      const [startX, startY] = sepPos(g, i);
      const e = ease(q);
      cloneItems.push({
        key: `${id}k${g}-${i}`,
        pos: [X(lerp(startX, endX, e)), Y(lerp(startY, endY, e)), 0.08],
        size: [BLOCK * sx, BLOCK * sy, 0.05],
        color: c === 0 ? colors[g] : soft[g],
        opacity: q > 0 && s < 2 * SLOT_COLS ? 1 : 0,
        tags: [names[g], 'kratka'],
      });
    });
  });
  actors.push({ kind: 'blocks', id: `${id}-kratki`, shape: 'box', items: cloneItems });
  const grid: LineSeries[] = [];
  ROW_Y.forEach((y, k) => grid.push({ key: `h${k}`, points: [[X(COL_X[0]), Y(y), 0], [X(COL_X[3]), Y(y), 0]], color: 'grid', width: 1, opacity: tOp }));
  COL_X.forEach((x, k) => grid.push({ key: `v${k}`, points: [[X(x), Y(ROW_Y[0]), 0], [X(x), Y(ROW_Y[3]), 0]], color: 'grid', width: 1, opacity: tOp }));
  actors.push({ kind: 'lines', id: `${id}-siatka`, series: grid });
  const total = (g: number): number => arrived[g][0] + arrived[g][1];
  const colTotal = (c: number): number => arrived[0][c] + arrived[1][c];
  const cellLabel = (key: string, c: number, r: number, text: string, color: Color | undefined, style: 'value' | 'normal'): LabelItem => ({
    key,
    pos: [X(c === 2 ? colCenter(c) : COL_X[c] + 72), Y(rowCenter(r)), 0],
    text,
    style,
    anchor: 'center',
    opacity: tOp,
    tags: ['tabela'],
    ...(color ? { color } : {}),
  });
  labels.push(
    { key: 'h0', pos: [X(colCenter(0)), Y(HEADER_Y), 0], text: 'powyżej', style: 'normal', anchor: 'center', opacity: tOp, tags: ['tabela'] },
    { key: 'h1', pos: [X(colCenter(1)), Y(HEADER_Y), 0], text: 'nie powyżej', style: 'normal', anchor: 'center', opacity: tOp, tags: ['tabela'] },
    { key: 'h2', pos: [X(colCenter(2)), Y(HEADER_Y), 0], text: 'razem', style: 'normal', anchor: 'center', opacity: tOp, tags: ['tabela'] },
    { key: 'r0', pos: [X(0), Y(rowCenter(0)), 0], text: 'przed', style: 'title', color: 'blue', anchor: 'left', opacity: tOp, keepLit: true },
    { key: 'r1', pos: [X(0), Y(rowCenter(1)), 0], text: 'po', style: 'title', color: 'orange', anchor: 'left', opacity: tOp, keepLit: true },
    { key: 'r2', pos: [X(0), Y(rowCenter(2)), 0], text: 'razem', style: 'title', anchor: 'left', opacity: tOp, keepLit: true },
    cellLabel('n00', 0, 0, fmtInt(arrived[0][0]), 'blue', 'value'),
    cellLabel('n01', 1, 0, fmtInt(arrived[0][1]), 'blue', 'value'),
    cellLabel('n10', 0, 1, fmtInt(arrived[1][0]), 'orange', 'value'),
    cellLabel('n11', 1, 1, fmtInt(arrived[1][1]), 'orange', 'value'),
    cellLabel('t0', 2, 0, fmtInt(total(0)), undefined, 'normal'),
    cellLabel('t1', 2, 1, fmtInt(total(1)), undefined, 'normal'),
    cellLabel('c0', 0, 2, fmtInt(colTotal(0)), undefined, 'normal'),
    cellLabel('c1', 1, 2, fmtInt(colTotal(1)), undefined, 'normal'),
    cellLabel('tt', 2, 2, fmtInt(total(0) + total(1)), undefined, 'normal'),
  );
  actors.push({ kind: 'labels', id: `${id}-podpisy`, items: labels });
  return actors;
}

// ───────────────────────────── słupki alarmów ─────────────────────────────

export function ratesChart(rates: { mood: number; mw: number }, alpha: number, id = 'b7r'): ActorSpec[] {
  const R = CARD_REGION;
  const sx = (R.x1 - R.x0) / LW;
  const sy = (R.y1 - R.y0) / LH;
  const X = (lx: number): number => R.x0 + lx * sx;
  const Y = (ly: number): number => R.y1 - ly * sy;
  const base = 250;
  const full = 170;
  const top = 0.2; // słupek na całą wysokość = 20%
  const h = (r: number): number => (Math.min(r, top) / top) * full;
  const bars = [
    { key: 'mood', x: 100, r: rates.mood, color: 'blue' as Color, name: 'test Mooda' },
    { key: 'mw', x: 240, r: rates.mw, color: 'neutral' as Color, name: 'Mann–Whitney' },
  ];
  const items: BlockItem[] = bars.map((b) => ({ key: b.key, pos: [X(b.x), Y(base - h(b.r) / 2), 0], size: [64 * sx, Math.max(h(b.r), 0.5) * sy, 0.1], color: b.color, tags: [b.key] }));
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [X(0), Y(24), 0], text: 'fałszywe alarmy przy równych medianach', style: 'muted', anchor: 'left' },
    ...bars.map((b): LabelItem => ({ key: `p-${b.key}`, pos: [X(b.x), Y(base - h(b.r) - 14), 0], text: fmtPct(b.r, 1), style: 'value', anchor: 'center', tags: [b.key] })),
    ...bars.map((b): LabelItem => ({ key: `n-${b.key}`, pos: [X(b.x), Y(base + 18), 0], text: b.name, style: 'title', anchor: 'center', keepLit: true })),
    { key: 'prog', pos: [X(292), Y(base - h(alpha) - 12), 0], text: `próg ${fmtPct(alpha)}`, style: 'muted', anchor: 'left' },
  ];
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-baza`, series: [{ key: 'b', points: [[X(40), Y(base), 0], [X(340), Y(base), 0]], color: 'grid', width: 2 }, { key: 'p', points: [[X(40), Y(base - h(alpha)), 0.1], [X(296), Y(base - h(alpha)), 0.1]], color: 'ink', dashed: true, width: 2 }] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

// ───────────────────────────── dane Holu z remisami (pułapka 2, zadanie 3) ─────────────────────────────

export const HOL_BAND = { x0: -10, x1: 10, y0: -1.4, y1: 5.4 };
export const HOL_DOMAIN: [number, number] = [10, 15];
const TIE_FULL: Record<Ties, 'full' | 'soft' | 'tie'> = { below: 'soft', above: 'full', ignore: 'tie' };

/** Rzędy klocków (przed, po) na osi czasu klatki, linia na wspólnej medianie, tabela i wartość p pod osią. */
export function holActors(d: Data, ties: Ties, id = 'hol'): ActorSpec[] {
  const table = moodTable(d.before, d.after, ties);
  const p = moodP(table);
  const rows = dotRows({
    id,
    groups: [{ values: d.before, color: 'blue', name: 'przed' }, { values: d.after, color: 'orange', name: 'po' }],
    domain: HOL_DOMAIN,
    band: HOL_BAND,
    axisTitle: 'czas klatki (ms)',
    block: 0.3,
  });
  const soft: Color[] = ['blueSoft', 'orangeSoft'];
  const full: Color[] = ['blue', 'orange'];
  const actors = rows.actors.map((a): ActorSpec => {
    if (a.kind !== 'blocks') return a;
    const items = a.items.map((it) => {
      const m = /^[^\d]+(\d)-(\d+)$/.exec(String(it.key));
      if (!m) return it;
      const g = Number(m[1]);
      const v = (g === 0 ? d.before : d.after)[Number(m[2])];
      const kind = v > table.grand ? 'full' : v < table.grand ? 'soft' : TIE_FULL[ties];
      return { ...it, color: kind === 'full' ? full[g] : kind === 'soft' ? soft[g] : ('neutral' as Color) };
    });
    return { ...a, items } as BlocksSpec;
  });
  const mx = rows.x(table.grand);
  actors.push({ kind: 'lines', id: `${id}-mediana`, series: [{ key: 'm', points: [[mx, rows.axisY, 0.3], [mx, HOL_BAND.y1 + 0.1, 0.3]], color: 'ink', width: 3 }] });
  const tied = table.tied > 0 ? `, na medianie ${fmtInt(table.tied)}` : '';
  actors.push({
    kind: 'labels',
    id: `${id}-podpisy`,
    items: [
      { key: 'mediana', pos: [Math.max(-5, Math.min(5, mx)), HOL_BAND.y1 + 0.55, 0], text: `wspólna mediana ${fmtNum(table.grand, 2)} ms${tied}`, style: 'value', color: 'ink', anchor: 'center' },
      { key: 'wynik', pos: [HOL_BAND.x0, HOL_BAND.y0 - 2.1, 0], text: `przed ${fmtInt(table.up1)} / ${fmtInt(table.down1)}, po ${fmtInt(table.up2)} / ${fmtInt(table.down2)} · p = ${fmtP(p)}`, style: 'value', anchor: 'left' },
      { key: 'regula', pos: [HOL_BAND.x0, HOL_BAND.y0 - 2.9, 0], text: `remisy: ${TIES_LABEL[ties]}`, style: 'muted', anchor: 'left' },
    ],
  });
  return actors;
}

export const pct = (x: number, d = 0): string => fmtPct(x, d);
export const fx = (x: number, d = 2): string => fmtFixed(x, d);
