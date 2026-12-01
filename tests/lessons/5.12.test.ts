import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_ARENA, type State } from '../../src/lessons/5.12/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { anchorCutoff, anchorInspection, anchorLogLoss, anchorSelf, anchorSurvivor, TRUE_MEAN } from '../../src/lessons/5.12/model';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ARENA]: 30 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sandboxView = (p: Record<string, unknown>, seed = DEFAULT): SceneSpec => {
  const env = makeEnv(seed, p as never);
  return lesson.sandbox.view(lesson.sandbox.init(env), env);
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readout = (demo: Demo<any>, p: Record<string, unknown>, label: string, seed = DEFAULT): number => {
  const env = makeEnv(seed, p as never), d = demo.init(env);
  return demo.readouts!(d, env).find((r: { label: string }) => r.label === label)!.value!;
};

describe('liczby', () => {
  it('kotwice z rozkładu zgodne ze scipy (lognormalny, mediana 12, σ 0,9)', () => {
    expect(TRUE_MEAN).toBeCloseTo(17.9916, 3);
    expect(anchorSurvivor().share).toBeCloseTo(0.402091, 4);
    expect(anchorSurvivor().mean).toBeCloseTo(33.2376, 2);
    expect(anchorSelf().share).toBeCloseTo(0.217638, 4);
    expect(anchorSelf().mean).toBeCloseTo(32.2143, 2);
    const c = anchorCutoff();
    expect(c.keptShare).toBeCloseTo(0.719406, 4);
    expect(c.truncMean).toBeCloseTo(11.9775, 2);
    expect(c.censMean).toBeCloseTo(12.7240, 2);
    expect(anchorCutoff(600).truncMean).toBeCloseTo(17.2991, 2);
    expect(anchorInspection()).toBeCloseTo(40.4435, 3);
    expect(anchorLogLoss()).toBeCloseTo(303 / 8788, 9);
  });

  it('przeliczenie inną drogą (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const day = states[1].day;
      let s15 = 0, n15 = 0, sum = 0, sq = 0, strong = 0, strongCrash = 0;
      for (let i = 0; i < day.dur.length; i++) {
        const d = day.dur[i];
        sum += d; sq += d * d;
        if (d >= 15) { s15 += d; n15++; }
        if (day.hw[i] === 2) { strong++; strongCrash += day.crash[i]; }
      }
      const surv = formulasAt(idx('przezywalnosc'), states, env);
      expect(surv[1].result.value).toBeCloseTo(s15 / n15, 3);
      expect(surv[0].result.value).toBeCloseTo(n15 / day.dur.length, 9);
      expect(formulasAt(idx('inspekcja'), states, env)[0].result.value).toBeCloseTo(sq / sum, 3);
      expect(formulasAt(idx('wygodna'), states, env)[0].result.value).toBeCloseTo(strongCrash / strong, 9);
      expect(strong).toBe(3000);
      expect(formulasAt(idx('prawda'), states, env)[0].result.value).toBeCloseTo(sum / day.dur.length, 3);
    }
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–20, oba tryby)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const tryb of ['obciecie', 'cenzura']) {
        const { states, env } = runSteps(lesson, seed, { tryb }, ANSWERS);
        let found = 0;
        lesson.steps.forEach((step, k) => {
          for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
          found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        });
        expect(found).toBeGreaterThan(10);
      }
    }
  });

  it('przebieg domyślny: wyniki ziarna blisko kotwic', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const at = (id: string, j: number): number => formulasAt(idx(id), states, env)[j].result.value;
    expect(at('prawda', 0).toFixed(1)).toBe(TRUE_MEAN.toFixed(1));
    expect(Math.abs(at('przezywalnosc', 1) - anchorSurvivor().mean)).toBeLessThan(0.4);
    expect(Math.abs(at('samodobor', 1) - anchorSelf().mean)).toBeLessThan(0.6);
    expect(Math.abs(at('obciecie', 1) - anchorCutoff().truncMean)).toBeLessThan(0.15);
    expect(Math.abs(at('inspekcja', 1) - anchorInspection())).toBeLessThan(1.2);
    expect(Math.abs(at('logi', 1) - anchorLogLoss())).toBeLessThan(0.002);
    const ce = runSteps(lesson, DEFAULT, { tryb: 'cenzura' }, ANSWERS);
    expect(formulasAt(idx('obciecie'), ce.states, ce.env)[1].result.text).toBe('12,7');
  });
});

describe('predykcje i zadania', () => {
  it('pomyłka „jak średnia dnia” nigdy nie jest „blisko” (ziarna 1–20)', () => {
    const p = lesson.steps[idx('przezywalnosc')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('przezywalnosc') + 1];
      for (const g of [16, 18, 20]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
      const seen = formulasAt(idx('przezywalnosc'), states, env)[1].result.value;
      expect(p.reveal(Math.round(seen), st, env).verdict).toBe('trafione');
    }
  });

  it('zadanie z eksportem: 12 min zawsze „daleko”, prawda ok. 17 min (ziarna 1–20)', () => {
    const z3 = task('5.12-z3') as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {}), st = z3.demo!.init(env);
      expect(z3.reveal(12, st, env).verdict).toBe('daleko');
      expect(z3.reveal(12.5, st, env).verdict).toBe('daleko');
      const truth = Number(z3.reveal(15, st, env).truthText.replace(',', '.').replace(' min', ''));
      expect(Math.abs(truth - anchorCutoff(600).truncMean)).toBeLessThan(0.5);
    }
  });

  it('zadanie z eksportem: komentarz według kierunku pomyłki (ziarna 1–20)', () => {
    const z3 = task('5.12-z3') as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {}), st = z3.demo!.init(env);
      const high = z3.reveal(20, st, env), low = z3.reveal(12, st, env);
      expect(high.verdict).not.toBe('trafione');
      expect(high.comment).toMatch(/^Za dużo: obcięcie zawsze wyrzuca akurat długie sesje/);
      expect(low.comment).toMatch(/^Obcięcie nie zaniża średniej zawsze o tyle samo/);
    }
  });

  it('teksty po recenzji: inspekcja mierzy pełną długość, krok 8 zgodny z pytaniem', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('inspekcja');
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(what).toContain('odczytujemy z tabeli jej pełną długość');
    expect(what).not.toMatch(/pytamy zastanego|z odpowiedzi/);
    const labels = (lesson.steps[k].formulas?.(states[k + 1], env) ?? []).map((f) => f.result.label);
    expect(labels).toContain('średnia długość trafionych sesji [min]');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('„sesje graczy obecnych w Stacji w południe trwają średnio');
    const last = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
    expect(last).toContain('„wyraźnie dłużej” w Arenie (z rozkładu 33,2 min) — przeżywalność');
    expect((task('5.12-z4') as ChoiceTask).prompt).not.toContain('już masz');
  });

  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z2 = task('5.12-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(757.5 / 9242.5 * 100, 9);
    expect(gradeTask(z2, '8,2%').correct).toBe(true);
    expect(gradeTask(z2, '8,2').correct).toBe(true);
    expect(gradeTask(z2, '7,6').correct).toBe(false);
    expect(gradeTask(z2, '15,15').correct).toBe(false);
    const z1 = task('5.12-z1') as MethodTask;
    expect(z1.options).toHaveLength(7);
    expect(new Set(z1.scenarios.map((s) => s.correct)).has('obciecie')).toBe(false);
    expect((task('5.12-z4') as ChoiceTask).options.filter((o) => o.correct).map((o) => o.id)).toEqual(['inspekcja']);
    expect((task('5.12-z5') as FindErrorTask).segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  });
});

describe('piaskownica i pułapki', () => {
  it('eksport 600 min: obcięcie i cenzurowanie prawie znikają; nachylenie 0: samodobór bez przesunięcia', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const mech of ['obciecie', 'cenzura']) {
        const shift = readout(lesson.sandbox, { mech, eksport: 600 }, 'w tabeli: średnia długość', seed) - readout(lesson.sandbox, { mech, eksport: 600 }, 'prawda: średnia długość', seed);
        expect(shift).toBeLessThan(0);
        expect(shift).toBeGreaterThan(-1);
      }
      const p0 = { mech: 'samodobor', nachylenie: 0 };
      const shift0 = readout(lesson.sandbox, p0, 'w tabeli: średnia długość', seed) - readout(lesson.sandbox, p0, 'prawda: średnia długość', seed);
      expect(Math.abs(shift0)).toBeLessThan(1.5);
      expect(Math.abs(readout(lesson.sandbox, p0, 'sesje w tabeli', seed) - 0.2)).toBeLessThan(0.015);
    }
  });

  it('pułapka 1: przy 30 dniach kropki skupione przy 3,45%, prawda daleko', () => {
    const demo = lesson.traps[0].demo!;
    for (const seed of [DEFAULT, 2, 12345]) {
      const env1 = makeEnv(seed, { dni: 1 }), env30 = makeEnv(seed, { dni: 30 });
      const s1 = demo.init(env1) as { shares: number[] }, s30 = demo.init(env30) as { shares: number[] };
      const range = (xs: number[]): number => Math.max(...xs) - Math.min(...xs);
      expect(range(s30.shares)).toBeLessThan(range(s1.shares));
      expect(Math.abs(s30.shares.reduce((a, b) => a + b, 0) / s30.shares.length - anchorLogLoss())).toBeLessThan(0.001);
    }
  });

  it('pułapka 2: usunięcie uciętych obniża średnią i zabiera ok. 28% danych', () => {
    const demo = lesson.traps[1].demo!;
    for (const seed of [DEFAULT, 2, 12345]) {
      const keep = readout(demo, { usun: false }, 'w tabeli: średnia długość', seed), drop = readout(demo, { usun: true }, 'w tabeli: średnia długość', seed);
      expect(drop).toBeLessThan(keep);
      expect(Math.abs(readout(demo, { usun: true }, 'sesje w tabeli', seed) / 10000 - 0.719)).toBeLessThan(0.015);
    }
  });
});

describe('sceny', () => {
  it('podpisy w kadrze: kroki (3 ziarna, oba tryby), piaskownica, pułapki, zadania', () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const tryb of ['obciecie', 'cenzura'])
      runSteps(lesson, seed, { tryb }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${tryb}/${i}`)).toEqual([]));
    const mechs = ['logi', 'przezywalnosc', 'samodobor', 'obciecie', 'cenzura', 'inspekcja', 'wygodna'];
    const extremes = [{}, { strata: 0, brama: 0, nachylenie: 0, eksport: 10, chwile: 60, klasa: '0' }, { strata: 100, brama: 30, nachylenie: 3, eksport: 600, chwile: 5000, klasa: '2', dwa: true }];
    for (const mech of mechs) for (const ex of extremes)
      expect(labelProblems(sandboxView({ mech, ...ex }), AREA.piaskownica.W, AREA.piaskownica.H, `${mech} ${JSON.stringify(ex)}`)).toEqual([]);
    const [t1, t2] = lesson.traps;
    const titleOf = (v: SceneSpec): string => JSON.stringify(v).replace(/ /g, ' ');
    expect(titleOf(t1.demo!.view(t1.demo!.init(makeEnv(DEFAULT, { dni: 1 })), makeEnv(DEFAULT, { dni: 1 })))).toContain('24 okresy, każdy: 1 dzień');
    expect(titleOf(t1.demo!.view(t1.demo!.init(makeEnv(DEFAULT, { dni: 30 })), makeEnv(DEFAULT, { dni: 30 })))).toContain('24 okresy, każdy: 30 dni');
    for (const dni of [1, 30]) { const env = makeEnv(DEFAULT, { dni }); expect(labelProblems(t1.demo!.view(t1.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `dni ${dni}`)).toEqual([]); }
    for (const usun of [false, true]) { const env = makeEnv(DEFAULT, { usun }); expect(labelProblems(t2.demo!.view(t2.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `usun ${usun}`)).toEqual([]); }
    const z3 = task('5.12-z3') as PredictTask, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('naprawa przeżywalności (chwila odniesienia)', () => {
  it('z5 i krok „przezywalnosc”: podział według stanu w chwili odniesienia, z zastrzeżeniem o samodoborze', () => {
    const z5 = task('5.12-z5') as FindErrorTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('przezywalnosc');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    for (const text of [z5.correctReasoning, why]) {
      expect(text).toContain('30. minut');
      expect(text).toMatch(/samodobór/i);
      expect(text).not.toContain('Dopiero taka różnica');
    }
  });
});
