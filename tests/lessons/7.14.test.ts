import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, MethodTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { getEntry } from '../../src/lessons/registry';
import lesson, { PREDICT_PAIRS, type State } from '../../src/lessons/7.14/lesson';
import { LESSON_PATH, LEVEL_IDS, LEVELS, ORDER_NOTE, SCENARIOS, SECOND_PATH, leafFor, mannWhitneyP, tTestP, type Path } from '../../src/lessons/7.14/model';
import { checkPath, effectivePath, sandbox } from '../../src/lessons/7.14/sandbox';
import { gateDemo, minPDemo, trendDemo } from '../../src/lessons/7.14/traps';
import { mannWhitneyU, welchTTest, studentTTest } from '../../src/stats/htest-two';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_PAIRS]: 'pary' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
function runAction<D>(demo: Demo<D>, seed: number, params: Record<string, boolean> = {}): D {
  const env = makeEnv(seed, params);
  const g = demo.actions![0].run(demo.init(env), env);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}
const rate = (xs: boolean[]): number => xs.filter(Boolean).length / xs.length;

describe('reguła liścia', () => {
  it('dwanaście scenariuszy: ścieżka prowadzi do karty, karty różne i w rejestrze', () => {
    for (const sc of SCENARIOS) {
      expect(leafFor(sc.path).card, sc.id).toBe(sc.card);
      expect(getEntry(sc.card), sc.card).toBeDefined();
    }
    expect(new Set(SCENARIOS.map((s) => s.card)).size).toBe(12);
  });
  it('pytanie lekcji → 8.B3 z uwagą o agregacji; drugi przejazd → 8.B12', () => {
    const l = leafFor(LESSON_PATH);
    expect(l.card).toBe('8.B3');
    expect(l.notes.join(' ')).toContain('sesja_id');
    expect(leafFor(SECOND_PATH).card).toBe('8.B12');
    expect(leafFor({ ...LESSON_PATH, jednostka: 'szereg' }).card).toBeNull();
    expect(leafFor({ ...LESSON_PATH, miara: 'male' }).card).toBeNull();
  });
  it('mediana należy do gałęzi percentyli, nie do testów rangowych (te pytają o kolejność)', () => {
    const base: Path = { typ: 'ciagla', cel: 'porownac', grupy: 'dwie', miara: 'zwykle', jednostka: 'niezalezne' };
    expect(LEVELS.miara.options.find((o) => o.id === 'zwykle')!.label).not.toContain('mediana');
    expect(LEVELS.miara.options.find((o) => o.id === 'percentyl')!.label).toContain('mediana');
    const rank = leafFor(base);
    expect(rank.card).toBe('8.B5');
    expect(rank.notes).toContain(ORDER_NOTE);
    const two = leafFor({ ...base, miara: 'percentyl' });
    expect(two.card).toBe('8.B9');
    expect(two.notes.join(' ')).toMatch(/8\.B7.*8\.B2/);
    const pairs = leafFor({ ...base, grupy: 'pary', miara: 'percentyl' });
    expect(pairs.notes.join(' ')).toContain('8.C3');
    expect(leafFor({ ...base, grupy: 'jedna', miara: 'percentyl' }).card).toBe('8.A3');
    expect(leafFor(LESSON_PATH).notes).not.toContain(ORDER_NOTE);
  });
  it('każda pełna ścieżka daje kartę z rejestru albo powód', () => {
    let n = 0;
    for (const typ of ['ciagla', 'taknie', 'zliczenie', 'kategoria', 'przezycie', 'przestrzen'])
      for (const cel of ['porownac', 'norma', 'zgodnosc', 'zaleznosc', 'trend', 'uklad'])
        for (const grupy of ['jedna', 'dwie', 'pary', 'wiele'])
          for (const miara of ['srednia', 'srednia-ogon', 'zwykle', 'percentyl', 'rozklad', 'odsetek', 'male'])
            for (const jednostka of ['niezalezne', 'probki', 'gracze', 'szereg']) {
              const p = effectivePath({ typ, cel, grupy, miara, jednostka });
              const leaf = leafFor(p);
              if (leaf.card) expect(getEntry(leaf.card), JSON.stringify(p)).toBeDefined();
              else expect(leaf.reason.length, JSON.stringify(p)).toBeGreaterThan(10);
              n++;
            }
    expect(n).toBeGreaterThan(1000);
  });
  it('piaskownica: poziom bez wartości ucina dalsze, nieistotne są puste, sprawdzenie ścieżki', () => {
    expect(effectivePath({ typ: '', cel: 'porownac', grupy: 'dwie', miara: 'srednia', jednostka: 'probki' })).toEqual({ typ: '', cel: '', grupy: '', miara: '', jednostka: '' });
    expect(effectivePath({ typ: 'ciagla', cel: 'trend', grupy: 'dwie', miara: 'srednia', jednostka: 'szereg' })).toEqual({ typ: 'ciagla', cel: 'trend', grupy: '', miara: '', jednostka: 'szereg' });
    for (const sc of SCENARIOS) {
      const p: Path = effectivePath(sc.path);
      expect(checkPath(p, sc).ok, sc.id).toBe(true);
      const other = SCENARIOS.find((o) => o.card !== sc.card)!;
      expect(checkPath(effectivePath(other.path), sc).ok, sc.id).toBe(false);
    }
    // stan początkowy: poziomy czekające na wcześniejszą odpowiedź nie są „nie dotyczy”
    const env0 = makeEnv(DEFAULT, {});
    const start = JSON.stringify(sandbox.view(sandbox.init(env0), env0));
    expect(start).not.toContain('nie dotyczy');
    expect(JSON.stringify(sandbox.view(sandbox.init(makeEnv(DEFAULT, { typ: 'ciagla', cel: 'trend' })), env0))).toContain('nie dotyczy');
    expect(sandbox.params[0].help).toBe('Zacznij tutaj: co jest w kolumnie?');
    expect(sandbox.params[1].help).toContain('wcześniejsze');
    const env = makeEnv(DEFAULT, Object.fromEntries(LEVEL_IDS.map((l) => [l, LESSON_PATH[l]])));
    const d = sandbox.init(env);
    expect(sandbox.readouts!(d, env).find((r) => r.label === 'karta')!.text).toBe('8.B3 Test t Welcha');
  });
});

it('proste testy w symulacjach zgadzają się z biblioteką', () => {
  const r = makeEnv(3, {}).rng(9);
  for (let k = 0; k < 5; k++) {
    const a = Array.from({ length: 40 + k * 7 }, () => r.normal(20, 3));
    const b = Array.from({ length: 35 + k * 5 }, () => r.normal(21, 5));
    expect(tTestP(a, b, false)).toBeCloseTo(welchTTest(a, b).pValue, 9);
    expect(tTestP(a, b, true)).toBeCloseTo(studentTTest(a, b).pValue, 9);
    expect(mannWhitneyP(a, b)).toBeCloseTo(mannWhitneyU(a, b, { method: 'asymptotic' }).pValue, 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 5; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThanOrEqual(5);
  }
  for (const w of lesson.sheet.words) if (w.note) expectArithmetic(w.note, `ściąga: ${w.name}`);
});

it('liczby kroków ze stałych przykładu', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/ /g, ' ');
  expect(text('jednostka')).toContain('180 000 / 550 = 327,3');
  expect(text('drugi')).toContain('3 × 12 / 24 = 1,5 awarii');
  expect(text('lisc')).toContain('8.B3 Test t Welcha');
  expect(text('odpowiedz')).toContain('8.B4 Test t Studenta');
  const f = formulasAt(idx('jednostka'), states, env);
  expect(f[1].result.text).toBe('1,59');
});

it('predykcja par: „dwa okresy = dwie grupy” zawsze „daleko”', () => {
  const p = lesson.steps[idx('grupy')].predict as PredictTask;
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p.reveal('niezalezne', states[idx('grupy') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('pary', states[idx('grupy') + 1], env).verdict).toBe('trafione');
  }
});

it('zadania: klucze i typowe pomyłki', () => {
  const z1 = task('7.14-z1') as MethodTask;
  expect(z1.options.map((o) => o.id).sort()).toEqual(['8.B1', '8.B10', '8.B12', '8.B13', '8.B3', '8.B8', '8.B9', '8.C1', '8.D1', '8.E1', '8.G4', '8.I2']);
  expect(z1.options.find((o) => o.id === '8.B3')!.label).toBe('8.B3 Test t Welcha');
  expect(Object.fromEntries(z1.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: '8.B3', b: '8.B10', c: '8.C1', d: '8.B13', e: '8.B9', f: '8.B8', g: '8.D1', h: '8.E1', i: '8.G4', j: '8.B12', k: '8.I2', l: '8.B1' });
  expect(richToPlain(z1.prompt)).toContain('Każdej karty użyj dokładnie raz');
  expect(z1.scenarios.find((s) => s.id === 'a')!.why).toContain('8.B1) też byłaby poprawna');
  expect(z1.scenarios.find((s) => s.id === 'b')!.why).not.toContain('Permutacja całych sesji');
  const z3 = task('7.14-z3') as FindErrorTask;
  expect(z3.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2']);
  const z4 = task('7.14-z4') as ChoiceTask;
  expect(gradeTask(z4, ['a']).correct).toBe(true);
  expect(gradeTask(z4, ['b']).correct).toBe(false);
});

describe('pułapki: przebieg domyślny (ziarno lekcji)', () => {
  it('trend: test „istotny” przy zerowym efekcie buildu', () => {
    const d = trendDemo.init(makeEnv(DEFAULT, {}));
    expect(d.p).toBeLessThan(0.05);
    expect(d.diff).toBeLessThan(0);
  });
  it('bramka normalności: Welch wykrywa, Mann–Whitney prawie nie; normalność odrzucona', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const off = runAction(gateDemo, DEFAULT, { bramka: false });
    const on = runAction(gateDemo, DEFAULT, { bramka: true });
    expect(rate(off.hit)).toBeGreaterThan(0.85);
    expect(rate(on.hit)).toBeLessThan(0.15);
    expect(rate(off.norm)).toBeGreaterThan(0.95);
    const body = richToPlain(lesson.traps[0].body);
    expect(body).toContain('i bardzo długich, i bardzo krótkich');
    expect(body).toContain('z 18,0 do 24,7 min');
    expect(body).toContain('dokładnie w połowie par');
    expect(body).not.toContain('mają tylko więcej bardzo długich');
  });
  it('najmniejsze p z trzech podnosi alarmy, Welch + Student prawie nie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const m = runAction(minPDemo, DEFAULT);
    expect(rate(m.three)).toBeGreaterThan(rate(m.welch) + 0.015);
    expect(rate(m.two) - rate(m.welch)).toBeLessThan(0.01);
    expect(rate(m.welch)).toBeLessThan(0.075);
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const envS = makeEnv(DEFAULT, {});
  expect(labelProblems(sandbox.view(sandbox.init(envS), envS), AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica')).toEqual([]);
  const views: Array<[string, SceneSpec]> = [];
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const bramka of [false, true]) {
      const env = makeEnv(seed, { bramka });
      views.push([`bramka ${seed}/${bramka}`, gateDemo.view(gateDemo.init(env), env)]);
    }
    const env = makeEnv(seed, {});
    views.push([`trend ${seed}`, trendDemo.view(trendDemo.init(env), env)]);
    views.push([`minp ${seed}`, minPDemo.view(minPDemo.init(env), env)]);
  }
  views.push(['bramka po akcji', gateDemo.view(runAction(gateDemo, DEFAULT, { bramka: false }), makeEnv(DEFAULT, {}))]);
  for (const [where, v] of views) expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, where)).toEqual([]);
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

it('terminy: [[…]] trafiają w słownik, nowe terminy nie padają przed krokiem „miara”', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    if (t.kind === 'dobierz-metode') for (const s of t.scenarios) texts.push(s.text, s.why);
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  const p = lesson.steps[idx('grupy')].predict!;
  texts.push(p.prompt, p.explanation, ...p.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  const before = [resolveText(lesson.question, states[0], env), ...lesson.steps.slice(0, idx('miara')).flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]), p.prompt, ...p.hints];
  for (const t of before) expect(t).not.toMatch(/parametryczn/);
});
