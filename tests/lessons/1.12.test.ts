/**
 * Lekcja 1.12 „Tabele krzyżowe, odsetki, wskaźniki” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone z surowych tablic stanu (własne pętle, bez model.ts).
 *   3. Wzory: „pokazane składniki dają pokazany wynik” na ziarnach 1–20; działania w tekstach.
 *   4. Klucze zadań, manipulacja na wszystkich ustawieniach, pułapka 2 na 300 ziarnach, przebieg domyślny.
 *   5. Animacja, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, FormulaTerm, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_COL, type State } from '../../src/lessons/1.12/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const plain = (t: string): string => richToPlain(t);
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const shown = (t: string): number => parseNumber(t.replace('%', '').trim()) as number;
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;
type Run = ReturnType<typeof runSteps<State>>;
const formulasAt = (run: Run, id: string): LiveFormula[] => lesson.steps[stepIndex(id) - 1].formulas?.(run.states[stepIndex(id)], run.env) ?? [];
const textAt = (run: Run, id: string): string => {
  const i = stepIndex(id);
  const st = lesson.steps[i - 1];
  return plain(`${resolveText(st.what, run.states[i], run.env)}\n${resolveText(st.why, run.states[i], run.env)}`);
};

/** Tabela policzona pętlą z surowych tablic: [klasa][0 = z przycięciem, 1 = bez]. */
function recount(s: State): { cell: number[][]; n: number[]; clip: number } {
  const cell = [
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  for (let i = 0; i < s.hw.length; i++) cell[s.hw[i]][s.clip[i] ? 0 : 1]++;
  return { cell, n: cell.map((r) => r[0] + r[1]), clip: cell[0][0] + cell[1][0] + cell[2][0] };
}

/** Wartość wzoru z POKAZANYCH liczb (+ − × / i nawiasy); procenty bez znaku %. */
function evalShown(f: LiveFormula): number | null {
  const toks = f.expr;
  if (toks.length === 1) return null;
  let k = 0;
  const factor = (): number => {
    const t = toks[k++];
    if (t === '(') {
      const v = sum();
      k++;
      return v;
    }
    return typeof t === 'string' ? Number(t) : shown((t as FormulaTerm).text);
  };
  const product = (): number => {
    let v = factor();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * factor() : v / factor();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + product() : v - product();
    return v;
  };
  return sum();
}

/** Wynik z pokazanych liczb zgadza się z pokazanym wynikiem (wprost albo razy 100, gdy wynik jest w procentach). */
function expectShownConsistent(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  if (v === null) return;
  const d = decimals(f.result.text);
  const r = (x: number): number => Math.round(x * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;
  const target = shown(f.result.text);
  const ok = Math.abs(r(v) - target) < 1e-9 || (f.result.text.includes('%') && Math.abs(r(v * 100) - target) < 1e-9);
  expect(ok, `${where}: „${f.result.label}” z pokazanych liczb = ${v}, pokazano ${f.result.text}`).toBe(true);
}

const task = <T>(id: string): T => flattenTasks(lesson.tasks).find((t) => t.id === id) as T;

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.12: liczby ze specyfikacji', () => {
  it('tabela z surowych flag: 60/140, 75/425, 15/285 przy każdym ziarnie; inne ziarno — inne sesje', () => {
    const tables = SEEDS.map((seed) => recount(runSteps(lesson, seed).states[0]));
    for (const t of tables) {
      expect(t.cell).toEqual([
        [60, 140],
        [75, 425],
        [15, 285],
      ]);
      expect(t.clip).toBe(150);
    }
    const a = runSteps(lesson, SEEDS[0]).states[0];
    const b = runSteps(lesson, SEEDS[1]).states[0];
    expect(Array.from(a.clip)).not.toEqual(Array.from(b.clip));
  });

  it('wzory kroków: odsetki, pola mozaiki, stosunki, tempo (przeliczone niezależnie na 3 ziarnach)', () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const t = recount(run.states[0]);
      const v = (id: string): number[] => formulasAt(run, id).map((f) => Math.round(f.result.value * 1e6) / 1e6);
      expect(v('tabela')).toEqual([t.n[0], t.clip]);
      expect(v('calosc')).toEqual([t.cell[0][0] / 1000]);
      expect(v('wiersz')).toEqual([0, 1, 2].map((k) => t.cell[k][0] / t.n[k]));
      expect(v('kolumna')).toEqual([t.cell[1][0] / t.clip]);
      expect(v('mozaika')).toEqual([0.06, 0.075, 0.015]);
      expect(v('stosunek')).toEqual([6, 25]);
      const hours = [200 * 0.5, 500 * 0.75, 300 * 1];
      const ev = [0, 1, 2].map((k) => t.cell[k][0] * 2);
      expect(hours).toEqual([100, 375, 300]);
      expect(ev).toEqual([120, 150, 30]);
      expect(v('tempo')).toEqual([1.2, 0.4, 0.1, 12, 6]);
      expect(Math.round((300 / 775) * 100) / 100).toBe(0.39);
      expect(v('odpowiedz')).toEqual([0.5, 0.3]);
    }
    const run = runSteps(lesson, SEEDS[0]);
    expect(lesson.title).toBe('Połowa przycięć to średni sprzęt — więc to jego trzeba naprawiać?');
    expect(textAt(run, 'wiersz')).toContain('75 / 500 = 15%');
    expect(textAt(run, 'wiersz')).toContain('co trzecia sesja');
    expect(textAt(run, 'wiersz')).toContain('co siódma sesja');
    expect(textAt(run, 'calosc')).toContain('75 / 1 000 = 7,5%');
    expect(textAt(run, 'mozaika')).toContain('6,0%, 7,5% i 1,5%');
    expect(textAt(run, 'stosunek')).toContain('6 razy częstsze');
    expect(textAt(run, 'stosunek')).toContain('25 punktów procentowych');
    expect(textAt(run, 'stosunek')).toContain('25 / 5 = 500%');
    expect(textAt(run, 'tempo')).toContain('12 razy więcej');
    expect(textAt(run, 'tempo')).toContain('2 razy krótsze');
    expect(plain(resolveText(lesson.question, run.states[0], run.env))).toContain('50% przycięć');
  });

  it('pokazane składniki dają pokazany wynik i działania w tekstach się zgadzają (ziarna 1–20)', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((st, i) => {
        const s = run.states[i + 1];
        for (const f of st.formulas?.(s, run.env) ?? []) {
          expectShownConsistent(f, `ziarno ${seed}, krok ${st.id}`);
          if (f.note) found += expectArithmetic(plain(f.note), `ziarno ${seed}, krok ${st.id}, uwaga`);
        }
        found += expectArithmetic(plain(`${resolveText(st.what, s, run.env)} ${resolveText(st.why, s, run.env)}`), `ziarno ${seed}, krok ${st.id}`);
      });
    }
    expect(found).toBeGreaterThan(100);
    const texts = [...lesson.traps.flatMap((t) => [t.claim, t.body]), ...flattenTasks(lesson.tasks).flatMap((t) => [t.prompt, t.explanation, ...t.hints])];
    for (const t of lesson.traps) texts.push(t.body);
    texts.forEach((t, i) => expectArithmetic(plain(t), `tekst ${i}`));
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica i pokazy: wzory spójne na siatce ustawień, bez NaN przy pustych klasach', () => {
    const grids: Array<[Demo<unknown>, Params[]]> = [
      [
        lesson.sandbox,
        [{}, { n0: 0 }, { n2: 0, p2: 0 }, { p2: 0 }, { n0: 50, m0: 10 }, { n1: 1000, p1: 0.5, m1: 120 }, { odsetek: 'kolumna', klasa: 'mocny' }, { odsetek: 'calosc', widok: 'mozaika' }, { widok: 'tabela', odsetek: 'kolumna' }, { n0: 0, n1: 0, n2: 0 }, { p0: 0, p1: 0, p2: 0, odsetek: 'kolumna' }],
      ],
      [lesson.traps[0].demo!, [{}, { przed: 0.01, po: 0.005 }, { przed: 0.005, po: 0.3 }, { przed: 0.2, po: 0.2 }, { po: 0 }]],
      [lesson.traps[2].demo!, [1, 2, 3, 4, 5].map((z) => ({ zdarzen: z }))],
    ];
    for (const [demo, list] of grids) {
      for (const over of list) {
        for (const seed of [1, 2]) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), ...over });
          const st = demo.init(env);
          for (const f of demo.formulas?.(st, env) ?? []) expectShownConsistent(f, `${JSON.stringify(over)}`);
          for (const r of demo.readouts?.(st, env) ?? []) expect(r.text, JSON.stringify(over)).not.toMatch(/NaN|Infinity/);
        }
      }
    }
    // pułapka 1: 15% → 12% to 3 punkty i 20% względnie; 1% → 0,5% to pół punktu i 50%
    const d1 = lesson.traps[0].demo!;
    const read = (p: Params): string[] => d1.readouts!(d1.init(makeEnv(1, p)), makeEnv(1, p)).map((r) => r.text);
    expect(read({ przed: 0.15, po: 0.12 })).toEqual(['spadek o 3 punkty procentowe', 'spadek o 20%']);
    expect(read({ przed: 0.01, po: 0.005 })).toEqual(['spadek o 0,5 punktu procentowego', 'spadek o 50%']);
    // pułapka 3: zdarzenia na sesję rosną z suwakiem, odsetek sesji stoi
    const d3 = lesson.traps[2].demo!;
    const r3 = (z: number): number[] => d3.readouts!(d3.init(makeEnv(1, { zdarzen: z })), makeEnv(1, {})).map((r) => r.value!);
    expect(r3(1)).toEqual([0.3, 0.3]);
    expect(r3(2)).toEqual([0.6, 0.3]);
    expect(r3(5)).toEqual([1.5, 0.3]);
  });
});

// ───────────────────────────── predykcja, zadania, pułapka 2 ─────────────────────────────

describe('lekcja 1.12: predykcja, zadania, pułapka 2', () => {
  it('predykcja kroku 4: słaby sprzęt 40% trafione, 30% (wiersz) i 20% (udział w całości) z własnym komentarzem', () => {
    const run = runSteps(lesson, SEEDS[0]);
    const p = lesson.steps[stepIndex('kolumna') - 1].predict!;
    expect(p.id).toBe(PREDICT_COL);
    expect(plain(p.prompt)).toContain('to sesje na słabym sprzęcie?');
    const st = run.states[stepIndex('kolumna')];
    expect(p.reveal(40, st, run.env).verdict).toBe('trafione');
    expect(p.reveal(40, st, run.env).truthText).toBe('40% (60 z 150 sesji z przycięciem)');
    expect(p.reveal(40, st, run.env).comment).toContain('daje 75 / 150 = 50%, czyli liczbę z raportu');
    expect(p.reveal(30, st, run.env).comment).toContain('odsetek z wiersza: przycięcia wśród 200 sesji');
    expect(p.reveal(20, st, run.env).comment.replace(/\s/g, ' ')).toContain('udział słabego sprzętu we wszystkich sesjach (200 z 1 000)');
    expect(p.samples.correct).toBe(40);
    expect(p.samples.wrong).toBe(30);
  });

  it('pułapka 1 mówi o sesjach z przycięciem, a podpowiedź 1 zadania 1 o grupie po odsetku', () => {
    const t1 = lesson.traps.find((t) => t.id === 'procent-czy-punkt')!;
    expect(plain(t1.body)).toContain('ale sesji z przycięciem jest o 50% mniej');
    expect(plain(task<MethodTask>('1.12-z1').hints[0])).toContain('stoją zaraz po liczbie procentów');
  });

  it('klucze zadań: dopasowanie (wiersz, kolumna, całość, wiersz), 2, 20%, 300, błędy s2 i s4', () => {
    const z1 = task<MethodTask>('1.12-z1');
    expect(Object.fromEntries(z1.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'wiersz', b: 'kolumna', c: 'calosc', d: 'wiersz' });
    expect(z1.scenarios.map((s) => plain(s.text))).toEqual(['„30% sesji na słabym sprzęcie miało przycięcie.”', '„40% sesji z przycięciem to słaby sprzęt.”', '„1,5% wszystkich sesji to mocny sprzęt z przycięciem.”', '„95% sesji na mocnym sprzęcie przebiegło gładko.”']);
    const z2 = task<NumericTask>('1.12-z2');
    expect(z2.answer).toBeCloseTo(12 / 15 / (18 / 45), 9);
    expect(z2.answer).toBeCloseTo(2, 9);
    expect(z2.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([0.67, 1.5, 0.5]);
    expect(gradeTask(z2, '2').correct).toBe(true);
    expect(gradeTask(z2, '1,5').correct).toBe(false);
    const z3 = task<NumericTask>('1.12-z3');
    expect(z3.answer).toBeCloseTo(((15 - 12) / 15) * 100, 9);
    expect(z3.mistakes!.map((m) => m.value)).toEqual([3, 25].map((x) => expect.closeTo(x, 9)));
    expect(gradeTask(z3, '20%').correct).toBe(true);
    expect(gradeTask(z3, '3').correct).toBe(false);
    const z5 = task<FindErrorTask>('1.12-z5');
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    for (const t of flattenTasks(lesson.tasks)) {
      expect(t.hints.length, t.id).toBe(3);
      if (t.kind === 'liczbowe') {
        expect(expectArithmetic(plain(t.hints[2]), `${t.id}: podpowiedź 3`)).toBeGreaterThan(0);
        for (const m of t.mistakes ?? []) expect(plain(m.message)).not.toContain(t.answerText);
      }
      expect(plain(t.hints[0]), t.id).not.toMatch(/= \d/);
    }
  });

  it('manipulacja: zaliczona tylko przy 300 sesjach; status prawdziwy przy każdym ustawieniu (2 ziarna)', () => {
    const z4 = task<ManipulationTask>('1.12-z4');
    for (const seed of [1, SEEDS[0]]) {
      for (let n0 = 0; n0 <= 1000; n0 += 50) {
        const env = makeEnv(seed, { n0 });
        const st = z4.demo.init(env);
        const c = z4.check(st, env);
        // niezależnie: przycięcia słabego = 30% sesji, reszta 75 + 15
        const weak = Math.round(n0 * 0.3);
        const half = 2 * weak >= weak + 90;
        expect(c.ok, `n0 = ${n0}`).toBe(n0 === 300);
        expect(half, `n0 = ${n0}`).toBe(n0 >= 300);
        expect(plain(c.status)).toContain(n0 === 0 ? '— (brak sesji)' : '30% (nie zmienia się)');
        if (n0 > 0) expect(plain(c.status)).toContain(`${weak} z ${weak + 90} przycięć`);
        for (const f of z4.demo.formulas!(st, env)) expectShownConsistent(f, `zadanie 4, n0 = ${n0}`);
      }
    }
    const env = makeEnv(1, { n0: 250 });
    expect(plain(z4.check(z4.demo.init(env), env).status)).toContain('45,5%');
  });

  it('pułapka 2 na 300 ziarnach: Taras prawie zawsze na którymś końcu rankingu; na górze Taras albo Tunel w ponad połowie losowań', () => {
    const d2 = lesson.traps[1].demo!;
    let ends = 0;
    let smallTop = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const env = makeEnv(seed, {});
      const { clips } = d2.init(env) as { clips: number[] };
      const n = [400, 250, 150, 150, 46, 4];
      const p = clips.map((c, k) => c / n[k]);
      const max = Math.max(...p);
      const min = Math.min(...p);
      if (p[5] === max || p[5] === min) ends++;
      const tops = p.flatMap((v, k) => (v === max ? [k] : []));
      if (tops.every((k) => k >= 4)) smallTop++;
    }
    expect(ends / 300).toBeGreaterThan(0.95);
    expect(smallTop / 300).toBeGreaterThan(0.5);
    expect(smallTop / 300).toBeLessThan(0.75);
  });

  it('przebieg domyślny: w pułapce 2 na górze Taras z 2 z 4 sesji, drugi Tunel', () => {
    const d2 = lesson.traps[1].demo!;
    const env = makeEnv(lesson.defaultSeed!, {});
    const st = d2.init(env);
    const { clips } = st as { clips: number[] };
    expect(clips[5]).toBe(2);
    const read = d2.readouts!(st, env);
    expect(read[0].text).toBe('Taras (2 z 4): 50%');
    const n = [400, 250, 150, 150, 46, 4];
    const others = clips.slice(0, 5).map((c, k) => c / n[k]);
    expect(others.indexOf(Math.max(...others))).toBe(4);
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('lekcja 1.12: animacje, podpisy, słownik', () => {
  it('animacja mozaiki: t = 0 przed krokiem, t = 1 po kroku, bez skoków aktorów, klatka poniżej 8 ms', () => {
    const { states, env, views } = runSteps(lesson, SEEDS[0]);
    const k = stepIndex('mozaika') - 1;
    const a = lesson.steps[k].animate!;
    expect(a.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(a.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    a.frame(states[k], states[k + 1], 0.5, env);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) a.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
    expect(animationContinuityProblems(lesson, SEEDS[0])).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki, piaskownica, pułapki, zadanie 4', () => {
    const problems: string[] = [];
    const { views, states, env } = runSteps(lesson, SEEDS[0]);
    views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `pozycja ${i}`)));
    const k = stepIndex('mozaika') - 1;
    for (const t of [0.25, 0.5, 0.75]) problems.push(...labelProblems(lesson.steps[k].animate!.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `animacja, t = ${t}`));
    const sb = lesson.sandbox;
    for (const over of [{}, { widok: 'mozaika' }, { odsetek: 'kolumna', klasa: 'sredni' }, { widok: 'mozaika', p0: 0.5 }] as Params[]) {
      const e = makeEnv(1, { ...defaultParams(sb.params), ...over });
      problems.push(...labelProblems(sb.view(sb.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(over)}`));
    }
    lesson.traps.forEach((tr, i) => {
      for (const seed of [1, 2, 20]) {
        const e = makeEnv(seed, defaultParams(tr.demo!.params));
        problems.push(...labelProblems(tr.demo!.view(tr.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${i + 1}, ziarno ${seed}`));
      }
    });
    const z4 = task<ManipulationTask>('1.12-z4');
    for (const n0 of [0, 50, 300, 1000]) {
      const e = makeEnv(1, { n0 });
      problems.push(...labelProblems(z4.demo.view(z4.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `zadanie 4, n0 = ${n0}`));
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.12', () => {
    const { states, env } = runSteps(lesson, SEEDS[0]);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThanOrEqual(9);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['tabela krzyżowa', 'liczby brzegowe', 'odsetek z wiersza', 'odsetek z kolumny', 'mozaika', 'stosunek', 'punkt procentowy', 'tempo', 'czas obserwacji']) {
      expect(findTerm(id)?.lessons, id).toContain('1.12');
    }
  });
});
