/**
 * Lekcja 0.4 „Histogram" — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Reguła garbu względem scipy.signal.find_peaks (wartości wzorcowe policzone w Pythonie).
 *   3. Zliczenia i dane przeliczone inną drogą (generator wprost, binCounts z silnika).
 *   4. „Pokazane składniki dają pokazany wynik" na ziarnach 1–20, działania w tekstach.
 *   5. Klucze odpowiedzi, manipulacja na każdym ustawieniu suwaka, predykcje.
 *   6. Twierdzenia zależne od losowania na wielu ziarnach; przebieg domyślny (kryteria ziarna).
 *   7. Animacja, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { binCounts } from '../../src/engine/scales';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, FormulaTerm, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_NARROW, type State } from '../../src/lessons/0.4/lesson';
import { allPeaks, humps } from '../../src/lessons/0.4/model';
import { generateMixture } from '../../src/world/telemetry';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const stepAt = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const shown = (t: string): number => parseNumber(t)!;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;

/** Dane wprost z generatora: dzień d = (d+1)-szy potomek strumienia. */
function day(seed: number, stream: number, d: number, n = 300): Float64Array {
  const r = makeEnv(seed, {}).rng(stream);
  let f = r.fork();
  for (let k = 0; k < d; k++) f = r.fork();
  return generateMixture({ n, mode: 'exact', zone: 'arena', weakShare: 0.4, sdMs: 2.5 }, f).value;
}

/** Zliczenia niezależną drogą: binCounts z silnika na koszykach od a co w, aż obejmą największą wartość. */
function counts(values: ArrayLike<number>, a: number, w: number): number[] {
  const mx = Math.max(...Array.from(values));
  const k = Math.floor((mx - a) / w) + 1;
  return binCounts(values, { min: a, max: a + k * w, bins: k });
}

/** Garby niezależnie: szczyty (z płaskowyżami) i wybitność liczona przez spacer w obie strony. */
function humpsRef(c: number[]): number {
  const x = [0, ...c, 0];
  const top = Math.max(0, ...c);
  let found = 0;
  for (let i = 1; i < x.length - 1; i++) {
    if (!(x[i - 1] < x[i])) continue;
    let j = i;
    while (x[j + 1] === x[i]) j++;
    if (!(x[j + 1] < x[i])) continue;
    const walk = (from: number, dir: number): number => {
      let lo = x[i];
      for (let p = from; p >= 0 && p < x.length && x[p] <= x[i]; p += dir) lo = Math.min(lo, x[p]);
      return lo;
    };
    const prom = x[i] - Math.max(walk(i - 1, -1), walk(j + 1, 1));
    if (prom >= 3 && prom >= 0.15 * top - 1e-9) found++;
    i = j;
  }
  return found;
}

/** Wartość wzoru z liczb NA EKRANIE: + − × /, nawiasy, „część całkowita z”, napis '1'. */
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
    if (t === 'część całkowita z') return Math.floor(factor());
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
  const v = evalShown(f);
  const d = f.result.text.endsWith('%') ? decimals(f.result.text) + 2 : decimals(f.result.text);
  expect(Math.abs(v - (f.result.text.endsWith('%') ? shown(f.result.text) : shown(f.result.text))), `${where}: ${f.result.label}`).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
}

// ───────────────────────────── reguła garbu ─────────────────────────────

describe('lekcja 0.4: reguła garbu = scipy.signal.find_peaks', () => {
  // [zliczenia, numery szczytów, wybitności, garby według reguły] — scipy 1.x, zliczenia dopełnione zerami
  const FIX: Array<[number[], number[], number[], number]> = [
    [[1, 5, 2, 8, 3, 0, 4, 4, 1], [1, 3, 6], [3, 8, 4], 3],
    [[0, 3, 3, 3, 0], [2], [3], 1],
    [[2, 9, 9, 1, 7, 6, 7, 0], [1, 4, 6], [9, 6, 6], 3],
    [[10, 20, 18, 30, 5, 6, 40, 2], [1, 3, 6], [2, 25, 40], 2],
    [[5], [0], [5], 1],
    [[4, 4], [0], [4], 1],
    [[0, 0, 0], [], [], 0],
    [[3, 1, 3, 1, 3], [0, 2, 4], [3, 3, 3], 3],
    [[50, 47, 45, 52, 20], [0, 3], [5, 52], 1],
  ];
  it('szczyty, płaskowyże i wybitność jak w scipy', () => {
    for (const [c, idx, prom, rule] of FIX) {
      expect(allPeaks(c).map((p) => p.index), JSON.stringify(c)).toEqual(idx);
      expect(allPeaks(c).map((p) => p.prominence), JSON.stringify(c)).toEqual(prom);
      expect(humps(c).length, JSON.stringify(c)).toBe(rule);
    }
  });
});

// ───────────────────────────── dane i zliczenia ─────────────────────────────

describe('lekcja 0.4: dane i zliczenia przeliczone inną drogą', () => {
  for (const seed of [DEFAULT, 2, 7]) {
    it(`ziarno ${seed}: stan = generator, zliczenia = binCounts, garby = osobna implementacja`, () => {
      const { states, views } = runSteps(lesson, seed);
      const s = states[0] as State;
      expect(Array.from(s.values)).toEqual(Array.from(day(seed, 0, 0)));
      expect(Array.from(s.day2)).toEqual(Array.from(day(seed, 0, 1)));
      for (const id of ['liczby', 'waskie', 'szerokie', 'poczatek', 'odpowiedz']) {
        const st = states[stepAt(id)] as State;
        const c = counts(st.values, st.origin, st.width);
        const blocks = views[stepAt(id)].actors.find((a) => a.id === 'sesje');
        expect(blocks?.kind === 'blocks' ? blocks.items.length : -1, id).toBe(c.reduce((a, x) => a + x, 0));
        const label = views[stepAt(id)].actors.flatMap((a) => (a.kind === 'labels' ? a.items : [])).find((l) => l.key === 'lewy');
        if (id !== 'liczby') expect(label?.text, id).toBe(`garbów według reguły: ${humpsRef(c)}`);
      }
      const st4 = states[stepAt('liczby')] as State;
      expect(counts(st4.values, 6, 2).reduce((a, x) => a + x, 0)).toBe(300);
    });
  }
});

// ───────────────────────────── wzory i działania ─────────────────────────────

describe('lekcja 0.4: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: wzory kroków, piaskownicy, pułapek i zadań; działania w tekstach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let arith = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        for (const f of step.formulas?.(s, env) ?? []) expectFormula(f, `ziarno ${seed}, krok ${step.id}`);
        for (const t of [step.what, step.why]) arith += expectArithmetic(richToPlain(resolveText(t, s, env)), `ziarno ${seed}, krok ${step.id}`);
      });
      const demos: Array<[string, Demo<unknown>]> = [['piaskownica', lesson.sandbox], ...lesson.traps.map((t) => [t.id, t.demo!] as [string, Demo<unknown>])];
      for (const [where, demo] of demos) {
        const e = makeEnv(seed, defaultParams(demo.params));
        const st = demo.init(e);
        for (const f of demo.formulas?.(st, e) ?? []) expectFormula(f, `ziarno ${seed}, ${where}`);
      }
    }
    expect(arith).toBeGreaterThan(20);
  });

  it('wyróżniona sesja: koszyk z liczby na ekranie = koszyk na scenie (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const s = states[stepAt('spadanie')] as State;
      const f = lesson.steps[stepAt('spadanie') - 1].formulas!(s, env);
      const v = shown((f[0].expr[1] as FormulaTerm).text);
      const k = Math.floor((v - 6) / 2);
      const exact = s.values.findIndex((x) => Math.abs(x - v) < 0.006);
      expect(Math.floor((s.values[exact] - 6) / 2), `ziarno ${seed}`).toBe(k);
      expect(f[1].result.value).toBe(k);
      expect(f[2].result.value).toBe(k + 1);
      expect(f[3].result.value).toBe(6 + 2 * k);
    }
  });
});

// ───────────────────────────── zadania i predykcje ─────────────────────────────

describe('lekcja 0.4: zadania', () => {
  const task = (id: string) => lesson.tasks.find((t) => t.id === id)!;

  it('zadanie 2: lewa krawędź 22,5 ms (klucz ze specyfikacji), pomyłki rozpoznane', () => {
    const t = task('0.4-z2-krawedz') as NumericTask;
    expect(t.answer).toBeCloseTo(10 + Math.floor((23.7 - 10) / 2.5) * 2.5, 12);
    expect(t.answer).toBeCloseTo(22.5, 12);
    expect(gradeTask(t, '22,5 ms').correct).toBe(true);
    for (const wrong of ['20', '25', '23,7']) expect(gradeTask(t, wrong).correct, wrong).toBe(false);
    expect(t.mistakes!.map((m) => m.value)).toEqual(expect.arrayContaining([20, 25, 23.7]));
  });

  it('zadanie 1: status prawdziwy przy każdym ustawieniu suwaka (3 ziarna)', () => {
    const t = task('0.4-z1-dwa-garby') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const values = day(seed, 500, 0);
      for (let w = 0.25; w <= 10 + 1e-9; w += 0.25) {
        const env = makeEnv(seed, { szerokosc: w });
        const r = gradeManipulation(t, t.demo.init(env), env);
        const k = humpsRef(counts(values, 6, w));
        expect(r.ok, `ziarno ${seed}, ${w} ms`).toBe(k === 2);
        expect(richToPlain(r.status), `ziarno ${seed}, ${w} ms`).toContain(`garbów: ${k};`);
      }
    }
    // przy ziarnie domyślnym poprawne są szerokości ze specyfikacji (1,25–3,5 ms), błędne — szum i zatarcie
    const ok = (w: number) => humpsRef(counts(day(DEFAULT, 500, 0), 6, w)) === 2;
    expect([1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5].every(ok)).toBe(true);
    expect([0.25, 0.5, 0.75, 6, 8, 10].some(ok)).toBe(false);
  });

  it('zadanie 3: przy 3 000 sesjach garbów średnio mniej niż przy 300 (10 ziaren); werdykty', () => {
    const t = task('0.4-z3-wiecej-sesji') as PredictTask;
    for (let seed = 1; seed <= 10; seed++) {
      const st = t.demo!.init(makeEnv(seed, {})) as { small: number[]; big: number[] };
      const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
      expect(mean(st.big), `ziarno ${seed}`).toBeLessThan(mean(st.small) - 2);
    }
    const env = makeEnv(DEFAULT, {});
    const st = t.demo!.init(env);
    expect(gradePredict(t, 'b', st, env).verdictKind).toBe('trafione');
    expect(gradePredict(t, 'a', st, env).verdictKind).toBe('daleko');
  });

  it('zadanie 3: scena pokazuje dzień o najczęstszej liczbie garbów, a podpis mówi, który to dzień (5 ziaren)', () => {
    const t = task('0.4-z3-wiecej-sesji') as PredictTask;
    for (const seed of [DEFAULT, 1, 2, 3, 12345]) {
      const env = makeEnv(seed, {});
      const st = t.demo!.init(env) as { big: number[]; values: Float64Array; day: number };
      const freq = new Map<number, number>();
      for (const k of st.big) freq.set(k, (freq.get(k) ?? 0) + 1);
      const top = Math.max(...freq.values());
      const shownK = humpsRef(counts(st.values, 6, 0.5));
      expect(freq.get(shownK), `ziarno ${seed}`).toBe(top);
      expect(st.big[st.day - 1], `ziarno ${seed}`).toBe(shownK);
      const labels = t.demo!.view(st, env).actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((i) => i.text) : []));
      expect(labels, `ziarno ${seed}`).toContain(`dzień ${st.day} z 10: garbów według reguły: ${shownK}`);
    }
  });

  it('predykcja kroku 5: przy 0,25 ms reguła widzi co najmniej 3 garby na ziarnach 1–30', () => {
    const p = lesson.steps[stepAt('waskie') - 1].predict!;
    expect(p.id).toBe(PREDICT_NARROW);
    for (let seed = 1; seed <= 30; seed++) {
      const v = day(seed, 0, 0);
      expect(humpsRef(counts(v, 6, 0.25)), `ziarno ${seed}`).toBeGreaterThanOrEqual(3);
      expect(humpsRef(counts(v, 6, 8)), `ziarno ${seed}`).toBeLessThanOrEqual(1);
    }
  });
});

// ───────────────────────────── teksty zależne od ziarna ─────────────────────────────

describe('lekcja 0.4: teksty kroków 5–8 prawdziwe przy każdym ziarnie', () => {
  const ORIGINS = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
  const WIDTHS = Array.from({ length: 40 }, (_, k) => (k + 1) * 0.25);
  const CHECK = WIDTHS.filter((w) => w >= 1.25 - 1e-9 && w <= 3.5 + 1e-9);

  it('nagłówek to tytuł-pytanie', () => {
    expect(lesson.title).toBe('Jeden garb czy dwa?');
  });

  it('ziarna 1–12 i 12345: krok 7 „Po co” zgodny z przeglądem początków, krok 8 z zastrzeżeniem, krok 5 z odmianą', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [...Array.from({ length: 12 }, (_, k) => k + 1), 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const v = day(seed, 0, 0);
      const why = (id: string) => richToPlain(resolveText(lesson.steps[stepAt(id) - 1].why, states[stepAt(id)], env));
      // krok 7 (szerokość 4 ms): stała liczba garbów przy każdym początku ↔ wariant „nic nie zmienia”
      const byOrigin = new Set(ORIGINS.map((a) => humpsRef(counts(v, a, 4))));
      expect(why('poczatek').includes('przesuwanie siatki nic nie zmienia'), `ziarno ${seed}`).toBe(byOrigin.size === 1);
      expect(why('poczatek').includes('ta próba wychodzi różnie'), `ziarno ${seed}`).toBe(byOrigin.size > 1);
      // krok 8: zdanie bez zastrzeżeń tylko przy 100% sprawdzonych ustawień z dwoma garbami
      const all = CHECK.every((w) => ORIGINS.every((a) => humpsRef(counts(v, a, w)) === 2));
      if (why('odpowiedz').includes('to nie jest wymysł wykresu')) expect(all, `ziarno ${seed}`).toBe(true);
      // krok 5: „3 sesje”, „2,8 sesji” — nigdy „3 sesji”
      expect(why('waskie'), `ziarno ${seed}`).not.toMatch(/= [234] sesji/);
    }
  });

  it('kroki 4 i 6 podają te same położenia skupisk (ziarno domyślne)', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const text = (id: string, f: 'what' | 'why') => richToPlain(resolveText(lesson.steps[stepAt(id) - 1][f], states[stepAt(id)], env));
    const m = /Widać dwa skupiska: wokół (\S+) i (\S+) ms/.exec(text('liczby', 'why'))!;
    expect(m).not.toBeNull();
    expect(text('szerokie', 'what')).toContain(`wokół ${m[1]} ms`);
    expect(text('szerokie', 'what')).toContain(`wokół ${m[2]} ms`);
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 0.4: przebieg domyślny (kryteria wyboru ziarna)', () => {
  it(`ziarno ${DEFAULT}: dwa garby dla 1,25–3,5 ms, nie dwa dla ≤ 0,75 i ≥ 6 ms, przy 4 ms początki z jednym i dwoma`, () => {
    const v = day(DEFAULT, 0, 0);
    for (let w = 0.25; w <= 10 + 1e-9; w += 0.25) {
      const k = humpsRef(counts(v, 6, w));
      if (w >= 1.25 - 1e-9 && w <= 3.5 + 1e-9) expect(k, `${w} ms`).toBe(2);
      if (w <= 0.75 + 1e-9 || w >= 6 - 1e-9) expect(k, `${w} ms`).not.toBe(2);
    }
    expect(humpsRef(counts(v, 6, 8))).toBe(1);
    const at4 = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6].map((a) => humpsRef(counts(v, a, 4)));
    expect(at4).toContain(2);
    expect(at4).toContain(1);
    expect(Math.min(...Array.from(v))).toBeGreaterThan(6);
    expect(humpsRef(counts(day(DEFAULT, 0, 1), 6, 2))).toBe(2);
    expect(humpsRef(counts(day(DEFAULT, 500, 0), 6, 2))).toBe(2);
    // krok 8: przegląd wszystkich początków daje ciągły zakres szerokości z dwoma garbami, z 2 ms w środku
    const { states, env } = runSteps(lesson, DEFAULT);
    const what = richToPlain(resolveText(lesson.steps[stepAt('odpowiedz') - 1].what, states[stepAt('odpowiedz')], env));
    expect(what).toContain('dla szerokości od 1,25 do 3,5 ms.');
    expect([2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6].every((a) => [1.25, 2, 3.5].every((w) => humpsRef(counts(v, a, w)) === 2))).toBe(true);
  });
});

// ───────────────────────────── scena, animacja, słownik ─────────────────────────────

describe('lekcja 0.4: scena i animacja', () => {
  it('animacja spadania: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    const k = stepAt('spadanie');
    const a = lesson.steps[k - 1].animate!;
    expect(a.frame(states[k - 1], states[k], 0, env)).toEqual(views[k - 1]);
    expect(a.frame(states[k - 1], states[k], 1, env)).toEqual(views[k]);
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of [DEFAULT, 2]) {
      for (const w of [0.25, 2, 10]) {
        const { views } = runSteps(lesson, seed, { szerokosc: w, poczatek: 2 });
        views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${w} ms, pozycja ${i}`)));
      }
    }
    const check = (demo: Demo<unknown>, params: Params, area: { W: number; H: number }, where: string) => {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...params });
      problems.push(...labelProblems(demo.view(demo.init(env), env) as SceneSpec, area.W, area.H, where));
    };
    for (const p of [{}, { szerokosc: 0.25 }, { szerokosc: 10, poczatek: 2 }, { sesje: 3000, odsetek: true }, { sesje: 30 }] as Params[]) check(lesson.sandbox, p, AREA.piaskownica, `piaskownica ${JSON.stringify(p)}`);
    for (const t of lesson.traps) for (const p of [{}, { odsetek: true, staly: false, sesje: "300" }] as Params[]) check(t.demo!, p, AREA.pulapki, `pułapka ${t.id}`);
    for (const t of lesson.tasks) if (t.kind === 'manipulacja' || (t.kind === 'predykcja' && t.demo)) check(t.demo!, {}, AREA.zadania, `zadanie ${t.id}`);
    expect(problems).toEqual([]);
  });
});

describe('lekcja 0.4: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; terminy lekcji są podlinkowane', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    const used = new Set<string>();
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), id).toBeDefined();
    for (const id of ['histogram', 'koszyk', 'szerokość koszyka', 'rozkład', 'garb', 'szum']) {
      expect(used.has(id), id).toBe(true);
      expect(findTerm(id)?.lessons, id).toContain('0.4');
    }
  });
});
