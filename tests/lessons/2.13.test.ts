/**
 * Lekcja 2.13 „Czy tłum spowalnia klatkę?" — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Tabela z surowych klatek stanu (liczona filtrowaniem, bez model.ts) i liczby kontrolne ze specyfikacji.
 *   3. Wartości wzorów przeliczone z surowych klatek; „pokazane składniki dają pokazany wynik".
 *   4. Predykcja, zadania (klucze, manipulacja na każdym ustawieniu), piaskownica i pułapki.
 *   5. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_SHAPE, type State } from '../../src/lessons/2.13/lesson';
import { Rng } from '../../src/stats/rng';
import { drawCategories } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

/** Tabela ze specyfikacji (docs/specs/2.13.md), przepisana wprost. */
const SPEC = [
  [1200, 1200, 450, 150, 0],
  [500, 1000, 700, 250, 50],
  [200, 500, 800, 350, 150],
  [100, 200, 400, 450, 350],
  [0, 100, 150, 300, 450],
];
const MIDS = [14, 18, 22, 26, 30];
const SEEDS = lessonSeeds(lesson);

/** Tabela 5 × 5 z surowych klatek: filtrowanie po numerze pola. */
function grid(frames: ArrayLike<number>): number[][] {
  const arr = Array.from(frames);
  return [0, 1, 2, 3, 4].map((a) => [0, 1, 2, 3, 4].map((b) => arr.filter((c) => c === a * 5 + b).length));
}
const sum = (xs: number[]): number => xs.reduce((s, v) => s + v, 0);
const colOf = (g: number[][], b: number): number[] => g.map((r) => r[b]);

const shown = (text: string): number => parseNumber(text)!;
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;

/** Wartość wzoru z liczb pokazanych na ekranie (+ − × / i nawiasy). */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  const factor = (): number => {
    const t = toks[k++];
    if (t === '(') {
      const v = add();
      k++;
      return v;
    }
    return typeof t === 'string' ? Number(t) : shown(t.text);
  };
  const mul = (): number => {
    let v = factor();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * factor() : v / factor();
    return v;
  };
  const add = (): number => {
    let v = mul();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + mul() : v - mul();
    return v;
  };
  return add();
}

function expectShownArithmetic(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  const d = decimals(f.result.text);
  expect(Math.abs(Math.round(v * 10 ** d) / 10 ** d - shown(f.result.text)), `${where}: ${f.result.label} = ${f.result.text}, a z pokazanych liczb ${v}`).toBeLessThan(1e-9);
}

const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
function formulasAt(id: string, seed: number): { state: State; formulas: LiveFormula[] } {
  const { states, env } = runSteps(lesson, seed);
  const k = stepIdx(id);
  return { state: states[k] as State, formulas: lesson.steps[k - 1].formulas?.(states[k], env) ?? [] };
}

// ───────────────────────────── dane ─────────────────────────────

describe('2.13: dane i liczby kontrolne', () => {
  it('klatki stanu dają tabelę ze specyfikacji przy każdym ziarnie; ziarno zmienia tylko kolejność', () => {
    const orders: string[] = [];
    for (const seed of SEEDS) {
      const s = runSteps(lesson, seed).states[0] as State;
      expect(s.frames.length).toBe(10_000);
      expect(grid(s.frames)).toEqual(SPEC);
      orders.push(Array.from(s.frames.slice(0, 40)).join(','));
      // świat niezależny: pole = suma wiersza × suma kolumny / wszystkie
      const gi = grid(s.indep);
      SPEC.forEach((r, a) => r.forEach((_, b) => expect(gi[a][b]).toBe((sum(SPEC[a]) * sum(colOf(SPEC, b))) / 10_000)));
    }
    expect(new Set(orders).size).toBe(SEEDS.length);
  });

  it('liczby kontrolne specyfikacji', () => {
    const n = 10_000;
    expect([0, 1, 2, 3, 4].map((b) => sum(colOf(SPEC, b)) / n)).toEqual([0.2, 0.3, 0.25, 0.15, 0.1]);
    expect(SPEC.map((r) => sum(r) / n)).toEqual([0.3, 0.25, 0.2, 0.15, 0.1]);
    const slow = SPEC.map((r) => (r[3] + r[4]) / sum(r));
    [0.05, 0.12, 0.25, 0.533, 0.75].forEach((p, a) => expect(slow[a]).toBeCloseTo(p, 3));
    const means = SPEC.map((r) => sum(r.map((v, b) => v * MIDS[b])) / sum(r));
    [17.4, 19.36, 21.5, 24.0, 26.4].forEach((m, a) => expect(means[a]).toBeCloseTo(m, 9));
  });
});

// ───────────────────────────── wzory ─────────────────────────────

describe('2.13: wzory przeliczone z surowych klatek', () => {
  it('wyniki kroków na trzech ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const g = grid(formulasAt('gora', seed).state.frames);
      const gi = grid(formulasAt('gora', seed).state.indep);
      const val = (id: string, i = 0): number => formulasAt(id, seed).formulas[i].result.value;
      expect(val('gora')).toBeCloseTo(g[0][0] / 10_000, 12);
      expect(val('brzeg-czas')).toBeCloseTo(sum(colOf(g, 3)) / 10_000, 12);
      expect(val('brzeg-awatary')).toBeCloseTo(sum(g[4]) / 10_000, 12);
      expect(val('noz-4')).toBeCloseTo(g[4][4] / sum(g[4]), 12);
      expect(val('noz-0', 0)).toBeCloseTo(g[0][0] / sum(g[0]), 12);
      expect(val('noz-0', 1)).toBeCloseTo(g[4][0] / sum(g[4]), 12);
      expect(val('srednie', 0)).toBeCloseTo(sum(g[4].map((v, b) => v * MIDS[b])) / sum(g[4]), 12);
      expect(val('srednie', 1)).toBeCloseTo(20.6, 9);
      expect(val('niezalezny', 0)).toBeCloseTo(750, 9);
      expect(val('niezalezny', 1)).toBeCloseTo(gi[4][4] / sum(gi[4]), 12);
      expect(val('odpowiedz', 0)).toBeCloseTo((g[0][3] + g[0][4]) / sum(g[0]), 12);
      expect(val('odpowiedz', 1)).toBeCloseTo((g[4][3] + g[4][4]) / sum(g[4]), 12);
      expect(val('odpowiedz', 2)).toBeCloseTo(750, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik; działania w tekstach się zgadzają (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        for (const f of step.formulas?.(states[k + 1], env) ?? []) {
          expectShownArithmetic(f, `ziarno ${seed}, krok ${step.id}`);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `ziarno ${seed}, krok ${step.id}, uwaga`);
        }
        for (const text of [step.what, step.why]) found += expectArithmetic(richToPlain(resolveText(text, states[k + 1], env)), `ziarno ${seed}, krok ${step.id}`);
      });
    }
    expect(found).toBeGreaterThan(0);
  });

  it('krok 5: składniki się różnią, przekrój przy 0 awatarach jest w lewo', () => {
    const { formulas } = formulasAt('noz-0', SEEDS[0]);
    expect(formulas.map((f) => f.result.text)).toEqual(['0,40', '0,00']);
  });
});

// ───────────────────────────── predykcja i zadania ─────────────────────────────

describe('2.13: predykcja i zadania', () => {
  const task = (id: string) => lesson.tasks.find((t) => t.id === id)!;

  it('predykcja kroku 5: „w lewo" trafione, „taki sam" nie', () => {
    const { states, env } = runSteps(lesson, SEEDS[0]);
    const p = lesson.steps[stepIdx('noz-0') - 1].predict as PredictTask;
    expect(p.id).toBe(PREDICT_SHAPE);
    expect(gradePredict(p, 'lewo', states[stepIdx('noz-0')], env).verdictKind).toBe('trafione');
    for (const wrong of ['taki', 'prawo']) expect(gradePredict(p, wrong, states[stepIdx('noz-0')], env).verdictKind).toBe('daleko');
  });

  it('zadanie 1: tylko B; „B i C" to typowa pomyłka', () => {
    const t = task('2.13-z1') as PredictTask;
    const env = makeEnv(lesson.defaultSeed!, { noz: 0 });
    const state = t.demo!.init(env);
    expect(gradePredict(t, 'b', state, env).verdictKind).toBe('trafione');
    for (const w of ['a', 'c', 'bc']) expect(gradePredict(t, w, state, env).correct).toBe(false);
  });

  it('zadanie 2: 0,30; pomyłki 0,75 i 0,075 dostają diagnozę', () => {
    const t = task('2.13-z2') as NumericTask;
    expect(t.answer).toBeCloseTo((SPEC[4][3] + SPEC[4][4]) / (sum(colOf(SPEC, 3)) + sum(colOf(SPEC, 4))), 12);
    expect(t.answer).toBeCloseTo(0.3, 12);
    expect(gradeTask(t, '0,3').correct).toBe(true);
    expect(gradeTask(t, '750/2500').correct).toBe(true);
    for (const w of ['0,75', '0,075']) {
      const g = gradeTask(t, w);
      expect(g.correct).toBe(false);
      expect(g.details.join(' ')).not.toContain('0,30');
    }
  });

  it('zadanie 4: 750; pomyłki 2 500, 3 000 i 5 500', () => {
    const t = task('2.13-z4') as NumericTask;
    expect(t.answer).toBeCloseTo(0.3 * 0.25 * 10_000, 9);
    expect(t.mistakes!.map((m) => m.value).sort((a, b) => a - b)).toEqual([2500, 3000, 5500]);
  });

  it('zadanie 3: warunek spełniony tylko przy 3 awatarach; status prawdziwy przy każdym ustawieniu', () => {
    const t = task('2.13-z3') as ManipulationTask;
    for (const seed of SEEDS) {
      for (let k = 0; k <= 4; k++) {
        const env = makeEnv(seed, { noz: k });
        const r = gradeManipulation(t, t.demo.init(env), env);
        const slow = SPEC[k][3] + SPEC[k][4];
        expect(r.ok, `nóż ${k}`).toBe(k === 3);
        expect(richToPlain(r.status)).toContain(`z tego > 24 ms: ${slow}`.replace(/(\d)(?=(\d{3})+$)/, '$1 '));
        expect(2 * slow > sum(SPEC[k])).toBe(k >= 3);
      }
    }
  });

  it('zadanie 5: błędny tylko trzeci fragment', () => {
    expect(gradeTask(task('2.13-z5') as FindErrorTask, ['s3']).correct).toBe(true);
  });
});

// ───────────────────────────── piaskownica i pułapki ─────────────────────────────

const STRENGTHS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

describe('2.13: piaskownica i pułapki', () => {
  it('siła zależności: brzegi stałe co do klatki, pola nieujemne, skraje = światy z lekcji', () => {
    for (const sila of STRENGTHS) {
      const st = lesson.sandbox.init(makeEnv(1, { sila })) as { table: number[] };
      const g = [0, 1, 2, 3, 4].map((a) => st.table.slice(a * 5, a * 5 + 5));
      expect(g.map(sum)).toEqual(SPEC.map(sum));
      expect([0, 1, 2, 3, 4].map((b) => sum(colOf(g, b)))).toEqual([0, 1, 2, 3, 4].map((b) => sum(colOf(SPEC, b))));
      expect(st.table.every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
      if (sila === 1) expect(g).toEqual(SPEC);
      if (sila === 0) g.forEach((r, a) => r.forEach((v, b) => expect(v).toBe((sum(SPEC[a]) * sum(colOf(SPEC, b))) / 10_000)));
    }
  });

  it('piaskownica: wzory z pokazanych liczb na siatce ustawień i w trybie losowym', () => {
    const demo = lesson.sandbox as Demo<unknown>;
    for (const sila of [0, 0.5, 1]) {
      for (const tryb of ['dokladny', 'losowy']) {
        for (const kierunek of ['awatary', 'czas']) {
          for (const w of [0, 2, 4]) {
            const env = makeEnv(3, { sila, tryb, kierunek, wiersz: w, kolumna: 4 - w, skala: 'skala', widok: 'ukos', tabela: false });
            const st = demo.init(env);
            for (const f of demo.formulas!(st, env)) expectShownArithmetic(f, `piaskownica ${sila}/${tryb}/${kierunek}/${w}`);
          }
        }
      }
    }
  });

  it('tryb losowy zależy od ziarna, dokładny nie', () => {
    const t = (seed: number, tryb: string) => (lesson.sandbox.init(makeEnv(seed, { tryb })) as { table: number[] }).table;
    expect(t(1, 'dokladny')).toEqual(t(2, 'dokladny'));
    expect(t(1, 'losowy')).not.toEqual(t(2, 'losowy'));
    expect(sum(t(1, 'losowy'))).toBe(10_000);
  });

  it('pułapka 2: brzegi stoją, przekroje się rozjeżdżają', () => {
    const demo = lesson.traps.find((x) => x.id === 'brzegi-mowia-wszystko')!.demo!;
    const read = (sila: number) => demo.readouts!(demo.init(makeEnv(1, { sila })), makeEnv(1, { sila }));
    const r0 = read(0);
    const r1 = read(1);
    expect(r0[0].value).toBeCloseTo(r0[1].value!, 12);
    expect(r1[0].value).toBeCloseTo(0.05, 12);
    expect(r1[1].value).toBeCloseTo(0.75, 12);
    expect(r0[2].value).toBeCloseTo(r1[2].value!, 12);
  });

  it('pułapka 3: przy 1 000 klatek przekrój „4" odjeżdża od tabeli bardziej niż „0" (średnio po 15 ziarnach)', () => {
    const demo = lesson.traps.find((x) => x.id === 'garstka-klatek')!.demo!;
    const dev = (klatki: number) => {
      let d0 = 0;
      let d4 = 0;
      for (let seed = 1; seed <= 15; seed++) {
        const env = makeEnv(seed, { klatki });
        const r = demo.readouts!(demo.init(env), env);
        d0 += r[0].value!;
        d4 += r[1].value!;
      }
      return { d0: d0 / 15, d4: d4 / 15 };
    };
    const small = dev(1000);
    const big = dev(10_000);
    expect(small.d4).toBeGreaterThan(small.d0);
    expect(big.d4).toBeLessThan(small.d4);
  });

  it('pułapka 1: 3 razy w liczbach, 6 razy w szansach', () => {
    const demo = lesson.traps[0].demo!;
    const env = makeEnv(1, { skala: 'liczby' });
    const r = demo.readouts!(demo.init(env), env).map((x) => x.text);
    expect(r[0]).toContain('= 3 razy');
    expect(r[1]).toContain('= 6 razy');
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('2.13: scena', () => {
  it('animacje: t = 0 i t = 1 to obrazy kroków, bez skoków aktorów; klatka szybka', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, SEEDS[0]);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `krok ${step.id}: klatka`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, SEEDS[0])).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki animacji, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    const { states, env, views } = runSteps(lesson, SEEDS[0]);
    views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `pozycja ${i}`)));
    lesson.steps.forEach((step, k) => {
      if (step.animate) for (const t of [0.3, 0.6, 0.9]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`));
    });
    const check = (demo: Demo<unknown>, params: Record<string, unknown>, area: { W: number; H: number }, where: string) => {
      const e = makeEnv(lesson.defaultSeed!, params as never);
      const spec: SceneSpec = demo.view(demo.init(e), e);
      problems.push(...labelProblems(spec, area.W, area.H, where));
    };
    for (const kierunek of ['awatary', 'czas']) for (const skala of ['skala', 'liczby']) for (const widok of ['ukos', 'przod', 'bok', 'gora']) check(lesson.sandbox, { kierunek, skala, widok, wiersz: 0, kolumna: 1, sila: 1 }, AREA.piaskownica, `piaskownica ${kierunek}/${skala}/${widok}`);
    lesson.traps.forEach((tr) => {
      const def = tr.demo!.params[0];
      const values = def.kind === 'choice' ? def.options!.map((o) => o.value) : def.values ?? [def.min!, def.max!];
      for (const v of values) check(tr.demo!, { [def.id]: v }, AREA.pulapki, `pułapka ${tr.id}, ${String(v)}`);
    });
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: Demo<unknown> }).demo;
      if (demo) for (let k = 0; k <= 4; k++) check(demo, { noz: k }, AREA.zadania, `zadanie ${t.id}, nóż ${k}`);
    }
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, SEEDS[0]);
    const texts: string[] = [];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    lesson.traps.forEach((t) => texts.push(t.claim, t.body, t.watch ?? ''));
    lesson.tasks.forEach((t) => texts.push(t.prompt, t.explanation, ...t.hints));
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(4);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('2.13: przebieg domyślny', () => {
  it('ziarno domyślne: w pułapce 3 (1 000 klatek) przekrój „4" odjeżdża wyraźniej niż „0", a w kroku 1 w pierwszej setce klatek są klatki z każdego wiersza', () => {
    const seed = lesson.defaultSeed!;
    const demo = lesson.traps.find((x) => x.id === 'garstka-klatek')!.demo!;
    const env = makeEnv(seed, { klatki: 1000 });
    const r = demo.readouts!(demo.init(env), env);
    expect(r[1].value!).toBeGreaterThan(1.5 * r[0].value!);
    const frames = (runSteps(lesson, seed).states[0] as State).frames;
    const rows = new Set(Array.from(frames.slice(0, 100)).map((c) => Math.floor(c / 5)));
    expect(rows.size).toBe(5);
    // generator z ziarna i strumienia lekcji (tryb dokładny) daje te same klatki
    const shares = SPEC.flat().map((v) => v / 10_000);
    expect(Array.from(drawCategories('exact', 10_000, shares, new Rng(seed, 0)))).toEqual(Array.from(frames));
  });
});

// ───────────────────────────── poprawki po recenzji ─────────────────────────────

describe('2.13 — poprawki po recenzji', () => {
  it('zadanie 1 nie każe patrzeć na przekroje przed odpowiedzią; pułapka 3 i piaskownica nazywają przycisk „Nowe ziarno”', () => {
    expect(lesson.tasks[0].prompt).toContain('Na podstawie tych opisów rozstrzygnij');
    expect(lesson.tasks[0].prompt).not.toContain('Rozpoznaj po przekrojach');
    const t3 = lesson.traps[2];
    expect(t3.demo!.intro).toContain('Klikaj „Nowe ziarno” pod sceną');
    expect(t3.watch).toContain('klikaj „Nowe ziarno”');
    expect(lesson.sandbox.intro).toContain('kliknij kilka razy „Nowe ziarno”');
  });
});
