/**
 * Lekcja 8.G4 „Test Manna–Kendalla” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.G4.md, przeliczone w Pythonie: pary, S, wariancja, z, p, theilslopes, linregress).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, Params, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson from '../../src/lessons/8.G4/lesson';
import { STREAM_TRAP1, STREAM_TRAP2, mkStats, trapHump, trapJump } from '../../src/lessons/8.G4/model';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { S: 80, variance: 493.3333333333333, z: 3.5567788342369107, p: 0.00037542996762753223, sen: 0.045, tau: 2 / 3 };
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.G4: liczby kroków', () => {
  it('wynik testu = scipy, przeliczenie pętlą z surowych danych', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const st = states[0];
      const xs = st.data.x;
      let S = 0;
      const slopes: number[] = [];
      for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
        S += Math.sign(xs[j] - xs[i]);
        slopes.push((xs[j] - xs[i]) / (j - i));
      }
      slopes.sort((a, b) => a - b);
      expect(S).toBe(REF.S);
      expect(st.result.statistic).toBe(REF.S);
      expect(st.result.pValue).toBeCloseTo(REF.p, 12);
      expect(st.result.steps.find((s) => s.key === 'variance')!.value as number).toBeCloseTo(REF.variance, 9);
      expect(st.result.steps.find((s) => s.key === 'z')!.value as number).toBeCloseTo(REF.z, 9);
      expect((slopes[59] + slopes[60]) / 2).toBeCloseTo(REF.sen, 12);
      expect(st.result.effects.find((e) => e.key === 'senSlope')!.value).toBeCloseTo(REF.sen, 12);
      expect(st.result.effects.find((e) => e.key === 'tau')!.value).toBeCloseTo(REF.tau, 12);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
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
    const { env, states } = runSteps(lesson, DEFAULT);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('(−0,003 s na tydzień, p = 0,93)');
    expect(text('dane')).toContain('0,047 s na tydzień, p < 0,001.');
    expect(text('pary')).toContain('16 × 15 / 2 = 120 par.');
    expect(text('miara')).toContain('100 − 20 = 80.');
    expect(text('miara')).toContain('pozostałe 7 to drobne spadki o najwyżej 0,05 s, np. 3,30 → 3,28 i 3,42 → 3,37.');
    expect(text('swiat')).toContain('16 × 15 × 37 / 18 = 493,3,');
    expect(text('swiat')).toContain('= 22,21.');
    expect(text('swiat')).toContain('z = (S − 1) / rozrzut S = (80 − 1) / 22,21 = 3,56 ');
    const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
    expect(why('efekt')).toContain('bez tygodnia 3 nachylenie Sena wynosi 0,048 s na tydzień. Prosta z arkusza bez tygodnia 3 ma 0,047, a z nim −0,003.');
    expect(why('zalozenia')).toContain('Założenie (c) decyduje, co wolno napisać w raporcie');
    expect(text('swiat')).toContain('= 0,0004 (dwustronnie');
    expect(text('efekt')).toContain('(3,88 − 3,21) / 15 = 0,045.');
    expect(text('efekt')).toContain('0,045 s na tydzień');
    expect(text('efekt')).toContain('0,045 × 15 = 0,68 s');
    expect(text('efekt')).toContain('80 / 120 = 0,67.');
    expect(text('odpowiedz')).toContain('S = 80, p = 0,0004');
  });

  it('przełącznik „bez tygodnia 3” zmienia szarą prostą', () => {
    const k = idx('dane') + 1;
    const a = runSteps(lesson, DEFAULT, { bez3: false }).views[k];
    const b = runSteps(lesson, DEFAULT, { bez3: true }).views[k];
    const pts = (v: typeof a): unknown => (v.actors.find((x) => x.id === 'tyg-lines') as { series: Array<{ key: string; points: unknown }> }).series.find((s) => s.key === 'arkusz')!.points;
    expect(pts(a)).not.toEqual(pts(b));
  });

  it('predykcja: 13 trafione, nazwana pomyłka 1 zawsze daleko (ziarna 1–20)', () => {
    const p = lesson.steps[idx('miara')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const s = states[idx('miara') + 1];
      expect(p.reveal(13, s, env).verdict).toBe('trafione');
      expect(p.reveal(1, s, env).verdict).toBe('daleko');
      expect(p.reveal(15, s, env).verdict).toBe('daleko');
    }
  });

  it('karta wypełnia się krok po kroku; symulacja bliska wzorowi', () => {
    const { views, states } = runSteps(lesson, DEFAULT);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const seed of [DEFAULT, 2]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.values.every((v) => v % 2 === 0)).toBe(true);
      expect(sim.pValue).toBeLessThan(0.002);
    }
    expect(states.at(-1)!.sim!.observed).toBe(80);
    const k = idx('symulacja');
    const sim = states[k + 1].sim!;
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], runSteps(lesson, DEFAULT).env));
    expect(what).toContain(`jak 80 ${sim.extreme === 1 ? 'było' : sim.extreme % 10 >= 2 && sim.extreme % 10 <= 4 && (sim.extreme % 100 < 12 || sim.extreme % 100 > 14) ? 'były' : 'było'} ${sim.extreme}, więc`);
  });
});

describe('8.G4: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, { bez3: true }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', () => {
    runSteps(lesson, DEFAULT).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    for (const over of [{}, { n: 6 },  { n: 200, memory: 0.95, spikes: 3, spikeSize: 5 }, { trend: 0, noise: 0.3, shape: 'garb', round: true }, { trend: 0.1, noise: 0.01, shape: 'skok' }] as Params[]) {
      const env = makeEnv(DEFAULT, { ...base, ...over });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      for (const v of [true, false]) {
        const params = { ...defaultParams(demo.params), [demo.params[0].id]: v };
        const env = makeEnv(DEFAULT, params);
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v}`)).toEqual([]);
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: Demo<unknown> }).demo;
      if (!demo) continue;
      const env = makeEnv(DEFAULT, defaultParams(demo.params));
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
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

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.G4: zadania i przebieg domyślny', () => {
  it('zadanie 1: S = 15, pomyłki 18 / 2 / 12', () => {
    const t = task<NumericTask>('8.G4-z1');
    expect(t.answer).toBe(15);
    expect(richToPlain(t.prompt)).toContain('3,7; 4,0.');
    expect(t.mistakes!.map((m) => m.value)).toEqual([18, 2, 12]);
    expect(gradeTask(t, '15').correct).toBe(true);
    expect(gradeTask(t, '18').correct).toBe(false);
    expect(t.explanation).toContain('(15 − 1) / 6,66 = 2,10');
    expect(t.explanation).toContain('0,030');
  });

  it('zadanie 3: odpowiedź 0,5 na kilku ziarnach; odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.G4-z3');
    for (const seed of [DEFAULT, 1, 2]) {
      const verdicts = [0, 0.3, 0.5, 0.7, 0.9].map((phi) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), phi });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const r0 = t.demo.readouts!(t.demo.init(makeEnv(DEFAULT, { phi: 0 })), makeEnv(DEFAULT, { phi: 0 }));
    expect(r0[0].value!).toBeGreaterThan(0.035);
    expect(r0[0].value!).toBeLessThan(0.065);
  });

  it('zadanie 4: predykcja 19', () => {
    const t = task<PredictTask>('8.G4-z4');
    const env = makeEnv(DEFAULT, {});
    const st = t.demo!.init(env);
    expect(gradePredict(t, 19, st, env).truthText).toBe('19');
    expect(gradePredict(t, 1, st, env).correct).toBe(false);
  });

  it('przebieg domyślny: pułapka 1 — skok p < 0,01; pułapka 2 — garb p > 0,5', () => {
    const env = makeEnv(DEFAULT, {});
    expect(mkStats(trapJump(env.rng(STREAM_TRAP1), true)).p).toBeLessThan(0.01);
    expect(mkStats(trapJump(env.rng(STREAM_TRAP1), false)).p).toBeLessThan(0.01);
    expect(mkStats(trapHump(env.rng(STREAM_TRAP2), true)).p).toBeGreaterThan(0.5);
  });

  it('ściąga bez C#; SQL w odwróconych apostrofach', () => {
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/);
    expect(lesson.sheet.sql![0].code).toContain('`projekt.stacja.ladowania`');
  });
});
