import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, PredictTask, Task, Vec3 } from '../../src/engine/types';
import lesson, { PREDICT_HOLE, PREDICT_POINTS, pointGains, type State } from '../../src/lessons/4.18/lesson';
import { ARENA, CONV_N, DEFAULT_OPTIONS, FORK, TYPICAL, ballTruth, coverage, layout, layoutData, world } from '../../src/lessons/4.18/model';
import { sandbox } from '../../src/lessons/4.18/sandbox';
import { hallCamera } from '../../src/lessons/4.18/scene';
import { LAMP_BINS, lampState, repeatState, spreadOf, TRAP_N } from '../../src/lessons/4.18/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems, projector } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, deepFreeze, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_HOLE]: 3, [PREDICT_POINTS]: 4096 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const [W, H, D] = ARENA;

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

/** Odwrotność rodnikowa pętlą po cyfrach (bez funkcji z lekcji). */
function vdc(i: number, b: number): number {
  let r = 0, w = 1 / b;
  for (let n = i; n > 0; n = Math.floor(n / b)) { r += (n % b) * w; w /= b; }
  return r;
}
/** Najmniejszy odstęp i największa dziura na siatce 40 × 40 × 40 z punktami na ścianach — liczone od zera. */
function coverageBrute(pts: readonly number[][]): { gap: number; hole: number } {
  let gap = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) gap = Math.min(gap, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]));
  let hole = 0;
  for (let a = 0; a < 40; a++) for (let b = 0; b < 40; b++) for (let c = 0; c < 40; c++) {
    const g = [(a / 39) * W, (b / 39) * H, (c / 39) * D];
    let m = Infinity;
    for (const p of pts) m = Math.min(m, Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]));
    hole = Math.max(hole, m);
  }
  return { gap, hole };
}
const holes = (seed: number): Record<string, number> => {
  const env = makeEnv(seed, {});
  const get = (m: 'losowe' | 'drganie' | 'poisson', k: number) => coverage(layout(m, world(env, k), DEFAULT_OPTIONS), ARENA);
  return { losowe: get('losowe', FORK.losowe).hole, drganie: get('drganie', FORK.drganie).hole, poisson: get('poisson', FORK.poisson).hole };
};

describe('liczby przeliczone inną drogą', () => {
  it('odwrotność rodnikowa: numery z kroku 3, pierwsze punkty Haltona i wzory na ekranie', () => {
    expect(vdc(6, 2)).toBe(0.375);
    expect(vdc(5, 3)).toBeCloseTo(0.7778, 4);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('halton');
    const f = formulasAt(k, states, env);
    expect(f.map(formulaText)).toEqual(['0 / 2 + 1 / 4 + 1 / 8 = 0,375', '2 / 3 + 1 / 9 = 0,778']);
    const first = states[k + 1].halton!.pts.slice(0, 5).map((p) => [p[0] / W, p[1] / H, p[2] / D]);
    const expected = [[0.5, 1 / 3, 0.2], [0.25, 2 / 3, 0.4], [0.75, 1 / 9, 0.6], [0.125, 4 / 9, 0.8], [0.625, 7 / 9, 0.04]];
    first.forEach((p, i) => p.forEach((v, d) => expect(v).toBeCloseTo(expected[i][d], 12)));
    for (let i = 0; i < 64; i++) [2, 3, 5].forEach((b, d) => expect(states[k + 1].halton!.pts[i][d] / [W, H, D][d]).toBeCloseTo(vdc(i + 1, b), 12));
  });
  it('pokrycie ze stanu zgadza się z liczeniem od zera (ziarno domyślne, 5 układów)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[6];
      for (const d of [s.losowe!, s.drganie!, s.halton!, s.sobol!, s.poisson!]) {
        const b = coverageBrute(d.pts);
        expect(d.cov.minGap!).toBeCloseTo(b.gap, 9);
        expect(d.cov.hole).toBeCloseTo(b.hole, 9);
      }
    }
  });
  it('układy: kratki z drganiem po jednej sondzie, Sobol stratyfikowany, dysk Poissona z odstępem', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[6];
      const cell = new Map<string, number>();
      for (const p of s.drganie!.pts) { const key = [p[0] / W, p[1] / H, p[2] / D].map((u) => Math.floor(u * 4)).join(','); cell.set(key, (cell.get(key) ?? 0) + 1); }
      expect(cell.size).toBe(64);
      expect([...cell.values()].every((c) => c === 1)).toBe(true);
      [0, 1, 2].forEach((d) => expect(s.sobol!.pts.map((p) => Math.round((p[d] / [W, H, D][d]) * 64)).sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i)));
      expect(s.poisson!.pts.length).toBe(64);
      expect(s.poisson!.cov.minGap!).toBeGreaterThanOrEqual(1.9 - 1e-9);
      expect(s.poisson!.pts.every((p) => p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H && p[2] >= 0 && p[2] <= D)).toBe(true);
    }
  });
  it('Halton: każdy następny punkt wpada w jedną z największych luk (bazy 2, 3, 5)', () => {
    for (const b of [2, 3, 5]) {
      const xs: number[] = [];
      for (let i = 1; i <= 400; i++) {
        const s = [0, ...[...xs].sort((p, q) => p - q), 1];
        let width = 0; for (let j = 0; j + 1 < s.length; j++) width = Math.max(width, s[j + 1] - s[j]);
        const x = vdc(i, b);
        const hi = s.find((v) => v > x)!, lo = [...s].reverse().find((v) => v < x)!;
        expect(hi - lo, `baza ${b}, numer ${i}`).toBeGreaterThan(width - 1e-12);
        xs.push(x);
      }
    }
  });
  it('prawda: odsetek kuli i wzór dla losowych', () => {
    expect(ballTruth(ARENA)).toBeCloseTo(((4 / 3) * Math.PI * 27) / 504, 12);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = formulasAt(idx('zbieganie'), states, env);
    expect(f[0].result.value).toBeCloseTo(Math.sqrt((0.2244 * 0.7756) / 256), 3);
    expect(f[1].result.value).toBeCloseTo(f[0].result.value / 4, 9);
    expect(f[3].result.value).toBeGreaterThan(30000);
    expect(f[0].result.label).toBe('typowy rozrzut częstości przy 256 punktach');
    expect(f[3].result.text).toMatch(/^ok\. \d+ 000$/);
    const words = `${f[3].result.label} = ${f[3].expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')}`;
    expect(words).toBe('ile losowych punktów daje błąd Sobola = prawdziwy odsetek × (1 − prawdziwy odsetek) / ( błąd Sobola przy 4 096 punktach × błąd Sobola przy 4 096 punktach )'.replace(/4 096/g, '4 096'));
  });
  it('krok 6 odpowiada na drugą część pytania: ile losowych sond dorównuje 64 punktom Sobola (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('odpowiedz') + 1], f = formulasAt(idx('odpowiedz'), states, env);
      const o = Number(st.conv!.rows[0].sobol.toFixed(4)), need = (0.2244 * 0.7756) / (o * o);
      const last = f[f.length - 1];
      expect(last.result.label).toBe('ile losowych sond daje błąd Sobola z 64 punktów');
      expect(last.result.value).toBeCloseTo(need, 6);
      const shown = Number(last.result.text.replace('ok. ', '').replace(/ /g, ''));
      expect(Math.abs(shown - need) / need, `ziarno ${seed}`).toBeLessThan(0.01);
      const what = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, st, env));
      expect(what).toContain(`żeby dorównać 64 punktom Sobola, trzeba ok. ${last.result.text.replace('ok. ', '')} losowych sond`);
    }
  });
});

describe('twierdzenia losowe lekcji', () => {
  it('pokrycie 64 sond (ziarna 1–20): kierunki i stałe typowe', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const all = SEEDS.map((s) => { const e = makeEnv(s, {}); return { h: holes(s), g: coverage(layout('losowe', world(e, FORK.losowe), DEFAULT_OPTIONS), ARENA).minGap!, gj: coverage(layout('drganie', world(e, FORK.drganie), DEFAULT_OPTIONS), ARENA).minGap! }; });
    const avg = (f: (x: (typeof all)[number]) => number): number => all.reduce((a, x) => a + f(x), 0) / all.length;
    all.forEach((x, i) => expect(x.h.poisson, `ziarno ${i + 1}`).toBeLessThan(x.h.losowe));
    expect(avg((x) => x.h.losowe)).toBeGreaterThan(avg((x) => x.h.drganie));
    expect(avg((x) => x.h.drganie)).toBeGreaterThan(avg((x) => x.h.poisson));
    const sobolHole = coverage(layout('sobol', world(makeEnv(1, {}), 0), DEFAULT_OPTIONS), ARENA).hole;
    const haltonHole = coverage(layout('halton', world(makeEnv(1, {}), 0), DEFAULT_OPTIONS), ARENA).hole;
    expect(avg((x) => x.h.poisson)).toBeLessThan(sobolHole);
    expect(sobolHole).toBeLessThan(haltonHole);
    expect(avg((x) => x.g)).toBeLessThan(avg((x) => x.gj));
    expect(Math.abs(avg((x) => x.h.losowe) - TYPICAL.losoweHole)).toBeLessThan(0.25);
    expect(Math.abs(avg((x) => x.g) - TYPICAL.losoweGap)).toBeLessThan(0.12);
    expect(Math.abs(avg((x) => x.h.poisson) - TYPICAL.poissonHole)).toBeLessThan(0.15);
  });
  it('przebieg domyślny: ziarno pokazuje typowe losowanie i pełny dysk Poissona', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[6];
    expect(s.losowe!.cov.hole).toBeGreaterThan(3.2);
    expect(s.losowe!.cov.hole).toBeLessThan(4);
    expect(s.losowe!.cov.minGap!).toBeGreaterThan(0.25);
    expect(s.losowe!.cov.minGap!).toBeLessThan(0.45);
    expect(s.poisson!.cov.hole).toBeLessThan(Math.min(s.losowe!.cov.hole, s.drganie!.cov.hole, s.halton!.cov.hole, s.sobol!.cov.hole));
    expect(s.drganie!.cov.hole).toBeLessThan(s.losowe!.cov.hole);
    expect(s.poisson!.pts.length).toBe(64);
  });
  it('dysk Poissona o promieniu 1,9 m mieści 64 sondy na każdym ziarnie 1–20, a promień 2,2 m — czasem mniej', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) expect(layout('poisson', world(makeEnv(seed, {}), FORK.poisson), DEFAULT_OPTIONS).length, `ziarno ${seed}`).toBe(64);
    const wide = runSteps(lesson, DEFAULT, { promien: 2.2 }, ANSWERS);
    const k = wide.states[idx('poisson') + 1].poisson!.pts.length;
    const what = richToPlain(resolveText(lesson.steps[idx('poisson')].what, wide.states[idx('poisson') + 1], wide.env));
    expect(k).toBeGreaterThanOrEqual(2);
    expect(what.includes('pomieściła tylko')).toBe(k < 64);
    expect(what.includes('aż stoją 64 sondy')).toBe(k === 64);
    const narrow = runSteps(lesson, DEFAULT, { promien: 1 }, ANSWERS);
    expect(narrow.states[idx('poisson') + 1].poisson!.pts.length).toBe(64);
    expect(narrow.states[idx('poisson') + 1].poisson!.cov.minGap!).toBeGreaterThanOrEqual(1 - 1e-9);
  });
  it('zbieganie (ziarna 1–10): każda metoda lepsza od losowych, Sobol stromiej, losowe zgodne ze wzorem', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const vsJitter = [0, 0, 0, 0];
    for (const seed of SEEDS.slice(0, 10)) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const c = states[idx('zbieganie') + 1].conv!;
      c.rows.forEach((r, j) => {
        vsJitter[j] += (r.halton + r.sobol) / (2 * r.drganie);
        expect(r.drganie, `ziarno ${seed}, n=${r.n}`).toBeLessThan(r.losowe);
        expect(r.halton).toBeLessThan(r.losowe * 0.8);
        expect(r.sobol).toBeLessThan(r.losowe * 0.8);
        const theory = Math.sqrt((c.truth * (1 - c.truth)) / r.n);
        expect(Math.abs(r.losowe / theory - 1), `ziarno ${seed}, n=${r.n}`).toBeLessThan(0.3);
        if (j > 0) expect(r.losowe).toBeLessThan(c.rows[j - 1].losowe);
      });
      const last = c.rows[3], mid = c.rows[2];
      expect(last.losowe / last.sobol).toBeGreaterThan(2.5);
      expect(mid.sobol / last.sobol).toBeGreaterThan(1.5);
      expect(mid.sobol / last.sobol).toBeLessThan(4);
      const need = (c.truth * (1 - c.truth)) / last.sobol ** 2;
      expect(need / CONV_N[3]).toBeGreaterThan(5);
      expect(need / CONV_N[3]).toBeLessThan(40);
      // „Po co”: zysk w punktach rośnie z liczbą punktów, ale nie sięga rzędów wielkości (< 100), i nie spada do „1 raz”
      const [g0, g3] = pointGains(states[idx('zbieganie') + 1]);
      expect(Math.round(g0), `ziarno ${seed}`).toBeGreaterThanOrEqual(2);
      expect(g3, `ziarno ${seed}`).toBeGreaterThan(g0);
      expect(g3, `ziarno ${seed}`).toBeLessThan(100);
      const r = c.rows[0], gFirst = (c.truth * (1 - c.truth)) / r.sobol ** 2 / CONV_N[0];
      expect(Math.abs(g0 / gFirst - 1)).toBeLessThan(0.05);
      const why = richToPlain(resolveText(lesson.steps[idx('zbieganie')].why, states[idx('zbieganie') + 1], makeEnv(seed, {})));
      expect(why).not.toContain('oszczędzają rzędy wielkości');
      expect(why).toContain('nie sięga rzędów wielkości');
    }
    vsJitter.forEach((sum, j) => expect(sum / 10, `n=${CONV_N[j]}`).toBeLessThan(1));   // ciągi średnio lepsze niż siatka z drganiem
  });
  it('pułapka 1: siatka — wszystkie sondy w jednej odległości od opraw, drganie — średnia bliska średniej hali', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const g = lampState('siatka', makeEnv(seed, {})), j = lampState('drganie', makeEnv(seed, {}));
      expect(g.distances.every((d) => Math.abs(d - 1.75) < 1e-9)).toBe(true);
      expect(g.counts[LAMP_BINS - 1]).toBe(64);
      expect(Math.abs(j.meanDistance - 0.875)).toBeLessThan(0.2);
      expect(j.counts.filter((c) => c === 0).length).toBe(0);
    }
  });
  it('pułapka 2: Sobol bez przemieszania — zerowy rozrzut, przemieszany — kilka razy mniejszy niż wzór dla losowych', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const s = repeatState(makeEnv(seed, {}), 20);
      const formula = Math.sqrt((s.truth * (1 - s.truth)) / TRAP_N);
      expect(spreadOf(s.staly)).toBe(0);
      expect(formula / spreadOf(s.przemieszany), `ziarno ${seed}`).toBeGreaterThan(1.5);
      expect(formula / spreadOf(s.przemieszany), `ziarno ${seed}`).toBeLessThan(6);
      expect(spreadOf(s.losowe)).toBeGreaterThan(spreadOf(s.przemieszany));
    }
  });
});

describe('zadania i predykcje', () => {
  it('klucze: odwrotność rodnikowa numeru 11, pomyłki i zaokrąglony wpis', () => {
    const z2 = task('4.18-z2') as NumericTask;
    expect(z2.answer).toBe(0.8125);
    expect(vdc(11, 2)).toBe(0.8125);
    expect(gradeTask(z2, '0,8125').correct).toBe(true);
    expect(gradeTask(z2, '0,81').correct).toBe(false);
    for (const [wrong, fragment] of [['0,6875', 'bez odwrócenia'], ['11', 'sam numer'], ['0,7037', 'złej bazie']] as const) {
      const g = gradeTask(z2, wrong);
      expect(g.correct).toBe(false);
      expect(richToPlain(g.details.join(' '))).toContain(fragment);
    }
    expect(vdc(11, 3)).toBeCloseTo(0.7037, 4);
  });
  it('predykcja dziury: typowa pomyłka (ok. 1 m i ok. 2 m) nigdy nie jest „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[idx('losowo')].predict as PredictTask;
    for (const seed of SEEDS) {
      const env = makeEnv(seed, {});
      const st = { losowe: layoutData(layout('losowe', world(env, FORK.losowe), DEFAULT_OPTIONS), ARENA) } as State;
      for (const g of [1, 0.9, 1.1, 2]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, g=${g}`).toBe('daleko');
      expect(p.reveal(Math.round(st.losowe!.cov.hole * 10) / 10, st, env).verdict).toBe('trafione');
      // typ zgodny z typowym wynikiem (3,1–4,0 m) jest trafiony przy każdym ziarnie, a komentarz to mówi
      for (const g of [3.1, 3.5, 4]) {
        const r = p.reveal(g, st, env);
        expect(r.verdict, `ziarno ${seed}, g=${g}`).toBe('trafione');
        if (Math.abs(g - st.losowe!.cov.hole) > 0.3 + 1e-9) expect(String(r.comment)).toContain('Twój typ zgadza się z typowym wynikiem; to losowanie wypadło');
      }
    }
  });
  it('zadanie 3: typ z typowego przedziału (0,2–0,55 m) trafiony przy każdym ziarnie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('4.18-z3') as PredictTask;
    for (const seed of SEEDS) {
      const env = makeEnv(seed, defaultParams(z3.demo!.params)), state = z3.demo!.init(env);
      for (const g of [0.2, 0.35, 0.55]) expect(z3.reveal(g, state, env).verdict, `ziarno ${seed}, g=${g}`).toBe('trafione');
      expect(z3.reveal(2, state, env).verdict).toBe('daleko');
    }
  });
  it('odmiana i pełne nazwy jednostek', () => {
    const p = lesson.steps[idx('zbieganie')].predict as PredictTask;
    const inp = p.input as { format: (v: number) => string; unit?: string };
    expect(inp.unit).toBeUndefined();
    expect(inp.format(1)).toBe('1 punkt');
    expect(inp.format(1024).replace(/ /g, ' ')).toBe('1 024 punkty');
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const rd = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    expect(rd.find((r) => r.label === 'błąd oszacowania')!.text).toMatch(/punktu procentowego$/);
    const t2 = lesson.traps[1].demo!, e2 = makeEnv(DEFAULT, {});
    expect(t2.readouts!(t2.init(e2), e2)[0].text).toMatch(/^\d+,\d{2} punktu procentowego$/);
  });
  it('predykcja liczby punktów: 1 024 jest „daleko”, 4 096 trafione, wyjaśnienie z liczbami', () => {
    const p = lesson.steps[idx('zbieganie')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[idx('zbieganie') + 1];
    expect(p.reveal(1024, st, env).verdict).toBe('daleko');
    expect(p.reveal(4096, st, env).verdict).toBe('trafione');
    expect(p.reveal(3500, st, env).verdict).toBe('trafione');
    expect(p.reveal(2500, st, env).verdict).toBe('blisko');
    expect(p.reveal(200000, st, env).verdict).toBe('daleko');
    expect(richToPlain(p.reveal(4096, st, env).truthText).replace(/ /g, ' ')).toBe('4 096 punktów');
    expect(richToPlain(p.hints[2]).replace(/ /g, ' ')).toContain('256 × 16 = 4 096');
  });
  it('zadanie 3: nowe losowanie, prawda z najbliższej pary, pomyłka ok. 2 m', () => {
    const z3 = task('4.18-z3') as PredictTask;
    const env = makeEnv(DEFAULT, defaultParams(z3.demo!.params));
    const state = deepFreeze(z3.demo!.init(env));
    const pts = (state as { pts: Vec3[] }).pts;
    expect(pts.length).toBe(64);
    expect(coverageBrute(pts).gap).toBeCloseTo((state as { cov: { minGap: number } }).cov.minGap, 9);
    expect(z3.reveal(2, state, env).verdict).toBe('daleko');
    expect(z3.reveal(0.05, state, env).verdict).not.toBe('trafione');
    const states = runSteps(lesson, DEFAULT, {}, ANSWERS).states;
    expect(pts).not.toEqual(states[1].losowe!.pts);
    expect(richToPlain(z3.explanation).replace(/ /g, ' ')).toContain('64 × 63 / 2 = 2 016');
    // po odpowiedzi scena pokazuje parę, przed — nie
    const before = z3.demo!.view(state, env), after = z3.demo!.view(state, makeEnv(DEFAULT, {}, { '4.18-z3': 0.3 }));
    expect(before.actors.find((a) => a.id === 'para')).toMatchObject({ series: [] });
    expect((after.actors.find((a) => a.id === 'para') as { series: unknown[] }).series.length).toBe(1);
  });
  it('zadanie 4: odpowiedzi a, b, e prawdziwe; c i d fałszywe', () => {
    const z4 = task('4.18-z4') as ChoiceTask;
    expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'b', 'e']);
    expect(gradeTask(z4, ['a', 'b', 'e']).correct).toBe(true);
    expect(gradeTask(z4, ['a', 'b', 'c', 'e']).correct).toBe(false);
  });
  it('zadanie 1: cztery scenariusze, każdy z innym celem', () => {
    const z1 = task('4.18-z1') as { scenarios: Array<{ id: string; correct: string }> };
    expect(z1.scenarios.map((s) => s.correct)).toEqual(['poisson', 'ciag', 'drganie', 'losowe']);
  });
});

describe('sceny, piaskownica i teksty', () => {
  it('piaskownica z ustawieniami domyślnymi daje te same układy co kroki', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[6];
    const check = (params: Record<string, string | number | boolean>, expected: Vec3[]): void => {
      const env = makeEnv(DEFAULT, { ...defaultParams(sandbox.params), ...params });
      const st = sandbox.init(env);
      expect(st.pts).toEqual(expected);
      expect(coverage(expected, ARENA)).toEqual(st.cov);
    };
    check({}, s.losowe!.pts);
    check({ metoda: 'drganie' }, s.drganie!.pts);
    check({ metoda: 'halton' }, s.halton!.pts);
    check({ metoda: 'sobol' }, s.sobol!.pts);
    check({ metoda: 'poisson' }, s.poisson!.pts);
  });
  it('piaskownica: wszystkie hale × metody × skrajne liczby punktów — obraz, odczyty, czas < 300 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const obszar of ['arena', 'warsztat', 'tunel']) for (const metoda of ['losowe', 'siatka', 'drganie', 'halton', 'sobol', 'poisson']) for (const n of [16, 4096]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sandbox.params), obszar, metoda, n, promien: 2.2, przemieszany: true, start: false });
      const t0 = performance.now();
      const st = deepFreeze(sandbox.init(env));
      expect(performance.now() - t0, `${obszar}/${metoda}/${n}`).toBeLessThan(300);
      const view = sandbox.view(st, env);
      expect(view.actors.length).toBeGreaterThan(0);
      for (const r of sandbox.readouts!(st, env)) {
        expect(r.text).not.toMatch(/NaN|undefined|Infinity/);
        if (r.value !== undefined) expect(Number.isFinite(r.value)).toBe(true);
      }
      expect(st.pts.length).toBeGreaterThanOrEqual(1);
    }
  });
  it('piaskownica: powtórzenia — metody ustalone dają zerowy rozrzut, losowe i przemieszane dodatni', () => {
    const run = (params: Record<string, string | number | boolean>): number[] => {
      const env = makeEnv(DEFAULT, { ...defaultParams(sandbox.params), n: 64, ...params });
      const gen = sandbox.actions![0].run(sandbox.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      return r.value.repeats;
    };
    expect(spreadOf(run({ metoda: 'siatka' }))).toBe(0);
    expect(spreadOf(run({ metoda: 'sobol' }))).toBe(0);
    expect(spreadOf(run({ metoda: 'losowe' }))).toBeGreaterThan(0);
    expect(spreadOf(run({ metoda: 'sobol', przemieszany: true }))).toBeGreaterThan(0);
    expect(spreadOf(run({ metoda: 'sobol', przemieszany: true }))).toBeLessThan(spreadOf(run({ metoda: 'losowe' })));
    expect(run({ metoda: 'poisson' }).length).toBe(20);
  });
  it('podpisy w kadrze i hala w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const obszar of ['arena', 'warsztat', 'tunel']) for (const gora of [false, true]) for (const n of [16, 4096]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sandbox.params), obszar, gora, n, metoda: 'poisson' });
      expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${obszar}/${gora}/${n}`)).toEqual([]);
      // cała hala mieści się w kadrze
      const size = sandbox.init(env).size;
      const pr = projector(hallCamera(size, undefined, undefined, gora), AREA.piaskownica.W, AREA.piaskownica.H);
      for (let i = 0; i < 8; i++) {
        const [px, py] = pr.at([(i & 1 ? 1 : -1) * size[0] / 2, i & 2 ? size[1] : 0, (i & 4 ? 1 : -1) * size[2] / 2]);
        expect(px, `${obszar}/${gora}`).toBeGreaterThan(5); expect(px).toBeLessThan(AREA.piaskownica.W - 5);
        expect(py).toBeGreaterThan(5); expect(py).toBeLessThan(AREA.piaskownica.H - 5);
      }
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      const variants = demo.params.length ? demo.params[0].options!.map((o) => ({ [demo.params[0].id]: o.value })) : [{}];
      for (const v of variants) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${JSON.stringify(v)}`)).toEqual([]);
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: Demo<unknown> }).demo;
      if (!demo) continue;
      const env = makeEnv(DEFAULT, defaultParams(demo.params));
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
  });
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms, kroki < 300 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    for (const seed of [DEFAULT, 2, 12345]) expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    const e2 = makeEnv(DEFAULT, { ...defaultParams(lesson.params), ciag: 'sobol' });
    const sob = runSteps(lesson, DEFAULT, { ciag: 'sobol' }, ANSWERS);
    lesson.steps.forEach((step, k) => { if (step.animate) for (const t of [0.3, 0.7]) expect(step.animate.frame(sob.states[k], sob.states[k + 1], t, e2).actors.length).toBeGreaterThan(5); });
    const t1 = performance.now(); makeEnv(DEFAULT, {}); runSteps(lesson, 77, {}, ANSWERS);
    expect(performance.now() - t1).toBeLessThan(1500);
  });
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(5);
      views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}/${i}`)).toEqual([]));
    }
  });
  it('teksty kroków: liczby z danych, „w tym losowaniu”, przełącznik ciągu i krok 5', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string, which: 'what' | 'why' = 'what', st = states, e = env): string => richToPlain(resolveText(lesson.steps[idx(id)][which], st[idx(id) + 1], e));
    const s = states[6];
    expect(text('losowo')).toContain('W tym losowaniu');
    expect(text('losowo')).toContain(`${s.losowe!.cov.hole.toFixed(2).replace('.', ',')} m`);
    expect(text('halton')).toContain('Pokazany jest ciąg Haltona');
    expect(text('losowo')).toContain('Rozstawiamy 64 sondy');
    expect(text('poisson')).toContain('aż stoją 64 sondy');
    expect(text('halton', 'why')).toContain('0,68 m');
    expect(text('zbieganie')).toContain('22,44%');
    expect(text('zbieganie')).toContain('113,1 / 504 = 22,44%');
    const sob = runSteps(lesson, DEFAULT, { ciag: 'sobol' }, ANSWERS);
    expect(text('halton', 'what', sob.states, sob.env)).toContain('Pokazany jest ciąg Sobola');
    expect(richToPlain(lesson.title)).toBe('Jak rozstawić 64 sondy w Arenie, żeby nie było dziur?');
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') texts.push(...t.options.map((o) => richToPlain(o.why) + ' ' + o.text));
      if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((x) => x.why));
    }
    for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
    for (const st of lesson.steps) if (st.predict) texts.push(st.predict.prompt, ...st.predict.hints, st.predict.explanation);
    const raw = texts.join('\n');
    for (const m of raw.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(raw.length).toBeGreaterThan(1000);
  });
});
