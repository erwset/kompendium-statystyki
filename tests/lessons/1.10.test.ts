/**
 * Lekcja 1.10 „Czy więcej obiektów w kadrze znaczy wolniejszą klatkę?” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (własne funkcje, bez model.ts).
 *   3. Wzory: „pokazane składniki dają pokazany wynik” na ziarnach 1–20; działania w tekstach.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; przebieg domyślny.
 *   5. Zadania (klucze, manipulacja na każdym ustawieniu), animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, FormulaTerm, LiveFormula, ManipulationTask, NumericTask, Params, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/1.10/lesson';
import { ANSCOMBE_QUARTET } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const avg = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, v) => a + v, 0) / xs.length;
const sdN = (xs: ArrayLike<number>): number => Math.sqrt(avg(Array.from(xs, (v) => (v - avg(xs)) ** 2)));
const covN = (xs: ArrayLike<number>, ys: ArrayLike<number>): number => avg(Array.from(xs, (v, i) => (v - avg(xs)) * (ys[i] - avg(ys))));
const corr = (xs: ArrayLike<number>, ys: ArrayLike<number>): number => covN(xs, ys) / (sdN(xs) * sdN(ys));
const shown = (t: string): number => parseNumber(t) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const task = <T>(id: string): T => flattenTasks(lesson.tasks).find((t) => t.id === id) as T;

/** Wartość wzoru z POKAZANYCH liczb: + − × /, nawiasy i „pierwiastek z (”. */
function evalShown(f: LiveFormula): number | null {
  const toks = f.expr;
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
  expect(Math.abs(v - shown(f.result.text)), `${where}: ${f.result.label} = ${f.result.text}, z pokazanych ${v}`).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
}

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.10: liczby ze specyfikacji', () => {
  const X = [2, 4, 5, 6, 8];
  const Y = [15, 19, 17, 18, 21];

  it('pięć sesji: średnie 5 i 18, pola 9, −1, 0, 0, 9, kowariancja 3,4 (340 w sztukach), odchylenia 2 i 2, korelacja 0,85', () => {
    expect(avg(X)).toBe(5);
    expect(avg(Y)).toBe(18);
    expect(X.map((v, i) => (v - 5) * (Y[i] - 18) + 0)).toEqual([9, -1, 0, 0, 9]);
    expect(covN(X, Y)).toBeCloseTo(3.4, 12);
    expect(covN(X.map((v) => v * 100), Y)).toBeCloseTo(340, 9);
    expect(sdN(X)).toBeCloseTo(2, 12);
    expect(sdN(Y)).toBeCloseTo(2, 12);
    expect(corr(X, Y)).toBeCloseTo(0.85, 12);
    const f = lesson.steps[stepIndex('korelacja') - 1].formulas!(runSteps(lesson, SEEDS[0]).states[stepIndex('korelacja')], makeEnv(SEEDS[0], {}));
    expect(f.map((x) => x.result.text)).toEqual(['2', '2', '0,85', '0,85']);
  });

  it('zadanie 2 (Tunel): odpowiedź 0,85; pomyłki 3 (kowariancja) i 1,13 (dzielniki pomieszane)', () => {
    const tx = [2, 4, 6, 8];
    const ty = [12, 11, 14, 15];
    const t = task<NumericTask>('1.10-z2');
    expect(t.answer).toBeCloseTo(corr(tx, ty), 9);
    expect(t.answerText).toBe('0,85');
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([3, 1.13]);
    expect(gradeTask(t, '0,85').correct).toBe(true);
    expect(gradeTask(t, '3').correct).toBe(false);
  });

  it('czwórka Anscombe’a: po przesunięciu y o 10 korelacja we wszystkich czterech 0,82 (scipy: 0,816)', () => {
    for (const q of ANSCOMBE_QUARTET) {
      const r = corr(q.x, q.y.map((v) => v + 10));
      expect(Math.abs(r - 0.816)).toBeLessThan(0.001);
    }
    const views = runSteps(lesson, SEEDS[0]).views[stepIndex('anscombe')];
    const titles = (views.actors.find((a) => a.kind === 'labels') as { items: Array<{ text: string }> }).items.map((l) => l.text);
    expect(titles).toEqual(['I · korelacja 0,82', 'II · korelacja 0,82', 'III · korelacja 0,82', 'IV · korelacja 0,82']);
  });

  it('klucze zadań 3 i 5: poprawna I; błędne fragmenty raportu s2, s3, s4', () => {
    const t3 = task<ChoiceTask>('1.10-z3');
    expect(t3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['I']);
    const t5 = task<FindErrorTask>('1.10-z5');
    expect(t5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4']);
  });
});

// ───────────────────────────── wzory i teksty ─────────────────────────────

describe('lekcja 1.10: pokazane składniki dają pokazany wynik', () => {
  it('kroki na ziarnach 1–20 (krok 7 przy kilku siłach); działania w tekstach kroków', () => {
    let checked = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const sila of seed <= 4 ? [-0.9, 0, 0.7, 0.9] : [0.7]) {
        const { states, env } = runSteps(lesson, seed, { sila });
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          for (const f of step.formulas?.(s, env) ?? []) expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
          checked += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, krok ${step.id}`);
          checked += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, krok ${step.id} (po co)`);
        });
      }
    }
    expect(checked).toBeGreaterThan(20);
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica (siatka ustawień), zadania i ściąga', () => {
    const grid: Params[] = [{}, { n: 10 }, { n: 1000 }, { ksztalt: 'uShape' }, { ksztalt: 'none', n: 30 }, { bot: true, botX: 5000 }, { sila: -0.95, n: 15 }];
    for (const seed of [1, 2, 12345]) {
      for (const over of grid) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        const s = lesson.sandbox.init(env);
        for (const f of lesson.sandbox.formulas!(s, env)) expectShownConsistent(f, `piaskownica ${seed} ${JSON.stringify(over)}`);
      }
    }
    for (const t of flattenTasks(lesson.tasks)) for (const h of [...t.hints, t.explanation]) expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
    for (const w of lesson.sheet.words) expectArithmetic(richToPlain(w.note ?? ''), `ściąga ${w.name}`);
  });
});

// ───────────────────────────── losowanie ─────────────────────────────

describe('lekcja 1.10: twierdzenia zależne od losowania', () => {
  it('niezależne przeliczenie: korelacja 200 sesji z surowych danych stanu (ziarna 1, 2, 12345)', () => {
    for (const seed of [1, 2, 12345]) {
      for (const sila of [0.7, -0.4]) {
        const { states, env } = runSteps(lesson, seed, { sila });
        const g = states[stepIndex('gora')] as State;
        const r = corr(g.slider!.pair.x, g.slider!.pair.y);
        const f = lesson.steps[stepIndex('gora') - 1].formulas!(g, env)[0];
        expect(Math.abs(f.result.value - r)).toBeLessThan(1e-4);
        const end = states[stepIndex('odpowiedz')] as State;
        const f9 = lesson.steps[stepIndex('odpowiedz') - 1].formulas!(end, env)[0];
        expect(Math.abs(f9.result.value - corr(end.big.x, end.big.y))).toBeLessThan(1e-4);
      }
    }
  });

  it('ziarna 1–40: przy sile 0,7 korelacja z danych 0,55–0,85 („wyraźnie, z dużym rozrzutem”, grzbiet wyraźny)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = lesson.setup(makeEnv(seed, {})) as State;
      const r = corr(s.big.x, s.big.y);
      expect(r, `ziarno ${seed}`).toBeGreaterThan(0.55);
      expect(r, `ziarno ${seed}`).toBeLessThan(0.85);
    }
  });

  it('ziarna 1–20: pułapki — trzy klasy (razem > 0,55, w klasach |r| < 0,25), litera U (połowy |r| > 0,5), bot (próg 600–1 300)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {});
      const hw = lesson.traps[0].demo!.init(env) as { r: number; rc: number[] };
      expect(hw.r).toBeGreaterThan(0.55);
      for (const r of hw.rc) expect(Math.abs(r)).toBeLessThan(0.25);
      const u = lesson.traps[1].demo!.init(env) as { halves: [number, number] };
      expect(u.halves[0]).toBeLessThan(-0.5);
      expect(u.halves[1]).toBeGreaterThan(0.5);
      const bt = task<ManipulationTask>('1.10-z4').demo.init(env) as { scan: { threshold: number | null; r0: number } };
      expect(bt.scan.threshold).not.toBeNull();
      expect(bt.scan.threshold!).toBeGreaterThanOrEqual(600);
      expect(bt.scan.threshold!).toBeLessThanOrEqual(1300);
    }
  });

  it('pułapka „litera U”: w lewej połowie przeważają małe pola dodatnie (dno U), ale suma pól jest ujemna dzięki dużym polom skrajnych sesji; w prawej suma dodatnia', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const u = lesson.traps[1].demo!.init(makeEnv(seed, {})) as { pair: { x: ArrayLike<number>; y: ArrayLike<number> } };
      const xs = Array.from(u.pair.x);
      const ys = Array.from(u.pair.y);
      const mx = xs.reduce((a, v) => a + v, 0) / xs.length;
      const my = ys.reduce((a, v) => a + v, 0) / ys.length;
      const areas = xs.map((x, i) => ({ left: x < mx, a: (x - mx) * (ys[i] - my) }));
      const left = areas.filter((p) => p.left).map((p) => p.a);
      const right = areas.filter((p) => !p.left).map((p) => p.a);
      const neg = left.filter((a) => a < 0);
      const pos = left.filter((a) => a > 0);
      expect(neg.length, `ziarno ${seed}`).toBeLessThan(pos.length);
      const meanAbs = (v: number[]): number => v.reduce((a, b) => a + Math.abs(b), 0) / v.length;
      expect(meanAbs(neg)).toBeGreaterThan(meanAbs(pos));
      expect(left.reduce((a, b) => a + b, 0)).toBeLessThan(0);
      expect(right.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    }
    const body = richToPlain(lesson.traps[1].body);
    expect(body).not.toMatch(/większość prostokątów/);
    expect(body).toMatch(/dna litery U dają małe pola/);
  });

  it('spacje po „=” w kroku 6 i po „:” w rozwiązaniu zadania 2', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const all = lesson.steps.map((st, i) => richToPlain(resolveText(st.what, states[i + 1], env))).join(' ');
    expect(all).not.toMatch(/\) =\d/);
    expect(all).toMatch(/odchylenie standardowe y\) = \d/);
    const sol = flattenTasks(lesson.tasks).flatMap((t) => ('solution' in t && Array.isArray(t.solution) ? t.solution : [])).map((x) => richToPlain(String(x))).join(' ');
    expect(sol).not.toMatch(/y\):\S/);
    expect(sol).toMatch(/y\): \S/);
  });

  it('przebieg domyślny: 200 sesji 0,66–0,74; zadanie 1 0,40–0,50; bot 800–1 100 (przy 5 000 ponad 0,8); trzy klasy 0,62–0,70; U |r| < 0,06', () => {
    const seed = lesson.defaultSeed!;
    const env = makeEnv(seed, {});
    const s = lesson.setup(env) as State;
    const r = corr(s.big.x, s.big.y);
    expect(r).toBeGreaterThan(0.66);
    expect(r).toBeLessThan(0.74);
    const t1 = task<NumericTask>('1.10-z1');
    const pair = t1.demo!.init(env) as { x: Float64Array; y: Float64Array };
    expect(corr(pair.x, pair.y)).toBeCloseTo(t1.answer, 9);
    expect(t1.answer).toBeGreaterThan(0.4);
    expect(t1.answer).toBeLessThan(0.5);
    const bt = task<ManipulationTask>('1.10-z4').demo.init(env) as { scan: { threshold: number; rs: number[] } };
    expect(bt.scan.threshold).toBeGreaterThanOrEqual(800);
    expect(bt.scan.threshold).toBeLessThanOrEqual(1100);
    expect(bt.scan.rs[bt.scan.rs.length - 1]).toBeGreaterThan(0.8);
    const hw = lesson.traps[0].demo!.init(env) as { r: number };
    expect(hw.r).toBeGreaterThan(0.62);
    expect(hw.r).toBeLessThan(0.7);
    const u = lesson.traps[1].demo!.init(env) as { st: { r: number } };
    expect(Math.abs(u.st.r)).toBeLessThan(0.06);
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 1.10: zadania', () => {
  it('manipulacja: na każdym ustawieniu suwaka zaliczone tylko najmniejsze z korelacją > 0,5; status prawdziwy', () => {
    const t = task<ManipulationTask>('1.10-z4');
    for (const seed of [lesson.defaultSeed!, 2, 12345]) {
      for (let botX = 500; botX <= 5000; botX += 100) {
        const env = makeEnv(seed, { botX });
        const st = t.demo.init(env) as { r: number; scan: { threshold: number | null } };
        const pair = (st as unknown as { pair: { x: Float64Array; y: Float64Array } }).pair;
        const r = corr(pair.x, pair.y);
        expect(Math.abs(r - st.r)).toBeLessThan(1e-9);
        const c = t.check(st, env);
        const smaller = Array.from({ length: (botX - 500) / 100 }, (_, k) => {
          const s2 = t.demo.init(makeEnv(seed, { botX: 500 + 100 * k })) as { r: number };
          return s2.r > 0.5;
        }).some(Boolean);
        expect(c.ok, `ziarno ${seed}, bot ${botX}`).toBe(r > 0.5 && !smaller);
        expect(c.status.includes('Przekracza'), `ziarno ${seed}, bot ${botX}`).toBe(r > 0.5);
      }
    }
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 1: mieści się ±0,1; typowe zaniżenie dostaje diagnozę', () => {
    const t = task<NumericTask>('1.10-z1');
    expect(gradeTask(t, String(t.answer + 0.08).replace('.', ',')).correct).toBe(true);
    const g = gradeTask(t, '0,15');
    expect(g.correct).toBe(false);
    expect(g.details.join(' ')).toContain('zaniżają');
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('lekcja 1.10: obraz', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów; klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, SEEDS[0]);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `${step.id}: czas klatki`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, SEEDS[0])).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki (także klatki animacji), piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => {
      problems.push(...labelProblems(spec, area.W, area.H, where));
    };
    for (const seed of [SEEDS[0], 2, 12345]) {
      for (const sila of [0.7, -0.9]) {
        const { states, env, views } = runSteps(lesson, seed, { sila });
        views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, siła ${sila}, pozycja ${i}`));
        lesson.steps.forEach((step, k) => {
          if (step.animate) for (const t of [0.25, 0.5, 0.75]) check(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki, `krok ${step.id}, t = ${t}`);
        });
      }
      for (const over of [{}, { widok3d: true }, { bot: true, botX: 5000 }, { bot: true, botX: 0, n: 20 }, { ksztalt: 'curvedIncreasing', n: 1000 }] as Params[]) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica ${seed} ${JSON.stringify(over)}`);
      }
      lesson.traps.forEach((tr, k) => {
        for (const over of [{}, { koloruj: true }, { botX: 5000 }, { wygiecie: 0 }] as Params[]) {
          const env = makeEnv(seed, { ...defaultParams(tr.demo!.params), ...over });
          check(tr.demo!.view(tr.demo!.init(env), env), AREA.pulapki, `pułapka ${k + 1} ${seed} ${JSON.stringify(over)}`);
        }
      });
      for (const t of flattenTasks(lesson.tasks)) {
        const demo = (t as { demo?: ManipulationTask['demo'] }).demo;
        if (!demo) continue;
        for (const botX of [500, 900, 5000]) {
          const env = makeEnv(seed, { botX });
          check(demo.view(demo.init(env), env), AREA.zadania, `zadanie ${t.id} ${seed} ${botX}`);
        }
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.10', () => {
    const texts: string[] = [];
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    }
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(5);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['kowariancja', 'korelacja', 'wykres punktowy']) expect(findTerm(id)?.lessons, id).toContain('1.10');
  });
});
