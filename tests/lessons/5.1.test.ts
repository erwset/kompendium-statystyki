/**
 * Lekcja 5.1 „Z czego właściwie liczysz?” — testy szczegółowe.
 *
 *   1. Kontrole ogólne (describeLesson).
 *   2. Surowe dane stanu z generatora Stacji: liczby ze specyfikacji, niezależne od ziarna.
 *   3. Wartości we wzorach i odczytach przeliczone wprost z surowych tablic (bez model.ts).
 *   4. „Pokazane składniki dają pokazany wynik” (ziarna 1–20) i działania w tekstach.
 *   5. Klucze zadań, predykcje, twierdzenia zależne od losowania (wiele ziaren), skrajne ustawienia.
 *   6. Animacje, podpisy w kadrze, odnośniki do słownika, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, MethodTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_MISSING, type State } from '../../src/lessons/5.1/lesson';
import { Rng } from '../../src/stats/rng';
import { CRASH_CHANCE, HARDWARE_SHARES, generateSessions } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS3 = [DEFAULT, 2, 12345];
const env0 = (seed: number, params: Params = {}, answers: Record<string, unknown> = {}) => makeEnv(seed, params, answers);

// ───────────────────────────── niezależne przeliczenie ─────────────────────────────

/** Liczenie wprost z tablic stanu: filtrowanie zwykłych pętli, bez funkcji lekcji. */
function recount(s: { hardware: ArrayLike<number>; crash: ArrayLike<number>; old: ArrayLike<number> }) {
  const idx = Array.from({ length: s.hardware.length }, (_, i) => i);
  const crashes = idx.filter((i) => s.crash[i] === 1);
  const missing = idx.filter((i) => s.old[i] === 1);
  const real = idx.filter((i) => s.old[i] === 0);
  return {
    pop: idx.length,
    popCrash: crashes.length,
    old: missing.length,
    oldCrash: missing.filter((i) => s.crash[i] === 1).length,
    real: real.length,
    realCrash: real.filter((i) => s.crash[i] === 1).length,
    oldByHw: [0, 1, 2].map((h) => missing.filter((i) => s.hardware[i] === h).length),
    real_: real,
  };
}

const shown = (t: string): number => parseNumber(t)!;

/** Wartość wzoru z liczb NA EKRANIE (+ − × / i nawiasy). Procent czytany jako ułamek. */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  const atom = (): number => {
    const t = toks[k++];
    if (t === '(') {
      const v = sum();
      k++;
      return v;
    }
    return typeof t === 'string' ? Number(t) : shown(t.text);
  };
  const prod = (): number => {
    let v = atom();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * atom() : v / atom();
    return v;
  };
  const sum = (): number => {
    let v = prod();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + prod() : v - prod();
    return v;
  };
  return sum();
}

const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
function expectShownArithmetic(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  const r = f.result.text;
  const unit = r.trim().endsWith('%') ? 0.01 : 1;
  const d = decimals(r);
  expect(Math.abs(Math.round((v / unit) * 10 ** d) / 10 ** d - shown(r) / unit), `${where}: ${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${r}`).toBeLessThan(1e-9);
}

function stepFormulas(seed: number): Array<{ id: string; state: State; formulas: LiveFormula[] }> {
  const { states, env } = runSteps(lesson, seed);
  return lesson.steps.map((st, k) => ({ id: st.id, state: states[k + 1] as State, formulas: st.formulas?.(states[k + 1], env) ?? [] }));
}

const find = (fs: LiveFormula[], label: RegExp): LiveFormula => {
  const f = fs.find((x) => label.test(x.result.label));
  expect(f, `brak wzoru ${String(label)}`).toBeDefined();
  return f!;
};

// ───────────────────────────── 2. dane ─────────────────────────────

describe('5.1: dane dnia', () => {
  it('liczby ze specyfikacji nie zależą od ziarna', () => {
    for (const seed of SEEDS3) {
      const s = runSteps(lesson, seed).states[0] as State;
      const c = recount(s);
      expect([c.pop, c.popCrash, c.old, c.oldCrash, c.real, c.realCrash]).toEqual([10000, 1515, 1450, 333, 8550, 1182]);
      expect(c.oldByHw).toEqual([1000, 450, 0]);
      // generator Stacji wprost (strumień 1): ten sam sprzęt i te same awarie
      const g = generateSessions({ sessions: 10000, mode: 'exact', hardwareShares: HARDWARE_SHARES, crashChance: CRASH_CHANCE }, new Rng(seed, 1));
      expect(Array.from(s.hardware)).toEqual(Array.from(g.hardware));
      expect(Array.from(s.crash)).toEqual(Array.from(g.crash));
    }
  });

  it('ziarno zmienia, które sesje brakują', () => {
    const a = runSteps(lesson, 2).states[0] as State;
    const b = runSteps(lesson, 3).states[0] as State;
    expect(Array.from(a.old)).not.toEqual(Array.from(b.old));
  });
});

// ───────────────────────────── 3. wzory z surowych danych ─────────────────────────────

describe('5.1: wzory przeliczone z surowych tablic', () => {
  it(
    'kroki na trzech ziarnach',
    () => {
      for (const seed of SEEDS3) {
        const steps = stepFormulas(seed);
        const at = (id: string) => steps.find((x) => x.id === id)!;
        const c = recount(at('populacja').state);
        expect(find(at('populacja').formulas, /odsetek awarii w Stacji/).result.value).toBeCloseTo(c.popCrash / c.pop, 12);
        expect(find(at('operat').formulas, /sesje w tabeli/).result.value).toBe(c.real);
        expect(find(at('braki').formulas, /wśród brakujących/).result.value).toBeCloseTo(c.oldCrash / c.old, 12);
        expect(find(at('braki').formulas, /w tabeli/).result.value).toBeCloseTo(c.realCrash / c.real, 12);
        expect(find(at('boty').formulas, /całej tabeli/).result.value).toBeCloseTo(c.realCrash / (c.real + 250), 12);
        expect(find(at('spis').formulas, /rozjazd/).result.text).toBe('−1,72');
        expect(find(at('filtr').formulas, /rozjazd/).result.text).toBe('−1,33');
        expect(find(at('odpowiedz').formulas, /Stacji/).result.text).toBe('15,15%');
        // próba: awarie wśród wylosowanych wierszy tabeli (wiersz ≥ liczby sesji graczy to bot)
        const s = at('proba').state;
        const k = Array.from(s.sample!).filter((r) => r < c.real && s.crash[c.real_[r]] === 1).length;
        expect(new Set(s.sample!).size).toBe(500);
        expect(Math.max(...s.sample!)).toBeLessThan(c.real + 250);
        expect(find(at('proba').formulas, /w próbie/).result.value).toBeCloseTo(k / 500, 12);
        expect(s.repeats!.length).toBe(20);
      }
    },
    LESSON_TEST_TIMEOUT,
  );

  it('kluczowe odsetki co do cyfry', () => {
    const steps = stepFormulas(DEFAULT);
    const r = (id: string, re: RegExp) => find(steps.find((x) => x.id === id)!.formulas, re).result.text;
    expect(r('populacja', /Stacji/)).toBe('15,15%');
    expect(r('braki', /brakujących/)).toBe('22,97%');
    expect(r('braki', /w tabeli/)).toBe('13,82%');
    expect(r('boty', /całej tabeli/)).toBe('13,43%');
    expect(r('filtr', /bez botów/)).toBe('13,82%');
  });

  it('piaskownica: odczyty z surowych danych, także przy skrajnych ustawieniach', () => {
    const sb = lesson.sandbox as Demo<any>;
    for (const p of [{}, { old0: 1, old1: 1, old2: 1 }, { old0: 0, old1: 0, old2: 0, bots: 0 }, { filter: true, n: 0 }, { old0: 1, old1: 1, old2: 1, filter: true }] as Params[]) {
      const env = env0(DEFAULT, { ...defaultParams(sb.params), ...p });
      const s = sb.init(env);
      const c = recount(s);
      const bots = s.filter ? 0 : s.bots;
      const ro = sb.readouts!(s, env);
      const op = ro.find((x) => /w operacie/.test(x.label))!;
      if (c.real + bots > 0) expect(op.value).toBeCloseTo(c.realCrash / (c.real + bots), 12);
      else expect(op.text).toMatch(/pusta/);
      for (const r of ro) expect(r.text).not.toMatch(/NaN|Infinity|undefined/);
      sb.formulas!(s, env).forEach((f, i) => expectShownArithmetic(f, `piaskownica ${JSON.stringify(p)}, wzór ${i}`));
      sb.view(s, env);
    }
  });

  it('piaskownica: równe udziały starego klienta — rozjazd prawie znika', () => {
    const sb = lesson.sandbox as Demo<any>;
    for (const share of [0.2, 0.4, 0.6]) {
      const env = env0(DEFAULT, { ...defaultParams(sb.params), old0: share, old1: share, old2: share, bots: 0 });
      const gap = sb.readouts!(sb.init(env), env).find((x) => /rozjazd/.test(x.label))!;
      expect(Math.abs(gap.value!)).toBeLessThan(0.1);
    }
  });

  it('pułapka 2: losowe braki dają odsetek bliski prawdy, braki na słabym sprzęcie — nie', () => {
    const demo = lesson.traps[1].demo!;
    for (const seed of [1, 2, 3, 4, 5, 12345]) {
      const val = (kogo: string) => demo.readouts!(demo.init(env0(seed, { kogo })), env0(seed)).find((x) => /tabeli bez botów/.test(x.label))!.value!;
      expect(Math.abs(val('losowe') - 0.1515)).toBeLessThan(0.006);
      expect(val('slaby')).toBeCloseTo(1182 / 8550, 12);
    }
  });

  it('pułapka 3: odsetek wierszy z awarią wyraźnie niższy niż sesji', () => {
    const demo = lesson.traps[2].demo!;
    for (const seed of [1, 2, 3, 12345]) {
      const s = demo.init(env0(seed, { po: 'wiersze' }));
      const rows = s.entries.reduce((a: number, b: number) => a + b, 0);
      let crashRows = 0;
      s.crash.forEach((c: number, i: number) => (crashRows += c ? s.entries[i] : 0));
      const ro = demo.readouts!(s, env0(seed));
      expect(ro.find((x) => /wierszy z awarią/.test(x.label))!.value).toBeCloseTo(crashRows / rows, 12);
      expect(crashRows / rows).toBeLessThan(1182 / 8550 - 0.04);
      expect(Math.abs(rows - 31836)).toBeLessThan(800); // „około 32 000” w tezie pułapki
    }
  });
});

// ───────────────────────────── 4. arytmetyka na ekranie ─────────────────────────────

describe('5.1: pokazane składniki dają pokazany wynik', () => {
  it(
    'wzory i teksty kroków, ziarna 1–20',
    () => {
      for (let seed = 1; seed <= 20; seed++) {
        const { states, env } = runSteps(lesson, seed);
        lesson.steps.forEach((st, k) => {
          const s = states[k + 1];
          (st.formulas?.(s, env) ?? []).forEach((f, i) => expectShownArithmetic(f, `ziarno ${seed}, ${st.id}, wzór ${i}`));
          expectArithmetic(richToPlain(resolveText(st.what, s, env)), `ziarno ${seed}, ${st.id}: co robimy`);
          expectArithmetic(richToPlain(resolveText(st.why, s, env)), `ziarno ${seed}, ${st.id}: po co`);
        });
      }
    },
    LESSON_TEST_TIMEOUT,
  );

  it('teksty zadań i notatki wzorów', () => {
    const z2 = lesson.tasks[1] as NumericTask;
    expect(z2.solution.reduce((n, t) => n + expectArithmetic(richToPlain(t), 'z2'), 0)).toBeGreaterThanOrEqual(2);
    expect(expectArithmetic(richToPlain(z2.hints[2]), 'z2 podpowiedź 3')).toBeGreaterThanOrEqual(2);
  });
});

// ───────────────────────────── 5. zadania i predykcje ─────────────────────────────

describe('5.1: zadania i predykcje', () => {
  it('klucze ze specyfikacji', () => {
    const z1 = lesson.tasks[0] as MethodTask;
    expect(Object.fromEntries(z1.scenarios.map((s) => [s.id, s.correct]))).toEqual({ 1: 'B', 2: 'C', 3: 'D', 4: 'E', 5: 'A' });
    const z2 = lesson.tasks[1] as NumericTask;
    expect(z2.answer).toBeCloseTo((100 * 1182) / 8550, 10);
    expect(z2.answerText).toBe('13,82%');
    expect(gradeTask(z2, '13,82%').correct).toBe(true);
    expect(gradeTask(z2, '13,43').correct).toBe(false);
    expect(z2.mistakes![0].value).toBeCloseTo((100 * 1182) / 8800, 10);
  });

  it(
    'predykcja z kroku 3: „niższy” zawsze zgodny z danymi',
    () => {
      const p = lesson.steps.find((s) => s.id === 'braki')!.predict!;
      expect(p.id).toBe(PREDICT_MISSING);
      for (const seed of [1, 2, 12345]) {
        const { states, env } = runSteps(lesson, seed);
        const s = states[3];
        expect(p.reveal('nizszy', s, env).verdict).toBe('trafione');
        expect(gradePredict(p, 'nizszy', s, env).verdict).toBe('Trafione');
        expect(p.reveal('taki-sam', s, env).verdict).toBe('daleko');
        expect(p.reveal('nizszy', s, env).truthText).toContain('13,82%');
      }
    },
    LESSON_TEST_TIMEOUT,
  );

  it('zadanie 3: próba 5 000 wierszy zawsze bliżej tabeli niż Stacji; ocena typów', () => {
    const z3 = lesson.tasks[2] as PredictTask;
    for (let seed = 1; seed <= 12; seed++) {
      const env = env0(seed);
      const s = z3.demo!.init(env);
      const big = s.big.k / s.big.n;
      expect(Math.abs(big - 1182 / 8800)).toBeLessThan(Math.abs(big - 0.1515));
      expect(Math.abs(big - 1182 / 8800)).toBeLessThan(0.012); // ok. 3,5 błędu standardowego
      expect(z3.reveal(13.4, s, env).verdict).toBe('trafione');
      expect(z3.reveal(15, s, env).verdict).not.toBe('trafione');
      expect(z3.reveal(15, s, env).comment).toMatch(/Zbliża do tabeli/);
      // typ bliżej Stacji niż tabeli (między 14,29 a 14,63) to nazwana pomyłka: zawsze „daleko”
      expect(z3.reveal(14.5, s, env).verdict).toBe('daleko');
    }
  });

  it('te same dane: mała próba w zadaniu 3 i akcja piaskownicy = krok 6 (ziarna domyślne i 2)', () => {
    const z3 = lesson.tasks[2] as PredictTask;
    const k = lesson.steps.findIndex((s) => s.id === 'proba');
    for (const seed of [DEFAULT, 2]) {
      const { states } = runSteps(lesson, seed);
      const s = states[k + 1] as State;
      const ks = lesson.steps.findIndex((x) => x.id === 'spis');
      expect(richToPlain(resolveText(lesson.steps[ks].what, states[ks + 1], env0(seed)))).toMatch(/punkt(u|y|ów)? procentow(ego|e|ych|y)\./);
      expect(richToPlain(resolveText(lesson.steps[k].why, s, env0(seed)))).toMatch(/punkt(u|y|ów)? procentow/);
      const c = recount(s);
      const kStep = Array.from(s.sample!).filter((r) => r < c.real && s.crash[c.real_[r]] === 1).length;
      const zs = z3.demo!.init(env0(seed));
      expect(zs.small.k).toBe(kStep);
      expect(z3.reveal(13.4, zs, env0(seed)).comment).toContain(`z kroku ${k + 1} dała`);
      const sb = lesson.sandbox;
      const env = env0(seed, defaultParams(sb.params));
      const gen = sb.actions![0].run(sb.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      expect((r.value as { repeats: number[] }).repeats).toEqual(s.repeats);
    }
  });

  it(
    'krok 6: wyniki prób krążą wokół tabeli; tekst „Po co” zgodny z losowaniem',
    () => {
      for (let seed = 1; seed <= 30; seed++) {
        const { states, env } = runSteps(lesson, seed);
        const k = lesson.steps.findIndex((s) => s.id === 'proba');
        const s = states[k + 1] as State;
        const c = recount(s);
        const mean = s.repeats!.reduce((a, b) => a + b, 0) / (500 * s.repeats!.length);
        const table = c.realCrash / (c.real + 250);
        expect(Math.abs(mean - table)).toBeLessThan(Math.abs(mean - 0.1515));
        const why = richToPlain(resolveText(lesson.steps[k].why, s, env));
        const rate = Array.from(s.sample!).filter((r) => r < c.real && s.crash[c.real_[r]] === 1).length / 500;
        if (Math.abs(rate - table) <= Math.abs(rate - 0.1515)) expect(why).toContain('też leży bliżej wyniku tabeli');
        else expect(why).toContain('zbieg okoliczności');
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── 6. obraz, słownik, przebieg domyślny ─────────────────────────────

const demoView = (demo: Demo<any>, params: Params, answers: Record<string, unknown> = {}, seed = DEFAULT): SceneSpec => {
  const env = env0(seed, { ...defaultParams(demo.params), ...params }, answers);
  return demo.view(demo.init(env), env);
};

describe('5.1: obraz', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku, bez migania aktorów', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((st, k) => {
      if (!st.animate) return;
      expect(st.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(st.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('klatka animacji liczy się szybko', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((st, k) => {
      if (!st.animate) return;
      st.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (let i = 0; i < 10; i++) st.animate.frame(states[k], states[k + 1], 0.3 + i * 0.03, env);
      expect((performance.now() - t0) / 10, st.id).toBeLessThan(8);
    });
  });

  it('podpisy w kadrze i bez nachodzenia', () => {
    const problems: string[] = [];
    for (const seed of [DEFAULT, 2]) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((st, k) => {
        if (st.animate) for (const t of [0.3, 0.7]) problems.push(...labelProblems(st.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${st.id} t=${t}`));
      });
    }
    const sb = lesson.sandbox as Demo<any>;
    for (const p of [{}, { n: 0 }, { n: 5000, bots: 1000 }, { filter: true }] as Params[]) problems.push(...labelProblems(demoView(sb, p), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(p)}`));
    const variants: Params[][] = [[{ tryb: 'spis' }, { tryb: 'proba', filtr: true }], [{ kogo: 'slaby' }, { kogo: 'losowe' }], [{ po: 'wiersze' }, { po: 'sesje' }]];
    lesson.traps.forEach((tr, i) => variants[i].forEach((p) => problems.push(...labelProblems(demoView(tr.demo!, p), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${tr.id}`))));
    const z3 = lesson.tasks[2] as PredictTask;
    problems.push(...labelProblems(demoView(z3.demo!, {}, { [z3.id]: 13.4 }), AREA.zadania.W, AREA.zadania.H, 'zadanie 3'));
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const texts: string[] = [];
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((st, k) => texts.push(String(resolveText(st.what, states[k + 1], env)), String(resolveText(st.why, states[k + 1], env))));
    lesson.traps.forEach((t) => texts.push(t.body, t.claim, t.watch ?? ''));
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    for (const id of ['populacja', 'operat', 'niedopokrycie', 'nadpokrycie', 'spis pełny']) expect(findTerm(id)?.lessons).toContain('5.1');
  });

  it('przebieg domyślny: próba leży przy wyniku tabeli', () => {
    const { states } = runSteps(lesson, DEFAULT);
    const s = states[lesson.steps.findIndex((x) => x.id === 'proba') + 1] as State;
    const c = recount(s);
    const rate = Array.from(s.sample!).filter((r) => r < c.real && s.crash[c.real_[r]] === 1).length / 500;
    const table = 1182 / 8800;
    expect(Math.abs(rate - table)).toBeLessThan(0.006);
    expect(Math.abs(rate - table)).toBeGreaterThan(0.001); // widać, że próba to nie spis
    const reps = s.repeats!.map((k) => k / 500);
    expect(Math.min(...reps)).toBeLessThan(table);
    expect(Math.max(...reps)).toBeGreaterThan(table);
  });
});
