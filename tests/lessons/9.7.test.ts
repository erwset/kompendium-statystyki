import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, Env, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_W2, type State } from '../../src/lessons/9.7/lesson';
import { HALF_SIM_OFFLINE, halfDesignSim, TRUTH, TRUTH_REST } from '../../src/lessons/9.7/model';
import { SAND_WEEKS } from '../../src/lessons/9.7/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_W2]: 22 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: Env): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const avg = (xs: number[]): number => { let s = 0; for (const x of xs) s += x; return s / xs.length; };
/** Najgorsze K według tygodnia 1 policzone od nowa (bez funkcji lekcji). */
const worstIdx = (w1: number[], k: number): number[] => w1.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, k).map((p) => p[1]);

it('przeliczenie inną drogą: zmiana najgorszych i nachylenie (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const w = states[idx('tydzien2') + 1].world, sel = worstIdx(w.w1, 10);
    const change = avg(sel.map((i) => w.w2[i])) - avg(sel.map((i) => w.w1[i]));
    expect(formulasAt(idx('tydzien2'), states, env)[0].result.value).toBeCloseTo(change, 1);
    expect([...sel].sort((a, b) => a - b)).toEqual([...w.worst].sort((a, b) => a - b));
    const mx = avg(w.w1), my = avg(w.w2);
    let sxy = 0, sxx = 0; w.w1.forEach((x, i) => { sxy += (x - mx) * (w.w2[i] - my); sxx += (x - mx) ** 2; });
    expect(formulasAt(idx('nazwa'), states, env)[0].result.value).toBeCloseTo(sxy / sxx, 1);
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
    expect(found).toBeGreaterThan(5);
  }
});

it('suwak szumu na wszystkich położeniach: rachunek się zgadza, przy 0 nic nie wraca', () => {
  for (let noise = 0; noise <= 4; noise += 0.5) {
    const { states, env } = runSteps(lesson, DEFAULT, { szum: noise }, ANSWERS);
    const k = idx('szum'), text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expectArithmetic(text, `szum ${noise}`);
    for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `szum ${noise}, wzór`);
    if (noise === 0) { expect(formulasAt(k, states, env)[1].result.value).toBe(0); expect(text).toContain('nic nie wraca'); }
  }
});

it('typowa pomyłka „tyle samo co w tygodniu 1” nigdy nie jest „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('tydzien2')].predict as PredictTask, t1 = task('9.7-z1') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('tydzien2')], w = st.world, sel = worstIdx(w.w1, 10);
    const m1 = Math.round(avg(sel.map((i) => w.w1[i])) * 100) / 100;
    expect(p.reveal(m1, st, env).verdict).toBe('daleko');
    const tenv = makeEnv(seed, {}), ts = t1.demo!.init(tenv) as { w: { w1: number[] } }, top = Math.round(Math.max(...ts.w.w1) * 10) / 10;
    expect(t1.reveal(top, ts, tenv).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('9.7-z2') as NumericTask, z3 = task('9.7-z3') as NumericTask, z4 = task('9.7-z4') as ChoiceTask;
  expect(z2.answer).toBeCloseTo(24.8, 9);
  expect(gradeTask(z2, '24,8 ms').correct).toBe(true);
  for (const bad of ['23', '26', '21,2']) expect(gradeTask(z2, bad).correct).toBe(false);
  expect(z3.answer).toBeCloseTo(0.6923, 4);
  expect(gradeTask(z3, '0,69').correct).toBe(true);
  for (const bad of ['0,6', '1,5', '0,31']) expect(gradeTask(z3, bad).correct).toBe(false);
  expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['losowo']);
  const t1 = task('9.7-z1') as PredictTask, env = makeEnv(DEFAULT, {}), st = t1.demo!.init(env) as { w: { w1: number[] } };
  const top = Math.round(Math.max(...st.w.w1) * 10) / 10, e = 20 + 0.5 * (top - 20);
  expect(t1.reveal(Math.round(e * 10) / 10, st, env).verdict).toBe('trafione');
  expect(t1.reveal(e - 2, st, env).verdict).toBe('blisko');
  expect(t1.reveal(e + 1.5, st, env).verdict).toBe('blisko');
});

it('prawda świata zgadza się ze specyfikacją i symulacją', () => {
  expect(TRUTH.reliability).toBe(0.5);
  expect(TRUTH.expectedWorstWeek1).toBeCloseTo(24.16, 2);
  expect(TRUTH.expectedWorstWeek2).toBeCloseTo(22.08, 2);
  expect(TRUTH_REST).toBeCloseTo(0.416, 2);
  const sim = halfDesignSim();
  expect(Math.abs(sim.mean - HALF_SIM_OFFLINE.mean)).toBeLessThan(0.1);
  expect(Math.abs(sim.sd - HALF_SIM_OFFLINE.sd)).toBeLessThan(0.1);
});

it('twierdzenia losowe na wielu ziarnach: najgorsze spadają, najlepsze rosną, reszta rośnie', () => {
  let down = 0, up = 0, rest = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const w = runSteps(lesson, seed, {}, ANSWERS).states[1].world, sel = worstIdx(w.w1, 10), best = w.order.slice(0, 10), others = w.order.filter((i) => !sel.includes(i));
    const ch = (ix: number[]): number => avg(ix.map((i) => w.w2[i] - w.w1[i]));
    if (ch(sel) < 0) down++; if (ch(best) > 0) up++; if (ch(others) > ch(sel)) rest++;
  }
  expect(down).toBeGreaterThanOrEqual(7); expect(up).toBeGreaterThanOrEqual(7); expect(rest).toBeGreaterThanOrEqual(7);
});

it('przebieg domyślny: liczby bliskie prawdzie ze specyfikacji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), w = states[1].world, sel = worstIdx(w.w1, 10);
  const m1 = avg(sel.map((i) => w.w1[i])), m2 = avg(sel.map((i) => w.w2[i]));
  expect(m1).toBeGreaterThan(23.8); expect(m1).toBeLessThan(24.6);
  expect(m2).toBeGreaterThan(21.7); expect(m2).toBeLessThan(22.5);
  const h = states[idx('odpowiedz') + 1].half!;
  expect(h.diff).toBeLessThan(-0.5); expect(h.diff).toBeGreaterThan(-1.6);
  const t1 = task('9.7-z1') as PredictTask, st = t1.demo!.init(makeEnv(DEFAULT, {})) as { w: { w1: number[] } };
  expect(Math.max(...st.w.w1)).toBeGreaterThan(26.2);
  expect(richToPlain(resolveText(lesson.steps[idx('tydzien2')].what, states[idx('tydzien2') + 1], env))).toContain('Raport ogłosiłby „poprawę o');
});

it('podpisy w kadrze: kroki (3 ziarna, oba położenia prawdy), piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const prawda of [true, false]) {
    runSteps(lesson, seed, { prawda }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  }
  for (const szum of [0, 4]) runSteps(lesson, DEFAULT, { szum }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `szum ${szum}/${i}`)).toEqual([]));
  const sb = lesson.sandbox as Demo<unknown>;
  for (const sektory of [20, 200]) for (const widok of ['sektory', 'punkty']) for (const prawda of [true, false]) {
    const env = makeEnv(DEFAULT, { sektory, najgorsze: 30, rozrzut: 2, szum: 4, efekt: -3, prawda, polowa: true, widok });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${sektory}/${widok}`)).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo as Demo<unknown>;
    const variants = trap.id === 'wyrownanie' ? [1, 5, 10].map((tydzien) => ({ tydzien })) : [{ tydzien2: false, prawda: false, reszta: false }, { tydzien2: true, prawda: true, reszta: true }];
    for (const p of variants) { const env = makeEnv(DEFAULT, p); expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}`)).toEqual([]); }
  }
  for (const seed of [DEFAULT, 2, 12345]) {
    const d = (task('9.7-z1') as PredictTask).demo!, env = makeEnv(seed, {});
    expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, `z1/${seed}`)).toEqual([]);
  }
});

describe('piaskownica', () => {
  it('ustawienia domyślne dają te same dane co kroki; akcja liczy tydzień po tygodniu', () => {
    const sb = lesson.sandbox as Demo<{ w: { w1: number[] }; hist: number[] | null }>;
    const env = makeEnv(DEFAULT, Object.fromEntries(sb.params.map((p) => [p.id, p.default])));
    const st = sb.init(env);
    expect(st.w.w1).toEqual(runSteps(lesson, DEFAULT, {}, ANSWERS).states[1].world.w1);
    const gen = sb.actions![0].run(st, env);
    let r = gen.next(), n = 0;
    while (!r.done) { n++; r = gen.next(); }
    expect(n).toBeGreaterThan(0);
    expect(r.value.hist!.length).toBe(SAND_WEEKS);
    expect(Math.abs(avg(r.value.hist!) - TRUTH.expectedWorstChange)).toBeLessThan(0.1);
    expect(labelProblems(sb.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'histogram')).toEqual([]);
  });
  it('domyślna piaskownica i pułapka 1 pokazują te same liczby co kroki (te same zaokrąglenia, 3 ziarna)', () => {
    const sb = lesson.sandbox as Demo<unknown>, t1 = lesson.traps[0].demo as Demo<unknown>;
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const worst = formulasAt(idx('tydzien2'), states, env)[0], best = formulasAt(idx('najlepsze'), states, env)[0];
      const termText = (f: LiveFormula, label: string): string => (f.expr.find((t) => typeof t !== 'string' && t.label === label) as { text: string }).text;
      const se = makeEnv(seed, Object.fromEntries(sb.params.map((p) => [p.id, p.default]))), r = sb.readouts!(sb.init(se), se);
      const read = (label: string): string => r.find((x) => x.label.startsWith(label))!.text;
      expect(read('wybrane (')).toBe(`${termText(worst, 'tydzień 1')} ms`);
      expect(read('wybrane: tydzień 2')).toBe(`${termText(worst, 'tydzień 2')} ms`);
      expect(read('zmiana wybranych')).toBe(`${worst.result.text} ms`);
      const te = makeEnv(seed, { tydzien2: true, prawda: false }), tr = t1.readouts!(t1.init(te), te);
      expect(tr.find((x) => x.label === 'zmiana')!.text).toBe(`${best.result.text} ms`);
    }
    const se = makeEnv(DEFAULT, Object.fromEntries(sb.params.map((p) => [p.id, p.default])));
    expect(sb.readouts!(sb.init(se), se).map((x) => x.label)).toContain('oczekiwana zmiana (prawda świata, bez losowania)');
  });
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
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
