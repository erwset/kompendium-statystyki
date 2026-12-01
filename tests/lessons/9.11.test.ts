import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_EFFECTIVE, type State } from '../../src/lessons/9.11/lesson';
import { G0, M0, MU0, SIGMA0, SIM_REPS, TAU0, WORLD_MEAN, groupedHalfOf, designEffect } from '../../src/lessons/9.11/model';
import { Z2_ID } from '../../src/lessons/9.11/tasks';
import { randomInterceptModel } from '../../src/stats/models';
import { Rng, streamSeed } from '../../src/stats/rng';
import { tQuantile } from '../../src/stats/dist';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_EFFECTIVE]: 88 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plain = (st: State[], env: ReturnType<typeof makeEnv>, id: string, field: 'what' | 'why'): string =>
  richToPlain(resolveText(lesson.steps[idx(id)][field], st[idx(id) + 1], env));
const defaults = (demo: Demo<any>): Params => Object.fromEntries(demo.params.map((p) => [p.id, p.default]));

describe('dane główne: liczby kroków 1–4 są stałe (3 ziarna), liczone inną drogą', () => {
  it('rozrzut, korelacja, efekt schematu, przedziały', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const d = states[idx('sesje') + 1].data!, f = states[idx('sesje') + 1].fit!;
      const G = d.G, m = d.sizes[0], n = d.n;
      const gm: number[] = [];
      let total = 0;
      for (let j = 0; j < G; j++) { let s = 0; for (let k = 0; k < m; k++) s += d.values[j * m + k]; gm.push(s / m); total += s; }
      const grand = total / n;
      let ssw = 0, ssAll = 0;
      for (let j = 0; j < G; j++) for (let k = 0; k < m; k++) { ssw += (d.values[j * m + k] - gm[j]) ** 2; ssAll += (d.values[j * m + k] - grand) ** 2; }
      let ssb = 0; for (const g of gm) ssb += m * (g - grand) ** 2;
      const within = ssw / (n - G), msb = ssb / (G - 1), between = (msb - within) / m, icc = between / (between + within), deff = 1 + (m - 1) * icc;
      expect(f.within).toBeCloseTo(within, 9); expect(f.msb).toBeCloseTo(msb, 9); expect(f.between).toBeCloseTo(between, 9);
      expect(f.icc).toBeCloseTo(icc, 9); expect(f.deff).toBeCloseTo(deff, 9); expect(f.effN).toBeCloseTo(n / deff, 9);
      const seNaive = Math.sqrt(ssAll / (n - 1) / n), seGrouped = Math.sqrt((between + within / m) / G);
      expect(f.naiveSe).toBeCloseTo(seNaive, 9); expect(f.groupedSe).toBeCloseTo(seGrouped, 9);
      expect(f.groupedHalf).toBeCloseTo(tQuantile(0.975, G - 1) * seGrouped, 9);
      // liczby ze specyfikacji, co do setnych
      expect([f.mean, f.within, f.between, f.icc, f.deff].map((v) => +v.toFixed(2))).toEqual([17.7, 4, 1, 0.2, 6.8]);
      expect(Math.round(f.effN)).toBe(88);
      expect([f.naiveLo, f.naiveHi, f.groupedLo, f.groupedHi].map((v) => +v.toFixed(2))).toEqual([17.52, 17.88, 17.2, 18.2]);
      expect(f.groupedSe).toBeCloseTo(0.238, 3); expect(f.naiveSe).toBeCloseTo(0.0908, 4);
      expect(Math.min(...d.values)).toBeGreaterThan(11); expect(Math.max(...d.values)).toBeLessThan(24.2);
      expect(Math.min(...gm)).toBeGreaterThan(15.5); expect(Math.max(...gm)).toBeLessThan(19.9);
    }
  });
  it('wzory zamknięte zgadzają się z dopasowaniem (siatka graczy i sesji z pułapki 1)', () => {
    const t1 = lesson.traps[0].demo as Demo<{ now: { groupedHalf: number; naiveHalf: number; effN: number } }>;
    const base = t1.init(makeEnv(DEFAULT, { m: 30, g: 20 })).now;
    for (const g of [10, 20, 40, 80]) for (const m of [10, 30, 100, 300]) {
      const now = t1.init(makeEnv(DEFAULT, { m, g })).now;
      expect(now.groupedHalf).toBeCloseTo(groupedHalfOf(g, m, TAU0 ** 2, SIGMA0 ** 2), 6);
      expect(now.effN).toBeCloseTo((g * m) / designEffect(m, 1 / 5), 6);
    }
    const more = t1.init(makeEnv(DEFAULT, { m: 300, g: 20 })).now, players = t1.init(makeEnv(DEFAULT, { m: 30, g: 40 })).now;
    expect([base.groupedHalf, more.groupedHalf, players.groupedHalf].map((v) => +v.toFixed(3))).toEqual([0.498, 0.471, 0.34]);
    expect(1 - more.groupedHalf / base.groupedHalf).toBeCloseTo(0.054, 3);
    expect(more.naiveHalf / base.naiveHalf).toBeLessThan(0.33);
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
    expect(found).toBeGreaterThan(0);
  }
});

it('teksty kroków: kluczowe liczby i zdania prawdziwe przy każdym ziarnie (1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(plain(states, env, 'sesje', 'what')).toContain('[17,52; 17,88] ms');
    expect(plain(states, env, 'rozrzut', 'what')).toContain('= 88');
    const p = plain(states, env, 'przedzial', 'what');
    for (const s of ['[17,20; 18,20] ms', '2,093', '0,2380', 'leży wewnątrz przedziału']) expect(p, `ziarno ${seed}`).toContain(s);
    const sim = states[idx('sprawdzian') + 1].sim!, reg = states[idx('regresja') + 1].reg!;
    expect(sim.grouped / sim.done, `ziarno ${seed}`).toBeGreaterThan(0.92); expect(sim.grouped / sim.done).toBeLessThan(0.98);
    expect(sim.naive / sim.done).toBeGreaterThan(0.5); expect(sim.naive / sim.done).toBeLessThan(0.62);
    expect(sim.belowNaive).toBeGreaterThan(5 * sim.belowGrouped);
    expect(reg.seCluster).toBeGreaterThan(reg.seOrdinary);
    expect(reg.ratio).toBeGreaterThan(1.4); expect(reg.ratio).toBeLessThan(4);
    expect(plain(states, env, 'odpowiedz', 'what')).toContain('nie rozstrzyga, czy budżet 18 ms jest dotrzymany');
  }
  const q = richToPlain(resolveText(lesson.question, lesson.setup(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})));
  expect(q).toContain('[17,52; 17,88]'); expect(q).toContain('17,70 ms');
});

it('przebieg domyślny: symulacja i regresja blisko wartości z opisu', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const sim = states[idx('sprawdzian') + 1].sim!, reg = states[idx('regresja') + 1].reg!;
  expect(sim.done).toBe(SIM_REPS);
  expect(sim.naive / sim.done).toBeGreaterThan(0.54); expect(sim.naive / sim.done).toBeLessThan(0.57);
  expect(sim.grouped / sim.done).toBeGreaterThan(0.94); expect(sim.grouped / sim.done).toBeLessThan(0.96);
  expect(reg.ratio).toBeGreaterThan(2.4); expect(reg.ratio).toBeLessThan(2.8);
  expect(reg.slope).toBeLessThan(-1); expect(reg.slope).toBeGreaterThan(-2);
});

it('symulacja powtórzeń zgadza się z symulacją wprost na surowych sesjach', () => {
  const sim = runSteps(lesson, 1, {}, ANSWERS).states[idx('sprawdzian') + 1].sim!;
  let direct = 0, directNaive = 0;
  const reps = 500;
  for (let k = 0; k < reps; k++) {
    const rng = new Rng(streamSeed(1, 5000 + k), 9);
    const values: number[] = [], groups: number[] = [];
    for (let j = 0; j < G0; j++) { const level = rng.normal(0, TAU0); for (let i = 0; i < M0; i++) { values.push(WORLD_MEAN + level + rng.normal(0, SIGMA0)); groups.push(j); } }
    const m = randomInterceptModel(values, groups, 0.95);
    if (m.groupedCI[0] <= WORLD_MEAN && WORLD_MEAN <= m.groupedCI[1]) direct++;
    if (m.naiveCI[0] <= WORLD_MEAN && WORLD_MEAN <= m.naiveCI[1]) directNaive++;
  }
  expect(Math.abs(directNaive / reps - sim.naive / sim.done)).toBeLessThan(0.1);
  expect(Math.abs(direct / reps - sim.grouped / sim.done)).toBeLessThan(0.05);
});

it('regresja (ziarna 1–20): nachylenie i zwykły błąd liczone inną drogą, błąd grupowy większy', () => {
  const ratios: number[] = [];
  for (let seed = 1; seed <= 20; seed++) {
    const r = runSteps(lesson, seed, {}, ANSWERS).states[idx('regresja') + 1].reg!;
    const n = r.y.length;
    let s0 = 0, n0 = 0, s1 = 0, n1 = 0;
    for (let i = 0; i < n; i++) { if (r.x[i] === 1) { s1 += r.y[i]; n1++; } else { s0 += r.y[i]; n0++; } }
    const m0 = s0 / n0, m1 = s1 / n1;
    let rss = 0; for (let i = 0; i < n; i++) rss += (r.y[i] - (r.x[i] === 1 ? m1 : m0)) ** 2;
    const sxx = (n0 * n1) / n, se = Math.sqrt(rss / (n - 2) / sxx);
    expect(r.slope).toBeCloseTo(m1 - m0, 9); expect(r.seOrdinary).toBeCloseTo(se, 9);
    expect(r.df).toBe(G0 - 1);
    expect(r.cluLo).toBeLessThan(r.ordLo); expect(r.cluHi).toBeGreaterThan(r.ordHi);
    ratios.push(r.ratio);
  }
  ratios.sort((a, b) => a - b);
  expect(ratios[10]).toBeGreaterThan(2.1); expect(ratios[10]).toBeLessThan(2.9);
});

it('predykcja „ilu niezależnym sesjom”: nazwane pomyłki są „daleko”, rachunek „trafione”', () => {
  const p = lesson.steps[idx('rozrzut')].predict as PredictTask;
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('rozrzut') + 1];
    const verdict = (g: number): string => p.reveal(g, st, env).verdict;
    expect([600, 20, 25, 480].map(verdict)).toEqual(['daleko', 'daleko', 'daleko', 'daleko']);
    expect([88, 85, 95].map(verdict)).toEqual(['trafione', 'trafione', 'trafione']);
    expect([120, 50].map(verdict)).toEqual(['blisko', 'blisko']);
    expect(richToPlain(p.reveal(600, st, env).comment)).toContain('600');
  }
});

describe('zadania: klucze odpowiedzi, zaokrąglone wpisy, nazwane pomyłki', () => {
  it('zadanie 1: ile razy szerszy', () => {
    const z1 = task('9.11-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(Math.sqrt(1 + 19 * 0.25), 9); expect(z1.answer).toBeCloseTo(2.3979, 4);
    for (const ok of ['2,40', '2,4', '2,4 razy', '2,39']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
    for (const bad of ['5,75', '2,24', '4,47', '20']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
    expect(z1.mistakes!.map((m) => +m.value.toFixed(2))).toEqual([2.24, 4.47, 5.75]);
  });
  it('zadanie 3: poziom gracza z dwiema sesjami', () => {
    const z3 = task('9.11-z3') as NumericTask;
    expect(z3.answer).toBeCloseTo(17.7 + (21.1 - 17.7) / 3, 9); expect(+z3.answer.toFixed(2)).toBe(18.83);
    for (const ok of ['18,83', '18,83 ms', '18,8']) expect(gradeTask(z3, ok).correct, ok).toBe(true);
    for (const bad of ['21,1', '17,7', '20,7']) expect(gradeTask(z3, bad).correct, bad).toBe(false);
    expect(z3.mistakes!.map((m) => +m.value.toFixed(1))).toEqual([21.1, 17.7, 20.7, 19.4]);
  });
  it('zadanie 2: predykcja „300 sesji”', () => {
    const z2 = task(Z2_ID) as PredictTask, env = makeEnv(DEFAULT, {}), state = z2.demo!.init(env);
    const r = (g: number) => z2.reveal(g, state, env);
    expect(r(5).truthText).toBe('5,4%');
    expect([5, 8, 3].map((g) => r(g).verdict)).toEqual(['trafione', 'trafione', 'trafione']);
    expect([14, 0, 15].map((g) => r(g).verdict)).toEqual(['blisko', 'blisko', 'blisko']);
    expect([68, 50, 30, 100].map((g) => r(g).verdict)).toEqual(['daleko', 'daleko', 'daleko', 'daleko']);
    expect(richToPlain(r(68).comment)).toContain('68%');
    expect(richToPlain(z2.prompt)).toContain('±0,498');
  });
  it('zadanie 4: znajdź błąd — treść i klucz', () => {
    const z4 = task('9.11-z4') as FindErrorTask;
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3', 's5']);
    expect(z4.segments[0].text).toContain('[17,52; 17,88]');
    expect(richToPlain(z4.segments[0].why)).toContain('[17,20; 18,20]');
    expect(richToPlain(z4.segments[2].why)).toContain('5%');
    expect(z4.segments[1].text).toContain('6,8');
    expect(richToPlain(z4.segments[4].why)).toContain('18,8');
  });
});

describe('pułapki', () => {
  it('pułapka 1: liczby w tekście', () => {
    const t = lesson.traps[0], body = richToPlain(t.body);
    for (const s of ['±0,178', '±0,056', '±0,498', '±0,471', '±0,340', '2,023', '5,4%']) expect(body, s).toContain(s);
    expect(richToPlain(t.claim)).toContain('[17,20; 18,20]');
  });
  it('pułapka 2: gracz 17, ufność 1/3 i ranking zmieniony; równe liczby sesji — małe ściągnięcie', () => {
    const t = lesson.traps[1], demo = t.demo as Demo<{ players: Array<{ id: number; sessions: number; mean: number; conf: number; level: number }> }>;
    for (const seed of [DEFAULT, 2, 12345]) {
      const s = demo.init(makeEnv(seed, { nierowne: true })), by = [...s.players].sort((a, b) => b.mean - a.mean), lv = [...s.players].sort((a, b) => b.level - a.level);
      expect(by[0].id).toBe(17); expect(by[0].sessions).toBe(2); expect(by[0].mean).toBeCloseTo(21.1, 9);
      expect(by[0].conf).toBeCloseTo(1 / 3, 9); expect(by[0].level).toBeCloseTo(18.8333333, 6);
      expect(lv.findIndex((p) => p.id === 17)).toBeGreaterThanOrEqual(3);
      for (const p of s.players) { expect(Math.abs(p.level - MU0)).toBeLessThanOrEqual(Math.abs(p.mean - MU0) + 1e-9); expect(p.conf).toBeGreaterThan(0); expect(p.conf).toBeLessThan(1); }
      const eq = demo.init(makeEnv(seed, { nierowne: false }));
      for (const p of eq.players) expect(p.conf).toBeCloseTo(1 / (1 + 4 / 30), 9);
    }
    const body = richToPlain(t.body);
    for (const s of ['= 1/3', '18,83 ms', '0,88']) expect(body, s).toContain(s);
  });
});

describe('piaskownica', () => {
  it('ustawienia domyślne dają te same dane i przedziały co kroki', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), f = states[idx('sesje') + 1].fit!;
    const sb = lesson.sandbox, st = sb.init(makeEnv(DEFAULT, defaults(sb))) as { data: { values: Float64Array }; fit: typeof f };
    expect(st.fit.groupedLo).toBeCloseTo(f.groupedLo, 12); expect(st.fit.naiveHi).toBeCloseTo(f.naiveHi, 12);
    expect(Array.from(st.data.values)).toEqual(Array.from(states[idx('sesje') + 1].data!.values));
  });
  it('skrajne ustawienia: bez NaN, nierówne liczby sesji w granicach (ziarna 1–12)', () => {
    const sb = lesson.sandbox as Demo<{ fit: { sizes: number[]; shrinkage: number[]; groupMeans: number[]; shrunken: number[]; grand: number; effN: number; icc: number } }>;
    for (let seed = 1; seed <= 12; seed++) {
      const f = sb.init(makeEnv(seed, { ...defaults(sb), nierowne: true })).fit;
      expect(Math.min(...f.sizes)).toBeGreaterThanOrEqual(1); expect(Math.max(...f.sizes)).toBeLessThanOrEqual(100);
      for (const c of f.shrinkage) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1); }
      f.groupMeans.forEach((m, j) => expect(Math.abs(f.shrunken[j] - f.grand)).toBeLessThanOrEqual(Math.abs(m - f.grand) + 1e-9));
      expect(Number.isFinite(f.effN) && f.effN > 0).toBe(true);
    }
    const zero = sb.init(makeEnv(DEFAULT, { ...defaults(sb), tau: 0 })).fit;
    expect(zero.icc).toBeLessThan(1e-9);
  });
  it('akcja „4 000 powtórzeń”: pokrycie naiwnego ok. 55%, grupowego ok. 95%', () => {
    const sb = lesson.sandbox as Demo<{ sim: { done: number; naive: number; grouped: number } | null }>;
    const env = makeEnv(DEFAULT, { ...defaults(sb), mu: WORLD_MEAN });
    const gen = sb.actions![0].run(sb.init(env), env);
    let step = gen.next(), yields = 0;
    while (!step.done) { yields++; step = gen.next(); }
    const sim = step.value.sim!;
    expect(yields).toBeGreaterThan(3); expect(sim.done).toBe(SIM_REPS);
    expect(sim.naive / sim.done).toBeGreaterThan(0.5); expect(sim.naive / sim.done).toBeLessThan(0.62);
    expect(sim.grouped / sim.done).toBeGreaterThan(0.92); expect(sim.grouped / sim.done).toBeLessThan(0.98);
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki i sceny zadań na skrajach', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const v of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, v.params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, v.label)).toEqual([]);
  }
  for (const w of [{ ...defaults(lesson.sandbox), widok: 'gracze', nierowne: true }, { ...defaults(lesson.sandbox), widok: 'gracze' }]) {
    const env = makeEnv(DEFAULT, w);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(w))).toEqual([]);
  }
  for (const t of lesson.traps) for (const v of demoVariants(t.demo!)) {
    const env = makeEnv(DEFAULT, v.params);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v.label}`)).toEqual([]);
  }
  const z2 = task(Z2_ID) as PredictTask;
  for (const answers of [undefined, { [Z2_ID]: 5 }]) {
    const env = makeEnv(DEFAULT, {}, answers);
    expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `z2/${answers ? 'po' : 'przed'}`)).toEqual([]);
  }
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
  for (const t of lesson.tasks) if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('poprawki po recenzji', () => {
  it('kod Pythona w ściądze ma kropkę dziesiętną (bez przecinka między cyframi)', () => {
    for (const c of [...lesson.sheet.python, ...lesson.sheet.sql]) expect(c.code, c.title).not.toMatch(/\d,\d/);
    expect(lesson.sheet.python[0].code).toContain('np.array([17.7 + p');
    const note = lesson.sheet.words.find((w) => w.name === 'poziom gracza z modelu')!.note!;
    expect(note).toContain('17,7 + 1/3 × (21,1 − 17,7) = 18,83');
    expect(lesson.sheet.words.find((w) => w.name === 'przedział grupowy')!.note).toContain('stopni swobody: 2,093');
  });
  it('krok 3 pokazuje, skąd średni kwadrat między graczami', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(plain(states, env, 'rozrzut', 'what')).toContain('= 30 × 1,1333 = 34,00');
    expect(formulasAt(idx('rozrzut'), states, env).map(formulaText)).toContain('30 × 1,1333 = 34,00');
    expect(plain(states, env, 'gracze', 'why')).toContain('są do siebie podobne.');
    expect(plain(states, env, 'sprawdzian', 'what')).toContain('w ok. 55%, a grupowy w ok. 95%');
  });
  it('zadanie 2: duże zwężenie poniżej 50% dostaje „Za dużo”, nie pochwałę', () => {
    const z2 = task(Z2_ID) as PredictTask;
    const env = makeEnv(DEFAULT, {}, { [Z2_ID]: 40 });
    const d = z2.demo!.init(env);
    const r = z2.reveal(40, d, env);
    expect(r.verdict).toBe('daleko');
    expect(r.comment.startsWith('Za dużo.')).toBe(true);
    expect(z2.reveal(12, d, env).comment.startsWith('Kierunek dobry')).toBe(true);
  });
  it('zadanie 3: wariancje w treści, pomyłka „odchylenie zamiast wariancji” (19,4), odmiana po przyimkach', () => {
    const z3 = task('9.11-z3') as NumericTask;
    expect(z3.prompt).toContain('wariancja szumu sesji) 4,00 ms²');
    const g = gradeTask(z3, '19,4');
    expect(g.correct).toBe(false);
    expect(g.details.join(' ')).toContain('odchylenie szumu');
    expect(z3.explanation).toContain('przy 2 sesjach szum sesji');
    expect(z3.explanation).toContain('Gracz z 30 sesjami');
    expect(z3.solution.join(' ')).toContain('17,7 + 1/3 × (21,1 − 17,7) = 17,7 + 1,13 = 18,83');
    const z4 = task('9.11-z4') as FindErrorTask;
    expect(z4.segments.find((s) => s.id === 's5')!.text).toContain('Gracz z 2 sesjami i');
  });
  it('piaskownica: suwaki nazwane „odchylenie…”, pasek opisany jako „między + wewnątrz”', () => {
    const labels = lesson.sandbox.params.map((p) => p.label);
    expect(labels).toContain('odchylenie poziomów graczy');
    expect(labels).toContain('odchylenie szumu sesji');
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(JSON.stringify(views[idx('rozrzut') + 1])).toContain('(między + wewnątrz, ms²)');
  });
});
