import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task, Vec3 } from '../../src/engine/types';
import lesson, { PREDICT_K, type State } from '../../src/lessons/5.18/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_K]: 'kilka' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => {
  for (const t of lesson.tasks) {
    if (t.id === id) return t;
    if (t.kind === 'studium') for (const s of (t as CaseStudyTask).stages) if (s.id === id) return s;
  }
  throw new Error(id);
};
const whatAt = (id: string, seed: number): string => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

/** Niezależne liczenie: klucz woksela z dzielenia i podłogi, bez funkcji z model.ts. */
function hottest(all: readonly Vec3[], probe: readonly Vec3[], a: number, sx: number, sz: number): number {
  const key = (p: Vec3): string => `${Math.floor((p[0] + 4 - sx) / a)},${Math.floor(p[1] / a)},${Math.floor((p[2] + 10 - sz) / a)}`;
  const c = new Map<string, number>();
  for (const p of all) c.set(key(p), (c.get(key(p)) ?? 0) + 1);
  let best = 0;
  for (const p of probe) best = Math.max(best, c.get(key(p)) ?? 0);
  return best;
}

it('przeliczenie inną drogą (3 ziarna): B, A po przesunięciu, A przy 1 m', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('przesuniecie') + 1];
    const all = [...s.w.bg, ...s.w.a];
    expect(s.w.bg.length).toBe(336);
    expect(s.w.a.length).toBe(40);
    for (const p of s.w.a) expect(Math.hypot(p[0] - 6, p[1] - 0.5, p[2] + 7)).toBeLessThanOrEqual(0.5 + 1e-12);
    expect(hottest(all, s.bPts, 0.5, 0, 0)).toBe(s.bCount);
    const f = formulasAt(idx('przesuniecie'), states, env)[0];
    const [shifted, plain] = f.expr.filter((t) => typeof t !== 'string') as Array<{ value: number }>;
    expect(shifted.value).toBe(hottest(all, s.w.a, 1, 0.5, 0.5));
    expect(plain.value).toBe(hottest(all, s.w.a, 1, 0, 0));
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
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
  for (const w of lesson.sheet.words) expectArithmetic(w.note ?? '', w.name);
  const z4 = task('5.18-z4') as FindErrorTask;
  for (const s of z4.segments) expectArithmetic(richToPlain(s.why), s.id);
});

it('kotwice ze specyfikacji (policzone w Pythonie)', () => {
  const p = lesson.steps[idx('male')].formulas!(runSteps(lesson, DEFAULT, {}, ANSWERS).states[idx('male') + 1], makeEnv(DEFAULT, {}));
  expect(p[0].result.value).toBeCloseTo(0.25, 12);
  expect(p[1].result.value).toBeCloseTo(0.16411, 4); // szansa(maks. ≥ 4) przy 1 344 wokselach
  const t = whatAt('male', DEFAULT);
  expect(t).toContain('= 1 344');
  expect(t).toContain('najwyżej 3 — to typowe maksimum; w 95% powtórzeń najwyżej 4');
  expect(whatAt('metr', DEFAULT)).toContain('typowe maksimum tła 7 (95%: 8)');
  expect(whatAt('metr', DEFAULT)).toContain('4 + 7 × 0,25 = 5,75');
  expect(whatAt('duze', DEFAULT)).toContain('typowe maksimum tła 24 (95%: 28)');
  const pred = lesson.steps[idx('male')].predict as PredictTask;
  expect(pred.explanation).toContain('średnio 2,9 woksela');
});

it('przebieg domyślny: B ma 4 z dala od A, A przy 1 m ma 13–17, B świeci tylko przy 0,5 m bez przesunięcia', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[states.length - 1];
  const all = [...s.w.bg, ...s.w.a];
  expect(s.bCount).toBe(4);
  const c: Vec3 = [0, 1, 2].map((k) => s.bPts.reduce((a, p) => a + p[k], 0) / s.bPts.length) as Vec3;
  expect(Math.hypot(c[0] - 6, c[1] - 0.5, c[2] + 7)).toBeGreaterThan(2);
  const a1 = hottest(all, s.w.a, 1, 0, 0);
  expect(a1).toBeGreaterThanOrEqual(13);
  expect(a1).toBeLessThanOrEqual(17);
  const t7 = whatAt('trwalosc', DEFAULT);
  expect(t7).toContain('A wychodzi ponad typowe maksimum w 6 z 6 ustawień, B — w 1 z nich (0,5 m, bez przesunięcia)');
});

it('predykcja kroku 2: „żadnego” zawsze daleko, „kilka” trafione (ziarna 1–20)', () => {
  const p = lesson.steps[idx('male')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p.reveal('zero', states[idx('male') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('kilka', states[idx('male') + 1], env).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('5.18-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.25, 12);
  expect(gradeTask(z2, '0,25').correct).toBe(true);
  for (const w of ['1', '0,5', '2']) expect(gradeTask(z2, w).correct).toBe(false);
  const z3 = task('5.18-z3') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(z3.reveal(0.5, null, env).verdict).toBe('trafione');
  expect(z3.reveal(2, null, env).verdict).toBe('daleko');
  expect(z3.reveal(1, null, env).verdict).toBe('daleko');
  const z4 = task('5.18-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  expect(richToPlain(z4.segments[2].why)).toContain('10 752 × 0,000478 = 5,1');
  expect(richToPlain(z4.segments[2].why)).toContain('99%');
});

describe('manipulacje studium', () => {
  const run = (t: ManipulationTask, seed: number, params: Record<string, number>): boolean => {
    const env = makeEnv(seed, { ...defaultParams(t.demo.params), ...params });
    return t.check(t.demo.init(env), env).ok;
  };
  it('(a) rozmiar: dokładnie jedno ustawienie zalicza, przy ziarnie domyślnym 1 m', () => {
    const t = task('5.18-z1a') as ManipulationTask;
    expect(run(t, DEFAULT, { rozmiar: 1 })).toBe(true);
    expect(run(t, DEFAULT, { rozmiar: 0.5 })).toBe(false);
    expect(run(t, DEFAULT, { rozmiar: 2 })).toBe(false);
    for (let seed = 1; seed <= 8; seed++) expect([0.5, 1, 2].filter((r) => run(t, seed, { rozmiar: r })).length).toBeLessThanOrEqual(1);
  });
  it('(b) przesunięcie: przy ziarnie domyślnym 0,5 m, zawsze co najmniej jedno ustawienie', () => {
    const t = task('5.18-z1b') as ManipulationTask;
    expect(run(t, DEFAULT, { przesuniecie: 0.5 })).toBe(true);
    expect(run(t, DEFAULT, { przesuniecie: 0 })).toBe(false);
    for (let seed = 1; seed <= 8; seed++) expect([0, 0.25, 0.5, 0.75, 1].some((v) => run(t, seed, { przesuniecie: v }))).toBe(true);
  });
});

it('podpisy w kadrze: kroki (3 ziarna, z góry i z ukosa), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const gora of [false, true]) {
    runSteps(lesson, seed, { gora }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${gora}/${i}`)).toEqual([]));
  }
  const check = (demo: Demo<unknown>, W: number, H: number, params: Record<string, number | boolean>, where: string): void => {
    const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...params });
    expect(labelProblems(demo.view(demo.init(env), env), W, H, where)).toEqual([]);
  };
  for (const rozmiar of [0.25, 1, 2]) for (const promien of [0.2, 2]) check(lesson.sandbox as Demo<unknown>, AREA.piaskownica.W, AREA.piaskownica.H, { rozmiar, promien }, `piaskownica ${rozmiar}/${promien}`);
  for (const t of lesson.traps) for (const p of t.demo!.params) for (const v of p.kind === 'toggle' ? [false, true] : p.values ?? [p.default as number]) check(t.demo as Demo<unknown>, AREA.pulapki.W, AREA.pulapki.H, { [p.id]: v }, t.id);
  for (const id of ['5.18-z1a', '5.18-z1b']) check((task(id) as ManipulationTask).demo as Demo<unknown>, AREA.zadania.W, AREA.zadania.H, {}, id);
});

it('animacje: ciągłość, czas kroku < 300 ms', () => {
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  const t0 = performance.now();
  runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect((performance.now() - t0) / (lesson.steps.length + 1)).toBeLessThan(300);
});

it('piaskownica: skrajne suwaki bez NaN, domyślne = krok 3', () => {
  const sb = lesson.sandbox as Demo<unknown>;
  for (const p of [{ tlo: 5000, rozmiar: 0.25 }, { tlo: 100, rozmiar: 2, sila: 0 }, { sila: 100, promien: 2 }] as Array<Record<string, number>>) {
    const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), ...p });
    const t0 = performance.now();
    for (const r of sb.readouts!(sb.init(env), env)) expect(r.text).not.toMatch(/NaN|Infinity/);
    expect(performance.now() - t0).toBeLessThan(300);
  }
  const env = makeEnv(DEFAULT, defaultParams(sb.params));
  const a = sb.readouts!(sb.init(env), env).find((r) => r.label.startsWith('A /'))!;
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[idx('metr') + 1];
  expect(a.text.startsWith(`${hottest([...s.w.bg, ...s.w.a], s.w.a, 1, 0, 0)} /`)).toBe(true);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const all = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
  for (const t of all) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: obwódka z samego tła, rozmiary dzielące warstwę, odczyty brzegu, B przy ziarnach bez woksela z 4', () => {
  const [p1, p2] = lesson.traps;
  // szansa obwódki z samego tła (Python: 16,4% przy 0,5 m, 37,7% przy 2 m)
  expect(p1.watch).toContain('przy 0,5 m w 16% map'); expect(p1.watch).toContain('przy 2 m w 38%');
  expect(p1.body.replace(/[  ]/g, ' ')).toContain('1 344 woksele to 1 344 porównania');
  // piaskownica: tylko rozmiary dzielące 14 × 2 × 6 m
  const size = lesson.sandbox.params.find((q) => q.id === 'rozmiar')!;
  for (const v of size.values!) for (const d of [14, 2, 6]) expect(Number.isInteger(d / v), `${v} m`).toBe(true);
  // pułapka 2: gęstość = pokazana średnia / objętość wewnątrz
  for (const seed of [DEFAULT, 2, 12345]) {
    const e = makeEnv(seed, { poprawka: true }), e0 = makeEnv(seed, { poprawka: false });
    const on = p2.demo!.readouts!(p2.demo!.init(e), e), off = p2.demo!.readouts!(p2.demo!.init(e0), e0);
    const num = (t: string): number => Number(t.replace(',', '.'));
    [1, 0.5, 0.25].forEach((frac, i) => expect(num(on[i].text), `ziarno ${seed}, ${i}`).toBeCloseTo(Math.round((num(off[i].text) / frac) * 100) / 100, 9));
  }
  // wzór szansy maksimum z nawiasami i objaśnieniem potęgi
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('male'), states, env)[1];
  expect(f.expr.filter((t) => t === '(').length).toBe(2);
  expect((f.note ?? '').replace(/[  ]/g, ' ')).toContain('Potęga, bo wszystkie 1 344 woksele');
  // ziarno 12345: B nie świeci przy 0,5 m, więc w kroku 3 nie „gaśnie”
  for (const seed of [DEFAULT, 12345, 2, 3, 4, 5]) {
    const r = runSteps(lesson, seed, {}, ANSWERS), st = r.states[idx('metr') + 1];
    const t3 = richToPlain(resolveText(lesson.steps[idx('metr')].what, st, r.env));
    const t2 = richToPlain(resolveText(lesson.steps[idx('male')].what, r.states[idx('male') + 1], r.env));
    if (t2.includes('B jej nie ma')) expect(t3, `ziarno ${seed}`).not.toContain('B gaśnie');
  }
});
