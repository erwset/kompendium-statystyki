import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import lesson, { PREDICT_PATHS, PREDICT_SPLIT, type State } from '../../src/lessons/4.14/lesson';
import { exactMatrix, naivePathRange, toyTree, INPUT, traceOf, STREAM_FY, STREAM_NAIVE } from '../../src/lessons/4.14/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_PATHS]: 720, [PREDICT_SPLIT]: 'nie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const at = (m: readonly number[], e: number, p: number, n = 6): number => m[e * n + p];

describe('rachunek dokładny (wartości ze specyfikacji i z Pythona)', () => {
  it('tasowanie naiwne 6 stref', () => {
    const m = exactMatrix('naive', 6);
    expect(at(m, 1, 0)).toBeCloseTo(0.2059, 4);
    expect(at(m, 5, 0)).toBeCloseTo(0.134, 4);
    expect(at(m, 5, 4)).toBeCloseTo(0.2059, 4);
    for (let p = 0; p < 6; p++) expect(at(m, 0, p)).toBeCloseTo(1 / 6, 12);
    expect(naivePathRange()).toEqual({ min: 32, max: 159 });
  });
  it('drzewa 3 stref, Sattolo, klucz 0–9, losowe porównanie', () => {
    const t = toyTree('naive');
    expect(t.leaves.length).toBe(27);
    expect(Object.fromEntries(t.counts)).toEqual({ '012': 4, '021': 5, '102': 5, '120': 5, '201': 4, '210': 4 });
    expect(toyTree('fy').leaves.length).toBe(6);
    expect(new Set(toyTree('fy').leaves.map((l) => l.join(''))).size).toBe(6);
    expect(toyTree('sattolo').leaves.map((l) => l.join('')).sort()).toEqual(['120', '201']);
    const s = exactMatrix('sattolo', 6);
    for (let e = 0; e < 6; e++) for (let p = 0; p < 6; p++) expect(at(s, e, p)).toBeCloseTo(e === p ? 0 : 0.2, 12);
    const k = exactMatrix('keyk', 6, 10);
    expect(at(k, 0, 0)).toBeCloseTo(0.2208, 4);
    expect(at(k, 5, 0)).toBeCloseTo(0.1208, 4);
    const c = exactMatrix('comparator', 6);
    expect([0, 1, 2, 3, 4, 5].map((e) => at(c, e, 0))).toEqual([0.25, 0.125, 0.125, 0.25, 0.125, 0.125]);
    const c3 = exactMatrix('comparator', 3);
    expect(at(c3, 0, 0, 3)).toBe(0.5);
  });
});

it('przeliczenie inną drogą: macierz z symulacji własną pętlą (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('macierz') + 1], counts = st.naiveSim[st.naiveSim.length - 1];
    const rng = new Rng(seed, 4), own = new Array<number>(36).fill(0);
    for (let t = 0; t < 60_000; t++) {
      const a = [0, 1, 2, 3, 4, 5];
      for (let i = 0; i < 6; i++) { const j = rng.int(0, 5); const x = a[i]; a[i] = a[j]; a[j] = x; }
      a.forEach((e, p) => { own[e * 6 + p]++; });
    }
    expect(counts).toEqual(own);
    expect(formulasAt(idx('macierz'), states, env)[0].result.value).toBeCloseTo(own[6] / 60_000, 12);
    const m = counts.map((c) => c / 60_000), ex = exactMatrix('naive', 6);
    for (let i = 0; i < 36; i++) expect(Math.abs(m[i] - ex[i])).toBeLessThan(0.01); // ok. 6 błędów standardowych
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, obie granice)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const granica of seed <= 3 ? ['i-1', 'i'] : ['i-1']) {
      const { states, env } = runSteps(lesson, seed, { granica }, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(5);
    }
  }
});

it('teksty kroków: liczby z rachunku i opis zamian zgodny ze śladem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/[\u00a0\u202f\u2009]/g, ' ');
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('20,6%');
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('13,4%');
  expect(text('naiwne')).toContain('od 32 do 159');
  expect(text('naiwne')).toContain('46 656 / 720 = 64,8');
  expect(text('macierz')).toContain('0,2059');
  expect(text('macierz')).toContain('0,1340');
  expect(text('bladojeden')).toContain('= 120.');
  expect(text('bladojeden')).toContain('GWH i WHG');
  // przebieg domyślny: w Fisherze–Yatesie dokładnie jedna strefa zostaje na miejscu, ale nie przy pierwszej zamianie
  const fy = traceOf('fy', INPUT, makeEnv(DEFAULT, {}).rng(STREAM_FY)).swaps;
  expect(fy.filter((s) => s.i === s.j).length).toBe(1);
  expect(fy[0].i).not.toBe(fy[0].j);
  expect(text('fy')).toContain('zostaje na miejscu');
  expect(traceOf('naive', INPUT, makeEnv(DEFAULT, {}).rng(STREAM_NAIVE)).swaps.some((s) => s.i === s.j)).toBe(true);
  const withI = runSteps(lesson, DEFAULT, { granica: 'i' }, ANSWERS);
  expect(richToPlain(resolveText(lesson.steps[idx('bladojeden')].what, withI.states[idx('bladojeden') + 1], withI.env))).toContain('zwykły Fisher–Yates');
});

it('predykcje: nazwane pomyłki „daleko”, prawda „trafione” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pPaths = lesson.steps[idx('fy')].predict as PredictTask, pSplit = lesson.steps[idx('naiwne')].predict as PredictTask, z3 = task('4.14-z3') as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(pPaths.reveal(720, states[idx('fy') + 1], env).verdict).toBe('trafione');
  for (const wrong of [36, 46_656]) expect(pPaths.reveal(wrong, states[idx('fy') + 1], env).verdict).toBe('daleko');
  expect(pSplit.reveal('nie', states[idx('naiwne') + 1], env).verdict).toBe('trafione');
  expect(pSplit.reveal('tak', states[idx('naiwne') + 1], env).verdict).toBe('daleko');
  for (let seed = 1; seed <= 20; seed++) {
    const e = makeEnv(seed, {}), s = (z3.demo as Demo<unknown>).init(e);
    expect(z3.reveal(16.7, s, e).verdict).toBe('daleko');
    expect(z3.reveal(14.7, s, e).verdict).toBe('trafione');
    for (const g of [14.0, 15.5]) expect(z3.reveal(g, s, e).verdict).toBe('trafione');
    for (const g of [12.6, 13, 16.3]) expect(z3.reveal(g, s, e).verdict).toBe('blisko');
    expect(z3.reveal(13.4, s, e).verdict).not.toBe('trafione');   // 13,4% to Arena z kroku 4, nie Tunel
  }
  // zadanie 3 pyta o komórkę, której lekcja nie podaje: (Tunel, miejsce 1) = 0,1474 (przeliczone po 46 656 ścieżkach)
  let tunelFirst = 0;
  for (let c = 0; c < 6 ** 6; c++) {
    const a = [0, 1, 2, 3, 4, 5];
    for (let i = 0, x = c; i < 6; i++, x = Math.floor(x / 6)) { const j = x % 6; [a[i], a[j]] = [a[j], a[i]]; }
    if (a[0] === 4) tunelFirst++;
  }
  expect(tunelFirst / 6 ** 6).toBeCloseTo(0.1474, 4);
  expect(z3.samples.correct).toBe(14.7);
  const { states: st0, env: e0 } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const shown = [resolveText(lesson.question, st0[0], e0), ...lesson.steps.map((s, k) => resolveText(s.what, st0[k + 1], e0) + resolveText(s.why, st0[k + 1], e0))].join(' ');
  expect(shown).not.toContain('14,7');
  expect(shown).not.toContain('0,1474');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z2 = task('4.14-z2') as NumericTask;
  expect(z2.answer).toBe(120);
  expect(gradeTask(z2, '120').correct).toBe(true);
  for (const w of ['720', '600', '0']) expect(gradeTask(z2, w).correct).toBe(false);
  expect(gradeTask(task('4.14-z1') as FindErrorTask, ['a', 'b']).correct).toBe(true);
  expect(gradeTask(task('4.14-z1') as FindErrorTask, ['a']).correct).toBe(false);
  expect(gradeTask(task('4.14-z5') as ChoiceTask, ['a', 'b', 'c']).correct).toBe(true);
  expect(gradeTask(task('4.14-z5') as ChoiceTask, ['a', 'b']).correct).toBe(false);
  expect(36 ** 6 % 720).not.toBe(0);
});

const checkLabels = (v: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(v, area.W, area.H, where)).toEqual([]);

it('podpisy w kadrze: kroki (3 ziarna, obie granice), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const granica of ['i-1', 'i']) runSteps(lesson, seed, { granica }, ANSWERS).views.forEach((v, i) => checkLabels(v, AREA.kroki, `${seed}/${granica}/${i}`));
  const sb = lesson.sandbox as Demo<unknown>;
  for (const metoda of ['fy', 'naive', 'sattolo', 'key32', 'keyk', 'comparator']) for (const n of [3, 7]) {
    const env = makeEnv(DEFAULT, { metoda, n, przebiegi: 1000, k: 2 });
    checkLabels(sb.view(sb.init(env), env), AREA.piaskownica, `${metoda}, n=${n}`);
  }
  for (const trap of lesson.traps) {
    const d = trap.demo as Demo<unknown>;
    const variants: Array<Record<string, number | boolean>> = trap.id === 'maly-klucz' ? [{ k: 2 }, { k: 1000, pelny: true }] : [{}, { naiwne: true, trzy: true }];
    for (const v of variants) { const env = makeEnv(DEFAULT, { k: 10, ...v }); checkLabels(d.view(d.init(env), env), AREA.pulapki, `${trap.id} ${JSON.stringify(v)}`); }
  }
  for (const t of lesson.tasks) {
    const d = (t as { demo?: Demo<unknown> }).demo;
    if (d) { const env = makeEnv(DEFAULT, {}); checkLabels(d.view(d.init(env), env), AREA.zadania, t.id); }
  }
});

it('piaskownica: domyślnie te same liczby co krok 4; najcięższe ustawienie < 300 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sb = lesson.sandbox as Demo<{ sim: number[] }>;
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('macierz') + 1], last = st.naiveSim[st.naiveSim.length - 1];
  const env = makeEnv(DEFAULT, { metoda: 'naive', n: 6, przebiegi: 60_000, k: 10 });
  expect(sb.init(env).sim).toEqual(last.map((c) => c / 60_000));
  for (const metoda of ['comparator', 'keyk', 'naive']) {
    const t0 = performance.now();
    sb.init(makeEnv(777, { metoda, n: 7, przebiegi: 100_000, k: 1000 }));
    expect(performance.now() - t0, metoda).toBeLessThan(300);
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
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, ...s.predict.hints, s.predict.explanation] : [])])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(findTerm('tasowanie')).toBeDefined();
  expect(findTerm('algorytm Fishera–Yatesa')).toBeDefined();
});
