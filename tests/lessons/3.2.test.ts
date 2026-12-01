/**
 * Lekcja 3.2 „Dwumianowy" — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości z surowych wyników sesji, przeliczone inną drogą (generator wprost, pętle).
 *   3. „Pokazane składniki dają pokazany wynik" na ziarnach 1–20.
 *   4. Liczby i klucze ze specyfikacji.
 *   5. Teksty zależne od losowania, predykcje, manipulacja, animacje, podpisy w kadrze, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.2/lesson';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const N = 20;
const P = 0.15;
const DAYS = 200;

/** Liczby awarii dni prosto z generatora: potomek strumienia na dzień, 20 liczb < 0,15. */
function rawCounts(seed: number, stream = 0, days = DAYS, n = N, p = P): number[] {
  const parent = new Rng(seed, stream);
  return Array.from({ length: days }, () => {
    const r = parent.fork();
    let k = 0;
    for (let i = 0; i < n; i++) if (r.float() < p) k++;
    return k;
  });
}
const choose = (n: number, k: number): number => {
  let c = 1;
  for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
  return c;
};
const binPmf = (k: number, n = N, p = P): number => choose(n, k) * p ** k * (1 - p) ** (n - k);
const binTail = (k: number, n = N, p = P): number => {
  let s = 0;
  for (let j = k; j <= n; j++) s += binPmf(j, n, p);
  return s;
};

const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
function at(id: string, seed: number, params: Params = {}) {
  const run = runSteps(lesson, seed, params);
  const k = stepIdx(id);
  const step = lesson.steps[k - 1];
  return {
    state: run.states[k] as State,
    view: run.views[k],
    formulas: step.formulas?.(run.states[k], run.env) ?? [],
    what: richToPlain(resolveText(step.what, run.states[k], run.env)),
    why: richToPlain(resolveText(step.why, run.states[k], run.env)),
  };
}
const byLabel = (fs: LiveFormula[], label: string): LiveFormula => {
  const f = fs.find((x) => x.result.label === label);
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

describe('wartości z surowych wyników sesji', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const c = rawCounts(seed);
      const mean = c.reduce((a, b) => a + b, 0) / DAYS;
      const sd = Math.sqrt(c.reduce((a, x) => a + (x - mean) ** 2, 0) / DAYS);
      const tail = c.filter((x) => x >= 6).length;
      expect(at('dzien', seed).formulas[0].result.value).toBe(c[0]);
      expect(byLabel(at('srednia', seed).formulas, 'średnia z 200 dni w danych').result.value).toBeCloseTo(mean, 12);
      expect(byLabel(at('odpowiedz', seed).formulas, 'odsetek takich dni w danych').result.value).toBeCloseTo(tail / DAYS, 12);
      expect(at('gdzie', seed).formulas[0].result.value).toBeCloseTo(sd, 12);
      expect(at('dziesiec', seed).what).toContain(c.slice(0, 10).join(', '));
      // kulki w koszykach: x zgodne z liczbą awarii, wysokość rośnie w stosie
      const balls = at('dwiescie', seed).view.actors.find((a) => a.id === 'kulki')!;
      expect(balls.kind === 'blocks' && balls.items.length).toBe(DAYS);
      if (balls.kind === 'blocks') for (let d = 0; d < DAYS; d++) expect(balls.items[d].pos[0]).toBeCloseTo(c[d] - N / 2, 9);
    });
  }
});

describe('pokazane składniki dają pokazany wynik (ziarna 1–20)', () => {
  it(
    'wzory i działania w tekstach kroków',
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
  it('wzory i teksty piaskownicy, pułapek i zadań', () => {
    for (const params of <Params[]>[{}, { n: 1, p: 0 }, { n: 100, p: 1, dni: 2000 }, { paczki: true, k: 0 }]) {
      const env = makeEnv(DEFAULT, params);
      const s = lesson.sandbox.init(env);
      for (const f of lesson.sandbox.formulas!(s, env)) expectShownGivesResult(f, `piaskownica ${JSON.stringify(params)}`);
    }
    for (const n of [10, 20, 2000]) {
      const d = lesson.traps[1].demo!;
      const env = makeEnv(DEFAULT, { n });
      for (const f of d.formulas!(d.init(env), env)) expectShownGivesResult(f, `pułapka 2, n=${n}`);
    }
    const t1 = lesson.traps[0].demo!;
    for (const f of t1.formulas!(t1.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {}))) expectShownGivesResult(f, 'pułapka 1');
    for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) expectArithmetic(richToPlain(h), t.id);
  });
});

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('słupki, szczyt, średnia, odchylenie, ogon', () => {
    const spec = [0.039, 0.137, 0.229, 0.243, 0.182, 0.103, 0.045, 0.016, 0.005, 0.001];
    spec.forEach((v, k) => expect(Math.abs(binPmf(k) - v)).toBeLessThan(0.0006));
    expect(Math.abs(binTail(6) - 0.0673)).toBeLessThan(0.00005);
    const s4 = at('slupek', DEFAULT).formulas;
    expect(s4[0].result.text).toBe('1 140');
    expect(s4[1].expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')).toBe('1 140 × 0,003375 × 0,0631');
    expect(s4[1].result.text).toBe('0,243');
    const s6 = at('srednia', DEFAULT);
    expect(s6.what).toContain('20 × 0,15 = 3.');
    expect(s6.what).toContain('pierwiastek z 2,55 ≈ 1,60');
    expect(s6.why).toContain('0,15 × 0,85 = 0,1275');
    const s7 = at('odsetek', DEFAULT).formulas;
    expect(s7[1].result.text).toBe('0,080');
    expect(s7[2].result.text).toBe('0,040');
    const s8 = at('odpowiedz', DEFAULT);
    expect(s8.what).toContain('≈ 0,0673');
    expect(s8.what).toContain('200 × 0,0673 = 13,5');
    expect(s8.why).toContain('raz na 15 dni');
    expect(s8.why).toContain('2 razy w miesiącu');
    expect(evalShown(s8.formulas[0])).toBeCloseTo(0.067, 3);
    expect(lesson.title).toBe('Sześć awarii na dwadzieścia — przypadek czy sygnał?');
  });
  it('pułapki: weekendy 0,15 / 2,02 / 12,2%, dzwon 3,0% wobec 6,7%', () => {
    const env = makeEnv(DEFAULT, { weekendy: true });
    const d1 = lesson.traps[0].demo!;
    const r1 = d1.readouts!(d1.init(env), env);
    expect(d1.formulas!(d1.init(env), env)[0].result.text).toBe('0,15');
    expect(r1.find((r) => r.label.startsWith('odchylenie, gdy'))!.text).toBe('2,02');
    expect(r1.find((r) => r.label.startsWith('szansa co najmniej'))!.text).toBe('12,2%');
    const d2 = lesson.traps[1].demo!;
    const e2 = makeEnv(DEFAULT, { n: 20 });
    const r2 = d2.readouts!(d2.init(e2), e2);
    expect(r2[0].text).toBe('6,7%');
    expect(r2[1].text).toBe('3,0%');
    expect(r2[2].text).toBe('2,2 raza');
    // przy dużym n różnica maleje
    const big = makeEnv(DEFAULT, { n: 2000 });
    expect(d2.readouts!(d2.init(big), big)[2].value!).toBeLessThan(1.2);
  });
  it('klucze zadań', () => {
    const z1 = lesson.tasks[0] as NumericTask;
    expect(z1.answer).toBeCloseTo(120 * 0.027 * 0.7 ** 7, 12);
    expect(z1.answerText).toBe('0,267');
    expect(z1.mistakes!.map((m) => +m.value.toFixed(4))).toEqual([0.027, 0.0022, 0.3]);
    const z2 = lesson.tasks[1] as PredictTask;
    expect(z2.samples.correct).toEqual([6, 19]);
    let mass = 0;
    for (let k = 6; k <= 19; k++) mass += binPmf(k, 80);
    expect(mass).toBeCloseTo(0.9728, 4);
    expect(z2.reveal([6, 19], undefined, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
    expect(z2.reveal([9, 15], undefined, makeEnv(DEFAULT, {})).verdict).not.toBe('trafione');
    const z6 = lesson.tasks[5] as NumericTask;
    expect(z6.answer).toBeCloseTo(30 * binTail(6), 12);
    expect(z6.answerText).toBe('2,0');
    expect(richToPlain(z1.hints[1])).toContain('(10 × 9 × 8) / (3 × 2 × 1) = 120');
  });
});

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

describe('teksty prawdziwe przy każdym ziarnie', () => {
  it(
    'krok 8: liczba dni z ≥ 6 i odmiana; krok 2: najczęstszy koszyk z remisami',
    () => {
      for (let seed = 1; seed <= 25; seed++) {
        const c = rawCounts(seed);
        const x = c.filter((k) => k >= 6).length;
        const w = at('odpowiedz', seed).what;
        expect(w, `ziarno ${seed}`).toMatch(new RegExp(`(był|były|było) ${x} (dzień|dni) z 200`));
        const t = new Array(21).fill(0);
        c.slice(0, 10).forEach((k) => t[k]++);
        const top = Math.max(...t);
        const tops = t.flatMap((v, k) => (v === top ? [k] : []));
        const w2 = at('dziesiec', seed).what;
        if (tops.length === 1) expect(w2).toContain(`w koszyku ${tops[0]} (`);
        else expect(w2).toContain('w koszykach');
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── predykcje ─────────────────────────────

describe('predykcje', () => {
  const run = runSteps(lesson, DEFAULT);
  it('najwięcej kulek: 3 trafione, 10 (środek deski) daleko', () => {
    const pr = lesson.steps[stepIdx('dziesiec') - 1].predict!;
    const s = run.states[stepIdx('dziesiec')];
    expect(pr.reveal(3, s, run.env).verdict).toBe('trafione');
    const mid = pr.reveal(10, s, run.env);
    expect(mid.verdict).toBe('daleko');
    expect(richToPlain(mid.comment)).toContain('środek deski');
  });
  it('liczba sesji: 80 trafione, 40 daleko (pierwiastek)', () => {
    const pr = lesson.steps[stepIdx('odsetek') - 1].predict!;
    const s = run.states[stepIdx('odsetek')];
    expect(pr.reveal(80, s, run.env).verdict).toBe('trafione');
    const r = pr.reveal(40, s, run.env);
    expect(r.verdict).toBe('daleko');
    expect(richToPlain(r.comment)).toContain('pierwiastkiem');
  });
});

// ───────────────────────────── manipulacja ─────────────────────────────

describe('manipulacja: dopasuj p na każdym ustawieniu suwaka', () => {
  it(
    'warunek |p − średnia / 25| ≤ 0,02 i kierunek w statusie',
    () => {
      const t = lesson.tasks[2] as ManipulationTask;
      for (const seed of SEEDS) {
        const c = rawCounts(seed, 320, 300, 25, 0.3);
        const m = c.reduce((a, b) => a + b, 0) / 300;
        for (let i = 0; i <= 100; i++) {
          const p = i / 100;
          const env = makeEnv(seed, { p });
          const r = t.check(t.demo.init(env), env);
          expect(r.ok, `ziarno ${seed}, p=${p}`).toBe(Math.abs(p - m / 25) <= 0.02 + 1e-9);
          if (!r.ok) expect(richToPlain(r.status)).toContain(p > m / 25 ? 'zmniejsz' : 'zwiększ');
        }
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── animacje i scena ─────────────────────────────

describe('animacje', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; bez migania; podpisy w kadrze', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        if (!step.animate) return;
        expect(step.animate.frame(run.states[i], run.states[i + 1], 0, run.env)).toEqual(run.views[i]);
        expect(step.animate.frame(run.states[i], run.states[i + 1], 1, run.env)).toEqual(run.views[i + 1]);
        for (const t of [0.05, 0.3, 0.5, 0.7, 0.9]) expect(labelProblems(step.animate.frame(run.states[i], run.states[i + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });
  it('kulka w kroku 1 kończy w koszyku dnia 1, licznik rośnie do liczby awarii', () => {
    const run = runSteps(lesson, DEFAULT);
    const i = stepIdx('dzien');
    const f = lesson.steps[i - 1].animate!.frame(run.states[i - 1], run.states[i], 0.84, run.env);
    const lab = f.actors.find((a) => a.id === 'podpisy');
    expect(lab?.kind === 'labels' && lab.items.find((l) => l.key === 'licznik')!.text).toBe(`awarie: ${rawCounts(DEFAULT)[0]}`);
  });
});

function demoViews(demo: Demo<unknown>, params: Params[], seed = DEFAULT): SceneSpec[] {
  return params.map((p) => {
    const env = makeEnv(seed, p);
    return demo.view(demo.init(env), env);
  });
}

describe('podpisy w kadrze, bez nachodzenia', () => {
  it('kroki (z suwakami n, p i widokiem z góry)', () => {
    for (const seed of SEEDS) {
      for (const params of <Params[]>[{}, { widok: 'gora' }, { n: 1, p: 0 }, { n: 100, p: 1 }, { n: 7, p: 0.5 }]) {
        runSteps(lesson, seed, params).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${JSON.stringify(params)}, pozycja ${i}`)).toEqual([]));
      }
    }
  });
  it('piaskownica', () => {
    const variants: Params[] = [{}, { widok: 'gora' }, { n: 1, p: 1, dni: 10 }, { n: 100, p: 0.5, dni: 2000, k: 100 }, { n: 100, p: 0, k: 0 }, { paczki: true }];
    demoViews(lesson.sandbox, variants).forEach((v, i) => expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${i}`)).toEqual([]));
  });
  it('pułapki i zadania', () => {
    const t1 = demoViews(lesson.traps[0].demo!, [{}, { weekendy: true }, { weekendy: true, widok: 'gora' }]);
    const t2 = demoViews(lesson.traps[1].demo!, [10, 20, 50, 100, 200, 500, 1000, 2000].map((n) => ({ n })));
    [...t1, ...t2].forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `pułapka, widok ${i}`)).toEqual([]));
    const z3 = (lesson.tasks[2] as ManipulationTask).demo;
    demoViews(z3, [{ p: 0 }, { p: 0.3 }, { p: 1 }]).forEach((v, i) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `zadanie 3, widok ${i}`)).toEqual([]));
    const z2 = (lesson.tasks[1] as PredictTask).demo!;
    for (const ans of [[6, 19], [0, 30], [9, 9]]) {
      const env = { ...makeEnv(DEFAULT, {}), answers: { '3.2-z2': ans } };
      expect(labelProblems(z2.view(z2.init(env), env), AREA.zadania.W, AREA.zadania.H, `zadanie 2, ${ans}`)).toEqual([]);
    }
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it('13 albo 14 dni z co najmniej 6 awariami, pierwsze 10 dni bez takich, pierwszy dzień 2–4 awarie, szczyt danych w koszyku 3', () => {
    const c = rawCounts(DEFAULT);
    expect([13, 14]).toContain(c.filter((k) => k >= 6).length);
    expect(c.slice(0, 10).every((k) => k < 6)).toBe(true);
    expect(c[0]).toBeGreaterThanOrEqual(2);
    expect(c[0]).toBeLessThanOrEqual(4);
    const t = new Array(21).fill(0);
    c.slice(0, 10).forEach((k) => t[k]++);
    expect(t.indexOf(Math.max(...t))).toBe(3);
    expect(t.filter((v) => v === Math.max(...t)).length).toBe(1);
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('słownik', () => {
  it('każdy odnośnik [[…]] trafia w hasło', () => {
    const run = runSteps(lesson, DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(String(resolveText(s.what, run.states[i + 1], run.env)), String(resolveText(s.why, run.states[i + 1], run.env))));
    lesson.traps.forEach((t) => texts.push(t.body, t.claim));
    lesson.tasks.forEach((t) => texts.push(t.explanation, t.prompt, ...t.hints));
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    expect(findTerm('rozkład dwumianowy')?.lessons).toContain('3.2');
  });
});

describe('poprawki po kontroli', () => {
  it('tytuły osi zadań 2 i 3, spacja po „n × p =”, odesłanie do typowego rozrzutu częstości, podpowiedź z „ok. 95%”', () => {
    const axisTitle = (v: SceneSpec): string | undefined => {
      const a = v.actors.find((x) => x.kind === 'axis' && x.id === 'os-x');
      return a && a.kind === 'axis' ? a.title : undefined;
    };
    const z2 = (lesson.tasks[1] as PredictTask).demo!;
    const e2 = { ...makeEnv(DEFAULT, {}), answers: { '3.2-z2': [6, 19] } };
    expect(axisTitle(z2.view(z2.init(e2), e2))).toBe('liczba sesji z awarią w dniu');
    const z3 = (lesson.tasks[2] as ManipulationTask).demo;
    const e3 = makeEnv(DEFAULT, { p: 0.3 });
    expect(axisTitle(z3.view(z3.init(e3), e3))).toBe('liczba sesji z przycięciem w dniu');
    expect(lesson.tasks[1].hints[2]).toContain('Ok. 95% dni leży w zakresie średnia ± 2 odchylenia');
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env))).join('\n');
    expect(texts).toContain('= n × p = 20 × 0,15 = 3.');
    expect(texts).toContain('lekcje 2.1 i 3.1 nazywały typowym rozrzutem częstości');
  });
});
