/**
 * Lekcja 6.4 — pułapki (widok z góry, kamera ortograficzna):
 *   1. „nieobciążony znaczy najlepszy” — suwak liczebności, błąd łączny A i C obok siebie,
 *   2. „najciaśniejsza grupa jest najlepsza” — przełącznik „pokaż prawdę”: bez pierścieni C wygląda na zwycięzcę.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { ANCHORS, DAYS, ESTS, N0, N_VALUES, OFFSET, SHRINK, simsFor, scoreOf, shrinkShots, truthAt, type Est, type Score } from './model';
import { CAM_TOP, NAME, dni, m, przyZdarzeniach, rmseFormula, targetsScene, zdarzen } from './scene';

interface TrapState {
  n: number;
  truth: boolean;
  a: Float64Array;
  b: Float64Array;
}

const scoreCache = new WeakMap<Float64Array, Record<Est, Score>>();
function scores(s: TrapState): Record<Est, Score> {
  let r = scoreCache.get(s.a);
  if (!r) {
    const c = shrinkShots(s.a, SHRINK, OFFSET);
    r = { A: scoreOf(s.a), B: scoreOf(s.b), C: scoreOf(c) };
    scoreCache.set(s.a, r);
  }
  return r;
}

const shots = (s: TrapState): Record<Est, Float64Array> => ({ A: s.a, B: s.b, C: shrinkShots(s.a, SHRINK, OFFSET) });

// ───────────────────────────── 1. nieobciążony = najlepszy? ─────────────────────────────

const N_SMALL = N_VALUES[0];
const N_BIG = N_VALUES[N_VALUES.length - 1];

const sizeDemo: Demo<TrapState> = {
  params: [{ id: 'n', label: 'Zdarzeń dziennie', kind: 'slider', default: N_SMALL, values: [...N_VALUES], format: (v) => zdarzen(v) }],
  intro: `Każde ustawienie suwaka to ${dni(DAYS)} po tyle samo zdarzeń. Patrz na błąd łączny pod tarczami A i C.`,
  init(env) {
    const n = typeof env.params.n === 'number' && N_VALUES.includes(env.params.n) ? env.params.n : N_SMALL;
    const sims = simsFor(env, n);
    return { n, truth: true, a: sims.a, b: sims.b };
  },
  view(s) {
    const sc = scores(s);
    const c = sc.C.rmse;
    const a = sc.A.rmse;
    const cmp = c < a ? 'C trafia lepiej niż A' : c > a ? 'A trafia lepiej niż C' : 'A i C remisują';
    return targetsScene({ shots: shots(s), count: DAYS, centers: sc, readouts: sc, truth: true, truthXZ: truthAt(OFFSET), camera: CAM_TOP, emphasize: ['A', 'C'], caption: `Widok z góry, ${dni(DAYS)} po ${zdarzen(s.n)}. W tym losowaniu ${cmp} (A ${m(a)}, C ${m(c)}).` });
  },
  readouts(s): Readout[] {
    const sc = scores(s);
    return [
      { label: 'błąd łączny A: średnia (m)', text: fmtFixed(sc.A.rmse, 2), value: sc.A.rmse, tag: 'A', strong: true },
      { label: 'błąd łączny C: pół na pół (m)', text: fmtFixed(sc.C.rmse, 2), value: sc.C.rmse, tag: 'C', strong: true },
      { label: 'obciążenie A (m)', text: fmtFixed(sc.A.bias, 2), value: sc.A.bias, tag: 'srodek-A' },
      { label: 'obciążenie C (m)', text: fmtFixed(sc.C.bias, 2), value: sc.C.bias, tag: 'srodek-C' },
    ];
  },
  formulas: (s) => [rmseFormula('A', scores(s).A), rmseFormula('C', scores(s).C)],
};

// ───────────────────────────── 2. najciaśniejsza grupa = najlepsza? ─────────────────────────────

const truthDemo: Demo<TrapState> = {
  params: [{ id: 'truth', label: 'Pokaż prawdę', kind: 'toggle', default: false }],
  intro: 'Najpierw patrz bez prawdy: tak wyglądają dane, gdy nie znamy prawdziwego środka usterki. Potem włącz prawdę.',
  init(env) {
    const sims = simsFor(env, N0);
    return { n: N0, truth: env.params.truth === true, a: sims.a, b: sims.b };
  },
  view(s) {
    const sc = scores(s);
    const tight = ESTS.filter((e) => sc[e].spread === Math.min(...ESTS.map((x) => sc[x].spread)));
    const cap = s.truth
      ? `Z prawdą: pierścienie i pręt w ich środku. Grupa C stoi ${m(sc.C.bias)} od prawdy.`
      : `Bez prawdy widać tylko grupy strzałów. Najciaśniejsza: ${tight.map((e) => `${e} (${NAME[e]})`).join(', ')}.`;
    return targetsScene({ shots: shots(s), count: DAYS, centers: sc, readouts: sc, truth: s.truth, truthXZ: truthAt(OFFSET), camera: CAM_TOP, caption: `${cap} ${dni(DAYS)} po ${zdarzen(s.n)}.` });
  },
  readouts(s): Readout[] {
    const sc = scores(s);
    const out: Readout[] = ESTS.map((e) => ({ label: `rozrzut ${e}: ${NAME[e]} (m)`, text: fmtFixed(sc[e].spread, 2), value: sc[e].spread, tag: e, strong: !s.truth }));
    if (s.truth) out.push(...ESTS.map((e): Readout => ({ label: `błąd łączny ${e}: ${NAME[e]} (m)`, text: fmtFixed(sc[e].rmse, 2), value: sc[e].rmse, tag: e, strong: true })));
    return out;
  },
};

const A5 = ANCHORS[N_SMALL];
const A10 = ANCHORS[N0];

export const traps: Trap[] = [
  {
    id: 'nieobciazony',
    title: 'Nieobciążony znaczy najlepszy',
    claim: '„Średnia trafia średnio w prawdę, więc ją biorę.”',
    body: `Brak obciążenia to połowa oceny. B też jest nieobciążony, a ma mniejszy rozrzut, więc trafia bliżej (przy ${przyZdarzeniach(N0)} zwykle ${m(A10.B[2])} wobec ${m(A10.A[2])}). A przy bardzo małych próbach nawet obciążony C wygrywa ze średnią: przy ${przyZdarzeniach(N_SMALL)} zwykle C ${m(A5.C[2])}, A ${m(A5.A[2])}. Ściąganie do środka Areny uspokaja strzały bardziej, niż je przesuwa. Przy dużych próbach jest odwrotnie: rozrzut A znika, przesunięcie C zostaje. O wyborze rozstrzyga błąd łączny przy liczebności, którą naprawdę macie.`,
    watch: `Przesuń suwak od ${fmtInt(N_SMALL)} do ${fmtInt(N_BIG)} zdarzeń i porównuj błąd łączny pod tarczami A i C. Znajdź liczebność, przy której A wyprzedza C.`,
    demo: sizeDemo,
    fix: { lessonId: '1.3', text: 'Średnia ucinana: inny przepis odporny na skrajne wartości' },
  },
  {
    id: 'najciasniejsza',
    title: 'Najciaśniejsza grupa strzałów jest najlepsza',
    claim: '„C daje najbardziej powtarzalne wyniki, więc mu ufam.”',
    body: `Powtarzalność to mały rozrzut, a nie trafność. C powtarzalnie mija się z usterką o ok. ${m(A10.C[0])}, bo każdy strzał ciągnie w stronę środka Areny. W prawdziwych danych tego nie widać: nie znamy prawdziwego środka, więc mamy tylko grupę strzałów i jej rozrzut. Obciążenie da się sprawdzić jedynie porównaniem z niezależnym źródłem, np. z pozycją usterki potwierdzoną przez testerów (lekcja 5.23).`,
    watch: 'Popatrz na tarcze bez prawdy i wybierz „zwycięzcę”. Potem włącz „Pokaż prawdę” i sprawdź, gdzie stoi grupa C względem pierścieni.',
    demo: truthDemo,
    fix: { lessonId: '5.23', text: 'Sprawdzanie obciążenia porównaniem z niezależnym źródłem' },
  },
];
