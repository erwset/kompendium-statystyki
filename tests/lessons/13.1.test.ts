import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_PER_SESSION, PREDICT_WHICH, type State } from '../../src/lessons/13.1/lesson';
import { M1_CONST_DUR, TRUTH, DEFAULT_CONFIG, truthPair } from '../../src/lessons/13.1/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_WHICH]: 'klatki', [PREDICT_PER_SESSION]: 1.8 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

it('kotwice bez losowania zgodne ze specyfikacją (Python)', () => {
  expect(TRUTH.przed.m1).toBeCloseTo(19.5122, 3); expect(TRUTH.po.m1).toBeCloseTo(17.0847, 3);
  expect(TRUTH.przed.m2).toBeCloseTo(20.05, 9); expect(TRUTH.po.m2).toBeCloseTo(18.3, 9);
  expect(TRUTH.przed.m3).toBeCloseTo(0.29526, 4); expect(TRUTH.po.m3).toBeCloseTo(0.34832, 4);
  expect(TRUTH.przed.m4).toBeCloseTo(0.36667, 4); expect(TRUTH.po.m4).toBeCloseTo(0.5, 9);
  expect(TRUTH.przed.m5).toBeCloseTo(1.1, 9); expect(TRUTH.po.m5).toBeCloseTo(1.66667, 4);
  expect(TRUTH.po.m6 / TRUTH.przed.m6).toBeCloseTo(3, 9);
  expect(TRUTH.po.weakTime).toBeCloseTo(1 / 6, 9);
  expect(M1_CONST_DUR).toBeCloseTo(17.5916, 3);
  expect(truthPair({ ...DEFAULT_CONFIG, durWeakAfter: 6 }).po.m1).toBeCloseTo(16.6486, 3);
});

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('na-czym'), p = states[k + 1].pair;
    const f = formulasAt(k, states, env);
    expect(f[0].result.value).toBeCloseTo((p.przed.minutes * 60000) / p.przed.frames, 9);
    expect(f[1].result.value).toBeCloseTo((p.po.minutes * 60000) / p.po.frames, 9);
    expect(f[3].result.value).toBeCloseTo(p.po.sumFrameMs / p.po.n, 9);
    const m = idx('mianownik'), g = formulasAt(m, states, env);
    expect(g[1].result.value).toBeCloseTo((p.po.weakCuts / p.po.weakMinutes) * 60, 9);
    expect(g[3].result.value).toBeCloseTo(p.po.weakCuts / p.po.nWeak, 9);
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
    expect(found).toBeGreaterThan(20);
  }
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
  for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), t.id);
});

it('zdania zależne od losowania prawdziwe na ziarnach 1–30 (lepiej / gorzej, która średnia spada bardziej)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pw = lesson.steps[idx('na-czym')].predict as PredictTask;
  for (let seed = 1; seed <= 30; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('na-czym') + 1], f1 = formulasAt(0, states, env);
    expect(f1[0].result.value, `M1 ziarno ${seed}`).toBeLessThan(0.95);
    expect(f1[1].result.value, `M6 ziarno ${seed}`).toBeGreaterThan(1.05);
    const f = formulasAt(idx('na-czym'), states, env);
    expect(f[0].result.value - f[1].result.value).toBeGreaterThan(f[2].result.value - f[3].result.value);
    expect(pw.reveal('klatki', s, env).verdict).toBe('trafione');
    expect(pw.reveal('tak-samo', s, env).verdict).toBe('daleko');
    // „już przed buildem M1 niższa od M2”: średnia harmoniczna ≤ arytmetyczna przy równych sesjach
    expect(f[0].result.value, `M1 < M2 przed, ziarno ${seed}`).toBeLessThan(f[2].result.value);
    // pole „przed” mniejsze w danych: tempo słabego sprzętu po rośnie co najmniej 2 razy
    expect(s.pair.po.weakCuts / s.pair.po.weakMinutes).toBeGreaterThan(2 * (s.pair.przed.weakCuts / s.pair.przed.weakMinutes));
  }
});

it('typowa pomyłka (3 razy) nigdy nie jest „blisko”; 1,8 trafione', () => {
  const p = lesson.steps[idx('mianownik')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('mianownik') + 1];
    expect(p.reveal(3, s, env).verdict).toBe('daleko');
    expect(p.reveal(1.8, s, env).verdict).toBe('trafione');
    expect(p.reveal(2, s, env).verdict).toBe('blisko');
  }
  const z2 = task('13.1-z2') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(z2.reveal(1.2, null, env).verdict).toBe('trafione');
  expect(z2.reveal(1.4, null, env).verdict).toBe('blisko');
  expect(z2.reveal(3, null, env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('13.1-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(3, 12);
  expect(gradeTask(z1, '3').correct).toBe(true);
  expect(gradeTask(z1, '3,0').correct).toBe(true);
  for (const w of ['3,33', '1', '0,67', '0,05']) expect(gradeTask(z1, w).correct, w).toBe(false);
  const st = task('13.1-z5') as CaseStudyTask, z52 = st.stages[1] as NumericTask;
  expect(z52.answer).toBeCloseTo(130 / 3, 12);
  expect(gradeTask(z52, '43,3').correct).toBe(true);
  expect(gradeTask(z52, '27').correct).toBe(false);
  expect((task('13.1-z2') as PredictTask).samples.correct).toBe(1.2);
});

it('teksty kroków: liczby modelu i odmiana', () => {
  const t5 = whatAt('mianownik');
  for (const frag of ['2 × 20 / 60 = 0,667', '6 × 12 / 60 = 1,200', '1,200 / 0,667 = 1,8', '48,7% przed', '69,9% po', '1,4 raza']) expect(t5).toContain(frag);
  expect(whatAt('okno')).toContain('6 × (1 − 0,04) = 5,76');
  expect(whatAt('na-czym')).toMatch(/słaby sprzęt robi 48\s000 klatek, a mocny 75\s000/);
  expect(whatAt('co')).toContain('przycięcia na słabym sprzęcie (M6');
  expect(whatAt('na-czym')).toContain('17,59 ms');
  expect(whatAt('na-czym')).toContain('16,7%');
  expect(whatAt('co')).toContain('60 000 klatek');
  const body = lesson.traps.map((t) => richToPlain(t.body)).join(' ');
  expect(body).toContain('z 17,59 ms do 16,65 ms');
  expect(body).toContain('1,200 / 0,667 = 1,8 raza');
});

it('przebieg domyślny (ziarno 190): dane blisko wartości oczekiwanych', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(0, states, env);
  expect(f[0].result.text).toBe('0,87');
  expect(Math.abs(f[1].result.value - 3)).toBeLessThan(0.05);
  const s = states[idx('mianownik') + 1].pair;
  expect(Math.abs((s.po.weakCuts / s.po.nWeak) / (s.przed.weakCuts / s.przed.nWeak) - 1.8)).toBeLessThan(0.02);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const { label, params } of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${label}`)).toEqual([]);
  }
  for (const t of lesson.traps) for (const { label, params } of demoVariants(t.demo!)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${label}`)).toEqual([]);
  }
  const z2 = task('13.1-z2') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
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

it('poprawki recenzji: wzór z botami w nawiasie, karta „miara”, klucz zadania 4', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const bot = formulasAt(idx('okno'), states, env)[0];
  expect(formulaText(bot)).toMatch(/^\d+,\d\d × \(1 − 0,04\) = \d+,\d\d$/);
  const z4 = task('13.1-z4');
  if (z4.kind !== 'znajdz-blad') throw new Error('z4');
  expect(z4.segments.find((g) => g.id === 's1')!.text).toContain('fps = 1000 / czas_klatki_ms');
  const labels = JSON.stringify(lesson.view(states[states.length - 1], env));
  expect(labels).toContain('"miara"');
  expect(labels).not.toContain('"jednostka"');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(all)) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.tasks) if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((g) => g.why));
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
