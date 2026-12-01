/**
 * LEKCJA 2.13 „Czy tłum spowalnia klatkę?" — rozkład łączny, brzegowy i warunkowy (docs/specs/2.13.md).
 *
 * Układ plików lekcji:
 *   model.ts   — tabela łączna świata, klatki z generatora Stacji, przekroje i średnie warunkowe,
 *   scene.ts   — podłoga z „górą" kolumn, ściany z brzegami, nóż i przekrój na ścianie przedniej,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica, traps.ts — pułapki, tasks.ts — zadania, sheet.ts — ściąga, glossary.ts — słownik.
 *
 * Stan = faza + surowe klatki z generatora (numer pola każdej klatki) dla świata zależnego i niezależnego.
 * Tryb dokładny: liczebności pól nie zależą od ziarna, od ziarna zależy kolejność klatek (krok 1).
 */
import { mixBlocks, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtPct, krotnie } from '../../engine/format';
import type { BlockItem, Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AVATARS,
  BIN_COND,
  BIN_MARGIN,
  CELL_FIRST,
  CELL_INDEP,
  DEP_TABLE,
  EDGES,
  FRAMES,
  INDEP_TABLE,
  K,
  KNIFE_FIRST,
  KNIFE_SECOND,
  MIDS,
  SLOW_BIN,
  SLOW_MS,
  STEP_ORDER,
  STREAM_INDEP,
  STREAM_MAIN,
  cellIndex,
  colSums,
  condMean,
  drawFrames,
  rowSums,
  section,
  shares,
  slowCount,
  stepNo,
  tally,
  total,
  type StepId,
  type Table,
} from './model';
import {
  COL_W,
  FRONT_LEFT,
  FRONT_ONE,
  FRONT_RIGHT,
  FRONT_Z,
  HALF,
  JOINT_H,
  WALL_H,
  avatarsAt,
  avatarsText,
  avatarsWith,
  BACK_Z,
  backItems,
  backLabels,
  backTitle,
  binColor,
  binText,
  floorItems,
  frameSeries,
  frontItems,
  frontTitle,
  frontValueLabels,
  pairTitle,
  klatek,
  knifeActor,
  label,
  mainScene,
  ms1,
  p2,
  sideItems,
  sideLabels,
  sideTitle,
  slotX,
  xOf,
  xOfMs,
  zOf,
  type FrontSlot,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Świat z lekcji: numer pola (a × 5 + b) każdej klatki, w kolejności z generatora. */
  frames: Uint8Array;
  /** Świat niezależny z tymi samymi brzegami (krok 7). */
  indep: Uint8Array;
}

export const PREDICT_SHAPE = '2.13-p-ksztalt';

function setup(env: Env): State {
  return {
    phase: 'pytanie',
    frames: drawFrames(DEP_TABLE, FRAMES, 'exact', env.rng(STREAM_MAIN)),
    indep: drawFrames(INDEP_TABLE, FRAMES, 'exact', env.rng(STREAM_INDEP)),
  };
}

/** Liczebności pól — liczone raz na tablicę klatek. */
const TALLY = new WeakMap<Uint8Array, number[]>();
function tableOf(frames: Uint8Array): number[] {
  let t = TALLY.get(frames);
  if (!t) {
    t = tally(frames);
    TALLY.set(frames, t);
  }
  return t;
}
export const depTable = (s: State): number[] => tableOf(s.frames);
export const indepTable = (s: State): number[] => tableOf(s.indep);

// ───────────────────────────── drobne rachunki do tekstów ─────────────────────────────

const krok = (id: StepId): string => fmtInt(stepNo(id));
const share = (t: Table, a: number, b: number): number => t[cellIndex(a, b)] / Math.max(1, total(t));
const rowShares = (t: Table, a: number): number[] => shares(section(t, 'awatary', a));
/** Wysokości przekroju: w liczebnościach (podziałka kolumn) albo przeskalowany (podziałka ścian). */
const countHeights = (t: Table, a: number): number[] => section(t, 'awatary', a).map((v) => (v / Math.max(1, total(t))) * JOINT_H);
const shareHeights = (t: Table, a: number): number[] => rowShares(t, a).map((p) => p * WALL_H);
/** Część klatek przekroju poniżej 20 ms (dwa pierwsze koszyki). */
const fastShare = (t: Table, a: number): number => rowShares(t, a)[0] + rowShares(t, a)[1];

// ───────────────────────────── obraz ─────────────────────────────

const ROW_DIM = 0.3;
const frontTags = (a: number) => (k: number): string[] => [`przekroj-${k}`, `pole-${a}-${k}`];
const frontInfo = (t: Table, a: number) => (k: number): string =>
  `${avatarsText(a)}, ${binText(k)}: ${klatek(section(t, 'awatary', a)[k])} z ${fmtInt(rowSums(t)[a])}, czyli ${p2(rowShares(t, a)[k])} przekroju`;
const COLORS = Array.from({ length: K }, (_, b) => binColor(b));

function sectionBars(t: Table, a: number, slot: FrontSlot, mode: 'liczby' | 'skala', extra: { z?: number; lift?: number; opacity?: number } = {}): BlockItem[] {
  return frontItems({
    key: `a${a}`,
    heights: mode === 'liczby' ? countHeights(t, a) : shareHeights(t, a),
    colors: COLORS,
    slot,
    tags: frontTags(a),
    info: frontInfo(t, a),
    ...extra,
  });
}

const maxOf = (xs: readonly number[]): number => xs.reduce((m, v) => Math.max(m, v), 0);

/** Podpisy pod dwoma przekrojami obok siebie. */
function pairTitles(texts: [string, string], opacity = 1): LabelItem[] {
  return [pairTitle('para-0', FRONT_LEFT, texts[0], opacity), pairTitle('para-1', FRONT_RIGHT, texts[1], opacity)];
}

function pairFrames(t: Table, opacity = 1) {
  return [frameSeries('l', FRONT_LEFT, maxOf(shareHeights(t, KNIFE_SECOND)), opacity), frameSeries('r', FRONT_RIGHT, maxOf(shareHeights(t, KNIFE_FIRST)), opacity)];
}

const dimRow = (rows: readonly number[]) => (a: number): number => (rows.includes(a) ? ROW_DIM : 1);

/** Pola z największą liczbą klatek (wszystkie przy remisie). */
function tallest(t: Table): { cells: Array<{ a: number; b: number }>; value: number } {
  const value = maxOf(t);
  const cells: Array<{ a: number; b: number }> = [];
  t.forEach((v, i) => {
    if (v === value) cells.push({ a: Math.floor(i / K), b: i % K });
  });
  return { cells, value };
}

const wallTitles = (): LabelItem[] => [backTitle(), sideTitle()];
const knifeZ = (a: number): number => zOf(a);

function viewMain(s: State): SceneSpec {
  const t = depTable(s);
  switch (s.phase) {
    case 'pytanie':
      return mainScene({
        floor: floorItems(t, { height: () => 0 }),
        labels: [],
        caption: `Podłoga z polami ${fmtInt(K)} × ${fmtInt(K)}: w prawo czas klatki, w głąb liczba awatarów w kadrze. Klatki jeszcze nie spadły.`,
      });
    case 'gora': {
      const c = CELL_FIRST;
      const h = share(t, c.a, c.b) * JOINT_H;
      return mainScene({
        floor: floorItems(t),
        labels: [label('pole', [xOf(c.b), h + 0.45, zOf(c.a)], klatek(t[cellIndex(c.a, c.b)]), { tags: [`pole-${c.a}-${c.b}`] })],
        caption: `Wysokość kolumny = liczba klatek w polu. Pomarańczowe kolumny: klatki dłuższe niż ${fmtInt(SLOW_MS)} ms, niebieskie: krótsze.`,
      });
    }
    case 'brzeg-czas':
      return mainScene({
        floor: floorItems(t),
        back: backItems(t),
        labels: [...backLabels(t), backTitle()],
        caption: 'Tylna ściana: suma każdej kolumny koszyków czasu, czyli zwykły histogram czasu klatki (w szansach).',
      });
    case 'brzeg-awatary':
      return mainScene({
        floor: floorItems(t),
        back: backItems(t),
        side: sideItems(t),
        labels: [...sideLabels(t), ...wallTitles()],
        caption: 'Boczna ściana: suma każdego rzędu, czyli histogram liczby awatarów w kadrze.',
      });
    case 'noz-4': {
      const a = KNIFE_FIRST;
      const hs = shareHeights(t, a);
      return mainScene({
        floor: floorItems(t, { opacity: dimRow([a]) }),
        back: backItems(t),
        side: sideItems(t),
        front: sectionBars(t, a, FRONT_ONE, 'skala'),
        lines: [frameSeries('one', FRONT_ONE, maxOf(hs))],
        knife: knifeActor('awatary', knifeZ(a)),
        labels: [...wallTitles(), ...frontValueLabels(`a${a}`, rowShares(t, a), hs, FRONT_ONE, p2), frontTitle(`przekrój: ${avatarsText(a)}`)],
        caption: `Nóż na rzędzie „${avatarsText(a)}”. Z przodu ten rząd przeskalowany do sumy 1 — ta sama podziałka co tylna ściana.`,
      });
    }
    case 'noz-0':
      return mainScene({
        floor: floorItems(t, { opacity: dimRow([KNIFE_SECOND]) }),
        back: backItems(t),
        side: sideItems(t),
        front: [...sectionBars(t, KNIFE_SECOND, FRONT_LEFT, 'skala'), ...sectionBars(t, KNIFE_FIRST, FRONT_RIGHT, 'skala')],
        lines: pairFrames(t),
        knife: knifeActor('awatary', knifeZ(KNIFE_SECOND)),
        labels: [...wallTitles(), ...pairTitles([avatarsText(KNIFE_SECOND), avatarsText(KNIFE_FIRST)])],
        caption: `Z przodu dwa przekroje przeskalowane do sumy 1: z lewej przy ${avatarsAt(KNIFE_SECOND)}, z prawej przy ${avatarsAt(KNIFE_FIRST)}.`,
      });
    case 'srednie':
      return meansScene(t);
    case 'niezalezny': {
      const ti = indepTable(s);
      const a = KNIFE_FIRST;
      const hs = shareHeights(ti, a);
      return mainScene({
        floor: floorItems(ti, { opacity: dimRow([a]) }),
        back: backItems(ti),
        side: sideItems(ti),
        front: sectionBars(ti, a, FRONT_ONE, 'skala'),
        lines: [frameSeries('one', FRONT_ONE, maxOf(hs))],
        knife: knifeActor('awatary', knifeZ(a)),
        labels: [...wallTitles(), ...frontValueLabels(`a${a}`, rowShares(ti, a), hs, FRONT_ONE, p2), frontTitle(`przekrój: ${avatarsText(a)} = brzeg`)],
        caption: 'Świat niezależny: te same ściany, ale każdy rząd ma ten sam kształt. Przekrój z przodu jest kopią tylnej ściany.',
      });
    }
    case 'odpowiedz': {
      const s0 = slowCount(t, KNIFE_SECOND);
      const s4 = slowCount(t, KNIFE_FIRST);
      return mainScene({
        floor: floorItems(t),
        back: backItems(t),
        side: sideItems(t),
        front: [...sectionBars(t, KNIFE_SECOND, FRONT_LEFT, 'skala'), ...sectionBars(t, KNIFE_FIRST, FRONT_RIGHT, 'skala')],
        lines: pairFrames(t),
        labels: [
          ...wallTitles(),
          ...pairTitles([`${avatarsText(KNIFE_SECOND)}: ${fmtPct(s0.slow / s0.all)} > ${fmtInt(SLOW_MS)} ms`, `${avatarsText(KNIFE_FIRST)}: ${fmtPct(s4.slow / s4.all)} > ${fmtInt(SLOW_MS)} ms`]),
        ],
        overlays: [answerTable(t)],
        caption: `Pomarańczowe słupki: klatki dłuższe niż ${fmtInt(SLOW_MS)} ms. W tabeli: tyle klatek jest w danych, a tyle byłoby, gdyby czas klatki nie zależał od awatarów.`,
      });
    }
  }
}

/** Oczekiwana liczba klatek „a awatarów i > 24 ms" przy niezależności (z szans wiersza i szansy wolnej klatki). */
function expectedSlow(t: Table, a: number): { rowP: number; slowP: number; value: number } {
  const n = Math.max(1, total(t));
  const rowP = rowSums(t)[a] / n;
  const slowP = colSums(t).slice(SLOW_BIN).reduce((x, v) => x + v, 0) / n;
  return { rowP, slowP, value: rowP * slowP * n };
}

function answerTable(t: Table) {
  const rows = [KNIFE_SECOND, KNIFE_FIRST].map((a) => {
    const e = expectedSlow(t, a);
    return {
      header: `${avatarsText(a)} i > ${fmtInt(SLOW_MS)} ms`,
      cells: [
        { text: fmtInt(slowCount(t, a).slow), tag: `wolne-${a}`, strong: true },
        { text: fmtInt(e.value), tag: `oczekiwane-${a}` },
      ],
    };
  });
  return { kind: 'table' as const, id: 'oczekiwane', title: 'Klatki w polu', placement: 'corner' as const, columns: ['', 'w danych', 'gdyby niezależne'], rows };
}

/** Wysokość kulki średniej warunkowej (nad najwyższym przekrojem). */
const MEAN_Y = 5.1;

function meansScene(t: Table): SceneSpec {
  const n = total(t);
  const means = AVATARS.map((a) => condMean(section(t, 'awatary', a), 'awatary'));
  const all = colSums(t).reduce((x, v, b) => x + v * MIDS[b], 0) / Math.max(1, n);
  const pts = AVATARS.map((a) => [xOfMs(means[a]), MEAN_Y, zOf(a)] as [number, number, number]);
  const wallY = maxOf(colSums(t)) / Math.max(1, n) * WALL_H + 0.4;
  return mainScene({
    floor: floorItems(t, { height: (a, b) => rowShares(t, a)[b] * WALL_H }),
    back: backItems(t),
    side: sideItems(t),
    lines: [{ key: 'srednie', points: pts, color: 'accent', width: 2.5, tags: ['srednie'] }],
    means: [
      ...AVATARS.map((a) => ({ key: `m-${a}`, pos: pts[a], size: 0.4, color: 'accent' as const, tags: ['srednie', `srednia-${a}`], info: `średni czas klatki przy ${avatarsAt(a)}: ${ms1(means[a])}` })),
      { key: 'm-all', pos: [xOfMs(all), wallY, BACK_Z] as [number, number, number], size: 0.4, color: 'accent', tags: ['srednia-calosc'], info: `średni czas wszystkich klatek: ${ms1(all)}` },
    ],
    labels: [
      ...AVATARS.map((a) => label(`sr-${a}`, [HALF + 0.3, 0.2, zOf(a)], ms1(means[a]), { anchor: 'left', color: 'accent', tags: [`srednia-${a}`] })),
      label('sr-all', [xOfMs(all) + 0.35, wallY, BACK_Z],`całość: ${ms1(all)}`, { anchor: 'left', color: 'accent', style: 'muted', tags: ['srednia-calosc'] }),
    ],
    caption: 'Każdy rząd podłogi przeskalowany do sumy 1: pięć przekrojów obok siebie. Kulki: średni czas klatki w każdym przekroju; liczby po prawej stronie rzędów.',
  });
}

function view(s: State): SceneSpec {
  return viewMain(s);
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: klatki spadają w kolejności z generatora, kolumny rosną. */
function fallFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const k = Math.round(phase(t, 0, 0.92) * next.frames.length);
  const part = tally(next.frames, k);
  const n = next.frames.length;
  return mainScene({
    floor: floorItems(DEP_TABLE, { height: (a, b) => (part[cellIndex(a, b)] / n) * JOINT_H }),
    labels: [label('licznik', [xOf(0), 3.4, zOf(0)], `${fmtInt(k)} z ${klatek(n)}`, { style: 'muted', anchor: 'left' })],
    caption: 'Klatki spadają na pola podłogi.',
  });
}

/** Kawałki ściany zaczynają na swoich kolumnach podłogi (ta sama wysokość, ten sam klucz). */
function piecesOnFloor(wall: BlockItem[], t: Table): BlockItem[] {
  const n = Math.max(1, total(t));
  return wall.map((it) => {
    const [, aStr, bStr] = String(it.key).split('-');
    const a = Number(aStr);
    const b = Number(bStr);
    const h = (t[cellIndex(a, b)] / n) * JOINT_H;
    return { ...it, pos: [xOf(b), h / 2, zOf(a)], size: [COL_W, h, COL_W], color: binColor(b) };
  });
}

/** Kroki 2 i 3: kolumny zsuwają się na ścianę (tylną albo boczną). */
function projectFrame(which: 'tyl' | 'bok') {
  return (prev: State, next: State, t: number): SceneSpec => {
    if (t <= 0) return view(prev);
    if (t >= 1) return view(next);
    const tb = depTable(next);
    const p = phase(t, 0, 0.85);
    const fade = phase(t, 0.85, 1);
    const target = which === 'tyl' ? backItems(tb) : sideItems(tb);
    const moving = mixBlocks(piecesOnFloor(target, tb), target, p);
    return mainScene({
      floor: floorItems(tb),
      back: which === 'tyl' ? moving : backItems(tb),
      side: which === 'bok' ? moving : [],
      labels: which === 'tyl' ? [...backLabels(tb, fade), backTitle(fade)] : [...sideLabels(tb, fade), backTitle(), sideTitle(fade)],
      caption: which === 'tyl' ? 'Kolumny zsuwają się w głąb, wzdłuż osi awatarów, na tylną ścianę.' : 'Kolumny zsuwają się w lewo, wzdłuż osi czasu, na boczną ścianę.',
    });
  };
}

/** Wysokość, na którą wycięty rząd unosi się nad podłogę (nad najwyższą kolumną). */
const LIFT = 3.4;

/**
 * Przelot wyciętego rzędu: uniesienie nad podłogę, przelot na ścianę przednią (w liczebnościach), przeskalowanie.
 * Zwraca klocki przekroju w chwili t ∈ [t0, 1].
 */
function flyingRow(tb: Table, a: number, slot: FrontSlot, t: number, t0: number): BlockItem[] {
  const span = 1 - t0;
  const at = (x: number): number => t0 + span * x;
  const onFloor = sectionBars(tb, a, { cx: 0, pitch: (xOf(1) - xOf(0)), width: COL_W }, 'liczby', { z: zOf(a) });
  const lifted = sectionBars(tb, a, { cx: 0, pitch: xOf(1) - xOf(0), width: COL_W }, 'liczby', { z: zOf(a), lift: LIFT });
  const landed = sectionBars(tb, a, slot, 'liczby');
  const scaled = sectionBars(tb, a, slot, 'skala');
  if (t < at(0.2)) return mixBlocks(onFloor, lifted, phase(t, at(0), at(0.2)));
  if (t < at(0.6)) return mixBlocks(lifted, landed, phase(t, at(0.2), at(0.6)));
  if (t < at(0.7)) return landed;
  return mixBlocks(landed, scaled, phase(t, at(0.7), at(1)));
}

/** Krok 4: nóż jedzie na rząd, rząd unosi się i ląduje z przodu — najpierw w liczbach klatek, potem przeskalowany. */
function knifeFirstFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const tb = depTable(next);
  const a = KNIFE_FIRST;
  const T0 = 0.3;
  const kz = -HALF - 0.4 + (knifeZ(a) + HALF + 0.4) * phase(t, 0, T0);
  const dim = 1 - (1 - ROW_DIM) * phase(t, T0, T0 + 0.15);
  const front = t < T0 ? [] : flyingRow(tb, a, FRONT_ONE, t, T0);
  const counts = section(tb, 'awatary', a);
  const landedAt = T0 + 0.6 * (1 - T0);
  const scaleAt = T0 + 0.7 * (1 - T0);
  const countsOp = t < landedAt ? 0 : 1 - phase(t, scaleAt, scaleAt + 0.08);
  const sharesOp = phase(t, 0.92, 1);
  const hs = shareHeights(tb, a);
  return mainScene({
    floor: floorItems(tb, { opacity: (r) => (r === a ? dim : 1) }),
    back: backItems(tb),
    side: sideItems(tb),
    front,
    lines: [frameSeries('one', FRONT_ONE, maxOf(hs), sharesOp)],
    knife: knifeActor('awatary', kz, 0.22 * phase(t, 0, 0.1)),
    labels: [
      ...wallTitles(),
      ...(countsOp > 0.01 ? counts.map((v, k) => label(`fc-${k}`, [slotX(FRONT_ONE, k), Math.max(0.03, countHeights(tb, a)[k]) + 0.35, FRONT_Z], fmtInt(v), { style: 'muted', opacity: countsOp })) : []),
      ...frontValueLabels(`a${a}`, rowShares(tb, a), hs, FRONT_ONE, p2, sharesOp),
    ],
    caption: t < T0 ? 'Nóż przesuwa się wzdłuż osi awatarów.' : t < scaleAt ? 'Wycięty rząd ląduje na przedniej ścianie — w liczbach klatek.' : 'Przeskalowanie: każdy słupek dzielimy przez liczbę klatek w przekroju.',
  });
}

/** Krok 5: nóż jedzie do drugiego rzędu, pierwszy przekrój przesuwa się w prawo, drugi ląduje z lewej. */
function knifeSecondFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const tb = depTable(next);
  const T0 = 0.3;
  const m = phase(t, 0, T0);
  const kz = knifeZ(KNIFE_FIRST) + (knifeZ(KNIFE_SECOND) - knifeZ(KNIFE_FIRST)) * m;
  const first = mixBlocks(sectionBars(tb, KNIFE_FIRST, FRONT_ONE, 'skala'), sectionBars(tb, KNIFE_FIRST, FRONT_RIGHT, 'skala'), m);
  const second = t < T0 ? [] : flyingRow(tb, KNIFE_SECOND, FRONT_LEFT, t, T0);
  const dim = (r: number): number => {
    if (r === KNIFE_FIRST) return ROW_DIM + (1 - ROW_DIM) * m;
    if (r === KNIFE_SECOND) return 1 - (1 - ROW_DIM) * phase(t, T0, T0 + 0.15);
    return 1;
  };
  const end = phase(t, 0.92, 1);
  const frames = pairFrames(tb, end);
  return mainScene({
    floor: floorItems(tb, { opacity: (r) => dim(r) }),
    back: backItems(tb),
    side: sideItems(tb),
    front: [...second, ...first],
    lines: frames,
    knife: knifeActor('awatary', kz),
    labels: [...wallTitles(), ...pairTitles([avatarsText(KNIFE_SECOND), avatarsText(KNIFE_FIRST)], end)],
    caption: t < T0 ? 'Nóż jedzie do drugiego rzędu, pierwszy przekrój robi miejsce.' : 'Drugi rząd ląduje z przodu i zostaje przeskalowany.',
  });
}

// ───────────────────────────── wzory ─────────────────────────────

const cellTerm = (t: Table, a: number, b: number, label = `klatki: ${avatarsText(a)}, ${binText(b)}`) => ({
  label,
  value: t[cellIndex(a, b)],
  text: fmtInt(t[cellIndex(a, b)]),
  tag: `pole-${a}-${b}`,
});
const allTerm = (t: Table) => ({ label: 'wszystkie klatki', value: total(t), text: fmtInt(total(t)) });
const rowTerm = (t: Table, a: number) => ({ label: `klatki z ${avatarsWith(a)}`, value: rowSums(t)[a], text: fmtInt(rowSums(t)[a]), tag: `wiersz-${a}` });

function sumTokens(t: Table, cells: Array<[number, number]>): Array<string | ReturnType<typeof cellTerm>> {
  const out: Array<string | ReturnType<typeof cellTerm>> = ['('];
  cells.forEach(([a, b], i) => {
    if (i > 0) out.push('+');
    out.push(cellTerm(t, a, b));
  });
  out.push(')');
  return out;
}

/** Szansa klatki dłuższej niż 24 ms w przekroju: (wolne pola) / klatki w przekroju. */
function slowFormula(t: Table, a: number): LiveFormula {
  const sc = slowCount(t, a);
  const p = sc.slow / sc.all;
  return {
    result: { label: `szansa (> ${fmtInt(SLOW_MS)} ms przy ${avatarsAt(a)})`, value: p, text: p2(p), tag: 'wolne' },
    expr: [...sumTokens(t, Array.from({ length: K - SLOW_BIN }, (_, j) => [a, SLOW_BIN + j] as [number, number])), '/', rowTerm(t, a)],
  };
}

function meanFormula(t: Table, a: number): LiveFormula {
  const counts = section(t, 'awatary', a);
  const m = condMean(counts, 'awatary');
  const expr: LiveFormula['expr'] = ['('];
  counts.forEach((_, b) => {
    if (b > 0) expr.push('+');
    expr.push(cellTerm(t, a, b, `klatki w koszyku ${binText(b)}`), '×', { label: `środek koszyka ${binText(b)}`, value: MIDS[b], text: fmtInt(MIDS[b]) });
  });
  expr.push(')', '/', rowTerm(t, a));
  return { result: { label: `średni czas przy ${avatarsAt(a)} [ms]`, value: m, text: fmtFixed(m, 1), tag: `srednia-${a}` }, expr };
}

function expectedFormula(t: Table, a: number, b: number): LiveFormula {
  const n = total(t);
  const rp = rowSums(t)[a] / n;
  const cp = colSums(t)[b] / n;
  return {
    result: { label: `klatki „${avatarsText(a)} i ${binText(b)}” przy niezależności`, value: rp * cp * n, text: fmtInt(rp * cp * n), tag: `pole-${a}-${b}` },
    expr: [
      { label: `szansa (${avatarsText(a)})`, value: rp, text: p2(rp), tag: `bok-${a}` },
      '×',
      { label: `szansa (${binText(b)})`, value: cp, text: p2(cp), tag: `tyl-${b}` },
      '×',
      allTerm(t),
    ],
  };
}

function slowExpectedFormula(t: Table, a: number): LiveFormula {
  const e = expectedSlow(t, a);
  return {
    result: { label: `klatki „${avatarsText(a)} i > ${fmtInt(SLOW_MS)} ms”, gdyby nie było zależności`, value: e.value, text: fmtInt(e.value), tag: `oczekiwane-${a}` },
    expr: [
      { label: `szansa (${avatarsText(a)})`, value: e.rowP, text: p2(e.rowP), tag: `bok-${a}` },
      '×',
      { label: `szansa (> ${fmtInt(SLOW_MS)} ms)`, value: e.slowP, text: p2(e.slowP), tag: 'wolne' },
      '×',
      allTerm(t),
    ],
  };
}

// ───────────────────────────── predykcja (krok 5) ─────────────────────────────

/** Kierunek przesunięcia przekroju `a` względem przekroju `ref` — po średnich warunkowych (różnica poniżej 0,5 ms = „taki sam"). */
export function shiftOf(t: Table, a: number, ref: number): 'lewo' | 'prawo' | 'taki' {
  const d = condMean(section(t, 'awatary', a), 'awatary') - condMean(section(t, 'awatary', ref), 'awatary');
  return d < -0.5 ? 'lewo' : d > 0.5 ? 'prawo' : 'taki';
}

const D0 = section(DEP_TABLE, 'awatary', KNIFE_SECOND);
const D4 = section(DEP_TABLE, 'awatary', KNIFE_FIRST);
const R0 = rowSums(DEP_TABLE)[KNIFE_SECOND];
const R4 = rowSums(DEP_TABLE)[KNIFE_FIRST];
const peaks = (row: readonly number[]): number[] => row.flatMap((v, b) => (v === maxOf(row) ? [b] : []));
const peakText = (row: readonly number[]): string => fmtList(peaks(row).map((b) => binText(b)));

const predictShape: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SHAPE,
  title: 'drugi przekrój',
  prompt: `Przekrój przy ${avatarsAt(KNIFE_FIRST)} stoi już z przodu, przeskalowany do sumy 1. Nóż zaraz pojedzie do rzędu „${avatarsText(KNIFE_SECOND)}”.\n\n**Jak będzie wyglądał przekrój przy ${avatarsAt(KNIFE_SECOND)} w porównaniu z przekrojem przy ${avatarsAt(KNIFE_FIRST)}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'taki', text: 'Taki sam kształt, najwyżej wyższy albo niższy' },
      { id: 'lewo', text: 'Przesunięty w lewo: więcej krótkich klatek' },
      { id: 'prawo', text: 'Przesunięty w prawo: więcej długich klatek' },
    ],
  },
  hints: [
    `Spójrz na podłogę: gdzie w rzędzie „${avatarsText(KNIFE_SECOND)}” stoją najwyższe kolumny, a gdzie w rzędzie „${avatarsText(KNIFE_FIRST)}”?`,
    'Przeskalowanie dzieli wszystkie słupki przekroju przez tę samą liczbę. Zmienia więc wysokość, ale nie przesuwa szczytu: o położeniu decyduje to, które kolumny w rzędzie są najwyższe.',
    `W rzędzie „${avatarsText(KNIFE_SECOND)}” najwyższe są kolumny ${peakText(D0)} (po ${fmtInt(maxOf(D0))} z ${fmtInt(R0)} klatek), w rzędzie „${avatarsText(KNIFE_FIRST)}” — ${peakText(D4)} (${fmtInt(maxOf(D4))} z ${fmtInt(R4)}). Po przeskalowaniu: ${fmtInt(maxOf(D0))} / ${fmtInt(R0)} = ${p2(maxOf(D0) / R0)} i ${fmtInt(maxOf(D4))} / ${fmtInt(R4)} = ${p2(maxOf(D4) / R4)}. Szczyt przekroju przy ${avatarsAt(KNIFE_SECOND)} leży po lewej stronie skali.`,
  ],
  explanation: 'Przekrój pokazuje rozkład czasu klatki w zawężonym świecie. Przy pustej arenie klatki są krótkie, przy tłumie — długie. To, że przekroje się różnią, jest śladem zależności.',
  reveal(answer, state) {
    const t = depTable(state as State);
    const truth = shiftOf(t, KNIFE_SECOND, KNIFE_FIRST);
    const m0 = condMean(section(t, 'awatary', KNIFE_SECOND), 'awatary');
    const m4 = condMean(section(t, 'awatary', KNIFE_FIRST), 'awatary');
    const truthName = truth === 'lewo' ? 'przesunięty w lewo' : truth === 'prawo' ? 'przesunięty w prawo' : 'taki sam kształt';
    const ok = answer === truth;
    const comment = ok
      ? `Tak. Przy ${avatarsAt(KNIFE_SECOND)} ${fmtPct(fastShare(t, KNIFE_SECOND))} klatek trwa krócej niż ${fmtInt(EDGES[2])} ms, przy ${avatarsAt(KNIFE_FIRST)} — tylko ${fmtPct(fastShare(t, KNIFE_FIRST))}.`
      : answer === 'taki'
        ? `To najczęstszy typ: rząd „${avatarsText(KNIFE_SECOND)}” jest na podłodze wyższy, więc kusi „ten sam kształt, tylko wyższy”. Ale po przeskalowaniu wysokość rzędu znika, a zostaje kształt — i ten jest inny: przy ${avatarsAt(KNIFE_SECOND)} ${fmtPct(fastShare(t, KNIFE_SECOND))} klatek trwa krócej niż ${fmtInt(EDGES[2])} ms, przy ${avatarsAt(KNIFE_FIRST)} — ${fmtPct(fastShare(t, KNIFE_FIRST))}.`
        : `Odwrotnie: najwyższe kolumny rzędu „${avatarsText(KNIFE_SECOND)}” stoją po lewej stronie skali, przy krótkich czasach. Średni czas: ${ms1(m0)} zamiast ${ms1(m4)}.`;
    return { truthText: `${truthName}: średnio ${ms1(m0)} zamiast ${ms1(m4)}`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: shiftOf(DEP_TABLE, KNIFE_SECOND, KNIFE_FIRST), wrong: 'taki' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'gora',
    title: 'Tabela jako góra',
    what: (s) => {
      const t = depTable(s);
      const top = tallest(t);
      const where = fmtList(top.cells.map((c) => `„${avatarsText(c.a)}, ${binText(c.b)}”`));
      return `${klatek(total(t))} Areny spada na podłogę. Każda klatka trafia na pole wyznaczone przez dwie liczby: ile awatarów było w kadrze (w głąb) i ile trwała (w prawo). Nad każdym polem rośnie kolumna, tym wyższa, im więcej klatek tam trafiło. ${top.cells.length > 1 ? `Najwyższe kolumny stoją nad polami ${where}: po ${klatek(top.value)}.` : `Najwyższa kolumna stoi nad polem ${where}: ${klatek(top.value)}.`}`;
    },
    why: () =>
      `Szansa jednego pola to liczba klatek w polu podzielona przez wszystkie klatki. Tabela takich szans dla wszystkich par wartości to [[rozkład łączny]] (joint distribution). Wszystkie pola razem dają 1, bo każda klatka leży na dokładnie jednym polu. Ta jedna góra zawiera całą wiedzę o obu zmiennych naraz — w kolejnych krokach będziemy ją tylko różnie czytać. Najpierw sprawdzimy, co zostaje, gdy o awatarach zapomnimy.`,
    formulas: (s) => {
      const t = depTable(s);
      const c = CELL_FIRST;
      const p = share(t, c.a, c.b);
      return [
        {
          result: { label: `szansa (${avatarsText(c.a)} i ${binText(c.b)})`, value: p, text: p2(p), tag: `pole-${c.a}-${c.b}` },
          expr: [cellTerm(t, c.a, c.b, 'klatki w polu'), '/', allTerm(t)],
          note: `Wszystkie ${fmtInt(K * K)} pól razem: ${fmtInt(total(t))} / ${fmtInt(total(t))} = 1.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'gora' }),
    animate: { duration: 4, frame: fallFrame, lead: (s) => `Wpuszczamy ${klatek(s.frames.length)} na podłogę.` },
  },
  {
    id: 'brzeg-czas',
    title: 'Rzut na ścianę: czas klatki',
    what: () =>
      `Kolumny zsuwają się w głąb, wzdłuż osi awatarów, i składają na tylnej ścianie. Nad każdym koszykiem czasu stoi teraz jeden słupek: pięć kolumn z tego koszyka postawionych jedna na drugiej. Wysokość słupka to szansa koszyka; rachunek dla ${binText(BIN_MARGIN)} jest we wzorze.`,
    why: () =>
      `Słupki na ścianie to [[rozkład brzegowy]] (marginal distribution) czasu klatki, krótko: brzeg. To rozkład jednej zmiennej, gdy drugą sumujemy. Tak wygląda zwykły histogram czasu klatki z dashboardu. Informacja o awatarach zniknęła — na ścianie nie widać, które klatki miały tłum w kadrze. W następnym kroku zrobimy to samo w drugą stronę.`,
    formulas: (s) => {
      const t = depTable(s);
      const b = BIN_MARGIN;
      const p = colSums(t)[b] / total(t);
      const cols = colSums(t).map((v) => v / total(t));
      return [
        {
          result: { label: `szansa (${binText(b)})`, value: p, text: p2(p), tag: `tyl-${b}` },
          expr: [...sumTokens(t, AVATARS.map((a) => [a, b] as [number, number])), '/', allTerm(t)],
          note: `Słupki całej ściany: ${cols.map(p2).join(' + ')} = ${fmtInt(cols.reduce((x, v) => x + Number(p2(v).replace(',', '.')), 0))}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'brzeg-czas' }),
    animate: { duration: 3.5, frame: projectFrame('tyl'), lead: 'Kolumny zsuwają się na tylną ścianę.' },
  },
  {
    id: 'brzeg-awatary',
    title: 'Rzut na drugą ścianę: awatary',
    what: (s) => {
      const t = depTable(s);
      const rows = rowSums(t);
      const most = rows.indexOf(maxOf(rows));
      const unique = rows.filter((v) => v === maxOf(rows)).length === 1;
      return `Teraz kolumny zsuwają się w lewo, wzdłuż osi czasu, na boczną ścianę. Każdy słupek zbiera wszystkie klatki z daną liczbą awatarów, bez względu na czas klatki.${unique ? ` Najczęstsze są klatki z ${avatarsWith(most)}: ${p2(rows[most] / total(t))} wszystkich.` : ''}`;
    },
    why: () =>
      `Każda zmienna ma swój rozkład brzegowy. Dwie ściany razem mówią, jak często zdarza się każda liczba awatarów i każdy czas klatki — ale nie mówią, jak te dwie rzeczy łączą się w jednej klatce. Z samych brzegów nie da się odtworzyć góry; zobaczymy to w kroku ${krok('niezalezny')}. Żeby zobaczyć związek, trzeba patrzeć do środka góry — tym zajmie się nóż.`,
    formulas: (s) => {
      const t = depTable(s);
      const a = KNIFE_FIRST;
      const p = rowSums(t)[a] / total(t);
      return [
        {
          result: { label: `szansa (${avatarsText(a)})`, value: p, text: p2(p), tag: `bok-${a}` },
          expr: [...sumTokens(t, Array.from({ length: K }, (_, b) => [a, b] as [number, number])), '/', allTerm(t)],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'brzeg-awatary' }),
    animate: { duration: 3.5, frame: projectFrame('bok'), lead: 'Kolumny zsuwają się na boczną ścianę.' },
  },
  {
    id: 'noz-4',
    title: `Nóż: przekrój przy ${avatarsAt(KNIFE_FIRST)}`,
    what: (s) => {
      const t = depTable(s);
      const a = KNIFE_FIRST;
      return `Nóż — półprzezroczysta płaszczyzna — staje na rzędzie „${avatarsText(a)}”. Wycięty rząd unosi się i ląduje na przedniej ścianie: najpierw w liczbach klatek (${fmtList(section(t, 'awatary', a).map(fmtInt))}), potem przeskalowany tak, żeby słupki dały razem 1. Słupki rosną, bo dzielimy przez ${klatek(rowSums(t)[a])} w przekroju, a nie przez ${fmtInt(total(t))}.`;
    },
    why: () =>
      `Przeskalowany przekrój to [[rozkład warunkowy]] (conditional distribution): rozkład czasu klatki wśród klatek z ${avatarsWith(KNIFE_FIRST)}. To [[prawdopodobieństwo warunkowe]] z lekcji 2.4, policzone dla każdego koszyka naraz. Dzielimy przez liczbę klatek w przekroju, bo świat zawęża się do klatek z ${avatarsWith(KNIFE_FIRST)} — pozostałe przestają się liczyć. Przekrój przeskalowany ma tę samą podziałkę co tylna ściana, więc oba wykresy można porównywać wprost. Teraz drugi przekrój, żeby było z czym porównać.`,
    formulas: (s) => {
      const t = depTable(s);
      const a = KNIFE_FIRST;
      const b = BIN_COND;
      const p = t[cellIndex(a, b)] / rowSums(t)[a];
      const sh = rowShares(t, a);
      return [
        {
          result: { label: `szansa (${binText(b)} przy ${avatarsAt(a)})`, value: p, text: p2(p), tag: `pole-${a}-${b}` },
          expr: [cellTerm(t, a, b, 'klatki w polu'), '/', { label: 'klatki w przekroju', value: rowSums(t)[a], text: fmtInt(rowSums(t)[a]), tag: `wiersz-${a}` }],
          note: `Cały przekrój po przeskalowaniu: ${sh.map(p2).join(' + ')} = ${fmtInt(sh.reduce((x, v) => x + Number(p2(v).replace(',', '.')), 0))}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'noz-4' }),
    animate: { duration: 5, frame: knifeFirstFrame, lead: `Nóż jedzie na rząd „${avatarsText(KNIFE_FIRST)}”.` },
  },
  {
    id: 'noz-0',
    title: 'Drugi przekrój',
    what: (s) => {
      const t = depTable(s);
      return `Nóż jedzie do rzędu „${avatarsText(KNIFE_SECOND)}”. Ten przekrój też ląduje z przodu i też zostaje przeskalowany: ${fmtList(rowShares(t, KNIFE_SECOND).map(p2))}. Oba przekroje stoją obok siebie: z lewej przy ${avatarsAt(KNIFE_SECOND)}, z prawej przy ${avatarsAt(KNIFE_FIRST)}.`;
    },
    why: (s) => {
      const t = depTable(s);
      const dir = shiftOf(t, KNIFE_SECOND, KNIFE_FIRST);
      const shape = dir === 'lewo' ? 'przesunięty w lewo' : dir === 'prawo' ? 'przesunięty w prawo' : 'podobny';
      return `Przekrój przy ${avatarsAt(KNIFE_SECOND)} jest ${shape}: krócej niż ${fmtInt(EDGES[2])} ms trwa tu ${fmtPct(fastShare(t, KNIFE_SECOND))} klatek, a przy ${avatarsAt(KNIFE_FIRST)} — ${fmtPct(fastShare(t, KNIFE_FIRST))}. Inne przekroje znaczą zależność: wiedza o liczbie awatarów zmienia rozkład czasu klatki. Gdyby czas klatki od awatarów nie zależał, oba przekroje wyglądałyby tak samo. Teraz obejrzymy wszystkie pięć przekrojów naraz.`;
    },
    predict: predictShape,
    formulas: (s) => {
      const t = depTable(s);
      const b = 0;
      return [KNIFE_SECOND, KNIFE_FIRST].map((a) => {
        const p = t[cellIndex(a, b)] / rowSums(t)[a];
        return {
          result: { label: `szansa (${binText(b)} przy ${avatarsAt(a)})`, value: p, text: p2(p), tag: `pole-${a}-${b}` },
          expr: [cellTerm(t, a, b, 'klatki w polu'), '/', { label: 'klatki w przekroju', value: rowSums(t)[a], text: fmtInt(rowSums(t)[a]), tag: `wiersz-${a}` }],
        };
      });
    },
    apply: (s) => ({ ...s, phase: 'noz-0' }),
    animate: { duration: 5, frame: knifeSecondFrame, lead: `Nóż jedzie do rzędu „${avatarsText(KNIFE_SECOND)}”.` },
  },
  {
    id: 'srednie',
    title: 'Wszystkie przekroje i ich średnie',
    what: (s) => {
      const t = depTable(s);
      const means = AVATARS.map((a) => condMean(section(t, 'awatary', a), 'awatary'));
      const all = colSums(t).reduce((x, v, b) => x + v * MIDS[b], 0) / total(t);
      return `Każdy rząd podłogi przeskalowujemy do sumy 1 — teraz na podłodze stoi pięć przekrojów obok siebie. Nad każdym wisi kulka w miejscu średniego czasu klatki w tym przekroju: ${fmtList(AVATARS.map((a) => `${ms1(means[a])} przy ${avatarsAt(a)}`))}. Średnia wszystkich klatek, policzona z brzegu na tylnej ścianie, to ${ms1(all)}.`;
    },
    why: (s) => {
      const t = depTable(s);
      const means = AVATARS.map((a) => condMean(section(t, 'awatary', a), 'awatary'));
      const rising = means.every((m, a) => a === 0 || m > means[a - 1]);
      return `Średni czas w przekroju to [[średnia warunkowa]] (conditional mean). ${rising ? 'Kulki układają się w linię, która rośnie z liczbą awatarów' : 'Kulki układają się w linię'} — to najkrótsze streszczenie zależności: jedna liczba na przekrój zamiast pięciu słupków. Z takiej linii wyrośnie regresja (lekcja 9.1). Średnia to jednak nie cały przekrój: dwa przekroje o tej samej średniej mogą mieć różne kształty. Następny krok pokaże świat, w którym przekroje są naprawdę jednakowe.`;
    },
    formulas: (s) => {
      const t = depTable(s);
      const n = total(t);
      const all = colSums(t).reduce((x, v, b) => x + v * MIDS[b], 0) / n;
      const expr: LiveFormula['expr'] = ['('];
      colSums(t).forEach((v, b) => {
        if (b > 0) expr.push('+');
        expr.push({ label: `klatki w koszyku ${binText(b)}`, value: v, text: fmtInt(v), tag: `tyl-${b}` }, '×', { label: `środek koszyka ${binText(b)}`, value: MIDS[b], text: fmtInt(MIDS[b]) });
      });
      expr.push(')', '/', allTerm(t));
      return [meanFormula(t, KNIFE_FIRST), { result: { label: 'średni czas wszystkich klatek [ms]', value: all, text: fmtFixed(all, 1), tag: 'srednia-calosc' }, expr }];
    },
    apply: (s) => ({ ...s, phase: 'srednie' }),
  },
  {
    id: 'niezalezny',
    title: 'Świat niezależny',
    what: (s) => {
      const ti = indepTable(s);
      return `Przełączamy na inny świat: ${klatek(total(ti))}, te same brzegi — ściany się nie zmieniają — ale w każdym polu stoi tyle klatek, ile wychodzi z mnożenia brzegów. Każdy rząd ma teraz ten sam kształt, tylko inną wysokość. Przekrój przy ${avatarsAt(KNIFE_FIRST)} na przedniej ścianie wygląda dokładnie jak brzeg na tylnej: ${fmtList(rowShares(ti, KNIFE_FIRST).map(p2))}.`;
    },
    why: () =>
      `Tak wygląda [[niezależność]] (independence) w języku rozkładów: wszystkie przekroje warunkowe są jednakowe i równe brzegowi. Wiedza o liczbie awatarów nic nie mówi o czasie klatki. Równoważnie: szansa pola = szansa wiersza × szansa kolumny, jak reguła iloczynu z lekcji 2.4. Ten świat ma takie same ściany jak świat z lekcji, więc same ściany nie wystarczą, żeby rozpoznać zależność. Ostatni krok wraca do danych i zestawia je z tym światem.`,
    formulas: (s) => {
      const ti = indepTable(s);
      const a = KNIFE_FIRST;
      const b = BIN_COND;
      const p = ti[cellIndex(a, b)] / rowSums(ti)[a];
      return [
        expectedFormula(ti, CELL_INDEP.a, CELL_INDEP.b),
        {
          result: { label: `szansa (${binText(b)} przy ${avatarsAt(a)}) w tym świecie`, value: p, text: p2(p), tag: `pole-${a}-${b}` },
          expr: [cellTerm(ti, a, b, 'klatki w polu'), '/', { label: 'klatki w przekroju', value: rowSums(ti)[a], text: fmtInt(rowSums(ti)[a]), tag: `wiersz-${a}` }],
          note: `Tyle samo co na tylnej ścianie: szansa (${binText(b)}) = ${p2(colSums(ti)[b] / total(ti))}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'niezalezny' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const t = depTable(s);
      const s0 = slowCount(t, KNIFE_SECOND);
      const s4 = slowCount(t, KNIFE_FIRST);
      const slowAll = colSums(t).slice(SLOW_BIN).reduce((x, v) => x + v, 0) / total(t);
      const e = expectedSlow(t, KNIFE_SECOND);
      return `Wracamy do danych. Z przodu przekroje przy ${avatarsAt(KNIFE_SECOND)} i ${avatarsAt(KNIFE_FIRST)}. Szansa klatki dłuższej niż ${fmtInt(SLOW_MS)} ms rośnie od ${fmtPct(s0.slow / s0.all)} (${avatarsText(KNIFE_SECOND)}) do ${fmtPct(s4.slow / s4.all)} (${avatarsText(KNIFE_FIRST)}); w całości to ${fmtPct(slowAll)}. W tabeli pole „${avatarsText(KNIFE_SECOND)} i > ${fmtInt(SLOW_MS)} ms”: w danych ${klatek(s0.slow)}, a gdyby nie było zależności — ${fmtInt(e.value)}.`;
    },
    why: (s) => {
      const t = depTable(s);
      const s0 = slowCount(t, KNIFE_SECOND);
      const e = expectedSlow(t, KNIFE_SECOND);
      const ratio = s0.slow > 0 ? `${krotnie(e.value / s0.slow)} mniej, niż dałaby niezależność` : 'ani jednej, choć niezależność dałaby ich setki';
      return `Przekroje się różnią, a w polu „${avatarsText(KNIFE_SECOND)} i > ${fmtInt(SLOW_MS)} ms” stoi ${ratio}. Czas klatki zależy od liczby awatarów. Do takiego wniosku wystarczy tabela liczebności: porównaj przekroje po przeskalowaniu, bez liczenia korelacji. Czy tłum *powoduje* spowolnienie, to osobne pytanie — duże bitwy mogą ściągać i graczy, i ciężkie efekty. Tym zajmuje się lekcja 11.1.`;
    },
    formulas: (s) => {
      const t = depTable(s);
      return [slowFormula(t, KNIFE_SECOND), slowFormula(t, KNIFE_FIRST), slowExpectedFormula(t, KNIFE_SECOND)];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.13: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem (tests/lessons/2.13.test.ts, „przebieg domyślny"): liczebności pól od ziarna nie zależą,
 * ziarno ustala kolejność spadania klatek w kroku 1 i świat losowy w pułapce 3.
 */
export const DEFAULT_SEED_2_13 = 7;

const lesson: Lesson<State> = {
  id: '2.13',
  title: 'Czy tłum spowalnia klatkę?',
  part: 2,
  level: 'rdzeń',
  requires: ['2.4', '2.9'],
  defaultSeed: DEFAULT_SEED_2_13,
  question: (s) => {
    const t = depTable(s);
    return `Masz **${klatek(total(t))}** z Areny. Przy każdej zapisano dwie liczby: ile awatarów było w kadrze (od ${fmtInt(AVATARS[0])} do ${fmtInt(AVATARS[K - 1])}) i ile trwała klatka (w koszykach po ${fmtInt(EDGES[1] - EDGES[0])} ms, od ${fmtInt(EDGES[0])} do ${fmtInt(EDGES[K])} ms). **Czy czas klatki zależy od liczby awatarów — i jak to rozpoznać z samej tabeli liczebności, bez liczenia korelacji?**`;
  },
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
