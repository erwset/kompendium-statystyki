/**
 * Lekcja 8.G1 „Test serii (Walda–Wolfowitza)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe przeliczone w Pythonie (scipy, pełne zliczenie ułożeń; docs/specs/8.G1.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import { runsTest } from '../../src/stats/htest';
import lesson, { PREDICT_RANGE } from '../../src/lessons/8.G1/lesson';
import { SEQ, exactRuns, longestRunDist, lessonData, runsProb } from '../../src/lessons/8.G1/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { R: 13, mean: 20.2, variance: 8.96, z: -2.405351177211819, lower: 0.012390496889613556, p: 0.02478099377922711, bellP: 0.01615693126118133, ge28: 0.006000327357390762 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

describe('8.G1: liczby kroków', () => {
  it('wynik testu = przeliczenie w Pythonie, ten sam przy każdym ziarnie', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBe(REF.R);
      expect(r.pValue).toBeCloseTo(REF.p, 10);
      expect(r.steps.find((s) => s.key === 'expectedRuns')!.value).toBeCloseTo(REF.mean, 10);
    }
    // rozkład liczony lokalnie zgadza się z runsTest i sumuje do 1
    let total = 0;
    for (let r = 2; r <= 40; r++) total += runsProb(r, 16, 24);
    expect(total).toBeCloseTo(1, 10);
    expect(exactRuns(13, 16, 24).lower).toBeCloseTo(REF.lower, 10);
  });

  it('ciąg 40 wejść: 16 przycięć, serie inną drogą', () => {
    expect(SEQ.length).toBe(40);
    expect(SEQ.filter((v) => v === 1).length).toBe(16);
    let changes = 0;
    for (let i = 1; i < SEQ.length; i++) if (SEQ[i] !== SEQ[i - 1]) changes++;
    expect(changes + 1).toBe(REF.R);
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
    expect(found).toBeGreaterThan(30);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('serie')).toContain('= 12 + 1 = 13.');
    expect(text('tasowanie')).toContain('od 14 do 26 serii');
    expect(text('srednia')).toContain('2 × 16 × 24 / 40 + 1 = 20,2.');
    expect(text('srednia')).toContain('= 8,96,');
    expect(text('srednia')).toContain('= 2,99.');
    expect(text('srednia')).toContain('(13 − 20,2) / 2,99 = −2,41.');
    expect(text('pwartosc')).toContain('= 0,0124.');
    expect(text('pwartosc')).toContain('2 × 0,0124 = 0,025.');
    expect(text('pwartosc')).toContain('podobnie: 0,016.');
    expect(text('pwartosc')).toContain(`od 28 serii), leży ${REF.ge28.toFixed(4).replace('.', ',')}, a po naszej stronie 0,0124.`);
    expect(text('pwartosc')).toContain('podwojony ogon po stronie wyniku, 2 × 0,0124 = 0,025.');
    expect(text('pwartosc')).toContain(`dałoby ${(REF.lower + REF.ge28).toFixed(4).replace('.', ',')}.`);
    expect(text('srednia').replace(/\s/g, ' ')).toContain('Wariancja = 2 × 16 × 24 × (2 × 16 × 24 − 40) / (40 × 40 × 39) = 768 × 728 / 62 400 = 8,96,');
    expect(text('dane')).toContain('16 przycięć (pomarańczowe) i 24 gładkie wejścia (niebieskie)');
    expect(text('tasowanie')).toContain('te same 16 przycięć i 24 gładkie wejścia:');
    expect(text('efekt')).toContain('16 / 6 = 2,7 wejścia');
    expect(text('efekt')).toContain('16 × (24 + 1) / 40 = 10,');
    expect(text('efekt')).toContain('o 36% mniej');
    expect(richToPlain(resolveText(lesson.steps[idx('efekt')].why, states[idx('efekt') + 1], env))).toContain('1,7 raza');
  });

  it('krok „liczby”: własne wzory dla czasów klatki, scena i podpis mówią, że dolny pas to przycięcia', () => {
    const { env, states } = runSteps(lesson, 1, { kolumna: true });
    const k = idx('liczby');
    const fs = lesson.steps[k].formulas!(states[k + 1], env);
    expect(fs.map((f) => f.result.label)).toEqual(['średnia liczba serii (czasy klatki)', 'z (czasy klatki)']);
    expect(fs.map(numbersLine).join(' | ')).not.toContain('0,025');
    expect(fs[1].result.text).toBe('0,66');
    const v = lesson.view(states[k + 1], env);
    expect(String(v.caption)).toContain('dolny nadal pokazuje przycięcia (R = 13, p = 0,025)');
    const off = runSteps(lesson, 1, { kolumna: false });
    expect(String(lesson.view(off.states[k + 1], off.env).caption)).not.toContain('nadal');
  });

  it('krok „liczby”: rachunek zgodny z runsTest na medianie (inną drogą)', () => {
    const { env, states } = runSteps(lesson, 1);
    const frames = lessonData().frames;
    const r = runsTest(frames, { method: 'exact' });
    const t = richToPlain(resolveText(lesson.steps[idx('liczby')].what, states[idx('liczby') + 1], env));
    expect(t).toContain(`serii: ${r.statistic}.`);
    expect(t).toContain(`p = ${r.pValue < 0.001 ? '< 0,001' : r.pValue.toFixed(3).replace('.', ',')}.`);
  });

  it('karta wypełnia się krok po kroku; rozkład dokładny od kroku „pwartosc”', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const k = idx('pwartosc') + 1;
    expect(views[k - 1].actors.some((a) => a.id === 'null-bars')).toBe(false);
    expect(views[k].actors.some((a) => a.id === 'null-bars')).toBe(true);
    for (const v of views) for (const row of (v.overlays![0] as TableOverlay).rows) expect(row.cells[0].text.length, row.header).toBeLessThanOrEqual(20);
  });

  it('symulacja: ułamek tasowań z ≤ 13 seriami bliski dokładnej szansie', () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      const frac = sim.extreme / sim.values.length;
      expect(Math.abs(frac - REF.lower)).toBeLessThan(4 * Math.sqrt((REF.lower * (1 - REF.lower)) / 10_000));
    }
  });
});

describe('8.G1: obraz', () => {
  it('nakładka mieści się w rezerwie, nic pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, defaultParams(lesson.params))), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { kolumna: false }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, scena zadania', () => {
    for (const kolumna of [true, false]) runSteps(lesson, 1, { kolumna }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    for (const n of [10, 500]) for (const alternate of [false, true]) {
      const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), n, alternate });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      const env = makeEnv(1, defaultParams(demo.params));
      let st = demo.init(env);
      expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, trap.id)).toEqual([]);
      const gen = demo.actions![0].run(st, env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      st = r.value;
      expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} po akcji`)).toEqual([]);
    }
    const z4 = lesson.tasks.find((t) => t.id === '8.G1-z4') as PredictTask;
    const env = makeEnv(1, {});
    expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
  });

  it('animacje: ciągłość', () => {
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });
});

describe('8.G1: predykcja, zadania, pułapki', () => {
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('predykcja zakresu: 14–26 trafione, „losowo = ciągle się zmienia” zawsze daleko', () => {
    const p = lesson.steps[idx('tasowanie')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_RANGE);
    const { env, states } = runSteps(lesson, 1);
    const s = states[idx('tasowanie') + 1];
    expect(gradePredict(p, [14, 26], s, env).verdictKind).toBe('trafione');
    for (const lo of [27, 30, 35]) expect(gradePredict(p, [lo, 40], s, env).verdictKind).toBe('daleko');
    expect(gradePredict(p, [11, 29], s, env).verdictKind).toBe('blisko');
  });

  it('zadanie 1: z = −1,34, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.G1-z1');
    expect(t.answer).toBeCloseTo(-1.3416407865, 8);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([-0.9, -0.67, -2.01]);
    expect(gradeTask(t, '−1,34').correct).toBe(true);
    expect(gradeTask(t, '-1,36').correct).toBe(true);
    expect(gradeTask(t, '−0,90').correct).toBe(false);
    expect(t.explanation).toContain('= 0,33.');
  });

  it('zadanie 3: odpowiedź 20 punktów procentowych na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.G1-z3');
    for (const seed of [1, 2, 3]) {
      const ok = [0, 10, 15, 20, 25].map((d) => {
        const env = makeEnv(seed, { zmiana: d });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
    }
    const env = makeEnv(1, { zmiana: 0 });
    const t0 = performance.now();
    const rate0 = t.demo.readouts!(t.demo.init(makeEnv(99, { zmiana: 0 })), env)[0].value!;
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(rate0).toBeGreaterThan(0.03);
    expect(rate0).toBeLessThan(0.075);
  });

  it('zadanie 4: naprzemienność', () => {
    const t = task<PredictTask>('8.G1-z4');
    const env = makeEnv(1, {});
    expect(gradePredict(t, 'max', null, env).verdictKind).toBe('trafione');
    expect(gradePredict(t, 'srodek', null, env).verdictKind).toBe('daleko');
    expect(gradePredict(t, 'max', null, env).truthText).toContain('120 serii, z = 10,8');
  });

  it('pułapka 1: dokładny rozkład najdłuższej serii jak w specyfikacji', () => {
    const d = longestRunDist(16, 24);
    expect(d.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(d[3]).toBeGreaterThan(0.42);
    expect(d[3]).toBeLessThan(0.45);
    const ge5 = d.slice(5).reduce((a, b) => a + b, 0);
    expect(ge5).toBeGreaterThan(0.15);
    expect(ge5).toBeLessThan(0.175);
  });

  it('pułapka 2: przy lepkości 0,5 alarm rzadziej niż w co piątym świecie, przy 0,7 w większości', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo!;
    const rate = (sticky: number): number => {
      const env = makeEnv(1, { sticky });
      const gen = demo.actions![0].run(demo.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      const w = (r.value as { worlds: { done: number; alarms: number } }).worlds;
      return w.alarms / w.done;
    };
    expect(rate(0.5)).toBeLessThan(0.2);
    expect(rate(0.7)).toBeGreaterThan(0.6);
  });

  it('pułapka 2: podpis zależny od lepkości; kusząca myśl w cudzysłowie', () => {
    const demo = lesson.traps[1].demo!;
    const cap = (sticky: number): string => { const env = makeEnv(1, { sticky }); return String(demo.view(demo.init(env), env).caption); };
    expect(cap(0.4)).toBe('Wejścia niezależne: każdy alarm to fałszywy alarm.');
    expect(cap(0.6)).toBe('Każdy świat ma zarażanie, a test często milczy.');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
  });

  it('piaskownica: przy szansie 95% lepkość podniesiona do granicy, średnio ok. 95% przycięć', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(1, { ...defaultParams(sb.params), p: 0.95, sticky: 0.4, n: 500 });
    const st = sb.init(env) as { w: { sticky: number }; seq: number[] };
    expect(st.w.sticky).toBeCloseTo(0.9 / 0.95, 9);
    expect(st.seq.reduce((a, b) => a + b, 0) / st.seq.length).toBeGreaterThan(0.9);
    const ro = sb.readouts!(st, env).find((r) => r.label === 'lepkość użyta w świecie')!;
    expect(ro.text).toContain('podniesiona');
    const env2 = makeEnv(1, defaultParams(sb.params));
    expect(sb.readouts!(sb.init(env2), env2).find((r) => r.label === 'lepkość użyta w świecie')!.text).toBe('0,40');
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
