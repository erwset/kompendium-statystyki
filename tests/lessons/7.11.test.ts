import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PARAM_SHORT, PREDICT_SAMPLES, type State } from '../../src/lessons/7.11/lesson';
import { pooledRateApprox } from '../../src/lessons/7.11/model';
import { generateBeforeAfter } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SAMPLES]: 40 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const BOTH: Params[] = [{}, { [PARAM_SHORT]: true }];
const count = (a: readonly boolean[] | undefined): number => (a ?? []).filter(Boolean).length;
const final = (seed: number, params = {}): { s: State; env: ReturnType<typeof makeEnv> } => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return { s: states[states.length - 1], env };
};

it('przeliczenie inną drogą: alarmy wzorca z generatora świata i własnej miary (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('obietnica');
    const base = env.rng(11);
    let alarms = 0;
    for (let e = 0; e < 100; e++) {
      const d = generateBeforeAfter({ sessionsPerGroup: 40, buildEffectMs: 0 }, base.fork(e));
      const a = Array.from(d.frameMs.slice(0, 40));
      const b = Array.from(d.frameMs.slice(40));
      const m = (xs: number[]): number => xs.reduce((x, y) => x + y, 0) / xs.length;
      const ss = (xs: number[]): number => xs.reduce((x, y) => x + (y - m(xs)) ** 2, 0);
      const se = Math.sqrt(((ss(a) + ss(b)) / 78) * (2 / 40));
      if (Math.abs(m(b) - m(a)) / se > 1.959964) alarms++;
    }
    expect(count(states[k + 1].runs.wzorzec)).toBe(alarms);
    expect(formulasAt(k, states, env)[0].result.value).toBeCloseTo(alarms / 100, 12);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of BOTH) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(5);
    }
  }
});

it('przebieg domyślny: liczby bliskie kotwic offline', () => {
  const { s } = final(DEFAULT);
  const r = s.runs;
  expect(count(r.wzorzec)).toBeGreaterThanOrEqual(4);
  expect(count(r.wzorzec)).toBeLessThanOrEqual(6);
  expect(count(r.probki)).toBeGreaterThanOrEqual(37);
  expect(count(r.probki)).toBeLessThanOrEqual(45);
  expect(count(r.probkiSr)).toBeLessThanOrEqual(7);
  expect(count(r.szereg)).toBeGreaterThanOrEqual(49);
  expect(count(r.szereg)).toBeLessThanOrEqual(57);
  expect(count(r.r80)).toBeGreaterThanOrEqual(23);
  expect(count(r.r80)).toBeLessThanOrEqual(29);
  expect(count(r.r20)).toBeLessThanOrEqual(1);
  for (const k of [r.r50, r.r80o, r.r20o, r.r50o]) {
    expect(count(k)).toBeGreaterThanOrEqual(3);
    expect(count(k)).toBeLessThanOrEqual(7);
  }
  expect(count(r.ksztalt)).toBeGreaterThanOrEqual(4);
  expect(count(r.ksztalt)).toBeLessThanOrEqual(6);
  expect(count(r.moc)).toBeGreaterThanOrEqual(12);
  expect(count(r.moc)).toBeLessThanOrEqual(18);
  expect(count(r.mocLog)).toBeGreaterThan(count(r.moc));
});

it('ranking: niezależność > rozrzuty > długi ogon przy każdym ziarnie 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = final(seed).s.runs;
    expect(Math.min(count(r.probki), count(r.szereg)), `ziarno ${seed}`).toBeGreaterThan(count(r.r80));
    expect(count(r.r80), `ziarno ${seed}`).toBeGreaterThan(count(r.ksztalt));
    expect(count(r.r20), `ziarno ${seed}`).toBeLessThan(count(r.r80));
    expect(count(r.ksztalt), `ziarno ${seed}`).toBeLessThanOrEqual(12);
    expect(count(r.wzorzec), `ziarno ${seed}`).toBeLessThanOrEqual(12);
  }
});

it('typowa pomyłka „5–10 na 100” nigdy nie jest „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('probki')].predict as PredictTask;
  const z3 = task('7.11-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    for (const g of [5, 8, 10]) expect(p.reveal(g, states[idx('probki') + 1], env).verdict).toBe('daleko');
    const env3 = makeEnv(seed, {});
    const st3 = z3.demo!.init(env3);
    expect(z3.reveal(5, st3, env3).verdict).toBe('daleko');
    expect(z3.reveal(70, st3, env3).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z4 = task('7.11-z4') as NumericTask;
  expect(z4.answer).toBeCloseTo(200 / 5.32, 9); // 37,59 (Python: 200 / (1 + 9 × 0,48))
  expect(gradeTask(z4, '37,6').correct).toBe(true);
  expect(gradeTask(z4, '38').correct).toBe(true);
  expect(gradeTask(z4, '20').correct).toBe(false);
  expect(gradeTask(z4, '200').correct).toBe(false);
  expect(pooledRateApprox(80, 20, 3)).toBeCloseTo(0.2498, 3); // Python: 2 × (1 − Φ(1,96 × wspólny błąd / prawdziwy błąd))
  expect(pooledRateApprox(50, 50, 3)).toBeCloseTo(0.05, 9);
  expect(pooledRateApprox(20, 80, 3)).toBeLessThan(0.002);
});

it('odchylenie sesji Areny 3,88 ms: krok 2 (0,48 z 15,05 / 31,05), krok 4 (3,9 i 11,6 ms; 2,6 i 1,55), szum próbki 4 ms', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k2 = idx('probki'), k4 = idx('rozrzuty');
  const t2 = richToPlain(resolveText(lesson.steps[k2].what, states[k2 + 1], env));
  expect(t2).toContain('15,05 / (15,05 + 16) ≈ 0,48');
  const f2 = formulasAt(k2, states, env)[0];
  expect(f2.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')).toBe('1 + (próbki w sesji − 1) × korelacja w sesji');
  const t4 = richToPlain(resolveText(lesson.steps[k4].what, states[k4 + 1], env));
  expect(t4).toContain('odchyleniem 3,9 ms');
  expect(t4).toContain('(11,6 ms');
  const shown = formulasAt(k4, states, env).map(formulaText).join(' | ');
  expect(shown).not.toContain('4,1');
  expect(shown).not.toContain('12,2');
  // zadanie 4: 38 niezależnych próbek = tyle, co średnie 20 sesji; nie „więcej niż 20 sesji”
  expect(task('7.11-z4').explanation).toContain('38 niezależnych próbek');
  expect(task('7.11-z4').explanation).not.toContain('więcej niż');
  const tr = lesson.traps.find((t) => t.id === 'duza-proba')!;
  expect(tr.body).toContain('833 próbki na sesję');
  // ten sam scenariusz co pułapka 2 w 7.7: 49 980 próbek, efekt schematu 404, ok. 124 niezależne próbki
  expect(tr.body).toMatch(/49\s980 próbek z 60 sesji/);
  expect(tr.body).toContain('efekt schematu wynosi ok. 404');
  expect(tr.body).toContain('ok. 124 niezależne próbki');
  expect(tr.fix?.text).toBe('Pseudoreplikacja');
});

it('piaskownica w ustawieniach domyślnych daje liczby kroku 2', () => {
  const env = makeEnv(DEFAULT, {});
  const sb = lesson.sandbox as Demo<{ falseAlarms: readonly boolean[] | null }>;
  const run = sb.actions![0].run(sb.init(env), env);
  let r = run.next();
  while (!r.done) r = run.next();
  expect(count(r.value.falseAlarms ?? [])).toBe(count(final(DEFAULT).s.runs.probki));
});

describe('pułapki', () => {
  it('1: test normalności odrzuca, a test średnich trzyma ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo as Demo<{ p: number; alarms: readonly boolean[] | null }>;
    const env = makeEnv(DEFAULT, {});
    const st = demo.init(env);
    expect(st.p).toBeLessThan(0.001);
    const run = demo.actions![0].run(st, env);
    let r = run.next();
    while (!r.done) r = run.next();
    expect(count(r.value.alarms ?? [])).toBeLessThanOrEqual(10);
  });
  it('2: więcej próbek z tych samych sesji = więcej alarmów', () => {
    const demo = lesson.traps[1].demo as Demo<{ alarms: readonly boolean[] }>;
    const at = (m: number): number => count(demo.init(makeEnv(DEFAULT, { probki: m })).alarms);
    expect(at(1)).toBeLessThanOrEqual(12);
    expect(at(100)).toBeGreaterThanOrEqual(65);
    expect(at(100)).toBeGreaterThan(at(10));
  });
});

const sandboxVariants = (): Array<Record<string, string | number>> =>
  ['wzorzec', 'probki', 'szereg', 'rozrzuty', 'ksztalt'].flatMap((v): Array<Record<string, string | number>> => [
    { naruszenie: v },
    { naruszenie: v, sesje: 200, probki: 100 },
    { naruszenie: v, sesje: 10, probki: 1, korelacja: 0 },
  ]);

it('podpisy w kadrze: kroki (3 ziarna, oba położenia przełącznika), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of BOTH) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    }
  }
  for (const p of sandboxVariants()) {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
  }
  const trapParams: Array<Array<Record<string, string | number>>> = [[{}], [{ probki: 1 }, { probki: 100 }], [{ rozrzut: 1, liczebnosc: '0.25' }, { rozrzut: 5, liczebnosc: '4' }, { rozrzut: 3, liczebnosc: '1' }]];
  lesson.traps.forEach((t, i) => {
    for (const p of trapParams[i]) {
      const env = makeEnv(DEFAULT, p);
      const v: SceneSpec = t.demo!.view(t.demo!.init(env), env);
      expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
    }
  });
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
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const texts: string[] = [];
  for (const params of BOTH) {
    const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
    texts.push(resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]));
  }
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('probki')].predict!;
  texts.push(p.prompt, p.explanation, ...p.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
