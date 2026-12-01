/**
 * Lekcja 6.7 — testy szczegółowe (poza testem dymnym z describeLesson):
 * przeliczenie oszacowań, numerów granic i granic z surowych danych stanu inną drogą niż model.ts (własny rozkład
 * dwumianowy), działania w tekstach i wzorach, klucze odpowiedzi ze specyfikacji, zdania zależne od losowania
 * na wielu ziarnach, suwaki kroków i zadania 2, animacja i podpisy sceny, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_RANGE, type State } from '../../src/lessons/6.7/lesson';
import { DEFAULT_SEED_6_7 } from '../../src/lessons/6.7/model';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const D = DEFAULT_SEED_6_7;
const SEEDS20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const at = (states: State[], id: string): State => states[idx(id)];
const stepOf = (id: string) => lesson.steps[idx(id) - 1];

// ── niezależny rachunek: rozkład dwumianowy od góry (p ≥ 0,5), percentyl numpy, numery granic

function binomCdf(n: number, p: number): number[] {
  const pmf = new Array<number>(n + 1).fill(0);
  pmf[n] = p ** n;
  for (let k = n; k > 0; k--) pmf[k - 1] = (pmf[k] * k * (1 - p)) / ((n - k + 1) * p);
  const cdf: number[] = [];
  pmf.reduce((acc, v, k) => (cdf[k] = acc + v), 0);
  return cdf;
}
function ranks(n: number, pct: number): [number, number] {
  const cdf = binomCdf(n, pct / 100);
  const lo = cdf.findIndex((c) => c >= 0.025);
  const hiK = cdf.findIndex((c) => 1 - c <= 0.025);
  return [lo, hiK >= 0 && hiK < n ? hiK + 1 : NaN];
}
function pctile(sorted: ArrayLike<number>, pct: number): number {
  const pos = ((sorted.length - 1) * pct) / 100;
  const l = Math.floor(pos);
  return l + 1 < sorted.length ? sorted[l] + (sorted[l + 1] - sorted[l]) * (pos - l) : sorted[l];
}
function sortedSample(st: State): number[] {
  return Array.from(st.d.sample.raw).sort((a, b) => a - b);
}

/** Wzór jako działanie z pokazanych liczb (pierwiastek, potęga, nawiasy). */
function formulaProblem(f: LiveFormula, where: string): string | null {
  const txt = f.result.text;
  const shown = parseNumber(txt);
  if (shown === null) return null;
  const parts = f.expr.map((t) => (typeof t !== 'string' ? `(${parseNumber(t.text)})` : t === 'pierwiastek z' ? 'Math.sqrt' : t === 'do potęgi' ? '**' : t.replace(/×/g, '*').replace(/−/g, '-')));
  const v = Function(`return ${parts.join(' ')}`)() as number;
  const d = (/,(\d+)/.exec(txt)?.[1] ?? '').length;
  const unit = (txt.endsWith('%') ? 0.01 : 1) * 10 ** -d;
  return Math.abs(v - shown) <= unit * 0.5 + 1e-9 ? null : `${where}: „${f.result.label}” ${parts.join(' ')} = ${txt}`;
}

describe('lekcja 6.7 — rachunki', () => {
  it('przebieg domyślny jest typowy (kryteria wyboru ziarna)', () => {
    const { states } = runSteps(lesson, D);
    const x = sortedSample(states[0]);
    const est = pctile(x, 95);
    const [l, u] = ranks(200, 95);
    expect(Math.abs(est - 26.6)).toBeLessThan(0.1);
    expect(est).toBeLessThanOrEqual(27);
    expect(x[u - 1]).toBeGreaterThan(27);
    expect(x[u - 1] - est).toBeGreaterThan(est - x[l - 1]);
    const [ml, mu] = ranks(200, 50);
    expect(x[mu - 1] - x[ml - 1]).toBeLessThan(x[u - 1] - x[l - 1]);
    expect(Math.abs(pctile(x, 99) - 28.2)).toBeLessThan(0.15);
    expect(Math.abs(x[194] - 27.4)).toBeLessThanOrEqual(0.15);
    // oszacowanie wyraźnie różne od prawdy tygodnia (pytanie „jak daleko od prawdy”)
    const truth = pctile(Array.from(states[0].pop.values).sort((a, c) => a - c), 95);
    expect(Math.abs(est - truth)).toBeGreaterThanOrEqual(0.15);
  });

  it('wzory kroków zgadzają się z przeliczeniem z surowych danych (3 ziarna)', () => {
    for (const seed of [D, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const x = sortedSample(states[0]);
      const F = (id: string): LiveFormula[] => stepOf(id).formulas!(at(states, id), env);
      expect(F('szereg')[1].result.value).toBeCloseTo(pctile(x, 95), 9);
      const b = F('numery');
      expect(b.find((f) => f.result.label.startsWith('dolna'))!.result.value).toBe(x[183]);
      expect(b.find((f) => f.result.label.startsWith('górna'))!.result.value).toBe(x[196]);
      const truth = pctile(Array.from(states[0].pop.values).sort((a, c) => a - c), 95);
      const below = x.filter((v) => v <= truth).length;
      expect(richToPlain(resolveText(stepOf('odwracamy').what, at(states, 'odwracamy'), env))).toContain(`pod linią ${verb(below)} ${below} `);
      expect(F('p99').find((f) => f.result.label.startsWith('dolna'))!.result.value).toBe(x[194]);
      const machine = at(states, 'maszyna').d.machine;
      const inside = Array.from(machine).filter((c) => c >= 184 && c <= 196).length;
      expect(F('maszyna')[1].result.value).toBeCloseTo(inside / 1000, 9);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–20)', () => {
    const problems: string[] = [];
    let found = 0;
    for (const seed of SEEDS20) {
      for (const miara of ['50', '90', '99']) {
        const { states, env } = runSteps(lesson, seed, seed === 1 || miara === '50' ? { miara } : { miara, n: 72 });
        lesson.steps.forEach((s, i) => {
          const st = states[i + 1];
          for (const t of [s.what, s.why]) found += expectArithmetic(richToPlain(resolveText(t, st, env)), `ziarno ${seed}, krok ${s.id}`);
          for (const f of s.formulas?.(st, env) ?? []) {
            const p = formulaProblem(f, `ziarno ${seed}, krok ${s.id}`);
            if (p) problems.push(p);
          }
        });
        if (seed > 3) break;
      }
    }
    expect(found).toBeGreaterThan(80);
    const tasks = flattenTasks(lesson.tasks);
    const statics = [
      ...lesson.traps.map((t) => t.body),
      ...tasks.flatMap((t) => [t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : [])]),
      ...lesson.sheet.words.map((w) => w.note ?? ''),
      ...lesson.steps.flatMap((s) => (s.predict ? s.predict.hints : [])),
    ];
    statics.forEach((t, i) => (found += expectArithmetic(richToPlain(t), `teksty stałe ${i}`)));
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('klucze odpowiedzi i liczby ze specyfikacji', () => {
    expect(ranks(200, 50)).toEqual([86, 115]);
    expect(ranks(200, 95)).toEqual([184, 197]);
    expect(ranks(200, 99)).toEqual([195, NaN]);
    expect(ranks(100, 50)).toEqual([40, 61]);
    expect(ranks(100, 95)).toEqual([90, 100]);
    expect(ranks(40, 50)).toEqual([14, 27]);
    const tasks = flattenTasks(lesson.tasks);
    const num = (id: string): NumericTask => tasks.find((t) => t.id === id) as NumericTask;
    expect(num('6.7-z1a').answer).toBe(184);
    expect(num('6.7-z1a').mistakes!.map((m) => m.value)).toEqual([190, 10, 4]);
    expect(num('6.7-z1b').answer).toBe(27.8);
    expect(num('6.7-z1b').mistakes!.map((m) => m.value)).toEqual([30.6, 27.4, 25.2]);
    expect(num('6.7-z3').answer).toBe(72);
    expect(num('6.7-z3').mistakes!.map((m) => m.value)).toEqual([20, 59, 71, 368]);
    const z2 = tasks.find((t) => t.id === '6.7-z2') as ManipulationTask;
    expect(z2.samples.correct).toEqual({ n: 370 });
    const z5 = tasks.find((t) => t.id === '6.7-z5');
    expect(z5 && z5.kind === 'znajdz-blad' && z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
    const { states, env } = runSteps(lesson, D);
    const t7 = richToPlain(resolveText(stepOf('ile').what, at(states, 'ile'), env));
    expect(t7).toContain('p95 od 72 sesji');
    expect(t7).toContain('p99 od 368 sesji');
    expect(t7).toContain('do potęgi 367 = 0,02501');
    expect(richToPlain(resolveText(stepOf('p99').what, at(states, 'p99'), env))).toContain('do potęgi 200 = 0,134');
    expect(richToPlain(resolveText(stepOf('maszyna').what, at(states, 'maszyna'), env))).toContain('od 184 do 196');
  });

  it('zdania zależne od losowania są prawdziwe na wielu ziarnach', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_RANGE)!.predict!;
    let longer = 0;
    let above27 = 0;
    let narrowerMedian = 0;
    const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
    for (const seed of seeds) {
      const env = makeEnv(seed, defaultParams(lesson.params));
      let st = lesson.setup(env);
      for (const s of lesson.steps.slice(0, idx('maszyna'))) st = s.apply(st, env);
      expect(p.reveal([184, 196], st, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(p.reveal([189, 191], st, env).verdict).toBe('daleko');
      const inside = Array.from(st.d.machine).filter((c) => c >= 184 && c <= 196).length;
      expect(inside, `ziarno ${seed}`).toBeGreaterThan(930);
      const x = sortedSample(st);
      const e = pctile(x, 95);
      if (x[196] - e > e - x[183]) longer++;
      if (x[196] > 27) above27++;
      if (x[114] - x[85] < x[196] - x[183]) narrowerMedian++;
    }
    expect(longer / seeds.length).toBeGreaterThan(0.75);
    expect(above27 / seeds.length).toBeGreaterThan(0.85);
    expect(narrowerMedian / seeds.length).toBeGreaterThan(0.7);
  }, LESSON_TEST_TIMEOUT);

  it('przełącznik miary i suwak liczebności w krokach', () => {
    for (const miara of ['50', '90', '95', '99']) {
      const { states, env } = runSteps(lesson, D, { miara });
      const st = at(states, 'mediana');
      expect(st.measure).toBe(Number(miara));
      const txt = richToPlain(resolveText(stepOf('mediana').what, st, env));
      expect(/NaN|undefined/.test(txt)).toBe(false);
      const [l, u] = ranks(200, Number(miara));
      expect(txt).toContain(Number.isNaN(u) ? `pomiar nr ${l}` : `pomiary nr ${l} i ${u}`);
    }
    for (const n of [50, 71, 72, 367, 368, 1000]) {
      const { states, env } = runSteps(lesson, D, { n });
      const txt = richToPlain(resolveText(stepOf('ile').what, at(states, 'ile'), env));
      const has95 = 0.95 ** n <= 0.025;
      const has99 = 0.99 ** n <= 0.025;
      expect(txt).toContain(has99 ? 'Obie górne granice istnieją.' : has95 ? 'Górna granica p95 istnieje, p99 — jeszcze nie.' : 'Żadna z dwóch górnych granic jeszcze nie istnieje.');
    }
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 2: status prawdziwy przy każdym ustawieniu suwaka', () => {
    const z2 = flattenTasks(lesson.tasks).find((t) => t.id === '6.7-z2') as ManipulationTask;
    for (let n = 50; n <= 600; n += 10) {
      const env = makeEnv(D, { n });
      const res = z2.check(z2.demo.init(env), env);
      expect(res.ok, `n = ${n}`).toBe(n === 370);
      expect(richToPlain(res.status)).toContain(n < 368 ? 'za dużo' : n === 370 ? 'górna granica istnieje' : 'wystarczy mniej');
    }
  });
});

function verb(k: number): string {
  return k === 1 ? 'leży' : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 10 || k % 100 >= 20) ? 'leżą' : 'leży';
}

describe('lekcja 6.7 — scena', () => {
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
    for (const miara of ['50', '90', '99']) check(runSteps(lesson, D, { miara }).views[idx('mediana')], AREA.kroki, `miara ${miara}`);
    for (const n of [50, 368, 1000]) check(runSteps(lesson, D, { n }).views[idx('ile')], AREA.kroki, `n = ${n}`);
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
    demoCheck(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, { n: 20, percentyl: '99.9' }, { n: 2000, percentyl: '50', poziom: 99 }, { populacja: 'dlugosc', percentyl: '99' }, { populacja: 'pareto', n: 30, percentyl: '50', poziom: 90 }]);
    lesson.traps.forEach((t, i) => demoCheck(t.demo!, AREA.pulapki, `pułapka ${i + 1}`, i === 1 ? [{ tryb: 'klatki' }, { tryb: 'sesje' }] : [{}]));
    for (const t of flattenTasks(lesson.tasks)) {
      const demo = 'demo' in t ? (t.demo as Demo<unknown> | undefined) : undefined;
      if (demo) demoCheck(demo, AREA.zadania, `zadanie ${t.id}`, [{}, { n: 50 }, { n: 600 }]);
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji mają lekcję 6.7', () => {
    const { states, env } = runSteps(lesson, D);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links).toEqual(expect.arrayContaining(['statystyka pozycyjna', 'przedział z pozycji']));
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['statystyka pozycyjna', 'przedział z pozycji']) expect(findTerm(id)?.lessons).toContain('6.7');
  });
});
