/**
 * LEKCJA 2.8 „Ile jest sposobów, żeby przetasować sesje?” — silnia, „n po k”, trójkąt Pascala.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe, liczenie (silnia, wybory, BigInt), dane ze świata, drogi kulek,
 *   scene.ts   — układy w pikselach, rzędy klocków, trójkąt Pascala, wspólny zestaw aktorów,
 *   lesson.ts  — stan, sześć kroków, obraz i animacje (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + tło ze świata (czasy klatki 6 sesji, wynik testu dokładnego) + drogi kulek z kroku 4.
 * Wszystkie liczby kontrolne to rachunek ze stałych model.ts — nie zależą od ziarna.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, krotnie, verbFor } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { AxisSpec, BlockItem, FormulaTerm, LabelItem, Lesson, LineSeries, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BALLS,
  BIG_GROUPS,
  BIG_TOP,
  CHECKS_EXP,
  EXAMPLE_ORDER,
  EXAMPLE_SET,
  FAST_EXP,
  GROUP,
  N6,
  QUEUE_BIG,
  QUEUE_N,
  STEP_ORDER,
  STREAM_BALLS,
  YEAR_S,
  binOf,
  combinations,
  drawPaths,
  drawSessions,
  factorial,
  falling,
  fallingFactors,
  fmtBig,
  fmtCountShort,
  fmtSci,
  maskOf,
  nChooseK,
  orderings,
  pascalRow,
  pow10,
  sciParts,
  splitsBig,
  splitsByCount,
  stepNo,
  type StepId,
} from './model';
import {
  GRID,
  SPLITS,
  binWalls,
  bottomLabel,
  boxSeries,
  frameFor,
  gridColumn,
  gridHeaders,
  groupAt,
  groupMid,
  groupTop,
  label,
  pascalGeo,
  pathPoints,
  pegItems,
  rowItems,
  sName,
  scene,
  setText,
  splitColumn,
  splitItems,
  titleLabel,
  type Parts,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Średnie czasy klatki S1…S6 (ms); S1–S3 „przed”, S4–S6 „po”. */
  frame: number[];
  /** Ile z 20 przydziałów daje różnicę „po − przed” co najmniej tak niską jak prawdziwa. */
  extreme: number;
  /** Krok 4: decyzje kulek (BALLS × N6; 1 = w prawo). Wcześniej null. */
  paths: number[] | null;
}

export const PREDICT_PICK = '2.8-p-wybory';

// ───────────────────────────── stałe obrazu i tekstów ─────────────────────────────

const FR = frameFor(SCENE_AREA.kroki);
const QUEUE = orderings(Array.from({ length: QUEUE_N }, (_, i) => i));
const COMBOS = combinations(N6, GROUP);
const ORDERS = COMBOS.map((c) => orderings(c));
const EX_IDX = COMBOS.findIndex((c) => c.join() === EXAMPLE_SET.join());
const REAL_SET = Array.from({ length: GROUP }, (_, i) => GROUP + i);
const REAL_IDX = COMBOS.findIndex((c) => c.join() === REAL_SET.join());
const SPLITS6 = splitsByCount(N6);
const ROW6 = pascalRow(N6);
const ROW5 = pascalRow(N6 - 1);
const MID = GROUP;
const PG = pascalGeo(SCENE_AREA.kroki, N6, { top: 104, bottom: 160 });
const BIN_DEPTH = 64;

const ORDERED = falling(N6, GROUP);
const IN_GROUP = factorial(GROUP);
const PICKS = nChooseK(N6, GROUP);
const ALL_SPLITS = 2 ** N6;
const Q_COUNT = factorial(QUEUE_N);
const BIG_COUNT = factorial(QUEUE_BIG);
const BIG_B = splitsBig(BIG_TOP);
const BIG_YEARS = Number(BIG_B) / 10 ** FAST_EXP / YEAR_S;
/** Ten sam rachunek przy zwykłej prędkości (10⁷ na sekundę), jak 10 + 10 i 20 + 20 w „Po co”. */
const BIG_YEARS_SLOW = Number(BIG_B) / 10 ** CHECKS_EXP / YEAR_S;
/** Ile razy szybszy jest „miliard na sekundę” od zwykłego komputera. */
const FAST_RATIO = 10 ** (FAST_EXP - CHECKS_EXP);
const MID_G = BIG_GROUPS[2];
const MID_HOURS = Number(splitsBig(MID_G)) / 10 ** CHECKS_EXP / 3600;
const SMALL_G = BIG_GROUPS[1];
const SMALL_S = Number(splitsBig(SMALL_G)) / 10 ** CHECKS_EXP;

const prz = (n: number): string => fmtCount(n, 'przydział', 'przydziały', 'przydziałów');
const rzad = (n: number): string => fmtCount(n, 'rząd', 'rzędy', 'rzędów');
const krok = (id: StepId): string => fmtInt(stepNo(id));
const mul = (xs: readonly number[]): string => xs.map(fmtInt).join(' × ');
const term = (label: string, value: number, text = fmtInt(value), tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const product = (labels: string[], xs: number[], tag?: string): Array<string | FormulaTerm> => xs.flatMap((x, i) => [...(i > 0 ? ['×'] : []), term(labels[i], x, fmtInt(x), tag)]);
const groupName = (g: number): string => `${fmtInt(g)} + ${fmtInt(g)}`;
const PO = '„po”';
const PRZED = '„przed”';

// ───────────────────────────── obrazy ─────────────────────────────

function questionScene(s: State): SceneSpec {
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [titleLabel(FR, `Arena: ${fmtInt(N6)} sesji — ${fmtInt(GROUP)} przed wdrożeniem, ${fmtInt(GROUP)} po`)];
  for (let i = 0; i < N6; i++) {
    const x = FR.area.W / 2 + (i - (N6 - 1) / 2) * 92;
    const po = i >= GROUP;
    const [px, py] = FR.at(x, 290);
    blocks.push({ key: `w-${i}`, pos: [px, py, 0], size: [62 * FR.u, 62 * FR.u, 0.2], color: po ? 'orange' : 'blue', tags: [po ? 'po' : 'przed'], info: `${sName(i)}: ${fmtNum(s.frame[i], 1)} ms` });
    labels.push(label(FR, `s-${i}`, x, 290, sName(i), { style: 'value', color: 'ink' }));
    labels.push(label(FR, `ms-${i}`, x, 336, `${fmtFixed(s.frame[i], 1)} ms`, { style: 'muted', anchor: 'top' }));
  }
  const cx = (a: number, b: number): number => FR.area.W / 2 + ((a + b) / 2 - (N6 - 1) / 2) * 92;
  labels.push(label(FR, 'g-przed', cx(0, GROUP - 1), 240, 'przed', { style: 'title', color: 'blue', anchor: 'bottom' }));
  labels.push(label(FR, 'g-po', cx(GROUP, N6 - 1), 240, 'po', { style: 'title', color: 'orange', anchor: 'bottom' }));
  return scene(FR, { blocks, labels, caption: 'Klocek to sesja; pod nim średni czas klatki. Kolor to etykieta: niebieski — przed wdrożeniem, pomarańczowy — po.' });
}

const Q_COLS = [310, 400, 490];
const qRowY = (r: number): number => 136 + r * 72;

function queueParts(): Parts {
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [titleLabel(FR, `kolejka do serwera: ${fmtCount(Q_COUNT, 'ustawienie', 'ustawienia', 'ustawień')}`)];
  for (let i = 0; i < QUEUE_N; i++) {
    const y = 230 + i * 80;
    const [x, yy] = FR.at(100, y);
    blocks.push({ key: `w-${i}`, pos: [x, yy, 0], size: [54 * FR.u, 54 * FR.u, 0.2], color: 'neutral', info: `${sName(i)} czeka` });
    labels.push(label(FR, `s-${i}`, 100, y, sName(i), { style: 'value', color: 'ink' }));
  }
  labels.push(label(FR, 'czeka', 100, 190, 'czekają', { style: 'muted', anchor: 'bottom' }));
  Q_COLS.forEach((x, p) => labels.push(label(FR, `m-${p}`, x, 100, `miejsce ${fmtInt(p + 1)}`, { style: 'muted', anchor: 'bottom', keepLit: true })));
  QUEUE.forEach((order, r) => {
    order.forEach((sess, p) => {
      const [x, y] = FR.at(Q_COLS[p], qRowY(r));
      blocks.push({ key: `q${r}-${p}`, pos: [x, y, 0], size: [54 * FR.u, 50 * FR.u, 0.2], color: 'neutral', tags: ['kolejka'], info: `ustawienie ${fmtInt(r + 1)}: ${order.map(sName).join(' → ')}` });
      labels.push(label(FR, `q${r}-${p}`, Q_COLS[p], qRowY(r), sName(sess), { style: 'normal', color: 'ink' }));
    });
  });
  labels.push(bottomLabel(FR, `${mul(fallingFactors(QUEUE_N, QUEUE_N))} = ${fmtCount(Q_COUNT, 'ustawienie', 'ustawienia', 'ustawień')}`, { tags: ['kolejka'] }));
  return { blocks, labels, caption: 'Każdy rząd to jedno ustawienie trzech sesji w kolejce: kto pierwszy, drugi, trzeci.' };
}

/** Rzędy po zwinięciu (krok 2 i 6): jeden rząd na zbiór 3 sesji „po”, w środku swojej grupy. */
function collapsedBlocks(info?: (i: number) => string): BlockItem[] {
  return COMBOS.flatMap((set, idx) => {
    const { c, g } = groupAt(idx);
    const m = maskOf(set);
    const items = rowItems(FR, `r${m}`, N6, m, { x0: gridColumn(FR, c).x0, y: groupMid(g), pitch: GRID.pitch, w: GRID.w, h: GRID.h, tags: [`grupa-${idx}`] });
    return idx === REAL_IDX && info ? items.map((b, i) => ({ ...b, info: info(i) })) : items;
  });
}

/** Ramka wokół rzędu grupy idx (po zwinięciu albo wokół całej grupy). */
function groupBox(idx: number, whole: boolean, opacity = 1, key = 'ramka'): LineSeries {
  const { c, g } = groupAt(idx);
  const { x0 } = gridColumn(FR, c);
  const x1 = x0 + (N6 - 1) * GRID.pitch;
  const y0 = whole ? groupTop(g) : groupMid(g);
  const y1 = whole ? groupTop(g) + (GRID.rows - 1) * GRID.rowPitch : groupMid(g);
  return boxSeries(FR, key, x0 - 14, y0 - 10, x1 + 14, y1 + 10, opacity);
}

function pickParts(): Parts {
  return {
    blocks: collapsedBlocks(),
    frames: [groupBox(EX_IDX, false)],
    labels: [titleLabel(FR, `${fmtInt(GROUP)} z ${fmtInt(N6)} sesji jako ${PO}: każdy rząd to jeden przydział`), ...gridHeaders(FR, N6), bottomLabel(FR, `${fmtInt(ORDERED)} / ${fmtInt(IN_GROUP)} = ${prz(PICKS)}`, { tags: ['po'] })],
    caption: `Pomarańczowe klocki: sesje ${PO}, niebieskie: ${PRZED}. W ramce przydział ${setText(EXAMPLE_SET)}.`,
  };
}

function splitParts(): Parts {
  const labels: LabelItem[] = [titleLabel(FR, `wszystkie podziały ${fmtInt(N6)} sesji na przed i po: ${fmtInt(ALL_SPLITS)}`)];
  const bottomY = SPLITS.top + (ROW6[MID] - 1) * SPLITS.rowPitch;
  SPLITS6.forEach((masks, k) => {
    const { cx } = splitColumn(FR, k, N6);
    labels.push(label(FR, `kh-${k}`, cx, SPLITS.top - 12, `po: ${fmtInt(k)}`, { style: 'muted', anchor: 'bottom', keepLit: true }));
    labels.push(label(FR, `kn-${k}`, cx, bottomY + 22, fmtInt(masks.length), { style: 'value', anchor: 'top', color: k === MID ? 'orange' : 'ink', tags: [`kol-${k}`] }));
  });
  labels.push(bottomLabel(FR, `z dokładnie ${fmtInt(GROUP)} sesjami ${PO}: ${fmtInt(PICKS)} z ${fmtInt(ALL_SPLITS)}`, { tags: [`kol-${MID}`] }));
  const { cx } = splitColumn(FR, MID, N6);
  return {
    blocks: splitItems(FR, SPLITS6, N6),
    frames: [boxSeries(FR, 'ramka', cx - 46, SPLITS.top - 30, cx + 46, bottomY + 14)],
    labels,
    caption: `Kolumna = liczba sesji ${PO} w podziale. W ramce podziały ${groupName(GROUP)}, czyli przydziały z kroku ${krok('wybor')}.`,
  };
}

/** Liczby dróg przy kołkach (rząd r widoczny z kryciem op(r)). */
function pegLabels(op: (r: number) => number = () => 1): LabelItem[] {
  const out: LabelItem[] = [];
  for (let r = 0; r < N6; r++) {
    const row = pascalRow(r);
    for (let j = 0; j <= r; j++) {
      const [x, y] = PG.peg(r, j);
      out.push(label(FR, `n-${r}-${j}`, x, y, fmtInt(row[j]), { style: 'value', color: 'ink', opacity: op(r), tags: r === N6 - 1 && (j === MID - 1 || j === MID) ? ['nad-srodkiem'] : [] }));
    }
  }
  return out;
}

function binLabels(op = 1): LabelItem[] {
  const out: LabelItem[] = [];
  const y = PG.bin(0)[1] + BIN_DEPTH;
  for (let j = 0; j <= N6; j++) {
    const x = PG.bin(j)[0];
    out.push(label(FR, `b-${j}`, x, y + 6, fmtInt(ROW6[j]), { style: 'value', anchor: 'top', color: j === MID ? 'orange' : 'ink', opacity: op, tags: j === MID ? ['srodek'] : ['koszyk'] }));
    out.push(label(FR, `bp-${j}`, x, y + 32, `po: ${fmtInt(j)}`, { style: 'muted', anchor: 'top', opacity: op, keepLit: true }));
  }
  return out;
}

/** Punkty drogi kulki b (px) z przesunięciem, z końcem na stosie w koszyku. */
function ballPoints(paths: readonly number[], b: number): Array<[number, number]> {
  const bits = paths.slice(b * N6, (b + 1) * N6);
  const dx = (b - (BALLS - 1) / 2) * 3;
  const pts = pathPoints(PG, bits).map(([x, y]) => [x + dx, y] as [number, number]);
  const bin = binOf(paths, b, N6);
  let stack = 0;
  for (let i = 0; i < b; i++) if (binOf(paths, i, N6) === bin) stack++;
  pts[pts.length - 1] = [PG.bin(bin)[0] + dx, PG.bin(0)[1] + BIN_DEPTH - 8 - stack * 13];
  return pts;
}

/** Ślad kulki do postępu s ∈ [0, 1] i jej położenie. */
function ballTrace(paths: readonly number[], b: number, s: number): { series: LineSeries[]; pos: [number, number] } {
  const pts = ballPoints(paths, b);
  const bits = paths.slice(b * N6, (b + 1) * N6);
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = lens.reduce((a, c) => a + c, 0);
  let left = s * total;
  const series: LineSeries[] = [];
  let pos = pts[0];
  for (let i = 0; i < lens.length; i++) {
    if (left <= 0) break;
    const f = Math.min(1, left / lens[i]);
    const end: [number, number] = [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)];
    const color = i === 0 ? 'neutral' : bits[i - 1] ? 'orange' : 'blue';
    series.push({ key: `d${b}-${i}`, points: [[...FR.at(...pts[i]), 0.1], [...FR.at(...end), 0.1]], color, width: 3, tags: [i === 0 ? 'start' : bits[i - 1] ? 'po' : 'przed'] });
    pos = end;
    left -= lens[i];
  }
  return { series, pos };
}

const ballItem = (b: number, pos: [number, number]): BlockItem => ({ key: `kulka-${b}`, pos: [...FR.at(...pos), 0.3], size: 13 * FR.u, color: 'accent', info: `kulka ${fmtInt(b + 1)}` });

function triangleParts(s: State, extra: { pegOp?: (r: number) => number; balls?: number[]; labelOp?: number } = {}): Parts {
  const paths = s.paths ?? [];
  const series: LineSeries[] = [];
  const balls: BlockItem[] = [];
  const progress = extra.balls ?? Array.from({ length: BALLS }, () => 1);
  if (paths.length) {
    progress.forEach((p, b) => {
      if (p <= 0) return;
      const t = ballTrace(paths, b, p);
      series.push(...t.series);
      balls.push(ballItem(b, t.pos));
    });
  }
  const op = extra.labelOp ?? 1;
  return {
    pegs: pegItems(FR, PG),
    balls,
    paths: [...binWalls(FR, PG, BIN_DEPTH), ...series],
    labels: [
      titleLabel(FR, `drogi kulki: ${fmtCount(N6, 'decyzja', 'decyzje', 'decyzji')} lewo albo prawo`),
      label(FR, 'lewo', 16, 44, `w lewo = ${PRZED} (niebieski ślad)`, { style: 'normal', color: 'blue', anchor: 'left', opacity: op, keepLit: true }),
      label(FR, 'prawo', 16, 66, `w prawo = ${PO} (pomarańczowy ślad)`, { style: 'normal', color: 'orange', anchor: 'left', opacity: op, keepLit: true }),
      ...pegLabels(extra.pegOp),
      ...binLabels(op),
      bottomLabel(FR, `do koszyka „${fmtInt(MID)} razy w prawo”: ${fmtInt(ROW6[MID])} z ${fmtCount(ALL_SPLITS, 'drogi', 'dróg', 'dróg')}`, { tags: ['srodek'], opacity: op }),
    ],
    caption: 'Liczba przy kołku: iloma drogami kulka może do niego dojść. Liczba pod koszykiem: iloma drogami do niego wpada.',
  };
}

// oś logarytmiczna kroku 5
const AX = { x: 120, bottom: 556, top: 96, max: 24, xs: [232, 344, 456, 568], lineEnd: 652 };
const axY = (e: number): number => AX.bottom - (e / AX.max) * (AX.bottom - AX.top);
const log10Big = (b: bigint): number => {
  const { mant, exp } = sciParts(b);
  return exp + Math.log10(mant);
};

function logAxis(op = 1): AxisSpec {
  const ticks = Array.from({ length: AX.max + 1 }, (_, e) => ({ t: e / AX.max, ...(e % 4 === 0 ? { label: e === 0 ? fmtInt(1) : pow10(e) } : {}) }));
  return { kind: 'axis', id: 'os', from: [...FR.at(AX.x, AX.bottom), 0], to: [...FR.at(AX.x, AX.top), 0], ticks, tickDir: [-1, 0, 0], title: 'liczba przydziałów', opacity: op };
}

function bigParts(): Parts {
  const balls: BlockItem[] = [];
  const labels: LabelItem[] = [titleLabel(FR, 'przydziały g + g na osi logarytmicznej')];
  BIG_GROUPS.forEach((g, i) => {
    const b = splitsBig(g);
    const y = axY(log10Big(b));
    const x = AX.xs[i];
    balls.push({ key: `p-${g}`, pos: [...FR.at(x, y), 0.3], size: 14 * FR.u, color: 'orange', tags: [`g-${g}`], info: `${groupName(g)}: ${fmtBig(b)}` });
    labels.push(label(FR, `pv-${g}`, x, y - 10, fmtCountShort(b), { style: 'value', anchor: 'bottom', tags: [`g-${g}`] }));
    labels.push(label(FR, `pg-${g}`, x, AX.bottom + 26, groupName(g), { style: 'muted', anchor: 'top', keepLit: true }));
  });
  const ly = axY(CHECKS_EXP);
  labels.push(label(FR, 'linia', AX.lineEnd, ly - 6, `komputer: ok. ${pow10(CHECKS_EXP)} przydziałów na sekundę`, { style: 'normal', anchor: 'bottom', keepLit: true }));
  labels[labels.length - 1].anchor = 'right';
  labels[labels.length - 1].pos = [...FR.at(AX.lineEnd, ly - 16), 0.4];
  return {
    balls,
    axis: logAxis(),
    paths: [{ key: 'linia', points: [[...FR.at(AX.x, ly), 0.1], [...FR.at(AX.lineEnd, ly), 0.1]], color: 'neutral', width: 2, dashed: true, tags: ['linia'] }],
    labels,
    caption: 'Każda kreska osi to dziesięć razy więcej przydziałów. Przerywana linia: rząd wielkości tego, ile przydziałów komputer sprawdzi w sekundę.',
  };
}

function answerParts(s: State): Parts {
  return {
    blocks: collapsedBlocks((i) => `${sName(i)}: ${i >= GROUP ? 'po' : 'przed'}, ${fmtFixed(s.frame[i], 1)} ms`),
    frames: [groupBox(REAL_IDX, false)],
    labels: [
      titleLabel(FR, `${groupName(GROUP)}: ${prz(PICKS)}, w ramce prawdziwy`),
      ...gridHeaders(FR, N6),
      bottomLabel(FR, `najmniejszy możliwy wynik testu: ${fmtInt(1)} / ${fmtInt(PICKS)} = ${fmtFixed(1 / PICKS, 2)}`),
    ],
    caption: `W ramce prawdziwy przydział: ${setText(REAL_SET)} jako ${PO}. Najedź na jego klocki, żeby zobaczyć czasy klatki.`,
  };
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return questionScene(s);
    case 'kolejka':
      return scene(FR, queueParts());
    case 'wybor':
      return scene(FR, pickParts());
    case 'podzialy':
      return scene(FR, splitParts());
    case 'trojkat':
      return scene(FR, triangleParts(s));
    case 'duze':
      return scene(FR, bigParts());
    case 'odpowiedz':
      return scene(FR, answerParts(s));
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Obraz sprzed kroku gasnący: klocki i podpisy z kryciem × (1 − p), klucze podpisów z przedrostkiem. */
function fading(prev: SceneSpec, p: number): { blocks: BlockItem[]; labels: LabelItem[] } {
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (const a of prev.actors) {
    if (a.kind === 'blocks' && a.id === 'klocki') blocks.push(...a.items.map((b) => ({ ...b, key: `z-${b.key}`, opacity: (b.opacity ?? 1) * (1 - p) })));
    if (a.kind === 'labels') labels.push(...a.items.map((l) => ({ ...l, key: `z-${l.key}`, opacity: (l.opacity ?? 1) * (1 - p) })));
  }
  return { blocks: p >= 1 ? [] : blocks, labels: p >= 1 ? [] : labels };
}

const APPEAR = { from: 0.1, step: 0.013, len: 0.06 };

/** Rzędy „wyboru po kolei” w kroku 2, policzone raz: klocki w położeniu wyjściowym, cel zwijania i numery kolejności. */
const PICK_ROWS = COMBOS.flatMap((set, idx) => {
  const { c: col, g } = groupAt(idx);
  const { x0 } = gridColumn(FR, col);
  const m = maskOf(set);
  return ORDERS[idx].map((order, p) => {
    const yFrom = groupTop(g) + p * GRID.rowPitch;
    const info = `wybór po kolei: ${order.map(sName).join(' → ')}`;
    return {
      idx,
      p,
      yFrom,
      yTo: groupMid(g),
      items: rowItems(FR, p === 0 ? `r${m}` : `o${m}-${p}`, N6, m, { x0, y: yFrom, pitch: GRID.pitch, w: GRID.w, h: GRID.h, info, tags: [`grupa-${idx}`] }),
      nums: idx === EX_IDX ? order.map((sess, q) => label(FR, `nr-${p}-${q}`, x0 + sess * GRID.pitch, yFrom, fmtInt(q + 1), { style: 'muted', color: 'ink' })) : [],
    };
  });
});
/** Obraz sprzed kroku 2 (kolejka) — stały, liczony raz. */
const QUEUE_VIEW = scene(FR, queueParts());
const COLLAPSE = { from: 0.62, to: 0.92 };

/** Krok 2: pojawia się 120 rzędów „wybór po kolei” (20 grup po 6), potem każda grupa zwija się do jednego rzędu. */
function pickFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const old = fading(QUEUE_VIEW, phase(t, 0, APPEAR.from));
  const c = ease(phase(t, COLLAPSE.from, COLLAPSE.to));
  const blocks: BlockItem[] = [...old.blocks];
  const labels: LabelItem[] = [...old.labels];
  const numOp = 1 - phase(t, COLLAPSE.from - 0.06, COLLAPSE.from);
  for (const row of PICK_ROWS) {
    const a = phase(t, APPEAR.from + row.idx * APPEAR.step, APPEAR.from + row.idx * APPEAR.step + APPEAR.len);
    if (a <= 0) continue;
    const dy = lerp(row.yFrom, row.yTo, c) - row.yFrom;
    const op = row.p === 0 ? a : a * (1 - c);
    for (const it of row.items) blocks.push({ ...it, pos: [it.pos[0], it.pos[1] - dy * FR.u, 0], opacity: op });
    if (row.idx === EX_IDX && t < COLLAPSE.from) for (const l of row.nums) labels.push({ ...l, pos: [l.pos[0], l.pos[1] - dy * FR.u, l.pos[2]], opacity: a * numOp });
  }
  const head = phase(t, APPEAR.from, APPEAR.from + 0.1);
  const exA = phase(t, APPEAR.from + EX_IDX * APPEAR.step, APPEAR.from + EX_IDX * APPEAR.step + APPEAR.len);
  const frames = c < 1 ? [groupBox(EX_IDX, true, exA * (1 - c), 'ramka-grupa')] : [];
  frames.push(groupBox(EX_IDX, false, c, 'ramka'));
  const shown = t < COLLAPSE.from ? ORDERED : PICKS;
  labels.push(
    { ...titleLabel(FR, t < COLLAPSE.from ? `wybór po kolei: ${rzad(ORDERED)}, po ${fmtInt(IN_GROUP)} na każdy zbiór` : `zwijamy grupy: ${rzad(PICKS)}`), opacity: head },
    ...gridHeaders(FR, N6, head),
  );
  return scene(FR, {
    blocks,
    frames,
    labels,
    caption: t < COLLAPSE.from ? `Grupa w ramce: zbiór ${setText(EXAMPLE_SET)} wybrany na ${fmtCount(IN_GROUP, 'sposób', 'sposoby', 'sposobów')}; liczby na klockach to kolejność wskazania.` : `Rzędy jednej grupy to ten sam przydział — zostaje ${prz(shown)}.`,
  });
}

const BALL_FROM = 0.45;
const PEG_FROM = 0.12;

/** Krok 4: kołki z liczbami dróg zapalają się rząd po rzędzie, potem kulki spadają jedna po drugiej. */
function triangleFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const old = fading(view(prev), phase(t, 0, PEG_FROM / 2));
  const rowLen = (BALL_FROM - PEG_FROM) / N6;
  const d = (1 - BALL_FROM) / BALLS;
  const parts = triangleParts(next, {
    pegOp: (r) => phase(t, PEG_FROM + r * rowLen, PEG_FROM + (r + 1) * rowLen),
    balls: Array.from({ length: BALLS }, (_, b) => phase(t, BALL_FROM + b * d, BALL_FROM + (b + 0.9) * d)),
    labelOp: phase(t, PEG_FROM, BALL_FROM),
  });
  const pegOp = phase(t, 0, PEG_FROM);
  return scene(FR, {
    ...parts,
    blocks: old.blocks,
    pegs: (parts.pegs ?? []).map((b) => ({ ...b, opacity: (b.opacity ?? 1) * pegOp })),
    labels: [...old.labels, ...(parts.labels ?? []).map((l) => (l.key === 'tytul' ? { ...l, opacity: phase(t, PEG_FROM / 2, PEG_FROM) } : l))],
    caption: t < BALL_FROM ? 'Liczba przy kołku = suma dwóch liczb nad nim.' : 'Kulka na każdym kołku skręca w lewo albo w prawo.',
  });
}

// ───────────────────────────── predykcja ─────────────────────────────

const predictPick: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PICK,
  title: `ile przydziałów ${groupName(GROUP)}`,
  prompt: `Spośród ${fmtInt(N6)} sesji trzeba wybrać ${fmtInt(GROUP)}, które dostaną etykietę ${PO}; pozostałe będą ${PRZED}. **Na ile sposobów można to zrobić?** Wpisz liczbę.`,
  input: { type: 'number', min: 1, max: 1000, step: 1, format: prz },
  hints: [
    `Zacznij od wyboru po kolei: ile sesji możesz wskazać jako pierwszą, ile jako drugą, ile jako trzecią? Potem zapytaj, czy kolejność wskazania zmienia przydział.`,
    `Po kolei: ${mul(fallingFactors(N6, GROUP))} = ${fmtInt(ORDERED)}. Ale zbiór ${setText(EXAMPLE_SET)} da się wskazać w kilku kolejnościach — w ilu?`,
    `wybory po kolei = ${mul(fallingFactors(N6, GROUP))} = ${fmtInt(ORDERED)}; przestawienia w grupie = ${mul(fallingFactors(GROUP, GROUP))} = ${fmtInt(IN_GROUP)}; liczba przydziałów = ${fmtInt(ORDERED)} / ${fmtInt(IN_GROUP)} = ${fmtInt(PICKS)}.`,
  ],
  explanation: `Przy podziale na grupy liczy się tylko, które sesje są ${PO}, a nie kolejność ich wskazania — dlatego wybory po kolei dzielimy przez liczbę przestawień w grupie.`,
  reveal(answer) {
    const g = Math.round(Number(answer));
    const verdict = g === PICKS ? 'trafione' : Math.abs(g - PICKS) <= 4 ? 'blisko' : 'daleko';
    let comment: string;
    if (g === PICKS) comment = `Dokładnie: ${fmtInt(ORDERED)} wyborów po kolei, a każdy zbiór policzony ${fmtInt(IN_GROUP)} razy.`;
    else if (g === ORDERED) comment = `${fmtInt(ORDERED)} to wybory po kolei: każdy zbiór ${fmtInt(GROUP)} sesji policzony ${fmtInt(IN_GROUP)} razy, raz na każdą kolejność wskazania. Grupy na scenie zwinęły się właśnie dlatego.`;
    else if (g === N6 * GROUP) comment = `${fmtInt(g)} to ${fmtInt(N6)} × ${fmtInt(GROUP)}: tak, jakby każdą z ${fmtInt(GROUP)} sesji wybierać spośród wszystkich ${fmtInt(N6)}. Przy wyborze po kolei pula maleje, a na koniec trzeba podzielić przez przestawienia w grupie.`;
    else if (g === ALL_SPLITS) comment = `${fmtInt(ALL_SPLITS)} to wszystkie podziały bez ograniczenia liczebności (krok ${krok('podzialy')}). Test zachowuje ${groupName(GROUP)}, więc liczą się tylko przydziały z dokładnie ${fmtInt(GROUP)} sesjami ${PO}.`;
    else if (g * 2 === PICKS) comment = `${fmtInt(g)} to połowa — tak, jakby przydział i jego lustro (${PRZED} zamienione z ${PO}) były tym samym. Ale etykiety się różnią: ${setText(REAL_SET)} jako ${PO} to inny przydział niż jako ${PRZED}.`;
    else comment = `Policz rzędy na scenie: ${fmtInt(PICKS)} grup, w każdej ${rzad(IN_GROUP)} różniących się tylko kolejnością wskazania.`;
    return { truthText: prz(PICKS), verdict, comment };
  },
  samples: { correct: PICKS, wrong: ORDERED },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'kolejka',
    title: `Kolejka: ${fmtInt(QUEUE_N)} sesje na jeden serwer`,
    what: () =>
      `Sesje ${fmtList(Array.from({ length: QUEUE_N }, (_, i) => sName(i)))} czekają na jeden serwer. Pytamy, w jakiej kolejności mogą zostać obsłużone. Na pierwsze miejsce może trafić każda z ${fmtInt(QUEUE_N)}. Gdy pierwsza jest już wybrana, na drugie zostają ${fmtInt(QUEUE_N - 1)}, a na trzecie ${fmtInt(QUEUE_N - 2)}. Każdy rząd na scenie to jedno **ustawienie** (permutation), czyli kolejność: razem ${mul(fallingFactors(QUEUE_N, QUEUE_N))} = ${fmtInt(Q_COUNT)}.\n\nIloczyn wszystkich liczb od n w dół do 1 to [[silnia]] (factorial), zapisywana symbolem \`n!\` („n silnia”). Dla ${fmtInt(QUEUE_BIG)} sesji: ${mul(fallingFactors(QUEUE_BIG, QUEUE_BIG))} = ${fmtInt(BIG_COUNT)}.`,
    why: () =>
      `Mnożymy, bo każdy wybór na pierwsze miejsce otwiera osobną gałąź dalszych wyborów, a w każdej gałęzi jest tyle samo możliwości. To podstawowy klocek liczenia: z niego zbudujemy liczbę przydziałów etykiet. Silnia rośnie bardzo szybko — ${fmtInt(QUEUE_N)} sesje dają ${fmtInt(Q_COUNT)} ustawień, ${fmtInt(QUEUE_BIG)} sesji już ${fmtInt(BIG_COUNT)}.`,
    formulas: () => [
      {
        result: term(`ustawienia ${fmtInt(QUEUE_N)} sesji`, Q_COUNT, fmtInt(Q_COUNT), 'kolejka'),
        expr: product(fallingFactors(QUEUE_N, QUEUE_N).map((_, i) => `kandydaci na miejsce ${fmtInt(i + 1)}`), fallingFactors(QUEUE_N, QUEUE_N)),
        note: 'Najedź na wynik: podświetlą się wszystkie rzędy-ustawienia.',
      },
      {
        result: term(`ustawienia ${fmtInt(QUEUE_BIG)} sesji (${fmtInt(QUEUE_BIG)} silnia)`, BIG_COUNT),
        expr: product(fallingFactors(QUEUE_BIG, QUEUE_BIG).map((_, i) => `kandydaci na miejsce ${fmtInt(i + 1)}`), fallingFactors(QUEUE_BIG, QUEUE_BIG)),
      },
    ],
    apply: (s) => ({ ...s, phase: 'kolejka' }),
  },
  {
    id: 'wybor',
    title: `Wybór ${fmtInt(GROUP)} sesji do grupy ${PO}`,
    what: () =>
      `Wybieramy ${fmtInt(GROUP)} sesje do grupy ${PO} po kolei: pierwszą na ${fmtCount(N6, 'sposób', 'sposoby', 'sposobów')}, drugą na ${fmtInt(N6 - 1)}, trzecią na ${fmtInt(N6 - 2)} — razem ${mul(fallingFactors(N6, GROUP))} = ${fmtInt(ORDERED)} rzędów. Stały w ${fmtInt(PICKS)} grupach po ${fmtInt(IN_GROUP)}. Rzędy jednej grupy wyglądały tak samo, bo to ten sam zbiór wskazany w innej kolejności: w grupie w ramce, ${setText(EXAMPLE_SET)}, liczby na klockach pokazywały, która sesja była wskazana jako pierwsza, druga i trzecia — na przykład ${EXAMPLE_ORDER.map(sName).join(', ')}.\n\nKażdy zbiór ${fmtInt(GROUP)} sesji pojawia się tyle razy, ile jest ustawień ${fmtInt(GROUP)} sesji: ${mul(fallingFactors(GROUP, GROUP))} = ${fmtInt(IN_GROUP)}. Grupy zwinęły się do jednego rzędu: zostało ${fmtInt(ORDERED)} / ${fmtInt(IN_GROUP)} = ${prz(PICKS)}.`,
    why: () =>
      `Przy podziale na grupy kolejność wybierania nie ma znaczenia: liczy się tylko, które sesje są ${PO}. Dlatego wybory po kolei dzielimy przez liczbę przestawień w środku grupy. Wynik to [[liczba kombinacji]] (binomial coefficient), czytana „${fmtInt(N6)} po ${fmtInt(GROUP)}”. Wiemy już, ile przydziałów zachowuje liczebności ${groupName(GROUP)}; następny krok sprawdzi, jaka to część wszystkich możliwych podziałów.`,
    formulas: () => [
      { result: term('wybory po kolei', ORDERED), expr: product(fallingFactors(N6, GROUP).map((_, i) => `kandydaci na wybór ${fmtInt(i + 1)}`), fallingFactors(N6, GROUP)) },
      { result: term(`przestawienia w grupie (${fmtInt(GROUP)} silnia)`, IN_GROUP), expr: product(fallingFactors(GROUP, GROUP).map((_, i) => `kandydaci na miejsce ${fmtInt(i + 1)} w kolejności`), fallingFactors(GROUP, GROUP)) },
      {
        result: term(`liczba przydziałów („${fmtInt(N6)} po ${fmtInt(GROUP)}”)`, PICKS, fmtInt(PICKS), 'po'),
        expr: [term('wybory po kolei', ORDERED), '/', term('przestawienia w grupie', IN_GROUP)],
        note: 'Każdy przydział był policzony tyle razy, ile jest kolejności wskazania jego sesji.',
      },
    ],
    predict: predictPick,
    apply: (s) => ({ ...s, phase: 'wybor' }),
    animate: { duration: 7, frame: pickFrame, lead: `Wybieramy ${fmtInt(GROUP)} sesje do grupy ${PO} po kolei i wypisujemy każdy taki wybór jako rząd.` },
  },
  {
    id: 'podzialy',
    title: 'Ile to ze wszystkich podziałów',
    what: () =>
      `Gdyby każda sesja mogła dostać dowolną etykietę, niezależnie od innych, każda miałaby dwie możliwości, a podziałów byłoby ${Array.from({ length: N6 }, () => fmtInt(2)).join(' × ')} = ${fmtInt(ALL_SPLITS)}. Na scenie stoją wszystkie, ułożone w kolumny według liczby sesji ${PO}: od ${fmtInt(0)} do ${fmtInt(N6)}. Liczby rzędów w kolumnach: ${fmtList(ROW6.map(fmtInt))}. ${fmtInt(PICKS)} przydziałów z kroku ${krok('wybor')} stoi w kolumnie „po: ${fmtInt(MID)}”, w ramce.`,
    why: () =>
      `Test permutacyjny zachowuje liczebności grup: ${verbFor(GROUP, 'była', 'były', 'było')} ${fmtCount(GROUP, 'sesja', 'sesje', 'sesji')} przed i ${fmtInt(GROUP)} po, więc każdy przydział też ma ${groupName(GROUP)}. Liczy się tylko kolumna w ramce, a pozostałe ${fmtCount(ALL_SPLITS - PICKS, 'podział', 'podziały', 'podziałów')} ${verbFor(ALL_SPLITS - PICKS, 'odpada', 'odpadają', 'odpada')}. Liczby rzędów w kolumnach to „${fmtInt(N6)} po k” dla k od ${fmtInt(0)} do ${fmtInt(N6)}. Następny krok pokaże, jak je dostać bez wypisywania.`,
    formulas: () => [
      { result: term('wszystkie podziały', ALL_SPLITS), expr: product(Array.from({ length: N6 }, (_, i) => `etykiety dla ${sName(i)}`), Array.from({ length: N6 }, () => 2)) },
      {
        result: term('suma kolumn', ALL_SPLITS),
        expr: ROW6.flatMap((v, k) => [...(k > 0 ? ['+'] : []), term(`kolumna „po: ${fmtInt(k)}”`, v, fmtInt(v), `kol-${k}`)]),
      },
      {
        result: term(`część z dokładnie ${fmtInt(GROUP)} sesjami ${PO}`, PICKS / ALL_SPLITS, fmtFixed(PICKS / ALL_SPLITS, 2)),
        expr: [term(`przydziały ${groupName(GROUP)}`, PICKS, fmtInt(PICKS), `kol-${MID}`), '/', term('wszystkie podziały', ALL_SPLITS)],
      },
    ],
    apply: (s) => ({ ...s, phase: 'podzialy' }),
  },
  {
    id: 'trojkat',
    title: 'Trójkąt Pascala: drogi kulki',
    what: (s) => {
      const bins = Array.from({ length: BALLS }, (_, b) => binOf(s.paths ?? [], b, N6));
      return `Kulka spada przez ${fmtInt(N6)} rzędów kołków i na każdym skręca w lewo albo w prawo. Decyzja numer i to etykieta sesji Si: w prawo — ${PO} (pomarańczowy ślad), w lewo — ${PRZED} (niebieski ślad). Każda droga to więc jeden podział ${fmtInt(N6)} sesji. Liczba przy kołku mówi, iloma drogami kulka może do niego dojść, a liczba pod koszykiem — iloma do niego wpada. Do koszyka „${fmtInt(MID)} razy w prawo” prowadzi ${fmtInt(ROW6[MID])} dróg, tyle samo, ile przydziałów w kroku ${krok('wybor')}.\n\nNa scenie ${verbFor(BALLS, 'spadła', 'spadły', 'spadło')} ${fmtCount(BALLS, 'kulka', 'kulki', 'kulek')}; liczby skrętów w prawo: ${fmtList(bins.map(fmtInt))}.`;
    },
    why: () =>
      `Do kołka można dojść tylko z dwóch kołków nad nim: z lewego (skręt w prawo) albo z prawego (skręt w lewo). Dlatego liczba przy kołku to suma dwóch liczb nad nim — tak powstaje [[trójkąt Pascala]] (Pascal's triangle). Liczy wybory bez wzoru: rzędy liczymy od zera (kołek na szczycie to rząd ${fmtInt(0)}), więc koszyki to rząd ${fmtInt(N6)}: ${fmtList(ROW6.map(fmtInt))} — te same liczby co kolumny w kroku ${krok('podzialy')}. Te koszyki wrócą w lekcji 3.2 jako rozkład dwumianowy na desce Galtona.`,
    formulas: () => [
      {
        result: term(`drogi do koszyka „po: ${fmtInt(MID)}”`, ROW6[MID], fmtInt(ROW6[MID]), 'srodek'),
        expr: [term('kołek nad nim z lewej', ROW5[MID - 1], fmtInt(ROW5[MID - 1]), 'nad-srodkiem'), '+', term('kołek nad nim z prawej', ROW5[MID], fmtInt(ROW5[MID]), 'nad-srodkiem')],
      },
      {
        result: term('wszystkie drogi', ALL_SPLITS),
        expr: ROW6.flatMap((v, k) => [...(k > 0 ? ['+'] : []), term(`koszyk „po: ${fmtInt(k)}”`, v, fmtInt(v), k === MID ? 'srodek' : 'koszyk')]),
        note: `Tyle samo co wszystkich podziałów w kroku ${krok('podzialy')}: każda droga to jeden podział.`,
      },
    ],
    apply: (s, env) => ({ ...s, phase: 'trojkat', paths: drawPaths(env.rng(STREAM_BALLS), BALLS, N6) }),
    animate: { duration: 7, frame: triangleFrame, lead: `Kulka spada przez ${fmtInt(N6)} rzędów kołków; na każdym skręca w lewo albo w prawo.` },
  },
  {
    id: 'duze',
    title: 'Duże grupy',
    what: () =>
      `Ta sama metoda dla większych grup: gdy w każdej grupie jest g sesji, przydziałów jest „(2 × g) po g” — na przykład ${fmtInt(SMALL_G)} + ${fmtInt(SMALL_G)} to „${fmtInt(2 * SMALL_G)} po ${fmtInt(SMALL_G)}”. Na osi logarytmicznej każda kreska to dziesięć razy więcej. ${groupName(BIG_GROUPS[0])} daje ${fmtBig(splitsBig(BIG_GROUPS[0]))}, ${groupName(SMALL_G)} — ${fmtBig(splitsBig(SMALL_G))}, ${groupName(MID_G)} — ${fmtBig(splitsBig(MID_G))} (ok. ${fmtSci(splitsBig(MID_G), 1)}), a ${groupName(BIG_TOP)} — ${fmtBig(BIG_B)}, czyli ok. ${fmtSci(BIG_B, 1)}.\n\nPrzerywana linia to rząd wielkości tego, ile przydziałów zwykły komputer sprawdzi w sekundę: ok. ${pow10(CHECKS_EXP)}. Przy ${groupName(BIG_TOP)} nawet miliard (${pow10(FAST_EXP)}) sprawdzeń na sekundę trwałby ok. ${fmtNum(BIG_YEARS / 1e6, 1)} mln lat.`,
    why: () =>
      `Dla małych grup można wypisać wszystkie przydziały: ${groupName(SMALL_G)} komputer sprawdzi w ok. ${fmtFixed(SMALL_S, 2)} s. Przy ${groupName(MID_G)} to już ok. ${fmtNum(MID_HOURS, 1)} godziny, a przy ${groupName(BIG_TOP)} — ok. ${fmtInt(Math.round(BIG_YEARS_SLOW / 1e6))} mln lat (nawet ${krotnie(FAST_RATIO)} szybszy komputer potrzebowałby ok. ${fmtNum(BIG_YEARS / 1e6, 1)} mln lat). Dlatego lekcja 7.1 losuje kilka tysięcy przydziałów zamiast sprawdzać wszystkie: losowa próbka przydziałów wystarcza, żeby oszacować, jak często sam przypadek daje taką różnicę.`,
    formulas: () => [
      {
        result: term(`czas dla ${groupName(MID_G)} przy ${pow10(CHECKS_EXP)} na sekundę (godziny)`, MID_HOURS, fmtNum(MID_HOURS, 1), `g-${MID_G}`),
        expr: [term(`przydziały ${groupName(MID_G)}`, Number(splitsBig(MID_G)), fmtBig(splitsBig(MID_G)), `g-${MID_G}`), '/', '(', term('sprawdzenia na sekundę', 10 ** CHECKS_EXP, pow10(CHECKS_EXP), 'linia'), '×', term('sekundy w godzinie', 3600), ')'],
      },
      {
        result: term(`czas dla ${groupName(BIG_TOP)} przy ${pow10(FAST_EXP)} na sekundę (lata)`, BIG_YEARS, `ok. ${fmtNum(BIG_YEARS / 1e6, 1)} mln`, `g-${BIG_TOP}`),
        expr: [term(`przydziały ${groupName(BIG_TOP)}`, Number(BIG_B), fmtSci(BIG_B, 3), `g-${BIG_TOP}`), '/', '(', term('sprawdzenia na sekundę', 10 ** FAST_EXP, pow10(FAST_EXP)), '×', term('sekundy w roku', YEAR_S), ')'],
      },
    ],
    apply: (s) => ({ ...s, phase: 'duze' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const data =
        s.extreme === 1
          ? `W tych ${fmtInt(N6)} sesjach tak właśnie jest: żaden inny przydział nie daje różnicy tak niskiej.`
          : `W tych ${fmtInt(N6)} sesjach różnicę co najmniej tak niską ${verbFor(s.extreme, 'daje', 'dają', 'daje')} ${prz(s.extreme)} z ${fmtInt(PICKS)}, więc wynik testu to ${fmtInt(s.extreme)} / ${fmtInt(PICKS)} = ${fmtFixed(s.extreme / PICKS, 2)}.`;
      return `Odpowiedź na pytanie lekcji. Przy ${groupName(GROUP)} sesjach jest ${prz(PICKS)} — da się wypisać i sprawdzić każdy, to [[test permutacyjny]] (permutation test) w wersji dokładnej. Prawdziwy przydział (${setText(REAL_SET)} jako ${PO}) jest jednym z ${fmtInt(PICKS)}, w ramce. Jeśli tylko on daje tak niską różnicę „po − przed”, wynik testu to ${fmtInt(1)} / ${fmtInt(PICKS)} = ${fmtFixed(1 / PICKS, 2)} — mniej się nie da. ${data}\n\nPrzy ${groupName(BIG_TOP)} przydziałów jest ok. ${fmtSci(BIG_B, 3)} — trzeba losować.`;
    },
    why: () =>
      `Liczba przydziałów decyduje o metodzie. Gdy jest ich mało, test dokładny sprawdza wszystkie; gdy jest ich astronomicznie dużo, losujemy próbkę. Przy bardzo małych grupach wynik testu nie zejdzie poniżej „1 / liczba przydziałów” — przy ${groupName(GROUP)} to ${fmtFixed(1 / PICKS, 2)}, więc z tak małej próby nie da się uzyskać mocniejszego dowodu. W lekcji 7.1 test permutacyjny rozwinie się w pełni.`,
    formulas: (s) => [
      {
        result: term('najmniejszy możliwy wynik testu', 1 / PICKS, fmtFixed(1 / PICKS, 2)),
        expr: [term('jeden przydział (prawdziwy)', 1), '/', term('wszystkie przydziały', PICKS)],
      },
      {
        result: term('wynik testu na tych danych', s.extreme / PICKS, fmtFixed(s.extreme / PICKS, 2)),
        expr: [term('przydziały z różnicą co najmniej tak niską', s.extreme), '/', term('wszystkie przydziały', PICKS)],
        note: 'Test jednostronny: pytamy, czy po wdrożeniu klatka jest krótsza.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.8: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (test „przebieg domyślny”): prawdziwy przydział jest jedynym najbardziej skrajnym (1 z 20 — ilustracja zdania kroku 6; przy ok. 9% ziaren tak wychodzi), kulki w trzech różnych koszykach. */
export const DEFAULT_SEED_2_8 = 5;

const lesson: Lesson<State> = {
  id: '2.8',
  title: 'Ile jest sposobów, żeby przetasować sesje?',
  part: 2,
  level: 'pogłębienie',
  requires: ['2.2'],
  defaultSeed: DEFAULT_SEED_2_8,
  question: `W Arenie zebrano średnie czasy klatki z ${fmtInt(N6)} sesji: ${fmtInt(GROUP)} przed wdrożeniem nowego buildu i ${fmtInt(GROUP)} po. Test permutacyjny (lekcja 7.1) sprawdza, czy różnica między „po” a „przed” jest większa, niż mógłby dać sam przypadek: przydziela etykiety ${PRZED} i ${PO} na nowo. **Ile jest wszystkich różnych przydziałów — da się sprawdzić każdy, zamiast losować? A przy ${fmtInt(BIG_TOP)} sesjach przed i ${fmtInt(BIG_TOP)} po?**`,
  params: [],
  setup: (env) => ({ phase: 'pytanie', ...drawSessions(env), paths: null }),
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
