/**
 * Lekcja 8.J1 „Test Grubbsa” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe policzone w numpy/scipy (patrz docs/specs/8.J1.md), bez importu funkcji z model.ts.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_WORLDS } from '../../src/lessons/8.J1/lesson';
import { sandbox } from '../../src/lessons/8.J1/sandbox';
import { traps } from '../../src/lessons/8.J1/traps';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const SESSIONS = [11.2, 12.9, 13.4, 10.8, 12.1, 14.0, 11.7, 12.6, 13.1, 11.9, 12.4, 16.9];
const REF = { g: 2.6034757282565066, p: 0.013127579864964978, sd1: 1.59402292672003, sd0: 1.5261607604268517, crit: 2.4115595184316523, ceiling: 3.1754264805429417 };
const REF_MASK = { gOld: 1.9825488761720593, gTop: 2.0344062914441663, p: 0.34375361183847575, rzOld: 3.625382407303935, rzExtra: 3.7096936260784465 };
const REF_Z1 = { g: 1.9611613513818402, p: 0.013670557748281062 };

const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const plain = (t: unknown): string => richToPlain(t as string);

/** Odsetek światów, które jedna akcja demonstracji uznała za alarm (ostatni stan akcji). */
function runAction<D>(demo: Demo<D>, params: Params, seed = 1): D {
  const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
  const gen = demo.actions![0].run(demo.init(env), env);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

describe('8.J1: liczby kroków', () => {
  it('wynik testu = wzorzec ze scipy/numpy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.g, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
    }
  });

  it('przeliczenie inną drogą: wzory kroków z surowych danych (3 ziarna)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const n = SESSIONS.length;
      let total = 0;
      for (const v of SESSIONS) total += v;
      const m = total / n;
      let ss = 0;
      for (const v of SESSIONS) ss += (v - m) ** 2;
      const s1 = Math.sqrt(ss / (n - 1));
      const dev = 16.9 - m;
      const byLabel = (k: number): Record<string, number> => Object.fromEntries((lesson.steps[k].formulas?.(states[k + 1], env) ?? []).map((f) => [f.result.label, f.result.value]));
      const measure = byLabel(idx('miara'));
      expect(measure['średnia']).toBeCloseTo(m, 9);
      expect(measure['odchylenie']).toBeCloseTo(s1, 9);
      expect(measure['G']).toBeCloseTo(dev / s1, 9);
      expect(measure['największy możliwy G']).toBeCloseTo((n - 1) / Math.sqrt(n), 9);
      let rest = 0;
      for (let i = 0; i < n - 1; i++) rest += SESSIONS[i];
      const effect = byLabel(idx('efekt'));
      expect(effect['średnia pozostałych']).toBeCloseTo(rest / (n - 1), 9);
      expect(effect['nadwyżka']).toBeCloseTo(16.9 - rest / (n - 1), 9);
      expect(byLabel(idx('swiat'))['wartość p']).toBeCloseTo(REF.p, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(plain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(plain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const what = (id: string): string => plain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const why = (id: string): string => plain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
    expect(what('dane')).toContain('wynik z 2,72');
    expect(what('dane')).toContain('płotek 15,16 ms');
    expect(what('dane')).toContain('odporny wynik z 4,24');
    const dane = lesson.steps[0].formulas!(states[1], env).map(numbersLine).join('\n');
    expect(dane).toContain('13,175 + 1,5 × 1,325 = 15,16');
    expect(dane).toContain('4,4 / 1,038 = 4,24');
    expect(what('miara')).toContain('16,9 − 12,75 = 4,15 ms');
    expect(what('miara')).toContain('4,15 / 1,594 = 2,60.');
    expect(what('miara')).toContain('1,526 ms');
    expect(why('miara')).toContain('11 / 3,464 = 3,18');
    expect(what('swiat')).toContain('2,41');
    expect(what('swiat')).toContain('p = 0,013');
    expect(what('efekt')).toContain('136,1 / 11 = 12,37 ms');
    expect(what('efekt')).toContain('16,9 − 12,37 = 4,53 ms');
    expect(what('efekt')).toContain('4,53 / 0,957 = 4,7 odchylenia');
    expect(what('efekt')).toContain('12,75 − 12,37 = 0,38 ms');
    expect(why('swiat')).toContain('przy 6 sesjach to 1,89');
    expect(why('swiat')).toContain('przy 100 to 3,38');
    expect(why('swiat')).toContain('przy 12 sesjach za surowy, a przy 100 sesjach za łagodny: tam G przekracza 3 w ok. 22% światów bez awarii.');
    expect(what('swiat')).toContain('gładką krzywą rozkładu G z 40 000 światów bez awarii');
    const p = lesson.steps[idx('swiaty')].predict as PredictTask;
    expect(p.hints[2]).toContain('12 × 2,8% = 34%');
    expect(p.hints[2]).not.toContain('nie są całkiem niezależne');
    const st = states[idx('swiaty') + 1];
    expect(p.reveal(5, st, env).comment).toContain('5% to ogon dzwonu za dwoma odchyleniami');
    expect(p.reveal(3, st, env).comment).toContain('nawet mniej: 2,8%');
    expect(lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!.formula).toContain('(liczba losowań + 1)');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    expect(lesson.traps[0].body).not.toContain('prawie zawsze');
  });

  it('stały próg 3 przy 100 wartościach z dzwonu: G > 3 w ok. 21–22% światów (własna symulacja)', () => {
    let s = 12345 >>> 0;
    const u = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; };
    const z = (): number => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    const W = 4000, n = 100;
    let hit = 0;
    for (let w = 0; w < W; w++) {
      const xs = Array.from({ length: n }, z);
      const m = xs.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
      if (Math.max(...xs.map((x) => Math.abs(x - m))) / sd > 3) hit++;
    }
    expect(hit / W).toBeGreaterThan(0.18);
    expect(hit / W).toBeLessThan(0.25);
  });

  it('tytuł, pytanie i karta: wiersze ≤ 20 znaków, komplet po ostatnim kroku', () => {
    expect(lesson.title).toBe('Jedna sesja 16,9 ms wśród dwunastu — odstaje czy tylko wygląda?');
    const { env, states, views } = runSteps(lesson, 1);
    expect(plain(resolveText(lesson.question, states[0], env))).toContain('wynik z 2,72');
    const rows = (v: (typeof views)[number]): string[] => (v.overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    for (const v of views) for (const t of rows(v)) expect(t.length, t).toBeLessThanOrEqual(20);
    const filled = views.map((v) => rows(v).filter((t) => t !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    expect(rows(views[views.length - 1])).toContain('G = 2,60');
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
    expect(views[idx('swiaty') + 1].actors.some((a) => a.id === 'sim-hist')).toBe(true);
  });
});

describe('8.J1: symulacja i predykcja', () => {
  it('światy bez awarii: ok. jedna trzecia powyżej 2, p ≈ 0,013, powyżej 3 prawie nigdy (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const sim = runSteps(lesson, seed).states[idx('swiaty') + 1].sim!;
      expect(sim.values.length).toBe(10_000);
      let above2 = 0;
      let above3 = 0;
      for (const v of sim.values) {
        if (v > 2) above2++;
        if (v > 3) above3++;
      }
      expect(above2 / 10_000, `ziarno ${seed}`).toBeGreaterThan(0.31);
      expect(above2 / 10_000, `ziarno ${seed}`).toBeLessThan(0.36);
      expect(above3, `ziarno ${seed}`).toBeLessThanOrEqual(8);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThan(0.009);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThan(0.018);
    }
  });

  it('predykcja: typowa pomyłka (5%) i szansa jednej sesji są „daleko”, trafienie „trafione” (ziarna 1–20)', () => {
    const p = lesson.steps[idx('swiaty')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_WORLDS);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[idx('swiaty') + 1];
      expect(p.reveal(33, st, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(p.reveal(5, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(p.reveal(3, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(p.reveal(27, st, env).verdict, `ziarno ${seed}`).toBe('blisko');
    }
  });

  it('przełącznik „pojedyncze klatki” w kroku „Założenia”: inny obraz, tekst z wynikiem, bez wpływu na inne kroki', () => {
    for (const seed of [1, 2, 12345]) {
      const on = runSteps(lesson, seed, { klatki: true });
      const off = runSteps(lesson, seed, { klatki: false });
      const k = idx('zalozenia') + 1;
      expect(on.views[k]).not.toEqual(off.views[k]);
      expect(plain(resolveText(lesson.steps[k - 1].what, on.states[k], on.env))).toContain('W tym losowaniu najdalsza klatka daje G = ');
      expect(plain(resolveText(lesson.steps[k - 1].what, off.states[k], off.env))).toContain('Włącz pod sceną przełącznik');
      expect(on.views[idx('efekt') + 1]).toEqual(off.views[idx('efekt') + 1]);
      expect(on.views[1]).toEqual(off.views[1]);
    }
  });
});

describe('8.J1: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { klatki: true }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki w każdym położeniu', () => {
    for (const seed of [1, 2, 12345]) for (const klatki of [false, true]) runSteps(lesson, seed, { klatki }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${klatki}/${i}`)).toEqual([]));
    for (const n of [6, 12, 200]) {
      for (const klatki of [false, true]) {
        for (const dodatkowe of [0, 3]) {
          const env = makeEnv(1, { ...defaultParams(sandbox.params), n, klatki, dodatkowe });
          expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica n=${n} klatki=${klatki} dod=${dodatkowe}`)).toEqual([]);
        }
      }
    }
    for (const trap of traps) {
      const demo = trap.demo!;
      const variants: Params[] = demo.params.flatMap((p): Params[] => (p.kind === 'toggle' ? [{ [p.id]: false }, { [p.id]: true }] : p.values ? p.values.map((x) => ({ [p.id]: x })) : [{ [p.id]: p.min ?? 0 }, { [p.id]: p.max ?? 0 }]));
      for (const v of variants) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(v)}`)).toEqual([]);
      }
    }
  });
});

describe('8.J1: zadania', () => {
  it('zadanie 1: G = 1,96, pomyłki ze specyfikacji, odpowiedź zaokrąglona przyjęta', () => {
    const t = task<NumericTask>('8.J1-z1');
    expect(t.answer).toBeCloseTo(REF_Z1.g, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([2.15, 1.92, 5.17]);
    expect(gradeTask(t, '1,96').correct).toBe(true);
    expect(gradeTask(t, '1,95').correct).toBe(true);
    expect(gradeTask(t, '2,15').correct).toBe(false);
    expect(plain(t.solution.join(' '))).toContain('0,64 + 0,16 + 0,36 + 0 + 0,04 + 4 = 5,2');
    expect(plain(t.explanation)).toContain('p = 0,014');
    expect(plain(t.explanation)).toContain('2,04');
  });

  it('zadanie 2: błędne są zdania 1 i 3', () => {
    const t = task<FindErrorTask>('8.J1-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
  });

  it('zadanie 3: odpowiedź 0,3 na ziarnach 1–20, odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.J1-z3');
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = [0.1, 0.2, 0.3, 0.4, 0.6].map((sigma) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sigma });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const rate = (sigma: number): number => {
      const env = makeEnv(1, { sigma });
      return t.demo.readouts!(t.demo.init(env), env)[0].value!;
    };
    expect(rate(0.3)).toBeGreaterThan(0.16);
    expect(rate(0.3)).toBeLessThan(0.21);
    expect(rate(0.6)).toBeGreaterThan(0.37);
    expect(rate(0.6)).toBeLessThan(0.45);
  });

  it('trzy zadania stałe, każde z trzema podpowiedziami', () => {
    expect(lesson.tasks.map((t) => t.id)).toEqual(['8.J1-z1', '8.J1-z2', '8.J1-z3']);
    for (const t of lesson.tasks) expect(t.hints).toHaveLength(3);
  });
});

describe('8.J1: pułapki, piaskownica, słownik, ściąga', () => {
  it('pułapka 1: alarmy na pojedynczych klatkach rosną z liczbą wartości, na średnich sesji bliskie 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = traps[0].demo as Demo<{ worlds: { done: number; alarms: number } }>;
    const rate = (params: Params): number => {
      const w = runAction(demo, params).worlds;
      return w.alarms / w.done;
    };
    expect(rate({ n: 30, klatki: true })).toBeGreaterThan(0.46);
    expect(rate({ n: 30, klatki: true })).toBeLessThan(0.58);
    expect(rate({ n: 200, klatki: true })).toBeGreaterThan(0.92);
    expect(rate({ n: 30, klatki: false })).toBeLessThan(0.11);
    expect(rate({ n: 30, klatki: false })).toBeGreaterThan(0.02);
  });

  it('pułapka 2: maskowanie — G 1,98, p 0,34, odporny wynik z wskazuje obie', () => {
    const demo = traps[1].demo as Demo<unknown>;
    const env = makeEnv(1, { dodatkowa: 1 });
    const r = demo.readouts!(demo.init(env), env);
    const get = (label: string): number => r.find((x) => x.label.startsWith(label))!.value!;
    expect(get('G pierwotnej podejrzanej')).toBeCloseTo(REF_MASK.gOld, 9);
    expect(get('największe G')).toBeCloseTo(REF_MASK.gTop, 9);
    expect(get('wartość p')).toBeCloseTo(REF_MASK.p, 9);
    expect(get('odporny wynik z pierwotnej')).toBeCloseTo(REF_MASK.rzOld, 9);
    expect(get('odporny wynik z dodatkowej')).toBeCloseTo(REF_MASK.rzExtra, 9);
    expect(traps[1].body).toContain('z 2,60 do 1,98');
    expect(traps[1].body).toContain('do 0,34');
  });

  it('piaskownica: domyślnie dane kroków (G 2,60, p 0,013); światy: Grubbs ok. 6%, odporny wynik z ok. 12%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(1, defaultParams(sandbox.params));
    const rows = sandbox.readouts!(sandbox.init(env), env);
    const text = (label: string): string => rows.find((r) => r.label.startsWith(label))!.text;
    expect(text('G =')).toBe('2,60');
    expect(text('wartość p')).toBe('0,013');
    expect(text('największy możliwy G')).toBe('3,18');
    expect(text('granica 95%')).toBe('2,41');
    expect(text('odchylenie')).toBe('1,594 ms');
    const w = runAction(sandbox, {}).worlds!;
    expect(w.done).toBe(1000);
    expect(w.grubbs / w.done).toBeGreaterThan(0.03);
    expect(w.grubbs / w.done).toBeLessThan(0.1);
    expect(w.robust / w.done).toBeGreaterThan(0.08);
    expect(w.robust / w.done).toBeLessThan(0.16);
  });

  it('piaskownica: skrajne ustawienia bez NaN, niewinna wartość nie alarmuje', () => {
    const extremes: Params[] = [{ n: 6, podejrzana: 12 }, { n: 200, podejrzana: 22 }, { n: 200, klatki: true, sigma: 0.8 }, { n: 6, dodatkowe: 3 }];
    for (const params of extremes) {
      const env = makeEnv(1, { ...defaultParams(sandbox.params), ...params });
      for (const r of sandbox.readouts!(sandbox.init(env), env)) expect(r.text, r.label).not.toMatch(/NaN|Infinity/);
    }
    const env = makeEnv(1, { ...defaultParams(sandbox.params), podejrzana: 12.4 });
    const pText = sandbox.readouts!(sandbox.init(env), env).find((r) => r.label === 'wartość p')!.text;
    expect(Number(pText.replace(',', '.'))).toBeGreaterThan(0.05);
  });

  it('słownik i ściąga: hasło „test Grubbsa”, SQL na tabelach `klatki` i `sesje`, bez C#', () => {
    expect(findTerm('test Grubbsa')?.lessons).toContain('8.J1');
    const sql = lesson.sheet.sql!.map((q) => q.code).join('\n');
    expect(sql).toContain('`projekt.stacja.klatki`');
    expect(sql).toContain('`projekt.stacja.sesje`');
    expect(sql).toContain('-- 0 słaby, 1 średni, 2 mocny');
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/);
    expect(lesson.sheet.python![0].note).toContain('G = 2,60, p = 0,013, granica = 2,41, odporny wynik z = 4,24 (Python wypisze te liczby z kropką)');
  });
});
