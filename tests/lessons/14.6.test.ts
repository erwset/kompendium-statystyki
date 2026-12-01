import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_PO, type State } from '../../src/lessons/14.6/lesson';
import { stepData } from '../../src/lessons/14.6/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_PO]: 'wiecej-mniej' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('14.6-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;
const nb = (t: string): string => t.replace(/(\d) (\d{3})/g, '$1 $2');
const textAt = (id: string, seed: number, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

it('dane kroków: liczby ze specyfikacji wychodzą dokładnie (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const d = stepData(makeEnv(seed, {}));
    let sa = 0; for (const v of d.a.payers) sa += v;
    let sb = 0; for (const v of d.b.payers) sb += v;
    let sw = 0; for (const v of d.aWhale.payers) sw += v;
    expect(d.a.payers.length).toBe(400);
    expect(d.b.payers.length).toBe(500);
    expect(sa).toBeCloseTo(12000, 6);
    expect(sb).toBeCloseTo(12000, 6);
    expect(sw).toBeCloseTo(13970, 6);
    expect(Math.min(...d.a.payers)).toBeGreaterThan(0);
  }
});

it('przeliczenie inną drogą: testy części i bootstrap (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const d = stepData(makeEnv(seed, {}));
    // test dwóch odsetków ze wspólnym odsetkiem: z = 0,01 / √(0,045 × 0,955 × 2 / 10 000) ≈ 3,411
    expect(d.two.part1.z).toBeCloseTo(0.01 / Math.sqrt(0.045 * 0.955 * 2e-4), 6);
    // Welch na logarytmach liczony pętlą
    const logs = (xs: Float64Array): number[] => Array.from(xs, (v) => Math.log(v));
    const la = logs(d.a.payers), lb = logs(d.b.payers);
    const m = (xs: number[]): number => xs.reduce((s, v) => s + v, 0) / xs.length;
    const v = (xs: number[]): number => xs.reduce((s, x) => s + (x - m(xs)) ** 2, 0) / (xs.length - 1);
    const t = (m(lb) - m(la)) / Math.sqrt(v(la) / la.length + v(lb) / lb.length);
    expect(d.two.part2.t).toBeCloseTo(t, 9);
    // bootstrap: przedział zawiera 0 i ma połowę szerokości w granicach rachunku przybliżonego (0,16 × 2 ± 30%)
    expect(d.boot.lower).toBeLessThan(0);
    expect(d.boot.upper).toBeGreaterThan(0);
    expect((d.boot.upper - d.boot.lower) / 2).toBeGreaterThan(0.22);
    expect((d.boot.upper - d.boot.lower) / 2).toBeLessThan(0.45);
  }
});

it('przebieg domyślny: kotwice specyfikacji przy ziarnie domyślnym', () => {
  const d = stepData(makeEnv(DEFAULT, {}));
  expect(d.two.part1.pValue).toBeCloseTo(0.00065, 4);
  expect(d.two.part2.pValue).toBeGreaterThan(0.003);
  expect(d.two.part2.pValue).toBeLessThan(0.01);
  expect(d.boot.lower).toBeGreaterThan(-0.36);
  expect(d.boot.lower).toBeLessThan(-0.26);
  expect(d.boot.upper).toBeGreaterThan(0.26);
  expect(d.boot.upper).toBeLessThan(0.36);
  const aa = (task('14.6-z4') as PredictTask).demo!;
  const c = aa.init(makeEnv(DEFAULT, {})).count;
  expect(c).toBeGreaterThanOrEqual(1);
  expect(c).toBeLessThanOrEqual(4);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, suwak ucięcia na skrajach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const cap of seed <= 3 ? [90, 99, 100] : [99]) {
      const { states, env } = runSteps(lesson, seed, { cap }, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(10);
    }
  }
});

it('teksty kroków: liczby ze specyfikacji i warianty', () => {
  expect(textAt('metryka', DEFAULT)).toContain(nb('12 000 / 10 000 = 1,20 zł'));
  expect(textAt('rozbicie', DEFAULT)).toContain('0,040 × 30,0 = 1,20 zł');
  expect(textAt('po', DEFAULT)).toContain('0,050 × 24,0 = 1,20 zł');
  expect(textAt('po', DEFAULT)).toContain('1,25 × 0,80 = 1,00');
  expect(textAt('testy', DEFAULT)).toContain('= 3,41');
  expect(textAt('testy', DEFAULT)).toContain('t = 2,77.');
  expect(textAt('srednia', DEFAULT)).toContain('2 × 0,16 = 0,32 zł');
  expect(textAt('wieloryb', DEFAULT)).toContain(nb('13 970 / 10 000 = 1,40 zł'));
  expect(textAt('wieloryb', DEFAULT)).toContain(nb('13 970 / 400 = 34,9 zł'));
  expect(textAt('ucinanie', DEFAULT, { cap: 100 })).toContain('nic się nie zmienia');
  expect(textAt('ucinanie', DEFAULT, { cap: 99 })).toContain('Wieloryb dokłada już tylko');
  // ziarno 8: test kwot nie rozstrzyga — wariant odpowiedzi
  expect(stepData(makeEnv(8, {})).two.part2.pValue).toBeGreaterThan(0.05);
  expect(textAt('odpowiedz', 8)).toContain('test kwot tego nie rozstrzyga');
  expect(textAt('odpowiedz', DEFAULT)).toContain('ale średnia na płacącego spadła');
  expect(textAt('odpowiedz', DEFAULT)).toContain('nowi, drobni kupujący');
});

it('mediana płacących stoi, a ucinanie zmniejsza błąd różnicy (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const d = stepData(makeEnv(seed, {}));
    const med = (xs: Float64Array): number => { const s = Array.from(xs).sort((a, b) => a - b); return (s[199] + s[200]) / 2; };
    expect(med(d.aWhale.payers)).toBeCloseTo(med(d.a.payers), 9);
    const { states, env } = runSteps(lesson, seed, { cap: 99 }, ANSWERS);
    expect(richToPlain(resolveText(lesson.steps[idx('ucinanie')].what, states[idx('ucinanie') + 1], env))).toMatch(/Błąd różnicy spada z (\d+,\d+) do (\d+,\d+) zł/);
    const m = /spada z (\d+,\d+) do (\d+,\d+)/.exec(richToPlain(resolveText(lesson.steps[idx('ucinanie')].what, states[idx('ucinanie') + 1], env)))!;
    expect(Number(m[2].replace(',', '.'))).toBeLessThan(Number(m[1].replace(',', '.')));
  }
});

it('predykcja kroku 3: „nic” zawsze daleko', () => {
  const p = lesson.steps[idx('po')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p.reveal('nic', states[idx('po') + 1], env).verdict).toBe('daleko');
  expect(p.reveal('wiecej-mniej', states[idx('po') + 1], env).verdict).toBe('trafione');
});

it('zadanie 4: „zawsze 5” daleko przy każdym ziarnie, 1–4 trafione', () => {
  const z4 = task('14.6-z4') as PredictTask;
  for (const seed of [DEFAULT, 2, 7, 12345]) {
    const env = makeEnv(seed, {}), st = z4.demo!.init(env);
    expect(z4.reveal(5, st, env).verdict).toBe('daleko');
    expect(z4.reveal(3, st, env).verdict).toBe('trafione');
    expect(z4.reveal(20, st, env).verdict).toBe('daleko');
    for (const g of [6, 7]) expect(z4.reveal(g, st, env).verdict).toBe('daleko');
    expect(z4.reveal(0, st, env).verdict).toBe('blisko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const a = stage('14.6-z1-a') as NumericTask, b = stage('14.6-z1-b') as NumericTask, z2 = task('14.6-z2') as NumericTask;
  expect(a.answer).toBeCloseTo(0.98, 12);
  expect(gradeTask(a, '0,98 zł').correct).toBe(true);
  expect(gradeTask(a, '35').correct).toBe(false);
  expect(b.answer).toBeCloseTo(35, 12);
  expect(gradeTask(b, '35').correct).toBe(true);
  expect(gradeTask(b, '30').correct).toBe(false);
  expect(z2.answer).toBeCloseTo(1.497, 12);
  expect(gradeTask(z2, '1,50').correct).toBe(true);
  expect(gradeTask(z2, '1,497 zł').correct).toBe(true);
  expect(gradeTask(z2, '1,2').correct).toBe(false);
  expect(gradeTask(z2, '37,4').correct).toBe(false);
  const c = stage('14.6-z1-c') as ChoiceTask;
  expect(c.options.find((o) => o.correct)!.text).toContain('2,8% zamiast 3,0%');
  expect(c.hints[2]).toContain('0,933 × 1,167 = 1,089');
  expect(c.options.find((o) => o.id === 'nic')!.text).toContain('8 groszy');
});

it('pułapki: pole stoi przy znoszeniu, wieloryb w „przed” podnosi p, tani pakiet obniża średnią na płacącego', () => {
  const [t1, t2, t3] = lesson.traps.map((t) => t.demo!);
  for (const shareB of [0.02, 0.05, 0.08]) {
    const s = t1.init(makeEnv(DEFAULT, { shareB, match: true }));
    expect(s.shareB * s.meanB).toBeCloseTo(1.2, 12);
  }
  for (let seed = 1; seed <= 12; seed++) {
    const p0 = t2.init(makeEnv(seed, { whale: 'brak' })).p, pa = t2.init(makeEnv(seed, { whale: 'przed' })).p;
    expect(pa).toBeGreaterThan(5 * p0);
    expect(pa).toBeGreaterThan(0.3);
  }
  expect(t2.init(makeEnv(DEFAULT, { whale: 'brak' })).p).toBeLessThan(0.05);
  expect(t2.init(makeEnv(DEFAULT, { whale: 'przed' })).p).toBeGreaterThan(0.05);
  const on = t3.init(makeEnv(DEFAULT, { cheap: true }));
  const avg = (xs: Float64Array): number => xs.reduce((s, v) => s + v, 0) / xs.length;
  expect(avg(on.b.payers)).toBeCloseTo(25, 9);
  expect(avg(on.old.payers)).toBeCloseTo(30, 9);
});

it('piaskownica: skraje bez NaN w odczytach i w czasie', () => {
  const sb = lesson.sandbox;
  for (const params of [
    { payA: 0.01, payB: 0.01, meanA: 5, meanB: 5, sigma: 2, n: 1000, cap: 90, whale: 'przed', test: 'srednia' },
    { payA: 0.2, payB: 0.2, meanA: 100, meanB: 100, sigma: 0.5, n: 100_000, cap: 100, whale: 'po', test: 'ucinana' },
  ]) {
    const env = makeEnv(DEFAULT, params);
    const t0 = performance.now();
    const st = sb.init(env);
    expect(performance.now() - t0).toBeLessThan(600);
    for (const r of sb.readouts!(st, env)) expect(r.text, r.label).not.toMatch(/NaN|undefined/);
  }
});

it('akcja A/A: 100 eksperymentów, liczniki w granicach', () => {
  const sb = lesson.sandbox, env = makeEnv(DEFAULT, { payA: 0.04, payB: 0.05, meanA: 30, meanB: 24, sigma: 1.2, n: 2000, cap: 99, whale: 'brak', test: 'dwuczesciowy' });
  const gen = sb.actions![0].run(sb.init(env), env);
  let res = gen.next();
  while (!res.done) res = gen.next();
  const aa = res.value.aa!;
  expect(aa.done).toBe(100);
  for (const k of [aa.mean, aa.capped, aa.two]) expect(k).toBeLessThan(20);
});

it('podpisy w kadrze: kroki (3 ziarna, skraje suwaka), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const cap of [90, 100]) runSteps(lesson, seed, { cap }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${cap}/${i}`)).toEqual([]));
  for (const params of [{}, { payA: 0.01, payB: 0.2, meanA: 5, meanB: 100, sigma: 2, n: 1000, whale: 'po' }, { n: 100_000, payA: 0.2, payB: 0.01 }]) {
    const env = makeEnv(DEFAULT, { payA: 0.04, payB: 0.05, meanA: 30, meanB: 24, sigma: 1.2, n: 10_000, cap: 99, whale: 'brak', test: 'dwuczesciowy', ...params });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  const trapParams = [[{ shareB: 0.02, match: true }, { shareB: 0.08, match: false }, { shareB: 0.08, match: true }], [{ whale: 'brak' }, { whale: 'przed' }, { whale: 'po' }], [{ cheap: false }, { cheap: true }]];
  lesson.traps.forEach((t, i) => trapParams[i].forEach((p) => {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
  }));
  const z4 = (task('14.6-z4') as PredictTask).demo!, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z4.view(z4.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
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
  const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(all)) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  texts.push(lesson.sandbox.intro ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
