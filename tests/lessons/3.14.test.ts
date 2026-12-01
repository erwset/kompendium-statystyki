import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask, numericMistake } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_OLD, PREDICT_Q, type State } from '../../src/lessons/3.14/lesson';
import { chance, hazard, mixHazard, mixQuantile, meanDays, surv, DEP, shapeFrom } from '../../src/lessons/3.14/model';
import { traps } from '../../src/lessons/3.14/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_Q]: 301, [PREDICT_OLD]: 15 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

/** Czasy odejścia liczone niezależnie od model.ts: skala × (−ln v)^(1 / kształt). */
const timesFrom = (pool: ArrayLike<number>, shape: number, median: number): number[] => {
  const scale = median / Math.pow(Math.LN2, 1 / shape);
  return Array.from(pool, (v) => scale * Math.pow(-Math.log(v), 1 / shape));
};
/** Ilu zostało po d dniach: czas dłuższy niż d (to samo co dzień odejścia większy niż d). */
const remainAfter = (ts: number[], d: number): number => ts.filter((t) => t > d).length;
const leftOn = (ts: number[], d: number): number => ts.filter((t) => t > d - 1 && t <= d).length;

describe('liczby ze wzorów (scipy)', () => {
  it('odsetek pozostałych: kształt 0,5 i 1, mediana 10', () => {
    const half = [1, 5, 10, 20, 30, 40, 90].map((t) => Math.round(1000 * surv(t, 0.5, 10)) / 10);
    expect(half).toEqual([80.3, 61.3, 50, 37.5, 30.1, 25, 12.5]);
    expect([30, 40].map((t) => Math.round(10000 * surv(t, 1, 10)) / 100)).toEqual([12.5, 6.25]);
  });
  it('ryzyko dnia: 19,7 / 8,7 / 3,5 / 2,0 / 1,15% i stałe 6,7%', () => {
    const h = [1, 2, 10, 30, 90].map((d) => Math.round(10000 * hazard(d, 0.5, 10)) / 100);
    expect(h).toEqual([19.68, 8.68, 3.49, 2, 1.15]);
    for (const d of [1, 10, 50]) expect(hazard(d, 1, 10)).toBeCloseTo(0.0670, 3);
  });
  it('szansa warunkowa 15,1%, mnożniki średniej, gogle', () => {
    expect(chance(40, 10, 0.5, 10)).toBeCloseTo(0.1509, 4);
    expect(chance(0, 10, 0.5, 10)).toBeCloseTo(0.5, 12);
    expect(chance(40, 10, 1, 10)).toBeCloseTo(0.5, 12);
    expect([0.5, 1, 2].map((k) => Math.round((100 * meanDays(k, 10)) / 10) / 100)).toEqual([4.16, 1.44, 1.06]);
    expect(surv(800, 2, 400)).toBeCloseTo(0.0625, 12);
    expect(surv(600, 2, 400)).toBeCloseTo(0.21, 2);
    expect(chance(400, 100, 2, 400)).toBeCloseTo(0.3229, 4);
    expect(chance(0, 100, 2, 400)).toBeCloseTo(0.0424, 4);
  });
  it('kształt z dwóch punktów: 0,5 oraz 0,70 (zadanie 2)', () => {
    expect(shapeFrom(10, 0.5, 40, 0.25)).toBeCloseTo(0.5, 12);
    expect(shapeFrom(14, 0.5, 56, 0.161)).toBeCloseTo(0.6989, 3);
    expect(shapeFrom(10, 0.25, 40, 0.5)).toBeNull();
  });
  it('mieszanka (pułapka 1) i okno 30 dni (pułapka 2)', () => {
    expect([1, 6, 11, 31].map((d) => Math.round(1000 * mixHazard(d)) / 10)).toEqual([11.9, 6.5, 3.5, 1.7]);
    expect(mixQuantile(0.5)).toBeCloseTo(8.2214, 3);
    expect(DEP.share).toBeCloseTo(0.699, 3);
    expect(DEP.median).toBeCloseTo(3.848, 3);
    expect(DEP.mean).toBeCloseTo(7.184, 2);
  });
});

describe('rachunki inną drogą', () => {
  it('ryzyko dnia, odsetek po 30 i 40 dniach, szansa warunkowa — z surowej puli (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const ts = timesFrom(states[0].pool, 0.5, 10);
      const f2 = formulasAt(idx('ryzyko'), states, env);
      expect(f2[0].result.value).toBeCloseTo(Math.round((1000 * leftOn(ts, 1)) / 1000) / 1000, 9);
      expect(f2[1].result.value).toBeCloseTo(Math.round((1000 * leftOn(ts, 10)) / remainAfter(ts, 9)) / 1000, 9);
      const f4 = formulasAt(idx('odpowiedz'), states, env);
      expect(f4[3].result.value).toBeCloseTo(remainAfter(ts, 30) / 1000, 9);
      const f5 = formulasAt(idx('wiek'), states, env);
      expect(f5[1].result.value).toBeCloseTo(Math.round((1 - remainAfter(ts, 50) / remainAfter(ts, 40)) * 1000) / 1000, 9);
      const f1 = formulasAt(idx('maszyna'), states, env);
      expect(f1[2].result.value).toBeCloseTo(remainAfter(timesFrom(states[0].pool, 1, 10), 30) / 1000, 9);
    }
  });
  it('stałe rachunków na ekranie', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f1 = formulasAt(idx('maszyna'), states, env);
    expect(f1[0].result.text).toBe('0,125');
    expect(f1[1].result.text).toBe('0,067');
    const f3 = formulasAt(idx('rodzina'), states, env);
    expect(f3[0].result.text).toBe('0,250');
    const f4 = formulasAt(idx('odpowiedz'), states, env);
    expect(f4.slice(0, 3).map((f) => f.result.text)).toEqual(['0,301', '301', '125']);
    const f5 = formulasAt(idx('wiek'), states, env);
    expect(f5[0].result.text).toBe('0,1508');
    expect(f5[f5.length - 1].result.text).toBe('41,6');
    const f6 = formulasAt(idx('ksztalt'), states, env);
    expect(f6.slice(0, 2).map((f) => f.result.text)).toEqual(['2', '0,5']);
  });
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
    expect(found).toBeGreaterThan(0);
  }
});

it('predykcje: nazwane pomyłki „daleko”, rachunek „trafione” (ziarna 1–20)', () => {
  const pq = lesson.steps[idx('odpowiedz')].predict as PredictTask;
  const po = lesson.steps[idx('wiek')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const sq = states[idx('odpowiedz') + 1];
    const so = states[idx('wiek') + 1];
    for (const g of [100, 125, 150, 165]) expect(pq.reveal(g, sq, env).verdict, `${seed}/${g}`).toBe('daleko');
    for (const g of [281, 301, 321]) expect(pq.reveal(g, sq, env).verdict, `${seed}/${g}`).toBe('trafione');
    for (const g of [240, 360]) expect(pq.reveal(g, sq, env).verdict, `${seed}/${g}`).toBe('blisko');
    for (const g of [0, 500, 900]) expect(pq.reveal(g, sq, env).verdict, `${seed}/${g}`).toBe('daleko');
    for (const g of [44, 50, 56]) expect(po.reveal(g, so, env).verdict, `${seed}/${g}`).toBe('daleko');
    for (const g of [13, 15, 17]) expect(po.reveal(g, so, env).verdict, `${seed}/${g}`).toBe('trafione');
    for (const g of [8, 22]) expect(po.reveal(g, so, env).verdict, `${seed}/${g}`).toBe('blisko');
    expect(po.reveal(0, so, env).verdict).toBe('daleko');
  }
});

it('przebieg domyślny: kryteria ziarna', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const ts = timesFrom(states[0].pool, 0.5, 10);
  expect(leftOn(ts, 1)).toBeGreaterThanOrEqual(190);
  expect(leftOn(ts, 1)).toBeLessThanOrEqual(200);
  const h10 = leftOn(ts, 10) / remainAfter(ts, 9);
  expect(h10).toBeGreaterThan(0.03);
  expect(h10).toBeLessThan(0.045);
  expect(remainAfter(ts, 30)).toBeGreaterThanOrEqual(290);
  expect(remainAfter(ts, 30)).toBeLessThanOrEqual(310);
  expect(remainAfter(ts, 40)).toBeGreaterThanOrEqual(235);
  expect(remainAfter(ts, 40)).toBeLessThanOrEqual(260);
  const c = 1 - remainAfter(ts, 50) / remainAfter(ts, 40);
  expect(c).toBeGreaterThan(0.14);
  expect(c).toBeLessThan(0.165);
  const sh = shapeFrom(10, remainAfter(ts, 10) / 1000, 40, remainAfter(ts, 40) / 1000)!;
  expect(sh).toBeGreaterThan(0.45);
  expect(sh).toBeLessThan(0.55);
  const mean = ts.reduce((a, b) => a + b, 0) / ts.length;
  expect(mean).toBeGreaterThan(39);
  expect(mean).toBeLessThan(45);
  const e30 = remainAfter(timesFrom(states[0].pool, 1, 10), 30);
  expect(e30).toBeGreaterThan(118);
  expect(e30).toBeLessThan(135);
  expect(formulasAt(idx('odpowiedz'), states, env)[3].result.value).toBeCloseTo(remainAfter(ts, 30) / 1000, 9);
});

it('losowanie zgodne ze wzorem: odsetek po 30 dniach w 4 błędach standardowych (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const ts = timesFrom(states[0].pool, 0.5, 10);
    const p = surv(30, 0.5, 10);
    const se = Math.sqrt((p * (1 - p)) / ts.length);
    expect(Math.abs(remainAfter(ts, 30) / ts.length - p), `ziarno ${seed}`).toBeLessThan(4 * se);
    // ryzyko dnia 1 i szansa warunkowa: w 4 błędach standardowych
    const h1 = hazard(1, 0.5, 10);
    expect(Math.abs(leftOn(ts, 1) / ts.length - h1)).toBeLessThan(4 * Math.sqrt((h1 * (1 - h1)) / ts.length));
    const n40 = remainAfter(ts, 40);
    const c = chance(40, 10, 0.5, 10);
    expect(Math.abs(1 - remainAfter(ts, 50) / n40 - c)).toBeLessThan(4 * Math.sqrt((c * (1 - c)) / n40));
  }
});

describe('krok 3: suwaki kształtu i mediany', () => {
  it('wzór i tekst dla skrajnych ustawień (bez NaN, zgodnie z surv)', () => {
    for (const ksztalt of [0.3, 0.5, 1, 2, 4]) {
      for (const mediana of [1, 10, 60]) {
        const { states, env } = runSteps(lesson, DEFAULT, { ksztalt, mediana }, ANSWERS);
        const k = idx('rodzina');
        const f = formulasAt(k, states, env)[0];
        expect(f.result.value).toBeCloseTo(surv(40, ksztalt, mediana), 12);
        const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
        expect(text).not.toMatch(/NaN|undefined|Infinity/);
        const trend = ksztalt < 1 ? 'ryzyko maleje' : ksztalt === 1 ? 'ryzyko jest stałe' : 'ryzyko rośnie';
        expect(text).toContain(trend);
      }
    }
  });
  it('kroki po kroku 3 wracają do kształtu 0,5 i mediany 10', () => {
    const { states } = runSteps(lesson, DEFAULT, { ksztalt: 3, mediana: 50 }, ANSWERS);
    expect(states[idx('rodzina') + 1].shape).toBe(3);
    for (const id of ['odpowiedz', 'wiek', 'ksztalt']) {
      expect(states[idx(id) + 1].shape).toBe(0.5);
      expect(states[idx(id) + 1].median).toBe(10);
    }
  });
});

describe('piaskownica', () => {
  const sb = lesson.sandbox as Demo<unknown>;
  const readouts = (params: Record<string, number | boolean>): string[] => {
    const env = makeEnv(DEFAULT, params);
    const st = sb.init(env);
    return (sb.readouts?.(st, env) ?? []).map((r) => `${r.label}: ${r.text}`);
  };
  it('ustawienia domyślne dają te same liczby co kroki', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const ts = timesFrom(states[0].pool, 0.5, 10);
    const r = readouts({});
    const want = `${(Math.round(1000 * remainAfter(ts, 30) / 1000) / 10).toFixed(1).replace('.', ',')}%`;
    expect(r.find((x) => x.startsWith('odsetek pozostałych w dniu 30 — dane'))).toContain(want);
    const f = formulasAt(idx('odpowiedz'), states, env)[3];
    expect(f.result.value).toBeCloseTo(remainAfter(ts, 30) / 1000, 9);
  });
  it('odczyty bez NaN na skrajach i przy przełącznikach', () => {
    for (const ksztalt of [0.3, 1, 4])
      for (const mediana of [1, 60])
        for (const n of [100, 10000])
          for (const [dzien, wiek] of [[1, 0], [90, 90]])
            for (const [wykladniczy, mieszanka, okno] of [[false, false, false], [true, false, true], [false, true, true]]) {
              const lines = readouts({ ksztalt, mediana, n, dzien, wiek, wykladniczy, mieszanka, okno });
              for (const l of lines) expect(l, JSON.stringify({ ksztalt, mediana, n, dzien, wiek })).not.toMatch(/NaN|undefined|Infinity/);
            }
  });
  it('okno 30 dni: mediana z odeszłych jest dużo mniejsza niż prawdziwa, mediana z krzywej — blisko', () => {
    const r = readouts({ okno: true });
    const med = (label: string): number => Number((r.find((x) => x.startsWith(label)) ?? '').split(': ')[1].replace(',', '.').replace(' dnia', ''));
    expect(med('mediana tylko z odeszłych')).toBeLessThan(5);
    expect(Math.abs(med('mediana z krzywej przetrwania') - 10)).toBeLessThan(1.5);
  });
});

describe('pułapki', () => {
  it('pułapka 1: liczby ze specyfikacji w tekście', () => {
    const body = richToPlain(traps[0].body);
    for (const s of ['11,9%', '6,5%', '3,5%', '1,7%', '8,2 dnia', '22,1%']) expect(body, s).toContain(s);
    expect(richToPlain(traps[0].claim)).toContain('12%');
  });
  it('pułapka 1: ryzyko grupy maleje, a ryzyko stałych stoi w miejscu (ziarna 1–12)', () => {
    const demo = traps[0].demo as Demo<{ pool: Float64Array }>;
    for (let seed = 1; seed <= 12; seed++) {
      const env = makeEnv(seed, {});
      const st = demo.init(env);
      const stali: number[] = [];
      const all: number[] = [];
      st.pool.forEach((v, i) => {
        const t = -Math.log(v) * (i % 2 === 0 ? 4 : 60);
        all.push(t);
        if (i % 2 === 1) stali.push(t);
      });
      const hz = (ts: number[], a: number, b: number): number => ts.filter((t) => t > a && t <= b).length / ts.filter((t) => t > a).length;
      expect(hz(all, 0, 1)).toBeGreaterThan(hz(all, 30, 31) * 3);
      const h = hz(stali, 0, 30) / 30;
      expect(Math.abs(hz(stali, 0, 1) - 0.0165)).toBeLessThan(0.02);
      expect(h).toBeGreaterThan(0);
    }
  });
  it('pułapka 2: liczby w tekście', () => {
    const body = richToPlain(traps[1].body);
    for (const s of ['3,8 dnia zamiast 10', '7,2 zamiast 41,6', '30%']) expect(body, s).toContain(s);
    expect(richToPlain(traps[1].claim)).toContain('70%');
  });
  it('pułapka 2: w oknie mediana odeszłych ok. 3,8, mediana z krzywej ok. 10 (ziarna 1–20)', () => {
    const demo = traps[1].demo as Demo<unknown>;
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, { okno: true });
      const st = demo.init(env);
      const text = (demo.readouts?.(st, env) ?? []).map((r) => `${r.label}: ${r.text}`);
      const num = (label: string): number => Number(text.find((x) => x.startsWith(label))!.split(': ')[1].replace(',', '.').replace(' dnia', ''));
      expect(Math.abs(num('mediana czasu wśród odeszłych') - 3.85), `ziarno ${seed}`).toBeLessThan(0.7);
      expect(Math.abs(num('mediana z krzywej przetrwania') - 10), `ziarno ${seed}`).toBeLessThan(1.8);
    }
  });
});

describe('zadania', () => {
  it('z1: 6,25%; pomyłki 25, 50 i 93,75 odrzucone, „6,3%” przyjęte', () => {
    const z1 = task('3.14-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(6.25, 12);
    expect(gradeTask(z1, '6,25%').correct).toBe(true);
    expect(gradeTask(z1, '6,3').correct).toBe(true);
    for (const w of ['25', '50', '93,75', '12,5']) expect(gradeTask(z1, w).correct, w).toBe(false);
    for (const m of z1.mistakes ?? []) expect(Math.abs(m.value - z1.answer)).toBeGreaterThan(z1.tolerance + (m.tolerance ?? z1.tolerance));
  });
  it('z2: 0,70; pomyłki 1, 0,97, 1,90 odrzucone', () => {
    const z2 = task('3.14-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(0.699, 3);
    expect(gradeTask(z2, '0,70').correct).toBe(true);
    expect(gradeTask(z2, '0,7').correct).toBe(true);
    for (const w of ['1', '0,97', '1,9', '0,5']) expect(gradeTask(z2, w).correct, w).toBe(false);
    for (const m of z2.mistakes ?? []) expect(Math.abs(m.value - z2.answer)).toBeGreaterThan(z2.tolerance + (m.tolerance ?? z2.tolerance));
    // recenzja: 0,97 (brak ostatniego dzielenia) nie może dostać komunikatu o kształcie wykładniczym
    expect(String(numericMistake(z2, 0.97)?.message)).toContain('Brakuje ostatniego dzielenia');
    expect(String(numericMistake(z2, 1)?.message)).toContain('kształt rozkładu wykładniczego');
    expect(String(numericMistake(z2, 1.9)?.message)).toContain('zabrakło zewnętrznego ln');
    // przedziały pomyłek rozłączne
    const ms = (z2.mistakes ?? []).map((m) => [m.value - (m.tolerance ?? z2.tolerance), m.value + (m.tolerance ?? z2.tolerance)]).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < ms.length; i++) expect(ms[i][0]).toBeGreaterThan(ms[i - 1][1]);
  });
  /** Niezależnie od model.ts: czas przecięcia poziomu q z krzywą schodkową (interpolacja liniowa w dniu). */
  const crossFrom = (ts: number[], q: number): number => {
    for (let d = 1; d <= 100; d++) {
      const s1 = remainAfter(ts, d) / ts.length;
      if (s1 <= q) {
        const s0 = remainAfter(ts, d - 1) / ts.length;
        return d - 1 + (s0 - q) / (s0 - s1);
      }
    }
    return NaN;
  };
  const z3 = task('3.14-z3') as ManipulationTask;
  const z3Truth = (seed: number): { shape: number; median: number } => {
    const st = z3.demo.init(makeEnv(seed, {})) as { times: Float64Array };
    const ts = Array.from(st.times);
    const median = crossFrom(ts, 0.5);
    const t16 = crossFrom(ts, 0.16);
    return { median, shape: Math.log(Math.log(1 / 0.16) / Math.log(2)) / Math.log(t16 / median) };
  };
  it('z3: warunek prawdziwy dokładnie przy ±0,05 kształtu i ±1 dniu mediany (siatka × 3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const truth = z3Truth(seed);
      for (let k = 6; k <= 80; k++) {
        for (const m of [1, 10, 60, ...[-3, -2, -1, 0, 1, 2, 3].map((d) => Math.floor(truth.median) + d)]) {
          const shape = k / 20;
          const env = makeEnv(seed, { ksztalt: shape, mediana: m });
          const st = z3.demo.init(env);
          const want = Math.abs(Math.round(shape * 100) - 100 * truth.shape) <= 5 + 1e-9 && Math.abs(m - truth.median) <= 1 + 1e-9;
          expect(z3.check(st, env).ok, `${seed}/${shape}/${m}`).toBe(want);
        }
      }
    }
  });
  it('z3: warunek da się spełnić na 200 ziarnach (kształt na siatce 0,05, mediana całkowita)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const truth = z3Truth(seed);
      const shape = Math.round(truth.shape * 20) / 20;
      const m = Math.round(truth.median);
      expect(shape, `ziarno ${seed}`).toBeGreaterThanOrEqual(0.3);
      expect(shape).toBeLessThanOrEqual(4);
      const env = makeEnv(seed, { ksztalt: shape, mediana: m });
      expect(z3.check(z3.demo.init(env), env).ok, `ziarno ${seed}: ${shape}/${m}`).toBe(true);
    }
  });
  it('z4: wszystkie scenariusze mają poprawną opcję z listy', () => {
    const z4 = task('3.14-z4') as MethodTask;
    const ids = new Set(z4.options.map((o) => o.id));
    for (const s of z4.scenarios) expect(ids.has(s.correct)).toBe(true);
    expect(z4.scenarios.length).toBe(5);
  });
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345])
    for (const [ksztalt, mediana] of [[0.5, 10], [0.3, 1], [4, 60], [1, 30]])
      runSteps(lesson, seed, { ksztalt, mediana }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${ksztalt}/${mediana}/${i}`)).toEqual([]));
  const sets: Array<Record<string, number | boolean>> = [{}, { ksztalt: 0.3, mediana: 1 }, { ksztalt: 4, mediana: 60, dzien: 90, wiek: 90 }, { ksztalt: 1, mediana: 30, n: 100, dzien: 1, wiek: 0 }, { n: 10000, wykladniczy: true }, { mieszanka: true, dzien: 5 }, { mieszanka: true, dzien: 90, wiek: 80 }, { okno: true }, { okno: true, dzien: 29, ksztalt: 2, mediana: 5, wykladniczy: true }, { okno: true, dzien: 80, wiek: 60 }];
  for (const p of sets) {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
  }
  const demos: Array<[Demo<unknown>, Record<string, number | boolean>[]]> = [
    [traps[0].demo as Demo<unknown>, [{ mieszanka: true, dzien: 0 }, { mieszanka: true, dzien: 10 }, { mieszanka: true, dzien: 60 }, { mieszanka: false, dzien: 0 }, { mieszanka: false, dzien: 60 }]],
    [traps[1].demo as Demo<unknown>, [{ okno: true }, { okno: false }]],
  ];
  for (const [d, ps] of demos)
    for (const seed of [DEFAULT, 2, 12345])
      for (const p of ps) {
        const env = makeEnv(seed, p);
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${seed}/${JSON.stringify(p)}`)).toEqual([]);
      }
  for (const id of ['3.14-z1', '3.14-z2']) {
    const t = task(id) as NumericTask;
    const e = makeEnv(DEFAULT, {});
    expect(labelProblems(t.demo!.view(t.demo!.init(e), e), AREA.zadania.W, AREA.zadania.H, id)).toEqual([]);
  }
  for (const [ksztalt, mediana] of [[1, 8], [0.3, 1], [4, 60], [0.7, 14]])
    for (const seed of [DEFAULT, 2]) {
      const e3 = makeEnv(seed, { ksztalt, mediana });
      expect(labelProblems(z3demo().view(z3demo().init(e3), e3), AREA.zadania.W, AREA.zadania.H, `z3/${ksztalt}/${mediana}`)).toEqual([]);
    }
  function z3demo(): Demo<unknown> {
    return (task('3.14-z3') as ManipulationTask).demo as Demo<unknown>;
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    step.animate.frame(states[k], states[k + 1], 0.5, env);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of traps) texts.push(t.claim, t.body);
  for (const [id, answers] of [[PREDICT_Q, [100, 125, 240, 301, 500]], [PREDICT_OLD, [5, 15, 25, 50]]] as Array<[string, number[]]>) {
    const k = lesson.steps.findIndex((s) => s.predict?.id === id);
    const p = lesson.steps[k].predict as PredictTask;
    for (const a of answers) texts.push(p.reveal(a, states[k + 1], env).comment);
    texts.push(p.prompt, p.explanation, ...p.hints);
  }
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: kształt z dwoma miejscami, ryzyko dnia w ułamku i procentach, mediana „blisko”, odmiana', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
  expect(why('maszyna')).toContain('połowa odchodzi co 10 dni, bo 0,933 do potęgi 10 = 0,500');
  expect(why('maszyna')).not.toContain('dokładnie');
  expect(what('maszyna')).toContain('Po 30 dniach zostaje');
  expect(what('ryzyko')).toMatch(/Dzień 1: \d+ \/ 1 000 = 0,\d{3} \(\d+,\d%\)\. Dzień 10: \d+ \/ \d+ = 0,\d{3} \(\d+,\d%\)\./);
  expect(what('odpowiedz')).toContain('kształt 0,50');
  for (const p of lesson.steps.map((s) => s.predict).filter((x): x is PredictTask => !!x)) expect(p.prompt).not.toMatch(/kształt[^0-9]{0,20}0,5(?!\d)/);
  expect(traps[1].body).toContain('przecina 50% blisko prawdziwej mediany');
  expect(traps[1].body).not.toContain('tam, gdzie leży prawdziwa mediana');
});
