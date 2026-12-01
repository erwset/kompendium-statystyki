/**
 * Lekcja 8.F3 „Test permutacyjny zależności” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z numpy/scipy (docs/specs/8.F3.md, przeliczone): eta kwadrat 0,82182, sumy 102,4664 / 124,6824,
 * Pearson −0,0074516 (p 0,9718), Spearman 0,02578 (p 0,9026), F 23,0614 (p 2,9734e−7), beta(2; 10) 95% = 0,3644.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { GRAY, PREDICT_NULL, nullVerdict, sci } from '../../src/lessons/8.F3/lesson';
import { M_VALUES, X_POS, Y_MS, etaNullPdf, kendallTau, nullMeanEta, playerRates, trapWorldPs, walkRates } from '../../src/lessons/8.F3/model';
import { Rng } from '../../src/stats/rng';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { eta: 0.8218192784226156, between: 102.4664, total: 124.6824, r: -0.007451556553542976, rho: 0.02577914773352677, F: 23.06139719121356, p: 2.973397145104111e-7 };
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

describe('8.F3: liczby kroków', () => {
  it('eta kwadrat inną drogą (pętla po odcinkach) = numpy; p wzorem = scipy; niezależnie od ziarna', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const { x, y } = states[0].data;
      let g = 0;
      for (const v of y) g += v / y.length;
      let between = 0;
      let total = 0;
      for (let s = 0; s < 5; s++) {
        const ys = y.filter((_, i) => x[i] >= 20 * s && x[i] < 20 * (s + 1));
        between += ys.length * (ys.reduce((a, b) => a + b, 0) / ys.length - g) ** 2;
      }
      for (const v of y) total += (v - g) ** 2;
      const r = states[0].result;
      expect(between).toBeCloseTo(REF.between, 9);
      expect(total).toBeCloseTo(REF.total, 9);
      expect(r.statistic).toBeCloseTo(between / total, 12);
      expect(r.statistic).toBeCloseTo(REF.eta, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.steps.find((s) => s.key === 'F')!.value as number).toBeCloseTo(REF.F, 8);
    }
  });

  it('krzywa świata bez związku: beta(2; 10), średnia 4 / 24, pole 1', () => {
    let area = 0;
    let m = 0;
    const h = 1e-4;
    for (let v = h / 2; v < 1; v += h) {
      area += etaNullPdf(v) * h;
      m += v * etaNullPdf(v) * h;
    }
    expect(area).toBeCloseTo(1, 4);
    expect(m).toBeCloseTo(4 / 24, 4);
    expect(nullMeanEta(5, 25)).toBeCloseTo(1 / 6, 12);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) {
      for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
      if (t.kind === 'liczbowe') for (const s of t.solution) found += expectArithmetic(richToPlain(s), `${t.id}: rozwiązanie`);
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    expect(GRAY).toBe('r = −0,007, p = 0,97 · rho = 0,026, p = 0,90');
    expect(whatAt('dane')).toContain('= 451,2 / 25 = 18,048 ms.');
    const m = whatAt('miara');
    expect(m).toContain('15,76; 19,04; 21,34; 17,90; 16,20 ms.');
    expect(m).toContain('= 102,47 / 124,68 = 0,822.');
    expect(whatAt('przypadek')).toContain('= 4 / 24 = 0,167.');
    const p = whatAt('wartosc-p');
    expect(p).toContain('F = 23,1, p = 3 × 10⁻⁷');
    expect(whatAt('efekt')).toContain('21,34 − 15,76 = 5,58 ms');
    expect(sci(2.97e-7)).toBe('3 × 10⁻⁷');
    expect(sci(9.7e-5)).toBe('1 × 10⁻⁴');
  });

  it('wzory p z tasowań: składniki w nawiasach (kroki 2, 5, 8)', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const words = (id: string): string[] => (lesson.steps[idx(id)].formulas?.(states[idx(id) + 1], env) ?? []).map((f) => `${f.result.label} = ${f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ')}`);
    expect(words('maszyna')).toContain('wartość p dla r z tasowań = (tasowania co najmniej tak dalekie od zera + 1) / (tasowania + 1)');
    for (const id of ['wartosc-p', 'odpowiedz']) expect(words(id)).toContain('wartość p z tasowań = (skrajne tasowania + 1) / (wszystkie tasowania + 1)');
  });

  it('piaskownica bez nieobjaśnionych liter; ściąga objaśnia tabelę-przykład', () => {
    const sb = lesson.sandbox as Demo<unknown>;
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const labels = (sb.readouts?.(sb.init(env), env) ?? []).map((r) => r.label);
    expect(labels.some((l) => l.includes('(odcinki − 1) / (sesje − 1)'))).toBe(true);
    expect(labels.some((l) => /\b[kn]\b/.test(l))).toBe(false);
    expect(lesson.sheet.sql.map((s) => s.note ?? '').join(' ')).toContain('Tabela `sesje_qa` (sesje testowe bota)');
  });

  it('symulacja: średnia ≈ 4 / 24, 95. percentyl ≈ 0,37, wynik poza histogramem prawie zawsze (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let zero = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      let s = 0;
      for (const v of sim.values) s += v;
      expect(Math.abs(s / sim.values.length - 1 / 6)).toBeLessThan(0.005);
      const sorted = Float64Array.from(sim.values).sort();
      expect(Math.abs(sorted[9500] - 0.371)).toBeLessThan(0.015);
      expect(sim.extreme).toBeLessThanOrEqual(2);
      if (sim.extreme === 0) zero++;
    }
    expect(zero).toBeGreaterThanOrEqual(4);
  });

  it('przebieg domyślny: 0 przekroczeń, p = 1 / 10 001 pokazane jako 0,0001 (nie „p = 0”)', () => {
    const { states } = runSteps(lesson, DEFAULT);
    expect(states.at(-1)!.sim!.extreme).toBe(0);
    const p = whatAt('wartosc-p');
    expect(p).toContain(`= (0 + 1) / (${fmtInt(10_000)} + 1) ≈ 0,0001.`);
    expect(p).toContain(`co najmniej tak skrajnych było 0 z ${fmtInt(10_000)}.`);
    expect(whatAt('odpowiedz')).toContain('p ≈ 0,0001 z tasowania');
  });

  it('krok 2: r z tasowań wokół zera, nasze r w środku', () => {
    const t = whatAt('maszyna');
    const m = /leży od (−?\d,\d+) do (\d,\d+)/.exec(t)!;
    const lo = Number(m[1].replace(',', '.').replace('−', '-'));
    const hi = Number(m[2].replace(',', '.'));
    expect(lo).toBeLessThan(-0.3);
    expect(hi).toBeGreaterThan(0.3);
  });
});

describe('8.F3: predykcje i zadania', () => {
  it('predykcja kroku 4: zero zawsze daleko, 0,17 trafione (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[idx('przypadek')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_NULL);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[idx('przypadek') + 1];
      expect(p.reveal(0, st, env).verdict).toBe('daleko');
      expect(p.reveal(0.17, st, env).verdict).toBe('trafione');
    }
    expect(nullVerdict(0.02, 1 / 6)).toBe('daleko');
    expect(nullVerdict(0.25, 1 / 6)).toBe('daleko');
  });

  it('zadanie 1: eta kwadrat 0,942; pomyłki 0,471 i 0,058 rozpoznane', () => {
    const z1 = task('8.F3-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(49 / 52, 10);
    expect(gradeTask(z1, '0,942').correct).toBe(true);
    expect(gradeTask(z1, '0,94').correct).toBe(true);
    expect(gradeTask(z1, '0,471').correct).toBe(false);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([expect.closeTo(24.5 / 52, 9), expect.closeTo(3 / 52, 9)]);
    expect(z1.hints[2]).toContain('2 × 24,5 = 49; całkowita = 52; eta kwadrat = 49 / 52 = 0,942.');
  });

  it('zadanie 2: korelacja z odległością od środka −0,84; błędne s1 i s3', () => {
    const z2 = task('8.F3-z2');
    expect(z2.kind).toBe('znajdz-blad');
    if (z2.kind !== 'znajdz-blad') return;
    expect(z2.segments[0].text).toContain('−0,84,');
    expect(z2.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
  });

  it('zadanie 3: odpowiedź 10 przy kilku ziarnach; tasowanie graczy trzyma ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('8.F3-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 3]) {
      for (const m of M_VALUES) {
        const env = makeEnv(seed, { m });
        expect(z3.check(z3.demo.init(env), env).ok, `ziarno ${seed}, m = ${m}`).toBe(m === 10);
      }
      const env = makeEnv(seed, { m: 10 });
      const pl = z3.demo.readouts!(z3.demo.init(env), env).find((r) => r.label.includes('graczy'))!;
      expect(pl.value!).toBeLessThan(0.08);
    }
    const r = playerRates(new Rng(77), 1500);
    expect(r.sessions[0]).toBeLessThan(0.075);
    expect(r.sessions[2]).toBeGreaterThan(0.13);
    expect(r.sessions[2]).toBeLessThan(0.2);
    expect(r.sessions[3]).toBeGreaterThan(0.23);
  });

  it('zadanie 4: (8 − 1) / (40 − 1) = 0,18; zero daleko', () => {
    const z4 = task('8.F3-z4') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    expect(z4.reveal(0.18, null, env)).toMatchObject({ truthText: '0,18', verdict: 'trafione' });
    expect(z4.reveal(0, null, env).verdict).toBe('daleko');
    expect(z4.hints[2]).toContain('= 7 / 39 = 0,179.');
  });

  it('zadanie 5: dobór miary', () => {
    const z5 = task('8.F3-z5') as MethodTask;
    expect(gradeTask(z5, { a: 'pearson', b: 'rangi', c: 'eta', d: 'mediany' }).correct).toBe(true);
    expect(gradeTask(z5, { a: 'eta', b: 'rangi', c: 'eta', d: 'mediany' }).correct).toBe(false);
  });
});

describe('8.F3: pułapki, miary i obraz', () => {
  it('miary pomocnicze: Kendall tau-b = scipy (0,00669)', () => {
    expect(kendallTau(X_POS, Y_MS)).toBeCloseTo(0.006689000620906511, 9);
  });

  it('pułapka 1: jedna miara ok. 5%, najlepsza z 4 ok. 10%, z 6 jeszcze więcej (1 500 światów)', () => {
    const rng = new Rng(5);
    let one = 0;
    let four = 0;
    let six = 0;
    const W = 1500;
    for (let i = 0; i < W; i++) {
      const ps = trapWorldPs(rng);
      if (ps[3] < 0.05) one++;
      if (Math.min(...ps.slice(0, 4)) < 0.05) four++;
      if (Math.min(...ps) < 0.05) six++;
    }
    expect(one / W).toBeGreaterThan(0.03);
    expect(one / W).toBeLessThan(0.07);
    expect(four / W).toBeGreaterThan(0.07);
    expect(four / W).toBeLessThan(0.13);
    expect(six / W).toBeGreaterThan(four / W);
  });

  it('pułapka 2: dryfy alarmują często, zmiany dzień do dnia — rzadko (400 par)', () => {
    const r = walkRates(new Rng(9), 400);
    expect(r.levels).toBeGreaterThan(0.55);
    expect(r.changes).toBeLessThan(0.09);
  });

  it('układ karty: nic pod nakładką (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {}))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica (po tasowaniu), pułapki, zadanie 3', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox as Demo<unknown>;
    const variants: Array<Record<string, number | string>> = [{}, { n: 10, miara: 'med', ksztalt: 'skok' }, { n: 200, miara: 'r', ksztalt: 'prosta', sila: 6 }, { miara: 'abs', m: 20, k: 10 }, { miara: 'tau', ksztalt: 'dwa', sila: 0 }];
    for (const params of variants) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), ...params, tasowania: 1000 });
      let st = sb.init(env);
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
      const gen = sb.actions![0].run(st, env);
      for (let r = gen.next(); ; r = gen.next()) if (r.done) { st = r.value; break; }
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, `${JSON.stringify(params)} po tasowaniu`)).toEqual([]);
      for (const r of sb.readouts!(st, env)) expect(r.text).not.toContain('NaN');
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      const toggles = demo.params.map((p) => p.id);
      for (let mask = 0; mask < 2 ** toggles.length; mask++) {
        const env = makeEnv(DEFAULT, Object.fromEntries(toggles.map((id, i) => [id, (mask >> i) % 2 === 1])));
        let st = demo.init(env);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${mask}`)).toEqual([]);
        const gen = demo.actions![0].run(st, env);
        for (let r = gen.next(); ; r = gen.next()) if (r.done) { st = r.value; break; }
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${mask} po akcji`)).toEqual([]);
      }
    }
    const z3 = task('8.F3-z3') as ManipulationTask;
    for (const m of M_VALUES) {
      const env = makeEnv(DEFAULT, { m });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3/${m}`)).toEqual([]);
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
    for (const t of lesson.traps) texts.push(t.body);
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
