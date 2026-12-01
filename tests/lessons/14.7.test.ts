import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_COLUMN, type State } from '../../src/lessons/14.7/lesson';
import { isWeekend, stepGrid, truthGrid, STEP_WORLD } from '../../src/lessons/14.7/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_COLUMN]: 'nie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const BASE = [1, 0.4, 0.3, 0.25, 0.22, 0.2, 0.18, 0.17];

// Tabela ze specyfikacji (przeliczona w numpy), w %; null = jeszcze nie widać.
const SPEC: Array<Array<number | null>> = [
  [100, 40, 30, 25, 22, 20, 18, 8.5], [100, 40, 30, 25, 22, 20, 9, 17], [100, 40, 30, 25, 22, 10, 18, 17],
  [100, 30, 22.5, 18.75, 8.25, 15, 13.5, null], [100, 40, 30, 12.5, 22, 20, null, null], [100, 40, 15, 25, 22, null, null, null],
  [100, 20, 30, 25, null, null, null, null], [100, 40, 30, null, null, null, null, null], [100, 40, null, null, null, null, null, null],
  [100, null, null, null, null, null, null, null],
];

describe('tabela kroków', () => {
  it('zgadza się ze specyfikacją; liczby graczy całkowite; lista graczy daje tę samą tabelę co prawda', () => {
    const g = stepGrid();
    SPEC.forEach((row, c) => row.forEach((v, d) => {
      if (v === null) expect(g.retention[c][d]).toBeNaN();
      else { expect(g.retention[c][d] * 100).toBeCloseTo(v, 9); expect(Number.isInteger(g.active[c][d])).toBe(true); }
    }));
    expect(g.active[3][3]).toBe(375);
    expect(g.active[3][4]).toBe(165);
    expect(g.retention).toEqual(truthGrid(STEP_WORLD).retention);
  });
  it('zwykła krzywa = najczęstsza wartość każdej kolumny d1–d7 (zdanie z kroku 3)', () => {
    for (let d = 1; d <= 7; d++) {
      const col = SPEC.map((r) => r[d]).filter((v): v is number => v !== null);
      const counts = new Map<number, number>();
      for (const v of col) counts.set(v, (counts.get(v) ?? 0) + 1);
      const best = Math.max(...counts.values());
      expect([...counts].filter(([, n]) => n === best).map(([v]) => v)).toEqual([BASE[d] * 100]);
    }
  });
  it('wskaźniki inną drogą: wiersz 4 poza dniem 8 = 0,75, dzień 8 poza wierszem 4 = 0,5, komórka 4/d4 = 0,375; mediany', () => {
    const rowMed: number[] = [], dayMed: Record<number, number> = {};
    const med = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
    const byDay: Record<number, number[]> = {};
    SPEC.forEach((row, c) => {
      const xs: number[] = [];
      row.forEach((v, d) => {
        if (v === null || d === 0) return;
        const ind = v / 100 / BASE[d];
        xs.push(ind);
        (byDay[c + 1 + d] ??= []).push(ind);
        if (c + 1 === 4 && c + 1 + d !== 8) expect(ind).toBeCloseTo(0.75, 9);
        if (c + 1 !== 4 && c + 1 + d === 8) expect(ind).toBeCloseTo(0.5, 9);
        if (c + 1 === 4 && d === 4) expect(ind).toBeCloseTo(0.375, 9);
      });
      if (xs.length) rowMed.push(med(xs));
    });
    for (const [d, xs] of Object.entries(byDay)) dayMed[Number(d)] = med(xs);
    rowMed.forEach((m, i) => expect(m).toBeCloseTo(i === 3 ? 0.75 : 1, 9));
    for (const [d, m] of Object.entries(dayMed)) expect(m).toBeCloseTo(Number(d) === 8 ? 0.5 : 1, 9);
  });
});

it('wzory i teksty: pokazane składniki dają pokazany wynik', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(8);
  }
});

it('teksty kroków zawierają liczby ze specyfikacji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('tabela')).toContain('600 / 2 000 = 30%');
  expect(what('kohorta4')).toContain('0,75 × 30 = 22,5');
  expect(what('przekatna')).toContain('22 × 0,75 × 0,5 = 8,25');
  expect(what('przekatna')).toContain('1/d7, 2/d6, 3/d5, 4/d4, 5/d3, 6/d2 i 7/d1');
  expect(what('wskazniki')).toContain('0,75 × 0,5 = 0,375');
  expect(what('odpowiedz')).toContain('o 25% niższa');
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('30%');
});

it('predykcja kolumny: „obie” zawsze daleko, „nie da się” trafione', () => {
  const p = lesson.steps[idx('kolumna')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[idx('kolumna') + 1];
  expect(p.reveal('obie', s, env).verdict).toBe('daleko');
  expect(p.reveal('k7', s, env).verdict).toBe('daleko');
  expect(p.reveal('nie', s, env).verdict).toBe('trafione');
});

it('klucze zadań', () => {
  const z1 = task('14.7-z1') as ChoiceTask;
  expect(z1.prompt).toContain('start 3: 100 · 28 · 21 · 17,5 · **7,7** · 14');
  expect(z1.prompt).toContain('start 1: 100 · 40 · 30 · 25 · 22 · 20 · **9** · 17');
  expect(z1.prompt).toContain('start 6: 100 · **20** · 30');
  expect(gradeTask(z1, ['kohorta', 'dzien']).correct).toBe(true);
  expect(gradeTask(z1, ['kohorta']).correct).toBe(false);
  const z2 = task('14.7-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.5, 12);
  expect(gradeTask(z2, '0,5').correct).toBe(true);
  expect(gradeTask(z2, '12,5').correct).toBe(false);
  expect(gradeTask(z2, '2').correct).toBe(false);
  const z3 = task('14.7-z3') as NumericTask;
  expect(z3.answer).toBe(15);
  expect(gradeTask(z3, '3').correct).toBe(false);
});

it('manipulacja: warunek na całej siatce ustawień', () => {
  const z4 = task('14.7-z4') as ManipulationTask;
  for (let w = 1; w <= 10; w++) for (let b = 2; b <= 10; b++) for (const m of [0.5, 0.8, 0.85, 1.2]) {
    const params = { kohorta: w, mnoznikKohorty: m, dzien: b, mnoznikDnia: m };
    const env = makeEnv(DEFAULT, params);
    const r = z4.check(z4.demo.init(env), env);
    expect(r.ok, JSON.stringify(params)).toBe(w === 8 && b === 6 && m <= 0.8);
  }
});

it('przebieg domyślny piaskownicy: efekty widać przy 2 000 graczy; przy 10 000 graczy liczy się szybko', () => {
  const env = makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
  const s = lesson.sandbox.init(env);
  const ro = lesson.sandbox.readouts!(s, env);
  expect(Math.abs(ro[0].value! - 0.75)).toBeLessThan(0.05);
  expect(Math.abs(ro[2].value! - 0.5)).toBeLessThan(0.05);
  for (const r of [ro[1], ro[3]]) {
    const [lo, hi] = [...r.text.matchAll(/\d+,\d+/g)].map((m) => Number(m[0].replace(',', '.')));
    expect(lo).toBeGreaterThan(0.9);
    expect(hi).toBeLessThan(1.1);
  }
  const big = makeEnv(DEFAULT, { ...env.params, gracze: 10000, dzis: 20 });
  const t0 = performance.now();
  lesson.sandbox.view(lesson.sandbox.init(big), big);
  expect(performance.now() - t0).toBeLessThan(300);
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', () => {
  runSteps(lesson, DEFAULT, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
  const check = (demo: Demo<unknown>, area: { W: number; H: number }, where: string): void => {
    for (const { label, params } of demoVariants(demo)) for (const extra of [{}, { dzis: 20 }, { widok: 'wskaznik' }] as Params[]) {
      const env = makeEnv(DEFAULT, { ...params, ...(demo.params.some((p) => p.id === 'dzis') ? extra : {}) });
      expect(labelProblems(demo.view(demo.init(env), env), area.W, area.H, `${where} ${label}`)).toEqual([]);
    }
  };
  check(lesson.sandbox as Demo<unknown>, AREA.piaskownica, 'piaskownica');
  for (const t of lesson.traps) if (t.demo) check(t.demo as Demo<unknown>, AREA.pulapki, t.id);
  check((task('14.7-z4') as ManipulationTask).demo, AREA.zadania, 'z4');
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('z1: komórka z dwoma efektami to połowa wartości z wiersza; weekend to dwa sąsiednie ukosy co 7 dni', () => {
  const why = ((lesson.tasks.find((t) => t.id === '14.7-z1') as ChoiceTask).options.find((o) => o.id === 'dzien')!.why) as string;
  const m = /: (\d+(?:,\d+)?) to połowa z (\d+(?:,\d+)?)/.exec(why)!;
  const num = (x: string): number => Number(x.replace(',', '.'));
  expect(num(m[1]) / num(m[2])).toBeCloseTo(0.5, 2);
  const days = Array.from({ length: 21 }, (_, i) => i + 1).filter(isWeekend);
  expect(days).toEqual([6, 7, 13, 14, 20, 21]);
  expect(String(lesson.sandbox.intro)).toContain('dwa sąsiednie wyższe ukosy');
});

it('odnośniki [[…]] trafiają w słownik', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
  }
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
