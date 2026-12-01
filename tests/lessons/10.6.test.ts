import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { normalSf } from '../../src/stats/dist';
import lesson, { ARL0, ARL1, BOTH_WEEK, CUS_WEEK, E_FINAL, E_OLD, PREDICT_ALARMS, PREDICT_FIRST, alarmsVerdict, type State } from '../../src/lessons/10.6/lesson';
import * as M from '../../src/lessons/10.6/model';
import { Z1_ANSWER, Z2_ANSWER, Z3_ARL, cusumGuessVerdict } from '../../src/lessons/10.6/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, lessonDemos, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ALARMS]: 7.6, [PREDICT_FIRST]: 'cusum' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const B = M.BASE_WEEKS * M.H_WEEK;
const plainWhat = (seed: number, id: string, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

it('przeliczenie inną drogą: stara reguła i środek o 20:00 (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const xs = states[0].raw, base = xs.slice(0, B), obs = xs.slice(B);
    let m = 0; for (const v of base) m += v; m /= base.length;
    let ss = 0; for (const v of base) ss += (v - m) ** 2;
    const s = Math.sqrt(ss / (base.length - 1));
    let n = 0; for (const v of obs) if (Math.abs(v - m) > 2 * s) n++;
    expect(formulasAt(idx('stara'), states, env)[0].result.value).toBeCloseTo(Math.round(m * 100) / 100 + Math.round(2 * Math.round(s * 100)) / 100, 6);
    expect(plainWhat(seed, 'stara')).toContain(n === 0 ? 'nie dała żadnego alarmu' : `dała ${n} alarm`);
    let s20 = 0; for (let t = 20; t < B; t += 24) s20 += xs[t];
    expect(formulasAt(idx('sezon'), states, env)[0].result.value).toBeCloseTo(Math.round(Math.round(s20 * 100) / 100 / 28 * 100) / 100, 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of [{}, { incydent: false, pogorszenie: false, k: 3.4 }] as Params[]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(20);
    }
  }
});

it('liczby ze specyfikacji (bez losowania)', () => {
  expect(M.K_BUDGET).toBe(2.75);
  expect(E_OLD).toBeCloseTo(7.644, 3);
  expect(E_FINAL).toBeCloseTo(0.454, 3);
  expect(M.expectedFalse(2.7)).toBeCloseTo(1.16, 2);
  expect(M.expectedFalse(2.8)).toBeCloseTo(0.86, 2);
  expect(M.TOTAL_SD).toBeCloseTo(0.84, 2);
  const se = M.staticExpected(2);
  expect(se.total).toBeCloseTo(5.55, 2);
  expect(se.evening).toBeCloseTo(4.54, 2);
  expect(se.night).toBeCloseTo(0.88, 2);
  expect(ARL0).toBe(465);
  expect(CUS_WEEK).toBeCloseTo(0.361, 3);
  expect(BOTH_WEEK).toBeCloseTo(0.815, 3);
  expect(ARL1).toBeCloseTo(10.4, 1);
  expect(M.cusumArl(2)).toBeCloseTo(4.0, 1);
  expect(1 / M.hourAlarmChance(2.75, 1)).toBeCloseTo(24.9, 1);
});

it('typowe pomyłki w predykcjach nigdy nie są „blisko”', () => {
  for (const g of [0, 1]) expect(alarmsVerdict(g)).toBe('daleko');
  expect(alarmsVerdict(7.6)).toBe('trafione');
  expect(alarmsVerdict(8.4)).toBe('trafione');
  const p = lesson.steps[idx('cusum')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p.reveal('progowa', states[idx('cusum') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('cusum', states[idx('cusum') + 1], env).verdict).toBe('trafione');
  }
  for (const g of [1, 10, 48]) expect(cusumGuessVerdict(g)).toBe('daleko');   // 10 = wynik z lekcji dla 1 rozrzutu
  expect(cusumGuessVerdict(4)).toBe('trafione');
  expect(Z3_ARL).toBeCloseTo(4.0, 1);
});

it('klucze odpowiedzi zadań', () => {
  expect(Z1_ANSWER).toBe(2.8);
  const z1 = task('10.6-z1') as ManipulationTask;
  for (const seed of [DEFAULT, 2]) {
    for (let i = 0; i <= 20; i++) {
      const k = Math.round((2 + i * 0.1) * 10) / 10, env = makeEnv(seed, { k });
      expect(z1.check(z1.demo.init(env), env).ok, `k = ${k}`).toBe(k === 2.8);
    }
  }
  const z2 = task('10.6-z2') as NumericTask;
  expect(Z2_ANSWER).toBeCloseTo(60.68, 2);   // 0,7 / (0,7 + 0,4536)
  expect(gradeTask(z2, '60,7%').correct).toBe(true);
  expect(gradeTask(z2, '61').correct).toBe(true);
  for (const w of ['70', '99,7', '75,5', '46,9']) expect(gradeTask(z2, w).correct).toBe(false);
});

it('symulacje potwierdzają liczby w tekstach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const run = (cfg: Partial<M.SimCfg>): M.SimAcc => {
    const g = M.simulate({ baseWeeks: 4, memory: 0, mode: 'sezonowe', spread: 'sd', k: M.K_BUDGET, ck: 0.5, ch: 5, shift: 0, ...cfg }, makeEnv(DEFAULT, {}).rng(M.STREAM_SIM));
    let s = g.next(); while (!s.done) s = g.next();
    return s.value;
  };
  expect(Math.abs(run({}).thr / 1000 - M.SIM_ESTIMATED)).toBeLessThan(0.15);
  expect(Math.abs(run({ mode: 'osobno', baseWeeks: 2 }).thr / 1000 - M.SIM_PER_HOUR_SD)).toBeLessThan(0.3);
  expect(Math.abs(run({ mode: 'osobno', baseWeeks: 2, spread: 'mad' }).thr / 1000 - M.SIM_PER_HOUR_MAD)).toBeLessThan(0.4);
  const mem = run({ memory: 0.6 });
  expect(mem.cus / 1000).toBeGreaterThan(5 * CUS_WEEK);   // „wielokrotnie więcej”
  expect(Math.abs(mem.thr / 1000 - M.SIM_ESTIMATED)).toBeLessThan(0.3);   // „mniej więcej tyle samo”
  // reguła z odpowiedzi: mediana i MAD z 4 tygodni
  const rule = run({ spread: 'mad', k: M.K_FINAL, ch: M.CUSUM_H });
  expect(Math.abs(rule.thr / 1000 - M.SIM_RULE_THR)).toBeLessThan(0.08);
  expect(Math.abs(rule.cus / 1000 - M.SIM_RULE_CUS)).toBeLessThan(0.08);
  const fin = run({ spread: 'mad', k: M.K_RULE, ch: M.CUSUM_H_RULE });
  expect(Math.abs(fin.thr / 1000 - M.SIM_FINAL_THR)).toBeLessThan(0.08);
  expect(Math.abs(fin.cus / 1000 - M.SIM_FINAL_CUS)).toBeLessThan(0.08);
  expect((fin.thr + fin.cus) / 1000).toBeLessThan(M.BUDGET);
  expect((rule.thr + rule.cus) / 1000).toBeGreaterThan(M.BUDGET);
});

describe('poprawki po recenzji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  it('krok 8: wzór obiecuje 0,815, symulacja pokazuje ponad budżet; reguła po symulacji w budżecie', () => {
    const t = plainWhat(DEFAULT, 'odpowiedz');
    expect(t).toContain('0,454 + 0,361 = 0,815 fałszywego alarmu tygodniowo');
    expect(t).toContain('ok. 0,95 + 0,67 = 1,62 alarmu tygodniowo, czyli ponad budżet');
    expect(t).toContain('próg k = 3,25 i próg sumy 6: w symulacji ok. 0,45 + 0,27 = 0,72 tygodniowo');
    expect(t).toContain('łapie wtedy średnio po ok. 12 godzinach, a nie po 2 dniach');
    expect(M.SIM_FINAL_THR + M.SIM_FINAL_CUS).toBeLessThanOrEqual(M.BUDGET);
    expect(M.SIM_RULE_THR + M.SIM_RULE_CUS).toBeGreaterThan(M.BUDGET);
    expect(M.cusumArl(1, 0.5, 6)).toBeCloseTo(12.37, 1);
    expect(richToPlain(resolveText(lesson.steps[idx('odpowiedz')].why, states[idx('odpowiedz') + 1], env))).not.toContain('większy rozrzut niż odchylenie');
  });
  it('krok 7: szansa 0,0401 ma wzór; krok 2: skąd 0,793; krok 5: nawias', () => {
    const f7 = formulasAt(idx('cusum'), states, env).map(formulaText);
    expect(f7[0]).toBe('0,0401 + 0,0001 = 0,0402');
    expect(plainWhat(DEFAULT, 'cusum')).toContain('już tylko o 2,75 − 1 = 1,75 rozrzutu, a to zdarza się z szansą 0,0401');
    const f2 = formulasAt(idx('karta'), states, env)[0];
    expect(f2.note).toContain('O 20:00 rytm to +1,45 ms, więc wystarczy szum +0,23 ms: szansa 0,28. Suma tych szans po 24 godzinach to 0,793.');
    expect(formulaText(formulasAt(idx('budzet'), states, env)[1])).toBe('1 / ( 2 × 168 ) = 0,002976');
  });
  it('pułapka 3 z 4 miejscami; zadania nie powtarzają wyników z kroków i pułapek', () => {
    expect(lesson.traps.find((t) => t.id === 'pewny-alarm')!.body).toContain('0,4000 / 0,8536 = 46,9%');
    const z3 = task('10.6-z3') as PredictTask;
    expect(z3.prompt).toContain('o 0,8 ms, czyli o 2 rozrzuty szumu');
    expect(z3.prompt).not.toContain(' 0,4 ms');
  });
});

it('przebieg domyślny: alarmy starej reguły wieczorem, CUSUM szybszy, bez fałszywych przed zmianą', () => {
  const xs = runSteps(lesson, DEFAULT, {}, ANSWERS).states[0].raw;
  const old = M.analyze(xs, B, 'stale', 'sd', 2);
  expect(old.alarms.length).toBeGreaterThanOrEqual(5);
  expect(old.alarms.filter((t) => t % 24 >= 18 && t % 24 <= 21).length).toBeGreaterThanOrEqual(old.alarms.length - 1);
  const st = M.withEvents(xs, 4, { incident: true, step: 0.4, spike: false });
  const a = M.analyze(st, B, 'sezonowe', 'mad', 2.75);
  const ht = M.hoursToAlarm(a.alarms)!, hc = M.hoursToAlarm(a.cusum.alarms)!;
  expect(hc).toBeLessThan(ht - 5);
  expect([...a.alarms, ...a.cusum.alarms].filter((t) => t < M.STEP_HOUR)).toEqual([]);
  expect(plainWhat(DEFAULT, 'cusum')).toContain(`karta progowa zaalarmowała po ${ht} godzinach, a karta CUSUM po ${hc} godzinach`);
});

it('teksty zależne od przełączników', () => {
  expect(plainWhat(DEFAULT, 'odporny', { incydent: false })).toContain('Incydent jest wyłączony');
  expect(plainWhat(DEFAULT, 'odporny')).toContain('Rozrzut z odchylenia rośnie do');
  expect(plainWhat(DEFAULT, 'cusum', { pogorszenie: false })).toContain('Pogorszenie jest wyłączone');
  for (const seed of [DEFAULT, 2, 12345]) {
    const t = plainWhat(seed, 'odporny');
    const [sd, rob] = [/rośnie do (\d+,\d+) ms/.exec(t)![1], /= (\d+,\d+) ms, połowa pasa/.exec(t)![1]].map((v) => Number(v.replace(',', '.')));
    expect(sd).toBeGreaterThan(rob + 0.05);   // incydent zawyża odchylenie, nie MAD
  }
});

const sceneProblems = (v: SceneSpec, area: { W: number; H: number }, at: string): string[] => labelProblems(v, area.W, area.H, at);
it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{}, { k: 2, incydent: false, pogorszenie: false }, { k: 4 }] as Params[]) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(sceneProblems(v, AREA.kroki, `${seed}/${i}`)).toEqual([]));
    }
  }
  for (const { where, demo } of lessonDemos(lesson)) {
    const area = where === 'piaskownica' ? AREA.piaskownica : where.startsWith('pułapka') ? AREA.pulapki : AREA.zadania;
    for (const variant of demoVariants((demo as Demo<unknown>))) {
      const env = makeEnv(DEFAULT, variant.params);
      expect(sceneProblems(demo.view(demo.init(env), env), area, `${where}, ${variant.label}`)).toEqual([]);
    }
  }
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

describe('słownik', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('terminy lekcji wprowadzone w swoich krokach', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const at = (id: string): string => resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env);
    expect(at('stara')).toContain('[[anomalia|');
    expect(at('karta')).toContain('[[karta kontrolna|');
    expect(at('sezon')).toContain('[[próg sezonowy]]');
    expect(at('cusum')).toContain('[[karta CUSUM|');
    for (const id of ['anomalia', 'karta kontrolna', 'okres bazowy', 'próg sezonowy', 'karta CUSUM', 'średni czas do alarmu']) expect(findTerm(id), id).toBeDefined();
  });
});

it('ogon na budżet', () => {
  expect(normalSf(M.K_EXACT) * 2 * 168).toBeCloseTo(1, 9);
});
