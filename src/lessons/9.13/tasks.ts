/**
 * Zadania 9.13: wybór stopnia walidacją (manipulacja), wynik walidacji z sum części (liczbowe),
 * stopień 6 na tygodniu 2 (predykcja na scenie), notatka z wyboru modelu (znajdź błąd).
 */
import { fmtFixed, fmtInt, fmtList } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Env, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { DEGREES, FOLDS, MAX_DEGREE, N, NOISE_SD, TABLES, WEEK2, bestDegrees, degreeTable, fullCurve, rmse, rowOf } from './model';
import { lessonScene, segsOf, stepsPlot } from './scene';

const f2 = (v: number): string => fmtFixed(v, 2), f3 = (v: number): string => fmtFixed(v, 3);
const ms2 = (v: number): string => `${f3(v)} ms²`;
const ROWS = degreeTable();
const AREA = SCENE_AREA.zadania;
const BEST = bestDegrees(ROWS, 'cv');
const LOW = BEST[0], HIGH = MAX_DEGREE;

// ───────────── zadanie 1: wybór stopnia ─────────────

const Z1_START = 6, Z1_MIN_CHECKED = 3;
const chosenOf = (env: Env): number => Math.round(Number(env.params.stopien ?? Z1_START));
const checkedOf = (env: Env): number[] => DEGREES.filter((d) => env.params[`walid${d}`] === true);
const bestAmong = (degrees: readonly number[]): number[] => {
  if (degrees.length === 0) return [];
  const lo = Math.min(...degrees.map((d) => rowOf(d).cv));
  return degrees.filter((d) => rowOf(d).cv === lo);
};
function z1Verdict(env: Env): { ok: boolean; status: string } {
  const chosen = chosenOf(env), checked = checkedOf(env), best = bestAmong(checked), isChecked = checked.includes(chosen);
  const ok = checked.length >= Z1_MIN_CHECKED && isChecked && BEST.includes(chosen) && best.includes(chosen);
  const list = checked.length ? fmtList(checked.map(String)) : 'żadne';
  const leader = best.length ? `stopień ${fmtList(best.map(String))} (${f3(rowOf(best[0]).cv)} ms²)` : 'brak';
  const row = rowOf(chosen);
  let comment: string;
  if (ok) comment = `Zaliczone: stopień ${chosen} ma najmniejszy wynik walidacji ze wszystkich stopni.`;
  else if (!isChecked) comment = `Stopień ${chosen} z suwaka nie jest jeszcze sprawdzony walidacją.`;
  else if (checked.length < Z1_MIN_CHECKED) comment = `Sprawdź walidacją jeszcze ${fmtInt(Z1_MIN_CHECKED - checked.length)} ${Z1_MIN_CHECKED - checked.length === 1 ? 'stopień' : 'stopnie'}.`;
  else if (chosen >= 9) comment = `Stopień ${chosen} najlepiej pasuje do tygodnia 1, ale walidacja daje mu ${f3(row.cv)} ms², a nie najmniej ze sprawdzonych.`;
  else if (best.includes(chosen)) comment = 'To najlepszy ze sprawdzonych, ale nie wiadomo, czy najlepszy w ogóle: sprawdź inne stopnie.';
  else if (row.cv / rowOf(best[0]).cv - 1 < 0.05) comment = `Walidacja prawie remisowa (${f3(row.cv)} wobec ${f3(rowOf(best[0]).cv)}): przy remisie bierz prostszy model.`;
  else comment = `Któryś ze sprawdzonych stopni ma lepszy wynik walidacji niż ${chosen}.`;
  return { ok, status: `Sprawdzone stopnie: ${list}; najlepszy dotąd: ${leader}. ${comment}` };
}

const z1Params = [
  { id: 'stopien', label: 'stopień wielomianu', kind: 'slider' as const, default: Z1_START, min: 1, max: MAX_DEGREE, step: 1, format: (v: number) => fmtInt(v) },
  ...DEGREES.map((d) => ({ id: `walid${d}`, label: `policz walidację: stopień ${d}`, kind: 'toggle' as const, default: false })),
];
const z1Demo: Demo<null> = {
  params: z1Params,
  init: () => null,
  view: (_s, env) => {
    const v = z1Verdict(env), d = chosenOf(env);
    return lessonScene({ area: AREA, split: true, sets: TABLES, week2: v.ok ? 1 : 0, curve: { values: fullCurve(d) },
      plot: stepsPlot(ROWS, { ucz: 1, t2: v.ok ? 1 : 0, cv: 1, cvOnly: checkedOf(env), markers: [d], shown: true }),
      caption: `Niebieskie kulki: tydzień 1. Pomarańczowa krzywa: stopień ${d}. Dolny wykres: dane uczące (niebieska) i wyniki walidacji sprawdzonych stopni (pomarańczowa).${v.ok ? ' Po zaliczeniu: blade kulki i przerywana linia to tydzień 2.' : ''}` });
  },
  readouts: (_s, env) => [{ label: 'dane uczące, stopień z suwaka', text: `${f3(rowOf(chosenOf(env)).train)} ms²`, value: rowOf(chosenOf(env)).train, tag: 'dane' }],
  intro: `Suwak ustawia stopień krzywej. Przełączniki „policz walidację” dopisują wynik walidacji krzyżowej (${fmtInt(FOLDS)} części) danego stopnia do dolnego wykresu. Tydzień 2 jest ukryty do zaliczenia.`,
};

const z1Sample = { stopien: LOW, walid1: true, [`walid${LOW}`]: true, walid3: true, walid10: true } as Record<string, number | boolean>;
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '9.13-z1', title: 'Wybór stopnia do planowania serwerów',
  prompt: `Masz ${fmtInt(N)} sesji z Areny z tygodnia 1. Suwak „stopień wielomianu” ustawia krzywą, a przełącznik „policz walidację: stopień …” dopisuje do dolnego wykresu wynik walidacji krzyżowej tego stopnia (${fmtInt(FOLDS)} części). Wybierz stopień do planowania serwerów na przyszły tydzień: **zostaw suwak na stopniu, który najlepiej przewidzi nowe sesje, i sprawdź walidacją co najmniej ${fmtInt(Z1_MIN_CHECKED)} stopnie, w tym wybrany.** Tydzień 2 jest ukryty, odkryje się po zaliczeniu.`,
  demo: z1Demo,
  check: (_state, env) => z1Verdict(env),
  hints: [
    'Nie patrz na to, jak krzywa pasuje do kulek, ani na niebieską linię. Liczy się wynik walidacji.',
    'Sprawdź walidacją stopnie 1, 2 i 3 oraz jeden wysoki, a potem zostaw suwak na tym, który ma najmniejszy wynik.',
    `Wyniki walidacji w ms²: stopień 1 — ${f3(rowOf(1).cv)}, stopień 2 — ${f3(rowOf(2).cv)}, stopień 3 — ${f3(rowOf(3).cv)}, stopień ${HIGH} — ${f3(rowOf(HIGH).cv)}. Najmniejszy ma stopień ${LOW}.`,
  ],
  explanation: `Wybór robimy po wyniku walidacji, a nie po dopasowaniu do kulek: dane uczące zawsze wolą wyższy stopień (${f3(rowOf(1).train)} dla stopnia 1, ${f3(rowOf(HIGH).train)} dla stopnia ${HIGH}), a walidacja wskazuje stopień ${LOW} (${f3(rowOf(LOW).cv)}). Stopień 3 jest tuż obok (${f3(rowOf(3).cv)}), więc przy remisie bierzemy prostszy. Po zaliczeniu tydzień 2 potwierdza wybór: stopień ${LOW} ma tam ${f3(rowOf(LOW).test)} ms².`,
  samples: { correct: z1Sample, wrong: { stopien: HIGH, walid1: true, walid2: true, walid3: true, walid10: true } },
};

// ───────────── zadanie 2: wynik walidacji z sum części ─────────────

const Z2_DEGREE = 3;
const Z2_SUMS = rowOf(Z2_DEGREE).sums.map((v) => Math.round(v * 1000) / 1000), Z2_TOTAL = Math.round(Z2_SUMS.reduce((a, b) => a + b, 0) * 1000) / 1000, Z2_ANS = Z2_TOTAL / N;
const Z2_PER_PART = Z2_TOTAL / FOLDS, Z2_HUNDRED = Z2_TOTAL / (FOLDS * N);
const z2: NumericTask = {
  kind: 'liczbowe', id: '9.13-z2', title: 'Wynik walidacji z sum części', unit: 'ms²',
  prompt: `Walidacja krzyżowa wielomianu stopnia ${Z2_DEGREE} na ${fmtInt(N)} sesjach, ${fmtInt(FOLDS)} części po ${fmtInt(N / FOLDS)} sesje. Sumy kwadratów odstępów na odłożonych częściach (ms²): ${Z2_SUMS.map(f3).join('; ')}. **Jaki jest wynik walidacji, czyli średni kwadrat odstępu na sesję?** Podaj wynik z trzema miejscami po przecinku.`,
  answer: Z2_ANS, tolerance: 0.01, answerText: `${f3(Z2_ANS)} ms²`,
  mistakes: [
    { value: Z2_HUNDRED, message: 'To suma podzielona przez 100, czyli przez liczbę części razy liczbę sesji. Każda sesja była odłożona raz, więc dzielimy tylko przez liczbę sesji.' },
    { value: Z2_PER_PART, message: 'To średnia suma na część. Pytanie dotyczy kwadratu odstępu na sesję, a w części są po cztery sesje.' },
    { value: Z2_TOTAL, message: 'To sama suma kwadratów odstępów. Brakuje dzielenia przez liczbę sesji.' },
  ],
  hints: [
    'Każda sesja była odłożona dokładnie raz, więc wszystkie odstępy trzeba wziąć pod uwagę.',
    `Zsumuj wszystkie części: ${Z2_SUMS.map(f3).join(' + ')} = ${f3(Z2_TOTAL)}.`,
    `wynik walidacji = suma po częściach / liczba sesji = ${f3(Z2_TOTAL)} / ${fmtInt(N)} = ${f3(Z2_ANS)} ms²`,
  ],
  solution: [
    `suma po częściach = ${Z2_SUMS.map(f3).join(' + ')} = ${f3(Z2_TOTAL)}`,
    `wynik walidacji = suma po częściach / liczba sesji = ${f3(Z2_TOTAL)} / ${fmtInt(N)} = ${f3(Z2_ANS)} ms²`,
  ],
  explanation: `Wynik ${f3(Z2_ANS)} ms² jest o ${f3(Z2_ANS - rowOf(LOW).cv)} większy od wyniku stopnia ${LOW} (${f3(rowOf(LOW).cv)}), więc stopień ${Z2_DEGREE} przegrywa o włos. Przy takim remisie bierze się prostszy model.`,
  samples: { correct: f3(Z2_ANS), wrong: f3(Z2_TOTAL) },
};

// ───────────── zadanie 3: stopień 6 na tygodniu 2 ─────────────

/** Stopień, którego wyniku na tygodniu 2 lekcja nie podaje przy ustawieniach domyślnych (kroki mówią tylko o stopniach 2 i 10). */
export const Z3_DEGREE = 6;
const Z3_ID = '9.13-z3';
const Z3_ROW = rowOf(Z3_DEGREE), Z3_COEF = Z3_DEGREE + 1;
/** Kotwica bez danych: szum × (1 + współczynniki / liczba sesji). */
export const Z3_RULE = NOISE_SD * NOISE_SD * (1 + Z3_COEF / N);
const z3Demo: Demo<null> = {
  params: [],
  init: () => null,
  view: (_s, env) => {
    const answered = env.answers[Z3_ID] !== undefined, cur = fullCurve(Z3_DEGREE);
    return lessonScene({ area: AREA, split: false, sets: TABLES, week2: answered ? 1 : 0, curve: { values: cur }, segs: answered ? segsOf(cur, WEEK2) : null, plot: null,
      caption: `Niebieskie kulki: tydzień 1. Pomarańczowa krzywa: wielomian stopnia ${Z3_DEGREE} dopasowany do tygodnia 1.${answered ? ' Blade kulki: tydzień 2; blade pomarańczowe odcinki: ich odstępy od krzywej.' : ''}` });
  },
  readouts: () => [{ label: `dane uczące, stopień ${Z3_DEGREE}`, text: ms2(Z3_ROW.train), value: Z3_ROW.train, tag: 'dane' }],
  intro: `Krzywa stopnia ${Z3_DEGREE} z tygodnia 1. Oceń, jak poradzi sobie z sesjami, których nie widziała.`,
};
const z3: PredictTask = {
  kind: 'predykcja', id: Z3_ID, title: `Stopień ${Z3_DEGREE} na przyszłych sesjach`, demo: z3Demo,
  prompt: `Krzywa stopnia ${Z3_DEGREE} ma na danych uczących (${fmtInt(N)} sesji) średni kwadrat odstępu ${ms2(Z3_ROW.train)}. Szum czasu klatki ma odchylenie ${fmtInt(NOISE_SD)} ms. Pojawiają się nowe sesje przy tych samych liczbach awatarów, z nowym szumem. **Jaki średni kwadrat odstępu da ta krzywa na nowych sesjach?** Wpisz liczbę od 0 do 5.`,
  input: { type: 'number', min: 0, max: 5, step: 0.01, unit: 'ms²', format: (v) => `${f2(v)} ms²` },
  hints: [
    'Szum nowych sesji jest inny niż szum sesji, do których dopasowano krzywą.',
    'Odstęp na nowej sesji ma dwie części: szum tej sesji, którego żadna krzywa nie przewidzi, i błąd samej krzywej, która goniła szum tygodnia 1.',
    `Odstęp na nowej sesji to szum tej sesji (${fmtInt(NOISE_SD * NOISE_SD)} ms²) plus błąd krzywej. Krzywa ma ${fmtInt(Z3_COEF)} współczynników na ${fmtInt(N)} sesji, więc średnio wychodzi ok. ${fmtInt(NOISE_SD * NOISE_SD)} × (1 + ${fmtInt(Z3_COEF)} / ${fmtInt(N)}) = ${f2(Z3_RULE)} ms².`,
  ],
  explanation: `Wynik na nowych danych jest gorszy niż na danych uczących, bo część dopasowania to był szum, którego nowe sesje nie powtarzają. Krzywa z ${fmtInt(Z3_COEF)} współczynnikami na ${fmtInt(N)} sesjach daje na nowych sesjach średnio szum × (1 + ${fmtInt(Z3_COEF)} / ${fmtInt(N)}).`,
  reveal: (answer) => {
    const g = Number(answer), d = Math.abs(g - Z3_ROW.test), nearTrain = Math.abs(g - Z3_ROW.train) <= 0.3;
    const verdict = d <= 0.2 ? 'trafione' : d <= 0.5 && !nearTrain ? 'blisko' : 'daleko';
    const truth = `Stopień ${Z3_DEGREE} dał na nowych sesjach ${ms2(Z3_ROW.test)} (typowy odstęp ${f2(rmse(Z3_ROW.test))} ms), a na danych uczących ${ms2(Z3_ROW.train)}. Rachunek „szum × (1 + ${fmtInt(Z3_COEF)} / ${fmtInt(N)})” daje ${f2(Z3_RULE)} ms².`;
    const comment = verdict === 'trafione' ? `Dobrze. Szum nowych sesji jest inny, więc krzywa pasująca do starego szumu myli się bardziej, niż pokazywało dopasowanie (${f3(Z3_ROW.train)}).`
      : nearTrain ? `To wynik na danych uczących. Kusi, bo model jest ten sam. Ale szum nowych sesji jest inny: krzywa, która goniła szum tygodnia 1, myli się teraz podwójnie, bo ten szum znika, a nowy też wnosi swoje odstępy.`
        : verdict === 'blisko' ? 'Kierunek dobry: na nowych sesjach wynik jest gorszy niż na uczących. Rachunek wyszedł trochę inaczej.'
          : g < Z3_ROW.train ? `Za mało. Na nowych sesjach wynik jest gorszy niż na danych uczących (${f3(Z3_ROW.train)}), a nie lepszy: sam szum nowej sesji daje już ok. ${fmtInt(NOISE_SD * NOISE_SD)} ms².`
            : 'Wynik na nowych sesjach jest gorszy niż na danych uczących, ale nie o tyle: do szumu nowej sesji dochodzi tylko błąd krzywej.';
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: Math.round(Z3_ROW.test * 10) / 10, wrong: Math.round(Z3_ROW.train * 10) / 10 },
};

// ───────────── zadanie 4: znajdź błąd w notatce ─────────────

const lo = rowOf(LOW), hi = rowOf(HIGH);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.13-z4', title: 'Notatka z wyboru modelu',
  prompt: 'Wskaż błędne zdania notatki. Może ich być więcej niż jedno.',
  context: `Notatka z wyboru modelu czasu klatki w Arenie. Dane: dwie tablice po ${fmtInt(N)} sesji (tydzień 1 do dopasowania, tydzień 2 nowy).`,
  segments: [
    { id: 's1', text: `Wielomian stopnia ${HIGH} ma najmniejszy średni kwadrat odstępu (${f3(hi.train)}) i najwyższe R² (${f3(hi.r2Train)}), więc go wybieram.`, isError: true,
      why: 'To wyniki na danych uczących, a te zawsze wolą wyższy stopień. Mówią o dopasowaniu do przeszłości, nie o przewidywaniu nowych sesji.' },
    { id: 's2', text: `Stopień wybrałem walidacją krzyżową z ${fmtInt(FOLDS)} częściami; najlepszy był stopień ${LOW}.`, isError: false,
      why: 'Dobrze: wybór według wyniku walidacji sprawdza przewidywanie na sesjach, których model w danej części nie widział.' },
    { id: 's3', text: `Wynik walidacji dla wybranego stopnia, ${f3(lo.cv)}, podaję jako dokładność modelu na przyszły tydzień.`, isError: true,
      why: 'Stopień wybraliśmy właśnie dlatego, że miał najmniejszy wynik, więc ta liczba jest z zasady zbyt optymistyczna. Dokładność sprawdza się na danych, które nie brały udziału ani w dopasowaniu, ani w wyborze.' },
    { id: 's4', text: 'Sesje stałych graczy dzieliłem na części po graczach, nie po sesjach.', isError: false,
      why: 'Dobrze: dzielimy według tego, co będzie nowe. Przy podziale po sesjach sesje jednego gracza trafiłyby i do uczenia, i do sprawdzianu.' },
    { id: 's5', text: `Na ${fmtInt(N)} sesjach wielomian stopnia ${N - 1} przechodzi przez wszystkie punkty, więc jest idealny.`, isError: true,
      why: 'Zerowy odstęp na danych uczących to skrajne przeuczenie: krzywa odtwarza cały szum i na nowych sesjach zawiedzie.' },
  ],
  correctReasoning: `Stopień ${HIGH} wygląda najlepiej tylko na danych uczących (${f3(hi.train)} ms², R² ${f3(hi.r2Train)}). Stopień wybieramy walidacją krzyżową (tu stopień ${LOW}, wynik ${f3(lo.cv)} ms²), a dzielimy według tego, co będzie nowe, na przykład po graczach. Dokładność podajemy na danych, które nie uczestniczyły w wyborze (tydzień 2: ${f3(lo.test)} ms², typowy odstęp ${f2(rmse(lo.test))} ms). Krzywa przechodząca przez wszystkie punkty nie jest idealna, tylko skrajnie przeuczona.`,
  hints: [
    'Dla każdej liczby w notatce zapytaj, na jakich danych ją policzono.',
    'Zapytaj, czy dane użyte do sprawdzenia brały udział w wyborze modelu.',
    'Błędne są trzy zdania: o najlepszym wyniku na danych uczących, o wyniku walidacji podanym jako dokładność oraz o krzywej przechodzącej przez wszystkie punkty.',
  ],
  explanation: 'Dwa zdania mylą dopasowanie z przewidywaniem (wyniki na danych uczących i zerowy odstęp), a jedno traktuje wynik użyty do wyboru jak niezależny sprawdzian.',
  samples: { correct: ['s1', 's3', 's5'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
