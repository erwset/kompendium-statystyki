/**
 * Lekcja 3.8 „Rozkład jednostajny” — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości wzorów i tekstów przeliczone z surowych liczb generatora inną drogą.
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Liczby i klucze ze specyfikacji (sprawdzone w Pythonie).
 *   5. Teksty zależne od losowania, manipulacja na siatce suwaków, predykcje, animacje, podpisy, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { fmtInt, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.8/lesson';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const fmtOne = (x: number): string => (Math.round(x * 10) / 10).toFixed(1).replace('.', ',');

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const pl = (x: number, d: number): string => x.toFixed(d).replace('.', ',');

/** Dane wprost z generatora: potomek strumienia 0 (liczby) i 1 (chwile zdarzeń w 200 000 ms). */
function world(seed: number) {
  const a = new Rng(seed, 0).fork();
  const u = Array.from({ length: 10000 }, () => a.float());
  const b = new Rng(seed, 1).fork();
  const t = Array.from({ length: 2000 }, () => 200000 * b.float());
  const last = t.map((x) => x % 100);
  const near = last.map((d) => (d > 50 ? d - 100 : d));
  return { u, t, last, near };
}
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const sdPop = (xs: number[]): number => Math.sqrt(avg(xs.map((x) => (x - avg(xs)) ** 2)));

const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
function at(id: string, seed: number, params: Params = {}) {
  const run = runSteps(lesson, seed, params);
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
    if (t === '(' || t === 'pierwiastek z (') {
      const v = sum();
      expect(toks[k++]).toBe(')');
      return t === '(' ? v : Math.sqrt(v);
    }
    return typeof t === 'string' ? Number(t) : parseNumber(t.text)!;
  };
  return sum();
}
function expectShownGivesResult(f: LiveFormula, where: string): void {
  if (f.expr.length === 1) return;
  const d = (/,(\d+)/.exec(f.result.text)?.[1] ?? '').length;
  const v = evalShown(f);
  expect(Math.round(v * 10 ** d * (1 + 1e-12)) / 10 ** d, `${where}: ${f.result.label}`).toBeCloseTo(parseNumber(f.result.text)!, 9);
}

// ───────────────────────────── wartości z surowych danych ─────────────────────────────

describe('wartości z surowych danych (inna droga niż model.ts)', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const w = world(seed);
      const c = w.u.filter((x) => x >= 0.2 && x < 0.5).length;
      const s1 = at('maszyna', seed);
      expect(s1.what).toMatch(new RegExp(`wypad(ła|ły|ło) ${fmtInt(c)} liczb`));
      expect(byLabel(s1.formulas, 'odsetek w tym').result.value).toBeCloseTo(c / 10000, 12);
      expect(at('spoznienie', seed).what).toContain(`średnie spóźnienie ${pl(avg(w.last), 1)} ms`);
      const s5 = at('dystrybuanta', seed, { x: 37 });
      expect(byLabel(s5.formulas, 'część poniżej x w tym').result.value).toBeCloseTo(w.last.filter((x) => x < 37).length / 2000, 12);
      const s6 = at('najblizszy', seed);
      expect(s6.what).toContain(`ostatni zapis ${pl(sdPop(w.last), 1)} ms, najbliższy ${pl(sdPop(w.near), 1)} ms`);
      expect(s6.what).toContain(`średni błąd bez znaku ${pl(avg(w.last), 1)} ms i ${pl(avg(w.near.map(Math.abs)), 1)} ms`);
    });
  }
});

describe('pokazane składniki dają pokazany wynik', () => {
  it(
    'wzory i działania w tekstach kroków (ziarna 1–20)',
    () => {
      for (let seed = 1; seed <= 20; seed++) {
        const params = { poczatek: [0, 10, 200, 150][seed % 4], koniec: [100, 20, 300, 160][seed % 4], x: [80, 0, 100, 33][seed % 4] };
        const run = runSteps(lesson, seed, params);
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
    for (const p of [{}, { rodzaj: 'przedzial', poczatek: 500, koniec: 10, skladniki: 12 }, { rodzaj: 'najblizszy', krok: 1000, skladniki: 3, predkosc: 0 }, { rodzaj: 'ostatni', krok: 10, skladniki: 2 }] as Params[]) {
      const env = makeEnv(DEFAULT, p);
      for (const f of lesson.sandbox.formulas!(lesson.sandbox.init(env), env)) expectShownGivesResult(f, `piaskownica ${JSON.stringify(p)}`);
    }
    for (const [i, params] of [[0, { skladniki: 1 }], [0, { skladniki: 12 }], [1, {}]] as Array<[number, Params]>) {
      const d = lesson.traps[i].demo!;
      const env = makeEnv(DEFAULT, params);
      for (const f of d.formulas!(d.init(env), env)) expectShownGivesResult(f, `pułapka ${i + 1}`);
    }
    const z2 = lesson.tasks[1] as PredictTask;
    const env = makeEnv(DEFAULT, {});
    for (const f of z2.demo!.formulas!(z2.demo!.init(env), env)) expectShownGivesResult(f, 'zadanie 2');
    for (const t of lesson.tasks) {
      for (const h of [...t.hints, t.explanation]) expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
      if (t.kind === 'znajdz-blad') for (const s of [...t.segments.map((x) => x.why), t.correctReasoning]) expectArithmetic(richToPlain(s), t.id);
      if (t.kind === 'liczbowe') for (const s of t.solution) expectArithmetic(richToPlain(s), t.id);
    }
    for (const t of lesson.traps) expectArithmetic(richToPlain(t.body + ' ' + t.claim), `pułapka ${t.id}`);
    for (const st of lesson.steps) if (st.predict) for (const h of [...st.predict.hints, st.predict.explanation]) expectArithmetic(richToPlain(h), st.predict.id);
  });
});

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('kroki: 0,3; 0,01; 50 i 28,9; 833; 0,8 i 0,2; mediana i p90; najbliższy; centymetry', () => {
    expect(at('maszyna', DEFAULT).what).toContain('(0,5 − 0,2) / 1 = 0,3');
    expect(at('gestosc', DEFAULT).what).toContain('wysokość = 1 / 100 = 0,01 na ms');
    const s4 = at('srednia', DEFAULT).what;
    expect(s4).toContain('(0 + 100) / 2 = 50 ms');
    expect(s4).toContain('100 / 3,46 = 28,9 ms');
    expect(s4).toContain('50 × 50 / 3 = 833');
    const s5 = at('dystrybuanta', DEFAULT).what;
    expect(s5).toContain('80 / 100 = 0,8, więc powyżej 80 ms leży 1 − 0,8 = 0,2');
    expect(s5).toContain('mediana = 0,5 × 100 = 50 ms, p90 = 0,9 × 100 = 90 ms');
    const s6 = at('najblizszy', DEFAULT).what;
    expect(s6).toContain('od −50 do +50 ms');
    expect(s6).toContain('(0 + 50) / 2 = 25 ms zamiast 50 ms');
    const s7 = at('odpowiedz', DEFAULT).what;
    expect(s7).toContain('5 × 0,05 = 0,25 m, czyli średnio 25 cm');
    expect(s7).toContain('5 × 0,1 = 0,5 m');
    expect(s7).toContain('5 × 0,025 = 0,125 m (12,5 cm)');
    expect(s7).toContain('5 × 0,05 = 0,25 m.');
    expect(at('gdzie', DEFAULT).what).toContain('1 / 3,46 = 0,29 ms');
    expect(lesson.title).toBe('O ile spóźnia się zapis co 100 ms?');
  });
  it('pułapki: trójkąt i dzwon, 13,3 i 15,4 ms', () => {
    const [t1, t2] = lesson.traps;
    expect(richToPlain(t1.body)).toContain('1,414 × 28,87 = 40,8 ms');
    expect(richToPlain(t2.claim)).toMatch(/1\s000 \/ 75 = 13,3 ms/);
    expect(richToPlain(t2.body)).toContain('≈ 15,4 ms');
    const env = makeEnv(DEFAULT, {});
    const f = t2.demo!.formulas!(t2.demo!.init(env), env);
    expect(byLabel(f, 'średni czas klatki').result.text).toBe('15,4');
    // dzwon przy 12 składnikach: brzegi pustoszeją, przy jednym — ok. 20% w skrajnych pasach
    const shares = [1, 2, 12].map((k) => {
      const e = makeEnv(DEFAULT, { skladniki: k });
      const r = t1.demo!.readouts!(t1.demo!.init(e), e);
      return r.find((x) => x.label.startsWith('część sum'))!.value!;
    });
    expect(Math.abs(shares[0] - 0.2)).toBeLessThan(0.03);
    expect(shares[1]).toBeLessThan(0.05);
    expect(shares[2]).toBeLessThan(0.002);
  });
  it('klucze zadań', () => {
    const [z1, z2, , z4, z5] = lesson.tasks as [NumericTask, PredictTask, ManipulationTask, MethodTask, FindErrorTask];
    expect(z1.answer).toBeCloseTo(250 / Math.sqrt(12), 12);
    expect(z1.answerText).toBe('72,2 ms');
    expect(z1.mistakes!.map((m) => +m.value.toFixed(2))).toEqual([125, 62.5, 144.34, 20.83]);
    const env = makeEnv(DEFAULT, {});
    const st = z2.demo!.init(env);
    expect(z2.reveal(3.3, st, env).truthText).toContain('ze wzoru 3,33 m');
    expect([3.33, 2.9, 3.8, 5, 4.5, 8].map((g) => z2.reveal(g, st, env).verdict)).toEqual(['trafione', 'trafione', 'trafione', 'daleko', 'blisko', 'daleko']);
    // nazwana pomyłka „połowa korytarza” (4,7–5,3 m) zawsze „daleko”, także w progu „blisko”
    for (const g of [4.7, 4.8, 5.3]) expect(z2.reveal(g, st, env).verdict, `wpis ${g}`).toBe('daleko');
    expect(Object.fromEntries(z4.scenarios.map((s) => [s.id, s.correct]))).toEqual({ chwila: 'ciagly', start: 'dyskretny', serwer: 'male', suma: 'suma', znacznik: 'ciagly' });
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['klatka', 'zapis']);
  });
  it('ściąga: wyniki Pythona, SQL na projekt.stacja.*', () => {
    expect(richToPlain(lesson.sheet.python[0].note!)).toContain('średnia 50 i odchylenie 28,87; 0 i 28,87; 0,2, 50 i 90; 0,25 i 0,5');
    expect(lesson.sheet.sql[0].code).toContain('`projekt.stacja.zdarzenia`');
    expect(lesson.sheet.sql[0].code).toContain('`projekt.stacja.probki_pozycji`');
    // kolumny z karty: sesja_id i czas w zdarzenia oraz probki_pozycji
    expect(lesson.sheet.sql[0].code).not.toMatch(/\.sesja\b|z\.czas_zdarzenia/);
    expect(lesson.sheet.sql[0].code).toContain('p.sesja_id = z.sesja_id');
    const perc = lesson.sheet.words.find((w) => w.name === 'percentyl')!;
    expect(perc.formula).toContain('rząd percentyla (jako ułamek)');
    expect(richToPlain(perc.note ?? '')).toContain('0 + 0,9 × 100 = 90 ms');
    expect(lesson.sheet.csharp).toBeUndefined();
  });
});

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

describe('teksty prawdziwe przy każdym ziarnie', () => {
  it(
    'krok 1: zdanie o pasie 3 000 ± 46 (ziarna 1–30)',
    () => {
      for (let seed = 1; seed <= 30; seed++) {
        const c = world(seed).u.filter((x) => x >= 0.2 && x < 0.5).length;
        const why = at('maszyna', seed).why;
        expect(why).toContain(Math.abs(c - 3000) <= 46 ? 'mieści się w tym pasie' : 'trochę poza pasem');
      }
    },
    LESSON_TEST_TIMEOUT,
  );
  it('krok 2: koniec przed początkiem zostaje odsunięty o 10 ms', () => {
    const s = at('gestosc', DEFAULT, { poczatek: 200, koniec: 50 });
    expect(s.state.hi).toBe(210);
    expect(s.what).toContain('ustawiliśmy go na 210 ms');
  });
});

// ───────────────────────────── manipulacja i predykcje ─────────────────────────────

describe('zadanie 3: status prawdziwy przy każdym ustawieniu suwaków', () => {
  it('ok ⇔ oba brzegi najwyżej 3 ms od brzegów danych', () => {
    const t = lesson.tasks[2] as ManipulationTask;
    for (const seed of SEEDS) {
      const r = new Rng(seed, 500).fork();
      const v = Array.from({ length: 1000 }, () => 40 + 120 * r.float());
      const mn = Math.min(...v);
      const mx = Math.max(...v);
      let hits = 0;
      const as = [0, 20, ...Array.from({ length: 21 }, (_, i) => 30 + i), 60, 100];
      const bs = [100, 120, ...Array.from({ length: 21 }, (_, i) => 150 + i), 200, 250];
      for (const a of as) {
        for (const b of bs) {
          const env = makeEnv(seed, { poczatek: a, koniec: b });
          const res = t.check(t.demo.init(env), env);
          const ok = Math.abs(a - mn) <= 3 && Math.abs(b - mx) <= 3;
          expect(res.ok, `ziarno ${seed}, ${a}–${b}`).toBe(ok);
          const st = richToPlain(res.status);
          if (Math.abs(a - mn) > 3) expect(st).toContain(a < mn ? 'początek wystaje w lewo' : 'początek wchodzi w dane');
          if (ok) hits++;
        }
      }
      expect(hits).toBeGreaterThan(0);
    }
    const env = makeEnv(DEFAULT, t.samples.correct);
    expect(t.check(t.demo.init(env), env).ok).toBe(true);
  });
});

describe('predykcje', () => {
  const run = runSteps(lesson, DEFAULT);
  it('odcinek: 30 trafione, 50 i 20 daleko z wyjaśnieniem', () => {
    const pr = lesson.steps[0].predict!;
    const s = run.states[1];
    expect(pr.reveal(30, s, run.env).verdict).toBe('trafione');
    expect(richToPlain(pr.reveal(50, s, run.env).comment)).toContain('połowa osi');
    expect(pr.reveal(50, s, run.env).verdict).toBe('daleko');
    expect(richToPlain(pr.reveal(20, s, run.env).comment)).toContain('początek odcinka');
    for (const g of [17, 20, 23, 47, 53]) expect(pr.reveal(g, s, run.env).verdict, `wpis ${g}`).toBe('daleko');
    expect(pr.reveal(25, s, run.env).verdict).toBe('blisko');
  });
  it('średnie spóźnienie: 50 trafione, 100 daleko', () => {
    const k = stepIdx('spoznienie');
    const pr = lesson.steps[k - 1].predict!;
    expect(pr.reveal(50, run.states[k], run.env).verdict).toBe('trafione');
    expect(pr.reveal(100, run.states[k], run.env).verdict).toBe('daleko');
  });
  it('najbliższy zapis: „bez zmian” trafione, „o połowę” daleko', () => {
    const k = stepIdx('najblizszy');
    const pr = lesson.steps[k - 1].predict!;
    expect(pr.reveal('bez', run.states[k], run.env).verdict).toBe('trafione');
    expect(pr.reveal('polowa', run.states[k], run.env).verdict).toBe('daleko');
  });
});

// ───────────────────────────── animacje i scena ─────────────────────────────

describe('animacje', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; podpisy w kadrze; bez migania aktorów; klatka szybka', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        if (!step.animate) return;
        expect(step.animate.frame(run.states[i], run.states[i + 1], 0, run.env)).toEqual(run.views[i]);
        expect(step.animate.frame(run.states[i], run.states[i + 1], 1, run.env)).toEqual(run.views[i + 1]);
        for (const t of [0.05, 0.3, 0.5, 0.7, 0.95]) {
          expect(labelProblems(step.animate.frame(run.states[i], run.states[i + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
        }
        const t0 = performance.now();
        for (let j = 0; j < 10; j++) step.animate.frame(run.states[i], run.states[i + 1], 0.41 + j / 100, run.env);
        expect((performance.now() - t0) / 10, `${step.id}: czas klatki`).toBeLessThan(8);
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });
});

function demoViews(demo: Demo<unknown>, params: Params[], seed = DEFAULT): SceneSpec[] {
  return params.map((p) => {
    const env = makeEnv(seed, p);
    return demo.view(demo.init(env), env);
  });
}

describe('podpisy w kadrze, bez nachodzenia', () => {
  it('kroki (suwaki na końcach)', () => {
    for (const seed of SEEDS) {
      for (const params of [{}, { poczatek: 0, koniec: 20, x: 0 }, { poczatek: 200, koniec: 300, x: 100 }, { poczatek: 100, koniec: 50, x: 50 }] as Params[]) {
        runSteps(lesson, seed, params).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${JSON.stringify(params)}, pozycja ${i}`)).toEqual([]));
      }
    }
  });
  it('piaskownica', () => {
    const grid: Params[] = [];
    for (const rodzaj of ['ostatni', 'najblizszy', 'przedzial']) for (const skladniki of [1, 2, 12]) for (const krok of [10, 1000]) grid.push({ rodzaj, skladniki, krok, poczatek: 500, koniec: 1000, percentyl: krok === 10 ? 1 : 99 });
    demoViews(lesson.sandbox as Demo<unknown>, grid).forEach((v, i) => expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(grid[i])}`)).toEqual([]));
  });
  it('pułapki i zadania', () => {
    for (const seed of SEEDS) {
      const t1 = demoViews(lesson.traps[0].demo!, [1, 2, 3, 12].map((k) => ({ skladniki: k })), seed);
      const t2 = demoViews(lesson.traps[1].demo!, [{}], seed);
      [...t1, ...t2].forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `ziarno ${seed}, pułapka, widok ${i}`)).toEqual([]));
      const z3 = lesson.tasks[2] as ManipulationTask;
      demoViews(z3.demo, [{ poczatek: 0, koniec: 100 }, { poczatek: 40, koniec: 160 }, { poczatek: 100, koniec: 250 }], seed).forEach((v, i) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `zadanie 3, widok ${i}`)).toEqual([]));
      demoViews((lesson.tasks[1] as PredictTask).demo!, [{}], seed).forEach((v) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, 'zadanie 2')).toEqual([]));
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
    lesson.tasks.forEach((t) => texts.push(t.explanation, t.prompt, ...(t.kind === 'znajdz-blad' ? [t.correctReasoning] : [])));
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(6);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    for (const id of ['rozkład jednostajny', 'dystrybuanta']) expect(findTerm(id)?.lessons).toContain('3.8');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it('kryteria wyboru ziarna', () => {
    const w = world(DEFAULT);
    const c = w.u.filter((x) => x >= 0.2 && x < 0.5).length;
    expect(Math.abs(c - 3000)).toBeLessThanOrEqual(46);
    for (let b = 0; b < 10; b++) expect(Math.abs(w.u.filter((x) => Math.floor(x * 10) === b).length - 1000)).toBeLessThanOrEqual(60);
    expect(Math.abs(avg(w.last) - 50)).toBeLessThanOrEqual(1);
    expect(Math.abs(sdPop(w.last) - sdPop(w.near))).toBeLessThanOrEqual(0.6);
    const vis = w.t.filter((x) => x < 1000).length;
    expect(vis).toBeGreaterThanOrEqual(8);
    expect(vis).toBeLessThanOrEqual(12);
  });
});

describe('3.8 — poprawki po recenzji: odchylenie z tych samych zaokrągleń', () => {
  it('piaskownica: wzór i odczyt „ze wzoru” zgodne (3,464 × 28,87 = 100,0; 1 000 / 3,464 = 288,7)', () => {
    for (const p of [{ skladniki: 12 }, { skladniki: 1, krok: 1000 }, { rodzaj: 'przedzial', poczatek: 0, koniec: 1000 }, { skladniki: 5 }, {}] as Params[]) {
      const env = makeEnv(DEFAULT, p);
      const s = lesson.sandbox.init(env);
      const fs = lesson.sandbox.formulas!(s, env);
      const last = fs[fs.length - 1];
      const rd = lesson.sandbox.readouts!(s, env).find((r) => r.label === 'odchylenie — ze wzoru')!;
      expect(fmtOne(last.result.value), JSON.stringify(p)).toBe(rd.text);
    }
  });
  it('pułapka 1: odczyt odchylenia ze wzoru równy wynikowi wzoru; ln objaśniony w uwadze', () => {
    const d = lesson.traps[0].demo!;
    for (const k of [1, 2, 3, 12]) {
      const env = makeEnv(DEFAULT, { skladniki: k });
      const s = d.init(env);
      const f = d.formulas!(s, env)[1];
      const rd = d.readouts!(s, env).find((r) => r.label === 'odchylenie — ze wzoru (ms)')!;
      expect(f.result.text).toBe(rd.text);
    }
    const f2 = lesson.traps[1].demo!.formulas!(lesson.traps[1].demo!.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {}))[1];
    expect(f2.expr.some((t) => typeof t !== 'string' && t.label.includes('logarytm'))).toBe(false);
    expect(richToPlain(f2.note ?? '')).toContain('ln(4) = 1,386');
  });
});
