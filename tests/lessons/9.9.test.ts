import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, MethodTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_RATE, type State } from '../../src/lessons/9.9/lesson';
import {
  BASE_OPTS, GROUP_A, GROUP_B, RATE_RATIO, SE, SIM_N, coefWithoutOffset, corrected, drawSessions, envRng, logOls, olsLines, poissonFit, poissonFromU, simulateFalseAlarms, twoGroup,
} from '../../src/lessons/9.9/model';
import { sandboxParams } from '../../src/lessons/9.9/sandbox';
import { poissonRegression } from '../../src/stats/models';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RATE]: 'mniej' };
const SEEDS = [DEFAULT, 2, 12345];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const dataOf = (seed: number, o: Partial<typeof BASE_OPTS> = {}) => drawSessions(envRng(makeEnv(seed, {})), { ...BASE_OPTS, ...o });
const plain = (s: string): string => richToPlain(s);

describe('liczby z tablicy (inną drogą)', () => {
  it('tempa, iloraz temp, współczynnik i błąd z poissonRegression na dwóch wierszach tablicy', () => {
    // tablica rozbita na po dwie połowy każdego buildu (te same sumy), bo model z dwoma wierszami i dwoma współczynnikami jest dokładnie dopasowany
    const half = (g: typeof GROUP_A) => [g.cuts / 2, g.cuts / 2], hexp = (g: typeof GROUP_A) => [g.minutes / 2, g.minutes / 2];
    const fit = poissonRegression([[0, 0, 1, 1]], [...half(GROUP_A), ...half(GROUP_B)], { exposure: [...hexp(GROUP_A), ...hexp(GROUP_B)], names: ['build'] });
    expect(Math.exp(fit.coefficients[0])).toBeCloseTo(480 / 2000, 9);
    expect(fit.coefficients[1]).toBeCloseTo(Math.log((600 / 3000) / (480 / 2000)), 9);
    expect(fit.table[1].standardError).toBeCloseTo(0.06124, 5);
    expect(SE).toBeCloseTo(Math.sqrt(1 / 480 + 1 / 600), 12);
    expect(fit.ratios[1].lower).toBeCloseTo(0.739, 3);
    expect(fit.ratios[1].upper).toBeCloseTo(0.94, 3);
    expect(RATE_RATIO).toBeCloseTo(0.8333, 4);
  });
  it('formuły kroków liczą się z surowych liczb (3 ziarna)', () => {
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const f1 = formulasAt(idx('dane'), states, env), f2 = formulasAt(idx('naminute'), states, env), f5 = formulasAt(idx('niepewnosc'), states, env);
      expect(f1[2].result.value).toBeCloseTo((600 / 200) / (480 / 200), 9);
      expect(f2[0].result.value).toBeCloseTo(0.24, 12);
      expect(f2[2].result.value).toBeCloseTo(0.2 / 0.24, 9);
      expect(f5[1].result.value).toBeCloseTo(Math.sqrt(1 / 480 + 1 / 600), 9);
      expect(f5[4].result.value).toBeCloseTo(Math.exp(Math.log(0.2 / 0.24) - 1.96 * Math.sqrt(1 / 480 + 1 / 600)), 9);
      expect(f5[5].result.value).toBeCloseTo(Math.exp(Math.log(0.2 / 0.24) + 1.96 * Math.sqrt(1 / 480 + 1 / 600)), 9);
    }
  });
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(plain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(10);
    }
  });
});

describe('generator sesji', () => {
  it('kwantyl Poissona zgadza się z dystrybuantą; zera, średnia i wariancja', () => {
    expect(poissonFromU(0.001, 3)).toBe(0);
    expect(poissonFromU(0.999999, 3)).toBeGreaterThan(8);
    let s = 0, s2 = 0; const N = 20000;
    for (let i = 0; i < N; i++) { const k = poissonFromU((i + 0.5) / N, 4); s += k; s2 += k * k; }
    expect(s / N).toBeCloseTo(4, 1);
    expect(s2 / N - (s / N) ** 2).toBeCloseTo(4, 1);
  });
  it('wzór zamknięty dla dwóch grup = poissonRegression z czasem obserwacji (3 ziarna)', () => {
    for (const seed of SEEDS) {
      const d = dataOf(seed), g = twoGroup(d), fit = poissonFit(d, true, false);
      expect(g.coef).toBeCloseTo(fit.coefficients[1], 6);
      expect(g.se).toBeCloseTo(fit.table[1].standardError, 6);
      expect(g.dispersion).toBeCloseTo(fit.dispersion, 6);
      expect(coefWithoutOffset(d)).toBeCloseTo(poissonFit(d, false, false).coefficients[1], 6);
    }
  });
  it('te same sesje przy zmianie suwaka: minuty i wylosowane liczby stałe, przycięć tym więcej, im większe tempo', () => {
    const a = dataOf(DEFAULT), b = dataOf(DEFAULT, { ratio: 1.3 }), c = dataOf(DEFAULT, { n: 300 });
    expect(b.minutes).toEqual(a.minutes);
    expect(a.cuts.slice(0, 200)).toEqual(c.cuts.slice(0, 200));
    for (let i = 200; i < 400; i++) expect(b.cuts[i]).toBeGreaterThanOrEqual(a.cuts[i]);
    expect(dataOf(DEFAULT, { medianB: 30 }).cap).toBe(90);
    expect(Math.max(...dataOf(DEFAULT, { medianB: 30 }).minutes)).toBeLessThanOrEqual(90);
  });
  it('twierdzenia o danych krok po kroku na ziarnach 1–20 i 12345', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [...Array.from({ length: 20 }, (_, i) => i + 1), 12345]) {
      const d = dataOf(seed), g = twoGroup(d), o = olsLines(d), hw = dataOf(seed, { hardware: true });
      expect(g.sessionRatio, `${seed}: na sesję więcej`).toBeGreaterThan(1);
      expect(g.ratio, `${seed}: iloraz temp bliski prawdy`).toBeGreaterThan(RATE_RATIO - 4 * g.se);
      expect(g.ratio).toBeLessThan(RATE_RATIO + 4 * g.se);
      expect(g.dispersion, `${seed}: rozproszenie`).toBeGreaterThan(0.7);
      expect(g.dispersion).toBeLessThan(1.4);
      expect(o.sdLong, `${seed}: wachlarz`).toBeGreaterThan(o.sdShort);
      expect(Math.log(g.sessionRatio), `${seed}: współczynnik bez czasu obserwacji dodatni`).toBeGreaterThan(0.05);
      expect(poissonFit(hw, true, false).dispersion, `${seed}: sprzęt pominięty podnosi rozproszenie`).toBeGreaterThan(poissonFit(hw, true, true).dispersion);
      const mean = (b: number) => d.minutes.filter((_, i) => d.build[i] === b).reduce((x, y) => x + y, 0) / d.n;
      expect(mean(1)).toBeGreaterThan(mean(0));
    }
  });
});

describe('piaskownica', () => {
  it('ustawienia domyślne dają te same sesje co kroki; skrajne suwaki bez NaN', () => {
    const env = makeEnv(DEFAULT, defaultParams(sandboxParams)), st = lesson.sandbox.init(env) as { data: ReturnType<typeof dataOf> };
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(st.data).toEqual(states[1].data);
    for (const v of [{ n: 20, mediana: 5, iloraz: 0.5 }, { n: 2000, rozrzut: 2, iloraz: 1.5, mediana: 30 }, { skladnik: false, sprzet: true, poprawka: true, prosta: true }]) {
      const e = makeEnv(DEFAULT, { ...defaultParams(sandboxParams), ...v } as never), d = lesson.sandbox.init(e);
      for (const r of lesson.sandbox.readouts!(d, e)) expect(r.text, `${JSON.stringify(v)}: ${r.label}`).not.toMatch(/NaN|Infinity|undefined/);
    }
  });
});

describe('przebieg domyślny', () => {
  it('ziarno lekcji: iloraz temp z przedziałem poniżej 1, bliski prawdy; sprzęt i pułapki pokazują to, co obiecują', () => {
    const d = dataOf(DEFAULT), g = twoGroup(d), hw = dataOf(DEFAULT, { hardware: true });
    expect(Math.abs(g.ratio - RATE_RATIO)).toBeLessThan(0.03);
    expect(g.upper).toBeLessThan(1);
    expect(g.zeroShare).toBeGreaterThan(0.05);
    expect(g.zeroShare).toBeLessThan(0.15);
    expect(olsLines(d).at(1, 0)).toBeLessThan(0);
    expect(poissonFit(hw, true, false).dispersion).toBeGreaterThan(1.5);
    expect(poissonFit(hw, true, true).dispersion).toBeLessThan(1.1);
    expect(coefWithoutOffset(d)).toBeGreaterThan(0.1);
    const t1 = twoGroup(dataOf(DEFAULT, { ratio: 1, spread: 1 }));
    expect(t1.dispersion).toBeGreaterThan(3);
    expect(t1.upper < 1 || t1.lower > 1, 'test bez poprawki ogłasza różnicę').toBe(true);
    const c = corrected(t1);
    expect(c.lower <= 1 && 1 <= c.upper, 'z poprawką przedział obejmuje 1').toBe(true);
    const t2 = dataOf(DEFAULT, { n: 1000 }), p = poissonFit(t2, true, false).ratios[1].ratio, k1 = logOls(t2, 1).ratio, k01 = logOls(t2, 0.1).ratio;
    expect(k1).toBeGreaterThan(p);
    expect(k01).toBeLessThan(p);
    expect(Math.abs(p - RATE_RATIO)).toBeLessThan(Math.min(Math.abs(k1 - RATE_RATIO), Math.abs(k01 - RATE_RATIO)));
  });
  it('symulacje fałszywych alarmów: bez rozrzutu ok. 5%, z rozrzutem znacznie więcej, z poprawką niedaleko 5%', () => {
    const calm = simulateFalseAlarms(DEFAULT, 0, 300, { ...BASE_OPTS, spread: 0 });
    expect(calm.raw / 300).toBeGreaterThan(0.01);
    expect(calm.raw / 300).toBeLessThan(0.1);
    const wild = simulateFalseAlarms(DEFAULT, 0, 300, { ...BASE_OPTS, spread: 1 });
    expect(wild.raw / 300).toBeGreaterThan(0.25);
    expect(wild.corr / 300).toBeLessThan(0.13);
    expect(wild.corr / 300).toBeGreaterThan(0.02);
    expect(SIM_N).toBe(200);
  });
});

describe('zadania i predykcja kroku', () => {
  it('predykcja kroku 2: „mniej” trafione, każda inna odpowiedź daleko, komentarze bez pustych miejsc', () => {
    const p = lesson.steps[idx('naminute')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), st = states[idx('naminute') + 1];
    expect(p.reveal('mniej', st, env).verdict).toBe('trafione');
    for (const a of ['wiecej', 'tyle', 'brak']) {
      const r = p.reveal(a, st, env);
      expect(r.verdict, a).toBe('daleko');
      expect(plain(r.comment).length).toBeGreaterThan(20);
    }
    expect(plain(p.reveal('wiecej', st, env).comment)).toContain('25%');
  });
  it('z1: klucz 5,0, zaokrąglony wpis przyjęty, pomyłki rozpoznane', () => {
    const z1 = task('9.9-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(25 * Math.exp(-1.427 - 0.182), 9);
    expect(z1.answer).toBeCloseTo(5, 2);
    for (const ok of ['5', '5,0', '5,05']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
    for (const [bad, part] of [['6', 'build'], ['3', 'średnia'], ['0,2', 'tempo']] as const) {
      const g = gradeTask(z1, bad);
      expect(g.correct).toBe(false);
      expect(plain(g.details.join(' ')).toLowerCase()).toContain(part);
    }
    expect(plain(z1.prompt)).toContain('− 1,427 − 0,182 × build');
    expect(plain(z1.hints[1])).toContain('−1,427 − 0,182 = −1,609');
  });
  it('z2: prawda z danych sceny, dodatni trafiony przy ziarnach 1–20, „ujemny” daleko', () => {
    const z2 = task('9.9-z2') as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {}), st = z2.demo!.init(env);
      expect(z2.reveal('dodatni', st, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(z2.reveal('ujemny', st, env).verdict).toBe('daleko');
      expect(z2.reveal('zero', st, env).verdict).toBe('daleko');
    }
    const env = makeEnv(DEFAULT, {}), st = z2.demo!.init(env);
    expect(plain(z2.reveal('ujemny', st, env).comment)).toContain('50%');
    expect(z2.reveal('dodatni', st, env).truthText).toContain('+');
  });
  it('z3 i z4: klucze z uzasadnieniami', () => {
    const z3 = task('9.9-z3') as MethodTask;
    expect(z3.scenarios.map((s) => s.correct)).toEqual(['liniowa', 'logistyczna', 'poisson', 'poprawka']);
    const z4 = task('9.9-z4') as FindErrorTask;
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3', 's4']);
    expect(plain(z4.segments[0].text)).toContain('25%');
  });
});

describe('sceny, animacje, odnośniki', () => {
  it('podpisy w kadrze: kroki (3 ziarna, oba położenia przełączników), piaskownica na skrajach, pułapki, zadanie', () => {
    for (const seed of SEEDS) {
      for (const params of [{}, { prosta: false, sprzet: true }] as Params[]) {
        runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
      }
    }
    const base = defaultParams(sandboxParams);
    const variants: Params[] = [{}, { n: 20 }, { n: 2000, rozrzut: 2 }, { mediana: 5 }, { mediana: 30 }, { iloraz: 0.5 }, { iloraz: 1.5 }, { skladnik: false, prosta: true, sprzet: true, poprawka: true }, { skladnik: false, iloraz: 1 }];
    for (const v of variants) {
      const env = makeEnv(DEFAULT, { ...base, ...v });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(v))).toEqual([]);
    }
    for (const [t, trap] of lesson.traps.entries()) {
      for (const seed of SEEDS) {
        const dp = defaultParams(trap.demo!.params);
        const alts: Array<Record<string, unknown>> = t === 0 ? [{}, { rozrzut: 0 }, { rozrzut: 2, poprawka: true }] : [{}, { k: '0.1' }];
        for (const a of alts) {
          const env = makeEnv(seed, { ...dp, ...a } as never);
          expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${seed}/${JSON.stringify(a)}`)).toEqual([]);
        }
      }
    }
    const z2 = task('9.9-z2') as PredictTask, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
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
  it('odnośniki [[…]] trafiają w słownik (kroki, pułapki, zadania, predykcje)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, (t.watch ?? '') as string);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('teksty kroków: sedno liczb i wariant zależny od losowania', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), t = (id: string) => plain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(t('dane')).toContain('3,0 / 2,4 = 1,25');
    expect(t('naminute')).toContain('0,20 / 0,24 = 0,833');
    expect(t('naminute')).toContain('16,7%');
    expect(t('niepewnosc')).toContain('√(1 / 480 + 1 / 600) = √0,00375 = 0,0612');
    expect(t('niepewnosc')).toContain('−0,1823 − 1,96 × 0,0612 = −0,3023');
    expect(t('niepewnosc')).toContain('od 6% do 26%');
    expect(t('odpowiedz')).toContain('1,25 / 1,50 = 0,833');
    for (const seed of [DEFAULT, 2, 12345, 7]) {
      const r = runSteps(lesson, seed, {}, ANSWERS), what = plain(resolveText(lesson.steps[idx('prosta')].what, r.states[idx('prosta') + 1], r.env));
      expect(what).toMatch(/liczbę ujemną|wartości nieujemne/);
    }
  });
});

it('poprawki recenzji: oba zapytania SQL pomijają sesje o zerowej długości, przedział przy nadmiernej zmienności „za wąski”', () => {
  for (const q of lesson.sheet.sql) expect(q.code, q.title).toContain('AND se.dlugosc_min > 0');
  const whys = lesson.steps.map((s) => (typeof s.why === 'string' ? s.why : '')).join(' ');
  expect(whys).not.toMatch(/zawęża/);
  expect(whys).toContain('jest za wąski');
  expect(lesson.sheet.words.map((w) => w.note ?? '').join(' ')).not.toMatch(/większym wartości/);
});
