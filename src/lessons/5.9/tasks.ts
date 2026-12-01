/** Lekcja 5.9 — zadania. Liczby przeliczone w Pythonie (raport autora). */
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ERROR_COUNT, MS_DIGITS, NORMAL_COUNT, PCT_DIGITS, P_ERROR, P_NORMAL, estimates, expectedDay, kishVerdict } from './model';
import { sceneOf } from './scene';

// ─────────────── 1–2. Stacja z próby ───────────────

export const Z1 = { normal: 62_418, errors: 2_987 } as const;
const W_N = 1 / P_NORMAL, W_E = 1 / P_ERROR;
export const Z1_TOTAL = Z1.normal * W_N + Z1.errors * W_E;
const Z1_ROWS = Z1.normal + Z1.errors;
const z1Data = `W próbie jest ${fmtInt(Z1.normal)} zwykłych zdarzeń (szansa ${fmtPct(P_NORMAL)}) i ${fmtInt(Z1.errors)} błędów (szansa ${fmtPct(P_ERROR)})`;

const z1: NumericTask = {
  kind: 'liczbowe', id: '5.9-z1', title: 'Ile zdarzeń było w Stacji', unit: 'zdarzeń',
  prompt: `${z1Data}. **Ile zdarzeń było w Stacji?**`,
  answer: Z1_TOTAL, tolerance: 10, answerText: `${fmtInt(Z1_TOTAL)} zdarzeń`,
  mistakes: [
    { value: Z1_ROWS, tolerance: 10, message: 'To liczba wierszy próby. Każdy zwykły wiersz zastępuje więcej niż jedno zdarzenie.' },
    { value: Z1_ROWS * W_N, tolerance: 10, message: 'Przeskalowane zostały także błędy. Błędy trafiają do próby wszystkie, więc każdy zastępuje tylko siebie.' },
  ],
  hints: [
    'Każdy wiersz zastępuje 1 / szansa zdarzeń.',
    `Waga zwykłego wiersza to 1 / ${fmtFixed(P_NORMAL, 2)} = ${fmtInt(W_N)}, waga błędu 1 / ${fmtInt(P_ERROR)} = ${fmtInt(W_E)}.`,
    `${fmtInt(Z1.normal)} × ${fmtInt(W_N)} = ${fmtInt(Z1.normal * W_N)}; ${fmtInt(Z1.errors)} × ${fmtInt(W_E)} = ${fmtInt(Z1.errors * W_E)}; razem ${fmtInt(Z1.normal * W_N)} + ${fmtInt(Z1.errors * W_E)} = ${fmtInt(Z1_TOTAL)}`,
  ],
  solution: [
    'liczba zdarzeń = suma wag = zwykłych × waga zwykłego + błędów × waga błędu',
    `${fmtInt(Z1.normal)} × ${fmtInt(W_N)} + ${fmtInt(Z1.errors)} × ${fmtInt(W_E)} = ${fmtInt(Z1_TOTAL)}`,
  ],
  explanation: 'To oszacowanie Horvitza–Thompsona: każdy wiersz liczy się tyle razy, ile zdarzeń reprezentuje.',
  samples: { correct: fmtInt(Z1_TOTAL), wrong: fmtInt(Z1_ROWS) },
};

const Z2_SHARE = (Z1.errors * W_E) / Z1_TOTAL;
const Z2_NAIVE = Z1.errors / Z1_ROWS;
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.9-z2', title: 'Odsetek błędów naprawdę', unit: '%',
  prompt: `${z1Data}. **Jaki odsetek zdarzeń w Stacji to błędy?** Podaj w procentach z dwoma miejscami po przecinku.`,
  answer: 100 * Z2_SHARE, tolerance: 0.005, answerText: fmtPct(Z2_SHARE, PCT_DIGITS),
  mistakes: [{ value: 100 * Z2_NAIVE, tolerance: 0.01, message: 'W mianowniku są wiersze próby, a pytanie dotyczy zdarzeń w Stacji. Mianownik też potrzebuje wag.' }],
  hints: [
    'Odsetek to błędy w Stacji podzielone przez wszystkie zdarzenia w Stacji, oba liczone z wag.',
    `Błędów w Stacji jest ${fmtInt(Z1.errors)} × ${fmtInt(W_E)} = ${fmtInt(Z1.errors * W_E)}; wszystkich zdarzeń tyle, ile w zadaniu o liczbie zdarzeń.`,
    `${fmtInt(Z1.errors)} / ${fmtInt(Z1_TOTAL)} = ${fmtPct(Z2_SHARE, PCT_DIGITS)}`,
  ],
  solution: [
    'odsetek błędów = błędy z wagami / suma wag',
    `${fmtInt(Z1.errors)} / (${fmtInt(Z1.normal)} × ${fmtInt(W_N)} + ${fmtInt(Z1.errors)} × ${fmtInt(W_E)}) = ${fmtInt(Z1.errors)} / ${fmtInt(Z1_TOTAL)} = ${fmtPct(Z2_SHARE, PCT_DIGITS)}`,
  ],
  explanation: `Z samych wierszy wychodzi ${fmtPct(Z2_NAIVE, PCT_DIGITS)}, prawie ${krotnie(Z2_NAIVE / Z2_SHARE, 0)} za dużo: błędy są w próbie nadreprezentowane.`,
  samples: { correct: fmtFixed(100 * Z2_SHARE, 2), wrong: fmtFixed(100 * Z2_NAIVE, 2) },
};

// ─────────────── 3. Kish przy 1% ───────────────

const P_LOW = 0.01;
const LOW = expectedDay(P_LOW), LOW_E = estimates(LOW);
const z3: PredictTask = {
  kind: 'predykcja', id: '5.9-z3', title: `Ilu wierszom odpowiada próba przy ${fmtPct(P_LOW)}`,
  prompt: `Ustawiamy szansę zwykłych na ${fmtPct(P_LOW)}, błędy dalej wszystkie. W tabeli jest ${fmtInt(LOW.kN)} zwykłych wierszy z wagą ${fmtInt(LOW_E.wN)} i ${fmtInt(LOW.kE)} wierszy błędów z wagą ${fmtInt(LOW_E.wE)}, razem ${fmtInt(LOW_E.rows)}. **Ilu wierszom o równych wagach odpowiada ta próba, gdy liczymy dla całej Stacji średnie niezwiązane z typem zdarzenia (np. udział strefy wśród wszystkich zdarzeń)?**`,
  input: { type: 'number', min: 0, max: 20_000, step: 1, unit: 'wierszy', format: (v) => fmtInt(v) },
  hints: [
    'Wiersze błędów mają małą wagę: zajmują miejsce, ale do średniej dla całości, niezwiązanej z typem zdarzenia, dokładają mało.',
    `Efektywna liczebność Kisha = (suma wag)² / suma kwadratów wag. Suma wag to ${fmtInt(LOW_E.weightSum)}.`,
    `${fmtInt(LOW_E.weightSum)} × ${fmtInt(LOW_E.weightSum)} / (${fmtInt(LOW.kN)} × ${fmtInt(LOW_E.wN ** 2)} + ${fmtInt(LOW.kE)} × ${fmtInt(LOW_E.wE ** 2)}) = ${fmtInt(LOW_E.weightSum ** 2)} / ${fmtInt(LOW_E.sumSquares)} = ${fmtInt(LOW_E.kish)}`,
  ],
  explanation: `Około ${fmtInt(LOW_E.kish)}, czyli mniej niż ${fmtInt(LOW_E.rows)} wierszy tabeli: ok. ${fmtPct(1 - LOW_E.kish / LOW_E.rows)} miejsca zajmują wiersze, które takim średnim dla całości prawie nic nie dają. Zastrzeżenie: to dotyczy tylko wielkości niezwiązanych z typem zdarzenia. Dla odsetka błędów i czasu klatki waga zależy od mierzonej wielkości i Kish ich nie opisuje: przy odsetku błędów zapis wszystkich błędów mocno zmniejsza błąd szacunku.`,
  demo: { params: [], init: () => ({}), view: () => sceneOf({ day: LOW, stretch: 1, weighted: 0, mode: 'kish', showKish: false, caption: 'Klocki tabeli rozciągnięte do szerokości wiersze × waga.' }) },
  reveal: (answer) => {
    const g = Number(answer), verdict = kishVerdict(g, LOW_E.kish, LOW_E.rows), truthText = `${fmtInt(LOW_E.kish)} przy ${fmtInt(LOW_E.rows)} wierszach`;
    if (verdict === 'trafione') return { truthText, verdict, comment: 'Dobrze. Nierówne wagi kosztują: część wierszy prawie nie pracuje na średnie dla całości.' };
    if (Math.abs(g - LOW_E.rows) <= Math.abs(g - LOW_E.kish)) return { truthText, verdict, comment: 'To prawie sama liczba wierszy. Przy nierównych wagach wiersz o małej wadze daje średniej mniej niż wiersz o dużej.' };
    return { truthText, verdict, comment: g < LOW_E.kish ? 'Za mało: zwykłe wiersze, których jest najwięcej, mają równe wagi i pracują w pełni.' : 'Kierunek dobry, ale koszt jest większy: policz (suma wag)² / suma kwadratów wag.' };
  },
  samples: { correct: Math.round(LOW_E.kish), wrong: LOW_E.rows },
};

// ─────────────── 4. które zapytanie ───────────────

const EXP = estimates(expectedDay());
const TIME_W = EXP.weightedMean * EXP.weightSum, TIME_RAW = EXP.naiveMean * EXP.rows;
const z4: ChoiceTask = {
  kind: 'wybor', id: '5.9-z4', title: 'Które zapytanie daje średnią dla Stacji',
  prompt: 'Tabela próby ma kolumny `czas_klatki_ms` i `szansa` (szansa wylosowania wiersza). **Które zapytanie daje średni czas klatki w chwili zdarzenia dla całej Stacji?**',
  options: [
    { id: 'a', text: '`AVG(czas_klatki_ms)`', correct: false, why: `Kusi, bo to zwykła średnia z kolumny. Ale każdy wiersz liczy się w niej raz, więc błędy ważą za dużo: na liczbach oczekiwanych ${fmtFixed(EXP.naiveMean, MS_DIGITS)} zamiast ${fmtFixed(EXP.weightedMean, MS_DIGITS)} ms.` },
    { id: 'b', text: '`SUM(czas_klatki_ms / szansa) / SUM(1 / szansa)`', correct: true, why: 'Licznik to suma czasu dla całej Stacji (każdy czas razy waga 1 / szansa), mianownik to liczba zdarzeń z wag.' },
    { id: 'c', text: '`SUM(czas_klatki_ms / szansa) / COUNT(*)`', correct: false, why: `Kusi, bo licznik jest dobry. Ale mianownik liczy wiersze, nie zdarzenia, więc wynik wychodzi ok. ${krotnie(EXP.weightSum / EXP.rows)} za duży: ${fmtInt(TIME_W)} / ${fmtInt(EXP.rows)} = ${fmtFixed(TIME_W / EXP.rows, 1)} ms.` },
    { id: 'd', text: '`SUM(czas_klatki_ms) / SUM(1 / szansa)`', correct: false, why: `Kusi, bo mianownik jest dobry: liczba zdarzeń z wag. Ale licznik nie ma wag: ${fmtInt(TIME_RAW)} / ${fmtInt(EXP.weightSum)} = ${fmtFixed(TIME_RAW / EXP.weightSum, 1)} ms.` },
  ],
  hints: [
    'Średnia dla całości to suma dla całości podzielona przez liczbę w całości.',
    'Obie części, licznik i mianownik, muszą mieć wagi.',
    'Waga to 1 / szansa, więc suma czasu dla Stacji to `SUM(czas_klatki_ms / szansa)`, a liczba zdarzeń to `SUM(1 / szansa)`.',
  ],
  explanation: 'Średnia ważona: suma (waga × wartość) / suma wag, z wagą 1 / szansa w liczniku i w mianowniku.',
  samples: { correct: ['b'], wrong: ['c'] },
};

// ─────────────── 5. znajdź błąd ───────────────

const TN = { rows: 4_000, errors: 1_000 } as const;
const TN_TOTAL = (TN.rows - TN.errors) * W_N + TN.errors * W_E, TN_SHARE = TN.errors / TN_TOTAL;
const STATION_SHARE = ERROR_COUNT / (NORMAL_COUNT + ERROR_COUNT);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.9-z5', title: 'Co czwarte zdarzenie w Tunelu?',
  prompt: 'Analityk pisze krótki wniosek o Tunelu. **Które fragmenty są błędne?**',
  context: `Tabela próby: zwykłe zdarzenia z szansą ${fmtPct(P_NORMAL)}, błędy z szansą ${fmtPct(P_ERROR)}.`,
  segments: [
    { id: 's1', text: `Zapisujemy ${fmtPct(P_NORMAL)} zwykłych zdarzeń i wszystkie błędy,`, isError: false, why: 'To opis samplera: z niego bierzemy wagi.' },
    { id: 's2', text: `w Tunelu w próbie było ${fmtInt(TN.rows)} zdarzeń, w tym ${fmtInt(TN.errors)} błędów,`, isError: false, why: 'To dane z tabeli: liczba wierszy próby. Sam opis jest poprawny.' },
    { id: 's3', text: 'więc w Tunelu co czwarte zdarzenie to błąd', isError: true, why: `Bez wag. Zwykłych wierszy jest ${fmtInt(TN.rows - TN.errors)} i każdy zastępuje ${fmtInt(W_N)} zdarzeń, więc błędy to ${fmtPct(TN_SHARE, 1)}, nie co czwarte zdarzenie.` },
    { id: 's4', text: 'i trzeba tam pilnie poprawić kod.', isError: true, why: `Wniosek stoi na złym odsetku z fragmentu 3. Z wagami błędy to ${fmtPct(TN_SHARE, 1)} zdarzeń Tunelu, ok. ${krotnie(TN_SHARE / STATION_SHARE)} więcej niż w całej Stacji: to powód, żeby Tunel sprawdzić, ale pilność trzeba ocenić na liczbie z wagami.` },
  ],
  correctReasoning: `Waga zwykłego wiersza to ${fmtInt(W_N)}, błędu ${fmtInt(W_E)}. W Tunelu było ${fmtInt(TN.rows - TN.errors)} × ${fmtInt(W_N)} + ${fmtInt(TN.errors)} = ${fmtInt(TN_TOTAL)} zdarzeń, w tym ${fmtInt(TN.errors)} błędów, czyli ${fmtInt(TN.errors)} / ${fmtInt(TN_TOTAL)} = ${fmtPct(TN_SHARE, 1)}.`,
  hints: [
    'Sprawdź, który fragment liczy coś z wierszy próby tak, jakby były zdarzeniami.',
    'Zwykłe wiersze i wiersze błędów mają różne wagi.',
    `${fmtInt(TN.errors)} / (${fmtInt(TN.rows - TN.errors)} × ${fmtInt(W_N)} + ${fmtInt(TN.errors)}) = ${fmtPct(TN_SHARE, 1)}, a nie 1 / 4. Wniosek z ostatniego fragmentu stoi na tym złym odsetku.`,
  ],
  explanation: 'Błędne są fragmenty 3 i 4: odsetek wierszy zamiast zdarzeń i wniosek oparty na nim.',
  samples: { correct: ['s3', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
