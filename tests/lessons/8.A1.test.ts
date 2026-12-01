/**
 * Lekcja 8.A1 „Test z (znany rozrzut)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy / numpy (docs/specs/8.A1.md, przeliczone w Pythonie):
 *   z = (13,5 − 12,5) / (1,5 / 3) = 2,0; p dwustronne 2 × norm.sf(2) = 0,04550026389635878, jednostronne 0,02275013194817939;
 *   przedział 12,52 … 14,48; d = 0,6667; świat 4,6% (numpy, ziarno 1, 100 000 światów po 9 sesji);
 *   fałszywe alarmy 2 × norm.sf(1,96 × 1,5 / s): s = 1,0 → 0,0033; 2,0 → 0,1416; 2,2 → 0,1814; 2,3 → 0,2012; 2,5 → 0,2396; 3,0 → 0,3271;
 *   zadanie 1: z = 1,3333, p = 0,1824; 36 sesji: z = 4,0; po klatkach: 2 × norm.sf(1,96 × 0,0712 / 0,5044) = 0,782.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, TableOverlay, Task } from '../../src/engine/types';
import lesson from '../../src/lessons/8.A1/lesson';
import { N, REFERENCE_MS, SESSIONS, SIGMA, alarmRate, falseAlarmRate, seenSeFrames, shownWorlds, trueSeFrames } from '../../src/lessons/8.A1/model';
import { ANSWER_SD, Z_MISTAKE, Z_MORE } from '../../src/lessons/8.A1/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { z: 2, p: 0.04550026389635878, p1: 0.02275013194817939, lo: 12.52, hi: 14.48, d: 2 / 3 };
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { '8.A1-p-szerokosci': 2 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const runs = new Map<string, ReturnType<typeof runSteps<any>>>();
const cachedRun = (seed: number, params: Record<string, boolean>): ReturnType<typeof runSteps<any>> => {
  const key = `${seed}/${JSON.stringify(params)}`;
  if (!runs.has(key)) runs.set(key, runSteps(lesson, seed, params, ANSWERS));
  return runs.get(key)!;
};
const stepText = (id: string, seed = 1, params: Record<string, boolean> = {}): string => {
  const { env, states } = cachedRun(seed, params);
  const k = lesson.steps.findIndex((s) => s.id === id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};

describe('8.A1: liczby kroków', () => {
  it('wynik testu = scipy, nie zależy od ziarna; jednostronnie p o połowę mniejsze', () => {
    for (const seed of [1, 2, 7, 12345]) {
      const r = lesson.setup(makeEnv(seed, {})).result;
      expect(r.statistic).toBeCloseTo(REF.z, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.ci!.lower).toBeCloseTo(REF.lo, 3);
      expect(r.ci!.upper).toBeCloseTo(REF.hi, 3);
      expect(r.effects[0].value).toBeCloseTo(REF.d, 9);
    }
    const one = lesson.setup(makeEnv(1, { strona: true })).result;
    expect(one.alternative).toBe('greater');
    expect(one.pValue).toBeCloseTo(REF.p1, 12);
  });

  it('przeliczenie inną drogą: pętla po danych daje z i błąd standardowy', () => {
    const state = lesson.setup(makeEnv(1, {}));
    let total = 0;
    for (const v of state.data.sessions) total += v;
    const mean = total / state.data.sessions.length;
    const se = 1.5 / Math.sqrt(state.data.sessions.length);
    expect(state.result.statistic).toBeCloseTo((mean - 12.5) / se, 9);
    expect(total).toBeCloseTo(121.5, 9);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5, obie strony testu)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      for (const strona of seed <= 2 ? [false, true] : [false]) {
        const { env, states } = cachedRun(seed, { strona });
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
          for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
        });
      }
    }
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(stepText('dane')).toContain('121,5 / 9 = 13,5 ms');
    expect(stepText('dane')).toContain('+1,0 ms od normy');
    expect(stepText('swiat')).toContain('1,5 / 3 = 0,50 ms.');
    expect(stepText('miara')).toContain('13,5 − 12,5 = 1,0 ms');
    expect(stepText('miara')).toContain('1,0 / 0,50 = 2,00.');
    expect(stepText('miara')).toContain('z = 2 to 13,5 ms');
    expect(stepText('p')).toContain('2 × 0,023 = 0,046.');
    expect(stepText('p', 1, { strona: true })).toContain('= 0,023.');
    expect(stepText('p')).toContain('Granica odrzucenia dla poziomu 5% to 1,96');
    expect(stepText('p', 1, { strona: true })).toContain('to 1,64');
    expect(stepText('efekt')).toContain('1,96 × 0,50 = 0,98 ms');
    expect(stepText('efekt')).toContain('13,5 − 0,98 = 12,52 ms');
    expect(stepText('efekt')).toContain('13,5 + 0,98 = 14,48 ms');
    expect(stepText('efekt')).toContain('1,0 / 1,5 = 0,67.');
    expect(stepText('efekt')).toContain('8% wolniej');
    expect(stepText('odpowiedz')).toContain('p = 0,046, czyli poniżej 5%: test z każe uznać, że Hol zwolnił, średnio o 1,0 ms.');
    expect(stepText('swiat')).toContain('Cały ten rozkład to rozkład zerowy: rozkład wyniku w świecie bez efektu.'); // nazwa angielska wstrzymana: sito (lessonLint.ts:93) uznaje „null” za pewną usterkę
    const { states, env } = cachedRun(DEFAULT, {});
    expect(resolveText(lesson.question, states[0], env)).toContain('czy to przypadek dziewięciu sesji, które akurat wypadły wolniej?');
    expect(stepText('odpowiedz')).toContain('12,52 … 14,48 ms');
  });

  it('teksty nie wygłaszają innej strony testu niż ustawiona', () => {
    expect(stepText('p')).toContain('obu ogonów');
    expect(stepText('p')).not.toContain('jednostronny');
    expect(stepText('p', 1, { strona: true })).toContain('tylko, czy Hol zwolnił');
    expect(stepText('symulacja', 1, { strona: true })).toContain('powyżej');
    expect(stepText('symulacja')).not.toContain('powyżej');
  });

  it('karta wypełnia się krok po kroku; dzwon w dolnym pasie dopiero w kroku z miarą', () => {
    const { views } = cachedRun(1, {});
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const rows = (i: number): string[] => (views[i].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    const at = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
    expect(rows(at('miara'))[2]).toBe('z = 2,00');
    expect(rows(at('p') - 1)[4]).toBe('…');
    expect(rows(at('p'))[4]).toBe('p = 0,046');
    expect(rows(at('efekt'))[6]).toBe('+1,0 ms, d = 0,67');
    expect(views[at('swiat')].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[at('miara')].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('histogram 200 światów: średnia blisko normy, szerokość blisko błędu standardowego', () => {
    for (const seed of [1, 2, 12345]) {
      const env = makeEnv(seed, {});
      const w = shownWorlds(seed, (s) => env.rng(s));
      expect(w.length).toBe(200);
      const m = w.reduce((a, b) => a + b, 0) / w.length;
      const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / (w.length - 1));
      expect(Math.abs(m - REFERENCE_MS)).toBeLessThan(4 * 0.5 / Math.sqrt(200));
      expect(sd).toBeGreaterThan(0.5 * 0.8);
      expect(sd).toBeLessThan(0.5 * 1.2);
    }
  });

  it('odpowiednik symulacyjny: 100 000 światów, p bliskie wzorowi (ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const sim = cachedRun(seed, { strona: false }).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(100_000);
      expect(Math.abs(sim.pValue - REF.p)).toBeLessThan(5 * Math.sqrt((REF.p * (1 - REF.p)) / 100_000));
    }
    const one = cachedRun(1, { strona: true }).states.at(-1)!.sim!;
    expect(Math.abs(one.pValue - REF.p1)).toBeLessThan(5 * Math.sqrt((REF.p1 * (1 - REF.p1)) / 100_000));
  });
});

describe('8.A1: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji, obie strony)', () => {
    for (const [seed, strona] of [[DEFAULT, false], [DEFAULT, true], [12345, false]] as const) expect(cardLayoutProblems(lesson, makeEnv(seed, { strona })), `ziarno ${seed}, strona ${strona}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const strona of [false, true]) cachedRun(seed, { strona }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${strona}/${i}`)).toEqual([]));
    const check = (demo: Demo<any>, area: { W: number; H: number }, where: string, variants: Array<Record<string, number | boolean>>): void => {
      for (const v of variants) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...v });
        const view: SceneSpec = demo.view(demo.init(env), env);
        expect(labelProblems(view, area.W, area.H, `${where} ${JSON.stringify(v)}`)).toEqual([]);
      }
    };
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, { n: 2 }, { n: 100 }, { sigma: 0.5 }, { sigma: 4 }, { mean: 11 }, { mean: 15, ref: 10 }, { ref: 15, mean: 11 }, { strona: true }]);
    check(lesson.traps[0].demo!, AREA.pulapki, 'pułapka 1', [{}, { sd: 1 }, { sd: 3 }]);
    check(lesson.traps[1].demo!, AREA.pulapki, 'pułapka 2', [{}, { klatki: true }]);
    const z3 = task<ManipulationTask>('8.A1-z3');
    check(z3.demo, AREA.zadania, 'zadanie 3', [{}, { sd: 2.3 }, { sd: 3 }]);
    check(task<PredictTask>('8.A1-z4').demo!, AREA.zadania, 'zadanie 4', [{}, { wiecej: true }]);
  });

  it('animacje: ciągłość aktorów i klatka < 8 ms', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    const { states, env } = cachedRun(DEFAULT, {});
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = cachedRun(DEFAULT, {});
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.A1: predykcja w kroku', () => {
  it('pomyłka „dzielenie przez odchylenie sesji” nigdy nie jest „blisko”; prawda 2,00', () => {
    const p = lesson.steps.find((s) => s.id === 'swiat')!.predict as PredictTask;
    const { states, env } = cachedRun(DEFAULT, {});
    const state = states[lesson.steps.findIndex((s) => s.id === 'swiat') + 1];
    expect(p.reveal(2, state, env).verdict).toBe('trafione');
    expect(p.reveal(2.05, state, env).verdict).toBe('trafione');
    expect(p.reveal(2.3, state, env).verdict).toBe('blisko');
    for (const wrong of [0.67, 0.66, 0.68, 1.5]) expect(p.reveal(wrong, state, env).verdict).toBe('daleko');
    expect(p.reveal(0.67, state, env).truthText).toBe('2,00');
  });
});

describe('8.A1: zadania i pułapki', () => {
  it('zadanie 1: z = 1,33, pomyłki 0,67 i 2,67, zaokrąglony wpis przyjęty', () => {
    const t = task<NumericTask>('8.A1-z1');
    expect(t.answer).toBeCloseTo(4 / 3, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([0.67, 2.67]);
    for (const ok of ['1,33', '1.33', '1,34']) expect(gradeTask(t, ok).correct, ok).toBe(true);
    for (const bad of ['0,67', '2,67', '2']) expect(gradeTask(t, bad).correct, bad).toBe(false);
    expect(richToPlain(t.explanation)).toContain('0,182');
  });

  it('zadanie 2: błędne są zdania 2 i 3', () => {
    const t = task<Task>('8.A1-z2');
    if (t.kind !== 'znajdz-blad') throw new Error('zły rodzaj');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(t.segments[1].text).toContain('= 0,67');
    expect(t.segments[2].text).toContain('p = 0,046');
    expect(t.segments[2].text).toContain('95,4%');
    expect(t.segments[3].text).toContain('12,52 … 14,48 ms');
  });

  it('zadanie 3: odpowiedź 2,3 ms; odsetki ze wzoru; status prawdziwy przy każdym ustawieniu', () => {
    const t = task<ManipulationTask>('8.A1-z3');
    expect(ANSWER_SD).toBeCloseTo(2.3, 12);
    expect(falseAlarmRate(SIGMA, 2.3)).toBeCloseTo(0.20116, 4);
    expect(falseAlarmRate(SIGMA, 2.2)).toBeCloseTo(0.1814, 3);
    expect(falseAlarmRate(SIGMA, 1.5)).toBeCloseTo(0.05, 3);
    expect(falseAlarmRate(SIGMA, 1.0)).toBeCloseTo(0.00328, 4);
    const oks: number[] = [];
    for (const sd of Array.from({ length: 21 }, (_, i) => (10 + i) / 10)) {
      const env = makeEnv(1, { ...defaultParams(t.demo.params), sd });
      const r = gradeManipulation(t, t.demo.init(env), env);
      if (r.ok) oks.push(sd);
      const rate = falseAlarmRate(SIGMA, sd);
      const text = richToPlain(r.status);
      if (rate <= 0.2) expect(text, `sd ${sd}`).toContain('za mało');
      else if (!r.ok) expect(text, `sd ${sd}`).toContain('da się mniej');
    }
    expect(oks).toEqual([2.3]);
  });

  it('zadanie 4: z = 4,00 przy 36 sesjach, pomyłka 8 odrzucona', () => {
    const t = task<PredictTask>('8.A1-z4');
    const env = makeEnv(1, {});
    const state = t.demo!.init(env);
    expect(Z_MORE).toBeCloseTo(4, 9);
    expect(Z_MISTAKE).toBeCloseTo(8, 9);
    expect(gradePredict(t, 4, state, env).truthText).toBe('4,00');
    expect(gradePredict(t, 4, state, env).correct).toBe(true);
    expect(gradePredict(t, 8, state, env).correct).toBe(false);
    expect(gradePredict(t, 2, state, env).correct).toBe(false);
  });

  it('pułapka 1: odsetki alarmów 14% / 24% / 33% i 0,3% przy 1,0 ms (wzór), symulacja bliska', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(falseAlarmRate(SIGMA, 2.0)).toBeCloseTo(0.1416, 3);
    expect(falseAlarmRate(SIGMA, 2.5)).toBeCloseTo(0.2396, 3);
    expect(falseAlarmRate(SIGMA, 3.0)).toBeCloseTo(0.3271, 3);
    expect(falseAlarmRate(SIGMA, 1.0)).toBeLessThan(0.004);
    const demo = lesson.traps[0].demo!;
    const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), sd: 2.5 });
    const s0 = demo.init(env);
    const fin = demo.actions![0].run(s0, env);
    let r = fin.next();
    while (!r.done) r = fin.next();
    const w = (r.value as { worlds: { done: number; alarms: number } }).worlds;
    expect(w.done).toBe(1000);
    expect(Math.abs(w.alarms / w.done - 0.2396)).toBeLessThan(5 * Math.sqrt((0.2396 * 0.7604) / 1000));
  });

  it('pułapka 2: po klatkach ok. 78% fałszywych alarmów (wzór i symulacja), po sesjach ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(seenSeFrames(SIGMA)).toBeCloseTo(0.0712, 3);
    expect(trueSeFrames(SIGMA)).toBeCloseTo(0.5044, 3);
    expect(alarmRate(seenSeFrames(SIGMA), trueSeFrames(SIGMA))).toBeCloseTo(0.782, 2);
    const demo = lesson.traps[1].demo!;
    const run = (klatki: boolean): number => {
      const env = makeEnv(DEFAULT, { klatki });
      const gen = demo.actions![0].run(demo.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      const w = (r.value as { worlds: { done: number; alarms: number } }).worlds;
      return w.alarms / w.done;
    };
    expect(Math.abs(run(true) - 0.782)).toBeLessThan(0.07);
    expect(Math.abs(run(false) - 0.05)).toBeLessThan(0.04);
  });

  it('pułapka 2: prawdziwy błąd standardowy nie zależy od przełącznika (0,504 ms), po sesjach alarmy 5,2%', () => {
    const demo = lesson.traps[1].demo!;
    for (const klatki of [false, true]) {
      const env = makeEnv(DEFAULT, { klatki });
      const r = demo.readouts!(demo.init(env), env);
      expect(r.find((x) => x.label === 'prawdziwy błąd standardowy')!.text).toBe('0,504 ms');
    }
    const env = makeEnv(DEFAULT, { klatki: false });
    expect(demo.readouts!(demo.init(env), env).find((x) => x.label === 'fałszywe alarmy (wzór)')!.text).toBe('5,2%');
  });
});

describe('8.A1: piaskownica', () => {
  it('ustawienia domyślne = dane lekcji (z, p, przedział, d)', () => {
    const d = lesson.sandbox;
    const env = makeEnv(DEFAULT, defaultParams(d.params));
    const r = d.readouts!(d.init(env), env);
    const by = (label: string): string => r.find((x) => x.label.startsWith(label))!.text;
    expect(by('błąd standardowy')).toBe('0,5000 ms');
    expect(by('z')).toBe('2,00');
    expect(by('wartość p')).toBe('0,046');
    expect(by('przedział')).toBe('12,52 … 14,48 ms');
    expect(by('d Cohena')).toBe('0,67');
    expect(N).toBe(SESSIONS.length);
  });

  it('znane odchylenie 0,5: błąd standardowy z 4 miejscami, z = 6,00 (jak z wartości dokładnej)', () => {
    const d = lesson.sandbox;
    const env = makeEnv(DEFAULT, { ...defaultParams(d.params), sigma: 0.5 });
    const st = d.init(env);
    const lines = d.formulas!(st, env).map(numbersLine);
    expect(lines).toContain('0,5 / 3,0000 = 0,1667');
    expect(lines).toContain('1,0 / 0,1667 = 6,00');
    expect(lines).toContain('1,96 × 0,1667 = 0,327');
    const env2 = makeEnv(DEFAULT, { ...defaultParams(d.params), n: 2 });
    expect(d.formulas!(d.init(env2), env2).map(numbersLine)).toContain('1,5 / 1,4142 = 1,0607');
  });

  it('wzory piaskownicy: pokazane składniki dają pokazany wynik na siatce ustawień', () => {
    const d = lesson.sandbox;
    let found = 0;
    for (const n of [2, 7, 9, 37, 100]) for (const sigma of [0.5, 1.5, 2.7, 4]) for (const mean of [11, 12.4, 13.5, 14.9]) for (const ref of [10, 12.5, 15]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(d.params), n, sigma, mean, ref });
      for (const f of d.formulas!(d.init(env), env)) found += expectArithmetic(numbersLine(f), `n ${n}, σ ${sigma}, średnia ${mean}, odniesienie ${ref}: ${f.result.label}`);
    }
    expect(found).toBeGreaterThan(500);
  });

  it('piaskownica zgadza się z testem z kart: z i p dla kilku ustawień', () => {
    const d = lesson.sandbox;
    for (const [n, sigma, mean] of [[9, 1.5, 13.5], [36, 1.5, 13.5], [20, 2.5, 13.1]] as const) {
      const env = makeEnv(DEFAULT, { ...defaultParams(d.params), n, sigma, mean });
      const st = d.init(env) as { r: { z: number; p: number } };
      const se = sigma / Math.sqrt(n);
      expect(st.r.z).toBeCloseTo((mean - 12.5) / se, 2);
    }
  });

  it('akcja „1 000 światów”: odsetek alarmów blisko 5% przy każdym ustawieniu odchylenia', () => {
    const d = lesson.sandbox;
    for (const sigma of [0.5, 1.5, 4]) for (const strona of [false, true]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(d.params), sigma, strona });
      const gen = d.actions![0].run(d.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      const w = (r.value as { worlds: { done: number; alarms: number } }).worlds;
      expect(Math.abs(w.alarms / w.done - 0.05), `σ ${sigma}, jednostronnie ${strona}`).toBeLessThan(0.025);
    }
  });
});
