import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_WEEK2, type State } from '../../src/lessons/9.13/lesson';
import { BUNDLE_EXACT, BUNDLE_OFFLINE, STREAM_TRAP, TRAP_CHUNK, TRAP_OFFLINE, TRAP_RUNS, bundleAtEnd, degreeTable, drawBundle, medianRuns, trapRun } from '../../src/lessons/9.13/model';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_WEEK2]: 'gorzej' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const near = (a: readonly number[], b: readonly number[], tol: number): void => a.forEach((v, i) => expect(Math.abs(v - b[i]), `${i}: ${v} vs ${b[i]}`).toBeLessThanOrEqual(tol));

// ───────────── liczby z niezależnego przeliczenia (Python, numpy; spec 9.13) ─────────────

const SPEC = {
  train: [1.931, 0.852, 0.793, 0.759, 0.744, 0.732, 0.7, 0.687, 0.653, 0.61],
  test: [1.91, 1.014, 1.15, 1.16, 1.204, 1.334, 1.465, 1.466, 1.478, 1.536],
  cv: [2.361, 1.146, 1.191, 1.537, 1.719, 2.512, 2.578, 4.001, 2.848, 107.329],
  r2Train: [0.926, 0.967, 0.97, 0.971, 0.971, 0.972, 0.973, 0.974, 0.975, 0.977],
  r2Test: [0.917, 0.956, 0.95, 0.95, 0.948, 0.942, 0.936, 0.936, 0.936, 0.933],
  sums2: [3.779, 6.071, 9.222, 3.03, 0.816],
  sums3: [3.458, 5.729, 9.708, 2.343, 2.581],
};
it('tablica stopni odtwarza liczby z Pythona co do 0,001', () => {
  const rows = degreeTable();
  near(rows.map((r) => r.train), SPEC.train, 0.001);
  near(rows.map((r) => r.test), SPEC.test, 0.001);
  near(rows.map((r) => r.cv).slice(0, 9), SPEC.cv.slice(0, 9), 0.001);
  expect(Math.abs(rows[9].cv - SPEC.cv[9])).toBeLessThan(0.01);
  near(rows.map((r) => r.r2Train), SPEC.r2Train, 0.001);
  near(rows.map((r) => r.r2Test), SPEC.r2Test, 0.001);
  near(rows[1].sums, SPEC.sums2, 0.001);
  near(rows[2].sums, SPEC.sums3, 0.001);
});
it('twierdzenia lekcji o kształcie krzywych są prawdziwe', () => {
  const rows = degreeTable();
  for (let i = 1; i < 10; i++) expect(rows[i].train).toBeLessThan(rows[i - 1].train);             // uczące spadają ze stopniem
  for (let i = 1; i < 10; i++) expect(rows[i].r2Train).toBeGreaterThanOrEqual(rows[i - 1].r2Train); // R² uczących nie maleje
  expect(rows[1].test).toBeLessThan(rows[0].test);                                                  // tydzień 2: spada do stopnia 2…
  for (let i = 2; i < 10; i++) expect(rows[i].test).toBeGreaterThan(rows[i - 1].test);              // …potem rośnie
  expect(rows.every((r) => r.cv > r.test)).toBe(true);                                              // walidacja leży wyżej niż tydzień 2
  expect(Math.min(...rows.map((r) => r.cv))).toBe(rows[1].cv);                                      // najmniejsza walidacja: stopień 2
  expect(Math.max(...rows.map((r) => r.r2Test))).toBe(rows[1].r2Test);                              // R² tygodnia 2 najwyższe przy 2
  expect(rows[2].cv / rows[1].cv - 1).toBeLessThan(0.05);                                           // stopień 3 tuż obok
  expect(rows[0].test).toBeGreaterThan(rows[9].test);                                               // (stopień 1 gorszy od 10 na tygodniu 2)
  expect(rows[9].cv).toBeGreaterThan(100);
});
it('część 1 stopnia 2: przewidywania i kwadraty ze specyfikacji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const text = richToPlain(resolveText(lesson.steps[idx('walidacja')].what, states[idx('walidacja') + 1], env));
  for (const piece of ['9,61', '11,24', '14,73', '20,07', '0,082 + 0,065 + 1,873 + 1,759 = 3,779', '22,918 / 20 = 1,146']) expect(text).toContain(piece);
});
it('liczby w tekstach i wzorach: ziarna 1–20, stopnie 1/2/10, porównanie ze stopniem 1/3/5/9', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const params: Params = { stopien: [1, 2, 10][seed % 3], porownanie: ['1', '3', '5', '9'][seed % 4] };
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
});
it('wzory kroku 1 przeliczone inną drogą (pętla z surowych tablic)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, { stopien: 10 }, ANSWERS);
  const f = formulasAt(idx('stopien'), states, env), tab = degreeTable()[9];
  const w1 = [9.9, 10.7, 10.2, 9.6, 10.2, 11.5, 11.7, 11.3, 13.6, 14.2, 16.1, 17.7, 14.8, 18.5, 19.2, 21.4, 20.5, 23.5, 23.3, 26.0];
  let total = 0, m = 0; for (const v of w1) m += v / w1.length; for (const v of w1) total += (v - m) ** 2;
  expect(f[0].result.value).toBeCloseTo(tab.train, 9);
  expect(f[1].result.value).toBeCloseTo(1 - (tab.train * 20) / total, 9);
  expect(f[1].result.text).toBe('0,977');
});

// ───────────── predykcja kroku 2 ─────────────

it('predykcja kroku 2: „gorzej” trafione, „lepiej” i „tak samo” daleko (ziarna 1–20)', () => {
  const p = lesson.steps[idx('tydzien2')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('tydzien2') + 1];
    expect(p.reveal('gorzej', st, env).verdict).toBe('trafione');
    for (const wrong of ['lepiej', 'tak-samo']) expect(p.reveal(wrong, st, env).verdict).toBe('daleko');
  }
  const r = p.reveal('lepiej', null, makeEnv(DEFAULT, {}));
  expect(richToPlain(r.truthText)).toContain('1,536 ms²');
  expect(richToPlain(r.truthText)).toContain('1,014 ms²');
});

// ───────────── wiązka krzywych (krok 3) ─────────────

it('wiązka: rozrzut i obciążenie przy 62 awatarach zgadzają się z liczbami offline (600 losowań)', () => {
  const b = drawBundle(new Rng(2024), 600);
  for (const d of [1, 2, 3, 5, 9]) {
    const e = bundleAtEnd(b, d);
    expect(Math.abs(e.sd - BUNDLE_OFFLINE[d].sd), `rozrzut ${d}`).toBeLessThan(0.1);
    expect(Math.abs(e.bias - BUNDLE_OFFLINE[d].bias), `obciążenie ${d}`).toBeLessThan(0.15);
  }
  expect(bundleAtEnd(b, 9).sd).toBeGreaterThan(bundleAtEnd(b, 5).sd);
  expect(bundleAtEnd(b, 5).sd).toBeGreaterThan(bundleAtEnd(b, 3).sd);
  expect(bundleAtEnd(b, 3).sd).toBeGreaterThan(bundleAtEnd(b, 2).sd);
  expect(bundleAtEnd(b, 1).bias).toBeLessThan(-1.5);
});
it('przebieg domyślny: wiązka i jedna symulacja pułapki 2 z ziarna domyślnego pokazują to, co mediany', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), b = states[idx('wiazka') + 1].bundle!;
  const e = (d: number) => bundleAtEnd(b, d);
  expect(e(9).sd).toBeGreaterThan(1.3 * e(2).sd);                       // rozrzut rośnie ze stopniem
  expect(e(5).sd).toBeGreaterThan(e(3).sd); expect(e(3).sd).toBeGreaterThan(e(2).sd); expect(e(9).sd).toBeGreaterThan(e(5).sd);
  expect(e(1).sd).toBeLessThan(e(2).sd);
  expect(e(1).bias).toBeLessThan(-1.3);                                 // prosta mija łuk
  expect(Math.abs(e(2).bias)).toBeLessThan(0.5);
  const t = trapRun(env.rng(STREAM_TRAP));                              // ta sama symulacja co w pokazie pułapki 2
  expect(t.random[0]).toBeLessThan(t.truth[0] - 0.1); expect(t.random[1]).toBeLessThan(t.truth[1] - 0.1); // po sesjach zaniża
  expect(Math.abs(t.group[0] - t.truth[0])).toBeLessThan(0.35);          // po graczach blisko prawdy dla stopnia 2…
  expect(t.group[1]).toBeGreaterThan(t.truth[1]);                        // …i nad prawdą dla stopnia 6
  expect(t.random[1]).toBeLessThan(t.random[0]);                         // po sesjach wygrywa stopień 6
  expect(t.group[0]).toBeLessThan(t.group[1]); expect(t.truth[0]).toBeLessThan(t.truth[1]);
});
it('wiązka: teksty kroku 3 prawdziwe przy każdym ziarnie (liczby z wiązki, nie z wpisu)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, { porownanie: '1' }, ANSWERS), s = states[idx('wiazka') + 1];
    const text = richToPlain(resolveText(lesson.steps[idx('wiazka')].what, s, env)), e = bundleAtEnd(s.bundle!, 1);
    expect(text).toContain(`średnio ${e.mean.toFixed(2).replace('.', ',')} ms`);
    expect(s.bundle!.curves.every((d) => d.length === 20)).toBe(true);
  }
});

// ───────────── pułapki ─────────────

it('pułapka 2: mediany z 500 symulacji zgadzają się z liczbami offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const rng = new Rng(99), runs = Array.from({ length: TRAP_RUNS }, () => trapRun(rng.fork())), med = medianRuns(runs);
  for (const key of ['random', 'group', 'truth'] as const) near(med[key], TRAP_OFFLINE[key], 0.1);
  expect(med.random[1]).toBeLessThan(med.random[0]);     // podział po sesjach: stopień 6 wygląda lepiej…
  expect(med.group[0]).toBeLessThan(med.group[1]);       // …po graczach stopień 2 wygrywa, jak w prawdzie
  expect(med.truth[0]).toBeLessThan(med.truth[1]);
  expect(med.random[0]).toBeLessThan(med.truth[0] - 0.1); // po sesjach zaniża
  expect(med.random[1]).toBeLessThan(med.truth[1] - 0.1);
  expect(med.group[1]).toBeGreaterThan(med.truth[1]);     // po graczach stopień 6 leży nad prawdą
  expect(Math.abs(med.group[0] - med.truth[0])).toBeLessThan(0.15);
});
it('pułapka 1: R² uczących rośnie, R² tygodnia 2 ma szczyt przy stopniu 2 (tekst z liczb)', () => {
  const t = lesson.traps[0];
  expect(richToPlain(t.claim)).toContain('0,926 → 0,967 → 0,975');
  expect(richToPlain(t.body)).toContain('najwyższe przy stopniu 2: 0,956');
});

// ───────────── zadania ─────────────

it('zadanie 2: klucz 1,191, wpis zaokrąglony przyjęty, pomyłki odrzucone z komunikatem', () => {
  const z = task('9.13-z2') as NumericTask;
  expect(z.answer).toBeCloseTo(23.819 / 20, 4);
  for (const ok of ['1,19', '1,191', '1,19 ms²']) expect(gradeTask(z, ok).correct, ok).toBe(true);
  for (const bad of ['4,76', '23,82', '0,24']) expect(gradeTask(z, bad).correct, bad).toBe(false);
  expect(richToPlain(z.prompt)).toContain('3,458; 5,729; 9,708; 2,343; 2,581');
  expect(gradeTask(z, '4,76').details.join(' ')).toContain('średnia suma na część');
  expect(gradeTask(z, '23,82').details.join(' ')).toContain('Brakuje dzielenia');
});
it('zadanie 1: warunek na całej siatce ustawień (stopień × sprawdzone stopnie)', () => {
  const z = task('9.13-z1') as ManipulationTask, base = defaultParams(z.demo.params);
  const run = (p: Params) => z.check(null, makeEnv(DEFAULT, { ...base, ...p }));
  for (let chosen = 1; chosen <= 10; chosen++) {
    for (const checked of [[], [2], [1, 2], [1, 2, 3], [2, 5, 10], [1, 3, 10], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]) {
      const p: Params = { stopien: chosen }; for (const d of checked) p[`walid${d}`] = true;
      const r = run(p), expected = chosen === 2 && checked.includes(2) && checked.length >= 3;
      expect(r.ok, `stopień ${chosen}, sprawdzone ${checked.join(',')}`).toBe(expected);
      expect(richToPlain(r.status)).toContain('Sprawdzone stopnie:');
    }
  }
  const text = (p: Params): string => richToPlain(run({ ...p }).status);
  expect(text({ stopien: 3, walid1: true, walid2: true, walid3: true })).toContain('remisowa (1,191 wobec 1,146)');
  expect(text({ stopien: 10, walid2: true, walid3: true, walid10: true })).toContain('107,329');
  expect(text({ stopien: 9, walid2: true, walid3: true, walid9: true })).toContain('2,848');
  const solved = z.demo.view(null, makeEnv(DEFAULT, { ...base, stopien: 2, walid1: true, walid2: true, walid3: true }));
  const open = z.demo.view(null, makeEnv(DEFAULT, { ...base, stopien: 2, walid1: true, walid2: true }));
  const week2 = (v: SceneSpec): number => (v.actors.find((a) => a.id === 'tydzien2') as { items: { opacity?: number }[] }).items[0].opacity ?? 1;
  expect(week2(solved)).toBe(1);
  expect(week2(open)).toBe(0);
});
it('zadanie 3 (stopień 6): werdykty zależą od odległości od 1,334, pomyłka 0,73 „daleko”, reguła 1,35 trafiona', () => {
  const p = task('9.13-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  const v = (g: number) => p.reveal(g, null, env).verdict;
  expect(degreeTable()[5].test).toBeCloseTo(1.334, 3);
  expect(degreeTable()[5].train).toBeCloseTo(0.732, 3);
  expect(v(1.35)).toBe('trafione'); expect(v(1.2)).toBe('trafione'); expect(v(1.5)).toBe('trafione'); expect(v(1.7)).toBe('blisko'); expect(v(1.1)).toBe('blisko');
  for (const g of [0.31, 0.73, 0.9, 2.2]) expect(v(g), String(g)).toBe('daleko');
  expect(richToPlain(p.reveal(0.73, null, env).comment)).toContain('To wynik na danych uczących');
  expect(richToPlain(p.reveal(0.31, null, env).comment)).toMatch(/^Za mało\./);
  expect(richToPlain(p.reveal(2.2, null, env).comment)).toContain('ale nie o tyle');
  expect(richToPlain(p.reveal(1.3, null, env).truthText)).toContain('1,334 ms²');
  expect(p.hints[2]).toContain('1 × (1 + 7 / 20) = 1,35 ms²');
  expect(p.prompt).toContain('0,732 ms²');
  // odpowiedź (1,334) nie pada w krokach przy ustawieniach domyślnych
  const { states, env: e } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], e), resolveText(s.why, states[k + 1], e)]).join(' ');
  expect(texts).not.toContain('1,334');
});
it('zadanie 4: błędne są s1, s3 i s5', () => {
  const z = task('9.13-z4') as FindErrorTask;
  expect(z.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3', 's5']);
  expect(gradeTask(z, ['s1', 's3', 's5']).correct).toBe(true);
  expect(gradeTask(z, ['s1', 's5']).correct).toBe(false);
});

// ───────────── piaskownica ─────────────

const sandboxRun = (params: Params, seed = DEFAULT) => {
  const env = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...params });
  const s = lesson.sandbox.init(env);
  return { env, s, readouts: lesson.sandbox.readouts!(s, env), view: lesson.sandbox.view(s, env) };
};
it('piaskownica: ustawienia domyślne dają liczby z kroków; czesci = sesji daje „zostaw jedną”', () => {
  const r = sandboxRun({}), text = r.readouts.map((o) => `${o.label}: ${o.text}`).join('\n');
  for (const piece of ['dane uczące: 0,852 ms²', 'nowe sesje: 1,014 ms²', 'walidacji krzyżowej (5 części): 1,146 ms²', 'R² na danych uczących: 0,967']) expect(text).toContain(piece);
  const loo = sandboxRun({ czesci: 20 });
  expect(loo.readouts.find((o) => o.label.startsWith('wynik walidacji'))!.label).toContain('20 części');
});
it('piaskownica: skrajne i skrzyżowane ustawienia nie dają NaN, stopień i liczba części są przycinane z opisem', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const combos: Params[] = [
    { n: 10, czesci: 20, stopien: 10 }, { n: 10, czesci: 2, stopien: 10 }, { n: 200, czesci: 20, stopien: 10, szum: 3 }, { n: 200, czesci: 2, szum: 0.2 },
    { gracze: true, podzial: 'gracze', czesci: 20, stopien: 10 }, { gracze: true, podzial: 'losowy', czesci: 2 }, { podzial: 'gracze' }, { podzial: 'losowy', wiazka: true, n: 50 }, { wiazka: true, gracze: true },
  ];
  for (const p of combos) {
    const t0 = performance.now(), r = sandboxRun(p), ms = performance.now() - t0;
    expect(ms, JSON.stringify(p)).toBeLessThan(300 * 5);
    for (const o of r.readouts) expect(/NaN|Infinity/.test(o.text), `${JSON.stringify(p)}: ${o.label}`).toBe(false);
    expect(labelProblems(r.view, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
  }
  const small = sandboxRun({ n: 10, czesci: 2, stopien: 10 });
  expect(small.readouts.map((o) => o.text).join(' ')).not.toContain('NaN');
  expect(richToPlain(small.view.caption ?? '')).toContain('Stopień przycięty do 3');
  expect(sandboxRun({ n: 10, czesci: 20 }).readouts.some((o) => o.label === 'liczba części' && o.text.includes('10'))).toBe(true);
  expect(sandboxRun({ podzial: 'gracze' }).readouts.some((o) => o.label === 'podział po graczach')).toBe(true);
});
it('piaskownica: podział po graczach daje większy wynik walidacji niż losowy podział sesji (mediana z 15 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let more = 0;
  for (let seed = 1; seed <= 15; seed++) {
    const val = (podzial: string): number => Number(sandboxRun({ gracze: true, podzial, stopien: 2 }, seed).readouts.find((o) => o.label.startsWith('wynik walidacji'))!.value);
    if (val('gracze') > val('losowy')) more++;
  }
  expect(more).toBeGreaterThanOrEqual(12);
});

// ───────────── obrazy, animacje, odnośniki ─────────────

it('podpisy w kadrze: kroki (3 ziarna, stopnie 1/2/10, porównania), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{ stopien: 2, porownanie: '9' }, { stopien: 1, porownanie: '1' }, { stopien: 10, porownanie: '5' }]) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${JSON.stringify(params)}/${i}`)).toEqual([]));
    }
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo as Demo<unknown>;
    for (const params of (demo.params.length ? [{ tydzien2: false }, { tydzien2: true }] : [{}]) as Params[]) {
      const e = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...params });
      expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, trap.id)).toEqual([]);
    }
  }
  for (const t of lesson.tasks) {
    if (t.kind !== 'manipulacja' && t.kind !== 'predykcja') continue;
    const demo = t.demo as Demo<unknown>;
    for (const answers of t.kind === 'predykcja' ? [undefined, { [t.id]: 1.5 }] : [undefined]) {
      for (const extra of (t.kind === 'manipulacja' ? [{}, { stopien: 2, walid1: true, walid2: true, walid3: true }, { stopien: 10, walid10: true, walid9: true, walid1: true }] : [{}]) as Params[]) {
        const e = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...extra }, answers);
        expect(labelProblems(demo.view(demo.init(e), e), AREA.zadania.W, AREA.zadania.H, t.id), t.id).toEqual([]);
      }
    }
  }
});
it('pułapka 2: słupki — jedna symulacja i stany pośrednie akcji mieszczą się w kadrze', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const demo = lesson.traps[1].demo as Demo<any>, env = makeEnv(DEFAULT, {}), start = demo.init(env);
  const gen = demo.actions![0].run(start, env);
  let step = gen.next(), n = 0;
  while (!step.done) { expect(labelProblems(demo.view(step.value, env), AREA.pulapki.W, AREA.pulapki.H, `stan ${n}`)).toEqual([]); n++; step = gen.next(); }
  expect(n).toBe(TRAP_RUNS / TRAP_CHUNK - 1);
  expect(labelProblems(demo.view(step.value, env), AREA.pulapki.W, AREA.pulapki.H, 'koniec')).toEqual([]);
});
it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms, podpisy w klatkach pośrednich', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
    for (let i = 1; i < 40; i++) expect(labelProblems(step.animate.frame(states[k], states[k + 1], i / 40, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${i / 40}`)).toEqual([]);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('tydzien2')].predict as PredictTask;
  texts.push(p.prompt, p.explanation, ...p.hints, ...(['lepiej', 'tak-samo', 'gorzej'].map((a) => String(p.reveal(a, null, env).comment))));
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
it('terminy nie padają przed wprowadzeniem: przeuczenie, dane testowe, walidacja krzyżowa', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const order = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env)).toLowerCase());
  const first = (term: string): number => order.findIndex((t) => t.includes(term));
  expect(first('przeuczenie')).toBe(idx('tydzien2'));
  expect(first('dane testowe')).toBe(idx('tydzien2'));
  expect(first('walidacja krzyżowa')).toBe(idx('walidacja'));
  const pre = [richToPlain(String(lesson.question)), ...lesson.steps.slice(0, idx('tydzien2')).map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env)))].join(' ').toLowerCase();
  for (const t of ['przeuczenie', 'dane testowe', 'walidacj']) expect(pre.includes(t), t).toBe(false);
  expect(richToPlain((lesson.steps[idx('tydzien2')].predict as PredictTask).prompt).toLowerCase()).not.toContain('przeuczeni');
});

// ───────────── poprawki po recenzji ─────────────

it('poprawki po recenzji: podpisy bez „${”, tytuł, kotwice bez losowania, porównanie bez powtórzeń, SQL z filtrem dat', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k4 = idx('walidacja'), step = lesson.steps[k4];
  const frames = [views[k4 + 1], ...[0.05, 0.2, 0.5, 0.95].map((t) => step.animate!.frame(states[k4], states[k4 + 1], t, env))];
  for (const v of frames) expect(v.caption ?? '').not.toContain('${');
  expect(views[k4 + 1].caption).toContain('wielomian stopnia 2 z wszystkich 20 sesji');
  expect(lesson.title).toBe('Stopień 10 pasuje najlepiej — czy najlepiej przewidzi?');
  // dokładne kotwice wiązki (Python: 0,43 / 0,61 / 1,00 i −2,05)
  expect(BUNDLE_EXACT[1].sd).toBeCloseTo(0.43, 2); expect(BUNDLE_EXACT[2].sd).toBeCloseTo(0.61, 2); expect(BUNDLE_EXACT[9].sd).toBeCloseTo(1.0, 2);
  expect(BUNDLE_EXACT[1].bias).toBeCloseTo(-2.05, 2); for (const d of [2, 3, 5, 9]) expect(Math.abs(BUNDLE_EXACT[d].bias)).toBeLessThan(1e-6);
  const why3 = richToPlain(resolveText(lesson.steps[idx('wiazka')].why, states[idx('wiazka') + 1], env));
  expect(why3).toContain('Bez losowania rozrzut przy 62 awatarach rośnie ze stopniem: 0,43 ms dla stopnia 1, 0,61 ms dla stopnia 2, 1,00 ms dla stopnia 9, a prosta mija prawdę o 2,05 ms.');
  for (const porownanie of ['1', '3', '9']) {
    const r = runSteps(lesson, DEFAULT, { porownanie }, ANSWERS), s = r.states[idx('wiazka') + 1];
    const t = richToPlain(resolveText(lesson.steps[idx('wiazka')].what, s, r.env));
    expect(t).toContain('prawda jest kwadratowa');
    expect(t).toContain('Obciążenie ma prosta: przy 62 awatarach bez losowania mija prawdę o 2,05 ms.');
  }
  // krok 4: przewidywania z czterema miejscami i wzór kwadratu odstępu
  const what4 = richToPlain(resolveText(step.what, states[k4 + 1], env));
  expect(what4).toContain('9,6132; 11,2448; 14,7316; 20,0736 ms');
  expect(what4).toContain('(16,1 − 14,7316)² = 1,873');
  // krok 5: remis nazwany wprost
  expect(richToPlain(resolveText(lesson.steps[idx('krzywa')].what, states[idx('krzywa') + 1], env))).toContain('To prawie remis, a przy remisie bierzemy prostszy model');
  // krok 2: bez powtórzenia bieżącego stopnia
  for (const [stopien, has, not] of [[2, 'stopień 10 ma tam 1,536 ms²', 'stopień 2 ma tam'], [10, 'stopień 2 ma tam 1,014 ms²', 'stopień 10 ma tam'], [5, 'stopień 2 ma tam 1,014 ms², a stopień 10 1,536 ms²', '###']] as const) {
    const r = runSteps(lesson, DEFAULT, { stopien }, ANSWERS), t = richToPlain(resolveText(lesson.steps[idx('tydzien2')].what, r.states[idx('tydzien2') + 1], r.env));
    expect(t).toContain(has); expect(t).not.toContain(not);
  }
  // pułapka 2, zadanie 4, piaskownica, ściąga
  expect(lesson.traps.map((t) => t.body).join(' ')).toMatch(/3.000 symulacjach \(/);
  const z4 = task('9.13-z4') as FindErrorTask;
  expect(z4.segments.find((s) => s.id === 's3')!.why).toContain('jest z zasady zbyt optymistyczna');
  expect(lesson.sandbox.intro).toContain('Przełącz „podział na części” na losowy albo po graczach i włącz „dane: gracze po kilka sesji”');
  expect(lesson.sheet.sql[0].code).toContain("AND dzien < DATE '2026-11-16';");
});
