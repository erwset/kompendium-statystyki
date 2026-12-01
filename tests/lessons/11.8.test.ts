import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CF, PREDICT_CHECK, XCFG, type State } from '../../src/lessons/11.8/lesson';
import { BASE, STREAM_RUNS, runMany, truthOf } from '../../src/lessons/11.8/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_CF]: 19.8, [PREDICT_CHECK]: 'trzeci' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const flat = (ts: Task[]): Task[] => ts.flatMap((t) => (t.kind === 'studium' ? [t, ...t.stages] : [t]));
const task = (id: string): Task => flat(lesson.tasks).find((t) => t.id === id)!;
const avg = (xs: readonly number[], a: number, b: number): number => { let s = 0; for (let i = a; i < b; i++) s += xs[i]; return s / (b - a); };

describe('liczby lekcji', () => {
  it('wartości oczekiwane ze specyfikacji (numpy)', () => {
    const t = truthOf(BASE);
    expect(t.tb).toBeCloseTo(20.435, 9); expect(t.ta).toBeCloseTo(18.809286, 5);
    expect(t.cb).toBeCloseTo(12.935, 9); expect(t.ca).toBeCloseTo(12.309286, 5);
    expect(t.did).toBeCloseTo(-1, 9);
    expect(truthOf(XCFG).did).toBeCloseTo(-1.56, 9);
    expect(truthOf({ ...BASE, effect: 0, commonTrendPerDay: 0, events: [] }, true).did).toBeCloseTo(-0.375, 9);
  });
  it('przeliczenie inną drogą (3 ziarna): różnica w różnicach i luka', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('tabela') + 1], { arena, hol, t0, n } = s.w;
      const did = (avg(arena, t0, n) - avg(arena, 0, t0)) - (avg(hol, t0, n) - avg(hol, 0, t0));
      expect(Math.abs(formulasAt(idx('hol'), states, env)[1].result.value - did)).toBeLessThan(0.0151);
      const gaps = arena.map((v, i) => v - hol[i]);
      expect(avg(gaps, t0, n) - avg(gaps, 0, t0)).toBeCloseTo(did, 9);
    }
  });
  it('przebieg domyślny: średnie ±0,05 od oczekiwanych, efekt −1,00 ± 0,05, sprawdzian bez alarmu, rozjazd wykryty 25–45 razy, fałszywe alarmy 7–20', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[states.length - 1], t = truthOf(BASE);
    for (const [a, b] of [[s.a.tb, t.tb], [s.a.ta, t.ta], [s.a.cb, t.cb], [s.a.ca, t.ca]]) expect(Math.abs(a - b)).toBeLessThan(0.05);
    expect(Math.abs(s.a.did + 1)).toBeLessThan(0.05);
    expect(s.a.alarm).toBe(false);
    expect(s.a.lo).toBeLessThan(-1); expect(s.a.hi).toBeGreaterThan(-1);
    expect(s.ex!.alarm).toBeGreaterThanOrEqual(25); expect(s.ex!.alarm).toBeLessThanOrEqual(45);
    expect(s.par!.alarm).toBeGreaterThanOrEqual(7); expect(s.par!.alarm).toBeLessThanOrEqual(20);
  });
  it('„mniej więcej co trzeci”: 600 przebiegów z rozjazdem wykrywa go w 26–42%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = runMany(XCFG, false, makeEnv(7, {}).rng(STREAM_RUNS), 600);
    expect(r.alarm / 600).toBeGreaterThan(0.26); expect(r.alarm / 600).toBeLessThan(0.42);
    expect(r.meanDid).toBeCloseTo(-1.56, 1);
  });
});

/** „a + (−b)” → „a + −b”: sprawdzarka działań czyta liczbę ujemną w nawiasie po zdjęciu nawiasu. */
const unparen = (t: string): string => t.replace(/\((−\d+(?:,\d+)?)\)/g, '$1');

it('wzory słowne: stały operator, bez „bez znaku”, liczba ujemna w nawiasie (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) {
        const txt = formulaText(f);
        expect(txt).not.toMatch(/bez znaku/);
        f.expr.forEach((t, i) => { if (typeof t !== 'string' && i > 0 && t.value < 0) expect(t.text, txt).toMatch(/^\(−/); });
        if (step.id === 'przeniesienie' || step.id === 'odpowiedz') expect(f.expr[1], txt).toBe('+');
        if (step.id === 'zalozenie') expect(f.expr[1], txt).toBe('−');
      }
    });
  }
});

it('piaskownica przy ustawieniach domyślnych: nachylenie luki jak w kroku „zalozenie”', () => {
  const params = Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default]));
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), k = lesson.steps.findIndex((s) => s.id === 'zalozenie');
  const shown = lesson.steps[k].formulas!(states[k + 1], env)[0].result.text;
  const senv = makeEnv(DEFAULT, params), sb = lesson.sandbox as typeof lesson.sandbox & { readouts: NonNullable<typeof lesson.sandbox.readouts> };
  const r = sb.readouts(sb.init(senv), senv).find((x) => x.label.startsWith('nachylenie luki'))!;
  expect(r.text).toBe(shown);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(unparen(formulaText(f)), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(unparen(richToPlain(resolveText(step.what, states[k + 1], env))), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('krok 6 przy wyłączonym przełączniku: teksty i scena bez błędów', () => {
  const { states, env } = runSteps(lesson, DEFAULT, { wlasny: false, prawda: true }, ANSWERS);
  const k = idx('rozjazd');
  expect(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env))).toContain('Przełącznik jest wyłączony');
  expect(labelProblems(lesson.view(states[k + 1], env), AREA.kroki.W, AREA.kroki.H, 'wlasny=false')).toEqual([]);
  expect(labelProblems(lesson.view(states[idx('przeniesienie') + 1], env), AREA.kroki.W, AREA.kroki.H, 'prawda=true')).toEqual([]);
});

it('predykcje: nazwane pomyłki nigdy nie są „blisko” (ziarna 1–20)', () => {
  const p4 = lesson.steps[idx('przeniesienie')].predict as PredictTask;
  const z3 = task('11.8-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('przeniesienie') + 1];
    expect(p4.reveal(Math.round(s.a.tb * 100) / 100, s, env).verdict).toBe('daleko');
    const demoEnv = makeEnv(seed, {});
    expect(z3.reveal(0, z3.demo!.init(demoEnv), demoEnv).verdict).toBe('daleko');
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const p6 = lesson.steps[idx('rozjazd')].predict as PredictTask;
  expect(p6.reveal('nigdy', states[idx('rozjazd') + 1], env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z1 = task('11.8-z1') as NumericTask;
  expect(z1.answer).toBe(-0.6);
  expect(gradeTask(z1, '-0,6 ms').correct).toBe(true);
  for (const w of ['-1,2', '-1,8', '0,6', '4,4', '3,8']) expect(gradeTask(z1, w).correct).toBe(false);
  const e2 = task('11.8-z2-e2') as NumericTask;
  expect(e2.answer).toBe(-1.82);
  expect(gradeTask(e2, '-1,82').correct).toBe(true);
  expect(gradeTask(e2, '0,82').correct).toBe(false);
  expect((task('11.8-z2-e1') as ChoiceTask).options.find((o) => o.correct)!.id).toBe('hol');
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  const variants: Array<Record<string, number | boolean>> = [{}, { hol: 8 }, { hol: 20 }, { przed: 7, po: 7 }, { przed: 42, po: 42 }, { szum: 1 }, { kampania: true, proporcja: true, swieto: false }];
  for (const v of variants) {
    const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), ...v });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(v))).toEqual([]);
  }
  for (const trap of lesson.traps) for (const on of [false, true]) for (const seed of [DEFAULT, 2]) {
    const d = trap.demo!, env = makeEnv(seed, { [d.params[0].id]: on });
    expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${on}/${seed}`)).toEqual([]);
  }
  const z3 = task('11.8-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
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

it('teksty: liczby z danych i kotwice bez losowania', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('naiwnie')).toContain('Oczekiwane z generatora: 18,81 − 20,44 = −1,63 ms');
  expect(what('hol')).toContain('czyli −1,00 ms.');
  expect(what('rozjazd')).toContain('−1,00 + (−0,02) × 28 = −1,56 ms');
  expect(what('rozjazd')).toContain('ok. 37 na 100');
  expect(what('przedzial')).toContain('ok. 93 na 100');
  expect(what('zalozenie')).toContain('Przedział obejmuje zero');
  expect(lesson.title).toContain('1,6 ms');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of flat(lesson.tasks)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
  }
  for (const tr of lesson.traps) texts.push(tr.body, tr.claim);
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
