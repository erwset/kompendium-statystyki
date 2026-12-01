import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtFixed, fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_SPREAD, type State } from '../../src/lessons/5.8/lesson';
import { manipOk } from '../../src/lessons/5.8/model';
import { comparisons } from '../../src/lessons/5.8/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SPREAD]: 4.6 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sdN1 = (xs: readonly number[]): number => {
  let m = 0; for (const v of xs) m += v; m /= xs.length;
  let q = 0; for (const v of xs) q += (v - m) ** 2;
  return Math.sqrt(q / (xs.length - 1));
};

it('przebieg domyślny: 3 000 z 10 000 próbek w Arenie, tekst pytania ze stanu', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  let tot = 0; for (const c of states[0].study.counts) tot += c;
  expect(tot).toBe(3000);
  const q = richToPlain(resolveText(lesson.question, states[0], env));
  expect(q).toContain(`${fmtInt(3000)} próbek leży w Arenie, czyli 30,0%`);
  expect(q).toContain('±0,458 punktu procentowego');
  // trzy wyraźne smugi w kroku 4
  const w = richToPlain(resolveText(lesson.steps[idx('podobne')].what, states[idx('podobne') + 1], env));
  expect(w).toMatch(/ma (7[5-9]|[89]\d),\d% próbek w Arenie/);
});

it('przeliczenie inną drogą (3 ziarna): udział i błąd naiwny', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('kolega');
    let tot = 0; for (const c of states[k + 1].study.counts) tot += c;
    const p = tot / 10000;
    const [share, naive] = formulasAt(k, states, env);
    expect(share.result.value).toBeCloseTo(p, 12);
    expect(naive.result.value).toBeCloseTo(Math.sqrt((p * (1 - p)) / 10000) * 100, 9);
  }
});

it('liczby ze specyfikacji (Python): korelacja 0,20, efekt 100,8, efektywnie 99,2, podziały budżetu', () => {
  const env = makeEnv(DEFAULT, {});
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('podobne'), states, env)[0];
  expect(f.result.value).toBeCloseTo(0.2, 12);
  expect(f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { value: number }).value)).toEqual([expect.closeTo(0.042, 12), expect.closeTo(0.21, 12)]);
  // beta(1,2; 2,8): wariancja = a × b / ((a + b)² × (a + b + 1)) = 0,042
  expect((1.2 * 2.8) / (16 * 5)).toBeCloseTo(0.042, 12);
  const [deff] = formulasAt(idx('efekt'), states, env);
  expect(deff.result.value).toBeCloseTo(100.8, 9);
  expect(formulasAt(idx('efektywna'), states, env)[0].result.value).toBeCloseTo(99.2063, 3);
  const expected: Record<number, [number, number]> = { 20: [100.8, 99.206], 100: [20.8, 480.769], 1000: [2.8, 3571.429], 10000: [1, 10000] };
  for (const [S, [d, e]] of Object.entries(expected)) {
    const env2 = makeEnv(DEFAULT, { podzial: Number(S) });
    const fs = formulasAt(idx('budzet'), states, env2);
    expect(fs[0].result.value).toBeCloseTo(d, 9);
    expect(fs[1].result.value).toBeCloseTo(e, 2);
  }
});

it('symulacja: rozrzut powtórzeń ok. 4,6 punktu procentowego, ok. 10 razy błąd naiwny (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const sims = states[idx('symulacja') + 1].sims;
    expect(sims.length).toBe(1000);
    expect(Math.abs(sdN1(sims) - 4.6)).toBeLessThan(0.45);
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
  }
});

it('typowa pomyłka (błąd naiwny ok. 0,5) nigdy nie jest „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const p = lesson.steps[idx('symulacja')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('symulacja') + 1];
    for (const g of [0.46, 0.5, 0.9]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, ${g}`).toBe('daleko');
    expect(p.reveal(4.6, st, env).verdict).not.toBe('daleko');
  }
});

it('komentarz „daleko” rozróżnia pomyłki; manipulacja bez błędu zaokrąglenia; pas i sesja w tekstach', () => {
  const p = lesson.steps[idx('symulacja')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('symulacja') + 1];
  expect(p.reveal(0.5, st, env).comment).toMatch(/^To bliżej błędu naiwnego/);
  expect(p.reveal(9, st, env).comment).toMatch(/^Za dużo\./);
  expect(p.reveal(2.8, st, env).comment).toMatch(/^Za mało/);
  expect(manipOk(240, 20) && manipOk(216, 50) && manipOk(300, 8)).toBe(true);
  const z3 = lesson.tasks.find((t) => t.kind === 'manipulacja') as ManipulationTask;
  const e = makeEnv(DEFAULT, { ...Object.fromEntries(z3.demo.params.map((q) => [q.id, q.default])), sesje: 240, probki: 20 });
  expect(z3.check(z3.demo.init(e), e).status).not.toContain('potrzeba');
  const all = JSON.stringify(lesson.traps) + lesson.steps.map((s, k) => resolveText(s.what, states[k + 1], env)).join(' ');
  expect(all).not.toMatch(/gracz|pasu/);
});

describe('zadania', () => {
  it('z1: efektywna liczebność 99,2; pomyłki 20, 100, 10 000 odrzucone', () => {
    const z1 = task('5.8-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(10000 / 100.8, 9);
    expect(gradeTask(z1, '99,2').correct).toBe(true);
    expect(gradeTask(z1, '99').correct).toBe(true);
    for (const w of ['20', '100', '10000']) expect(gradeTask(z1, w).correct, w).toBe(false);
  });
  it('z2: najlepszy plan 1 200 × 10', () => {
    const z2 = task('5.8-z2') as ChoiceTask;
    expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['c']);
    expect(z2.options.find((o) => o.id === 'c')!.why).toContain(fmtFixed(12000 / 2.8, 1));
    expect(z2.options.find((o) => o.id === 'a')!.why).toContain('59,8');
  });
  it('z3: 209 sesji to najmniej; check na całej siatce zgodny z rachunkiem', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('5.8-z3') as ManipulationTask;
    const demo = z3.demo as Demo<unknown>;
    const ok = (k: number, m: number): boolean => k * m <= 20000 && (k * m) / (1 + (m - 1) * 0.2) >= 1000;
    let minK = Infinity;
    for (let k = 20; k <= 1000; k++) for (let m = 1; m <= 500; m++) if (ok(k, m)) { minK = Math.min(minK, k); break; }
    expect(minK).toBe(209);
    const at = (k: number, m: number) => { const env = makeEnv(DEFAULT, { sesje: k, probki: m }); return z3.check(demo.init(env), env); };
    expect(at(209, 95).ok).toBe(true);
    expect(at(208, 96).ok).toBe(false);
    expect(at(1000, 20).ok).toBe(false);
    for (let k = 20; k <= 1000; k += 7) for (let m = 1; m <= 500; m += 13) expect(at(k, m).ok, `${k}×${m}`).toBe(k === 209 && ok(k, m));
    for (let m = 1; m <= 500; m++) expect(at(209, m).ok, `209×${m}`).toBe(ok(209, m));
  });
  it('z4: przy korelacji 0 rozrzut = błąd naiwny 0,458; 4,6 to „daleko”', () => {
    const z4 = task('5.8-z4') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    expect(z4.reveal(0.46, null, env).verdict).toBe('trafione');
    expect(z4.reveal(4.6, null, env).verdict).toBe('daleko');
    expect(z4.reveal(0.46, null, env).truthText).toBe('0,458 punktu procentowego');
  });
  it('z5: błędne zdania 2 i 4', () => {
    const t = task('5.8-z5');
    if (t.kind !== 'znajdz-blad') throw new Error('typ');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(t.segments[1].text).toContain('± 0,9 punktu procentowego');
  });
});

it('pułapka 3: bez zmiany alarm z próbek w większości porównań, z sesji rzadko', () => {
  const cmp = comparisons(makeEnv(DEFAULT, {}).rng(5));
  const share = (xs: number[]): number => xs.filter((v) => Math.abs(v) > 2).length / xs.length;
  expect(share(cmp.map((c) => c.naiveRatio))).toBeGreaterThan(0.75);
  expect(share(cmp.map((c) => c.sessionRatio))).toBeLessThan(0.12);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{ splaszcz: false }, { splaszcz: true }]) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    }
  }
  for (const S of [5, 2000]) for (const m of [1, 1000]) for (const icc of [0, 0.9]) {
    const env = makeEnv(DEFAULT, { sesje: S, probki: m, korelacja: icc, splaszcz: false });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${S}/${m}/${icc}`)).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo as Demo<unknown>;
    const p = demo.params[0];
    const values = p.kind === 'toggle' ? [false, true] : (p.options ?? []).map((o) => o.value);
    for (const v of values) {
      const env = makeEnv(DEFAULT, { [p.id]: v });
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v}`)).toEqual([]);
    }
  }
  for (const t of lesson.tasks) {
    const demo = (t as { demo?: Demo<unknown> }).demo;
    if (!demo) continue;
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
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

it('krok „efekt”: efekt schematu może być mniejszy od 1 (nie tylko „zwiększa”)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('efekt');
  const t = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(t).toContain('jest większa (albo mniejsza) niż przy prostej próbie losowej');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
