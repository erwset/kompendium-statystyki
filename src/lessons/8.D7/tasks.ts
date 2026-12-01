/**
 * Lekcja 8.D7 — zadania: trzy stałe (fabryki szablonu karty): (1) policz Q ręcznie, (2) znajdź błąd w notatce,
 * (3) złam założenie: stała kolejność buildów i uczenie się. Liczby z danych zadań liczone z tych samych stałych i funkcji.
 */
import { fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { SANDBOX_WORLDS } from './sandbox';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import { cochranQ } from '../../stats/htest';
import { testers } from './scene';
import { ALPHA, BUILDS, K, LEARN_BASE, LEARN_EXPECTED, LEARN_N, LEARN_THRESHOLD, LEARN_VALUES, LEARN_WORLDS, exactQ, learnRates, qParts } from './model';

export const TASK_ORDER = ['8.D7-z1', '8.D7-z2', '8.D7-z3'];
const STREAM_LEARN = 9;
const build = (j: number): string => `build ${BUILDS[j]}`;
const buildList = fmtList(BUILDS.map((_, j) => build(j)));

// ───────────────────────────── stałe 1: policz Q ręcznie ─────────────────────────────

const Z1: number[][] = [[1, 1, 0], [1, 0, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]];
const z1 = cochranQ(Z1);
const z1q = qParts(Z1);
const z1Exact = exactQ(Z1);
const z1NoFactor = z1q.spread / z1q.denominator;
const z1RowsPlain = (z1q.spread * (K - 1)) / (K * z1q.N - z1q.N);
const rowText = (r: number[]): string => `(${r.map((v) => fmtInt(v)).join(', ')})`;
const sq = (xs: number[]): string => xs.map((x) => fmtInt(x * x)).join(' + ');

const byHand = byHandTask({
  id: '8.D7-z1',
  title: 'Policz Q ręcznie',
  prompt: `${testers(Z1.length)} przechodzi wejście do Tunelu na ${fmtInt(K)} buildach: ${buildList}. Zapis przycięcia (1 = tak, 0 = nie) dla kolejnych testerów: ${Z1.map(rowText).join(', ')}. Ile wynosi Q Cochrana?`,
  result: z1,
  digits: 1,
  tolerance: 0.05,
  solution: [
    `Sumy kolumn: ${z1q.C.map((x) => fmtInt(x)).join(', ')}. Sumy wierszy: ${z1q.R.map((x) => fmtInt(x)).join(', ')}. Wszystkie przycięcia: ${z1q.C.map((x) => fmtInt(x)).join(' + ')} = ${fmtInt(z1q.N)}.`,
    `Suma kwadratów sum kolumn: ${sq(z1q.C)} = ${fmtInt(z1q.sumC2)}. Wszystkie przycięcia do kwadratu: ${fmtInt(z1q.N)} × ${fmtInt(z1q.N)} = ${fmtInt(z1q.N * z1q.N)}. Suma kwadratów sum wierszy: ${sq(z1q.R)} = ${fmtInt(z1q.sumR2)}.`,
    `Rozrzut sum kolumn: ${fmtInt(K)} × ${fmtInt(z1q.sumC2)} − ${fmtInt(z1q.N * z1q.N)} = ${fmtInt(z1q.spread)}. Licznik: ${fmtInt(K - 1)} × ${fmtInt(z1q.spread)} = ${fmtInt(z1q.numerator)}.`,
    `Mianownik: ${fmtInt(K)} × ${fmtInt(z1q.N)} − ${fmtInt(z1q.sumR2)} = ${fmtInt(z1q.denominator)}. Q = ${fmtInt(z1q.numerator)} / ${fmtInt(z1q.denominator)} = ${fmtFixed(z1q.Q, 1)}.`,
  ],
  mistakes: [
    { value: z1NoFactor, message: 'W liczniku brakuje czynnika (liczba buildów − 1): licznik to ten czynnik razy rozrzut sum kolumn.' },
    { value: z1RowsPlain, message: 'W mianowniku odejmujesz sumę przycięć w wierszach, a trzeba sumę ich kwadratów.' },
  ],
  hints: [
    'Zacznij od sum: ile przycięć jest w każdej kolumnie i w każdym wierszu, i ile razem?',
    `Suma kwadratów sum kolumn wynosi ${fmtInt(z1q.sumC2)}, wszystkie przycięcia do kwadratu ${fmtInt(z1q.N * z1q.N)}, suma kwadratów sum wierszy ${fmtInt(z1q.sumR2)}.`,
    `Q = ${fmtInt(K - 1)} × (${fmtInt(K)} × ${fmtInt(z1q.sumC2)} − ${fmtInt(z1q.N * z1q.N)}) / (${fmtInt(K)} × ${fmtInt(z1q.N)} − ${fmtInt(z1q.sumR2)}) = ${fmtInt(z1q.numerator)} / ${fmtInt(z1q.denominator)} = ${fmtFixed(z1q.Q, 1)}`,
  ],
  explanation: `Chi-kwadrat daje p = ${fmtFixed(z1.pValue, 3)}, tuż przy progu ${fmtFixed(ALPHA, 2)}. Dokładnie, z ${fmtInt(z1Exact.total)} ułożeń przycięć wewnątrz testerów, Q co najmniej tak duże ma ${fmtInt(z1Exact.extreme)} z nich, więc p = ${fmtInt(z1Exact.extreme)} / ${fmtInt(z1Exact.total)} = ${fmtFixed(z1Exact.p, 3)}, nad progiem. Przy kilku zmiennych testerach ufaj rachunkowi dokładnemu. Tester ${rowText([0, 0, 0])} niczego nie zmienia: dołóż go albo usuń, a Q zostaje ${fmtFixed(z1q.Q, 1)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E = { n: 30, versions: 4, fixed: 11, p: 0.01 };

const findError = findErrorTask({
  id: '8.D7-z2',
  context: 'Notatka analityka po teście czterech wersji samouczka.',
  segments: [
    { text: `${fmtInt(E.n)} testerów, każdy ukończył zadanie (tak/nie) w ${fmtInt(E.versions)} wersjach samouczka; kolejność wersji losowana.`, isError: false, why: 'Dobrze: ci sami testerzy w każdej wersji, kolejność losowana, więc Q Cochrana pasuje do tych danych.' },
    { text: `Q Cochrana: p = ${fmtFixed(E.p, 2)}, więc wersja C jest najlepsza.`, isError: true, why: 'Q mówi tylko, że któraś wersja różni się od pozostałych. Która, pokażą dopiero porównania par z poprawką na liczbę porównań.' },
    { text: `Odrzuciłem ${fmtInt(E.fixed)} testerów, którzy ukończyli wszystkie ${fmtInt(E.versions)} wersje, bo zaniżają różnice.`, isError: true, why: 'Tester ze stałą odpowiedzią nic nie zaniża: jego usunięcie nie zmienia Q. Zmienia za to raportowane odsetki, które przestają opisywać wszystkich testerów.' },
    { text: 'Obok p podaję odsetki ukończenia w każdej wersji.', isError: false, why: 'Dobrze: p mówi, że różnica jest, a odsetki mówią, jak duża.' },
  ],
  correctReasoning: 'Q Cochrana odpowiada na pytanie „czy któraś wersja się różni”. Wskazanie wersji wymaga porównań par z poprawką, a testerów ze stałą odpowiedzią zostawiamy w danych: nie zmieniają Q, a bez nich odsetki opisywałyby tylko część testerów.',
  hints: [
    'Dwa zdania wyciągają z wyniku więcej, niż ten test mówi. Przy każdym zapytaj: na jakie pytanie odpowiada Q Cochrana?',
    'Zastanów się, co wnosi do licznika i mianownika Q tester, który w każdej wersji odpowiada tak samo.',
    'Zdanie o wersji C wymaga porównań par z poprawką. Zdanie o odrzuceniu testerów traktuje stałych jak szum, a oni nie zmieniają Q.',
  ],
  explanation: 'Q Cochrana mówi „któraś wersja się różni”, a nie „która”, i nie potrzebuje wyrzucania testerów ze stałą odpowiedzią: oni sami nie wpływają na wynik.',
});

// ───────────────────────────── stałe 3: złam założenie (stała kolejność) ─────────────────────────────

const learnAt = LEARN_VALUES.indexOf(LEARN_EXPECTED);
const breakAssumption = breakAssumptionTask({
  id: '8.D7-z3',
  title: 'Złam założenie: stała kolejność buildów',
  prompt: `Buildy bez żadnego efektu, ${testers(LEARN_N)}, wszyscy grają w tej samej kolejności: ${buildList}. Suwak „uczenie się na rundę” obniża szansę przycięcia o tyle punktów procentowych w każdej kolejnej rundzie. Znajdź najmniejsze uczenie się, przy którym Q alarmuje w ponad ${fmtPct(LEARN_THRESHOLD)} światów.`,
  param: { id: 'uczenie', label: 'uczenie się na rundę (punkty procentowe)', values: LEARN_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => learnRates(env.rng(STREAM_LEARN), false),
  threshold: LEARN_THRESHOLD,
  pick: 'smallest',
  expected: LEARN_EXPECTED,
  worlds: LEARN_WORLDS,
  rateName: 'alarmy Q',
  hints: [
    `Przy braku uczenia się alarmów jest tyle, ile obiecuje próg ${fmtPct(ALPHA)}. Zwiększaj uczenie się i patrz, kiedy słupek przekroczy kreskę.`,
    'Uczenie się wygląda dokładnie jak „każdy kolejny build jest lepszy”, więc Q to wykrywa. Szukasz pierwszego ustawienia nad kreską, nie największego.',
    `Przy ${fmtInt(LEARN_VALUES[learnAt - 1])} punktach odsetek alarmów jest jeszcze pod kreską ${fmtPct(LEARN_THRESHOLD)}, przy ${fmtInt(LEARN_VALUES[learnAt])} już nad nią.`,
  ],
  explanation: `Uczenie się trasy działa jak „każdy kolejny build jest lepszy”, więc Q uczciwie je wykrywa, choć buildy są identyczne: już przy ${fmtInt(LEARN_EXPECTED)} punktach alarmuje w ponad ${fmtPct(LEARN_THRESHOLD)} światów (przy braku uczenia się w ok. ${fmtPct(ALPHA)}). Przy losowej kolejności buildów u każdego testera odsetek wraca w okolice ${fmtPct(ALPHA)} (sprawdź w piaskownicy: ustaw liczbę testerów ${fmtInt(LEARN_N)}, odsetek przycięć ${fmtPct(LEARN_BASE)} we wszystkich buildach i „uczenie się na rundę” na ${fmtInt(LEARN_EXPECTED)}, puść „${fmtInt(SANDBOX_WORLDS)} światów” przy wyłączonym, a potem przy włączonym przełączniku „losowa kolejność buildów”): losowanie rozkłada uczenie się po równo na wszystkie buildy.`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
