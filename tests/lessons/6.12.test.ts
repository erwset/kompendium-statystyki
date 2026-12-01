/**
 * Testy lekcji 6.12 „Ile wierzyć ośmiu procentom, gdy stary build miał pięć?”. Liczby ze specyfikacji
 * (przeliczone w scipy), wartości wzorów liczone inną drogą niż model.ts (własne a, b i własny przedział Wilsona),
 * arytmetyka wzorów i tekstów, klucze odpowiedzi, manipulacja na wszystkich ustawieniach, animacja i podpisy sceny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_MIX, _test, type State } from '../../src/lessons/6.12/lesson';
import { sandbox } from '../../src/lessons/6.12/sandbox';
import { _test as trapTest, traps } from '../../src/lessons/6.12/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_MIX]: 6.5 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const plain = (t: string): string => richToPlain(t);

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

/** Przekonania ze specyfikacji: [a, b]. */
const PRI = { plaskie: [1, 1], slabe: [1, 19], mocne: [20, 380] } as const;
const postMean = (a: number, b: number, k: number, n: number): number => (a + k) / (a + b + n);
/** Wilson z wzoru słownego lekcji 6.6 (z = 1,959964). */
function wilsonOwn(k: number, n: number): [number, number] {
  const z = 1.959963984540054;
  const c = (k + (z * z) / 2) / (n + z * z);
  const h = (z / (n + z * z)) * Math.sqrt((k * (n - k)) / n + (z * z) / 4);
  return [c - h, c + h];
}
const pctNum = (text: string): number => parseNumber(text)!;

/** Wynik wzoru policzony z POKAZANYCH składników. */
function evalShown(f: LiveFormula): number {
  const map: Record<string, string> = { '×': '*', '/': '/', '+': '+', '−': '-', '(': '(', ')': ')' };
  const js = f.expr.map((t) => (typeof t === 'string' ? map[t] : `(${parseNumber(t.text)})`)).join(' ');
  return new Function(`return ${js};`)() as number;
}
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length + (text.trim().endsWith('%') ? 2 : 0);

describe('lekcja 6.12: liczby ze specyfikacji', () => {
  it('przekonania zaktualizowane po 4 / 50: średnie, przedziały, szanse (scipy) i Wilson', () => {
    const R = _test.R50;
    const spec = { plaskie: [9.62, 3.26, 18.88, 0.89], slabe: [7.14, 2.39, 14.18, 0.738], mocne: [5.33, 3.45, 7.59, 0.602] } as const;
    for (const id of ['plaskie', 'slabe', 'mocne'] as const) {
      const [a, b] = PRI[id];
      expect(R[id].post).toEqual({ a: a + 4, b: b + 46 });
      expect(R[id].mean).toBeCloseTo(postMean(a, b, 4, 50), 12);
      expect(Math.round(R[id].mean * 1e4) / 100).toBe(spec[id][0]);
      expect(Math.round(R[id].ci[0] * 1e4) / 100).toBe(spec[id][1]);
      expect(Math.round(R[id].ci[1] * 1e4) / 100).toBe(spec[id][2]);
      expect(R[id].chance).toBeCloseTo(spec[id][3], 3);
    }
    const w = wilsonOwn(4, 50);
    expect(_test.WILSON[0]).toBeCloseTo(w[0], 10);
    expect(Math.round(w[0] * 1e4) / 100).toBe(3.15);
    expect(Math.round(w[1] * 1e4) / 100).toBe(18.84);
  });

  it('więcej danych przy 8%: 500 i 5 000 sesji, próg 800 sesji, szanse przy 50…300 sesjach', () => {
    const r500 = _test.rowsAt(500);
    expect([r500.plaskie, r500.slabe, r500.mocne].map((r) => Math.round(r.mean * 1e4) / 100)).toEqual([8.17, 7.88, 6.67]);
    expect(r500.mocne.chance).toBeCloseTo(0.984, 3);
    expect(Math.round(_test.rowsAt(5000).mocne.mean * 1e4) / 100).toBe(7.78);
    expect(_test.N_TO_GOAL).toBe(800);
    expect(postMean(20, 380, 0.08 * 800, 800)).toBeCloseTo(0.07, 12);
    expect(postMean(20, 380, 0.08 * 799, 799)).toBeLessThan(0.07);
    const spec: Record<number, [number, number, number]> = { 50: [0.89, 0.738, 0.602], 100: [0.934, 0.858, 0.707], 150: [0.96, 0.917, 0.789], 200: [0.975, 0.95, 0.851], 250: [0.985, 0.97, 0.895], 300: [0.99, 0.981, 0.927] };
    for (const [n, v] of Object.entries(spec)) {
      const r = _test.rowsAt(Number(n));
      expect([r.plaskie.chance, r.slabe.chance, r.mocne.chance].map((x) => Math.round(x * 1000) / 1000), `n = ${n}`).toEqual(v);
    }
  });
});

describe('lekcja 6.12: wzory i teksty', () => {
  it('wzory kroków: a, b i średnie liczone z danych (inną drogą)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const virt of [2, 20, 400, 1000]) {
      const { states, env } = runSteps(lesson, DEFAULT, { virt, n: 2000 }, ANSWERS);
      const f2 = formulasAt(idx('wirtualne'), states, env);
      expect(f2[0].result.value).toBeCloseTo(virt * 0.05, 9);
      expect(f2[2].result.value).toBeCloseTo(virt * 0.05 + 4, 9);
      expect(f2[3].result.value).toBeCloseTo(virt * 0.95 + 46, 9);
      const f5 = formulasAt(idx('zagluszanie'), states, env);
      expect(pctNum(f5[0].result.text)).toBeCloseTo(postMean(20, 380, 160, 2000), 4);
    }
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(formulasAt(idx('start'), states, env).map((f) => f.result.text)).toEqual(['5', '47', '9,62%']);
    expect(formulasAt(idx('kompromis'), states, env)[0].result.text).toBe('5,33%');
    expect(formulasAt(idx('trzy'), states, env).map((f) => f.result.text)).toEqual(['9,62%', '7,14%', '5,33%']);
    const table = lesson.view(states[idx('trzy') + 1], env).overlays![0];
    expect(table.kind === 'table' && table.rows.map((r) => r.cells.map((c) => c.text))).toEqual([
      ['9,62%', '3,26–18,88%', '0,890'],
      ['7,14%', '2,39–14,18%', '0,738'],
      ['5,33%', '3,45–7,59%', '0,602'],
    ]);
  });

  it('pokazane składniki dają pokazany wynik; działania w tekstach się zgadzają (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const V = [2, 5, 10, 20, 50, 100, 200, 400, 1000];
    const NS = [50, 100, 200, 500, 1000, 2000, 5000];
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, { virt: V[seed % V.length], n: NS[seed % NS.length] }, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const at = `ziarno ${seed}, krok ${step.id}`;
        for (const f of formulasAt(k, states, env)) {
          const d = decimals(f.result.text);
          expect(Math.abs(evalShown(f) - parseNumber(f.result.text)!), `${at}: ${f.result.label}`).toBeLessThanOrEqual(0.5 * 10 ** -d * 1.001 + 1e-12);
          found++;
        }
        found += expectArithmetic(plain(resolveText(step.what, states[k + 1], env)), `${at}, co robimy`);
        found += expectArithmetic(plain(resolveText(step.why, states[k + 1], env)), `${at}, po co`);
      });
    }
    for (const t of flattenTasks(lesson.tasks)) for (const text of [t.prompt, t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : [])]) found += expectArithmetic(plain(text), `zadanie ${t.id}`);
    const p = lesson.steps[idx('kompromis')].predict!;
    for (const text of [p.explanation, ...p.hints]) found += expectArithmetic(plain(text), 'predykcja');
    for (const w of lesson.sheet.words) found += expectArithmetic(plain(w.note ?? ''), 'ściąga');
    expect(found).toBeGreaterThan(150);
  });

  it('krok 6: liczba powtórzeń objętych przez Wilsona przeliczona własnym wzorem (3 ziarna); przebieg domyślny typowy', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const s = states[idx('ufnosc') + 1];
      const own = s.reps.filter((k) => {
        const [lo, hi] = wilsonOwn(k, 50);
        return lo <= 0.08 && 0.08 <= hi;
      }).length;
      const f = formulasAt(idx('ufnosc'), states, env)[0];
      expect(f.expr.map((t) => (typeof t === 'string' ? t : t.value))).toEqual([own, '/', 40]);
      expect(plain(resolveText(lesson.steps[idx('ufnosc')].what, s, env))).toContain(`Wilson objął prawdę w ${own} z nich`);
    }
    // kryterium wyboru ziarna: w przebiegu domyślnym liczba objętych powtórzeń równa oczekiwanej (40 × pokrycie)
    const s = runSteps(lesson, DEFAULT).states[idx('ufnosc') + 1];
    expect(_test.coveredCount(s)).toBe(Math.round(40 * _test.COVERAGE));
    expect(_test.COVERAGE).toBeGreaterThan(0.93);
    expect(_test.COVERAGE).toBeLessThan(0.96);
  });
});

// ───────────────────────────── predykcja, zadania, pułapki ─────────────────────────────

describe('lekcja 6.12: predykcja i zadania', () => {
  const task = (id: string) => flattenTasks(lesson.tasks).find((t) => t.id === id)!;

  it('predykcja kroku 3: 5,3 trafione; 8 i 6,5 dostają komentarz o wagach', () => {
    const p = lesson.steps[idx('kompromis')].predict!;
    const env = makeEnv(DEFAULT, {});
    expect(p.reveal(5.3, null, env).verdict).toBe('trafione');
    expect(p.reveal(5.3, null, env).truthText).toBe('5,33%');
    expect(plain(p.reveal(8, null, env).comment)).toContain('sam odsetek z danych');
    expect(plain(p.reveal(6.5, null, env).comment)).toContain('pół na pół');
    expect(p.reveal(6.5, null, env).verdict).toBe('daleko');
  });

  it('zadanie 1: 8,24% i 4,64%; pomyłki 10 i 7; wybór „przy słabym” (szanse 0,95 i 0,76)', () => {
    const a = task('6.12-z1a') as NumericTask;
    const b = task('6.12-z1b') as NumericTask;
    expect(a.answer).toBeCloseTo((25 * 0.04 + 6) / 85 * 100, 9);
    expect(b.answer).toBeCloseTo((20 + 6) / 560 * 100, 9);
    expect(gradeTask(a, '8,24').correct).toBe(true);
    expect(gradeTask(a, '8,24%').correct).toBe(true);
    expect(gradeTask(b, '4,64').correct).toBe(true);
    expect(gradeTask(a, '10').correct).toBe(false);
    expect(a.mistakes!.map((m) => Math.round(m.value * 1e9) / 1e9)).toEqual([10, 7]);
    const c = task('6.12-z1c') as ChoiceTask;
    expect(c.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['slabe']);
    for (const o of c.options) if (!o.correct) expect(o.why.startsWith('Kusi, bo')).toBe(true);
    expect(plain(c.options[0].why)).toContain('0,949');
    expect(plain(c.options[0].why)).toContain('0,757');
  });

  it('zadanie 2: na każdym ustawieniu suwaka „ok” tylko przy 300 sesjach; status prawdziwy', () => {
    const t = task('6.12-z2') as ManipulationTask;
    for (let n = 50; n <= 1000; n += 50) {
      const env = makeEnv(DEFAULT, { n });
      const r = t.check(t.demo.init(env), env);
      expect(r.ok, `n = ${n}`).toBe(n === 300);
      const ch = _test.rowsAt(n).mocne.chance;
      expect(plain(r.status)).toContain(`szansa ${ch.toFixed(3).replace('.', ',')}`);
      expect(plain(r.status).includes('mniej niż 90%')).toBe(ch < 0.9);
    }
    expect(plain(t.explanation)).toContain('100 sesji');
    expect(plain(t.explanation)).toContain('150 sesji');
  });

  it('zadania 3 i 4: błędne zdania s3 i s4; 4,5% z pomyłkami 3 i 9', () => {
    const z3 = task('6.12-z3') as FindErrorTask;
    expect(z3.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
    expect(plain(z3.segments[1].text)).toContain('3,3–18,9%');
    expect(plain(z3.segments[3].text)).toContain('3,2–18,8%');
    const z4 = task('6.12-z4') as NumericTask;
    expect(z4.answer).toBeCloseTo(4.5, 12);
    expect(gradeTask(z4, '4,5').correct).toBe(true);
    expect(z4.mistakes!.map((m) => m.value)).toEqual(expect.arrayContaining([3, 9]));
  });

  it('pułapki: mocne osiąga 7% przy 800 sesjach; szansa spada od 0,767 do 0,567 przy 2 → 1 000 wirtualnych sesji', () => {
    expect(trapTest.meanAt('mocne', 800)).toBeCloseTo(0.07, 12);
    expect(trapTest.meanAt('plaskie', 100)).toBeGreaterThan(trapTest.meanAt('mocne', 2000));
    expect(trapTest.T2_FROM).toBeCloseTo(0.767, 3);
    expect(trapTest.T2_TO).toBeCloseTo(0.567, 3);
    let prev = 1;
    for (const v of [2, 5, 10, 20, 50, 100, 200, 400, 1000]) {
      const c = trapTest.t2Sum(v).chance;
      expect(c).toBeLessThan(prev);
      prev = c;
    }
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('lekcja 6.12: scena', () => {
  it('podpisy bez nachodzenia i wychodzenia poza kadr: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const variants: Params[] = [{}, { virt: 2, n: 50 }, { virt: 1000, n: 5000 }, { virt: 20, n: 100 }];
    for (const seed of [DEFAULT, 2]) {
      for (const params of variants) {
        for (const answers of [ANSWERS, { [PREDICT_MIX]: 0 }, { [PREDICT_MIX]: 15 }]) {
          const { views } = runSteps(lesson, seed, params, answers);
          views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${JSON.stringify(params)}, pozycja ${i}`)).toEqual([]));
        }
      }
    }
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
    const sbVariants: Params[] = [
      {},
      { pmean: 0.005, virt: 2, truth: 0, n: 10, thr: 0, level: '0.8', dane: 'los' },
      { pmean: 0.3, virt: 2000, truth: 0.2, n: 5000, thr: 0.2, level: '0.9' },
      { pmean: 0.3, virt: 2, truth: 0.2, n: 10, thr: 0.2, dane: 'los' },
      { pmean: 0.005, virt: 2000, truth: 0, n: 5000, thr: 0 },
    ];
    for (const extra of sbVariants) {
      for (const seed of [DEFAULT, 2, 12345]) {
        const env = makeEnv(seed, extra);
        const st = sandbox.init(env);
        check(sandbox.view(st, env), AREA.piaskownica, `piaskownica ${JSON.stringify(extra)}, ziarno ${seed}`);
        for (const r of sandbox.readouts!(st, env)) expect(r.text).not.toMatch(/NaN|Infinity|undefined/);
      }
    }
    for (const t of traps) {
      for (const p of t.demo!.params) {
        for (const value of p.values ?? []) {
          const env = makeEnv(DEFAULT, { [p.id]: value });
          check(t.demo!.view(t.demo!.init(env), env), AREA.pulapki, `pułapka ${t.id}, ${p.id} = ${String(value)}`);
        }
      }
    }
    const m = flattenTasks(lesson.tasks).find((t) => t.kind === 'manipulacja') as ManipulationTask;
    for (let n = 50; n <= 1000; n += 50) {
      const env = makeEnv(DEFAULT, { n });
      check(m.demo.view(m.demo.init(env), env), AREA.zadania, `zadanie 2, n = ${n}`);
    }
  });

  it('animacja kroku 1: t = 0 to obraz przed krokiem, t = 1 po kroku; ciągłość aktorów; klatka poniżej 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `krok ${step.id}: ms na klatkę`).toBeLessThan(8);
    });
    // w połowie animacji zapalona jest połowa taśmy, a liczniki pokazują a i b dla zapalonych sesji
    const mid = _test.tapeFrame(states[0], states[1], 0.5, env);
    const tape = mid.actors.find((a) => a.id === 'tasma');
    expect(tape?.kind === 'blocks' && tape.items.filter((b) => b.color !== 'neutral').length).toBe(25);
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('lekcja 6.12: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; trzy nowe terminy z nazwą angielską', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((step, k) => {
      texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
      for (const f of formulasAt(k, states, env)) if (f.note) texts.push(f.note);
      if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
    }
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    const all = texts.join('\n');
    expect(all).toContain('[[przekonanie wstępne]] (prior)');
    expect(all).toContain('[[przekonanie zaktualizowane]] (posterior)');
    expect(all).toContain('[[przedział wiarygodności]] (credible interval)');
    for (const id of ['przekonanie wstępne', 'przekonanie zaktualizowane', 'przedział wiarygodności']) expect(findTerm(id)?.lessons).toContain('6.12');
  });
});

describe('lekcja 6.12 — poprawki po recenzji', () => {
  const ix = (id: string) => lesson.steps.findIndex((s) => s.id === id);
  it('krok 2 nie zdradza wyniku predykcji kroku 3; krok 5 nie mówi „nad 8%”; krok 7 bez „rozrzutu”', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const why2 = richToPlain(resolveText(lesson.steps[ix('wirtualne')].why, states[ix('wirtualne') + 1], env));
    expect(why2).not.toContain('5,33');
    for (const nBig of [100, 500, 2000]) {
      const st = { ...states[ix('zagluszanie') + 1], nBig } as State;
      const what5 = richToPlain(resolveText(lesson.steps[ix('zagluszanie')].what, st, env));
      expect(what5).not.toContain('nad 8%');
      expect(what5).toContain('tym bliżej 8%');
    }
    const f7 = lesson.steps[ix('odpowiedz')].formulas!(states[ix('odpowiedz') + 1], env);
    for (const f of f7) expect(f.result.label).toMatch(/^różnica odpowiedzi/);
  });

  it('pułapka 1 podaje zaniżoną średnią przy 200 sesjach; podpowiedź 2 zadania z2 nie rozstrzyga', () => {
    expect(traps[0].body).toContain('przy 200 sesjach mocne przekonanie podaje średnio 6,0%, choć dane mówią 8%');
    expect(traps[0].body).not.toContain('prawie jak stary build');
    const manip = flattenTasks(lesson.tasks).find((t) => t.kind === 'manipulacja') as ManipulationTask;
    expect(manip.hints[1]).toContain('przy 200 sesjach wynosi 0,851');
    expect(manip.hints[1]).not.toContain('250');
  });
});
