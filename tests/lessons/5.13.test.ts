import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_DIRECTION, type State } from '../../src/lessons/5.13/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_DIRECTION]: 'lewo-wolno' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

/** Niezależne przeliczenie: najkrótsza droga po okręgu (°) i pozorna prędkość (obroty/s), bez model.ts. */
const shortest = (d: number): number => {
  const r = Math.round(d * 1e6) / 1e6;
  return ((((r + 180) % 360) + 360) % 360) - 180;
};
const apparent = (f: number, dt: number): number => shortest(360 * f * dt) / 360 / dt;

describe('kotwice ze specyfikacji (bez ziarna)', () => {
  it('pozorne prędkości karuzeli 0,9 Hz', () => {
    expect(apparent(0.9, 1)).toBeCloseTo(-0.1, 9);
    expect(apparent(0.9, 1 / 0.9)).toBeCloseTo(0, 9);
    expect(apparent(0.9, 0.8)).toBeCloseTo(-0.35, 9);
    expect(apparent(0.9, 0.5)).toBeCloseTo(0.9, 9);
    expect(apparent(0.9, 0.55)).toBeCloseTo(0.9, 9);
    expect(shortest(360 * 0.9 * 0.56)).toBeCloseTo(-178.56, 6);
    expect(shortest(180)).toBe(-180); // umowa przy dokładnie pół obrotu
  });
  it('wzory kroków pokazują te same kotwice', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const last = (id: string): number => { const fs = formulasAt(idx(id), states, env); return fs[3].result.value; };
    expect(last('zapis-1')).toBeCloseTo(apparent(0.9, 1), 9);
    expect(last('zapis-stoi')).toBeCloseTo(0, 9);
    expect(last('odpowiedz')).toBeCloseTo(0.9, 9);
    const lim = formulasAt(idx('regula'), states, env)[4];
    expect(lim.result.value).toBeCloseTo(1 / 1.8, 9);
    expect(lim.result.text).toBe('0,556');
    const six = formulasAt(idx('czas-klatki'), states, env);
    expect(six[1].result.value).toBeCloseTo(Math.abs(0.5 - 1 / 1.5), 9);
    expect(six[2].result.text).toBe('6');
  });
});

it('krok 5: suwak na całej siatce — wzory zgodne z niezależnym rachunkiem i arytmetyką', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let d = 10; d <= 200; d++) {
    const dt = d / 100;
    const { states, env } = runSteps(lesson, DEFAULT, { odstep: dt }, ANSWERS);
    const k = idx('regula'), fs = formulasAt(k, states, env);
    expect(fs[3].result.value, `odstęp ${dt}`).toBeCloseTo(apparent(0.9, dt), 9);
    for (const f of fs) expectArithmetic(formulaText(f), `odstęp ${dt}`);
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expectArithmetic(what, `odstęp ${dt}, co robimy`);
    expect(what).toContain(90 * d < 5000 ? '— wiernie' : '— niewiernie');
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
    expect(found).toBeGreaterThan(20);
  }
});

it('kroki 6–7: zapis punktowy co 1,5 s ma fałszywą falę, maksimum łapie każdy szczyt, średnie wahają się słabiej (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('zagregowany') + 1];
    // przeliczenie z surowego szumu: 18 + 6 × kształt + szum, klatki co 0,02 s
    const vals: number[] = [];
    for (let i = 0; i < s.noise.length; i++) {
      const t = i * 0.02, u = Math.abs(t - 2 * Math.round(t / 2)) / 2;
      vals.push(18 + 6 * (u <= 0.15 ? 1 : u < 0.25 ? (0.25 - u) / 0.1 : 0) + s.noise[i]);
    }
    const pts = [], maxes = [], means = [];
    for (let k = 1; k <= 16; k++) pts.push(vals[75 * k]);
    for (let k = 0; k < 16; k++) { const w = vals.slice(75 * k, 75 * k + 75); maxes.push(Math.max(...w)); means.push(w.reduce((a, b) => a + b, 0) / w.length); }
    expect(Math.max(...pts) - Math.min(...pts)).toBeGreaterThan(4.5);
    expect(Math.min(...maxes)).toBeGreaterThan(23);
    expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.5 * (Math.max(...pts) - Math.min(...pts)));
    // zapis co 2 s: zawsze ta sama faza (szczyt) — płaska linia
    const sync = []; for (let k = 1; k <= 12; k++) sync.push(vals[100 * k]);
    expect(Math.max(...sync) - Math.min(...sync)).toBeLessThan(3);
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('5.13-z1') as ManipulationTask;
  const env = (odstep: number) => makeEnv(DEFAULT, { odstep });
  const st = (v: number) => z1.demo.init(env(v));
  let best = 0;
  for (let d = 10; d <= 200; d++) if (90 * d < 5000) best = d;
  expect(best).toBe(55);
  for (let d = 10; d <= 200; d++) expect(z1.check(st(d / 100), env(d / 100)).ok, `odstęp ${d}`).toBe(d === best);
  expect(String(z1.check(st(0.55), env(0.55)).status)).toContain('178,2° — wiernie');
  expect(String(z1.check(st(0.56), env(0.56)).status)).toContain('181,4° — wstecz');
  const z2 = task('5.13-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(-0.35, 9);
  expect(gradeTask(z2, '−0,35').correct).toBe(true);
  expect(gradeTask(z2, '-0.35').correct).toBe(true);
  for (const w of ['0,9', '−0,28', '0,35']) expect(gradeTask(z2, w).correct, w).toBe(false);
  const z3 = task('5.13-z3') as PredictTask;
  const e3 = makeEnv(DEFAULT, {});
  const s3 = z3.demo!.init(e3);
  expect(z3.reveal(6, s3, e3).verdict).toBe('trafione');
  expect(z3.reveal(2, s3, e3).verdict).toBe('daleko');
  expect(z3.reveal(1.5, s3, e3).verdict).toBe('daleko');
});

it('predykcja kierunku: typowa pomyłka (w prawo, tak samo) zawsze „daleko”', () => {
  const p = lesson.steps[idx('zapis-1')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p.reveal('prawo-tak-samo', states[idx('zapis-1') + 1], env).verdict).toBe('daleko');
  expect(p.reveal('lewo-wolno', states[idx('zapis-1') + 1], env).verdict).toBe('trafione');
});

it('pułapka 1: bez drżenia każdy krok w lewo, z drżeniem kierunek się przełącza (ziarna 1–20)', () => {
  const demo = lesson.traps[0].demo as Demo<{ times: number[] }>;
  let mixed = 0;
  for (let seed = 1; seed <= 20; seed++) {
    for (const drzenie of [false, true]) {
      const env = makeEnv(seed, { drzenie });
      const s = demo.init(env);
      let right = 0, left = 0;
      for (let k = 1; k < s.times.length; k++) (shortest(360 * 0.9 * (s.times[k] - s.times[k - 1])) > 0 ? right++ : left++);
      if (!drzenie) expect(right).toBe(0);
      else if (right > 0 && left > 0) mixed++;
    }
  }
  expect(mixed).toBeGreaterThanOrEqual(19);
});

it('piaskownica: obietnica wstępu (0,56 s, ± 0,01 s) przełącza kierunek; krok 5 Po co rozróżnia trzy zakresy', () => {
  const sb = lesson.sandbox;
  expect(sb.intro).toContain('„Odstęp zapisu” na 0,56 s i „Drżenie zegara” na ± 0,01 s');
  for (const seed of [DEFAULT, 2, 12345]) {
    const env = makeEnv(seed, { dt: 0.56, drzenie: 0.01 }), st = sb.init(env);
    const r = sb.readouts!(st, env).find((x) => x.label === 'kroki odtworzenia z drżeniem')!;
    const [, right, left] = /w prawo (\d+), w lewo (\d+)/.exec(r.text)!.map(Number);
    expect(right, `${seed}: ${r.text}`).toBeGreaterThan(0);
    expect(left, `${seed}: ${r.text}`).toBeGreaterThan(0);
  }
  const why = String(lesson.steps[idx('regula')].why);
  expect(why).toContain('Między pół a całym obrotem krótsza jest droga w lewo');
  expect(why).toContain('Powyżej całego obrotu');
  // przy 1,30 s (1,17 obrotu) odtworzenie idzie w prawo, wolniej — zgodnie z nowym Po co
  expect(apparent(0.9, 1.3)).toBeGreaterThan(0);
  expect(apparent(0.9, 1.3)).toBeLessThan(0.9);
});

it('pułapka 2: punktowo fala 3 ms, średnia z okna poniżej 0,2 ms', () => {
  const demo = lesson.traps[1].demo as Demo<{ mean: boolean }>;
  const rangeOf = (mean: boolean): number => {
    const r = demo.readouts!(demo.init(makeEnv(DEFAULT, { srednia: mean })), makeEnv(DEFAULT, { srednia: mean }))[0];
    return r.value!;
  };
  expect(rangeOf(false)).toBeCloseTo(3, 9);
  expect(rangeOf(true)).toBeLessThan(0.2);
});

it('podpisy w kadrze: kroki (3 ziarna, z góry i z boku), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const gora of [false, true]) {
    runSteps(lesson, seed, { gora }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${gora}/${i}`)).toEqual([]));
  }
  const sb = lesson.sandbox;
  for (const widok of ['karuzela', 'wykres']) for (const gora of [false, true]) for (const dt of [0.05, 3]) {
    const env = makeEnv(DEFAULT, { widok, gora, dt, f: 3, drzenie: 0.1, tryb: 'maksimum' });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${widok}/${gora}/${dt}`)).toEqual([]);
  }
  lesson.traps.forEach((t) => {
    for (const on of [false, true]) {
      const env = makeEnv(DEFAULT, { drzenie: on, srednia: on });
      const d = t.demo!;
      expect(labelProblems(d.view(d.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${on}`)).toEqual([]);
    }
  });
  for (const t of lesson.tasks) {
    const d = (t as { demo?: Demo<unknown> }).demo;
    if (!d) continue;
    const env = makeEnv(DEFAULT, { odstep: 2 });
    expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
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
  let n = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
  expect(n).toBeGreaterThanOrEqual(5);
});
