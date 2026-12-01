/**
 * Lekcja 3.3 „Geometryczny i ujemny dwumianowy" — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości wzorów i odczytów przeliczone z surowych liczb generatora inną drogą (pętla po sesjach).
 *   3. „Pokazane składniki dają pokazany wynik" na ziarnach 1–20.
 *   4. Liczby i klucze ze specyfikacji (sprawdzone w scipy).
 *   5. Zdania zależne od losowania, manipulacja na każdym ustawieniu, predykcje, animacje, podpisy, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.3/lesson';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];

/** Testerzy wprost z generatora: potomek strumienia na testera, 10 liczb; czekanie = pierwsza sesja n z 1 − 0,95^n ≥ u. */
function testers(seed: number, n = 500, stream = 0, p = 0.05): number[][] {
  const parent = new Rng(seed, stream);
  const out: number[][] = [];
  for (let t = 0; t < n; t++) {
    const c = parent.fork();
    const w: number[] = [];
    for (let j = 0; j < 10; j++) {
      const u = c.float();
      let s = 1;
      while (1 - (1 - p) ** s < u) s++;
      w.push(s);
    }
    out.push(w);
  }
  return out;
}
const total = (w: number[], k: number): number => w.slice(0, k).reduce((a, b) => a + b, 0);
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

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
const pl = (x: number, d = 1): string => x.toFixed(d).replace('.', ',');

// ───────────────────────────── wartości z surowych danych ─────────────────────────────

describe('wartości z surowych danych (inna droga niż model.ts)', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const T = testers(seed);
      const t1 = T.map((w) => total(w, 1));
      // krok 1: wyniki pięciu testerów
      expect(at('maszyna', seed).what).toContain(`(liczba sesji): ${t1.slice(0, 4).join(', ')} i ${t1[4]}.`);
      // krok 3: średnia z danych
      expect(at('srednia', seed).what).toContain(`średnia z 500 wyników ${pl(avg(t1))}`);
      // krok 4: ile testerów zmieściło się w 20 sesjach
      const c = t1.filter((v) => v <= 20).length;
      expect(byLabel(at('plan', seed).formulas, 'odsetek w tym losowaniu').result.value).toBeCloseTo(c / 500, 12);
      // krok 5: taśma testera 5 — suma trzech czekań
      const k5 = at('ktego', seed);
      expect(byLabel(k5.formulas, 'sesje testera 5').result.value).toBe(total(T[4], 3));
      expect(k5.what).toContain(`${T[4].slice(0, 3).join(' + ')} = ${total(T[4], 3)} sesj`);
      // krok 2 z suwakiem p = 0,2: te same liczby z generatora, przeliczone przy innym p
      const s2 = at('ksztalt', seed, { p: 0.2 });
      expect(s2.state.u[0]).toBe(new Rng(seed, 0).fork().float());
      expect(byLabel(s2.formulas, 'oczekiwana wysokość słupka 1').result.value).toBeCloseTo(100, 9);
      const t02 = testers(seed, 5, 0, 0.2).map((w) => w[0]);
      expect(at('maszyna', seed).what).toContain(`${t1[3]} i ${t1[4]}.`);
      expect(t02.every((v, i) => v <= t1[i])).toBe(true);
    });
  }
});

describe('pokazane składniki dają pokazany wynik (ziarna 1–20)', () => {
  it(
    'wzory i działania w tekstach kroków',
    () => {
      for (let seed = 1; seed <= 20; seed++) {
        const run = runSteps(lesson, seed, { p: 0.05 + (seed % 5) * 0.07, k: 1 + (seed % 10) });
        lesson.steps.forEach((step, i) => {
          const s = run.states[i + 1];
          for (const f of step.formulas?.(s, run.env) ?? []) expectShownGivesResult(f, `ziarno ${seed}, krok ${step.id}`);
          for (const t of [step.what, step.why]) expectArithmetic(richToPlain(resolveText(t, s, run.env)), `ziarno ${seed}, krok ${step.id}`);
        });
      }
    },
    LESSON_TEST_TIMEOUT,
  );
  it('piaskownica, pułapki i zadania przy skrajnych ustawieniach', () => {
    for (const p of [0.01, 0.05, 0.5]) {
      for (const k of [1, 3, 10]) {
        for (const budzet of [1, 20, 300]) {
          const env = makeEnv(DEFAULT, { p, k, n: 500, budzet });
          for (const f of lesson.sandbox.formulas!(lesson.sandbox.init(env), env)) expectShownGivesResult(f, `piaskownica p=${p}, k=${k}, budżet=${budzet}`);
        }
      }
    }
    for (const [i, params] of [[0, { budzet: 1 }], [0, { budzet: 100 }], [1, { tylko: true }]] as Array<[number, Params]>) {
      const d = lesson.traps[i].demo!;
      const env = makeEnv(DEFAULT, params);
      for (const f of d.formulas!(d.init(env), env)) expectShownGivesResult(f, `pułapka ${i + 1}`);
    }
    const z4 = lesson.tasks[3] as PredictTask;
    const env = makeEnv(DEFAULT, {});
    for (const f of z4.demo!.formulas!(z4.demo!.init(env), env)) expectShownGivesResult(f, 'zadanie 4');
    for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), `podpowiedź ${t.id}`);
  });
});

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('geometryczny: 0,0475, 0,0451, średnia 20, odchylenie 19,5, mediana 14, 90. percentyl 45, 20 sesji → 64%', () => {
    const k2 = at('ksztalt', DEFAULT);
    expect(byLabel(k2.formulas, 'szansa, że pierwszy błąd w sesji 2').result.text).toBe('0,0475');
    expect(byLabel(k2.formulas, 'szansa, że pierwszy błąd w sesji 3').result.text).toBe('0,0451');
    expect(byLabel(k2.formulas, 'oczekiwana wysokość słupka 2').result.text).toBe('23,75');
    const k3 = at('srednia', DEFAULT);
    expect(k3.what).toContain('1 / 0,05 = 20 sesji');
    expect(k3.what).toContain('≈ 19,5');
    expect(k3.what).toContain('Mediana to więc 14 sesji');
    expect(k3.what).toContain('więc 45.');
    expect(k3.what).toContain('1 − 0,5133 = 0,4867');
    const k4 = at('plan', DEFAULT);
    expect(k4.what).toContain('1 − 0,3585 = 0,6415, czyli 64% testerów');
    expect(k4.what).toContain('trzeba 45 sesji');
    expect(k4.why).toContain('36%');
    expect(k4.why).toContain('co trzecim');
  });
  it('ujemny dwumianowy, k = 3: średnia 60, odchylenie 33,8, mediana 54, 90. percentyl 105', () => {
    const k5 = at('ktego', DEFAULT);
    expect(k5.what).toContain('3 / 0,05 = 60 sesji');
    expect(k5.what).toContain('≈ 33,8');
    expect(k5.why).toContain('33,8 / 60 ≈ 0,56');
    expect(k5.why).toContain('19,5 / 20 ≈ 0,98');
    const k6 = at('odpowiedz', DEFAULT);
    expect(k6.what).toContain('średnio 20 sesji, a 45 sesji');
    expect(k6.what).toContain('średnio 60, a 105 sesji');
    const table = k6.view.overlays![0];
    expect(table.kind === 'table' && table.rows.map((r) => r.cells.map((c) => c.text))).toEqual([['20', '45'], ['60', '105']]);
    const marks = (k6.view.actors.find((a) => a.id === 'podpisy') as { items: Array<{ key: string; text: string }> }).items.filter((l) => l.key.startsWith('m-')).map((l) => l.text);
    expect(marks).toEqual(['mediana 54', 'średnia 60', '90. percentyl 105']);
  });
  it('klucze zadań', () => {
    const [z1, , z3, z4] = lesson.tasks as [NumericTask, ManipulationTask, MethodTask, PredictTask];
    expect(z1.answer).toBeCloseTo(0.7 ** 3 * 0.3, 12);
    expect(z1.answerText).toBe('0,1029');
    expect(z1.tolerance).toBe(0.002);
    expect(z1.mistakes!.map((m) => +m.value.toFixed(4))).toEqual([0.3, 0.343, 0.0081]);
    expect(Object.fromEntries(z3.scenarios.map((s) => [s.id, s.correct]))).toEqual({ pierwsza: 'geom', 'w-sesjach': 'dwum', prog: 'ujemny', czy: 'zj' });
    const env = makeEnv(DEFAULT, {});
    const truth = z4.reveal([25, 100], z4.demo!.init(env), env).truthText;
    expect(truth).toContain('od 23 do 105 sesji');
  });
  it('ściąga: liczby w uwagach zgodne z wynikiem uruchomienia', () => {
    const notes = lesson.sheet.python.map((p) => richToPlain(p.note ?? ''));
    expect(notes[0]).toContain('20 i 19,5; 14 i 45; 0,6415; 60 i 33,8; 54 i 105');
    expect(lesson.sheet.sql.every((s) => s.code.includes('`projekt.stacja.sesje`'))).toBe(true);
  });
});

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

describe('teksty prawdziwe przy każdym ziarnie', () => {
  it(
    'krok 2: zdanie o najwyższym słupku zgodne z danymi (remisy osobno)',
    () => {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const t = testers(seed).map((w) => w[0]);
        const cnt = new Map<number, number>();
        t.forEach((v) => cnt.set(v, (cnt.get(v) ?? 0) + 1));
        const top = Math.max(...cnt.values());
        const best = [...cnt.keys()].filter((v) => cnt.get(v) === top).sort((a, b) => a - b);
        const w = at('ksztalt', seed).what;
        if (best.length === 1 && best[0] === 1) {
          expect(w, `ziarno ${seed}`).toContain(`też najwyższy jest słupek 1 (${top} testerów)`);
          seen.add('jeden');
        } else if (best.includes(1)) {
          expect(w, `ziarno ${seed}`).toContain('remisuje');
          seen.add('remis');
        } else {
          expect(w, `ziarno ${seed}`).toContain(best.length === 1 ? `najwyższy wyszedł słupek ${best[0]} (${top})` : `najwyższe wyszły słupki ${best.slice(0, -1).join(', ')} i ${best[best.length - 1]} (po ${top})`);
          seen.add('inny');
        }
        if (!(best.length === 1 && best[0] === 1)) {
          expect(w, `ziarno ${seed}`).toContain('Obrys pokazuje, że według wzoru najwyższy jest słupek 1.');
          expect(w, `ziarno ${seed}`).not.toContain('od słupka 2');
        }
      }
      expect(seen.has('jeden')).toBe(true);
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── manipulacja i predykcje ─────────────────────────────

describe('zadanie 2: status prawdziwy przy każdym ustawieniu suwaka', () => {
  it('ok ⇔ |p − 1 / średnia| ≤ 0,03; kierunek podpowiedzi zgodny z danymi', () => {
    const t = lesson.tasks[1] as ManipulationTask;
    for (const seed of SEEDS) {
      const parent = new Rng(seed, 300);
      const tries: number[] = [];
      for (let i = 0; i < 400; i++) {
        const u = parent.fork().float();
        let s = 1;
        while (1 - 0.6 ** s < u) s++;
        tries.push(s);
      }
      const m = avg(tries);
      let hits = 0;
      for (let j = 5; j <= 95; j++) {
        const p = j / 100;
        const env = makeEnv(seed, { p });
        const r = t.check(t.demo.init(env), env);
        const ok = Math.abs(p - 1 / m) <= 0.03 + 1e-9;
        expect(r.ok, `ziarno ${seed}, p=${p}`).toBe(ok);
        if (ok) hits++;
        else expect(richToPlain(r.status)).toContain(p > 1 / m ? 'Zmniejsz p' : 'Zwiększ p');
      }
      expect(hits).toBeGreaterThan(0);
    }
  });
});

describe('predykcje', () => {
  const run = runSteps(lesson, DEFAULT);
  it('najczęstszy wynik: 1 trafione, 20 daleko z komentarzem o średniej', () => {
    const pr = lesson.steps[stepIdx('ksztalt') - 1].predict!;
    const s = run.states[stepIdx('ksztalt')];
    expect(pr.reveal(1, s, run.env).verdict).toBe('trafione');
    const r = pr.reveal(20, s, run.env);
    expect(r.verdict).toBe('daleko');
    expect(richToPlain(r.comment)).toContain('to średnia');
  });
  it('plan na średnią: 64 trafione, 50 i 100 nie', () => {
    const pr = lesson.steps[stepIdx('plan') - 1].predict!;
    const s = run.states[stepIdx('plan')];
    expect(pr.reveal(64, s, run.env).verdict).toBe('trafione');
    expect(pr.reveal(50, s, run.env).verdict).not.toBe('trafione');
    expect(richToPlain(pr.reveal(50, s, run.env).comment)).toContain('mediany');
    expect(pr.reveal(100, s, run.env).verdict).toBe('daleko');
  });
  it('zadanie 4: [25, 100] trafione, symetryczne [40, 80] daleko z komentarzem o ogonie', () => {
    const z4 = lesson.tasks[3] as PredictTask;
    const env = makeEnv(DEFAULT, {});
    const s = z4.demo!.init(env);
    expect(z4.reveal([25, 100], s, env).verdict).toBe('trafione');
    const bad = z4.reveal([40, 80], s, env);
    expect(bad.verdict).toBe('daleko');
    expect(richToPlain(bad.comment)).toContain('ogon');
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
        for (const t of [0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95]) {
          expect(labelProblems(step.animate.frame(run.states[i], run.states[i + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
        }
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });
});

function demoViews(demo: Demo<unknown>, params: Params[], seed = DEFAULT, answers?: Record<string, unknown>): SceneSpec[] {
  return params.map((p) => {
    const env = makeEnv(seed, p, answers);
    return demo.view(demo.init(env), env);
  });
}

describe('podpisy w kadrze, bez nachodzenia', () => {
  it('kroki (suwaki p i k na końcach)', () => {
    for (const seed of SEEDS) {
      for (const params of [{}, { p: 0.01, k: 1 }, { p: 0.5, k: 10 }, { p: 0.05, k: 10 }] as Params[]) {
        runSteps(lesson, seed, params).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${JSON.stringify(params)}, pozycja ${i}`)).toEqual([]));
      }
    }
  });
  it('piaskownica', () => {
    const grid: Params[] = [];
    for (const p of [0.01, 0.05, 0.5]) for (const k of [1, 3, 10]) for (const budzet of [1, 20, 300]) for (const n of [10, 5000]) grid.push({ p, k, budzet, n });
    demoViews(lesson.sandbox as Demo<unknown>, grid).forEach((v, i) => expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(grid[i])}`)).toEqual([]));
  });
  it('pułapki i zadania', () => {
    const t1 = demoViews(lesson.traps[0].demo!, [{ budzet: 1 }, { budzet: 20 }, { budzet: 45 }, { budzet: 100 }]);
    const t2 = demoViews(lesson.traps[1].demo!, [{ tylko: false }, { tylko: true }]);
    [...t1, ...t2].forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `pułapka, widok ${i}`)).toEqual([]));
    const z2 = lesson.tasks[1] as ManipulationTask;
    demoViews(z2.demo, [{ p: 0.05 }, { p: 0.4 }, { p: 0.95 }]).forEach((v, i) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `zadanie 2, widok ${i}`)).toEqual([]));
    const z4 = lesson.tasks[3] as PredictTask;
    for (const a of [[25, 100], [0, 200], [40, 80]]) {
      demoViews(z4.demo!, [{}], DEFAULT, { [z4.id]: a }).forEach((v) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `zadanie 4, zakres ${a}`)).toEqual([]));
    }
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('słownik', () => {
  it('każdy odnośnik [[…]] trafia w hasło; lekcja wprowadza dwa rozkłady', () => {
    const run = runSteps(lesson, DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(String(resolveText(s.what, run.states[i + 1], run.env)), String(resolveText(s.why, run.states[i + 1], run.env))));
    lesson.traps.forEach((t) => texts.push(t.body, t.claim));
    lesson.tasks.forEach((t) => texts.push(t.explanation, t.prompt));
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(4);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    for (const id of ['rozkład geometryczny', 'rozkład ujemny dwumianowy']) expect(findTerm(id)?.lessons).toContain('3.3');
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it('kryteria wyboru ziarna', () => {
    const T = testers(DEFAULT);
    const t1 = T.map((w) => w[0]);
    const five = t1.slice(0, 5);
    expect(Math.max(...five)).toBeLessThanOrEqual(50);
    expect(Math.min(...five)).toBeLessThanOrEqual(5);
    const ones = t1.filter((v) => v === 1).length;
    for (let v = 2; v <= 40; v++) expect(t1.filter((x) => x === v).length).toBeLessThan(ones);
    const sorted = [...t1].sort((a, b) => a - b);
    const med = (sorted[249] + sorted[250]) / 2;
    expect(med).toBeGreaterThanOrEqual(13);
    expect(med).toBeLessThanOrEqual(16);
    const share = t1.filter((v) => v <= 20).length / 500;
    expect(share).toBeGreaterThanOrEqual(0.61);
    expect(share).toBeLessThanOrEqual(0.67);
    expect(total(T[4], 3)).toBeGreaterThanOrEqual(30);
    expect(total(T[4], 3)).toBeLessThanOrEqual(110);
    expect(T[4][0]).toBeGreaterThanOrEqual(3);
  });
});

// ───────────────────────────── poprawki po kontroli ─────────────────────────────

describe('poprawki po kontroli', () => {
  it('komentarz predykcji kroku 2 nazywa najwyższy słupek z danych (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[stepIdx('ksztalt') - 1].predict as PredictTask;
    let other = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = runSteps(lesson, seed);
      const st = run.states[stepIdx('ksztalt')];
      const c = p.reveal(1, st, run.env).comment;
      expect(c).not.toContain('słupki 1 i 2 wyszły podobne');
      const t = testers(seed).map((w) => w[0]);
      const cnt = new Map<number, number>();
      t.forEach((v) => cnt.set(v, (cnt.get(v) ?? 0) + 1));
      const top = Math.max(...cnt.values());
      const best = [...cnt.keys()].filter((v) => cnt.get(v) === top);
      if (best.length === 1 && best[0] === 1) expect(c).not.toContain('W tym losowaniu');
      else {
        other++;
        expect(c).toContain('— to przypadek: według wzoru każdy kolejny słupek jest niższy tylko o 5%, a najwyższy jest słupek 1.');
        if (best.length === 1) expect(c).toContain(`najwyższy wyszedł słupek ${best[0]} —`);
      }
    }
    expect(other).toBeGreaterThan(0);
  });
  it('krok 3: wzory bez k, odchylenie zapisane jednoznacznie, „przy małym p”', () => {
    const a = at('srednia', DEFAULT);
    const labels = a.formulas.flatMap((f) => f.expr.map((t) => (typeof t === 'string' ? t : t.label)));
    expect(labels.some((l) => l.includes(' k'))).toBe(false);
    expect(a.what).toContain('Odchylenie standardowe = pierwiastek z (1 − p), podzielony przez p = 0,975 / 0,05 ≈ 19,5.');
    expect(a.why).toContain('Przy małym p odchylenie jest prawie równe średniej');
    expect(at('odpowiedz', DEFAULT).what).not.toContain('najczęstsza wartość to 1');
  });
  it('pułapka 1: odczyt z jednym miejscem — przy 44 sesjach 10,5%, przy 45 już 9,9%', () => {
    const d = lesson.traps[0].demo!;
    const read = (budzet: number): string => {
      const env = makeEnv(DEFAULT, { budzet });
      return d.readouts!(d.init(env), env)[0].text;
    };
    expect(read(44)).toBe('10,5%');
    expect(read(45)).toBe('9,9%');
    expect(lesson.traps[0].watch).toContain('to 90. percentyl z kroku 3');
    expect(lesson.traps[1].watch).not.toContain('najwyższy słupek przy 1');
  });
  it('zadanie 2: kreski osi poziomej co 2 (1, 3, …, 15)', () => {
    const z2 = lesson.tasks.find((t) => t.id === '3.3-z2') as ManipulationTask;
    const env = makeEnv(DEFAULT, {});
    const axis = z2.demo.view(z2.demo.init(env), env).actors.find((a) => a.kind === 'axis' && a.id.endsWith('os-x'));
    const labels = axis && axis.kind === 'axis' ? axis.ticks.map((t) => t.label) : [];
    expect(labels).toEqual(['1', '3', '5', '7', '9', '11', '13', '15']);
  });
});
