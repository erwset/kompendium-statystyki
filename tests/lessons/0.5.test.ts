/**
 * Lekcja 0.5 „Co znaczy krok na osi?” — testy szczegółowe (poza testem dymnym z describeLesson).
 * Wartości przeliczane niezależnie od model.ts: długości wprost z `z` (12 × e^(0,9 z)), koszyki pętlą.
 */
import { describe, expect, it } from 'vitest';
import { glossary } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtFixed, fmtNum, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask, type GradableTask } from '../../src/engine/tasks';
import type { Demo, Lesson, LiveFormula, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_50, type State } from '../../src/lessons/0.5/lesson';
import { z2Correct, type Z2State } from '../../src/lessons/0.5/tasks';
import { logBins, durations as durOf } from '../../src/lessons/0.5/model';
import { LESSON_TEST_TIMEOUT, describeLesson, demoVariants, lessonDemos, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson as Lesson);

const L = lesson as Lesson<State>;
const SEED = L.defaultSeed!;
const idx = (id: string): number => L.steps.findIndex((s) => s.id === id) + 1;

// ───────────────────────────── niezależne przeliczenie ─────────────────────────────

interface Brute {
  dur: number[];
  first: number;
  far: number;
  tail: number;
  max: number;
  /** Liczby sesji w koszykach co 0,1 dekady: klucz = część całkowita z 10 × log₁₀(długość). */
  logCounts: Map<number, number>;
}

function brute(z: ArrayLike<number>): Brute {
  const dur = Array.from(z, (v) => 12 * Math.exp(0.9 * v));
  const logCounts = new Map<number, number>();
  for (const d of dur) {
    const k = Math.floor(Math.log10(d) * 10 + 1e-9);
    logCounts.set(k, (logCounts.get(k) ?? 0) + 1);
  }
  return { dur, first: dur.filter((d) => d < 10).length, far: dur.filter((d) => d > 100).length, tail: dur.filter((d) => d > 60).length, max: Math.max(...dur), logCounts };
}

const plain = (t: string): string => richToPlain(t);
const formulaOf = (fs: LiveFormula[] | undefined, label: string): LiveFormula => {
  const f = fs?.find((x) => x.result.label.startsWith(label));
  if (!f) throw new Error(`brak wzoru „${label}”`);
  return f;
};

/** Wzór jako tekst „a op b = c” (wynik w procentach zamieniony na ułamek), do expectArithmetic. */
function formulaText(f: LiveFormula): string {
  const expr = f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ');
  let res = f.result.text;
  if (res.endsWith('%')) {
    const dec = (/,(\d+)/.exec(res)?.[1] ?? '').length;
    res = fmtFixed(parseNumber(res)!, dec + 2);
  }
  return `${expr} = ${res}`;
}

describe('lekcja 0.5 — liczby ze stanu, przeliczone inną drogą', () => {
  for (const seed of [SEED, 2, 7]) {
    it(`ziarno ${seed}: kroki 1–2 i 5 zgadzają się z surowymi danymi`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { env, states } = runSteps(L, seed);
      const b = brute(states[0].z);
      const s1 = states[idx('liniowy')];
      const f1 = L.steps[0].formulas!(s1, env);
      expect(formulaOf(f1, 'udział pierwszego').expr[0]).toMatchObject({ value: b.first });
      expect(formulaOf(f1, 'udział sesji dłuższych niż 100').expr[0]).toMatchObject({ value: b.far });
      const s2 = states[idx('ogon')];
      expect(formulaOf(L.steps[1].formulas!(s2, env), 'udział sesji dłuższych niż 60').expr[0]).toMatchObject({ value: b.tail });
      const h = Math.floor(b.max / 60);
      const m = Math.round(b.max) - 60 * h;
      expect(plain(resolveText(L.steps[1].what, s2, env))).toContain(`najdłuższa trwała ${h} h ${m} min`);
      // najwyższy słupek na osi logarytmicznej: koszyk(i) z największą liczbą sesji
      const best = Math.max(...b.logCounts.values());
      const peaks = [...b.logCounts.entries()].filter(([, c]) => c === best).map(([k]) => k);
      const what5 = plain(resolveText(L.steps[idx('przelacz') - 1].what, states[idx('przelacz')], env));
      for (const k of peaks) expect(what5).toContain(`${fmtNum(10 ** (k / 10), Math.max(0, 2 - Math.floor(k / 10)))}–`);
      // pytanie: najdłuższa sesja
      expect(plain(resolveText(L.question, states[0], env))).toContain(`${h} h ${m} min`);
    });
  }

  it('odczyt z osi: wartość = dolna kreska × 10^ułamek, przy każdym położeniu znacznika', () => {
    for (let p = 0; p <= 100; p += 5) {
      const { env, states } = runSteps(L, SEED, { znacznik: p });
      const s = states[idx('odczyt')];
      const fs = L.steps[idx('odczyt') - 1].formulas!(s, env);
      const val = formulaOf(fs, 'wartość pod znacznikiem');
      const [lower, , factor] = val.expr as Array<{ value: number }>;
      const frac = (formulaOf(fs, 'mnożnik od dolnej kreski').expr[2] as { value: number }).value;
      // prawdziwa wartość pod znacznikiem: oś od 10^−0,3 do 10^2,7 (dla tego ziarna)
      const truth = 10 ** (-0.3 + (3 * p) / 100);
      expect(lower.value).toBeCloseTo(10 ** Math.floor(Math.log10(truth) + 1e-12), 9);
      expect(Math.abs(frac - (Math.log10(truth) - Math.log10(lower.value)))).toBeLessThanOrEqual(0.005 + 1e-9);
      expect(factor.value).toBeCloseTo(Math.round(10 ** frac * 100) / 100, 9);
      expect(Math.abs(val.result.value / truth - 1)).toBeLessThan(0.015);
      // krok 6 mówi, jak policzyć 10 do potęgi ułamka (Python i kreski z kroku 4)
      const what = plain(resolveText(L.steps[idx('odczyt') - 1].what, s, env));
      expect(what).toContain(`10 ** ${frac.toFixed(2)}`);
      expect(what).toContain('30% drogi to „razy 2”, 48% drogi to „razy 3”, 70% drogi to „razy 5”');
    }
  });

  it('krok 2: dwa odsetki sesji (ogon i reszta) dają razem dokładnie 100% (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(L, seed);
      const why = plain(resolveText(L.steps[idx('ogon') - 1].why, states[idx('ogon')], env));
      const m = /Na (\d+,\d)% sesji z ogona .* na pozostałe (\d+,\d)%/.exec(why)!;
      expect(m, `ziarno ${seed}`).not.toBeNull();
      const a = Number(m[1].replace(',', '.'));
      const b = Number(m[2].replace(',', '.'));
      expect(Math.round((a + b) * 10), `ziarno ${seed}`).toBe(1000);
    }
  });
});

describe('lekcja 0.5 — teksty i rachunki', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(L, seed);
      found += expectArithmetic(plain(resolveText(L.question, states[0], env)), `ziarno ${seed}, pytanie`);
      L.steps.forEach((step, k) => {
        const s = states[k + 1];
        const at = `ziarno ${seed}, krok ${step.id}`;
        found += expectArithmetic(plain(resolveText(step.what, s, env)), `${at}, co robimy`);
        found += expectArithmetic(plain(resolveText(step.why, s, env)), `${at}, po co`);
        for (const f of step.formulas?.(s, env) ?? []) {
          found += expectArithmetic(formulaText(f), `${at}, wzór „${f.result.label}”`);
          if (f.note) found += expectArithmetic(plain(f.note), `${at}, uwaga`);
        }
      });
    }
    for (const { where, demo } of lessonDemos(L)) {
      for (const v of demoVariants(demo as Demo<unknown>)) {
        const env = makeEnv(SEED, v.params);
        const s = demo.init(env);
        for (const f of demo.formulas?.(s, env) ?? []) found += expectArithmetic(formulaText(f), `${where}, ${v.label}`);
      }
    }
    const statics: string[] = [];
    for (const t of flattenTasks(L.tasks)) {
      statics.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'liczbowe') statics.push(...t.solution);
      if (t.kind === 'wybor') statics.push(...t.options.map((o) => o.why));
      if (t.kind === 'znajdz-blad') statics.push(t.correctReasoning, ...t.segments.map((g) => g.why));
    }
    for (const tr of L.traps) statics.push(tr.claim, tr.body, tr.watch ?? '');
    statics.push(...L.sheet.words.map((w) => w.note ?? ''), ...L.sheet.python.map((c) => c.note ?? ''), ...L.sheet.sql.map((c) => c.note ?? ''));
    statics.forEach((t, i) => (found += expectArithmetic(plain(t), `tekst stały ${i}`)));
    expect(found).toBeGreaterThan(200);
  });

  it('odnośniki [[…]] trafiają w słownik, a hasła lekcji są w słowniku', () => {
    const ids = new Set(glossary.map((g) => g.id.toLocaleLowerCase('pl')));
    const { env, states } = runSteps(L, SEED);
    const texts: string[] = [resolveText(L.question, states[0], env)];
    L.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of L.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(L.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].toLocaleLowerCase('pl')));
    for (const l of links) expect(ids.has(l), `[[${l}]]`).toBe(true);
    for (const term of ['skala liniowa', 'skala logarytmiczna', 'logarytm dziesiętny', 'rząd wielkości', 'długi ogon', 'średnia geometryczna']) {
      expect(links, term).toContain(term);
      expect(glossary.find((g) => g.id === term)?.lessons).toContain('0.5');
    }
  });
});

describe('lekcja 0.5 — klucze ze specyfikacji', () => {
  const tasks = flattenTasks(L.tasks);
  const byId = (id: string) => tasks.find((t) => t.id === id)!;

  it('zadanie 1: 2,0 / 50 / 316 min; odczyt liniowy to rozpoznana pomyłka', () => {
    const expected: Record<string, [number, number]> = { '0.5-z1a': [1.995, 3.7], '0.5-z1b': [50.12, 73], '0.5-z1c': [316.23, 550] };
    for (const [id, [answer, mistake]] of Object.entries(expected)) {
      const t = byId(id) as NumericTask;
      expect(t.answer).toBeCloseTo(answer, 2);
      expect(gradeTask(t as GradableTask, String(answer).replace('.', ',')).correct).toBe(true);
      expect(gradeTask(t as GradableTask, String(mistake)).correct).toBe(false);
      expect(t.mistakes!.some((m) => Math.abs(m.value - mistake) < 1e-9)).toBe(true);
    }
  });

  it('zadanie 5: środek osi 2–200 ms to 20; 101 to pomyłka', () => {
    const t = byId('0.5-z5') as NumericTask;
    expect(t.answer).toBeCloseTo(20, 9);
    expect(gradeTask(t as GradableTask, '20 ms').correct).toBe(true);
    expect(gradeTask(t as GradableTask, '101').correct).toBe(false);
  });

  it('zadania 3 i 4: poprawne zestawy', () => {
    const t3 = byId('0.5-z3');
    expect(t3.kind === 'wybor' && t3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['ladowanie', 'zdarzenia']);
    const t4 = byId('0.5-z4');
    expect(t4.kind === 'znajdz-blad' && t4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4']);
  });

  it('predykcja kroku 4: 70% trafione, 44% i 50% nie', () => {
    const p = L.steps[idx('gdzie50') - 1].predict!;
    const { env, states } = runSteps(L, SEED);
    const s = states[idx('gdzie50')];
    expect(p.reveal(70, s, env).verdict).toBe('trafione');
    expect(p.reveal(44, s, env).verdict).toBe('daleko');
    expect(p.reveal(50, s, env).verdict).not.toBe('trafione');
    expect(p.reveal(44, s, env).truthText).toContain('70%');
  });

  it('zadanie 2: najwyższy słupek na osi logarytmicznej przy ok. 12 min — na 40 ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = byId('0.5-z2') as PredictTask;
    for (let seed = 1; seed <= 40; seed++) {
      const env = makeEnv(seed, {});
      const s = t.demo!.init(env) as Z2State;
      const b = logBins(durOf(s.z), 0.1);
      expect(z2Correct(b), `ziarno ${seed}`).toEqual(['b']);
      expect(t.reveal('b', s, env).verdict).toBe('trafione');
      // każdy z najwyższych słupków (także przy remisie) ma środek między 7 a 20 min
      const k = b.low.map((_, j) => b.low[j] + b.high[j]);
      const best = Math.max(...k);
      k.forEach((c, j) => {
        if (c === best) expect(Math.sqrt(b.edges[j] * b.edges[j + 1]), `ziarno ${seed}`).toSatisfy((m: number) => m > 7 && m < 20);
      });
    }
  });
});

describe('lekcja 0.5 — przebieg domyślny i twierdzenia na wielu ziarnach', () => {
  it('ziarno domyślne: oś 0–300 i 0,5–500 bez przycinania, liczby typowe', () => {
    const { states } = runSteps(L, SEED);
    const b = brute(states[0].z);
    expect(Math.min(...b.dur)).toBeGreaterThanOrEqual(10 ** -0.3);
    expect(b.max).toBeGreaterThan(230);
    expect(b.max).toBeLessThanOrEqual(300);
    expect(b.tail).toBeGreaterThanOrEqual(66);
    expect(b.tail).toBeLessThanOrEqual(82);
    expect(b.first).toBeGreaterThanOrEqual(810);
    expect(b.first).toBeLessThanOrEqual(870);
    expect(b.far).toBeGreaterThanOrEqual(14);
    expect(b.far).toBeLessThanOrEqual(23);
    const best = Math.max(...b.logCounts.values());
    expect([...b.logCounts.entries()].filter(([, c]) => c === best).map(([k]) => k)).toEqual([10]); // koszyk 10–12,6 min
  });

  it('teksty bez „NaN” i z poprawną odmianą na ziarnach 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(L, seed);
      L.steps.forEach((s, k) => {
        const t = plain(resolveText(s.what, states[k + 1], env)) + plain(resolveText(s.why, states[k + 1], env));
        expect(t, `ziarno ${seed}, krok ${s.id}`).not.toMatch(/\b1 (sesji|koszyków|słupków)\b|\b[2-4] (sesji|koszyków|słupków)\b/);
      });
    }
  });
});

describe('lekcja 0.5 — scena', () => {
  it('animacja kroku 5: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków', () => {
    const { env, states, views } = runSteps(L, SEED);
    const k = idx('przelacz');
    const anim = L.steps[k - 1].animate!;
    expect(anim.frame(states[k - 1], states[k], 0, env)).toEqual(views[k - 1]);
    expect(anim.frame(states[k - 1], states[k], 1, env)).toEqual(views[k]);
    expect(animationContinuityProblems(L, SEED)).toEqual([]);
  });

  it('podpisy nie nachodzą na siebie i nie wychodzą poza kadr', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => {
      problems.push(...labelProblems(spec, area.W, area.H, where));
    };
    for (const seed of [SEED, 2]) {
      const answers = { [PREDICT_50]: 55 };
      const { env, states, views } = runSteps(L, seed, {}, answers);
      views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
      for (const p of [0, 3, 50, 97, 100]) {
        const r = runSteps(L, seed, { znacznik: p }, answers);
        check(r.views[idx('odczyt')], AREA.kroki, `ziarno ${seed}, znacznik ${p}`);
      }
      const k = idx('przelacz');
      for (const t of [0.3, 0.7]) check(L.steps[k - 1].animate!.frame(states[k - 1], states[k], t, env), AREA.kroki, `ziarno ${seed}, animacja t = ${t}`);
    }
    for (const { where, demo } of lessonDemos(L)) {
      const area = where === 'piaskownica' ? AREA.piaskownica : where.startsWith('pułapka') ? AREA.pulapki : AREA.zadania;
      for (const v of demoVariants(demo as Demo<unknown>)) {
        const env = makeEnv(SEED, { ...defaultParams(demo.params), ...v.params });
        check(demo.view(demo.init(env), env), area, `${where}, ${v.label}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
