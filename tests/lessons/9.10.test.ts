import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_P95, type State } from '../../src/lessons/9.10/lesson';
import {
  BINS, BUDGET, N, SLOPE_RANGE_OFFLINE, STREAM_DATA, TAIL_N, TRUTH_OBJECTS, TRUTH_P95, X_ASK, aboveInBins, bandLine, binStats, drawSessions, fitAll, fitQuantile, flatBottom, lineAt, tailFit,
} from '../../src/lessons/9.10/model';
import { sandbox } from '../../src/lessons/9.10/sandbox';
import { traps } from '../../src/lessons/9.10/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_P95]: 26 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const data = (seed: number) => drawSessions(makeEnv(seed, {}).rng(STREAM_DATA), N);

/** Niezależne liczenie pętlą (bez funkcji z model.ts). */
function ols(x: readonly number[], y: readonly number[]): { a: number; b: number } {
  let mx = 0, my = 0;
  for (let i = 0; i < x.length; i++) { mx += x[i]; my += y[i]; }
  mx /= x.length; my /= x.length;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  return { a: my - (sxy / sxx) * mx, b: sxy / sxx };
}
function lossLoop(x: readonly number[], y: readonly number[], a: number, b: number, tau: number): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) { const e = y[i] - a - b * x[i]; s += e > 0 ? tau * e : (tau - 1) * e; }
  return s;
}
const pct = (xs: number[], p: number): number => { const s = [...xs].sort((u, v) => u - v), pos = (s.length - 1) * p; const l = Math.floor(pos); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (pos - l); };
const round = (v: number, d: number): number => Math.round(v * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;

it('przeliczenie inną drogą: prosta średniej, p95 koszyka, strata (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), d = states[1].data, o = ols(d.x, d.y);
    expect(formulasAt(0, states, env)[0].result.value).toBeCloseTo(round(round(o.a, 1) + round(o.b, 2) * 9, 1), 9);
    const inBin = d.y.filter((_, i) => d.x[i] >= 8);
    const f2 = formulasAt(idx('koszyki'), states, env);
    expect(f2[0].result.value).toBeCloseTo(1 + (inBin.length - 1) * 0.95, 9);
    expect(f2[1].result.value).toBeCloseTo(round(round(pct(inBin, 0.95), 1) - round(inBin.reduce((p, q) => p + q, 0) / inBin.length, 1), 1), 9);
    // strata poziomej linii z suwaka: wzór ze stratą z pętli (różnica co najwyżej od zaokrągleń sum)
    const e3 = lessonWith(seed, { poziom: 21.3 });
    const f3 = formulasAt(idx('strata'), e3.states, e3.env)[0];
    expect(Math.abs(f3.result.value - lossLoop(d.x, d.y, 21.3, 0, 0.95))).toBeLessThan(0.11);
    // dno prostej p95: strata nie większa niż strata z siatki prostych wokół (to minimum), a nad linią nie więcej niż 5% i niewiele mniej
    const fit = fitQuantile(d, 0.95), best = lossLoop(d.x, d.y, fit.a, fit.b, 0.95);
    for (const da of [-0.5, 0, 0.5]) for (const db of [-0.1, 0, 0.1]) expect(lossLoop(d.x, d.y, fit.a + da, fit.b + db, 0.95)).toBeGreaterThanOrEqual(best - 1e-6);
    expect(fit.above).toBeLessThanOrEqual(TAIL_N);
    expect(fit.above).toBeGreaterThanOrEqual(TAIL_N - 3);
  }
});
function lessonWith(seed: number, params: Record<string, number | boolean>) { return runSteps(lesson, seed, params, ANSWERS); }

it('pokazane składniki dają pokazany wynik (ziarna 1–20, suwaki w kilku położeniach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sets: Array<Record<string, number | boolean>> = [{}, { poziom: 10 }, { poziom: 40 }, { poziom: 23.6, przesuniecie: 0, nachylenie: 3 }, { dno: true }, { przesuniecie: 20, nachylenie: 0 }];
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of seed <= 6 ? sets : [{}]) {
      const { states, env } = lessonWith(seed, params);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed} ${JSON.stringify(params)}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed} ${JSON.stringify(params)}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(10);
    }
  }
});

it('typowa pomyłka „średnia plus parę ms” nigdy nie jest „blisko” (ziarna 1–20); rachunek i prawda są trafione', () => {
  const p = lesson.steps[idx('koszyki')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = lessonWith(seed, {}), st = states[idx('koszyki') + 1], b = binStats(st.data)[3], m = round(b.mean, 1);
    for (const g of [m + 2, m + 2.5, m + 3]) {
      if (Math.abs(g - b.p95) > 1 && Math.abs(g - 26.4) > 1) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, odpowiedź ${g}`).toBe('daleko');
    }
    expect(p.reveal(Math.round(b.p95 * 2) / 2, st, env).verdict).toBe('trafione');
    expect(p.reveal(26.5, st, env).verdict).toBe('trafione'); // zgodne z rachunkiem, nawet gdy los wypadł inaczej
    expect(p.reveal(m, st, env).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const det = (tk: NumericTask, v: string): string => gradeTask(tk, v).details.map((x) => richToPlain(String(x))).join(' ');
  const z1 = task('9.10-z1') as NumericTask, z2 = task('9.10-z2') as NumericTask;
  expect(z1.answer).toBeCloseTo(833.333, 2);
  for (const ok of ['833', '833 obiektów', '830', '840']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['8,33', '1389', '1500', '800']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(det(z1, '8,33')).toContain('setkach');
  expect(det(z1, '1389')).toContain('przesunięcia');
  expect(det(z1, '1500')).toContain('średniej');
  expect(z2.answer).toBeCloseTo(-10, 9);
  expect(-0.95 * 30 + 0.05 * 370).toBeCloseTo(-10, 9);
  for (const ok of ['−10', '-10', '-10,05']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
  for (const bad of ['10', '−28,5', '340', '-340']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
  expect(det(z2, '10')).toContain('odwrócone');
  expect(det(z2, '340')).toContain('wagą 1');
  const z4 = task('9.10-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3', 's5']);
  // liczby w tekście raportu zgadzają się z prawdą generatora
  expect(TRUTH_P95.a + TRUTH_P95.b * X_ASK).toBeGreaterThan(BUDGET);
  expect(Math.round(TRUTH_OBJECTS * 100)).toBe(823);
});

it('predykcja zadania 3: trafione dla mediany, daleko dla nachylenia p95, scena nie zdradza wyniku', () => {
  const z3 = task('9.10-z3') as PredictTask, demo = z3.demo!;
  for (const seed of [DEFAULT, 2, 3, 4, 5, 6, 7, 8, 12345]) {
    const env = makeEnv(seed, {}), st = demo.init(env), f = st.f;
    expect(z3.reveal(Math.round(f.med.b * 20) / 20, st, env).verdict).toBe('trafione');
    expect(z3.reveal(1.8, st, env).verdict).toBe('daleko');
    expect(Math.abs(f.med.b - f.mean.b)).toBeLessThan(0.25);
  }
  const env = makeEnv(DEFAULT, {}), env2 = makeEnv(DEFAULT, {}, { '9.10-z3': 1 }), st = demo.init(env);
  const ids = (sp: SceneSpec): string[] => sp.actors.flatMap((a) => (a.kind === 'lines' ? a.series.map((s) => String(s.key)) : []));
  expect(ids(demo.view(st, env))).not.toContain('mediana');
  expect(ids(demo.view(st, env2))).toContain('mediana');
});

it('twierdzenia o losowaniach (ziarna 1–40): p95 stromsze od mediany, nad linią niewiele, koszyki rosnące, ogon', () => {
  let steep = 0, wide = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = data(seed), f = fitAll(s), bs = binStats(s);
    if (f.p95.b > f.med.b + 0.4 && f.med.b > f.p5.b + 0.3) steep++;
    expect(Math.abs(f.med.b - f.mean.b)).toBeLessThan(0.3);
    expect(bs[3].p95 - bs[3].mean).toBeGreaterThan(bs[0].p95 - bs[0].mean);
    expect(bs[3].p95).toBeGreaterThan(bs[3].mean + 3);
    expect(f.p95.above).toBeLessThanOrEqual(TAIL_N);
    if (tailFit(s).b < f.p95.b - 0.5) wide++;
    expect(tailFit(s).idx.filter((i) => s.x[i] >= 8).length).toBeGreaterThanOrEqual(10);
  }
  expect(steep).toBeGreaterThanOrEqual(36);
  expect(wide).toBeGreaterThanOrEqual(36);
});

it('zakres nachylenia p95 i prostej przez ogon zgadza się z liczbami z Pythona (150 losowań)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const slopes: number[] = [], tails: number[] = [], bounds: number[] = [];
  for (let seed = 1000; seed < 1150; seed++) { const s = data(seed), q = fitQuantile(s, 0.95); slopes.push(q.b); tails.push(tailFit(s).b); bounds.push(((BUDGET - q.a) / q.b) * 100); }
  expect(Math.abs(pct(bounds, 0.05) - SLOPE_RANGE_OFFLINE.objLo)).toBeLessThan(25);
  expect(Math.abs(pct(bounds, 0.95) - SLOPE_RANGE_OFFLINE.objHi)).toBeLessThan(25);
  expect(Math.abs(pct(slopes, 0.05) - SLOPE_RANGE_OFFLINE.lo)).toBeLessThan(0.1);
  expect(Math.abs(pct(slopes, 0.95) - SLOPE_RANGE_OFFLINE.hi)).toBeLessThan(0.1);
  expect(Math.abs(pct(tails, 0.05) - SLOPE_RANGE_OFFLINE.tailLo)).toBeLessThan(0.2);
  expect(Math.abs(pct(tails, 0.95) - SLOPE_RANGE_OFFLINE.tailHi)).toBeLessThan(0.2);
});

it('przebieg domyślny: kryteria ziarna', () => {
  const s = data(DEFAULT), f = fitAll(s), bs = binStats(s), band = bandLine(f.mean), ab = aboveInBins(s, band.a, band.b), fl = flatBottom(s.y, 0.95);
  expect(f.mean.b).toBeGreaterThan(0.95); expect(f.mean.b).toBeLessThan(1.05);
  expect(f.p95.b).toBeGreaterThan(1.7); expect(f.p95.b).toBeLessThan(1.95);
  expect(f.med.b).toBeGreaterThan(0.95); expect(f.med.b).toBeLessThan(1.05);
  expect(f.p5.b).toBeGreaterThan(0.1); expect(f.p5.b).toBeLessThan(0.3);
  expect(bs[3].p95).toBeGreaterThan(25.8); expect(bs[3].p95).toBeLessThan(27);
  expect(tailFit(s).b).toBeGreaterThan(0.3); expect(tailFit(s).b).toBeLessThan(0.8);
  expect(lineAt(band, 9)).toBeGreaterThan(24); expect(lineAt(band, 9)).toBeLessThan(25);
  expect(ab[3] / bs[3].n).toBeGreaterThan(0.1);
  expect(fl.hi - fl.lo).toBeGreaterThan(0.2);
  // poziom z suwaka trafia w płaskie dno (krok 0,1)
  const hit = Array.from({ length: 301 }, (_, i) => 10 + i / 10).filter((v) => v > fl.lo && v < fl.hi);
  expect(hit.length).toBeGreaterThan(0);
  const what = (params: Record<string, number | boolean>): string => { const r = lessonWith(DEFAULT, params); return richToPlain(resolveText(lesson.steps[idx('strata')].what, r.states[idx('strata') + 1], r.env)); };
  expect(what({ poziom: hit[0] })).toContain('to dno');
  expect(what({ poziom: 20 })).toContain('opłaca się linię podnosić');
  expect(what({ poziom: 40 })).toContain('opłaca się linię obniżać');
});

it('podpisy w kadrze: kroki (3 ziarna, skrajne suwaki), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{}, { poziom: 40, przesuniecie: 20, nachylenie: 3 }, { poziom: 10, przesuniecie: 0, nachylenie: 0 }, { dno: true }] as Array<Record<string, number | boolean>>) {
      lessonWith(seed, params).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${JSON.stringify(params)}/${i}`)).toEqual([]));
    }
  }
  const all = { pas: true, ogon: true, srednia: true, prawda: true };
  for (const seed of [DEFAULT, 2]) {
    for (const extra of [{ n: 50 }, { n: 2000 }, { tau: 0.05 }, { tau: 0.5 }, { lejek: 0 }, { lejek: 1 }, { rosnacy: false }, { bot: true }, { budzet: 15 }, { budzet: 35 }, {}] as Array<Record<string, number | boolean>>) {
      const env = makeEnv(seed, { ...Object.fromEntries(sandbox.params.map((p) => [p.id, p.default])), ...all, ...extra });
      expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(extra)}`)).toEqual([]);
    }
  }
  for (const trap of traps) {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const bits of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const ids = trap.demo!.params.map((p: { id: string }) => p.id), params = Object.fromEntries(ids.map((id: string, k: number) => [id, ((bits >> k) & 1) === 1]));
        const env = makeEnv(seed, params);
        expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${seed}/${bits}`)).toEqual([]);
      }
    }
  }
  const z3 = (task('9.10-z3') as PredictTask).demo!;
  for (const answers of [{}, { '9.10-z3': 1 }]) {
    const env = makeEnv(DEFAULT, {}, answers);
    expect(labelProblems(z3.view(z3.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
  }
});

it('piaskownica: domyślne ustawienia dają dane z kroków; bot ciągnie średnią mocniej niż medianę; akcja daje szerszy rozrzut p95 niż mediany', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const params = Object.fromEntries(sandbox.params.map((p) => [p.id, p.default]));
  const env = makeEnv(DEFAULT, params), st = sandbox.init(env), d = data(DEFAULT);
  expect(st.s.y).toEqual(d.y);
  expect(st.q.b).toBeCloseTo(fitQuantile(d, 0.95).b, 9);
  let more = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const e = makeEnv(seed, { ...params, bot: true }), s = sandbox.init(e), dm = s.mean.b - s.base!.mean.b, dq = s.med!.b - s.base!.med.b;
    expect(s.s.x.length).toBe(31);
    if (dm > Math.abs(dq)) more++;
  }
  expect(more).toBeGreaterThanOrEqual(9);
  const a = sandbox.actions![0], gen = a.run(st, env);
  let r = gen.next();
  while (!r.done) r = gen.next();
  const h = r.value.hist!, sdOf = (xs: number[]): number => Math.sqrt(xs.reduce((p, q) => p + (q - xs.reduce((u, v) => u + v, 0) / xs.length) ** 2, 0) / (xs.length - 1));
  expect(h.first.length).toBe(200);
  expect(sdOf(h.first)).toBeGreaterThan(1.3 * sdOf(h.second));
  const ro = sandbox.readouts!(r.value, env).map((x) => `${x.label} ${x.text}`).join(' | ');
  expect(ro).toContain('środkowe 90% zbiorów');
});

it('piaskownica: bot przy ziarnie domyślnym przesuwa medianę typowo (prawie wcale), a średnią mocno', () => {
  const params = Object.fromEntries(sandbox.params.map((p) => [p.id, p.default]));
  const e = makeEnv(DEFAULT, { ...params, bot: true }), s = sandbox.init(e);
  expect(Math.abs(s.med!.b - s.base!.med.b)).toBeLessThan(0.15);
  expect(s.mean.b - s.base!.mean.b).toBeGreaterThan(0.3);
});

it('piaskownica i krok 6: ta sama granica budżetu przy tych samych danych (3 ziarna)', () => {
  const params = Object.fromEntries(sandbox.params.map((p) => [p.id, p.default]));
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = lessonWith(seed, {}), k = idx('odpowiedz'), f = formulasAt(k, states, env);
    const objects = f.find((x) => x.result.label === 'obiekty przy budżecie')!.result.text;
    const se = makeEnv(seed, params), ro = sandbox.readouts!(sandbox.init(se), se).find((x) => x.label.startsWith('obiekty, przy których'))!;
    expect(ro.text, `ziarno ${seed}`).toBe(objects);
  }
});

it('poprawki recenzji: odmiana liczebników, nawias w miejscu p95, zakres z losowań, sesje nad linią „najwyżej”', () => {
  const plain = (seed: number, id: string): string => { const { states, env } = lessonWith(seed, {}); return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)); };
  const six = plain(DEFAULT, 'odpowiedz');
  expect(six).toContain('8,24 setki, czyli 8,24 × 100 = 824 obiekty');
  expect(six).toMatch(/granica to \d+ obiekt(y|ów)? \(tylko/);
  expect(six).toContain('od 1,61 do 2,04');
  expect(six).toContain('od ok. 770 do ok. 885 obiektów');
  expect(six).not.toMatch(/\d setek/);
  expect(six).not.toMatch(/(^|[^1\d])[234] obiektów/);
  expect(plain(2, 'odpowiedz')).toMatch(/Prosta średniej \(przesunięcie 9,6\) obiecywała \(25 − 9,6\) \/ /);
  expect(plain(DEFAULT, 'koszyki')).toContain('1 + (95 − 1) × 0,95 = 90,3');
  expect(plain(DEFAULT, 'wachlarz') + richToPlain(resolveText(lesson.steps[idx('wachlarz')].why, lessonWith(DEFAULT, {}).states[idx('wachlarz') + 1], makeEnv(DEFAULT, {})))).toContain('o 1,01 ms (mediany o 0,99 ms)');
  const z1 = task('9.10-z1') as NumericTask;
  expect(z1.answerText).toBe('833 obiekty');
  expect(z1.hints[2]).toContain('8,33 setki');
  expect(lesson.sheet.words.find((w) => w.name === 'sesje nad linią na dnie straty')!.formula.startsWith('najwyżej')).toBe(true);
  for (const q of lesson.sheet.sql) { expect(q.code).not.toContain('obiekty_w_kadrze'); expect(q.code).toContain('DIV(obiekty, 200)'); }
  const t2 = lesson.traps[1].demo!, te = makeEnv(DEFAULT, Object.fromEntries(t2.params.map((p) => [p.id, p.default])));
  expect(t2.readouts!(t2.init(te), te).map((r) => r.text).join(' | ')).toContain('od −0,2 do 1,4');
});

it('piaskownica: odczyty na skrajach bez NaN (n, kwantyl, lejek, szum stały, bot)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const params = Object.fromEntries(sandbox.params.map((p) => [p.id, p.default]));
  for (const extra of [{ n: 50, tau: 0.05 }, { n: 2000, tau: 0.95 }, { lejek: 0 }, { lejek: 1, rosnacy: false }, { bot: true, tau: 0.5 }] as Array<Record<string, number | boolean>>) {
    const env = makeEnv(DEFAULT, { ...params, ...extra, ogon: true, pas: true }), ro = sandbox.readouts!(sandbox.init(env), env);
    for (const r of ro) expect(r.text, `${JSON.stringify(extra)} ${r.label}`).not.toMatch(/NaN|Infinity|undefined/);
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = lessonWith(DEFAULT, {});
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('setup i krok mieszczą się w 300 ms', () => {
  const t0 = performance.now(), { states } = lessonWith(DEFAULT, { dno: true });
  expect(states.length).toBe(lesson.steps.length + 1);
  expect((performance.now() - t0) / (lesson.steps.length + 1)).toBeLessThan(300);
});

it('odnośniki [[…]] trafiają w słownik; w tekstach nie ma słowa „kara”', () => {
  const { states, env } = lessonWith(DEFAULT, {});
  const texts = [lesson.title, resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of traps) texts.push(t.claim, t.body, t.watch ?? '');
  texts.push((lesson.steps[idx('koszyki')].predict as PredictTask).prompt);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(texts.join(' ')).not.toMatch(/\bkar[aęyąz]/i);
  expect(findTerm('strata kwantylowa')?.lessons).toContain('9.10');
  expect(findTerm('regresja kwantylowa')?.lessons).toEqual(expect.arrayContaining(['8.B9', '9.10']));
  expect(BINS.length).toBe(5);
});
