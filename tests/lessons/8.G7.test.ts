/**
 * Lekcja 8.G7 „Test Chowa” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe policzone w Pythonie (numpy.polyfit + scipy.stats.f): sumy reszt 36,756 / 15,031 / 12,913,
 * F = 5,6763 (2 i 36 stopni swobody), p = 0,0072, granica 5% = 3,2594; zadanie 1: F = 4,1053, p = 0,0282.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_TWO } from '../../src/lessons/8.G7/lesson';
import { OFFLINE, traps } from '../../src/lessons/8.G7/traps';
import { findTerm } from '../../src/content/glossary';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { rssP: 36.75608212411239, r1: 15.03086725898423, r2: 12.913128623741224, F: 5.676265950318857, p: 0.007198919512125774, crit: 3.2594463061441075, t1F: 4.105263157894737, t1p: 0.02822127947962855 };
const ANSWERS = { [PREDICT_TWO]: 'nie' };
const DEFAULT = lesson.defaultSeed!;
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const stepText = (seed: number, id: string, field: 'what' | 'why' = 'what'): string => {
  const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
  const k = lesson.steps.findIndex((s) => s.id === id);
  return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
};
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
/** Dokańcza generator akcji i zwraca końcowy stan. */
function finish<D>(gen: Generator<D, D>): D {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

describe('8.G7: liczby kroków', () => {
  it('wynik testu zgadza się z Pythonem i nie zależy od ziarna', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.F, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.df).toBe(2);
      expect(r.df2).toBe(36);
      const get = (key: string): number => r.steps.find((s) => s.key === key)!.value as number;
      expect(get('rssPooled')).toBeCloseTo(REF.rssP, 9);
      expect(get('rssBefore')).toBeCloseTo(REF.r1, 9);
      expect(get('rssAfter')).toBeCloseTo(REF.r2, 9);
    }
  });

  it('przeliczenie inną drogą: F z surowych sesji (pętla, bez funkcji z model.ts)', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const { x, y } = states[0].data;
    const rss = (from: number, to: number): number => {
      let mx = 0, my = 0;
      for (let i = from; i < to; i++) { mx += x[i]; my += y[i]; }
      mx /= to - from; my /= to - from;
      let sxx = 0, sxy = 0, res = 0;
      for (let i = from; i < to; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
      const b = sxy / sxx;
      for (let i = from; i < to; i++) res += (y[i] - (my + b * (x[i] - mx))) ** 2;
      return res;
    };
    const F = ((rss(0, 40) - rss(0, 20) - rss(20, 40)) / 2) / ((rss(0, 20) + rss(20, 40)) / 36);
    expect(F).toBeCloseTo(REF.F, 9);
    expect(x.length).toBe(40);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(stepText(DEFAULT, 'dane')).toContain('17,31 i 17,28 ms, p = 0,96');
    const one = stepText(DEFAULT, 'jedna-prosta');
    expect(one).toContain('czas klatki = 12,89 + 0,193 × gracze');
    expect(one).toContain('= 36,756.');
    const two = stepText(DEFAULT, 'dwie-proste');
    expect(two).toContain('czas klatki = 12,25 + 0,238 × gracze, suma kwadratów reszt 15,031');
    expect(two).toContain('czas klatki = 13,47 + 0,156 × gracze, suma kwadratów reszt 12,913');
    expect(two).toContain('15,031 + 12,913 = 27,944.');
    const f = stepText(DEFAULT, 'statystyka-f');
    expect(f).toContain('36,756 − 27,944 = 8,812');
    expect(f).toContain('= 4,406');
    expect(f).toContain('27,944 / (40 − 4) = 27,944 / 36 = 0,776');
    expect(f).toContain('= 5,68.');
    const w = stepText(DEFAULT, 'swiat');
    expect(w).toContain('p = 0,007');
    expect(w).toContain('3,26.');
    const e = stepText(DEFAULT, 'efekt');
    expect(e).toContain('szybszy o 2,05 ms');
    expect(e).toContain('wolniejszy o 0,40 ms');
    expect(stepText(DEFAULT, 'odpowiedz')).toContain('F = 5,68, p = 0,007');
  });

  it('poprawki po recenzji: przesunięcie jako przewidywanie poza danymi; różnica tasowanie–wzór wyjaśniona', () => {
    const ans = stepText(DEFAULT, 'odpowiedz');
    expect(ans).toContain('Najwyraźniej spadł koszt na gracza: z 0,238 do 0,156 ms.');
    expect(ans).toContain('Przesunięcie prostej wzrosło o ok. 1,2 ms, ale to przewidywanie przy 0 graczach, poza zakresem danych');
    expect(ans).toContain('przy 10 graczach build 1.6 jest wolniejszy o 0,40 ms, przy 40 szybszy o ok. 2 ms.');
    expect(ans).not.toMatch(/podniósł stały koszt/);
    expect(stepText(DEFAULT, 'efekt')).toContain('Przesunięcie (przewidywanie przy 0 graczach, poza danymi) wzrosło o ok. 1,2 ms');
    expect(stepText(DEFAULT, 'efekt')).not.toMatch(/Stały koszt klatki wzrósł/);
    for (const seed of [1, 2]) {
      const sim = stepText(seed, 'symulacja');
      expect(sim).toMatch(/Tasowanie dało p ok\. \d+ razy większe niż wzór\./);
      expect(sim).toContain('wzór zakłada szum o rozkładzie normalnym');
      expect(sim).toContain('Wniosek ten sam: oba p są poniżej 5%.');
    }
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'symulacja');
    expect(resolveText(lesson.steps[k].why, states[k + 1], env)).toContain('szumie o rozkładzie normalnym');
    const j = lesson.steps.findIndex((s) => s.id === 'jedna-prosta');
    const lines = lesson.steps[j].formulas!(states[j + 1], env).map(numbersLine);
    expect(lines[0]).toContain('18,2 − 17,707 = 0,493');
    expect(lines[1]).toContain('0,243');
    const py = lesson.sheet.python![1].code;
    expect(py).not.toMatch(/^k = /m);
    expect(py).toContain('najlepsza = max(');
  });

  it('mały wykres średnich: podpisy osi bez powtórzeń', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const axes = views.flatMap((v) => v.actors).filter((a) => a.id === 'srednie-os');
    expect(axes.length).toBeGreaterThan(0);
    for (const ax of axes) {
      if (ax.kind !== 'axis') continue;
      const labels = ax.ticks.map((t) => t.label).filter((l): l is string => !!l);
      expect(new Set(labels).size, labels.join(' · ')).toBe(labels.length);
    }
  });

  it('krok „efekt”: różnice przewidywań liczone z dopasowanych prostych', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'efekt');
    const lines = lesson.steps[k].formulas!(states[k + 1], env).map(numbersLine);
    expect(lines[0]).toContain('= 0,404');
    expect(lines[1]).toContain('= −2,045');
  });

  it('karta testu wypełnia się krok po kroku, świat bez efektu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = lesson.steps.findIndex((s) => s.id === 'swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('symulacja (tasowanie par): p w pasie wokół 0,016 (Python: 0,0164)', () => {
    for (const seed of [1, 2]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.pValue).toBeGreaterThan(0.011);
      expect(sim.pValue).toBeLessThan(0.023);
    }
  });

  it('odnośniki [[…]] w tekstach kroków, pułapek i zadań trafiają w słownik', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.traps) texts.push(richToPlain(t.claim), richToPlain(t.body));
    for (const t of lesson.tasks) texts.push(richToPlain(t.prompt), richToPlain(t.explanation), ...t.hints.map((h) => richToPlain(h)));
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.G7: predykcja w kroku 3', () => {
  it('„nie” trafione, każda inna odpowiedź daleko (typowa pomyłka), przy ziarnach 1–20', () => {
    const k = lesson.steps.findIndex((s) => s.id === 'dwie-proste');
    const p = lesson.steps[k].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      expect(p.reveal('nie', states[k + 1], env).verdict).toBe('trafione');
      expect(p.reveal('bez-zmiany', states[k + 1], env).verdict).toBe('daleko');
      expect(p.reveal('szum', states[k + 1], env).verdict).toBe('daleko');
    }
  });
});

describe('8.G7: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const base = defaultParams(lesson.sandbox.params);
    const settings: Params[] = [
      {},
      { nBefore: 5, nAfter: 5 },
      { nBefore: 200, nAfter: 200 },
      { nBefore: 5, nAfter: 200, dateOffset: 15 },
      { nBefore: 200, nAfter: 5, dateOffset: -15, curved: true, rangeAfter: '25-40' },
      { dIntercept: 3, dSlope: 0.2, sdBefore: 3, sdAfter: 0.3 },
      { dIntercept: -3, dSlope: -0.2 },
    ];
    for (const p of settings) {
      const env = makeEnv(DEFAULT, { ...base, ...p });
      let st = lesson.sandbox.init(env);
      expect(labelProblems(lesson.sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
      for (const a of lesson.sandbox.actions!) st = finish(a.run(st, env));
      expect(labelProblems(lesson.sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, `po akcjach ${JSON.stringify(p)}`)).toEqual([]);
      for (const r of lesson.sandbox.readouts!(st, env)) expect(r.text, r.label).not.toMatch(/NaN|Infinity/);
    }
    for (const t of traps) {
      const demo = t.demo as Demo<unknown>;
      const grid: Params[] = demo.params.some((q) => q.kind === 'slider') ? [{}, { szum: 1 }, { szum: 3 }, { odwrotnie: true }, { szum: 3, odwrotnie: true }] : [{}, { krzywa: false }];
      for (const p of grid) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...p });
        let st = demo.init(env);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
        st = finish(demo.actions![0].run(st, env) as Generator<unknown, unknown>);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} po światach ${JSON.stringify(p)}`)).toEqual([]);
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as ManipulationTask).demo as Demo<unknown> | undefined;
      if (!demo) continue;
      for (const v of (demo.params[0] as { values: number[] }).values) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), [demo.params[0].id]: v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id}/${v}`)).toEqual([]);
      }
    }
  });
});

describe('8.G7: piaskownica', () => {
  it('ustawienia domyślne dają świat kroków: zmiana wykrywana, F dużo ponad granicą', () => {
    const base = defaultParams(lesson.sandbox.params);
    let big = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const env = makeEnv(seed, base);
      const st = lesson.sandbox.init(env) as { fits: { F: number; p: number; df2: number } };
      expect(st.fits.df2).toBe(36);
      if (st.fits.F > REF.crit) big++;
    }
    expect(big).toBeGreaterThanOrEqual(5);
  });

  it('bez zmiany: alarmy w ok. 5% światów; dwie proste nigdy nie mają większej sumy reszt', () => {
    const p = { ...defaultParams(lesson.sandbox.params), dIntercept: 0, dSlope: 0 };
    const env = makeEnv(DEFAULT, p);
    const st = finish(lesson.sandbox.actions![0].run(lesson.sandbox.init(env), env)) as { worlds: { done: number; alarms: number } };
    expect(st.worlds.done).toBe(1000);
    expect(st.worlds.alarms / 1000).toBeGreaterThan(0.025);
    expect(st.worlds.alarms / 1000).toBeLessThan(0.08);
    for (let seed = 1; seed <= 30; seed++) {
      const e = makeEnv(seed, { ...p, nBefore: 8, nAfter: 12 });
      const s = lesson.sandbox.init(e) as { fits: { gain: number } };
      expect(s.fits.gain).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it('„szukaj najlepszej daty” zwraca datę z przedziału i F nie mniejsze niż przy prawdziwej dacie', () => {
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const st0 = lesson.sandbox.init(env) as { fits: { F: number } };
    const st = finish(lesson.sandbox.actions![1].run(st0 as never, env)) as { best: { at: number; F: number } };
    expect(st.best.at).toBeGreaterThanOrEqual(5);
    expect(st.best.at).toBeLessThanOrEqual(35);
    expect(st.best.F).toBeGreaterThanOrEqual(st0.fits.F - 1e-9);
  });
});

describe('8.G7: pułapki', () => {
  it('odsetki w tekstach bliskie wartościom z Pythona (krzywa ~94,8%, prosta ~5%, szum × 1/2/3, odwrotnie)', () => {
    expect(OFFLINE.curved).toBeGreaterThan(0.92);
    expect(OFFLINE.curved).toBeLessThan(0.97);
    expect(OFFLINE.straight).toBeGreaterThan(0.035);
    expect(OFFLINE.straight).toBeLessThan(0.065);
    const [a, b, c] = OFFLINE.few;
    expect(a).toBeGreaterThan(0.03);
    expect(a).toBeLessThan(0.065);
    expect(b).toBeGreaterThan(0.18);
    expect(b).toBeLessThan(0.25);
    expect(c).toBeGreaterThan(0.27);
    expect(c).toBeLessThan(0.33);
    const [r1, r2, r3] = OFFLINE.fewReversed;
    expect(r1).toBeGreaterThan(0.03);
    expect(r1).toBeLessThan(0.065);
    expect(r2).toBeLessThan(0.02);
    expect(r3).toBeLessThan(0.01);
  });

  it('pokaz 1: krzywa i inny zakres dają nachylenia o różnej stromości; pokaz 2: sesji tyle, ile w opisie', () => {
    const d1 = traps[0].demo as Demo<{ fits: { before: { b: number }; after: { b: number } } }>;
    const env = makeEnv(DEFAULT, defaultParams(d1.params));
    const st = d1.init(env);
    expect(st.fits.after.b).toBeGreaterThan(st.fits.before.b);
    const d2 = traps[1].demo as Demo<{ spec: { nb: number; na: number } }>;
    const s2 = d2.init(makeEnv(DEFAULT, defaultParams(d2.params)));
    expect([s2.spec.nb, s2.spec.na]).toEqual([30, 10]);
    const s3 = d2.init(makeEnv(DEFAULT, { ...defaultParams(d2.params), odwrotnie: true }));
    expect([s3.spec.nb, s3.spec.na]).toEqual([10, 30]);
  });
});

describe('8.G7: zadania', () => {
  it('zadanie 1: F = 4,11, pomyłki ze specyfikacji (8,21; 4,42; 0,32)', () => {
    const t = task<NumericTask>('8.G7-z1');
    expect(t.answer).toBeCloseTo(REF.t1F, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([8.21, 4.42, 0.32]);
    expect(gradeTask(t, '4,11').correct).toBe(true);
    expect(gradeTask(t, '4,1').correct).toBe(true);
    expect(gradeTask(t, '8,21').correct).toBe(false);
    expect(richToPlain(t.explanation)).toContain('0,028');
  });

  it('zadanie 2: błędne s1 i s3, poprawne s2 i s4 z rozrzutami 0,91 i 0,85', () => {
    const t = task<{ segments: Array<{ id: string; text: string; isError: boolean }> }>('8.G7-z2');
    expect(t.segments.map((s) => s.isError)).toEqual([true, false, true, false]);
    expect(t.segments[0].text).toContain('p = 0,96');
    expect(t.segments[3].text).toContain('0,91 i 0,85 ms');
    expect(t.segments[3].text).toContain('15,03 / 18');
  });

  it('zadanie 3: odpowiedź 7 dat na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.G7-z3');
    for (const seed of [DEFAULT, 2, 3]) {
      const verdicts = [1, 3, 7, 15, 31].map((m) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), daty: m });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const env = makeEnv(DEFAULT, { daty: 1 });
    expect(t.demo.readouts!(t.demo.init(env), env)[0].value!).toBeGreaterThan(0.035);
    expect(t.demo.readouts!(t.demo.init(env), env)[0].value!).toBeLessThan(0.065);
  });

  it('zadanie 4: poprawna opcja mówi o znanej dacie i skoku poziomu', () => {
    const t = task<{ options: Array<{ id: string; text: string; correct: boolean }> }>('8.G7-z4');
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['zalezy']);
    expect(t.options[0].text).toContain('datę znasz z góry');
  });
});

describe('8.G7: ściąga', () => {
  it('Python ze ściągi ma wydruk zgodny z Pythonem, SQL w BigQuery bez C#', () => {
    const py = lesson.sheet.python!.map((s) => s.note ?? '').join('\n');
    expect(py).toContain('36.76 15.03 12.91');
    expect(py).toContain('5.68 0.0072');
    expect(lesson.sheet.python![0].code).toContain('np.polyfit(x, y, 1)');
    expect(lesson.sheet.sql!.map((q) => q.code).join('\n')).toContain('`projekt.stacja.sesje`');
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|using System/);
  });
});
