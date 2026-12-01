/** Lekcja 5.11 — zadania: studium „napraw wykres, który spadł”, godzina z limitem, dobór sposobu próbkowania, znajdź błąd. */
import { fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, MethodTask, NumericTask, Task } from '../../engine/types';
import { CHANGE_DAY, CHANGE_HOUR, DAILY, HOURLY_LIMIT, RATE_AFTER, RATE_BEFORE, expectedChangeDay, hourText, spreadSaved } from './model';

const rate = (r: number): string => `${fmtNum(r * 100, 1)}%`;
const W_BEFORE = 1 / RATE_BEFORE;
const W_AFTER = 1 / RATE_AFTER;
const FACTOR = Math.round(RATE_BEFORE / RATE_AFTER);
const ex = expectedChangeDay();

// ─────────────── studium ───────────────

export const Z_DAY20 = { day: 20, rows: 1_012 } as const;
export const Z_DAY14 = { before: 2_790, after: 404 } as const;
const day20Total = Z_DAY20.rows * W_AFTER;
const day14Before = Z_DAY14.before * W_BEFORE;
const day14After = Z_DAY14.after * W_AFTER;
const day14Total = day14Before + day14After;

const stageCause: ChoiceTask = {
  kind: 'wybor', id: '5.11-z1a', title: 'Po czym poznać zmianę samplera',
  prompt: '**Po czym najlepiej poznać, że spadek na wykresie to zmiana samplera, a nie zmiana w Stacji?**',
  options: [
    { id: 'skok', text: 'Spadek jest skokiem w jednej chwili o stały ułamek i dotyczy wszystkich stref i klas sprzętu naraz.', correct: true, why: 'Zmiana samplera działa na cały zapis w tej samej chwili i o ten sam ułamek, więc wszystkie strefy i klasy sprzętu spadają razem. Zmiany w Stacji rzadko mają taki kształt.' },
    { id: 'duzy', text: 'Spadek jest bardzo duży.', correct: false, why: 'Kusi, bo tak duży spadek wygląda nienaturalnie. Ale duże zmiany w Stacji też się zdarzają, np. po awarii, więc sama wielkość spadku niczego nie rozstrzyga.' },
    { id: 'data', text: 'Spadek zbiega się z datą wdrożenia poprawki.', correct: false, why: 'Kusi, bo zbieżność dat wygląda jak dowód. Ale zmiany bywają wdrażane tego samego dnia i sama zbieżność nie mówi, która z nich ruszyła wykres.' },
    { id: 'szum', text: 'Wykres po spadku jest bardziej poszarpany.', correct: false, why: 'Kusi, bo większy szum dnia naprawdę pojawia się po zmniejszeniu częstości zapisu. Ale to skutek mniejszej liczby rekordów i pasuje też do prawdziwego spadku liczby przycięć.' },
  ],
  hints: [
    'Zastanów się, czym różni się zmiana ustawienia, która działa na cały zapis w jednej chwili, od zmiany w Stacji.',
    'Zmiana samplera dotyka całego zapisu naraz i o stały ułamek. Wielkość spadku i zbieżność dat nie wystarczą jako dowód.',
    'Poprawna odpowiedź mówi o skoku w jednej chwili o stały ułamek we wszystkich strefach i klasach sprzętu naraz.',
  ],
  explanation: 'Skok w jednej chwili o stały ułamek, we wszystkich strefach i klasach sprzętu naraz, to podpis zmiany pomiaru. Wielkość spadku, zbieżność dat i szum dnia same niczego nie dowodzą.',
  samples: { correct: ['skok'], wrong: ['duzy'] },
};

const stageDay20: NumericTask = {
  kind: 'liczbowe', id: '5.11-z1b', title: 'Dzień po zmianie', unit: 'przycięć',
  prompt: `Dzień ${Z_DAY20.day}: w tabeli zapisano ${fmtInt(Z_DAY20.rows)} przycięć, każde z szansą ${fmtNum(RATE_AFTER, 2)}. **Ile przycięć było tego dnia naprawdę?**`,
  answer: day20Total, tolerance: 10, answerText: `${fmtInt(day20Total)} przycięć`,
  mistakes: [
    { value: Z_DAY20.rows * FACTOR, message: `To przeliczenie „do starej skali”: rekordy pomnożone przez ${fmtNum(FACTOR)}. Waga to 1 / szansa, a nie stosunek dawnej szansy do nowej.` },
    { value: Z_DAY20.rows * RATE_AFTER, message: 'Rekordy zostały pomnożone przez szansę zamiast podzielone przez nią.' },
    { value: Z_DAY20.rows, message: 'To liczba rekordów w tabeli, czyli przycięcia zapisane, a nie wszystkie, które przyszły.' },
  ],
  hints: [
    'Każdy zapisany rekord reprezentuje kilka przycięć. Ile?',
    `Rekord zapisany z szansą ${fmtNum(RATE_AFTER, 2)} reprezentuje 1 / ${fmtNum(RATE_AFTER, 2)} przycięć.`,
    `przycięcia = zapisane × waga = ${fmtInt(Z_DAY20.rows)} × ${fmtNum(W_AFTER)} = ${fmtInt(day20Total)}`,
  ],
  solution: [`waga = 1 / szansa = 1 / ${fmtNum(RATE_AFTER, 2)} = ${fmtNum(W_AFTER)}`, `przycięcia = zapisane × waga = ${fmtInt(Z_DAY20.rows)} × ${fmtNum(W_AFTER)} = ${fmtInt(day20Total)}`],
  explanation: `Każdy rekord z szansą ${fmtNum(RATE_AFTER, 2)} zastępuje ${fmtNum(W_AFTER)} przycięć, więc ${fmtInt(Z_DAY20.rows)} rekordów to ${fmtInt(day20Total)} przycięć. Odchylenie od ${fmtInt(DAILY)} to zwykły szum dnia.`,
  samples: { correct: String(day20Total), wrong: String(Z_DAY20.rows * FACTOR) },
};

const stageDay14: NumericTask = {
  kind: 'liczbowe', id: '5.11-z1c', title: 'Dzień zmiany', unit: 'przycięć',
  prompt: `Dzień ${CHANGE_DAY}, w którym o ${hourText(CHANGE_HOUR)} zmieniono częstość zapisu: w tabeli jest ${fmtInt(Z_DAY14.before)} rekordów z szansą ${fmtNum(RATE_BEFORE, 1)} i ${fmtInt(Z_DAY14.after)} z szansą ${fmtNum(RATE_AFTER, 2)}. **Ile przycięć było tego dnia?**`,
  answer: day14Total, tolerance: 10, answerText: `${fmtInt(day14Total)} przycięć`,
  mistakes: [
    { value: (Z_DAY14.before + Z_DAY14.after) * W_AFTER, message: 'Cały dzień został pomnożony przez wagę z dokumentacji po zmianie, a rekordy sprzed zmiany mają inną wagę.' },
    { value: (Z_DAY14.before + Z_DAY14.after) * W_BEFORE, message: `Cały dzień został pomnożony przez wagę sprzed zmiany, a rekordy zapisane po ${hourText(CHANGE_HOUR)} mają inną wagę.` },
  ],
  hints: [
    'Rekordy z dwiema różnymi szansami mają dwie różne wagi. Licz je osobno.',
    `Rekordy z szansą ${fmtNum(RATE_BEFORE, 1)} ważą ${fmtNum(W_BEFORE)}, a z szansą ${fmtNum(RATE_AFTER, 2)} ważą ${fmtNum(W_AFTER)}. Policz oba iloczyny i dodaj.`,
    `${fmtInt(Z_DAY14.before)} × ${fmtNum(W_BEFORE)} = ${fmtInt(day14Before)}, ${fmtInt(Z_DAY14.after)} × ${fmtNum(W_AFTER)} = ${fmtInt(day14After)}, razem ${fmtInt(day14Before)} + ${fmtInt(day14After)} = ${fmtInt(day14Total)}`,
  ],
  solution: [
    `przed zmianą: ${fmtInt(Z_DAY14.before)} × ${fmtNum(W_BEFORE)} = ${fmtInt(day14Before)}`,
    `po zmianie: ${fmtInt(Z_DAY14.after)} × ${fmtNum(W_AFTER)} = ${fmtInt(day14After)}`,
    `razem: ${fmtInt(day14Before)} + ${fmtInt(day14After)} = ${fmtInt(day14Total)}`,
  ],
  explanation: 'Każdy rekord waży tyle, ile wynosi 1 / jego szansa zapisana przy rekordzie. Rekordy z różnymi szansami liczymy osobno i dodajemy.',
  samples: { correct: String(day14Total), wrong: String((Z_DAY14.before + Z_DAY14.after) * W_AFTER) },
};

const sdBefore = Math.round(spreadSaved(DAILY, RATE_BEFORE) * 100) / 100 * W_BEFORE;
const sdAfter = Math.round(spreadSaved(DAILY, RATE_AFTER) * 100) / 100 * W_AFTER;

const stageNoise: ChoiceTask = {
  kind: 'wybor', id: '5.11-z1d', title: 'Szum po zmianie',
  prompt: '**Dlaczego po zmianie odtworzona seria skacze bardziej niż przed nią?**',
  options: [
    { id: 'mniej', text: 'Zapisanych rekordów jest mniej, a każdy zastępuje więcej przycięć, więc przypadkowe odchylenie liczby rekordów przesuwa wynik mocniej.', correct: true, why: `Typowy rozrzut odtworzonego dnia rośnie z ${fmtInt(sdBefore)} do ${fmtInt(sdAfter)}, czyli ${krotnie(sdAfter / sdBefore)}. Mniej danych to większy szum.` },
    { id: 'stacja', text: 'Po zmianie w Stacji dzieje się więcej, więc liczba przycięć jest bardziej zmienna.', correct: false, why: 'Kusi, bo szum urósł razem ze zmianą. Ale prawdziwa liczba przycięć jest w tych danych równa każdego dnia; rośnie tylko szum pomiaru.' },
    { id: 'bledne', text: 'Wagi po zmianie są policzone błędnie.', correct: false, why: `Kusi, bo waga ${fmtNum(W_AFTER)} wygląda na zawyżoną. Ale wagi są poprawne: średnia odtworzonej serii leży przy prawdzie, a rośnie tylko jej szum.` },
  ],
  hints: [
    'Porównaj, ile rekordów zostaje w tabeli przed zmianą i po niej.',
    'Im mniej rekordów, tym więcej przycięć zastępuje jeden rekord i tym mocniej jego przypadkowy brak lub nadmiar przesuwa wynik.',
    `Typowy rozrzut odtworzonego dnia to ${fmtInt(sdBefore)} przed zmianą i ${fmtInt(sdAfter)} po niej.`,
  ],
  explanation: 'Średnia odtworzonej serii jest ta sama, ale po zmianie opiera się na mniejszej liczbie rekordów, więc dzień od dnia skacze mocniej. Szum bierze się z pomiaru, nie ze Stacji.',
  samples: { correct: ['mniej'], wrong: ['stacja'] },
};

const z1: Task = {
  kind: 'studium', id: '5.11-z1', title: 'Napraw wykres, który spadł',
  prompt: 'Cztery etapy odblokowują się po kolei: rozpoznanie przyczyny, dwa dni do naprawy i szum po zmianie.',
  intro: `Wykres „przycięcia na dzień” z tabeli próbkowanej spadł o ${fmtNum((1 - RATE_AFTER / RATE_BEFORE) * 100)}%. Najpierw rozpoznajesz przyczynę, potem naprawiasz dwa dni: jeden po zmianie i jeden, w którym zmiana nastąpiła w trakcie doby.`,
  stages: [stageCause, stageDay20, stageDay14, stageNoise],
  hints: [
    'Każdy etap ma własne podpowiedzi. Zacznij od rozpoznania przyczyny, potem licz wagi.',
    'Waga rekordu to 1 / jego szansa zapisana przy rekordzie. Różne szanse w jednym dniu liczysz osobno.',
    `Odpowiedzi: dzień ${Z_DAY20.day}: ${fmtInt(Z_DAY20.rows)} × ${fmtNum(W_AFTER)} = ${fmtInt(day20Total)}; dzień ${CHANGE_DAY}: ${fmtInt(day14Before)} + ${fmtInt(day14After)} = ${fmtInt(day14Total)}.`,
  ],
  explanation: 'Za każdym razem ten sam rachunek: waga to 1 / szansa zapisana przy rekordzie, a dzień ze zmianą liczysz w dwóch częściach. Po zmianie seria jest bardziej poszarpana, bo zostaje mniej rekordów.',
};

// ─────────────── godzina z limitem ───────────────

export const Z2 = { hour: 21, rows: HOURLY_LIMIT, chance: 0.32 } as const;
const z2Total = Z2.rows / Z2.chance;

const z2: NumericTask = {
  kind: 'liczbowe', id: '5.11-z2', title: 'Godzina z limitem', unit: 'przycięć',
  prompt: `Limit zapisu to ${fmtInt(HOURLY_LIMIT)} rekordów na godzinę. O ${hourText(Z2.hour)} zapisano ${fmtInt(Z2.rows)} rekordów, przy każdym szansa ${fmtNum(Z2.chance, 2)}. **Ile przycięć było o ${hourText(Z2.hour)}?**`,
  answer: z2Total, tolerance: 5, answerText: `${fmtInt(z2Total)} przycięć`,
  mistakes: [
    { value: Z2.rows, message: 'To liczba zapisanych rekordów, a pytanie dotyczy wszystkich przycięć godziny.' },
    { value: Z2.rows * Z2.chance, message: 'Rekordy zostały pomnożone przez szansę zamiast podzielone przez nią.' },
  ],
  hints: [
    'Każdy zapisany rekord reprezentuje kilka przycięć godziny.',
    `Rekord z szansą ${fmtNum(Z2.chance, 2)} reprezentuje 1 / ${fmtNum(Z2.chance, 2)} przycięć.`,
    `przycięcia = zapisane / szansa = ${fmtInt(Z2.rows)} / ${fmtNum(Z2.chance, 2)} = ${fmtInt(z2Total)}`,
  ],
  solution: [`przycięcia = zapisane / szansa = ${fmtInt(Z2.rows)} / ${fmtNum(Z2.chance, 2)} = ${fmtInt(z2Total)}`],
  explanation: `Limit obniżył szansę godziny do ${fmtNum(Z2.chance, 2)}, więc każdy rekord zastępuje 1 / ${fmtNum(Z2.chance, 2)} = ${fmtNum(1 / Z2.chance, 3)} przycięcia. Przy limicie szansę zna się dopiero po zamknięciu godziny: zapisane / przyszłe.`,
  samples: { correct: String(z2Total), wrong: String(Z2.rows * Z2.chance) },
};

// ─────────────── dobierz metodę ───────────────

const BURST = 5_000;
const z3: MethodTask = {
  kind: 'dobierz-metode', id: '5.11-z3', title: 'Sposób próbkowania do sytuacji',
  prompt: 'Do każdej sytuacji dobierz **sposób próbkowania**. Każdy sposób pasuje do jednej z nich.',
  options: [
    { id: 'skrot', label: 'stała szansa przez skrót sesji (decyzja na początku)' },
    { id: 'limit', label: 'limit zapisu z szansą w rekordzie' },
    { id: 'koniec', label: 'decyzja na końcu z wagami' },
  ],
  scenarios: [
    { id: 'a', text: 'Potrzebujemy pełnych śladów każdej sesji z awarią do debugowania.', correct: 'koniec', why: 'Tylko decyzja na końcu zna wynik sesji i może zostawić wszystkie awarie w całości. Z wagami odsetek awarii zostaje prawdziwy.' },
    { id: 'b', text: `Serwer zbiorczy nie może przyjąć więcej niż ${fmtInt(BURST)} rekordów na minutę w szczycie.`, correct: 'limit', why: 'Limit zapisu pilnuje górnej granicy w oknie czasu, a szansa zapisana przy rekordzie pozwala odtworzyć prawdziwy ruch.' },
    { id: 'c', text: 'Porównujemy tydzień do tygodnia średni czas klatki i chcemy prostych zapytań.', correct: 'skrot', why: 'Stała szansa przez skrót sesji daje każdej sesji tę samą szansę, więc zwykła średnia z próby wystarcza i zapytania nie potrzebują wag.' },
  ],
  hints: [
    'Zapytaj, co jest ważniejsze w każdej sytuacji: całe sesje z awarią, górna granica ruchu czy prostota zapytań.',
    'Debugowanie wymaga znajomości wyniku sesji. Górna granica ruchu to limit w oknie czasu. Proste zapytania to jednakowa szansa dla wszystkich.',
    'Awarie do debugowania: decyzja na końcu. Szczyt ruchu: limit z szansą w rekordzie. Średnia tydzień do tygodnia: stała szansa przez skrót.',
  ],
  explanation: 'Każdy sposób ma swoją cenę: decyzja na końcu i limit wymagają wag, stała szansa nie. Wybór zależy od tego, co chcesz zachować: awarie, górną granicę ruchu czy prostotę.',
  samples: { correct: { a: 'koniec', b: 'limit', c: 'skrot' }, wrong: { a: 'skrot', b: 'koniec', c: 'limit' } },
};

// ─────────────── znajdź błąd ───────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.11-z4', title: 'Dzień, w którym „padł serwer”',
  prompt: 'Analityk poprawia wykres „przycięcia na dzień” po zmianie częstości zapisu. **Wskaż fragmenty, w których rozumowanie jest błędne.**',
  context: 'Poniżej cztery kolejne zdania z jego notatki.',
  segments: [
    { id: 's1', text: `Od ${CHANGE_DAY} listopada zapisujemy ${rate(RATE_AFTER)} przycięć zamiast ${rate(RATE_BEFORE)}.`, isError: false, why: 'To zmiana z rejestru ustawień: sampler zapisuje mniej rekordów.' },
    { id: 's2', text: 'W zapytaniu dzielimy liczbę rekordów przez szansę z tabeli sampler_config dla danego dnia.', isError: true, why: 'Szansa dnia to jedna liczba na dobę, a w dniu zmiany obowiązywały dwie. Waga musi pochodzić z szansy zapisanej przy rekordzie.' },
    { id: 's3', text: `Po korekcie dzień ${CHANGE_DAY} pokazuje ok. ${fmtInt(ex.total * W_AFTER)} przycięć.`, isError: false, why: `To skutek błędu z poprzedniego fragmentu: ${fmtInt(ex.total)} × ${fmtNum(W_AFTER)} = ${fmtInt(ex.total * W_AFTER)}. Sam opis wyniku zgadza się z tym zapytaniem, więc błędem jest zapytanie.` },
    { id: 's4', text: `Więc ${CHANGE_DAY} listopada był dniem awarii serwera Areny.`, isError: true, why: 'Szpilka wzięła się z błędnej wagi, a nie z awarii. To wniosek z artefaktu obliczeń, bez sprawdzenia, skąd bierze się liczba.' },
  ],
  correctReasoning: `Szansę trzeba brać z rekordów: dzień ${CHANGE_DAY} to ${fmtInt(ex.before)} × ${fmtNum(W_BEFORE)} = ${fmtInt(ex.before * W_BEFORE)} plus ${fmtInt(ex.after)} × ${fmtNum(W_AFTER)} = ${fmtInt(ex.after * W_AFTER)}, razem ${fmtInt(ex.before * W_BEFORE)} + ${fmtInt(ex.after * W_AFTER)} = ${fmtInt(DAILY)}. To dzień jak każdy inny, bez awarii.`,
  hints: [
    'Sprawdź, skąd w zapytaniu pochodzi szansa i czy jest jedna na całą dobę.',
    `Dzień ${CHANGE_DAY} miał dwie szanse zapisu. Który fragment tego nie uwzględnia i który wyciąga wniosek z jego wyniku?`,
    'Błędne są fragmenty drugi i czwarty: waga z konfiguracji dnia zamiast z rekordu oraz wniosek o awarii z artefaktu. Trzeci opisuje skutek błędu drugiego.',
  ],
  explanation: 'Wykres ze szpilką to skutek wagi z dokumentacji, a nie zdarzenie w Stacji. Dopiero waga z rekordów pokazuje, że dzień zmiany jest zwyczajny.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
