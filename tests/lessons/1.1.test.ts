/**
 * Lekcja 1.1 „Średnia” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone na zwykłych tablicach (bez model.ts lekcji).
 *   3. Wzory kroków, piaskownicy i pułapek przeliczone niezależnie z surowych danych stanu.
 *   4. „Pokazane składniki dają pokazany wynik” (ziarna 1–20) i działania zapisane w tekstach.
 *   5. Predykcje, zadania (klucze, pomyłki, manipulacja na każdym ustawieniu suwaka).
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { Demo, FormulaTerm, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_BELKA, PREDICT_TESTER, type State } from '../../src/lessons/1.1/lesson';
import { Rng } from '../../src/stats/rng';
import { drawSessionDurations } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DATA = [10, 7, 15, 5, 12, 23, 8, 13, 9, 18];
const TESTER = 120;
const avg = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
const below = (xs: number[]): number => xs.filter((v) => v < avg(xs)).length;
const shown = (t: string): number => parseNumber(t) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
/** Długości z generatora Stacji wprost (zaokrąglone do 0,1 min, jak w lekcji). */
const durations = (seed: number, stream: number, n: number): number[] => Array.from(drawSessionDurations(n, new Rng(seed, stream)), (v) => Math.max(1, Math.round(v * 10)) / 10);
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;

/** Wartość wzoru z liczb na ekranie: + − × / i nawiasy. */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  const factor = (): number => {
    const t = toks[k++];
    if (t === '(') {
      const v = sum();
      expect(toks[k++]).toBe(')');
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
  const v = sum();
  expect(k).toBe(toks.length);
  return v;
}

function expectShownConsistent(f: LiveFormula, where: string): void {
  const r = f.result.text;
  const pct = r.trim().endsWith('%');
  const v = evalShown(f) * (pct ? 100 : 1);
  const d = decimals(r);
  const rounded = Math.round(v * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;
  expect(Math.abs(rounded - shown(r) * (pct ? 100 : 1)), `${where}: „${f.result.label}” z pokazanych liczb = ${v}, pokazano ${r}`).toBeLessThan(1e-9);
}

const formulasAt = (run: ReturnType<typeof runSteps<State>>, id: string): LiveFormula[] => lesson.steps[stepIndex(id) - 1].formulas?.(run.states[stepIndex(id)], run.env) ?? [];
const labelsOf = (spec: SceneSpec): string[] => spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((l) => l.text) : []));

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.1: liczby ze specyfikacji', () => {
  it('suma 120, średnia 12, odchylenia −21 / +21, średnia bieżąca, 240 / 11, 9 z 11', () => {
    expect(DATA.reduce((a, v) => a + v, 0)).toBe(120);
    expect(avg(DATA)).toBe(12);
    const dev = DATA.map((v) => v - 12);
    expect(dev.filter((d) => d < 0).reduce((a, d) => a + d, 0)).toBe(-21);
    expect(dev.filter((d) => d > 0).reduce((a, d) => a + d, 0)).toBe(21);
    const rm = DATA.map((_, k) => avg(DATA.slice(0, k + 1)));
    expect(rm.map((v) => Math.round(v * 100) / 100)).toEqual([10, 8.5, 10.67, 9.25, 9.8, 12, 11.43, 11.63, 11.33, 12]);
    const all = [...DATA, TESTER];
    expect(avg(all)).toBeCloseTo(21.818, 3);
    expect(below(all)).toBe(9);
    expect(all.filter((v) => v > avg(all)).sort((a, b) => a - b)).toEqual([23, 120]);
  });

  it('pytanie i tytuł: liczby z danych, tytuł-pytanie ze specyfikacji', () => {
    const { states, env } = runSteps(lesson, SEEDS[0]);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('= 12 min” (10 sesji)');
    expect(q).toContain('120 min — 10 razy dłużej');
    expect(lesson.title).toBe('Co jedna dwugodzinna sesja robi ze średnią?');
  });
});

// ───────────────────────────── wzory kroków ─────────────────────────────

describe('lekcja 1.1: wzory kroków przeliczone z surowych danych', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const run = runSteps(lesson, seed);
      const v = (id: string, k: number): number => formulasAt(run, id)[k].result.value;
      expect(v('rachunek', 0)).toBe(120);
      expect(v('rachunek', 1)).toBe(12);
      expect(v('odchylenia', 0)).toBe(11);
      expect(v('odchylenia', 1)).toBe(0);
      expect(v('klocek', 0)).toBe(3);
      expect(v('klocek', 1)).toBe(15);
      expect(v('biezaca', 0)).toBeCloseTo(9.8 + (23 - 9.8) / 6, 9);
      expect(formulasAt(run, 'biezaca')[0].result.text).toBe('12');
      expect(v('tester', 0)).toBeCloseTo(240 / 11, 9);
      expect(v('tester', 1)).toBeCloseTo(240 / 11, 9);
      expect(v('odpowiedz', 0)).toBe(240);
      expect(v('odpowiedz', 1)).toBeCloseTo(9 / 11, 9);
      // zdanie kontrolne z „innego dnia”: z surowych danych stanu i wprost z generatora
      const day = (run.states[0] as State).day;
      expect(day).toEqual(durations(seed, 1, 100));
      const note = richToPlain(formulasAt(run, 'odpowiedz')[1].note ?? '');
      expect(note).toContain(`krótszych od niej ${below(day)} z 100`);
      const why = richToPlain(resolveText(lesson.steps[stepIndex('odpowiedz') - 1].why, run.states[stepIndex('odpowiedz')], run.env));
      expect(why).toContain(`${below(day)} z 100`);
      expect(why).toContain(below(day) > 50 ? 'też większość' : 'tym razem nie większość');
    });
  }

  it('krok 5: każde ustawienie suwaka — zmiana średniej = przesunięcie / 10, belka w nowej średniej', () => {
    for (let sh = -20; sh <= 60; sh++) {
      const run = runSteps(lesson, SEEDS[0], { przesuniecie: sh });
      const f = formulasAt(run, 'klocek');
      const values = DATA.map((x, i) => (i === 5 ? x + sh : x));
      expect(f[0].result.value).toBeCloseTo(sh / 10, 9);
      expect(f[1].result.value).toBeCloseTo(avg(values), 9);
      f.forEach((x) => expectShownConsistent(x, `przesunięcie ${sh}`));
      const what = richToPlain(resolveText(lesson.steps[stepIndex('klocek') - 1].what, run.states[stepIndex('klocek')], run.env));
      expect(what, `przesunięcie ${sh}`).not.toMatch(/NaN|undefined/);
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── pokazane składniki ─────────────────────────────

describe('lekcja 1.1: pokazane składniki dają pokazany wynik', () => {
  it('kroki, ziarna 1–20 (widok z przodu i z góry); działania w tekstach', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const params of [{}, { zGory: true }] as Params[]) {
        const run = runSteps(lesson, seed, params);
        lesson.steps.forEach((step, i) => {
          const st = run.states[i + 1];
          for (const f of step.formulas?.(st, run.env) ?? []) {
            expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
            if (f.note) found += expectArithmetic(richToPlain(f.note), `ziarno ${seed}, krok ${step.id}, uwaga`);
          }
          found += expectArithmetic(richToPlain(resolveText(step.what, st, run.env)), `krok ${step.id}: Co robimy`);
          found += expectArithmetic(richToPlain(resolveText(step.why, st, run.env)), `krok ${step.id}: Po co`);
        });
      }
    }
    expect(found).toBeGreaterThan(0);
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica, pułapki i sceny zadań na siatce ustawień', () => {
    const demos: Array<{ name: string; demo: Demo<unknown>; settings: Params[] }> = [
      {
        name: 'piaskownica',
        demo: lesson.sandbox,
        settings: [5, 10, 33, 50].flatMap((n) => [0, 120, 300].flatMap((extra) => [true, false].flatMap((add) => [-30, 0, 120].map((shift): Params => ({ n, extra, add, shift }))))),
      },
      ...lesson.traps.map((t) => ({ name: t.id, demo: t.demo! as Demo<unknown>, settings: [{}, ...t.demo!.params.map((p) => ({ [p.id]: true }))] as Params[] })),
      ...flattenTasks(lesson.tasks)
        .filter((t): t is ManipulationTask | PredictTask => (t.kind === 'manipulacja' || t.kind === 'predykcja') && !!t.demo)
        .map((t) => ({ name: t.id, demo: t.demo! as Demo<unknown>, settings: [{}, { extra: 0 }, { extra: 45 }, { extra: 300 }] as Params[] })),
    ];
    for (const { name, demo, settings } of demos) {
      for (const seed of [SEEDS[0], 2, 7]) {
        for (const over of settings) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), ...over });
          const s = demo.init(env);
          for (const f of demo.formulas?.(s, env) ?? []) expectShownConsistent(f, `${name}, ziarno ${seed}, ${JSON.stringify(over)}`);
        }
      }
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── piaskownica i pułapki ─────────────────────────────

describe('lekcja 1.1: piaskownica i pułapki z surowych danych', () => {
  it('piaskownica: suma, średnia, krótsze od średniej i przesunięcie po dołożeniu', () => {
    for (const seed of SEEDS) {
      for (const over of [{}, { n: 50, add: true }, { n: 7, add: true, extra: 300, shift: 40 }] as Params[]) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        const s = lesson.sandbox.init(env);
        const p = env.params;
        const base = durations(seed, 2, 50).slice(0, p.n as number);
        const k = base.indexOf(Math.max(...base));
        base[k] = Math.max(0.1, Math.round((base[k] + (p.shift as number)) * 10) / 10);
        const values = p.add ? [...base, p.extra as number] : base;
        const r = lesson.sandbox.readouts!(s, env);
        expect(r[0].value).toBeCloseTo(values.reduce((a, v) => a + v, 0), 6);
        expect(r[2].value).toBeCloseTo(avg(values), 9);
        expect(r[3].text).toBe(`${below(values)} z ${values.length}`);
        if (p.add) expect(r[4].value).toBeCloseTo(((p.extra as number) - Math.round(avg(base) * 100) / 100) / (base.length + 1), 9);
      }
    }
  });

  it('piaskownica: przycięte przesunięcie najdłuższej sesji ma własny odczyt; uwaga do wzoru ma zawsze dwa miejsca', () => {
    for (const seed of SEEDS) {
      const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), shift: -30 });
      const s = lesson.sandbox.init(env);
      const base = durations(seed, 2, 50).slice(0, 10);
      const longest = Math.max(...base);
      const real = Math.round((Math.max(0.1, Math.round((longest - 30) * 10) / 10) - longest) * 10) / 10;
      const r = lesson.sandbox.readouts!(s, env);
      const extra = r.find((x) => x.label.startsWith('rzeczywiste przesunięcie'));
      if (Math.abs(real + 30) > 1e-9) {
        expect(extra?.value, `ziarno ${seed}`).toBeCloseTo(real, 9);
        expect(extra?.text).toContain('krócej niż 0,1 min');
      } else expect(extra).toBeUndefined();
      const note = lesson.sandbox.formulas!(lesson.sandbox.init(makeEnv(seed, { ...defaultParams(lesson.sandbox.params), extra: 0 })), env)[1].note!;
      expect(note, `ziarno ${seed}`).toMatch(/o −?\d+,\d\d min/);
    }
    const r0 = lesson.sandbox.readouts!(lesson.sandbox.init(makeEnv(SEEDS[0], defaultParams(lesson.sandbox.params))), makeEnv(SEEDS[0], {}));
    expect(r0.some((x) => x.label.startsWith('rzeczywiste przesunięcie'))).toBe(false);
  });

  it('pułapka 1: krótszych od średniej zwykle ok. dwóch trzecich; boty podnoszą średnią i odsetek krótszych', () => {
    const demo = lesson.traps[0].demo!;
    for (let seed = 1; seed <= 12; seed++) {
      const raw = durations(seed, 3, 1000);
      const a = demo.readouts!(demo.init(makeEnv(seed, { boty: false })), makeEnv(seed, {}));
      const b = demo.readouts!(demo.init(makeEnv(seed, { boty: true })), makeEnv(seed, {}));
      expect(a[2].value).toBeCloseTo(below(raw) / 1000, 9);
      expect(a[2].value!).toBeGreaterThan(0.62);
      expect(a[2].value!).toBeLessThan(0.72);
      const withBots = [...raw, 600, 600, 600];
      expect(b[1].value).toBeCloseTo(avg(withBots), 9);
      expect(b[1].value! - a[1].value!).toBeGreaterThan(1.5);
      expect(b[1].value! - a[1].value!).toBeLessThan(1.9);
      expect(b[2].value!).toBeGreaterThan(a[2].value!);
    }
  });

  it('pułapka 2: 12 min bez braków, 120 / 13 = 9,23 min z zerami', () => {
    const demo = lesson.traps[1].demo!;
    const r = demo.readouts!(demo.init(makeEnv(1, { zera: true })), makeEnv(1, {}));
    expect(r.map((x) => x.text)).toEqual(['12', '9,23']);
    expect(demo.formulas!(demo.init(makeEnv(1, { zera: true })), makeEnv(1, {}))[0].result.value).toBeCloseTo(120 / 13, 9);
  });

  it('pułapka 3: średnia kodów 1,05 w numeracji 0/1/2 i 0,80 w 2/0/1, na każdym ziarnie', () => {
    const demo = lesson.traps[2].demo!;
    for (const seed of SEEDS) {
      for (const [num, want] of [[false, 1.05], [true, 0.8]] as const) {
        const env = makeEnv(seed, { numeracja: num });
        expect(demo.formulas!(demo.init(env), env)[0].result.value).toBeCloseTo(want, 9);
      }
    }
  });

  it('pułapki: kusząca myśl w cudzysłowie, „na co patrzeć”, pokaz płaski, odnośnik do lekcji ze spisu', () => {
    expect(lesson.traps.map((t) => t.fix?.lessonId)).toEqual(['1.3', '12.11', '0.2']);
    for (const t of lesson.traps) {
      expect(t.claim.startsWith('„') && t.claim.endsWith('”'), t.id).toBe(true);
      expect(t.watch, t.id).toBeTruthy();
      const env = makeEnv(SEEDS[0], defaultParams(t.demo!.params));
      expect(t.demo!.view(t.demo!.init(env), env).camera.mode, t.id).toBe('ortho');
    }
  });
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

describe('lekcja 1.1: predykcje i zadania', () => {
  const run = runSteps(lesson, SEEDS[0]);
  const predict = (id: string): PredictTask => lesson.steps.find((s) => s.predict?.id === id)!.predict!;

  it('krok 3: 12 trafione, 14 i 11 dostają własne komentarze; treść bez liczb z danych', () => {
    const p = predict(PREDICT_BELKA);
    const st = run.states[stepIndex('belka')];
    expect(p.reveal(12, st, run.env).verdict).toBe('trafione');
    expect(p.reveal(14, st, run.env).comment).toContain('środek między najkrótszą');
    expect(p.reveal(11, st, run.env).comment).toContain('dwoma środkowymi');
    expect(p.reveal(25, st, run.env).verdict).toBe('daleko');
    expect(p.prompt).not.toMatch(/\d/);
  });

  it('krok 3: typowe pomyłki 11 i 14 są nietrafione, 11,5 i 12,5 — blisko; komentarz do 14 liczy klocki po stronach', () => {
    const p = predict(PREDICT_BELKA);
    const st = run.states[stepIndex('belka')];
    expect(p.reveal(11, st, run.env).verdict).toBe('daleko');
    expect(p.reveal(14, st, run.env).verdict).toBe('daleko');
    expect(p.reveal(11.5, st, run.env).verdict).toBe('blisko');
    expect(p.reveal(12.5, st, run.env).verdict).toBe('blisko');
    const inner = DATA.filter((v) => v !== 5 && v !== 23);
    const c = p.reveal(14, st, run.env).comment;
    expect(c).toContain(`Z pozostałych ${inner.length} klocków aż ${inner.filter((v) => v < 14).length} stoi na lewo od 14 min`);
    expect(c).toContain('15 i 18 min');
  });

  it('krok 6: „Po co” podaje przesunięcia średniej bieżącej z danych; krok 8: „9 z 11 sesji”', () => {
    const rm = DATA.map((_v, i) => avg(DATA.slice(0, i + 1)));
    const d = rm.slice(1).map((m, i) => m - rm[i]);
    const last = Math.ceil(Math.max(...d.slice(-4).map(Math.abs)) * 10) / 10;
    const kBig = d.reduce((b, x, i) => (Math.abs(x) > Math.abs(d[b]) ? i : b), 0) + 2;
    const why = resolveText(lesson.steps[stepIndex('biezaca') - 1].why, run.states[stepIndex('biezaca')], run.env);
    expect(why).toContain(`o mniej niż ${String(last).replace('.', ',')} min`);
    expect(why).toContain(`${kBig}. sesja (23 min) przesunęła je jeszcze o ${String(Math.round(Math.abs(d[kBig - 2]) * 10) / 10).replace('.', ',')} min`);
    expect(why).not.toContain('coraz słabiej');
    const why8 = resolveText(lesson.steps[stepIndex('odpowiedz') - 1].why, run.states[stepIndex('odpowiedz')], run.env);
    expect(why8).toContain(`${below([...DATA, TESTER])} z 11 sesji jest krótszych od niej`);
  });

  it('zadanie 5: fragment o łącznym czasie mówi o sesjach (z testerem), a uzasadnienie podaje czas samych graczy', () => {
    const z5 = lesson.tasks.find((t) => t.id === '1.1-z5') as Extract<Task, { kind: 'znajdz-blad' }>;
    const s4 = z5.segments.find((x) => x.id === 's4')!;
    expect(s4.text).not.toContain('gracze');
    expect(s4.text).toContain('testera');
    expect(s4.why).toContain(`sami gracze spędzili w Holu ${DATA.reduce((a, v) => a + v, 0)} min`);
  });

  it('krok 7 i zadanie 1: 21,8 ± 1 trafione, ± 4 blisko; 12–15 i 66 z diagnozą', () => {
    const p = predict(PREDICT_TESTER);
    const z1 = lesson.tasks.find((t) => t.id === '1.1-z1') as PredictTask;
    for (const task of [p, z1]) {
      expect(task.reveal(21.5, null, run.env).verdict).toBe('trafione');
      expect(task.reveal(23, null, run.env).verdict).toBe('blisko');
      expect(task.reveal(26, null, run.env).verdict).toBe('daleko');
      expect(task.reveal(13, null, run.env).comment).toContain('jedna sesja na jedenaście to mało');
      expect(task.reveal(66, null, run.env).comment).toContain('średnia ze starej średniej i nowej sesji');
    }
  });

  it('klucze zadań liczbowych i pomyłki: 3 ms (pomyłka 15), 25 min (pomyłki 15 i 16)', () => {
    const z2 = lesson.tasks.find((t) => t.id === '1.1-z2') as NumericTask;
    const z3 = lesson.tasks.find((t) => t.id === '1.1-z3') as NumericTask;
    expect(z2.answer).toBeCloseTo(-((19 - 34) / 5), 9);
    expect(z3.answer).toBe(15 * 11 - 14 * 10);
    expect(z2.mistakes!.map((m) => m.value)).toContain(15);
    expect(z3.mistakes!.map((m) => m.value)).toEqual(expect.arrayContaining([15, 16]));
    expect(gradeTask(z2, '15').correct).toBe(false);
    expect(gradeTask(z2, '3 ms').correct).toBe(true);
    expect(gradeTask(z3, '25').correct).toBe(true);
  });

  it('zadanie 4: zaliczone wyłącznie 45 min; status prawdziwy na każdym ustawieniu suwaka', () => {
    const z4 = lesson.tasks.find((t) => t.id === '1.1-z4') as ManipulationTask;
    for (let x = 0; x <= 300; x += 5) {
      const env = makeEnv(SEEDS[0], { extra: x });
      const res = gradeManipulation(z4, z4.demo.init(env), env);
      expect(res.ok, `${x} min`).toBe((120 + x) / 11 === 15);
      const st = richToPlain(res.status);
      expect(st).toContain(`jest ${120 + x} min`);
      if (!res.ok) expect(st).toContain(120 + x < 165 ? 'Za mało' : 'Za dużo');
      if (x === 15) expect(st).toContain('nie podnosi');
    }
  });

  it('zadanie 5: błędne fragmenty 2 i 3', () => {
    const z5 = lesson.tasks.find((t) => t.id === '1.1-z5') as Task & { segments: Array<{ id: string; isError: boolean }> };
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
  });

  it('zadania: trzy podpowiedzi, trzecia z rachunkiem; błędne opcje bez zdradzania wyniku', () => {
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      if (t.kind !== 'znajdz-blad') expect(expectArithmetic(richToPlain(t.hints[2]), `${t.id}: podpowiedź 3`), t.id).toBeGreaterThan(0);
      expect(richToPlain(t.hints[0]), t.id).not.toMatch(/= \d/);
    }
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('lekcja 1.1: animacje i podpisy', () => {
  it('t = 0 to obraz sprzed kroku, t = 1 po kroku; bez skoków aktorów; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, SEEDS[0], {}, { [PREDICT_BELKA]: 14, [PREDICT_TESTER]: 13 });
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env), step.id).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env), step.id).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `${step.id}: czas klatki`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, SEEDS[0])).toEqual([]);
  });

  it('krok 3: podparcie startuje w typie użytkownika, belka przechylona; po kroku pozioma w 12', () => {
    const { states, env } = runSteps(lesson, SEEDS[0], {}, { [PREDICT_BELKA]: 18 });
    const k = stepIndex('belka');
    const beam = (spec: SceneSpec) => {
      const lines = spec.actors.find((a) => a.id === 'linie');
      return lines && lines.kind === 'lines' ? lines.series.find((s) => s.key === 'belka')!.points : [];
    };
    const mid = beam(lesson.steps[k - 1].animate!.frame(states[k - 1], states[k], 0.32, env));
    expect(mid[0][1]).not.toBeCloseTo(mid[1][1], 2);
    const end = beam(lesson.view(states[k], env));
    expect(end[0][1]).toBeCloseTo(end[1][1], 9);
  });

  it('podpisy w kadrze i bez nachodzenia: każdy krok (z przodu i z góry), piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    for (const params of [{}, { zGory: true }, { przesuniecie: 60 }, { przesuniecie: -20 }] as Params[]) {
      const { views } = runSteps(lesson, SEEDS[0], params, { [PREDICT_BELKA]: 14, [PREDICT_TESTER]: 66 });
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `pozycja ${i} ${JSON.stringify(params)}`)));
    }
    for (const seed of SEEDS) {
      for (const over of [{}, { add: true }, { n: 50, add: true, extra: 300 }, { n: 5, shift: 120 }] as Params[]) {
        const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...over });
        problems.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${seed} ${JSON.stringify(over)}`));
      }
      for (const t of lesson.traps) {
        for (const on of [false, true]) {
          const env = makeEnv(seed, { [t.demo!.params[0].id]: on });
          problems.push(...labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${seed} ${on}`));
        }
      }
    }
    for (const t of flattenTasks(lesson.tasks)) {
      if ((t.kind === 'manipulacja' || t.kind === 'predykcja') && t.demo) {
        for (const x of [0, 45, 300]) {
          const env = makeEnv(SEEDS[0], { ...defaultParams(t.demo.params), extra: x }, { '1.1-z1': 66 });
          problems.push(...labelProblems(t.demo.view(t.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id} ${x}`));
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('krok 8: licznik nad belką i sesje krótsze oznaczone; od kroku 7 bez podpisów wartości starych klocków', () => {
    const { views } = runSteps(lesson, SEEDS[0]);
    expect(labelsOf(views[stepIndex('odpowiedz')])).toContain('krótszych od średniej: 9 z 11');
    expect(labelsOf(views[stepIndex('tester')])).not.toContain('23');
    expect(labelsOf(views[stepIndex('rachunek')])).toContain('23');
  });

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku', () => {
    const texts: string[] = [];
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    }
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const s of lesson.steps) if (s.predict) texts.push(...s.predict.hints, s.predict.reveal(14, null, makeEnv(1, {})).comment);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(3);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['odchylenie od średniej', 'średnia bieżąca', 'wartość odstająca']) expect(findTerm(id)?.lessons, id).toContain('1.1');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 1.1: przebieg domyślny', () => {
  it('ziarno domyślne: piaskownica na osi 0–25 ze średnią typową, „inny dzień” i pułapka 1 typowe', () => {
    const seed = lesson.defaultSeed!;
    const sb = durations(seed, 2, 50).slice(0, 10);
    expect(Math.max(...sb)).toBeLessThanOrEqual(25 * 0.97);
    expect(avg(sb)).toBeGreaterThan(10);
    expect(avg(sb)).toBeLessThan(14);
    const day = durations(seed, 1, 100);
    expect(below(day) / 100).toBeGreaterThan(0.6);
    expect(below(day) / 100).toBeLessThan(0.72);
    const trap = durations(seed, 3, 1000);
    expect(below(trap) / 1000).toBeGreaterThan(0.65);
    expect(below(trap) / 1000).toBeLessThan(0.69);
  });
});
