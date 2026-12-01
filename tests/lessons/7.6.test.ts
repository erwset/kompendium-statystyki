import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_EDGE, type State } from '../../src/lessons/7.6/lesson';
import { gridAgreement } from '../../src/lessons/7.6/sandbox';
import { groupsDemo, simDemo } from '../../src/lessons/7.6/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_EDGE]: 'a' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, params: Record<string, unknown> = {}, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed, params as never, ANSWERS);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};
// dzwon liczony niezależnie (Abramowitz–Stegun 7.1.26 wystarcza do 3 miejsc)
const sf = (z: number): number => {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 - erf) / 2 : (1 + erf) / 2;
};

describe('liczby ze specyfikacji', () => {
  it('przedziały 90/95/99% i p dla zera', () => {
    expect(whatAt('poziomy', { poziom: '90' })).toContain('przedział −3,23 … −0,37 ms');
    expect(whatAt('poziomy', { poziom: '95' })).toContain('przedział −3,50 … −0,10 ms');
    expect(whatAt('poziomy', { poziom: '99' })).toContain('przedział −4,04 … +0,44 ms');
    expect(whatAt('poziomy')).toContain('dokładnie 0,038');
    expect(whatAt('dwa-razy')).toContain('= −2,07');
  });
  it('krzywa wartości p w punktach ze specyfikacji', () => {
    const spec: Array<[number, string]> = [[-4, '0,011'], [-3.5, '0,050'], [-3, '0,167'], [-1, '0,357'], [-0.5, '0,134'], [-0.1, '0,050'], [0, '0,038'], [0.5, '0,008']];
    for (const [h, p] of spec) expect(whatAt('dowolne-h', { h }), `h = ${h}`).toContain(`p(h) = ${p}`);
    const se = 0.868; // 3,88 × √(2 / 40), jak w 7.2–7.4
    for (const [h] of spec) expect(2 * sf(Math.abs(-1.8 - h) / se)).toBeCloseTo(Number(spec.find((x) => x[0] === h)![1].replace(',', '.')), 3);
  });
  it('predykcja kroku 4: zero na końcu przedziału daje p = 0,050', () => {
    expect(whatAt('granica')).toContain('= 0,050');
    const p = lesson.steps[idx('granica')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(p.reveal('d', states[idx('granica') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('a', states[idx('granica') + 1], env).verdict).toBe('trafione');
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20 i ustawienia suwaków)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const settings: Array<Record<string, unknown>> = [{}, { h: -5, poziom: '90' }, { h: 1.5, poziom: '99' }, { h: -1.8 }, { h: -0.1 }];
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of seed === 1 ? settings : [{}]) {
      const { states, env } = runSteps(lesson, seed, params as never, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(5);
    }
  }
});

it('krok 7: werdykt sprawdzenia zgodny z pokazanym przedziałem i p (ziarna 1–60 i 12345)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const num = (s: string): number => Number(s.replace('−', '-').replace('+', '').replace(',', '.'));
  let edges = 0;
  for (const seed of [...Array.from({ length: 60 }, (_, i) => i + 1), 12345]) {
    const t = whatAt('odpowiedz', {}, seed);
    const m = t.match(/przedział ([−+]?\d+,\d+) … ([−+]?\d+,\d+) ms, p = (\d,\d+)/)!;
    expect(m, `ziarno ${seed}`).not.toBeNull();
    const lo = num(m[1]), hi = num(m[2]), p = num(m[3]);
    const zeroIn = lo <= 0 && hi >= 0;
    if (t.includes('na samym progu')) { edges++; expect(lo === 0 || hi === 0 || Math.abs(p - 0.05) <= 0.002, `ziarno ${seed}`).toBe(true); continue; }
    expect(t.includes('zero w przedziale'), `ziarno ${seed}`).toBe(zeroIn);
    expect(zeroIn ? p >= 0.05 : p < 0.05, `ziarno ${seed}: ${m[0]}`).toBe(true);
  }
  expect(edges).toBeGreaterThan(0); // 12345 trafia w sam próg
});

it('klucze odpowiedzi zadań', () => {
  const z3 = task('7.6-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo(-0.22, 9);
  expect(gradeTask(z3, '-0,22 ms').correct).toBe(true);
  expect(gradeTask(z3, '−0,22').correct).toBe(true);
  expect(gradeTask(z3, '-2,18').correct).toBe(false);
  expect(gradeTask(z3, '0,76').correct).toBe(false);
  expect(richToPlain(z3.explanation)).toContain('p = 0,016');
  const z1 = task('7.6-z1');
  expect(gradeTask(z1 as MethodTask, { a: 'p0105', b: 'p05', c: 'p01', d: 'nie' }).correct).toBe(true);
  if (z1.kind === 'dobierz-metode') {
    expect(z1.scenarios.map((s) => s.text)).toEqual([
      '95%: −3,5 … −0,1 ms; 99%: −4,0 … +0,4 ms',
      '95%: −2,9 … +0,5 ms; 99%: −3,4 … +1,0 ms',
      '95%: −4,7 … −1,3 ms; 99%: −5,2 … −0,8 ms',
      'znany tylko 99%: −4,0 … +0,4 ms',
    ]);
  }
  const z2 = task('7.6-z2') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(z2.reveal([-3.3, -0.3], {}, env).verdict).toBe('trafione');
  expect(z2.reveal([-3.7, 0.2], {}, env).verdict).toBe('blisko');
  expect(z2.reveal([-4.5, 0.5], {}, env).verdict).toBe('daleko');
  expect(z2.reveal([-1.5, 0.5], {}, env).verdict).toBe('daleko');
  expect(gradeTask(task('7.6-z5') as FindErrorTask, ['s1', 's4']).correct).toBe(true);
  expect(gradeTask(task('7.6-z4') as ChoiceTask, ['a']).correct).toBe(true);
});

it('piaskownica: test i przedział zgodne na całej siatce suwaków', () => {
  const g = gridAgreement();
  expect(g.agree).toBe(g.total);
  expect(g.total).toBeGreaterThan(1000);
});

it('pułapka 1: trzy kombinacje osiągalne, „rozłączne, ale nieistotne” nigdy', () => {
  const seen = new Set<string>();
  for (let i = 0; i <= 35; i++) {
    const env = makeEnv(DEFAULT, { roznica: -i / 10 });
    const r = groupsDemo.readouts!(groupsDemo.init(env), env);
    const overlap = r[3].text === 'tak', sig = r[4].text === 'tak';
    seen.add(`${overlap}/${sig}`);
  }
  expect([...seen].sort()).toEqual(['false/true', 'true/false', 'true/true']);
  const env = makeEnv(DEFAULT, { roznica: -1.8 });
  const r = groupsDemo.readouts!(groupsDemo.init(env), env);
  expect(r.map((x) => x.text)).toEqual(['19,7 … 22,1 ms', '17,9 … 20,3 ms', '−3,50 … −0,10 ms', 'tak', 'tak']);
});

it('pułapka 2: wśród p między 0,02 a 0,10 sprzeczny werdykt w mniejszości (od kilku do kilkunastu na sto); porcja < 50 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const env = makeEnv(DEFAULT, {});
  const run = simDemo.actions![0].run(simDemo.init(env), env);
  let step = run.next();
  let slowest = 0;
  while (!step.done) { const t0 = performance.now(); step = run.next(); slowest = Math.max(slowest, performance.now() - t0); }
  expect(slowest).toBeLessThan(50);
  const sim = step.value.sim!;
  const share = sim.conflictsIn / sim.inWindow;
  expect(sim.inWindow).toBeGreaterThan(200);
  expect(share).toBeGreaterThan(0.04);
  expect(share).toBeLessThan(0.2);
  expect(sim.conflictsOut / sim.outside).toBeLessThan(0.01);
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, scena zadania', () => {
  const problems: string[] = [];
  const add = (xs: string[]): void => void problems.push(...xs);
  for (const params of [{}, { h: -5, poziom: '99' }, { h: 1.5, poziom: '90' }, { h: -1.8 }]) {
    runSteps(lesson, DEFAULT, params as never, ANSWERS).views.forEach((v, i) => add(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)));
  }
  for (const p of [{}, { roznica: -4, se: 0.2, poziom: 80, h: -5 }, { roznica: 1, se: 2, poziom: 99.9, h: 1.5 }, { roznica: -4, se: 2, poziom: 99.9, h: 1.5 }]) {
    const env = makeEnv(DEFAULT, p as never);
    add(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p)));
  }
  for (const roznica of [-3.5, -1.8, 0]) {
    const env = makeEnv(DEFAULT, { roznica });
    add(labelProblems(groupsDemo.view(groupsDemo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 1, ${roznica}`));
  }
  const envS = makeEnv(DEFAULT, {});
  add(labelProblems(simDemo.view({ sim: null }, envS), AREA.pulapki.W, AREA.pulapki.H, 'pułapka 2'));
  const z2 = task('7.6-z2') as PredictTask;
  add(labelProblems(z2.demo!.view(z2.demo!.init(envS), envS), AREA.zadania.W, AREA.zadania.H, 'zadanie 2'));
  expect(problems).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('granica')].predict!;
  texts.push(p.prompt, p.explanation, ...p.hints);
  let n = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
  expect(n).toBeGreaterThan(5);
  expect(findTerm('krzywa wartości p')).toBeDefined();
});

it('teksty po recenzji: koniec przedziału nie jest odrzucany, odpowiedź bez pewnika, pułapka 2 bez odwołania do 7.1', () => {
  const p = lesson.steps[idx('granica')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const c = p.reveal('a', states[idx('granica') + 1], env).comment;
  expect(c).toContain('o włos od odrzucenia');
  expect(c).not.toContain('odrzuca');
  const why = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].why, states[idx('odpowiedz') + 1], env));
  expect(why).toContain('z danymi zgodne jest przyspieszenie od 0,1 do 3,5 ms');
  expect(why).not.toContain('przyspieszył');
  const trap = lesson.traps.find((t) => t.id === 'bootstrap-tasowanie')!;
  expect(trap.claim).not.toContain('7.1');
  expect(trap.body).not.toContain('1 na 10');
  expect(task('7.6-z2').explanation).toContain('w −3,50 i w −0,10 ms');
});
