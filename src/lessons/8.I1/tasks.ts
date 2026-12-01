/**
 * Lekcja 8.I1 — zadania: trzy stałe (fabryki szablonu karty) + predykcja i wybór.
 * Liczby zadań liczone tutaj z tych samych funkcji co w krokach (żadnych wyników na sztywno).
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Demo, Env, PredictTask, SceneSpec, Task } from '../../engine/types';
import {
  BATCH,
  BIAS_THRESHOLD,
  CHECK_DAYS,
  COHORT_N,
  DAY,
  DEFAULT_SEED_I1,
  LATER,
  LOSS_DAYS,
  LOSS_VALUES,
  STREAM_BATCH,
  STREAM_COHORT,
  WINDOW,
  cohortData,
  kmAt,
  kmTable,
  kmTest,
  lossRatesFor,
  naiveDropped,
  naiveLost,
  observe,
  pointAt,
  trueSurvival,
  type Survival,
} from './model';
import { curve, frameOf, lifelines, SOLO_CURVE, SOLO_LIFE } from './scene';

// ───────────────────────────── stałe 1: Kaplan–Meier ręcznie ─────────────────────────────

export const T1: Survival = { times: [1, 2, 3, 4, 4, 6, 8, 9], events: [1, 0, 1, 1, 0, 1, 0, 0] };
export const T1_DAY = 5;
const t1rows = kmTable(T1).filter((r) => r.time <= T1_DAY);
export const T1_ANSWER = kmAt(T1, T1_DAY);
const t1list = fmtList(T1.times.map((t, i) => `${fmtInt(t)}${T1.events[i] === 0 ? '+' : ''}`));
/** Pomyłka: urwanie liczone przed odejściem w tym samym dniu (urwani przesunięci minimalnie wcześniej). */
export const T1_CENSOR_FIRST = kmAt({ times: T1.times.map((t, i) => (T1.events[i] === 0 ? t - 1e-9 : t)), events: T1.events }, T1_DAY);
/** Pomyłka: urwany w dniu 2 nie wypada z narażonych (jakby grał do końca). */
export const T1_KEEP = kmAt({ times: T1.times.map((t, i) => (i === 1 ? 100 : t)), events: T1.events }, T1_DAY);

const byHand = byHandTask({
  id: '8.I1-z1',
  title: 'Kaplan–Meier ręcznie',
  prompt: `${fmtInt(T1.times.length)} graczy Tarasu, dni do odejścia („+” = obserwacja urwana): ${t1list}. Jaki odsetek przetrwał ${fmtInt(T1_DAY)} dni według Kaplana–Meiera? Podaj ułamek z trzema miejscami.`,
  result: kmTest(T1, T1_DAY),
  answer: T1_ANSWER,
  digits: 3,
  tolerance: 0.005,
  solution: [
    ...t1rows.map((r, k) => {
      const prev = k === 0 ? 1 : t1rows[k - 1].survival;
      const head = `Dzień ${fmtInt(r.time)}: narażonych ${fmtInt(r.atRisk)}, odeszło ${fmtInt(r.events)}`;
      return k === 0
        ? `${head} → szansa = 1 − ${fmtInt(r.events)} / ${fmtInt(r.atRisk)} = ${fmtFixed(r.survival, 3)}.`
        : `${head} → odsetek = ${fmtFixed(prev, 3)} × ${fmtInt(r.atRisk - r.events)} / ${fmtInt(r.atRisk)} = ${fmtFixed(r.survival, 3)}.`;
    }),
    `W dniu ${fmtInt(T1_DAY)} nikt nie odszedł, więc odsetek zostaje ${fmtFixed(T1_ANSWER, 3)}. W dniu ${fmtInt(t1rows[2].time)} odejście liczymy przed urwaniem, więc urwany tego dnia jest jeszcze wśród narażonych.`,
  ],
  mistakes: [
    { value: naiveLost(T1, T1_DAY).value, message: 'Urwanych policzono jak odejścia. Urwany gracz nie odszedł — przetrwał do swojego dnia.' },
    { value: naiveDropped(T1, T1_DAY).value, message: 'Urwanych wyrzucono. Tracimy wtedy informację, że przetrwali pierwsze dni.' },
    { value: T1_CENSOR_FIRST, message: `W dniu ${fmtInt(t1rows[2].time)} urwanie policzono przed odejściem. Umowa: najpierw odejście, potem urwanie — urwany tego dnia jest jeszcze narażony.` },
    { value: T1_KEEP, message: `Urwany w dniu ${fmtInt(T1.times[1])} został wśród narażonych w kolejnych dniach. Po swoim dniu znika z mianownika.` },
  ],
  hints: [
    'W każdym dniu z odejściem narażeni to ci, których linia sięga co najmniej do tego dnia.',
    `Dzień ${fmtInt(t1rows[0].time)}: 1 − ${fmtInt(t1rows[0].events)} / ${fmtInt(t1rows[0].atRisk)} = ${fmtFixed(t1rows[0].survival, 3)}; dzień ${fmtInt(t1rows[1].time)}: odsetek spada do ${fmtFixed(t1rows[1].survival, 3)}.`,
    `${fmtFixed(t1rows[1].survival, 3)} × ${fmtInt(t1rows[2].atRisk - t1rows[2].events)} / ${fmtInt(t1rows[2].atRisk)} = ${fmtFixed(t1rows[2].survival, 3)}.`,
  ],
  explanation: 'Każdy dzień z odejściem mnoży odsetek przez (narażeni − odeszli) / narażeni. Urwani zmniejszają liczbę narażonych dopiero po swoim dniu i nie robią schodka.',
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const findError = findErrorTask({
  id: '8.I1-z2',
  context: 'Notatka analityka o retencji nowych graczy po premierze buildu.',
  segments: [
    { text: 'Graczy, którzy jeszcze grają, wyrzuciłem, bo nie znamy ich wyniku.', isError: true, why: 'Wyrzucenie zaniża wynik: ci gracze przetrwali do swojego dnia i Kaplan–Meier liczy ich wśród narażonych do tej chwili.' },
    { text: `Odsetek w dniu ${fmtInt(DAY)} podaję z przedziałem i liczbą narażonych.`, isError: false, why: 'Dobrze: przedział mówi o niepewności, a liczba narażonych pokazuje, ilu graczy stoi za odczytem.' },
    { text: 'Gracze z nowym SDK, który gubi logi po awarii, też są w danych jako urwani — to bez znaczenia.', isError: true, why: 'Urwanie zależne od ryzyka odejścia łamie założenie krzywej: odchodzący znikają jako „urwani” i krzywa jest zawyżona.' },
    { text: 'W dniu, w którym ktoś odszedł i ktoś się urwał, najpierw liczę odejście.', isError: false, why: 'Dobrze: to zwykła umowa — urwany w tym dniu jest jeszcze wśród narażonych.' },
  ],
  correctReasoning: 'Urwanych graczy zostawiamy wśród narażonych do ich dnia, a dane z SDK gubiącym logi po awarii trzeba naprawić albo wyłączyć — takie urwania nie są niewinne. Reszta notatki jest poprawna.',
  hints: ['Co wiemy o graczu, którego obserwacja się urwała?', 'Kiedy urwanie jest niewinne, a kiedy wiąże się z odejściem?', 'Błędne są zdania o wyrzuceniu grających i o SDK gubiącym logi.'],
  explanation: 'Dwa błędy: wyrzucenie urwanych (zaniża krzywą) i zgoda na urwania powiązane z odejściem (zawyżają krzywą).',
});

// ───────────────────────────── stałe 3: złam niezależność urwań ─────────────────────────────

const TRUTH7 = trueSurvival(DAY);
const lossBias = (env: Env): number[] => lossRatesFor(env.seed, () => env.rng(STREAM_BATCH)).map((v) => v - TRUTH7);

const breakAssumption = breakAssumptionTask({
  id: '8.I1-z3',
  title: 'Złam niezależność urwań',
  prompt: `Część odchodzących przestaje wysyłać telemetrię od 0 do ${fmtInt(LOSS_DAYS)} dni przed odejściem (awaria i utrata logów), więc w danych wyglądają na urwanych. Znajdź **najmniejszy** odsetek takich odejść, przy którym krzywa w dniu ${fmtInt(DAY)} zawyża przetrwanie średnio o więcej niż ${fmtInt(BIAS_THRESHOLD * 100)} punktów procentowych.`,
  intro: `Każde ustawienie to ${fmtInt(BATCH)} kohort po ${fmtInt(COHORT_N)} graczy na tych samych liczbach losowych. Słupek: o ile punktów procentowych średni odsetek z krzywej w dniu ${fmtInt(DAY)} przewyższa prawdę (${fmtPct(TRUTH7, 1)}). Liczba na słupku to punkty procentowe ponad prawdę, nie odsetek graczy.`,
  param: { id: 'utrata', label: 'odejść z utratą logów', values: LOSS_VALUES, format: (v) => fmtPct(v) },
  rates: lossBias,
  threshold: BIAS_THRESHOLD,
  pick: 'smallest',
  expected: 0.2,
  worlds: BATCH,
  rateName: `zawyżenie w dniu ${fmtInt(DAY)} (w punktach procentowych)`,
  readouts: (value, env) => {
    const k = LOSS_VALUES.indexOf(value);
    const avg = lossRatesFor(env.seed, () => env.rng(STREAM_BATCH))[k];
    return [
      { label: `średni odsetek w dniu ${fmtInt(DAY)}`, text: fmtPct(avg, 1), value: avg },
      { label: 'prawda (z generatora)', text: fmtPct(TRUTH7, 1), value: TRUTH7 },
    ];
  },
  hints: [
    `Przy ${fmtPct(LOSS_VALUES[0])} zawyżenia nie ma — urwania są wtedy niewinne.`,
    'Odchodzący z utratą logów znikają jako „urwani”, więc ich odejście nie robi schodka; im ich więcej, tym wyżej krzywa.',
    `Przejście przez próg leży między ${fmtPct(LOSS_VALUES[1])} a ${fmtPct(LOSS_VALUES[2])}.`,
  ],
  explanation: 'Kaplan–Meier zakłada, że urwany ma takie same widoki na przetrwanie jak ci, którzy zostali w danych. Gdy urwanie zapowiada odejście, krzywa nie widzi części odejść i zawyża przetrwanie — tym bardziej, im częściej logi giną.',
});

// ───────────────────────────── 4: predykcja — eksport 30 dni później ─────────────────────────────

interface LaterState {
  later: boolean;
  now: Survival;
  next: Survival;
}
const CAM = flatCamera(20, 14);
const soloFrame = frameOf(SOLO_LIFE, SOLO_CURVE, WINDOW + LATER);
function laterView(s: LaterState): SceneSpec {
  const shown = s.later ? s.next : s.now;
  return {
    camera: CAM,
    actors: [...lifelines(soloFrame, shown), ...curve(soloFrame, shown, { band: true, mark: DAY })],
    caption: s.later ? `Eksport ${fmtInt(LATER)} dni później: wszyscy obserwowani dłużej.` : 'Eksport z dziś.',
  };
}
const laterNums = (s: LaterState) => ({ km0: kmAt(s.now, DAY), km1: kmAt(s.next, DAY), lost0: naiveLost(s.now).value, lost1: naiveLost(s.next).value });
const laterDemo: Demo<LaterState> = {
  params: [{ id: 'later', label: `eksport ${fmtInt(LATER)} dni później`, kind: 'toggle', default: false }],
  init: (env) => {
    const raw = cohortData(env.seed, env.rng(STREAM_COHORT)).raw;
    return { later: Boolean(env.params.later), now: observe(raw), next: observe(raw, WINDOW + LATER) };
  },
  view: laterView,
  readouts: (s) => {
    const k = laterNums(s);
    return [
      { label: 'Kaplan–Meier, eksport dziś', text: fmtPct(k.km0, 1), value: k.km0, strong: true },
      { label: 'Kaplan–Meier, eksport później', text: fmtPct(k.km1, 1), value: k.km1, strong: true },
      { label: 'arkusz „urwany = odszedł”, dziś', text: fmtPct(k.lost0, 1), value: k.lost0 },
      { label: 'arkusz „urwany = odszedł”, później', text: fmtPct(k.lost1, 1), value: k.lost1 },
    ];
  },
  intro: 'Przełącz dzień eksportu: zmienia się długość obserwacji, nie gracze.',
};

const predictLater: PredictTask = {
  kind: 'predykcja',
  id: '8.I1-z4',
  title: 'Eksport miesiąc później',
  prompt: `Ta sama kohorta, ale eksport robimy ${fmtInt(LATER)} dni później (wszyscy obserwowani dłużej). Jak zmieni się odsetek w dniu ${fmtInt(DAY)} według Kaplana–Meiera?`,
  input: {
    type: 'choice',
    options: [
      { id: 'wzrosnie', text: 'wyraźnie wzrośnie — więcej danych' },
      { id: 'spadnie', text: 'wyraźnie spadnie' },
      { id: 'stala', text: 'prawie się nie zmieni' },
    ],
  },
  hints: [`Co szacuje krzywa w dniu ${fmtInt(DAY)} — przy krótkim i przy długim eksporcie?`, 'Urwani byli liczeni uczciwie do swojego dnia; dłuższa obserwacja dokłada informacji, ale nie zmienia celu.', 'Kaplan–Meier szacuje tę samą wielkość; zmienia się głównie szerokość przedziału. Arkusz „urwany = odszedł” rośnie, bo ubywa urwanych.'],
  explanation: 'Krzywa Kaplana–Meiera już przy krótkim eksporcie szacuje przetrwanie bez obciążenia — dłuższa obserwacja tylko zwęża przedział. Arkusz „urwany = odszedł” jest zaniżony tym bardziej, im więcej urwanych, więc przy późniejszym eksporcie wyraźnie rośnie.',
  reveal: (answer, state) => {
    const k = laterNums(state as LaterState);
    const truthText = `prawie się nie zmieni: ${fmtPct(k.km0, 1)} → ${fmtPct(k.km1, 1)}`;
    const sheetLine = `Arkusz „urwany = odszedł” w tym czasie: ${fmtPct(k.lost0, 1)} → ${fmtPct(k.lost1, 1)}.`;
    const sameLine = `Po późniejszym eksporcie każdy gracz jest obserwowany co najmniej ${fmtCount(LATER, 'dzień', 'dni', 'dni')}, więc nikt nie jest urwany przed dniem ${fmtInt(DAY)} i arkusz oraz krzywa liczą wtedy dokładnie to samo.`;
    if (answer === 'stala') return { truthText, verdict: 'trafione', comment: `Tak: krzywa szacuje tę samą wielkość, dłuższa obserwacja zwęża tylko przedział. ${sheetLine} ${sameLine}` };
    if (answer === 'wzrosnie') return { truthText, verdict: 'daleko', comment: `Więcej danych to węższy przedział, nie inny wynik — urwani byli już liczeni uczciwie. Rośnie za to arkusz naiwny. ${sheetLine} ${sameLine}` };
    return { truthText, verdict: 'daleko', comment: `Nowe odejścia po dawnym eksporcie dotyczą głównie późniejszych dni, a w dniu ${fmtInt(DAY)} krzywa była już nieobciążona. ${sheetLine} ${sameLine}` };
  },
  demo: laterDemo,
  samples: { correct: 'stala', wrong: 'wzrosnie' },
};

// ───────────────────────────── 5: wybór — co napisać w raporcie ─────────────────────────────

const DEF = cohortData(DEFAULT_SEED_I1, makeEnv(DEFAULT_SEED_I1, {}).rng(STREAM_COHORT)).cohort;
const P7 = pointAt(DEF, DAY);
const LAST_DAY = CHECK_DAYS[CHECK_DAYS.length - 1];
const PL = pointAt(DEF, LAST_DAY);
const WEEKS = LAST_DAY / DAY;
const range = (p: { lower: number; upper: number }): string => `${fmtPct(p.lower)} – ${fmtPct(p.upper)}`;

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.I1-z5',
  title: 'Co napisać w raporcie?',
  prompt: `Krzywa Kaplana–Meiera kohorty: dzień ${fmtInt(DAY)} — ${fmtPct(P7.survival)} (przedział ${range(P7)}, narażonych ${fmtInt(P7.atRisk)}), dzień ${fmtInt(LAST_DAY)} — ${fmtPct(PL.survival)} (przedział ${range(PL)}, narażonych ${fmtInt(PL.atRisk)}). Co napisać w raporcie?`,
  options: [
    { id: 'a', text: `Tydzień zostaje ok. ${fmtPct(P7.survival)} (${range(P7)}); po ${fmtInt(WEEKS)} tygodniach wynik jest bardzo niepewny (${range(PL)}, ${fmtInt(PL.atRisk)} narażonych).`, correct: true, why: 'Tak: odczyt z przedziałem tam, gdzie narażonych jest dużo, i wyraźne zastrzeżenie w ogonie.' },
    { id: 'b', text: `Po ${fmtInt(WEEKS)} tygodniach zostaje ${fmtPct(PL.survival)}.`, correct: false, why: `Kusi, bo to liczba z krzywej. Ale za nią stoi ${fmtInt(PL.atRisk)} narażonych, a przedział jest szeroki — bez niego liczba udaje pewność.` },
    { id: 'c', text: `${fmtPct(1 - P7.survival)} odchodzi w pierwszym tygodniu, więc mediana to ${fmtInt(DAY)} dni.`, correct: false, why: 'Kusi, bo to prawie połowa. Ale mediana to pierwszy dzień, w którym krzywa spada do połowy lub niżej — trzeba ją odczytać z krzywej, a nie zaokrąglić z jednego dnia.' },
    { id: 'd', text: 'Średni czas w grze to średnia z dni w danych.', correct: false, why: 'Kusi, bo to prosty rachunek. Ale czasy urwanych są za krótkie — gracze grają dalej — więc taka średnia jest zaniżona.' },
  ],
  hints: ['Gdzie krzywa stoi na wielu graczach, a gdzie na garstce?', 'Mediana i średnia z urwanymi czasami wymagają krzywej, nie prostego rachunku.', `Poprawna odpowiedź podaje przedziały i liczbę narażonych w dniu ${fmtInt(LAST_DAY)}.`],
  explanation: 'Raport podaje odsetek z przedziałem i liczbą narażonych; ogon krzywej opisuje ostrożnie. Medianę czytamy z krzywej, a średniej z urwanych czasów nie liczymy wprost.',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictLater, choice];
export const TASK_ORDER = ['8.I1-z1', '8.I1-z2', '8.I1-z3', '8.I1-z4', '8.I1-z5'];
