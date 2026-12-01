import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv, normalizeParams } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ACCEPT, PREDICT_GAP, type State } from '../../src/lessons/4.16/lesson';
import { ALIAS, aliasChanceParts, bellTail, bmPoint, drawsToFirstZero, sumTail } from '../../src/lessons/4.16/model';
import { Rng } from '../../src/stats/rng';
import { aliasPick, buildAliasTable } from '../../src/stats/generators';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_GAP]: 'a21', [PREDICT_ACCEPT]: 67 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const demoEnv = (demo: Demo<unknown>, params: Record<string, string | number | boolean>, seed = DEFAULT) => makeEnv(seed, normalizeParams(demo.params, params));
const sandboxAt = (params: Record<string, string | number | boolean>, seed = DEFAULT) => {
  const env = demoEnv(lesson.sandbox, params, seed), s = lesson.sandbox.init(env);
  return { env, s, view: lesson.sandbox.view(s, env), readouts: lesson.sandbox.readouts?.(s, env) ?? [] };
};
const readout = (rs: Array<{ label: string; text: string }>, label: string): string => rs.find((r) => r.label === label)!.text;
const num = (text: string): number => Number(text.replace(/\s/g, '').replace(',', '.').replace(/[^\d.\-−]/g, '').replace('−', '-'));

describe('rachunki z kroków (liczone inną drogą)', () => {
  it('przerwa, strefa, aliasy, odrzucanie, Box–Muller: wartości wzorów', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f1 = formulasAt(idx('wykladniczy'), states, env), f2 = formulasAt(idx('kategorie'), states, env)[0];
    const f3 = formulasAt(idx('aliasy'), states, env), f4 = formulasAt(idx('odrzucanie'), states, env), f5 = formulasAt(idx('boxmuller'), states, env);
    expect(f1[0].result.value).toBeCloseTo(Math.log(0.5), 9);
    expect(f1[1].result.value).toBeCloseTo(-30 * Math.log(0.5), 9);
    expect(f1[1].result.text).toBe('20,79 s');
    expect(f2.result.value).toBeCloseTo(0.75 - 0.65, 9);
    expect(f3[0].result.value).toBeCloseTo(0.3 * 6, 9);
    expect(f3[1].result.value).toBeCloseTo((1 + 0.3 + 0.1 + 0.4) / 6, 9);
    expect(f4[0].result.value).toBeCloseTo(20 * 0.075, 9);
    expect(f4[1].result.value).toBeCloseTo(1 / 1.5, 9);
    const r = Math.sqrt(-2 * Math.log(0.3)), a = 2 * Math.PI * 0.2;
    [r, a, r * Math.cos(a), r * Math.sin(a), 12 + 1.5 * r * Math.cos(a), 12 + 1.5 * r * Math.sin(a)].forEach((v, i) => expect(f5[i].result.value).toBeCloseTo(v, 9));
    expect(f5.map((f) => f.result.text)).toEqual(['1,552', '1,257', '0,480', '1,476', '12,72 ms', '14,21 ms']);
  });
  it('liczby ze specyfikacji: kwantyle wykładnicze, szansa Holu, ogony sumy 12 i dzwonu', () => {
    [[0.25, 8.63], [0.5, 20.79], [0.8, 48.28], [0.9, 69.08], [0.95, 89.87], [0.99, 138.16]].forEach(([u, t]) => expect(-30 * Math.log(1 - u)).toBeCloseTo(t, 2));
    expect(sumTail(4)).toBeCloseTo(1.7052e-5, 9);
    expect(bellTail(4)).toBeCloseTo(6.3342e-5, 9);
    expect(bellTail(4) / sumTail(4)).toBeCloseTo(3.7146, 3);
    expect(sumTail(3) * 100).toBeCloseTo(0.2014, 3);
    expect(bellTail(3) * 100).toBeCloseTo(0.27, 2);
    expect(sumTail(6)).toBe(0);
    const bm = bmPoint(0.9, 0.25);
    expect(bm.z1).toBeCloseTo(0, 9);
    expect(bm.z2).toBeCloseTo(0.459, 3);
    expect(2 ** -32 * 1e9).toBeCloseTo(0.2328, 3);
    expect(2 ** 32 / 1e9).toBeCloseTo(4.295, 3);
  });
  it('tabela aliasów: progi, aliasy i szanse jak w specyfikacji', () => {
    expect(Array.from(ALIAS.threshold).map((v) => Math.round(v * 100) / 100)).toEqual([1, 0.7, 0.9, 0.6, 0.3, 0.5]);
    expect(Array.from(ALIAS.alias).slice(1)).toEqual([0, 0, 0, 5, 1]);
    expect(ALIAS.steps.map((s) => [s.small, s.large])).toEqual([[4, 5], [5, 1], [1, 0], [3, 0], [2, 0]]);
    [0.3, 0.2, 0.15, 0.1, 0.05, 0.2].forEach((p, i) => expect(aliasChanceParts(ALIAS, i).chance).toBeCloseTo(p, 9));
    expect(aliasPick(ALIAS, 0.75, 0.45)).toBe(5);
    expect(aliasPick(ALIAS, 0.75, 0.1)).toBe(4);
  });
  it('aliasy: częstości 100 000 losowań zgodne z wagami (do 4 błędów standardowych)', () => {
    const w = [0.3, 0.2, 0.15, 0.1, 0.05, 0.2], table = buildAliasTable(w), rng = new Rng(5), n = 100_000, c = new Array(6).fill(0);
    for (let i = 0; i < n; i++) c[aliasPick(table, rng.float(), rng.float())]++;
    w.forEach((p, i) => expect(Math.abs(c[i] / n - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / n)));
  });
  it('odrzucanie: odsetek przyjętych blisko 2/3 (ziarna 1–20), przyjęto dokładnie 800', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS), run = states[0].rej;
      expect(run.samples.length).toBe(800);
      expect(Math.abs(run.rate - 2 / 3)).toBeLessThan(0.065);
      expect(run.samples.every((x) => x >= 10 && x <= 30)).toBe(true);
    }
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(8);
  }
});
it('zdania zależne od losowania są prawdziwe przy każdym ziarnie (1–20, 2, 12345)', () => {
  for (const seed of [...Array.from({ length: 20 }, (_, i) => i + 1), 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t1 = richToPlain(resolveText(lesson.steps[0].what, states[1], env)), s1 = states[1];
    let mean = 0; for (const u of s1.us) mean += -30 * Math.log(1 - u);
    expect(t1).toContain(`średnia z tych przerw wyniosła ${(mean / s1.us.length).toFixed(1).replace('.', ',')} s`);
    const t2 = richToPlain(resolveText(lesson.steps[1].what, states[2], env));
    expect(t2).toContain(`wypadła ${s1.zones.filter((z) => z === 3).length} raz`);
    const t4 = richToPlain(resolveText(lesson.steps[3].what, states[4], env));
    expect(t4).toContain('przyjęto 800 z ');
  }
});
it('predykcje: nazwane pomyłki „daleko”, trafienie „trafione” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const p1 = lesson.steps[0].predict as PredictTask, p4 = lesson.steps[3].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p1.reveal('a21', states[1], env).verdict).toBe('trafione');
    for (const bad of ['a15', 'a30', 'a60']) expect(p1.reveal(bad, states[1], env).verdict).toBe('daleko');
    expect(p4.reveal(67, states[4], env).verdict).toBe('trafione');
    expect(p4.reveal(50, states[4], env).verdict).toBe('daleko');
    expect(p4.reveal(62, states[4], env).verdict).toBe('blisko');
    expect(p4.reveal(60, states[4], env).verdict).toBe('daleko');
    expect(p4.reveal(67, states[4], env).truthText).toContain('66,7%');
    expect(p4.reveal(65, states[4], env).verdict).toBe('blisko');
    expect(p4.reveal(50, states[4], env).comment).toContain('połową');
    expect(p4.reveal(90, states[4], env).comment).toContain('1 / 1,5');
    expect(p4.reveal(90, states[4], env).comment).not.toContain('połową');
    const run = (states[4] as State).rej, exact = (run.rate * 100).toFixed(1) === '66.7', c = String(p4.reveal(67, states[4], env).comment);
    expect(c.includes('trafiło dokładnie'), `ziarno ${seed}`).toBe(exact);
  }
  expect((lesson.steps[0].predict as PredictTask).hints[1]).not.toContain('nie jest jej połową');
});
it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone z komunikatem', () => {
  const z1 = task('4.16-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(48.2831, 3);
  expect(gradeTask(z1, '48,28 s').correct).toBe(true);
  expect(gradeTask(z1, '48,3').correct).toBe(true);
  for (const [bad, word] of [['24', 'jednostajny'], ['6,69', 'zamiast 1 − u'], ['1,61', 'sam logarytm'], ['-48,28', 'ujemna']] as const) {
    const g = gradeTask(z1, bad);
    expect(g.correct, bad).toBe(false);
    expect(g.details.join(' '), bad).toContain(word);
  }
  const z3 = task('4.16-z3') as MethodTask;
  expect(z3.scenarios.map((s) => s.correct)).toEqual(['odwracanie', 'aliasy', 'odcinki', 'boxmuller', 'odrzucanie']);
  expect(richToPlain(z3.scenarios[2].text)).toContain('25% / 45% / 30%');
  const z4 = task('4.16-z4') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(z4.reveal(0, null, env).verdict).toBe('trafione');
  expect(z4.reveal(0.2, null, env).verdict).toBe('blisko');
  expect(z4.reveal(0.459, null, env).verdict).toBe('daleko');
  expect(z4.reveal(0.459, null, env).comment).toContain('promień');
});
it('manipulacja: sufit — poniżej wierzchołka ścięty, na wierzchołku dobrze, wyżej tylko mniej przyjętych', () => {
  const z2 = task('4.16-z2') as ManipulationTask, check = (c: number) => { const env = demoEnv(z2.demo, { sufit: c }); return z2.check(z2.demo.init(env), env); };
  for (const c of [0.02, 0.05, 0.07]) { const r = check(c); expect(r.ok, String(c)).toBe(false); expect(String(r.status)).toContain('ścięty'); }
  expect(check(0.075).ok).toBe(true);
  for (const c of [0.08, 0.1, 0.2]) { const r = check(c); expect(r.ok, String(c)).toBe(false); expect(String(r.status)).toContain('Poprawnie, ale'); }
  expect(String(check(0.08).status)).toContain('62,5%');
  expect(String(check(0.075).status)).toContain('66,7%');
  for (const seed of [DEFAULT, 2, 12345]) for (const c of [0.05, 0.075, 0.2]) {
    const env = demoEnv(z2.demo, { sufit: c }, seed), s = z2.demo.init(env) as { run: { samples: number[]; rate: number } };
    expect(s.run.samples.length).toBe(400);
    if (c === 0.2) expect(Math.abs(s.run.rate - 0.25)).toBeLessThan(0.05);
  }
});
it('pułapka 1: zero w źródle — średnia 2^lampki i ∞ przy wadliwym przepisie', () => {
  let total = 0; const seeds = 200;
  for (let seed = 1; seed <= seeds; seed++) { const rng = new Rng(seed, 7); total += drawsToFirstZero(rng, 8)!; }
  expect(total / seeds).toBeGreaterThan(200);
  expect(total / seeds).toBeLessThan(330);
  const demo = lesson.traps[0].demo as Demo<unknown>;
  const rd = (params: Record<string, string | number | boolean>) => { const env = demoEnv(demo, params), s = demo.init(env); return demo.readouts!(s, env); };
  expect(readout(rd({ lampki: 8, zle: true }), 'przerwa przy u = 0')).toContain('∞');
  expect(readout(rd({ lampki: 8, zle: false }), 'przerwa przy u = 0')).toBe('0 s');
  expect(readout(rd({ lampki: 8 }), 'średnio losowań do pierwszego zera')).toBe('256');
  expect(readout(rd({ lampki: 32 }), 'średnio losowań do pierwszego zera')).toBe('4 294 967 296');
  expect(readout(rd({ lampki: 32 }), 'przy 1 × 10^9 losowań na sekundę')).toBe('zero co 4,3 s');
  expect(readout(rd({ lampki: 32 }), 'w tym losowaniu')).toContain('za dużo');
  expect(readout(rd({ lampki: 8 }), 'w tym losowaniu')).toContain('losowaniach');
  expect(readout(rd({ lampki: 4 }), 'źródło')).toBe('4 lampki, 16 możliwych liczb');
  expect(readout(rd({ lampki: 32 }), 'źródło')).toContain('32 lampki,');
  expect(readout(rd({ lampki: 8 }), 'źródło')).toContain('8 lampek,');
  const body = richToPlain(lesson.traps[0].body);
  expect(body).toContain('4 294 967 296');
  expect(body).toContain('4,3 s');
});
it('pułapka 2: ogony — liczby z rachunku w treści i odczytach', () => {
  const body = richToPlain(lesson.traps[1].body);
  for (const t of ['3,7 raza rzadziej', '1,7 × 10^−5', '6,3 × 10^−5', '0,20% wobec 0,27%']) expect(body, t).toContain(t);
  const demo = lesson.traps[1].demo as Demo<unknown>;
  const rd = (params: Record<string, string | number | boolean>) => { const env = demoEnv(demo, params), s = demo.init(env); return demo.readouts!(s, env); };
  const r4 = rd({ prog: 4 }), r6 = rd({ prog: 6, losowania: 1000 });
  expect(readout(r4, 'dalej niż 4 odchylenia: suma 12 (rachunek)')).toBe('1,7 × 10^−5');
  expect(readout(r4, 'dalej niż 4 odchylenia: dzwon (rachunek)')).toBe('6,3 × 10^−5');
  expect(readout(r4, 'dzwon częściej niż suma 12')).toBe('3,7 raza');
  expect(readout(r6, 'dalej niż 6 odchyleń: suma 12 (rachunek)')).toBe('nigdy');
  expect(readout(r6, 'dzwon częściej niż suma 12')).toBe('suma 12 nigdy nie wychodzi tak daleko');
  const r2 = rd({ prog: 2, losowania: 100_000 });
  expect(readout(r2, 'dzwon częściej niż suma 12')).toBe('1,02 raza');
  expect(readout(r2, 'oczekiwana liczba w tej próbie (dzwon / suma 12)')).toBe('4 550,0 / 4 455,1');
  expect(num(readout(r4, 'w tym losowaniu (dzwon / suma 12)').split('/')[0])).toBeLessThan(25);
});
it('piaskownica: dane domyślne = dane kroku 1; szanse stref i aliasów; odczyty prawdziwe', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), us = states[0].us;
  let m = 0; for (const u of us) m += -30 * Math.log(1 - u);
  const d = sandboxAt({});
  expect(readout(d.readouts, 'średnia z próby')).toBe(`${(m / us.length).toFixed(2).replace('.', ',')} s`);
  expect(readout(d.readouts, 'średnia prawdziwa')).toBe('30 s');
  const z = sandboxAt({ metoda: 'odwracanie', rozklad: 'odcinki' }), counts = states[0].zones;
  expect(readout(z.readouts, 'Hol')).toContain(`${(counts.filter((c) => c === 0).length / 20).toFixed(1).replace('.', ',')}%`);
  for (const metoda of ['aliasy', 'odwracanie']) {
    const r = sandboxAt({ metoda, rozklad: 'odcinki', losowania: 100_000, w0: 10, w1: 10, w2: 10, w3: 10, w4: 10, w5: 50 }).readouts;
    expect(Math.abs(num(readout(r, 'Arena')) - 50), metoda).toBeLessThan(1);
    expect(readout(r, 'Arena')).toContain('rachunek 50,0%');
  }
  const p = sandboxAt({ metoda: 'odwracanie', rozklad: 'pareto', wykladnik: 1.5 }).readouts;
  expect(readout(p, 'odchylenie prawdziwe')).toContain('nieskończone');
  expect(readout(sandboxAt({ metoda: 'odwracanie', rozklad: 'pareto', wykladnik: 3 }).readouts, 'średnia prawdziwa')).toBe('15,00 s');
  const rej = sandboxAt({ metoda: 'odrzucanie', krzywa: 'dwa', sufit: 0.105, losowania: 20_000 }).readouts;
  expect(readout(rej, 'odsetek z rachunku')).toBe('47,6%');
  expect(Math.abs(num(readout(rej, 'odsetek przyjętych z próby')) - 47.6)).toBeLessThan(1.5);
  const cut = sandboxAt({ metoda: 'odrzucanie', sufit: 0.05 }).readouts;
  expect(readout(cut, 'odsetek z rachunku')).toBe('80,8%');
  expect(readout(cut, 'sufit')).toContain('zniekształcony');
  const b = sandboxAt({ metoda: 'boxmuller', losowania: 20_000 }).readouts, s12 = sandboxAt({ metoda: 'suma12', losowania: 20_000 }).readouts;
  expect(Math.abs(num(readout(b, 'średnia z próby')) - 12)).toBeLessThan(0.1);
  expect(Math.abs(num(readout(s12, 'odchylenie z próby')) - 1.5)).toBeLessThan(0.05);
  expect(readout(s12, 'z rachunku dla sumy 12')).toBe('1,7 × 10^−5');
  expect(readout(b, 'z rachunku dla dzwonu')).toBe('6,3 × 10^−5');
  expect(readout(s12, 'dzwon (rachunek)')).toContain('3,7 raza częściej');
  for (const metoda of ['boxmuller', 'suma12']) {
    const r = sandboxAt({ metoda, losowania: 2000 }).readouts, f = readout(r, 'pierwsze losowanie');
    expect(f, metoda).toMatch(/= −?\d,\d{3} → 12 \+ 1,5 × −?\d,\d{3} = \d+,\d{2} ms$/);
    expect(readout(r, 'dalej niż 4 odchylenia: z próby'), metoda).not.toContain('(0)');
  }
  expect(readout(sandboxAt({ metoda: 'suma12', losowania: 2000 }).readouts, 'oczekiwana liczba w tej próbie')).toBe('0,034');
  expect(readout(sandboxAt({ metoda: 'suma12', losowania: 1000 }).readouts, 'oczekiwana liczba w tej próbie')).toBe('0,017');
});
it('piaskownica: czas przeliczenia przy 100 000 losowań < 400 ms w każdym sposobie', () => {
  for (const metoda of ['odwracanie', 'aliasy', 'odrzucanie', 'boxmuller', 'suma12']) {
    const t0 = performance.now(); sandboxAt({ metoda, losowania: 100_000 });
    expect(performance.now() - t0, metoda).toBeLessThan(400);
  }
});
it('podpisy w kadrze: kroki (3 ziarna), piaskownica we wszystkich sposobach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const cases: Array<Record<string, string | number | boolean>> = [
    {}, { rozklad: 'pareto' }, { rozklad: 'pareto', wykladnik: 1.2, losowania: 100 }, { srednia: 1 }, { srednia: 120, losowania: 100_000 }, { rozklad: 'odcinki' }, { metoda: 'aliasy' },
    { metoda: 'aliasy', w0: 60, w1: 1, w2: 1, w3: 1, w4: 1, w5: 1 }, { metoda: 'aliasy', w0: 1, w1: 1, w2: 1, w3: 1, w4: 1, w5: 60 }, { metoda: 'odrzucanie' },
    { metoda: 'odrzucanie', sufit: 0.02 }, { metoda: 'odrzucanie', sufit: 0.2, krzywa: 'dwa' }, { metoda: 'odrzucanie', sufit: 0.05, krzywa: 'dwa', losowania: 100 },
    { metoda: 'boxmuller' }, { metoda: 'boxmuller', mu: 5, sd: 5, losowania: 100 }, { metoda: 'suma12' }, { metoda: 'suma12', mu: 30, sd: 0.5, losowania: 100_000 },
  ];
  for (const c of cases) expect(labelProblems(sandboxAt(c).view, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c)), JSON.stringify(c)).toEqual([]);
  for (const trap of lesson.traps) for (const v of demoVariants(trap.demo!)) {
    const demo = trap.demo as Demo<unknown>, env = demoEnv(demo, v.params);
    expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`), `${trap.id} ${v.label}`).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = (t as { demo?: Demo<unknown> }).demo;
    if (!demo) continue;
    for (const v of demoVariants(demo)) { const env = demoEnv(demo, v.params); expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id} ${v.label}`), `${t.id} ${v.label}`).toEqual([]); }
  }
});
it('czas: setup i każdy krok < 300 ms', () => {
  const env = makeEnv(DEFAULT, {});
  const t0 = performance.now(); let s = lesson.setup(env);
  expect(performance.now() - t0).toBeLessThan(300);
  for (const step of lesson.steps) { const t1 = performance.now(); s = step.apply(s, env); lesson.view(s, env); expect(performance.now() - t1, step.id).toBeLessThan(300); }
});
it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, s.predict.explanation, ...s.predict.hints] : [])])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'dobierz-metode') for (const s of t.scenarios) texts.push(s.text, s.why);
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const term of ['odwracanie dystrybuanty', 'metoda aliasów', 'Box–Muller', 'metoda odrzucania']) expect(findTerm(term)!.lessons).toContain('4.16');
});
