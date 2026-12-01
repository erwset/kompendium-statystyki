import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_THREADS, type State } from '../../src/lessons/8.C0/lesson';
import { pairStats, postWithRho, quickP, RHO_STEPS, RHO_TRAP } from '../../src/lessons/8.C0/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_THREADS]: 'prawie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stepText = (id: string, params = {}): string => {
  const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};

// wartości wzorcowe ze scipy (ttest_ind equal_var=False, ttest_rel, np.cov, np.corrcoef)
const PRE = [16.2, 17.0, 17.8, 18.5, 19.4, 20.1, 20.6, 21.3, 22.4, 23.5, 24.6, 25.8];
const POST = [15.6, 15.6, 18.0, 17.4, 18.5, 18.3, 20.3, 20.6, 22.8, 22.0, 23.7, 24.8];
const REF = { tG: -0.6425754631219995, pG: 0.5271406150622147, dfG: 21.998445332124803, tP: -4.22170401735207, pP: 0.0014322661926440493, sdD: 0.6564366617649344, cov: 9.084545454545458, r: 0.9768673636309895 };

describe('8.C0', () => {
  it('liczby lekcji = scipy (dane stałe)', () => {
    const s = pairStats(PRE, POST);
    expect(s.tGroups).toBeCloseTo(REF.tG, 9);
    expect(s.pGroups).toBeCloseTo(REF.pG, 9);
    expect(s.dfGroups).toBeCloseTo(REF.dfG, 6);
    expect(s.tPairs).toBeCloseTo(REF.tP, 9);
    expect(s.pPairs).toBeCloseTo(REF.pP, 9);
    expect(s.sdDiff).toBeCloseTo(REF.sdD, 9);
    expect(s.cov).toBeCloseTo(REF.cov, 9);
    expect(s.r).toBeCloseTo(REF.r, 9);
    expect(s.down).toBe(10);
    expect(Array.from(postWithRho(0.977))).toEqual(POST);
  });

  it('suwak korelacji: średnie i odchylenia grup stałe, korelacja dokładna, odchylenie różnic jak w Pythonie', () => {
    const want: Record<string, number> = { '0': 4.3128, '0.3': 3.6084, '0.5': 3.0496, '0.9': 1.364 };
    for (const rho of [0, 0.3, 0.5, 0.9]) {
      const post = postWithRho(rho), s = pairStats(PRE, post);
      expect(s.meanPost).toBeCloseTo(19.8, 9);
      expect(s.sdPost).toBeCloseTo(pairStats(PRE, POST).sdPost, 9);
      expect(s.r).toBeCloseTo(rho, 9);
      expect(s.sdDiff).toBeCloseTo(want[String(rho)], 3);
    }
    expect(pairStats(PRE, postWithRho(0.3)).pPairs).toBeCloseTo(0.4586, 3);
  });

  it('szybkie p (akcja „światy”) = pełne testy', () => {
    const q = quickP(PRE, POST);
    expect(q.groups).toBeCloseTo(REF.pG, 9);
    expect(q.pairs).toBeCloseTo(REF.pP, 9);
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–5, każda pozycja suwaka)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const rho of RHO_STEPS) for (let seed = 1; seed <= 5; seed++) {
      const { states, env } = runSteps(lesson, seed, { rho }, ANSWERS);
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ρ ${rho}, ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ρ ${rho}, ziarno ${seed}, ${step.id}, co robimy`);
      });
    }
    for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), t.id);
    for (const t of lesson.traps) found += expectArithmetic(richToPlain(t.body), t.id);
    expect(found).toBeGreaterThan(50);
  });

  it('kluczowe liczby w tekstach', () => {
    expect(stepText('dane')).toContain('= 19,8 − 20,6 = −0,8 ms');
    expect(stepText('grupy')).toContain('= 1,2450 ms');
    expect(stepText('grupy')).toContain('−0,8 / 1,2450 = −0,64');
    expect(stepText('grupy')).toContain('= 0,53.');
    expect(stepText('nitki')).toContain('10 z 12 nitek');
    expect(stepText('roznica')).toContain('15,6 − 16,2 = −0,6 ms');
    expect(stepText('test')).toContain('−0,8 / 0,1895 = −4,22, 11 stopni swobody (degrees of freedom), p = 0,0014.');
    expect(lesson.steps[idx('test')].why).toContain('6,6 raza mniejszy');
    expect(stepText('dlaczego')).toContain('9,2218 + 9,3782 − 2 × 9,0845 = 0,431.');
    expect(stepText('dlaczego', { rho: 0.5 })).toContain('odchylenie różnic 3,0496 ms');
    expect(stepText('kiedy')).toContain('= 4,3128 ms');
    expect(stepText('kiedy')).toContain('9% / 9%');
    expect(richToPlain(resolveText(lesson.question, lesson.setup(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})))).not.toMatch(/10 z 12/);
  });

  it('nakładka mieści się w rogu i nic pod nią nie wchodzi (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {}))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, scena zadania', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const rho of RHO_STEPS) runSteps(lesson, seed, { rho }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${rho}/${i}`)).toEqual([]));
    }
    for (const n of [5, 60]) for (const rozrzut of [0.5, 5]) for (const korelacja of [0, 0.99]) for (const zmiana of [-2, 1]) {
      const env = makeEnv(DEFAULT, { n, rozrzut, korelacja, zmiana, nitki: true });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${n}/${rozrzut}/${korelacja}/${zmiana}`)).toEqual([]);
    }
    const trapParams: Array<Record<string, number | boolean>> = [{ losowo: false }, { losowo: true }, { sterownik: false }, { sterownik: true }, ...RHO_TRAP.map((korelacja) => ({ korelacja }))];
    for (const trap of lesson.traps) for (const p of trapParams) for (const seed of [DEFAULT, 2]) {
      const d = trap.demo!, env = makeEnv(seed, { ...Object.fromEntries(d.params.map((q) => [q.id, q.default])), ...p });
      expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}`)).toEqual([]);
    }
    const z1 = task('8.C0-z1') as PredictTask, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z1.demo!.view(z1.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z1')).toEqual([]);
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

  it('predykcje: nazwana pomyłka zawsze „daleko”', () => {
    const p = lesson.steps[idx('nitki')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(p.reveal('polowa', states[idx('nitki') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('prawie', states[idx('nitki') + 1], env).verdict).toBe('trafione');
    const z1 = task('8.C0-z1') as PredictTask;
    expect(z1.reveal(3.05, null, env).verdict).toBe('trafione');
    expect(z1.reveal(1.31, null, env).verdict).toBe('daleko');
    expect(z1.reveal(4.31, null, env).verdict).toBe('daleko');
  });

  it('klucze odpowiedzi: zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z2 = task('8.C0-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(Math.sqrt(0.6), 12);
    expect(gradeTask(z2, '0,77').correct).toBe(true);
    expect(gradeTask(z2, '0,775 ms').correct).toBe(true);
    for (const wrong of ['3', '4,17', '0,6']) expect(gradeTask(z2, wrong).correct).toBe(false);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('poprawki recenzji: ujemna kowariancja w nawiasie, nazwa symulacji, nawias przy (liczba graczy − 1)', () => {
    let negatives = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const env = makeEnv(seed, { n: 12, zmiana: -0.8, rozrzut: 3, korelacja: 0, nitki: true });
      const f = lesson.sandbox.formulas!(lesson.sandbox.init(env), env)[0];
      const cov = f.expr[4] as { value: number; text: string };
      if (cov.value < 0) { negatives++; expect(cov.text).toMatch(/^\(−\d+,\d{4}\)$/); } else expect(cov.text).toMatch(/^\d+,\d{4}$/);
      const num = (x: string | { text: string }): number => Number((typeof x === 'string' ? x : x.text).replace(/[()]/g, '').replace('−', '-').replace(',', '.'));
      const [a, , b] = f.expr;
      expect(Math.abs(num(a as { text: string }) + num(b as { text: string }) - 2 * num(cov) - num(f.result.text)), `ziarno ${seed}`).toBeLessThan(0.0011);
    }
    expect(negatives).toBeGreaterThan(0);
    expect(stepText('kiedy')).toContain('Wynik dużej symulacji (');
    expect(stepText('kiedy')).not.toMatch(/[Kk]otwica/);
    expect(stepText('dane')).toContain('(standard deviation, liczone przez (liczba graczy − 1))');
  });
});
