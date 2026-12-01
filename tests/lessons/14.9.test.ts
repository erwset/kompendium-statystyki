import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PARAM_S, PREDICT_MORE, PREDICT_PLACE, type State } from '../../src/lessons/14.9/lesson';
import { TABLE, TABLE_CI, topChances } from '../../src/lessons/14.9/model';
import { sandbox } from '../../src/lessons/14.9/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_MORE]: 'srodek', [PREDICT_PLACE]: 6 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const r5 = (x: number): number => Math.round(x * 1e5) / 1e5;

it('przeliczenie inną drogą: rozrzut prawdziwy, siła, wynik ściągnięty A (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const w = states[idx('rozrzut') + 1].w, ids = w.n.map((_, i) => i).slice(TABLE.length); // bez sześciu z raportu
    let m = 0, inv = 0;
    for (const i of ids) { m += w.k[i] / w.n[i] / ids.length; inv += 1 / w.n[i] / ids.length; }
    let v = 0;
    for (const i of ids) v += (w.k[i] / w.n[i] - m) ** 2 / (ids.length - 1);
    const tau2 = r5(r5(v) - r5(0.21 * r5(inv)));
    const f = formulasAt(idx('rozrzut'), states, env);
    expect(f[1].result.value).toBeCloseTo(tau2, 9);
    if (tau2 > 0) expect(formulasAt(idx('przekonanie'), states, env)[0].result.value).toBeCloseTo(0.21 / tau2 - 1, 6);
    expect(formulasAt(idx('sciagniety'), states, env)[0].result.value).toBeCloseTo(41 / 120, 12);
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

it('suwak siły na skrajach: wzory i teksty kroków 6–7 poprawne, podpisy w kadrze', () => {
  for (const s of [0, 10, 20, 370, 1000]) {
    const { states, env, views } = runSteps(lesson, DEFAULT, { [PARAM_S]: s }, ANSWERS);
    for (const id of ['sciagniety', 'wagi']) {
      const k = idx(id);
      for (const f of formulasAt(k, states, env)) {
        expectArithmetic(formulaText(f), `s=${s}, ${id}`);
        for (const t of [f.result, ...f.expr.filter((x) => typeof x !== 'string')]) expect(Number.isFinite((t as { value: number }).value)).toBe(true);
      }
      expectArithmetic(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)), `s=${s}, ${id}, co robimy`);
    }
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `s=${s}/${i}`)).toEqual([]));
  }
});

it('typowe pomyłki w predykcjach zawsze „daleko” (ziarna 1–20)', () => {
  const pm = lesson.steps[idx('wiecej')].predict as PredictTask, pp = lesson.steps[idx('nowy-ranking')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(pm.reveal('pierwszy', states[idx('wiecej') + 1], env).verdict).toBe('daleko');
    expect(pm.reveal('srodek', states[idx('wiecej') + 1], env).verdict).toBe('trafione');
    expect(pp.reveal(1, states[idx('nowy-ranking') + 1], env).verdict).toBe('daleko');
    expect(pp.reveal(6, states[idx('nowy-ranking') + 1], env).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: A wygrywa ranking surowy, po 10× danych spada w stronę środka, siła skończona', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('wiecej') + 1];
  const what1 = richToPlain(resolveText(lesson.steps[idx('ranking')].what, states[1], env));
  expect(what1).toContain('To wyzwanie A z raportu.');
  const truth = (lesson.steps[idx('wiecej')].predict as PredictTask).reveal('srodek', st, env).truthText;
  expect(truth).toMatch(/^A: miejsce (\d+) z 40/);
  expect(Number(/miejsce (\d+)/.exec(truth)![1])).toBeGreaterThan(2);
  expect(richToPlain(resolveText(lesson.steps[idx('przekonanie')].what, states[idx('przekonanie') + 1], env))).toContain('wirtualnych podejść');
});

describe('liczby ze specyfikacji', () => {
  it('tabela A–F, przedziały, szanse szczytu', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const t8 = richToPlain(resolveText(lesson.steps[idx('nowy-ranking')].what, states[idx('nowy-ranking') + 1], env));
    expect(t8).toContain('C 0,389 → D 0,368 → F 0,357 → B 0,356 → E 0,350 → A 0,342');
    expect(TABLE_CI[0].lower).toBeCloseTo(0.2598, 3);
    expect(TABLE_CI[0].upper).toBeCloseTo(0.4285, 3);
    expect(TABLE_CI[2].lower).toBeCloseTo(0.3573, 3);
    expect(TABLE_CI[4].upper).toBeCloseTo(0.3573, 3);
    const ch = topChances(), py = [0.2145, 0.1758, 0.3499, 0.0206, 0, 0.2391]; // Python, 200 000 losowań
    ch.forEach((c, i) => expect(Math.abs(c - py[i]), TABLE[i].key).toBeLessThan(0.012));
    expect(ch.indexOf(Math.max(...ch))).toBe(2);
    const t9 = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
    expect(t9).toContain('od 0,357 do 0,421');
    expect(t9).toContain('= 0,363, a nie 0,550');
  });
  it('klucze zadań, zaokrąglony wpis przyjęty, pomyłki rozpoznane', () => {
    const z1 = task('14.9-z1') as PredictTask;
    expect(z1.samples.correct).toBe('C');
    expect(z1.reveal('E', {}, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
    expect(z1.reveal('A', {}, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
    const z2 = task('14.9-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(48 / 130, 12);
    expect(gradeTask(z2, '0,369').correct).toBe(true);
    expect(gradeTask(z2, '0,37').correct).toBe(true);
    for (const wrong of ['0,6', '0,45', '0,48']) expect(gradeTask(z2, wrong).correct).toBe(false);
    const z3 = task('14.9-z3') as ChoiceTask;
    expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['b', 'c']);
    expect(richToPlain(z3.options[2].why)).toContain('= 8,4 błędu');
    const z4 = task('14.9-z4') as ManipulationTask;
    for (let s = 0; s <= 200; s++) {
      const env = makeEnv(DEFAULT, { sila: s });
      expect(z4.check(z4.demo.init(env), env).ok).toBe(Math.abs(s - 20) <= 2);
    }
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const check = (demo: Demo<unknown>, W: number, H: number, where: string): void => {
    for (const v of demoVariants(demo)) for (const seed of [DEFAULT, 2]) {
      const env = makeEnv(seed, v.params);
      expect(labelProblems(demo.view(demo.init(env), env), W, H, `${where} ${v.label}`)).toEqual([]);
    }
  };
  check(sandbox as Demo<unknown>, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica');
  for (const t of lesson.traps) if (t.demo) check(t.demo as Demo<unknown>, AREA.pulapki.W, AREA.pulapki.H, t.id);
  for (const t of lesson.tasks) if ('demo' in t && t.demo) check(t.demo as Demo<unknown>, AREA.zadania.W, AREA.zadania.H, t.id);
});

it('piaskownica: „powtórz” daje sensowną częstość utrzymania szczytu', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const env = makeEnv(DEFAULT, Object.fromEntries(sandbox.params.map((p) => [p.id, p.default])));
  const gen = sandbox.actions![1].run(sandbox.init(env), env);
  let r = gen.next();
  while (!r.done) r = gen.next();
  const share = r.value.rep!.stays / r.value.rep!.done;
  expect(share).toBeGreaterThan(0.25);
  expect(share).toBeLessThan(0.45);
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

it('predykcja miejsca A: tabela w krokach 6–7 nie zdradza wyników ściągniętych B–F ani nowych miejsc', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  type Tab = { kind: string; rows?: Array<{ header: string; cells: Array<{ text: string }> }> };
  const tableAt = (id: string): NonNullable<Tab['rows']> => ((lesson.view(states[idx(id) + 1], env).overlays ?? []) as Tab[]).find((o) => o.kind === 'table')!.rows!;
  for (const id of ['sciagniety', 'wagi']) {
    const rows = tableAt(id);
    for (const r of rows) expect(r.cells[4].text).not.toContain('→');
    for (const r of rows.slice(1)) expect(r.cells[3].text).toBe('—');
    expect(rows[0].cells[3].text).not.toBe('—');
  }
  expect(tableAt('sciagniety').slice(1).every((r) => r.cells[2].text === '—')).toBe(true);
  expect(tableAt('wagi').every((r) => r.cells[2].text !== '—')).toBe(true);
  expect(tableAt('nowy-ranking').some((r) => r.cells[4].text.includes('→'))).toBe(true);
  expect(lesson.steps.findIndex((st) => st.predict?.id === PREDICT_PLACE)).toBe(idx('nowy-ranking'));
});

it('jeden termin = jedno znaczenie: suwaki to „odchylenie”, nawiasy w składnikach wzorów, lejek szeroki przy małej liczbie podejść', () => {
  const labels = [...sandbox.params, ...lesson.traps.flatMap((t) => t.demo?.params ?? [])].map((p) => p.label);
  expect(labels.filter((l) => /rozrzut/.test(l))).toEqual([]);
  expect(labels).toContain('odchylenie prawdziwych odsetków');
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const words = lesson.steps.flatMap((st, k) => (st.formulas?.(states[k + 1], env) ?? []).flatMap((f) => f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label)));
  expect(words.filter((l) => /^1 − /.test(l))).toEqual([]);
  expect(String(resolveText(lesson.steps[idx('lejek')].why, states[idx('lejek') + 1], env))).toContain('szerokim końcu');
  const why = (task('14.9-z3') as ChoiceTask).options.find((o) => o.id === 'c')!.why as string;
  expect(why).toMatch(/a A tylko .* = 2,4\./);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, ...s.predict.hints] : [])])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
