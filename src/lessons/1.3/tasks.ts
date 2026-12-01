/**
 * Lekcja 1.3 — zadania (specyfikacja: docs/specs/1.3.md, „Zadania”):
 *   1 wybór (co raportować product ownerowi), 2 liczbowe (średnia ucinana), 3 liczbowe (średnia winsoryzowana),
 *   4 manipulacja (ogon, przy którym średnia jest dwa razy większa od mediany), 5 dobierz metodę.
 * Klucze i pomyłki liczone z tych samych funkcji co kroki (model.ts); treści i podpowiedzi to napisy stałe.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LiveFormula, SceneSpec, Task } from '../../engine/types';
import { AXIS_MAX, BASE, CUT_PCT, MANIP_MIN, MANIP_TARGET, MANIP_TOL, N_GEN, P90, P_HIGH, TAIL_DEFAULT, TAIL_MAX, TAIL_STEP, TASK_LOADS, quantileSet, roundTo, shownRatio, summarize, type Summary } from './model';
import { TASK_LAYOUT, compose, countMax, histCounts, histItems, markActors, overLabel, sek, sesji, timeAxis, titleLabel } from './scene';

const list = (xs: ArrayLike<number>): string => Array.from(xs, (v) => fmtInt(v)).join(', ');
const pName = `p${fmtInt(P_HIGH)}`;
const BELOW = BASE.below;
const N10 = BASE.n;
/** Zadanie 5: wysoki percentyl obietnicy i odcięcie wskaźnika do porównań buildów (ze specyfikacji). */
const P_TOP = 95;
const CUT_SMALL = 5;

// ───────────────────────────── 2–3. ucinana i winsoryzowana ─────────────────────────────

const T = summarize(TASK_LOADS, CUT_PCT);
const T_SORTED = Array.from(T.sorted);
const T_MID = T_SORTED.slice(T.cut, T.n - T.cut);
const T_MIN = T_SORTED[0];
const T_MAX = T_SORTED[T.n - 1];
/** Pomyłki: przyciągnięcie do mediany zamiast do najbliższej pozostałej; przyciągnięcie tylko z jednej strony. */
const WIN_TO_MEDIAN = (T.trimSum + 2 * T.cut * T.median) / T.n;
const WIN_TOP_ONLY = (T.sum - T_MAX + T.hi) / T.n;
const WIN_BOTTOM_ONLY = (T.sum - T_MIN + T.lo) / T.n;
const WIN_LIST = T_SORTED.map((v, i) => (i < T.cut ? T.lo : i >= T.n - T.cut ? T.hi : v));

// ───────────────────────────── 4. manipulacja ─────────────────────────────

interface ManipState {
  tail: number;
  sum: Summary;
}

const ratioOf = (s: ManipState): number => shownRatio(s.sum.mean, s.sum.median);
/** Warunek na liczbach całkowitych setnych: |iloraz − 2| ≤ 0,1. */
const inTarget = (r: number): boolean => Math.abs(Math.round(r * 100) - MANIP_TARGET * 100) <= Math.round(MANIP_TOL * 100);

const manipDemo: Demo<ManipState> = {
  params: [{ id: 'ogon', label: 'Długość ogona', kind: 'slider', default: TAIL_DEFAULT, min: MANIP_MIN, max: TAIL_MAX, step: TAIL_STEP, format: (v) => fmtNum(v, 2) }],
  intro: `${sesji(N_GEN)} rozłożonych „idealnie”, bez losowania: mediana stoi w miejscu, suwak wydłuża tylko ogon.`,
  init(env) {
    const v = env.params.ogon;
    const tail = typeof v === 'number' && Number.isFinite(v) ? v : TAIL_DEFAULT;
    return { tail, sum: summarize(quantileSet(tail).map((x) => roundTo(x, 1))) };
  },
  view(s): SceneSpec {
    const L = TASK_LAYOUT;
    const h = histCounts(s.sum.sorted, AXIS_MAX);
    const m = markActors(L, AXIS_MAX, [{ key: 'mediana', value: s.sum.median, text: `mediana ${sek(s.sum.median)}`, row: 0 }], [{ key: 'srednia', value: s.sum.mean, text: `średnia ${sek(s.sum.mean)}`, row: 0 }]);
    return compose(L, {
      axis: timeAxis(L, AXIS_MAX),
      bricks: [],
      bars: histItems(L, [{ counts: h.counts, color: 'blue', tag: 'sesje', name: 'sesje' }], AXIS_MAX, countMax(Math.max(...h.counts))),
      lines: m.lines,
      labels: [titleLabel(L, `Ogon ${fmtNum(s.tail, 2)}`), ...m.labels, { key: 'licznik', pos: [L.x1, L.upRows[1], 0], text: `średnia / mediana = ${fmtFixed(ratioOf(s), 2)}`, anchor: 'right', style: 'muted' }, ...overLabel(L, h.over, AXIS_MAX)],
      caption: 'Trójkąt pod osią: średnia. Przerywana linia: mediana.',
    });
  },
  formulas(s): LiveFormula[] {
    return [
      {
        result: { label: 'iloraz średniej do mediany', value: ratioOf(s), text: fmtFixed(ratioOf(s), 2), tag: 'iloraz' },
        expr: [{ label: 'średnia', value: s.sum.mean, text: fmtFixed(s.sum.mean, 2), tag: 'srednia' }, '/', { label: 'mediana', value: s.sum.median, text: fmtFixed(s.sum.median, 2), tag: 'mediana' }],
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'wybor',
    id: '1.3-z1',
    title: 'Co raportujesz?',
    prompt: `Product owner pyta: „Ile czeka gracz na wczytanie Areny?”. Masz średnią ${sek(BASE.mean)}, medianę ${sek(BASE.median)}, ${pName} ${sek(P90.value)} i średnią ucinaną ${sek(BASE.trimMean)}.\n\n**Co raportujesz?**`,
    options: [
      {
        id: 'mediana-p90',
        text: `Medianę i ${pName}: typowego gracza i najgorsze ${fmtInt(100 - P_HIGH)}%.`,
        correct: true,
        why: `Tak. „Gracz” z pytania to każdy gracz, więc trzeba powiedzieć, jak jest zwykle (mediana ${sek(BASE.median)}) i jak źle bywa (${pName} ${sek(P90.value)}).`,
      },
      {
        id: 'srednia',
        text: 'Średnią — używa wszystkich danych.',
        correct: false,
        why: `Kusi, bo średnia bierze pod uwagę każdego gracza. Ale ${fmtInt(BELOW)} z ${fmtInt(N10)} graczy czeka krócej niż ${sek(BASE.mean)}, a dłużej tylko jeden. Liczba, poniżej której jest prawie każdy, nie opisuje „ile czeka gracz”.`,
      },
      {
        id: 'ucinana',
        text: 'Średnią ucinaną — jest odporna.',
        correct: false,
        why: 'Kusi, bo jest odporna i leży blisko mediany. Ale odpowiada na pytanie, którego nikt nie zadał (średnia po wyrzuceniu skrajnych), i chowa najwolniejszych graczy, którzy właśnie czekają najdłużej.',
      },
      {
        id: 'sama-mediana',
        text: 'Samą medianę.',
        correct: false,
        why: 'Kusi, bo mediana dobrze opisuje typowego gracza. Ale gubi tych, którzy czekają długo — a to ich zgłoszenia dotrą do zespołu.',
      },
    ],
    hints: [
      'Kto jest „graczem” z pytania: typowy gracz czy każdy gracz?',
      `Policz, ilu z ${fmtInt(N10)} graczy czeka krócej niż średnia. Czy jedna liczba powie, jak źle bywa u najwolniejszych?`,
      `Krócej niż średnia ${sek(BASE.mean)} czeka ${fmtInt(BELOW)} z ${fmtInt(N10)} graczy. Mediana (${sek(BASE.median)}) mówi o typowym graczu, ${pName}: miejsce 1 + ${fmtInt(N10 - 1)} × ${fmtNum(P_HIGH / 100, 2)} = ${fmtNum(P90.place, 2)}, wartość ${sek(P90.value)} — o najgorszych ${fmtInt(100 - P_HIGH)}%.`,
    ],
    explanation: `Do pytania „ile czeka gracz” pasują dwie liczby: mediana ${sek(BASE.median)} (typowy gracz) i ${pName} ${sek(P90.value)} (najgorsze ${fmtInt(100 - P_HIGH)}%). Średnia ${sek(BASE.mean)} odpowiada na pytanie o łączny czas, a średnia ucinana służy do porównań buildów.`,
    samples: { correct: ['mediana-p90'], wrong: ['srednia'] },
  },
  {
    kind: 'liczbowe',
    id: '1.3-z2',
    title: 'Średnia ucinana',
    prompt: `Czasy ładowania ${fmtInt(TASK_LOADS.length)} graczy: ${list(TASK_LOADS)} s.\n\n**Ile wynosi średnia ucinana ${fmtInt(CUT_PCT)}%?**`,
    answer: T.trimMean,
    tolerance: 0.01,
    unit: 's',
    answerText: sek(T.trimMean),
    mistakes: [
      { value: T.mean, message: 'To zwykła średnia ze wszystkich czasów. Przed liczeniem trzeba odciąć skrajne wartości z obu końców szeregu.' },
      { value: T.median, message: 'To mediana: średnia z dwóch środkowych czasów. Średnia ucinana bierze wszystkie wartości poza odciętymi.' },
      { value: T.winMean, message: 'To średnia winsoryzowana: skrajne zostały przyciągnięte, a nie odcięte. Przy ucinaniu znikają z sumy i z mianownika.' },
    ],
    hints: [
      `${fmtInt(CUT_PCT)}% z ${fmtInt(TASK_LOADS.length)} wartości to ile wartości z każdego końca? Najpierw ustaw czasy od najmniejszego.`,
      `Odcinamy ${fmtInt(T.cut)} z każdego końca szeregu. Zostaje ${list(T_MID)}.`,
      `Szereg: ${list(T_SORTED)}. Bez ${fmtInt(T_MIN)} i ${fmtInt(T_MAX)} zostaje ${list(T_MID)}. Suma: ${T_MID.map((v) => fmtInt(v)).join(' + ')} = ${fmtInt(T.trimSum)}. Średnia ucinana: ${fmtInt(T.trimSum)} / ${fmtInt(T.trimN)} = ${fmtNum(T.trimMean, 2)} s.`,
    ],
    solution: [
      `Szereg: ${list(T_SORTED)}.`,
      `ile odciąć = ${fmtInt(T.n)} × ${fmtInt(CUT_PCT)} / 100 = ${fmtInt(T.cut)} z każdego końca`,
      `średnia ucinana = suma pozostałych / liczba pozostałych = ${fmtInt(T.trimSum)} / ${fmtInt(T.trimN)} = ${fmtNum(T.trimMean, 2)} s`,
    ],
    explanation: `Średnia ucinana = ${sek(T.trimMean)}. Zwykła średnia (${sek(T.mean)}) jest wyżej, bo ciągną ją ${fmtInt(T_SORTED[T.n - 2])} i ${fmtInt(T_MAX)} s; z góry ucięcie usuwa tylko ${fmtInt(T_MAX)} (z dołu ${fmtInt(T_MIN)}), więc ${fmtInt(T_SORTED[T.n - 2])} dalej podnosi wynik ponad medianę (${sek(T.median)}).`,
    samples: { correct: fmtNum(T.trimMean, 2), wrong: fmtInt(T.mean) },
  },
  {
    kind: 'liczbowe',
    id: '1.3-z3',
    title: 'Średnia winsoryzowana',
    prompt: `Ten sam zestaw: ${list(TASK_LOADS)} s.\n\n**Ile wynosi średnia winsoryzowana ${fmtInt(CUT_PCT)}%?**`,
    answer: T.winMean,
    tolerance: 0.01,
    unit: 's',
    answerText: sek(T.winMean),
    mistakes: [
      { value: T.trimMean, message: 'To średnia ucinana: skrajne zostały wyrzucone. Przy winsoryzacji zostają w rachunku, tylko z inną wartością.' },
      { value: WIN_TO_MEDIAN, message: 'Skrajne wartości zostały zastąpione medianą. Zastępuje się je najbliższą pozostałą wartością z tego samego końca szeregu.' },
      { value: WIN_TOP_ONLY, message: 'Przyciągnięta została tylko największa wartość. Z dołu też trzeba przyciągnąć tyle samo wartości.' },
      { value: WIN_BOTTOM_ONLY, message: 'Przyciągnięta została tylko najmniejsza wartość. Z góry też trzeba przyciągnąć tyle samo wartości.' },
      { value: T.mean, message: 'To zwykła średnia. Skrajne wartości trzeba najpierw przyciągnąć do najbliższych pozostałych.' },
    ],
    hints: [
      'Skrajne wartości nie znikają: każdą zastępujesz najbliższą wartością, która zostałaby po odcięciu.',
      `Najmniejszy czas (${fmtInt(T_MIN)}) zamienia się w ${fmtInt(T.lo)}, największy (${fmtInt(T_MAX)}) w ${fmtInt(T.hi)}.`,
      `Po przyciągnięciu: ${WIN_LIST.map((v) => fmtInt(v)).join(' + ')} = ${fmtInt(T.winSum)}. Liczba wartości się nie zmienia: ${fmtInt(T.winSum)} / ${fmtInt(T.n)} = ${fmtNum(T.winMean, 2)} s.`,
    ],
    solution: [
      `Szereg: ${list(T_SORTED)}.`,
      `${fmtInt(T_MIN)} → ${fmtInt(T.lo)}, ${fmtInt(T_MAX)} → ${fmtInt(T.hi)}: ${list(WIN_LIST)}`,
      `średnia winsoryzowana = suma po przyciągnięciu / liczba = ${fmtInt(T.winSum)} / ${fmtInt(T.n)} = ${fmtNum(T.winMean, 2)} s`,
    ],
    explanation: `Średnia winsoryzowana = ${sek(T.winMean)}. Jest wyżej niż ucinana (${sek(T.trimMean)}), bo najwolniejszy gracz dalej liczy się w rachunku — jako ${fmtInt(T.hi)} s zamiast ${fmtInt(T_MAX)} s.`,
    samples: { correct: fmtNum(T.winMean, 2), wrong: fmtNum(T.trimMean, 2) },
  },
  {
    kind: 'manipulacja',
    id: '1.3-z4',
    title: 'Średnia dwa razy większa od mediany',
    prompt: `Na scenie ${sesji(N_GEN)} rozłożonych bez losowania; mediana stoi w miejscu. **Ustaw długość ogona tak, żeby średnia była dwa razy większa od mediany** (iloraz od ${fmtNum(MANIP_TARGET - MANIP_TOL, 2)} do ${fmtNum(MANIP_TARGET + MANIP_TOL, 2)}).`,
    demo: manipDemo,
    check(state) {
      const s = state as ManipState;
      const r = ratioOf(s);
      const ok = inTarget(r);
      const where = ok ? 'w celu' : r < MANIP_TARGET ? 'za mało — wydłuż ogon' : 'za dużo — skróć ogon';
      return { ok, status: `Iloraz teraz ${fmtFixed(r, 2)}: ${where}.` };
    },
    hints: [
      'Mediana nie rusza się, gdy wydłużasz ogon. Rośnie tylko średnia.',
      `W świecie generatora średnia / mediana = e do potęgi (ogon² / 2). Przy ogonie ${fmtNum(TAIL_DEFAULT, 2)} to ok. ${fmtNum(Math.exp((TAIL_DEFAULT * TAIL_DEFAULT) / 2), 2)} — trzeba dużo dłuższego ogona.`,
      `Iloraz 2 wymaga ogon² / 2 = ln 2 = ${fmtNum(Math.log(2), 3)}, czyli ogon² = 2 × ${fmtNum(Math.log(2), 3)} = ${fmtNum(2 * Math.log(2), 3)} i ogon ≈ ${fmtNum(Math.sqrt(2 * Math.log(2)), 2)}. Sprawdź najbliższe ustawienia suwaka.`,
    ],
    explanation: `Średnia jest dwa razy większa od mediany przy ogonie ok. ${fmtNum(Math.sqrt(2 * Math.log(2)), 2)}. Przy takim ogonie średnia z raportu jest dwa razy większa niż to, co widzi typowy gracz — a mediana się nie ruszyła. Wydłużyły się długie ładowania (krótkie nawet się skróciły), i to długie ciągną średnią w górę.`,
    samples: { correct: { ogon: 1.15 }, wrong: { ogon: TAIL_DEFAULT } },
  },
  {
    kind: 'dobierz-metode',
    id: '1.3-z5',
    title: 'Dobierz miarę do pytania',
    prompt: 'Do każdego pytania dobierz miarę, która na nie odpowiada.',
    options: [
      { id: 'srednia', label: 'średnia' },
      { id: 'mediana', label: 'mediana' },
      { id: 'p95', label: `p${fmtInt(P_TOP)}` },
      { id: 'ucinana', label: `średnia ucinana ${fmtInt(CUT_SMALL)}%` },
    ],
    scenarios: [
      { id: 'a', text: 'Ile godzin pracy serwerów zużyły wczoraj sesje?', correct: 'srednia', why: 'Pytanie o sumę: średnia × liczba sesji daje łączny czas. Z mediany suma wyszłaby za mała.' },
      { id: 'b', text: 'Jak długą sesję ma typowy gracz?', correct: 'mediana', why: 'Typowy gracz to środek szeregu: połowa sesji jest krótsza, połowa dłuższa, a kilka maratonów tego nie przesuwa.' },
      { id: 'c', text: 'Obietnica: „prawie nikt nie czeka na Arenę dłużej niż X s”.', correct: 'p95', why: `„Prawie nikt” to granica najgorszych przypadków: p${fmtInt(P_TOP)} to czas, którego nie przekracza ${fmtInt(P_TOP)}% ładowań.` },
      {
        id: 'd',
        text: 'Codzienny wskaźnik do porównań buildów: nie skacze od pojedynczego zawieszonego klienta, ale reaguje, gdy wolnieje większość.',
        correct: 'ucinana',
        why: 'Średnia ucinana odcina skrajne (zawieszony klient wypada), a liczy się z wielu wartości, więc przesuwa się, gdy wolnieje większość.',
      },
    ],
    hints: [
      'Przy każdym pytaniu zapytaj: chodzi o sumę, o typowego gracza, o najgorsze przypadki czy o stabilny wskaźnik do porównań?',
      'Tylko jedna z tych miar przelicza się na sumę. Tylko jedna opisuje granicę „prawie nikt dłużej”.',
      'Suma godzin → średnia × liczba sesji. Typowy gracz → środek szeregu. „Prawie nikt dłużej niż X” → wysoki percentyl. Wskaźnik odporny na pojedyncze zawieszenia, ale czuły na większość → średnia ucinana.',
    ],
    explanation: 'Suma → średnia; typowy → mediana; najgorsze przypadki → wysoki percentyl; stabilne porównania → średnia ucinana. Każda miara odpowiada na inne pytanie, więc najpierw ustal pytanie.',
    samples: { correct: { a: 'srednia', b: 'mediana', c: 'p95', d: 'ucinana' }, wrong: { a: 'mediana', b: 'mediana', c: 'p95', d: 'ucinana' } },
  },
];
