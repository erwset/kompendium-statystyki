/**
 * Lekcja 6.2 — testy szczegółowe (poza testem dymnym z describeLesson):
 * przeliczenie wyników z surowych danych stanu inną drogą niż model.ts, działania w tekstach i wzorach,
 * klucze odpowiedzi ze specyfikacji, zdania zależne od losowania na wielu ziarnach, suwak kroku 3,
 * animacje i podpisy sceny, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_100, type State } from '../../src/lessons/6.2/lesson';
import { DEFAULT_SEED_6_2 } from '../../src/lessons/6.2/model';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const D = DEFAULT_SEED_6_2;
const N = 25;
const SEEDS20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const at = (states: State[], id: string): State => states[idx(id)];
const r2 = (x: number): number => Math.round(x * 100) / 100;

/** Średnia i odchylenie liczone inną drogą: suma i suma kwadratów. */
function stats(xs: ArrayLike<number>, ddof: number): { mean: number; sd: number } {
  let s = 0;
  let q = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i];
    q += xs[i] * xs[i];
  }
  const n = xs.length;
  return { mean: s / n, sd: Math.sqrt((q - (s * s) / n) / (n - ddof)) };
}

/** Wyniki prób przeliczone z numerów sesji w stanie. */
function trialResults(st: State, n: number, idxArr: Uint32Array): { means: number[]; sds: number[]; props: number[] } {
  const means: number[] = [];
  const sds: number[] = [];
  const props: number[] = [];
  for (let k = 0; k * n < idxArr.length; k++) {
    const vals: number[] = [];
    let c = 0;
    for (let i = 0; i < n; i++) {
      vals.push(st.pop.frame[idxArr[k * n + i]]);
      c += st.pop.clip[idxArr[k * n + i]];
    }
    const s = stats(vals, 1);
    means.push(s.mean);
    sds.push(s.sd);
    props.push(c / n);
  }
  return { means, sds, props };
}

/** Wzór jako działanie z pokazanych liczb: wynik po zaokrągleniu do pokazanych miejsc. */
function formulaProblem(f: LiveFormula, where: string): string | null {
  const parts = f.expr.map((t) => {
    if (typeof t !== 'string') return `(${parseNumber(t.text)})`;
    if (t === 'pierwiastek z (') return 'Math.sqrt(';
    if (t === 'do kwadratu') return '**2';
    return t.replace(/×/g, '*').replace(/−/g, '-');
  });
  const v = Function(`return ${parts.join(' ')}`)() as number;
  const txt = f.result.text;
  const d = (/,(\d+)/.exec(txt)?.[1] ?? '').length;
  const ok = Math.abs(Math.round(v * 10 ** d) / 10 ** d - parseNumber(txt)!) < 1e-6;
  return ok ? null : `${where}: „${f.result.label}” ${parts.join(' ')} = ${txt}`;
}

describe('lekcja 6.2 — rachunki', () => {
  it('przebieg domyślny jest typowy (kryteria wyboru ziarna)', () => {
    const { states } = runSteps(lesson, D);
    const st = states[0];
    const pop = stats(st.pop.frame, 0);
    expect(r2(pop.sd)).toBe(3.88);
    expect(Math.abs(pop.mean - 20.05)).toBeLessThan(0.025);
    const r = trialResults(st, N, st.base.idx);
    expect(Math.round(r.means[0] * 10) / 10).toBe(19.9);
    expect(Math.round(r.sds[0] * 10) / 10).toBe(4);
    const sim = stats(r.means, 0).sd;
    expect(sim).toBeGreaterThan(0.76);
    expect(sim).toBeLessThan(0.78);
    expect(r.props.reduce((a, x) => a + x, 0) / r.props.length).toBeCloseTo(0.3, 1);
  });

  it('wzory kroków zgadzają się z przeliczeniem z surowych danych (3 ziarna)', () => {
    for (const seed of [D, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[0];
      const pop = stats(st.pop.frame, 0);
      const r = trialResults(st, N, st.base.idx);
      const sim = stats(r.means, 0).sd;
      const F = (id: string): LiveFormula[] => lesson.steps[idx(id) - 1].formulas!(at(states, id), env);
      expect(F('nazwa')[0].result.value).toBeCloseTo(sim, 3);
      const sd = r2(pop.sd);
      const v = r2(sd * sd);
      const pier = F('pierwiastek').map((f) => f.result.value);
      expect(pier[0]).toBeCloseTo(N * v, 6);
      expect(pier[1]).toBeCloseTo(r2(Math.sqrt(N * v)), 6);
      expect(pier[3]).toBeCloseTo(sd / 5, 9);
      expect(F('jedna')[0].result.value).toBeCloseTo(r2(r.sds[0]) / 5, 9);
      const few = r.sds.slice(0, 20).map((x) => Math.round((r2(x) / 5) * 1000) / 1000);
      expect(F('waha')[0].result.value).toBeCloseTo(few.reduce((a, x) => a + x, 0) / 20, 9);
      const ods = F('odsetek').map((f) => f.result.value);
      expect(ods[0]).toBeCloseTo(Math.sqrt(0.21), 9);
      expect(ods[1]).toBeCloseTo(Math.sqrt(0.21 / 25), 9);
      expect(ods[2]).toBeCloseTo(stats(r.props, 0).sd, 3);
      expect(F('odpowiedz')[1].result.value).toBeCloseTo(100, 6);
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
    expect(found).toBeGreaterThan(150);
    const statics = [
      ...lesson.traps.map((t) => t.body),
      ...flattenTasks(lesson.tasks).flatMap((t) => [t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : [])]),
      ...lesson.sheet.words.map((w) => w.note ?? ''),
    ];
    statics.forEach((t, i) => expectArithmetic(richToPlain(t), `teksty stałe ${i}`));
    for (const demo of [lesson.sandbox, ...lesson.traps.map((t) => t.demo!)]) {
      const env = makeEnv(D, defaultParams(demo.params));
      const st = demo.init(env);
      for (const f of demo.formulas?.(st, env) ?? []) {
        const p = formulaProblem(f, 'pokaz');
        if (p) problems.push(p);
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('klucze odpowiedzi i liczby ze specyfikacji', () => {
    const tasks = flattenTasks(lesson.tasks);
    const z1a = tasks.find((t) => t.id === '6.2-z1a') as NumericTask;
    expect(z1a.answer).toBeCloseTo(0.5, 9);
    expect(z1a.mistakes![0].value).toBeCloseTo(0.125, 9);
    const z2 = tasks.find((t) => t.id === '6.2-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(2.5249, 3);
    expect(z2.mistakes![0].value).toBeCloseTo(1.0607, 3);
    expect((tasks.find((t) => t.id === '6.2-z3') as PredictTask).samples.correct).toBe(16);
    const z3 = tasks.find((t) => t.id === '6.2-z3') as PredictTask;
    expect(z3.reveal(4, undefined, makeEnv(D, {})).verdict).toBe('daleko');
    const z5 = tasks.find((t) => t.id === '6.2-z5') as ChoiceTask;
    expect(richToPlain(z5.options[0].why)).toContain('= 0,975');
    const z1b = tasks.find((t) => t.id === '6.2-z1b') as PredictTask;
    expect(richToPlain(z1b.hints[2])).toContain('= 46 średnich');
    const trap2 = lesson.traps[1];
    expect(richToPlain(trap2.body)).toContain('5,57 / 5 = 1,11 ms');
    expect(richToPlain(trap2.body)).toContain('= 1,91 ms');
    expect(richToPlain(lesson.traps[0].body)).toContain('3,9 / 20 = 0,195 ms');
    for (const [choice, schemat] of [[1.11, 'a'], [1.91, 'b']] as const) {
      const env = makeEnv(D, { schemat });
      const r = trap2.demo!.readouts!(trap2.demo!.init(env), env);
      expect(Math.abs(r[1].value! - choice)).toBeLessThan(0.02);
      expect(Math.abs(r[2].value! - choice) / choice).toBeLessThan(0.08);
    }
    for (const baza of ['2000', '20000', '200000']) {
      const env = makeEnv(D, { baza });
      const r = lesson.traps[2].demo!.readouts!(lesson.traps[2].demo!.init(env), env);
      expect(Math.abs(r[0].value! - 0.385)).toBeLessThan(0.025);
    }
  }, LESSON_TEST_TIMEOUT);

  it('zdania zależne od losowania są prawdziwe na wielu ziarnach', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_100)!.predict!;
    const z1b = flattenTasks(lesson.tasks).find((t) => t.id === '6.2-z1b') as PredictTask;
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[0];
      const pop = stats(st.pop.frame, 0);
      const sim = stats(trialResults(st, N, st.base.idx).means, 0).sd;
      // krok 2: „zgadzają się do szumu symulacji”
      expect(Math.abs(sim - pop.sd / 5) / (pop.sd / 5), `ziarno ${seed}`).toBeLessThan(0.07);
      // predykcja: 0,39 trafione, 0,19 nie
      expect(p.reveal(0.39, at(states, 'cztery'), env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(p.reveal(0.19, at(states, 'cztery'), env).verdict, `ziarno ${seed}`).toBe('daleko');
      // zadanie 1b: liczba z symulacji w okolicy rachunku
      const denv = makeEnv(seed, {});
      const ds = z1b.demo!.init(denv) as { trials: { means: Float64Array }; pop: { mean: number } };
      let far = 0;
      for (const m of ds.trials.means) if (Math.abs(m - ds.pop.mean) > 1) far++;
      expect(far, `ziarno ${seed}`).toBeGreaterThan(22);
      expect(far, `ziarno ${seed}`).toBeLessThan(75);
      // krok 5: szacunki z 20 prób rozrzucone, ale tego samego rzędu
      const e = lesson.steps[idx('waha') - 1].formulas!(at(states, 'waha'), env)[0].result.value;
      expect(Math.abs(e - sim) / sim).toBeLessThan(0.15);
    }
  }, LESSON_TEST_TIMEOUT);

  it('suwak w kroku 3: wzór, symulacja i poprawka przy każdej liczebności', () => {
    for (const n of [4, 9, 16, 25, 49, 100, 196, 400]) {
      const { states, env } = runSteps(lesson, D, { n });
      const st = at(states, 'cztery');
      expect(st.slide!.n).toBe(n);
      const f = lesson.steps[idx('cztery') - 1].formulas!(st, env);
      const sd = r2(stats(st.pop.frame, 0).sd);
      expect(f[0].result.value).toBeCloseTo(sd / Math.sqrt(n), 9);
      const sim = stats(trialResults(st, n, st.slide!.idx).means, 0).sd;
      expect(Math.abs(sim / f[2].result.value - 1), `n = ${n}`).toBeLessThan(0.08);
      const txt = richToPlain(resolveText(lesson.steps[idx('cztery') - 1].what, st, env));
      expect(/NaN|undefined/.test(txt)).toBe(false);
    }
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 6.2 — scena', () => {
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
    for (const n of [4, 400]) check(runSteps(lesson, D, { n }).views[idx('cztery')], AREA.kroki, `suwak n = ${n}`);
    const demoCheck = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, variants: Array<Record<string, unknown>>, act = false): void => {
      for (const p of variants) {
        const env = makeEnv(D, { ...defaultParams(demo.params), ...(p as object) });
        let st = demo.init(env);
        check(demo.view(st, env), area, `${where} ${JSON.stringify(p)}`);
        if (act && demo.actions) {
          for (const a of demo.actions) {
            const g = a.run(st, env);
            let r = g.next();
            while (!r.done) r = g.next();
            st = r.value;
          }
          check(demo.view(st, env), area, `${where} po akcjach ${JSON.stringify(p)}`);
        }
      }
    };
    demoCheck(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, { n: 4 }, { n: 400 }, { mode: 'prop' }, { mode: 'prop', n: 4 }, { mode: 'prop', n: 400 }, { kind: 'mocny' }, { kind: 'mocny', n: 400 }], true);
    demoCheck(lesson.traps[0].demo!, AREA.pulapki, 'pułapka 1', [{ duza: false }, { duza: true }]);
    demoCheck(lesson.traps[1].demo!, AREA.pulapki, 'pułapka 2', [{ schemat: 'a' }, { schemat: 'b' }]);
    demoCheck(lesson.traps[2].demo!, AREA.pulapki, 'pułapka 3', [{ baza: '2000' }, { baza: '20000' }, { baza: '200000' }]);
    for (const t of flattenTasks(lesson.tasks)) {
      const demo = 'demo' in t ? (t.demo as Demo<unknown> | undefined) : undefined;
      if (demo) demoCheck(demo, AREA.zadania, `zadanie ${t.id}`, [{}]);
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasło lekcji ma lekcję 6.2', () => {
    const { states, env } = runSteps(lesson, D);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links).toEqual(expect.arrayContaining(['błąd standardowy']));
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    expect(findTerm('błąd standardowy')?.lessons).toContain('6.2');
  });
});

describe('lekcja 6.2 — poprawki po przeglądzie', () => {
  it('krok 6: „1 − odsetek” w nawiasie w obu wzorach słownych', () => {
    const { states, env } = runSteps(lesson, D, {}, { [PREDICT_100]: 2 });
    const k = idx('odsetek') - 1;
    const fs = lesson.steps[k].formulas!(states[k + 1], env);
    for (const f of fs.slice(0, 2)) {
      const words = f.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ');
      expect(words).toContain('× ( 1 − odsetek )');
    }
  });

  it('teksty: niezależne sesje, „(liczba sesji − 1)”, bez „liczbę − 1”', () => {
    const { states, env } = runSteps(lesson, D, {}, { [PREDICT_100]: 2 });
    const k2 = idx('pierwiastek') - 1;
    const what2 = richToPlain(resolveText(lesson.steps[k2].what, states[k2 + 1], env));
    expect(what2).toContain('Sesje losujemy niezależnie: w mniej więcej połowie par');
    expect(what2).not.toContain('druga często wypada poniżej');
    const all = lesson.steps.map((st, k) => richToPlain(resolveText(st.what, states[k + 1], env))).join('\n');
    expect(all).toContain('dzieleniem przez (liczba sesji − 1)');
    const sheet = JSON.stringify(lesson.sheet);
    expect(sheet).not.toContain('liczbę − 1');
    expect(sheet).toContain('(liczba wierszy − 1)');
  });

  it('zadanie 1c: różnica mniejsza niż szum, bez „z zapasem”', () => {
    const z1c = flattenTasks(lesson.tasks).find((t) => t.id === '6.2-z1c') as ChoiceTask;
    const why = richToPlain(z1c.options.find((o) => o.id === 'szum')!.why);
    expect(why).not.toContain('z zapasem');
    const nums = [...why.matchAll(/(\d+(?:,\d+)?)%/g)].map((m) => parseNumber(m[1])!);
    expect(nums[1]).toBeLessThan(nums[0]); // różnica < szum
  });

  it('zadanie 3: komentarz tłumaczy, czemu scena pokazuje więcej niż 4 razy (poprawka z 5.3)', () => {
    const z3 = flattenTasks(lesson.tasks).find((t) => t.id === '6.2-z3') as PredictTask;
    const env = makeEnv(D, {});
    const st = z3.demo!.init(env);
    const r = z3.demo!.readouts!(st, env);
    const ratio = r[2].value!;
    const shownRatio = r[2].text;
    for (const a of [16, 4, 10]) {
      const c = richToPlain(z3.reveal(a, st, env).comment);
      expect(c).toContain(`wychodzi ${shownRatio} raza węższy`);
      expect(c).toMatch(/to już 20% bazy 2\s000/);
      expect(c).toMatch(/pierwiastek z \(1\s600 \/ 1\s999\) = 0,89/);
    }
    expect(ratio).toBeGreaterThan(4);
  });

  it('zadanie 4, s3: bez „to dużo”; podany iloraz odchylenia i błędu różnicy', () => {
    const z4 = flattenTasks(lesson.tasks).find((t) => t.id === '6.2-z4') as import('../../src/engine/types').FindErrorTask;
    const why = richToPlain(z4.segments.find((s) => s.id === 's3')!.why);
    expect(why).not.toContain('to dużo');
    expect(why).toContain('niczego tu nie dowodzi');
    expect(why).toMatch(/ok\. 14 razy mniejszy niż 3,9 ms/);
  });
});
