import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_RATIO, type State } from '../../src/lessons/11.16/lesson';
import { STAY_WEAK, WORLD0, analyze, drawPlayers, drawWith, expected, type Stats } from '../../src/lessons/11.16/model';
import { instrumentalVariableWald } from '../../src/stats/causal';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RATIO]: -2 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: Env): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const defaults = (demo: Demo<any>): Record<string, number | boolean | string> => Object.fromEntries(demo.params.map((p) => [p.id, p.default]));
const finish = <D>(demo: Demo<D>, s: D, env: Env): D => {
  const it = demo.actions![0].run(s, env);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
};
const statsAt = (st: State[], k: number): Stats => analyze(st[k].d);

// niezależne od model.ts: liczby z surowych tablic graczy
function rawStats(d: { n: number; odd: Float64Array; high: Float64Array; y: Float64Array }) {
  let nE = 0, nO = 0, hE = 0, hO = 0, yE = 0, yO = 0;
  for (let i = 0; i < d.n; i++) {
    if (d.odd[i] === 1) { nO++; hO += d.high[i]; yO += d.y[i]; } else { nE++; hE += d.high[i]; yE += d.y[i]; }
  }
  const sh = (c: number, n: number): number => Math.floor((c * 1000 / n) + 0.5) / 1000;   // liczby całkowite → połówki w górę
  const shE = sh(hE, nE), shO = sh(hO, nO), tE = Math.round((yE / nE) * 100) / 100, tO = Math.round((yO / nO) * 100) / 100;
  return { shE, shO, dS: Math.round((shO - shE) * 1000) / 1000, tE, tO, dT: Math.round((tO - tE) * 100) / 100 };
}

it('przeliczenie inną drogą (3 ziarna): odsetki, czasy, iloraz, przedział, F', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[0].d, r = rawStats(d), k2 = idx('przypadek'), k3 = idx('iloraz');
    const f2 = formulasAt(k2, states, env), f3 = formulasAt(k3, states, env);
    expect(f2[0].result.value).toBeCloseTo(r.dS, 9);
    expect(f2[1].result.value).toBeCloseTo(r.dT, 9);
    expect(f3[0].result.value).toBeCloseTo(Math.round((r.dT / r.dS) * 10) / 10, 9);
    const w = instrumentalVariableWald(d.y, d.high, d.odd);
    expect(Math.abs(f3[0].result.value - w.effect.estimate)).toBeLessThan(0.05);
    const f4 = formulasAt(idx('warunki'), states, env)[0].result.value;
    expect(Math.abs(f4 / w.firstStageF - 1)).toBeLessThan(0.02);
    const f5 = formulasAt(idx('odpowiedz'), states, env);
    expect(Math.abs(f5[0].result.value - w.effect.lower)).toBeLessThan(0.11);
    expect(Math.abs(f5[1].result.value - w.effect.upper)).toBeLessThan(0.11);
    expect(f5[0].result.value).toBeLessThan(f5[1].result.value);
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
    expect(found).toBeGreaterThan(8);
  }
});
it('typowa pomyłka (wpływ parzystości bez dzielenia, wpisana z 1 miejscem) zawsze „daleko” (ziarna 1–40 i 12345); trafienie jest trafione; komentarze rozpoznają pomyłkę', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const p = lesson.steps[idx('iloraz')].predict as PredictTask;
  const seeds = [...Array.from({ length: 40 }, (_, i) => i + 1), 12345];
  let checked = 0;
  for (const seed of seeds) {
    const env = makeEnv(seed, {}), s: State = { phase: 3, d: drawPlayers(env) }, a = analyze(s.d);
    const dt1 = Math.round(a.dTime * 10) / 10;
    expect(Math.abs(dt1 - (a.ratio as number)), `ziarno ${seed}: pomyłka pokrywa się z odpowiedzią`).toBeGreaterThan(0.06);
    const rd = p.reveal(dt1, s, env);
    expect(rd.verdict, `ziarno ${seed}`).toBe('daleko');
    expect(rd.comment, `ziarno ${seed}`).toContain('wpływ parzystości na czas sesji, a nie wpływ cieni');
    checked++;
    expect(p.reveal(a.est as number, s, env).verdict).toBe('trafione');
    expect(p.reveal(a.est! + 0.2, s, env).verdict).not.toBe('trafione');
    expect(p.reveal(a.est! + 5, s, env).verdict).toBe('daleko');
    const naive1 = Math.round((a.naive as number) * 10) / 10;
    expect(p.reveal(naive1, s, env).comment, `ziarno ${seed}`).toContain('naiwna różnica');
    if (Math.abs(a.dTime) > 0.15) expect(p.reveal(0, s, env).comment, `ziarno ${seed}`).toContain('Zero znaczyłoby');
    if (a.dTime < 0) expect(p.reveal(1, s, env).comment).toContain('Znak nie zgadza się');
    if (a.dTime < 0) expect(p.reveal(-4.5, s, env).comment).toContain('Kierunek się zgadza');
  }
  expect(checked).toBe(seeds.length);
});
it('krok 3: „Po co” mówi o różnicy odsetków w punktach procentowych, nie o odsetku wszystkich graczy', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), k = idx('iloraz'), a = statsAt(states, k + 1);
  const why = resolveText(lesson.steps[k].why, states[k + 1], env);
  expect(why).toContain(`o ${(a.dShare * 100).toFixed(1).replace('.', ',')} punktu procentowego więcej graczy`);
});
it('pułapka 2: iloraz oczekiwany liczony wzorem z podstawionymi liczbami', () => {
  const demo = lesson.traps[1].demo!;
  for (const [direct, want] of [[-1, '−4,0'], [-2, '−6,0'], [0, '−2,0']] as const) {
    const env = makeEnv(DEFAULT, { direct }), s = demo.init(env), fs = demo.formulas!(s, env);
    const f = fs.find((x) => x.result.label === 'iloraz oczekiwany (min)')!;
    expect(f.result.text).toBe(want);
    expect(formulaText(f)).toContain('/ 0,50');
    expectArithmetic(formulaText(f), `direct ${direct}`);
  }
});
it('wartości oczekiwane zgadzają się ze specyfikacją (liczone ręcznie)', () => {
  const e = expected(WORLD0);
  expect(e.shareEven).toBeCloseTo(0.3, 12);
  expect(e.shareOdd).toBeCloseTo(0.3 + 0.7 * (5 / 7), 12);        // 80%
  expect(e.timeEven).toBeCloseTo(30 + 3 - 0.6, 12);               // 32,4
  expect(e.timeOdd).toBeCloseTo(30 + 3 - 1.6, 12);                // 31,4
  expect(e.ratio).toBeCloseTo((31.4 - 32.4) / (0.8 - 0.3), 12);   // −2
  expect(e.naive).toBeCloseTo((0.3 * 38 + 0.25 * 28) / 0.55 - 30, 12);   // +3,45
  expect(expected({ ...WORLD0, direct: -1 }).ratio).toBeCloseTo(-4, 12);
  expect(expected({ ...WORLD0, stay: STAY_WEAK }).dShare).toBeCloseTo(0.028, 12);
});
it('generator: połowa nieparzystych, zapaleńcy bez związku z parzystością, parzyści mają wysokie tylko z zapalenia', () => {
  const d = drawWith(new Rng(5), { ...WORLD0, n: 20000 });
  let odd = 0, enthE = 0, enthO = 0, highE = 0;
  for (let i = 0; i < d.n; i++) {
    odd += d.odd[i];
    if (d.odd[i] === 1) enthO += d.enth[i]; else { enthE += d.enth[i]; highE += d.high[i]; }
  }
  expect(odd).toBe(10000);
  expect(highE).toBe(enthE);
  expect(Math.abs(enthE / 10000 - 0.3)).toBeLessThan(0.02);
  expect(Math.abs(enthO / 10000 - 0.3)).toBeLessThan(0.02);
  const a = analyze(d), e = expected(WORLD0);
  expect(Math.abs(a.shareOdd - e.shareOdd)).toBeLessThan(0.02);
  expect(Math.abs(a.timeEven - e.timeEven)).toBeLessThan(0.6);
  expect(Math.abs((a.est as number) - (e.ratio as number))).toBeLessThan(0.7);
});
it('wiele ziaren: iloraz obejmuje prawdę, naiwne porównanie ją mija, F ogromne', () => {
  let sum = 0, cover = 0, naiveSum = 0, fMin = Infinity;
  const N = 40;
  for (let seed = 1; seed <= N; seed++) {
    const a = analyze(drawPlayers(makeEnv(seed, {})));
    sum += a.est as number; naiveSum += a.naive as number; fMin = Math.min(fMin, a.f);
    if ((a.lo as number) <= -2 && (a.hi as number) >= -2) cover++;
  }
  expect(Math.abs(sum / N + 2)).toBeLessThan(0.45);       // błąd średniej z 40 ziaren ok. 0,13
  expect(Math.abs(naiveSum / N - 3.45)).toBeLessThan(0.3);
  expect(cover).toBeGreaterThanOrEqual(33);               // przedział 95%: oczekiwane ok. 38 z 40
  expect(fMin).toBeGreaterThan(900);
});
it('przebieg domyślny: kryteria ziarna', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), a = statsAt(states, states.length - 1);
  expect(a.naive).toBeGreaterThan(3.3); expect(a.naive).toBeLessThan(3.7);
  expect(a.est).toBeGreaterThan(-2.3); expect(a.est).toBeLessThan(-1.7);
  expect(a.hi).toBeLessThan(0); expect(a.lo).toBeLessThan(-2);
  expect(a.dTime).toBeLessThan(-0.85); expect(a.dTime).toBeGreaterThan(-1.15);
  expect(Math.abs(a.enthEven - a.enthOdd)).toBeLessThan(0.012);
  expect(a.f).toBeGreaterThan(1000);
});
it('teksty zależne od losowania mają wersje (ziarna 1–20): przedział i kierunek', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), a = statsAt(states, states.length - 1);
    const what = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
    const zero = (a.lo as number) <= 0 && (a.hi as number) >= 0;
    expect(what.includes('obejmuje zero'), `ziarno ${seed}`).toBe(zero);
    if (!zero) expect(what.includes('leży poniżej zera') || what.includes('leży powyżej zera')).toBe(true);
    expect(richToPlain(resolveText(lesson.steps[idx('naiwnie')].what, states[1], env))).toContain('wydłużają');
  }
});
it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('11.16-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo((18 - 16) / (0.7 - 0.2), 9);
  expect(gradeTask(z1, '4').correct).toBe(true);
  expect(gradeTask(z1, '4 teleportów').correct).toBe(true);
  for (const wrong of ['2', '2,86', '1', '0,7']) expect(gradeTask(z1, wrong).correct, wrong).toBe(false);
  const mistakes = (z1.mistakes ?? []).map((m) => m.value);
  expect(mistakes).toEqual([2, 2 / 0.7, 1]);
  const z2 = task('11.16-z2') as ChoiceTask;
  expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['serwery']);
  const z3 = task('11.16-z3') as FindErrorTask;
  expect(z3.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
  expect(richToPlain(z3.segments[0].text)).toContain('30% kontra 80%');
  expect(richToPlain(z3.segments[2].text)).toContain('−2 min');
});
it('pułapka 1: słaby instrument — rozstęp środkowej połowy rośnie wielokrotnie, przedziały obejmują zero, F < 10', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const demo = lesson.traps[0].demo as Demo<any>;
  const run = (stay: number): { iqr: number; cover0: number; fMed: number; done: number } => {
    const env = makeEnv(DEFAULT, { stay });
    const end = finish(demo, demo.init(env), env);
    return { iqr: end.sum.q3 - end.sum.q1, cover0: end.sum.cover0, fMed: end.sum.fMed, done: end.sum.done };
  };
  const strong = run((5 / 7) * 100), weak = run(STAY_WEAK * 100);
  expect(strong.done).toBe(200);
  expect(weak.iqr).toBeGreaterThan(strong.iqr * 5);
  expect(weak.cover0).toBeGreaterThan(180);
  expect(strong.cover0).toBeLessThan(100);
  expect(weak.fMed).toBeLessThan(10);
  expect(strong.fMed).toBeGreaterThan(900);
});
it('pułapka 2: wpływ bezpośredni parzystości przesuwa iloraz o wpływ ÷ odsetek (ziarna 1–12)', () => {
  const demo = lesson.traps[1].demo as Demo<any>;
  let s0 = 0, s1 = 0;
  const N = 12;
  for (let seed = 1; seed <= N; seed++) {
    s0 += demo.init(makeEnv(seed, { direct: 0 })).a.est;
    s1 += demo.init(makeEnv(seed, { direct: -1 })).a.est;
  }
  expect(Math.abs(s0 / N + 2)).toBeLessThan(0.7);
  expect(Math.abs(s1 / N + 4)).toBeLessThan(0.8);
  expect(s1 / N).toBeLessThan(s0 / N - 1.2);
});
it('piaskownica: domyślne ustawienia dają liczby z kroków; skraje bez NaN i bez wyjścia z kadru', () => {
  const env0 = makeEnv(DEFAULT, defaults(lesson.sandbox)), s0 = lesson.sandbox.init(env0), { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(s0.st).toEqual(analyze(states[states.length - 1].d));
  const f = lesson.sandbox.formulas!(s0, env0);
  expect(f[0].result.text).toBe(formulasAt(idx('iloraz'), states, env0)[0].result.text);
  const cases: Array<Record<string, number>> = [{ n: 500 }, { n: 20000 }, { stay: 0 }, { stay: 100 }, { stay: STAY_WEAK * 100 }, { enth: 0 }, { enth: 60 }, { enth: 0, stay: 0 }, { direct: -2 }, { direct: 2 }, { effect: -5, adv: 20 }, { effect: 5, adv: 0 }, { n: 500, stay: STAY_WEAK * 100, enth: 60, direct: 2, effect: 5, adv: 20 }];
  const problems: string[] = [];
  for (const c of cases) {
    const env = makeEnv(DEFAULT, { ...defaults(lesson.sandbox), ...c }), s = lesson.sandbox.init(env), name = JSON.stringify(c);
    problems.push(...labelProblems(lesson.sandbox.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, name));
    for (const r of lesson.sandbox.readouts!(s, env)) { expect(r.text, name).not.toMatch(/NaN|Infinity|undefined/); if (r.value !== undefined) expect(Number.isFinite(r.value), `${name}: ${r.label}`).toBe(true); }
  }
  expect(problems).toEqual([]);
  const none = lesson.sandbox.init(makeEnv(DEFAULT, { ...defaults(lesson.sandbox), enth: 0, stay: 0 }));
  expect(none.st.est).toBeNull();
});
it('podpisy w kadrze: kroki (3 ziarna), pułapki przy każdym położeniu suwaka i po akcji', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const weak = lesson.traps[0].demo as Demo<any>, bias = lesson.traps[1].demo as Demo<any>;
  for (const p of weak.params[0].values!) {
    const env = makeEnv(DEFAULT, { stay: p }), s = weak.init(env);
    expect(labelProblems(weak.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `słaby ${p}`)).toEqual([]);
    const end = finish(weak, s, env);
    expect(labelProblems(weak.view(end, env), AREA.pulapki.W, AREA.pulapki.H, `słaby ${p} po akcji`)).toEqual([]);
  }
  for (const direct of [-2, -1, 0, 1, 2]) {
    const env = makeEnv(DEFAULT, { direct }), s = bias.init(env);
    expect(labelProblems(bias.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `jasność ${direct}`)).toEqual([]);
  }
});
it('stałe klucze aktorów i elementów między krokami (płynne przejścia)', () => {
  const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const keys = (v: SceneSpec): string[] => v.actors.map((a) => `${a.kind}:${a.id}:${'items' in a ? a.items.map((i) => i.key).join(',') : 'series' in a ? a.series.map((s) => s.key).join(',') : ''}`);
  for (const v of views) expect(keys(v)).toEqual(keys(views[0]));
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
  for (const o of (task('11.16-z2') as ChoiceTask).options) texts.push(o.why);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(findTerm('eksperyment naturalny')).toBeDefined();
  expect(findTerm('zmienna instrumentalna')).toBeDefined();
});
