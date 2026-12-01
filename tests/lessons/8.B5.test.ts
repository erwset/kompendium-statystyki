/**
 * Lekcja 8.B5 „Test Manna–Whitneya” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.B5.md, przeliczone: stats.mannwhitneyu(po, przed, method='exact')).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask } from '../../src/engine/types';
import lesson, { PREDICT_RANGE } from '../../src/lessons/8.B5/lesson';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// scipy: mannwhitneyu(po, przed, method='exact') → statistic 37 (po > przed), p 0.04490199529908778
const REF = { u: 107, uScipy: 37, p: 0.04490199529908778, hl: -0.85, welch: 0.4281486331729417 };
const BEFORE = [2.8, 3.0, 3.3, 3.5, 3.7, 3.9, 4.2, 4.5, 4.9, 5.4, 6.6, 8.8];
const AFTER = [2.3, 2.4, 2.6, 2.7, 2.9, 3.1, 3.2, 3.4, 3.6, 3.8, 4.6, 11.5];

const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

describe('8.B5: liczby kroków', () => {
  it('wynik testu = scipy (U „po krótsze” 107, U scipy 37), niezależnie od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBe(REF.u);
      expect(BEFORE.length * AFTER.length - r.statistic).toBe(REF.uScipy);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.method).toBe('exact');
    }
  });

  it('przeliczenie inną drogą: pary pętlą, rangi pętlą', () => {
    let u = 0;
    for (const b of BEFORE) for (const a of AFTER) if (a < b) u++;
    expect(u).toBe(REF.u);
    const all = [...BEFORE, ...AFTER].sort((x, y) => x - y);
    let sb = 0;
    for (const b of BEFORE) sb += all.indexOf(b) + 1;
    expect(sb).toBe(185);
    expect(sb - (12 * 13) / 2).toBe(REF.u);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(15);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('3,15 − 4,05 = −0,9 s');
    expect(text('dane')).toContain('p = 0,428');
    expect(text('pary')).toContain('12 × 12 = 144 pary');
    expect(text('pary')).toContain('107 / 144 = 0,74.');
    expect(text('rangi')).toContain('185 − 78 = 107');
    expect(text('swiat')).toContain('od 38 do 106');
    expect(text('p')).toContain('2 × 0,0225 = 0,045.');
    expect(text('p')).toContain('= 2,02,');
    expect(text('efekt')).toContain('= −0,85 s.');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('z 4,05 do 3,15 s');
    expect(q).toContain('z 4,55 do 3,84 s');
  });

  it('symulacja: 10 000 tasowań daje p bliskie dokładnemu', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeGreaterThan(0.037);
      expect(sim.pValue).toBeLessThan(0.053);
    }
  });

  it('predykcja pasa 95%: prawda trafiona, wąski pas 60–84 zawsze „daleko”', () => {
    const p = lesson.steps[idx('swiat')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_RANGE);
    const { env, states } = runSteps(lesson, 1);
    const st = states[idx('swiat')];
    expect(p.reveal([38, 106], st, env).verdict).toBe('trafione');
    expect(p.reveal([38, 106], st, env).truthText).toBe('od 38 do 106');
    for (const [lo, hi] of [[60, 84], [55, 89], [65, 79], [50, 94]]) expect(p.reveal([lo, hi], st, env).verdict, `${lo}–${hi}`).toBe('daleko');
  });
});

describe('8.B5: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: piaskownica na skrajach, pułapki przy każdym ustawieniu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    for (const n of [4, 12, 300]) for (const round of [false, true]) {
      const env = makeEnv(1, { ...defaultParams(sb.params), nBefore: n, nAfter: n === 4 ? 300 : n, round });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      const p = demo.params[0];
      const values = p.kind === 'toggle' ? [false, true] : p.values!;
      for (const v of values) {
        const env = makeEnv(1, { ...defaultParams(demo.params), [p.id]: v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${String(v)}`)).toEqual([]);
      }
    }
  });
});

describe('8.B5: pułapki i piaskownica', () => {
  it('pułapka 2: zawieszenia obniżają szansę przewagi najwyżej o 0,1, a średnia po przeskakuje przed (ziarna 1–6)', () => {
    const demo = lesson.traps[1].demo as Demo<unknown>;
    for (let seed = 1; seed <= 6; seed++) {
      const val = (hang: boolean) => {
        const env = makeEnv(seed, { hang });
        return demo.readouts!(demo.init(env), env).map((r) => r.value as number);
      };
      const [s0, , mb0, ma0] = val(false);
      const [s1, , mb1, ma1] = val(true);
      expect(s0 - s1).toBeGreaterThan(0);
      expect(s0 - s1).toBeLessThanOrEqual(0.1 + 1e-12);
      expect(s1).toBeGreaterThan(0.55);
      expect(ma0).toBeLessThan(mb0);
      expect(ma1).toBeGreaterThan(mb1);
    }
  });

  it('piaskownica: 300 + 300 sesji liczy się szybko, domyślnie dokładny rozkład', () => {
    const sb = lesson.sandbox;
    const env0 = makeEnv(1, defaultParams(sb.params));
    expect(sb.readouts!(sb.init(env0), env0).some((r) => r.label === 'wartość p (rozkład dokładny)')).toBe(true);
    const env = makeEnv(1, { ...defaultParams(sb.params), nBefore: 300, nAfter: 300 });
    const t0 = performance.now();
    const st = sb.init(env);
    sb.view(st, env);
    sb.readouts!(st, env);
    expect(performance.now() - t0).toBeLessThan(300);
  });
});

describe('8.B5: zadania', () => {
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('kolejność zadań', () => {
    expect(lesson.tasks.map((t) => t.id)).toEqual(['8.B5-z1', '8.B5-z2', '8.B5-z3', '8.B5-z4', '8.B5-z5']);
  });

  it('zadanie 1: 15 par, pomyłki 5 / 20 / 9', () => {
    const t = task<NumericTask>('8.B5-z1');
    expect(t.answer).toBe(15);
    expect(t.mistakes!.map((m) => m.value)).toEqual([5, 20, 9]);
    expect(gradeTask(t, '15').correct).toBe(true);
    expect(gradeTask(t, '5').correct).toBe(false);
    expect(richToPlain(t.explanation)).toContain('= 0,29');
  });

  it('zadanie 2: U = 75, pomyłki 130 / 20 / 25', () => {
    const t = task<NumericTask>('8.B5-z2');
    expect(t.answer).toBe(75);
    expect(t.mistakes!.map((m) => m.value)).toEqual([130, 20, 25]);
    expect(gradeTask(t, '75').correct).toBe(true);
  });

  it('zadanie 3: najmniejsze X = 1,3 na kilku ziarnach; szansa „po dłuższa” ok. 0,57', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B5-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [1, 1.1, 1.2, 1.3, 1.5].map((x) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), x });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
    }
    const env = makeEnv(1, { x: 1.3 });
    const r = t.demo.readouts!(t.demo.init(env), env);
    expect(r[0].value!).toBeGreaterThan(0.62);
    expect(r[0].value!).toBeLessThan(0.8);
    expect(r[1].value!).toBeGreaterThan(0.55);
    expect(r[1].value!).toBeLessThan(0.6);
    const t0 = performance.now();
    t.demo.init(makeEnv(99, { x: 1 }));
    expect(performance.now() - t0).toBeLessThan(300);
  });

  it('predykcja w kroku — ocena przez silnik', () => {
    const p = lesson.steps[idx('swiat')].predict as PredictTask;
    const { env, states } = runSteps(lesson, 1);
    expect(gradePredict(p, [38, 106], states[idx('swiat')], env).correct).toBe(true);
  });
});

describe('8.B5: słownik', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.B5: poprawki po recenzji', () => {
  it('pułapka 1: odczyty nie pokazują skaczących median z próby; w obu grupach ok. połowy ładowań poniżej 3 s', () => {
    const trap = lesson.traps.find((t) => t.id === 'test-median')!;
    const demo = trap.demo as Demo<unknown>;
    for (const seed of [1, 3, 5]) {
      const env = makeEnv(seed, defaultParams(demo.params));
      const s = demo.init(env);
      const r = demo.readouts!(s, env);
      expect(r.map((x) => x.label).join('|')).not.toContain('mediana po (ten świat)');
      expect(r[0].text).toBe('3,00 s');
      const m = /przed (\d+)%, po (\d+)%/.exec(r[1].text)!;
      for (const v of [Number(m[1]), Number(m[2])]) {
        expect(v).toBeGreaterThan(40);
        expect(v).toBeLessThan(60);
      }
      expect(demo.view(s, env).caption).not.toContain('mediany obu grup są takie same');
    }
    expect(trap.body).not.toContain('prawie milczy');
    expect(trap.watch).not.toContain('mediany obu grup wychodzą prawie równe');
  });

  it('krok 3: „sesje przed × (sesje przed + 1) / 2”; zadanie 1 porównuje z kartą 0,74', () => {
    const { states, env } = runSteps(lesson, 1);
    const f = lesson.steps[idx('rangi')].formulas!(states[idx('rangi') + 1], env)[0];
    expect(f.expr.map((x) => (typeof x === 'string' ? x : x.label))).toContain('(sesje przed + 1)');
    const z1 = lesson.tasks.find((t) => t.id === '8.B5-z1')!;
    expect(z1.explanation).toContain('prawie tyle co w karcie (0,74)');
  });
});
