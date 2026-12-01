/**
 * Zadania 5.21: znajdź błędne zapytania (główne zadanie planu), złączenie 2% × 5%, predykcja maksimum z 1% sesji
 * (na scenie; sól skrótu z ziarna), dobierz metodę, wybór „co skalować ×100”.
 */
import { fmtCount, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  DEFAULT_CONFIG, EVENTS_PER_SESSION, LESSON_SEED, MEDIAN_MIN, N_FRAMES, N_EVENTS, N_SESSIONS, N_USERS, RATE, SALT, drawSubsample, expectedJoin,
  maxVerdict, methodRng, population, typicalMax, type Draw,
} from './model';
import { hashTaskScene } from './scene';

const HASH = 'ABS(MOD(FARM_FINGERPRINT(CAST(sesja_id AS STRING)), 100)) = 0';

// ───────────────────────────── 1. znajdź błąd ─────────────────────────────

const z1: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.21-z1', title: 'Które zapytania kłamią',
  context: `Dzień Stacji: ${fmtInt(N_SESSIONS)} sesji w tabeli \`sesje\`, ${fmtInt(N_EVENTS)} zdarzeń w tabeli \`zdarzenia\` (po ${fmtInt(EVENTS_PER_SESSION)} na sesję), klatki w tabeli \`klatki\`. Każde zapytanie ma oszacować wielkość dla całego dnia.`,
  prompt: 'Zaznacz zapytania, których wynik jest zły.',
  segments: [
    { id: 's1', text: `(1) \`SELECT COUNTIF(awaria) / COUNT(*) FROM sesje WHERE ${HASH}\``, isError: false,
      why: 'Dobre: odsetek awarii z próby sesji. Odsetek to miara „na wiersz”, a jednostką losowania jest sesja — tak jak w pytaniu.' },
    { id: 's2', text: '(2) `SELECT COUNT(DISTINCT s.uzytkownik) * 100 FROM zdarzenia z JOIN sesje s USING (sesja_id) WHERE RAND() < 0.01`', isError: true,
      why: `Błędne: losowane są zdarzenia, a liczba unikalnych graczy nie rośnie proporcjonalnie do liczby zdarzeń. Widać większość graczy, więc „× 100” daje dziesiątki razy więcej niż ${fmtInt(N_USERS)}.` },
    { id: 's3', text: `(3) \`SELECT MAX(dlugosc_min) FROM sesje WHERE ${HASH}\``, isError: true,
      why: `Błędne: maksimum z ${fmtPct(RATE)} sesji. Najdłuższej sesji dnia zwykle nie ma w próbie — typowo wychodzi ok. ${fmtInt(Math.round(typicalMax(N_SESSIONS * RATE)))} min zamiast ok. ${fmtInt(Math.round(typicalMax(N_SESSIONS)))}.` },
    { id: 's4', text: '(4) `SELECT AVG(czas_klatki_ms) FROM klatki TABLESAMPLE SYSTEM (10 PERCENT)`', isError: false,
      why: 'Dobre jako szacunek średniej: bloki są losowe, więc średnia trafia średnio w prawdę. Tylko jej błąd trzeba liczyć z bloków (sesji), nie z wierszy.' },
    { id: 's5', text: '(5) `SELECT COUNT(z.czas) / COUNT(DISTINCT s.sesja_id) FROM (SELECT * FROM sesje WHERE RAND() < 0.01) s LEFT JOIN (SELECT * FROM zdarzenia WHERE RAND() < 0.01) z USING (sesja_id)`', isError: true,
      why: `Błędne: dwa osobne losowania. Z każdej wylosowanej sesji zostaje ok. ${fmtPct(RATE)} jej zdarzeń, więc wychodzi ok. ${fmtNum(EVENTS_PER_SESSION * RATE, 2)} zdarzenia na sesję zamiast ${fmtInt(EVENTS_PER_SESSION)}.` },
  ],
  correctReasoning: 'Przy każdym zapytaniu dwa pytania: co jest jednostką losowania i czy metryka jest „na wiersz”. Odsetek z próby sesji (1) i średnia z losowych bloków (4) są w porządku. Liczba unikalnych z próby wierszy (2), maksimum z małej próby (3) i złączenie dwóch osobnych losowań (5) — nie.',
  hints: [
    'Przy każdym zapytaniu zapytaj: co jest losowane (sesja, zdarzenie, blok) i czy wynik jest średnią albo odsetkiem.',
    'Średnie i odsetki przeżywają każdą losową podpróbkę. Maksimum, liczba unikalnych i złączenie osobno losowanych tabel — nie.',
    'Błędne są trzy: (2) unikalni z próby zdarzeń, (3) maksimum z 1% sesji, (5) złączenie dwóch osobnych RAND(). Dobre: (1) i (4).',
  ],
  explanation: 'Błędne: (2), (3), (5). Zapytanie (4) jest w porządku jako szacunek średniej, ale jego błąd liczysz z bloków.',
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2', 's3'] },
};

// ───────────────────────────── 2. złączenie 2% × 5% ─────────────────────────────

const RA = 0.02;
const RB = 0.05;
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.21-z2', title: 'Złączenie 2% i 5%',
  prompt: `Kolega złącza ${fmtPct(RA)} sesji z osobno wylosowanymi ${fmtPct(RB)} zdarzeń (oba przez \`RAND()\`) po \`sesja_id\`. Zdarzeń jest ${fmtInt(N_EVENTS)}. Ile zdarzeń zostanie średnio po złączeniu?`,
  answer: expectedJoin(RA, RB), tolerance: 1, answerText: fmtInt(expectedJoin(RA, RB)),
  mistakes: [
    { value: N_EVENTS * RA, message: 'To liczba zdarzeń wylosowanych sesji — jakby wszystkie ich zdarzenia szły za nimi. Ale zdarzenia losowano osobno.' },
    { value: N_EVENTS * RB, message: 'To liczba zdarzeń w podpróbce zdarzeń. Złączenie zostawia z niej tylko te, których sesja też została wylosowana.' },
  ],
  hints: [
    'Zdarzenie zostaje, gdy przeżyje oba losowania.',
    `Szansa przeżycia = szansa sesji × szansa zdarzenia = ${fmtNum(RA, 2)} × ${fmtNum(RB, 2)}.`,
    `${fmtInt(N_EVENTS)} × ${fmtNum(RA, 2)} × ${fmtNum(RB, 2)} = ${fmtInt(expectedJoin(RA, RB))}`,
  ],
  solution: [`zdarzenia po złączeniu = zdarzenia × szansa sesji × szansa zdarzenia = ${fmtInt(N_EVENTS)} × ${fmtNum(RA, 2)} × ${fmtNum(RB, 2)} = ${fmtInt(expectedJoin(RA, RB))}`],
  explanation: `Osobne losowania mnożą szanse: zostaje ${fmtNum(RA * RB * 100, 1)}% zdarzeń. Wspólny skrót \`sesja_id\` w obu tabelach zostawiłby wszystkie zdarzenia wylosowanych sesji.`,
  samples: { correct: fmtInt(expectedJoin(RA, RB)), wrong: fmtInt(N_EVENTS * RA) },
};

// ───────────────────────────── 3. predykcja: najdłuższa sesja z 1% ─────────────────────────────

const fullMax = population().maxDur;
const SLIDER_MAX = Math.max(400, Math.ceil(fullMax / 50) * 50);
const hashDraw = (seed: number): Draw => drawSubsample({ ...DEFAULT_CONFIG, method: 'hash', key: 'sesja', salt: SALT + seed }, methodRng(seed, 'hash'));
const z3Demo: Demo<{ d: Draw }> = {
  params: [],
  init: (env) => ({ d: hashDraw(env.seed) }),
  view: (s) => hashTaskScene(s.d, [
    `${fmtPct(RATE)} sesji przez skrót sesja_id`,
    `w podpróbce: ${fmtCount(s.d.sessions, 'sesja', 'sesje', 'sesji')}`,
    `pełne dane: najdłuższa ${fmtInt(Math.round(fullMax))} min`,
  ], 'Pomarańczowe kreski to sesje w podpróbce. Sól skrótu zależy od ziarna.'),
};
const z3: PredictTask = {
  kind: 'predykcja', id: '5.21-z3', title: 'Najdłuższa sesja z 1% sesji',
  prompt: `Bierzemy ${fmtPct(RATE)} sesji przez skrót \`sesja_id\`. Najdłuższa sesja w pełnych danych trwa ${fmtInt(Math.round(fullMax))} min. **Jaką najdłuższą sesję zobaczysz w podpróbce?**`,
  input: { type: 'slider', min: 0, max: SLIDER_MAX, step: 5, format: (v) => `${fmtInt(v)} min` },
  hints: [
    `Najdłuższa sesja dnia trafia do podpróbki z szansą tylko ${fmtPct(RATE)}.`,
    `Podpróbka ma ok. ${fmtInt(N_SESSIONS * RATE)} sesji. Najdłuższa z nich to coś jak „najdłuższa ze ${fmtInt(N_SESSIONS * RATE)}”, nie „ze ${fmtInt(N_SESSIONS)}”.`,
    `Połowa sesji trwa krócej niż ${fmtInt(MEDIAN_MIN)} min, a długi ogon jest rzadki. Typowo (połowa podpróbek poniżej) najdłuższa ze ${fmtInt(N_SESSIONS * RATE)} sesji ma ok. ${fmtInt(Math.round(typicalMax(N_SESSIONS * RATE)))} min.`,
  ],
  explanation: `Maksimum zależy od jednej sesji, a ta jest w podpróbce z szansą ${fmtPct(RATE)}. Typowo najdłuższa ze ${fmtInt(N_SESSIONS * RATE)} sesji ma ok. ${fmtInt(Math.round(typicalMax(N_SESSIONS * RATE)))} min — wielokrotnie mniej niż maksimum całości.`,
  demo: z3Demo,
  reveal: (answer, state) => {
    const d = (state as { d: Draw }).d;
    const truth = d.maxDur ?? 0;
    const verdict = maxVerdict(Number(answer), truth);
    const typ = Math.round(typicalMax(N_SESSIONS * RATE));
    const comment = verdict === 'trafione'
      ? `Tak. W tej podpróbce najdłuższa ma ${fmtInt(Math.round(truth))} min, typowo ok. ${fmtInt(typ)} — dobre rozumowanie, nawet gdy los wypadł inaczej.`
      : `W tej podpróbce najdłuższa ma ${fmtInt(Math.round(truth))} min (typowo ok. ${fmtInt(typ)}). Maksimum całości trafia do podpróbki tylko z szansą ${fmtPct(RATE)}.`;
    return { truthText: `${fmtInt(Math.round(truth))} min`, verdict, comment };
  },
  samples: { correct: Math.round((hashDraw(LESSON_SEED).maxDur ?? 0) / 5) * 5, wrong: Math.round(fullMax / 5) * 5 },
};

// ───────────────────────────── 4. dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '5.21-z4', title: 'Który przepis',
  prompt: 'Do każdej sytuacji dobierz sposób wzięcia danych.',
  options: [
    { id: 'tablesample', label: 'TABLESAMPLE SYSTEM' },
    { id: 'skrot', label: 'skrót FARM_FINGERPRINT klucza' },
    { id: 'order', label: 'ORDER BY RAND() LIMIT n' },
    { id: 'pelna', label: 'pełna tabela (bez podpróbki)' },
  ],
  scenarios: [
    { id: 'a', text: `Szybki rzut oka na średni czas klatki w ${fmtNum(N_FRAMES / 1e6)} mln wierszy; wynik ma być w 2 s.`, correct: 'tablesample',
      why: 'TABLESAMPLE czyta tylko wylosowane bloki, więc jest najtańszy, a średnia z losowych bloków trafia średnio w prawdę. Błąd licz z bloków.' },
    { id: 'b', text: 'Próba graczy, która ma być ta sama w tabelach zdarzeń, klatek i sesji przez cały miesiąc.', correct: 'skrot',
      why: 'Skrót identyfikatora gracza z tą samą solą wybiera tych samych graczy w każdej tabeli i każdego dnia — próbkowanie spójne.' },
    { id: 'c', text: 'Dokładnie 300 sesji do ręcznego obejrzenia nagrań.', correct: 'order',
      why: 'Tylko LIMIT daje dokładną liczbę. Tabela sesji jest mała, więc pełny odczyt i sortowanie nie bolą. Wersja powtarzalna: ORDER BY FARM_FINGERPRINT(…) LIMIT 300.' },
    { id: 'd', text: 'Liczba unikalnych graczy w miesiącu do raportu dla zarządu.', correct: 'pelna',
      why: 'Liczby unikalnych nie przeskalujesz z próby wierszy. Licz na całości: dokładnie albo szkicem APPROX_COUNT_DISTINCT (lekcja 5.22).' },
  ],
  hints: [
    'Przy każdej sytuacji zapytaj: liczy się koszt, powtarzalność, dokładna liczba czy dokładny wynik?',
    'Powtarzalność między tabelami daje tylko skrót; dokładną liczbę wierszy — tylko LIMIT.',
    'Średnia w 2 s → TABLESAMPLE; ci sami gracze wszędzie → skrót; dokładnie 300 → ORDER BY RAND() LIMIT; unikalni → pełna tabela.',
  ],
  explanation: 'Każdy przepis ma jedną mocną stronę: TABLESAMPLE — koszt, skrót — powtarzalność i spójność, LIMIT — dokładna liczba. Liczby unikalnych żadna podpróbka wierszy nie daje.',
  samples: { correct: { a: 'tablesample', b: 'skrot', c: 'order', d: 'pelna' }, wrong: { a: 'order', b: 'skrot', c: 'order', d: 'pelna' } },
};

// ───────────────────────────── 5. co skalować ─────────────────────────────

const z5: ChoiceTask = {
  kind: 'wybor', id: '5.21-z5', title: 'Co wolno pomnożyć przez 100', multiple: true,
  prompt: `Masz podpróbkę ${fmtPct(RATE)} zdarzeń wziętą przez \`RAND()\`. Który wynik możesz pomnożyć przez ${fmtInt(1 / RATE)}, żeby oszacować całość? Zaznacz wszystkie.`,
  options: [
    { id: 'bledy', text: 'liczbę zdarzeń typu błąd', correct: true, why: 'Tak: to suma po wierszach, a każdy wiersz ma szansę 1%, więc waga 100 trafia średnio w prawdę.' },
    { id: 'arena', text: 'łączną liczbę zdarzeń w Arenie', correct: true, why: 'Tak: też zwykłe zliczenie wierszy — suma z wagą 100.' },
    { id: 'sesje-bledy', text: 'liczbę unikalnych sesji, które miały błąd', correct: false, why: 'Kusi, bo to też zliczenie. Ale to zliczenie unikalnych: sesja z kilkoma błędami jest widoczna częściej niż z jednym, więc mnożnik się nie zgadza.' },
    { id: 'max-klatka', text: 'najdłuższy czas klatki w zdarzeniach', correct: false, why: 'Kusi, bo to jedna liczba z danych. Ale to maksimum — zależy od kilku wierszy, których w podpróbce zwykle nie ma, i mnożenie nie ma sensu.' },
    { id: 'strefy', text: 'liczbę stref, w których był nieudany teleport', correct: false, why: 'Kusi, bo to liczba. Ale to rzadka kategoria i liczba unikalnych naraz: w większości podpróbek nie ma żadnego nieudanego teleportu.' },
  ],
  hints: [
    'Pomnożyć wolno tylko to, co jest sumą po wierszach.',
    'Zliczenie „unikalnych” i maksimum nie są sumami po wierszach.',
    'Dobre: liczba błędów i liczba zdarzeń w Arenie. Złe: unikalne sesje z błędem, najdłuższa klatka, liczba stref z nieudanym teleportem.',
  ],
  explanation: 'Przez 1 / szansa mnożymy sumy po wierszach (zliczenia zdarzeń, sumy czasów). Unikalnych, maksimów i rzadkich kategorii mnożnik nie naprawi.',
  samples: { correct: ['bledy', 'arena'], wrong: ['bledy', 'sesje-bledy'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
