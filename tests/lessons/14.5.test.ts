import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtFixed } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CENTER, type State } from '../../src/lessons/14.5/lesson';
import { OBSERVED, VALUES, WEAK } from '../../src/lessons/14.5/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_CENTER]: 'poprawny' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => flattenTasks(lesson.tasks).find((t) => t.id === id)!;
const plain = (st: State[], env: ReturnType<typeof makeEnv>, k: number): string => richToPlain(resolveText(lesson.steps[k].what, st[k + 1], env));
const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const sdOfLoop = (xs: readonly number[]): number => { const m = sumOf(xs) / xs.length; return Math.sqrt(sumOf(xs.map((x) => (x - m) ** 2)) / (xs.length - 1)); };
const fin = <D,>(demo: Demo<D>, seed: number, params = {}): D => {
  const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
  let state = demo.init(env);
  const run = demo.actions![0].run(state, env);
  for (let r = run.next(); ; r = run.next()) { state = r.value; if (r.done) break; }
  return state;
};
const coverage = (demo: Demo<any>, seed: number, params = {}) => {
  const st = fin(demo, seed, params), w = st.weeks as Array<{ cc: any; mean: any; model: any; mi: any; missingFraction: number }>;
  const hit = (get: (x: (typeof w)[number]) => { lo: number; hi: number }, shift = 0): number => w.filter((x) => get(x).lo + shift * x.missingFraction <= st.truth && st.truth <= get(x).hi + shift * x.missingFraction).length;
  return { cc: hit((x) => x.cc), mean: hit((x) => x.mean), model: hit((x) => x.model), mi: hit((x) => x.mi), shifted: (delta: number) => hit((x) => x.mi, delta), weeks: w.length };
};

// ───────────── rachunki kroków policzone pętlą z surowego świata ─────────────
it('świat kroków: sumy, średnie, wagi i odchylenia przeliczone pętlą (3 ziarna)', () => {
  const seen = VALUES.filter((_, i) => OBSERVED[i]), n = VALUES.length;
  const weakSeen = VALUES.filter((_, i) => OBSERVED[i] && WEAK[i]), strongSeen = VALUES.filter((_, i) => OBSERVED[i] && !WEAK[i]);
  const nWeak = WEAK.reduce((a, w) => a + w, 0);
  const truth = sumOf(VALUES) / n, mean = sumOf(seen) / seen.length;
  expect([seen.length, n - seen.length, weakSeen.length, strongSeen.length]).toEqual([810, 190, 180, 630]);
  expect(sumOf(weakSeen) / weakSeen.length).toBeCloseTo(30, 9);
  expect(sumOf(strongSeen) / strongSeen.length).toBeCloseTo(15, 9);
  expect(truth).toBeCloseTo(19.5, 9);
  const wWeak = 1 / (weakSeen.length / nWeak), wStrong = 1 / (strongSeen.length / (n - nWeak));
  const ipw = (wWeak * sumOf(weakSeen) + wStrong * sumOf(strongSeen)) / (wWeak * weakSeen.length + wStrong * strongSeen.length);
  const filled = VALUES.map((v, i) => (OBSERVED[i] ? v : mean));
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(formulasAt(idx('start'), states, env)[0].result.value).toBeCloseTo(mean, 9);
    expect(formulasAt(idx('srednia'), states, env)[0].result.value).toBeCloseTo(sumOf(filled) / n, 9);
    expect(formulasAt(idx('model'), states, env)[2].result.value).toBeCloseTo(truth, 9);
    expect(formulasAt(idx('wagi'), states, env)[5].result.value).toBeCloseTo(ipw, 7);
    expect(ipw).toBeCloseTo(19.5, 7);
    expect(plain(states, env, idx('start'))).toContain(`${fmtFixed(mean, 2)} ms`);
    expect(plain(states, env, idx('srednia'))).toContain(`z ${fmtFixed(sdOfLoop(seen), 2)} ms do ${fmtFixed(sdOfLoop(filled), 2)} ms`);
  }
});
it('przedziały trzech metod z kroków: środek ± 1,96 × błąd standardowy policzone pętlą', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const seen = VALUES.filter((_, i) => OBSERVED[i]), mean = sumOf(seen) / seen.length;
  const half = (xs: readonly number[]): number => 1.96 * sdOfLoop(xs) / Math.sqrt(xs.length);
  const filledMean = VALUES.map((v, i) => (OBSERVED[i] ? v : mean));
  const modelMean = (w: number): number => { const g = VALUES.filter((_, i) => OBSERVED[i] && WEAK[i] === w); return sumOf(g) / g.length; };
  const filledModel = VALUES.map((v, i) => (OBSERVED[i] ? v : modelMean(WEAK[i])));
  const iv = (xs: readonly number[]): string => `[${fmtFixed(sumOf(xs) / xs.length - half(xs), 2)}; ${fmtFixed(sumOf(xs) / xs.length + half(xs), 2)}]`;
  expect(plain(states, env, idx('start'))).toContain(iv(seen));
  expect(plain(states, env, idx('srednia'))).toContain(iv(filledMean));
  expect(plain(states, env, idx('model'))).toContain(iv(filledModel));
});
it('wielokrotne uzupełnianie i przesunięcie: Rubin z surowych wyników wersji (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const mi = states[idx('wielokrotne') + 1].mi, m = mi.estimates.length;
    const Q = sumOf(mi.estimates) / m, U = sumOf(mi.variances) / m, B = sumOf(mi.estimates.map((e) => (e - Q) ** 2)) / (m - 1);
    const T = U + (1 + 1 / m) * B, root = Math.sqrt(T);
    expect(m).toBe(20);
    expect(plain(states, env, idx('wielokrotne'))).toContain(`ich średnia to ${fmtFixed(Q, 2)} ms`);
    const shifted = formulasAt(idx('wrazliwosc'), states, env)[0];
    expect(Math.abs(shifted.result.value - (Q + 0.19 * 5))).toBeLessThanOrEqual(0.0051);
    // przedział z odpowiedzi leży wokół Q i ma szerokość 2 × t × pierwiastek z niepewności (t między 1,96 a 2,1)
    const text = plain(states, env, idx('odpowiedz')), lo = Number(/\[(\d+,\d+); (\d+,\d+)\] to wielokrotne/.exec(text)![1].replace(',', '.')), hi = Number(/\[(\d+,\d+); (\d+,\d+)\] to wielokrotne/.exec(text)![2].replace(',', '.'));
    expect((hi - lo) / 2 / root).toBeGreaterThan(1.95);
    expect((hi - lo) / 2 / root).toBeLessThan(2.1);
    expect((lo + hi) / 2).toBeCloseTo(Q, 1);
  }
});
it('reguły Rubina z kroku 5: przykład przeliczony pętlą', () => {
  const est = [19.31, 19.62, 19.48, 19.7, 19.39], m = est.length, Q = sumOf(est) / m;
  const B = sumOf(est.map((e) => (e - Q) ** 2)) / (m - 1), U = 0.262 ** 2, T = U + (1 + 1 / m) * B;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('rubin'), states, env);
  expect(f[0].result.value).toBeCloseTo(Q, 9);
  expect(f[2].result.text).toBe(fmtFixed(B, 4));
  expect(f[3].result.value).toBeCloseTo(T, 3);
  expect(f[5].result.text).toBe(fmtFixed(Q - 1.959964 * Math.sqrt(T), 2));
  expect(f[6].result.text).toBe(fmtFixed(Q + 1.959964 * Math.sqrt(T), 2));
  expect(plain(states, env, idx('rubin'))).toContain('[18,88; 20,12]');
});
it('pokazane składniki dają pokazany wynik (ziarna 1–20, suwak 0–15)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
  for (let delta = 0; delta <= 15; delta++) {
    const { states, env } = runSteps(lesson, DEFAULT, { delta }, ANSWERS), k = idx('wrazliwosc');
    expect(expectArithmetic(formulaText(formulasAt(k, states, env)[0]), `suwak ${delta}`)).toBe(1);
    const shown = plain(states, env, idx('odpowiedz'));
    expect(shown).toContain(`o ${delta} ms`);
  }
});
it('przebieg domyślny: środek wielokrotnego uzupełniania przy prawdzie, przedział jak w specyfikacji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), mi = states[idx('wielokrotne') + 1].mi;
  const Q = sumOf(mi.estimates) / mi.estimates.length;
  expect(Math.abs(Q - 19.5)).toBeLessThan(0.01);
  const q = richToPlain(resolveText(lesson.question, states[0], env));
  expect(q).toContain('[17,88; 18,79]');
  expect(q).toContain('[18,98; 20,02]');
  expect(/\[18,9\d; 20,(0[4-9]|1[0-2])\]/.test(q)).toBe(true);
  expect(richToPlain(resolveText(lesson.steps[idx('wrazliwosc')].what, states[idx('wrazliwosc') + 1], env))).toContain('20,4');
});
it('predykcja: środek z modelu — poprawna trafiona, nazwana pomyłka i druga zawsze „daleko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('model')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('model') + 1];
    expect(p.reveal('poprawny', st, env).verdict).toBe('trafione');
    expect(p.reveal('zanizony', st, env).verdict).toBe('daleko');
    expect(p.reveal('zawyzony', st, env).verdict).toBe('daleko');
  }
});
it('klucze odpowiedzi, zaokrąglone wpisy przyjęte, pomyłki rozpoznane', () => {
  const z1b = task('14.5-z1b') as NumericTask;
  expect(z1b.answer).toBeCloseTo((0.36 / 0.26 - 1) * 100, 6);
  for (const ok of ['38', '38%', '38,5', '39']) expect(gradeTask(z1b, ok).correct, ok).toBe(true);
  for (const bad of ['27,8', '138', '72', '0,38']) expect(gradeTask(z1b, bad).correct, bad).toBe(false);
  expect(richToPlain(gradeTask(z1b, '27,8').details.join(' '))).toContain('szerszego');
  const z2 = task('14.5-z2') as NumericTask;
  const dev = [-0.3, 0.1, -0.1, 0.3], B = sumOf(dev.map((d) => d * d)) / 3;
  expect(z2.answer).toBeCloseTo(0.04 + 1.25 * B, 9);
  expect(z2.answer).toBeCloseTo(0.1233, 4);
  for (const ok of ['0,1233', '0,123', '0.1233']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
  for (const bad of ['0,12', '0,1067', '0,09', '0,04', '0,1025']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
  expect(richToPlain(gradeTask(z2, '0,1067').details.join(' '))).toContain('czynnika');
  expect(richToPlain(gradeTask(z2, '0,04').details.join(' '))).toContain('tylko rozrzut w wersji');
  const study = lesson.tasks.find((t) => t.id === '14.5-z1') as CaseStudyTask;
  expect(study.stages.map((s) => s.id)).toEqual(['14.5-z1a', '14.5-z1b', '14.5-z1c']);
  expect(gradeTask(study.stages[2] as ChoiceTask, ['mi']).correct).toBe(true);
  expect(gradeTask(study.stages[2] as ChoiceTask, ['model']).correct).toBe(false);
  expect(gradeTask(task('14.5-z4') as any, ['s1', 's4']).correct).toBe(true);
  expect(gradeTask(task('14.5-z4') as any, ['s1']).correct).toBe(false);
});

// ───────────── pokrycie z akcji „100 tygodni” ─────────────
describe('pokrycie w 100 tygodniach', () => {
  it('braki zależne od sprzętu: średnia i pełne wiersze chybiają, model poniżej obietnicy, wielokrotne blisko (ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let modelBelow = 0;
    const seeds = [DEFAULT, 2, 3, 4, 5, 6, 7, 8];
    for (const seed of seeds) {
      const c = coverage(lesson.traps[0].demo as Demo<any>, seed);
      expect(c.weeks).toBe(100);
      expect(c.cc).toBeLessThanOrEqual(15);
      expect(c.mean).toBeLessThanOrEqual(10);
      expect(c.model).toBeGreaterThanOrEqual(78);
      expect(c.mi).toBeGreaterThanOrEqual(85);
      if (c.model <= 94) modelBelow++;
    }
    expect(modelBelow).toBeGreaterThanOrEqual(6);                         // „zwykle częściej niż 5 na 100”
    const c0 = coverage(lesson.traps[0].demo as Demo<any>, DEFAULT);
    expect(c0.model).toBeLessThanOrEqual(94);                              // na ziarnie domyślnym tak jak w opisie pokazu
    expect(c0.mi).toBeGreaterThan(c0.model - 1);
  });
  it('braki zależne od wartości: pokrycie wielokrotnego uzupełniania wyraźnie poniżej 95, a przesunięcie 2–3 ms je przywraca', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let restored = 0;
    const seeds = [DEFAULT, 2, 3, 4, 5, 6, 7, 8];
    for (const seed of seeds) {
      const c = coverage(lesson.traps[1].demo as Demo<any>, seed);
      expect(c.mi, `ziarno ${seed}`).toBeLessThanOrEqual(85);
      if (Math.max(c.shifted(2), c.shifted(2.5), c.shifted(3)) >= 85) restored++;
    }
    expect(restored).toBeGreaterThanOrEqual(6);
  });
  it('zadanie 3: na ziarnie domyślnym warunek spełnia kilka ustawień, a na innych ziarnach istnieje ustawienie z pokryciem ≥ 90', () => {
    const z3 = task('14.5-z3') as ManipulationTask, env = makeEnv(DEFAULT, { delta: 0 });
    const at = (delta: number, seed = DEFAULT) => { const e = makeEnv(seed, { delta }); return gradeManipulation(z3, z3.demo.init(e), e); };
    expect(at(0).ok).toBe(false);
    const good = [] as number[];
    for (let d = -5; d <= 15; d += 0.5) if (at(d).ok) good.push(d);
    expect(good.length).toBeGreaterThanOrEqual(1);
    expect(good.every((d) => d >= 1.5 && d <= 4)).toBe(true);
    expect(richToPlain(at(0).status)).toMatch(/pokrycie teraz \d+ \/ 100/);
    expect(richToPlain(z3.hints[2])).toContain(' ms');
    void env;
    for (const seed of [2, 3, 4, 5, 6]) {
      let best = 0;
      for (let d = 1; d <= 4; d += 0.5) { const e = makeEnv(seed, { delta: d }); const st = z3.demo.init(e) as { weeks: any[]; truth: number }; best = Math.max(best, st.weeks.filter((w) => w.mi.lo + d * w.missingFraction <= st.truth && st.truth <= w.mi.hi + d * w.missingFraction).length); }
      expect(best, `ziarno ${seed}`).toBeGreaterThanOrEqual(90);
    }
  });
});

// ───────────── podpisy w kadrze, animacje, słownik, czas ─────────────
it('podpisy w kadrze: kroki (3 ziarna, suwak na skrajach), piaskownica, pułapki po akcji, scena zadania 3', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const delta of [0, 5, 15]) {
    runSteps(lesson, seed, { delta }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${delta}/${i}`)).toEqual([]));
  }
  for (const variant of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, variant.params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, variant.label), variant.label).toEqual([]);
  }
  for (const params of [{} as Params, { mechanism: 'MNAR', delta: 15, n: 5000, m: 50 }, { mechanism: 'MCAR', delta: -5, diff: 25, rateWeak: 0.7, rateStrong: 0.7, n: 200, m: 2 }, { diff: 0, rateWeak: 0, rateStrong: 0, method: 'srednia' }]) {
    const st = fin(lesson.sandbox, DEFAULT, params), env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...params });
    expect(labelProblems(lesson.sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, `po akcji ${JSON.stringify(params)}`)).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo as Demo<any>;
    for (const variant of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, variant.params), st = fin(demo, DEFAULT, variant.params);
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${variant.label}`)).toEqual([]);
      expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${variant.label} po akcji`)).toEqual([]);
    }
  }
  const z3 = task('14.5-z3') as ManipulationTask;
  for (const delta of [-5, 0, 3, 15]) { const env = makeEnv(DEFAULT, { delta }); expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${delta}`)).toEqual([]); }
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
it('czas: setup i krok < 300 ms, piaskownica na największych ustawieniach < 300 ms', () => {
  const t0 = performance.now(), { env } = runSteps(lesson, 777, {}, ANSWERS);
  expect(performance.now() - t0).toBeLessThan(600);                     // setup + 8 kroków + obrazy
  const t1 = performance.now(), big = { n: 5000, m: 50 }, e = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...big });
  lesson.sandbox.view(lesson.sandbox.init(e), e);
  expect(performance.now() - t1).toBeLessThan(300);
  void env;
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of flattenTasks(lesson.tasks)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.flatMap((o) => [o.text, o.why]));
    if (t.kind === 'liczbowe') texts.push(...t.solution, ...(t.mistakes ?? []).map((m) => m.message));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.flatMap((s) => [s.text, s.why]), t.correctReasoning);
  }
  for (const trap of lesson.traps) texts.push(trap.claim as string, trap.body as string, trap.watch as string);
  const p = lesson.steps[idx('model')].predict!;
  texts.push(p.prompt, p.explanation, ...p.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
it('termin nie pada przed wprowadzeniem: nowe hasła dopiero od swojego kroku', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const first = (term: string): number => lesson.steps.findIndex((s, k) => [s.what, s.why].some((t) => resolveText(t, states[k + 1], env).includes(`[[${term}]]`)));
  const order = ['uzupełnianie braków', 'wielokrotne uzupełnianie', 'reguły Rubina', 'waga odwrotności szansy obserwacji', 'analiza wrażliwości na braki'].map(first);
  expect(order.every((v) => v >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  const early = [resolveText(lesson.question, states[0], env), ...[0, 1, 2].flatMap((k) => [resolveText(lesson.steps[k].what, states[k + 1], env), resolveText(lesson.steps[k].why, states[k + 1], env)]), lesson.steps[idx('model')].predict!.prompt, ...lesson.steps[idx('model')].predict!.hints].join(' ');
  expect(early).not.toMatch(/Rubina|wielokrotne uzupełnianie|odwrotności szansy|wrażliwości na braki/);
});
