import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { welchTTest } from '../../src/stats/htest-two';
import { linearRegression, neweyWestCovariance } from '../../src/stats/models';
import { tSf } from '../../src/stats/dist';
import lesson, { PREDICT_RATE, PREDICT_TREND, type State } from '../../src/lessons/11.6/lesson';
import { BASE, PER_DAY_FEW, PER_DAY_MANY, STREAM_SIM, drawDayStats, simulate, testSplit } from '../../src/lessons/11.6/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RATE]: 50, [PREDICT_TREND]: 'wiecej' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const share = (ps: readonly number[]): number => { let c = 0; for (const p of ps) if (p < 0.05) c++; return c / ps.length; };
const runs = new Map<number, ReturnType<typeof runSteps<State>>>();
const run = (seed: number) => { let r = runs.get(seed); if (!r) { r = runSteps(lesson, seed, {}, ANSWERS); runs.set(seed, r); } return r; };
const last = (seed: number): State => { const s = run(seed).states; return s[s.length - 1]; };

describe('przeliczenie inną drogą', () => {
  it('test na sesjach = welchTTest na surowych sesjach; na dniach = welchTTest na średnich (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = run(seed), h = states[idx('data') + 1].hist, m = h.perDay;
      const before = h.sessions.slice(0, 28 * m), after = h.sessions.slice(28 * m);
      const w = welchTTest(before, after);
      const sp = testSplit(h, 28, 'sesje');
      expect(sp.p).toBeCloseTo(w.pValue, 9);
      expect(sp.diff).toBeCloseTo(w.estimate!, 9);
      const f = formulasAt(idx('data'), states, env);
      let a = 0, b = 0; for (const v of before) a += v; for (const v of after) b += v;
      expect(Math.abs(f[0].result.value - (b / after.length - a / before.length))).toBeLessThan(0.011);
      const wd = welchTTest(h.mean.slice(0, 28), h.mean.slice(28));
      expect(testSplit(h, 28, 'dni').p).toBeCloseTo(wd.pValue, 9);
    }
  });
  it('dni z błędami Neweya–Westa = regresja z neweyWestCovariance (opóźnienie 3)', () => {
    const env = makeEnv(DEFAULT, {});
    for (let k = 0; k < 3; k++) {
      const st = drawDayStats(BASE, env.rng(10 + k)), t = 14 + 7 * k;
      const fit = linearRegression([st.mean.map((_, d) => (d >= t ? 1 : 0))], st.mean);
      const cov = neweyWestCovariance(fit, 3), se = Math.sqrt(cov[1][1]);
      const sp = testSplit(st, t, 'nw');
      expect(sp.se).toBeCloseTo(se, 9);
      expect(sp.p).toBeCloseTo(2 * tSf(Math.abs(fit.coefficients[1] / se), st.days - 2), 9);
    }
  });
  it('odsetki w krokach liczone pętlą z wartości p', () => {
    const s = last(DEFAULT);
    expect(s.base!.sesje).toBeCloseTo(share(run(DEFAULT).states[idx('tysiac') + 1].sim!.sesje), 12);
    expect(s.own!.sesje).toBeCloseTo(share(s.sim!.sesje), 12);
    expect(s.sim!.sesje.length).toBe(43);
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–6 + domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [1, 2, 3, 4, 5, 6, DEFAULT]) {
    const { states, env } = run(seed);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(4);
  }
});

it('przebieg domyślny: p ≈ 0,01 w dniu 28 na sesjach, p > 0,1 na dniach; odsetki w zakresach', () => {
  const s = last(DEFAULT);
  const ps = testSplit(s.hist, 28, 'sesje').p, pd = testSplit(s.hist, 28, 'dni').p;
  expect(ps).toBeGreaterThanOrEqual(0.005); expect(ps).toBeLessThanOrEqual(0.02); expect(pd).toBeGreaterThan(0.1);
  expect(s.base!.sesje).toBeGreaterThan(0.4); expect(s.base!.sesje).toBeLessThan(0.58);
  expect(s.base!.dni).toBeGreaterThan(0.06); expect(s.base!.dni).toBeLessThan(0.15);
  expect(s.trend!.sesje).toBeGreaterThan(0.75); expect(s.trend!.dni).toBeGreaterThan(0.4);
});

it('twierdzenia losowe na wielu ziarnach: trend dokłada alarmów, dni < sesje, odsetek sesji ≫ 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [1, 2, 3, 4, 5, 6, DEFAULT, 12345]) {
    const s = last(seed);
    expect(s.trend!.dni - s.base!.dni, `ziarno ${seed}`).toBeGreaterThan(0.02);
    expect(s.base!.dni).toBeLessThan(s.base!.sesje);
    expect(s.base!.sesje).toBeGreaterThan(0.35);
    expect(s.others!.p10).toBeLessThan(s.others!.p90);
  }
});

it('typowe pomyłki (5 na 100, 10 na 100) zawsze „daleko” (ziarna 1–6)', () => {
  const p = lesson.steps[idx('tysiac')].predict as PredictTask;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { states, env } = run(seed), st = states[idx('tysiac') + 1];
    for (const g of [5, 10]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
    expect(p.reveal(Math.round(st.base!.sesje * 100), st, env).verdict).toBe('trafione');
  }
  const z1 = task('11.6-z1') as PredictTask;
  for (const seed of [DEFAULT, 2, 3]) {
    const env = makeEnv(seed, {}), st = z1.demo!.init(env);
    for (const g of [5, 10]) expect(z1.reveal(g, st, env).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z3 = task('11.6-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo(7, 12);
  expect(gradeTask(z3, '7').correct).toBe(true);
  expect(gradeTask(z3, '0,35').correct).toBe(false);
  expect(gradeTask(z3, '35').correct).toBe(false);
  const z4 = task('11.6-z4') as FindErrorTask;
  expect(z4.segments.filter((x) => x.isError).map((x) => x.id)).toEqual(['s2', 's4']);
  const z5 = task('11.6-z5') as ChoiceTask;
  expect(z5.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['dni']);
});

describe('pokazy i piaskownica', () => {
  it('pułapka 1: więcej sesji na dzień → więcej fałszywych alarmów (3 ziarna)', () => {
    const demo = lesson.traps[0].demo as Demo<{ sim: { sesje: number[] } }>;
    for (const seed of [DEFAULT, 2, 3]) {
      const r = [PER_DAY_FEW, 40, PER_DAY_MANY].map((perDay) => { const env = makeEnv(seed, { perDay }); return share(demo.init(env).sim.sesje); });
      expect(r[0]).toBeLessThan(r[1]); expect(r[1]).toBeLessThan(r[2]);
    }
  });
  it('pułapka 2: trend podnosi odsetek na dniach; bez trendu = krok 4', () => {
    const demo = lesson.traps[1].demo as Demo<{ sim: { dni: number[] } }>;
    const off = share(demo.init(makeEnv(DEFAULT, { trend: false })).sim.dni), on = share(demo.init(makeEnv(DEFAULT, { trend: true })).sim.dni);
    expect(on).toBeGreaterThan(off + 0.2);
    expect(off).toBeCloseTo(last(DEFAULT).base!.dni, 12);
  });
  it('piaskownica przy ustawieniach domyślnych daje liczby z kroków', () => {
    const env = makeEnv(DEFAULT, {}), sb = lesson.sandbox;
    const st = sb.init(env);
    expect(share(st.sim.sesje)).toBeCloseTo(last(DEFAULT).own!.sesje, 12);
    const gen = sb.actions![0].run(st, env);
    let r = gen.next(); while (!r.done) r = gen.next();
    expect(share(r.value.sim.sesje)).toBeCloseTo(last(DEFAULT).base!.sesje, 12);
    expect(share(simulate(BASE, env.rng(STREAM_SIM)).dni)).toBeCloseTo(last(DEFAULT).base!.dni, 12);
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) run(seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const params of <Array<Record<string, number | string>>>[{}, { days: 28, perDay: 200 }, { days: 112, sessionSd: 4, unit: 'nw' }, { trend: 0.05, daySd: 0, unit: 'dni' }]) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  for (const [i, trap] of lesson.traps.entries()) {
    const id = trap.demo!.params[0].id;
    for (const v of i === 0 ? [10, 200] : [false, true]) { const env = makeEnv(DEFAULT, { [id]: v }); expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v}`)).toEqual([]); }
  }
  const z1 = task('11.6-z1') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z1.demo!.view(z1.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z1')).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = run(DEFAULT);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('krok i setup < 300 ms (bez pamięci podręcznej: nowe ziarno)', () => {
  const env = makeEnv(777, {});
  let s = lesson.setup(env);
  for (const step of lesson.steps) { const t0 = performance.now(); s = step.apply(s, env); expect(performance.now() - t0, step.id).toBeLessThan(300); }
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = run(DEFAULT);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), s.predict?.prompt ?? ''])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => `${o.text} ${o.why}`));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((x) => x.why), t.correctReasoning);
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('krotność w kroku „tysiac” liczona z pokazanej liczby alarmów (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = run(seed), k = idx('tysiac');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    const m = why.match(/wyszło (\d+) — (\d+(?:,\d)?) ra(?:za|zy)/)!;
    expect(m, why).not.toBeNull();
    expect(Number(m[2].replace(',', '.'))).toBeCloseTo(Math.round((Number(m[1]) / 5) * 10) / 10, 9);
  }
});
