/**
 * Lekcja 5.16 — zadania: dobór schematu do rodzaju danych, czas z zapisu przy zmianie strefy, błąd prędkości z drżenia zegara,
 * znajdź błąd w rozumowaniu o udziałach z liczby wierszy.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { FindErrorTask, MethodTask, NumericTask, Task } from '../../engine/types';
import {
  EX_SHARE_TUNNEL, EX_SHARE_WORKSHOP, LOG_END, LOG_ZONE, MOVE_M, TASK_JITTER, TASK_SPEED, TASK_STEP, ZONE_LOG,
  gapError, logRowsSeconds, logSeconds, logWrongEnd, speedError,
} from './model';
import { zoneLogScene } from './scene';

// ───────────────────────────── 1. dobierz metodę ─────────────────────────────

export const TEMP_STEP_S = 10; // krok zapisu temperatury z przykładu
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '5.16-z1', title: 'Schemat do rodzaju danych',
  prompt: 'Dobierz do każdej sytuacji jeden schemat zapisu: [[próbkowanie okresowe]], okresowe z oknem, [[zapis przy zmianie]] z progiem i pulsem albo [[zapis zdarzeń]].',
  options: [
    { id: 'okres', label: 'okresowo (stały krok)' },
    { id: 'okno', label: 'okresowo z oknem (średnia i maksimum)' },
    { id: 'zmiana', label: 'przy zmianie z progiem i pulsem' },
    { id: 'zdarz', label: 'każde zdarzenie osobno' },
  ],
  scenarios: [
    { id: 'poz', text: 'Pozycja gracza do map ruchu, przy ciasnym budżecie wierszy.', correct: 'zmiana',
      why: 'Budżet idzie na ruch, a postoje kosztują tylko puls. Czas w strefach trzeba potem ważyć odstępami. Gdy budżet pozwala na krok nie większy niż pół sekundy, dobry jest też zapis okresowy.' },
    { id: 'fps', text: 'FPS do wykresów wydajności i liczenia przycięć.', correct: 'okno',
      why: 'Kusi „przy zmianie”, bo ważne są zmiany. Ale FPS szumi cały czas: niski próg zalewa log, a wysoki gubi przycięcie trwające jedną klatkę. Średnia i maksimum z każdej sekundy zachowują i poziom, i szczyt.' },
    { id: 'klik', text: 'Interakcja z obiektem: kliknięcie dźwigni w Warsztacie.', correct: 'zdarz',
      why: 'Kusi „okresowo”, bo tak zapisujemy resztę. Ale lista „ostatnich interakcji co sekundę” gubi kolejność i dokładny czas, a część kliknięć nie trafi do żadnego zapisu. Zdarzenie dostaje własny wiersz z czasem i pozycją.' },
    { id: 'temp', text: 'Temperatura procesora graficznego, zmieniająca się w skali minut.', correct: 'okres',
      why: `Powoli zmienny sygnał bez ważnych szczytów: stały krok, np. co ${fmtInt(TEMP_STEP_S)} s, wystarcza, a odstępy są równe, więc nie trzeba niczego ważyć.` },
    { id: 'strefa', text: 'Zmiana strefy przez gracza, na przykład przejście z Holu do Tunelu.', correct: 'zdarz',
      why: 'To zdarzenie w jednej chwili, a nie stan do próbkowania. Każda zmiana dostaje wiersz; czas w strefie liczymy potem z różnicy chwil.' },
  ],
  hints: [
    'Zapytaj, czy to stan, który trwa, czy zdarzenie w jednej chwili.',
    'Jeśli to stan: jak szybko się zmienia i czy liczą się szczyty?',
    'Pozycja: przy zmianie z progiem i pulsem. FPS: okresowo z oknem. Interakcja i zmiana strefy: każde zdarzenie osobno. Temperatura: okresowo, stały krok.',
  ],
  explanation: 'Rodzaj danych decyduje o schemacie: stan ciągły (pozycja, temperatura), szybki sygnał ze szczytami (FPS) i zdarzenia punktowe (interakcje, zmiana strefy). W scenariuszu z pozycją zapis okresowy też jest dobry, jeśli budżet pozwala na krok nie większy niż pół sekundy.',
  samples: {
    correct: { poz: 'zmiana', fps: 'okno', klik: 'zdarz', temp: 'okres', strefa: 'zdarz' },
    wrong: { poz: 'okres', fps: 'okres', klik: 'okres', temp: 'okres', strefa: 'okres' },
  },
};

// ───────────────────────────── 2. czas w Arenie z zapisu przy zmianie strefy ─────────────────────────────

const arenaIn = ZONE_LOG.findIndex((r) => r.zone === LOG_ZONE);
const arenaOut = ZONE_LOG[arenaIn + 1].t;
const logText = ZONE_LOG.map((r) => `${fmtInt(r.t)} s ${r.zone}`).join(', ');
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.16-z2', title: 'Czas w Arenie z zapisu przy zmianie strefy', unit: 's',
  prompt: `Zapis przy zmianie strefy: ${logText}; sesja kończy się w ${fmtInt(LOG_END)} s. Ile sekund gracz był w Arenie?`,
  answer: logSeconds(LOG_ZONE), tolerance: 0.5, answerText: `${fmtInt(logSeconds(LOG_ZONE))} s`,
  mistakes: [
    { value: logRowsSeconds(LOG_ZONE), message: 'To udział wierszy, a nie udział czasu: jeden wiersz z pięciu nie oznacza jednej piątej sesji.' },
    { value: logWrongEnd(LOG_ZONE), message: 'Gracz wyszedł z Areny w chwili następnego wiersza, czyli przy wejściu do kolejnej strefy, a nie dopiero przy kolejnym wierszu po niej.' },
  ],
  hints: [
    'Każdy wiersz trwa do następnego wiersza.',
    `Arena zaczyna się w ${fmtInt(ZONE_LOG[arenaIn].t)} s. Który wiersz mówi, że gracz jest już gdzie indziej?`,
    `czas w Arenie = chwila następnego wiersza − chwila wejścia = ${fmtInt(arenaOut)} − ${fmtInt(ZONE_LOG[arenaIn].t)} = ${fmtInt(logSeconds(LOG_ZONE))} s`,
  ],
  solution: [
    'czas stanu = chwila następnego wiersza − chwila tego wiersza',
    `Arena: wiersz w ${fmtInt(ZONE_LOG[arenaIn].t)} s, następny wiersz w ${fmtInt(arenaOut)} s`,
    `czas w Arenie = ${fmtInt(arenaOut)} − ${fmtInt(ZONE_LOG[arenaIn].t)} = ${fmtInt(logSeconds(LOG_ZONE))} s`,
  ],
  explanation: 'Przy zapisie przy zmianie wiersz trwa do następnego wiersza, więc czas to różnica chwil. Liczba wierszy niczego tu nie mówi o czasie.',
  demo: { params: [], init: () => ({}), view: () => zoneLogScene() },
  samples: { correct: fmtInt(logSeconds(LOG_ZONE)), wrong: fmtInt(logRowsSeconds(LOG_ZONE)) },
};

// ───────────────────────────── 3. błąd prędkości z drżenia zegara ─────────────────────────────

const GAP4 = Math.SQRT2.toFixed(4), gapS = Number((Math.SQRT2 * TASK_JITTER).toFixed(4)), relG = Number((gapS / TASK_STEP).toFixed(4));
const z3: NumericTask = {
  kind: 'liczbowe', id: '5.16-z3', title: 'Błąd prędkości z czasu planowanego', unit: 'm/s',
  prompt: `Zapis co ${fmtNum(TASK_STEP)} s, zegar drży z odchyleniem ${fmtNum(TASK_JITTER)} s, a w danych jest czas planowany. Gracz idzie równo ${fmtNum(TASK_SPEED)} m/s. Jaki jest typowy błąd prędkości liczonej z jednego odcinka (w m/s)?`,
  answer: speedError(TASK_JITTER, TASK_STEP, TASK_SPEED), tolerance: 0.01, answerText: `${fmtFixed(speedError(TASK_JITTER, TASK_STEP, TASK_SPEED), 3)} m/s`,
  mistakes: [
    // 0,14 to zarazem błąd jednego końca (0,05 / 0,5 × 1,4) i błąd względny bez mnożenia przez prędkość (0,1414)
    { value: (TASK_JITTER / TASK_STEP) * TASK_SPEED, tolerance: 0.005, message: `Wynik bliski ${fmtFixed((TASK_JITTER / TASK_STEP) * TASK_SPEED, 2)} daje jedna z dwóch pomyłek: drżenie tylko jednego końca odcinka (${fmtNum(TASK_JITTER)} / ${fmtNum(TASK_STEP)} × ${fmtNum(TASK_SPEED)}) albo błąd względny bez pomnożenia przez prędkość ${fmtNum(TASK_SPEED)} m/s. Sprawdź oba kroki.` },
    { value: relG * 100, tolerance: 0.5, message: 'To błąd względny w procentach. Pytanie jest o m/s: pomnóż błąd względny przez prędkość marszu.' },
  ],
  hints: [
    'Odstęp odcinka to różnica dwóch drżących chwil.',
    'Rozrzut różnicy dwóch niezależnych chwil to √2 razy rozrzut jednej. Błąd względny to ten rozrzut podzielony przez planowany odstęp.',
    `${fmtFixed(Math.SQRT2, 4)} × ${fmtNum(TASK_JITTER)} = ${fmtFixed(gapS, 4)} s; ${fmtFixed(gapS, 4)} / ${fmtNum(TASK_STEP)} = ${fmtFixed(relG, 4)}; ${fmtFixed(relG, 4)} × ${fmtNum(TASK_SPEED)} = ${fmtFixed(speedError(TASK_JITTER, TASK_STEP, TASK_SPEED), 3)} m/s`,
  ],
  solution: [
    'błąd długości odstępu = √2 × drżenie',
    `√2 = ${GAP4.replace('.', ',')}, więc ${fmtFixed(Math.SQRT2, 4)} × ${fmtNum(TASK_JITTER)} = ${fmtFixed(gapS, 4)} s`,
    `błąd względny = błąd odstępu / planowany odstęp = ${fmtFixed(gapS, 4)} / ${fmtNum(TASK_STEP)} = ${fmtFixed(relG, 4)}`,
    `błąd prędkości = błąd względny × prędkość = ${fmtFixed(relG, 4)} × ${fmtNum(TASK_SPEED)} = ${fmtFixed(speedError(TASK_JITTER, TASK_STEP, TASK_SPEED), 3)} m/s`,
  ],
  explanation: `Błąd długości odstępu to ${fmtFixed(gapError(TASK_JITTER), 3)} s, bo drżą oba końce. Przy czasie faktycznym zapisanym w każdym wierszu ten błąd znika.`,
  samples: { correct: fmtFixed(speedError(TASK_JITTER, TASK_STEP, TASK_SPEED), 3).replace('.', ','), wrong: fmtFixed((TASK_JITTER / TASK_STEP) * TASK_SPEED, 2).replace('.', ',') },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.16-z4', title: 'Udziały z liczby wierszy',
  prompt: 'Analityk wyciąga wnioski z danych o pozycji. Wskaż fragmenty, które są błędne.',
  context: 'Dane to pozycje graczy zapisane przy ruchu, bez bicia serca.',
  segments: [
    { id: 's1', text: `Pozycję zapisujemy przy ruchu ≥ ${fmtNum(MOVE_M)} m`, isError: false, why: 'To opis schematu zapisu, nie wniosek. Jest poprawny.' },
    { id: 's2', text: `w Warsztacie jest ${fmtPct(EX_SHARE_WORKSHOP)} wierszy, w Tunelu ${fmtPct(EX_SHARE_TUNNEL)}`, isError: false, why: 'To zliczenie wierszy w danych: obserwacja, nie wniosek.' },
    { id: 's3', text: `więc gracze spędzają w Warsztacie ${fmtPct(EX_SHARE_WORKSHOP)} czasu`, isError: true, why: 'Udział wierszy nie jest udziałem czasu, bo odstępy są nierówne. Postoje nie mają wierszy, więc strefa, w której gracze stoją (a w Warsztacie wykonuje się zadanie), ma czas większy, niż wynika z udziału wierszy.' },
    { id: 's4', text: 'a sesja kończy się w chwili ostatniego wiersza', isError: true, why: 'Bez bicia serca ostatni wiersz to ostatni ruch, a nie koniec sesji: gracz mógł jeszcze postać albo klient padł.' },
  ],
  correctReasoning: `Przy zapisie przy ruchu czas w strefie to suma odstępów od wiersza do następnego wiersza w tej strefie, a nie liczba wierszy. Długość sesji bierzemy z serwera albo z bicia serca: wtedy ostatni wiersz leży najwyżej jeden puls przed końcem.`,
  hints: [
    'Dwa pierwsze fragmenty to opis schematu i zliczenie. Szukaj błędów we wnioskach, które z nich wyciągnięto.',
    'Zapytaj, czy równe odstępy między wierszami są tu zagwarantowane.',
    'Fragment 3 myli udział wierszy z udziałem czasu, fragment 4 myli ostatni ruch z końcem sesji.',
  ],
  explanation: 'Zapis przy zmianie daje nierówne odstępy. Liczba wierszy mierzy ruch, a nie czas, więc udział czasu liczymy ważony odstępami, a koniec sesji wymaga pulsu albo danych z serwera.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
