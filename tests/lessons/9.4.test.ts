import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BAND, type State } from '../../src/lessons/9.4/lesson';
import { BAND, GEN, drawMain, truthCorr, truthDelta, truthQualityCoef, truthR2Plane, truthR2Simple, truthSimple } from '../../src/lessons/9.4/model';
import { Z1_ID, z1Verdict } from '../../src/lessons/9.4/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_BAND]: 'dodatnie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

// ───────────── niezależne przeliczenie (pętle, bez funkcji z model.ts) ─────────────

const meanOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
function slopeOf(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let mx = 0, my = 0; for (let i = 0; i < x.length; i++) { mx += x[i]; my += y[i]; }
  mx /= x.length; my /= x.length;
  let sxy = 0, sxx = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  return sxy / sxx;
}
/** Płaszczyzna z równań normalnych na odchyleniach od średnich (wzór Cramera dla 2 × 2). */
function planeOf(o: readonly number[], w: readonly number[], y: readonly number[]): { a: number; bo: number; bw: number } {
  const mo = meanOf(o), mw = meanOf(w), my = meanOf(y);
  let soo = 0, sww = 0, sow = 0, soy = 0, swy = 0;
  for (let i = 0; i < y.length; i++) {
    const a = o[i] - mo, b = w[i] - mw, c = y[i] - my;
    soo += a * a; sww += b * b; sow += a * b; soy += a * c; swy += b * c;
  }
  const det = soo * sww - sow * sow, bo = (soy * sww - swy * sow) / det, bw = (swy * soo - soy * sow) / det;
  return { a: my - bo * mo - bw * mw, bo, bw };
}
/** Wartość wyrażenia z POKAZANYCH napisów (nawiasy wokół jednego składnika pomijamy; × i / przed + i −). */
function evalShown(f: LiveFormula): number {
  const toks = f.expr.filter((t) => t !== '(' && t !== ')');
  const vals: number[] = [], ops: string[] = [];
  let pending: string | null = null;
  for (const t of toks) {
    const lit = typeof t === 'string' ? parseNumber(t) : null;
    if (typeof t === 'string' && lit === null) { pending = t; continue; }
    const v = typeof t === 'string' ? lit! : parseNumber(t.text)!;
    if (vals.length === 0) vals.push(v);
    else if (pending === '×') vals[vals.length - 1] *= v;
    else if (pending === '/') vals[vals.length - 1] /= v;
    else { ops.push(pending!); vals.push(v); }
  }
  return ops.reduce((acc, op, i) => (op === '+' ? acc + vals[i + 1] : acc - vals[i + 1]), vals[0]);
}
const decimals = (s: string): number => (/,(\d+)/.exec(s)?.[1] ?? '').length;
const roundTo = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;

it('przeliczenie inną drogą (3 ziarna): prosta, płaszczyzna, tożsamość z kroku 6, oczyszczanie', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[1].d, p = planeOf(d.obj, d.w, d.frame), simple = slopeOf(d.obj, d.frame), delta = slopeOf(d.obj, d.w);
    expect(formulasAt(idx('prosta'), states, env)[0].result.value).toBeCloseTo(simple, 3);
    expect(p.bo + p.bw * delta).toBeCloseTo(simple, 9);                                         // tożsamość dokładna
    expect(formulasAt(idx('znak'), states, env)[0].result.value).toBeCloseTo(simple, 1);          // z liczb zaokrąglonych do 0,01
    expect(formulasAt(idx('oczysc'), states, env)[0].result.value).toBeCloseTo(p.bo, 3);
    const v = formulasAt(idx('plaszczyzna'), states, env)[0].result.value;
    expect(Math.abs(v - (p.a + p.bo * d.obj[0] + p.bw * d.w[0]))).toBeLessThan(0.05);
    const band = d.obj.flatMap((_, i) => (d.w[i] >= BAND[0] && d.w[i] <= BAND[1] ? [i] : []));
    expect(whatAt('przekroj', seed)).toContain(`${slopeOf(band.map((i) => d.obj[i]), band.map((i) => d.frame[i])) > 0 ? '+' : '−'}`);
  }
});

it('pokazane składniki dają pokazany wynik: wzory i teksty (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) {
        const v = evalShown(f), d = decimals(f.result.text);
        expect(roundTo(v, d), `ziarno ${seed}, ${step.id}: ${formulaText(f)}`).toBeCloseTo(parseNumber(f.result.text)!, 9);
        found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      }
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(3);
  }
});

it('prawda generatora zgadza się ze specyfikacją', () => {
  expect(truthCorr(GEN)).toBeCloseTo(0.88, 2);
  expect(truthDelta(GEN)).toBeCloseTo(0.78, 2);
  expect(truthSimple(GEN)).toBeCloseTo(-0.95, 2);
  expect(truthR2Simple(GEN)).toBeCloseTo(0.36, 2);
  expect(truthR2Plane(GEN)).toBeCloseTo(0.8, 2);
  expect(truthQualityCoef()).toBeCloseTo(1.56, 2);
});

it('twierdzenia losowe na ziarnach 1–20: znak prostej, przekrój dodatni, płaszczyzna blisko prawdy', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const d = drawMain(makeEnv(seed, {})), p = planeOf(d.obj, d.w, d.frame);
    expect(slopeOf(d.obj, d.frame)).toBeLessThan(0);
    expect(Math.abs(p.bo - GEN.bObj)).toBeLessThan(0.3);
    expect(Math.abs(p.bw - GEN.bHw)).toBeLessThan(0.4);
    const band = d.obj.flatMap((_, i) => (d.w[i] >= BAND[0] && d.w[i] <= BAND[1] ? [i] : []));
    expect(band.length).toBeGreaterThan(40);
    expect(slopeOf(band.map((i) => d.obj[i]), band.map((i) => d.frame[i]))).toBeGreaterThan(0);
  }
});

it('predykcja w kroku 3: „ujemne” zawsze daleko, „dodatnie” zawsze trafione (ziarna 1–20)', () => {
  const p = lesson.steps[idx('przekroj')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('przekroj') + 1];
    expect(p.reveal('ujemne', st, env).verdict).toBe('daleko');
    expect(p.reveal('dodatnie', st, env).verdict).toBe('trafione');
  }
});

it('zadanie 1: prawda ok. +1, nachylenie proste jako odpowiedź — daleko (ziarna 1–20)', () => {
  const z1 = task(Z1_ID) as PredictTask, demo = z1.demo as Demo<{ c: { obj: number[]; frame: number[]; hw: number[] } }>;
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), st = demo.init(env);
    const simple = slopeOf(st.c.obj, st.c.frame);
    expect(simple).toBeLessThan(-1.2);
    const truth = parseNumber(z1.reveal(1, st, env).truthText.split(' ')[0])!;
    expect(Math.abs(truth - 1)).toBeLessThan(0.2);
    expect(z1.reveal(Math.round(simple * 10) / 10, st, env).verdict).toBe('daleko');
    expect(z1.reveal(0, st, env).verdict).toBe('daleko');
  }
  expect(z1Verdict(2.5, 1)).toBe('blisko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('9.4-z2') as NumericTask, z3 = task('9.4-z3') as NumericTask;
  expect(z2.answer).toBeCloseTo(24, 9);
  expect(gradeTask(z2, '24 ms').correct).toBe(true);
  for (const wrong of ['34', '420', '44']) expect(gradeTask(z2, wrong).correct).toBe(false);
  expect(z2.mistakes!.map((m) => m.value)).toEqual([34, 420, 44]);
  expect(z3.answer).toBeCloseTo(-0.3, 9);
  expect(gradeTask(z3, '-0,3').correct).toBe(true);
  for (const wrong of ['2,7', '1,2', '-1,5']) expect(gradeTask(z3, wrong).correct).toBe(false);
  const z4 = task('9.4-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
});

describe('pułapki: pokazy zgodne z tekstem (8 ziaren)', () => {
  const readout = (trapId: string, seed: number, params: Record<string, unknown>, label: string): number => {
    const demo = lesson.traps.find((t) => t.id === trapId)!.demo!, env = makeEnv(seed, params as never);
    return demo.readouts!(demo.init(env), env).find((r) => r.label === label)!.value!;
  };
  it('trójkąty zjadają wpływ obiektów, ukryta jakość zawyża współczynnik', () => {
    let nearZero = 0;
    for (let seed = 1; seed <= 8; seed++) {
      expect(Math.abs(readout('wszystkie-kolumny', seed, {}, 'współczynnik obiektów bez trójkątów') - 1)).toBeLessThan(0.3);
      if (Math.abs(readout('wszystkie-kolumny', seed, {}, 'współczynnik obiektów z trójkątami')) < 0.4) nearZero++;
      expect(readout('ukryta-kolumna', seed, {}, 'współczynnik obiektów, świat z ukrytą jakością')).toBeGreaterThan(1.3);
    }
    expect(nearZero).toBeGreaterThanOrEqual(7);
  });
  it('piaskownica: przy związku 0 nachylenie prostej ≈ współczynnik płaszczyzny', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const env = makeEnv(seed, { zwiazek: 0, n: 1000 }), st = lesson.sandbox.init(env), r = lesson.sandbox.readouts!(st, env);
      const s = r.find((x) => x.label.startsWith('nachylenie prostej'))!.value!, b = r.find((x) => x.label.startsWith('współczynnik obiektów'))!.value!;
      expect(Math.abs(s - b)).toBeLessThan(0.45);
    }
  });
});

it('przebieg domyślny (ziarno 872): liczby jak w specyfikacji', () => {
  expect(whatAt('prosta')).toContain('−0,95 ms na 100 obiektów');
  expect(whatAt('znak')).toContain('Dokładnie tyle dała prosta w kroku 1.');
  expect(whatAt('oczysc')).toContain('dokładnie współczynnik obiektów z płaszczyzny');
  expect(whatAt('plaszczyzna')).toMatch(/przewidywanie = 29,97 \+ 1,02 × obiekty − 2,52 × wynik sprzętu/);
  expect(whatAt('przekroj')).toContain('dodatnie');
  expect(whatAt('glebia')).toContain('wynosi 0,88');
  expect(whatAt('odpowiedz')).toContain('Płaszczyzna tłumaczy 82%');
});

it('podpisy w kadrze: kroki (3 ziarna × 3 widoki), piaskownica, pułapki, zadanie 1', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const widok of ['ukos', 'przod', 'bok']) {
    runSteps(lesson, seed, { widok }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${widok}/${i}`)).toEqual([]));
  }
  const sb = lesson.sandbox;
  for (const params of [{}, { widok: 'bok' }, { widok: 'przod' }, { model: 'prosta' }, { model: 'przekroj', pasmo: 3, szerokosc: 0.5 }, { n: 1000, zwiazek: 1.5, szum: 2 }, { n: 50, wplywObiektow: 3, wplywSprzetu: 0 }] as Array<Record<string, string | number>>) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  const trapParams: Record<string, Array<Record<string, unknown>>> = { 'wszystkie-kolumny': [{ trojkaty: false }, { trojkaty: true }], 'ukryta-kolumna': [{ jakosc: false }, { jakosc: true }], jednostki: [{ skala: 'setki' }, { skala: 'sztuki' }, { skala: 'typowe' }] };
  for (const t of lesson.traps) for (const p of trapParams[t.id]) {
    const env = makeEnv(DEFAULT, p as never);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
  }
  const z1 = task(Z1_ID) as PredictTask;
  for (const answers of [{}, { [Z1_ID]: 1 }]) {
    const env = makeEnv(DEFAULT, {}, answers);
    expect(labelProblems(z1.demo!.view(z1.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `z1 ${JSON.stringify(answers)}`)).toEqual([]);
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
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('poprawki po recenzji', () => {
  it('słownik: symbol regresji wielorakiej zaczyna się od \hat (y z daszkiem)', async () => {
    const entries = (await import('../../src/lessons/9.4/glossary')).default;
    const e = entries.find((x) => x.id === 'regresja wieloraka')!;
    expect(e.symbol!.tex.startsWith(String.raw`\hat y`)).toBe(true);
  });
  it('pułapka 3: podpisy osi w sztukach i punktach się nie powtarzają', () => {
    const demo = lesson.traps[2].demo as Demo<unknown>;
    for (const skala of ['setki', 'sztuki', 'typowe']) for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, { skala });
      const v = demo.view(demo.init(env), env);
      const ax = v.actors.find((a) => a.kind === 'axis' && a.id === 'os-y') as { ticks: { label: string }[] };
      const labels = ax.ticks.map((k) => k.label);
      expect(new Set(labels).size, `${skala}/${seed}: ${labels.join(' · ')}`).toBe(labels.length);
    }
  });
  it('krok 4: odmiana liczby obiektów sesji 1 (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('plaszczyzna');
      const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
      const m = /sesji 1 \((\d[\d ]*) (obiekt|obiekty|obiektów),/.exec(why)!;
      const n = Number(m[1].replace(/\s/g, '')), last = n % 10, last2 = n % 100;
      const want = n === 1 ? 'obiekt' : last >= 2 && last <= 4 && !(last2 >= 12 && last2 <= 14) ? 'obiekty' : 'obiektów';
      expect(m[2], `ziarno ${seed}: ${n}`).toBe(want);
    }
  });
  it('krok 8: R² = 1 − suma kwadratów reszt / całkowita suma kwadratów', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = formulasAt(idx('odpowiedz'), states, env)[0];
    expect(f.expr.slice(0, 2)).toEqual(['1', '−']);
    expect(formulaText(f)).toContain('/ ');
    const names = f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label);
    expect(names).toEqual(['suma kwadratów reszt płaszczyzny', 'całkowita suma kwadratów']);
  });
  it('pułapka 2: rachunek 1,0 + 1,0 × 0,56 = 1,56 zgodny z oczekiwaniem z symulacji', () => {
    const body = richToPlain(lesson.traps[1].body);
    expect(body).toContain('1,0 + 1,0 × 0,56 = 1,56');
    expect(body).toContain('0,56 = 0,5 / (0,5² + 0,8²)');
    expect(truthQualityCoef()).toBeCloseTo(1.56, 2);
  });
  it('piaskownica: ujemna liczba po „×” w nawiasie', () => {
    const sb = lesson.sandbox as Demo<unknown>;
    const env = makeEnv(DEFAULT, { zwiazek: 0 });
    const r = sb.readouts!(sb.init(env), env).find((x) => x.label.startsWith('rachunek z kroku'))!;
    expect(r.text).not.toMatch(/× −/);
  });
});
