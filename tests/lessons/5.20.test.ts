import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { P99_RATIO, PREDICT_LAW, PREDICT_P99, p99Verdict, type State } from '../../src/lessons/5.20/lesson';
import { sandbox } from '../../src/lessons/5.20/sandbox';
import { Z2_TRUTH, z2Verdict } from '../../src/lessons/5.20/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const ANSWERS = { [PREDICT_LAW]: 'x2', [PREDICT_P99]: 70 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const run = (params = {}) => runSteps(lesson, 1, params, ANSWERS);
const plainAt = (id: string, params = {}): string => { const r = run(params); return richToPlain(resolveText(lesson.steps[idx(id)].what, r.states[idx(id) + 1], r.env)); };
const sdPop = (xs: readonly number[]): number => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };

describe('kotwice ze specyfikacji (liczone inną drogą)', () => {
  const p = 0.25 * 0.27 + 0.45 * 0.14 + 0.3 * 0.07;
  it('obecne 5%, prawo pierwiastka, plan', () => {
    expect(p).toBeCloseTo(0.1515, 10);
    const se = Math.sqrt((p * (1 - p)) / 3500);
    expect(se * 100).toBeCloseTo(0.61, 2);
    expect(se * Math.sqrt(0.95) * 100).toBeCloseTo(0.59, 2);
    const t = plainAt('obecnie');
    expect(t).toContain('= 0,61 punktu procentowego');
    expect(t).toContain('±1,18 punktu procentowego');
    // dokładność = dwa błędy standardowe = granica w 19 próbach z 20, nie „typowa” pomyłka
    const r = run({}), why = richToPlain(resolveText(lesson.steps[idx('obecnie')].why, r.states[idx('obecnie') + 1], r.env));
    expect(why).toContain('w 19 próbach z 20');
    expect(why).not.toContain('typowo pomylić');
    const law = plainAt('pierwiastek');
    for (const s of ['500 → ±3,21 punktu procentowego', '2 000 → ±1,60 punktu procentowego', '8 000 → ±0,80 punktu procentowego']) expect(law).toContain(s);
    const n0 = (4 * p * (1 - p)) / 0.005 ** 2;
    expect(Math.round(n0)).toBe(20568);
    expect(plainAt('odwracamy')).toContain('20 568');
    const f = 1 / (1 + 70000 / Math.round(n0));
    const t4 = plainAt('poprawka');
    expect(t4).toContain(`${(f * 100).toFixed(1).replace('.', ',')}%`);
    expect(t4).toContain('15 897 sesji');
    expect(t4).toContain('29,4%');
    expect(2 * Math.sqrt((p * (1 - p)) / 15897) * Math.sqrt(1 - 15897 / 70000) * 100).toBeCloseTo(0.5, 2);
  });
  it('kalkulator: czas ładowania, rzadkie, różnica, efekt schematu', () => {
    const t5 = plainAt('percentyle');
    for (const s of ['733 sesje', '905 sesji', '9 589 sesji', '51 624 sesje', '70,4 raza']) expect(t5).toContain(s);
    expect(P99_RATIO).toBeCloseTo(51624 / 733, 9);
    const t6 = plainAt('rzadkie');
    expect(t6).toContain('3 / 0,003 = 1 000');
    expect(t6).toContain('= 3 181 sesji');
    const t7 = plainAt('jednostki');
    expect(t7).toContain('132 600 / 10 000 = 13,26');
    expect(t7).toContain('= 2,23');
    const t8 = plainAt('odpowiedz');
    expect(t8).toContain('22,7%');
    expect(t8).toContain('ok. 15 900 sesji');
    expect(t8).toContain('= 0,57 punktu procentowego');
    expect(t8).toMatch(/z poprawką na tydzień 29\s712, czyli 29\s712 \/ 70\s000 = 42,4% tygodnia/);
  });
  it('suwaki kroków zmieniają liczby (dokładność 1 punktu procentowego, 0,2 s)', () => {
    expect(plainAt('poprawka', { E: 1 })).toContain('±1,00 punktu procentowego');
    const n = Math.round((4 * 1.354 ** 2) / 0.2 ** 2);
    expect(plainAt('percentyle', { Es: 0.2 })).toContain(`= ${n} sesj`);
  });
});

it('pokazane składniki dają pokazany wynik (kroki, przy domyślnych i skrajnych suwakach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const params of [{}, { E: 0.4, Es: 0.05 }, { E: 2, Es: 0.5 }] as Array<Record<string, number>>) {
    const { states, env } = runSteps(lesson, 1, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${JSON.stringify(params)}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${JSON.stringify(params)}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `${JSON.stringify(params)}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
  for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation, ...('solution' in t ? (t as NumericTask).solution : [])]) expectArithmetic(richToPlain(h), t.id);
});

it('predykcje: nazwane pomyłki zawsze „daleko”, prawda trafiona', () => {
  for (const g of [1, 2, 0.5, 2.5]) expect(p99Verdict(g)).toBe('daleko');
  expect(p99Verdict(Math.round(P99_RATIO))).toBe('trafione');
  const { states, env } = run();
  const p = lesson.steps[idx('pierwiastek')].predict as PredictTask;
  expect(p.reveal('x4', states[idx('pierwiastek') + 1], env).verdict).toBe('daleko');
  expect(p.reveal('x2', states[idx('pierwiastek') + 1], env).verdict).toBe('trafione');
  expect(Z2_TRUTH).toBe(8000);
  expect(z2Verdict(2000)).toBe('daleko');
  expect(z2Verdict(8000)).toBe('trafione');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki rozpoznane', () => {
  const z1 = task('5.20-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(22.71, 2);
  expect(gradeTask(z1, '22,7%').correct).toBe(true);
  expect(gradeTask(z1, '23').correct).toBe(true);
  for (const w of ['29,4', '7,3', '6,8']) expect(gradeTask(z1, w).correct).toBe(false);
  expect(z1.mistakes!.map((m) => Math.round(m.value * 10) / 10)).toEqual([29.4, 7.3, 6.8]);
  const z3 = task('5.20-z3') as NumericTask;
  expect(z3.answer).toBe(733);
  expect(gradeTask(z3, '733').correct).toBe(true);
  for (const w of ['183', '54']) expect(gradeTask(z3, w).correct).toBe(false);
  const z4 = task('5.20-z4') as ChoiceTask;
  expect(z4.options.filter((o) => o.correct).map((o) => o.text)).toEqual(['p99']);
  const z5 = task('5.20-z5') as FindErrorTask;
  expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4']);
  expect(richToPlain(z5.segments[2].why)).toContain('0,41 punktu procentowego');
});

describe('symulacje (pułapki, piaskownica)', () => {
  it('pułapka 1: średnia ±0,1 s, p99 ok. ±0,84 s (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = lesson.traps[0].demo as Demo<{ means: number[]; p99s: number[] }>;
    for (const seed of [lesson.defaultSeed ?? 1, 2, 12345]) {
      const s = d.init(makeEnv(seed, { p99: true }));
      expect(2 * sdPop(s.means)).toBeGreaterThan(0.085);
      expect(2 * sdPop(s.means)).toBeLessThan(0.115);
      expect(2 * sdPop(s.p99s)).toBeGreaterThan(0.84 * 0.85);
      expect(2 * sdPop(s.p99s)).toBeLessThan(0.84 * 1.15);
    }
  });
  it('pułapka 2: losowanie użytkowników ok. 1,5 raza większy rozrzut (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = lesson.traps[1].demo as Demo<{ sessions: number[]; usersEst: number[] }>;
    for (const seed of [lesson.defaultSeed ?? 1, 2, 12345]) {
      const s = d.init(makeEnv(seed, {}));
      const es = 2 * sdPop(s.sessions) * 100, eu = 2 * sdPop(s.usersEst) * 100;
      expect(es).toBeGreaterThan(0.43);
      expect(es).toBeLessThan(0.57);
      expect(eu / es).toBeGreaterThan(1.3);
      expect(eu / es).toBeLessThan(1.7);
    }
  });
  it('piaskownica: symulacja odsetka przy liczebności ze wzoru daje ok. ±0,5 punktu procentowego', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(1, {});
    const g = sandbox.actions![0].run(sandbox.init(env), env);
    let step = g.next();
    while (!step.done) step = g.next();
    const sim = step.value.sim!;
    expect(sim.done).toBe(500);
    expect(2 * sdPop(sim.values) * 100).toBeGreaterThan(0.45);
    expect(2 * sdPop(sim.values) * 100).toBeLessThan(0.55);
    const r = sandbox.readouts!(sandbox.init(env), env);
    expect(r[0].text).toBe('15 897');
  });
});

it('podpisy w kadrze: kroki (suwaki domyślne i skrajne), piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const params of [{}, { E: 0.4, Es: 0.05 }, { E: 2, Es: 0.5 }] as Array<Record<string, number>>) {
    runSteps(lesson, 1, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
  }
  const variants: Array<Record<string, number | string | boolean>> = [{}];
  for (const def of sandbox.params) {
    if (def.kind === 'choice') for (const o of def.options ?? []) variants.push({ [def.id]: o.value });
    if (def.kind === 'slider') for (const v of def.values ? [def.values[0], def.values[def.values.length - 1]] : [def.min!, def.max!]) variants.push({ [def.id]: v });
    if (def.kind === 'toggle') variants.push({ [def.id]: false });
  }
  for (const p of variants) {
    const env = makeEnv(1, { metryka: 'odsetek', ...p });
    expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
  }
  lesson.traps.forEach((t) => {
    for (const on of [false, true]) {
      const env = makeEnv(1, { [t.demo!.params[0].id]: on });
      expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${on}`)).toEqual([]);
    }
  });
  const z2 = task('5.20-z2') as PredictTask;
  const env = makeEnv(1, {});
  expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = run();
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, 1)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = run();
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: nawiasy we wzorach, pełna nazwa jednostki, pomyłka bez czwórki, odczyty piaskownicy', () => {
  const { states, env } = run();
  lesson.steps.forEach((step, k) => {
    for (const f of formulasAt(k, states, env)) {
      const txt = formulaText(f);
      if (txt.includes('1 − odsetek') || /× 0,9\d+ \//.test(txt)) expect(txt, step.id).toMatch(/\( 0,9\d+ \)/);   // (1 − odsetek) w nawiasie
      expect(f.result.label + f.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' '), step.id).not.toMatch(/\bpkt\b/);
    }
    for (const which of ['what', 'why'] as const) expect(richToPlain(resolveText(step[which], states[k + 1], env)), step.id).not.toMatch(/\bpkt\b/);
  });
  const z1 = task('5.20-z1') as NumericTask;
  const d735 = JSON.stringify(gradeTask(z1, '7,35').details), d684 = JSON.stringify(gradeTask(z1, '6,84').details);
  expect(d735).toContain('bez czwórki'); expect(d684).toContain('zabrakło czwórki');
  const t7 = richToPlain(resolveText(lesson.steps[idx('jednostki')].what, states[idx('jednostki') + 1], env)).replace(/[  ]/g, ' ');
  expect(t7).toContain('14 000 użytkowników na 70 000 sesji');
  const read = (params: Record<string, string | number | boolean>) => { const e = makeEnv(1, params); return sandbox.readouts!(sandbox.init(e), e); };
  const rare = read({ metryka: 'rzadkie' }).find((r) => r.label.includes('choć jednego'))!;
  expect(rare.text).toBe('ponad 99,9%');
  const diff = read({ metryka: 'roznica' }).find((r) => r.label.includes('najmniejsza wykrywalna'))!;
  expect(diff.text).toBe('0,37 ms');
  const intro = (sandbox.intro ?? '').replace(/[  ]/g, ' '); expect(intro).toContain('1 584'); expect(intro).toContain('40 000');
});
