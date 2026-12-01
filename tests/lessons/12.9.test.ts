import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_DIR, PREDICT_SPREAD, type State } from '../../src/lessons/12.9/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_DIR]: 'zero', [PREDICT_SPREAD]: 44 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const SEEDS = [DEFAULT, 2, 12345];

// ───────────────────────────── rachunek inną drogą (pętle z surowych kątów, liczby z Pythona) ─────────────────────────────

const rad = (d: number): number => (d * Math.PI) / 180;
function loops(deg: number[]): { C: number; S: number; R: number; mean: number; sd: number } {
  let C = 0, S = 0;
  for (const d of deg) { C += Math.cos(rad(d)); S += Math.sin(rad(d)); }
  const R = Math.hypot(C, S) / deg.length;
  return { C, S, R, mean: (Math.atan2(S, C) * 180) / Math.PI, sd: (Math.sqrt(-2 * Math.log(R)) * 180) / Math.PI };
}
const TARAS = [355, 5, 15, 350, 20, 0, 345, 10];
const ZESTAW2 = [300, 330, 0, 30, 60];
const ZADANIE = [340, 355, 10, 20, 30];
const ODWR = [340, 355, 190, 200, 30];
const dist = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

it('kotwice ze specyfikacji i z Pythona (numpy/scipy)', () => {
  const t = loops(TARAS), z2 = loops(ZESTAW2), zz = loops(ZADANIE), od = loops(ODWR);
  expect([t.C, t.S, t.R, t.mean, t.sd]).toEqual([expect.closeTo(7.8335, 3), expect.closeTo(0.342, 3), expect.closeTo(0.9801, 3), expect.closeTo(2.5, 2), expect.closeTo(11.48, 2)]);
  expect([z2.R, z2.sd]).toEqual([expect.closeTo(0.7464, 3), expect.closeTo(43.82, 2)]);
  expect([zz.C, zz.S, zz.mean, zz.R, zz.sd]).toEqual([expect.closeTo(4.7264, 3), expect.closeTo(0.5865, 3), expect.closeTo(7.0736, 3), expect.closeTo(0.9525, 3), expect.closeTo(17.87, 2)]);
  expect([od.R, od.mean]).toEqual([expect.closeTo(0.1967, 3), expect.closeTo(-26.885, 2)]);
});

it('wzory w krokach 1–4 zgadzają się z rachunkiem inną drogą (3 ziarna)', () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t = loops(TARAS), z2 = loops(ZESTAW2);
    const f1 = formulasAt(idx('strzalki'), states, env);
    expect(f1[0].result.value).toBeCloseTo(t.C / 8, 9);
    expect(f1[1].result.value).toBeCloseTo(t.S / 8, 9);
    expect(f1[2].result.value).toBeCloseTo(t.mean, 9);
    const f2 = formulasAt(idx('rozrzut'), states, env);
    expect(f2.map((f) => f.result.value)).toEqual([expect.closeTo(t.R, 9), expect.closeTo(1 - t.R, 9), expect.closeTo(t.sd, 9), expect.closeTo(z2.R, 9), expect.closeTo(z2.sd, 9)]);
    const f4 = formulasAt(idx('sfera'), states, env);
    const up = Math.sin(rad(80));
    expect(f4[0].result.value).toBeCloseTo(3 * up, 9);
    expect(f4[1].result.value).toBeCloseTo(up, 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
});

it('teksty kroków zawierają policzone liczby (ze znakiem po liczbie)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  for (const part of ['137,5°', '2,5°', '7,841']) expect(what('strzalki')).toContain(part);
  for (const part of ['0,980', '0,020', '11,5°', '0,746', '43,8°', '164,7°']) expect(what('rozrzut')).toContain(part);
  for (const part of ['κ = 25,4', 'κ = 2,3']) expect(what('dzwon')).toContain(part);
  for (const part of ['2,9544', '0,985', '120°', '80°']) expect(what('sfera')).toContain(part);
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

it('predykcje: typowe pomyłki nigdy nie są „blisko”, trafienia są trafione', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const dir = lesson.steps[idx('strzalki')].predict as PredictTask;
  const st1 = states[idx('strzalki') + 1];
  expect(dir.reveal('zero', st1, env).verdict).toBe('trafione');
  expect(dir.reveal('bok', st1, env).verdict).toBe('daleko');
  expect(dir.reveal('tyl', st1, env).verdict).toBe('daleko');
  const spread = lesson.steps[idx('rozrzut')].predict as PredictTask;
  const st2 = states[idx('rozrzut') + 1];
  const verdicts = Object.fromEntries([120, 90, 60, 50, 44, 38, 30, 10].map((g) => [g, spread.reveal(g, st2, env).verdict]));
  expect(verdicts).toEqual({ 120: 'daleko', 90: 'daleko', 60: 'daleko', 50: 'blisko', 44: 'trafione', 38: 'blisko', 30: 'daleko', 10: 'daleko' });
  expect(spread.reveal(44, st2, env).truthText).toBe('43,8°');
  // komentarze pokazują się przed tekstem kroku 2: bez terminów, które ten krok dopiero wprowadza
  for (const g of [120, 60, 44, 10]) expect(spread.reveal(g, st2, env).comment, String(g)).not.toMatch(/odchylenie kołowe|R̄|Odchylenie/);
  expect(spread.reveal(44, st2, env).comment).toContain('ma długość 0,746, a to daje rozrzut 43,8°');
});

it('poprawki po recenzji: scena predykcji, arcus tangens, numeracja kątów, pytanie bez odnośnika', () => {
  const z2 = task('12.9-z2') as PredictTask;
  expect(z2.prompt).not.toMatch(/Na scenie widać/);
  expect(z2.prompt).toContain('zobaczysz na scenie po odpowiedzi');
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const note = formulasAt(idx('strzalki'), states, env).map((f) => f.note ?? '').join(' ');
  expect(note).toContain('arcus tangens (0,0437) = 2,5°');
  expect(resolveText(lesson.question, states[0], env)).not.toContain('[[');
  expect(lesson.traps[0].watch).toContain('numeracji sprzed obrotu');
  expect(lesson.sandbox.intro).toContain('numeracji sprzed obrotu');
  expect((task('12.9-z3') as FindErrorTask).hints[1]).not.toMatch(/rozrzut|3D/);
});

it('zadanie 1: klucz 7,1°, zaokrąglenia przyjęte, pomyłki rozpoznane', () => {
  const z1 = task('12.9-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(7.0736, 3);
  for (const ok of ['7,1°', '7,1 °', '7,07', '7', '7,3']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['151', '−172,9', '187,1', '82,9', '0', '90']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(gradeTask(z1, '151').details.join(' ')).toContain('zwykła średnia');
  expect(gradeTask(z1, '−172,9').details.join(' ')).toContain('przeciwną');
  expect(gradeTask(z1, '82,9').details.join(' ')).toContain('zamienione');
  // sumy z rozwiązania: z pokazanych składników
  const sums = z1.solution.slice(1, 3).map((line) => richToPlain(line));
  expect(sums[0]).toContain('= 4,72641');
  expect(sums[1]).toContain('= 0,58649');
});

it('zadanie 2: R̄ po odwróceniu dwóch graczy', () => {
  const z2 = task('12.9-z2') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  const state = z2.demo!.init(env);
  expect(z2.reveal(0.2, state, env).truthText).toBe('0,197');
  const verdicts = Object.fromEntries([0.6, 0.45, 0.25, 0.2, 0.15, 0.1, 0.8].map((g) => [g, z2.reveal(g, state, env).verdict]));
  expect(verdicts).toEqual({ 0.6: 'daleko', 0.45: 'daleko', 0.25: 'blisko', 0.2: 'trafione', 0.15: 'trafione', 0.1: 'blisko', 0.8: 'daleko' });
  expect(z2.reveal(0.6, state, env).comment).toContain('liczy graczy');
  expect(z2.reveal(0.2, state, env).comment).toContain('333,1°');
});

it('zadanie 3: błędne są fragmenty 2 i 3', () => {
  const z3 = task('12.9-z3') as FindErrorTask;
  expect(z3.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
  expect(gradeTask(z3, ['s2', 's3']).correct).toBe(true);
  expect(gradeTask(z3, ['s2']).correct).toBe(false);
  expect(gradeTask(z3, ['s1', 's2', 's3']).correct).toBe(false);
  expect(z3.segments[1].text).toContain('164,7°');
  expect(z3.segments[1].why).toContain('11,5°');
});

// ───────────────────────────── krok 3: dzwon i kropki z modelu ─────────────────────────────

it('krok 3: kropki z modelu (ziarna 1–20) i suwak κ na siatce', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const sim = states[idx('dzwon') + 1].sim;
    expect(sim.length).toBe(60);
    expect(sim.every((a) => a >= 0 && a < 360)).toBe(true);
    expect(dist(loops([...sim]).mean, 2.5)).toBeLessThan(10); // κ = 25,4: średnia ze 60 kropek leży blisko 2,5°
  }
  for (const kappa of [0, 0.5, 1, 2.5, 5, 10, 25.4, 40, 50]) {
    const { states, env, views } = runSteps(lesson, DEFAULT, { kappa }, ANSWERS);
    const k = idx('dzwon');
    const fs = formulasAt(k, states, env);
    expect(fs.length).toBe(kappa < 1 ? 0 : 1);
    for (const f of fs) expect(expectArithmetic(formulaText(f), `κ = ${kappa}`)).toBe(1);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `κ ${kappa}/${i}`)).toEqual([]));
    const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(text).toContain(`κ = ${kappa.toFixed(1).replace('.', ',')}`);
  }
  // κ = 0 → krzywa płaska: wszystkie wysokości równe
  const flat = lesson.view(runSteps(lesson, DEFAULT, { kappa: 0 }, ANSWERS).states[idx('dzwon') + 1], makeEnv(DEFAULT, { kappa: 0 }));
  const curve = flat.actors.find((a) => a.id === 'dzwon');
  const ys = curve && curve.kind === 'lines' ? curve.series[0].points.map((p) => p[1]) : [];
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1e-9);
});

// ───────────────────────────── piaskownica i pułapki ─────────────────────────────

it('piaskownica: zwykła średnia zależy od położenia zera, średni kierunek nie (8 ziaren)', () => {
  const sb = lesson.sandbox as Demo<{ angles: number[] }>;
  const stats = (seed: number, params: Record<string, number | boolean>, shift: number): { plain: number; circ: number } => {
    const env = makeEnv(seed, params);
    const angles = sb.init(env).angles;
    const shifted = angles.map((a) => (a + shift) % 360);
    const plain = (shifted.reduce((s, a) => s + a, 0) / angles.length - shift + 360) % 360;
    return { plain, circ: ((loops(angles).mean % 360) + 360) % 360 };
  };
  let farAt0 = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const at0 = stats(seed, { mu: 0, kappa: 25.4, n: 8 }, 0);
    if (dist(at0.plain, 0) > 30) farAt0++;
    expect(dist(at0.circ, 0)).toBeLessThan(25);
    expect(dist(stats(seed, { mu: 0, kappa: 25.4, n: 8 }, 180).plain, 0)).toBeLessThan(25); // zero skali obrócone: zwykła średnia „trafia”
    expect(dist(stats(seed, { mu: 180, kappa: 25.4, n: 8 }, 0).plain, 180)).toBeLessThan(25);
  }
  expect(farAt0).toBeGreaterThanOrEqual(6);
  for (let seed = 1; seed <= 8; seed++) {
    const env = makeEnv(seed, { n: 100, opposite: true, kappa: 25.4 });
    expect(loops(sb.init(env).angles).R).toBeLessThan(0.1);
  }
});

it('pułapka 1: obrót zera zmienia zwykłą średnią i odchylenie, nie średni kierunek ani odchylenie kołowe', () => {
  const demo = lesson.traps[0].demo as Demo<unknown>;
  const read = (obrot: boolean): Record<string, string> => {
    const env = makeEnv(DEFAULT, { obrot });
    return Object.fromEntries(demo.readouts!(demo.init(env), env).map((r) => [r.label, r.text]));
  };
  const a = read(false), b = read(true);
  expect([a['zwykła średnia kątów'], a['zwykłe odchylenie standardowe']]).toEqual(['137,5°', '164,7°']);
  expect([b['zwykła średnia kątów'], b['zwykłe odchylenie standardowe']]).toEqual(['2,5°', '11,5°']);
  expect([a['średni kierunek'], a['odchylenie kołowe']]).toEqual([b['średni kierunek'], b['odchylenie kołowe']]);
  expect(a['odchylenie kołowe']).toBe('11,5°');
  expect(lesson.traps[0].body).toContain('11,5°');
});

it('pułapka 2: R̄ wektorów = sinus pochylenia, przy 0° brak średniego kierunku', () => {
  const demo = lesson.traps[1].demo as Demo<unknown>;
  for (const pochylenie of [0, 1, 10, 30, 45, 60, 80, 89]) {
    const env = makeEnv(DEFAULT, { pochylenie });
    const rs = demo.readouts!(demo.init(env), env);
    const r = rs.find((x) => x.label === 'wektorami: R̄')!;
    expect(r.value).toBeCloseTo(Math.sin(rad(pochylenie)), 9);
    expect(rs.find((x) => x.label === 'wektorami: średni kierunek')!.text).toBe(pochylenie === 0 ? 'brak (wektory się znoszą)' : 'pionowo w górę');
    expect(rs.find((x) => x.label === 'osobno: średnie odchylenie')!.text).toContain('0,000');
  }
  const at80 = demo.readouts!(demo.init(makeEnv(DEFAULT, { pochylenie: 80 })), makeEnv(DEFAULT, { pochylenie: 80 }));
  expect(at80.find((x) => x.label === 'wektorami: R̄')!.text).toBe('0,985');
});

// ───────────────────────────── obrazy, animacje, słownik ─────────────────────────────

it('podpisy w kadrze: kroki, κ skrajne, piaskownica, pułapki, sceny zadań', () => {
  for (const seed of SEEDS) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const n of [5, 500]) for (const sphere of [false, true]) for (const flip of [false, true]) {
    const env = makeEnv(DEFAULT, { n, sphere, flip });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n} sfera=${sphere} flip=${flip}`)).toEqual([]);
  }
  const rot = lesson.traps[0].demo as Demo<unknown>;
  for (const obrot of [false, true]) {
    const env = makeEnv(DEFAULT, { obrot });
    expect(labelProblems(rot.view(rot.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `obrot=${obrot}`)).toEqual([]);
  }
  const pit = lesson.traps[1].demo as Demo<unknown>;
  for (const pochylenie of [0, 45, 80, 89]) {
    const env = makeEnv(DEFAULT, { pochylenie });
    expect(labelProblems(pit.view(pit.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pochylenie=${pochylenie}`)).toEqual([]);
  }
  for (const id of ['12.9-z1', '12.9-z2']) {
    const demo = (task(id) as unknown as { demo: Demo<unknown> }).demo;
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, id)).toEqual([]);
  }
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
    // strzałki graczy mają w każdej klatce stałą liczbę punktów
    const players = step.animate.frame(states[k], states[k + 1], 0.5, env).actors.find((a) => a.id === 't-gracze');
    expect(players && players.kind === 'lines' && players.series.length > 0 && players.series.every((x) => x.points.length === 9)).toBe(true);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  // lead nie zdradza wyniku
  expect(String(lesson.steps[0].animate!.lead)).not.toMatch(/\d/);
});

it('odnośniki [[…]] trafiają w słownik, a pięć nowych haseł istnieje', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.formulas?.(states[k + 1], env).map((f) => f.note ?? '') ?? [])])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((x) => x.why));
    if (t.kind === 'liczbowe') texts.push(...t.solution, ...(t.mistakes ?? []).map((m) => m.message));
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['średni kierunek', 'wariancja kołowa', 'odchylenie kołowe', 'rozkład von Misesa', 'parametr skupienia']) expect(findTerm(id), id).toBeDefined();
  // pierwsze użycie terminu: hasło jest znane dopiero po kroku, który je wprowadza
  expect(richToPlain(lesson.steps[0].predict!.prompt)).not.toMatch(/średni kierunek|odchylenie kołowe|wariancj|von Mises|κ/);
  expect(richToPlain(lesson.steps[1].predict!.prompt)).not.toMatch(/odchylenie kołowe|wariancj|von Mises|κ|R̄/);
});
