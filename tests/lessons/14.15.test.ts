import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_IMP, PREDICT_SPLIT, type State } from '../../src/lessons/14.15/lesson';
import {
  DEPTH_MAX, FEATURES, FOREST_MTRY, FOREST_TREES, STEP_IDX, activeIdx, bestDepths, drawWorld, fitTree, importanceAt, probsAtDepth, splitOf, tree12,
} from '../../src/lessons/14.15/model';
import { sandboxState } from '../../src/lessons/14.15/sandbox';
import { depthDemo, importanceDemo } from '../../src/lessons/14.15/traps';
import { decisionTree, treeImportance, treePredictClass } from '../../src/stats/predict';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SPLIT]: 'sesja', [PREDICT_IMP]: 'duzo' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): NumericTask => (task('14.15-z1') as { stages: Task[] }).stages.find((t) => t.id === id) as NumericTask;
const text = (k: number, st: State[], env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(lesson.steps[k].what, st[k + 1], env));
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

// ───────────── 12 graczy: liczby z Pythona, liczone pętlą z surowych danych ─────────────

const S = [8, 12, 15, 18, 25, 28, 32, 35, 40, 44, 50, 22], W = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0], A = [2, 5, 1, 9, 12, 3, 20, 15, 6, 25, 8, 4], Y = [1, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0];
const gini = (k: number, n: number): number => (n === 0 ? 0 : 1 - (k / n) ** 2 - (1 - k / n) ** 2);
function drop(rows: number[], yes: (i: number) => boolean): number {
  const t = rows.filter(yes), f = rows.filter((i) => !yes(i)), k = (xs: number[]): number => xs.reduce((a, i) => a + Y[i], 0);
  return gini(k(rows), rows.length) - (t.length * gini(k(t), t.length) + f.length * gini(k(f), f.length)) / rows.length;
}
const ALL = S.map((_, i) => i), BRANCH = ALL.filter((i) => S[i] > 16.5), LEAF = BRANCH.filter((i) => W[i] === 1);

it('12 graczy: nieczystość, spadki i drzewo z biblioteki zgodne ze specyfikacją (Python)', () => {
  expect(gini(5, 12)).toBeCloseTo(0.486111, 5);
  expect(drop(ALL, (i) => S[i] < 16.5)).toBeCloseTo(0.226852, 5);
  expect(drop(ALL, (i) => W[i] === 1)).toBeCloseTo(0.209921, 5);
  expect(drop(ALL, (i) => S[i] < 33.5)).toBeCloseTo(0.173611, 5);
  expect(drop(ALL, (i) => A[i] < 2.5)).toBeCloseTo(0.136111, 5);
  expect(gini(2, 9)).toBeCloseTo(0.345679, 5);
  expect(drop(BRANCH, (i) => W[i] === 1)).toBeCloseTo(0.197531, 5);
  expect(drop(LEAF, (i) => A[i] < 9)).toBeCloseTo(0.444444, 5);
  const t = tree12();
  expect(t.splits.map((s) => [s.feature, s.threshold])).toEqual([[1, 16.5], [2, 0.5], [0, 9]]); // sesja, słaby sprzęt, Arena (kolumny: Arena, sesja, słaby)
  expect(t.leaves).toBe(4);
  expect(treePredictClass(t, [A, S, W]).filter((p, i) => p !== Y[i])).toHaveLength(0);
  const imp = treeImportance(t);
  // dokładnie 46,7% / 30,5% / 22,9%; lekcja liczy udziały z pokazanych liczb (2,72 / 1,78 / 1,33 z 5,83), stąd 31% — patrz test niżej
  expect([imp[1], imp[2], imp[0]].map((v) => Math.round(v * 100))).toEqual([47, 30, 23]);
});

it('kroki 1–4: wzory i teksty z poprawnymi rachunkami', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f1 = formulasAt(idx('gini'), states, env)[0];
  expect(f1.result.value).toBeCloseTo(0.486111, 5);
  expect(formulaText(f1)).toBe('1 − 0,174 − 0,340 = 0,486');
  expect(text(idx('gini'), states, env)).toContain('1 − 0,174 − 0,340 = 0,486');
  expect(text(idx('kandydaci'), states, env)).toContain('0,486 − 0,259 = 0,227');
  expect(text(idx('kandydaci'), states, env)).toContain('0,486 − 0,276 = 0,210');
  expect(text(idx('galaz'), states, env)).toContain('0,346 − 0,148 = 0,198');
  expect(text(idx('galaz'), states, env)).toContain('2 z 3 odchodzi');
  expect(text(idx('pelne'), states, env)).toContain('0,444 − 0,000 = 0,444');
  expect(text(idx('pelne'), states, env)).toContain('0 pomyłek');
});

// ───────────── przebieg domyślny i twierdzenia losowe ─────────────

function aucPairs(y: ArrayLike<number>, p: ArrayLike<number>): number {
  let good = 0, pairs = 0;
  for (let i = 0; i < y.length; i++) for (let j = 0; j < y.length; j++) if (y[i] === 1 && y[j] === 0) { pairs++; good += p[i] > p[j] ? 1 : p[i] === p[j] ? 0.5 : 0; }
  return good / pairs;
}

it('krzywa AUC z jednego drzewa = drzewa budowane osobno dla każdej głębokości; liście i ważność też', () => {
  const env = makeEnv(DEFAULT, {}), w = drawWorld(env), { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), c = states[idx('przeuczenie') + 1].curve!;
  const cols = STEP_IDX.map((j) => w.train[j]), colsTe = STEP_IDX.map((j) => w.test[j]);
  expect(w.yTrain).toHaveLength(1400);
  expect(w.yTest).toHaveLength(600);
  for (const d of [1, 3, 4, 8, 12]) {
    const t = decisionTree(cols, w.yTrain, { maxDepth: d });
    expect(c.leaves[d - 1], `liście, głębokość ${d}`).toBe(t.leaves);
    expect(c.test[d - 1], `AUC testowe, głębokość ${d}`).toBeCloseTo(aucPairs(w.yTest, probsAtDepth(t, colsTe, Infinity)), 9);
    expect(c.train[d - 1], `AUC uczące, głębokość ${d}`).toBeCloseTo(aucPairs(w.yTrain, probsAtDepth(t, cols, Infinity)), 9);
  }
  const full = decisionTree(cols, w.yTrain, {});
  const a = importanceAt(fitTree(w, STEP_IDX, 1), Infinity), b = treeImportance(full);
  a.forEach((v, j) => expect(v).toBeCloseTo(b[j], 12));
});

it('przebieg domyślny (ziarno 9): szczyt na testowych przy 3–5, spadek potem, las blisko szczytu, numer gracza ≈ 0 permutacyjnie', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), s5 = states[idx('przeuczenie') + 1], c = s5.curve!, f = states[idx('las') + 1].forest!, s7 = states[idx('waznosc') + 1];
  const best = bestDepths(c.test)[0], peak = Math.max(...c.test);
  expect(best).toBeGreaterThanOrEqual(3);
  expect(best).toBeLessThanOrEqual(5);
  expect(peak - c.test[DEPTH_MAX - 1]).toBeGreaterThan(0.08);
  expect(c.train[DEPTH_MAX - 1]).toBeGreaterThan(0.9);
  expect(f.aucTest).toBeGreaterThan(peak - 0.02);
  expect(f.aucTest).toBeGreaterThan(c.test[DEPTH_MAX - 1] + 0.1);
  expect([f.trees, f.mtry]).toEqual([FOREST_TREES, FOREST_MTRY]);
  const iN = FEATURES.indexOf('numer gracza'), iS = FEATURES.indexOf('sesja');
  expect(s7.gini![iN]).toBeGreaterThan(0.1);
  expect(Math.abs(s7.perm![iN])).toBeLessThan(0.02);
  expect(s7.perm![iS]).toBeGreaterThan(0.03);
  expect(s7.gini!.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  expect(s5.depth).toBe(3);
  expect(text(idx('las'), states, env)).toContain(`${FOREST_TREES} drzew`);
});

it('twierdzenia losowe na ziarnach 1–10', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let peakOk = 0, forestOk = 0, copyOk = 0, permOk = 0;
  for (const seed of SEEDS) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS), c = states[idx('przeuczenie') + 1].curve!, f = states[idx('las') + 1].forest!, s7 = states[idx('waznosc') + 1];
    const best = bestDepths(c.test)[0], peak = Math.max(...c.test);
    for (let d = 1; d < DEPTH_MAX; d++) expect(c.train[d], `uczące nie maleją, ziarno ${seed}, głębokość ${d + 1}`).toBeGreaterThanOrEqual(c.train[d - 1] - 1e-12);
    if (best >= 2 && best <= 6 && peak - c.test[DEPTH_MAX - 1] > 0.05) peakOk++;
    if (f.aucTest >= c.test[DEPTH_MAX - 1] && f.aucTest > peak - 0.05) forestOk++;
    expect(s7.gini![5], `numer gracza ma ważność z nieczystości, ziarno ${seed}`).toBeGreaterThan(0.08);
    if (Math.abs(s7.perm![5]) < 0.03) permOk++;
    const env = makeEnv(seed, {}), w = drawWorld(env), plain = importanceAt(fitTree(w, activeIdx(false, false), 1), Infinity), withCopy = importanceAt(fitTree(w, activeIdx(false, true), 1), Infinity);
    if (withCopy[0] < plain[0]) copyOk++;
  }
  expect(peakOk, 'szczyt testowych przy głębokości 2–6 i spadek').toBeGreaterThanOrEqual(8);
  expect(forestOk, 'las nie gorszy niż głębokie drzewo i blisko szczytu').toBeGreaterThanOrEqual(8);
  expect(permOk, 'permutacyjna ważność numeru gracza ≈ 0').toBeGreaterThanOrEqual(8);
  expect(copyOk, 'kopia sesji zabiera ważność sesji').toBeGreaterThanOrEqual(8);
});

it('wzory i działania w tekstach (ziarna 1–10)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(6);
    const forest = formulasAt(idx('las'), states, env)[0];
    expect(forest.result.value).toBeCloseTo((forest.expr[0] as { value: number }).value / FOREST_TREES, 9);
  }
});

it('ważność w drzewie z 12 graczy: wzory z pokazanych liczb, predykcja i jej ocena', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), k = idx('waznosc');
  const fs = formulasAt(k, states, env).map(formulaText);
  expect(fs).toEqual(['12 × 0,227 / 5,83 = 47%', '9 × 0,198 / 5,83 = 31%', '3 × 0,444 / 5,83 = 23%']);
  const p = lesson.steps[k].predict as PredictTask;
  const good = p.reveal('duzo', states[k + 1], env), bad1 = p.reveal('zero', states[k + 1], env), bad2 = p.reveal('piec', states[k + 1], env);
  expect([good.verdict, bad1.verdict, bad2.verdict]).toEqual(['trafione', 'daleko', 'daleko']);
  expect(good.truthText).toContain('23%');
  expect(good.truthText).toContain('3 × 0,444 = 1,33 z 5,83');
  const q = lesson.steps[idx('kandydaci')].predict as PredictTask;
  expect((['sesja', 'slaby', 'arena'] as const).map((a) => q.reveal(a, states[idx('kandydaci') + 1], env).verdict)).toEqual(['trafione', 'daleko', 'daleko']);
});

it('klucze odpowiedzi, zaokrąglone wpisy przyjęte, pomyłki rozpoznane', () => {
  expect((stage('14.15-z1a')).answer).toBeCloseTo(0.4861, 3);
  expect(gradeTask(stage('14.15-z1a'), '0,486').correct).toBe(true);
  expect(gradeTask(stage('14.15-z1a'), '0,49').correct).toBe(true);
  expect(gradeTask(stage('14.15-z1a'), '0,417').correct).toBe(false);
  expect(richToPlain(String(gradeTask(stage('14.15-z1a'), '0,417').details.join(' ')))).toContain('udział odchodzących');
  expect(gradeTask(stage('14.15-z1b'), '0,21').correct).toBe(true);
  expect(gradeTask(stage('14.15-z1b'), '0,276').correct).toBe(false);
  expect(richToPlain(gradeTask(stage('14.15-z1b'), '0,204').details.join(' '))).toContain('ważyć');
  expect(gradeTask(stage('14.15-z1d'), '0,198').correct).toBe(true);
  expect(gradeTask(stage('14.15-z1d'), '0,148').correct).toBe(false);
  const z2 = task('14.15-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.48, 9);
  expect(gradeTask(z2, '0,48').correct).toBe(true);
  expect(gradeTask(z2, '0,24').correct).toBe(false);
  expect(gradeTask(z2, '0,4').correct).toBe(false);
  // pomyłki nie zachodzą na odpowiedzi
  for (const t of [stage('14.15-z1a'), stage('14.15-z1b'), stage('14.15-z1d'), z2]) for (const m of t.mistakes ?? []) expect(Math.abs(m.value - t.answer) > t.tolerance + (m.tolerance ?? t.tolerance)).toBe(true);
});

it('zadanie 3: warunek z danych, ± 1 od szczytu', () => {
  const z3 = task('14.15-z3') as ManipulationTask, env = (maxDepth: number) => makeEnv(DEFAULT, { maxDepth }), state = (d: number) => z3.demo.init(env(d));
  const best = bestDepths(state(12).curve.test);
  expect(z3.check(state(best[0]), env(best[0])).ok).toBe(true);
  expect(z3.check(state(best[0] + 1), env(best[0] + 1)).ok).toBe(true);
  expect(z3.check(state(best[0] + 3), env(best[0] + 3)).ok).toBe(false);
  expect(z3.check(state(15), env(15)).ok).toBe(false);
});

// ───────────── piaskownica, pułapki, sceny ─────────────

it('piaskownica: podział graczy, wartości domyślne = krok, las z przycisku = las z kroku', { timeout: LESSON_TEST_TIMEOUT }, () => {
  expect(splitOf(12)).toEqual({ nTrain: 12, nTest: 600 });
  expect(splitOf(2000)).toEqual({ nTrain: 1400, nTest: 600 });
  expect(splitOf(5000)).toEqual({ nTrain: 3500, nTest: 1500 });
  const env = makeEnv(DEFAULT, {}), box = lesson.sandbox, { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const start = box.init(env) as ReturnType<typeof sandboxState>, c = states[idx('przeuczenie') + 1].curve!;
  expect(start.curve.test.slice(0, DEPTH_MAX)).toEqual(c.test);
  expect(start.ev.aucTest).toBe(c.test[2]);
  expect(start.forest).toBeNull();
  expect(box.readouts!(start, env).some((r) => r.label === 'las' && r.text.includes('Ucz las'))).toBe(true);
  const g = box.actions![0].run(start, env);
  let r = g.next(), yields = 0;
  while (!r.done) { yields++; expect(r.value.forest!.trees).toBeLessThan(start.trees); r = g.next(); }
  expect(yields).toBeGreaterThan(5);
  const f = states[idx('las') + 1].forest!;
  expect(r.value.forest!.aucTest).toBe(f.aucTest);
  expect(r.value.forest!.trees).toBe(FOREST_TREES);
  expect(box.actions![0].progress!(r.value, env)).toBe(1);
});

it('pułapki: pokaz głębokości i pokaz ważności mówią to, co obiecują (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let overfit = 0, numerLow = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const lo = depthDemo.init(makeEnv(seed, { maxDepth: 3 })), hi = depthDemo.init(makeEnv(seed, { maxDepth: 15 }));
    if (hi.ev.aucTrain > lo.ev.aucTrain && hi.ev.aucTest < lo.ev.aucTest && hi.ev.accTrain > lo.ev.accTrain) overfit++;
    const on = importanceDemo.init(makeEnv(seed, { numer: true, kopia: false }));
    if (on.gini[5] > 0.1 && Math.abs(on.perm[5]) < 0.03) numerLow++;
    expect(importanceDemo.init(makeEnv(seed, { numer: false, kopia: false })).names).not.toContain('numer gracza');
  }
  expect(overfit).toBeGreaterThanOrEqual(5);
  expect(numerLow).toBeGreaterThanOrEqual(5);
});

it('podpisy w kadrze: kroki (3 ziarna), animacje, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const run = runSteps(lesson, seed, {}, ANSWERS);
    run.views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    lesson.steps.forEach((step, k) => {
      if (step.animate) for (const t of [0.25, 0.5, 0.9]) expect(labelProblems(step.animate.frame(run.states[k], run.states[k + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${seed}/${step.id}/${t}`)).toEqual([]);
    });
  }
  for (const v of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, v.params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, v.label)).toEqual([]);
  }
  for (const trap of lesson.traps) for (const v of demoVariants(trap.demo!)) {
    const env = makeEnv(DEFAULT, v.params);
    expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`)).toEqual([]);
  }
  for (const dp of [1, 3, 8, 15]) {
    const z3 = (task('14.15-z3') as ManipulationTask).demo, env = makeEnv(DEFAULT, { maxDepth: dp });
    expect(labelProblems(z3.view(z3.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${dp}`)).toEqual([]);
  }
  const z1a = (task('14.15-z1') as { stages: NumericTask[] }).stages.filter((t) => t.demo);
  for (const t of z1a) expect(labelProblems(t.demo!.view(t.demo!.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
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
  const texts = [resolveText(lesson.question, states[0], env), lesson.sandbox.intro as string];
  lesson.steps.forEach((s, k) => { texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)); if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints); });
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const flat = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(flat)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') t.options.forEach((o) => texts.push(o.text, o.why));
    if (t.kind === 'znajdz-blad') t.segments.forEach((sg) => texts.push(sg.text, sg.why));
  }
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('terminy wprowadzone w odpowiednim kroku (nie wcześniej)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const first = (term: string): number => lesson.steps.findIndex((s, k) => new RegExp(`\\[\\[${term}[|\\]]`).test(`${resolveText(s.what, states[k + 1], env)} ${resolveText(s.why, states[k + 1], env)}`));
  expect([first('drzewo decyzyjne'), first('nieczystość giniego'), first('liść'), first('las losowy'), first('ważność cechy'), first('ważność permutacyjna')]).toEqual([0, 0, 2, 5, 6, 6]);
  expect(richToPlain(resolveText(lesson.question, states[0], env))).not.toMatch(/drzew|liść|las losowy/);
  const predictPrompts = lesson.steps.flatMap((s) => (s.predict ? [s.predict.prompt] : []));
  expect(predictPrompts[1]).not.toMatch(/ważność/);
});

it('poprawki recenzji: szum ważności permutacyjnej w kroku 7, komentarze predykcji, kandydaci progów, suma udziałów', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), k = idx('waznosc'), s7 = states[k + 1];
    const t = richToPlain(resolveText(lesson.steps[k].what, s7, env)), iN = FEATURES.indexOf('numer gracza');
    expect(t, `ziarno ${seed}`).toContain('Ujemna wartość znaczy, że po przetasowaniu AUC nawet wzrosło.');
    expect(t).toContain(`to drzewo ma na testowych AUC ${s7.permAuc! < 0.7 ? 'tylko ' : ''}${s7.permAuc!.toFixed(2).replace('.', ',')}`);
    if (s7.perm![iN] < 0) expect(t).toContain('Dla numeru gracza AUC po przetasowaniu nawet wzrosło (o ');
    else expect(t).toContain('Dla numeru gracza ten spadek wynosi ');
    expect(t).not.toMatch(/ten spadek wynosi −/);
    expect(t).toContain('(suma 101% to skutek zaokrągleń)');
  }
  const p = lesson.steps[idx('kandydaci')].predict!;
  expect(p.prompt).toContain('i trzy pytania do wyboru na pierwsze cięcie');
  expect(p.reveal('slaby', undefined, makeEnv(DEFAULT, {})).comment).toContain('niewiele ustępuje zwycięzcy (0,227)');
  expect(p.reveal('slaby', undefined, makeEnv(DEFAULT, {})).comment).not.toContain('blisko');
  const q = lesson.steps.find((s) => s.predict?.id === PREDICT_IMP)!.predict!;
  expect(q.reveal('zero', undefined, makeEnv(DEFAULT, {})).comment).toContain('razy liczbę graczy w węźle (tu 3 × 0,444)');
  const r = runSteps(lesson, DEFAULT, {}, ANSWERS), k2 = idx('kandydaci');
  expect(richToPlain(resolveText(lesson.steps[k2].what, r.states[k2 + 1], r.env))).toContain('kandydatów jest o jeden mniej, niż jest różnych wartości');
  const sql = lesson.sheet.sql.map((x) => `${x.code} ${x.note ?? ''}`).join(' ');
  expect(sql).toContain('projekt.stacja.cechy_graczy');
  expect(sql).not.toMatch(/stacja\.cechy`|\bslaby,/);
});
