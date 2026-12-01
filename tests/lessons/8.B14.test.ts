/**
 * Lekcja 8.B14 „F / Levene’a / Browna–Forsythe’a” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.B14.md; przeliczone: scipy.stats.f, scipy.stats.levene, ttest_ind).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Readout } from '../../src/engine/types';
import lesson from '../../src/lessons/8.B14/lesson';
import { sandbox } from '../../src/lessons/8.B14/sandbox';
import { sheet as authorSheet } from '../../src/lessons/8.B14/sheet';
import { traps } from '../../src/lessons/8.B14/traps';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

/** scipy: F = 3,2956 / 0,54; p dwustronne; granice 2,5% i 97,5%; test t na odległościach; levene (W = t²). */
const REF = { F: 6.102880658436214, p: 0.012755090533471722, hi: 4.025994158282978, ciLo: 1.2312064117945198, ciHi: 4.956829821525283, t: 2.1807370925544407, pT: 0.04271469126837067, W: 4.755614266842795 };

const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const stepText = (id: string, seed = 1, field: 'what' | 'why' = 'what'): string => {
  const { env, states } = runSteps(lesson, seed);
  const k = lesson.steps.findIndex((s) => s.id === id);
  return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
};
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const finish = <D>(demo: Demo<D>, params: Record<string, number | boolean | string>, seed = 1): D => {
  const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
  const gen = demo.actions![0].run(demo.init(env), env);
  let step = gen.next();
  while (!step.done) step = gen.next();
  return step.value;
};
const ratesOf = (st: unknown): { f: number; lev: number; bf: number } => {
  const w = (st as { worlds: { done: number; counts: { f: number; lev: number; bf: number } } }).worlds;
  return { f: w.counts.f / w.done, lev: w.counts.lev / w.done, bf: w.counts.bf / w.done };
};

describe('8.B14: liczby kroków', () => {
  it('test karty = scipy, niezależnie od ziarna (dane stałe)', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.F, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.ci!.lower).toBeCloseTo(REF.ciLo ** 2, 7);
      expect(r.ci!.upper).toBeCloseTo(REF.ciHi ** 2, 7);
    }
  });

  it('wariancje, odchylenia i F policzone inną drogą (pętla z surowych danych)', () => {
    const { states } = runSteps(lesson, 1);
    const { before, after } = states[0].data;
    const ss = (xs: number[]): number => {
      let m = 0;
      for (const x of xs) m += x;
      m /= xs.length;
      let s = 0;
      for (const x of xs) s += (x - m) ** 2;
      return s;
    };
    expect(ss(before)).toBeCloseTo(4.86, 9);
    expect(ss(after)).toBeCloseTo(29.66, 9);
    expect(ss(after) / 9 / (ss(before) / 9)).toBeCloseTo(states[0].result.statistic, 9);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(stepText('dane')).toContain('Średnia przed = 125,0 / 10 = 12,5 ms');
    expect(stepText('dane')).toContain('p = 1,00');
    expect(stepText('dane')).toContain('wariancja przed = 4,86 / 9 = 0,540, po = 29,66 / 9 = 3,296');
    expect(stepText('dane')).toContain('rośnie z 0,73 do 1,82 ms');
    expect(stepText('f')).toContain('F = 3,296 / 0,540 = 6,10.');
    expect(stepText('swiat')).toContain('od 4,03');
    expect(stepText('swiat')).toContain('= 0,013.');
    expect(stepText('levene')).toContain('5,8 / 10 = 0,58 ms');
    expect(stepText('levene')).toContain('13,8 / 10 = 1,38 ms');
    expect(stepText('levene')).toContain('p = 0,043');
    expect(stepText('levene')).toContain('W = t do kwadratu = 4,76');
    expect(stepText('bf')).toContain('(12,4 + 12,6) / 2 = 12,5 ms');
    expect(stepText('bf')).toContain('p = 0,043');
    expect(stepText('bf')).toContain('To nie jest ten sam test.');
    expect(stepText('efekt')).toContain('= 2,47');
    expect(stepText('efekt')).toContain('= 1,23 do');
    expect(stepText('efekt')).toContain('= 4,96');
    expect(stepText('odpowiedz')).toContain('2,5 raza');
    expect(stepText('odpowiedz')).toContain('p = 0,043');
  });

  it('Levene i Brown–Forsythe: test t i W = t² zgodne ze scipy', () => {
    const { env, states } = runSteps(lesson, 1);
    for (const id of ['levene', 'bf']) {
      const k = lesson.steps.findIndex((s) => s.id === id);
      const fs = lesson.steps[k].formulas!(states[k + 1], env);
      const t = fs.find((f) => f.result.label === 't')!;
      expect(t.result.value).toBeCloseTo(REF.t, 9);
    }
    const k = lesson.steps.findIndex((s) => s.id === 'levene');
    const w = lesson.steps[k].formulas!(states[k + 1], env).find((f) => f.result.label === 'W')!;
    expect(w.result.value).toBeCloseTo(REF.W, 9);
    expect(w.result.value).toBeCloseTo(REF.t ** 2, 9);
    expect(REF.pT).toBeCloseTo(0.0427, 4);
  });

  it('karta testu wypełnia się krok po kroku, świat bez efektu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as { rows: Array<{ cells: Array<{ text: string }> }> }).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = lesson.steps.findIndex((s) => s.id === 'swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('symulacja: tasowanie odległości od mediany daje p bliskie wzorowi (ok. 0,044)', () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeGreaterThan(0.03);
      expect(sim.pValue).toBeLessThan(0.06);
    }
  });
});

describe('8.B14: predykcja granicy ilorazu', () => {
  const p = lesson.steps.find((s) => s.id === 'swiat')!.predict as PredictTask;
  const reveal = (g: number): { verdict: string; truthText: string } => {
    const { env, states } = runSteps(lesson, 1);
    const k = lesson.steps.findIndex((s) => s.id === 'swiat');
    return p.reveal(g, states[k], env);
  };
  it('prawda 4,03; typowa pomyłka (ok. 1,5) nigdy nie jest „blisko”', () => {
    expect(reveal(4.03).truthText).toBe('4,03');
    expect(reveal(4.03).verdict).toBe('trafione');
    expect(reveal(3.5).verdict).toBe('blisko');
    for (let g = 1.2; g <= 1.8; g += 0.05) expect(reveal(g).verdict, `odpowiedź ${g}`).toBe('daleko');
    expect(reveal(9).verdict).toBe('daleko');
  });
  it('samples: poprawna zalicza, błędna nie', () => {
    const { env, states } = runSteps(lesson, 1);
    const k = lesson.steps.findIndex((s) => s.id === 'swiat');
    expect(gradePredict(p, p.samples.correct, states[k], env).correct).toBe(true);
    expect(gradePredict(p, p.samples.wrong, states[k], env).correct).toBe(false);
  });
});

describe('8.B14: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: piaskownica (skraje), pułapki (każde ustawienie, przed i po światach), sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const [nB, nA, shape] of [[5, 5, 'dzwon'], [200, 200, 'przyciecia'], [10, 200, 'lognormalny']] as const) {
      const env = makeEnv(1, { ...defaultParams(sandbox.params), nBefore: nB, nAfter: nA, shape, share: 5, ratio: 4 });
      expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${nB}/${nA}/${shape}`)).toEqual([]);
    }
    const grid: Array<[number, Array<Record<string, number | boolean>>]> = [
      [0, [0, 0.2, 0.5, 1, 2].map((share) => ({ share }))],
      [1, [true, false].flatMap((ogon) => [0.4, 0.6].map((sigma) => ({ ogon, sigma })))],
    ];
    for (const [i, variants] of grid) {
      const demo = traps[i].demo as Demo<unknown>;
      for (const params of variants) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...params });
        const st = demo.init(env);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${i + 1} ${JSON.stringify(params)}`)).toEqual([]);
        expect(labelProblems(demo.view(finish(demo, params), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${i + 1} po światach ${JSON.stringify(params)}`)).toEqual([]);
      }
    }
    const z3 = task<ManipulationTask>('8.B14-z3');
    for (const share of [0, 2]) {
      const env = makeEnv(1, { share });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `zadanie 3, ${share}`)).toEqual([]);
    }
  });
});

describe('8.B14: pokazy i piaskownica', () => {
  it('pułapka 1: alarmy testu F rosną z udziałem przycięć, Levene i Brown–Forsythe zostają w pobliżu progu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = traps[0].demo as Demo<unknown>;
    const r0 = ratesOf(finish(demo, { share: 0 }));
    const r1 = ratesOf(finish(demo, { share: 1 }));
    for (const v of [r0.f, r0.lev, r0.bf]) {
      expect(v).toBeGreaterThan(0.025);
      expect(v).toBeLessThan(0.075);
    }
    expect(r1.f).toBeGreaterThan(0.2);
    expect(r1.f).toBeLessThan(0.36);
    expect(r1.lev).toBeLessThan(0.085);
    expect(r1.bf).toBeLessThan(0.07);
  });

  it('pułapka 2: przy długim ogonie Levene alarmuje wyraźnie częściej niż Brown–Forsythe, przy dzwonie nie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = traps[1].demo as Demo<unknown>;
    const skew = ratesOf(finish(demo, { ogon: true, sigma: 0.6 }));
    expect(skew.lev).toBeGreaterThan(0.09);
    expect(skew.bf).toBeLessThan(0.075);
    expect(skew.lev - skew.bf).toBeGreaterThan(0.04);
    const bell = ratesOf(finish(demo, { ogon: false, sigma: 0.6 }));
    expect(bell.bf).toBeLessThan(0.075);
  });

  it('piaskownica: odczyty bez NaN na skrajach; ruch średniej nie zmienia testów rozrzutu', () => {
    const read = (params: Record<string, number | string>): Readout[] => {
      const env = makeEnv(1, { ...defaultParams(sandbox.params), ...params });
      return sandbox.readouts!(sandbox.init(env), env);
    };
    for (const [nB, nA, ratio, shape] of [[5, 5, 0.5, 'dzwon'], [200, 200, 4, 'lognormalny'], [5, 200, 4, 'przyciecia']] as const) {
      for (const r of read({ nBefore: nB, nAfter: nA, ratio, shape, share: 5 })) expect(r.text, `${nB}/${nA}/${shape}: ${r.label}`).not.toMatch(/NaN|Infinity/);
    }
    for (const shape of ['dzwon', 'przyciecia']) {
      const pick = (shift: number): string[] => read({ shape, share: 5, shift }).filter((r) => /p testu F|p Levene|p Browna/.test(r.label)).map((r) => r.text);
      expect(pick(-2), shape).toEqual(pick(2));
    }
  });

  it('piaskownica: „dzwon z przycięciami” przy udziale 0 daje te same dane co „dzwon”; suwak udziału ma pomoc', () => {
    for (const seed of [1, 2, 12345]) {
      const at = (shape: string): unknown => { const env = makeEnv(seed, { ...defaultParams(sandbox.params), shape, share: 0 }); return sandbox.init(env); };
      const a = at('dzwon') as { before: number[]; after: number[] };
      const b = at('przyciecia') as { before: number[]; after: number[] };
      expect(b.before, `ziarno ${seed}`).toEqual(a.before);
      expect(b.after, `ziarno ${seed}`).toEqual(a.after);
    }
    expect(sandbox.params.find((p) => p.id === 'share')!.help).toBe('Działa przy kształcie „dzwon z przycięciami”.');
  });

  it('teksty po poprawkach recenzji: odchylenie a wariancja, przypadki, kusząca myśl w cudzysłowie', () => {
    const { states, env } = runSteps(lesson, 1);
    const k = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
    const why = richToPlain(resolveText(lesson.steps[k('f')].why, states[k('f') + 1], env));
    expect(why).toContain('iloraz wariancji 6,10 odpowiada odchyleniu większemu ok. 2,5 raza (pierwiastek z 6,10).');
    const eff = richToPlain(resolveText(lesson.steps[k('efekt')].what, states[k('efekt') + 1], env));
    expect(eff).toContain('od pierwiastka z (6,10 / 4,03) = 1,23 do pierwiastka z (6,10 × 4,03) = 4,96.');
    const ans = richToPlain(resolveText(lesson.steps[k('odpowiedz')].what, states[k('odpowiedz') + 1], env));
    expect(ans).toContain('Test F daje mniejsze p = 0,013');
    for (const t of traps) expect(t.claim).toMatch(/^„.*”$/);
    expect(traps[0].body).toContain('dają alarmy testu F. Ta sama');
    expect(traps[1].body).not.toContain('wielokrotnie');
    expect(traps[1].body).toContain('zostaje blisko 5%. Więcej o średniej');
    expect(task<NumericTask>('8.B14-z1').prompt).toContain('Przed: 12,0; 12,3; 12,5; 12,7; 13,0 ms. Po: 11,0; 11,9; 12,5; 13,1; 14,0 ms.');
    const pred = lesson.steps.find((s) => s.predict?.id === '8.B14-p-granica')!.predict!;
    expect(pred.hints[0]).toContain('Wariancja z 10 sesji jest bardzo niepewna');
  });

  it('piaskownica mówi o nowym losowaniu i o przesunięciu średniej', () => {
    expect(sandbox.intro).toContain('nowe sesje');
    expect(sandbox.intro).toContain('Przesunięcie średniej nie zmienia');
  });
});

describe('8.B14: zadania', () => {
  it('zadanie 1: F = 9,0; pomyłki ze specyfikacji; zaokrąglony wpis przyjęty', () => {
    const t = task<NumericTask>('8.B14-z1');
    expect(t.answer).toBeCloseTo(9, 9);
    expect(t.tolerance).toBe(0.05);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([3, 0.111, 1.305]);
    for (const ok of ['9,0', '9', '9,04']) expect(gradeTask(t, ok).correct, ok).toBe(true);
    for (const bad of ['3,0', '0,11', '1,305']) expect(gradeTask(t, bad).correct, bad).toBe(false);
    expect(t.solution.join(' ')).toContain('0,25 + 0,04 + 0 + 0,04 + 0,25 = 0,58');
    expect(t.solution.join(' ')).toContain('1,305 / 0,145 = 9,0');
    expect(richToPlain(t.explanation)).toContain('9,6');
  });

  it('zadanie 2: błędne są zdania 1, 2 i 4', () => {
    const t = task<FindErrorTask>('8.B14-z2');
    expect(t.segments.map((s) => s.isError)).toEqual([true, true, false, true]);
    expect(t.segments[0].text).toContain('p = 1,00');
    expect(t.segments[1].text).toContain('p = 0,013');
    expect(t.segments[2].text).toContain('p = 0,043');
  });

  it('zadanie 3: odpowiedź 1% na 20 ziarnach, status monotoniczny, Brown–Forsythe blisko progu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B14-z3');
    const shares = [0, 0.2, 0.5, 1, 2];
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = shares.map((share) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), share });
        return gradeManipulation(t, t.demo.init(env), env);
      });
      expect(verdicts.map((v) => v.ok), `ziarno ${seed}`).toEqual([false, false, false, true, false]);
      // status: pod progiem przy 0 / 0,2 / 0,5%, nad progiem przy 1 i 2% (monotonicznie)
      expect(verdicts.map((v) => v.status.includes('nie przekracza progu')), `ziarno ${seed}`).toEqual([true, true, true, false, false]);
    }
    for (let seed = 1; seed <= 3; seed++) {
      const rates = shares.map((share) => {
        const env = makeEnv(seed, { share });
        return t.demo.readouts!(t.demo.init(env), env)[0].value!;
      });
      for (let i = 1; i < rates.length; i++) expect(rates[i], `ziarno ${seed}, ustawienie ${shares[i]}`).toBeGreaterThanOrEqual(rates[i - 1]);
    }
    const env = makeEnv(1, { share: 1 });
    const r = t.demo.readouts!(t.demo.init(env), env);
    expect(r[0].value!).toBeGreaterThan(0.25);
    expect(r[1].value!).toBeLessThan(0.07);
  });

  it('zadanie 3: init mieści się w czasie (nowe ziarno)', () => {
    const t = task<ManipulationTask>('8.B14-z3');
    const env = makeEnv(777, defaultParams(t.demo.params));
    const t0 = performance.now();
    t.demo.init(env);
    expect(performance.now() - t0).toBeLessThan(300);
  });

  it('zadanie 4: odpowiedź — Brown–Forsythe; opcje błędne mają „Kusi, bo… Ale…”', () => {
    const t = task<{ options: Array<{ id: string; correct: boolean; why: string }> }>('8.B14-z4');
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['bf']);
    for (const o of t.options.filter((x) => !x.correct)) expect(o.why).toMatch(/^Kusi, bo .* Ale /);
  });
});

describe('8.B14: ściąga i słownik', () => {
  it('ściąga: uwaga o domyślnym center w scipy, SQL na tabeli sesje, bez C#', () => {
    const all = JSON.stringify(authorSheet);
    expect(all).toContain('wartość domyślna');
    expect(all).toContain('bez `center` liczy Browna–Forsythe’a');
    expect(authorSheet.sql.map((q) => q.code).join('\n')).toContain('`projekt.stacja.sesje`');
    expect(authorSheet.sql.map((q) => q.code).join('\n')).toContain('-- 0 słaby, 1 średni, 2 mocny');
    expect(all.toLowerCase()).not.toContain('csharp');
    expect(lesson.sheet.words.some((w) => w.name.includes('odległość (Brown–Forsythe)'))).toBe(true);
  });
});
