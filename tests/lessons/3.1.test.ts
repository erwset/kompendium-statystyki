/**
 * Lekcja 3.1 „Zero-jedynkowy (Bernoulli)" — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości wzorów przeliczone z surowych liczb generatora inną drogą (filtrowanie, suma kwadratów).
 *   3. „Pokazane składniki dają pokazany wynik" na ziarnach 1–20 (wzory i działania w tekstach).
 *   4. Klucze i liczby ze specyfikacji.
 *   5. Manipulacje na wszystkich ustawieniach suwaka, predykcje, animacje, podpisy w kadrze, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/3.1/lesson';
import { Rng } from '../../src/stats/rng';
import { generateSessions } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const P = 0.14;
const N = 50;

/** Liczby z generatora wprost (strumień 0) i kolumna 0/1. */
function column(seed: number, p = P): number[] {
  const r = new Rng(seed, 0);
  return Array.from({ length: N }, () => (r.float() < p ? 1 : 0));
}
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const popVar = (xs: number[]): number => {
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length;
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

describe('wartości wzorów z surowych danych', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const col = column(seed);
      const ones = col.filter((x) => x === 1).length;
      const m = mean(col);
      const v = popVar(col);
      expect(byLabel(at('piecdziesiat', seed).formulas, 'jedynki w tym losowaniu').result.value).toBe(ones);
      expect(byLabel(at('srednia', seed).formulas, 'średnia').result.value).toBeCloseTo(m, 12);
      const sp = at('rozrzut', seed).formulas;
      sp.filter((f) => f.result.label === 'wariancja').forEach((f) => expect(f.result.value).toBeCloseTo(v, 12));
      expect(byLabel(sp, 'odchylenie standardowe').result.value).toBeCloseTo(Math.sqrt(v), 12);
      const q = richToPlain(String(resolveText(lesson.question, lesson.setup(makeEnv(seed, { p: P })), makeEnv(seed, { p: P }))));
      expect(q).toContain(`zwraca ${m.toFixed(2).replace('.', ',')}`);
      expect(q).toContain(`— ${Math.sqrt(v).toFixed(2).replace('.', ',')}`);
      // krok 4 z suwakiem: dane cięte w innym miejscu tych samych liczb
      const t = at('teoria', seed, { p: 0.3 });
      expect(byLabel(t.formulas, 'wysokość słupka danych nad 1').result.value).toBeCloseTo(mean(column(seed, 0.3)), 12);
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
  it('wzory piaskownicy przy skrajnych ustawieniach', () => {
    for (const p of [0, 0.14, 0.5, 1]) {
      for (const n of [10, 50, 2000]) {
        const env = makeEnv(DEFAULT, { p, n });
        const s = lesson.sandbox.init(env);
        for (const f of lesson.sandbox.formulas!(s, env)) expectShownGivesResult(f, `piaskownica p=${p}, n=${n}`);
      }
    }
  });
});

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('przebieg domyślny: 7 awarii na 50, pierwsza sesja z awarią, wariancja 0,1204, odchylenie 0,347', () => {
    const col = column(DEFAULT);
    expect(col.filter((x) => x === 1).length).toBe(7);
    expect(col[0]).toBe(1);
    const sp = at('rozrzut', DEFAULT);
    expect(sp.formulas[0].result.text).toBe('0,1204');
    expect(byLabel(sp.formulas, 'odchylenie standardowe').result.text).toBe('0,347');
    expect(sp.why).toContain('0,14 × 0,86 = 0,1204');
    expect(at('piecdziesiat', DEFAULT).what).toContain('oczekujemy średnio: liczba sesji × szansa awarii = 50 × 0,14 = 7 awarii.');
  });
  it('pułapki: 0,1515 i 5 400 / 97 200 ≈ 0,056', () => {
    const t1 = lesson.traps[0].demo!;
    const e1 = makeEnv(DEFAULT, { szanse: 'sprzet', rozbij: false });
    expect(t1.formulas!(t1.init(e1), e1)[0].result.text).toBe('0,1515');
    const t2 = lesson.traps[1].demo!;
    const e2 = makeEnv(DEFAULT, { wiersz: 'probka' });
    const f = t2.formulas!(t2.init(e2), e2);
    expect(f[0].result.value).toBe(5400);
    expect(f[1].result.value).toBe(91800);
    expect(f[2].result.text).toBe('0,056');
  });
  it('pułapka 1 przy ziarnie domyślnym: oba światy ok. 15%, klasy sprzętu blisko prawdy', () => {
    const d = lesson.traps[0].demo!;
    for (const szanse of ['rowne', 'sprzet']) {
      const env = makeEnv(DEFAULT, { szanse, rozbij: true });
      const r = d.readouts!(d.init(env), env);
      expect(Math.abs(r[0].value! - 0.1515)).toBeLessThan(0.008);
      const truth = szanse === 'rowne' ? [0.1515, 0.1515, 0.1515] : [0.27, 0.14, 0.07];
      r.slice(1).forEach((x, h) => expect(Math.abs(x.value! - truth[h])).toBeLessThan(0.02));
    }
  });
  it('pułapka 1: liczba sesji w odczytach odmieniona (ziarna 1–10)', () => {
    const d = lesson.traps[0].demo!;
    const form = (n: number): string => (n === 1 ? 'sesja' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'sesje' : 'sesji');
    let checked = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const env = makeEnv(seed, { szanse: 'sprzet', rozbij: true });
      for (const r of d.readouts!(d.init(env), env)) {
        const m = r.label.match(/\(([\d\s ]+) (sesja|sesje|sesji)\)/);
        if (!m) continue;
        expect(m[2], r.label).toBe(form(Number(m[1].replace(/\D/g, ''))));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
  it('krok 9: zapowiedź piaskownicy z liczbą „2 × rozrzut”', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, {});
    const k = lesson.steps.findIndex((s) => s.id === 'pokrewne');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(why).toMatch(/akcja „losuj ponownie 100 razy” pokaże to na histogramie średnich: prawie wszystkie średnie leżą bliżej p niż dwa takie rozrzuty \(2 × 0,\d{3} ≈ 0,\d{2}\)\./);
    expect(why).not.toContain('szerokość histogramu');
  });
  it('klucze zadań', () => {
    const [z1, z2, , , z5, z6] = lesson.tasks as [NumericTask, ManipulationTask, Task, ManipulationTask, FindErrorTask, ChoiceTask];
    expect(z1.answer).toBeCloseTo(Math.sqrt(0.21), 12);
    expect(z1.answerText).toBe('0,458');
    expect(z1.mistakes!.map((m) => +m.value.toFixed(4))).toEqual([0.21, 0.3, 0.0229]);
    expect(z2.samples.correct.p).toBe(0.2);
    expect(z5.segments[1].text).toContain('1,7 raza');
    expect(z5.segments[0].text).toContain('0,44, na mocnym 0,26');
    expect(z6.options.find((o) => o.correct)!.text).toContain('60%');
  });
});

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

describe('teksty prawdziwe przy każdym ziarnie', () => {
  it(
    'krok 2: porównanie z oczekiwanymi 7; krok 4: „trafiły co do wiersza” tylko przy równości',
    () => {
      for (let seed = 1; seed <= 30; seed++) {
        const ones = column(seed).filter((x) => x === 1).length;
        const w = at('piecdziesiat', seed).what;
        if (ones === 7) expect(w).toContain('dokładnie tyle');
        else expect(w).toContain(ones > 7 ? 'więcej' : 'mniej');
        const t = at('teoria', seed).what;
        expect(t.includes('co do wiersza.') && !t.includes('nie co do wiersza'), `ziarno ${seed}`).toBe(ones === 7);
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── predykcje ─────────────────────────────

describe('predykcje', () => {
  const run = runSteps(lesson, DEFAULT);
  it('średnia: 0,5 to typowa pomyłka, odsetek jest trafiony', () => {
    const pr = lesson.steps[stepIdx('srednia') - 1].predict!;
    const s = run.states[stepIdx('srednia')];
    expect(pr.reveal(0.5, s, run.env).verdict).toBe('daleko');
    expect(richToPlain(pr.reveal(0.5, s, run.env).comment)).toContain('dwóch możliwych wartości');
    expect(pr.reveal(0.14, s, run.env).verdict).toBe('trafione');
    expect(pr.samples.correct).toBe(mean(column(DEFAULT)));
  });
  it('szczyt rozrzutu: 0,5 trafione, 1 daleko', () => {
    const pr: PredictTask = lesson.steps[stepIdx('najwiekszy') - 1].predict!;
    const s = run.states[stepIdx('najwiekszy')];
    expect(pr.reveal('pol', s, run.env).verdict).toBe('trafione');
    expect(pr.reveal('jeden', s, run.env).verdict).toBe('daleko');
  });
});

// ───────────────────────────── manipulacje ─────────────────────────────

const P_GRID = Array.from({ length: 101 }, (_, k) => k / 100);

describe('manipulacje na każdym ustawieniu suwaka', () => {
  it('zadanie 2: odchylenie 0,40 tylko przy 0,2 i 0,8', () => {
    const t = lesson.tasks[1] as ManipulationTask;
    const ok: number[] = [];
    for (const p of P_GRID) {
      const env = makeEnv(DEFAULT, { p });
      const r = t.check(t.demo.init(env), env);
      if (r.ok) ok.push(p);
      expect(richToPlain(r.status).includes('trafione')).toBe(r.ok);
      expect(Math.abs(Math.sqrt(p * (1 - p)) - 0.4) < 0.003).toBe(r.ok);
    }
    expect(ok).toEqual([0.2, 0.8]);
  });
  it(
    'zadanie 4: dopasowanie do odsetka powrotów z bieżącego ziarna',
    () => {
      const t = lesson.tasks[3] as ManipulationTask;
      for (const seed of SEEDS) {
        const returned = generateSessions({ sessions: 1000, mode: 'random', returnChanceIfArena: 0.25, returnChanceIfNoArena: 0.25 }, new Rng(seed, 300)).returned;
        const k = Array.from(returned).filter((x) => x === 1).length;
        for (const p of P_GRID) {
          const env = makeEnv(seed, { p });
          const r = t.check(t.demo.init(env), env);
          expect(r.ok, `ziarno ${seed}, p=${p}`).toBe(Math.abs(Math.round(p * 1000) - k) <= 10);
          if (!r.ok) expect(richToPlain(r.status)).toContain(p * 1000 > k ? 'zmniejsz' : 'zwiększ');
        }
      }
    },
    LESSON_TEST_TIMEOUT,
  );
});

// ───────────────────────────── animacje i scena ─────────────────────────────

describe('animacje', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; bez migania aktorów', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        if (!step.animate) return;
        expect(step.animate.frame(run.states[i], run.states[i + 1], 0, run.env)).toEqual(run.views[i]);
        expect(step.animate.frame(run.states[i], run.states[i + 1], 1, run.env)).toEqual(run.views[i + 1]);
        for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(labelProblems(step.animate.frame(run.states[i], run.states[i + 1], t, run.env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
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
  it('kroki (z suwakiem p na końcach)', () => {
    for (const seed of SEEDS) {
      for (const p of [0, 0.14, 0.5, 1]) {
        runSteps(lesson, seed, { p }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, p=${p}, pozycja ${i}`)).toEqual([]));
      }
    }
  });
  it('piaskownica (także po akcji)', () => {
    const sb = lesson.sandbox;
    for (const p of [0, 0.14, 0.5, 1]) {
      for (const n of [10, 50, 2000]) {
        const env = makeEnv(DEFAULT, { p, n });
        const s0 = sb.init(env);
        expect(labelProblems(sb.view(s0, env), AREA.piaskownica.W, AREA.piaskownica.H, `p=${p}, n=${n}`)).toEqual([]);
        const g = sb.actions![0].run(s0, env);
        let r = g.next();
        while (!r.done) r = g.next();
        expect(r.value.repeats.length).toBe(100);
        expect(labelProblems(sb.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, `po akcji p=${p}, n=${n}`)).toEqual([]);
      }
    }
  });
  it('pułapki i zadania', () => {
    const t1 = demoViews(lesson.traps[0].demo!, [
      { szanse: 'rowne', rozbij: false },
      { szanse: 'sprzet', rozbij: true },
      { szanse: 'rowne', rozbij: true },
    ]);
    const t2 = demoViews(lesson.traps[1].demo!, [{ wiersz: 'sesja' }, { wiersz: 'probka' }]);
    [...t1, ...t2].forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `pułapka, widok ${i}`)).toEqual([]));
    for (const t of [lesson.tasks[1], lesson.tasks[3]] as ManipulationTask[]) {
      demoViews(t.demo, [{ p: 0 }, { p: 0.5 }, { p: 1 }]).forEach((v, i) => expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `${t.id}, widok ${i}`)).toEqual([]));
    }
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('słownik', () => {
  it('każdy odnośnik [[…]] trafia w hasło', () => {
    const run = runSteps(lesson, DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(String(resolveText(s.what, run.states[i + 1], run.env)), String(resolveText(s.why, run.states[i + 1], run.env))));
    lesson.traps.forEach((t) => texts.push(t.body, t.claim));
    lesson.tasks.forEach((t) => texts.push(t.explanation, t.prompt));
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    for (const id of ['rozkład zero-jedynkowy', 'parametr', 'sukces', 'rozkład teoretyczny', 'dopasowanie rozkładu']) expect(findTerm(id)?.lessons).toContain('3.1');
  });
});
