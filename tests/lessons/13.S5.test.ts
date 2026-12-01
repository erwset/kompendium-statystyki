import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, FindErrorTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import { generateTrajectory, sampleEveryInterval, trackPathLength } from '../../src/world';
import lesson, { PREDICT_LOSS, PREDICT_PLACEBO, lossVerdict, type State } from '../../src/lessons/13.S5/lesson';
import { sandbox, cfgOf, comparison } from '../../src/lessons/13.S5/sandbox';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, SEEDS = [DEFAULT, 2, 12345];
const ANSWERS = { [PREDICT_PLACEBO]: 'sesje', [PREDICT_LOSS]: 15 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('13.S5-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;
const r1 = (x: number): number => Math.round(x * 10) / 10;

describe('przebieg domyślny (ziarno 1000 = ziarna sesji 1001–1200 i 5001–5200 ze specyfikacji)', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const d = states[1].d;
  it('tablica miar zgodna ze specyfikacją', () => {
    expect(d.b.L.map(r1)).toEqual([597.8, 567.8, 506.8, 403.3]);
    expect(d.b.S.map(r1)).toEqual([136.7, 125.6, 109, 92.2]);
    expect(r1(d.a.L[2])).toBe(532.6);
    expect(r1(d.a.L[0])).toBe(635.7);
    expect(r1(d.a.S[2])).toBe(88.2);
    expect(r1(d.b.V[0])).toBe(14.5);
    expect(r1(d.b.V[2])).toBe(14.5);
  });
  it('wnioski studium: panel −10,9%, wspólny krok +5,1%, 9,6 błędu, mnożnik 0,848 / 0,838', () => {
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], makeEnv(DEFAULT, {})));
    expect(text('panel')).toContain('= 0,891, czyli −10,9%');
    expect(text('zjada')).toContain('= 0,848, czyli −15,2%');
    expect(text('wspolny')).toContain('= 1,051, czyli +5,1%');
    expect(text('wspolny')).toContain('= 9,6 błędu');
    expect(text('mnoznik')).toContain('= 628,1 m zamiast 635,7 m');
    expect(text('mnoznik')).toContain('średnio 0,838');
    expect(text('karuzela')).toContain('0,9 − 2 × 0,5 = −0,1 obrotu');
    expect(text('karuzela')).toContain('Wielokrotności 0,5 to 0,5; 1,0; 1,5…; najbliżej 0,9 leży 2 × 0,5 = 1,0.');
  });
  it('poprawki recenzji: dane w treści zadania 3, nawiasy i podstawienia we wzorach, znak zmian, ściąga', () => {
    const z3 = task('13.S5-z3') as PredictTask, squash = (t: string): string => t.replace(/\s+/g, ' ');
    expect(squash(z3.prompt)).toMatch(/co 0,5 s średnia droga to 597,8 m, co 2 s — 506,8 m \(−15,2%\), co 4 s — 403,3 m \(−32,5%\)/);
    expect(z3.prompt + z3.hints[0]).not.toMatch(/na scenie|tablica|Spójrz/i);
    const env = makeEnv(DEFAULT, {}), fs = (id: string): string[] => formulasAt(idx(id), states, env).map(formulaText);
    expect(fs('karuzela')[1]).toBe('1 / (2 × 0,9 ) = 0,56');
    expect(fs('wspolny').join(' | ')).toMatch(/26,8 × √\(2 \/ 200 \) = 2,68 m/);
    const pozorna = lesson.sheet.words.find((w) => w.name === 'pozorna częstotliwość')!;
    expect(pozorna.formula).toBe('prawdziwa − (najbliższa liczba całkowita do: prawdziwa / częstość zapisu) × częstość zapisu');
    expect(pozorna.note).toContain('0,9 / 0,5 = 1,8 → najbliżej 2; 0,9 − 2 × 0,5 = −0,1 obr/s');
    const t1 = lesson.traps[0].demo!;
    expect(t1.readouts!(t1.init(env), env).map((r) => r.text).join(' ')).toMatch(/[+−]\d+,\d%/);
  });
});

it('przeliczenie inną drogą: droga przy 2 s prosto z generatora (bez model.ts)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  let sb = 0, sa = 0;
  for (let s = 1; s <= 200; s++) {
    sb += trackPathLength(sampleEveryInterval(generateTrajectory({ pauseChance: 0.35, dt: 1 }, new Rng(1000 + s, 7)), { interval: 2 }));
    sa += trackPathLength(sampleEveryInterval(generateTrajectory({ pauseChance: 0.25, dt: 1 }, new Rng(5000 + s, 7)), { interval: 2 }));
  }
  const b2 = r1(sb / 200), a2 = r1(sa / 200);
  expect(formulasAt(idx('wspolny'), states, env)[0].result.value).toBeCloseTo(Math.round((a2 / b2) * 1000) / 1000, 12);
});

it('pokazane składniki dają pokazany wynik (3 ziarna, krok 1/2/4 s)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) for (const krok of [1, 2, 4]) {
    const { states, env } = runSteps(lesson, seed, { krok }, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(20);
  }
});

it('zdania zależne od losowania prawdziwe na 3 ziarnach', () => {
  for (const seed of SEEDS) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[1].d;
    const loss = 1 - r1(d.b.L[2]) / r1(d.b.L[0]), panel = 1 - r1(d.a.L[2]) / r1(d.b.L[0]);
    expect(loss).toBeGreaterThan(panel);                        // zapis zjada więcej niż spadek z panelu
    expect(r1(d.a.L[2]) / r1(d.b.L[2])).toBeGreaterThan(1);     // przy wspólnym kroku droga rośnie
    expect(Math.abs(d.b.V[0] - d.b.V[2]) / d.b.V[0]).toBeLessThan(0.01); // wizyty prawie nie giną
  }
});

it('predykcje: „droga to droga” (0–5%) zawsze daleko, prawda trafiona; wybór drogi daleko', () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const p = lesson.steps[idx('zjada')].predict as PredictTask, st = states[idx('zjada') + 1];
    const truth = 100 * (1 - st.d.b.L[2] / st.d.b.L[0]);
    for (const g of [0, 2, 5]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
    expect(p.reveal(Math.round(truth), st, env).verdict).toBe('trafione');
  }
  expect(lossVerdict(4.5, 15)).toBe('daleko');
  const pp = lesson.steps[idx('panel')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(pp.reveal('droga', states[2], env).verdict).toBe('daleko');
  expect(pp.reveal('sesje', states[2], env).verdict).toBe('trafione');
});

it('klucze odpowiedzi zadań, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const e1 = stage('13.S5-z1-e1') as NumericTask, e2 = stage('13.S5-z1-e2') as NumericTask, e3 = stage('13.S5-z1-e3') as NumericTask;
  expect(e1.answer).toBeCloseTo(-8.1967, 3);
  expect(gradeTask(e1, '−8,2').correct).toBe(true);
  expect(gradeTask(e1, '8,2').correct).toBe(false);
  expect(e2.answer).toBeCloseTo(-1.0601, 3);
  expect(gradeTask(e2, '-1,1').correct).toBe(true);
  expect(gradeTask(e2, '-7,2').correct).toBe(false);
  expect(e3.answer).toBeCloseTo(-1.7918, 3);
  expect(gradeTask(e3, '-1,79').correct).toBe(true);
  expect(gradeTask(e3, '1,79').correct).toBe(false);
  const z2 = task('13.S5-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.3, 9);
  expect(gradeTask(z2, '0,3').correct).toBe(true);
  expect(gradeTask(z2, '-0,3').correct).toBe(false);
  expect(gradeTask(z2, '1,3').correct).toBe(false);
  const z3 = task('13.S5-z3') as PredictTask, env = makeEnv(DEFAULT, {}), st = z3.demo!.init(env);
  expect(z3.reveal(5, st, env).truthText).toBe('5,0%');
  expect(z3.reveal(7.5, st, env).verdict).toBe('daleko');
  expect(z3.reveal(5.5, st, env).verdict).toBe('trafione');
  const z5 = task('13.S5-z5') as FindErrorTask;
  expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3', 's4']);
});

it('piaskownica: wspólny krok odwraca znak przy domyślnych; przeliczenie wszystkich sesji', () => {
  const env = makeEnv(DEFAULT, { sesje: 100 });
  const panel = sandbox.init(env);
  const cmpP = comparison(panel);
  expect(cmpP.a.L).toBeLessThan(cmpP.b.L);
  const common = sandbox.init(makeEnv(DEFAULT, { sesje: 100, porownanie: 'wspolny' }));
  const cmpC = comparison(common);
  expect(cmpC.a.L).toBeGreaterThan(cmpC.b.L);
  const run = sandbox.actions![0].run(panel, env);
  let step = run.next();
  while (!step.done) step = run.next();
  expect(step.value.rowsB.length).toBe(100);
  expect(cfgOf(makeEnv(DEFAULT, { przed: 4, po: 0.25 })).steps).toEqual([0.25, 4]);
});

it('podpisy w kadrze: kroki (3 ziarna, każdy krok zapisu), piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) for (const krok of [1, 2, 4]) runSteps(lesson, seed, { krok }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${krok}/${i}`)).toEqual([]));
  for (const params of <Params[]>[{}, { widok: 'karuzela' }, { widok: 'karuzela', karuzela: 2, przed: 4, po: 0.25 }, { porownanie: 'prawda' }, { przed: 0.25, po: 4, prog: 0.5 }]) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  for (const t of lesson.traps) for (const params of <Params[]>[{}, { wspolny: true, interp: true, pauza: 0.15 }, { pauza: 0.45 }]) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(params)}`)).toEqual([]);
  }
  const z3 = task('13.S5-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(all)) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  let n = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
  expect(n).toBeGreaterThan(8);
});
