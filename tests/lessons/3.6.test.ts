/**
 * Lekcja 3.6 „Proces Poissona w czasie i przestrzeni” — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Odczyty przeliczone z surowych danych stanu własnym kodem (woksele, przerwy, wskaźniki).
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Liczby i klucze ze specyfikacji (przeliczone w Pythonie).
 *   5. Twierdzenia zależne od losowania, manipulacja na każdym ustawieniu, predykcje, animacje, podpisy, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { fmtFixed, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { Env, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Vec3 } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.6/lesson';
import { crowdDemo, daysDemo, traps } from '../../src/lessons/3.6/traps';
import { tasks, trioTaskState, type FitState } from '../../src/lessons/3.6/tasks';
import { sheet } from '../../src/lessons/3.6/sheet';
import { sandbox } from '../../src/lessons/3.6/sandbox';
import { numericMistake } from '../../src/engine/tasks';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const MIN: Vec3 = [-4, 0, -10];

// ───────────────────────────── własne przeliczenia ─────────────────────────────

/** Woksele 2 × 2 × 2 m od narożnika Areny, 7 × 3 × 3, punkt na tylnej ścianie — do ostatniego. */
function counts(pts: readonly Vec3[]): number[] {
  const out = new Array(63).fill(0);
  for (const p of pts) {
    const i = [0, 1, 2].map((k) => Math.min([7, 3, 3][k] - 1, Math.floor((p[k] - MIN[k]) / 2)));
    out[i[0] + 7 * (i[1] + 3 * i[2])]++;
  }
  return out;
}
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const dispersion = (xs: number[]): number => avg(xs.map((x) => (x - avg(xs)) ** 2)) / avg(xs);
function longest(times: number[]): number {
  const e = [0, ...times, 60];
  return Math.max(...e.slice(1).map((t, i) => t - e[i]));
}

const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
function at(id: string, seed: number, params: Params = {}) {
  const run = runSteps(lesson, seed, params);
  const k = stepIdx(id);
  const step = lesson.steps[k - 1];
  return {
    state: run.states[k] as State,
    env: run.env,
    formulas: step.formulas?.(run.states[k], run.env) ?? [],
    what: richToPlain(resolveText(step.what, run.states[k], run.env)),
    why: richToPlain(resolveText(step.why, run.states[k], run.env)),
  };
}
const byLabel = (fs: LiveFormula[], label: string): LiveFormula => {
  const f = fs.find((x) => x.result.label.startsWith(label));
  expect(f, `brak wzoru „${label}”`).toBeDefined();
  return f!;
};
const pl = (x: number, d: number): string => fmtFixed(x, d);

/** Wartość wzoru z LICZB NA EKRANIE: + − × /, „do potęgi”, nawiasy, „e do potęgi (”. */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  const sum = (): number => {
    let v = prod();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + prod() : v - prod();
    return v;
  };
  const prod = (): number => {
    let v = pow();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * pow() : v / pow();
    return v;
  };
  const pow = (): number => {
    let v = fac();
    while (toks[k] === 'do potęgi') {
      k++;
      v = v ** fac();
    }
    return v;
  };
  const fac = (): number => {
    const t = toks[k++];
    if (t === '−') return -fac();
    if (t === '(' || t === 'e do potęgi (') {
      const v = sum();
      expect(toks[k++]).toBe(')');
      return t === '(' ? v : Math.exp(v);
    }
    return typeof t === 'string' ? Number(t) : parseNumber(t.text)!;
  };
  const v = sum();
  expect(k, `wzór ${f.result.label}: nie wszystkie tokeny zużyte`).toBe(toks.length);
  return v;
}
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;
function expectShownGivesResult(f: LiveFormula, where: string): void {
  if (f.expr.length === 1) return;
  const d = decimals(f.result.text);
  expect(Math.round(evalShown(f) * 10 ** d * (1 + 1e-12)) / 10 ** d, `${where}: ${f.result.label}`).toBeCloseTo(parseNumber(f.result.text)!, 9);
}

// ───────────────────────────── 2. surowe dane ─────────────────────────────

describe('odczyty z surowych danych (inna droga niż model.ts)', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const s1 = at('czas', seed);
      const g = longest(s1.state.times);
      expect(Math.abs(byLabel(s1.formulas, 'najdłuższa przerwa').result.value - g)).toBeLessThan(0.011);
      expect(s1.what).toContain(`W tej minucie: ${s1.state.times.length} `);

      const s4 = at('woksele', seed);
      const c = counts(s4.state.pts);
      expect(c.reduce((a, b) => a + b, 0)).toBe(60);
      const empty = c.filter((x) => x === 0).length;
      const hot = c.filter((x) => x >= 4).length;
      expect(s4.what).toContain(`pustych ${empty}, z co najmniej 4 zdarzeniami — ${hot} (pomarańczowe), najwięcej w jednym wokselu: ${Math.max(...c)}.`);

      const s5 = at('typy', seed);
      for (const [id, key] of [['A', 'clustered'], ['B', 'random'], ['C', 'regular']] as const) {
        const f = byLabel(s5.formulas, `wskaźnik rozproszenia ${id}`);
        expect(Math.abs(f.result.value - dispersion(counts(s5.state.trio[key]))), `${id}`).toBeLessThan(0.006);
      }

      const s7 = at('odpowiedz', seed);
      const hits = s7.state.many.filter((p) => Math.max(...counts(p)) >= 4).length;
      expect(byLabel(s7.formulas, 'odsetek w tych miniaturach').result.value).toBeCloseTo(hits / 20, 12);
      expect(s7.what).toContain(`W ${hits} z 20 Aren najgęstszy woksel`);
    });
  }
});

// ───────────────────────────── 3. arytmetyka ─────────────────────────────

describe('pokazane składniki dają pokazany wynik', () => {
  it(
    'wzory i działania w tekstach kroków (ziarna 1–20)',
    () => {
      for (let seed = 1; seed <= 20; seed++) {
        const run = runSteps(lesson, seed);
        lesson.steps.forEach((step, i) => {
          const s = run.states[i + 1];
          for (const f of step.formulas?.(s, run.env) ?? []) expectShownGivesResult(f, `ziarno ${seed}, krok ${step.id}`);
          for (const t of [step.what, step.why]) expectArithmetic(richToPlain(resolveText(t, s, run.env)), `ziarno ${seed}, krok ${step.id}`);
        });
      }
    },
    LESSON_TEST_TIMEOUT,
  );
  it('piaskownica, pułapki, zadania, ściąga', () => {
    for (const p of [{}, { intensywnosc: 0.02, woksel: 1 }, { intensywnosc: 1, woksel: 3, uklad: 'skupiony', sila: 12 }, { uklad: 'regularny' }, { uklad: 'ruch' }] as Params[]) {
      const env = makeEnv(DEFAULT, p);
      for (const f of lesson.sandbox.formulas!(lesson.sandbox.init(env), env)) expectShownGivesResult(f, `piaskownica ${JSON.stringify(p)}`);
    }
    for (const ruch of [false, true]) {
      const env = makeEnv(DEFAULT, { ruch });
      for (const f of crowdDemo.formulas!(crowdDemo.init(env), env)) expectShownGivesResult(f, `pułapka ruch ${ruch}`);
    }
    for (const t of traps) expectArithmetic(richToPlain(t.body), `pułapka ${t.id}`);
    for (const task of tasks) {
      const texts = [task.prompt, task.explanation, ...task.hints, ...((task as NumericTask).solution ?? []), (task as FindErrorTask).correctReasoning ?? '', ...((task as FindErrorTask).segments ?? []).map((s) => `${s.text} ${s.why}`)];
      for (const t of texts) expectArithmetic(richToPlain(t), `zadanie ${task.id}`);
    }
    for (const w of sheet.words) expectArithmetic(richToPlain(w.note ?? ''), `ściąga ${w.name}`);
  });
});

// ───────────────────────────── 4. liczby ze specyfikacji ─────────────────────────────

describe('liczby i klucze ze specyfikacji', () => {
  it('kroki 3–4: intensywność, średnia na woksel, puste, zatłoczone', () => {
    const f3 = at('objetosc', DEFAULT).formulas;
    expect(byLabel(f3, 'intensywność').result.text).toBe('0,119');
    const f4 = at('woksele', DEFAULT).formulas;
    expect(byLabel(f4, 'średnia na woksel').result.text).toBe('0,95');
    expect(Math.round(byLabel(f4, 'oczekiwana liczba pustych').result.value)).toBe(24);
    expect(byLabel(f4, 'oczekiwana liczba wokseli z co najmniej').result.text).toBe('1,0');
  });
  it('krok 7: odsetek układów z wokselem ≥ 4 ok. 0,66 (symulacja 20 000 układów: 0,655)', () => {
    const f = at('odpowiedz', DEFAULT).formulas;
    const sim = byLabel(f, 'odsetek układów').result.value;
    expect(sim).toBeGreaterThan(0.62);
    expect(sim).toBeLessThan(0.7);
    expect(byLabel(f, 'szansa, że któryś').result.value).toBeCloseTo(0.64, 2);
  });
  it('zadanie 2: Hol — 32 woksele, 40 zdarzeń, odpowiedź 9,2, rachunek dokładny w tolerancji, pomyłki rozłączne', () => {
    const t = tasks.find((x) => x.id === '3.6-z2') as NumericTask;
    expect(t.prompt).toContain('256 m³, czyli 32 woksele');
    expect(t.answer).toBeCloseTo(32 * Math.exp(-1.25), 9);
    expect(t.answerText).toBe('ok. 9,2');
    expect(Math.abs(32 * (31 / 32) ** 40 - t.answer)).toBeLessThan(t.tolerance);
    for (const m of t.mistakes!) expect(Math.abs(m.value - t.answer)).toBeGreaterThan(t.tolerance + (m.tolerance ?? t.tolerance));
    expect(t.mistakes!.some((m) => Math.abs(m.value - 32 * Math.exp(-1)) < 1e-9)).toBe(true);
  });
  it('zadanie 1: odpowiedź to Arena z układem losowym, wskaźnik ok. 1 tylko w niej', () => {
    const t = tasks.find((x) => x.id === '3.6-z1') as NumericTask;
    const s = trioTaskState(makeEnv(DEFAULT, {}));
    expect(s.order[t.answer - 1]).toBe('random');
    const idx = s.order.map((k) => dispersion(counts(s.trio[k])));
    expect(Math.abs(idx[t.answer - 1] - 1)).toBe(Math.min(...idx.map((x) => Math.abs(x - 1))));
  });
  it('zadanie 3: warunek |suwak − 200/63| ≤ 0,1 na każdym ustawieniu suwaka (ziarna domyślne i 2)', () => {
    const t = tasks.find((x) => x.id === '3.6-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 2]) {
      let ok = 0;
      for (let k = 0; k <= 110; k++) {
        const v = Math.round((0.5 + 0.05 * k) * 100) / 100;
        const env = makeEnv(seed, { srednia: v });
        const st = t.demo.init(env) as FitState;
        const g = t.check(st, env);
        expect(g.ok, `suwak ${v}`).toBe(Math.abs(v - 200 / 63) <= 0.1 + 1e-9);
        expect(g.status).not.toMatch(/NaN|Infinity/);
        if (g.ok) ok++;
        if (!g.ok) expect(g.status).toContain(v > 200 / 63 ? 'Zmniejsz' : 'Zwiększ');
      }
      expect(ok).toBe(4);
    }
  });
});

// ───────────────────────────── 5. losowanie, predykcje, sceny ─────────────────────────────

describe('twierdzenia zależne od losowania', () => {
  it(
    'trzy układy: regularny < losowy < skupiony w krokach i w zadaniu (ziarna 1–40)',
    () => {
      for (let seed = 1; seed <= 40; seed++) {
        const env: Env = makeEnv(seed, {});
        for (const trio of [lesson.setup(env).trio, trioTaskState(env).trio]) {
          const [c, r, g] = [trio.clustered, trio.random, trio.regular].map((p) => dispersion(counts(p)));
          expect(g, `ziarno ${seed}`).toBeLessThan(r);
          expect(r, `ziarno ${seed}`).toBeLessThan(c);
          expect(g).toBeLessThan(0.8);
          expect(c).toBeGreaterThan(1.5);
          // zdanie „żadne dwa nie są bliżej niż 1,8 m” (predykcja kroku 6, zadanie 1)
          let dmin = Infinity;
          trio.regular.forEach((p, i) => trio.regular.slice(i + 1).forEach((q) => (dmin = Math.min(dmin, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
          expect(dmin, `ziarno ${seed}`).toBeGreaterThanOrEqual(1.8 - 1e-9);
          expect(trio.regular).toHaveLength(60);
        }
      }
    },
    LESSON_TEST_TIMEOUT,
  );
  it('predykcje: werdykty prawdziwe, bez NaN, typ zgodny z rachunkiem trafiony', () => {
    for (const seed of SEEDS) {
      const gap = lesson.steps[stepIdx('czas') - 1].predict!;
      const s1 = at('czas', seed);
      for (const a of [0, 1, 2, 4.5, 8, 60]) {
        const r = gap.reveal(a, s1.state, s1.env);
        expect(r.comment + r.truthText).not.toMatch(/NaN|undefined/);
        if (a <= 2) expect(r.verdict).toBe('daleko');
        if (a === 4.5) expect(r.verdict).toBe('trafione');
      }
      const type = lesson.steps[stepIdx('typy') - 1].predict as PredictTask;
      const s5 = at('typy', seed);
      expect(type.reveal('B', s5.state, s5.env).verdict).toBe('trafione');
      for (const a of ['A', 'C']) expect(type.reveal(a, s5.state, s5.env).verdict).toBe('daleko');
    }
  });
  it('pułapka 2: przy ruchu przy wejściu kolizji wyraźnie więcej, na godzinę obecności — podobnie (ziarna 1–10)', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const env = makeEnv(seed, { ruch: true });
      const r = crowdDemo.readouts!(crowdDemo.init(env), env);
      const v = (l: string): number => r.find((x) => x.label.startsWith(l))!.value!;
      expect(v('kolizje w rzędzie kolumn przy wejściu')).toBeGreaterThan(2 * v('kolizje w rzędzie przy tylnej'));
      const ratio = v('na godzinę obecności — przy wejściu') / v('na godzinę obecności — przy tylnej');
      expect(ratio).toBeGreaterThan(0.5);
      expect(ratio).toBeLessThan(2);
    }
  });
  it('pułapka 1: 100 dni — odsetek z wokselem ≥ 4 między 0,5 a 0,8', () => {
    const env = makeEnv(DEFAULT, {});
    const gen = daysDemo.actions![0].run(daysDemo.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const maxes = r.value.maxes!;
    expect(maxes).toHaveLength(100);
    const share = maxes.filter((m) => m >= 4).length / 100;
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThan(0.8);
  });
});

describe('animacje i sceny', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku', () => {
    const run = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, i) => {
      if (!step.animate) return;
      expect(step.animate.frame(run.states[i], run.states[i + 1], 0, run.env)).toEqual(lesson.view(run.states[i], run.env));
      expect(step.animate.frame(run.states[i], run.states[i + 1], 1, run.env)).toEqual(lesson.view(run.states[i + 1], run.env));
    });
  });
  it('podpisy nie nachodzą na siebie i nie wychodzą poza kadr', () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      for (const gora of [false, true]) {
        const run = runSteps(lesson, seed, { gora });
        run.views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, góra ${gora}, pozycja ${i}`)));
      }
    }
    for (const [demo, params] of [[daysDemo, {}], [crowdDemo, { ruch: false }], [crowdDemo, { ruch: true }]] as const) {
      const env = makeEnv(DEFAULT, params);
      let st = demo.init(env);
      problems.push(...labelProblems(demo.view(st as never, env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${JSON.stringify(params)}`));
      if (demo.actions) {
        const gen = demo.actions[0].run(st as never, env);
        let r = gen.next();
        while (!r.done) r = gen.next();
        st = r.value as never;
        problems.push(...labelProblems(demo.view(st as never, env), AREA.pulapki.W, AREA.pulapki.H, 'pułapka 1 po akcji'));
      }
    }
    for (const id of ['3.6-z1', '3.6-z3']) {
      const t = tasks.find((x) => x.id === id) as NumericTask | ManipulationTask;
      const env = makeEnv(DEFAULT, {});
      problems.push(...labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `zadanie ${id}`));
    }
    expect(problems).toEqual([]);
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    const texts: string[] = [];
    const run = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, run.states[i + 1], run.env), resolveText(s.why, run.states[i + 1], run.env)));
    texts.push(...traps.map((t) => t.body), ...tasks.flatMap((t) => [t.prompt, t.explanation, ...t.hints]));
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

// ───────────────────────────── 6. przebieg domyślny ─────────────────────────────

describe('przebieg domyślny (kryteria wyboru ziarna)', () => {
  it('minuta: przerwa 4–6 s; Arena: najgęstszy 4 (jeden), pustych 22–26, wskaźnik 0,85–1,15; 11–15 z 20 Aren', () => {
    const s = at('woksele', DEFAULT).state;
    const g = longest(s.times);
    expect(g).toBeGreaterThanOrEqual(4);
    expect(g).toBeLessThanOrEqual(6);
    const c = counts(s.pts);
    expect(Math.max(...c)).toBe(4);
    expect(c.filter((x) => x >= 4)).toHaveLength(1);
    const empty = c.filter((x) => x === 0).length;
    expect(empty).toBeGreaterThanOrEqual(22);
    expect(empty).toBeLessThanOrEqual(26);
    expect(Math.abs(dispersion(c) - 1)).toBeLessThanOrEqual(0.15);
    const hits = s.many.filter((p) => Math.max(...counts(p)) >= 4).length;
    expect(hits).toBeGreaterThanOrEqual(11);
    expect(hits).toBeLessThanOrEqual(15);
    expect(pl(g, 2)).toMatch(/^\d,\d\d$/);
  });
});

// ───────────────────────────── poprawki po recenzji ─────────────────────────────

describe('3.6 — poprawki po recenzji', () => {
  it('zadanie 1: tolerancja 0,1 — numer sąsiedniej Areny ± 0,4 nie zalicza się jako trafienie', () => {
    const t = tasks.find((x) => x.id === '3.6-z1') as NumericTask;
    expect(t.tolerance).toBe(0.1);
    for (const m of t.mistakes!) expect(m.tolerance).toBe(0.1);
    expect(Math.abs(t.answer + 0.4 - t.answer)).toBeGreaterThan(t.tolerance);
  });
  it('zadanie 2: 0,29 daje komunikat o szansie pustego woksela, 0 — o rozdzielaniu po równo', () => {
    const t = tasks.find((x) => x.id === '3.6-z2') as NumericTask;
    expect(String(numericMistake(t, 0.29)?.message)).toContain('szansa, że jeden woksel jest pusty');
    expect(String(numericMistake(t, 0)?.message)).toContain('nikt nie rozdziela');
    expect(numericMistake(t, 0.2)?.value).not.toBe(0);
  });
  it('krok „woksele”: przy braku woksela z ≥ 4 zdanie ma „co najmniej” i dopełniacz', () => {
    for (const seed of SEEDS) {
      const a = at('woksele', seed);
      if (a.why.includes('żaden woksel')) expect(a.why).toContain('żaden woksel nie ma co najmniej 4 zdarzeń');
    }
  });
  it('krok 1: etykieta liczby przerw bez znaku „=”', () => {
    const a = at(lesson.steps[0].id, DEFAULT);
    for (const f of a.formulas) for (const tok of f.expr) if (typeof tok !== 'string') expect(tok.label).not.toContain('=');
  });
  it('piaskownica: przy boku 3 m odczyt zdarzeń w wokselach i dopisek o 12 m z 14 m', () => {
    const env = makeEnv(DEFAULT, { woksel: 3 });
    const s = sandbox.init(env);
    const r = sandbox.readouts!(s, env);
    const inGrid = r.find((x) => x.label.startsWith('zdarzenia w wokselach'));
    expect(inGrid).toBeDefined();
    const inside = s.pts.filter((p) => p[0] < 8).length;
    expect(inGrid!.text).toBe(`${inside} z ${s.pts.length}`);
    expect(String(sandbox.view(s, env).caption)).toContain('obejmuje 12 m z 14 m długości Areny');
    const env2 = makeEnv(DEFAULT, { woksel: 2 });
    const s2 = sandbox.init(env2);
    expect(sandbox.readouts!(s2, env2).some((x) => x.label.startsWith('zdarzenia w wokselach'))).toBe(false);
  });
  it('ściąga: SQL na kolumnach z karty (sesja_id, czas), bez kolumny strefa', () => {
    for (const q of sheet.sql!) {
      expect(q.code).not.toMatch(/\bsesja\b|czas_zdarzenia|strefa/);
      expect(q.code).toContain('sesja_id');
    }
    expect(String(sheet.python![0].note)).toContain('wzór 24,3');
    expect(String(sheet.python![0].note)).toContain('63 woksele');
  });
});
