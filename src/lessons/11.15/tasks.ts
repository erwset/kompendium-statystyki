import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, NumericTask, OrderTask, Task } from '../../engine/types';
import { AA_DAYS, HALF, HOLD, HOLD_FINAL, STAGE1, TEST_DAYS, Z_SUM, fullWeeks, sessionsNeeded, shareFactor } from './model';

// ─── zadanie 1: Taras, nowa fizyka wody ───
export const TARAS_N = 300, TARAS_SD = 3, TARAS_E = 0.4;
const taras = (p: number): { N: number; days: number } => { const N = sessionsNeeded(TARAS_SD, p, TARAS_E); return { N, days: N / TARAS_N }; };
export const T50 = taras(HALF), T10 = taras(HOLD);
export const T_WEEKS = fullWeeks(T50.days), T_WEEKS_10 = fullWeeks(T10.days);
const f1 = (x: number): string => fmtFixed(x, 1);

const z1a: ChoiceTask = {
  kind: 'wybor', id: '11.15-z1a', title: 'Projekt wdrożenia',
  prompt: 'Który projekt wdrożenia wybierasz dla nowej fizyki wody w Tarasie?',
  options: [
    { id: 'naraz', text: 'wszystko naraz, potem przerwany szereg', correct: false, why: 'Kusi, bo to najprostsze. Ale święto w połowie miesiąca i trend zostają w wyniku przed/po; żadna analiza ich potem nie oddzieli.' },
    { id: 'p50', text: 'grupa wstrzymana 50/50 skrótem identyfikatora gracza', correct: true, why: 'Zmianę liczy klient, więc da się losować graczy. Obie grupy przeżywają te same dni, więc trend, święto i skład znoszą się w różnicy.' },
    { id: 'schodki', text: 'schodkowo po serwerach', correct: false, why: 'Kusi, bo też porównuje w tych samych dniach. Ale to wyjście na zmianę liczoną po stronie serwera; tu da się losować graczy, a to daje dużo więcej jednostek i węższy przedział.' },
    { id: 'dni', text: 'przełączanie dniami', correct: false, why: 'Kusi, bo dni są losowane. Ale jednostką staje się dzień, więc jednostek jest kilkadziesiąt zamiast tysięcy sesji; to wyjście, gdy nie da się losować graczy.' },
  ],
  hints: ['Kto liczy zmianę: klient czy serwer?', 'Gdy da się losować graczy, porównanie w tych samych dniach usuwa święto i trend.', 'Zmiana u klienta → losujemy graczy skrótem → grupa wstrzymana 50/50.'],
  explanation: 'Losowanie graczy skrótem identyfikatora daje porównanie w tych samych dniach i najwięcej jednostek. Schodkowe i przełączanie są na sytuacje, gdy losować graczy się nie da.',
  samples: { correct: ['p50'], wrong: ['naraz'] },
};

const z1b: NumericTask = {
  kind: 'liczbowe', id: '11.15-z1b', title: 'Ile pełnych tygodni', unit: 'tyg.',
  prompt: `Taras: ${fmtInt(TARAS_N)} sesji dziennie, rozrzut czasu klatki sesji ${fmtNum(TARAS_SD)} ms, efekt do wykrycia ${fmtNum(TARAS_E)} ms. Ile pełnych tygodni potrzeba przy podziale 50/50 (mnożnik ${fmtFixed(Z_SUM, 2)}, moc 80%)?`,
  answer: T_WEEKS, tolerance: 0, answerText: `${T_WEEKS} pełny tydzień (${f1(T50.days)} dnia)`,
  mistakes: [
    { value: Number(f1(T50.days).replace(',', '.')), tolerance: 0.15, message: 'To wynik w dniach. Pytanie jest o pełne tygodnie: zaokrąglij liczbę dni w górę do całych tygodni.' },
    { value: T_WEEKS_10, tolerance: 0, message: 'Tyle wychodzi dla grupy wstrzymanej 10%, nie dla 50/50. Przy 50/50 czynnik udziału jest mniejszy.' },
    { value: Number(f1(T10.days).replace(',', '.')), tolerance: 0.15, message: 'To liczba dni dla grupy wstrzymanej 10%, nie dla 50/50.' },
  ],
  hints: [
    'Najpierw policz liczbę sesji, potem dni, na końcu pełne tygodnie.',
    `Przy 50/50 czynnik √(1 / odsetek wstrzymanych + 1 / odsetek reszty) wynosi ${fmtFixed(shareFactor(HALF), 2)}.`,
    `sesje = (${fmtNum(TARAS_SD)} × ${fmtFixed(shareFactor(HALF), 2)} × ${fmtFixed(Z_SUM, 2)} / ${fmtNum(TARAS_E)})² = ${fmtInt(Math.round(T50.N))}; dni = ${fmtInt(Math.round(T50.N))} / ${fmtInt(TARAS_N)} = ${f1(T50.days)}; w górę do pełnych tygodni: ${T_WEEKS}`,
  ],
  solution: [
    `potrzebne sesje = (rozrzut × czynnik udziału × mnożnik / efekt)² = (${fmtNum(TARAS_SD)} × ${fmtFixed(shareFactor(HALF), 2)} × ${fmtFixed(Z_SUM, 2)} / ${fmtNum(TARAS_E)})² = ${fmtInt(Math.round(T50.N))}`,
    `dni = ${fmtInt(Math.round(T50.N))} / ${fmtInt(TARAS_N)} = ${f1(T50.days)} → ${T_WEEKS} pełny tydzień`,
  ],
  explanation: `Wystarcza ${T_WEEKS} pełny tydzień: ${f1(T50.days)} dnia zaokrąglone w górę do całych tygodni, żeby każdy dzień tygodnia był w oknie tyle samo razy. Przy 10% wstrzymanych byłoby to ${f1(T10.days)} dnia, czyli ${T_WEEKS_10} pełne tygodnie.`,
  samples: { correct: String(T_WEEKS), wrong: String(T_WEEKS_10) },
};

const z1c: OrderTask = {
  kind: 'kolejnosc', id: '11.15-z1c', title: 'Kolejność planu',
  prompt: 'Ułóż kroki planu wdrożenia nowej fizyki wody w kolejności wykonania.',
  items: [
    { id: 'zapis', text: 'Zapisz metrykę główną, metryki zabezpieczające, okno i test.', why: 'Najpierw, zanim ktokolwiek zobaczy dane: to zamyka ogród ścieżek.' },
    { id: 'aa', text: `Tydzień A/A na tym samym podziale (${AA_DAYS} dni).`, why: 'Sprawdza proporcje grup i fałszywe alarmy całej ścieżki, zanim wejdzie prawdziwa zmiana.' },
    { id: 'jeden', text: `${fmtPct(STAGE1.share)} przez ${STAGE1.days} dni — awarie.`, why: 'Mała dawka łapie awarie, zanim dotkną połowy graczy.' },
    { id: 'pol', text: '50/50 przez pełny tydzień (także w tygodniu święta).', why: 'Główny pomiar. Tydzień ze świętem nie szkodzi: obie grupy mają to samo święto, więc w różnicy się znosi; inny jest tylko ruch, czyli liczba sesji.' },
    { id: 'analiza', text: 'Analiza według planu, z korektą pomiarem sprzed zmiany (CUPED).', why: 'Analiza dopiero po zebraniu pełnego okna, dokładnie tak, jak ją zapisano; CUPED zwęża przedział.' },
    { id: 'cala', text: `100% z grupą wstrzymaną ${fmtPct(HOLD_FINAL)} na miesiąc.`, why: 'Na końcu: wdrożenie dla wszystkich, a mała grupa pokazuje, czy efekt przetrwa po efekcie nowości.' },
  ],
  hints: ['Co musi być ustalone, zanim zobaczymy jakiekolwiek dane?', 'Test A/A sprawdza ścieżkę, więc idzie przed prawdziwą zmianą; najmniejsza dawka przed największą.', 'zapis planu → A/A → 1% → 50/50 → analiza → 100% z grupą 5%'],
  explanation: 'Plan idzie od zapisu zasad, przez sprawdzenie ścieżki i małą dawkę, do głównego pomiaru, analizy i pełnego wdrożenia z długą grupą wstrzymaną.',
  samples: { correct: ['zapis', 'aa', 'jeden', 'pol', 'analiza', 'cala'], wrong: ['jeden', 'pol', 'analiza', 'zapis', 'aa', 'cala'] },
};

const z1: CaseStudyTask = {
  kind: 'studium', id: '11.15-z1', title: 'Zaprojektuj wdrożenie dla zmiany w jednej strefie',
  intro: `Nowa fizyka wody w Tarasie. Liczy ją klient; da się ją włączać na poziomie gracza. Taras: ${fmtInt(TARAS_N)} sesji dziennie, rozrzut czasu klatki sesji ${fmtNum(TARAS_SD)} ms. Zależy nam na wykryciu ${fmtNum(TARAS_E)} ms. W połowie miesiąca jest święto (inny ruch).`,
  prompt: 'Dobierz projekt, policz długość testu i ułóż plan.',
  hints: ['Zacznij od pytania, kogo da się losować.', 'Długość testu: sesje ze wzoru, potem dni, potem pełne tygodnie.', 'Plan: zapis, A/A, mała dawka, główny pomiar, analiza, pełne wdrożenie.'],
  explanation: 'Zmiana u klienta pozwala losować graczy: 50/50 skrótem przez pełny tydzień, poprzedzone zapisanym planem i testem A/A.',
  stages: [z1a, z1b, z1c],
};

const z2: ChoiceTask = {
  kind: 'wybor', id: '11.15-z2', title: 'Dlaczego sterowniki znikają',
  prompt: 'Dlaczego porównanie grupy wstrzymanej i reszty w tych samych dniach usuwa wpływ aktualizacji sterowników, a porównanie przed/po — nie?',
  options: [
    { id: 'oba', text: 'Sterowniki dotknęły obu grup tak samo w tych samych dniach, więc różnica między grupami ich nie zawiera.', correct: true, why: 'Tak. Przed/po porównuje różne dni, a sterowniki są tylko w dniach „po”; grupy w tych samych dniach mają sterowniki obie.' },
    { id: 'losowa', text: 'Bo grupa wstrzymana jest losowa.', correct: false, why: 'Kusi, bo losowość wyrównuje skład grup. Ale sterowniki usuwa jednoczesność: gdyby grupy porównywać w różnych dniach, losowość by nie pomogła.' },
    { id: 'dokladny', text: 'Bo test jest dokładniejszy.', correct: false, why: 'Kusi, bo przedział bywa węższy. Ale sterowniki to sprawa obciążenia, nie precyzji: dokładniejszy test przed/po dalej mierzyłby oświetlenie razem ze sterownikami.' },
    { id: 'arena', text: 'Bo sterowniki nie dotyczą Areny.', correct: false, why: 'Kusi, bo wtedy problemu by nie było. Ale sterowniki dotyczą Areny: obu grup naraz.' },
  ],
  hints: ['Pomyśl, w których dniach są sterowniki i w których dniach są obie porównywane grupy.', 'Przed/po: grupa „po” ma sterowniki, grupa „przed” nie. A grupa wstrzymana?', 'Obie grupy mają sterowniki w tych samych dniach, więc odejmowanie je usuwa.'],
  explanation: 'Różnica dwóch grup w tych samych dniach odejmuje wszystko, co dotknęło obu: sterowniki, trend, szum dnia.',
  samples: { correct: ['oba'], wrong: ['losowa'] },
};

export const CUPED_K = 0.8, CUPED_R = 0.6;
const z3: NumericTask = {
  kind: 'liczbowe', id: '11.15-z3', title: 'CUPED w planie', unit: 'dni',
  prompt: `Przy 50/50 potrzeba ${TEST_DAYS} dni. Korekta pomiarem sprzed zmiany (CUPED) z tygodniem sprzed testu sprawi, że przedział będzie miał ${fmtNum(CUPED_K)} dotychczasowej szerokości (korelacja ${fmtNum(CUPED_R)}: √(1 − ${fmtNum(CUPED_R)}²) = ${fmtNum(Math.sqrt(1 - CUPED_R ** 2))}). Ile dni wystarczy dla tej samej precyzji?`,
  answer: TEST_DAYS * CUPED_K ** 2, tolerance: 0.1, answerText: `${fmtNum(TEST_DAYS * CUPED_K ** 2)} dnia`,
  mistakes: [
    { value: TEST_DAYS * CUPED_K, message: 'Liczba dni nie maleje tak jak szerokość przedziału: szerokość zależy od pierwiastka z liczby dni.' },
    { value: TEST_DAYS * CUPED_R ** 2, message: 'Mnożysz przez kwadrat korelacji. Tu dany jest mnożnik szerokości, i to on idzie do kwadratu.' },
    { value: TEST_DAYS / CUPED_K ** 2, message: 'Węższy przedział oznacza mniej dni, nie więcej: liczbę dni mnożymy przez kwadrat mnożnika szerokości.' },
  ],
  hints: ['Jak szerokość przedziału zależy od liczby dni?', 'Szerokość maleje jak 1 / √(liczba dni), więc liczba dni rośnie z kwadratem szerokości.', `${TEST_DAYS} × ${fmtNum(CUPED_K)}² = ${TEST_DAYS} × ${fmtNum(CUPED_K ** 2)} = ${fmtNum(TEST_DAYS * CUPED_K ** 2)}`],
  solution: [`liczba dni rośnie jak kwadrat szerokości: ${TEST_DAYS} × ${fmtNum(CUPED_K)} × ${fmtNum(CUPED_K)} = ${fmtNum(TEST_DAYS * CUPED_K ** 2)} dnia`],
  explanation: `Wystarczy ${fmtNum(TEST_DAYS * CUPED_K ** 2)} dnia, o ${fmtPct(1 - CUPED_K ** 2)} krócej. W praktyce zostają ${fullWeeks(TEST_DAYS)} pełne tygodnie (pełne tygodnie z powodu rytmu), ale z zapasem mocy.`,
  samples: { correct: fmtNum(TEST_DAYS * CUPED_K ** 2), wrong: fmtNum(TEST_DAYS * CUPED_K) },
};

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.15-z4', title: 'Plan dla Galerii',
  prompt: 'Wskaż błędne fragmenty planu.',
  context: 'Plan wdrożenia nowego oświetlenia Galerii.',
  segments: [
    { id: 's1', text: 'Grupa wstrzymana: gracze o parzystym identyfikatorze.', isError: false, why: 'To deterministyczny skrót: ten sam gracz zawsze w tej samej grupie. Lepiej z solą (zob. 4.12), żeby podział nie pokrywał się z innymi testami, ale to nie błąd.' },
    { id: 's2', text: 'Okno: od czwartku do niedzieli następnego tygodnia, bo wtedy kończy się sprint.', isError: true, why: 'Okno nie składa się z pełnych tygodni: niektóre dni tygodnia są w nim dwa razy, inne raz, więc rytm tygodnia wchodzi do wyniku (zob. 10.8).' },
    { id: 's3', text: 'Metrykę główną wybierzemy po zobaczeniu wyników, spośród FPS, czasu klatki i p95.', isError: true, why: 'Wybór po zobaczeniu danych to ogród ścieżek (zob. 7.9): trzy szanse na „wynik” zamiast jednej. Metrykę główną zapisuje się przed startem.' },
    { id: 's4', text: 'Przed startem tydzień A/A na tym samym podziale.', isError: false, why: 'Dobrze: sprawdza proporcje grup i fałszywe alarmy ścieżki.' },
  ],
  correctReasoning: 'Grupa skrótem i tydzień A/A są w porządku. Okno trzeba wziąć z pełnych tygodni (na przykład dwa tygodnie od poniedziałku), a metrykę główną zapisać przed startem.',
  hints: ['Co mówi lekcja 10.8 o oknach porównania?', 'Kiedy wybiera się metrykę główną: przed czy po zobaczeniu danych?', 'Popraw: okno z pełnych tygodni (np. od poniedziałku do niedzieli dwa tygodnie później) i metryka główna zapisana przed startem.'],
  explanation: 'Dwa błędy: okno z niepełnych tygodni wpuszcza rytm tygodnia, a metryka wybrana po wynikach otwiera ogród ścieżek.',
  samples: { correct: ['s2', 's3'], wrong: ['s1', 's3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
