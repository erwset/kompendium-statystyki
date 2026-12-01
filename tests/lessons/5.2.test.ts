/**
 * Testy lekcji 5.2 „Więcej danych — mniejszy błąd?”. Prawda i środki liczone niezależnie od model.ts
 * (wprost z udziałów klas ze specyfikacji, własne pętle na strzałach), arytmetyka wzorów i tekstów, klucze
 * odpowiedzi ze specyfikacji, twierdzenia zależne od losowania na wielu ziarnach, manipulacja na siatce
 * ustawień, animacje i podpisy sceny, odnośniki do słownika, kryteria ziarna domyślnego.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_ANSWER, PREDICT_WIDTH, type State } from '../../src/lessons/5.2/lesson';
import { sandbox } from '../../src/lessons/5.2/sandbox';
import { traps } from '../../src/lessons/5.2/traps';
import { tasks } from '../../src/lessons/5.2/tasks';
import { sheet } from '../../src/lessons/5.2/sheet';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

/** Dane ze specyfikacji: czasy klas, odchylenia w klasach, szanse awarii, składy źródeł. */
const MU = [25, 20, 16];
const SD = [8, 3, 1.5];
const CR = [0.27, 0.14, 0.07];
const ALL = [0.25, 0.45, 0.3];
const BETA = [0.1, 0.3, 0.6];
function truth(w: number[]): { m: number; s: number; p: number } {
  const m = w.reduce((a, x, k) => a + x * MU[k], 0);
  const v = w.reduce((a, x, k) => a + x * (SD[k] ** 2 + (MU[k] - m) ** 2), 0);
  return { m, s: Math.sqrt(v), p: w.reduce((a, x, k) => a + x * CR[k], 0) };
}
const avg = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => a + b, 0) / xs.length;
const sdev = (xs: ArrayLike<number>): number => {
  const m = avg(xs);
  return Math.sqrt(Array.from(xs).reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};
const plain = (t: string): string => richToPlain(t);
/** Wzór jako tekst „a × b = c” (tylko wzory bez nawiasów i słów). */
function formulaText(f: LiveFormula): string | null {
  const parts: string[] = [];
  for (const tok of f.expr) {
    if (typeof tok === 'string') {
      if (!['×', '/', '+', '−'].includes(tok)) return null;
      parts.push(tok);
    } else parts.push(tok.text);
  }
  return `${parts.join(' ')} = ${f.result.text}`;
}

describe('lekcja 5.2 — prawda i rachunek bez losowania (specyfikacja)', () => {
  it('prawda, środek beta, odchylenia, odsetki awarii', () => {
    const a = truth(ALL);
    const b = truth(BETA);
    expect(a.m).toBeCloseTo(20.05, 9);
    expect(a.s).toBeCloseTo(5.64, 2);
    expect(a.p).toBeCloseTo(0.1515, 9);
    expect(b.m).toBeCloseTo(18.1, 9);
    expect(b.s).toBeCloseTo(4.35, 2);
    expect(b.p).toBeCloseTo(0.111, 9);
  });

  it('tabela błędów standardowych ze specyfikacji', () => {
    const a = truth(ALL);
    const b = truth(BETA);
    const table: Array<[number, number, number, number, number]> = [
      [25, 1.13, 7.2, 0.87, 6.3],
      [100, 0.56, 3.6, 0.44, 3.1],
      [400, 0.28, 1.8, 0.22, 1.6],
      [1600, 0.14, 0.9, 0.11, 0.8],
    ];
    for (const [n, sa, pa, sb, pb] of table) {
      expect(Math.abs(a.s / Math.sqrt(n) - sa)).toBeLessThan(0.006);
      expect(Math.abs(100 * Math.sqrt((a.p * (1 - a.p)) / n) - pa)).toBeLessThan(0.06);
      expect(Math.abs(b.s / Math.sqrt(n) - sb)).toBeLessThan(0.006);
      expect(Math.abs(100 * Math.sqrt((b.p * (1 - b.p)) / n) - pb)).toBeLessThan(0.06);
    }
  });
});

describe('lekcja 5.2 — wartości wzorów z surowych danych stanu', () => {
  it('ziarna 1, 2, 7: środki, rozrzuty i odległości policzone inną drogą', () => {
    for (const seed of [1, 2, 7]) {
      const { env, states } = runSteps(lesson, seed);
      const s = states[states.length - 1] as State;
      // krok 1: oszacowania z pierwszej próby
      const f1 = lesson.steps[idx('strzal')].formulas!(states[1], env);
      expect(f1[0].result.value).toBeCloseTo(s.stacja[1].ms[0], 9);
      expect(f1[1].result.value).toBeCloseTo(s.stacja[1].crashes[0] / 100, 12);
      // krok 3: rozrzuty zmierzone własną pętlą
      const f3 = lesson.steps[idx('wieksze')].formulas!(s, env)[1];
      const terms = f3.expr.filter((x) => typeof x !== 'string') as Array<{ value: number }>;
      expect(terms[0].value).toBeCloseTo(sdev(s.stacja[1].ms), 3);
      expect(terms[1].value).toBeCloseTo(sdev(s.stacja[3].ms), 3);
      // krok 6: środek odsetka awarii na tarczach 25 i 1 600
      const f6 = lesson.steps[idx('bok')].formulas!(s, env);
      [0, 3].forEach((k, j) => {
        const cy = avg(Array.from(s.beta[k].crashes, (c) => c / s.beta[k].n));
        const t0 = f6[j].expr[0] as { value: number };
        expect(Math.abs(t0.value - cy)).toBeLessThan(0.00006);
      });
      // krok 7: suma odległości od prawdy
      const f7 = lesson.steps[idx('odpowiedz')].formulas!(s, env)[0];
      const sum = Array.from(s.sims.beta[1]).reduce((a, x) => a + Math.abs(x - 20.05), 0);
      expect(Math.abs((f7.expr[0] as { value: number }).value - sum)).toBeLessThan(0.051);
    }
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–20, teksty i wzory)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const st = states[k + 1];
        const at = `ziarno ${seed}, krok ${step.id}`;
        found += expectArithmetic(plain(resolveText(step.what, st, env)), `${at}, co robimy`);
        found += expectArithmetic(plain(resolveText(step.why, st, env)), `${at}, po co`);
        for (const f of step.formulas?.(st, env) ?? []) {
          const text = formulaText(f);
          if (text) found += expectArithmetic(text, `${at}, wzór „${f.result.label}”`);
          if (f.note) found += expectArithmetic(plain(f.note), `${at}, uwaga`);
        }
      });
    }
    for (const t of tasks) for (const h of [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])]) found += expectArithmetic(plain(h), `zadanie ${t.id}`);
    for (const w of sheet.words) if (w.note) found += expectArithmetic(plain(w.note), 'ściąga');
    expect(found).toBeGreaterThan(100);
  });
});

// ───────────────────────────── losowanie na wielu ziarnach ─────────────────────────────

describe('lekcja 5.2 — twierdzenia zależne od losowania (12 ziaren)', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
  const runs = seeds.map((seed) => runSteps(lesson, seed).states.at(-1) as State);

  it('chmury z całej Stacji wokół prawdy, z beta — wokół 18,10 ms i 11,10%; rozrzut zgodny z błędem standardowym', () => {
    const a = truth(ALL);
    const b = truth(BETA);
    runs.forEach((s) => {
      ([['stacja', a], ['beta', b]] as const).forEach(([src, tr]) => {
        s[src].forEach((c) => {
          const se = tr.s / Math.sqrt(c.n);
          expect(Math.abs(avg(c.ms) - tr.m)).toBeLessThan(4.5 * (se / 10));
          const sp = Math.sqrt((tr.p * (1 - tr.p)) / c.n);
          expect(Math.abs(avg(Array.from(c.crashes, (k) => k / c.n)) - tr.p)).toBeLessThan(4.5 * (sp / 10));
          expect(sdev(c.ms) / se).toBeGreaterThan(0.7);
          expect(sdev(c.ms) / se).toBeLessThan(1.3);
        });
      });
    });
  });

  it('krok 6: przesunięcie odsetka awarii ujemne na tarczach 25 i 1 600, rozrzut maleje; krok 7: beta ≈ 1,95, Stacja ≈ 0,45 → 0,14', () => {
    runs.forEach((s) => {
      for (const k of [0, 3]) expect(avg(Array.from(s.beta[k].crashes, (c) => c / s.beta[k].n))).toBeLessThan(0.1515 - 0.02);
      expect(sdev(Array.from(s.beta[0].crashes, (c) => c / 25))).toBeGreaterThan(sdev(Array.from(s.beta[3].crashes, (c) => c / 1600)));
      const d = (xs: Float64Array): number => avg(Array.from(xs, (x) => Math.abs(x - 20.05)));
      expect(Math.abs(d(s.sims.beta[0]) - 1.95)).toBeLessThan(0.05);
      expect(Math.abs(d(s.sims.beta[1]) - 1.95)).toBeLessThan(0.03);
      expect(Math.abs(d(s.sims.stacja[0]) - 0.45)).toBeLessThan(0.04);
      expect(Math.abs(d(s.sims.stacja[1]) - 0.142)).toBeLessThan(0.015);
      expect(d(s.sims.stacja[0])).toBeLessThan(d(s.sims.beta[1]));
    });
  });

  it('predykcje: 4 trafione, 16 nie; 1,95 trafione, 0,6 nie (komentarz o pierwiastku z 10)', () => {
    const p3 = lesson.steps[idx('wieksze')].predict as PredictTask;
    const p7 = lesson.steps[idx('odpowiedz')].predict as PredictTask;
    expect(p3.id).toBe(PREDICT_WIDTH);
    expect(p7.id).toBe(PREDICT_ANSWER);
    runs.forEach((s) => {
      const env = makeEnv(1, {});
      expect(p3.reveal(4, s, env).verdict).toBe('trafione');
      expect(p3.reveal(16, s, env).verdict).toBe('daleko');
      expect(p7.reveal(1.95, s, env).verdict).toBe('trafione');
      const r = p7.reveal(0.6, s, env);
      expect(r.verdict).toBe('daleko');
      expect(plain(r.comment)).toContain('pierwiastek z 10');
    });
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 5.2 — klucze zadań', () => {
  const byId = (id: string) => tasks.find((t) => t.id === id)!;

  it('liczbowe: −1,95 ms; pomyłki +1,95 i 18,1 rozpoznane', () => {
    const t = byId('5.2-z4') as NumericTask;
    expect(t.answer).toBeCloseTo(-1.95, 9);
    expect(gradeTask(t, '−1,95').correct).toBe(true);
    expect(gradeTask(t, '-1,95 ms').correct).toBe(true);
    for (const wrong of ['1,95', '18,1']) {
      const g = gradeTask(t, wrong);
      expect(g.correct).toBe(false);
      expect(g.details.join(' ')).not.toContain('−1,95');
    }
  });

  it('wybór: dobra tylko odpowiedź z beta; znajdź błąd: fragmenty 3 i 4', () => {
    const t3 = byId('5.2-z3');
    expect(t3.kind === 'wybor' && t3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['b']);
    if (t3.kind === 'wybor') for (const o of t3.options.filter((x) => !x.correct)) expect(o.why.startsWith('Kusi, bo')).toBe(true);
    const t5 = byId('5.2-z5');
    expect(t5.kind === 'znajdz-blad' && t5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  });

  it('predykcja-zadanie (kanał nocny): prawda ok. 1,15 ms; 1,17 / pierwiastek z 10 = 0,37 zawsze „daleko” (ziarna 1–20)', () => {
    const t = byId('5.2-z1') as PredictTask;
    // Python: środek 0,4 × 25 + 0,4 × 20 + 0,2 × 16 = 21,2; przesunięcie +1,15; odchylenie 6,435; przy 100 sesjach 1,169, przy 1 000 — 1,150
    expect(t.prompt).toContain('40% / 40% / 20%');
    expect(t.prompt).toContain('1,17 ms');
    expect(t.prompt).toContain('6,44 ms');
    expect(t.prompt).not.toContain('beta');
    expect(t.hints[2]).toContain('6,44 / 31,62 = 0,20 ms');
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {});
      const st = t.demo!.init(env) as { ms: Float64Array };
      let d = 0;
      for (const v of st.ms) d += Math.abs(v - 20.05);
      d /= st.ms.length;
      expect(Math.abs(d - 1.15), `ziarno ${seed}`).toBeLessThan(0.05);
      expect(t.reveal(1.15, st, env).verdict).toBe('trafione');
      const naive = t.reveal(0.37, st, env);
      expect(naive.verdict).toBe('daleko');
      expect(naive.comment).toContain('pierwiastek z 10');
      // pomyłka między nazwaną a prawdą, ale bliżej nazwanej — też „daleko”
      expect(t.reveal(0.7, st, env).verdict).toBe('daleko');
    }
  });

  it('manipulacja: treść i status mówią o przedziale od −0,1 do +0,1 ms', () => {
    const t = byId('5.2-z2') as ManipulationTask;
    expect(t.prompt).toContain('między −0,1 a +0,1 ms');
    const env = makeEnv(DEFAULT, {});
    const res = t.check(t.demo.init(makeEnv(DEFAULT, { slaby: 10, sredni: 30, mocny: 60 })), env);
    expect(res.ok).toBe(false);
    expect(res.status).toContain('przesunięcie musi leżeć między −0,1 a +0,1 ms');
    expect(res.status).not.toContain('mniejsze niż');
  });

  it('„punkt procentowy” zawsze w pełni; odsetek awarii z próby z dwoma miejscami', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((s, k) => {
      texts.push(richToPlain(resolveText(s.what, states[k + 1], env)), richToPlain(resolveText(s.why, states[k + 1], env)));
      for (const f of s.formulas?.(states[k + 1], env) ?? []) texts.push(f.result.label, f.note ?? '');
    });
    const sb = sandbox.init(makeEnv(DEFAULT, {}));
    for (const r of sandbox.readouts!(sb, makeEnv(DEFAULT, {}))) texts.push(r.label, r.text);
    for (const t of tasks) texts.push(t.prompt, ...t.hints, t.explanation);
    texts.push(...sheet.words.map((w) => w.note ?? ''));
    for (const x of texts) expect(/\bpkt\b/.test(x), x).toBe(false);
    const step1 = richToPlain(resolveText(lesson.steps[0].what, states[1], env));
    expect(step1).toMatch(/odsetek sesji z awarią \(\d+,\d\d%\)/);
    expect(sandbox.intro).toContain('zbliża się do zera, czy zostaje przy przesunięciu');
  });

  it('manipulacja: status zgodny z warunkiem na siatce ustawień (co 2% / 2% / 5%)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = byId('5.2-z2') as ManipulationTask;
    const env = makeEnv(DEFAULT, {});
    let ok = 0;
    for (let a = 0; a <= 100; a += 2) {
      for (let b = 0; b <= 100; b += 2) {
        for (let c = 0; c <= 100; c += 5) {
          const st = t.demo.init(makeEnv(DEFAULT, { slaby: a, sredni: b, mocny: c }));
          const res = t.check(st, env);
          const tot = a + b + c;
          const shift = tot > 0 ? (25 * a + 20 * b + 16 * c) / tot - 20.05 : NaN;
          const want = tot > 0 && Math.abs(shift) < 0.1 - 1e-9 && c / tot >= 0.4 - 1e-12;
          const edge = tot > 0 && Math.abs(Math.abs(shift) - 0.1) < 1e-9;
          if (!edge) expect(res.ok, `${a}/${b}/${c}`).toBe(want);
          expect(/NaN|undefined|Infinity/.test(res.status)).toBe(false);
          if (res.ok) ok++;
        }
      }
    }
    expect(ok).toBeGreaterThan(0);
    // przykład ze specyfikacji: 32/28/40 dobrze, 30/30/40 — przesunięcie −0,15, za dużo
    expect(t.check(t.demo.init(makeEnv(DEFAULT, { slaby: 32, sredni: 28, mocny: 40 })), env).ok).toBe(true);
    expect(t.check(t.demo.init(makeEnv(DEFAULT, { slaby: 30, sredni: 30, mocny: 40 })), env).ok).toBe(false);
  });
});

// ───────────────────────────── animacje i podpisy ─────────────────────────────

describe('lekcja 5.2 — animacje i podpisy sceny', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów', () => {
    const { env, states, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy nie nachodzą na siebie i nie wychodzą poza kadr', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of [DEFAULT, 2, 12345]) {
      const { env, states, views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((step, k) => {
        if (step.animate) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], 0.5, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = 0,5`));
      });
    }
    const demoCheck = (demo: Demo<unknown>, area: { W: number; H: number }, where: string): void => {
      for (const v of demoVariants(demo)) {
        const env = makeEnv(DEFAULT, v.params);
        const spec: SceneSpec = demo.view(demo.init(env), env);
        problems.push(...labelProblems(spec, area.W, area.H, `${where}, ${v.label}`));
      }
    };
    demoCheck(sandbox as Demo<unknown>, AREA.piaskownica, 'piaskownica');
    for (const tr of traps) demoCheck(tr.demo as Demo<unknown>, AREA.pulapki, `pułapka ${tr.id}`);
    for (const t of tasks) if ((t.kind === 'manipulacja' || t.kind === 'predykcja') && t.demo) demoCheck(t.demo as Demo<unknown>, AREA.zadania, `zadanie ${t.id}`);
    expect(problems).toEqual([]);
  });
});

// ───────────────────────────── słownik i przebieg domyślny ─────────────────────────────

describe('lekcja 5.2 — słownik i ziarno domyślne', () => {
  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku', () => {
    const { env, states } = runSteps(lesson, DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const tr of traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
    for (const t of tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    const used = new Set<string>();
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    for (const id of ['błąd losowy', 'obciążenie']) expect(findTerm(id)?.lessons).toContain('5.2');
  });

  it('przebieg domyślny: typowy strzał, rozrzut bliski wzoru, stosunek rozrzutów bliski 4, krok 7 daje 1,95', () => {
    const { states } = runSteps(lesson, DEFAULT);
    const s = states.at(-1) as State;
    const first = s.stacja[1];
    const dx = Math.abs(first.ms[0] - 20.05) / 0.564;
    const dy = Math.abs(first.crashes[0] / 100 - 0.1515) / 0.0359;
    expect(dx).toBeGreaterThan(0.3);
    expect(dx).toBeLessThan(1.5);
    expect(dy).toBeLessThan(1.5);
    expect(Math.abs(sdev(first.ms) / 0.564 - 1)).toBeLessThan(0.08);
    const ratio = sdev(s.stacja[1].ms) / sdev(s.stacja[3].ms);
    expect(Math.abs(ratio - 4)).toBeLessThan(0.3);
    const d = avg(Array.from(s.sims.beta[1], (x) => Math.abs(x - 20.05)));
    expect(d.toFixed(2)).toBe('1.95');
  });
});

it('obciążenie: zastrzeżenie, że niezależność od liczebności dotyczy obciążenia ze źródła', () => {
  const note = sheet.words.find((w) => w.name === 'obciążenie')!.note!;
  expect(note).not.toContain('w tym wzorze nie występuje');
  expect(note).toContain('nie zależy od liczebności próby');
  expect(note).toContain('maleje z liczebnością');
  const { states, env } = runSteps(lesson, lesson.defaultSeed!, {}, {});
  const why = (id: string): string => { const k = lesson.steps.findIndex((s) => s.id === id); return richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env)); };
  expect(why('sklad')).toContain('obciążenia wynikającego ze źródła');
  expect(why('bok')).toContain('nie przesunięcie wynikające ze źródła');
  expect(why('bok')).toContain('z liczebnością maleje');
});
