import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_THREE, type State } from '../../src/lessons/14.24/lesson';
import { ARRIVAL, FEW, LONG_REPS, STUDY_RATE, TRUTH_P95 } from '../../src/lessons/14.24/model';
import { sandbox } from '../../src/lessons/14.24/sandbox';
import { sheet } from '../../src/lessons/14.24/sheet';
import { traps } from '../../src/lessons/14.24/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_THREE]: 'bez-konca' };
const SEEDS = [...Array.from({ length: 20 }, (_, i) => i + 1), 12345, DEFAULT];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = (id: string): Task => flattenTasks(lesson.tasks).find((t) => t.id === id)!;
const textAt = (k: number, st: State[], env: Env, which: 'what' | 'why' = 'what'): string => richToPlain(resolveText(lesson.steps[k][which], st[k + 1], env));
const formulasAt = (k: number, st: State[], env: Env): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;

// przeliczenie niezależną drogą: rekurencja Erlanga B, czasy w minutach, 10 s = 1/6 minuty
function erlang(lam: number, mu: number, c: number): { C: number; p10: number; wait: number } {
  const a = lam / mu;
  let B = 1;
  for (let k = 1; k <= c; k++) B = (a * B) / (k + a * B);
  const C = B / (1 - (a / c) * (1 - B));
  return { C, p10: C * Math.exp(-((c * mu - lam) / 6)), wait: (C / (c * mu - lam)) * 60 };
}
const need = (lam: number): number => { let c = Math.floor(lam / 10) + 1; while (erlang(lam, 10, c).p10 > 0.05) c++; return c; };

it('kalkulator: tabela ze specyfikacji i przykłady z Pythona', () => {
  expect(ARRIVAL).toBe(30);
  expect(erlang(30, 10, 4).C).toBeCloseTo(0.509434, 5);
  expect(erlang(30, 10, 4).p10).toBeCloseTo(0.0962196, 6);
  expect(erlang(30, 10, 5).p10).toBeCloseTo(0.0084245, 6);
  expect(erlang(30, 10, 6).p10).toBeCloseTo(0.000668, 6);
  expect(erlang(38, 10, 5).p10).toBeCloseTo(0.064906, 6);
  expect(erlang(38, 10, 6).p10).toBeCloseTo(0.0060911, 6);
  expect(need(30)).toBe(5);
  expect(need(38)).toBe(6);
  expect(STUDY_RATE).toBe(38);
  expect(TRUTH_P95).toBeCloseTo(37.9654, 3);
  expect((6 * 0.9) / 0.1).toBeCloseTo(54, 9);
});

it('liczby w krokach zgadzają się z niezależnym rachunkiem (ziarna 1–20, 2, 12345)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const rates = states[0].rates, n = rates.length;
    expect(n).toBe(560);
    const sorted = [...rates].sort((x, y) => x - y), pos = ((n - 1) * 95) / 100, lo = Math.floor(pos);
    const p95 = sorted[lo] + (sorted[lo + 1] - sorted[lo]) * (pos - lo);
    expect(states[idx('szczyt') + 1].design).toBe(Math.ceil(p95 - 1e-9));
    // wzory z kroku 4: wyniki kalkulatora
    const f4 = formulasAt(idx('erlang'), states, env);
    expect(f4[0].result.value).toBeCloseTo(0.75, 9);
    expect(f4[1].result.value).toBeCloseTo(erlang(30, 10, 4).wait, 6);
    expect(f4[2].result.value).toBeCloseTo(erlang(30, 10, 4).p10, 6);
    // wzory z kroku 5 przy tempie projektowym
    const d = states[idx('szczyt') + 1].design, f5 = formulasAt(idx('szczyt'), states, env);
    expect(f5[0].result.value).toBeCloseTo(1 + (559 * 95) / 100, 9);
    expect(f5[1].result.value).toBeCloseTo(erlang(d, 10, 5).p10, 6);
    expect(f5[2].result.value).toBeCloseTo(erlang(d, 10, 6).p10, 6);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, suwaki skrajne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (seed: number, params: Record<string, number>, where: string): void => {
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${where}, ${step.id}`);
      found += expectArithmetic(textAt(k, states, env), `${where}, ${step.id}, co robimy`);
      found += expectArithmetic(textAt(k, states, env, 'why'), `${where}, ${step.id}, po co`);
    });
    expect(found, where).toBeGreaterThan(5);
  };
  for (const seed of SEEDS) check(seed, {}, `ziarno ${seed}`);
  for (const u of [10, 37, 50, 83, 95, 99]) check(DEFAULT, { wykorzystanie: u }, `wykorzystanie ${u}`);
  for (let c = 1; c <= 10; c++) check(DEFAULT, { serwery: c }, `serwery ${c}`);
});

it('wzory ściany: 24, 54 i 114 s oraz wynik suwaka', () => {
  const rows: Array<[number, string]> = [[80, '24,0'], [90, '54,0'], [95, '114,0'], [99, '594,0']];
  for (const [u, expected] of rows) {
    const { states, env } = runSteps(lesson, DEFAULT, { wykorzystanie: u }, ANSWERS), f = formulasAt(idx('sciana'), states, env)[0];
    expect(f.result.text).toBe(expected);
    expect(f.result.value).toBeCloseTo((6 * u / 100) / (1 - u / 100), 9);
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), what = textAt(idx('sciana'), states, env);
  for (const part of ['6 × 0,8 / (1 − 0,8) = 24 s', '6 × 0,9 / (1 − 0,9) = 54 s', '6 × 0,95 / (1 − 0,95) = 114 s']) expect(what, part).toContain(part);
});

it('przebieg domyślny: ziarno daje liczby ze specyfikacji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), s = states[states.length - 1];
  expect(s.design).toBe(38);
  const what4 = textAt(idx('erlang'), states, env);
  for (const part of ['9,62%', '0,84%', '0,5094', '0,2362', '3,1 s', '0,7 s']) expect(what4, part).toContain(part);
  const sims = s.sims!;
  expect(sims.c4.pLong).toBeGreaterThan(0.09);
  expect(sims.c4.pLong).toBeLessThan(0.102);
  expect(sims.c5.pLong).toBeGreaterThan(0.007);
  expect(sims.c5.pLong).toBeLessThan(0.0105);
  const rates = s.rates, hours = (thr: number): number => rates.filter((r) => r > thr).length;
  expect(hours(36.927)).toBeGreaterThanOrEqual(37);
  expect(hours(36.927)).toBeLessThanOrEqual(44);
  expect(hours(46.554)).toBeLessThanOrEqual(1);
  const what5 = textAt(idx('szczyt'), states, env);
  for (const part of ['532,05', '6,49%', '0,61%', 'cel złamany', 'cel spełniony']) expect(what5, part).toContain(part);
  const what6 = textAt(idx('odpowiedz'), states, env);
  for (const part of ['Na wieczorny szczyt trzeba 6 serwerów wejścia:', '5 serwerów wejścia daje przy tym tempie 6,49%', 'wystarczyłoby 5 serwerów wejścia']) expect(what6, part).toContain(part);
});

it('twierdzenia losowe: serwery na tempo projektowe, wzrost czekania, symulacja (ziarna 1–20, 2, 12345)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), last = states[states.length - 1];
    expect(need(last.design), `ziarno ${seed}`).toBe(6);
    expect(erlang(last.design, 10, 5).p10, `ziarno ${seed}: 5 serwerów łamie cel`).toBeGreaterThan(0.05);
    const l = states[idx('trzy') + 1].long!;
    expect(l.minutes).toEqual([10, 60, 240]);
    expect(l.firstMinuteS, `ziarno ${seed}`).toBeLessThan(l.waitS[0]);
    expect(l.waitS[0], `ziarno ${seed}`).toBeLessThan(l.waitS[1]);
    expect(l.waitS[1], `ziarno ${seed}`).toBeLessThan(l.waitS[2]);
    const sims = states[idx('erlang') + 1].sims!;
    expect(Math.abs(sims.c4.pLong - 0.0962), `ziarno ${seed}`).toBeLessThan(0.045);
    expect(Math.abs(sims.c5.pLong - 0.0084), `ziarno ${seed}`).toBeLessThan(0.012);
    expect(Math.abs(sims.c4.util - 0.75), `ziarno ${seed}`).toBeLessThan(0.04);
    const what6 = textAt(idx('odpowiedz'), states, env), what2 = textAt(idx('trzy'), states, env);
    expect(what6, `ziarno ${seed}`).toContain('Na wieczorny szczyt trzeba 6 serwerów wejścia:');
    expect(what2, `ziarno ${seed}`).toContain(`${LONG_REPS} razy`);
    const what5 = textAt(idx('szczyt'), states, env);
    expect(what5, `ziarno ${seed}`).toContain('5 serwerów wejścia daje wykorzystanie');
    expect(what5, `ziarno ${seed}`).toMatch(/\(cel złamany\), a 6 serwerów wejścia: [\d%]+ i [<\d, %]+ \(cel spełniony\)/);
  }
});

it('predykcja w kroku 2: poprawny wybór trafiony, pozostałe daleko', () => {
  const p = lesson.steps[idx('trzy')].predict as PredictTask;
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('trzy') + 1];
    expect(p.reveal('bez-konca', st, env).verdict).toBe('trafione');
    expect(p.reveal('akurat', st, env).verdict).toBe('daleko');
    expect(p.reveal('drobne', st, env).verdict).toBe('daleko');
    expect(richToPlain(p.reveal('akurat', st, env).comment)).toContain('średnia się tu nie wyrównuje');
    expect(p.reveal('bez-konca', st, env).truthText).toBe('wykorzystanie 100%, więc czekanie nie ustala się');
  }
});

it('klucze odpowiedzi zadań i znane pomyłki', () => {
  const z1a = task('14.24-z1a') as NumericTask;
  expect(z1a.answer).toBe(75);
  expect(gradeTask(z1a, '75%').correct).toBe(true);
  expect(gradeTask(z1a, '75').correct).toBe(true);
  expect(gradeTask(z1a, '300%').details.join(' ')).toContain('obciążenie');
  const z2a = task('14.24-z2a') as NumericTask, z2b = task('14.24-z2b') as NumericTask;
  expect(z2a.answer).toBeCloseTo(16, 9);
  expect(z2b.answer).toBeCloseTo(29.333, 1);
  expect(gradeTask(z2b, '29,3 s').correct).toBe(true);
  expect(gradeTask(z2b, '29').correct).toBe(true);
  expect(gradeTask(z2b, '3,52').correct).toBe(false);
  expect(gradeTask(z2b, '17,6').correct).toBe(false);
  expect(gradeTask(z2b, '17,6').details.join(' ')).toContain('szybciej niż ruch');
  expect(gradeTask(z2a, '3,2').details.join(' ')).toContain('1 − wykorzystanie');
  const z3 = task('14.24-z3') as PredictTask;
  expect(114 / 54).toBeCloseTo(2.111, 3);
  const verdict = (g: number): string => gradePredict(z3, g, undefined, makeEnv(DEFAULT, {})).verdictKind;
  expect(verdict(2.1)).toBe('trafione');
  expect(verdict(2.2)).toBe('trafione');
  expect(verdict(2.5)).toBe('blisko');
  expect(verdict(1.06)).toBe('daleko');
  expect(verdict(1.0)).toBe('daleko');
  expect(verdict(9)).toBe('daleko');
  const z4 = task('14.24-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's5']);
  expect(richToPlain(z4.segments[4].why)).toContain('0,624');
  expect(erlang(51, 10, 6).C).toBeCloseTo(0.624, 3);
  expect(erlang(51, 10, 6).p10).toBeCloseTo(0.1392, 3);
  expect(richToPlain(z4.segments[4].why)).toContain('13,92%');
});

it('manipulacja z1b: tylko najmniejsza liczba serwerów spełnia warunek', () => {
  const t = task('14.24-z1b') as ManipulationTask;
  const results: Record<number, boolean> = {};
  for (let c = 1; c <= 10; c++) {
    const env = makeEnv(DEFAULT, { ...defaultParams(t.demo.params), serwery: c }), r = gradeManipulation(t, t.demo.init(env), env);
    results[c] = r.ok;
    if (c === 5) expect(richToPlain(r.status)).toContain('6,49%');
    if (c === 5) expect(richToPlain(r.status)).toContain('średni napływ');
    if (c === 8) expect(richToPlain(r.status)).toContain('da się taniej');
    if (c <= 3) expect(richToPlain(r.status)).toContain('bez końca');
  }
  expect(Object.entries(results).filter(([, ok]) => ok).map(([c]) => Number(c))).toEqual([6]);
  const ch = task('14.24-z1c') as ChoiceTask;
  expect(ch.options.find((o) => o.correct)!.text).toContain('około 7%');
});

it('zestaw zadań: dwa studia, predykcja i znajdź błąd; etapy studiów liczone osobno', () => {
  expect(lesson.tasks.map((t) => t.kind)).toEqual(['studium', 'studium', 'predykcja', 'znajdz-blad']);
  expect(flattenTasks(lesson.tasks).length).toBe(7);
  expect((lesson.tasks[0] as CaseStudyTask).stages.map((t) => t.kind)).toEqual(['liczbowe', 'manipulacja', 'wybor']);
});

it('piaskownica: domyślne ustawienia równe krokom, akcje i brzegi', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), env = makeEnv(DEFAULT, defaultParams(sandbox.params)), d = sandbox.init(env);
  expect(d.rates).toEqual(states[0].rates);
  const text = (e: Env, s = sandbox.init(e)): string => (sandbox.readouts!(s, e)).map((r) => `${r.label}: ${r.text}`).join('\n');
  expect(text(env)).toContain('serwery dla średniego napływu 30 na minutę: 5');
  expect(text(env)).toContain('serwery dla tempa projektowego 38 na minutę: 6');
  expect(text(env)).toContain('szansa czekania dłużej niż 10 s: 0,84%');
  // bez rozrzutu tempo projektowe równa się średniemu
  const flat = makeEnv(DEFAULT, { ...defaultParams(sandbox.params), rozrzut: 0 });
  expect(text(flat)).toContain('serwery dla tempa projektowego 30 na minutę: 5');
  // wszystkie trzy akcje
  const run = (id: string, e: Env, s = sandbox.init(e)) => {
    const g = sandbox.actions!.find((a) => a.id === id)!.run(s, e);
    let r = g.next(), first = r.value;
    while (!r.done) r = g.next();
    return { first, last: r.value };
  };
  expect(run('dobierz', env).last.tryC).toBe(6);
  expect(run('dobierz', flat).last.tryC).toBe(5);
  const sim = run('symuluj', env).last.sim!;
  expect(Math.abs(sim.pLong - 0.0084)).toBeLessThan(0.012);
  expect(run('puszczaj', env).first.clock).toBe(0);
  expect(run('puszczaj', env).last.clock).toBe(600);
  // skrajne ustawienia: bez wyjątków i bez NaN w odczytach
  for (const v of demoVariants(sandbox)) {
    const e = makeEnv(DEFAULT, v.params), s = sandbox.init(e), t = text(e, s);
    expect(t, v.label).not.toMatch(/NaN|undefined|Infinity/);
    expect(labelProblems(sandbox.view(s, e), AREA.piaskownica.W, AREA.piaskownica.H, v.label)).toEqual([]);
  }
  const e1 = makeEnv(DEFAULT, { ...defaultParams(sandbox.params), serwery: 1 });
  expect(text(e1)).toContain('średnie czekanie [s]: bez końca');
});

it('pułapki: liczby z ekranu i brzegi', () => {
  const [t1, t2] = traps;
  const read = (demo: Demo<any>, params: Record<string, number>): Record<string, string> => {
    const e = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...params });
    return Object.fromEntries(demo.readouts!(demo.init(e), e).map((r) => [r.label, r.text]));
  };
  const a = read(t1.demo!, { naplyw: 30, serwery: 4 });
  expect(a['zapas serwerów nad obciążeniem']).toBe('33%');
  expect(a['czeka dłużej niż 10 s']).toBe('9,62%');
  expect(read(t1.demo!, { naplyw: 30, serwery: 5 })['czeka dłużej niż 10 s']).toBe('0,84%');
  expect(read(t1.demo!, { naplyw: 7.5, serwery: 1 })['czeka dłużej niż 10 s']).toBe('49,44%');
  expect(read(t1.demo!, { naplyw: 15, serwery: 2 })['czeka dłużej niż 10 s']).toBe('27,94%');
  expect(read(t1.demo!, { naplyw: 60, serwery: 8 })['czeka dłużej niż 10 s']).toBe('1,27%');
  expect(read(t1.demo!, { naplyw: 30, serwery: 3 })['czeka dłużej niż 10 s']).toBe('100%');
  const b = read(t2.demo!, { wzrost: 10 });
  expect(b['średnie czekanie przed [s]']).toBe('24,0');
  expect(b['średnie czekanie po [s]']).toBe('44,0');
  expect(b['wzrost czekania']).toBe('83%');
  expect(richToPlain(t2.body)).toContain('44,0 / 24,0 = 1,83, czyli o 83% więcej');
  expect(richToPlain(t1.body)).toContain('49,44%');
  expect(expectArithmetic(richToPlain(t2.body), 'pułapka 2')).toBeGreaterThan(0);
  for (const t of traps) {
    for (const v of demoVariants(t.demo!)) {
      const e = makeEnv(DEFAULT, v.params), s = t.demo!.init(e);
      expect(labelProblems(t.demo!.view(s, e), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v.label}`)).toEqual([]);
    }
  }
});

it('podpisy w kadrze: kroki (3 ziarna), suwaki skrajne, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ wykorzystanie: 10, serwery: 1 }, { wykorzystanie: 99, serwery: 10 }, { wykorzystanie: 95, serwery: 3 }])
    runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
  for (const id of ['14.24-z1b', '14.24-z3']) {
    const t = task(id) as ManipulationTask | PredictTask, demo = t.demo!;
    for (const v of demoVariants(demo)) {
      const e = makeEnv(DEFAULT, v.params);
      expect(labelProblems(demo.view(demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `${id}/${v.label}`)).toEqual([]);
    }
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms (też przy skrajnych suwakach)', () => {
  for (const params of [{}, { wykorzystanie: 99 }, { wykorzystanie: 10 }] as Array<Record<string, number>>) {
    const { states, env, views } = runSteps(lesson, DEFAULT, params, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
    });
    for (const [k, step] of lesson.steps.entries()) {
      if (!step.animate) continue;
      for (const t of [0.25, 0.5, 0.75]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id}/${t}`)).toEqual([]);
    }
  }
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('ściąga: bez C#, odnośniki w rejestrze, kod uruchamiany przez autora', () => {
  expect(Object.keys(sheet)).not.toContain('csharp');
  expect(sheet.python.length).toBeGreaterThanOrEqual(3);
  expect(sheet.sql.length).toBeGreaterThanOrEqual(2);
  for (const s of sheet.sql) expect(s.code).toContain('projekt.stacja.wejscia');
  expect(sheet.sql[1].code).toContain('10000');
  expect(sheet.links.map((l) => l.lessonId)).toEqual(['3.6', '3.10', '14.22', '14.23', '14.17', '6.7']);
  expect(sheet.words.every((w) => !/^[=≈]/.test(w.formula))).toBe(true);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of flattenTasks(lesson.tasks)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
  }
  for (const t of traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['wykorzystanie serwera', 'kolejka m/m/c', 'szansa czekania', 'tempo projektowe']) expect(findTerm(id)!.lessons).toContain('14.24');
});

it('teksty: terminy lekcji padają dopiero po wprowadzeniu, tytuł i pytanie z liczb', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const p = (lesson.steps[idx('trzy')].predict as PredictTask);
  expect(richToPlain(p.prompt)).not.toMatch(/wykorzystani|szans[aę] czekania|tempo projektowe|M\/M\/c/);
  expect(richToPlain(resolveText(lesson.question, states[0], env))).not.toMatch(/wykorzystani|tempo projektowe/);
  expect(lesson.title).toBe('30 graczy na minutę, wejście trwa 6 sekund. 3 serwery wejścia to akurat — czy na pewno?');
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('19:00–23:00');
  expect(FEW).toBe(3);
  const first = (id: string): number => lesson.steps.findIndex((s, k) => richToPlain(resolveText(s.what, states[k + 1], env)).includes(`[[${id}`) || resolveText(s.what, states[k + 1], env).includes(`[[${id}`));
  expect(first('wykorzystanie serwera')).toBe(idx('trzy'));
  expect(first('kolejka M/M/c')).toBe(idx('sciana'));
  expect(first('szansa czekania')).toBe(idx('erlang'));
  expect(first('tempo projektowe')).toBe(idx('szczyt'));
});

it('poprawki recenzji: widoczne podstawienia, szansa czekania z 4 miejscami, teksty pułapek', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(formulaText(formulasAt(idx('sciana'), states, env)[0])).toBe('6 × 0,80 / ( 1 − 0,80 ) = 24,0');
  const f4 = formulasAt(idx('erlang'), states, env).map(formulaText);
  expect(f4[1]).toContain('0,5094 × 6 / ( 4 × ( 1 − 0,75 ) )');
  expect(f4[2]).toMatch(/^0,5094 × 0,1889 = 9,62%$/);
  for (const k of [idx('erlang'), idx('szczyt'), idx('odpowiedz')]) for (const t of formulasAt(k, states, env).map(formulaText)) {
    if (t.includes(' × e')) continue;
    for (const m of t.matchAll(/0,(\d+) × 0,(\d+) =/g)) { expect(m[1].length, t).toBe(4); expect(m[2].length, t).toBe(4); }
  }
  expect(formulaText(formulasAt(idx('szczyt'), states, env)[0])).toMatch(/^1 \+ \d+ × 95 \/ 100 = /);
  expect(formulasAt(idx('szczyt'), states, env)[0].expr.map((t) => (typeof t === 'string' ? t : t.label))).toContain('(liczba godzin − 1)');
  expect(textAt(idx('naplyw'), states, env)).toContain('średnio 6 s. Obciążenie = napływ');
  const why3 = textAt(idx('sciana'), states, env, 'why');
  expect(why3).toContain('kilkanaście procent');
  expect(why3).toContain('(ruch większy o 19%)');
  expect(textAt(idx('odpowiedz'), states, env, 'why')).not.toContain('bez serii');
  const [t1, t2] = traps;
  expect(richToPlain(t2.watch ?? '')).toContain('czekanie rośnie o 5%, czyli dalej ok. 5 razy szybciej niż ruch');
  expect(richToPlain(t1.body)).not.toContain('na styk');
  expect(sheet.python[2].code).toContain('default_rng(4)');
});
