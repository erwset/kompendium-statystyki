/**
 * Lekcja 1.9 „Standaryzacja” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (własne funkcje, bez model.ts).
 *   3. Wzory przeliczone z surowych danych stanu; „pokazane składniki dają pokazany wynik”.
 *   4. Twierdzenia zależne od losowania na wielu ziarnach; manipulacja na każdym ustawieniu progu.
 *   5. Animacje, podpisy w kadrze, słownik; przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, FormulaTerm, LiveFormula, ManipulationTask, NumericTask, Params } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import { mixtureTruth } from '../../src/world';
import lesson, { PREDICT_ID, type State } from '../../src/lessons/1.9/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const avg = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, v) => a + v, 0) / xs.length;
const sdN = (xs: ArrayLike<number>): number => {
  const m = avg(xs);
  return Math.sqrt(avg(Array.from(xs, (v) => (v - m) ** 2)));
};
const zOf = (xs: ArrayLike<number>): number[] => {
  const m = avg(xs);
  const s = sdN(xs);
  return Array.from(xs, (v) => (v - m) / s);
};
const skew = (xs: ArrayLike<number>): number => avg(zOf(xs).map((z) => z ** 3));
const r2 = (x: number): number => Math.round(x * 100) / 100;
/** Dystrybuanta rozkładu normalnego przez całkowanie (trapezy). */
function Phi(z: number): number {
  const lo = -12;
  const n = 6000;
  const h = (z - lo) / n;
  let s = 0;
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 0.5 : 1) * Math.exp(-0.5 * (lo + i * h) ** 2);
  return (s * h) / Math.sqrt(2 * Math.PI);
}
const shown = (t: string): number => parseNumber(t) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
const plain = (t: string): string => richToPlain(t);
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;

/** Wartość wzoru z POKAZANYCH liczb: + − × /, nawiasy i „pierwiastek z (”. */
function evalShown(f: LiveFormula): number | null {
  const toks = f.expr;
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
  const pct = f.result.text.endsWith('%');
  const d = decimals(f.result.text) + (pct ? 2 : 0);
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
const task = <T>(id: string): T => flattenTasks(lesson.tasks).find((t) => t.id === id) as T;
const above = (xs: ArrayLike<number>, t: number): number => Array.from(xs).filter((v) => v > t).length;

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.9: liczby ze specyfikacji', () => {
  it('zestawy odniesienia: 20 ± 2 ms (skośność 0), 5 ± 3 s (skośność 1,09); sesja zgłoszona 2,00 i 1,33', () => {
    const f = [17, 17, 19, 19, 20, 20, 21, 21, 23, 23];
    const l = [2, 2, 3, 3, 3, 5, 6, 6, 8, 12];
    expect([avg(f), sdN(f), avg(l), sdN(l)]).toEqual([20, 2, 5, 3]);
    expect(skew(f)).toBeCloseTo(0, 12);
    expect(r2(skew(l))).toBe(1.09);
    expect(zOf(l).map(r2)).toEqual([-1, -1, -0.67, -0.67, -0.67, 0, 0.33, 0.33, 1, 2.33]);
    expect(r2(skew(zOf(l)))).toBe(1.09);
    const run = runSteps(lesson, SEEDS[0]);
    expect(formulasAt(run, 'kolumny').map((x) => x.result.text)).toEqual(['20', '5']);
    expect(formulasAt(run, 'predykcja').map((x) => x.result.text)).toEqual(['2', '3']);
    expect(formulasAt(run, 'rozciagniecie').map((x) => x.result.text)).toEqual(['2,00', '1,33']);
    expect(formulasAt(run, 'odpowiedz').map((x) => x.result.text)).toEqual(['100%', '90%']);
    expect(textAt(run, 'kolumny')).toContain('24 / 20 = 1,2 i 9 / 5 = 1,8');
    expect(textAt(run, 'przesuniecie')).toContain('24 − 20 = 4 ms oraz 9 − 5 = 4 s');
    expect(textAt(run, 'rozciagniecie')).toContain('Klatka: 4 / 2 = 2,00. Ładowanie: 4 / 3 = 1,33.');
    expect(textAt(run, 'nowa-os')).toContain('−1,00; −1,00; −0,67; −0,67; −0,67; 0,00; 0,33; 0,33; 1,00; 2,33');
    expect(textAt(run, 'odpowiedz')).toContain('przewyższa 10 z 10 sesji odniesienia, 9 s — 9 z 10');
    expect(textAt(run, 'jednostki')).toContain('20 + 2 × 2 = 24 ms. Ładowanie: 5 + 2 × 3 = 11 s');
    expect(lesson.title).toBe('Co było bardziej nietypowe: klatka czy ładowanie?');
  });

  it('prawda: ładowania 4,13 ± 3,91 s; powyżej z = 2: 2,3% i 4,2%; z = 3: 0,13% i 1,9%; poniżej −1: 15,9% i 0,05%', () => {
    const e = Math.exp(0.64);
    const m = 3 * Math.sqrt(e);
    const s = m * Math.sqrt(e - 1);
    expect([r2(m), r2(s)]).toEqual([4.13, 3.91]);
    const loadAbove = (z: number): number => 1 - Phi(Math.log((m + z * s) / 3) / 0.8);
    expect(1 - Phi(2)).toBeCloseTo(0.0228, 4);
    expect(loadAbove(2)).toBeCloseTo(0.042, 3);
    expect(1 - Phi(3)).toBeCloseTo(0.00135, 5);
    expect(loadAbove(3)).toBeCloseTo(0.0187, 4);
    expect(Phi(-1)).toBeCloseTo(0.1587, 4);
    expect(1 - loadAbove(-1)).toBeCloseTo(0.00054, 5);
    expect(r2(-m / s)).toBe(-1.06);
    expect(loadAbove(2.5)).toBeCloseTo(0.0276, 4);
    const top = (3 * Math.exp(0.8 * 2.326348) - m) / s;
    expect(top).toBeCloseTo(3.88, 2);
    const t1 = plain(lesson.traps[0].body);
    for (const frag of ['powyżej z = 2 leży ok. 2,3% sesji', 'powyżej z = 3 — 0,1%', 'ok. 4,2% ładowań', 'ok. 1,9%', 'leży 15,9% klatek', '(0,05%)', 'wynik z −1,06']) expect(t1).toContain(frag);
    expect(plain(lesson.traps[1].body)).toContain('(20 − 19,6) / 4,84 = 0,08');
    expect(plain(lesson.traps[1].body)).toContain('(20 − 16) / 2 = 2,00');
  });

  it('klucze zadań: 2,25 / 2,00 / klatka; 17,5 ms; zdania 1 i 2; porównanie z mocnym sprzętem', () => {
    const a = task<NumericTask>('1.9-z1-a');
    expect(a.answer).toBeCloseTo(2.25, 9);
    expect(a.mistakes!.map((x) => r2(x.value))).toEqual([3.6, 1.23]);
    const b = task<NumericTask>('1.9-z1-b');
    expect(b.answer).toBeCloseTo(2, 9);
    expect(b.mistakes!.map((x) => r2(x.value))).toEqual([8, 2.33]);
    expect(task<ChoiceTask>('1.9-z1-c').options.filter((o) => o.correct).map((o) => o.id)).toEqual(['klatka']);
    const c = task<NumericTask>('1.9-z3');
    expect(c.answer).toBeCloseTo(17.5, 9);
    expect(c.mistakes!.map((x) => x.value)).toEqual([3.75, 16.25]);
    expect(gradeTask(c, '17,5 ms').correct).toBe(true);
    expect(gradeTask(c, '16,25').correct).toBe(false);
    expect(plain(c.hints[2])).toContain('13,75 + 2,5 × 1,5 = 17,5 ms: najpierw 2,5 × 1,5 = 3,75, potem 13,75 + 3,75 = 17,5');
    const d = task<FindErrorTask>('1.9-z4');
    expect(d.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(d.segments[1].text).toContain('ok. 0,6%');
    expect(plain(d.segments[1].why)).toContain('ok. 2,8%');
    expect(d.segments[3].text).toContain('26 ms');
    const e = task<ChoiceTask>('1.9-z5');
    expect(e.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['mocny']);
    expect(e.prompt).toContain('19,6 ± 4,84 ms');
  });
});

// ───────────────────────────── wzory z surowych danych ─────────────────────────────

describe('lekcja 1.9: wzory i twierdzenia losowe', () => {
  it('krok 8 przeliczony z surowych ładowań (3 ziarna)', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const loads = run.states[0].loads;
      expect(loads.length).toBe(1000);
      const z = zOf(loads);
      const c = above(z, 2);
      const f = formulasAt(run, 'ksztalt')[0];
      expect(f.result.value).toBeCloseTo(c / 10, 9);
      const t = textAt(run, 'ksztalt');
      expect(t).toContain(`${r2(skew(loads)).toFixed(2).replace('.', ',')} przed i ${r2(skew(z)).toFixed(2).replace('.', ',')} po`);
      expect(t).toContain(`${(avg(loads) + 2 * sdN(loads)).toFixed(1).replace('.', ',')} s`);
    }
  });

  it('pokazane składniki dają pokazany wynik: kroki na ziarnach 1–20, działania w tekstach', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const prog of [0, 2, 3.7]) {
        const run = runSteps(lesson, seed, { prog });
        lesson.steps.forEach((step, i) => {
          const st = run.states[i + 1];
          for (const f of step.formulas?.(st, run.env) ?? []) expectShownConsistent(f, `ziarno ${seed}, próg ${prog}, krok ${step.id}`);
          if (prog !== 2) return;
          found += expectArithmetic(plain(resolveText(step.what, st, run.env)), `ziarno ${seed}, krok ${step.id}: Co robimy`);
          found += expectArithmetic(plain(resolveText(step.why, st, run.env)), `ziarno ${seed}, krok ${step.id}: Po co`);
        });
      }
    }
    for (const t of flattenTasks(lesson.tasks)) for (const h of [...t.hints, t.explanation]) found += expectArithmetic(plain(h), `${t.id}`);
    for (const t of lesson.traps) found += expectArithmetic(plain(t.body), t.id);
    for (const w of lesson.sheet.words) found += expectArithmetic(plain(w.note ?? ''), `ściąga: ${w.name}`);
    expect(found).toBeGreaterThan(100);
  }, LESSON_TEST_TIMEOUT);

  it('twierdzenia zależne od losowania, ziarna 1–40: kształt zostaje, ok. 4% ponad z = 2, manipulacja wykonalna', () => {
    const z2 = lesson.tasks[1] as ManipulationTask;
    const shares: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const loads = lesson.setup(makeEnv(seed, {})).loads;
      const z = zOf(loads);
      expect(skew(z)).toBeCloseTo(skew(loads), 9);
      expect(Math.abs(avg(z))).toBeLessThan(1e-9);
      expect(sdN(z)).toBeCloseTo(1, 9);
      shares.push(above(z, 2) / 1000);
      // zadanie 2: istnieje dobre ustawienie; próg z tablicy dzwonu (2,3) zawsze za nisko
      const st = z2.demo.init(makeEnv(seed, { prog: 2 })) as { z: number[] };
      const goods = Array.from({ length: 41 }, (_, i) => Math.round(10 + i) / 10).filter((t) => {
        const c = above(st.z, t);
        return c >= 5 && c <= 15;
      });
      expect(goods.length, `ziarno ${seed}`).toBeGreaterThan(0);
      expect(goods[0], `ziarno ${seed}`).toBeGreaterThanOrEqual(2.5);
      expect(above(st.z, 2.3), `ziarno ${seed}`).toBeGreaterThan(15);
    }
    expect(Math.abs(avg(shares) - 0.042)).toBeLessThan(0.005);
    expect(Math.min(...shares)).toBeGreaterThan(0.02);
    // pułapka 1: w danych blisko prawdy; pułapka 2: grupa odniesienia zmienia wynik z
    const t1 = lesson.traps[0].demo!;
    const t2 = lesson.traps[1].demo!;
    for (const seed of SEEDS) {
      const s1 = t1.init(makeEnv(seed, { odczyt: 'z3' })) as { bell: { z: number[] }; load: { z: number[] } };
      expect(above(s1.load.z, 3)).toBeGreaterThan(2 * above(s1.bell.z, 3));
      expect(above(s1.load.z, 3)).toBeGreaterThanOrEqual(8);
      const rd = (g: string): number => t2.readouts!(t2.init(makeEnv(seed, { grupa: g })), makeEnv(seed, {}))[1].value as number;
      expect(Math.abs(rd('cala') - 0.08)).toBeLessThan(0.15);
      expect(Math.abs(rd('mocny') - 2)).toBeLessThan(0.25);
    }
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 2: status prawdziwy przy każdym ustawieniu progu (3 ziarna)', () => {
    const z2 = lesson.tasks[1] as ManipulationTask;
    for (const seed of SEEDS) {
      for (let i = 0; i <= 40; i++) {
        const prog = Math.round(10 + i) / 10;
        const env = makeEnv(seed, { prog });
        const st = z2.demo.init(env) as { loads: number[] };
        const c = above(zOf(st.loads), prog);
        const res = z2.check(st, env);
        expect(res.ok, `ziarno ${seed}, próg ${prog}`).toBe(c >= 5 && c <= 15);
        expect(plain(res.status)).toMatch(new RegExp(`^Ponad progiem: ${c} `));
      }
    }
    expect(z2.check(z2.demo.init(makeEnv(lesson.defaultSeed!, z2.samples.correct)), makeEnv(lesson.defaultSeed!, z2.samples.correct)).ok).toBe(true);
  });

  it('piaskownica i pokazy: wzory zgodne, odczyty bez NaN, wynik z z surowych wartości', () => {
    const sb: Params[] = ['klatka', 'ladowanie', 'obie'].flatMap((kolumna) =>
      ['cala', 'slaby', 'mocny'].flatMap((grupa) => [0, 2.7, 5].flatMap((prog) => [10, 40].map((klatka) => ({ kolumna, grupa, prog, klatka, ladowanie: klatka - 10 })))),
    );
    const demos: Array<{ name: string; demo: Demo<unknown>; settings: Params[] }> = [
      { name: 'piaskownica', demo: lesson.sandbox, settings: sb },
      { name: 'pułapka 1', demo: lesson.traps[0].demo!, settings: ['z2', 'z3', 'zm1'].map((odczyt) => ({ odczyt })) },
      { name: 'pułapka 2', demo: lesson.traps[1].demo!, settings: ['cala', 'slaby', 'mocny'].map((grupa) => ({ grupa })) },
    ];
    for (const { name, demo, settings } of demos) {
      for (const over of settings) {
        const env = makeEnv(SEEDS[0], { ...defaultParams(demo.params), ...over });
        const s = demo.init(env);
        for (const f of demo.formulas?.(s, env) ?? []) expectShownConsistent(f, `${name} ${JSON.stringify(over)}`);
        for (const r of demo.readouts?.(s, env) ?? []) expect(r.text, `${name} ${JSON.stringify(over)}`).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
    const env = makeEnv(3, { ...defaultParams(lesson.sandbox.params), kolumna: 'ladowanie', ladowanie: 12 });
    const s = lesson.sandbox.init(env) as { cols: Array<{ values: number[] }> };
    const loads = s.cols[0].values;
    expect(loads).toEqual(lesson.setup(makeEnv(3, {})).loads);
    const zShown = (12 - r2(avg(loads))) / r2(sdN(loads));
    expect(lesson.sandbox.readouts!(s, env)[1].value).toBeCloseTo(zShown, 9);
  });

  it('predykcja: klatka trafiona, ładowanie — typowy błąd', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_ID)!.predict!;
    const run = runSteps(lesson, SEEDS[0]);
    const st = run.states[stepIndex('odpowiedz')];
    expect(p.reveal('klatka', st, run.env).verdict).toBe('trafione');
    expect(p.reveal('ladowanie', st, run.env).verdict).toBe('daleko');
    expect(plain(p.reveal('ladowanie', st, run.env).comment)).toContain('1,8 raza dłuższe od średniej, a klatka tylko 1,2 raza');
  });

  it('zadania: trzy podpowiedzi, pierwsza bez wyniku; pomyłki bez odpowiedzi', () => {
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      expect(plain(t.hints[0]), t.id).not.toMatch(/= \d/);
      if (t.kind === 'liczbowe') for (const m of t.mistakes ?? []) expect(plain(m.message)).not.toContain(t.answerText);
    }
  });
});

// ───────────────────────────── animacja, podpisy, słownik ─────────────────────────────

describe('lekcja 1.9: animacja, podpisy, słownik', () => {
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

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki, piaskownica, pułapki, zadanie 2', () => {
    const problems: string[] = [];
    const sb: Params[] = [{}, { kolumna: 'klatka' }, { kolumna: 'ladowanie', ladowanie: 0, prog: 0 }, { klatka: 40, grupa: 'mocny', prog: 5 }, { klatka: 10, grupa: 'slaby' }, { ladowanie: 30, prog: 0.5 }];
    for (const seed of SEEDS) {
      for (const prog of [0, 1.5, 1.6, 2, 4]) {
        const { views, states, env } = runSteps(lesson, seed, { prog });
        views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, próg ${prog}, pozycja ${i}`)));
        if (prog !== 2) continue;
        lesson.steps.forEach((step, k) => {
          if (!step.animate) return;
          for (const t of [0.15, 0.5, 0.8]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`));
        });
      }
      for (const over of sb) {
        const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        problems.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(over)}`));
      }
      const trapSettings: Params[][] = [['z2', 'z3', 'zm1'].map((odczyt) => ({ odczyt })), ['cala', 'slaby', 'mocny'].map((grupa) => ({ grupa }))];
      lesson.traps.forEach((t, k) => {
        for (const over of trapSettings[k]) {
          const e = makeEnv(seed, { ...defaultParams(t.demo!.params), ...over });
          problems.push(...labelProblems(t.demo!.view(t.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${seed} ${JSON.stringify(over)}`));
        }
      });
      const z2 = lesson.tasks[1] as ManipulationTask;
      for (const prog of [1, 2.5, 3.9, 5]) {
        const e = makeEnv(seed, { prog });
        problems.push(...labelProblems(z2.demo.view(z2.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `zadanie 2, ${seed}, ${prog}`));
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.9', () => {
    const texts: string[] = [];
    const { states, env } = runSteps(lesson, SEEDS[0]);
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThanOrEqual(6);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['standaryzacja', 'grupa odniesienia']) expect(findTerm(id)?.lessons, id).toContain('1.9');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 1.9: przebieg domyślny', () => {
  it('ziarno domyślne typowe: 3,8–4,6% ponad z = 2, skośność 3,0–4,2, dobre progi w zadaniu 2 od 3,3–3,6 do co najmniej 4,4', () => {
    const loads = lesson.setup(makeEnv(lesson.defaultSeed!, {})).loads;
    const z = zOf(loads);
    const share = above(z, 2) / 1000;
    expect(share).toBeGreaterThanOrEqual(0.038);
    expect(share).toBeLessThanOrEqual(0.046);
    expect(skew(loads)).toBeGreaterThan(3);
    expect(skew(loads)).toBeLessThan(4.2);
    const goods = Array.from({ length: 41 }, (_, i) => Math.round(10 + i) / 10).filter((t) => above(z, t) >= 5 && above(z, t) <= 15);
    expect(goods[0]).toBeGreaterThanOrEqual(3.3);
    expect(goods[0]).toBeLessThanOrEqual(3.6);
    expect(goods[goods.length - 1]).toBeGreaterThanOrEqual(4.4);
  });
});

describe('lekcja 1.9: poprawki po recenzji', () => {
  const tasks = flattenTasks(lesson.tasks);
  it('zadanie 5, opcja „z = 0”: odsetek Areny powyżej średniej to nie połowa (mieszanka), ok. 42%', () => {
    const t = mixtureTruth();
    const above = t.shares.reduce((a, w, i) => a + w * (1 - Phi((t.mean - t.means[i]) / t.sd)), 0);
    expect(above).toBeGreaterThan(0.38);
    expect(above).toBeLessThan(0.46);
    const opt = (tasks.find((x) => x.id === '1.9-z5') as ChoiceTask).options.find((o) => o.id === 'prog-0')!;
    const why = plain(opt.why);
    expect(why).toContain(`ok. ${Math.round(above * 100)}% sesji`);
    expect(why).not.toMatch(/połow/);
  });
  it('zadanie 2, podpowiedź 3: pas zaczyna się przy z ≈ 3,3, dokładnie 1% przy z ≈ 3,9', () => {
    const h = plain((tasks.find((x) => x.id === '1.9-z2') as ManipulationTask).hints[2]);
    expect(h).toContain('przy z ≈ 3,3');
    expect(h).toContain('w okolicy z ≈ 3,9');
  });
  it('piaskownica: wstęp wyjaśnia, czemu sesja 24 ms ma inny wynik z niż 2,00 z kroków', () => {
    const intro = plain(lesson.sandbox.intro ?? '');
    const ref = [17, 17, 19, 19, 20, 20, 21, 21, 23, 23];
    expect(intro).toContain(`niż ${((24 - avg(ref)) / sdN(ref)).toFixed(2).replace('.', ',')} w krokach`);
  });
});
