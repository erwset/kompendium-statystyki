import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_STRATUM, type State } from '../../src/lessons/5.7/lesson';
import { blockValues, bestPartition } from '../../src/lessons/5.7/model';
import { assumedAllocation, OPT_CRASH, SE_CRASH } from '../../src/lessons/5.7/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_STRATUM]: 's0' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

// wartości wzorcowe liczone niezależnie od lekcji (Python: numpy)
const W = [0.25, 0.45, 0.3], M = [25, 20, 16], S = [8, 3, 1.5], P = [0.27, 0.14, 0.07];
const se = (n: number[], s: number[] = S): number => Math.sqrt(W.reduce((a, w, h) => a + (w * w * s[h] * s[h]) / n[h], 0));

describe('liczby ze specyfikacji (przeliczone w Pythonie)', () => {
  it('populacja standaryzowana w warstwach, czas klatki dodatni także przy odchyleniu 12 ms', () => {
    for (let h = 0; h < 3; h++) {
      for (const sd of [S[h], 0.5, 12]) {
        const v = blockValues(h, sd), m = v.reduce((a, b) => a + b, 0) / v.length;
        expect(m).toBeCloseTo(M[h], 9);
        expect(Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length)).toBeCloseTo(sd, 9);
        expect(Math.min(...v)).toBeGreaterThan(0);
      }
    }
  });
  it('błędy standardowe schematów i przydziały', () => {
    const truth = 20.05, total = W.reduce((a, w, h) => a + w * (S[h] ** 2 + (M[h] - truth) ** 2), 0);
    expect(total).toBeCloseTo(31.7725, 9);
    expect(Math.sqrt(total / 200)).toBeCloseTo(0.39858, 5);
    expect(se([67, 67, 66])).toBeCloseTo(0.29995, 5);
    expect(se([50, 90, 60])).toBeCloseTo(0.32191, 5);
    expect(se([105, 71, 24])).toBeCloseTo(0.26870, 5);
    expect(total / 200 / se([105, 71, 24]) ** 2).toBeCloseTo(2.2003, 4);
    const b = bestPartition();
    expect(b.alloc).toEqual([105, 71, 24]);
    expect([b.within, b.count]).toEqual([118, 19701]);
  });
  it('awarie: przydział pod czas klatki gorszy niż prosta próba', () => {
    const sp = P.map((p) => Math.sqrt(p * (1 - p)) * 100), pt = W.reduce((a, w, h) => a + w * P[h], 0);
    expect(SE_CRASH.simple).toBeCloseTo(Math.sqrt((pt * (1 - pt)) / 200) * 100, 9);
    expect(SE_CRASH.simple).toBeCloseTo(2.535, 3);
    expect(SE_CRASH.frameOpt).toBeCloseTo(se([105, 71, 24], sp), 9);
    expect(SE_CRASH.frameOpt).toBeCloseTo(2.655, 3);
    expect(OPT_CRASH).toEqual([65, 91, 44]);
    expect(SE_CRASH.crashOpt).toBeCloseTo(2.430, 3);
  });
  it('pułapka 3: błąd najmniejszy przy prawdziwym odchyleniu, rośnie łagodnie', () => {
    const errs = Array.from({ length: 15 }, (_, i) => se(assumedAllocation(i + 2)));
    expect(Math.min(...errs)).toBeCloseTo(errs[6], 12);
    for (const e of errs) expect(e / errs[6]).toBeLessThan(1.25);
    for (let i = 1; i <= 6; i++) expect(errs[i]).toBeLessThanOrEqual(errs[i - 1] + 1e-12);
    for (let i = 7; i < 15; i++) expect(errs[i]).toBeGreaterThanOrEqual(errs[i - 1] - 1e-12);
  });
});

it('przebieg domyślny: prosta próba wylosowała 44 / 95 / 61, szacunki w zasięgu wąsów', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[states.length - 1];
  expect(s.srs!.alloc).toEqual([44, 95, 61]);
  const est = (d: NonNullable<State['opt']>): number => d.means.reduce((a, m, h) => a + W[h] * m, 0);
  expect(Math.abs(est(s.prop!) - 20.05)).toBeLessThan(2 * 0.3219);
  expect(Math.abs(est(s.opt!) - 20.05)).toBeLessThan(0.2687);
  expect(s.opt!.raw - est(s.opt!)).toBeGreaterThan(1.5);
});

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('proporcjonalnie'), st = states[k + 1];
    expect(st.prop!.alloc).toEqual([50, 90, 60]);
    let est = 0;
    for (let h = 0; h < 3; h++) est += W[h] * Math.round(st.prop!.means[h] * 100) / 100;
    expect(formulasAt(k, states, env).at(-1)!.result.value).toBeCloseTo(est, 9);
    expect(formulasAt(idx('zysk'), states, env).at(-1)!.result.value).toBeCloseTo(se([50, 90, 60]), 12);
    expect(formulasAt(idx('optymalny'), states, env).at(-1)!.result.value).toBeCloseTo(se([105, 71, 24]), 12);
    expect(states[idx('optymalny') + 1].opt!.alloc).toEqual([105, 71, 24]);
    const n = states[idx('prosta') + 1].srs!.alloc;
    expect(n[0] + n[1] + n[2]).toBe(200);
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

it('predykcja kroku 5: „średnia — bo największa” zawsze daleko, słaba trafiona', () => {
  const p = lesson.steps[idx('gdzie')].predict as PredictTask;
  for (const seed of [1, 2, DEFAULT]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p.reveal('s1', states[idx('gdzie') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('s0', states[idx('gdzie') + 1], env).verdict).toBe('trafione');
    expect(p.reveal('s0', states[idx('gdzie') + 1], env).truthText).toMatch(/^słaba \(/);
    const last = idx('odpowiedz');
    expect(resolveText(lesson.steps[last].what, states[last + 1], env)).toContain('i 24 mocne sesje;');
  }
});

it('zadania: klucze, zaokrąglony wpis przyjęty, nazwane pomyłki odrzucone', () => {
  const z2 = task('5.7-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(20.065, 9);
  for (const ok of ['20,065', '20,07 ms', '20,06']) expect(gradeTask(z2, ok).correct).toBe(true);
  expect(gradeTask(z2, '20,27').correct).toBe(false);
  const z3 = task('5.7-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(z3.reveal(59, undefined, env).verdict).toBe('trafione');
  for (const bad of [50, 49, 51, 105]) expect(z3.reveal(bad, undefined, env).verdict).toBe('daleko');
  // kryterium Neymana: więcej niż proporcjonalnie ⇔ odchylenie > średnie odchylenie ważone udziałami (0,25 × 3 + 0,45 × 3 + 0,30 × 1,5 = 2,55)
  expect(z3.explanation).toContain('= 2,55 ms');
  expect(z3.explanation).toContain('ważone udziałami');
  expect(z3.explanation).not.toContain('niż w mocnej warstwie');
});

it('manipulacja: warunek na całej siatce suwaków zgadza się ze wzorem i liczbą 118 podziałów (próg na wartości pokazanej, 4 miejsca)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z1 = task('5.7-z1') as ManipulationTask;
  let pass = 0;
  for (let a = 1; a <= 198; a++) {
    for (let b = 1; a + b <= 199; b++) {
      const env = makeEnv(DEFAULT, { n0: a, n1: b });
      const r = z1.check(z1.demo.init(env), env);
      const ok = Math.round(se([a, b, 200 - a - b]) * 1e4) / 1e4 <= 0.2695;
      expect(r.ok, `${a}/${b}`).toBe(ok);
      if (ok) pass++;
    }
  }
  expect(pass).toBe(118);
});

it('piaskownica: bez udziałów „nie dotyczy” tylko przy przesuniętej zwykłej średniej', () => {
  const sb = lesson.sandbox;
  const base = Object.fromEntries(sb.params.map((p) => [p.id, p.default])) as Params;
  const line = (extra: Params): string => {
    const env = makeEnv(DEFAULT, { ...base, ...extra });
    const r = sb.readouts!(sb.init(env), env).find((x) => x.label.startsWith('ile sesji prostej próby'))!;
    return r.text;
  };
  for (const metryka of ['czas', 'awarie']) {
    const off = line({ udzialy: false, metryka });
    expect(off).not.toContain('nie dotyczy');
    expect(off).toBe(line({ udzialy: true, metryka }));
    expect(line({ udzialy: false, metryka, n0: 120, n1: 50 })).toBe('nie dotyczy: przy tym przydziale zwykła średnia jest przesunięta');
  }
});

it('piaskownica: równe odchylenia → optymalny = proporcjonalny; symulacja zgodna ze wzorem (±10%)', () => {
  const sb = lesson.sandbox as Demo<{ alloc: number[]; sim: { weightedSd: number; weightedMean: number } }>;
  const base = Object.fromEntries(sb.params.map((p) => [p.id, p.default])) as Params;
  for (const v of [0.5, 4, 12]) expect(sb.init(makeEnv(DEFAULT, { ...base, przydzial: 'optymalny', sd0: v, sd1: v, sd2: v })).alloc).toEqual([50, 90, 60]);
  for (const seed of [DEFAULT, 2]) {
    const s = sb.init(makeEnv(seed, { ...base, przydzial: 'optymalny' }));
    expect(s.alloc).toEqual([105, 71, 24]);
    expect(Math.abs(s.sim.weightedSd / se([105, 71, 24]) - 1)).toBeLessThan(0.1);
    expect(Math.abs(s.sim.weightedMean - 20.05)).toBeLessThan(0.1);
  }
  const t0 = performance.now();
  sb.init(makeEnv(DEFAULT, base));
  expect(performance.now() - t0).toBeLessThan(300);
});

it('podpisy w kadrze: kroki (3 ziarna, oba położenia przełącznika), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const udzialy of [true, false]) {
      runSteps(lesson, seed, { udzialy }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}/${udzialy}`)).toEqual([]));
    }
  }
  const check = (demo: Demo<unknown>, W0: number, H0: number, where: string): void => {
    for (const v of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(demo.view(demo.init(env), env), W0, H0, `${where} ${v.label}`)).toEqual([]);
    }
  };
  check(lesson.sandbox, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica');
  for (const t of lesson.traps) if (t.demo) check(t.demo, AREA.pulapki.W, AREA.pulapki.H, `pułapka ${t.id}`);
  check((task('5.7-z1') as ManipulationTask).demo, AREA.zadania.W, AREA.zadania.H, 'zadanie 1');
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms; kroki < 300 ms', () => {
  const t0 = performance.now();
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect((performance.now() - t0) / lesson.steps.length).toBeLessThan(300);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t1 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t1) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('teksty: wynik losowania podpisany, bez „NaN”, odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('gdzie')].predict!;
  texts.push(p.prompt, ...p.hints, p.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(richToPlain(resolveText(lesson.steps[idx('prosta')].what, states[idx('prosta') + 1], env))).toContain('W tym losowaniu trafiło się: słaby 44, średni 95, mocny 61');
  expect(richToPlain(resolveText(lesson.steps[idx('udzialy')].what, states[idx('udzialy') + 1], env))).toContain('22,145 ms');
});
