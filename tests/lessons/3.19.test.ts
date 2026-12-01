import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { DISTRIBUTION_NODES, DISTRIBUTION_RELATIONS, exponentialDist } from '../../src/stats/dist';
import lesson, { PREDICT_HUB, PREDICT_TAIL, type State } from '../../src/lessons/3.19/lesson';
import { PAIRS, PLACE, alarmTail, caseB, pairGap, smallestN, tFacts, trapFacts } from '../../src/lessons/3.19/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed ?? 1;
const ANSWERS = { [PREDICT_HUB]: 'normal', [PREDICT_TAIL]: 'x2.5' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const gap = (key: string, v: number, corr = false): number => pairGap(key, v, corr).diff;

describe('mapa: dane grafu', () => {
  it('każda strzałka ma oba węzły na scenie; liczby z tablicy', () => {
    expect(DISTRIBUTION_NODES.length).toBe(22);
    expect(DISTRIBUTION_RELATIONS.length).toBe(39);
    for (const n of DISTRIBUTION_NODES) expect(PLACE[n.id], n.id).toBeDefined();
    for (const r of DISTRIBUTION_RELATIONS) { expect(PLACE[r.from]).toBeDefined(); expect(PLACE[r.to]).toBeDefined(); }
    const byKind: Record<string, number> = {};
    for (const r of DISTRIBUTION_RELATIONS) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
    expect(byKind).toEqual({ limit: 12, 'special-case': 9, transformation: 8, sum: 4, process: 2, mixing: 2, conjugate: 2 });
    const into: Record<string, number> = {};
    for (const r of DISTRIBUTION_RELATIONS) into[r.to] = (into[r.to] ?? 0) + 1;
    expect(into.normal).toBe(7);
    expect(into.exponential).toBe(6);
    expect(Math.max(...Object.values(into).filter((v) => v < 7))).toBe(6);
  });
  it('lista piaskownicy = strzałki z suwakiem albo przykładem porównania', () => {
    const want = DISTRIBUTION_RELATIONS.filter((r) => r.slider || r.compare).map((r) => `${r.from}>${r.to}`).sort();
    expect(PAIRS.map((p) => p.key).sort()).toEqual(want);
  });
  it('miejsca węzłów różne', () => {
    const seen = new Set(Object.values(PLACE).map((p) => `${p.col}/${p.row}`));
    expect(seen.size).toBe(DISTRIBUTION_NODES.length);
  });
});

describe('liczby ze specyfikacji (scipy)', () => {
  it('dwumianowy → Poissona przy n × p = 2', () => {
    const want: Array<[number, number]> = [[5, 0.06905], [10, 0.03020], [20, 0.01426], [50, 0.005525], [100, 0.002734], [2000, 0.0001354]];
    for (const [n, v] of want) expect(gap('binomial>poisson', n)).toBeCloseTo(v, 5);
  });
  it('dwumianowy (0,15) → dzwon bez i z poprawką; najmniejsze n', () => {
    const want: Array<[number, number, number]> = [[20, 0.14773, 0.02780], [50, 0.09724, 0.01875], [100, 0.06832, 0.01291], [200, 0.04851, 0.00917], [400, 0.03438, 0.00650]];
    for (const [n, a, b] of want) { expect(gap('binomial>normal', n)).toBeCloseTo(a, 4); expect(gap('binomial>normal', n, true)).toBeCloseTo(b, 4); }
    expect(smallestN()).toBe(41);
    expect(gap('binomial>normal', 40, true)).toBeGreaterThan(0.02);
    let n = 5; while (gap('binomial>normal', n, true) >= 0.01) n++;
    expect(n).toBe(167);
    const B = caseB();
    expect(B.exact).toBeCloseTo(0.067308, 5);
    expect(B.bellPlain).toBeCloseTo(0.030145, 5);
    expect(B.bellCorr).toBeCloseTo(0.058726, 5);
    expect(B.zCorr).toBeCloseTo(1.5654, 3);
    expect(B.zPlain).toBeCloseTo(1.8785, 3);
  });
  it('Poissona → dzwon, ogon, t, pula, gamma', () => {
    for (const [m, v] of [[2.5, 0.04381], [10, 0.02075], [20, 0.01477], [50, 0.009378], [100, 0.00664]]) expect(gap('poisson>normal', m, true)).toBeCloseTo(v, 4);
    const t = alarmTail();
    expect(t.exact).toBeCloseTo(0.0014890, 6);
    expect(t.bell).toBeCloseTo(0.00059285, 6);
    expect(t.ratio).toBeCloseTo(2.51, 2);
    expect(alarmTail(20, 30).exact).toBeCloseTo(0.021818, 5);
    expect(alarmTail(20, 30).bell).toBeCloseTo(0.016824, 5);
    for (const [d, v] of [[4, 0.03767], [9, 0.01723], [19, 0.008252], [29, 0.005424], [99, 0.001596]]) expect(gap('studentT>normal', d)).toBeCloseTo(v, 4);
    expect(tFacts(9).limit).toBeCloseTo(2.2622, 4);
    expect(tFacts(9).falseAlarm).toBeCloseTo(0.08164, 4);
    for (const [p, v] of [[60, 0.05396], [200, 0.014477], [600, 0.004687], [2000, 0.001392]]) expect(gap('hypergeometric>binomial', p)).toBeCloseTo(v, 4);
    for (const [k, v] of [[1, 0.15866], [3, 0.07707], [10, 0.04211], [30, 0.02429], [100, 0.01330]]) expect(gap('gamma>normal', k)).toBeCloseTo(v, 3);
  });
  it('pułapka 1: n = 1 000, p = 0,001', () => {
    const f = trapFacts(0.001);
    expect(f.toNormal.diff).toBeCloseTo(0.06671, 4); // pole dzwonu poniżej −0,5 (specyfikacja: 0,059 — bez tego pola)
    expect(f.toPoisson.diff).toBeCloseTo(0.000184, 5);
    expect(f.zeroExact).toBeCloseTo(0.36770, 4);
    expect(f.zeroPoisson).toBeCloseTo(0.36788, 4);
    expect(f.zeroBell).toBeCloseTo(0.30845, 4);
  });
  it('przypadki szczególne mają różnicę 0', () => {
    for (const [k, v] of [['gamma>exponential', 1], ['weibull>exponential', 1], ['beta>uniform', 1], ['binomial>bernoulli', 1], ['gamma>erlang', 3], ['gamma>chiSquared', 2], ['negativeBinomial>geometric', 1]] as const) expect(gap(k, v), k).toBeLessThan(1e-9);
  });
});

it('krok 2: różnica schodków próby liczona inną drogą (3 ziarna)', () => {
  const E = exponentialDist(1);
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const xs = [...states[idx('dokladne') + 1].sample].sort((a, b) => a - b);
    let worst = 0;
    xs.forEach((x, i) => { worst = Math.max(worst, Math.abs((i + 1) / xs.length - E.cdf(x)), Math.abs(E.cdf(x) - i / xs.length)); });
    const f = formulasAt(idx('dokladne'), states, env)[1];
    expect(Math.abs(f.result.value - worst)).toBeLessThan(2e-5);
    expect(worst).toBeLessThan(0.1);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20 i skrajne suwaki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const runs: Array<[number, Record<string, number>]> = [];
  for (let seed = 1; seed <= 20; seed++) runs.push([seed, {}]);
  for (const def of lesson.params) for (const v of [def.values?.[0] ?? def.min!, def.values?.at(-1) ?? def.max!]) runs.push([DEFAULT, { [def.id]: v }]);
  for (const [seed, params] of runs) {
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${seed} ${JSON.stringify(params)}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
  for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), t.id);
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
});

it('predykcje: typowe pomyłki zawsze „daleko”', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const hub = lesson.steps[idx('dokladne')].predict as PredictTask;
  const tail = lesson.steps[idx('poisson-dzwon')].predict as PredictTask;
  expect(hub.reveal('poisson', states[idx('dokladne') + 1], env).verdict).toBe('daleko');
  expect(hub.reveal('normal', states[idx('dokladne') + 1], env).verdict).toBe('trafione');
  expect(tail.reveal('wcale', states[idx('poisson-dzwon') + 1], env).verdict).toBe('daleko');
  expect(tail.reveal('x2.5', states[idx('poisson-dzwon') + 1], env).verdict).toBe('trafione');
});

it('zadania: klucze, pomyłki, manipulacja na całej siatce', () => {
  const z3 = task('3.19-z3') as NumericTask;
  // „co najwyżej 1” (krok 4 liczy „co najmniej 6”): (1,5 − 3) / 1,597 = −0,939 (Python)
  expect(z3.answer).toBeCloseTo(-0.93926, 4);
  expect(gradeTask(z3, '-0,94').correct).toBe(true);
  expect(gradeTask(z3, '−0,94').correct).toBe(true);
  for (const w of ['-1,25', '-1,57', '1,57', '0,94']) expect(gradeTask(z3, w).correct, w).toBe(false);
  expect(z3.hints[2]).toContain('1,5 − 3 = −1,5; wynik z = −1,5 / 1,597 = −0,94');
  expect(z3.prompt).toContain('„co najwyżej 1 awaria”');
  const m = task('3.19-z2') as ManipulationTask;
  for (let n = 5; n <= 100; n++) {
    const env = makeEnv(DEFAULT, { n });
    expect(m.check(m.demo.init(env), env).ok, `n = ${n}`).toBe(n === 41);
  }
});

it('podpisy w kadrze: kroki, piaskownica (każda strzałka), pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const def of lesson.params) for (const v of [def.values?.[0] ?? def.min!, def.values?.at(-1) ?? def.max!]) {
    runSteps(lesson, DEFAULT, { [def.id]: v }, ANSWERS).views.forEach((view, i) => expect(labelProblems(view, AREA.kroki.W, AREA.kroki.H, `${def.id}=${v}/${i}`)).toEqual([]));
  }
  const sb = lesson.sandbox;
  for (const p of PAIRS) for (const pozycja of [0, 100]) for (const logY of [false, true]) {
    const env = makeEnv(DEFAULT, { strzalka: p.key, pozycja, poprawka: true, prog: logY ? 0.9999 : 0.5, logY });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${p.key} ${pozycja} ${logY}`)).toEqual([]);
  }
  const trapParams: Array<Record<string, number | string | boolean>> = [{}, { p: 0.15, cel: 'poisson' }, { prog: 25, logY: false }, { prog: 45 }];
  for (const t of lesson.traps) for (const params of trapParams) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(params)}`)).toEqual([]);
  }
  const m = task('3.19-z2') as ManipulationTask;
  for (const n of [5, 41, 100]) { const env = makeEnv(DEFAULT, { n }); expect(labelProblems(m.demo.view(m.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z2 n=${n}`)).toEqual([]); }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(findTerm('poprawka na ciągłość')).toBeDefined();
  expect(findTerm('rozkład graniczny')).toBeDefined();
});

describe('poprawki recenzji', () => {
  it('teksty kroków: zgoda czasownika, nawias przy (1 − p), środek kontra ogon, przekształcenia słownie', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(what('mapa')).toContain('Na scenie pojawiają się 22 rozkłady');
    const f = formulasAt(idx('dzwon'), states, env).map((x) => [...x.expr.map((t) => (typeof t === 'string' ? t : t.label))].join(' '));
    expect(f.join('\n')).toContain('szansa awarii p × (1 − p)');
    const pd = what('poisson-dzwon');
    expect(pd).toContain('dzwon myli się względnie mniej: 0,0218 kontra 0,0168, czyli 1,3 raza');
    expect(pd).toContain('różnica (0,0050) jest tu większa niż przy 35 (0,0009)');
    const t35 = alarmTail(), t30 = alarmTail(20, 30);
    expect(t30.exact - t30.bell).toBeGreaterThan(t35.exact - t35.bell);
    expect(what('dokladne')).toContain('minus logarytm naturalny z liczby losowej z przedziału od 0 do 1');
    expect(what('dokladne')).not.toMatch(/−ln|ln\(/);
    expect(what('odpowiedz')).toContain('Logarytmiczno-normalny o dużym rozrzucie');
  });
  it('piaskownica: własne podpisy bez symboli, odczyt ilorazu bez „1 raz”', () => {
    const sb = lesson.sandbox;
    for (const p of PAIRS) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((d) => [d.id, d.default])), strzalka: p.key });
      const v = sb.view(sb.init(env), env);
      expect(v.caption, p.key).toBeTruthy();
      expect(v.caption!, p.key).not.toMatch(/[∞λ"]|→|\bd[12]\b|\bdf\b|\bp × X\b/);
      for (const pos of [0, 100]) {
        const e2 = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((d) => [d.id, d.default])), strzalka: p.key, pozycja: pos });
        const ro = sb.readouts!(sb.init(e2), e2).find((r) => r.label === 'ile razy przybliżenie się myli')!.text;
        expect(ro, `${p.key} ${pos}`).not.toMatch(/\b1 raz\b/);
      }
    }
    const e = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((d) => [d.id, d.default])), strzalka: 'beta>uniform', pozycja: 100 });
    expect(sb.readouts!(sb.init(e), e).find((r) => r.label === 'ile razy przybliżenie się myli')!.text).toBe('bez błędu (te same rozkłady)');
  });
  it('pułapki: zero błędów bez dwunastu zer, ogon 0,00149 jak w kroku 5', () => {
    const trapText = lesson.traps.map((t) => t.body).join('\n');
    expect(trapText).toContain('dokładnie 0,00149, z dzwonu 0,00059');
    for (const t of lesson.traps) {
      const d = t.demo!;
      for (const v of [0, 1]) {
        const env = makeEnv(DEFAULT, Object.fromEntries(d.params.map((p) => [p.id, p.kind === 'slider' ? ((v === 0 ? p.min : p.max) ?? p.default) : p.default])));
        for (const r of d.readouts?.(d.init(env), env) ?? []) expect(r.text, `${t.id} ${r.label}`).not.toMatch(/0,0000000/);
      }
    }
    expect(lesson.sheet.python[0].note).toContain('0,0278 (dwumianowy przy 20 sesjach), potem 0,0673 i 0,0587, potem 0,0148 i 2,51');
  });
});
