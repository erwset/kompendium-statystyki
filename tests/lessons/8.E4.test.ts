/**
 * Lekcja 8.E4 „Testy Shapiro–Wilka i Lillieforsa” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe: Python (numpy/scipy): W, p, skośność i kwadrat korelacji zestawu A oraz zestawu B (ziarno 1),
 * D ręcznie, zwykłe KS z dopasowaniem, odsetki offline (2 000 prób na ustawienie).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { CardState } from '../../src/engine/testCard';
import { findTerm } from '../../src/content/glossary';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, TableOverlay, Task } from '../../src/engine/types';
import lesson from '../../src/lessons/8.E4/lesson';
import { PREDICT_BIG, PREDICT_QQ } from '../../src/lessons/8.E4/lesson';
import {
  A_LILLIEFORS_P, A_SESSIONS, LILLIEFORS_TABLE_25, N_VALUES, SW_RESAMPLES, WEAK_COUNT, ksCritical, lilliefors, lillieforsOfData, lillieforsWorld, setStats, skewWorlds, wLimit,
  type Data,
} from '../../src/lessons/8.E4/model';
import { fmtPSci } from '../../src/lessons/8.E4/scene';
import { DEFAULTS, N_CHOICES, TRIALS, sandbox, type DemoState } from '../../src/lessons/8.E4/sandbox';
import { CURVE1, D1, X1 } from '../../src/lessons/8.E4/tasks';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

type St = CardState<Data>;
/** scipy: shapiro, skew, kwadrat korelacji (i − 0,375) / (n + 0,25), D ręcznie, zwykłe KS z dopasowaniem. */
const REF_A = { W: 0.9025666280484183, p: 0.02087438639483833, skew: 0.7418465154819613, r2: 0.9124922048337082, D: 0.15646948877071853, ksP: 0.5226 };
/** scipy na zestawie B z ziarna 1 (zrzut danych z aplikacji). */
const REF_B = { W: 0.9944450940317446, p: 5.616159395814476e-13, skew: 0.303867889814128, r2: 0.994516001536327 };
const ANSWERS = { [PREDICT_QQ]: 'b', [PREDICT_BIG]: 'a' };
const plain = (s: string): string => richToPlain(s).replace(/[  ]/g, ' ');
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`.replace(/[  ]/g, ' ');
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const finish = <D,>(gen: Generator<D, D, void>): D => {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
};
const textOf = (id: string, seed = 1, kind: 'what' | 'why' = 'what'): string => {
  const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
  const k = idx(id);
  return plain(resolveText(lesson.steps[k][kind], states[k + 1], env));
};

describe('8.E4: liczby kroków', () => {
  it('zestaw A: W, p, skośność i kwadrat korelacji ze scipy; zestaw B (ziarno 1) ze scipy', () => {
    const { states } = runSteps(lesson, 1, {}, ANSWERS);
    expect(states[0].result.statistic).toBeCloseTo(REF_A.W, 9);
    expect(states[0].result.pValue).toBeCloseTo(REF_A.p, 9);
    const a = setStats((states[0] as St).data.a);
    expect(a.skew).toBeCloseTo(REF_A.skew, 9);
    expect(a.r2).toBeCloseTo(REF_A.r2, 9);
    expect(a.mean).toBeCloseTo(17.1, 9);
    expect(a.sd).toBeCloseTo(1.9026, 4);
    const b = setStats((states[0] as St).data.b);
    expect(b.W).toBeCloseTo(REF_B.W, 9);
    expect(Math.abs(Math.log10(b.p / REF_B.p))).toBeLessThan(1e-6);
    expect(b.skew).toBeCloseTo(REF_B.skew, 9);
    expect(b.r2).toBeCloseTo(REF_B.r2, 9);
  });

  it('przebieg domyślny i inne ziarna: zestaw B zawsze „odrzucony”, ale z małym odchyleniem (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const b = setStats((runSteps(lesson, seed, {}, ANSWERS).states[0] as St).data.b);
      expect(b.p, `ziarno ${seed}`).toBeLessThan(1e-9);
      expect(b.W).toBeGreaterThan(0.99);
      expect(b.skew).toBeGreaterThan(0.2);
      expect(b.skew).toBeLessThan(0.4);
    }
    expect(lesson.defaultSeed).toBe(1);
  });

  it('kwadrat korelacji z innej drogi (pętla po surowych danych) zgadza się z odczytem', () => {
    const xs = [...A_SESSIONS];
    const n = xs.length;
    const z = xs.map((_, i) => {
      // kwantyl dzwonu przez bisekcję dystrybuanty, niezależnie od normalQuantile
      const p = (i + 1 - 0.375) / (n + 0.25);
      let lo = -4;
      let hi = 4;
      for (let k = 0; k < 80; k++) {
        const mid = (lo + hi) / 2;
        const cdf = 0.5 * (1 + erf(mid / Math.SQRT2));
        if (cdf < p) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    });
    const mz = z.reduce((a, b) => a + b, 0) / n;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) {
      sxy += (z[i] - mz) * (xs[i] - mx);
      sxx += (z[i] - mz) ** 2;
      syy += (xs[i] - mx) ** 2;
    }
    expect((sxy * sxy) / (sxx * syy)).toBeCloseTo(REF_A.r2, 6);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const dane = textOf('dane');
    expect(dane).toContain('25 sesji Galerii');
    expect(dane).toContain('Średni czas klatki sesji to 17,1 ms, odchylenie standardowe 1,90 ms');
    expect(dane).toContain('mediana 16,7 ms');
    expect(dane).toContain('Skośność wynosi 0,74');
    expect(dane).toContain('od 19,5 do 20,8 ms');
    const qq = textOf('qq');
    expect(qq).toContain('Sesja nr 22 dostaje poziom 0,856');
    expect(qq).toContain('miejsce 1,06 odchylenia powyżej średniej');
    expect(qq).toContain('4 z 5 najwolniejszych sesji leży nad prostą');
    expect(qq).toContain('z pozostałych 20 sesji pod nią leży 15');
    const sw = textOf('shapiro');
    expect(sw).toContain('Tu kwadrat korelacji wynosi 0,912, a dokładne W = 0,903');
    expect(sw).toContain('Wartość p dla 25 sesji: 0,021.');
    const swiat = textOf('swiat');
    expect(swiat).toContain('Nasze W = 0,903 leży za tą granicą');
    expect(swiat).toContain('wartość p = 0,021');
    expect(swiat).toContain('spada w 5% zestawów');
    const lil = textOf('lilliefors');
    expect(lil).toContain('krzywa normalna o średniej 17,1 ms i odchyleniu 1,90 ms');
    expect(lil).toContain('Największy odstęp jest w 17,8 ms');
    expect(lil).toContain('D = 0,800 − 0,644 = 0,156.');
    expect(lil).toContain('powyżej 0,264, a nasze D dałoby p = 0,52');
    expect(lil).toContain('granica spada do 0,173');
    expect(lil).toContain('p z symulacji wynosi ok. 0,11.');
    const duza = textOf('duza');
    expect(duza).toContain('5 000 sesji Areny');
    expect(duza).toContain('kwadrat korelacji 0,995');
    expect(duza).toContain('skośność wynosi 0,30');
    expect(duza).toContain('W = 0,994 — a p = 5,6 × 10⁻¹³.');
    expect(textOf('odpowiedz')).toContain('W = 0,903, skośność 0,74, p = 0,021 w teście Shapiro–Wilka i ok. 0,11 w teście Lillieforsa');
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const q = plain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('25 sesji z różnym sprzętem');
    expect(q).toContain('p = 0,021');
    expect(q).toContain('p = 5,6 × 10⁻¹³');
  });

  it('wzory: wyniki z pokazanych składników', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const lines = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map(numbersLine);
    expect(lines('dane')[0]).toBe('427,5 / 25 = 17,1');
    expect(lines('qq')[0]).toBe('( 22 − 0,375 ) / ( 25 + 0,25 ) = 0,856');
    expect(lines('qq')[1]).toBe('17,1 + 1,90 × 1,06 = 19,1');
    expect(lines('shapiro')[1]).toMatch(/^0,955 × 0,955 = 0,912$/);
    expect(lines('shapiro')[0]).toMatch(/^\d,\d{3} × \d,\d{3} \/ 86,88 = 0,903$/);
    expect(lines('lilliefors')[0]).toBe('0,800 − 0,644 = 0,156');
    expect(lines('lilliefors')[1]).toMatch(/^2 209 \/ 20 001 = 0,110$/);
    expect(lines('duza')).toEqual(['1 − 0,903 = 0,097', '1 − 0,994 = 0,006']);
    expect(lines('odpowiedz')).toEqual(lines('duza'));
  });

  it('krok „Duża próba” i „Odpowiedź”: wielkość ze skośności, p zestawu B z bieżącego stanu (ziarna 1, 2)', () => {
    for (const seed of [1, 2]) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      const at = (id: string, f: 'what' | 'why'): string => plain(resolveText(lesson.steps[idx(id)][f]!, states[idx(id) + 1], env));
      const pB = fmtPSci(setStats(states[0].data.b).p);
      expect(at('duza', 'what')).toContain('większy i mniejszy równie często');
      const why = at('duza', 'why');
      expect(why).toContain('zestaw A ma skośność 0,74');
      expect(why).toContain('przy 25 sesjach nawet idealny dzwon daje zwykle ok. 0,036');
      expect(why).not.toMatch(/raz(y|a)? mniej/);
      expect(at('odpowiedz', 'why')).toContain(`mimo p = ${pB}:`);
    }
  });

  it('ściąga: odpowiednik symulacyjny mówi o losowaniach, nie tasowaniach', () => {
    const w = lesson.sheet.words.find((x) => x.name === 'odpowiednik symulacyjny')!;
    expect(w.formula).toContain('(liczba losowań + 1)');
    expect(w.formula).not.toContain('tasowań');
  });

  it('karta testu wypełnia się krok po kroku; wartości wierszy mają najwyżej 20 znaków', () => {
    for (const seed of [1, 2]) {
      const { views } = runSteps(lesson, seed, {}, ANSWERS);
      const rows = views.map((v) => (v.overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text));
      const filled = rows.map((r) => r.filter((t) => t !== '…').length);
      for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
      expect(filled[filled.length - 1]).toBe(8);
      for (const t of rows.flat()) expect(t.length, t).toBeLessThanOrEqual(20);
    }
    const last = (runSteps(lesson, 1, {}, ANSWERS).views.at(-1)!.overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    expect(last[0]).toBe('dane normalne?');
    expect(last[1]).toBe('25 sesji Galerii');
    expect(last[2]).toBe('W = 0,903');
    expect(last[4]).toBe('SW 0,021; L 0,11');
    expect(last[6]).toBe('skośność 0,74');
  });

  it('świat W: granica 5% zgadza się z symulacją, symulacja bliska wzorowi (ziarna 1–3)', () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(SW_RESAMPLES);
      expect(Math.abs(sim.pValue - REF_A.p)).toBeLessThan(0.01);
      const lim = wLimit(25);
      const below = sim.values.filter((w) => w <= lim).length / sim.values.length;
      expect(below, `ziarno ${seed}`).toBeGreaterThan(0.03);
      expect(below).toBeLessThan(0.07);
    }
  });
});

describe('8.E4: Lilliefors', () => {
  it('D ręcznie i p zwykłego KS ze scipy; odstęp w 17,8 ms', () => {
    const l = lilliefors(A_SESSIONS);
    expect(l.D).toBeCloseTo(REF_A.D, 9);
    expect(l.at).toBe(17.8);
    expect(l.stair).toBeCloseTo(0.8, 12);
    expect(l.curve).toBeCloseTo(0.6435305112292815, 9);
    const w = lillieforsOfData(A_SESSIONS);
    expect(w.ksP).toBeCloseTo(REF_A.ksP, 3);
    expect(w.ksCrit).toBeCloseTo(0.264, 3);
  });

  it('świat Lillieforsa: granica 5% z tablicy, p ≈ 0,11, stała tekstów zgodna z symulacją', () => {
    const w = lillieforsWorld(25);
    expect(Math.abs(w.crit - LILLIEFORS_TABLE_25)).toBeLessThan(0.003);
    const o = lillieforsOfData(A_SESSIONS);
    expect(Math.abs(o.p - A_LILLIEFORS_P)).toBeLessThan(0.01);
    expect(o.extreme).toBe(Math.round(o.p * (w.fitted.length + 1)) - 1);
    // dopasowana krzywa daje mniejsze D niż krzywa z góry (te same próby)
    const mean = (xs: Float64Array): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(w.fitted)).toBeLessThan(mean(w.fixed));
    expect(ksCritical(25)).toBeGreaterThan(w.crit);
  });
});

describe('8.E4: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji, w tym zestaw A zamiast B)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { zestawB: false }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki (zestaw A i B), piaskownica na skrajach, pułapki', () => {
    for (const seed of [1, 12345]) {
      for (const zestawB of [true, false]) {
        runSteps(lesson, seed, { zestawB }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${zestawB}/${i}`)).toEqual([]));
      }
    }
    for (const n of [10, 5000]) {
      for (const [logSd, weak, shift] of [[0, 0, 0], [0.5, 0.4, 6], [0.1, 0.2, 4]]) {
        const env = makeEnv(1, { ...defaultParams(sandbox.params), n, logSd, weak, shift });
        expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica n=${n} ${logSd}/${weak}/${shift}`)).toEqual([]);
      }
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      const grids = trap.id === '8.E4-t1' ? N_VALUES.map((n) => ({ n })) : [{}];
      for (const g of grids) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...g });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(g)}`)).toEqual([]);
      }
    }
    const z3 = task<ManipulationTask>('8.E4-z3');
    for (const n of N_VALUES) {
      const env = makeEnv(1, { n });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 n=${n}`)).toEqual([]);
    }
  });
});

describe('8.E4: predykcje i zadania', () => {
  it('predykcja 1: „nad prostą z prawej” trafiona, „na prostej” (typowa pomyłka) i „pod prostą” daleko', () => {
    const p = lesson.steps[idx('qq')].predict as PredictTask;
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('qq') + 1];
      expect(p.reveal('b', st, env).verdict).toBe('trafione');
      expect(p.reveal('a', st, env).verdict).toBe('daleko');
      expect(p.reveal('c', st, env).verdict).toBe('daleko');
    }
  });

  it('predykcja 2: zestaw A trafiony, zestaw B (typowa pomyłka) daleko, na każdym ziarnie (1–20)', () => {
    const p = lesson.steps[idx('duza')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('duza') + 1];
      expect(p.reveal('a', st, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(p.reveal('b', st, env).verdict).toBe('daleko');
    }
    expect(plain(p.prompt as string)).toContain('5 000 sesji Areny');
  });

  it('zadanie 1: D = 0,30 w 17 ms, pomyłki 0,155 / 0,198 / 0,563 odrzucone z komunikatem', () => {
    const t = task<NumericTask>('8.E4-z1');
    expect(t.answer).toBeCloseTo(0.3, 12);
    expect(D1).toBeCloseTo(0.3, 12);
    expect(CURVE1).toEqual([0.198, 0.286, 0.389, 0.5, 0.955]);
    expect(X1.length).toBe(5);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([0.155, 0.198, 0.563]);
    expect(gradeTask(t, '0,30').correct).toBe(true);
    expect(gradeTask(t, '0,3').correct).toBe(true);
    for (const w of ['0,155', '0,198', '0,563']) expect(gradeTask(t, w).correct).toBe(false);
    expect(t.prompt).toContain('poziomy 0,198; 0,286; 0,389; 0,500; 0,955');
    expect(t.prompt).toContain('odchylenie standardowe 3,54 ms');
    expect(t.solution.join(' ')).toContain('D = 0,8 − 0,500 = 0,300');
    expect(plain(t.explanation as string)).toContain('ok. 0,344');
    expect(plain(t.explanation as string)).toContain('p ≈ 0,16');
    expect(plain(t.explanation as string)).toContain('p = 0,66');
    expect(plain(t.explanation as string)).toContain('0,563');
  });

  it('zadanie 2: dwa błędne zdania — zamiana testu t na Manna–Whitneya i KS z parametrami z danych', () => {
    const t = task<FindErrorTask>('8.E4-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(t.samples.correct).toEqual(['s2', 's4']);
    expect(t.hints[1]).not.toContain('Mann');
  });

  it('zadanie 3: odpowiedź „1 000 sesji” na kilku ziarnach, fałszywe alarmy testu t blisko 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.E4-z3');
    for (const seed of [1, 2, 3, 12345]) {
      const verdicts = N_VALUES.map((n) => {
        const env = makeEnv(seed, { n });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
      const w = skewWorlds(seed, (k) => makeEnv(seed, {}).rng(k));
      for (const r of w.t) {
        expect(r).toBeGreaterThan(0.01);
        expect(r).toBeLessThan(0.1);
      }
      expect(w.sw[0]).toBeLessThan(0.25);
      expect(w.sw[4]).toBeGreaterThan(0.95);
      for (let j = 1; j < w.sw.length; j++) expect(w.sw[j]).toBeGreaterThanOrEqual(w.sw[j - 1] - 0.08);
      expect(w.sw[2]).toBeLessThan(0.5);
      expect(w.sw[3]).toBeGreaterThan(0.5);
    }
  });

  it('zadanie 4: dobierz metodę — poprawne i błędne przypisanie', () => {
    const t = task<MethodTask>('8.E4-z4');
    expect(t.scenarios.map((s) => s.correct)).toEqual(['z-gory', 'qq-sw', 'bez-testu', 'lilliefors']);
    expect(t.samples.correct).toEqual({ a: 'z-gory', b: 'qq-sw', c: 'bez-testu', d: 'lilliefors' });
    expect(plain(t.scenarios[2].text as string)).toContain('50 000 sesji');
  });
});

describe('8.E4: piaskownica i pułapki', () => {
  it('ustawienia startowe: odczyty bez NaN, W i p jak dla zbliżonych danych; skrajne ustawienia bez NaN', () => {
    expect(DEFAULTS.n).toBe(25);
    const env = makeEnv(1, defaultParams(sandbox.params));
    const out = sandbox.readouts!(sandbox.init(env), env);
    expect(out.length).toBe(7);
    for (const r of out) expect(r.text, r.label).not.toContain('NaN');
    for (const n of N_CHOICES) {
      for (const [logSd, weak, shift] of [[0, 0, 0], [0.5, 0.4, 6], [0, 0.4, 6]]) {
        const e = makeEnv(1, { ...defaultParams(sandbox.params), n, logSd, weak, shift });
        const r = sandbox.readouts!(sandbox.init(e), e);
        for (const x of r) expect(x.text, `${n}/${logSd}/${weak}/${shift} ${x.label}`).not.toContain('NaN');
      }
    }
    // stała próba (wszystkie wartości równe): „—” zamiast liczb
    const flat = makeEnv(1, { ...defaultParams(sandbox.params), logSd: 0, weak: 0, shift: 0 });
    expect(sandbox.readouts!(sandbox.init(flat), flat)[2].text).toBe('—');
  });

  it('akcja „1 000 prób” na zestawie typu B (200 sesji): Shapiro–Wilk odrzuca często, test t ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(1, { ...defaultParams(sandbox.params), n: 200, logSd: 0.1, weak: 0, shift: 0 });
    const end: DemoState = finish(sandbox.actions![0].run(sandbox.init(env), env));
    expect(end.trials!.done).toBe(TRIALS);
    const r = (k: number): number => k / TRIALS;
    expect(r(end.trials!.sw)).toBeGreaterThan(0.2);
    expect(r(end.trials!.sw)).toBeLessThan(0.45);
    expect(r(end.trials!.t)).toBeGreaterThan(0.025);
    expect(r(end.trials!.t)).toBeLessThan(0.09);
  });

  it('pułapka 1: przy 5 000 sesjach Shapiro–Wilk odrzuca prawie zawsze, test t zostaje blisko 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo as Demo<{ sw: number; t: number }>;
    const hi = makeEnv(1, { n: 5000 });
    const s = demo.init(hi);
    expect(s.sw).toBeGreaterThan(0.95);
    expect(s.t).toBeGreaterThan(0.01);
    expect(s.t).toBeLessThan(0.1);
    const lo = makeEnv(1, { n: 20 });
    expect(demo.init(lo).sw).toBeLessThan(0.25);
    // odsetek Shapiro–Wilka z jednym miejscem po przecinku, jak w zadaniu 3 i jak fałszywe alarmy obok
    const sLo = demo.init(lo);
    const swReadout = demo.readouts!(sLo, lo).find((r) => r.label === 'odrzucenia Shapiro–Wilka')!;
    expect(swReadout.text).toMatch(/^\d+,\d%$/);
  });

  it('pułapka 2: dane naprawdę normalne — Lilliefors i Shapiro–Wilk ok. 5%, zwykły KS z dopasowaniem rzadko', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo as Demo<{ done: number; counts: { sw: number; lill: number; ksFit: number } | null }>;
    const env = makeEnv(1, {});
    const end = finish(demo.actions![0].run(demo.init(env), env));
    expect(end.done).toBe(TRIALS);
    const c = end.counts!;
    expect(c.lill / TRIALS).toBeGreaterThan(0.025);
    expect(c.lill / TRIALS).toBeLessThan(0.085);
    expect(c.sw / TRIALS).toBeGreaterThan(0.025);
    expect(c.sw / TRIALS).toBeLessThan(0.085);
    expect(c.ksFit / TRIALS).toBeLessThan(0.02);
  });
});

describe('8.E4: słownik i teksty', () => {
  it('odnośniki [[…]] we wszystkich tekstach trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    });
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'dobierz-metode') for (const sc of t.scenarios) texts.push(sc.text, sc.why);
      if (t.kind === 'znajdz-blad') for (const sg of t.segments) texts.push(sg.why);
    }
    for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('trzy zakładki: ściąga bez C#, wzory słowne, zasady nazewnictwa', () => {
    expect(lesson.sheet.csharp).toBeUndefined();
    for (const w of lesson.sheet.words) expect(w.formula.startsWith('=') || w.formula.startsWith('≈')).toBe(false);
    expect(lesson.sheet.python.length).toBeGreaterThanOrEqual(3);
    expect(lesson.sheet.sql.every((s) => s.code.includes('projekt.stacja.klatki'))).toBe(true);
    expect(WEAK_COUNT).toBe(5);
  });
});

function erf(x: number): number {
  // szereg Taylora wystarcza dla |x| ≤ 3 (miejsca w dzwonie 25 wartości nie wychodzą poza 2)
  let sum = x;
  let term = x;
  for (let k = 1; k < 200; k++) {
    term *= (-x * x) / k;
    sum += term / (2 * k + 1);
  }
  return (2 / Math.sqrt(Math.PI)) * sum;
}
