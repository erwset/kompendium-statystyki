/**
 * Lekcja 6.5 — testy szczegółowe (poza testem dymnym z describeLesson):
 * przeliczenie przedziałów i trafień z surowych danych stanu inną drogą niż model.ts, działania w tekstach i wzorach,
 * klucze odpowiedzi ze specyfikacji, zdania zależne od losowania na wielu ziarnach, suwaki kroków i zadania 3,
 * animacje i podpisy sceny, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_HITS, type State } from '../../src/lessons/6.5/lesson';
import { DEFAULT_SEED_6_5 } from '../../src/lessons/6.5/model';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const D = DEFAULT_SEED_6_5;
const SEEDS20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const at = (states: State[], id: string): State => states[idx(id)];
const r = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const Z = { 80: 1.28, 90: 1.64, 95: 1.96, 99: 2.58 } as Record<number, number>;

/** Średnia i odchylenie inną drogą: suma i suma kwadratów. */
function stats(xs: ArrayLike<number>, ddof: number): { mean: number; sd: number } {
  let s = 0;
  let q = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i];
    q += xs[i] * xs[i];
  }
  const n = xs.length;
  return { mean: s / n, sd: Math.sqrt(Math.max(0, q - (s * s) / n) / (n - ddof)) };
}

/** Przedział tygodnia k przeliczony niezależnie (te same zaokrąglenia co na ekranie). */
function iv(means: ArrayLike<number>, sds: ArrayLike<number>, n: number, k: number, z: number) {
  const m = r(means[k], 2);
  const se = r(r(sds[k], 2) / r(Math.sqrt(n), 2), 3);
  const half = r(z * se, 2);
  return { m, se, half, lo: r(m - half, 2), hi: r(m + half, 2) };
}
function hitsOf(st: State, z: number, count = 100): { hits: number; avg: number } {
  const truth = r(stats(st.pop.values, 0).mean, 2);
  let hits = 0;
  let sum = 0;
  for (let k = 0; k < count; k++) {
    const v = iv(st.weeks.means, st.weeks.sds, st.weeks.n, k, z);
    if (v.lo <= truth + 1e-9 && truth <= v.hi + 1e-9) hits++;
    sum += v.half;
  }
  return { hits, avg: sum / count };
}

/** Wzór jako działanie z pokazanych liczb. */
function formulaProblem(f: LiveFormula, where: string): string | null {
  const parts = f.expr.map((t) => (typeof t !== 'string' ? `(${parseNumber(t.text)})` : t.replace(/×/g, '*').replace(/−/g, '-')));
  const v = Function(`return ${parts.join(' ')}`)() as number;
  const txt = f.result.text;
  const pct = txt.endsWith('%');
  const d = (/,(\d+)/.exec(txt)?.[1] ?? '').length;
  const shown = parseNumber(txt)!;
  const ok = Math.abs(r(pct ? v * 100 : v, d) - (pct ? shown * 100 : shown)) < 1e-6;
  return ok ? null : `${where}: „${f.result.label}” ${parts.join(' ')} = ${txt}`;
}

describe('lekcja 6.5 — rachunki', () => {
  it('przebieg domyślny jest typowy (kryteria wyboru ziarna)', () => {
    const { states } = runSteps(lesson, D);
    const st = states[0];
    const pop = stats(st.pop.values, 0);
    expect(r(pop.sd, 2)).toBe(3.88);
    expect(Math.abs(pop.mean - 20.05)).toBeLessThan(0.05);
    const first = stats(st.report.first, 1);
    const v = iv([first.mean], [first.sd], 50, 0, 1.96);
    expect([r(v.m, 1), r(v.lo, 1), r(v.hi, 1)]).toEqual([19.9, 18.8, 21]);
    const h = hitsOf(st, 1.96);
    expect(h.hits).toBeGreaterThanOrEqual(94);
    expect(h.hits).toBeLessThanOrEqual(96);
    expect(r(h.avg, 2)).toBeCloseTo(1.08, 1);
    expect(hitsOf(at(states, 'poziom'), 1.28).hits).toBeGreaterThanOrEqual(76);
  });

  it('wzory kroków zgadzają się z przeliczeniem z surowych danych (3 ziarna)', () => {
    for (const seed of [D, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[0];
      const first = stats(st.report.first, 1);
      const v = iv([first.mean], [first.sd], 50, 0, 1.96);
      const F = (id: string): LiveFormula[] => lesson.steps[idx(id) - 1].formulas!(at(states, id), env);
      expect(F('przedzial').map((f) => f.result.value)).toEqual([v.se, v.half, v.lo, v.hi].map((x) => expect.closeTo(x, 9)));
      const h = hitsOf(at(states, 'sto'), 1.96);
      expect(F('sto')[0].result.value).toBeCloseTo(h.hits / 100, 9);
      expect(F('poziom')[1].result.value).toBeCloseTo(h.avg, 9);
      const truth = r(stats(st.pop.values, 0).mean, 2);
      expect(F('dlaczego')[2].result.value).toBeCloseTo(r(Math.abs(v.m - truth), 2), 9);
      let inside = 0;
      for (const x of st.pop.values) if (x >= v.lo && x <= v.hi) inside++;
      expect(F('odpowiedz')[0].result.value).toBeCloseTo(inside / 2000, 9);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–20)', () => {
    const problems: string[] = [];
    let found = 0;
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((s, i) => {
        const st = states[i + 1];
        for (const t of [s.what, s.why]) found += expectArithmetic(richToPlain(resolveText(t, st, env)), `ziarno ${seed}, krok ${s.id}`);
        for (const f of s.formulas?.(st, env) ?? []) {
          const p = formulaProblem(f, `ziarno ${seed}, krok ${s.id}`);
          if (p) problems.push(p);
        }
      });
    }
    expect(found).toBeGreaterThan(100);
    const statics = [
      ...lesson.traps.map((t) => t.body),
      ...flattenTasks(lesson.tasks).flatMap((t) => [t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : [])]),
      ...lesson.sheet.words.map((w) => w.note ?? ''),
    ];
    statics.forEach((t, i) => expectArithmetic(richToPlain(t), `teksty stałe ${i}`));
    const demos: Array<[Demo<unknown>, Record<string, unknown>]> = [[lesson.sandbox, {}], [lesson.sandbox, { populacja: 'dlugosc', n: 10, ile: '1000' }], ...lesson.traps.map((t) => [t.demo!, {}] as [Demo<unknown>, Record<string, unknown>])];
    for (const t of flattenTasks(lesson.tasks)) if ('demo' in t && t.demo) demos.push([t.demo as Demo<unknown>, {}]);
    for (const [demo, p] of demos) {
      const env = makeEnv(D, { ...defaultParams(demo.params), ...(p as object) });
      const st = demo.init(env);
      for (const f of demo.formulas?.(st, env) ?? []) {
        const pr = formulaProblem(f, 'pokaz');
        if (pr) problems.push(pr);
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('klucze odpowiedzi i liczby ze specyfikacji', () => {
    const tasks = flattenTasks(lesson.tasks);
    const z4 = tasks.find((t) => t.id === '6.5-z4') as NumericTask;
    expect(z4.answer).toBeCloseTo(21.38, 9);
    expect(z4.mistakes![0].value).toBeCloseTo(28.24, 9);
    const z3 = tasks.find((t) => t.id === '6.5-z3') as ManipulationTask;
    expect(z3.samples.correct).toEqual({ poziom: 95, n: 250 });
    expect(richToPlain(z3.hints[2])).toContain('= 231');
    const z1 = tasks.find((t) => t.id === '6.5-z1');
    expect(z1 && z1.kind === 'znajdz-blad' && z1.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4', 's5']);
    expect(richToPlain(z1!.explanation)).toContain('ok. 21%');
    expect(richToPlain(z1!.explanation)).toContain('ok. 83%');
    expect(richToPlain(lesson.traps[2].body)).toContain('= 0,834');
    const z2 = tasks.find((t) => t.id === '6.5-z2') as PredictTask;
    const env = makeEnv(D, {});
    const st = z2.demo!.init(env);
    expect(z2.reveal(20, st, env).verdict).toBe('trafione');
    expect(z2.reveal(5, st, env).verdict).toBe('daleko');
    expect(richToPlain(z2.reveal(5, st, env).comment)).toContain('cecha poziomu 95%');
  });

  it('zdania zależne od losowania są prawdziwe na wielu ziarnach', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_HITS)!.predict!;
    const z2 = flattenTasks(lesson.tasks).find((t) => t.id === '6.5-z2') as PredictTask;
    let pairSum = 0;
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed);
      const h = hitsOf(at(states, 'sto'), 1.96).hits;
      expect(h, `ziarno ${seed}`).toBeGreaterThanOrEqual(86);
      expect(p.reveal(95, at(states, 'sto'), env).verdict).toBe('trafione');
      expect(p.reveal(100, at(states, 'sto'), env).verdict).toBe('daleko');
      // „przedziały 80% chybiają ok. 20 razy na 100”
      const m80 = 100 - hitsOf(at(states, 'sto'), 1.28).hits;
      expect(m80, `ziarno ${seed}`).toBeGreaterThan(8);
      expect(m80, `ziarno ${seed}`).toBeLessThan(33);
      const denv = makeEnv(seed, {});
      const ds = z2.demo!.init(denv);
      expect(Number.isFinite(parseNumber(z2.reveal(20, ds, denv).truthText.split(' ')[0])!)).toBe(true);
      const r3 = lesson.traps[2].demo!;
      const rd = r3.readouts!(r3.actions![0].run(r3.init(denv), denv).next().value as never, denv);
      pairSum += rd[1].value!;
    }
    // pułapka 3: średnio ok. 83% par
    expect(Math.abs(pairSum / SEEDS20.length - 0.834)).toBeLessThan(0.015);
  }, LESSON_TEST_TIMEOUT);

  it('suwaki kroków: poziom i liczebność przy każdym ustawieniu', () => {
    for (const poziom of [80, 90, 95, 99]) {
      const { states, env } = runSteps(lesson, D, { poziom });
      const st = at(states, 'poziom');
      expect(st.level).toBe(poziom);
      const f = lesson.steps[idx('poziom') - 1].formulas!(st, env);
      expect(f[0].result.value).toBeCloseTo(hitsOf(st, Z[poziom]).hits / 100, 9);
      const txt = richToPlain(resolveText(lesson.steps[idx('poziom') - 1].what, st, env));
      expect(/NaN|undefined/.test(txt)).toBe(false);
    }
    const avgs: number[] = [];
    for (const n of [25, 50, 100, 200]) {
      const { states } = runSteps(lesson, D, { n });
      const st = at(states, 'liczebnosc');
      expect(st.weeks.n).toBe(n);
      const h = hitsOf(st, 1.96);
      expect(h.hits).toBeGreaterThanOrEqual(86);
      avgs.push(h.avg);
    }
    // przedziały kurczą się jak 1 / pierwiastek z liczebności
    for (let i = 1; i < avgs.length; i++) expect(avgs[i - 1] / avgs[i]).toBeCloseTo(Math.SQRT2, 0);
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 3: status prawdziwy przy każdym ustawieniu suwaków (5 ziaren)', () => {
    const z3 = flattenTasks(lesson.tasks).find((t) => t.id === '6.5-z3') as ManipulationTask;
    const NS = [25, 50, 100, 150, 200, 250, 300, 400];
    for (const seed of [D, 1, 2, 3, 12345]) {
      for (const poziom of [80, 90, 95, 99]) {
        const fit = NS.map((n) => {
          const st = z3.demo.init(makeEnv(seed, { poziom, n })) as { weeks: State['weeks']; pop: State['pop'] };
          const s = { ...st, weeks: st.weeks } as unknown as State;
          return Math.round(hitsOf(s, Z[poziom]).avg * 1e6) <= 0.5e6;
        });
        const best = fit.indexOf(true);
        NS.forEach((n, i) => {
          const env = makeEnv(seed, { poziom, n });
          const res = z3.check(z3.demo.init(env), env);
          // wyższy poziom niż 95% nigdy nie jest zaliczony: przy 95% zawsze wystarcza mniej sesji
          expect(res.ok, `ziarno ${seed}, ${poziom}%, n = ${n}`).toBe(poziom === 95 && fit[i] && best === i);
          if (poziom === 99 && fit[i]) expect(richToPlain(res.status)).toContain('Ustaw 95%');
          expect(/NaN|undefined/.test(richToPlain(res.status))).toBe(false);
        });
        if (poziom === 95) expect(NS[best], `ziarno ${seed}`).toBe(250);
      }
    }
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 6.5 — scena', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez znikania aktorów', () => {
    const { states, env, views } = runSteps(lesson, D);
    lesson.steps.forEach((s, k) => {
      if (!s.animate) return;
      expect(s.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(s.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      expect(s.animate.lead).toBeDefined();
    });
    expect(animationContinuityProblems(lesson, D)).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('podpisy nie nachodzą na siebie i nie wychodzą poza kadr', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => {
      problems.push(...labelProblems(spec, area.W, area.H, where));
    };
    for (const seed of [D, 2, 12345]) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
      lesson.steps.forEach((s, k) => {
        if (s.animate) for (const t of [0.1, 0.5, 0.9]) check(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki, `krok ${s.id}, t = ${t}`);
      });
    }
    for (const poziom of [80, 99]) check(runSteps(lesson, D, { poziom }).views[idx('poziom')], AREA.kroki, `poziom ${poziom}`);
    for (const n of [25, 200]) check(runSteps(lesson, D, { n }).views[idx('liczebnosc')], AREA.kroki, `n = ${n}`);
    const demoCheck = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, variants: Array<Record<string, unknown>>): void => {
      for (const p of variants) {
        const env = makeEnv(D, { ...defaultParams(demo.params), ...(p as object) });
        let st = demo.init(env);
        check(demo.view(st, env), area, `${where} ${JSON.stringify(p)}`);
        for (const a of demo.actions ?? []) {
          const g = a.run(st, env);
          let x = g.next();
          while (!x.done) x = g.next();
          st = x.value;
        }
        check(demo.view(st, env), area, `${where} po akcjach ${JSON.stringify(p)}`);
      }
    };
    demoCheck(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, { n: 10, poziom: 99 }, { n: 400, poziom: 80 }, { ile: '20' }, { ile: '1000' }, { populacja: 'dlugosc' }, { populacja: 'dlugosc', n: 10, poziom: 99 }]);
    lesson.traps.forEach((t, i) => demoCheck(t.demo!, AREA.pulapki, `pułapka ${i + 1}`, [{}]));
    for (const t of flattenTasks(lesson.tasks)) {
      const demo = 'demo' in t ? (t.demo as Demo<unknown> | undefined) : undefined;
      if (demo) demoCheck(demo, AREA.zadania, `zadanie ${t.id}`, t.id === '6.5-z3' ? [{}, { poziom: 99, n: 25 }, { poziom: 80, n: 400 }] : [{}]);
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji mają lekcję 6.5', () => {
    const { states, env } = runSteps(lesson, D);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links).toEqual(expect.arrayContaining(['przedział ufności', 'poziom ufności', 'mnożnik przedziału', 'pokrycie']));
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['przedział ufności', 'poziom ufności', 'mnożnik przedziału', 'pokrycie']) expect(findTerm(id)?.lessons).toContain('6.5');
  });
});

describe('lekcja 6.5 — pułapki', () => {
  it('pułapka 2: cały odcinek porównany z pasem 95% sesji (pierwiastek z liczebności, ok. 7 razy)', () => {
    const body = richToPlain(lesson.traps[1].body);
    expect(body).toContain('cały odcinek jest ok. 7 razy węższy');
    expect(body).not.toContain('3,6 raza');
  });
});

describe('zadanie 5 nie przeczy krokowi „liczebnosc” (poprawka recenzji)', () => {
  it('opcja „proba” i wyjaśnienie mówią o niższym pokryciu przy 25 sesjach (ok. 94 na 100)', () => {
    const t = lesson.tasks.find((x) => x.id === '6.5-z5')!;
    if (t.kind !== 'wybor') throw new Error('6.5-z5 nie jest wyborem');
    const why = richToPlain(t.options.find((o) => o.id === 'proba')!.why);
    const expl = richToPlain(t.explanation);
    for (const text of [why, expl]) {
      expect(text).toContain('25 sesjach');
      expect(text).toContain('ok. 94');
      expect(text).toContain('lekcji 6.6');
      expect(text).not.toContain('przy każdej liczebności');
    }
  });
});
