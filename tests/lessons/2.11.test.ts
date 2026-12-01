/**
 * Lekcja 2.11 „Wielkości ciągłe: gęstość” — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Dane i zliczenia przeliczone inną drogą (losowanie wprost z Rng, zliczanie pętlą).
 *   3. Liczby z krzywej zgodne z wartościami ze scipy (specyfikacja, sekcja „Dane”).
 *   4. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20, działania w tekstach.
 *   5. Klucze odpowiedzi, manipulacja na siatce ustawień, predykcje.
 *   6. Twierdzenia zależne od losowania na wielu ziarnach; przebieg domyślny.
 *   7. Animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask, numericMistake } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, FormulaTerm, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_NARROW, type State } from '../../src/lessons/2.11/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const stepAt = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const shown = (t: string): number => parseNumber(t)!;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const plain = (id: string, f: 'what' | 'why', states: State[], env: ReturnType<typeof makeEnv>): string =>
  richToPlain(resolveText(lesson.steps[stepAt(id) - 1][f], states[stepAt(id)], env));

/** Klatki wprost: e^(ln 20 + 0,25 × z) z tego samego strumienia (inna droga niż model.ts). */
function frames(seed: number, stream: number, n = 10_000): number[] {
  const r = makeEnv(seed, {}).rng(stream);
  return Array.from({ length: n }, () => Math.exp(Math.log(20) + 0.25 * r.normal()));
}
const count = (xs: ArrayLike<number>, a: number, b: number): number => {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] >= a && xs[i] < b) c++;
  return c;
};

/** Wartość wzoru z liczb NA EKRANIE: + − × /, nawiasy. */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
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
  function sum(): number {
    let v = product();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + product() : v - product();
    return v;
  }
  return sum();
}
function expectFormula(f: LiveFormula, where: string): void {
  const d = decimals(f.result.text);
  expect(Math.abs(evalShown(f) - shown(f.result.text)), `${where}: ${f.result.label}`).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
}
const labelsOf = (spec: SceneSpec): string[] => spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((i) => i.text) : []));

// ───────────────────────────── dane ─────────────────────────────

describe('lekcja 2.11: dane i zliczenia przeliczone inną drogą', () => {
  for (const seed of [DEFAULT, 2, 7]) {
    it(`ziarno ${seed}: klatki z generatora, liczby nad słupkami i części`, () => {
      const { states, views, env } = runSteps(lesson, seed);
      const ref = frames(seed, 1);
      const s = states[0] as State;
      expect(s.frames.length).toBe(10_000);
      for (let i = 0; i < 50; i++) expect(s.frames[i]).toBeCloseTo(ref[i], 9);
      const counts = [5, 10, 15, 20, 25, 30, 35, 40].map((a) => count(ref, a, a + 5));
      expect(labelsOf(views[stepAt('koszyki')]).filter((t) => /^\d/.test(t)).map(shown)).toEqual(counts.filter((c) => c > 0));
      const out = 10_000 - counts.reduce((a, c) => a + c, 0);
      expect(labelsOf(views[stepAt('koszyki')])).toContain(`poza osią: ${out} ${out === 1 ? 'klatka' : out % 10 >= 2 && out % 10 <= 4 && (out % 100 < 12 || out % 100 > 14) ? 'klatki' : 'klatek'}`);
      // krok 2: część = liczba / 10 000
      expect(plain('czesci', 'what', states as State[], env)).toContain(`${String(counts[2]).replace(/\B(?=(\d{3})+$)/g, ' ')} / 10 000 = ${(counts[2] / 10_000).toFixed(4).replace('.', ',')}`);
      // krok 3: koszyki przy 20 ms
      const f = lesson.steps[stepAt('wezsze') - 1].formulas!(states[stepAt('wezsze')], env);
      expect(f.slice(0, 3).map((x) => x.result.value)).toEqual([[17.5, 22.5], [19.5, 20.5], [19.875, 20.125]].map(([a, b]) => count(ref, a, b) / 10_000));
      // krok 6: w oknie ±0,005 ms
      expect(labelsOf(views[stepAt('punkt')])).toContain(`klatek w oknie: ${count(ref, 19.995, 20.005)}`);
    });
  }
});

// ───────────────────────────── krzywa = scipy ─────────────────────────────

describe('lekcja 2.11: liczby z krzywej zgodne ze scipy (lognorm(s=0.25, scale=20))', () => {
  // wartości wzorcowe policzone w Pythonie (scipy.stats.lognorm)
  it('pola, wysokości i klucze zadań', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const f5 = lesson.steps[stepAt('pole') - 1].formulas!(states[stepAt('pole')], env);
    expect(f5[1].result.text).toBe('0,3751'); // 15–20 ms: 0,37508
    const f6 = lesson.steps[stepAt('punkt') - 1].formulas!(states[stepAt('punkt')], env);
    expect(f6.map((f) => f.result.text)).toEqual(['0,0798', '0,00798', '0,000798']);
    expect(f6[2].note).toContain('0,0797, 0,0080 i 0,0008');
    const f7 = lesson.steps[stepAt('odpowiedz') - 1].formulas!(states[stepAt('odpowiedz')], env);
    expect(f7[0].result.text).toBe('79,8');
    expect(plain('punkt', 'why', states as State[], env)).toContain('z szansą ok. 0,8%');
    const trap = lesson.traps[1].demo!;
    const st = trap.init(makeEnv(DEFAULT, {}));
    expect(trap.readouts!(st, makeEnv(DEFAULT, {})).slice(0, 2).map((r) => r.text)).toEqual(['0,375', '0,314']);
    expect(lesson.traps[2].body).toContain('ok. 0,080 na ms kontra 0,022 na ms');
    expect(lesson.traps[2].body).toContain('ok. 0,420 wszystkich klatek');
    expect(task<ManipulationTask>('2.11-z1-zaznacz').explanation).toContain('ok. 0,497');
    expect(task<ManipulationTask>('2.11-z1-zaznacz').explanation).toContain('tylko 0,3%');
    expect(task<NumericTask>('2.11-z2-okienko').answer).toBeCloseTo(143, 9);
    expect(task<FindErrorTask>('2.11-z4-raport').segments[1].text).toContain('ok. 5,6 raza');
    expect(lesson.title).toBe('Jaka jest szansa klatki dokładnie 20 ms?');
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('ma wysokość 0,08');
  });
});

// ───────────────────────────── wzory i działania ─────────────────────────────

describe('lekcja 2.11: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: wzory kroków, piaskownicy, pułapek i zadań; działania w tekstach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let arith = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        for (const f of step.formulas?.(s, env) ?? []) expectFormula(f, `ziarno ${seed}, krok ${step.id}`);
        for (const t of [step.what, step.why]) arith += expectArithmetic(richToPlain(resolveText(t, s, env)), `ziarno ${seed}, krok ${step.id}`);
      });
      const demos: Array<[string, Demo<unknown>]> = [
        ['piaskownica', lesson.sandbox],
        ...lesson.traps.map((t) => [t.id, t.demo!] as [string, Demo<unknown>]),
        ...lesson.tasks.filter((t) => 'demo' in t && t.demo).map((t) => [t.id, (t as PredictTask).demo!] as [string, Demo<unknown>]),
      ];
      for (const [where, demo] of demos) {
        const e = makeEnv(seed, defaultParams(demo.params));
        for (const f of demo.formulas?.(demo.init(e), e) ?? []) expectFormula(f, `ziarno ${seed}, ${where}`);
      }
    }
    for (const t of lesson.traps) arith += expectArithmetic(richToPlain(t.body), t.id);
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) arith += expectArithmetic(richToPlain(h), t.id);
    expect(arith).toBeGreaterThan(60);
  });

  it('piaskownica: wzory na skrajnych ustawieniach (ms i s, wąski i pusty przedział)', () => {
    for (const p of [{}, { jednostka: 's' }, { a: 20, b: 20 }, { a: 45, b: 5, jednostka: 's' }, { klatki: 100, a: 19.5, b: 20.5 }, { nierowne: true, os: 'czesc' }] as Params[]) {
      const e = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...p });
      for (const f of lesson.sandbox.formulas!(lesson.sandbox.init(e), e)) expectFormula(f, JSON.stringify(p));
    }
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 2.11: zadania', () => {
  it('zadanie 1: status prawdziwy na siatce ustawień (oba porządki suwaków)', () => {
    const t = task<ManipulationTask>('2.11-z1-zaznacz');
    const grid = Array.from({ length: 161 }, (_, k) => 5 + k * 0.25);
    const nearA = grid.filter((v) => v >= 8 && v <= 12);
    const nearB = grid.filter((v) => v >= 18 && v <= 22);
    const pairs: Array<[number, number]> = [];
    for (const a of nearA) for (const b of grid) pairs.push([a, b], [b, a]);
    for (const b of nearB) for (const a of grid) pairs.push([a, b]);
    for (const [a, b] of pairs) {
      const env = makeEnv(DEFAULT, { a, b });
      const r = gradeManipulation(t, t.demo.init(env), env);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      expect(r.ok, `${a}, ${b}`).toBe(Math.abs(lo - 10) <= 0.25 && Math.abs(hi - 20) <= 0.25);
      expect(richToPlain(r.status)).toMatch(/^zaznaczono \[[\d,]+; [\d,]+\] ms, pole 0,\d{4}\./);
      if (lo === hi) expect(richToPlain(r.status)).toContain('punkt ma pole zero');
    }
  });

  it('zadanie 2: klucz 143 i rozpoznane pomyłki', () => {
    const t = task<NumericTask>('2.11-z2-okienko');
    for (const ok of ['143', '140', '147 klatek']) expect(gradeTask(t, ok).correct, ok).toBe(true);
    for (const bad of ['0', '0,0143', '1,43', '14,3', '1430']) expect(gradeTask(t, bad).correct, bad).toBe(false);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1e4) / 1e4)).toEqual([0.0143, 0, 1.43, 14.3]);
  });

  it('zadanie 3 i 4: klucze ze specyfikacji', () => {
    const c = task<ChoiceTask>('2.11-z3-punkt');
    expect(c.options.filter((o) => o.correct).map((o) => o.text)[0]).toContain('Zero');
    expect(c.prompt).toContain('16,667 ms');
    expect(gradeTask(c, ['a']).correct).toBe(true);
    for (const o of c.options.filter((x) => !x.correct)) expect(o.why.startsWith('Kusi, bo'), o.id).toBe(true);
    const f = task<FindErrorTask>('2.11-z4-raport');
    expect(f.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
  });

  it('zadanie 5: rachunek 797, liczba z danych blisko rachunku (20 ziaren), werdykty', () => {
    const t = task<PredictTask>('2.11-z5-zwezony');
    expect(t.samples.correct).toBe(797);
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {});
      const st = t.demo!.init(env) as { frames: Float64Array };
      const kn = count(st.frames, 19.5, 20.5);
      expect(Math.abs(kn - 797), `ziarno ${seed}`).toBeLessThan(4 * Math.sqrt(10_000 * 0.0797 * 0.9203));
      expect(gradePredict(t, kn, st, env).verdictKind).toBe('trafione');
      expect(gradePredict(t, 3846, st, env).verdictKind).toBe('daleko');
    }
  });

  it('predykcja kroku 3: spadek ok. 5 razy na ziarnach 1–30; werdykty', () => {
    const p = lesson.steps[stepAt('wezsze') - 1].predict!;
    expect(p.id).toBe(PREDICT_NARROW);
    for (let seed = 1; seed <= 30; seed++) {
      const ref = frames(seed, 1);
      const ratio = count(ref, 17.5, 22.5) / count(ref, 19.5, 20.5);
      expect(ratio, `ziarno ${seed}`).toBeGreaterThan(4);
      expect(ratio, `ziarno ${seed}`).toBeLessThan(6);
    }
    const { states, env } = runSteps(lesson, DEFAULT);
    expect(gradePredict(p, 'c', states[stepAt('wezsze')], env).verdictKind).toBe('trafione');
    expect(gradePredict(p, 'a', states[stepAt('wezsze')], env).verdictKind).toBe('daleko');
  });
});

// ───────────────────────────── teksty zależne od ziarna ─────────────────────────────

describe('lekcja 2.11: twierdzenia zależne od losowania', () => {
  it('ziarna 1–30: dane od krzywej w 15–20 ms różnią się o mniej niż 4 σ; koszyk 15–20 ms jest najwyższy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sd = Math.sqrt((0.37508 * (1 - 0.37508)) / 10_000);
    for (let seed = 1; seed <= 30; seed++) {
      const ref = frames(seed, 1);
      const c = [5, 10, 15, 20, 25, 30, 35, 40].map((a) => count(ref, a, a + 5));
      expect(Math.abs(c[2] / 10_000 - 0.37508), `ziarno ${seed}`).toBeLessThan(4 * sd);
      expect(c.filter((x) => x >= c[2]).length, `ziarno ${seed}`).toBe(1);
    }
  });

  it('ziarna 1–12 i 12345: wariant zdania o rozrzucie w kroku 5 zgodny z danymi; odmiana', { timeout: LESSON_TEST_TIMEOUT }, () => {
    // 2 typowe rozrzuty z rozrzutem zaokrąglonym do 4 miejsc, jak w tekście (2 × 0,0048 = 0,0096)
    const sd2 = 2 * (Math.round(Math.sqrt((0.37508 * (1 - 0.37508)) / 10_000) * 10_000) / 10_000);
    for (const seed of [...Array.from({ length: 12 }, (_, k) => k + 1), 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const k = count(frames(seed, 1), 15, 20);
      const why = plain('pole', 'why', states as State[], env);
      expect(why.includes('czyli zwykła dla losowania'), `ziarno ${seed}`).toBe(Math.abs(k / 10_000 - 0.37508) <= sd2);
      expect(why.replace(/\s/g, ' '), `ziarno ${seed}`).toContain('2 typowe rozrzuty częstości przy 10 000 klatek (2 × 0,0048 = 0,0096)');
      const what1 = plain('koszyki', 'what', states as State[], env);
      expect(what1, `ziarno ${seed}`).not.toMatch(/\b1 klatek|\b[234] klatek|zostało [234] klatki/);
      expect(plain('punkt', 'what', states as State[], env), `ziarno ${seed}`).toMatch(/(leży 1 klatka|leżą \d+ klatki|leży \d+ klatek)/);
    }
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 2.11: przebieg domyślny (kryteria wyboru ziarna)', () => {
  it(`ziarno ${DEFAULT}: liczby typowe — w granicach 1 σ od rachunku`, () => {
    const ref = frames(DEFAULT, 1);
    const near = (k: number, p: number) => Math.abs(k - 10_000 * p) <= Math.sqrt(10_000 * p * (1 - p));
    expect(near(count(ref, 15, 20), 0.37508)).toBe(true);
    expect(near(count(ref, 20, 25), 0.31396)).toBe(true);
    expect(near(count(ref, 19.5, 20.5), 0.07967)).toBe(true);
    expect(near(count(ref, 17.5, 22.5), 0.3846)).toBe(true);
    expect(count(ref, 19.995, 20.005)).toBeGreaterThan(0);
    // zadania i pułapki na swoich strumieniach też typowe
    expect(near(count(frames(DEFAULT, 4), 19.5, 20.5), 0.07967)).toBe(true);
    expect(near(count(frames(DEFAULT, 3), 15, 20), 0.37508)).toBe(true);
  });
});

// ───────────────────────────── scena, animacja, słownik ─────────────────────────────

describe('lekcja 2.11: scena i animacje', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    for (const id of ['wezsze', 'gestosc', 'punkt']) {
      const k = stepAt(id);
      const a = lesson.steps[k - 1].animate!;
      expect(a.frame(states[k - 1], states[k], 0, env), id).toEqual(views[k - 1]);
      expect(a.frame(states[k - 1], states[k], 1, env), id).toEqual(views[k]);
      const t0 = performance.now();
      for (let i = 1; i < 40; i++) a.frame(states[k - 1], states[k], i / 40, env);
      expect((performance.now() - t0) / 39, id).toBeLessThan(8);
    }
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki animacji, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of [DEFAULT, 2, 12345]) {
      const { views, states, env } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((s, k) => {
        if (!s.animate) return;
        for (const t of [0.2, 0.5, 0.8, 0.99]) problems.push(...labelProblems(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${s.id} t=${t}`));
      });
    }
    const check = (demo: Demo<unknown>, params: Params, area: { W: number; H: number }, where: string) => {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...params });
      problems.push(...labelProblems(demo.view(demo.init(env), env) as SceneSpec, area.W, area.H, where));
    };
    const sb: Params[] = [{}, { jednostka: 's' }, { szerokosc: 0.1, klatki: 100 }, { szerokosc: 5, os: 'liczebnosc', klatki: 100000 }, { nierowne: true }, { nierowne: true, os: 'czesc', krzywa: false }, { a: 45, b: 5 }];
    for (const p of sb) check(lesson.sandbox, p, AREA.piaskownica, `piaskownica ${JSON.stringify(p)}`);
    for (const t of lesson.traps) for (const p of [{}, { jednostka: 's' }, { os: 'gestosc' }] as Params[]) check(t.demo!, p, AREA.pulapki, `pułapka ${t.id}`);
    for (const t of lesson.tasks) if ('demo' in t && t.demo) for (const p of [{}, { a: 5, b: 45 }, { a: 10, b: 20 }] as Params[]) check((t as PredictTask).demo!, p, AREA.zadania, `zadanie ${t.id}`);
    expect(problems).toEqual([]);
  });
});

describe('lekcja 2.11: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; terminy lekcji są podlinkowane', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      for (const f of s.formulas?.(states[k + 1], env) ?? []) texts.push(f.note ?? '');
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    const used = new Set<string>();
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), id).toBeDefined();
    for (const id of ['gęstość prawdopodobieństwa', 'zmienna ciągła']) {
      expect(used.has(id), id).toBe(true);
      expect(findTerm(id)?.lessons, id).toContain('2.11');
    }
  });
});

// ───────────────────────────── poprawki po recenzji ─────────────────────────────

describe('2.11 — poprawki po recenzji', () => {
  it('zadanie 2: szansa zamiast liczby klatek dostaje własną diagnozę, zero — diagnozę o punkcie', () => {
    const z = lesson.tasks.find((t) => t.id === '2.11-z2-okienko') as NumericTask;
    expect(richToPlain(numericMistake(z, 0.0143)!.message)).toContain('To szansa, że jedna klatka wpadnie do okienka');
    expect(richToPlain(numericMistake(z, 0)!.message)).toContain('Zero to szansa jednego punktu');
    expect(numericMistake(z, 0.3)).toBeNull();
  });

  it('ściąga: para (nazwa, wzór) czyta się jak równanie; podpowiedź zadania 1 nazywa suwaki', () => {
    const w = lesson.sheet.words.find((x) => x.name.startsWith('szansa wąskiego'))!;
    expect(w.formula.startsWith('≈')).toBe(false);
    const z1 = lesson.tasks[0];
    expect(z1.hints[2]).toContain('Ustaw lewy brzeg w 10 ms, prawy w 20 ms');
  });
});
