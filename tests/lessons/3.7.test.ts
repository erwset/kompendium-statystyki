/**
 * Lekcja 3.7 „Rozkład wielomianowy” — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości wzorów i tekstów przeliczone z surowych liczb generatora inną drogą (własne progi odcinków).
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Liczby i klucze ze specyfikacji (sprawdzone w scipy).
 *   5. Manipulacja na każdym ustawieniu suwaka, predykcje, akcja pułapki, animacje, podpisy, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { fmtInt, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.7/lesson';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const ZONE_OF_POINT = [0, 0, 1, 2, 3, 4];
const P = [1 / 3, 1 / 6, 1 / 6, 1 / 6, 1 / 6];
const NAMES = ['Hol', 'Galeria', 'Taras', 'Warsztat', 'Arena'];
const pl = (x: number, d: number): string => x.toFixed(d).replace('.', ',').replace('-', '−');

/** Świat wprost z generatora: 1000 dni, każdy z potomka strumienia 0, punkt = pierwszy odcinek k/6 powyżej u. */
function world(seed: number) {
  const parent = new Rng(seed, 0);
  const days: number[][] = [];
  const first: number[] = [];
  for (let d = 0; d < 1000; d++) {
    const r = parent.fork();
    const c = [0, 0, 0, 0, 0];
    for (let i = 0; i < 120; i++) {
      const u = r.float();
      if (d === 0) first.push(u);
      let k = 0;
      while (k < 5 && u >= (k + 1) / 6) k++;
      c[ZONE_OF_POINT[k]]++;
    }
    days.push(c);
  }
  return { days, first };
}
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
function pearson(xs: number[], ys: number[]): number {
  const mx = avg(xs);
  const my = avg(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i] - my);
    sxx += (x - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  });
  return sxy / Math.sqrt(sxx * syy);
}
const isOut = (x: number, z: number): boolean => Math.abs(x - 120 * P[z]) > 2 * Math.sqrt(120 * P[z] * (1 - P[z]));
const alarms = (days: number[][]): number => days.filter((c) => c.some((x, z) => isOut(x, z))).length;

const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
function at(id: string, seed: number) {
  const run = runSteps(lesson, seed);
  const k = stepIdx(id);
  const step = lesson.steps[k - 1];
  return {
    state: run.states[k] as State,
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

/** Wartość wzoru z LICZB NA EKRANIE: + − × /, nawiasy, „pierwiastek z (”. */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  const sum = (): number => {
    let v = prod();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + prod() : v - prod();
    return v;
  };
  const prod = (): number => {
    let v = fac();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * fac() : v / fac();
    return v;
  };
  const fac = (): number => {
    const t = toks[k++];
    if (t === '−') return -fac();
    if (t === '(' || t === 'pierwiastek z (') {
      const v = sum();
      expect(toks[k++]).toBe(')');
      return t === '(' ? v : Math.sqrt(v);
    }
    return typeof t === 'string' ? Number(t) : parseNumber(t.text)!;
  };
  return sum();
}
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;
function expectShownGivesResult(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  const d = decimals(f.result.text);
  expect(Math.round(v * 10 ** d * (1 + 1e-12)) / 10 ** d, `${where}: ${f.result.label}`).toBeCloseTo(parseNumber(f.result.text)!, 9);
}

// ───────────────────────────── wartości z surowych danych ─────────────────────────────

describe('wartości z surowych danych (inna droga niż model.ts)', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const { days, first } = world(seed);
      const s1 = at('maszyna', seed);
      expect(s1.what).toContain(`u = ${pl(first[0], 3)} wpada w odcinek ${Math.floor(first[0] * 6) + 1},`);
      expect(s1.what).toContain(`Po 120 startach: ${NAMES.map((n, z) => `${n} ${days[0][z]}`).join(', ')}.`);
      expect(byLabel(s1.formulas, 'odsetek Holu').result.value).toBeCloseTo(days[0][0] / 120, 12);
      const hol = days.map((c) => c[0]);
      const arena = days.map((c) => c[4]);
      expect(at('strefy', seed).what).toContain(`Hol średnio ${pl(avg(hol), 2)}`);
      const s3 = at('powiazanie', seed);
      expect(Math.abs(byLabel(s3.formulas, 'korelacja Hol–Arena w tych').result.value - pearson(hol, arena))).toBeLessThan(0.003);
      const s5 = at('odpowiedz', seed);
      expect(byLabel(s5.formulas, 'odsetek takich dni').result.value).toBeCloseTo(alarms(days) / 1000, 12);
      expect(s5.what).toContain(`Takich dni: ${alarms(days)} z ${fmtInt(1000)}`);
    });
  }
});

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
  it('piaskownica, pułapki, zadania, podpowiedzi', () => {
    for (const p of [{}, { n: 10, udzial: 0, dni: 100 }, { n: 2000, udzial: 0.8, dni: 2000 }, { n: 50, udzial: 0.57 }] as Params[]) {
      const env = makeEnv(DEFAULT, p);
      for (const f of lesson.sandbox.formulas!(lesson.sandbox.init(env), env)) expectShownGivesResult(f, `piaskownica ${JSON.stringify(p)}`);
    }
    for (const [i, params] of [[0, { wybor: false }], [0, { wybor: true }], [1, {}]] as Array<[number, Params]>) {
      const d = lesson.traps[i].demo!;
      const env = makeEnv(DEFAULT, params);
      for (const f of d.formulas!(d.init(env), env)) expectShownGivesResult(f, `pułapka ${i + 1}`);
    }
    for (const t of [lesson.tasks[1] as ManipulationTask, lesson.tasks[3] as PredictTask]) {
      const env = makeEnv(DEFAULT, {});
      for (const f of t.demo!.formulas!(t.demo!.init(env), env)) expectShownGivesResult(f, t.id);
    }
    let found = 0;
    for (const t of lesson.tasks) {
      for (const h of [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])]) found += expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
    }
    for (const t of lesson.traps) found += expectArithmetic(richToPlain(t.body), `pułapka ${t.id}`);
    for (const st of lesson.steps) if (st.predict) for (const h of [...st.predict.hints, st.predict.explanation]) found += expectArithmetic(richToPlain(h), st.predict.id);
    for (const w of lesson.sheet.words) found += expectArithmetic(richToPlain(w.note ?? ''), 'ściąga');
    expect(found).toBeGreaterThan(5);
  });
});

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('średnie, odchylenia, korelacja, mały zestaw, wczorajsze odległości, szanse', () => {
    const s2 = at('strefy', DEFAULT);
    expect(s2.what).toContain('Hol 120 × 0,3333 = 40, każda inna 120 × 0,1667 = 20');
    expect(s2.what).toContain('pierwiastek z wariancji: 5,16 i 4,08');
    const s3 = at('powiazanie', DEFAULT);
    expect(byLabel(s3.formulas, 'korelacja Hol–Arena ze wzoru').result.text).toBe('−0,32');
    expect(s3.why).toContain('−120 × 0,3333 × 0,1667 = −6,67');
    const s4 = at('zestaw', DEFAULT);
    expect(s4.what).toContain('720 / 2 = 360');
    expect(s4.what).toContain('szansa zestawu = 360 × 0,0000857 = 0,031');
    const s5 = at('odpowiedz', DEFAULT);
    for (const t of ['(52 − 40) / 5,164 = +2,32', '(14 − 20) / 4,082 = −1,47', '(21 − 20) / 4,082 = +0,24', '(18 − 20) / 4,082 = −0,49', '(15 − 20) / 4,082 = −1,22']) expect(s5.what).toContain(t);
    expect(s5.what).toContain('1 − 0,9858 = 0,014 (ok. 1,4%)');
    expect(s5.what).toContain('Ze wzoru: 0,163');
    expect(s5.why).toContain('Hol 0,041, każda inna 0,036');
    expect(s5.why).toContain('rośnie do 16%');
  });
  it('klucze zadań', () => {
    const [z1, z2, z3, z4] = lesson.tasks as [NumericTask, ManipulationTask, MethodTask, PredictTask];
    expect(z1.answer).toBeCloseTo(Math.sqrt((300 * 5) / 36), 12);
    expect(z1.tolerance).toBe(0.05);
    expect(z1.mistakes!.map((m) => +m.value.toFixed(2))).toEqual([50, 41.67, 7.07, 8.16]);
    expect(Object.fromEntries(z3.scenarios.map((s) => [s.id, s.correct]))).toEqual({ strefa: 'kat', piec: 'wiel', hol: 'dwu', czy: 'zj' });
    const env = makeEnv(DEFAULT, {});
    const st = z4.demo!.init(env);
    expect([160, 110, 210, 50, 250, 0, 1000].map((g) => z4.reveal(g, st, env).verdict)).toEqual(['trafione', 'trafione', 'trafione', 'daleko', 'daleko', 'daleko', 'daleko']);
    // nazwane pomyłki („5%” jednej strefy: 40–60, „5 × 5%”: 235–265) zawsze „daleko”, choć leżą w progu „blisko”
    for (const g of [55, 57, 60, 240, 250, 265]) expect(z4.reveal(g, st, env).verdict, `wpis ${g}`).toBe('daleko');
    expect(z4.reveal(70, st, env).verdict).toBe('blisko');
    expect(richToPlain(z4.reveal(250, st, env).comment)).toContain('5 × 5%');
    expect(richToPlain(z4.hints[2])).toContain(`${fmtInt(1000)} × 0,1627 = 162,7`);
    // sampler po zmianie kodu: udział Holu 0,40, reszta po 0,15 (specyfikacja podaje 0,12 — to nie sumuje się do 1)
    const counts = (z2.demo.init(env) as { counts: number[] }).counts;
    expect(counts.reduce((a, b) => a + b, 0)).toBe(600);
  });
  it('ściąga: wyniki scipy w uwadze, SQL na projekt.stacja, bez C#', () => {
    expect(richToPlain(lesson.sheet.python[0].note!)).toContain('odchylenia 5,16, 4,08, 4,08, 4,08, 4,08; odległości 2,32, −1,47, 0,24, −0,49, −1,22; kowariancja −6,67');
    expect(lesson.sheet.sql.every((s) => s.code.includes('`projekt.stacja.sesje`'))).toBe(true);
    // kolumny z karty: sesje.strefa, sesje.dzien; bez tabel i kolumn spoza karty
    for (const q of lesson.sheet.sql) expect(q.code).not.toMatch(/strefa_startu|punkty_startowe|czas_startu/);
    expect(lesson.sheet.sql[0].code).toContain("SELECT 'hol' AS strefa, 2/6 AS szansa");
    expect(richToPlain(lesson.sheet.python[0].note!)).toMatch(/Wynik: `?4.19e-06`?, czyli 0,0000042/);
    expect(lesson.sheet.csharp).toBeUndefined();
  });
});

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

describe('teksty i twierdzenia na wielu ziarnach', () => {
  it(
    'chmura opada, a dni z alarmem leżą w rozsądnym pasie (ziarna 1–12)',
    () => {
      for (let seed = 1; seed <= 12; seed++) {
        const { days } = world(seed);
        const r = pearson(days.map((c) => c[0]), days.map((c) => c[4]));
        expect(r, `ziarno ${seed}`).toBeLessThan(-0.2);
        expect(alarms(days)).toBeGreaterThan(110);
        expect(alarms(days)).toBeLessThan(210);
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── manipulacja, predykcje, akcja ─────────────────────────────

describe('zadanie 2: status prawdziwy przy każdym ustawieniu suwaka', () => {
  it('ok ⇔ |udział − Hol / 600| ≤ 0,02; kierunek podpowiedzi zgodny z danymi', () => {
    const t = lesson.tasks[1] as ManipulationTask;
    for (const seed of SEEDS) {
      const hol = (t.demo.init(makeEnv(seed, {})) as { counts: number[] }).counts[0];
      let hits = 0;
      for (let j = 0; j <= 80; j++) {
        const env = makeEnv(seed, { udzial: j / 100 });
        const res = t.check(t.demo.init(env), env);
        const ok = Math.abs(j * 6 - hol) <= 12;
        expect(res.ok, `ziarno ${seed}, udział ${j / 100}`).toBe(ok);
        if (ok) hits++;
        else expect(richToPlain(res.status)).toContain(j * 6 > hol ? 'Zmniejsz' : 'Zwiększ');
      }
      expect(hits).toBeGreaterThan(0);
    }
  });
});

describe('predykcja w kroku 3 i akcja pułapki 2', () => {
  it('mniej — trafione, bez związku (typowa błędna intuicja) — daleko, więcej — daleko', () => {
    const run = runSteps(lesson, DEFAULT);
    const k = stepIdx('powiazanie');
    const pr = lesson.steps[k - 1].predict!;
    expect(['mniej', 'bez', 'wiecej'].map((a) => pr.reveal(a, run.states[k], run.env).verdict)).toEqual(['trafione', 'daleko', 'daleko']);
  });
  it('„kolejne 100 dni” dokłada 100 dni; odsetek z odczytu zgadza się z lampkami', () => {
    const d = lesson.traps[1].demo! as Demo<{ shown: number; pool: Int32Array }>;
    const env = makeEnv(DEFAULT, {});
    let s = d.init(env);
    for (let r = 0; r < 3; r++) {
      const g = d.actions![0].run(s, env);
      let x = g.next();
      while (!x.done) x = g.next();
      s = x.value;
    }
    expect(s.shown).toBe(400);
    let any = 0;
    for (let i = 0; i < s.shown; i++) if ([0, 1, 2, 3, 4].some((z) => isOut(s.pool[i * 5 + z], z))) any++;
    expect(d.readouts!(s, env).find((r) => r.label.startsWith('dni z alarmem'))!.value).toBe(any);
  });
});

// ───────────────────────────── animacje i scena ─────────────────────────────

describe('animacje', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; podpisy w kadrze; bez migania aktorów', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        if (!step.animate) return;
        expect(step.animate.frame(run.states[i], run.states[i + 1], 0, run.env)).toEqual(run.views[i]);
        expect(step.animate.frame(run.states[i], run.states[i + 1], 1, run.env)).toEqual(run.views[i + 1]);
        for (const t of [0.05, 0.2, 0.3, 0.5, 0.7, 0.95]) {
          expect(labelProblems(step.animate.frame(run.states[i], run.states[i + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
        }
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });
  it('klatka liczy się szybko (poniżej 8 ms średnio)', () => {
    const run = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, i) => {
      if (!step.animate) return;
      step.animate.frame(run.states[i], run.states[i + 1], 0.5, run.env);
      const t0 = performance.now();
      for (let k = 1; k <= 20; k++) step.animate.frame(run.states[i], run.states[i + 1], k / 21, run.env);
      expect((performance.now() - t0) / 20, step.id).toBeLessThan(8);
    });
  });
});

function demoViews(demo: Demo<unknown>, params: Params[], seed = DEFAULT): SceneSpec[] {
  return params.map((p) => {
    const env = makeEnv(seed, p);
    return demo.view(demo.init(env), env);
  });
}

describe('podpisy w kadrze, bez nachodzenia', () => {
  it('kroki', () => {
    for (const seed of SEEDS) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)).toEqual([]));
  });
  it('piaskownica', () => {
    const grid: Params[] = [];
    for (const n of [10, 120, 2000]) for (const udzial of [0, 1 / 3, 0.5, 0.8]) for (const dni of [100, 2000]) grid.push({ n, udzial, dni });
    demoViews(lesson.sandbox as Demo<unknown>, grid).forEach((v, i) => expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(grid[i])}`)).toEqual([]));
  });
  it('pułapki i zadania', () => {
    for (const seed of SEEDS) {
      const t1 = demoViews(lesson.traps[0].demo!, [{ wybor: false }, { wybor: true }], seed);
      const t2 = demoViews(lesson.traps[1].demo!, [{}], seed);
      [...t1, ...t2].forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `ziarno ${seed}, pułapka, widok ${i}`)).toEqual([]));
      const z2 = lesson.tasks[1] as ManipulationTask;
      demoViews(z2.demo, [{ udzial: 0 }, { udzial: 0.4 }, { udzial: 0.8 }], seed).forEach((v, i) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `zadanie 2, widok ${i}`)).toEqual([]));
      demoViews((lesson.tasks[3] as PredictTask).demo!, [{}], seed).forEach((v) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, 'zadanie 4')).toEqual([]));
    }
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('słownik', () => {
  it('każdy odnośnik [[…]] trafia w hasło; lekcja wprowadza dwa terminy', () => {
    const run = runSteps(lesson, DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(String(resolveText(s.what, run.states[i + 1], run.env)), String(resolveText(s.why, run.states[i + 1], run.env))));
    lesson.traps.forEach((t) => texts.push(t.body, t.claim));
    lesson.tasks.forEach((t) => texts.push(t.explanation, t.prompt));
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    for (const id of ['rozkład kategoryczny', 'rozkład wielomianowy']) expect(findTerm(id)?.lessons).toContain('3.7');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it('kryteria wyboru ziarna', () => {
    const { days, first } = world(DEFAULT);
    expect(days[0][0]).toBeGreaterThanOrEqual(37);
    expect(days[0][0]).toBeLessThanOrEqual(44);
    expect(days[0].some((x, z) => isOut(x, z))).toBe(false);
    const r = pearson(days.map((c) => c[0]), days.map((c) => c[4]));
    expect(r).toBeGreaterThanOrEqual(-0.35);
    expect(r).toBeLessThanOrEqual(-0.29);
    expect(alarms(days)).toBeGreaterThanOrEqual(145);
    expect(alarms(days)).toBeLessThanOrEqual(180);
    expect(first[0]).toBeLessThan(2 / 6);
  });
});
