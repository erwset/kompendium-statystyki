import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import { compareDensityMaps } from '../../src/stats/spatial';
import lesson, { PREDICT_NULL, PREDICT_RATIO, dataOf, nullOf, topRatioIsRare, type State } from '../../src/lessons/12.4/lesson';
import { CLUSTER_THR, PERMS, PRESENCE, STREAM_PERM, analyze, countBelow, denseCounts, isBalconyCluster, isOldBoardCluster, cornerRatio } from '../../src/lessons/12.4/model';
import { HUNDRED, sandbox } from '../../src/lessons/12.4/sandbox';
import { THR_GRID, rowOk, studyWorlds } from '../../src/lessons/12.4/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RATIO]: 'katy', [PREDICT_NULL]: 20 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('12.4-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;
const last = (seed: number): { s: State; env: ReturnType<typeof makeEnv> } => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return { s: states[states.length - 1], env };
};

it('tasowania lekcji = compareDensityMaps (ten sam ciąg losowy, mapy gęste)', () => {
  const { s, env } = last(DEFAULT);
  const a = dataOf(s, env), C = a.grid.cellCount, w = s.world!;
  const ref = compareDensityMaps(w.before.map((x) => denseCounts(x, C)), w.after.map((x) => denseCounts(x, C)), { rng: new Rng(env.seed, STREAM_PERM), permutations: PERMS, grid: a.grid, clusterThreshold: CLUSTER_THR });
  for (let c = 0; c < C; c++) {
    expect(a.diff[c]).toBeCloseTo(ref.difference[c], 12);
    expect(a.pUnc[c]).toBe(ref.pValueUncorrected[c]);
    expect(a.pMax[c]).toBe(ref.pValueMax[c]);
  }
  const mine = a.clustersAt(CLUSTER_THR).clusters;
  expect(mine.map((c) => [c.cells.length, c.p])).toEqual(ref.clusters.map((c) => [c.cells.length, c.pValue]));
});

it('przeliczenie inną drogą: udziały i różnica pętlą z surowych sesji (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { s, env } = last(seed);
    const a = dataOf(s, env), w = s.world!;
    const sumB = new Map<number, number>(), sumA = new Map<number, number>();
    for (const x of w.before) x.cells.forEach((c, i) => sumB.set(c, (sumB.get(c) ?? 0) + x.counts[i] / w.samples));
    for (const x of w.after) x.cells.forEach((c, i) => sumA.set(c, (sumA.get(c) ?? 0) + x.counts[i] / w.samples));
    let total = 0;
    for (const c of new Set([...sumB.keys(), ...sumA.keys()])) {
      const d = (sumA.get(c) ?? 0) / w.after.length - (sumB.get(c) ?? 0) / w.before.length;
      expect(a.diff[c]).toBeCloseTo(d, 12);
      total += d;
    }
    expect(Math.abs(total)).toBeLessThan(1e-12); // mapa różnic sumuje się do zera
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–12)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('predykcje: „przy nowej tablicy” i „0 fałszywych” nigdy nie są trafione ani blisko (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pr = lesson.steps[idx('iloraz')].predict as PredictTask, pn = lesson.steps[idx('test')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s3 = states[idx('iloraz') + 1], s4 = states[idx('test') + 1];
    expect(topRatioIsRare(dataOf(s3, env)), `ziarno ${seed}`).toBe(true);
    expect(pr.reveal('nowa', s3, env).verdict).toBe('daleko');
    expect(pr.reveal('katy', s3, env).verdict).toBe('trafione');
    expect(pn.reveal(0, s4, env).verdict).toBe('daleko');
    const z = nullOf(s4, env), t = countBelow(z, z.pUnc);
    expect(t, `ziarno ${seed}: szum daje fałszywe alarmy`).toBeGreaterThan(3);
    expect(pn.reveal(t, s4, env).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: kryteria ziarna', () => {
  const { s, env } = last(DEFAULT);
  const a = dataOf(s, env), z = nullOf(s, env), cl = a.clustersAt(CLUSTER_THR).clusters;
  const bal = cl.filter((c) => isBalconyCluster(a.grid, c)), old = cl.filter((c) => isOldBoardCluster(a.grid, c));
  expect(bal.length).toBe(1);
  expect(old.length).toBe(1);
  expect(bal[0].p).toBeLessThan(0.01);
  expect(old[0].p).toBeLessThan(0.01);
  for (const c of cl) if (c !== bal[0] && c !== old[0]) expect(c.p).toBeGreaterThanOrEqual(0.2);
  const cr = cornerRatio(a)!;
  expect(cr.after / cr.before).toBeGreaterThanOrEqual(5);
  expect(cr.before / a.groupSamples).toBeLessThan(0.0003);
  expect(countBelow(z, z.pMax)).toBeLessThanOrEqual(1);
  expect(Math.min(...z.clustersAt(CLUSTER_THR).clusters.map((c) => c.p))).toBeGreaterThanOrEqual(0.2);
  expect(countBelow(a, a.pUnc)).toBeGreaterThan(countBelow(z, z.pUnc));
});

it('świat ze zmianą zawsze ma oba skupiska, świat bez zmiany — rzadko jakiekolwiek (ziarna 1–10)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let falseAlarms = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const { s, env } = last(seed);
    const a = dataOf(s, env), z = nullOf(s, env), cl = a.clustersAt(CLUSTER_THR).clusters.filter((c) => c.p < 0.05);
    expect(cl.some((c) => isBalconyCluster(a.grid, c)), `ziarno ${seed}`).toBe(true);
    expect(cl.some((c) => isOldBoardCluster(a.grid, c)), `ziarno ${seed}`).toBe(true);
    if (z.clustersAt(CLUSTER_THR).clusters.some((c) => c.p < 0.05)) falseAlarms++;
  }
  expect(falseAlarms).toBeLessThanOrEqual(2);
});

describe('zadania', () => {
  it('liczbowe: −0,72 punktu procentowego, pomyłki odrzucone', () => {
    const z2 = task('12.4-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(-0.72, 10);
    expect(gradeTask(z2, '−0,72').correct).toBe(true);
    expect(gradeTask(z2, '-0.72').correct).toBe(true);
    for (const w of ['0,72', '0,88', '3,6']) expect(gradeTask(z2, w).correct).toBe(false);
  });
  it('studium: wybory i manipulacja na całej siatce progów', () => {
    expect(gradeTask(stage('12.4-z1-mapa') as ChoiceTask, ['skupiska']).correct).toBe(true);
    expect(gradeTask(stage('12.4-z1-zmiany') as ChoiceTask, ['balkon', 'stara']).correct).toBe(true);
    expect(gradeTask(stage('12.4-z1-zmiany') as ChoiceTask, ['balkon', 'stara', 'kat']).correct).toBe(false);
    const m = stage('12.4-z1-prog') as ManipulationTask, env0 = makeEnv(DEFAULT, {}), st = m.demo.init(env0);
    let ok = 0;
    for (const t of THR_GRID) for (const zero of [false, true]) {
      const r = m.check(st, makeEnv(DEFAULT, { prog: t, zero }));
      if (r.ok) ok++;
      expect(richToPlain(r.status)).toMatch(/balkon/);
    }
    expect(ok).toBeGreaterThan(0);
    expect(ok).toBeLessThan(THR_GRID.length * 2);
    expect(m.check(st, makeEnv(DEFAULT, { prog: 0.1, zero: false })).ok).toBe(false); // start: za niski próg
    // „w świecie bez zmiany nie powstaje istotne skupisko” — sprawdzone także bezpośrednio na skupiskach
    const w = studyWorlds();
    THR_GRID.forEach((t) => {
      const thr = Math.round(t * 100) / 10000, zsig = w.zero.clustersAt(thr).clusters.some((c) => c.p < 0.05);
      if (m.check(st, makeEnv(DEFAULT, { prog: t })).ok) expect(zsig).toBe(false);
    });
    expect(typeof rowOk).toBe('function');
  });
  it('predykcja 0,25 m: naiwne „liczba × 0,05” i zero są daleko', () => {
    const p = task('12.4-z3') as PredictTask, env = makeEnv(DEFAULT, {}), st = p.demo!.init(env);
    expect(p.reveal(0, st, env).verdict).toBe('daleko');
    expect(p.reveal(180, st, env).verdict).toBe('daleko');
    expect(p.reveal(p.samples.correct, st, env).verdict).toBe('trafione');
  });
});

it('piaskownica: ustawienia domyślne dają liczby kroków (akcje sprawdza describeLesson)', () => {
  const { s, env } = last(DEFAULT);
  const senv = makeEnv(DEFAULT, Object.fromEntries(sandbox.params.map((p) => [p.id, p.default])));
  const d = sandbox.init(senv), a = analyze(d.world, PERMS, DEFAULT, STREAM_PERM), b = dataOf(s, env);
  expect(Array.from(a.diff)).toEqual(Array.from(b.diff));
  expect(countBelow(a, a.pUnc)).toBe(countBelow(b, b.pUnc));
  expect(HUNDRED).toBe(100);
});

it('podpisy w kadrze: kroki (3 ziarna, wszystkie widoki), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (v: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(v, area.W, area.H, where)).toEqual([]);
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki, `${seed}/${i}`));
  for (const widok of ['gora', 'podloga', 'balkon']) for (const swiat of ['dane', 'zero']) {
    runSteps(lesson, DEFAULT, { widok, swiat }, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki, `${widok}/${swiat}/${i}`));
  }
  for (const mapa of ['roznica', 'iloraz', 'p', 'pmax', 'skupiska']) {
    const env = makeEnv(DEFAULT, { ...Object.fromEntries(sandbox.params.map((p) => [p.id, p.default])), mapa });
    check(sandbox.view(sandbox.init(env), env), AREA.piaskownica, `piaskownica ${mapa}`);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo!, base = Object.fromEntries(demo.params.map((p) => [p.id, p.default]));
    const variants = demo.params.flatMap((p) => (p.kind === 'toggle' ? [true, false] : p.kind === 'choice' ? p.options!.map((o) => o.value) : [p.min!, p.max!]).map((v) => ({ ...base, [p.id]: v })));
    for (const params of [base, ...variants]) {
      const env = makeEnv(DEFAULT, params);
      check(demo.view(demo.init(env), env), AREA.pulapki, `${trap.id} ${JSON.stringify(params)}`);
    }
  }
  const m = stage('12.4-z1-prog') as ManipulationTask;
  for (const zero of [false, true]) { const env = makeEnv(DEFAULT, { prog: 0.2, zero }); check(m.demo.view(m.demo.init(env), env), AREA.zadania, `studium ${zero}`); }
  const p3 = task('12.4-z3') as PredictTask, e3 = makeEnv(DEFAULT, {});
  check(p3.demo!.view(p3.demo!.init(e3), e3), AREA.zadania, 'predykcja 0,25 m');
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const all = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...t.stages] : [t]));
  for (const t of all) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(PRESENCE).toBe(0.0005);
});

describe('poprawki po kontroli', () => {
  const after = (id: string, seed: number): { s: State; env: ReturnType<typeof makeEnv> } => {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    return { s: states[idx(id) + 1], env };
  };
  const what = (id: string, seed: number): string => {
    const { s, env } = after(id, seed);
    return richToPlain(resolveText(lesson.steps[idx(id)].what, s, env));
  };

  it('krok 4: bez „tylko o”, sesja = gracz, |różnica| objaśniona; krok 2: „połowa wokseli”; krok 1 i 3: odmiana', () => {
    const t4 = what('test', DEFAULT);
    expect(t4).not.toContain('tylko o');
    expect(t4).toMatch(/mógł dać sam szum/);
    expect(t4).toContain('to inny gracz, więc sesja jest tu jednostką');
    expect(t4).toContain('różnica bez znaku minus (wartość bezwzględna)');
    expect(what('roznica', DEFAULT)).toContain('Połowa wokseli z danymi zmienia się najwyżej o');
    for (const seed of [DEFAULT, 2]) {
      expect(what('mapy', seed)).not.toMatch(/Dane ma \d/);
      expect(what('iloraz', seed)).toMatch(/Iloraz ponad 3 (ma|mają) /);
      expect(what('iloraz', seed)).not.toMatch(/ ma \d+(?:\s\d+)*[234] woksele/);
    }
  });

  it('krok 6: fałszywy alarm w świecie bez zmiany ma wariant (ziarna domyślne, 25)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let seen = 0;
    for (const seed of [DEFAULT, 25]) {
      const { s, env } = after('skupiska', seed);
      const z = nullOf(s, env), ps = z.clustersAt(CLUSTER_THR).clusters.map((c) => c.p);
      const t = richToPlain(resolveText(lesson.steps[idx('skupiska')].what, s, env));
      if (ps.length && Math.min(...ps) < 0.05) { seen++; expect(t, `ziarno ${seed}`).toContain('to fałszywy alarm'); } else expect(t).not.toContain('fałszywy alarm');
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('zadanie 5: liczby raportu = stan lekcji przy ziarnie domyślnym', () => {
    const { s, env } = last(DEFAULT);
    const a = dataOf(s, env), bal = a.clustersAt(CLUSTER_THR).clusters.filter((c) => c.p < 0.05 && isBalconyCluster(a.grid, c))[0];
    const z5 = task('12.4-z5') as Extract<Task, { kind: 'znajdz-blad' }>;
    const seg = (id: string): string => z5.segments.find((x) => x.id === id)!.text;
    expect(seg('s2')).toContain(`${PERMS} razy`);
    expect(seg('s3')).toContain(`Bez poprawki ${countBelow(a, a.pUnc)} wokseli`);
    expect(seg('s4')).toContain(`${bal.cells.length} wokseli`);
    expect(seg('s4')).toContain(`p = ${bal.p.toFixed(3).replace('.', ',')}`);
    expect(z5.hints[2]).toContain(`o ${countBelow(a, a.pUnc)} miejscach`);
  });

  it('studium, etap 3: odmiana „→ N próbki/próbek”; predykcja ilorazu bez „38 × „∞””', () => {
    const opt = (stage('12.4-z1-zmiany') as ChoiceTask).options.find((o) => o.id === 'kat')!;
    expect(opt.text).not.toMatch(/→ \d*[234] próbek/);
    expect(opt.text).not.toMatch(/→ 1 próbek/);
    const p = lesson.steps.find((st) => st.predict?.id === PREDICT_RATIO)!.predict!;
    const k = lesson.steps.indexOf(lesson.steps.find((st) => st.predict?.id === PREDICT_RATIO)!);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const r = p.reveal('katy', states[k + 1], env);
    expect(r.truthText).not.toMatch(/\d+ × „∞”/);
  });
});

it('poprawka merytoryczna: gracz w obu okresach — permutacja dla par (odwracanie znaku), nie tasowanie sesji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = lesson.steps.findIndex((s) => s.id === 'test');
  const t = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(t).toContain('kilka sesji w jednym okresie, tasuje się całych graczy');
  expect(t).toContain('mapę różnic (po − przed) i losowo odwracamy jej znak (test permutacyjny dla par)');
});
