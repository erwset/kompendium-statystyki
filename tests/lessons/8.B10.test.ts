/**
 * Lekcja 8.B10 „Test dwóch odsetków” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (przeliczone: wzór z wspólnym odsetkiem + norm.sf; Fisher: stats.fisher_exact).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask } from '../../src/engine/types';
import lesson, { PREDICT_OVERLAP } from '../../src/lessons/8.B10/lesson';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { z: 2.3032671985243955, p: 0.021263813992837798, se0: 0.008683317338436964, seDiff: 0.008679477710861024, lo: 0.29885362820942574, hi: 3.701146371790578, fisher: 0.02347346026527763 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

describe('8.B10: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.z, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3, oba położenia przełącznika)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3]) {
      for (const caly of [false, true]) {
        const { env, states } = runSteps(lesson, seed, { caly });
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
          for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
        });
      }
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, { caly: true });
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/ /g, ' ');
    expect(text('dane')).toContain('420 / 3 000 = 14,0%');
    expect(text('dane')).toContain('360 / 3 000 = 12,0%');
    expect(text('przedzialy')).toContain('przed 12,80 … 15,29%, po 10,89 … 13,21%');
    expect(text('przedzialy')).toContain('od 12,80 do 13,21%');
    expect(text('swiat')).toContain('780 / 6 000 = 0,13');
    expect(text('swiat')).toContain('= 0,00868,');
    expect(text('miara')).toContain('0,020 / 0,00868 = 2,30.');
    expect(text('miara')).toContain('p = 0,021.');
    expect(text('efekt')).toContain('od +0,30 do +3,70 punktu procentowego');
    expect(text('efekt')).toContain('= 0,86,');
    expect(text('efekt')).toContain('= 50.');
    expect(text('zalozenia')).toContain('z 15,15 do 13,15%');
    expect(text('zalozenia')).toContain('o 2,0 punktu procentowego');
  });

  it('przedział i test liczą błąd inaczej (dane lekcji i zadanie 1)', () => {
    const t1 = task<NumericTask>('8.B10-z1');
    expect(t1.answer).toBeCloseTo(2, 9);
    expect(t1.mistakes![0].value).toBeCloseTo(0.08 / 0.0397994974842648, 9);
    expect(REF.se0).not.toBeCloseTo(REF.seDiff, 7);
  });

  it('symulacja: tasowanie daje p bliskie Fisherowi', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(2000);
      expect(Math.abs(sim.pValue - REF.fisher)).toBeLessThan(0.012);
    }
  });

  it('predykcja kroku 2: prawda „tak”, typowa pomyłka „nie” — daleko', () => {
    const p = lesson.steps[idx('przedzialy')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_OVERLAP);
    const { env, states } = runSteps(lesson, 1);
    const st = states[idx('miara') + 1];
    expect(p.reveal('tak', st, env).verdict).toBe('trafione');
    expect(p.reveal('nie', st, env).verdict).toBe('daleko');
  });
});

describe('8.B10: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [1, 2]) for (const caly of [false, true]) expect(cardLayoutProblems(lesson, makeEnv(seed, { caly })), `ziarno ${seed}, ${caly}`).toEqual([]);
  });

  it('piaskownica na skrajach, pułapki, sceny zadań', () => {
    const sb = lesson.sandbox;
    const corners = [
      { nB: 50, nA: 20000, pB: 1, pA: 40, m: 30, rho: 0.5, strong: 20 },
      { nB: 20000, nA: 50, pB: 40, pA: 1, m: 1, rho: 0, strong: 50 },
      { nB: 3000, nA: 3000, pB: 14, pA: 12, m: 1, rho: 0.2, strong: 30 },
    ];
    for (const c of corners) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...c });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]);
      for (const r of sb.readouts!(sb.init(env), env)) expect(r.text).not.toMatch(/NaN|Infinity/);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const p = d.params[0];
      const values = p.kind === 'toggle' ? [false, true] : (p.values ?? [p.default]);
      for (const v of values) {
        const env = makeEnv(1, { ...defaultParams(d.params), [p.id]: v });
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v}`)).toEqual([]);
      }
    }
    const z2 = task<PredictTask>('8.B10-z2');
    for (const n of [500, 10000]) {
      const env = makeEnv(1, { n });
      expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `z2 ${n}`)).toEqual([]);
    }
  });

  it('pułapka 1: przy 3 000 sesji wąsy zachodzą, a przedział omija zero', () => {
    const d = lesson.traps[0].demo!;
    const env = makeEnv(1, { n: 3000 });
    const texts = d.readouts!(d.init(env), env).map((r) => r.text);
    expect(texts).toContain('zachodzą');
    expect(texts).toContain('omija zero');
  });
});

describe('8.B10: zadania', () => {
  it('zadanie 1: z = 2,0; pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.B10-z1');
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([2.01, 0.08, 1.41, 16]);
    expect(gradeTask(t, '2').correct).toBe(true);
    expect(gradeTask(t, '2,01').correct).toBe(false);
    expect(gradeTask(t, '0,08').correct).toBe(false);
  });

  it('zadanie 2: prawda 2 171 sesji, odpowiedź z wąsów — daleko', () => {
    const t = task<PredictTask>('8.B10-z2');
    const env = makeEnv(1, { n: 500 });
    const st = t.demo!.init(env);
    expect(gradePredict(t, 2171, st, env).truthText.replace(/ /g, ' ')).toBe('2 171 sesji');
    expect(t.reveal(2171, st, env).verdict).toBe('trafione');
    expect(t.reveal(4337, st, env).verdict).toBe('daleko');
    expect(t.reveal(4300, st, env).verdict).toBe('daleko');
    // wąsy Wilsona (rysowane w lekcji) rozłączają się od 4 345 sesji (Python, scipy), nie od 4 337 z przybliżenia Walda
    expect(t.explanation.replace(/[\u00a0\u202f]/g, ' ')).toContain('przy ok. 4 345');
    expect(t.reveal(4345, st, env).verdict).toBe('daleko');
    // pułapki stoją przed zadaniami: pułapka 1 nie zdradza odpowiedzi ani nazwanej pomyłki zadania 2
    const body = lesson.traps[0].body.replace(/[\u00a0\u202f]/g, ' ');
    expect(body).not.toContain('2 171');
    expect(body).not.toContain('4 345');
    expect(body).not.toContain('4 337');
  });

  it('wzory słowne z nawiasami: (1 − wspólny odsetek) i (odsetek przed − odsetek po)', () => {
    const { env, states } = runSteps(lesson, 1);
    const all = lesson.steps.flatMap((s, k) => (s.formulas?.(states[k + 1], env) ?? []).map((f) => {
      const labels = f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ');
      const values = f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ');
      return `${f.result.label} = ${labels} = ${values} = ${f.result.text}`.replace(/[\u00a0\u202f]/g, ' ');
    }));
    expect(all.some((t) => t.includes('wspólny odsetek × (1 − wspólny odsetek ) × (1 /') && t.includes('0,13 × (1 − 0,13 ) × (1 /'))).toBe(true);
    expect(all.some((t) => t.startsWith('z = ( odsetek przed − odsetek po ) / błąd standardowy') && t.includes('( 0,140 − 0,120 ) / 0,00868 = 2,30'))).toBe(true);
    const efekt = richToPlain(resolveText(lesson.steps[idx('efekt')].what, states[idx('efekt') + 1], env));
    expect(efekt).toContain('(0,8679 wobec 0,8683)');
  });

  it('zadanie 3: odpowiedź 10 sesji na gracza na kilku ziarnach; odsetki rosną z liczbą sesji', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B10-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [1, 2, 5, 10, 30].map((m) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), m });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
    }
    const env = makeEnv(1, { m: 1 });
    const rates = (t.demo.init(env) as { rates: number[] }).rates;
    expect(rates[0]).toBeGreaterThan(0.035);
    expect(rates[0]).toBeLessThan(0.065);
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThan(rates[i - 1]);
    const t0 = performance.now();
    t.demo.init(makeEnv(99, { m: 1 }));
    expect(performance.now() - t0).toBeLessThan(300);
  });
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, 1, { caly: true });
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
