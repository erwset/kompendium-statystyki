/** Lekcja 12.10 — zadania. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import {
  C15, C16, DEFAULT_SEED_12_10, EXPORT_DAY, FUNNEL, HORIZON, LATER_EXPORT, Z95_SHOWN,
  analyze, drawLessonCohorts, expectedToday, laterVerdict, type Player,
} from './model';
import { cohortScene } from './scene';

const pct = (a: number, b: number): number => (100 * a) / b;
/** Punkty procentowe z odmianą według liczby pokazanej z jednym miejscem: „5 punktów procentowych”, „4,7 punktu procentowego”. */
const ppNum = (x: number): string => `${fmtNum(x, 1)} ${plural(Math.round(x * 10) / 10, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;

// ═════════════ 1. studium: dwa buildy o różnym czasie obserwacji ═════════════
const A = { n: 200, mature: 200, back: 90 };
const B = { n: 200, mature: 60, matureBack: 30, young: 140, youngBack: 50 };
const panelB = pct(B.matureBack + B.youngBack, B.n), matureB = pct(B.matureBack, B.mature), youngB = pct(B.youngBack, B.young), retA = pct(A.back, A.n);
const seB = 100 * Math.sqrt((0.5 * 0.5) / B.mature);

const s1: NumericTask = {
  kind: 'liczbowe', id: '12.10-z1-e1', title: 'Retencja B jak w panelu', unit: '%',
  prompt: `Retencja B liczona jak w panelu: wszyscy, którzy wrócili w ciągu ${HORIZON} dni (o ile wiemy), przez wszystkich graczy B. Ile procent?`,
  answer: panelB, tolerance: 0.5, answerText: `${fmtNum(panelB, 1)}%`,
  mistakes: [
    { value: pct(B.matureBack, B.n), message: 'Doliczyłeś tylko powroty graczy obserwowanych pełny tydzień. Panel liczy wszystkie znane powroty.' },
    { value: youngB, message: 'To odsetek wśród krótko obserwowanych. Panel dzieli przez wszystkich graczy B.' },
  ],
  hints: ['Panel nie patrzy na długość obserwacji: liczy każdy znany powrót.', `Znanych powrotów jest ${fmtInt(B.matureBack)} + ${fmtInt(B.youngBack)}.`, `(${fmtInt(B.matureBack)} + ${fmtInt(B.youngBack)}) / ${fmtInt(B.n)} = ${fmtInt(B.matureBack + B.youngBack)} / ${fmtInt(B.n)} = ${fmtNum(panelB, 1)}%`],
  solution: [`retencja jak w panelu = znane powroty / wszyscy = (${fmtInt(B.matureBack)} + ${fmtInt(B.youngBack)}) / ${fmtInt(B.n)} = ${fmtNum(panelB, 1)}%`],
  explanation: `Tak liczy panel. Ale ${fmtInt(B.young)} graczy B miało mniej niż ${HORIZON} dni na powrót, więc ta liczba zaniża retencję B.`,
  samples: { correct: fmtNum(panelB, 1), wrong: fmtNum(pct(B.matureBack, B.n), 1) },
};
const s2: NumericTask = {
  kind: 'liczbowe', id: '12.10-z1-e2', title: 'Retencja B wśród dojrzałych', unit: '%',
  prompt: `Retencja ${HORIZON}-dniowa B tylko wśród dojrzałych graczy (obserwowanych co najmniej ${HORIZON} dni). Ile procent?`,
  answer: matureB, tolerance: 0.5, answerText: `${fmtNum(matureB, 1)}%`,
  mistakes: [
    { value: pct(B.matureBack + B.youngBack, B.young), message: 'Wszystkie znane powroty podzieliłeś przez liczbę niedojrzałych: licznik i mianownik dotyczą różnych graczy.' },
    { value: youngB, message: 'To odsetek wśród niedojrzałych: oni nie mieli pełnego tygodnia na powrót.' },
    { value: panelB, message: 'To metoda panelu: wszyscy gracze, także obserwowani krócej.' },
  ],
  hints: [`Kto miał pełne ${HORIZON} dni na powrót?`, `Dojrzałych graczy B jest ${fmtInt(B.mature)}.`, `${fmtInt(B.matureBack)} / ${fmtInt(B.mature)} = ${fmtNum(matureB, 1)}%`],
  solution: [`retencja wśród dojrzałych = wrócili w ciągu ${HORIZON} dni / dojrzali = ${fmtInt(B.matureBack)} / ${fmtInt(B.mature)} = ${fmtNum(matureB, 1)}%`],
  explanation: `Wśród graczy obserwowanych pełny tydzień B ma ${fmtNum(matureB, 1)}%, A — ${fmtNum(retA, 1)}%. Obie liczby mierzą to samo.`,
  samples: { correct: fmtNum(matureB, 1), wrong: fmtNum(youngB, 1) },
};
const s3: ChoiceTask = {
  kind: 'wybor', id: '12.10-z1-e3', title: 'Co napisać w raporcie',
  prompt: 'Co napisać w raporcie o retencji A i B?',
  options: [
    { id: 'dobra', correct: true, text: `Wśród graczy obserwowanych pełny tydzień B ma ${fmtNum(matureB, 1)}%, A ${fmtNum(retA, 1)}%; różnica mieści się w granicach przypadku przy ${fmtInt(B.mature)} dojrzałych graczach B. Porównać krzywą z cenzurowaniem albo poczekać tydzień.`,
      why: `Porównuje tę samą wielkość (powrót w ciągu ${HORIZON} dni) i uczciwie mówi o niepewności.` },
    { id: 'gorszy', correct: false, text: `B gorszy: ${fmtNum(panelB, 1)}% kontra ${fmtNum(retA, 1)}%.`,
      why: `Kusi, bo to liczby z panelu. Ale ${fmtNum(panelB, 1)}% miesza zachowanie graczy z długością obserwacji: ${fmtInt(B.young)} graczy B nie miało pełnego tygodnia.` },
    { id: 'wdrazamy', correct: false, text: `B lepszy o ${ppNum(matureB - retA)}, wdrażamy.`,
      why: `Kusi, bo metoda jest poprawna. Ale błąd standardowy odsetka B to pierwiastek z (0,5 × 0,5 / ${fmtInt(B.mature)}) = ${fmtFixed(seB, 1)} punktu procentowego — więcej niż sama różnica. Za mało danych na pewność.` },
  ],
  hints: ['Która liczba porównuje tę samą wielkość dla obu buildów?', `Ilu graczy B jest dojrzałych i jaki to daje błąd?`, `Dojrzali: B ${fmtNum(matureB, 1)}%, A ${fmtNum(retA, 1)}%; błąd B ≈ ${fmtFixed(seB, 1)} punktu procentowego, więc różnica ${ppNum(matureB - retA)} nie rozstrzyga.`],
  explanation: 'Dobra notatka: ta sama definicja, ten sam horyzont, różnica z niepewnością i plan, jak ją zmniejszyć.',
  samples: { correct: ['dobra'], wrong: ['gorszy'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '12.10-z1', title: 'Porównaj retencję dwóch buildów o różnym czasie obserwacji',
  prompt: 'Przejdź trzy etapy: metoda panelu, tylko dojrzali, wniosek.',
  intro: `Build A: ${fmtInt(A.n)} graczy, wszyscy obserwowani co najmniej ${HORIZON} dni; ${fmtInt(A.back)} wróciło w ciągu ${HORIZON} dni. Build B: ${fmtInt(B.n)} graczy; ${fmtInt(B.mature)} obserwowanych co najmniej ${HORIZON} dni — z nich ${fmtInt(B.matureBack)} wróciło w ciągu ${HORIZON} dni; ${fmtInt(B.young)} obserwowanych krócej — z nich ${fmtInt(B.youngBack)} już wróciło, ${fmtInt(B.young - B.youngBack)} jeszcze nie.`,
  hints: ['Najpierw policz jak panel, potem tylko wśród dojrzałych.', 'Dojrzali to gracze z pełnym tygodniem obserwacji.', 'Porównaj odsetki dojrzałych i oceń, czy różnica jest większa od błędu.'],
  explanation: 'Metoda panelu zaniża B, bo część graczy nie miała czasu wrócić. Wśród dojrzałych B wypada nieco lepiej, ale niepewność jest duża.',
  stages: [s1, s2, s3],
};

// ═════════════ 2. lejek z odsetków kroków ═════════════
const fT = FUNNEL.tunnel / FUNNEL.sessions, fA = FUNNEL.arenaAfter / FUNNEL.tunnel, fZ = FUNNEL.task / FUNNEL.arenaAfter, fAll = 100 * fT * fA * fZ;
const z2: NumericTask = {
  kind: 'liczbowe', id: '12.10-z2', title: 'Lejek od początku do końca', unit: '%',
  prompt: `Lejek: ${fmtInt(FUNNEL.sessions)} sesji, Tunel ${fmtPct(fT)}, z Tunelu do Areny ${fmtPct(fA)}, z Areny do zadania ${fmtPct(fZ)}. Jaki odsetek wszystkich sesji kończy lejek?`,
  answer: fAll, tolerance: 0.5, answerText: `${fmtNum(fAll, 1)}%`,
  mistakes: [
    { value: (100 * (fT + fA + fZ)) / 3, message: 'To średnia trzech odsetków. Odsetki kroków liczone są z różnych mianowników, więc się ich nie uśrednia.' },
    { value: 100 * fZ, message: 'To tylko ostatni krok, liczony wśród sesji, które doszły do Areny.' },
  ],
  hints: ['Każdy odsetek jest liczony wśród sesji z poprzedniego kroku.', 'Odsetki kroków mnożymy.', `${fmtFixed(fT, 2)} × ${fmtFixed(fA, 2)} = ${fmtFixed(fT * fA, 2)}; potem × ${fmtFixed(fZ, 2)}.`],
  solution: [`od początku = ${fmtFixed(fT, 2)} × ${fmtFixed(fA, 2)} × ${fmtFixed(fZ, 2)} = ${fmtFixed(fAll / 100, 2)}, czyli ${fmtNum(fAll, 1)}%`, `Sprawdzenie: ${fmtInt(FUNNEL.task)} / ${fmtInt(FUNNEL.sessions)} = ${fmtNum(fAll, 1)}%.`],
  explanation: 'Reguła łańcuchowa: odsetek z początku to iloczyn odsetków kolejnych kroków.',
  samples: { correct: fmtNum(fAll, 1), wrong: fmtNum(100 * fZ, 1) },
};

// ═════════════ 3. predykcja: eksport tydzień później ═════════════
interface Z3 { p15: Player[]; p16: Player[] }
const z3Demo: Demo<Z3> = {
  params: [],
  init: (env) => drawLessonCohorts(env),
  view: (s) => {
    const a = analyze(s.p15, s.p16, EXPORT_DAY);
    return cohortScene({ a, p15: s.p15, p16: s.p16, days: [10, 46], band15: `wróciło do dziś: ${fmtPct(a.today15, 1)}`, band16: `wróciło do dziś: ${fmtPct(a.today16, 1)}`,
      muteBelow: null, curves: null, day: null, caption: `Dzisiejszy eksport (dzień ${EXPORT_DAY}). Kulka — powrót, kreska — gracz urwany w chwili eksportu.` });
  },
};
const truthLater = (s: Z3): { truth: number; old: number } => ({ truth: 100 * analyze(s.p15, s.p16, LATER_EXPORT).today16, old: 100 * analyze(s.p15, s.p16, EXPORT_DAY).today16 });
const z3Sample = truthLater(z3Demo.init(makeEnv(DEFAULT_SEED_12_10, {})));
const z3: PredictTask = {
  kind: 'predykcja', id: '12.10-z3', title: 'Eksport tydzień później',
  prompt: `Dzisiejszy eksport (dzień ${EXPORT_DAY}) daje dla buildu 1.6 „wrócił do dziś” ok. ${fmtPct(expectedToday(C16, EXPORT_DAY), 1)} (model bez losowania). Ten sam model i ci sami gracze, ale eksport tydzień później (dzień ${LATER_EXPORT}). **Ile wyniesie „wrócił do dziś” dla buildu 1.6?** Scenę zobaczysz po odpowiedzi.`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: ['Co przez tydzień zmienia się dla gracza, który zaczął wczoraj?', `Po tygodniu najmłodsi gracze buildu 1.6 mają co najmniej ${LATER_EXPORT - C16.lastDay} dni obserwacji.`,
    `Wraca łącznie ${fmtPct(C16.share)} graczy buildu 1.6, zwykle w ciągu kilku dni. Przy oknach od ${LATER_EXPORT - C16.lastDay} do ${LATER_EXPORT - C16.firstDay} dni prawie wszyscy wracający zdążą: w modelu (bez losowania) wychodzi ${fmtPct(expectedToday(C16, LATER_EXPORT), 1)}.`],
  explanation: 'Zmieniła się tylko długość obserwacji. Metoda „do dziś” mierzy kalendarz, nie build.',
  reveal: (answer, state) => {
    const { truth, old } = truthLater(state as Z3), verdict = laterVerdict(Number(answer), truth, old);
    return {
      truthText: `${fmtFixed(truth, 1)}% (dziś ${fmtFixed(old, 1)}%)`, verdict,
      comment: verdict === 'trafione' ? 'Tak: ci sami gracze, tylko dłużej obserwowani — i wynik buildu 1.6 skacze w górę.'
        : 'Gracze się nie zmienili, zmieniła się długość obserwacji. Metoda „do dziś” mierzy kalendarz, nie build.',
    };
  },
  demo: z3Demo,
  samples: { correct: Math.round(z3Sample.truth), wrong: Math.round(z3Sample.old) },
};

// ═════════════ 4. kolejność ═════════════
const z4: OrderTask = {
  kind: 'kolejnosc', id: '12.10-z4', title: 'Porównanie retencji dwóch buildów',
  prompt: 'Ułóż kroki porównania retencji dwóch buildów w poprawnej kolejności.',
  items: [
    { id: 'def', text: 'Ustal definicję (powrót w ciągu N dni od pierwszej sesji) przed spojrzeniem w dane.', why: 'Definicja wybrana po obejrzeniu wyników pozwala „znaleźć” dowolną różnicę.' },
    { id: 'czasy', text: 'Dla każdego gracza policz czas do powrotu albo czas obserwacji do eksportu (urwany).', why: 'Bez tego nie wiadomo, kto nie wrócił, a kto po prostu nie miał kiedy.' },
    { id: 'narazeni', text: 'Sprawdź, do którego dnia obie kohorty mają dość narażonych.', why: 'To wyznacza dni, w których porównanie w ogóle ma sens.' },
    { id: 'krzywe', text: 'Policz krzywe powrotów z cenzurowaniem (albo odsetek wśród dojrzałych).', why: 'Obie metody liczą powrót w tym samym horyzoncie dla każdej kohorty.' },
    { id: 'porownaj', text: 'Porównaj w tym samym dniu N, z przedziałem.', why: 'Różnica bez przedziału nie mówi, czy to coś więcej niż przypadek.' },
    { id: 'sklad', text: 'Sprawdź skład kohort (sprzęt, kanał pozyskania).', why: 'Różnica retencji może wynikać z innych graczy, a nie z buildu (lekcja 11.11).' },
  ],
  hints: ['Co trzeba ustalić, zanim zobaczysz jakąkolwiek liczbę?', 'Dzień porównania wybierasz, zanim porównasz.', 'Definicja → czasy → narażeni → krzywe → porównanie → skład kohort.'],
  explanation: 'Typowa pomyłka to porównanie w dniu, którego młodsza kohorta jeszcze nie przeżyła: sprawdzenie narażonych musi być przed porównaniem.',
  samples: { correct: ['def', 'czasy', 'narazeni', 'krzywe', 'porownaj', 'sklad'], wrong: ['def', 'czasy', 'krzywe', 'porownaj', 'narazeni', 'sklad'] },
};

// ═════════════ 5. znajdź błąd ═════════════
const Z5 = { r15: 45.1, r16: 49.8, se: 3.3 }, W16 = EXPORT_DAY - C16.firstDay;
const z5d = Z5.r16 - Z5.r15, z5lo = z5d - Z95_SHOWN * Z5.se, z5hi = z5d + Z95_SHOWN * Z5.se;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.10-z5', title: 'Wniosek o retencji buildu 1.6',
  prompt: 'Wskaż błędne fragmenty wniosku.',
  context: `Eksport z dnia ${EXPORT_DAY}. Gracze buildu 1.5 obserwowani od ${EXPORT_DAY - C15.lastDay} do ${EXPORT_DAY - C15.firstDay} dni, gracze buildu 1.6 — od ${EXPORT_DAY - C16.lastDay} do ${W16} dni. Krzywe powrotów (Kaplan–Meier) w dniu ${HORIZON}: build 1.5 — ${fmtNum(Z5.r15, 1)}%, build 1.6 — ${fmtNum(Z5.r16, 1)}%, błąd różnicy ${fmtNum(Z5.se, 1)} punktu procentowego.`,
  segments: [
    { id: 's1', text: `Retencję liczymy jako powrót w ciągu ${HORIZON} dni od pierwszej sesji.`, isError: false, why: 'Definicja z horyzontem, ta sama dla obu buildów.' },
    { id: 's2', text: `Kohorta buildu 1.6 ma ${fmtPct(expectedToday(C16, EXPORT_DAY), 1)} powrotów do dziś, build 1.5 — ${fmtPct(expectedToday(C15, EXPORT_DAY), 1)}, więc build 1.6 jest gorszy.`, isError: true, why: 'Gracze buildu 1.6 byli obserwowani krócej; „do dziś” miesza zachowanie z długością obserwacji.' },
    { id: 's3', text: `Krzywą buildu 1.6 przedłużyliśmy do ${3 * HORIZON}. dnia tym samym nachyleniem, żeby porównać z buildem 1.5.`, isError: true, why: `Po ${W16}. dniu buildu 1.6 nie ma narażonych. Porównujemy tylko tam, gdzie obie kohorty mają dane.` },
    { id: 's4', text: `W dniu ${HORIZON} Kaplan–Meier daje buildowi 1.6 o ${fmtNum(z5d, 1)} punktu procentowego więcej niż buildowi 1.5, przedział od ${fmtNum(z5lo, 1)} do ${fmtNum(z5hi, 1)}.`, isError: false, why: `Różnica ${fmtNum(Z5.r16, 1)} − ${fmtNum(Z5.r15, 1)} = ${fmtNum(z5d, 1)}, przedział ${fmtNum(z5d, 1)} ± ${fmtNum(Z95_SHOWN, 2)} × ${fmtNum(Z5.se, 1)} — poprawnie policzone i porównane w tym samym dniu.` },
  ],
  correctReasoning: `Definicja jest dobra, a porównanie w dniu ${HORIZON} krzywymi z cenzurowaniem — poprawne. Błędne są: porównanie „do dziś” kohort obserwowanych różnie długo i przedłużanie krzywej buildu 1.6 poza dane.`,
  hints: ['Szukaj miejsc, gdzie kohorty są porównywane w różnych warunkach.', 'Do którego dnia sięga obserwacja buildu 1.6?', 'Błędne: zdanie o „do dziś” i zdanie o przedłużaniu krzywej.'],
  explanation: 'Porównujemy tylko w tym samym horyzoncie i tylko tam, gdzie obie kohorty mają narażonych.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
