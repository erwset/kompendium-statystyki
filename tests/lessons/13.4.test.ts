import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BUILD, PREDICT_FAMILY, type State } from '../../src/lessons/13.4/lesson';
import { CATALOG, FAMILIES, SYMPTOMS, trapFrames } from '../../src/lessons/13.4/model';
import { ALL, NONE, PARTS, browse } from '../../src/lessons/13.4/sandbox';
import { getEntry } from '../../src/lessons/registry';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_FAMILY]: 'B', [PREDICT_BUILD]: -1.36 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plainAt = (id: string): string => { const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS); return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)); };

describe('katalog', () => {
  it('52 pozycje w siedmiu rodzinach (6 + 8 + 9 + 10 + 10 + 4 + 5), id jednoznaczne', () => {
    expect(CATALOG.length).toBe(52);
    expect(FAMILIES.map((f) => CATALOG.filter((p) => p.family === f.id).length)).toEqual([6, 8, 9, 10, 10, 4, 5]);
    expect(new Set(CATALOG.map((p) => p.id)).size).toBe(52);
  });
  it('każda lekcja z katalogu istnieje w spisie; krótkie nazwy mieszczą się na karcie', () => {
    for (const p of CATALOG) {
      for (const l of [p.owner, ...p.also]) expect(getEntry(l), `${p.id} → ${l}`).toBeDefined();
      expect(p.short.length, p.short).toBeLessThanOrEqual(12);
    }
    for (const l of [...lesson.sheet.links, ...lesson.traps.map((t) => t.fix!)]) expect(getEntry(l.lessonId!), l.lessonId).toBeDefined();
  });
  it('objawy wskazują istniejące karty', () => {
    for (const s of SYMPTOMS) for (const c of s.matches) expect(CATALOG.some((p) => p.id === c), c).toBe(true);
    expect(SYMPTOMS.length).toBe(12);
  });
});

it('notatka: 1,50 → 1,29 błędu na godzinę, spadek 14% zamiast 40%, sesje krótsze o 30%', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const [before, after, drop] = formulasAt(idx('cd'), states, env);
  expect(before.result.value).toBeCloseTo(0.5 * 60 / 20, 9);
  expect(after.result.value).toBeCloseTo(0.3 * 60 / 14, 9);
  expect(drop.result.text).toBe('86%');
  const text = plainAt('cd');
  expect(text).toContain('= 1,50');
  expect(text).toContain('= 1,29');
  expect(text).toContain('= 86%, więc spadek wynosi 14%, nie 40%');
  expect(text).toContain('= 70%, czyli o 30% krócej');
  expect(plainAt('efg')).toContain('5 błędów w 5 rodzinach');
});

it('wodospad: −2,26 = trend + skład + build; sam skład zostawia −1,36 (1,7 raza za dużo)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const [naive, left] = formulasAt(idx('suma'), states, env);
  expect(naive.result.value).toBeCloseTo(-0.56 - 0.9 - 0.8, 9);
  expect(left.result.value).toBeCloseTo(-1.36, 9);
  expect(plainAt('suma')).toContain('= 1,7 raza więcej');
  expect(plainAt('suma')).toContain('o 70% za dużo');
  expect(formulaText(naive)).toBe('(−0,56) + (−0,90) + (−0,80) = −2,26');
  expect(naive.expr.filter((x) => typeof x !== 'string').map((x) => (x as { label: string }).label)).toEqual(['składnik trendu', 'składnik składu', 'składnik buildu']);
  expect(plainAt('suma')).toContain('= (−0,56) + (−0,90) + (−0,80) = −2,26 ms (wartości bez szumu z wodospadu 13.S1)');
});

it('poprawki recenzji: notatka bez twierdzeń niepoliczonych, karta stała, nazwy kart', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const ans = plainAt('odpowiedz');
  expect(ans).toContain('1,50 → 1,29 (−14%), ale okno „po” to tylko środa–piątek');
  expect(ans).toContain('najwyżej zgodne z poprawą');
  expect(ans).not.toContain('(pełne tygodnie');
  expect(plainAt('cd')).toContain('Sprawdzamy w tabeli sesji: po buildzie 1.8 sesje skróciły się');
  // ostatni krok nie zależy od ziarna
  const last = idx('odpowiedz');
  const why = (seed: number): string => { const r = runSteps(lesson, seed, {}, ANSWERS); return richToPlain(resolveText(lesson.steps[last].why, r.states[last + 1], r.env)); };
  expect(why(2)).toBe(why(12345));
  expect(why(DEFAULT)).not.toContain('w tym losowaniu');
  expect(JSON.stringify(lesson.steps.map((_, k) => lesson.view(states[k + 1], env)))).toContain('C: Paradoks Simpsona');
  const short = CATALOG.map((c) => c.short);
  expect(short).toContain('% a punkty');
  expect(short).toContain('dwie wersje');
  expect(short.join(' ')).not.toMatch(/pkt proc|mix/);
  const t1 = lesson.traps[0].demo!;
  const e1 = makeEnv(DEFAULT, {});
  expect(t1.readouts!(t1.init(e1), e1).map((r) => r.label)).toContain('sesje ze średnim czasem klatki poniżej 1 ms');
});

it('pokazane składniki dają pokazany wynik (kilka ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}, podpowiedź`);
    expect(found).toBeGreaterThan(5);
  }
});

it('predykcje: rodzina B trafiona, D daleko; −1,36 trafione, −0,80 i −2,26 daleko', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const pf = lesson.steps[idx('objaw')].predict as PredictTask, pb = lesson.steps[idx('suma')].predict as PredictTask;
  expect(pf.reveal('B', states[idx('objaw')], env).verdict).toBe('trafione');
  for (const f of ['A', 'C', 'D', 'E', 'F', 'G']) expect(pf.reveal(f, states[idx('objaw')], env).verdict).toBe('daleko');
  expect(pb.reveal(-1.36, states[idx('suma')], env).verdict).toBe('trafione');
  expect(pb.reveal(-1.4, states[idx('suma')], env).verdict).toBe('trafione');
  expect(pb.reveal(-1.2, states[idx('suma')], env).verdict).toBe('blisko');
  for (const g of [-0.8, -0.9, -2.26, -2.1, 0]) expect(pb.reveal(g, states[idx('suma')], env).verdict, String(g)).toBe('daleko');
});

it('klucze odpowiedzi zadań', () => {
  const z3 = task('13.4-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo((1 - 0.95 ** 60) * 100, 9);
  expect(gradeTask(z3, '95,4').correct).toBe(true);
  expect(gradeTask(z3, '95').correct).toBe(false);
  for (const w of ['300', '46', '4,6', '5']) expect(gradeTask(z3, w).correct, w).toBe(false);
  const z4 = task('13.4-z4') as ChoiceTask;
  expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['sklad', 'probkowanie', 'pomiar']);
  expect(gradeTask(z4, ['sklad', 'probkowanie']).correct).toBe(false);
});

it('piaskownica: filtry zawężają, wybrana karta należy do pasujących', () => {
  expect(browse(ALL, NONE, ALL, 1).shown.length).toBe(52);
  for (const f of FAMILIES) expect(browse(f.id, NONE, ALL, 1).shown.every((p) => p.family === f.id)).toBe(true);
  for (const s of SYMPTOMS) expect(browse(ALL, s.id, ALL, 1).shown.map((p) => p.id).sort()).toEqual([...s.matches].sort());
  const b = browse('B', NONE, ALL, 52);
  expect(b.clipped).toBe(true);
  expect(b.selected?.id).toBe('B8');
  expect(browse('F', NONE, '12', 1).selected).toBeNull();
  expect(browse(ALL, NONE, '13', 1).shown.length).toBeGreaterThan(0);
});

it('pułapka 1: połowa wierszy w sekundach mniej więcej połowi średnią (5 ziaren)', () => {
  for (const seed of [DEFAULT, 2, 3, 4, 12345]) {
    const env = makeEnv(seed, {});
    const ok = trapFrames(env, false), bad = trapFrames(env, true);
    const m = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
    expect(Math.abs(m(ok) - 20.05)).toBeLessThan(0.5);
    expect(m(bad) / m(ok)).toBeGreaterThan(0.45);
    expect(m(bad) / m(ok)).toBeLessThan(0.55);
    expect(bad.filter((v) => v < 1).length).toBe(500);
  }
});

it('podpisy w kadrze: kroki, klatki animacji, piaskownica, pułapki', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
  });
  const sb = lesson.sandbox;
  const combos = [
    ...FAMILIES.map((f) => ({ rodzina: f.id, objaw: NONE, czesc: ALL, karta: 52 })),
    ...SYMPTOMS.map((s) => ({ rodzina: ALL, objaw: s.id, czesc: ALL, karta: 1 })),
    ...PARTS.map((p) => ({ rodzina: ALL, objaw: NONE, czesc: String(p), karta: 3 })),
  ];
  for (const c of combos) { const e = makeEnv(DEFAULT, c); expect(labelProblems(sb.view(sb.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]); }
  for (const trap of lesson.traps) {
    const demo = trap.demo as Demo<unknown>;
    const toggles = demo.params.map((p) => p.id);
    for (let mask = 0; mask < 2 ** toggles.length; mask++) {
      const params = Object.fromEntries(toggles.map((id, i) => [id, Boolean(mask & (1 << i))]));
      const e = makeEnv(DEFAULT, params);
      expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${mask}`)).toEqual([]);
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints, s.predict.reveal(s.predict.samples.correct, states[0], env).comment);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
