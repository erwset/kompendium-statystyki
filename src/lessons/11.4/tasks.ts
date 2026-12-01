import { fmtFixed, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ADOPT_TASK, ADOPT_TRUTH, PER_FRAME_MS, PER_TIME_MS, adoptVerdict, cfgWith, dailyOf, noveltyOn, r2, windowMeans, type Config } from './model';
import { inputFor, sceneOf } from './scene';

const fS = (x: number, d = 2): string => fmtSigned(x, d);

// ── zadanie 1: studium raportu ──
export const REPORT = { before: 20.4, after: 19.1 };
const REPORT_DIFF = r2(REPORT.after - REPORT.before); // −1,3
const OLD_M = r2(PER_FRAME_MS), NEW_M = r2(PER_TIME_MS);
const INFLATE = r2(NEW_M - OLD_M); // +0,8
const CORRECTED = r2(REPORT_DIFF - INFLATE); // −2,1

const s1: ChoiceTask = {
  kind: 'wybor', id: '11.4-z1-e1', title: 'Które zagrożenia są możliwe', multiple: true,
  prompt: 'Które zagrożenia są w tym raporcie możliwe? Zaznacz wszystkie.',
  options: [
    { id: 'moment', text: 'moment po złym okresie', correct: true, why: 'Wdrożenie zaraz po tygodniu awarii serwerów: okno przed jest zawyżone, więc „poprawa” pojawi się bez buildu.' },
    { id: 'sezon', text: 'sezonowość', correct: true, why: 'Okno po to czwartek–niedziela, a przed to pełny tydzień. Dni tygodnia ważą w oknach inaczej, więc rytm tygodnia przesuwa wynik.' },
    { id: 'pomiar', text: 'zmiana pomiaru', correct: true, why: 'Razem z buildem ruszył zapis co sekundę zamiast co klatkę. Okna liczą czas klatki różnymi przepisami.' },
    { id: 'sklad', text: 'zmiana składu', correct: true, why: 'Kampania reklamowa przyprowadza innych graczy, często z innym sprzętem. Zmienia się, kto jest w danych.' },
    { id: 'sektory', text: 'regresja do średniej przy wyborze sektorów', correct: false, why: 'Kusi, bo wdrożono po złym tygodniu. Ale raport nie wybiera jednostek po wyniku; zły tydzień przed to osobne zagrożenie: moment.' },
    { id: 'uczenie', text: 'uczenie się graczy', correct: false, why: 'Kusi, bo dotyczy czasu i zachowania. Ale metryka to czas klatki, czyli praca sprzętu, a nie to, jak gracze przechodzą Arenę.' },
    { id: 'nowosc', text: 'efekt nowości', correct: false, why: 'Kusi, bo okno po to pierwsze dni. Ale efekt nowości zmienia zachowanie graczy (np. czas w Arenie), a nie czas klatki.' },
  ],
  hints: [
    'Przeczytaj raport zdanie po zdaniu: każde zdanie o dacie, oknie albo zmianie w tym samym czasie to kandydat.',
    'W raporcie są cztery takie zdania: tydzień awarii, okna o różnym składzie dni, nowy moduł telemetrii, kampania reklamowa.',
    'Możliwe: moment po złym okresie, sezonowość, zmiana pomiaru, zmiana składu. Pozostałe dotyczą wyboru jednostek albo zachowania graczy.',
  ],
  explanation: 'Każde zdanie raportu o czasie i okolicznościach wdrożenia otwiera jedno zagrożenie: tydzień awarii (moment), czwartek–niedziela kontra pełny tydzień (sezonowość), nowy zapis (pomiar), kampania (skład).',
  samples: { correct: ['moment', 'sezon', 'pomiar', 'sklad'], wrong: ['moment', 'sezon', 'pomiar', 'sklad', 'nowosc'] },
};

const s2: MethodTask = {
  kind: 'dobierz-metode', id: '11.4-z1-e2', title: 'Sprawdzian do każdego zagrożenia',
  prompt: 'Do każdego zagrożenia z raportu dobierz sprawdzian, który da się zrobić na prawdziwych danych.',
  options: [
    { id: 'historia', label: 'przedłużona historia i przerwany szereg' },
    { id: 'tygodnie', label: 'porównanie pełnych tygodni' },
    { id: 'podwojny', label: 'okres podwójnego zapisu obu metod pomiaru' },
    { id: 'tablica', label: 'tablica składu sprzętu przed/po i wyrównanie składu' },
  ],
  scenarios: [
    { id: 'moment', text: 'Wdrożenie zaraz po tygodniu awarii serwerów.', correct: 'historia', why: 'Dłuższa historia pokazuje, że tydzień awarii był wyjątkiem; przerwany szereg (lekcja 11.7) porównuje „po” z linią z wielu tygodni, a nie z jednym złym.' },
    { id: 'sezon', text: 'Okno po: czwartek–niedziela; okno przed: pełny tydzień.', correct: 'tygodnie', why: 'Pełne tygodnie w obu oknach mają ten sam skład dni, więc rytm tygodnia się znosi (lekcja 10.8).' },
    { id: 'pomiar', text: 'Nowy moduł telemetrii: zapis co sekundę zamiast co klatkę.', correct: 'podwojny', why: 'Gdy obie metody liczą te same sesje, różnica między nimi to sam przepis pomiaru; o tyle poprawia się wynik.' },
    { id: 'sklad', text: 'Kampania reklamowa w tym samym czasie.', correct: 'tablica', why: 'Tablica składu pokazuje, czy przybyło mocnego sprzętu; wyrównanie składu (lekcja 11.11) porównuje okna przy tym samym składzie.' },
  ],
  hints: [
    'Zapytaj przy każdym zagrożeniu: co musiałbym zobaczyć, żeby je wykluczyć?',
    'Skład dni naprawia się wyborem okien, a przepis pomiaru — porównaniem obu przepisów na tych samych danych.',
    'Moment → przedłużona historia; sezonowość → pełne tygodnie; pomiar → podwójny zapis; skład → tablica składu i wyrównanie.',
  ],
  explanation: 'Każdy sprawdzian odpowiada na pytanie „co musiałoby być prawdą, żeby to zagrożenie nie działało”.',
  samples: { correct: { moment: 'historia', sezon: 'tygodnie', pomiar: 'podwojny', sklad: 'tablica' }, wrong: { moment: 'tygodnie', sezon: 'historia', pomiar: 'podwojny', sklad: 'tablica' } },
};

const s3: NumericTask = {
  kind: 'liczbowe', id: '11.4-z1-e3', title: 'Poprawka na zmianę pomiaru', unit: 'ms',
  prompt: `W okresie podwójnego zapisu stara metoda (co klatkę) daje ${fmtNum(OLD_M, 1)} ms, a nowa (co sekundę) ${fmtNum(NEW_M, 1)} ms dla tych samych sesji. Raport porównał „przed” w starej metodzie z „po” w nowej i dostał ${fS(REPORT_DIFF, 1)} ms. Jaki wynik przed/po dostaniemy, gdy oba okna policzymy starą metodą?`,
  answer: CORRECTED, tolerance: 0.05, answerText: `${fS(CORRECTED, 1)} ms`,
  mistakes: [
    { value: r2(REPORT_DIFF + INFLATE), message: 'Poprawka poszła w złą stronę. Nowa metoda zawyża „po”, więc w starej metodzie „po” jest niższe, a spadek większy.' },
    { value: -CORRECTED, message: 'Znak się odwrócił: wynik przed/po to „po” minus „przed”.' },
  ],
  hints: [
    'Zastanów się, czy nowa metoda zawyża, czy zaniża „po” względem starej.',
    `Nowa metoda daje o ${fmtNum(NEW_M, 1)} − ${fmtNum(OLD_M, 1)} = ${fmtNum(INFLATE, 1)} ms więcej dla tych samych sesji.`,
    `${fmtNum(REPORT_DIFF, 1)} − ${fmtNum(INFLATE, 1)} = ${fmtNum(CORRECTED, 1)} ms`,
  ],
  solution: [
    `zawyżenie „po” przez nową metodę = nowa − stara = ${fmtNum(NEW_M, 1)} − ${fmtNum(OLD_M, 1)} = ${fmtNum(INFLATE, 1)} ms`,
    `wynik jedną metodą = wynik raportu − zawyżenie = ${fmtNum(REPORT_DIFF, 1)} − ${fmtNum(INFLATE, 1)} = ${fmtNum(CORRECTED, 1)} ms`,
  ],
  explanation: 'Zmiana pomiaru schowała część spadku. Ale to tylko jedno zagrożenie: moment po awarii i kampania mogą ciągnąć wynik w drugą stronę, więc to wciąż nie jest efekt buildu.',
  samples: { correct: fmtNum(CORRECTED, 1), wrong: fmtNum(r2(REPORT_DIFF + INFLATE), 1) },
};

const z1: CaseStudyTask = {
  kind: 'studium', id: '11.4-z1', title: 'Raport o buildzie 1.6',
  prompt: 'Przeczytaj raport i przejdź trzy etapy: zagrożenia, sprawdziany, jedna poprawka liczbowa.',
  intro: `„Build 1.6 wdrożono w czwartek 14 marca, zaraz po tygodniu awarii serwerów. Porównaliśmy tydzień przed (czwartek–środa) z czterema dniami po (czwartek–niedziela). Wraz z buildem ruszył nowy moduł telemetrii (zapis co sekundę zamiast co klatkę) i kampania reklamowa. Średni czas klatki spadł z ${fmtNum(REPORT.before, 1)} do ${fmtNum(REPORT.after, 1)} ms, czyli build przyspieszył Arenę o ${fmtNum(-REPORT_DIFF, 1)} ms.”`,
  hints: ['Zacznij od listy zdań raportu, które mówią o czasie i okolicznościach.', 'Każde zagrożenie ma swój sprawdzian.', 'Zmianę pomiaru da się policzyć z okresu podwójnego zapisu.'],
  explanation: 'Raport ma cztery zagrożenia naraz. Jedną poprawkę da się policzyć, reszta wymaga dłuższej historii, pełnych tygodni i tablicy składu.',
  stages: [s1, s2, s3],
};

// ── zadanie 2: trend + skład ──
const Z2 = { rate: -0.02, gap: 21, weakBefore: 0.25, weakAfter: 0.15, weakMs: 25, restMs: 18.4 };
const Z2_TREND = r2(Z2.rate * Z2.gap), Z2_COMP = r2((Z2.weakAfter - Z2.weakBefore) * (Z2.weakMs - Z2.restMs)), Z2_SUM = r2(Z2_TREND + Z2_COMP);
const z2: NumericTask = {
  kind: 'liczbowe', id: '11.4-z2', title: 'Trend i skład razem', unit: 'ms',
  prompt: `Trend ${fS(Z2.rate)} ms dziennie, okna po ${Z2.gap} dni (środki okien dzieli ${Z2.gap} dni). Po wdrożeniu udział słabego sprzętu spadł z ${fmtPct(Z2.weakBefore)} do ${fmtPct(Z2.weakAfter)} (słaby ${Z2.weakMs} ms, reszta średnio ${fmtNum(Z2.restMs, 1)} ms, jej proporcje bez zmian). Build nie działa. Jaki wynik pokaże porównanie przed/po (ms)?`,
  answer: Z2_SUM, tolerance: 0.02, answerText: `${fS(Z2_SUM)} ms`,
  mistakes: [
    { value: Z2_TREND, message: 'To tylko trend. Zmiana składu też przesuwa wynik.' },
    { value: Z2_COMP, message: 'To tylko zmiana składu. Trend też przesuwa wynik.' },
    { value: r2(Z2_COMP - Z2_TREND), message: 'To różnica przesunięć. Oba ciągną wynik w tę samą stronę, więc się dodają.' },
    { value: -Z2_SUM, message: 'Znak się odwrócił: oba przesunięcia to pozorna poprawa, czyli spadek czasu klatki.' },
  ],
  hints: [
    'Policz każde przesunięcie osobno.',
    'Przesunięcie składu = zmiana udziału słabego × (czas słabego − czas reszty).',
    `${fS(Z2.rate)} × ${Z2.gap} = ${fS(Z2_TREND)}; ${fmtFixed(Z2.weakAfter - Z2.weakBefore, 2)} × ${fmtNum(Z2.weakMs - Z2.restMs, 1)} = ${fS(Z2_COMP)}; razem ${fS(Z2_TREND)} − ${fmtFixed(-Z2_COMP, 2)} = ${fS(Z2_SUM)} ms`,
  ],
  solution: [
    `przesunięcie trendu = tempo × odstęp środków okien = ${fS(Z2.rate)} × ${Z2.gap} = ${fS(Z2_TREND)} ms`,
    `przesunięcie składu = zmiana udziału słabego × (słaby − reszta) = ${fmtFixed(Z2.weakAfter - Z2.weakBefore, 2)} × ${fmtNum(Z2.weakMs - Z2.restMs, 1)} = ${fS(Z2_COMP)} ms`,
    `wynik = ${fS(Z2_TREND)} − ${fmtFixed(-Z2_COMP, 2)} = ${fS(Z2_SUM)} ms`,
  ],
  explanation: 'Dwa zagrożenia ciągną w tę samą stronę i dają spadek o ponad 1 ms przy buildzie, który nic nie robi.',
  samples: { correct: fmtNum(Z2_SUM, 2), wrong: fmtNum(Z2_TREND, 2) },
};

// ── zadanie 3: predykcja na scenie (niepełne przyjęcie) ──
const z3Cfg = (): Config => cfgWith(['przyjecie'], { tau: ADOPT_TASK.tau, adoption: ADOPT_TASK.adoption });
const z3Demo: Demo<{ cfg: Config }> = {
  params: [],
  init: () => ({ cfg: z3Cfg() }),
  view: (s, env) => sceneOf(inputFor(s.cfg, env, { showResult: false, caption: 'Dni przed (niebieskie) i po (pomarańczowe). Średnie okien pokażemy po odpowiedzi.' })),
};
const z3: PredictTask = {
  kind: 'predykcja', id: '11.4-z3', title: 'Rozmyty efekt',
  prompt: `Na scenie build naprawdę działa: prawdziwy efekt ${fS(ADOPT_TASK.tau, 1)} ms. Ale w oknie po tylko ${fmtPct(ADOPT_TASK.adoption)} sesji ma nowy build, reszta gra na starym kliencie. Inne zagrożenia są wyłączone. Co pokaże różnica okien (wartość oczekiwana, bez szumu)?`,
  input: { type: 'slider', min: -2, max: 0.5, step: 0.05, unit: 'ms', format: (v) => `${fmtSigned(v, 2)} ms` },
  hints: [
    'Sesje bez nowego buildu w oknie po nic nie zmieniają.',
    'Widoczny efekt = odsetek przyjęcia × prawdziwy efekt.',
    `${fmtNum(ADOPT_TASK.adoption, 1)} × (${fmtNum(ADOPT_TASK.tau, 1)}) = ${fS(ADOPT_TRUTH)} ms`,
  ],
  explanation: 'Niepełne przyjęcie nie tworzy fałszywego efektu, ale zmniejsza prawdziwy w stronę zera i przez to obniża moc testu.',
  demo: z3Demo,
  reveal: (answer, state, env) => {
    const g = Number(answer), v = adoptVerdict(g), c = (state as { cfg: Config }).cfg, d = windowMeans(c, dailyOf(c, env)).diff;
    return {
      truthText: `${fS(ADOPT_TRUTH)} ms (wartość oczekiwana; na scenie z danych ${fS(d)} ms)`, verdict: v,
      comment: v === 'trafione' ? 'Dobrze. Rozmycie nie tworzy fałszywego efektu, ale zmniejsza prawdziwy i obniża moc testu.'
        : Math.abs(g - ADOPT_TASK.tau) < Math.abs(g - ADOPT_TRUTH) ? 'Pełny efekt zobaczyłbyś tylko wtedy, gdyby nowy build miały wszystkie sesje. Tu ma go mniej niż połowa.'
          : 'Widoczny efekt to odsetek przyjęcia razy prawdziwy efekt: rozmycie w stronę zera, bez zmiany znaku.',
    };
  },
  samples: { correct: ADOPT_TRUTH, wrong: ADOPT_TASK.tau },
};

// ── zadanie 4: znajdź błąd ──
const NOV_DAYS = 14;
const NOV14 = Array.from({ length: NOV_DAYS }, (_, d) => noveltyOn(d)).reduce((a, b) => a + b, 0) / NOV_DAYS;
const NOV7 = Array.from({ length: 7 }, (_, d) => noveltyOn(d)).reduce((a, b) => a + b, 0) / 7;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.4-z4', title: 'Nowe wyzwanie w Arenie',
  context: 'Czas w Arenie na sesję: 2 tygodnie przed 15,2 min, 2 tygodnie po 16,3 min. Nowe wyzwanie działa od dnia 0.',
  prompt: 'Analityk pisze wniosek. Wskaż błędne fragmenty.',
  segments: [
    { id: 's1', text: 'Nowe wyzwanie wydłużyło pobyt o 1,1 min i ten efekt zostanie z nami.', isError: true, why: 'To może być [[efekt nowości]]: w pierwszych dniach większy, potem gaśnie. Trzeba spojrzeć na efekt według dnia od wdrożenia, zanim powie się „zostanie”.' },
    { id: 's2', text: 'Porównałem pełne tygodnie, więc rytm tygodnia nie wpływa na wynik.', isError: false, why: 'Dobrze: w pełnych tygodniach każdy dzień tygodnia waży tyle samo w obu oknach, więc rytm się znosi.' },
    { id: 's3', text: 'Wśród nowych graczy (pierwsza sesja) pobyt wzrósł o tyle samo co wśród weteranów.', isError: false, why: 'Dobrze: to sprawdzian na uczenie się i na zmianę składu. Nowi gracze jeszcze się nie nauczyli, a porównanie w grupach usuwa skład.' },
    { id: 's4', text: 'Żeby mieć pewność, zakończę analizę po pierwszym tygodniu, kiedy efekt jest największy.', isError: true, why: `To wybór okna po wyniku (ogród ścieżek, lekcja 7.9). Pierwszy tydzień to szczyt nowości: w modelu lekcji średnio ${fS(NOV7)} min wobec ${fS(NOV14)} min w ${NOV_DAYS} dniach. To nie trwały efekt.` },
  ],
  correctReasoning: 'Pełne tygodnie i porównanie nowych z weteranami to dobre sprawdziany. Ale wzrost tuż po nowym wyzwaniu trzeba czytać według dnia od wdrożenia: jeśli gaśnie, to efekt nowości. Okna nie wybiera się tam, gdzie efekt jest największy.',
  hints: [
    'Jak zachowuje się efekt nowego wyzwania w kolejnych dniach?',
    'Kto wybiera długość okna i na jakiej podstawie?',
    'Błędne są fragmenty o trwałości efektu i o skróceniu analizy do pierwszego tygodnia.',
  ],
  explanation: 'Efekt nowości słabnie z dniami, więc ani „zostanie z nami”, ani okno wybrane na szczycie nie mówią o trwałym efekcie.',
  samples: { correct: ['s1', 's4'], wrong: ['s1', 's2'] },
};

// ── zadanie 5: które chowają prawdziwą poprawę ──
const z5: ChoiceTask = {
  kind: 'wybor', id: '11.4-z5', title: 'Które zagrożenia chowają poprawę',
  prompt: 'Które dwa zagrożenia mogą schować prawdziwą poprawę czasu klatki (dać wynik bliższy zera albo odwrotny), zamiast wytworzyć fałszywą?',
  options: [
    { id: 'a', text: 'niepełne przyjęcie i zmiana pomiaru z „co klatkę” na „co sekundę”', correct: true, why: 'Niepełne przyjęcie rozmywa prawdziwy efekt w stronę zera, a zmiana zapisu dokłada pozorne pogorszenie, które zjada poprawę.' },
    { id: 'b', text: 'trend poprawy i zmiana składu na mocniejszy sprzęt', correct: false, why: 'Kusi, bo to zagrożenia. Ale oba dokładają pozorną poprawę, więc wynik wygląda lepiej, a nie bliżej zera.' },
    { id: 'c', text: 'regresja do średniej i moment po złym okresie', correct: false, why: 'Kusi, bo oba dotyczą wyboru. Ale oba wybierają zły punkt startu, więc też dokładają pozorną poprawę.' },
    { id: 'd', text: 'przeżywalność i efekt nowości w minutach', correct: false, why: 'Kusi, bo przeżywalność kojarzy się ze szkodą buildu. Ale w logach klatek daje pozorną poprawę, a nowość dotyczy innej metryki (czasu w Arenie).' },
  ],
  hints: [
    'Szukaj zagrożeń, które ciągną wynik w stronę zera albo w stronę pogorszenia.',
    'Jedno z nich rozmywa efekt, drugie dokłada pozorne pogorszenie.',
    'Niepełne przyjęcie: odsetek przyjęcia × prawdziwy efekt. Zmiana zapisu: średnia ważona czasem jest wyższa niż średnia po klatkach.',
  ],
  explanation: 'Rozmycie (niepełne przyjęcie) i pozorne pogorszenie (zmiana zapisu) potrafią razem schować działający build. Reszta listy w tym scenariuszu dokłada pozorną poprawę.',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
