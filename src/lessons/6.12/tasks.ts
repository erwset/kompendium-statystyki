/**
 * Lekcja 6.12 — cztery zadania ze specyfikacji:
 *   1. studium: nowy build Tarasu, słabe i mocne przekonanie (dwa liczbowe + wybór),
 *   2. manipulacja: najmniejsza liczba sesji, przy której mocne przekonanie daje szansę > 5% co najmniej 90%,
 *   3. znajdź błąd: raport po 4 awariach na 50 sesji,
 *   4. liczbowe: 3 awarie na 100 sesji, przekonanie 100 wirtualnych sesji z 6%.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Task } from '../../engine/types';
import {
  CHANCE_GOAL,
  K,
  LEVEL,
  N,
  N_MID,
  STRONG_V,
  OLD,
  PRIORS,
  TASK_LAST,
  TASK_MANIP,
  TASK_STUDY,
  WEAK_V,
  chanceAbove,
  crashesAt,
  minSessions,
  posteriorOf,
  priorOf,
  roundTo,
  summarize,
  weightedMean,
  wilson,
} from './model';
import { CAM_SMALL, SINGLE, SMALL_HEAD, awarii, betaText, ch3, chartActors, legendLabels, pct2, scaleFor, sesji } from './scene';

const p2 = (x: number): string => `${fmtFixed(x, 2)}%`;
const n2 = (x: number): string => fmtNum(x, 2);

// ───────────────────────────── zadanie 1: studium ─────────────────────────────

const T = TASK_STUDY;
const WEAK = priorOf(T.old, T.weak);
const STRONG = priorOf(T.old, T.strong);
const ANS_A = weightedMean(T.weak, T.old, T.k, T.n) * 100;
const ANS_B = weightedMean(T.strong, T.old, T.k, T.n) * 100;
const RATE = (T.k / T.n) * 100;
const PLAIN = ((T.old + T.k / T.n) / 2) * 100;
const CH_WEAK = chanceAbove(posteriorOf(WEAK, T.k, T.n), T.old);
const CH_STRONG = chanceAbove(posteriorOf(STRONG, T.k, T.n), T.old);

// ───────────────────────────── zadanie 2: manipulacja ─────────────────────────────

interface ManipState {
  n: number;
}
const chanceAt = (n: number): number => chanceAbove(posteriorOf(PRIORS.mocne, crashesAt(n), n), OLD);
const MIN_STRONG = minSessions(PRIORS.mocne, TASK_MANIP.step);
const MIN_FLAT = minSessions(PRIORS.plaskie, TASK_MANIP.step);
const MIN_WEAK = minSessions(PRIORS.slabe, TASK_MANIP.step);
const BEFORE = MIN_STRONG - TASK_MANIP.step;
const okAt = (n: number): boolean => chanceAt(n) >= CHANCE_GOAL && (n - TASK_MANIP.step < TASK_MANIP.min || chanceAt(n - TASK_MANIP.step) < CHANCE_GOAL);
const postText = (n: number): string => betaText(posteriorOf(PRIORS.mocne, crashesAt(n), n));

const manipDemo: Demo<ManipState> = {
  params: [
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: TASK_MANIP.min, min: TASK_MANIP.min, max: TASK_MANIP.max, step: TASK_MANIP.step, format: (v) => fmtInt(v) },
  ],
  intro: `Mocne przekonanie wstępne ${betaText(PRIORS.mocne)}; awarie to zawsze ${fmtPct(K / N)} sesji.`,
  init: (env) => {
    const v = env.params.n;
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.min(TASK_MANIP.max, Math.max(TASK_MANIP.min, Math.round(v / TASK_MANIP.step) * TASK_MANIP.step)) : TASK_MANIP.min;
    return { n };
  },
  view(s): SceneSpec {
    const r = summarize(PRIORS.mocne, crashesAt(s.n), s.n);
    const c = chartActors({ id: 'g', y0: SINGLE.y0, h: SINGLE.h, yMax: scaleFor(r.post, r.prior), prior: r.prior, post: r.post, fill: true, chanceText: `szansa > ${fmtPct(OLD)}: ${ch3(r.chance)}`, xLabels: true, yTitle: 'gęstość', under: true });
    return {
      camera: CAM_SMALL,
      actors: [
        ...c.actors,
        {
          kind: 'labels',
          id: 'etykiety',
          items: [
            { key: 'tytul', pos: [-10.6, SMALL_HEAD, 0], text: `dane: ${awarii(r.k)} w ${fmtCountCase(r.n, 'sesji', 'sesjach')}; ${betaText(r.prior)} → ${betaText(r.post)}`, style: 'title', anchor: 'left', keepLit: true },
            ...legendLabels(true, true),
            ...c.labels,
          ],
        },
      ],
      caption: `Wypełnione pole pod pomarańczową krzywą na prawo od ${fmtPct(OLD)}: szansa, że odsetek awarii nowego buildu przekracza ${fmtPct(OLD)}.`,
    };
  },
  readouts: (s): Readout[] => [{ label: `szansa, że odsetek > ${fmtPct(OLD)}`, text: ch3(chanceAt(s.n)), value: roundTo(chanceAt(s.n), 3), tag: 'pole', strong: true }],
};

// ───────────────────────────── zadanie 3: znajdź błąd ─────────────────────────────

const FLAT = summarize(PRIORS.plaskie, K, N);
const STR = summarize(PRIORS.mocne, K, N);
const W = wilson(K, N);
const r1 = (ci: [number, number]): string => `${fmtFixed(ci[0] * 100, 1)}–${fmtPct(ci[1], 1)}`;

// ───────────────────────────── zadanie 4 ─────────────────────────────

const L = TASK_LAST;
const L_A = L.v * L.mean;
const ANS_4 = weightedMean(L.v, L.mean, L.k, L.n) * 100;

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '6.12-z1',
    title: 'Nowy build Tarasu: słabe czy mocne przekonanie?',
    intro: `Nowy build Tarasu: ${awarii(T.k)} w ${fmtCountCase(T.n, 'sesji', 'sesjach')} (${fmtPct(T.k / T.n)}). Stary build miał ${fmtPct(T.old)} awarii. Jak zmieni się wynik przy słabym i przy mocnym przekonaniu wstępnym?`,
    prompt: 'Policz średnią przekonania zaktualizowanego dla dwóch przekonań wstępnych i oceń, przy którym szansa przekroczenia progu będzie większa.',
    hints: [
      'Każde źródło wiedzy waży tyle sesji, ile za nim stoi.',
      'Wirtualne awarie = wirtualne sesje × średnia przed. Potem a = wirtualne awarie + awarie, a + b = wirtualne sesje + sesje.',
      `Słabe: (${fmtInt(T.weak)} × ${n2(T.old)} + ${fmtInt(T.k)}) / (${fmtInt(T.weak)} + ${fmtInt(T.n)}) = ${n2(WEAK.a + T.k)} / ${fmtInt(T.weak + T.n)} = ${p2(ANS_A)}. Mocne: (${fmtInt(T.strong)} × ${n2(T.old)} + ${fmtInt(T.k)}) / (${fmtInt(T.strong)} + ${fmtInt(T.n)}) = ${n2(STRONG.a + T.k)} / ${fmtInt(T.strong + T.n)} = ${p2(ANS_B)}.`,
    ],
    explanation: `Słabe przekonanie daje średnią ${p2(ANS_A)} i szansę ${ch3(CH_WEAK)}, że odsetek > ${fmtPct(T.old)}; mocne — ${p2(ANS_B)} i ${ch3(CH_STRONG)}. Wynik raportu zależy od wyboru przekonania, więc trzeba go podać i uzasadnić.`,
    stages: [
      {
        kind: 'liczbowe',
        id: '6.12-z1a',
        title: 'Słabe przekonanie',
        prompt: `Słabe przekonanie wstępne: ${fmtInt(T.weak)} wirtualnych sesji ze średnią ${fmtPct(T.old)}. **Jaka jest średnia przekonania zaktualizowanego (w %)?**`,
        answer: ANS_A,
        tolerance: 0.05,
        unit: '%',
        answerText: p2(ANS_A),
        mistakes: [
          { value: RATE, message: 'To sam odsetek z danych. Przekonanie wstępne też głosuje — dodaj jego wirtualne sesje i awarie.' },
          { value: PLAIN, message: 'To zwykła średnia dwóch odsetków, bez wag. Każdy głos waży tyle sesji, ile za nim stoi.' },
        ],
        solution: [
          'średnia po = (wirtualne sesje × średnia przed + awarie) / (wirtualne sesje + sesje)',
          `wirtualne awarie = ${fmtInt(T.weak)} × ${n2(T.old)} = ${n2(WEAK.a)}`,
          `średnia po = (${n2(WEAK.a)} + ${fmtInt(T.k)}) / (${fmtInt(T.weak)} + ${fmtInt(T.n)}) = ${n2(WEAK.a + T.k)} / ${fmtInt(T.weak + T.n)} = ${p2(ANS_A)}`,
        ],
        hints: [
          'Średnia ważona: każde źródło waży tyle sesji, ile ma.',
          `Wirtualne awarie = ${fmtInt(T.weak)} × ${n2(T.old)} = ${n2(WEAK.a)}.`,
          `(${n2(WEAK.a)} + ${fmtInt(T.k)}) / (${fmtInt(T.weak)} + ${fmtInt(T.n)}) = ${n2(WEAK.a + T.k)} / ${fmtInt(T.weak + T.n)} = ${p2(ANS_A)}.`,
        ],
        explanation: `Dane (${fmtPct(T.k / T.n)}) ważą ${fmtInt(T.n)} sesji, przekonanie (${fmtPct(T.old)}) tylko ${fmtInt(T.weak)}, więc wynik ${p2(ANS_A)} leży bliżej danych.`,
        samples: { correct: fmtNum(ANS_A, 2), wrong: fmtInt(RATE) },
      },
      {
        kind: 'liczbowe',
        id: '6.12-z1b',
        title: 'Mocne przekonanie',
        prompt: `Mocne przekonanie wstępne: ${fmtInt(T.strong)} wirtualnych sesji ze średnią ${fmtPct(T.old)}. **Jaka jest teraz średnia przekonania zaktualizowanego (w %)?**`,
        answer: ANS_B,
        tolerance: 0.05,
        unit: '%',
        answerText: p2(ANS_B),
        mistakes: [
          { value: RATE, message: 'To sam odsetek z danych. Przekonanie wstępne waży tu dużo więcej sesji niż dane.' },
          { value: PLAIN, message: 'To zwykła średnia dwóch odsetków, bez wag. Policz wirtualne awarie i podziel przez wszystkie sesje.' },
        ],
        solution: [
          `wirtualne awarie = ${fmtInt(T.strong)} × ${n2(T.old)} = ${n2(STRONG.a)}`,
          `średnia po = (${n2(STRONG.a)} + ${fmtInt(T.k)}) / (${fmtInt(T.strong)} + ${fmtInt(T.n)}) = ${n2(STRONG.a + T.k)} / ${fmtInt(T.strong + T.n)} = ${p2(ANS_B)}`,
        ],
        hints: [
          'Ten sam wzór co w poprzednim etapie, inna liczba wirtualnych sesji.',
          `Wirtualne awarie = ${fmtInt(T.strong)} × ${n2(T.old)} = ${n2(STRONG.a)}.`,
          `(${n2(STRONG.a)} + ${fmtInt(T.k)}) / (${fmtInt(T.strong)} + ${fmtInt(T.n)}) = ${n2(STRONG.a + T.k)} / ${fmtInt(T.strong + T.n)} = ${p2(ANS_B)}.`,
        ],
        explanation: `Przekonanie waży ${fmtInt(T.strong)} sesji, dane ${fmtInt(T.n)}: wynik ${p2(ANS_B)} zostaje tuż nad ${fmtPct(T.old)}.`,
        samples: { correct: fmtNum(ANS_B, 2), wrong: fmtInt(RATE) },
      },
      {
        kind: 'wybor',
        id: '6.12-z1c',
        title: 'Gdzie szansa przekroczenia większa',
        prompt: `**Przy którym przekonaniu wstępnym szansa, że nowy build ma odsetek awarii większy niż ${fmtPct(T.old)}, będzie większa?**`,
        options: [
          {
            id: 'slabe',
            text: 'Przy słabym.',
            correct: true,
            why: `Krzywa zaktualizowana leży wyżej (średnia ${p2(ANS_A)}) i dalej od progu, więc prawie całe pole jest na prawo od ${fmtPct(T.old)}: szansa ${ch3(CH_WEAK)}. Przy mocnym średnia ${p2(ANS_B)} stoi tuż nad progiem: szansa ${ch3(CH_STRONG)}.`,
          },
          {
            id: 'mocne',
            text: 'Przy mocnym, bo jest pewniejsze.',
            correct: false,
            why: 'Kusi, bo mocne przekonanie daje węższą krzywą, a wąska krzywa kojarzy się z pewnym wnioskiem. Ale pewność to szerokość krzywej, a szansa przekroczenia zależy głównie od tego, gdzie krzywa stoi względem progu.',
          },
          {
            id: 'takie-same',
            text: 'Takie same, bo dane są te same.',
            correct: false,
            why: 'Kusi, bo oba rachunki biorą te same awarie i te same sesje. Ale przekonanie wstępne też wchodzi do rachunku: zmienia a i b, więc przesuwa całą krzywą.',
          },
        ],
        hints: [
          'Szansa przekroczenia to pole pod krzywą zaktualizowaną na prawo od progu.',
          `Średnie z poprzednich etapów to ${p2(ANS_A)} i ${p2(ANS_B)}. Która krzywa stoi dalej od ${fmtPct(T.old)}?`,
          `Słabe: krzywa wokół ${p2(ANS_A)}, daleko na prawo od ${fmtPct(T.old)} — pole na prawo od progu ${ch3(CH_WEAK)}. Mocne: krzywa wokół ${p2(ANS_B)}, tuż przy progu — pole ${ch3(CH_STRONG)}.`,
        ],
        explanation: `Przy słabym przekonaniu: ${ch3(CH_WEAK)}; przy mocnym: ${ch3(CH_STRONG)}. Mocne przekonanie zwęża krzywą, ale też przesuwa ją ku ${fmtPct(T.old)}, a tu liczy się położenie.`,
        samples: { correct: ['slabe'], wrong: ['mocne'] },
      },
    ],
  },
  {
    kind: 'manipulacja',
    id: '6.12-z2',
    title: 'Ile sesji, żeby mocne przekonanie ustąpiło?',
    prompt: `Prawdziwy odsetek nowego buildu to ${fmtPct(K / N)} (dane bez losowania: awarie = ${fmtPct(K / N)} sesji). Przy mocnym przekonaniu (${fmtInt(PRIORS.mocne.a + PRIORS.mocne.b)} wirtualnych sesji z ${fmtPct(OLD)}) **ustaw najmniejszą liczbę sesji (krok ${fmtInt(TASK_MANIP.step)}), przy której szansa, że odsetek > ${fmtPct(OLD)}, wynosi co najmniej ${fmtPct(CHANCE_GOAL)}.**`,
    demo: manipDemo,
    check(state) {
      const s = state as ManipState;
      const c = chanceAt(s.n);
      const head = `Przy ${fmtCountCase(s.n, 'sesji', 'sesjach')} (${awarii(crashesAt(s.n))}): szansa ${ch3(c)}.`;
      if (okAt(s.n)) return { ok: true, status: `${head} To co najmniej ${fmtPct(CHANCE_GOAL)}, a przy ${fmtCountCase(s.n - TASK_MANIP.step, 'sesji', 'sesjach')} było mniej — to najmniejsza liczba.` };
      if (c >= CHANCE_GOAL) return { ok: false, status: `${head} To co najmniej ${fmtPct(CHANCE_GOAL)}, ale czy to najmniejsza liczba sesji?` };
      return { ok: false, status: `${head} To mniej niż ${fmtPct(CHANCE_GOAL)}.` };
    },
    hints: [
      `Patrz na wypełnione pole pod pomarańczową krzywą na prawo od ${fmtPct(OLD)}: ma zająć co najmniej ${fmtPct(CHANCE_GOAL)} pola pod krzywą.`,
      `Szansa rośnie z liczbą sesji: przy ${fmtCountCase(BEFORE - TASK_MANIP.step, 'sesji', 'sesjach')} wynosi ${ch3(chanceAt(BEFORE - TASK_MANIP.step))} — jeszcze za mało.`,
      `${fmtInt(BEFORE)} sesji: ${awarii(crashesAt(BEFORE))}, ${postText(BEFORE)}, szansa ${ch3(chanceAt(BEFORE))} — za mało. ${fmtInt(MIN_STRONG)} sesji: ${awarii(crashesAt(MIN_STRONG))}, ${postText(MIN_STRONG)}, szansa ${ch3(chanceAt(MIN_STRONG))} — wystarcza. Najmniejsza liczba: ${fmtInt(MIN_STRONG)}.`,
    ],
    explanation: `Najmniejsza liczba to ${fmtInt(MIN_STRONG)} sesji: szansa ${ch3(chanceAt(MIN_STRONG))} (przy ${fmtInt(BEFORE)} — ${ch3(chanceAt(BEFORE))}). Przy płaskim starcie wystarczyłoby ${sesji(MIN_FLAT)}, przy słabym (${fmtInt(WEAK_V)} wirtualnych sesji) — ${sesji(MIN_WEAK)}. Im mocniejsze przekonanie, tym więcej danych potrzeba, żeby je przekonać.`,
    samples: { correct: { n: MIN_STRONG }, wrong: { n: BEFORE } },
  },
  {
    kind: 'znajdz-blad',
    id: '6.12-z3',
    title: 'Raport po czterech awariach',
    context: `Raport analityka po ${fmtInt(K)} awariach na ${sesji(N)} nowego buildu. Stary build miał ${fmtPct(OLD)}.`,
    prompt: '**Wskaż zdania z błędem.**',
    segments: [
      { id: 's1', text: `Przyjęliśmy płaskie przekonanie wstępne ${betaText(PRIORS.plaskie)}.`, isError: false, why: 'Dobrze: przekonanie wstępne jest podane jawnie — od tego zaczyna się uczciwy raport bayesowski.' },
      { id: 's2', text: `${fmtPct(LEVEL)} przedział wiarygodności: ${r1(FLAT.ci)}, czyli jest ${fmtPct(LEVEL)} szans, że odsetek leży w tym zakresie.`, isError: false, why: 'Dobrze: o przedziale wiarygodności wolno tak powiedzieć — przy przyjętym przekonaniu wstępnym, które raport podał zdanie wcześniej.' },
      { id: 's3', text: `Szansa, że nowy build jest gorszy od starego (${fmtPct(OLD)}), wynosi ${fmtPct(FLAT.chance)} — niezależnie od przyjętych założeń.`, isError: true, why: `Błąd: ${fmtPct(FLAT.chance)} wychodzi tylko przy płaskim przekonaniu. Przy mocnym (${fmtInt(PRIORS.mocne.a + PRIORS.mocne.b)} wirtualnych sesji z ${fmtPct(OLD)}) ta sama szansa to ${ch3(STR.chance)}.` },
      { id: 's4', text: `Przedział ufności Wilsona ${r1(W)} znaczy to samo co przedział wiarygodności.`, isError: true, why: 'Błąd: liczby są podobne, ale znaczenie inne. Przedział ufności opisuje metodę (w ilu powtórzeniach obejmuje prawdę), przedział wiarygodności — szansę przy przyjętym przekonaniu wstępnym.' },
      { id: 's5', text: `Gdy zbierzemy ${fmtInt(N_MID)} sesji, wybór przekonania będzie miał dużo mniejsze znaczenie.`, isError: false, why: `Dobrze: ${sesji(N_MID)} waży więcej niż każde z trzech przekonań (najmocniejsze to ${fmtInt(STRONG_V)} wirtualnych sesji), więc wyniki się zbliżają.` },
    ],
    correctReasoning: `Raport podaje przekonanie wstępne i z nim przedział wiarygodności — to poprawne. Szansa ${fmtPct(FLAT.chance)} nie jest jednak „niezależna od założeń”: przy mocnym przekonaniu wynosi ${ch3(STR.chance)}. Przedział Wilsona ma podobne liczby, ale mówi o metodzie, nie o szansie dla naszego jednego przedziału. Z większą liczbą sesji wybór przekonania traci znaczenie.`,
    hints: [
      'Szukaj zdań, które mówią więcej, niż pozwala przyjęte założenie.',
      'Jedno zdanie myli dwa rodzaje przedziałów, drugie zapomina, skąd wzięła się szansa.',
      `Zdanie o ${fmtPct(FLAT.chance)}: przy mocnym przekonaniu wychodzi ${ch3(STR.chance)}, więc wynik zależy od założeń. Zdanie o Wilsonie: przedział ufności opisuje metodę, wiarygodności — szansę przy przekonaniu wstępnym.`,
    ],
    explanation: 'Błędne są dwa zdania: szansa „niezależna od założeń” i „Wilson znaczy to samo”. Reszta raportu jest poprawna.',
    samples: { correct: ['s3', 's4'], wrong: ['s2'] },
  },
  {
    kind: 'liczbowe',
    id: '6.12-z4',
    title: 'Trzy awarie na sto sesji',
    prompt: `${awarii(L.k)} w ${fmtCountCase(L.n, 'sesji', 'sesjach')}; przekonanie wstępne: ${fmtInt(L.v)} wirtualnych sesji ze średnią ${fmtPct(L.mean)}. **Jaka jest średnia przekonania zaktualizowanego (w %)?**`,
    answer: ANS_4,
    tolerance: 0.05,
    unit: '%',
    answerText: `${fmtNum(ANS_4, 2)}%`,
    mistakes: [
      { value: (L.k / L.n) * 100, message: 'To sam odsetek z danych. Przekonanie wstępne też głosuje.' },
      { value: L_A + L.k, message: 'To liczba wirtualnych i prawdziwych awarii; podziel przez wszystkie sesje.' },
      { value: L.mean * 100, message: 'To sama średnia przekonania wstępnego. Dane też głosują.' },
    ],
    solution: [
      `wirtualne awarie = ${fmtInt(L.v)} × ${n2(L.mean)} = ${n2(L_A)}`,
      `wszystkie sesje = ${fmtInt(L.v)} + ${fmtInt(L.n)} = ${fmtInt(L.v + L.n)}`,
      `średnia po = (${n2(L_A)} + ${fmtInt(L.k)}) / ${fmtInt(L.v + L.n)} = ${n2(L_A + L.k)} / ${fmtInt(L.v + L.n)} = ${fmtNum(ANS_4, 2)}%`,
    ],
    hints: [
      'Średnia przekonania zaktualizowanego = (wirtualne awarie + awarie) / (wirtualne sesje + sesje).',
      `Wirtualne awarie = ${fmtInt(L.v)} × ${n2(L.mean)}.`,
      `(${n2(L_A)} + ${fmtInt(L.k)}) / (${fmtInt(L.v)} + ${fmtInt(L.n)}) = ${n2(L_A + L.k)} / ${fmtInt(L.v + L.n)} = ${fmtNum(ANS_4, 2)}%.`,
    ],
    explanation: `Przekonanie i dane ważą po tyle samo sesji (${fmtInt(L.v)} i ${fmtInt(L.n)}), więc wynik ${fmtNum(ANS_4, 2)}% leży dokładnie w połowie między ${fmtPct(L.mean)} a ${fmtPct(L.k / L.n)}.`,
    samples: { correct: fmtNum(ANS_4, 2), wrong: fmtInt((L.k / L.n) * 100) },
  },
];

/** Do testów. */
export const _test = { ANS_A, ANS_B, CH_WEAK, CH_STRONG, MIN_STRONG, MIN_FLAT, MIN_WEAK, ANS_4, okAt, chanceAt, pct2 };
