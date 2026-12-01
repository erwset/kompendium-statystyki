/**
 * Lekcja 1.6 „Wykres pudełkowy i wartości odstające” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (własne funkcje, bez model.ts).
 *   3. Wzory: „pokazane składniki dają pokazany wynik” na ziarnach 1–20, piaskownica na siatce ustawień.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; przebieg domyślny.
 *   5. Predykcje, zadania, pułapki; animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, FormulaTerm, LiveFormula, MethodTask, NumericTask, Params, PredictTask } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_Z, type State } from '../../src/lessons/1.6/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);
const avg = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
/** Percentyl jak numpy (method="linear"), napisany od nowa. */
function pct(xs: ArrayLike<number>, p: number): number {
  const s = sorted(xs);
  const h = ((s.length - 1) * p) / 100;
  const k = Math.floor(h);
  return k + 1 >= s.length ? s[k] : s[k] + (h - k) * (s[k + 1] - s[k]);
}
const sdN = (xs: number[]): number => Math.sqrt(avg(xs.map((v) => (v - avg(xs)) ** 2)));
const madOf = (xs: number[]): number => pct(xs.map((v) => Math.abs(v - pct(xs, 50))), 50);
const fences = (xs: number[], k = 1.5): [number, number] => {
  const q1 = pct(xs, 25);
  const q3 = pct(xs, 75);
  return [q1 - k * (q3 - q1), q3 + k * (q3 - q1)];
};
const outside = (xs: number[], k = 1.5): number => {
  const [a, b] = fences(xs, k);
  return xs.filter((v) => v < a || v > b).length;
};
const shown = (t: string): number => parseNumber(t) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const plain = (t: string): string => richToPlain(t);

/** Wartość wzoru z POKAZANYCH liczb: + − × /, nawiasy i „pierwiastek z (”. */
function evalShown(f: LiveFormula): number | null {
  const toks = f.expr;
  if (toks.some((t) => typeof t === 'string' && !['(', ')', '+', '−', '×', '/', 'pierwiastek z ('].includes(t) && !/^\d+$/.test(t))) return null;
  if (toks.length === 1) return null;
  let k = 0;
  const factor = (): number => {
    const t = toks[k++];
    if (t === '(' || t === 'pierwiastek z (') {
      const v = sum();
      k++;
      return t === '(' ? v : Math.sqrt(v);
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

type Run = ReturnType<typeof runSteps<State>>;
const formulasAt = (run: Run, id: string): LiveFormula[] => lesson.steps[stepIndex(id) - 1].formulas?.(run.states[stepIndex(id)], run.env) ?? [];
const textAt = (run: Run, id: string): string => {
  const i = stepIndex(id);
  const st = lesson.steps[i - 1];
  return plain(`${resolveText(st.what, run.states[i], run.env)}\n${resolveText(st.why, run.states[i], run.env)}`);
};

const ARENA = [12, 13, 13, 14, 14, 15, 15, 15, 16, 16, 17, 17, 18, 18, 19, 20, 22, 24, 34, 41];
const PLUS = [...ARENA, 45];
const r2 = (x: number): number => Math.round(x * 100) / 100;

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.6: liczby ze specyfikacji', () => {
  it('pudełko, płotki, wąsy, wynik z, MAD, odporny wynik z, maskowanie', () => {
    expect([avg(ARENA), r2(sdN(ARENA)), pct(ARENA, 50), pct(ARENA, 25), pct(ARENA, 75)]).toEqual([18.65, 7.03, 16.5, 14.75, 19.25]);
    expect(fences(ARENA)).toEqual([8, 26]);
    expect(ARENA.filter((v) => v > 26)).toEqual([34, 41]);
    const z = (v: number, xs: number[]): number => (v - avg(xs)) / sdN(xs);
    expect([41, 34, 24].map((v) => r2(z(v, ARENA)))).toEqual([3.18, 2.18, 0.76]);
    expect(madOf(ARENA)).toBe(2.5);
    const rz = (v: number, xs: number[]): number => (v - pct(xs, 50)) / (1.4826 * madOf(xs));
    expect([41, 34, 24].map((v) => r2(rz(v, ARENA)))).toEqual([6.61, 4.72, 2.02]);
    expect([r2(avg(PLUS)), r2(sdN(PLUS)), r2(z(41, PLUS)), r2(z(45, PLUS)), pct(PLUS, 50), madOf(PLUS), r2(rz(41, PLUS))]).toEqual([19.9, 8.86, 2.38, 2.83, 17, 3, 5.4]);
    // granica wyniku z: pierwiastek z (n − 1)
    expect(Math.sqrt(7 - 1)).toBeCloseTo(2.449, 3);
    const ten = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
    expect(z(1, ten)).toBeCloseTo(3, 9);

    const run = runSteps(lesson, SEEDS[0]);
    const r = (id: string): number[] => formulasAt(run, id).map((f) => r2(f.result.value));
    expect(r('pudelko')).toEqual([4.5]);
    expect(r('plotki')).toEqual([26, 8]);
    expect(r('wynikz')).toEqual([3.18, 2.18, 4.36]);
    expect(r('maskowanie')).toEqual([19.9, 2.38, 2.83]);
    expect(r('odporny')).toEqual([3.71, 6.61, 4.45, 5.4]);
    expect(lesson.title).toBe('Które pomiary odstają — i co z nimi zrobić?');
    expect(textAt(run, 'plotki')).toContain('19,25 + 1,5 × 4,5 = 26 ms');
    expect(textAt(run, 'plotki')).toContain('14,75 − 6,75 = 8 ms');
    expect(textAt(run, 'wynikz')).toContain('22,35 / 7,03 = 3,18');
    expect(textAt(run, 'maskowanie')).toContain('(41 − 19,90) / 8,86 = 2,38');
    expect(textAt(run, 'maskowanie')).toContain('nie wskazuje już nikogo');
    expect(textAt(run, 'odporny')).toContain('1,4826 × 2,5 = 3,7065');
    expect(textAt(run, 'odporny')).toContain('24,5 / 3,7065 = 6,61');
    expect(textAt(run, 'odporny')).toContain('24 / 4,4478 = 5,40');
    expect(textAt(run, 'odporny')).toContain('34, 41 i 45 ms');
  });

  it('tabela odpowiedzi: trzy reguły na 20 i 21 pomiarach', () => {
    const run = runSteps(lesson, SEEDS[0]);
    const t = run.views[stepIndex('odpowiedz')].overlays![0];
    if (t.kind !== 'table') throw new Error('brak tabeli');
    expect(t.rows.map((row) => row.cells.map((c) => c.text))).toEqual([
      ['34 i 41 ms', '34, 41 i 45 ms'],
      ['41 ms', 'nikt'],
      ['34 i 41 ms', '34, 41 i 45 ms'],
    ]);
  });
});

// ───────────────────────────── wzory i losowanie ─────────────────────────────

describe('lekcja 1.6: wzory i twierdzenia losowe', () => {
  it('pokazane składniki dają pokazany wynik: kroki na ziarnach 1–20, działania w tekstach', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        const st = run.states[i + 1];
        for (const f of step.formulas?.(st, run.env) ?? []) expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
        found += expectArithmetic(plain(resolveText(step.what, st, run.env)), `ziarno ${seed}, krok ${step.id}: Co robimy`);
        found += expectArithmetic(plain(resolveText(step.why, st, run.env)), `ziarno ${seed}, krok ${step.id}: Po co`);
      });
    }
    expect(found).toBeGreaterThan(100);
  }, LESSON_TEST_TIMEOUT);

  it('krok 9: liczba wskazanych na 1000 pomiarach przeliczona z surowych danych (ziarna 1, 2, 12345)', () => {
    for (const seed of [1, 2, 12345]) {
      const run = runSteps(lesson, seed);
      const big = run.states[stepIndex('odpowiedz')].big;
      expect(big.length).toBe(1000);
      const c = outside(big);
      expect(textAt(run, 'odpowiedz'), `ziarno ${seed}`).toContain(`wskazuje ${c} `);
      expect(c, `ziarno ${seed}`).toBeGreaterThan(20);
    }
  });

  it('piaskownica: wzory zgodne i odczyty bez NaN na siatce ustawień; liczby z surowych wartości', () => {
    const grid: Params[] = [1, 1.5, 3].flatMap((mnoznik) =>
      [0, 2, 5].flatMap((zawieszenia) => ['lekcja', 'generator'].flatMap((zrodlo) => ['liniowa', 'log'].map((skala) => ({ mnoznik, zawieszenia, zrodlo, skala, progZ: 2, progR: 5 })))),
    );
    for (const seed of [SEEDS[0], 2]) {
      for (const over of grid) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        const s = lesson.sandbox.init(env) as { values: number[] };
        for (const f of lesson.sandbox.formulas?.(s, env) ?? []) expectShownConsistent(f, `piaskownica ${seed} ${JSON.stringify(over)}`);
        for (const r of lesson.sandbox.readouts!(s, env)) expect(r.text, JSON.stringify(over)).not.toMatch(/NaN|undefined|Infinity/);
        if (over.skala === 'liniowa') {
          const rd = lesson.sandbox.readouts!(s, env);
          expect(rd[2].text.startsWith(`${outside(s.values, over.mnoznik as number)} z `), JSON.stringify(over)).toBe(true);
        }
      }
    }
    const env = makeEnv(3, { ...defaultParams(lesson.sandbox.params), zawieszenia: 3 });
    const s = lesson.sandbox.init(env) as { values: number[] };
    expect(s.values.slice(0, 20)).toEqual([15, 13, 17, 41, 14, 16, 12, 18, 15, 22, 16, 19, 13, 24, 17, 15, 34, 14, 20, 18]);
    expect(s.values.slice(20).every((v) => v >= 40 && v <= 50 && Number.isInteger(v))).toBe(true);
  }, LESSON_TEST_TIMEOUT);

  it('pułapki, ziarna 1–40: odsetki wokół prawdy świata; rundy w zakresach „zwykle” z tekstu', () => {
    const [t1, t2] = lesson.traps;
    const shares: number[] = [];
    const logShares: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const a = t1.demo!.init(makeEnv(seed, { skala: 'liniowa' })) as { values: number[] };
      shares.push(outside(a.values) / 1000);
      logShares.push(outside(a.values.map(Math.log)) / 1000);
      // rundy usuwania, liczone od nowa
      let cur = (t2.demo!.init(makeEnv(seed, {})) as { start: number[] }).start;
      const p0 = pct(cur, 99);
      const removed: number[] = [];
      for (;;) {
        const [lo, hi] = fences(cur);
        const next = cur.filter((v) => v >= lo && v <= hi);
        if (next.length === cur.length) break;
        removed.push(cur.length - next.length);
        cur = next;
      }
      const total = removed.reduce((x, y) => x + y, 0);
      expect(removed[0], `ziarno ${seed}: pierwsza runda`).toBeGreaterThanOrEqual(30);
      expect(removed[0], `ziarno ${seed}: pierwsza runda`).toBeLessThanOrEqual(65);
      expect(total, `ziarno ${seed}: razem`).toBeGreaterThanOrEqual(45);
      expect(total, `ziarno ${seed}: razem`).toBeLessThanOrEqual(95);
      expect(removed.length, `ziarno ${seed}: rundy`).toBeGreaterThanOrEqual(2);
      expect(removed.length, `ziarno ${seed}: rundy`).toBeLessThanOrEqual(5);
      expect(pct(cur, 99), `ziarno ${seed}: p99 po rundach`).toBeGreaterThan(20);
      expect(pct(cur, 99), `ziarno ${seed}: p99 po rundach`).toBeLessThan(23);
      expect(p0 - pct(cur, 99), `ziarno ${seed}: spadek p99`).toBeGreaterThan(3);
    }
    expect(Math.abs(avg(shares) - 0.0461)).toBeLessThan(0.003);
    expect(Math.abs(avg(logShares) - 0.0292)).toBeLessThan(0.003);
    expect(logShares.every((x, i) => x < shares[i])).toBe(true);
    const body = plain(`${t1.body} ${t2.body}`);
    for (const frag of ['ok. 4,6% pomiarów', 'ok. 0,7%', 'ok. 2,9%', 'od 30 do 65 pomiarów', 'od 45 do 95', 'w 2–5 rundach', 'ok. 28,2 ms']) expect(body).toContain(frag);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

describe('lekcja 1.6: predykcje i zadania', () => {
  const run = runSteps(lesson, SEEDS[0]);
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('krok 5: 3,2 trafione, 5,5 daleko z „rozdmuchują”, 2,5 blisko', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_Z)!.predict!;
    const st = run.states[stepIndex('wynikz')];
    expect(p.reveal(3.2, st, run.env).verdict).toBe('trafione');
    expect(p.reveal(5.5, st, run.env).verdict).toBe('daleko');
    expect(plain(p.reveal(5.5, st, run.env).comment)).toContain('rozdmuchują');
    expect(p.reveal(2.5, st, run.env).verdict).toBe('blisko');
    expect(p.reveal(3.2, st, run.env).truthText).toBe('(41 − 18,65) / 7,03 = 3,18');
  });

  it('zadania 2 i 3: klucze 4,9 s i 12,8; pomyłki 14,5 i 4,4 oraz 19 i 2,42', () => {
    const z2 = task<NumericTask>('1.6-z2');
    const z3 = task<NumericTask>('1.6-z3');
    const load = [2.1, 2.3, 2.4, 2.6, 2.8, 3.0, 3.4, 6.2, 9.5];
    expect(z2.answer).toBeCloseTo(fences(load)[1], 9);
    expect(r2(z2.answer)).toBe(4.9);
    expect(z2.mistakes!.map((m) => r2(m.value))).toEqual([14.5, 4.4]);
    const seven = [18, 20, 21, 22, 23, 25, 60];
    expect(z3.answer).toBeCloseTo((60 - pct(seven, 50)) / (1.482602218505602 * madOf(seven)), 9);
    expect(Math.round(z3.answer * 10) / 10).toBe(12.8);
    expect(z3.mistakes!.map((m) => r2(m.value))).toEqual([19, 2.42]);
    expect(r2(Math.sqrt(6))).toBe(2.45);
    expect(gradeTask(z2, '4,9 s').correct).toBe(true);
    expect(gradeTask(z2, '14,5').correct).toBe(false);
    expect(gradeTask(z3, '12,8').correct).toBe(true);
    expect(gradeTask(z3, '19').correct).toBe(false);
  });

  it('zadania 1, 4, 5: klucze ze specyfikacji', () => {
    const z1 = task<MethodTask>('1.6-z1');
    expect(Object.fromEntries(z1.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'usun', b: 'wyklucz', c: 'zostaw', d: 'zostaw', e: 'usun' });
    const z4 = task<PredictTask>('1.6-z4');
    const env = makeEnv(SEEDS[0], {});
    const st = z4.demo!.init(env);
    expect(z4.reveal('spadnie', st, env).verdict).toBe('trafione');
    expect(z4.reveal('wzrosnie', st, env).verdict).toBe('daleko');
    expect(z4.reveal('spadnie', st, env).truthText).toBe('spadnie: z 3,18 do 2,38');
    for (const f of z4.demo!.formulas!(st, env)) expectShownConsistent(f, 'zadanie 4');
    const z5 = task<FindErrorTask>('1.6-z5');
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  it('zadania: trzy podpowiedzi; trzecia z rachunkiem w zadaniach liczbowych i predykcji; pierwsza bez wyniku', () => {
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      if (t.kind === 'liczbowe' || t.kind === 'predykcja') expect(expectArithmetic(plain(t.hints[2]), `${t.id}: podpowiedź 3`), t.id).toBeGreaterThan(0);
      expect(plain(t.hints[0]), t.id).not.toMatch(/= \d/);
      expect(typeof t.prompt, t.id).toBe('string');
      if (t.kind === 'liczbowe') for (const m of t.mistakes ?? []) expect(plain(m.message)).not.toContain(t.answerText);
    }
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('lekcja 1.6: animacje, podpisy, słownik', () => {
  it('t = 0 to obraz sprzed kroku, t = 1 po kroku; bez skoków aktorów; klatka poniżej 8 ms', () => {
    const { states, env, views } = runSteps(lesson, SEEDS[0]);
    let animated = 0;
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      animated++;
      expect(step.animate.frame(states[k], states[k + 1], 0, env), step.id).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env), step.id).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `${step.id}: czas klatki`).toBeLessThan(8);
    });
    expect(animated).toBeGreaterThan(0);
    expect(animationContinuityProblems(lesson, SEEDS[0])).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki animacji, piaskownica, pułapki, zadanie 4', () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      const { views, states, env } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      if (seed === SEEDS[0]) {
        lesson.steps.forEach((step, k) => {
          if (!step.animate) return;
          for (const t of [0.25, 0.5, 0.75]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`));
        });
      }
    }
    const sb: Params[] = [{}, { zawieszenia: 5 }, { mnoznik: 1 }, { mnoznik: 3, zawieszenia: 5 }, { skala: 'log' }, { skala: 'log', zawieszenia: 5 }, { zrodlo: 'generator' }, { zrodlo: 'generator', zawieszenia: 5, mnoznik: 1 }, { zrodlo: 'generator', skala: 'log' }];
    for (const seed of SEEDS) {
      for (const over of sb) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        problems.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(over)}`));
      }
      for (const skala of ['liniowa', 'log']) {
        const env = makeEnv(seed, { skala });
        problems.push(...labelProblems(lesson.traps[0].demo!.view(lesson.traps[0].demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 1 ${seed} ${skala}`));
      }
      const d2 = lesson.traps[1].demo!;
      const env2 = makeEnv(seed, {});
      let st = d2.init(env2);
      problems.push(...labelProblems(d2.view(st, env2), AREA.pulapki.W, AREA.pulapki.H, `pułapka 2 ${seed} start`));
      const gen = d2.actions![1].run(st, env2);
      for (let r = gen.next(); ; r = gen.next()) {
        st = r.value;
        problems.push(...labelProblems(d2.view(st, env2), AREA.pulapki.W, AREA.pulapki.H, `pułapka 2 ${seed}`));
        if (r.done) break;
      }
    }
    const z4 = lesson.tasks.find((t) => t.id === '1.6-z4') as PredictTask;
    const env = makeEnv(SEEDS[0], {});
    problems.push(...labelProblems(z4.demo!.view(z4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'zadanie 4'));
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.6', () => {
    const texts: string[] = [];
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    }
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(8);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['wykres pudełkowy', 'płotek', 'wąs', 'reguła 1,5 × IQR', 'wynik z', 'odporny wynik z', 'maskowanie']) expect(findTerm(id)?.lessons, id).toContain('1.6');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 1.6: przebieg domyślny', () => {
  it('ziarno domyślne: krok 9 i pułapka 1 blisko prawdy świata (4,6%, na logarytmach 2,9%); pułapka 2 typowa (3 rundy, pierwsza 40–55, p99 27–29,5 → 21–22,5)', () => {
    const seed = lesson.defaultSeed!;
    const run = runSteps(lesson, seed);
    const c9 = outside(run.states[stepIndex('odpowiedz')].big);
    expect(c9).toBeGreaterThanOrEqual(40);
    expect(c9).toBeLessThanOrEqual(55);
    const a = (lesson.traps[0].demo!.init(makeEnv(seed, {})) as { values: number[] }).values;
    // krok 9, pułapka 1 i piaskownica (generator) pokazują te same 1 000 pomiarów
    expect(a).toEqual(Array.from(run.states[stepIndex('odpowiedz')].big));
    const sb = lesson.sandbox.init(makeEnv(seed, { ...defaultParams(lesson.sandbox.params), zrodlo: 'generator', zawieszenia: 0 })) as { values: number[] };
    expect(sb.values).toEqual(a);
    expect(outside(a)).toBeGreaterThanOrEqual(42);
    expect(outside(a)).toBeLessThanOrEqual(52);
    expect(outside(a.map(Math.log))).toBeGreaterThanOrEqual(25);
    expect(outside(a.map(Math.log))).toBeLessThanOrEqual(36); // te same dane co krok 9 (wspólny strumień): 35 = 3,5% przy prawdzie 2,9% — zwykły rozrzut losowania
    const d2 = lesson.traps[1].demo!;
    const env = makeEnv(seed, {});
    const gen = d2.actions![1].run(d2.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const end = r.value as { removed: number[]; start: number[]; ids: number[] };
    expect(end.removed.length).toBe(3);
    expect(end.removed[0]).toBeGreaterThanOrEqual(40);
    expect(end.removed[0]).toBeLessThanOrEqual(55);
    expect(pct(end.start, 99)).toBeGreaterThan(27);
    expect(pct(end.start, 99)).toBeLessThan(29.5);
    const left = end.ids.map((i) => end.start[i]);
    expect(pct(left, 99)).toBeGreaterThan(21);
    expect(pct(left, 99)).toBeLessThan(22.5);
  });
});
