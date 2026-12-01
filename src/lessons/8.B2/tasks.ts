/**
 * Lekcja 8.B2 — zadania: trzy stałe karty (policz ręcznie, znajdź błąd, złam założenie) i dwa dodatkowe
 * (kolejność kroków, dobierz metodę). Liczby w treściach to dane zadań (stałe poniżej).
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, ManipulationTask, MethodTask, OrderTask, Task } from '../../engine/types';
import { makeResult, step } from '../../stats/htest';
import {
  BUILDS, FRAMES_PER_SESSION, LEVEL, N, P_HIGH, P_LOW, RESAMPLES, SMALL_N_VALUES, SMALL_THRESHOLD, SMALL_WORLDS, STREAM_SMALL, TRUE_EFFECT,
  measureOf, smallSampleCoverage,
} from './model';
import { ms2 } from './scene';

// ───────────────────────────── stałe 1: jedno losowanie ręcznie ─────────────────────────────

export const Z1_BEFORE = [19.0, 22.5, 17.5, 24.0, 20.0];
export const Z1_AFTER = [18.0, 16.5, 21.0, 17.0, 19.5];
/** Pozycje wylosowane (od 1). */
export const Z1_POS_BEFORE = [2, 2, 4, 1, 5];
export const Z1_POS_AFTER = [3, 1, 1, 5, 2];

const pickedB = Z1_POS_BEFORE.map((p) => Z1_BEFORE[p - 1]);
const pickedA = Z1_POS_AFTER.map((p) => Z1_AFTER[p - 1]);
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
export const Z1_MEAN_B = measureOf('mean', pickedB);
export const Z1_MEAN_A = measureOf('mean', pickedA);
export const Z1_ANSWER = Z1_MEAN_A - Z1_MEAN_B;
const DUP = Z1_POS_BEFORE.find((p, i) => Z1_POS_BEFORE.indexOf(p) !== i) ?? Z1_POS_BEFORE[0];
const list = (xs: number[]): string => xs.map((v) => fmtFixed(v, 1)).join('; ');

const byHand = byHandTask({
  id: '8.B2-z1',
  title: 'Jedno losowanie bootstrapu',
  prompt: `Przed: ${list(Z1_BEFORE)}. Po: ${list(Z1_AFTER)} (ms). Losowanie bootstrapowe wybrało z „przed” pozycje ${Z1_POS_BEFORE.join(', ')}, a z „po” pozycje ${Z1_POS_AFTER.join(', ')} (pozycje liczymy od 1). **Ile wynosi różnica średnich po − przed w tym losowaniu?**`,
  result: makeResult({
    test: 'bootstrap-2samp',
    name: 'jedno losowanie bootstrapu',
    statistic: Z1_ANSWER,
    statisticName: 'różnica średnich',
    pValue: NaN,
    steps: [step('meanBefore', 'średnia próby przed', Z1_MEAN_B), step('meanAfter', 'średnia próby po', Z1_MEAN_A)],
  }),
  digits: 1,
  tolerance: 0.05,
  unit: 'ms',
  solution: [
    `Próba „przed”: ${list(pickedB)} → średnia = ${fmtFixed(sum(pickedB), 1)} / ${pickedB.length} = ${fmtFixed(Z1_MEAN_B, 1)} ms.`,
    `Próba „po”: ${list(pickedA)} → średnia = ${fmtFixed(sum(pickedA), 1)} / ${pickedA.length} = ${fmtFixed(Z1_MEAN_A, 1)} ms.`,
    `Różnica = średnia po − średnia przed = ${fmtFixed(Z1_MEAN_A, 1)} − ${fmtFixed(Z1_MEAN_B, 1)} = ${fmtFixed(Z1_ANSWER, 1)} ms.`,
  ],
  mistakes: [
    { value: measureOf('mean', Z1_AFTER) - measureOf('mean', Z1_BEFORE), message: 'To różnica średnich w samych danych — bez losowania. Zadanie pyta o próby wylosowane z pozycji.' },
    { value: -Z1_ANSWER, message: 'Kierunek odwrotny: liczymy „po − przed”, nie „przed − po”.' },
    { value: measureOf('median', pickedA) - measureOf('median', pickedB), message: 'To różnica median wylosowanych prób. Zadanie pyta o średnie.' },
  ],
  hints: [
    `Wypisz wylosowane wartości — powtórzenia są dozwolone: pozycja ${DUP} wybrana ${krotnie(Z1_POS_BEFORE.filter((p) => p === DUP).length)} to tyle kopii tej samej sesji.`,
    `Średnie prób wychodzą ${fmtFixed(Z1_MEAN_B, 1)} („przed”) i ${fmtFixed(Z1_MEAN_A, 1)} („po”).`,
    `Różnica = ${fmtFixed(Z1_MEAN_A, 1)} − ${fmtFixed(Z1_MEAN_B, 1)} = ${fmtFixed(Z1_ANSWER, 1)} ms.`,
  ],
  explanation: `W tym losowaniu różnica wyszła ${fmtFixed(Z1_ANSWER, 1)} ms, choć w danych jest ${fmtFixed(measureOf('mean', Z1_AFTER) - measureOf('mean', Z1_BEFORE), 1)} ms — próba „przed” złapała dwa razy wysoką wartość. Tysiące takich losowań dają rozkład bootstrapowy różnicy.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

export const NOTE_LO = -4.1;
export const NOTE_HI = 0.6;
const frames = 2 * N * FRAMES_PER_SESSION;

const findError = findErrorTask({
  id: '8.B2-z3',
  title: 'Notatka o przedziałach',
  context: `Notatka analityka po porównaniu ${fmtInt(N)} + ${fmtInt(N)} sesji Areny przed buildem ${BUILDS[1]} i po nim (po ${fmtInt(FRAMES_PER_SESSION)} klatek na sesję):`,
  segments: [
    { text: `Bootstrap po sesjach, osobno w grupach, ${fmtInt(RESAMPLES)} losowań.`, isError: false, why: 'Dobrze: losujemy niezależne jednostki (sesje), osobno w każdej grupie, w jej liczebności.' },
    {
      text: `Przedział różnicy median ${fmtFixed(NOTE_LO, 1)} … ${fmtSigned(NOTE_HI, 1)} ms, więc mediana na pewno nie spadła.`,
      isError: true,
      why: `Błąd: zero w przedziale znaczy „dane nie wykluczają braku zmiany”, nie „zmiany nie ma”. Przedział sięga ${fmtFixed(NOTE_LO, 1)} ms — więc duża poprawa też jest zgodna z danymi (zob. 7.12).`,
    },
    {
      text: `Drugi przedział policzyłem, losując ${fmtInt(frames)} klatek, bo jest węższy i ładniej wygląda w raporcie.`,
      isError: true,
      why: 'Błąd: klatki jednej sesji nie są niezależne (pseudoreplikacja). Przedział z klatek jest kilka razy za wąski — węższy, bo kłamie (zob. 6.9).',
    },
    { text: 'Przedział dla średnich nie zawiera zera, co zgadza się z testem permutacyjnym (zob. 7.1).', isError: false, why: 'Dobrze: przedział bez zera i mała wartość p z tasowania to ten sam wniosek z dwóch dróg.' },
  ],
  correctReasoning: `Bootstrap po sesjach jest poprawny. Przedział median ${fmtFixed(NOTE_LO, 1)} … ${fmtSigned(NOTE_HI, 1)} ms mówi: zmiana mediany może być od dużej poprawy do lekkiego pogorszenia — dane jej nie rozstrzygają. Przedziału z klatek nie raportujemy: jednostką jest sesja.`,
  hints: [
    'Co znaczy zero w przedziale — „zmiany nie ma” czy „nie umiemy jej wykluczyć”?',
    'Co jest losowaną jednostką: sesja czy klatka? Czy klatki jednej sesji są niezależne?',
    'Poprawki: „dane nie wykluczają braku zmiany, ale dopuszczają też dużą poprawę”; drugi przedział usunąć albo policzyć bootstrapem grupowym po sesjach.',
  ],
  explanation: 'Dwa błędy: brak dowodu zmiany wzięty za dowód jej braku oraz pseudoreplikacja (losowanie klatek). Zdania o bootstrapie po sesjach i o zgodności z testem permutacyjnym są poprawne.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const breakBase = breakAssumptionTask({
  id: '8.B2-z4',
  title: 'Ile sesji potrzebuje bootstrap?',
  prompt: `Prawdziwy efekt ${ms2(TRUE_EFFECT)}, miara: średnia, przedział percentylowy ${fmtPct(LEVEL)}. **Znajdź najmniejszą liczbę sesji na grupę, przy której przedział łapie prawdziwą różnicę w ponad ${fmtPct(SMALL_THRESHOLD)} światów.**`,
  param: { id: 'n', label: 'sesji na grupę', values: SMALL_N_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => smallSampleCoverage(env.rng(STREAM_SMALL)),
  threshold: SMALL_THRESHOLD,
  pick: 'smallest',
  expected: SMALL_N_VALUES[1],
  worlds: Math.min(...SMALL_WORLDS),
  rateName: 'pokrycie przedziału',
  intro: `Każde ustawienie to osobna partia światów na wspólnych liczbach losowych (${fmtList(SMALL_N_VALUES.map((n, k) => `${fmtInt(n)} sesji: ${fmtInt(SMALL_WORLDS[k])}`))}); słupek pokazuje pokrycie przedziału percentylowego.`,
  hints: [
    `Obietnica przedziału to ${fmtPct(LEVEL)}; sprawdź, ile zostaje z niej przy małych grupach.`,
    'Przy bardzo małych grupach próby bootstrapowe nie widzą ogonów, więc przedział jest za krótki.',
    `Porównaj ${fmtInt(SMALL_N_VALUES[0])} i ${fmtInt(SMALL_N_VALUES[1])} sesji: przejście przez próg leży między nimi.`,
  ],
  explanation: `Przy ${fmtCountCase(SMALL_N_VALUES[0], 'sesji', 'sesjach')} na grupę pokrycie wyraźnie spada poniżej ${fmtPct(LEVEL)}: z kilku wartości losowania nie pokazują, jak rozrzucone mogłyby być inne sesje. Od kilkunastu sesji pokrycie zbliża się do obietnicy, przy ${fmtInt(N)} jest już blisko.`,
});

/** Podpis słupka z liczbą światów bieżącego ustawienia (szablon zna jedną liczbę światów dla wszystkich ustawień). */
const breakAssumption: ManipulationTask = {
  ...breakBase,
  demo: {
    ...breakBase.demo,
    view: (s: { value: number }, env: Env) => {
      const v = breakBase.demo.view(s, env);
      const worlds = SMALL_WORLDS[SMALL_N_VALUES.indexOf(s.value)] ?? Math.min(...SMALL_WORLDS);
      const actors = v.actors.map((a) =>
        a.kind === 'labels' ? { ...a, items: a.items.map((it) => (it.key === 'name' ? { ...it, text: `pokrycie przedziału (${fmtInt(worlds)} światów)` } : it)) } : a,
      );
      return { ...v, actors };
    },
  },
};

// ───────────────────────────── dodatkowe: kolejność ─────────────────────────────

const order: OrderTask = {
  kind: 'kolejnosc',
  id: '8.B2-z2',
  title: 'Kroki przedziału bootstrapowego',
  prompt: 'Ułóż kroki przedziału bootstrapowego dla różnicy dwóch grup.',
  items: [
    { id: 'miara', text: 'Ustal miarę z pytania (np. mediana czasu klatki).', why: 'Miarę wybieramy przed liczeniem — z pytania, nie pod wynik.' },
    { id: 'przed', text: 'Z grupy „przed” wylosuj ze zwracaniem tyle sesji, ile ma ta grupa.', why: 'Próba bootstrapowa ma tę samą liczebność co grupa — tak powstały dane.' },
    { id: 'po', text: 'Osobno z grupy „po” wylosuj ze zwracaniem tyle sesji, ile ma ta grupa.', why: 'Osobno, bo grupy to dwie niezależne próby; losowanie z połączonej puli skasowałoby różnicę.' },
    { id: 'roznica', text: 'Policz miarę w obu próbach i różnicę po − przed.', why: 'Ta różnica to jeden klocek rozkładu bootstrapowego.' },
    { id: 'powtorz', text: 'Powtórz losowanie i liczenie tysiące razy.', why: 'Z tysięcy różnic widać, jak bardzo wynik skacze między „innymi losowaniami sesji”.' },
    { id: 'percentyle', text: `Weź ${fmtFixed(P_LOW, 1)}. i ${fmtFixed(P_HIGH, 1)}. percentyl różnic.`, why: `Środkowe ${fmtPct(LEVEL)} różnic z losowań to przedział percentylowy.` },
  ],
  hints: ['Na początku decyzja, na końcu odczyt; w środku pętla.', 'Losowanie robimy dwa razy — osobno dla każdej grupy — zanim policzymy różnicę.', 'Miara → losowanie „przed” → losowanie „po” → różnica → powtórz → percentyle.'],
  explanation: 'Typowa pomyłka to losowanie z połączonych grup: wtedy obie próby pochodzą z tej samej mieszanki i różnica znika. Każda grupa ma własną pętlę losowania w swojej liczebności.',
  samples: { correct: ['miara', 'przed', 'po', 'roznica', 'powtorz', 'percentyle'], wrong: ['przed', 'po', 'roznica', 'miara', 'powtorz', 'percentyle'] },
};

// ───────────────────────────── dodatkowe: dobierz metodę ─────────────────────────────

export const Z5_SMALL = 8;
export const Z5_BIG = 300;
export const Z5_UNEQUAL: [number, number] = [200, 150];

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.B2-z5',
  title: 'Permutacja, bootstrap czy Welch?',
  prompt: 'Dobierz metodę do każdej sytuacji.',
  options: [
    { id: 'perm', label: 'test permutacyjny (8.B1)' },
    { id: 'boot', label: 'bootstrap dwóch prób (8.B2)' },
    { id: 'welch', label: 'test t Welcha (8.B3)' },
  ],
  scenarios: [
    {
      id: 'a',
      text: `Czy różnica median jest większa niż z przypadku? Potrzebna sama wartość p; ${fmtInt(Z5_SMALL)} + ${fmtInt(Z5_SMALL)} sesji.`,
      correct: 'perm',
      why: 'Pytanie „czy”, mało sesji: tasowanie etykiet jest dokładne nawet przy małych grupach, a bootstrap przy kilku sesjach daje za wąskie przedziały.',
    },
    {
      id: 'b',
      text: `Przedział dla różnicy 90. percentyla czasu klatki; ${fmtInt(Z5_BIG)} + ${fmtInt(Z5_BIG)} sesji.`,
      correct: 'boot',
      why: 'Pytanie „ile”, miara bez wzoru na błąd standardowy, dużo sesji: bootstrap dwóch prób (zob. 8.B9).',
    },
    {
      id: 'c',
      text: `Czy średnie się różnią i o ile? ${fmtInt(Z5_UNEQUAL[0])} + ${fmtInt(Z5_UNEQUAL[1])} sesji, różne rozrzuty; potrzebna wartość p i przedział.`,
      correct: 'welch',
      why: 'Średnie i dużo sesji: wzór Welcha daje od razu p i przedział, bez założenia równych rozrzutów. Bootstrap też by zadziałał — tu po prostu nie jest potrzebny.',
    },
  ],
  hints: [
    'Najpierw: jaka miara — średnia, mediana, percentyl?',
    'Potem: czy potrzebna wartość p, przedział, czy oba — i ile jest sesji?',
    `Mało sesji i samo p → permutacja; percentyl i przedział → bootstrap; średnie, dużo sesji, p i przedział → Welch.`,
  ],
  explanation: 'Permutacja odpowiada na „czy” i jest dokładna przy małych grupach; bootstrap odpowiada na „ile” dla dowolnej miary, gdy sesji jest dość; Welch to skrót dla średnich, który daje oba naraz.',
  samples: { correct: { a: 'perm', b: 'boot', c: 'welch' }, wrong: { a: 'boot', b: 'boot', c: 'welch' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [order, method];
export const TASK_ORDER = ['8.B2-z1', '8.B2-z2', '8.B2-z3', '8.B2-z4', '8.B2-z5'];
