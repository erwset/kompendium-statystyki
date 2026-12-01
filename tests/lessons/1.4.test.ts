/**
 * Lekcja 1.4 „Rozrzut” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (własne funkcje, bez model.ts).
 *   3. Wzory przeliczone z surowych danych stanu; „pokazane składniki dają pokazany wynik”.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; przebieg domyślny.
 *   5. Predykcje, zadania, pułapki; animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FormulaTerm, LiveFormula, NumericTask, OrderTask, Params, PredictTask } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_ERR, type State } from '../../src/lessons/1.4/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);
const avg = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
/** Percentyl jak numpy (method="linear"), napisany od nowa. */
function pct(xs: ArrayLike<number>, p: number): number {
  const s = sorted(xs);
  const h = ((s.length - 1) * p) / 100;
  const k = Math.floor(h);
  return k + 1 >= s.length ? s[k] : s[k] + (h - k) * (s[k + 1] - s[k]);
}
const varN = (xs: number[]): number => {
  const m = avg(xs);
  return avg(xs.map((v) => (v - m) ** 2));
};
const iqrOf = (xs: number[]): number => pct(xs, 75) - pct(xs, 25);
const madOf = (xs: number[]): number => {
  const m = pct(xs, 50);
  return pct(
    xs.map((v) => Math.abs(v - m)),
    50,
  );
};
const shown = (t: string): number => parseNumber(t) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const plain = (t: string): string => richToPlain(t);

/** Wartość wzoru z POKAZANYCH liczb: + − × /, nawiasy i „pierwiastek z (”. Inne słowa → null. */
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

const HOL = [13, 15, 16, 17, 19];
const ARENA = [10, 14, 16, 18, 22];
const ERR = [13, 15, 16, 17, 39];

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.4: liczby ze specyfikacji', () => {
  it('Hol, Arena i Hol z błędem: rozstęp, wariancja, odchylenie, IQR, MAD', () => {
    expect([avg(HOL), avg(ARENA)]).toEqual([16, 16]);
    expect([Math.max(...HOL) - Math.min(...HOL), varN(HOL), Math.sqrt(varN(HOL)), iqrOf(HOL), madOf(HOL)]).toEqual([6, 4, 2, 2, 1]);
    expect([Math.max(...ARENA) - Math.min(...ARENA), varN(ARENA), Math.sqrt(varN(ARENA)), iqrOf(ARENA), madOf(ARENA)]).toEqual([12, 16, 4, 4, 2]);
    expect(varN(ERR)).toBeCloseTo(92, 9);
    expect(Math.sqrt(varN(ERR))).toBeCloseTo(9.59, 2);
    expect([iqrOf(ERR), madOf(ERR), avg(ERR)]).toEqual([2, 1, 20]);

    const run = runSteps(lesson, SEEDS[0]);
    const r = (id: string): number[] => formulasAt(run, id).map((f) => f.result.value);
    expect(r('srednia')).toEqual([16, 16]);
    expect(r('rozstep')).toEqual([6, 12]);
    expect(r('odchylenia')).toEqual([0, 0]);
    expect(r('kwadraty')).toEqual([20, 4, 16]);
    expect(r('bok')).toEqual([2, 4]);
    expect(r('mediany')).toEqual([2, 1, 4, 2]);
    expect(r('blad')).toEqual([460, 92, 9.59, 26]);
    expect(r('odpowiedz')).toEqual([2, 2]);
    expect(lesson.title).toBe('Dlaczego w Arenie szarpie, skoro średnia jest taka sama?');
    expect(textAt(run, 'blad')).toContain('wariancja = 460 / 5 = 92 ms²');
    expect(textAt(run, 'blad')).toContain('4,8 raza');
    expect(textAt(run, 'mediany')).toContain('w szeregu 0, 1, 1, 3, 3');
  });

  it('krok 8: tabela przed / po, 5 sesji; kolumny 1000 sesji z surowych danych stanu', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const st = run.states[stepIndex('przezyl')];
      const t = run.views[stepIndex('przezyl')].overlays![0];
      if (t.kind !== 'table') throw new Error('brak tabeli');
      const cells = t.rows.map((row) => row.cells.map((c) => shown(c.text.split(' ')[0])));
      expect(cells.map((c) => c.slice(0, 2))).toEqual([
        [6, 26],
        [4, 92],
        [2, 9.59],
        [2, 2],
        [1, 1],
      ]);
      const big = st.big;
      const bad = big.map((v, i) => (i === 0 ? v * 10 : v));
      expect(big.length).toBe(1000);
      const r2 = (x: number): number => Math.round(x * 100) / 100;
      expect(Math.abs(cells[2][2] - r2(Math.sqrt(varN(big))))).toBeLessThan(0.0100001);
      expect(Math.abs(cells[2][3] - r2(Math.sqrt(varN(bad))))).toBeLessThan(0.0100001);
      expect(Math.abs(cells[3][2] - r2(iqrOf(big)))).toBeLessThan(0.0100001);
      expect(Math.abs(cells[4][3] - r2(madOf(bad)))).toBeLessThan(0.0100001);
    }
  });

  it('pułapka 2: numpy 2,000, pandas 2,236; przy 1000 sesjach różnica 0,05%', () => {
    const demo = lesson.traps[1].demo!;
    const at = (n: number) => demo.readouts!(demo.init(makeEnv(1, { n })), makeEnv(1, {}));
    expect(at(5).map((x) => x.text)).toEqual(['2,000', '2,236', '11,80']);
    expect(at(1000)[2].text).toBe('0,05');
    expect(plain(lesson.traps[1].body)).toContain('numpy daje 2,000 ms, a pandas 2,236 ms');
  });
});

// ───────────────────────────── wzory i losowanie ─────────────────────────────

describe('lekcja 1.4: wzory i twierdzenia losowe', () => {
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
    expect(found).toBeGreaterThan(20);
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica, pułapki i scena zadania: wzory zgodne na siatce ustawień, odczyty bez NaN', () => {
    const sb: Params[] = [5, 10, 20, 1000].flatMap((n) =>
      ['lekcja', 'generator'].flatMap((zrodlo) => ['klatka', 'ladowanie'].flatMap((metryka) => ['n', 'n1'].flatMap((dzielnik) => [5, 19, 60].map((blok) => ({ n, zrodlo, metryka, dzielnik, blok }))))),
    );
    const demos: Array<{ name: string; demo: Demo<unknown>; settings: Params[] }> = [
      { name: 'piaskownica', demo: lesson.sandbox, settings: sb },
      { name: 'pułapka 1', demo: lesson.traps[0].demo!, settings: [{ ksztalt: 'ogon' }, { ksztalt: 'dzwon' }] },
      { name: 'pułapka 2', demo: lesson.traps[1].demo!, settings: [5, 10, 20, 50, 100, 1000].map((n) => ({ n })) },
      { name: 'zadanie 4', demo: (lesson.tasks.find((t) => t.id === '1.4-z4') as PredictTask).demo!, settings: [{}] },
    ];
    for (const { name, demo, settings } of demos) {
      for (const seed of [SEEDS[0], 2]) {
        for (const over of settings) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), ...over });
          const s = demo.init(env);
          for (const f of demo.formulas?.(s, env) ?? []) expectShownConsistent(f, `${name}, ziarno ${seed}, ${JSON.stringify(over)}`);
          for (const r of demo.readouts?.(s, env) ?? []) expect(r.text, `${name} ${JSON.stringify(over)}`).not.toMatch(/NaN|undefined|Infinity/);
        }
      }
    }
    // piaskownica: odczyty z surowych wartości
    const env = makeEnv(3, { ...defaultParams(lesson.sandbox.params), n: 200, zrodlo: 'generator', metryka: 'ladowanie' });
    const s = lesson.sandbox.init(env) as { values: number[] };
    const rd = lesson.sandbox.readouts!(s, env);
    expect(rd.find((r) => r.label.startsWith('IQR'))!.value).toBeCloseTo(iqrOf(s.values), 9);
    expect(rd.find((r) => r.label.startsWith('MAD'))!.value).toBeCloseTo(madOf(s.values), 9);
    expect(rd.find((r) => r.label.startsWith('odchylenie'))!.value).toBeCloseTo(Math.sqrt(varN(s.values)), 2);
    const lessonSet = lesson.sandbox.init(makeEnv(1, { ...defaultParams(lesson.sandbox.params), blok: 39 })) as { values: number[] };
    expect(lessonSet.values).toEqual(ERR);
  }, LESSON_TEST_TIMEOUT);

  it('twierdzenia zależne od losowania, ziarna 1–15: krok 8 i pułapka 1', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const run = runSteps(lesson, seed);
      const big = run.states[stepIndex('przezyl')].big;
      const bad = big.map((v, i) => (i === 0 ? v * 10 : v));
      expect(Math.sqrt(varN(bad)) / Math.sqrt(varN(big)), `ziarno ${seed}`).toBeGreaterThan(1.3);
      expect(Math.abs(iqrOf(bad) / iqrOf(big) - 1), `ziarno ${seed}: IQR`).toBeLessThan(0.02);
      expect(Math.abs(madOf(bad) / madOf(big) - 1), `ziarno ${seed}: MAD`).toBeLessThan(0.02);
      const t1 = lesson.traps[0].demo!;
      for (const ksztalt of ['ogon', 'dzwon']) {
        const env = makeEnv(seed, { ksztalt });
        const xs = (t1.init(env) as { values: number[] }).values;
        const m = Math.round(avg(xs) * 100) / 100;
        const sd = Math.round(Math.sqrt(varN(xs)) * 100) / 100;
        const share = xs.filter((v) => v >= m - sd && v <= m + sd).length / xs.length;
        if (ksztalt === 'ogon') {
          expect(share, `ziarno ${seed}`).toBeGreaterThan(0.8);
          expect(m - 2 * sd, `ziarno ${seed}`).toBeLessThan(0);
        } else {
          expect(Math.abs(share - 0.683), `ziarno ${seed}: dzwon`).toBeLessThan(0.05);
          expect(Math.min(...xs)).toBeGreaterThan(0);
        }
      }
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

describe('lekcja 1.4: predykcje i zadania', () => {
  const run = runSteps(lesson, SEEDS[0]);
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('krok 7: „ponad 4 razy” trafione, „mniej niż 2 razy” daleko z diagnozą', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_ERR)!.predict!;
    const st = run.states[stepIndex('blad')];
    expect(p.reveal('ponad', st, run.env).verdict).toBe('trafione');
    expect(p.reveal('kilka', st, run.env).verdict).toBe('blisko');
    expect(plain(p.reveal('mniej', st, run.env).comment)).toContain('to tylko jedna sesja');
  });

  it('zadania 1 i 3: klucze 4 i 2, pomyłki 16, 4,47, 3,6, 0 oraz 7, 0, 13,63', () => {
    const z1 = task<NumericTask>('1.4-z1');
    const z3 = task<NumericTask>('1.4-z3');
    expect(z1.answer).toBe(Math.sqrt(varN([24, 27, 31, 33, 35])));
    expect(z1.answer).toBe(4);
    expect(z1.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([16, 4.47, 3.6, 0]);
    expect(z3.answer).toBe(madOf([18, 20, 21, 22, 23, 25, 60]));
    expect(z3.answer).toBe(2);
    expect(z3.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([7, 0, 13.63]);
    expect(gradeTask(z1, '4 ms').correct).toBe(true);
    expect(gradeTask(z1, '4,47').correct).toBe(false);
    expect(gradeTask(z3, '2').correct).toBe(true);
  });

  it('krok 3: składniki sumy odchyleń w kolejności sesji 1…5; zadanie 1 w Arenie na słabym sprzęcie; zadanie 3: „prawie 7 razy (13,6 / 2 = 6,8)”', () => {
    for (const f of formulasAt(run, 'odchylenia')) {
      const labels = f.expr.filter((t): t is FormulaTerm => typeof t !== 'string').map((t) => t.label.replace(' (ujemne, bez minusa)', ''));
      expect(labels).toEqual([1, 2, 3, 4, 5].map((i) => `odchylenie sesji ${i}`));
    }
    const z1 = task<NumericTask>('1.4-z1');
    expect(z1.prompt).toContain('w Arenie na słabym sprzęcie');
    expect(z1.prompt).not.toContain('Galeri');
    expect(task<NumericTask>('1.4-z3').explanation).toContain('prawie 7 razy więcej (13,6 / 2 = 6,8)');
  });

  it('zadania 2, 4, 5: IQR i MAD, wariancja 64 (pomyłka 32), kolejność', () => {
    const z2 = task<ChoiceTask>('1.4-z2');
    expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['iqr', 'mad']);
    for (const o of z2.options.filter((x) => !x.correct)) {
      expect(o.why.startsWith('Kusi, bo'), o.id).toBe(true);
      expect(o.why, o.id).not.toMatch(/IQR|MAD/);
    }
    expect(plain(z2.options[0].why)).toContain('377 ms');
    const z4 = task<PredictTask>('1.4-z4');
    const env = makeEnv(SEEDS[0], {});
    const st = z4.demo!.init(env);
    expect(z4.reveal(64, st, env).verdict).toBe('trafione');
    expect(z4.reveal(32, st, env).verdict).toBe('daleko');
    expect(z4.reveal(64, st, env).truthText).toContain('64 ms²');
    expect(task<OrderTask>('1.4-z5').items.map((i) => i.id)).toEqual(['srednia', 'odejmij', 'kwadrat', 'dodaj', 'podziel', 'pierwiastek']);
  });

  it('zadania: trzy podpowiedzi, trzecia z rachunkiem, pierwsza bez wyniku', () => {
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      expect(expectArithmetic(plain(t.hints[2]), `${t.id}: podpowiedź 3`), t.id).toBeGreaterThan(0);
      expect(plain(t.hints[0]), t.id).not.toMatch(/= \d/);
      expect(typeof t.prompt, t.id).toBe('string');
    }
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('lekcja 1.4: animacje, podpisy, słownik', () => {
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

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki animacji, piaskownica, pułapki, zadanie 4', () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      const { views, states, env } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      if (seed === SEEDS[0]) {
        lesson.steps.forEach((step, k) => {
          if (!step.animate) return;
          for (const t of [0.25, 0.5, 0.75]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`));
        });
      }
    }
    const sb: Params[] = [{}, { blok: 5 }, { blok: 60 }, { blok: 39 }, { dzielnik: 'n1' }, { zrodlo: 'generator', n: 5 }, { zrodlo: 'generator', n: 10, metryka: 'ladowanie' }, { zrodlo: 'generator', n: 1000 }, { zrodlo: 'generator', n: 1000, metryka: 'ladowanie' }, { zrodlo: 'generator', n: 20 }];
    for (const seed of SEEDS) {
      for (const over of sb) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        problems.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(over)}`));
      }
      const trapSettings: Params[][] = [[{ ksztalt: 'ogon' }, { ksztalt: 'dzwon' }], [5, 10, 20, 50, 100, 1000].map((n) => ({ n }))];
      lesson.traps.forEach((t, k) => {
        for (const over of trapSettings[k]) {
          const env = makeEnv(seed, { ...defaultParams(t.demo!.params), ...over });
          problems.push(...labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${seed} ${JSON.stringify(over)}`));
        }
      });
    }
    const z4 = lesson.tasks.find((t) => t.id === '1.4-z4') as PredictTask;
    const env = makeEnv(SEEDS[0], {});
    problems.push(...labelProblems(z4.demo!.view(z4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'zadanie 4'));
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.4', () => {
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
    for (const id of ['rozrzut', 'rozstęp', 'wariancja', 'odchylenie standardowe', 'rozstęp międzykwartylowy', 'mad', 'wartość bezwzględna']) expect(findTerm(id)?.lessons, id).toContain('1.4');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 1.4: przebieg domyślny', () => {
  it('ziarno domyślne: krok 8 typowy (odchylenie 1,6–2,6 raza, IQR i MAD zmienione o mniej niż 1%); pułapka 1 blisko prawdy (średnia 4,0–4,25 s, odchylenie 3,8–4,05 s, 87–91%, średnia − 2 odchylenia od −4 do −3,4)', () => {
    const run = runSteps(lesson, lesson.defaultSeed!);
    const big = run.states[stepIndex('przezyl')].big;
    const bad = big.map((v, i) => (i === 0 ? v * 10 : v));
    const ratio = Math.sqrt(varN(bad)) / Math.sqrt(varN(big));
    expect(ratio).toBeGreaterThan(1.6);
    expect(ratio).toBeLessThan(2.6);
    expect(Math.abs(iqrOf(bad) / iqrOf(big) - 1)).toBeLessThan(0.01);
    expect(Math.abs(madOf(bad) / madOf(big) - 1)).toBeLessThan(0.01);
    const t1 = lesson.traps[0].demo!;
    const xs = (t1.init(makeEnv(lesson.defaultSeed!, { ksztalt: 'ogon' })) as { values: number[] }).values;
    const m = avg(xs);
    const sd = Math.sqrt(varN(xs));
    const share = xs.filter((v) => v >= m - sd && v <= m + sd).length / xs.length;
    expect(m).toBeGreaterThan(4);
    expect(m).toBeLessThan(4.25);
    expect(sd).toBeGreaterThan(3.8);
    expect(sd).toBeLessThan(4.05);
    expect(share).toBeGreaterThan(0.87);
    expect(share).toBeLessThan(0.91);
    expect(m - 2 * sd).toBeGreaterThan(-4);
    expect(m - 2 * sd).toBeLessThan(-3.4);
  });
});

describe('lekcja 1.4: symbole ściągi', () => {
  it('wariancja przez n ma symbol s_n², a nie s² (s² od lekcji 1.5 dzieli przez n − 1)', () => {
    const tex = (lesson.sheet.symbols ?? []).map((s) => s.tex);
    expect(tex.some((t) => t.startsWith('s_n^2 = \\frac{1}{n}'))).toBe(true);
    expect(tex.some((t) => /^s\^2\s*=/.test(t))).toBe(false);
    expect((lesson.sheet.symbols ?? []).map((s) => s.words).join(' ')).toContain('od lekcji 1.5');
  });
});
