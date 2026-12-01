import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_LINE, PREDICT_ODDS, paramsLine, type State } from '../../src/lessons/9.8/lesson';
import { BIN_ROWS, FIT240, LIN, LL_FLAT, LL_STEP5, OR10, OR10_CI, SE_B1, SHIFT, drawEngagementWorld, drawModelWorld, fitCloud } from '../../src/lessons/9.8/model';
import { Z2_ID } from '../../src/lessons/9.8/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_LINE]: 112, [PREDICT_ODDS]: 8 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: Env): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sum = (xs: readonly number[]): number => { let s = 0; for (const x of xs) s += x; return s; };
const share = (c: { returned: readonly number[] }): number => sum(c.returned) / c.returned.length;
const logistic = (z: number): number => 1 / (1 + Math.exp(-z));

// ───────────── liczby ze specyfikacji (przeliczone w Pythonie: numpy, scipy) ─────────────

it('dane główne: koszyki, kursy, dopasowanie, wiarygodność', () => {
  expect(BIN_ROWS.map((r) => r.odds)).toEqual([0.5, 1, 2, 4]);
  expect(BIN_ROWS.map((r) => r.logOdds.toFixed(3))).toEqual(['-0.693', '0.000', '0.693', '1.386']);
  expect(BIN_ROWS.map((r) => r.share.toFixed(3))).toEqual(['0.333', '0.500', '0.667', '0.800']);
  expect(FIT240.coefficients[0]).toBeCloseTo(-1.3863, 4);
  expect(FIT240.coefficients[1]).toBeCloseTo(0.069315, 5);
  expect(SE_B1).toBeCloseTo(0.0131, 4);
  expect(OR10).toBeCloseTo(2, 4);
  expect(OR10_CI[0]).toBeCloseTo(1.55, 2);
  expect(OR10_CI[1]).toBeCloseTo(2.59, 2);
  expect(LL_STEP5).toBeCloseTo(-148.0, 1);
  expect(LL_FLAT).toBeCloseTo(-163.6, 1);
  expect(LIN.intercept).toBeCloseTo(0.1833, 4);
  expect(LIN.slope).toBeCloseTo(0.015667, 5);
  // tabela krzywej z prostej −1,386 + 0,0693 × minuty
  const table: Array<[number, number]> = [[0, 20], [10, 33.3], [15, 41.4], [20, 50], [25, 58.6], [30, 66.7], [35, 73.9], [40, 80], [50, 88.9], [60, 94.1]];
  for (const [m, pct] of table) expect(logistic(-1.386 + 0.0693 * m) * 100).toBeCloseTo(pct, 0);
  expect(Math.exp(-1.386 + 0.0693 * 25)).toBeCloseTo(1.414, 3);
  expect(Math.exp(-1.386 + 0.0693 * 35)).toBeCloseTo(2.83, 2);
  const gain = (m: number): number => (logistic(-1.386 + 0.0693 * (m + 10)) - logistic(-1.386 + 0.0693 * m)) * 100;
  expect([0, 10, 15, 30, 40].map((m) => +gain(m).toFixed(1))).toEqual([13.3, 16.7, 17.2, 13.3, 8.9]);
  for (let m = 0; m <= 50; m++) expect(gain(m)).toBeLessThanOrEqual(gain(15) + 1e-9);
});

it('kurs podwaja się między sąsiednimi koszykami', () => {
  for (let i = 1; i < BIN_ROWS.length; i++) expect(BIN_ROWS[i].odds / BIN_ROWS[i - 1].odds).toBe(2);
});

// ───────────── przeliczenie inną drogą ─────────────

it('przeliczenie inną drogą: log-wiarygodność z surowego stanu (3 ziarna, 3 ustawienia suwaków)', () => {
  const settings: Array<Record<string, number>> = [{}, { przesuniecie: -1.4, wspolczynnik: 0.07 }, { przesuniecie: 1, wspolczynnik: -0.05 }];
  for (const seed of [DEFAULT, 2, 12345]) for (const params of settings) {
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    const k = idx('wiarygodnosc'), big = states[k + 1].big!, p = paramsLine(env);
    let yes = 0, no = 0;
    for (let i = 0; i < big.minutes.length; i++) {
      const pr = logistic(p.b0 + p.b1 * big.minutes[i]);
      if (big.returned[i] === 1) yes += Math.log(pr); else no += Math.log(1 - pr);
    }
    const f = formulasAt(k, states, env)[0];
    expect(Math.abs(f.result.value - (yes + no))).toBeLessThan(0.11);
    const [a, b] = f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { value: number }).value);
    expect(Math.abs(a - yes)).toBeLessThan(0.06);
    expect(Math.abs(b - no)).toBeLessThan(0.06);
    expect(f.result.value).toBeLessThanOrEqual(formulasAt(k, states, env)[1].result.value + 1e-9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(10);
  }
  for (const params of [{ przesuniecie: -3, wspolczynnik: -0.05 }, { przesuniecie: 1, wspolczynnik: 0.2 }, { przesuniecie: -3, wspolczynnik: 0.2 }, { przesuniecie: 1, wspolczynnik: -0.05 }]) {
    const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
    const k = idx('wiarygodnosc');
    for (const f of formulasAt(k, states, env)) { expect(Number.isFinite(f.result.value)).toBe(true); expectArithmetic(formulaText(f), JSON.stringify(params)); }
  }
});

it('wzory kroków 2–5 i 7 podstawiają pokazane liczby (teksty)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const txt = (id: string): string => formulasAt(idx(id), states, env).map(formulaText).join(' | ');
  expect(txt('prosta')).toContain('0,1833 + 0,01567 × 60 = 112%');
  expect(txt('kursy')).toContain('20 / 40 = 0,5');
  expect(txt('kursy')).toContain('48 / 12 = 4');
  expect(txt('log')).toContain('ln ( 0,5 ) = −0,693');
  expect(txt('log')).toContain('0,693 / 10 = 0,0693');
  expect(txt('log')).toContain('−0,693 − 0,0693 × 10 = −1,386');
  expect(txt('krzywa')).toContain('−1,386 + 0,0693 × 25 = 0,3465');
  expect(txt('krzywa')).toContain('1,414 / 2,414 = 58,6%');
  expect(txt('odpowiedz')).toContain('2,83 / 3,83 = 73,9%');
  expect(txt('odpowiedz')).toContain('0,50 / 1,50 = 33,3%');
  const what = richToPlain(resolveText(lesson.steps[idx('krzywa')].what, states[idx('krzywa') + 1], env));
  expect(what).toContain('16,7');
  expect(what).toContain('8,9');
  expect(what).toContain('e^0,693 = 2,00');
});

// ───────────── predykcje ─────────────

it('predykcja 1: „model sam się zatrzyma” nigdy nie jest „blisko” i „trafione”', () => {
  const p = lesson.steps[idx('prosta')].predict as PredictTask, { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('prosta') + 1];
  for (const g of [0, 50, 90, 95, 100]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
  expect(p.reveal(112, st, env).verdict).toBe('trafione');
  expect(p.reveal(118, st, env).verdict).toBe('blisko');
  expect(p.reveal(95, st, env).comment).toContain('Kusi myśl');
});

it('predykcja 2: pomyłka „dodaje się po 1–2” (5, 6) to „daleko”, 8 trafione', () => {
  const p = lesson.steps[idx('kursy')].predict as PredictTask, { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('kursy') + 1];
  for (const g of [5, 5.5, 6, 6.4, 5.2]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
  expect(p.reveal(8, st, env).verdict).toBe('trafione');
  expect(p.reveal(7.5, st, env).verdict).toBe('trafione');
  expect(p.reveal(9, st, env).verdict).toBe('blisko');
  expect(p.reveal(5, st, env).comment).toContain('Kusi myśl');
});

// ───────────── zadania ─────────────

it('zadanie 1: klucz, zaokrąglony wpis, pomyłki, nieliczne wpisy', () => {
  const z1 = task('9.8-z1') as NumericTask;
  expect(z1.answer).toBe(73.9);
  for (const ok of ['73,9', '73,9%', '74', '73', '73.9 %']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['2,83', '283', '1,04', '104', '2,4', '243', '50', '0,739']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(richToPlain(gradeTask(z1, '283').details.join(' '))).toContain('To kurs');
  expect(richToPlain(gradeTask(z1, '104').details.join(' '))).toContain('To logarytm kursu');
  expect(richToPlain(gradeTask(z1, '2,4').details.join(' '))).toContain('przesunięcie');
  expect(z1.mistakes!.every((m) => Math.abs(m.value - z1.answer) > z1.tolerance + (m.tolerance ?? z1.tolerance))).toBe(true);
  expect(z1.mistakes!.every((m) => !richToPlain(m.message).includes(z1.answerText))).toBe(true);
});

it('zadanie 2: najlepszy start to 15 minut, oceny i komentarze', () => {
  const z2 = task(Z2_ID) as PredictTask, env = makeEnv(DEFAULT, {});
  expect(z2.samples.correct).toBe(15);
  expect(z2.reveal(15, {}, env).verdict).toBe('trafione');
  expect(z2.reveal(18, {}, env).verdict).toBe('trafione');
  expect(z2.reveal(23, {}, env).verdict).toBe('blisko');
  expect(z2.reveal(0, {}, env).verdict).toBe('daleko');
  expect(z2.reveal(50, {}, env).verdict).toBe('daleko');
  expect(richToPlain(z2.reveal(0, {}, env).comment)).toContain('na początku „łatwo zyskać”');
  const truth = z2.reveal(15, {}, env).truthText;
  expect(truth).toContain('15 → 25 min: 41,4% → 58,6%');
  expect(truth).toContain('+17,2');
});

it('zadanie 3: jedna poprawna opcja, błędne mają „Kusi” i „Ale”', () => {
  const z3 = task('9.8-z3') as ChoiceTask;
  expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['kurs']);
  for (const o of z3.options.filter((x) => !x.correct)) { expect(o.why).toContain('Kusi'); expect(o.why).toContain('Ale'); }
  expect(richToPlain(z3.options.find((o) => o.id === 'czesciej')!.why)).toContain('razy 1,33');
  expect(richToPlain(z3.options.find((o) => o.id === 'punkty')!.why)).toContain('od 8,9 do 17,2');
});

it('zadanie 4: błędy to s2, s4, s5', () => {
  const z4 = task('9.8-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4', 's5']);
  expect(z4.segments.find((s) => s.id === 's2')!.text).toContain('6,9 punktu procentowego');
  expect(z4.segments.find((s) => s.id === 's4')!.text).toContain('99,9%');
  expect(richToPlain(z4.segments.find((s) => s.id === 's2')!.why as string)).toContain('1,7');
});

// ───────────── generatory: twierdzenia losowe ─────────────

it('przebieg domyślny: generator 400 graczy wygląda jak w specyfikacji', () => {
  const env = makeEnv(DEFAULT, {}), m = drawModelWorld(env, 400), e = drawEngagementWorld(env, 400), fm = fitCloud(m), fe = fitCloud(e);
  expect(share(m)).toBeGreaterThan(0.47); expect(share(m)).toBeLessThan(0.55);
  const above40 = m.minutes.filter((x) => x > 40).length / 400;
  expect(above40).toBeGreaterThan(0.06); expect(above40).toBeLessThan(0.12);
  expect(Math.abs(fm.or10 - 2)).toBeLessThan(0.15);
  expect(fm.lo10).toBeLessThan(2); expect(fm.hi10).toBeGreaterThan(2);
  expect(share(e)).toBeGreaterThan(0.46); expect(share(e)).toBeLessThan(0.54);
  expect(fe.or10).toBeGreaterThan(1.8); expect(fe.or10).toBeLessThan(2.1);
  expect(Math.min(...m.minutes)).toBeGreaterThanOrEqual(2); expect(Math.max(...m.minutes)).toBeLessThanOrEqual(60);
});

it('pułapka 2: wymuszenie +10 minut — zaangażowanie nie zmienia odsetka, świat modelu zmienia (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {});
    const e0 = drawEngagementWorld(env, 400), e1 = drawEngagementWorld(env, 400, SHIFT);
    expect(e1.returned).toEqual(e0.returned);
    expect(e1.minutes.every((x, i) => x === e0.minutes[i] + SHIFT)).toBe(true);
    expect(fitCloud(e0).or10).toBeGreaterThan(1.3);
    const m0 = drawModelWorld(env, 400), m1 = drawModelWorld(env, 400, undefined, SHIFT);
    expect(share(m1)).toBeGreaterThan(share(m0) + 0.05);
    expect(Math.max(...e1.minutes)).toBeLessThanOrEqual(70);
  }
});

it('rozsypanie kulek nie zmienia danych generatora', () => {
  const a = makeEnv(DEFAULT, {}), c = drawModelWorld(a, 400);
  const again = drawModelWorld(makeEnv(DEFAULT, {}), 400);
  expect(again.minutes).toEqual(c.minutes);
  expect(again.returned).toEqual(c.returned);
  expect(c.jx.every((v) => v === 0)).toBe(true);
});

it('pułapka 1: ryzyko względne maleje z miejscem na krzywej i nie dochodzi do 2, iloraz szans stały', () => {
  const trap = lesson.traps[0], demo = trap.demo as Demo<{ from: number }>;
  let prev = Infinity;
  for (let from = 0; from <= 50; from += 5) {
    const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), od: from }), s = demo.init(env), rr = demo.readouts!(s, env);
    const rel = Number(rr[2].value), or = Number(rr[3].value);
    expect(rel).toBeLessThan(prev); expect(rel).toBeLessThan(2); expect(rel).toBeGreaterThan(1);
    expect(or).toBeCloseTo(2, 2);
    prev = rel;
  }
  expect(richToPlain(trap.body)).toContain('razy 1,67');
  expect(richToPlain(trap.body)).toContain('razy 1,33');
  expect(richToPlain(trap.body)).toContain('razy 1,2,');
});

// ───────────── obrazy ─────────────

function expectNoLabelProblems(demo: Demo<any>, params: Record<string, unknown>, area: { W: number; H: number }, where: string, answers?: Record<string, unknown>): void {
  const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...params } as never, answers);
  expect(labelProblems(demo.view(demo.init(env), env), area.W, area.H, where)).toEqual([]);
}

it('podpisy w kadrze: kroki (3 ziarna i suwaki na skrajach), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ przesuniecie: -3, wspolczynnik: -0.05 }, { przesuniecie: 1, wspolczynnik: 0.2 }, { przesuniecie: -1.4, wspolczynnik: 0.07 }]) {
    const { views } = runSteps(lesson, DEFAULT, params, ANSWERS);
    expect(labelProblems(views[idx('wiarygodnosc') + 1], AREA.kroki.W, AREA.kroki.H, JSON.stringify(params))).toEqual([]);
  }
  for (const zestaw of ['generator', 'koszyki']) for (const logarytm of [false, true]) for (const prosta of [false, true]) for (const wymus of [false, true]) for (const n of [50, 400, 2000]) {
    expectNoLabelProblems(lesson.sandbox, { zestaw, logarytm, prosta, wymus, n }, AREA.piaskownica, `${zestaw}/${logarytm}/${prosta}/${wymus}/${n}`);
  }
  for (const czas of [0, 35, 60]) expectNoLabelProblems(lesson.sandbox, { czas, logarytm: true }, AREA.piaskownica, `czas ${czas}`);
  for (const od of [0, 1, 10, 25, 40, 49, 50]) expectNoLabelProblems(lesson.traps[0].demo!, { od }, AREA.pulapki, `pułapka 1, od ${od}`);
  for (const zaangazowanie of [false, true]) for (const wymus of [false, true]) expectNoLabelProblems(lesson.traps[1].demo!, { zaangazowanie, wymus }, AREA.pulapki, `pułapka 2, ${zaangazowanie}/${wymus}`);
  const z1 = task('9.8-z1') as NumericTask, z2 = task(Z2_ID) as PredictTask;
  expectNoLabelProblems(z1.demo!, {}, AREA.zadania, 'zadanie 1');
  expectNoLabelProblems(z2.demo!, {}, AREA.zadania, 'zadanie 2');
  for (const a of [0, 1, 15, 49, 50]) expectNoLabelProblems(z2.demo!, {}, AREA.zadania, `zadanie 2, odpowiedź ${a}`, { [Z2_ID]: a });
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
  expect(lesson.steps.filter((s) => s.animate).map((s) => s.id)).toEqual(['dane', 'prosta', 'log', 'krzywa']);
});

it('czas: krok 6 i widok na skrajach suwaków < 300 ms', () => {
  const t0 = performance.now();
  const { states, env } = runSteps(lesson, 12345, { przesuniecie: -3, wspolczynnik: 0.2 }, ANSWERS);
  lesson.view(states[idx('wiarygodnosc') + 1], env);
  expect(performance.now() - t0).toBeLessThan(300);
});

// ───────────── teksty ─────────────

describe('teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    for (const o of (task('9.8-z3') as ChoiceTask).options) texts.push(o.why);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('nowe terminy nie padają przed wprowadzeniem (pytanie, kroki 1–3, predykcje)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const early = [resolveText(lesson.question, states[0], env)];
    for (const id of ['dane', 'prosta', 'kursy']) { const k = idx(id); early.push(resolveText(lesson.steps[k].what, states[k + 1], env), resolveText(lesson.steps[k].why, states[k + 1], env)); }
    for (const s of lesson.steps.slice(0, 3)) if (s.predict) early.push(s.predict.prompt, ...s.predict.hints);
    for (const t of early) for (const w of ['logarytm kursu', 'krzywa logistyczna', 'regresja logistyczna', 'iloraz szans']) expect(richToPlain(t).toLowerCase(), w).not.toContain(w);
  });

  it('krok 6 podaje wartości z 240 graczy i wiarygodność jest największa dla najlepszej krzywej', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('wiarygodnosc'), what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(what).toContain('−148,0');
    expect(what).toContain('−163,6');
    expect(what).toContain('57,5%');
    const [cur, best] = formulasAt(k, states, env);
    expect(cur.result.value).toBeLessThan(best.result.value);
  });
});

it('poprawki recenzji: nawias w „kurs / (1 + kurs)”, prosta liczona z pokazanych liczb, ten sam iloraz szans w pułapce i piaskownicy', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  for (const k of [idx('krzywa'), idx('odpowiedz')]) for (const f of formulasAt(k, states, env)) {
    const j = f.expr.indexOf('/');
    if (j > 0 && typeof f.expr[j - 1] !== 'string' && (f.expr[j - 1] as { label: string }).label === 'kurs') expect((f.expr[j + 1] as { label: string }).label).toBe('(1 + kurs)');
  }
  const lin = richToPlain(resolveText(lesson.steps[idx('prosta')].what, states[idx('prosta') + 1], env));
  expect(lin).toContain('0,1833 + 0,01567 × 60 = 1,1235, czyli 112%');
  const krz = richToPlain(resolveText(lesson.steps[idx('krzywa')].what, states[idx('krzywa') + 1], env));
  expect(krz).toContain('e^(0,0693 × 10) = e^0,693 = 2,00');
  expect(krz).toContain('dzieli dwa kursy');
  for (const t of formulasAt(idx('wiarygodnosc'), states, env).flatMap((f) => f.expr)) if (typeof t !== 'string') expect(t.label).not.toMatch(/wróconych/);
  const z3 = task('9.8-z3') as ChoiceTask;
  expect(richToPlain(z3.options.find((o) => o.id === 'punkty')!.why)).toContain('a z 50 na 60 minut już tylko 5,2');
  for (const seed of [DEFAULT, 2, 12345]) {
    const tr = lesson.traps[1].demo!, te = makeEnv(seed, { zaangazowanie: true, wymus: false }), tOr = tr.readouts!(tr.init(te), te)[0].text;
    const sb = lesson.sandbox, sp = Object.fromEntries(sb.params.map((p) => [p.id, p.default])), se = makeEnv(seed, { ...sp, zaangazowanie: true }), sr = sb.readouts!(sb.init(se), se);
    expect(sr.find((r) => r.label.startsWith('iloraz szans na 10 minut z danych'))!.text.startsWith(`${tOr} `), `ziarno ${seed}`).toBe(true);
  }
});

it('nazwa „iloraz szans”: kurs to umowa kompendium, nie polska norma', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('krzywa'), what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(what).toContain('W podręcznikach odds nazywa się szansą (stąd „iloraz szans”)');
  expect(what).toContain('w kompendium odds nazywamy kursem');
  expect(what).not.toContain('odds to po polsku kurs');
});
