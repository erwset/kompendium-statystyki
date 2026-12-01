import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_ORANGE, orangeVerdict, type State } from '../../src/lessons/7.3/lesson';
import { TRUTH, fieldsOf, observedPowerFromP, sessionsFor, SD, N, ALPHA, RESULT_7_1 } from '../../src/lessons/7.3/model';
import { Z1_MIN, Z2_ANSWER, zeroVerdict } from '../../src/lessons/7.3/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ORANGE]: 55 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, params: Params = {}, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
/** Dystrybuanta dzwonu liczona tu osobno: całka gęstości metodą Simpsona od −10 do x. */
function phi(x: number): number {
  const a = -10, n = 4000, h = (x - a) / n, f = (t: number): number => Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
  let s = f(a) + f(x);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}

describe('liczby z Pythona (scipy)', () => {
  it('odchylenie Areny, błąd, granica, moc w krokach', () => {
    expect(TRUTH.sdBefore).toBeCloseTo(3.8791, 4);
    expect(SD).toBe(3.88);
    const f = fieldsOf(RESULT_7_1, N, SD, ALPHA);
    expect(f.se).toBeCloseTo(0.86759, 5);
    expect(f.thr).toBeCloseTo(1.70045, 4);
    expect(f.power).toBe(54.6);
    expect(f.miss).toBe(45.4);
    expect(f.fa).toBe(5);
    // przeliczenie inną drogą: własna dystrybuanta
    const se = 3.88 * Math.sqrt(2 / 40), z = 1.959963984540054;
    expect(f.left + f.right).toBeCloseTo(phi(1.8 / se - z) + phi(-1.8 / se - z), 6);
  });
  it('siatki z kroków 6–8 i zadań', () => {
    const p = (e: number, n: number, a: number): number => fieldsOf(-e, n, SD, a).power;
    expect([10, 20, 30, 40, 50, 60, 70, 80, 100, 150, 200].map((n) => p(1.8, n, 0.05))).toEqual([17.9, 31.1, 43.5, 54.6, 64, 71.9, 78.4, 83.5, 90.7, 98, 99.6]);
    expect([0, 0.5, 1, 1.5, 1.8, 2, 2.5, 3, 4].map((e) => p(e, 40, 0.05))).toEqual([5, 8.9, 21.1, 40.9, 54.6, 63.5, 82.2, 93.3, 99.6]);
    expect([0.001, 0.01, 0.05, 0.1].map((a) => p(1.8, 40, a))).toEqual([11.2, 30.8, 54.6, 66.6]);
    expect(sessionsFor(1.8, SD, 0.05)).toBe(73);
    expect(sessionsFor(1.8, SD, 0.01)).toBe(109);
    expect(sessionsFor(1, SD, 0.05)).toBe(237);
    expect(Z1_MIN).toEqual({ '0.01': 110, '0.02': 100, '0.05': 80, '0.1': 60 });
    expect(Z2_ANSWER).toBeCloseTo(51.599, 2);
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20 i siatka suwaków)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (seed: number, params: Params): number => {
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${seed} ${JSON.stringify(params)}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${seed}, ${step.id}, co robimy`);
    });
    return found;
  };
  for (let seed = 1; seed <= 20; seed++) expect(check(seed, {})).toBeGreaterThan(0);
  for (let n = 10; n <= 200; n += 10) check(DEFAULT, { n });
  for (const alfa of ['0.01', '0.05', '0.1']) check(DEFAULT, { alfa });
  for (let e = 0; e <= 40; e += 5) check(DEFAULT, { efekt: e / 10 });
  for (const t of lesson.tasks) for (const text of [...t.hints, t.explanation, ...((t as NumericTask).solution ?? [])]) expectArithmetic(richToPlain(text), t.id);
  for (const tr of lesson.traps) expectArithmetic(richToPlain(tr.body), tr.id);
  for (const s of (task('7.3-z5') as FindErrorTask).segments) expectArithmetic(richToPlain(s.why), s.id);
});

it('teksty kroków: kotwice z dzwonu', () => {
  expect(whatAt('bez-efektu')).toContain('= 0,868 ms');
  const g = whatAt('granica');
  expect(g).toContain('1,96 × 0,868 = 1,70 ms');
  expect(g).toContain('−1,8 / 0,868 = −2,07');
  expect(g).toContain('= 0,038');
  expect(whatAt('pola')).toContain('= 54,6%');
  expect(whatAt('liczebnosc', { n: 80 })).toContain('moc 83,5%');
  expect(whatAt('prog', { alfa: '0.01' })).toContain('2,576 × 0,868 = 2,24 ms');
  expect(whatAt('efekt', { efekt: 0 })).toContain('moc 5,0%');
  expect(whatAt('odpowiedz')).toContain('wymaga 73 sesji');
  expect(richToPlain(resolveText(lesson.question, runSteps(lesson, DEFAULT).states[0], makeEnv(DEFAULT, {})))).toContain('p ≈ 0,04');
});

it('przebieg domyślny: histogram tasowań jak w 7.1 (ziarno 2148)', () => {
  const s = runSteps(lesson, DEFAULT).states[0];
  expect(s.pShuffle).toBeGreaterThan(0.02);
  expect(s.pShuffle).toBeLessThan(0.06);
  expect(Math.abs(s.spread - 0.868)).toBeLessThan(0.1);
  let area = 0; for (const h of s.hist) area += h * 0.05;
  expect(area).toBeGreaterThan(0.99);
});

it('predykcje: nazwane pomyłki zawsze „daleko”', () => {
  for (const g of [85, 90, 92, 95, 100]) expect(orangeVerdict(g)).toBe('daleko');
  expect(orangeVerdict(55)).toBe('trafione');
  expect(orangeVerdict(50)).toBe('blisko');
  expect(zeroVerdict(0)).toBe('daleko');
  expect(zeroVerdict(5)).toBe('trafione');
  expect(zeroVerdict(2.5)).toBe('blisko');
  const p = lesson.steps[idx('z-efektem')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p.reveal(92, states[idx('pola') + 1], env).truthText).toBe('54,6%');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('7.3-z2') as NumericTask;
  expect(gradeTask(z2, '52%').correct).toBe(true);
  expect(gradeTask(z2, '51,6').correct).toBe(true);
  expect(gradeTask(z2, '98').correct).toBe(false);
  expect(gradeTask(z2, '48,4').correct).toBe(false);
  const z4 = task('7.3-z4') as ChoiceTask;
  expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['sesje', 'rozrzut']);
  const z5 = task('7.3-z5') as FindErrorTask;
  expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
});

it('manipulacja: warunek na całej siatce, najmniejsze rozwiązania', () => {
  const z1 = task('7.3-z1') as ManipulationTask;
  for (const alfa of ['0.01', '0.02', '0.05', '0.1']) {
    for (let n = 10; n <= 200; n += 10) {
      const env = makeEnv(DEFAULT, { n, alfa });
      const r = z1.check(z1.demo.init(env), env), a = Number(alfa), pw = fieldsOf(RESULT_7_1, n, SD, a).power;
      expect(r.ok, `${alfa}/${n}`).toBe(a <= 0.05 && pw >= 80);
      expect(r.status.includes('najmniejsza'), `${alfa}/${n}`).toBe(r.ok && n === Z1_MIN[alfa]);
    }
  }
});

it('pułapka 3: wszystkie punkty na jednej krzywej (3 ziarna)', () => {
  const demo = lesson.traps[2].demo as Demo<{ points: Array<{ p: number; power: number }> }>;
  for (const seed of [DEFAULT, 2, 12345]) {
    const st = demo.init(makeEnv(seed, { krzywa: true }));
    expect(st.points.length).toBe(100);
    for (const q of st.points) expect(Math.abs(q.power - observedPowerFromP(q.p))).toBeLessThan(1e-6);
  }
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const ok = (v: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(v, area.W, area.H, where)).toEqual([]);
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => ok(v, AREA.kroki, `${seed}/${i}`));
  for (const params of [{ n: 10 }, { n: 200 }, { efekt: 0 }, { efekt: 4 }, { alfa: '0.01' }, { alfa: '0.1' }] as Params[]) runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => ok(v, AREA.kroki, `${JSON.stringify(params)}/${i}`));
  const sb = lesson.sandbox;
  for (const efekt of [-4, 0, 2]) for (const n of [10, 400]) for (const sd of [2, 8]) for (const alfa of ['0.01', '0.1']) {
    const env = makeEnv(DEFAULT, { efekt, n, sd, alfa });
    ok(sb.view(sb.init(env), env), AREA.piaskownica, `piaskownica ${efekt}/${n}/${sd}/${alfa}`);
  }
  const t1 = lesson.traps[0].demo!, t2 = lesson.traps[1].demo!, t3 = lesson.traps[2].demo!;
  for (const przeoczenia of [false, true]) { const env = makeEnv(DEFAULT, { przeoczenia }); ok(t1.view(t1.init(env), env), AREA.pulapki, `p1 ${przeoczenia}`); }
  for (const alfa of ['0.05', '0.01', '0.001']) { const env = makeEnv(DEFAULT, { alfa }); ok(t2.view(t2.init(env), env), AREA.pulapki, `p2 ${alfa}`); }
  for (const krzywa of [false, true]) { const env = makeEnv(DEFAULT, { krzywa }); ok(t3.view(t3.init(env), env), AREA.pulapki, `p3 ${krzywa}`); }
  const z1 = (task('7.3-z1') as ManipulationTask).demo;
  for (const n of [10, 200]) for (const alfa of ['0.01', '0.1']) { const env = makeEnv(DEFAULT, { n, alfa }); ok(z1.view(z1.init(env), env), AREA.zadania, `z1 ${n}/${alfa}`); }
  const z3 = (task('7.3-z3') as PredictTask).demo!;
  ok(z3.view(z3.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})), AREA.zadania, 'z3');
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
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  let links = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { links++; expect(findTerm(m[1]), m[1]).toBeDefined(); }
  expect(links).toBeGreaterThan(8);
});

it('teksty po recenzji: wynik 7.1 nie jest „szczęśliwy”, opis obszaru za granicą, wszystkie progi w zadaniu 1', () => {
  const p = lesson.steps.find((s) => s.predict)!.predict as PredictTask;
  expect(p.explanation).not.toContain('szczęśliwy');
  expect(p.explanation).toContain('taki, który akurat wypadł za granicą');
  const z2 = task('7.3-z2') as NumericTask;
  expect(z2.hints[2]).toContain('szerokości pod środkiem pomarańczowego dzwonu');
  expect(z2.hints[2]).toContain('cała prawa połowa dzwonu i wąski pasek');
  expect(z2.solution!.join(' ')).toContain('połowa dzwonu + pasek od granicy do środka (0,04 szerokości) = 51,6%');
  const ex = task('7.3-z1').explanation;
  expect(Z1_MIN['0.02']).toBe(100);
  for (const frag of ['0,05 i 80 sesji (moc 83,5%)', '0,02 i 100 sesji (moc 83,0%)', '0,01 i 110 sesji (moc 80,6%)', '0,02 — 20 więcej i 0,01 — 30 więcej']) expect(ex).toContain(frag);
  expect(whatAt('bez-efektu')).toContain('typowy rozrzut różnic z tasowań wyszedł');
  expect(lesson.steps[idx('liczebnosc')].why as string).not.toContain('jedyne pokrętło');
});
