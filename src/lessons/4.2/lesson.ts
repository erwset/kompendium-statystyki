/**
 * LEKCJA 4.2 „Środek kwadratu (von Neumann)” — dobieg, pętla i graf przejść.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe, krok przepisu, statystyki wszystkich ziaren, układ grafu, boty,
 *   scene.ts   — taśma, rachunek kroku, graf, histogram, słupki pułapki,
 *   lesson.ts  — stan, cztery kroki, obraz i animacje (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + ziarna metody rozdane botom (jedyna rzecz zależna od ziarna lekcji). Ciągi, graf i histogram
 * są deterministyczne — to temat lekcji — i liczone ze stałych model.ts.
 */
import { lerp3, mixLabels, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { ActorSpec, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BOTS,
  DIGITS,
  SEED0,
  SMALL,
  STEP_ORDER,
  TOY,
  YEAR,
  digitStats,
  distinctHistogram,
  botDistinctOf,
  distinctOf,
  drawBots,
  graphLayout,
  orbit,
  pad,
  stateCount,
  toyPeriod,
  trace,
  type StepId,
} from './model';
import {
  CALC,
  CALC_FULL,
  CAM_STEPS,
  GRAPH_STEPS,
  calcActors,
  cyfr,
  graphActors,
  histActors,
  rowsOf,
  slotPos,
  stanow,
  tapeActors,
  tapeBottom,
  tapeCells,
  ziaren,
  type BotMark,
  type CalcLook,
  type TapeCell,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── dane przebiegu (stałe) ─────────────────────────────

export const O1 = orbit(SEED0, DIGITS);
export const T1 = trace(SEED0, DIGITS);
const S4 = digitStats(DIGITS);
const S2 = digitStats(SMALL);
const L2 = graphLayout(SMALL);
const H4 = distinctHistogram(S4);
const N4 = stateCount(DIGITS);
const N2 = stateCount(SMALL);
const p4 = (x: number): string => pad(x, DIGITS);
const p2 = (x: number): string => pad(x, SMALL);
/** Wysokość górnego rzędu taśmy w krokach. */
const TOP = 3.0;

/** Liczebniki porządkowe w dopełniaczu żeńskim (pozycje cyfr): „od trzeciej do szóstej”. */
const ORD = ['pierwszej', 'drugiej', 'trzeciej', 'czwartej', 'piątej', 'szóstej', 'siódmej', 'ósmej', 'dziewiątej', 'dziesiątej', 'jedenastej', 'dwunastej'];
/** „co piąte”: rodzaj nijaki, mianownik. */
const EVERY = ['', '', 'drugie', 'trzecie', 'czwarte', 'piąte', 'szóste', 'siódme', 'ósme', 'dziewiąte', 'dziesiąte'];

export function zerosText(z: number): string {
  if (z === 0) return 'zer z przodu nie trzeba dopisywać';
  if (z === 1) return 'dopisujemy jedno zero z przodu';
  return `dopisujemy ${fmtCount(z, 'zero', 'zera', 'zer')} z przodu`;
}

/** „mniej więcej co piąte” — z ułamka ziaren kończących w zerze. */
export function everyText(frac: number): string {
  const k = Math.round(1 / frac);
  return k >= 2 && k < EVERY.length ? `mniej więcej co ${EVERY[k]}` : `${fmtPct(frac)} wszystkich`;
}

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Ziarna metody (4 cyfry) rozdane botom symulatora — z generatora lekcji. */
  bots: number[];
}

function setup(env: Env): State {
  return { phase: 'pytanie', bots: drawBots(env) };
}

export const botMarks = (s: State): BotMark[] => s.bots.map((seed) => ({ seed, distinct: S4.distinct[seed], zero: S4.zero[seed] === 1 }));
export const botsInZero = (s: State): number => s.bots.reduce((a, b) => a + S4.zero[b], 0);

// ───────────────────────────── obraz ─────────────────────────────

const CALC_NONE: CalcLook = { square: 0, digits: 0, zeros: 0, middle: 0, result: 0 };
const ALL_CELLS = tapeCells(O1).cells;
const label = (key: string, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [0, y, 0.3], text, ...extra });

function podpisy(items: LabelItem[]): ActorSpec {
  return { kind: 'labels', id: 'podpisy', items };
}

function tapeLabels(phase: 'pytanie' | 'przepis' | 'ciag'): LabelItem[] {
  if (phase === 'pytanie') return [label('tytul', 10, `ziarno ${p4(SEED0)} — pierwszy stan na taśmie`, { style: 'title', keepLit: true })];
  if (phase === 'przepis') return [label('tytul', 10, 'jeden krok przepisu: kwadrat, zapis z zerami, środek', { style: 'title', keepLit: true })];
  const y = tapeBottom(TOP, rowsOf(ALL_CELLS)) - 1.5;
  const loop = O1.sequence.slice(O1.tailLength);
  return [
    label('tytul', 10, `ziarno ${p4(SEED0)}: ${fmtCount(distinctOf(O1), 'różny stan', 'różne stany', 'różnych stanów')}, potem powtórka`, { style: 'title', keepLit: true }),
    { key: 'dobieg', pos: [-5.4, y, 0.3], text: `dobieg: ${stanow(O1.tailLength)}`, style: 'value', color: 'blue', tags: ['dobieg'] },
    { key: 'petla', pos: [5.4, y, 0.3], text: `pętla: ${loop.map(p4).join(' → ')}, długość ${fmtInt(O1.cycleLength ?? 0)}`, style: 'value', color: 'orange', tags: ['petla'] },
  ];
}

function tapeScene(calc: CalcLook, cells: TapeCell[], labels: LabelItem[], caption: string, extra: Parameters<typeof tapeActors>[2] = { digits: DIGITS, top: TOP }): SceneSpec {
  return {
    camera: CAM_STEPS,
    actors: [...calcActors(T1, DIGITS, calc), ...tapeActors(cells, 0, extra), podpisy(labels)],
    caption,
  };
}

const CAPTIONS = {
  pytanie: `Taśma stanów: na razie tylko ziarno ${p4(SEED0)}.`,
  przepis: `U góry rachunek jednego kroku: środkowe cyfry kwadratu na tle w kolorze wyróżnienia. Nowy stan dopisany na taśmie.`,
  ciag: 'Niebieskie klocki: dobieg (stany, które pojawiają się tylko raz). Pomarańczowe: pętla i jej powtórka.',
  graf: 'Każdy klocek to stan, linia prowadzi do następnego. Na dole pętle: kółko pod stanem, który przechodzi sam w siebie, łuk między dwoma stanami, które przechodzą jeden w drugi.',
  odpowiedz: 'Słupek: ile ziaren daje tyle różnych stanów; pomarańczowa część — ziarna kończące w zerze. Kulki nad wykresem to boty: pomarańczowa kończy w zerze.',
};

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return tapeScene(CALC_NONE, ALL_CELLS.slice(0, 1), tapeLabels('pytanie'), CAPTIONS.pytanie);
    case 'przepis':
      return tapeScene(CALC_FULL, ALL_CELLS.slice(0, 2), tapeLabels('przepis'), CAPTIONS.przepis);
    case 'ciag':
      return tapeScene(CALC_NONE, ALL_CELLS, tapeLabels('ciag'), CAPTIONS.ciag);
    case 'graf':
      return {
        camera: CAM_STEPS,
        actors: [
          ...graphActors(L2, S2.graph.next, S2.zero, GRAPH_STEPS),
          podpisy([
            label('tytul', 10, `${stanow(N2)} o ${fmtCountCase(SMALL, 'cyfrze', 'cyfrach')}: każdy ze strzałką do następnego`, { style: 'title', keepLit: true }),
            label('legenda', -10.4, 'wiersz nad dołem = dobieg; na samym dole pętle', { style: 'muted', keepLit: true }),
          ]),
        ],
        caption: CAPTIONS.graf,
      };
    case 'odpowiedz':
      return {
        camera: CAM_STEPS,
        actors: [...histActors(S4, H4, botMarks(s)), podpisy([label('tytul', 9.9, `${ziaren(N4)} o ${fmtCountCase(DIGITS, 'cyfrze', 'cyfrach')}: ile różnych stanów przed powtórką`, { style: 'title', keepLit: true })])],
        caption: CAPTIONS.odpowiedz,
      };
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: kwadrat, cyfry, zera z przodu, podświetlenie środka, nowy stan zjeżdża na taśmę. */
function recipeFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const look: CalcLook = { square: phase(t, 0, 0.2), digits: phase(t, 0.2, 0.4), zeros: phase(t, 0.38, 0.5), middle: phase(t, 0.5, 0.65), result: phase(t, 0.62, 0.75) };
  const move = phase(t, 0.75, 1);
  const from: [number, number, number] = [0, CALC.middle, 0];
  const cells = ALL_CELLS.slice(0, 2);
  return tapeScene(look, cells, mixLabels(tapeLabels('pytanie'), tapeLabels('przepis'), phase(t, 0, 0.2)), 'Jeden krok przepisu.', {
    digits: DIGITS,
    top: TOP,
    opacity: (c) => (c.index === 0 ? 1 : move),
    labelPos: (c) => (c.index === 1 ? lerp3(from, slotPos(c.slot, TOP), move) : undefined),
  });
}

/** Krok 2: rachunek gaśnie, kolejne stany pojawiają się na taśmie jeden po drugim. */
function chainFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const fade = 1 - phase(t, 0, 0.12);
  const look: CalcLook = { square: fade, digits: fade, zeros: fade, middle: fade, result: fade };
  const span = ALL_CELLS.length - 2;
  const f = 2 + span * Math.min(1, Math.max(0, (t - 0.12) / 0.78));
  const shown = Math.min(ALL_CELLS.length, Math.ceil(f));
  const cells = ALL_CELLS.slice(0, Math.max(2, shown));
  return tapeScene(look, cells, mixLabels(tapeLabels('przepis'), tapeLabels('ciag'), phase(t, 0.88, 1)), 'Przepis powtarzany stan po stanie.', {
    digits: DIGITS,
    top: TOP,
    opacity: (c) => (c.index < 2 ? 1 : Math.min(1, Math.max(0, f - c.index + 0.0001))),
  });
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

function recipeFormulas(): LiveFormula[] {
  const stan = term('stan', SEED0, p4(SEED0), 'tasma');
  return [
    { result: term('kwadrat stanu', T1.square, fmtInt(T1.square), 'kwadrat'), expr: [stan, '×', stan] },
    {
      result: term('nowy stan', T1.next, p4(T1.next), 'srodek'),
      expr: [`środkowe ${fmtInt(DIGITS)} cyfry z (`, term(`kwadrat zapisany ${fmtCountCase(2 * DIGITS, 'cyfrą', 'cyframi')}`, T1.square, T1.squareText, 'zapis'), ')'],
      note: `Zapis z zerami z przodu ma zawsze ${cyfr(2 * DIGITS)}, więc „środek” to zawsze te same pozycje: od ${ORD[T1.cutFrom]} do ${ORD[T1.cutFrom + DIGITS - 1]}.`,
    },
  ];
}

function chainFormulas(): LiveFormula[] {
  const n = distinctOf(O1);
  return [
    {
      result: term('liczba różnych stanów', n, fmtInt(n), 'tasma'),
      expr: [term('dobieg', O1.tailLength, fmtInt(O1.tailLength), 'dobieg'), '+', term('długość pętli', O1.cycleLength ?? 0, fmtInt(O1.cycleLength ?? 0), 'petla')],
    },
    {
      result: term('wykorzystana część stanów', n / N4, fmtPct(n / N4, 2), 'tasma'),
      expr: [term('liczba różnych stanów', n, fmtInt(n), 'tasma'), '/', term('liczba możliwych stanów', N4, fmtInt(N4))],
    },
  ];
}

function graphFormulas(): LiveFormula[] {
  return [
    {
      result: term('część ziaren kończących w zerze', S2.zeroCount / N2, fmtPct(S2.zeroCount / N2), 'zero'),
      expr: [term('ziarna kończące w zerze', S2.zeroCount, fmtInt(S2.zeroCount), 'zero'), '/', term('wszystkie ziarna', N2, fmtInt(N2), 'graf')],
    },
    {
      result: term('średnia liczba różnych stanów', S2.mean, fmtNum(S2.mean, 2)),
      expr: [term('suma różnych stanów po wszystkich ziarnach', S2.total, fmtInt(S2.total), 'graf'), '/', term('liczba ziaren', N2, fmtInt(N2), 'graf')],
      note: `Najwięcej różnych stanów (${fmtInt(S2.max)}) ${S2.argmax.length > 1 ? 'dają ziarna' : 'daje ziarno'} ${fmtList(S2.argmax.map(p2))}.`,
    },
  ];
}

function answerFormulas(s: State): LiveFormula[] {
  const k = botsInZero(s);
  return [
    {
      result: term('wykorzystana część stanów', S4.mean / N4, fmtPct(S4.mean / N4, 2), 'srednia'),
      expr: [term('średnia liczba różnych stanów', S4.mean, fmtNum(S4.mean, 1), 'srednia'), '/', term('liczba możliwych stanów', N4, fmtInt(N4))],
    },
    {
      result: term('część ziaren kończących w zerze', S4.zeroCount / N4, fmtPct(S4.zeroCount / N4, 2), 'zero'),
      expr: [term('ziarna kończące w zerze', S4.zeroCount, fmtInt(S4.zeroCount), 'zero'), '/', term('wszystkie ziarna', N4, fmtInt(N4), 'ziarna')],
    },
    {
      result: term('część botów w zerze', k / BOTS, fmtPct(k / BOTS), 'boty-zero'),
      expr: [term('boty, których ziarno kończy w zerze', k, fmtInt(k), 'boty-zero'), '/', term('wszystkie boty', BOTS, fmtInt(BOTS), 'boty')],
      note: 'Boty dostały losowe ziarna z generatora lekcji, więc ta liczba zmienia się z ziarnem lekcji. Odsetek wszystkich ziaren — nie.',
    },
  ];
}

// ───────────────────────────── predykcja (krok 2) ─────────────────────────────

/** Opcje predykcji: liczby różnych stanów. */
export const PRED_OPTIONS = [50, 1000, 5000, N4] as const;
export const PREDICT_ID = '4.2-p-ciag';
const predOptionText = (v: number): string => (v === N4 ? `wszystkie ${fmtInt(v)}` : `ok. ${fmtInt(v)}`);
/** Opcja najbliższa prawdzie (w skali ilorazów). */
export function closestOption(truth: number): number {
  return PRED_OPTIONS.reduce((best, v) => (Math.abs(Math.log(v / truth)) < Math.abs(Math.log(best / truth)) ? v : best), PRED_OPTIONS[0] as number);
}

const predictChain: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ID,
  title: 'ile różnych stanów przed powtórką',
  prompt: `Przepis będziemy powtarzać: każdy nowy stan znowu do kwadratu i środek. Możliwych stanów jest ${fmtInt(N4)}.\n\n**Ile różnych stanów zobaczymy, zanim któryś się powtórzy?**`,
  input: { type: 'choice', options: PRED_OPTIONS.map((v) => ({ id: `p${v}`, text: predOptionText(v) })) },
  hints: [
    'Każdy stan wyznacza następny. Wystarczy raz trafić w stan, który już był, i od tej chwili ciąg kręci się w kółko.',
    'Przepis nie musi przechodzić przez wszystkie stany. Pomyśl, co się dzieje, gdy kwadrat ma dużo zer w środku.',
    `Stan ${p4(0)} daje ${fmtInt(0)} × ${fmtInt(0)} = ${fmtInt(0)}, więc ciąg, który trafi w zero, zostaje tam na zawsze. Jeśli zera w środku kwadratu zdarzają się często, ciąg kończy się szybko.`,
  ],
  explanation: 'Liczba możliwych stanów to tylko górna granica. Ile różnych stanów naprawdę zobaczymy, decyduje przepis.',
  reveal(answer) {
    const truth = distinctOf(O1);
    const best = closestOption(truth);
    const chosen = Number(String(answer).slice(1));
    const share = fmtPct(truth / N4, 2);
    if (chosen === best) return { truthText: stanow(truth), verdict: 'trafione', comment: `Trafione. Z ${fmtInt(N4)} możliwych stanów ciąg zobaczył tylko ${fmtInt(truth)}, czyli ${share}.` };
    const comment =
      chosen === N4
        ? `To najczęstszy typ: skoro stanów jest ${fmtInt(N4)}, przepis „powinien” przejść przez wszystkie. Ale nic go do tego nie zmusza. Ten wpadł w ${p4(O1.firstRepeat ?? 0)} po ${krokow(O1.tailLength)} i zobaczył ${share} stanów.`
        : `Za dużo. Ciąg zobaczył ${fmtInt(truth)} różnych stanów, czyli ${share} możliwych. Przepis wpada w pętlę dużo wcześniej, niż kończą się stany.`;
    return { truthText: stanow(truth), verdict: 'daleko', comment };
  },
  samples: { correct: `p${closestOption(distinctOf(O1))}`, wrong: `p${N4}` },
};

function krokow(n: number): string {
  return fmtCountCase(n, 'kroku', 'krokach');
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'przepis',
    title: 'Przepis',
    what: () =>
      `Bierzemy stan ${p4(SEED0)} i podnosimy go do kwadratu: ${p4(SEED0)} × ${p4(SEED0)} = ${fmtInt(T1.square)}. Kwadrat liczby o ${fmtCountCase(DIGITS, 'cyfrze', 'cyfrach')} ma najwyżej ${cyfr(2 * DIGITS)}, więc zawsze zapisujemy go ${fmtCountCase(2 * DIGITS, 'cyfrą', 'cyframi')}. Tu ${verbFor(2 * DIGITS - T1.zeros, 'wyszła', 'wyszły', 'wyszło')} ${cyfr(2 * DIGITS - T1.zeros)}, więc ${zerosText(T1.zeros)}: \`${T1.squareText}\`. Wycinamy środkowe ${fmtInt(DIGITS)} cyfry, od ${ORD[T1.cutFrom]} do ${ORD[T1.cutFrom + DIGITS - 1]}, i dostajemy ${p4(T1.next)}. To nowy stan.\n\nTen przepis to [[metoda środka kwadratu]] (middle-square method). Zaproponował go John von Neumann ok. ${YEAR} roku.`,
    why: () =>
      `Przepis wygląda chaotycznie: środek kwadratu zależy od wszystkich cyfr stanu, więc trudno z góry zgadnąć wynik. Ale „trudno zgadnąć” to jeszcze nie „długo się nie powtórzy”. Stanów o ${fmtCountCase(DIGITS, 'cyfrze', 'cyfrach')} jest ${fmtInt(N4)}, więc któryś musi kiedyś wrócić. W następnym kroku sprawdzamy, jak szybko wraca naprawdę.`,
    formulas: () => recipeFormulas(),
    apply: (s) => ({ ...s, phase: 'przepis' }),
    animate: { duration: 5, frame: (prev, next, t) => recipeFrame(prev, next, t), lead: `Podnosimy ${p4(SEED0)} do kwadratu i wycinamy środkowe cyfry.` },
  },
  {
    id: 'ciag',
    title: `Ciąg z ziarna ${p4(SEED0)}`,
    what: () => {
      const seq = O1.sequence;
      const loop = seq.slice(O1.tailLength);
      const end = [...seq.slice(-3), O1.firstRepeat ?? 0].map(p4).join(' → ');
      return `Powtarzamy przepis stan po stanie. Każdy stan po ziarnie to jedno losowanie dla bota (ziarno to stan startowy, jak w lekcji 4.1). Taśma zaczyna się od ${seq.slice(0, 3).map(p4).join(' → ')}, a kończy na ${end}: stan ${p4(O1.firstRepeat ?? 0)} już był. Do tej chwili zobaczyliśmy ${fmtCount(seq.length, 'różny stan', 'różne stany', 'różnych stanów')}.\n\nStany przed wejściem w powtarzający się kawałek to [[dobieg]] (tail): tu ${stanow(O1.tailLength)}. Kawałek, który powtarza się bez końca, to [[pętla]] (cycle): tu ${fmtList(loop.map(p4))}, długość ${fmtInt(O1.cycleLength ?? 0)}.`;
    },
    why: () =>
      `Okres z lekcji 4.1 to długość pętli — tu ${fmtInt(O1.cycleLength ?? 0)}. Ale losowania zjada też dobieg: stany, które pojawiają się tylko raz. Ciąg ma ${fmtCount(distinctOf(O1), 'różny stan', 'różne stany', 'różnych stanów')} razem z ziarnem; bot dostaje z nich ${fmtCount(botDistinctOf(O1), 'różną liczbę', 'różne liczby', 'różnych liczb')}, a potem w kółko ${(O1.cycleLength ?? 0) === 1 ? p4(O1.sequence[O1.tailLength]) : 'te same stany pętli'}. Czy to pech ziarna ${p4(SEED0)}? W następnym kroku rysujemy los wszystkich ziaren naraz, na mniejszej wersji przepisu.`,
    predict: predictChain,
    formulas: () => chainFormulas(),
    apply: (s) => ({ ...s, phase: 'ciag' }),
    animate: { duration: 6, frame: (prev, next, t) => chainFrame(prev, next, t), lead: 'Puszczamy przepis dalej, stan po stanie, aż któryś się powtórzy.' },
  },
  {
    id: 'graf',
    title: 'Graf przejść',
    what: () => {
      const fixed = L2.cycles
        .filter((c) => c.length === 1)
        .map((c) => c[0])
        .sort((a, b) => a - b)
        .map(p2);
      const longer = L2.cycles.filter((c) => c.length > 1);
      const nc = L2.cycles.length;
      const longText = longer.map((c) => `${fmtList(c.map(p2))} ${c.length === 2 ? 'przechodzą jeden w drugi' : 'przechodzą jeden w następny po kolei'}`).join(', a ');
      return `Zmniejszamy stan do ${fmtCountCase(SMALL, 'cyfry', 'cyfr')}: kwadrat zapisujemy ${fmtCountCase(2 * SMALL, 'cyfrą', 'cyframi')} i bierzemy środkowe ${fmtInt(SMALL)}. Stanów jest ${fmtInt(N2)}, więc da się narysować wszystkie. Każdy klocek to stan, linia prowadzi od niego w dół, do stanu następnego. Taki rysunek to [[graf przejść]] (functional graph).\n\nNa dole ${verbFor(nc, 'stoi', 'stoją', 'stoi')} ${fmtCount(nc, 'pętla', 'pętle', 'pętli')}: ${fmtList(fixed)} ${fixed.length === 1 ? 'przechodzi sam w siebie' : 'przechodzą same w siebie'} (kółko pod klockiem)${longer.length ? `, a ${longText} (łuk)` : ''}. Nad pętlami rosną drzewa stanów, które do nich spływają.`;
    },
    why: () =>
      `Ten jeden obraz pokazuje los każdego ziarna: zaczynasz od dowolnego klocka, idziesz po liniach w dół i zawsze lądujesz w pętli. Numer wiersza, licząc od dołu, to długość jego dobiegu: tyle kroków dzieli to ziarno od pętli. Do zera ${verbFor(S2.zeroCount, 'spływa', 'spływają', 'spływa')} ${ziaren(S2.zeroCount)} na ${fmtInt(N2)}, razem z samym zerem. Średnio ziarno daje ${fmtNum(S2.mean, 2)} różnego stanu.\n\nGraf ${fmtCountCase(N4, 'stanu', 'stanów')} byłby nieczytelny. Dla ${fmtCountCase(DIGITS, 'cyfry', 'cyfr')} w następnym kroku policzymy to samo i pokażemy histogram.`,
    formulas: () => graphFormulas(),
    apply: (s) => ({ ...s, phase: 'graf' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const k = botsInZero(s);
      const bots = k === 0 ? 'żaden z nich nie kończy w zerze' : `${fmtInt(k)} z nich ${verbFor(k, 'kończy', 'kończą', 'kończy')} w zerze i od tej chwili ${k === 1 ? 'dostaje' : 'dostają'} w kółko ten sam punkt`;
      return `Wracamy do ${fmtCountCase(DIGITS, 'cyfry', 'cyfr')} i liczymy ciąg z każdego z ${fmtCountCase(N4, 'ziarna', 'ziaren')}. Histogram pokazuje, ile różnych stanów daje ziarno. Średnio wychodzi ${fmtNum(S4.mean, 1)} stanu, najwięcej ${fmtInt(S4.max)} (ziarno ${p4(S4.argmax[0])}). W zerze kończy ${ziaren(S4.zeroCount)}, ${everyText(S4.zeroCount / N4)}: to pomarańczowa część słupków.\n\nNad wykresem ${verbFor(BOTS, 'stoi', 'stoją', 'stoi')} ${botow(BOTS)} z losowymi ziarnami: ${bots}.`;
    },
    why: () =>
      `Odpowiedź na pytanie z początku: zamiast ${fmtCountCase(N4, 'różnego stanu', 'różnych stanów')} ciąg ma średnio ${fmtNum(S4.mean, 1)} (licząc ziarno), a potem się powtarza. Liczba stanów to tylko sufit. Generator z lekcji 4.1 (${fmtInt(TOY.multiplier)} × stan + ${fmtInt(TOY.increment)}, ostatnie dwie cyfry) ma tylko ${fmtInt(TOY.modulus)} stanów, a jego okres to ${fmtInt(toyPeriod())}: przechodzi przez wszystkie. O długości ciągu decyduje przepis, nie liczba cyfr. Lekcja 4.4 pokaże przepis, którego okres da się zagwarantować.`,
    formulas: (s) => answerFormulas(s),
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

function botow(n: number): string {
  return fmtCount(n, 'bot', 'boty', 'botów');
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 4.2: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno lekcji wybiera tylko ziarna botów; dobrane tak, żeby w zerze kończyło ich tyle, ile wynika z odsetka. */
export const DEFAULT_SEED_4_2 = 1;

const lesson: Lesson<State> = {
  id: '4.2',
  title: 'Na ile losowań starczy „kwadrat i środkowe cyfry”?',
  part: 4,
  level: 'dodatek',
  requires: ['4.1'],
  defaultSeed: DEFAULT_SEED_4_2,
  question: () =>
    `Ktoś proponuje do symulatora botów najprostszy przepis, jaki zna: „podnieś stan do kwadratu i weź środkowe cyfry”, z ziarnem ${p4(SEED0)} i stanem o ${fmtCountCase(DIGITS, 'cyfrze', 'cyfrach')}. Możliwych stanów jest ${fmtInt(N4)}. **Ile losowań faktycznie dostaniemy, zanim ciąg zacznie się powtarzać — i co się wtedy dzieje z botami?**`,
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
