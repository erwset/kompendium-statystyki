/**
 * Lekcja 5.7 — zadania: manipulacja (rozdziel 200 sesji), liczbowe (szacunek z udziałami), predykcja
 * (przydział po spadku odchylenia słabych), znajdź błąd, wybór.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  BUDGET, CLASS_SD, FRAME_BUDGET, NEW_WEAK_EXACT, NEW_WEAK_SD, OPT, PROP, SE_GOAL, SHARES, TRUTH, bestPartition, parts,
  seStrat, splitBudget, sum3, unweightedCenter, weakGuessVerdict, type Trio,
} from './model';
import { MS_AXIS, sceneOf } from './scene';

const allocText = (a: readonly number[]): string => a.map((n) => fmtInt(n)).join(' / ');
const W = SHARES.map((w) => fmtFixed(w, 2));
const SD = CLASS_SD.map((s) => fmtNum(s));
const ws = CLASS_SD.map((s, h) => SHARES[h] * s);

// ───────────────────────────── 1. manipulacja ─────────────────────────────

interface SplitState { alloc: Trio; trimmed: boolean; se: number }
const seText4 = (x: number): string => `${fmtFixed(x, 4)} ms`;
const splitDemo: Demo<SplitState> = {
  params: [
    { id: 'n0', label: 'Próba: słaby', kind: 'slider', default: 67, min: 1, max: BUDGET - 2, step: 1, format: (v) => fmtInt(v) },
    { id: 'n1', label: 'Próba: średni (mocny dostaje resztę)', kind: 'slider', default: 67, min: 1, max: BUDGET - 2, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env: Env) => {
    const { alloc, trimmed } = splitBudget(Number(env.params.n0), Number(env.params.n1));
    return { alloc, trimmed, se: seStrat(alloc) };
  },
  view: (s) => sceneOf({
    mix: 1, counts: s.alloc, parts: parts(s.alloc).map((p) => fmtFixed(p, 4)), axis: MS_AXIS(TRUTH),
    rows: [{ slot: 1, key: 'ten', name: `ten podział: ${fmtFixed(s.se, 4)} ms`, center: TRUTH, half: 2 * s.se, est: null }],
    caption: 'Nad pasami: liczba w próbie i wkład warstwy do błędu². Wąs: ± 2 błędy standardowe.',
  }),
  readouts: (s) => [
    { label: 'podział (słaby / średni / mocny)', text: `${allocText(s.alloc)}${s.trimmed ? ' (średni przycięty)' : ''}` },
    { label: 'błąd standardowy', text: seText4(s.se), value: Number(fmtFixed(s.se, 4).replace(',', '.')), tag: 'ten', strong: true },
  ],
  intro: `Mocny dostaje to, co zostanie z ${fmtInt(BUDGET)}.`,
};
const manip: ManipulationTask = {
  kind: 'manipulacja', id: '5.7-z1', title: `Rozdziel ${fmtInt(BUDGET)} sesji`,
  prompt: `Rozdziel ${fmtInt(BUDGET)} sesji między warstwy tak, żeby błąd standardowy średniego czasu klatki był najmniejszy: **co najwyżej ${fmtNum(SE_GOAL, 4)} ms**. Odchylenia: słaby ${SD[0]}, średni ${SD[1]}, mocny ${SD[2]} ms; udziały ${W.join(' / ')}.`,
  demo: splitDemo,
  check: (state) => {
    const s = state as SplitState, b = bestPartition();
    return { ok: Math.round(s.se * 1e4) / 1e4 <= SE_GOAL, status: `teraz: ${seText4(s.se)}; najmniejszy możliwy: ${seText4(b.se)}` };
  },
  hints: [
    'Zacznij od przydziału proporcjonalnego i przesuwaj sesje do warstwy, która wnosi najwięcej do błędu².',
    'Liczba w warstwie ma rosnąć razem z udział × odchylenie.',
    `udział × odchylenie: ${W[0]} × ${SD[0]} = ${fmtNum(ws[0], 2)}, ${W[1]} × ${SD[1]} = ${fmtNum(ws[1], 2)}, ${W[2]} × ${SD[2]} = ${fmtNum(ws[2], 2)}; ${fmtInt(BUDGET)} × ${fmtNum(ws[0], 2)} / ${fmtNum(sum3(ws), 2)} = ${fmtFixed((BUDGET * ws[0]) / sum3(ws), 1)} i podobnie dalej → ${allocText(OPT)}.`,
  ],
  explanation: `Optimum to ${allocText(bestPartition().alloc)} (${seText4(bestPartition().se)}). Próg spełnia tylko ${fmtInt(bestPartition().within)} z ${fmtInt(bestPartition().count)} możliwych podziałów, wszystkie blisko optimum: słaba warstwa dostaje ok. połowy budżetu, bo jest zmienna.`,
  samples: { correct: { n0: OPT[0], n1: OPT[1] }, wrong: { n0: PROP[0], n1: PROP[1] } },
};

// ───────────────────────────── 2. liczbowe ─────────────────────────────

export const Z2_MEANS: Trio = [24.4, 20.3, 16.1];
const z2Prod = Z2_MEANS.map((m, h) => SHARES[h] * m);
const Z2 = sum3(z2Prod), Z2_PLAIN = sum3(Z2_MEANS) / 3;
const numeric: NumericTask = {
  kind: 'liczbowe', id: '5.7-z2', title: 'Szacunek z warstw', unit: 'ms',
  prompt: `Przy przydziale ${allocText(PROP)} średnie czasu klatki w warstwach wyszły: słaby ${fmtNum(Z2_MEANS[0])} ms, średni ${fmtNum(Z2_MEANS[1])} ms, mocny ${fmtNum(Z2_MEANS[2])} ms. Udziały warstw w Arenie: ${W.join(' / ')}. Jaki jest szacunek średniego czasu klatki w Arenie?`,
  answer: Z2, tolerance: 0.01, answerText: `${fmtNum(Z2, 3)} ms`,
  mistakes: [{ value: Z2_PLAIN, tolerance: 0.01, message: 'To zwykła średnia trzech liczb: każda warstwa liczy się tak samo, choć średni sprzęt ma prawie połowę sesji.' }],
  hints: [
    'Każda warstwa liczy się tyle, ile wynosi jej udział w Arenie.',
    `Słaby: ${W[0]} × ${fmtNum(Z2_MEANS[0])} = ${fmtNum(z2Prod[0], 3)}.`,
    `${W[0]} × ${fmtNum(Z2_MEANS[0])} = ${fmtNum(z2Prod[0], 3)}; ${W[1]} × ${fmtNum(Z2_MEANS[1])} = ${fmtNum(z2Prod[1], 3)}; ${W[2]} × ${fmtNum(Z2_MEANS[2])} = ${fmtNum(z2Prod[2], 3)}; razem ${z2Prod.map((x) => fmtNum(x, 3)).join(' + ')} = ${fmtNum(Z2, 3)} ms.`,
  ],
  solution: [
    'szacunek = suma po warstwach (udział warstwy × średnia w warstwie)',
    `${W[0]} × ${fmtNum(Z2_MEANS[0])} = ${fmtNum(z2Prod[0], 3)}; ${W[1]} × ${fmtNum(Z2_MEANS[1])} = ${fmtNum(z2Prod[1], 3)}; ${W[2]} × ${fmtNum(Z2_MEANS[2])} = ${fmtNum(z2Prod[2], 3)}`,
    `razem ${z2Prod.map((x) => fmtNum(x, 3)).join(' + ')} = ${fmtNum(Z2, 3)} ms`,
  ],
  explanation: `Przy przydziale proporcjonalnym udziały w próbie i w Arenie są równe, więc ten sam wynik daje zwykła średnia wszystkich ${fmtInt(BUDGET)} sesji. Średnia trzech średnich warstw już nie.`,
  samples: { correct: fmtNum(Z2, 3), wrong: fmtNum(Z2_PLAIN, 2) },
};

// ───────────────────────────── 3. predykcja ─────────────────────────────

const newWs = [SHARES[0] * NEW_WEAK_SD, ws[1], ws[2]];
const predict: PredictTask = {
  kind: 'predykcja', id: '5.7-z3', title: 'Nowy sterownik',
  prompt: `Odchylenie czasu klatki na słabym sprzęcie spada z ${SD[0]} do ${fmtNum(NEW_WEAK_SD)} ms (nowy sterownik). Średni i mocny bez zmian: ${SD[1]} i ${SD[2]} ms; udziały ${W.join(' / ')}. **Ile sesji z ${fmtInt(BUDGET)} dostanie słaba warstwa w przydziale optymalnym?**`,
  input: { type: 'number', min: 0, max: BUDGET, step: 1, unit: 'sesji', format: (v) => `${fmtInt(v)} sesji` },
  hints: [
    'Przydział optymalny patrzy na udział × odchylenie wszystkich warstw naraz.',
    `Nowe udział × odchylenie słabych: ${W[0]} × ${fmtNum(NEW_WEAK_SD)} = ${fmtNum(newWs[0], 2)}; pozostałe bez zmian: ${fmtNum(ws[1], 2)} i ${fmtNum(ws[2], 2)}.`,
    `suma = ${newWs.map((x) => fmtNum(x, 2)).join(' + ')} = ${fmtNum(sum3(newWs), 2)}; ${fmtInt(BUDGET)} × ${fmtNum(newWs[0], 2)} / ${fmtNum(sum3(newWs), 2)} = ${fmtFixed(NEW_WEAK_EXACT, 1)}, czyli ok. ${fmtInt(Math.round(NEW_WEAK_EXACT))} sesji.`,
  ],
  explanation: `Słaba warstwa traci miejsca (z ${fmtInt(OPT[0])}), ale nie wraca do proporcjonalnych ${fmtInt(PROP[0])}: odchylenie ${fmtNum(NEW_WEAK_SD)} ms wciąż jest większe niż średnie odchylenie ważone udziałami, ${W.map((w, h) => `${w} × ${fmtNum(h === 0 ? NEW_WEAK_SD : CLASS_SD[h])}`).join(' + ')} = ${fmtNum(sum3(newWs), 2)} ms. Warstwa dostaje więcej niż proporcjonalnie tylko wtedy, gdy jej odchylenie przekracza tę średnią — porównanie z jedną inną warstwą nie wystarcza.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = weakGuessVerdict(g);
    const comment = verdict === 'trafione'
      ? `Tak: ${fmtInt(BUDGET)} × ${fmtNum(newWs[0], 2)} / ${fmtNum(sum3(newWs), 2)}.`
      : Math.abs(g - PROP[0]) <= 2
        ? `Kusi, bo odchylenie słabych zrównało się ze średnimi. Ale mocna warstwa ma dalej ${SD[2]} ms, więc słabe i średnie dostają więcej niż ich udział.`
        : Math.abs(g - OPT[0]) <= 2
          ? 'Przydział optymalny zależy od odchylenia, więc po jego spadku słaba warstwa musi stracić miejsca.'
          : 'Policz udział × odchylenie dla trzech warstw i podziel budżet w tych proporcjach.';
    return { truthText: `${fmtFixed(NEW_WEAK_EXACT, 1)}, czyli ok. ${fmtInt(Math.round(NEW_WEAK_EXACT))} sesji`, verdict, comment };
  },
  samples: { correct: Math.round(NEW_WEAK_EXACT), wrong: PROP[0] },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const UNW = unweightedCenter(OPT);
const findError: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.7-z4', title: 'Arena ponad budżetem?',
  prompt: 'Analityk podsumował próbę warstwową jednym zdaniem. **Wskaż wszystkie błędne fragmenty.**',
  context: `Plan: przydział optymalny ${allocText(OPT)} z ${fmtInt(BUDGET)} sesji. Budżet czasu klatki w Arenie: ${fmtInt(FRAME_BUDGET)} ms.`,
  segments: [
    { id: 's1', text: `Wylosowaliśmy sesje: słabych ${fmtInt(OPT[0])}, średnich ${fmtInt(OPT[1])}, mocnych ${fmtInt(OPT[2])};`, isError: false, why: 'To zgodne z planem przydziału optymalnego.' },
    { id: 's2', text: `średnia ze wszystkich ${fmtInt(BUDGET)} to ${fmtFixed(UNW, 1)} ms,`, isError: true, why: `To zwykła średnia z próby, w której słabych jest ${fmtPct(OPT[0] / BUDGET, 1)} zamiast ${fmtPct(SHARES[0])}. Średnie warstw trzeba pomnożyć przez udziały.` },
    { id: 's3', text: `więc Arena przekracza budżet ${fmtInt(FRAME_BUDGET)} ms,`, isError: true, why: 'Wniosek stoi na przesuniętej średniej. Średnia z udziałami wychodzi w okolicy prawdy, poniżej budżetu.' },
    { id: 's4', text: `a błąd standardowy ${fmtFixed(seStrat(OPT), 2)} ms potwierdza, że to pewne.`, isError: true, why: 'Błąd standardowy mierzy tylko rozrzut losowy i nie chroni przed przesunięciem ([[obciążenie]], lekcja 5.2). Do tego dotyczy szacunku z udziałami, nie zwykłej średniej.' },
  ],
  correctReasoning: `Średnie trzech warstw mnożymy przez udziały ${W.join(' / ')} i dodajemy. Taki szacunek ustawia się wokół ${fmtFixed(TRUTH, 2)} ms z błędem standardowym ${fmtFixed(seStrat(OPT), 2)} ms, czyli poniżej budżetu ${fmtInt(FRAME_BUDGET)} ms.`,
  hints: [
    'Porównaj skład próby ze składem Areny.',
    'Gdy przydział nie jest proporcjonalny, zwykła średnia z całej próby jest przesunięta w stronę nadreprezentowanej warstwy.',
    `W próbie słabych jest ${fmtPct(OPT[0] / BUDGET, 1)}, w Arenie ${fmtPct(SHARES[0])}; fragment 2 jest błędny, a 3 i 4 na nim stoją.`,
  ],
  explanation: 'Błędne są fragmenty 2, 3 i 4: średnia bez udziałów, wniosek z niej i błąd standardowy, który nie mówi nic o przesunięciu.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
};

// ───────────────────────────── 5. wybór ─────────────────────────────

const choice: ChoiceTask = {
  kind: 'wybor', id: '5.7-z5', title: 'Kiedy warstwy nic nie dają',
  prompt: 'Kiedy podział na warstwy według sprzętu **nic nie da** w porównaniu z prostą próbą losową (przy dowolnym przydziale, także optymalnym)?',
  options: [
    { id: 'a', text: 'gdy klasy mają tę samą średnią i to samo odchylenie', correct: true, why: 'Tak: nie ma różnic między warstwami do usunięcia ani zmiennej warstwy, w którą warto zainwestować. Przydział optymalny staje się proporcjonalnym, a ten daje błąd prostej próby.' },
    { id: 'b', text: 'gdy warstwy są różnej wielkości', correct: false, why: 'Kusi, bo nierówne warstwy wyglądają na kłopot. Ale wielkość niczego nie psuje: udziały wchodzą do wzoru, a zysk bierze się z różnic średnich i odchyleń.' },
    { id: 'c', text: 'gdy klasy mają tę samą średnią, ale różne odchylenia', correct: false, why: 'Kusi, bo przy przydziale proporcjonalnym zysk wtedy rzeczywiście znika. Ale przydział optymalny przesuwa sesje do zmienniejszej warstwy i dalej zmniejsza błąd.' },
    { id: 'd', text: 'gdy jedna warstwa ma dużo większy rozrzut niż pozostałe', correct: false, why: 'Kusi, bo zmienna warstwa psuje dokładność. Ale właśnie wtedy przydział optymalny zyskuje najwięcej.' },
  ],
  hints: [
    'Zysk z warstw ma dwa źródła. Jakie?',
    'Przydział proporcjonalny usuwa różnice średnich między warstwami; optymalny dodatkowo korzysta z różnic odchyleń.',
    'Gdy nie ma ani różnic średnich, ani różnic odchyleń, nie ma czego usuwać ani gdzie przesuwać sesji.',
  ],
  explanation: 'Warstwy pomagają, gdy klasy różnią się średnią (to usuwa każdy przydział warstwowy) albo odchyleniem (z tego korzysta przydział optymalny). Bez obu różnic warstwy działają jak prosta próba.',
  samples: { correct: ['a'], wrong: ['c'] },
};

export const tasks: Task[] = [manip, numeric, predict, findError, choice];
