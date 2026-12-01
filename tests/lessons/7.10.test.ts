import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { fmtPct } from '../../src/engine/format';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_RATE, type State } from '../../src/lessons/7.10/lesson';
import { sandbox, type SandboxState } from '../../src/lessons/7.10/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RATE]: 22 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

/** Wartość p liczona od nowa z surowych średnich świata (bez funkcji z model.ts). */
function pathFromRaw(w: { before: number; dayMeans: number[] }, nBefore: number, perDay: number, sd: number): number[] {
  const out: number[] = [];
  let sum = 0;
  w.dayMeans.forEach((m, i) => {
    sum += m;
    const n = perDay * (i + 1), z = (sum / (i + 1) - w.before) / (sd * Math.sqrt(1 / nBefore + 1 / n));
    // p dwustronne z dzwonu przez erfc (przybliżenie Abramowitza–Stegun 7.1.26 wystarcza do 1e-6)
    const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
    const erfc = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
    out.push(erfc);
  });
  return out;
}

it('przeliczenie inną drogą: alarmy w 200 światach (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('swiaty') + 1];
    let c = 0;
    for (const w of s.worlds) {
      const ps = pathFromRaw(w, 800, 40, 3.88);
      ps.forEach((p, i) => expect(Math.abs(p - w.p[i])).toBeLessThan(1e-6));
      if (ps.some((p) => p < 0.05)) c++;
    }
    expect(formulasAt(idx('swiaty'), states, env)[0].result.value).toBeCloseTo(c / 200, 12);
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

it('typowe pomyłki 5% i 64% nigdy nie są „blisko” (ziarna 1–20), trafienie w okolicy prawdy', () => {
  const p = lesson.steps[idx('swiaty')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('swiaty') + 1];
    for (const g of [5, 64, 0, 100]) expect(p.reveal(g, s, env).verdict, `ziarno ${seed}, ${g}`).toBe('daleko');
    const truth = (s.worlds.filter((w) => w.p.some((v) => v < 0.05)).length / 200) * 100;
    expect(p.reveal(Math.round(truth), s, env).verdict).toBe('trafione');
  }
  const t1 = task('7.10-z1') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  const st = t1.demo!.init(env);
  for (const g of [5, 64, 50, 0]) expect(t1.reveal(g, st, env).verdict).toBe('daleko');
  for (const g of [16, 22, 28]) expect(t1.reveal(g, st, env).verdict).toBe('trafione');
  expect(t1.reveal(12, st, env).verdict).toBe('blisko');
  const truth = (st as { alarms: number }).alarms / 1000;
  expect(truth).toBeGreaterThan(0.17);
  expect(truth).toBeLessThan(0.26);
});

it('kotwica z rachunku 21–22% zawsze „trafiona”; gdy losowanie odbiega, komentarz to tłumaczy (ziarna 1–20)', () => {
  const p = lesson.steps[idx('swiaty')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('swiaty') + 1];
    const truth = (s.worlds.filter((w) => w.p.some((v) => v < 0.05)).length / 200) * 100;
    for (const g of [21, 22]) {
      const r = p.reveal(g, s, env);
      expect(r.verdict, `ziarno ${seed}, ${g}`).toBe('trafione');
      const far = Math.abs(g - truth) > 5;
      expect(String(r.comment).includes('zgadza się z rachunkiem'), `ziarno ${seed}, ${g}`).toBe(far);
    }
  }
});

it('teksty kroków: „Weźmy dzień …”, odmiana alarmów Bonferroniego (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('dlaczego'), l = idx('lekarstwa');
    expect(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env))).toMatch(/Weźmy dzień \d+\./);
    const t = richToPlain(resolveText(lesson.steps[l].what, states[l + 1], env));
    const m = /dała (\d+) (alarm[^\s.]*)\./.exec(t)!;
    const n = Number(m[1]);
    expect(m[2], `ziarno ${seed}`).toBe(n === 1 ? 'alarm' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'alarmy' : 'alarmów');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z3 = task('7.10-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo(0.01, 12);
  expect(gradeTask(z3, '0,01').correct).toBe(true);
  expect(gradeTask(z3, '0,0025').correct).toBe(false);
  expect(gradeTask(z3, '0,25').correct).toBe(false);
  expect(gradeTask(task('7.10-z2') as ChoiceTask, ['a', 'b']).correct).toBe(true);
  expect(gradeTask(task('7.10-z2') as ChoiceTask, ['a']).correct).toBe(false);
});

it('Bonferroni nie zakłada niezależności: zapas wynika z powiązania, przy niezależnych byłby prawie dokładny', () => {
  const z3 = task('7.10-z3') as NumericTask;
  const ex = String(z3.explanation);
  expect(ex).not.toContain('liczy je jak niezależne');
  expect(ex).toContain('nie zakłada niezależności');
  expect(ex).toContain('4,9%'); // 1 − (1 − 0,05/5)^5 = 0,049
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = lesson.steps.findIndex((st) => typeof st.why === 'string' && st.why.includes('najgorszy przypadek'));
  expect(k).toBeGreaterThanOrEqual(0);
  const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
  expect(why).not.toContain('liczy je jak niezależne');
  expect(why).toContain(fmtPct(1 - (1 - 0.05 / 20) ** 20, 1)); // ok. 4,9%
});

describe('przebieg domyślny (ziarno 2431)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[states.length - 1];
  const w = s.worlds[0];
  it('pierwsza ścieżka schodzi pod 0,05 w dniach 5–7, w dniu 1 i 20 jest nad progiem', () => {
    const fa = w.p.findIndex((p) => p < 0.05) + 1;
    expect(fa).toBeGreaterThanOrEqual(5);
    expect(fa).toBeLessThanOrEqual(7);
    expect(w.p[0]).toBeGreaterThan(0.05);
    expect(w.p[19]).toBeGreaterThan(0.25);
    expect(w.p.filter((p) => p < 0.05).length).toBeLessThanOrEqual(2);
  });
  it('200 światów: ok. 22% alarmów, plany rosnące, granica ok. 5%, Bonferroni surowszy', () => {
    const any = (days: number[], thr: number): number => s.worlds.filter((x) => days.some((d) => x.p[d - 1] < thr)).length;
    const all = Array.from({ length: 20 }, (_, i) => i + 1);
    const c = any(all, 0.05);
    expect(c).toBeGreaterThanOrEqual(39);
    expect(c).toBeLessThanOrEqual(49);
    const plans = [[20], [10, 20], [4, 8, 12, 16, 20], all.filter((d) => d % 2 === 0), all].map((d) => any(d, 0.05));
    plans.forEach((v, i) => i > 0 && expect(v).toBeGreaterThan(plans[i - 1]));
    const sq = any(all, 0.0091), bf = any(all, 0.0025);
    expect(sq).toBeGreaterThanOrEqual(6);
    expect(sq).toBeLessThanOrEqual(14);
    expect(bf).toBeLessThan(sq);
    expect(richToPlain(resolveText(lesson.steps[idx('swiaty')].what, states[idx('swiaty') + 1], env))).toContain(`${c} / 200 = `);
  });
});

it('podpisy w kadrze: kroki (3 ziarna, każdy plan spojrzeń), piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const looks of ['1', '2', '5', '10']) {
    const v = runSteps(lesson, DEFAULT, { looks }, ANSWERS).views[idx('czesciej') + 1];
    expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `looks=${looks}`)).toEqual([]);
  }
  for (const p of <Params[]>[{ spojrzenia: 1 }, { spojrzenia: 50, dziennie: 10, przed: 100, prog: 0.001 }, { spojrzenia: 50, dziennie: 200, przed: 5000, efekt: 2, koniec: true }]) {
    const env = makeEnv(DEFAULT, p);
    const st = sandbox.init(env);
    expect(labelProblems(sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    for (const r of sandbox.readouts!(st, env)) expect(r.text).not.toMatch(/NaN|Infinity/);
  }
  for (const trap of lesson.traps) for (const on of [false, true]) {
    const params = Object.fromEntries(trap.demo!.params.map((q) => [q.id, on]));
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${on}`)).toEqual([]);
  }
  const t1 = task('7.10-z1') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(t1.demo!.view(t1.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z1')).toEqual([]);
});

it('piaskownica: domyślnie te same światy co w krokach; akcja liczy 1000 światów', () => {
  const env = makeEnv(DEFAULT, {});
  const st = sandbox.init(env);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(st.shown.map((w) => w.p[19])).toEqual(states[states.length - 1].worlds.map((w) => w.p[19]));
  const gen = sandbox.actions![0].run(st, env);
  let r = gen.next();
  while (!r.done) r = gen.next();
  const end = r.value as SandboxState;
  expect(end.run!.done).toBe(1000);
  expect(end.run!.alarms / 1000).toBeGreaterThan(0.17);
  expect(end.run!.alarms / 1000).toBeLessThan(0.26);
  const once = makeEnv(DEFAULT, { koniec: true });
  const g2 = sandbox.actions![0].run(sandbox.init(once), once);
  let r2 = g2.next();
  while (!r2.done) r2 = g2.next();
  expect((r2.value as SandboxState).run!.alarms / 1000).toBeLessThan(0.08);
});

it('pułapki: liczniki zgodne z rachunkiem z surowych ścieżek', () => {
  const env = makeEnv(DEFAULT, {});
  const early = lesson.traps[0].demo!.init(env) as { worlds: Array<{ p: number[] }>; hits: number[] };
  expect(early.hits.length).toBe(early.worlds.filter((w) => w.p.slice(0, 3).some((p) => p < 0.01)).length);
  expect(early.hits.length).toBeGreaterThan(8);
  expect(early.hits.length).toBeLessThan(40);
  const ext = lesson.traps[1].demo!.init(env) as { worlds: Array<{ p: number[] }>; once: number; ext: number };
  expect(ext.ext).toBe(ext.worlds.filter((w) => [20, 25, 30, 35, 40].some((d) => w.p[d - 1] < 0.05)).length);
  expect(ext.ext).toBeGreaterThan(ext.once);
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
  const p = lesson.steps[idx('swiaty')].predict as PredictTask;
  texts.push(p.prompt, ...p.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
