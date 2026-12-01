import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ANY, anyVerdict, type State } from '../../src/lessons/7.8/lesson';
import { EFFECT_TRUTH, SECTORS, adjust, worldP } from '../../src/lessons/7.8/model';
import { deployVerdict } from '../../src/lessons/7.8/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ANY]: 95 };
const SEEDS = [DEFAULT, 2, 12345];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): NumericTask => (task('7.8-z1') as CaseStudyTask).stages.find((s) => s.id === id) as NumericTask;

/** Holm i BH liczone niezależnie, pętlą. */
function holmCount(ps: readonly number[], a = 0.05): number {
  const s = [...ps].sort((x, y) => x - y);
  let k = 0;
  while (k < s.length && s[k] <= a / (s.length - k)) k++;
  return k;
}
function bhCount(ps: readonly number[], a = 0.05): number {
  const s = [...ps].sort((x, y) => x - y);
  let best = 0;
  s.forEach((p, i) => { if (p <= ((i + 1) / s.length) * a) best = i + 1; });
  return best;
}

it('przebieg domyślny: 3 świecące sektory (Tunel, Galeria, Arena), Holm 0; z efektem Holm 2, BH 3 bez fałszywych', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const env = makeEnv(DEFAULT, {});
  const p0 = worldP(env, false), p1 = worldP(env, true);
  const glow = SECTORS.filter((_, i) => p0[i] <= 0.05);
  expect(glow.map((s) => s.zone).sort()).toEqual(['arena', 'galeria', 'tunel']);
  expect(holmCount(p0)).toBe(0);
  expect(p0.filter((p) => p <= 0.05 / 60).length).toBe(0);
  const holm = adjust(p1, 'holm').rejected, bh = adjust(p1, 'bh').rejected;
  expect(holm.filter((r, i) => r && EFFECT_TRUTH[i]).length).toBe(2);
  expect(holm.filter((r, i) => r && !EFFECT_TRUTH[i]).length).toBe(0);
  expect(bh.filter((r, i) => r && EFFECT_TRUTH[i]).length).toBe(3);
  expect(bh.filter((r, i) => r && !EFFECT_TRUTH[i]).length).toBe(0);
  const text = richToPlain(resolveText(lesson.question, runSteps(lesson, DEFAULT, {}, ANSWERS).states[0], env));
  expect(text).toContain(`3 sektory „świecą”`);
  for (const s of glow) expect(text).toContain(s.id);
});

it('poprawki z modułu = przeliczenie pętlą (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const env = makeEnv(seed, {});
    for (const ps of [worldP(env, false), worldP(env, true)]) {
      expect(adjust(ps, 'holm').discoveries).toBe(holmCount(ps));
      expect(adjust(ps, 'bh').discoveries).toBe(bhCount(ps));
      expect(adjust(ps, 'bonferroni').discoveries).toBe(ps.filter((p) => p <= 0.05 / 60).length);
      for (const p of ps) expect(p).toBeGreaterThan(0);
    }
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–6 i domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 6]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('wzory: wartości zgodne z rachunkiem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f1 = formulasAt(idx('dane'), states, env)[0];
  expect(f1.result.value).toBe(3);
  const f2 = formulasAt(idx('choc-jeden'), states, env)[0];
  expect(f2.result.value).toBeCloseTo(1 - 0.95 ** 60, 12);
  expect(f2.result.text).toBe('0,954');
  const bonf = formulasAt(idx('bonferroni'), states, env)[0];
  expect(bonf.result.text).toBe('0,000833');
  const worlds = states[idx('choc-jeden') + 1].worldAlarms!;
  expect(worlds.length).toBe(100);
  expect(formulasAt(idx('choc-jeden'), states, env)[1].result.value).toBe(worlds.filter((k) => k > 0).length / 100);
});

it('predykcja „choć jeden”: 5% zawsze daleko, prawda trafiona', () => {
  expect(anyVerdict(5)).toBe('daleko');
  expect(anyVerdict(10)).toBe('daleko');
  expect(anyVerdict(95)).toBe('trafione');
  expect(anyVerdict(85)).toBe('blisko');
  const p = lesson.steps[idx('choc-jeden')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p.reveal(95, states[idx('choc-jeden') + 1], env).truthText).toBe('95,4%');
  expect(deployVerdict(5)).toBe('daleko');
  expect(deployVerdict(100)).toBe('daleko');
  expect(deployVerdict(64)).toBe('trafione');
  expect(deployVerdict(55)).toBe('trafione');
  expect(deployVerdict(73)).toBe('trafione');
});

describe('klucze odpowiedzi', () => {
  it('studium: 7 / 2 / 3 / 6 i nazwane pomyłki', () => {
    expect(stage('7.8-z1a').answer).toBe(7);
    expect(stage('7.8-z1b').answer).toBe(2);
    expect(stage('7.8-z1c').answer).toBe(3);
    expect(stage('7.8-z1d').answer).toBe(6);
    expect(stage('7.8-z1c').mistakes!.map((m) => m.value)).toContain(4);
    expect(stage('7.8-z1d').mistakes!.map((m) => m.value).sort()).toEqual([3, 4, 7]);
    expect(gradeTask(stage('7.8-z1d'), '6').correct).toBe(true);
    expect(gradeTask(stage('7.8-z1d'), '4').correct).toBe(false);
  });
  it('liczbowe: 50 sektorów, pomyłka 5', () => {
    const z3 = task('7.8-z3') as NumericTask;
    expect(z3.answer).toBe(50);
    expect(gradeTask(z3, '50').correct).toBe(true);
    expect(gradeTask(z3, '5').correct).toBe(false);
    expect(gradeTask(z3, '51').correct).toBe(false);
    expect(gradeTask(z3, '51').details.join(' ')).toContain('testów niezależnych');
  });
  it('studium Bonferroni: odmiana „leżą 2 wartości p”', () => {
    expect(stage('7.8-z1b').explanation ?? '').not.toContain('leży 2');
    expect(JSON.stringify(stage('7.8-z1b'))).toContain('leżą 2 wartości p');
    expect(JSON.stringify(stage('7.8-z1a'))).toContain('Z 10 wartości p');
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const sektory of [6, 60, 120]) for (const efekty of [0, 20]) {
    const env = makeEnv(DEFAULT, { sektory, sesje: 10, efekty, efekt: 5, alfa: 0.1, poprawka: 'bh' });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `sektory=${sektory}`)).toEqual([]);
  }
  for (const t of lesson.traps) {
    const d = t.demo!;
    const combos = d.params.length === 0 ? [{}] : d.params[0].kind === 'choice' ? d.params[0].options!.map((o) => ({ [d.params[0].id]: o.value }))
      : [{ efekt: false, tydzien: false, srednia: true }, { efekt: true, tydzien: true, srednia: false }, { efekt: false, tydzien: true }];
    for (const p of combos) {
      const env = makeEnv(DEFAULT, p as Parameters<typeof makeEnv>[1]);
      expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
    }
  }
  const z2 = task('7.8-z2') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
});

it('pułapka 1: w świecie bez efektu nowy tydzień gasi większość świecących (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const d = lesson.traps[0].demo!;
  let first = 0, kept = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const env = makeEnv(seed, { efekt: false, tydzien: true });
    const ro = d.readouts!(d.init(env), env);
    first += ro[0].value!;
    kept += ro[1].value!;
  }
  expect(first).toBeGreaterThan(5);
  expect(kept / first).toBeLessThan(0.3);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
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
