/**
 * Lekcja 1.16 „Opis danych w czasie” — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości wzorów przeliczone wprost z generatora Stacji, bez funkcji z model.ts.
 *   3. „Pokazane składniki dają pokazany wynik” (ziarna 1–20), także w tekstach.
 *   4. Liczby ze specyfikacji i klucze zadań; manipulacja na każdym ustawieniu suwaka.
 *   5. Zdania zależne od losowania na wielu ziarnach; animacje; podpisy w kadrze; słownik; przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { FormulaToken, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Step } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/1.16/lesson';
import { DEFAULT_SERIES, generateHourlySessions, generateSeries, HOURLY_RHYTHM } from '../../src/world';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, lessonEnv, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { WEEK_SUM_TEXT } from '../../src/lessons/1.16/scene';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = lessonSeeds(lesson);
const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

// ───────────────────────────── niezależne rachunki ─────────────────────────────

const r2 = (x: number): number => Math.round(x * 100) / 100;
/** Szereg lekcji wprost z generatora (strumień 1), zapis do setnych. */
const series = (seed: number): number[] => Array.from(generateSeries({ stepAt: 28, stepSize: -1.8 }, lessonEnv(lesson, seed).rng(1)).value, r2);
const ma = (xs: number[], t: number, k: number): number => xs.slice(t - k + 1, t + 1).reduce((a, b) => a + b, 0) / k;
function ew(xs: number[], a: number): number[] {
  const out: number[] = [];
  xs.forEach((x, i) => out.push(i === 0 ? x : a * x + (1 - a) * out[i - 1]));
  return out;
}
const PATTERN = [-0.4, -0.4, -0.4, -0.4, 0, 0.8, 0.8];
/** Wahanie po wygładzeniu samego rytmu (ostatni tydzień długiego powtórzenia). */
function residual(smooth: (xs: number[]) => number[]): number {
  const xs = Array.from({ length: 7 * 150 }, (_, i) => 20 + PATTERN[i % 7]);
  const s = smooth(xs).slice(-7);
  return Math.max(...s) - Math.min(...s);
}
const resMA = (k: number): number => residual((xs) => xs.map((_, t) => (t >= k - 1 ? ma(xs, t, k) : NaN)));
const resEW = (a: number): number => residual((xs) => ew(xs, a));

/** Wartość działania z POKAZANYCH liczb (nawiasy, × i / przed + i −). */
function evalShown(tokens: FormulaToken[]): number {
  let i = 0;
  const atom = (): number => {
    const t = tokens[i++];
    if (t === '(') {
      const v = sum();
      i++;
      return v;
    }
    return typeof t === 'string' ? Number(t) : parseNumber(t.text)!;
  };
  const prod = (): number => {
    let v = atom();
    while (tokens[i] === '×' || tokens[i] === '/') v = tokens[i++] === '×' ? v * atom() : v / atom();
    return v;
  };
  const sum = (): number => {
    let v = prod();
    while (tokens[i] === '+' || tokens[i] === '−') v = tokens[i++] === '+' ? v + prod() : v - prod();
    return v;
  };
  return sum();
}
function expectFormulaArithmetic(f: LiveFormula, where: string): void {
  const d = (/,(\d+)/.exec(f.result.text)?.[1] ?? '').length;
  const v = evalShown(f.expr);
  expect(Math.abs(Math.round(v * 10 ** d) / 10 ** d - parseNumber(f.result.text)!), `${where}: ${f.result.label}`).toBeLessThan(1e-9);
}

// ───────────────────────────── 2. wartości z surowych danych ─────────────────────────────

describe('lekcja 1.16: wartości przeliczone z generatora', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}`, () => {
      const { states, env } = runSteps(lesson, seed);
      const xs = series(seed);
      expect(Array.from(states[1].daily)).toEqual(xs);
      const f = (id: string): LiveFormula[] => lesson.steps[stepIdx(id)].formulas!(states[stepIdx(id) + 1], env);
      // krok 3: sobota 19, okno 3
      expect(f('okno3')[0].result.value).toBeCloseTo(ma(xs, 19, 3), 9);
      // krok 2: weekend − pn–czw przed wdrożeniem
      const days = (pred: (w: number) => boolean) => xs.slice(0, 28).filter((_, d) => pred(d % 7));
      const avg = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
      expect(f('rytm')[0].result.value).toBeCloseTo(r2(r2(avg(days((w) => w >= 5))) - r2(avg(days((w) => w <= 3)))), 9);
      // krok 6: wygładzanie wykładnicze w dniu 28
      const e = ew(xs, 0.3);
      expect(f('wykladnicze')[0].result.value).toBeCloseTo(0.3 * xs[28] + 0.7 * r2(e[27]), 9);
      expect(Math.abs(f('wykladnicze')[0].result.value - e[28])).toBeLessThan(0.004);
      // krok 7: profil dobowy wprost z generatora sesji (strumień 2)
      const h = generateHourlySessions({ days: 14 }, env.rng(2)).count;
      const p20 = Array.from({ length: 14 }, (_, d) => h[d * 24 + 20]).reduce((a, b) => a + b, 0) / 14;
      expect(f('doba')[0].result.value).toBeCloseTo(p20, 9);
      // krok 8: poziomy przed i po
      const ans = f('odpowiedz');
      expect(ans[0].result.value).toBeCloseTo(ma(xs, 27, 7), 9);
      expect(ans[1].result.value).toBeCloseTo(ma(xs, 34, 7), 9);
    });
  }
});

// ───────────────────────────── 3. pokazane składniki → pokazany wynik ─────────────────────────────

function stepTexts(step: Step<State>, s: State, env: ReturnType<typeof lessonEnv>): string[] {
  const out = [resolveText(step.what, s, env), resolveText(step.why, s, env)];
  for (const f of step.formulas?.(s, env) ?? []) if (f.note) out.push(f.note);
  return out.map(richToPlain);
}

describe('lekcja 1.16: arytmetyka na ekranie', () => {
  it(
    'wzory i teksty kroków, ziarna 1–20; piaskownica, pułapki i zadania',
    () => {
      let found = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const { states, env } = runSteps(lesson, seed);
        lesson.steps.forEach((step, k) => {
          for (const f of step.formulas?.(states[k + 1], env) ?? []) expectFormulaArithmetic(f, `ziarno ${seed}, krok ${step.id}`);
          for (const t of stepTexts(step, states[k + 1], env)) found += expectArithmetic(t, `ziarno ${seed}, krok ${step.id}`);
        });
      }
      expect(found).toBeGreaterThan(40);
      for (const [where, demo] of [['piaskownica', lesson.sandbox], ...lesson.traps.map((t) => [t.id, t.demo!] as const)] as const) {
        for (const v of demoVariants(demo)) {
          const env = makeEnv(DEFAULT, v.params);
          for (const f of demo.formulas?.(demo.init(env), env) ?? []) expectFormulaArithmetic(f, `${where}, ${v.label}`);
        }
      }
      const texts = [...lesson.traps.flatMap((t) => [t.body, t.watch ?? '']), ...lesson.tasks.flatMap((t) => [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])])];
      for (const t of texts) expectArithmetic(richToPlain(t), 'teksty pułapek i zadań');
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── 4. liczby ze specyfikacji, zadania ─────────────────────────────

describe('lekcja 1.16: liczby ze specyfikacji', () => {
  it('wahanie po średniej kroczącej i wygładzaniu wykładniczym (część przewidywalna)', () => {
    const want: Array<[number, number]> = [[1, 1.2], [3, 0.93], [5, 0.48], [7, 0], [10, 0.28], [14, 0], [28, 0]];
    const { states, env } = runSteps(lesson, DEFAULT);
    for (const [k, v] of want) {
      expect(resMA(k), `okno ${k}`).toBeCloseTo(v, 2);
      const st = lesson.steps[stepIdx('okno')].apply(states[stepIdx('okno')], makeEnv(DEFAULT, { ...env.params, okno: k }));
      expect(lesson.steps[stepIdx('okno')].formulas!(st, env)[2].result.value, `okno ${k}`).toBeCloseTo(v, 2);
    }
    // wykładnicze: specyfikacja podaje 0,22 dla 0,1 (rachunek: 0,17); wahanie i dni liczone z wartości niezaokrąglonych
    for (const [a, v, days] of [[0.1, '0,17', '21,9'], [0.3, '0,56', '6,5'], [0.5, '0,90', '3,3']] as const) {
      expect(resEW(a), `α ${a}`).toBeCloseTo(parseNumber(v)!, 2);
      const st = lesson.steps[stepIdx('wykladnicze')].apply(states[stepIdx('wykladnicze')], makeEnv(DEFAULT, { ...env.params, alfa: a }));
      const fs = lesson.steps[stepIdx('wykladnicze')].formulas!(st, env);
      expect(fs[1].result.value).toBeCloseTo(parseNumber(v)!, 2);
      expect(richToPlain(fs[1].note ?? '')).toContain(`${v} ms`);
      expect(Math.log(0.1) / Math.log(1 - a)).toBeCloseTo(parseNumber(days)!, 1);
      expect(fs[2].result.text).toBe(days);
      const what = richToPlain(resolveText(lesson.steps[stepIdx('wykladnicze')].what, st, env));
      expect(what).toContain(`wahanie ${v} ms`);
    }
    // α = 0,3: skrajne wartości 20,3310 i 19,7755 (pandas), logarytmy z pięcioma miejscami
    const st = lesson.steps[stepIdx('wykladnicze')].apply(states[stepIdx('wykladnicze')], makeEnv(DEFAULT, { ...env.params, alfa: 0.3 }));
    const fs = lesson.steps[stepIdx('wykladnicze')].formulas!(st, env);
    expect(fs[1].expr.map((x) => (typeof x === 'string' ? x : x.text))).toEqual(['20,3310', '−', '19,7755']);
    expect(fs[1].result.text).toBe('0,5555');
    const st01 = lesson.steps[stepIdx('wykladnicze')].apply(states[stepIdx('wykladnicze')], makeEnv(DEFAULT, { ...env.params, alfa: 0.1 }));
    const f01 = lesson.steps[stepIdx('wykladnicze')].formulas!(st01, env)[2];
    expect(f01.expr.map((x) => (typeof x === 'string' ? x : x.text))).toEqual(['−2,30259', '/', '−0,10536']);
  });

  it('poprawki recenzji: pierwszy sygnał, odmiana, etykiety, pułapki', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    // zadanie 4: uzasadnienie dyżuru opiera się na pierwszym sygnale
    const z4 = lesson.tasks.find((t) => t.id === '1.16-z4')!;
    const dyzur = z4.kind === 'dobierz-metode' ? z4.scenarios.find((s) => s.id === 'dyzur')!.why : '';
    expect(richToPlain(dyzur)).toContain('30% skoku');
    expect(richToPlain(dyzur)).toContain('1/7, czyli 14%');
    expect(richToPlain(dyzur)).toContain('51% wobec 29%');
    expect(richToPlain(dyzur)).toContain('90% po ok. 6,5 dnia');
    expect(richToPlain(dyzur)).toContain('0,56 ms');
    expect(richToPlain(z4.hints[1])).toContain('w dniu zmiany 30% skoku zamiast 14%');
    // krok 6: przewaga i (przy małym współczynniku) jej brak
    const ew = lesson.steps[stepIdx('wykladnicze')];
    const why = (alfa: number): string => richToPlain(resolveText(ew.why, ew.apply(states[stepIdx('wykladnicze')], makeEnv(DEFAULT, { ...env.params, alfa })), env));
    expect(why(0.3)).toContain('Za to rusza od razu: w dniu zmiany linia pokazuje 0,3 skoku, a średnia krocząca z 7 dni tylko 1/7 ≈ 0,14.');
    expect(why(0.1)).toContain('rusza nawet wolniej');
    expect(why(0.3)).toContain('21,9 dnia');
    // krok 1: „56 liczb”; krok 4: „Długość okna: 1 dzień”
    expect(richToPlain(resolveText(lesson.steps[stepIdx('linia')].why, states[1], env))).toContain('te same 56 liczb,');
    const okno = lesson.steps[stepIdx('okno')];
    const what = (k: number): string => richToPlain(resolveText(okno.what, okno.apply(states[stepIdx('okno')], makeEnv(DEFAULT, { ...env.params, okno: k })), env));
    expect(what(1)).toContain('Długość okna: 1 dzień (suwak');
    expect(what(7)).toContain('Długość okna: 7 dni (suwak');
    // krok 4: etykiety wzoru sumy rytmu
    const labels = okno.formulas!(okno.apply(states[stepIdx('okno')], env), env).flatMap((f) => f.expr.flatMap((x) => (typeof x === 'string' ? [] : [x.label])));
    expect(labels).toEqual(expect.arrayContaining(['liczba dni sob–nd', 'rytm sob–nd', 'rytm pt', 'liczba dni pn–czw', 'spadek pn–czw']));
    // pułapki 1–3: teksty
    expect(richToPlain(lesson.traps[0].body)).toContain('też rusza w dniu 28');
    expect(richToPlain(lesson.traps[0].body)).toContain('po 7 dniach ma 92% skoku, a 99% dopiero po ok. 13 dniach');
    expect(richToPlain(lesson.traps[1].body)).toContain('na liście posortowanych wartości');
    const part = lesson.traps[2].demo!;
    const e3 = makeEnv(DEFAULT, { godzina: 1 });
    expect(richToPlain(part.formulas!(part.init(e3), e3)[0].note ?? "")).toContain('Średni rytm doby wynosi zero');
  });

  it('oś wartości: podpisy bez powtórzeń (piaskownica, pułapki, zadania)', () => {
    const scenes: SceneSpec[] = [];
    const checked: string[] = [];
    const env = makeEnv(DEFAULT, {});
    scenes.push(lesson.sandbox!.view(lesson.sandbox!.init(env), env));
    for (const t of lesson.traps) if (t.demo) for (const g of [1, 10, 24]) {
      const e = makeEnv(DEFAULT, { godzina: g });
      scenes.push(t.demo.view(t.demo.init(e), e));
    }
    for (const sc of scenes) {
      const ax = sc.actors.find((a) => a.id === 'os-y');
      if (!ax || ax.kind !== 'axis') continue;
      const labels = (ax.ticks ?? []).map((t) => t.label);
      expect(new Set(labels).size, labels.join(' · ')).toBe(labels.length);
      checked.push(labels.join(' · '));
    }
    expect(checked.length).toBe(scenes.length);
    // piaskownica przy ustawieniach domyślnych: kreski co 0,5 z jednym miejscem po przecinku
    expect(checked[0]).toMatch(/\d+,5 · \d+,0/);
  });

  it('część przewidywalna i rachunki w tekstach kroków', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const what3 = richToPlain(resolveText(lesson.steps[stepIdx('okno3')].what, states[stepIdx('okno3') + 1], env));
    expect(what3).toContain('(19,6 + 20,0 + 20,8) / 3 = 60,4 / 3 = 20,13');
    const what5 = richToPlain(resolveText(lesson.steps[stepIdx('cena')].what, states[stepIdx('cena') + 1], env));
    expect(what5).toContain('od dnia 28 do 34');
    expect(what5).toContain('z 20,0 ms w dniu 27 do 18,2 ms w dniu 34');
    expect(what5).toContain('aż do dnia 55');
    const pred = lesson.steps[stepIdx('okno')].predict!;
    expect(richToPlain(pred.hints[2])).toContain('2 × 0,8 + 0 − 4 × 0,4 = 0');
    expect(WEEK_SUM_TEXT).toBe('2 × 0,8 + 0 − 4 × 0,4 = 0');
    expect(pred.reveal(7, states[stepIdx('okno') + 1], env).verdict).toBe('trafione');
    for (const g of [14, 21, 28]) expect(pred.reveal(g, states[stepIdx('okno') + 1], env).verdict).toBe('blisko');
    for (const g of [1, 3, 5, 6, 8, 10]) expect(pred.reveal(g, states[stepIdx('okno') + 1], env).verdict).toBe('daleko');
    // profil dobowy: prawda z generatora
    const sum = HOURLY_RHYTHM.reduce((a, b) => a + b, 0);
    expect((2400 * HOURLY_RHYTHM[20]) / sum).toBeCloseTo(245.4, 1);
    expect((2400 * HOURLY_RHYTHM[4]) / sum).toBeCloseTo(9.8, 1);
  });

  it('pułapki: okno wsteczne/wyśrodkowane, wyskok, niepełny dzień', () => {
    const lag = lesson.traps[0].demo!;
    const first = (okno: number, w: string): string => {
      const env = makeEnv(DEFAULT, { okno, wyrownanie: w });
      return lag.readouts!(lag.init(env), env)[1].text;
    };
    expect(first(7, 'trailing')).toBe('dzień 28');
    expect(first(7, 'centered')).toBe('dzień 25');
    expect(first(28, 'trailing')).toBe('dzień 28');
    // pandas center=True przy oknie parzystym: 13 dni z przyszłości (specyfikacja: 14)
    expect(first(28, 'centered')).toBe('dzień 15');
    const spike = lesson.traps[1].demo!;
    for (const seed of [DEFAULT, 2, 12345]) {
      const r = (wielkosc: number) => {
        const env = makeEnv(seed, { wyskok: true, wielkosc });
        return spike.readouts!(spike.init(env), env);
      };
      expect(r(4)[0].value!).toBeCloseTo(4 / 7, 9);
      expect(r(20)[0].value!).toBeCloseTo(20 / 7, 9);
      expect(r(20)[1].value!).toBeCloseTo(r(4)[1].value!, 9);
    }
    const part = lesson.traps[2].demo!;
    const env = makeEnv(DEFAULT, { godzina: 10 });
    expect(part.formulas!(part.init(env), env)[0].expr[0]).toMatchObject({ text: '−0,70' });
    const full = makeEnv(DEFAULT, { godzina: 24 });
    expect(part.readouts!(part.init(full), full)[2].value!).toBeCloseTo(0, 9);
  });

  it('zadania: klucze i pomyłki', () => {
    const z2 = lesson.tasks.find((t) => t.id === '1.16-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(19.4, 9);
    expect(z2.mistakes!.map((m) => m.value)).toEqual([expect.closeTo(18.6, 9), expect.closeTo(19, 9)]);
    expect(gradeTask(z2, '19,4').correct).toBe(true);
    expect(gradeTask(z2, '18,6').correct).toBe(false);
    const z3 = lesson.tasks.find((t) => t.id === '1.16-z3') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    const st = z3.demo!.init(env);
    expect(z3.reveal(0.57, st, env).verdict).toBe('trafione');
    expect(z3.reveal(4, st, env).verdict).toBe('daleko');
    expect(z3.reveal(0, st, env).verdict).toBe('daleko');
    const z5 = lesson.tasks.find((t) => t.id === '1.16-z5')!;
    expect(z5.kind === 'znajdz-blad' && z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(richToPlain(z5.hints[1])).toContain('40 − 28 + 1 = 13');
    expect(richToPlain(z5.hints[2])).toContain('28 − 13 = 15');
  });

  it('manipulacja: zaliczona tylko przy oknie 7, status prawdziwy przy każdym ustawieniu', () => {
    const z1 = lesson.tasks.find((t) => t.id === '1.16-z1') as ManipulationTask;
    for (const seed of [DEFAULT, 2]) {
      for (let k = 1; k <= 28; k++) {
        const env = makeEnv(seed, { okno: k });
        const r = z1.check(z1.demo.init(env), env);
        expect(r.ok, `okno ${k}`).toBe(k === 7);
        expect(gradeManipulation(z1, z1.demo.init(env), env).ok).toBe(k === 7);
        const st = richToPlain(r.status);
        expect(st).toContain(`przejście przez skok: ${k} ${k === 1 ? 'dzień' : 'dni'}`);
        if (k % 7 !== 0) expect(st).not.toContain('wahanie tygodniowe: 0,00 ms');
        if (k === 14 || k === 28) expect(st).toContain(`rozmyty na ${k} dni`);
      }
    }
  });
});

// ───────────────────────────── 5. ziarna, animacje, kadr, słownik ─────────────────────────────

describe('lekcja 1.16: zdania prawdziwe przy wielu ziarnach', () => {
  it(
    'zjazd średniej z 7 dni po wdrożeniu, profil blisko prawdy, mediana odporna na duży wyskok',
    () => {
      for (let seed = 1; seed <= 30; seed++) {
        const xs = series(seed);
        const before = ma(xs, 27, 7);
        const after = ma(xs, 34, 7);
        expect(after, `ziarno ${seed}`).toBeLessThan(before);
        expect(Math.abs(after - before + 1.8), `ziarno ${seed}`).toBeLessThan(1);
        const h = generateHourlySessions({ days: 14 }, lessonEnv(lesson, seed).rng(2)).count;
        const p = (hr: number) => Array.from({ length: 14 }, (_, d) => h[d * 24 + hr]).reduce((a, b) => a + b, 0) / 14;
        expect(Math.abs(p(20) - 245.4), `ziarno ${seed}`).toBeLessThan(20);
        expect(p(4)).toBeLessThan(p(20) / 10);
        const env = makeEnv(seed, { wyskok: true, wielkosc: 20 });
        const r = lesson.traps[1].demo!.readouts!(lesson.traps[1].demo!.init(env), env);
        expect(r[1].value!).toBeLessThan(0.5 * r[0].value!);
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

describe('lekcja 1.16: animacje i kadr', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; klatka szybka', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(lesson.view(states[k], env));
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(lesson.view(states[k + 1], env));
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, a: { W: number; H: number }, where: string) => problems.push(...labelProblems(spec, a.W, a.H, where));
    for (const seed of SEEDS) {
      const { views } = runSteps(lesson, seed);
      views.forEach((v, k) => check(v, AREA.kroki, `ziarno ${seed}, obraz ${k}`));
    }
    for (const okno of [1, 14, 28]) {
      const { views } = runSteps(lesson, DEFAULT, { okno });
      check(views[stepIdx('okno') + 1], AREA.kroki, `okno ${okno}`);
    }
    for (const v of demoVariants(lesson.sandbox)) {
      const env = makeEnv(DEFAULT, v.params);
      check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica, ${v.label}`);
    }
    for (const t of lesson.traps) {
      for (const v of demoVariants(t.demo!)) {
        const env = makeEnv(DEFAULT, v.params);
        check(t.demo!.view(t.demo!.init(env), env), AREA.pulapki, `pułapka ${t.id}, ${v.label}`);
      }
    }
    for (const t of lesson.tasks) {
      const demo = 'demo' in t ? t.demo : undefined;
      if (!demo) continue;
      for (const v of demoVariants(demo)) {
        const env = makeEnv(DEFAULT, v.params);
        check(demo.view(demo.init(env), env), AREA.zadania, `zadanie ${t.id}, ${v.label}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('lekcja 1.16: słownik i przebieg domyślny', () => {
  it('odnośniki [[termin]] trafiają w słownik; terminy lekcji podlinkowane', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.watch ?? '', t.demo?.intro ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    for (const id of ['szereg czasowy', 'rytm tygodniowy', 'rytm dobowy', 'profil dobowy', 'średnia krocząca', 'okno', 'wygładzanie wykładnicze']) {
      expect(used.has(id), id).toBe(true);
      expect(findTerm(id)?.lessons).toContain('1.16');
    }
  });

  it('przebieg domyślny: weekend wyżej co tydzień, zjazd blisko 1,8 ms, dane w zakresie osi', () => {
    const xs = series(DEFAULT);
    for (let w = 0; w < 8; w++) {
      const wk = xs.slice(w * 7, w * 7 + 7);
      expect((wk[5] + wk[6]) / 2).toBeGreaterThan((wk[0] + wk[1] + wk[2] + wk[3]) / 4);
    }
    expect(Math.abs(ma(xs, 34, 7) - ma(xs, 27, 7) + 1.8)).toBeLessThan(0.15);
    expect(Math.min(...xs)).toBeGreaterThan(15.4);
    expect(Math.max(...xs)).toBeLessThan(22.6);
    expect(DEFAULT_SERIES.points).toBe(56);
  });
});
