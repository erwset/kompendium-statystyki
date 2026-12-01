/**
 * Lekcja 1.7 „Kształt rozkładu” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (własne funkcje, bez model.ts).
 *   3. Wzory przeliczone z surowych danych stanu; „pokazane składniki dają pokazany wynik”.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; manipulacja na każdym ustawieniu progu.
 *   5. Animacja, podpisy w kadrze, słownik; przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { Demo, FormulaTerm, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_TAIL, type State } from '../../src/lessons/1.7/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);
const avg = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
const sdN = (xs: number[]): number => Math.sqrt(avg(xs.map((v) => (v - avg(xs)) ** 2)));
/** Percentyl jak numpy (method="linear"), napisany od nowa. */
function pct(xs: ArrayLike<number>, p: number): number {
  const s = sorted(xs);
  const h = ((s.length - 1) * p) / 100;
  const k = Math.floor(h);
  return k + 1 >= s.length ? s[k] : s[k] + (h - k) * (s[k + 1] - s[k]);
}
const skew = (xs: number[]): number => {
  const m = avg(xs);
  const s = sdN(xs);
  return avg(xs.map((v) => ((v - m) / s) ** 3));
};
const r2 = (x: number): number => Math.round(x * 100) / 100;
const tailOf = (xs: number[]): number => (r2(pct(xs, 99)) - r2(pct(xs, 50))) / (r2(pct(xs, 75)) - r2(pct(xs, 25)));
/** Rozkład normalny: dystrybuanta (erf przez szereg Abramowitza–Steguna 7.1.26 jest za słaby — całkujemy). */
function Phi(z: number): number {
  let s = 0;
  const lo = -10;
  const n = 4000;
  const h = (z - lo) / n;
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 0.5 : 1) * Math.exp(-0.5 * (lo + i * h) ** 2);
  return (s * h) / Math.sqrt(2 * Math.PI);
}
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
const groups = (st: State) => ({ strong: st.sets.arena.filter((_, i) => !st.sets.weak[i]), weak: st.sets.arena.filter((_, i) => st.sets.weak[i]) });
const meanShownOf = (xs: number[]): number => Math.round(xs.reduce((a, v) => a + v, 0) * 10) / 10 / xs.length;

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.7: liczby ze specyfikacji', () => {
  it('skośność: 10 czasów z lekcji 1.3 → 2,54 (z = 2,96, sześcian 25,96, reszta −0,55); Hol z lekcji 1.4 → 0', () => {
    const xs = [2, 2, 3, 3, 3, 4, 4, 5, 6, 28];
    const z = xs.map((v) => (v - avg(xs)) / sdN(xs));
    expect(r2(z[9])).toBe(2.96);
    expect(r2(z[9] ** 3)).toBe(25.96);
    expect(r2(z.slice(0, 9).reduce((a, v) => a + v ** 3, 0))).toBe(-0.55);
    expect(r2(skew(xs))).toBe(2.54);
    expect(skew([13, 15, 16, 17, 19])).toBeCloseTo(0, 12);
    const run = runSteps(lesson, SEEDS[0]);
    expect(formulasAt(run, 'skosnosc').map((f) => f.result.text)).toEqual(['2,96', '25,41', '2,54', '0']);
    expect(textAt(run, 'skosnosc')).toContain('Skośność = 25,41 / 10 = 2,54.');
  });

  it('prawda: dzwon 1,7, ładowanie 4,8 i skośność 3,69; mieszanka 19,6 ± 4,84, 5,7% przy średniej, próg ok. 20,7', () => {
    const z25 = -0.6744897502;
    const z99 = 2.3263478740;
    expect(z99 / (-2 * z25)).toBeCloseTo(1.7245, 3);
    const q = (z: number): number => 3 * Math.exp(0.8 * z);
    expect((q(z99) - 3) / (q(-z25) - q(z25))).toBeCloseTo(4.796, 2);
    const e = Math.exp(0.64);
    expect((e + 2) * Math.sqrt(e - 1)).toBeCloseTo(3.689, 2);
    const mixF = (x: number): number => 0.4 * Phi((x - 25) / 2) + 0.6 * Phi((x - 16) / 2);
    expect(0.4 * 25 + 0.6 * 16).toBeCloseTo(19.6, 12);
    expect(Math.sqrt(4 + 0.4 * 0.6 * 81)).toBeCloseTo(4.84, 2);
    expect(mixF(20.6) - mixF(18.6)).toBeCloseTo(0.057, 3);
    const mis = (t: number): number => 0.4 * Phi((t - 25) / 2) + 0.6 * (1 - Phi((t - 16) / 2));
    expect(mis(20.5)).toBeCloseTo(0.012, 3);
    expect(mis(19.5)).toBeCloseTo(0.025, 3);
    expect(mis(22)).toBeCloseTo(0.028, 3);
    expect(mis(20.68)).toBeLessThan(mis(20.5));
    expect(mis(20.68)).toBeLessThan(mis(21));

    const run = runSteps(lesson, SEEDS[0]);
    expect(formulasAt(run, 'mieszanka')[0].result.text).toBe('19,6');
    expect(formulasAt(run, 'odpowiedz')[0].result.text).toBe('4,84');
    expect(textAt(run, 'mieszanka')).toContain('0,4 × 25 + 0,6 × 16 = 19,6 ms');
    expect(textAt(run, 'ogon')).toContain('W świecie generatora: 4,8 dla ładowania i 1,7 dla każdego dzwonu.');
    expect(textAt(run, 'garby')).toContain('(w świecie generatora 5,7%)');
    expect(lesson.title).toBe('Co ukrywa jedna średnia czasu klatki?');
  });

  it('zadanie 3: 18,7 ms; pomyłki 20,5 (zwykła średnia), 19,6 (stary udział), 22,3 (zamienione udziały)', () => {
    const z3 = lesson.tasks.find((t) => t.id === '1.7-z3') as NumericTask;
    expect(z3.answer).toBeCloseTo(0.3 * 25 + 0.7 * 16, 12);
    expect(z3.mistakes!.map((m) => r2(m.value))).toEqual([20.5, 19.6, 22.3]);
    expect(gradeTask(z3, '18,7 ms').correct).toBe(true);
    expect(gradeTask(z3, '20,5').correct).toBe(false);
    expect(plain(z3.hints[2])).toContain('Razem: 7,5 + 11,2 = 18,7 ms.');
    expect(plain(z3.solution[1])).toContain('0,3 × 25 + 0,7 × 16 = 18,7 ms');
  });

  it('zadanie 2: klucz kształtów', () => {
    const z2 = lesson.tasks.find((t) => t.id === '1.7-z2') as MethodTask;
    expect(Object.fromEntries(z2.scenarios.map((s) => [s.id, s.correct]))).toEqual({ hol: 'sym', dlugosc: 'prawo', arena: 'dwa', fps: 'lewo', tunel: 'prawo' });
  });
});

// ───────────────────────────── wzory z surowych danych ─────────────────────────────

describe('lekcja 1.7: wzory i twierdzenia losowe', () => {
  it('wzory przeliczone z surowych danych stanu (3 ziarna)', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const st = run.states[1];
      const { hol, load, arena } = st.sets;
      expect(hol.length).toBe(1000);
      const gaps = formulasAt(run, 'ksztalty').map((f) => f.result.value);
      expect(gaps[0]).toBeCloseTo(r2(meanShownOf(hol)) - r2(pct(hol, 50)), 9);
      expect(gaps[1]).toBeCloseTo(r2(meanShownOf(load)) - r2(pct(load, 50)), 9);
      expect(gaps[2]).toBeCloseTo(r2(meanShownOf(arena)) - r2(pct(arena, 50)), 9);
      const tails = formulasAt(run, 'ogon').map((f) => f.result.value);
      expect(tails[0]).toBeCloseTo(Math.round(tailOf(load) * 10) / 10, 9);
      expect(tails[1]).toBeCloseTo(Math.round(tailOf(hol) * 10) / 10, 9);
      const c = r2(meanShownOf(arena));
      const near = arena.filter((v) => v >= c - 1 && v <= c + 1).length;
      expect(formulasAt(run, 'garby')[0].result.value).toBeCloseTo(Math.round(near) / 10, 9);
      const { strong, weak } = groups(st);
      expect(weak.length).toBe(400);
      const mix = formulasAt(run, 'mieszanka')[1].result.value;
      expect(Math.abs(mix - avg(arena))).toBeLessThan(0.0101);
      expect(Math.abs(mix - (0.4 * avg(weak) + 0.6 * avg(strong)))).toBeLessThan(0.0101);
      expect(textAt(run, 'skosnosc')).toContain(`skośność wynosi ${skew(load).toFixed(2).replace('.', ',')}`);
    }
  });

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
    for (const t of flattenTasks(lesson.tasks)) for (const h of t.hints) found += expectArithmetic(plain(h), `${t.id}: podpowiedź`);
    for (const w of lesson.sheet.words) found += expectArithmetic(plain(w.note ?? ''), `ściąga: ${w.name}`);
    expect(found).toBeGreaterThan(60);
  }, LESSON_TEST_TIMEOUT);

  it('ściąga: uwaga do ciężkości ogona na 10 wartościach ostrzega, że p99 to prawie maksimum', () => {
    const xs = [3, 2, 5, 3, 28, 4, 2, 6, 3, 4];
    const s = [...xs].sort((a, b) => a - b);
    const h = ((s.length - 1) * 99) / 100;
    const p99 = s[Math.floor(h)] + (h - Math.floor(h)) * (s[Math.floor(h) + 1] - s[Math.floor(h)]);
    const note = plain(lesson.sheet.python!.find((p) => p.title.startsWith('Skośność'))!.note ?? '');
    expect(note).toContain(`prawie największa wartość (${p99.toFixed(2).replace('.', ',')})`);
    expect(note).toMatch(/1\s000 ładowań/);
  });

  it('twierdzenia zależne od losowania, ziarna 1–30', () => {
    let fail195 = 0;
    let oneHump = 0;
    const t2 = lesson.traps[1].demo!;
    const humps = (seed: number, koszyk: number): number => (t2.readouts!(t2.init(makeEnv(seed, { koszyk })), makeEnv(seed, {}))[0].value as number);
    for (let seed = 1; seed <= 30; seed++) {
      const st = runSteps(lesson, seed).states[1];
      const { hol, load, arena } = st.sets;
      const { strong, weak } = groups(st);
      // krok 1: (a) średnia ≈ mediana, (b) średnia na prawo od mediany, (c) średnia między szczytami
      expect(Math.abs(avg(hol) - pct(hol, 50)), `ziarno ${seed}`).toBeLessThan(0.3);
      expect(avg(load) - pct(load, 50), `ziarno ${seed}`).toBeGreaterThan(0.5);
      expect(avg(arena)).toBeGreaterThan(18);
      expect(avg(arena)).toBeLessThan(21);
      // krok 4: „niecały co dziesiąty”; krok 6: odchylenie całości ponad dwa razy większe niż w grupach
      const c = r2(meanShownOf(arena));
      expect(arena.filter((v) => v >= c - 1 && v <= c + 1).length, `ziarno ${seed}`).toBeLessThan(100);
      expect(sdN(arena) / Math.max(sdN(strong), sdN(weak)), `ziarno ${seed}`).toBeGreaterThan(2);
      // pułapka 2: wąski koszyk — zawsze kilka garbów, szeroki — zwykle jeden
      expect(humps(seed, 0.2), `ziarno ${seed}`).toBeGreaterThanOrEqual(3);
      if (humps(seed, 1) === 1) oneHump++;
      // zadanie 1: próg w średniej zwykle nie zalicza
      const z1 = lesson.tasks[0] as ManipulationTask;
      const env = makeEnv(seed, { prog: 19.5 });
      if (!z1.check(z1.demo.init(env), env).ok) fail195++;
      // pułapka 1: w pasie przy średniej dzwon ma wyraźnie więcej sesji niż Arena
      const t1 = lesson.traps[0].demo!;
      const s1 = t1.init(makeEnv(seed, {})) as { arena: number[]; bell: number[] };
      const nearOf = (xs: number[]): number => {
        const m = r2(meanShownOf(xs));
        return xs.filter((v) => v >= m - 1 && v <= m + 1).length;
      };
      expect(nearOf(s1.bell), `ziarno ${seed}`).toBeGreaterThan(2 * nearOf(s1.arena));
    }
    expect(fail195).toBeGreaterThanOrEqual(27);
    expect(oneHump).toBeGreaterThanOrEqual(24);
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica i pokazy: wzory zgodne na siatce ustawień, odczyty bez NaN', () => {
    const sb: Params[] = ['a', 'b', 'c'].flatMap((zbior) =>
      [0.1, 0.5, 5].flatMap((koszyk) => [0, 0.4, 1].flatMap((udzial) => [0, 9, 15].flatMap((odleglosc) => [1, 5].map((rozrzut) => ({ zbior, koszyk, udzial, odleglosc, rozrzut, koloruj: true }))))),
    );
    const demos: Array<{ name: string; demo: Demo<unknown>; settings: Params[] }> = [
      { name: 'piaskownica', demo: lesson.sandbox, settings: sb },
      { name: 'pułapka 1', demo: lesson.traps[0].demo!, settings: [{}] },
      { name: 'pułapka 2', demo: lesson.traps[1].demo!, settings: [0.2, 0.3, 0.7, 1].map((koszyk) => ({ koszyk })) },
    ];
    for (const { name, demo, settings } of demos) {
      for (const over of settings) {
        const env = makeEnv(SEEDS[0], { ...defaultParams(demo.params), ...over });
        const s = demo.init(env);
        for (const f of demo.formulas?.(s, env) ?? []) expectShownConsistent(f, `${name} ${JSON.stringify(over)}`);
        for (const r of demo.readouts?.(s, env) ?? []) expect(r.text, `${name} ${JSON.stringify(over)}`).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
    // odczyty piaskownicy z surowych wartości
    const env = makeEnv(3, { ...defaultParams(lesson.sandbox.params), zbior: 'b' });
    const s = lesson.sandbox.init(env) as { values: number[] };
    const rd = lesson.sandbox.readouts!(s, env);
    expect(rd.find((r) => r.label === 'skośność')!.value).toBeCloseTo(skew(s.values), 9);
    expect(rd.find((r) => r.label.startsWith('ciężkość'))!.value).toBeCloseTo(tailOf(s.values), 9);
    // przy ustawieniach domyślnych piaskownica pokazuje te same sesje co kroki
    const def = lesson.sandbox.init(makeEnv(SEEDS[0], defaultParams(lesson.sandbox.params))) as { values: number[] };
    expect(def.values).toEqual(runSteps(lesson, SEEDS[0]).states[1].sets.arena);
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 1: status prawdziwy przy każdym ustawieniu progu (3 ziarna)', () => {
    const z1 = lesson.tasks[0] as ManipulationTask;
    for (const seed of SEEDS) {
      const base = makeEnv(seed, { prog: 15 });
      const st0 = z1.demo.init(base) as { values: number[]; weak: boolean[] };
      const misOf = (t: number): number => st0.values.filter((v, i) => (st0.weak[i] ? v < t : v >= t)).length;
      const grid = Array.from({ length: 27 }, (_, i) => 15 + i * 0.5);
      const best = Math.min(...grid.map(misOf));
      for (const prog of grid) {
        const env = makeEnv(seed, { prog });
        const res = z1.check(z1.demo.init(env), env);
        const m = misOf(prog);
        expect(res.ok, `ziarno ${seed}, próg ${prog}`).toBe(m - best <= 5);
        expect(plain(res.status), `ziarno ${seed}, próg ${prog}`).toContain(`w złej grupie ${m} `);
      }
    }
  });

  it('predykcja kroku 3: 5 trafione, 2 — typowy pierwszy strzał', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_TAIL)!.predict!;
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const st = run.states[stepIndex('ogon')];
      expect(p.reveal(5, st, run.env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(p.reveal(2, st, run.env).verdict).toBe('daleko');
      expect(plain(p.reveal(2, st, run.env).comment)).toContain('typowy pierwszy strzał');
    }
  });

  it('zadania: trzy podpowiedzi, pierwsza bez wyniku; błędne opcje bez zdradzania', () => {
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      expect(plain(t.hints[0]), t.id).not.toMatch(/= \d/);
      expect(typeof t.prompt, t.id).toBe('string');
    }
    const z3 = lesson.tasks[2] as NumericTask;
    for (const m of z3.mistakes!) expect(plain(m.message)).not.toContain(z3.answerText);
  });
});

// ───────────────────────────── animacja, podpisy, słownik ─────────────────────────────

describe('lekcja 1.7: animacja, podpisy, słownik', () => {
  it('t = 0 to obraz sprzed kroku, t = 1 po kroku; bez skoków aktorów; klatka poniżej 8 ms', () => {
    const { states, env, views } = runSteps(lesson, SEEDS[0]);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env), step.id).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env), step.id).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `${step.id}: czas klatki`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, SEEDS[0])).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki, piaskownica, pułapki, zadanie 1', () => {
    const problems: string[] = [];
    const sb: Params[] = [{}, { koloruj: true }, { zbior: 'a' }, { zbior: 'b' }, { zbior: 'b', koszyk: 0.1 }, { koszyk: 5 }, { odleglosc: 0 }, { odleglosc: 15, rozrzut: 5 }, { udzial: 0 }, { udzial: 1, koloruj: true }, { rozrzut: 1, koszyk: 0.1 }];
    for (const seed of SEEDS) {
      const { views, states, env } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        for (const t of [0.15, 0.5, 0.8]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`));
      });
      for (const over of sb) {
        const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        problems.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(over)}`));
      }
      const trapSettings: Params[][] = [[{}], [0.2, 0.5, 1].map((koszyk) => ({ koszyk }))];
      lesson.traps.forEach((t, k) => {
        for (const over of trapSettings[k]) {
          const e = makeEnv(seed, { ...defaultParams(t.demo!.params), ...over });
          problems.push(...labelProblems(t.demo!.view(t.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${seed} ${JSON.stringify(over)}`));
        }
      });
      const z1 = lesson.tasks[0] as ManipulationTask;
      for (const prog of [15, 20.5, 28]) {
        const e = makeEnv(seed, { prog });
        problems.push(...labelProblems(z1.demo.view(z1.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `zadanie 1, ${seed}, ${prog}`));
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.7', () => {
    const texts: string[] = [];
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    }
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(10);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['skośność', 'rozkład prawoskośny', 'ciężkość ogona', 'kurtoza', 'rozkład dwugarbny', 'mieszanka']) expect(findTerm(id)?.lessons, id).toContain('1.7');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 1.7: przebieg domyślny', () => {
  it('ziarno domyślne typowe: skośność (b) 3,0–4,4, ogon (b) 4,4–5,2, w pasie 5–6,5%, próg 20,5 najlepszy, 19,5 nie zalicza', () => {
    const run = runSteps(lesson, lesson.defaultSeed!);
    const { load, arena } = run.states[1].sets;
    expect(skew(load)).toBeGreaterThan(3);
    expect(skew(load)).toBeLessThan(4.4);
    expect(tailOf(load)).toBeGreaterThan(4.4);
    expect(tailOf(load)).toBeLessThan(5.2);
    const c = r2(meanShownOf(arena));
    const near = arena.filter((v) => v >= c - 1 && v <= c + 1).length;
    expect(near).toBeGreaterThanOrEqual(50);
    expect(near).toBeLessThanOrEqual(65);
    const z1 = lesson.tasks[0] as ManipulationTask;
    const ok = (prog: number): boolean => {
      const env = makeEnv(lesson.defaultSeed!, { prog });
      return z1.check(z1.demo.init(env), env).ok;
    };
    expect(ok(20.5)).toBe(true);
    expect(ok(21)).toBe(true);
    expect(ok(19.5)).toBe(false);
    expect(ok(22)).toBe(false);
  });
});
