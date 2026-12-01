/**
 * Zadania 14.18: studium planu testu (główne), przedział dla różnicy, chi² kontroli proporcji, znajdź błąd w raporcie,
 * dobór schematu. Wszystkie liczby z model.ts / stats (przeliczone w Pythonie).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, MethodTask, NumericTask, OrderTask, Task } from '../../engine/types';
import { compareProportions, sampleRatioMismatch } from '../../stats/experiments';
import { chiSquaredDist } from '../../stats/dist';
import { BASE, CRASH_CMP, CRASH_TOL_PP, DAILY, MATURE_DAYS, MDE_PP, PLAN_DEFAULT, SRM_ALPHA, SRM_OK, ZZ_ROUGH, Z_LEVEL5, Z_POWER5, pq, srmOf } from './model';
import { pText, ppF, ppS, Q5 } from './scene';

const P = PLAN_DEFAULT, D2 = (MDE_PP / 100) ** 2;

// ───────────── 1. studium: plan testu ─────────────
const z1a: MethodTask = {
  kind: 'dobierz-metode', id: '14.18-z1a', title: 'Jednostka losowania',
  prompt: 'Co losujemy w teście nowego samouczka?',
  options: [{ id: 'sesja', label: 'sesję' }, { id: 'gracz', label: 'gracza' }, { id: 'dzien', label: 'dzień' }, { id: 'serwer', label: 'serwer' }],
  scenarios: [{ id: 's1', text: 'Nowy samouczek widzi gracz przy pierwszym wejściu do Stacji. Metryka: czy gracz wrócił w ciągu 7 dni.', correct: 'gracz',
    why: 'Metryka i zmiana dotyczą gracza. Losowanie sesji rozbiłoby jednego gracza na dwie wersje samouczka; losowanie dni albo serwerów dałoby mało jednostek i grupy różniące się czymś więcej niż samouczkiem.' }],
  hints: ['Na czym liczymy metrykę?', 'Jeden gracz ma wiele sesji. Co by się stało, gdyby każda sesja losowała wersję osobno?', 'Metryka i zmiana dotyczą gracza, więc losujemy graczy.'],
  explanation: 'Jednostka losowania = jednostka, na której liczymy metrykę i na którą działa zmiana: tu gracz.',
  samples: { correct: { s1: 'gracz' }, wrong: { s1: 'sesja' } },
};
const z1b: ChoiceTask = {
  kind: 'wybor', id: '14.18-z1b', title: 'Metryka główna',
  prompt: 'Którą metrykę wpisać do planu jako główną?',
  options: [
    { id: 'dlugosc', text: 'średnia długość sesji', correct: false, why: 'Kusi, bo łatwo ją zmierzyć od pierwszego dnia. Ale dłuższy samouczek sam wydłuża sesję, a celem zmiany jest to, żeby gracz wrócił.' },
    { id: 'powrot', text: 'odsetek graczy, którzy wrócili w ciągu 7 dni', correct: true, why: 'Mierzy dokładnie to, co samouczek ma poprawić: czy nowy gracz zostaje w Stacji.' },
    { id: 'klikniecia', text: 'liczba kliknięć w samouczku', correct: false, why: 'Kusi, bo reaguje najszybciej. Ale to [[metryka zastępcza]]: więcej kliknięć może znaczyć większe zaangażowanie albo większe zagubienie.' },
  ],
  hints: ['Po co zespół zrobił nowy samouczek?', 'Metryka główna ma mierzyć cel zmiany, nie jej skutek uboczny.', 'Celem jest powrót nowego gracza, więc metryką jest powrót w 7 dni.'],
  explanation: 'Metryka główna mierzy cel zmiany; pozostałe mogą być zabezpieczeniami albo opisem, ale nie decydują.',
  samples: { correct: ['powrot'], wrong: ['klikniecia'] },
};
const z1c: NumericTask = {
  kind: 'liczbowe', id: '14.18-z1c', title: 'Liczba graczy na grupę', unit: 'graczy',
  prompt: `Odsetek bazowy ${fmtPct(BASE)}, oczekiwany ${fmtPct(BASE + MDE_PP / 100)}, moc 80%, poziom 5% dwustronnie (kwantyle 1,96 i 0,84). Ilu graczy potrzeba w każdej grupie?`,
  answer: P.nRaw, tolerance: 300, answerText: `ok. ${fmtInt(P.nA)} graczy na grupę`,
  mistakes: [
    { value: 2 * P.nRaw, message: 'To liczba graczy w obu grupach razem. Pytanie dotyczy jednej grupy.' },
    { value: Math.sqrt(P.zz) * P.varSum / D2, message: 'Suma kwantyli ma być podniesiona do kwadratu.' },
    { value: P.zz * P.varSum / (MDE_PP / 100), tolerance: 50, message: 'Efekt w mianowniku ma być podniesiony do kwadratu.' },
  ],
  hints: ['Wzór z lekcji 7.7 dla dwóch odsetków: kwadrat sumy kwantyli razy suma iloczynów odsetek × (1 − odsetek), podzielone przez efekt do kwadratu.',
    `(${Q5})² × (${fmtNum(pq(BASE), 4)} + ${fmtNum(pq(BASE + MDE_PP / 100), 4)}) / ${fmtNum(MDE_PP / 100, 2)}²`,
    `(${Q5})² × (${fmtNum(pq(BASE), 4)} + ${fmtNum(pq(BASE + MDE_PP / 100), 4)}) / ${fmtNum(D2, 6)} = ${fmtFixed(P.zz, 4)} × ${fmtNum(P.varSum, 4)} / ${fmtNum(D2, 6)} = ${fmtInt(P.nRaw)}, w górę ${fmtInt(P.nA)}.`],
  solution: [
    'liczba graczy na grupę = (kwantyl poziomu + kwantyl mocy)² × (odsetek A × (1 − odsetek A) + odsetek B × (1 − odsetek B)) / efekt²',
    `= ${fmtFixed(P.zz, 4)} × (${fmtNum(pq(BASE), 4)} + ${fmtNum(pq(BASE + MDE_PP / 100), 4)}) / ${fmtNum(D2, 6)}`,
    `= ${fmtFixed(P.zz, 4)} × ${fmtNum(P.varSum, 4)} / ${fmtNum(D2, 6)} = ${fmtInt(P.nRaw)}, w górę do pełnego gracza: ${fmtInt(P.nA)}`],
  explanation: `Kwadrat sumy kwantyli (${fmtFixed(P.zz, 4)}) liczy się z dokładnych kwantyli ${fmtFixed(Z_LEVEL5, 5)} i ${fmtFixed(Z_POWER5, 5)}. Z zaokrąglonych 1,96 i 0,84 wychodzi ${fmtNum(ZZ_ROUGH, 2)}, czyli ok. ${fmtInt(Math.round(ZZ_ROUGH * P.varSum / D2))} graczy. To też mieści się w tolerancji.`,
  samples: { correct: fmtInt(P.nA), wrong: '3000' },
};
const z1d: NumericTask = {
  kind: 'liczbowe', id: '14.18-z1d', title: 'Ile dni testu', unit: 'dni',
  prompt: `Potrzeba ${fmtInt(P.nA)} graczy w każdej z dwóch grup, a dziennie przychodzi ${fmtInt(DAILY)} nowych graczy. Zapisy trwają pełne tygodnie, a metryka (powrót w 7 dni) dojrzewa ${fmtInt(MATURE_DAYS)} dni po zapisie ostatniego gracza. W którym dniu od startu liczymy wynik?`,
  answer: P.analysisDay, tolerance: 0.5, answerText: `dzień ${fmtInt(P.analysisDay)}`,
  mistakes: [
    { value: P.signupDays, message: 'To same zapisy. Ostatni zapisany gracz musi mieć jeszcze 7 dni na powrót.' },
    { value: 7 * Math.ceil((4 * P.nA) / DAILY / 7) + MATURE_DAYS, message: 'Obie grupy razem to dwa razy liczba na grupę, nie cztery.' },
  ],
  hints: ['Policz najpierw, ilu graczy potrzeba razem.', `Razem ${fmtInt(P.total)} graczy, czyli ${fmtInt(P.total)} / ${fmtInt(DAILY)} = ${fmtFixed(P.rawDays, 1)} dnia napływu.`,
    `W górę do pełnych tygodni: ${fmtInt(P.signupDays)} dni zapisów; ${fmtInt(P.signupDays)} + ${fmtInt(MATURE_DAYS)} = ${fmtInt(P.analysisDay)}.`],
  solution: [`wszyscy gracze = 2 × ${fmtInt(P.nA)} = ${fmtInt(P.total)}`, `dni napływu = ${fmtInt(P.total)} / ${fmtInt(DAILY)} = ${fmtFixed(P.rawDays, 1)} → pełne tygodnie: ${fmtInt(P.signupDays)} dni`,
    `dzień analizy = ${fmtInt(P.signupDays)} + ${fmtInt(MATURE_DAYS)} = ${fmtInt(P.analysisDay)}`],
  explanation: 'Pełne tygodnie wyrównują weekendy, a dojrzewanie daje każdemu zapisanemu graczowi pełne 7 dni na powrót.',
  samples: { correct: fmtInt(P.analysisDay), wrong: fmtInt(P.signupDays) },
};
const z1e: OrderTask = {
  kind: 'kolejnosc', id: '14.18-z1e', title: 'Kolejność od startu do decyzji',
  prompt: 'Ułóż czynności od startu testu do decyzji.',
  items: [
    { id: 'skrot', text: 'przydział graczy przez skrót z solą testu', why: 'Bez przydziału nie ma grup.' },
    { id: 'srm', text: 'kontrola proporcji po starcie', why: 'Zepsuty przydział trzeba wykryć, zanim zaczniemy ufać danym.' },
    { id: 'zbieranie', text: `zbieranie do dnia ${fmtInt(P.analysisDay)} bez podglądania`, why: 'Data analizy jest ustalona z góry.' },
    { id: 'przedzial', text: 'przedział dla metryki głównej', why: 'Najpierw sprawdzamy, czy jest zysk i jak duży.' },
    { id: 'zabezpieczenia', text: 'sprawdzenie zabezpieczeń', why: 'Zysk nic nie znaczy, jeśli zmiana coś psuje ponad tolerancję.' },
    { id: 'decyzja', text: 'decyzja', why: 'Łączy wszystkie poprzednie odpowiedzi.' },
  ],
  hints: ['Co musi istnieć, zanim cokolwiek policzymy?', 'Kontrola proporcji idzie przed analizą, bo przy alarmie analizy nie robimy wcale.', 'skrót → proporcje → zbieranie → przedział → zabezpieczenia → decyzja.'],
  explanation: 'Każdy etap zależy od poprzedniego: decyzja na końcu, kontrola proporcji przed jakąkolwiek liczbą wyniku.',
  samples: { correct: ['skrot', 'srm', 'zbieranie', 'przedzial', 'zabezpieczenia', 'decyzja'], wrong: ['skrot', 'zbieranie', 'przedzial', 'srm', 'zabezpieczenia', 'decyzja'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '14.18-z1', title: 'Zaplanuj test nowego samouczka',
  prompt: 'Przejdź plan testu etap po etapie.',
  intro: `Dziś ${fmtPct(BASE)} nowych graczy wraca w ciągu 7 dni. Zespół liczy na ${ppS(MDE_PP, 0)} dzięki nowemu samouczkowi. Dziennie przychodzi ${fmtInt(DAILY)} nowych graczy.`,
  stages: [z1a, z1b, z1c, z1d, z1e],
  hints: ['Idź po kolei: jednostka, metryka, liczebność, okno, przebieg.', 'Każdy etap ma odpowiednik w kroku lekcji.', 'Kroki 1–6 lekcji przechodzą ten sam plan.'],
  explanation: 'Plan ustalony przed startem to karta testu: jednostka, przydział, metryki, liczebność, okno i data analizy.',
};

// ───────────── 2. przedział dla różnicy ─────────────
const Z2 = { sA: 1500, nA: 6000, sB: 1620, nB: 6000 } as const;
const C2 = compareProportions(Z2.sA, Z2.nA, Z2.sB, Z2.nB), C2N = compareProportions(Z2.sA * 2, Z2.nA * 2, Z2.sB * 2, Z2.nB * 2);
const se2 = C2.standardError * 100, d2 = C2.difference * 100, half = Math.round(1.96 * Math.round(se2 * 100) / 100 * 100) / 100;
const z2Hints = (end: 'dolny' | 'górny'): [string, string, string] => ['Najpierw policz oba odsetki.',
  `Błąd standardowy różnicy (lekcja 6.6) = pierwiastek z (${fmtNum(C2.pA, 2)} × ${fmtNum(1 - C2.pA, 2)} / ${fmtInt(Z2.nA)} + ${fmtNum(C2.pB, 2)} × ${fmtNum(1 - C2.pB, 2)} / ${fmtInt(Z2.nB)}) = ${ppF(se2, 2)}.`,
  `${fmtFixed(d2, 1)} ${end === 'dolny' ? '−' : '+'} ${fmtFixed(half, 2)} = ${fmtFixed(end === 'dolny' ? d2 - half : d2 + half, 2)}`];
const z2Common = `A: ${fmtInt(Z2.sA)} z ${fmtInt(Z2.nA)} graczy wróciło, B: ${fmtInt(Z2.sB)} z ${fmtInt(Z2.nB)}.`;
const z2Solution = [`odsetki: ${fmtInt(Z2.sA)} / ${fmtInt(Z2.nA)} = ${fmtPct(C2.pA, 1)}, ${fmtInt(Z2.sB)} / ${fmtInt(Z2.nB)} = ${fmtPct(C2.pB, 1)}; różnica ${ppF(d2, 1)}`,
  `błąd standardowy = pierwiastek z (${fmtNum(pq(C2.pA), 4)} / ${fmtInt(Z2.nA)} + ${fmtNum(pq(C2.pB), 4)} / ${fmtInt(Z2.nB)}) = ${ppF(se2, 2)}`,
  `przedział = ${fmtFixed(d2, 1)} ± (1,96 × ${fmtFixed(se2, 2)}), czyli ${fmtFixed(d2, 1)} ± ${fmtFixed(half, 2)}: od ${fmtFixed(C2.lower * 100, 2)} do ${ppF(C2.upper * 100, 2)}`];
const z2lo: NumericTask = {
  kind: 'liczbowe', id: '14.18-z2a', title: 'Dolny koniec', unit: 'punktu procentowego', prompt: `${z2Common} Podaj dolny koniec przedziału 95% dla różnicy B − A, w punktach procentowych.`,
  answer: C2.lower * 100, tolerance: 0.05, answerText: `${ppF(C2.lower * 100, 2)}`,
  mistakes: [{ value: d2 - se2, message: 'To różnica minus jeden błąd standardowy. Przedział 95% sięga 1,96 błędu.' },
    { value: C2N.lower * 100, message: 'W błędzie standardowym każdy odsetek dzieli się przez liczebność swojej grupy, nie przez sumę obu.' }],
  hints: z2Hints('dolny'), solution: z2Solution, explanation: 'Przedział cały powyżej zera: B ma więcej powrotów, a zysk może być od niecałego pół punktu do ponad trzech i pół.',
  samples: { correct: fmtFixed(C2.lower * 100, 2), wrong: fmtFixed(d2 - se2, 2) },
};
const z2hi: NumericTask = {
  ...z2lo, id: '14.18-z2b', title: 'Górny koniec', prompt: `${z2Common} Podaj górny koniec tego przedziału.`,
  answer: C2.upper * 100, answerText: `${ppF(C2.upper * 100, 2)}`,
  mistakes: [{ value: d2 + se2, message: 'To różnica plus jeden błąd standardowy. Przedział 95% sięga 1,96 błędu.' },
    { value: C2N.upper * 100, message: 'W błędzie standardowym każdy odsetek dzieli się przez liczebność swojej grupy, nie przez sumę obu.' }],
  hints: z2Hints('górny'), samples: { correct: fmtFixed(C2.upper * 100, 2), wrong: fmtFixed(d2 + se2, 2) },
};
const z2: CaseStudyTask = {
  kind: 'studium', id: '14.18-z2', title: 'Przedział dla różnicy', prompt: 'Policz oba końce przedziału 95%.', intro: z2Common, stages: [z2lo, z2hi],
  hints: z2Hints('dolny'), explanation: z2lo.explanation,
};

// ───────────── 3. chi² kontroli proporcji ─────────────
const Z3 = [12300, 11700] as const, S3 = sampleRatioMismatch([...Z3]), E3 = S3.expected[0], CRIT = chiSquaredDist(1).quantileUpper(SRM_ALPHA);
const part3 = (Z3[0] - E3) ** 2 / E3;
const z3: NumericTask = {
  kind: 'liczbowe', id: '14.18-z3', title: 'Chi² kontroli proporcji',
  prompt: `Plan 50/50, a do A trafiło ${fmtInt(Z3[0])} graczy, do B ${fmtInt(Z3[1])}. Policz chi² kontroli proporcji. Próg alarmu ${fmtNum(SRM_ALPHA, 3)} odpowiada granicy chi² = ${fmtFixed(CRIT, 2)}.`,
  answer: S3.statistic, tolerance: 0.1, answerText: `${fmtNum(S3.statistic, 1)} → alarm`,
  mistakes: [{ value: part3, message: 'To składnik jednej grupy. Chi² sumuje składniki obu grup.' },
    { value: (Z3[0] - E3) / E3, tolerance: 0.01, message: 'Odchylenie trzeba podnieść do kwadratu przed dzieleniem przez oczekiwaną liczebność.' }],
  hints: ['Oczekiwana liczebność to połowa wszystkich graczy.', `(${fmtInt(Z3[0])} − ${fmtInt(E3)})² / ${fmtInt(E3)} = ${fmtNum(part3, 1)}`, `${fmtNum(part3, 1)} + ${fmtNum(part3, 1)} = ${fmtNum(S3.statistic, 1)}`],
  solution: [`oczekiwane = ${fmtInt(Z3[0] + Z3[1])} / 2 = ${fmtInt(E3)}`, `chi² = ${fmtInt((Z3[0] - E3) ** 2)} / ${fmtInt(E3)} + ${fmtInt((Z3[1] - E3) ** 2)} / ${fmtInt(E3)} = ${fmtNum(S3.statistic, 1)}`,
    `${fmtNum(S3.statistic, 1)} > ${fmtFixed(CRIT, 2)} → alarm: przydział albo zbieranie jest zepsute`],
  explanation: `Chi² ${fmtNum(S3.statistic, 1)} przekracza granicę ${fmtFixed(CRIT, 2)}, więc kontrola włącza alarm. Wyniku testu nie analizujemy, dopóki nie znajdziemy przyczyny.`,
  samples: { correct: fmtNum(S3.statistic, 1), wrong: fmtNum(part3, 1) },
};

// ───────────── 4. znajdź błąd ─────────────
const OK = srmOf(SRM_OK);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.18-z4', title: 'Raport z testu samouczka',
  prompt: 'Wskaż zdania, które są błędne.',
  context: `Plan zakładał analizę w dniu ${fmtInt(P.analysisDay)} i tolerancję awarii ${ppS(CRASH_TOL_PP, 1)}.`,
  segments: [
    { id: 's1', text: 'Przydział: skrót identyfikatora gracza z nową solą.', isError: false, why: 'Tak się przydziela: stały wariant dla gracza, niezależny od innych testów.' },
    { id: 's2', text: 'Metrykę główną wybraliśmy po teście: tę, która najbardziej się zmieniła.', isError: true, why: 'To [[ogród rozwidlających się ścieżek]] (lekcja 7.9): metryka główna ma być ustalona przed startem.' },
    { id: 's3', text: 'Test zakończyliśmy w dniu 9, bo wynik był już istotny.', isError: true, why: 'To [[podglądanie wyników]] (lekcja 7.10). Do tego niepełne tygodnie i niedojrzała metryka: część graczy nie miała jeszcze 7 dni na powrót.' },
    { id: 's4', text: `Liczebności ${fmtInt(SRM_OK[0])} : ${fmtInt(SRM_OK[1])}, ${pText(OK.pValue)}: proporcje zgodne z planem.`, isError: false, why: `p daleko powyżej progu alarmu ${fmtNum(SRM_ALPHA, 3)}.` },
    { id: 's5', text: `Awarie ${ppS(CRASH_CMP.difference * 100, 2)} (${fmtSigned(CRASH_CMP.lower * 100, 2)} do ${fmtSigned(CRASH_CMP.upper * 100, 2)}), tolerancja ${fmtSigned(CRASH_TOL_PP, 1)}: zabezpieczenie w porządku, bo przedział obejmuje zero.`, isError: true,
      why: 'Przedział obejmuje też wartości ponad tolerancję, więc status jest niejasny. Zabezpieczenie jest w porządku dopiero wtedy, gdy cały przedział mieści się w tolerancji (lekcja 7.12).' },
  ],
  correctReasoning: 'Metryka główna ustalona przed startem, analiza w dniu z planu, a zabezpieczenie oceniane najgorszym końcem przedziału, nie tym, czy przedział obejmuje zero.',
  hints: ['Szukaj decyzji podjętych po obejrzeniu danych.', 'Dwa błędy dotyczą czasu decyzji, jeden — reguły dla zabezpieczeń.', 'Błędne są zdania o wyborze metryki po teście, o końcu w dniu 9 i o przedziale awarii.'],
  explanation: 'Plan testu chroni przed decyzjami podjętymi po obejrzeniu wyniku.',
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2', 's4'] },
};

// ───────────── 5. dobierz schemat ─────────────
const z5: MethodTask = {
  kind: 'dobierz-metode', id: '14.18-z5', title: 'Kiedy test A/B po graczach',
  prompt: 'Dla której zmiany test A/B z losowaniem graczy jest właściwy?',
  options: [{ id: 'gracz', label: 'test A/B z losowaniem graczy' }, { id: 'grupy', label: 'losowanie całych serwerów albo meczów' }, { id: 'przedpo', label: 'bez losowania: porównanie przed i po' }],
  scenarios: [
    { id: 'a', text: 'nowy samouczek dla nowych graczy', correct: 'gracz', why: 'Zmiana i metryka dotyczą gracza, a gracze nie wpływają na siebie.' },
    { id: 'b', text: 'nowe dobieranie przeciwników w kolejce meczów', correct: 'grupy', why: 'Gracze z obu wersji trafiają do tych samych kolejek i meczów: to interferencja (lekcja 14.10). Losuje się całe serwery.' },
    { id: 'c', text: 'build zmieniający czas ładowania na słabym sprzęcie, wydawany wszystkim naraz', correct: 'przedpo', why: 'Nie ma kogo losować: wszyscy dostają zmianę jednocześnie. Zostaje porównanie przed i po z jego zagrożeniami (części 10 i 11).' },
    { id: 'd', text: 'nowa cena przedmiotu widoczna dla wszystkich na wspólnym rynku', correct: 'grupy', why: 'Rynek jest wspólny: gracze z ceną B zmieniają rynek graczom z ceną A. Losuje się całe serwery z osobnymi rynkami (lekcja 14.10).' },
  ],
  hints: ['Zapytaj: czy zmiana u jednego gracza dotyka innych?', 'Gdy gracze dzielą mecze albo rynek, jednostką musi być cała grupa.', 'samouczek → gracze; kolejka i rynek → serwery; build dla wszystkich naraz → przed i po.'],
  explanation: 'Test po graczach wymaga, żeby gracze nie wpływali na siebie i żeby dało się ich losować osobno.',
  samples: { correct: { a: 'gracz', b: 'grupy', c: 'przedpo', d: 'grupy' }, wrong: { a: 'gracz', b: 'gracz', c: 'gracz', d: 'gracz' } },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
