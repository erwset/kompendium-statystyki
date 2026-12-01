/**
 * Lekcja 4.14 — zadania. Liczby z model.ts (rachunek dokładny, niezależny od ziarna).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { ARENA, DIGITS, GALERIA, HOL, INPUT, KEY_SMALL, N, PCT_DIGITS, TRIALS, TUNEL, exactMatrix, factorial, nameOf, pathCount, stepNo } from './model';
import { type MatrixState, flatScene, matrixState } from './sandbox';
import { CAM_ROW, sceneOf } from './scene';

const PERMS = factorial(N), PATHS_FY = pathCount('fy', N)!, PATHS_NAIVE = pathCount('naive', N)!, PATHS_BUG = pathCount('sattolo', N)!;
const NAIVE = exactMatrix('naive', N), COMP = exactMatrix('comparator', N);
const prod = (from: number, to: number): string => Array.from({ length: from - to + 1 }, (_, s) => fmtInt(from - s)).join(' × ');
const LAST = N - 1;

const z1: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.14-z1', title: 'Trzy implementacje tasowania',
  prompt: 'Które implementacje tasują źle, czyli nie dają każdego ułożenia z tą samą szansą? Zaznacz wszystkie błędne.',
  context: `Lista ${fmtInt(N)} stref na pozycjach 0–${LAST}. \`los(a, b)\` daje liczbę całkowitą od a do b włącznie, bez obciążenia. \`zamień(i, j)\` zamienia strefy na pozycjach i oraz j.`,
  segments: [
    { id: 'a', text: `(A) dla i od 0 do ${LAST}: j = los(0, ${LAST}); zamień(i, j)`, isError: true,
      why: `Tasowanie naiwne: ${fmtInt(N)} losowań po ${fmtInt(N)} wyników daje ${fmtInt(PATHS_NAIVE)} ścieżek, a ${fmtInt(PATHS_NAIVE)} / ${fmtInt(PERMS)} = ${fmtNum(PATHS_NAIVE / PERMS, 1)} — po równo się nie da. ${nameOf(GALERIA)} wypada pierwsza w ${fmtPct(NAIVE[GALERIA * N], PCT_DIGITS)} przebiegów.` },
    { id: 'b', text: `(B) dla i od ${LAST} do 1: j = los(0, i − 1); zamień(i, j)`, isError: true,
      why: `Błąd o jeden: ${prod(N - 1, 1)} = ${fmtInt(PATHS_BUG)} ścieżek. Strefa nigdy nie zostaje na pozycji i, więc ${fmtInt(PERMS - PATHS_BUG)} z ${fmtInt(PERMS)} ułożeń nie wypada wcale.` },
    { id: 'c', text: `(C) dla i od ${LAST} do 1: j = los(0, i); zamień(i, j)`, isError: false,
      why: `Fisher–Yates: ${prod(N, 2)} = ${fmtInt(PATHS_FY)} ścieżek, po jednej na każde ułożenie.` },
  ],
  correctReasoning: `Policz ścieżki. Poprawne tasowanie ${fmtInt(N)} stref ma ich dokładnie ${fmtInt(PERMS)} (tyle, ile ułożeń), a każda daje inne ułożenie. (A) ma ${fmtInt(PATHS_NAIVE)} — nie dzieli się przez ${fmtInt(PERMS)}. (B) ma ${fmtInt(PATHS_BUG)} — za mało, żeby objąć wszystkie ułożenia. (C) ma ${fmtInt(PATHS_FY)}.`,
  hints: [
    'Nie oceniaj po wyglądzie kodu. Policz, ile różnych ciągów losowań może zajść w każdej wersji.',
    `Liczba ścieżek to iloczyn liczb możliwych wyników kolejnych losowań. W (A) każde losowanie ma ${fmtInt(N)} wyników.`,
    `(A): ${Array(N).fill(fmtInt(N)).join(' × ')} = ${fmtInt(PATHS_NAIVE)}, nie dzieli się przez ${fmtInt(PERMS)}. (B): ${prod(N - 1, 1)} = ${fmtInt(PATHS_BUG)} < ${fmtInt(PERMS)}. (C): ${prod(N, 2)} = ${fmtInt(PATHS_FY)}.`,
  ],
  explanation: `Błędne są (A) i (B). Różnią się od (C) jednym miejscem: zakresem losowania. Tylko w (C) liczba ścieżek równa się liczbie ułożeń.`,
  samples: { correct: ['a', 'b'], wrong: ['a', 'c'] },
};

const z2: NumericTask = {
  kind: 'liczbowe', id: '4.14-z2', title: 'Ile ułożeń daje błąd o jeden', unit: 'ułożeń',
  prompt: `Implementacja (B) z zadania 1: „dla i od ${LAST} do 1: j = los(0, i − 1); zamień(i, j)”. **Ile różnych ułożeń ${fmtInt(N)} stref może dać?**`,
  answer: PATHS_BUG, tolerance: 0.5, answerText: `${fmtInt(PATHS_BUG)} ułożeń`,
  mistakes: [
    { value: PERMS, message: 'Tyle daje poprawny Fisher–Yates. Tu przy każdym obrocie pętli jest o jedną możliwość mniej.' },
    { value: PERMS - PATHS_BUG, message: 'Nie odejmuj na oko. Policz wprost, ile ciągów losowań ma ta pętla.' },
    { value: 0, message: 'Każdy obrót coś zamienia, ale ułożeń jest wiele. Policz możliwości losowania w każdym obrocie pętli.' },
  ],
  hints: [
    'Policz, ile możliwości losowania jest w każdym obrocie pętli, i pomnóż.',
    `Przy i = ${LAST} losujemy z 0 … ${LAST - 1} (${fmtInt(N - 1)} możliwości), przy i = ${LAST - 1} z 0 … ${LAST - 2} (${fmtInt(N - 2)}), i tak dalej.`,
    `${prod(N - 1, 1)} = ${fmtInt(PATHS_BUG)}; każda ścieżka daje inne ułożenie.`,
  ],
  solution: [
    `liczba ścieżek = możliwości przy i = ${LAST} × … × możliwości przy i = 1 = ${prod(N - 1, 1)} = ${fmtInt(PATHS_BUG)}`,
    `Strefa postawiona na pozycję i już się nie rusza, więc różne ścieżki dają różne ułożenia: ${fmtInt(PATHS_BUG)} ułożeń z ${fmtInt(PERMS)} możliwych.`,
  ],
  explanation: `Ta pętla to algorytm Sattolo. Daje tylko ułożenia, w których żadna strefa nie stoi na swoim miejscu z listy — ${fmtInt(PATHS_BUG)} z ${fmtInt(PERMS)}.`,
  demo: {
    params: [],
    init: () => ({}),
    view: () => sceneOf({ row: { order: INPUT, showIndex: true }, caption: `Pętla idzie od i = ${LAST} do i = 1. W każdym obrocie zamienia pozycję i z pozycją j = los(0, i − 1).`, camera: CAM_ROW }),
  },
  samples: { correct: fmtInt(PATHS_BUG), wrong: fmtInt(PERMS) },
};

const truthPct = NAIVE[TUNEL * N] * 100;
/** Pozycja (od 0), na której Tunel ląduje najczęściej. */
const TUNEL_TOP = (() => { let b = 0; for (let p = 1; p < N; p++) if (NAIVE[TUNEL * N + p] > NAIVE[TUNEL * N + b]) b = p; return b; })();
export const Z3_HIT = 0.8, Z3_NEAR = 2.2;
const z3: PredictTask = {
  kind: 'predykcja', id: '4.14-z3', title: 'Tunel na początku trasy',
  prompt: `Tasowanie naiwne ${fmtInt(N)} stref (${nameOf(TUNEL)} jest przedostatni na liście wejściowej). **W jakim odsetku przebiegów ${nameOf(TUNEL)} będzie pierwszy na trasie?**`,
  input: { type: 'slider', min: 0, max: 40, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Uczciwie byłoby 1/6. Zastanów się, czy strefa z dalszej części listy ma łatwiej, czy trudniej trafić na początek.',
    `W kroku ${stepNo('macierz')} ${nameOf(GALERIA)} (${GALERIA + 1}. na liście) była pierwsza w ${fmtPct(NAIVE[GALERIA * N], PCT_DIGITS)}, ${nameOf(ARENA)} (${ARENA + 1}.) w ${fmtPct(NAIVE[ARENA * N], PCT_DIGITS)}. Im dalej na liście, tym trudniej trafić na początek.`,
    `Komórka (${nameOf(TUNEL)}, miejsce 1) w macierzy dokładnej: ${fmtFixed(NAIVE[TUNEL * N], DIGITS)}, czyli ${fmtPct(NAIVE[TUNEL * N], PCT_DIGITS)}.`,
  ],
  explanation: `Dokładnie ${fmtPct(NAIVE[TUNEL * N], PCT_DIGITS)}. ${nameOf(TUNEL)} najczęściej ląduje o jedno miejsce przed swoim miejscem na liście (miejsce ${TUNEL_TOP + 1}: ${fmtFixed(NAIVE[TUNEL * N + TUNEL_TOP], DIGITS)}), a na początek trafia rzadziej niż w 1/6.`,
  reveal: (answer, state) => {
    const g = Number(answer), s = state as MatrixState, sim = s.sim[TUNEL * N] * 100;
    const truthText = `${fmtNum(truthPct, 1)}% (w symulacji ${fmtInt(TRIALS)} przebiegów: ${fmtNum(sim, 1)}%)`;
    const tail = `${nameOf(TUNEL)} najczęściej ląduje o jedno miejsce przed swoim miejscem na liście (miejsce ${TUNEL_TOP + 1}: ${fmtFixed(NAIVE[TUNEL * N + TUNEL_TOP], DIGITS)}), a na początek trafia rzadziej niż w 1/6.`;
    if (Math.abs(g - 100 / N) <= 0.3) return { truthText, verdict: 'daleko', comment: `„Każda strefa po równo” — tak byłoby przy dobrym tasowaniu. Naiwne nie jest równe. ${tail}` };
    const d = Math.abs(g - truthPct);
    if (d <= Z3_HIT) return { truthText, verdict: 'trafione', comment: `Dobrze. ${tail}` };
    if (d <= Z3_NEAR) return { truthText, verdict: 'blisko', comment: `Kierunek dobry, rachunek niedokładny. ${tail}` };
    return { truthText, verdict: 'daleko', comment: g > 100 / N ? `${nameOf(TUNEL)} wypada pierwszy rzadziej niż 1/6, nie częściej. ${tail}` : `Za mało. ${tail}` };
  },
  demo: {
    params: [],
    init: (env) => matrixState(env, 'naive', N, KEY_SMALL, TRIALS),
    view: (s: MatrixState) => flatScene(s, `Tasowanie naiwne: ${fmtInt(TRIALS)} przebiegów i rachunek dokładny. Kolumna 1, wiersz „${nameOf(TUNEL)}” — ${nameOf(TUNEL)} na początku trasy.`),
  },
  samples: { correct: Math.round(truthPct * 10) / 10, wrong: Math.round(1000 / N) / 10 },
};

const z4: OrderTask = {
  kind: 'kolejnosc', id: '4.14-z4', title: 'Fisher–Yates po kolei',
  prompt: 'Ułóż kroki tasowania Fishera–Yatesa dla listy n elementów (pozycje od 0 do n − 1).',
  items: [
    { id: 'start', text: 'Ustaw i na ostatnią pozycję (n − 1).', why: 'Idziemy od końca: prawa część listy po kolei staje się gotowa.' },
    { id: 'losuj', text: 'Wylosuj j od 0 do i włącznie, bez obciążenia.', why: 'Włącznie z i, bo element może zostać na miejscu; bez obciążenia (lekcja 4.13), bo każda ścieżka ma mieć tę samą szansę.' },
    { id: 'zamien', text: 'Zamień elementy na pozycjach i oraz j.', why: 'Wylosowany element staje na pozycji i i już się nie rusza.' },
    { id: 'zmniejsz', text: 'Zmniejsz i o jeden.', why: 'Następne losowanie idzie tylko spośród elementów jeszcze nieustawionych.' },
    { id: 'powtarzaj', text: 'Powtarzaj losowanie i zamianę, aż i = 0.', why: 'Na pozycję 0 zostaje ostatni element — tu losowanie nie ma wyboru.' },
    { id: 'oddaj', text: 'Oddaj listę.', why: 'Każde ułożenie ma dokładnie jedną ścieżkę, więc tę samą szansę.' },
  ],
  hints: [
    'Algorytm idzie od końca listy do początku.',
    'W każdym obrocie: najpierw losowanie, potem zamiana, potem przesunięcie i.',
    'ustaw i → wylosuj j z 0 … i → zamień i z j → zmniejsz i → powtarzaj aż i = 0 → oddaj listę.',
  ],
  explanation: 'Liczba ścieżek to n × (n − 1) × … × 2, czyli tyle, ile ułożeń: po jednej na każde ułożenie.',
  samples: { correct: ['start', 'losuj', 'zamien', 'zmniejsz', 'powtarzaj', 'oddaj'], wrong: ['start', 'zamien', 'losuj', 'zmniejsz', 'powtarzaj', 'oddaj'] },
};

const swapsPaths = ((N * N) ** N);
const z5: ChoiceTask = {
  kind: 'wybor', id: '4.14-z5', title: `Które dają ${fmtInt(PERMS)} ułożeń po równo`, multiple: true,
  prompt: `Które metody dają każde z ${fmtInt(PERMS)} ułożeń ${fmtInt(N)} stref z tą samą szansą? Zaznacz wszystkie.`,
  options: [
    { id: 'a', text: `Fisher–Yates od końca: dla i od ${LAST} do 1: j = los(0, i); zamień(i, j)`, correct: true, why: `Tak: ${prod(N, 2)} = ${fmtInt(PATHS_FY)} ścieżek, po jednej na ułożenie.` },
    { id: 'b', text: `Fisher–Yates od przodu: dla i od 0 do ${LAST - 1}: j = los(i, ${LAST}); zamień(i, j)`, correct: true, why: `Tak. Kusi „nie”, bo kierunek inny niż w lekcji. Ale ścieżek nadal ${prod(N, 2)} = ${fmtInt(PATHS_FY)}, a strefa postawiona na pozycję i już się nie rusza.` },
    { id: 'c', text: 'Sortowanie po losowym kluczu 64-bitowym', correct: true, why: 'Tak. Kusi „nie” po pułapce z małym kluczem. Ale przy sześciu kluczach 64-bitowych remis praktycznie się nie zdarza, a bez remisów każde ułożenie kluczy jest równie prawdopodobne.' },
    { id: 'd', text: 'Sortowanie z losowym porównaniem (każde porównanie losowo: „mniejsze” albo „większe”)', correct: false, why: `Kusi, bo każde porównanie jest losowe. Ale przy sortowaniu przez scalanie ${nameOf(HOL)} jest pierwszy w ${fmtPct(COMP[HOL * N], PCT_DIGITS)} przebiegów zamiast ${fmtPct(1 / N, PCT_DIGITS)}.` },
    { id: 'e', text: `${fmtInt(N)} razy zamienić dwie losowe pozycje`, correct: false, why: `Kusi, bo „dużo mieszania”. Ale ścieżek jest (${fmtInt(N)} × ${fmtInt(N)})^${fmtInt(N)} = ${fmtInt(swapsPaths)}, a to nie dzieli się przez ${fmtInt(PERMS)} (wychodzi ${fmtNum(swapsPaths / PERMS, 1)}) — części ułożeń przypada więcej ścieżek.` },
  ],
  hints: [
    'Dla każdej metody zapytaj: czy wszystkie ułożenia mają tyle samo równie prawdopodobnych ścieżek?',
    'Kierunek pętli nie ma znaczenia, jeśli wybór maleje o jeden przy każdym losowaniu.',
    `(a) i (b): ${fmtInt(PATHS_FY)} ścieżek; (c): remisy praktycznie nie występują; (d): ${nameOf(HOL)} pierwszy w ${fmtPct(COMP[HOL * N], PCT_DIGITS)}; (e): ${fmtInt(swapsPaths)} nie dzieli się przez ${fmtInt(PERMS)}.`,
  ],
  explanation: 'Poprawne są (a), (b) i (c). Fisher–Yates działa w obu kierunkach, a sortowanie po długim kluczu — dopóki klucze się nie powtarzają.',
  samples: { correct: ['a', 'b', 'c'], wrong: ['a', 'd'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
