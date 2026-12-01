/**
 * Lekcja 3.4 „Hipergeometryczny" — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości z surowych danych stanu, przeliczone inną drogą (pętle, własne kombinacje).
 *   3. „Pokazane składniki dają pokazany wynik" na ziarnach 1–20.
 *   4. Liczby i klucze ze specyfikacji.
 *   5. Teksty zależne od losowania, predykcje, manipulacja, animacje, podpisy w kadrze, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, Params, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.4/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const N = 60;
const K = 12;
const n = 20;

/** Kombinacje liczone iloczynem (inna droga niż src/stats). */
const C = (a: number, b: number): number => {
  let c = 1;
  for (let i = 0; i < b; i++) c = (c * (a - i)) / (i + 1);
  return c;
};
const hPmf = (k: number, NN = N, KK = K, nn = n): number => (k < Math.max(0, nn - (NN - KK)) || k > Math.min(nn, KK) ? 0 : (C(KK, k) * C(NN - KK, nn - k)) / C(NN, nn));
const bPmf = (k: number, nn = n, p = K / N): number => C(nn, k) * p ** k * (1 - p) ** (nn - k);
const sumFrom = (f: (k: number) => number, from: number, to: number): number => {
  let s = 0;
  for (let k = from; k <= to; k++) s += f(k);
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
const plain = (t: string): string => t.replace(/ /g, ' ');
const byLabel = (fs: LiveFormula[], label: string): LiveFormula => {
  const f = fs.find((x) => plain(x.result.label) === label);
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

describe('wartości z surowych danych stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const s = at('losowanie', seed).state;
      // pula: dokładnie 12 awarii; kolejność: permutacja 0…59
      expect(Array.from(s.pool).reduce((a, b) => a + b, 0)).toBe(K);
      expect([...s.order].sort((a, b) => a - b)).toEqual(Array.from({ length: N }, (_, i) => i));
      let c = 0;
      for (let i = 0; i < n; i++) c += s.pool[s.order[i]];
      const f1 = at('losowanie', seed).formulas;
      expect(f1[2].result.value).toBeCloseTo((K - c) / (N - n), 12);
      // przeglądy: wartości 0…12
      expect(s.counts.length).toBe(1000);
      expect(s.counts.every((x) => x >= 0 && x <= K)).toBe(true);
      const mean = s.counts.reduce((a, b) => a + b, 0) / 1000;
      const sd = Math.sqrt(s.counts.reduce((a, x) => a + (x - mean) ** 2, 0) / 1000);
      const f3 = at('rozrzut', seed).formulas;
      expect(byLabel(f3, 'średnia z 1 000 przeglądów').result.value).toBeCloseTo(mean, 12);
      expect(byLabel(f3, 'odchylenie z danych').result.value).toBeCloseTo(sd, 3);
      const f4 = at('odpowiedz', seed).formulas;
      expect(f4[2].result.value).toBeCloseTo(s.counts.filter((x) => x >= 6).length / 1000, 12);
      const f2 = at('tysiac', seed).formulas;
      expect(f2[2].result.value).toBeCloseTo(s.counts.filter((x) => x === 4).length / 1000, 12);
      // słupki histogramu: wysokości proporcjonalne do liczby przeglądów
      const bars = at('tysiac', seed).view.actors.find((a) => a.id === 'slupki')!;
      if (bars.kind === 'blocks') {
        const h4 = bars.items.find((b) => b.key === 4)!;
        const h3 = bars.items.find((b) => b.key === 3)!;
        const r = (h4.size as number[])[1] / (h3.size as number[])[1];
        expect(r).toBeCloseTo(s.counts.filter((x) => x === 4).length / s.counts.filter((x) => x === 3).length, 9);
      }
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
  it('krok 5 na siatce suwaka i obu pulach', () => {
    const i = stepIdx('czesc');
    for (const big of [false, true]) {
      for (const nn of [1, 2, 10, 20, 37, 59, 60]) {
        const run = runSteps(lesson, DEFAULT, { n: nn, duza: big });
        const s = run.states[i];
        for (const f of lesson.steps[i - 1].formulas!(s, run.env)) expectShownGivesResult(f, `n=${nn}, duża=${big}`);
        expectArithmetic(richToPlain(resolveText(lesson.steps[i - 1].what, s, run.env)), `n=${nn}`);
      }
    }
  });
  it('wzory piaskownicy, pułapek, zadań i teksty', () => {
    for (const params of <Params[]>[{}, { zwracanie: true }, { N: 10, K: 0, n: 10 }, { N: 500, K: 500, n: 1, k: 0 }, { N: 10, K: 10, n: 500, zwracanie: true, powtorzenia: 100 }]) {
      const env = makeEnv(DEFAULT, params);
      const s = lesson.sandbox.init(env);
      for (const f of lesson.sandbox.formulas!(s, env)) expectShownGivesResult(f, `piaskownica ${JSON.stringify(params)}`);
    }
    for (const t of lesson.traps) {
      for (const p of <Params[]>[{}, { n: 1 }, { n: 60 }, { n: 9000 }]) {
        const env = makeEnv(DEFAULT, p);
        for (const f of t.demo!.formulas!(t.demo!.init(env), env)) expectShownGivesResult(f, `${t.id} ${JSON.stringify(p)}`);
      }
      expectArithmetic(richToPlain(t.body), t.id);
    }
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) expectArithmetic(richToPlain(h), t.id);
    for (const st of lesson.steps) if (st.predict) for (const h of [...st.predict.hints, st.predict.explanation]) expectArithmetic(richToPlain(h), st.predict.id);
  });
});

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('słupki, ogony, średnia, odchylenia, czynnik', () => {
    // 0,036 przy k = 7 (specyfikacja: 0,037 — rachunek daje 0,03644)
    const spec = [0.004, 0.033, 0.115, 0.223, 0.266, 0.207, 0.106, 0.036, 0.008, 0.001];
    spec.forEach((v, k) => expect(Math.abs(hPmf(k) - v)).toBeLessThan(0.0006));
    expect(sumFrom(hPmf, 6, 12)).toBeCloseTo(0.1523, 4);
    expect(sumFrom(bPmf, 6, 20)).toBeCloseTo(0.1958, 4);
    expect(bPmf(4)).toBeCloseTo(0.2182, 4);
    const s2 = at('tysiac', DEFAULT).formulas;
    expect(plain(s2[0].expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' '))).toBe('( 495 × 2 254 848 913 647 ) / 4 191 844 505 805 495');
    expect(s2[0].result.text).toBe('0,266');
    expect(s2[1].result.text).toBe('0,218');
    const s3 = at('rozrzut', DEFAULT);
    expect(s3.what).toContain('20 × 12 / 60 = 4');
    expect(s3.what).toContain('1,789 × 0,823 ≈ 1,473');
    expect(byLabel(s3.formulas, 'czynnik części puli').result.text).toBe('0,8234');
    expect(byLabel(s3.formulas, 'odchylenie bez zwracania').result.text).toBe('1,473');
    const s4 = at('odpowiedz', DEFAULT);
    expect(s4.formulas[0].result.text).toMatch(/^0,152/);
    expect(s4.formulas[1].result.text).toMatch(/^0,19[56]/);
    expect(s4.what).toContain('≈ 0,152 przy losowaniu bez zwracania. Dwumianowy daje 0,196.');
    const s1 = at('losowanie', DEFAULT).formulas;
    expect(s1[1].result.text).toBe('0,127');
    expect(richToPlain(String(resolveText(lesson.question, s4.state, makeEnv(DEFAULT, {}))))).toContain('daje 19,6%');
    expect(lesson.title).toBe('Losujemy z małej puli — czy dwumianowy jeszcze działa?');
    // czynnik dla innych proporcji
    const fac = (NN: number, nn: number): number => Math.sqrt((NN - nn) / (NN - 1));
    expect(fac(2000, 20)).toBeCloseTo(0.995, 3);
    expect(fac(100, 50)).toBeCloseTo(0.711, 3);
    expect(fac(10000, 5000)).toBeCloseTo(0.707, 3);
    expect(fac(10000, 20)).toBeCloseTo(0.999, 3);
    expect(fac(10000, 9000)).toBeCloseTo(0.316, 3);
  });
  it('pułapki: odczyty', () => {
    const d1 = lesson.traps[0].demo!;
    const e1 = makeEnv(DEFAULT, {});
    const r1 = d1.readouts!(d1.init(e1), e1);
    expect(r1.map((r) => r.text)).toEqual(['1,473', '1,789', '1,21 raza', '15,2%', '19,6%']);
    expect(richToPlain(lesson.traps[0].body)).toContain('o ok. 21%');
    const d2 = lesson.traps[1].demo!;
    for (const [nn, f] of [[20, '0,999'], [5000, '0,707'], [9000, '0,316']] as const) {
      const e = makeEnv(DEFAULT, { n: nn });
      expect(d2.readouts!(d2.init(e), e)[1].text).toBe(f);
    }
    expect(richToPlain(lesson.traps[1].body)).toContain('o 29% mniejsze');
  });
  it('piaskownica: powtórzone sesje ≈ 2,9 przy 20 z 60 ze zwracaniem', () => {
    const env = makeEnv(DEFAULT, { zwracanie: true });
    const r = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    const theory = r.find((x) => x.label === 'powtórzone sesje w próbie, wzór')!;
    expect(theory.text).toBe('2,87');
    expect(Math.abs(r.find((x) => x.label.startsWith('powtórzone sesje w próbie, średnio'))!.value! - 2.87)).toBeLessThan(0.15);
    // bez zwracania przy ustawieniach domyślnych: te same przeglądy co w krokach
    const env0 = makeEnv(DEFAULT, {});
    expect(lesson.sandbox.init(env0).counts).toEqual(at('tysiac', DEFAULT).state.counts);
  });
  it('klucze zadań', () => {
    const z1 = lesson.tasks[0] as NumericTask;
    expect(z1.answer).toBeCloseTo(1961256 / 30045015, 12);
    expect(z1.answerText).toBe('0,065');
    expect(z1.mistakes![0].value).toBeCloseTo(0.8 ** 10, 12);
    expect(plain(richToPlain(z1.hints[2]))).toContain('1 961 256 / 30 045 015 ≈ 0,0653');
    const z2 = lesson.tasks[1] as ChoiceTask;
    expect(z2.options.filter((o) => o.correct).map((o) => plain(o.text))).toEqual(['20 z 2 000 sesji']);
    expect(plain(richToPlain(z2.hints[2]))).toContain('20 z 60 → 0,823; 20 z 2 000 → 0,995; 50 z 100 → 0,711; 5 z 10 → 0,745');
    const z4 = lesson.tasks[3];
    expect(z4.kind === 'dobierz-metode' && z4.scenarios.map((s) => s.correct)).toEqual(['hiper', 'dwum', 'dwum', 'zj']);
  });
});

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

describe('teksty prawdziwe przy każdym ziarnie', () => {
  it(
    'krok 1: awarie na tacce i porównanie szansy; kroki 2 i 4: odmiana liczby przeglądów',
    () => {
      for (let seed = 1; seed <= 15; seed++) {
        const s = at('losowanie', seed);
        let c = 0;
        for (let i = 0; i < n; i++) c += s.state.pool[s.state.order[i]];
        const left = (K - c) / (N - n);
        expect(s.what).toContain(`zostało ${K - c} z awarią na 40`);
        expect(s.what).toContain(left < 0.2 - 1e-12 ? 'mniej niż' : left > 0.2 + 1e-12 ? 'więcej niż' : 'tyle samo');
        const x = s.state.counts.filter((v) => v >= 6).length;
        expect(at('odpowiedz', seed).what).toMatch(new RegExp(`(był|były|było) ${x} (przegląd|przeglądy|przeglądów) z co najmniej`));
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── predykcje ─────────────────────────────

describe('predykcje', () => {
  const run = runSteps(lesson, DEFAULT);
  it('szósta sesja: 13% trafione, 20% daleko', () => {
    const pr = lesson.steps[stepIdx('losowanie') - 1].predict!;
    const s = run.states[stepIdx('losowanie')];
    expect(pr.reveal(13, s, run.env).verdict).toBe('trafione');
    const r = pr.reveal(20, s, run.env);
    expect(r.verdict).toBe('daleko');
    expect(richToPlain(r.comment)).toContain('pierwszym losowaniu');
  });
  it('cała pula: 0 trafione, 3,1 daleko', () => {
    const pr = lesson.steps[stepIdx('czesc') - 1].predict!;
    const s = run.states[stepIdx('czesc')];
    expect(pr.reveal(0, s, run.env).verdict).toBe('trafione');
    const r = pr.reveal(3.1, s, run.env);
    expect(r.verdict).toBe('daleko');
    expect(richToPlain(r.comment)).toContain('dwumianowe');
  });
});

// ───────────────────────────── manipulacja ─────────────────────────────

describe('manipulacja: dopasuj n na każdym ustawieniu suwaka', () => {
  it('warunek |średnia z danych − n × 10 / 50| ≤ 0,1, dokładnie jedno n, kierunek w statusie', () => {
    const t = lesson.tasks[2] as ManipulationTask;
    for (const seed of [DEFAULT, 2, 7, 12345]) {
      const base = t.demo.init(makeEnv(seed, {})) as { counts: number[] };
      const m = base.counts.reduce((a, b) => a + b, 0) / 400;
      const ok: number[] = [];
      for (let nn = 1; nn <= 50; nn++) {
        const env = makeEnv(seed, { n: nn });
        const r = t.check(t.demo.init(env), env);
        expect(r.ok, `ziarno ${seed}, n=${nn}`).toBe(Math.abs(m - nn / 5) <= 0.1 + 1e-9);
        if (r.ok) ok.push(nn);
        else expect(richToPlain(r.status)).toContain(m > nn / 5 ? 'zwiększ' : 'zmniejsz');
      }
      expect(ok.length, `ziarno ${seed}`).toBeLessThanOrEqual(1);
      if (seed === DEFAULT) expect(ok).toEqual([15]);
    }
  });
});

// ───────────────────────────── animacje i scena ─────────────────────────────

describe('animacje', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; bez migania; podpisy w kadrze; szybkie klatki', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        if (!step.animate) return;
        expect(step.animate.frame(run.states[i], run.states[i + 1], 0, run.env)).toEqual(run.views[i]);
        expect(step.animate.frame(run.states[i], run.states[i + 1], 1, run.env)).toEqual(run.views[i + 1]);
        for (const t of [0.05, 0.3, 0.5, 0.7, 0.9]) expect(labelProblems(step.animate.frame(run.states[i], run.states[i + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
        const t0 = performance.now();
        for (let f = 1; f < 20; f++) step.animate.frame(run.states[i], run.states[i + 1], f / 20, run.env);
        expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });
  it('krok 1: w połowie animacji połowa sesji na tacce, sesja w locie ma numer z kolejności', () => {
    const run = runSteps(lesson, DEFAULT);
    const i = stepIdx('losowanie');
    const f = lesson.steps[i - 1].animate!.frame(run.states[i - 1], run.states[i], 0.525, run.env);
    const blocks = f.actors.find((a) => a.id === 'sesje');
    const s = run.states[i] as State;
    expect(blocks?.kind === 'blocks' && blocks.items.find((b) => b.glow)!.key).toBe(s.order[10]);
  });
});

function demoViews(demo: Demo<unknown>, params: Params[], seed = DEFAULT): SceneSpec[] {
  return params.map((p) => {
    const env = makeEnv(seed, p);
    return demo.view(demo.init(env), env);
  });
}

describe('podpisy w kadrze, bez nachodzenia', () => {
  it('kroki (z suwakiem n i dużą pulą)', () => {
    for (const seed of SEEDS) {
      for (const params of <Params[]>[{}, { n: 1 }, { n: 60 }, { n: 60, duza: true }, { n: 37, duza: true }]) {
        runSteps(lesson, seed, params).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${JSON.stringify(params)}, pozycja ${i}`)).toEqual([]));
      }
    }
  });
  it('piaskownica', () => {
    const variants: Params[] = [{}, { zwracanie: true }, { N: 10, K: 0, n: 1 }, { N: 500, K: 250, n: 500, k: 500 }, { N: 500, K: 100, n: 100, powtorzenia: 5000 }, { N: 10, K: 10, n: 10 }];
    demoViews(lesson.sandbox, variants).forEach((v, i) => expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${i}`)).toEqual([]));
  });
  it('pułapki i zadania', () => {
    const t1 = demoViews(lesson.traps[0].demo!, [{}, { model: 'hiper' }, { n: 1 }, { n: 60 }]);
    const t2 = demoViews(lesson.traps[1].demo!, [20, 50, 100, 200, 500, 1000, 2000, 5000, 9000].map((nn) => ({ n: nn })));
    [...t1, ...t2].forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `pułapka, widok ${i}`)).toEqual([]));
    const z3 = (lesson.tasks[2] as ManipulationTask).demo;
    demoViews(z3, [{ n: 1 }, { n: 5 }, { n: 15 }, { n: 16 }, { n: 50 }]).forEach((v, i) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `zadanie 3, widok ${i}`)).toEqual([]));
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it('4 awarie na tacce, 145–160 przeglądów z ≥ 6, szczyt danych w koszyku 4, średnia danych zadania 3 bliska 3', () => {
    const s = at('losowanie', DEFAULT).state;
    let c = 0;
    for (let i = 0; i < n; i++) c += s.pool[s.order[i]];
    expect(c).toBe(4);
    const tail = s.counts.filter((x) => x >= 6).length;
    expect(tail).toBeGreaterThanOrEqual(145);
    expect(tail).toBeLessThanOrEqual(160);
    const t = new Array(13).fill(0);
    s.counts.forEach((x) => t[x]++);
    expect(t.flatMap((v, k) => (v === Math.max(...t) ? [k] : []))).toEqual([4]);
    const z3 = (lesson.tasks[2] as ManipulationTask).demo.init(makeEnv(DEFAULT, {})) as { counts: number[] };
    expect(Math.abs(z3.counts.reduce((a, b) => a + b, 0) / 400 - 3)).toBeLessThan(0.05);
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
    expect(ids.length).toBeGreaterThanOrEqual(4);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    for (const id of ['losowanie bez zwracania', 'losowanie ze zwracaniem', 'rozkład hipergeometryczny']) expect(findTerm(id)?.lessons).toContain('3.4');
  });
});

// ───────────────────────────── poprawki po kontroli ─────────────────────────────

describe('poprawki po kontroli', () => {
  it('zadanie 3: przy niektórych ziarnach pasuje sąsiednie n, a teksty nie twierdzą stałej odpowiedzi', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = lesson.tasks[2] as ManipulationTask;
    const answers = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const ok: number[] = [];
      for (let nn = 12; nn <= 18; nn++) {
        const env = makeEnv(seed, { n: nn });
        if (t.check(t.demo.init(env), env).ok) ok.push(nn);
      }
      expect(ok.length, `ziarno ${seed}`).toBe(1);
      answers.add(ok[0]);
    }
    expect(answers.size).toBeGreaterThan(1);
    expect(t.explanation).not.toContain('Przeglądy brały');
    expect(t.explanation).toContain('pasuje sąsiednie n — model dopasowujemy do danych, nie do prawdy');
    expect(t.hints[2]).toContain('sprawdź odczyt i w razie potrzeby sąsiednie n');
  });
  it('krok 3: „pewniejszy” tylko przy próbie większej niż jedna sesja', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const why = lesson.steps.map((s, k) => richToPlain(resolveText(s.why, states[k + 1], env))).join('\n');
    expect(why).not.toContain('zawsze daje pewniejszy');
    expect(why).toContain('Przy jednej sesji obie metody to to samo.');
  });
});
