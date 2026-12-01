/**
 * Lekcja 3.5 „Rozkład Poissona” — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości wzorów i tekstów przeliczone z surowych liczb generatora inną drogą (własne odwracanie dystrybuanty).
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Liczby i klucze ze specyfikacji (sprawdzone w scipy).
 *   5. Teksty zależne od losowania, manipulacja na każdym ustawieniu, predykcje, animacje, podpisy, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { fmtInt, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.5/lesson';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const T = fmtInt(1440);

/** Poisson przez odwracanie: pmf liczone rekurencją p(k) = p(k − 1) × średnia / k. */
function inv(u: number, mean: number): number {
  let p = Math.exp(-mean);
  let c = p;
  let k = 0;
  while (c < u && k < 1000) {
    k++;
    p *= mean / k;
    c += p;
  }
  return k;
}
/** Minuty doby wprost z generatora: potomek strumienia 0 (pierwszy — liczby, trzeci — plasterki). */
function world(seed: number, rate = 2.5) {
  const parent = new Rng(seed, 0);
  const a = parent.fork();
  const u = Array.from({ length: 1440 }, () => a.float());
  parent.fork();
  const sl = parent.fork();
  const slices = Array.from({ length: 600 }, () => sl.float());
  return { c: u.map((x) => inv(x, rate)), slices };
}
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const varPop = (xs: number[]): number => avg(xs.map((x) => (x - avg(xs)) ** 2));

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
  const f = fs.find((x) => x.result.label.startsWith(label));
  expect(f, `brak wzoru „${label}”`).toBeDefined();
  return f!;
};

/** Wartość wzoru z LICZB NA EKRANIE: + − × /, nawiasy, „pierwiastek z (”, „e do potęgi (”. */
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
    if (t === '(' || t === 'pierwiastek z (' || t === 'e do potęgi (') {
      const v = sum();
      expect(toks[k++]).toBe(')');
      return t === '(' ? v : t === 'e do potęgi (' ? Math.exp(v) : Math.sqrt(v);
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
      const { c, slices } = world(seed);
      const hour = c.slice(0, 60);
      const empty = hour.filter((x) => x === 0).length;
      const sum = hour.reduce((a, b) => a + b, 0);
      const s1 = at('maszyna', seed);
      expect(s1.what).toContain(`pustych minut ${empty}, najwięcej w jednej minucie — ${Math.max(...hour)} `);
      expect(byLabel(s1.formulas, 'średnio błędów').result.value).toBeCloseTo(sum / 60, 12);
      const hits = slices.slice(0, 10).filter((x) => x < 0.25).length;
      expect(at('plasterki', seed).what).toContain(`przykładowa minuta: ${hits} z 10 plasterków`);
      const alarms = c.filter((x) => x >= 7).length;
      expect(byLabel(at('odpowiedz', seed).formulas, 'odsetek minut').result.value).toBeCloseTo(alarms / 1440, 12);
      const idx = byLabel(at('rozpoznanie', seed).formulas, 'wskaźnik rozproszenia').result.value;
      expect(Math.abs(idx - varPop(c) / avg(c))).toBeLessThan(0.003);
      // krok 5 przy tempie 4 i oknie 3: te same liczby z generatora, inna średnia
      const s5 = at('okno', seed, { tempo: 4, okno: 3 });
      expect(s5.what).toContain(`W tej symulacji: średnia ${avg(world(seed, 12).c).toFixed(2).replace('.', ',')}`);
    });
  }
});

describe('pokazane składniki dają pokazany wynik', () => {
  it(
    'wzory i działania w tekstach kroków (ziarna 1–20)',
    () => {
      for (let seed = 1; seed <= 20; seed++) {
        const params = { plasterki: [10, 60, 600][seed % 3], tempo: [0.1, 2.5, 7.3, 30][seed % 4], okno: [1, 10, 37, 60][seed % 4] };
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
    for (const p of [{}, { tempo: 0.1, okno: 1, okna: 100, prog: 1 }, { tempo: 30, okno: 60, okna: 10000, prog: 100, paczki: true, rozmiar: 10, rytm: true }, { okno: 7, rytm: true, paczki: true, rozmiar: 5 }] as Params[]) {
      const env = makeEnv(DEFAULT, p);
      for (const f of lesson.sandbox.formulas!(lesson.sandbox.init(env), env)) expectShownGivesResult(f, `piaskownica ${JSON.stringify(p)}`);
    }
    for (const [i, params] of [[0, { paczki: false }], [0, { paczki: true }], [1, { rytm: false }], [1, { rytm: true }]] as Array<[number, Params]>) {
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
    }
    for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), `pułapka ${t.id}`);
    for (const st of lesson.steps) if (st.predict) for (const h of [...st.predict.hints, st.predict.explanation]) expectArithmetic(richToPlain(h), st.predict.id);
  });
});

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('słupki, P(2), puste minuty, plasterki, odchylenie, próg 7', () => {
    const s2 = at('doba', DEFAULT);
    expect(s2.what).toContain('0,082; 0,205; 0,257; 0,214; 0,134; 0,067; 0,028');
    expect(s2.what).toContain('6,25 / 2 × 0,0821 = 0,257');
    expect(byLabel(s2.formulas, 'szansa dokładnie 2').result.text).toBe('0,257');
    const pe = lesson.steps[0].predict!;
    expect(richToPlain(pe.hints[2])).toContain('60 × 0,0821 = 4,9');
    const s3 = at('plasterki', DEFAULT);
    expect(s3.why).toContain('10 plasterkach — 0,037, przy 60 plasterkach — 0,005, przy 600 plasterkach — 0,0005');
    expect(at('rozrzut', DEFAULT).what).toContain('≈ 1,58');
    expect(at('rozrzut', DEFAULT).what).toContain('10 × 0,25 × 0,75 = 1,875');
    expect(at('okno', DEFAULT).why).toContain('odchylenie 5, a nie 10 × 1,58 = 15,8');
    const s6 = at('odpowiedz', DEFAULT);
    expect(s6.what).toContain('1 − 0,9858 = 0,0142');
    expect(s6.what).toContain(`${T} × 0,0142 = 20,4`);
    expect(s6.what).toContain('ok. 20 razy na dobę');
  });
  it('pułapki: paczki 12,5 i ok. 130 minut, rytm ok. 110 i ok. 25 o 20:00', () => {
    const [t1, t2] = lesson.traps;
    expect(richToPlain(t1.body)).toContain('0,5 × 25 = 12,5');
    expect(richToPlain(t1.body)).toContain('ok. 130 na dobę zamiast 20');
    const env = makeEnv(DEFAULT, { paczki: true });
    const f = t1.demo!.formulas!(t1.demo!.init(env), env);
    expect(byLabel(f, 'minut z co najmniej 7').result.text).toBe('129,9');
    expect(richToPlain(t2.body)).toContain('ok. 110 zamiast 20');
    expect(richToPlain(t2.body)).toContain('ok. 25 w samej godzinie 20:00');
    expect(richToPlain(t2.body)).toContain('spada do 0,25');
  });
  it('klucze zadań', () => {
    const [z1, z2, , z4, z5] = lesson.tasks as [NumericTask, PredictTask, ManipulationTask, MethodTask, FindErrorTask];
    expect(z1.answer).toBeCloseTo(Math.exp(-4), 12);
    expect(z1.answerText).toBe('0,0183');
    expect(z1.tolerance).toBe(0.001);
    expect(z1.mistakes!.map((m) => +m.value.toFixed(4))).toEqual([0.6065, 0.0039]);
    expect(Math.abs(Math.exp(-0.5) ** 8 - z1.answer)).toBeLessThan(z1.tolerance);
    const env = makeEnv(DEFAULT, {});
    expect(z2.reveal(12, z2.demo!.init(env), env).truthText).toContain('ze wzoru 11,7 minuty');
    expect([5, 6, 20, 21, 0].map((g) => z2.reveal(g, z2.demo!.init(env), env).verdict)).toEqual(['blisko', 'trafione', 'trafione', 'blisko', 'daleko']);
    expect(Object.fromEntries(z4.scenarios.map((s) => [s.id, s.correct]))).toEqual({ teleporty: 'poisson', bledy: 'nadm', sesje: 'dwum', czy: 'zj', rzadki: 'poisson' });
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['czesciej', 'przyczyna']);
    expect(richToPlain(z5.correctReasoning)).toContain('180 / 25 = 7,2');
  });
  it('ściąga: wyniki scipy w uwadze, SQL na projekt.stacja.zdarzenia', () => {
    expect(richToPlain(lesson.sheet.python[0].note!)).toContain('0,0821 i 0,2565; 0,0142; 20,4; 2,5, 2,5 i 1,58');
    expect(lesson.sheet.sql.every((s) => s.code.includes('`projekt.stacja.zdarzenia`') && s.code.includes('LEFT JOIN'))).toBe(true);
    expect(lesson.sheet.csharp).toBeUndefined();
  });
});

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

describe('teksty prawdziwe przy każdym ziarnie', () => {
  it(
    'krok 1 (puste minuty) i krok 7 (wskaźnik) na ziarnach 1–30',
    () => {
      for (let seed = 1; seed <= 30; seed++) {
        const { c } = world(seed);
        const empty = c.slice(0, 60).filter((x) => x === 0).length;
        const why = at('maszyna', seed).why;
        if (empty === 0) expect(why).toContain('żadna minuta nie została pusta');
        else expect(why).toMatch(new RegExp(`w tej godzinie ${empty} minut[ay]? zosta(ła|ły|ło) bez błędu`));
        const idx = Math.round((varPop(c) / avg(c)) * 100) / 100;
        const w = at('rozpoznanie', seed).what;
        if (idx >= 0.9 && idx <= 1.1) expect(w).toContain('blisko 1');
        else expect(w).toContain('zdarza się rzadko');
      }
    },
    LESSON_TEST_TIMEOUT,
  );
  it('krok 5: zdanie o kształcie zgodne ze średnią', () => {
    expect(at('okno', DEFAULT, { tempo: 0.5, okno: 1 }).what).toContain('Mała średnia');
    expect(at('okno', DEFAULT, { tempo: 2.5, okno: 10 }).what).toContain('prawie jak dzwon');
    expect(at('okno', DEFAULT, { tempo: 2.5, okno: 2 }).what).toContain('Garb odsunięty');
  });
});

// ───────────────────────────── manipulacja i predykcje ─────────────────────────────

describe('zadanie 3: status prawdziwy przy każdym ustawieniu suwaka', () => {
  it('ok ⇔ |tempo − średnia| ≤ 0,1; kierunek podpowiedzi zgodny z danymi', () => {
    const t = lesson.tasks[2] as ManipulationTask;
    for (const seed of SEEDS) {
      const r = new Rng(seed, 500).fork();
      const m = avg(Array.from({ length: 500 }, () => inv(r.float(), 3.2)));
      let hits = 0;
      for (let j = 10; j <= 160; j++) {
        const rate = j / 20;
        const env = makeEnv(seed, { tempo: rate });
        const res = t.check(t.demo.init(env), env);
        const ok = Math.abs(rate - m) <= 0.1 + 1e-9;
        expect(res.ok, `ziarno ${seed}, tempo ${rate}`).toBe(ok);
        if (ok) hits++;
        else expect(richToPlain(res.status)).toContain(rate > m ? 'Zmniejsz' : 'Zwiększ');
      }
      expect(hits).toBeGreaterThan(0);
    }
  });
});

describe('predykcje', () => {
  const run = runSteps(lesson, DEFAULT);
  it('puste minuty: 5 trafione, 0 daleko z wyjaśnieniem', () => {
    const pr = lesson.steps[0].predict!;
    const s = run.states[1];
    expect(pr.reveal(5, s, run.env).verdict).toBe('trafione');
    const r = pr.reveal(0, s, run.env);
    expect(r.verdict).toBe('daleko');
    expect(richToPlain(r.comment)).toContain('losowo i niezależnie');
    expect(pr.reveal(30, s, run.env).verdict).toBe('daleko');
  });
  it('rozrzut w oknie 10 min: 5 trafione, 15,8 i 25 daleko', () => {
    const k = stepIdx('okno');
    const pr = lesson.steps[k - 1].predict!;
    const s = run.states[k];
    expect(pr.reveal(5, s, run.env).verdict).toBe('trafione');
    expect(richToPlain(pr.reveal(15.8, s, run.env).comment)).toContain('wariancje');
    expect(pr.reveal(15.8, s, run.env).verdict).toBe('daleko');
    expect(pr.reveal(25, s, run.env).verdict).toBe('daleko');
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
        for (const t of [0.05, 0.3, 0.5, 0.7, 0.95]) {
          expect(labelProblems(step.animate.frame(run.states[i], run.states[i + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
        }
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
      for (const params of [{}, { plasterki: 600, tempo: 0.1, okno: 1 }, { plasterki: 60, tempo: 30, okno: 60 }, { tempo: 7.3, okno: 13 }] as Params[]) {
        runSteps(lesson, seed, params).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${JSON.stringify(params)}, pozycja ${i}`)).toEqual([]));
      }
    }
  });
  it('piaskownica', () => {
    const grid: Params[] = [];
    for (const tempo of [0.1, 2.5, 30]) for (const okno of [1, 60]) for (const prog of [1, 7, 100]) for (const paczki of [false, true]) grid.push({ tempo, okno, prog, paczki, rozmiar: 10, rytm: paczki, okna: 10000 });
    demoViews(lesson.sandbox as Demo<unknown>, grid).forEach((v, i) => expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(grid[i])}`)).toEqual([]));
  });
  it('pułapki i zadania', () => {
    for (const seed of SEEDS) {
      const t1 = demoViews(lesson.traps[0].demo!, [{ paczki: false }, { paczki: true }], seed);
      const t2 = demoViews(lesson.traps[1].demo!, [{ rytm: false }, { rytm: true }], seed);
      [...t1, ...t2].forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `ziarno ${seed}, pułapka, widok ${i}`)).toEqual([]));
      const z3 = lesson.tasks[2] as ManipulationTask;
      demoViews(z3.demo, [{ tempo: 0.5 }, { tempo: 3.2 }, { tempo: 8 }], seed).forEach((v, i) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `zadanie 3, widok ${i}`)).toEqual([]));
      demoViews((lesson.tasks[1] as PredictTask).demo!, [{}], seed).forEach((v) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, 'zadanie 2')).toEqual([]));
    }
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('słownik', () => {
  it('każdy odnośnik [[…]] trafia w hasło; lekcja wprowadza trzy terminy', () => {
    const run = runSteps(lesson, DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(String(resolveText(s.what, run.states[i + 1], run.env)), String(resolveText(s.why, run.states[i + 1], run.env))));
    lesson.traps.forEach((t) => texts.push(t.body, t.claim));
    lesson.tasks.forEach((t) => texts.push(t.explanation, t.prompt, ...(t.kind === 'znajdz-blad' ? [t.correctReasoning] : [])));
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(6);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    for (const id of ['rozkład Poissona', 'wskaźnik rozproszenia', 'nadmierna zmienność']) expect(findTerm(id)?.lessons).toContain('3.5');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it('kryteria wyboru ziarna', () => {
    const { c, slices } = world(DEFAULT);
    const hour = c.slice(0, 60);
    const alarms = c.filter((x) => x >= 7).length;
    expect(alarms).toBeGreaterThanOrEqual(17);
    expect(alarms).toBeLessThanOrEqual(24);
    const empty = hour.filter((x) => x === 0).length;
    expect(empty).toBeGreaterThanOrEqual(3);
    expect(empty).toBeLessThanOrEqual(7);
    expect(Math.max(...hour)).toBeLessThanOrEqual(8);
    const idx = varPop(c) / avg(c);
    expect(idx).toBeGreaterThanOrEqual(0.93);
    expect(idx).toBeLessThanOrEqual(1.07);
    const hits = slices.slice(0, 10).filter((x) => x < 0.25).length;
    expect([2, 3]).toContain(hits);
  });
});

// ───────────────────────────── poprawki po kontroli ─────────────────────────────

describe('poprawki po kontroli', () => {
  it('krok 2: reszta wzoru jako krotność ciszy z działaniem; pułapka mówi o danych; SQL liczy kolumnę złączenia', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = lesson.steps.findIndex((s) => s.id === 'doba');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(why).not.toContain('ile jest sposobów');
    expect(why).toContain('dla k = 2 to 6,25 / 2 = 3,125 raza, więc 3,125 × 0,0821 = 0,257.');
    expect(expectArithmetic(why, 'krok 2, po co')).toBeGreaterThan(0);
    expect(lesson.traps.map((t) => t.body).join('\n')).toContain('Takie dane rozpoznasz po wskaźniku rozproszenia');
    const sql = lesson.sheet.sql.map((s) => `${s.code}\n${s.note ?? ''}`).join('\n');
    expect(sql).not.toContain('COUNT(b.sesja)');
    expect(sql.match(/COUNT\(b\.minuta\)/g)?.length).toBe(3);
  });
});
