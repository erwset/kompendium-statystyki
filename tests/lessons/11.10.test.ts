import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, MethodTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_WINDOW, type State } from '../../src/lessons/11.10/lesson';
import {
  ARENA, ARENA_T0, DEFAULT_WORLD, EFFECT, RESTART_FX, S, T0, TREND, W_GRID, Y, addEvents, derhythm, drawWorld, eventJump, meanFit, rdFit, simChunk, tempoOf,
} from '../../src/lessons/11.10/model';
import { sandbox, type SandboxState } from '../../src/lessons/11.10/sandbox';
import { discontinuityInTime } from '../../src/stats/causal';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_WINDOW]: -0.19 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const PARAMS: Params[] = [{}, { okno: 3 }, { okno: 7 }, { okno: 28 }, { cache: true }, { restart: true }, { cache: true, restart: true, okno: 3 }];
const whatOf = (id: string, params: Params = {}): string => {
  const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS), k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};

// ── niezależne przeliczenie: pętle po surowych dniach, bez funkcji z model.ts ──
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
function line(ys: number[], us: number[]): { at: number; slope: number; rss: number } {
  const ub = avg(us), yb = avg(ys);
  let suu = 0, suy = 0;
  us.forEach((u, i) => { suu += (u - ub) ** 2; suy += (u - ub) * (ys[i] - yb); });
  const slope = suy / suu, at = yb - slope * ub;
  return { at, slope, rss: ys.reduce((a, v, i) => a + (v - at - slope * us[i]) ** 2, 0) };
}
const dayRange = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, i) => a + i);
function jumpOf(y: readonly number[], w: number): { jump: number; pre: number; post: number; slopePre: number; slopePost: number } {
  const du = dayRange(-w, 0), dv = dayRange(0, w);
  const A = line(du.map((u) => y[T0 + u]), du), B = line(dv.map((u) => y[T0 + u]), dv);
  return { jump: B.at - A.at, pre: A.at, post: B.at, slopePre: A.slope, slopePost: B.slope };
}
const mean2 = (y: readonly number[], w: number): { pre: number; post: number } => ({ pre: avg(dayRange(T0 - w, T0).map((t) => y[t])), post: avg(dayRange(T0, T0 + w).map((t) => y[t])) });

describe('przeliczenie inną drogą', () => {
  it('średnie okien i różnice ze specyfikacji', () => {
    const want: Record<number, number> = { 28: 0.229, 21: 0.027, 14: -0.186, 7: -0.354, 3: -0.51 };
    for (const [w, diff] of Object.entries(want)) {
      const m = mean2(Y, Number(w));
      expect(m.post - m.pre).toBeCloseTo(diff, 3);
      expect(meanFit(Y, Number(w)).diff).toBeCloseTo(diff, 2);
    }
    expect(mean2(Y, 28).pre).toBeCloseTo(6.816, 3);
    expect(mean2(Y, 28).post).toBeCloseTo(7.045, 3);
    expect(mean2(Y, 3).pre).toBeCloseTo(7.127, 3);
    expect(mean2(Y, 3).post).toBeCloseTo(6.617, 3);
  });
  it('skok z prostych: ta sama liczba z trzech dróg (pętla, rdFit, discontinuityInTime) na siatce okien', () => {
    for (const w of W_GRID) {
      const own = jumpOf(Y, w), f = rdFit(Y, w), lib = discontinuityInTime(Y, T0, w);
      expect(f.jump).toBeCloseTo(own.jump, 9);
      expect(f.pre.slope).toBeCloseTo(own.slopePre, 9);
      expect(f.post.slope).toBeCloseTo(own.slopePost, 9);
      expect(lib.levelChange.estimate).toBeCloseTo(own.jump, 9);
      expect(lib.levelChange.standardError).toBeCloseTo(f.seRaw, 9);
      expect(lib.residualLag1).toBeCloseTo(f.r, 9);
      expect(lib.fit.dfResidual).toBe(f.df);
    }
  });
  it('liczby ze specyfikacji: skoki, przedziały, nachylenia, mnożnik', () => {
    const r = (w: number): ReturnType<typeof rdFit> => rdFit(Y, w);
    expect(r(28).jump).toBeCloseTo(-0.575, 2);
    expect(r(14).jump).toBeCloseTo(-0.589, 3);
    expect(r(7).jump).toBeCloseTo(-0.592, 3);
    expect(r(3).jump).toBeCloseTo(-0.545, 3);
    expect([r(28).lo, r(28).hi].map((v) => Math.round(v * 100) / 100)).toEqual([-0.77, -0.38]);
    expect([r(14).lo, r(14).hi].map((v) => Math.round(v * 100) / 100)).toEqual([-0.86, -0.32]);
    expect([r(7).lo, r(7).hi].map((v) => Math.round(v * 100) / 100)).toEqual([-0.81, -0.37]);
    expect([r(3).lo, r(3).hi].map((v) => Math.round(v * 100) / 100)).toEqual([-0.81, -0.28]);
    expect(r(28).r).toBeCloseTo(0.35, 2);
    expect(r(14).r).toBeCloseTo(0.21, 2);
    expect(r(3).tq).toBeCloseTo(4.303, 3);
    expect(r(3).corrected).toBe(false);
    expect(r(3).pre.slope).toBeCloseTo(0.085, 3);
    expect(r(3).post.slope).toBeCloseTo(-0.135, 3);
    expect(S(28).diff).toBe(0.23);
    expect(S(3).diff).toBe(-0.51);
    expect(S(14).diff).toBe(-0.19);
  });
  it('zjawisko przejściowe i restart: wpływ na skok bez szumu', () => {
    const noise0 = new Array<number>(70).fill(0);
    const bump = addEvents(noise0, { cache: true, restart: false }), restart = addEvents(noise0, { cache: false, restart: true });
    for (const [w, want] of [[3, 0.4], [7, 0.257], [14, 0.149], [28, 0.08]] as const) {
      expect(jumpOf(bump, w).jump).toBeCloseTo(want, 3);
      expect(eventJump({ cache: true, restart: false }, w)).toBeCloseTo(want, 2);
      expect(jumpOf(restart, w).jump).toBeCloseTo(RESTART_FX, 9);
    }
    // linia dodatku: skok z danych z przebudową = skok bez + dodatek (liniowość)
    for (const w of [3, 28]) expect(rdFit(addEvents(Y, { cache: true, restart: false }), w).jump).toBeCloseTo(rdFit(Y, w).jump + eventJump({ cache: true, restart: false }, w), 9);
  });
  it('pokazane liczby zgadzają się z dokładnymi (dla każdego okna 3–28)', () => {
    for (let w = 3; w <= 28; w++) {
      const s = S(w), m = meanFit(Y, w), f = rdFit(Y, w);
      expect(Math.abs(s.diff - m.diff)).toBeLessThan(0.0101);
      expect(Math.abs(s.jump - f.jump)).toBeLessThan(0.0101);
      expect(Math.abs(s.lo - f.lo)).toBeLessThan(0.0151);
      expect(Math.abs(s.hi - f.hi)).toBeLessThan(0.0151);
      expect(s.corrected).toBe(w >= 7 && f.r > 0);
    }
  });
  it('skok z prostych: przy KAŻDYM oknie od 7 do 28 dni między −0,64 a −0,45, przedział zawsze obejmuje prawdę; różnica średnich rośnie o ok. 0,03 na dzień okna', () => {
    let lo = Infinity, hi = -Infinity;
    for (let w = 7; w <= 28; w++) {
      const f = rdFit(Y, w), sh = S(w);
      expect(f.jump).toBeGreaterThan(-0.64);
      expect(f.jump).toBeLessThan(-0.45);
      expect(f.lo).toBeLessThan(EFFECT);
      expect(f.hi).toBeGreaterThan(EFFECT);
      expect(sh.lo).toBeLessThanOrEqual(EFFECT);
      expect(sh.hi).toBeGreaterThanOrEqual(EFFECT);
      lo = Math.min(lo, sh.jump); hi = Math.max(hi, sh.jump);
    }
    const fmt = (x: number): string => x.toFixed(2).replace('-', '−').replace('.', ',');
    for (const id of ['cena', 'odpowiedz']) expect(whatOf(id)).toContain(`między ${fmt(lo)} a ${fmt(hi)} s`);
    expect(lo).toBeLessThan(-0.61);   // poza siatką panelu (np. 24 dni) skok sięga niżej niż na siatce
    const slope = (meanFit(Y, 28).diff - meanFit(Y, 3).diff) / 25;
    expect(slope).toBeCloseTo(TREND, 2);
  });
  it('pułapka 1: odczyty skoku = liczby z treści; odchylenia dni zgodne z opisem', () => {
    const tr = lesson.traps.find((t) => t.id === 'im-blizej')!, d = tr.demo as Demo<unknown>;
    for (const cache of [false, true]) {
      const env = makeEnv(DEFAULT, { cache }), rd = d.readouts!(d.init(env), env);
      for (const r of rd.filter((x) => x.label.startsWith('skok z okna'))) expect(tr.body).toContain(r.text.replace(/^\+/, '').replace(' s', ''));
    }
    const watch = richToPlain(tr.watch!);
    expect(watch).toContain('z −0,42 na −0,02');
    expect(watch).toContain('z −0,64 na −0,44');
    const pre = rdFit(Y, 28).pre, dev = [0, 1, 2, 3].map((k) => Math.abs(Y[T0 + k] - (pre.at + pre.slope * k)));
    expect(dev[0]).toBeLessThan(Math.min(dev[1], dev[2], dev[3]));   // „nawet bez przebudowy dzień progu leży bliżej”
  });
  it('pułapka 2: reszta odchylenia to trend (−0,02 × okno) i szum', () => {
    const body = richToPlain(lesson.traps.find((t) => t.id === 'rytm-tygodnia')!.body);
    expect(body).toContain('−0,02 ms dziennie × szerokość okna: −0,06 ms przy 3 dniach, −0,14 ms przy 7');
    expect(body).not.toContain('reszta odchylenia od prawdy to szum dni');
  });
  it('pułapka 2: różnica 3 dni −2,80, po odjęciu rytmu −1,87, pełny tydzień −1,41', () => {
    const pre = avg([32, 33, 34].map((t) => ARENA[t])), post = avg([35, 36, 37].map((t) => ARENA[t]));
    expect(post).toBeCloseTo(17.9, 9);
    expect(pre).toBeCloseTo(20.7, 9);
    expect(post - pre).toBeCloseTo(-2.8, 9);
    const wp = [-0.4, -0.4, -0.4, -0.4, 0, 0.8, 0.8], flat = ARENA.map((v, t) => v - wp[t % 7]);
    expect(avg([35, 36, 37].map((t) => flat[t])) - avg([32, 33, 34].map((t) => flat[t]))).toBeCloseTo(-1.867, 3);
    expect(derhythm(ARENA)[36]).toBeCloseTo(flat[36], 12);
    expect(avg(dayRange(35, 42).map((t) => ARENA[t])) - avg(dayRange(28, 35).map((t) => ARENA[t]))).toBeCloseTo(-1.414, 3);
    expect(meanFit(ARENA, 3, ARENA_T0).diff).toBeCloseTo(-2.8, 9);
  });
});

describe('teksty kroków', () => {
  it('pokazane składniki dają pokazany wynik (ustawienia przełączników i okna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const params of PARAMS) {
      const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${JSON.stringify(params)}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${JSON.stringify(params)}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(8);
    }
  });
  it('każde okno 3–28: wzory i teksty kroków 2–4 zgodne', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let okno = 3; okno <= 28; okno++) {
      const { states, env } = runSteps(lesson, DEFAULT, { okno }, ANSWERS);
      for (const id of ['okno', 'proste', 'cena']) {
        const k = idx(id);
        for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `okno ${okno}, ${id}`);
        expectArithmetic(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)), `okno ${okno}, ${id}, co robimy`);
      }
    }
  });
  it('liczby ze specyfikacji w tekstach', () => {
    expect(whatOf('raporty')).toContain('7,045 − 6,816 = 0,23 s');
    expect(whatOf('raporty')).toContain('6,617 − 7,127 = −0,51 s');
    expect(whatOf('okno')).toContain('6,817 − 7,003 = −0,19 s');
    expect(whatOf('okno')).toContain('0,03 × 14 = 0,42 s');
    expect(whatOf('okno')).toContain('−0,60 + 0,42 = −0,18 s');
    expect(whatOf('okno', { okno: 3 })).toContain('0,03 × 3 = 0,09 s');
    expect(whatOf('proste')).toContain('= −0,59 s');
    expect(whatOf('cena')).toContain('mnożnik 4,303');
    expect(whatOf('cena')).toContain('2 stopnie swobody (6 − 4 = 2)');
    expect(whatOf('cena')).toContain('+0,085');
    expect(whatOf('cena')).toContain('−0,135');
    expect(whatOf('zagrozenia')).toContain('+ 0,40 =');
    expect(whatOf('zagrozenia')).toContain('− 0,30 =');
    expect(whatOf('odpowiedz')).toContain('0,03 × 28 = 0,84 s');
    expect(whatOf('odpowiedz')).toContain('−0,60 + 0,84 = 0,24 s');
    expect(whatOf('odpowiedz')).toContain('0,03 × 3 = 0,09 s');
  });
  it('przykładowy dzień w kroku 3: działanie z pokazanych liczb przy wielu ziarnach', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const { states, env } = runSteps(lesson, seed, { okno: 3 + (seed % 26) }, ANSWERS), k = idx('proste');
      const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
      expect(expectArithmetic(text, `ziarno ${seed}`)).toBeGreaterThanOrEqual(2);
      expect(text).toContain('Na przykład w dniu');
      seen.add(text.match(/Na przykład w dniu (\d+)/)![1]);
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });
  it('tytuł i pytanie lekcji', () => {
    expect(lesson.title).toBe('Cztery tygodnie po: gorzej. Trzy dni po: lepiej. Któremu oknu wierzyć?');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    for (const part of ['4 tygodnie przed z 4 tygodniami po', '6,816 → 7,045 s', 'o 0,23 s', '3 dni przed z 3 dniami po', '7,127 → 6,617 s', 'o 0,51 s']) expect(q).toContain(part);
  });
  it('terminy: „nieciągłość w czasie” nie pada przed krokiem 3', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const early = [lesson.title, resolveText(lesson.question, states[0], env), ...lesson.steps.slice(0, idx('proste')).flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const p of lesson.steps.slice(0, idx('proste'))) if (p.predict) early.push(p.predict.prompt, ...p.predict.hints);
    for (const t of early) expect(t.toLowerCase()).not.toContain('nieciągłość');
  });
  it('predykcja okna: trafiona prawda, nazwane pomyłki zawsze daleko', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), p = lesson.steps[idx('okno')].predict as PredictTask, st = states[idx('okno')];
    expect(p.reveal(-0.19, st, env).verdict).toBe('trafione');
    expect(p.reveal(-0.1, st, env).verdict).toBe('trafione');
    expect(p.reveal(-0.35, st, env).verdict).toBe('blisko');
    for (const g of [-0.6, -0.5, 0.23, 0.2, -0.51]) expect(p.reveal(g, st, env).verdict, String(g)).toBe('daleko');
    expect(p.samples).toEqual({ correct: -0.19, wrong: -0.6 });
  });
});

describe('zadania', () => {
  it('zadanie 1: klucz, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z1 = task('11.10-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(0.02 * 21 - 0.3, 12);
    expect(gradeTask(z1, '0,12 s').correct).toBe(true);
    expect(gradeTask(z1, '0.12').correct).toBe(true);
    for (const w of ['-0,72', '-0,09', '-0,3', '0,42']) expect(gradeTask(z1, w).correct, w).toBe(false);
  });
  it('zadanie 2: restart serwera; −0,60 zawsze daleko, −0,90 trafione, szum dni w granicach', () => {
    const z2 = task('11.10-z2') as PredictTask, d = z2.demo as Demo<{ y: number[] }>, env = makeEnv(DEFAULT, {});
    const st = d.init(env);
    expect(z2.reveal(-0.9, st, env).verdict).toBe('trafione');
    expect(z2.reveal(-0.75, st, env).verdict).toBe('trafione');
    expect(z2.reveal(-1.1, st, env).verdict).toBe('blisko');
    expect(z2.reveal(-1.4, st, env).verdict).toBe('daleko');
    for (const g of [-0.6, -0.7, -0.5, 0]) expect(z2.reveal(g, st, env).verdict, String(g)).toBe('daleko');
    for (let seed = 1; seed <= 20; seed++) {
      const e = makeEnv(seed, {});
      expect(Math.abs(rdFit(d.init(e).y, 7).jump - (EFFECT + RESTART_FX))).toBeLessThan(0.8);
    }
  });
  it('zadanie 3: jedna poprawna opcja w każdym scenariuszu', () => {
    const z3 = task('11.10-z3') as MethodTask;
    expect(z3.scenarios.map((s) => s.correct)).toEqual(['wystarczy', 'zawiedzie', 'zawiedzie', 'zawiedzie']);
  });
});

describe('przebieg domyślny (ziarno domyślne)', () => {
  it('zadanie 2: skok z sceny blisko rachunku; piaskownica: skok blisko prawdy, różnica średnich blisko −0,18', () => {
    const env = makeEnv(DEFAULT, {});
    const t = (task('11.10-z2') as PredictTask).demo as Demo<{ y: number[] }>;
    expect(Math.abs(rdFit(t.init(env).y, 7).jump - (EFFECT + RESTART_FX))).toBeLessThan(0.1);
    const s = sandbox.init(env);
    expect(Math.abs(s.rf.jump - EFFECT)).toBeLessThan(0.1);
    expect(Math.abs(s.mf.diff - (EFFECT + TREND * 14))).toBeLessThan(0.1);
  });
});

describe('piaskownica i symulacje', () => {
  const stateOf = (params: Params, seed = DEFAULT): SandboxState => sandbox.init(makeEnv(seed, params));
  it('ustawienia domyślne: skok z prostych blisko prawdy na 20 ziarnach, różnica średnich obciążona', () => {
    let near = 0, diffBias = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = stateOf({}, seed);
      if (Math.abs(s.rf.jump - EFFECT) < 0.3) near++;
      diffBias += s.mf.diff - EFFECT;
    }
    expect(near).toBeGreaterThanOrEqual(18);
    expect(diffBias / 20).toBeGreaterThan(0.25);       // okno 14 dni: 0,03 × 14 = 0,42 minus szum
    expect(diffBias / 20).toBeLessThan(0.6);
  });
  it('przesunięcie od trendu = tempo × okno także przy zakrzywieniu (szereg bez szumu)', () => {
    const env = makeEnv(DEFAULT, {});
    for (const curv of [0, 0.001, 0.002]) for (const trend of [0.03, -0.02]) for (const w of [3, 14, 28]) {
      const cfg = { ...DEFAULT_WORLD, sd: 0, trend, curv, effect: 0 };
      const y = drawWorld(cfg, env.rng(5));
      const m = mean2(y, w);
      expect(m.post - m.pre).toBeCloseTo(tempoOf(cfg) * w, 9);
    }
  });
  it('zdarzenia: restart i przebudowa dokładają dokładnie tyle, ile mówi opis', () => {
    const base = drawWorld({ ...DEFAULT_WORLD, sd: 0 }, makeEnv(DEFAULT, {}).rng(5));
    const ev = drawWorld({ ...DEFAULT_WORLD, sd: 0, cache: true, restart: true }, makeEnv(DEFAULT, {}).rng(5));
    ev.forEach((v, t) => expect(v - base[t]).toBeCloseTo(t < T0 ? 0 : RESTART_FX + (t === T0 ? 0.4 : t === T0 + 1 ? 0.2 : 0), 9));
  });
  it('100 szeregów: wąskie okno — większy rozrzut, szerokie okno — różnica średnich obciążona, proste nie', () => {
    const env = makeEnv(DEFAULT, {}), s = stateOf({});
    const gen = sandbox.actions![0].run(s, env);
    let steps = 0, last = gen.next();
    while (!last.done) { steps++; expect(sandbox.actions![0].progress!(last.value, env)).toBeGreaterThan(0); last = gen.next(); }
    const done = last.value as SandboxState;
    expect(steps).toBe(3);
    expect(done.runs).toBe(100);
    const by = (w: number) => done.sim!.find((r) => r.w === w)!;
    const sd = (xs: number[]): number => { const m = avg(xs); return Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / xs.length); };
    expect(by(3).diff).toHaveLength(100);
    expect(sd(by(3).line)).toBeGreaterThan(1.3 * sd(by(28).line));
    expect(sd(by(3).diff)).toBeGreaterThan(1.3 * sd(by(28).diff));
    expect(Math.abs(avg(by(28).line) - EFFECT)).toBeLessThan(0.1);
    expect(avg(by(28).diff) - EFFECT).toBeGreaterThan(0.6);      // 0,03 × 28 = 0,84 minus szum
    expect(Math.abs(avg(by(3).diff) - EFFECT)).toBeLessThan(0.25);
    const again = simChunk(s.cfg, env.rng(2), 25);
    expect(simChunk(s.cfg, env.rng(2), 25)).toEqual(again);
  });
  it('odczyty piaskownicy: przedział, prawda i wiersze symulacji', () => {
    const env = makeEnv(DEFAULT, { restart: true }), s = sandbox.init(env), rd = sandbox.readouts!(s, env);
    expect(rd.some((r) => r.label === 'w progu wchodzi też' && r.text.includes('−0,30'))).toBe(true);
    expect(rd.find((r) => r.label === 'prawda: efekt kompresji')!.text).toBe('−0,60 s');
    const done = sandbox.actions![0].run(s, env);
    let r = done.next(); while (!r.done) r = done.next();
    expect(sandbox.readouts!(r.value as SandboxState, env).filter((x) => x.label.startsWith('100 szeregów'))).toHaveLength(4);
  });
});

describe('sceny i teksty pomocnicze', () => {
  const trapViews = (): Array<[string, SceneSpec]> => lesson.traps.flatMap((t) => {
    const d = t.demo as Demo<unknown> | undefined;
    if (!d) return [];
    return demoVariants(d).map(({ label, params }) => { const env = makeEnv(DEFAULT, params); return [`${t.id}/${label}`, d.view(d.init(env), env)] as [string, SceneSpec]; });
  });
  it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const params of PARAMS) runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
    for (const { label, params } of demoVariants(lesson.sandbox)) for (const seed of [DEFAULT, 2]) {
      const env = makeEnv(seed, params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${label}/${seed}`)).toEqual([]);
    }
    for (const [where, v] of trapViews()) expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, where)).toEqual([]);
    for (const t of lesson.tasks) if ('demo' in t && t.demo) {
      const env = makeEnv(DEFAULT, {});
      expect(labelProblems(t.demo.view(t.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
  });
  it('podpisy w kadrze: piaskownica z wynikiem 100 szeregów i skrajnymi ustawieniami', () => {
    for (const params of [{ efekt: 0.5, trend: -0.06 }, { efekt: -1.5, krzywizna: 0.002, okno: 28 }, { okno: 3, metoda: 'srednie' }] as Params[]) {
      const env = makeEnv(DEFAULT, params), s = sandbox.init(env), g = sandbox.actions![0].run(s, env);
      let r = g.next(); while (!r.done) r = g.next();
      expect(labelProblems(sandbox.view(r.value as SandboxState, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
  });
  it('pułapka 1: przebudowa przesuwa skok okna 3 dni o ok. 0,4, a okna 28 dni o ok. 0,08', () => {
    const d = lesson.traps[0].demo as Demo<unknown>;
    const ro = (cache: boolean): number[] => { const env = makeEnv(DEFAULT, { cache }); return d.readouts!(d.init(env), env).map((x) => x.value ?? NaN); };
    const off = ro(false), on = ro(true);
    expect(on[0] - off[0]).toBeCloseTo(0.4, 6);
    expect(on[1] - off[1]).toBeCloseTo(0.08, 2);
    for (const part of ['−0,15', '−0,49', '−0,60 s']) expect(lesson.traps[0].body).toContain(part);
  });
  it('pułapka 2: liczby w tekście i w odczytach', () => {
    const d = lesson.traps[1].demo as Demo<unknown>, b = lesson.traps[1].body;
    for (const part of ['17,900 − 20,700 = −2,80 ms', '−1,87 ms', '−1,41 ms', 'piątek, sobota i niedziela', 'poniedziałek, wtorek i środa']) expect(b).toContain(part);
    const env = makeEnv(DEFAULT, { rytm: true }), rd = d.readouts!(d.init(env), env);
    expect(rd[0].value).toBeCloseTo(-1.8667, 3);
    expect(rd[2].text).toBe('pt, sob, nd');
    expect(rd[3].text).toBe('pn, wt, śr');
  });
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    for (const params of [{}, { okno: 3 }] as Params[]) {
      const { states, env, views } = runSteps(lesson, DEFAULT, params, ANSWERS);
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
        expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
        const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
        expect((performance.now() - t0) / 19).toBeLessThan(8);
      });
    }
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
  it('ściąga: wydruk Pythona zgodny z uruchomionym kodem, bez C#', () => {
    const note = lesson.sheet.python[0].note ?? '';
    for (const part of ['okno 28 dni: różnica średnich 0,229, skok −0,575, przedział od −0,772 do −0,377', 'okno 14 dni: różnica średnich −0,186, skok −0,589, przedział od −0,859 do −0,319', 'okno 3 dni: różnica średnich −0,510, skok −0,545, przedział od −0,812 do −0,278']) expect(note).toContain(part);
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/i);
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
      if (t.kind === 'dobierz-metode') for (const sc of t.scenarios) texts.push(sc.text as string, sc.why as string);
    }
    for (const t of lesson.traps) texts.push(t.body as string, (t.watch ?? '') as string);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
