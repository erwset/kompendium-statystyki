import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_POINTS, POINTS_NEEDED, WARSTWY, pointsVerdict } from '../../src/lessons/5.24/lesson';
import { CFG0, CFG_TUNNEL, CFG_ZONE, N, ballTruth, makePlan, problemOf, simulate } from '../../src/lessons/5.24/model';
import { pairsVerdict } from '../../src/lessons/5.24/tasks';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_POINTS]: 150_000 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: unknown[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1] as never, env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const hitsInScene = (sc: SceneSpec): number => {
  const a = sc.actors.find((x) => x.kind === 'blocks' && x.id === 'punkty');
  return a && a.kind === 'blocks' ? a.items.filter((i) => i.tags?.includes('trafienie')).length : 0;
};
const plain = (t: string): string => richToPlain(t);

// ── rachunki niezależne od model.ts (siatka, całkowanie) ──
const V = 504;
/** Objętość części kuli (środek 7; 1,5; −7) w Arenie, x od x0 do x1: siatka punktów środkowych 0,1 m. */
function ballGrid(r: number, x0 = -4, x1 = 10): number {
  const h = 0.1;
  let cnt = 0;
  for (let x = x0 + h / 2; x < x1; x += h) for (let y = h / 2; y < 6; y += h) for (let z = -10 + h / 2; z < -4; z += h) {
    if ((x - 7) ** 2 + (y - 1.5) ** 2 + (z + 7) ** 2 <= r * r) cnt++;
  }
  return cnt * h ** 3;
}
const tTunnel = (u: number): number => 6 / (1 + 0.8 * u);
function pairsRho(): { rho: number; ratio: number; truth: number } {
  const K = 200_000;
  let m1 = 0, m2 = 0, mc = 0;
  for (let i = 0; i < K; i++) { const u = (i + 0.5) / K; m1 += tTunnel(u); m2 += tTunnel(u) ** 2; mc += tTunnel(u) * tTunnel(1 - u); }
  m1 /= K; m2 /= K; mc /= K;
  const rho = (mc - m1 * m1) / (m2 - m1 * m1);
  return { rho, ratio: 1 / (1 + rho), truth: m1 };
}

describe('kotwice z geometrii', () => {
  it('kula, czasza, udział, błąd standardowy, liczba punktów', () => {
    const vol = ballGrid(3), p = vol / V;
    expect(Math.abs(vol - 95.43)).toBeLessThan(0.1);
    expect(Math.abs(ballTruth(3) - ((4 / 3) * Math.PI * 27 - Math.PI * 1.5 ** 2 * (9 - 1.5) / 3))).toBeLessThan(1e-9);
    const se = V * Math.sqrt((p * (1 - p)) / 1000);
    expect(se).toBeCloseTo(6.24, 1);
    expect(POINTS_NEEDED).toBeGreaterThan(4 * p * (1 - p) * V * V - 20);
    expect(POINTS_NEEDED).toBeLessThan(4 * p * (1 - p) * V * V + 20);
    expect(Math.abs(POINTS_NEEDED - 155_900)).toBeLessThan(150);
  });
  it('kula większa niż 3 m: objętość z plasterków zgadza się z siatką (ściany i podłoga)', () => {
    expect(Math.abs(ballTruth(5) - ballGrid(5))).toBeLessThan(0.3);
    expect(Math.abs(ballTruth(2.5) - ballGrid(2.5))).toBeLessThan(0.35);
    expect(ballTruth(2.5)).toBeCloseTo(58.64, 1);
  });
  it('połowy: udział na wschodzie, stosunki wariancji 1,30 i 2,61', () => {
    const east = ballGrid(3, 3, 10) / (V / 2), west = ballGrid(3, -4, 3);
    expect(west).toBeLessThan(1e-9);
    expect(east).toBeCloseTo(0.3787, 3);
    const p = ballGrid(3) / V, vu = p * (1 - p);
    expect(vu / (0.5 * east * (1 - east))).toBeCloseTo(1.3047, 2);
    expect(vu / (0.25 * east * (1 - east))).toBeCloseTo(2.6094, 2);
  });
  it('pary przeciwstawne: korelacja −0,96, wariancja 22 razy mniejsza, prawda 4,408', () => {
    const { rho, ratio, truth } = pairsRho();
    expect(rho).toBeCloseTo(-0.9555, 3);
    expect(ratio).toBeCloseTo(22.48, 1);
    expect(truth).toBeCloseTo(4.408, 3);
    expect(Math.sqrt(ratio)).toBeCloseTo(4.74, 2);
  });
  it('losowanie ważone: gęstość i zysk', () => {
    const dens = 0.5 + (0.5 * V) / 27, second = V / dens, sdOne = Math.sqrt(second - 1), sdU = Math.sqrt(V - 1);
    expect(dens).toBeCloseTo(9.8333, 3);
    expect((sdU / sdOne) ** 2).toBeCloseTo(10.0, 1);
  });
  it('komórki z drganiem: rachunek po komórkach zgadza się z modelem (63 komórki, 16 punktów)', () => {
    let variance = 0, total = 0;
    const M = 12;
    for (let ix = 0; ix < 7; ix++) for (let iy = 0; iy < 3; iy++) for (let iz = 0; iz < 3; iz++) {
      let c = 0;
      for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) for (let d = 0; d < M; d++) {
        const x = -4 + 2 * ix + (2 * (a + 0.5)) / M, y = 2 * iy + (2 * (b + 0.5)) / M, z = -10 + 2 * iz + (2 * (d + 0.5)) / M;
        if ((x - 7) ** 2 + (y - 1.5) ** 2 + (z + 7) ** 2 <= 9) c++;
      }
      const q = c / M ** 3;
      total += 8 * q;
      variance += (64 * q * (1 - q)) / 16;
    }
    const p = total / V, uni = (V * V * p * (1 - p)) / 1008;
    expect(makePlan(problemOf(CFG0), 'komorki', N).used).toBe(1008);
    const ratio = uni / variance;
    expect(ratio).toBeGreaterThan(2.9);
    expect(ratio).toBeLessThan(3.2);
    const s = simulate(makeEnv(DEFAULT, {}), CFG0, 'komorki', N), u = simulate(makeEnv(DEFAULT, {}), CFG0, 'jednostajnie', 1008, { axisN: N });
    expect(((u.spread / s.spread) ** 2) / ratio).toBeGreaterThan(0.8);
    expect(((u.spread / s.spread) ** 2) / ratio).toBeLessThan(1.25);
  });
  it('pole widzenia 2,32% (całka po prostokącie)', () => {
    let sum = 0;
    const nx = 400, ny = 200;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x = -2 + (4 * (i + 0.5)) / nx, y = -1 + (2 * (j + 0.5)) / ny;
      sum += 5 / (x * x + y * y + 25) ** 1.5;
    }
    sum *= (4 / nx) * (2 / ny);
    expect(sum / (4 * Math.PI)).toBeCloseTo(0.0232, 4);
    expect(problemOf({ task: 'widzenie', r: 3, shift: 0 }).truth).toBeCloseTo(2.32, 2);
  });
});

describe('kroki', () => {
  it('oszacowanie z narysowanych punktów i wzory kroku 1 (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
      const hits = hitsInScene(views[1]), f = formulasAt(0, states, env);
      expect(f[0].result.value).toBeCloseTo((V * hits) / 1000, 9);
      expect(f[0].expr[2]).toMatchObject({ value: hits });
      const p = ballGrid(3) / V;
      expect(f[1].result.value).toBeCloseTo(V * Math.sqrt((p * (1 - p)) / 1000), 1);
      expect(plain(resolveText(lesson.steps[0].what, states[1], env))).toContain(`${fmtInt(hits)} punkt`);
    }
  });
  it('pokazane składniki dają pokazany wynik (ziarna 1–5, wszystkie ustawienia kroku 3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 5; seed++) {
      for (const m of WARSTWY) {
        const { states, env } = runSteps(lesson, seed, { warstwy: m }, ANSWERS);
        let found = 0;
        lesson.steps.forEach((step, k) => {
          for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${m}, ${step.id}`);
          found += expectArithmetic(plain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${m}, ${step.id}, co robimy`);
        });
        expect(found).toBeGreaterThan(5);
      }
    }
  });
  it('krok 2: liczba punktów z pokazanych liczb, odpowiedź zgodna z niezależnym rachunkiem', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = formulasAt(idx('dluzej'), states, env), p = ballGrid(3) / V;
    expect(f[1].result.value).toBe(POINTS_NEEDED);
    expect(Math.abs(POINTS_NEEDED - 4 * p * (1 - p) * V * V)).toBeLessThan(20);
    expect(f[0].result.value).toBe(0.5);
  });
  it('krok 3: stosunek wariancji dla trzech sposobów', () => {
    const want: Record<string, number> = { 'polowy-prop': 1.3047, 'polowy-opt': 2.6094, komorki: 3.045 };
    for (const m of WARSTWY) {
      const { states, env } = runSteps(lesson, DEFAULT, { warstwy: m }, ANSWERS);
      const f = formulasAt(idx('warstwy'), states, env), last = f[f.length - 1];
      expect(last.result.value, m).toBeGreaterThan(want[m] - 0.05);
      expect(last.result.value, m).toBeLessThan(want[m] + 0.05);
      const text = plain(resolveText(lesson.steps[idx('warstwy')].what, states[idx('warstwy') + 1], env));
      expect(text).toContain('Zachodnia nie zawiera kuli');
      if (m === 'komorki') expect(text).toContain('63 komórki');
    }
  });
  it('krok 4: prawda 4,408, korelacja i zysk z niezależnej całki, średnia pary', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), f = formulasAt(idx('pary'), states, env), ref = pairsRho();
    expect(f[0].result.value).toBeCloseTo(ref.truth, 3);
    expect(f[2].result.value).toBeCloseTo(ref.ratio, 2);
    const tA = (f[1].expr[1] as { value: number }).value, tB = (f[1].expr[3] as { value: number }).value;
    expect(f[1].result.value).toBeCloseTo((tA + tB) / 2, 9);
    expect(tA).toBeGreaterThan(tTunnel(1));
    expect(tB).toBeLessThan(tTunnel(0) + 1e-9);
    // pokazane ρ pozwala odtworzyć pokazany zysk do 2 miejsc
    const rhoShown = Number((f[2].expr[1] as { text: string }).text.replace('−', '-').replace(',', '.'));
    expect(1 / (1 + rhoShown)).toBeCloseTo(f[2].result.value, 2);
  });
  it('krok 5: oszacowanie ważone z narysowanych punktów, waga, zysk', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS), f = formulasAt(idx('wazone'), states, env);
    const hw = hitsInScene(views[idx('wazone') + 1]), w = 1 / (0.5 + (0.5 * V) / 27);
    expect(f[3].expr[2]).toMatchObject({ value: hw });
    expect(f[3].result.value).toBeCloseTo((V * hw * Math.round(w * 1e4) / 1e4) / 1000, 9);
    expect(f[2].result.value).toBeCloseTo(w, 9);
    expect(f[0].result.value * 1000 / V).toBeCloseTo(Math.round((f[0].result.value * 1000) / V), 6);
    expect(f[4].result.value).toBeCloseTo(10.0, 1);
  });
  it('krok 6: równoważne liczby punktów 383 i 328, tabela odpowiedzi', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS), f = formulasAt(idx('odpowiedz'), states, env);
    expect(f[0].result.value).toBe(383);
    expect(f[1].result.value).toBe(328);
    const table = views[6].overlays?.find((o) => o.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows.length : 0).toBe(5);
    if (table && table.kind === 'table') expect(table.rows.map((r) => r.cells[1].text)).toEqual(['383', '328', '44', '100', '488']);
  });
  it('przebieg domyślny: oszacowanie blisko prawdy, rozrzuty zgodne ze wzorami, strefa trafiona kilka razy', () => {
    const env = makeEnv(DEFAULT, {}), pr = problemOf(CFG0), se = (V * Math.sqrt(0.1893 * 0.8107)) / Math.sqrt(1000);
    const a = simulate(env, CFG0, 'jednostajnie', N), o = simulate(env, CFG0, 'polowy-opt', N);
    expect(Math.abs(a.first - pr.truth) / se).toBeLessThan(1.2);
    expect(a.spread / se).toBeGreaterThan(0.95);
    expect(a.spread / se).toBeLessThan(1.05);
    expect((a.spread / o.spread) ** 2).toBeGreaterThan(2.3);
    expect((a.spread / o.spread) ** 2).toBeLessThan(3.0);
    const ta = simulate(env, CFG_TUNNEL, 'jednostajnie', N), tp = simulate(env, CFG_TUNNEL, 'pary', N);
    expect((ta.spread / tp.spread) ** 2).toBeGreaterThan(19);
    expect((ta.spread / tp.spread) ** 2).toBeLessThan(26);
    const za = simulate(env, CFG_ZONE, 'jednostajnie', N), zw = simulate(env, CFG_ZONE, 'wazone', N);
    expect(za.pts.filter((_, i) => i % 4 === 3 && za.pts[i] > 0).length).toBeGreaterThanOrEqual(1);
    expect((za.spread / zw.spread) ** 2).toBeGreaterThan(8.5);
    expect((za.spread / zw.spread) ** 2).toBeLessThan(11.5);
  });
  it('zysk z powtórzeń zgadza się ze wzorem na ziarnach 1–6 (±20%)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const env = makeEnv(seed, {}), u = simulate(env, CFG0, 'jednostajnie', N);
      const ratio = (m: 'polowy-opt' | 'komorki'): number => (u.spread / simulate(env, CFG0, m, N).spread) ** 2;
      expect(ratio('polowy-opt') / 2.609, `ziarno ${seed}`).toBeGreaterThan(0.8);
      expect(ratio('polowy-opt') / 2.609, `ziarno ${seed}`).toBeLessThan(1.2);
      expect(ratio('komorki') / 3.045, `ziarno ${seed}`).toBeGreaterThan(0.8);
      expect(ratio('komorki') / 3.045, `ziarno ${seed}`).toBeLessThan(1.2);
      const ta = simulate(env, CFG_TUNNEL, 'jednostajnie', N), tp = simulate(env, CFG_TUNNEL, 'pary', N);
      expect((ta.spread / tp.spread) ** 2 / 22.48, `ziarno ${seed}`).toBeGreaterThan(0.8);
      expect((ta.spread / tp.spread) ** 2 / 22.48, `ziarno ${seed}`).toBeLessThan(1.2);
      const za = simulate(env, CFG_ZONE, 'jednostajnie', N), zw = simulate(env, CFG_ZONE, 'wazone', N);
      expect((za.spread / zw.spread) ** 2 / 10.0, `ziarno ${seed}`).toBeGreaterThan(0.8);
      expect((za.spread / zw.spread) ** 2 / 10.0, `ziarno ${seed}`).toBeLessThan(1.2);
    }
  });
});

describe('predykcje i zadania', () => {
  it('predykcja liczby punktów: skalowanie liniowe nigdy nie jest „blisko” ani „trafione”', () => {
    const p = lesson.steps[idx('dluzej')].predict as PredictTask, { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    for (const g of [12_000, 12_488, 12_500, 25_000, 1000, 0]) expect(pointsVerdict(g), String(g)).toBe('daleko');
    expect(pointsVerdict(POINTS_NEEDED)).toBe('trafione');
    expect(pointsVerdict(180_000)).toBe('trafione');
    expect(pointsVerdict(100_000)).toBe('blisko');
    const r = p.reveal(12_488, states[2], env);
    expect(r.verdict).toBe('daleko');
    expect(plain(String(r.comment))).toContain('skalowanie liniowe');
    expect(p.reveal(156_000, states[2], env).verdict).toBe('trafione');
  });
  it('zadanie 1: 2,61 (też zaokrąglone), pomyłki rozpoznane, bez zdradzania wyniku', () => {
    const z1 = task('5.24-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(2.6094, 3);
    for (const ok of ['2,61', '2,6', '2.61', '2,65']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
    for (const bad of ['2', '1,3', '1,30', '0,38', '0,65', '5']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
    for (const m of z1.mistakes ?? []) expect(m.message).not.toContain('2,61');
    const g = gradeTask(z1, '2');
    expect(g.details.map(plain).join(' ')).toContain('połowy Areny');
    expect(g.details.map(plain).join(' ')).not.toContain('2,61');
  });
  it('zadanie 2: ocena predykcji par (2 i 22 zawsze „daleko”)', () => {
    for (const g of [2, 22, 22.48, 1, 10]) expect(pairsVerdict(g), String(g)).toBe('daleko');
    expect(pairsVerdict(4.7)).toBe('trafione');
    expect(pairsVerdict(5.5)).toBe('blisko');
    const z2 = task('5.24-z2') as PredictTask;
    expect(z2.reveal(22, undefined, makeEnv(DEFAULT, {})).comment).toContain('wariancji');
    expect(plain(String(z2.reveal(2, undefined, makeEnv(DEFAULT, {})).comment))).toContain('Dwa razy');
  });
  it('zadanie 4: błędne fragmenty to 2 i 4, objętość mniejszej kuli 58,64', () => {
    const z4 = task('5.24-z4') as FindErrorTask;
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(z4.segments[2].text).toContain('58,64');
    expect(z4.segments[3].text).toContain('95,43');
    expect(gradeTask(z4, ['s2', 's4']).correct).toBe(true);
    expect(gradeTask(z4, ['s2']).correct).toBe(false);
  });
});

describe('piaskownica i pułapki', () => {
  it('domyślne ustawienia piaskownicy dają liczby z kroku 1', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), f = formulasAt(0, states, env);
    const e = makeEnv(DEFAULT, {}), d = lesson.sandbox.init(e), r = lesson.sandbox.readouts!(d, e);
    expect(r[0].text).toBe(`${f[0].result.text} m³`);
    expect(r[3].label).toContain(fmtInt(1000));
    expect(r[4].text).toMatch(/raza$/);
  });
  it('losowanie ważone ze 100% punktów w sześcianie i strefą wystającą: wynik przesunięty o −0,5 m³, mały rozrzut', () => {
    const e = makeEnv(DEFAULT, { zadanie: 'strefa', sposob: 'wazone', udzial: 1, przesuniecie: 1.5 }), d = lesson.sandbox.init(e) as { sim: { mean: number; spread: number } };
    expect(d.sim.mean - 1).toBeGreaterThan(-0.55);
    expect(d.sim.mean - 1).toBeLessThan(-0.45);
    expect(d.sim.spread).toBeLessThan(0.2);
    const half = lesson.sandbox.init(makeEnv(DEFAULT, { zadanie: 'strefa', sposob: 'wazone', udzial: 0.5, przesuniecie: 1.5 })) as { sim: { mean: number; spread: number } };
    expect(Math.abs(half.sim.mean - 1)).toBeLessThan(0.08);
    expect(half.sim.spread).toBeGreaterThan(d.sim.spread);
  });
  it('podpisy w kadrze: kroki (3 ziarna × 3 sposoby warstw), piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const m of WARSTWY) runSteps(lesson, seed, { warstwy: m }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${m}/${i}`)).toEqual([]));
    const cases: Array<Record<string, number | string>> = [{}, { n: 100 }, { n: 100000 }, { zadanie: 'czas', sposob: 'pary' }, { zadanie: 'strefa', sposob: 'wazone', przesuniecie: 3 }, { zadanie: 'widzenie', sposob: 'polowy-opt' },
      { sposob: 'komorki', komorka: 0.5 }, { sposob: 'komorki', komorka: 7 }, { sposob: 'polowy-prop', r: 5 }, { sposob: 'wazone', udzial: 0 }, { sposob: 'wazone', udzial: 1, r: 1 }];
    for (const c of cases) {
      const env = makeEnv(DEFAULT, c);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]);
    }
    const trapCases: Array<Record<string, number | string>> = [{}, { przesuniecie: 0 }, { przesuniecie: 3, widok: 'rozrzut' }, { wschod: 0.5 }, { wschod: 1 }];
    for (const trap of lesson.traps) for (const c of trapCases) {
      const env = makeEnv(DEFAULT, c);
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${JSON.stringify(c)}`)).toEqual([]);
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: { init: (e: never) => unknown; view: (s: never, e: never) => SceneSpec } }).demo;
      if (demo) { const env = makeEnv(DEFAULT, {}); expect(labelProblems(demo.view(demo.init(env as never) as never, env as never), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]); }
    }
  });
  it('pułapka 1: ważone 100% przy strefie wystającej jest przesunięte, ważone 50% nie; rozrzut maleje', () => {
    const demo = lesson.traps[0].demo!, e = makeEnv(DEFAULT, {}), d = demo.init(e) as { sims: Array<{ mean: number; spread: number }> };
    expect(Math.abs(d.sims[0].mean - 1)).toBeLessThan(0.15);
    expect(Math.abs(d.sims[1].mean - 1)).toBeLessThan(0.1);
    expect(d.sims[2].mean).toBeGreaterThan(0.4);
    expect(d.sims[2].mean).toBeLessThan(0.6);
    expect(d.sims[2].spread).toBeLessThan(d.sims[0].spread / 2);
    const body = plain(String(lesson.traps[0].body));
    expect(body).toContain('0,50 m³ zamiast 1,00 m³');
  });
  it('pułapka 2: bez wag udział ucieka przy 75% na wschodzie, z wagami nie; przy 50% oba przy prawdzie (ziarna 1–10)', () => {
    const demo = lesson.traps[1].demo!;
    for (let seed = 1; seed <= 10; seed++) {
      const a = demo.init(makeEnv(seed, { wschod: 0.75 })) as { naive: number; weighted: number }, b = demo.init(makeEnv(seed, { wschod: 0.5 })) as { naive: number; weighted: number };
      expect(Math.abs(a.naive - 0.284), `ziarno ${seed}`).toBeLessThan(0.05);
      expect(Math.abs(a.weighted - 0.1893), `ziarno ${seed}`).toBeLessThan(0.04);
      expect(Math.abs(b.naive - 0.1893), `ziarno ${seed}`).toBeLessThan(0.04);
      expect(a.naive - a.weighted).toBeGreaterThan(0.03);
    }
    expect(plain(String(lesson.traps[1].body))).toContain('75% × 37,87% = 28,40%');
  });
});

describe('teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const texts: string[] = [];
    for (const m of WARSTWY) {
      const { states, env } = runSteps(lesson, DEFAULT, { warstwy: m }, ANSWERS);
      texts.push(resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]));
    }
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
      if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
      if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((s) => s.why));
    }
    for (const t of lesson.traps) texts.push(t.claim, t.body, String(t.watch ?? ''));
    texts.push(String(lesson.sandbox.intro));
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('terminy nowej lekcji nie padają przed wprowadzeniem', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), what = (id: string): string => plain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const early = [resolveText(lesson.question, states[0], env), resolveText(lesson.steps[0].what, states[1], env), resolveText(lesson.steps[1].what, states[2], env), (lesson.steps[1].predict as PredictTask).prompt].map(plain).join(' ');
    for (const term of ['zmniejszanie rozrzutu', 'pary przeciwstawne', 'losowanie ważone', 'importance', 'antithetic']) expect(early.toLowerCase(), term).not.toContain(term);
    expect(what('warstwy')).toContain('zmniejszanie rozrzutu');
    expect(what('pary')).toContain('Pary przeciwstawne');
    expect(what('wazone')).toContain('Losowanie ważone');
  });
});

it('poprawki recenzji: odmiana, nawiasy, korelacja z 4 cyframi, punkt procentowy, porcje akcji', { timeout: LESSON_TEST_TIMEOUT }, async () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const sp = (t: string): string => t.replace(/[  ]/g, ' ');
  const what = (id: string): string => sp(plain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1] as never, env)));
  expect(what('odpowiedz')).toContain('dają ok. 383 punkty tylko');
  expect(what('odpowiedz')).toContain('półkuli zwróconej ku ekranowi (warstwy) daje tu 2,05 raza');
  expect(what('warstwy')).not.toContain('nie ma w niej czego losować');
  const labels = [idx('probkowanie'), idx('warstwy')].flatMap((k) => formulasAt(k, states, env)).flatMap((f) => f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label));
  expect(labels).toContain('(1 − udział)');
  expect(labels).not.toContain('1 − udział');
  const note = formulasAt(idx('dluzej'), states, env).map((f) => f.note ?? '').join(' ');
  expect(sp(note)).toContain('0,18934 × 0,81066 = 0,15349');
  const p = lesson.steps[idx('dluzej')].predict as PredictTask;
  expect(sp(p.hints[2])).toContain('(0,18934 × 0,81066 = 0,15349)');
  const z2 = task('5.24-z2') as PredictTask;
  expect(sp(z2.hints[2])).toContain('1 / (1 + (−0,9555)) = 22,5');
  expect(sp(plain(z2.explanation))).toContain('−0,96 dałoby już 25');
  expect(JSON.stringify(lesson.tasks)).not.toContain('tych wiedz');
  const { sandbox: sb, more, CHUNK_DRAWS } = await import('../../src/lessons/5.24/sandbox');
  const envS = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params!.map((q) => [q.id, q.default])), zadanie: 'widzenie', sposob: 'polowy-opt' } as never);
  const d0 = sb.init(envS);
  const ro = JSON.stringify(sb.readouts!(d0, envS));
  expect(ro).toContain('punktu procentowego');
  expect(ro).not.toContain('pkt proc.');
  const gen = more(d0, envS);
  let r = gen.next(), last = d0, n = 0;
  while (!r.done) { expect(r.value.reps).toBeGreaterThanOrEqual(d0.reps); last = r.value; r = gen.next(); n++; }
  last = r.value;
  expect(n).toBeGreaterThan(1);
  expect(last.reps).toBe(d0.cap);
  expect(Math.floor(CHUNK_DRAWS / (d0.plan.used * 2))).toBeGreaterThan(0);
  const ref = simulate(envS, d0.cfg, d0.method, d0.plan.used, { cell: d0.cell, share: d0.share, reps: d0.cap, axisN: d0.plan.used });
  expect(last.sim.spread).toBe(ref.spread);
  expect(last.sim.counts).toEqual(ref.counts);
});
