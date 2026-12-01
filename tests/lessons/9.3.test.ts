import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_NARROW, PREDICT_SESSION, type State } from '../../src/lessons/9.3/lesson';
import { FIT, SHOWN, X, Y } from '../../src/lessons/9.3/model';
import { Z3_ID, Z3_RATIO } from '../../src/lessons/9.3/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_NARROW]: 'b', [PREDICT_SESSION]: [9.5, 19.5] };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sumOf = (xs: ArrayLike<number>): number => { let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i]; return s; };

describe('liczby Tarasu (scipy: linregress, t.ppf)', () => {
  it('przeliczenie inną drogą', () => {
    const n = X.length, mx = sumOf(X) / n, my = sumOf(Y) / n;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (X[i] - mx) ** 2; sxy += (X[i] - mx) * (Y[i] - my); }
    const b = sxy / sxx, a = my - b * mx;
    let rss = 0; for (let i = 0; i < n; i++) rss += (Y[i] - a - b * X[i]) ** 2;
    expect(sxx).toBeCloseTo(70.25, 9);
    expect(b).toBeCloseTo(0.5985765124555159, 9);
    expect(rss).toBeCloseTo(43.41985765124557, 8);
    expect(Math.sqrt(rss / (n - 2))).toBeCloseTo(2.0837432099768334, 8);
    expect(FIT.seSlope).toBeCloseTo(0.2486113966611663, 8);
    expect(FIT.slopeCI[0]).toBeCloseTo(0.044635800508200596, 6);
    expect(FIT.slopeCI[1]).toBeCloseTo(1.1525172244028312, 6);
    expect(FIT.pSlope).toBeCloseTo(0.036829158577244676, 6);
    const p = FIT.predict(9);
    expect(p.meanLower).toBeCloseTo(12.150945164846735, 6);
    expect(p.meanUpper).toBeCloseTo(16.63980216611412, 6);
    expect(p.predLower).toBeCloseTo(9.238466284381374, 6);
    expect(p.predUpper).toBeCloseTo(19.55228104657948, 6);
  });
  it('liczby pokazane (z zaokrąglonych składników)', () => {
    expect([SHOWN.slope, SHOWN.s, SHOWN.se, SHOWN.t, SHOWN.half, SHOWN.lo, SHOWN.hi]).toEqual([0.599, 2.084, 0.249, 2.228, 0.555, 0.044, 1.154]);
    expect([SHOWN.tStat, SHOWN.yHat, SHOWN.meanHalf, SHOWN.predHalf, SHOWN.centerHalf, SHOWN.sByN]).toEqual([2.41, 14.4, 2.24, 5.16, 1.34, 1.9]);
    expect([SHOWN.meanLo, SHOWN.meanHi, SHOWN.predLo, SHOWN.predHi]).toEqual([12.16, 16.64, 9.24, 19.56]);
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('bootstrap: przebieg domyślny i twierdzenia na wielu ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const k = idx('wiazka'), p = lesson.steps[k].predict as PredictTask, pm = lesson.steps[idx('sesja')].predict as PredictTask;
  let ciAboveZero = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const b = states[k + 1].boot!;
    expect(b.total).toBe(10000);
    expect(Math.abs(b.mean - FIT.slope)).toBeLessThan(0.03);
    expect(Math.abs(b.sd - 0.268)).toBeLessThan(0.02);
    expect(b.atMostZero / b.total).toBeGreaterThan(0.01);
    expect(b.atMostZero / b.total).toBeLessThan(0.035);
    if (b.ci[0] > 0) ciAboveZero++;
    expect(p.reveal('b', states[k + 1], env).verdict).toBe('trafione');      // wiązka najwęższa w środku przy każdym ziarnie
    expect(p.reveal('d', states[k + 1], env).verdict).toBe('daleko');        // nazwana pomyłka
    expect(pm.reveal([12, 17], states[idx('sesja') + 1], env).verdict).toBe('daleko');
    expect(pm.reveal([12.5, 16.5], states[idx('sesja') + 1], env).verdict).toBe('daleko');
  }
  expect(ciAboveZero).toBeGreaterThanOrEqual(11);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const b = states[k + 1].boot!;
  expect(b.ci[0]).toBeGreaterThan(0.02);   // przebieg domyślny: przedział percentylowy jak w specyfikacji, ok. [0,05; 1,12]
  expect(b.ci[0]).toBeLessThan(0.09);
  expect(b.ci[1]).toBeGreaterThan(1.07);
  expect(b.ci[1]).toBeLessThan(1.17);
});

it('teksty kroków: kluczowe liczby', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('prosta')).toContain('= 0,599 ms na 100 obiektów');
  expect(what('wzor')).toContain('2,084 / 8,382 = 0,249');
  expect(what('wzor')).toContain('od 0,044 do 1,154');
  expect(what('zero')).toContain('0,599 / 0,249 = 2,41');
  expect(what('zero')).toContain('0,037');
  expect(what('srednia')).toContain('od 12,16 do 16,64 ms');
  expect(what('sesja')).toContain('od 9,24 do 19,56 ms');
  expect(lesson.title).toBe('0,6 ms na 100 obiektów z 12 sesji — związek czy przypadek?');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z1 = task('9.3-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(0.35 - 2.179 * 0.21, 12);
  expect(gradeTask(z1, '−0,11').correct).toBe(true);
  expect(gradeTask(z1, '-0,108').correct).toBe(true);
  expect(gradeTask(z1, '-0,06').correct).toBe(false);
  expect(gradeTask(z1, '0,14').correct).toBe(false);
  expect(Z3_RATIO).toBeGreaterThan(1.7);
  expect(Z3_RATIO).toBeLessThan(1.95);
  const z3 = task(Z3_ID) as PredictTask;
  expect(z3.reveal('wezszy', undefined, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
  expect(z3.reveal('bez', undefined, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
});

it('pułapki: pas ufności i bootstrap po próbkach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const [t1, t2] = lesson.traps;
  const shares = (n: number): { inMean: number; inPred: number } => {
    const env = makeEnv(DEFAULT, { n }), s = t1.demo!.init(env) as { inMean: number; inPred: number };
    return s;
  };
  const small = shares(12), big = shares(200);
  expect(Math.abs(small.inMean - 0.67)).toBeLessThan(0.05);
  expect(Math.abs(big.inMean - 0.17)).toBeLessThan(0.05);
  expect(Math.abs(small.inPred - 0.95)).toBeLessThan(0.02);
  expect(Math.abs(big.inPred - 0.95)).toBeLessThan(0.02);
  for (const seed of [DEFAULT, 2, 12345]) {
    const s = t2.demo!.init(makeEnv(seed, { samples: false })) as { bySession: { ci: number[] }; bySample: { ci: number[] }; meansCI: number[] };
    const w = (ci: number[]): number => ci[1] - ci[0];
    expect(w(s.bySession.ci) / w(s.bySample.ci)).toBeGreaterThan(3);
    expect(Math.abs(w(s.bySession.ci) / w(s.meansCI) - 1)).toBeLessThan(0.3);
  }
});

it('piaskownica: 100 eksperymentów — pokrycie ok. 95', () => {
  const env = makeEnv(DEFAULT, { n: 12, noise: 2, range: 'szeroki', slope: 0.6, x0: 9, boot: 200 });
  const a = lesson.sandbox.actions![0];
  const it0 = a.run(lesson.sandbox.init(env), env);
  let r = it0.next();
  while (!r.done) r = it0.next();
  const exp = (r.value as { exp: { done: number; cover: number; notZero: number } }).exp;
  expect(exp.done).toBe(100);
  expect(exp.cover).toBeGreaterThanOrEqual(88);
  expect(exp.notZero).toBeGreaterThan(30);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const probs: string[] = [];
  for (const n of [6, 200]) for (const range of ['waski', 'szeroki', 'bardzo']) for (const x0 of [1, 9, 15]) for (const slope of [-0.5, 1.5]) for (const noise of [0.5, 4]) {
    const env = makeEnv(DEFAULT, { n, range, x0, slope, noise, boot: 200 });
    probs.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${n}/${range}/${x0}/${slope}/${noise}`));
  }
  expect(probs).toEqual([]);
  for (const n of [12, 50, 200]) { const env = makeEnv(DEFAULT, { n }); const d = lesson.traps[0].demo!; expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 1, n=${n}`)).toEqual([]); }
  for (const samples of [false, true]) { const env = makeEnv(DEFAULT, { samples }); const d = lesson.traps[1].demo!; expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 2, ${samples}`)).toEqual([]); }
  const z3 = task(Z3_ID) as PredictTask;
  for (const answers of [{}, { [Z3_ID]: 'wezszy' }]) { const env = makeEnv(DEFAULT, {}, answers); expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'zadanie 3')).toEqual([]); }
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
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  const z1 = task('9.3-z1') as NumericTask;
  texts.push(...z1.solution);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('zadanie 3: przedział Tarasu ten sam co w krokach, nowy liczony tą samą drogą', () => {
  const z3 = task(Z3_ID) as PredictTask;
  const t = z3.reveal('wezszy', undefined, makeEnv(DEFAULT, {})).truthText;
  expect(t).toContain('zamiast od 0,044 do 1,154');
  const m = /od (\d,\d{3}) do (\d,\d{3}) zamiast/.exec(t)!;
  const num = (v: string): number => Number(v.replace(',', '.'));
  expect(Z3_RATIO).toBeCloseTo((SHOWN.hi - SHOWN.lo) / (num(m[2]) - num(m[1])), 1);
  expect(t).toContain(`węższy, ${String(Z3_RATIO).replace('.', ',')} raza`);
});

it('pułapka 2: krotność z pokazanych szerokości (trzy miejsca)', () => {
  const body = richToPlain(lesson.traps[1].body);
  const m = /szerokość (\d,\d{3}), a po sesjach (\d,\d{3}) — (\d,\d) raza/.exec(body)!;
  const num = (v: string): number => Number(v.replace(',', '.'));
  expect(Math.round((num(m[2]) / num(m[1])) * 10) / 10).toBe(num(m[3]));
});

it('piaskownica: przy prawdziwym nachyleniu 0 wykluczenia zera to fałszywe alarmy', () => {
  const sb = lesson.sandbox!;
  const run = (slope: number): string[] => {
    const env = makeEnv(DEFAULT, { slope, n: 12 });
    let s = sb.init(env);
    const it = sb.actions![0].run(s, env);
    for (let r = it.next(); ; r = it.next()) { if (r.done) { s = r.value; break; } }
    return sb.readouts!(s, env).map((x) => x.label);
  };
  expect(run(0)).toContain('przedział wyklucza zero (fałszywe alarmy)');
  expect(run(0.6)).toContain('przedział wyklucza zero (moc)');
});
