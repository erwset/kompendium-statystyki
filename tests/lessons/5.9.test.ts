import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_MEAN, PREDICT_SHARE, type State } from '../../src/lessons/5.9/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SHARE]: 'mniejszy', [PREDICT_MEAN]: 20.1 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sp = (s: string): string => s.replace(/ /g, ' ');
const plainAll = (seed: number, params = {}): string[] => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return lesson.steps.flatMap((s, k) => [sp(richToPlain(resolveText(s.what, states[k + 1], env))), sp(richToPlain(resolveText(s.why, states[k + 1], env)))]);
};

it('przeliczenie inną drogą: suma wag, odsetek i średnie z surowego dnia (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[idx('suma') + 1].day!;
    let w = 0, err = 0, tw = 0, rows = 0, tr = 0;
    for (const [k, p, m, isErr] of [[d.kN, d.pN, d.meanN, 0], [d.kE, d.pE, d.meanE, 1]] as const) {
      w += k / p; rows += k; tw += (k * m) / p; tr += k * m;
      if (isErr) err += k / p;
    }
    const [total, share] = formulasAt(idx('suma'), states, env);
    expect(total.result.value).toBeCloseTo(w, 6);
    expect(share.result.value).toBeCloseTo(err / w, 12);
    const [naive, weighted] = formulasAt(idx('srednia'), states, env);
    expect(naive.result.value).toBeCloseTo(tr / rows, 9);
    expect(weighted.result.value).toBeCloseTo(tw / w, 9);
    // średnia z wagami blisko prawdy 20,12 ms (rozrzut ok. 0,02 ms), średnia bez wag ok. 1 ms wyżej
    expect(Math.abs(weighted.result.value - 12_675_000 / 630_000)).toBeLessThan(0.1);
    expect(naive.result.value - weighted.result.value).toBeGreaterThan(0.8);
  }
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
  for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
});

it('krok Kisha: suwak na skrajach i kotwice 63 271 / 6 330', () => {
  for (const [pN, rows, kish] of [[10, 65_700, 63_271], [1, 9_270, 6_330]] as const) {
    const { states } = runSteps(lesson, DEFAULT, { pN }, ANSWERS);
    const d = states[idx('kish') + 1].kishDay!;
    expect(d.pN).toBeCloseTo(pN / 100, 12);
    const w = d.kN / d.pN + d.kE, sq = d.kN / d.pN ** 2 + d.kE, k = (w * w) / sq;
    expect(Math.abs(d.kN + d.kE - rows) / rows).toBeLessThan(0.05);
    expect(Math.abs(k - kish) / kish).toBeLessThan(0.05);
  }
  const all = runSteps(lesson, DEFAULT, { pN: 100 }, ANSWERS).states[idx('kish') + 1].kishDay!;
  expect(all.kN).toBe(627_000);
  expect(plainAll(DEFAULT).join(' ')).toContain('63 271 efektywnych z 65 700 wierszy');
  expect(plainAll(DEFAULT).join(' ')).toContain('6 330 z 9 270 wierszy');
});

it('predykcje: nazwane pomyłki zawsze „daleko” (ziarna 1–20)', () => {
  const pm = lesson.steps[idx('srednia')].predict as PredictTask, ps = lesson.steps[idx('raport')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[idx('srednia') + 1].day!, naive = (d.kN * d.meanN + d.kE * d.meanE) / (d.kN + d.kE);
    expect(pm.reveal(naive, states[idx('srednia') + 1], env).verdict).toBe('daleko');
    expect(pm.reveal(Math.round(naive * 100) / 100, states[idx('srednia') + 1], env).verdict).toBe('daleko');
    expect(pm.reveal(20.12, states[idx('srednia') + 1], env).verdict).toBe('trafione');
    expect(ps.reveal('taki', states[idx('suma') + 1], env).verdict).toBe('daleko');
    expect(ps.reveal('mniejszy', states[idx('suma') + 1], env).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('5.9-z1') as NumericTask, z2 = task('5.9-z2') as NumericTask;
  expect(z1.answer).toBe(627_167);
  expect(gradeTask(z1, '627 167').correct).toBe(true);
  expect(gradeTask(z1, '65 405').correct).toBe(false);
  expect(gradeTask(z1, '654 050').correct).toBe(false);
  expect(z2.answer).toBeCloseTo(0.47627, 4);
  expect(gradeTask(z2, '0,48%').correct).toBe(true);
  expect(gradeTask(z2, '4,57').correct).toBe(false);
  const z3 = task('5.9-z3') as PredictTask;
  const r = z3.reveal(6_330, undefined, makeEnv(DEFAULT, {}));
  expect(r.verdict).toBe('trafione');
  expect(sp(r.truthText)).toContain('6 330 przy 9 270');
  expect(z3.reveal(9_270, undefined, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
  expect(z3.reveal(5_800, undefined, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
  expect(z3.reveal(6_900, undefined, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
  const why = (id: string, opt: string): string => sp(richToPlain((task(id) as Extract<Task, { kind: 'wybor' }>).options.find((o) => o.id === opt)!.why));
  expect(why('5.9-z4', 'c')).toContain('12 675 000 / 65 700 = 192,9 ms');
  expect(why('5.9-z4', 'd')).toContain('1 389 000 / 630 000 = 2,2 ms');
  expect(why('5.9-z4', 'a')).toContain('21,14 zamiast 20,12 ms');
  expect(sp(richToPlain((task('5.9-z5') as Extract<Task, { kind: 'znajdz-blad' }>).correctReasoning))).toContain('1 000 / 31 000 = 3,2%');
});

it('z5: błędne są fragmenty 3 i 4; Kish pokazuje kwadraty wag', () => {
  const z5 = task('5.9-z5') as Extract<Task, { kind: 'znajdz-blad' }>;
  expect(gradeTask(z5, ['s3', 's4']).correct).toBe(true);
  expect(gradeTask(z5, ['s3']).correct).toBe(false);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('kish');
  const what = sp(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)));
  expect(what).toMatch(/ × 10² \+ [\d ]+ × 1²\) = /);
  expect(formulaText(formulasAt(k, states, env)[0])).toContain(' 10 ² + ');
});

it('teksty kotwic: pytanie i odpowiedź', () => {
  const q = sp(richToPlain(lesson.question as string));
  expect(q).toContain('65 700 wierszy');
  expect(q).toContain('4,6% zdarzeń');
  const all = plainAll(DEFAULT).join(' ');
  expect(all).toContain('62 700 + 3 000 = 65 700');
  expect(all).toContain('62 700 × 10 + 3 000 × 1 = 630 000');
  expect(all).toContain('Prawda w Stacji: 20,12 ms');
  expect(all).toContain('2 500 / 105 = 23,8');
  expect(all).toContain('= 20,05 ms');
  expect(all).toContain('ok. 0,48% (nie 4,6%)');
});

it('Kish: zastrzeżenie, że nie dotyczy odsetka błędów ani czasu klatki (krok, zadanie 3, słownik)', () => {
  const all = plainAll(DEFAULT).join(' ');
  expect(all).toContain('Kish opisuje cenę wag tylko dla wielkości niezwiązanych z typem zdarzenia');
  expect(all).toContain('Odsetek błędów i czas klatki to wyjątek');
  const z3 = task('5.9-z3') as PredictTask;
  expect(z3.prompt).toContain('niezwiązane z typem zdarzenia');
  expect(z3.explanation).toContain('Kish ich nie opisuje');
  expect(findTerm('efektywna liczebność Kisha')!.definition).toContain('niezwiązanej z tym, od czego zależy waga');
});

it('przebieg domyślny: oszacowanie z wag różni się od prawdy, ale o mniej niż 1%', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const d = states[idx('suma') + 1].day!, w = d.kN / d.pN + d.kE;
  expect(w).not.toBe(630_000);
  expect(Math.abs(w - 630_000)).toBeLessThan(6_300);
});

it('piaskownica: równe szanse → wynik bez wag = z wagami, Kish = liczba wierszy', () => {
  const sb = lesson.sandbox as Demo<any>;
  for (const p of [5, 37, 100]) {
    const env = makeEnv(DEFAULT, { pN: p, pE: p, nError: 3_000, weighted: true });
    const ro = sb.readouts!(sb.init(env), env);
    const val = (label: string): number => ro.find((r) => r.label === label)!.value!;
    expect(val('średnia bez wag')).toBeCloseTo(val('średnia z wagami'), 9);
    expect(val('odsetek błędów bez wag')).toBeCloseTo(val('odsetek błędów z wagami'), 12);
    expect(val('efektywna liczebność Kisha')).toBe(val('wierszy w próbie'));
  }
  // domyślne ustawienia = dzień z kroków
  const env = makeEnv(DEFAULT, {});
  const day = runSteps(lesson, DEFAULT, {}, ANSWERS).states[idx('szanse') + 1].day;
  expect(sb.init(env).day).toEqual(day);
});

it('piaskownica: „Losuj 200 dni” — rozrzut sumy z wag bliski √(627 000 × 0,9 / 0,1)', () => {
  const sb = lesson.sandbox as Demo<any>, env = makeEnv(DEFAULT, {});
  const gen = sb.actions![0].run(sb.init(env), env);
  let r = gen.next();
  while (!r.done) r = gen.next();
  const sims: number[] = r.value.sims;
  expect(sims.length).toBe(200);
  const m = sims.reduce((a, b) => a + b, 0) / sims.length, sd = Math.sqrt(sims.reduce((a, b) => a + (b - m) ** 2, 0) / (sims.length - 1));
  expect(Math.abs(m - 630_000)).toBeLessThan(4 * 2_376 / Math.sqrt(200));
  expect(sd / 2_376).toBeGreaterThan(0.8);
  expect(sd / 2_376).toBeLessThan(1.2);
  expect(labelProblems(sb.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'po 200 dniach')).toEqual([]);
});

it('pułapki: waga na sztywno zaniża drugą połowę okresu o ok. połowę; wielka waga zwiększa rozrzut', () => {
  const t2 = lesson.traps[1].demo as Demo<any>, env = makeEnv(DEFAULT, {});
  const days = t2.init(env).days as Array<{ day: number; fixed: number; stored: number }>;
  for (const d of days) {
    expect(Math.abs(d.stored - 630_000)).toBeLessThan(6 * Math.sqrt(627_000 * 0.95 / 0.05));
    if (d.day >= 8) expect(d.fixed / 630_000).toBeLessThan(0.53);
  }
  const t3 = lesson.traps[2].demo as Demo<any>;
  const spread = (heavy: boolean): number => t3.readouts!(t3.init(makeEnv(DEFAULT, { heavy })), makeEnv(DEFAULT, { heavy }))[0].value!;
  expect(spread(true)).toBeGreaterThan(2 * spread(false));
});

it('podpisy w kadrze: kroki (3 ziarna, suwak na skrajach), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const pN of [1, 100]) runSteps(lesson, DEFAULT, { pN }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `pN=${pN}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const params of [{}, { pN: 1, pE: 1, nError: 300 }, { pN: 100, pE: 100, nError: 30_000 }, { weighted: false }] as Array<Record<string, number | boolean>>) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  for (const trap of lesson.traps) for (const v of [false, true]) {
    const demo = trap.demo!, env = makeEnv(DEFAULT, { [demo.params[0].id]: v });
    expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v}`)).toEqual([]);
  }
  const z3 = task('5.9-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('scena zadania 3 nie zdradza wyniku', () => {
  const z3 = task('5.9-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  const json = JSON.stringify(z3.demo!.view(z3.demo!.init(env), env));
  expect(sp(json)).not.toContain('6 330');
  expect(json).not.toContain('Kisha');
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
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
