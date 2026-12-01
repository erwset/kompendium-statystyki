/**
 * Lekcja 1.2 — zadania (specyfikacja: docs/specs/1.2.md, „Zadania”):
 *   1 liczbowe (p90 w Warsztacie), 2 wybór (dlaczego p99 z 50 pomiarów to zły wskaźnik), 3 liczbowe (mediana z 9),
 *   4 kolejność (przepis na pXX), 5 predykcja na scenie (szerokość chmur), 6 znajdź błąd (mediana długości sesji).
 * Klucze liczone z tych samych przepisów co kroki (model.ts); treści i podpowiedzi to napisy stałe.
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Demo, PredictAnswer, Task } from '../../engine/types';
import { mean, sortedCopy } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import { DEFAULT_BEFORE_AFTER } from '../../world';
import { BAND, FRAMES, K_BEHIND, SORTED, stepNo, N_BIG, N_SMALL, P_MAIN, P_MED, P_TOP, REPEATS, STREAM_TASK, band, expectedBehind, frameTruth, readInterp, repeatStudy, type Clouds } from './model';
import { TASK_VIEW, bandFormulas, cloudsScene, ms, ord, pName, pomiarow } from './scene';

// ───────────────────────────── 1. p90 w Warsztacie ─────────────────────────────

/** 20 pomiarów czasu klatki w Warsztacie na słabym sprzęcie, w kolejności zapisu (ms). */
export const WORKSHOP: readonly number[] = [26, 31, 22, 58, 24, 27, 29, 21, 33, 25, 28, 43, 22, 26, 24, 30, 27, 23, 29, 25];
const W_SORTED = sortedCopy(WORKSHOP);
const W_N = WORKSHOP.length;
const W90 = readInterp(W_SORTED, P_MAIN);
const list = (xs: ArrayLike<number>): string => Array.from(xs, (v) => fmtInt(v)).join(', ');
const p01 = fmtNum(P_MAIN / 100, 2);
const L90 = readInterp(SORTED, P_MAIN);

// ───────────────────────────── 3. mediana z 9 ─────────────────────────────

export const NINE: readonly number[] = [14, 19, 15, 22, 31, 16, 17, 18, 15];
const NINE_SORTED = sortedCopy(NINE);
const NINE_N = NINE.length;
const NINE_PLACE = (NINE_N + 1) / 2;
const NINE_MED = NINE_SORTED[NINE_PLACE - 1];
const NINE_UNSORTED_MID = NINE[NINE_PLACE - 1];
const NINE_SUM = NINE.reduce((a, v) => a + v, 0);
const NINE_MEAN = mean(NINE);

// ───────────────────────────── 5. predykcja: szerokość chmur ─────────────────────────────

interface CloudTaskState {
  clouds: Clouds;
}

const cloudDemo: Demo<CloudTaskState> = {
  params: [],
  intro: `${fmtInt(REPEATS)} losowań po ${pomiarow(N_SMALL)} z generatora. Z każdego: mediana (kropka z lewej) i ${pName(P_TOP)} (kropka z prawej).`,
  init: (env) => ({ clouds: repeatStudy(env.rng(STREAM_TASK), REPEATS, N_SMALL) }),
  view: (s) => cloudsScene(TASK_VIEW, s.clouds, { truthMed: frameTruth(P_MED), truthHigh: frameTruth(P_TOP) }),
  formulas: (s) => bandFormulas(s.clouds),
};

/** Ile razy pas p99 jest szerszy od pasa median — z końców pokazanych na ekranie. */
export function widthRatio(cl: Clouds): number {
  return band(cl.highs).width / band(cl.medians).width;
}

/** Granice odpowiedzi „około tyle samo” (do 1,5 raza) i „2–3 razy” (do 5 razy). */
export const RATIO_SAME = 1.5;
export const RATIO_FEW = 5;
const ratioClass = (r: number): string => (r < RATIO_SAME ? 'tyle' : r <= RATIO_FEW ? 'kilka' : 'ponad');

function cloudReveal(answer: PredictAnswer, state: unknown): { truthText: string; verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const cl = (state as CloudTaskState).clouds;
  const bm = band(cl.medians);
  const bh = band(cl.highs);
  const r = widthRatio(cl);
  const truth = ratioClass(r);
  const facts = `Pas median: od ${fmtFixed(bm.lo, 1)} do ${ms(bm.hi, 1)} (${ms(bm.width, 1)} szerokości), pas ${pName(P_TOP)}: od ${fmtFixed(bh.lo, 1)} do ${ms(bh.hi, 1)} (${ms(bh.width, 1)}). Iloraz ${fmtFixed(bh.width, 1)} / ${fmtFixed(bm.width, 1)} = ${fmtNum(r, 1)}.`;
  const why = `${pName(P_TOP)} z ${pomiarowGen(N_SMALL)} zależy od jednego–dwóch największych pomiarów, a mediana od środka szeregu, gdzie stoi wiele pomiarów.`;
  const truthText = `${krotnie(r)} szerszy`;
  if (String(answer) === truth) return { truthText, verdict: 'trafione', comment: `Tak. ${facts} ${why}` };
  const near = (String(answer) === 'kilka' && truth === 'ponad') || (String(answer) === 'ponad' && truth === 'kilka');
  return { truthText, verdict: near ? 'blisko' : 'daleko', comment: `${facts} ${why}` };
}

const pomiarowGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiaru' : 'pomiarów'}`;

// ───────────────────────────── 6. znajdź błąd ─────────────────────────────

const DUR_MED = DEFAULT_BEFORE_AFTER.durationMedianMin;
const DUR_SIGMA = DEFAULT_BEFORE_AFTER.durationSigma;
const DUR_N = N_BIG;
/** p90 długości sesji w świecie generatora (min). */
const DUR_P90 = DUR_MED * Math.exp(DUR_SIGMA * normalQuantile(P_MAIN / 100));
/** Jaka część wszystkich minut gry przypada na sesje krótsze od mediany (rozkład logarytmiczno-normalny): Φ(−σ). */
export const SHORT_MINUTES_SHARE = normalCdf(-DUR_SIGMA);
const DUR_BEHIND_99 = expectedBehind(DUR_N, P_TOP);

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '1.2-z1',
    title: `${pName(P_MAIN)} w Warsztacie`,
    prompt: `${pomiarow(W_N)} czasu klatki w Warsztacie na słabym sprzęcie, w kolejności zapisu: ${list(WORKSHOP)} ms.\n\n**Ile wynosi ${pName(P_MAIN)}?** Licz tym samym przepisem co w lekcji (interpolacja, jak numpy i \`PERCENTILE_CONT\`).`,
    answer: W90.value,
    tolerance: 0.05,
    unit: 'ms',
    answerText: ms(W90.value),
    mistakes: [
      { value: W90.lo, message: `To pomiar z samego miejsca całkowitego. Miejsce ma jeszcze część ułamkową — trzeba dołożyć część odstępu do następnego pomiaru.` },
      { value: W90.hi, message: `To następny pomiar w szeregu. Percentyl leży między dwoma pomiarami, bliżej tego z miejsca całkowitego.` },
      { value: (W90.lo + W90.hi) / 2, message: `To średnia z dwóch sąsiednich pomiarów, jak przy medianie. Tu ułamek miejsca nie wynosi połowy, więc dokłada się inną część odstępu.` },
    ],
    hints: [
      'Najpierw ustaw pomiary od najmniejszego. Potem policz miejsce w szeregu: 1 + (liczba − 1) × p / 100.',
      `Miejsce = 1 + ${fmtInt(W_N - 1)} × ${p01} = ${fmtNum(W90.place, 2)}. W szeregu ${ord(W90.left)} pomiar to ${fmtInt(W90.lo)}, a ${ord(W90.left + 1)} to ${fmtInt(W90.hi)}.`,
      `Szereg: ${list(W_SORTED)}. Miejsce = 1 + ${fmtInt(W_N - 1)} × ${p01} = ${fmtNum(W90.place, 2)}, czyli ${ord(W90.left)} pomiar i ułamek ${fmtNum(W90.frac, 2)}. Wartość = ${fmtInt(W90.lo)} + ${fmtNum(W90.frac, 2)} × (${fmtInt(W90.hi)} − ${fmtInt(W90.lo)}) = ${fmtInt(W90.lo)} + ${fmtNum(W90.frac * (W90.hi - W90.lo), 2)} = ${fmtNum(W90.value, 2)} ms.`,
    ],
    solution: [
      `Szereg (od najmniejszego): ${list(W_SORTED)}.`,
      `miejsce = 1 + (liczba − 1) × p / 100 = 1 + ${fmtInt(W_N - 1)} × ${p01} = ${fmtNum(W90.place, 2)}`,
      `wartość = ${ord(W90.left)} pomiar + ułamek × (${ord(W90.left + 1)} pomiar − ${ord(W90.left)} pomiar) = ${fmtInt(W90.lo)} + ${fmtNum(W90.frac, 2)} × ${fmtInt(W90.hi - W90.lo)} = ${fmtNum(W90.value, 2)} ms`,
    ],
    explanation: `${pName(P_MAIN)} = ${ms(W90.value)}. Za nim stoją ${fmtInt(W_N - W90.left)} pomiary (${fmtInt(W90.hi)} i ${fmtInt(W_SORTED[W_N - 1])} ms) — ${fmtInt(100 - P_MAIN)}% z ${fmtInt(W_N)}. Duża luka między ${ord(W90.left)} a ${ord(W90.left + 1)} pomiarem sprawia, że bez interpolacji (${fmtInt(W90.lo)}) albo ze średnią sąsiadów (${fmtNum((W90.lo + W90.hi) / 2, 1)}) wynik wychodzi wyraźnie inny.`,
    samples: { correct: fmtNum(W90.value, 2), wrong: fmtInt(W90.lo) },
  },
  {
    kind: 'wybor',
    id: '1.2-z2',
    title: `${pName(P_TOP)} z ${pomiarowGen(N_SMALL)}`,
    prompt: `Mamy ${pomiarow(N_SMALL)} czasu klatki z jednej sesji. Pulpit pokazuje ich ${pName(P_TOP)}.\n\n**Dlaczego to zły wskaźnik?**`,
    options: [
      {
        id: 'maks',
        text: `${pName(P_TOP)} wypada między dwoma największymi pomiarami: to w praktyce maksimum, które przy kolejnych ${pomiarowLoc(N_SMALL)} mocno skacze.`,
        correct: true,
        why: `Tak. Miejsce = 1 + ${fmtInt(N_SMALL - 1)} × ${fmtNum(P_TOP / 100, 2)} = ${fmtNum(1 + ((N_SMALL - 1) * P_TOP) / 100, 2)}, więc o wyniku decydują dwa największe pomiary, a za ${pName(P_TOP)} stoi ${fmtNum(expectedBehind(N_SMALL, P_TOP), 1)} pomiaru. W kroku ${fmtInt(stepNo('powtorki'))} chmura ${pName(P_TOP)} z ${pomiarowGen(N_SMALL)} była kilka razy szersza niż chmura median.`,
      },
      {
        id: 'za-malo',
        text: `${fmtInt(N_SMALL)} to za mało na jakikolwiek percentyl.`,
        correct: false,
        why: `Kusi, bo ${fmtInt(N_SMALL)} pomiarów brzmi skromnie. Ale mediana z ${pomiarowGen(N_SMALL)} ma za sobą ${fmtInt(N_SMALL / 2)} pomiarów z każdej strony i między losowaniami zmienia się mało: w kroku ${fmtInt(stepNo('powtorki'))} jej chmura była wąska wokół prawdy ${ms(frameTruth(P_MED), 1)}. Kłopot dotyczy tylko percentyli, za którymi stoi bardzo mało pomiarów.`,
      },
      {
        id: 'odstajacy',
        text: `${pName(P_TOP)} zawsze jest wartością odstającą, więc nigdy nie warto go liczyć.`,
        correct: false,
        why: `Kusi, bo ${pName(P_TOP)} leży daleko w ogonie. Ale przy ${pomiarowLoc(N_BIG)} za ${pName(P_TOP)} stoi ${fmtInt(expectedBehind(N_BIG, P_TOP))} pomiarów i jego chmura w kroku ${fmtInt(stepNo('powtorki'))} była dużo węższa. Wysoki percentyl jest dobrym wskaźnikiem, jeśli stoi za nim dość danych.`,
      },
      {
        id: 'srednia',
        text: 'Zamiast percentyla trzeba podać średnią.',
        correct: false,
        why: 'Kusi, bo średnia jest stabilna i każdy ją rozumie. Ale pytanie dotyczy najgorszych chwil, a średnia miesza je z typowymi klatkami i nie mówi, jak długie są te najgorsze.',
      },
    ],
    hints: [
      `Policz, ile pomiarów powinno stać za ${pName(P_TOP)} przy ${pomiarowLoc(N_SMALL)}.`,
      `${fmtInt(100 - P_TOP)}% z ${fmtInt(N_SMALL)} to mniej niż jeden pomiar. Gdzie w szeregu wypada wtedy ${pName(P_TOP)}?`,
      `Miejsce = 1 + ${fmtInt(N_SMALL - 1)} × ${fmtNum(P_TOP / 100, 2)} = ${fmtNum(1 + ((N_SMALL - 1) * P_TOP) / 100, 2)}: między ${ord(N_SMALL - 1)} a ${ord(N_SMALL)} pomiarem. Za nim stoi ${fmtInt(N_SMALL)} × ${fmtInt(100 - P_TOP)} / 100 = ${fmtNum(expectedBehind(N_SMALL, P_TOP), 1)} pomiaru, więc wynik zależy tylko od dwóch największych.`,
    ],
    explanation: `${pName(P_TOP)} z ${pomiarowGen(N_SMALL)} to w praktyce maksimum: zależy od dwóch największych pomiarów i skacze razem z nimi. Podawaj je jako „maksimum z ${pomiarowGen(N_SMALL)}”. Żeby za ${pName(P_TOP)} stało ${fmtInt(K_BEHIND)} pomiarów, potrzeba ${fmtInt(K_BEHIND)} × 100 / ${fmtInt(100 - P_TOP)} = ${fmtInt((K_BEHIND * 100) / (100 - P_TOP))} pomiarów.`,
    samples: { correct: ['maks'], wrong: ['za-malo'] },
  },
  {
    kind: 'liczbowe',
    id: '1.2-z3',
    title: `Mediana z ${fmtInt(NINE_N)} sesji`,
    prompt: `${fmtInt(NINE_N)} sesji, czas klatki w kolejności zapisu: ${list(NINE)} ms.\n\n**Ile wynosi mediana?**`,
    answer: NINE_MED,
    tolerance: 0.05,
    unit: 'ms',
    answerText: ms(NINE_MED),
    mistakes: [
      { value: NINE_UNSORTED_MID, message: 'To środkowa liczba w kolejności zapisu. Mediana to środek szeregu — najpierw trzeba ustawić wartości od najmniejszej.' },
      { value: NINE_MEAN, message: 'To średnia: suma podzielona przez liczbę sesji. Mediana nie sumuje wartości, tylko szuka środkowego miejsca w szeregu.' },
    ],
    hints: [
      'Najpierw ustaw wartości od najmniejszej do największej. Kolejność zapisu nie ma znaczenia.',
      `Przy ${fmtInt(NINE_N)} wartościach środek wypada na jednym miejscu: (${fmtInt(NINE_N)} + 1) / 2 = ${fmtInt(NINE_PLACE)}. Mediana to wartość z tego miejsca w szeregu.`,
      `Szereg: ${list(NINE_SORTED)}. Miejsce = (${fmtInt(NINE_N)} + 1) / 2 = ${fmtInt(NINE_N + 1)} / 2 = ${fmtInt(NINE_PLACE)}. ${ord(NINE_PLACE)} wartość w szeregu to ${fmtInt(NINE_MED)} ms.`,
    ],
    solution: [`Szereg: ${list(NINE_SORTED)}.`, `miejsce mediany = (liczba + 1) / 2 = (${fmtInt(NINE_N)} + 1) / 2 = ${fmtInt(NINE_PLACE)}`, `mediana = ${ord(NINE_PLACE)} wartość w szeregu = ${fmtInt(NINE_MED)} ms`],
    explanation: `Mediana = ${ms(NINE_MED)}: ${fmtInt(NINE_PLACE - 1)} sesje są krótsze, ${fmtInt(NINE_N - NINE_PLACE)} dłuższe. Średnia wynosi ${fmtInt(NINE_SUM)} / ${fmtInt(NINE_N)} = ${fmtNum(NINE_MEAN, 2)} ms — wyżej, bo ciągnie ją sesja z ${ms(NINE_SORTED[NINE_N - 1])}. Na medianę ta sesja nie ma wpływu.`,
    samples: { correct: fmtInt(NINE_MED), wrong: fmtInt(NINE_UNSORTED_MID) },
  },
  {
    kind: 'kolejnosc',
    id: '1.2-z4',
    title: 'Przepis na pXX',
    prompt: 'Ułóż kroki liczenia percentyla pXX (interpolacja, jak numpy i `PERCENTILE_CONT`) w dobrej kolejności.',
    items: [
      { id: 'szereg', text: 'Ustaw wartości od najmniejszej do największej.', why: 'Percentyl czyta się z miejsca w szeregu; kolejność zapisu nic nie mówi.' },
      { id: 'miejsce', text: 'Policz miejsce = 1 + (liczba − 1) × XX / 100.', why: 'Pierwsza wartość to 0% drogi, ostatnia 100%; między nimi jest liczba − 1 równych odstępów.' },
      { id: 'calkowite', text: 'Weź wartość z miejsca całkowitego (część miejsca przed przecinkiem).', why: 'To dolny z dwóch pomiarów, między którymi leży percentyl.' },
      { id: 'ulamek', text: 'Dołóż ułamek miejsca × różnicę do następnej wartości.', why: 'Ułamek mówi, jaką część odstępu do następnego pomiaru trzeba przejść: to interpolacja.' },
      { id: 'sprawdz', text: 'Sprawdź, ile wartości stoi za wynikiem.', why: 'Jeśli za percentylem stoi mniej niż kilka pomiarów, wynik to w praktyce maksimum i skacze między próbami.' },
    ],
    hints: [
      'Zacznij od tego, bez czego nie da się mówić o „miejscu” wartości.',
      'Najpierw miejsce, potem dwie wartości wokół niego, na końcu kontrola wyniku.',
      `Przykład z lekcji: szereg ${pomiarowGen(FRAMES.length)}, miejsce = 1 + ${fmtInt(FRAMES.length - 1)} × ${p01} = ${fmtNum(L90.place, 2)}, ${ord(L90.left)} wartość (${fmtInt(L90.lo)}), dołożenie ${fmtNum(L90.frac, 2)} odstępu do ${fmtInt(L90.hi)}, a na koniec sprawdzenie, ile pomiarów stoi wyżej.`,
    ],
    explanation: 'Szereg → miejsce → wartość z miejsca całkowitego → dołożenie ułamka odstępu → kontrola, ile danych stoi za wynikiem. Ostatni krok łatwo pominąć, a to on mówi, czy wysokiemu percentylowi można wierzyć.',
    samples: { correct: ['szereg', 'miejsce', 'calkowite', 'ulamek', 'sprawdz'], wrong: ['miejsce', 'szereg', 'calkowite', 'ulamek', 'sprawdz'] },
  },
  {
    kind: 'predykcja',
    id: '1.2-z5',
    title: 'Która chmura jest szersza',
    prompt: `${fmtInt(REPEATS)} razy losujemy ${pomiarow(N_SMALL)} czasu klatki i z każdego losowania liczymy medianę oraz ${pName(P_TOP)}. Patrzymy na pas środkowych ${fmtInt(BAND)}% wyników każdej z tych dwóch liczb.\n\n**Ile razy szerszy będzie pas ${pName(P_TOP)} niż pas median?**`,
    input: {
      type: 'choice',
      options: [
        { id: 'tyle', text: 'około tyle samo' },
        { id: 'kilka', text: '2–3 razy' },
        { id: 'ponad', text: `ponad ${fmtInt(RATIO_FEW)} razy` },
      ],
    },
    demo: cloudDemo,
    hints: [
      'Od ilu pomiarów zależy mediana, a od ilu p99?',
      `Za ${pName(P_TOP)} z ${pomiarowGen(N_SMALL)} stoi mniej niż jeden pomiar. Mediana ma po obu stronach po połowie pomiarów.`,
      `Za ${pName(P_TOP)} stoi ${fmtInt(N_SMALL)} × ${fmtInt(100 - P_TOP)} / 100 = ${fmtNum(expectedBehind(N_SMALL, P_TOP), 1)} pomiaru, więc ${pName(P_TOP)} skacze razem z największym pomiarem, a w długim ogonie ten skacze o wiele milisekund. Mediana stoi w gęstym środku szeregu i przesuwa się o ułamki milisekundy.`,
    ],
    explanation: `Pas ${pName(P_TOP)} jest wielokrotnie szerszy: ${pName(P_TOP)} zależy od jednego–dwóch pomiarów z ogona, mediana od środka szeregu.`,
    reveal: cloudReveal,
    samples: { correct: 'ponad', wrong: 'tyle' },
  },
  {
    kind: 'znajdz-blad',
    id: '1.2-z6',
    title: 'Połowa sesji, połowa czasu?',
    prompt: 'Analityk opisuje długość sesji. Które zdanie jest błędne?',
    context: `${fmtInt(DUR_N)} sesji w Stacji. Mediana długości sesji = ${fmtInt(DUR_MED)} min; rozkład ma [[długi ogon]]: nieliczne sesje trwają godzinami.`,
    segments: [
      { id: 's1', text: `Połowa sesji trwa krócej niż ${fmtInt(DUR_MED)} min.`, isError: false, why: 'Dobrze: tak brzmi definicja mediany — połowa sesji krótsza, połowa dłuższa.' },
      {
        id: 's2',
        text: `Więc połowa czasu gry przypada na sesje krótsze niż ${fmtInt(DUR_MED)} min.`,
        isError: true,
        why: `Błąd: krótkie sesje to połowa sesji, ale mają mało minut. Przy takim długim ogonie przypada na nie tylko ok. ${fmtInt(Math.round(100 * SHORT_MINUTES_SHARE))}% minut gry; resztę zbierają długie sesje.`,
      },
      { id: 's3', text: `${pName(P_MAIN)} = ${fmtInt(Math.round(DUR_P90))} min: ${fmtInt(100 - P_MAIN)}% sesji trwa dłużej.`, isError: false, why: `Dobrze: za ${pName(P_MAIN)} stoi ${fmtInt(100 - P_MAIN)}% sesji — liczonych sztukami.` },
      {
        id: 's4',
        text: `${pName(P_TOP)} z tych ${fmtInt(DUR_N)} sesji jest wiarygodne, bo stoi za nim ${fmtInt(DUR_BEHIND_99)} sesji.`,
        isError: false,
        why: `Dobrze: ${fmtInt(DUR_N)} × ${fmtInt(100 - P_TOP)} / 100 = ${fmtInt(DUR_BEHIND_99)} sesji za percentylem — tyle, ile reguła z lekcji wymaga.`,
      },
    ],
    correctReasoning: `Percentyl dzieli liczbę sesji, nie sumę minut. Połowa sesji jest krótsza niż ${fmtInt(DUR_MED)} min, ale te krótkie sesje dają tylko ok. ${fmtInt(Math.round(100 * SHORT_MINUTES_SHARE))}% całego czasu gry.`,
    hints: [
      'Czego dotyczy „połowa” w definicji mediany: sesji czy minut?',
      'Długie sesje to mniejszość sesji, ale każda ma bardzo dużo minut.',
      `Zdanie 2 jest błędne: mediana dzieli na pół liczbę sesji. Na sesje krótsze niż ${fmtInt(DUR_MED)} min przypada tylko ok. ${fmtInt(Math.round(100 * SHORT_MINUTES_SHARE))}% minut gry.`,
    ],
    explanation: `Mediana i percentyle mówią o liczbie sesji. Pytanie „ile czasu gry” to inna miara: suma minut, w której długi ogon waży bardzo dużo (ok. ${fmtInt(Math.round(100 - 100 * SHORT_MINUTES_SHARE))}% minut przypada na sesje dłuższe od mediany).`,
    samples: { correct: ['s2'], wrong: ['s4'] },
  },
];

function pomiarowLoc(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'pomiarze' : 'pomiarach'}`;
}
