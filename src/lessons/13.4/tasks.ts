/** Lekcja 13.4 — zadania. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, MethodTask, NumericTask, OrderTask, Task } from '../../engine/types';
import { FAMILIES } from './model';
import { lessonLabel } from './scene';

// ───────────────────────────── 1. indeks pułapek ─────────────────────────────

const METHOD_LESSONS = ['12.1', '5.12', '1.14', '9.7', '7.8', '12.10'] as const;
/** Id opcji bez kropki („l12-1”), żeby nie wyglądało na liczbę. */
const optId = (lessonId: string): string => `l${lessonId.replace('.', '-')}`;
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '13.4-z1', title: 'Objaw → lekcja z katalogu',
  prompt: 'Każdy objaw przypisz do lekcji, która wyjaśnia stojący za nim błąd.',
  options: METHOD_LESSONS.map((id) => ({ id: optId(id), label: lessonLabel(id) })),
  scenarios: [
    { id: 'a', text: 'Przedział dla średniego czasu klatki ma szerokość 0,01 ms przy 3 mln próbek od 40 graczy.', correct: optId('12.1'), why: 'Niezależnych jednostek jest 40, nie 3 mln; próbki jednego gracza są do siebie podobne. To pseudoreplikacja (A).' },
    { id: 'b', text: 'Odsetek awarii spadł po buildzie, a jednocześnie spadła liczba sesji wysyłających log.', correct: optId('5.12'), why: 'Sesje z awarią częściej giną bez logu, więc w danych ich brakuje (B, utrata logów).' },
    { id: 'c', text: 'Każda klasa sprzętu ma niższy FPS po buildzie, a średnia całości wzrosła.', correct: optId('1.14'), why: 'Całość idzie w inną stronę niż każda grupa: zmienił się udział klas (C, paradoks Simpsona).' },
    { id: 'd', text: 'Naprawiliśmy 5 najgorszych stref z zeszłego tygodnia i wszystkie się poprawiły.', correct: optId('9.7'), why: 'Strefy wybrano za skrajnie zły wynik, a skrajny wynik zawiera też pecha, który sam mija (D, regresja do średniej).' },
    { id: 'e', text: 'Z 60 sektorów Areny 3 mają p < 0,05.', correct: optId('7.8'), why: 'Przy 60 testach na poziomie 5% około 3 wyjdą istotne nawet bez żadnej zmiany (E, wiele porównań).' },
    { id: 'f', text: 'Nowa kohorta ma 39% powrotów, stara 50%; nowa gra od tygodnia.', correct: optId('12.10'), why: 'Nowi gracze mieli mniej czasu na powrót; ich obserwacja urwała się wcześniej (B, cenzurowanie).' },
  ],
  hints: ['Do każdego objawu zadaj pytania A–G po kolei i zatrzymaj się przy pierwszym „nie wiem”.', 'Szerokość przedziału to pytanie o jednostkę; brak logów to pytanie o to, kogo brakuje; wybór „najgorszych” to pytanie o porównanie.', 'a → pseudoreplikacja, b → utrata logów, c → paradoks Simpsona, d → regresja do średniej, e → wiele porównań, f → cenzurowanie.'],
  explanation: 'Objaw wskazuje rodzinę, a karta w rodzinie wskazuje lekcję, która wyjaśnia błąd i podaje naprawę.',
  samples: { correct: { a: 'l12-1', b: 'l5-12', c: 'l1-14', d: 'l9-7', e: 'l7-8', f: 'l12-10' }, wrong: { a: 'l7-8', b: 'l5-12', c: 'l1-14', d: 'l9-7', e: 'l12-1', f: 'l12-10' } },
};

// ───────────────────────────── 2. znajdź błąd ─────────────────────────────

const z2: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.4-z2', title: 'Notatka o sterownikach',
  prompt: 'Zaznacz wszystkie zdania z błędem.',
  context: 'Notatka: nowe sterowniki a czas klatki w Galerii.',
  segments: [
    { id: 's1', text: 'Porównałem dwa pełne tygodnie przed i po.', isError: false, why: 'Pełne tygodnie mają te same dni, więc rytm tygodnia się znosi. Tu jest dobrze.' },
    { id: 's2', text: 'Średni czas klatki spadł o 1,1 ms; w tym czasie udział mocnego sprzętu wzrósł z 30 do 45%.', isError: true, why: 'Więcej mocnego sprzętu samo obniża średnią. Zmiana składu nieuwzględniona (D, lekcja 11.11).' },
    { id: 's3', text: 'Test t na 2 mln klatek: p < 0,0001.', isError: true, why: 'Klatki jednej sesji nie są niezależne; jednostką jest sesja. To pseudoreplikacja (A, lekcja 12.1).' },
    { id: 's4', text: 'Przedział po sesjach: od −1,6 do −0,6 ms.', isError: false, why: 'Przedział liczony po sesjach ma właściwą jednostkę. Tu jest dobrze.' },
    { id: 's5', text: 'Z 24 podgrup (strefa × sprzęt × pora) najlepiej wyszła Galeria wieczorem: −3 ms.', isError: true, why: 'Najlepsza z 24 podgrup wybrana po wyniku; bez poprawki to wiele porównań i ogród ścieżek (E, lekcje 7.8 i 7.9).' },
    { id: 's6', text: 'Wniosek: nowe sterowniki przyspieszyły Galerię.', isError: true, why: 'Porównanie przed/po bez wyrównania składu nie pozwala na tak mocne zdanie (G, lekcja 11.17).' },
  ],
  correctReasoning: 'Pełne tygodnie i przedział po sesjach są w porządku. Trzeba wyrównać skład sprzętu, wyrzucić test na klatkach, nie wybierać najlepszej podgrupy po wyniku i osłabić wniosek do „zgodne z przyspieszeniem”.',
  hints: ['Przejdź pytania A–G po kolei i do każdego zdania dobierz pytanie.', 'Jedno zdanie dotyczy jednostki, jedno składu, jedno liczby porównań, jedno siły wniosku.', 'Błędne: s2 (skład, D), s3 (pseudoreplikacja, A), s5 (wiele porównań, E), s6 (za mocne zdanie, G). Poprawne: s1 i s4.'],
  explanation: 'Cztery błędy w czterech rodzinach: A, D, E i G. Dwa zdania są w porządku.',
  samples: { correct: ['s2', 's3', 's5', 's6'], wrong: ['s3'] },
};

// ───────────────────────────── 3. fałszywe alarmy ─────────────────────────────

export const Z3_METRICS = 12, Z3_ZONES = 5, Z3_LEVEL = 0.05;
export const Z3_TESTS = Z3_METRICS * Z3_ZONES;
export const Z3_NONE = (1 - Z3_LEVEL) ** Z3_TESTS;
export const Z3_ANSWER = (1 - Z3_NONE) * 100;
const z3: NumericTask = {
  kind: 'liczbowe', id: '13.4-z3', title: 'Raport tygodniowy', unit: '%',
  prompt: `Raport tygodniowy porównuje ${fmtInt(Z3_METRICS)} metryk w ${fmtInt(Z3_ZONES)} strefach (każde porównanie na poziomie ${fmtPct(Z3_LEVEL)}), a nic się naprawdę nie zmieniło. Jaka jest szansa (w %), że co najmniej jedno porównanie wyjdzie „istotne”? Przyjmij niezależność porównań.`,
  answer: Z3_ANSWER, tolerance: 0.2, answerText: `${fmtNum(Z3_ANSWER, 1)}%`,
  mistakes: [
    { value: Z3_TESTS * Z3_LEVEL * 100, tolerance: 1, message: 'To oczekiwana liczba fałszywych alarmów razy 100, a nie szansa. Szansa nie może przekroczyć 100%.' },
    { value: (1 - (1 - Z3_LEVEL) ** Z3_METRICS) * 100, tolerance: 0.5, message: 'Policzone tylko metryki. Porównań jest tyle, ile par metryka × strefa.' },
    { value: Z3_NONE * 100, tolerance: 0.2, message: 'To szansa, że żadne porównanie nie wyjdzie istotne. Pytanie jest o co najmniej jedno.' },
    { value: Z3_LEVEL * 100, tolerance: 0.15, message: 'To szansa dla jednego porównania. Porównań jest wiele.' },
  ],
  hints: ['„Co najmniej raz” = 1 − szansa, że ani razu (lekcja 2.6).', `Porównań jest ${fmtInt(Z3_METRICS)} × ${fmtInt(Z3_ZONES)} = ${fmtInt(Z3_TESTS)}.`, `szansa = 1 − ${fmtNum(1 - Z3_LEVEL)}^${fmtInt(Z3_TESTS)} = 1 − ${fmtFixed(Z3_NONE, 3)} = ${fmtFixed(1 - Z3_NONE, 3)}, czyli ${fmtNum(Z3_ANSWER, 1)}%`],
  solution: [
    `porównań = metryki × strefy = ${fmtInt(Z3_METRICS)} × ${fmtInt(Z3_ZONES)} = ${fmtInt(Z3_TESTS)}`,
    `szansa, że żadne nie wyjdzie istotne = ${fmtNum(1 - Z3_LEVEL)} do potęgi ${fmtInt(Z3_TESTS)} = ${fmtFixed(Z3_NONE, 3)}`,
    `szansa co najmniej jednego = 1 − ${fmtFixed(Z3_NONE, 3)} = ${fmtFixed(1 - Z3_NONE, 3)}, czyli ${fmtNum(Z3_ANSWER, 1)}%`,
  ],
  explanation: `Przy ${fmtInt(Z3_TESTS)} porównaniach „istotny” wynik jest prawie pewny nawet bez żadnej zmiany. Średnio wyjdzie ich ${fmtNum(Z3_TESTS * Z3_LEVEL)}. To rodzina E: wiele porównań.`,
  samples: { correct: '95,4', wrong: '300' },
};

// ───────────────────────────── 4. które karty sprawdzić ─────────────────────────────

const z4: ChoiceTask = {
  kind: 'wybor', id: '13.4-z4', title: 'Które karty sprawdzić', multiple: true,
  prompt: 'Wynik przed/po w Arenie: −2,3 ms. W tym samym tygodniu przybyło graczy z kartami graficznymi nowej generacji, a sampler pełnej telemetrii zmieniono z „co klatkę” na „co sekundę”. **Które pozycje katalogu trzeba sprawdzić?** Zaznacz wszystkie.',
  options: [
    { id: 'sklad', text: 'zmiana składu (D)', correct: true, why: 'Więcej mocnego sprzętu samo obniża średni czas klatki.' },
    { id: 'probkowanie', text: 'zmiana częstości próbkowania / zapis co klatkę (B)', correct: true, why: 'Zapis co klatkę daje płynnym fragmentom więcej próbek niż wolnym; zapis co sekundę waży je inaczej.' },
    { id: 'pomiar', text: 'zmiana pomiaru (D)', correct: true, why: 'Zmienił się sposób liczenia metryki w tym samym czasie co build.' },
    { id: 'regresja', text: 'regresja do średniej (D)', correct: false, why: 'Kusi, bo to klasyk przed/po. Ale nikt nie wybrał Areny dlatego, że miała skrajnie zły wynik.' },
    { id: 'cenzura', text: 'cenzurowanie (B)', correct: false, why: 'Kusi, bo to też rodzina B. Ale tu nie ma czasu oczekiwania na zdarzenie, które mogłoby się nie zdążyć wydarzyć.' },
    { id: 'os', text: 'podwójna oś (G)', correct: false, why: 'Kusi, bo dotyczy pokazania wyniku. Ale w opisie nie ma żadnego wykresu.' },
  ],
  hints: ['Szukaj wszystkiego, co zmieniło się w tym samym tygodniu co build.', 'Zmiany są dwie: kto gra (sprzęt) i jak zapisujemy dane (sampler). Każda może pasować do więcej niż jednej karty.', 'Poprawne: zmiana składu, zmiana częstości próbkowania, zmiana pomiaru.'],
  explanation: 'Trzy karty: skład (nowy sprzęt), krok zapisu i zmiana pomiaru (sampler). Zaznacz je razem; silnik ocenia wybór w całości.',
  samples: { correct: ['sklad', 'probkowanie', 'pomiar'], wrong: ['sklad', 'regresja'] },
};

// ───────────────────────────── 5. kolejność pytań ─────────────────────────────

const ORDER_WHY: Record<string, string> = {
  A: 'Pierwsze: od jednostki zależą wszystkie przedziały i testy.',
  B: 'Gdy wiadomo, co jest wierszem, sprawdzamy, kogo w tabeli brakuje. Jeśli dane pochodzą z samplera, F (losowość) można sprawdzić od razu tutaj.',
  C: 'Dopiero na kompletnych danych ma sens pytanie, jak policzono liczbę.',
  D: 'Porównanie dwóch liczb ma sens dopiero, gdy każda mierzy to, co trzeba.',
  E: 'Wynik testu czytamy po ustaleniu, co i z czym porównano.',
  F: 'F przed G: zła losowość przydziału unieważnia przedział, który raport pokazuje.',
  G: 'Ostatnie: wykres i zdanie mają powiedzieć tyle, ile ustaliły poprzednie pytania.',
};
const z5: OrderTask = {
  kind: 'kolejnosc', id: '13.4-z5', title: 'Kolejność pytań diagnostycznych',
  prompt: 'Ułóż pytania diagnostyczne w kolejności sprawdzania analizy.',
  items: FAMILIES.map((f) => ({ id: f.id, text: f.short, why: ORDER_WHY[f.id] })),
  hints: ['Zacznij od tego, co jest w tabeli, skończ na tym, co jest w zdaniu.', 'Jednostka jest pierwsza, wykres i zdanie ostatnie.', 'Jednostka → kogo brakuje → jak policzono → z czym porównuję → ile porównań → losowość → wykres i zdanie.'],
  explanation: 'Błąd wcześniej w łańcuchu psuje wszystko dalej, więc sprawdza się od tabeli do zdania.',
  samples: { correct: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], wrong: ['G', 'E', 'A', 'B', 'C', 'D', 'F'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
