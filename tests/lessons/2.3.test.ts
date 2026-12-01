/**
 * Lekcja 2.3 „Reguły: nie, lub, i” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Surowe flagi stanu: liczby dnia (600 / 160 / 100) na wielu ziarnach, inne ziarno → inne sesje.
 *   3. Wartości wzorów przeliczone z flag zwykłym filtrowaniem (bez model.ts), suwak kroku 6 na każdym położeniu.
 *   4. Pokazane składniki dają pokazany wynik (ziarna 1–20, teksty kroków, pułapek, zadań, ściągi).
 *   5. Opis klocka po najechaniu zgadza się z flagami tej sesji; kolory i lampki z pól.
 *   6. Klucze zadań ze specyfikacji; manipulacja na każdym położeniu suwaka; predykcje.
 *   7. Animacje (t = 0 / t = 1, czas klatki), podpisy w kadrze, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { BlockItem, Demo, LiveFormula, ManipulationTask, NumericTask, ChoiceTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_AND, PREDICT_UNION, type State } from '../../src/lessons/2.3/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const N = 2000;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;

/** Liczby z flag zwykłym filtrowaniem. */
function tally(s: State) {
  const ids = Array.from({ length: s.day.clip.length }, (_, i) => i);
  const clip = ids.filter((i) => s.day.clip[i] === 1).length;
  const err = ids.filter((i) => s.day.err[i] === 1).length;
  const both = ids.filter((i) => s.day.clip[i] === 1 && s.day.err[i] === 1).length;
  const union = ids.filter((i) => s.day.clip[i] === 1 || s.day.err[i] === 1).length;
  return { all: ids.length, clip, err, both, union, none: ids.length - union };
}

/** Część wspólna z geometrii ze specyfikacji: 20 × max(0, min(8, 15 − c)). */
const specOverlap = (c: number): number => 20 * Math.max(0, Math.min(8, 15 - c));

const values = (f: LiveFormula): number[] => [f.result.value, ...f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { value: number }).value)];
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const blocks = (spec: SceneSpec, id: string): BlockItem[] => {
  const a = spec.actors.find((x) => x.id === id);
  return a && a.kind === 'blocks' ? a.items : [];
};
const formulaText = (f: LiveFormula): string =>
  `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`.replace(/\( /g, '(').replace(/ \)/g, ')');

// ───────────────────────────── 2. surowe dane ─────────────────────────────

describe('2.3: liczby dnia nie zależą od ziarna, sesje — tak', () => {
  it('na 15 ziarnach: 2 000 / 600 / 160 / 100, c = 15 → 0 wspólnych; różne ziarna → różne sesje', () => {
    const firstClip: string[] = [];
    for (let seed = 1; seed <= 15; seed++) {
      const { states } = runSteps(lesson, seed);
      for (const s of states) {
        const t = tally(s);
        expect([t.all, t.clip, t.err], `ziarno ${seed}, ${s.phase}`).toEqual([N, 600, 160]);
        expect(t.both, `ziarno ${seed}, ${s.phase}`).toBe(specOverlap(s.c));
      }
      expect(states[idx('rozlaczne')].c).toBe(15);
      expect(tally(states[idx('rozlaczne')]).both).toBe(0);
      expect(tally(states[idx('lub')])).toMatchObject({ both: 100, union: 660, none: 1340 });
      firstClip.push(Array.from(states[0].day.clip.slice(0, 40)).join(''));
    }
    expect(new Set(firstClip).size).toBeGreaterThan(10);
  });
});

// ───────────────────────────── 3. wartości wzorów z flag ─────────────────────────────

describe('2.3: wzory kroków przeliczone z flag', () => {
  it('ziarna 1, 2, 12345: wynik każdego wzoru zgadza się z filtrowaniem flag', () => {
    for (const seed of [1, 2, 12345]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        const t = tally(s);
        const f = step.formulas?.(s, env) ?? [];
        const expected: Record<string, number[]> = {
          kwadrat: [1],
          przyciecie: [t.clip / N],
          nie: [1 - t.clip / N, N - t.clip],
          rozlaczne: [t.union / N],
          lub: [t.union / N],
          i: [t.both / N, t.union / N, Math.min(t.clip, t.err) / N, Math.max(t.clip, t.err) / N],
          czyste: [t.none / N, t.none],
          granica: [(t.clip + t.err) / N],
        };
        expect(f.map((x) => x.result.value), `ziarno ${seed}, krok ${step.id}`).toEqual(expected[step.id].map((v) => expect.closeTo(v, 9)));
      });
      // reguła dodawania: składniki to szanse z flag
      const lub = lesson.steps[idx('lub') - 1].formulas!(states[idx('lub')], env)[0];
      const t = tally(states[idx('lub')]);
      expect(values(lub).map((v) => Math.round(v * 100) / 100)).toEqual([t.union / N, t.clip / N, t.err / N, t.both / N]);
    }
  });

  it('krok 6: każde położenie suwaka (0…42) — część wspólna 20 × max(0, min(8, 15 − c)), „lub” = 760 − wspólne', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const k = idx('i');
    const step = lesson.steps[k - 1];
    const base = runSteps(lesson, 3).states[k - 1];
    for (let c = 0; c <= 42; c++) {
      const env = makeEnv(3, { c });
      const s = step.apply(base, env);
      const t = tally(s);
      expect(t.both, `c = ${c}`).toBe(specOverlap(c));
      const f = step.formulas!(s, env);
      expect(f[0].result.value).toBeCloseTo(specOverlap(c) / N, 9);
      expect(f[1].result.value).toBeCloseTo((760 - specOverlap(c)) / N, 9);
      const what = richToPlain(resolveText(step.what, s, env));
      if (c <= 7) expect(what).toContain('cały w pasie');
      else if (c >= 15) expect(what).toContain('poza pasem');
      else expect(what).toContain('częściowo');
      expectArithmetic(what + richToPlain(resolveText(step.why, s, env)), `c = ${c}`);
    }
  });
});

// ───────────────────────────── 4. działania w tekstach ─────────────────────────────

function lessonTexts(): string[] {
  const out: string[] = [];
  for (const t of lesson.traps) out.push(t.claim, t.body, t.watch ?? '');
  for (const task of flattenTasks(lesson.tasks)) {
    out.push(task.prompt, task.explanation, ...task.hints);
    if (task.kind === 'liczbowe') out.push(...task.solution, ...(task.mistakes ?? []).map((m) => m.message));
    if (task.kind === 'wybor') out.push(...task.options.map((o) => o.text + ' ' + o.why));
    if (task.kind === 'znajdz-blad') out.push(task.context ?? '', task.correctReasoning, ...task.segments.map((x) => x.text + ' ' + x.why));
  }
  out.push(...lesson.sheet.words.map((w) => w.note ?? ''), ...lesson.sheet.python.map((p) => p.note ?? ''), ...lesson.sheet.sql.map((p) => p.note ?? ''));
  return out.map(richToPlain);
}

describe('2.3: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: teksty kroków, wzory i podpisy sceny', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states, views } = runSteps(lesson, seed);
      found += expectArithmetic(richToPlain(resolveText(lesson.question, states[0], env)), 'pytanie');
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        const where = `ziarno ${seed}, krok ${step.id}`;
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)) + '\n' + richToPlain(resolveText(step.why, s, env)), where);
        for (const f of step.formulas?.(s, env) ?? []) {
          found += expectArithmetic(formulaText(f), `${where}, wzór „${f.result.label}”`);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `${where}, uwaga`);
        }
      });
      for (const v of views) for (const a of v.actors) if (a.kind === 'labels') for (const l of a.items) found += expectArithmetic(l.text, `ziarno ${seed}, podpis`);
    }
    for (const t of lessonTexts()) found += expectArithmetic(t, 'pułapki/zadania/ściąga');
    expect(found).toBeGreaterThan(100);
  });
});

// ───────────────────────────── 5. scena z flag ─────────────────────────────

describe('2.3: klocki i opisy sesji', () => {
  it('ziarna 1 i 2: każdy klocek to inna sesja, opis i lampka zgadzają się z flagami', () => {
    for (const seed of [1, 2]) {
      const { states, views } = runSteps(lesson, seed);
      for (const k of [idx('lub'), idx('rozlaczne'), idx('czyste')]) {
        const s = states[k];
        const items = blocks(views[k], 'sesje');
        expect(items).toHaveLength(N);
        const seen = new Set<number>();
        for (const it of items) {
          const m = /^sesja (\d[\d ]*): (.*)$/.exec(it.info ?? '');
          expect(m, it.info).not.toBeNull();
          const i = Number(m![1].replace(/ /g, '')) - 1;
          seen.add(i);
          const clip = s.day.clip[i] === 1;
          const err = s.day.err[i] === 1;
          expect(m![2].startsWith(clip ? 'przycięcie' : err ? 'błąd' : 'bez przycięcia i bez błędu'), it.info).toBe(true);
          expect(it.glow ?? false).toBe(err);
          expect(it.color).toBe(clip ? 'orange' : 'blue');
          expect(it.tags!.includes('oba')).toBe(clip && err);
        }
        expect(seen.size).toBe(N);
      }
    }
  });

  it('krok 1: klocki szare, bez lampek; krok 2: pas 15 kolumn z lewej', () => {
    const { views } = runSteps(lesson, 1);
    const k1 = blocks(views[idx('kwadrat')], 'sesje');
    expect(k1.every((b) => b.color === 'neutral' && !b.glow)).toBe(true);
    const k2 = blocks(views[idx('przyciecie')], 'sesje');
    const orange = k2.filter((b) => b.color === 'orange');
    expect(orange).toHaveLength(600);
    const maxX = Math.max(...orange.map((b) => b.pos[0]));
    expect(k2.filter((b) => b.color === 'blue').every((b) => b.pos[0] > maxX)).toBe(true);
  });
});

// ───────────────────────────── 6. zadania i predykcje ─────────────────────────────

const allTasks = flattenTasks(lesson.tasks);
const task = <T extends Task>(id: string): T => allTasks.find((t) => t.id === id) as unknown as T;

describe('2.3: klucze zadań ze specyfikacji', () => {
  it('liczbowe: 0,25; studium 0,3125 i 0,275; pomyłki 0,28 / 0,22 / 0,013 rozpoznane', () => {
    const z1 = task<NumericTask>('2.3-z1');
    expect(z1.answer).toBeCloseTo(0.25, 9);
    for (const [ans, ok] of [['0,25', true], ['25%', true], ['0,28', false], ['0,22', false], ['0,013', false]] as const) {
      expect(gradeTask(z1, ans).correct, ans).toBe(ok);
    }
    expect(z1.mistakes!.map((m) => m.value)).toEqual(expect.arrayContaining([expect.closeTo(0.28, 6), expect.closeTo(0.22, 6), expect.closeTo(0.0132, 6)]));
    expect(task<NumericTask>('2.3-z5a').answer).toBeCloseTo((1000 + 400 - 150) / 4000, 9);
    expect(task<NumericTask>('2.3-z5b').answer).toBeCloseTo(0.3125 - 0.0375, 9);
    // wynik zaokrąglony do dwóch miejsc (tak jak lekcja pokazuje szanse) jest przyjmowany, znane pomyłki nie
    for (const [ans, ok] of [['0,31', true], ['31%', true], ['0,3125', true], ['0,35', false]] as const) expect(gradeTask(task<NumericTask>('2.3-z5a'), ans).correct, ans).toBe(ok);
    for (const [ans, ok] of [['0,27', true], ['0,28', true], ['27,5%', true], ['0,3125', false], ['0,0375', false]] as const) expect(gradeTask(task<NumericTask>('2.3-z5b'), ans).correct, ans).toBe(ok);
    const z5c = task<ChoiceTask>('2.3-z5c');
    expect(z5c.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['nie']);
  });

  it('wybór wielokrotny: cztery zdania pewne, iloczyn i suma — nie', () => {
    const z2 = task<ChoiceTask>('2.3-z2');
    const good = z2.options.filter((o) => o.correct).map((o) => richToPlain(o.text));
    expect(good).toEqual(['Co najmniej 30% sesji miało jakiś problem.', 'Najwyżej 38% sesji miało jakiś problem.', 'Najwyżej 8% sesji miało oba problemy.', 'Co najmniej 62% sesji było czystych.']);
    const bad = z2.options.filter((o) => !o.correct).map((o) => richToPlain(o.text));
    expect(bad).toEqual(['Dokładnie 2,4% sesji miało oba problemy.', 'Dokładnie 38% sesji miało jakiś problem.']);
  });

  it('manipulacja: spełnione tylko przy c = 12, status prawdziwy przy każdym położeniu (ziarna 1 i 7)', () => {
    const z3 = task<ManipulationTask>('2.3-z3');
    for (const seed of [1, 7]) {
      for (let c = 0; c <= 42; c++) {
        const env = makeEnv(seed, { ...defaultParams(z3.demo.params), c });
        const st = z3.demo.init(env);
        const r = gradeManipulation(z3, st, env);
        const union = 760 - specOverlap(c);
        expect(r.ok, `c = ${c}`).toBe(c === 12);
        const plain = richToPlain(r.status);
        expect(plain).toContain(`lub = 0,${String(union / 20).padStart(2, '0')}`);
        if (union > 700) expect(plain).toContain('Za dużo');
        if (union < 700) expect(plain).toContain('Za mało');
      }
    }
  });

  it('znajdź błąd: błędne fragmenty to „8 + 30 + 3 = 41%” i „59% czystych”', () => {
    const z4 = allTasks.find((t) => t.id === '2.3-z4');
    expect(z4?.kind).toBe('znajdz-blad');
    if (z4?.kind !== 'znajdz-blad') return;
    expect(z4.segments.filter((x) => x.isError).map((x) => x.text)).toEqual(['a razem 8 + 30 + 3 = 41% sesji miało problem,', 'więc 59% sesji było czystych.']);
  });

  it('predykcje: 660 trafione, 760 daleko z komentarzem o podwójnym liczeniu; zakres 0–8% trafiony, punkt 2,4% — nie', () => {
    const { env, states } = runSteps(lesson, 1);
    const pu = lesson.steps[idx('lub') - 1].predict!;
    expect(pu.id).toBe(PREDICT_UNION);
    expect(gradePredict(pu, 660, states[idx('lub')], env).verdictKind).toBe('trafione');
    const wrong = gradePredict(pu, 760, states[idx('lub')], env);
    expect(wrong.verdictKind).toBe('daleko');
    expect(richToPlain(wrong.details[0])).toContain('dwa razy');
    const pa = lesson.steps[idx('i') - 1].predict!;
    expect(pa.id).toBe(PREDICT_AND);
    expect(gradePredict(pa, [0, 0.08], states[idx('i')], env).verdictKind).toBe('trafione');
    const point = gradePredict(pa, [0.024, 0.024], states[idx('i')], env);
    expect(point.verdictKind).toBe('daleko');
    expect(richToPlain(point.details[0])).toContain('iloczyn');
    expect(gradePredict(pa, [0, 0.1], states[idx('i')], env).verdictKind).toBe('blisko');
    // treści predykcji są stałe (bez liczb ze stanu)
    for (const p of [pu, pa]) expect(typeof p.prompt).toBe('string');
  });
});

// ───────────────────────────── 7. animacje, podpisy, słownik ─────────────────────────────

describe('2.3: animacje', () => {
  it('t = 0 → obraz przed krokiem, t = 1 → po kroku; bez skoków aktorów; klatka poniżej 8 ms', () => {
    const { env, states, views } = runSteps(lesson, 1);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      for (let j = 1; j <= 3; j++) step.animate.frame(states[k], states[k + 1], j / 4, env); // rozgrzewka pamięci
      const t0 = performance.now();
      for (let j = 1; j < 40; j++) step.animate.frame(states[k], states[k + 1], j / 40, env);
      expect((performance.now() - t0) / 39, `krok ${step.id}`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });

  it('krok 5: w trakcie pasek ma 760 sesji (część wspólna dwa razy), na końcu 660', () => {
    const { env, states } = runSteps(lesson, 1);
    const k = idx('lub');
    const len = (spec: SceneSpec): number => blocks(spec, 'pasek').reduce((s, b) => s + ((b.opacity ?? 1) > 0 ? (b.size as number[])[2] : 0), 0);
    const mid = lesson.steps[k - 1].animate!.frame(states[k - 1], states[k], 0.5, env);
    const end = lesson.steps[k - 1].animate!.frame(states[k - 1], states[k], 1, env);
    expect(len(mid) / len(end)).toBeCloseTo(760 / 660, 3);
  });
});

describe('2.3: podpisy w kadrze i bez nachodzenia', () => {
  it('każdy krok (ziarna 1 i 2), klatki animacji, pokazy na skrajach', () => {
    const problems: string[] = [];
    for (const seed of [1, 2]) {
      const { env, states, views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((step, k) => {
        if (step.animate) for (const t of [0.2, 0.5, 0.8]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`));
      });
    }
    const check = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, sets: Array<Record<string, unknown>>) => {
      for (const p of sets) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...(p as object) });
        problems.push(...labelProblems(demo.view(demo.init(env), env), area.W, area.H, `${where} ${JSON.stringify(p)}`));
      }
    };
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, { clip: 0 }, { clip: 0.6 }, { err: 0.2, c: 48 }, { clip: 0.6, err: 0.2, ev: 'zadne' }, { ev: 'oba' }]);
    const cs = Array.from({ length: 43 }, (_, c) => ({ c }));
    lesson.traps.forEach((t) => check(t.demo!, AREA.pulapki, `pułapka ${t.id}`, t.id === 'mnozy-odsetki' ? cs : t.demo!.params[0].options!.map((o) => ({ [t.demo!.params[0].id]: o.value }))));
    check(task<ManipulationTask>('2.3-z3').demo, AREA.zadania, 'zadanie 3', cs);
    expect(problems).toEqual([]);
  });
});

describe('2.3: piaskownica i słownik', () => {
  it('piaskownica: „lub” trzema drogami daje to samo na siatce ustawień', () => {
    for (const clip of [0, 0.14, 0.3, 0.6]) {
      for (const err of [0.02, 0.08, 0.2]) {
        for (const c of [0, 10, 25, 48]) {
          const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), clip, err, c });
          const f = lesson.sandbox.formulas!(lesson.sandbox.init(env), env);
          expect(near(f[0].result.value, f[1].result.value) && near(f[1].result.value, f[2].result.value), `${clip}/${err}/${c}`).toBe(true);
          expect(f[1].expr.filter((x) => typeof x !== 'string').map((x) => (x as { text: string }).text).slice(0, 2)).toEqual([clip.toFixed(2).replace('.', ','), err.toFixed(2).replace('.', ',')]);
        }
      }
    }
  });

  it('piaskownica: iloczyn szans zawsze z trzema miejscami po przecinku', () => {
    for (const [clip, err, want] of [[0.3, 0.2, '0,060'], [0, 0.08, '0,000'], [0.3, 0.08, '0,024']] as const) {
      const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), clip, err });
      const r = lesson.sandbox.readouts!(lesson.sandbox.init(env), env).find((x) => x.label.startsWith('gdyby niezależne'))!;
      expect(r.text.startsWith(`${want} (`), r.text).toBe(true);
    }
  });

  it('ściąga: dolny koniec szansy „i” to max(0, A + B − 1), z przykładem sumy ponad 1', () => {
    const w = lesson.sheet.words.find((x) => x.name.startsWith('szansa (A i B)'))!;
    expect(w.formula).toContain('0 i (szansa A + szansa B − 1)');
    expect(w.note).toContain('0,70 i 0,60 dają co najmniej 0,30');
    expect(w.note).toContain('tu 0,00…0,08');
  });

  it('predykcja „lub”: trzecia podpowiedź to pełny rachunek', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_UNION)!.predict!;
    expect(p.hints[2]).toContain('600 + 160 − 100 = 660');
  });

  it('każdy odnośnik [[…]] trafia w słownik; hasła lekcji mają 2.3 na liście', () => {
    const { env, states } = runSteps(lesson, 1);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]), ...lesson.traps.flatMap((t) => [t.body, t.claim, t.watch ?? '']), ...allTasks.flatMap((t) => [t.prompt, t.explanation, ...t.hints])];
    const links = texts.join('\n').match(/\[\[[^\]]+\]\]/g) ?? [];
    expect(links.length).toBeGreaterThan(5);
    for (const l of links) expect(findTerm(l.slice(2, -2).split('|')[0]), l).toBeDefined();
    for (const id of ['kwadrat jednostkowy', 'zdarzenie przeciwne', 'część wspólna', 'suma zdarzeń', 'zdarzenia rozłączne', 'reguła dodawania', 'granica sumy']) {
      expect(findTerm(id)?.lessons, id).toContain('2.3');
    }
  });
});
