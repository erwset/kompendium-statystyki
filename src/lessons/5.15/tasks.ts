/** Lekcja 5.15 — zadania. */
import { fmtInt, fmtNum } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ASSUMED_FPS, HW_MS, HW_ROW_SHARE, HW_TIME, TASK_TIME, hwRowShares } from './model';
import { HW_NAMES, hwScene, pct } from './scene';

const K = fmtInt(1000);

// ─────────────── 1. czas w strefie obiema metodami (studium, dwa etapy) ───────────────
export const Z1 = { min: 8, rowsW: 7200, msW: 25, rowsH: 24000, msH: 12.5 } as const;
const z1Rows = Z1.rowsW + Z1.rowsH, z1S = Z1.min * 60;
export const Z1_ROWS_S = (Z1.rowsW / z1Rows) * z1S; // 110,77 s
export const Z1_TIME_S = (Z1.rowsW * Z1.msW) / 1000; // 180 s
const z1Wrong60 = Z1.rowsW / ASSUMED_FPS;
const r1 = (x: number): string => fmtNum(x, 1);
const z1Data = `Sesja ${fmtInt(Z1.min)} min na słabym sprzęcie: ${fmtInt(Z1.rowsW)} wierszy z Warsztatu (czas klatki ${fmtNum(Z1.msW)} ms) i ${fmtInt(Z1.rowsH)} wierszy z Holu (${fmtNum(Z1.msH)} ms).`;

const z1a: NumericTask = {
  kind: 'liczbowe', id: '5.15-z1a', title: 'Warsztat po wierszach', unit: 's',
  prompt: `${z1Data} **Ile sekund gracz spędził w Warsztacie według udziału wierszy?** Wystarczy wynik w pełnych sekundach.`,
  answer: Z1_ROWS_S, tolerance: 0.5, answerText: `${r1(Z1_ROWS_S)} s`,
  mistakes: [
    { value: Z1_TIME_S, message: 'To czas z sumy czasów klatek. W tym etapie liczymy tak, jak analityk: udział wierszy razy długość sesji.' },
    { value: (Z1.rowsW / Z1.rowsH) * z1S, message: 'Podzielono przez wiersze Holu. Udział to wiersze Warsztatu przez wszystkie wiersze.' },
  ],
  hints: ['Udział wierszy Warsztatu razy długość sesji w sekundach.', `Wszystkich wierszy jest ${fmtInt(Z1.rowsW)} + ${fmtInt(Z1.rowsH)} = ${fmtInt(z1Rows)}, sesja trwa ${fmtInt(Z1.min)} × 60 = ${fmtInt(z1S)} s.`,
    `czas po wierszach = ${fmtInt(Z1.rowsW)} / ${fmtInt(z1Rows)} × ${fmtInt(z1S)} = ${r1(Z1_ROWS_S)} s`],
  solution: [`udział wierszy = ${fmtInt(Z1.rowsW)} / ${fmtInt(z1Rows)} = ${pct(Z1.rowsW / z1Rows)}`, `czas po wierszach = udział wierszy × długość sesji = ${fmtInt(Z1.rowsW)} / ${fmtInt(z1Rows)} × ${fmtInt(z1S)} = ${r1(Z1_ROWS_S)} s`],
  explanation: 'To odpowiedź z liczenia wierszy. Zakłada, że każdy wiersz to tyle samo czasu, a w Warsztacie klatki są dwa razy dłuższe niż w Holu.',
  samples: { correct: r1(Z1_ROWS_S), wrong: fmtInt(Z1_TIME_S) },
};
const z1b: NumericTask = {
  kind: 'liczbowe', id: '5.15-z1b', title: 'Warsztat ważony czasem', unit: 's',
  prompt: `${z1Data} **Ile sekund gracz naprawdę spędził w Warsztacie?**`,
  answer: Z1_TIME_S, tolerance: 0.5, answerText: `${fmtInt(Z1_TIME_S)} s`,
  mistakes: [
    { value: z1Wrong60, message: `Założono ${fmtInt(ASSUMED_FPS)} klatek na sekundę. Tu każda klatka ma swój zapisany czas trwania.` },
    { value: Z1_ROWS_S, message: 'To czas z udziału wierszy. Wiersz z Warsztatu trwa dłużej niż wiersz z Holu.' },
  ],
  hints: ['Każdy wiersz trwa tyle, ile jego klatka.', `Jedna klatka w Warsztacie trwa ${fmtNum(Z1.msW)} ms = ${fmtNum(Z1.msW / 1000, 3)} s.`,
    `czas w Warsztacie = ${fmtInt(Z1.rowsW)} × ${fmtNum(Z1.msW / 1000, 3)} = ${fmtInt(Z1_TIME_S)} s (sprawdzenie: Hol ${fmtInt(Z1.rowsH)} × ${fmtNum(Z1.msH / 1000, 4)} = ${fmtInt((Z1.rowsH * Z1.msH) / 1000)} s, razem ${fmtInt(z1S)} s)`],
  solution: [`czas w Warsztacie = suma czasów klatek = liczba wierszy × czas klatki = ${fmtInt(Z1.rowsW)} × ${fmtNum(Z1.msW / 1000, 3)} = ${fmtInt(Z1_TIME_S)} s`,
    `Sprawdzenie: Hol ${fmtInt(Z1.rowsH)} × ${fmtNum(Z1.msH / 1000, 4)} = ${fmtInt((Z1.rowsH * Z1.msH) / 1000)} s; ${fmtInt(Z1_TIME_S)} + ${fmtInt((Z1.rowsH * Z1.msH) / 1000)} = ${fmtInt(z1S)} s, czyli cała sesja.`],
  explanation: `Suma czasów klatek daje ${fmtInt(Z1_TIME_S)} s, wyraźnie więcej niż ${r1(Z1_ROWS_S)} s z udziału wierszy. Wolna strefa ma mniej wierszy na sekundę, więc liczenie wierszy zaniża jej czas.`,
  samples: { correct: fmtInt(Z1_TIME_S), wrong: fmtInt(z1Wrong60) },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '5.15-z1', title: 'Czas w Warsztacie obiema metodami',
  intro: `${z1Data} Policz czas w Warsztacie najpierw tak, jak liczy się wiersze, potem z wagą czasu klatki.`,
  prompt: 'Dwa etapy: czas po wierszach i czas ważony czasem klatki.',
  hints: ['Najpierw udział wierszy, potem suma czasów klatek.', 'Etap pierwszy: udział wierszy × długość sesji. Etap drugi: liczba wierszy × czas klatki.', `${fmtInt(Z1.rowsW)} / ${fmtInt(z1Rows)} × ${fmtInt(z1S)} = ${r1(Z1_ROWS_S)} s; ${fmtInt(Z1.rowsW)} × ${fmtNum(Z1.msW / 1000, 3)} = ${fmtInt(Z1_TIME_S)} s.`],
  explanation: 'Różnica między etapami to obciążenie zapisu co klatkę: wolny Warsztat ma za mało wierszy jak na swój czas.',
  stages: [z1a, z1b],
};

// ─────────────── 2. predykcja: udział słabego sprzętu w wierszach ───────────────
const TASK_ROWS = hwRowShares(TASK_TIME);
const listTimes = TASK_TIME.map((s) => pct(s)).join(' / '), listMs = HW_MS.map((m) => fmtNum(m, 2)).join(' / ');
const z2: PredictTask = {
  kind: 'predykcja', id: '5.15-z2', title: 'Udział słabego sprzętu w wierszach',
  prompt: `W turnieju na sprzęcie szkolnym gracze spędzają w Arenie ${listTimes} czasu gry na słabym / średnim / mocnym sprzęcie. Klatka trwa tam ${listMs} ms. **Jaki odsetek wierszy tabeli \`klatki\` z Areny pochodzi ze słabego sprzętu?**`,
  input: { type: 'slider', min: 0, max: 100, step: 0.5, format: (v) => `${fmtNum(v, 1)}%` },
  hints: ['Słaby sprzęt ma najdłuższą klatkę, więc na sekundę gry zostawia najmniej wierszy.', `Wiersze na sekundę gry każdej grupy = udział czasu × ${K} / czas klatki.`,
    `${TASK_TIME.map((s, i) => `${fmtNum(s)} × ${K} / ${fmtNum(HW_MS[i], 2)} = ${fmtNum((s * 1000) / HW_MS[i], 2)}`).join('; ')}; słaby: ${fmtNum((TASK_TIME[0] * 1000) / HW_MS[0], 2)} / ${fmtNum(TASK_TIME.reduce((a, s, i) => a + (s * 1000) / HW_MS[i], 0), 2)} = ${pct(TASK_ROWS[0])}.`],
  explanation: 'Udział wierszy grupy jest proporcjonalny do czasu grupy podzielonego przez jej czas klatki. Słaby sprzęt ma najdłuższą klatkę, więc jego udział w wierszach jest mniejszy niż udział w czasie.',
  reveal: (answer) => {
    const g = Number(answer) / 100, truth = TASK_ROWS[0], d = Math.abs(g - truth);
    const naive = Math.abs(g - TASK_TIME[0]) <= 0.02;
    const verdict = d <= 0.015 ? 'trafione' : naive ? 'daleko' : d <= 0.04 ? 'blisko' : 'daleko';
    return { truthText: pct(truth), verdict,
      comment: naive ? `To udział czasu gry. Wierszy jest mniej, bo słaby sprzęt robi najmniej klatek na sekundę.`
        : verdict === 'trafione' ? 'Dobrze: długa klatka to mniej wierszy na sekundę gry.' : g > truth ? 'Za dużo: słaby sprzęt ma mniej wierszy, niż wynika z czasu gry.' : 'Za mało: udział spada tylko o tyle, o ile klatka słabego sprzętu jest dłuższa od pozostałych.' };
  },
  demo: { params: [], init: () => ({}), view: () => hwScene(TASK_TIME, false) },
  samples: { correct: Math.round(TASK_ROWS[0] * 200) / 2, wrong: TASK_TIME[0] * 100 },
};

// ─────────────── 3. FPS sesji (nowe liczby: odpowiedź lekcji 80 FPS nie może tu pasować) ───────────────
export const Z3 = { rowsA: 9000, msA: 25, rowsT: 30000, msT: 12.5 } as const;
const z3TimeA = (Z3.rowsA * Z3.msA) / 1000, z3TimeT = (Z3.rowsT * Z3.msT) / 1000, z3Time = z3TimeA + z3TimeT; // 225 + 375 = 600 s
const z3Rows = Z3.rowsA + Z3.rowsT;
export const Z3_FPS = z3Rows / z3Time; // 65
export const Z3_FPS_ROWS = (Z3.rowsA * (1000 / Z3.msA) + Z3.rowsT * (1000 / Z3.msT)) / z3Rows; // 70,77
const sx = (ms: number): string => fmtNum(ms / 1000, 4);
const z3: NumericTask = {
  kind: 'liczbowe', id: '5.15-z3', title: 'FPS sesji',
  prompt: `Klatki sesji: ${fmtInt(Z3.rowsA)} po ${fmtNum(Z3.msA)} ms i ${fmtInt(Z3.rowsT)} po ${fmtNum(Z3.msT)} ms. **Jaki jest FPS sesji?**`,
  answer: Z3_FPS, tolerance: 0.5, answerText: `${fmtNum(Z3_FPS, 1)} FPS`,
  mistakes: [
    { value: Z3_FPS_ROWS, message: 'To średnia z kolumny fps po wierszach. Szybkie klatki liczą się w niej podwójnie.' },
    { value: (1000 / Z3.msA + 1000 / Z3.msT) / 2, message: 'To średnia dwóch wartości FPS bez wag. Grupy mają różne liczby klatek i różne czasy.' },
  ],
  hints: ['FPS sesji to liczba klatek podzielona przez czas sesji.', `Klatek jest ${fmtInt(Z3.rowsA)} + ${fmtInt(Z3.rowsT)} = ${fmtInt(z3Rows)}. Czas to suma czasów klatek.`,
    `czas = ${fmtInt(Z3.rowsA)} × ${sx(Z3.msA)} + ${fmtInt(Z3.rowsT)} × ${sx(Z3.msT)} = ${fmtInt(z3TimeA)} + ${fmtInt(z3TimeT)} = ${fmtInt(z3Time)} s; FPS = ${fmtInt(z3Rows)} / ${fmtInt(z3Time)} = ${fmtNum(Z3_FPS, 1)}`],
  solution: [`czas sesji = suma czasów klatek = ${fmtInt(z3TimeA)} + ${fmtInt(z3TimeT)} = ${fmtInt(z3Time)} s`, `FPS sesji = liczba klatek / czas sesji = ${fmtInt(z3Rows)} / ${fmtInt(z3Time)} = ${fmtNum(Z3_FPS, 1)}`],
  explanation: `To samo daje ${K} / średni czas klatki po wierszach. Średnia z kolumny fps (${fmtNum(Z3_FPS_ROWS, 1)}) jest za wysoka.`,
  samples: { correct: fmtNum(Z3_FPS, 1), wrong: fmtNum(Z3_FPS_ROWS, 1) },
};

// ─────────────── 4. które pytania wymagają ważenia czasem ───────────────
const z4: ChoiceTask = {
  kind: 'wybor', id: '5.15-z4', title: 'Kiedy ważyć czasem klatki', multiple: true,
  prompt: 'Masz tabelę `klatki` (wiersz = klatka). **Które pytania wymagają ważenia czasem trwania klatki?** Zaznacz wszystkie.',
  options: [
    { id: 'strefy', text: 'Ile czasu gracze spędzają w poszczególnych strefach?', correct: true, why: 'Pytanie o czas: wiersz z wolnej strefy trwa dłużej, więc liczy się suma czasów klatek.' },
    { id: 'chwila', text: 'Jaki czas klatki gracz czuje w przeciętnej chwili gry?', correct: true, why: 'Przeciętna chwila to średnia ważona czasem: długa klatka zajmuje więcej chwil.' },
    { id: 'sprzet', text: 'Jaki odsetek czasu gry przypada na słaby sprzęt?', correct: true, why: 'Odsetek czasu, nie wierszy: słaby sprzęt ma mniej wierszy na sekundę.' },
    { id: 'budzet', text: 'Ile klatek przekroczyło budżet 33 ms?', correct: false, why: 'Kusi, bo dane pochodzą z tej samej tabeli klatek. Ale pytanie jest o klatki, więc liczy się wiersze.' },
    { id: 'p99', text: 'Jaki jest 99. percentyl czasu klatki (p99)?', correct: false, why: 'Kusi, bo to też statystyka czasu klatki. Ale p99 klatek mówi o klatkach; wersja „p99 chwil gry” byłaby osobnym pytaniem.' },
  ],
  hints: ['Zapytaj: czy pytanie jest o czas gry, czy o klatki?', 'Pytania o klatki (ile klatek, który percentyl klatek) liczą wiersze bez wag.', 'Ważenia wymagają: czas w strefach, czas klatki w przeciętnej chwili i udział czasu gry na słabym sprzęcie.'],
  explanation: 'Ważymy czasem klatki, gdy pytanie dotyczy chwil gry albo czasu. Gdy pytanie dotyczy samych klatek, każdy wiersz liczy się po równo.',
  samples: { correct: ['strefy', 'chwila', 'sprzet'], wrong: ['strefy', 'budzet'] },
};

// ─────────────── 5. znajdź błąd ───────────────
const strong = HW_ROW_SHARE[2], strongTime = HW_TIME[2];
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.15-z5', title: 'Mocne karty w Arenie',
  prompt: 'Wskaż błędne fragmenty rozumowania.',
  context: `Tabela \`klatki\` z Areny, wszyscy gracze. Klatka trwa ${HW_MS.map((m) => fmtNum(m, 2)).join(' / ')} ms na sprzęcie ${HW_NAMES.join(' / ')}.`,
  segments: [
    { id: 's1', text: `W tabeli klatki z Areny ${pct(strong)} wierszy pochodzi z mocnego sprzętu.`, isError: false, why: 'To odczyt z tabeli, sam w sobie poprawny.' },
    { id: 's2', text: `W populacji graczy Areny mocny sprzęt ma ${pct(strongTime)} czasu gry.`, isError: false, why: 'To fakt o czasie gry, policzony z wagą czasu klatki.' },
    { id: 's3', text: 'Więc gracze z mocnym sprzętem chętniej przychodzą do Areny.', isError: true, why: `Nadwyżka wierszy wynika z zapisu: mocny sprzęt robi więcej klatek na sekundę (${fmtNum(strongTime)} / ${fmtNum(HW_MS[2], 2)} ms wobec ${fmtNum(HW_TIME[0])} / ${fmtNum(HW_MS[0], 2)} ms), a nie z zachowania graczy.` },
    { id: 's4', text: 'Dodajmy tam efekty dla mocnych kart.', isError: true, why: 'Decyzja stoi na błędnym wniosku: mocny sprzęt ma tylko tyle czasu gry, ile mówi fragment drugi.' },
  ],
  correctReasoning: `Udział wierszy (${pct(strong)}) jest większy od udziału czasu (${pct(strongTime)}), bo zapis co klatkę daje szybkim maszynom więcej wierszy na sekundę. O tym, ile grają w Arenie gracze z mocnym sprzętem, mówi udział czasu, nie udział wierszy.`,
  hints: ['Porównaj dwa odsetki: wierszy i czasu gry.', 'Skąd bierze się nadwyżka wierszy, skoro udział czasu jest mniejszy?', `Wierszy na sekundę gry: mocny ${fmtNum(strongTime)} × ${K} / ${fmtNum(HW_MS[2], 2)}, słaby ${fmtNum(HW_TIME[0])} × ${K} / ${fmtNum(HW_MS[0], 2)} — różnicę tworzy czas klatki, nie zachowanie.`],
  explanation: 'Fragmenty 3 i 4 są błędne: nadreprezentacja w wierszach to skutek schematu zapisu, nie wyboru graczy.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
