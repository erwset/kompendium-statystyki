/**
 * Lekcja 8.D6 „Powtarzane pomiary i test Friedmana” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy / numpy (docs/specs/8.D6.md, przeliczone w Pythonie).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, TableOverlay, Task, Trap } from '../../src/engine/types';
import lesson from '../../src/lessons/8.D6/lesson';
import { TIMES } from '../../src/lessons/8.D6/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { ssTotal: 190.04625, ssSubj: 183.32625, ssCond: 5.76, ssErr: 0.96, F: 42, p: 1.2142656789015463e-6, Q: 14.25, pQ: 0.000804733010124613, sums: [23, 17, 8], groupF: 0.3281850924851979, groupP: 0.7238575302811683 };

const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const stepText = (seed: number, id: string, field: 'what' | 'why' = 'what'): string => {
  const { env, states } = runSteps(lesson, seed);
  const k = lesson.steps.findIndex((s) => s.id === id);
  return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
};
const runAction = <D>(demo: Demo<D>, env: ReturnType<typeof makeEnv>, name = 'swiaty'): D => {
  const gen = demo.actions!.find((a) => a.id === name)!.run(demo.init(env), env);
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
};
type Worlds = { worlds: Record<string, number> & { done: number } };

describe('8.D6: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.F, 8);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect([r.df, r.df2]).toEqual([2, 14]);
      expect(r.effects[0].value).toBeCloseTo(REF.ssCond / (REF.ssCond + REF.ssErr), 9);
    }
  });

  it('przeliczenie inną drogą: sumy kwadratów, F i Q z surowych danych (3 ziarna)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const rows = states[0].data.rows;
      const n = rows.length, k = rows[0].length;
      let total = 0, grand = 0;
      for (const r of rows) for (const v of r) grand += v / (n * k);
      for (const r of rows) for (const v of r) total += (v - grand) ** 2;
      let subj = 0;
      for (const r of rows) { let m = 0; for (const v of r) m += v / k; subj += k * (m - grand) ** 2; }
      let cond = 0;
      for (let j = 0; j < k; j++) { let m = 0; for (const r of rows) m += r[j] / n; cond += n * (m - grand) ** 2; }
      expect(total).toBeCloseTo(REF.ssTotal, 9);
      expect(subj).toBeCloseTo(REF.ssSubj, 9);
      expect(cond).toBeCloseTo(REF.ssCond, 9);
      const F = cond / (k - 1) / ((total - subj - cond) / ((k - 1) * (n - 1)));
      expect(states[0].result.statistic).toBeCloseTo(F, 9);
      const kf = lesson.steps.findIndex((s) => s.id === 'friedman');
      const lines = lesson.steps[kf].formulas!(states[kf + 1], env);
      expect(lines.find((f) => f.result.label === 'Q')!.result.value).toBeCloseTo(REF.Q, 9);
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
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const dane = stepText(1, 'dane');
    expect(dane).toContain('20,21 → 19,61 → 19,01 ms');
    expect(dane).toContain('F = 0,33, p = 0,724');
    expect(dane).toContain('(184,29)');
    expect(dane).toContain('wszystkie nitki opadają od buildu 1.5 do buildu 1.7, a u 7 z 8 testerów każdy kolejny build jest szybszy.');
    expect(stepText(1, 'czesci')).toContain('183,33 + 5,76 + 0,96 = 190,05');
    const f = stepText(1, 'miara-f');
    expect(f).toContain('5,76 / 2 = 2,88');
    expect(f).toContain('0,96 / 14 = 0,0686');
    expect(f).toContain('2,88 / 0,0686 = 42,0, p = 1,2 × 10⁻⁶');
    expect(f).toContain('= 0,86.');
    const fr = stepText(1, 'friedman');
    expect(fr).toContain('Rangi 3 / 2 / 1 ma 7 testerów, T2 ma 2 / 3 / 1');
    expect(fr).toContain('23 / 17 / 8');
    expect(fr).toContain('8 × 2 = 16');
    expect(fr).toContain('Stąd Q = 0,125 × 882 − 96 = 14,25.');
    expect(fr).toContain('= 12 / (8 × 3 × (3 + 1)) = 0,125');
    expect(fr).toContain('= 3 × 8 × (3 + 1) = 96.');
    expect(fr).not.toMatch(/\(testerzy|buildy \+ 1/);
    expect(fr).toContain('p = 0,0008');
    expect(stepText(1, 'zalozenia')).toContain('0,137 / 0,120 / 0,154');
    expect(stepText(1, 'swiat')).toContain('3,74');
    expect(stepText(1, 'efekt')).toContain('0,60 ms na każdy kolejny build');
    expect(stepText(1, 'odpowiedz')).toContain('p = 0,0008 (Friedman)');
  });

  it('karta testu wypełnia się krok po kroku; kolejne wiersze nie znikają', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const rows = (views[views.length - 1].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    expect(rows).toContain('F = 42,0; Q = 14,25');
    const sw = lesson.steps.findIndex((s) => s.id === 'swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('symulacja: tasowanie w wierszach nie daje F tak dużego jak nasze', () => {
    for (const seed of [1, 2]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeLessThan(0.001);
      expect(Math.max(...sim.values)).toBeLessThan(REF.F);
      const mean = sim.values.reduce((a, b) => a + b, 0) / sim.values.length;
      expect(mean).toBeGreaterThan(0.8);
      expect(mean).toBeLessThan(2);
    }
  });
});

describe('8.D6: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [1, 2]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const settings: Array<Record<string, number>> = [{ n: 4, k: 3 }, { n: 60, k: 6 }, { n: 8, k: 3, sdSubj: 5, sdNoise: 2, extra: 3 }, { n: 60, k: 3, step: -2 }];
    for (const p of settings) {
      const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), ...p });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      for (const toggles of [[false, false], [true, false], [false, true], [true, true]]) {
        const params = defaultParams(demo.params);
        demo.params.forEach((d, i) => { if (d.kind === 'toggle') params[d.id] = toggles[i] ?? false; });
        const env = makeEnv(1, params);
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${toggles}`)).toEqual([]);
      }
    }
    const t3 = task<ManipulationTask>('8.D6-z3');
    for (const v of [0, 2]) {
      const env = makeEnv(1, { extra: v });
      expect(labelProblems(t3.demo.view(t3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${v}`)).toEqual([]);
    }
  });
});

describe('8.D6: zadania', () => {
  it('zadanie 1: Q = 6,5, pomyłki, dokładne i przybliżone p w wyjaśnieniu', () => {
    const t = task<NumericTask>('8.D6-z1');
    expect(t.answer).toBeCloseTo(6.5, 9);
    expect(t.mistakes!.map((m) => m.value)).toEqual([54.5, 170]);
    expect(gradeTask(t, '6,5').correct).toBe(true);
    expect(gradeTask(t, '54,5').correct).toBe(false);
    expect(t.explanation).toContain('p = 0,039');
    expect(t.explanation.replace(/ /g, ' ')).toContain('1 296 układach');
    expect(t.explanation).toContain('p = 0,042');
  });

  it('zadanie 2: notatka ma dwa błędy i p = 0,37', () => {
    const t = task<FindErrorTask>('8.D6-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(t.segments[1].text).toContain('F = 1,08, p = 0,37');
    expect(t.segments[1].why).toContain('48 pomiarów jak od 48 osób');
  });

  it('zadanie 3: odpowiedź 1 ms na kilku ziarnach, odsetki bliskie wartościom z numpy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.D6-z3');
    for (const seed of [1, 2, 3, 4, 5]) {
      const verdicts = [0, 0.5, 1, 1.5, 2].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), extra: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const near = [0.049, 0.061, 0.078, 0.086, 0.09];
    [0, 0.5, 1, 1.5, 2].forEach((v, i) => {
      const env = makeEnv(1, { extra: v });
      const r = t.demo.readouts!(t.demo.init(env), env);
      expect(Math.abs(r[0].value! - near[i]), `F przy ${v}`).toBeLessThan(0.012);
      expect(r[1].value!, `Friedman przy ${v}`).toBeLessThan(r[0].value! + 0.012);
    });
    const env = makeEnv(1, { extra: 1 });
    expect(t.demo.readouts!(t.demo.init(env), env)[2].text).toBe('0,180 / 1,180 / 1,180');
    // krok „Założenia”: Friedman przy największej niezgodności alarmuje tylko trochę ponad 5%, F wyraźnie częściej
    const top = makeEnv(1, { extra: 2 });
    const rt = t.demo.readouts!(t.demo.init(top), top);
    expect(rt[1].value!).toBeGreaterThan(0.05);
    expect(rt[1].value!).toBeLessThan(0.075);
    expect(rt[0].value! - rt[1].value!).toBeGreaterThan(0.02);
  });

  it('zadanie 4: dobierz metodę — każdy scenariusz ma jedną odpowiedź', () => {
    const t = task<MethodTask>('8.D6-z4');
    expect(t.scenarios.map((s) => s.correct)).toEqual(['rm', 'friedman', 'anova', 'pary']);
  });
});

describe('8.D6: pułapki i piaskownica (światy)', () => {
  const trap = (id: string): Trap => lesson.traps.find((t) => t.id === id)!;

  it('pułapka 1: stała kolejność + uczenie = alarm w większości światów; losowa kolejność lub brak uczenia = ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = trap('8.D6-t1').demo!;
    for (const seed of [1, 2, 3]) {
      const run = (uczenie: boolean, losowa: boolean) => runAction(demo, makeEnv(seed, { uczenie, losowa })) as unknown as { worlds: { done: number; rm: number; friedman: number } };
      const fixed = run(true, false).worlds;
      expect(fixed.done).toBe(1000);
      expect(fixed.rm / 1000, `stała kolejność, ziarno ${seed}`).toBeGreaterThan(0.8);
      expect(fixed.friedman / 1000).toBeGreaterThan(0.65);
      for (const w of [run(true, true).worlds, run(false, false).worlds]) {
        expect(w.rm / 1000).toBeGreaterThan(0.03);
        expect(w.rm / 1000).toBeLessThan(0.075);
        expect(w.friedman / 1000).toBeLessThan(0.075);
      }
    }
  });

  it('pułapka 2: po wyrzuceniu niepełnych wierszy średnia zmiana wygląda lepiej niż wśród wszystkich (ziarna 1–20)', () => {
    const demo = trap('8.D6-t2').demo!;
    for (let seed = 1; seed <= 20; seed++) {
      const on = demo.init(makeEnv(seed, { odpadaja: true })) as { all: number[]; kept: number[] };
      const off = demo.init(makeEnv(seed, { odpadaja: false })) as { all: number[]; kept: number[] };
      const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(off.kept).toEqual(off.all);
      expect(on.kept.length).toBeLessThan(on.all.length);
      expect(mean(on.kept)).toBeLessThan(mean(on.all));
      const r = demo.readouts!(on as never, makeEnv(seed, { odpadaja: true })).map((x) => x.text);
      const num = (x: string): number => Number(x.replace(' ms', '').replace('−', '-').replace(',', '.'));
      expect(num(r[1]) - num(r[2])).toBeCloseTo(num(r[3]), 9);
    }
  });

  it('piaskownica: efekt widać w powtarzanych pomiarach, nie w grupach; niezgodność nadmuchuje F', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    const alarms = (p: Record<string, number | boolean>) => (runAction(sb, makeEnv(1, { ...defaultParams(sb.params), ...p })) as unknown as Worlds).worlds;
    const base = alarms({});
    expect(base.done).toBe(1000);
    expect(base.rm / 1000).toBeGreaterThan(0.95);
    expect(base.groups / 1000).toBeLessThan(0.2);
    const none = alarms({ step: 0 });
    expect(none.rm / 1000).toBeLessThan(0.075);
    expect(none.rm / 1000).toBeGreaterThan(0.03);
    expect(alarms({ step: 0, extra: 2 }).rm / 1000).toBeGreaterThan(0.075);
  });
});

describe('8.D6: spójność z surowymi danymi', () => {
  it('tabela w modelu to dane ze specyfikacji', () => {
    expect(TIMES.length).toBe(8);
    expect(TIMES[1]).toEqual([17.2, 17.3, 16.2]);
    expect(TIMES[7]).toEqual([24.9, 24.1, 23.9]);
  });
});
