import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_FEATURE, PREDICT_WINNER, timeShiftLabel, timeShiftText, type State } from '../../src/lessons/14.16/lesson';
import { BASE, MAX_DELAY, P6_MAX, P6_SE, P6_WINNER, T3_ANSWER, drawWorld, gapAtExport, makeRun, shown } from '../../src/lessons/14.16/model';
import { z5Default, z5Demo } from '../../src/lessons/14.16/tasks';
import { fa } from '../../src/lessons/14.16/scene';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_FEATURE]: 'b', [PREDICT_WINNER]: 0.735 };
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const last = (seed: number): { s: State; env: ReturnType<typeof makeEnv> } => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return { s: states[states.length - 1], env };
};
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

it('rachunki ze stałych zgodne z Pythonem (scipy)', () => {
  expect(P6_MAX).toBe(1.87);          // średnie maksimum z 20 = 1,8675
  expect(P6_SE).toBe(0.018);          // Hanley–McNeil: 0,0183
  expect(P6_WINNER).toBeCloseTo(0.73366, 5);
  expect(T3_ANSWER).toBeCloseTo(0.725, 9);
  const { s } = last(DEFAULT);
  expect(s.bound).toBeGreaterThan(0.70);   // kotwica: AUC prawdziwej szansy ok. 0,71
  expect(s.bound).toBeLessThan(0.725);
});

it('przeliczenie inną drogą: przewaga zwycięzcy i świat (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { s, env } = last(seed);
    const w = drawWorld(env);
    // przewaga = średnie maksimum z 20 (2 miejsca) × błąd standardowy (3 miejsca), wzór Hanleya–McNeila liczony tu od nowa
    const a = s.temporal!.test, n1 = Math.round(1000 * w.share), n0 = 1000 - n1;
    const q1 = a / (2 - a), q2 = (2 * a * a) / (1 + a);
    const se = Math.round(Math.sqrt((a * (1 - a) + (n1 - 1) * (q1 - a * a) + (n0 - 1) * (q2 - a * a)) / (n1 * n0)) * 1000) / 1000;
    expect(s.temporal!.sel.bonus).toBeCloseTo(Math.round(1.87 * se * 1000) / 1000, 9);
    // odchodzący po odcięciu nie grają: w dniu eksportu mają co najmniej tyle dni bez sesji, ile wynosi opóźnienie
    for (let i = 0; i < w.n; i++) if (w.churned[i]) for (const d of [0, 7, MAX_DELAY]) expect(gapAtExport(w, i, d)).toBeGreaterThanOrEqual(d);
    // e-mail: ok. 80% odchodzących i 5% zostających
    let e1 = 0, n1w = 0, e0 = 0;
    for (let i = 0; i < w.n; i++) if (w.churned[i]) { n1w++; e1 += w.email[i]; } else e0 += w.email[i];
    expect(e1 / n1w).toBeGreaterThan(0.72); expect(e1 / n1w).toBeLessThan(0.88);
    expect(e0 / (w.n - n1w)).toBeLessThan(0.09);
  }
});

it('twierdzenia z kroków na 8 ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let rowsHigher = 0;
  for (const seed of SEEDS) {
    const { s } = last(seed);
    const [a, b, c, d] = [shown(s.report!), shown(s.noEmail!), shown(s.grouped!), shown(s.temporal!)];
    expect(a - s.bound, `ziarno ${seed}: raport wyraźnie nad granicą`).toBeGreaterThan(0.1);
    expect(a - b, `ziarno ${seed}: e-mail to największa część`).toBeGreaterThan(Math.max(b - c, Math.abs(d - c), s.temporal!.sel.bonus));
    expect(s.report!.deploy, `ziarno ${seed}: model z e-mailem po wdrożeniu gorszy`).toBeLessThan(s.noEmail!.deploy);
    expect(Math.abs(s.temporal!.test - s.temporal!.deploy), `ziarno ${seed}: uczciwy test ≈ wdrożenie`).toBeLessThan(0.07);
    expect(s.gapLeak!.test - s.gapLeak!.deploy, `ziarno ${seed}: cecha z dniem eksportu przecieka`).toBeGreaterThan(0.15);
    if (c < b) rowsHigher++;
  }
  expect(rowsHigher).toBe(SEEDS.length);
});

it('kotwica: po wierszach kontra po graczach (sąsiedzi, ziarno domyślne)', () => {
  const env = makeEnv(DEFAULT, {});
  const diff = makeRun(env, BASE, 1).test - makeRun(env, { ...BASE, split: 'gracze' }, 1).test;
  expect(diff).toBeGreaterThan(0.02);
  expect(diff).toBeLessThan(0.08);
});

it('pokazane składniki dają pokazany wynik (8 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('typowe pomyłki w predykcjach nigdy nie są „blisko”', () => {
  const p6 = lesson.steps[idx('raz')].predict as PredictTask;
  const { s, env } = last(DEFAULT);
  expect(p6.reveal(0.7, s, env).verdict).toBe('daleko');
  expect(p6.reveal(0.735, s, env).verdict).toBe('trafione');
  const p3 = lesson.steps[idx('ktora')].predict as PredictTask;
  expect(p3.reveal('a', s, env).verdict).toBe('daleko');
});

it('z5: zadanie liczbowe ze sceną — wynik po wierszach to nazwana pomyłka, po graczach trafia', () => {
  const z5 = task('14.16-z5') as NumericTask;
  expect(z5.kind).toBe('liczbowe');
  expect(z5.demo).toBe(z5Demo);
  expect(z5Default.row.test - z5Default.grp.test).toBeGreaterThan(0.025);
  expect(gradeTask(z5, fa(z5Default.grp.test)).correct).toBe(true);
  const g = gradeTask(z5, fa(z5Default.row.test));
  expect(g.correct).toBe(false);
  expect(g.details.join(' ')).toContain('To wynik po wierszach');
  // scena przed odpowiedzią pokazuje wynik po wierszach, nie po graczach
  const env = makeEnv(lesson.defaultSeed!, {});
  const ro = z5Demo.readouts!(z5Demo.init(env), env);
  expect(ro.map((r) => r.text)).toContain(fa(z5Default.row.test));
  expect(ro.map((r) => r.text)).not.toContain(fa(z5Default.grp.test));
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z3 = task('14.16-z3') as NumericTask;
  expect(gradeTask(z3, '0,725').correct).toBe(true);
  expect(gradeTask(z3, '0,73').correct).toBe(true);
  expect(gradeTask(z3, '0,68').correct).toBe(false);
  expect(gradeTask(z3, '0,77').correct).toBe(false);
});

it('pułapki: z e-mailem test wysoko nad granicą, wdrożenie pod nią; podział po wierszach zmienia test bardziej niż wdrożenie (8 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const env = makeEnv(seed, {});
    const withE = makeRun(env, { ...BASE, email: true, split: 'gracze' }, 1), noE = makeRun(env, { ...BASE, split: 'gracze' }, 1);
    const bound = last(DEFAULT).s.bound;
    expect(withE.deploy).toBeLessThan(bound);
    expect(withE.test).toBeGreaterThan(bound + 0.1);
    const row = makeRun(env, BASE, 1);
    expect(Math.abs(row.deploy - noE.deploy)).toBeLessThan(row.test - noE.test);
  }
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  const sbParams: Params[] = [{}, { gap: true, delay: 30, split: 'czas' }, { email: false, model: 'logit', variants: 100, testSize: 200 }];
  for (const params of sbParams) {
    const env = makeEnv(DEFAULT, params);
    const d = sb.init(env);
    expect(labelProblems(sb.view(d, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    const gen = sb.actions![0].run(d, env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    expect(labelProblems(sb.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, `${JSON.stringify(params)} + powtórz`)).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo!;
    for (const on of [true, false]) {
      const params = Object.fromEntries(demo.params.map((p) => [p.id, on]));
      const env = makeEnv(DEFAULT, params);
      let d = demo.init(env);
      if (demo.actions) { const gen = demo.actions[0].run(d, env); let r = gen.next(); while (!r.done) r = gen.next(); d = r.value; }
      expect(labelProblems(demo.view(d, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${on}`)).toEqual([]);
    }
  }
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(z5Demo.view(z5Demo.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z5')).toEqual([]);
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
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('krok 8: składnik „po czasie” nazwany od kierunku, tekst bez znaku ujemnego', () => {
  expect(timeShiftLabel(0.02)).toBe('wzrost przy podziale po czasie');
  expect(timeShiftLabel(-0.016)).toBe('spadek przy podziale po czasie');
  expect(timeShiftText(-0.016)).toBe('Podział po czasie obniżył wynik o 0,016.');
  expect(timeShiftText(0.032)).toBe('Podział po czasie podniósł wynik o 0,032.');
  for (const seed of [1, 2, 12345]) {
    const { s, env } = last(seed);
    const step = lesson.steps[idx('odpowiedz')];
    const what = resolveText(step.what, s, env);
    expect(what).not.toMatch(/o −/);
    const f = step.formulas!(s, env)[0];
    const labels = f.expr.filter((e) => typeof e !== 'string').map((e) => (e as { label: string }).label);
    expect(labels.some((l) => l.includes('przy podziale po czasie'))).toBe(true);
    expect(labels).not.toContain('zmiana po czasie');
  }
});

it('pułapka 3: przed losowaniem brak kreski i podpisu średniej zwycięzcy', () => {
  const trap = lesson.traps.find((t) => t.id === 'wybor-na-tescie')!;
  const env = makeEnv(DEFAULT, {});
  const scene = trap.demo!.view(trap.demo!.init(env), env);
  const text = JSON.stringify(scene);
  expect(text).not.toContain('zwycięzca średnio');
  expect(text).toContain('naprawdę');
});
