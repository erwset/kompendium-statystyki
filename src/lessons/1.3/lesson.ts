/**
 * LEKCJA 1.3 „Średnia kontra mediana” — którą liczbę wpisać do raportu o czasie ładowania.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe, zestaw 10 graczy, średnia ucinana i winsoryzowana na dziesiątych sekundy, generator,
 *   scene.ts   — oś czasu, klocki-gracze, histogram, znaczniki miar, przenikanie obrazów,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe liczby z dzwonu (krok 4) i ustawienie długości ogona. Kroki 1–3 i 5–8 liczą wszystko
 * ze stałego zestawu LOADS.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AXIS_MAX,
  AXIS_MAX_BIG,
  BAD,
  BAD_FACTOR,
  BAD_LOADS,
  BASE,
  CUT_PCT,
  DEFAULT_SEED_1_3,
  GEN_MEDIAN_S,
  LOADS,
  N_GEN,
  P90,
  P_HIGH,
  SLOW_INDEX,
  STEP_ORDER,
  STREAM_STEP,
  TAIL_DEFAULT,
  TAIL_EXAMPLES,
  TAIL_MAX,
  TAIL_MIN,
  TAIL_STEP,
  breakdownMean,
  breakdownMedian,
  drawZ,
  loadsFromZ,
  shownRatio,
  stepNo,
  summarize,
  truthRatio,
  type StepId,
  type Summary,
} from './model';
import {
  STEPS_LAYOUT,
  brickItems,
  cachedView,
  compose,
  countMax,
  crossfade,
  graczy,
  histCounts,
  histItems,
  markActors,
  overLabel,
  sek,
  sesji,
  sesjiGen,
  timeAxis,
  titleLabel,
  type Brick,
  type Mark,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 4: 1000 liczb z dzwonu, z których powstają czasy ładowania. Wcześniej — null. */
  z: Float64Array | null;
  /** Krok 4: długość ogona (rozrzut w skali log) ustawiona suwakiem. */
  tail: number;
}

export const PARAM_TAIL = 'ogon';
export const PREDICT_BAD = '1.3-p-zepsuty';

const N = LOADS.length;
const L = STEPS_LAYOUT;
const krok = (id: StepId): string => fmtInt(stepNo(id));
const tailOf = (env: Env): number => {
  const v = env.params[PARAM_TAIL];
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(TAIL_MAX, Math.max(TAIL_MIN, v)) : TAIL_DEFAULT;
};

function setup(_env: Env): State {
  return { phase: 'pytanie', z: null, tail: TAIL_DEFAULT };
}

/** Czasy ładowania kroku 4 i ich podsumowanie (pamięć podręczna na stan). */
const genMemo = new WeakMap<Float64Array, Map<number, { loads: Float64Array; sum: Summary }>>();
export function genOf(s: State): { loads: Float64Array; sum: Summary } {
  const z = s.z!;
  let m = genMemo.get(z);
  if (!m) genMemo.set(z, (m = new Map()));
  let hit = m.get(s.tail);
  if (!hit) {
    const loads = loadsFromZ(z, s.tail);
    hit = { loads, sum: summarize(loads) };
    m.set(s.tail, hit);
  }
  return hit;
}

// ───────────────────────────── stałe tekstów ─────────────────────────────

const SLOW = LOADS[SLOW_INDEX];
const BAD_SLOW = BAD_LOADS[SLOW_INDEX];
const MID = N / 2; // przy parzystej liczbie mediana to średnia z dwóch środkowych
const MED_LO = BASE.sorted[MID - 1];
const MED_HI = BASE.sorted[MID];
const BRK_MEAN = breakdownMean(N);
const BRK_MED = breakdownMedian(N);
const MIN = BASE.sorted[0];
const MAX = BASE.sorted[N - 1];
const TOTAL = BASE.sum;
const pName = `p${fmtInt(P_HIGH)}`;
const ratioText = (x: number): string => fmtFixed(x, 2);

// ───────────────────────────── obraz ─────────────────────────────

const brickInfo = (i: number, v: number): string => `gracz ${fmtInt(i + 1)}: ${sek(v, 1)}`;

/** Klocki zestawu z pytania; `paint` mówi, które są pomarańczowe (i z jakim kryciem), `values` — co pokazać. */
function bricks(values: readonly number[], paint: (i: number) => { orange: boolean; opacity?: number; order?: number; tag?: string } = () => ({ orange: false })): Brick[] {
  return values.map((v, i) => {
    const p = paint(i);
    return { key: `g${i}`, value: v, color: p.orange ? 'orange' : 'blue', tags: ['gracze', ...(p.tag ? [p.tag] : [])], info: brickInfo(i, v), ...(p.opacity !== undefined ? { opacity: p.opacity } : {}), ...(p.order !== undefined ? { order: p.order } : {}) };
  });
}

const TITLE10 = `Czas ładowania Areny: ${graczy(N)}`;
const medMark = (row = 0): Mark => ({ key: 'mediana', value: BASE.median, text: `mediana ${sek(BASE.median)}`, row });
const meanMark = (row = 0, muted = false): Mark => ({ key: 'srednia', value: BASE.mean, text: `średnia ${sek(BASE.mean)}`, row, ...(muted ? { color: 'muted' as const } : {}) });
const trimMark = (row: number): Mark => ({ key: 'ucinana', value: BASE.trimMean, text: `średnia ucinana ${fmtFixed(BASE.trimMean, 2)} s`, row });
const winMark = (row: number): Mark => ({ key: 'winsor', value: BASE.winMean, text: `średnia winsoryzowana ${fmtFixed(BASE.winMean, 2)} s`, row });
const p90Mark = (row: number): Mark => ({ key: 'p90', value: P90.value, text: `${pName} = ${sek(P90.value)}`, row });

/** Licznik w prawym górnym rogu wykresu. */
const counter = (text: string): LabelItem => ({ key: 'licznik', pos: [L.x1, L.upRows[1], 0], text, anchor: 'right', style: 'muted' });
const BELOW_TEXT = `krócej niż średnia: ${fmtInt(BASE.below)} z ${fmtInt(N)}`;

/** Pięciu graczy z najdłuższym ładowaniem (tyle trzeba zepsuć, żeby mediana uciekła). */
const TOP_HALF = new Set(
  LOADS.map((v, i) => ({ v, i }))
    .sort((a, b) => b.v - a.v || b.i - a.i)
    .slice(0, BRK_MED)
    .map((x) => x.i),
);
/** Gracze odcięci w kroku 5: pierwszy w szeregu i ostatni (remisy — według numeru gracza). */
const ORDER = LOADS.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || a.i - b.i);
const CUT_LOW = new Set(ORDER.slice(0, BASE.cut).map((x) => x.i));
const CUT_HIGH = new Set(ORDER.slice(N - BASE.cut).map((x) => x.i));
const WIN_LOADS = LOADS.map((v, i) => (CUT_LOW.has(i) ? BASE.lo : CUT_HIGH.has(i) ? BASE.hi : v));

function brickScene(o: { values: readonly number[]; D?: number; paint?: Parameters<typeof bricks>[1]; ups: Mark[]; downs: Mark[]; title: string; extra?: LabelItem[]; caption: string; overlays?: SceneSpec['overlays'] }): SceneSpec {
  const D = o.D ?? AXIS_MAX;
  const m = markActors(L, D, o.ups, o.downs);
  return compose(L, {
    axis: timeAxis(L, D),
    bricks: brickItems(L, bricks(o.values, o.paint), D),
    bars: [],
    lines: m.lines,
    labels: [titleLabel(L, o.title), ...m.labels, ...(o.extra ?? [])],
    caption: o.caption,
    overlays: o.overlays,
  });
}

function genScene(s: State): SceneSpec {
  const { loads, sum } = genOf(s);
  const h = histCounts(loads, AXIS_MAX);
  const yMax = countMax(Math.max(...h.counts));
  const m = markActors(
    L,
    AXIS_MAX,
    [{ key: 'mediana', value: sum.median, text: `mediana ${sek(sum.median)}`, row: 0 }],
    [{ key: 'srednia', value: sum.mean, text: `średnia ${sek(sum.mean)}`, row: 0 }],
  );
  return compose(L, {
    axis: timeAxis(L, AXIS_MAX),
    bricks: [],
    bars: histItems(L, [{ counts: h.counts, color: 'blue', tag: 'sesje', name: 'sesje' }], AXIS_MAX, yMax),
    lines: m.lines,
    labels: [titleLabel(L, `${sesji(N_GEN)} z generatora, ogon ${fmtNum(s.tail, 2)}`), ...m.labels, counter(`średnia / mediana = ${ratioText(shownRatio(sum.mean, sum.median))}`), ...overLabel(L, h.over, AXIS_MAX)],
    caption: `Histogram: słupek to liczba sesji w koszyku ${fmtNum(0.5, 1)} s. Trójkąt pod osią: średnia, przerywana linia: mediana.`,
  });
}

function viewRaw(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return brickScene({ values: LOADS, ups: [], downs: [], title: TITLE10, caption: 'Klocek to gracz, położenie na osi to jego czas ładowania. Równe czasy stoją jeden na drugim.' });
    case 'dwie':
      return brickScene({ values: LOADS, ups: [medMark()], downs: [meanMark()], title: TITLE10, extra: [counter(BELOW_TEXT)], caption: 'Trójkąt pod osią: średnia. Przerywana linia: mediana.' });
    case 'zepsuty':
      return brickScene({
        values: BAD_LOADS,
        D: AXIS_MAX_BIG,
        paint: (i) => ({ orange: i === SLOW_INDEX }),
        ups: [{ key: 'mediana', value: BAD.median, text: `mediana ${sek(BAD.median)}`, row: 0 }],
        downs: [{ key: 'srednia', value: BAD.mean, text: `średnia ${sek(BAD.mean)}`, row: 0 }, { key: 'stara', value: BASE.mean, text: `było ${sek(BASE.mean)}`, row: 1, color: 'muted' }],
        title: TITLE10,
        extra: [counter(`krócej niż średnia: ${fmtInt(BAD.below)} z ${fmtInt(N)}`)],
        caption: `Oś sięga teraz ${fmtInt(AXIS_MAX_BIG)} s. Pomarańczowy klocek to gracz, który ładował się ${sek(BAD_SLOW, 0)}.`,
      });
    case 'odpornosc':
      return brickScene({
        values: LOADS,
        paint: (i) => ({ orange: TOP_HALF.has(i), tag: TOP_HALF.has(i) ? 'polowa' : undefined }),
        ups: [medMark()],
        downs: [meanMark()],
        title: TITLE10,
        caption: `Pomarańczowe klocki: ${graczy(BRK_MED)} z najdłuższym ładowaniem. Dopiero gdy wszystkie oszaleją, mediana ucieka.`,
        overlays: [
          {
            kind: 'table',
            id: 'odpornosc',
            title: 'ile wartości zepsuć, żeby miara uciekła',
            columns: ['zepsutych', 'odsetek'],
            rows: [
              { header: 'średnia', cells: [{ text: `${fmtInt(BRK_MEAN)} z ${fmtInt(N)}`, tag: 'srednia' }, { text: fmtPct(BRK_MEAN / N), tag: 'srednia' }] },
              { header: 'mediana', cells: [{ text: `${fmtInt(BRK_MED)} z ${fmtInt(N)}`, tag: 'polowa' }, { text: fmtPct(BRK_MED / N), tag: 'polowa', strong: true }] },
            ],
          },
        ],
      });
    case 'ogon':
      return genScene(s);
    case 'ucinana':
      return brickScene({
        values: LOADS,
        paint: (i) => (CUT_LOW.has(i) || CUT_HIGH.has(i) ? { orange: true, opacity: 0.3, tag: 'odciete' } : { orange: false }),
        ups: [medMark()],
        downs: [meanMark(0, true), trimMark(1)],
        title: TITLE10,
        caption: 'Przygaszone pomarańczowe klocki są odcięte: nie wchodzą do średniej ucinanej.',
      });
    case 'winsor':
      return brickScene({
        values: WIN_LOADS,
        paint: (i) => (CUT_LOW.has(i) || CUT_HIGH.has(i) ? { orange: true, order: 1, tag: 'przyciagniete' } : { orange: false }),
        ups: [medMark()],
        downs: [meanMark(0, true), trimMark(1), winMark(2)],
        title: TITLE10,
        extra: [
          ...[...CUT_HIGH].map((i) => ({ key: `strzalka-${i}`, pos: [L.x0 + (BASE.hi / AXIS_MAX) * (L.x1 - L.x0), L.axisY + 3 * 0.52 + 0.45, 0] as [number, number, number], text: `${fmtInt(LOADS[i])} → ${fmtInt(BASE.hi)}`, style: 'muted' as const })),
        ],
        caption: `Pomarańczowe klocki: przyciągnięte do granic. Najmniejszy czas zostaje ${sek(BASE.lo, 1)}, bo najmniejsza pozostała wartość też wynosi ${sek(BASE.lo, 1)}.`,
      });
    case 'pytania':
      return brickScene({
        values: LOADS,
        ups: [medMark(0), p90Mark(1)],
        downs: [meanMark(0), trimMark(1)],
        title: TITLE10,
        caption: 'Cztery miary tych samych danych. Tabela: które pytanie obsługuje każda z nich.',
        overlays: [
          {
            kind: 'table',
            id: 'pytania',
            placement: 'bottom',
            title: 'pytanie → miara',
            columns: ['miara', 'wynik'],
            rows: [
              { header: 'ile łącznie czekali wszyscy gracze', cells: [{ text: 'średnia × liczba graczy', tag: 'srednia' }, { text: sek(BASE.mean * N), tag: 'srednia', strong: true }] },
              { header: 'ile czeka typowy gracz', cells: [{ text: 'mediana', tag: 'mediana' }, { text: sek(BASE.median), tag: 'mediana', strong: true }] },
              { header: 'jak bardzo bolą najgorsze ładowania', cells: [{ text: pName, tag: 'p90' }, { text: sek(P90.value), tag: 'p90', strong: true }] },
              { header: 'porównanie buildów odporne na pojedyncze zawieszenia', cells: [{ text: `średnia ucinana ${fmtInt(CUT_PCT)}%`, tag: 'ucinana' }, { text: sek(BASE.trimMean), tag: 'ucinana', strong: true }] },
            ],
          },
        ],
      });
    case 'odpowiedz':
      return brickScene({
        values: LOADS,
        paint: (i) => ({ orange: i === SLOW_INDEX }),
        ups: [medMark(0), p90Mark(1)],
        downs: [meanMark(0, true)],
        title: TITLE10,
        caption: `Do raportu: mediana i ${pName}. Pomarańczowy klocek: gracz z ${sek(SLOW, 0)} do sprawdzenia.`,
      });
  }
}

const view = cachedView((s: State, _env: Env) => viewRaw(s));

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, digits = 2, tag?: string): FormulaTerm => ({ label, value, text: fmtNum(value, digits), ...(tag ? { tag } : {}) });
const fixedTerm = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: fmtFixed(value, 2), ...(tag ? { tag } : {}) });
const countTerm = (n: number, label = 'liczba graczy'): FormulaTerm => ({ label, value: n, text: fmtInt(n), tag: 'gracze' });

const meanFormula = (sum: number, n: number, mean: number, nLabel = 'liczba graczy', d = 2): LiveFormula => ({
  result: term('średnia', mean, d, 'srednia'),
  expr: [term('suma wszystkich czasów', sum, 1, 'gracze'), '/', countTerm(n, nLabel)],
});

const medianFormula = (lo: number, hi: number, med: number, n: number): LiveFormula => ({
  result: term('mediana', med, 2, 'mediana'),
  expr: ['(', term(`${fmtInt(n / 2)}. czas w szeregu`, lo, 1), '+', term(`${fmtInt(n / 2 + 1)}. czas w szeregu`, hi, 1), ')', '/', '2'],
});

const ratioFormulas = (sum: Summary, tail: number): LiveFormula[] => {
  const r = shownRatio(sum.mean, sum.median);
  return [
    { result: term('iloraz średniej do mediany', r, 2, 'iloraz'), expr: [fixedTerm('średnia', sum.mean, 'srednia'), '/', fixedTerm('mediana', sum.median, 'mediana')] },
    {
      result: term('średnia / mediana bez losowania', truthRatio(tail), 2),
      expr: ['e', 'do potęgi', '(', term('długość ogona', tail, 2), '×', term('długość ogona', tail, 2), '/', '2', ')'],
      note: `To prawda o świecie generatora: tyle wychodzi przy nieskończenie wielu sesjach. Z ${fmtInt(N_GEN)} sesji iloraz wychodzi blisko, ale nie dokładnie tyle.`,
    },
  ];
};

/** suma po przyciągnięciu = suma − najmniejsza + dolna granica − największa + górna granica (po jednym z każdego końca). */
const winSumFormula = (): LiveFormula => ({
  result: term('suma po przyciągnięciu', BASE.winSum, 1, 'przyciagniete'),
  expr: [term('suma wszystkich', TOTAL, 1, 'gracze'), '−', term('najmniejszy czas', MIN, 1, 'przyciagniete'), '+', term('najmniejszy pozostały', BASE.lo, 1), '−', term('największy czas', MAX, 1, 'przyciagniete'), '+', term('największy pozostały', BASE.hi, 1)],
});

// ───────────────────────────── predykcja ─────────────────────────────

const predictBad: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BAD,
  title: 'co zrobią średnia i mediana',
  prompt: `Gracz z najdłuższym ładowaniem miał jeszcze gorszy dzień: jego czas rośnie ${krotnieText(BAD_FACTOR)}. Pozostali bez zmian.\n\n**Co zrobią średnia i mediana?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'obie', text: 'obie wzrosną' },
      { id: 'srednia', text: 'wzrośnie tylko średnia' },
      { id: 'mediana', text: 'wzrośnie tylko mediana' },
    ],
  },
  hints: [
    'Średnia sumuje wszystkie czasy. Mediana patrzy tylko na środek szeregu.',
    'Gracz z najdłuższym czasem stoi na końcu szeregu i na końcu zostanie, choćby czekał jeszcze dłużej. Czy zmienia się wtedy, kto stoi w środku?',
    'Średnia: suma rośnie o różnicę między nowym a starym czasem, a liczba graczy zostaje. Mediana: dwa środkowe czasy w szeregu się nie zmieniają, więc ich średnia też nie.',
  ],
  explanation: `Średnia rośnie, bo suma rośnie o ${fmtNum(BAD_SLOW - SLOW, 1)} s: (${fmtInt(TOTAL)} − ${fmtInt(SLOW)} + ${fmtInt(BAD_SLOW)}) / ${fmtInt(N)} = ${sek(BAD.mean)}. Mediana stoi: dwa środkowe czasy w szeregu to dalej ${sek(MED_LO, 1)} i ${sek(MED_HI, 1)}.`,
  reveal(answer) {
    const a = String(answer);
    const truthText = `średnia: ${sek(BASE.mean)} → ${sek(BAD.mean)}; mediana: ${sek(BASE.median)} → ${sek(BAD.median)}`;
    if (a === 'srednia') return { truthText, verdict: 'trafione', comment: `Tak. Jeden czas urósł o ${fmtNum(BAD_SLOW - SLOW, 1)} s, więc suma urosła o tyle samo, a średnia o tę różnicę podzieloną przez ${fmtInt(N)}. Mediana patrzy na środek szeregu, a tam nic się nie zmieniło.` };
    if (a === 'obie')
      return {
        truthText,
        verdict: 'blisko',
        comment: `To najczęstsza odpowiedź: „skoro dane się pogorszyły, każda miara to pokaże”. Średnia rzeczywiście skoczyła do ${sek(BAD.mean)}. Mediana zależy jednak tylko od dwóch środkowych czasów w szeregu (${sek(MED_LO, 1)} i ${sek(MED_HI, 1)}), a gracz z końca szeregu ich nie rusza.`,
      };
    return { truthText, verdict: 'daleko', comment: `Odwrotnie: mediana stoi, bo środek szeregu się nie zmienił, a średnia skacze z ${sek(BASE.mean)} do ${sek(BAD.mean)}, bo sumuje każdą sekundę.` };
  },
  samples: { correct: 'srednia', wrong: 'obie' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'dwie',
    title: 'Dwie liczby',
    what: `Na osi stoi ${graczy(N)}: klocek to jeden gracz, położenie to jego czas ładowania Areny. Trójkąt pod osią to [[średnia]] (mean): suma wszystkich czasów podzielona przez liczbę graczy, ${sek(BASE.mean)}. Przerywana linia to [[mediana]] (median): środek szeregu, ${sek(BASE.median)}. Krócej niż średnia ${verbFor(BASE.below, 'czekał', 'czekało', 'czekało')} ${fmtInt(BASE.below)} z ${graczy(N)}, dłużej — ${fmtInt(BASE.above)}.`,
    why: `Dwie miary położenia (measures of location) tych samych danych różnią się o ${sek(BASE.mean - BASE.median)}. Średnia stoi po prawej od prawie wszystkich klocków, bo ciągnie ją jeden gracz z ${sek(SLOW, 0)} — [[wartość odstająca]] (outlier). Zanim wybierzemy liczbę do raportu, sprawdzimy, jak każda z nich reaguje na takiego gracza.`,
    formulas: () => [meanFormula(TOTAL, N, BASE.mean), medianFormula(MED_LO, MED_HI, BASE.median, N)],
    apply: (s) => ({ ...s, phase: 'dwie' }),
  },
  {
    id: 'zepsuty',
    title: 'Jeden gracz, gorszy dzień',
    predict: predictBad,
    what: `Gracz z najdłuższym ładowaniem czeka teraz ${krotnieText(BAD_FACTOR)} dłużej: ${sek(BAD_SLOW, 0)} zamiast ${sek(SLOW, 0)}. Oś rozciąga się do ${fmtInt(AXIS_MAX_BIG)} s, a pozostali gracze ściskają się przy zerze. Średnia = (${fmtInt(TOTAL)} − ${fmtInt(SLOW)} + ${fmtInt(BAD_SLOW)}) / ${fmtInt(N)} = ${sek(BAD.mean)}. Mediana zostaje ${sek(BAD.median)}.`,
    why: `Średnia sumuje każdą sekundę, więc jedna wartość może ją przesunąć dowolnie daleko: gdyby gracz czekał godzinę, średnia przekroczyłaby ${fmtInt(3600 / N)} s. Mediana patrzy tylko na środek szeregu i tego gracza nie zauważa. Teraz policzymy, ilu graczy trzeba „zepsuć”, żeby ruszyć każdą z miar.`,
    formulas: () => [
      {
        result: term('średnia', BAD.mean, 2, 'srednia'),
        expr: ['(', term('suma przed zmianą', TOTAL, 1, 'gracze'), '−', term('stary czas', SLOW, 1), '+', term('nowy czas', BAD_SLOW, 1), ')', '/', countTerm(N)],
      },
      medianFormula(BAD.sorted[MID - 1], BAD.sorted[MID], BAD.median, N),
    ],
    apply: (s) => ({ ...s, phase: 'zepsuty' }),
    animate: {
      duration: 3,
      lead: 'Najwolniejszy gracz ładuje się dziesięć razy dłużej. Oś rozciąga się, żeby go zmieścić.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : crossfade(view(prev, env), view(next, env), phaseOf(t, 0, 1))),
    },
  },
  {
    id: 'odpornosc',
    title: 'Odporność',
    what: `Wracamy do prawdziwych czasów. Żeby średnia uciekła dowolnie daleko, wystarczy zepsuć ${fmtInt(BRK_MEAN)} z ${fmtInt(N)} wartości — to widzieliśmy w kroku ${krok('zepsuty')}. Żeby uciekła mediana, trzeba zepsuć ${fmtInt(BRK_MED)} z ${fmtInt(N)}, czyli połowę: pomarańczowe klocki. Przy ${fmtInt(BRK_MED - 1)} zepsutych dwa środkowe czasy w szeregu nadal pochodzą z prawdziwych danych.`,
    why: `Miarę, której kilka zepsutych wartości nie przesunie dowolnie daleko, nazywa się [[miara odporna|miarą odporną]] (robust statistic). Najmniejszy odsetek zepsutych wartości, który już ją psuje, to jej punkt załamania (breakdown point). Przy ${fmtInt(N)} graczach: średnia — ${fmtPct(BRK_MEAN / N)} (${BRK_MEAN === 1 ? 'jedna wartość' : fmtCount(BRK_MEAN, 'wartość', 'wartości', 'wartości')}), mediana — ${fmtPct(BRK_MED / N)}. Przy ${fmtInt(N_GEN)} sesjach średnią psuje już ${breakdownMean(N_GEN) === 1 ? 'jedna sesja' : fmtCount(breakdownMean(N_GEN), 'sesja', 'sesje', 'sesji')}, czyli ${fmtPct(breakdownMean(N_GEN) / N_GEN, 1)}, a mediana dalej wymaga zepsucia połowy. W logach z błędami (zawieszony klient, zegar cofnięty o godzinę) to właśnie tej właściwości szukamy. Najpierw jednak sprawdzimy, czy rozjazd średniej i mediany bierze się tylko z jednego dziwnego gracza.`,
    formulas: () => [
      { result: { label: 'punkt załamania średniej', value: BRK_MEAN / N, text: fmtPct(BRK_MEAN / N), tag: 'srednia' }, expr: [term('wartości do zepsucia', BRK_MEAN, 0), '/', countTerm(N, 'liczba wartości')] },
      { result: { label: 'punkt załamania mediany', value: BRK_MED / N, text: fmtPct(BRK_MED / N), tag: 'polowa' }, expr: [term('wartości do zepsucia', BRK_MED, 0, 'polowa'), '/', countTerm(N, 'liczba wartości')] },
    ],
    apply: (s) => ({ ...s, phase: 'odpornosc' }),
  },
  {
    id: 'ogon',
    title: 'Długi ogon',
    controls: [PARAM_TAIL],
    what: (s) => {
      const { sum } = genOf(s);
      return `Zamiast ${graczy(N)} bierzemy ${sesji(N_GEN)} z generatora świata. Czasy ładowania mają [[długi ogon]] (long tail): większość trwa kilka sekund, nieliczne — dużo dłużej. Słupki to [[histogram]] (histogram). Mediana wynosi ${ratioText(sum.median)} s, średnia ${ratioText(sum.mean)} s, a średnia / mediana = ${ratioText(sum.mean)} / ${ratioText(sum.median)} = ${ratioText(shownRatio(sum.mean, sum.median))}. Suwak „długość ogona” pod kartą zmienia, jak daleko sięga ogon.`;
    },
    why: (s) => {
      const { sum } = genOf(s);
      const ex = TAIL_EXAMPLES.filter((t) => Math.abs(t - s.tail) > 1e-9).map((t) => `${fmtNum(t, 2)} → ${ratioText(truthRatio(t))}`).join(', ');
      return `Rozjazd nie jest wyjątkiem z jednego gracza. W świecie generatora średnia / mediana = e do potęgi (długość ogona² / 2); przy ogonie ${fmtNum(s.tail, 2)} to ${ratioText(truthRatio(s.tail))}, a z tych ${sesjiGen(N_GEN)} wyszło ${ratioText(shownRatio(sum.mean, sum.median))}. Dla innych ogonów: ${ex}. Im dłuższy ogon, tym dalej średnia odjeżdża od typowego gracza; poniżej średniej leży tu ${fmtPct(sum.below / sum.n)} sesji.\n\nSkoro średnia jest wrażliwa, a mediana ignoruje wszystko poza środkiem — czy jest coś pomiędzy? Wracamy do ${graczy(N)}.`;
    },
    formulas: (s) => {
      const { sum } = genOf(s);
      return [meanFormula(sum.sum, sum.n, sum.mean, 'liczba sesji'), ...ratioFormulas(sum, s.tail)];
    },
    apply: (s, env) => ({ ...s, phase: 'ogon', z: drawZ(env.rng(STREAM_STEP), N_GEN), tail: tailOf(env) }),
    animate: {
      duration: 3,
      lead: `Losujemy ${sesji(N_GEN)} z generatora i rysujemy ich histogram.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : crossfade(view(prev, env), view(next, env), phaseOf(t, 0, 1))),
    },
  },
  {
    id: 'ucinana',
    title: 'Średnia ucinana',
    what: `Odcinamy po ${fmtInt(CUT_PCT)}% wartości z każdego końca szeregu. ${fmtInt(CUT_PCT)}% z ${fmtInt(N)} to ${fmtInt(BASE.cut)} ${BASE.cut === 1 ? 'wartość' : 'wartości'}: znika najkrótszy czas (${sek(MIN, 1)}) i najdłuższy (${sek(MAX, 1)}) — przygaszone pomarańczowe klocki. Z pozostałych ${fmtInt(BASE.trimN)} liczymy zwykłą średnią: ${fmtInt(BASE.trimSum)} / ${fmtInt(BASE.trimN)} = ${sek(BASE.trimMean)}. To [[średnia ucinana]] (trimmed mean).`,
    why: `Zostaje ${fmtInt(BASE.trimN)} z ${fmtInt(N)} danych, a wypada tylko to, co skrajne. Wynik ${sek(BASE.trimMean)} leży blisko mediany (${sek(BASE.median)}), ale liczy się z wielu wartości, więc reaguje, gdy wolnieje większość graczy. Ceną jest mianownik: gracza z ${sek(SLOW, 0)} w ogóle nie ma w rachunku. W następnym kroku zachowamy go, ale odbierzemy mu siłę.`,
    formulas: () => [
      { result: term('ile odciąć z każdego końca', BASE.cut, 0, 'odciete'), expr: [countTerm(N), '×', term('procent', CUT_PCT, 0), '/', '100'], note: 'Bierzemy część całkowitą wyniku (tak liczy scipy).' },
      { result: term('średnia ucinana', BASE.trimMean, 2, 'ucinana'), expr: [term('suma pozostałych', BASE.trimSum, 1, 'gracze'), '/', countTerm(BASE.trimN, 'liczba pozostałych')] },
    ],
    apply: (s) => ({ ...s, phase: 'ucinana' }),
    animate: {
      duration: 2,
      lead: `Odcinamy po ${fmtInt(CUT_PCT)}% wartości z każdego końca szeregu.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : crossfade(view(prev, env), view(next, env), phaseOf(t, 0, 1))),
    },
  },
  {
    id: 'winsor',
    title: 'Średnia winsoryzowana',
    what: `Zamiast wyrzucać — przyciągamy. Najdłuższy czas (${sek(MAX, 1)}) zamienia się w największy z pozostałych (${sek(BASE.hi, 1)}). Najkrótszy (${sek(MIN, 1)}) zamienia się w najmniejszy z pozostałych, który też wynosi ${sek(BASE.lo, 1)} — dlatego ten klocek stoi w miejscu. Suma po przyciągnięciu: ${fmtInt(TOTAL)} − ${fmtInt(MIN)} + ${fmtInt(BASE.lo)} − ${fmtInt(MAX)} + ${fmtInt(BASE.hi)} = ${fmtInt(BASE.winSum)}; średnia: ${fmtInt(BASE.winSum)} / ${fmtInt(N)} = ${sek(BASE.winMean)}. To [[średnia winsoryzowana]] (winsorized mean).`,
    why: `W mianowniku dalej stoi ${graczy(N)}, a wynik pamięta, że był ktoś bardzo wolny: jego czas liczy się jako ${sek(BASE.hi, 1)}, a nie ${sek(MAX, 1)}. Średnia ucinana (${fmtFixed(BASE.trimMean, 2)} s) i winsoryzowana (${fmtFixed(BASE.winMean, 2)} s) leżą blisko siebie i blisko mediany. Mamy już cztery miary — pora ustalić, która odpowiada na które pytanie.`,
    formulas: () => [winSumFormula(), { result: term('średnia winsoryzowana', BASE.winMean, 2, 'winsor'), expr: [term('suma po przyciągnięciu', BASE.winSum, 1, 'przyciagniete'), '/', countTerm(N)] }],
    apply: (s) => ({ ...s, phase: 'winsor' }),
    animate: {
      duration: 2.5,
      lead: 'Skrajne czasy przesuwają się do najbliższych pozostałych wartości.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : crossfade(view(prev, env), view(next, env), phaseOf(t, 0, 1))),
    },
  },
  {
    id: 'pytania',
    title: 'Każda miara odpowiada na inne pytanie',
    what: `Tabela pod wykresem łączy pytania z miarami. Ile łącznie czekali gracze: średnia × liczba = ${fmtNum(BASE.mean, 2)} × ${fmtInt(N)} = ${fmtNum(BASE.mean * N, 2)} s, dokładnie tyle, ile wynosi suma. Z mediany wyszłoby ${fmtNum(BASE.median, 2)} × ${fmtInt(N)} = ${fmtNum(BASE.median * N, 2)} s — za mało. Ile czeka typowy gracz: mediana, ${sek(BASE.median)}. Jak bardzo bolą najgorsze ładowania: [[percentyl]] ${pName} z lekcji 1.2, miejsce 1 + ${fmtInt(N - 1)} × ${fmtNum(P_HIGH / 100, 2)} = ${fmtNum(P90.place, 2)}, czyli ${fmtInt(P90.lo)} + ${fmtNum(P90.frac, 2)} × (${fmtInt(P90.hi)} − ${fmtInt(P90.lo)}) = ${sek(P90.value)}. Porównanie buildów odporne na pojedyncze zawieszenia: średnia ucinana, ${sek(BASE.trimMean)}.`,
    why: `Wybór miary to wybór pytania. Średnia jest jedyną z tych miar, którą da się zamienić na sumę; mediana i ${pName} mówią, ile czeka jeden gracz (typowy albo z najwolniejszych ${fmtInt(100 - P_HIGH)}%), a nie ile sekund czekali wszyscy razem. Średnia ucinana nadaje się do porównań w czasie, bo jeden zawieszony klient jej nie przestawi. Zostało złożyć odpowiedź na pytanie zespołu.`,
    formulas: () => [
      { result: term('łączny czas czekania', BASE.mean * N, 2, 'srednia'), expr: [term('średnia', BASE.mean, 2, 'srednia'), '×', countTerm(N)], note: `Suma wszystkich czasów też wynosi ${sek(TOTAL, 1)}.` },
      { result: term('łączny czas z mediany', BASE.median * N, 2, 'mediana'), expr: [term('mediana', BASE.median, 2, 'mediana'), '×', countTerm(N)], note: 'Za mało: mediana nie wie, ile trwały długie ładowania.' },
      { result: term(`miejsce ${pName}`, P90.place, 2), expr: ['1', '+', '(', countTerm(N), '−', '1', ')', '×', term('p / 100', P_HIGH / 100, 2)] },
      { result: term(pName, P90.value, 2, 'p90'), expr: [term(`${fmtInt(P90.left)}. czas w szeregu`, P90.lo, 1), '+', term('ułamek miejsca', P90.frac, 2), '×', '(', term(`${fmtInt(P90.left + 1)}. czas w szeregu`, P90.hi, 1), '−', term(`${fmtInt(P90.left)}. czas w szeregu`, P90.lo, 1), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 'pytania' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: `Do raportu „ile trwa ładowanie Areny”: typowy gracz czeka ${sek(BASE.median)} (mediana), a ${fmtInt(100 - P_HIGH)}% najwolniejszych ładowań trwa co najmniej ${sek(P90.value)} (${pName}). Średnią ${sek(BASE.mean)} podaj tylko tam, gdzie liczy się suma: łączny czas czekania wszystkich graczy albo koszt serwera. Gracza z ${sek(SLOW, 0)} (pomarańczowy klocek) sprawdź osobno: jak, pokaże lekcja 1.6.`,
    why: `Dwie liczby zamiast jednej, bo pytanie „ile trwa ładowanie” ma dwie części: jak jest zwykle i jak źle bywa. Średnia odpowiada na trzecie pytanie — o sumę — i tylko tam jest niezastąpiona. Pułapki pokazują dwa błędy w przeciwną stronę: medianę tam, gdzie liczy się suma, i ucinanie, które chowa prawdziwych graczy.`,
    formulas: () => [medianFormula(MED_LO, MED_HI, BASE.median, N), { result: term(pName, P90.value, 2, 'p90'), expr: [term(`${fmtInt(P90.left)}. czas w szeregu`, P90.lo, 1), '+', term('ułamek miejsca', P90.frac, 2), '×', '(', term(`${fmtInt(P90.left + 1)}. czas w szeregu`, P90.hi, 1), '−', term(`${fmtInt(P90.left)}. czas w szeregu`, P90.lo, 1), ')'] }],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

function krotnieText(k: number): string {
  return k === 10 ? 'dziesięć razy' : `${fmtInt(k)} razy`;
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.3: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.3',
  title: 'Którą liczbę wpisać do raportu o czasie ładowania?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.1', '1.2'],
  defaultSeed: DEFAULT_SEED_1_3,
  question: `${graczy(N)} wczytywało Arenę: ${LOADS.map((v) => fmtInt(v)).join(', ')} s. Średnia wychodzi **${sek(BASE.mean)}**, mediana **${sek(BASE.median)}**. Zespół pyta: „ile trwa ładowanie Areny?”. Którą liczbę wpisać do raportu — i czy jest coś pomiędzy?`,
  params: [
    {
      id: PARAM_TAIL,
      label: 'Długość ogona',
      help: `Rozrzut czasów ładowania w skali logarytmicznej. Mediana zostaje ${sek(GEN_MEDIAN_S, 0)}, zmienia się tylko to, jak daleko sięgają długie ładowania.`,
      kind: 'slider',
      default: TAIL_DEFAULT,
      min: TAIL_MIN,
      max: TAIL_MAX,
      step: TAIL_STEP,
      format: (v) => fmtNum(v, 2),
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const STEP_DATA = { WIN_LOADS, CUT_LOW, CUT_HIGH, TOP_HALF };
