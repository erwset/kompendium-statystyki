import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_B, PREDICT_NEXT, type State } from '../../src/lessons/14.3/lesson';
import { DRAWS, FALLS, HAND_FULL, HAND_SAMPLE, K, STABLE, ariParts, bandOf, k5Verdict, ratioVerdict, segmentTruth, setWithK, setWorld, simulateSegment, ratioOf } from '../../src/lessons/14.3/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_B]: 'sredni', [PREDICT_NEXT]: 1 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const span = (s: { min: number; max: number }): number => s.max - s.min;

it('skorygowany indeks Randa ręcznego przykładu: przeliczenie parami (sześciu graczy)', () => {
  // niezależnie od model.ts: pary zgodne, a skorygowany indeks z tabeli 2 × 2 policzonej na piechotę
  let agree = 0, all = 0;
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { all++; if ((HAND_FULL[i] === HAND_FULL[j]) === (HAND_SAMPLE[i] === HAND_SAMPLE[j])) agree++; }
  expect([agree, all]).toEqual([10, 15]);
  const cells = [[2, 1], [0, 3]], c2 = (m: number): number => (m * (m - 1)) / 2;
  const together = c2(2) + c2(1) + c2(0) + c2(3), rows = c2(3) + c2(3), cols = c2(2) + c2(4), exp = (rows * cols) / 15;
  expect(cells.flat().reduce((a, b) => a + b, 0)).toBe(6);
  const ari = (together - exp) / ((rows + cols) / 2 - exp);
  expect(ari).toBeCloseTo(1.2 / 3.7, 12);
  expect(Number(ari.toFixed(2))).toBe(0.32);
  expect(ariParts(HAND_FULL, HAND_SAMPLE).ari).toBeCloseTo(ari, 12);
});
it('przeliczenie średniego indeksu inną drogą (3 ziarna): suma / liczba prób', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    for (const [id, set] of [['zestawA', 'A'], ['zestawB', 'B']] as const) {
      const w = setWorld(env, set);
      let total = 0; for (const d of w.boot.draws) total += d.ari;
      expect(w.boot.draws.length).toBe(DRAWS);
      expect(formulasAt(idx(id), states, makeEnv(seed, {}))[0].result.value).toBeCloseTo(total / DRAWS, 4);
    }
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
    expect(found).toBeGreaterThan(0);
  }
});
it('prawda segmentu po wyniku: udział, średnie i iloraz policzone z rozkładu Poissona na piechotę', () => {
  const lambda = 30 / 7;
  let pmf = Math.exp(-lambda), share = 0, sumSeg = 0, sumRest = 0;
  for (let k = 0; k < 150; k++) { if (k > 0) pmf *= lambda / k; if (k >= 5) { share += pmf; sumSeg += k * pmf; } else sumRest += k * pmf; }
  const t = segmentTruth(lambda, 5);
  expect(t.share).toBeCloseTo(share, 10);
  expect(t.segment).toBeCloseTo(sumSeg / share, 8);
  expect(t.rest).toBeCloseTo(sumRest / (1 - share), 8);
  expect([t.share, t.segment, t.rest].map((v, i) => Number(v.toFixed(i === 0 ? 3 : 2)))).toEqual([0.427, 6.23, 2.84]);
  expect(t.ratio).toBeCloseTo(2.19, 2);
});
it('symulacja segmentu: jednakowi gracze — przewaga znika; zróżnicowani — maleje, ale zostaje (3 ziarna, 2 000 graczy)', () => {
  for (const seed of [1, 2, 3]) {
    const flat = simulateSegment(2000, 0, 5, makeEnv(seed, {}).rng(7)), mixed = simulateSegment(2000, 1, 5, makeEnv(seed, {}).rng(7));
    expect(ratioOf(flat.period1)!).toBeGreaterThan(1.9);
    expect(Math.abs(ratioOf(flat.period2)! - 1)).toBeLessThan(0.15);
    expect(ratioOf(mixed.period2)!).toBeGreaterThan(1.15);
    expect(ratioOf(mixed.period2)!).toBeLessThan(ratioOf(mixed.period1)!);
  }
  for (let seed = 1; seed <= 5; seed++) { // próg 10 przy 100 graczach: segment bywa pusty, ale bez NaN
    const s = simulateSegment(100, 0, 10, makeEnv(seed, {}).rng(7));
    for (const v of [...s.period1, ...s.period2]) expect(v === null || Number.isFinite(v)).toBe(true);
  }
});
it('przebieg domyślny: A stabilny, B z dużą rozpiętością, k = 5 poniżej jedynki', () => {
  const env = makeEnv(DEFAULT, {}), a = setWorld(env, 'A').stats, b = setWorld(env, 'B').stats, k5 = setWithK(env, 5).stats;
  expect(a.min).toBeGreaterThanOrEqual(0.995);
  expect(span(b)).toBeGreaterThanOrEqual(0.4);
  expect(b.mean).toBeGreaterThan(0.45);
  expect(b.mean).toBeLessThan(0.65);
  expect(k5.mean).toBeGreaterThan(0.75);
  expect(k5.mean).toBeLessThan(0.9);
  expect(setWorld(env, 'B').boot.draws[0].changed).toBeGreaterThan(0.1 * 600);
});
it('twierdzenia o A i B na 60 ziarnach: A stabilny, B poniżej progu, rozpiętość B ≥ 3 × rozpiętość A, predykcja B „pośrodku”', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const p = lesson.steps[idx('zestawB')].predict as PredictTask;
  for (let seed = 1; seed <= 60; seed++) {
    const env = makeEnv(seed, {}), a = setWorld(env, 'A').stats, b = setWorld(env, 'B').stats;
    expect(a.mean, `A ${seed}`).toBeGreaterThan(STABLE);
    expect(b.mean, `B ${seed}`).toBeLessThan(STABLE);
    expect(span(b), `rozpiętość ${seed}`).toBeGreaterThan(3 * span(a));
    expect(bandOf(b.mean), `pasmo ${seed}`).toBe('sredni');
    expect(p.reveal('zero', null, env).verdict).toBe('daleko');
    expect(p.reveal('jeden', null, env).verdict).toBe('daleko');
    expect(p.reveal('sredni', null, env).verdict).toBe('trafione');
  }
});
it('typowa pomyłka w predykcji ilorazu i w zadaniu k = 5 nigdy nie jest „blisko” (iloraz 1,9–2,5; k = 5 zgadnięte 0,97–1)', () => {
  const t = segmentTruth(30 / 7, 5).ratio;
  for (let g = 1.9; g <= 2.5; g += 0.1) expect(ratioVerdict(g, 1, t)).toBe('daleko');
  for (const g of [0.97, 0.99, 1]) for (const truth of [0.7, 0.85, 0.95]) expect(k5Verdict(g, truth)).toBe('daleko');
  expect(ratioVerdict(1.1, 1, t)).toBe('trafione');
  const p = lesson.steps[idx('kolejny')].predict as PredictTask;
  expect(p.reveal(2.2, null, makeEnv(DEFAULT, {})).comment).toContain('okresu, w którym segment zdefiniowano');
});
it('klucze odpowiedzi: indeks Randa czterech graczy, zaokrąglony wpis przyjęty, pomyłka rozpoznana', () => {
  const z2 = task('14.3-z2') as NumericTask, a = [1, 1, 2, 2], b = [1, 2, 2, 2];
  let agree = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if ((a[i] === a[j]) === (b[i] === b[j])) agree++;
  expect(agree).toBe(3);
  expect(z2.answer).toBe(0.5);
  expect(gradeTask(z2, '0,5').correct).toBe(true);
  expect(gradeTask(z2, '3/6').correct).toBe(true);
  expect(gradeTask(z2, '0,75').correct).toBe(false);
  expect(gradeTask(z2, '0,75').details.join(' ')).toContain('numerów');
  const z1 = task('14.3-z1') as ChoiceTask;
  expect(gradeTask(z1, ['b', 'c']).correct).toBe(true);
  expect(gradeTask(z1, ['a', 'b', 'c']).correct).toBe(false);
  // raport (c): koncentracja przychodu jest prawdziwą informacją, pusty jest dopiero wniosek „trwały typ”
  expect(z1.prompt).toContain('To trwały typ graczy');
  const whyC = z1.options.find((o) => o.id === 'c')!.why;
  expect(whyC).toContain('prawdziwy opis koncentracji przychodu');
  expect(whyC).toContain('następnym kwartale');
  expect(gradeTask(task('14.3-z4') as FindErrorTask, ['s3', 's4']).correct).toBe(true);
});
it('podpisy w kadrze: kroki (3 ziarna), piaskownica i pułapki na skrajach, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const withA = runSteps(lesson, DEFAULT, { pokazA: true }, ANSWERS).views[idx('zestawB') + 1];
  expect(labelProblems(withA, AREA.kroki.W, AREA.kroki.H, 'pokazA')).toEqual([]);
  const sandbox = lesson.sandbox as Demo<any>, base = defaultParams(sandbox.params);
  const variants: Array<Record<string, number | boolean>> = [{}, { gracze: 100, k: 6 }, { gracze: 2000, k: 2, odstep: 0 }, { gracze: 100, prog: 10, rozne: 1, nastepny: true }, { prog: 2, rozne: 1, nastepny: true }];
  for (const p of variants) {
    const env = makeEnv(DEFAULT, { ...base, ...p }), d = sandbox.init(env);
    expect(labelProblems(sandbox.view(d, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
  }
  const env = makeEnv(DEFAULT, base), run = sandbox.actions![0].run(sandbox.init(env), env);
  let r = run.next(); while (!r.done) r = run.next();
  expect(labelProblems(sandbox.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'po akcji')).toEqual([]);
  for (const t of lesson.traps) {
    const demo = t.demo as Demo<any>;
    for (const p of [{}, ...demo.params.flatMap((d) => [{ [d.id]: d.min ?? Math.min(...d.values!) }, { [d.id]: d.max ?? Math.max(...d.values!) }])]) {
      const e = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...p });
      let s = demo.init(e);
      expect(labelProblems(demo.view(s, e), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
      if (demo.actions) { const g = demo.actions[0].run(s, e); let q = g.next(); while (!q.done) q = g.next(); s = q.value; expect(labelProblems(demo.view(s, e), AREA.pulapki.W, AREA.pulapki.H, `${t.id} po akcji ${JSON.stringify(p)}`)).toEqual([]); }
    }
  }
  for (const id of ['14.3-z2', '14.3-z3']) {
    const demo = (task(id) as NumericTask | PredictTask).demo as Demo<any>, e = makeEnv(DEFAULT, {});
    expect(labelProblems(demo.view(demo.init(e), e), AREA.zadania.W, AREA.zadania.H, id)).toEqual([]);
  }
});
it('piaskownica z ustawieniami domyślnymi daje te same próby co krok „Zestaw A”; odczyty zgodne z danymi', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sb = lesson.sandbox as Demo<any>, env = makeEnv(DEFAULT, defaultParams(sb.params)), d0 = sb.init(env);
  expect(sb.readouts!(d0, env)[0].text).toBe('brak prób');
  const run = sb.actions![0].run(d0, env);
  let r = run.next(); while (!r.done) r = run.next();
  const a = setWorld(env, 'A');
  expect(r.value.draws.map((x: { ari: number }) => x.ari)).toEqual(a.boot.draws.map((x) => x.ari));
  const mean = sb.readouts!(r.value, env).find((x) => x.label === 'średni indeks')!;
  expect(mean.value).toBeCloseTo(a.stats.mean, 12);
  expect(mean.text).toBe(a.stats.mean.toFixed(2).replace('.', ','));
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
it('terminy: żaden nie pada przed wprowadzeniem; teksty bez cyfr z ziarna w stałych napisach', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const textOf = (k: number): string => richToPlain([resolveText(lesson.steps[k].what, states[k + 1], env), resolveText(lesson.steps[k].why, states[k + 1], env), lesson.steps[k].predict?.prompt ?? ''].join(' ')).toLowerCase();
  const intro: Array<[string, string]> = [['skorygowany indeks', 'miara'], ['stabilność skupisk', 'zestawA'], ['segment wyznaczony po wyniku', 'kolejny']];
  for (const [term, id] of intro) {
    for (let k = 0; k < idx(id); k++) expect(textOf(k), `${term} w kroku ${lesson.steps[k].id}`).not.toContain(term);
    expect(textOf(idx(id))).toContain(term);
  }
  expect(richToPlain(resolveText(lesson.question, states[0], env)).toLowerCase()).not.toContain('skorygowany');
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), s.predict?.prompt ?? '', ...(s.predict?.hints ?? []), s.predict?.explanation ?? ''])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(FALLS).toBeLessThan(STABLE);
  expect(K).toBe(3);
});

it('poprawki recenzji: progi bez luk, iloraz z dwoma miejscami, zakres prób, podpis pułapki z liczbami z losowania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const all = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env))).join('\n');
  expect(all).toContain('od 0,50 do 0,85 widać jakiś wzór');
  expect(all).toContain('= 1,00 raza');
  expect(all).not.toContain('tyle samo');
  expect(all).toMatch(/\((każda próba po zaokrągleniu dała \d,\d\d|od \d,\d\d do \d,\d\d)\)/);
  const trap = lesson.traps.find((t) => t.id === '14.3-t-sylwetka')!, demo = trap.demo as Demo<unknown>;
  const tenv = makeEnv(DEFAULT, { ...defaultParams(demo.params) } as never);
  expect(demo.view(demo.init(tenv), tenv).caption).toMatch(/średnia sylwetka -?\d,\d\d, średni indeks z prób -?\d,\d\d/);
  expect(richToPlain(trap.claim)).toContain('dodatnia');
});
