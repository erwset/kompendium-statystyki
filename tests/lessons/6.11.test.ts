/**
 * Lekcja 6.11 — testy szczegółowe (poza testem dymnym z describeLesson):
 * przeliczenie momentów i dopasowań inną drogą niż model.ts (największa wiarygodność przez szukanie maksimum
 * log-wiarygodności z ln Γ), działania w tekstach i wzorach, klucze odpowiedzi ze specyfikacji, zdania zależne
 * od losowania na wielu ziarnach, suwaki kroku 2, pułapka 2 na wszystkich ustawieniach, animacja, podpisy, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import { logGamma } from '../../src/stats/special';
import { gammaDist } from '../../src/stats/dist';
import lesson, { type State } from '../../src/lessons/6.11/lesson';
import { DEFAULT_SEED_6_11, STREAM_LOAD } from '../../src/lessons/6.11/model';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const D = DEFAULT_SEED_6_11;
const SEEDS20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const stepOf = (id: string) => lesson.steps[idx(id) - 1];
const text = (id: string, st: State, env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(stepOf(id).what, st, env));

// ── niezależny rachunek

const avg = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => a + b, 0) / xs.length;
const varN = (xs: ArrayLike<number>): number => {
  const m = avg(xs);
  return Array.from(xs).reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
};
/** Kształt gammy największą wiarygodnością: złoty podział na log-wiarygodności z profilem skali = średnia / kształt. */
function mleShape(xs: ArrayLike<number>): number {
  const n = xs.length;
  const m = avg(xs);
  const sl = Array.from(xs).reduce((a, b) => a + Math.log(b), 0);
  const ll = (k: number): number => (k - 1) * sl - (n * m) / (m / k) - n * logGamma(k) - n * k * Math.log(m / k);
  let lo = 0.05;
  let hi = 30;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 200; i++) {
    const a = hi - g * (hi - lo);
    const b = lo + g * (hi - lo);
    if (ll(a) < ll(b)) lo = a;
    else hi = b;
  }
  return (lo + hi) / 2;
}
const f2 = (x: number): string => x.toFixed(2).replace('.', ',');

/** Wzór jako działanie z pokazanych liczb (pierwiastek, nawiasy). */
function formulaProblem(f: LiveFormula, where: string): string | null {
  const txt = f.result.text;
  const shown = parseNumber(txt);
  if (shown === null) return null;
  const parts = f.expr.map((t) => (typeof t !== 'string' ? `(${parseNumber(t.text)})` : t === 'pierwiastek z (' ? 'Math.sqrt(' : t.replace(/×/g, '*').replace(/−/g, '-')));
  const v = Function(`return ${parts.join(' ')}`)() as number;
  const d = (/,(\d+)/.exec(txt)?.[1] ?? '').length;
  const unit = (txt.endsWith('%') ? 0.01 : 1) * 10 ** -d;
  return Math.abs(v - shown) <= unit * 0.5 + 1e-9 ? null : `${where}: „${f.result.label}” ${parts.join(' ')} = ${txt}`;
}

describe('lekcja 6.11 — rachunki', () => {
  it('przebieg domyślny jest typowy (kryteria wyboru ziarna)', () => {
    const env = makeEnv(D, defaultParams(lesson.params));
    const raw = gammaDist(3, 0.8).sampleMany(env.rng(STREAM_LOAD).fork(), 50);
    expect(Math.abs(avg(raw) - 2.4)).toBeLessThan(0.15);
    expect(Math.abs(Math.sqrt(varN(raw)) - 1.4)).toBeLessThan(0.05);
    const st = lesson.setup(env);
    expect(Math.min(...st.load)).toBeGreaterThan(0.3);
    expect(Math.max(...st.load)).toBeLessThan(8);
    expect(Math.abs(mleShape(st.load) - 3)).toBeLessThan(0.1);
    const out = mleShape([...st.load, 25]);
    expect(out).toBeGreaterThan(1.7);
    expect(out).toBeLessThan(2.1);
  });

  it('momenty i dopasowania zgadzają się z przeliczeniem z surowych danych (3 ziarna)', () => {
    for (const seed of [D, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[idx('odstajacy')];
      expect(avg(st.load)).toBeCloseTo(2.4, 10);
      expect(varN(st.load)).toBeCloseTo(1.96, 10);
      expect(avg(st.share)).toBeCloseTo(0.6, 10);
      expect(varN(st.share)).toBeCloseTo(0.04, 10);
      expect(Math.min(...st.share)).toBeGreaterThan(0);
      expect(Math.max(...st.share)).toBeLessThan(1);
      const F = stepOf('przepis').formulas!(states[idx('przepis')], env);
      expect(F[0].result.value).toBeCloseTo(avg(st.load), 9);
      expect(F[1].result.value).toBeCloseTo(varN(st.load), 9);
      const clean = mleShape(st.load);
      const out = mleShape([...st.load, 25]);
      expect(text('porownanie', states[idx('porownanie')], env)).toContain(`kształt ${f2(clean)}, skala`);
      expect(text('odstajacy', st, env)).toContain(`daje w tym losowaniu kształt ${f2(out)} `);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–20)', () => {
    const problems: string[] = [];
    let found = 0;
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed, seed % 4 === 0 ? { ksztalt: 2 + seed / 10, skala: 0.5 + seed / 40 } : {});
      lesson.steps.forEach((s, i) => {
        const st = states[i + 1];
        for (const t of [s.what, s.why]) found += expectArithmetic(richToPlain(resolveText(t, st, env)), `ziarno ${seed}, krok ${s.id}`);
        for (const f of s.formulas?.(st, env) ?? []) {
          const p = formulaProblem(f, `ziarno ${seed}, krok ${s.id}`);
          if (p) problems.push(p);
        }
      });
      for (const [k, demo] of [['piaskownica', lesson.sandbox], ...lesson.traps.map((t) => [t.id, t.demo!] as const)] as Array<[string, Demo<unknown>]>) {
        for (const p of (k === 'piaskownica' ? [{}, { rozklad: 'beta' }, { rozklad: 'lognormal', odstajacy: true }] : [{}]) as Array<Record<string, string | boolean>>) {
          const e = makeEnv(seed, { ...defaultParams(demo.params), ...p });
          for (const f of demo.formulas?.(demo.init(e), e) ?? []) {
            const pr = formulaProblem(f, `ziarno ${seed}, ${k} ${JSON.stringify(p)}`);
            if (pr) problems.push(pr);
          }
        }
      }
    }
    expect(found).toBeGreaterThan(200);
    const tasks = flattenTasks(lesson.tasks);
    const statics = [
      ...lesson.traps.map((t) => t.body),
      ...tasks.flatMap((t) => [t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : [])]),
      ...lesson.sheet.words.map((w) => w.note ?? ''),
    ];
    let s = 0;
    statics.forEach((t, i) => (s += expectArithmetic(richToPlain(t), `teksty stałe ${i}`)));
    expect(s).toBeGreaterThan(15);
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('liczby i klucze odpowiedzi ze specyfikacji', () => {
    const { states, env } = runSteps(lesson, D);
    const t2 = text('gamma', states[idx('gamma')], env);
    expect(t2).toContain('1,96 / 2,40 = 0,817 s');
    expect(t2).toContain('5,76 / 1,96 = 2,94');
    expect(t2).toContain('Przy tych suwakach krzywa ma średnią i wariancję danych.');
    const w2 = richToPlain(resolveText(stepOf('gamma').why, states[idx('gamma')], env));
    expect(w2).toContain('5,3%, z prawdziwej: 5,2%');
    const t3 = text('beta', states[idx('beta')], env);
    expect(t3).toContain('0,60 × 0,40 / 0,040 − 1 = 5');
    expect(t3).toContain('0,60 × 5 = 3');
    expect(t3).toContain('0,40 × 5 = 2');
    const t5 = text('odstajacy', states[idx('odstajacy')], env);
    expect(t5).toContain('145 / 51 = 2,843 s');
    expect(t5).toContain('= 11,74 s²');
    expect(t5).toContain('= 0,69 (było 2,94)');
    expect(t5).toContain('= 4,13 s');
    expect(t5).toContain('z 5,3% do 18,2%');
    expect(t5).toContain('p95 z 5,07 s do 9,74 s');
    // niezależnie: gamma(0,69; 4,13) i gamma(2,94; 0,817)
    const m2 = (50 * 2.4 + 25) / 51;
    const v2 = (50 * (1.96 + 2.4 ** 2) + 625) / 51 - m2 ** 2;
    expect(gammaDist(m2 ** 2 / v2, v2 / m2).sf(5)).toBeCloseTo(0.182, 3);
    const tasks = flattenTasks(lesson.tasks);
    const num = (id: string): NumericTask => tasks.find((t) => t.id === id) as NumericTask;
    expect(num('6.11-z1').answer).toBe(4);
    expect(num('6.11-z1').mistakes!.map((m) => m.value)).toEqual([2, 0.75, 1.33]);
    expect(num('6.11-z2').answer).toBe(2.5);
    expect(num('6.11-z2').mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([2.8, 8.33, 9.33, 5.83]);
    const z3 = tasks.find((t) => t.id === '6.11-z3') as ChoiceTask;
    expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['ok']);
    const trap2 = richToPlain(lesson.traps[1].body);
    expect(trap2).toContain('0,24 / 0,24 − 1 = 0');
    expect(trap2).toContain('0,24 / 0,2406 − 1 = −0,0025');
  });

  it('zdania zależne od losowania są prawdziwe na wielu ziarnach', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const env = makeEnv(seed, defaultParams(lesson.params));
      const st = lesson.setup(env);
      const out = mleShape([...st.load, 25]);
      // pułapka 1: „kształt zostaje powyżej 1”; krok 5: wiarygodność podnosi szansę ponad 5 s, ale mniej niż momenty
      expect(out, `ziarno ${seed}`).toBeGreaterThan(1);
      const m = avg([...st.load, 25]);
      const over = gammaDist(out, m / out).sf(5);
      expect(over).toBeGreaterThan(0.053);
      expect(over).toBeLessThan(0.182);
      const w4 = text('porownanie', { ...st, phase: 'porownanie' }, env);
      const clean = Math.abs(Math.round(mleShape(st.load) * 100) - 300);
      expect(w4).toContain(clean < 6 ? 'wiarygodność trafiła bliżej' : clean > 6 ? 'metoda momentów trafiła bliżej' : 'równie blisko');
    }
  }, LESSON_TEST_TIMEOUT);

  it('suwaki kroku 2: status w tekście i wyróżnienie w tabeli prawdziwe przy każdym ustawieniu', () => {
    for (const ksztalt of [0.5, 1.2, 2.94, 3, 4.8, 6]) {
      for (const skala of [0.3, 0.8, 0.817, 0.82, 2]) {
        const { states, env, views } = runSteps(lesson, D, { ksztalt, skala });
        const st = states[idx('gamma')];
        const t = text('gamma', st, env);
        expect(/NaN|undefined|Infinity/.test(t)).toBe(false);
        const okM = f2(ksztalt * skala) === '2,40';
        const okV = f2(ksztalt * skala * skala) === '1,96';
        expect(t).toContain(okM && okV ? 'krzywa ma średnią i wariancję danych' : okM ? 'Zgadza się średnia, ale' : okV ? 'Zgadza się wariancja, ale' : 'ani średnia, ani wariancja');
        const tab = views[idx('gamma')].overlays![0];
        expect(tab.kind === 'table' && tab.rows.map((r) => !!r.cells[1].strong)).toEqual([okM, okV]);
      }
    }
  }, LESSON_TEST_TIMEOUT);

  it('pułapka 2: każde ustawienie suwaka i przełącznika', () => {
    const demo = lesson.traps[1].demo!;
    for (const seed of [D, 2]) {
      for (let pct = 0; pct <= 100; pct += 10) {
        for (const nMinus1 of [false, true]) {
          const env = makeEnv(seed, { wszystkoAlboNic: pct, nMinus1 });
          const st = demo.init(env) as { shares: Float64Array };
          const n = st.shares.length;
          const m = avg(st.shares);
          const v = (varN(st.shares) * n) / (nMinus1 ? n - 1 : n);
          const sum = (m * (1 - m)) / v - 1;
          const r = demo.readouts!(st, env);
          const fit = r.find((x) => x.label === 'dopasowana beta')!;
          expect(fit.text === 'parametry niemożliwe', `${pct}% ${nMinus1}`).toBe(!(sum > 1e-9));
          for (const x of r) expect(/NaN|Infinity/.test(x.text)).toBe(false);
          if (pct === 100) expect(m).toBe(0.6);
        }
      }
    }
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 6.11 — scena', () => {
  it('animacja: t = 0 to obraz przed krokiem, t = 1 po kroku; bez znikania aktorów', () => {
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
    for (const p of [{ ksztalt: 0.5, skala: 0.3 }, { ksztalt: 6, skala: 2 }]) check(runSteps(lesson, D, p).views[idx('gamma')], AREA.kroki, `suwaki ${JSON.stringify(p)}`);
    const demoCheck = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, variants: Array<Record<string, unknown>>): void => {
      for (const p of variants) {
        const env = makeEnv(D, { ...defaultParams(demo.params), ...(p as object) });
        check(demo.view(demo.init(env), env), area, `${where} ${JSON.stringify(p)}`);
      }
    };
    demoCheck(lesson.sandbox, AREA.piaskownica, 'piaskownica', [
      {},
      { odstajacy: true },
      { odstajacy: true, wielkosc: 5 },
      { rozklad: 'beta' },
      { rozklad: 'beta', a: 0.5, b: 0.5, n: 1000 },
      { rozklad: 'lognormal', odstajacy: true, wielkosc: 50 },
      { ksztalt: 0.5, skala: 2, n: 10 },
    ]);
    demoCheck(lesson.traps[0].demo!, AREA.pulapki, 'pułapka 1', [{}, { odstajacy: true }]);
    demoCheck(lesson.traps[1].demo!, AREA.pulapki, 'pułapka 2', [{}, { wszystkoAlboNic: 50 }, { wszystkoAlboNic: 100 }, { wszystkoAlboNic: 100, nMinus1: true }]);
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji mają lekcję 6.11', () => {
    const { states, env } = runSteps(lesson, D);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links).toEqual(expect.arrayContaining(['metoda momentów', 'moment']));
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['metoda momentów', 'moment']) expect(findTerm(id)?.lessons).toContain('6.11');
  });
});

describe('lekcja 6.11 — poprawki po recenzji', () => {
  it('krok 5: średni kwadrat wyprowadzony z wariancji i średniej; osobne etykiety liczb doczytów', () => {
    const { states, env } = runSteps(lesson, D);
    const i = lesson.steps.findIndex((s) => s.id === 'odstajacy');
    const what = richToPlain(resolveText(lesson.steps[i].what, states[i + 1], env)).replace(/[  ]/g, ' ');
    expect(what).toContain('Średni kwadrat to średnia z kwadratów pomiarów');
    expect(what).toContain('1,96 + 2,40² = 7,72');
    expect(what).toContain('(50 × 7,72 + 25²) / 51 = 1 011 / 51 = 19,824');
    const why = richToPlain(resolveText(lesson.steps[i].why, states[i + 1], env));
    expect(why).toContain('średnią z logarytmów pomiarów');
    expect(why).toContain('ok. 3,2');
    const labels = lesson.steps[i].formulas!(states[i + 1], env)[0].expr.flatMap((e) => (typeof e === 'string' ? [] : [`${e.label}=${e.text}`]));
    expect(labels).toEqual(expect.arrayContaining(['liczba czystych doczytów=50', 'liczba doczytów z zerwanym=51']));
  });

  it('ściąga: beta a i b osobno; SQL bez czas_s; piaskownica bez σ', () => {
    const names = lesson.sheet.words.map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(['beta: a', 'beta: b']));
    expect(names).not.toContain('beta: a i b');
    const sql = lesson.sheet.sql.map((q) => q.code + (q.note ?? '')).join('\n');
    expect(sql).not.toContain('czas_s');
    expect(sql).toContain('kolumna spoza wspólnego schematu');
    expect(JSON.stringify(lesson.sandbox.params)).not.toContain('σ');
    expect(String(lesson.sandbox.intro)).toContain('nowe dane');
  });
});
