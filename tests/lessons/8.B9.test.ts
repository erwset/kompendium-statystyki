/**
 * Lekcja 8.B9 „Test dla percentyli” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Prawda świata przeliczona w Pythonie (scipy, mieszanka 25/45/30% × 25/20/16 ms, szum 2 ms; słaby sprzęt +2,5 ms):
 * mediana 19,804 → 19,815; średnia 20,050 → 20,675; p95 26,689 → 29,183; odsetek > 27 ms 3,98% → 14,98%.
 * Zadanie 1: miejsce 47,55, p95 26,35 i 28,88, różnica 2,53.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { quantileRegression } from '../../src/stats/models';
import { Rng } from '../../src/stats/rng';
import lesson, { PREDICT_ID } from '../../src/lessons/8.B9/lesson';
import { TRUTH, bootPct, clusterRatesFor, excludesZero, pctInterval, tailRatesFor } from '../../src/lessons/8.B9/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const p95 = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * 0.95;
  const k = Math.floor(pos);
  return s[k] + (pos - k) * (s[k + 1] - s[k]);
};

describe('8.B9: liczby', () => {
  it('prawda świata = Python', () => {
    expect(TRUTH.before.median).toBeCloseTo(19.804, 3);
    expect(TRUTH.after.median).toBeCloseTo(19.815, 3);
    expect(TRUTH.before.mean).toBeCloseTo(20.05, 9);
    expect(TRUTH.after.mean).toBeCloseTo(20.675, 9);
    expect(TRUTH.before.p95).toBeCloseTo(26.689, 3);
    expect(TRUTH.after.p95).toBeCloseTo(29.183, 3);
    expect(TRUTH.before.above).toBeCloseTo(0.0398, 4);
    expect(TRUTH.after.above).toBeCloseTo(0.1498, 4);
  });

  it('wynik karty: różnica p95 przeliczona inną drogą (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const { data, result } = states[0];
      expect(data.before.length).toBe(200);
      const r2 = (x: number): number => Math.round(Math.round(x * 1000) / 10) / 100;
      expect(result.statistic).toBeCloseTo(r2(r2(p95(data.after)) - r2(p95(data.before))), 9);
      expect(Math.abs(result.statistic - (p95(data.after) - p95(data.before)))).toBeLessThan(0.0101);
    }
  });

  it('szybki bootstrap percentyla ma ten sam rozkład co losowanie ze zwracaniem', () => {
    const rng = new Rng(5);
    const data = Array.from({ length: 200 }, () => Math.round((20 + 3 * rng.normal()) * 10) / 10).sort((a, b) => a - b);
    const B = 6000;
    const fast: number[] = [];
    const slow: number[] = [];
    for (let r = 0; r < B; r++) {
      fast.push(bootPct(data, 95, rng));
      slow.push(p95(Array.from({ length: 200 }, () => data[rng.int(0, 199)])));
    }
    const ms = (xs: number[]): [number, number] => {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return [m, Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1))];
    };
    const [mf, sf] = ms(fast);
    const [mn, sn] = ms(slow);
    expect(Math.abs(mf - mn)).toBeLessThan(4 * Math.hypot(sf, sn) / Math.sqrt(B));
    expect(sf / sn).toBeGreaterThan(0.93);
    expect(sf / sn).toBeLessThan(1.07);
  });

  it('excludesZero zgadza się z przedziałem percentylowym', () => {
    const rng = new Rng(9);
    for (let t = 0; t < 400; t++) {
      const shift = rng.normal(0, 2);
      const d = Float64Array.from({ length: 400 }, () => Math.round((shift + rng.normal()) * 4) / 4);
      const iv = pctInterval(d);
      expect(excludesZero(d), `próba ${t}`).toBe(iv.lower > 0 || iv.upper < 0);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5 i domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3, 4, 5, DEFAULT]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(60);
  });

  it('przebieg domyślny: przedział bez zera, Welch p > 0,05, mediana < 0,5 ms, tasowanie p < 0,01', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const last = states[states.length - 1];
    const r = last.result;
    const step = (k: string): number => r.steps.find((s) => s.key === k)!.value as number;
    expect(r.ci!.lower).toBeGreaterThan(0);
    expect(step('welchP')).toBeGreaterThan(0.05);
    expect(Math.abs(step('medianAfter') - step('medianBefore'))).toBeLessThan(0.5);
    expect(last.sim!.pValue).toBeLessThan(0.01);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('miara')).toContain('1 + 199 × 0,95 = 190,05');
    expect(text('test')).toContain('poza przedziałem');
    expect(text('odpowiedz')).toMatch(/^Tak: p95 sesji wzrosło/);
    expect(text('odpowiedz')).toContain('Welch jej nie potwierdza');
    // interpolacja w kroku „miara” ma sens tylko, gdy 190. i 191. sesja się różnią (w obu grupach)
    const { before, after } = states[0].data;
    for (const xs of [before, after]) {
      const sorted = [...xs].sort((a, b) => a - b);
      expect(sorted[190]).not.toBe(sorted[189]);
    }
    expect(text('miara')).not.toContain('× 0,0 =');
  });

  it('zapis p: nigdy dwa znaki relacji naraz; przy p < 0,001 rachunek kończy się liczbą', () => {
    for (const seed of [DEFAULT, 2, 3]) {
      const { states, env } = runSteps(lesson, seed);
      const last = states[states.length - 1];
      const all = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env))).join(' | ');
      expect(all).not.toMatch(/[=≈] *[<≤]/);
      const tas = richToPlain(resolveText(lesson.steps[idx('tasowanie')].what, states[idx('tasowanie') + 1], env));
      if (last.sim!.pValue < 0.001) expect(tas).toMatch(/≈ 0,000\d+, czyli p < 0,001\./);
      else expect(tas).toMatch(/≈ 0,\d{3}\.$/);
    }
    const st = lesson.sandbox.init(makeEnv(DEFAULT, defaultParams(lesson.sandbox.params)));
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    for (const r of lesson.sandbox.readouts!(st, env)) expect(r.text, r.label).not.toMatch(/[=≈] *[<≤]/);
  });

  it('predykcja p95: komentarz nazywa to, co użytkownik naprawdę odpowiedział', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const p = lesson.steps[idx('dane')].predict as PredictTask;
    const st = states[1];
    const r = st.result;
    const step = (k: string): number => r.steps.find((s) => s.key === k)!.value as number;
    const medDiff = Math.round((step('medianAfter') - step('medianBefore')) * 100) / 100;
    const meanDiff = Math.round((step('meanAfter') - step('meanBefore')) * 100) / 100;
    expect(p.reveal(meanDiff, st, env).comment).toMatch(/^To mniej więcej zmiana średniej/);
    expect(p.reveal(medDiff, st, env).comment).toMatch(/^To mniej więcej zmiana mediany/);
    for (const a of [-3, 1.5]) expect(p.reveal(a, st, env).comment, String(a)).toMatch(/^Za mało/);
  });

  it('regresja kwantylowa: współczynnik ze 190. sesji jest rozwiązaniem modelu (ta sama najmniejsza strata)', () => {
    const { states } = runSteps(lesson, DEFAULT);
    const { before, after } = states[0].data;
    const y = [...before, ...after];
    const build = [...before.map(() => 0), ...after.map(() => 1)];
    const fit = quantileRegression([build], y, 0.95);
    const sb = [...before].sort((a, b) => a - b);
    const sa = [...after].sort((a, b) => a - b);
    const loss = (b0: number, b1: number): number => y.reduce((s, v, i) => {
      const e = v - (b0 + b1 * build[i]);
      return s + (e >= 0 ? 0.95 * e : -0.05 * e);
    }, 0);
    // przy 200 × 0,95 całkowitym rozwiązanie nie jest jednoznaczne: 190. sesja ma tę samą (najmniejszą) stratę co wynik modelu
    expect(loss(sb[189], sa[189] - sb[189])).toBeCloseTo(fit.loss, 6);
    expect(Math.abs(fit.coefficients[1] - (sa[189] - sb[189]))).toBeLessThan(0.5);
  });

  it('typowa pomyłka (zmiana średniej) nigdy nie jest „blisko” (ziarna 1–20)', () => {
    const p = lesson.steps[idx('dane')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_ID);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[1];
      const r = st.result;
      const step = (k: string): number => r.steps.find((s) => s.key === k)!.value as number;
      const meanDiff = Math.round((step('meanAfter') - step('meanBefore')) * 100) / 100;
      if (Math.abs(meanDiff - r.statistic) > 0.3) expect(p.reveal(meanDiff, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
    }
  });
});

describe('8.B9: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const variants: Array<Record<string, number | boolean>> = [{}, { percentyl: 99, nPrzed: 30, nPo: 30 }, { klatki: 20, poKlatkach: true }, { slaby: -2, wszyscy: 2 }];
    for (const params of variants) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), ...params });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      const variants = trap.id === 'p99-mala-proba' ? [95, 99].flatMap((p) => [30, 60, 200].map((n) => ({ percentyl: p, n }))) : [{ poKlatkach: true }, { poKlatkach: false }];
      for (const v of variants) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(v)}`)).toEqual([]);
      }
    }
  });

  it('piaskownica przy ustawieniach domyślnych = kroki (różnica, przedział, p z tasowań)', () => {
    const { states } = runSteps(lesson, DEFAULT);
    const last = states[states.length - 1];
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const s = lesson.sandbox.init(env) as { observed: number; lower: number; upper: number; pPerm: number };
    expect(s.observed).toBe(last.result.statistic);
    expect(s.lower).toBeCloseTo(last.result.ci!.lower, 12);
    expect(s.upper).toBeCloseTo(last.result.ci!.upper, 12);
    expect(s.pPerm).toBeCloseTo(last.sim!.pValue, 12);
  });
});

describe('8.B9: pułapki i zadania', () => {
  it('pułapka 2: losowanie klatek alarmuje wielokrotnie częściej niż losowanie sesji', () => {
    for (const seed of [DEFAULT, 2]) {
      const r = clusterRatesFor(makeEnv(seed, {}));
      expect(r.frames).toBeGreaterThan(0.35);
      expect(r.sessions).toBeLessThan(0.15);
    }
  });

  it('pułapka 1: p95 blisko 5% przy każdej liczebności, p99 za często przy 30 i 60 sesjach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = tailRatesFor(makeEnv(DEFAULT, {}));
    for (const v of r.p95) expect(v).toBeLessThan(0.075);
    expect(r.p99[0]).toBeGreaterThan(0.08);
    expect(r.p99[1]).toBeGreaterThan(0.08);
  });

  it('zadanie 1: 2,53 ms, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.B9-z1');
    expect(t.answer).toBeCloseTo(2.53, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([2.5, 2.2, 2.8]);
    expect(gradeTask(t, '2,53 ms').correct).toBe(true);
    expect(gradeTask(t, '2,5').correct).toBe(false);
    expect(t.prompt).toContain('Podaj wynik z dwoma miejscami po przecinku.');
    expect(t.prompt).toContain('po: 26,3; 27,1; 28,0; 29,6; 31,2; 33,0 ms');
    expect(t.solution!.join(' ')).toContain('Po: 28,0 + 0,55 × (29,6 − 28,0) = 28,88 ms.');
  });

  it('zadanie 3: odpowiedź 60 sesji na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B9-z3');
    for (const seed of [DEFAULT, 2, 9]) {
      const verdicts = [30, 60, 100, 150, 200].map((n) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), n });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}: ${JSON.stringify(tailRatesFor(makeEnv(seed, {})))}`).toEqual([false, true, false, false, false]);
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(tr.body, tr.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
