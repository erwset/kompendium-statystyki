/**
 * Lekcja 4.15 — zadania: predykcja szansy wejścia (na scenie), szansa na końcu przy 2 500 zgłoszeń,
 * znajdź błąd w implementacjach, dobierz metodę, kolejność obsługi zgłoszenia.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, FindErrorTask, MethodTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { K, N_HOUR, STREAM_TASK, Z1_ITEM, Z2_N, entryHits } from './model';
import { barsScene } from './scene';

export const Z1_ID = '4.15-z1';
export const TASK_HOURS = 10_000;
export const TRUTH1 = (100 * K) / Z1_ITEM; // w procentach
/** Szansa zgłoszenia N_HOUR z kroków lekcji (w procentach) — nazwana pomyłka w zadaniu 1. */
const LESSON_ENTRY = (100 * K) / N_HOUR;

export interface Z1State { hits: number }
const z1Demo: Demo<Z1State> = {
  params: [],
  init: (env) => ({ hits: entryHits(K, Z1_ITEM, TASK_HOURS, env.rng(STREAM_TASK)) }),
  view: (s, env: Env) => {
    const raw = env.answers[Z1_ID], answered = typeof raw === 'number' && Number.isFinite(raw), g = answered ? (raw as number) : 0;
    return barsScene({
      values: [answered ? (100 * s.hits) / TASK_HOURS : 0], colors: ['blue'], labels: [`zgłoszenie ${fmtInt(Z1_ITEM)}`],
      infos: [answered ? `weszło w ${fmtInt(s.hits)} z ${fmtInt(TASK_HOURS)} godzin` : 'wynik po odpowiedzi'],
      ...(answered ? { line: g, lineText: `Twój typ: ${fmtNum(g, 1)}%` } : {}),
      yMax: 20, yTitle: 'godzin z wejściem [%]', xTitle: 'numer zgłoszenia',
      heading: answered ? `${fmtInt(TASK_HOURS)} godzin: zgłoszenie ${fmtInt(Z1_ITEM)} weszło ${fmtInt(s.hits)} razy` : `${fmtInt(TASK_HOURS)} godzin, zbiornik na ${fmtInt(K)}: ile razy wejdzie zgłoszenie ${fmtInt(Z1_ITEM)}?`,
    }, 'Po odpowiedzi słupek pokaże, w ilu procentach godzin zgłoszenie weszło do zbiornika w chwili nadejścia.');
  },
};

/** Ocena zadania 1 (w procentach). Nazwane pomyłki — ok. 10% („pojemność / 100”), ok. 0% i ok. 1% (numer z lekcji) — są „daleko”. */
export function z1Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - TRUTH1) <= 0.2) return 'trafione';
  if (Math.abs(g - 10) < 1 || g < 0.5 || Math.abs(g - LESSON_ENTRY) <= 0.2) return 'daleko';
  return g >= 1.5 && g <= 4 ? 'blisko' : 'daleko';
}

const z1: PredictTask = {
  kind: 'predykcja', id: Z1_ID, title: `Szansa wejścia zgłoszenia ${fmtInt(Z1_ITEM)}`,
  prompt: `Zbiornik o pojemności ${fmtInt(K)}. **Jaka jest szansa, że zgłoszenie numer ${fmtInt(Z1_ITEM)} wejdzie do zbiornika w chwili, gdy przychodzi?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 20, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Zbiornik jest dawno pełny, ale nowe zgłoszenie wciąż może wejść — losujemy, czy wchodzi.',
    'Szansa wejścia zależy od pojemności i od numeru zgłoszenia.',
    `szansa wejścia = pojemność / numer zgłoszenia = ${fmtInt(K)} / ${fmtInt(Z1_ITEM)} = ${fmtNum(TRUTH1, 1)}%`,
  ],
  explanation: `szansa wejścia = pojemność / numer = ${fmtInt(K)} / ${fmtInt(Z1_ITEM)}. Dzięki temu, że maleje z numerem, na końcu godziny każde zgłoszenie ma tę samą szansę.`,
  reveal: (answer, state) => {
    const g = Number(answer), hits = (state as Z1State).hits, sim = `W symulacji weszło w ${fmtInt(hits)} z ${fmtInt(TASK_HOURS)} godzin, czyli ${fmtNum((100 * hits) / TASK_HOURS, 2)}%.`;
    const verdict = z1Verdict(g);
    const why = Math.abs(g - 10) < 1
      ? `${fmtNum(g, 1)}% to jakby pojemność / 100. Dzielimy przez numer zgłoszenia, nie przez 100.`
      : g < 0.5 ? 'Zbiornik jest pełny, ale nie zamknięty: każde zgłoszenie losuje swoją szansę wejścia.'
        : Math.abs(g - LESSON_ENTRY) <= 0.2 ? `${fmtNum(LESSON_ENTRY, 0)}% to szansa zgłoszenia ${fmtInt(N_HOUR)} z lekcji; tu dzielimy przez ${fmtInt(Z1_ITEM)}.`
          : `Szansa wejścia = pojemność / numer zgłoszenia = ${fmtInt(K)} / ${fmtInt(Z1_ITEM)}.`;
    return { truthText: `${fmtNum(TRUTH1, 1)}%`, verdict, comment: `${verdict === 'trafione' ? `Tak: ${fmtInt(K)} / ${fmtInt(Z1_ITEM)}.` : why} ${sim}` };
  },
  demo: z1Demo,
  samples: { correct: TRUTH1, wrong: 10 },
};

export const END2 = (100 * K) / Z2_N; // w procentach
const z2: NumericTask = {
  kind: 'liczbowe', id: '4.15-z2', title: 'Szansa na końcu dłuższej godziny', unit: '%',
  prompt: `W tej godzinie przyszło ${fmtInt(Z2_N)} zgłoszeń. Jaka jest szansa, że zgłoszenie numer ${fmtInt(N_HOUR)} jest w zbiorniku o pojemności ${fmtInt(K)} na końcu godziny? Podaj w procentach.`,
  answer: END2, tolerance: 0.01, answerText: `${fmtNum(END2, 1)}%`,
  mistakes: [
    { value: END2 / 10, tolerance: END2 / 100, message: 'Przecinek przesunięty o jedno miejsce: sprawdź, przez jaką liczbę dzielisz pojemność.' },
    { value: (100 * K) / N_HOUR, message: 'To szansa wejścia w chwili nadejścia. Zgłoszenie musi jeszcze przetrwać wszystkie późniejsze.' },
    { value: (100 * N_HOUR) / Z2_N, message: 'To numer zgłoszenia przez liczbę zgłoszeń — jaka część godziny minęła. Pojemność zbiornika nie weszła do rachunku.' },
  ],
  hints: [
    `Najpierw szansa wejścia, potem przetrwanie każdego z ${fmtInt(Z2_N - N_HOUR)} następnych zgłoszeń.`,
    'Zgłoszenie numer j wyrzuca je z szansą 1 / j, więc przeżywa je z szansą (j − 1) / j — iloczyn się skraca.',
    `${fmtInt(K)}/${fmtInt(N_HOUR)} × ${fmtInt(N_HOUR)}/${fmtInt(N_HOUR + 1)} × … × ${fmtInt(Z2_N - 1)}/${fmtInt(Z2_N)} = ${fmtInt(K)}/${fmtInt(Z2_N)} = ${fmtNum(END2, 1)}%`,
  ],
  solution: [
    `szansa wejścia = pojemność / numer = ${fmtInt(K)} / ${fmtInt(N_HOUR)}`,
    `przetrwanie zgłoszeń ${fmtInt(N_HOUR + 1)}–${fmtInt(Z2_N)} = ${fmtInt(N_HOUR)}/${fmtInt(N_HOUR + 1)} × … × ${fmtInt(Z2_N - 1)}/${fmtInt(Z2_N)}, czyli po skróceniu ${fmtInt(N_HOUR)} / ${fmtInt(Z2_N)}`,
    `szansa na końcu = ${fmtInt(K)} / ${fmtInt(N_HOUR)} × ${fmtInt(N_HOUR)} / ${fmtInt(Z2_N)} = ${fmtNum(END2, 1)}%`,
  ],
  explanation: `Na końcu każde zgłoszenie ma szansę pojemność / liczba zgłoszeń = ${fmtInt(K)} / ${fmtInt(Z2_N)}, niezależnie od numeru. Szansa wejścia (${fmtPct(K / N_HOUR)}) to tylko pierwszy czynnik.`,
  samples: { correct: fmtNum(END2, 1), wrong: fmtInt((100 * K) / N_HOUR) },
};

const z3: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.15-z3', title: 'Cztery implementacje zbiornika',
  prompt: 'Które implementacje zbiornika na 10 zrzutów są błędne? Zaznacz wszystkie.',
  context: 'Zgłoszenia numerowane od 0 (zmienna i), `los(a, b)` zwraca liczbę całkowitą od a do b włącznie, bez obciążenia. Każda wersja zaczyna tak samo: `jeśli i < 10: zbiornik[i] = zgł`, a różni się gałęzią „inaczej”.',
  segments: [
    { id: 'a', text: '(a) inaczej: j = los(0, i); jeśli j < 10: zbiornik[j] = zgł', isError: false, why: 'Poprawne: j < 10 wypada z szansą 10 / (i + 1), czyli pojemność / numer liczony od 1, a miejsce j jest losowe.' },
    { id: 'b', text: '(b) inaczej: jeśli los(0, i) < 10: zbiornik[9] = zgł', isError: true, why: 'Szansa wejścia jest dobra, ale miejsce zawsze to samo: przegródki 0–8 na zawsze trzymają pierwsze 9 zgłoszeń.' },
    { id: 'c', text: '(c) inaczej: jeśli los(0, 1) == 0: zbiornik[los(0, 9)] = zgł', isError: true, why: 'Stała szansa wejścia 1/2 zamiast malejącej: stare zgłoszenia znikają wykładniczo, zachowane pochodzą prawie wyłącznie z końca godziny.' },
    { id: 'd', text: '(d) inaczej: j = los(0, 9); zbiornik[j] = zgł', isError: true, why: 'Każde zgłoszenie wchodzi na pewno: zbiornik to po prostu niedawne zgłoszenia w losowej kolejności, wczesne nie mają szans.' },
  ],
  hints: [
    'Sprawdź w każdej wersji dwie rzeczy: z jaką szansą nowe zgłoszenie wchodzi i na które miejsce.',
    'Szansa wejścia musi maleć jak 10 / (liczba zgłoszeń dotąd), a miejsce musi być losowe.',
    'Tylko (a) ma obie cechy: (b) wstawia zawsze w to samo miejsce, (c) ma stałą szansę 1/2, (d) wstawia zawsze.',
  ],
  correctReasoning: 'Szansa wejścia zgłoszenia numer i (od 0) to 10 / (i + 1), a wchodzące zajmuje losową przegródkę. Wersja (a) robi obie rzeczy jednym losowaniem: j < 10 decyduje o wejściu i od razu wskazuje miejsce. Pozostałe łamią jedną z dwóch zasad.',
  explanation: 'Błędne są (b), (c) i (d). Poprawna jest tylko (a) — to dokładnie algorytm R.',
  samples: { correct: ['b', 'c', 'd'], wrong: ['b', 'c'] },
};

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '4.15-z4', title: 'Jak wylosować próbę',
  prompt: 'Do każdej sytuacji dobierz sposób losowania.',
  options: [{ id: 'fy', label: 'przerwany Fisher–Yates' }, { id: 'zb', label: 'zbiornik' }, { id: 'p', label: 'każdy z szansą p' }, { id: 'skrot', label: 'skrót z solą' }],
  scenarios: [
    { id: 'i', text: '500 sesji z wczorajszej tabeli o znanej liczbie wierszy, jednorazowo.', correct: 'fy', why: 'Liczba wierszy jest znana i losujemy raz: wystarczy 500 kroków tasowania (w SQL `ORDER BY RAND() LIMIT 500`).' },
    { id: 'ii', text: '10 zrzutów na godzinę na serwerze; ruch nieznany z góry.', correct: 'zb', why: 'Długość strumienia danych nieznana, a pamięć stała: zbiornik trzyma dokładnie 10 i każde zgłoszenie ma szansę 10 / n.' },
    { id: 'iii', text: 'Klient wysyła szczegółowy log z 5% sesji; decyzja zapada na starcie sesji.', correct: 'p', why: 'Decyzję trzeba podjąć od razu i bez wiedzy o innych sesjach; liczba zalogowanych może się wahać (lekcja 5.5).' },
    { id: 'iv', text: 'Ten sam gracz ma być w próbie na wszystkich serwerach naraz.', correct: 'skrot', why: 'Serwery nie wymieniają się losowaniami; skrót identyfikatora gracza z solą daje każdemu tę samą decyzję (lekcja 4.12).' },
  ],
  hints: [
    'Zapytaj najpierw: czy liczba elementów jest znana, zanim zaczniemy wybierać?',
    'Gdy liczba zachowanych ma być stała, a długości strumienia nie znamy — zbiornik; gdy decyzja zapada od razu dla każdego osobno — szansa p albo skrót.',
    'Znana tabela — Fisher–Yates; nieznany ruch i 10 miejsc — zbiornik; log z 5% sesji — szansa p; ta sama decyzja wszędzie — skrót z solą.',
  ],
  explanation: 'Fisher–Yates wymaga znanej liczby elementów, zbiornik — nie. Szansa p daje zmienną wielkość próby, skrót z solą — tę samą decyzję w każdym miejscu.',
  samples: { correct: { i: 'fy', ii: 'zb', iii: 'p', iv: 'skrot' }, wrong: { i: 'zb', ii: 'fy', iii: 'p', iv: 'skrot' } },
};

const z5: OrderTask = {
  kind: 'kolejnosc', id: '4.15-z5', title: 'Obsługa jednego zgłoszenia',
  prompt: 'Ułóż obsługę jednego zgłoszenia w zbiorniku o pojemności k (zgłoszenia liczone od 1).',
  items: [
    { id: 'licznik', text: 'Zwiększ licznik zgłoszeń i o 1.', why: 'Numer zgłoszenia jest potrzebny do szansy wejścia k / i — to jedyna rzecz, którą trzeba pamiętać poza zbiornikiem.' },
    { id: 'wolne', text: 'Jeśli i ≤ k: włóż zgłoszenie na wolne miejsce i zakończ.', why: 'Dopóki są wolne miejsca, każde zgłoszenie wchodzi na pewno (szansa k / i jest wtedy ≥ 1).' },
    { id: 'los', text: 'W przeciwnym razie wylosuj liczbę od 1 do i.', why: 'Jedno losowanie bez obciążenia rozstrzyga i o wejściu, i o miejscu.' },
    { id: 'wstaw', text: 'Jeśli wyszła ≤ k: włóż zgłoszenie na wylosowane miejsce (stare wypada).', why: 'Liczba ≤ k wypada z szansą k / i i wskazuje losową przegródkę.' },
    { id: 'policz', text: 'W przeciwnym razie tylko policz zgłoszenie.', why: 'Zgłoszenie nie wchodzi, ale licznik już je uwzględnił — to potrzebne do wagi n / k.' },
  ],
  hints: [
    'Zanim cokolwiek wylosujesz, musisz znać numer bieżącego zgłoszenia.',
    'Najpierw sprawdź przypadek wolnych miejsc; losowanie jest potrzebne dopiero po zapełnieniu.',
    'licznik → wolne miejsce → losowanie od 1 do i → wstawienie, gdy ≤ k → samo liczenie.',
  ],
  explanation: 'Licznik, wolne miejsce, losowanie, wstawienie albo tylko liczenie. Pamięć: k zgłoszeń i jedna liczba.',
  samples: { correct: ['licznik', 'wolne', 'los', 'wstaw', 'policz'], wrong: ['los', 'licznik', 'wolne', 'wstaw', 'policz'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
