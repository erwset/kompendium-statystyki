/**
 * Lekcja 8.D3 „Test Kruskala–Wallisa” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (stats.kruskal, stats.f_oneway, stats.chi2; tasowanie 200 000 razy w numpy).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_NULL_H } from '../../src/lessons/8.D3/lesson';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = {
  H: 9.730994152046776, p: 0.007707995779151455, eps: 0.5724114207086339,
  F: 1.4687640786904943, pF: 0.2614959544257774, Fcut: 10.738270078070652, pFcut: 0.0014904157751906137,
  Hround: 10.880126771066355, pRound: 0.004339208218995309, z1H: 5.68888888888889, z1p: 0.05816657252767595,
};
const ANSWERS = { [PREDICT_NULL_H]: 2 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

describe('8.D3: liczby kroków', () => {
  it('wynik testu = scipy, niezależnie od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.H, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.df).toBe(2);
    }
  });

  it('przeliczenie inną drogą: rangi i średnie rangi z surowych danych', () => {
    const { states } = runSteps(lesson, 1, {}, ANSWERS);
    const g = states[0].data.groups;
    const all = g.flat().slice().sort((a, b) => a - b);
    const sums = g.map((xs) => xs.reduce((s, v) => s + all.indexOf(v) + 1, 0));
    expect(sums).toEqual([25, 65, 81]);
    const N = all.length;
    let between = 0;
    for (const s of sums) between += 6 * (s / 6 - (N + 1) / 2) ** 2;
    const H = ((N - 1) * between) / ((N * (N * N - 1)) / 12);
    expect(H).toBeCloseTo(REF.H, 9);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(30);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('F = 1,47, p = 0,26.');
    expect(text('dane')).toContain('Galeria 5,42 s');
    expect(text('dane')).toContain('2,75 / 3,75 / 4,35 s');
    expect(text('rangi')).toContain('Hol: 1, 2, 3, 5, 6, 8; Galeria: 4, 7, 10, 12, 14, 18; Taras: 9, 11, 13, 15, 16, 17.');
    expect(text('rangi')).toContain('18 × 19 / 2 = 171.');
    expect(text('srednie-rang')).toContain('Hol 25 / 6 = 4,17, Galeria 65 / 6 = 10,83, Taras 81 / 6 = 13,50.');
    expect(text('srednie-rang')).toContain('(18 + 1) / 2 = 9,5.');
    expect(text('h')).toContain('17 × 277,3 / 484,5 = 9,73.');
    expect(text('swiat')).toContain('3 − 1 = 2 stopniach');
    expect(text('swiat')).toContain('= 0,008.');
    expect(text('efekt')).toContain('9,73 / 17 = 0,57');
    expect(text('efekt')).toContain('277,3 / 484,5 = 0,57.');
    expect(text('odpowiedz')).toContain('najkrócej ładuje się Hol (średnia ranga 4,17), najdłużej Taras (13,50)');
  });

  it('symulacja: p z tasowania blisko wzorca ok. 0,0028, średnie H blisko 2', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.pValue).toBeGreaterThan(0.0012);
      expect(sim.pValue).toBeLessThan(0.0045);
      expect(sim.pValue).toBeLessThan(REF.p);
      expect(sim.values.reduce((a, b) => a + b, 0) / sim.values.length).toBeCloseTo(2, 1);
    }
  });

  it('epsilon kwadrat i założenie o remisach', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const plain = richToPlain(resolveText(lesson.steps[idx('zalozenia')].what, states[idx('zalozenia') + 1], env));
    expect(plain).toContain(`H = ${REF.Hround.toFixed(2).replace('.', ',')}, p = 0,004`);
    expect(REF.H / 17).toBeCloseTo(REF.eps, 9);
  });

  it('poprawki recenzji: wzór klasyczny H, poprawka na remisy bez liter, lista Tarasu z jednym miejscem', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const all = lesson.steps.flatMap((st, k) => st.formulas?.(states[k + 1], env) ?? []);
    const classic = all.find((f) => f.result.label === 'H (wzór klasyczny)')!;
    expect(line(classic)).toBe('12 / ( 18 × ( 18 + 1 ) ) × 1 901,83 − 3 × ( 18 + 1 ) = 9,73');
    expect(Math.round((12 / (18 * 19)) * 1901.83 * 100 - 3 * 19 * 100) / 100).toBeCloseTo(9.73, 9);
    const ties = all.filter((f) => f.result.label.startsWith('poprawka na remisy'));
    expect(ties.length).toBe(2);
    for (const f of ties) {
      const labels = f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ');
      expect(labels).not.toMatch(/\bt³/);
      expect(labels).toContain('wielkość remisu');
      expect(f.note).toContain('Wielkość remisu to liczba sesji o tym samym czasie');
    }
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('Taras 3,5; 3,8; 4,1; 4,6; 5,0; 5,4 s');
  });
});

describe('8.D3: predykcje i zadania', () => {
  it('predykcja kroku 5: prawda 2, zero zawsze „daleko”', () => {
    const p = lesson.steps[idx('swiat')].predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const s = states[idx('swiat')];
    expect(p.reveal(2, s, env).verdict).toBe('trafione');
    expect(p.reveal(0, s, env).verdict).toBe('daleko');
    expect(p.reveal(0.3, s, env).verdict).toBe('daleko');
    expect(p.reveal(1, s, env).verdict).toBe('daleko');
  });

  it('zadanie 1: H = 5,69, pomyłki odrzucone, dokładne p = 48 / 1 680', () => {
    const z1 = task('8.D3-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(REF.z1H, 9);
    expect(gradeTask(z1, '5,69').correct).toBe(true);
    expect(gradeTask(z1, '5,7').correct).toBe(true);
    expect(gradeTask(z1, '0,71').correct).toBe(false);
    expect(gradeTask(z1, '6,4').correct).toBe(false);
    expect(richToPlain(z1.explanation)).toContain('p = 0,058');
    expect(richToPlain(z1.explanation)).toContain('48 / 1 680 = 0,029');
  });

  it('zadanie 3: najmniejsza liczba sesji = 20 na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('8.D3-z3') as ManipulationTask;
    for (const seed of [1, 2, 3]) {
      for (const n of [5, 10, 20, 30, 50]) {
        const env = makeEnv(seed, { ...defaultParams(z3.demo.params), n });
        expect(gradeManipulation(z3, z3.demo.init(env), env).ok, `ziarno ${seed}, n = ${n}`).toBe(n === 20);
      }
    }
  });

  it('zadanie 4: H się nie zmienia, „mniejsze” jest daleko', () => {
    const z4 = task('8.D3-z4') as PredictTask;
    const env = makeEnv(1, {});
    expect(z4.reveal(9.73, undefined, env).verdict).toBe('trafione');
    expect(z4.reveal(5, undefined, env).verdict).toBe('daleko');
  });
});

describe('8.D3: pułapki', () => {
  const runAction = <D>(demo: Demo<D>, params: Record<string, unknown> = {}): D => {
    const env = makeEnv(1, { ...defaultParams(demo.params), ...params } as never);
    const run = demo.actions![0].run(demo.init(env), env);
    let st = run.next();
    while (!st.done) st = run.next();
    return st.value;
  };

  it('pułapka 1: przy równych medianach test „widzi różnicę” w większości światów (30 sesji)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const s = runAction(lesson.traps[0].demo!) as { worlds: { done: number; alarms: number } };
    expect(s.worlds.alarms / s.worlds.done).toBeGreaterThan(0.6);
  });

  it('pułapka 1: podpis i odczyty mówią o medianach tego losowania i o prawdziwej medianie 3 s', () => {
    const demo = lesson.traps[0].demo!;
    const env = makeEnv(1, defaultParams(demo.params) as never);
    const st = demo.init(env);
    expect(demo.view(st, env).caption).not.toContain('prawie równe');
    expect(demo.view(st, env).caption).toContain('każda strefa ma medianę dokładnie 3 s');
    const labels = demo.readouts!(st, env).map((r) => `${r.label}: ${r.text}`);
    expect(labels).toContain('prawdziwa mediana każdej strefy: 3 s');
    expect(labels.some((l) => l.startsWith('mediany w tym świecie (s): '))).toBe(true);
  });

  it('pułapka 2: reguła „usuń maksimum” podnosi alarmy ponad 5%, liczby z tekstu = scipy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const s = runAction(lesson.traps[1].demo!) as { worlds: { done: number; honest: number; rule: number } };
    expect(s.worlds.rule / s.worlds.done).toBeGreaterThan(0.05);
    expect(s.worlds.rule).toBeGreaterThan(s.worlds.honest);
    const body = richToPlain(lesson.traps[1].body);
    expect(body).toContain('F = 1,47, p = 0,26');
    expect(body).toContain('F = 10,7, p = 0,0015');
  });
});

describe('8.D3: obraz', () => {
  it('układ: nic pod nakładką karty', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(cardLayoutProblems(lesson, makeEnv(1, {}))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
    runSteps(lesson, 1, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const extra of [{}, { n: 3 }, { n: 100 }, { hang: 30, round: 1 }, { shape: 'pamiec', sigma: 0.8, shift: 0.5 }]) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...extra } as never);
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(extra)}`)).toEqual([]);
    }
    for (const t of lesson.traps) {
      const d = t.demo!;
      for (const v of d.params[0].kind === 'toggle' ? [true, false] : [5, 50]) {
        const env = makeEnv(1, { ...defaultParams(d.params), [d.params[0].id]: v });
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${String(v)}`)).toEqual([]);
      }
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, 1, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
