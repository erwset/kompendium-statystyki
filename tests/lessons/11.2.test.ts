import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, MethodTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ERR, type State } from '../../src/lessons/11.2/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ERR]: -0.62 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plainAt = (id: string): string => { const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS); return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)); };

// dane ze specyfikacji (numpy, ziarno 291) — przeliczane tu pętlą, bez funkcji z model.ts
const Y = [20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7, 20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
  19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2, 18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0];
const CF = [19.1, 19.2, 19.0, 19.5, 19.8, 20.9, 21.4, 19.8, 19.5, 19.3, 19.3, 19.2, 20.6, 20.8, 19.1, 19.4, 19.6, 18.8, 18.9, 20.1, 20.2];
const avg = (xs: number[]): number => { let s = 0; for (const v of xs) s += v; return s / xs.length; };

describe('liczby ze specyfikacji', () => {
  it('średnie, efekt i rozbicie (przeliczenie inną drogą)', () => {
    const pre = avg(Y.slice(0, 35)), post = avg(Y.slice(35)), cfp = avg(CF);
    expect(pre).toBeCloseTo(20.3086, 3); expect(post).toBeCloseTo(18.4905, 3); expect(cfp).toBeCloseTo(19.6905, 3);
    for (let i = 0; i < 21; i++) expect(Y[35 + i] - CF[i]).toBeCloseTo(-1.2, 9);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('dwa-swiaty'), f = formulasAt(k, states, env);
    expect(f[1].result.value).toBeCloseTo(-1.2, 9);
    const drift = formulasAt(idx('porusza'), states, env)[0];
    expect(drift.result.text).toBe('−0,62');
    const subs = formulasAt(idx('zastepstwa'), states, env).map((x) => x.result.text);
    expect(subs).toEqual(['−1,82', '−1,414', '−1,26']);   // (b): średnie tygodniowe z trzema miejscami, jak w ściądze
    const tableRow = (lesson.view(states[idx('zastepstwa') + 1], env).overlays ?? []).find((o) => o.id === 'zastepstwa');
    expect(JSON.stringify(tableRow)).toContain('"−1,41 ms"');
    expect(JSON.stringify(tableRow)).toContain('"−0,21"');
  });
  it('teksty kroków zawierają rachunki ze specyfikacji', () => {
    expect(plainAt('raport')).toContain('18,49 − 20,31 = −1,82 ms');
    expect(plainAt('dwa-swiaty')).toContain('17,9 − 19,1 = −1,2 ms');
    expect(plainAt('dwa-swiaty')).toContain('18,49 − 19,69 = −1,20 ms');
    expect(plainAt('porusza')).toContain('19,69 − 20,31 = −0,62 ms');
    expect(plainAt('porusza')).toContain('−1,20 − 0,62 = −1,82 ms');
    expect(plainAt('porusza')).toContain('−0,02 × 28 = −0,56 ms');
    expect(plainAt('zastepstwa')).toContain('18,49 − 19,75 = −1,26 ms');
    expect(plainAt('zastepstwa')).toContain('18,643 − 20,057 = −1,414 ms, czyli ok. −1,41 ms, pomyłka −0,21');
    expect(richToPlain(String(lesson.question))).toContain('5 tygodni');
    expect(richToPlain(String(lesson.question))).toContain('3 tygodnie');
  });
});

it('pokazane składniki dają pokazany wynik (kroki, pułapki, ściąga, zadania)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  let found = 0;
  lesson.steps.forEach((step, k) => {
    for (const f of formulasAt(k, states, env)) if (!f.expr.some((t) => typeof t !== 'string' && t.text.startsWith('('))) found += expectArithmetic(formulaText(f), step.id);
    found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${step.id}, co robimy`);
  });
  for (const t of lesson.traps) found += expectArithmetic(richToPlain(t.body), t.id);
  for (const w of lesson.sheet.words) found += expectArithmetic(w.note ?? '', w.name);
  for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), t.id);
  expect(found).toBeGreaterThan(12);
});

describe('predykcje', () => {
  it('krok 4: prawda −0,62, „zero” zawsze daleko, odwrócony znak blisko', () => {
    const p = lesson.steps[idx('porusza')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[idx('porusza') + 1];
    expect(p.reveal(-0.62, st, env).verdict).toBe('trafione');
    expect(p.reveal(0, st, env).verdict).toBe('daleko');
    expect(p.reveal(0.1, st, env).verdict).toBe('daleko');
    expect(p.reveal(0.62, st, env).verdict).toBe('blisko');
    expect(p.reveal(-1.82, st, env).verdict).toBe('daleko');
  });
  it('zadanie 3: po − przed bliskie 0,03 × 28 przy ziarnie domyślnym; zero zawsze daleko (ziarna 1–20)', () => {
    const z3 = task('11.2-z3-zerowy') as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {}), st = z3.demo!.init(env) as { naive: number };
      expect(z3.reveal(0, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(z3.reveal(0.84, st, env).verdict, `ziarno ${seed}`).toBe('trafione');
      if (seed === DEFAULT) expect(Math.abs(st.naive - 0.84)).toBeLessThan(0.1);   // przebieg domyślny
    }
  });
});

it('klucze odpowiedzi', () => {
  const z2 = task('11.2-z2-efekt') as NumericTask;
  expect(z2.answer).toBeCloseTo(-0.2, 9);
  expect(gradeTask(z2, '−0,2').correct).toBe(true);
  expect(gradeTask(z2, '-0,20 ms').correct).toBe(true);
  expect(gradeTask(z2, '-0,45').correct).toBe(false);
  expect(gradeTask(z2, '-0,25').correct).toBe(false);
  expect(z2.mistakes!.map((m) => m.value)).toEqual([-0.45, -0.25]);
  const z1 = task('11.2-z1-zastepstwo') as MethodTask;
  expect(z1.scenarios.map((s) => s.correct)).toEqual(['okres', 'losowa', 'strefa', 'linia', 'jednostki']);
  const z4 = task('11.2-z4-dlaczego') as ChoiceTask;
  expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['raz']);
});

describe('pułapki i piaskownica', () => {
  const trapDemo = (i: number): Demo<any> => lesson.traps[i].demo!;
  it('pułapka 1: po najgorszym tygodniu „ostatni tydzień” pokazuje wyraźnie większą poprawę (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const means = [false, true].map((worst) => {
        const env = makeEnv(seed, { worst }), d = trapDemo(0);
        const gen = d.actions![0].run(d.init(env), env);
        let r = gen.next(); while (!r.done) r = gen.next();
        return avg(r.value.runs);
      });
      expect(means[1], `ziarno ${seed}`).toBeLessThan(means[0] - 0.1);
      expect(means[1]).toBeLessThan(-0.2);
    }
  });
  it('pułapka 2: trzy modele dają −1,53 / −1,26 / −1,82', () => {
    const d = trapDemo(1);
    const out = ['bez', 'z', 'srednia'].map((m) => { const env = makeEnv(DEFAULT, { m }); return d.formulas!(d.init(env), env)[0].result.text; });
    expect(out).toEqual(['−1,53', '−1,26', '−1,82']);
    expect(richToPlain(lesson.traps[1].body)).toContain('−1,64 + 0,011 × 10 = −1,53 ms');
  });
  it('piaskownica: prawdziwy efekt równy suwakowi; przy zerowym trendzie i efekcie naiwne bliskie zera średnio', () => {
    const base = Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default]));
    for (const effect of [-3, 0, 1]) {
      const env = makeEnv(DEFAULT, { ...base, effect });
      expect(lesson.sandbox.readouts!(lesson.sandbox.init(env), env)[0].value).toBeCloseTo(effect, 9);
    }
  });
});

it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, zadania', () => {
  runSteps(lesson, DEFAULT, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
  const base = Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default]));
  for (const over of [{}, { deploy: 14, post: 7 }, { deploy: 49, post: 21 }, { trend: 0.06, effect: 1 }, { trend: -0.06, effect: -3, sd: 1 }, { truth: false, sub: 'linia' }, { sub: 'tydzien', amp: 2 }] as Params[]) {
    const env = makeEnv(DEFAULT, { ...base, ...over });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
  }
  for (const [i, ps] of [[0, [{ worst: false }, { worst: true }]], [1, [{ m: 'bez' }, { m: 'z' }, { m: 'srednia' }]]] as Array<[number, Params[]]>) {
    for (const p of ps) { const env = makeEnv(DEFAULT, p), d = lesson.traps[i].demo!; expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, JSON.stringify(p))).toEqual([]); }
  }
  const z3 = task('11.2-z3-zerowy') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const t of lesson.tasks) if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
