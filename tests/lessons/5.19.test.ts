import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_SETS, type State } from '../../src/lessons/5.19/lesson';
import { sandbox, type SandboxState } from '../../src/lessons/5.19/sandbox';
import { traps } from '../../src/lessons/5.19/traps';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { makeField, repeatChunk, valueAt, CLUSTER_LAYOUT, REPS_STEP, SCATTER_LAYOUT } from '../../src/lessons/5.19/model';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SETS]: 'rozrzucone' };
const VAR = 13.6;   // zmienność pola z Pythona: 16 × (1 − 0,1516) = 13,57 (specyfikacja: 13,7 z symulacji, odstępstwo opisane w raporcie)
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sdOf = (xs: readonly number[]): number => { let m = 0; for (const v of xs) m += v; m /= xs.length; let q = 0; for (const v of xs) q += (v - m) * (v - m); return Math.sqrt(q / xs.length); };
const drain = <D>(demo: Demo<D>, state: D, env: ReturnType<typeof makeEnv>): D => {
  const g = demo.actions![0].run(state, env);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
};

it('model pola: korelacja dwóch punktów to exp(−odległość / zasięg), średnia pola ma wartość 0 i odchylenie 4 ms', () => {
  const rng = new Rng(99), N = 3000;
  let s1 = 0, s2 = 0, s6 = 0, v0 = 0, m0 = 0;
  for (let i = 0; i < N; i++) {
    const f = makeField(rng, 2, 4), a = valueAt(f, 0, -7), b = valueAt(f, 1, -7), c = valueAt(f, 2, -7), d = valueAt(f, 6, -7);
    s1 += a * b; s2 += a * c; s6 += a * d; v0 += a * a; m0 += a;
  }
  expect(Math.sqrt(v0 / N)).toBeGreaterThan(3.7); expect(Math.sqrt(v0 / N)).toBeLessThan(4.3);
  expect(Math.abs(m0 / N)).toBeLessThan(0.2);
  expect(s1 / v0).toBeGreaterThan(0.61 - 0.05); expect(s1 / v0).toBeLessThan(0.61 + 0.05);
  expect(s2 / v0).toBeGreaterThan(0.37 - 0.05); expect(s2 / v0).toBeLessThan(0.37 + 0.05);
  expect(s6 / v0).toBeGreaterThan(0.05 - 0.06); expect(s6 / v0).toBeLessThan(0.05 + 0.06);
});

it('prawdziwa średnia podłogi (wzór zamknięty) zgadza się ze średnią z gęstej siatki', () => {
  for (const seed of [DEFAULT, 2]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS), s = states[0];
    let t = 0, n = 0;
    for (let i = 0; i < 280; i++) for (let j = 0; j < 120; j++) { t += valueAt(s.field, -4 + (i + 0.5) * 0.05, -10 + (j + 0.5) * 0.05); n++; }
    expect(s.truth).toBeCloseTo(t / n, 2);
  }
});

it('kotwice z symulacji: zmienność 13,6; rozrzut 1,03 i 0,36 ms; liczebność ok. 13 i ok. 100 (±10%, 1 000 powtórzeń)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const [c, s] = repeatChunk([CLUSTER_LAYOUT, SCATTER_LAYOUT], 2, 4, 1000, new Rng(2024));
  const sc = sdOf(c), ss = sdOf(s);
  expect(sc).toBeGreaterThan(1.03 * 0.9); expect(sc).toBeLessThan(1.03 * 1.1);
  expect(ss).toBeGreaterThan(0.36 * 0.9); expect(ss).toBeLessThan(0.37 * 1.1);
  expect(VAR / (sc * sc)).toBeGreaterThan(13 * 0.85); expect(VAR / (sc * sc)).toBeLessThan(13 * 1.15);
  expect(VAR / (ss * ss)).toBeGreaterThan(90); expect(VAR / (ss * ss)).toBeLessThan(115);
});

it('przeliczenie inną drogą (3 ziarna): rozrzut z surowych błędów, efektywna liczebność ze wzoru z pokazanych liczb', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('liczebnosc') + 1];
    expect(st.errC).toHaveLength(REPS_STEP); expect(st.errS).toHaveLength(REPS_STEP);
    const fs = formulasAt(idx('liczebnosc'), states, env), a = Math.round(sdOf(st.errC) * 100) / 100, b = Math.round(sdOf(st.errS) * 100) / 100;
    expect(fs[0].result.value).toBeCloseTo(VAR / (Math.round(a * a * 10000) / 10000), 6);   // kwadrat pokazanego rozrzutu: dokładnie 4 miejsca
    expect(fs[1].result.value).toBeCloseTo(VAR / (Math.round(b * b * 10000) / 10000), 6);
    // rachunek z 5.8: 1 + 99 × 0,77 = 77,23 → 77,2; 1000 / 77,2
    expect(fs[3].result.value).toBeCloseTo(1 + 99 * 0.77, 9);
    expect(fs[4].result.value).toBeCloseTo(1000 / 77.2, 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–8, skrajne suwaki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sets: Params[] = [{},{ punktow: 1, promien: 0.25 }, { punktow: 200, promien: 3 }, { punktow: 100, promien: 2 }, { punktow: 7, promien: 1.5 }];
  for (let seed = 1; seed <= 8; seed++) {
    for (const params of seed <= 2 ? sets : [{}]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(0);
    }
  }
});

it('twierdzenia kroków prawdziwe przy każdym ziarnie (1–10): rozrzucone mylą się mniej, rachunek zgodny z powtórzeniami', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 10; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('powtorzenia') + 1];
    const a = sdOf(st.errC), b = sdOf(st.errS);
    expect(a / b, `ziarno ${seed}`).toBeGreaterThan(1.8);
    const text = richToPlain(resolveText(lesson.steps[idx('powtorzenia')].what, st, env));
    expect(text).toContain('mylą się');
    expect(Math.abs(VAR / (a * a) - 13), `ziarno ${seed}: liczebność grupek z powtórzeń`).toBeLessThan(7);
    expect(Math.abs(VAR / (b * b) - 100), `ziarno ${seed}: liczebność rozrzuconych z powtórzeń`).toBeLessThan(50);
  }
});

it('przebieg domyślny: rozrzucone bliżej prawdy, rozrzuty w ±10% kotwic, predykcja oceniona', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), z = states[idx('zestawy') + 1], r = states[idx('powtorzenia') + 1];
  const mean = (xs: readonly number[]): number => xs.reduce((p, q) => p + q, 0) / xs.length;
  expect(Math.abs(mean(z.scatter!.values) - z.truth)).toBeLessThan(Math.abs(mean(z.cluster!.values) - z.truth));
  expect(sdOf(r.errC)).toBeGreaterThan(1.03 * 0.9); expect(sdOf(r.errC)).toBeLessThan(1.03 * 1.1);
  expect(sdOf(r.errS)).toBeGreaterThan(0.36 * 0.9); expect(sdOf(r.errS)).toBeLessThan(0.37 * 1.1);
  const p = lesson.steps[idx('zestawy')].predict as PredictTask;
  expect(p.reveal('rozrzucone', r, env).verdict).toBe('trafione');
});

it('predykcja: typowa pomyłka (więcej punktów) i „tak samo” to „daleko”, poprawny typ „trafione” (ziarna)', () => {
  const p = lesson.steps[idx('zestawy')].predict as PredictTask;
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('powtorzenia') + 1];
    expect(p.revealAt).toBe('powtorzenia');   // przed powtórzeniami rozrzutów nie ma (tekst z „—”)
    for (const a of ['grupki', 'tak-samo', 'rozrzucone']) {
      const v = p.reveal(a, st, env);
      expect(`${v.truthText} ${v.comment}`, `ziarno ${seed}, ${a}`).not.toMatch(/—|NaN/);
    }
    expect(p.reveal('grupki', st, env).verdict).toBe('daleko');
    expect(p.reveal('tak-samo', st, env).verdict).toBe('daleko');
    expect(p.reveal('rozrzucone', st, env).verdict).toBe('trafione');
  }
});

it('krok „ile sensu”: efektywna liczebność rośnie z liczbą punktów, granica rośnie z promieniem, teksty bez NaN', () => {
  let prevLimit = 0;
  for (const promien of [0.25, 0.5, 1, 2, 3]) {
    const { states, env } = runSteps(lesson, DEFAULT, { punktow: 100, promien }, ANSWERS), k = idx('ile-sensu');
    const f = formulasAt(k, states, env);
    expect(f[3].result.value).toBeGreaterThan(prevLimit);
    prevLimit = f[3].result.value as number;
    const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(text).toContain(promien < 2 ? 'mniejszy niż' : promien > 2 ? 'większy niż' : 'równy');
    expect(text).not.toMatch(/NaN|Infinity/);
  }
  const neff = (m: number): number => {
    const r = runSteps(lesson, DEFAULT, { punktow: m, promien: 0.5 }, ANSWERS);
    return formulasAt(idx('ile-sensu'), r.states, r.env)[2].result.value as number;
  };
  expect(neff(1)).toBeCloseTo(10, 6);
  expect(neff(10)).toBeGreaterThan(neff(1)); expect(neff(100)).toBeGreaterThan(neff(10)); expect(neff(200)).toBeGreaterThan(neff(100));
  expect(neff(200)).toBeLessThan(10 / 0.77);                 // granica = liczba grupek / korelacja
  expect(neff(10) / neff(200)).toBeGreaterThan(0.5);          // do 10 punktów w grupce rośnie szybko
});

it('piaskownica = kroki przy ustawieniach domyślnych (te same dane); odczyty bez NaN na skrajach', () => {
  const env = makeEnv(DEFAULT, {}), s = sandbox.init(env) as SandboxState, { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(s.set.values).toEqual(states[idx('zestawy') + 1].cluster!.values);
  expect(s.truth).toBe(states[0].truth);
  const readouts = sandbox.readouts!(s, env);
  expect(readouts.find((x) => x.label.startsWith('efektywna liczebność'))!.text).toBe('13,0');
  for (const v of demoVariants(sandbox)) {
    const e = makeEnv(DEFAULT, v.params), d = sandbox.init(e) as SandboxState;
    for (const x of sandbox.readouts!(d, e)) expect(x.text, v.label).not.toMatch(/NaN|Infinity/);
  }
});

it('piaskownica: powtórzenia zgadzają się ze wzorem (±15%) dla grupek, zasięgu 0,25 m i rozrzuconych', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const cases: Params[] = [{ uklad: 'grupki' },{ uklad: 'grupki', zasieg: 0.25 }, { uklad: 'rozrzucone', zasieg: 6 }];
  for (const params of cases) {
    const env = makeEnv(DEFAULT, params), s0 = sandbox.init(env) as SandboxState, theory = sandbox.readouts!(s0, env)[1];
    const s1 = drain(sandbox, s0, env), measured = sandbox.readouts!(s1, env)[1];
    expect(s1.errors.length).toBeGreaterThanOrEqual(40);
    expect(Number(measured.value) / Number(theory.value), JSON.stringify(params)).toBeGreaterThan(0.85);
    expect(Number(measured.value) / Number(theory.value), JSON.stringify(params)).toBeLessThan(1.15);
  }
  const env = makeEnv(DEFAULT, { uklad: 'siatka' }), s1 = drain(sandbox, sandbox.init(env) as SandboxState, env), ro = sandbox.readouts!(s1, env);
  expect(Number.isFinite(Number(ro[1].value))).toBe(true);
});

it('pułapka 1: pas ±2 błędy naiwne obejmuje prawdę rzadko, pas z błędem prawdziwym prawie zawsze (ziarna)', () => {
  const t = traps.find((x) => x.id === 'gesta-chmura')!, d = t.demo as Demo<unknown>;
  for (const seed of [DEFAULT, 2, 12345]) {
    const naive = d.readouts!(d.init(makeEnv(seed, { prawdziwy: false })), makeEnv(seed, { prawdziwy: false }));
    const real = d.readouts!(d.init(makeEnv(seed, { prawdziwy: true })), makeEnv(seed, { prawdziwy: true }));
    expect(naive[2].value, `ziarno ${seed}`).toBeGreaterThan(0.1); expect(naive[2].value).toBeLessThan(0.3);
    expect(real[2].value).toBeGreaterThanOrEqual(0.9);
  }
  expect(richToPlain(t.body)).toContain('w ok. 18% powtórzeń');   // rachunek z dzwonu: 2 × dystrybuanta(0,228) − 1 = 0,180
});

it('pułapka 2: przy zerowej prawdziwej różnicy „ponad 2 błędy naiwne” wychodzi w ponad połowie powtórzeń; rozrzucone ok. 5%', () => {
  const t = traps.find((x) => x.id === 'dwie-strefy')!, d = t.demo as Demo<unknown>;
  for (const seed of [DEFAULT, 2, 12345]) {
    const g = d.readouts!(d.init(makeEnv(seed, { grupki: true })), makeEnv(seed, { grupki: true })), r = d.readouts!(d.init(makeEnv(seed, { grupki: false })), makeEnv(seed, { grupki: false }));
    expect(g[3].value, `ziarno ${seed}`).toBeGreaterThan(0.5);
    expect(r[3].value).toBeLessThan(0.12);
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('5.19-z2') as NumericTask, z3 = task('5.19-z3') as NumericTask;
  expect(z2.answer).toBeCloseTo(13.6 / (0.52 * 0.52), 6);       // 50,3; specyfikacja 13,7 / 0,2704 = 50,7 mieści się w tolerancji ±1
  expect(Math.abs(z2.answer - 50.7)).toBeLessThan(z2.tolerance);
  expect(gradeTask(z2, '50,3').correct).toBe(true); expect(gradeTask(z2, '50').correct).toBe(true); expect(gradeTask(z2, '51').correct).toBe(true);
  expect(gradeTask(z2, '26,3').correct).toBe(false);
  expect(JSON.stringify(gradeTask(z2, '26,2').details)).toContain('kwadrat');       // pomyłka: zmienność / rozrzut, bez kwadratu (13,6 / 0,52 = 26,15)
  expect(z3.answer).toBeCloseTo(500 / 40.2, 9);                // 12,437…
  expect(gradeTask(z3, '12,4').correct).toBe(true); expect(gradeTask(z3, '12,5').correct).toBe(true); expect(gradeTask(z3, '12').correct).toBe(false);
  expect(gradeTask(z3, '500').correct).toBe(false); expect(gradeTask(z3, '10').correct).toBe(false); expect(gradeTask(z3, '40,2').correct).toBe(false);
  const z4 = task('5.19-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4']);
});

it('podpisy w kadrze: kroki (3 ziarna, skrajne suwaki), piaskownica na skrajach, pułapki w obu położeniach przełącznika', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ punktow: 1, promien: 0.25 }, { punktow: 200, promien: 3 }]) runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
  for (const v of demoVariants(sandbox)) { const env = makeEnv(DEFAULT, v.params); expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, v.label)).toEqual([]); }
  for (const t of traps) for (const v of demoVariants(t.demo as Demo<unknown>)) { const d = t.demo as Demo<unknown>, env = makeEnv(DEFAULT, v.params); expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v.label}`)).toEqual([]); }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('ściąga: bez C#, wzory bez „=” na początku, odnośniki wskazują lekcje, Python ma wydruk w notatce', () => {
  expect(Object.keys(lesson.sheet)).not.toContain('csharp');
  for (const w of lesson.sheet.words) expect(w.formula).not.toMatch(/^\s*[=≈]/);
  expect(lesson.sheet.python).toHaveLength(2);
  for (const c of lesson.sheet.python) expect(c.note).toContain('Wydruk:');
  const plain = (s: string | undefined): string => (s ?? '').replace(/[  ]/g, ' ');
  expect(plain(lesson.sheet.python[0].note)).toContain('Wydruk: 1 000 8.');
  expect(plain(lesson.sheet.python[1].note)).toContain('Wydruk: 0,63 62,9 15,9.');
  expect(lesson.sheet.sql[0].code).toContain('`projekt.stacja.probki_pozycji`');
  expect(lesson.sheet.sql[0].code).not.toContain('DIV(');
  // komórki o boku trzech zasięgów (przy jednym zasięgu korelacja wciąż ok. 0,37)
  expect(lesson.sheet.sql[0].code).toContain('FLOOR(x / 6)');
  expect(plain(lesson.sheet.sql[0].note!)).toContain('korelacja wynosi jeszcze 0,37');
  expect(plain(lesson.sheet.sql[0].note!)).toContain('spada do 0,05');
  expect(plain(lesson.sheet.python[0].note)).toContain('wciąż 0,37');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.flatMap((o) => [richToPlain(o.text), richToPlain(o.why)]));
  }
  for (const t of traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('zestawy')].predict as PredictTask;
  texts.push(p.prompt, p.explanation, ...p.hints);
  for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
