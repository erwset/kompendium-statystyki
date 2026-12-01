/**
 * Lekcja 9.5 „Który punkt trzyma cały wniosek?” (Diagnostyka) — testy szczegółowe.
 * Liczby ze specyfikacji przeliczone własnymi pętlami (bez model.ts) i w Pythonie (stałe p), działania w tekstach,
 * twierdzenia losowe na ziarnach 1–20, przebieg domyślny, zadania, animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtFixed } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_INFLUENCE, type State } from '../../src/lessons/9.5/lesson';
import { SIM_RUNS, type SandboxState } from '../../src/lessons/9.5/sandbox';
import { ANSCOMBE_QUARTET } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_INFLUENCE]: 'A' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const avg = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const norm = (s: string): string => s.replace(/[   ]/g, ' ');
const what = (id: string, seed: number, params: Record<string, unknown> = {}): string => {
  const { states, env } = runSteps(lesson, seed, params as never, ANSWERS), k = idx(id);
  return norm(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)));
};

/** Prosta najmniejszych kwadratów, dźwignie, odległości Cooka i błędy standardowe — własne pętle. */
function ols(x: readonly number[], y: readonly number[]) {
  const n = x.length, mx = avg(x), my = avg(y);
  let sxy = 0, sxx = 0, tss = 0;
  x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; tss += (y[i] - my) ** 2; });
  const b = sxy / sxx, a = my - b * mx, res = y.map((v, i) => v - a - b * x[i]);
  const rss = res.reduce((s, r) => s + r * r, 0), s2 = rss / (n - 2);
  const h = x.map((v) => 1 / n + (v - mx) ** 2 / sxx);
  const cook = res.map((e, i) => (e * e) / (2 * s2) * h[i] / (1 - h[i]) ** 2);
  const meat = x.reduce((s, v, i) => s + (v - mx) ** 2 * (res[i] / (1 - h[i])) ** 2, 0);
  return { n, a, b, res, h, cook, mx, sxx, r2: 1 - rss / tss, se: Math.sqrt(s2 / sxx), seHc3: Math.sqrt(meat) / sxx };
}
const BX = [3.0, 3.4, 3.8, 4.0, 4.3, 4.6, 4.9, 5.0, 5.2, 5.5, 5.8, 6.1, 6.4, 6.8, 7.0];
const BY = [21.1, 24.5, 23.0, 23.8, 25.8, 22.2, 22.5, 23.3, 20.2, 23.5, 21.5, 24.9, 24.1, 22.7, 21.9];
const X17 = [...BX, 16, 5.0], Y17 = [...BY, 33, 30], A = 15, B = 16;
const without = (i: number) => ols(X17.filter((_, j) => j !== i), Y17.filter((_, j) => j !== i));
// Python (scipy.stats.linregress) — wartości p; nie liczymy rozkładu t drugi raz w teście
const P_FULL = 0.004526, P_WITHOUT_A = 0.858254, P_WITHOUT_B = 0.00035589, P_REST_MAX = 0.008649;

describe('liczby ze specyfikacji (17 sesji)', () => {
  const f = ols(X17, Y17);
  it('prosta, R², dźwignie, reszty, odległości Cooka', () => {
    expect(f.b).toBeCloseTo(0.72185, 4); expect(f.se).toBeCloseTo(0.21647, 4); expect(f.r2).toBeCloseTo(0.4257, 3);
    expect(f.mx).toBeCloseTo(5.6941, 3); expect(f.sxx).toBeCloseTo(133.81, 2);
    expect(f.h[A]).toBeCloseTo(0.85257, 4); expect(f.h[B]).toBeCloseTo(0.06242, 4);
    expect(f.h.reduce((a, b) => a + b, 0)).toBeCloseTo(2, 9);
    expect(f.res[B]).toBeCloseTo(6.501, 3); expect(f.res[A]).toBeCloseTo(1.5607, 3);
    expect(Math.max(...f.res.map(Math.abs))).toBeCloseTo(f.res[B], 9);
    expect(f.cook[A]).toBeCloseTo(7.619, 2); expect(f.cook[B]).toBeCloseTo(0.2393, 3);
    expect(Math.max(...f.cook.filter((_, i) => i !== A && i !== B))).toBeLessThan(0.07);
  });
  it('usuwanie po jednym: bez A −0,09, bez B 0,76, bez innych 0,70–0,76', () => {
    expect(without(A).b).toBeCloseTo(-0.0935, 3); expect(without(B).b).toBeCloseTo(0.7583, 3);
    X17.forEach((_, i) => { if (i !== A && i !== B) { expect(without(i).b).toBeGreaterThan(0.695); expect(without(i).b).toBeLessThan(0.765); } });
  });
  it('kroki pokazują te liczby (dźwignia, wpływ, Cook)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const [lA, lB] = formulasAt(idx('dzwignia'), states, env), [cA, cB] = formulasAt(idx('wplyw'), states, env);
    expect(lA.result.value).toBeCloseTo(f.h[A], 9); expect(lB.result.value).toBeCloseTo(f.h[B], 9);
    expect(lA.result.text).toBe('0,853'); expect(lB.result.text).toBe('0,062');
    expect(formulaText(lA)).toContain('133,8');
    expect(cA.result.text).toBe('7,62'); expect(cB.result.text).toBe('0,24');
    expect(cA.result.value).toBeCloseTo(f.cook[A], 6);
    const w = what('wplyw', DEFAULT);
    for (const s of ['−0,09', '0,76', '7,62', '0,24', '0,0086']) expect(w, s).toContain(s);
    expect(P_REST_MAX).toBeLessThan(0.05); expect(P_WITHOUT_A).toBeGreaterThan(0.05);
    const q = norm(richToPlain(resolveText(lesson.question, states[0], env)));
    for (const s of ['p = 0,0045', '+0,72', '1 600', '300–700', '30 ms']) expect(q, s).toContain(s);
    expect(P_FULL).toBeLessThan(0.005); expect(P_WITHOUT_B).toBeLessThan(P_FULL);
  });
  it('czwórka Anscombe’a: ta sama prosta 13,0 + 0,50 × x i R² 0,67', () => {
    for (const q of ANSCOMBE_QUARTET) {
      const g = ols(q.x, q.y.map((v) => v + 10));
      expect(g.a).toBeCloseTo(13.0, 1); expect(g.b).toBeCloseTo(0.5, 2); expect(g.r2).toBeCloseTo(0.67, 2);
    }
    const s = what('anscombe', DEFAULT);
    expect(s).toContain('13,0 + 0,50 × obiekty'); expect(s).toContain('0,67');
  });
  it('B jest odstająca, A wpływowa: największa reszta nie jest największym wpływem', () => {
    const shift = (i: number) => Math.abs(without(i).b - f.b);
    expect(shift(A)).toBeGreaterThan(0.8); expect(shift(B)).toBeLessThan(0.05);
    const p = lesson.steps[idx('wplyw')].predict as PredictTask, { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[idx('wplyw') + 1];
    expect(p.reveal('A', st, env).verdict).toBe('trafione');
    expect(p.reveal('B', st, env).verdict).toBe('daleko');
    expect(p.reveal('rowno', st, env).verdict).toBe('daleko');
  });
});

describe('lejek (krok 4)', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–20, oba podziały)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const rowny of [false, true]) for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, { rowny }, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(0);
    }
  });
  it('błędy standardowe przeliczone inną drogą, zdanie o wyniku zgodne z p, kształt lejka (ziarna 1–20)', () => {
    for (const rowny of [false, true]) for (let seed = 1; seed <= 20; seed++) {
      const { states } = runSteps(lesson, seed, { rowny }, ANSWERS), d = states[idx('lejek') + 1].funnel!;
      expect(d.x.length).toBe(40);
      const g = ols(d.x, d.y), text = what('lejek', seed, { rowny });
      expect(text).toContain(`zwykły błąd standardowy ${fmtFixed(g.se, 3)}`);
      expect(text).toContain(`${fmtFixed(g.seHc3, 3)} i p`);
      const lo = g.res.filter((_, i) => d.x[i] < 5).map(Math.abs), hi = g.res.filter((_, i) => d.x[i] >= 5).map(Math.abs);
      expect(avg(hi)).toBeGreaterThan(avg(lo));
      const sig = (se: number) => Math.abs(g.b / se) > 2.024; // t krytyczne dla 38 stopni swobody
      const said = (s: string) => text.includes(s);
      if (sig(g.se) && !sig(g.seHc3)) expect(said('Zwykły błąd ogłosiłby')).toBe(true);
      if (sig(g.se) && sig(g.seHc3)) expect(said('oba błędy ogłaszają')).toBe(true);
      if (!sig(g.se) && !sig(g.seHc3)) expect(said('żaden błąd nie ogłasza')).toBe(true);
      if (!sig(g.se) && sig(g.seHc3)) expect(said('tylko błąd odporny ogłasza')).toBe(true);
    }
  });
  it('przebieg domyślny: zwykły błąd ogłasza związek, odporny nie; liczby offline 21% / 8% (9% / 6% przy równym podziale)', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), d = states[idx('lejek') + 1].funnel!, g = ols(d.x, d.y);
    expect(Math.abs(g.b / g.se)).toBeGreaterThan(2.024); expect(Math.abs(g.b / g.seHc3)).toBeLessThan(2.024);
    const t = what('lejek', DEFAULT);
    expect(t).toContain('21%'); expect(t).toContain('8%'); expect(t).toContain('10 000');
    const e = what('lejek', DEFAULT, { rowny: true });
    expect(e).toContain('9%'); expect(e).toContain('6%'); expect(e).toContain('50%');
  });
});

describe('współliniowość (krok 5)', () => {
  it('korelacja 0,98 w każdej próbie, czynnik inflacji 1 / (1 − 0,98²), bootstrap: suma węższa niż współczynniki (ziarna 1–20)', () => {
    const vif = 1 / (1 - 0.98 ** 2);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS), k = idx('wspolliniowosc'), s = states[k + 1];
      const c = s.coll!, rx = avg(c.x1.map((v, i) => (v - avg(c.x1)) * (c.x2[i] - avg(c.x2)))) / Math.sqrt(avg(c.x1.map((v) => (v - avg(c.x1)) ** 2)) * avg(c.x2.map((v) => (v - avg(c.x2)) ** 2)));
      expect(rx).toBeCloseTo(0.98, 6);
      expect(formulasAt(k, states, env)[0].result.value).toBeCloseTo(vif, 5);
      expect(formulasAt(k, states, env)[0].result.text).toBe('25,3');
      const w = (v: number[]): number => Math.max(...v) - Math.min(...v), bs = s.boots!;
      expect(bs.length).toBe(20);
      expect(w(bs.map((b) => b.b1 + b.b2))).toBeLessThan(Math.min(w(bs.map((b) => b.b1)), w(bs.map((b) => b.b2))));
    }
  });
  it('przebieg domyślny: oba współczynniki skaczą przez zero i nie są istotne, suma prawie stała', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), s = states[idx('wspolliniowosc') + 1], bs = s.boots!;
    const r = (f: (b: { b1: number; b2: number }) => number): [number, number] => [Math.min(...bs.map(f)), Math.max(...bs.map(f))];
    const r1 = r((b) => b.b1), r2 = r((b) => b.b2), rs = r((b) => b.b1 + b.b2);
    expect(r1[0]).toBeLessThan(0); expect(r1[1] - r1[0]).toBeGreaterThan(2);
    expect(r2[0]).toBeLessThan(0); expect(r2[1] - r2[0]).toBeGreaterThan(2);
    expect(rs[1] - rs[0]).toBeLessThan(0.5);
    const t = what('wspolliniowosc', DEFAULT);
    expect(t).toContain('25,3'); expect(t).toContain('5 razy');
  });
});

describe('piaskownica', () => {
  const sb = lesson.sandbox as Demo<SandboxState>;
  const run = (params: Record<string, unknown>, seed = DEFAULT) => { const env = makeEnv(seed, { ...defaultParams(sb.params), ...params } as never); const st = sb.init(env); return { env, st, readouts: sb.readouts!(st, env), plain: richToPlain(sb.readouts!(st, env).map((o) => `${o.label}: ${o.text}`).join('\n')) }; };
  it('ustawienia domyślne dają te same liczby co kroki', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const lej = run({ zestaw: 'lejek' }).st, col = run({ zestaw: 'wspol' }).st;
    expect(lej.kind === 'lejek' && lej.d).toEqual(states[idx('lejek') + 1].funnel);
    expect(col.kind === 'wspol' && col.c).toEqual(states[idx('wspolliniowosc') + 1].coll);
    expect(col.kind === 'wspol' && col.boots).toEqual(states[idx('wspolliniowosc') + 1].boots);
    const base = run({}).plain;
    expect(base).toContain('nachylenie: 0,72'); expect(base).toContain('wartość p: 0,0045'); expect(base).toContain('dźwignia sesji A: 0,853');
    expect(base).toContain('nachylenie bez sesji A: −0,09');
    const b = run({ sesja: 17 }).plain;
    expect(b).toContain('dźwignia sesji B: 0,062'); expect(b).toContain('nachylenie bez sesji B: 0,76'); expect(b).toContain('odległość Cooka sesji B: 0,24');
  });
  it('usuwanie: bez A nachylenie −0,09 i p 0,86; zbyt wiele usunięć jest opisane', () => {
    const a = run({ u15: true }).plain;
    expect(a).toContain('nachylenie: −0,09'); expect(a).toContain('wartość p: 0,86');
    const all = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`u${i}`, true]));
    const t = run(all);
    expect(t.plain).toContain('nie usunięto'); expect(t.st.kind === 'sesje' && t.st.used.length).toBe(13);
  });
  it('akcja „1 000 symulacji”: odsetki fałszywych alarmów (3 ziarna), zwykły błąd wyraźnie wyżej niż HC3', () => {
    for (const [seed, rowny] of [[DEFAULT, false], [2, false], [12345, false], [DEFAULT, true]] as const) {
      const env = makeEnv(seed, { ...defaultParams(sb.params), zestaw: 'lejek', rowny }), start = sb.init(env), gen = sb.actions![0].run(start, env);
      let step = gen.next(), n = 0;
      while (!step.done) { n++; step = gen.next(); }
      const sims = (step.value as SandboxState).sims!;
      expect(n).toBe(10); expect(sims.runs).toBe(SIM_RUNS);
      const o = sims.ordinary / SIM_RUNS, h = sims.hc3 / SIM_RUNS;
      if (rowny) { expect(o).toBeGreaterThan(0.05); expect(o).toBeLessThan(0.14); expect(h).toBeGreaterThan(0.02); expect(h).toBeLessThan(0.1); }
      else { expect(o).toBeGreaterThan(0.17); expect(o).toBeLessThan(0.25); expect(h).toBeGreaterThan(0.055); expect(h).toBeLessThan(0.11); }
      expect(o).toBeGreaterThan(h);
    }
  });
});

describe('pułapki', () => {
  it('1: usuwanie największych reszt — nachylenie rośnie, p maleje, A zostaje', () => {
    let x = [...X17], y = [...Y17], keep = X17.map((_, i) => i), prev = ols(x, y);
    for (let k = 1; k <= 3; k++) {
      const j = prev.res.reduce((best, r, i) => (Math.abs(r) > Math.abs(prev.res[best]) ? i : best), 0);
      expect(keep[j]).not.toBe(A);
      keep = keep.filter((_, i) => i !== j); x = x.filter((_, i) => i !== j); y = y.filter((_, i) => i !== j);
      const cur = ols(x, y);
      expect(cur.b).toBeGreaterThan(prev.b); expect(Math.abs(cur.b / cur.se)).toBeGreaterThan(Math.abs(prev.b / prev.se));
      if (k === 1) { expect(keep).not.toContain(B); expect(cur.b).toBeCloseTo(0.758, 3); }
      prev = cur;
    }
    expect(prev.b).toBeCloseTo(0.858, 3);
    const t = lesson.traps[0], body = t.body as string;
    for (const s of ['0,72 do 0,76', '0,80', '0,86', '0,0045', '0,0004', '0,0001', '< 0,0001']) expect(body, s).toContain(s);
  });
  it('2: błąd odporny większy, ale reszty na skrajach zostają (przeliczone własnymi pętlami)', () => {
    const av = Array.from({ length: 20 }, (_, i) => 5 + 3 * i);
    const ms = [9.4, 10.3, 11.2, 11.3, 11.0, 11.7, 12.3, 13.3, 13.7, 13.5, 14.4, 15.4, 16.4, 17.7, 17.9, 20.0, 21.5, 22.8, 23.7, 26.4];
    const g = ols(av, ms);
    expect(g.se).toBeCloseTo(0.017562, 5); expect(g.seHc3).toBeCloseTo(0.023943, 5);
    expect(g.res[0]).toBeGreaterThan(1); expect(g.res[19]).toBeGreaterThan(1);
    const body = lesson.traps[1].body as string;
    for (const s of [fmtFixed(g.res[0], 2), fmtFixed(g.res[19], 2), '0,0176', '0,0239', '1,36 raza']) expect(body, s).toContain(s);
  });
});

describe('zadania', () => {
  it('z1: tylko usunięcie A zmienia wniosek; statusy', () => {
    const z1 = task('9.5-z1') as ManipulationTask, env0 = (p: Record<string, unknown>) => makeEnv(DEFAULT, { ...defaultParams(z1.demo.params), ...p } as never);
    const status = (p: Record<string, unknown>) => { const e = env0(p), r = z1.check(z1.demo.init(e), e); return { ok: r.ok, text: richToPlain(r.status) }; };
    for (let i = 0; i < 17; i++) expect(status({ [`u${i}`]: true }).ok, `sesja ${i}`).toBe(i === A);
    expect(status({}).ok).toBe(false);
    expect(status({ u15: true, u16: true }).ok).toBe(false);
    expect(status({ u15: true }).text).toBe('usunięto: A, nachylenie −0,09, p = 0,86. Wniosek się zmienił: p przekracza 0,05.');
    expect(status({ u16: true }).text).toBe('usunięto: B, nachylenie 0,76, p = 0,0004 — wniosek nawet się wzmocnił; ta sesja wygląda dziwnie, ale nie trzyma prostej.');
    expect(status({ u0: true }).text).toContain('wniosek stoi');
    expect(status({ u15: true, u0: true }).text).toContain('wymaga dokładnie jednej');
  });
  it('z2: dźwignia sesji z 900 obiektami, pomyłki rozpoznane, zaokrąglony wpis przyjęty', () => {
    const z2 = task('9.5-z2') as NumericTask, h = 1 / 17 + (9 - 5.694117647) ** 2 / 133.8094118;
    expect(h).toBeCloseTo(0.14050, 4); expect(z2.answer).toBeCloseTo(h, 9);
    for (const v of ['0,1405', '0,14', '0,141', '0,140']) expect(gradeTask(z2, v).correct, v).toBe(true);
    for (const v of ['0,082', '0,059', '0,2', '0,06']) expect(gradeTask(z2, v).correct, v).toBe(false);
    expect(gradeTask(z2, '0,082').details.map(richToPlain).join(' ')).toContain('drugi składnik');
    expect(gradeTask(z2, '0,059').details.map(richToPlain).join(' ')).toContain('1 / liczba sesji');
    for (const m of z2.mistakes!) expect(Math.abs(m.value - z2.answer)).toBeGreaterThan(z2.tolerance + (m.tolerance ?? z2.tolerance));
  });
  it('z3: dobór metody, pełna zgodność z kluczem', () => {
    const z3 = task('9.5-z3') as MethodTask;
    expect(Object.fromEntries(z3.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'odporne', b: 'pochodzenie', c: 'kolumny', d: 'krzywizna' });
    expect(gradeTask(z3, z3.samples.correct).correct).toBe(true);
    expect(gradeTask(z3, z3.samples.wrong).correct).toBe(false);
  });
});

it('podpisy w kadrze: kroki (3 ziarna, oba podziały), piaskownica, pułapki i sceny zadań na skrajach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const problems: string[] = [];
  for (const seed of [DEFAULT, 2, 12345]) for (const rowny of [false, true]) {
    runSteps(lesson, seed, { rowny }, ANSWERS).views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}/${rowny}`)));
  }
  const check = (d: Demo<any>, W: number, H: number, where: string, extra: Array<Record<string, unknown>> = [{}]): void => {
    for (const v of demoVariants(d)) for (const e of extra) {
      const env = makeEnv(DEFAULT, { ...v.params, ...e } as never);
      problems.push(...labelProblems(d.view(d.init(env), env), W, H, `${where} ${v.label} ${JSON.stringify(e)}`));
    }
  };
  const gone = (...ids: number[]): Record<string, boolean> => Object.fromEntries(ids.map((i) => [`u${i}`, true]));
  check(lesson.sandbox, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica', [
    {}, { zestaw: 'anscombe' }, { zestaw: 'anscombe', zbior: 'IV' }, { zestaw: 'lejek' }, { zestaw: 'lejek', sila: 0 }, { zestaw: 'lejek', rowny: true, blad: 'hc3' },
    { zestaw: 'wspol' }, { zestaw: 'wspol', korelacja: 0 }, { zestaw: 'wspol', korelacja: 0.99 },
    { ...gone(15) }, { ...gone(15, 16), ax: 3, ay: 15 }, { ax: 20, ay: 40, sesja: 16 }, { ...gone(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16) },
  ]);
  lesson.traps.forEach((t) => check(t.demo!, AREA.pulapki.W, AREA.pulapki.H, t.id));
  const z1 = task('9.5-z1') as ManipulationTask, z2 = task('9.5-z2') as NumericTask;
  check(z1.demo, AREA.zadania.W, AREA.zadania.H, 'z1', [{}, gone(15), gone(16), gone(15, 16, 0)]);
  check(z2.demo!, AREA.zadania.W, AREA.zadania.H, 'z2');
  const kinds = new Map<string, string>();
  for (const pr of problems) { const k = pr.replace(/^.*?: /, ''); if (!kinds.has(k)) kinds.set(k, pr.replace(/"u0":true.*?"u16":true/, 'wszystkie usunięte')); }
  expect([...kinds.values()].slice(0, 15)).toEqual([]);
});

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

it('odnośniki [[…]] trafiają w słownik, a nowe hasła mają tę lekcję', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('wplyw')].predict!;
  texts.push(p.prompt, p.explanation, ...p.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['dźwignia', 'punkt wpływowy', 'odległość Cooka', 'niestały rozrzut reszt', 'błędy odporne', 'współliniowość', 'czynnik inflacji wariancji']) expect(findTerm(id)?.lessons, id).toContain('9.5');
});

describe('poprawki po recenzji', () => {
  it('odmiana „setki” przy liczbach całkowitych i ułamkach', async () => {
    const { setki, dziesiatki } = await import('../../src/lessons/9.5/scene');
    expect(setki('1')).toBe('1 setka');
    expect(setki('3')).toBe('3 setki');
    expect(setki('8')).toBe('8 setek');
    expect(setki('12')).toBe('12 setek');
    expect(setki('22')).toBe('22 setki');
    expect(setki('5,69')).toBe('5,69 setki');
    expect(dziesiatki('4,25')).toBe('4,25 dziesiątki');
    expect(norm(what('dzwignia', DEFAULT))).toMatch(/\(\d,\d\d setki obiektów\)/);
    const ax = lesson.sandbox!.params.find((p) => p.id === 'ax') as { format: (v: number) => string };
    expect(ax.format(3)).toBe('3');
    expect(ax.format(3.5)).toBe('3,5');
  });
  it('zadanie 2: odpowiedź z trzema miejscami, jak każe treść', () => {
    const z2 = task('9.5-z2') as NumericTask;
    expect(z2.answerText).toBe(fmtFixed(z2.answer, 3));
  });
  it('krok 3: reszta standaryzowana objaśniona przed wzorem Cooka', () => {
    const t = norm(what('wplyw', DEFAULT));
    const def = t.indexOf('reszta podzielona przez typowy rozmiar reszty'), formula = t.indexOf('Odległość Cooka = (reszta standaryzowana)²');
    expect(def).toBeGreaterThan(-1);
    expect(formula).toBeGreaterThan(def);
  });
  it('teksty: bez wersalików, odsyłacze numerami, bez notatek autora w ściądze', () => {
    expect(JSON.stringify(lesson.sheet)).not.toContain('nie był tu uruchamiany');
    expect(JSON.stringify(lesson.traps)).not.toContain('Modele wielopoziomowe');
    expect(lesson.traps[1].watch).toContain('o ok. jedną trzecią');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), k = idx('dzwignia');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(why).toContain('ile wpływu sesja ma. Czy go używa');
  });
});
