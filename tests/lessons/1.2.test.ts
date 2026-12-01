/**
 * Lekcja 1.2 „Mediana i percentyle” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (własny percentyl jak numpy, bez model.ts).
 *   3. Wzory kroków przeliczone z surowych danych stanu; „pokazane składniki dają pokazany wynik”.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; przebieg domyślny.
 *   5. Predykcje, zadania, pułapki; animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtFixed, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { Demo, FormulaTerm, FindErrorTask, LiveFormula, NumericTask, OrderTask, Params, PredictTask } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PARAM_N, PREDICT_P90, PREDICT_P99, type State } from '../../src/lessons/1.2/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DATA = [15, 13, 17, 41, 14, 16, 12, 18, 15, 22, 16, 19, 13, 24, 17, 15, 34, 14, 20, 18];
const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);
/** Percentyl jak numpy (method="linear"), napisany od nowa. */
function pct(xs: ArrayLike<number>, p: number): number {
  const s = sorted(xs);
  const h = ((s.length - 1) * p) / 100;
  const k = Math.floor(h);
  return k + 1 >= s.length ? s[k] : s[k] + (h - k) * (s[k + 1] - s[k]);
}
const shown = (t: string): number => parseNumber(t) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const plain = (t: string): string => richToPlain(t);

function evalShown(f: LiveFormula): number | null {
  const toks = f.expr;
  if (toks.some((t) => typeof t === 'string' && !['(', ')', '+', '−', '×', '/'].includes(t) && !/^\d+$/.test(t))) return null;
  let k = 0;
  const factor = (): number => {
    const t = toks[k++];
    if (t === '(') {
      const v = sum();
      k++;
      return v;
    }
    return typeof t === 'string' ? Number(t) : shown((t as FormulaTerm).text);
  };
  const product = (): number => {
    let v = factor();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * factor() : v / factor();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + product() : v - product();
    return v;
  };
  return sum();
}

function expectShownConsistent(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  if (v === null) return;
  const d = decimals(f.result.text);
  const rounded = Math.round(v * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;
  expect(Math.abs(rounded - shown(f.result.text)), `${where}: „${f.result.label}” z pokazanych liczb = ${v}, pokazano ${f.result.text}`).toBeLessThan(1e-9);
}

const formulasAt = (run: ReturnType<typeof runSteps<State>>, id: string): LiveFormula[] => lesson.steps[stepIndex(id) - 1].formulas?.(run.states[stepIndex(id)], run.env) ?? [];

/** Pas środkowych 90% (5. i 95. percentyl), zaokrąglony do 0,1 jak na ekranie. */
const band = (xs: ArrayLike<number>): [number, number] => [Math.round(pct(xs, 5) * 10) / 10, Math.round(pct(xs, 95) * 10) / 10];

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.2: liczby ze specyfikacji', () => {
  it('suma 373, średnia 18,65; mediana 16,5; p25 14,75; p75 19,25; p90 25; p95 34,35; p99 39,67', () => {
    expect(DATA.reduce((a, v) => a + v, 0)).toBe(373);
    expect(pct(DATA, 50)).toBeCloseTo(16.5, 9);
    expect(pct(DATA, 25)).toBeCloseTo(14.75, 9);
    expect(pct(DATA, 75)).toBeCloseTo(19.25, 9);
    expect(pct(DATA, 90)).toBeCloseTo(25, 9);
    expect(pct(DATA, 95)).toBeCloseTo(34.35, 9);
    expect(pct(DATA, 99)).toBeCloseTo(39.67, 9);
    const run = runSteps(lesson, SEEDS[0]);
    const r = (id: string, k: number): number => formulasAt(run, id)[k].result.value;
    expect(r('zapis', 0)).toBeCloseTo(18.65, 9);
    expect(r('mediana', 0)).toBe(10.5);
    expect(r('mediana', 1)).toBeCloseTo(16.5, 9);
    expect(r('p90', 0)).toBeCloseTo(18.1, 9);
    expect(r('p90', 1)).toBeCloseTo(25, 9);
    expect(r('kwartyle', 0)).toBeCloseTo(5.75, 9);
    expect(r('kwartyle', 1)).toBeCloseTo(14.75, 9);
    expect(r('kwartyle', 2)).toBeCloseTo(15.25, 9);
    expect(r('kwartyle', 3)).toBeCloseTo(19.25, 9);
    expect(r('p95', 0)).toBeCloseTo(19.05, 9);
    expect(r('p95', 1)).toBeCloseTo(34.35, 9);
    expect(r('p95', 2)).toBeCloseTo(1, 9);
    expect(lesson.title).toBe('Jak długo trwa klatka w najgorszych chwilach?');
    const q = plain(resolveText(lesson.question, run.states[0], run.env));
    expect(q).toContain('Średnia wychodzi 18,65 ms');
  });

  it('pułapka 1: interpolacja 25, najbliższe miejsce 24, PERCENTILE.EXC 33; przy medianie różnica najwyżej 0,5', () => {
    const demo = lesson.traps[0].demo!;
    const at = (p: number) => demo.readouts!(demo.init(makeEnv(1, { p })), makeEnv(1, {}));
    expect(at(90).slice(0, 3).map((x) => x.value)).toEqual([expect.closeTo(25, 9), 24, expect.closeTo(33, 9)]);
    expect(at(50)[3].value!).toBeLessThanOrEqual(0.5);
    expect(at(99)[2].value).toBeUndefined(); // EXC poza szeregiem
    for (let p = 1; p <= 99; p++) for (const x of at(p)) expect(x.text, `p ${p}`).not.toMatch(/NaN/);
  });

  it('pułapka 2: p95 A ≈ 19,3, B ≈ 38; prawdziwe p95 całości różni się od obu średnich o ponad 1 ms przy każdym ustawieniu', () => {
    const demo = lesson.traps[1].demo!;
    for (const nB of demo.params[0].values!) {
      const r = demo.readouts!(demo.init(makeEnv(1, { nB })), makeEnv(1, {}));
      const [a, b, avg, w, all] = r.map((x) => x.value!);
      expect(a).toBeCloseTo(19.3, 1);
      expect(b).toBeGreaterThan(37.5);
      expect(avg).toBeCloseTo((a + b) / 2, 2);
      expect(Math.abs(all - avg), `nB ${nB}`).toBeGreaterThan(1);
      expect(Math.abs(all - w), `nB ${nB}`).toBeGreaterThan(1);
    }
  });
});

// ───────────────────────────── wzory kroków i losowanie ─────────────────────────────

describe('lekcja 1.2: wzory kroków z surowych danych stanu', () => {
  it('kroki 7 i 8 na ziarnach lekcji: p99 z próbki, pasy chmur, iloraz', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const st = run.states[stepIndex('p99')];
      const f = formulasAt(run, 'p99');
      expect(f[0].result.value).toBeCloseTo(49.51, 9);
      expect(f[1].result.value).toBeCloseTo(pct(st.sample, 99), 9);
      expect(f[2].result.value).toBeCloseTo(0.5, 9);
      const cl = run.states[stepIndex('powtorki')].clouds!.small;
      expect(cl.medians.length).toBe(200);
      const fb = formulasAt(run, 'powtorki');
      const [m0, m1] = band(cl.medians);
      const [h0, h1] = band(cl.highs);
      expect(fb[0].result.value).toBeCloseTo(m1 - m0, 9);
      expect(fb[1].result.value).toBeCloseTo(h1 - h0, 9);
      expect(fb).toHaveLength(3);
      expect(fb.some((f) => f.result.label.startsWith('ile razy'))).toBe(false);
      expect(fb[2].result.value).toBe(1000);
      const s = sorted(st.sample);
      const why7 = plain(resolveText(lesson.steps[stepIndex('p99') - 1].why, st, run.env));
      expect(why7).toContain(`byle żaden nie przekroczył ${fmtFixed(s[48], 1)} ms`);
      const what8 = plain(resolveText(lesson.steps[stepIndex('powtorki') - 1].what, run.states[stepIndex('powtorki')], run.env));
      expect(what8).toContain('W środkowych 90% losowań mediana wypada między');
      expect(what8).not.toContain('skaczą');
    }
  });

  it('krok 6: warunek „byle nie dłuższe niż” z przedostatniego pomiaru; predykcja przed krokiem 4 bez słowa „percentyl”', () => {
    const run = runSteps(lesson, SEEDS[0]);
    const why6 = plain(resolveText(lesson.steps[stepIndex('p95') - 1].why, run.states[stepIndex('p95')], run.env));
    expect(why6).toContain(`byle nie dłuższe niż ${sorted(DATA)[18]} ms`);
    const p90 = lesson.steps.find((x) => x.predict?.id === PREDICT_P90)!.predict!;
    expect(p90.explanation).not.toMatch(/percentyl/i);
  });

  it('piaskownica: przepis „najbliższe miejsce” pokazuje jedną wartość bez interpolacji; wstęp każe ustawić p99', () => {
    const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), metoda: 'nearest' });
    const r = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    expect(r.some((x) => x.label === 'dwie sąsiednie wartości' || x.label === 'ułamek miejsca')).toBe(false);
    const k = Math.ceil((DATA.length * 90) / 100);
    const one = r.find((x) => x.label === `wartość z miejsca ${k}`)!;
    expect(one.text).toBe(`${sorted(DATA)[k - 1]} ms (bez interpolacji)`);
    expect(lesson.sandbox.intro).toContain('ustaw p99');
  });

  it('pokazane składniki dają pokazany wynik: kroki na ziarnach 1–20 (oba przełączniki), działania w tekstach', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const n of ['50', '1000']) {
        const run = runSteps(lesson, seed, { [PARAM_N]: n });
        lesson.steps.forEach((step, i) => {
          const st = run.states[i + 1];
          for (const f of step.formulas?.(st, run.env) ?? []) expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
          found += expectArithmetic(plain(resolveText(step.what, st, run.env)), `ziarno ${seed}, krok ${step.id}: Co robimy`);
          found += expectArithmetic(plain(resolveText(step.why, st, run.env)), `ziarno ${seed}, krok ${step.id}: Po co`);
        });
      }
    }
    expect(found).toBeGreaterThan(0);
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica, pułapki i scena zadania: wzory zgodne na siatce ustawień, odczyty bez NaN', () => {
    const sb: Params[] = [1, 50, 90, 99].flatMap((p) => [10, 20, 2000].flatMap((n) => ['lekcja', 'generator'].flatMap((zrodlo) => ['interp', 'nearest', 'exc'].map((metoda) => ({ p, n, zrodlo, metoda })))));
    const demos: Array<{ name: string; demo: Demo<unknown>; settings: Params[] }> = [
      { name: 'piaskownica', demo: lesson.sandbox, settings: sb },
      { name: 'pułapka 1', demo: lesson.traps[0].demo!, settings: [1, 25, 50, 90, 95, 99].map((p) => ({ p })) },
      { name: 'pułapka 2', demo: lesson.traps[1].demo!, settings: [50, 100, 200, 500].map((nB) => ({ nB })) },
      { name: 'zadanie 5', demo: (lesson.tasks.find((t) => t.id === '1.2-z5') as PredictTask).demo!, settings: [{}] },
    ];
    for (const { name, demo, settings } of demos) {
      for (const seed of [SEEDS[0], 2]) {
        for (const over of settings) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), ...over });
          const s = demo.init(env);
          for (const f of demo.formulas?.(s, env) ?? []) expectShownConsistent(f, `${name}, ziarno ${seed}, ${JSON.stringify(over)}`);
          for (const r of demo.readouts?.(s, env) ?? []) expect(r.text, `${name} ${JSON.stringify(over)}`).not.toMatch(/NaN|undefined/);
        }
      }
    }
    // piaskownica: odczyt percentyla z surowych pomiarów
    const env = makeEnv(3, { ...defaultParams(lesson.sandbox.params), p: 90, n: 200, zrodlo: 'generator' });
    const s = lesson.sandbox.init(env) as { values: Float64Array };
    expect(lesson.sandbox.readouts!(s, env).find((r) => r.strong)!.value).toBeCloseTo(pct(s.values, 90), 9);
  }, LESSON_TEST_TIMEOUT);

  it('twierdzenia zależne od losowania, 12 ziaren: p99 przy 50 ma za sobą jeden pomiar; pas p99 kilka razy szerszy od pasa median; przy 1000 węższy', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = runSteps(lesson, seed);
      const st = run.states[stepIndex('powtorki')];
      const s = sorted(st.sample);
      const p99 = pct(s, 99);
      expect(s.filter((v) => v > p99).length, `ziarno ${seed}`).toBe(1);
      const [m0, m1] = band(st.clouds!.small.medians);
      const [h0, h1] = band(st.clouds!.small.highs);
      const [b0, b1] = band(st.clouds!.big.highs);
      expect((h1 - h0) / (m1 - m0), `ziarno ${seed}`).toBeGreaterThan(5);
      expect((h1 - h0) / (m1 - m0), `ziarno ${seed}`).toBeLessThan(12);
      expect(b1 - b0, `ziarno ${seed}`).toBeLessThan((h1 - h0) / 2);
      expect(m0).toBeGreaterThan(14.8);
      expect(m1).toBeLessThan(17.3);
      const z5 = lesson.tasks.find((t) => t.id === '1.2-z5') as PredictTask;
      const env = makeEnv(seed, {});
      expect(z5.reveal('ponad', z5.demo!.init(env), env).verdict, `zadanie 5, ziarno ${seed}`).toBe('trafione');
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

describe('lekcja 1.2: predykcje i zadania', () => {
  const run = runSteps(lesson, SEEDS[0]);
  const predict = (id: string): PredictTask => lesson.steps.find((s) => s.predict?.id === id)!.predict!;
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('krok 4: „między 18. a 19.” trafione, „pod 18.” blisko z diagnozą; krok 7: 0,5 trafione, 1 blisko', () => {
    const p = predict(PREDICT_P90);
    expect(p.input.type === 'choice' && p.input.options.map((o) => o.text)).toEqual(['pod 17. słupkiem', 'pod 18. słupkiem', 'między 18. a 19. słupkiem', 'pod 19. słupkiem']);
    expect(p.reveal('miedzy', null, run.env).verdict).toBe('trafione');
    expect(plain(p.reveal('pod', null, run.env).comment)).toContain('90% z 20 to 18');
    const q = predict(PREDICT_P99);
    const st = run.states[stepIndex('p99')];
    expect(q.reveal(0.5, st, run.env).verdict).toBe('trafione');
    expect(q.reveal(1, st, run.env).verdict).toBe('blisko');
    expect(q.reveal(3, st, run.env).verdict).toBe('daleko');
  });

  it('zadania 1 i 3: klucze 34 i 17, pomyłki 33, 43, 38 oraz 31 i 18,56', () => {
    const z1 = task<NumericTask>('1.2-z1');
    const z3 = task<NumericTask>('1.2-z3');
    const w = [26, 31, 22, 58, 24, 27, 29, 21, 33, 25, 28, 43, 22, 26, 24, 30, 27, 23, 29, 25];
    expect(z1.answer).toBeCloseTo(pct(w, 90), 9);
    expect(z1.answer).toBeCloseTo(34, 9);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([33, 43, 38]); // specyfikacja pisze 37,5, ale (33 + 43) / 2 = 38
    expect(z3.answer).toBe(17);
    expect(z3.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([31, 18.56]);
    expect(gradeTask(z1, '34 ms').correct).toBe(true);
    expect(gradeTask(z1, '33').correct).toBe(false);
    expect(gradeTask(z3, '17').correct).toBe(true);
    expect(gradeTask(z3, '18,6').correct).toBe(false);
  });

  it('zadania 2, 4, 6: poprawna opcja, kolejność, błędny fragment s2 (ok. 18% minut)', () => {
    const z2 = lesson.tasks.find((t) => t.id === '1.2-z2') as Extract<(typeof lesson.tasks)[number], { kind: 'wybor' }>;
    expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['maks']);
    for (const o of z2.options.filter((x) => !x.correct)) expect(o.why.startsWith('Kusi, bo'), o.id).toBe(true);
    expect(task<OrderTask>('1.2-z4').items.map((i) => i.id)).toEqual(['szereg', 'miejsce', 'calkowite', 'ulamek', 'sprawdz']);
    const z6 = task<FindErrorTask>('1.2-z6');
    expect(z6.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2']);
    expect(z6.segments[1].why).toContain('ok. 18% minut');
    expect(z6.segments[2].text).toContain('p90 = 38 min');
  });

  it('zadania: trzy podpowiedzi, trzecia z rachunkiem, pierwsza bez wyniku; treści i podpowiedzi bez zależności od ziarna', () => {
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      if (t.kind !== 'znajdz-blad') expect(expectArithmetic(plain(t.hints[2]), `${t.id}: podpowiedź 3`), t.id).toBeGreaterThan(0);
      expect(plain(t.hints[0]), t.id).not.toMatch(/= \d/);
      expect(typeof t.prompt, t.id).toBe('string');
    }
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('lekcja 1.2: animacje, podpisy, słownik', () => {
  it('t = 0 to obraz sprzed kroku, t = 1 po kroku; bez skoków aktorów; klatka poniżej 8 ms', () => {
    for (const n of ['50', '1000']) {
      const { states, env, views } = runSteps(lesson, SEEDS[0], { [PARAM_N]: n });
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        expect(step.animate.frame(states[k], states[k + 1], 0, env), step.id).toEqual(views[k]);
        expect(step.animate.frame(states[k], states[k + 1], 1, env), step.id).toEqual(views[k + 1]);
        step.animate.frame(states[k], states[k + 1], 0.5, env);
        const t0 = performance.now();
        for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
        expect((performance.now() - t0) / 19, `${step.id}: czas klatki`).toBeLessThan(8);
      });
    }
    expect(animationContinuityProblems(lesson, SEEDS[0])).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, piaskownica, pułapki, zadanie 5', () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      for (const n of ['50', '1000']) {
        const { views } = runSteps(lesson, seed, { [PARAM_N]: n });
        views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}, ${n}`)));
      }
      for (const over of <Params[]>[{}, { zrodlo: 'generator', n: 10, p: 99, metoda: 'exc' }, { zrodlo: 'generator', n: 2000, p: 1 }, { p: 50 }, { p: 99, metoda: 'nearest' }, { zrodlo: 'generator', n: 50, p: 95 }]) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        const st = lesson.sandbox.init(env);
        problems.push(...labelProblems(lesson.sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(over)}`));
      }
    }
    const trapSettings: Params[][] = [[1, 10, 25, 50, 75, 90, 95, 99].map((p) => ({ p })), [50, 100, 200, 500].map((nB) => ({ nB }))];
    lesson.traps.forEach((t, k) => {
      for (const over of trapSettings[k]) {
        const env = makeEnv(1, { ...defaultParams(t.demo!.params), ...over });
        problems.push(...labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(over)}`));
      }
    });
    const z5 = lesson.tasks.find((t) => t.id === '1.2-z5') as PredictTask;
    for (const seed of SEEDS) {
      const env = makeEnv(seed, {});
      problems.push(...labelProblems(z5.demo!.view(z5.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `zadanie 5, ziarno ${seed}`));
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica: akcja 200 powtórzeń kończy się pełnymi chmurami', () => {
    const env = makeEnv(SEEDS[0], { ...defaultParams(lesson.sandbox.params), n: 50, p: 99 });
    const gen = lesson.sandbox.actions![0].run(lesson.sandbox.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const s = r.value as { clouds: { medians: Float64Array; highs: Float64Array } };
    expect(s.clouds.medians.length).toBe(200);
    expect(labelProblems(lesson.sandbox.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, 'chmury')).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.2', () => {
    const texts: string[] = [];
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    }
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints, ...('context' in t && t.context ? [t.context] : []));
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(3);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['mediana', 'percentyl', 'kwartyl', 'kwantyl']) expect(findTerm(id)?.lessons, id).toContain('1.2');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 1.2: przebieg domyślny', () => {
  it('ziarno domyślne: widoczna drabinka p99, pasy jak w specyfikacji (p99 ok. 22–33, mediany ok. 15,4–16,8, przy 1000 ok. 26–30), iloraz 6–11', () => {
    const run = runSteps(lesson, lesson.defaultSeed!);
    const st = run.states[stepIndex('powtorki')];
    const s = sorted(st.sample);
    expect(s[49] - s[48]).toBeGreaterThan(1);
    const [m0, m1] = band(st.clouds!.small.medians);
    const [h0, h1] = band(st.clouds!.small.highs);
    const [b0, b1] = band(st.clouds!.big.highs);
    expect(h0).toBeGreaterThan(21.5);
    expect(h0).toBeLessThan(22.5);
    expect(h1).toBeGreaterThan(31.5);
    expect(h1).toBeLessThan(33.5);
    expect(m0).toBeCloseTo(15.4, 1);
    expect(m1).toBeCloseTo(16.8, 1);
    expect(b0).toBeGreaterThan(25.8);
    expect(b1).toBeLessThan(30.2);
    const ratio = (h1 - h0) / (m1 - m0);
    expect(ratio).toBeGreaterThan(6);
    expect(ratio).toBeLessThan(11);
    const z5 = lesson.tasks.find((t) => t.id === '1.2-z5') as PredictTask;
    const env = makeEnv(lesson.defaultSeed!, {});
    const tr = z5.demo!.formulas!(z5.demo!.init(env), env)[2].result.value;
    expect(tr).toBeGreaterThan(6);
    expect(tr).toBeLessThan(11);
  }, LESSON_TEST_TIMEOUT);
});

