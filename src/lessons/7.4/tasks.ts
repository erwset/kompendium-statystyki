/**
 * Lekcja 7.4 — zadania: dobór wariantu, dwa rachunki p, predykcja fałszywych alarmów, znajdź błąd.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ALPHA, CHOSEN_EXPECTED, EXPERIMENTS, FIXED_EXPECTED, PER_GROUP, STREAM_TASK, type Sim, alarmGuessVerdict, alarms, seTruth, simulate, stepNo } from './model';
import { L_TASK, sceneOf } from './scene';

const m1: MethodTask = {
  kind: 'dobierz-metode',
  id: '7.4-z1',
  title: 'Który wariant do którego pytania',
  prompt: `Do każdej sytuacji dobierz wariant testu. Sprawdź oba warunki z kroku ${stepNo('regula')}: kiedy wybrano kierunek i co zrobimy, jeśli wynik wyjdzie odwrotnie.`,
  options: [
    { id: 'two', label: 'dwustronny' },
    { id: 'up', label: 'jednostronny: czy wzrosło' },
    { id: 'down', label: 'jednostronny: czy spadło' },
  ],
  scenarios: [
    { id: 'a', text: 'Nowy shader w Tunelu — nie wiadomo, czy przyspieszy, czy spowolni; chcemy wiedzieć w obu przypadkach.', correct: 'two', why: 'Kierunku nikt nie ustalił (warunek 1 odpada), a wynik w każdą stronę zmienia decyzję (warunek 2 odpada).' },
    { id: 'b', text: 'Strażnik wydania: blokujemy build, jeśli czas ładowania strefy wzrósł; spadek nie zmienia decyzji (i tak wypuszczamy).', correct: 'up', why: 'Kierunek zapisany z góry (warunek 1), a spadek kończy się tak samo jak brak zmiany: wypuszczamy (warunek 2). Oba warunki spełnione.' },
    { id: 'c', text: 'Optymalizacja miała przyspieszyć Arenę; gdyby spowolniła, cofniemy ją.', correct: 'two', why: 'Kierunek jest z góry (warunek 1), ale spowolnienie zmienia decyzję — cofamy optymalizację — więc warunek 2 odpada.' },
    { id: 'd', text: 'Spojrzeliśmy na wykres: czas klatki po wdrożeniu spadł, więc testujemy, czy spadł.', correct: 'two', why: 'Kierunek wybrano po danych, więc warunek 1 odpada. Taki test jednostronny ma podwójny odsetek fałszywych alarmów.' },
  ],
  hints: ['Zapytaj przy każdej sytuacji: co zrobimy, jeśli wynik wyjdzie odwrotnie?', 'I drugie pytanie: kiedy wybrano kierunek — przed danymi czy po nich?', 'Jednostronny tylko w (b): kierunek z góry i spadek daje tę samą decyzję co brak zmiany. W (a) nie ma kierunku, w (c) spowolnienie zmienia decyzję, w (d) kierunek wybrano po danych.'],
  explanation: 'Test jednostronny wymaga obu warunków naraz: kierunku zapisanego przed danymi i tego, że wynik w drugą stronę nie zmienia decyzji. Spełnia je tylko strażnik wydania.',
  samples: { correct: { a: 'two', b: 'up', c: 'two', d: 'two' }, wrong: { a: 'two', b: 'up', c: 'down', d: 'down' } },
};

export const Z_P2 = 0.07;
const half = Z_P2 / 2;

const n2: NumericTask = {
  kind: 'liczbowe',
  id: '7.4-z2',
  title: 'p jednostronne, wynik w przewidzianą stronę',
  prompt: `Test dwustronny różnicy czasu klatki dał p = ${fmtNum(Z_P2)}. Różnica poszła w przewidzianą stronę (spadek), a kierunek zapisano przed badaniem. Ile wynosi p jednostronne?`,
  answer: half,
  tolerance: 0.001,
  answerText: fmtNum(half, 3),
  mistakes: [
    { value: 2 * Z_P2, message: 'Pomnożone zamiast podzielone. Test jednostronny zbiera jeden ogon, nie dwa razy więcej niż dwustronny.' },
    { value: 1 - half, message: 'To wzór dla wyniku w stronę przeciwną do przewidzianej. Tu wynik poszedł w przewidzianą stronę.' },
  ],
  hints: ['p dwustronne zbiera oba ogony histogramu.', 'Histogram tasowań jest symetryczny, więc oba ogony są mniej więcej równe.', `p jednostronne = p dwustronne / 2 = ${fmtNum(Z_P2)} / 2 = ${fmtNum(half, 3)}`],
  solution: [`p jednostronne (wynik w przewidzianą stronę) = p dwustronne / 2 = ${fmtNum(Z_P2)} / 2 = ${fmtNum(half, 3)}`],
  explanation: 'Wynik leży w ogonie, o który pytamy, więc liczy się tylko ten jeden ogon — połowa p dwustronnego. Wolno tak, bo kierunek zapisano przed badaniem.',
  samples: { correct: fmtNum(half, 3), wrong: fmtNum(2 * Z_P2) },
};

const n3: NumericTask = {
  kind: 'liczbowe',
  id: '7.4-z3',
  title: 'p jednostronne, wynik w przeciwną stronę',
  prompt: `Kierunek zapisano przed badaniem (spadek), ale różnica wyszła w stronę *przeciwną* — czas klatki wzrósł. p dwustronne = ${fmtNum(Z_P2)}. Ile wynosi p jednostronne?`,
  answer: 1 - half,
  tolerance: 0.001,
  answerText: fmtNum(1 - half, 3),
  mistakes: [
    { value: half, message: 'Liczymy ogon po stronie przewidzianej, a wynik leży po drugiej. Do p wchodzi wszystko, co leży od wyniku w stronę przewidzianą.' },
    { value: 1 - Z_P2, message: 'Od 1 trzeba odjąć ogon po stronie wyniku, a to tylko połowa p dwustronnego.' },
  ],
  hints: ['Test jednostronny „czy spadło” liczy wyniki od zaobserwowanego w lewo.', `Po prawej od wyniku zostaje tylko jego własny ogon: ${fmtNum(Z_P2)} / 2 = ${fmtNum(half, 3)}.`, `p jednostronne = 1 − p dwustronne / 2 = 1 − ${fmtNum(half, 3)} = ${fmtNum(1 - half, 3)}`],
  solution: [`ogon po stronie wyniku = ${fmtNum(Z_P2)} / 2 = ${fmtNum(half, 3)}`, `p jednostronne (wynik w przeciwną stronę) = 1 − ${fmtNum(half, 3)} = ${fmtNum(1 - half, 3)}`],
  explanation: 'Test „czy spadło” jest ślepy na wzrost: wynik po drugiej stronie daje p bliskie 1, czyli „brak dowodu na spadek”. O wzroście ten test nic nie powie.',
  samples: { correct: fmtNum(1 - half, 3), wrong: fmtNum(half, 3) },
};

const p4: PredictTask = {
  kind: 'predykcja',
  id: '7.4-z4',
  title: 'Strona wybrana po danych',
  prompt: `Świat bez efektu, ${fmtInt(EXPERIMENTS)} eksperymentów po ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji. W każdym analityk patrzy na znak różnicy i liczy test jednostronny w tę stronę, z poziomem istotności ${fmtNum(ALPHA)}. **Ile będzie fałszywych alarmów?**`,
  input: { type: 'number', min: 0, max: EXPERIMENTS, step: 1, format: (v) => fmtInt(v) },
  hints: ['Pomyśl, w którym ogonie analityk szuka alarmu, gdy wynik wyszedł ujemny, a w którym, gdy dodatni.', `Każdy ogon to ${fmtPct(ALPHA)} wyników świata bez efektu.`, `${fmtPct(ALPHA)} + ${fmtPct(ALPHA)} = ${fmtPct(2 * ALPHA)}, czyli ok. ${fmtInt(CHOSEN_EXPECTED)} z ${fmtInt(EXPERIMENTS)}.`],
  explanation: `Analityk zawsze sprawdza ogon, w którym wylądował wynik, więc alarmują oba ogony: ${fmtPct(ALPHA)} + ${fmtPct(ALPHA)} = ${fmtPct(2 * ALPHA)} — tyle co test dwustronny z progiem ${fmtFixed(2 * ALPHA, 2)}.`,
  demo: {
    params: [],
    init: (env) => ({ sim: simulate(env.rng(STREAM_TASK), PER_GROUP, 0) }),
    view: (s: { sim: Sim }) =>
      sceneOf(L_TASK, {
        hist: { values: s.sim.diff, hit: () => false, scaleN: EXPERIMENTS, sd: seTruth(PER_GROUP), bell: true, what: 'eksperymenty' },
        caption: `Różnice średnich w ${fmtInt(EXPERIMENTS)} eksperymentach bez efektu. Ile z nich analityk ogłosi jako alarm?`,
      }),
  },
  reveal: (answer, state) => {
    const a = alarms((state as { sim: Sim }).sim, 'chosen');
    const g = Number(answer);
    const verdict = alarmGuessVerdict(g);
    const truthText = `${fmtInt(a.total)} z ${fmtInt(EXPERIMENTS)} w tym losowaniu (rachunek: ${fmtInt(CHOSEN_EXPECTED)})`;
    if (verdict === 'trafione') return { truthText, verdict, comment: `Zgadza się z rachunkiem: dwa ogony po ${fmtPct(ALPHA)}. Symulacja odchyla się od niego o kilka alarmów w jedną albo drugą stronę.` };
    if (Math.abs(g - FIXED_EXPECTED) <= 0.3 * FIXED_EXPECTED) return { truthText, verdict, comment: `Każdy ogon daje swoje ${fmtPct(ALPHA)}, a analityk zawsze wybiera ten, w którym wylądował wynik.` };
    return { truthText, verdict, comment: `Alarm pada, gdy wynik trafi w dowolny z dwóch ogonów po ${fmtPct(ALPHA)} — razem ok. ${fmtPct(2 * ALPHA)} eksperymentów.` };
  },
  samples: { correct: CHOSEN_EXPECTED, wrong: FIXED_EXPECTED },
};

const f5: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '7.4-z5',
  title: 'Plan analizy i raport',
  prompt: 'Zaznacz fragmenty z błędem w wyborze wariantu testu.',
  context: 'Plan analizy spisany przed wdrożeniem buildu i raport po dwóch tygodniach.',
  segments: [
    { id: 's1', text: 'Przed wdrożeniem zapisaliśmy: blokujemy build, jeśli p95 czasu ładowania wzrośnie; test jednostronny „czy wzrosło”.', isError: false, why: 'Kierunek ustalony przed danymi, a spadek nie zmienia decyzji (i tak wypuszczamy). Oba warunki spełnione.' },
    { id: 's2', text: 'Wynik: p95 spadło o 0,4 s, p jednostronne = 0,98, więc nie blokujemy.', isError: false, why: 'Decyzja zgodna z planem: wynik po drugiej stronie daje p bliskie 1, a spadek i tak oznacza „wypuszczamy”.' },
    { id: 's3', text: 'Dodatkowo czas klatki spadł o 1,2 ms, p dwustronne 0,09; skoro build miał przyspieszać, podajemy p jednostronne 0,045 — istotne.', isError: true, why: 'Strona wybrana po zobaczeniu wyniku i poza planem. Taka procedura ma dwa razy więcej fałszywych alarmów; uczciwe jest p dwustronne 0,09.' },
    { id: 's4', text: 'Jednostronny test zawsze ma większą moc, więc powinien być domyślny.', isError: true, why: 'Większą moc ma tylko w przewidzianą stronę; w drugą jego moc to praktycznie zero.' },
  ],
  hints: ['Przy każdym teście sprawdź, kiedy wybrano jego stronę.', 'Jeden fragment wybiera stronę po danych, drugi uogólnia zysk mocy na obie strony.', 'Błędy: s3 (strona po danych, poza planem) i s4 (moc rośnie tylko w jedną stronę, w drugą spada do zera).'],
  explanation: 'Plan strażnika (s1, s2) spełnia oba warunki testu jednostronnego. Czas klatki (s3) dostał stronę po fakcie, a zdanie s4 pomija ślepotę na drugą stronę.',
  correctReasoning: 'Strażnik wydania słusznie testuje jednostronnie „czy wzrosło” i słusznie nie blokuje przy spadku. Dla czasu klatki raport powinien podać p dwustronne 0,09 („dane nie wystarczają”), bo strony nie zapisano w planie. Test jednostronny nie jest domyślny: kupuje moc w jedną stronę kosztem ślepoty w drugą.',
  samples: { correct: ['s3', 's4'], wrong: ['s1', 's3'] },
};

export const tasks: Task[] = [m1, n2, n3, p4, f5];
