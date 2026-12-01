import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  ARENA_MIN, LANDMARK_MIN, CRASHES, DEFAULTS, DEFAULT_SEED, EXPORT_LATE, EXPORT_MIN, N, TRUE_CRASH, TRUE_MEAN,
  anchorLogLoss, anchorSurvivor, drawDay, lateExportVerdict, outcome, type Day,
} from './model';
import { MECH_NAME, sceneOf } from './scene';

// ───────── 1. dobierz metodę ─────────
const OPTION_IDS = ['przezywalnosc', 'samodobor', 'logi', 'obciecie', 'cenzura', 'inspekcja', 'wygodna'] as const;
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '5.12-z1', title: 'Który mechanizm?',
  prompt: 'Przypisz każdej sytuacji mechanizm, który przesuwa wynik. Jedna opcja zostaje niewykorzystana.',
  options: OPTION_IDS.map((id) => ({ id, label: MECH_NAME[id] })),
  scenarios: [
    { id: 'a', text: 'Ankietę o sterowaniu wypełniło 900 osób, które same kliknęły baner.', correct: 'samodobor', why: 'O udziale decyduje sam gracz, a chęć kliknięcia zależy od tego, jak gra i co o sterowaniu myśli.' },
    { id: 'b', text: 'Czas klatki liczymy z raportu wysyłanego na koniec sesji; gdy klient pada, raport nie dochodzi.', correct: 'logi', why: 'Giną dokładnie sesje z awarią, a w nich czas klatki bywa najgorszy.' },
    { id: 'c', text: 'Porównujemy sesje, które dotarły do Warsztatu, z resztą — są dłuższe.', correct: 'przezywalnosc', why: 'Do Warsztatu dociera się po kilku minutach; krótkie sesje nie mają szansy tam trafić, więc „dłuższe” to warunek wejścia.' },
    { id: 'd', text: 'O 12:00 bierzemy listę obecnych w Stacji i ich długości sesji.', correct: 'inspekcja', why: 'Chwila częściej trafia w długą sesję: szansa bycia na liście rośnie z długością.' },
    { id: 'e', text: 'Eksport godzinę po premierze; trwające sesje mają w kolumnie długość do chwili eksportu.', correct: 'cenzura', why: 'Rekordy są, tylko ich długość jest niepełna („co najmniej tyle”). Gdyby trwających sesji w ogóle nie było, byłoby to obcięcie.' },
    { id: 'f', text: 'Zespół ogląda nagrania sesji testerów na biurowych komputerach.', correct: 'wygodna', why: 'Bierzemy to, co pod ręką: biurowy sprzęt nie przypomina sprzętu graczy.' },
  ],
  hints: [
    'Przy każdej sytuacji zapytaj: kto wypada z danych i dlaczego?',
    'W sytuacji z eksportem rekordy trwających sesji są w tabeli. Jaka jest ich wada?',
    'Ankieta z banera — samodobór; raport ginie przy awarii — utrata logów; Warsztat — przeżywalność; lista o 12:00 — paradoks inspekcji; trwające z długością do eksportu — cenzurowanie; biurowe nagrania — próba wygodna. Obcięcie zostaje.',
  ],
  explanation: 'Najczęstsza pomyłka to eksport jako obcięcie. Obcięcie = rekordu nie ma; cenzurowanie = rekord jest, ale wartość niepełna.',
  samples: {
    correct: { a: 'samodobor', b: 'logi', c: 'przezywalnosc', d: 'inspekcja', e: 'cenzura', f: 'wygodna' },
    wrong: { a: 'samodobor', b: 'logi', c: 'przezywalnosc', d: 'inspekcja', e: 'obciecie', f: 'wygodna' },
  },
};

// ───────── 2. liczbowe: utrata połowy logów ─────────
export const Z2_LOSS = 0.5;
const keptCr = CRASHES * (1 - Z2_LOSS), okSessions = N - CRASHES;
export const Z2_ANSWER = anchorLogLoss(Z2_LOSS) * 100;
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.12-z2', title: 'Połowa logów znika', unit: '%',
  prompt: `Dzień Stacji: ${fmtInt(N)} sesji, w tym ${fmtInt(CRASHES)} z awarią. Klient traci log w połowie sesji z awarią (utrata ${fmtPct(Z2_LOSS)}); sesje bez awarii mają logi wszystkie. **Jaki odsetek awarii pokaże tabela?** Licz z wartości oczekiwanej, podaj w procentach z jednym miejscem po przecinku.`,
  answer: Z2_ANSWER, tolerance: 0.1, answerText: fmtPct(Z2_ANSWER / 100, 1),
  mistakes: [
    { value: (keptCr / N) * 100, tolerance: 0.1, message: 'W mianowniku są wszystkie sesje dnia, choć połowa awaryjnych zniknęła z tabeli. Dziel przez sesje, które w tabeli zostały.' },
    { value: TRUE_CRASH * 100, tolerance: 0.1, message: 'To prawdziwy odsetek awarii. Tabela go nie zna, bo część logów zginęła.' },
  ],
  hints: [
    'Najpierw ustal, ile awarii zostało w tabeli, a potem — ile w ogóle sesji w niej jest.',
    `Zostaje połowa awarii: ${fmtInt(CRASHES)} × ${fmtNum(1 - Z2_LOSS)} = ${fmtNum(keptCr, 1)}. Sesje bez awarii są wszystkie.`,
    `odsetek = awarie zachowane / (sesje bez awarii + awarie zachowane) = ${fmtNum(keptCr, 1)} / (${fmtInt(okSessions)} + ${fmtNum(keptCr, 1)}) = ${fmtNum(keptCr, 1)} / ${fmtNum(okSessions + keptCr, 1)} = ${fmtPct(Z2_ANSWER / 100, 1)}`,
  ],
  solution: [
    `awarie zachowane = ${fmtInt(CRASHES)} × ${fmtNum(1 - Z2_LOSS)} = ${fmtNum(keptCr, 1)}`,
    `sesje w tabeli = ${fmtInt(okSessions)} + ${fmtNum(keptCr, 1)} = ${fmtNum(okSessions + keptCr, 1)}`,
    `odsetek awarii w tabeli = ${fmtNum(keptCr, 1)} / ${fmtNum(okSessions + keptCr, 1)} = ${fmtPct(Z2_ANSWER / 100, 1)}`,
  ],
  explanation: `Nawet przy utracie połowy logów tabela pokazuje mniej więcej połowę prawdziwego odsetka (${fmtPct(TRUE_CRASH, 2)}). Mianownik też maleje, dlatego wynik jest trochę wyższy niż ${fmtPct(keptCr / N, 2)}.`,
  samples: { correct: fmtFixed(Z2_ANSWER, 1), wrong: fmtFixed((keptCr / N) * 100, 1) },
};

// ───────── 3. predykcja: eksport później ─────────
interface CutState { day: Day }
const cutDemo: Demo<CutState> = {
  params: [],
  init: (env) => ({ day: drawDay(env) }),
  view: (s, env) => sceneOf(s.day, outcome(s.day, 'obciecie', DEFAULTS, env), DEFAULTS),
};
export const lateMean = (day: Day, env: Env): number => outcome(day, 'obciecie', { ...DEFAULTS, exportMin: EXPORT_LATE }, env).seen;
const SAMPLE_LATE = (() => {
  const env = makeEnv(DEFAULT_SEED, {});
  return lateMean(drawDay(env), env);
})();
const z3: PredictTask = {
  kind: 'predykcja', id: '5.12-z3', title: 'Eksport później',
  prompt: `Na scenie obcięcie przy eksporcie ${fmtInt(EXPORT_MIN)} min po premierze: w tabeli tylko zakończone sesje. Przesuwamy eksport na ${fmtInt(EXPORT_LATE)} min po premierze (starty dalej równo w całym oknie). **Jaką średnią długość sesji pokaże tabela przy obcięciu?**`,
  input: { type: 'slider', min: 10, max: 20, step: 0.5, format: (v) => `${fmtNum(v, 1)} min` },
  hints: [
    'Pomyśl, które sesje obcięcie wyrzuca i ile ich będzie przy dłuższym oknie.',
    `Wypadają tylko sesje trwające w chwili eksportu. Przy oknie ${fmtInt(EXPORT_LATE)} min to te, które wystartowały tuż przed eksportem albo trwają godzinami — tych jest mało.`,
    `Prawie wszystkie sesje są już zakończone, więc średnia z tabeli podchodzi pod średnią całego dnia (${fmtFixed(TRUE_MEAN, 1)} min), zostając trochę niżej.`,
  ],
  explanation: 'Obcięcie zależy od tego, jak długie jest okno w porównaniu z sesjami. Przy długim oknie prawie nic nie wypada.',
  demo: cutDemo,
  reveal: (answer, state, env) => {
    const s = state as CutState, late = lateMean(s.day, env), early = outcome(s.day, 'obciecie', DEFAULTS, env).seen;
    const verdict = lateExportVerdict(Number(answer), late, early);
    return {
      truthText: `${fmtFixed(late, 1)} min`, verdict,
      comment: verdict === 'trafione' ? 'Tak: przy długim oknie obcięcie prawie znika.'
        : Number(answer) > late ? `Za dużo: obcięcie zawsze wyrzuca akurat długie sesje, więc średnia z tabeli zostaje poniżej średniej dnia (${fmtFixed(TRUE_MEAN, 1)} min).`
        : `Obcięcie nie zaniża średniej zawsze o tyle samo. Przy ${fmtInt(EXPORT_MIN)} min wychodziło ${fmtFixed(early, 1)} min, przy ${fmtInt(EXPORT_LATE)} min wypada tak mało sesji, że średnia prawie wraca do prawdy.`,
    };
  },
  samples: { correct: Math.round(SAMPLE_LATE * 2) / 2, wrong: 12 },
};

// ───────── 4. wybór: co da się naprawić ─────────
const z4: ChoiceTask = {
  kind: 'wybor', id: '5.12-z4', title: 'Co naprawisz z tego, co masz',
  prompt: 'Które obciążenie da się naprawić z samych wierszy, które trafiły do tabeli?',
  options: [
    { id: 'inspekcja', text: 'paradoks inspekcji', correct: true, why: 'Długość każdej trafionej sesji jest w tabeli, a szansa trafienia jest jej proporcjonalna. Waga 1 / długość odwraca dobór.' },
    { id: 'logi', text: 'utrata logów przy awarii', correct: false, why: 'Kusi, bo w tabeli jest kolumna `awaria`. Ale wierszy, które zniknęły, w tabeli nie ma, więc nie wiadomo, ile ich było.' },
    { id: 'samodobor', text: 'samodobór w ankiecie', correct: false, why: 'Kusi, bo znamy długości tych, którzy odpowiedzieli. Ale długości tych, którzy nie odpowiedzieli, nie znamy, a to od nich zależy przesunięcie.' },
    { id: 'wygodna', text: 'próba wygodna z biurowych nagrań', correct: false, why: 'Kusi, bo można by przeważyć klasy sprzętu. Ale w nagraniach nie ma słabego sprzętu, więc nie ma czego przeważyć.' },
  ],
  hints: [
    'Naprawa wymaga wiedzy, z jaką szansą każdy rekord trafił do tabeli.',
    'Sprawdź przy każdej opcji, czy ta szansa zależy od czegoś, co jest zapisane w samych wierszach tabeli.',
    'Tylko przy paradoksie inspekcji szansa trafienia zależy od długości sesji, a długość jest w wierszu. Wtedy waga 1 / długość daje prawdziwą średnią.',
  ],
  explanation: 'Wagą da się naprawić tylko taki dobór, którego szansę znamy z danych w tabeli. Utrata logów, samodobór i próba wygodna wymagają informacji spoza tabeli.',
  samples: { correct: ['inspekcja'], wrong: ['logi'] },
};

// ───────── 5. znajdź błąd ─────────
const A_SURV = anchorSurvivor();
const shortMean = (TRUE_MEAN - A_SURV.share * A_SURV.mean) / (1 - A_SURV.share);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.12-z5', title: 'Druga Arena',
  prompt: 'Które fragmenty rozumowania są błędne?',
  context: `Do Areny dociera się po ${fmtInt(ARENA_MIN)} min gry. Analityk porównał sesje z Areny z pozostałymi.`,
  segments: [
    { id: 's1', text: `Sesje, które dotarły do Areny, trwają średnio ${fmtFixed(A_SURV.mean, 0)} min,`, isError: false, why: 'To prawdziwy opis danych: tyle wynosi średnia w tej grupie.' },
    { id: 's2', text: `pozostałe — ${fmtFixed(shortMean, 0)} min.`, isError: false, why: 'Też prawdziwy opis: sesje bez Areny są krótkie.' },
    { id: 's3', text: 'Arena wyraźnie wydłuża sesje,', isError: true, why: `Różnica wynika z warunku wejścia: do Areny docierają tylko sesje dłuższe niż ${fmtInt(ARENA_MIN)} min. To przeżywalność, nie wpływ Areny.` },
    { id: 's4', text: 'więc zbudujmy drugą Arenę, żeby wydłużyć wszystkie sesje.', isError: true, why: 'Decyzja stoi na błędnym wniosku o przyczynie; druga brama tylko przesunęłaby warunek wejścia.' },
  ],
  correctReasoning: `Wybrać chwilę odniesienia, np. ${fmtInt(LANDMARK_MIN)}. minutę, i porównać tylko sesje, które wtedy wciąż trwały: te, które do tej chwili były w Arenie, z tymi, które nie były (późniejsze wejście się nie liczy). To usuwa przeżywalność, ale nie samodobór: do Areny idą inni gracze niż reszta, więc różnica nadal nie jest czystym wpływem Areny (część 11).`,
  hints: [
    'Oddziel opis danych od wniosku o przyczynie.',
    'Czy krótka sesja w ogóle mogła trafić do Areny?',
    `Fragmenty z liczbami opisują dane poprawnie. Błędne są „Arena wydłuża” i „zbudujmy drugą Arenę”: sesje krótsze niż ${fmtInt(ARENA_MIN)} min nie mają szansy dotrzeć do Areny.`,
  ],
  explanation: 'Grupa wybrana warunkiem „przetrwała do chwili X” zawsze wygląda dłużej. To przeżywalność.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
