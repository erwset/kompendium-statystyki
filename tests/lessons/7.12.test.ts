import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_POWER, SHOWN, type State } from '../../src/lessons/7.12/lesson';
import { PREDICT_N } from '../../src/lessons/7.12/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_POWER]: 'c' };
const SCEN = ['A', 'B', 'C', 'D'];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const allTasks = (): Task[] => lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
const task = (id: string): Task => allTasks().find((t) => t.id === id)!;
// rozkład normalny liczony niezależnie (całka numeryczna gęstości)
const phi = (z: number): number => {
  const a = -10, n = 20000, h = (z - a) / n;
  let s = 0;
  for (let i = 0; i <= n; i++) { const x = a + i * h, w = i === 0 || i === n ? 0.5 : 1; s += w * Math.exp(-x * x / 2); }
  return (s * h) / Math.sqrt(2 * Math.PI);
};

describe('liczby kroków (przeliczone inną drogą, kotwice ze specyfikacji)', () => {
  it('raport naiwny 40 + 40 i badanie 5 000 + 5 000', () => {
    const { NA, ST, SE_N, SE_S, POWER_N } = SHOWN;
    expect(SE_N).toBeCloseTo(3.88 * Math.sqrt(2 / 40), 3);
    expect(SE_S).toBeCloseTo(3.88 * Math.sqrt(2 / 5000), 3);
    expect([NA.lo95, NA.hi95, NA.lo90, NA.hi90]).toEqual([-1.4, 2, -1.13, 1.73]);
    expect(NA.pTwo).toBeCloseTo(0.73, 2);
    expect([ST.lo90, ST.hi90]).toEqual([-0.08, 0.18]);
    expect(ST.pWorse).toBeCloseTo(1 - phi((0.2 - 0.05) / SE_S), 4);
    expect(ST.pBetter).toBeCloseTo(1 - phi((0.05 + 0.2) / SE_S), 5);
    expect(ST.pWorse).toBeLessThan(0.05);
    expect(POWER_N).toBeCloseTo(phi(0.2 / SE_N - 1.645), 4);
    expect(POWER_N).toBeGreaterThan(0.07);
    expect(POWER_N).toBeLessThan(0.09);
  });
  it('liczebności 4 656 i 6 449 ze wzoru słownego', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const n80 = formulasAt(idx('ile-danych'), states, env)[0].result.value;
    expect(n80).toBeCloseTo((2 * (1.645 + 0.842) ** 2 * 3.88 ** 2) / 0.2 ** 2, 6);
    const n90 = formulasAt(idx('odpowiedz'), states, env)[0].result.value;
    expect(Math.ceil(n90)).toBe(6449);
    const note = formulasAt(idx('odpowiedz'), states, env)[0].note!;
    expect(note).toContain('mocy 90% każdego z dwóch testów');
    expect(note).not.toContain('podzielonej');
    // moc równoważności przy 6 449 sesjach i prawdziwym zerze ≈ 80%
    const se = 3.88 * Math.sqrt(2 / Math.ceil(n90));
    expect(2 * phi(0.2 / se - 1.645) - 1).toBeCloseTo(0.8, 2);
  });
  it('cztery scenariusze: werdykty z tabeli 2 × 2', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('cztery'), want: Record<string, string> = {
      A: 'różnicy nie wykazano; 90% przedział mieści się w pasie, więc równoważne',
      B: 'różnicy nie wykazano. Ale górny koniec', C: 'istotnie gorzej', D: 'istotnie różne i równoważne zarazem',
    };
    for (const id of SCEN) {
      const e = makeEnv(DEFAULT, { scenariusz: id });
      const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], e));
      expect(text, id).toContain(want[id]);
      expect(text, id).not.toMatch(/(?<!\p{L})nie różne/u);
      const v = lesson.view(states[k + 1], e);
      expect(JSON.stringify(v), id).not.toMatch(/(?<!\p{L})nie różne/u);
    }
    expect(JSON.stringify(lesson.view(states[k + 1], makeEnv(DEFAULT, { scenariusz: 'A' })))).toContain('różnicy nie wykazano (zero w 95%)');
    expect(JSON.stringify(lesson.view(states[idx('odpowiedz') + 1], env))).toContain('→ równoważne');
    expect(env.params.scenariusz ?? 'A').toBe('A');
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, scenariusze A–D)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      for (const sc of SCEN) {
        const e = makeEnv(seed, { scenariusz: sc });
        for (const f of formulasAt(k, states, e)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}/${sc}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], e)), `ziarno ${seed}, ${step.id}/${sc}`);
      }
    });
    expect(found).toBeGreaterThan(0);
  }
});

it('predykcja kroku 4: C i D trafione, A zawsze „daleko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('ile-danych')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('ile-danych') + 1];
    expect(p.reveal('a', st, env).verdict).toBe('daleko');
    expect(p.reveal('b', st, env).verdict).toBe('daleko');
    expect(p.reveal('c', st, env).verdict).toBe('trafione');
    expect(p.reveal('d', st, env).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: symulacja kroku 4 bliska rachunkowi 8%, pułapka 1 bliska 79 ze 100', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const hits = states[idx('ile-danych') + 1].checkHits!;
  expect(Math.abs(hits - 1000 * SHOWN.POWER_N)).toBeLessThanOrEqual(9);
  const demo = lesson.traps[0].demo as Demo<{ batch: number[] | null }>;
  const env = makeEnv(DEFAULT, { prawda: 1 });
  const g = demo.actions![0].run(demo.init(env), env);
  let r = g.next(); while (!r.done) r = g.next();
  const ro = demo.readouts!(r.value, env);
  const nonsig = ro.find((x) => x.label.startsWith('zwykły test „nieistotne”'))!.value!;
  expect(Math.abs(nonsig - 79)).toBeLessThanOrEqual(6);
  expect(ro.find((x) => x.label.startsWith('„nie gorzej niż” wykazane'))!.value).toBe(0);
});

it('pułapka 2: dopasowany margines przechodzi zawsze, stały nigdy przy +0,5 ms', () => {
  const demo = lesson.traps[1].demo as Demo<{ batch: number[] | null }>;
  for (const seed of [DEFAULT, 5, 12345]) for (const dopasuj of [true, false]) {
    const env = makeEnv(seed, { prawda: 0.5, dopasuj });
    const g = demo.actions![0].run(demo.init(env), env);
    let r = g.next(); while (!r.done) r = g.next();
    const v = demo.readouts!(r.value, env).find((x) => x.label.startsWith('wykazane'))!.text;
    expect(v).toBe(dopasuj ? '100' : '0');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const m = task('7.12-z1-margines') as NumericTask;
  expect(m.answer).toBe(0.28);
  for (const ok of ['0,28', '0,276', '0,282 ms']) expect(gradeTask(m, ok).correct, ok).toBe(true);
  for (const bad of ['2', '0,02', '0,2']) expect(gradeTask(m, bad).correct, bad).toBe(false);
  const n = task('7.12-z1-liczebnosc') as NumericTask;
  expect(n.answer).toBe(1420);
  for (const ok of ['1420', '1 400', '1461']) expect(gradeTask(n, ok).correct, ok).toBe(true);
  for (const bad of ['1967', '1803', '710']) expect(gradeTask(n, bad).correct, bad).toBe(false);
  const c = task('7.12-z1-odczyt') as ChoiceTask;
  expect(c.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a']);
  expect(richToPlain(c.prompt)).toContain('−0,03 … +0,23 ms');
  const p = task(PREDICT_N) as PredictTask, env = makeEnv(DEFAULT, {});
  expect(p.reveal('4000', null, env).verdict).toBe('trafione');
  expect(p.reveal('40000', null, env).verdict).toBe('blisko');
  expect(p.reveal('400', null, env).verdict).toBe('daleko');
  expect(richToPlain(p.reveal('400', null, env).comment)).toContain('±0,45 ms');
});

it('podpisy w kadrze: kroki (A–D), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const sc of SCEN) runSteps(lesson, DEFAULT, { scenariusz: sc }, ANSWERS).views.forEach((v, i) =>
    expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${sc}/${i}`)).toEqual([]));
  for (const { label, params } of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, label)).toEqual([]);
  }
  for (const t of lesson.traps) for (const { label, params } of demoVariants(t.demo!)) {
    const env = makeEnv(DEFAULT, params), d = t.demo as Demo<unknown>;
    expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${label}`)).toEqual([]);
  }
  const d = (task(PREDICT_N) as PredictTask).demo!;
  for (const n of ['40', '400', '4000', '40000']) {
    const env = makeEnv(DEFAULT, { n });
    expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 n=${n}`)).toEqual([]);
  }
});

it('animacje: ciągłość', () => {
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const t of allTasks()) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    if (t.kind === 'studium') texts.push(t.intro);
  }
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
