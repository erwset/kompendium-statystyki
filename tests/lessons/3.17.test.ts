import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BUDGET, PREDICT_VALLEY, type State } from '../../src/lessons/3.17/lesson';
import * as M from '../../src/lessons/3.17/model';
import { zoneFrameMs } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_VALLEY]: 4, [PREDICT_BUDGET]: 37 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sandEnv = (seed: number, p: Record<string, number | boolean> = {}): ReturnType<typeof makeEnv> =>
  makeEnv(seed, { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), ...p });

describe('liczby ze wzorów zgodne ze scipy (docs/specs/3.17.md, przeliczone w Pythonie)', () => {
  it('Arena: średnia, wariancja, szanse progu, Bayes, percentyle', () => {
    expect(M.MEAN).toBeCloseTo(19.6, 9);
    expect(M.VAR).toBeCloseTo(23.44, 9);
    expect(M.TOTAL_SD).toBeCloseTo(4.841487, 5);
    expect(M.SF_WEAK).toBe(0.933);
    expect(M.SF_STRONG).toBe(0.0013);
    expect(M.SF_MIX).toBe(0.374);
    expect(M.mixSf(M.ARENA, 22)).toBeCloseTo(0.374087, 5);
    expect(M.SF_BELL).toBeCloseTo(0.310048, 5);
    expect(M.TAIL_MIX).toBeCloseTo(0.002484, 5);
    expect(M.TAIL_BELL).toBeCloseTo(0.015853, 5);
    expect(M.responsibility(M.ARENA, 0, 21)).toBeCloseTo(0.672505, 5);
    expect(M.responsibility(M.ARENA, 0, 18)).toBeCloseTo(0.002399, 5);
    expect(M.BOUNDARY).toBeCloseTo(20.680207, 4);
    expect(M.MISS).toBeCloseTo(0.011940, 5);
    expect(M.Q_WEAK).toBe(28.3);
    expect(M.Q_STRONG).toBe(19.3);
    expect(M.Q_AVG).toBe(22.9);
    expect(M.Q_MIX).toBeCloseTo(27.300699, 3);
    expect(M.Q_BELL).toBeCloseTo(27.563538, 3);
    expect(M.mixQuantile(M.ARENA, 0.99)).toBeCloseTo(28.919928, 3);
    expect(M.mixQuantile(M.ARENA, 0.5)).toBeCloseTo(17.933748, 3);
    expect(M.ABOVE_AVG).toBeCloseTo(0.341425, 4);
  });
  it('dwa garby: 4 ms przy równych udziałach, ok. 4,9 ms przy 40/60, 2,6 odchylenia przy 36/64', () => {
    expect(M.TWO_HUMPS_EQUAL).toBeGreaterThan(4);
    expect(M.TWO_HUMPS_EQUAL).toBeLessThanOrEqual(4.1 + 1e-9);
    expect(M.TWO_HUMPS_ARENA).toBeCloseTo(4.9, 9);
    expect(M.firstTwoHumps(M.G_SHARE) / M.SD).toBeCloseTo(2.6, 1);
    expect(M.humps(M.twoGroups(0.5, 3.9))).toBe(1);
    expect(M.humps(M.twoGroups(0.5, 4.2))).toBe(2);
    expect(M.humps(M.ARENA)).toBe(2);
    expect(M.humps(M.GALERIA)).toBe(1);
  });
  it('Galeria i zmiana składu; Warsztat', () => {
    expect(M.G_WEAK).toBeCloseTo(17.1875, 9);
    expect(M.G_MEDIUM).toBeCloseTo(13.75, 9);
    expect(M.mixSf(M.GALERIA, M.T60)).toBeCloseTo(0.258028, 5);
    expect(M.T60).toBe(16.7);
    expect(M.W_AFTER * M.M_WEAK + (1 - M.W_AFTER) * M.M_STRONG).toBeCloseTo(18.7, 9);
    expect(zoneFrameMs(M.WS_ZONE, 0)).toBeCloseTo(19.53125, 6);
    expect(zoneFrameMs(M.WS_ZONE, 2)).toBeCloseTo(12.5, 6);
  });
});

it('przeliczenie inną drogą (3 ziarna): udział słabych, rozbicie wariancji z danych, sesje ponad budżetem', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('maszyna') + 1];
    const xs = s.data!.values;
    const hw = s.data!.hw;
    let weak = 0;
    for (const g of hw) if (g === 0) weak++;
    expect(weak).toBe(400);
    expect(formulasAt(idx('maszyna'), states, env)[0].result.value).toBe(weak / 1000);
    // wariancja z danych: wewnątrz + między = wariancja całości (przez liczbę sesji)
    let tot = 0;
    for (const v of xs) tot += v;
    const m = tot / xs.length;
    let ss = 0;
    for (const v of xs) ss += (v - m) ** 2;
    const d = M.dataSplit(s.data!);
    expect(d.within + d.between).toBeCloseTo(ss / xs.length, 9);
    let above = 0;
    for (const v of xs) if (v > 22) above++;
    const f = formulasAt(idx('budzet'), states, env);
    expect(f[2].result.value).toBeCloseTo(above / 1000, 12);
    expect(Math.abs(above / 1000 - 0.374)).toBeLessThan(0.06);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) if (!f.expr.includes('(')) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('typowe pomyłki w predykcjach są „daleko” (ziarna 1–20)', () => {
  const pv = lesson.steps[idx('garby')].predict as PredictTask;
  const pb = lesson.steps[idx('budzet')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    for (const g of [0.5, 1, 1.5, 2]) expect(pv.reveal(g, states[idx('garby')], env).verdict).toBe('daleko');
    expect(pv.reveal(4, states[idx('garby')], env).verdict).toBe('trafione');
    for (const g of [30, 31, 32]) expect(pb.reveal(g, states[idx('budzet')], env).verdict).toBe('daleko');
    expect(pb.reveal(37, states[idx('budzet')], env).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('3.17-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(4.583667, 5);
  expect(gradeTask(z1, '4,58 ms').correct).toBe(true);
  expect(gradeTask(z1, '4,6').correct).toBe(true);
  for (const w of ['2', '4,12', '21,01', '5,32']) expect(gradeTask(z1, w).correct).toBe(false);
  const z2 = task('3.17-z2') as NumericTask;
  // sesja 20 ms (krok 6 liczy 21 ms): 0,4 × 0,0088 / (0,4 × 0,0088 + 0,6 × 0,0270) = 0,00352 / 0,01972 (Python)
  expect(z2.answer).toBeCloseTo(0.178499, 5);
  expect(gradeTask(z2, '0,18').correct).toBe(true);
  for (const w of ['0,25', '0,4', '0,67']) expect(gradeTask(z2, w).correct).toBe(false);
  expect(z2.prompt).toContain('20 ms');
  expect(z2.hints[1]).toContain('0,4 × 0,0088 = 0,00352 dla słabego i 0,6 × 0,0270 = 0,0162 dla mocnego');
  const z3 = task('3.17-z3') as PredictTask;
  const env3 = makeEnv(DEFAULT, {});
  const st3 = z3.demo!.init(env3);
  for (const g of [2.5, 3, 3.5]) expect(z3.reveal(g, st3, env3).verdict, String(g)).toBe('trafione');
  for (const g of [0, 1, 2, 6]) expect(z3.reveal(g, st3, env3).verdict, String(g)).toBe('daleko');
  expect(z3.reveal(4, st3, env3).verdict).toBe('blisko');
  expect(z3.reveal(4, st3, env3).comment).toContain('To próg dla odchylenia 2 ms z kroku 4; tu grupy są węższe.');
  expect(z3.prompt).toContain('odchylenie 1,5 ms');
});

it('zadanie 4 (manipulacja): przy prawdzie generatora zalicza na 5 ziarnach, przy złych i zamienionych ustawieniach nie', () => {
  const z4 = task('3.17-z4') as ManipulationTask;
  for (const seed of [DEFAULT, 1, 2, 3, 12345]) {
    const run = (p: Record<string, number>): boolean => {
      const env = makeEnv(seed, p);
      return z4.check(z4.demo.init(env), env).ok;
    };
    expect(run({ udzial: 35, prawy: 19.5, lewy: 12.5 })).toBe(true);
    expect(run({ udzial: 35, prawy: 19.5, lewy: 13.2 })).toBe(false);
    expect(run({ udzial: 65, prawy: 12.5, lewy: 19.5 })).toBe(false);
    expect(run({ udzial: 40, prawy: 19.5, lewy: 12.5 })).toBe(false);
  }
});

it('zadanie 3: lampka zapala się przy 3,1 ms (odchylenie 1,5 ms)', () => {
  const z3 = task('3.17-z3') as PredictTask;
  const demo = z3.demo as Demo<{ diff: number; lamp: number | null }>;
  const env = makeEnv(DEFAULT, {});
  const gen = demo.actions![0].run(demo.init(env), env);
  let r = gen.next();
  while (!r.done) r = gen.next();
  expect(r.value.lamp).toBeCloseTo(3.1, 9);
});

it('piaskownica przy ustawieniach domyślnych = te same sesje co kroki', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const env = sandEnv(DEFAULT);
  const sb = lesson.sandbox.init(env) as { data: M.Data };
  expect(sb.data.values).toEqual(states[1].data!.values);
  expect(sb.data.hw).toEqual(states[1].data!.hw);
});

it('podpisy w kadrze: kroki (3 ziarna, suwaki na skrajach), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const p of [{ roznica: 0, udzial: 5 }, { roznica: 12, udzial: 95 }, { kolor: false }] as Array<Record<string, number | boolean>>)
    runSteps(lesson, DEFAULT, p, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(p)}/${i}`)).toEqual([]));
  const sandCases: Array<Record<string, number | boolean>> = [
    {}, { budzet: 10 }, { budzet: 35 }, { slaby: 10, mocny: 35, odchylenie: 5 }, { slaby: 35, mocny: 10, odchylenie: 0.5, n: 100 },
    { udzial: 0 }, { udzial: 100, trzecia: true }, { n: 10000, kolor: true, dzwon: false, trzecia: true },
  ];
  for (const p of sandCases) {
    const env = sandEnv(DEFAULT, p);
    const st = lesson.sandbox.init(env);
    expect(labelProblems(lesson.sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    for (const r of lesson.sandbox.readouts!(st, env)) expect(r.text).not.toMatch(/NaN|Infinity|undefined/);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo!;
    const variants = demo.params.length && demo.params[0].kind === 'toggle' ? [{ kolor: false }, { kolor: true }] : [{ przed: 0, po: 100 }, { przed: 100, po: 0 }, { przed: 40, po: 30 }, { przed: 50, po: 50 }];
    for (const p of variants) {
      const env = makeEnv(DEFAULT, p);
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(p)}`)).toEqual([]);
    }
  }
  const z3 = task('3.17-z3') as PredictTask;
  const z4 = task('3.17-z4') as ManipulationTask;
  for (const [demo, p] of [[z3.demo!, {}], [z4.demo, { udzial: 5, prawy: 26, lewy: 6 }], [z4.demo, { udzial: 95, prawy: 10, lewy: 20 }]] as Array<[Demo<unknown>, Record<string, number>]>) {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, JSON.stringify(p))).toEqual([]);
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 40; i++) step.animate.frame(states[k], states[k + 1], i / 40, env);
    expect((performance.now() - t0) / 39).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('teksty: liczby kroków z pokazanych zaokrągleń', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('budzet')).toContain('0,4 × 0,933 + 0,6 × 0,0013 = 0,374');
  expect(what('wariancja')).toContain('0,4 × 0,6 × 9 × 9 = 19,44');
  expect(what('czyje')).toContain('0,3732 / 0,374 = 99,8%');
  expect(what('czyje')).toContain('= 0,4 × 0,0270 / (0,4 × 0,0270 + 0,6 × 0,0088) = 0,0108 / (0,0108 + 0,00528) ≈ 0,67');
  const f6 = formulasAt(idx('czyje'), states, env).map(formulaText).join('\n');
  expect(f6).toContain('0,4 × 0,0270 / ( 0,4 × 0,0270 + 0,6 × 0,0088 ) = 0,67');
  const st1 = what('maszyna');
  expect(st1).toContain('dokładnie w proporcji 40/60');
  expect(st1).toContain('ok. 15 sesji');
  const v = (lesson.steps[idx('dolina')]?.predict as PredictTask | undefined) ?? lesson.steps.map((s) => s.predict).find((p) => p?.id === PREDICT_VALLEY)!;
  expect(v.reveal(1, states[0], env).comment).toContain('Myśl „każda różnica daje dwa garby” nie działa');
  // piaskownica: średnia i percentyle z jednym miejscem, jak w krokach
  const sEnv = sandEnv(DEFAULT);
  const ro = lesson.sandbox.readouts!(lesson.sandbox.init(sEnv), sEnv).map((r) => `${r.label}: ${r.text}`).join('\n');
  expect(ro).toContain('p95 całości / ważona średnia p95 grup: 27,3 ms / 22,9 ms');
  expect(ro).toContain('dzwon całości: p95: 27,6 ms');
  expect(ro).toMatch(/średnia: wzór \/ dane: 19,6 ms \/ \d+,\d ms/);
  expect(what('percentyle')).toContain('0,4 × 28,3 + 0,6 × 19,3 = 22,9 ms');
  expect(what('percentyle')).toContain('34% sesji');
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('31% sesji');
});
