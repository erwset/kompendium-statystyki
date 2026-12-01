import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_FAILS, PREDICT_TOY, type State } from '../../src/lessons/4.19/lesson';
import {
  THRESHOLD, TINY_CHANCE, biasMeanStat, corrR, detectChance, failsBetween, holGaps, lcg24Mean, randuTriples, zoneCounts,
} from '../../src/lessons/4.19/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_TOY]: 'podejrzanie', [PREDICT_FAILS]: 5 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const TWO31 = 2 ** 31;

/** Stany LCG liczone pętlą (niezależnie od src/stats). */
function lcgStates(a: number, c: number, seed: number, n: number): number[] {
  const out: number[] = [];
  let s = seed;
  for (let i = 0; i < n; i++) { s = Number((BigInt(a) * BigInt(s) + BigInt(c)) % BigInt(TWO31)); out.push(s); }
  return out;
}

describe('liczby ze specyfikacji (Python) liczone inną drogą', () => {
  it('generator zespołu: strefy, serie, odstępy Holu', () => {
    const st = lcgStates(1103515245, 12345, 2026, 60_000);
    const zones = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 10_000; i++) zones[st[i] % 6]++;
    expect(zones).toEqual(zoneCounts());
    expect(Math.min(...zones)).toBe(1622);
    expect(Math.max(...zones)).toBe(1742);
    let low = 1, high = 1;
    for (let i = 1; i < 10_000; i++) { if (st[i] % 2 !== st[i - 1] % 2) low++; if ((st[i] >= 2 ** 30) !== (st[i - 1] >= 2 ** 30)) high++; }
    expect(low).toBe(10_000);
    expect(high).toBe(5091);
    const g = holGaps(), share = (r: number): number => g.observed[r] / g.gaps;
    expect(share(0)).toBe(0);
    expect(share(2)).toBe(0);
    expect(share(1)).toBeCloseTo(0.336, 3);
    expect(share(3)).toBeCloseTo(0.216, 3);
    expect(share(5)).toBeCloseTo(0.146, 3);
  });
  it('korelacja 3 × stan, RANDU w kratkach, LCG 2^24, chi-kwadrat', () => {
    expect(corrR()).toBeCloseTo(0.3354, 3);
    const R = randuTriples().sum;
    expect(Math.round(R.stat)).toBe(116_634);
    expect(R.empty).toBe(256);
    expect(lcg24Mean()).toBeCloseTo(0.55, 2);
    expect(THRESHOLD).toBeCloseTo(16.919, 3);
    expect(TINY_CHANCE).toBeCloseTo(8.409e-13, 15);
    expect(biasMeanStat(10_000)).toBeCloseTo(12.66, 1);
    expect(biasMeanStat(100_000)).toBeCloseTo(45.6, 0);
    expect(biasMeanStat(1_000_000)).toBeCloseTo(375.2, 0);
    expect(detectChance(10_000)).toBeCloseTo(0.2072, 3);
    expect(detectChance(100_000)).toBeCloseTo(0.9969, 3);
    expect(failsBetween(1, 9)).toBeCloseTo(0.9659, 3);
  });
  it('statystyka w kroku 2 = suma kwadratów odchyleń / 1 000 (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const c = states[idx('chi') + 1].pcg!;
      let ss = 0, total = 0;
      for (const v of c) { ss += (v - 1000) ** 2; total += v; }
      expect(total).toBe(10_000);
      expect(formulasAt(idx('chi'), states, env)[1].result.value).toBeCloseTo(ss / 1000, 9);
    }
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('suwak kroku 3: każda liczba losowań daje poprawne rachunki', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const n of [1000, 10_000, 1_000_000]) {
    const { states, env, views } = runSteps(lesson, DEFAULT, { losowania: n }, ANSWERS);
    const k = idx('dane');
    for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `n = ${n}`);
    expect(states[k + 1].mod!.reduce((a, b) => a + b, 0)).toBe(n);
    expect(labelProblems(views[k + 1], AREA.kroki.W, AREA.kroki.H, `n = ${n}`)).toEqual([]);
  }
});

it('nazwane pomyłki w predykcjach są „daleko”', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const toy = lesson.steps[idx('chi')].predict as PredictTask, fails = lesson.steps[idx('baterie')].predict as PredictTask;
  expect(toy.reveal('idealnie', states[idx('chi') + 1], env).verdict).toBe('daleko');
  expect(fails.reveal(0, states[idx('baterie') + 1], env).verdict).toBe('daleko');
  expect(fails.reveal(5, states[idx('baterie') + 1], env).verdict).toBe('trafione');
  const z3 = task('4.19-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const env3 = makeEnv(seed, {});
    const st = z3.demo!.init(env3);
    for (const g of [0, 1, 3]) expect(z3.reveal(g, st, env3).verdict, `ziarno ${seed}, g=${g}`).toBe('trafione');
    expect(z3.reveal(5, st, env3).verdict).toBe('daleko');                  // próg 5% z kroku o bateriach
    expect(String(z3.reveal(5, st, env3).comment)).toContain('z kroku o bateriach');
    expect(z3.reveal(10, st, env3).verdict).toBe('daleko');
  }
  // zadanie 3 nie powtarza predykcji kroku 8: inny próg (1%), wartość z scipy chi2.isf(0,01; 9) = 21,666
  expect(z3.prompt).toContain('21,67');
  expect(z3.prompt).toContain('1%');
  expect(z3.hints[2]).toContain('100 × 0,01 = 1');
  expect(z3.hints[2]).toContain('od 0 do 3');
  expect(failsBetween(0, 3, 0.01)).toBeCloseTo(0.9816, 3);
});

it('odmiana w krokach 6 i 7, pełne nazwy wierszy baterii', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const all = lesson.steps.map((s, k) => `${richToPlain(resolveText(s.what, states[k + 1], env))} ${richToPlain(resolveText(s.why, states[k + 1], env))}`).join(' ').replace(/ /g, ' ');
  expect(all).toContain('Bierzemy 300 002 liczby');
  expect(all).toMatch(/to \d+ typowe rozrzuty od zera/);
  const sb = lesson.sandbox, e = makeEnv(DEFAULT, defaultParams(sb.params));
  const table = JSON.stringify(sb.view(sb.init(e), e));
  for (const h of ['równomierność (chi-kwadrat, 100 przedziałów)', 'trójki (chi-kwadrat, 16 × 16 × 16 kratek)', 'serie (odchylenie w typowych rozrzutach)', 'odstępy urodzinowe (powtórzenia z 20 lat)']) expect(table).toContain(h);
  expect(sb.params.find((p) => p.id === 'zakres')!.label).toBe('zakres LCG własnego (2 do potęgi k)');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('4.19-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(3.3, 9);
  expect(gradeTask(z2, '3,30').correct).toBe(true);
  expect(gradeTask(z2, '3,3').correct).toBe(true);
  for (const wrong of ['34', '330', '0,55']) expect(gradeTask(z2, wrong).correct).toBe(false);
});

it('przebieg domyślny: PCG zdaje chi-kwadrat w kroku 2, a przy 10 000 losowań wada umyka', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const chi = (c: readonly number[], e: number): number => c.reduce((a, v) => a + (v - e) ** 2 / e, 0);
  expect(chi(states[idx('chi') + 1].pcg!, 1000)).toBeLessThan(THRESHOLD);
  expect(chi(states[idx('dane') + 1].mod!, 1000)).toBeLessThan(THRESHOLD);
});

function demoSettings(demo: Demo<unknown>): Array<Record<string, string | number | boolean>> {
  const base = defaultParams(demo.params), out = [base];
  for (const p of demo.params) {
    const vals = p.kind === 'choice' ? (p.options ?? []).map((o) => o.value) : p.values ? [p.values[0], p.values[p.values.length - 1]] : [p.min!, p.max!];
    for (const v of vals) if (v !== base[p.id]) out.push({ ...base, [p.id]: v });
  }
  return out;
}

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of demoSettings(lesson.sandbox as Demo<unknown>).filter((p) => Number(p.liczb) <= 100_000)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    if (!trap.demo) continue;
    for (const params of demoSettings(trap.demo as Demo<unknown>)) {
      const env = makeEnv(DEFAULT, params);
      expect(labelProblems(trap.demo.view(trap.demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(params)}`)).toEqual([]);
    }
  }
  const z3 = task('4.19-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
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
  for (const t of lesson.traps) texts.push(t.claim, t.body);
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
