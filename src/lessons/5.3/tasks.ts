/**
 * Lekcja 5.3 — pięć zadań ze specyfikacji: 1 wybór (kiedy poprawka ma znaczenie), 2 liczbowe (Taras),
 * 3 predykcja na scenie (400 losowań ze zwracaniem z 400), 4 kolejność (prosta próba losowa w praktyce),
 * 5 znajdź błąd. Liczby w treściach i kluczach liczone funkcjami z model.ts (poprawka z src/stats/sampling).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Task } from '../../engine/types';
import {
  CODE_SEED,
  MIDDLE_SHARE,
  STREAM_POP,
  STREAM_TASK,
  Z1,
  Z2,
  Z3,
  Z5,
  distinctCount,
  distinctDistribution,
  drawWithReplacement,
  drawWorkshop,
  expectedDistinct,
  fpc,
  fraction,
  hitCounts,
  middleOf,
  missChance,
  seMean,
  shown,
} from './model';
import { CAM_TASK, GRID, gridBlocks, label, sesji } from './scene';

// ───────────────────────────── zadanie 1: wybór ─────────────────────────────

type Scenario = { n: number; N: number };
const pctOf = (s: Scenario): string => fmtPct(s.n / s.N, s.n / s.N < 0.01 ? 2 : 0);
const fp = (s: Scenario): number => fpc(s.n, s.N);
const change = (s: Scenario): number => 1 - fp(s);
const matters = (s: Scenario): boolean => change(s) > Z1.threshold;
const fpText = (s: Scenario): string => `pierwiastek z (1 − ${fmtNum(fraction(s.n, s.N), 4)}) = ${fmtFixed(fp(s), 4)}`;

const z1Options: Array<{ id: keyof typeof Z1 & string; text: string; s: Scenario; wrongWhy?: string; rightWhy?: string }> = [
  { id: 'a', s: Z1.a, text: `${fmtInt(Z1.a.n)} nagrań z ${fmtInt(Z1.a.N)} sesji Warsztatu z jednego dnia` },
  { id: 'b', s: Z1.b, text: `${fmtInt(Z1.b.n)} sesji z ${fmtInt(Z1.b.N)} sesji dziennie` },
  { id: 'c', s: Z1.c, text: `${fmtInt(Z1.c.n)} stref-kopii Stacji (instancji) spośród ${fmtInt(Z1.c.N)} działających` },
  { id: 'd', s: Z1.d, text: `${fmtInt(Z1.d.n)} sesji z ${fmtInt(Z1.d.N)} sesji z miesiąca` },
  { id: 'e', s: Z1.e, text: `${fmtInt(Z1.e.n)} próbek pozycji z ${fmtInt(Z1.e.N)} zapisanych w jednej sesji` },
];

function z1Why(o: (typeof z1Options)[number]): string {
  const s = o.s;
  if (matters(s)) {
    const extra = o.id === 'e' ? ' Uwaga: próbki z jednej sesji są do siebie podobne, więc to osobny problem — lekcja 5.8.' : '';
    return `Tak. Próba to ${pctOf(s)} populacji; poprawka = ${fpText(s)}, czyli błąd spada o ${fmtPct(change(s))}.${extra}`;
  }
  return `Kusi, bo próba jest duża (${fmtInt(s.n)}). Ale liczy się udział w populacji: ${pctOf(s)}. Poprawka = ${fpText(s)} — błąd zmienia się o ${fmtPct(change(s), 2)}.`;
}

const task1: Task = {
  kind: 'wybor',
  id: '5.3-z1-poprawka',
  title: 'Kiedy poprawka ma znaczenie',
  prompt: `W którym przypadku [[poprawka na skończoną populację]] zmieni błąd standardowy o więcej niż ${fmtPct(Z1.threshold)}? Losujemy zawsze bez zwracania. Zaznacz wszystkie pasujące.`,
  multiple: true,
  options: z1Options.map((o) => ({ id: o.id, text: o.text, correct: matters(o.s), why: z1Why(o) })),
  hints: [
    'Nie patrz na samą liczebność próby. Policz, jaką część populacji bierzesz.',
    `Poprawka = pierwiastek z (1 − frakcja). Zmiana o więcej niż ${fmtPct(Z1.threshold)} oznacza poprawkę mniejszą niż ${fmtNum(1 - Z1.threshold, 2)}, czyli frakcję większą niż ok. ${fmtPct(1 - (1 - Z1.threshold) ** 2, 1)}.`,
    `Frakcje: ${z1Options.map((o) => `(${o.id}) ${fmtInt(o.s.n)} / ${fmtInt(o.s.N)} = ${fmtNum(fraction(o.s.n, o.s.N), 4)}`).join('; ')}. Poprawki: ${z1Options.map((o) => `(${o.id}) ${fmtFixed(fp(o.s), 4)}`).join('; ')}. Więcej niż ${fmtPct(Z1.threshold)} zmiany daje poprawka poniżej ${fmtNum(1 - Z1.threshold, 2)}.`,
  ],
  explanation: `Poprawka ma znaczenie w ${z1Options.filter((o) => matters(o.s)).map((o) => `(${o.id})`).join(', ')}: tam próba to spora część populacji. W pozostałych próba jest duża liczbowo, ale to mały ułamek całości — poprawka prawie nic nie zmienia. O tym, czy poprawka się liczy, decyduje frakcja, a o samej dokładności — liczebność próby.`,
  samples: { correct: z1Options.filter((o) => matters(o.s)).map((o) => o.id), wrong: ['a', 'b'] },
};

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

const Z2_SE0 = seMean(Z2.sd, Z2.n);
const Z2_F = fraction(Z2.n, Z2.N);
const Z2_ANSWER = Z2_SE0 * fpc(Z2.n, Z2.N);

const task2: Task = {
  kind: 'liczbowe',
  id: '5.3-z2-taras',
  title: 'Błąd standardowy na Tarasie',
  prompt: `Wczoraj na Tarasie było ${sesji(Z2.N)}. Odchylenie standardowe długości wizyty w całej populacji wynosi ${fmtInt(Z2.sd)} min. Losujesz bez zwracania ${sesji(Z2.n)}. Jaki jest błąd standardowy średniej długości wizyty?`,
  unit: 'min',
  answer: Z2_ANSWER,
  tolerance: Z2.tol,
  answerText: `${fmtFixed(Z2_ANSWER, 3)} min`,
  mistakes: [
    { value: Z2_SE0, message: 'To błąd bez poprawki. Próba to spora część populacji — trzeba jeszcze pomnożyć przez poprawkę.' },
    { value: Z2_SE0 * Math.sqrt(Z2_F), message: 'Poprawka to pierwiastek z (1 − frakcja), a nie pierwiastek z samej frakcji.' },
    { value: Z2_SE0 * (1 - Z2_F), message: 'Mnożysz przez (1 − frakcja) bez pierwiastka. Poprawka dla błędu standardowego to pierwiastek z tej liczby.' },
    { value: Z2_ANSWER ** 2, message: 'To wygląda na kwadrat błędu (wariancję średniej). Na końcu wyciągnij pierwiastek.' },
  ],
  hints: [
    'Najpierw policz błąd tak, jakby populacja była nieskończona: odchylenie / pierwiastek z liczebności próby.',
    `Frakcja próbkowania = ${fmtInt(Z2.n)} / ${fmtInt(Z2.N)} = ${fmtNum(Z2_F, 4)}. Poprawka = pierwiastek z (1 − ${fmtNum(Z2_F, 4)}).`,
    `Błąd bez poprawki = ${fmtInt(Z2.sd)} / √${fmtInt(Z2.n)} = ${fmtInt(Z2.sd)} / ${fmtFixed(Math.sqrt(Z2.n), 2)} = ${fmtFixed(Z2_SE0, 4)} min. Poprawka = pierwiastek z (1 − ${fmtNum(Z2_F, 4)}) = √${fmtNum(1 - Z2_F, 4)} = ${fmtFixed(fpc(Z2.n, Z2.N), 3)}. Błąd = ${fmtFixed(Z2_SE0, 4)} × ${fmtFixed(fpc(Z2.n, Z2.N), 3)} = ${fmtFixed(shown(Z2_SE0, 4) * shown(fpc(Z2.n, Z2.N), 3), 3)} min.`,
  ],
  solution: [
    `błąd bez poprawki = odchylenie / pierwiastek z liczebności próby = ${fmtInt(Z2.sd)} / √${fmtInt(Z2.n)} = ${fmtFixed(Z2_SE0, 4)} min`,
    `frakcja próbkowania = ${fmtInt(Z2.n)} / ${fmtInt(Z2.N)} = ${fmtNum(Z2_F, 4)}`,
    `poprawka = pierwiastek z (1 − ${fmtNum(Z2_F, 4)}) = ${fmtFixed(fpc(Z2.n, Z2.N), 3)}`,
    `błąd standardowy = ${fmtFixed(Z2_SE0, 4)} × ${fmtFixed(fpc(Z2.n, Z2.N), 3)} = ${fmtFixed(shown(Z2_SE0, 4) * shown(fpc(Z2.n, Z2.N), 3), 3)} min`,
  ],
  explanation: `Próba to ${fmtPct(Z2_F)} populacji, więc poprawka zmniejsza błąd o ${fmtPct(1 - fpc(Z2.n, Z2.N))}: z ${fmtFixed(Z2_SE0, 3)} do ${fmtFixed(Z2_ANSWER, 3)} min.`,
  samples: { correct: fmtFixed(Z2_ANSWER, 3), wrong: fmtFixed(Z2_SE0, 3) },
};

// ───────────────────────────── zadanie 3: predykcja na scenie ─────────────────────────────

interface Z3State {
  time: Float64Array;
  idx: Uint16Array;
}

const Z3_RANGE = middleOf(distinctDistribution(Z3.N, Z3.draws));
const Z3_EXP = expectedDistinct(Z3.N, Z3.draws);
const Z3_MISS = shown(missChance(Z3.N, Z3.draws), 4);
/** Odsetek losowań, które są powtórkami (średnio). */
const Z3_REPEAT = 1 - Z3_EXP / Z3.draws;
/** Od tej liczby typ to nazwana pomyłka „każde losowanie to nowa sesja” (np. 190 albo 200). */
export const Z3_NAMED_MIN = Math.round(Z3.draws * 0.94);

const z3Demo: Demo<Z3State> = {
  params: [],
  init(env) {
    return { time: drawWorkshop(Z3.N, env.rng(STREAM_POP)).time, idx: drawWithReplacement(Z3.N, Z3.draws, env.rng(STREAM_TASK)) };
  },
  view(s) {
    let maxT = 0;
    for (let i = 0; i < s.time.length; i++) maxT = Math.max(maxT, s.time[i]);
    const d = distinctCount(s.idx);
    const cx = GRID.x0 + (GRID.pitch * GRID.cols) / 2;
    const cy = GRID.top - (GRID.pitch * GRID.cols) / 2;
    return {
      camera: { ...CAM_TASK, position: [cx, cy + 0.4, 30], target: [cx, cy + 0.4, 0], viewWidth: 12.4, viewHeight: 13.2 },
      actors: [
        { kind: 'blocks', id: 'populacja', shape: 'box', items: gridBlocks(s.time, maxT, hitCounts(s.idx, Z3.N), true), glowMinSize: 0.32 },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            label('tytul', [GRID.x0, GRID.top + 0.6, 0], `różne sesje: ${fmtInt(d)} z ${fmtInt(Z3.N)}`, { style: 'title', anchor: 'left', keepLit: true }),
            label('legenda', [GRID.x0, GRID.top - GRID.pitch * GRID.cols - 0.55, 0], 'niebieski = ani razu, lampka = więcej niż raz', { style: 'muted', anchor: 'left' }),
          ],
        },
      ],
      caption: `${fmtInt(Z3.draws)} losowań ze zwracaniem. Pomarańczowe klocki trafiły do próby, niebieskie ani razu.`,
    };
  },
  formulas(): LiveFormula[] {
    const v = shown(Z3.N * (1 - Z3_MISS), 1);
    return [
      {
        result: { label: 'oczekiwana liczba różnych sesji', value: v, text: fmtFixed(v, 1) },
        expr: [{ label: 'liczba sesji', value: Z3.N, text: fmtInt(Z3.N) }, '×', '(', '1', '−', { label: 'szansa, że sesja nie wypadnie ani razu', value: Z3_MISS, text: fmtFixed(Z3_MISS, 4) }, ')'],
        note: `Szansa, że sesja nie wypadnie ani razu = (${fmtInt(Z3.N - 1)}/${fmtInt(Z3.N)}) do potęgi ${fmtInt(Z3.draws)}. W ${fmtPct(MIDDLE_SHARE)} takich losowań różnych sesji jest od ${fmtInt(Z3_RANGE[0])} do ${fmtInt(Z3_RANGE[1])}.`,
      },
    ];
  },
};

const task3: Task = {
  kind: 'predykcja',
  id: '5.3-z3-pelna',
  title: 'Połowa populacji ze zwracaniem',
  prompt: `Losujemy ze zwracaniem ${fmtInt(Z3.draws)} razy z ${sesji(Z3.N)}. **Ile różnych sesji zobaczysz?**`,
  input: { type: 'number', min: 0, max: Z3.N, step: 1, format: (v) => sesji(v) },
  demo: z3Demo,
  hints: [
    'Wylosowana sesja wraca do puli. Czy każde losowanie musi trafić w nową sesję?',
    `Pomyśl o jednej sesji: przy każdym losowaniu omija ją szansa ${fmtInt(Z3.N - 1)}/${fmtInt(Z3.N)}. Ile wynosi szansa, że ominie ją każde z ${fmtInt(Z3.draws)} losowań?`,
    `Szansa ominięcia = (${fmtInt(Z3.N - 1)}/${fmtInt(Z3.N)}) do potęgi ${fmtInt(Z3.draws)} = ${fmtFixed(Z3_MISS, 4)}. Różnych sesji średnio ${fmtInt(Z3.N)} × (1 − ${fmtFixed(Z3_MISS, 4)}) = ${fmtFixed(shown(Z3.N * (1 - Z3_MISS), 1), 1)}.`,
  ],
  explanation: `Ze zwracaniem ${fmtInt(Z3.draws)} losowań daje średnio tylko ${fmtFixed(Z3_EXP, 1)} różnych sesji; ok. ${fmtPct(Z3_REPEAT)} losowań to powtórki. Bez zwracania ${fmtInt(Z3.draws)} losowań dałoby ${fmtInt(Z3.draws)} różnych sesji.`,
  reveal(answer, state) {
    const s = state as Z3State;
    const g = Math.round(Number(answer));
    const d = distinctCount(s.idx);
    const inRange = g >= Z3_RANGE[0] && g <= Z3_RANGE[1];
    const miss = Math.abs(g - d);
    // nazwana pomyłka: „każde losowanie to nowa sesja” (ok. tylu, ile losowań) — zawsze „daleko”, sprawdzana przed progami
    const named = g >= Z3_NAMED_MIN;
    const verdict = named ? 'daleko' : inRange || miss <= 8 ? 'trafione' : miss <= 25 ? 'blisko' : 'daleko';
    const range = `Rachunek: średnio ${fmtFixed(Z3_EXP, 1)}, w ${fmtPct(MIDDLE_SHARE)} losowań od ${fmtInt(Z3_RANGE[0])} do ${fmtInt(Z3_RANGE[1])}.`;
    let comment: string;
    if (named) comment = `Najczęstsza odpowiedź: przy ${fmtInt(Z3.draws)} losowaniach z ${fmtInt(Z3.N)} powtórki „prawie się nie zdarzają”. Ale każde kolejne losowanie ma coraz większą szansę trafić w już wylosowaną sesję: ok. ${fmtPct(Z3_REPEAT)} losowań to powtórki. ${range}`;
    else if (verdict === 'trafione') comment = `Dobrze. ${range}`;
    else if (g > d) comment = `Za dużo — powtórek jest więcej, niż podpowiada intuicja. ${range}`;
    else comment = `Za mało — większość losowań jednak trafia w nowe sesje. ${range}`;
    return { truthText: `${sesji(d)} (z ${fmtInt(Z3.N)})`, verdict, comment };
  },
  samples: { correct: Math.round(Z3_EXP), wrong: Z3.draws },
};

// ───────────────────────────── zadanie 4: kolejność ─────────────────────────────

const task4: Task = {
  kind: 'kolejnosc',
  id: '5.3-z4-kroki',
  title: 'Prosta próba losowa w praktyce',
  prompt: 'Ułóż kroki prostej próby losowej bez zwracania (w BigQuery albo w Pythonie) w dobrej kolejności.',
  items: [
    { id: 'operat', text: 'Ustal listę sesji, z której losujesz, i usuń z niej to, co do populacji nie należy (sesje testowe, duplikaty).', why: 'Losujesz z listy, więc lista musi pokrywać populację — inaczej nawet idealne losowanie da obciążony wynik.' },
    { id: 'tasuj', text: `Ustal i zapisz ziarno generatora (np. ${CODE_SEED}), potem przypisz każdej sesji losową liczbę albo przetasuj listę.`, why: 'Ziarno ustalone przed losowaniem pozwala odtworzyć dokładnie tę samą próbę; losowa kolejność daje każdemu zestawowi sesji tę samą szansę — to właśnie prosta próba losowa.' },
    { id: 'pierwsze', text: 'Weź pierwsze n sesji z przetasowanej listy.', why: 'Pierwsze n po tasowaniu to losowanie bez zwracania: żadna sesja nie trafi dwa razy.' },
    { id: 'szacunek', text: 'Policz oszacowanie (np. średni czas zadania) na wylosowanych sesjach.', why: 'Wynik liczysz dopiero na gotowej próbie — nie dobierasz sesji pod wynik.' },
    { id: 'blad', text: 'Policz błąd standardowy z poprawką na skończoną populację.', why: 'Samo oszacowanie nie mówi, jak bardzo może się mylić; błąd standardowy z poprawką mówi to przy każdej frakcji.' },
  ],
  hints: [
    'Najpierw musi być lista, z której losujesz, a na końcu — rachunek dokładności.',
    'Ziarno ustala się przed losowaniem: ziarno zapisane po fakcie nie odtworzy wyniku.',
    'Lista → ziarno i tasowanie → pierwsze n → oszacowanie → błąd standardowy z poprawką.',
  ],
  explanation: 'Typowa pomyłka: ziarno ustawione (albo zapisane) po losowaniu. Wtedy wyniku nie da się odtworzyć, a każdy, kto powtórzy analizę, dostanie inną próbę.',
  samples: { correct: ['operat', 'tasuj', 'pierwsze', 'szacunek', 'blad'], wrong: ['operat', 'pierwsze', 'tasuj', 'szacunek', 'blad'] },
};

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const Z5_YOU = fpc(Z5.n, Z5.N);
const Z5_OTHER = fpc(Z5.n, Z5.big);

const task5: Task = {
  kind: 'znajdz-blad',
  id: '5.3-z5-wniosek',
  title: 'Wniosek kolegi',
  prompt: 'Kolega opisał swoją próbę jednym zdaniem. Zaznacz fragmenty, które są błędne.',
  context: `Kolega ma ${fmtInt(Z5.n)} nagrań z ${sesji(Z5.N)} Warsztatu i porównuje się z zespołem, który ma ${fmtInt(Z5.n)} nagrań z ${sesji(Z5.big)}.`,
  segments: [
    { id: 's1', text: `Mamy ${fmtInt(Z5.n)} nagrań z ${fmtInt(Z5.N)} sesji,`, isError: false, why: 'Liczby z treści — tu nie ma błędu.' },
    { id: 's2', text: `to ${fmtPct(Z5.n / Z5.N)} wszystkich,`, isError: false, why: `Frakcja próbkowania: ${fmtInt(Z5.n)} / ${fmtInt(Z5.N)} = ${fmtNum(Z5.n / Z5.N, 4)}. Zgadza się.` },
    {
      id: 's3',
      text: `więc błąd jest ${fmtInt(Math.round(Z5.N / Z5.n))} razy mniejszy niż przy ${fmtInt(Z5.n)} nagraniach z ${fmtInt(Z5.big)} sesji,`,
      isError: true,
      why: `Przy tej samej liczebności błędy różnią się tylko poprawką: ${fmtFixed(Z5_YOU, 4)} wobec ${fmtFixed(Z5_OTHER, 4)}. Błąd jest mniejszy o ${fmtPct(1 - Z5_YOU / Z5_OTHER)}, a nie ${fmtInt(Math.round(Z5.N / Z5.n))} razy.`,
    },
    { id: 's4', text: 'wylosowaliśmy je funkcją `rng.choice(ids, 100)`.', isError: true, why: '`rng.choice` w numpy domyślnie losuje ze zwracaniem. Część nagrań trafi dwa razy, a poprawka przestaje działać. Potrzebne `replace=False`.' },
  ],
  correctReasoning: `Mamy ${fmtInt(Z5.n)} nagrań z ${fmtInt(Z5.N)} sesji, to ${fmtPct(Z5.n / Z5.N)} wszystkich, więc błąd standardowy jest o ok. ${fmtPct(1 - Z5_YOU / Z5_OTHER)} mniejszy niż przy ${fmtInt(Z5.n)} nagraniach z ${fmtInt(Z5.big)} sesji (poprawka ${fmtFixed(Z5_YOU, 4)} zamiast ${fmtFixed(Z5_OTHER, 4)}); losujemy \`rng.choice(ids, ${fmtInt(Z5.n)}, replace=False)\`.`,
  hints: [
    'Sprawdź osobno każdą liczbę i każde słowo „więc”. Czy ze zdania wcześniej naprawdę wynika to, co dalej?',
    'Przy tej samej liczebności próby błędy różnią się tylko poprawką na skończoną populację. Ile ona wynosi w obu przypadkach?',
    `Poprawki: pierwiastek z (1 − ${fmtNum(Z5.n / Z5.N, 4)}) = ${fmtFixed(Z5_YOU, 4)} i pierwiastek z (1 − ${fmtNum(Z5.n / Z5.big, 4)}) = ${fmtFixed(Z5_OTHER, 4)}. Stosunek ${fmtFixed(Z5_YOU, 4)} / ${fmtFixed(Z5_OTHER, 4)} = ${fmtFixed(shown(Z5_YOU, 4) / shown(Z5_OTHER, 4), 4)}, czyli ok. ${fmtPct(1 - Z5_YOU / Z5_OTHER)} mniej. A domyślne \`replace\` w \`rng.choice\` to \`True\`.`,
  ],
  explanation: `Błędne są dwa fragmenty: „${fmtInt(Math.round(Z5.N / Z5.n))} razy mniejszy” myli udział populacji z dokładnością, a \`rng.choice\` bez \`replace=False\` losuje ze zwracaniem.`,
  samples: { correct: ['s3', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [task1, task2, task3, task4, task5];
