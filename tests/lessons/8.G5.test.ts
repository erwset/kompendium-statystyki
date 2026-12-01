/**
 * Lekcja 8.G5 „Testy stacjonarności (ADF, KPSS)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe: numpy/scipy (regresja zmian na poziomie wczoraj, KPSS ze wzorów; docs/specs/8.G5.md, przeliczone w Pythonie).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_ETA } from '../../src/lessons/8.G5/lesson';
import { CELLS, NULL_DOMAIN, cellOf, decide, decideFast, dfTau, drawWorld, nullCdf, nullPdf, walkTauDraw } from '../../src/lessons/8.G5/model';
import { adfTest, kpssTest } from '../../src/stats/htest';
import { Rng } from '../../src/stats/rng';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = {
  a: { gamma: -0.5189991941799365, tau: -4.459208740907384, tau3: -3.757301268060976, eta: 0.17261261463183994, sumS2: 509.99344444439447, longRun: 0.8207096913580215 },
  b: { gamma: -0.03316588471320481, tau: -1.0131402396035094, tau3: -1.0379821249805823, eta: 0.5982642844233973, sumS2: 44261541.677777775, longRun: 20550.90535802469, kpssP: 0.022794155961509 },
  crit: [-3.546394533764406, -2.911939409384601, -2.5936515282964665],
  pTableB: 0.7427, // z 2 000 000 błądzeń (numpy): P(tau ≤ −1,0131)
};
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_ETA]: 'b' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

/** Prosty Dickey–Fuller pętlami z surowych liczb (bez funkcji z lekcji i z biblioteki). */
function dfLoops(y: readonly number[]): { gamma: number; tau: number } {
  const m = y.length - 1;
  let mx = 0;
  let md = 0;
  for (let t = 0; t < m; t++) {
    mx += y[t];
    md += y[t + 1] - y[t];
  }
  mx /= m;
  md /= m;
  let sxx = 0;
  let sxd = 0;
  for (let t = 0; t < m; t++) {
    sxx += (y[t] - mx) ** 2;
    sxd += (y[t] - mx) * (y[t + 1] - y[t]);
  }
  const gamma = sxd / sxx;
  const alpha = md - gamma * mx;
  let rss = 0;
  for (let t = 0; t < m; t++) rss += (y[t + 1] - y[t] - alpha - gamma * y[t]) ** 2;
  return { gamma, tau: gamma / Math.sqrt(rss / (m - 2) / sxx) };
}

/** η KPSS pętlami: narastające sumy, wariancja długookresowa z wagami Bartletta. */
function kpssLoops(y: readonly number[], lags: number): { eta: number; sumS2: number; longRun: number } {
  const n = y.length;
  let mu = 0;
  for (const v of y) mu += v;
  mu /= n;
  let s = 0;
  let sumS2 = 0;
  let lr = 0;
  const e = y.map((v) => v - mu);
  for (let t = 0; t < n; t++) {
    s += e[t];
    sumS2 += s * s;
    lr += e[t] * e[t];
  }
  for (let l = 1; l <= lags; l++) {
    let c = 0;
    for (let t = l; t < n; t++) c += e[t] * e[t - l];
    lr += 2 * (1 - l / (lags + 1)) * c;
  }
  lr /= n;
  return { eta: sumS2 / (n * n * lr), sumS2, longRun: lr };
}

describe('8.G5: liczby kroków', () => {
  it('ADF i KPSS = numpy, przeliczenie pętlą z surowych danych (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const { a, b } = states[0].data;
      for (const [y, ref] of [[a, REF.a], [b, REF.b]] as const) {
        const df = dfLoops(y);
        expect(df.gamma).toBeCloseTo(ref.gamma, 9);
        expect(df.tau).toBeCloseTo(ref.tau, 9);
        expect(adfTest(y, { lags: 0 }).statistic).toBeCloseTo(ref.tau, 9);
        expect(adfTest(y).statistic).toBeCloseTo(ref.tau3, 9);
        const kp = kpssLoops(y, 11);
        expect(kp.eta).toBeCloseTo(ref.eta, 9);
        expect(kp.sumS2).toBeCloseTo(ref.sumS2, 4);
        expect(kp.longRun).toBeCloseTo(ref.longRun, 6);
        expect(kpssTest(y).statistic).toBeCloseTo(ref.eta, 9);
      }
      expect(states[0].result.statistic).toBeCloseTo(REF.b.tau, 9);
      expect(states[0].result.pValue).toBeGreaterThan(REF.pTableB - 0.01);
      expect(states[0].result.pValue).toBeLessThan(REF.pTableB + 0.01);
      expect(kpssTest(b).pValue).toBeCloseTo(REF.b.kpssP, 9);
      expect(adfTest(a, { lags: 0 }).details!.critical).toEqual(REF.crit.map((v) => expect.closeTo(v, 9)));
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('zjechała z 393 do 244');
    expect(text('dane')).toContain('średnia 20,06 ms');
    expect(text('adf')).toContain('A: γ = −0,519');
    expect(text('adf')).toContain('około 52% wychylenia');
    expect(text('adf')).toContain('B: γ = −0,033');
    expect(text('adf')).toContain('−0,519 / 0,1164 = −4,46');
    expect(text('adf')).toContain('−0,033 / 0,0327 = −1,01');
    expect(text('adf')).toContain('granica 5% to −2,91');
    expect(text('adf')).toContain('A −3,76 i B −1,04');
    expect(text('kpss')).toContain('A 0,173, B 0,598');
    expect(text('swiat')).toContain('tau B = −1,01');
    expect(text('swiat')).toContain('w 74% przypadków, więc wartość p = 0,74');
    expect(text('swiat')).toContain('p < 0,001');
    expect(text('swiat')).toContain('1% −3,55, 5% −2,91, 10% −2,59');
    expect(text('swiat')).toContain('10% 0,347, 5% 0,463, 2,5% 0,574, 1% 0,739');
    expect(text('swiat')).toContain('p > 0,10');
    expect(text('swiat')).toContain('p ≈ 0,02');
    expect(text('odpowiedz')).toContain('tau −4,46, η 0,173');
    expect(text('odpowiedz')).toContain('tau −1,01, η 0,598');
    // poprawki po recenzji
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('wokół 20,06 ms;');
    expect(text('swiat')).toContain('na prawo od jej szczytu: błądzący szereg daje tau tak samo albo bardziej ujemne w 74%');
    expect(text('efekt')).toContain('(−1 × (−0,519) = 0,519)');
    expect(text('efekt')).toContain('(−1 × (−0,033) = 0,033)');
    expect(text('kpss')).toContain('wariancja długookresowa A wynosi 1,6188, a B 9,3420: u B pamięć jest tak długa, że wariancja długookresowa jest 9,3 raza większa od zwykłej');
    expect(text('kpss')).toContain('to ta sama suma skumulowana (cumulative sum)');
    expect(text('odpowiedz')).toContain('ADF nie odrzuca i KPSS odrzuca — brak stałego poziomu: szereg błądzi albo ma trend lub skok poziomu');
    expect(text('odpowiedz')).toContain('oba odrzucają — sprzeczne sygnały');
    expect(text('odpowiedz')).toContain('nie ma stałego poziomu: błądzi albo dryfuje');
    expect(text('odpowiedz')).not.toMatch(/\) błądzi:/);
    const kpssF = lesson.steps[idx('kpss')].formulas!(states[idx('kpss') + 1], env);
    expect(kpssF[0].expr.some((t) => typeof t !== 'string' && t.label === 'wariancja długookresowa (w rozrzutach dnia do kwadratu)')).toBe(true);
  });

  it('tabela 2 × 2: trend i skok trafiają w „brak stałego poziomu”, pole „oba” to sprzeczne sygnały', () => {
    expect(CELLS[cellOf(false, true)].name).toBe('brak stałego poziomu (błądzenie, trend albo skok)');
    expect(CELLS[cellOf(true, true)].name).toBe('sprzeczne sygnały: obejrzyj wykres');
    const sheetWords = lesson.sheet.words.map((w) => `${w.name} = ${w.formula}`).join('\n');
    expect(sheetWords).toContain('ADF nie i KPSS odrzuca → brak stałego poziomu (błądzenie, trend albo skok); oba odrzucają → sprzeczne sygnały, obejrzyj wykres');
    expect(sheetWords).toContain('(liczba błądzeń + 1)');
    expect(sheetWords).not.toContain('tasowań');
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = views.at(-1)!.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((l) => l.text) : []));
    expect(texts).toContain('sprzeczne');
    expect(texts).not.toContain('trend / skok');
  });

  it('predykcja: B trafione, nazwana pomyłka A zawsze daleko (ziarna 1–20)', () => {
    const p = lesson.steps[idx('kpss')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_ETA);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('kpss') + 1];
      expect(p.reveal('b', s, env).verdict).toBe('trafione');
      expect(p.reveal('a', s, env).verdict).toBe('daleko');
      expect(p.reveal('rowno', s, env).verdict).toBe('daleko');
      expect(richToPlain(p.reveal('a', s, env).comment)).toContain('0,173');
    }
  });

  it('karta wypełnia się krok po kroku; symulacja błądzeń bliska tablicy', () => {
    const { views, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const seed of [DEFAULT, 2, 3, 12345]) {
      const run = runSteps(lesson, seed, {}, ANSWERS);
      const sim = run.states.at(-1)!.sim!;
      expect(sim.values.length).toBe(5000);
      expect(sim.observed).toBeCloseTo(REF.b.tau, 9);
      expect(Math.abs(sim.pValue - run.states[0].result.pValue)).toBeLessThan(0.04);
    }
    expect(states.at(-1)!.sim!.pValue).toBeGreaterThan(0.7);
  });
});

describe('8.G5: świat bez efektu i szybkie obliczenia', () => {
  it('tablica świata bez efektu: gęstość całkuje się do 1, kwantyle = tablica MacKinnona', () => {
    let area = 0;
    const [lo, hi] = NULL_DOMAIN;
    const N = 4000;
    for (let i = 0; i < N; i++) area += nullPdf(lo + ((i + 0.5) * (hi - lo)) / N) * ((hi - lo) / N);
    expect(area).toBeCloseTo(1, 2);
    expect(nullCdf(REF.crit[0])).toBeGreaterThan(0.007);
    expect(nullCdf(REF.crit[0])).toBeLessThan(0.013);
    expect(nullCdf(REF.crit[1])).toBeGreaterThan(0.044);
    expect(nullCdf(REF.crit[1])).toBeLessThan(0.056);
    expect(nullCdf(REF.crit[2])).toBeGreaterThan(0.09);
    expect(nullCdf(REF.crit[2])).toBeLessThan(0.11);
    expect(nullCdf(REF.a.tau)).toBeLessThan(0.001);
    expect(nullCdf(-1)).toBeGreaterThan(0.72);
  });

  it('dfTau = adfTest bez opóźnień; wersja szybka = biblioteka (decyzje i miary)', () => {
    const rng = new Rng(2026);
    let bad = 0;
    for (let i = 0; i < 60; i++) {
      const walk = new Float64Array(60);
      for (let t = 1; t < walk.length; t++) walk[t] = walk[t - 1] + rng.normal();
      expect(dfTau(walk)).toBeCloseTo(adfTest(walk, { lags: 0 }).statistic, 9);
      for (const n of [30, 60, 200]) {
        for (const version of ['c', 'ct'] as const) {
          const y = drawWorld({ n, memory: [0, 0.5, 0.9, 1][i % 4], trend: (i % 3) * 0.02, step: (i % 5) * 0.5 }, rng.fork());
          const slow = decide(y, version);
          const fast = decideFast(y, version);
          if (slow.adfRejects !== fast.adfRejects || slow.kpssRejects !== fast.kpssRejects) bad++;
        }
      }
    }
    expect(bad).toBe(0);
    expect(walkTauDraw(60)(new Rng(1))).toBeTypeOf('number');
  });
});

describe('8.G5: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    for (const over of [{}, { n: 30 }, { n: 500, memory: 1, trend: 0.05, step: 3, version: 'ct' }, { memory: 0, version: 'ct' }, { n: 500, memory: 0.95, trend: 0 }] as Params[]) {
      const env = makeEnv(DEFAULT, { ...base, ...over });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      for (const memory of [0.5, 0.8, 0.9]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), memory });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${memory}`)).toEqual([]);
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: Demo<unknown> }).demo;
      if (!demo) continue;
      for (const trend of [0, 0.01, 0.02, 0.03, 0.05]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), trend });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id} ${trend}`)).toEqual([]);
      }
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    let animated = 0;
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      animated++;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animated).toBe(3);
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('obraz: szeregi do kroku KPSS, oś η od świata bez efektu, tabela 2 × 2 w odpowiedzi', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const ids = (i: number): string[] => views[i].actors.map((a) => a.id);
    expect(ids(1)).toContain('a-line');
    expect(ids(2)).toContain('sa-fit');
    expect(ids(3)).toContain('ka-fill');
    expect(ids(3)).not.toContain('sa-fit');
    expect(ids(4)).toContain('eta-os');
    expect(ids(4)).not.toContain('a-line');
    expect(ids(4)).toContain('null-curve');
    expect(ids(8)).toContain('tab-podpisy');
    expect(ids(8)).toContain('tab-stacjonarny');
    const labels = (views[8].actors.find((a) => a.id === 'tab-podpisy') as { items: Array<{ key: string; text: string }> }).items;
    expect(labels.find((l) => l.key === 'm-stacjonarny')!.text).toBe('A');
    expect(labels.find((l) => l.key === 'm-bladzi')!.text).toBe('B');
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    for (const id of ['szereg stacjonarny', 'szereg błądzący', 'test adf', 'test kpss']) expect(findTerm(id), id).toBeDefined();
  });
});

describe('8.G5: zadania, pułapka i piaskownica', () => {
  it('zadanie 1: γ = −0,5, pomyłki −0,83 / 0,5 / −5', () => {
    const t = task<NumericTask>('8.G5-z1');
    expect(t.answer).toBeCloseTo(-0.5, 12);
    expect(t.tolerance).toBe(0.02);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([-0.83, 0.5, -5]);
    expect(gradeTask(t, '−0,5').correct).toBe(true);
    expect(gradeTask(t, '-0,50').correct).toBe(true);
    expect(gradeTask(t, '−0,83').correct).toBe(false);
    expect(gradeTask(t, '0,5').correct).toBe(false);
    expect(gradeTask(t, '−5').correct).toBe(false);
    expect(gradeTask(t, '−0,508').correct).toBe(true); // odchylenia od średniej wszystkich 7 dni dają wynik w tolerancji (zob. specyfikację)
    expect(t.solution.join(' ')).toContain('−5 / 10 = −0,5');
    expect(t.hints[0]).toContain('jest ich 6');
  });

  it('zadanie 2: błędne s1 i s3, poprawne s2 i s4', () => {
    const t = task<{ segments: Array<{ id: string; isError: boolean; text: string }> }>('8.G5-z2');
    expect(t.segments.map((s) => s.isError)).toEqual([true, false, true, false]);
    expect(t.segments[0].text).toContain('p = 0,74');
    expect(t.segments[1].text).toContain('p ≈ 0,02');
    expect(t.segments[3].text).toContain('p < 0,001');
    expect(t.segments[3].text).toContain('p > 0,10');
    expect(t.segments[1].text).toContain('razem: liczba graczy nie ma stałego poziomu.');
    expect((t as unknown as { context: string }).context).toContain('Wdrożenie weszło po pierwszych 30 dniach.');
  });

  it('zadanie 3: brak odrzucenia nie nazywa się „błądzi”', () => {
    const t = task<ManipulationTask>('8.G5-z3');
    expect(t.prompt).toContain('nie odrzuca błądzenia, choć szereg nie błądzi.');
    expect(t.prompt).not.toContain('mówi „błądzi”');
    const env = makeEnv(DEFAULT, defaultParams(t.demo.params));
    expect(t.demo.readouts!(t.demo.init(env), env)[0].label).toBe('ADF nie odrzuca błądzenia');
    expect(t.demo.intro).toContain('słupek pokazuje odsetek: ADF nie odrzuca błądzenia.');
  });

  it('zadanie 3: odpowiedź 0,02 na kilku ziarnach; odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.G5-z3');
    for (const seed of [DEFAULT, 2, 7, 12345]) {
      const verdicts = [0, 0.01, 0.02, 0.03, 0.05].map((trend) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), trend });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const rates = [0, 0.01, 0.02, 0.03, 0.05].map((trend) => {
      const env = makeEnv(DEFAULT, { ...defaultParams(t.demo.params), trend });
      const r = t.demo.readouts!(t.demo.init(env), env);
      return { adf: r[0].value!, kpss: r[1].value! };
    });
    const near = (v: number, ref: number): void => {
      expect(v).toBeGreaterThan(ref - 0.07);
      expect(v).toBeLessThan(ref + 0.07);
    };
    [0.32, 0.45, 0.69, 0.87, 0.985].forEach((ref, k) => near(rates[k].adf, ref)); // numpy, 1 500 światów
    [0.03, 0.115, 0.395, 0.73, 0.985].forEach((ref, k) => near(rates[k].kpss, ref));
  });

  it('pułapka 1: im dłuższa pamięć stacjonarnego szeregu, tym częściej ADF nie odrzuca (ziarna 1 i 2)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo as Demo<{ worlds: { done: number; adfRejects: number } | null }>;
    for (const seed of [DEFAULT, 2]) {
      const miss = [0.5, 0.8, 0.9].map((memory) => {
        const env = makeEnv(seed, { memory });
        const run = demo.actions![0].run(demo.init(env), env);
        let step = run.next();
        while (!step.done) step = run.next();
        const w = step.value.worlds!;
        expect(w.done).toBe(1000);
        return 1 - w.adfRejects / w.done;
      });
      expect(miss[0], `ziarno ${seed}`).toBeGreaterThan(0.2);
      expect(miss[0]).toBeLessThan(0.45);
      expect(miss[1]).toBeGreaterThan(0.65);
      expect(miss[1]).toBeLessThan(0.85);
      expect(miss[2]).toBeGreaterThan(0.8);
      expect(miss[2]).toBeLessThan(0.95);
      expect(miss[0]).toBeLessThan(miss[1]);
      expect(miss[1]).toBeLessThan(miss[2]);
    }
  });

  it('piaskownica: błądzenie i szereg stacjonarny w odczytach; akcja 1 000 szeregów', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox as Demo<{ worlds: { done: number; adfRejects: number; kpssRejects: number } | null }>;
    const base = defaultParams(sb.params);
    const run = (over: Params) => {
      const env = makeEnv(DEFAULT, { ...base, ...over });
      const it = sb.actions![0].run(sb.init(env), env);
      let step = it.next();
      while (!step.done) step = it.next();
      return step.value.worlds!;
    };
    const stat = run({});
    expect(stat.done).toBe(1000);
    expect(stat.adfRejects / 1000).toBeGreaterThan(0.55);
    expect(stat.kpssRejects / 1000).toBeLessThan(0.08);
    const walk = run({ memory: 1 });
    expect(walk.adfRejects / 1000).toBeLessThan(0.12);
    expect(walk.kpssRejects / 1000).toBeGreaterThan(0.3); // przy 60 dniach i 11 opóźnieniach KPSS też jest słaby (ok. 42%)
    expect(walk.kpssRejects / 1000).toBeLessThan(0.6);
    const env = makeEnv(DEFAULT, base);
    const labels = sb.readouts!(sb.init(env), env).map((r) => r.label);
    expect(labels).toContain('pole tabeli 2 × 2');
  });

  it('ściąga bez C#; SQL w odwróconych apostrofach; Python podaje wydruki', () => {
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/);
    expect(lesson.sheet.sql![0].code).toContain('`projekt.stacja.sesje`');
    expect(lesson.sheet.sql![0].code).toContain('COUNT(DISTINCT uzytkownik)');
    expect(lesson.sheet.python!.map((p) => p.note ?? '').join(' ')).toContain('`-0.033 0.0327 -1.01`');
    expect(lesson.sheet.python!.map((p) => p.note ?? '').join(' ')).toContain('`0.598`');
    expect(lesson.sheet.words.every((w) => !/^[=≈]/.test(w.formula))).toBe(true);
  });
});
