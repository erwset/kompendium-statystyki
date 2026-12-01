import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_FLIP, type State } from '../../src/lessons/7.4/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_FLIP]: 'c' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const meanOf = (xs: ArrayLike<number>, a: number, b: number): number => {
  let s = 0;
  for (let i = a; i < b; i++) s += xs[i];
  return s / (b - a);
};

describe('przebieg domyślny (kryteria ziarna)', () => {
  it('wynik ok. −1,5 ms, p dwustronne 0,08–0,09 > 0,05 > p jednostronne 0,04–0,045, symulacja ok. 10%', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[idx('jednostronnie') + 1];
    const f2 = formulasAt(idx('dwustronnie'), states, env)[1].result.value;
    const f1 = formulasAt(idx('jednostronnie'), states, env)[1].result.value;
    expect(Math.abs(s.t.observed + 1.5)).toBeLessThan(0.05);
    expect(f2).toBeGreaterThanOrEqual(0.08);
    expect(f2).toBeLessThanOrEqual(0.09);
    expect(f1).toBeGreaterThanOrEqual(0.04);
    expect(f1).toBeLessThanOrEqual(0.045);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('„nieistotne”');
    expect(q).toContain('„istotne”');
    const total = formulasAt(idx('po-danych'), states, env)[0].result.value;
    expect(total).toBeGreaterThanOrEqual(80);
    expect(total).toBeLessThanOrEqual(120);
  });
  it('kotwice z dzwonu: granice 1,70 i 1,43 ms, moc 55% / 67% / 0%', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(formulasAt(idx('dwustronnie'), states, env)[0].result.text).toBe('1,70');
    expect(formulasAt(idx('jednostronnie'), states, env)[0].result.text).toBe('1,43');
    const k = idx('cena');
    const pw = (v: string) => lesson.steps[k].formulas!(states[k + 1], makeEnv(DEFAULT, { wariant: v })).map((f) => f.result.text);
    expect(pw('two')).toEqual(['55%', '55%']);
    expect(pw('less')).toEqual(['67%', '0%']);
    expect(pw('greater')).toEqual(['0%', '67%']);
  });
});

it('przeliczenie inną drogą (3 ziarna): różnica, p z tasowań, alarmy', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('odwrotnie') + 1];
    const n = s.data.perGroup;
    const v = s.data.values;
    expect(s.t.observed).toBeCloseTo(meanOf(v, n, 2 * n) - meanOf(v, 0, n), 9);
    let two = 0, less = 0, flip = 0;
    for (const d of s.t.diffs) {
      if (Math.abs(d) >= Math.abs(s.t.observed) - 1e-9) two++;
      if (d <= s.t.observed + 1e-9) less++;
      if (d <= -s.t.observed + 1e-9) flip++;
    }
    const N = s.t.diffs.length;
    expect(formulasAt(idx('dwustronnie'), states, env)[1].result.value).toBeCloseTo((two + 1) / (N + 1), 9);
    expect(formulasAt(idx('jednostronnie'), states, env)[1].result.value).toBeCloseTo((less + 1) / (N + 1), 9);
    expect(formulasAt(idx('odwrotnie'), states, env)[0].result.value).toBeCloseTo((flip + 1) / (N + 1), 9);
    const sim = states[idx('po-danych') + 1].sim!;
    let alarmsCount = 0;
    for (const z of sim.z) if (Math.abs(z) >= 1.6448536269514722) alarmsCount++;
    expect(formulasAt(idx('po-danych'), states, env)[0].result.value).toBe(alarmsCount);
  }
});

it('strona wybrana po danych daje ok. 10% fałszywych alarmów (≥ 7 z 8 ziaren w 7–13%)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let ok = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const share = formulasAt(idx('po-danych'), states, env)[1].result.value;
    if (share >= 0.07 && share <= 0.13) ok++;
  }
  expect(ok).toBeGreaterThanOrEqual(7);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, oba warianty w kroku 5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(0);
  }
  for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), t.id);
});

it('predykcja kroku 4: tylko „1 − p” trafione, typowa pomyłka (A) daleko (ziarna 1–20)', () => {
  const p = lesson.steps[idx('odwrotnie')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('odwrotnie') + 1];
    expect(p.reveal('c', s, env).verdict).toBe('trafione');
    for (const id of ['a', 'b', 'd']) expect(p.reveal(id, s, env).verdict).toBe('daleko');
  }
});

it('zadanie 4: 50 zawsze daleko, 100 trafione, prawda z symulacji', () => {
  const p = task('7.4-z4') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {});
    const st = p.demo!.init(env);
    expect(p.reveal(50, st, env).verdict).toBe('daleko');
    expect(p.reveal(100, st, env).verdict).toBe('trafione');
    expect(p.reveal(70, st, env).verdict).toBe('blisko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('7.4-z2') as NumericTask;
  const z3 = task('7.4-z3') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.035, 12);
  expect(z3.answer).toBeCloseTo(0.965, 12);
  expect(gradeTask(z2, '0,035').correct).toBe(true);
  expect(gradeTask(z2, '0,14').correct).toBe(false);
  expect(gradeTask(z2, '0,965').correct).toBe(false);
  expect(gradeTask(z3, '0,965').correct).toBe(true);
  expect(gradeTask(z3, '0,035').correct).toBe(false);
  const m = task('7.4-z1') as MethodTask;
  expect(gradeTask(m, { a: 'two', b: 'up', c: 'two', d: 'two' }).correct).toBe(true);
});

it('podpisy w kadrze: kroki (3 ziarna × 3 warianty), piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const wariant of ['two', 'less', 'greater']) {
      runSteps(lesson, seed, { wariant }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${wariant}/${i}`)).toEqual([]));
    }
  }
  const sb = lesson.sandbox;
  const cases = [
    { n: 10, efekt: -3, alfa: 0.01, wariant: 'two' },
    { n: 10, efekt: 3, alfa: 0.1, wariant: 'greater' },
    { n: 200, efekt: -3, alfa: 0.1, wariant: 'two' },
    { n: 200, efekt: 0, alfa: 0.01, wariant: 'less' },
    { n: 40, efekt: -1.8, alfa: 0.05, wariant: 'less' },
  ];
  for (const c of cases) {
    const env = makeEnv(DEFAULT, c);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const id = trap.demo!.params[0].id;
    for (const on of [false, true]) {
      const env = makeEnv(DEFAULT, { [id]: on });
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${on}`)).toEqual([]);
    }
  }
  const z4 = task('7.4-z4') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
});

it('piaskownica przy ustawieniach domyślnych daje liczby z kroków', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const sEnv = makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
  const sb = lesson.sandbox.init(sEnv);
  const p2 = formulasAt(idx('dwustronnie'), states, env)[1].result.value;
  const r = lesson.sandbox.readouts!(sb, sEnv).find((x) => x.label.startsWith('p dwustronne'))!;
  expect(r.value).toBeCloseTo(p2, 12);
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
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('po recenzji: build 1.5b, błąd standardowy z pokazanego 3,88 (0,868), próg 0,10, połowa p z trzema miejscami', async () => {
  const m = await import('../../src/lessons/7.4/model');
  expect(m.BUILD_74).toBe('1.5b');
  expect(m.seShown(40)).toBe(0.868);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const q = richToPlain(resolveText(lesson.question, states[0], env));
  expect(q).toContain('Build 1.5b (poprawka wydana po buildzie z lekcji 7.1)');
  const w1 = richToPlain(resolveText(lesson.steps[idx('pytania')].what, states[idx('pytania') + 1], env));
  expect(w1).toContain('tasowań, jak w lekcji 7.1:');
  const fs = formulasAt(idx('dwustronnie'), states, env).map(formulaText).join(' | ');
  expect(fs).toContain('0,868');
  expect(fs).not.toContain('0,867');
  const half = formulasAt(idx('jednostronnie'), states, env)[2];
  expect(half.result.text).toBe('0,042');
  const why = richToPlain(resolveText(lesson.steps[idx('po-danych')].why, states[idx('po-danych') + 1], env));
  expect(why).toContain('z progiem 0,10.');
  expect(task('7.4-z4').explanation).toContain('z progiem 0,10.');
  const p = lesson.steps[idx('odwrotnie')].predict as PredictTask;
  const c = p.reveal('c', states[idx('odwrotnie') + 1], env).comment;
  expect(c).not.toContain('Dokładnie');
  expect(c).toMatch(/^Tak: .*1 − 0,0\d\d = 0,9\d\d, a z tasowań wyszło 0,9\d\d/);
});
