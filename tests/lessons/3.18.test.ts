import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { ActorSpec, BlocksSpec, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CORR, PREDICT_INSIDE, PREDICT_SHADOW, CORR_RIGHT, insideVerdict, type State } from '../../src/lessons/3.18/lesson';
import * as M from '../../src/lessons/3.18/model';
import { traps } from '../../src/lessons/3.18/traps';
import { choleskyDecomposition, multivariateNormalDist, symmetricEigen } from '../../src/stats/dist';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_CORR]: CORR_RIGHT, [PREDICT_SHADOW]: 'bez', [PREDICT_INSIDE]: 74 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sandEnv = (seed: number, p: Record<string, number | boolean | string> = {}): ReturnType<typeof makeEnv> =>
  makeEnv(seed, { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), ...p });
const actor = (spec: { actors: ActorSpec[] }, id: string): ActorSpec => spec.actors.find((a) => a.id === id)!;
const plain = (t: unknown): string => richToPlain(String(t));

// ───────────── niezależne rachunki (bez funkcji z model.ts) ─────────────

const SDS = [0.8, 0.25, 0.5];
const RS = [[1, -0.3, 0.8], [-0.3, 1, -0.5], [0.8, -0.5, 1]];
const C = RS.map((row, i) => row.map((r, j) => r * SDS[i] * SDS[j]));
function inv3(m: number[][]): number[][] {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const adj = [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]];
  return adj.map((r) => r.map((v) => v / det));
}
const mahal = (dev: number[]): number => {
  const ci = inv3(C);
  let s = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += dev[i] * ci[i][j] * dev[j];
  return Math.sqrt(s);
};
/** Odległość w rzucie na ekran: osie ekranu z kąta kamery (poziomo) albo z góry. */
function projDist(dev: number[], az: number, top = false): number {
  const a = (az * Math.PI) / 180;
  const right = [Math.cos(a), 0, -Math.sin(a)];
  const up = top ? [-Math.sin(a), 0, -Math.cos(a)] : [0, 1, 0];
  const q = (u: number[], v: number[]): number => u.reduce((s, ui, i) => s + v.reduce((t, vj, j) => t + ui * C[i][j] * vj, 0), 0);
  const s00 = q(right, right), s01 = q(right, up), s11 = q(up, up);
  const d0 = right.reduce((s, r, i) => s + r * dev[i], 0), d1 = up.reduce((s, r, i) => s + r * dev[i], 0);
  return Math.sqrt((s11 * d0 * d0 - 2 * s01 * d0 * d1 + s00 * d1 * d1) / (s00 * s11 - s01 * s01));
}
const GDEV = [1.2, 0, -0.75];

describe('liczby ze wzorów zgodne ze scipy (docs/specs/3.18.md, przeliczone w Pythonie)', () => {
  it('macierz kowariancji, wartości własne i odchylenia wzdłuż osi elipsoidy', () => {
    M.COV.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(C[i][j], 12)));
    const { values } = symmetricEigen(M.COV);
    expect(values[0]).toBeCloseTo(0.8287, 4);
    expect(values[1]).toBeCloseTo(0.0882, 4);
    expect(values[2]).toBeCloseTo(0.0356, 4);
    expect(values.map((v) => Math.sqrt(v))).toEqual([expect.closeTo(0.91, 2), expect.closeTo(0.30, 2), expect.closeTo(0.19, 2)]);
    expect(Math.hypot(M.Z_A, M.Z_C)).toBeCloseTo(M.SD[2], 12);
    expect((M.A_X * M.Z_A) / (M.SD[0] * M.SD[2])).toBeCloseTo(M.R_XZ, 12);
  });
  it('odległość Mahalanobisa: glitch 5,06 (podłoga 4,74), punkt wzdłuż stołu 2,59', () => {
    expect(mahal(GDEV)).toBeCloseTo(5.0612, 3);
    expect(M.GLITCH_D3).toBeCloseTo(mahal(GDEV), 9);
    expect(mahal([1.76, 0, 1.1])).toBeCloseTo(2.5887, 3);
    expect(M.ALONG_D3).toBeCloseTo(2.5887, 3);
    expect(Math.sqrt(8.1 / 0.36)).toBeCloseTo(4.7434, 3);
    expect(M.GLITCH.map((v, i) => v - M.MU[i])).toEqual(GDEV.map((v) => expect.closeTo(v, 9)));
  });
  it('rzut glitcha z różnych kątów: 0° 1,57; 30° 2,78; 60° 5,06; 90° 1,73; z góry 4,74', () => {
    for (const [az, want] of [[0, 1.5724], [30, 2.7815], [60, 5.0567], [90, 1.7321]] as const) {
      expect(projDist(GDEV, az)).toBeCloseTo(want, 3);
      expect(M.projectedDistance(M.COV, M.GLITCH_DEV, { az, el: 0 })).toBeCloseTo(projDist(GDEV, az), 9);
    }
    expect(projDist(GDEV, 0, true)).toBeCloseTo(4.7434, 3);
    expect(M.projectedDistance(M.COV, M.GLITCH_DEV, M.V_TOP)).toBeCloseTo(projDist(GDEV, 0, true), 9);
    expect(M.TABLE_ANGLE).toBeCloseTo(29.32, 1);
  });
  it('poza elipsą 95% rzutu (2,45): kąty 24°…83° (w spec. „ok. 25°–82°”), w środku 0…23° i 84…180°', () => {
    const out = Array.from({ length: 181 }, (_, az) => projDist(GDEV, az)).map((d, az) => (d > 2.4477 ? az : -1)).filter((a) => a >= 0);
    expect(out).toEqual(M.OUTSIDE);
    expect([M.ANGLE_LO, M.ANGLE_HI]).toEqual([24, 83]);
    expect(M.OUTSIDE.length).toBe(60);
  });
  it('pokrycie elipsoidy 2 odchyleń: 95,4% / 86,5% / 73,9%; granice 95%: 1,96 / 2,45 / 2,80', () => {
    expect([1, 2, 3].map((d) => M.insideShare(d))).toEqual([expect.closeTo(0.9545, 4), expect.closeTo(0.8647, 4), expect.closeTo(0.7385, 4)]);
    expect([M.R95_1, M.R95_2, M.R95_3]).toEqual([expect.closeTo(1.96, 2), expect.closeTo(2.45, 2), expect.closeTo(2.8, 2)]);
  });
  it('reguła osi oznacza ok. 10,8% zwykłych pozycji, przy niezależnych osiach byłoby 13,0%; reguła odległości 5%', () => {
    const L = choleskyDecomposition(C);
    const r = new Rng(99);
    let axis = 0, far = 0;
    const n = 100_000;
    const dist = multivariateNormalDist([0, 0, 0], C);
    for (let i = 0; i < n; i++) {
      const z = [r.normal(), r.normal(), r.normal()];
      const p = [L[0][0] * z[0], L[1][0] * z[0] + L[1][1] * z[1], L[2][0] * z[0] + L[2][1] * z[1] + L[2][2] * z[2]];
      if (p.some((v, k) => Math.abs(v) > 2 * SDS[k])) axis++;
      if (dist.mahalanobisSquared(p) > 7.8147) far++;
    }
    expect(axis / n).toBeGreaterThan(0.1077 - 0.004);
    expect(axis / n).toBeLessThan(0.1077 + 0.004);
    expect(far / n).toBeGreaterThan(0.05 - 0.003);
    expect(far / n).toBeLessThan(0.05 + 0.003);
    expect(M.P_AXIS_RULE).toBe(0.1077);
    expect(M.P_AXIS_INDEP).toBeCloseTo(0.1304, 4);
  });
  it('maszyna: współczynniki y dają korelacje x–y −0,3 i y–z −0,5; korelacja x–z 0,8 niezależnie od suwaka y', () => {
    expect(M.COV[0][1] / (M.SD[0] * M.SD[1])).toBeCloseTo(-0.3, 12);
    expect(M.COV[1][2] / (M.SD[1] * M.SD[2])).toBeCloseTo(-0.5, 12);
    expect(M.Y_E * M.Y_E + M.Y_A * M.Y_A + M.Y_C * M.Y_C).toBeCloseTo(0.0625, 12);
    for (const rho of [-0.95, -0.3, 0, 0.5, 0.95]) {
      const cov = M.covFromLoadings(M.loadings(rho));
      expect(cov[0][2] / (Math.sqrt(cov[0][0]) * Math.sqrt(cov[2][2]))).toBeCloseTo(rho, 9);
      expect(() => multivariateNormalDist(M.MU, cov)).not.toThrow();
    }
  });
});

describe('kroki: liczby i teksty', () => {
  it('przeliczenie inną drogą (3 ziarna): korelacja, przekrój, odsetki z surowych liczb a, c, e', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const lat = states[0].lat;
      // x = −7 + 0,8 a; z = −4 + 0,4 a + 0,3 c; y z trzema składnikami
      const xs = lat.map(([a]) => -7 + 0.8 * a);
      const zs = lat.map(([a, c]) => -4 + 0.4 * a + 0.3 * c);
      let mx = 0, mz = 0;
      for (let i = 0; i < xs.length; i++) { mx += xs[i] / xs.length; mz += zs[i] / xs.length; }
      let sxz = 0, sxx = 0, szz = 0;
      for (let i = 0; i < xs.length; i++) { sxz += (xs[i] - mx) * (zs[i] - mz); sxx += (xs[i] - mx) ** 2; szz += (zs[i] - mz) ** 2; }
      const corr = sxz / Math.sqrt(sxx * szz);
      expect(plain(resolveText(lesson.steps[0].what, states[1], env))).toContain(`wynosi ${corr.toFixed(2).replace('.', ',')},`);
      // przekrój: pozycje z x w pasie ±0,12 m wokół −6,2 m
      const inSlice = lat.map((_, i) => i).filter((i) => Math.abs(xs[i] + 6.2) <= 0.12);
      let sm = 0;
      for (const i of inSlice) sm += zs[i] / inSlice.length;
      const text = plain(resolveText(lesson.steps[idx('cienie')].what, states[idx('cienie') + 1], env));
      expect(text).toContain(`(w tym losowaniu ${inSlice.length})`);
      expect(text).toContain(`średnią ${sm.toFixed(2).replace('.', ',').replace('-', '−')} m`);
      // odsetek w elipsoidzie 2 odchyleń i oznaczeni regułą osi — pętlą z surowych liczb
      const L = choleskyDecomposition([[C[0][0], C[0][2], C[0][1]], [C[2][0], C[2][2], C[2][1]], [C[1][0], C[1][2], C[1][1]]]);
      let inside = 0, axis = 0, far = 0;
      const dist = multivariateNormalDist([0, 0, 0], C);
      for (const [a, c, e] of lat) {
        const p = [L[0][0] * a, L[2][0] * a + L[2][1] * c + L[2][2] * e, L[1][0] * a + L[1][1] * c];
        const d2 = dist.mahalanobisSquared(p);
        if (d2 <= 4) inside++;
        if (d2 > 7.8147) far++;
        if (p.some((v, k) => Math.abs(v) > 2 * SDS[k])) axis++;
      }
      expect(plain(resolveText(lesson.steps[idx('odleglosc')].what, states[idx('odleglosc') + 1], env))).toContain(`${inside} z 400`);
      const t5 = plain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
      expect(t5).toContain(`${axis} z 400`);
      expect(t5).toContain(`${far} z 400`);
      expect(formulasAt(idx('odpowiedz'), states, env)[0].result.value).toBeCloseTo(axis / 400, 12);
    }
  });
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(plain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(0);
    }
  });
  it('wzory: wspólna część 0,32, korelacja 0,8; przekrój −3,6 i 0,3; licznik 8,1, kwadrat 22,5, odległość 4,74', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f1 = formulasAt(0, states, env).map(formulaText);
    expect(f1[0]).toBe('0,8 × 0,4 = 0,32');
    expect(f1[1]).toBe('0,4 × 0,4 + 0,3 × 0,3 = 0,25');
    expect(f1[2]).toBe('0,32 / ( 0,8 × 0,5 ) = 0,8');
    expect(formulasAt(1, states, env).map(formulaText)).toEqual(['0,80 × 0,8 × 0,5 = 0,32']);
    expect(formulasAt(2, states, env).map(formulaText)).toEqual(['−4 + 0,8 × ( 0,5 / 0,8 ) × ( −6,2 − −7 ) = −3,6', '0,5 × √ ( 1 − 0,8 × 0,8 ) = 0,3']);
    const f4 = formulasAt(3, states, env).map(formulaText);
    expect(f4[0]).toBe('2,25 − −3,6 + 2,25 = 8,1');
    expect(f4[1]).toBe('8,1 / ( 1 − 0,8 × 0,8 ) = 22,5');
    expect(f4[2]).toBe('√ 22,5 = 4,74');
    expect(f4[3]).toBe('√ 7,81 = 2,80');
  });
  it('korelacja x–z z danych zbliżona do 0,8, odsetek w elipsoidzie do 73,9%, reguły do 10,8% i 5% (ziarna 1–20)', () => {
    let sumIn = 0, sumAxis = 0, sumFar = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const t = (id: string): string => plain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
      const corr = Number(/wynosi (0,\d\d), a naprawdę/.exec(t('maszyna'))![1].replace(',', '.'));
      expect(Math.abs(corr - 0.8)).toBeLessThan(0.08);
      sumIn += Number(/w tym losowaniu (\d+) z 400, czyli/.exec(t('odleglosc'))![1]);
      sumAxis += Number(/oznacza w tym losowaniu (\d+) z 400/.exec(t('odpowiedz'))![1]);
      sumFar += Number(/zwykłych pozycji oznacza w tym losowaniu (\d+) z 400/.exec(t('odpowiedz'))![1]);
    }
    expect(sumIn / 20 / 400).toBeGreaterThan(0.739 - 0.01);
    expect(sumIn / 20 / 400).toBeLessThan(0.739 + 0.01);
    expect(sumAxis / 20 / 400).toBeGreaterThan(0.1077 - 0.015);
    expect(sumAxis / 20 / 400).toBeLessThan(0.1077 + 0.015);
    expect(sumFar / 20 / 400).toBeGreaterThan(0.05 - 0.012);
    expect(sumFar / 20 / 400).toBeLessThan(0.05 + 0.012);
  });
  it('przebieg domyślny: korelacja, odsetek w elipsoidzie i reguły bliskie wartościom ze wzorów', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const t = (id: string): string => plain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(Math.abs(Number(/wynosi (0,\d\d), a naprawdę/.exec(t('maszyna'))![1].replace(',', '.')) - 0.8)).toBeLessThan(0.02);
    expect(DEFAULT).toBe(292);
    const inside = Number(/w tym losowaniu (\d+) z 400, czyli/.exec(t('odleglosc'))![1]);
    expect(inside).toBeGreaterThanOrEqual(292);
    expect(inside).toBeLessThanOrEqual(299);
    const axis = Number(/oznacza w tym losowaniu (\d+) z 400/.exec(t('odpowiedz'))![1]);
    expect(axis).toBeGreaterThanOrEqual(38);
    expect(axis).toBeLessThanOrEqual(48);
    const far = Number(/zwykłych pozycji oznacza w tym losowaniu (\d+) z 400/.exec(t('odpowiedz'))![1]);
    expect(far).toBeGreaterThanOrEqual(17);
    expect(far).toBeLessThanOrEqual(23);
    const e = makeEnv(DEFAULT, { czyste: false });
    const masked = traps[1].demo!.readouts!(traps[1].demo!.init(e), e).find((r) => r.label === 'glitche oznaczone')!.value!;
    expect(masked).toBeGreaterThanOrEqual(7);
    expect(masked).toBeLessThanOrEqual(17);
    const slice = Number(/\(w tym losowaniu (\d+)\) to przekrój/.exec(t('cienie'))![1]);
    expect(slice).toBeGreaterThanOrEqual(24);
  });
  it('terminy nowe nie padają przed wprowadzeniem; „rozkład normalny wielowymiarowy” w kroku 1, „odległość Mahalanobisa” w kroku 4', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const early = [resolveText(lesson.question, states[0], env)];
    const p1 = lesson.steps[0].predict as PredictTask;
    early.push(p1.prompt, ...p1.hints);
    for (let k = 0; k < idx('odleglosc'); k++) early.push(resolveText(lesson.steps[k].what, states[k + 1], env), resolveText(lesson.steps[k].why, states[k + 1], env));
    const p3 = lesson.steps[idx('cienie')].predict as PredictTask;
    early.push(p3.prompt, ...p3.hints);
    const p4 = lesson.steps[idx('odleglosc')].predict as PredictTask;
    early.push(p4.prompt, ...p4.hints);
    for (const t of early) expect(plain(t)).not.toMatch(/Mahalanobis/);
    for (const t of [early[0], p1.prompt, ...p1.hints]) expect(plain(t)).not.toMatch(/wielowymiarow/);
    expect(plain(resolveText(lesson.steps[0].what, states[1], env))).toContain('[[rozkład normalny wielowymiarowy]]'.replace(/\[\[|\]\]/g, ''));
  });
});

describe('predykcje', () => {
  const pred = (id: string): PredictTask => lesson.steps.find((s) => s.predict?.id === id)!.predict!;
  it('korelacja: tylko 0,8 trafione; typowa pomyłka 0,4 „daleko” (ziarna 1–20)', () => {
    const p = pred(PREDICT_CORR);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      expect(p.reveal('r08', states[1], env).verdict).toBe('trafione');
      for (const id of ['r0', 'r04', 'r1']) expect(p.reveal(id, states[1], env).verdict).toBe('daleko');
      expect(plain(p.reveal('r04', states[1], env).comment)).toContain('0,4');
    }
  });
  it('cień: „bez zmian” trafione, „węższy” daleko; prawda zawiera to samo odchylenie x przy korelacji 0,8 i 0', () => {
    const p = pred(PREDICT_SHADOW);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('cienie') + 1;
    const r = p.reveal('bez', states[k], env);
    expect(r.verdict).toBe('trafione');
    const m = /odchylenie x: (0,\d\d) m przy korelacji 0,8 i (0,\d\d) m przy 0/.exec(r.truthText);
    expect(m![1]).toBe(m![2]);
    expect(p.reveal('wezszy', states[k], env).verdict).toBe('daleko');
    expect(p.reveal('szerszy', states[k], env).verdict).toBe('daleko');
  });
  it('odsetek w elipsoidzie: 74% trafione, nazwana pomyłka (90–100%) nigdy „blisko”, 86,5% (wartość z 2D) daleko', () => {
    expect(insideVerdict(74)).toBe('trafione');
    expect(insideVerdict(72)).toBe('trafione');
    expect(insideVerdict(78)).toBe('blisko');
    for (let g = 90; g <= 100; g++) expect(insideVerdict(g)).toBe('daleko');
    expect(insideVerdict(86)).toBe('daleko');
    expect(insideVerdict(68)).toBe('blisko');
    expect(insideVerdict(40)).toBe('daleko');
    const p = pred(PREDICT_INSIDE);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('odleglosc') + 1];
      expect(p.reveal(95, st, env).verdict).toBe('daleko');
      expect(p.reveal(74, st, env).verdict).toBe('trafione');
      expect(p.reveal(74, st, env).truthText).toContain('73,9%');
    }
  });
});

describe('zadania', () => {
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone z komunikatem', () => {
    const z1 = task('3.18-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo((0.8 * 0.5 * 1.2) / 0.8, 12);
    expect(gradeTask(z1, '0,6 m').correct).toBe(true);
    expect(gradeTask(z1, '0,61').correct).toBe(true);
    for (const wrong of ['0,96', '0,75', '1,2']) {
      const g = gradeTask(z1, wrong);
      expect(g.correct, wrong).toBe(false);
      expect(g.details.map(plain).join(' ')).toMatch(/Z ma inny rozrzut|Brakuje|Bez niej|bez korelacji/);
    }
    const z2 = task('3.18-z2') as NumericTask;
    // pozycja +1,0 / -1,0 (krok 4 liczy +1,5 / -1,5): sqrt((1 + 1,6 + 1) / 0,36) = sqrt(10) (Python)
    expect(z2.answer).toBeCloseTo(Math.sqrt(10), 12);
    expect(gradeTask(z2, '3,16').correct).toBe(true);
    expect(gradeTask(z2, '3,2').correct).toBe(true);
    for (const wrong of ['1,41', '10', '1,05', '1', '4,74']) expect(gradeTask(z2, wrong).correct, wrong).toBe(false);
    expect(z2.mistakes!.map((m) => m.value)).toEqual([expect.closeTo(1.0541, 3), 1, expect.closeTo(1.4142, 3), expect.closeTo(10, 9)]);
    expect(z2.hints[1]).toContain('Licznik: 1 + 1,6 + 1 = 3,6 (minus razy minus daje plus).');
    expect(z2.prompt).toContain('x = +1,0 i z = −1,0');
  });
  it('manipulacja: warunek prawdziwy dokładnie dla kątów 24°…83° na całej siatce 0…180° (3 ziarna)', () => {
    const z3 = task('3.18-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const state = z3.demo.init(makeEnv(seed, { kat: 0 }));
      for (let kat = 0; kat <= 180; kat++) {
        const res = gradeManipulation(z3, state, makeEnv(seed, { kat }));
        expect(res.ok, `kąt ${kat}°`).toBe(projDist(GDEV, kat) > 2.4477);
      }
    }
    expect(plain(z3.explanation)).toContain('24°');
    expect(plain(z3.explanation)).toContain('83°');
  });
  it('kamera zadania: poziomo, bez obracania myszą, kąt z parametru', () => {
    const z3 = task('3.18-z3') as ManipulationTask;
    for (const kat of [0, 60, 180]) {
      const env = makeEnv(DEFAULT, { kat });
      const spec = z3.demo.view(z3.demo.init(env), env);
      expect(spec.camera.orbit).toBe(false);
      expect(spec.camera.position[1]).toBeCloseTo(M.MU[1], 9);
      expect(spec.camera.position[0] - M.MU[0]).toBeCloseTo(15 * Math.sin((kat * Math.PI) / 180), 9);
    }
  });
});

describe('piaskownica', () => {
  it('ustawienia domyślne: chmura i odsetki jak w krokach', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('odpowiedz') + 1;
    const stepView = lesson.view(states[k], env);
    const e = sandEnv(DEFAULT);
    const d = lesson.sandbox.init(e);
    const sb = lesson.sandbox.view(d, e);
    const a = (actor(stepView, 'pozycje') as BlocksSpec).items;
    const b = (actor(sb, 'pozycje') as BlocksSpec).items;
    expect(b.length).toBe(a.length);
    a.forEach((it, i) => it.pos.forEach((v, c) => expect(b[i].pos[c]).toBeCloseTo(v, 9)));
    const ro = lesson.sandbox.readouts!(d, e);
    const axis = ro.find((r) => r.label === 'oznaczone regułą osi')!;
    const orange = a.filter((it) => it.color === 'orange').length;
    expect(axis.value).toBeCloseTo(orange / 400, 12);
    expect(ro.find((r) => r.label === 'odległość glitcha (3 osie)')!.text).toBe('5,06');
  });
  it('widoki poziome: rzut glitcha z przodu, z boku i wzdłuż stołu', () => {
    for (const [widok, want] of [['przod', 1.5724], ['bok', 1.7321], ['stol', 5.0567]] as const) {
      const e = sandEnv(DEFAULT, { widok });
      const r = lesson.sandbox.readouts!(lesson.sandbox.init(e), e).find((x) => x.label === 'odległość glitcha w tym rzucie')!;
      expect(r.value).toBeCloseTo(want, 3);
    }
    const e = sandEnv(DEFAULT, { widok: 'gora' });
    expect(lesson.sandbox.readouts!(lesson.sandbox.init(e), e).find((x) => x.label === 'odległość glitcha w tym rzucie')!.value).toBeCloseTo(4.7434, 3);
  });
  it('niemożliwa kombinacja korelacji: status zamiast chmury; możliwa — odczyty z danych', () => {
    const e = sandEnv(DEFAULT, { rxz: -0.95 });
    const d = lesson.sandbox.init(e);
    expect(lesson.sandbox.readouts!(d, e)[0].text).toBe('taka kombinacja korelacji jest niemożliwa');
    expect((actor(lesson.sandbox.view(d, e), 'pozycje') as BlocksSpec).items).toHaveLength(0);
    const ok = sandEnv(DEFAULT, { rxz: 0.95 });
    expect(lesson.sandbox.readouts!(lesson.sandbox.init(ok), ok).map((r) => r.label)).toContain('korelacja x–z w danych');
  });
  it('skupisko: elipsoida z danych chowa glitche; pierścień: korelacja |x| z |z| ok. −0,84', () => {
    const sk = sandEnv(DEFAULT, { skupisko: true });
    const ro = lesson.sandbox.readouts!(lesson.sandbox.init(sk), sk);
    const m = /^(\d+) z 40$/.exec(ro.find((r) => r.label === 'glitche ze skupiska oznaczone')!.text)!;
    expect(Number(m[1])).toBeLessThan(40);
    const ring = sandEnv(DEFAULT, { pierscien: true, n: 5000 });
    const rr = lesson.sandbox.readouts!(lesson.sandbox.init(ring), ring);
    expect(Math.abs(rr.find((r) => r.label === 'korelacja x–z w danych')!.value!)).toBeLessThan(0.02);
    expect(Math.abs(rr.find((r) => r.label === 'korelacja |x| z |z| w danych')!.value! - M.RING_ABS_CORR)).toBeLessThan(0.03);
  });
  it('podpisy w kadrze: kroki (3 ziarna × widoki), piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const widok of ['przod', 'gora', 'bok', 'stol']) runSteps(lesson, DEFAULT, { widok }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${widok}/${i}`)).toEqual([]));
    const SANDBOX_SETS: Array<Record<string, number | boolean | string>> = [{ widok: 'ukos' }, { widok: 'kat', kat: 0 }, { widok: 'kat', kat: 30 }, { widok: 'kat', kat: 60 }, { widok: 'kat', kat: 90 }, { widok: 'kat', kat: 180 }, { widok: 'gora' }, { skupisko: true }, { pierscien: true }];
    for (const p of SANDBOX_SETS) {
      const e = sandEnv(DEFAULT, p);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const t of traps) for (const v of [false, true]) {
      const e = makeEnv(DEFAULT, Object.fromEntries(t.demo!.params.map((d) => [d.id, v])));
      expect(labelProblems(t.demo!.view(t.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
    }
    for (const tk of lesson.tasks) {
      const demo = (tk as NumericTask | ManipulationTask).demo;
      if (!demo) continue;
      for (const p of (demo.params.length ? [{ kat: 0 }, { kat: 60 }, { kat: 180 }] : [{}]) as Array<Record<string, number>>) {
        const e = makeEnv(DEFAULT, p);
        expect(labelProblems(demo.view(demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `${tk.id}/${JSON.stringify(p)}`)).toEqual([]);
      }
    }
  });
});

describe('pułapki', () => {
  const readout = (t: (typeof traps)[number], label: string, p: Record<string, boolean>, seed = DEFAULT): { text: string; value?: number } => {
    const e = makeEnv(seed, p);
    return t.demo!.readouts!(t.demo!.init(e), e).find((r) => r.label === label)!;
  };
  it('pierścień: korelacja x–z ≈ 0 w obu chmurach, |x| z |z| ≈ −0,84 tylko na pierścieniu (ziarna 1–5)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      for (const on of [false, true]) expect(Math.abs(readout(traps[0], 'korelacja x–z', { pierscien: on }, seed).value!)).toBeLessThan(0.03);
      expect(Math.abs(readout(traps[0], 'korelacja |x| z |z|', { pierscien: false }, seed).value!)).toBeLessThan(0.05);
      expect(Math.abs(readout(traps[0], 'korelacja |x| z |z|', { pierscien: true }, seed).value! - M.RING_ABS_CORR)).toBeLessThan(0.03);
    }
  });
  it('maskowanie: z czystych danych 40 z 40, z wszystkich mniej (ziarna 1–20); średnio ok. 29% w 300 powtórzeniach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(readout(traps[1], 'glitche oznaczone', { czyste: true }, seed).text).toBe('40 z 40');
      expect(readout(traps[1], 'glitche oznaczone', { czyste: false }, seed).value!).toBeLessThan(40);
    }
    const L = choleskyDecomposition(C);
    const r = new Rng(2024);
    let total = 0;
    const reps = 300;
    for (let rep = 0; rep < reps; rep++) {
      const pts: number[][] = [];
      for (let i = 0; i < 400; i++) {
        const z = [r.normal(), r.normal(), r.normal()];
        pts.push([-7 + L[0][0] * z[0], 1.6 + L[1][0] * z[0] + L[1][1] * z[1], -4 + L[2][0] * z[0] + L[2][1] * z[1] + L[2][2] * z[2]]);
      }
      const cl: number[][] = Array.from({ length: 40 }, () => [r.normal(M.GLITCH[0], 0.09), r.normal(M.GLITCH[1], 0.09), r.normal(M.GLITCH[2], 0.09)]);
      const all = [...pts, ...cl];
      const mean = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length);
      const cov = [0, 1, 2].map((i) => [0, 1, 2].map((j) => all.reduce((s, p) => s + (p[i] - mean[i]) * (p[j] - mean[j]), 0) / (all.length - 1)));
      const dist = multivariateNormalDist(mean, cov);
      total += cl.filter((p) => dist.mahalanobisSquared(p) > 7.8147).length / 40;
    }
    expect(total / reps).toBeGreaterThan(M.MASK_RATE - 0.025);
    expect(total / reps).toBeLessThan(M.MASK_RATE + 0.025);
  });
});

describe('animacje i odnośniki', () => {
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
  it('animacja kamery w kroku 5: z przodu rzut 1,57 w podpisie, na końcu 5,06', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('odpowiedz');
    const cap = (t: number): string => lesson.steps[k].animate!.frame(states[k], states[k + 1], t, env).caption!;
    expect(cap(0.4)).toContain('1,57');
    expect(cap(0.999)).toContain('5,06');
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, s.predict.explanation, ...s.predict.hints] : [])])];
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'dobierz-metode') for (const s of t.scenarios) texts.push(s.text, s.why);
    }
    for (const t of traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const f of lesson.steps.flatMap((s, k) => s.formulas?.(states[k + 1], env) ?? [])) if (f.note) texts.push(f.note);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(findTerm('odległość Mahalanobisa')?.lessons).toContain('3.18');
    expect(findTerm('rozkład normalny wielowymiarowy')?.lessons).toContain('3.18');
  });
  it('lekcja nie używa C# w ściądze', () => {
    expect((lesson.sheet as { csharp?: unknown }).csharp).toBeUndefined();
  });
});

it('poprawki recenzji: licznik z nawiasem, pułapki w cudzysłowach, SQL przez liczbę pozycji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = lesson.steps.findIndex((s) => s.id === 'odleglosc');
  expect(richToPlain(String(resolveText(lesson.steps[k].what, states[k + 1], env)))).toContain('Licznik: 2,25 − (−3,6) + 2,25 = 8,1.');
  for (const t of traps) expect(t.claim, t.id).toMatch(/^„.*”$/);
  const ring = traps.find((t) => t.id === '3.18-t-pierscien')!;
  expect(ring.body).toContain('Dla chmury normalnej wielowymiarowej korelacja 0 oznacza niezależność.');
  expect(ring.body).not.toContain('zachodzi tylko');
  const sql = lesson.sheet.sql.map((c) => c.code).join(' ');
  expect(sql).not.toMatch(/_SAMP/);
  expect(sql).toContain('COVAR_POP(x, z)');
});
