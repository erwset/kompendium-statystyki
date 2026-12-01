/**
 * Lekcja 7.9 — zadania: ile analiz w raporcie (liczbowe), cztery miary (predykcja), uczciwa analiza
 * (kolejność), notatka analityka (znajdź błąd), jak nazwać znalezisko (wybór).
 */
import { fmtCountCase, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { DEFAULT_BEFORE_AFTER, ZONES } from "../../world";
import { ALPHA, ANCHOR_RATES, NM, PATHS, REPORT_OPTIONS, REPORT_P, SLOW_MS, WEEKS, bonferroni, independentChance, lessonSim, reportPaths, stagePaths, verdictFour, weeksWithFind } from './model';

const O = REPORT_OPTIONS;
const ANSWER = reportPaths();
const product = (xs: number[]): number => xs.reduce((a, b) => a * b, 1);

const z1: NumericTask = {
  kind: 'liczbowe', id: '7.9-z1', title: 'Ile analiz w jednym zdaniu',
  prompt: `Zespół zwykle raportuje jedną z ${fmtInt(O.measures)} miar (średnia, mediana, p95, p99), dla wszystkich sesji albo jednej z ${fmtInt(O.hardware - 1)} klas sprzętu, dla całego tygodnia, dni roboczych albo weekendu, dla całej Stacji albo jednej z ${fmtInt(ZONES.length)} stref. **Ile różnych analiz mogło stać za zdaniem z pytania lekcji?**`,
  answer: ANSWER, tolerance: 0, answerText: `${fmtInt(ANSWER)} analiz`,
  mistakes: [
    { value: product([O.measures, O.hardware, O.windows, O.zones - 1]), tolerance: 0, message: 'Zabrakło jednej opcji strefy: „cała Stacja” to też wybór, obok pojedynczych stref.' },
    { value: product([O.measures, O.hardware - 1, O.windows, O.zones]), tolerance: 0, message: 'Zabrakło jednej opcji sprzętu: „wszystkie sesje” to też wybór, obok trzech klas.' },
    { value: O.measures + O.hardware + O.windows + O.zones, tolerance: 0, message: 'Liczby opcji zostały dodane. Każda miara łączy się z każdą podgrupą, każdym oknem i każdą strefą — opcje się mnożą.' },
  ],
  hints: [
    'Każdy wybór mnoży liczbę ścieżek: każda opcja jednego wyboru łączy się z każdą opcją pozostałych.',
    `Policz opcje w każdym wyborze: miara ${fmtInt(O.measures)}, sprzęt ${fmtInt(O.hardware)} (wszystkie sesje + ${fmtInt(O.hardware - 1)} klasy), okno ${fmtInt(O.windows)}, strefa ${fmtInt(O.zones)} (cała Stacja + ${fmtInt(ZONES.length)} stref).`,
    `liczba ścieżek = ${fmtInt(O.measures)} × ${fmtInt(O.hardware)} × ${fmtInt(O.windows)} × ${fmtInt(O.zones)} = ${fmtInt(ANSWER)}`,
  ],
  solution: [
    'liczba ścieżek = liczba opcji miary × liczba opcji sprzętu × liczba opcji okna × liczba opcji strefy',
    `= ${fmtInt(O.measures)} × ${fmtInt(O.hardware)} × ${fmtInt(O.windows)} × ${fmtInt(O.zones)} = ${fmtInt(ANSWER)}`,
  ],
  explanation: `Zdanie z raportu to jeden liść drzewa ${fmtInt(ANSWER)} ścieżek. Gdyby jeszcze stronę testu wybierać po danych (lekcja 7.4), ścieżek jest dwa razy więcej: ${fmtInt(ANSWER)} × 2 = ${fmtInt(2 * ANSWER)}.`,
  samples: { correct: String(ANSWER), wrong: String(product([O.measures, O.hardware, O.windows, O.zones - 1])) },
};

const FOUR = stagePaths(2);
const z2: PredictTask = {
  kind: 'predykcja', id: '7.9-z2', title: 'Tylko cztery miary',
  prompt: `Analityk sprawdza tylko ${fmtInt(NM)} miary (średnia, mediana, p95, odsetek sesji > ${fmtInt(SLOW_MS)} ms) dla całego tygodnia i wszystkich sesji. **Jak często przy zerowym efekcie któraś da p < ${fmtNum(ALPHA)}?** Ustaw odsetek tygodni.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Czy cztery miary policzone z tych samych sesji to cztery osobne losowania?',
    `Gdyby były niezależne: 1 − ${fmtNum(1 - ALPHA)} do potęgi ${fmtInt(NM)}, czyli ${fmtPct(independentChance(NM), 1)}. Powiązane dają mniej.`,
    `Między ${fmtPct(ALPHA)} (jedna miara) a ${fmtPct(independentChance(NM), 1)} (cztery niezależne). Symulacja offline: ok. ${fmtPct(ANCHOR_RATES[1].rate)}.`,
  ],
  explanation: `Ok. ${fmtPct(ANCHOR_RATES[1].rate)} w długiej symulacji: więcej niż ${fmtPct(ALPHA)}, mniej niż ${fmtPct(independentChance(NM), 1)} dla czterech niezależnych testów. Cztery miary z tych samych sesji są silnie powiązane.`,
  reveal: (answer, _state, env) => {
    const sim = lessonSim(env), hits = weeksWithFind(sim, FOUR), g = Number(answer);
    const verdict = verdictFour(g);
    const comment = Math.abs(g - ALPHA * 100) <= 1.5
      ? `${fmtPct(ALPHA)} to jedna miara. Każda dodatkowa miara to dodatkowa szansa, choć mniejsza niż osobny test.`
      : Math.abs(g - independentChance(NM) * 100) <= 1.5
        ? 'Tyle dałyby cztery niezależne testy. Cztery miary z tych samych sesji są silnie powiązane: gdy średnia przypadkiem drgnie, mediana zwykle też — wychodzi mniej.'
        : verdict === 'trafione' ? 'Dobrze: cztery miary z tych samych sesji są silnie powiązane, więc szansa rośnie, ale nie czterokrotnie.'
          : 'Cztery miary z tych samych sesji są silnie powiązane: szansa rośnie ponad jeden test, ale wyraźnie mniej niż dla czterech niezależnych.';
    return { truthText: `${fmtPct(hits / sim.weeks, 1)} (${fmtInt(hits)} z ${fmtCountCase(sim.weeks, 'tygodnia', 'tygodni')}, w tym losowaniu)`, verdict, comment };
  },
  samples: { correct: 12, wrong: 19 },
};

const z3: OrderTask = {
  kind: 'kolejnosc', id: '7.9-z3', title: 'Uczciwa analiza przed/po',
  prompt: 'Ułóż kroki uczciwej analizy przed/po w kolejności.',
  items: [
    { id: 'plan', text: 'Zapisz pytanie, metrykę główną, okno i jednostkę przed zebraniem danych.', why: 'Plan musi powstać, zanim zobaczysz dane — inaczej wybór ścieżki zależy od wyniku.' },
    { id: 'licznosc', text: 'Policz liczebność potrzebną do wykrycia progu ważności.', why: 'Analiza mocy (lekcja 7.7) mówi, ile sesji zebrać; bez tego plan nie wie, jak długie okno.' },
    { id: 'zbierz', text: 'Zbierz dane w zaplanowanym oknie.', why: 'Okno jest ustalone z góry, więc nie przesuwasz go, aż coś wyjdzie.' },
    { id: 'test', text: 'Policz jeden test dla metryki głównej i przedział.', why: 'To jest wynik potwierdzający — jedna ścieżka, jeden próg.' },
    { id: 'eksploracja', text: 'Przejrzyj inne miary i podgrupy jako eksplorację, z poprawką.', why: 'Eksploracja jest wolna, ale po wyniku głównym i z poprawką na liczbę ścieżek (lekcja 7.8).' },
    { id: 'nowy', text: 'Znaleziska z eksploracji sprawdź na nowym okresie.', why: 'Dopiero nowe dane, niewidziane przy szukaniu, mogą potwierdzić hipotezę.' },
  ],
  hints: [
    'Co musi powstać, zanim zobaczysz jakiekolwiek dane?',
    'Plan i liczebność są przed danymi; eksploracja i potwierdzenie — po wyniku głównym.',
    'Plan → liczebność → zbieranie → jeden test → eksploracja z poprawką → potwierdzenie na nowym okresie.',
  ],
  explanation: 'Typowy błąd to eksploracja przed zapisaniem planu: wtedy „metryka główna” jest wybrana po danych i plan niczego nie chroni.',
  samples: { correct: ['plan', 'licznosc', 'zbierz', 'test', 'eksploracja', 'nowy'], wrong: ['zbierz', 'eksploracja', 'plan', 'licznosc', 'test', 'nowy'] },
};

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.9-z4', title: 'Notatka analityka',
  prompt: 'Wskaż błędne fragmenty notatki.',
  context: `Raport: „Build ${DEFAULT_BEFORE_AFTER.builds[1]} poprawił p95 czasu klatki na słabym sprzęcie w weekendy w Arenie (p = ${fmtNum(REPORT_P)})”. Notatka analityka:`,
  segments: [
    { id: 's1', text: 'Najpierw sprawdziłem średnią dla całej Areny — bez różnicy.', isError: false, why: 'To opis faktu: tak wyglądała pierwsza ścieżka.' },
    { id: 's2', text: `Potem p95, osobno dla klas sprzętu i dla weekendów; słaby sprzęt w weekend dał p = ${fmtNum(REPORT_P)}.`, isError: false, why: 'Też fakt — i zarazem uczciwy opis drogi przez ogród ścieżek.' },
    { id: 's3', text: 'Ponieważ to jeden test, poprawka na wielokrotne porównania nie jest potrzebna.', isError: true, why: 'Test w raporcie jest jeden, ale ścieżek sprawdzonych po drodze — wiele, a wybór zależał od danych. Poprawka obejmuje wszystkie ścieżki, które mogły trafić do raportu.' },
    { id: 's4', text: 'Wynik ma sens fizyczny, więc jest wiarygodny.', isError: true, why: 'Historię da się dopisać do prawie każdej podgrupy po fakcie; wiarygodność opowieści nie zmienia rachunku fałszywych alarmów.' },
    { id: 's5', text: 'Zaplanowałem sprawdzenie tej ścieżki na danych z przyszłego tygodnia.', isError: false, why: 'To właściwy ruch: nowy tydzień oddziela szukanie od potwierdzania.' },
  ],
  hints: [
    'Ile analiz naprawdę stoi za jednym wynikiem z notatki?',
    'Jeden błąd dotyczy poprawki, drugi — tego, czy dobra historia czyni wynik pewniejszym.',
    'Błędne są „jeden test, więc bez poprawki” i „ma sens fizyczny, więc wiarygodny”; reszta to fakty i dobry plan potwierdzenia.',
  ],
  explanation: 'Notatka uczciwie opisuje drogę przez ogród ścieżek, ale wyciąga z niej złe wnioski: liczy jeden test zamiast wszystkich ścieżek i traktuje opowieść jak dowód.',
  correctReasoning: `Analityk przeszedł kilka ścieżek i wybrał tę z najmniejszym p, więc p = ${fmtNum(REPORT_P)} nie znaczy tego, co dla jednego zaplanowanego testu. Wynik to hipoteza; potwierdzi ją dopiero nowy tydzień.`,
  samples: { correct: ['s3', 's4'], wrong: ['s3'] },
};

const z5: ChoiceTask = {
  kind: 'wybor', id: '7.9-z5', title: 'Jak nazwać znalezisko',
  prompt: `Które zdanie najlepiej opisuje wynik „p95 / słaby / weekend, p = ${fmtNum(REPORT_P)}” znaleziony po przejrzeniu ${fmtInt(PATHS)} ścieżek?`,
  options: [
    { id: 'a', text: 'Hipoteza do sprawdzenia na nowych danych.', correct: true, why: 'Tak: ścieżkę wybrano po danych, więc wynik wskazuje, gdzie szukać, ale niczego jeszcze nie potwierdza.' },
    { id: 'b', text: `Odkrycie istotne na poziomie ${fmtNum(ALPHA)}.`, correct: false, why: `Kusi, bo p < ${fmtNum(ALPHA)}. Ale ścieżkę wybrano po danych spośród ${fmtInt(PATHS)}, więc szansa fałszywego alarmu jest wielokrotnie większa niż ${fmtPct(ALPHA)}.` },
    { id: 'c', text: `Wynik nieistotny po poprawce Bonferroniego na ${fmtInt(PATHS)}, więc efektu nie ma.`, correct: false, why: `Kusi, bo p = ${fmtNum(REPORT_P)} nie schodzi pod ${fmtNum(bonferroni(PATHS), 5)}. Ale brak dowodu to nie dowód braku: efekt może istnieć, tylko te dane go nie wykazały.` },
    { id: 'd', text: 'Fałszywy alarm.', correct: false, why: 'Kusi, bo przy wielu ścieżkach fałszywe alarmy są częste. Ale tego nie wiemy: efekt może być prawdziwy. Rozstrzygnie nowy tydzień.' },
  ],
  hints: [
    'Czym różni się wynik ścieżki wybranej po danych od wyniku ścieżki z planu?',
    'Dwie odpowiedzi rozstrzygają za dużo — jedna na „tak”, druga na „nie”.',
    'Wybór po danych sprawia, że p traci zwykłe znaczenie, ale nie dowodzi braku efektu. Zostaje hipoteza do sprawdzenia.',
  ],
  explanation: `Znalezisko z ogrodu ścieżek to hipoteza: ani odkrycie (p straciło znaczenie przez wybór po danych), ani dowód braku efektu. Przy ${fmtInt(WEEKS)} tygodniach bez efektu coś „wychodziło” w ok. ${fmtPct(ANCHOR_RATES[3].rate)} z nich.`,
  samples: { correct: ['a'], wrong: ['b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
