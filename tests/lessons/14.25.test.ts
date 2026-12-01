import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_MEAN, PREDICT_NEXT, type State } from '../../src/lessons/14.25/lesson';
import type { SandboxState } from '../../src/lessons/14.25/sandbox';
import type { T1State, T2State } from '../../src/lessons/14.25/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_MEAN]: 0.75, [PREDICT_NEXT]: 'pi' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (id: string, st: State[], env: Env): LiveFormula[] => lesson.steps[idx(id)].formulas?.(st[idx(id) + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (lesson.tasks.flatMap((t) => (t.kind === 'studium' ? t.stages : [])).find((s) => s.id === id))!;
const textAt = (id: string, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS), k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)) + ' ' + richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
};
const defaults = (d: Demo<any>): Record<string, string | number | boolean> => Object.fromEntries(d.params.map((p) => [p.id, p.default]));
function runAction<D>(d: Demo<D>, id: string, state: D, env: Env): D {
  const it = d.actions!.find((a) => a.id === id)!.run(state, env);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
const trap = (id: string): Demo<any> => lesson.traps.find((t) => t.id === id)!.demo as Demo<any>;

// ───────────── niezależne przeliczenie z surowej tabeli (bez importów z model.ts) ─────────────
const RAW = [[400, 2.1], [2500, 0.4], [900, 1.5], [3000, 0.6], [600, -0.4], [1500, 1.3]];
const EF = RAW.map(([, e]) => e), SE = RAW.map(([n]) => Math.round(12 * Math.sqrt(2 / n) * 100) / 100);
function meta(ef: number[], se: number[]) {
  const w = se.map((s) => 1 / (s * s)), sw = w.reduce((a, b) => a + b, 0), sw2 = w.reduce((a, b) => a + b * b, 0);
  let swy = 0, q = 0; w.forEach((x, i) => { swy += x * ef[i]; });
  const fe = swy / sw; w.forEach((x, i) => { q += x * (ef[i] - fe) ** 2; });
  const df = ef.length - 1, tau2 = Math.max(0, (q - df) / (sw - sw2 / sw)), wr = se.map((s) => 1 / (s * s + tau2)), swr = wr.reduce((a, b) => a + b, 0);
  const re = wr.reduce((a, x, i) => a + x * ef[i], 0) / swr;
  return { w, sw, swy, fe, se: 1 / Math.sqrt(sw), q, df, i2: Math.max(0, (q - df) / q), tau2, re, sere: 1 / Math.sqrt(swr), swr };
}

it('przeliczenie inną drogą: wagi, efekt stały, Q, I², τ², efekty losowe, przedział dla następnego testu', () => {
  const m = meta(EF, SE);
  expect(m.fe).toBeCloseTo(0.75, 2); expect(m.sw).toBeCloseTo(30.78, 2); expect(m.swy).toBeCloseTo(23.1, 2);
  expect(m.se).toBeCloseTo(0.18, 2); expect(m.q).toBeCloseTo(9.89, 2); expect(m.i2).toBeCloseTo(0.49, 2);
  expect(m.tau2).toBeCloseTo(0.21, 2); expect(m.re).toBeCloseTo(0.82, 2); expect(m.sere).toBeCloseTo(0.27, 2);
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const fs = formulasAt('srednia', states, env), byLabel = (arr: LiveFormula[], l: string): LiveFormula => arr.find((f) => f.result.label === l)!;
    expect(byLabel(fs, 'efekt stały').result.value).toBeCloseTo(m.fe, 9);
    expect(byLabel(fs, 'błąd efektu stałego').result.value).toBeCloseTo(m.se, 9);
    expect(byLabel(fs, 'dolny koniec przedziału').result.value).toBeCloseTo(m.fe - 1.959964 * m.se, 4);
    const fq = formulasAt('q', states, env);
    expect(byLabel(fq, 'Q').result.value).toBeCloseTo(m.q, 9);
    expect(byLabel(fq, 'I²').result.value).toBeCloseTo(m.i2, 9);
    const fl = formulasAt('losowe', states, env);
    expect(byLabel(fl, 'rozrzut prawdziwych efektów (τ²)').result.value).toBeCloseTo(m.tau2, 9);
    expect(byLabel(fl, 'efekt losowy').result.value).toBeCloseTo(m.re, 9);
    expect(byLabel(fl, 'błąd efektu losowego').result.value).toBeCloseTo(m.sere, 9);
    const fn = formulasAt('nastepny', states, env), t2 = 2.7764451, half = t2 * Math.sqrt(m.tau2 + m.sere ** 2);
    expect(byLabel(fn, 'dolny koniec przedziału dla następnego testu').result.value).toBeCloseTo(m.re - half, 3);
    expect(byLabel(fn, 'górny koniec przedziału dla następnego testu').result.value).toBeCloseTo(m.re + half, 3);
  }
});

it('szuflada: tylko testy istotne dają 1,48 (0,85–2,11), Q = 0,70, I² = 0%', () => {
  const sig = EF.map((e, i) => Math.abs(e / SE[i]) > 1.959964), pick = <T,>(xs: T[]): T[] => xs.filter((_, i) => sig[i]);
  expect(sig).toEqual([true, false, true, false, false, true]);
  const m = meta(pick(EF), pick(SE));
  expect(m.fe).toBeCloseTo(1.48, 2); expect(m.fe - 1.959964 * m.se).toBeCloseTo(0.85, 2); expect(m.fe + 1.959964 * m.se).toBeCloseTo(2.11, 2);
  expect(m.q).toBeCloseTo(0.7, 1); expect(m.i2).toBe(0);
  const t = textAt('odpowiedz');
  expect(t).toContain('1,48'); expect(t).toContain('efekt szuflady'); expect(t).toContain('0,85'); expect(t).toContain('2,11');
});

describe('teksty kroków (liczby ze specyfikacji, znak po liczbie)', () => {
  it('wykres lasu i średnia ważona', () => {
    const a = textAt('las'), b = textAt('srednia');
    expect(a).toContain('0,85'); expect(a).toContain('0,31'); expect(a).toContain('wykres lasu'); expect(a).toContain('metaanaliza');
    for (const s of ['10,41', '1,38', '23,10 / 30,78', '0,75 min', '0,18', '0,40', '1,10', '0,92 min']) expect(b, s).toContain(s);
  });
  it('trzy z sześciu, Q i I²', () => {
    const c = textAt('istotne'), q = textAt('q');
    expect(c).toContain('4,2'); expect(c).toMatch(/moc/); expect(c).toMatch(/nic dziwnego/);
    for (const s of ['2,52 + 1,06 + 1,73 + 0,24 + 2,78 + 1,56 = 9,89', 'p = 0,078', '49%', '2,10 × 1,3225 = 2,78']) expect(q, s).toContain(s);
  });
  it('efekty losowe, następny build, odpowiedź', () => {
    const l = textAt('losowe'), n = textAt('nastepny'), o = textAt('odpowiedz');
    for (const s of ['0,21', '0,46 min', '0,82 min', '0,29', '1,36', '4,89 / 23,46']) expect(l, s).toContain(s);
    for (const s of ['2,78', '−0,66', '2,30']) expect(n, s).toContain(s);
    for (const s of ['0,82', '49%', 'p = 0,078']) expect(o, s).toContain(s);
  });
  it('pytanie lekcji i tytuł', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('−0,4'); expect(q).toContain('+2,1'); expect(q).toContain('na sześciu kolejnych buildach'); expect(q).toContain('trzy testy wyszły');
    expect(lesson.title).toBe('Sześć testów tej samej zmiany, sześć różnych wyników. Ile ona naprawdę daje?');
  });
});

it('pokazane składniki dają pokazany wynik (kroki, 3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(step.id, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
});

describe('predykcje', () => {
  const pm = lesson.steps[idx('srednia')].predict as PredictTask, pn = lesson.steps[idx('nastepny')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, ANSWERS);
  const st = states[idx('srednia') + 1];
  it('połączony efekt: zwykła średnia (0,92) i ona blisko nigdy nie jest „blisko”', () => {
    for (const g of [0.75, 0.8, 0.72, 0.78]) expect(pm.reveal(g, st, env).verdict, String(g)).toBe('trafione');
    for (const g of [0.92, 0.9, 0.95, 1, 1.5, 2, 0]) expect(pm.reveal(g, st, env).verdict, String(g)).toBe('daleko');
    for (const g of [0.6, 0.65, 0.85]) expect(pm.reveal(g, st, env).verdict, String(g)).toBe('blisko');
    for (const g of [1.5, 2]) { expect(pm.reveal(g, st, env).comment, String(g)).not.toContain('To zwykła średnia'); expect(pm.reveal(g, st, env).comment).toContain('niżej niż zwykła średnia (0,92), a nie wyżej'); }
    expect(pm.reveal(0.92, st, env).comment).toContain('zwykła średnia');
    expect(pm.reveal(0.75, st, env).truthText).toBe('0,75 min (zwykła średnia: 0,92 min)');
    expect(pm.prompt as string).not.toContain('0,75');
  });
  it('następny build: przedział efektu i efektu stałego to „daleko”', () => {
    expect(pn.reveal('pi', st, env).verdict).toBe('trafione');
    expect(pn.reveal('ci', st, env).verdict).toBe('daleko'); expect(pn.reveal('fe', st, env).verdict).toBe('daleko');
    expect(pn.reveal('pi', st, env).truthText).toContain('−0,66 do 2,30');
    expect(JSON.stringify(pn.input)).toContain('0,29 do 1,36'); expect(JSON.stringify(pn.input)).toContain('0,40 do 1,10');
    expect(pn.prompt as string).not.toMatch(/−0,66|2,30/);
  });
});

describe('zadania: klucze i pomyłki', () => {
  it('studium 1: waga 5,17, efekt stały 0,75, I² 49%, wniosek', () => {
    const a = stage('14.25-z1a') as NumericTask, b = stage('14.25-z1b') as NumericTask, c = stage('14.25-z1c') as NumericTask, d = stage('14.25-z1d') as ChoiceTask;
    expect(a.answer).toBeCloseTo(5.17, 2); expect(b.answer).toBeCloseTo(0.75, 2); expect(c.answer).toBe(49);
    for (const ok of ['5,17', '5.17', '5,2']) expect(gradeTask(a, ok).correct, ok).toBe(true);
    expect(gradeTask(a, '2,27').correct).toBe(false);
    expect(richToPlain(gradeTask(a, '2,27').details.join(' '))).toContain('To 1 / błąd');
    for (const ok of ['0,75', '0,76']) expect(gradeTask(b, ok).correct, ok).toBe(true);
    expect(gradeTask(b, '0,92').correct).toBe(false);
    expect(richToPlain(gradeTask(b, '0,92').details.join(' '))).toContain('zwykła średnia');
    for (const ok of ['49', '49%', '50', '48']) expect(gradeTask(c, ok).correct, ok).toBe(true);
    for (const w of ['98', '0,49', '4,89', '9,89']) expect(gradeTask(c, w).correct, w).toBe(false);
    expect(gradeTask(d, ['losowe']).correct).toBe(true);
    for (const w of ['niepewny', 'srednia']) expect(gradeTask(d, [w]).correct, w).toBe(false);
    expect(d.options.find((o) => o.id === 'losowe')!.text).toContain('0,82');
  });
  it('zadanie 2: efekt stały z istotnych 1,48 i 2,0 raza', () => {
    const a = stage('14.25-z2a') as NumericTask, b = stage('14.25-z2b') as NumericTask;
    expect(a.answer).toBeCloseTo(1.48, 2);
    for (const ok of ['1,48', '1,49', '1,47']) expect(gradeTask(a, ok).correct, ok).toBe(true);
    expect(gradeTask(a, '1,63').correct).toBe(false);
    expect(richToPlain(gradeTask(a, '1,63').details.join(' '))).toContain('zwykła średnia');
    for (const ok of ['2', '2,0', '1,97', '1,9']) expect(gradeTask(b, ok).correct, ok).toBe(true);
    for (const w of ['0,5', '1,48', '3']) expect(gradeTask(b, w).correct, w).toBe(false);
  });
  it('znajdź błąd: s2, s3, s4', () => {
    const z4 = task('14.25-z4') as FindErrorTask;
    expect(gradeTask(z4, ['s2', 's3', 's4']).correct).toBe(true);
    expect(gradeTask(z4, ['s2', 's3']).correct).toBe(false);
    expect(gradeTask(z4, ['s1', 's2', 's3', 's4']).correct).toBe(false);
    expect(z4.segments.find((s) => s.id === 's4')!.text).toContain('+0,29');
  });
});

describe('przebieg domyślny (ziarno 56): kotwice ze świata', () => {
  it('szuflada w kroku 7: opublikowane wyraźnie wyższe niż wszystkie', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), d = states[states.length - 1].drawer;
    expect(d.pub).not.toBeNull(); expect(d.pub!).toBeGreaterThan(d.all + 0.04); expect(d.total).toBe(40);
    expect(d.all).toBeGreaterThan(0.04); expect(d.all).toBeLessThan(0.16);
  });
  it('zadanie 3: test Q przy τ = 0 ok. 5%, przy τ = 0,4 ok. jedna trzecia (nie 100%)', () => {
    const z3 = task('14.25-z3') as PredictTask, env = makeEnv(DEFAULT, {}), demo = z3.demo as Demo<any>;
    const rate = (tau: number): number => { const e = makeEnv(DEFAULT, { tau }), s = demo.init(e); return (100 * s.sample.rejects) / s.sample.qs.length; };
    expect(rate(0)).toBeGreaterThanOrEqual(2); expect(rate(0)).toBeLessThanOrEqual(8);
    expect(rate(0.4)).toBeGreaterThan(22); expect(rate(0.4)).toBeLessThan(40);
    expect(z3.reveal(5, {}, env).verdict).toBe('trafione'); expect(z3.reveal(7, {}, env).verdict).toBe('trafione');
    expect(z3.reveal(0, {}, env).verdict).toBe('daleko'); expect(z3.reveal(50, {}, env).verdict).toBe('daleko'); expect(z3.reveal(100, {}, env).verdict).toBe('daleko');
    expect(z3.reveal(12, {}, env).verdict).toBe('blisko');
    expect(z3.reveal(5, {}, env).truthText).toMatch(/nominalnie 5%/);
  });
  it('pułapka 2: nowy build 200 razy, przedział dla następnego testu ok. 90%, przedział efektu ok. 2/3', () => {
    const d = trap('14.25-t2'), env = makeEnv(DEFAULT, defaults(d)), s0: T2State = d.init(env), s1: T2State = runAction(d, 'nowy', s0, env), r = s1.reps!;
    expect(r.pi.length).toBe(200);
    expect(r.inPi / 200).toBeGreaterThan(0.85); expect(r.inPi / 200).toBeLessThan(0.96);
    expect(r.inCi / 200).toBeGreaterThan(0.58); expect(r.inCi / 200).toBeLessThan(0.74);
    const tau0 = makeEnv(DEFAULT, { ...defaults(d), tau: 0 }), r0 = runAction(d, 'nowy', d.init(tau0), tau0).reps!;
    expect(r0.inCi / 200).toBeGreaterThan(r.inCi / 200);
  });
  it('pułapka 1: stała tabela (1,48 / I² = 0%) i szuflada 1 000 razy (0,18 wobec 0,10)', () => {
    const d = trap('14.25-t1'), env = makeEnv(DEFAULT, { ...defaults(d), tylko: true }), s: T1State = d.init(env);
    const out = (d.readouts!(s, env) as Array<{ label: string; text: string }>).map((r) => `${r.label}: ${r.text}`).join(' | ');
    expect(out).toContain('1,48 min'); expect(out).toContain('0,85 do 2,11'); expect(out).toContain('I²: 0%'); expect(out).toContain('2 razy');
    const env2 = makeEnv(DEFAULT, { ...defaults(d), widok: 'lejek' }), s2: T1State = runAction(d, 'powtorz', d.init(env2), env2);
    expect(s2.acc.done).toBe(1000);
    const all = s2.acc.sumAll / s2.acc.done, pub = s2.acc.sumPub / s2.acc.withPub;
    expect(all).toBeGreaterThan(0.07); expect(all).toBeLessThan(0.13); expect(pub).toBeGreaterThan(0.15); expect(pub).toBeLessThan(0.22);
    expect(s2.acc.sumCount / s2.acc.done).toBeGreaterThan(8); expect(s2.acc.sumCount / s2.acc.done).toBeLessThan(13);
  });
});

describe('piaskownica', () => {
  const sb = defaults(lesson.sandbox);
  const env = (p: Record<string, string | number | boolean> = {}, seed = DEFAULT): Env => makeEnv(seed, { ...sb, ...p });
  const out = (p: Record<string, string | number | boolean>, seed = DEFAULT): string => {
    const e = env(p, seed); return (lesson.sandbox.readouts!(lesson.sandbox.init(e), e) as Array<{ label: string; text: string }>).map((r) => `${r.label}: ${r.text}`).join(' | ');
  };
  it('I² zawsze w procentach 0–100, brak NaN, także przy 2 i 30 testach oraz szansie 0', () => {
    for (const seed of [DEFAULT, 2, 12345, 7]) for (const p of [{}, { testy: 2 }, { testy: 30 }, { szansa: 0 }, { tau: 0 }, { tau: 1.5, testy: 30 }, { nmin: 100, nmax: 300, testy: 3 }] as Array<Record<string, string | number | boolean>>) {
      const t = out(p, seed);
      expect(t, JSON.stringify(p)).not.toMatch(/NaN|Infinity|undefined/);
      const m = t.match(/I²: (\S+)/); if (m) expect(m[1]).toMatch(/^\d{1,3}%$/);
    }
  });
  it('szansa 0: do raportu trafiają tylko testy istotne z efektem dodatnim; szansa 1: wszystkie', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const e0 = env({ szansa: 0, testy: 30 }, seed), d0: SandboxState = lesson.sandbox.init(e0);
      d0.pub.forEach((p, i) => expect(p, `${seed}/${i}`).toBe(d0.arch.effects[i] / d0.arch.ses[i] > 1.959964));
      const e1 = env({ testy: 30 }, seed), d1: SandboxState = lesson.sandbox.init(e1);
      expect(d1.pub.every(Boolean)).toBe(true); expect(d1.arch.effects.length).toBe(30);
    }
  });
  it('τ = 0: efekt stały i losowy się schodzą; duże τ: przedział dla następnego testu szerszy niż przedział efektu', () => {
    const e = env({ tau: 0, testy: 30, efekt: 1 }), d: SandboxState = lesson.sandbox.init(e), t = out({ tau: 0, testy: 30, efekt: 1 });
    const fx = Number(t.match(/efekt stały: (\S+) min/)![1].replace('−', '-').replace(',', '.')), re = Number(t.match(/efekty losowe: (\S+) min/)![1].replace('−', '-').replace(',', '.'));
    expect(Math.abs(fx - re)).toBeLessThan(0.1); expect(d.arch.effects.length).toBe(30);
    expect(out({ tau: 1.5 })).toMatch(/przedział dla następnego testu: \S+ do \S+ min/);
  });
  it('akcje: nowe archiwum zmienia dane; szuflada 1 000 razy przy 30 testach, efekcie 0,1 i szansie 0,1', () => {
    const e = env(), d0: SandboxState = lesson.sandbox.init(e), d1 = runAction(lesson.sandbox, 'nowe', d0, e);
    expect(d1.arch.effects).not.toEqual(d0.arch.effects);
    const p = { testy: 30, efekt: 0.1, szansa: 0.1, tau: 0 }, e2 = env(p), s = runAction(lesson.sandbox, 'szuflada', lesson.sandbox.init(e2), e2) as SandboxState;
    expect(s.acc.done).toBe(1000);
    const all = s.acc.sumAll / s.acc.done, pub = s.acc.sumPub / s.acc.withPub;
    expect(all).toBeGreaterThan(0.07); expect(all).toBeLessThan(0.13); expect(pub).toBeGreaterThan(all + 0.05);
    const t = (lesson.sandbox.readouts!(s, e2) as Array<{ label: string; text: string }>).map((r) => `${r.label}: ${r.text}`).join(' | ');
    expect(t).toContain('szuflada: łączny efekt ze wszystkich testów');
  });
});

const scenes = (): Array<[string, SceneSpec, { W: number; H: number }]> => {
  const out: Array<[string, SceneSpec, { W: number; H: number }]> = [];
  for (const seed of [DEFAULT, 2, 12345]) for (const model of ['stały', 'losowe']) runSteps(lesson, seed, { model }, ANSWERS).views.forEach((v, i) => out.push([`kroki ${seed}/${model}/${i}`, v, AREA.kroki]));
  const sb = defaults(lesson.sandbox);
  const variants: Array<Record<string, string | number | boolean>> = [{}, { widok: 'lejek' }, { prawda: true }, { prawda: true, widok: 'lejek' }, { testy: 2 }, { testy: 30 }, { testy: 30, widok: 'lejek', prawda: true, szansa: 0.1, efekt: 0.1 },
    { testy: 12, model: 'stały', tau: 1.5 }, { szansa: 0 }, { nmin: 100, nmax: 300 }, { nmin: 3000, nmax: 300, testy: 20 }, { efekt: -1 }, { efekt: 3, tau: 0 }];
  for (const seed of [DEFAULT, 2]) for (const v of variants) { const e = makeEnv(seed, { ...sb, ...v }), d = lesson.sandbox.init(e); out.push([`piaskownica ${seed} ${JSON.stringify(v)}`, lesson.sandbox.view(d, e), AREA.piaskownica]); }
  const e = makeEnv(DEFAULT, { ...sb, testy: 30, szansa: 0.1, efekt: 0.1, tau: 0 }), done = runAction(lesson.sandbox, 'szuflada', lesson.sandbox.init(e), e);
  out.push(['piaskownica po szufladzie', lesson.sandbox.view(done, e), AREA.piaskownica]);
  const t1 = trap('14.25-t1'), t2 = trap('14.25-t2');
  for (const tylko of [false, true]) for (const widok of ['las', 'lejek']) for (const prawda of [false, true]) {
    const en = makeEnv(DEFAULT, { tylko, widok, prawda }), s = t1.init(en);
    out.push([`pulapka1 ${tylko}/${widok}/${prawda}`, t1.view(s, en), AREA.pulapki], [`pulapka1 po akcji ${tylko}/${widok}/${prawda}`, t1.view(runAction(t1, 'powtorz', s, en), en), AREA.pulapki]);
  }
  for (const prawda of [false, true]) for (const tau of [0, 0.4, 1.5]) {
    const en = makeEnv(DEFAULT, { tau, prawda }), s = t2.init(en);
    out.push([`pulapka2 ${tau}/${prawda}`, t2.view(s, en), AREA.pulapki], [`pulapka2 po akcji ${tau}/${prawda}`, t2.view(runAction(t2, 'nowy', s, en), en), AREA.pulapki]);
  }
  const demos: Array<[string, Demo<any>]> = [['14.25-z1a', (stage('14.25-z1a') as NumericTask).demo!], ['14.25-z2a', (stage('14.25-z2a') as NumericTask).demo!], ['14.25-z3', (task('14.25-z3') as PredictTask).demo as Demo<any>]];
  for (const [id, d] of demos) for (const tau of d.params.length ? [0, 0.4, 1.5] : [0]) { const en = makeEnv(DEFAULT, d.params.length ? { tau } : {}); out.push([`${id} ${tau}`, d.view(d.init(en), en), AREA.zadania]); }
  return out;
};
it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', () => {
  for (const [where, spec, a] of scenes()) expect(labelProblems(spec, a.W, a.H, where), where).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms (oba modele)', () => {
  for (const model of ['stały', 'losowe']) {
    const { states, env, views } = runSteps(lesson, DEFAULT, { model }, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
  }
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

describe('teksty i słownik', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt as string, s.predict.explanation as string, ...(s.predict.hints as string[]));
    for (const t of lesson.tasks) {
      texts.push(t.prompt as string, t.explanation as string, ...(t.hints as string[]));
      if (t.kind === 'studium') for (const st of t.stages) texts.push(st.prompt as string, st.explanation as string, ...(st.hints as string[]));
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    }
    for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, t.watch as string, t.demo?.intro as string);
    texts.push(lesson.sandbox.intro as string);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('nowe terminy nie padają przed krokiem, który je wprowadza', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const upTo = (id: string): string => lesson.steps.slice(0, idx(id)).flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]).join(' ').toLowerCase();
    expect(upTo('q')).not.toMatch(/cochran|i²|chi-kwadrat/);
    expect(upTo('losowe')).not.toMatch(/efektów losowych|efekty losowe|τ/);
    expect(upTo('odpowiedz')).not.toContain('szuflad');
    const q = richToPlain(resolveText(lesson.question, states[0], env)).toLowerCase();
    expect(q).not.toMatch(/wariancj|cochran|i²|τ|losow/);
  });
  it('ściąga: bez C#, wzory bez „=” na początku, Python uruchomiony (liczby), SQL z backtickami', () => {
    const s = lesson.sheet;
    expect(JSON.stringify(s)).not.toMatch(/csharp|C#/);
    for (const w of s.words) expect(w.formula).not.toMatch(/^\s*[=≈]/);
    expect(s.python.length).toBeGreaterThanOrEqual(2); expect(s.sql.length).toBe(1);
    expect(s.sql[0].code).toContain('`projekt.stacja.archiwum_testow`');
    const py = s.python.map((p) => p.code + (p.note ?? '')).join('\n');
    for (const x of ['0.75 0.18 9.89 49%', '0.21 0.82 0.27', '-0.66 2.3']) expect(py, x).toContain(x);
    const w = s.words.map((x) => `${x.name} = ${x.formula} ${x.note ?? ''}`).join('\n');
    for (const x of ['49%', '0,21', '−0,66 do 2,30', '0,75 min', '9,89']) expect(w, x).toContain(x);
    expect(w).not.toMatch(/4 900|4900/);
    for (const l of s.links) expect(l.lessonId).toBeDefined();
  });
  it('definicje haseł są jednym zdaniem, a nowe hasła mają angielską nazwę', () => {
    for (const id of ['metaanaliza', 'wykres lasu', 'średnia ważona odwrotnością wariancji', 'model efektu stałego', 'model efektów losowych', 'q cochrana', 'i²', 'efekt szuflady']) {
      const e = findTerm(id)!; expect(e, id).toBeDefined(); expect(e.en.length, id).toBeGreaterThan(2); expect(e.lessons, id).toContain('14.25');
    }
  });
});

describe('poprawki recenzji', () => {
  it('krok 7 cytuje symulację szuflady z tego samego strumienia co pokaz pułapki 1 (3 ziarna)', () => {
    const d = trap('14.25-t1');
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, { ...defaults(d), widok: 'lejek' }), w = (d.init(env) as T1State).world, t = textAt('odpowiedz', seed);
      if (w.pub === null) expect(t).toContain('żaden test nie trafił do raportu');
      else expect(t, `ziarno ${seed}`).toContain(`do raportu trafiło ${w.count} z ${w.total}`);
    }
  });
  it('pułapka 1: średnie z powtórzeń widać także w domyślnym widoku tabeli', () => {
    const d = trap('14.25-t1'), env = makeEnv(DEFAULT, defaults(d)), s: T1State = runAction(d, 'powtorz', d.init(env), env);
    const out = (d.readouts!(s, env) as Array<{ label: string; text: string }>).map((r) => r.label).join(' | ');
    expect(out).toContain('średni efekt z testów w raporcie');
    expect(lesson.traps[0].demo!.intro).toContain('Przełącz „Widok” na „symulacja szuflady”');
  });
  it('przedział dla następnego testu opisany jako prawdziwy efekt builda, bez „szumu pomiaru” w przedziale', () => {
    const t = textAt('nastepny'), pn = lesson.steps[idx('nastepny')].predict as PredictTask;
    expect(t).toContain('Ten przedział mówi o prawdziwym efekcie builda 1.7');
    expect(pn.prompt).toContain('leży prawdziwy efekt zmiany w buildzie 1.7');
    expect(pn.hints[1]).not.toContain('szum');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(pn.reveal('ci', states[idx('nastepny')], env).comment).not.toContain('szum');
    expect(lesson.traps[1].body).not.toContain('szum');
  });
  it('słowa na miarę dowodu, odmiana, nawiasy i podstawienia', () => {
    expect(textAt('losowe')).toContain('Q i I² sugerują, że buildy mogą się naprawdę różnić');
    expect(textAt('las')).toContain('dla builda 1.1 (400 graczy w grupie)');
    expect(textAt('istotne')).toContain('zestaw takich sześciu testów');
    expect(textAt('odpowiedz')).toContain('Raport z samych trzech „udanych” testów');
    expect((lesson.steps[idx('srednia')].predict as PredictTask).prompt).toContain('Zwykła średnia sześciu efektów');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const w = formulasAt('srednia', states, env).map(formulaText);
    expect(w.some((t) => /^1 \/ 0,\d\d² = /.test(t))).toBe(true);
    const labels = (f: LiveFormula): string[] => f.expr.map((t) => (typeof t === 'string' ? t : t.label));
    expect(labels(formulasAt('q', states, env)[2])).toContain('(liczba testów − 1)');
    expect(labels(formulasAt('losowe', states, env)[0])).toContain('(suma wag − suma kwadratów wag / suma wag)');
    expect(richToPlain(lesson.traps[0].watch!)).toContain('(zostają 3 testy)');
  });
  it('zadania: ułamek zamiast procentu, pełny rachunek z2a, odpowiedź z2b, treść z4', () => {
    const c = stage('14.25-z1c') as NumericTask;
    expect(gradeTask(c, '0,49').correct).toBe(false);
    expect(richToPlain(gradeTask(c, '0,49').details.join(' '))).toContain('ułamek');
    const a = stage('14.25-z2a') as NumericTask;
    expect(a.hints[2]).toMatch(/^suma \(waga × efekt\) = .* = 14,24; efekt stały = 14,24 \/ 9,63 = 1,48$/);
    expect(a.prompt).toContain('tylko testy z builda 1.1 (efekt 2,1, błąd 0,85), z builda 1.3');
    expect((stage('14.25-z2b') as NumericTask).answerText).toBe('2,0 raza (dokładnie 1,97)');
    expect((task('14.25-z4') as FindErrorTask).prompt).toContain('błędny krok analizy');
    expect((stage('14.25-z1d') as ChoiceTask).hints[1]).toContain('sugeruje');
  });
});
