/**
 * Lekcja 8.C3 „Test znaków dla par” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.C3.md, przeliczone: stats.binomtest, stats.wilcoxon, stats.ttest_1samp).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, Env, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_CUT } from '../../src/lessons/8.C3/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { worse: 10, changed: 36, tail: 0.005665492091793567, p: 0.011330984183587134, zBell: 2.5, pBell: 0.012419330651552265, pBellRaw: 0.007660761135179473, lo: 0.560075100026029, hi: 0.8415166205986538 };
const MS = { pSign: 0.03857421875, pWilcoxon: 0.00341796875, pT: 0.001432266192644056 };
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_CUT]: 11 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;

describe('8.C3: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBe(REF.worse);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.steps.find((s) => s.key === 'n')!.value).toBe(REF.changed);
      expect(r.steps.find((s) => s.key === 'lowerTail')!.value).toBeCloseTo(REF.tail, 12);
    }
  });

  it('ziarno zmienia układ kafelków, nie liczby', () => {
    const a = runSteps(lesson, 1, {}, ANSWERS).states[0].data.diffs;
    const b = runSteps(lesson, 2, {}, ANSWERS).states[0].data.diffs;
    expect(a).not.toEqual(b);
    const count = (xs: number[], v: number): number => xs.filter((x) => x === v).length;
    for (const xs of [a, b]) expect([count(xs, -1), count(xs, 1), count(xs, 0)]).toEqual([26, 10, 4]);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków i wzorach', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string, which: 'what' | 'why' = 'what'): string => {
      const k = idx(id);
      return richToPlain(resolveText(lesson.steps[k][which], states[k + 1], env));
    };
    const formulas = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map(numbersLine);
    expect(lesson.title).toBe('26 testerów mówi „płynniej”, 10 „gorzej” — wystarczy?');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('40 testerów');
    expect(q).toContain('Wynik: 26 / 10 / 4.');
    expect(text('dane')).toContain('razem 26 + 10 + 4 = 40.');
    expect(text('bez-roznicy')).toContain('40 − 4 = 36.');
    expect(text('bez-roznicy')).toContain('10 z 36');
    expect(text('swiat')).toContain('36 × 0,5 = 18, odchylenie = 3.');
    expect(text('swiat')).toContain('test znaków dla par (paired sign test)');
    expect(text('p-wartosc')).toContain('od 0 do 10: 0,00567.');
    expect(text('p-wartosc')).toContain('2 × 0,00567 = 0,0113.');
    expect(text('p-wartosc')).toContain('z = 2,5 i p = 0,0124.');
    expect(text('p-wartosc', 'why')).toContain('z = 2,67 i p = 0,0077');
    expect(text('efekt')).toContain('26 / 36 = 72%');
    expect(text('efekt')).toContain('od 56% do 84%');
    expect(text('efekt')).toContain('26 / 40 = 65%');
    expect(text('efekt')).toContain('4 / 40 = 10%');
    expect(text('odpowiedz')).toContain('26 z 36 zmienionych testerów (72%, przedział Wilsona 56% … 84%), p = 0,011.');
    expect(text('odpowiedz')).toContain(`znaki dają p = 0,0386, Wilcoxon 0,0034, test t 0,0014`);
    expect(formulas('bez-roznicy')).toContain('40 − 4 = 36');
    expect(formulas('swiat')).toEqual(expect.arrayContaining(['36 × 0,5 = 18', '18 − 10 = 8', '8 / 3 = 2,67']));
    const labels = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map((f) => f.result.label);
    expect(labels('swiat')).toEqual(expect.arrayContaining(['odległość wyniku od środka', 'odległość w odchyleniach']));
    expect(labels('p-wartosc')).toEqual(expect.arrayContaining(['odległość po poprawce', 'z']));
    const zal = richToPlain(resolveText(lesson.steps[idx('zalozenia')].why, states[idx('zalozenia') + 1], env));
    expect(zal).toContain('Trzy warunki dotyczą zbierania odpowiedzi');
    expect(richToPlain(resolveText(lesson.steps[idx('dane')].what, states[idx('dane') + 1], env))).toContain('to odczucie testera, nie pomiar');
    expect(formulas('p-wartosc')).toEqual(expect.arrayContaining(['2 × 0,00567 = 0,0113', '18 − 10 − 0,5 = 7,5', '7,5 / 3 = 2,5']));
    expect(formulas('efekt')).toEqual(expect.arrayContaining(['26 / 36 = 72%', '26 / 40 = 65%', '4 / 40 = 10%']));
  });

  it('karta testu wypełnia się krok po kroku, wiersze ≤ 20 znaków, rozkład: podgląd lewego ogona, potem dwa ogony i dzwon', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const rowsOf = (i: number) => (views[i].overlays![0] as TableOverlay).rows;
    const filled = views.map((_, i) => rowsOf(i).filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const r of rowsOf(views.length - 1)) expect(r.cells[0].text.length, `${r.header}: ${r.cells[0].text}`).toBeLessThanOrEqual(20);
    const sw = idx('swiat') + 1;
    const ids = (i: number): string[] => views[i].actors.map((a) => a.id);
    expect(ids(sw - 1)).not.toContain('pasek-bloki');
    expect(ids(sw)).toEqual(expect.arrayContaining(['pasek-bloki', 'null-bars']));
    expect(ids(sw)).not.toContain('dzwon');
    expect(ids(sw + 1)).toContain('dzwon');
    expect(ids(idx('efekt') + 1)).not.toContain('dzwon');
    expect(ids(idx('odpowiedz') + 1)).toEqual(expect.arrayContaining(['porownanie-kropki']));
    expect(ids(idx('odpowiedz') + 1)).not.toContain('pasek-bloki');
    const marks = (i: number) => views[i].actors.find((a) => a.id === 'null-marks') as { series: Array<{ key: string; opacity?: number }> } | undefined;
    expect(marks(sw)!.series.find((s) => s.key === 'mirror')!.opacity).toBe(0);
    expect(marks(sw + 1)!.series.find((s) => s.key === 'mirror')!.opacity).toBeGreaterThan(0);
  });

  it('symulacja: 20 000 losowań na własnej osi, p bliskie rachunkowi (ziarna 1–8)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(20_000);
      expect(sim.observed).toBe(REF.worse);
      expect(Math.abs(sim.pValue - REF.p), `ziarno ${seed}`).toBeLessThan(0.003);
    }
  });
});

describe('8.C3: predykcja', () => {
  const p = lesson.steps[idx('swiat')].predict!;
  it('prawda 11, pomyłka „trochę mniej niż połowa” (15) daleko, sąsiednie liczby blisko (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('swiat') + 1];
      const reveal = (v: number) => (p as unknown as { reveal: (a: number, s: unknown, e: Env) => { verdict: string; truthText: string; comment: string } }).reveal(v, s, env);
      expect(reveal(11).verdict).toBe('trafione');
      expect(reveal(11).truthText).toBe('11');
      expect(reveal(15).verdict).toBe('daleko');
      expect(reveal(15).comment).toContain('jeden typowy rozrzut poniżej środka (18 − 3 = 15)');
      expect(reveal(0).verdict).toBe('daleko');
      expect(reveal(18).verdict).toBe('daleko');
      expect(['blisko']).toContain(reveal(10).verdict);
      expect(['blisko']).toContain(reveal(12).verdict);
    }
  });

  it('wartości z rozkładu: szansa ≤ 11 to 0,0144, ≤ 12 to 0,0326', () => {
    expect(p.hints[2]).toContain('0,0144');
    expect(p.hints[2]).toContain('0,0326');
    expect(p.prompt).toContain('przy której wynik „tyle albo mniej” zdarza się w co najwyżej 2,5% takich światów?');
    expect(p.hints[1]).toContain('Granica 2,5% leży trochę dalej niż 2 takie rozrzuty poniżej środka.');
  });
});

describe('8.C3: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), klatki animacji, piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      for (const t of [0.25, 0.5, 0.75]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`), `${step.id} t=${t}`).toEqual([]);
    });
    const base = defaultParams(lesson.sandbox.params);
    const variants: Params[] = [base];
    for (const def of lesson.sandbox.params) {
      const vals = def.kind === 'toggle' ? [false, true] : def.kind === 'choice' ? def.options!.map((o) => o.value) : [def.min!, def.max!];
      for (const v of vals) variants.push({ ...base, [def.id]: v });
    }
    variants.push(
      { ...base, zrodlo: 'losowe', n: 500, szansa: 0.9, bez: 0, grupa: 10 },
      { ...base, zrodlo: 'losowe', n: 10, szansa: 0.3, bez: 60, grupa: 1 },
      { ...base, zrodlo: 'losowe', n: 500, szansa: 0.5, bez: 60, grupa: 5 },
      { ...base, zrodlo: 'ms', pogorszenia: 20 },
    );
    for (const params of variants) {
      const e = makeEnv(DEFAULT, params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const t of lesson.traps) {
      const demo = t.demo!;
      const b = defaultParams(demo.params);
      for (const def of demo.params) {
        const vals = def.kind === 'toggle' ? [false, true] : def.values ?? [def.min!, def.max!];
        for (const v of vals) {
          const e = makeEnv(DEFAULT, { ...b, [def.id]: v });
          expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${def.id}=${String(v)}`)).toEqual([]);
        }
      }
    }
    const t2 = trap('8.C3-t2').demo!;
    for (const remisy of [false, true]) for (const bez of [0, 4, 60]) {
      const e = makeEnv(DEFAULT, { remisy, bez });
      expect(labelProblems(t2.view(t2.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `t2 ${remisy}/${bez}`)).toEqual([]);
    }
    for (const t of lesson.tasks) if (t.kind === 'manipulacja') for (const k of [1, 4, 10]) {
      const e = makeEnv(DEFAULT, { k });
      expect(labelProblems(t.demo.view(t.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `${t.id} k=${k}`)).toEqual([]);
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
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
});

describe('8.C3: zadania', () => {
  it('zadanie 1: p = 0,146, pomyłki ze specyfikacji (0,073 i 0,054)', () => {
    const t = task<NumericTask>('8.C3-z1');
    expect(t.answer).toBeCloseTo((2 * 299) / 4096, 12);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1e3) / 1e3)).toEqual([0.073, 0.054, 0.107]);
    expect(gradeTask(t, '0,146').correct).toBe(true);
    expect(gradeTask(t, '0,15').correct).toBe(true);
    expect(gradeTask(t, '0,073').correct).toBe(false);
    expect(gradeTask(t, '0,054').correct).toBe(false);
    expect(richToPlain(gradeTask(t, '0,073').details.join(' '))).toContain('jeden ogon');
    expect(richToPlain(t.solution.join(' '))).toContain('1 + 12 + 66 + 220 = 299');
    expect(t.hints[2]).toContain(`2 × 299 / ${fmtInt(4096)} = 0,146`);
    for (const m of t.mistakes!) expect(Math.abs(m.value - t.answer)).toBeGreaterThan((m.tolerance ?? 0) + t.tolerance);
    for (let i = 0; i < t.mistakes!.length; i++) for (let j = i + 1; j < t.mistakes!.length; j++) expect(Math.abs(t.mistakes![i].value - t.mistakes![j].value)).toBeGreaterThan(0.004);
  });

  it('zadanie 2: błędne zdania s2 i s4; p z notatki = 0,17, odsetek wśród zmienionych 57%', () => {
    const t = task<FindErrorTask>('8.C3-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(t.segments[2].text).toContain('p = 0,17.');
    expect(richToPlain(t.segments[1].why)).toContain('60 / 105 = 57%');
    expect(gradeTask(t, ['s2', 's4']).correct).toBe(true);
    expect(gradeTask(t, ['s2']).correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 4 na 20 ziarnach, odsetki bliskie wyliczonym offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.C3-z3');
    const ks = [1, 2, 4, 5, 8, 10];
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = ks.map((k) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), k });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false, false]);
    }
    const offline = [0.0383, 0.0767, 0.1557, 0.1922, 0.2857, 0.341];
    ks.forEach((k, i) => {
      const env = makeEnv(1, { k });
      const rate = t.demo.readouts!(t.demo.init(env), env)[0].value as number;
      expect(Math.abs(rate - offline[i]), `k = ${k}`).toBeLessThan(0.02);
    });
    const env = makeEnv(1, { k: 10 });
    expect(t.demo.readouts!(t.demo.init(env), env)[1].text).toBe('4 grupy');
    expect(richToPlain(t.explanation as string)).toContain(`naprawdę alarmuje w 3,8% światów (słupek z ${fmtInt(4000)} światów`);
  });

  it('zadanie 4: każdy scenariusz ma jedną poprawną metodę, pomyłka odrzucona', () => {
    const t = task<MethodTask>('8.C3-z4');
    expect(t.scenarios.map((s) => s.correct)).toEqual(['znakow', 'wilcoxon', 't']);
    expect(gradeTask(t, { a: 'znakow', b: 'wilcoxon', c: 't' }).correct).toBe(true);
    expect(gradeTask(t, { a: 't', b: 'wilcoxon', c: 't' }).correct).toBe(false);
  });
});

describe('8.C3: pułapki i piaskownica', () => {
  it('pułapka 1: 10 do 2, p znaków 0,0386 stałe, średnia zmiana +0,42 ms przy pogorszeniu 4,0, zero przy 1,5', () => {
    const demo = trap('8.C3-t1').demo as Demo<{ t: { better: number; worse: number; mean: number; pSign: number; pT: number; pWilcoxon: number } }>;
    const at = (w: number) => demo.init(makeEnv(DEFAULT, { w })).t;
    expect(at(4)).toMatchObject({ better: 10, worse: 2 });
    expect(at(4).mean).toBeCloseTo(5 / 12, 12);
    expect(at(4).pSign).toBeCloseTo(MS.pSign, 12);
    expect(at(4).pT).toBeGreaterThan(0.4);
    for (const w of [0.3, 1, 1.5, 2, 3, 4, 6]) expect(at(w).pSign).toBeCloseTo(MS.pSign, 12);
    expect(at(1.5).mean).toBeCloseTo(0, 12);
    expect(at(1).mean).toBeLessThan(0);
    expect(at(2).mean).toBeGreaterThan(0);
    const body = richToPlain(trap('8.C3-t1').body as string);
    expect(body).toContain('(−3,0 + 8,0) / 12 = 5,0 / 12 = 0,42 ms');
    expect(body).toContain('p = 0,0386');
    expect(richToPlain(trap('8.C3-t1').watch as string)).toContain('pogorszeniu 1,5 ms');
    const e = makeEnv(DEFAULT, { w: 4 });
    expect(demo.readouts!(demo.init(e), e).find((r) => r.label === 'średnia zmiana')!.text).toBe('+0,42 ms');
  });

  it('pułapka 2: 26 kontra 10 / 14 / 46, p = 0,011 / 0,081 / 0,024', () => {
    const demo = trap('8.C3-t2').demo as Demo<{ against: number; p: number }>;
    const at = (remisy: boolean, bez: number) => demo.init(makeEnv(DEFAULT, { remisy, bez }));
    expect(at(false, 4)).toMatchObject({ against: 10 });
    expect(at(false, 4).p).toBeCloseTo(REF.p, 12);
    for (const bez of [0, 4, 10, 20, 36, 60]) expect(at(false, bez).p).toBeCloseTo(REF.p, 12);
    expect(at(true, 4)).toMatchObject({ against: 14 });
    expect(at(true, 4).p).toBeCloseTo(0.0806904677519924, 12);
    expect(at(true, 36)).toMatchObject({ against: 46 });
    expect(at(true, 36).p).toBeCloseTo(0.02446090732832437, 12);
    const body = richToPlain(trap('8.C3-t2').body as string);
    expect(body).toContain('26 kontra 14, p = 0,081');
    expect(body).toContain('26 kontra 46, p = 0,024');
    expect(body).toContain('26 kontra 10, p = 0,011');
    const e = makeEnv(DEFAULT, { remisy: true, bez: 36 });
    expect(demo.readouts!(demo.init(e), e).find((r) => r.label === 'wniosek testu')!.text).toBe('przewaga „gorzej”');
    const e2 = makeEnv(DEFAULT, { remisy: true, bez: 4 });
    expect(demo.readouts!(demo.init(e2), e2).find((r) => r.label === 'wniosek testu')!.text).toBe('żadna strona nie przeważa wyraźnie');
    expect(body).toContain('„czy „płynniej” zdarza się częściej niż „nie płynniej”?”');
  });

  it('piaskownica na ustawieniach domyślnych = kroki; ms: trzy testy z 8.C1; skrajne bez NaN', () => {
    const sb = lesson.sandbox as Demo<{ m: number }>;
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const out = sb.readouts!(sb.init(env), env);
    expect(out.find((r) => r.label === 'płynniej')!.text).toBe('26');
    expect(out.find((r) => r.label === 'gorzej')!.text).toBe('10');
    expect(out.find((r) => r.label === 'zmienionych')!.text).toBe('36');
    expect(out.find((r) => r.label.startsWith('wartość p dokładna'))!.text).toBe('0,011');
    expect(out.find((r) => r.label.startsWith('wartość p z dzwonu'))!.text).toBe('0,012');
    expect(out.find((r) => r.label.startsWith('odsetek poprawionych'))!.text).toBe('72% (przedział 56% … 84%)');
    const e1 = makeEnv(DEFAULT, { ...defaultParams(sb.params), zrodlo: 'ms' });
    const ms = sb.readouts!(sb.init(e1), e1);
    expect(ms.find((r) => r.label.startsWith('wartość p testu znaków'))!.value).toBeCloseTo(MS.pSign, 12);
    expect(ms.find((r) => r.label.startsWith('wartość p testu Wilcoxona'))!.value).toBeCloseTo(MS.pWilcoxon, 12);
    expect(ms.find((r) => r.label.startsWith('wartość p testu t'))!.value).toBeCloseTo(MS.pT, 12);
    const e20 = makeEnv(DEFAULT, { ...defaultParams(sb.params), zrodlo: 'ms', pogorszenia: 20 });
    const ms20 = sb.readouts!(sb.init(e20), e20);
    expect(ms20.find((r) => r.label.startsWith('wartość p testu znaków'))!.value).toBeCloseTo(MS.pSign, 12);
    expect(ms20.find((r) => r.label.startsWith('wartość p testu t'))!.value as number).toBeGreaterThan(0.5);
    for (const params of [{ n: 10, szansa: 0.3, bez: 60, grupa: 1 }, { n: 500, szansa: 0.9, bez: 0, grupa: 10 }, { n: 10, szansa: 0.9, bez: 60, grupa: 10 }]) {
      for (const seed of [1, 2, 12345]) {
        const e = makeEnv(seed, { ...defaultParams(sb.params), zrodlo: 'losowe', ...params });
        const s = sb.init(e);
        for (const r of sb.readouts!(s, e)) expect(`${r.text}`).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });
});

describe('8.C3: teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt as string, t.explanation as string, ...(t.hints as string[]));
    for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, (t.watch as string) ?? '');
    const p = lesson.steps[idx('swiat')].predict!;
    texts.push(p.prompt as string, p.explanation as string, ...(p.hints as string[]));
    let found = 0;
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) {
      expect(findTerm(m[1]), m[1]).toBeDefined();
      found++;
    }
    expect(found).toBeGreaterThan(5);
  });

  it('pierwsze użycie terminów z angielską nazwą, cudzysłowy w pułapkach, karta ma nakładkę', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(richToPlain(resolveText(lesson.steps[idx('swiat')].what, states[idx('swiat') + 1], env))).toContain('rozkład dwumianowy (binomial distribution)');
    expect(richToPlain(resolveText(lesson.steps[idx('efekt')].what, states[idx('efekt') + 1], env))).toContain('Przedział Wilsona (Wilson score interval)');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    expect(lesson.view(states[0], env).overlays).toHaveLength(1);
  });

  it('ściąga: bez C#, wzory słowne, Python z wydrukiem, odnośniki', () => {
    const s = lesson.sheet;
    expect(s.python.length).toBeGreaterThanOrEqual(2);
    expect(s.python[0].note).toContain('0,0113');
    expect(s.python[1].note).toContain('0,0386');
    expect(JSON.stringify(s)).not.toMatch(/C#|csharp/i);
    for (const w of s.words) expect(w.formula.startsWith('=') || w.formula.startsWith('≈')).toBe(false);
    expect(s.sql.every((q) => q.code.includes('projekt.stacja.'))).toBe(true);
  });
});
