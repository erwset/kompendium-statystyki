import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import { simulatePercentileMargin } from '../../src/stats/sampling';
import lesson, { PREDICT_CHECK, PREDICT_RATE, PREDICT_SHARE, shareVerdict, type State } from '../../src/lessons/13.S2/lesson';
import { DENS99, PROPOSAL, compositionCheck, countCheck, deffOf, designAt, expectedWeek, marginOf, needOf } from '../../src/lessons/13.S2/model';
import { dayVerdict } from '../../src/lessons/13.S2/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RATE]: 'tunel', [PREDICT_SHARE]: 16.8, [PREDICT_CHECK]: 'sklad' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): NumericTask => (task('13.S2-z1') as CaseStudyTask).stages.find((t) => t.id === id) as NumericTask;
const Z = 1.959963984540054;

describe('kotwice bez losowania (scipy, specyfikacja)', () => {
  it('dokładności przy 5% i potrzebne częstości', () => {
    // bez poprawki — liczby ze specyfikacji; z poprawką × √0,95
    expect(100 * Z * Math.sqrt((0.15 * 0.85) / 3500)).toBeCloseTo(1.183, 3);
    expect(marginOf('tydz', PROPOSAL)).toBeCloseTo(1.183 * Math.sqrt(0.95), 2);
    expect(marginOf('dzien', PROPOSAL)).toBeCloseTo(3.1298 * Math.sqrt(0.95), 3);
    expect(marginOf('p99', PROPOSAL)).toBeCloseTo(0.79157 * Math.sqrt(0.95), 3);
    expect(marginOf('tunel', PROPOSAL)).toBeCloseTo(32.96 * Math.sqrt(0.95), 1);
    expect(DENS99).toBeCloseTo(0.0041643, 6);
    expect(needOf('dzien', PROPOSAL).rate).toBeCloseTo(0.17877, 4);
    expect(needOf('dzien', PROPOSAL).n0).toBeCloseTo(2176.83, 1);
    expect(needOf('p99', PROPOSAL).rate).toBeCloseTo(0.11136, 4);
    expect(needOf('tunel', PROPOSAL).rate).toBeCloseTo(0.35203, 4);
    expect(deffOf(designAt(3, 0.05))).toBeCloseTo(1.25, 12);
    expect(marginOf('tydz', designAt(3, 0.05))).toBeCloseTo(1.3226 * Math.sqrt(0.95), 3);
  });
  it('pasek i „potrzeba” są wzajemnie odwrotne (przy potrzebnej częstości dokładność = wymóg)', () => {
    for (const players of [false, true]) for (const id of ['tydz', 'dzien', 'p99', 'tunel'] as const) {
      const d = { ...PROPOSAL, players }, rate = needOf(id, d).rate;
      expect(marginOf(id, { ...d, rate }), `${id} ${players}`).toBeCloseTo({ tydz: 1.5, dzien: 1.5, p99: 0.5, tunel: 10 }[id], 9);
    }
  });
  it('kontrola: 940 z 1 000 i skład 140 z 940 (wartości oczekiwane)', () => {
    const w = expectedWeek(0.05, 0.3);
    expect(w.n).toBeCloseTo(940, 9);
    const c = countCheck([w], 0.05), s = compositionCheck([w]);
    expect(c.statistic).toBeCloseTo(3.7895, 4); expect(c.p).toBeCloseTo(0.05158, 4); expect(c.alarm).toBe(false);
    expect(s.statistic).toBeCloseTo(15.3191, 4); expect(s.p).toBeCloseTo(9.079e-5, 7); expect(s.alarm).toBe(true);
    const c4 = countCheck([w, w, w, w], 0.05);
    expect(c4.statistic).toBeCloseTo(15.1579, 4); expect(c4.p).toBeCloseTo(9.888e-5, 7);
  });
  it('p99: symulacja potwierdza ±0,79 s przy 3 500 sesjach do ±10%', () => {
    const m = 0.79157, rng = makeEnv(7, {}).rng(1);
    const share = (k: number): number => simulatePercentileMargin(0.99, k * m * DENS99, 3500, 4000, rng).share;
    expect(share(0.9)).toBeLessThan(0.95);
    expect(share(1.1)).toBeGreaterThan(0.95);
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, suwak 5% i 17%)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, { czestosc: seed % 2 ? 5 : 17 }, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(4);
  }
});

it('teksty kroków: liczby z tablicy, warianty z suwaka', () => {
  const at = (rate: number, id: string): string => {
    const { states, env } = runSteps(lesson, DEFAULT, { czestosc: rate }, ANSWERS);
    return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  };
  const t5 = at(5, 'dokladnosc');
  expect(t5).toContain('±1,15 punktu procentowego: wystarcza');
  expect(t5).toContain('±3,05 punktu procentowego: nie wystarcza');
  expect(t5).toContain('±0,77 s: nie wystarcza');
  expect(at(20, 'dokladnosc')).toContain('±1,40 punktu procentowego: wystarcza');
  expect(at(5, 'poziom')).toContain('±1,29 punktu procentowego zamiast ±1,15 punktu procentowego');
  expect(at(5, 'wagi')).toContain('700 / 4 165 = 16,8%');
  expect(at(5, 'kontrola')).toContain('chi-kwadrat 3,79, p = 0,052');
  expect(at(5, 'wymagania')).toContain('wymóg ±1,5 punktu procentowego. Dziennie');
  expect(t5).toContain('jest ok. 0,4% ładowań');
});

it('poprawki recenzji: nawiasy we wzorach, dane w treści zadania 3, rachunek z pokazanych liczb', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const squash = (t: string): string => t.replace(/[\s  ]+/g, '');
  const fs = formulasAt(idx('dokladnosc'), states, env).map((f) => squash(formulaText(f)));
  expect(fs[0]).toContain('0,15×(1−0,15)/3500');
  expect(fs[2]).toContain('0,99×(1−0,99)/3500');
  expect(fs[3]).toContain('√((1−0,01)/35)');
  expect(formulasAt(idx('dokladnosc'), states, env)[3].expr.some((t) => typeof t !== 'string' && t.label === 'udział Tunelu')).toBe(true);
  const z3 = task('13.S2-z3') as PredictTask;
  expect(z3.prompt).toContain('Przy 5% sesji (500) dokładność to ±3,05 punktu procentowego');
  expect(z3.prompt).not.toMatch(/tablica|na scenie/i);
  const e2 = stage('13.S2-z1-e2');
  expect(squash(e2.hints[2])).toContain('3012/(1+3012/17500)=2570;2570/17500=14,7%');
  expect(squash(e2.solution.join(' '))).toContain('=2570');
  const p = lesson.steps[idx('dokladnosc')].predict as PredictTask;
  expect(p.reveal('p99', states[idx('dokladnosc')], env).comment).not.toContain('70 000');
});

it('przebieg domyślny: w tygodniu 1 liczebność milczy, skład alarmuje (jak w wartościach oczekiwanych)', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const w1 = states[idx('kontrola') + 1].weeks.slice(0, 1);
  expect(countCheck(w1, 0.05).alarm).toBe(false);
  expect(compositionCheck(w1).alarm).toBe(true);
});

it('typowe pomyłki w predykcjach liczbowych zawsze „daleko”', () => {
  expect(shareVerdict(1)).toBe('daleko');
  expect(shareVerdict(1.5)).toBe('daleko');
  expect(shareVerdict(16.8)).toBe('trafione');
  expect(shareVerdict(14)).toBe('blisko');
  expect(dayVerdict(10)).toBe('daleko');
  expect(dayVerdict(30)).toBe('daleko');
  expect(dayVerdict(17.9)).toBe('trafione');
  expect(dayVerdict(21.8)).toBe('blisko');
  const p = lesson.steps[idx('dokladnosc')].predict as PredictTask, env = makeEnv(DEFAULT, {});
  expect(p.reveal('p99', null, env).verdict).toBe('daleko');
  expect(p.reveal('tunel', null, env).verdict).toBe('trafione');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const e1 = stage('13.S2-z1-e1'), e2 = stage('13.S2-z1-e2'), e3 = stage('13.S2-z1-e3');
  expect(e1.answer).toBeCloseTo(0.92762 * Math.sqrt(0.95), 4);
  for (const v of ['0,90', '0,93', '0,9']) expect(gradeTask(e1, v).correct, v).toBe(true);
  expect(gradeTask(e1, '0,46').correct).toBe(false);
  expect(e2.answer).toBeCloseTo(14.683, 2);
  expect(gradeTask(e2, '14,7').correct).toBe(true);
  expect(gradeTask(e2, '17,2').correct).toBe(false);
  expect(e3.answer).toBeCloseTo(9.42297, 4);
  expect(gradeTask(e3, '9,42').correct).toBe(true);
  expect(gradeTask(e3, '8,01').correct).toBe(false);
  const z2 = task('13.S2-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.69990, 4);
  expect(gradeTask(z2, '0,70').correct).toBe(true);
  expect(gradeTask(z2, '12,4').correct).toBe(false);
  const e4 = (task('13.S2-z1') as CaseStudyTask).stages[3] as ChoiceTask;
  expect(e4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['serwer']);
});

it('akcja „52 tygodnie”: bez usterki alarmy rzadkie, z usterką skład alarmuje wcześnie', () => {
  const sb = lesson.sandbox as Demo<any>;
  const run = (seed: number, usterka: number): any => {
    const params = Object.fromEntries(sb.params.map((p) => [p.id, p.default]));
    const env = makeEnv(seed, { ...params, usterka });
    const gen = sb.actions![0].run(sb.init(env), env);
    let r = gen.next(); while (!r.done) r = gen.next();
    return r.value.run;
  };
  let alarms = 0, early = 0;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const ok = run(seed, 0); alarms += ok.alarmsCount + ok.alarmsComp;
    const bad = run(seed, 30); if (bad.firstComp >= 1 && bad.firstComp <= 2) early++;
  }
  expect(alarms).toBeLessThanOrEqual(16);      // oczekiwane ok. 8 × 2 × 52 × 0,01 ≈ 8,3 — bardzo rzadko więcej niż 16
  expect(early).toBeGreaterThanOrEqual(6);
});

it('podpisy w kadrze: kroki (3 ziarna, skraje suwaka), piaskownica, pułapki, zadania', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const czestosc of [1, 5, 50]) runSteps(lesson, seed, { czestosc }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${czestosc}/${i}`)).toEqual([]));
  const sb = lesson.sandbox as Demo<any>, base = Object.fromEntries(sb.params.map((p) => [p.id, p.default]));
  for (const over of <Params[]>[{}, { czestosc: 1, tygodnie: 1, usterka: 60, poziom: 'sesja', lekkie: false, tunel: false }, { czestosc: 50, tygodnie: 8, korelacja: 0.5, 'wym-tunel': 5, wagi: false }]) {
    const env = makeEnv(DEFAULT, { ...base, ...over });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const d = trap.demo as Demo<any>;
    const settings = trap.id === 'bez-wag' ? [{ wagi: false }, { wagi: true }] : trap.id === 'liczebnosc' ? [{ usterka: 0 }, { usterka: 30 }, { usterka: 60 }] : [{}];
    for (const p of settings) { const env = makeEnv(DEFAULT, p); expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(p)}`)).toEqual([]); }
  }
  const z3 = task('13.S2-z3') as PredictTask, env = makeEnv(DEFAULT, {});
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
  const add = (t: Task): void => {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
    if (t.kind === 'studium') { texts.push(t.intro); t.stages.forEach(add); }
  };
  lesson.tasks.forEach(add);
  for (const s of lesson.steps) if (s.predict) add(s.predict);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
