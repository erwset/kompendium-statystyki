import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BUILD, nums, type State } from '../../src/lessons/8.I3/lesson';
import {
  DAY2, DEFAULT_SETUP, FADE_AVG_OFFLINE, FADE_EARLY, FADE_LATE, FADE_SETUP, STREAM_COHORT, TRAP_DAYS,
  coxFit, drawRaw, fadeAverage, fitModel, leftShares, observe, type Setup,
} from '../../src/lessons/8.I3/model';
import { coxRegression } from '../../src/stats/htest-survival';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_BUILD]: 'oddali' };
// Niezależny rachunek w numpy/scipy (Newton, remisy Breslow) na kohorcie ziarna domyślnego — skrypt ref.py w scratchpadzie.
const REF = {
  events: 189,
  both: { coef: [0.73145431, -0.39566842], se: [0.17850408, 0.16592431], p: [4.17294155e-5, 0.0170962118] },
  one: { coef: -0.12019853, se: 0.14675282, p: 0.41275542 },
  logrank: { p: 0.4124762426 },
  s7: [0.45855256, 0.52472909],
  s14StrongA: 0.30154488,
};
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const text = (st: State, k: number, env: ReturnType<typeof makeEnv>, field: 'what' | 'why'): string => richToPlain(resolveText(lesson.steps[k][field], st, env));
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const setupOf = (over: Partial<Setup>): Setup => ({ ...DEFAULT_SETUP, ...over });
const cohortOf = (seed: number, s: Setup) => observe(drawRaw(makeEnv(seed, {}).rng(STREAM_COHORT), s), s);

describe('8.I3', () => {
  it('model = niezależny rachunek numpy/scipy (ziarno domyślne)', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[0];
    expect(s.cohort.events.reduce((a, b) => a + b, 0)).toBe(REF.events);
    REF.both.coef.forEach((c, j) => {
      expect(s.both.coef[j]).toBeCloseTo(c, 6);
      expect(s.both.se[j]).toBeCloseTo(REF.both.se[j], 6);
      expect(s.both.p[j]).toBeCloseTo(REF.both.p[j], 6);
    });
    expect(s.one.coef[0]).toBeCloseTo(REF.one.coef, 6);
    expect(s.one.se[0]).toBeCloseTo(REF.one.se, 6);
    expect(s.one.p[0]).toBeCloseTo(REF.one.p, 6);
    const n = nums(s);
    expect(n.lr.p).toBeCloseTo(REF.logrank.p, 6);
    expect(n.s7[0]).toBeCloseTo(REF.s7[0], 6);
    expect(n.s7[1]).toBeCloseTo(REF.s7[1], 6);
    expect(n.ref).toBeCloseTo(REF.s14StrongA, 6);
  });

  it('szybki model Coxa = coxRegression z src/stats (ziarna 1–4; 1 000 graczy)', () => {
    const cases = [1, 2, 3, 4].map((seed) => cohortOf(seed, DEFAULT_SETUP)).concat(cohortOf(5, setupOf({ n: 1000 })));
    for (const c of cases) {
      const rows = c.times.map((_, i) => [c.weak[i], c.build16[i]]);
      const lib = coxRegression(c.times, c.events, rows);
      const mine = coxFit(c.times, c.events, rows);
      lib.coefficients.forEach((b, j) => {
        expect(mine.coef[j]).toBeCloseTo(b, 7);
        expect(mine.se[j]).toBeCloseTo(lib.standardErrors[j], 7);
        expect(mine.p[j]).toBeCloseTo(lib.pValues[j], 7);
      });
    }
  });

  it('przebieg domyślny: ilorazy w pasach ze specyfikacji, build istotny dopiero ze sprzętem', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const n = nums(states[0]);
    expect(n.weak.hr).toBeGreaterThan(1.8);
    expect(n.weak.hr).toBeLessThan(2.2);
    expect(n.build.hr).toBeGreaterThan(0.6);
    expect(n.build.hr).toBeLessThan(0.8);
    expect(n.build.upper).toBeLessThan(1);
    expect(n.build.p).toBeLessThan(0.05);
    expect(n.one.p).toBeGreaterThan(0.2);
    expect(n.lr.p).toBeGreaterThan(0.2);
    expect(n.one.hr).toBeGreaterThan(n.build.hr);
  });

  it('teksty kroków: kluczowe liczby i odmiana', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const n = nums(states[0]);
    const d = text(states[1], idx('dane'), env, 'what');
    expect(d).toContain('46% graczy v1.5 i 52% graczy v1.6');
    expect(d).toContain('p = 0,412');
    expect(d).toContain('11% graczy v1.5 (18 z 165) i 45% graczy v1.6 (61 z 135), czyli 4,1 raza więcej');
    expect(text(states[2], idx('mnoznik'), env, 'what')).toContain('e do potęgi 0,731 = 2,08');
    const o = text(states[3], idx('odczyt'), env, 'what');
    expect(o).toContain('Słaby sprzęt: iloraz 2,08 (przedział 1,46–2,95), p < 0,001');
    expect(o).toContain('iloraz 0,67 (przedział 0,49–0,93), p = 0,017');
    expect(o).toContain('o 33% mniejsze (granice przedziału: od 7% do 51% mniejsze)');
    expect(o).toContain('Tylko build (model bez sprzętu): iloraz 0,89, p = 0,413. Samouczek „znika”');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('300 nowych graczy');
    expect(q).toContain('165 z buildu v1.5 i 135 z v1.6');
    expect(q).toContain('p = 0,412');
    expect(n.power.value).toBeCloseTo(Math.round(0.3 ** 2.08 * 100) / 100, 9); // przeliczenie ze stanu: 0,30 do potęgi 2,08
    const r = text(states[4], idx('odsetki'), env, 'what');
    expect(r).toContain('0,50 × 0,50 = 0,25, czyli 25%');
    expect(r).toContain(`zostaje z niej ${Math.round(REF.s14StrongA * 100)}%`);
    expect(text(states[5], idx('odpowiedz'), env, 'what')).toContain('o ok. 33% w dół (iloraz 0,67, przedział 0,49–0,93)');
    expect(o).toContain('niż na mocniejszym sprzęcie (średnim lub mocnym) w tym samym buildzie');
    expect(r).toContain('Odeszło więc 70% graczy na mocniejszym sprzęcie i 92% na słabym');
  });

  it('zdania zależne od ziarna mają warianty: krzywe słabych, podpis kroku 1, „Po co” kroku 3 (ziarna 1–40 i domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const seen = { below: 0, cross: 0, lrSig: 0, lrNot: 0, ciOne: 0, ciNotOne: 0 };
    for (const seed of [DEFAULT, ...Array.from({ length: 40 }, (_, i) => i + 1)]) {
      const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
      const c = states[0].cohort;
      // niezależnie: krzywe KM słabych i pozostałych w każdym buildzie, porównane w punktach skoków
      const km = (b: number, w: number) => {
        const ix = c.times.map((_, i) => i).filter((i) => c.build16[i] === b && c.weak[i] === w);
        const ts = [...new Set(ix.filter((i) => c.events[i] === 1).map((i) => c.times[i]))].sort((a, z) => a - z);
        const pts: Array<[number, number]> = []; let s = 1;
        for (const t of ts) { const atRisk = ix.filter((i) => c.times[i] >= t).length; const d = ix.filter((i) => c.times[i] === t && c.events[i] === 1).length; s *= 1 - d / atRisk; pts.push([t, s]); }
        return (t: number) => { let v = 1; for (const [tt, ss] of pts) if (tt <= t) v = ss; return v; };
      };
      let crosses = false;
      for (const b of [0, 1]) {
        const w = km(b, 1), r = km(b, 0);
        for (const t of c.times) if (t <= 30 && w(t) > r(t) + 1e-12) crosses = true;
      }
      const why2 = text(states[2], idx('mnoznik'), env, 'why');
      if (crosses) { seen.cross++; expect(why2, `ziarno ${seed}`).toContain('w tym losowaniu miejscami wychodzi ponad drugą'); }
      else { seen.below++; expect(why2, `ziarno ${seed}`).toContain('leżą pod krzywymi pozostałych w obu buildach'); }
      const n = nums(states[0]);
      const cap = views[1].caption ?? '';
      if (n.lr.p < 0.05) { seen.lrSig++; expect(cap).toMatch(/^Krzywe się rozchodzą, ale/); }
      else { seen.lrNot++; expect(cap).toMatch(/^Krzywe prawie się pokrywają, ale/); }
      const why3 = text(states[3], idx('odczyt'), env, 'why');
      if (n.build.upper < 1 || n.build.lower > 1) { seen.ciNotOne++; expect(why3).toContain('przestaje zasłaniać samouczek'); }
      else { seen.ciOne++; expect(why3).toContain('ale przedział nadal obejmuje 1'); }
    }
    expect(seen.below).toBeGreaterThan(0);
    expect(seen.cross + seen.lrSig + seen.ciOne).toBeGreaterThan(0);
  });

  it('pokazane składniki dają pokazany wynik; założenia kierunku (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const n = nums(states[0]);
      expect(n.weak.hr, `ziarno ${seed}: słaby sprzęt podnosi ryzyko`).toBeGreaterThan(1.2);
      expect(n.nA + n.nB).toBe(300);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(text(states[k + 1], k, env, 'what'), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found, `ziarno ${seed}`).toBeGreaterThan(0);
      // składniki przedziału: granice z pokazanego współczynnika i błędu
      const b = n.build;
      expect(Math.exp(b.lowArg)).toBeCloseTo(b.lower, 12);
      expect(Math.abs(b.lowArg - (b.coef - 1.96 * b.se))).toBeLessThan(0.0006);
    }
  });

  it('predykcja: „oddali” trafione, nazwane pomyłki zawsze „daleko” (ziarna 1–20)', () => {
    const p = lesson.steps[idx('odczyt')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('odczyt') + 1];
      expect(p.reveal('oddali', st, env).verdict).toBe('trafione');
      for (const wrong of ['blizej', 'bez']) {
        const r = p.reveal(wrong, st, env);
        expect(r.verdict, `ziarno ${seed}, ${wrong}`).toBe('daleko');
        expect(r.comment).toMatch(/\d,\d\d/);
      }
    }
  });

  it('efekt składu: bez sprzętu iloraz buildu dalej od prawdy niż ze sprzętem (2 000 graczy, ziarna 1–6)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const c = cohortOf(seed, setupOf({ n: 2000 }));
      const both = fitModel(c, true);
      const one = fitModel(c, false);
      const [hw, hb, h1] = [Math.exp(both.coef[0]), Math.exp(both.coef[1]), Math.exp(one.coef[0])];
      expect(hw, `ziarno ${seed}`).toBeGreaterThan(1.7);
      expect(hw).toBeLessThan(2.3);
      expect(Math.abs(hb - 0.7)).toBeLessThan(0.1);
      expect(h1).toBeGreaterThan(hb + 0.1);
    }
  });

  it('pułapka 1: stosunek odsetków odeszłych maleje od blisko ilorazu do 1', () => {
    let prev = Infinity;
    for (const day of TRAP_DAYS) {
      const s = leftShares(day, 2);
      expect(s.ratio).toBeLessThan(2);
      expect(s.ratio).toBeLessThan(prev);
      expect(s.weak).toBeCloseTo(1 - (1 - s.strong) ** 2, 12);
      prev = s.ratio;
    }
    expect(leftShares(TRAP_DAYS[0], 2).ratio).toBeGreaterThan(1.8);
    expect(leftShares(TRAP_DAYS[TRAP_DAYS.length - 1], 2).ratio).toBeLessThan(1.05);
    // niezależnie: przetrwanie Weibulla exp(−(t/12)^0,7) w dniu 14
    const s14 = Math.exp(-((14 / 12) ** 0.7));
    expect(leftShares(DAY2, 2).strong).toBeCloseTo(1 - s14, 12);
    expect(leftShares(DAY2, 2).ratio).toBeCloseTo(1 + s14, 12);
  });

  it('pułapka 2: średni iloraz offline zgadza się z rachunkiem i leży między 0,5 a 1; jedna liczba nie jest żadną z prawd', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(fadeAverage()).toBeCloseTo(FADE_AVG_OFFLINE, 3);
    expect(FADE_AVG_OFFLINE).toBeGreaterThan(FADE_EARLY + 0.1);
    expect(FADE_AVG_OFFLINE).toBeLessThan(FADE_LATE - 0.2);
    // ten sam rachunek na surowych liczbach: czas z ryzyka skumulowanego e/mnożnik, bez importu z model.ts
    for (let seed = 1; seed <= 4; seed++) {
      const c = cohortOf(seed, FADE_SETUP);
      const hr = Math.exp(fitModel(c, true).coef[1]);
      expect(hr, `ziarno ${seed}`).toBeGreaterThan(FADE_EARLY - 0.15);
      expect(FADE_LATE - hr).toBeGreaterThan(0.15);
    }
  });

  it('piaskownica: ustawienia domyślne = kroki; skrajne bez NaN; czas', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const box = lesson.sandbox.init(env) as { cohort: State['cohort']; both: State['both'] | null };
    expect(box.cohort).toEqual(states[0].cohort);
    expect(box.both!.coef).toEqual(states[0].both.coef);
    const none = { ...defaultParams(lesson.sandbox.params), shareA: 0, shareB: 0 };
    const e0 = makeEnv(DEFAULT, none);
    const b0 = lesson.sandbox.init(e0);
    expect(richToPlain(lesson.sandbox.readouts!(b0, e0).map((r) => r.text).join(' '))).not.toMatch(/NaN|Infinity/);
    const t0 = performance.now();
    const big = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), n: 2000 });
    const b2 = lesson.sandbox.init(big);
    lesson.sandbox.view(b2, big);
    expect(performance.now() - t0).toBeLessThan(300);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica i pułapki', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    }
    const sp = lesson.sandbox.params;
    const variants: Params[] = [{}, { n: 100 }, { n: 2000 }, { shareA: 0.8 }, { shareB: 0 }, { shareA: 0, shareB: 0 }, { hrWeak: 4 }, { hrBuild: 0.4 }, { fade: true }, { model: 'build' }];
    for (const v of variants) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sp), ...v });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(v))).toEqual([]);
    }
    const [t1, t2] = lesson.traps;
    for (const day of TRAP_DAYS) for (const hr of [1, 2, 4]) {
      const env = makeEnv(DEFAULT, { dzien: day, hr });
      expect(labelProblems(t1.demo!.view(t1.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `p1 ${day}/${hr}`)).toEqual([]);
    }
    for (const fade of [false, true]) for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, { fade });
      expect(labelProblems(t2.demo!.view(t2.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `p2 ${fade}/${seed}`)).toEqual([]);
    }
  });

  it('zadania: klucze, zaokrąglony wpis, pomyłki, zdania z tabeli', () => {
    const z1 = task('8.I3-z1') as NumericTask;
    expect(z1.answer).toBe(36);
    expect(gradeTask(z1, '36%').correct).toBe(true);
    expect(gradeTask(z1, '36').correct).toBe(true);
    expect(gradeTask(z1, '30%').correct).toBe(false);
    expect(gradeTask(z1, '20').correct).toBe(false);
    expect(z1.prompt).toContain('Na mocniejszym sprzęcie (średnim lub mocnym) po 7 dniach zostaje 60% graczy.');
    expect(z1.explanation).toContain('0,6 do potęgi 2 = 0,36');
    const z2 = task('8.I3-z2') as FindErrorTask;
    expect(z2.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
    expect(richToPlain(z2.context!)).toContain('słaby sprzęt 2,08 (1,46–2,95), build v1.6 0,67 (0,49–0,93), p = 0,017');
    expect(z2.segments[0].text).toContain('p = 0,412');
    // proporcjonalne ryzyka: krzywe przetrwania NIE są równoległe; kontrola = brak krzyżowania + reszty Schoenfelda
    const s4 = z2.segments.find((s) => s.id === 's4')!;
    expect(s4.isError).toBe(false);
    expect(s4.text).not.toContain('równoległe');
    expect(s4.text).toContain('check_assumptions');
    expect(richToPlain(s4.why)).toContain('log(−log przetrwania)');
    expect(lesson.traps[1].body).not.toContain('czy krzywe są mniej więcej równoległe');
    expect(lesson.traps[1].body).toContain('log(−log przetrwania)');
    // urwany liczony do ostatniej sesji, jak w 8.I1 i 8.I2
    const sql = lesson.sheet!.sql.map((s) => s.code).join('\n');
    expect(sql).toContain('DATE_DIFF(ostatni, start, DAY) AS dni');
    expect(sql).not.toContain("ostatni, DATE '2026-11-18'), start");
    const z3 = task('8.I3-z3') as ChoiceTask;
    expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a']);
    expect(richToPlain(z3.options[0].text)).toContain('ok. 33% mniejsze ryzyko odejścia (przedział: od 7% do 51% mniejsze)');
    expect(z3.prompt).toContain('iloraz 0,67 (0,49–0,93), p = 0,017');
    expect(z3.options.find((o) => o.id === 'c')!.why).toContain('przy ilorazie 2,08 po 14 dniach odeszło 67% graczy na mocniejszym sprzęcie i 90% na słabym, stosunek 1,34 (zob. pułapkę 1)');
    expect(lesson.traps[1].body).toContain('średnio z 200 kohort po 300 graczy ok. 0,64.');
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
