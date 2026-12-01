/**
 * Lekcja 8.H4 „I Morana” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z numpy (docs/specs/8.H4.md, przeliczone): I = 0,45184, z = 5,6587 (wariancja przy losowym
 * przestawianiu), inne sąsiedztwa 0,3457 / 0,3144 / 0,3231, szachownica −0,85595, Tunel I = 0,25.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { cardLayoutProblems } from '../../src/engine/testCard';
import lesson, { PREDICT_SLOPE } from '../../src/lessons/8.H4/lesson';
import { describeLesson, demoVariants, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { I: 0.45184220075348935, z: 5.658742580842363, sd: 0.08269880213245033, edge: 0.345716866830516, vertex: 0.31442293290129664, two: 0.32312930454497313, checker: -0.8559547727883404 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const ANSWERS = { [PREDICT_SLOPE]: 0.45 };

describe('8.H4: liczby kroków', () => {
  it('wynik testu = numpy, inną drogą z surowych wartości (niezależnie od ziarna)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.I, 9);
      expect(r.steps.find((s) => s.key === 'z')!.value as number).toBeCloseTo(REF.z, 6);
      expect(Math.sqrt(r.steps.find((s) => s.key === 'variance')!.value as number)).toBeCloseTo(REF.sd, 6);
      // przeliczenie pętlą: sąsiedzi przez wspólną ścianę w siatce 7 × 3 × 3
      const v = states[0].data.values;
      const co = (i: number): number[] => [i % 7, Math.floor(i / 7) % 3, Math.floor(i / 21)];
      let m = 0;
      for (const x of v) m += x;
      m /= v.length;
      let num = 0;
      let den = 0;
      let pairs = 0;
      for (let i = 0; i < v.length; i++) {
        const nb: number[] = [];
        for (let j = 0; j < v.length; j++) {
          const a = co(i);
          const b = co(j);
          if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) === 1) nb.push(j);
        }
        pairs += nb.length;
        num += (v[i] - m) * (nb.reduce((s, j) => s + v[j] - m, 0) / nb.length);
        den += (v[i] - m) ** 2;
      }
      expect(num / den).toBeCloseTo(r.statistic, 12);
      expect(pairs).toBe(276);
      expect(den).toBeCloseTo(130.3565079365079, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
      for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('średnia 16,4 ms, odchylenie 1,4 ms, najwolniejszy woksel 20,3 ms.');
    expect(text('dane')).toContain('średnia 16,4 ms, odchylenie 1,4 ms.');
    expect(text('sasiedzi')).toContain('3 (8 wokseli w narożnikach), 4 (28), 5 (22), 6 (5);');
    expect(text('sasiedzi')).toContain('138 par sąsiadów');
    expect(text('sasiedzi')).toContain('= 73,8 / 4 = 18,45 ms.');
    expect(text('wykres')).toContain('20,3 − 16,37 = 3,93 ms;');
    expect(text('wykres')).toContain('18,45 − 16,37 = 2,08 ms.');
    expect(text('wykres')).toContain('sąsiadami — 20, szybki z szybkimi — 20, wolny z szybkimi — 11, szybki z wolnymi — 12.');
    expect(text('miara')).toContain('= 58,90 / 130,36 = 0,452.');
    expect(text('miara')).toContain('3,93 × 2,08 = 8,17.');
    expect(text('tasowanie')).toContain('= −1 / 62 = −0,016,');
    expect(text('wzor')).toContain('0,4518 − (−0,0161) = 0,4679;');
    const zf = lesson.steps[idx('wzor')].formulas!(states[idx('wzor') + 1], env);
    expect(zf.map((f) => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`)).toEqual(expect.arrayContaining(['0,4518 − (−0,0161) = 0,4679', '< 0,001 = < 0,001']));
    lesson.steps.forEach((st, k) => expect(st.formulas?.(states[k + 1], env).some((f) => f.expr.some((x) => typeof x !== 'string' && x.label === 'wariancja')) ?? false).toBe(false));
    expect(text('wzor')).toContain('0,4679 / 0,0827 = 5,66.');
    expect(text('zalozenia')).toContain('wspólna krawędź I = 0,346, wspólny wierzchołek I = 0,314, do dwóch kroków siatki I = 0,323;');
    expect(text('zalozenia')).toContain('42 pary sąsiadów spośród 138 leżą nad sobą');
    expect(text('zalozenia')).toContain('I = 0,498 zamiast 0,452');
    expect(text('efekt')).toContain('63 sondy niosą najwyżej tyle informacji, co liczba wokseli × (1 − I) / (1 + I) = 63 × 0,55 / 1,45 = 24 niezależne');
    expect(text('efekt')).toContain('górne oszacowanie');
    expect(text('efekt')).toContain('lekcji 10.2');
    expect(text('efekt')).not.toContain('reguła z lekcji 5.19');
  });

  it('symulacja: 9 999 tasowań, środek ok. −1/62, odchylenie ok. wzoru, p = 0,0001 (ziarna 1–3)', () => {
    for (const seed of [1, 2, 3]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(9999);
      const n = sim.values.length;
      const m = sim.values.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(sim.values.reduce((a, b) => a + (b - m) ** 2, 0) / n);
      expect(Math.abs(m + 1 / 62)).toBeLessThan(0.005);
      expect(Math.abs(sd - REF.sd)).toBeLessThan(0.005);
      expect(sim.extreme).toBe(0);
      expect(sim.pValue).toBeCloseTo(1 / 10000, 12);
    }
  });

  it('predykcja nachylenia: pomyłka „prawie 1” daleko, I trafione', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const p = lesson.steps[idx('miara')].predict!;
    const st = states[idx('miara')];
    for (const a of [0.75, 0.9, 1, 0, -0.5]) expect(p.reveal(a, st, env).verdict, String(a)).toBe('daleko');
    expect(p.reveal(0.45, st, env).verdict).toBe('trafione');
    expect(p.reveal(0.65, st, env).verdict).toBe('blisko');
  });
});

describe('8.H4: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(cardLayoutProblems(lesson, makeEnv(1, {}, ANSWERS))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, animacja, piaskownica, pułapki, scena zadania 4', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { views, env, states } = runSteps(lesson, 1, {}, ANSWERS);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const k1 = idx('dane');
    for (const t of [0.2, 0.5, 0.8]) expect(labelProblems(lesson.steps[k1].animate!.frame(states[k1], states[k1 + 1], t, env), AREA.kroki.W, AREA.kroki.H, `animacja ${t}`)).toEqual([]);
    for (const v of demoVariants(lesson.sandbox)) {
      const e = makeEnv(1, v.params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${v.label}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      for (const v of demoVariants(demo)) {
        const e = makeEnv(1, v.params);
        expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.H4-z4');
    for (const answers of [{}, { '8.H4-z4': -0.8 }]) {
      const e = makeEnv(1, {}, answers);
      const view: SceneSpec = z4.demo!.view(z4.demo!.init(e), e);
      expect(labelProblems(view, AREA.zadania.W, AREA.zadania.H, 'zadanie 4')).toEqual([]);
    }
  });

  it('animacje: aktorzy ciągli, klatka szybka', () => {
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const k1 = idx('dane');
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) lesson.steps[k1].animate!.frame(states[k1], states[k1 + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
});

describe('8.H4: piaskownica i pułapki', () => {
  const sandboxI = (params: Params, seed: number): number => {
    const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...params });
    return lesson.sandbox.readouts!(lesson.sandbox.init(e), e).find((r) => r.label === 'I Morana')!.value!;
  };
  const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1];

  it('piaskownica: domyślnie I wysokie, szachownica ujemne, sam szum ≈ 0, wygładzony szum dodatni', () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7];
    expect(median(seeds.map((s) => sandboxI({}, s)))).toBeGreaterThan(0.3);
    expect(median(seeds.map((s) => sandboxI({ szachownica: true }, s)))).toBeLessThan(-0.3);
    const noise = { sila: 0, rog: 0 };
    expect(Math.abs(median(seeds.map((s) => sandboxI(noise, s))))).toBeLessThan(0.12);
    expect(median(seeds.map((s) => sandboxI({ ...noise, wygladzanie: 0.5 }, s)))).toBeGreaterThan(0.3);
    expect(median(seeds.map((s) => sandboxI({ sila: 0, rog: 0, spadek: 0.4 }, s)))).toBeGreaterThan(0.3);
    expect(Math.abs(median(seeds.map((s) => sandboxI({ sila: 0, rog: 0, spadek: 0.4, prosta: true }, s))))).toBeLessThan(0.12);
  });

  it('pułapka 1: spadek daje I jak dane i alarm prawie zawsze; po odjęciu prostej I ≈ 0 i alarm ≈ 5% (ziarna 1–2)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo as Demo<{ worlds: { meanI: number[]; alarm: number[] } }>;
    for (const seed of [1, 2]) {
      const w = demo.init(makeEnv(seed, { spadek: true, prosta: false })).worlds;
      expect(w.meanI[0]).toBeGreaterThan(0.38);
      expect(w.meanI[0]).toBeLessThan(0.54);
      expect(w.alarm[0]).toBeGreaterThan(0.97);
      expect(Math.abs(w.meanI[1])).toBeLessThan(0.06);
      expect(w.alarm[1]).toBeLessThan(0.09);
    }
  });

  it('pułapka 2: najlepsza z czterech definicji ponad dwa razy częściej niż ustalona z góry (1 000 map)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo as Demo<{ maps: number; fixed: number; best: number }>;
    const env = makeEnv(1, {});
    let st = demo.init(env);
    for (let k = 0; k < 10; k++) {
      const g = demo.actions![0].run(st, env);
      let r = g.next();
      while (!r.done) r = g.next();
      st = r.value;
    }
    expect(st.maps).toBe(1000);
    expect(st.fixed / st.maps).toBeLessThan(0.08);
    expect(st.best / st.fixed).toBeGreaterThan(2);
  });
});

describe('8.H4: zadania', () => {
  it('zadanie 1: I = 0,25, pomyłki 0,5 i 0,83', () => {
    const t = task<NumericTask>('8.H4-z1');
    expect(t.answer).toBeCloseTo(0.25, 12);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100).sort((a, b) => a - b)).toEqual([0.5, 0.83]);
    expect(gradeTask(t, '0,25').correct).toBe(true);
    expect(gradeTask(t, '0,26').correct).toBe(true);
    expect(gradeTask(t, '0,5').correct).toBe(false);
    expect(t.solution.join(' ')).not.toContain('+ −');
  });

  it('zadanie 3: odpowiedź 0,3 na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H4-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [0, 0.1, 0.2, 0.3, 0.5].map((a) => {
        const e = makeEnv(seed, { ...defaultParams(t.demo.params), a });
        return gradeManipulation(t, t.demo.init(e), e).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
    }
  });

  it('zadanie 4: szachownica I = −0,856; 0 daleko, −0,86 trafione', () => {
    const t = task<PredictTask>('8.H4-z4');
    const e = makeEnv(1, {});
    const st = t.demo!.init(e);
    const r = t.reveal(-0.86, st, e);
    expect(r.verdict).toBe('trafione');
    expect(r.truthText).toBe('−0,856');
    expect(t.reveal(0, st, e).verdict).toBe('daleko');
    expect(t.reveal(-0.3, st, e).verdict).toBe('blisko');
    expect(t.prompt).toContain('32 najwolniejsze w wokselach');
    expect(t.prompt).toContain('31 najszybszych w pozostałych');
  });

  it('predykcja nachylenia: wyjaśnienie bez „uśredniania”, piaskownica: szachownica bez efektywnej liczebności', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_SLOPE)!.predict!;
    expect(p.explanation).toContain('jaką część odchylenia woksela mają średnio jego sąsiedzi');
    expect(p.explanation).not.toContain('uśrednianie');
    const e = makeEnv(1, { ...defaultParams(lesson.sandbox.params), szachownica: true });
    const r = lesson.sandbox.readouts!(lesson.sandbox.init(e), e).find((x) => x.label.startsWith('efektywna liczebność'))!;
    expect(r.text).toBe('— (górna granica tylko dla I ≥ 0)');
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(String(tr.body), String(tr.claim));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

