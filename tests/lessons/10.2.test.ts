import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_NEFF, PREDICT_SHAPE, type State } from '../../src/lessons/10.2/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_NEFF]: 37, [PREDICT_SHAPE]: 'stoi' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sdOf = (xs: readonly number[]): number => { let m = 0; for (const v of xs) m += v; m /= xs.length; let q = 0; for (const v of xs) q += (v - m) ** 2; return Math.sqrt(q / (xs.length - 1)); };
const acfOf = (xs: readonly number[], k: number): number => {
  let m = 0; for (const v of xs) m += v; m /= xs.length;
  let num = 0, den = 0; for (let t = 0; t < xs.length; t++) { den += (xs[t] - m) ** 2; if (t >= k) num += (xs[t] - m) * (xs[t - k] - m); }
  return num / den;
};
const deffOf = (xs: readonly number[]): number => { let s = 0; for (let k = 1; k <= xs.length / 4; k++) { const r = acfOf(xs, k); if (!(r > 0)) break; s += r; } return 1 + 2 * s; };
const runs = new Map<number, ReturnType<typeof runSteps<State>>>();
const run = (seed: number, params = {}): ReturnType<typeof runSteps<State>> => {
  if (Object.keys(params).length > 0) return runSteps(lesson, seed, params, ANSWERS);
  if (!runs.has(seed)) runs.set(seed, runSteps(lesson, seed, {}, ANSWERS));
  return runs.get(seed)!;
};

it('przeliczenie inną drogą (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = run(seed);
    const xs = states[idx('naiwny') + 1].xs;
    expect(xs.length).toBe(1440);
    const naive = formulasAt(idx('naiwny'), states, env)[0];
    expect(naive.result.value).toBeCloseTo((1.96 * Math.round(sdOf(xs) * 100)) / 100 / Math.sqrt(1440), 9);
    const deff = formulasAt(idx('efekt'), states, env);
    expect(deff[0].result.value).toBeCloseTo(39, 9);
    expect(Math.abs(deff[1].result.value - deffOf(xs))).toBeLessThan(0.011);
    const neff = formulasAt(idx('liczebnosc'), states, env);
    expect(neff[0].result.value).toBeCloseTo(1440 / 39, 9);
    expect(neff[1].result.value).toBeCloseTo((1440 * 0.05) / 1.95, 9);
    const lag = formulasAt(idx('pamiec'), states, env)[0];
    expect(Math.abs(lag.result.value - acfOf(xs, 1))).toBeLessThan(1e-3);
    // symulacja: pokrycie naiwnego z surowych średnich
    const sim = states[idx('sprawdzian') + 1].sim;
    expect(sim.length).toBe(1000);
    let hit = 0; for (const d of sim) if (Math.abs(d.mean - 20) <= (1.96 * d.sd) / Math.sqrt(1440)) hit++;
    expect(formulasAt(idx('sprawdzian'), states, env)[1].result.value).toBeCloseTo(hit / 1000, 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = run(seed);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
  for (const widok of ['bloki', 'co30']) {
    const { states, env } = run(DEFAULT, { widok });
    for (const f of formulasAt(idx('bloki'), states, env)) expectArithmetic(formulaText(f), `widok ${widok}`);
  }
  for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation, ...('solution' in t ? t.solution : [])]) expectArithmetic(richToPlain(h), t.id);
});

it('nazwane pomyłki w predykcjach są „daleko”', () => {
  const p = lesson.steps[idx('liczebnosc')].predict as PredictTask;
  const { states, env } = run(DEFAULT);
  for (const g of [72, 700, 1000, 1440]) expect(p.reveal(g, states[idx('liczebnosc') + 1], env).verdict).toBe('daleko');
  expect(p.reveal(37, states[idx('liczebnosc') + 1], env).verdict).toBe('trafione');
  const z3 = task('10.2-z3') as PredictTask;
  for (const g of [3.7, 144]) expect(z3.reveal(g, undefined, env).verdict).toBe('daleko');
  expect(z3.reveal(36, undefined, env).verdict).toBe('trafione');
  expect(z3.reveal(50, undefined, env).verdict).toBe('blisko');
  const ps = lesson.steps[idx('zrodla')].predict as PredictTask;
  expect(ps.reveal('fala', states[idx('zrodla') + 1], env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z1 = task('10.2-z1') as NumericTask, z2 = task('10.2-z2') as NumericTask;
  expect(z1.answer).toBeCloseTo(75.789, 3);
  expect(gradeTask(z1, '75,8').correct).toBe(true);
  expect(gradeTask(z1, '76').correct).toBe(true);
  for (const w of ['144', '1296', '758']) expect(gradeTask(z1, w).correct).toBe(false);
  expect(z2.answer).toBeCloseTo(514.286, 3);
  expect(gradeTask(z2, '514,3').correct).toBe(true);
  for (const w of ['496,6', '685,7', '480']) expect(gradeTask(z2, w).correct).toBe(false);
});

it('podpisy w kadrze: kroki (3 ziarna, suwaki), piaskownica, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) run(seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ lag: 120 }, { lag: 14 }, { widok: 'bloki' }, { widok: 'co30' }]) {
    run(DEFAULT, params).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
  }
  const sb = lesson.sandbox;
  const base = { n: 1440, phi: 0.95, spread: 0.8, thin: 1, block: 1, jump: 0, rhythm: false };
  for (const over of [{}, { n: 60 }, { n: 2880 }, { phi: -0.5 }, { phi: 0.99 }, { spread: 2 }, { thin: 60 }, { block: 60 }, { jump: 2, rhythm: true }, { block: 10, thin: 3 }]) {
    const env = makeEnv(DEFAULT, { ...base, ...over });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo as Demo<unknown>;
    const settings = trap.id === 'bloki' ? [{ niezalezne: false }, { niezalezne: true }] : [{ skok: 0 }, { skok: 1 }, { skok: 2 }];
    for (const p of settings) {
      const env = makeEnv(DEFAULT, p);
      let st = demo.init(env);
      expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(p)}`)).toEqual([]);
      for (const a of demo.actions ?? []) { const g = a.run(st, env); let r = g.next(); while (!r.done) r = g.next(); st = r.value; }
      expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} po akcji`)).toEqual([]);
    }
  }
  const z3 = task('10.2-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env, views } = run(DEFAULT);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    step.animate.frame(states[k], states[k + 1], 0.5, env);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = run(DEFAULT);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    if (t.kind === 'dobierz-metode') for (const sc of t.scenarios) texts.push(sc.text, sc.why);
    if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((g) => g.why));
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  texts.push(lesson.sandbox.intro ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('twierdzenia na wielu ziarnach', () => {
  it('rytm ma górki przy 24 i 48 godzinach; skok trzyma słupki wysoko; pokrycie naiwne ≪ uczciwe', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 12345]) {
      const { states } = run(seed);
      const s = states[idx('zrodla') + 1];
      for (const k of [24, 48]) {
        const r = (j: number): number => acfOf(s.rhythm, j);
        expect(r(k)).toBeGreaterThan(r(k - 1));
        expect(r(k)).toBeGreaterThan(r(k + 1));
      }
      expect(acfOf(s.jump, 1)).toBeGreaterThan(0.3);
      expect(acfOf(s.jump, 30)).toBeGreaterThan(0.1);
      expect(deffOf(s.jump)).toBeGreaterThan(10);
      const sim = s.sim;
      let naive = 0, honest = 0, blocks = 0;
      for (const d of sim) {
        if (Math.abs(d.mean - 20) <= (1.96 * d.sd) / Math.sqrt(1440)) naive++;
        if (Math.abs(d.mean - 20) <= (1.96 * d.sd) / Math.sqrt(1440 / 39)) honest++;
        if (Math.abs(d.mean - 20) <= (1.96 * d.pSd) / 12) blocks++;
      }
      expect(naive / 1000).toBeLessThan(0.35);
      expect(honest / 1000).toBeGreaterThan(0.9);
      expect(blocks / 1000).toBeLessThan(0.8);
      expect(blocks).toBeGreaterThan(naive);
    }
  });

  it('pułapka 2: skok 1 ms daje efekt schematu ponad 100, bez skoku ok. 1', () => {
    const demo = lesson.traps[1].demo as Demo<{ st: { deff: number } }>;
    for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 6, 7]) {
      expect(demo.init(makeEnv(seed, { skok: 1 })).st.deff).toBeGreaterThan(100);
      expect(demo.init(makeEnv(seed, { skok: 0 })).st.deff).toBeLessThan(1.5);
    }
  });

  it('piaskownica: domyślne ustawienia = dane kroków; pamięć 0 zbliża przedziały', () => {
    const env = makeEnv(DEFAULT, { n: 1440, phi: 0.95, spread: 0.8, thin: 1, block: 1, jump: 0, rhythm: false });
    const st = lesson.sandbox.init(env) as { xs: number[] };
    expect(st.xs).toEqual(run(DEFAULT).states[1].xs);
    for (const seed of [DEFAULT, 1, 2]) {
      const e0 = makeEnv(seed, { n: 1440, phi: 0, spread: 0.8, thin: 1, block: 1, jump: 0, rhythm: false });
      const ro = lesson.sandbox.readouts!(lesson.sandbox.init(e0), e0).find((r) => r.label === 'uczciwy / naiwny')!;
      expect(ro.value!).toBeLessThan(1.15);
    }
  });

  it('piaskownica przy domyślnych ustawieniach daje liczby kroków (efekt schematu 39, przedział, pokrycie)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(DEFAULT, { n: 1440, phi: 0.95, spread: 0.8, thin: 1, block: 1, jump: 0, rhythm: false });
    let s = lesson.sandbox.init(env);
    const ro = (label: string): string => lesson.sandbox.readouts!(s, env).find((r) => r.label === label)!.text;
    expect(ro('efekt schematu z prawdy (sama pamięć)')).toBe('39,00');
    const { states, env: se } = run(DEFAULT), k = idx('odpowiedz');
    expect(ro('przedział uczciwy (z prawdziwej pamięci)')).toBe(`±${formulasAt(k, states, se)[0].result.text} ms`);
    const gen = lesson.sandbox.actions![0].run(s, env);
    for (let r = gen.next(); ; r = gen.next()) { if (r.done) { s = r.value; break; } }
    const kc = idx('sprawdzian'), honest = formulasAt(kc, states, se)[2].result.text;
    expect(ro('uczciwy (z prawdziwej pamięci) łapie prawdę')).toBe(honest);
  });

  it('wzory z widocznym odejmowaniem i nawiasami; bloki z pokazanych liczb', () => {
    const { states, env } = run(DEFAULT);
    const t4 = richToPlain(resolveText(lesson.steps[idx('liczebnosc')].what, states[idx('liczebnosc') + 1], env));
    expect(t4).toContain(`${fmtInt(1440)} × (1 − 0,95) / (1 + 0,95) = ${fmtInt(1440)} × 0,05 / 1,95 = 36,9`);
    const f = formulaText(formulasAt(idx('liczebnosc'), states, env)[1]);
    expect(f).toContain('(1 − 0,95) / (1 + 0,95)');
    const t7 = richToPlain(resolveText(lesson.steps[idx('bloki')].what, states[idx('bloki') + 1], env));
    expect(t7).toContain('1,96 × 0,738 / √144 = ±0,121');
    expect(richToPlain(resolveText(lesson.traps![0].body, null, env))).toContain('±0,121 ms zamiast ±0,258 ms');
  });

  it('przebieg domyślny: ziarno z kryteriami', () => {
    const { states, env } = run(DEFAULT);
    const xs = states[1].xs;
    expect(acfOf(xs, 1)).toBeGreaterThanOrEqual(0.945);
    expect(acfOf(xs, 1)).toBeLessThan(0.955);
    expect(1440 / deffOf(xs)).toBeGreaterThan(33);
    expect(1440 / deffOf(xs)).toBeLessThan(41);
    expect(Math.abs(sdOf(xs) - 0.8)).toBeLessThan(0.04);
    const text = richToPlain(resolveText(lesson.steps[idx('sprawdzian')].what, states[idx('sprawdzian') + 1], env));
    expect(text).toContain('6,2 raza');
    expect(richToPlain(resolveText(lesson.steps[idx('liczebnosc')].what, states[4], env))).toContain(`${fmtInt(1440)} / 39 = 36,9`);
  });
});
