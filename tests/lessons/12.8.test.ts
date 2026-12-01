import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_DROP, PREDICT_FPS, type State } from '../../src/lessons/12.8/lesson';
import { fpsColumnDemo, lowDemo } from '../../src/lessons/12.8/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_FPS]: 80, [PREDICT_DROP]: 'polowa' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...t.stages] : [t])).find((t) => t.id === id)!;

/** Niezależne liczby minuty Areny: pętle po surowym stanie. */
function arenaRef(ms: readonly number[]): { fps: number; low: number; count: number; median: number } {
  let total = 0, count = 0;
  for (const v of ms) { total += v; if (v > 50) count++; }
  const sorted = [...ms].sort((a, b) => a - b), k = Math.ceil(ms.length / 100);
  let worst = 0;
  for (let i = sorted.length - k; i < sorted.length; i++) worst += sorted[i];
  const pos = (sorted.length - 1) / 2, lo = Math.floor(pos);
  return { fps: ms.length / (total / 1000), low: 1000 / (worst / k), count, median: sorted[lo] + (sorted[Math.ceil(pos)] - sorted[lo]) * (pos - lo) };
}

it('przelot: trzy średnie przeliczone inną drogą (kotwice specyfikacji)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(formulasAt(idx('srednia-odcinkow'), states, env)[0].result.value).toBeCloseTo((100 + 80 + 50) / 3, 9);
  expect(formulasAt(idx('klatki-czas'), states, env)[0].result.value).toBeCloseTo(19800 / 240, 9);
  expect(formulasAt(idx('klatki-czas'), states, env)[1].result.value).toBeCloseTo((120 * 100 + 60 * 80 + 60 * 50) / 240, 9);
  expect(formulasAt(idx('chwilowe'), states, env)[0].result.value).toBeCloseTo((12000 * 100 + 4800 * 80 + 3000 * 50) / 19800, 9);
  expect(formulasAt(idx('czasy-klatek'), states, env)[0].result.value).toBeCloseTo(240000 / 19800, 9);
  const w = formulasAt(idx('warstwy'), states, env).map((f) => f.result.value);
  expect(w[0]).toBeCloseTo(51.25, 9);
  expect(w[1]).toBeCloseTo(50.5, 9);
  expect(w[2]).toBeCloseTo(53.25, 9);
});

it('minuta Areny: liczby kroków przeliczone pętlą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const a = states[idx('ogon') + 1].arena!, ref = arenaRef(a.ms);
    const f6 = formulasAt(idx('ogon'), states, env);
    expect(Math.abs(f6[0].result.value - ref.fps)).toBeLessThan(0.01);   // czas pokazany z dwoma miejscami
    expect(Math.abs(f6[2].result.value - ref.low)).toBeLessThan(0.01);
    expect(formulasAt(idx('przyciecia'), states, env)[0].result.value).toBe(ref.count);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(20);
  }
  const texts = lesson.tasks.flatMap((t) => [t, ...(t.kind === 'studium' ? t.stages : [])]).flatMap((t) => [...t.hints, t.explanation, ...('solution' in t ? t.solution : [])]);
  for (const t of texts) expectArithmetic(richToPlain(t), 'zadania');
});

it('przycięcia: próg 50 ms łapie dokładnie przycięte klatki, mediana prawie stoi (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const a = states[idx('ogon') + 1].arena!;
    let flagged = 0;
    a.ms.forEach((v, i) => { if (v > a.smooth[i]) flagged++; });
    expect(arenaRef(a.ms).count).toBe(flagged);
    expect(Math.abs(arenaRef(a.ms).median - arenaRef(a.smooth).median)).toBeLessThan(0.5);
    expect(arenaRef(a.ms).fps / arenaRef(a.smooth).fps).toBeGreaterThan(0.9);  // „średnia prawie nie drgnęła”
  }
});

it('przebieg domyślny: 25–35 przycięć i co najmniej tyle, ile klatek w najgorszym 1%', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const a = states[idx('ogon') + 1].arena!, c = arenaRef(a.ms).count;
  expect(c).toBeGreaterThanOrEqual(25);
  expect(c).toBeLessThanOrEqual(35);
  expect(c).toBeGreaterThanOrEqual(Math.ceil(a.ms.length / 100));
  const what = richToPlain(resolveText(lesson.steps[idx('przyciecia')].what, states[idx('przyciecia') + 1], makeEnv(DEFAULT, {})));
  expect(what).toContain(`${c} / 1 = ${c} na minutę`);
});

it('nazwane pomyłki w predykcjach są „daleko” (ziarna 1–20)', () => {
  const p2 = lesson.steps[idx('srednia-odcinkow')].predict as PredictTask, p6 = lesson.steps[idx('ogon')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st3 = states[idx('klatki-czas') + 1], st6 = states[idx('ogon') + 1];
    expect(p2.reveal(76.7, st3, env).verdict).toBe('daleko');
    expect(p2.reveal(87.6, st3, env).verdict).toBe('daleko');
    expect(p2.reveal(82.5, st3, env).verdict).toBe('trafione');
    expect(p6.reveal('polowa', st6, env).verdict).toBe('daleko');
    expect(p6.reveal('piec-procent', st6, env).verdict).toBe('trafione');
  }
  const z3 = task('12.8-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), st = z3.demo!.init(env);
    expect(z3.reveal(25, st, env).verdict).toBe('daleko');
    expect(Math.abs((st as { truth: number }).truth - 1000 / 22)).toBeLessThan(2.5);
    expect(z3.reveal(45.5, st, env).verdict).toBe('trafione');   // rachunek z kotwicy trafia przy każdym ziarnie
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const a = task('12.8-z1-a') as NumericTask, b = task('12.8-z1-b') as NumericTask, z2 = task('12.8-z2') as NumericTask;
  expect(a.answer).toBeCloseTo((8000 / 110 + 64 + 16000 / 180) / 3, 9);
  expect(gradeTask(a, '75,2').correct).toBe(true);
  expect(gradeTask(a, '81').correct).toBe(false);
  expect(b.answer).toBeCloseTo(81, 9);
  expect(gradeTask(b, '81,0 FPS').correct).toBe(true);
  expect(gradeTask(b, '82,1').correct).toBe(false);
  expect(gradeTask(b, '75,2').correct).toBe(false);
  expect(b.mistakes![1].value).toBeCloseTo((8000 * 8000 / 110 + 1920 * 64 + 16000 * 16000 / 180) / 25920, 9);
  expect(z2.answer).toBe(50);
  expect(gradeTask(z2, '50').correct).toBe(true);
  expect(gradeTask(z2, '83,3').correct).toBe(false);
  expect(gradeTask(z2, '100').correct).toBe(false);
  expect((lesson.tasks[0] as CaseStudyTask).stages).toHaveLength(3);
});

it('pułapka 1: rozjazd rośnie z długością Areny (10–200 s); pułapka 2: „1% najgorszych” spada pionowo', () => {
  let prev = -Infinity;
  for (let L = 10; L <= 200; L += 10) {
    const env = makeEnv(DEFAULT, { arena: L }), d = fpsColumnDemo.init(env);
    expect(d.m.instant - d.m.overall).toBeGreaterThan(prev);
    prev = d.m.instant - d.m.overall;
  }
  for (const seed of [DEFAULT, 2, 12345]) {
    const g = lowDemo.init(makeEnv(seed, { szansa: 1 })).grid;
    expect(g[1].fps / g[0].fps).toBeGreaterThan(0.98);   // 0,25%: średnia ledwo drgnie
    expect(g[1].low / g[0].low).toBeLessThan(0.7);       // a „1% najgorszych” spada mocno
    expect(g[g.length - 1].fps / g[0].fps).toBeGreaterThan(0.75);
  }
});

it('piaskownica: równe odcinki → średnia odcinków ≈ klatki przez czas; domyślne = kroki', () => {
  const d = lesson.sandbox.init(makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])), t1: 100, t2: 100, t3: 100, drganie: 0.2 })) as { m: { segMean: number; overall: number; instant: number } };
  expect(Math.abs(d.m.segMean - d.m.overall)).toBeLessThan(0.05);
  expect(d.m.instant).toBeGreaterThan(d.m.overall + 1);
  const def = lesson.sandbox.init(makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])))) as { m: { overall: number; instant: number } };
  expect(def.m.overall).toBeCloseTo(82.5, 9);
  expect(def.m.instant).toBeCloseTo(1734000 / 19800, 9);
});

const viewsOf = (demo: Demo<unknown>, seed = DEFAULT) => demoVariants(demo).map((v) => { const env = makeEnv(seed, v.params); return { label: v.label, spec: demo.view(demo.init(env), env) }; });

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const widok of ['przelot', 'klatki', 'warstwy']) {
    for (const v of demoVariants(lesson.sandbox)) {
      const env = makeEnv(DEFAULT, { ...v.params, widok });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${widok} ${v.label}`)).toEqual([]);
    }
  }
  for (const t of lesson.traps) for (const v of viewsOf(t.demo!)) expect(labelProblems(v.spec, AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${v.label}`)).toEqual([]);
  for (const t of lesson.tasks) {
    if ('demo' in t && t.demo) { const env = makeEnv(DEFAULT, {}); expect(labelProblems(t.demo.view(t.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]); }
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
  const all = lesson.tasks.flatMap((t) => [t, ...(t.kind === 'studium' ? t.stages : [])]);
  for (const t of all) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('krok 7: przycięcia na minutę z doliczonym czasem przycięć mają rachunek; z3 nie odsyła do ukrytej sceny', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), k = idx('przyciecia');
  const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env)).replace(/[   ]/g, ' ');
  expect(why).toContain('Taras 0,01 × 60 000 / (10 + 0,01 × 100) = 600 / 11 ≈ 55');
  expect(why).toContain('Arena 0,01 × 60 000 / (20 + 0,01 × 100) = 600 / 21 ≈ 29');
  const z3 = task('12.8-z3') as PredictTask;
  expect(z3.prompt).not.toMatch(/na scenie/i);
  expect(z3.prompt).toContain('50 FPS bez przycięć');
  expect(z3.prompt).toContain('Scenę zobaczysz po odpowiedzi.');
});
