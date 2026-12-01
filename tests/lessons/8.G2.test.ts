/**
 * Lekcja 8.G2 „Autokorelacja i test Ljunga–Boxa” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe: numpy/scipy na 60 minutach ze specyfikacji (acf ze wspólnym mianownikiem, scipy.stats.chi2.sf).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { CORRELOGRAM_ANSWER, PREDICT_BARS, PREDICT_NEFF, neffVerdict } from '../../src/lessons/8.G2/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = {
  acf: [0.6186, 0.361, 0.2257, 0.1752, 0.1684, 0.2319, 0.1355, 0.0558, -0.0753, -0.1741],
  q: 47.65404432764778,
  p: 7.177696624541787e-7,
};
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

describe('8.G2: liczby kroków', () => {
  it('wynik testu = numpy/scipy (Q, p, autokorelacje), niezależnie od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.q, 9);
      expect(r.pValue / REF.p).toBeCloseTo(1, 6);
      expect(r.df).toBe(10);
      const acf = r.steps.find((s) => s.key === 'acf')!.value as number[];
      acf.forEach((v, i) => expect(v).toBeCloseTo(REF.acf[i], 4));
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, każde opóźnienie suwaka)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let lag = 1; lag <= 10; lag++) {
      const { env, states } = runSteps(lesson, 1, { lag });
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `lag ${lag}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `lag ${lag}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `lag ${lag}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('= 19,72 ± 0,225 ms.');
    expect(text('autokorelacja')).toContain('= 28,833 / 46,607 = 0,619.');
    expect(text('korelogram')).toContain('= 1,96 / 7,746 = 0,253.');
    expect(text('korelogram')).toContain('opóźnienia 1 i 2 (0,619 i 0,361)');
    expect(text('ljung')).toContain('= 60 × 62 × 0,01281 = 47,65.');
    expect(text('ljung')).toContain('Na przykład dla opóźnienia 1: 0,6186 × 0,6186 / 59 = 0,00649.');
    expect(text('dane')).toContain('odchylenie (dzielone przez (liczba minut − 1)) 0,889 ms.');
    expect(text('ljung')).toContain('granica 5% to 18,31.');
    expect(text('ljung')).toContain('≈ 7 · 10⁻⁷, czyli < 0,001.');
    expect(text('efektywna')).toContain('= 60 × 0,381 / 1,619 = 14,1 ');
    expect(text('efektywna')).toContain('= 19,72 ± 0,46 ms zamiast ± 0,225 ms');
    expect(text('odpowiedz')).toContain('Q = 47,7, p < 0,001.');
    expect(text('odpowiedz')).toContain('ok. 14 pomiarów zamiast 60');
    const { env: e3, states: s3 } = runSteps(lesson, 1, { lag: 3 });
    expect(richToPlain(resolveText(lesson.steps[idx('autokorelacja')].what, s3[idx('autokorelacja') + 1], e3))).toContain('10,517 / 46,607 = 0,226.');
  });

  it('karta wypełnia się krok po kroku; świat bez pamięci od kroku „ljung”', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as { rows: Array<{ cells: Array<{ text: string }> }> }).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const k = idx('ljung') + 1;
    expect(views[k - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[k].actors.some((a) => a.id === 'null-curve')).toBe(true);
    expect(views[k].actors.some((a) => a.id.startsWith('pary-'))).toBe(false);
  });

  it('symulacja: tasowanie minut nie daje Q tak dużego; histogram ma średnią bliską 10', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(5_000);
      expect(sim.extreme).toBeLessThanOrEqual(10);
      expect(sim.pValue).toBeLessThan(0.001);
      let m = 0;
      for (const v of sim.values) m += v;
      m /= sim.values.length;
      expect(m).toBeGreaterThan(8);
      expect(m).toBeLessThan(12);
    }
  });
});

describe('8.G2: predykcje', () => {
  it('korelogram: poprawna odpowiedź „1 i 2”, nazwane pomyłki — daleko', () => {
    expect(CORRELOGRAM_ANSWER).toBe('k12');
    const p = lesson.steps[idx('korelogram')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_BARS);
    const { env, states } = runSteps(lesson, 1);
    const st = states[idx('korelogram') + 1];
    expect(p.reveal('k12', st, env).verdict).toBe('trafione');
    expect(p.reveal('k1', st, env).verdict).toBe('daleko');
    expect(p.reveal('k16', st, env).verdict).toBe('daleko');
    expect(p.reveal('k16', st, env).comment).toContain('Słupki od 3 do 6 są dodatnie, lecz za krótkie.');
  });

  it('pułapki: kusząca myśl w cudzysłowie; odczyt słupków poza pasem z opóźnieniami', () => {
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    const demo = lesson.traps[0].demo as Demo<any>;
    let found = false;
    for (let seed = 1; seed <= 40 && !found; seed++) {
      const env = makeEnv(seed, defaultParams(demo.params));
      const text = demo.readouts!(demo.init(env), env).find((r) => r.label === 'słupki poza pasem (ten szereg)')!.text;
      if (text !== 'żaden') {
        expect(text).toMatch(/^(1 słupek \(opóźnienie \d+\)|\d+ słupk(i|ów) \(opóźnienia .+\))$/);
        found = true;
      }
    }
    expect(found).toBe(true);
  });

  it('piaskownica: wstęp bez obietnicy podobnego wyniku; efektywna liczebność przy ujemnej pamięci objaśniona', () => {
    const sb = lesson.sandbox as Demo<any>;
    expect(sb.intro).toContain('z tą samą pamięcią co szereg z kroków (0,6)');
    const env = makeEnv(1, { ...defaultParams(sb.params), phi: -0.9 });
    const ro = sb.readouts!(sb.init(env), env).find((r) => r.label === 'efektywna liczebność (z autokorelacji 1)')!;
    expect(ro.text).toContain('więcej niż liczba punktów');
    const env0 = makeEnv(1, defaultParams(sb.params));
    expect(sb.readouts!(sb.init(env0), env0).find((r) => r.label === 'efektywna liczebność (z autokorelacji 1)')!.text).not.toContain('więcej');
  });

  it('efektywna liczebność: 14 trafione, 50–60 zawsze daleko', () => {
    const p = lesson.steps[idx('efektywna')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_NEFF);
    for (let a = 12; a <= 17; a++) expect(neffVerdict(a)).toBe('trafione');
    for (let a = 50; a <= 60; a++) expect(neffVerdict(a)).toBe('daleko');
    const { env, states } = runSteps(lesson, 1);
    expect(p.reveal(14, states[idx('efektywna') + 1], env).truthText).toBe('14,1');
  });
});

describe('8.G2: układ i animacje', () => {
  it('nakładka mieści się w rezerwie, nic pod nią (kroki, klatki, skrajne opóźnienie)', () => {
    for (const [seed, lag] of [[1, 1], [2, 1], [1, 10]] as const) expect(cardLayoutProblems(lesson, makeEnv(seed, { lag })), `ziarno ${seed}, lag ${lag}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const lag of [1, 10]) runSteps(lesson, 1, { lag }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `lag ${lag}/${i}`)).toEqual([]));
    const sb = lesson.sandbox as Demo<unknown>;
    const overs: Array<Record<string, number | boolean>> = [{}, { n: 20, h: 40, lag: 20 }, { n: 1440, daily: true, h: 40 }, { phi: -0.9, jump: 3, trend: 0.05 }];
    for (const over of overs) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...over });
      expect(labelProblems(sb.view(sb.init(env), env) as SceneSpec, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      const p = demo.params[0];
      for (const v of p.values ?? [p.default]) {
        const env = makeEnv(1, { ...defaultParams(demo.params), [p.id]: v });
        expect(labelProblems(demo.view(demo.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v}`)).toEqual([]);
      }
    }
  });

  it('animacja przesunięcia: ciągłość, klatka < 8 ms', () => {
    const { states, env } = runSteps(lesson, 1);
    const k = idx('przesuniecie');
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) lesson.steps[k].animate!.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });
});

describe('8.G2: zadania', () => {
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('zadanie 1: autokorelacja 0,3; pomyłki 0,6 i 0,416 odrzucone z komunikatem', () => {
    const t = task<NumericTask>('8.G2-z1');
    expect(t.answer).toBeCloseTo(0.3, 12);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([0.6, 0.416]);
    expect(gradeTask(t, '0,3').correct).toBe(true);
    expect(gradeTask(t, '0,6').correct).toBe(false);
    expect(gradeTask(t, '0,42').correct).toBe(false);
    expect(t.explanation).toContain('Q = 0,86, p = 0,353');
  });

  it('zadanie 3: najmniejszy skok 0,8 ms na kilku ziarnach; po odjęciu średnich ok. nominalnego', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.G2-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [0, 0.4, 0.8, 1.2, 1.6].map((skok) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), skok });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const env = makeEnv(1, { skok: 1.6 });
    const r = t.demo.readouts!(t.demo.init(env), env);
    expect(r[0].value!).toBeGreaterThan(0.97);
    expect(r[1].value!).toBeGreaterThan(0.05);
    expect(r[1].value!).toBeLessThan(0.1);
  });

  it('zadanie 4: prawda 13,3; „trochę mniej niż 120” — daleko', () => {
    const t = task<PredictTask>('8.G2-z4');
    const env = makeEnv(1, {});
    expect(gradePredict(t, 13, undefined, env).truthText).toBe('13,3');
    expect(gradePredict(t, 100, undefined, env).verdictKind).toBe('daleko');
  });
});

describe('8.G2: słownik i ściąga', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(tr.body, tr.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('ściąga: wydruk Pythona z tych samych liczb, bez C#', () => {
    const py = lesson.sheet.python[0];
    expect(py.note).toContain('[0.619 0.361 0.226] 0.253');
    expect(py.note).toContain('47.65 7.2e-07');
    expect(py.note).toContain('14.1 0.225 0.46');
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/);
  });
});
