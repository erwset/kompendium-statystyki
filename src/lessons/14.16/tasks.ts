import { fmtFixed, fmtInt } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, FindErrorTask, MethodTask, NumericTask, OrderTask, Task } from '../../engine/types';
import { BASE, D_AUC, DEFAULT_SEED_X, K, T3, T3_ANSWER, T3_MAX, WEEKS, boundAuc, makeRun, round, type Run } from './model';
import { compactCam, fa, sceneOf } from './scene';
import { makeEnv } from '../../engine/env';

const z1: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.16-z1', title: 'Znajdź przeciek w opisie modelu',
  prompt: 'Opis modelu odejść składa się z sześciu zdań. Zaznacz wszystkie, w których informacja przecieka do danych uczących albo testowych.',
  context: 'Model ma przewidywać, którzy gracze odejdą w miesiącu po dniu odcięcia. Raport podaje AUC na teście.',
  segments: [
    { id: 's1', text: 'Cechy: długość sesji i minuty w Arenie z 30 dni przed dniem odcięcia.', isError: false, why: 'Okno kończy się przed dniem odcięcia, więc te liczby istnieją w chwili decyzji.' },
    { id: 's2', text: 'Cecha: czy gracz dostał e-mail „Wróć do Stacji” (wysyłany po 14 dniach nieaktywności).', isError: true, why: 'Cecha z przyszłości: e-mail wychodzi po dniu odcięcia i wynika z samego odejścia. W chwili decyzji nikt go jeszcze nie dostał.' },
    { id: 's3', text: 'Tabela: wiersz = gracz × tydzień; podział 80/20 losowo po wierszach.', isError: true, why: 'Ten sam gracz siedzi w danych uczących i testowych, więc model może go rozpoznać zamiast nauczyć się wzorca. Trzeba dzielić po graczach.' },
    { id: 's4', text: 'Średnią i odchylenie do standaryzacji policzyliśmy na całych danych przed podziałem.', isError: true, why: 'Przeciek mały, ale prawdziwy: dane testowe wpłynęły na przekształcenie cech. Średnią i odchylenie licz tylko na danych uczących.' },
    { id: 's5', text: 'Spośród 20 wariantów wybraliśmy ten z najwyższym AUC na teście i ten wynik raportujemy.', isError: true, why: 'Test oglądany 20 razy przestaje być testem: zwycięzca wygrał także w szumie, więc jego wynik jest zawyżony.' },
    { id: 's6', text: 'Wynik odejścia: brak sesji przez 30 dni po dniu odcięcia.', isError: false, why: 'To definicja przewidywanego wyniku — ona może i musi sięgać w przyszłość. Przeciekiem byłaby dopiero cecha z tego okresu.' },
  ],
  correctReasoning: 'Przeciekają zdania 2 (cecha z przyszłości), 3 (gracz po obu stronach podziału), 4 (standaryzacja policzona razem z testem) i 5 (wybór wariantu po teście). Zdania 1 i 6 są w porządku: cechy kończą się przed dniem odcięcia, a wynik z definicji leży po nim.',
  hints: ['Dla każdej cechy zapytaj: „czy istnieje w chwili decyzji?”.', 'Dla podziału zapytaj: „czy jakiś gracz jest po obu stronach?”. Dla przekształceń: „skąd wzięto liczby do standaryzacji?”.', 'Dla testu zapytaj: „ile razy na niego patrzono przed raportem?”. Błędne są zdania 2, 3, 4 i 5.'],
  explanation: 'Wynik może sięgać w przyszłość, cechy nie. Test ma udawać nowych graczy i być otwierany raz — a każda liczba policzona z jego udziałem (także średnia do standaryzacji) to przeciek.',
  samples: { correct: ['s2', 's3', 's4', 's5'], wrong: ['s2', 's6'] },
};

const z2: OrderTask = {
  kind: 'kolejnosc', id: '14.16-z2', title: 'Ułóż uczciwą ocenę',
  prompt: 'Ułóż kroki uczciwej oceny modelu odejść w kolejności.',
  items: [
    { id: 'odciecie', text: 'Ustal dzień odcięcia i definicję wyniku.', why: 'Bez dnia odcięcia nie wiadomo, które dane są „przeszłością”, a które „przyszłością”.' },
    { id: 'cechy', text: 'Policz cechy tylko z danych sprzed dnia odcięcia.', why: 'Cecha musi istnieć w chwili decyzji, inaczej to cecha z przyszłości.' },
    { id: 'test', text: 'Odłóż dane testowe: graczy z późniejszego okresu, każdego gracza w całości.', why: 'Test odłożony przed jakimkolwiek wyborem jest nietknięty; po czasie i po graczach udaje wdrożenie.' },
    { id: 'wybor', text: 'Na pozostałych dobierz warianty walidacją krzyżową po graczach.', why: 'Wybór to dopasowanie, więc robimy go bez testu — na częściach danych uczących.' },
    { id: 'dopasuj', text: 'Dopasuj wybrany wariant na wszystkich danych uczących.', why: 'Ostateczny model korzysta z całej nauki, test wciąż jest nietknięty.' },
    { id: 'pomiar', text: 'Raz policz wynik na danych testowych i go zaraportuj.', why: 'Jeden pomiar to wynik bez dopasowania do szumu testu.' },
  ],
  hints: ['Zacznij od tego, co definiuje „przeszłość” i „przyszłość”.', 'Test trzeba odłożyć, zanim cokolwiek wybierzesz.', 'Kolejność: dzień odcięcia → cechy → odłożenie testu → wybór wariantu walidacją krzyżową → dopasowanie → jeden pomiar.'],
  explanation: 'Typowa pomyłka to odłożenie testu dopiero po doborze wariantów — wtedy test był już oglądany i wynik jest zawyżony.',
  samples: { correct: ['odciecie', 'cechy', 'test', 'wybor', 'dopasuj', 'pomiar'], wrong: ['odciecie', 'cechy', 'wybor', 'test', 'dopasuj', 'pomiar'] },
};

const t3 = { auc: fmtFixed(T3.auc, 2), se: fmtFixed(T3.se, 2), max: fmtFixed(T3_MAX, 2) };
const z3: NumericTask = {
  kind: 'liczbowe', id: '14.16-z3', title: 'AUC zwycięzcy z 50 wariantów',
  prompt: `Porównujesz ${fmtInt(T3.variants)} wariantów o tym samym prawdziwym AUC ${t3.auc}. Błąd standardowy AUC na teście wynosi ${t3.se}, a średnie maksimum z ${fmtInt(T3.variants)} losowań ze standardowego dzwonu — ${t3.max}. Szum wyniku każdego wariantu jest niezależny od szumu pozostałych. Jakiego AUC zwycięzcy na teście się spodziewasz?`,
  answer: T3_ANSWER, tolerance: 0.005, answerText: fmtFixed(T3_ANSWER, 3),
  mistakes: [{ value: T3.auc, tolerance: 0.004, message: 'To prawdziwe AUC każdego wariantu. Zwycięzca wygrał też w szumie testu, więc pokazuje więcej.' }],
  hints: ['Zwycięzca jest najlepszy także w szumie.', 'Przesunięcie zwycięzcy = średnie maksimum × błąd standardowy.', `AUC zwycięzcy = ${t3.auc} + ${t3.max} × ${t3.se} = ${fmtFixed(T3_ANSWER, 3)}`],
  solution: [`przesunięcie = średnie maksimum × błąd standardowy = ${t3.max} × ${t3.se} = ${fmtFixed(T3_MAX * T3.se, 3)}`, `AUC zwycięzcy = ${t3.auc} + ${fmtFixed(T3_MAX * T3.se, 3)} = ${fmtFixed(T3_ANSWER, 3)}`],
  explanation: 'Im więcej wariantów oglądamy na teście, tym większe średnie maksimum szumu i tym bardziej zawyżony wynik zwycięzcy. Gdy warianty ocenia ten sam zbiór testowy, ich szumy są powiązane i zawyżenie jest mniejsze niż w tym rachunku, ale nadal rośnie z liczbą wariantów.',
  samples: { correct: fmtFixed(T3_ANSWER, 3), wrong: fmtFixed(T3.auc, 2) },
};

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '14.16-z4', title: 'Jak podzielić dane',
  prompt: 'Do każdego modelu dobierz podział na dane uczące i testowe. Zadaj pytanie: o jaką jednostkę zapyta wdrożenie? Ta jednostka nie może wystąpić po obu stronach.',
  options: [
    { id: 'czas', label: 'po czasie (i po graczach)' },
    { id: 'konta', label: 'po graczach (kontach)' },
    { id: 'mapy', label: 'po mapach' },
    { id: 'wiersze', label: 'po wierszach' },
  ],
  scenarios: [
    { id: 'a', text: 'Model przewiduje odejście nowych graczy w przyszłych tygodniach.', correct: 'czas', why: 'Wdrożenie pyta o nowych graczy w przyszłości: test musi być późniejszy niż nauka i nie zawierać graczy z nauki.' },
    { id: 'b', text: 'Model rozpoznaje boty po pojedynczych sesjach, ale każdy bot ma setki sesji.', correct: 'konta', why: 'Sesje jednego bota są do siebie podobne; podział po sesjach pozwoliłby rozpoznać konto zamiast zachowania bota.' },
    { id: 'c', text: 'Model ocenia jakość mapy z próbek pozycji, a w danych jest 12 map.', correct: 'mapy', why: 'Wdrożenie zapyta o nową mapę, więc grupą jest mapa: wszystkie próbki jednej mapy po jednej stronie.' },
    { id: 'd', text: 'Jednorazowa ankieta: jeden wiersz na gracza, bez czasu.', correct: 'wiersze', why: 'Tu wiersz = gracz, więc losowy podział po wierszach jest już podziałem po graczach.' },
  ],
  hints: ['Zapytaj, o co zapyta wdrożenie: o nowy wiersz, nowego gracza, nową mapę czy przyszłość?', 'Gdy jednostka ma wiele wierszy (sesje, próbki), dziel po jednostce.', 'Odpowiedzi: a — po czasie, b — po kontach, c — po mapach, d — po wierszach.'],
  explanation: 'Jednostka, o którą pyta wdrożenie, nie może siedzieć po obu stronach podziału. Gdy wiersz jest tą jednostką, zwykły losowy podział wystarcza.',
  samples: { correct: { a: 'czas', b: 'konta', c: 'mapy', d: 'wiersze' }, wrong: { a: 'wiersze', b: 'konta', c: 'mapy', d: 'wiersze' } },
};

// ── zadanie 5: liczbowe ze sceną (sąsiedzi, podział po wierszach → po graczach) ──
interface Z5 { row: Run; grp: Run; bound: number }
export const z5Demo: Demo<Z5> = {
  params: [],
  init: (env) => ({ row: makeRun(env, BASE, 1), grp: makeRun(env, { ...BASE, split: 'gracze' }, 1), bound: round(boundAuc(), D_AUC) }),
  view: (d) => sceneOf({ split: 'wiersze', bars: { test: d.row.test, deploy: d.row.deploy, bound: d.bound }, bound: d.bound, camera: compactCam(SCENE_AREA.zadania),
    caption: `Sąsiedzi (${fmtInt(K)} najbliższych wierszy), podział po wierszach, ${fmtInt(WEEKS)} tygodnie na gracza.` }),
  readouts: (d) => [{ label: 'AUC na teście po wierszach', text: fa(d.row.test), value: d.row.test, tag: 'test' }],
};
export const z5Default = z5Demo.init(makeEnv(DEFAULT_SEED_X, {}));
const z5Gap = z5Default.row.test - z5Default.grp.test;
const z5: NumericTask = {
  kind: 'liczbowe', id: '14.16-z5', title: 'Po graczach zamiast po wierszach',
  prompt: 'Na scenie model „sąsiedzi” z podziałem po wierszach: tygodnie gracza trafiają do obu części. **Ile wyniesie AUC na teście, jeśli przełączysz podział na „po graczach”?**',
  answer: z5Default.grp.test, tolerance: 0.015, answerText: fa(z5Default.grp.test),
  mistakes: [{ value: z5Default.row.test, tolerance: 0.01, message: 'To wynik po wierszach. Po graczach model nie znajdzie w nauce innych tygodni testowanego gracza, więc część „zapamiętana” znika.' }],
  demo: z5Demo,
  hints: ['Po graczach model nie znajdzie w nauce innych tygodni testowanego gracza.', 'Wynik po wierszach zawiera część „zapamiętaną” — po przełączeniu ona znika, ale model wciąż coś umie.', `Po wierszach AUC na teście = ${fa(z5Default.row.test)}. Po graczach wynik spada o kilka setnych: do ${fa(z5Default.grp.test)}, wyraźnie powyżej 0,5.`],
  solution: [`AUC po graczach = ${fa(z5Default.grp.test)} (po wierszach ${fa(z5Default.row.test)})`, `różnica = ${fa(z5Default.row.test)} − ${fa(z5Default.grp.test)} = ${fa(z5Gap)} — to część „zapamiętana”`],
  explanation: 'Różnica między podziałem po wierszach a po graczach to część wyniku, którą model „pamiętał”, a nie „rozumiał”.',
  samples: { correct: fa(z5Default.grp.test), wrong: fa(z5Default.row.test) },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
