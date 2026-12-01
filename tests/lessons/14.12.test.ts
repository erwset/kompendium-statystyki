import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PARAM_IDEAL, PARAM_PREV, PARAM_RANDOM, PREDICT_PAIRS, PREDICT_SHAPE, PREV_VALUES, pairsVerdict, type State } from '../../src/lessons/14.12/lesson';
import {
  AP_HIGH, AP_LOW, AUC20, CROSS_FPR, D_POP, FPR_POP, MODEL_A, MODEL_B, ROC20, T3_AUC_MIN, T4_AUC, bellsAuc, dataAveragePrecision, fprAtRecall, tprAtFpr,
} from '../../src/lessons/14.12/model';
import { z4Verdict } from '../../src/lessons/14.12/tasks';
import { TRAP_NUMBERS } from '../../src/lessons/14.12/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SHAPE]: 'przekatna', [PREDICT_PAIRS]: 0.87 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

// dane 20 graczy wpisane niezależnie od model.ts
const S = [0.92, 0.85, 0.78, 0.71, 0.64, 0.58, 0.52, 0.47, 0.41, 0.36, 0.33, 0.28, 0.24, 0.21, 0.17, 0.14, 0.11, 0.08, 0.06, 0.03];
const LEFT = new Set([0.92, 0.85, 0.71, 0.64, 0.47, 0.28]);
function pairAuc(scores: number[]): number {
  let won = 0, all = 0;
  scores.forEach((a, i) => { if (!LEFT.has(S[i])) return; scores.forEach((b, j) => { if (LEFT.has(S[j])) return; all++; won += a > b ? 1 : a === b ? 0.5 : 0; }); });
  return won / all;
}

describe('liczby lekcji (Python: numpy/scipy)', () => {
  it('AUC dwudziestki = 73 / 84, pary i pole to samo', () => {
    expect(pairAuc(S)).toBeCloseTo(73 / 84, 12);
    expect(AUC20).toBeCloseTo(73 / 84, 12);
    let area = 0;
    for (let k = 1; k < ROC20.fpr.length; k++) area += (ROC20.fpr[k] - ROC20.fpr[k - 1]) * (ROC20.tpr[k] + ROC20.tpr[k - 1]) / 2;
    expect(area).toBeCloseTo(73 / 84, 12);
    expect(T4_AUC).toBeCloseTo(76 / 84, 12);
    expect(pairAuc(S.map((v) => (v === 0.28 ? 0.45 : v)))).toBeCloseTo(76 / 84, 12);
  });
  it('populacja: przesunięcie, fałszywe alarmy, średnia precyzja, zadanie 3', () => {
    expect(D_POP).toBeCloseTo(1.81239, 4);
    expect(fprAtRecall({ mu: D_POP, sd: 1 }, 0.5)).toBeCloseTo(0.034963, 5);
    expect(FPR_POP).toBe(0.035);
    expect(AP_HIGH).toBeCloseTo(0.8123, 3);
    expect(AP_LOW).toBeCloseTo(0.2021, 3);
    expect(T3_AUC_MIN).toBeCloseTo(0.96554, 4);
    expect(dataAveragePrecision(ROC20, 6 / 20)).toBeCloseTo(0.779, 3); // ściąga: 0.779
  });
  it('pułapka 2: A ma wyższe AUC, B wyżej po lewej i z wyższą precyzją', () => {
    expect(bellsAuc(MODEL_A)).toBeCloseTo(0.86, 6);
    expect(bellsAuc(MODEL_B)).toBeCloseTo(0.84, 6);
    expect(CROSS_FPR).toBeCloseTo(0.1591, 3);
    for (const f of [0.005, 0.02, 0.05, 0.1, 0.15]) expect(tprAtFpr(MODEL_B, f)).toBeGreaterThan(tprAtFpr(MODEL_A, f));
    for (const f of [0.2, 0.4, 0.7]) expect(tprAtFpr(MODEL_A, f)).toBeGreaterThan(tprAtFpr(MODEL_B, f));
    expect(TRAP_NUMBERS.precA).toBeCloseTo(0.131, 3);
    expect(TRAP_NUMBERS.precB).toBeCloseTo(0.38, 2);
  });
});

it('przeliczenie inną drogą: wzory kroków', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const [rec, fpr] = formulasAt(idx('punkt'), states, env);
  expect(rec.result.value).toBeCloseTo(4 / 6, 12);
  expect(fpr.result.value).toBeCloseTo(3 / 14, 12);
  expect(formulasAt(idx('pole'), states, env)[0].result.value).toBeCloseTo(pairAuc(S), 12);
  expect(formulasAt(idx('pary'), states, env)[0].result.value).toBeCloseTo(pairAuc(S), 12);
  const prec = formulasAt(idx('rzadkie'), states, env)[3];
  expect(prec.result.value).toBeCloseTo(500 / (500 + 99000 * 0.035), 12);
  const ans = formulasAt(idx('odpowiedz'), states, env);
  expect(ans[1].result.text).toBe('6,9');
});

it('suwak odsetka w kroku 6: precyzja przy 30% i każdej wartości', () => {
  for (const p of PREV_VALUES) {
    const { states, env } = runSteps(lesson, DEFAULT, { [PARAM_PREV]: p }, ANSWERS);
    const f = formulasAt(idx('rzadkie'), states, env);
    const leavers = Math.round(100000 * p), tp = Math.round(leavers * 0.5), fp = Math.round((100000 - leavers) * 0.035);
    expect(f[3].result.value).toBeCloseTo(tp / (tp + fp), 12);
    for (const x of f) expect(expectArithmetic(formulaText(x), `odsetek ${p}`)).toBeGreaterThanOrEqual(0);
  }
  const hi = runSteps(lesson, DEFAULT, { [PARAM_PREV]: 0.3 }, ANSWERS);
  expect(formulasAt(idx('rzadkie'), hi.states, hi.env)[3].result.text).toBe('0,860');
});

it('pokazane składniki dają pokazany wynik (ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [1, 2, 3]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
  const texts: string[] = [];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'liczbowe') texts.push(...t.solution, t.answerText);
  }
  let n = 0;
  for (const t of texts) n += expectArithmetic(richToPlain(t), 'zadania');
  expect(n).toBeGreaterThan(5);
});

it('typowe pomyłki nigdy nie są „blisko”', () => {
  expect(pairsVerdict(4 / 6)).toBe('daleko');
  expect(pairsVerdict(0.67)).toBe('daleko');
  expect(pairsVerdict(0.87)).toBe('trafione');
  expect(z4Verdict(0.869)).toBe('daleko');
  expect(z4Verdict(0.87)).toBe('daleko');
  expect(z4Verdict(0.905)).toBe('trafione');
  const p = lesson.steps[idx('przekatna')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p.reveal('pozioma', states[idx('przekatna') + 1], env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('14.12-z1') as ChoiceTask;
  expect(z1.options.find((o) => o.correct)!.text).toBe('około 7');
  expect(z1.options.map((o) => o.text)).toEqual(['około 0,1', 'około 1', 'około 7', 'około 70']);
  const z2 = task('14.12-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(5 / 6, 12);
  expect(gradeTask(z2, '0,833').correct).toBe(true);
  expect(gradeTask(z2, '5/6').correct).toBe(true);
  for (const w of ['0,5', '0,667', '0,6']) expect(gradeTask(z2, w).correct).toBe(false);
  const z4 = task('14.12-z4') as PredictTask;
  expect(z4.reveal(0.905, {}, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
});

it('manipulacja: precyzja > 0,5 dokładnie od AUC 0,97', () => {
  const z3 = task('14.12-z3') as ManipulationTask;
  for (let k = 50; k <= 99; k++) {
    const auc = k / 100, env = makeEnv(DEFAULT, { auc });
    expect(z3.check(z3.demo.init(env), env).ok, `AUC ${auc}`).toBe(k >= 97);
  }
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', () => {
  for (const params of <Params[]>[{}, { [PARAM_RANDOM]: true, [PARAM_IDEAL]: true }, { [PARAM_PREV]: 0.3 }]) {
    for (const seed of [DEFAULT, 2]) runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  }
  const sb = lesson.sandbox;
  for (const dane of ['20', 'pop', 'swiat']) for (const prog of [0, 0.5, 1]) for (const odsetek of [0.001, 0.5]) for (const auc of [0.5, 0.99]) {
    const env = makeEnv(DEFAULT, { dane, prog, odsetek, auc });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${dane}/${prog}/${odsetek}/${auc}`)).toEqual([]);
  }
  const demoViews = (d: Demo<unknown>, area: { W: number; H: number }, variants: Array<Record<string, unknown>>, where: string): void => {
    for (const v of variants) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(d.params.map((p) => [p.id, p.default])), ...v } as never);
      expect(labelProblems(d.view(d.init(env), env), area.W, area.H, where)).toEqual([]);
    }
  };
  lesson.traps.forEach((t) => t.demo && demoViews(t.demo, AREA.pulapki, [{ rzadko: false, zoom: false }, { rzadko: true, zoom: true }], t.id));
  lesson.tasks.forEach((t) => {
    if (t.kind === 'manipulacja') demoViews(t.demo, AREA.zadania, [{ auc: 0.5 }, { auc: 0.99 }], t.id);
    if ((t.kind === 'liczbowe' || t.kind === 'predykcja') && t.demo) demoViews(t.demo, AREA.zadania, [{}], t.id);
  });
});

it('piaskownica: świat ma AUC ok. 0,7, dwudziestka 0,869; brak NaN w odczytach', () => {
  const sb = lesson.sandbox;
  const w = sb.init(makeEnv(DEFAULT, { dane: 'swiat', prog: 0.5, odsetek: 0.01, auc: 0.9 })) as { auc: number };
  expect(w.auc).toBeGreaterThan(0.62);
  expect(w.auc).toBeLessThan(0.8);
  const t = sb.init(makeEnv(DEFAULT, { dane: '20', prog: 0.5, odsetek: 0.01, auc: 0.9 })) as { auc: number };
  expect(t.auc).toBeCloseTo(73 / 84, 12);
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
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
