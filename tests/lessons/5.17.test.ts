import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_GRID, type State } from '../../src/lessons/5.17/lesson';
import { frameMsAt, rhythmGrid } from '../../src/lessons/5.17/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_GRID]: 'przesuniety' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const after = (st: State[], id: string): State => st[idx(id) + 1];
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sdOf = (xs: readonly number[]): number => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)); };
/** Rozrzut odtworzony z histogramu (środki przedziałów 0,25 ms) — do porównań z tolerancją ±10%. */
const histSd = (counts: readonly number[]): number => {
  const xs: number[] = [];
  counts.forEach((c, b) => { for (let i = 0; i < c; i++) xs.push(18 + (b + 0.5) * 0.25); });
  return sdOf(xs);
};

// Pole przepisane niezależnie od model.ts (wzór ze specyfikacji).
const field = (x: number, y: number, z: number): number => {
  const east = x >= 3;
  return (east ? 26 : 18) + (east ? 5.916 : 1.118) * 2 * Math.sin((2 * Math.PI * (x + 4)) / 1.75) * Math.sin((2 * Math.PI * (z + 10)) / 1.5) + 1.732 * ((2 * y) / 6 - 1);
};

describe('prawdy pola (siatka środków komórek, niezależnie od model.ts)', () => {
  it('średnie i odchylenia ze specyfikacji', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const NX = 112, NY = 12, NZ = 48;   // krok 0,125 m: pełne okresy fali w obu połowach
    const all: number[] = [], w: number[] = [], e: number[] = [];
    let floor = 0, head = 0, headW = 0, headE = 0, nf = 0, nhW = 0, nhE = 0;
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
      const x = -4 + ((i + 0.5) * 14) / NX, z = -10 + ((k + 0.5) * 6) / NZ;
      for (let j = 0; j < NY; j++) { const v = field(x, ((j + 0.5) * 6) / NY, z); all.push(v); (x < 3 ? w : e).push(v); }
      floor += field(x, 0, z); nf++;
      const h = field(x, 1.6, z); head += h;
      if (x < 3) { headW += h; nhW++; } else { headE += h; nhE++; }
    }
    const m = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    const sdp = (xs: number[]): number => Math.sqrt(m(xs.map((v) => (v - m(xs)) ** 2)));
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const vol = formulasAt(idx('pole'), states, env)[0];
    expect(vol.result.value).toBeCloseTo(m(all), 6);
    expect(m(all)).toBeCloseTo(22.0, 6);
    expect(sdp(w)).toBeCloseTo(1.5, 2);
    expect(sdp(e)).toBeCloseTo(6.0, 2);
    expect(sdp(all)).toBeCloseTo(5.93, 2);
    expect(floor / nf).toBeCloseTo(20.268, 3);
    expect(head / nf).toBeCloseTo(21.192, 3);
    expect(0.3 * (headW / nhW) + 0.7 * (headE / nhE)).toBeCloseTo(22.792, 3);
    expect(richToPlain(resolveText(lesson.steps[idx('pole')].what, states[1], env))).toContain('= 22,0 ms');
  });

  it('siatka 5 × 2 × 5 daje zawsze 22,8; siatka w rytmie 22,0 … 29,0', () => {
    let s = 0;
    for (const x of [-2.6, 0.2, 3.0, 5.8, 8.6]) for (const y of [1.5, 4.5]) for (const z of [-9.4, -8.2, -7.0, -5.8, -4.6]) s += field(x, y, z);
    expect(s / 50).toBeCloseTo(22.8, 9);
    for (const seed of [DEFAULT, 2, 12345]) {
      const st = after(runSteps(lesson, seed, {}, ANSWERS).states, 'siatka');
      expect(st.meanEst).toBeCloseTo(22.8, 9);
      expect(st.spread).toBeLessThan(1e-9);
    }
    const trap = lesson.traps.find((t) => t.id === 'rytm')!.demo!;
    const at = (sh: number): number => (trap.init(makeEnv(DEFAULT, { przes: sh })) as { value: number }).value;
    expect(at(0)).toBeCloseTo(22.0, 9);
    expect(at(0.25)).toBeCloseTo(29.034, 3);
    for (let sh = 0; sh <= 1.0001; sh += 0.05) { expect(at(sh)).toBeGreaterThanOrEqual(22.0 - 1e-9); expect(at(sh)).toBeLessThanOrEqual(29.04); }
  });
});

it('rozrzuty z symulacji w granicach ±10% (ziarno domyślne i 2)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const near = (v: number, ref: number): void => { expect(v).toBeGreaterThan(ref * 0.9); expect(v).toBeLessThan(ref * 1.1); };
    near(after(states, 'losowo').spread, 5.927 / Math.sqrt(50));
    near(histSd(after(states, 'losowo').counts), 0.84);
    near(after(states, 'rowne-losowe').spread, 0.65);
    near(after(states, 'warstwy').spread, 0.618);
    near(after(states, 'przydzial').spread, 0.530);
    near(after(states, 'odpowiedz').spread, 0.530);
    for (const [uklad, ref] of [['poisson', 0.64], ['halton', 0.315]] as const) near(after(runSteps(lesson, seed, { uklad }, ANSWERS).states, 'rowne-losowe').spread, ref);
    for (const k of ['losowo', 'rowne-losowe', 'warstwy', 'odpowiedz'] as const) expect(Math.abs(after(states, k).meanEst - 22)).toBeLessThan(0.15);
  }
});

it('przebieg domyślny: rozrzut losowy blisko wzoru, Halton najlepszy w zadaniu 3', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(Math.abs(after(states, 'losowo').spread - 0.838)).toBeLessThan(0.05);
  const z3 = task('5.17-z3') as PredictTask;
  expect(z3.reveal('halton', null, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
  expect(z3.reveal('losowo', null, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
  expect(z3.reveal('drganie', null, makeEnv(DEFAULT, {})).verdict).toBe('blisko');
});

it('wzory: 0,84; 0,618; 0,530; przydział 10 / 40', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(formulasAt(idx('losowo'), states, env)[0].result.text).toBe('0,84 ms');
  expect(formulasAt(idx('warstwy'), states, env)[1].result.text).toBe('0,618');
  expect(formulasAt(idx('przydzial'), states, env)[1].result.text).toBe('0,530');
  const what = richToPlain(resolveText(lesson.steps[idx('przydzial')].what, after(states, 'przydzial'), env));
  expect(what).toContain('= 10 sond, wschód = 50 − 10 = 40');
  expect(richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, after(states, 'odpowiedz'), env))).toContain('50 × (0,839 / 0,530)² = 50 × 2,506 = 125 losowych sond');
  for (const czego of ['objetosc', 'podloga', 'glowa', 'trasy']) {
    const r = runSteps(lesson, DEFAULT, { czego }, ANSWERS);
    const f = formulasAt(idx('czego'), r.states, r.env)[0];
    expect(f.result.text).toBe({ objetosc: '22,0 ms', podloga: '20,3 ms', glowa: '21,2 ms', trasy: '22,8 ms' }[czego]);
    expect(expectArithmetic(formulaText(f).replace(' ms', ''), czego)).toBe(1);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, suwak wschodu na skrajach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const runs: Array<[number, Record<string, unknown>]> = [];
  for (let seed = 1; seed <= 20; seed++) runs.push([seed, {}]);
  runs.push([DEFAULT, { wschod: 1 }], [DEFAULT, { wschod: 49 }], [DEFAULT, { uklad: 'poisson' }]);
  for (const [seed, params] of runs) {
    const { states, env } = runSteps(lesson, seed, params as never, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f).replace(/ ms$/, ''), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('predykcja siatki: „lepszy” i „to samo” zawsze „daleko”', () => {
  const p = lesson.steps[idx('siatka')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = after(states, 'siatka');
    expect(p.reveal('lepszy', st, env).verdict).toBe('daleko');
    expect(p.reveal('to-samo', st, env).verdict).toBe('daleko');
    expect(p.reveal('przesuniety', st, env).verdict).toBe('trafione');
  }
});

it('klucze zadań', () => {
  const z1 = task('5.17-z1') as ManipulationTask;
  const st = (n: number) => z1.demo.init(makeEnv(DEFAULT, { wschod: n }));
  expect(z1.check(st(40), makeEnv(DEFAULT, {})).ok).toBe(true);
  for (const n of [1, 25, 39, 41, 49]) expect(z1.check(st(n), makeEnv(DEFAULT, {})).ok).toBe(false);
  expect(richToPlain(z1.check(st(25), makeEnv(DEFAULT, {})).status)).toBe('teraz 0,618 ms; najmniejszy możliwy 0,530 ms');
  const z2 = task('5.17-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(21.95, 9);
  expect(gradeTask(z2, '21,95').correct).toBe(true);
  expect(gradeTask(z2, '21,95 ms').correct).toBe(true);
  expect(gradeTask(z2, '24,14').correct).toBe(false);
  expect(z2.mistakes![0].value).toBeCloseTo(24.14, 9);
});

it('pułapka „bez wag”: 24,4 wobec 22,0', () => {
  const t = lesson.traps.find((x) => x.id === 'bez-wag')!;
  expect(richToPlain(t.body)).toContain('/ 50 = 24,4 ms');
  expect(expectArithmetic(richToPlain(t.body), 'bez wag')).toBeGreaterThan(0);
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const { label, params } of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, label)).toEqual([]);
  }
  for (const t of lesson.traps) for (const { label, params } of demoVariants(t.demo!)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${label}`)).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = 'demo' in t ? t.demo : undefined;
    if (!demo) continue;
    for (const { label, params } of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, params);
      let s = demo.init(env);
      expect(labelProblems(demo.view(s, env), AREA.zadania.W, AREA.zadania.H, `${t.id} ${label}`)).toEqual([]);
      for (const a of demo.actions ?? []) { const g = a.run(s, env); let r = g.next(); while (!r.done) r = g.next(); s = r.value; }
      expect(labelProblems(demo.view(s, env), AREA.zadania.W, AREA.zadania.H, `${t.id} ${label} po akcji`)).toEqual([]);
    }
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms; krok < 300 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const t0 = performance.now();
  const { states, env, views } = runSteps(lesson, 4242, {}, ANSWERS);
  expect((performance.now() - t0) / lesson.steps.length).toBeLessThan(300);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t1 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t1) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: siatka w rytmie zawinięta, pełny rachunek w podpowiedzi 3, komentarz do Haltona', () => {
  const avg = (sh: number): number => rhythmGrid(sh).map((q) => frameMsAt(q)).reduce((a, b) => a + b, 0) / rhythmGrid(sh).length;
  expect(avg(1)).toBeCloseTo(avg(0), 9);                  // przesunięcie o cały krok = ta sama faza fali (Python: 22,0)
  expect(avg(0)).toBeCloseTo(22.0, 6); expect(avg(0.25)).toBeCloseTo(29.034, 2); expect(avg(0.95)).toBeCloseTo(22.672, 2);
  for (const q of rhythmGrid(1)) { expect(q[0]).toBeLessThan(10); expect(q[2]).toBeLessThan(-4); }   // nic na ścianie
  const p = lesson.steps[idx('siatka')].predict as PredictTask;
  expect(p.hints[2]).toContain('x = −2,6; 0,2; 3; 5,8; 8,6 m');
  expect(p.hints[2]).toContain('0,4 × 18,0 + 0,6 × 26,0 = 22,8 ms');
  const z3 = task('5.17-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  const r = z3.reveal('halton', {}, env);
  if (r.verdict === 'trafione') { expect(r.comment).toContain('zgrały się z falą'); expect(r.comment).not.toContain('bez stałego wzoru'); }
});
