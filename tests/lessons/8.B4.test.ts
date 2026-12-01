/**
 * Lekcja 8.B4 „Test t Studenta” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (python: stats.ttest_ind(po, przed, equal_var=True / False) na liczbach ze specyfikacji docs/specs/8.B4.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_ALARMS } from '../../src/lessons/8.B4/lesson';
import { BIT, FIXED, drawMasks, fixedWorlds, makeScratch, masksOf, numsOf, rateBit } from '../../src/lessons/8.B4/model';
import { sandbox } from '../../src/lessons/8.B4/sandbox';
import { traps } from '../../src/lessons/8.B4/traps';
import { leveneTest, studentTTest, welchTTest } from '../../src/stats/htest';
import { Rng } from '../../src/stats/rng';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = {
  student: { t: -2.1435652065826662, df: 63, p: 0.035935047628483804, lo: -4.637402103431097, hi: -0.1625978965688999, pooled: 19.285714285714285, d: -0.5465040408511787 },
  welch: { t: -1.8599622199011072, df: 31.61101243339254, p: 0.07221826372341715, lo: -5.029623521992942, hi: 0.22962352199294545 },
};
const ANSWERS = { [PREDICT_ALARMS]: 9 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const text = (seed: number, id: string): string => {
  const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};

describe('8.B4: liczby kroków', () => {
  it('oba testy zgadzają się ze scipy i nie zależą od ziarna', () => {
    for (const seed of [1, 2, 7, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      const n = numsOf(states[0].data);
      expect(r.statistic).toBeCloseTo(REF.student.t, 9);
      expect(r.df).toBe(REF.student.df);
      expect(r.pValue).toBeCloseTo(REF.student.p, 9);
      expect(n.ciS[0]).toBeCloseTo(REF.student.lo, 7);
      expect(n.ciS[1]).toBeCloseTo(REF.student.hi, 7);
      expect(n.pooledVar).toBeCloseTo(REF.student.pooled, 9);
      expect(n.d).toBeCloseTo(REF.student.d, 7);
      expect(n.tW).toBeCloseTo(REF.welch.t, 9);
      expect(n.dfW).toBeCloseTo(REF.welch.df, 7);
      expect(n.pW).toBeCloseTo(REF.welch.p, 9);
      expect(n.ciW[0]).toBeCloseTo(REF.welch.lo, 7);
      expect(n.ciW[1]).toBeCloseTo(REF.welch.hi, 7);
    }
  });

  it('wariancja łączna policzona inną drogą (pętla z surowych danych) zgadza się z pokazaną', () => {
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const { before, after } = states[0].data;
      const ss = (xs: number[]): number => { let m = 0; for (const v of xs) m += v; m /= xs.length; let s = 0; for (const v of xs) s += (v - m) ** 2; return s; };
      const pooled = (ss(before) + ss(after)) / (before.length + after.length - 2);
      const k = idx('laczna');
      const f = lesson.steps[k].formulas!(states[k + 1], env);
      expect(f[3].result.value).toBeCloseTo(pooled, 9);
      expect(f[3].result.text).toBe('19,29');
      expect(f.map((x) => x.result.text).slice(0, 3)).toEqual(['351', '864', '1 215']);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(text(1, 'dane')).toContain('18,5 − 20,9 = −2,4 ms');
    expect(text(1, 'dane')).toContain('p = 0,036');
    expect(text(1, 'dane')).toContain('p = 0,072');
    expect(text(1, 'laczna')).toContain('(39 × 9 + 24 × 36) / (40 + 25 − 2) = (351 + 864) / 63 = 19,29');
    expect(text(1, 'laczna')).toContain('4,392 ms');
    const s = text(1, 'student-welch');
    for (const part of ['4,392 × 0,255 = 1,120 ms', '−2,4 / 1,120 = −2,14', '63 stopnie swobody, p = 0,036', '(0,225 + 1,440) = 1,290 ms', '−2,4 / 1,290 = −1,86', '31,6 stopnia swobody, p = 0,072']) expect(s).toContain(part);
    const e = text(1, 'efekt');
    for (const part of ['od −4,64 do −0,16 ms', 'od −5,03 do 0,23 ms', '= −0,55.']) expect(e).toContain(part);
  });

  it('przypadek równych grup: ten sam błąd standardowy i t, różne stopnie swobody', () => {
    const s = text(1, 'rowne');
    for (const part of ['= 1,061 ms w obu testach', '−2,4 / 1,061 = −2,26 w obu', '(78 kontra 57,']) expect(s).toContain(part);
    // ta sama liczebność: t Studenta = t Welcha dla dowolnych danych
    const rng = new Rng(5);
    const x = Array.from({ length: 40 }, () => 3 * rng.normal());
    const y = Array.from({ length: 40 }, () => 6 * rng.normal());
    expect(studentTTest(x, y).statistic).toBeCloseTo(welchTTest(x, y).statistic, 9);
  });

  it('karta testu wypełnia się krok po kroku; wartości wierszy mają najwyżej 20 znaków', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const v of views) for (const row of (v.overlays![0] as TableOverlay).rows) expect([...String(row.cells[0].text)].length, row.header).toBeLessThanOrEqual(20);
    const sim = idx('symulacja') + 1;
    expect(views[sim - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sim].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('słupki alarmów stoją od kroku „koszt” do przedostatniego przed symulacją', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const on = views.map((v) => {
      const a = v.actors.find((x) => x.id === 'alarmy-slupki') as { items: Array<{ opacity?: number }> };
      return (a.items[0].opacity ?? 1) > 0;
    });
    on.forEach((o, i) => expect(o, `widok ${i}`).toBe(i >= idx('koszt') + 1 && i <= idx('efekt') + 1));
  });

  it('symulacja tasowania: p bliskie wzorowi Studenta, nie Welcha (ziarna 1–8)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThan(0.025);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThan(0.052);
      expect(Math.abs(sim.pValue - REF.student.p)).toBeLessThan(Math.abs(sim.pValue - REF.welch.p));
    }
  });
});

describe('8.B4: światy bez efektu', () => {
  const R = (k: Parameters<typeof fixedWorlds>[0], bit: number): number => rateBit(fixedWorlds(k), bit);
  it('odsetki zgodne z rachunkiem offline (scipy, 400 000 światów)', () => {
    expect(R('glowny', BIT.student)).toBeGreaterThan(0.075);
    expect(R('glowny', BIT.student)).toBeLessThan(0.105);
    expect(R('glowny', BIT.welch)).toBeGreaterThan(0.04);
    expect(R('glowny', BIT.welch)).toBeLessThan(0.062);
    expect(R('zamiana', BIT.student)).toBeGreaterThan(0.015);
    expect(R('zamiana', BIT.student)).toBeLessThan(0.037);
    expect(R('zamiana', BIT.welch)).toBeGreaterThan(0.04);
    expect(R('zamiana', BIT.welch)).toBeLessThan(0.062);
    expect(Math.abs(R('rowne', BIT.student) - R('rowne', BIT.welch))).toBeLessThan(0.012);
    expect(R('zamianaMoc', BIT.student)).toBeGreaterThan(0.4);
    expect(R('zamianaMoc', BIT.student)).toBeLessThan(0.48);
    expect(R('zamianaMoc', BIT.welch)).toBeGreaterThan(0.51);
    expect(R('zamianaMoc', BIT.welch)).toBeLessThan(0.6);
    expect(Math.abs(R('mocMale', BIT.student) - R('mocMale', BIT.welch))).toBeLessThan(0.03);
    expect(R('pulapka', BIT.detect)).toBeGreaterThan(0.46);
    expect(R('pulapka', BIT.detect)).toBeLessThan(0.52);
    expect(R('pulapka', BIT.twoStage)).toBeGreaterThan(R('pulapka', BIT.welch));
    expect(R('pulapka', BIT.twoStage)).toBeLessThan(R('pulapka', BIT.student));
    expect(R('notatka', BIT.student)).toBeGreaterThan(0.15);
  });

  it('szybki rachunek masksOf zgadza się z biblioteką (alarm Studenta, Welcha, wstępny test)', () => {
    const rng = new Rng(77);
    const cfg = FIXED.pulapka.cfg;
    const s = makeScratch(cfg.n1, cfg.n2);
    let mismatch = 0;
    for (let w = 0; w < 300; w++) {
      for (let i = 0; i < cfg.n1; i++) s.x[i] = cfg.sd1 * rng.normal();
      for (let i = 0; i < cfg.n2; i++) s.y[i] = cfg.sd2 * rng.normal();
      const m = masksOf(s, true);
      const a = Array.from(s.x);
      const b = Array.from(s.y);
      const bits = (studentTTest(a, b).pValue < 0.05 ? BIT.student : 0) | (welchTTest(a, b).pValue < 0.05 ? BIT.welch : 0) | (leveneTest([a, b], 'median').pValue < 0.05 ? BIT.detect : 0);
      if ((m & 7) !== bits) mismatch++;
    }
    expect(mismatch).toBeLessThanOrEqual(1);
    expect(drawMasks(cfg, new Rng(1), 50, true).length).toBe(50);
  });

  it('teksty kroków „koszt” w trzech układach mówią prawdę o kierunku', () => {
    const { states } = runSteps(lesson, 1, {}, ANSWERS);
    const k = idx('koszt');
    for (const uklad of ['glowny', 'zamiana', 'rowne']) {
      const env = makeEnv(1, { uklad });
      const t = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
      const key = uklad as 'glowny' | 'zamiana' | 'rowne';
      const s = R(key, BIT.student);
      if (uklad === 'glowny') { expect(s).toBeGreaterThan(0.05); expect(t).toContain('alarmuje za często'); }
      if (uklad === 'zamiana') { expect(s).toBeLessThan(0.05); expect(t).toContain('za ostrożny'); }
      if (uklad === 'rowne') expect(t).toContain('praktycznie tym samym');
    }
  });
});

describe('8.B4: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki w trzech układach, 3 ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      for (const uklad of ['glowny', 'zamiana', 'rowne']) {
        const { views } = runSteps(lesson, seed, { uklad }, ANSWERS);
        views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${uklad}/${i}`)).toEqual([]));
      }
    }
  });

  it('piaskownica: domyślne ustawienia = liczby kroków; skrajne ustawienia bez problemów z podpisami; akcja światów', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env0 = makeEnv(1, defaultParams(sandbox.params));
    const st0 = sandbox.init(env0);
    expect(st0.n.tS).toBeCloseTo(REF.student.t, 9);
    expect(st0.n.tW).toBeCloseTo(REF.welch.t, 9);
    const extremes = [
      { nBefore: 5, nAfter: 200, sdBefore: 1, sdAfter: 10, effect: -5 },
      { nBefore: 200, nAfter: 5, sdBefore: 10, sdAfter: 1, effect: 2 },
      { nBefore: 200, nAfter: 200, sdBefore: 3, sdAfter: 3, effect: 0 },
      { nBefore: 5, nAfter: 5, sdBefore: 10, sdAfter: 10, effect: 0 },
      { nBefore: 25, nAfter: 40, sdBefore: 3, sdAfter: 6, effect: 0 },
    ];
    for (const p of extremes) {
      const env = makeEnv(1, p);
      const st = sandbox.init(env);
      expect(labelProblems(sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
      for (const r of sandbox.readouts!(st, env)) expect(r.text).not.toMatch(/NaN|Infinity/);
    }
    // równe liczebności: t identyczne w odczycie
    const eq = sandbox.init(makeEnv(1, { nBefore: 40, nAfter: 40, sdBefore: 3, sdAfter: 6, effect: 0 }));
    expect(eq.n.tS).toBeCloseTo(eq.n.tW, 9);
    // akcja „1 000 światów”: efekt 0 → fałszywe alarmy Studenta (jak w krokach), po akcji podpisy dalej w kadrze
    const envW = makeEnv(1, { ...defaultParams(sandbox.params), effect: 0 });
    let st = sandbox.init(envW);
    const gen = sandbox.actions![0].run(st, envW);
    for (let r = gen.next(); ; r = gen.next()) { st = r.value; if (r.done) break; }
    expect(st.worlds!.done).toBe(1000);
    expect(st.worlds!.student / 1000).toBeGreaterThan(0.06);
    expect(st.worlds!.welch / 1000).toBeLessThan(0.08);
    expect(labelProblems(sandbox.view(st, envW), AREA.piaskownica.W, AREA.piaskownica.H, 'po akcji')).toEqual([]);
  });

  it('pułapki: podpisy w kadrze w każdym układzie, przed i po akcji', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const t of traps) {
      const demo = t.demo as Demo<any>;
      for (const uklad of ['glowny', 'zamiana']) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...(demo.params.length > 0 ? { uklad } : {}) });
        let st = demo.init(env);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${uklad}/przed`)).toEqual([]);
        const gen = demo.actions![0].run(st, env);
        for (let r = gen.next(); ; r = gen.next()) { st = r.value; if (r.done) break; }
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${uklad}/po`)).toEqual([]);
      }
    }
  });

  it('pułapki: liczby w tekstach to odsetki z modelu', () => {
    expect(traps[0].body).toContain(`${Math.round(rateBit(fixedWorlds('pulapka'), BIT.detect) * 100)}%`);
    expect(traps[1].body).toContain(`${Math.round(rateBit(fixedWorlds('zamianaMoc'), BIT.welch) * 100)}%`);
  });
});

describe('8.B4: zadania i predykcja', () => {
  it('zadanie 1: wariancja łączna 4,93, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.B4-z1');
    expect(t.answer).toBeCloseTo(34.5 / 7, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([8.25, 3.83, 5.67, 16.5]);
    expect(gradeTask(t, '4,93').correct).toBe(true);
    expect(gradeTask(t, '8,25').correct).toBe(false);
    expect(t.explanation).toContain('−0,64');
    expect(t.explanation).toContain('−0,43');
  });

  it('zadanie 2: błędne tylko zdanie o wstępnym teście', () => {
    const t = task<FindErrorTask>('8.B4-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2']);
  });

  it('zadanie 3: odpowiedź 2 na kilku ziarnach, Welch ok. 5% przy każdym ustawieniu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B4-z3');
    for (const seed of [1, 2, 3, 4, 5]) {
      const verdicts = [1, 1.5, 2, 3].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), stosunek: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false]);
      const env = makeEnv(seed, { stosunek: 3 });
      const w = t.demo.readouts!(t.demo.init(env), env).find((r) => r.label.includes('Welcha'))!.value!;
      expect(w).toBeGreaterThan(0.04);
      expect(w).toBeLessThan(0.062);
    }
  });

  it('predykcja: typowa pomyłka (5%) jest „daleko”, zaokrąglona prawda trafiona', () => {
    const p = lesson.steps[idx('koszt')].predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const state = states[idx('koszt')];
    expect(p.reveal(5, state, env).verdict).toBe('daleko');
    const truth = rateBit(fixedWorlds('glowny'), BIT.student) * 100;
    expect(p.reveal(Math.round(truth * 2) / 2, state, env).verdict).toBe('trafione');
    expect(gradePredict(p, 5, state, env).correct).toBe(false);
  });

  it('odnośniki [[…]] w tekstach trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of traps) texts.push(t.body, t.claim);
    for (const t of lesson.tasks) if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
    for (const s of texts) for (const m of s.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.B4: poprawki po recenzji', () => {
  const lines = (id: string, params: Parameters<typeof runSteps>[2] = {}): string[] => {
    const { states, env } = runSteps(lesson, 1, params, ANSWERS);
    return lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map(numbersLine);
  };
  const what = (id: string, params: Parameters<typeof runSteps>[2] = {}): string => {
    const { states, env } = runSteps(lesson, 1, params, ANSWERS);
    return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  };

  it('krok 2: etykiety w nawiasach, „pierwiastek z wariancji łącznej”', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const fs = lesson.steps[idx('laczna')].formulas!(states[idx('laczna') + 1], env);
    const labels = fs.flatMap((f) => f.expr.map((x) => (typeof x === 'string' ? x : x.label)));
    expect(labels).toEqual(expect.arrayContaining(['(liczba sesji przed − 1)', '(liczba sesji po − 1)', '(liczba sesji razem − 2)', 'wariancji łącznej']));
  });

  it('krok 3: odcinki grupy „po” mają wzór (0,878 i 1,200)', () => {
    const ls = lines('student-welch');
    expect(ls.some((l) => l.includes('4,392') && l.endsWith('= 0,878'))).toBe(true);
    expect(ls.some((l) => l.startsWith('6 ') && l.endsWith('= 1,200'))).toBe(true);
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    expect(richToPlain(resolveText(lesson.steps[idx('student-welch')].why, states[idx('student-welch') + 1], env))).toContain('4,392 / pierwiastek z 25 = 0,878 ms');
  });

  it('krok 5: wzory błędu standardowego i t, zdanie zależne od układu', () => {
    const ls = lines('rowne');
    expect(ls.some((l) => l.includes('9') && l.includes('36') && l.includes('40') && l.endsWith('= 1,061'))).toBe(true);
    expect(ls.some((l) => l.endsWith('= −2,26'))).toBe(true);
    expect(what('rowne')).toContain('Ustaw „układ grup”');
    expect(what('rowne', { uklad: 'rowne' })).not.toContain('Ustaw „układ grup”');
    expect(what('rowne', { uklad: 'rowne' })).toContain('Słupki pokazują ten układ');
  });

  it('pułapka 2 i piaskownica ostrzegają przed „mocą” kupioną fałszywymi alarmami; z4 liczy granice', () => {
    expect(traps.find((t) => t.id === '8.B4-t2')!.watch).toContain('kupiona fałszywymi alarmami');
    expect(sandbox.intro).toContain('przy efekcie 0 oba testy trzymają');
    const z4 = lesson.tasks.find((t) => t.id === '8.B4-z4');
    const why = z4 && z4.kind === 'wybor' ? z4.options.find((o) => o.id === 'welch-traci-moc')!.why : '';
    expect(why).toContain('72,1 zamiast 98');
    expect(why).toContain('z 1,984 do 1,993');
  });
});
