/**
 * Lekcja 1.5 — testy szczegółowe (poza testem dymnym z describeLesson):
 * przeliczenie wyników z surowych danych stanu inną drogą niż model.ts, działania w tekstach i wzorach,
 * klucze odpowiedzi ze specyfikacji, zdania zależne od losowania na wielu ziarnach, manipulacja na każdym
 * ustawieniu suwaka, animacje i podpisy sceny, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_DIR, type State } from '../../src/lessons/1.5/lesson';
import { DEFAULT_SEED_1_5, expectedSd, factor, middleVar } from '../../src/lessons/1.5/model';
import { chi2Cdf } from '../../src/stats/dist';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const N = 5;
const TRUTH = 4;
const SEEDS20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const at = (states: State[], id: string): State => states[idx(id)];

/** Wariancje prób liczone inną drogą: suma kwadratów − (suma)² / n, przez n. */
function variancesByN(raw: ArrayLike<number>, n: number): number[] {
  const out: number[] = [];
  for (let k = 0; k + n <= raw.length; k += n) {
    let s = 0;
    let q = 0;
    for (let i = k; i < k + n; i++) {
      s += raw[i];
      q += raw[i] * raw[i];
    }
    out.push((q - (s * s) / n) / n);
  }
  return out;
}
const avg = (xs: number[]): number => xs.reduce((a, x) => a + x, 0) / xs.length;

/** Wzór jako działanie z pokazanych liczb: wynik po zaokrągleniu do pokazanych miejsc. */
function formulaProblem(f: LiveFormula, where: string): string | null {
  const parts = f.expr.map((t) => (typeof t === 'string' ? t : `(${parseNumber(t.text)})`));
  const js = parts.join(' ').replace(/×/g, '*').replace(/−/g, '-');
  const v = Function(`return ${js}`)() as number;
  const txt = f.result.text;
  const pct = txt.trim().endsWith('%');
  const d = (/,(\d+)/.exec(txt)?.[1] ?? '').length;
  const shown = parseNumber(txt)!;
  const val = pct ? v * 100 : v;
  const ok = Math.abs(Math.round(val * 10 ** d) / 10 ** d - (pct ? shown * 100 : shown)) < 1e-6;
  return ok ? null : `${where}: „${f.result.label}” ${parts.join(' ')} = ${txt}`;
}

function textsOf(seed: number): { plain: string[]; formulas: Array<[LiveFormula, string]> } {
  const { states, env } = runSteps(lesson, seed);
  const plain: string[] = [];
  const formulas: Array<[LiveFormula, string]> = [];
  lesson.steps.forEach((s, i) => {
    const st = states[i + 1];
    plain.push(richToPlain(resolveText(s.what, st, env)), richToPlain(resolveText(s.why, st, env)));
    (s.formulas?.(st, env) ?? []).forEach((f) => formulas.push([f, `ziarno ${seed}, krok ${s.id}`]));
  });
  return { plain, formulas };
}

describe('lekcja 1.5 — rachunki', () => {
  it('przebieg domyślny jest typowy (kryteria wyboru ziarna)', () => {
    const { states } = runSteps(lesson, DEFAULT_SEED_1_5);
    const v = variancesByN(states[0].raw, N);
    expect(Math.abs(avg(v) - TRUTH * 0.8)).toBeLessThan(0.02);
    expect(Math.abs((avg(v) * N) / (N - 1) - TRUTH)).toBeLessThan(0.03);
    const below = v.filter((x) => x < TRUTH).length / v.length;
    expect(below).toBeGreaterThan(0.705);
    expect(below).toBeLessThan(0.72);
  });

  it('wzory kroków zgadzają się z przeliczeniem z surowych danych (3 ziarna)', () => {
    for (const seed of [DEFAULT_SEED_1_5, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const v = variancesByN(states[0].raw, N);
      const proby = lesson.steps[idx('proby') - 1].formulas!(at(states, 'proby'), env);
      expect(proby[0].result.value).toBeCloseTo(3.2, 9);
      expect(proby[1].result.value).toBeCloseTo(avg(v), 4);
      expect(proby[2].result.value).toBeCloseTo(v.filter((x) => x < TRUTH).length / v.length, 9);
      const pop = lesson.steps[idx('poprawka') - 1].formulas!(at(states, 'poprawka'), env);
      expect(pop[0].result.value).toBeCloseTo(2.5, 9);
      expect(pop[1].result.value).toBeCloseTo(2, 9);
      expect(pop[2].result.value).toBeCloseTo((avg(v) * N) / (N - 1), 4);
      const dl = lesson.steps[idx('dlaczego') - 1].formulas!(at(states, 'dlaczego'), env);
      expect(dl.map((f) => f.result.value)).toEqual([10, 15, 15]);
      const first = lesson.steps[0].formulas!(states[1], env).map((f) => f.result.value);
      expect(first).toEqual([17, 10, 2, 4]);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–20)', () => {
    const problems: string[] = [];
    let found = 0;
    for (const seed of SEEDS20) {
      const { plain, formulas } = textsOf(seed);
      plain.forEach((t, i) => (found += expectArithmetic(t, `ziarno ${seed}, tekst ${i}`)));
      for (const [f, where] of formulas) {
        const p = formulaProblem(f, where);
        if (p) problems.push(p);
      }
    }
    expect(found).toBeGreaterThan(100);
    expect(problems).toEqual([]);
    const statics = [...lesson.traps.flatMap((t) => [t.body]), ...flattenTasks(lesson.tasks).flatMap((t) => [t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : [])])];
    statics.forEach((t, i) => expectArithmetic(richToPlain(t), `teksty stałe ${i}`));
    lesson.sheet.words.forEach((w) => w.note && expectArithmetic(richToPlain(w.note), w.name));
  }, LESSON_TEST_TIMEOUT);

  it('klucze odpowiedzi i liczby ze specyfikacji', () => {
    expect([2, 5, 10, 20, 30].map((n) => Math.round(factor(n) * 1000) / 1000)).toEqual([0.5, 0.8, 0.9, 0.95, 0.967]);
    expect(expectedSd(5)).toBeCloseTo(1.88, 2);
    expect(expectedSd(30)).toBeCloseTo(1.983, 2);
    const [lo, hi] = middleVar(5);
    expect(lo).toBeCloseTo(0.71, 2);
    expect(hi).toBeCloseTo(9.49, 2);
    expect(chi2Cdf(5, 4)).toBeCloseTo(0.7127, 3);
    const tasks = flattenTasks(lesson.tasks);
    const t2 = tasks.find((t) => t.id === '1.5-z2') as NumericTask;
    expect(t2.answer).toBeCloseTo(8.5, 9);
    expect(t2.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([6.8, 2.92, 2.61, 34]);
    const t3 = tasks.find((t) => t.id === '1.5-z3') as ManipulationTask;
    expect(t3.samples.correct).toEqual({ n: 20 });
    const t1 = tasks.find((t) => t.id === '1.5-z1') as PredictTask;
    expect(t1.input.type === 'choice' && t1.input.options[0].text).toBe('za mało, średnio 3,6');
  });

  it('poprawki recenzji: ogniwo „5 × 4 = 20” w kroku 4, podstawienie „(5 − 1)”, rodzaj męski predykcji, pułapka 1, odnośniki, SQL', () => {
    const run = runSteps(lesson, DEFAULT_SEED_1_5);
    const at = (id: string) => {
      const k = lesson.steps.findIndex((s) => s.id === id) + 1;
      return { step: lesson.steps[k - 1], st: run.states[k] };
    };
    const d = at('dlaczego');
    const why = richToPlain(resolveText(d.step.why, d.st, run.env));
    expect(why).toContain('tamta suma to średnio 5 × 4 = 20 ms²');
    expect(why).toContain('średnio 20 − 4 = 16 ms², czyli tyle, ile wniosłyby 4 sesje, a nie 5');
    const show = (f: LiveFormula) => f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ');
    const allFormulas = lesson.steps.flatMap((s, i) => s.formulas?.(run.states[i + 1], run.env) ?? []);
    for (const f of allFormulas) expect(show(f), f.result.label).not.toMatch(/\( \d+ \)/);
    expect(allFormulas.some((f) => show(f).includes('( 5 − 1 )'))).toBe(true);
    const sbEnv = makeEnv(DEFAULT_SEED_1_5, defaultParams(lesson.sandbox.params));
    for (const f of lesson.sandbox.formulas!(lesson.sandbox.init(sbEnv), sbEnv)) expect(show(f)).not.toMatch(/\( \d+ \)/);
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_DIR)!.predict!;
    expect(p.input.type === 'choice' && p.input.options.map((o) => o.text)).toEqual(['za mały', 'trafny', 'za duży']);
    const [t1, t2] = lesson.traps;
    expect(t1.body).toContain('Pierwiastek skraca nadwyżkę dużych wyników bardziej niż niedobór małych');
    expect(t1.body).not.toContain('zyskują');
    for (const t of lesson.traps) expect(t.fix!.text).not.toMatch(/lekcja/);
    expect(t2.fix!.text).toBe('Jak bardzo skacze wynik z próby');
    const tasks = flattenTasks(lesson.tasks);
    expect((tasks.find((t) => t.id === '1.5-z2') as NumericTask).explanation).toContain('zawsze o 20% mniej niż przez liczbę − 1, a średnio o 20% mniej niż prawda');
    const sql = lesson.sheet.sql!.map((x) => x.code).join('\n');
    expect(sql).not.toContain("'mocny'");
    expect(sql).toContain('klasa_sprzetu = 2');
  });

  it('zdania zależne od losowania są prawdziwe na wielu ziarnach', () => {
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed);
      const v = variancesByN(states[0].raw, N);
      const m = avg(v);
      // „średnia leży przy 3,2”, niebieskie „przy linii prawdy”
      expect(Math.abs(m - 3.2), `ziarno ${seed}`).toBeLessThan(0.08);
      expect(Math.abs((m * N) / (N - 1) - TRUTH), `ziarno ${seed}`).toBeLessThan(0.1);
      // brakujący kawałek „blisko jednej prawdziwej wariancji”
      const why = richToPlain(resolveText(lesson.steps[idx('dlaczego') - 1].why, at(states, 'dlaczego'), env));
      const piece = parseNumber(/wynosił średnio ([\d,]+) ms²/.exec(why)![1])!;
      expect(Math.abs(piece - TRUTH), `ziarno ${seed}`).toBeLessThan(0.25);
      // predykcja: „za mała” trafiona przy każdym ziarnie
      const p = lesson.steps.find((s) => s.predict?.id === PREDICT_DIR)!.predict!;
      expect(p.reveal('mala', at(states, 'proby'), env).verdict).toBe('trafione');
      expect(p.reveal('trafna', at(states, 'proby'), env).verdict).not.toBe('trafione');
    }
  }, LESSON_TEST_TIMEOUT);

  it('suwak w kroku 6: rachunek i symulacja dla kilku ustawień', () => {
    for (const n of [2, 20, 50]) {
      const { states, env } = runSteps(lesson, DEFAULT_SEED_1_5, { n });
      const st = at(states, 'suwak');
      expect(st.slide?.n).toBe(n);
      const v = variancesByN(st.slide!.raw, n);
      const f = lesson.steps[idx('suwak') - 1].formulas!(st, env);
      expect(f[0].result.value).toBeCloseTo((n - 1) / n, 9);
      expect(Math.abs(avg(v) / TRUTH - (n - 1) / n)).toBeLessThan(0.03);
    }
  }, LESSON_TEST_TIMEOUT);

  it('manipulacja: status prawdziwy przy każdym ustawieniu suwaka 2–50', () => {
    const task = flattenTasks(lesson.tasks).find((t) => t.kind === 'manipulacja') as ManipulationTask;
    for (const n of Array.from({ length: 49 }, (_, i) => i + 2)) {
      const env = makeEnv(DEFAULT_SEED_1_5, { ...defaultParams(task.demo.params), n });
      const r = gradeManipulation(task, task.demo.init(env), env);
      expect(r.ok, `n = ${n}: ${richToPlain(r.status)}`).toBe(n === 20);
      expect(/NaN|undefined/.test(r.status)).toBe(false);
    }
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 1.5 — scena', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez znikania aktorów', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT_SEED_1_5);
    lesson.steps.forEach((s, k) => {
      if (!s.animate) return;
      expect(s.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(s.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      expect(s.animate.lead).toBeDefined();
    });
    expect(animationContinuityProblems(lesson, DEFAULT_SEED_1_5)).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('podpisy nie nachodzą na siebie i nie wychodzą poza kadr', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => {
      problems.push(...labelProblems(spec, area.W, area.H, where));
    };
    for (const seed of [DEFAULT_SEED_1_5, 2, 12345]) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
      lesson.steps.forEach((s, k) => {
        if (s.animate) for (const t of [0.1, 0.5, 0.9]) check(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki, `krok ${s.id}, t = ${t}`);
      });
    }
    for (const n of [2, 50]) check(runSteps(lesson, DEFAULT_SEED_1_5, { n }).views[idx('suwak')], AREA.kroki, `suwak n = ${n}`);
    const demoCheck = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, variants: Array<Record<string, unknown>>): void => {
      for (const p of variants) {
        const env = makeEnv(DEFAULT_SEED_1_5, { ...defaultParams(demo.params), ...(p as object) });
        check(demo.view(demo.init(env), env), area, `${where} ${JSON.stringify(p)}`);
      }
    };
    demoCheck(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, { n: 2 }, { n: 50 }, { sd: true }, { shape: 'tail' }, { shape: 'tail', sd: true, n: 2 }, { trials: 100 }]);
    demoCheck(lesson.traps[0].demo!, AREA.pulapki, 'pułapka 1', [{}, { n: 2 }, { n: 50 }, { sd: false }]);
    demoCheck(lesson.traps[1].demo!, AREA.pulapki, 'pułapka 2', [{ k: 1 }, { k: 7 }, { k: 40 }]);
    for (const t of flattenTasks(lesson.tasks)) {
      const demo = 'demo' in t ? (t.demo as Demo<unknown> | undefined) : undefined;
      if (demo) demoCheck(demo, AREA.zadania, `zadanie ${t.id}`, t.kind === 'manipulacja' ? [{ n: 2 }, { n: 20 }, { n: 50 }] : [{}]);
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji mają lekcję 1.5', () => {
    const { states, env } = runSteps(lesson, DEFAULT_SEED_1_5);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links).toEqual(expect.arrayContaining(['obciążenie', 'stopnie swobody']));
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['obciążenie', 'stopnie swobody']) expect(findTerm(id)?.lessons, id).toContain('1.5');
  });
});
