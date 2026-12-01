import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_WEEK, type State } from '../../src/lessons/13.2/lesson';
import { decisionProbs, perGroup, planNumbers, probsWithExtension, simulateOnePlan } from '../../src/lessons/13.2/model';
import { type SandboxState } from '../../src/lessons/13.2/sandbox';
import { PLAN1_P0, PLAN_P0, peekDemo, pickDemo, trendDemo } from '../../src/lessons/13.2/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_WEEK]: 'zamiana' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const TRUTHS = [-2, -0.5, 0.5];

/** Szanse czterech decyzji inną drogą: całkowanie gęstości oszacowania i dwa pytania o granice przedziału. */
function probsByIntegration(truth: number, sd: number, n: number, thr: number): Record<string, number> {
  const se = sd * Math.sqrt(2 / n), out: Record<string, number> = { wydajemy: 0, 'za-mala': 0, nierozstrz: 0, brak: 0 };
  const K = 40000, lo = truth - 9 * se, h = (18 * se) / K;
  for (let i = 0; i < K; i++) {
    const e = lo + (i + 0.5) * h, w = (Math.exp(-0.5 * ((e - truth) / se) ** 2) / (se * Math.sqrt(2 * Math.PI))) * h;
    const up = e + 1.96 * se < 0, down = e - 1.96 * se < -thr;
    out[up && down ? 'wydajemy' : up ? 'za-mala' : down ? 'nierozstrz' : 'brak'] += w;
  }
  return out;
}

describe('liczby ze specyfikacji', () => {
  it('błąd, szerokość, MDE i pasy', () => {
    const p2 = planNumbers(5, 2), p1 = planNumbers(5, 1);
    expect([p1.n, p2.n, perGroup(3), perGroup(4)]).toEqual([600, 1000, 1400, 1800]);
    expect([p2.seShown, p2.mdeShown, p2.widthShown]).toEqual([0.224, 0.63, 0.878]);
    expect([p1.seShown, p1.mdeShown, p1.widthShown]).toEqual([0.289, 0.81, 1.133]);
    expect([p2.aShown, p2.bShown]).toEqual([-0.56, -0.44]);
    expect(p2.middle).toBe('za-mala');
    expect(p1.middle).toBe('nierozstrz');
  });
  it('szanse decyzji (scipy) i przeliczenie całkowaniem', () => {
    const r = (x: number): number => Math.round(x * 1000) / 10;
    const p = (t: number, w: number) => decisionProbs(t, planNumbers(5, w).se);
    expect([r(p(0, 2).wydajemy), r(p(0, 2)['za-mala']), r(p(0, 2).brak)]).toEqual([0.6, 1.9, 97.5]);
    expect([r(p(-0.5, 2).wydajemy), r(p(-0.5, 2)['za-mala']), r(p(-1, 2).wydajemy)]).toEqual([39.1, 21.8, 97.5]);
    expect([r(p(0, 1).wydajemy), r(p(0, 1).nierozstrz), r(p(0, 1).brak)]).toEqual([2.5, 4.1, 93.4]);
    expect([r(p(-0.5, 1).wydajemy), r(p(-0.5, 1).nierozstrz), r(p(-1, 1).nierozstrz)]).toEqual([41, 18, 4.1]);
    for (const [t, sd, w, thr] of [[0, 5, 2, 1], [-0.5, 5, 1, 1], [-1.3, 7.5, 3, 0.4], [0.3, 2, 4, 1.8]]) {
      const a = decisionProbs(t, planNumbers(sd, w, thr).se, thr), b = probsByIntegration(t, sd, perGroup(w), thr);
      for (const k of Object.keys(b)) expect(a[k as keyof typeof a], `${t}/${sd}/${w}/${thr}/${k}`).toBeCloseTo(b[k], 3);
    }
  });
  it('jedno zapisane przedłużenie: tydzień → 2 tygodnie przy prawdzie 0 daje ok. 2,67% wydań', () => {
    const e = probsWithExtension(0, 5, 1, 1);
    expect(e.wydajemy + e['za-mala'] + e.nierozstrz + e.brak).toBeCloseTo(1, 6);
    expect(e.nierozstrz).toBe(0);
    expect(Math.abs(e.wydajemy - 0.0267)).toBeLessThan(0.0015);   // symulacja w Pythonie, 200 000 powtórzeń
    expect(probsWithExtension(0, 5, 2, 1)).toEqual(decisionProbs(0, planNumbers(5, 2).se));
  });
});

it('przeliczenie inną drogą: szansa „wydajemy” we wzorach kroków', () => {
  for (const truth of TRUTHS) {
    const { states, env } = runSteps(lesson, DEFAULT, { truth }, ANSWERS);
    const f = formulasAt(idx('szanse'), states, env)[0];
    expect(f.result.value).toBeCloseTo(probsByIntegration(truth, 5, 1000, 1).wydajemy, 3);
  }
});

it('pokazane składniki dają pokazany wynik (kroki, piaskownica, pułapki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let found = 0;
  for (const truth of TRUTHS) {
    const { states, env } = runSteps(lesson, DEFAULT, { truth }, ANSWERS);
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${truth}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${truth}, ${step.id}, co robimy`);
    });
  }
  for (const sd of [2, 5, 8]) for (const weeks of [1, 4]) for (const thr of [0.3, 2]) {
    const env = makeEnv(DEFAULT, { sd, weeks, thr }), s = lesson.sandbox.init(env);
    for (const f of lesson.sandbox.formulas!(s, env)) found += expectArithmetic(formulaText(f), `piaskownica ${sd}/${weeks}/${thr}`);
  }
  const tenv = makeEnv(DEFAULT, { przed_po: true });
  for (const f of trendDemo.formulas!(trendDemo.init(tenv), tenv)) found += expectArithmetic(formulaText(f), 'pułapka 3');
  for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), t.id);
  expect(found).toBeGreaterThan(20);
});

it('predykcja: trafna opcja trafiona, typowa pomyłka daleko', () => {
  const p = lesson.steps[idx('szerokosc')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('szerokosc') + 1];
  expect(p.reveal('zamiana', st, env).verdict).toBe('trafione');
  expect(p.reveal('wszystkie', st, env).verdict).toBe('daleko');
  expect(p.reveal('odwrotnie', st, env).verdict).toBe('daleko');
  expect(p.reveal('zamiana', st, env).truthText).toBe('pojawia się „nierozstrzygnięty”, znika „za mała”');
});

it('klucze odpowiedzi', () => {
  const z1 = task('13.2-z1') as NumericTask;
  expect(z1.answer).toBe(0.56);
  expect(gradeTask(z1, '0,56').correct).toBe(true);
  expect(gradeTask(z1, '0,39').correct).toBe(false);
  expect(gradeTask(z1, '11,2').correct).toBe(false);
  const z2 = task('13.2-z2') as ManipulationTask;
  const ok = [1, 2, 3, 4].filter((weeks) => { const env = makeEnv(DEFAULT, { weeks }); return z2.check(z2.demo.init(env), env).ok; });
  expect(ok).toEqual([2]);
  // warunek z treści: 2 × 1,96 × 5 × √(2 / n) < 1 ⇔ n > 768,32
  expect([600, 1000].map((n) => 2 * 1.96 * 5 * Math.sqrt(2 / n) < 1)).toEqual([false, true]);
  const z5 = task('13.2-z5');
  expect(z5.kind === 'wybor' && z5.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['za-mala']);
});

const labelsOk = (v: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(v, area.W, area.H, where)).toEqual([]);
function runAction<D>(demo: Demo<D>, id: string, env: ReturnType<typeof makeEnv>): D {
  const it = demo.actions!.find((a) => a.id === id)!.run(demo.init(env), env);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

it('podpisy w kadrze: kroki, piaskownica (skraje i po akcjach), pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const truth of [-2, 0.5]) runSteps(lesson, DEFAULT, { truth }, ANSWERS).views.forEach((v, i) => labelsOk(v, AREA.kroki, `${truth}/${i}`));
  const sb = lesson.sandbox as Demo<SandboxState>;
  const variants: Array<Record<string, number | boolean>> = [{}, { truth: -2, weeks: 1, sd: 8, thr: 0.3 }, { truth: 0.5, weeks: 4, sd: 2, thr: 2 }, { weeks: 1, sd: 8, thr: 2, extend: false }];
  for (const p of variants) {
    const env = makeEnv(DEFAULT, p);
    labelsOk(sb.view(sb.init(env), env), AREA.piaskownica, JSON.stringify(p));
    labelsOk(sb.view(runAction(sb, 'powtorzenia', env), env), AREA.piaskownica, `${JSON.stringify(p)} po akcji`);
  }
  for (const [demo, id] of [[pickDemo, 'po_danych'], [peekDemo, 'podgladanie'], [trendDemo, 'przed_po']] as const) {
    for (const v of [false, true]) { const env = makeEnv(DEFAULT, { [id]: v }); labelsOk((demo as Demo<unknown>).view((demo as Demo<unknown>).init(env), env), AREA.pulapki, `${id}=${v}`); }
  }
  const z2 = task('13.2-z2') as ManipulationTask;
  for (const weeks of [1, 2, 3, 4]) { const env = makeEnv(DEFAULT, { weeks }); labelsOk(z2.demo.view(z2.demo.init(env), env), AREA.zadania, `z2 ${weeks}`); }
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

describe('symulacje (wiele ziaren)', () => {
  it('pułapka 1: wybór po danych daje „wydajemy” co najmniej 5 razy częściej niż plan (8 ziaren)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, DEFAULT, 12345]) {
      const s = pickDemo.init(makeEnv(seed, { po_danych: true }));
      const f = s.sims.filter((t) => t.picked === 'wydajemy').length / s.sims.length;
      expect(f, `ziarno ${seed}`).toBeGreaterThan(5 * PLAN_P0);
    }
  });
  it('pułapka 2: podglądanie kilka razy częściej, plan z jednym przedłużeniem prawie bez zmiany (8 ziaren)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, DEFAULT, 12345]) {
      const s = peekDemo.init(makeEnv(seed, { podgladanie: true })), n = s.sims.length;
      const peek = s.sims.filter((t) => t.peek === 'wydajemy').length / n, plan = s.sims.filter((t) => t.plan === 'wydajemy').length / n;
      expect(peek, `ziarno ${seed}`).toBeGreaterThan(2.5 * PLAN1_P0);
      expect(Math.abs(plan - 0.0267), `ziarno ${seed}`).toBeLessThan(3 * Math.sqrt((0.0267 * 0.9733) / n));
    }
  });
  it('pułapka 3: trend przesuwa oszacowanie o −0,28 i podnosi szansę „wydajemy”', () => {
    const a = trendDemo.init(makeEnv(DEFAULT, {})), b = trendDemo.init(makeEnv(DEFAULT, { przed_po: true }));
    expect(b.est - a.est).toBeCloseTo(-0.28, 9);
    const se = planNumbers(5, 2).se;
    expect(decisionProbs(b.est, se).wydajemy).toBeGreaterThan(decisionProbs(a.est, se).wydajemy + 0.3);
  });
  it('przedział Welcha przy graczach z rozkładu gamma: pokrycie bliskie 95% (1 000 testów)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const rng = makeEnv(DEFAULT, {}).rng(9);
    let hit = 0;
    for (let i = 0; i < 1000; i++) { const t = simulateOnePlan(rng, { truth: -0.5, sd: 5, weeks: 1, threshold: 1, extend: false }); if (t.lo < -0.5 && -0.5 < t.hi) hit++; }
    expect(hit / 1000).toBeGreaterThan(0.93);
    expect(hit / 1000).toBeLessThan(0.97);
  });
  it('„100 powtórzeń planu” przy prawdzie −1: odsetek „wydajemy” zgodny ze wzorem w granicach ±3 typowych rozrzutów (5 ziaren)', () => {
    for (const seed of [1, 2, 3, DEFAULT, 12345]) {
      const env = makeEnv(seed, {}), s = runAction(lesson.sandbox as Demo<SandboxState>, 'powtorzenia', env);
      const f = s.sims.filter((t) => t.decision === 'wydajemy').length / s.sims.length, p = s.probs.wydajemy;
      expect(s.sims.length).toBe(100);
      expect(Math.abs(f - p), `ziarno ${seed}`).toBeLessThan(3 * Math.sqrt((p * (1 - p)) / 100) + 0.02);
    }
  });
});

it('poprawki recenzji: rozrzut z historii, reguła „możliwa, nie pewna”, przedłużenie, pułapka 1', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const txt = (id: string, f: 'what' | 'why'): string => richToPlain(resolveText(lesson.steps[idx(id)][f], states[idx(id) + 1], env));
  expect(txt('liczebnosc', 'what')).toContain('z historii buildu 1.6 sprzed testu: 5 na godzinę');
  expect(txt('liczebnosc', 'what')).toContain('. Najmniejszy wykrywalny efekt (MDE)');
  expect(txt('liczebnosc', 'what')).toMatch(/Błąd różnicy = rozrzut/);
  expect(txt('szerokosc', 'what')).toContain('Pełna szerokość =');
  const half = probsByIntegration(-0.5, 5, 1000, 1).wydajemy;
  expect(half).toBeCloseTo(0.391, 3);
  expect(txt('szanse', 'why')).toContain('przy prawdzie −0,5/h, czyli połowie progu, wydaje w 39,1% przypadków');
  expect(txt('regula', 'what')).toContain('nie wydajemy (ważnej poprawy nie wykazano) i więcej nie przedłużamy');
  expect(txt('odpowiedz', 'what')).toContain('Plan na 2 pełne tygodnie, 1');
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('gdy poprawa będzie pewna i może sięgać co najmniej 1 na godzinę');
  const f = formulasAt(idx('szanse'), states, env)[0];
  expect(f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label)).toEqual(['granicy pasa „wydajemy”', 'prawdziwym efekcie', 'błędzie różnicy']);
  expect(richToPlain(lesson.traps[0].body)).not.toMatch(/prawie każdy test/);
  // piaskownica: po przedłużeniu reszta „nierozstrzygniętych” podpisana jako „nie wydajemy”
  const on = makeEnv(DEFAULT, { sd: 8, extend: true }), off = makeEnv(DEFAULT, { sd: 8, extend: false });
  const labOn = lesson.sandbox.readouts!(lesson.sandbox.init(on), on).map((r) => r.label);
  const labOff = lesson.sandbox.readouts!(lesson.sandbox.init(off), off).map((r) => r.label);
  expect(labOn).toContain('nierozstrzygnięty po przedłużeniu → nie wydajemy (wzór)');
  expect(labOff).toContain('nierozstrzygnięty (wzór)');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
