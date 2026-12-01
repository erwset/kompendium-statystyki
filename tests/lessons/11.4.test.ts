import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_COMBO, PREDICT_SECTORS, type State } from '../../src/lessons/11.4/lesson';
import { sandbox } from '../../src/lessons/11.4/sandbox';
import { WEEKLY_PATTERN, generateSeries } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SECTORS]: 2, [PREDICT_COMBO]: -1.4 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const allTasks = flattenTasks(lesson.tasks);
const task = (id: string) => allTasks.find((t) => t.id === id)!;
const sumOf = (fs: LiveFormula[]): number => fs.find((f) => f.result.label === 'oczekiwany wynik przed/po')!.result.value;
const PARAM_VARIANTS: Params[] = [{}, { 'p-sezon': true }, { 'p-trend': false, 'p-sterowniki': false }, { metryka: 'minuty' }, { efekt: -2 }, { efekt: 1 }];

describe('liczby ze specyfikacji (rachunek bez losowania)', () => {
  const run = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const at = (id: string, params: Params = {}): LiveFormula[] => {
    const r = params === undefined || Object.keys(params).length === 0 ? run : runSteps(lesson, DEFAULT, params, ANSWERS);
    return formulasAt(idx(id), r.states, r.env);
  };
  const shift = (fs: LiveFormula[], label: string): number => fs.find((f) => f.result.label === `przesunięcie: ${label}`)!.result.value;
  it('czas płynie sam: trend −0,42, sterowniki −0,60; z sezonowością odstęp okien 9 dni', () => {
    expect(shift(at('czas'), 'trend')).toBeCloseTo(-0.03 * 14, 9);
    expect(sumOf(at('czas'))).toBeCloseTo(-1.02, 9);
    const s = at('czas', { 'p-sezon': true });
    expect(shift(s, 'rytm (okno pn–cz)')).toBeCloseTo((WEEKLY_PATTERN[0] * 4) / 4, 9);
    expect(shift(s, 'trend')).toBeCloseTo(-0.03 * (1.5 + 7.5), 9);
  });
  it('kto jest mierzony: skład −1,75 ms / −1,60 min, przeżywalność przy nowym składzie −0,28 (przy dawnym −0,55)', () => {
    const f = at('kto');
    const after = 0.1 * 25 + 0.35 * 20 + 0.55 * 16;
    expect(shift(f, 'skład sprzętu')).toBeCloseTo(after - 20.05, 9);
    // przeżywalność liczona od składu PO wdrożeniu (10 / 35 / 55%): słabego w logach 0,10 × 0,6 / (0,10 × 0,6 + 0,90)
    const weak = (0.1 * 0.6) / (0.1 * 0.6 + 0.9), rest = (0.35 * 20 + 0.55 * 16) / 0.9;
    expect(shift(f, 'przeżywalność')).toBeCloseTo(weak * 25 + (1 - weak) * rest - after, 9);
    expect(sumOf(f)).toBeCloseTo(-2.03, 9);
    const txt = richToPlain(resolveText(lesson.steps[idx('kto')].what, run.states[idx('kto') + 1], run.env));
    expect(txt).toContain('0,25 × 0,60 / (0,25 × 0,60 + 0,75) = 0,1667');
    expect(txt).toContain('przesunęłaby się o −0,55 ms');
    expect(txt).toContain('(0,0625 − 0,10) × (25 − 17,56) = −0,28 ms');
    expect(shift(at('kto', { metryka: 'minuty' }), 'nowi gracze')).toBeCloseTo(0.7 * 16 + 0.3 * 8 - 15.2, 9);
  });
  it('sektory 2,04, moment −0,80, pomiar +0,80, nowość +1,02, uczenie −0,70, przyjęcie +0,40', () => {
    const w = at('wybor');
    expect(w.find((f) => f.result.label === 'oczekiwana „poprawa” (ms)')!.result.text).toBe('2,04');
    expect(w.find((f) => f.result.label === 'o tyle wyższa średnia okna przed')!.result.value).toBeCloseTo(0.8, 9);
    expect(shift(at('pomiar'), 'zapis co sekundę')).toBeCloseTo(20 - 2 / (1 / 16 + 1 / 24), 9);
    let nov = 0;
    for (let d = 0; d < 14; d++) nov += 3 * 0.8 ** d;
    expect(shift(at('gracze'), 'nowość')).toBeCloseTo(nov / 14, 9);
    expect(shift(at('gracze'), 'uczenie się')).toBeCloseTo(-0.7, 9);
    expect(shift(at('przyjecie'), 'niepełne przyjęcie')).toBeCloseTo((0.6 - 1) * -1, 9);
    expect(sumOf(at('przyjecie'))).toBeCloseTo(-0.6, 9);
  });
  it('wiersz słowny sumy: zawsze „+”, ujemne składniki w nawiasie', () => {
    const f = at('czas').find((x) => x.result.label === 'oczekiwany wynik przed/po')!;
    expect(formulaText(f)).toBe('−0,42 + ( −0,60 ) = −1,02');
    const r = at('razem').find((x) => x.result.label === 'oczekiwany wynik przed/po')!;
    expect(formulaText(r)).toBe('−0,42 + 0,80 + ( −1,75 ) = −1,37');
    const g = richToPlain(resolveText(lesson.steps[idx('gracze')].what, run.states[idx('gracze') + 1], run.env));
    expect(g).toContain('Razem: +1,02 + (−0,70) = +0,32 min');
  });
  it('pułapka 3: nowy zapis tylko w sesjach z buildem (0,6 × 0,80 = +0,48), razem −0,12; niepełne przyjęcie w rodzinie „kogo objęła zmiana”', () => {
    const t3 = lesson.traps.find((t) => t.id === 'bliski-zera')!;
    const body = richToPlain(t3.body);
    expect(body).toContain('dokłada 0,6 × 0,80 = +0,48 ms: razem −0,60 + 0,48 = −0,12 ms');
    const d = t3.demo as Demo<unknown>, env = makeEnv(DEFAULT, { pomiar: true }), st = d.init(env);
    expect(d.readouts!(st, env).find((r) => r.label === 'oczekiwany wynik przed/po')!.text).toBe('−0,12 ms');
    const v = JSON.stringify(d.view(st, env));
    expect(v).toContain('kogo objęła zmiana');
    expect(sandbox.params.find((p) => p.id === 'przyjecie')!.label).toBe('kogo objęła zmiana: niepełne przyjęcie');
  });
  it('trzy naraz −1,37; pytanie ok. 1,4 ms i 2,3 min', () => {
    expect(sumOf(at('razem'))).toBeCloseTo(-1.37, 9);
    const q = richToPlain(resolveText(lesson.question, run.states[0], run.env));
    expect(q).toContain('o ok. 1,4 ms');
    expect(q).toContain('o ok. 2,3 min');
  });
});

it('różnica okien z danych przeliczona inną drogą (krok 8, 3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const noise = generateSeries({ points: 28, level: 0, weeklyAmplitude: 0, noiseSd: 0.3, noiseAutocorrelation: 0.5 }, env.rng(1)).value;
    let before = 0, after = 0;
    for (let i = 0; i < 28; i++) {
      const d = i - 14, wd = ((d % 7) + 7) % 7;
      const y = 20.05 + WEEKLY_PATTERN[wd] + noise[i] - 0.03 * d + (d >= 0 ? -1.75 + 0.8 : 0);
      if (d < 0) before += y; else after += y;
    }
    const r2 = (x: number): number => Math.round(x * 100) / 100;
    const diff = formulasAt(idx('razem'), states, env).find((f) => f.result.label.startsWith('różnica okien'))!;
    expect(diff.result.value).toBeCloseTo(r2(r2(after / 14) - r2(before / 14)), 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20 i warianty suwaków)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (seed: number, params: Params): number => {
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    return found;
  };
  for (let seed = 1; seed <= 20; seed++) expect(check(seed, {})).toBeGreaterThan(0);
  for (const p of PARAM_VARIANTS) expect(check(DEFAULT, p)).toBeGreaterThan(0);
  for (const t of allTasks) for (const h of t.hints) expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
  for (const tr of lesson.traps) expectArithmetic(richToPlain(tr.body), `pułapka ${tr.id}`);
  for (const w of lesson.sheet.words) if (w.note) expectArithmetic(richToPlain(w.note), `ściąga ${w.name}`);
});

it('nazwane pomyłki predykcji zawsze „daleko” (ziarna 1–20)', () => {
  const ps = lesson.steps[idx('wybor')].predict as PredictTask, pc = lesson.steps[idx('razem')].predict as PredictTask;
  const z3 = task('11.4-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(ps.reveal(0, states[idx('wybor') + 1], env).verdict).toBe('daleko');
    expect(ps.reveal(2, states[idx('wybor') + 1], env).verdict).toBe('trafione');
    expect(pc.reveal(-2.97, states[idx('razem') + 1], env).verdict).toBe('daleko');
    expect(pc.reveal(-1.35, states[idx('razem') + 1], env).verdict).toBe('trafione');
    const e = makeEnv(seed, {}), st = z3.demo!.init(e);
    expect(z3.reveal(-1.5, st, e).verdict).toBe('daleko');
    expect(z3.reveal(-0.6, st, e).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z2 = task('11.4-z2') as NumericTask, e3 = task('11.4-z1-e3') as NumericTask;
  expect(z2.answer).toBeCloseTo(-1.08, 9);
  expect(gradeTask(z2, '−1,08 ms').correct).toBe(true);
  for (const w of ['-0,42', '-0,66', '-0,24', '1,08']) expect(gradeTask(z2, w).correct).toBe(false);
  expect(e3.answer).toBeCloseTo(-2.1, 9);
  expect(gradeTask(e3, '-2,1').correct).toBe(true);
  expect(gradeTask(e3, '-0,5').correct).toBe(false);
  expect(gradeTask(task('11.4-z5') as never, ['a']).correct).toBe(true);
});

it('podpisy w kadrze: kroki (ziarna i suwaki), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const p of PARAM_VARIANTS) runSteps(lesson, DEFAULT, p, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(p)}/${i}`)).toEqual([]));
  const demoLabels = (demo: Demo<unknown>, W: number, H: number, where: string): void => {
    for (const v of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(demo.view(demo.init(env), env), W, H, `${where} ${v.label}`)).toEqual([]);
    }
  };
  demoLabels(sandbox as Demo<unknown>, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica');
  const all: Params = Object.fromEntries(sandbox.params.filter((p) => p.kind === 'toggle').map((p) => [p.id, true]));
  for (const extra of <Params[]>[{}, { okno: '28', tempo: 0.06, efekt: -2, odsetek: 0.2 }, { okno: '7', tempo: -0.06, efekt: 1, mocny: 0.7, awaria: 0.8 }, { metryka: 'minuty' }]) {
    const env = makeEnv(DEFAULT, { ...all, ...extra });
    expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `wszystkie ${JSON.stringify(extra)}`)).toEqual([]);
  }
  for (const t of lesson.traps) demoLabels(t.demo as Demo<unknown>, AREA.pulapki.W, AREA.pulapki.H, `pułapka ${t.id}`);
  demoLabels((task('11.4-z3') as PredictTask).demo as Demo<unknown>, AREA.zadania.W, AREA.zadania.H, 'zadanie z3');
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

it('piaskownica: domyślne ustawienia = świat z pytania (te same liczby co krok 9); 100 światów', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const step9 = formulasAt(idx('lista'), states, env).find((f) => f.result.label.startsWith('różnica okien'))!.result.value;
  const se = makeEnv(DEFAULT, Object.fromEntries(sandbox.params.map((p) => [p.id, p.default])));
  const st = sandbox.init(se);
  expect(sandbox.readouts!(st, se)[0].value).toBe(step9);
  const runAll = (params: Params): number => {
    const e = makeEnv(DEFAULT, { ...Object.fromEntries(sandbox.params.map((p) => [p.id, p.default])), ...params });
    const gen = sandbox.actions![0].run(sandbox.init(e), e);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return r.value.worlds!.hits;
  };
  const off: Params = Object.fromEntries(sandbox.params.filter((p) => p.kind === 'toggle').map((p) => [p.id, false]));
  expect(runAll(off)).toBeLessThan(20);
  expect(runAll({})).toBeGreaterThan(80);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const p of PARAM_VARIANTS) {
    const r = runSteps(lesson, DEFAULT, p, ANSWERS);
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, r.states[k + 1], r.env)));
  }
  for (const t of allTasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
    if (t.kind === 'znajdz-blad') for (const sg of t.segments) texts.push(sg.why);
  }
  for (const tr of lesson.traps) texts.push(tr.body, tr.claim, tr.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('przebieg domyślny (kryteria ziarna): krok 1 |różnica| ≤ 0,1; krok 8 i krok 9 blisko oczekiwanych; sektory „poprawiają się” o 1,5–2,6 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const d = (id: string, params: Params = {}): number => {
    const r = Object.keys(params).length ? runSteps(lesson, DEFAULT, params, ANSWERS) : { states, env };
    return formulasAt(idx(id), r.states, r.env).find((f) => f.result.label.startsWith('różnica okien'))!.result.value;
  };
  expect(Math.abs(d('zero'))).toBeLessThanOrEqual(0.1);
  expect(Math.abs(d('razem') + 1.37)).toBeLessThanOrEqual(0.1);
  expect(Math.abs(d('lista', { metryka: 'minuty' }) + 2.3)).toBeLessThanOrEqual(0.15);
  const w = richToPlain(resolveText(lesson.steps[idx('wybor')].what, states[idx('wybor') + 1], env));
  const change = Number(/= (−?\d+,\d+) ms\. Bez losowania/.exec(w)![1].replace('−', '-').replace(',', '.'));
  expect(change).toBeLessThan(-1.5);
  expect(change).toBeGreaterThan(-2.6);
  const v: SceneSpec = views[idx('lista') + 1];
  expect(v.overlays?.[0]).toBeDefined();
});
