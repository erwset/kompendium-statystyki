/**
 * Lekcja 8.I3 — zadania: (1) liczbowe: odsetek z ilorazu, (2) znajdź błąd w notatce, (3) wybór: poprawny odczyt tabeli.
 * Zadania 2 i 3 mówią o tabeli kohorty ziarna domyślnego (stałe dane zadania, liczone z generatora).
 * Bez zadania-manipulacji: łamanie proporcjonalnych ryzyk pokazuje pułapka 2 z przełącznikiem.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import { findErrorTask } from '../../engine/testCard';
import type { ChoiceTask, NumericTask, Task } from '../../engine/types';
import { BUILD_A, BUILD_B, DAY, DAY2, TASK_HR, TASK_SURVIVAL, defaultTable, leftShares, type ShownRow } from './model';

const T = defaultTable();
const hr2 = (x: number): string => fmtFixed(x, 2);
const ci = (h: ShownRow): string => `${hr2(h.lower)}–${hr2(h.upper)}`;
const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);
const pct = (x: number): number => Math.round(Math.abs(1 - Number(x.toFixed(2))) * 100);
const PCT = (x: number): number => Math.round(x * 100);

// ───────────────────────────── 1. liczbowe ─────────────────────────────
const SAME = TASK_SURVIVAL ** TASK_HR;
const z1: NumericTask = {
  kind: 'liczbowe',
  id: '8.I3-z1',
  title: 'Odsetek na słabym sprzęcie',
  unit: '%',
  prompt: `Na mocniejszym sprzęcie (średnim lub mocnym) po ${fmtInt(DAY)} dniach zostaje ${PCT(TASK_SURVIVAL)}% graczy. Iloraz ryzyk słabego sprzętu wynosi ${fmtFixed(TASK_HR, 1)} (ryzyka są proporcjonalne). Jaki odsetek graczy na słabym sprzęcie zostaje po ${fmtInt(DAY)} dniach?`,
  answer: PCT(SAME),
  tolerance: 0.5,
  answerText: `${fmtFixed(SAME, 2)} (czyli ${PCT(SAME)}%)`,
  mistakes: [
    { value: PCT(TASK_SURVIVAL / TASK_HR), message: 'Iloraz ryzyk nie dzieli odsetka przetrwania. Działa na ryzyko w każdym dniu, więc przetrwanie zmienia się inaczej.' },
    { value: PCT(1 - TASK_HR * (1 - TASK_SURVIVAL)), message: 'Iloraz nie mnoży odsetka odeszłych. Mnoży ryzyko w każdym dniu, a odsetki policz z przetrwania.' },
  ],
  hints: [
    'Iloraz działa na ryzyko w każdym dniu, więc nie dzielimy ani nie mnożymy samego odsetka. Pomyśl, jak przetrwanie zależy od ryzyka z dnia na dzień.',
    'Przetrwanie grupy to przetrwanie grupy odniesienia do potęgi ilorazu; potęga 2 to pomnożenie liczby przez siebie.',
    `przetrwanie na słabym sprzęcie = ${fmtFixed(TASK_SURVIVAL, 1)} × ${fmtFixed(TASK_SURVIVAL, 1)} = ${fmtFixed(SAME, 2)}, czyli ${PCT(SAME)}%`,
  ],
  solution: [
    `przetrwanie na słabym sprzęcie = przetrwanie na mocniejszym sprzęcie do potęgi iloraz = ${fmtFixed(TASK_SURVIVAL, 1)} do potęgi ${fmtNum(TASK_HR)}`,
    `${fmtFixed(TASK_SURVIVAL, 1)} × ${fmtFixed(TASK_SURVIVAL, 1)} = ${fmtFixed(SAME, 2)}, czyli ${PCT(SAME)}%`,
  ],
  explanation: `Przy proporcjonalnych ryzykach przetrwanie słabego sprzętu to przetrwanie mocniejszego sprzętu do potęgi ilorazu: ${fmtFixed(TASK_SURVIVAL, 1)} do potęgi ${fmtNum(TASK_HR)} = ${fmtFixed(SAME, 2)}. Odeszło ${PCT(1 - TASK_SURVIVAL)}% graczy na mocniejszym sprzęcie i ${PCT(1 - SAME)}% na słabym, więc stosunek odsetków odeszłych to ${fmtFixed((1 - SAME) / (1 - TASK_SURVIVAL), 2)}, a nie ${fmtFixed(TASK_HR, 1)}.`,
  samples: { correct: String(PCT(SAME)), wrong: String(PCT(TASK_SURVIVAL / TASK_HR)) },
};

// ───────────────────────────── 2. znajdź błąd ─────────────────────────────
const z2 = findErrorTask({
  id: '8.I3-z2',
  title: 'Znajdź błąd w notatce o samouczku',
  context: `Wyniki z eksportu: [[test log-rank]] między buildami ${BUILD_A} i ${BUILD_B}: ${pEq(T.lrP)}. Model Coxa z samym buildem: iloraz ${hr2(T.one.hr)} (${ci(T.one)}). Model ze słabym sprzętem i buildem: słaby sprzęt ${hr2(T.weak.hr)} (${ci(T.weak)}), build ${BUILD_B} ${hr2(T.build.hr)} (${ci(T.build)}), ${pEq(T.build.p)}.`,
  segments: [
    { text: `Log-rank między buildami ${pEq(T.lrP)}, więc samouczek nie wpływa na odejścia.`, isError: true, why: `Kohorty różnią się sprzętem, a log-rank tego nie uwzględnia. Przy tym samym sprzęcie iloraz buildu to ${hr2(T.build.hr)}, ${pEq(T.build.p)}.` },
    { text: `W modelu są build i sprzęt; iloraz buildu czytam „przy tym samym sprzęcie”.`, isError: false, why: 'Tak się czyta wiersz cechy w modelu z kilkoma cechami: pozostałe cechy są takie same.' },
    { text: `Iloraz ${hr2(T.build.hr)}, czyli w ${BUILD_B} odchodzi o ${pct(T.build.hr)}% mniej graczy.`, isError: true, why: `To ${pct(T.build.hr)}% mniejsze ryzyko w każdym dniu, a nie o tyle mniej odeszłych. Odsetek odeszłych spada mniej i zależy od dnia (zob. pułapkę 1).` },
    { text: `Sprawdziłem, czy krzywe ${BUILD_A} i ${BUILD_B} przy tym samym sprzęcie się nie krzyżują, a check_assumptions (reszty Schoenfelda) nie zgłasza zmiany ilorazu w czasie.`, isError: false, why: 'To właściwa kontrola założenia proporcjonalnych ryzyk: jedna liczba z tabeli ma sens, gdy wpływ cechy jest podobny w każdym tygodniu. Uwaga: same krzywe przetrwania nie mają być równoległe — przy stałym ilorazie najpierw się rozchodzą, potem zbliżają, bo obie dążą do zera. Równoległe mają być dopiero na skali log(−log przetrwania).' },
  ],
  correctReasoning: `Log-rank między buildami (${pEq(T.lrP)}) porównuje kohorty o różnym składzie sprzętu. Model z buildem i sprzętem porównuje graczy przy tym samym sprzęcie: iloraz buildu ${hr2(T.build.hr)} (${ci(T.build)}) znaczy ryzyko odejścia mniejsze o ok. ${pct(T.build.hr)}% w każdym dniu, a nie o tyle mniej odeszłych.`,
  hints: [
    'Zastanów się, czym kohorty różnią się oprócz buildu i co dokładnie mnoży iloraz ryzyk.',
    'Jedno z błędnych zdań wyciąga wniosek z samego p porównania kohort.',
    `Poprawki: przy tym samym sprzęcie iloraz buildu to ${hr2(T.build.hr)}, ${pEq(T.build.p)}; iloraz mówi o ryzyku w każdym dniu (o ${pct(T.build.hr)}% mniejszym), nie o liczbie odeszłych.`,
  ],
  explanation: 'Dwa zdania są błędne: pierwsze ignoruje różnicę składu kohort, trzecie myli ryzyko w każdym dniu z odsetkiem odeszłych. Zdania drugie i czwarte opisują poprawny odczyt i poprawną kontrolę założenia.',
});

// ───────────────────────────── 3. wybór ─────────────────────────────
const shares = leftShares(DAY2, Number(T.weak.hr.toFixed(2)));
const z3: ChoiceTask = {
  kind: 'wybor',
  id: '8.I3-z3',
  title: 'Które zdanie czyta tabelę poprawnie',
  prompt: `Tabela modelu: build ${BUILD_B} — iloraz ${hr2(T.build.hr)} (${ci(T.build)}), ${pEq(T.build.p)}; słaby sprzęt — ${hr2(T.weak.hr)} (${ci(T.weak)}). Które zdanie jest poprawne?`,
  options: [
    { id: 'a', text: `Przy tym samym sprzęcie gracze ${BUILD_B} mają w każdym dniu ok. ${pct(T.build.hr)}% mniejsze ryzyko odejścia (przedział: od ${pct(T.build.upper)}% do ${pct(T.build.lower)}% mniejsze).`, correct: true, why: 'Iloraz poniżej 1 to mniejsze ryzyko w każdym dniu przy pozostałych cechach takich samych, a przedział pokazuje, jak bardzo to oszacowanie jest niepewne.' },
    { id: 'b', text: `Samouczek powoduje, że gracze zostają o ${pct(T.build.hr)}% dłużej.`, correct: false, why: 'Kusi, bo iloraz poniżej 1 brzmi jak „dłużej”. Ale iloraz nie mówi o długości gry, a porównanie kohort w czasie nie rozstrzyga o przyczynie.' },
    { id: 'c', text: 'Słaby sprzęt podwaja liczbę graczy, którzy odchodzą.', correct: false, why: `Kusi, bo iloraz słabego sprzętu jest bliski dwóm. Ale podwaja ryzyko w każdym dniu, a nie liczbę odeszłych: przy ilorazie ${hr2(T.weak.hr)} po ${fmtInt(DAY2)} dniach odeszło ${PCT(shares.strong)}% graczy na mocniejszym sprzęcie i ${PCT(shares.weak)}% na słabym, stosunek ${fmtFixed(Number(PCT(shares.weak)) / Number(PCT(shares.strong)), 2)} (zob. pułapkę 1).` },
    { id: 'd', text: 'Skoro przedział buildu nie zawiera 1, to wynik nie zależy od składu kohort.', correct: false, why: `Kusi, bo przedział bez 1 brzmi jak pewność. Ale przedział mówi o szumie losowania, a wynik zależy od tego, czego model nie zawiera: bez sprzętu iloraz buildu wyszedł ${hr2(T.one.hr)}.` },
  ],
  hints: [
    'Zastanów się, co mnoży iloraz ryzyk i kiedy.',
    'Iloraz porównuje ryzyko w każdym dniu, a nie długość gry ani liczbę odeszłych.',
    `Iloraz ${hr2(T.build.hr)} to ryzyko równe ${hr2(T.build.hr)} ryzyka gracza ${BUILD_A} o tym samym sprzęcie, czyli mniejsze o ${pct(T.build.hr)}%.`,
  ],
  explanation: 'Iloraz ryzyk czytamy jako „ile razy większe lub mniejsze ryzyko w każdym dniu, przy pozostałych cechach takich samych”. Nie mówi o długości gry, o liczbie odeszłych ani o przyczynie.',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const tasks: Task[] = [z1, z2, z3];
