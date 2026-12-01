/**
 * Lekcja 6.7 — zadania:
 *   1. studium (główne zadanie planu „przedział dla p95 czasu klatki”): numer dolnej granicy, górna granica w ms, wniosek,
 *   2. manipulacja: najmniejsza liczebność (co 10 sesji), przy której przedział dla p99 ma górną granicę,
 *   3. liczbowe: od ilu sesji przedział dla p95 ma górną granicę,
 *   4. wybór: który przedział jest szerszy w milisekundach — mediany czy p95,
 *   5. znajdź błąd: cztery zdania o przedziale dla p95 ze 100 sesji.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, Readout } from '../../engine/types';
import { AVG_WIDTH, N, P_MAIN, P_MED, P_TOP, TAIL, Z, allBelow, approxRanks, arenaDensity, arenaQuantile, minN, minNRaw, ranksOf, roundTo } from './model';
import { L_SMALL, f1, f2, miejsc, scene, sesjach, sesji, sesjiGen, share, type Layout } from './scene';

const R95 = ranksOf(N, P_MAIN);
const R50 = ranksOf(N, P_MED);
const A95 = approxRanks(N, P_MAIN);
const pct1 = (x: number): string => fmtPct(x, 1);

// ───────────────────────────── 1. studium ─────────────────────────────

/** Pomiary nr 181–200 posortowanej próby 200 sesji buildu 1.6 (dane stałe zadania, ms). */
export const T1_FIRST = 181;
export const T1_VALUES: readonly number[] = [24.6, 24.8, 25.0, 25.2, 25.3, 25.5, 25.6, 25.8, 25.9, 26.1, 26.2, 26.4, 26.7, 26.9, 27.2, 27.4, 27.8, 28.3, 29.0, 30.6];
const at = (k: number): number => T1_VALUES[k - T1_FIRST];
const T1_PLACE = 1 + ((N - 1) * P_MAIN) / 100;
const T1_LEFT = Math.floor(T1_PLACE);
const T1_FRAC = roundTo(T1_PLACE - T1_LEFT, 2);
const T1_EST = at(T1_LEFT) + T1_FRAC * (at(T1_LEFT + 1) - at(T1_LEFT));
const T1_LO = at(R95.lo);
const T1_HI = at(R95.hi);
const REQ = 27;
const list = T1_VALUES.map((v, i) => `nr ${fmtInt(T1_FIRST + i)}: ${f1(v)}`).join('; ');

const stageA: NumericTask = {
  kind: 'liczbowe',
  id: '6.7-z1a',
  title: 'Numer dolnej granicy',
  prompt: '**Który z kolei pomiar szeregu jest dolną granicą 95% przedziału dla p95?** Podaj numer liczony od najmniejszego.',
  hints: [
    'Ile sesji z próby leży średnio poniżej prawdziwego p95 i jak bardzo ta liczba się waha?',
    `Średnio ${fmtInt(N)} × ${share(P_MAIN)} = ${fmtInt(A95.mean)}; odchylenie = pierwiastek z (${fmtInt(N)} × ${share(P_MAIN)} × ${share(100 - P_MAIN)}) = ${f2(A95.sd)}.`,
    `Miejsce dolnej granicy ≈ ${fmtInt(A95.mean)} − ${f2(Z)} × ${f2(A95.sd)} = ${f2(A95.loRaw)}, po zaokrągleniu ${fmtInt(A95.lo)}. Dokładny rachunek z rozkładu dwumianowego daje to samo.`,
  ],
  answer: R95.lo,
  tolerance: 1,
  answerText: `pomiar nr ${fmtInt(R95.lo)}`,
  mistakes: [
    { value: A95.mean, tolerance: 0.5, message: 'To miejsce samego oszacowania p95, a nie granicy: od niego trzeba jeszcze odjąć ok. dwa odchylenia.' },
    { value: N - A95.mean, tolerance: 0.5, message: 'Liczysz od góry szeregu. Numer liczymy od najmniejszego pomiaru.' },
    { value: R95.lo - T1_FIRST + 1, tolerance: 0.5, message: `To numer na pokazanej liście, a pytamy o numer w całym szeregu ${fmtInt(N)} pomiarów.` },
  ],
  solution: [
    `Liczba sesji poniżej prawdziwego p95 ma rozkład dwumianowy: średnio ${fmtInt(N)} × ${share(P_MAIN)} = ${fmtInt(A95.mean)}.`,
    `Odchylenie = pierwiastek z (${fmtInt(N)} × ${share(P_MAIN)} × ${share(100 - P_MAIN)}) = pierwiastek z ${fmtNum(A95.inner, 2)} = ${f2(A95.sd)}.`,
    `Miejsce dolnej granicy ≈ ${fmtInt(A95.mean)} − ${f2(Z)} × ${f2(A95.sd)} = ${f2(A95.loRaw)} → pomiar nr ${fmtInt(R95.lo)}.`,
  ],
  explanation: `Dolna granica to pomiar nr ${fmtInt(R95.lo)} (${fmtFixed(T1_LO, 1)} ms): poniżej prawdy leży co najmniej tyle sesji w ${pct1(R95.coverage)} prób.`,
  samples: { correct: String(R95.lo), wrong: String(A95.mean) },
};

const stageB: NumericTask = {
  kind: 'liczbowe',
  id: '6.7-z1b',
  title: 'Górna granica w ms',
  prompt: '**Ile milisekund wynosi górna granica tego przedziału?**',
  hints: [
    'Miejsce górnej granicy to średnio + mnożnik × odchylenie + 1. Skąd to „+ 1”?',
    `${fmtInt(A95.mean)} + ${f2(Z)} × ${f2(A95.sd)} + 1 = ${f2(A95.hiRaw)}.`,
    `Po zaokrągleniu pomiar nr ${fmtInt(R95.hi)}; na liście nr ${fmtInt(R95.hi)} to ${fmtFixed(T1_HI, 1)} ms.`,
  ],
  answer: T1_HI,
  tolerance: 0.05,
  answerText: `${fmtFixed(T1_HI, 1)} ms (pomiar nr ${fmtInt(R95.hi)})`,
  unit: 'ms',
  mistakes: [
    { value: at(N), message: 'To największy pomiar. Górna granica stoi niżej w szeregu — tam, gdzie kończy się środek rozkładu liczby sesji poniżej prawdy.' },
    { value: at(R95.hi - 1), message: 'Zabrakło „+ 1”: górna granica to pierwszy pomiar nad prawdą, czyli o jeden dalej niż największa liczba sesji poniżej prawdy.' },
    { value: T1_LO, message: 'To dolna granica. Pytanie jest o górną.' },
  ],
  solution: [
    `Miejsce górnej granicy ≈ ${fmtInt(A95.mean)} + ${f2(Z)} × ${f2(A95.sd)} + 1 = ${f2(A95.hiRaw)} → pomiar nr ${fmtInt(R95.hi)}.`,
    `Na liście: pomiar nr ${fmtInt(R95.hi)} = ${fmtFixed(T1_HI, 1)} ms.`,
  ],
  explanation: `Przedział z pozycji: od pomiaru nr ${fmtInt(R95.lo)} (${fmtFixed(T1_LO, 1)} ms) do pomiaru nr ${fmtInt(R95.hi)} (${fmtFixed(T1_HI, 1)} ms).`,
  samples: { correct: fmtFixed(T1_HI, 1), wrong: fmtFixed(at(N), 1) },
};

const stageC: ChoiceTask = {
  kind: 'wybor',
  id: '6.7-z1c',
  title: 'Co napisać w raporcie',
  prompt: `Wymaganie: p95 ≤ ${fmtInt(REQ)} ms. p95 z próby to ${fmtFixed(T1_EST, 1)} ms. **Co napisać w raporcie?**`,
  options: [
    { id: 'zgodne', text: `zgodne z wymaganiem, ale niepotwierdzone — przedział ${fmtFixed(T1_LO, 1)}–${fmtFixed(T1_HI, 1)} ms sięga ponad ${fmtInt(REQ)}`, correct: true, why: `Dobrze. Wartości od ${fmtFixed(T1_LO, 1)} do ${fmtFixed(T1_HI, 1)} ms są zgodne z danymi, także te ponad ${fmtInt(REQ)} ms — dane nie rozstrzygają.` },
    { id: 'spelnione', text: `spełnione, bo ${fmtFixed(T1_EST, 1)} < ${fmtInt(REQ)}`, correct: false, why: `Kusi, bo oszacowanie leży poniżej progu. Ale to jedna liczba z jednej próby, a prawdziwe p95 może leżeć nawet do ${fmtFixed(T1_HI, 1)} ms.` },
    { id: 'niespelnione', text: `niespełnione, bo górna granica > ${fmtInt(REQ)}`, correct: false, why: `Kusi, bo górna granica przekracza próg. Ale dolna granica (${fmtFixed(T1_LO, 1)} ms) i oszacowanie leżą poniżej — wartości pod progiem też są zgodne z danymi.` },
  ],
  hints: [
    'Porównaj z progiem nie samo oszacowanie, tylko cały przedział.',
    'Jeśli próg leży wewnątrz przedziału, dane pasują zarówno do „spełnione”, jak i do „niespełnione”.',
    `Przedział ${fmtFixed(T1_LO, 1)}–${fmtFixed(T1_HI, 1)} ms obejmuje ${fmtInt(REQ)} ms, więc ani potwierdzenie, ani odrzucenie wymagania nie wynika z danych: „zgodne, ale niepotwierdzone”.`,
  ],
  explanation: `Próg ${fmtInt(REQ)} ms leży wewnątrz przedziału ${fmtFixed(T1_LO, 1)}–${fmtFixed(T1_HI, 1)} ms. Wymaganie jest zgodne z danymi, ale żeby je potwierdzić, cały przedział musiałby leżeć poniżej progu.`,
  samples: { correct: ['zgodne'], wrong: ['spelnione'] },
};

const task1: CaseStudyTask = {
  kind: 'studium',
  id: '6.7-z1',
  title: 'Przedział dla p95 czasu klatki',
  intro: `Build 1.6, ${sesji(N)} wylosowanych z tygodnia w Arenie, czasy klatki ustawione od najmniejszego. Ostatnie ${fmtInt(T1_VALUES.length)} pomiarów (ms): ${list}.`,
  prompt: 'Policz 95% przedział z pozycji dla p95 i zdecyduj, co napisać w raporcie.',
  hints: ['Najpierw numery granic, potem odczyt z listy, na końcu porównanie z wymaganiem.', 'Numery granic: średnio ∓ mnożnik × odchylenie, przy górnej + 1.', `Granice: pomiary nr ${fmtInt(R95.lo)} i ${fmtInt(R95.hi)}.`],
  explanation: `Przedział ${fmtFixed(T1_LO, 1)}–${fmtFixed(T1_HI, 1)} ms obejmuje próg ${fmtInt(REQ)} ms: wymaganie zgodne z danymi, ale niepotwierdzone.`,
  stages: [stageA, stageB, stageC],
};

// ───────────────────────────── 2. manipulacja ─────────────────────────────

export const T2_N = { min: 50, max: 600, step: 10 };
const T2_ANSWER = Math.ceil(minN(P_TOP) / T2_N.step) * T2_N.step;

interface T2State {
  n: number;
}

const hasUpper = (n: number): boolean => !Number.isNaN(ranksOf(n, P_TOP).hi);
const L_CURVE: Layout = { ...L_SMALL, base: -6.1, bh: 11.6 };

const t2Demo: Demo<T2State> = {
  params: [{ id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: 200, min: T2_N.min, max: T2_N.max, step: T2_N.step, format: (v) => sesji(v) }],
  init: (env: Env) => {
    const v = Number(env.params.n);
    return { n: Number.isFinite(v) ? Math.min(T2_N.max, Math.max(T2_N.min, Math.round(v / T2_N.step) * T2_N.step)) : 200 };
  },
  view: (s) =>
    scene(L_CURVE, {
      curve: { curves: [{ pct: P_TOP, text: `p99: ${share(P_TOP)} do potęgi n`, dashed: false }], n: s.n, threshold: TAIL, nDomain: [T2_N.min, T2_N.max], marker: sesji(s.n) },
      caption: `Szansa, że wszystkie sesje próby leżą poniżej prawdziwego p99. Szara linia: próg ${pct1(TAIL)}.`,
    }),
  readouts(s): Readout[] {
    const v = allBelow(P_TOP, s.n);
    const r = ranksOf(s.n, P_TOP);
    return [
      { label: 'szansa: wszystkie poniżej prawdziwego p99', text: pct1(v), value: roundTo(v, 3), strong: true },
      { label: 'numer górnej granicy', text: Number.isNaN(r.hi) ? 'brak' : `pomiar nr ${fmtInt(r.hi)}` },
    ];
  },
};

const task2: ManipulationTask = {
  kind: 'manipulacja',
  id: '6.7-z2',
  title: 'Ile sesji dla p99',
  prompt: `Ustaw **najmniejszą liczbę sesji** (suwak co ${fmtInt(T2_N.step)}), przy której 95% przedział dla p99 ma górną granicę.`,
  hints: [
    'Kiedy największy pomiar przestaje wystarczać? Pomyśl o szansie, że wszystkie sesje leżą poniżej prawdziwego p99.',
    `Szukamy liczby sesji, przy której ${share(P_TOP)} do potęgi n ≤ ${fmtNum(TAIL, 3)}.`,
    `log(${fmtNum(TAIL, 3)}) / log(${share(P_TOP)}) = ${fmtFixed(minNRaw(P_TOP), 2)} → co najmniej ${sesji(minN(P_TOP))}; na suwaku co ${fmtInt(T2_N.step)} najbliżej w górę jest ${fmtInt(T2_ANSWER)}.`,
  ],
  explanation: `Przy ${sesjach(T2_ANSWER)} szansa, że wszystkie leżą poniżej prawdziwego p99, to ${pct1(allBelow(P_TOP, T2_ANSWER))} — mniej niż ${pct1(TAIL)}, więc górna granica istnieje. Przy ${sesjach(T2_ANSWER - T2_N.step)} to jeszcze ${pct1(allBelow(P_TOP, T2_ANSWER - T2_N.step))}. Dokładnie potrzeba ${sesjiGen(minN(P_TOP))}.`,
  demo: t2Demo,
  check(state) {
    const n = (state as T2State).n;
    const head = `Przy ${sesjach(n)} szansa, że wszystkie leżą poniżej p99, to ${pct1(allBelow(P_TOP, n))}`;
    if (!hasUpper(n)) return { ok: false, status: `${head} — za dużo, górnej granicy brak.` };
    if (n - T2_N.step >= T2_N.min && hasUpper(n - T2_N.step)) return { ok: false, status: `${head} — górna granica istnieje, ale wystarczy mniej sesji.` };
    return { ok: true, status: `${head} — nie więcej niż ${pct1(TAIL)}: górna granica istnieje, a przy ${sesjach(n - T2_N.step)} jeszcze jej nie ma.` };
  },
  samples: { correct: { n: T2_ANSWER }, wrong: { n: T2_ANSWER - T2_N.step } },
};

// ───────────────────────────── 3. liczbowe ─────────────────────────────

const ONE_SIDED = minN(P_MAIN, 2 * TAIL);

const task3: NumericTask = {
  kind: 'liczbowe',
  id: '6.7-z3',
  title: 'Próg dla p95',
  prompt: '**Od ilu sesji 95% przedział z pozycji dla p95 ma górną granicę?**',
  hints: [
    'Górna granica nie istnieje, gdy zbyt łatwo wszystkie sesje leżą poniżej prawdziwego p95 (lekcja 2.6).',
    `Szukamy najmniejszego n, przy którym ${share(P_MAIN)} do potęgi n ≤ ${fmtNum(TAIL, 3)}.`,
    `log(${fmtNum(TAIL, 3)}) / log(${share(P_MAIN)}) = ${fmtFixed(minNRaw(P_MAIN), 1)}; liczba sesji musi być całkowita i nie mniejsza, więc ${fmtInt(minN(P_MAIN))}.`,
  ],
  answer: minN(P_MAIN),
  tolerance: 0,
  answerText: sesji(minN(P_MAIN)),
  mistakes: [
    { value: Math.round(1 / (1 - P_MAIN / 100)), message: `To 1 / ${share(100 - P_MAIN)} — średnio tyle sesji przypada na jedną nad p95. Pytanie jest o szansę, że żadna z n sesji nie leży nad prawdą.` },
    { value: ONE_SIDED, message: `To warunek dla jednej strony przy ${fmtPct(2 * TAIL, 0)}, a w przedziale dwustronnym na każdą stronę zostaje ${pct1(TAIL)}.` },
    { value: minN(P_MAIN) - 1, message: `Wynik zaokrąglono w dół. Przy tej liczbie sesji szansa jest jeszcze odrobinę powyżej ${pct1(TAIL)}.` },
    { value: minN(P_TOP), message: 'To próg dla p99. Pytanie jest o p95.' },
  ],
  solution: [
    `Warunek: ${share(P_MAIN)} do potęgi n ≤ ${fmtNum(TAIL, 3)}.`,
    `n ≥ log(${fmtNum(TAIL, 3)}) / log(${share(P_MAIN)}) = ${fmtFixed(minNRaw(P_MAIN), 2)}.`,
    `Najmniejsza całkowita: ${fmtInt(minN(P_MAIN))} (${share(P_MAIN)} do potęgi ${fmtInt(minN(P_MAIN))} = ${fmtFixed(allBelow(P_MAIN, minN(P_MAIN)), 4)}).`,
  ],
  explanation: `Od ${sesjiGen(minN(P_MAIN))}. Przy ${sesjach(minN(P_MAIN) - 1)} szansa, że wszystkie leżą poniżej prawdziwego p95, to ${fmtFixed(allBelow(P_MAIN, minN(P_MAIN) - 1), 4)} — więcej niż ${fmtNum(TAIL, 3)}.`,
  samples: { correct: String(minN(P_MAIN)), wrong: String(ONE_SIDED) },
};

// ───────────────────────────── 4. wybór ─────────────────────────────

const D50 = arenaDensity(arenaQuantile(P_MED));
const D95 = arenaDensity(arenaQuantile(P_MAIN));

const task4: ChoiceTask = {
  kind: 'wybor',
  id: '6.7-z4',
  title: 'Który przedział jest szerszy',
  prompt: `Z tych samych ${sesjiGen(N)}: przedział dla mediany obejmuje pomiary nr ${fmtInt(R50.lo)}–${fmtInt(R50.hi)}, a dla p95 — nr ${fmtInt(R95.lo)}–${fmtInt(R95.hi)}. **Który przedział jest szerszy w milisekundach?**`,
  options: [
    { id: 'p95', text: `p95 — w ogonie sesje stoją rzadko, więc odstęp ${miejsc(R95.hi - R95.lo)} w szeregu to więcej ms niż odstęp ${miejsc(R50.hi - R50.lo)} przy medianie`, correct: true, why: `Dobrze. Przy medianie na 1 ms przypada ok. ${pct1(D50)} sesji Areny, przy p95 ok. ${pct1(D95)}.` },
    { id: 'mediana', text: 'mediany, bo obejmuje więcej pomiarów', correct: false, why: `Kusi, bo odstęp ${miejsc(R50.hi - R50.lo)} to więcej niż ${fmtInt(R95.hi - R95.lo)}. Ale miejsca w szeregu nie są równe w milisekundach: przy medianie sesje stoją ok. ${fmtInt(Math.round(D50 / D95))} razy gęściej niż przy p95.` },
    { id: 'rowne', text: 'równe, bo oba mają 95% ufności', correct: false, why: 'Kusi, bo poziom ufności jest ten sam. Ale poziom mówi, jak często przedział obejmuje prawdę, a nie jak jest szeroki.' },
  ],
  hints: [
    'Liczba miejsc w szeregu to nie to samo co milisekundy. Od czego zależy, ile ms dzieli sąsiednie pomiary?',
    'Tam, gdzie sesji jest dużo (środek), sąsiednie pomiary leżą blisko siebie; w ogonie — daleko.',
    `Przy medianie na 1 ms przypada ok. ${pct1(D50)} sesji, przy p95 ok. ${pct1(D95)}. Średnio przedział mediany ma ok. ${f2(AVG_WIDTH[P_MED])} ms, a p95 ok. ${f2(AVG_WIDTH[P_MAIN])} ms.`,
  ],
  explanation: 'Przedział p95 jest szerszy w ms, choć obejmuje mniej miejsc: w ogonie sesje stoją rzadko, więc każde miejsce w szeregu to więcej milisekund.',
  samples: { correct: ['p95'], wrong: ['mediana'] },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const N5 = 100;
const R5 = ranksOf(N5, P_MAIN);
const EST5 = 26.0;

const task5: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '6.7-z5',
  title: `Przedział dla p95 ${N5 >= 100 && N5 < 200 ? 'ze' : 'z'} ${sesjiGen(N5)}`,
  context: `Analityk ma ${sesji(N5)} Areny; p95 z próby wyszło ${fmtFixed(EST5, 1)} ms. Pisze, jak policzy przedział.`,
  prompt: 'Wskaż zdania z błędem.',
  segments: [
    { id: 's1', text: `„Przedział dla p95 policzę jak w lekcji 6.5: ${fmtFixed(EST5, 1)} ± ${f2(Z)} × odchylenie / pierwiastek ze ${fmtInt(N5)}.”`, isError: true, why: 'Błąd: to wzór dla średniej. Percentyl ma własny przedział — z pozycji w szeregu.' },
    { id: 's2', text: `„Dolna granica to pomiar nr ${fmtInt(R5.lo)}, górna — nr ${fmtInt(R5.hi)}, czyli największy.”`, isError: false, why: `Dobrze: dokładny rachunek z rozkładu dwumianowego daje pomiary nr ${fmtInt(R5.lo)} i ${fmtInt(R5.hi)}.` },
    { id: 's3', text: `„Przedział jest niesymetryczny wokół ${fmtFixed(EST5, 1)}, więc coś policzyłem źle.”`, isError: true, why: 'Błąd: w ogonie przedział z pozycji jest zwykle wydłużony w stronę ogona, bo tam sesje stoją rzadziej.' },
    { id: 's4', text: '„Metoda nie wymaga, żeby czasy klatki układały się w dzwon.”', isError: false, why: 'Dobrze: liczba pomiarów poniżej prawdziwego percentyla ma rozkład dwumianowy przy każdym kształcie danych.' },
  ],
  correctReasoning: `Przedział dla p95 liczymy z pozycji: przy ${sesjach(N5)} granice to pomiary nr ${fmtInt(R5.lo)} i ${fmtInt(R5.hi)} (największy). Wzór „± mnożnik × błąd standardowy” jest dla średniej. Niesymetryczność wokół oszacowania jest normalna, a metoda nie zakłada żadnego kształtu danych.`,
  hints: [
    'Przy każdym zdaniu zapytaj: czy to przepis dla percentyla, czy dla średniej?',
    `Policz numery granic dla ${sesjiGen(N5)}: średnio ${fmtInt(N5)} × ${share(P_MAIN)} = ${fmtInt(N5 * 0.95)}.`,
    `Dokładnie: pomiary nr ${fmtInt(R5.lo)} i ${fmtInt(R5.hi)} — zdanie 2 dobre. Wzór z lekcji 6.5 jest dla średniej — zdanie 1 złe. Niesymetryczność to cecha ogona — zdanie 3 złe. Metoda nie patrzy na kształt — zdanie 4 dobre.`,
  ],
  explanation: 'Błędne są zdania 1 i 3: wzór z błędem standardowym jest dla średniej, a niesymetryczny przedział dla percentyla z ogona to norma, nie pomyłka.',
  samples: { correct: ['s1', 's3'], wrong: ['s1'] },
};

export const tasks = [task1, task2, task3, task4, task5];
