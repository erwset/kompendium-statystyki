/**
 * Szablon karty testu (src/engine/testCard): minimalna karta z samymi krokami 'pytanie' i 'odpowiedz'
 * (resztę etapów dopełnia szablon), nakładka, świat bez efektu (ciągły i dyskretny), symulacja, zadania stałe.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import {
  BANDS,
  CARD_CAMERA,
  CARD_RESERVED_PX,
  cardIntrusions,
  cardLayoutProblems,
  estimateTableSize,
  breakAssumptionTask,
  buildTestCard,
  byHandTask,
  completeSteps,
  drawPerData,
  findErrorTask,
  formulasFromSteps,
  isExtreme,
  nullActors,
  permutationDraw,
  shownCount,
  tNull,
  type DiscreteNull,
  type TestCardSpec,
} from '../../src/engine/testCard';
import type { BlocksSpec, Demo, TableOverlay } from '../../src/engine/types';
import { binomialPmf } from '../../src/stats/dist';
import { binomialTest, welchTTest } from '../../src/stats/htest';
import { describeLesson, runSteps } from './lessonHarness';

interface D {
  a: number[];
  b: number[];
}

const A = [21.0, 23.5, 19.0, 24.5, 22.0];
const B = [18.5, 20.0, 17.0, 21.5, 18.0];
const welchT = (a: ArrayLike<number>, b: ArrayLike<number>): number => welchTTest(a, b).statistic;

const sandbox: Demo<{ x: number }> = { params: [], init: (env) => ({ x: env.rng(5).float() }), view: () => ({ camera: { mode: 'ortho', position: [0, 0, 10], target: [0, 0, 0], viewHeight: 4, viewWidth: 6 }, actors: [] }) };

const fixedTasks = {
  byHand: byHandTask({ id: 'k-z1', prompt: 'Policz t Welcha.', result: welchTTest(A, B), digits: 2, tolerance: 0.02, solution: ['t = różnica / szum.'], showSteps: [{ key: 'standardError', digits: 3 }], mistakes: [{ value: -1.08, message: 'Wariancje podziel przez liczebności.' }], hints: ['a', 'b', 'c'], explanation: 'Sygnał przez szum.' }),
  findError: findErrorTask({ id: 'k-z2', segments: [{ text: 'Zdanie dobre.', isError: false, why: 'ok' }, { text: 'Zdanie złe.', isError: true, why: 'źle' }], correctReasoning: 'Tak trzeba.', hints: ['a', 'b', 'c'], explanation: 'Wyjaśnienie.' }),
  breakAssumption: breakAssumptionTask({
    id: 'k-z3',
    prompt: 'Znajdź najmniejsze ustawienie powyżej progu.',
    param: { id: 'k', label: 'ustawienie', values: [1, 2, 3, 4], format: (v) => String(v) },
    rates: () => [0.02, 0.04, 0.09, 0.15],
    threshold: 0.05,
    pick: 'smallest',
    expected: 3,
    worlds: 100,
    rateName: 'alarmy',
    hints: ['a', 'b', 'c'],
    explanation: 'Wyjaśnienie.',
  }),
};

const spec: TestCardSpec<D> = {
  id: '_karta',
  title: 'Karta próbna',
  level: 'rdzeń',
  requires: [],
  question: 'Czy średnia się zmieniła?',
  data: (env) => ({ a: A.map((x) => x + env.rng(1).float() * 0.01), b: B }),
  test: (d) => welchTTest(d.a, d.b),
  card: { pytanie: 'czy średnia spadła?', dane: (c) => `${c.data.a.length} + ${c.data.b.length}`, miara: (c) => `t = ${c.result.statistic.toFixed(2).replace('.', ',').replace('-', '−')}` },
  nullDist: tNull(),
  simulation: { kind: 'permutation', name: 'tasowanie', resamples: 500, draw: drawPerData((d: D) => permutationDraw(d.a, d.b, welchT)), axis: 'null' },
  assumptions: [{ short: 'niezależne', text: 'sesje niezależne;' }, { short: 'dzwon średnich', text: 'średnie bliskie dzwonu.' }],
  steps: [
    { id: 'p', stage: 'pytanie', title: 'Pytanie', what: 'Dwie grupy.', why: 'Porównujemy średnie.' },
    { id: 'o', stage: 'odpowiedz', title: 'Odpowiedź', what: (c) => `p = ${c.result.pValue.toFixed(3).replace('.', ',')}.`, why: 'Tak odpowiadamy.' },
  ],
  sandbox,
  traps: [],
  fixedTasks,
  sheet: { words: [{ name: 't', formula: 'różnica / szum' }], english: [{ pl: 't', en: 't' }], python: [{ title: 'py', code: 'x = 1' }], sql: [{ title: 'sql', code: 'SELECT 1' }], links: [{ label: 'x', lessonId: '7.1' }] },
};

const lesson = buildTestCard(spec);

describeLesson(lesson, 'karta próbna (szablon)');

describe('szablon karty testu', () => {
  it('dopełnia brakujące etapy przed odpowiedzią, w stałej kolejności', () => {
    expect(lesson.steps.map((s) => s.id)).toEqual(['p', 'algorytm', 'swiat', 'zalozenia', 'efekt', 'symulacja', 'o']);
    expect(() => completeSteps({ ...spec, steps: spec.steps.slice(1) })).toThrow(/pierwszy krok/);
    expect(() => completeSteps({ ...spec, steps: [spec.steps[0], { id: 'm', stage: 'miara', title: 'm' }, spec.steps[1]] })).toThrow(/what i why/);
  });

  it('nakładka wypełnia się po kolei; świat bez efektu od etapu swiat, histogram od symulacji', () => {
    const { views, states } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    expect(filled).toEqual([1, 2, 3, 5, 6, 7, 8, 8]);
    const has = (i: number, id: string): boolean => views[i].actors.some((a) => a.id === id);
    expect(has(2, 'null-curve')).toBe(false);
    expect(has(3, 'null-curve')).toBe(true);
    expect(has(5, 'sim-hist')).toBe(false);
    expect(has(6, 'sim-hist')).toBe(true);
    expect(states[5].sim).toBeNull();
    const sim = states[6].sim!;
    expect(sim.values.length).toBe(500);
    expect(sim.pValue).toBeCloseTo((sim.extreme + 1) / 501, 12);
  });

  it('animacja symulacji: histogram narasta, końce = obrazy stanów', () => {
    const { env, states } = runSteps(lesson, 1);
    const k = lesson.steps.findIndex((s) => s.id === 'symulacja');
    const anim = lesson.steps[k].animate!;
    expect(anim.frame(states[k], states[k + 1], 0, env)).toEqual(lesson.view(states[k], env));
    expect(anim.frame(states[k], states[k + 1], 1, env)).toEqual(lesson.view(states[k + 1], env));
    expect(shownCount(10_000, 0.5)).toBeGreaterThan(1);
    expect(shownCount(10_000, 0.5)).toBeLessThan(5_000);
  });

  it('wzory z kroków TestResult: liczby zgodne z wynikiem', () => {
    const r = welchTTest(A, B);
    const f = formulasFromSteps(r);
    expect(f.length).toBe(r.steps.length);
    expect(f.find((x) => x.result.label === 't')!.result.value).toBe(r.statistic);
  });

  it('rozkład dyskretny: słupki „co najmniej tak skrajne” w kolorze accent', () => {
    const r = binomialTest(2, 25, 0.3);
    const disc: DiscreteNull = { kind: 'discrete', name: () => 'dwumianowy', axisTitle: 'przycięcia', pmf: () => Array.from({ length: 26 }, (_, x) => ({ x, p: binomialPmf(x, 25, 0.3) })), observed: () => 2, center: 7.5 };
    const bars = nullActors(disc, r, BANDS.bottom).find((a) => a.id === 'null-bars') as BlocksSpec;
    const accent = bars.items.filter((b) => b.color === 'accent').map((b) => Number(String(b.key).slice(3)));
    expect(accent).toContain(0);
    expect(accent).toContain(2);
    expect(accent).not.toContain(5);
    expect(isExtreme(-3, 2, 'two-sided')).toBe(true);
    expect(isExtreme(1, 2, 'greater')).toBe(false);
  });

  it('zadania stałe: samples, rozwiązanie z kroków, manipulacja wybiera najmniejsze ustawienie powyżej progu', () => {
    expect(gradeTask(fixedTasks.byHand, fixedTasks.byHand.samples.correct).correct).toBe(true);
    expect(fixedTasks.byHand.solution.at(-1)).toMatch(/^Rachunek: błąd różnicy = 1,245/);
    expect(fixedTasks.findError.samples).toEqual({ correct: ['s2'], wrong: ['s1'] });
    const t = fixedTasks.breakAssumption;
    const ok = [1, 2, 3, 4].map((k) => {
      const env = makeEnv(1, { k });
      return gradeManipulation(t, t.demo.init(env), env).ok;
    });
    expect(ok).toEqual([false, false, true, false]);
  });

  it('ściąga: autor + założenia, świat bez efektu i symulacja', () => {
    const names = lesson.sheet.words.map((w) => w.name);
    expect(names).toEqual(['t', 'świat bez efektu i wartość p', 'założenia', 'odpowiednik symulacyjny']);
    expect(lesson.sheet.words[2].formula).toBe('niezależne; dzwon średnich');
  });

  it('układ: pasy poza rezerwą nakładki, nakładka w rezerwie, nic pod nią na żadnym kroku', () => {
    const env = makeEnv(1, {});
    expect(cardLayoutProblems(lesson, env)).toEqual([]);
    const { views } = runSteps(lesson, 1);
    const size = estimateTableSize(views.at(-1)!.overlays![0] as TableOverlay);
    expect(size.w).toBeLessThanOrEqual(CARD_RESERVED_PX.w);
    expect(size.h).toBeLessThanOrEqual(CARD_RESERVED_PX.h);
    expect(size.h).toBeGreaterThan(250); // 8 wierszy + nagłówek + tytuł to ok. 310 px — szacunek nie może zaniżać
    for (const b of [BANDS.top, BANDS.middle]) expect(b.x1).toBeLessThan(BANDS.bottom.x1 - 9);
  });

  it('kontrola układu łapie podpis i klocek pod nakładką oraz za długą wartość wiersza', () => {
    const spec2 = { camera: CARD_CAMERA, actors: [
      { kind: 'labels' as const, id: 'x', items: [{ key: 'a', pos: [8, 9, 0] as [number, number, number], text: 'pod kartą' }] },
      { kind: 'blocks' as const, id: 'y', shape: 'box' as const, items: [{ key: 'b', pos: [6, 4, 0] as [number, number, number], size: 0.3, color: 'blue' as const }] },
    ] };
    expect(cardIntrusions(spec2)).toEqual(['scena: podpis x/a pod nakładką karty', 'scena: klocek y/b pod nakładką karty']);
    const long = buildTestCard({ ...spec, card: { ...spec.card, dane: 'bardzo długi opis danych wejściowych karty' } });
    expect(cardLayoutProblems(long, makeEnv(1, {})).some((p) => p.includes('nakładka karta-testu'))).toBe(true);
  });
});
