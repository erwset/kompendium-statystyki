import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_MAPE, type State } from '../../src/lessons/14.23/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_MAPE]: 'C' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const flat = (ts: Task[]): Task[] => ts.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
const task = (id: string): Task => flat(lesson.tasks).find((t) => t.id === id)!;
const demoView = (demo: Demo<unknown>, params: Record<string, unknown>, seed = DEFAULT) => {
  const env = makeEnv(seed, { ...Object.fromEntries(demo.params.map((p) => [p.id, p.default])), ...params } as never);
  return demo.view(demo.init(env), env);
};

// ─── świat: przeliczenie inną drogą (pętle na surowym stanie) ───
const truthOf = (w: State['w']) => w.y.slice(w.initial);
function maeLoop(truth: number[], fc: number[]): number {
  let s = 0;
  for (let i = 0; i < truth.length; i++) s += Math.abs(truth[i] - fc[i]);
  return s / truth.length;
}
function mapeLoop(truth: number[], fc: number[]): number {
  let s = 0, c = 0;
  for (let i = 0; i < truth.length; i++) if (truth[i] > 0) { s += Math.abs(truth[i] - fc[i]) / truth[i]; c++; }
  return (100 * s) / c;
}
function coverLoop(truth: number[], lo: number[], hi: number[]): number {
  let c = 0;
  for (let i = 0; i < truth.length; i++) if (truth[i] >= lo[i] && truth[i] <= hi[i]) c++;
  return c / truth.length;
}

describe('przebieg domyślny i twierdzenia o świecie (ziarna 1–8 i 12345)', () => {
  it('B ma najmniejszy MAE, C najmniejszy MAPE, pokrycie C < 80%, do historii najlepiej pasuje C', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 6, 7, 8, 12345]) {
      const w = runSteps(lesson, seed, {}, ANSWERS).states[0].w, t = truthOf(w);
      expect(t.length).toBe(672);
      const mae = { A: maeLoop(t, w.fc.A), B: maeLoop(t, w.fc.B), C: maeLoop(t, w.fc.C) };
      const mape = { A: mapeLoop(t, w.fc.A), B: mapeLoop(t, w.fc.B), C: mapeLoop(t, w.fc.C) };
      expect(mae.B, `ziarno ${seed}`).toBeLessThan(Math.min(mae.A, mae.C));
      expect(mape.C, `ziarno ${seed}`).toBeLessThan(Math.min(mape.A, mape.B));
      expect(coverLoop(t, w.lo.C, w.hi.C), `ziarno ${seed}`).toBeLessThan(0.8);
      expect(coverLoop(t, w.lo.B, w.hi.B), `ziarno ${seed}`).toBeGreaterThan(0.9);
      const train = (m: 'A' | 'B' | 'C'): number => maeLoop(w.y.slice(168, 168 + w.fit[m].length), w.fit[m]);
      expect(train('C'), `ziarno ${seed}`).toBeLessThan(train('B'));
      expect(train('B'), `ziarno ${seed}`).toBeLessThan(train('A'));
    }
  });
  it('kotwice ziarna domyślnego (tolerancja)', () => {
    const w = runSteps(lesson, DEFAULT, {}, ANSWERS).states[0].w, t = truthOf(w);
    expect(maeLoop(t, w.fc.B)).toBeCloseTo(6.41, 1);
    expect(mapeLoop(t, w.fc.C)).toBeCloseTo(23.3, 0);
    expect(coverLoop(t, w.lo.C, w.hi.C)).toBeCloseTo(0.71, 1);
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–12)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 12; seed++) {
    for (const przyszlosc of [false, true]) {
      const { states, env } = runSteps(lesson, seed, { przyszlosc }, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(20);
    }
  }
});

it('liczby ze specyfikacji w krokach (tabela sześciu godzin, porównanie, pokrycie)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('mae')).toContain('39 / 6 = 6,50');
  expect(what('mae')).toContain('14 / 6 = 2,33');
  expect(what('mape')).toContain('186,0 / 6 = 31,0');
  expect(what('mape')).toContain('106,7 / 6 = 17,8');
  expect(what('mape')).toContain('46,3 / 6 = 7,7');
  expect(what('male')).toContain('2 / 3 = 67%');
  expect(what('male')).toContain('16 / 120 = 13%');
  expect(what('male')).toContain('15,0 / 4 = 3,8');
  expect(what('naiwna')).toContain('2,33 / 6,50 = 0,36');
  expect(what('naiwna')).toContain('6,50 / 6,50 = 1,00');
  expect(what('przypadek')).toContain('z = 3,8 / 0,36 = 10,6');
  expect(what('przypadek')).toContain('z = 0,4 / 0,49 = 0,8');
  expect(what('pokrycie')).toContain('640 / 672 = 95,2%');
  expect(what('pokrycie')).toContain('630 / 672 = 93,8%');
  expect(what('pokrycie')).toContain('482 / 672 = 71,7%');
  expect(what('pokrycie')).toContain('0,95 × 672 = 638,4');
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('7,7%');
  expect(what('przypadek')).toContain('(p ≈ 0,42)');
  expect(what('pokrycie')).toContain('2 × 5,65 = 11,3 godziny');
});

it('raport a losowanie: kroki 7–9 podają też liczby z losowania na scenie (ziarno 11 i 3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 3]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const w = states[idx('przypadek') + 1].w, n = w.daily.A.length;
    const zOf = (m: 'B' | 'C'): number => {
      const d = w.daily.A.map((a, i) => a - w.daily[m][i]), mean = d.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
      return mean / (sd / Math.sqrt(n));
    };
    const f1 = (v: number): string => v.toFixed(1).replace('.', ',');
    expect(what('przypadek')).toContain('liczby z raportu');
    expect(what('przypadek')).toContain(`z = ${f1(zOf('B'))}; A − C`);
    expect(what('przypadek')).toMatch(/Wniosek ten sam|wniosek wychodzi inny/);
    const truth = truthOf(w), cov = (m: 'A' | 'B' | 'C'): string => f1(100 * coverLoop(truth, w.lo[m], w.hi[m])) + '%';
    expect(what('pokrycie')).toContain(`W tym losowaniu ze sceny: A ${cov('A')}, B ${cov('B')}, C ${cov('C')}.`);
    expect(what('odpowiedz')).toContain(`(${cov('B')} w tym losowaniu)`);
    expect(what('odpowiedz')).toContain('średnią z trzech sąsiednich godzin');
  }
  if (DEFAULT === 11) {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const t = richToPlain(resolveText(lesson.steps[idx('pokrycie')].what, states[idx('pokrycie') + 1], env));
    expect(t).toContain('A 92,9%, B 95,5%, C 71,0%');
  }
});

it('predykcja MAPE: C trafione, B (najmniejszy MAE) i A daleko', () => {
  const p = lesson.steps[idx('mape')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('mape') + 1];
  expect(p.reveal('C', st, env).verdict).toBe('trafione');
  expect(p.reveal('B', st, env).verdict).toBe('daleko');
  expect(p.reveal('A', st, env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const n = (id: string): NumericTask => task(id) as NumericTask;
  expect(n('14.23-z1a').answer).toBeCloseTo(2.4, 9);
  expect(gradeTask(n('14.23-z1a'), '2,4').correct).toBe(true);
  expect(gradeTask(n('14.23-z1a'), '12').correct).toBe(false);
  expect(n('14.23-z1b').answer).toBeCloseTo(5.3247, 3);
  expect(gradeTask(n('14.23-z1b'), '5,3%').correct).toBe(true);
  expect(gradeTask(n('14.23-z1b'), '5,8').correct).toBe(false);
  expect(n('14.23-z1c').answer).toBeCloseTo(6 / 7, 9);
  expect(gradeTask(n('14.23-z1c'), '0,86').correct).toBe(true);
  expect(gradeTask(n('14.23-z1c'), '1,17').correct).toBe(false);
  expect(gradeTask(task('14.23-z1d') as ChoiceTask, ['P2']).correct).toBe(true);
  expect(gradeTask(task('14.23-z1d') as ChoiceTask, ['P3']).correct).toBe(false);
  expect(n('14.23-z2a').answer).toBe(100);
  expect(gradeTask(n('14.23-z2a'), '50').correct).toBe(false);
  expect(n('14.23-z2b').answer).toBeCloseTo(1.667, 3);
  expect(gradeTask(n('14.23-z2b'), '1,7%').correct).toBe(true);
  expect(n('14.23-z3a').answer).toBeCloseTo(89.29, 2);
  expect(gradeTask(n('14.23-z3a'), '89,3').correct).toBe(true);
  expect(n('14.23-z3b').answer).toBeCloseTo(638.4, 9);
  expect(gradeTask(n('14.23-z3b'), '638').correct).toBe(true);
  expect(gradeTask(n('14.23-z3b'), '33,6').correct).toBe(false);
});

it('zadanie 6: prawda ze stanu; MAPE C i MAE B na ziarnach 1–6; pomyłka „MAPE jak MAE” daleko', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const p = task('14.23-z6') as PredictTask;
  for (let seed = 1; seed <= 6; seed++) {
    const env = makeEnv(seed, { spd: 1200 });
    const r = p.reveal('C-B', {}, env);
    expect(r.verdict, `ziarno ${seed}: ${r.truthText}`).toBe('trafione');
    expect(p.reveal('B-B', {}, env).verdict).toBe('daleko');
    expect(richToPlain(r.comment)).toMatch(/co najwyżej 2/);
  }
  expect(richToPlain(p.prompt)).not.toMatch(/Ustaw|obejrzyj/);
  expect(p.demo!.params[0].default).toBe(300);
  const low = (p.reveal('C-B', {}, makeEnv(DEFAULT, {})).comment as string);
  expect(richToPlain(low)).toMatch(/\d+ godzin[y]? z 672 (ma|mają) prawdę/);
});

it('pułapki: MAPE rośnie przy małym ruchu, pojawiają się zera; pas C przy mnożniku 1 poniżej 90%, przy największym ≥ 95%', { timeout: LESSON_TEST_TIMEOUT }, async () => {
  const { mapeTrapSummary, bandRows } = await import('../../src/lessons/14.23/traps');
  for (const seed of [DEFAULT, 2, 12345]) {
    const env = makeEnv(seed, {});
    const lo = mapeTrapSummary(env, 300), hi = mapeTrapSummary(env, 1200);
    for (const m of ['A', 'B', 'C'] as const) expect(lo.values.mape[m], `ziarno ${seed} ${m}`).toBeGreaterThan(hi.values.mape[m]);
    expect(lo.zeros, `ziarno ${seed}`).toBeGreaterThan(0);
    expect(hi.zeros, `ziarno ${seed}`).toBeLessThan(lo.zeros);
    const c1 = bandRows(env, 1).C, cMax = bandRows(env, 3).C;
    expect(c1.inside / c1.n, `ziarno ${seed}`).toBeLessThan(0.9);
    expect(c1.above, `ziarno ${seed}`).toBeGreaterThan(5 * c1.below);
    expect(cMax.inside / cMax.n, `ziarno ${seed}`).toBeGreaterThanOrEqual(0.95);
    expect(cMax.below, `ziarno ${seed}`).toBeLessThanOrEqual(2);
    const c0 = bandRows(env, 0.55).C;
    expect(c0.above, `ziarno ${seed}`).toBeGreaterThan(c0.below);
  }
});

it('podpisy w kadrze: kroki (3 ziarna × wybór prognozy), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const sel of ['A', 'B', 'C']) {
      runSteps(lesson, seed, { sel, przyszlosc: true }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${sel}/${i}`)).toEqual([]));
    }
  }
  const sb = lesson.sandbox as Demo<unknown>;
  for (const params of [{}, { miara: 'mape' }, { miara: 'rel', noc: false }, { spd: 100 }, { dni: 3, horyzont: 1, noc: false }, { horyzont: 48 }]) {
    expect(labelProblems(demoView(sb, params), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const d = trap.demo as Demo<unknown>;
    const p = d.params[0];
    for (const v of [p.min, p.default, p.max]) expect(labelProblems(demoView(d, { [p.id]: v }), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v}`)).toEqual([]);
  }
  const z6 = task('14.23-z6') as PredictTask;
  for (const spd of [100, 300, 5000]) expect(labelProblems(demoView(z6.demo as Demo<unknown>, { spd }), AREA.zadania.W, AREA.zadania.H, `z6 ${spd}`)).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, { przyszlosc: true }, ANSWERS);
  const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of flat(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['ocena kroczącym oknem', 'średni błąd bezwzględny', 'średni bezwzględny błąd procentowy', 'błąd względem prognozy naiwnej', 'test Diebolda–Mariano', 'pokrycie pasa']) expect(findTerm(id), id).toBeDefined();
  expect(findTerm('średni błąd procentowy'), 'MAPE ma w nazwie „bezwzględny”; „średni błąd procentowy” to MPE').toBeUndefined();
});
