/**
 * Lekcja 1.3 „Średnia kontra mediana” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (bez model.ts) i funkcjami ze src/stats.
 *   3. Wzory kroków z surowych danych stanu; „pokazane składniki dają pokazany wynik”.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; manipulacja na wszystkich ustawieniach suwaka.
 *   5. Predykcja, zadania, pułapki; animacje, podpisy w kadrze, słownik; przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FormulaTerm, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import { trimmedMean, winsorizedMean } from '../../src/stats/describe';
import lesson, { PARAM_TAIL, PREDICT_BAD, type State } from '../../src/lessons/1.3/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DATA = [3, 2, 5, 3, 28, 4, 2, 6, 3, 4];
const TASK = [5, 3, 16, 4, 2, 6, 4, 12, 3, 5];
const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);
const avg = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
const med = (xs: ArrayLike<number>): number => {
  const s = sorted(xs);
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};
/** Czasy ładowania z liczb z dzwonu, napisane od nowa: 3 × e^(ogon × z), do 0,1 s. */
const loads = (z: ArrayLike<number>, tail: number): number[] => Array.from(z, (v) => Math.max(0.1, Math.round(30 * Math.exp(tail * v)) / 10));
const shown = (t: string): number => parseNumber(t) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const plain = (t: string): string => richToPlain(t);
type Run = ReturnType<typeof runSteps<State>>;
const formulasAt = (run: Run, id: string): LiveFormula[] => lesson.steps[stepIndex(id) - 1].formulas?.(run.states[stepIndex(id)], run.env) ?? [];

/** Wartość wyrażenia z POKAZANYCH liczb (null, gdy są w nim słowa, np. „do potęgi”). */
function evalShown(f: LiveFormula): number | null {
  const toks = f.expr;
  if (toks.some((t) => typeof t === 'string' && !['(', ')', '+', '−', '×', '/'].includes(t) && !/^\d+$/.test(t))) return null;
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
  const pct = f.result.text.trim().endsWith('%');
  const d = decimals(f.result.text) + (pct ? 2 : 0);
  const rounded = Math.round(v * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;
  expect(Math.abs(rounded - shown(f.result.text)), `${where}: „${f.result.label}” z pokazanych liczb = ${v}, pokazano ${f.result.text}`).toBeLessThan(1e-9);
}

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.3: liczby ze specyfikacji', () => {
  it('suma 60, średnia 6, mediana 3,5; ucinana 3,75 i winsoryzowana 3,8 (też ze src/stats); 28 → 280 daje 31,2; p90 8,2', () => {
    const s = sorted(DATA);
    expect(avg(DATA)).toBe(6);
    expect(med(DATA)).toBe(3.5);
    expect(avg(s.slice(1, 9))).toBe(3.75);
    expect(avg([s[1], ...s.slice(1, 9), s[8]])).toBeCloseTo(3.8, 12);
    expect(trimmedMean(DATA, 0.1)).toBeCloseTo(3.75, 12);
    expect(winsorizedMean(DATA, 0.1)).toBeCloseTo(3.8, 12);
    expect(avg(DATA.map((v) => (v === 28 ? 280 : v)))).toBeCloseTo(31.2, 12);
    const run = runSteps(lesson, SEEDS[0]);
    const r = (id: string, k: number): number => formulasAt(run, id)[k].result.value;
    expect(r('dwie', 0)).toBe(6);
    expect(r('dwie', 1)).toBe(3.5);
    expect(r('zepsuty', 0)).toBeCloseTo(31.2, 12);
    expect(r('zepsuty', 1)).toBe(3.5);
    expect(r('odpornosc', 0)).toBeCloseTo(0.1, 12);
    expect(r('odpornosc', 1)).toBeCloseTo(0.5, 12);
    expect(r('ucinana', 0)).toBe(1);
    expect(r('ucinana', 1)).toBeCloseTo(3.75, 12);
    expect(r('winsor', 0)).toBeCloseTo(38, 12);
    expect(r('winsor', 1)).toBeCloseTo(3.8, 12);
    expect(r('pytania', 0)).toBe(60);
    expect(r('pytania', 1)).toBe(35);
    expect(r('pytania', 2)).toBeCloseTo(9.1, 12);
    expect(r('pytania', 3)).toBeCloseTo(8.2, 12);
    expect(lesson.title).toBe('Którą liczbę wpisać do raportu o czasie ładowania?');
    // specyfikacja pisze „9 z 10 krócej niż średnia”, ale 6 s to czas jednego gracza: krócej czeka 8, dłużej 1
    expect(DATA.filter((v) => v < 6).length).toBe(8);
    expect(plain(resolveText(lesson.steps[0].what, run.states[1], run.env))).toContain('czekało 8 z 10 graczy, dłużej — 1');
  });

  it('prawda bez losowania: iloraz 1,02 / 1,38 / 1,65 / 3,08; zestaw kwantylowy 1,93 i 2,05 przy 1,15 i 1,20', () => {
    for (const [t, want] of [[0.2, 1.02], [0.8, 1.38], [1, 1.65], [1.5, 3.08]]) expect(Math.exp((t * t) / 2)).toBeCloseTo(want, 2);
    const z4 = lesson.tasks.find((t) => t.id === '1.3-z4') as ManipulationTask;
    const ratio = (ogon: number): number => z4.demo.formulas!(z4.demo.init(makeEnv(1, { ogon })), makeEnv(1, {}))[0].result.value;
    expect(ratio(1.15)).toBeCloseTo(1.93, 2);
    expect(ratio(1.2)).toBeCloseTo(2.05, 2);
  });

  it('zadania 2 i 3: 5,25 i 5,7; pomyłki 6, 4,5, 5,7 oraz 5,25 i przyciągnięcie do mediany 5,1', () => {
    const s = sorted(TASK);
    expect(avg(s.slice(1, 9))).toBe(5.25);
    expect(trimmedMean(TASK, 0.1)).toBeCloseTo(5.25, 12);
    expect(winsorizedMean(TASK, 0.1)).toBeCloseTo(5.7, 12);
    const z2 = lesson.tasks.find((t) => t.id === '1.3-z2') as NumericTask;
    const z3 = lesson.tasks.find((t) => t.id === '1.3-z3') as NumericTask;
    expect(z2.answer).toBeCloseTo(5.25, 12);
    expect(z2.mistakes!.map((m) => m.value)).toEqual([6, 4.5, expect.closeTo(5.7, 12)]);
    expect(z3.answer).toBeCloseTo(5.7, 12);
    // specyfikacja podaje 5,2 dla „przyciągnięcia do mediany”, ale (42 + 4,5 + 4,5) / 10 = 5,1
    expect(z3.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([5.25, 5.1, 5.6, 6.1, 6]);
    expect(gradeTask(z2, '5,25 s').correct).toBe(true);
    expect(gradeTask(z3, '5,7').correct).toBe(true);
    expect(gradeTask(z3, '5,25').correct).toBe(false);
  });
});

// ───────────────────────────── wzory kroków i losowanie ─────────────────────────────

describe('lekcja 1.3: wzory kroków z surowych danych stanu', () => {
  it('krok 4 na ziarnach lekcji i trzech ogonach: suma, średnia, mediana, iloraz z liczb z dzwonu', () => {
    for (const seed of SEEDS) {
      for (const tail of [0.1, 0.8, 1.5]) {
        const run = runSteps(lesson, seed, { [PARAM_TAIL]: tail });
        const st = run.states[stepIndex('ogon')];
        expect(st.tail).toBe(tail);
        const xs = loads(st.z!, tail);
        const f = formulasAt(run, 'ogon');
        const tenths = xs.reduce((a, v) => a + Math.round(v * 10), 0);
        expect(shown((f[0].expr[0] as FormulaTerm).text)).toBeCloseTo(tenths / 10, 6);
        expect(f[0].result.value).toBeCloseTo(tenths / 10 / 1000, 9);
        expect((f[1].expr[2] as FormulaTerm).value).toBeCloseTo(med(xs), 9);
        expect(f[2].result.value).toBeCloseTo(Math.exp((tail * tail) / 2), 9);
      }
    }
  });

  it('pokazane składniki dają pokazany wynik: kroki na ziarnach 1–20, działania w tekstach', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = runSteps(lesson, seed, { [PARAM_TAIL]: [0.1, 0.8, 1.5][seed % 3] });
      lesson.steps.forEach((step, i) => {
        const st = run.states[i + 1];
        for (const f of step.formulas?.(st, run.env) ?? []) expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
        found += expectArithmetic(plain(resolveText(step.what, st, run.env)), `ziarno ${seed}, krok ${step.id}: Co robimy`);
        found += expectArithmetic(plain(resolveText(step.why, st, run.env)), `ziarno ${seed}, krok ${step.id}: Po co`);
      });
    }
    for (const t of lesson.traps) found += expectArithmetic(plain(t.body), `pułapka ${t.id}`);
    expect(found).toBeGreaterThan(20);
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica, pułapki, zadanie 4: wzory zgodne na siatce ustawień, odczyty bez NaN; odporne średnie zgodne ze src/stats', () => {
    const sb: Params[] = [0.1, 0.8, 1.5].flatMap((ogon) => [10, 20, 1000].flatMap((n) => [0, 7, 10, 25].flatMap((odciecie) => ['ucinana', 'winsor'].map((rodzaj) => ({ ogon, n, odciecie, rodzaj })))));
    const z4 = lesson.tasks.find((t) => t.id === '1.3-z4') as ManipulationTask;
    const demos: Array<{ name: string; demo: Demo<unknown>; settings: Params[] }> = [
      { name: 'piaskownica', demo: lesson.sandbox, settings: sb },
      { name: 'pułapka 1', demo: lesson.traps[0].demo!, settings: [{ zestaw: 'gracze' }, { zestaw: 'sesje' }] },
      { name: 'pułapka 2', demo: lesson.traps[1].demo!, settings: [{ utnij: false }, { utnij: true }] },
      { name: 'zadanie 4', demo: z4.demo, settings: [{ ogon: 0.5 }, { ogon: 1.5 }] },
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
    for (const over of sb) {
      const env = makeEnv(3, { ...defaultParams(lesson.sandbox.params), ...over });
      const s = lesson.sandbox.init(env) as { loads: Float64Array };
      const r = lesson.sandbox.readouts!(s, env);
      const p = (over.odciecie as number) / 100 + 1e-9; // + 1e-9: część całkowita z liczba × procent bez błędu zaokrąglenia
      expect(r[2].value!, JSON.stringify(over)).toBeCloseTo(trimmedMean(s.loads, p), 9);
      expect(r[3].value!, JSON.stringify(over)).toBeCloseTo(winsorizedMean(s.loads, p), 9);
      expect(r[1].value!).toBeCloseTo(med(s.loads), 9);
    }
  }, LESSON_TEST_TIMEOUT);

  it('twierdzenia zależne od losowania, 12 ziaren: iloraz przy 0,8 blisko 1,38; pułapka 2 — słaby sprzęt zwykle ok. 70% od góry i kilka % od dołu; pułapka 1 — mediana zaniża sumę o ok. 27%', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = runSteps(lesson, seed);
      const xs = loads(run.states[stepIndex('ogon')].z!, 0.8);
      const ratio = avg(xs) / med(xs);
      expect(ratio, `ziarno ${seed}`).toBeGreaterThan(1.25);
      expect(ratio, `ziarno ${seed}`).toBeLessThan(1.5);
      const t2 = lesson.traps[1].demo!;
      const st = t2.init(makeEnv(seed, { utnij: true })) as { h: { weak: Uint8Array; loads: Float64Array } };
      const order = Array.from(st.h.loads.keys()).sort((a, b) => st.h.loads[a] - st.h.loads[b] || a - b);
      const hi = order.slice(900).reduce((a, i) => a + st.h.weak[i], 0);
      const lo = order.slice(0, 100).reduce((a, i) => a + st.h.weak[i], 0);
      expect(hi, `ziarno ${seed}`).toBeGreaterThan(55);
      expect(hi, `ziarno ${seed}`).toBeLessThan(85);
      expect(lo, `ziarno ${seed}`).toBeLessThan(9);
      expect(st.h.weak.reduce((a, v) => a + v, 0)).toBe(250);
      const t1 = lesson.traps[0].demo!;
      const loss = t1.readouts!(t1.init(makeEnv(seed, { zestaw: 'sesje' })), makeEnv(seed, {}))[4].value!;
      expect(loss, `ziarno ${seed}`).toBeGreaterThan(0.2);
      expect(loss, `ziarno ${seed}`).toBeLessThan(0.34);
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── predykcja i zadania ─────────────────────────────

describe('lekcja 1.3: predykcja i zadania', () => {
  const run = runSteps(lesson, SEEDS[0]);

  it('krok 2: „tylko średnia” trafione, „obie” blisko z diagnozą, „tylko mediana” daleko', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_BAD)!.predict!;
    expect(p.reveal('srednia', run.states[2], run.env).verdict).toBe('trafione');
    expect(p.reveal('obie', run.states[2], run.env).verdict).toBe('blisko');
    expect(p.reveal('mediana', run.states[2], run.env).verdict).toBe('daleko');
    expect(plain(p.reveal('obie', null, run.env).truthText)).toBe('średnia: 6 s → 31,2 s; mediana: 3,5 s → 3,5 s');
  });

  it('krok 3: punkt załamania średniej zależy od liczby wartości; krok 7: miejsce p90 jak w 1.2; teksty zadań 2 i 4', () => {
    const at = (id: string) => [run.states[stepIndex(id)], run.env] as const;
    const why3 = plain(resolveText(lesson.steps[stepIndex('odpornosc') - 1].why, ...at('odpornosc')));
    expect(why3).toContain('Przy 10 graczach: średnia — 10% (jedna wartość), mediana — 50%');
    expect(why3).toMatch(/Przy 1\s000 sesjach średnią psuje już jedna sesja, czyli 0,1%/);
    const f7 = lesson.steps[stepIndex('pytania') - 1].formulas!(...at('pytania')).find((f) => f.result.label === 'miejsce p90')!;
    expect(f7.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')).toBe('1 + ( 10 − 1 ) × 0,9');
    expect(f7.result.value).toBeCloseTo(9.1, 9);
    const why7 = plain(resolveText(lesson.steps[stepIndex('pytania') - 1].why, ...at('pytania')));
    expect(why7).not.toContain('a nie o sekundach');
    const z2 = lesson.tasks.find((t) => t.id === '1.3-z2')!;
    expect(z2.explanation).toMatch(/z góry ucięcie usuwa tylko \d+ \(z dołu \d+\)/);
    const z4 = lesson.tasks.find((t) => t.id === '1.3-z4')!;
    expect(z4.explanation).toContain('krótkie nawet się skróciły');
  });

  it('zadanie 4: warunek prawdziwy dokładnie przy 1,15 i 1,20, status zgodny z pokazanym ilorazem przy każdym ustawieniu', () => {
    const z4 = lesson.tasks.find((t) => t.id === '1.3-z4') as ManipulationTask;
    const good: number[] = [];
    for (let k = 50; k <= 150; k += 5) {
      const env = makeEnv(1, { ogon: k / 100 });
      const st = z4.demo.init(env);
      const r = z4.demo.formulas!(st, env)[0].result.value;
      const c = z4.check(st, env);
      expect(c.ok).toBe(Math.abs(r - 2) <= 0.1 + 1e-9);
      expect(plain(c.status)).toContain(`Iloraz teraz ${r.toFixed(2).replace('.', ',')}`);
      if (c.ok) good.push(k / 100);
    }
    expect(good).toEqual([1.15, 1.2]);
  });

  it('zadania 1 i 5: poprawna opcja, błędne „Kusi, bo…”; dopasowania scenariuszy', () => {
    const z1 = lesson.tasks.find((t) => t.id === '1.3-z1') as ChoiceTask;
    expect(z1.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['mediana-p90']);
    for (const o of z1.options.filter((x) => !x.correct)) expect(o.why.startsWith('Kusi, bo'), o.id).toBe(true);
    const z5 = lesson.tasks.find((t) => t.id === '1.3-z5') as MethodTask;
    expect(Object.fromEntries(z5.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'srednia', b: 'mediana', c: 'p95', d: 'ucinana' });
  });

  it('zadania: trzy podpowiedzi, trzecia z rachunkiem (poza dobierz-metodę), pierwsza bez wyniku', () => {
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      if (t.kind !== 'dobierz-metode') expect(expectArithmetic(plain(t.hints[2]), `${t.id}: podpowiedź 3`), t.id).toBeGreaterThan(0);
      expect(plain(t.hints[0]), t.id).not.toMatch(/= \d/);
    }
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('lekcja 1.3: animacje, podpisy, słownik', () => {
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

  it('podpisy w kadrze i bez nachodzenia: kroki (trzy ogony), klatki animacji, piaskownica, pułapki, zadanie 4', () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      for (const tail of [0.1, 0.8, 1.5]) {
        const { views, states, env } = runSteps(lesson, seed, { [PARAM_TAIL]: tail });
        views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ogon ${tail}, pozycja ${i}`)));
        lesson.steps.forEach((s, k) => {
          if (s.animate) problems.push(...labelProblems(s.animate.frame(states[k], states[k + 1], 0.7, env), AREA.kroki.W, AREA.kroki.H, `klatka ${s.id}`));
        });
      }
      for (const over of <Params[]>[{}, { ogon: 0.1, n: 5000 }, { ogon: 1.5, n: 10, odciecie: 25 }, { ogon: 1.5, rodzaj: 'winsor' }, { odciecie: 0 }]) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        problems.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(over)}`));
      }
      const trapSettings: Params[][] = [[{ zestaw: 'gracze' }, { zestaw: 'sesje' }], [{ utnij: false }, { utnij: true }]];
      lesson.traps.forEach((t, k) => {
        for (const over of trapSettings[k]) {
          const env = makeEnv(seed, { ...defaultParams(t.demo!.params), ...over });
          problems.push(...labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${seed} ${JSON.stringify(over)}`));
        }
      });
    }
    const z4 = lesson.tasks.find((t) => t.id === '1.3-z4') as ManipulationTask;
    for (const ogon of [0.5, 1, 1.15, 1.5]) {
      const env = makeEnv(1, { ogon });
      problems.push(...labelProblems(z4.demo.view(z4.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `zadanie 4, ogon ${ogon}`));
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.3', () => {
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
    for (const id of ['miara odporna', 'średnia ucinana', 'średnia winsoryzowana']) expect(findTerm(id)?.lessons, id).toContain('1.3');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 1.3: przebieg domyślny', () => {
  it('ziarno domyślne: iloraz kroku 4 1,36–1,40; pułapka 1 zaniża o 25–30%; pułapka 2: od góry 65–74, od dołu najwyżej 4 sesje słabego sprzętu', () => {
    const run = runSteps(lesson, lesson.defaultSeed!);
    const xs = loads(run.states[stepIndex('ogon')].z!, 0.8);
    expect(avg(xs) / med(xs)).toBeGreaterThan(1.36);
    expect(avg(xs) / med(xs)).toBeLessThan(1.4);
    const env = makeEnv(lesson.defaultSeed!, {});
    const t1 = lesson.traps[0].demo!;
    const loss = t1.readouts!(t1.init(makeEnv(lesson.defaultSeed!, { zestaw: 'sesje' })), env)[4].value!;
    expect(loss).toBeGreaterThan(0.25);
    expect(loss).toBeLessThan(0.3);
    const t2 = lesson.traps[1].demo!;
    const st = t2.init(makeEnv(lesson.defaultSeed!, { utnij: true })) as { rep: { weakHigh: number; weakLow: number } };
    expect(st.rep.weakHigh).toBeGreaterThanOrEqual(65);
    expect(st.rep.weakHigh).toBeLessThanOrEqual(74);
    expect(st.rep.weakLow).toBeLessThanOrEqual(4);
  });
});
