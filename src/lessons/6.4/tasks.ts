/**
 * Lekcja 6.4 — trzy zadania ze specyfikacji: 1 wybór (trzy tarcze z innego badania), 2 liczbowe (błąd łączny
 * z obciążenia i rozrzutu), 3 predykcja (błąd łączny C przy 1 000 zdarzeń dziennie, scena: tarcze przy suwaku 1 000).
 * Liczby w treściach: stałe z model.ts (Z1, Z2, Z3, ANCHORS).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Readout, Task } from '../../engine/types';
import { ANCHORS, ESTS, N0, OFFSET, SHRINK, STREAM_SIM, Z1, Z2, Z3, DEFAULT_WORLD, rmseOf, scoreOf, shrinkShots, simulate, truthAt, type Est, type Score } from './model';
import { CAM_TOP, RECIPE, dni, m, przyZdarzeniach, targetsScene, zdarzen } from './scene';

// ───────────────────────────── zadanie 1: wybór ─────────────────────────────

const f1 = (x: number): string => fmtNum(x, 1);
const sq = (x: number): string => fmtFixed(x * x, 2);
const Z1_RMSE: Record<Est, number> = { A: rmseOf(...Z1.A), B: rmseOf(...Z1.B), C: rmseOf(...Z1.C) };
const desc = (e: Est): string => `obciążenie ${f1(Z1[e][0])} m, rozrzut ${f1(Z1[e][1])} m`;
/** „√(0,3² + 0,4²) = √(0,09 + 0,16)” */
const z1Sum = (e: Est): string => `√(${f1(Z1[e][0])}² + ${f1(Z1[e][1])}²) = √(${sq(Z1[e][0])} + ${sq(Z1[e][1])})`;
const z1Root = (e: Est): string => `√${fmtFixed(Z1[e][0] ** 2 + Z1[e][1] ** 2, 2)} = ${fmtFixed(Z1_RMSE[e], 2)} m`;

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

const Z2_ANSWER = rmseOf(Z2.bias, Z2.spread);
const Z2_B2 = Z2.bias * Z2.bias;
const Z2_S2 = Z2.spread * Z2.spread;

// ───────────────────────────── zadanie 3: predykcja ─────────────────────────────

interface BigState {
  a: Float64Array;
  b: Float64Array;
}

const bigCache = new WeakMap<Float64Array, Record<Est, Score>>();
function bigScores(s: BigState): Record<Est, Score> {
  let r = bigCache.get(s.a);
  if (!r) {
    r = { A: scoreOf(s.a), B: scoreOf(s.b), C: scoreOf(shrinkShots(s.a, SHRINK, OFFSET)) };
    bigCache.set(s.a, r);
  }
  return r;
}

const bigDemo: Demo<BigState> = {
  params: [],
  init(env) {
    const sims = simulate(env.rng(STREAM_SIM), Z3.n, DEFAULT_WORLD, Z3.days, `${env.seed}|z3`);
    return { a: sims.a, b: sims.b };
  },
  view(s) {
    const sc = bigScores(s);
    return targetsScene({
      shots: { A: s.a, B: s.b, C: shrinkShots(s.a, SHRINK, OFFSET) },
      count: Z3.days,
      centers: sc,
      readouts: sc,
      truth: true,
      truthXZ: truthAt(OFFSET),
      camera: CAM_TOP,
      emphasize: ['C'],
      caption: `Widok z góry: ${dni(Z3.days)} po ${zdarzen(Z3.n)}. Grupa C skurczyła się do punktu, ale ten punkt nie leży w środku pierścieni.`,
    });
  },
  readouts(s): Readout[] {
    const c = bigScores(s).C;
    return [
      { label: 'obciążenie C (m)', text: fmtFixed(c.bias, 2), value: c.bias, tag: 'srodek-C' },
      { label: 'rozrzut C (m)', text: fmtFixed(c.spread, 2), value: c.spread, tag: 'C' },
      { label: 'błąd łączny C (m)', text: fmtFixed(c.rmse, 2), value: c.rmse, tag: 'C', strong: true },
    ];
  },
};

const A10 = ANCHORS[N0].C;
const SHRINK_RATIO = Math.sqrt(Z3.n / N0);
const Z3_SPREAD = A10[1] / SHRINK_RATIO;
const Z3_RMSE = rmseOf(A10[0], Z3_SPREAD);

/** Werdykt zadania 3 (eksport do testów). */
export function z3Verdict(v: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (v >= Z3.lo && v <= Z3.hi) return 'trafione';
  return Math.abs(v - truth) <= 0.15 ? 'blisko' : 'daleko';
}

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'wybor',
    id: '6.4-z1',
    title: 'Wybierz przepis z trzech tarcz',
    prompt: `Inne badanie, trzy przepisy na ten sam środek. Po tysiącu symulowanych dni tarcze dały: **A** — ${desc('A')}; **B** — ${desc('B')}; **C** — ${desc('C')}. **Który przepis ma najmniejszy błąd łączny?**`,
    options: [
      { id: 'A', text: 'A', correct: false, why: `Kusi, bo A jest nieobciążony — średnio trafia w prawdę. Ale rozrzut ${f1(Z1.A[1])} m zostaje w całości: ${z1Root('A')}.` },
      { id: 'B', text: 'B', correct: true, why: `${z1Sum('B')} = ${z1Root('B')}. Ani obciążenie, ani rozrzut nie jest najmniejsze, ale razem dają najmniej.` },
      { id: 'C', text: 'C', correct: false, why: `Kusi, bo C ma najciaśniejszą grupę. Ale przesunięcie o ${f1(Z1.C[0])} m wraca w każdym strzale: ${z1Sum('C')} = ${z1Root('C')}.` },
    ],
    hints: [
      'Dla każdej tarczy policz pierwiastek z (obciążenie² + rozrzut²). Nie wybieraj po jednym składniku.',
      `A: √(${f1(Z1.A[0])}² + ${f1(Z1.A[1])}²) = √${sq(Z1.A[1])}. B: ${z1Sum('B')}. C: ${z1Sum('C')}.`,
      `A: ${z1Root('A')}. B: ${z1Sum('B')} = ${z1Root('B')}. C: ${z1Sum('C')} = ${z1Root('C')}. Najmniejszy błąd łączny ma B.`,
    ],
    explanation: `B: ${z1Sum('B')} = ${z1Root('B')}. A (${fmtFixed(Z1_RMSE.A, 2)} m) przegrywa przez rozrzut, C (${fmtFixed(Z1_RMSE.C, 2)} m) przez przesunięcie. Najlepszy przepis nie musi wygrywać w żadnym składniku z osobna.`,
    samples: { correct: ['B'], wrong: ['C'] },
  },
  {
    kind: 'liczbowe',
    id: '6.4-z2',
    title: 'Błąd łączny z dwóch składników',
    prompt: `Przepis ma obciążenie **${f1(Z2.bias)} m** i rozrzut **${f1(Z2.spread)} m**. **Ile wynosi jego błąd łączny?** Podaj w metrach.`,
    answer: Z2_ANSWER,
    tolerance: Z2.tol,
    answerText: m(Z2_ANSWER, 1),
    unit: 'm',
    mistakes: [
      { value: Z2.bias + Z2.spread, message: 'Obciążenie i rozrzut zostały dodane wprost. Te dwa błędy składają się jak boki trójkąta prostokątnego: dodaje się ich kwadraty, a potem bierze pierwiastek.' },
      { value: Z2_B2 + Z2_S2, message: 'To suma kwadratów, czyli średni kwadrat błędu w metrach kwadratowych. Brakuje ostatniego kroku, który wraca do metrów.' },
      { value: Z2.bias - Z2.spread, message: 'To różnica obciążenia i rozrzutu. Oba błędy się dokładają, a nie znoszą.' },
    ],
    solution: [
      'błąd łączny = pierwiastek z (obciążenie² + rozrzut²)',
      `obciążenie² = ${f1(Z2.bias)} × ${f1(Z2.bias)} = ${sq(Z2.bias)}; rozrzut² = ${f1(Z2.spread)} × ${f1(Z2.spread)} = ${sq(Z2.spread)}`,
      `suma = ${sq(Z2.bias)} + ${sq(Z2.spread)} = ${fmtFixed(Z2_B2 + Z2_S2, 2)}`,
      `błąd łączny = √${fmtFixed(Z2_B2 + Z2_S2, 2)} = ${m(Z2_ANSWER, 1)}`,
    ],
    hints: [
      'Błąd łączny to pierwiastek ze średniego kwadratu odległości od prawdy. Jak rozkłada się na obciążenie i rozrzut?',
      `Podnieś oba składniki do kwadratu i dodaj: ${sq(Z2.bias)} + ${sq(Z2.spread)}.`,
      `${f1(Z2.bias)} × ${f1(Z2.bias)} = ${sq(Z2.bias)}; ${f1(Z2.spread)} × ${f1(Z2.spread)} = ${sq(Z2.spread)}; ${sq(Z2.bias)} + ${sq(Z2.spread)} = ${fmtFixed(Z2_B2 + Z2_S2, 2)}; pierwiastek z ${fmtFixed(Z2_B2 + Z2_S2, 2)} to ${fmtNum(Z2_ANSWER, 1)}.`,
    ],
    explanation: `√(${sq(Z2.bias)} + ${sq(Z2.spread)}) = √${fmtFixed(Z2_B2 + Z2_S2, 2)} = ${m(Z2_ANSWER, 1)}. Błąd łączny jest większy od każdego składnika, ale mniejszy od ich sumy (${m(Z2.bias + Z2.spread, 1)}).`,
    samples: { correct: fmtFixed(Z2_ANSWER, 2), wrong: fmtFixed(Z2.bias + Z2.spread, 1) },
  },
  {
    kind: 'predykcja',
    id: '6.4-z3',
    title: `Przepis C przy ${przyZdarzeniach(Z3.n)}`,
    prompt: `Przepis C (${RECIPE.C}) dostaje teraz ${zdarzen(Z3.n)} dziennie zamiast ok. ${fmtInt(N0)}. **Jaki będzie jego błąd łączny?** Podaj w metrach.`,
    input: { type: 'number', min: 0, max: 2, step: 0.01, unit: 'm', format: (v) => m(v) },
    demo: bigDemo,
    hints: [
      'Który z dwóch składników błędu łącznego zależy od liczby zdarzeń, a który nie?',
      `Rozrzut maleje jak 1 / pierwiastek z liczebności, więc gdy zdarzeń jest ${krotnieWiecej()} więcej, robi się ok. ${fmtInt(SHRINK_RATIO)} razy mniejszy. Obciążenie C to skutek ściągania do środka Areny — liczba zdarzeń go nie zmienia.`,
      `Przy ${przyZdarzeniach(N0)}: obciążenie C ok. ${m(A10[0])}, rozrzut ok. ${m(A10[1])}. Przy ${przyZdarzeniach(Z3.n)}: rozrzut ok. ${fmtFixed(A10[1], 2)} / ${fmtInt(SHRINK_RATIO)} ≈ ${m(Z3_SPREAD)}, obciążenie bez zmian. Błąd łączny ≈ √(${fmtFixed(A10[0], 2)}² + ${fmtFixed(Z3_SPREAD, 2)}²) ≈ ${m(Z3_RMSE)}.`,
    ],
    explanation: `Większa próba zmniejsza tylko rozrzut. Przesunięcie C o ok. ${m(A10[0])} zostaje, więc błąd łączny zatrzymuje się na ok. ${m(Z3_RMSE)}. Tak wygląda przepis, który nie jest zgodny.`,
    reveal(answer, state) {
      const c = bigScores(state as BigState).C;
      const v = Number(answer);
      const verdict = z3Verdict(v, c.rmse);
      const note =
        v < c.bias / 2
          ? ' Większa próba zmniejsza tylko rozrzut — przesunięcie zostaje.'
          : v > Z3.hi
            ? ' Rozrzut przy tylu zdarzeniach jest już mały, więc błąd łączny prawie równa się obciążeniu.'
            : '';
      return {
        truthText: `${m(c.rmse)} (obciążenie ${m(c.bias)}, rozrzut ${m(c.spread)})`,
        verdict,
        comment: `W tym losowaniu: obciążenie C ${m(c.bias)}, rozrzut ${m(c.spread)}, błąd łączny ${m(c.rmse)}.${note}`,
      };
    },
    samples: { correct: 0.51, wrong: 0.03 },
  },
];

function krotnieWiecej(): string {
  return `${fmtInt(Z3.n / N0)} razy`;
}

/** Do testów. */
export const _test = { Z1_RMSE, Z2_ANSWER, Z3_RMSE, ESTS };
