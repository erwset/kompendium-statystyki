/**
 * Lekcja 6.6 — testy szczegółowe (poza testem dymnym z describeLesson):
 * przeliczenie przedziałów i trafień z surowych danych stanu inną drogą niż model.ts, działania w tekstach i wzorach,
 * klucze odpowiedzi i liczby ze specyfikacji (dokładne pokrycie liczone tu osobno), zdania zależne od losowania
 * na wielu ziarnach, suwak pułapki 3, animacje i podpisy sceny, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_MEAN, PREDICT_WALD, type State } from '../../src/lessons/6.6/lesson';
import { DEFAULT_SEED_6_6 } from '../../src/lessons/6.6/model';
import { trap3Numbers } from '../../src/lessons/6.6/traps';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const D = DEFAULT_SEED_6_6;
const SEEDS20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const at = (states: State[], id: string): State => states[idx(id)];
const r = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const T9 = 2.262;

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

/** Przedział średniej z 10 sesji (te same zaokrąglenia co na ekranie). */
function iv10(m: number, s: number, mult: number) {
  const est = r(m, 2);
  const se = r(r(s, 2) / 3.16, 3);
  const half = r(mult * se, 2);
  return { est, se, half, lo: r(est - half, 2), hi: r(est + half, 2) };
}
function meanHitsOf(st: State, mult: number): number {
  const truth = r(stats(st.pop.values, 0).mean, 2);
  let h = 0;
  for (let k = 0; k < 100; k++) {
    const v = iv10(st.samples.means[k], st.samples.sds[k], mult);
    if (v.lo <= truth + 1e-9 && truth <= v.hi + 1e-9) h++;
  }
  return h;
}
function waldHitsOf(st: State): number {
  let h = 0;
  for (const k of st.counts) {
    const p = r((100 * k) / 200, 2);
    const half = r(1.96 * r(100 * Math.sqrt(((k / 200) * (1 - k / 200)) / 200), 4), 2);
    if (r(p - half, 2) <= 1.5 + 1e-9 && 1.5 <= r(p + half, 2) + 1e-9) h++;
  }
  return h;
}

/** Dokładne pokrycie liczone tu osobno: szansa dwumianowa przez logarytmy, przedziały wprost ze wzoru. */
function lnFact(n: number): number {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
}
function coverage(n: number, p: number, wilson: boolean, z = 1.96): number {
  let out = 0;
  for (let k = 0; k <= Math.min(n, 60); k++) {
    const ph = k / n;
    const c = wilson ? (k + (z * z) / 2) / (n + z * z) : ph;
    const h = wilson ? (z / (n + z * z)) * Math.sqrt((k * (n - k)) / n + (z * z) / 4) : z * Math.sqrt((ph * (1 - ph)) / n);
    if (c - h <= p && p <= c + h) out += Math.exp(lnFact(n) - lnFact(k) - lnFact(n - k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  }
  return out;
}

/** Wzór jako działanie z pokazanych liczb (z nawiasami i pierwiastkiem). */
function formulaProblem(f: LiveFormula, where: string): string | null {
  const parts = f.expr.map((t) => (typeof t !== 'string' ? `(${parseNumber(t.text)})` : t === 'pierwiastek z (' ? 'Math.sqrt(' : t.replace(/×/g, '*').replace(/−/g, '-')));
  const v = Function(`return ${parts.join(' ')}`)() as number;
  const txt = f.result.text;
  const pct = txt.endsWith('%');
  const d = (/,(\d+)/.exec(txt)?.[1] ?? '').length;
  const shown = parseNumber(txt)!;
  const ok = Math.abs(r(pct ? v * 100 : v, d) - (pct ? shown * 100 : shown)) < 1e-6;
  return ok ? null : `${where}: „${f.result.label}” ${parts.join(' ')} = ${txt}`;
}

const allDemos = (): Array<[string, Demo<unknown>]> => {
  const out: Array<[string, Demo<unknown>]> = [['piaskownica', lesson.sandbox], ...lesson.traps.map((t, i) => [`pułapka ${i + 1}`, t.demo!] as [string, Demo<unknown>])];
  for (const t of flattenTasks(lesson.tasks)) if ('demo' in t && t.demo) out.push([`zadanie ${t.id}`, t.demo as Demo<unknown>]);
  return out;
};

describe('lekcja 6.6 — rachunki', () => {
  it('przebieg domyślny jest typowy (kryteria wyboru ziarna)', () => {
    const st = runSteps(lesson, D).states[0];
    const pop = stats(st.pop.values, 0);
    expect(Math.abs(pop.mean - 20.05)).toBeLessThan(0.1);
    expect(Math.abs(pop.sd - 3.88)).toBeLessThan(0.1);
    const f = stats(st.samples.first, 1);
    expect(f.mean).toBeGreaterThan(19.6);
    expect(f.mean).toBeLessThan(20.2);
    expect(f.sd).toBeGreaterThan(3.75);
    expect(f.sd).toBeLessThan(4.1);
    expect([91, 92]).toContain(meanHitsOf(st, 1.96));
    expect(meanHitsOf(st, T9)).toBeGreaterThanOrEqual(95);
    expect(waldHitsOf(st)).toBeGreaterThanOrEqual(79);
    expect(waldHitsOf(st)).toBeLessThanOrEqual(81);
    const t = iv10(f.mean, f.sd, T9);
    expect(Math.abs(t.lo - 17.1)).toBeLessThan(0.4);
    expect(Math.abs(t.hi - 22.7)).toBeLessThan(0.4);
  });

  it('wzory kroków zgadzają się z przeliczeniem z surowych danych (3 ziarna)', () => {
    for (const seed of [D, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const F = (id: string): LiveFormula[] => lesson.steps[idx(id) - 1].formulas!(at(states, id), env);
      const st = states[0];
      const f = stats(st.samples.first, 1);
      const z = iv10(f.mean, f.sd, 1.96);
      const t = iv10(f.mean, f.sd, T9);
      expect(F('srednia').map((x) => x.result.value)).toEqual([z.se, z.half, z.lo, z.hi, meanHitsOf(st, 1.96) / 100].map((x) => expect.closeTo(x, 9)));
      expect(F('mnoznik').map((x) => x.result.value)).toEqual([9, t.half, t.lo, t.hi, meanHitsOf(st, T9) / 100].map((x) => expect.closeTo(x, 9)));
      expect(F('naiwny').at(-1)!.result.value).toBeCloseTo(waldHitsOf(st) / 100, 9);
      expect(st.samples.means[0]).toBeCloseTo(f.mean, 9);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–20)', () => {
    const problems: string[] = [];
    let found = 0;
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed);
      found += expectArithmetic(richToPlain(resolveText(lesson.question, states[0], env)), 'pytanie');
      lesson.steps.forEach((s, i) => {
        const st = states[i + 1];
        for (const t of [s.what, s.why]) found += expectArithmetic(richToPlain(resolveText(t, st, env)), `ziarno ${seed}, krok ${s.id}`);
        for (const f of s.formulas?.(st, env) ?? []) {
          const p = formulaProblem(f, `ziarno ${seed}, krok ${s.id}`);
          if (p) problems.push(p);
        }
      });
    }
    expect(found).toBeGreaterThan(200);
    const statics = [
      ...lesson.traps.flatMap((t) => [t.body, t.claim, t.watch ?? '']),
      ...flattenTasks(lesson.tasks).flatMap((t) => [t.prompt, t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : []), ...(t.kind === 'znajdz-blad' ? [t.correctReasoning, ...t.segments.map((g) => g.why)] : [])]),
      ...lesson.sheet.words.flatMap((w) => [w.formula, w.note ?? '']),
    ];
    statics.forEach((t, i) => expectArithmetic(richToPlain(t), `teksty stałe ${i}`));
    const variants: Array<Record<string, unknown>> = [{}, { miara: 'odsetek' }, { miara: 'roznica', metoda: 'zalecana' }, { miara: 'tempo', czas: 5 }, { miara: 'srednia', n: 3, poziom: 99 }];
    for (const [where, demo] of allDemos()) {
      for (const p of where === 'piaskownica' ? variants : [{}]) {
        const env = makeEnv(D, { ...defaultParams(demo.params), ...(p as object) });
        for (const f of demo.formulas?.(demo.init(env), env) ?? []) {
          const pr = formulaProblem(f, `${where} ${JSON.stringify(p)}`);
          if (pr) problems.push(pr);
        }
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('klucze odpowiedzi i liczby ze specyfikacji', () => {
    const { states, env } = runSteps(lesson, D);
    const F = (id: string): number[] => lesson.steps[idx(id) - 1].formulas!(at(states, id), env).map((f) => f.result.value);
    expect(F('naiwny').slice(0, 4)).toEqual([1.5, 0.8595, 1.68, -0.18]);
    const w = F('wilson');
    expect([r(w[4], 2), r(w[5], 2)]).toEqual([0.51, 4.32]);
    expect(F('roznica')).toEqual([0.55, 0.78, 1.55, 0.25, 3.35]);
    expect(F('tempo')).toEqual([0.3, 0.17, 0.155, 0.524]);
    const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id) - 1].why, at(states, id), env));
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id) - 1].what, at(states, id), env));
    expect(why('naiwny')).toContain('od 2 do 8');
    expect(why('naiwny')).toContain('80,0%');
    expect(why('wilson')).toContain('96,8%');
    expect(what('roznica')).toContain('stary od 19,49 do 21,71 ms, nowy od 17,69 do 19,91 ms');
    // dokładne pokrycie ze specyfikacji, liczone tu osobno
    const spec: Array<[number, number, number]> = [[0.005, 63.2, 92.0], [0.01, 86.5, 94.8], [0.015, 80.0, 96.8], [0.05, 92.6, 96.7], [0.3, 94.4, 94.7]];
    for (const [p, a, b] of spec.slice(0, 4)) expect([r(100 * coverage(200, p, false), 1), r(100 * coverage(200, p, true), 1)]).toEqual([a, b]);
    const tasks = flattenTasks(lesson.tasks);
    const num = (id: string): NumericTask => tasks.find((t) => t.id === id) as NumericTask;
    expect(r(num('6.6-z1a').answer, 2)).toBe(3.18);
    expect(r(num('6.6-z1b').answer, 2)).toBe(0.51);
    expect(r(num('6.6-z2').answer, 2)).toBe(23.13);
    expect(num('6.6-z2').mistakes![0].value).toBeCloseTo(22.96, 9);
    expect(r(num('6.6-z5').answer, 3)).toBe(0.092);
    const z4 = tasks.find((t) => t.id === '6.6-z4') as FindErrorTask;
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's5']);
    const z3 = tasks.find((t) => t.id === '6.6-z3') as PredictTask;
    expect(richToPlain(z3.explanation)).toContain('86,5%');
    const denv = makeEnv(D, {});
    const ds = z3.demo!.init(denv);
    expect(z3.reveal(85, ds, denv).verdict).toBe('trafione');
    expect(z3.reveal(50, ds, denv).verdict).toBe('daleko');
    expect(z3.reveal(94, ds, denv).verdict).toBe('blisko');
    expect(richToPlain(z3.reveal(95, ds, denv).comment)).toContain('dzwonem');
    // nazwana pomyłka 95 (i 96–97) — „daleko” przy każdym ziarnie
    for (const seed of SEEDS20) {
      const e = makeEnv(seed, {});
      const st = z3.demo!.init(e);
      for (const a of [95, 96, 97]) expect(z3.reveal(a, st, e).verdict, `ziarno ${seed}, ${a}`).toBe('daleko');
    }
  });

  it('zdania zależne od losowania są prawdziwe na wielu ziarnach', () => {
    const pm = lesson.steps.find((s) => s.predict?.id === PREDICT_MEAN)!.predict!;
    const pw = lesson.steps.find((s) => s.predict?.id === PREDICT_WALD)!.predict!;
    for (const seed of [...SEEDS20, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[0];
      const hz = meanHitsOf(st, 1.96);
      const ht = meanHitsOf(st, T9);
      expect(ht, `ziarno ${seed}`).toBeGreaterThanOrEqual(hz);
      expect(hz, `ziarno ${seed}`).toBeGreaterThan(82);
      const hw = waldHitsOf(st);
      expect(hw, `ziarno ${seed}`).toBeGreaterThan(68);
      expect(hw, `ziarno ${seed}`).toBeLessThan(92);
      expect(pm.reveal(91, at(states, 'srednia'), env).verdict).toBe('trafione');
      expect(pm.reveal(95, at(states, 'srednia'), env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(pw.reveal(80, at(states, 'naiwny'), env).verdict).toBe('trafione');
      expect(pw.reveal(95, at(states, 'naiwny'), env).verdict).toBe('daleko');
      const why = richToPlain(resolveText(lesson.steps[idx('srednia') - 1].why, at(states, 'srednia'), env));
      expect(/NaN|undefined/.test(why)).toBe(false);
      // odpowiedź: przedział średniej z mnożnikiem t leży mniej więcej w 17–23 ms
      const f = stats(st.samples.first, 1);
      const t = iv10(f.mean, f.sd, T9);
      expect(t.lo, `ziarno ${seed}`).toBeGreaterThan(13);
      expect(t.hi, `ziarno ${seed}`).toBeLessThan(27);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pułapka 3: napisy zmieniają się przy 2,20/2,25 i 1,55/1,60 ms (każde ustawienie suwaka)', () => {
    const demo = lesson.traps[2].demo!;
    for (let i = 0; i <= 60; i++) {
      const d = i / 20;
      const env = makeEnv(D, { d });
      const st = demo.init(env) as { d: number };
      expect(st.d).toBeCloseTo(d, 9);
      const x = trap3Numbers(st.d);
      const oldLo = r(r(18.8 + d, 2) - 1.11, 2);
      expect(x.overlap, `d = ${d}`).toBe(oldLo <= 19.91 + 1e-9);
      expect(x.coversZero, `d = ${d}`).toBe(r(r(18.8 + d, 2) - 18.8, 2) - 1.55 <= 1e-9);
      expect(x.overlap).toBe(i <= 44);
      expect(x.coversZero).toBe(i <= 31);
      const ro = demo.readouts!(st, env).map((q) => q.text).join(' ');
      expect(ro).toContain(x.overlap ? 'nakładają się' : 'rozdzielne');
    }
    expect(richToPlain(lesson.traps[2].body)).toContain('od ok. 1,60 do 2,20 ms');
  });
});

describe('lekcja 6.6 — scena', () => {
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
    const variants: Record<string, Array<Record<string, unknown>>> = {
      piaskownica: [{}, { miara: 'odsetek' }, { miara: 'odsetek', nOdsetek: 20, p: 0.2, poziom: 99 }, { miara: 'odsetek', nOdsetek: 2000, p: 50 }, { miara: 'roznica', n: 3 }, { miara: 'tempo', czas: 5 }, { miara: 'tempo', czas: 200, metoda: 'zalecana' }, { n: 200, poziom: 90 }],
      'pułapka 1': [{}, { n: 5, mnoznik: 't' }],
      'pułapka 2': [{}, { p: 0.5 }],
      'pułapka 3': [{ d: 0 }, { d: 1.8 }, { d: 3 }],
    };
    for (const [where, demo] of allDemos()) {
      const area = where === 'piaskownica' ? AREA.piaskownica : where.startsWith('pułapka') ? AREA.pulapki : AREA.zadania;
      for (const p of variants[where] ?? [{}]) {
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
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji mają lekcję 6.6', () => {
    const { states, env } = runSteps(lesson, D);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    const own = ['przedział naiwny', 'przedział Wilsona', 'błąd standardowy różnicy', 'przedział dokładny dla tempa'];
    expect(links).toEqual(expect.arrayContaining(own));
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of own) expect(findTerm(id)?.lessons).toContain('6.6');
  });
});
