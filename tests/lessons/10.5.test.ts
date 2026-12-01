import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_FALSE, PREDICT_RATIO, PREDICT_SHAPE, type State } from '../../src/lessons/10.5/lesson';
import { seasonalNaiveForecast } from '../../src/stats/timeseries';
import { generateSeries } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_RATIO]: 1.41, [PREDICT_SHAPE]: 'naiwna', [PREDICT_FALSE]: 0.5 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const flat = (ts: Task[]): Task[] => ts.flatMap((t) => (t.kind === 'studium' ? (t as CaseStudyTask).stages : [t]));
const task = (id: string): Task => flat(lesson.tasks).find((t) => t.id === id)!;
const HIST = [19.2, 18.8, 19.1, 19.5, 20.5, 21.1, 20.7, 19.2, 19.7, 20.4, 20.1, 19.7, 20.2, 21.2, 19.9, 19.0, 19.3, 18.9, 19.4, 20.3, 20.2,
  19.6, 19.6, 19.3, 19.6, 20.4, 20.3, 20.4, 19.0, 19.2, 18.9, 19.2, 19.8, 20.6, 20.2, 19.1, 18.9, 18.7, 19.2, 19.3, 21.0, 21.2];
const POST = [17.4, 17.9, 17.5, 17.8, 18.4, 18.4, 18.7, 17.7, 18.3, 17.7, 18.2, 18.1, 18.9, 18.8];

it('przeliczenie inną drogą: naiwna sezonowa liczona pętlą z surowych danych (jak w numpy)', () => {
  let ss = 0;
  for (let t = 7; t < 42; t++) ss += (HIST[t] - HIST[t - 7]) ** 2;
  const sigma = Math.sqrt(ss / 35);
  expect(ss).toBeCloseTo(14.15, 9);
  let below = 0, total = 0;
  for (let i = 0; i < 14; i++) {
    const f = HIST[35 + (i % 7)], half = 1.959964 * sigma * Math.sqrt(Math.floor(i / 7) + 1);
    if (POST[i] < f - half) below++;
    total += POST[i] - f;
  }
  expect(below).toBe(6);
  expect(total / 14).toBeCloseTo(-1.5, 9);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f4 = formulasAt(idx('pas'), states, env);
  expect(f4[0].result.value).toBeCloseTo(sigma, 9);
});

it('liczby z Pythona (numpy): średnia, wygładzanie z rytmem, model autoregresyjny', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const all = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env))).join('\n');
  for (const s of ['19,76 ms', '±1,42 ms', '21,0 ms', '0,636 ms', '±1,25 ms', '±1,76 ms', '19,703 + (−0,525) = 19,178 ms', '0,569 ms', '±1,11 ms w dniu 42', '±1,40 ms w dniu 55',
    '0,444 × (dziś − średnia)', 'σ 0,381 ms', '±0,75 do ±0,83', '±0,85 × √(liczba dni), po 14 dniach ±3,19', 'dolnej granicy 17,65', 'dolnej granicy 19,75', '±0,82 stale']) expect(all).toContain(s);
});

it('przebieg domyślny (dane stałe): 6 i 11 z 14 poza pasem, świat bez wdrożenia 0, średnie różnice', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('obserwacje'), w = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(w).toContain('poniżej pasa 6 z 14 dni (dni 42, 45, 47, 48, 54 i 55)');
  expect(w).toContain('Pas wygładzania z rytmem: 11 z 14');
  expect(w).toContain('0 z 14 przy pasie naiwnym sezonowym i 0 z 14 przy pasie z rytmem');
  const a = idx('odpowiedz'), ans = richToPlain(resolveText(lesson.steps[a].what, states[a + 1], env));
  expect(ans).toContain('średnio 1,50 ms poniżej prognozy naiwnej sezonowej i 1,56 ms poniżej wygładzania z rytmem');
  expect(ans).toContain('Wszystkie 14 dni są poniżej obu linii prognozy, a poza pasem jest 6 dni (naiwna sezonowa) i 11 (wygładzanie z rytmem)');
  expect(ans).toContain('od 18,89 do 20,78 ms');
  expect(formulasAt(a, states, env)[0].result.text).toBe('−1,50');
  expect(formulasAt(a, states, makeEnv(DEFAULT, { metoda: 'ets', bezZmiany: false }))[0].result.text).toBe('−1,56');
});

describe('poprawki po recenzji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const whatOf = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  const whyOf = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));

  it('krok 8: prognoza średnią — 9 dni poza pasem, same dni pn–pt, bez buildu 0 (pętla z surowych danych)', () => {
    const n = HIST.length, m = HIST.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(HIST.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1)), half = 1.959964 * sd * Math.sqrt(1 + 1 / n);
    const noChange = [18.9, 19.4, 19.0, 19.3, 19.9, 19.9, 20.2, 19.2, 19.8, 19.2, 19.7, 19.6, 20.4, 20.3];
    const out = POST.flatMap((v, i) => (Math.abs(v - m) > half ? [42 + i] : []));
    expect(out.length).toBe(9);
    expect(out.every((d) => d % 7 < 5)).toBe(true);
    expect(noChange.filter((v) => Math.abs(v - m) > half).length).toBe(0);
    const w = whyOf('odpowiedz');
    expect(w).toContain('Prognoza średnią dała tu 9 z 14 dni poza pasem i były to wyłącznie dni od poniedziałku do piątku. Bez buildu dałaby 0 z 14');
    expect(w).not.toContain('z powodu rytmu, nie buildu');
  });

  it('krok 4: pas √tygodni nazwany założeniem; σ błędu dwutygodniowego z historii', () => {
    let ss = 0;
    for (let t = 14; t < 42; t++) ss += (HIST[t] - HIST[t - 14]) ** 2;
    expect(Math.sqrt(ss / 28)).toBeCloseTo(0.6196, 3);
    const w = whyOf('pas');
    expect(w).toContain('σ 0,620 ms, nie więcej niż błąd tygodniowy (0,636 ms)');
    expect(w).toContain('założenie metody, nie prawo');
    expect(whatOf('pas')).toContain('√(numer tygodnia horyzontu)');
    expect((lesson.steps[idx('pas')].predict as PredictTask).explanation).toContain('Czy szereg naprawdę tak się zachowuje, pokaże krok 6.');
  });

  it('krok 7 nie zdradza odpowiedzi zadania z2; brak „pasu”', () => {
    expect(whatOf('obserwacje')).not.toContain('co najmniej 2');
    const texts = lesson.steps.flatMap((s) => [whatOf(s.id), whyOf(s.id)]).concat(lesson.traps.map((t) => t.body), flat(lesson.tasks).map((t) => t.prompt));
    for (const t of texts) expect(t).not.toMatch(/(^|[^\p{L}])pasu([^\p{L}]|$)/u);
  });

  it('mnożniki z kroków 5 i 6 mają wzór słowny zgodny z pokazaną liczbą', () => {
    const fe = formulasAt(idx('wygladzanie'), states, env), last = fe[fe.length - 1];
    const multE = last.expr.find((x) => typeof x !== 'string' && x.label === 'mnożnik horyzontu');
    expect(last.note).toContain('√(1 + 12 × 0,2² + (0,2 + 0,1)²) = √1,57 = 1,253');
    expect(typeof multE !== 'string' && multE?.text).toBe('1,253');
    const fs = formulasAt(idx('ksztalt'), states, env)[1];
    const multA = fs.expr.find((x) => typeof x !== 'string' && x.label === 'mnożnik graniczny');
    expect(fs.note).toContain('√(1 / (1 − 0,444²)) = √(1 / 0,803) = 1,116');
    expect(typeof multA !== 'string' && multA?.text).toBe('1,116');
  });

  it('symulacja: w tygodniu 1 wypada ponad 5% zwykłych dni, w tygodniu 2 prawie żaden', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const rng = makeEnv(3, {}).rng(11);
    let w1 = 0, w2 = 0;
    const worlds = 4000;
    for (let k = 0; k < worlds; k++) {
      const xs = Array.from(generateSeries({ points: 56, level: 20, weeklyAmplitude: 1, noiseSd: 0.5, noiseAutocorrelation: 0.5 }, rng.fork()).value);
      const f = seasonalNaiveForecast(xs.slice(0, 42), 7, 14);
      for (let i = 0; i < 14; i++) {
        const o = xs[42 + i] < f.lower[i] || xs[42 + i] > f.upper[i];
        if (o && i < 7) w1++;
        if (o && i >= 7) w2++;
      }
    }
    expect(w1 / (7 * worlds)).toBeGreaterThan(0.052);
    expect(w2 / (7 * worlds)).toBeLessThan(0.025);
  });
});

it('symulacja światów bez wdrożenia: ok. pół dnia poza pasem, co najmniej 2 dni w ok. 13% (ziarna 1–4)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [1, 2, 3, 4]) {
    const st = runSteps(lesson, seed, {}, ANSWERS).states[idx('obserwacje') + 1];
    const w = st.worlds!;
    expect(w.worlds).toBe(1000);
    expect(w.meanOutside).toBeGreaterThan(0.35);
    expect(w.meanOutside).toBeLessThan(0.7);
    const two = w.counts.slice(2).reduce((x, y) => x + y, 0) / w.worlds;
    expect(two).toBeGreaterThan(0.08);
    expect(two).toBeLessThan(0.18);
    expect(w.counts[0] / w.worlds).toBeGreaterThan(0.6);
  }
});

it('pokazane składniki dają pokazany wynik (3 ziarna, obie metody, świat bez wdrożenia)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{}, { metoda: 'ets', bezZmiany: true }] as Params[]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(8);
    }
  }
  for (const t of flat(lesson.tasks)) for (const h of t.hints) expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
});

it('nazwane pomyłki w predykcjach nigdy nie są „blisko”', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pr = lesson.steps[idx('pas')].predict as PredictTask;
  const ps = lesson.steps[idx('ksztalt')].predict as PredictTask;
  const pf = lesson.steps[idx('obserwacje')].predict as PredictTask;
  for (const seed of [1, 2, 3]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    for (const g of [1, 2]) expect(pr.reveal(g, states[idx('pas') + 1], env).verdict).toBe('daleko');
    expect(pr.reveal(1.41, states[idx('pas') + 1], env).verdict).toBe('trafione');
    expect(ps.reveal('wszystkie', states[idx('ksztalt') + 1], env).verdict).toBe('daleko');
    expect(pf.reveal(0, states[idx('obserwacje') + 1], env).verdict).toBe('daleko');
    expect(pf.reveal(0.5, states[idx('obserwacje') + 1], env).verdict).toBe('trafione');
  }
  const z2 = task('10.5-z2') as PredictTask, env = makeEnv(DEFAULT, {}), st = z2.demo!.init(env);
  expect(z2.reveal(0, st, env).verdict).toBe('daleko');
  expect(z2.reveal(50, st, env).verdict).toBe('daleko');
  expect(z2.reveal(13, st, env).verdict).toBe('trafione');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1a = task('10.5-z1a') as NumericTask, z5 = task('10.5-z5') as NumericTask;
  expect(z1a.answer).toBeCloseTo(18.8597, 3);
  expect(gradeTask(z1a, '18,86 s').correct).toBe(true);
  for (const bad of ['19,43', '18,06']) expect(gradeTask(z1a, bad).correct).toBe(false);
  expect(z5.answer).toBeCloseTo(2.3764, 3);
  expect(gradeTask(z5, '2,38').correct).toBe(true);
  for (const bad of ['4,12', '1,37']) expect(gradeTask(z5, bad).correct).toBe(false);
  expect(gradeTask(task('10.5-z1b') as ChoiceTask, ['sygnal']).correct).toBe(true);
  expect(gradeTask(task('10.5-z4') as FindErrorTask, ['s2', 's3']).correct).toBe(true);
});

describe('podpisy w kadrze', () => {
  it('kroki: 3 ziarna i wszystkie ustawienia przełączników', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const metoda of ['snaive', 'ets']) for (const bezZmiany of [false, true]) {
      runSteps(lesson, DEFAULT, { metoda, bezZmiany }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${metoda}/${bezZmiany}/${i}`)).toEqual([]));
    }
  });
  it('piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    const variants: Params[] = [{}, { historia: 14, horyzont: 28 }, { historia: 84, horyzont: 7 }, { szum: 1.5, pamiec: 0.95, metoda: 'naive' }, { metoda: 'ar', efekt: 1, bezZmiany: true }, { metoda: 'mean', szum: 0.2, poziom: '0.99' }];
    for (const p of variants) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((d) => [d.id, d.default])), ...p });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const [a, b] = d.params;
      for (const va of a.options!.map((o) => o.value)) for (const vb of [false, true]) {
        const env = makeEnv(DEFAULT, { [a.id]: va, [b.id]: vb });
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${va} ${vb}`)).toEqual([]);
      }
    }
    const z2 = task('10.5-z2') as PredictTask, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
  });
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of flat(lesson.tasks)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
  }
  for (const p of lesson.steps.flatMap((s) => (s.predict ? [s.predict] : []))) texts.push(p.prompt, p.explanation, ...p.hints);
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
