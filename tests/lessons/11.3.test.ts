import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { hashPair32 } from '../../src/stats/generators';
import lesson, { PREDICT_ALARMS, PREDICT_RATIO, type State } from '../../src/lessons/11.3/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RATIO]: 3.2, [PREDICT_ALARMS]: 'wzrosnie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const count = (xs: readonly number[]): number => { let c = 0; for (const x of xs) c += x; return c; };
const RHYTHM = [1, 1, 1, 1, 1.2, 1.6, 1.5], NEW = [0.1, 0.1, 0.1, 0.1, 0.2, 0.3, 0.3], ULTRA = [0.2, 0.2, 0.2, 0.2, 0.3, 0.4, 0.4];
const weighted = (days: number[], share: number[]): number => days.reduce((a, d) => a + RHYTHM[d] * share[d], 0) / days.reduce((a, d) => a + RHYTHM[d], 0);

it('przeliczenie inną drogą: podział skrótem, udziały kalendarza, pozorny efekt (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('losowanie') + 1];
    // podział: połowa sesji o najmniejszym skrócie (id, sól) dostaje nowe
    const order = s.week.day.map((_, i) => i).sort((a, b) => hashPair32(a, s.salt) - hashPair32(b, s.salt));
    const isNew = new Set(order.slice(0, s.week.day.length / 2));
    let weakNew = 0, weakOld = 0;
    s.week.hw.forEach((h, i) => { if (h === 0) { if (isNew.has(i)) weakNew++; else weakOld++; } });
    const f = formulasAt(idx('losowanie'), states, env)[0];
    expect((f.expr[0] as { value: number }).value).toBeCloseTo(weakNew / isNew.size, 12);
    expect((f.expr[2] as { value: number }).value).toBeCloseTo(weakOld / (s.week.day.length - isNew.size), 12);
    // kalendarz: 24,0% nowych i 34,0% ultra w grupie nowej; pozorny efekt 0,42 ms
    const [fFresh, fUltra] = formulasAt(idx('kalendarz'), states, env);
    expect(fFresh.result.value).toBeCloseTo(weighted([3, 4, 5, 6], NEW), 12);
    expect(fUltra.result.value).toBeCloseTo(weighted([3, 4, 5, 6], ULTRA), 12);
    expect(fFresh.result.text).toBe('24,0%');
    expect(fUltra.result.text).toBe('34,0%');
    const bias = formulasAt(idx('alarmy'), states, env)[0];
    expect(bias.result.value).toBeCloseTo((weighted([3, 4, 5, 6], ULTRA) - weighted([0, 1, 2], ULTRA)) * 3, 12);
    expect(bias.result.text).toBe('+0,42 ms');
    // typowa nierównowaga 0,061 i 0,019
    const [i200, i2000] = formulasAt(idx('nierownowaga'), states, env);
    expect(i200.result.value).toBeCloseTo(Math.sqrt(0.25 * 0.75 * (1 / 100 + 1 / 100)), 12);
    expect(i200.result.text).toBe('0,061');
    expect(i2000.result.text).toBe('0,019');
  }
});

it('pokazane składniki dają pokazany wynik; nazwane pomyłki „daleko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pr = lesson.steps[idx('nierownowaga')].predict as PredictTask, pa = lesson.steps[idx('alarmy')].predict as PredictTask;
  const z3 = task('11.3-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(4);
    // twierdzenia losowe: histogram węższy ok. 3,16 raza, fałszywe alarmy kalendarza rosną z liczbą sesji
    const s = states[states.length - 1];
    const ratio = s.hists!.weak[0].sd / s.hists!.weak[1].sd;
    expect(ratio).toBeGreaterThan(2.6);
    expect(ratio).toBeLessThan(3.8);
    const c = s.alarms!.kalendarz.map(count), r = s.alarms!.losowy.map(count);
    expect(c[1], `ziarno ${seed}`).toBeGreaterThan(c[0]);
    expect(c[1]).toBeGreaterThan(40);
    for (const v of r) expect(v).toBeLessThan(15);
    expect(pr.reveal(10, states[idx('nierownowaga') + 1], env).verdict).toBe('daleko');
    expect(pr.reveal(3.2, states[idx('nierownowaga') + 1], env).verdict).toBe('trafione');
    expect(pa.reveal('zmaleje', states[idx('alarmy') + 1], env).verdict).toBe('daleko');
    expect(pa.reveal('wzrosnie', states[idx('alarmy') + 1], env).verdict).toBe('trafione');
    const denv = makeEnv(seed, {});
    expect(z3.reveal(5, z3.demo!.init(denv), denv).verdict).toBe('daleko');
  }
});

it('kalendarz: różnice składu nie maleją z liczbą sesji, sprzęt równo', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const n of ['200', '2000']) {
      const { states, env } = runSteps(lesson, seed, { n }, ANSWERS);
      const v = lesson.view(states[idx('kalendarz') + 1], env);
      const labels = v.actors.filter((a) => a.kind === 'labels').flatMap((a) => (a.kind === 'labels' ? a.items : []));
      const diff = (key: string): number => Number(/różnica: ([+−-]?[\d,]+)/.exec(labels.find((l) => l.key === `${key}-d`)!.text)![1].replace(',', '.').replace('−', '-'));
      expect(Math.abs(diff('fresh') - 14), `${seed}/${n}`).toBeLessThan(n === '200' ? 3 : 1);
      expect(Math.abs(diff('ultra') - 14), `${seed}/${n}`).toBeLessThan(n === '200' ? 4 : 1.2);
      expect(Math.abs(diff('weak')), `${seed}/${n}`).toBeLessThan(1);
    }
  }
});

it('przebieg domyślny: małe, niezerowe nierównowagi w kroku 2; zwężenie ok. 3; alarmy bliskie rachunkowi', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[states.length - 1];
  const d = formulasAt(idx('losowanie'), states, env)[0].result.value;
  expect(Math.abs(d)).toBeGreaterThan(0);
  expect(Math.abs(d)).toBeLessThanOrEqual(6);
  const ratio = Number(s.hists!.weak[0].sd.toFixed(1)) / Number(s.hists!.weak[1].sd.toFixed(1));
  expect(ratio).toBeGreaterThan(2.9);
  expect(ratio).toBeLessThan(3.4);
  for (const v of s.alarms!.losowy.map(count)) { expect(v).toBeGreaterThanOrEqual(2); expect(v).toBeLessThanOrEqual(8); }
  const c = s.alarms!.kalendarz.map(count);
  expect(c[0]).toBeGreaterThanOrEqual(8); expect(c[0]).toBeLessThanOrEqual(14);
  expect(c[1]).toBeGreaterThanOrEqual(55); expect(c[1]).toBeLessThanOrEqual(66);
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z2 = task('11.3-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(4, 9);
  expect(gradeTask(z2, '4').correct).toBe(true);
  expect(gradeTask(z2, '4,0%').correct).toBe(true);
  expect(gradeTask(z2, '2,83').correct).toBe(false);
  expect(gradeTask(z2, '0,16').correct).toBe(false);
  const z1 = task('11.3-z1') as ChoiceTask;
  expect(gradeTask(z1, ['gracze', 'nic-innego', 'data']).correct).toBe(true);
  expect(gradeTask(z1, ['gracze', 'nic-innego', 'data', 'liczebnosc']).correct).toBe(false);
  const z4 = task('11.3-z4') as FindErrorTask;
  expect(gradeTask(z4, ['s2', 's3']).correct).toBe(true);
  expect(gradeTask(z4, ['s1', 's2', 's3']).correct).toBe(false);
});

const demoViews = (demo: Demo<unknown>, variants: Array<Record<string, string | number | boolean>>): Array<[string, SceneSpec]> =>
  variants.map((p) => { const env = makeEnv(DEFAULT, p); return [JSON.stringify(p), demo.view(demo.init(env), env)]; });

it('podpisy w kadrze: kroki (3 ziarna × ustawienia), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{}, { n: '2000', ultra: true }] as Array<Record<string, string | boolean>>) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${JSON.stringify(params)}/${i}`)).toEqual([]));
    }
  }
  const sb = lesson.sandbox as Demo<unknown>;
  const sbVariants = ['losowy', 'kalendarz', 'tygodnie'].flatMap((kind) => [200, 5000].map((n) => ({ kind, n, ultraDiff: 40, ultraMs: 6, effect: -2 })));
  for (const [w, v] of demoViews(sb, sbVariants)) expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, w)).toEqual([]);
  for (const t of lesson.traps) {
    const vars = t.demo!.params.length === 1 ? [{ wyrownaj: false }, { wyrownaj: true }] : [true, false].flatMap((pierwsi) => ['200', '2000'].map((n) => ({ pierwsi, n })));
    for (const [w, v] of demoViews(t.demo!, vars)) expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${w}`)).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = (t as { demo?: Demo<unknown> }).demo;
    if (demo) for (const [w, v] of demoViews(demo, [{}])) expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `${t.id} ${w}`)).toEqual([]);
  }
});

it('akcje piaskownicy: stany pośrednie i końcowe mają poprawne podpisy', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sb = lesson.sandbox as Demo<unknown>;
  for (const params of [{ kind: 'kalendarz', n: 200 }, { kind: 'losowy', n: 5000 }]) {
    const env = makeEnv(DEFAULT, params);
    for (const action of sb.actions!) {
      if (action.id === 'tygodnie' && params.n === 5000) continue;
      const it = action.run(sb.init(env), env);
      let r = it.next(), steps = 0;
      while (!r.done) { expect(labelProblems(sb.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, `${action.id}/${steps}`)).toEqual([]); r = it.next(); steps++; }
      expect(labelProblems(sb.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, `${action.id}/koniec`)).toEqual([]);
      expect(action.progress!(r.value, env)).toBe(1);
    }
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
  const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('po liczbie z przecinkiem zawsze „punktu procentowego”; poprawione zdania kroków 1, 5 i 8', () => {
  const bad = /\d,\d+ (punkty procentowe|punktów procentowych|punkt procentowy)/;
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      const texts = [resolveText(step.what, states[k + 1], env), ...(step.formulas?.(states[k + 1], env) ?? []).map((f) => `${formulaText(f)} ${f.note ?? ''}`)];
      for (const t of texts) expect(richToPlain(t), `${seed}/${step.id}`).not.toMatch(bad);
    });
    for (const v of views) expect(JSON.stringify(v), `${seed}`).not.toMatch(bad);
  }
  for (const trap of lesson.traps) if (trap.demo) {
    const env = makeEnv(DEFAULT, {});
    const d = trap.demo as Demo<unknown>, s = d.init(env);
    expect(JSON.stringify([d.readouts?.(s, env), d.view(s, env)])).not.toMatch(bad);
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const at = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(at('propozycje')).toMatch(/W poniedziałek (jest|są) \d+ sesj/);
  expect(at('odpowiedz')).toContain('dla słabego sprzętu i najwyżej ±2,2 dla dowolnej cechy');
  const [fFresh] = formulasAt(idx('kalendarz'), states, env);
  expect((fFresh.expr[0] as { label: string }).label).toBe('suma (udział nowych w dniu × ruch dnia) od czwartku do niedzieli');
});
