import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_MAR, PREDICT_MNAR, type State } from '../../src/lessons/14.4/lesson';
import { MAR, MAR_OBSERVED, MNAR, TRUTH, WORLD } from '../../src/lessons/14.4/model';
import { PREDICT_HALF } from '../../src/lessons/14.4/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_MAR]: 'mniejsza', [PREDICT_MNAR]: 17 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
/** Średnia z pełnych wierszy liczona pętlą z surowej maski (bez funkcji lekcji). */
function ccOf(observed: ArrayLike<number>): { cc: number; missing: number; missWeak: number; missStrong: number } {
  let s = 0, k = 0, missWeak = 0, missStrong = 0;
  for (let i = 0; i < WORLD.values.length; i++) {
    if (observed[i]) { s += WORLD.values[i]; k++; } else if (WORLD.weak[i]) missWeak++; else missStrong++;
  }
  return { cc: s / k, missing: missWeak + missStrong, missWeak, missStrong };
}

describe('świat kroków: liczby ze specyfikacji co do sztuki', () => {
  it('skład i średnie grup', () => {
    expect(WORLD.n).toBe(1000);
    expect(WORLD.weak.filter((w) => w === 1).length).toBe(300);
    expect(WORLD.crash.filter((c) => c === 1).length).toBe(95);
    expect(TRUTH).toBeCloseTo(19.5, 9);
    const grp = (w: number, c: number): number[] => WORLD.values.filter((_, i) => WORLD.weak[i] === w && WORLD.crash[i] === c);
    const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(grp(1, 0))).toBeCloseTo(25, 9);
    expect(avg(grp(1, 1))).toBeCloseTo(50, 9);
    expect(avg(grp(0, 0))).toBeCloseTo(14, 9);
    expect(avg(grp(0, 1))).toBeCloseTo(34, 9);
    expect(Math.min(...WORLD.values)).toBeGreaterThan(0);
  });
  it('braki zależne od sprzętu: 120 + 70, widoczne średnie 30 i 15, z pełnych 18,33, po przeliczeniu 19,5', () => {
    const r = ccOf(MAR_OBSERVED);
    expect([r.missWeak, r.missStrong]).toEqual([120, 70]);
    expect(r.cc).toBeCloseTo(14850 / 810, 9);
    expect(MAR.meanVisWeak).toBeCloseTo(30, 9);
    expect(MAR.meanVisStrong).toBeCloseTo(15, 9);
    expect(MAR.reweighted).toBeCloseTo(19.5, 9);
  });
  it('braki zależne od wartości: 15 310 / 905 i 17,3', () => {
    expect(MNAR.visible).toBe(905);
    expect(MNAR.sumVisible).toBeCloseTo(15310, 6);
    expect(MNAR.reweighted).toBeCloseTo(17.3, 9);
  });
});

it('przeliczenie inną drogą (3 ziarna): krok braków zupełnie losowych', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('mcar'), mask = states[k + 1].mcar!;
    expect(formulasAt(k, states, env)[0].result.value).toBeCloseTo(ccOf(mask).cc, 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('braki zupełnie losowe: średnia blisko prawdy, odsetki w grupach podobne (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const r = ccOf(states[idx('mcar') + 1].mcar!);
    expect(Math.abs(r.cc - TRUTH), `ziarno ${seed}`).toBeLessThan(0.8);
    expect(Math.abs(r.missWeak / 300 - r.missStrong / 700), `ziarno ${seed}`).toBeLessThan(0.1);
  }
});

it('przebieg domyślny: braki zupełnie losowe trafiają w prawdę z dokładnością 0,3 ms, ok. 190 braków', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const r = ccOf(states[idx('mcar') + 1].mcar!);
  expect(Math.abs(r.cc - TRUTH)).toBeLessThanOrEqual(0.3);
  expect(r.missing).toBeGreaterThanOrEqual(170);
  expect(r.missing).toBeLessThanOrEqual(210);
});

it('predykcje kroków: nazwane pomyłki zawsze „daleko”', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const pm = lesson.steps[idx('mar')].predict as PredictTask, pn = lesson.steps[idx('mnar')].predict as PredictTask;
  expect(pm.reveal('mniejsza', states[idx('mar') + 1], env).verdict).toBe('trafione');
  expect(pm.reveal('rowna', states[idx('mar') + 1], env).verdict).toBe('daleko');
  const sn = states[idx('mnar') + 1];
  expect(pn.reveal(16.9, sn, env).verdict).toBe('trafione');
  expect(pn.reveal(19.5, sn, env).verdict).toBe('daleko');
  expect(pn.reveal(18.6, sn, env).verdict).toBe('daleko');
  expect(pn.reveal(17.3, sn, env).verdict).toBe('blisko');
});

it('zadanie 3: prawda ze sceny trafiona, 19,5 i 16,9 zawsze „daleko” (ziarna 1–20)', () => {
  const t = task(PREDICT_HALF) as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), st = t.demo!.init(env) as { observed: number[] };
    const truth = ccOf(st.observed).cc;
    expect(Math.abs(truth - 18.27), `ziarno ${seed}`).toBeLessThan(0.6);
    expect(t.reveal(Math.round(truth * 10) / 10, st, env).verdict).toBe('trafione');
    expect(t.reveal(19.5, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
    expect(t.reveal(16.9, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('14.4-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(12900 / 710, 9);
  expect(gradeTask(z2, '18,17 ms').correct).toBe(true);
  expect(gradeTask(z2, '18,2').correct).toBe(true);
  expect(gradeTask(z2, '19,5').correct).toBe(false);
  expect(gradeTask(z2, '22,5').correct).toBe(false);
  const z5 = task('14.4-z5') as ChoiceTask;
  expect(z5.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['grupy']);
});

it('piaskownica: domyślne ustawienia = świat kroków; 100 tygodni wokół prawdy tylko przy brakach zupełnie losowych', () => {
  const sb = lesson.sandbox as Demo<{ world: { values: readonly number[] }; sm: { truth: number }; weeks: number[] | null }>;
  const def = Object.fromEntries(sb.params.map((p) => [p.id, p.default]));
  const s0 = sb.init(makeEnv(DEFAULT, def));
  expect(s0.world.values).toEqual(WORLD.values);
  const weeksMean = (mech: string): number => {
    const env = makeEnv(DEFAULT, { ...def, mech });
    const gen = sb.actions![0].run(sb.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const w = r.value.weeks!;
    expect(w.length).toBe(100);
    return w.reduce((a, b) => a + b, 0) / w.length - TRUTH;
  };
  expect(Math.abs(weeksMean('MCAR'))).toBeLessThan(0.15);
  expect(weeksMean('MAR')).toBeLessThan(-0.6);
  expect(weeksMean('MNAR')).toBeLessThan(-0.6);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica i pokazy przy wszystkich wariantach, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const { label, params } of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${label}`)).toEqual([]);
  }
  for (const trap of lesson.traps) for (const { label, params } of demoVariants(trap.demo!)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${label}`)).toEqual([]);
  }
  const d = (task(PREDICT_HALF) as PredictTask).demo!, env = makeEnv(DEFAULT, {});
  expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, 'zadanie 3')).toEqual([]);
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

it('teksty kroków: trzy liczby braków w kroku 2, „dokładnie” średnie grup, odsetki w tabeli z jednym miejscem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {} as never, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  const t2 = what('pelne');
  expect(t2).toContain(`losowo (ok. 19%), częściej na słabym sprzęcie (${MAR.missing}, jak w raporcie) i tylko w sesjach z awarią (${MNAR.missing})`);
  expect(t2).not.toContain('usuniemy');
  expect(MAR.meanVisWeak).toBeCloseTo(WORLD.values.filter((_, i) => WORLD.weak[i]).reduce((a, b) => a + b, 0) / WORLD.values.filter((_, i) => WORLD.weak[i]).length, 9);
  expect(what('mar')).toContain('poza wahaniem losu');
  const tab = JSON.stringify(lesson.view(states[idx('mnar') + 1], env));
  expect(tab).toContain('(9,5%)');
  expect(tab).toContain('(19,0%)');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
