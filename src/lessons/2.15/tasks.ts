/**
 * Lekcja 2.15 — cztery zadania ze specyfikacji:
 *   1 liczbowe (kolizje 32-bitowych ziaren), 2 predykcja na scenie (skrzynie, gra otwiera losowo),
 *   3 liczbowe (losowa chwila), 4 dobierz metodę (który paradoks).
 * Klucze liczone z tych samych stałych co lekcja (model.ts).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, Task } from '../../engine/types';
import {
  B_TASK_HIT,
  B_TASK_NEAR,
  B_TASK_ROUNDS,
  BOXES,
  DAILY_SESSIONS,
  SEED_BITS,
  STREAM_TASK,
  Z1_ANSWER,
  Z1_PAIRS,
  Z3,
  Z3_ANSWER,
  Z3_MEAN,
  Z3_SQUARES,
  Z3_TOTAL,
  Z4,
  Z4_ASSET_PAIRS,
  drawRounds,
  share,
  stayTheory,
  switchTheory,
  tallyRounds,
  valuesOf,
  type RoundTally,
} from './model';
import { F_TASK, barsParts, compose, frac, pctOr, rund } from './scene';

const SEED_N = valuesOf(SEED_BITS);
const f2 = (x: number): string => fmtFixed(x, 2);

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_SESSIONS_ONLY = DAILY_SESSIONS / SEED_N;
const Z1_DOUBLE = (2 * Z1_PAIRS) / SEED_N;
const Z1_AT_LEAST = -Math.expm1(-Z1_ANSWER);

const task1: Task = {
  kind: 'liczbowe',
  id: '2.15-z1',
  title: 'Kolizje ziaren w ciągu dnia',
  prompt: `Serwer nadaje sesjom ${fmtInt(SEED_BITS)}-bitowe ziarna losowo (${fmtInt(SEED_N)} wartości), dziennie ${fmtInt(DAILY_SESSIONS)} sesji. **Ile par sesji z tym samym ziarnem spodziewasz się w ciągu dnia?** Podaj liczbę z dwoma miejscami po przecinku.`,
  answer: Z1_ANSWER,
  tolerance: 0.02,
  answerText: `${f2(Z1_ANSWER)} pary (szansa co najmniej jednej kolizji ok. ${fmtPct(Z1_AT_LEAST)})`,
  mistakes: [
    { value: Z1_SESSIONS_ONLY, tolerance: 0.001, message: 'To liczba sesji podzielona przez liczbę wartości — tak liczy się szansę dla jednej sesji. Kolizję tworzy para sesji.' },
    { value: Z1_DOUBLE, tolerance: 0.03, message: 'Każda para jest tu policzona dwa razy: (A, B) i (B, A) to ta sama para.' },
    { value: Z1_AT_LEAST, tolerance: 0.02, message: 'To szansa, że zdarzy się co najmniej jedna kolizja. Pytanie dotyczy oczekiwanej liczby par z tym samym ziarnem.' },
  ],
  hints: [
    'Policz pary sesji, a nie sesje: kolizję tworzą zawsze dwie sesje.',
    `Pary = n × (n − 1) / 2 = ${fmtInt(Z1_PAIRS)}. Każda para dostaje to samo ziarno z szansą 1 / ${fmtInt(SEED_N)}.`,
    `Oczekiwana liczba kolizji = pary / liczba wartości = ${fmtInt(Z1_PAIRS)} / ${fmtInt(SEED_N)} = ${f2(Z1_ANSWER)}. Szansa co najmniej jednej: 1 − e do potęgi (−${f2(Z1_ANSWER)}) ≈ ${fmtPct(Z1_AT_LEAST)} (e ≈ ${fmtFixed(Math.E, 3)}).`,
  ],
  solution: [
    `pary = liczba sesji × (liczba sesji − 1) / 2 = ${fmtInt(DAILY_SESSIONS)} × ${fmtInt(DAILY_SESSIONS - 1)} / 2 = ${fmtInt(Z1_PAIRS)}`,
    `oczekiwana liczba kolizji = pary / liczba wartości = ${fmtInt(Z1_PAIRS)} / ${fmtInt(SEED_N)} = ${f2(Z1_ANSWER)}`,
    `szansa co najmniej jednej kolizji ≈ 1 − e do potęgi (−${f2(Z1_ANSWER)}) ≈ ${fmtPct(Z1_AT_LEAST)} (e ≈ ${fmtFixed(Math.E, 3)})`,
  ],
  explanation: `Ponad jedna kolizja dziennie to norma przy ${fmtInt(SEED_BITS)}-bitowym ziarnie i ${fmtInt(DAILY_SESSIONS)} sesjach, a nie objaw zepsutego generatora. Rozwiązanie: dłuższe ziarno albo ziarna nadawane tak, żeby się nie powtarzały.`,
  samples: { correct: f2(Z1_ANSWER), wrong: fmtFixed(Z1_SESSIONS_ONLY, 7) },
};

// ───────────────────────────── zadanie 2 ─────────────────────────────

interface Z2State {
  tally: RoundTally;
}

const z2Demo: Demo<Z2State> = {
  params: [],
  intro: `${rund(B_TASK_ROUNDS)}, ${fmtInt(BOXES)} skrzynie, gra otwiera skrzynię losowo; rundy z odkrytą nagrodą są unieważnione.`,
  init: (env) => ({ tally: tallyRounds(drawRounds(B_TASK_ROUNDS, BOXES, env.rng(STREAM_TASK + 1)), true) }),
  view(s) {
    const t = s.tally;
    return compose(
      F_TASK,
      barsParts(
        F_TASK,
        {
          t,
          k: BOXES,
          random: true,
          region: { top: F_TASK.h / 2, bottom: -F_TASK.h / 2 },
          capacity: Math.max(t.stay, t.sw, 1) * 1.05,
          title: `gra otwiera losowo: ważnych ${fmtInt(t.valid)}, unieważnionych ${fmtInt(t.invalid)}`,
          caption: 'Tylko ważne rundy. Dół kolumny pomarańczowy: wygrane, góra niebieska: przegrane. Przerywana kreska: rachunek.',
        },
        { stay: stayTheory(BOXES, true), sw: switchTheory(BOXES, true) },
      ),
    );
  },
  readouts(s): Readout[] {
    const t = s.tally;
    return [
      { label: 'zmieniający w ważnych rundach', text: pctOr(share(t.swWin, t.sw)), value: share(t.swWin, t.sw), tag: 'zmienia-wygrana', strong: true },
      { label: 'rundy unieważnione', text: fmtInt(t.invalid), value: t.invalid },
    ];
  },
  formulas(s): LiveFormula[] {
    const t = s.tally;
    return [
      {
        result: { label: 'wygrane zmieniających w ważnych rundach', value: share(t.swWin, t.sw), text: pctOr(share(t.swWin, t.sw)), tag: 'zmienia-wygrana' },
        expr: [{ label: 'wygrane rundy zmieniających', value: t.swWin, text: fmtInt(t.swWin) }, '/', { label: 'ważne rundy zmieniających', value: t.sw, text: fmtInt(t.sw) }],
        note: `Rachunek: gałąź „trafny wybór” daje ${frac(1, BOXES)}, gałąź „chybiony i gra odkryła pustą” — ${frac(BOXES - 1, BOXES)} × ${frac(1, BOXES - 1)} = ${frac(1, BOXES)}. Obie równe, więc w ważnych rundach zmiana wygrywa w połowie.`,
      },
    ];
  },
};

const task2: Task = {
  kind: 'predykcja',
  id: '2.15-z2',
  title: 'Gra otwiera losowo',
  prompt: `Minigra ze skrzyniami, ${fmtInt(BOXES)} skrzynie, ale gra **nie wie**, gdzie jest nagroda: otwiera losowo jedną z dwóch pozostałych skrzyń. Rundy, w których odkryła nagrodę, są unieważnione. Rozegrano ${rund(B_TASK_ROUNDS)}. **Jaki odsetek wygranych mają zmieniający w ważnych rundach?**`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: '%', format: (v) => `${fmtFixed(v, 1)}%` },
  hints: [
    'Narysuj drzewo: pierwszy wybór (trafny albo chybiony), potem to, co otwiera gra.',
    `Gałąź „trafny wybór i pusta skrzynia” ma szansę ${frac(1, BOXES)}. Gałąź „chybiony wybór i pusta skrzynia” — ${frac(BOXES - 1, BOXES)} × ${frac(1, BOXES - 1)}.`,
    `Obie gałęzie ważnych rund mają po ${frac(1, BOXES)}. Zmiana wygrywa tylko w drugiej, więc w ważnych rundach: (${frac(1, BOXES)}) / (${frac(1, BOXES)} + ${frac(1, BOXES)}) = ${frac(1, 2)}, czyli ok. ${fmtPct(0.5)}.`,
  ],
  explanation: 'Gra losowa nie przekazuje wiedzy o nagrodzie. Wśród ważnych rund gałąź „trafny wybór” i gałąź „chybiony, ale gra odkryła pustą” są równie częste, więc zmiana nie daje przewagi.',
  demo: z2Demo,
  reveal(answer, state) {
    const t = (state as Z2State).tally;
    const truth = share(t.swWin, t.sw) * 100;
    const g = Number(answer);
    const miss = Math.abs(g - truth);
    const theory = switchTheory(BOXES, true) * 100;
    // typ zgodny z rachunkiem jest trafiony także wtedy, gdy los wypadł dalej od połowy
    const verdict = miss <= B_TASK_HIT || Math.abs(g - theory) <= 1 ? 'trafione' : miss <= B_TASK_NEAR ? 'blisko' : 'daleko';
    const knows = switchTheory(BOXES, false) * 100;
    const comment =
      verdict === 'trafione'
        ? `Tak: rachunek daje połowę, a ${rund(t.sw)} zmieniających w ważnych rundach dało ${pctOr(truth / 100)} — różnica to rozrzut losowania.`
        : Math.abs(g - knows) <= B_TASK_HIT
          ? `${fmtPct(knows / 100, 1)} to wynik gry, która wie. Tu gra otwiera losowo: przy chybionym wyborze nie wskazuje nagrody, tylko czasem ją odkrywa (te rundy znikają).`
          : `W ważnych rundach zmieniający wygrali ${pctOr(truth / 100)}. Rozpisz drzewo z podpowiedzi: obie gałęzie ważnych rund są równe.`;
    // prawda to rachunek (1/2), a odsetek z rund to tylko wynik jednej symulacji
    return { truthText: `${frac(1, 2)} (w symulacji ${pctOr(truth / 100)})`, verdict, comment };
  },
  samples: { correct: 50, wrong: Number((switchTheory(BOXES, false) * 100).toFixed(1)) },
};

// ───────────────────────────── zadanie 3 ─────────────────────────────

const Z3_LONG_SHARE = (Z3.long * Z3.longCount) / Z3_TOTAL;
const Z3_TWO = (Z3.short + Z3.long) / 2;

const task3: Task = {
  kind: 'liczbowe',
  id: '2.15-z3',
  title: 'Ankieta w losowej chwili',
  prompt: `${fmtInt(Z3.shortCount + Z3.longCount)} sesji jedna po drugiej: ${fmtInt(Z3.shortCount)} po ${fmtInt(Z3.short)} min i ${fmtInt(Z3.longCount)} po ${fmtInt(Z3.long)} min. Ankieta wyświetla się w losowej chwili i zapisuje pełną długość sesji, w której się wyświetliła. **Jaka będzie średnia zapisana długość?**`,
  answer: Z3_ANSWER,
  tolerance: 0.5,
  unit: 'min',
  answerText: `${fmtInt(Z3_ANSWER)} min`,
  mistakes: [
    { value: Z3_MEAN, tolerance: 0.4, message: 'To zwykła średnia z logów: każda sesja liczona raz. Ankieta liczy sesję tyle razy, ile czasu zajmuje.' },
    { value: Z3_TWO, tolerance: 0.4, message: 'To średnia z dwóch długości, bez względu na to, ile jest sesji każdego rodzaju i ile czasu zajmują.' },
    { value: Z3.long, tolerance: 0.4, message: 'Ankieta nie trafia zawsze w długą sesję: krótkie też zajmują część osi czasu.' },
  ],
  hints: [
    'Sesja ma szansę trafienia równą swojej części czasu: policz, ile minut zajmują razem długie, a ile krótkie.',
    `Długie: ${fmtInt(Z3.long * Z3.longCount)} / ${fmtInt(Z3_TOTAL)} = ${fmtFixed(Z3_LONG_SHARE, 1)} czasu, krótkie: ${fmtFixed(1 - Z3_LONG_SHARE, 1)}.`,
    `${fmtFixed(Z3_LONG_SHARE, 1)} × ${fmtInt(Z3.long)} + ${fmtFixed(1 - Z3_LONG_SHARE, 1)} × ${fmtInt(Z3.short)} = ${fmtInt(Z3_ANSWER)} min. To samo daje suma kwadratów / suma długości: ${fmtInt(Z3_SQUARES)} / ${fmtInt(Z3_TOTAL)} = ${fmtInt(Z3_ANSWER)}.`,
  ],
  solution: [
    `suma długości = ${fmtInt(Z3.shortCount)} × ${fmtInt(Z3.short)} + ${fmtInt(Z3.longCount)} × ${fmtInt(Z3.long)} = ${fmtInt(Z3_TOTAL)} min`,
    `suma kwadratów = ${fmtInt(Z3.shortCount)} × ${fmtInt(Z3.short * Z3.short)} + ${fmtInt(Z3.longCount)} × ${fmtInt(Z3.long * Z3.long)} = ${fmtInt(Z3_SQUARES)}`,
    `średnia z losowej chwili = suma kwadratów / suma długości = ${fmtInt(Z3_SQUARES)} / ${fmtInt(Z3_TOTAL)} = ${fmtInt(Z3_ANSWER)} min (zwykła średnia: ${fmtFixed(Z3_MEAN, 1)} min)`,
  ],
  explanation: `Losowa chwila częściej trafia w długą sesję, bo długie sesje zajmują ${fmtPct(Z3_LONG_SHARE)} osi czasu, choć jest ich tylko ${fmtInt(Z3.longCount)} z ${fmtInt(Z3.shortCount + Z3.longCount)}. Obie średnie są poprawne, odpowiadają na różne pytania.`,
  samples: { correct: fmtInt(Z3_ANSWER), wrong: fmtFixed(Z3_MEAN, 1) },
};

// ───────────────────────────── zadanie 4 ─────────────────────────────

const task4: Task = {
  kind: 'dobierz-metode',
  id: '2.15-z4',
  title: 'Który paradoks?',
  prompt: 'Do każdego „dziwnego” wyniku dobierz wyjaśnienie. Jeden wynik naprawdę świadczy o błędzie.',
  options: [
    { id: 'kolizja', label: 'kolizja (paradoks urodzin)' },
    { id: 'odslona', label: 'mechanizm odsłony (Monty Hall)' },
    { id: 'chwila', label: 'losowa chwila (paradoks inspekcji)' },
    { id: 'filtr', label: 'filtr „lub” (paradoks Berksona)' },
    { id: 'blad', label: 'to naprawdę błąd' },
  ],
  scenarios: [
    {
      id: 's1',
      text: `Nazwy ${fmtInt(Z4.assets)} zasobów skracamy do ${fmtInt(SEED_BITS)}-bitowego skrótu. Build zgłasza konflikt nazw.`,
      correct: 'kolizja',
      why: `Par zasobów jest ${fmtInt(Z4.assets)} × ${fmtInt(Z4.assets - 1)} / 2, więc oczekiwana liczba kolizji to ok. ${fmtFixed(Z4_ASSET_PAIRS, 1)}. Konflikt jest spodziewany.`,
    },
    {
      id: 's2',
      text: `Sonda „gdzie jesteś” wysyłana w losowej chwili: ${fmtPct(Z4.arenaTime)} odpowiedzi pochodzi z Areny, choć wizyty w Arenie to ${fmtPct(Z4.arenaVisits)} wszystkich wizyt.`,
      correct: 'chwila',
      why: 'Losowa chwila waży wizyty długością: wizyty w Arenie są długie, więc zajmują większą część czasu niż część wizyt.',
    },
    {
      id: 's3',
      text: 'Testerzy zgłaszają strefę, gdy jest brzydka lub wolna. Wśród zgłoszonych stref ładne są wolniejsze.',
      correct: 'filtr',
      why: 'Ładna strefa trafia do zgłoszeń tylko wtedy, gdy jest wolna. Filtr „lub” tworzy ujemną zależność między wyglądem a szybkością.',
    },
    {
      id: 's4',
      text: 'Po pierwszym wyborze gra podpowiada, która z dwóch pozostałych ścieżek jest ślepa. Gracze, którzy zmieniają ścieżkę, częściej dochodzą do celu.',
      correct: 'odslona',
      why: 'Podpowiedź pochodzi od gry, która wie, gdzie jest cel: przy chybionym pierwszym wyborze musi wskazać jedyną ślepą ścieżkę, więc zmiana prowadzi do celu.',
    },
    {
      id: 's5',
      text: `Sesje trwające o ${fmtInt(Z4.eveningHour)}:00 mają średnio ${fmtInt(Z4.eveningMean)} min, a wszystkie sesje dnia — ${fmtInt(Z4.dayMean)} min.`,
      correct: 'chwila',
      why: 'Sesje trwające w danej chwili to sesje złapane przez tę chwilę: długie mają większą szansę, że akurat trwają.',
    },
    {
      id: 's6',
      text: 'Ziarna nadajemy z licznika sesji (kolejne liczby), a w ciągu dnia dwie sesje dostały to samo ziarno.',
      correct: 'blad',
      why: 'Licznik nie powtarza wartości, więc przypadkowa kolizja jest niemożliwa. Powtórzenie oznacza błąd, np. restart licznika albo dwa serwery z tym samym licznikiem.',
    },
  ],
  hints: [
    'Przy każdym wyniku zapytaj: czy liczymy pary? Kto wybrał pokazaną informację? Czy szansa trafienia do danych zależy od długości? Czy dane przeszły przez filtr „to albo tamto”?',
    'Skrót nazw to pary zasobów (kolizja). Strefy zgłaszane, gdy „brzydka lub wolna”, to filtr „lub”. Zostały cztery scenariusze.',
    'Sonda w losowej chwili i sesje trwające o jednej godzinie to losowa chwila. Podpowiedź gry, która wie, gdzie jest cel, to mechanizm odsłony. Licznik nie może się powtórzyć bez usterki — to naprawdę błąd.',
  ],
  explanation: 'Wszystkie wyniki poza powtórzonym licznikiem to przewidywalne skutki tego, co liczymy (pary) i jak przypadek trafił do danych (wiedza gry, losowa chwila, filtr). Tylko powtórzony licznik nie ma takiego wyjaśnienia.',
  samples: {
    correct: { s1: 'kolizja', s2: 'chwila', s3: 'filtr', s4: 'odslona', s5: 'chwila', s6: 'blad' },
    wrong: { s1: 'blad', s2: 'chwila', s3: 'filtr', s4: 'odslona', s5: 'chwila', s6: 'kolizja' },
  },
};

export const tasks: Task[] = [task1, task2, task3, task4];
