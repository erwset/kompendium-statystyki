/**
 * Lekcja 2.14 „Prawo wielkich liczb — i jego granice” — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Światy przeliczone inną drogą (losowanie wprost z Rng, sortowanie zamiast kopców).
 *   3. „Pokazane składniki dają pokazany wynik”, działania w tekstach; twierdzenia zależne od losowania.
 *   4. Klucze odpowiedzi, rachunki bez losowania, predykcje; przebieg domyślny.
 *   5. Animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, FormulaTerm, LiveFormula, MethodTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import type { Rng } from '../../src/stats/rng';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_BAND, _test, type State } from '../../src/lessons/2.14/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
/** Ziarna testów wieloziarnowych (symulacja jednego ziarna to ok. 1,5 s — pamięć podręczna model.ts trzyma wyniki). */
const SEEDS = [1, 2, 3, 4, DEFAULT, 12345];
const stepAt = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const shown = (t: string): number => parseNumber(t)!;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const labelsOf = (spec: SceneSpec): string[] => spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((i) => i.text) : []));
const plainText = (id: string, f: 'what' | 'why', states: State[], env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(lesson.steps[stepAt(id) - 1][f], states[stepAt(id)], env));
const nbsp = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');

// ───────────────────────────── światy wprost z generatora ─────────────────────────────

/** Liczba z [0, 1) z 53 bitów — zapis niezależny od model.ts. */
const uniform53 = (r: Rng): number => {
  const a = r.next() >>> 5;
  const b = r.next() >>> 6;
  return (a * 2 ** 26 + b) / 2 ** 53;
};
interface Raw {
  mean: number;
  max: number;
  sum: number;
  xs?: Float64Array;
}
function rawWorlds(seed: number, kind: 'klatka' | 'przestoj', alpha = 1.2, keep = 0, n = 100_000, stream?: number): Raw[] {
  const root = makeEnv(seed, {}).rng(stream ?? (kind === 'klatka' ? 1 : 2));
  const out: Raw[] = [];
  for (let w = 0; w < 20; w++) {
    const r = root.fork();
    const xs = w < keep ? new Float64Array(n) : undefined;
    let sum = 0;
    let max = 0;
    for (let i = 0; i < n; i++) {
      const x = kind === 'klatka' ? 20 * Math.exp(0.25 * r.normal()) : 0.2 / Math.pow(1 - uniform53(r), 1 / alpha);
      sum += x;
      if (x > max) max = x;
      if (xs) xs[i] = x;
    }
    out.push({ mean: sum / n, max, sum, xs });
  }
  return out;
}
const sortedMedian = (xs: Float64Array): number => {
  const s = Float64Array.from(xs).sort();
  return (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Wartość wzoru z liczb NA EKRANIE: + − × /, nawiasy. */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  const factor = (): number => {
    const t = toks[k++];
    if (t === '(') {
      const v = sum();
      k++;
      return v;
    }
    return typeof t === 'string' ? Number(t) : shown((t as FormulaTerm).text);
  };
  const product = (): number => {
    let v = factor();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * factor() : v / factor();
    return v;
  };
  function sum(): number {
    let v = product();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + product() : v - product();
    return v;
  }
  return sum();
}
function expectFormula(f: LiveFormula, where: string): void {
  const d = decimals(f.result.text);
  const unit = (f.result.text.trim().endsWith('%') ? 0.01 : 1) * 10 ** -d;
  expect(Math.abs(evalShown(f) - shown(f.result.text)), `${where}: ${f.result.label}`).toBeLessThanOrEqual(0.5 * unit + 1e-12);
}

const rawDefault: Raw[] = [];

describe('lekcja 2.14: światy przeliczone inną drogą', () => {
  for (const seed of [DEFAULT, 2]) {
    it(`ziarno ${seed}: średnie, maksima, sumy, mediany i odczyty na scenie`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, views } = runSteps(lesson, seed);
      const s = states[0] as State;
      const frames = rawWorlds(seed, 'klatka');
      const stalls = rawWorlds(seed, 'przestoj', 1.2, 2);
      if (seed === DEFAULT) rawDefault.push(...stalls);
      const lastOf = (a: Float64Array): number => a[a.length - 1];
      frames.forEach((r, w) => {
        expect(lastOf(s.frames.lines[w].run)).toBeCloseTo(r.mean, 9);
        expect(s.frames.lines[w].max).toBeCloseTo(r.max, 9);
      });
      stalls.forEach((r, w) => {
        expect(lastOf(s.stalls.lines[w].run) / r.mean).toBeCloseTo(1, 12);
        expect(s.stalls.lines[w].sum / r.sum).toBeCloseTo(1, 12);
      });
      if (seed === DEFAULT) rawWorlds(seed, 'przestoj', 0.9).forEach((r, w) => expect(lastOf(s.heavy.lines[w].run) / r.mean).toBeCloseTo(1, 12));
      for (let w = 0; w < 2; w++) expect(lastOf(s.median.lines[w].run)).toBeCloseTo(sortedMedian(stalls[w].xs!), 12);
      const inBand = stalls.filter((r) => Math.abs(r.mean / 1.2 - 1) <= 0.1).length;
      const below = stalls.filter((r) => r.mean < 1.2).length;
      expect(labelsOf(views[stepAt('ogon')])).toContain(`pomarańczowe w pasie: ${inBand} z 20`);
      expect(labelsOf(views[stepAt('zaniza')])).toContain(`poniżej prawdy: ${below} z 20`);
      const m = frames.map((r) => r.mean);
      const f2 = (x: number): string => x.toFixed(2).replace('.', ',');
      expect(labelsOf(views[stepAt('spokojna')])).toContain(`po 100 000: od ${f2(Math.min(...m))} ms do ${f2(Math.max(...m))} ms`);
    });
  }

  it('średnia ucięta: górne 0,1% wyrzucone (sortowanie) daje to samo co kopce', () => {
    const trapDemo = lesson.traps[1].demo! as Demo<{ trimmed: { lines: Array<{ run: Float64Array }> } }>;
    const st = trapDemo.init(makeEnv(DEFAULT, { utnij: true }));
    const raw = rawDefault.length ? rawDefault : rawWorlds(DEFAULT, 'przestoj', 1.2, 2);
    for (let w = 0; w < 2; w++) {
      const s = Float64Array.from(raw[w].xs!).sort();
      let sum = 0;
      for (let i = 0; i < 100_000 - 100; i++) sum += s[i];
      const run = st.trimmed.lines[w].run;
      expect(run[run.length - 1] / (sum / 99_900)).toBeCloseTo(1, 10);
    }
  });
});

// ───────────────────────────── wzory, działania, twierdzenia z losowania ─────────────────────────────

describe('lekcja 2.14: pokazane składniki dają pokazany wynik; twierdzenia na wielu ziarnach', () => {
  it('ziarna 1–4, 7 i 12345: wzory i działania w krokach; pas, „poniżej”, mediany, ucięcie; odmiana', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let arith = 0;
    let band = 0;
    let below = 0;
    let worlds = 0;
    for (const seed of SEEDS) {
      const { states, env, views } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        for (const f of step.formulas?.(s, env) ?? []) expectFormula(f, `ziarno ${seed}, krok ${step.id}`);
        for (const t of [step.what, step.why]) arith += expectArithmetic(richToPlain(resolveText(t, s, env)), `ziarno ${seed}, krok ${step.id}`);
      });
      const s = states[0] as State;
      const last = (a: Float64Array): number => a[a.length - 1];
      const means = s.stalls.lines.map((L) => last(L.run));
      band += means.filter((m) => Math.abs(m / 1.2 - 1) <= 0.1).length;
      below += means.filter((m) => m < 1.2).length;
      worlds += 20;
      // mediany zawsze w pasie (błąd standardowy mediany ok. 0,3%), klatki też; średnie ucięte nigdy
      expect(s.median.lines.every((L) => Math.abs(last(L.run) / 0.356359 - 1) <= 0.1), `ziarno ${seed}`).toBe(true);
      expect(s.frames.lines.every((L) => Math.abs(last(L.run) / 20.6349 - 1) <= 0.01), `ziarno ${seed}`).toBe(true);
      const trim = (lesson.traps[1].demo!.init(makeEnv(seed, { utnij: true })) as { trimmed: State['stalls'] }).trimmed;
      expect(trim.lines.every((L) => last(L.run) / 1.2 < 0.9), `ziarno ${seed}`).toBe(true);
      // przy wykładniku 0,9 średnie po 100 000 to co najmniej kilka sekund
      expect(Math.min(...s.heavy.lines.map((L) => last(L.run))), `ziarno ${seed}`).toBeGreaterThan(2);
      // odmiana i warianty zdań
      const all = lesson.steps.map((_, k) => plainText(lesson.steps[k].id, 'what', states as State[], env)).join(' ') + labelsOf(views[stepAt('udzial')]).join(' ');
      expect(all, `ziarno ${seed}`).not.toMatch(/\b1 skoków|\b[234] skoków|\b1 światów|NaN|undefined/);
      expect(plainText('udzial', 'what', states as State[], env), `ziarno ${seed}`).toMatch(/(nie było ani jednego skoku|był 1 skok|były [234] skoki|było \d+ skoków|były \d*[234] skoki)/);
    }
    // rachunek referencyjny: 39% w pasie, 83% poniżej — zgodność w 3 błędach standardowych
    const se = (p: number): number => 3 * Math.sqrt((p * (1 - p)) / worlds);
    expect(Math.abs(band / worlds - 0.39)).toBeLessThan(se(0.39));
    expect(Math.abs(below / worlds - 0.83)).toBeLessThan(se(0.83));
    for (const t of lesson.traps) arith += expectArithmetic(richToPlain(t.body), t.id);
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) arith += expectArithmetic(richToPlain(h), t.id);
    for (const w of lesson.sheet.words) arith += expectArithmetic(richToPlain(w.note ?? ''), w.name);
    expect(arith).toBeGreaterThan(5);
  });

  it('piaskownica, pułapki i zadanie: wzory na ustawieniach skrajnych', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sets: Params[] = [{}, { alfa: 0.8 }, { alfa: 1 }, { alfa: 3, swiaty: '1' }, { stat: 'mediana', alfa: 0.8 }, { stat: 'ucieta', wskaznik: 'oba' }, { wskaznik: 'klatka', n: 10 }, { n: 100_000, alfa: 0.9 }];
    for (const p of [...sets, { alfa: 3 }, { alfa: 3, n: 100_000 }, { alfa: 0.8, n: 10 }, { wskaznik: 'klatka', n: 100_000 }] as Params[]) {
      const e = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...p });
      const st = lesson.sandbox.init(e);
      const fs = lesson.sandbox.formulas!(st, e);
      for (const f of fs) expectFormula(f, `piaskownica ${JSON.stringify(p)}`);
      // odczyt udziału = wynik wzoru obok (te same zaokrąglenia), iloraz z pokazanych liczb
      const r = lesson.sandbox.readouts!(st, e).find((x) => x.label === 'udział największego pomiaru w sumie')!;
      expect(r.text, `piaskownica ${JSON.stringify(p)}`).toBe(fs[0].result.text);
      const [a, , b] = fs[0].expr as FormulaTerm[];
      const d = decimals(fs[0].result.text);
      expect(Math.abs(shown(a.text) / shown(b.text) - shown(r.text)), `piaskownica ${JSON.stringify(p)}`).toBeLessThanOrEqual(0.5 * 0.01 * 10 ** -d + 1e-12);
    }
    const t2 = task<PredictTask>('2.14-z2-zanizenie');
    for (const seed of SEEDS) {
      const e = makeEnv(seed, {});
      for (const f of t2.demo!.formulas!(t2.demo!.init(e), e)) expectFormula(f, `zadanie 2, ziarno ${seed}`);
    }
  });
});

// ───────────────────────────── klucze i rachunki ─────────────────────────────

describe('lekcja 2.14: klucze odpowiedzi i rachunki bez losowania', () => {
  it('rachunki: wartości oczekiwane, mediana, ucięcie (scipy / wzór)', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const f2 = lesson.steps[stepAt('ogon') - 1].formulas!(states[stepAt('ogon')], env);
    expect(f2[0].result.text).toBe('1,2');
    expect(plainText('ogon', 'what', states as State[], env)).toContain('krócej niż 0,36 s');
    // (0,2 / 2)^1,2 = 0,0631; (0,2 / 20)^1,2 = 0,00398; 100^(1/6) = 2,15; √100 = 10
    const ogon = plainText('ogon', 'what', states as State[], env);
    expect(ogon).toContain('dłuższego niż 2 s to (0,2 / 2) do potęgi 1,2, czyli ok. 6%, a dłuższego niż 20 s — (0,2 / 20) do potęgi 1,2, czyli ok. 0,4%.');
    expect(ogon).toContain('Liczba 1,2 w potędze to wykładnik ogona (tail index)');
    expect(ogon).toContain('robi się węższy tylko ok. 2,2 raza, a lejek czasu klatki — 10 razy.');
    expect(ogon).not.toContain('prawie się nie zwęża');
    expect(plainText('spokojna', 'what', states as State[], env)).toContain('(20,63 ms)');
    // scipy.stats.pareto(b=1.2, scale=0.2): średnia ucięta górnego 0,1% = 0,8213 → spadek o 32%
    expect(lesson.traps[1].body).toContain('0,82 s');
    expect(richToPlain(lesson.traps[1].body)).toContain('0,82 / 1,20 = 0,68');
    expect(richToPlain(lesson.traps[1].body)).toContain('o ok. 32% niższa');
    expect(lesson.title).toBe('Kiedy średnia przestaje skakać?');
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('raz wychodzi 1,0 s, raz 1,5 s');
  });

  it('zadanie 1 (dobierz metodę), 3 (liczbowe) i 4 (znajdź błąd)', () => {
    const m = task<MethodTask>('2.14-z1-wskazniki');
    expect(Object.fromEntries(m.scenarios.map((s) => [s.id, s.correct]))).toEqual({ klatka: 'szybko', sesje: 'ogon', awarie: 'szybko', zdarzenia: 'ogon', awatary: 'szybko', latka: 'ogon' });
    const n = task<NumericTask>('2.14-z3-udzial');
    expect(n.answer).toBe(0.25);
    for (const ok of ['0,25', '25%', '3100/12400', '0,253']) expect(gradeTask(n, ok).correct, ok).toBe(true);
    for (const bad of ['0,0001', '4', '0,75', '25']) expect(gradeTask(n, bad).correct, bad).toBe(false);
    expect(n.solution.join(' ')).toContain('≈ 0,93 s');
    const f = task<FindErrorTask>('2.14-z4-boty');
    expect(f.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(richToPlain(f.hints[2])).toContain(`40 × 14${' '}400 = 576${' '}000`);
    expect(f.context).toContain('do 42,5 min');
  });

  it('predykcje: krok 2 i zadanie 2 — werdykty na ziarnach 1–4, 7 i 12345', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[stepAt('ogon') - 1].predict!;
    expect(p.id).toBe(PREDICT_BAND);
    const t2 = task<PredictTask>('2.14-z2-zanizenie');
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      const after = states[stepAt('ogon')];
      expect(gradePredict(p, 8, after, env).verdictKind, `ziarno ${seed}`).toBe('trafione');
      const e = makeEnv(seed, {});
      const st = t2.demo!.init(e);
      expect(gradePredict(t2, 17, st, e).verdictKind, `ziarno ${seed}`).toBe('trafione');
      // typowa pomyłka „połowa”: nigdy nie jest trafiona, nawet gdy los dał mało światów poniżej (ziarno 12345: 12 z 20)
      const k = (st as { stalls: State['stalls'] }).stalls.lines.filter((L) => L.run[L.run.length - 1] < 1.2).length;
      if (seed === 12345) expect(k).toBe(12);
      for (const half of [8, 10, 12]) {
        const r = gradePredict(t2, half, st, e);
        expect(r.verdictKind, `ziarno ${seed}, odpowiedź ${half}`).toBe('daleko');
        expect(richToPlain(r.details.join(' ')), `ziarno ${seed}`).toContain('połowa powyżej, połowa poniżej');
        if (Math.abs(half - k) <= 3) expect(richToPlain(r.details.join(' ')), `ziarno ${seed}`).toContain(`W tym losowaniu wyszło ${k} z 20, ale to rzadki przypadek: zwykle poniżej prawdy kończy ok. 17 z 20.`);
      }
      // blisko wyniku losowania i wyraźnie powyżej połowy — trafione
      if (k >= 13) expect(gradePredict(t2, k, st, e).verdictKind, `ziarno ${seed}`).toBe('trafione');
      expect(gradePredict(p, 20, after, env).verdictKind === 'trafione', `ziarno ${seed}`).toBe(Math.abs(20 - _test.inBand(after as State)) <= 3);
    }
  });

  it(`przebieg domyślny (ziarno ${DEFAULT}): liczby typowe`, () => {
    const s = runSteps(lesson, DEFAULT).states[0] as State;
    const last = (a: Float64Array): number => a[a.length - 1];
    const means = s.stalls.lines.map((L) => last(L.run));
    const band = means.filter((m) => Math.abs(m / 1.2 - 1) <= 0.1).length;
    const below = means.filter((m) => m < 1.2).length;
    expect(band).toBeGreaterThanOrEqual(6);
    expect(band).toBeLessThanOrEqual(10);
    expect(below).toBeGreaterThanOrEqual(15);
    expect(below).toBeLessThanOrEqual(18);
    // świat „1,5 s” z pytania lekcji: co najmniej jeden kończy wyraźnie powyżej pasa (najlepiej 1,4–1,6 s), najniższy ok. 1,0 s
    expect(Math.max(...means)).toBeGreaterThan(1.4);
    expect(Math.max(...means)).toBeLessThan(1.6);
    expect(Math.min(...means)).toBeGreaterThan(0.95);
    expect(Math.min(...means)).toBeLessThan(1.05);
    const shares = s.stalls.lines.map((L) => L.max / L.sum).sort((a, b) => a - b);
    expect(shares[9]).toBeGreaterThan(0.02);
    expect(shares[9]).toBeLessThan(0.06);
    const heavy = s.heavy.lines.map((L) => last(L.run));
    expect(Math.max(...heavy)).toBeLessThan(40);
    const st = task<PredictTask>('2.14-z2-zanizenie').demo!.init(makeEnv(DEFAULT, {})) as { stalls: State['stalls'] };
    const tb = st.stalls.lines.filter((L) => last(L.run) < 1.2).length;
    expect(tb).toBeGreaterThanOrEqual(14);
    expect(tb).toBeLessThanOrEqual(19);
    expect(nbsp(100000)).toBe('100 000');
  });
});

// ───────────────────────────── scena, animacje, słownik ─────────────────────────────

describe('lekcja 2.14: scena i animacje', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    for (const step of lesson.steps) {
      if (!step.animate) continue;
      const k = stepAt(step.id);
      const a = step.animate;
      expect(a.frame(states[k - 1], states[k], 0, env), step.id).toEqual(views[k - 1]);
      expect(a.frame(states[k - 1], states[k], 1, env), step.id).toEqual(views[k]);
      a.frame(states[k - 1], states[k], 0.5, env);
      const t0 = performance.now();
      for (let i = 1; i < 30; i++) a.frame(states[k - 1], states[k], i / 30, env);
      expect((performance.now() - t0) / 29, step.id).toBeLessThan(8);
    }
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki animacji, piaskownica, pułapki, zadanie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of [DEFAULT, 2, 12345]) {
      const { views, states, env } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((s, k) => {
        if (!s.animate) return;
        for (const t of [0.2, 0.5, 0.8]) problems.push(...labelProblems(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${s.id} t=${t}`));
      });
    }
    const check = (demo: Demo<unknown>, params: Params, area: { W: number; H: number }, where: string) => {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...params });
      problems.push(...labelProblems(demo.view(demo.init(env), env), area.W, area.H, where));
    };
    for (const p of [{}, { alfa: 0.8 }, { wskaznik: 'oba', stat: 'ucieta' }, { stat: 'mediana', swiaty: '1' }, { wskaznik: 'klatka', n: 10 }] as Params[]) check(lesson.sandbox, p, AREA.piaskownica, `piaskownica ${JSON.stringify(p)}`);
    for (const t of lesson.traps) for (const p of [{}, { n: 100_000 }, { utnij: true }] as Params[]) check(t.demo!, p, AREA.pulapki, `pułapka ${t.id}`);
    check(task<PredictTask>('2.14-z2-zanizenie').demo!, {}, AREA.zadania, 'zadanie 2');
    expect(problems).toEqual([]);
  });
});

describe('lekcja 2.14: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; terminy lekcji są podlinkowane', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      for (const f of s.formulas?.(states[k + 1], env) ?? []) texts.push(f.note ?? '');
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    const used = new Set<string>();
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), id).toBeDefined();
    for (const id of ['średnia bieżąca', 'wykładnik ogona']) {
      expect(used.has(id), id).toBe(true);
      expect(findTerm(id)?.lessons, id).toContain('2.14');
    }
  });
});
