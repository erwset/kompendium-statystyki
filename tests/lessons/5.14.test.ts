import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import { generateTrajectory, sampleEveryInterval, trackVisitCounts, trackWallCrossings, type Vec3 } from '../../src/world';
import lesson, { PREDICT_LOSS, type State } from '../../src/lessons/5.14/lesson';
import { ANCHOR, catmullRom } from '../../src/lessons/5.14/model';
import { trapDays, trapRatios, SWITCH_DAY } from '../../src/lessons/5.14/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_LOSS]: 30 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

/** długość łamanej liczona pętlą, niezależnie od kodu lekcji */
function polyLength(ps: readonly Vec3[]): number {
  let total = 0;
  for (let i = 1; i < ps.length; i++) total += Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1], ps[i][2] - ps[i - 1][2]);
  return total;
}
const trajOf = (seed: number, dt = 0.05) => generateTrajectory({ dt }, new Rng(seed, 0));

it('przebieg domyślny (ziarno 1): liczby ze specyfikacji', () => {
  const tr = trajOf(DEFAULT);
  expect(tr.truth.pathLength).toBeCloseTo(646.14, 1);
  expect(polyLength(sampleEveryInterval(tr, { interval: 1 }).positions)).toBeCloseTo(579.72, 1);
  expect(polyLength(sampleEveryInterval(tr, { interval: 4 }).positions)).toBeCloseTo(399.38, 1);
  expect(whatAt('prawda')).toContain('646,1 m');
  expect(whatAt('co1')).toContain('579,7 / 646,1 = 0,897');
  expect(whatAt('co4')).toContain('399,4 / 579,7 = 0,689');
  expect(whatAt('co4')).toContain('o 31% krócej');
  const p = lesson.steps[idx('co4')].predict as PredictTask;
  expect(p.samples.correct).toBe(31);
});

it('przeliczenie inną drogą: długości dróg (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const tr = trajOf(seed);
    const l1 = polyLength(sampleEveryInterval(tr, { interval: 1 }).positions), l4 = polyLength(sampleEveryInterval(tr, { interval: 4 }).positions);
    const r1 = (x: number): number => Math.round(x * 10) / 10;
    expect(formulasAt(idx('co1'), states, env)[0].result.value).toBeCloseTo(r1(l1) / r1(tr.truth.pathLength), 9);
    expect(formulasAt(idx('co4'), states, env)[0].result.value).toBeCloseTo(r1(l4) / r1(l1), 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
  for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), `${t.id}`);
  const z2 = task('5.14-z2') as NumericTask;
  for (const line of z2.solution) expect(expectArithmetic(richToPlain(line), 'z2')).toBeGreaterThan(0);
});

it('nazwane pomyłki („75%”, „0–5%”) nigdy nie są „blisko” ani „trafione” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('co4')].predict as PredictTask, z1 = task('5.14-z1') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('co4') + 1];
    const dst = z1.demo!.init(makeEnv(seed, {}));
    for (const g of [75, 60, 0, 3, 5]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
    for (const g of [100, 88, 85, 0, 5, 10]) expect(z1.reveal(g, dst, makeEnv(seed, {})).verdict).toBe('daleko');
    const truth = Number(/\d+/.exec(p.reveal(30, st, env).truthText)![0]);
    expect(p.reveal(truth, st, env).verdict).toBe('trafione');
    const truth8 = Number(/\d+/.exec(z1.reveal(30, dst, makeEnv(seed, {})).truthText)![0]);
    expect(z1.reveal(truth8, dst, makeEnv(seed, {})).verdict).toBe('trafione');
    expect(Math.abs(truth8 - truth)).toBeGreaterThan(5);           // zadanie nie powtarza wyniku predykcji kroku 4
  }
});

it('zadanie z1: zapis co 8 s (nie powtórka kroku 4), kotwica 0,49 i środkowe 90% (ziarna 1–200)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z1 = task('5.14-z1') as PredictTask;
  expect(z1.prompt).toContain('co 8 s');
  expect(z1.title).toBe('Droga przy zapisie 8 razy rzadszym');
  const q: number[] = [];
  for (let seed = 1; seed <= 200; seed++) {
    const tr = trajOf(seed, 4);
    q.push(polyLength(sampleEveryInterval(tr, { interval: 8 }).positions) / polyLength(sampleEveryInterval(tr, { interval: 1 }).positions));
  }
  const sorted = [...q].sort((a, b) => a - b), at = (p: number): number => { const k = (sorted.length - 1) * p, lo = Math.floor(k); return sorted[lo] + (sorted[lo + 1] - sorted[lo]) * (k - lo); };
  expect(Math.abs(q.reduce((a, b) => a + b, 0) / q.length - ANCHOR.taskOverDense)).toBeLessThan(0.005);
  expect(Math.abs(at(0.05) - ANCHOR.taskOverDense90[0])).toBeLessThan(0.005);
  expect(Math.abs(at(0.95) - ANCHOR.taskOverDense90[1])).toBeLessThan(0.005);
  expect(z1.hints[2]).toContain('0,49 × droga z zapisu co 1 s, czyli o 51% krócej; w 90% sesji od 45% do 57%');
});

it('krok 6: sesja pokazowa gubi wizytę w Tunelu przy 8 s; przy gęstym zapisie nie (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const at8 = whatAt('wizyty', seed, { odstep: 8 }), at1 = whatAt('wizyty', seed, { odstep: 1 });
    expect(at8).toContain('w innej sesji tego dnia');
    expect(at8).toMatch(/Tunel w tej sesji: widać \d+ z \d+ wizyt/);
    expect(at1).not.toMatch(/Tunel w tej sesji: widać \d+ z /);
  }
  expect(whatAt('wizyty', DEFAULT, { odstep: 8 })).toContain('widać 6 z 7 wizyt');
});

it('poprawki recenzji: predykcja kroku 4 bez „karty”, piaskownica — prawdziwa prędkość = droga / czas, pułapka 1 — dwa różne „średnio” nazwane', () => {
  const p = lesson.steps[idx('co4')].predict as PredictTask;
  expect(p.prompt).not.toContain('karcie');
  expect(p.prompt).toContain('podaną w pytaniu lekcji i w kroku 2');
  const env = makeEnv(DEFAULT, {}), st = lesson.sandbox.init(env);
  const sp = lesson.sandbox.readouts!(st, env).find((r) => r.label.startsWith('średnia prędkość'))!;
  expect(sp.text.startsWith('1,08')).toBe(true);
  expect(sp.text).toContain('0,67');
  const trap = lesson.traps[0];
  expect(trap.body).not.toContain('zakrętów i postojów');
  const scene = JSON.stringify(trap.demo!.view(trap.demo!.init(env), env));
  expect(scene).toContain('mnożnik z 200 sesji: 0,647');
  expect(trap.demo!.readouts!(trap.demo!.init(env), env).map((r) => r.label)).toContain('średnio w tych 100 sesjach');
});

describe('kotwice z wielu sesji (ziarna 1–100; specyfikacja: 200 sesji)', () => {
  it('ilorazy, przejścia przez ściany, wizyty w Tunelu, krzywa', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const ints = [0.25, 0.5, 1, 2, 4, 8], N = 100;
    const ratio = ints.map(() => 0), walls = ints.map(() => 0), tun = ints.map(() => 0);
    let tunT = 0, smooth = 0, q = 0;
    for (let seed = 1; seed <= N; seed++) {
      const tr = trajOf(seed, 4), L = tr.truth.pathLength;
      tunT += tr.truth.visitCount.tunel;
      const len: number[] = [];
      ints.forEach((h, i) => {
        const s = sampleEveryInterval(tr, { interval: h });
        len.push(polyLength(s.positions));
        ratio[i] += len[i] / L / N;
        walls[i] += trackWallCrossings(s).length / N;
        tun[i] += trackVisitCounts(s).tunel / N;
        if (h === 4) smooth += polyLength(catmullRom(s).positions) / L / N;
      });
      q += len[4] / len[2] / N;
    }
    ints.forEach((h, i) => {
      expect(Math.abs(ratio[i] - ANCHOR.ratio[h]), `iloraz ${h} s`).toBeLessThan(0.01);
      expect(Math.abs(walls[i] - ANCHOR.walls[h]), `ściany ${h} s`).toBeLessThan(0.1 * ANCHOR.walls[h] + 0.05);
    });
    expect(Math.abs(tunT / N - ANCHOR.tunnelTrue)).toBeLessThan(0.15);
    expect(Math.abs(tun[4] - ANCHOR.tunnelAt4)).toBeLessThan(0.15);
    expect(Math.abs(tun[5] - ANCHOR.tunnelAt8)).toBeLessThan(0.15);
    expect(Math.abs(smooth - ANCHOR.smoothAt4)).toBeLessThan(0.01);
    expect(Math.abs(q - ANCHOR.sparseOverDense)).toBeLessThan(0.01);
  });
  it('zapis z próbek nigdy nie jest dłuższy od prawdy; gęsty zapis co 4 s daje te same próbki co co 0,05 s', () => {
    for (const seed of [1, 2, 3]) {
      const a = trajOf(seed), b = trajOf(seed, 4);
      expect(b.truth.pathLength).toBeCloseTo(a.truth.pathLength, 9);
      for (const h of [0.25, 1, 4, 8]) {
        const la = polyLength(sampleEveryInterval(a, { interval: h }).positions);
        expect(polyLength(sampleEveryInterval(b, { interval: h }).positions)).toBeCloseTo(la, 9);
        expect(la).toBeLessThanOrEqual(a.truth.pathLength + 1e-9);
      }
    }
  });
});

it('okrąg wokół filaru i klucz zadania liczbowego', () => {
  const ratio = (h: number): number => { const a = (1.4 * h) / 3; return Math.sin(a / 2) / (a / 2); };
  expect(ratio(1)).toBeCloseTo(0.991, 3);
  expect(ratio(4)).toBeCloseTo(0.861, 3);
  const z2 = task('5.14-z2') as NumericTask;
  expect(z2.answer).toBe(86.1);
  expect(gradeTask(z2, '86,1%').correct).toBe(true);
  expect(gradeTask(z2, '86').correct).toBe(true);
  expect(gradeTask(z2, '99,1').correct).toBe(false);
  expect(gradeTask(z2, '25').correct).toBe(false);
  expect(whatAt('dlaczego')).toContain('0,8036 / 0,9333 = 0,861');
});

it('pułapki: rozrzut ilorazu i skok bez zmiany zachowania', () => {
  const r = trapRatios(DEFAULT);
  expect(Math.max(...r) - Math.min(...r)).toBeGreaterThan(0.1);
  const days = trapDays(DEFAULT), avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const pre = days.filter((d) => d.day < SWITCH_DAY), post = days.filter((d) => d.day >= SWITCH_DAY);
  expect(1 - avg(post.map((d) => d.measured)) / avg(pre.map((d) => d.measured))).toBeGreaterThan(0.2);
  expect(Math.abs(1 - avg(post.map((d) => d.truth)) / avg(pre.map((d) => d.truth)))).toBeLessThan(0.1);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const check = (demo: Demo<unknown>, W: number, H: number, where: string, extra?: (s: unknown) => SceneSpec[]): void => {
    for (const v of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, v.params), st = demo.init(env);
      expect(labelProblems(demo.view(st, env), W, H, `${where} ${v.label}`)).toEqual([]);
      for (const sc of extra?.(st) ?? []) expect(labelProblems(sc, W, H, `${where} ${v.label} (akcja)`)).toEqual([]);
    }
  };
  check(lesson.sandbox, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica', (st) => {
    const env = makeEnv(DEFAULT, {});
    return [lesson.sandbox.view({ ...(st as object), ratios: trapRatios(DEFAULT) }, env)];
  });
  for (const t of lesson.traps) check(t.demo!, AREA.pulapki.W, AREA.pulapki.H, t.id);
  for (const t of lesson.tasks) if ('demo' in t && t.demo) check(t.demo, AREA.zadania.W, AREA.zadania.H, t.id);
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

it('odstęp w kroku 6 i przełącznik w kroku 7 zmieniają stan i tekst', () => {
  for (const h of [0.25, 1, 8]) expect(whatAt('wizyty', DEFAULT, { odstep: h })).toContain(`zapis co ${String(h).replace('.', ',')} s`);
  expect(whatAt('interpolacja', DEFAULT, { gladka: false })).toContain('wyłączony');
  expect(whatAt('interpolacja', DEFAULT, { gladka: true })).toContain('włączony');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((x) => x.why));
    if (t.kind === 'predykcja') for (const g of [0, 30, 75]) texts.push(t.reveal(g, t.demo!.init(env), env).comment);
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  const p = lesson.steps[idx('co4')].predict as PredictTask;
  texts.push(p.prompt, ...p.hints, ...[0, 30, 75].map((g) => p.reveal(g, states[idx('co4') + 1], env).comment));
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
