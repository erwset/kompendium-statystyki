/** Zadania 9.10: budżet z prostej p95, zmiana straty po podniesieniu linii, nachylenie mediany (predykcja), raport do poprawki. */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Env, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  A0, B0, BUDGET, DEFAULT_SEED_910, N, STREAM_TASK, TAU, TRUTH_P95, X_ASK,
  drawSessions, fitAll, lineAt, type Fits, type Sessions,
} from './model';
import { L_SMALL, f2, plotScene, yMaxOf, type PlotLine } from './scene';

// ───────────── zadanie 1: budżet ─────────────

const Z1_B = 1.8, Z1_X = (BUDGET - A0) / Z1_B, Z1_ANS = Z1_X * 100;
const obiekty = (n: number): string => fmtCount(n, 'obiekt', 'obiekty', 'obiektów');
const z1: NumericTask = {
  kind: 'liczbowe', id: '9.10-z1', title: 'Budżet z prostej p95', unit: 'obiektów',
  prompt: `Regresja kwantylowa dla p95 w Arenie dała prostą: p95 czasu klatki = ${fmtFixed(A0, 1)} + ${fmtNum(Z1_B, 1)} × obiekty (setki). Budżet to ${fmtInt(BUDGET)} ms. Ile obiektów najwyżej może mieć scena? Podaj liczbę obiektów, nie setek.`,
  answer: Z1_ANS, tolerance: 10, answerText: obiekty(Math.round(Z1_ANS)),
  mistakes: [
    { value: Z1_X, tolerance: 0.5, message: 'To wynik w setkach obiektów, a pytanie dotyczy obiektów. Przelicz setki na obiekty.' },
    { value: (BUDGET / Z1_B) * 100, message: 'Budżet podzielono przez nachylenie bez odjęcia przesunięcia. Linia startuje od przesunięcia, nie od zera, więc najpierw trzeba je odjąć od budżetu.' },
    { value: ((BUDGET - A0) / B0) * 100, message: `Użyto nachylenia prostej średniej (${fmtNum(B0, 1)}). To budżet dla przeciętnej sesji, a pytanie dotyczy p95, więc potrzebne jest nachylenie p95.` },
  ],
  hints: [
    'Szukasz liczby obiektów, przy której p95 z modelu dochodzi do budżetu.',
    `${fmtNum(Z1_B, 1)} × x = ${fmtInt(BUDGET)} − ${fmtFixed(A0, 1)} = ${fmtFixed(BUDGET - A0, 1)}, gdzie x to obiekty w setkach.`,
    `x = ${fmtFixed(BUDGET - A0, 1)} / ${fmtNum(Z1_B, 1)} = ${fmtFixed(Z1_X, 2)} setki, czyli ${fmtFixed(Z1_X, 2)} × 100 = ${obiekty(Math.round(Z1_ANS))}`,
  ],
  solution: [
    `p95 = przesunięcie + nachylenie × obiekty (setki): ${fmtFixed(A0, 1)} + ${fmtNum(Z1_B, 1)} × x = ${fmtInt(BUDGET)}`,
    `${fmtNum(Z1_B, 1)} × x = ${fmtInt(BUDGET)} − ${fmtFixed(A0, 1)} = ${fmtFixed(BUDGET - A0, 1)}`,
    `x = ${fmtFixed(BUDGET - A0, 1)} / ${fmtNum(Z1_B, 1)} = ${fmtFixed(Z1_X, 2)} setki, czyli ${obiekty(Math.round(Z1_ANS))}`,
  ],
  explanation: `Granicę liczy się z prostej p95: przesunięcie odejmujemy od budżetu, resztę dzielimy przez nachylenie p95 i zamieniamy setki na obiekty. Prosta średniej dałaby ${obiekty(Math.round(((BUDGET - A0) / B0) * 100))}, czyli ocenę dla przeciętnej sesji.`,
  samples: { correct: fmtInt(Math.round(Z1_ANS)), wrong: fmtNum(Z1_X, 2) },
};

// ───────────── zadanie 2: zmiana straty ─────────────

const Z2_ABOVE = 30, Z2_BELOW = N - Z2_ABOVE, Z2_ANS = -TAU * Z2_ABOVE + (1 - TAU) * Z2_BELOW;
const w95 = fmtNum(TAU, 2), w05 = fmtNum(1 - TAU, 2);
const z2: NumericTask = {
  kind: 'liczbowe', id: '9.10-z2', title: 'Zmiana straty po podniesieniu linii',
  prompt: `Linia p95 przechodzi przez ${fmtInt(N)} sesji. Nad linią leży ${fmtInt(Z2_ABOVE)} sesji, pod nią ${fmtInt(Z2_BELOW)}. Podnosimy linię o 1 ms i żadna sesja nie przechodzi przez linię. O ile zmieni się strata kwantylowa? Podaj ze znakiem: minus oznacza spadek.`,
  answer: Z2_ANS, tolerance: 0.1, answerText: `${fmtNum(Z2_ANS, 1)}`,
  mistakes: [
    { value: -Z2_ANS, message: 'Znaki są odwrócone: sesje nad linią po jej podniesieniu są bliżej linii, więc ich odstępy maleją, a nie rosną.' },
    { value: -TAU * Z2_ABOVE, message: 'Pominięto sesje pod linią. One też mają odstępy: po podniesieniu linii rosną, więc dokładają do straty.' },
    { value: -Z2_ABOVE + Z2_BELOW, message: 'Obie grupy policzono z wagą 1. Strata kwantylowa dla p95 waży odstępy nad linią i pod nią różnie.' },
  ],
  hints: [
    `Sesja nad linią: odstęp maleje o 1 ms i waży ${w95}. Sesja pod linią: odstęp rośnie o 1 ms i waży ${w05}.`,
    `Zmiana od sesji nad linią to −${w95} × ${fmtInt(Z2_ABOVE)} = ${fmtNum(-TAU * Z2_ABOVE, 1)}, od sesji pod linią ${w05} × ${fmtInt(Z2_BELOW)} = ${fmtNum((1 - TAU) * Z2_BELOW, 1)}.`,
    `${fmtNum(-TAU * Z2_ABOVE, 1)} + ${fmtNum((1 - TAU) * Z2_BELOW, 1)} = ${fmtNum(Z2_ANS, 1)}`,
  ],
  solution: [
    `zmiana = −waga nad linią × sesje nad linią + waga pod linią × sesje pod linią = −${w95} × ${fmtInt(Z2_ABOVE)} + ${w05} × ${fmtInt(Z2_BELOW)}`,
    `−${fmtNum(TAU * Z2_ABOVE, 1)} + ${fmtNum((1 - TAU) * Z2_BELOW, 1)} = ${fmtNum(Z2_ANS, 1)}`,
  ],
  explanation: 'Strata maleje, więc linię opłaca się podnosić. Podnoszenie ma sens, dopóki nad linią leży więcej niż 5% sesji; dno jest tam, gdzie zysk z sesji nad linią równa się kosztowi sesji pod nią.',
  samples: { correct: fmtNum(Z2_ANS, 1), wrong: fmtNum(-Z2_ANS, 1) },
};

// ───────────── zadanie 3: nachylenie mediany (predykcja) ─────────────

export const Z3_ID = '9.10-z3';
interface Z3State { s: Sessions; f: Fits }
const z3Init = (env: Env): Z3State => { const s = drawSessions(env.rng(STREAM_TASK), N); return { s, f: fitAll(s) }; };
const SAMPLE_MED = z3Init(makeEnv(DEFAULT_SEED_910, {})).f.med.b;
const z3: PredictTask = {
  kind: 'predykcja', id: Z3_ID, title: 'Nachylenie linii mediany',
  prompt: `Nowe losowanie ${fmtInt(N)} sesji Galerii. Pomarańczowa linia to p95. **Jakie nachylenie będzie miała linia mediany?** Podaj, o ile ms rośnie mediana na każde 100 obiektów. Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 3, step: 0.05, format: (v) => `${fmtFixed(v, 2)} ms na 100 obiektów` },
  hints: [
    'Mediana to kwantyl 0,5: połowa sesji leży pod jej linią, połowa nad nią.',
    'Szum jest symetryczny: sesje rozchodzą się w górę i w dół tak samo. Co to znaczy dla środka?',
    `Środek rośnie tak jak przeciętna sesja, czyli o ok. ${fmtNum(B0, 1)} ms na 100 obiektów. Rozchodzą się tylko skraje.`,
  ],
  explanation: 'Obiekty przesuwają środek sesji o tyle, ile mówi prosta średniej, a szum rozszerza skraje symetrycznie. Dlatego mediana ma nachylenie jak średnia, a p95 znacznie większe.',
  demo: {
    params: [],
    init: z3Init,
    view: (d: Z3State, env) => {
      const answered = env.answers[Z3_ID] !== undefined;
      const lines: PlotLine[] = [{ key: 'linia', a: d.f.p95.a, b: d.f.p95.b, color: 'orange', width: 4, tag: 'linia', label: 'p95' }];
      if (answered) lines.unshift({ key: 'mediana', a: d.f.med.a, b: d.f.med.b, color: 'orange', width: 4, tag: 'mediana', label: 'mediana' }, { key: 'srednia', a: d.f.mean.a, b: d.f.mean.b, color: 'orangeSoft', width: 2, tag: 'srednia' });
      return plotScene({ s: d.s, L: L_SMALL, yMax: yMaxOf(d.s.y), lines, caption: answered ? 'Linia mediany prawie pokrywa się z prostą średniej, a linia p95 odchodzi w górę.' : 'Pomarańczowa linia: p95.' });
    },
  },
  reveal: (answer, state) => {
    const f = (state as Z3State).f, g = Number(answer), t = f.med.b, d = Math.abs(g - t);
    const verdict = d <= 0.15 ? 'trafione' : d <= 0.35 ? 'blisko' : 'daleko';
    const anchor = `W tym losowaniu: mediana ${f2(f.med.b)}, prosta średniej ${f2(f.mean.b)}, p95 ${f2(f.p95.b)}.`;
    const comment = Math.abs(g - f.p95.b) < d
      ? `Kusi, bo przed chwilą p95 miało największe nachylenie. Ale rozrzut rośnie symetrycznie w górę i w dół, więc środek rośnie tak jak średnia; rozchodzą się tylko skraje. ${anchor}`
      : verdict === 'trafione' ? `Tak: mediana rośnie tak jak średnia, bo szum jest symetryczny. ${anchor}` : `Mediana rośnie tak jak średnia, bo szum jest symetryczny: rozchodzą się tylko skraje. ${anchor}`;
    return { truthText: `${f2(t)} ms na 100 obiektów (w tym losowaniu)`, verdict, comment };
  },
  samples: { correct: Math.round(SAMPLE_MED * 20) / 20, wrong: 2.5 },
};

// ───────────── zadanie 4: znajdź błąd ─────────────

const P95_ASK = lineAt(TRUTH_P95, X_ASK), MEAN_ASK = A0 + B0 * X_ASK;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.10-z4', title: 'Raport budżetu Areny',
  prompt: 'Zaznacz fragmenty raportu z błędem w rozumowaniu.',
  context: `Raport budżetu Areny, ${fmtInt(N)} sesji.`,
  segments: [
    { id: 's1', text: `Prosta średniej: przy ${fmtInt(X_ASK * 100)} obiektach ${fmtInt(MEAN_ASK)} ms, więc budżet ${fmtInt(BUDGET)} ms jest bezpieczny dla 95% sesji.`, isError: true,
      why: `Średnia nie mówi nic o p95. W tym świecie p95 przy ${fmtInt(X_ASK * 100)} obiektach to ok. ${fmtNum(P95_ASK, 1)} ms, czyli więcej niż budżet.` },
    { id: 's2', text: `Dopasowałem regresję kwantylową dla ${fmtNum(TAU, 2)}; nad linią leży ${fmtInt(N * (1 - TAU))} z ${fmtInt(N)} sesji.`, isError: false,
      why: 'Dobrze: na dnie straty nad linią zostaje tyle sesji, ile mówi percentyl, czyli 5%.' },
    { id: 's3', text: `Do modelu p95 użyłem tylko ${fmtInt(N * (1 - TAU))} najwolniejszych sesji, bo tylko one są w ogonie.`, isError: true,
      why: 'To wybór według wyniku: zostają głównie duże sceny z dużym szumem, a prosta przez nie mierzy coś innego niż p95. Regresja kwantylowa używa wszystkich sesji.' },
    { id: 's4', text: `Linia mediany ma nachylenie ${fmtNum(B0, 1)}, a p95 ${fmtNum(TRUTH_P95.b, 1)}: obiekty wydłużają przede wszystkim wolne sesje.`, isError: false,
      why: 'Dobrze: środek rośnie jak średnia, a skraje rozchodzą się mocniej. To lejek zapisany liczbami.' },
    { id: 's5', text: 'Zapas na ogon policzyłem jako 1,645 × odchylenie reszt, ten sam dla każdej liczby obiektów.', isError: true,
      why: 'Rozrzut rośnie z obiektami, więc stały zapas jest za duży przy małych scenach i za mały przy dużych.' },
  ],
  correctReasoning: 'Średnia i stały zapas nie opisują p95, bo rozrzut rośnie z obiektami; samych najwolniejszych sesji też nie wolno wybierać. Dobry raport używa regresji kwantylowej na wszystkich sesjach i porównuje nachylenia p95 i mediany.',
  hints: [
    'Którą liczbę opisuje budżet: przeciętną sesję czy wolne sesje?',
    'Które sesje wolno wybrać do modelu, gdy interesuje nas ogon, a które nie?',
    'Błędy: wniosek o p95 ze średniej, model ogona z samych najwolniejszych sesji i stały zapas przy rosnącym rozrzucie. Regresja kwantylowa i porównanie nachyleń są dobre.',
  ],
  explanation: 'Trzy błędy: średnia zamiast p95, wybór sesji według wyniku i stały zapas przy lejku. Poprawnie: regresja kwantylowa na wszystkich sesjach.',
  samples: { correct: ['s1', 's3', 's5'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
