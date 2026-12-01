import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, Demo, LiveFormula, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_LOSS, type State } from '../../src/lessons/14.21/lesson';
import { effectiveReps, repeatStrategy } from '../../src/lessons/14.21/model';
import { betaDist } from '../../src/stats/dist';
import { thompsonSampling } from '../../src/stats/experiments';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, expectValidReadouts, expectValidScene, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_LOSS]: 25 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (study: string, id: string): NumericTask => (task(study) as CaseStudyTask).stages.find((t) => t.id === id) as NumericTask;
/** Doprowadza akcję do końca i zwraca stan końcowy. */
function finish<D>(demo: Demo<D>, env: ReturnType<typeof makeEnv>, actionId: string): D {
  const action = demo.actions!.find((a) => a.id === actionId)!;
  const it = action.run(demo.init(env), env);
  let step = it.next();
  while (!step.done) step = it.next();
  return step.value;
}
const demoEnv = (demo: Demo<unknown>, seed: number, params: Record<string, string | number | boolean> = {}) =>
  makeEnv(seed, { ...Object.fromEntries(demo.params.map((p) => [p.id, p.default])), ...params });

it('przebieg domyślny: ziarno 18 pokazuje typowy przebieg (B wygrywa losowanie, strata blisko mediany)', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[idx('przebieg') + 1];
  expect(states[idx('thompson') + 1].draws!.arm).toBe(1);
  expect(s.run!.regret).toBeGreaterThan(15);
  expect(s.run!.regret).toBeLessThan(30);
  expect(s.run!.pulls[0] + s.run!.pulls[1]).toBe(10000);
  expect(s.run!.clicks[1] / s.run!.pulls[1]).toBeGreaterThan(s.run!.clicks[0] / s.run!.pulls[0]);
});

it('przeliczenie inną drogą: strata z wyborów biblioteki i wzór ze sceny (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const run = thompsonSampling([0.1, 0.12], 10000, env.rng(2));
    let loss = 0, nA = 0;
    for (const c of run.choices) { loss += 0.12 - (c === 0 ? 0.1 : 0.12); nA += c === 0 ? 1 : 0; }
    const k = idx('przebieg'), f = formulasAt(k, states, env)[0];
    expect(states[k + 1].run!.pulls[0]).toBe(nA);
    expect(f.result.value).toBeCloseTo(loss, 6);
    expect(f.result.value).toBeCloseTo(nA * 0.02, 6);
  }
});

it('krok ręczny: parametry beta, szansa „B najlepszy” = 0,80 i tekst zgodny z wylosowanym wariantem (ziarna 1–20)', () => {
  expect(betaDist(11, 91).quantile(0.025)).toBeCloseTo(0.0556, 3);
  expect(betaDist(15, 87).quantile(0.975)).toBeCloseTo(0.2216, 3);
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('thompson'), d = states[k + 1].draws!, what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(what).toContain('1 + 10 = 11');
    expect(what).toContain('1 + 86 = 87');
    expect(what).toContain('0,80');
    expect(what).toContain(d.arm === 1 ? 'następny gracz dostaje B' : 'następny gracz dostaje A');
    expect(formulasAt(k, states, env).map((f) => f.result.text)).toEqual(['11', '91', '15', '87']);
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
    expect(found).toBeGreaterThan(0);
    const st = states[idx('powtorzenia') + 1].run!, [w, se] = [formulasAt(idx('powtorzenia'), states, env)[1], formulasAt(idx('powtorzenia'), states, env)[0]];
    expect(se.result.value * 2 * 1.96).toBeCloseTo(w.result.value, 9);
    expect(st.pulls[0] + st.pulls[1]).toBe(10000);
  }
});

it('predykcja straty: nazwane pomyłki (0 i 100) są „daleko” przy każdym ziarnie (1–20)', () => {
  const p = lesson.steps[idx('przebieg')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), s = states[idx('przebieg') + 1];
    for (const g of [0, 95, 100, 150]) expect(p.reveal(g, s, env).verdict, `ziarno ${seed}, odpowiedź ${g}`).toBe('daleko');
    const near = Math.round(s.run!.regret / 5) * 5;
    if (near >= 5) expect(p.reveal(near, s, env).verdict, `ziarno ${seed}`).toBe('trafione');
    expect(p.reveal(25, s, env).verdict, `typowa strata zawsze trafiona (ziarno ${seed})`).toBe('trafione');
  }
});

it('klucze odpowiedzi i pomyłki w zadaniach', () => {
  const z1a = stage('14.21-z1', '14.21-z1a'), z1b = stage('14.21-z1', '14.21-z1b'), z1c = stage('14.21-z1', '14.21-z1c');
  expect(z1a.answer).toBeCloseTo(100, 9);
  expect(gradeTask(z1a, '100').correct).toBe(true);
  expect(gradeTask(z1a, '200').correct).toBe(false);
  expect(gradeTask(z1a, '500').correct).toBe(false);
  expect(richToPlain(gradeTask(z1a, '200').details.join(' '))).toContain('połowa');
  expect(gradeTask(z1c, '4').correct).toBe(true);
  expect(gradeTask(z1c, '0,25').correct).toBe(false);
  expect(gradeTask(z1c, '75').correct).toBe(false);
  expect(z1b.answer).toBe(24);
  expect(gradeTask(z1b, '100').correct).toBe(false);
  expect(gradeTask(z1b, '0').correct).toBe(false);
  const a = stage('14.21-z3', '14.21-z3a'), b = stage('14.21-z3', '14.21-z3b'), c = stage('14.21-z3', '14.21-z3c');
  expect([a.answer, b.answer]).toEqual([15, 87]);
  expect(gradeTask(a, '14').correct).toBe(false);
  expect(gradeTask(b, '86').correct).toBe(false);
  expect(c.answer).toBeCloseTo(80.3, 1);
  expect(gradeTask(c, '80%').correct).toBe(true);
  expect(gradeTask(c, '100%').correct).toBe(false);
  expect(gradeTask(c, '58%').correct).toBe(false);
  const z2 = task('14.21-z2') as MethodTask;
  expect(z2.scenarios.map((s) => s.correct)).toEqual(['bandyta', 'ab', 'bandyta', 'ab']);
});

it('zadanie 1b: odpowiedź (25 ± 8) zgadza się z powtórzeniami na scenie zadania (ziarno domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z1b = stage('14.21-z1', '14.21-z1b'), demo = z1b.demo as Demo<any>;
  const end = finish(demo, makeEnv(DEFAULT, {}), 'powtorz');
  expect(Math.abs(end.batch.thompson.meanRegret - z1b.answer)).toBeLessThan(z1b.tolerance);
  expect(end.batch.thompson.reps).toBe(300);
  expect(Math.abs(end.batch.thompson.meanRegret - 25)).toBeLessThan(8);
});

it('kotwice z kroków 4 i 5 (300 powtórzeń) zgadzają się z nowym liczeniem na innym ziarnie', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const env = makeEnv(99, {}), reps = 200;
  let regret = 0, pullsA = 0, width = 0, diff = 0, obsA = 0;
  for (let r = 0; r < reps; r++) {
    const run = thompsonSampling([0.1, 0.12], 10000, env.rng(100 + r));
    const [nA, nB] = run.pulls, [sA, sB] = run.successes, a = sA / nA, b = sB / nB;
    regret += run.cumulativeRegret[9999]; pullsA += nA; obsA += a; diff += b - a;
    width += 2 * 1.96 * Math.sqrt((a * (1 - a)) / nA + (b * (1 - b)) / nB);
  }
  expect(Math.abs(regret / reps - 24.0)).toBeLessThan(7);
  expect(Math.abs(pullsA / reps - 1200)).toBeLessThan(300);
  expect(Math.abs(width / reps - 0.0434)).toBeLessThan(0.004);
  expect(Math.abs(diff / reps - 0.0274)).toBeLessThan(0.005);
  expect(obsA / reps).toBeLessThan(0.1);
  // szerokość przedziału przy równym podziale: wzór ze specyfikacji
  expect(2 * 1.96 * Math.sqrt((0.1 * 0.9) / 5000 + (0.12 * 0.88) / 5000) * 100).toBeCloseTo(2.45, 1);
});

it('pułapka: przy równych odsetkach bandyta częściej ogłasza „istotną” różnicę i przerzuca większość graczy do jednego wariantu', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let sig = 0, top = 0, n = 0;
  for (const seed of [DEFAULT, 2, 12345]) {
    const st = repeatStrategy('thompson', [0.12, 0.12], 10000, 0.1, 150, makeEnv(seed, {}).rng(77));
    sig += st.shareSignificant * 150; top += st.meanTopShare * 150; n += 150;
    expect(st.meanRegret).toBe(0);
  }
  expect(sig / n).toBeGreaterThan(0.065);
  expect(top / n).toBeGreaterThan(0.6);
});

it('piaskownica: akcje, wartości skrajne, brak NaN i podpisy w kadrze', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sb = lesson.sandbox as Demo<any>;
  const cases: Array<[string, Record<string, string | number | boolean>, string[]]> = [
    ['domyślne, wszystkie strategie', {}, ['nastepny', 'wszyscy']],
    ['równe odsetki, mało graczy', { ra: 1, rb: 1, horizon: 1000, reps: 50 }, ['nastepny', 'wszyscy', 'powtorz']],
    ['A lepszy od B, epsilon 0', { ra: 50, rb: 1, horizon: 2000, eps: 0, strategy: 'epsilon', reps: 50 }, ['wszyscy', 'powtorz']],
    ['dużo graczy, tylko Thompson', { horizon: 20000, strategy: 'thompson', reps: 50 }, ['wszyscy', 'powtorz']],
    ['tylko równy podział', { strategy: 'equal', horizon: 5000, reps: 50 }, ['wszyscy', 'powtorz']],
  ];
  for (const [name, params, actions] of cases) {
    const env = demoEnv(sb, DEFAULT, params);
    const check = (state: unknown, where: string): void => {
      expectValidScene(sb.view(state, env), `${name}, ${where}`);
      expectValidReadouts(sb.readouts?.(state, env), `${name}, ${where}`);
      expect(labelProblems(sb.view(state, env), AREA.piaskownica.W, AREA.piaskownica.H, `${name}, ${where}`)).toEqual([]);
    };
    check(sb.init(env), 'start');
    for (const id of actions) check(finish(sb, env, id), id);
  }
  expect(effectiveReps(300, 50000)).toBe(60);
  expect(effectiveReps(300, 10000)).toBe(300);
  expect(effectiveReps(1000, 1000)).toBe(1000);
  // „następny gracz” trzy razy z rzędu: kropki i licznik
  const env = demoEnv(sb, DEFAULT);
  let state = sb.init(env);
  for (let i = 0; i < 3; i++) { const it = sb.actions![0].run(state, env); let s = it.next(); while (!s.done) s = it.next(); state = s.value; }
  expect(state.live.t).toBe(3);
  expect(state.live.pulls[0] + state.live.pulls[1]).toBe(3);
  expect(state.live.draws).not.toBeNull();
});

it('piaskownica: równy podział daje stratę dokładnie ze wzoru, a Thompson tyle co w krokach (to samo ziarno i strumień)', () => {
  const sb = lesson.sandbox as Demo<any>, env = demoEnv(sb, DEFAULT);
  const end = finish(sb, env, 'wszyscy');
  expect(end.runs.equal.regret).toBeCloseTo(100, 6);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(end.runs.thompson.regret).toBe(states[idx('przebieg') + 1].run!.regret);
  expect(end.runs.thompson.pulls).toEqual(states[idx('przebieg') + 1].run!.pulls);
});

it('podpisy w kadrze: kroki (3 ziarna), pułapka i scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const trap = lesson.traps[0].demo as Demo<any>;
  for (const rowne of [false, true]) {
    const env = demoEnv(trap, DEFAULT, { rowne });
    for (const state of [trap.init(env), finish(trap, env, 'powtorz')]) {
      expect(labelProblems(trap.view(state, env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${rowne}`)).toEqual([]);
      expectValidScene(trap.view(state, env), 'pułapka');
      expectValidReadouts(trap.readouts?.(state, env), 'pułapka');
    }
  }
  const demo = stage('14.21-z1', '14.21-z1b').demo as Demo<any>, env = makeEnv(DEFAULT, {});
  for (const state of [demo.init(env), finish(demo, env, 'powtorz')]) expect(labelProblems(demo.view(state, env), AREA.zadania.W, AREA.zadania.H, 'zadanie 1b')).toEqual([]);
});

it('pułapka: pokaz przy odsetkach 10% i 12% pokazuje zawyżoną naiwną różnicę i szerszy przedział niż równy podział', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const trap = lesson.traps[0].demo as Demo<any>, env = demoEnv(trap, DEFAULT, { rowne: false });
  const end = finish(trap, env, 'powtorz');
  expect(end.stats.bandit.meanWidth).toBeGreaterThan(end.stats.equal.meanWidth * 1.3);
  expect(end.stats.bandit.meanDiff).toBeGreaterThan(0.02);
  expect(end.stats.bandit.meanRegret).toBeLessThan(end.stats.equal.meanRegret / 2);
  expect(end.hist.bandit.reduce((a: number, b: number) => a + b, 0)).toBe(300);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    step.animate.frame(states[k], states[k + 1], 0.5, env);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

describe('teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
    for (const t of lesson.tasks.flatMap(all)) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    if (lesson.sandbox.intro) texts.push(lesson.sandbox.intro as string);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    for (const id of ['bandyta', 'losowanie thompsona', 'strata z eksploracji']) expect(findTerm(id), id).toBeDefined();
  });
  it('wprowadzane terminy nie padają przed krokiem, który je wprowadza (ziarno domyślne)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (k: number): string => richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env) + resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(text(0)).not.toMatch(/bandyt|Thompson/i);
    expect(text(0)).toMatch(/strata z eksploracji/i);
    expect(text(1)).toContain('Thompson');
    expect(richToPlain(lesson.question + lesson.title)).not.toMatch(/bandyt|Thompson|regret/i);
  });
});

it('poprawki recenzji: wzór błędu z podstawieniem, punkty procentowe w pełni, odmiana, kotwice', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), k = idx('powtorzenia'), f = formulasAt(k, states, env)[0], t = formulaText(f);
    expect(t, `ziarno ${seed}`).toMatch(/^100 × pierwiastek z \( 0,\d{3} × \( 1 − 0,\d{3} \) \/ [\d  ]+ \+ 0,\d{3} × \( 1 − 0,\d{3} \) \/ [\d  ]+ \) = \d+,\d\d$/);
    const num = (x: string): number => Number(x.replace(/[  ]/g, '').replace(',', '.'));
    const m = t.match(/\( (0,\d{3}) × \( 1 − 0,\d{3} \) \/ ([\d  ]+) \+ (0,\d{3}) × \( 1 − 0,\d{3} \) \/ ([\d  ]+) \) = (\d+,\d\d)$/)!;
    const [a, nA, b, nB, res] = [num(m[1]), num(m[2]), num(m[3]), num(m[4]), num(m[5])];
    expect(Math.abs(100 * Math.sqrt((a * (1 - a)) / nA + (b * (1 - b)) / nB) - res), `ziarno ${seed}: ${t}`).toBeLessThanOrEqual(0.005 + 1e-9);
    const all = lesson.steps.map((st, j) => richToPlain(resolveText(st.what, states[j + 1], env)) + ' ' + richToPlain(resolveText(st.why, states[j + 1], env))).join(' ');
    expect(all, `ziarno ${seed}`).not.toMatch(/\bpp\b/);
    expect(all).not.toMatch(/\d,\d kliknięć/);
    expect(all).not.toMatch(/= graczy w/);
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const w4 = richToPlain(resolveText(lesson.steps[idx('powtorzenia')].what, states[idx('powtorzenia') + 1], env)).replace(/ /g, ' ');
  expect(w4).toContain('W wielu powtórzeniach całego testu A dostaje średnio ok. 1 200 graczy, przedział ma średnio 4,3 punktu procentowego, a naiwna różnica wychodzi 2,7 zamiast 2,0.');
  expect(w4).toContain('liczy 300 nowych powtórzeń');
  const w5 = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env)).replace(/ /g, ' ');
  expect(w5).toContain('4,3 punktu procentowego, czyli 1,7 raza więcej niż 2,5');
  expect(w5).toContain('Bandyta traci ok. 24 (zwykle 6–47)');
  expect(richToPlain(resolveText(lesson.steps[0].what, states[1], env))).toContain('Strata z eksploracji (regret) to');
  const p = lesson.steps[idx('przebieg')].predict as PredictTask;
  expect(p.hints[2]).toContain('= 24 kliknięcia.');
  expect(gradeTask(stage('14.21-z1', '14.21-z1c'), '4,2').correct).toBe(true);
  expect(stage('14.21-z3', '14.21-z3c').hints[2]).toContain('Udział B wśród kolejnych graczy = szansa, że B jest najlepszy = 0,80');
  expect((task('14.21-z2') as MethodTask).scenarios[1].why).toContain('zwiększać liczbę awarii');
  expect(lesson.sheet.sql.find((q) => q.title.startsWith('Stan bandyty'))!.code).toContain('BETWEEN @start_testu AND CURRENT_DATE()');
});
