/**
 * Lekcja 2.2 „Czy dwa awatary wystartują razem?” — testy szczegółowe (poza testem dymnym z describeLesson).
 * Wartości przeliczane niezależnie od model.ts: pary wypisywane wprost ze stref SPAWN_POINTS, losowanie
 * zliczane z surowych par w stanie.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, Lesson, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_COUNT, PREDICT_SAME, type State } from '../../src/lessons/2.2/lesson';
import { SHEET_ZONES } from '../../src/lessons/2.2/sheet';
import { SPAWN_POINTS, ZONES } from '../../src/world';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, lessonDemos, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson as Lesson);

const L = lesson as Lesson<State>;
const SEED = L.defaultSeed!;
const stepOf = (id: string) => L.steps.find((s) => s.id === id)!;
const formulaText = (f: LiveFormula): string => `${f.result.label} = ${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const findValue = (fs: LiveFormula[], label: string): number => fs.find((f) => f.result.label === label)!.result.value;

// ───────────────────────────── niezależne przeliczenie ─────────────────────────────

/** Strefy punktów: wprost z SPAWN_POINTS albo z dopisanymi punktami Holu. */
const ZONES6 = SPAWN_POINTS.map((p) => p.zone as string);
const withHol = (n: number): string[] => [...Array(n).fill('hol'), ...ZONES6.filter((z) => z !== 'hol')];

function brute(zones: string[], pred: (za: string, zb: string, a: number, b: number) => boolean, occupied = false): [number, number] {
  let all = 0;
  let match = 0;
  zones.forEach((za, a) =>
    zones.forEach((zb, b) => {
      if (occupied && a === b) return;
      all++;
      if (pred(za, zb, a, b)) match++;
    }),
  );
  return [match, all];
}
const same = (za: string, zb: string) => za === zb;

describe('2.2: rachunek przez wypisanie (bez model.ts)', () => {
  it('liczby kontrolne ze specyfikacji', () => {
    expect(brute(ZONES6, () => true)).toEqual([36, 36]);
    expect(brute(ZONES6, (za) => za === 'hol')).toEqual([12, 36]);
    expect(brute(ZONES6, same)).toEqual([8, 36]);
    expect(brute(ZONES6, (za, zb) => za === 'hol' || zb === 'hol')).toEqual([20, 36]);
    expect(brute(ZONES6, (za) => za === 'tunel')).toEqual([0, 36]);
    expect(brute(ZONES6, same, true)).toEqual([2, 30]);
    const spec = [0.2, 0.222, 0.265, 0.313, 0.358, 0.4, 0.438, 0.472];
    for (let n = 1; n <= 8; n++) {
      const [m, a] = brute(withHol(n), same);
      expect([m, a]).toEqual([n * n + 4, (n + 4) ** 2]);
      expect(Math.round((m / a) * 1000) / 1000).toBe(spec[n - 1]);
    }
  });

  it('wzory kroków dają te same liczby', () => {
    const { env, states } = runSteps(L, SEED);
    const at = (id: string) => stepOf(id).formulas!(states[L.steps.indexOf(stepOf(id)) + 1], env);
    expect(findValue(at('siatka'), 'liczba wyników')).toBe(36);
    expect(findValue(at('zdarzenie'), 'pasujące wyniki')).toBe(12);
    expect(findValue(at('zdarzenie'), 'szansa „A w strefie Tunel”')).toBe(0);
    expect(findValue(at('zdarzenie'), 'szansa „A gdziekolwiek”')).toBe(1);
    expect(findValue(at('ta-sama'), 'szansa tej samej strefy')).toBeCloseTo(8 / 36, 12);
    expect(findValue(at('strefy'), 'szansa, gdyby pary stref były równie możliwe')).toBeCloseTo(5 / 25, 12);
  });

  it('piaskownica: pasujące / wszystkie dla każdego zdarzenia, liczby punktów w Holu i zajętości', () => {
    const preds: Record<string, (za: string, zb: string, a: number, b: number) => boolean> = {
      'ta-sama': same,
      'hol-jeden': (za, zb) => za === 'hol' || zb === 'hol',
      'hol-arena': (za, zb) => za === 'hol' && zb === 'arena',
      rozne: (_za, _zb, a, b) => a !== b,
      tunel: (za) => za === 'tunel',
    };
    for (const [ev, pred] of Object.entries(preds)) {
      for (const n of [1, 2, 5, 8]) {
        for (const occ of [false, true]) {
          const env = makeEnv(SEED, { ...defaultParams(sandbox().params), zdarzenie: ev, hol: n, zajety: occ });
          const s = sandbox().init(env);
          const r = sandbox().readouts!(s, env);
          const [m, a] = brute(withHol(n), pred, occ);
          expect([r[1].value, r[0].value], `${ev}, n = ${n}, zajęty = ${occ}`).toEqual([m, a]);
        }
      }
    }
  });
});

function sandbox(): Demo<any> {
  return L.sandbox;
}

// ───────────────────────────── losowanie (krok 7) ─────────────────────────────

/** Zliczenie par w tej samej strefie wprost z surowych indeksów punktów w stanie. */
function simSame(sim: Uint8Array): number {
  let k = 0;
  for (let i = 0; i < sim.length; i += 2) if (ZONES6[sim[i]] === ZONES6[sim[i + 1]]) k++;
  return k;
}

describe('2.2: losowanie sprawdzające', () => {
  it('wzór częstości = przeliczenie z surowych par (ziarna 1, 2, 12345)', () => {
    for (const seed of [1, 2, 12345]) {
      const { env, states } = runSteps(L, seed);
      const last = states[states.length - 1];
      expect(last.sim!.length).toBe(7200);
      const k = simSame(last.sim!);
      const fs = stepOf('losowanie').formulas!(last, env);
      expect(fs[0].expr[0]).toMatchObject({ value: k });
      expect(fs[0].result.value).toBeCloseTo(k / 3600, 12);
      expect(richToPlain(resolveText(stepOf('losowanie').what, last, env))).toContain(`wyszło ${k}`);
    }
  });

  it('na 200 ziarnach częstość mieści się w 0,222 ± 0,03, a średnia liczba par jest blisko 800', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const step = stepOf('losowanie');
    let sum = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const env = makeEnv(seed, {});
      const k = simSame(step.apply({ phase: 'strefy', sim: null }, env).sim!);
      expect(Math.abs(k / 3600 - 8 / 36), `ziarno ${seed}`).toBeLessThan(0.03);
      sum += k;
    }
    // średnia z 200 przebiegów: błąd standardowy ok. 24,9 / √200 ≈ 1,8
    expect(Math.abs(sum / 200 - 800)).toBeLessThan(6);
  });

  it('przebieg domyślny: liczba par typowa (w jednym typowym rozrzucie), ale nie równa oczekiwanej', () => {
    const { states } = runSteps(L, SEED);
    const k = simSame(states[states.length - 1].sim!);
    expect(Math.abs(k - 800)).toBeLessThanOrEqual(15);
    expect(k).not.toBe(800);
  });
});

// ───────────────────────────── arytmetyka i teksty ─────────────────────────────

function allTexts(seed: number): string[] {
  const { env, states } = runSteps(L, seed);
  const out: string[] = [resolveText(L.question, states[0], env)];
  L.steps.forEach((step, k) => {
    const s = states[k + 1];
    out.push(resolveText(step.what, s, env), resolveText(step.why, s, env));
    if (step.animate?.lead) out.push(resolveText(step.animate.lead, states[k], env));
    for (const f of step.formulas?.(s, env) ?? []) out.push(formulaText(f), f.note ?? '');
    if (step.predict) {
      const p = step.predict;
      out.push(p.prompt, ...p.hints, p.explanation);
      for (const a of [p.samples.correct, p.samples.wrong, 12, 21, 30, 17, 20, 50]) out.push(p.reveal(a, s, env).comment);
    }
  });
  for (const t of L.traps) out.push(t.claim, t.body, t.watch ?? '');
  for (const t of flattenTasks(L.tasks)) {
    out.push(t.prompt, ...t.hints, t.explanation);
    if (t.kind === 'liczbowe') out.push(...t.solution, t.answerText, ...(t.mistakes ?? []).map((m) => m.message));
    if (t.kind === 'znajdz-blad') out.push(t.correctReasoning, ...t.segments.map((g) => `${g.text} ${g.why}`));
  }
  for (const w of L.sheet.words) out.push(w.formula, w.note ?? '');
  for (const c of [...L.sheet.python, ...L.sheet.sql]) out.push(c.note ?? '');
  for (const { demo } of lessonDemos(L)) {
    for (const v of demoVariants(demo)) {
      const e = makeEnv(seed, v.params);
      const st = demo.init(e);
      for (const f of demo.formulas?.(st, e) ?? []) out.push(formulaText(f));
      for (const r of demo.readouts?.(st, e) ?? []) out.push(r.text);
      const sc = demo.view(st, e);
      for (const a of sc.actors) if (a.kind === 'labels') out.push(...a.items.map((l) => l.text));
    }
  }
  return out.map(richToPlain);
}

describe('2.2: teksty', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) for (const t of allTexts(seed)) found += expectArithmetic(t, `ziarno ${seed}`);
    expect(found).toBeGreaterThan(200);
  });

  it('odnośniki [[…]] trafiają w słownik; odmiana bez „1 razy” i bez NaN', () => {
    for (const t of allTexts(SEED)) expect(t).not.toMatch(/\b1 razy\b|NaN|undefined/);
    const { env, states } = runSteps(L, SEED);
    const raw = L.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]);
    raw.push(...L.traps.map((t) => t.body), ...flattenTasks(L.tasks).map((t) => t.explanation));
    for (const t of raw) for (const m of t.matchAll(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('zdania zależne od losowania mają warianty i są prawdziwe na ziarnach 2 i 12345', () => {
    for (const seed of [2, 12345, SEED]) {
      const { env, states } = runSteps(L, seed);
      const last = states[states.length - 1];
      const k = simSame(last.sim!);
      const why = richToPlain(resolveText(stepOf('losowanie').why, last, env));
      const within = Math.abs(k - 800) <= Math.sqrt(3600 * (2 / 9) * (7 / 9));
      expect(why.includes('mieści się w typowym rozrzucie'), `ziarno ${seed}, k = ${k}`).toBe(within);
    }
  });

  it('kod w ściądze używa stref punktów z lekcji', () => {
    expect(SHEET_ZONES).toEqual(ZONES6.map((z) => ZONES.find((q) => q.id === z)!.name));
    const code = L.sheet.python[0].code;
    expect(code).toContain(`[${SHEET_ZONES.map((z) => `"${z}"`).join(', ')}]`);
    for (const c of L.sheet.sql) expect(c.code).toMatch(/`projekt\.stacja\.(punkty_startowe|sesje)`/);
  });
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

describe('2.2: predykcje i zadania', () => {
  const tasks = flattenTasks(L.tasks);
  const task = <T>(id: string) => tasks.find((t) => t.id === id) as T;

  it('predykcje w krokach: prawda 36 wyników i 8 / 36; typowe pomyłki nie są trafione', () => {
    const { env, states } = runSteps(L, SEED);
    const count = stepOf('siatka').predict!;
    const sameP = stepOf('ta-sama').predict!;
    expect(count.id).toBe(PREDICT_COUNT);
    expect(sameP.id).toBe(PREDICT_SAME);
    expect(gradePredict(count, 36, states[2], env).verdictKind).toBe('trafione');
    for (const g of [12, 21, 30]) expect(gradePredict(count, g, states[2], env).verdictKind).not.toBe('trafione');
    expect(gradePredict(sameP, 22, states[5], env).verdictKind).toBe('trafione');
    for (const g of [17, 20]) expect(gradePredict(sameP, g, states[5], env).verdictKind).not.toBe('trafione');
  });

  it('klucze zadań liczbowych i znane pomyłki', () => {
    const z1 = task<NumericTask>('2.2-z1');
    const z2 = task<NumericTask>('2.2-z2');
    expect(z1.answer).toBeCloseTo(13 / 49, 12);
    expect(z2.answer).toBeCloseTo(12 / 216, 12);
    for (const v of ['13/49', '0,265', '26,5%']) expect(gradeTask(z1, v).correct, v).toBe(true);
    for (const v of ['1/5', '3/7', '7/49']) expect(gradeTask(z1, v).correct, v).toBe(false);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([1 / 5, 3 / 7, 7 / 49]);
    for (const v of ['12/216', '1/18', '0,056', '0,06', '6%']) expect(gradeTask(z2, v).correct, v).toBe(true);
    for (const v of ['1/36', '3/18']) expect(gradeTask(z2, v).correct, v).toBe(false);
  });

  it('manipulacja: zaliczone tylko przy 5 punktach w Holu; status prawdziwy przy każdym ustawieniu', () => {
    const z3 = task<ManipulationTask>('2.2-z3');
    for (let n = 1; n <= 8; n++) {
      const env = makeEnv(SEED, { ...defaultParams(z3.demo.params), hol: n });
      const r = gradeManipulation(z3, z3.demo.init(env), env);
      expect(r.ok, `n = ${n}`).toBe(n === 5);
      const [m, a] = brute(withHol(n), same);
      expect(richToPlain(r.status), `n = ${n}`).toContain(`${m} / ${a}`);
      expect(richToPlain(r.status).includes('nie przekracza'), `n = ${n}`).toBe(3 * m <= a);
    }
  });

  it('predykcja „punkt zajęty”: prawda 2 / 30, typ 22% nie jest trafiony', () => {
    const z5 = task<PredictTask>('2.2-z5');
    const env = makeEnv(SEED, defaultParams(z5.demo!.params));
    const st = z5.demo!.init(env);
    expect(gradePredict(z5, 7, st, env).verdictKind).toBe('trafione');
    expect(gradePredict(z5, 22, st, env).verdictKind).not.toBe('trafione');
    expect(gradePredict(z5, 7, st, env).truthText).toContain('6,7%');
  });

  it('znajdź błąd: błędne trzy pierwsze fragmenty, czwarty dobry', () => {
    const z4 = tasks.find((t) => t.kind === 'znajdz-blad')!;
    expect(z4.kind === 'znajdz-blad' && z4.segments.map((s) => s.isError)).toEqual([true, true, true, false]);
  });
});

// ───────────────────────────── scena i animacje ─────────────────────────────

describe('2.2: scena', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez znikających aktorów', () => {
    const { env, states, views } = runSteps(L, SEED);
    L.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env), step.id).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env), step.id).toEqual(views[k + 1]);
    });
    expect(animationContinuityProblems(L, SEED)).toEqual([]);
  });

  it('klatka animacji poniżej 8 ms', () => {
    const { env, states } = runSteps(L, SEED);
    L.steps.forEach((step, k) => {
      if (!step.animate) return;
      const t0 = performance.now();
      for (let i = 1; i <= 20; i++) step.animate.frame(states[k], states[k + 1], i / 21, env);
      expect((performance.now() - t0) / 20, step.id).toBeLessThan(8);
    });
  });

  it('podpisy bez nachodzenia i wyjścia poza kadr: kroki, klatki, piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    const { env, states, views } = runSteps(L, SEED);
    views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `pozycja ${i}`)));
    L.steps.forEach((step, k) => {
      if (step.animate) for (const t of [0.3, 0.6, 0.95]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id}, t = ${t}`));
    });
    const check = (demo: Demo<any>, area: { W: number; H: number }, where: string, params: Record<string, unknown>[]) => {
      for (const p of params) {
        const e = makeEnv(SEED, { ...defaultParams(demo.params), ...p } as never);
        let st = demo.init(e);
        problems.push(...labelProblems(demo.view(st, e) as SceneSpec, area.W, area.H, `${where} ${JSON.stringify(p)}`));
        for (const a of demo.actions ?? []) {
          const run = a.run(st, e);
          let r = run.next();
          while (!r.done) r = run.next();
          st = r.value;
          problems.push(...labelProblems(demo.view(st, e) as SceneSpec, area.W, area.H, `${where} ${JSON.stringify(p)} po akcji`));
        }
      }
    };
    const grid: Record<string, unknown>[] = [];
    for (let n = 1; n <= 8; n++) for (const zajety of [false, true]) grid.push({ hol: n, zajety });
    check(L.sandbox, AREA.piaskownica, 'piaskownica', grid);
    for (const t of L.traps) check(t.demo!, AREA.pulapki, `pułapka ${t.id}`, demoVariants(t.demo!).map((v) => v.params));
    for (const t of tasks()) if ('demo' in t && t.demo) check(t.demo, AREA.zadania, `zadanie ${t.id}`, t.kind === 'manipulacja' ? grid.filter((g) => !g.zajety) : demoVariants(t.demo).map((v) => v.params));
    expect(problems).toEqual([]);
  });
});

function tasks() {
  return flattenTasks(L.tasks);
}
