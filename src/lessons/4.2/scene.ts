/**
 * Lekcja 4.2 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec. Scena płaska (kamera ortograficzna wzdłuż z).
 *
 *   taśma      — klocki-stany w rzędach po 10 (niebieskie: dobieg; pomarańczowe: pętla i powtórka), numer na klocku;
 *   rachunek   — „stan × stan = kwadrat”, kwadrat cyfra po cyfrze, środkowe cyfry na tle w kolorze `accent`;
 *   graf       — 100 stanów wersji 2-cyfrowej: drzewa nad pętlami, wiersz = dobieg, linie do następnika;
 *   histogram  — liczba różnych stanów dla wszystkich ziaren 4-cyfrowych (koszyki co BIN), część kończąca w zerze
 *                na dole słupka (pomarańczowa), boty jako kulki nad wykresem.
 */
import { fmtCount, fmtInt, fmtNum } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import type { CycleInfo } from '../../stats/generators';
import { BIN, meanPlaces, pad, type DigitStats, type GraphLayout, type Hist, type StepTrace } from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const stanow = (n: number): string => fmtCount(n, 'stan', 'stany', 'stanów');
export const ziaren = (n: number): string => fmtCount(n, 'ziarno', 'ziarna', 'ziaren');
export const krokow = (n: number): string => fmtCount(n, 'krok', 'kroki', 'kroków');
export const botow = (n: number): string => fmtCount(n, 'bot', 'boty', 'botów');
export const cyfr = (n: number): string => fmtCount(n, 'cyfra', 'cyfry', 'cyfr');
/** „tak” / „nie”. */
export const yesNo = (b: boolean): string => (b ? 'tak' : 'nie');

// ───────────────────────────── kamery ─────────────────────────────

/** Kamera płaska: zadana szerokość widoku (jednostki sceny), wysokość z proporcji obszaru. */
export function flatCam(area: PixelArea, viewWidth: number, cy = 0): CameraSpec {
  return { mode: 'ortho', position: [0, cy, 30], target: [0, cy, 0], viewHeight: (viewWidth * area.H) / area.W, viewWidth };
}
export const VIEW_W = 24;
export const CAM_STEPS = flatCam(SCENE_AREA.kroki, VIEW_W);
export const CAM_TRAP = flatCam(SCENE_AREA.pulapki, VIEW_W);
export const CAM_TASK = flatCam(SCENE_AREA.zadania, VIEW_W);

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, ...extra });

// ───────────────────────────── taśma ─────────────────────────────

export const TAPE = { cols: 10, dx: 2.2, dy: 1.4, h: 1.0 };
/** Najwięcej komórek na taśmie (6 rzędów); dłuższy ciąg — początek, rząd „pominięto”, koniec. */
export const TAPE_ROWS = 6;
const HEAD_ROWS = 4;

export const cellWidth = (digits: number): number => (digits <= 2 ? 1.2 : digits <= 4 ? 1.8 : 2.05);

/** Położenie komórki numer `slot` (rząd po rzędzie, od lewej) przy górnym rzędzie na wysokości `top`. */
export function slotPos(slot: number, top: number): Vec3 {
  const col = slot % TAPE.cols;
  const row = Math.floor(slot / TAPE.cols);
  return [(col - (TAPE.cols - 1) / 2) * TAPE.dx, top - row * TAPE.dy, 0];
}

export interface TapeCell {
  /** Numer stanu w ciągu (0 = ziarno); powtórka ma numer sequence.length. */
  index: number;
  value: number;
  kind: 'dobieg' | 'petla' | 'powtorka';
  slot: number;
}

/** Komórki taśmy dla ciągu: wszystkie stany i powtórka; za długi ciąg — początek i koniec. */
export function tapeCells(o: CycleInfo, shown?: number): { cells: TapeCell[]; skipped: number } {
  const seq = o.sequence;
  const all = [...seq, o.firstRepeat ?? seq[seq.length - 1]];
  const kindOf = (i: number): TapeCell['kind'] => (i >= seq.length ? 'powtorka' : i >= o.tailLength ? 'petla' : 'dobieg');
  const cap = TAPE_ROWS * TAPE.cols;
  const limit = shown ?? all.length;
  if (all.length <= cap) {
    return { cells: all.slice(0, limit).map((value, i) => ({ index: i, value, kind: kindOf(i), slot: i })), skipped: 0 };
  }
  const head = HEAD_ROWS * TAPE.cols;
  const tail = (TAPE_ROWS - HEAD_ROWS - 1) * TAPE.cols;
  const cells: TapeCell[] = [];
  for (let i = 0; i < head; i++) cells.push({ index: i, value: all[i], kind: kindOf(i), slot: i });
  for (let k = 0; k < tail; k++) {
    const i = all.length - tail + k;
    cells.push({ index: i, value: all[i], kind: kindOf(i), slot: head + TAPE.cols + k });
  }
  return { cells: cells.filter((c) => c.index < limit), skipped: all.length - head - tail };
}

const cellColor = (k: TapeCell['kind']): Color => (k === 'dobieg' ? 'blueSoft' : 'orangeSoft');
const cellTags = (k: TapeCell['kind']): string[] => ['tasma', k === 'dobieg' ? 'dobieg' : k === 'petla' ? 'petla' : 'powtorka'];

export interface TapeOptions {
  digits: number;
  top: number;
  /** Krycie poszczególnych komórek (animacja pojawiania się). */
  opacity?(c: TapeCell): number;
  /** Położenie podpisu komórki (animacja wjazdu). */
  labelPos?(c: TapeCell): Vec3 | undefined;
}

/** Aktory taśmy: klocki 'tasma' i podpisy 'tasma-podpisy'; plus podpis rzędu „pominięto”. */
export function tapeActors(cells: TapeCell[], skipped: number, o: TapeOptions): ActorSpec[] {
  const w = cellWidth(o.digits);
  const blocks: BlockItem[] = cells.map((c) => ({
    key: `c${c.index}`,
    pos: slotPos(c.slot, o.top),
    size: [w, TAPE.h, 0.2],
    color: cellColor(c.kind),
    opacity: o.opacity?.(c) ?? 1,
    tags: cellTags(c.kind),
    info: `${c.kind === 'powtorka' ? 'powtórka' : `stan numer ${fmtInt(c.index)}`}: ${pad(c.value, o.digits)}`,
  }));
  const labels: LabelItem[] = cells.map((c) => {
    const at = o.labelPos?.(c) ?? slotPos(c.slot, o.top);
    return label(`c${c.index}`, [at[0], at[1], 0.3], pad(c.value, o.digits), { opacity: o.opacity?.(c) ?? 1, tags: cellTags(c.kind) });
  });
  if (skipped > 0) {
    const at = slotPos(HEAD_ROWS * TAPE.cols, o.top);
    labels.push(label('pominieto', [0, at[1], 0.3], `… pominięto ${stanow(skipped)} …`, { style: 'muted' }));
  }
  return [
    { kind: 'blocks', id: 'tasma', shape: 'box', items: blocks },
    { kind: 'labels', id: 'tasma-podpisy', items: labels },
  ];
}

/** Dolny brzeg taśmy (środek ostatniego zajętego rzędu). */
export const tapeBottom = (top: number, rows: number): number => top - (rows - 1) * TAPE.dy;
export const rowsOf = (cells: TapeCell[]): number => (cells.length === 0 ? 1 : Math.floor(Math.max(...cells.map((c) => c.slot)) / TAPE.cols) + 1);

// ───────────────────────────── rachunek jednego kroku ─────────────────────────────

export const CALC = { square: 8.4, digits: 7.0, middle: 5.6, dx: 0.75 };

export interface CalcLook {
  /** Krycie wiersza „stan × stan = kwadrat”. */
  square: number;
  /** Krycie cyfr kwadratu; zera dopisane z przodu — osobno. */
  digits: number;
  zeros: number;
  /** Podświetlenie środka (krycie tła i kolor cyfr od 0,5). */
  middle: number;
  /** Krycie podpisu „środek: …”. */
  result: number;
}

export const CALC_FULL: CalcLook = { square: 1, digits: 1, zeros: 1, middle: 1, result: 1 };

/** Położenie cyfry numer i kwadratu (2 × digits cyfr) w wierszu rachunku. */
export const digitPos = (i: number, n: number, y: number = CALC.digits): Vec3 => [(i - (n - 1) / 2) * CALC.dx, y, 0.3];

/** Rachunek „kwadrat → zapis z zerami → środek” nad taśmą (aktory 'rachunek' i 'rachunek-tlo'). */
export function calcActors(t: StepTrace, digits: number, look: CalcLook, top = 0): ActorSpec[] {
  const n = t.squareText.length;
  const lit = look.middle >= 0.5;
  const items: LabelItem[] = [
    label('kw', [0, top + CALC.square, 0.3], `${pad(t.state, digits)} × ${pad(t.state, digits)} = ${fmtInt(t.square)}`, { style: 'value', opacity: look.square, tags: ['kwadrat'] }),
  ];
  for (let i = 0; i < n; i++) {
    const added = i < t.zeros;
    const mid = i >= t.cutFrom && i < t.cutFrom + digits;
    items.push(
      label(`d${i}`, digitPos(i, n, top + CALC.digits), t.squareText[i], {
        style: 'value',
        color: lit && mid ? 'accent' : added ? 'orange' : undefined,
        opacity: added ? look.zeros : look.digits,
        tags: mid ? ['zapis', 'srodek'] : ['zapis'],
      }),
    );
  }
  items.push(label('wynik', [0, top + CALC.middle, 0.3], `środek: ${pad(t.next, digits)}`, { style: 'value', color: 'accent', opacity: look.result, tags: ['srodek'] }));
  const x0 = digitPos(t.cutFrom, n)[0] - CALC.dx / 2;
  const width = digits * CALC.dx;
  return [
    {
      kind: 'plane',
      id: 'rachunek-tlo',
      center: [x0 + width / 2, top + CALC.digits, -0.1],
      size: [width, 1.0],
      normal: 'z',
      color: 'accent',
      opacity: 0.22 * look.middle,
      tags: ['srodek'],
    },
    { kind: 'labels', id: 'rachunek', items },
  ];
}

// ───────────────────────────── graf przejść ─────────────────────────────

export interface GraphFrame {
  /** Odstęp kolumn i wierszy. */
  dx: number;
  dy: number;
  /** Wysokość wiersza pętli (dobieg 0). */
  bottom: number;
}

export const GRAPH_STEPS: GraphFrame = { dx: 0.95, dy: 1.2, bottom: -8.4 };

export function nodePos(L: GraphLayout, x: number, f: GraphFrame): Vec3 {
  const n = L.nodes[x];
  return [(n.col + 0.5 - L.width / 2) * f.dx, f.bottom + n.depth * f.dy, 0];
}

/**
 * Aktory grafu: klocki 'graf', linie 'graf-linie', podpisy 'graf-podpisy'. `path` — stany ciągu do podświetlenia
 * (kolor `accent`), `next` — następnik każdego stanu.
 */
export function graphActors(L: GraphLayout, next: ArrayLike<number>, zero: ArrayLike<number>, f: GraphFrame, path: ReadonlySet<number> = new Set()): ActorSpec[] {
  const onCycle = new Set(L.cycles.flat());
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const series: LineSeries[] = [];
  const w = f.dx * 0.8;
  const h = f.dy * 0.5;
  for (const node of L.nodes) {
    const p = nodePos(L, node.x, f);
    const cyc = onCycle.has(node.x);
    const lit = path.has(node.x);
    const tags = ['graf', cyc ? 'petla' : 'dobieg', zero[node.x] ? 'zero' : 'inne', ...(lit ? ['moje'] : [])];
    blocks.push({
      key: `g${node.x}`,
      pos: p,
      size: [w, h, 0.2],
      color: lit ? 'accent' : cyc ? 'orangeSoft' : 'blueSoft',
      tags,
      info: `stan ${pad(node.x, 2)} → ${pad(next[node.x], 2)}; dobieg ${fmtInt(node.depth)}`,
    });
    labels.push(label(`g${node.x}`, [p[0], p[1], 0.3], pad(node.x, 2), { tags }));
    if (!cyc) {
      const q = nodePos(L, next[node.x], f);
      const both = lit && path.has(next[node.x]);
      series.push({ key: `e${node.x}`, points: [[p[0], p[1] - h / 2, -0.05], [q[0], q[1] + h / 2, -0.05]], color: both ? 'accent' : 'muted', width: both ? 3 : 1.5, tags: both ? ['moje'] : ['graf'] });
    }
  }
  // pętle pod wierszem dobiegu 0: kółko pod stanem stałym, łuk między stanami pętli dłuższej
  for (const c of L.cycles) {
    const lit = c.some((x) => path.has(x));
    const color: Color = lit ? 'accent' : 'orange';
    if (c.length === 1) {
      const p = nodePos(L, c[0], f);
      const r = h * 0.55;
      const cy = p[1] - h / 2 - r;
      series.push({ key: `p${c[0]}`, points: Array.from({ length: 17 }, (_, k) => [p[0] + r * Math.sin((k / 16) * 2 * Math.PI), cy + r * Math.cos((k / 16) * 2 * Math.PI), -0.05] as Vec3), color, width: 2, tags: ['petla'] });
    } else {
      const xs = c.map((x) => nodePos(L, x, f)[0]);
      const lo = Math.min(...xs);
      const hi = Math.max(...xs);
      const y = nodePos(L, c[0], f)[1] - h / 2;
      const depth = h * 1.1;
      series.push({ key: `p${c[0]}`, points: Array.from({ length: 17 }, (_, k) => [lo + ((hi - lo) * k) / 16, y - depth * Math.sin((Math.PI * k) / 16), -0.05] as Vec3), color, width: 2, tags: ['petla'] });
    }
  }
  return [
    { kind: 'lines', id: 'graf-linie', series },
    { kind: 'blocks', id: 'graf', shape: 'box', items: blocks },
    { kind: 'labels', id: 'graf-podpisy', items: labels },
  ];
}

// ───────────────────────────── histogram ─────────────────────────────

export const HIST = { x0: -9.4, x1: 10.6, y0: -7.2, h: 11.6, maxY: 0.6, botsY: 6.4, botStep: 0.42, botSize: 0.36 };

export interface BotMark {
  seed: number;
  distinct: number;
  zero: boolean;
}

/** Górna granica osi pionowej: najbliższa „ładna” kreska nad najwyższym słupkiem. */
export function histTop(h: Hist): number {
  const max = Math.max(...h.counts);
  const ticks = niceTicks(0, max, 4);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : max;
  return Math.ceil(max / step) * step;
}

/** Aktory histogramu (osie, słupki, kreska średniej, najdłuższe ziarno, boty). */
export function histActors(st: DigitStats, h: Hist, bots: BotMark[]): ActorSpec[] {
  const xMax = h.bins * BIN;
  const yMax = histTop(h);
  const X = (v: number): number => HIST.x0 + (v / xMax) * (HIST.x1 - HIST.x0);
  const Y = (c: number): number => (c / yMax) * HIST.h;
  const bw = ((HIST.x1 - HIST.x0) / h.bins) * 0.88;
  const bars: BlockItem[] = [];
  h.counts.forEach((c, k) => {
    const z = h.zeros[k];
    const xc = X((k + 0.5) * BIN);
    const range = `${fmtInt(k * BIN)}–${fmtInt((k + 1) * BIN - 1)} różnych stanów`;
    if (z > 0) bars.push({ key: `z${k}`, pos: [xc, HIST.y0 + Y(z) / 2, 0], size: [bw, Y(z), 0.2], color: 'orange', tags: ['ziarna', 'zero'], info: `${range}: ${ziaren(z)} kończy w zerze` });
    if (c - z > 0) bars.push({ key: `b${k}`, pos: [xc, HIST.y0 + Y(z) + Y(c - z) / 2, 0], size: [bw, Y(c - z), 0.2], color: 'blue', tags: ['ziarna', 'inne'], info: `${range}: ${ziaren(c - z)} kończy w innej pętli` });
  });
  // boty: kulki nad wykresem, ułożone w stosy, gdy stoją za blisko siebie
  const levels: number[][] = [];
  const botItems: BlockItem[] = [...bots]
    .map((b, i) => ({ b, i }))
    .sort((p, q) => p.b.distinct - q.b.distinct || p.i - q.i)
    .map(({ b, i }) => {
      const x = X(b.distinct);
      let lv = 0;
      while ((levels[lv] ?? []).some((u) => Math.abs(u - x) < HIST.botStep)) lv++;
      (levels[lv] ??= []).push(x);
      return {
        key: `bot${i}`,
        pos: [x, HIST.botsY + lv * HIST.botStep, 0.1] as Vec3,
        size: HIST.botSize,
        color: (b.zero ? 'orange' : 'blue') as Color,
        tags: ['boty', b.zero ? 'boty-zero' : 'boty-inne'],
        info: `bot ${fmtInt(i + 1)}: ziarno ${pad(b.seed, 4)}, ${stanow(b.distinct)}${b.zero ? ', kończy w zerze' : ''}`,
      };
    });
  const xm = X(st.mean);
  const top = HIST.y0 + HIST.h;
  const lines: LineSeries[] = [
    { key: 'max', points: [[X(st.max), HIST.y0 + Y(h.counts[h.bins - 1]) + 0.1, 0.15], [X(st.max), HIST.maxY - 0.4, 0.15]], color: 'ink', width: 1.5, tags: ['max'] },
    { key: 'srednia', points: [[xm, HIST.y0, 0.15], [xm, top + 0.2, 0.15]], color: 'accent', width: 2.5, dashed: true, tags: ['srednia'] },
  ];
  const labels: LabelItem[] = [
    label('srednia', [xm + 0.15, top + 0.05, 0.3], `średnio ${fmtNum(st.mean, meanPlaces(st.digits))}`, { style: 'value', color: 'accent', anchor: 'left', tags: ['srednia'] }),
    label('max', [X(st.max) + 0.1, HIST.maxY, 0.3], `najwięcej: ${fmtInt(st.max)} (ziarno ${pad(st.argmax[0], st.digits)})`, { style: 'normal', anchor: 'right', tags: ['max'] }),
    label('boty', [HIST.x0 - 0.2, HIST.botsY, 0.3], 'boty', { style: 'muted', anchor: 'right', tags: ['boty'] }),
  ];
  return [
    { kind: 'axis', id: 'os-x', from: [HIST.x0, HIST.y0, 0], to: [HIST.x1, HIST.y0, 0], ticks: axisTicks([0, xMax], 6, fmtInt), title: `liczba różnych stanów przed powtórką (koszyki co ${fmtInt(BIN)})` },
    { kind: 'axis', id: 'os-y', from: [HIST.x0, HIST.y0, 0], to: [HIST.x0, top, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'ziarna', grid: { dir: [1, 0, 0], length: HIST.x1 - HIST.x0 } },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'boty', shape: 'sphere', items: botItems },
    { kind: 'lines', id: 'histogram-linie', series: lines },
    { kind: 'labels', id: 'histogram-podpisy', items: labels },
  ];
}

// ───────────────────────────── pułapka: słupki na skali logarytmicznej ─────────────────────────────

export const LOGBARS = { x0: -6.2, x1: 10.6, top: 4.4, gap: 3.4, bar: 0.9, decades: 6 };

export interface LogBarRow {
  name: string;
  states: number;
  mean: number;
}

/** Dwa słupki na wiersz: liczba stanów (niebieski) i średnia liczba różnych stanów (pomarańczowy). Oś logarytmiczna. */
export function logBarActors(rows: LogBarRow[], ticks: ReturnType<typeof axisTicks>, meanText: (r: LogBarRow) => string): ActorSpec[] {
  const X = (v: number): number => LOGBARS.x0 + (Math.log10(v) / LOGBARS.decades) * (LOGBARS.x1 - LOGBARS.x0);
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  rows.forEach((r, g) => {
    const y = LOGBARS.top - g * LOGBARS.gap;
    const ys = y + LOGBARS.bar * 0.55;
    const ym = y - LOGBARS.bar * 0.55;
    const ws = X(r.states) - LOGBARS.x0;
    const wm = X(r.mean) - LOGBARS.x0;
    blocks.push(
      { key: `s${g}`, pos: [LOGBARS.x0 + ws / 2, ys, 0], size: [ws, LOGBARS.bar, 0.2], color: 'blueSoft', tags: ['stany'], info: `${r.name}: ${stanow(r.states)}` },
      { key: `m${g}`, pos: [LOGBARS.x0 + wm / 2, ym, 0], size: [wm, LOGBARS.bar, 0.2], color: 'orange', tags: ['srednia'], info: `${r.name}: ${meanText(r)}` },
    );
    labels.push(
      label(`n${g}`, [LOGBARS.x0 - 0.3, y, 0.3], r.name, { style: 'title', anchor: 'right', keepLit: true }),
      label(`s${g}`, [LOGBARS.x0 + ws - 0.2, ys, 0.3], `stanów: ${fmtInt(r.states)}`, { anchor: 'right', tags: ['stany'] }),
      label(`m${g}`, [LOGBARS.x0 + wm + 0.2, ym, 0.3], meanText(r), { anchor: 'left', color: 'orange', tags: ['srednia'] }),
    );
  });
  const axisY = LOGBARS.top - (rows.length - 1) * LOGBARS.gap - 1.5;
  return [
    { kind: 'axis', id: 'os-log', from: [LOGBARS.x0, axisY, 0], to: [LOGBARS.x1, axisY, 0], ticks, title: 'liczba stanów (skala logarytmiczna)' },
    { kind: 'blocks', id: 'slupki-log', shape: 'box', items: blocks },
    { kind: 'labels', id: 'slupki-log-podpisy', items: labels },
  ];
}
