/**
 * Lekcja 8.G1 — zadania: trzy stałe (fabryki szablonu karty) + predykcja „dwa serwery na zmianę”.
 * Liczby z danych zadań liczone tutaj z tych samych funkcji co w karcie (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { Env, PredictTask, Task } from '../../engine/types';
import { ALPHA, N, N_CLIP, P_USUAL, SEQ, STREAM_TASK3, TASK3_D, TASK3_N, TASK3_THRESHOLD, TASK3_WORLDS, bellRuns, countRuns, exactRuns, runMoments, runs01, runsOf, seqText, task3Rates } from './model';
import { entryGrid, pp } from './sandbox';

// ───────────────────────────── stałe 1: policz z ręcznie ─────────────────────────────

export const T1 = [0, 0, 1, 1, 1, 0, 0, 0, 1, 1];
const t1a = T1.reduce((s, v) => s + v, 0);
const t1b = T1.length - t1a;
const t1R = countRuns(T1);
const t1m = runMoments(t1a, t1b);
const t1z = bellRuns(t1R, t1a, t1b).z;
const t1ex = exactRuns(t1R, t1a, t1b);
const t1ab2 = 2 * t1a * t1b;
const sd1 = (x: number): string => fmtFixed(x, 2);

const byHand = byHandTask({
  id: '8.G1-z1',
  prompt: `Dziesięć kolejnych wejść: \`${seqText(T1)}\` (P = przycięcie, · = gładko). Policz miarę testu serii: z = (liczba serii − średnia) / rozrzut, gdzie średnia i rozrzut liczby serii dotyczą losowej kolejności tych samych wejść.`,
  result: runs01(T1),
  answer: t1z,
  digits: 2,
  tolerance: 0.03,
  solution: [
    `Przycięć ${fmtInt(t1a)}, gładkich ${fmtInt(t1b)}, serii ${fmtInt(t1R)} (${runsOf(T1).map((r) => seqText(T1.slice(r.start, r.start + r.len))).join(', ')}).`,
    `Średnia = 2 × ${fmtInt(t1a)} × ${fmtInt(t1b)} / ${fmtInt(T1.length)} + 1 = ${fmtNum(t1m.mean, 2)}.`,
    `Wariancja = ${fmtInt(t1ab2)} × (${fmtInt(t1ab2)} − ${fmtInt(T1.length)}) / (${fmtInt(T1.length)} × ${fmtInt(T1.length)} × ${fmtInt(T1.length - 1)}) = ${fmtFixed(t1m.variance, 2)}; rozrzut = pierwiastek z ${fmtFixed(t1m.variance, 2)} = ${sd1(t1m.sd)}.`,
    `z = (${fmtInt(t1R)} − ${fmtNum(t1m.mean, 2)}) / ${sd1(t1m.sd)} = ${fmtFixed(t1z, 2)}.`,
  ],
  mistakes: [
    { value: (t1R - t1m.mean) / t1m.variance, message: 'W mianowniku stoi rozrzut, czyli pierwiastek z wariancji, a nie sama wariancja.' },
    { value: (t1R - (t1m.mean - 1)) / t1m.sd, message: 'Średnia liczba serii ma na końcu „+ 1”: nawet bez żadnej zmiany jest jedna seria.' },
    { value: (t1R - 1 - t1m.mean) / t1m.sd, message: 'To liczba zmian koloru, a nie serii. Serii jest o jedną więcej niż zmian.' },
  ],
  hints: [
    `Najpierw policz serie: ${runsOf(T1).map((r) => seqText(T1.slice(r.start, r.start + r.len))).join(', ')}.`,
    `Średnia = 2 × ${fmtInt(t1a)} × ${fmtInt(t1b)} / ${fmtInt(T1.length)} + 1 = ${fmtNum(t1m.mean, 2)}; wariancja = ${fmtInt(t1ab2)} × (${fmtInt(t1ab2)} − ${fmtInt(T1.length)}) / (${fmtInt(T1.length)} × ${fmtInt(T1.length)} × ${fmtInt(T1.length - 1)}).`,
    `z = (${fmtInt(t1R)} − ${fmtNum(t1m.mean, 2)}) / ${sd1(t1m.sd)} = ${fmtFixed(t1z, 2)}.`,
  ],
  explanation: `Dokładnie: szansa co najwyżej ${fmtInt(t1R)} serii = ${fmtFixed(t1ex.lower, 3)}, dwustronnie p = 2 × ${fmtFixed(t1ex.lower, 3)} = ${fmtFixed(t1ex.two, 2)}. ${fmtInt(t1R)} serie na ${fmtInt(T1.length)} wejść nic nie znaczą: przy tak krótkim ciągu prawie każda kolejność jest „możliwa”.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const R0 = countRuns(SEQ);
const M0 = runMoments(N_CLIP, N - N_CLIP).mean;

const findError = findErrorTask({
  id: '8.G1-z2',
  context: `Notatka analityka o ${fmtInt(N)} wejściach do Tunelu z jednego wieczoru.`,
  segments: [
    { text: `Przycięć jest ${fmtPct(N_CLIP / N)}, tyle co zwykle, więc kolejność jest losowa.`, isError: true, why: 'Liczebność nic nie mówi o kolejności: te same przycięcia mogą stać na przemian albo w jednej grupie.' },
    { text: 'Liczyłem serie w kolejności czasu wejścia, a nie w kolejności sesji w tabeli.', isError: false, why: 'Dobrze: kolejność, którą sprawdzamy, to kolejność w czasie.' },
    { text: `${fmtInt(R0)} serii zamiast ${fmtNum(M0, 1)} to dowód, że przycięcie wywołuje następne.`, isError: true, why: 'Za mało serii daje też zmiana warunków w ciągu wieczoru (np. więcej słabego sprzętu). Test serii nie rozróżnia przyczyn.' },
    { text: 'Pytanie było dwustronne, więc podwoiłem szansę z lewego ogona.', isError: false, why: `Dobrze: przy pytaniu „czy kolejność jest losowa” liczymy obie strony, a umowa każe podwoić ogon po stronie wyniku (tu „co najwyżej ${fmtInt(R0)} serii”).` },
  ],
  correctReasoning: `Liczebność nie mówi nic o kolejności, więc pierwszy wniosek nie wynika z danych. ${fmtInt(R0)} serii zamiast ${fmtNum(M0, 1)} mówi tylko, że kolejność nie wygląda na losową: przyczyną może być zarażanie, ale też zmiana warunków w czasie.`,
  hints: [
    'Czego test serii w ogóle nie sprawdza, a co tylko liczy?',
    'Skąd jeszcze, poza zarażaniem, może brać się skupianie przycięć w jednym wieczorze?',
    'Błędne są zdania pierwsze (liczebność a kolejność) i trzecie (skupianie a przyczyna).',
  ],
  explanation: 'Dwa skróty myślowe: „odsetek w normie, więc kolejność losowa” i „za mało serii, więc zarażanie”. Test serii widzi tylko kolejność i nie mówi, skąd się wzięła.',
});

// ───────────────────────────── stałe 3: złam „stałą szansę w czasie” ─────────────────────────────

const ratesMemo = new Map<number, number[]>();
export function task3For(env: Env): number[] {
  let r = ratesMemo.get(env.seed);
  if (!r) {
    r = task3Rates(env.rng(STREAM_TASK3), TASK3_WORLDS);
    ratesMemo.set(env.seed, r);
  }
  return r;
}
export const TASK3_EXPECTED = 20;

const breakAssumption = breakAssumptionTask({
  id: '8.G1-z3',
  title: 'Zmiana w ciągu wieczoru',
  prompt: `${fmtInt(TASK3_N)} wejść, każde niezależne od poprzedniego. Rano (${fmtInt(TASK3_N / 2)} wejść) szansa przycięcia to ${fmtPct(P_USUAL)} − zmiana, wieczorem (${fmtInt(TASK3_N / 2)}) ${fmtPct(P_USUAL)} + zmiana. Znajdź **najmniejszą** zmianę, przy której test serii (z dzwonu, p < ${fmtNum(ALPHA, 2)}) alarmuje w ponad ${fmtPct(TASK3_THRESHOLD)} światów, choć żadne przycięcie nie wywołuje następnego.`,
  param: { id: 'zmiana', label: 'zmiana wieczorem', values: TASK3_D, format: pp },
  rates: task3For,
  threshold: TASK3_THRESHOLD,
  pick: 'smallest',
  expected: TASK3_EXPECTED,
  worlds: TASK3_WORLDS,
  rateName: 'alarmy testu serii',
  hints: [
    `Przy zerowej zmianie odsetek jest bliski ${fmtPct(ALPHA)}: wejścia są wtedy niezależne i mają stałą szansę.`,
    'Więcej przycięć wieczorem zbiera je w drugiej połowie: serie się wydłużają, a serii ubywa.',
    `Przejście przez próg leży między ${pp(TASK3_D[2])} a ${pp(TASK3_D[3])}.`,
  ],
  explanation: `Przy zmianie o ${pp(TASK3_EXPECTED)} rano przycięć jest ${fmtPct(P_USUAL - TASK3_EXPECTED / 100)}, wieczorem ${fmtPct(P_USUAL + TASK3_EXPECTED / 100)}. Żadne wejście nie zależy od poprzedniego, a test i tak często mówi „za mało serii”: niestała szansa w czasie udaje skupianie. Dlatego wynik testu serii trzeba sprawdzić w stałych warunkach.`,
});

// ───────────────────────────── predykcja: dwa serwery na zmianę ─────────────────────────────

const N4 = 120;
const ALT: number[] = Array.from({ length: N4 }, (_, i) => (i % 2 === 0 ? 1 : 0));
const a4 = ALT.reduce((s, v) => s + v, 0);
const R4 = countRuns(ALT);
const m4 = runMoments(a4, N4 - a4);
const z4 = bellRuns(R4, a4, N4 - a4);

const predictAlt: PredictTask = {
  kind: 'predykcja',
  id: '8.G1-z4',
  title: 'Dwa serwery na zmianę',
  prompt: `${fmtInt(N4)} wejść obsługują na zmianę dwa serwery: na pierwszym każde wejście kończy się przycięciem, na drugim żadne. Ciąg wygląda tak: P·P·P·… (${fmtInt(a4)} przycięć i ${fmtInt(N4 - a4)} gładkich). Ile będzie serii i co powie test serii?`,
  input: {
    type: 'choice',
    options: [
      { id: 'max', text: `${fmtInt(R4)} serii; p bardzo małe: za dużo serii (naprzemienność)` },
      { id: 'srodek', text: `około ${fmtNum(m4.mean, 1)} serii; kolejność idealnie losowa, bo przycięć i gładkich jest po równo` },
      { id: 'malo', text: '2 serie; p bardzo małe: skupianie' },
      { id: 'maxok', text: `${fmtInt(R4)} serii; p duże, bo przycięć i gładkich jest po równo` },
    ],
  },
  hints: [
    'Każda zmiana koloru to nowa seria.',
    `Ile zmian koloru jest w ciągu P·P·P·… o długości ${fmtInt(N4)}?`,
    `Przy losowej kolejności średnia = 2 × ${fmtInt(a4)} × ${fmtInt(N4 - a4)} / ${fmtInt(N4)} + 1 = ${fmtNum(m4.mean, 1)}, rozrzut ${fmtFixed(m4.sd, 2)}. Porównaj ${fmtInt(R4)} z tym przedziałem.`,
  ],
  explanation: `Serii jest ${fmtInt(R4)}, tyle ile wejść. z = (${fmtInt(R4)} − ${fmtNum(m4.mean, 1)}) / ${fmtFixed(m4.sd, 2)} = ${fmtFixed(z4.z, 1)}, p ${fmtP(z4.p)}: prawy ogon, naprzemienność. Równe liczebności nie mówią nic o kolejności.`,
  reveal: (answer) => {
    const truthText = `${fmtInt(R4)} serii, z = ${fmtFixed(z4.z, 1)}, p ${fmtP(z4.p)} (za dużo serii)`;
    if (answer === 'max') return { truthText, verdict: 'trafione', comment: 'Tak: każda zmiana koloru otwiera serię, a tak wiele serii przy losowej kolejności prawie się nie zdarza. Test łapie naprzemienność w prawym ogonie.' };
    if (answer === 'maxok') return { truthText, verdict: 'blisko', comment: `Liczba serii się zgadza, ale wniosek nie: ${fmtInt(R4)} serii to aż ${fmtFixed(z4.z, 1)} rozrzutu powyżej średniej. Po równo nie znaczy losowo.` };
    if (answer === 'srodek') return { truthText, verdict: 'daleko', comment: `Po równo nie znaczy losowo. Średnio ${fmtNum(m4.mean, 1)} serii dałoby tasowanie, a ten ciąg zmienia kolor przy każdym wejściu.` };
    return { truthText, verdict: 'daleko', comment: 'Dwie serie byłyby, gdyby wszystkie przycięcia stały razem. Tu kolor zmienia się przy każdym wejściu.' };
  },
  demo: {
    params: [],
    init: () => ({ seq: ALT }),
    view: (s: { seq: number[] }) => {
      const g = entryGrid(s.seq, { x0: -9, x1: 9, y1: 2.5, maxCols: 40 }, 'serwery');
      return {
        camera: flatCamera(20, 9, [0, 0, 0]),
        actors: [
          { kind: 'blocks', id: g.id, shape: 'box', items: g.actor },
          { kind: 'labels', id: 'serwery-podpisy', items: [{ key: 't', pos: [-9, 3.3, 0], text: `${fmtInt(N4)} wejść na zmianę: ${fmtInt(R4)} serii`, style: 'title', anchor: 'left', keepLit: true }] },
        ],
        caption: 'Kolor zmienia się przy każdym wejściu.',
      };
    },
  },
  samples: { correct: 'max', wrong: 'srodek' },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictAlt];
export const TASK_ORDER = ['8.G1-z1', '8.G1-z2', '8.G1-z3', '8.G1-z4'];
