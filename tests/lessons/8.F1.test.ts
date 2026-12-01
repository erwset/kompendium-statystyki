/**
 * Lekcja 8.F1 „Test korelacji Pearsona” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (stats.pearsonr + confidence_interval; docs/specs/8.F1.md, przeliczone).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { ANCHOR_N, PREDICT_RANGE, R_SMALL } from '../../src/lessons/8.F1/lesson';
import { BIG_N, BIG_R, BOT_K, STREAM_TRAP, TUNNEL_X, TUNNEL_Y, bigBase, rCrit } from '../../src/lessons/8.F1/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { r: 0.6090001855940931, p: 0.03557083355886536, t: 2.428013528688277, lo: 0.0539568065243844, hi: 0.8765441835356573 };
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

describe('8.F1: liczby kroków', () => {
  it('wynik testu = scipy, inną drogą (pętla po danych), niezależnie od ziarna', () => {
    for (const seed of [DEFAULT, 1, 12345]) {
      const { states } = runSteps(lesson, seed);
      const { x, y } = states[0].data;
      let mx = 0;
      let my = 0;
      for (let i = 0; i < x.length; i++) {
        mx += x[i] / x.length;
        my += y[i] / y.length;
      }
      let sxy = 0;
      let sxx = 0;
      let syy = 0;
      for (let i = 0; i < x.length; i++) {
        sxy += (x[i] - mx) * (y[i] - my);
        sxx += (x[i] - mx) ** 2;
        syy += (y[i] - my) ** 2;
      }
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(sxy / Math.sqrt(sxx * syy), 12);
      expect(r.statistic).toBeCloseTo(REF.r, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.ci!.lower).toBeCloseTo(REF.lo, 7);
      expect(r.ci!.upper).toBeCloseTo(REF.hi, 7);
      expect(r.steps.find((s) => s.key === 't')!.value as number).toBeCloseTo(REF.t, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–6, suwak na skrajach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    const runs: Array<[number, Record<string, number>]> = [[1, {}], [2, {}], [3, {}], [4, {}], [5, {}], [6, {}], [DEFAULT, { n: 6 }], [DEFAULT, { n: 5000 }]];
    for (const [seed, params] of runs) {
      const { env, states } = runSteps(lesson, seed, params);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    expect(whatAt('dane')).toContain('= 44 / pierwiastek z (87 × 60) = 44 / 72,25 = 0,609.');
    const t = whatAt('miara-t');
    expect(t).toContain('1 − 0,371 = 0,629.');
    expect(t).toContain('= 0,609 × 3,987 = 2,43.');
    expect(t).toContain('12 − 2 = 10 stopniach');
    expect(t).toContain('p = 0,036.');
    expect(t).toContain('|r| ≥ 0,576.');
    const f = whatAt('przedzial');
    expect(f).toContain('= 0,707,');
    expect(f).toContain('1 / 3 = 0,333.');
    expect(f).toContain('0,707 − 0,653 = 0,054');
    expect(f).toContain('od 0,05 do 0,88.');
    expect(whatAt('odpowiedz')).toContain('0,609 × 0,609 = 0,371 — ok. 37%');
    expect(lesson.title).toBe('12 sesji, korelacja 0,61 — związek czy przypadek?');
  });

  it('krok 5: granica 5% przy 6 / 12 / 50 / 5 000 sesjach jak w specyfikacji', () => {
    const want: Record<number, string> = { 6: '0,81', 12: '0,58', 20: '0,44', 50: '0,28', 200: '0,14', 5000: '0,028' };
    for (const [n, g] of Object.entries(want)) expect(whatAt('liczba-sesji', DEFAULT, { n: Number(n) })).toContain(`granica 5% dla |r| to ${g}.`);
    expect(whatAt('liczba-sesji')).toContain(`granica przy 6, 12, 50 i ${fmtInt(5000)} sesjach: 0,81; 0,58; 0,28; 0,028.`);
    expect(ANCHOR_N).toEqual([6, 12, 50, 5000]);
    expect(rCrit(5000)).toBeLessThan(R_SMALL);
  });

  it('symulacja bliska wzorowi; rozrzut z tasowań ≈ 1 / pierwiastek z 11 (ziarna 1–6)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeGreaterThan(0.03);
      expect(sim.pValue).toBeLessThan(0.047);
      let m = 0;
      for (const v of sim.values) m += v * v;
      expect(Math.sqrt(m / sim.values.length)).toBeCloseTo(1 / Math.sqrt(11), 1);
    }
  });

  it('przebieg domyślny: p z tasowań blisko 0,038, jedno tasowanie w kroku 2 wyraźnie mniejsze od danych', () => {
    const { states } = runSteps(lesson, DEFAULT);
    expect(Math.abs(states.at(-1)!.sim!.pValue - 0.038)).toBeLessThan(0.002);
    const text = whatAt('tasowanie');
    const r = Number(/więc r = .* = (−?\d+,\d+)\./.exec(text)![1].replace(',', '.').replace('−', '-'));
    expect(Math.abs(r)).toBeLessThan(0.3);
  });
});

describe('8.F1: predykcje i zadania', () => {
  it('predykcja zakresu: „±0,1” zawsze daleko, ±0,6 trafione (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[idx('tasowanie')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_RANGE);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[idx('tasowania') + 1];
      expect(p.reveal([-0.1, 0.1], st, env).verdict).toBe('daleko');
      expect(p.reveal([-0.6, 0.6], st, env).verdict).toBe('trafione');
    }
  });

  it('predykcja rozrzutu przy 48 sesjach: 0,146; „4 razy węższy” daleko', () => {
    const p = lesson.steps[idx('liczba-sesji')].predict as PredictTask;
    const env = makeEnv(DEFAULT, {});
    expect(p.reveal(0.15, null, env)).toMatchObject({ truthText: '0,146', verdict: 'trafione' });
    expect(p.reveal(0.075, null, env).verdict).toBe('daleko');
  });

  it('zadanie 4 nie powtarza predykcji: ile sesji na rozrzut 0,10 — 101; „3 razy więcej” odrzucone', () => {
    const z4 = task('8.F1-z4') as NumericTask;
    const pred = lesson.steps[idx('liczba-sesji')].predict as PredictTask;
    expect(z4.kind).toBe('liczbowe');
    expect(z4.prompt).not.toBe(pred.prompt);
    expect(z4.answer).toBe(101);
    expect(gradeTask(z4, '100').correct).toBe(true);
    expect(gradeTask(z4, '108').correct).toBe(true);
    expect(gradeTask(z4, '36').correct).toBe(false);
    expect(z4.prompt).toContain('ok. 0,30');
  });

  it('wzory słowne: składniki złożone w nawiasach, nazwa wyniku nie powtarza opisu', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const labels = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map((f) => `${f.result.label} = ${f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ')}`);
    const t = labels('miara-t');
    expect(t[0]).toBe('część rozrzutu poza prostą = 1 − r² (r do kwadratu)');
    expect(t[1]).toBe('mnożnik = pierwiastek z ( (liczba sesji − 2) / (1 − r²) )');
    expect(labels('liczba-sesji')[1]).toContain('/ (1 − r²) )');
    expect(labels('tasowania')[1]).toBe('wartość p z tasowań = (skrajne tasowania + 1) / (wszystkie tasowania + 1)');
    expect(labels('dane')[2]).toMatch(/^mianownik r = /);
  });

  it('zadanie 1: t = 2,31; pomyłki rozpoznane', () => {
    const z1 = task('8.F1-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(2.3094, 4);
    expect(gradeTask(z1, '2,31').correct).toBe(true);
    expect(gradeTask(z1, '2,0').correct).toBe(false);
    expect(gradeTask(z1, '2,45').correct).toBe(false);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([2, expect.closeTo(2.449, 3)]);
  });

  it('zadanie 3: odpowiedź 4 przy kilku ziarnach, Spearman przy 4 prawie bez alarmów', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('8.F1-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 1, 3]) {
      for (const k of BOT_K) {
        const env = makeEnv(seed, { k });
        const st = z3.demo.init(env);
        expect(z3.check(st, env).ok, `ziarno ${seed}, k = ${k}`).toBe(k === 4);
      }
      const env = makeEnv(seed, { k: 4 });
      const sp = z3.demo.readouts!(z3.demo.init(env), env).find((r) => r.label.startsWith('alarmy na rangach'))!;
      expect(sp.value!).toBeLessThan(0.1);
    }
  });

  it('zadanie 5: B poprawne; przedział B 0,10…0,29, p ok. 0,00006', () => {
    const z5 = task('8.F1-z5') as ChoiceTask;
    expect(z5.prompt).toContain('p = 0,00006.');
    expect(z5.options.find((o) => o.id === 'b')!.why).toContain('0,10…0,29');
    expect(gradeTask(z5, ['b']).correct).toBe(true);
    expect(z5.hints[2]).toContain('0,88 − 0,05 = 0,83.');
  });
});

describe('8.F1: pułapki i obraz', () => {
  it('pułapka 1: 5 000 sesji, r dokładnie 0,05, t = 3,54, p = 0,0004', () => {
    const d = bigBase(makeEnv(DEFAULT, {}).rng(STREAM_TRAP));
    expect(d.x.length).toBe(BIG_N);
    const res = lesson.traps[0].demo!.init(makeEnv(DEFAULT, { baza: true })) as { res: { statistic: number } };
    expect(res.res.statistic).toBeCloseTo(BIG_R, 10);
    expect(lesson.traps[0].body).toContain('t = 3,54 i p = 0,0004');
    expect(lesson.traps[0].body).toContain('= 0,25%');
  });

  it('pułapka 2: Tunel r = −0,007, p = 0,97', () => {
    expect(TUNNEL_X.length).toBe(TUNNEL_Y.length);
    expect(lesson.traps[1].body).toContain('r = −0,007, p = 0,97.');
  });

  it('układ karty: nic pod nakładką (3 ziarna, suwak na skrajach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 1, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {}))).toEqual([]);
    for (const n of [6, 5000]) expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, { n }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, zadanie 3', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 1, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox as Demo<unknown>;
    const variants: Array<Record<string, number | string>> = [{}, { n: 6, sila: -0.9, bot: 8 }, { n: 2000, ksztalt: 'uShape' }, { n: 12, ksztalt: 'curvedIncreasing', sila: 0.9, bot: 8 }, { ksztalt: 'none' }];
    for (const params of variants) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), ...params });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      const toggles = demo.params.map((p) => p.id);
      for (let mask = 0; mask < 2 ** toggles.length; mask++) {
        const env = makeEnv(DEFAULT, Object.fromEntries(toggles.map((id, i) => [id, (mask >> i) % 2 === 1])));
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${mask}`)).toEqual([]);
      }
    }
    const z3 = task('8.F1-z3') as ManipulationTask;
    for (const k of BOT_K) {
      const env = makeEnv(DEFAULT, { k });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3/${k}`)).toEqual([]);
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
