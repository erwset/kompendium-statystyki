import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, Params, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_MODE, PREDICT_REST, litRows, type State } from '../../src/lessons/3.11/lesson';
import { sandbox } from '../../src/lessons/3.11/sandbox';
import { sumData, type MixState, type SumState } from '../../src/lessons/3.11/traps';
import { z3Check, z3Fit, type Z3State } from '../../src/lessons/3.11/tasks';
import { K0, LOAD, N, NB, P_WIN, RATE0, ROWS, SPAN0, WINDOW, binCounts, completion, countAbove, residual, tallest, gammaFrom } from '../../src/lessons/3.11/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_MODE]: 'ok2', [PREDICT_REST]: 'wiecej' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const BROKEN = /\bNaN\b|\bundefined\b|\bInfinity\b/;

// Niezależne liczenie: Poisson przez e^(−m) m^j / j!, Erlang przez sumę, bez funkcji z model.ts.
const poissonTerm = (j: number, m: number): number => {
  let f = 1;
  for (let i = 2; i <= j; i++) f *= i;
  return (Math.exp(-m) * m ** j) / f;
};
const poissonUpTo = (j: number, m: number): number => {
  let s = 0;
  for (let i = 0; i <= j; i++) s += poissonTerm(i, m);
  return s;
};

it('przebieg domyślny: kryteria ziarna', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[idx('lustro') + 1];
  const xs = completion(s.u, N, K0, RATE0);
  const top = tallest(binCounts(xs, SPAN0 / NB, NB));
  expect(top).toHaveLength(1);
  expect(top[0]).toBeGreaterThanOrEqual(7);
  expect(top[0]).toBeLessThanOrEqual(9);
  const over = countAbove(xs, WINDOW) / N;
  expect(over).toBeGreaterThanOrEqual(0.09);
  expect(over).toBeLessThanOrEqual(0.11);
  let sum = 0;
  for (const v of xs) sum += v;
  const m = sum / N;
  let sq = 0;
  for (const v of xs) sq += (v - m) ** 2;
  expect(m).toBeGreaterThan(2.45);
  expect(m).toBeLessThan(2.55);
  expect(Math.sqrt(sq / N)).toBeGreaterThan(1.09);
  expect(Math.sqrt(sq / N)).toBeLessThan(1.15);
  expect([1, 2]).toContain(litRows(s));
  const r = residual(gammaFrom(s.uL, LOAD.shape, LOAD.scale), LOAD.wait, LOAD.next);
  expect(r.within / r.n).toBeGreaterThan(0.51);
  expect(r.within / r.n).toBeLessThan(0.59);
  expect(r.excess / r.n).toBeGreaterThan(1.1);
  expect(r.excess / r.n).toBeLessThan(1.28);
});

it('przeliczenie inną drogą: lustro, średnia i odchylenie Erlanga (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const f = formulasAt(idx('lustro'), states, env);
    // lustro: Poisson ze średnią tempo × okno, najwyżej k − 1 zdarzeń
    expect(f[0].result.value).toBe(RATE0 * WINDOW);
    expect(f[1].result.value).toBeCloseTo(poissonUpTo(K0 - 1, RATE0 * WINDOW), 3);
    expect(P_WIN).toBeCloseTo(0.0996, 4);
    // dane: odsetek z pętli po surowych przerwach gracza
    const s = states[idx('lustro') + 1];
    let over = 0;
    for (let i = 0; i < N; i++) {
      let t = 0;
      for (let j = 0; j < K0; j++) t += -Math.log1p(-s.u[i * 24 + j]) / RATE0;
      if (t > WINDOW) over++;
    }
    expect(f[2].result.value).toBeCloseTo(over / N, 4);
    // krok 2: średnia, wariancja, odchylenie
    const g = formulasAt(idx('erlang'), states, env);
    expect(g[0].result.value).toBeCloseTo(K0 / RATE0, 9);
    expect(g[2].result.value).toBeCloseTo(K0 * (1 / RATE0) ** 2, 9);
    expect(g[3].result.value).toBeCloseTo(Math.sqrt(1.25), 2);
  }
});

it('suwak k: średnia k / tempo, odchylenie pierwiastek z k / tempo, bez NaN (k = 1, 5, 20)', () => {
  for (const k of [1, 5, 20]) {
    const { states, env, views } = runSteps(lesson, DEFAULT, { k }, ANSWERS);
    const st = states[idx('erlang') + 1];
    expect(st.k).toBe(k);
    const g = formulasAt(idx('erlang'), states, env);
    expect(g[0].result.value).toBeCloseTo(k / RATE0, 2);
    expect(g[4].result.value).toBeCloseTo(1 / Math.sqrt(k), 1);
    expect(richToPlain(resolveText(lesson.steps[idx('erlang')].what, st, env))).not.toMatch(BROKEN);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `k=${k}/${i}`)).toEqual([]));
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, k = 5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(0);
  }
});

it('składniki wzorów przy skrajnych suwakach (k, kształt, skala)', () => {
  for (const params of [{ k: 1 }, { k: 20 }, { ksztalt: 0.5, skala: 0.05 }, { ksztalt: 20, skala: 5 }, { ksztalt: 1, skala: 1 }, { ksztalt: 7.3, skala: 2.35 }] as Params[]) {
    for (const seed of [DEFAULT, 2]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `${JSON.stringify(params)} ${step.id}`);
        expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${JSON.stringify(params)} ${step.id}`);
      });
    }
  }
});

it('lustro: rzędy świecące w scenie = rzędy z czasem dłuższym niż okno (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, views } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('lustro') + 1];
    const pasy = views[idx('lustro') + 1].actors.find((a) => a.kind === 'blocks' && a.id === 'pasy');
    const lit = pasy && pasy.kind === 'blocks' ? pasy.items.length : -1;
    expect(lit, `ziarno ${seed}`).toBe(litRows(s));
    // niezależnie: rząd świeci, gdy w oknie jest najwyżej k − 1 interakcji
    let manual = 0;
    for (let i = 0; i < ROWS; i++) {
      let t = 0;
      let inWindow = 0;
      for (let j = 0; j < 24; j++) {
        t += -Math.log1p(-s.u[i * 24 + j]) / RATE0;
        if (t <= WINDOW) inWindow++;
      }
      if (inWindow <= K0 - 1) manual++;
    }
    expect(manual, `ziarno ${seed}`).toBe(lit);
  }
});

it('mieszanka temp: średnia 3,33 i odchylenie 2,36 liczone inną drogą, kształt 2,0', () => {
  // połowa graczy ma tempo 1, połowa 3: E[T] = (5/1 + 5/3) / 2, E[T²] = (5/1² + 25/1² + 5/3² + 25/3²) / 2 (Gamma: Var = k/λ², E² = (k/λ)²)
  const m = (5 / 1 + 5 / 3) / 2;
  const ex2 = (5 / 1 + 25 / 1 + 5 / 9 + 25 / 9) / 2;
  const sd = Math.sqrt(ex2 - m * m);
  expect(m).toBeCloseTo(3.3333, 3);
  expect(sd).toBeCloseTo(2.357, 3);
  expect((m / sd) ** 2).toBeCloseTo(2.0, 6);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const xs = completion(states[0].u, N, K0, RATE0, true);
  let sum = 0;
  for (const v of xs) sum += v;
  expect(Math.abs(sum / N - m)).toBeLessThan(5 * (sd / Math.sqrt(N)));
});

it('pułapki: dane z tej samej puli, przełączniki zmieniają kształt, nie średnią', () => {
  const trap1 = lesson.traps[0].demo as Demo<SumState>;
  const a = trap1.init(makeEnv(DEFAULT, { suma: false }));
  const b = trap1.init(makeEnv(DEFAULT, { suma: true }));
  const sdOf = (xs: Float64Array): number => {
    let m = 0;
    for (const v of xs) m += v;
    m /= xs.length;
    let q = 0;
    for (const v of xs) q += (v - m) ** 2;
    return Math.sqrt(q / xs.length);
  };
  const meanOf = (xs: Float64Array): number => xs.reduce((p, v) => p + v, 0) / xs.length;
  expect(Math.abs(meanOf(sumData(a)) - meanOf(sumData(b)))).toBeLessThan(0.15);
  expect(sdOf(sumData(a))).toBeGreaterThan(2 * sdOf(sumData(b)));
  const readA = trap1.readouts!(a, makeEnv(DEFAULT, {})).map((r) => r.text);
  expect(readA.join(' ')).not.toMatch(BROKEN);
  const trap2 = lesson.traps[1].demo as Demo<MixState>;
  const off = trap2.readouts!(trap2.init(makeEnv(DEFAULT, { mieszane: false })), makeEnv(DEFAULT, {}));
  const on = trap2.readouts!(trap2.init(makeEnv(DEFAULT, { mieszane: true })), makeEnv(DEFAULT, {}));
  const shapeOff = Number(off[2].text.replace(',', '.'));
  const shapeOn = Number(on[2].text.replace(',', '.'));
  expect(shapeOn).toBeGreaterThan(1.8);
  expect(shapeOn).toBeLessThan(2.2);
  expect(shapeOff).toBeGreaterThan(4);
});

it('predykcja przed krokiem 2: pomyłka „tuż przy zerze” zawsze „daleko”, ok. 2 min zawsze trafione (ziarna 1–20)', () => {
  const p = lesson.steps[idx('erlang')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('erlang') + 1];
    expect(p.reveal('zero', st, env).verdict).toBe('daleko');
    expect(p.reveal('ok5', st, env).verdict).toBe('daleko');
    expect(p.reveal('ok25', st, env).verdict).toBe('blisko');
    expect(p.reveal('ok2', st, env).verdict).toBe('trafione');
    expect(p.reveal('ok2', st, env).truthText).toMatch(/min/);
  }
});

it('predykcja przed krokiem 5: brak pamięci „taka sama” zawsze „daleko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('pamiec')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('pamiec') + 1];
    expect(p.reveal('tyle', st, env).verdict).toBe('daleko');
    expect(p.reveal('mniej', st, env).verdict).toBe('daleko');
    expect(p.reveal('wiecej', st, env).verdict).toBe('trafione');
    const r = residual(gammaFrom(st.uL, LOAD.shape, LOAD.scale), LOAD.wait, LOAD.next);
    expect(r.within / r.n).toBeGreaterThan(0.4);
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('3.11-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(3.4641, 4);
  expect(gradeTask(z1, '3,46 min').correct).toBe(true);
  expect(gradeTask(z1, '3,5').correct).toBe(true);
  const generic1 = JSON.stringify(gradeTask(z1, '999').details);
  for (const wrong of ['12', '6', '0,87', '2,45']) {
    const r = gradeTask(z1, wrong);
    expect(r.correct, wrong).toBe(false);
    expect(JSON.stringify(r.details), wrong).not.toBe(generic1);
  }
  const z2 = task('3.11-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(poissonUpTo(4, 6), 9);
  expect(z2.answer).toBeCloseTo(0.285, 3);
  expect(gradeTask(z2, '0,285').correct).toBe(true);
  expect(gradeTask(z2, '0,29').correct).toBe(true);
  const generic2 = JSON.stringify(gradeTask(z2, '0,9').details);
  for (const wrong of ['0,715', '0,301', '0,446']) {
    const r = gradeTask(z2, wrong);
    expect(r.correct, wrong).toBe(false);
    expect(JSON.stringify(r.details), wrong).not.toBe(generic2);
  }
});

it('zadanie 3 (dopasuj gammę): warunek z danych bieżącego ziarna, siatka ustawień × ziarna', () => {
  const z3 = task('3.11-z3') as ManipulationTask;
  const demo = z3.demo as Demo<Z3State>;
  for (const seed of [DEFAULT, 2, 12345, 7]) {
    const env0 = makeEnv(seed, {});
    const f = z3Fit(demo.init(env0).xs);
    expect(f.shape).toBeGreaterThan(2);
    expect(f.shape).toBeLessThan(4.5);
    for (const shape of [0.5, 1, 2, 2.7, 3, 3.3, 5, 20]) {
      for (const scale of [0.05, 0.5, 0.75, 0.8, 0.85, 1, 5]) {
        const env = makeEnv(seed, { ksztalt: shape, skala: scale });
        const st = demo.init(env);
        const verdict = z3Check(st);
        const expected = Math.abs(shape - f.shape) <= 0.3 && Math.abs(scale - f.scale) <= 0.08;
        expect(verdict.ok, `${seed}: ${shape}/${scale}`).toBe(expected);
        expect(verdict.status).not.toMatch(BROKEN);
      }
    }
  }
  const envC = makeEnv(DEFAULT, z3.samples.correct);
  expect(z3Check(demo.init(envC)).ok).toBe(true);
  const envW = makeEnv(DEFAULT, z3.samples.wrong);
  expect(z3Check(demo.init(envW)).ok).toBe(false);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, zadanie z demo', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sbCheck = (params: Record<string, number | boolean>, where: string): void => {
    const env = makeEnv(DEFAULT, params);
    const st = sandbox.init(env);
    const v = sandbox.view(st, env);
    expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, where)).toEqual([]);
    const texts = [...(sandbox.readouts?.(st, env) ?? []).map((r) => `${r.label} ${r.text}`), ...(sandbox.formulas?.(st, env) ?? []).map(formulaText)];
    expect(texts.join(' | '), where).not.toMatch(BROKEN);
    for (const f of sandbox.formulas?.(st, env) ?? []) expectArithmetic(formulaText(f), where);
  };
  for (const n of [100, 2000, 5000]) for (const gamma of [false, true]) for (const mieszane of [false, true]) sbCheck({ n, gamma, mieszane }, `n=${n} gamma=${gamma} mix=${mieszane}`);
  for (const k of [1, 20]) for (const tempo of [0.2, 10]) for (const prog of [0, 4, 15]) sbCheck({ k, tempo, prog, wykladniczy: true }, `k=${k} tempo=${tempo} prog=${prog}`);
  for (const ksztalt of [0.5, 1, 20]) for (const skala of [0.05, 5]) sbCheck({ gamma: true, ksztalt, skala, wykladniczy: true }, `gamma ${ksztalt}/${skala}`);
  for (const t of lesson.traps) {
    const demo = t.demo as Demo<unknown>;
    for (const p of demo.params) {
      for (const value of [false, true]) {
        const env = makeEnv(DEFAULT, { [p.id]: value });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${p.id}=${value}`)).toEqual([]);
      }
    }
  }
  const z3 = (task('3.11-z3') as ManipulationTask).demo as Demo<Z3State>;
  for (const [ksztalt, skala] of [[1, 1], [0.5, 0.05], [20, 5], [3, 0.8]]) {
    const env = makeEnv(DEFAULT, { ksztalt, skala });
    expect(labelProblems(z3.view(z3.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${ksztalt}/${skala}`)).toEqual([]);
  }
});

it('piaskownica: domyślne ustawienia dają te same czasy co krok 2, trzy szanse blisko siebie', () => {
  const env = makeEnv(DEFAULT, {});
  const st = sandbox.init(env);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const xs = completion(states[0].u, N, K0, RATE0);
  const reads = sandbox.readouts!(st, env);
  const get = (frag: string): string => reads.find((r) => r.label.includes(frag))!.text;
  const sumAll = xs.reduce((a, b) => a + b, 0);
  expect(get('średnia — dane')).toContain(`${(Math.round((sumAll / N) * 100) / 100).toFixed(2).replace('.', ',')} min`);
  expect(get('wzór Erlanga')).toBe(get('lustro Poissona'));
  const over = countAbove(xs, WINDOW);
  expect(get('— dane (')).toBe((Math.round((over / N) * 10000) / 10000).toFixed(4).replace('.', ','));
  // przy ustawieniach lekcji kształt odczytany z danych jest w pobliżu liczby etapów
  expect(Number(get('kształt').replace(',', '.'))).toBeGreaterThan(4);
  expect(Number(get('kształt').replace(',', '.'))).toBeLessThan(6.5);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    const frames: SceneSpec[] = [];
    for (let i = 1; i < 20; i++) frames.push(step.animate.frame(states[k], states[k + 1], i / 20, env));
    expect((performance.now() - t0) / 19).toBeLessThan(8);
    for (const f of frames) expect(labelProblems(f, AREA.kroki.W, AREA.kroki.H, `${step.id}`)).toEqual([]);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const step of lesson.steps) {
    const p = step.predict;
    if (p) texts.push(p.prompt, p.explanation, ...p.hints);
  }
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const name of ['rozkład Erlanga', 'rozkład gamma', 'parametr kształtu', 'parametr skali']) expect(findTerm(name), name).toBeDefined();
});

it('terminy nowe nie padają przed wprowadzeniem; ściąga bez C#', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const early = [resolveText(lesson.question, states[0], env), lesson.steps[0].predict?.prompt ?? '', resolveText(lesson.steps[idx('maszyna')].what, states[1], env), resolveText(lesson.steps[idx('maszyna')].why, states[1], env), (lesson.steps[idx('erlang')].predict as PredictTask).prompt].join(' ');
  expect(early).not.toMatch(/Erlang/);
  expect(early).not.toMatch(/gamma|parametr|skal/i);
  const doGamma = [resolveText(lesson.steps[idx('lustro')].what, states[idx('lustro') + 1], env), resolveText(lesson.steps[idx('lustro')].why, states[idx('lustro') + 1], env)].join(' ');
  expect(doGamma).not.toMatch(/gamma|parametr kształtu|parametr skali/i);
  expect(Object.keys(lesson.sheet)).not.toContain('csharp');
  expect(JSON.stringify(lesson.sheet)).not.toMatch(/C#|csharp/i);
});

it('ściąga: wydruk Pythona zgodny z modelem, liczby w kodzie z stałych', () => {
  const note = lesson.sheet.python[0].note ?? '';
  expect(note).toContain('średnia 2,5 i odchylenie 1,118; mediana 2,34 i 90. percentyl 4,0; obie szanse 0,0996');
  expect(Math.sqrt(1.25)).toBeCloseTo(1.118, 3);
  expect(P_WIN).toBeCloseTo(0.0996, 4);
  expect(lesson.sheet.python[0].code).toContain('stats.gamma(a=5, scale=0.5)');
  expect(lesson.sheet.python[0].code).toContain('stats.poisson(8).cdf(4)');
  expect(lesson.sheet.sql.map((q) => q.code).join(' ')).toContain('nr = 5');
  expect(lesson.sheet.links.every((l) => l.label.length > 0 && !/^\d/.test(l.label))).toBe(true);
});

it('poprawki recenzji: pamięć przez lustro Poissona, odmiana, wzory słowne', () => {
  // krok „pamiec”: dalsze czekanie liczone bez całki = (3·P0 + 2·P1 + 1·P2) / (P0 + P1 + P2) × 0,8
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('pamiec');
  const fs = formulasAt(k, states, env);
  const lam = LOAD.wait / LOAD.scale;
  const ps = [0, 1, 2].map((j) => poissonTerm(j, lam));
  const left = ((3 * ps[0] + 2 * ps[1] + ps[2]) / (ps[0] + ps[1] + ps[2])) * LOAD.scale;
  expect(left).toBeCloseTo(1.1905, 3);
  expect(formulaText(fs.at(-2)!)).toBe('3 × 0,0235 + 2 × 0,0882 + 1 × 0,1654 = 0,4123');
  expect(fs.at(-2)!.note).toContain('3,75');
  expect(formulaText(fs.at(-1)!)).toBe('0,4123 / 0,2771 × 0,8 = 1,19');
  expect(fs.map((g) => g.result.label).join(' ')).not.toContain('rachunku całkowego');
  // krok „lustro”: „były najwyżej 4 interakcje”, czasownik zgodny z liczbą rzędów
  const lustro = richToPlain(resolveText(lesson.steps[idx('lustro')].what, states[idx('lustro') + 1], env));
  expect(lustro).toContain('były najwyżej 4 interakcje');
  expect(lustro).not.toMatch(/było najwyżej 4 interakcji|świeci [2-4] rzęd/);
  // krok „erlang”: „pierwiastek z wariancji …”, bez „zapowiedzi” wcześniejszej lekcji
  const erl = formulasAt(idx('erlang'), states, env).map((g) => g.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' '));
  expect(erl.join(' | ')).toContain('pierwiastek z wariancji czasu zadania');
  expect(richToPlain(resolveText(lesson.steps[idx('erlang')].what, states[idx('erlang') + 1], env))).toContain('jak w lekcji 3.9');
  // pułapka 1: 0,202 (trzy miejsca) wszędzie, wzór Poissona z liczbą w każdym składniku
  const trap1 = lesson.traps[0];
  expect(trap1.body).toContain('0,202 zamiast 0,0996');
  expect(trap1.body).toContain('najwyższe słupki tuż przy zerze');
  const d1 = trap1.demo as Demo<SumState>;
  const offS = d1.init(makeEnv(DEFAULT, { suma: false }));
  const onS = d1.init(makeEnv(DEFAULT, { suma: true }));
  expect(d1.readouts!(offS, env).map((r) => r.text)).toContain('0,202');
  expect(formulaText(d1.formulas!(offS, env)[1])).toContain('= 0,202');
  expect(formulaText(d1.formulas!(onS, env)[1])).toBe('szansa Poissona ze średnią 8 dla 0 do 4 interakcji = 0,0996');
  // pułapka 2: gamma pasuje „lepiej, ale nie idealnie”
  expect(lesson.traps[1].body).toContain('pasuje dużo lepiej, choć nie idealnie');
  // zadanie 2, podpowiedź 3: każdy składnik nazwany
  expect((task('3.11-z2') as NumericTask).hints[2]).toContain('Szansa = szansa 0 interakcji + szansa 1 + szansa 2 + szansa 3 + szansa 4 =');
  // piaskownica przy k = 1: „dla 0 interakcji”
  const sbEnv = makeEnv(DEFAULT, { ...Object.fromEntries(sandbox.params.map((p) => [p.id, p.default])), k: 1 } as Params);
  const notes = (sandbox.formulas!(sandbox.init(sbEnv), sbEnv) ?? []).map((g) => g.note ?? '').join(' ');
  expect(notes).toContain('dla 0 interakcji');
  expect(notes).not.toContain('0 do 0');
  // ściąga i słownik: pierwiastek w nawiasie
  expect(lesson.sheet.words.map((w) => w.formula).join(' ')).toContain('(pierwiastek z k) / tempo = (pierwiastek z kształtu) × skala');
  expect(findTerm('rozkład gamma')!.definition).toContain('(pierwiastek z kształtu) × skala');
});
