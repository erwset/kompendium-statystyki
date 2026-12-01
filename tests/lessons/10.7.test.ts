import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { binarySegmentation } from '../../src/stats/timeseries';
import lesson, { PREDICT_PENALTY, PREDICT_RANGE, type State } from '../../src/lessons/10.7/lesson';
import {
  DAYS, FIRST, PENALTY_DEFAULT, PENALTY_VALUES, SANDBOX_DEFAULT, SCAN_FIRST, SEG_DEFAULT, STREAM_SANDBOX, STREAM_TASK1, STREAM_TRAP, T1, TREND_CFG,
  defaultPenalty, makeSeries, segment, taskOneSeries, trendStudy, widthStudy,
} from '../../src/lessons/10.7/model';
import { AC_BAND, AC_RAW, AC_RESID } from '../../src/lessons/10.7/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RANGE]: [20, 27], [PREDICT_PENALTY]: 'zero' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const r2 = (x: number): number => Math.round(x * 100) / 100;

/** Niezależnie: suma kwadratów odchyleń od własnej średniej, pętlą. */
function ssLoop(xs: readonly number[]): number {
  let s = 0; for (const v of xs) s += v;
  const m = s / xs.length;
  let q = 0; for (const v of xs) q += (v - m) ** 2;
  return q;
}
const costLoop = (xs: readonly number[], tau: number): number => ssLoop(xs.slice(0, tau)) + ssLoop(xs.slice(tau));

describe('liczby ze specyfikacji (dane stałe)', () => {
  it('skan kosztu dni 0–40', () => {
    expect(FIRST.reduce((a, b) => a + b, 0)).toBeCloseTo(802.1, 9);
    expect(r2(ssLoop(FIRST))).toBe(16.92);
    expect(SCAN_FIRST.changeIndex).toBe(22);
    expect(r2(SCAN_FIRST.bestCost)).toBe(10.63);
    const want: Record<number, number> = { 10: 15.42, 15: 12.54, 20: 11.38, 22: 10.63, 23: 10.67, 24: 11.59, 26: 11.08, 28: 13.72, 30: 14.4, 35: 16.73 };
    for (const [t, c] of Object.entries(want)) expect(r2(costLoop(FIRST, Number(t))), t).toBe(c);
    expect(SCAN_FIRST.dateRange).toEqual([20, 27]);
    expect(Math.round(SCAN_FIRST.probability[22] * 100)).toBe(29);
    expect(Math.round(SCAN_FIRST.probability[23] * 100)).toBe(27);
    expect(Math.round(SCAN_FIRST.probability[26] * 100)).toBe(13);
  });
  it('podział binarny 60 dni: kara, zmiany, zyski, średnie; zgodność z binarySegmentation', () => {
    expect(r2(PENALTY_DEFAULT)).toBe(2.16);
    expect(SEG_DEFAULT.changes).toEqual([22, 41]);
    expect(r2(SEG_DEFAULT.root.gain)).toBe(4.11);
    expect(r2(SEG_DEFAULT.root.children[0].gain)).toBe(6.29);
    expect(r2(SEG_DEFAULT.root.children[1].gain)).toBe(0.85);
    expect(SEG_DEFAULT.root.children[1].tau).toBe(55);
    expect(SEG_DEFAULT.means.map(r2)).toEqual([19.93, 19.14, 20.13]);
    const counts: Record<number, number> = { 0.2: 10, 0.4: 5, 0.6: 3, 0.85: 2, 4: 2, 6: 0 };
    for (const [p, n] of Object.entries(counts)) expect(segment(DAYS, Number(p)).changes.length, p).toBe(n);
    for (const p of [...PENALTY_VALUES, PENALTY_DEFAULT]) expect(segment(DAYS, p).changes, String(p)).toEqual(binarySegmentation(DAYS, { penalty: p, minSize: 3 }).changes);
    expect(binarySegmentation(DAYS, { minSize: 3 }).penalty).toBeCloseTo(PENALTY_DEFAULT, 12);
  });
  it('symulacje: szerokość przedziału maleje z wielkością zmiany; trend daje schodki', () => {
    const w = widthStudy();
    for (let i = 1; i < w.length; i++) expect(w[i].width).toBeLessThan(w[i - 1].width);
    expect(w[0].width).toBeGreaterThanOrEqual(20);
    expect(w[w.length - 1].width).toBeLessThanOrEqual(2);
    for (const r of w) expect(r.cover).toBeGreaterThan(0.93);
    const t = trendStudy();
    expect(t.trend1).toBeGreaterThan(0.95);
    expect(t.trend2).toBeGreaterThan(0.25);
    expect(t.flat1).toBeLessThan(0.08);
  });
});

it('przeliczenie inną drogą (3 ziarna, kilka położeń suwaka)', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const podzial of [2, 22, 39]) {
    const { states, env } = runSteps(lesson, seed, { podzial }, ANSWERS);
    const f = formulasAt(idx('dolina'), states, env)[0];
    expect(f.result.value).toBeCloseTo(r2(ssLoop(FIRST.slice(0, podzial))) + r2(ssLoop(FIRST.slice(podzial))), 9);
    expect(Math.abs(f.result.value - costLoop(FIRST, podzial))).toBeLessThan(0.011);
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
    expect(found).toBeGreaterThan(5);
  }
  for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation, ...((t as NumericTask).solution ?? [])]) expectArithmetic(richToPlain(h), t.id);
});

it('teksty kroków: liczby z danych', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(text('koszt')).toContain('16,92');
  expect(text('dolina')).toContain('4,16 + 6,47 = 10,63');
  expect(text('dolina')).toContain('19,14 − 19,93 = −0,79 ms');
  expect(text('szanse')).toContain('dni 20–27');
  expect(text('binarny')).toContain('przedziałem dni 35–58');
  expect(text('kara')).toContain('0,2 → 10 zmian');
  expect(text('kara')).toContain('6 → 0 zmian');
  expect(text('odpowiedz')).toContain('20,13 − 19,14 = +0,99 ms');
  const f = formulasAt(idx('szanse'), states, env).map(formulaText);
  expect(f[0]).toBe('10,63 / 39 = 0,273');
  expect(f[1]).toContain('= 0,93');
  expect(formulasAt(idx('kara'), states, env).map(formulaText)[2]).toBe('3 × 0,176 × 4,09 = 2,16');
});

describe('poprawki po recenzji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const plain = (id: string, field: 'what' | 'why' = 'what'): string => richToPlain(resolveText(lesson.steps[idx(id)][field], states[idx(id) + 1], env));
  it('krok 8: powrót poziomu to szum, nie nadwyżka (rozrzut różnicy średnich liczony pętlą)', () => {
    const t = plain('odpowiedz');
    expect(t).not.toContain('nadwyżką');
    expect(t).toContain('Wniosek: poprawka została cofnięta. Poziom po dniu 41 (20,13 ms) różni się od poziomu sprzed dnia 22 (19,93 ms) tylko o 0,20 ms. Typowy rozrzut różnicy średnich takich odcinków to ok. 0,16 ms, więc to szum, a nie nadwyżka.');
    const se = Math.sqrt(0.273 * (1 / 22 + 1 / 19));
    expect(se).toBeCloseTo(0.1637, 3);
    expect(formulaText(formulasAt(idx('odpowiedz'), states, env)[2])).toBe('√( 0,273 × (1 / 22 + 1 / 19 )) = 0,16');
  });
  it('krok 6: zysk z 3 miejscami zgodny z 4,11 w tekście', () => {
    expect(formulaText(formulasAt(idx('binarny'), states, env)[0])).toBe('24,786 − 20,672 = 4,114');
    expect(plain('binarny')).toContain('zysk 4,11');
  });
  it('krok 7: uwaga o dwóch wariancjach szumu; krok 5: pewność daty z badania szerokości', () => {
    const note = formulasAt(idx('kara'), states, env)[1].note!;
    expect(note).toContain('To mniej niż 0,273 z kroku 4');
    expect(note).toContain('tu MAD wyszedł 0,40');
    expect(note).toContain('3 × 0,25 × 4,09 = 3,07');
    const why = plain('pewnosc', 'why');
    expect(why).not.toContain('nie da się przypisać do konkretnego dnia');
    expect(why).toContain('Do jednego dnia da się ją przypisać dopiero przy zmianie o 1,6 ms (3,2 odchylenia szumu).');
    expect(lesson.traps[0].body).toContain('akcja poniżej losuje od nowa');
  });
});

it('predykcje: nazwane pomyłki „daleko” (ziarna 1–20), trafienie przy przedziale algorytmu', () => {
  const p1 = lesson.steps[idx('pytanie')].predict as PredictTask, p7 = lesson.steps[idx('kara')].predict as PredictTask;
  const z1 = task('10.7-z1') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('pewnosc') + 1];
    expect(p1.reveal([26, 27], st, env).verdict).toBe('daleko');
    expect(p1.reveal([20, 27], st, env).verdict).toBe('trafione');
    expect(p1.reveal([0, 40], st, env).verdict).toBe('blisko');
    expect(p7.reveal('jedna', states[idx('kara') + 1], env).verdict).toBe('daleko');
    const denv = makeEnv(seed, {});
    const ds = z1.demo!.init(denv), xs = ds.xs as number[];
    const low = xs.indexOf(Math.min(...xs));
    if (low !== T1.at) expect(z1.reveal([low, low], ds, denv).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi i manipulacja na całej siatce', () => {
  const z2 = task('10.7-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(4 / 3, 12);
  expect(gradeTask(z2, '1,33').correct).toBe(true);
  expect(gradeTask(z2, '1,3333').correct).toBe(true);
  for (const w of ['7,33', '0,67', '6']) expect(gradeTask(z2, w).correct, w).toBe(false);
  const z3 = task('10.7-z3') as ManipulationTask;
  const ok = PENALTY_VALUES.filter((p) => { const env = makeEnv(DEFAULT, { kara: p }); return z3.check(z3.demo.init(env), env).ok; });
  expect(ok).toEqual([0.85, 1, 2, 4]);
  const z4 = task('10.7-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
});

it('przebieg domyślny (ziarno 6): zadanie 1 ma przedział 4–10 dni z prawdziwym dniem; piaskownica znajduje dwie zmiany; pułapka tnie trend', () => {
  const env = makeEnv(DEFAULT, {});
  const z1 = task('10.7-z1') as PredictTask;
  const xs = taskOneSeries(env.rng(STREAM_TASK1));
  const st = z1.demo!.init(env);
  expect(st.xs).toEqual(xs);
  const truth = z1.reveal([T1.at, T1.at], st, env).truthText;
  const m = /dni (\d+)–(\d+)/.exec(truth)!;
  const w = Number(m[2]) - Number(m[1]) + 1;
  expect(w).toBeGreaterThanOrEqual(4);
  expect(w).toBeLessThanOrEqual(10);
  expect(Number(m[1]) <= T1.at && T1.at <= Number(m[2])).toBe(true);
  const sb = makeSeries(SANDBOX_DEFAULT, env.rng(STREAM_SANDBOX)).xs;
  expect(segment(sb, defaultPenalty(sb)).changes.length).toBe(2);
  const tr = makeSeries(TREND_CFG, env.rng(STREAM_TRAP)).xs;
  expect(segment(tr, defaultPenalty(tr)).changes.length).toBeGreaterThanOrEqual(2);
});

it('podpisy w kadrze: kroki, suwaki kroków, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (v: SceneSpec, a: { W: number; H: number }, where: string): void => expect(labelProblems(v, a.W, a.H, where)).toEqual([]);
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki, `${seed}/${i}`));
  for (const params of [{ podzial: 2, wielkosc: 0.2, kara: 0.1 }, { podzial: 39, wielkosc: 2, kara: 10 }]) runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki, `${JSON.stringify(params)}/${i}`));
  for (const params of <Params[]>[{}, { n: 30, zmiany: 3, szum: 1.5 }, { n: 200, zmiany: 0, trend: true, nachylenie: 0.05 }, { n: 200, karaAuto: false, kara: 0.1, odcinek: 2, pamiec: 0.9 }]) {
    const env = makeEnv(DEFAULT, params);
    check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica ${JSON.stringify(params)}`);
  }
  for (const trap of lesson.traps) for (const params of <Params[]>(trap.id === 'kara-pod-wynik' ? [{ kara: 0.1 }, { kara: 2.16 }, { kara: 10 }] : [{ trend: true }, { trend: false }])) {
    const env = makeEnv(DEFAULT, params);
    check(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki, `${trap.id} ${JSON.stringify(params)}`);
  }
  const z1 = task('10.7-z1') as PredictTask;
  for (const answers of [{}, { '10.7-z1': [28, 35] }]) { const env = makeEnv(DEFAULT, {}, answers); check(z1.demo!.view(z1.demo!.init(env), env), AREA.zadania, `z1 ${JSON.stringify(answers)}`); }
  const z3 = task('10.7-z3') as ManipulationTask;
  for (const kara of PENALTY_VALUES) { const env = makeEnv(DEFAULT, { kara }); check(z3.demo.view(z3.demo.init(env), env), AREA.zadania, `z3 ${kara}`); }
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
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('zdanie s4: surowe dni mają autokorelację od skoków, reszty od średnich odcinków nie (liczone niezależnie)', () => {
  const ac1 = (v: readonly number[]): number => {
    const m = v.reduce((a, b) => a + b, 0) / v.length; let num = 0, den = 0;
    for (let t = 0; t < v.length; t++) { den += (v[t] - m) ** 2; if (t > 0) num += (v[t] - m) * (v[t - 1] - m); }
    return num / den;
  };
  const days = DAYS, cuts = [0, 22, 41, days.length], res: number[] = [];
  for (let i = 0; i < 3; i++) { const seg = days.slice(cuts[i], cuts[i + 1]); const m = seg.reduce((a, b) => a + b, 0) / seg.length; for (const v of seg) res.push(v - m); }
  expect(AC_RAW).toBeCloseTo(ac1(days), 9);
  expect(AC_RESID).toBeCloseTo(ac1(res), 9);
  expect(AC_RAW).toBeGreaterThan(AC_BAND);
  expect(Math.abs(AC_RESID)).toBeLessThan(AC_BAND);
  const s4 = (lesson.tasks.find((t) => t.id === '10.7-z4') as FindErrorTask).segments.find((g) => g.id === 's4')!;
  expect(s4.text).toContain('autokorelacja reszt');
  expect(s4.why).toContain('sam skok poziomu daje dodatnią autokorelację');
  expect(lesson.sheet.python.map((c) => c.note ?? '').join(' ')).toContain('min_size=3, jump=1).fit(y).predict(pen=2.16)');
});
