import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CAUSE, PREDICT_SHARE, type State } from '../../src/lessons/5.11/lesson';
import { RHYTHM } from '../../src/lessons/5.11/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_CAUSE]: 'sampler', [PREDICT_SHARE]: 78 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const setupOf = (seed: number): State => lesson.setup(makeEnv(seed, {}));
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const meanOf = (xs: readonly number[]): number => sum(xs) / xs.length;
const sdOf = (xs: readonly number[]): number => { const m = meanOf(xs); return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1)); };
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

it('tytuł z specyfikacji i wymagania', () => {
  expect(lesson.title).toBe('Przycięć ubyło pięć razy — poprawka czy sampler?');
  expect(lesson.requires).toEqual(['5.9']);
  expect(lesson.level).toBe('pogłębienie');
});

it('przeliczenie inną drogą (3 ziarna): odtworzone dni i średnia z surowych liczb', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const sr = states[idx('wagi') + 1].series;
    const [f13, f15] = formulasAt(idx('wagi'), states, env);
    expect(f13.result.value).toBeCloseTo(sr.saved[12] * 10, 6);
    expect(f15.result.value).toBeCloseTo(sr.saved[14] * 50, 6);
    expect(sr.restored[12]).toBeCloseTo(sr.saved[12] * 10, 4);
    expect(sr.restored[20]).toBeCloseTo(sr.saved[20] * 50, 4);
    expect(sr.restored[13]).toBeCloseTo(sr.splitBefore * 10 + sr.splitAfter * 50, 4);
    expect(formulasAt(idx('zapis'), states, env)[0].result.value).toBeCloseTo(sr.restored[13], 4);
    let total = 0;
    for (const v of states[idx('odpowiedz') + 1].series.restored) total += v;
    const f = formulasAt(idx('odpowiedz'), states, env)[0];
    expect(f.expr[0] as unknown as { value: number }).toMatchObject({ value: Math.round(total) });
    expect(f.result.value).toBe(Math.round(Math.round(total) / 28));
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
    expect(found).toBeGreaterThan(15);
  }
});

it('przebieg domyślny: kotwice z ziarna domyślnego', () => {
  const s = setupOf(DEFAULT), sv = s.series;
  const before = meanOf(sv.saved.slice(0, 13)), after = meanOf(sv.saved.slice(14));
  expect(Math.abs(before - 4800)).toBeLessThan(20);
  expect(Math.abs(after - 960)).toBeLessThan(8);
  expect(Math.abs(sv.saved[13] - 3200)).toBeLessThan(60);
  expect(Math.abs(s.kept.others - 424.25)).toBeLessThan(10);
  expect(sv.truth.every((v) => v === 48000)).toBe(true);
});

it('poprawki recenzji: etykiety wag bez „=”, rozrzut w całych, odmiana „zostały/zostało”', () => {
  const sp = (t: string): string => t.replace(/ /g, ' ');
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const raw = formulasAt(idx('wagi'), states, env), fs = raw.map((f) => sp(formulaText(f)));
    for (const f of raw) for (const t of [f.result, ...f.expr]) if (typeof t !== 'string') expect(t.label, t.label).not.toContain('=');
    expect(raw[0].expr[2]).toMatchObject({ label: 'waga (1 / szansa przed zmianą)' });
    expect(fs[2]).toBe('65,73 × 10 = 657');
    expect(fs[3]).toBe('30,67 × 50 = 1 534');
    const why = sp(richToPlain(resolveText(lesson.steps[idx('wagi')].why, states[idx('wagi') + 1], env)));
    expect(why).toContain('(typowy rozrzut dnia 657 przed zmianą, 1 534 po niej)');
    const k = states[idx('slad') + 1].kept.others;
    const what = sp(richToPlain(resolveText(lesson.steps[idx('slad')].what, states[idx('slad') + 1], env)));
    const last = k % 10, tens = Math.floor(k / 10) % 10;
    const verb = k === 1 ? 'została' : last >= 2 && last <= 4 && tens !== 1 ? 'zostały' : 'zostało';
    expect(what).toContain(`z 8 485 sesji bez awarii ${verb} `);
    expect(what).toContain('bliski prawdziwemu (15,15%)');
  }
  expect(sp(JSON.stringify(lesson.tasks))).toContain('to 657 przed zmianą i 1 534 po niej');
});

it('kotwice rachunkowe: 3 200 w dniu zmiany, rozrzut 65,7 i 30,7, odtworzone × 10 i × 50 (30 ziaren)', () => {
  const sets = SEEDS.map((seed) => setupOf(seed).series);
  expect(Math.abs(meanOf(sets.map((s) => s.saved[13])) - 3200)).toBeLessThan(40);
  expect(Math.abs(meanOf(sets.map((s) => s.splitBefore)) - 2800)).toBeLessThan(35);
  expect(Math.abs(meanOf(sets.map((s) => s.splitAfter)) - 400)).toBeLessThan(15);
  const savedBefore = sets.flatMap((s) => s.saved.slice(0, 13)), savedAfter = sets.flatMap((s) => s.saved.slice(14));
  expect(Math.abs(meanOf(savedBefore) - 4800)).toBeLessThan(20);
  expect(Math.abs(meanOf(savedAfter) - 960)).toBeLessThan(10);
  expect(Math.abs(sdOf(savedBefore) - Math.sqrt(48000 * 0.1 * 0.9)) / 65.7).toBeLessThan(0.12);
  expect(Math.abs(sdOf(savedAfter) - Math.sqrt(48000 * 0.02 * 0.98)) / 30.7).toBeLessThan(0.12);
});

it('rozrzut dnia po zmianie jest większy (w błędach standardowych, 30 ziaren)', () => {
  const sets = SEEDS.map((seed) => setupOf(seed).series);
  const before = sets.flatMap((s) => s.restored.slice(0, 13)), after = sets.flatMap((s) => s.restored.slice(14));
  const sdBefore = sdOf(before), sdAfter = sdOf(after);
  expect(Math.abs(sdBefore - 657) / 657).toBeLessThan(0.12);
  expect(Math.abs(sdAfter - 1534) / 1534).toBeLessThan(0.12);
  // średnie leżą przy prawdzie w granicach 4 błędów standardowych średniej
  expect(Math.abs(meanOf(before) - 48000)).toBeLessThan((4 * 657) / Math.sqrt(before.length));
  expect(Math.abs(meanOf(after) - 48000)).toBeLessThan((4 * 1534) / Math.sqrt(after.length));
  // błąd standardowy ilorazu rozrzutów (ok. 2,3) przy ok. 400 dniach z każdej strony to ok. 0,1
  expect(sdAfter / sdBefore).toBeGreaterThan(2.3 - 0.5);
  expect(sdAfter / sdBefore).toBeLessThan(2.3 + 0.5);
  // zapisane przed i po różnią się czynnikiem 0,2, odtworzone wcale
  expect(meanOf(sets.flatMap((s) => s.saved.slice(14))) / meanOf(sets.flatMap((s) => s.saved.slice(0, 13)))).toBeCloseTo(0.2, 2);
});

it('godziny z limitem: rytm, szansa 1/3, waga 3, szczyt 5 razy bez wag i 15 razy z wagami', () => {
  expect(sum(RHYTHM)).toBe(48000);
  expect(RHYTHM[20]).toBe(6000);
  expect(RHYTHM[4]).toBe(400);
  expect(Math.max(...RHYTHM)).toBe(6000);
  expect(Math.min(...RHYTHM)).toBe(400);
  expect(RHYTHM.filter((v) => v === 6000)).toHaveLength(1);
  const saved = RHYTHM.map((v) => Math.min(2000, v));
  expect(saved[20] / saved[4]).toBe(5);
  expect(RHYTHM[20] / RHYTHM[4]).toBe(15);
  expect(2000 / 6000).toBeCloseTo(1 / 3, 12);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('limit');
  const [chance, restored, ratioSaved, ratioRestored] = formulasAt(k, states, env);
  expect(chance.result.value).toBeCloseTo(1 / 3, 12);
  expect(restored.result.value).toBe(6000);
  expect(ratioSaved.result.value).toBe(5);
  expect(ratioRestored.result.value).toBe(15);
  const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)).replace(/ /g, ' ');
  expect(what).toContain('2 000 / 6 000 = 0,33');
  // limit to losowanie zbiornikowe (każde przycięcie godziny z tą samą szansą), nie „pierwsze 2 000”
  expect(what).toContain('sampler zostawia z nich losowe 2 000');
  expect(what).not.toContain('dopóki');
  const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env)).replace(/[  ]/g, ' ');
  expect(why).toContain('pierwsze 2 000 przycięć godziny, późniejsze miałyby szansę zero');
  expect(what).toContain('6 000 / 2 000 = 3');
  expect(richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env))).toContain('5 razy');
});

it('decyzja na końcu: 78,1% bez wag i 15,15% z wagami w oczekiwaniu (200 ziaren), przy ziarnie z tym, co w tabeli', () => {
  const shares = Array.from({ length: 200 }, (_, i) => {
    const k = setupOf(i + 1).kept;
    return { naive: k.crash / (k.crash + k.others), weighted: k.crash / (k.crash + k.others * 20) };
  });
  expect(Math.abs(meanOf(shares.map((s) => s.naive)) - 1515 / (1515 + 424.25))).toBeLessThan(0.004);
  expect(Math.abs(meanOf(shares.map((s) => s.weighted)) - 0.1515)).toBeLessThan(0.003);
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('slad'), st = states[k + 1];
    const [naive, weighted] = formulasAt(k, states, env);
    expect(st.kept.crash).toBe(1515);
    expect(naive.result.value).toBeCloseTo(st.kept.crash / (st.kept.crash + st.kept.others), 12);
    expect(weighted.result.value).toBeCloseTo(st.kept.crash / (st.kept.crash + st.kept.others * 20), 12);
    expect(richToPlain(resolveText(lesson.steps[k].what, st, env))).toContain('15,15%');
  }
});

it('predykcje: przyczyna i odsetek awarii; typowe pomyłki nigdy „blisko” (ziarna 1–20)', () => {
  const cause = lesson.steps[idx('wykres')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(cause.reveal('sampler', states[1], env).verdict).toBe('trafione');
  expect(cause.reveal('poprawka', states[1], env).verdict).toBe('daleko');
  expect(cause.reveal('klienci', states[1], env).verdict).toBe('daleko');
  const p = lesson.steps[idx('slad')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const run = runSteps(lesson, seed, {}, ANSWERS), st = run.states[idx('slad') + 1];
    const truth = (100 * st.kept.crash) / (st.kept.crash + st.kept.others);
    expect(p.reveal(15, st, run.env).verdict).toBe('daleko');
    expect(p.reveal(15.15, st, run.env).verdict).toBe('daleko');
    expect(p.reveal(Math.round(truth), st, run.env).verdict).toBe('trafione');
    expect(p.reveal(truth + 4, st, run.env).verdict).toBe('blisko');
    expect(p.reveal(truth - 30, st, run.env).verdict).toBe('daleko');
    expect(p.reveal(50, st, run.env).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone i nazwane', () => {
  const study = task('5.11-z1') as CaseStudyTask;
  const [, b, c] = study.stages as [Task, NumericTask, NumericTask];
  expect(b.answer).toBe(50600);
  expect(1012 / 0.02).toBeCloseTo(50600, 9);
  expect(gradeTask(b, '50 600').correct).toBe(true);
  expect(gradeTask(b, '50605').correct).toBe(true);
  expect(gradeTask(b, '5060').correct).toBe(false);
  expect(JSON.stringify(gradeTask(b, '5060').details)).toContain('starej skali');
  expect(c.answer).toBe(2790 * 10 + 404 * 50);
  expect(c.answer).toBe(48100);
  expect(gradeTask(c, '48100').correct).toBe(true);
  expect(JSON.stringify(gradeTask(c, '159700').details)).toContain('dokumentacji po zmianie');
  expect(JSON.stringify(gradeTask(c, '31940').details)).toContain('sprzed zmiany');
  expect(159700).toBe((2790 + 404) * 50);
  expect(31940).toBe((2790 + 404) * 10);
  const z2 = task('5.11-z2') as NumericTask;
  expect(z2.answer).toBe(6250);
  expect(gradeTask(z2, '6 250 przycięć').correct).toBe(true);
  expect(gradeTask(z2, '2000').correct).toBe(false);
  expect(JSON.stringify(gradeTask(z2, '640').details)).toContain('zamiast podzielone');
  const z3 = task('5.11-z3') as MethodTask;
  expect(z3.scenarios.map((s) => s.correct)).toEqual(['koniec', 'limit', 'skrot']);
  const z4 = task('5.11-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
});

it('liczby w tekstach zadań i pułapek: działania zgadzają się z pokazanymi liczbami', () => {
  const study = task('5.11-z1') as CaseStudyTask;
  let found = 0;
  const texts: string[] = [];
  for (const t of [...lesson.tasks, ...study.stages]) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'liczbowe') texts.push(...t.solution);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => String(o.why)));
    if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((s) => String(s.why)));
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, String(tr.watch));
  for (const text of texts) found += expectArithmetic(richToPlain(text), text.slice(0, 40));
  expect(found).toBeGreaterThan(15);
});

it('pułapka 1: dzień zmiany — szpilka 160 000, dołek 32 000, wagi z rekordów przy prawdzie', () => {
  const demo = lesson.traps[0].demo!;
  const read = (mode: string): string[] => {
    const env = makeEnv(DEFAULT, { wagi: mode });
    return demo.readouts!(demo.init(env), env).map((r) => r.text);
  };
  const sv = setupOf(DEFAULT).series, total = sv.splitBefore + sv.splitAfter;
  const texts = read('rekord');
  for (const t of texts) expectArithmetic(t, t);
  expect(total * 50).toBeGreaterThan(150000);
  expect(total * 10).toBeLessThan(35000);
  expect(sv.splitBefore * 10 + sv.splitAfter * 50).toBeGreaterThan(44000);
  expect(sv.splitBefore * 10 + sv.splitAfter * 50).toBeLessThan(52000);
  for (const mode of ['rekord', 'po', 'przed']) {
    const env = makeEnv(DEFAULT, { wagi: mode });
    const view = demo.view(demo.init(env), env);
    expect(labelProblems(view, AREA.pulapki.W, AREA.pulapki.H, `pułapka 1 / ${mode}`)).toEqual([]);
  }
});

it('pułapka 2: bez wag awarie wypełniają tabelę, z wagami wracają do prawdy', () => {
  const demo = lesson.traps[1].demo!;
  for (const wagi of [false, true]) {
    const env = makeEnv(DEFAULT, { wagi });
    const view = demo.view(demo.init(env), env);
    expect(labelProblems(view, AREA.pulapki.W, AREA.pulapki.H, `pułapka 2 / ${wagi}`)).toEqual([]);
    const reads = demo.readouts!(demo.init(env), env);
    const naive = reads.find((r) => r.label === 'odsetek awarii bez wag')!.value!, weighted = reads.find((r) => r.label === 'odsetek awarii z wagami')!.value!;
    expect(naive).toBeGreaterThan(0.7);
    expect(Math.abs(weighted - 0.1515)).toBeLessThan(0.02);
  }
});

it('piaskownica: ustawienia domyślne równe krokom; prawdziwy spadek widać tylko w serii z wag', () => {
  const sb = lesson.sandbox;
  const env0 = makeEnv(DEFAULT, {});
  const s0 = sb.init(env0), steps = runSteps(lesson, DEFAULT, {}, ANSWERS).states[6];
  expect(s0.series).toEqual(steps.series);
  expect(s0.kept).toEqual(steps.kept);
  // spadek o 20% w dniu zmiany częstości
  const env = makeEnv(DEFAULT, { shift: -20 });
  const st = sb.init(env);
  const rb = meanOf(st.series.restored.slice(0, 13)), ra = meanOf(st.series.restored.slice(14));
  expect(Math.abs(rb - 48000)).toBeLessThan(4 * 657 / Math.sqrt(13));
  expect(Math.abs(ra - 38400)).toBeLessThan(4 * 1534 / Math.sqrt(14) * 0.9);
  expect(st.series.truth[20]).toBe(38400);
  expect(st.series.truth[2]).toBe(48000);
  // wagi z dokumentacji: szpilka w dniu zmiany
  const envDoc = makeEnv(DEFAULT, { recorded: false });
  const rows = sb.readouts!(sb.init(envDoc), envDoc);
  expect(rows.find((r) => r.label.startsWith('odtworzone z dokumentacji'))).toBeDefined();
  // decyzja na początku: wagi wszystkich sesji równe, więc oba odsetki się zgadzają
  const envHead = makeEnv(DEFAULT, { decision: 'start', keep: 10 });
  const rr = sb.readouts!(sb.init(envHead), envHead);
  expect(rr.find((r) => r.label === 'odsetek awarii bez wag')!.text).toBe(rr.find((r) => r.label === 'odsetek awarii z wagami')!.text);
  // limit z rytmem dobowym i częstością 100%: odtworzone ≈ prawda
  const envLimit = makeEnv(DEFAULT, { limit: '500', before: 100, after: 100 });
  const sl = sb.init(envLimit);
  expect(Math.abs(meanOf(sl.series.restored) - 48000) / 48000).toBeLessThan(0.05);
  expect(Math.max(...sl.series.saved)).toBeLessThan(15000);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na siatce ustawień, pułapki, brak NaN', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  const problems: string[] = [];
  for (const before of [0.5, 10, 100]) for (const after of [0.5, 2, 100]) for (const day of [2, 14, 27]) for (const hour of [0, 23]) for (const limit of ['0', '500', '10000'])
    for (const scale of ['odtworzone', 'zapisane']) for (const extra of [{ shift: 30, recorded: false, decision: 'start', keep: 100 }, { shift: -30, recorded: true, decision: 'koniec', keep: 1 }]) {
      const env = makeEnv(DEFAULT, { before, after, day, hour, limit, scale, ...extra });
      const view = sb.view(sb.init(env), env);
      problems.push(...labelProblems(view, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify({ before, after, day, hour, limit, scale, ...extra })));
      for (const r of sb.readouts!(sb.init(env), env)) if (/NaN|Infinity/.test(r.text)) problems.push(`${r.label}: ${r.text}`);
    }
  expect(problems).toEqual([]);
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
  const study = task('5.11-z1') as CaseStudyTask;
  for (const t of [...lesson.tasks, ...study.stages]) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, String(tr.watch));
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('nowe terminy: pierwsze użycie ze słownikiem i bez zapowiedzi przed krokiem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const plain = (text: string): string => richToPlain(text).toLowerCase();
  const before = (k: number): string => [lesson.question, ...lesson.steps.slice(0, k).flatMap((s, i) => [resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)])].map((t) => plain(String(t))).join(' ');
  const intro: Array<[string, string]> = [['limit', 'limit zapisu'], ['slad', 'ślad'], ['slad', 'decyzja na początku śladu'], ['slad', 'decyzja na końcu śladu'], ['wagi', 'próbkowanie adaptacyjne']];
  for (const [step, term] of intro) expect(before(idx(step)), `${term} przed krokiem ${step}`).not.toContain(term);
  // predykcje nie używają terminów, które wprowadza ich krok
  const pred = String((lesson.steps[idx('slad')].predict as PredictTask).prompt).toLowerCase();
  expect(pred).not.toContain('ślad');
  expect(pred).not.toContain('decyzja');
});
