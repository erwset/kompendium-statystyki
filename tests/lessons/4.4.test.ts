/**
 * Lekcja 4.4 „Generator liniowy kongruencyjny (LCG)” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone własnym przepisem testu (bez model.ts): okresy, pętle, 512 par, zakres 100 i milion.
 *   3. Wzory kroków z niezależnego rachunku; „pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Predykcje, zadania (klucze ze specyfikacji, manipulacja na wszystkich 4 096 ustawieniach), piaskownica, pułapki.
 *   5. Animacja (t = 0 i t = 1), podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/4.4/lesson';
import glossary from '../../src/lessons/4.4/glossary';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ───────────────────────────── niezależny generator testu ─────────────────────────────

const nxt = (x: number, a: number, c: number, m = 64): number => (a * x + c) % m;
function period(seed: number, a: number, c: number, m = 64): number {
  const seen = new Map<number, number>();
  let x = seed;
  for (let i = 0; ; i++) {
    if (seen.has(x)) return i - seen.get(x)!;
    seen.set(x, i);
    x = nxt(x, a, c, m);
  }
}
/** Długości pętli przepisu bez dobiegów (mnożnik nieparzysty): od najdłuższej. */
function cycleLengths(a: number, c: number, m = 64): number[] {
  const done = new Set<number>();
  const out: number[] = [];
  for (let s = 0; s < m; s++) {
    if (done.has(s)) continue;
    let x = s;
    let n = 0;
    do {
      done.add(x);
      x = nxt(x, a, c, m);
      n++;
    } while (x !== s);
    out.push(n);
  }
  return out.sort((p, q) => q - p);
}

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const ids = lesson.steps.map((s) => s.id);
const at = (id: string): number => ids.indexOf(id) + 1;
const formulaText = (f: LiveFormula): string => `${f.result.label} = ${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const labelsOf = (spec: SceneSpec): string[] => spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((l) => l.text) : []));
const demoEnv = (demo: Demo<unknown>, over: Record<string, unknown> = {}, seed = DEFAULT) => makeEnv(seed, { ...defaultParams(demo.params), ...(over as Record<string, number>) });
const task = (id: string) => lesson.tasks.find((t) => t.id === id)!;

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 4.4: liczby ze specyfikacji', () => {
  it('21 × stan + 7: od 0 — 0, 7, 26, 41, 36, 59, 30; okres 64; 21 × 7 + 7 = 154 → 26', () => {
    const xs = [0];
    for (let i = 0; i < 6; i++) xs.push(nxt(xs[i], 21, 7));
    expect(xs).toEqual([0, 7, 26, 41, 36, 59, 30]);
    expect([21 * 7 + 7, 154 - 128]).toEqual([154, 26]);
    for (const s of [0, 13, 63]) expect(period(s, 21, 7)).toBe(64);
  });

  it('pętle: 21/8 i 13/8 — 16, 16, 8, 8, 4, 4, 2, 2, 1, 1, 1, 1; 23/7 — cztery po 16; 5 × stan — 16, 8, 4, 1 z ziaren 1, 2, 4, 0', () => {
    const twelve = [16, 16, 8, 8, 4, 4, 2, 2, 1, 1, 1, 1];
    expect(cycleLengths(21, 8)).toEqual(twelve);
    expect(cycleLengths(13, 8)).toEqual(twelve);
    expect([period(0, 21, 8), period(0, 13, 8), period(10, 13, 8)]).toEqual([8, 8, 1]);
    expect(cycleLengths(23, 7)).toEqual([16, 16, 16, 16]);
    expect([1, 2, 4, 0].map((s) => period(s, 5, 0))).toEqual([16, 8, 4, 1]);
  });

  it('512 z 4 096 par ma pełny okres (mnożnik 4k + 1, przyrost nieparzysty); 32 przyrosty przy mnożniku 21', () => {
    let n = 0;
    for (let a = 0; a < 64; a++) for (let c = 0; c < 64; c++) if (period(0, a, c) === 64) {
      n++;
      expect(a % 4 === 1 && c % 2 === 1).toBe(true);
    }
    expect(n).toBe(512);
    expect(Array.from({ length: 64 }, (_, c) => period(0, 21, c)).filter((p) => p === 64).length).toBe(32);
  });

  it('zakres 100: 21/7 okres 100, 13/5 z ziarna 42 — 20, 41/3 — 100, 11/10 — 10, 31/9 — 50; milion: 11 → 500 000, 21 → 1 000 000', () => {
    expect([period(0, 21, 7, 100), period(42, 13, 5, 100), period(0, 41, 3, 100), period(0, 11, 10, 100), period(0, 31, 9, 100)]).toEqual([100, 20, 100, 10, 50]);
    expect(period(0, 11, 7, 1_000_000)).toBe(500_000);
  });
});

// ───────────────────────────── kroki ─────────────────────────────

describe('lekcja 4.4: kroki przeliczone niezależnie', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: wartości wzorów i bot z kroku 3`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed);
      const f = (id: string): number[] => lesson.steps[at(id) - 1].formulas!(states[at(id)], env).map((x) => x.result.value);
      expect(f('przepis')).toEqual([154, 26]);
      expect(f('okres')).toEqual([64, 0]);
      expect(f('zmiana')).toEqual([64]);
      expect(f('warunek1')).toEqual([8]);
      expect(f('warunek2')).toEqual([22, 5.5]);
      expect(f('sprawdzian')).toEqual([100, 4, 2.4]);
      expect(f('bez-przyrostu')).toEqual([16]);
      expect(f('odpowiedz')).toEqual([512, 0.125]);
      const bot = (states[at('zmiana')] as State).bot!;
      expect(bot).toBeGreaterThanOrEqual(1);
      expect(bot).toBeLessThan(64);
      // długość pętli bota przeliczona przejściem
      const what = richToPlain(resolveText(lesson.steps[at('zmiana') - 1].what, states[at('zmiana')], env));
      const len = period(bot, 21, 8);
      if (len !== 8 || ![0, 8, 16, 24, 32, 40, 48, 56].includes(bot)) expect(what).toContain(`${len} ${len === 1 ? 'stan' : len < 5 ? 'stany' : 'stanów'}.`);
    });
  }

  it('krok 5 na suwakach: wartości i tekst prawdziwe na siatce ustawień', () => {
    for (const [a, c] of [[0, 0], [63, 63], [1, 1], [21, 7], [2, 1], [5, 2], [23, 7], [13, 8]]) {
      const { states, env } = runSteps(lesson, DEFAULT, { mnoznik: a, przyrost: c });
      const st = states[at('warunek2')];
      const vals = lesson.steps[at('warunek2') - 1].formulas!(st, env).map((x) => x.result.value);
      expect(vals).toEqual([a - 1, (a - 1) / 4]);
      const what = richToPlain(resolveText(lesson.steps[at('warunek2') - 1].what, st, env));
      const p = period(0, a, c);
      if (a !== 23 || c !== 7) expect(what).toContain(`okres z ziarna 0: ${p} `);
      if (p === 64) expect(what).toContain('okres jest pełny');
      const labels = labelsOf(lesson.view(st, env));
      expect(labels).toContain(`okres = ${p}`);
    }
  });

  it('pokazane składniki dają pokazany wynik: teksty, wzory i podpisy, ziarna 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env, views } = runSteps(lesson, seed, { mnoznik: seed % 64, przyrost: (seed * 7) % 64 });
      lesson.steps.forEach((s, k) => {
        const st = states[k + 1];
        const where = `ziarno ${seed}, krok ${s.id}`;
        found += expectArithmetic(richToPlain(resolveText(s.what, st, env)), `${where}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(s.why, st, env)), `${where}: po co`);
        for (const f of s.formulas?.(st, env) ?? []) found += expectArithmetic(formulaText(f), where);
      });
      views.forEach((v, i) => labelsOf(v).forEach((t) => (found += expectArithmetic(t, `ziarno ${seed}, obraz ${i}`))));
    }
    for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
    expect(found).toBeGreaterThan(100);
  });
});

// ───────────────────────────── predykcja ─────────────────────────────

describe('lekcja 4.4: predykcja w kroku 3', () => {
  it('8 trafione, 16 i 4 blisko, 64 daleko; pierwsza podpowiedź bez wyniku', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const p = lesson.steps[at('zmiana') - 1].predict!;
    const st = states[at('zmiana')];
    expect(gradePredict(p, 8, st, env).verdictKind).toBe('trafione');
    for (const v of [16, 4]) expect(gradePredict(p, v, st, env).verdictKind).toBe('blisko');
    for (const v of [64, 7, 33]) expect(gradePredict(p, v, st, env).verdictKind).toBe('daleko');
    expect(richToPlain(p.hints[0])).not.toMatch(/(?<![\d,])8(?![\d,])/);
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 4.4: zadania', () => {
  it('pięć zadań w rodzajach ze specyfikacji', () => {
    expect(lesson.tasks.map((t) => t.kind)).toEqual(['manipulacja', 'liczbowe', 'wybor', 'predykcja', 'znajdz-blad']);
  });

  it('zadanie 1: warunek prawdziwy przy każdym z 4 096 ustawień; mnożnik 1 z pełnym okresem odrzucony', () => {
    const t = task('4.4-z1') as ManipulationTask;
    for (let a = 0; a < 64; a++) {
      for (let c = 0; c < 64; c++) {
        const env = makeEnv(DEFAULT, { mnoznik: a, przyrost: c });
        const r = gradeManipulation(t, t.demo.init(env), env);
        const p = period(0, a, c);
        expect(r.ok, `a = ${a}, c = ${c}`).toBe(p === 64 && a !== 1);
        if (a === 1 && p === 64) expect(richToPlain(r.status)).toContain('pułapkę 1');
        else expect(richToPlain(r.status)).toContain(`Okres ${p}`);
      }
    }
  });

  it('zadanie 2: 32; pomyłki 64, 31, 16 rozpoznane bez zdradzania wyniku', () => {
    const t = task('4.4-z2') as NumericTask;
    expect(t.answer).toBe(32);
    expect(t.mistakes!.map((m) => m.value)).toEqual([64, 31, 16]);
    for (const m of t.mistakes!) expect(richToPlain(m.message)).not.toMatch(/\b32\b/);
    expect(richToPlain(t.hints[0])).not.toMatch(/\b32\b/);
    expect(gradeTask(t, '32').correct).toBe(true);
  });

  it('zadanie 3: prawdziwe a i c; błędne „Kusi, bo… Ale…” bez zdradzania dobrych', () => {
    const t = task('4.4-z3') as ChoiceTask;
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'c']);
    for (const o of t.options.filter((x) => !x.correct)) expect(richToPlain(o.why)).toMatch(/^Kusi, bo .+ Ale /);
  });

  it('zadanie 4: prawda 8; 8 trafione, 4 blisko, 16 (okres z ziarna 1) i 64 daleko', () => {
    const t = task('4.4-z4') as PredictTask;
    const env = demoEnv(t.demo!);
    const st = t.demo!.init(env);
    expect(gradePredict(t, 8, st, env).verdictKind).toBe('trafione');
    expect(gradePredict(t, 4, st, env).verdictKind).toBe('blisko');
    for (const v of [16, 64, 32, 1]) expect(gradePredict(t, v, st, env).verdictKind).toBe('daleko');
    expect(t.reveal(16, st, env).comment).toContain('Okres zależy od ziarna');
  });

  it('zadanie 5: błędne fragmenty 3 i 4', () => {
    const t = task('4.4-z5') as FindErrorTask;
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  });
});

// ───────────────────────────── piaskownica i pułapki ─────────────────────────────

describe('lekcja 4.4: piaskownica i pułapki', () => {
  it('piaskownica: okres i pętle z własnego przepisu na siatce ustawień; losowe ziarno zależy od ziarna kompendium', () => {
    const demo = lesson.sandbox as Demo<{ seed: number }>;
    for (const [m, a, c, z] of [[64, 21, 7, 0], [100, 13, 5, 42], [90, 31, 7, 5], [256, 255, 255, 255], [2, 0, 0, 1], [210, 211, 1, 3]]) {
      const env = demoEnv(demo, { zakres: m, mnoznik: a, przyrost: c, ziarno: z });
      const s = demo.init(env);
      const r = demo.readouts!(s, env);
      expect(r[0].text).toMatch(new RegExp(`^${period(z % m, a % m, c % m, m)} `));
    }
    const seeds = [1, 2, 3, 4, 5].map((k) => demo.init(demoEnv(demo, { start: 'losowe' }, k)).seed);
    expect(new Set(seeds).size).toBeGreaterThan(1);
  });

  it('pułapka 1: przy 21 × stan + 7 punkty na 4 liniach (x + 3 × następny), przy liczniku na 2; okres 64 w obu', () => {
    const demo = lesson.traps[0].demo as Demo<{ lines: number; period: number }>;
    const lines = new Set(Array.from({ length: 64 }, (_, x) => Math.floor((x + 3 * nxt(x, 21, 7)) / 64))).size;
    const lekcja = demo.init(demoEnv(demo, { przepis: 'lekcja' }));
    expect([lekcja.lines, lekcja.period]).toEqual([lines, 64]);
    const licznik = demo.init(demoEnv(demo, { przepis: 'licznik' }));
    expect([licznik.lines, licznik.period]).toEqual([2, 64]);
  });

  it('pułapka 2: okres z każdego ziarna 0–63 zgodny z przejściem; pułapka 3: 500 000 i 1 000 000', () => {
    const d2 = lesson.traps[1].demo as Demo<{ period: number }>;
    for (let z = 0; z < 64; z++) expect(d2.init(demoEnv(d2, { ziarno: z })).period).toBe(period(z, 13, 8));
    const d3 = lesson.traps[2].demo as Demo<{ period: number }>;
    expect(d3.init(demoEnv(d3, { mnoznik: '11' })).period).toBe(500_000);
    expect(d3.init(demoEnv(d3, { mnoznik: '21' })).period).toBe(1_000_000);
  });
});

// ───────────────────────────── scena, animacja, słownik ─────────────────────────────

describe('lekcja 4.4: scena i animacja', () => {
  it('animacja kroku 2: t = 0 to obraz sprzed kroku, t = 1 — po kroku; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((s, k) => {
      if (!s.animate) return;
      expect(s.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(s.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) s.animate.frame(states[k], states[k + 1], t, env);
      expect((performance.now() - t0) / 5, `krok ${s.id}`).toBeLessThan(8);
    });
  });

  it('podpisy bez nachodzenia i w kadrze: kroki, klatki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of [1, 2, 4]) {
      for (const over of [{} as Record<string, number>, { mnoznik: 0, przyrost: 0 }, { mnoznik: 63, przyrost: 63 }, { mnoznik: 21, przyrost: 7 }]) {
        const { states, env, views } = runSteps(lesson, seed, over);
        views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed} ${JSON.stringify(over)}, pozycja ${i}`)));
        lesson.steps.forEach((s, k) => {
          if (!s.animate) return;
          for (const t of [0.1, 0.5, 0.97]) problems.push(...labelProblems(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${s.id}, t = ${t}`));
        });
      }
    }
    const sb = lesson.sandbox as Demo<unknown>;
    for (const over of [{}, { zakres: 2 }, { zakres: 256, mnoznik: 255, przyrost: 255 }, { zakres: 210 }, { widok: 'pary' }, { widok: 'pary', zakres: 256 }, { zakres: 100, mnoznik: 13, przyrost: 5, ziarno: 42 }]) {
      const env = demoEnv(sb, over);
      problems.push(...labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(over)}`));
    }
    for (const t of lesson.traps) {
      const demo = t.demo as Demo<unknown>;
      for (const over of [{}, { przepis: 'lekcja' }, { ziarno: 63 }, { mnoznik: '21' }]) {
        const env = demoEnv(demo, over);
        problems.push(...labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${t.id} ${JSON.stringify(over)}`));
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: Demo<unknown> }).demo;
      if (!demo) continue;
      for (const over of [{}, { mnoznik: 0, przyrost: 0 }, { mnoznik: 63, przyrost: 63 }]) {
        const env = demoEnv(demo, over);
        problems.push(...labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `zadanie ${t.id}`));
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});

describe('lekcja 4.4: słownik i przebieg domyślny', () => {
  it('odnośniki [[…]] trafiają w słownik; hasła lekcji istnieją po scaleniu', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]);
    for (const t of [...texts, ...lesson.traps.map((x) => x.body), ...lesson.tasks.map((x) => x.prompt)]) {
      for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    }
    for (const e of glossary) expect(findTerm(e.id)?.lessons).toContain('4.4');
  });

  it('przebieg domyślny: drugi bot trafia na pętlę 16 stanów, inną niż pętla ziarna 0', () => {
    const bot = (runSteps(lesson, DEFAULT).states[at('zmiana')] as State).bot!;
    expect(period(bot, 21, 8)).toBe(16);
  });
});

describe('lekcja 4.4: poprawki po recenzji', () => {
  const period = (seed: number, a: number, c: number, m: number): number => {
    const seen = new Map<number, number>();
    let x = seed;
    for (let i = 0; !seen.has(x); i++) {
      seen.set(x, i);
      x = (a * x + c) % m;
    }
    return seen.size - seen.get(x)!;
  };
  const textOf = (id: string, field: 'what' | 'why'): string => {
    const { states, env } = runSteps(lesson, DEFAULT);
    return richToPlain(resolveText(lesson.steps[at(id) - 1][field], states[at(id)] as State, env));
  };

  it('krok 4: „zakres / wspólny dzielnik” to tylko górna granica — (3 × stan + 2) modulo 64 z 0 ma okres 16, nie 32', () => {
    expect(period(0, 3, 2, 64)).toBe(16);
    const { states, env } = runSteps(lesson, DEFAULT);
    const f = lesson.steps[at('warunek1') - 1].formulas!(states[at('warunek1')] as State, env)[0];
    expect(f.result.label).toContain('stany podzielne przez 8');
    expect(f.note).toContain('górna granica');
  });

  it('krok 5 objaśnia liczbę pierwszą i ma hasło w słowniku', () => {
    expect(textOf('warunek2', 'what')).toContain('Liczba pierwsza (prime number) to liczba większa od 1');
    expect(findTerm('liczba pierwsza')?.lessons).toContain('4.4');
    expect(glossary.some((e) => e.id === 'liczba pierwsza')).toBe(true);
  });

  it('pułapka 2: okres bywa równy dla każdego ziarna także bez pełnego okresu — (1 × stan + 8) modulo 64', () => {
    for (let s = 0; s < 64; s++) expect(period(s, 1, 8, 64)).toBe(8);
    const body = lesson.traps.find((t) => t.id === 'ziarno')!.body;
    expect(body).not.toContain('Tak jest tylko przy pełnym okresie');
    expect(body).toContain('nic pewnego');
  });

  it('krok 7: reguła ćwiartki tylko od zakresu 8 — (3 × stan) modulo 4 z ziarna 1 ma okres 2', () => {
    expect(period(1, 3, 0, 4)).toBe(2);
    expect(textOf('bez-przyrostu', 'what')).toContain('potęgą dwójki (od 8 w górę)');
  });

  it('fix.text pułapek bez „Lekcja”, teksty bez „jasnoniebieski”', () => {
    for (const t of lesson.traps) expect(t.fix!.text).not.toMatch(/^Lekcja/);
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((_st, i) => {
      const cap = lesson.view(states[i + 1], env).caption ?? '';
      expect(cap).not.toMatch(/jasnoniebiesk/);
    });
  });
});
