/**
 * Lekcja 1.11 „Korelacja rangowa (Spearman, Kendall)” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone z surowych danych (własne rangi, Pearson i pary — bez model.ts).
 *   3. Wzory kroków przeliczone z danych stanu; „pokazane składniki dają pokazany wynik”.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; predykcja.
 *   5. Zadania (klucze, manipulacja na całej siatce suwaka), animacje, podpisy w kadrze, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, Params, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_PAIRS, type State } from '../../src/lessons/1.11/lesson';
import { Rng } from '../../src/stats/rng';
import { generateRelatedPair } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

/** Rangi ze średnim miejscem przy remisie: 1 + liczba mniejszych + (liczba równych − 1) / 2. */
const rank = (xs: ArrayLike<number>): number[] => Array.from(xs, (v) => 1 + Array.from(xs).filter((u) => u < v).length + (Array.from(xs).filter((u) => u === v).length - 1) / 2);
function pear(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const n = x.length;
  const mx = Array.from(x).reduce((a, v) => a + v, 0) / n;
  const my = Array.from(y).reduce((a, v) => a + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}
const spear = (x: ArrayLike<number>, y: ArrayLike<number>): number => pear(rank(x), rank(y));
function pairs(x: ArrayLike<number>, y: ArrayLike<number>): { c: number; d: number; all: number } {
  let c = 0;
  let d = 0;
  let all = 0;
  for (let i = 0; i < x.length; i++)
    for (let j = 0; j < i; j++) {
      all++;
      const s = (x[i] - x[j]) * (y[i] - y[j]);
      if (s > 0) c++;
      if (s < 0) d++;
    }
  return { c, d, all };
}
const kend = (x: ArrayLike<number>, y: ArrayLike<number>): number => {
  const p = pairs(x, y);
  return (p.c - p.d) / p.all;
};
const int = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const fmt = (x: number, d: number): string => x.toFixed(d).replace('.', ',').replace('-', '−');
/** Dane kroku 5 i zadania 4 wprost z generatora Stacji: 5 ± 1,2 tys. obiektów, 8 ms + 6 ms × krzywa. */
function world(seed: number, c: number): { x: Float64Array; y: Float64Array } {
  const g = c === 0 ? generateRelatedPair({ n: 200, shape: 'linear', strength: 0.9, xMean: 5, xSd: 1.2, yMean: 14, ySd: 3 }, new Rng(seed, 1)) : generateRelatedPair({ n: 200, shape: 'curvedIncreasing', strength: 0.9, curvature: c, xMean: 5, xSd: 1.2, yMean: 6 }, new Rng(seed, 1));
  return { x: g.x, y: c === 0 ? g.y : g.y.map((v) => v + 8) };
}

const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const checkFormulas = (fs: LiveFormula[] | undefined, where: string): number => (fs ?? []).reduce((n, f) => n + expectArithmetic(formulaText(f), where), 0);

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const demoEnv = (demo: Demo<unknown>, seed: number, over: Params = {}) => makeEnv(seed, { ...defaultParams(demo.params), ...over });
const textAt = (run: ReturnType<typeof runSteps<State>>, id: string, part: 'what' | 'why'): string => richToPlain(resolveText(lesson.steps[stepIdx(id) - 1][part], run.states[stepIdx(id)], run.env));

const SIX_X = [1, 2, 3, 4, 5, 6];
const SIX_Y = [10, 12, 11, 13, 16, 40];
const W_X = [800, 1500, 2100, 3000, 4200];
const W_Y = [13, 12, 15, 31, 22];

// ───────────────────────────── 1. liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.11: liczby ze specyfikacji z surowych danych', () => {
  it('pułapka 1: Pearson też nie widzi różnicy skali (ta sama wartość w obu zbiorach, pokazana w treści)', () => {
    const t = lesson.traps.find((x) => x.id === 'spearman-zawsze')!;
    const xs = Array.from({ length: 20 }, (_, i) => 0.5 * (i + 1));
    const ya = xs.map((_, i) => 15 + 1 * (i / 19) ** 2);
    const yb = xs.map((_, i) => 15 + 30 * (i / 19) ** 2);
    expect(fmt(pear(xs, ya), 2)).toBe(fmt(pear(xs, yb), 2));
    const body = richToPlain(t.body as string);
    expect(body).toContain(`Pearson w obu ${fmt(pear(xs, ya), 2)},`);
    expect(body).toContain('Korelacja, rangowa czy Pearsona, mówi, CZY');
    expect(body).not.toContain('rangi wyrzucają informację o wielkości');
  });

  it('sześć sesji: rangi, Pearson 0,77, Spearman 0,943, Kendall 14 / 1 / 15 = 0,867; bez skoku Pearson rośnie', () => {
    expect(rank(SIX_Y)).toEqual([1, 3, 2, 4, 5, 6]);
    expect(fmt(pear(SIX_X, SIX_Y), 2)).toBe('0,77');
    expect(fmt(spear(SIX_X, SIX_Y), 3)).toBe('0,943');
    expect(pairs(SIX_X, SIX_Y)).toEqual({ c: 14, d: 1, all: 15 });
    expect(fmt(kend(SIX_X, SIX_Y), 3)).toBe('0,867');
    const alt = [...SIX_Y.slice(0, 5), 17];
    expect(pear(SIX_X, alt)).toBeGreaterThan(pear(SIX_X, SIX_Y));
    expect(rank(alt)).toEqual(rank(SIX_Y));
    expect(rank([12, 15, 15, 20])).toEqual([1, 2.5, 2.5, 4]);
  });

  it('zadania 2 i 3: Spearman 0,8, Kendall 0,6; pomyłki 0,70 (Pearson), 0,6 / 0,8 i 0,2', () => {
    expect(spear(W_X, W_Y)).toBeCloseTo(0.8, 10);
    expect(kend(W_X, W_Y)).toBeCloseTo(0.6, 10);
    expect(fmt(pear(W_X, W_Y), 2)).toBe('0,70');
    const z2 = lesson.tasks.find((t) => t.id === '1.11-z2') as NumericTask;
    const z3 = lesson.tasks.find((t) => t.id === '1.11-z3') as NumericTask;
    expect(gradeTask(z2, '0,8').correct).toBe(true);
    expect(gradeTask(z3, '0,6').correct).toBe(true);
    for (const [t, bad] of [[z2, '0,70'], [z2, '0,6'], [z3, '0,8'], [z3, '0,2']] as const) {
      expect(gradeTask(t, bad).correct, `${t.id} ${bad}`).toBe(false);
      expect(t.mistakes!.some((m) => Math.abs(m.value - Number(bad.replace(',', '.'))) < 0.011), `${t.id} ${bad}`).toBe(true);
    }
  });

  it('zadanie 1: poprawne a i d', () => {
    const t = lesson.tasks.find((x) => x.id === '1.11-z1') as ChoiceTask;
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'd']);
    expect(gradeTask(t, ['a', 'd']).correct).toBe(true);
    expect(gradeTask(t, ['a', 'e']).correct).toBe(false);
  });
});

// ───────────────────────────── 2. wzory kroków ─────────────────────────────

describe('lekcja 1.11: wzory i odczyty kroków przeliczone z danych stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const run = runSteps(lesson, seed);
      const F = (id: string) => lesson.steps[stepIdx(id) - 1].formulas!(run.states[stepIdx(id)], run.env);
      expect(F('spearman').map(formulaText)).toEqual(['0 + 1 + 1 + 0 + 0 + 0 = 2', '1 − 6 × 2 / ( 6 × 35 ) = 0,943']);
      expect(F('kendall').slice(0, 2).map(formulaText)).toEqual(['6 × 5 / 2 = 15', '( 14 − 1 ) / 15 = 0,867']);
      const big = run.states[stepIdx('kendall')].big;
      const p = pairs(big.x, big.y);
      expect(formulaText(F('kendall')[2])).toBe(`${int(p.d)} / ${int(p.all)} = ${Math.round((100 * p.d) / p.all)}%`);
      // krok 5: dane = generator przy zakrzywieniu 1,5; paski z niezależnego przeliczenia
      const w = world(seed, 1.5);
      const s5 = run.states[stepIdx('znowu')];
      expect(Array.from(s5.big.y)).toEqual(Array.from(w.y));
      const view5 = run.views[stepIdx('znowu')];
      const vals = (view5.actors.find((a) => a.id === 'paski-podpisy') as { items: Array<{ key: string; text: string }> }).items.filter((l) => l.key.startsWith('wartosc')).map((l) => l.text);
      expect(vals).toEqual([pear(w.x, w.y), spear(w.x, w.y), kend(w.x, w.y)].map((v) => fmt(v, 2)));
      expect(textAt(run, 'krzywa', 'what')).toContain(`wychodzi ${fmt(pear(w.x, w.y), 2)} —`);
      expect(F('znowu')[1].result.text).toBe(fmt(Math.round(spear(w.x, w.y) * 100) / 100 - Math.round(pear(w.x, w.y) * 100) / 100, 2));
    });
  }

  it('pokazane składniki dają pokazany wynik: kroki (ziarna 1–20), piaskownica, pułapki', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((st, i) => {
        found += checkFormulas(st.formulas?.(states[i + 1], env), `ziarno ${seed}, krok ${st.id}`);
        for (const part of ['what', 'why'] as const) found += expectArithmetic(richToPlain(resolveText(st[part], states[i + 1], env)), `ziarno ${seed}, krok ${st.id}, ${part}`);
      });
    }
    const demos: Array<[string, Demo<unknown>, Params[]]> = [
      ['piaskownica', lesson.sandbox as Demo<unknown>, [{}, { n: 6, bot: true }, { ksztalt: 'u' }, { ksztalt: 'none', n: 1000 }, { sila: 0 }]],
      ...lesson.traps.map((t) => [t.id, t.demo as Demo<unknown>, [{}, { sila: 0 }, { sila: 0.95 }]] as [string, Demo<unknown>, Params[]]),
    ];
    for (const [name, demo, variants] of demos)
      for (const over of variants)
        for (const seed of [1, 2]) {
          const env = demoEnv(demo, seed, over);
          found += checkFormulas(demo.formulas?.(demo.init(env), env), `${name} ${JSON.stringify(over)} ziarno ${seed}`);
        }
    for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
    expect(found).toBeGreaterThan(100);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── 3. losowanie i predykcja ─────────────────────────────

describe('lekcja 1.11: twierdzenia zależne od losowania', () => {
  it('ziarna 1–40: rangowe silne, Pearson niżej, pary niezgodne „czasem”; rangowe nie zależą od zakrzywienia; U blisko zera', () => {
    const p = lesson.steps[0].predict!;
    expect(p.id).toBe(PREDICT_PAIRS);
    for (let seed = 1; seed <= 40; seed++) {
      const w = world(seed, 1.5);
      const at = `ziarno ${seed}`;
      expect(spear(w.x, w.y), at).toBeGreaterThan(0.8);
      expect(kend(w.x, w.y), at).toBeGreaterThan(0.6);
      expect(pear(w.x, w.y), at).toBeLessThan(spear(w.x, w.y) - 0.1);
      const pp = pairs(w.x, w.y);
      expect(pp.d / pp.all, at).toBeGreaterThan(0.05);
      expect(pp.d / pp.all, at).toBeLessThan(1 / 3);
      const w2 = world(seed, 0.3);
      expect(spear(w2.x, w2.y), at).toBeCloseTo(spear(w.x, w.y), 12);
      // predykcja: „czasem” trafione, reszta nie
      const run = runSteps(lesson, seed);
      const after = run.states[stepIdx('kendall')];
      expect(p.reveal('czasem', after, run.env).verdict, at).toBe('trafione');
      expect(p.reveal('nigdy', after, run.env).verdict, at).toBe('daleko');
      // krok 6: litera U
      const u = run.states[stepIdx('u')].big;
      expect(Math.abs(spear(u.x, u.y)), at).toBeLessThan(0.35);
      const what = textAt(run, 'u', 'what');
      const m = Math.max(...[pear(u.x, u.y), spear(u.x, u.y), kend(u.x, u.y)].map(Math.abs));
      expect(what.includes('wszystkie blisko zera'), at).toBe(m < 0.2);
    }
    expect(richToPlain(p.prompt)).not.toMatch(/\d+%/);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── 4. zadanie 4, animacje, kadr, słownik ─────────────────────────────

describe('lekcja 1.11: manipulacja, animacje, podpisy, słownik', () => {
  it('zadanie 4: na całej siatce 0–2 zaliczone tylko najmniejsze zakrzywienie z różnicą ≥ 0,30', () => {
    const t = lesson.tasks.find((x) => x.id === '1.11-z4') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const rows = Array.from({ length: 21 }, (_, k) => {
        const w = world(seed, k / 10);
        return { c: k / 10, p: pear(w.x, w.y), s: spear(w.x, w.y) };
      });
      const ok = (r: { p: number; s: number }) => Math.round(r.s * 100) - Math.round(r.p * 100) >= 30;
      const first = rows.find(ok);
      const passed: number[] = [];
      for (const r of rows) {
        const env = demoEnv(t.demo as Demo<unknown>, seed, { zakrzywienie: r.c });
        const g = gradeManipulation(t, t.demo.init(env), env);
        expect(richToPlain(g.status), `ziarno ${seed}, ${r.c}`).toContain(`Pearson ${fmt(r.p, 2)}, Spearman ${fmt(r.s, 2)}`);
        if (g.ok) passed.push(r.c);
      }
      expect(passed, `ziarno ${seed}`).toEqual(first ? [first.c] : []);
    }
  });

  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów; klatka szybka', () => {
    const { states, views, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((st, k) => {
      if (!st.animate) return;
      expect(st.animate.frame(states[k], states[k + 1], 0, env), st.id).toEqual(views[k]);
      expect(st.animate.frame(states[k], states[k + 1], 1, env), st.id).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) st.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `${st.id}: czas klatki`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy bez nachodzenia i w kadrze: kroki (z klatkami), piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string) => problems.push(...labelProblems(spec, area.W, area.H, where));
    for (const seed of SEEDS) {
      const { states, views, env } = runSteps(lesson, seed);
      views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
      lesson.steps.forEach((st, k) => {
        if (st.animate) for (const t of [0.2, 0.5, 0.9]) check(st.animate.frame(states[k], states[k + 1], t, env), AREA.kroki, `${st.id} t=${t}`);
      });
      for (const zakrzywienie of [0, 2]) check(runSteps(lesson, seed, { zakrzywienie }).views[stepIdx('znowu')], AREA.kroki, `znowu ${zakrzywienie}`);
      check(runSteps(lesson, seed, { ksztaltU: false }).views[stepIdx('u')], AREA.kroki, 'u wyłączone');
      const sb = lesson.sandbox as Demo<unknown>;
      for (const over of <Params[]>[{}, { n: 6 }, { n: 1000, bot: true }, { ksztalt: 'u', bot: true }, { ksztalt: 'linear', sila: 0 }]) {
        const e2 = demoEnv(sb, seed, over);
        check(sb.view(sb.init(e2), e2), AREA.piaskownica, `piaskownica ${JSON.stringify(over)}`);
      }
      for (const t of lesson.traps) {
        const e2 = demoEnv(t.demo as Demo<unknown>, seed);
        check(t.demo!.view(t.demo!.init(e2), e2), AREA.pulapki, `pułapka ${t.id}`);
      }
      for (const t of lesson.tasks) {
        const demo = (t as { demo?: Demo<unknown> }).demo;
        if (!demo) continue;
        for (const zakrzywienie of [0, 1, 2]) {
          const e2 = demoEnv(demo, seed, { zakrzywienie });
          check(demo.view(demo.init(e2), e2), AREA.zadania, `zadanie ${t.id}`);
        }
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji z nazwą angielską przy pierwszym użyciu', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const text = lesson.steps.map((st, i) => `${resolveText(st.what, states[i + 1], env)} ${resolveText(st.why, states[i + 1], env)}`).join(' ');
    const links = [...text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]);
    for (const l of links) expect(findTerm(l), l).toBeDefined();
    for (const [id, en] of [
      ['ranga', 'rank'],
      ['korelacja Spearmana', 'Spearman’s rho'],
      ['korelacja Kendalla', 'Kendall’s tau'],
      ['para zgodna', 'concordant pair'],
      ['zależność monotoniczna', 'monotonic relationship'],
    ]) {
      expect(findTerm(id)!.en).toBe(en);
      expect(text).toContain(`[[${id}]] (${en})`);
    }
  });
});

// ───────────────────────────── 5. przebieg domyślny ─────────────────────────────

describe('lekcja 1.11: przebieg domyślny (kryteria wyboru ziarna)', () => {
  it(`ziarno ${DEFAULT}: Pearson 0,58, Spearman ok. 0,89, Kendall ok. 0,71, próg zadania 4 w 1,2–1,5, U blisko zera`, () => {
    const w = world(DEFAULT, 1.5);
    expect(fmt(pear(w.x, w.y), 2)).toBe('0,58');
    expect(Math.abs(spear(w.x, w.y) - 0.89)).toBeLessThan(0.011);
    expect(Math.abs(kend(w.x, w.y) - 0.71)).toBeLessThan(0.011);
    expect(lesson.title).toContain('0,58');
    const first = Array.from({ length: 21 }, (_, k) => k / 10).find((c) => {
      const v = world(DEFAULT, c);
      return Math.round(spear(v.x, v.y) * 100) - Math.round(pear(v.x, v.y) * 100) >= 30;
    });
    expect(first).toBeGreaterThanOrEqual(1.2);
    expect(first).toBeLessThanOrEqual(1.5);
    const u = runSteps(lesson, DEFAULT).states[stepIdx('u')].big;
    for (const v of [pear(u.x, u.y), spear(u.x, u.y), kend(u.x, u.y)]) expect(Math.abs(v)).toBeLessThan(0.1);
  });
});
