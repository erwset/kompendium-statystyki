/**
 * Lekcja 1.14 — zadania:
 *   1. manipulacja: wywołaj paradoks (udział słabego po; przed = 20%),
 *   2. manipulacja: zlikwiduj paradoks zmianą składu przed (po = 60%),
 *   3. studium: Galeria — zmiana całości, zmiana przy składzie przed, którą liczbę podać,
 *   4. znajdź błąd we wniosku z danych pytania lekcji.
 * Sceny zadań 1–2 płaskie: dwie belki (przed, po), słupki klas o wysokości = udział, trójkąt średniej całości.
 * Liczby w treściach i podpowiedziach — ze stałych model.ts (dane z szumem kwantylowym, więc stałe przy każdym ziarnie).
 */
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, Demo, Env, FindErrorTask, ManipulationTask, SceneSpec, Task } from '../../engine/types';
import {
  BUILD_NEW,
  DEFAULT_CFG,
  GAL,
  IMPROVE,
  MIN_SHARE_FIX,
  MIN_SHARE_PARADOX,
  SHARE_AFTER,
  SHARE_BEFORE,
  SHARE_STEP,
  STREAM_MAIN,
  STRONG_MS,
  THRESHOLD,
  WEAK_MS,
  ZONE_NAME,
  EMPTY_LAYER_TEXT,
  compare,
  drawData,
  hasEmptyLayer,
  r3,
  truthCompare,
  type Compare,
} from './model';
import { BEAM_Y, FLAT_TASK, beamRow, f1, fm, fw, overallFormula, pct, pp, signed, totalFormula } from './scene';

// ───────────────────────────── zadania 1–2: belki ─────────────────────────────

interface BeamState {
  cmp: Compare;
}

function beamInit(shareB: number, shareA: number, env: Env): BeamState {
  const cfg = { ...DEFAULT_CFG, shareB, shareA };
  return { cmp: compare(drawData(cfg, env.rng(STREAM_MAIN)), cfg) };
}

function beamView(s: BeamState): SceneSpec {
  const c = s.cmp;
  return {
    camera: FLAT_TASK,
    actors: [
      ...beamRow({ key: 'przed', y: BEAM_Y.przed, title: 'przed wdrożeniem', w: c.wB, mW: c.mBw, mS: c.mBs, overall: c.before }),
      ...beamRow({ key: 'po', y: BEAM_Y.po, title: 'po wdrożeniu', w: c.wA, mW: c.mAw, mS: c.mAs, overall: c.after }),
    ],
    caption: 'Wysokość słupka to udział klasy sprzętu, położenie — średni czas klatki tej klasy. Trójkąt to średnia całości.',
  };
}

function status(c: Compare): string {
  if (hasEmptyLayer(c)) return `Zmiana razem: **${signed(c.total, 2)} ms**; paradoks: **${EMPTY_LAYER_TEXT}**.`;
  return `Zmiana razem: **${signed(c.total, 2)} ms**; w klasach: ${fmtFixed(c.dW, 1)} i ${fmtFixed(c.dS, 1)} ms; paradoks: **${c.paradox ? 'tak' : 'nie'}**.`;
}

const num = (env: Env, id: string, fallback: number): number => (typeof env.params[id] === 'number' ? (env.params[id] as number) : fallback);
const shareParam = (id: string, label: string, def: number) => ({ id, label, kind: 'slider' as const, default: def, min: 0, max: 1, step: SHARE_STEP, format: (v: number) => fmtPct(v) });

const T1 = truthCompare(SHARE_BEFORE, MIN_SHARE_PARADOX);
const T1miss = truthCompare(SHARE_BEFORE, MIN_SHARE_PARADOX - SHARE_STEP);
const T2 = truthCompare(MIN_SHARE_FIX, SHARE_AFTER);
const T2miss = truthCompare(MIN_SHARE_FIX - SHARE_STEP, SHARE_AFTER);
const W_AFTER = WEAK_MS - IMPROVE;
const S_AFTER = STRONG_MS - IMPROVE;
const GAP = WEAK_MS - STRONG_MS;

const demo1: Demo<BeamState> = {
  params: [shareParam('udzialPo', 'Udział słabego sprzętu po wdrożeniu', SHARE_BEFORE)],
  init: (env) => beamInit(SHARE_BEFORE, num(env, 'udzialPo', SHARE_BEFORE), env),
  view: beamView,
  formulas: (s) => [overallFormula(s.cmp, 0), overallFormula(s.cmp, 1), totalFormula(s.cmp)],
};

const task1: ManipulationTask = {
  kind: 'manipulacja',
  id: '1.14-z1',
  title: 'Wywołaj paradoks',
  prompt: `Udział słabego sprzętu przed wdrożeniem to ${pct(SHARE_BEFORE)}. Build skraca klatkę o ${f1(IMPROVE)} ms w każdej klasie. **Ustaw skład po wdrożeniu tak, żeby w każdej klasie była poprawa, a razem pogorszenie.**`,
  demo: demo1,
  check(state) {
    const c = (state as BeamState).cmp;
    return { ok: c.paradox, status: status(c) };
  },
  hints: [
    'Średnia całości to udziały razy średnie warstw. Słaby sprzęt ma dużo dłuższą klatkę, więc każdy dodatkowy procent słabych sesji podnosi średnią całości.',
    `Policz próg: poprawa / (średnia słabego − średnia mocnego) = ${f1(IMPROVE)} / ${f1(GAP)} = ${fmtFixed(THRESHOLD, 3)}. O tyle musi wzrosnąć udział słabego sprzętu, żeby całość pokazała pogorszenie.`,
    `Udział przed ${pct(SHARE_BEFORE)} + ${pp(THRESHOLD * 100)} = ${fmtPct(SHARE_BEFORE + THRESHOLD, 1)}. Na suwaku co ${pct(SHARE_STEP)} pierwszy udział powyżej to ${pct(MIN_SHARE_PARADOX)}: ${fw(MIN_SHARE_PARADOX)} × ${f1(W_AFTER)} + ${fw(1 - MIN_SHARE_PARADOX)} × ${f1(S_AFTER)} = ${fmtFixed(T1.after, 2)} ms, więcej niż ${fmtFixed(T1.before, 2)} ms przed. Przy ${pct(MIN_SHARE_PARADOX - SHARE_STEP)}: ${fw(MIN_SHARE_PARADOX - SHARE_STEP)} × ${f1(W_AFTER)} + ${fw(1 - MIN_SHARE_PARADOX + SHARE_STEP)} × ${f1(S_AFTER)} = ${fmtFixed(T1miss.after, 2)} ms, mniej niż ${fmtFixed(T1miss.before, 2)} ms przed — to jeszcze poprawa.`,
  ],
  explanation: `Od ${pct(MIN_SHARE_PARADOX)} w górę całość pokazuje pogorszenie (przy ${pct(MIN_SHARE_PARADOX)}: ${signed(T1.total, 2)} ms), choć build w każdej klasie skraca klatkę o ${f1(IMPROVE)} ms. Wystarczy, że udział słabego sprzętu wzrośnie o więcej niż ${pp(THRESHOLD * 100)}.`,
  samples: { correct: { udzialPo: MIN_SHARE_PARADOX }, wrong: { udzialPo: r3(MIN_SHARE_PARADOX - SHARE_STEP) } },
};

const demo2: Demo<BeamState> = {
  params: [shareParam('udzialPrzed', 'Udział słabego sprzętu przed wdrożeniem', SHARE_BEFORE)],
  init: (env) => beamInit(num(env, 'udzialPrzed', SHARE_BEFORE), SHARE_AFTER, env),
  view: beamView,
  formulas: (s) => [overallFormula(s.cmp, 0), overallFormula(s.cmp, 1), totalFormula(s.cmp)],
};

const task2: ManipulationTask = {
  kind: 'manipulacja',
  id: '1.14-z2',
  title: 'Zlikwiduj paradoks',
  prompt: `Udział słabego sprzętu po wdrożeniu jest stały: ${pct(SHARE_AFTER)}. Build też się nie zmienia. **Zmień skład przed wdrożeniem tak, żeby paradoks zniknął — żeby całość też pokazała poprawę.**`,
  demo: demo2,
  check(state) {
    const c = (state as BeamState).cmp;
    return { ok: c.total < -1e-9, status: status(c) };
  },
  hints: [
    'Paradoks bierze się z różnicy składu przed i po. Co się stanie ze zmianą całości, gdy skład przed zbliży się do składu po?',
    `Paradoks znika, gdy udział słabego wzrasta między okresami o mniej niż próg: ${pp(THRESHOLD * 100)}.`,
    `${pct(SHARE_AFTER)} − ${pp(THRESHOLD * 100)} = ${fmtPct(SHARE_AFTER - THRESHOLD, 1)}, więc na suwaku od ${pct(MIN_SHARE_FIX)}. Przed: ${fw(MIN_SHARE_FIX)} × ${f1(WEAK_MS)} + ${fw(1 - MIN_SHARE_FIX)} × ${f1(STRONG_MS)} = ${fmtFixed(T2.before, 2)} ms, po ${fmtFixed(T2.after, 2)} ms, zmiana ${fmtFixed(T2.total, 2)} ms. Przy ${pct(MIN_SHARE_FIX - SHARE_STEP)}: ${fw(MIN_SHARE_FIX - SHARE_STEP)} × ${f1(WEAK_MS)} + ${fw(1 - MIN_SHARE_FIX + SHARE_STEP)} × ${f1(STRONG_MS)} = ${fmtFixed(T2miss.before, 2)} ms, mniej niż ${fmtFixed(T2miss.after, 2)} ms po — całość wciąż rośnie.`,
  ],
  explanation: `Od ${pct(MIN_SHARE_FIX)} w górę całość też pokazuje poprawę: udział słabego sprzętu rośnie między okresami o mniej niż ${pp(THRESHOLD * 100)}, a od ${pct(SHARE_AFTER)} przed wcale nie rośnie, tylko maleje. Dlatego przy porównaniach w czasie trzeba sprawdzać skład: ten sam build daje „pogorszenie” albo „poprawę” całości zależnie od tego, kto grał w każdym okresie.`,
  samples: { correct: { udzialPrzed: MIN_SHARE_FIX }, wrong: { udzialPrzed: r3(MIN_SHARE_FIX - SHARE_STEP) } },
};

// ───────────────────────────── zadanie 3: studium (Galeria) ─────────────────────────────

const g = GAL;
const gB = r3(g.wB * g.mBw + (1 - g.wB) * g.mBs);
const gA = r3(g.wA * g.mAw + (1 - g.wA) * g.mAs);
const gTotal = r3(gA - gB);
const gFixedB = r3(g.wB * g.mAw + (1 - g.wB) * g.mAs);
const gWithinB = r3(gFixedB - gB);
const gFixedA = r3(g.wA * g.mBw + (1 - g.wA) * g.mBs);
const gWithinA = r3(gA - gFixedA);
const gPlain = r3((g.mAw - g.mBw + (g.mAs - g.mBs)) / 2);
const f2 = (x: number): string => fmtFixed(x, 2);
const s2 = (x: number): string => signed(x, 2);

const task3: CaseStudyTask = {
  kind: 'studium',
  id: '1.14-z3',
  title: `Strefa ${g.name}`,
  prompt: 'Policz zmianę całości i zmianę przy tym samym składzie, a potem zdecyduj, co wpisać do raportu jako efekt buildu.',
  intro: `Strefa ${g.name}, ten sam build. Przed wdrożeniem: ${pct(g.wB)} sesji na słabym sprzęcie (średnio ${f1(g.mBw)} ms), ${pct(1 - g.wB)} na mocnym (${f1(g.mBs)} ms). Po wdrożeniu: ${pct(g.wA)} słabych (${f1(g.mAw)} ms), ${pct(1 - g.wA)} mocnych (${f1(g.mAs)} ms).`,
  hints: [
    'Średnia całości = udział słabego × średnia słabego + udział mocnego × średnia mocnego.',
    'Żeby oddzielić build od zmiany składu, policz „przed” i „po” tymi samymi udziałami.',
    `Przed: ${fw(g.wB)} × ${f1(g.mBw)} + ${fw(1 - g.wB)} × ${f1(g.mBs)} = ${f2(gB)}. Po: ${fw(g.wA)} × ${f1(g.mAw)} + ${fw(1 - g.wA)} × ${f1(g.mAs)} = ${f2(gA)}. Po przy składzie przed: ${fw(g.wB)} × ${f1(g.mAw)} + ${fw(1 - g.wB)} × ${f1(g.mAs)} = ${f2(gFixedB)}.`,
  ],
  explanation: `Całość wzrosła o ${f2(gTotal)} ms, bo udział słabego sprzętu skoczył z ${pct(g.wB)} do ${pct(g.wA)}. Przy tym samym składzie build skraca klatkę: ${s2(gWithinB)} ms przy składzie przed, ${s2(gWithinA)} ms przy składzie po.`,
  stages: [
    {
      kind: 'liczbowe',
      id: '1.14-z3a',
      title: 'Zmiana średniej całości',
      prompt: 'O ile zmieniła się średnia czasu klatki wszystkich sesji w Galerii (po − przed)? Podaj w ms, ze znakiem.',
      answer: gTotal,
      tolerance: 0.02,
      unit: 'ms',
      answerText: `${s2(gTotal)} ms`,
      mistakes: [{ value: gPlain, message: 'To zwykła średnia zmian w dwóch klasach, bez udziałów. Pytanie jest o średnią wszystkich sesji, a w niej każda klasa waży tyle, ile ma sesji.' }],
      hints: [
        'Policz osobno średnią całości przed i po: udziały razy średnie klas.',
        `Przed: ${fw(g.wB)} × ${f1(g.mBw)} + ${fw(1 - g.wB)} × ${f1(g.mBs)} = ${f2(gB)} ms. Teraz to samo dla okresu po.`,
        `Po: ${fw(g.wA)} × ${f1(g.mAw)} + ${fw(1 - g.wA)} × ${f1(g.mAs)} = ${f2(gA)} ms. Zmiana: ${f2(gA)} − ${f2(gB)} = ${f2(gTotal)} ms.`,
      ],
      solution: [
        `Średnia całości przed = ${fw(g.wB)} × ${f1(g.mBw)} + ${fw(1 - g.wB)} × ${f1(g.mBs)} = ${f2(gB)} ms.`,
        `Średnia całości po = ${fw(g.wA)} × ${f1(g.mAw)} + ${fw(1 - g.wA)} × ${f1(g.mAs)} = ${f2(gA)} ms.`,
        `Zmiana = ${f2(gA)} − ${f2(gB)} = ${f2(gTotal)} ms.`,
      ],
      explanation: `Całość wzrosła, choć w obu klasach klatka się skróciła — to paradoks Simpsona w strefie ${g.name}.`,
      samples: { correct: fmtNum(gTotal, 2), wrong: fmtNum(gPlain, 2) },
    },
    {
      kind: 'liczbowe',
      id: '1.14-z3b',
      title: 'Zmiana przy składzie przed',
      prompt: 'Przelicz średnią „po” na skład sprzed wdrożenia (udziały przed, średnie klas po). O ile różni się od średniej całości przed? Podaj w ms, ze znakiem.',
      answer: gWithinB,
      tolerance: 0.02,
      unit: 'ms',
      answerText: `${s2(gWithinB)} ms`,
      mistakes: [{ value: gWithinA, tolerance: 0.02, message: 'To porównanie przy składzie PO: średnia po minus „przed przeliczone na skład po”. Też uczciwe, ale pytanie jest o skład przed.' }],
      hints: [
        'Weź udziały sprzed wdrożenia i podstaw do nich średnie klas po wdrożeniu.',
        `Po przy składzie przed = ${fw(g.wB)} × ${f1(g.mAw)} + ${fw(1 - g.wB)} × ${f1(g.mAs)}. Odejmij od tego średnią całości przed z poprzedniego etapu.`,
        `${fw(g.wB)} × ${f1(g.mAw)} + ${fw(1 - g.wB)} × ${f1(g.mAs)} = ${f2(gFixedB)} ms. Zmiana: ${f2(gFixedB)} − ${f2(gB)} = ${f2(gWithinB)} ms.`,
      ],
      solution: [
        `Po przy składzie przed = ${fw(g.wB)} × ${f1(g.mAw)} + ${fw(1 - g.wB)} × ${f1(g.mAs)} = ${f2(gFixedB)} ms.`,
        `Zmiana przy tym samym składzie = ${f2(gFixedB)} − ${f2(gB)} = ${f2(gWithinB)} ms.`,
      ],
      explanation: `Przy tym samym składzie build skraca klatkę o ${f2(-gWithinB)} ms. Przy składzie po wychodzi ${s2(gWithinA)} ms — inne odniesienie, ten sam kierunek.`,
      samples: { correct: fmtNum(gWithinB, 2), wrong: fmtNum(gWithinA, 2) },
    },
    {
      kind: 'wybor',
      id: '1.14-z3c',
      title: 'Co wpisać do raportu',
      prompt: 'Którą liczbę podać jako efekt buildu w Galerii?',
      options: [
        {
          id: 'staly',
          text: `Zmianę przy stałym składzie (${s2(gWithinB)} ms, przy składzie po ${s2(gWithinA)} ms): build skraca klatkę, a wzrost całości to skutek napływu słabego sprzętu.`,
          correct: true,
          why: 'Tak. Porównanie przy tym samym składzie wyłącza zmianę proporcji sprzętu, więc zostaje sam wpływ buildu. Wzrost całości trzeba opisać osobno — jako zmianę tego, kto gra.',
        },
        {
          id: 'calosc',
          text: `${s2(gTotal)} ms — to prawdziwa średnia wszystkich sesji.`,
          correct: false,
          why: 'Kusi, bo ta liczba jest policzona ze wszystkich sesji i dobrze opisuje, jak jest teraz. Ale miesza dwie zmiany naraz: build i napływ słabego sprzętu. Jako „efekt buildu” przypisuje mu wpływ zmiany składu.',
        },
        {
          id: 'zadna',
          text: 'Żadną — dane są sprzeczne.',
          correct: false,
          why: 'Kusi, bo całość i klasy pokazują przeciwne kierunki. Ale sprzeczności nie ma: obie liczby są dobrze policzone i odpowiadają na różne pytania. Raport może i powinien podać każdą z nich do jej pytania.',
        },
        {
          id: 'bez-wag',
          text: `${s2(gPlain)} ms — zwykłą średnią zmian w klasach.`,
          correct: false,
          why: `Kusi, bo wynik jest bliski. To też porównanie przy stałym składzie, tylko pół na pół, a takiego składu w Galerii nie było ani przed (${pct(g.wB)}/${pct(1 - g.wB)}), ani po (${pct(g.wA)}/${pct(1 - g.wA)}). Do raportu bierz skład, który naprawdę wystąpił, i napisz który: ${s2(gWithinB)} ms przy składzie przed albo ${s2(gWithinA)} ms przy składzie po.`,
        },
      ],
      hints: [
        'Zastanów się, na jakie pytanie odpowiada każda liczba.',
        'Efekt buildu to zmiana, która zostaje, gdy skład sprzętu się nie zmienia.',
        `Zmiana przy stałym składzie wynosi ${s2(gWithinB)} ms (skład przed) albo ${s2(gWithinA)} ms (skład po). Wzrost całości o ${f2(gTotal)} ms wynika z tego, że udział słabego sprzętu wzrósł z ${pct(g.wB)} do ${pct(g.wA)}.`,
      ],
      explanation: 'Efekt buildu podajemy przy stałym składzie, a zmianę całości opisujemy osobno jako zmianę składu.',
      samples: { correct: ['staly'], wrong: ['calosc'] },
    },
  ],
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const L = truthCompare(SHARE_BEFORE, SHARE_AFTER);
const LF = truthCompare(SHARE_BEFORE, SHARE_BEFORE);
const comp = r3((SHARE_AFTER - SHARE_BEFORE) * GAP);

const task4: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '1.14-z4',
  title: 'Raport o buildzie',
  prompt: 'Analityk napisał wniosek z danych tej lekcji. Zaznacz fragmenty, które są błędne.',
  context: `Strefa ${ZONE_NAME}, build ${BUILD_NEW}. Przed wdrożeniem: ${pct(SHARE_BEFORE)} sesji na słabym sprzęcie, średnia całości ${fm(L.before)} ms. Po: ${pct(SHARE_AFTER)} na słabym, średnia ${fm(L.after)} ms. W każdej klasie sprzętu średnia spadła o ${f1(IMPROVE)} ms.`,
  segments: [
    { id: 's1', text: `Średni czas klatki w strefie ${ZONE_NAME} wzrósł o ${f1(L.total)} ms.`, isError: false, why: 'Dobrze: to fakt o całości, policzony ze wszystkich sesji.' },
    { id: 's2', text: `Build ${BUILD_NEW} spowolnił klatkę o ${f1(L.total)} ms.`, isError: true, why: `Błąd: w każdej klasie build skrócił klatkę o ${f1(IMPROVE)} ms. Wzrost całości pochodzi ze zmiany składu, nie z buildu.` },
    { id: 's3', text: `Udział słabego sprzętu wzrósł z ${pct(SHARE_BEFORE)} do ${pct(SHARE_AFTER)}.`, isError: false, why: 'Dobrze: to zmiana składu, która tłumaczy wzrost całości.' },
    { id: 's4', text: 'Skoro całość i klasy mówią co innego, jedna z tych liczb jest źle policzona.', isError: true, why: 'Błąd: obie są policzone poprawnie. Całość mówi, jak wygląda przeciętna sesja; klasy — co zrobił build.' },
    { id: 's5', text: `Przy składzie sprzed wdrożenia średnia po wynosiłaby ${fm(r3(L.before - IMPROVE))} ms.`, isError: false, why: `Dobrze: ${fw(SHARE_BEFORE)} × ${f1(W_AFTER)} + ${fw(1 - SHARE_BEFORE)} × ${f1(S_AFTER)} = ${fm(r3(LF.after))} ms.` },
  ],
  correctReasoning: `Średnia całości wzrosła o ${f1(L.total)} ms, a w każdej klasie spadła o ${f1(IMPROVE)} ms. Rozkład: efekt składu (${fw(SHARE_AFTER)} − ${fw(SHARE_BEFORE)}) × (${f1(WEAK_MS)} − ${f1(STRONG_MS)}) = ${signed(comp, 1)} ms, zmiana wewnątrz warstw ${signed(-IMPROVE, 1)} ms. Build działa; całość urosła, bo przybyło słabego sprzętu.`,
  hints: [
    'Porównaj zmianę całości ze zmianami w klasach sprzętu.',
    'Sprawdź udziały: która klasa przybyła i ile wolniejsza jest od drugiej?',
    `Efekt składu = (${fw(SHARE_AFTER)} − ${fw(SHARE_BEFORE)}) × (${f1(WEAK_MS)} − ${f1(STRONG_MS)}) = ${signed(comp, 1)} ms; zmiana w klasach ${signed(-IMPROVE, 1)} ms; razem ${signed(L.total, 1)} ms. Build skraca klatkę, a obie liczby — całość i klasy — są poprawne.`,
  ],
  explanation: 'Błędne są fragmenty, które przypisują wzrost całości buildowi i które szukają pomyłki w rachunku. Całość i klasy odpowiadają na różne pytania.',
  samples: { correct: ['s2', 's4'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [task1, task2, task3, task4];
