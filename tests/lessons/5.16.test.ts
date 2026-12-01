import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, NumericTask, PredictTask, Task, MethodTask, SceneSpec, BlocksSpec } from '../../src/engine/types';
import lesson, { PREDICT_JITTER, PREDICT_SHARES, SCHEMAT, type State } from '../../src/lessons/5.16/lesson';
import { Rng } from '../../src/stats/rng';
import { ZONES, generateTrajectory, sampleEveryInterval, sampleOnMovement, trackPathLength, type TrueTrajectory, type Track } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SHARES]: 'zanizone', [PREDICT_JITTER]: 14 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const textOf = (k: number, st: State[], env: ReturnType<typeof makeEnv>, which: 'what' | 'why'): string => richToPlain(resolveText(lesson.steps[k][which], st[k + 1], env));
const blocks = (v: SceneSpec, id: string): BlocksSpec => v.actors.find((a) => a.id === id) as BlocksSpec;

// niezależna droga: generator i funkcje zapisu wprost z src/world (bez model.ts lekcji)
const traj = (seed: number): TrueTrajectory => generateTrajectory({ duration: 600, dt: 0.05 }, new Rng(seed, 0));
const ruchTrack = (t: TrueTrajectory, beat?: number): Track => sampleOnMovement(t, { minDistance: 0.5, checkInterval: 0.05, heartbeat: beat });
function sharesOf(track: Track): { counts: number[]; secs: number[] } {
  const ids = ZONES.map((z) => z.id), counts = ids.map(() => 0), secs = ids.map(() => 0);
  for (let i = 0; i < track.times.length; i++) {
    const z = ids.indexOf(track.zones[i]!);
    counts[z]++;
    secs[z] += (i + 1 < track.times.length ? track.times[i + 1] : track.duration) - track.times[i];
  }
  return { counts, secs };
}

it('przeliczenie inną drogą (3 ziarna): wiersze okresowe, udziały z wierszy i ważone czasem', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t = traj(seed), track = ruchTrack(t), { counts, secs } = sharesOf(track);
    const f1 = formulasAt(idx('budzet'), states, env)[0];
    expect(f1.result.value).toBe(Math.floor(600 / 0.5 + 1e-9) + 1);
    const [byRows, weighted] = formulasAt(idx('postoje'), states, env);
    const n = track.times.length;
    // strefa, która traci najwięcej: najmniejsza różnica „z wierszy − prawda”
    const diff = ZONES.map((z, k) => counts[k] / n - t.truth.timeShares[z.id]);
    const loss = diff.indexOf(Math.min(...diff));
    expect(byRows.result.label).toContain(ZONES[loss].name);
    expect(byRows.result.value).toBeCloseTo(counts[loss] / n, 9);
    expect(weighted.result.value).toBeCloseTo(Math.round(secs[loss] * 10) / 10 / 600, 9);
    expect(weighted.result.value).toBeCloseTo(secs[loss] / 600, 3);
    const f3 = formulasAt(idx('puls'), states, env)[0], np = ruchTrack(t, 5).times.length;
    expect(f3.result.value).toBe(np);
    expect((f3.expr[0] as { value: number }).value).toBe(n);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(0);
  }
});

it('twierdzenia z kroków: ważenie czasem poprawia udziały, puls skraca ciszę i dodaje wiersze, FPS (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const t = traj(seed), r = ruchTrack(t), p = ruchTrack(t, 5);
    const gap = (x: Track): number => { let m = 0; for (let i = 1; i < x.times.length; i++) m = Math.max(m, x.times[i] - x.times[i - 1]); return m; };
    expect(p.times.length, `ziarno ${seed}: puls dodaje wiersze`).toBeGreaterThan(r.times.length);
    expect(gap(p), `ziarno ${seed}: najdłuższy odstęp z pulsem`).toBeLessThanOrEqual(5 + 0.06);
    const sr = sharesOf(r), n = r.times.length;
    let eRows = 0, eTime = 0;
    ZONES.forEach((z, k) => { eRows += Math.abs(sr.counts[k] / n - t.truth.timeShares[z.id]); eTime += Math.abs(sr.secs[k] / 600 - t.truth.timeShares[z.id]); });
    expect(eRows / 2 * 100, `ziarno ${seed}: błąd z wierszy większy niż ważony`).toBeGreaterThan((eTime / 2) * 100);
    const diffs = ZONES.map((z, k) => sr.counts[k] / n - t.truth.timeShares[z.id]);
    expect(Math.min(...diffs)).toBeLessThan(0);
    expect(Math.max(...diffs)).toBeGreaterThan(0);
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = textOf(idx('dobor'), states, env, 'what');
    const m = /kolejne sekundy różnią się najwyżej o (\d+),(\d)/.exec(d);
    expect(m, `ziarno ${seed}: brak liczby o zmianie FPS`).not.toBeNull();
    expect(Number(`${m![1]}.${m![2]}`)).toBeLessThan(5);
    const wiersze = /dałoby w tych \d+ sekundach ([\d   ]+) wiersz/.exec(d);
    expect(wiersze, `ziarno ${seed}: liczba wierszy przy zmianie o 5`).not.toBeNull();
    expect(Number(wiersze![1].replace(/\D/g, '')), `ziarno ${seed}: zalew szumu`).toBeGreaterThan(50);
  }
});

it('kotwice z 200 sesji odtworzone z 50 sesji (±10%; błędy ±15%)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const N = 50, acc = { oRows: 0, rRows: 0, pRows: 0, r1Rows: 0, oRat: 0, rRat: 0, pRat: 0, r1Rat: 0, jRat: 0, eRows: 0, eTime: 0, eRows1: 0 };
  for (let seed = 1; seed <= N; seed++) {
    const t = traj(seed), L = t.truth.pathLength;
    const o = sampleEveryInterval(t, { interval: 0.5 }), j = sampleEveryInterval(t, { interval: 0.5, clockJitterSd: 0.05 }, new Rng(seed, 1));
    const r = ruchTrack(t), p = ruchTrack(t, 5), r1 = sampleOnMovement(t, { minDistance: 1, checkInterval: 0.05 });
    acc.oRows += o.times.length; acc.rRows += r.times.length; acc.pRows += p.times.length; acc.r1Rows += r1.times.length;
    acc.oRat += trackPathLength(o) / L; acc.rRat += trackPathLength(r) / L; acc.pRat += trackPathLength(p) / L; acc.r1Rat += trackPathLength(r1) / L; acc.jRat += trackPathLength(j) / L;
    for (const [tr, key] of [[r, 'eRows'], [r1, 'eRows1']] as const) {
      const s = sharesOf(tr), n = tr.times.length;
      let e = 0;
      ZONES.forEach((z, k) => { e += Math.abs(s.counts[k] / n - t.truth.timeShares[z.id]); });
      acc[key] += (e / 2) * 100;
    }
    const s = sharesOf(r);
    let e = 0;
    ZONES.forEach((z, k) => { e += Math.abs(s.secs[k] / 600 - t.truth.timeShares[z.id]); });
    acc.eTime += (e / 2) * 100;
  }
  const a = Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v / N]));
  const near = (x: number, target: number, tol: number): void => expect(Math.abs(x / target - 1), `${x} wobec ${target}`).toBeLessThanOrEqual(tol);
  expect(a.oRows).toBe(1201);
  near(a.rRows, 1078, 0.1); near(a.pRows, 1094, 0.1); near(a.r1Rows, 507, 0.1);
  near(a.oRat, 0.96, 0.1); near(a.rRat, 0.926, 0.1); near(a.pRat, 0.931, 0.1); near(a.r1Rat, 0.839, 0.1); near(a.jRat, 0.959, 0.1);
  near(a.eRows, 3.6, 0.15); near(a.eRows1, 4.2, 0.15); near(a.eTime, 0.4, 0.3);
  expect(a.pRows - a.rRows, 'puls dodaje kilkanaście wierszy').toBeGreaterThan(8);
  expect(a.pRows - a.rRows).toBeLessThan(30);
});

it('przebieg domyślny (ziarno 1): liczby ze specyfikacji i teksty', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const t = traj(DEFAULT);
  expect(t.truth.pathLength).toBeCloseTo(646.1, 1);
  expect(t.truth.stopTime).toBeCloseTo(131.9, 1);
  const s1 = textOf(idx('budzet'), states, env, 'what');
  expect(s1.replace(/[  ]/g, ' ')).toContain('1 201 wierszy');
  const nRuch = ruchTrack(t).times.length;
  expect(s1.replace(/[  ]/g, ' ')).toContain(`${Math.floor(nRuch / 1000)} ${String(nRuch % 1000).padStart(3, '0')} wierszy`);
  expect(resolveText(lesson.steps[idx('budzet')].what, states[1], env)).toContain('[[próbkowanie okresowe]]');
  expect(richToPlain(resolveText(lesson.steps[idx('postoje')].what, states[2], env))).toContain('punktu procentowego');
  // błąd udziałów to połowa sumy różnic BEZ ZNAKU (suma różnic ze znakiem jest zawsze 0)
  expect(richToPlain(resolveText(lesson.steps[idx('postoje')].what, states[2], env))).toContain('połowa sumy różnic bez znaku');
  const s4 = textOf(idx('drzenie'), states, env, 'what');
  expect(s4).toContain('1,414 × 0,05 = 0,071 s');
  expect(s4).toContain('0,071 / 0,5 = 14%');
  expect(views[idx('budzet') + 1].actors.length).toBeGreaterThan(10);
  const kreski = blocks(views[idx('budzet') + 1], 'kreski').items.length;
  expect(kreski).toBe(ruchTrack(t).times.length);
});

it('przełącznik schematu w kroku 1 pokazuje zapis okresowy', () => {
  const okres = runSteps(lesson, DEFAULT, { [SCHEMAT]: 'okresowo' }, ANSWERS);
  expect(blocks(okres.views[1], 'kreski').items.length).toBe(1201);
  const ruch = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(blocks(ruch.views[1], 'kreski').items.length).toBeLessThan(1201);
  // równe odstępy w zapisie okresowym: wszystkie kreski w jednakowych odstępach (drżenie 0,05 s mniejsze niż 0,5 s)
  const xs = blocks(okres.views[1], 'kreski').items.map((i) => i.pos[0]).sort((a, b) => a - b);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.6 * (20 / 600));
});

it('predykcje: nazwane pomyłki nigdy nie są „blisko”', () => {
  const pShares = lesson.steps[idx('postoje')].predict as PredictTask, pJ = lesson.steps[idx('drzenie')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(pShares.reveal('dobre', states[idx('postoje') + 1], env).verdict).toBe('daleko');
    expect(pShares.reveal('zawyzone', states[idx('postoje') + 1], env).verdict).toBe('daleko');
    expect(pShares.reveal('zanizone', states[idx('postoje') + 1], env).verdict).toBe('trafione');
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), s = states[idx('drzenie') + 1];
  for (const g of [1, 2, 9, 10, 11]) expect(pJ.reveal(g, s, env).verdict, `odpowiedź ${g}`).toBe('daleko');
  for (const g of [13, 14, 15, 16]) expect(pJ.reveal(g, s, env).verdict, `odpowiedź ${g}`).toBe('trafione');
  expect(pJ.reveal(12, s, env).verdict).toBe('blisko');
  expect(pJ.reveal(25, s, env).verdict).toBe('daleko');
});

it('terminy nie padają przed wprowadzeniem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const early = (k: number): string => [textOf(k, states, env, 'what'), textOf(k, states, env, 'why')].join(' ');
  for (const k of [idx('budzet'), idx('postoje')]) expect(early(k), `krok ${k + 1}`).not.toMatch(/puls|bicie serca|drżenie|jitter/i);
  expect(richToPlain((lesson.steps[idx('postoje')].predict as PredictTask).prompt as string)).not.toMatch(/puls|bicie serca|drżenie|jitter/i);
  expect(early(idx('puls'))).not.toMatch(/drżenie|jitter/i);
  expect(richToPlain(resolveText(lesson.question, states[0], env))).not.toMatch(/\[\[/);
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('5.16-z2') as NumericTask, z3 = task('5.16-z3') as NumericTask;
  expect(z2.answer).toBe(174); // 220 − 46
  expect(gradeTask(z2, '174 s').correct).toBe(true);
  expect(gradeTask(z2, '60').correct).toBe(false);
  expect(JSON.stringify(gradeTask(z2, '60').details)).toContain('udział wierszy');
  expect(JSON.stringify(gradeTask(z2, '182').details)).toContain('następnego wiersza');
  expect(z2.mistakes!.map((m) => m.value)).toEqual([60, 182]); // 1 / 5 × 300 oraz 228 − 46
  expect(z3.answer).toBeCloseTo(Math.SQRT2 * 0.05 / 0.5 * 1.4, 9);
  expect(z3.answer).toBeCloseTo(0.198, 3);
  expect(gradeTask(z3, '0,2').correct).toBe(true);
  expect(gradeTask(z3, '0,198 m/s').correct).toBe(true);
  expect(gradeTask(z3, '0,14').correct).toBe(false);
  expect(JSON.stringify(gradeTask(z3, '0,14').details)).toContain('jednego końca');
  expect(JSON.stringify(gradeTask(z3, '0,1414').details)).toContain('bez pomnożenia');   // błąd względny bez prędkości
  expect(JSON.stringify(gradeTask(z3, '14,1').details)).toContain('w procentach');
  const z1 = task('5.16-z1') as MethodTask;
  expect(z1.scenarios.map((s) => s.correct)).toEqual(['zmiana', 'okno', 'zdarz', 'okres', 'zdarz']);
  const z4 = task('5.16-z4') as { segments: Array<{ id: string; isError: boolean }> };
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
});

it('pułapki: przełączniki liczą i działają', () => {
  const [p1, p2] = lesson.traps;
  const env = (params: Record<string, number | boolean | string>): ReturnType<typeof makeEnv> => makeEnv(DEFAULT, params);
  const wiersze = (e: ReturnType<typeof makeEnv>): string => JSON.stringify(p1.demo!.readouts!(p1.demo!.init(e), e));
  const e0 = env({}), e1 = env({ wazone: true });
  const err = (e: ReturnType<typeof makeEnv>): number => p1.demo!.readouts!(p1.demo!.init(e), e).find((r: { label: string }) => r.label === 'błąd udziałów')!.value!;
  expect(err(e0)).toBeGreaterThan(err(e1));
  expect(wiersze(env({ 'okresowo-zamiast': true })).replace(/[  ]/g, ' ').replace(/\u202f/g, ' ')).toContain('1 201');
  expect(err(env({ 'okresowo-zamiast': true }))).toBeLessThan(err(e0));
  const tail = (e: ReturnType<typeof makeEnv>): number => p2.demo!.readouts!(p2.demo!.init(e), e).find((r: { label: string }) => r.label === 'zaniżenie długości sesji')!.value!;
  for (let seed = 1; seed <= 20; seed++) {
    const a = makeEnv(seed, { 'stoi-przed-koncem': 40 }), b = makeEnv(seed, { 'stoi-przed-koncem': 40, 'puls-w-pulapce': true });
    expect(tail(b), `ziarno ${seed}: z pulsem`).toBeLessThanOrEqual(5 + 0.06);
    expect(tail(a), `ziarno ${seed}: bez pulsu`).toBeGreaterThanOrEqual(tail(b));
  }
});

it('piaskownica: próg 0 daje zapis co krok sprawdzania, drżenie i widok prędkości', () => {
  const e0 = makeEnv(DEFAULT, { prog: 0 });
  const d0 = lesson.sandbox.init(e0), ro = lesson.sandbox.readouts!(d0, e0);
  expect(ro[0].value).toBe(12001); // 600 / 0,05 + 1
  const e1 = makeEnv(DEFAULT, { schemat: 'okresowo', krok: 0.5, planowany: true, widok: 'predkosci' });
  const d1 = lesson.sandbox.init(e1), r1 = lesson.sandbox.readouts!(d1, e1);
  expect(r1[0].value).toBe(1201);
  const rms = r1[r1.length - 1].value!;
  expect(rms).toBeGreaterThan(0.12);
  expect(rms).toBeLessThan(0.16);
  const e2 = makeEnv(DEFAULT, { schemat: 'okresowo', krok: 0.5, planowany: false });
  expect(lesson.sandbox.readouts!(lesson.sandbox.init(e2), e2).pop()!.value).toBe(0);
  // domyślne ustawienia piaskownicy = krok 3 (przy ruchu): te same liczby
  const e3 = makeEnv(DEFAULT, {}), { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const rows = lesson.sandbox.readouts!(lesson.sandbox.init(e3), e3)[0].value!;
  expect(rows).toBe((formulasAt(idx('puls'), states, env)[0].expr[0] as { value: number }).value);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const schemat of ['okresowo', 'ruch', 'puls']) {
    for (const widok of ['sesja', 'predkosci']) {
      for (const extra of [{ krok: 0.05, prog: 0, puls: 1, drzenie: 0.2, planowany: true }, { krok: 5, prog: 3, puls: 30, drzenie: 0, planowany: false }, {}] as Array<Record<string, number | boolean>>) {
        const env = makeEnv(DEFAULT, { schemat, widok, ...extra });
        expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${schemat}/${widok}/${JSON.stringify(extra)}`)).toEqual([]);
      }
    }
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo!;
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const params of (demo === lesson.traps[0].demo
        ? [{}, { wazone: true }, { 'okresowo-zamiast': true }, { wazone: true, 'okresowo-zamiast': true }]
        : [{}, { 'puls-w-pulapce': true }, { 'stoi-przed-koncem': 0 }, { 'stoi-przed-koncem': 40, 'puls-w-pulapce': true }]) as Array<Record<string, number | boolean>>) {
        const env = makeEnv(seed, params);
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${seed}/${JSON.stringify(params)}`)).toEqual([]);
      }
    }
  }
  for (const t of lesson.tasks) {
    const d = (t as { demo?: { init: (e: ReturnType<typeof makeEnv>) => unknown; view: (s: unknown, e: ReturnType<typeof makeEnv>) => SceneSpec } }).demo;
    if (!d) continue;
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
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
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt as string, t.explanation as string, ...(t.hints as string[]));
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt as string, s.predict.explanation as string, ...(s.predict.hints as string[]));
  for (const tr of lesson.traps) texts.push(tr.claim as string, tr.body as string, tr.watch as string);
  const m1 = lesson.tasks.find((t) => t.id === '5.16-z1') as MethodTask;
  for (const sc of m1.scenarios) texts.push(sc.text as string, sc.why as string);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: liczby obok siebie z tych samych zaokrągleń, budżet warunkowo, podpis zapisu okresowego', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const num = (t: string): number => Number(t.replace(/[\s  %]/g, '').replace(',', '.').replace('−', '-').replace('+', ''));
  const [p1, p2] = lesson.traps;
  for (let seed = 1; seed <= 30; seed++) {
    // krok 6: „mieści się w budżecie” tylko wtedy, gdy naprawdę się mieści
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t6 = textOf(idx('odpowiedz'), states, env, 'what').replace(/[  ]/g, ' ');
    const rowsP = num(t6.match(/w tej sesji ([\d ]+) wiersz/)![1]);
    expect(t6.includes('mieści się w budżecie'), `ziarno ${seed}: ${rowsP} wierszy`).toBe(rowsP <= 1200);
    if (seed > 10) continue;
    // krok 2 (predykcja): różnica = różnica pokazanych udziałów
    const p = lesson.steps[idx('postoje')].predict as PredictTask, c = p.reveal('zanizone', states[idx('postoje') + 1], env).comment;
    for (const m of c.matchAll(/([\d,]+)% z liczby wierszy wobec ([\d,]+)% prawdziwego czasu \(([−\d,]+) punktu|([\d,]+)% wobec ([\d,]+)% \(\+([\d,]+)\)/g)) {
      const [a, b, d] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
      expect(num(d), `ziarno ${seed}: ${m[0]}`).toBeCloseTo(num(a) - num(b), 6);
    }
    // pułapka 1: tabela, różnice z pokazanych udziałów, bez „−0,0”
    for (const params of [{}, { wazone: true }, { 'okresowo-zamiast': true }] as Array<Record<string, boolean>>) {
      const e = makeEnv(seed, params), v = p1.demo!.view(p1.demo!.init(e), e);
      const tab = (v.overlays ?? []).find((o) => o.id === 'metoda') as { rows: Array<{ header: string; cells: Array<{ text: string }> }> };
      for (const r of tab.rows.slice(0, -1)) {
        const [t, w, d] = r.cells.map((x) => x.text);
        expect(d, `ziarno ${seed}, ${r.header}`).not.toMatch(/^[−+]0,0$/);
        expect(num(d), `ziarno ${seed}, ${r.header}`).toBeCloseTo(num(w) - num(t), 6);
      }
    }
    // pułapka 2: zaniżenie = różnica pokazanych czasów
    for (const stoi of [0, 20, 40]) {
      const e = makeEnv(seed, { 'stoi-przed-koncem': stoi }), ro = p2.demo!.readouts!(p2.demo!.init(e), e);
      const [end, last, gap] = ro.slice(0, 3).map((r: { text: string }) => num(r.text.replace(' s', '')));
      expect(gap, `ziarno ${seed}, postój ${stoi}`).toBeCloseTo(end - last, 6);
    }
  }
  const eOk = makeEnv(DEFAULT, { 'okresowo-zamiast': true });
  expect(p1.demo!.view(p1.demo!.init(eOk), eOk).caption).toContain('zgadza się z prawdą');
  const e0 = makeEnv(DEFAULT, {});
  expect(p1.demo!.view(p1.demo!.init(e0), e0).caption).toContain('strefy z postojami tracą');
});
