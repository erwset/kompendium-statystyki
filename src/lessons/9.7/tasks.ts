/** Zadania 9.7: predykcja jednego sektora (scena z ziarna), wzór z rzetelnością 0,8, rzetelność z odchyleń, plan sprawdzianu, raport z błędami. */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, Env, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { makeEnv } from '../../engine/env';
import { BETWEEN, CFG, DEFAULT_SEED_97, K, MU, N, NOISE, REL, STREAM_TASK, TOTAL_SD, TRUTH, TRUTH_REST, guessVerdictT1, makeWorld, type World } from './model';
import { L_SMALL, f1, f2, r1, r2, s2, sectorPoint, sectorScene } from './scene';

// ───────────── zadanie 1: predykcja jednego sektora ─────────────

const taskWorld = (env: Env): World => makeWorld(CFG, env.rng(STREAM_TASK));
/** Najgorszy sektor tygodnia 1 (pokazany z 1 miejscem) i oczekiwanie liczone z pokazanej liczby. */
export function worstOne(w: World): { i: number; x1: number; x2: number; expected: number } {
  const i = w.worst[0], x1 = r1(w.w1[i]);
  return { i, x1, x2: w.w2[i], expected: r2(MU + REL * (x1 - MU)) };
}
/** Środkowe 90% pojedynczego tygodnia 2 wokół oczekiwania: rozrzut = całkowity rozrzut × √(1 − rzetelność²). */
const COND_SD = TOTAL_SD * Math.sqrt(1 - REL * REL), Z90 = 1.645;
const T1_SAMPLE = worstOne(taskWorld(makeEnv(DEFAULT_SEED_97, {})));

const z1: PredictTask = {
  kind: 'predykcja', id: '9.7-z1', title: 'Najgorszy sektor za tydzień',
  prompt: `Scena pokazuje ${fmtInt(N)} sektorów w tygodniu 1; najgorszy jest podpisany. Prawdziwe poziomy sektorów różnią się o ${fmtInt(BETWEEN)} ms (odchylenie), szum tygodnia też ma ${fmtInt(NOISE)} ms, średnia Stacji to ${fmtInt(MU)} ms. **Nikt nic nie zmienia. Ile ten sektor będzie miał w tygodniu 2?**`,
  input: { type: 'slider', min: 18, max: 30, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Dlaczego ten sektor jest na szczycie listy: tylko przez swój prawdziwy poziom?',
    `Rzetelność = ${fmtInt(BETWEEN)}² / (${fmtInt(BETWEEN)}² + ${fmtInt(NOISE)}²) = ${fmtNum(REL, 2)}: zostaje tylko ta część nadwyżki nad średnią Stacji.`,
    `oczekiwany tydzień 2 = ${fmtInt(MU)} + ${fmtNum(REL, 2)} × (tydzień 1 − ${fmtInt(MU)}); wstaw podpisaną liczbę.`,
  ],
  explanation: `Najlepsza przepowiednia leży w połowie drogi między wynikiem z tygodnia 1 a średnią Stacji, bo rzetelność wynosi ${fmtNum(REL, 2)}. Pojedynczy tydzień i tak może odejść od niej o kilka ms w każdą stronę.`,
  demo: {
    params: [],
    init: (env) => ({ w: taskWorld(env) }),
    view: (s: { w: World }) => {
      const o = worstOne(s.w), opts = { w: s.w, L: L_SMALL };
      const pos = sectorPoint(opts, s.w.w1.length - 1, s.w.w1[o.i]);
      return sectorScene({ ...opts, outline: [o.i], caption: 'Tydzień 1. Obwódka: najgorszy sektor.',
        extraLabels: [{ key: 'naj', pos: [pos[0] - 0.3, pos[1] + 0.1, 0.4], text: `najgorszy: ${f1(o.x1)} ms`, style: 'value', color: 'ink', anchor: 'right', tags: ['wybrane'] }] });
    },
  },
  reveal: (answer, state) => {
    const o = worstOne((state as { w: World }).w), a = Number(answer), verdict = guessVerdictT1(a, o.x1, o.expected);
    const lo = o.expected - Z90 * COND_SD, hi = o.expected + Z90 * COND_SD;
    let comment = `Najlepsza przepowiednia to ${fmtInt(MU)} + ${fmtNum(REL, 2)} × (${f1(o.x1)} − ${fmtInt(MU)}) = ${f2(o.expected)} ms: w połowie drogi do średniej, bo rzetelność wynosi ${fmtNum(REL, 2)}. Pojedynczy tydzień jest jednak losowy: środkowe 90% wyników leży od ${f1(lo)} do ${f1(hi)} ms, a w tym losowaniu wyszło ${f1(o.x2)} ms.`;
    if (Math.abs(a - o.x1) < Math.abs(a - o.expected)) comment = `Kusi, bo sektor „jest wolny”. Ale część z tych ${f1(o.x1 - MU)} ms nadwyżki to pech tygodnia 1. ${comment}`;
    return { truthText: `oczekiwanie ${f2(o.expected)} ms (w tym losowaniu tydzień 2: ${f1(o.x2)} ms)`, verdict, comment };
  },
  samples: { correct: r1(T1_SAMPLE.expected), wrong: T1_SAMPLE.x1 },
};

// ───────────── zadanie 2: rzetelność 0,8 ─────────────

const Z2_REL = 0.8, Z2_X = 26, Z2_ANS = MU + Z2_REL * (Z2_X - MU);
const z2: NumericTask = {
  kind: 'liczbowe', id: '9.7-z2', title: 'Metryka z czterech tygodni', unit: 'ms',
  prompt: `Metrykę zmieniono na średnią z 4 tygodni; rzetelność wzrosła do ${fmtNum(Z2_REL, 2)}. Sektor ma ${fmtInt(Z2_X)} ms, średnia Stacji to ${fmtInt(MU)} ms. Czego spodziewać się w następnym okresie, jeśli nikt niczego nie zmieni?`,
  answer: Z2_ANS, tolerance: 0.05, answerText: `${fmtNum(Z2_ANS, 2)} ms`,
  mistakes: [
    { value: MU + REL * (Z2_X - MU), tolerance: 0.05, message: 'To wynik z rzetelnością z lekcji. Treść podaje inną rzetelność.' },
    { value: Z2_X, tolerance: 0.05, message: 'To przepowiednia bez żadnego powrotu, czyli założenie, że rzetelność wynosi 1.' },
    { value: MU + (1 - Z2_REL) * (Z2_X - MU), tolerance: 0.05, message: 'Nadwyżka została pomnożona przez 1 − rzetelność: to część, która wraca, a nie ta, która zostaje.' },
  ],
  hints: [
    'oczekiwanie = średnia + rzetelność × nadwyżka nad średnią.',
    `Nadwyżka sektora: ${fmtInt(Z2_X)} − ${fmtInt(MU)} = ${fmtInt(Z2_X - MU)} ms.`,
    `${fmtInt(MU)} + ${fmtNum(Z2_REL, 2)} × ${fmtInt(Z2_X - MU)} = ${fmtNum(Z2_ANS, 2)} ms (do średniej dochodzi ${fmtNum(Z2_REL * (Z2_X - MU), 2)} ms)`,
  ],
  solution: [`oczekiwanie = średnia + rzetelność × (pomiar − średnia) = ${fmtInt(MU)} + ${fmtNum(Z2_REL, 2)} × (${fmtInt(Z2_X)} − ${fmtInt(MU)}) = ${fmtNum(Z2_ANS, 2)} ms`, `Z nadwyżki ${fmtInt(Z2_X - MU)} ms zostaje ${fmtNum(Z2_REL, 2)} × ${fmtInt(Z2_X - MU)} = ${fmtNum(Z2_REL * (Z2_X - MU), 2)} ms.`],
  explanation: `Rzetelniejsza metryka mniej „wraca”: z nadwyżki ${fmtInt(Z2_X - MU)} ms zostaje ${fmtNum(Z2_REL * 100, 0)}%, a nie połowa.`,
  samples: { correct: fmtNum(Z2_ANS, 2), wrong: fmtNum(MU + REL * (Z2_X - MU), 2) },
};

// ───────────── zadanie 3: rzetelność z odchyleń ─────────────

const Z3_B = 1.5, Z3_N = 1.0, Z3_ANS = (Z3_B ** 2) / (Z3_B ** 2 + Z3_N ** 2);
const z3: NumericTask = {
  kind: 'liczbowe', id: '9.7-z3', title: 'Rzetelność tygodniowego pomiaru',
  prompt: `Prawdziwe poziomy sektorów różnią się o ${fmtFixed(Z3_B, 1)} ms (odchylenie standardowe), a szum tygodnia ma odchylenie ${fmtFixed(Z3_N, 1)} ms. Jaka jest rzetelność tygodniowego pomiaru? Podaj z dwoma miejscami po przecinku.`,
  answer: Z3_ANS, tolerance: 0.01, answerText: fmtFixed(Z3_ANS, 2),
  mistakes: [
    { value: Z3_B / (Z3_B + Z3_N), tolerance: 0.005, message: 'Wzór działa na kwadratach odchyleń, a tu podzielono same odchylenia.' },
    { value: Z3_N ** 2 / (Z3_B ** 2 + Z3_N ** 2), tolerance: 0.005, message: 'To część wariancji, którą daje szum. Rzetelność to część prawdziwych różnic.' },
    { value: Z3_B / Z3_N, tolerance: 0.005, message: 'To stosunek odchyleń, a nie część całości: rzetelność nie może przekroczyć 1.' },
    { value: Z3_B ** 2 / Z3_N ** 2, tolerance: 0.005, message: 'W mianowniku ma stać cały rozrzut (prawdziwy² + szum²), nie sam szum².' },
  ],
  hints: [
    `Wzór z kroku „Ile wróci”: działa na kwadratach odchyleń.`,
    `Kwadraty: ${fmtFixed(Z3_B, 1)}² = ${fmtFixed(Z3_B ** 2, 2)} i ${fmtFixed(Z3_N, 1)}² = ${fmtFixed(Z3_N ** 2, 2)}.`,
    `${fmtFixed(Z3_B ** 2, 2)} / (${fmtFixed(Z3_B ** 2, 2)} + ${fmtFixed(Z3_N ** 2, 2)}) = ${fmtFixed(Z3_B ** 2, 2)} / ${fmtFixed(Z3_B ** 2 + Z3_N ** 2, 2)} = ${fmtFixed(Z3_ANS, 3)}`,
  ],
  solution: [`rzetelność = rozrzut prawdziwy² / (rozrzut prawdziwy² + szum²) = ${fmtFixed(Z3_B ** 2, 2)} / ${fmtFixed(Z3_B ** 2 + Z3_N ** 2, 2)} = ${fmtFixed(Z3_ANS, 3)}`],
  explanation: `Około ${fmtNum(Z3_ANS * 100, 0)}% wariancji tygodniowych pomiarów (rozrzutu w kwadratach) to prawdziwe różnice między sektorami, reszta to szum. Skrajny sektor wróci więc o około ${fmtNum((1 - Z3_ANS) * 100, 0)}% swojej nadwyżki.`,
  samples: { correct: fmtFixed(Z3_ANS, 2), wrong: fmtFixed(Z3_B / (Z3_B + Z3_N), 2) },
};

// ───────────── zadanie 4: plan sprawdzianu ─────────────

const z4: ChoiceTask = {
  kind: 'wybor', id: '9.7-z4', title: 'Który plan oceni optymalizację',
  prompt: 'Który plan pozwoli ocenić, czy optymalizacja sektorów działa?',
  options: [
    { id: 'losowo', text: `Wybrać ${fmtInt(2 * K)} najgorszych sektorów, losowo zoptymalizować ${fmtInt(K)}, porównać zmiany obu dziesiątek.`, correct: true,
      why: 'Obie dziesiątki przeszły ten sam wybór, więc wracają do średniej tak samo; różnią się tylko optymalizacją.' },
    { id: 'przed-po', text: `Porównać ${fmtInt(K)} najgorszych przed optymalizacją i po niej.`, correct: false,
      why: `Kusi, bo to bezpośredni pomiar. Ale sama regresja do średniej daje tu średnio ${s2(TRUTH.expectedWorstChange)} ms bez żadnej naprawy.` },
    { id: 'reszta', text: `Porównać zmianę ${fmtInt(K)} najgorszych ze zmianą pozostałych ${fmtInt(N - K)}.`, correct: false,
      why: `Kusi, bo wygląda jak grupa porównawcza. Ale pozostałe wybrał ten sam pomiar i też wracają, tylko w górę: przy zerowym efekcie różnica wynosi średnio ${s2(TRUTH.expectedWorstChange - TRUTH_REST)} ms (pułapka 2).` },
    { id: 'najlepsze', text: `Zoptymalizować ${fmtInt(K)} najlepszych, bo tam wynik jest pewniejszy.`, correct: false,
      why: 'Kusi, bo „najlepsze są stabilne”. Ale one też wracają do średniej, tylko w górę, a porównania z grupą bez optymalizacji dalej brak.' },
  ],
  hints: [
    'Co robi z następnym pomiarem sam wybór „według pomiaru”?',
    'Szukaj grupy, która przeszła dokładnie ten sam wybór, a różni się tylko optymalizacją.',
    'Takiej grupy nie da się znaleźć wśród niewybranych: trzeba ją wylosować spośród wybranych.',
  ],
  explanation: 'Tylko losowanie wśród wybranych daje dwie grupy z tym samym pechem w tygodniu 1. Regresja do średniej działa na obie tak samo i odejmuje się w różnicy zmian.',
  samples: { correct: ['losowo'], wrong: ['przed-po'] },
};

// ───────────── zadanie 5: znajdź błąd ─────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.7-z5', title: 'Raport zespołu wydajności',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: 'Raport zespołu wydajności po tygodniu.',
  segments: [
    { id: 's1', text: `Wybraliśmy ${fmtInt(K)} sektorów z najwyższym czasem klatki w zeszłym tygodniu.`, isError: false, why: 'Sam wybór jest w porządku: problem zaczyna się dopiero przy odczytaniu zmiany.' },
    { id: 's2', text: `Po optymalizacji spadły średnio o ${fmtNum(-TRUTH.expectedWorstChange, 1)} ms, więc optymalizacja działa.`, isError: true, why: 'Mniej więcej tyle daje sama regresja do średniej, bez żadnej naprawy.' },
    { id: 's3', text: 'Najszybszy sektor tygodnia dostał nagrodę zespołu, bo ma najlepszą konfigurację.', isError: true, why: 'Najlepszy wynik to częściowo szczęście tygodnia (pułapka 1).' },
    { id: 's4', text: `Żeby to sprawdzić, w przyszłym tygodniu połowę z kolejnych ${fmtInt(K)} najgorszych wylosujemy do optymalizacji, a połowę zostawimy.`, isError: false, why: 'To uczciwy sprawdzian: grupa porównawcza przeszła ten sam wybór.' },
    { id: 's5', text: `Za miesiąc wszystkie sektory będą miały ok. ${fmtInt(MU)} ms, bo wyniki wracają do średniej.`, isError: true, why: 'Rozrzut całej Stacji się nie zmienia; wracają tylko wybrane skraje, a ich miejsce zajmują inne (pułapka 3).' },
  ],
  correctReasoning: 'Wybór najgorszych jest w porządku, ale ich spadek trzeba porównać z wylosowaną połową, która optymalizacji nie dostała. Najszybszy sektor to częściowo szczęście, a regresja do średniej nie wyrównuje Stacji: wracają tylko wybrane skraje.',
  hints: [
    'Co stałoby się z wybranymi sektorami, gdyby nikt ich nie optymalizował?',
    'A co dzieje się z najlepszymi w następnym tygodniu?',
    'Błędy: spadek przypisany optymalizacji (tyle daje sam powrót), nagroda za szczęście i „wszystko się wyrówna” (rozrzut stały). Wybór i plan z losowaniem są dobre.',
  ],
  explanation: 'Trzy błędy: spadek najgorszych to regresja do średniej, najlepszy sektor to częściowo szczęście, a rozrzut Stacji się nie zmienia.',
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
