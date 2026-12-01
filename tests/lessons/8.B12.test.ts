/**
 * Lekcja 8.B12 „Test dokładny Fishera” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: fisher_exact([[1, 9], [6, 4]]), chi2_contingency, boschloo_exact([[1, 6], [9, 4]])
 * (kolumny = grupy), rzeczywiste odsetki alarmów z wyliczenia wszystkich par wyników (szansa awarii 30%).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask } from '../../src/engine/types';
import lesson from '../../src/lessons/8.B12/lesson';
import { boschlooP, effectOf, falseAlarms, lessonData } from '../../src/lessons/8.B12/model';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = {
  p: 0.057275541795665644,
  pLess: 0.028637770897832822,
  chi: 0.01907632210177841,
  bosch: 0.022779982511399236,
  ways: [286, 5005, 27027, 60060, 60060, 27027, 5005, 286],
  fisherAlpha: [0.011876875166213859, 0.024804614814240924, 0.028193676374494443, 0.03313847887698623],
  chiAlpha: [0.0371133113403923, 0.05325606475086181, 0.04836893389696349, 0.0513167713950327],
  boschAlpha: [0.0371133113403923, 0.04500923697514541],
  oneFixed10: 0.018556655670196147,
  oneAfter10: 0.0371133113403923,
  newcombe: [0.08159397542744307, 0.7459363249109721],
};
const SIZES = [10, 20, 40, 80];
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.B12: liczby', () => {
  it('wynik testu = scipy, niezależny od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.pValue).toBeCloseTo(REF.p, 12);
    }
  });

  it('Boschloo, przedział Newcombe’a i odsetki fałszywych alarmów = wyliczenie wzorcowe', () => {
    const d = lessonData();
    expect(boschlooP(d)).toBeCloseTo(REF.bosch, 5);
    const e = effectOf(d);
    expect(e.lower).toBeCloseTo(REF.newcombe[0], 9);
    expect(e.upper).toBeCloseTo(REF.newcombe[1], 9);
    expect(e.rr).toBeCloseTo(6, 12);
    expect(e.or).toBeCloseTo(13.5, 12);
    SIZES.forEach((n, i) => {
      expect(falseAlarms('fisher', n, n)).toBeCloseTo(REF.fisherAlpha[i], 9);
      expect(falseAlarms('chi', n, n)).toBeCloseTo(REF.chiAlpha[i], 9);
    });
    expect(falseAlarms('boschloo', 10, 10)).toBeCloseTo(REF.boschAlpha[0], 6);
    expect(falseAlarms('boschloo', 20, 20)).toBeCloseTo(REF.boschAlpha[1], 6);
    expect(falseAlarms('oneFixed', 10, 10)).toBeCloseTo(REF.oneFixed10, 9);
    expect(falseAlarms('oneAfter', 10, 10)).toBeCloseTo(REF.oneAfter10, 9);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/[  ]/g, ' ');
    expect(text('dane')).toContain('1 / 10 = 10%');
    expect(text('dane')).toContain('= 3,5 —');
    expect(text('tabele')).toContain('tabel jest 8,');
    expect(text('tabele')).toContain('jest 184 756.');
    expect(text('szanse')).toContain('7 × 715 = 5 005.');
    expect(text('szanse')).toContain('5 005 / 184 756 = 0,0271.');
    expect(text('p')).toContain('k = 0, 1, 6 i 7.');
    expect(text('p')).toContain('(286 + 5 005 + 5 005 + 286) / 184 756 = 10 582 / 184 756 = 0,0573.');
    expect(text('p')).toContain('0,019.');
    expect(text('efekt')).toContain('od +8 do +75 punktów');
    expect(text('efekt')).toContain('= 13,5');
    expect(text('odpowiedz')).toContain('p = 0,057 (dwustronnie)');
    expect(text('odpowiedz')).toContain('p = 0,029.');
    for (const [n, pct] of [[10, '1,19%'], [20, '2,48%'], [40, '2,82%'], [80, '3,31%']] as const) {
      const run = runSteps(lesson, 1, { n });
      const k = idx('zalozenia');
      expect(richToPlain(resolveText(lesson.steps[k].what, run.states[k + 1], run.env))).toContain(`w ${pct} przypadków`);
      const f = lesson.steps[k].formulas!(run.states[k + 1], run.env)[0];
      expect(`${f.result.label} = ${f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ')} = ${f.result.text}`)
        .toBe(`rzeczywisty odsetek fałszywych alarmów = suma szans par wyników, przy których p < 0,05 = ${pct}`);
    }
    // pułapka 2: szkoda wyboru strony po danych widoczna dopiero przy 80 sesjach (ponad obiecane 5%)
    expect(lesson.traps[1].body).toContain('(3,71% wobec 1,86%), a przy 80 sesjach na grupę już 7,16% — więcej, niż obiecane 5%.');
  });

  it('piaskownica: p z tasowań z 3 miejscami, jak w krokach', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(1, defaultParams(sb.params));
    const it0 = sb.actions![0].run(sb.init(env), env);
    let st = it0.next();
    while (!st.done) st = it0.next();
    const r = sb.readouts!(st.value, env).find((x) => x.label.startsWith('p z tasowań'))!;
    expect(r.text).toMatch(/^0,\d{3}$/);
  });

  it('symulacja: 10 000 tasowań, p bliskie dokładnemu', () => {
    for (const seed of [1, 2]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeGreaterThan(0.05);
      expect(sim.pValue).toBeLessThan(0.065);
    }
  });

  it('predykcja liczby tabel: 8 trafione, nazwane pomyłki daleko, o jeden blisko', () => {
    const p = lesson.steps[idx('tabele')].predict as PredictTask;
    const { env, states } = runSteps(lesson, 1);
    const s = states[idx('tabele')];
    expect(p.reveal(8, s, env).verdict).toBe('trafione');
    expect(p.reveal(184756, s, env).verdict).toBe('daleko');
    expect(p.reveal(11, s, env).verdict).toBe('daleko');
    expect(p.reveal(7, s, env).verdict).toBe('blisko');
  });
});

describe('8.B12: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic pod nią nie leży', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    runSteps(lesson, 1).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const variants: Array<Record<string, number>> = [{}, { kB: 0, nB: 2, kA: 0, nA: 2 }, { kB: 3, nB: 6, kA: 1, nA: 6 }, { kB: 30, nB: 60, kA: 60, nA: 60 }];
    for (const p of variants) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...p });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const t of lesson.traps) for (const n of SIZES) for (const po of [false, true]) {
      const env = makeEnv(1, { ...defaultParams(t.demo!.params), n, po });
      expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${n} ${po}`)).toEqual([]);
    }
    const z2 = task<ManipulationTask>('8.B12-z2');
    for (const n of SIZES) {
      const env = makeEnv(1, { n });
      expect(labelProblems(z2.demo.view(z2.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z2 ${n}`)).toEqual([]);
    }
  });
});

describe('8.B12: zadania', () => {
  it('zadanie 1: p = 56 / 924, pomyłki odrzucone', () => {
    const t = task<NumericTask>('8.B12-z1');
    expect(t.answer).toBeCloseTo(56 / 924, 12);
    expect(gradeTask(t, '0,0606').correct).toBe(true);
    expect(gradeTask(t, '0,061').correct).toBe(true);
    for (const wrong of ['0,0303', '0,0011', '0,0143']) expect(gradeTask(t, wrong).correct).toBe(false);
  });

  it('zadanie 2: jedyna poprawna liczebność to 20', () => {
    const t = task<ManipulationTask>('8.B12-z2');
    const ok = SIZES.map((n) => {
      const env = makeEnv(1, { n });
      return gradeManipulation(t, t.demo.init(env), env).ok;
    });
    expect(ok).toEqual([false, true, false, false]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
