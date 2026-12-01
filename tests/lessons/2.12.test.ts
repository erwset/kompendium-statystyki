/**
 * Lekcja 2.12 „Gdzie trafi losowa sonda?” — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Geometria i klucze ze specyfikacji (objętości, szanse, głośniki, liczba punktów) — liczone tu od nowa.
 *   3. Wartości wzorów przeliczone z surowych punktów stanu inną drogą (własne granice Areny, własne losowanie światów).
 *   4. „Pokazane składniki dają pokazany wynik” (wzory i działania w tekstach) na ziarnach 1–20.
 *   5. Predykcje, zadania, manipulacja suwakiem kroku 7, twierdzenia zależne od losowania na wielu ziarnach.
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FormulaTerm, LiveFormula, NumericTask, OrderTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_POINTS, PREDICT_TARAS, type State } from '../../src/lessons/2.12/lesson';
import glossary from '../../src/lessons/2.12/glossary';
// tylko lista miejsc pomiaru (indeksy w tablicy stanu) — liczby przeliczamy sami
import { CHECKS } from '../../src/lessons/2.12/model';
import { Rng } from '../../src/stats/rng';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const SEEDS = [DEFAULT, 2, 12345];
const ids = lesson.steps.map((s) => s.id);
const at = (id: string): number => ids.indexOf(id) + 1;
const plain = (t: string): string => richToPlain(t);

// Granice ze specyfikacji (zapisane wprost, bez model.ts).
const ARENA_B = { x: [-4, 10], y: [0, 6], z: [-10, -4] };
const inArena = (x: number, y: number, z: number): boolean => x >= -4 && x <= 10 && y >= 0 && y <= 6 && z >= -10 && z <= -4;
const SPK = [
  [1, 3, -7],
  [5, 3, -7],
];
const inRangeT = (x: number, y: number, z: number): boolean => SPK.some(([a, b, c]) => (x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 <= 9);

const terms = (f: LiveFormula): FormulaTerm[] => f.expr.filter((t): t is FormulaTerm => typeof t !== 'string');
const decimals = (t: string): number => (/,(\d+)/.exec(t)?.[1] ?? '').length;

/** Wartość wzoru z LICZB NA EKRANIE: składniki z tekstu, działania + − × /, nawiasy, pierwiastek. */
function evalShown(f: LiveFormula): number {
  const js = f.expr
    .map((t) => {
      if (typeof t !== 'string') return `(${parseNumber(t.text)})`;
      return ({ '×': '*', '−': '-', '/': '/', '+': '+', '(': '(', ')': ')', 'pierwiastek z (': 'Math.sqrt(' } as Record<string, string>)[t] ?? t;
    })
    .join(' ');
  return Function(`return ${js};`)() as number;
}

function expectFormulaShown(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  const shown = parseNumber(f.result.text)!;
  const d = decimals(f.result.text);
  expect(Math.abs(v - shown), `${where}: ${f.result.label} = ${f.result.text}, a z pokazanych liczb ${v}`).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
}

/** Stany kroków bez obrazów (szybciej niż runSteps; zamrażanie i obrazy sprawdza describeLesson). */
function lightRun(seed: number, params: Record<string, number> = {}): { states: State[]; env: ReturnType<typeof makeEnv> } {
  const env = makeEnv(seed, { ...defaultParams(lesson.params), ...params });
  const states: State[] = [lesson.setup(env) as State];
  lesson.steps.forEach((s, k) => states.push(s.apply(states[k], env) as State));
  return { states, env };
}

function stepTexts(seed: number): string[] {
  const { states, env } = lightRun(seed);
  const out = [plain(resolveText(lesson.question, states[0], env))];
  lesson.steps.forEach((s, k) => {
    out.push(plain(resolveText(s.what, states[k + 1], env)), plain(resolveText(s.why, states[k + 1], env)));
    for (const f of s.formulas?.(states[k + 1], env) ?? []) if (f.note) out.push(plain(f.note));
  });
  return out;
}

function staticTexts(): string[] {
  const out: string[] = [];
  for (const s of lesson.steps) if (s.predict) out.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  for (const t of lesson.traps) out.push(t.claim, t.body, t.watch ?? '', t.demo?.intro ?? '');
  for (const t of lesson.tasks) {
    out.push(t.prompt, ...t.hints, t.explanation);
    if (t.kind === 'liczbowe') out.push(...t.solution, t.answerText, ...(t.mistakes ?? []).map((m) => m.message));
    if (t.kind === 'wybor') out.push(...t.options.flatMap((o) => [o.text, o.why]));
    if (t.kind === 'kolejnosc') out.push(...t.items.flatMap((o) => [o.text, o.why]));
  }
  out.push(lesson.sandbox.intro ?? '', ...lesson.sheet.words.flatMap((w) => [w.formula, w.note ?? '']), ...lesson.sheet.python.map((p) => p.note ?? ''), ...lesson.sheet.sql.map((p) => p.note ?? ''));
  return out.filter((t) => t !== '').map(plain);
}

// ───────────────────────────── geometria i klucze ─────────────────────────────

describe('2.12: geometria i klucze ze specyfikacji', () => {
  it('szansa w Arenie, poza strefami i na Tarasie (tabela kroku 2, kroki 3)', () => {
    const { states, env } = lightRun(DEFAULT);
    const f2 = lesson.steps[at('szansa') - 1].formulas!(states[at('szansa')], env);
    expect(f2[0].result.value).toBe(14 * 6 * 6);
    expect(f2[1].result.value).toBeCloseTo(504 / 2400, 12);
    expect(f2[2].result.value).toBeCloseTo(1 - 1228 / 2400, 12);
    expect(f2[2].result.text).toBe('0,488');
    const f3 = lesson.steps[at('mapa') - 1].formulas!(states[at('mapa')], env);
    expect(f3[0].result.value).toBeCloseTo(120 / 2400, 12);
    expect(f3[1].result.value).toBeCloseTo(60 / 400, 12);
    const f1 = lesson.steps[0].formulas!(states[1], env);
    expect(f1[0].result.value).toBe(2400);
  });

  it('głośniki: prawda z geometrii 209,44 m³ = 0,4156 Areny', () => {
    const ball = (4 / 3) * Math.PI * 27;
    const lens = (Math.PI * (4 * 3 + 4) * (6 - 4) ** 2) / 12;
    const { states, env } = lightRun(DEFAULT);
    const f = lesson.steps[at('glosniki') - 1].formulas!(states[at('glosniki')], env)[1];
    expect(f.result.value).toBeCloseTo(2 * ball - lens, 9);
    expect(f.result.text).toBe('209,44');
    expect((2 * ball - lens) / 504).toBeCloseTo(0.4156, 4);
  });

  it('liczba punktów: 2,6 punktu przy 1 000, reguła 6 760, dokładnie 6 636, Tunel 39 600', () => {
    const { states, env } = lightRun(DEFAULT);
    const f = lesson.steps[at('ile') - 1].formulas!(states[at('ile')], env);
    expect(2 * Math.sqrt((0.21 * 0.79) / 1000)).toBeCloseTo(0.0258, 4);
    expect(f[0].result.value).toBeCloseTo(6760, 6);
    expect(f[1].result.value).toBeCloseTo(6636, 6);
    expect(f[3].result.value).toBeCloseTo(39600, 6);
    const f6 = lesson.steps[at('dokladnosc') - 1].formulas!(states[at('dokladnosc')], env);
    expect(f6.map((x) => x.result.text)).toEqual(['0,026', '0,013', '2']);
  });

  it('zadania: klucze i pomyłki', () => {
    const z1 = lesson.tasks.find((t) => t.id === '2.12-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(0.075, 12);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([expect.closeTo(0.15, 9), expect.closeTo(180 / 1228, 9)]);
    expect(gradeTask(z1, '0,15').correct).toBe(false);
    expect(gradeTask(z1, '180/2400').correct).toBe(true);
    const z2 = lesson.tasks.find((t) => t.id === '2.12-z2') as NumericTask;
    expect([z2.answer - z2.tolerance, z2.answer + z2.tolerance]).toEqual([6300, 7100]);
    for (const [a, ok] of [['6636', true], ['6800', true], ['2600', false], ['1612', false], ['6760', true]] as const) expect(gradeTask(z2, a).correct, a).toBe(ok);
    expect(z2.mistakes!.map((m) => Math.round(m.value))).toEqual([2600, 1612]);
    const z4 = lesson.tasks.find((t) => t.id === '2.12-z4') as ChoiceTask;
    expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['tunel']);
    expect((1 / 6) / (24 / 1228)).toBeGreaterThan(8);
    expect((1 / 6) / (120 / 1228)).toBeCloseTo(1.71, 2);
    const z5 = lesson.tasks.find((t) => t.id === '2.12-z5') as OrderTask;
    expect(z5.items).toHaveLength(6);
  });
});

// ───────────────────────────── niezależne przeliczenie ─────────────────────────────

describe('2.12: wartości z surowych danych stanu (inną drogą)', () => {
  it('kroki 4 i 5: trafienia w Arenę i w zasięg głośników', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const { states, env } = lightRun(seed);
      const s = states[at('rzut')];
      let arena = 0;
      let out = 0;
      for (let i = 0; i < s.pts.length / 3; i++) {
        const [x, y, z] = [s.pts[3 * i], s.pts[3 * i + 1], s.pts[3 * i + 2]];
        expect(x >= -10 && x <= 10 && y >= 0 && y <= 6 && z >= -10 && z <= 10).toBe(true);
        if (inArena(x, y, z)) arena++;
        const inside = [
          [-4, 4, 0, 4, 2, 10],
          [-10, -4, 0, 3, 0, 10],
          [-10, -4, 0, 3, -8, 0],
          [4, 10, 0, 2, 0, 10],
          [-1, 1, 0, 2, -4, 2],
          [ARENA_B.x[0], ARENA_B.x[1], 0, 6, -10, -4],
        ].some(([a, b, c, d, e, g]) => x >= a && x <= b && y >= c && y <= d && z >= e && z <= g);
        if (!inside) out++;
      }
      const f4 = lesson.steps[at('rzut') - 1].formulas!(s, env);
      expect(terms(f4[0])[0].value, `ziarno ${seed}`).toBe(arena);
      expect(f4[1].result.value).toBeCloseTo((arena / 1000) * 2400, 9);
      expect(plain(resolveText(lesson.steps[at('rzut') - 1].what, s, env))).toContain(`(${String(out).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')})`);
      let hits = 0;
      for (let i = 0; i < s.spk.length / 3; i++) {
        const [x, y, z] = [s.spk[3 * i], s.spk[3 * i + 1], s.spk[3 * i + 2]];
        expect(inArena(x, y, z)).toBe(true);
        if (inRangeT(x, y, z)) hits++;
      }
      const f5 = lesson.steps[at('glosniki') - 1].formulas!(s, env);
      expect(terms(f5[0])[0].value).toBe(hits);
      expect(f5[0].result.value).toBeCloseTo((hits / 10000) * 504, 9);
    }
  });

  it('światy kroków 6–7: własne losowanie (potomkowie strumienia 4) daje te same trafienia', () => {
    const s = lightRun(2).states[0];
    const root = new Rng(2, 4);
    const per = CHECKS.length;
    for (let w = 0; w < 3; w++) {
      const r = root.fork();
      let hits = 0;
      for (let i = 1; i <= 10000; i++) {
        const x = -10 + 20 * r.float();
        const y = 6 * r.float();
        const z = -10 + 20 * r.float();
        if (inArena(x, y, z)) hits++;
        const c = CHECKS.indexOf(i);
        if (c >= 0) expect(s.worlds[w * per + c], `świat ${w + 1}, ${i} punktów`).toBe(hits);
      }
    }
  });
});

// ───────────────────────────── pokazane liczby ─────────────────────────────

describe('2.12: pokazane składniki dają pokazany wynik', () => {
  it('wzory kroków i działania w tekstach, ziarna 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = lightRun(seed);
      lesson.steps.forEach((s, k) => (s.formulas?.(states[k + 1], env) ?? []).forEach((f, j) => expectFormulaShown(f, `ziarno ${seed}, krok ${s.id}, wzór ${j + 1}`)));
      for (const t of stepTexts(seed)) found += expectArithmetic(t, `ziarno ${seed}`);
    }
    for (const t of staticTexts()) found += expectArithmetic(t, 'teksty stałe');
    expect(found).toBeGreaterThan(20);
  });

  it('wzory piaskownicy, pułapek i scen zadań przy wszystkich wariantach suwaków', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demos: Array<[string, Demo<unknown>]> = [['piaskownica', lesson.sandbox], ...lesson.traps.map((t) => [t.id, t.demo!] as [string, Demo<unknown>])];
    const z3 = lesson.tasks.find((t) => t.id === '2.12-z3') as PredictTask;
    demos.push(['z3', z3.demo!]);
    for (const [name, demo] of demos) {
      for (const v of demoVariants(demo)) {
        const env = makeEnv(DEFAULT, v.params);
        const st = demo.init(env);
        (demo.formulas?.(st, env) ?? []).forEach((f) => expectFormulaShown(f, `${name}, ${v.label}`));
      }
    }
  });
});

// ───────────────────────────── predykcje i suwak kroku 7 ─────────────────────────────

describe('2.12: predykcje i suwak liczby punktów', () => {
  it('Taras: 5% trafione, 15% (mapa) nie; liczba punktów: 6 800 trafione, 2 600 nie', () => {
    const { states, env } = lightRun(DEFAULT);
    const pt = lesson.steps[at('mapa') - 1].predict!;
    expect(pt.id).toBe(PREDICT_TARAS);
    expect(gradePredict(pt, 5, states[at('mapa')], env).verdictKind).toBe('trafione');
    expect(gradePredict(pt, 15, states[at('mapa')], env).verdictKind).toBe('daleko');
    const pp = lesson.steps[at('ile') - 1].predict!;
    expect(pp.id).toBe(PREDICT_POINTS);
    expect(gradePredict(pp, 6800, states[at('ile')], env).verdictKind).toBe('trafione');
    expect(gradePredict(pp, 2600, states[at('ile')], env).verdictKind).toBe('daleko');
    expect(pp.prompt).not.toMatch(/6\s?636|6\s?800/);
  });

  it('każde ustawienie suwaka: podpis i tekst zgodne z liczbą światów w pasie ±0,01', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const def = lesson.params.find((p) => p.id === 'n')!;
    for (const seed of [DEFAULT, 2]) {
      for (const n of seed === DEFAULT ? def.values! : [def.values![0], def.default as number]) {
        const { states, env } = lightRun(seed, { n });
        const s = states[at('ile')];
        const views: SceneSpec[] = [];
        views[at('ile')] = lesson.view(s, env);
        const c = CHECKS.indexOf(n);
        let mine = 0;
        for (let w = 0; w < 20; w++) if (Math.abs(s.worlds[w * CHECKS.length + c] - 0.21 * n) <= 0.01 * n + 1e-9) mine++;
        const label = views[at('ile')].actors.flatMap((a) => (a.kind === 'labels' ? a.items : [])).find((l) => l.key === 'kreska-0')!;
        const k = Number(/: (\d+) z 20 w pasie/.exec(label.text)![1]);
        expect(k, `n = ${n}`).toBe(mine);
        const what = plain(resolveText(lesson.steps[at('ile') - 1].what, s, env));
        expect(what).toContain(`mieści się ${k} z 20 światów`);
        expect(labelProblems(views[at('ile')], AREA.kroki.W, AREA.kroki.H, `n = ${n}`)).toEqual([]);
      }
    }
  });
});

// ───────────────────────────── losowanie na wielu ziarnach ─────────────────────────────

describe('2.12: twierdzenia zależne od losowania', () => {
  it('w zasięgu błędu mieści się zwykle 17–20 z 20 światów (krok 6), przy 6 636 punktach w pasie ±0,01 też', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const counts: number[] = [];
    const inside = (s: State, n: number, reach: number): number => {
      const c = CHECKS.indexOf(n);
      let k = 0;
      for (let w = 0; w < 20; w++) if (Math.abs(s.worlds[w * CHECKS.length + c] - 0.21 * n) <= reach * n + 1e-9) k++;
      return k;
    };
    for (let seed = 1; seed <= 15; seed++) {
      const s = lightRun(seed).states[0];
      for (const n of [1000, 4000]) counts.push(inside(s, n, 2 * Math.sqrt((0.21 * 0.79) / n)));
      counts.push(inside(s, 6636, 0.01));
    }
    expect(counts.reduce((a, b) => a + b, 0) / counts.length).toBeGreaterThan(17.5);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(15);
    // zgodność z kropkami na scenie kroku 6 (ziarno domyślne)
    const { views, states } = runSteps(lesson, DEFAULT);
    const dots = views[at('dokladnosc')].actors.flatMap((a) => (a.kind === 'blocks' && a.id === 'kropki' ? a.items : []));
    expect(dots.filter((d) => d.tags!.includes('w-pasie')).length).toBe(inside(states[0] as State, 1000, 2 * Math.sqrt((0.21 * 0.79) / 1000)) + inside(states[0] as State, 4000, 2 * Math.sqrt((0.21 * 0.79) / 4000)));
  });

  it('pułapki: awatary dają udział Areny wyraźnie inny niż 0,21; „najpierw strefa” zasypuje Tunel', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const [, avatars, zoneFirst] = lesson.traps;
    for (let seed = 1; seed <= 6; seed++) {
      const env = makeEnv(seed, defaultParams(avatars.demo!.params));
      const r = avatars.demo!.readouts!(avatars.demo!.init(env), env)[0];
      expect(Math.abs(r.value! - 0.21), `ziarno ${seed}`).toBeGreaterThan(0.08);
      const env3 = makeEnv(seed, defaultParams(zoneFirst.demo!.params));
      const r3 = zoneFirst.demo!.readouts!(zoneFirst.demo!.init(env3), env3)[0];
      expect(r3.value!).toBeGreaterThan(0.13);
    }
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('2.12: obraz', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków; klatka szybka', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2]) {
      const { states, env, views } = runSteps(lesson, seed);
      lesson.steps.forEach((s, k) => {
        if (!s.animate) return;
        expect(s.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
        expect(s.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
        const t0 = performance.now();
        for (const t of [0.3, 0.5, 0.7]) s.animate.frame(states[k], states[k + 1], t, env);
        expect((performance.now() - t0) / 3, `krok ${s.id}: czas klatki`).toBeLessThan(30);
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki animacji, piaskownica, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((s, k) => {
        for (const t of [0.4, 0.8]) if (s.animate) problems.push(...labelProblems(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${s.id}, t = ${t}`));
      });
    }
    const check = (demo: Demo<unknown>, area: { W: number; H: number }, where: string): void => {
      for (const v of demoVariants(demo)) {
        const env = makeEnv(DEFAULT, v.params);
        problems.push(...labelProblems(demo.view(demo.init(env), env) as SceneSpec, area.W, area.H, `${where}, ${v.label}`));
      }
    };
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica');
    for (const v of ['3d', 'top', 'side']) for (const cel of ['tunel', 'glosniki']) {
      const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), widok: v, cel });
      problems.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${v} ${cel}`));
    }
    for (const t of lesson.traps) {
      check(t.demo!, AREA.pulapki, t.id);
      const env = makeEnv(DEFAULT, { ...defaultParams(t.demo!.params), widok: 'side' });
      problems.push(...labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}, z boku`));
    }
    check((lesson.tasks.find((t) => t.id === '2.12-z3') as PredictTask).demo!, AREA.zadania, 'zadanie 3');
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku', () => {
    const texts = [...stepTexts(DEFAULT), ...staticTexts()];
    const { states, env } = lightRun(DEFAULT);
    const raw = [...lesson.steps.flatMap((s, k) => [resolveText(s.why, states[k + 1], env), resolveText(s.what, states[k + 1], env)]), ...lesson.traps.map((t) => t.body)];
    const links = raw.join(' ').match(/\[\[[^\]]+\]\]/g) ?? [];
    expect(links.length).toBeGreaterThanOrEqual(5);
    for (const l of links) expect(findTerm(l.slice(2, -2).split('|')[0]), l).toBeDefined();
    for (const g of glossary) expect(findTerm(g.id)?.lessons).toContain('2.12');
    expect(texts.join(' ')).not.toMatch(/\bNaN\b|undefined/);
  });

  it('teksty: odmiana przy liczbach i brak „1 razy”', () => {
    const all = [...SEEDS.flatMap((s) => stepTexts(s)), ...staticTexts()].join('\n');
    expect(all).not.toMatch(/\b1 razy\b|\b[5-9] punkty\b|\b1 punktów\b/);
  });
});

describe('2.12: przebieg domyślny', () => {
  it('ziarno domyślne: typowe trafienia i 19 z 20 światów w zasięgu', () => {
    const { states, env } = lightRun(DEFAULT);
    const s = states[at('rzut')] as State;
    const arena = terms(lesson.steps[at('rzut') - 1].formulas!(s, env)[0])[0].value;
    expect(Math.abs(arena - 210)).toBeLessThanOrEqual(12);
    expect(arena).not.toBe(210);
    const hits = terms(lesson.steps[at('glosniki') - 1].formulas!(s, env)[0])[0].value;
    expect(Math.abs(hits - 4156)).toBeLessThanOrEqual(49);
    const what6 = plain(resolveText(lesson.steps[at('dokladnosc') - 1].what, states[at('dokladnosc')], env));
    expect(what6.match(/mieści się 19 z 20 światów/)).not.toBeNull();
    expect(what6).toMatch(/— 19 z 20\./);
  });
});

// ───────────────────────────── poprawki po recenzji ─────────────────────────────

describe('2.12 — poprawki po recenzji', () => {
  const lastWithPredict = lesson.steps.find((s) => s.predict?.id === PREDICT_POINTS)!;

  it('krok 7: tytuł i predykcja mówią „punktu procentowego”', () => {
    expect(lastWithPredict.title).toBe('Ile punktów na błąd 1 punktu procentowego?');
    expect(lastWithPredict.predict!.title).toBe('ile punktów na błąd 1 punktu procentowego');
  });

  it('krok 7: przestroga porównuje Tunel i Arenę przy tej samej względnej dokładności', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = lesson.steps.indexOf(lastWithPredict);
    const why = richToPlain(resolveText(lastWithPredict.why, states[k + 1], env)).replace(/\s/g, ' ');
    expect(why).toContain('39 600 punktów');
    expect(why).toContain('Arenie na taką samą dokładność (±10% jej objętości, ± 0,021) wystarcza ok. 1 500 punktów — 26 razy mniej.');
  });

  it('wzory: składnik 2 nazwany słowami, nie „mnożnik”', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const labels: string[] = [];
    lesson.steps.forEach((st, k) => {
      for (const f of st.formulas?.(states[k + 1], env) ?? []) for (const e of f.expr) if (typeof e !== 'string') labels.push(e.label);
    });
    expect(labels.some((l) => l.includes('mnożnik'))).toBe(false);
    expect(labels).toContain('2 typowe rozrzuty (19 z 20 światów)');
    expect(labels).toContain('2 × 2 (kwadrat liczby typowych rozrzutów)');
  });

  it('ściąga: etykiety odnośników bez numeru lekcji', () => {
    expect(lesson.sheet.links.every((l) => !l.label.startsWith('Lekcja'))).toBe(true);
  });
});
