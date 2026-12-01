import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task, Trap } from '../../src/engine/types';
import lesson, { PREDICT_COUNT, type State } from '../../src/lessons/14.17/lesson';
import {
  ASK_MS, CUT, N_FRAMES, PER, REQUIRED, THRESHOLD, blockMaximaOf, countAbove, expPerMillion, expSigma, generate, histogram, levelOf, longest, perMillion,
  type Recording,
} from '../../src/lessons/14.17/model';
import { PREDICT_RATIO, Z1_ANSWER } from '../../src/lessons/14.17/tasks';
import { fitGpd, returnLevelFromTail, tailExceedanceProbability } from '../../src/stats/extremes';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_COUNT]: 'nie-da-sie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const at = (st: State[], id: string): State => st[idx(id) + 1];

describe('model nagrania', () => {
  it('klatki: suma koszyków i tablicy = liczba klatek, tablica rosnąca i od CUT', () => {
    for (const seed of [1, DEFAULT, 12345]) {
      const rec = generate(N_FRAMES, makeEnv(seed, {}).rng(1), 0.2, 15);
      let total = rec.high.length;
      for (const c of rec.low) total += c;
      expect(total).toBe(N_FRAMES);
      expect(rec.high.every((v, i) => v >= CUT && (i === 0 || v >= rec.high[i - 1]))).toBe(true);
      expect(rec.pos.every((p) => p >= 0 && p < N_FRAMES)).toBe(true);
      const h = histogram(rec);
      expect(h.counts.reduce((a, b) => a + b, 0) + h.beyond).toBe(N_FRAMES);
    }
  });
  it('liczba przycięć ≈ 0,5% (ziarna 1–40: średnio 250 ± 6)', () => {
    let sum = 0;
    for (let seed = 1; seed <= 40; seed++) sum += countAbove(generate(N_FRAMES, makeEnv(seed, {}).rng(1), 0.2, 15), THRESHOLD);
    expect(Math.abs(sum / 40 - 250)).toBeLessThan(6);
  });
  it('maksima z bloków: ręcznie na małym nagraniu', () => {
    const rec: Recording = { n: 20, low: new Array(60).fill(0), high: [31, 40, 55, 70], pos: [12, 3, 13, 7] };
    const rng = new Rng(1);
    const m = blockMaximaOf(rec, 10, rng);
    expect(m.length).toBe(2);
    expect(m[0]).toBe(70);
    expect(m[1]).toBe(55);
  });
});

describe('kroki', () => {
  it('przebieg domyślny: nagranie z historii (kryteria ziarna)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = at(states, 'odpowiedz'), f = s.fit!, b = s.boot!;
    expect(f.xi).toBeGreaterThanOrEqual(0.18);
    expect(f.xi).toBeLessThanOrEqual(0.22);
    expect(f.sigma).toBeGreaterThanOrEqual(14);
    expect(f.sigma).toBeLessThanOrEqual(16);
    expect(f.count).toBeGreaterThanOrEqual(245);
    expect(f.count).toBeLessThanOrEqual(255);
    expect(countAbove(s.rec, ASK_MS)).toBe(0);
    expect(longest(s.rec)).toBeGreaterThanOrEqual(185);
    const pm = perMillion(f, ASK_MS);
    expect(pm).toBeGreaterThan(15);
    expect(pm).toBeLessThan(26);
    expect(b.lower).toBeLessThan(REQUIRED);
    expect(b.upper).toBeGreaterThan(REQUIRED);
    const em = expPerMillion(f, expSigma(s.rec, THRESHOLD), ASK_MS);
    expect(pm / em).toBeGreaterThan(10);
    expect(pm / em).toBeLessThan(20);
    expect(Math.abs(s.gev!.level / levelOf(f, PER)!.level - 1)).toBeLessThan(0.25);
    expect(richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, s, env))).toContain('najpewniej spełnione, ale nie wykazane');
  });
  it('czas: setup i każdy krok < 400 ms (ziarno domyślne)', () => {
    const env = makeEnv(DEFAULT, { tail: 'wykladniczy' });
    let t = performance.now();
    let s = lesson.setup(env);
    expect(performance.now() - t).toBeLessThan(400);
    for (const step of lesson.steps) {
      t = performance.now();
      s = step.apply(s, env);
      expect(performance.now() - t, step.id).toBeLessThan(400);
    }
  });
  it('dopasowanie inną drogą: parametry zgodne z fitGpd i szansa z biblioteki (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const s = at(states, 'gpd'), f = s.fit!;
      const lib = fitGpd(s.rec.high, THRESHOLD);
      expect(f.xi).toBeCloseTo(lib.shape, 3);
      expect(f.sigma).toBeCloseTo(lib.scale, 1);
      let c = 0;
      for (const v of s.rec.high) if (v > THRESHOLD) c++;
      expect(f.count).toBe(c);
      expect(f.rate).toBeCloseTo(c / N_FRAMES, 12);
      const byHand = PER * f.rate * (1 + (f.xi * (ASK_MS - THRESHOLD)) / f.sigma) ** (-1 / f.xi);
      expect(perMillion(f, ASK_MS) / byHand).toBeCloseTo(1, 2);
      expect(perMillion(f, ASK_MS) / (PER * tailExceedanceProbability({ threshold: THRESHOLD, scale: lib.scale, shape: lib.shape, exceedanceRate: f.rate }, ASK_MS))).toBeCloseTo(1, 2);
      for (const N of [10_000, 100_000, PER]) expect(levelOf(f, N)!.level / returnLevelFromTail({ threshold: THRESHOLD, scale: lib.scale, shape: lib.shape, exceedanceRate: f.rate }, N)).toBeCloseTo(1, 2);
    }
  });
  it('średnia nadwyżka liczona pętlą z surowych klatek', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = at(states, 'prog');
    for (const p of s.excess!) {
      let sum = 0, c = 0;
      for (const v of s.rec.high) if (v > p.threshold) { sum += v - p.threshold; c++; }
      expect(p.count).toBe(c);
      expect(p.mean).toBeCloseTo(sum / c, 9);
    }
  });
  it('ziarna 1–20: wzory, zdania zależne od losowania, predykcja', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const kinds = new Set<string>(), p = lesson.steps[idx('brak')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      // pokazane składniki dają pokazany wynik; ogony przełączamy tylko na kilku ziarnach (krok 5 zależy od przełącznika)
      for (const tail of seed <= 3 ? ['pareto', 'wykladniczy', 'dzwon'] : ['wykladniczy']) {
        const { states, env } = runSteps(lesson, seed, { tail }, ANSWERS);
        let found = 0;
        lesson.steps.forEach((step, k) => {
          for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${tail}, ${step.id}`);
          found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
          found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
        });
        expect(found).toBeGreaterThan(5);
        if (tail !== 'wykladniczy') continue;
        // predykcja: tylko „nie da się” trafia, typowa pomyłka zawsze „daleko”
        const st = states[idx('brak') + 1];
        expect(p.reveal('nie-da-sie', st, env).verdict).toBe('trafione');
        expect(p.reveal('zliczenie', st, env).verdict).toBe('daleko');
        expect(p.reveal('zapas', st, env).verdict).toBe('daleko');
        // wniosek zgodny z przedziałem
        const s = states[idx('odpowiedz') + 1], b = s.boot!, pm = perMillion(s.fit!, ASK_MS);
        const text = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, s, env));
        if (b.upper <= REQUIRED) { expect(text).toContain('spełnione: cały przedział leży poniżej'); kinds.add('tak'); }
        else if (b.lower > REQUIRED) { expect(text).toContain('niespełnione: cały przedział leży powyżej'); kinds.add('nie'); }
        else { expect(text).toContain(pm <= REQUIRED ? 'najpewniej spełnione, ale nie wykazane' : 'najpewniej niespełnione, ale nie wykazane'); kinds.add('nie wykazane'); }
        expect(Number.isFinite(b.lower) && Number.isFinite(b.upper) && b.lower <= b.upper).toBe(true);
        expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain(countAbove(states[0].rec, ASK_MS) === 0 ? 'nie ma ani jednej' : 'jest ');
        // słowa o porównaniu ogonów zgodne z liczbami
        const sd = states[idx('dzwon') + 1], f = sd.fit!, r = perMillion(f, ASK_MS) / expPerMillion(f, expSigma(sd.rec, THRESHOLD), ASK_MS);
        const t5 = richToPlain(resolveText(lesson.steps[idx('dzwon')].what, sd, env));
        expect(t5).toContain(r >= 1.5 ? 'za mało' : r <= 1 / 1.5 ? 'za dużo' : 'niewiele inaczej');
      }
    }
    expect(kinds.size).toBeGreaterThanOrEqual(1);
  });
  it('próg: niższy próg daje większą średnią nadwyżkę, a „po co” podaje obie liczby (3 ziarna)', () => {
    for (const seed of [2, DEFAULT, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = at(states, 'prog'), m = (u: number): number => s.excess!.find((p) => p.threshold === u)!.mean;
      expect(m(30)).toBeGreaterThan(m(THRESHOLD));
      const why = richToPlain(resolveText(lesson.steps[idx('prog')].why, s, env));
      expect(why).toContain(`przy 30 ms średnia nadwyżka wynosi ${m(30).toFixed(2).replace('.', ',')} ms`);
      expect(why).not.toContain('maleje');
      // krok 5: „po co” podaje rozjazd ogonów w punkcie pytania z tych samych liczb co porównanie
      const sd = at(states, 'dzwon'), r = perMillion(sd.fit!, ASK_MS) / expPerMillion(sd.fit!, expSigma(sd.rec, THRESHOLD), ASK_MS);
      const why5 = richToPlain(resolveText(lesson.steps[idx('dzwon')].why, sd, env));
      expect(why5).not.toContain('w zakresie nagrania leżą blisko');
      if (r >= 1.5) expect(why5).toContain(`w punkcie ${ASK_MS} ms ${Math.round(r)} razy`);
    }
  });
  it('wzory dla ξ = 0 (ogon wykładniczy) są poprawne i skończone', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = at(states, 'gpd'), zero: State = { ...s, fit: { ...s.fit!, xi: 0 } };
    for (const f of lesson.steps[idx('gpd')].formulas!(zero, env)) {
      expect(Number.isFinite(f.result.value)).toBe(true);
      expectArithmetic(formulaText(f), 'xi = 0');
    }
    const lv = levelOf(zero.fit!, 10_000)!;
    expect(lv.expForm).toBe(true);
    expect(lv.level).toBeCloseTo(THRESHOLD + zero.fit!.sigma * Math.log(zero.fit!.rate * 10_000), 0);
    const six: State = { ...at(states, 'poziom'), fit: zero.fit };
    for (const f of lesson.steps[idx('poziom')].formulas!(six, env)) expectArithmetic(formulaText(f), 'poziom, xi = 0');
  });
});

describe('zadania', () => {
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z1 = task('14.17-z1') as NumericTask, z2 = task('14.17-z2') as NumericTask;
    expect(Z1_ANSWER).toBeCloseTo(26.66, 2); // 4000 / 3,5^4 = 26,656 (Python: 1e6 * 0.004 * 3.5**-4)
    expect(z1.answer).toBeCloseTo(26.7, 1);
    for (const ok of ['26,7', '26,7 na milion', '26,5', '27']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
    for (const bad of ['6664', '0,027', '4000', '0,0000267', '25']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
    expect(z2.answer).toBeCloseTo(254.4, 1); // Python: 60 + 14/0.25 * ((0.004*1e5)**0.25 - 1) = 254,44
    for (const ok of ['254', '254,4', '255', '256 ms']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
    for (const bad of ['310', '145', '144,8', '10000']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
  });
  it('podpowiedzi i błędy: komunikaty pomyłek bez wyniku', () => {
    const z1 = task('14.17-z1') as NumericTask;
    expect(gradeTask(z1, '4000').details.join(' ')).toContain('udział klatek ponad próg');
    for (const m of z1.mistakes!) expect(m.message).not.toContain(z1.answerText);
    const z4 = task('14.17-z4') as FindErrorTask;
    expect(z4.hints[1]).not.toContain('czwarty');
    expect(gradeTask(z4, ['s3', 's4']).correct).toBe(true);
    expect(gradeTask(z4, ['s3']).correct).toBe(false);
    expect(gradeTask(z4, ['s1', 's3', 's4']).correct).toBe(false);
  });
  it('predykcja z zadań: szerokość przedziału maleje ok. √10 razy, pomyłka „10” daleko', () => {
    const z3 = task(PREDICT_RATIO) as PredictTask;
    const env = makeEnv(DEFAULT, {});
    const state = z3.demo!.init(env);
    const ratio = (state as { ratio: number }).ratio;
    expect(ratio).toBeGreaterThanOrEqual(2);
    expect(ratio).toBeLessThanOrEqual(4.5);
    expect(z3.reveal(3, state, env).verdict).toBe('trafione');
    expect(z3.reveal(10, state, env).verdict).toBe('daleko');
    expect(z3.reveal(1, state, env).verdict).not.toBe('trafione');
    // przedział dla większego nagrania jest węższy także na innych ziarnach
    for (const seed of [2, 12345, 7]) {
      const e = makeEnv(seed, {}), st = z3.demo!.init(e) as { widthSmall: number; widthLarge: number };
      expect(st.widthLarge).toBeLessThan(st.widthSmall);
      expect(z3.reveal(3, st, e).verdict, `ziarno ${seed}: odpowiedź zgodna z rachunkiem`).toBe('trafione');
      expect(z3.reveal(10, st, e).verdict, `ziarno ${seed}: nazwana pomyłka`).toBe('daleko');
    }
  });
});

describe('piaskownica', () => {
  const sb = lesson.sandbox as Demo<any>;
  const withParams = (p: Record<string, number | string | boolean>) => makeEnv(DEFAULT, { ...defaultParams(sb.params), ...p });
  it('ustawienia domyślne dają te same liczby co kroki', () => {
    const env = withParams({}), s = sb.init(env);
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const last = at(states, 'poziom');
    expect(s.fit).toEqual(last.fit);
    expect(s.boot.lower).toBe(last.boot!.lower);
    expect(s.boot.upper).toBe(last.boot!.upper);
    expect(s.gev.level).toBe(last.gev!.level);
    const ro = sb.readouts!(s, env).map((r) => r.text).join(' | ');
    expect(ro).toContain(`${String(last.fit!.xi.toFixed(3)).replace('.', ',')}`);
  });
  it('skrajne ustawienia: bez NaN, podpisy w kadrze', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const cases: Array<Record<string, number | string>> = [
      { n: 10_000 }, { n: 1_000_000 }, { n: 10_000, threshold: 120 }, { threshold: 30 }, { ask: 400 }, { ask: 100 }, { xi: 0 }, { xi: 0.5, sigma: 30 }, { sigma: 5 },
      { method: 'bloki' }, { method: 'bloki', n: 10_000, block: 10_000 }, { method: 'bloki', n: 1_000_000, block: 100 }, { tail: 'wykladniczy' }, { tail: 'dzwon' }, { tail: 'dzwon', ask: 400 },
    ];
    for (const c of cases) {
      const env = withParams(c), s = sb.init(env);
      expect(labelProblems(sb.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]);
      for (const r of sb.readouts!(s, env)) expect(`${r.label} ${r.text}`).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it('akcja „Powtórz nagrania”: histogram z linią prawdy, podpisy w kadrze', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const c of [{} as Record<string, string>, { method: 'bloki' }]) {
      const env = withParams(c), s = sb.init(env);
      const gen = sb.actions![0].run(s, env);
      let r = gen.next(), last = s;
      while (!r.done) { last = r.value; r = gen.next(); }
      const end = r.value;
      expect(end.reps.values.length).toBe(end.reps.total);
      expect(end.reps.values.length).toBeGreaterThanOrEqual(30);
      expect(labelProblems(sb.view(end, env), AREA.piaskownica.W, AREA.piaskownica.H, 'powtórzenia')).toEqual([]);
      expect(sb.readouts!(end, env).some((x) => x.label === 'mediana oszacowań')).toBe(true);
      expect(last.reps === null || last.reps.values.length <= end.reps.values.length).toBe(true);
    }
  });
  it('powtórzone nagrania: większość oszacowań blisko prawdy, około połowy poniżej wymagania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = withParams({}), s = sb.init(env);
    const gen = sb.actions![0].run(s, env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const v: number[] = r.value.reps.values, truth: number = r.value.reps.truth;
    expect(truth).toBeCloseTo(20.58, 2);
    const sorted = [...v].sort((a, b) => a - b), med = sorted[v.length >> 1];
    expect(med).toBeGreaterThan(truth * 0.6);
    expect(med).toBeLessThan(truth * 1.4);
    expect(v.filter((x) => x <= REQUIRED).length / v.length).toBeGreaterThan(0.6);
  });
});

describe('sceny i teksty', () => {
  it('podpisy w kadrze: kroki (3 ziarna, 3 ogony), pułapki, zadania', () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const tail of ['pareto', 'wykladniczy', 'dzwon'])
      runSteps(lesson, seed, { tail }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${tail}/${i}`)).toEqual([]));
    for (const trap of lesson.traps as Trap[]) {
      const demo = trap.demo as Demo<any>;
      for (const p of demo.params.length ? demo.params[0].options!.map((o) => ({ [demo.params[0].id]: o.value })) : [{}]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...p });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${JSON.stringify(p)}`)).toEqual([]);
      }
    }
    const z3 = (task(PREDICT_RATIO) as PredictTask).demo as Demo<any>, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z3.view(z3.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
  });
  it('pułapki: ten sam świat co kroki, wnioski prawdziwe przy każdym ziarnie', () => {
    const [missing, whole] = lesson.traps as Trap[], d1 = missing.demo as Demo<any>, d2 = whole.demo as Demo<any>;
    for (const seed of [DEFAULT, 2, 12345, 7]) {
      const env = makeEnv(seed, defaultParams(d2.params)), s1 = d1.init(env), s2 = d2.init(env);
      expect(s1.rec).toEqual(s2.rec);
      const ro = d2.readouts!(s2, makeEnv(seed, { tail: 'dzwon' })).map((r) => `${r.label}: ${r.text}`).join(' | ');
      expect(ro).toContain('dzwon (wszystkie klatki)');
      // dzwon praktycznie 0 przy każdym nagraniu
      expect(ro).toMatch(/dzwon \(wszystkie klatki\): klatek ponad 200 ms na milion: praktycznie 0/);
    }
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect((d1.init(makeEnv(DEFAULT, {})) as { rec: Recording }).rec).toEqual(states[0].rec);
    // reguła trzech i udział nagrań bez klatki: liczby z treści zgadzają się z rachunkiem
    expect(missing.body).toContain(`3 / ${fmtInt(N_FRAMES)} = 0,00006`);
    expect(missing.body).toContain('60 na milion');
    expect(missing.body).toMatch(/ok\. 36% nagrań/);
  });
  it('animacje: ciągłość (brak własnych animacji, silnik przechodzi płynnie)', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    const texts: string[] = [];
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, { tail: 'dzwon' }, ANSWERS);
      texts.push(resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]));
    }
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const p of lesson.steps.flatMap((s) => (s.predict ? [s.predict] : []))) texts.push(p.prompt, p.explanation, ...p.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('terminy nie padają przed wprowadzeniem (krok, w którym są wprowadzone)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const first = (term: string): number => lesson.steps.findIndex((s, k) => `${resolveText(s.what, states[k + 1], env)} ${resolveText(s.why, states[k + 1], env)}`.includes(`[[${term}`));
    expect(first('przekroczenie progu')).toBe(idx('nadwyzki'));
    expect(first('rozkład uogólniony Pareto')).toBe(idx('gpd'));
    expect(first('poziom zwrotu')).toBe(idx('poziom'));
    expect(first('maksimum z bloku')).toBe(idx('poziom'));
    const before = lesson.steps.slice(0, idx('gpd')).map((s, k) => `${resolveText(s.what, states[k + 1], env)} ${resolveText(s.why, states[k + 1], env)}`).join(' ');
    expect(before).not.toMatch(/kształt ogona|Pareto/);
  });
});
