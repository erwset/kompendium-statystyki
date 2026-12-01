import { fmtCount, fmtFixed, fmtSigned } from '../../engine/format';
import type { Demo, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { CACHE_FX, EFFECT, RESTART_FX, STREAM_TASK, T0, TASK2_CFG, TASK2_TRUTH, TASK2_W, W_QUICK, drawWorld, rdFit, rnd, task2Verdict } from './model';
import { F_TASK, LOOK0, chartScene, domainOf } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const days = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');

// ── zadanie 1: przesunięcie od trendu (Tunel) ──
export const Z1 = { trend: 0.02, w: 21, effect: -0.3 };
const shift = rnd(Z1.trend * Z1.w, 2), z1Answer = rnd(Z1.effect + shift, 2);
const z1: NumericTask = {
  kind: 'liczbowe', id: '11.10-z1', title: 'Wynik porównania okien przy trendzie', unit: 's',
  prompt: `Czas ładowania Tunelu rośnie o ${f2(Z1.trend)} s dziennie. Porównujemy średnią z ${days(Z1.w)} po zmianie ze średnią z ${days(Z1.w)} przed. Prawdziwy efekt zmiany: ${f2(Z1.effect)} s. **Jaki wynik pokaże to porównanie (średnia po − średnia przed)?**`,
  answer: z1Answer, tolerance: 0.01, answerText: `${f2(z1Answer)} s`,
  mistakes: [
    { value: rnd(Z1.effect - shift, 2), tolerance: 0.005, message: 'Trend wchodzi do wyniku ze znakiem plus: okno „po” leży później, więc ma wyższy poziom trendu, a nie niższy.' },
    { value: rnd(Z1.effect + Z1.trend * (Z1.w / 2), 2), tolerance: 0.005, message: 'Odstęp środków okien to cała szerokość okna, nie jej połowa: jedno okno leży przed progiem, drugie po nim.' },
    { value: Z1.effect, tolerance: 0.005, message: 'To sam prawdziwy efekt. Porównanie dostaje do niego jeszcze przesunięcie od trendu.' },
    { value: shift, tolerance: 0.005, message: 'To samo przesunięcie od trendu. Do niego trzeba jeszcze dodać prawdziwy efekt.' },
  ],
  hints: [
    'O ile dni od siebie leżą środki dwóch okien?',
    `przesunięcie od trendu = tempo zmian × odstęp środków okien = ${f2(Z1.trend)} × ${Z1.w} = ${f2(shift)} s`,
    `wynik = prawdziwy efekt + przesunięcie = ${f2(Z1.effect)} + ${f2(shift)} = ${f2(z1Answer)} s`,
  ],
  solution: [
    `przesunięcie od trendu = tempo zmian × odstęp środków okien = ${f2(Z1.trend)} × ${Z1.w} = ${f2(shift)} s`,
    `wynik = prawdziwy efekt + przesunięcie = ${f2(Z1.effect)} + ${f2(shift)} = ${f2(z1Answer)} s`,
  ],
  explanation: `Porównanie dwóch okien przy trendzie pokazuje efekt plus trend: środki okien dzieli ${days(Z1.w)}, więc trend dokłada ${f2(shift)} s. Przy ujemnym efekcie wynik może wyjść dodatni, czyli wskazać pogorszenie tam, gdzie była poprawa.`,
  samples: { correct: f2(z1Answer), wrong: f2(Z1.effect) },
};

// ── zadanie 2: restart serwera w dniu progu ──
interface T2State { y: number[] }
const t2Demo: Demo<T2State> = {
  params: [],
  init: (env) => ({ y: drawWorld(TASK2_CFG, env.rng(STREAM_TASK)) }),
  view: (s) => chartScene(F_TASK, { y: s.y, t0: T0, domain: domainOf(s.y), axis: 'czas ładowania [s]', unit: 's', digits: 2, threshold: 'nowa kompresja i restart', panel: null, sim: null, weekends: false },
    { ...LOOK0, w: TASK2_W, win: 1, dim: 1 }, { caption: `Jeden taki szereg. Pasy to okno ${days(TASK2_W)} po obu stronach progu; dni poza nim są przygaszone.` }),
};
const z2: PredictTask = {
  kind: 'predykcja', id: '11.10-z2', title: 'Skok przy restarcie serwera',
  prompt: `Ustawienia z piaskownicy: metoda „proste po obu stronach”, przełącznik „restart serwera w dniu progu” (${f2(RESTART_FX)} s od dnia ${T0}), prawdziwy efekt kompresji ${f2(EFFECT)} s, okno ${days(TASK2_W)}. Na scenie jeden taki szereg. **Jaki skok pokaże okno ${days(TASK2_W)}?**`,
  input: { type: 'number', min: -1.5, max: 0.5, step: 0.01, unit: 's', format: (v) => `${f2(v)} s` },
  hints: [
    `Co jeszcze zmieniło się w dniu ${T0} i czy proste to zauważą?`,
    'Proste po obu stronach mierzą jeden skok: sumę wszystkiego, co zmieniło się w dniu progu.',
    `${f2(EFFECT)} − ${f2(Math.abs(RESTART_FX))} = ${f2(TASK2_TRUTH)} s, plus szum dni`,
  ],
  explanation: 'Dwa zdarzenia w tym samym dniu są dla każdej metody czasowej jednym skokiem. Rozdzielić je może tylko grupa porównawcza, w której nie było kompresji, ale był restart (lekcja 11.8).',
  demo: t2Demo,
  reveal: (answer, state) => {
    const g = Number(answer), verdict = task2Verdict(g), jump = rdFit((state as T2State).y, TASK2_W).jump;
    const comment = verdict === 'trafione'
      ? `Tak. Rachunek bez szumu daje ${f2(TASK2_TRUTH)} s; w tym losowaniu szum dni przesuwa wynik do ${fmtSigned(jump, 2)} s, ale zgodność z rachunkiem się liczy. Restart wszedł w skok razem z kompresją.`
      : Math.abs(g - EFFECT) < Math.abs(g - TASK2_TRUTH)
        ? `${f2(EFFECT)} s to sam efekt kompresji. Wąskie okno go nie oddziela: restart serwera w tym samym dniu wchodzi w skok razem z kompresją.`
        : `Kierunek dobry, ale rachunek jest prosty: skok to suma efektu kompresji i restartu, ${f2(EFFECT)} − ${f2(Math.abs(RESTART_FX))} = ${f2(TASK2_TRUTH)} s.`;
    return { truthText: `${fmtSigned(TASK2_TRUTH, 2)} s bez szumu (w tym losowaniu ${fmtSigned(jump, 2)} s)`, verdict, comment };
  },
  samples: { correct: TASK2_TRUTH, wrong: EFFECT },
};

// ── zadanie 3: kiedy wąskie okno wystarczy ──
const z3: MethodTask = {
  kind: 'dobierz-metode', id: '11.10-z3', title: 'Czy wąskie okno wystarczy',
  prompt: 'Dla każdego scenariusza zdecyduj, czy porównanie „tuż przed, tuż po” w wąskim oknie (z prostymi po obu stronach progu) wystarczy, czy zawiedzie.',
  options: [{ id: 'wystarczy', label: 'wąskie okno wystarczy' }, { id: 'zawiedzie', label: 'wąskie okno zawiedzie' }],
  scenarios: [
    { id: 'a', text: 'Czas ładowania rośnie powoli i równo. Zmianę na serwerze wdrożono w nocy z niedzieli na poniedziałek i tego dnia nic innego się nie zmieniło.', correct: 'wystarczy', why: 'Trend jest powolny i równy, więc proste w wąskim oknie go zjedzą, a w dniu progu wydarzyła się tylko badana zmiana.' },
    { id: 'b', text: 'Wdrożenie wchodzi w poniedziałek razem z nową wersją sterowników.', correct: 'zawiedzie', why: 'To zdarzenie współbieżne: oba skutki wchodzą w ten sam skok i żadna szerokość okna ich nie rozdzieli.' },
    { id: 'c', text: `Po zmianie przez ${days(CACHE_FX.length)} klienci przebudowują pamięć podręczną i ładowanie jest dłuższe.`, correct: 'zawiedzie', why: 'To zjawisko przejściowe: wąskie okno bierze je za efekt. Pomoże pominięcie tych dni, o ile zdecydujemy o tym z góry.' },
    { id: 'd', text: `Metryka ma silny rytm tygodnia, a okno ${days(W_QUICK)} leży wokół poniedziałkowego progu.`, correct: 'zawiedzie', why: 'Trzy dni przed to piątek, sobota i niedziela, trzy po to poniedziałek, wtorek i środa: okno porównuje weekend z dniami roboczymi. Rytm trzeba najpierw odjąć albo wziąć okna z pełnych tygodni.' },
  ],
  hints: [
    'Zapytaj, co dzieje się w dniu progu i tuż po nim, nie tylko co dzieje się wolno.',
    'Wąskie okno z prostymi zjada powolny trend, ale nie rozdzieli dwóch rzeczy w jednym dniu ani nie pozna zjawiska, które mija samo.',
    'Scenariusz a: wystarczy (powolny trend i nic więcej). Scenariusze b, c i d: zawiedzie (zdarzenie w tym samym dniu, zjawisko przejściowe, rytm tygodnia).',
  ],
  explanation: 'Wąskie okno chroni przed zjawiskami powolnymi. Nie chroni przed niczym, co dzieje się dokładnie w dniu progu albo tuż po nim, ani przed rytmem, który okno widzi tylko we fragmencie.',
  samples: { correct: { a: 'wystarczy', b: 'zawiedzie', c: 'zawiedzie', d: 'zawiedzie' }, wrong: { a: 'zawiedzie', b: 'wystarczy', c: 'wystarczy', d: 'wystarczy' } },
};

export const tasks: Task[] = [z1, z2, z3];
