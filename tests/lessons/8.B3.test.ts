/**
 * Lekcja 8.B3 „Test t Welcha” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.B3.md, przeliczone: stats.ttest_ind(po, przed, equal_var=False)).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson from '../../src/lessons/8.B3/lesson';
import { sheet as authorSheet } from '../../src/lessons/8.B3/sheet';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { expectArithmetic } from '../engine/sceneChecks';

describeLesson(lesson);

const WELCH = { t: -2.0924574973887435, df: 71.23739125793884, p: 0.03996127776544466, lo: -3.5151558939169734, hi: -0.08484410608302118, d: -0.4678877204190319 };

const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;

describe('8.B3: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 7, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(WELCH.t, 9);
      expect(r.df).toBeCloseTo(WELCH.df, 7);
      expect(r.pValue).toBeCloseTo(WELCH.p, 9);
      expect(r.ci!.lower).toBeCloseTo(WELCH.lo, 7);
      expect(r.ci!.upper).toBeCloseTo(WELCH.hi, 7);
      expect(r.effects[0].value).toBeCloseTo(WELCH.d, 7);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => {
      const k = lesson.steps.findIndex((s) => s.id === id);
      return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    };
    expect(text('dane')).toContain('19,1 − 20,9 = −1,8 ms');
    expect(text('szum-srednich')).toContain('= 0,51 ms');
    expect(text('szum-srednich')).toContain('= 0,70 ms');
    expect(text('szum-roznicy')).toContain('(0,256 + 0,484) = 0,860 ms');
    expect(text('sygnal')).toContain('−1,8 / 0,860 = −2,09.');
    expect(text('swiat')).toContain('71,2.');
    expect(text('swiat')).toContain('= 0,040,');
    expect(text('swiat')).toContain('1,994.');
    expect(text('efekt')).toContain('od −3,52 do −0,08 ms');
    expect(text('efekt')).toContain('= −0,47.');
  });

  it('karta testu wypełnia się krok po kroku, świat bez efektu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = lesson.steps.findIndex((s) => s.id === 'swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('symulacja: tasowanie daje p bliskie wzorowi, bootstrap — przedział bliski wzorowi', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeGreaterThan(0.03);
      expect(sim.pValue).toBeLessThan(0.052);
      expect(sim.interval!.lower).toBeGreaterThan(-3.9);
      expect(sim.interval!.lower).toBeLessThan(-3.1);
      expect(sim.interval!.upper).toBeGreaterThan(-0.5);
      expect(sim.interval!.upper).toBeLessThan(0.3);
    }
  });
});

describe('8.B3: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });
});

describe('8.B3: zadania', () => {
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('zadanie 1: t = −2,41, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.B3-z1');
    expect(t.answer).toBeCloseTo(-2.4096579867, 8);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([-1.08, -2.69, -3.12]);
    expect(gradeTask(t, '−2,41').correct).toBe(true);
  });

  it('zadanie 2: predykcja — prawda −2,52', () => {
    const t = task<PredictTask>('8.B3-z2');
    const env = makeEnv(1, {});
    const state = t.demo!.init(env);
    expect(gradePredict(t, -2.52, state, env).truthText).toBe('−2,52');
    expect(gradePredict(t, -2.09, state, env).correct).toBe(false);
  });

  it('zadanie 4: odpowiedź 10 sesji na kilku ziarnach, odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B3-z4');
    for (const seed of [1, 2, 3]) {
      const verdicts = [5, 8, 10, 15, 20, 40].map((n) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), nPo: n });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false, false]);
    }
    const env = makeEnv(1, { nPo: 40 });
    const r = t.demo.readouts!(t.demo.init(env), env);
    expect(r[0].value!).toBeGreaterThan(0.035);
    expect(r[0].value!).toBeLessThan(0.052);
  });
});

describe('8.B3: poprawki po recenzji', () => {
  it('krok 3: suma składników z tych samych zaokrągleń; krok 7: wzory z nawiasami i odchyleniem łącznym', () => {
    const { env, states } = runSteps(lesson, 1);
    const k3 = lesson.steps.findIndex((s) => s.id === 'szum-roznicy');
    expect(richToPlain(resolveText(lesson.steps[k3].why, states[k3 + 1], env))).toContain('(0,51 + 0,70 = 1,21)');
    const k7 = lesson.steps.findIndex((s) => s.id === 'efekt');
    const lines = lesson.steps[k7].formulas!(states[k7 + 1], env).map(numbersLine);
    expect(lines.join('\n')).toContain('(liczba sesji przed − 1)'.length ? '14,80' : '');
    const labels = lesson.steps[k7].formulas!(states[k7 + 1], env).flatMap((f) => [f.result.label, ...f.expr.map((x) => (typeof x === 'string' ? x : x.label))]);
    expect(labels).toContain('(liczba sesji przed − 1)');
    expect(labels).toContain('(suma liczebności − 2)');
    expect(labels).toContain('odchylenie łączne');
    expect(lines.some((l) => l.includes('pierwiastek z') && l.includes('14,80') && l.endsWith('= 3,85'))).toBe(true);
  });

  it('zadanie 5: opcja „student” mówi o tym samym błędzie standardowym (0,860)', () => {
    const t = lesson.tasks.find((x) => x.id === '8.B3-z5') as { options: Array<{ id: string; why: string }> };
    const why = t.options.find((o) => o.id === 'student')!.why;
    expect(why).toContain('0,860 ms');
    expect(why).not.toContain('gorzej');
  });

  it('piaskownica mówi o nowym losowaniu; ściąga SQL łączy klatki z sesjami', () => {
    expect(lesson.sandbox.intro).toContain('nowe sesje');
    const sql = lesson.sheet.sql!.map((q) => q.code).join('\n');
    expect(sql).toContain('JOIN `projekt.stacja.sesje`');
    expect(sql).toContain('`projekt.stacja.klatki`');
    expect(JSON.stringify(authorSheet)).not.toContain('n przed');
  });
});
