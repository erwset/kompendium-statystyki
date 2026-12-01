/**
 * Lekcja 8.C1 „Test t dla par” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: stats.ttest_rel(po, przed) na tabeli 12 graczy z 8.C0 (docs/specs/8.C1.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems, SIM_INTERVAL_STREAM } from '../../src/engine/testCard';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_T } from '../../src/lessons/8.C1/lesson';
import { bootMeanDraw, DIFFS } from '../../src/lessons/8.C1/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { t: -4.22170401735207, p: 0.0014322661926440493, lo: -1.217079956537955, hi: -0.3829200434620451, sd: 0.6564366617649344, se: 0.1894969416879621 };
const ANSWERS = { [PREDICT_T]: 4.22 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.C1: liczby kroków', () => {
  it('wynik testu = scipy, niezależnie od ziarna; przeliczenie inną drogą', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.t, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.df).toBe(11);
      expect(r.ci!.lower).toBeCloseTo(REF.lo, 7);
      expect(r.ci!.upper).toBeCloseTo(REF.hi, 7);
      const d = states[0].data.after.map((a: number, i: number) => a - states[0].data.before[i]);
      let s = 0;
      for (const v of d) s += v;
      const m = s / d.length;
      let ss = 0;
      for (const v of d) ss += (v - m) ** 2;
      expect(Math.sqrt(ss / 11)).toBeCloseTo(REF.sd, 9);
      expect(m / (Math.sqrt(ss / 11) / Math.sqrt(12))).toBeCloseTo(REF.t, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const st = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, st, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, st, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(st, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const text of [t.explanation, ...t.hints, ...('solution' in t && t.solution ? t.solution : [])]) found += expectArithmetic(richToPlain(text), t.id);
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('roznice')).toContain('−9,6 / 12 = −0,8 ms.');
    expect(text('roznice')).toContain('15,6 − 16,2 = −0,6 ms');
    expect(text('szum')).toContain('0,6564 / 3,4641 = 0,1895 ms.');
    expect(text('miara-t')).toContain('−0,8 / 0,1895 = −4,22.');
    expect(text('swiat')).toContain('12 − 1 = 11');
    expect(text('swiat')).toContain('= 0,0014.');
    expect(text('swiat')).toContain('2,201, dalej');
    expect(text('efekt')).toContain('= −1,22 do');
    expect(text('efekt')).toContain('= −0,38 ms');
    expect(text('efekt')).toContain('−0,8 / 0,6564 = −1,22:');
    expect(text('efekt')).toContain('−0,8 / 3,05 = −0,26:');
    expect(text('zalozenia')).toContain('p = 0,81');
    expect(text('symulacja')).toContain('14 / 4 096 = 0,0034');
    expect(text('odpowiedz')).toContain('0,38–1,22 ms');
  });

  it('karta wypełnia się krok po kroku; świat bez efektu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('symulacja: odwracanie znaków bliskie dokładnemu p, bootstrap zawiera −0,8 i leży w −1,3…−0,3 (ziarna 1–50)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeGreaterThan(0.002);
      expect(sim.pValue).toBeLessThan(0.0055);
    }
    for (let seed = 1; seed <= 50; seed++) {
      const draw = bootMeanDraw(DIFFS);
      const rng = makeEnv(seed, {}).rng(SIM_INTERVAL_STREAM);
      const xs = Float64Array.from({ length: 100_000 }, () => draw(rng)).sort();
      const q = (p: number): number => xs[Math.round(p * (xs.length - 1))];
      const lo = q(0.025);
      const hi = q(0.975);
      expect(lo, `ziarno ${seed}`).toBeGreaterThan(-1.3);
      expect(lo).toBeLessThan(-0.8);
      expect(hi).toBeGreaterThan(-0.8);
      expect(hi).toBeLessThan(-0.3);
    }
  });
});

describe('8.C1: predykcja i układ', () => {
  it('predykcja kroku 4: prawda 4,22; pomyłki 0,64 i 1,22 zawsze „daleko”', () => {
    const p = lesson.steps[idx('miara-t')].predict as PredictTask;
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('miara-t')];
      expect(p.reveal(4.22, st, env).verdict).toBe('trafione');
      expect(p.reveal(-4.2, st, env).verdict).toBe('trafione');
      expect(p.reveal(0.64, st, env).verdict).toBe('daleko');
      expect(p.reveal(1.22, st, env).verdict).toBe('daleko');
      expect(p.reveal(4.4, st, env).verdict).toBe('blisko');
    }
  });

  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { qq: true }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki z wykresem kwantyl–kwantyl, piaskownica na skrajach, pułapki, sceny zadań', () => {
    const { views } = runSteps(lesson, 1, { qq: true }, ANSWERS);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `qq ${i}`)).toEqual([]));
    expect(views[idx('zalozenia') + 1].actors.some((a) => a.id === 'qq-points')).toBe(true);
    const sb = lesson.sandbox;
    const variants: Array<Record<string, number | string>> = [{}, { n: 3 }, { n: 100, sd: 3, shape: 'odstajacy' }, { n: 50, shape: 'ogon', change: 1 }];
    for (const params of variants) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...params });
      expect(labelProblems(sb.view(sb.init(env), env) as SceneSpec, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      for (const on of [true, false]) {
        const env = makeEnv(1, { ...defaultParams(demo.params), [demo.params[0].id]: on });
        expect(labelProblems(demo.view(demo.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${on} start`)).toEqual([]);
        const gen = demo.actions![0].run(demo.init(env), env);
        let r = gen.next();
        while (!r.done) r = gen.next();
        expect(labelProblems(demo.view(r.value, env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${on}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.C1-z4');
    const env = makeEnv(1, {});
    expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env) as SceneSpec, AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
  });
});

describe('8.C1: pułapki — liczby bliskie symulacji offline', () => {
  const run = (k: number, on: boolean): Record<string, number> => {
    const demo = lesson.traps[k].demo!;
    const env = makeEnv(1, { ...defaultParams(demo.params), [demo.params[0].id]: on });
    const gen = demo.actions![0].run(demo.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return (r.value as { worlds: Record<string, number> }).worlds;
  };
  it('pułapka 1: najwolniejsi — zmiana ok. −0,6 ms i ok. 30% alarmów; losowi — ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const w = run(0, true);
    expect(w.sum / w.done).toBeGreaterThan(-0.75);
    expect(w.sum / w.done).toBeLessThan(-0.5);
    expect(w.alarms / w.done).toBeGreaterThan(0.24);
    expect(w.alarms / w.done).toBeLessThan(0.36);
    expect(run(0, false).alarms / 1000).toBeLessThan(0.08);
  });
  it('pułapka 2: po graczach ok. 5%, po parach sesji ok. 20%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const w = run(1, false);
    expect(w.players / w.done).toBeLessThan(0.08);
    expect(w.sessions / w.done).toBeGreaterThan(0.15);
    expect(w.sessions / w.done).toBeLessThan(0.25);
  });
  it('pułapka 3: zostaje ok. 13 graczy, zmiana ok. −0,16 ms, alarmy powyżej 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const w = run(2, true);
    expect(w.kept / w.done).toBeGreaterThan(13);
    expect(w.kept / w.done).toBeLessThan(13.8);
    expect(w.sum / w.done).toBeGreaterThan(-0.22);
    expect(w.sum / w.done).toBeLessThan(-0.1);
    expect(w.alarms / w.done).toBeGreaterThan(0.07);
  });
});

describe('8.C1: zadania', () => {
  it('zadanie 1: t = −4,72, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.C1-z1');
    expect(t.answer).toBeCloseTo(-4.719399037242688, 8);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([-0.39, -2.11, -5.28, 4.72]);
    expect(gradeTask(t, '4,72').correct).toBe(false);
    expect(t.mistakes!.find((m) => m.value > 0)!.message).toContain('Znak');
    expect(t.prompt).toContain('przed: 18,0; 21,5; 16,4; 24,0; 19,6 ms; po (w tej samej kolejności graczy): 17,2; 20,9; 16,1; 22,8; 19,0 ms');
    expect(gradeTask(t, '−4,72').correct).toBe(true);
    expect(gradeTask(t, '-4,7').correct).toBe(true);
    expect(gradeTask(t, '−2,11').correct).toBe(false);
    expect(t.solution.join(' ')).toContain('−0,7 / 0,1483 = −4,72.');
  });

  it('poprawki recenzji: p z 4 miejscami na karcie, teksty kroków, cudzysłowy, wiersz ściągi o odwróceniach', () => {
    const { views, states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const rows = (views[views.length - 1].overlays![0] as { rows: { header: string; cells: { text: string }[] }[] }).rows.map((r) => r.cells[0].text);
    expect(rows).toContain('p = 0,0014');
    const plain = (id: string, f: 'what' | 'why'): string => richToPlain(resolveText(lesson.steps[idx(id)][f], states[idx(id) + 1], env));
    expect(plain('szum', 'why')).toContain('a test grup miał 1,2450 ms (zob. 8.C0).');
    expect(plain('swiat', 'what')).toContain('Granica 5% to 2,201, dalej niż 1,96 z dzwonu, bo przy 11 stopniach ogony rozkładu t są grubsze.');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    const row = lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!.formula;
    expect(row).toContain('(liczba odwróceń + 1)');
    expect(row).not.toContain('tasowań');
  });

  it('zadanie 3: odpowiedź 5 sesji na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.C1-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [1, 2, 5, 10, 20].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sesje: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 4: prawda −2,11; t z obecnych danych „daleko”', () => {
    const t = task<PredictTask>('8.C1-z4');
    const env = makeEnv(1, {});
    const st = t.demo!.init(env);
    expect(gradePredict(t, -2.11, st, env).truthText).toBe('−2,11');
    expect(t.reveal(-4.22, st, env).verdict).toBe('daleko');
    expect(t.explanation).toContain('ok. 0,058,');
  });

  it('zadanie 5: d — 0,8 / 20,6 = 3,9%', () => {
    const t = task<ChoiceTask>('8.C1-z5');
    expect(t.options.find((o) => o.id === 'd')!.why).toContain('0,8 / 20,6 = 3,9%');
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
