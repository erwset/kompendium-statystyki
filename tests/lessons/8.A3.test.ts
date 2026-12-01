/**
 * Lekcja 8.A3 „Test znaków” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.A3.md, przeliczone: stats.binomtest, stats.binom).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, SceneSpec, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_TAIL } from '../../src/lessons/8.A3/lesson';
import { LOAD_MEDIAN_S, REFERENCE_S, TIMES } from '../../src/lessons/8.A3/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const K4096 = fmtInt(4096);
const REF = { plus: 10, n: 12, p: 0.03857421875, p1: 79 / 4096, lo: 3.2, hi: 5.0, coverage: 0.9614257812, median: 3.7 };
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_TAIL]: 1.9 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;

/** Wynik akcji demo do końca (stan końcowy). */
function runAction<D>(demo: Demo<D>, env: Env, id = 'swiaty'): D {
  const action = demo.actions!.find((a) => a.id === id)!;
  const gen = action.run(demo.init(env), env);
  let step = gen.next();
  while (!step.done) step = gen.next();
  return step.value;
}

describe('8.A3: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBe(REF.plus);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.estimate).toBeCloseTo(REF.median, 12);
    }
  });

  it('wartość odniesienia = mediana świata Stacji, dane stałe', () => {
    expect(LOAD_MEDIAN_S).toBe(REFERENCE_S);
    expect(TIMES.length).toBe(REF.n);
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
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string): string => {
      const k = idx(id);
      return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    };
    expect(text('dane')).toContain('10 plusów i 2 minusy');
    expect(text('dane')).toContain('9,8 s liczy się tak samo jak 3,2 s');
    expect(text('miara')).toContain('10 + 2 = 12');
    expect(text('swiat')).toContain(K4096);
    expect(text('swiat')).toContain('79 układów, czyli 1,9%');
    expect(text('p-wartosc')).toContain(`(66 + 12 + 1) / ${K4096} = 79 / ${K4096} = 0,0193`);
    expect(text('p-wartosc')).toContain('= 2 × 0,0193 = 0,0386.');
    expect(text('efekt')).toContain('(3,6 + 3,8) / 2 = 3,7 s');
    expect(text('efekt')).toContain('83% sesji');
    expect(text('efekt')).toContain('3,2 … 5,0 s, pokrycie 96,1%');
    expect(text('efekt')).toContain('numerach 3 i 10');
    expect(text('odpowiedz')).toContain('p = 0,039');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('12 sesji testowych');
    expect(q).toContain('10 ładowało się dłużej niż 3,0 s');
    expect(q).toContain('trwała 9,8 s');
    const formulaText = lesson.steps[idx('p-wartosc')].formulas!(states[idx('p-wartosc') + 1], env).map(numbersLine);
    expect(formulaText).toContain('66 + 12 + 1 = 79');
    expect(formulaText).toContain(`79 / ${K4096} = 0,0193`);
    expect(formulaText).toContain('2 × 0,0193 = 0,0386');
    const ways = lesson.steps[idx('swiat')].formulas!(states[idx('swiat') + 1], env).map(numbersLine);
    expect(ways).toContain('12 × 11 / 2 = 66');
    const eff = lesson.steps[idx('efekt')].formulas!(states[idx('efekt') + 1], env).map(numbersLine);
    expect(eff).toContain('3,6 + 3,8 = 7,4');
    expect(eff).toContain('7,4 / 2 = 3,7');
    expect(eff).toContain('1 − 2 × 0,0193 = 0,961');
  });

  it('karta testu wypełnia się krok po kroku, świat bez efektu od kroku „wartość p” (wcześniej podgląd jednego ogona)', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = idx('swiat') + 1;
    const marks = (i: number) => views[i].actors.find((a) => a.id === 'null-marks') as { series: Array<{ key: string; opacity?: number }> } | undefined;
    expect(marks(sw - 1)).toBeUndefined();
    expect(marks(sw)).toBeDefined();
    expect(marks(sw)!.series.find((s) => s.key === 'mirror')!.opacity).toBe(0);
    expect(marks(sw + 1)!.series.find((s) => s.key === 'mirror')!.opacity).toBeGreaterThan(0);
    const label = (i: number) => (views[i].actors.find((a) => a.id === 'null-labels') as { items: Array<{ key: string }> }).items.map((l) => l.key);
    expect(label(sw)).not.toContain('p');
    expect(label(sw + 1)).toContain('p');
  });

  it('symulacja: 100 000 losowań, p bliskie rachunkowi, histogram na własnej osi (ziarna 1–8)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(100_000);
      expect(sim.observed).toBe(REF.plus);
      expect(Math.abs(sim.pValue - REF.p), `ziarno ${seed}`).toBeLessThan(0.004);
    }
  });

  it('wiersze karty mają najwyżej 20 znaków', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const rows = (views[views.length - 1].overlays![0] as TableOverlay).rows;
    for (const r of rows) expect(r.cells[0].text.length, `${r.header}: ${r.cells[0].text}`).toBeLessThanOrEqual(20);
  });
});

describe('8.A3: predykcja', () => {
  const p = lesson.steps[idx('swiat')].predict!;
  it('nazwane pomyłki są „daleko”, trafienie i bliskie — nie', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('swiat') + 1];
      const verdict = (v: number) => (p as { reveal: (a: number, s: unknown, e: Env) => { verdict: string; truthText: string } }).reveal(v, s, env);
      expect(verdict(0.1).verdict).toBe('daleko');
      expect(verdict(15).verdict).toBe('daleko');
      expect((verdict(15) as unknown as { comment: string }).comment).toContain('To za często: 10 lub więcej plusów wymaga');
      expect(verdict(3.9).verdict).toBe('daleko');
      expect(verdict(1.9).verdict).toBe('trafione');
      expect(verdict(1.9).truthText).toBe('1,9%');
      expect(['trafione', 'blisko']).toContain(verdict(1).verdict);
    }
  });
});

describe('8.A3: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), klatki animacji, piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      for (const t of [0.25, 0.5, 0.75]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`), `${step.id} t=${t}`).toEqual([]);
    });
    const base = defaultParams(lesson.sandbox.params);
    const variants: Params[] = [base];
    for (const def of lesson.sandbox.params) {
      const vals = def.kind === 'toggle' ? [false, true] : def.kind === 'choice' ? def.options!.map((o) => o.value) : [def.min!, def.max!];
      for (const v of vals) variants.push({ ...base, [def.id]: v });
    }
    variants.push({ ...base, zrodlo: 'losowe', n: 200, rozrzut: 1, mediana: 5, odniesienie: 2 }, { ...base, zrodlo: 'losowe', n: 200, rozrzut: 1, mediana: 2, odniesienie: 5, zaokraglenie: '0.5' });
    for (const params of variants) {
      const e = makeEnv(DEFAULT, params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const t of lesson.traps) {
      const demo = t.demo!;
      const b = defaultParams(demo.params);
      for (const def of demo.params) {
        const vals = def.kind === 'toggle' ? [false, true] : def.values ?? [def.min!, def.max!];
        for (const v of vals) {
          const e = makeEnv(DEFAULT, { ...b, [def.id]: v });
          expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${def.id}=${String(v)}`)).toEqual([]);
        }
      }
    }
    for (const t of lesson.tasks) if (t.kind === 'manipulacja') for (const k of [1, 4, 12]) {
      const e = makeEnv(DEFAULT, { k });
      expect(labelProblems(t.demo.view(t.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `${t.id} k=${k}`)).toEqual([]);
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
});

describe('8.A3: zadania', () => {
  it('zadanie 1: p = 0,0703, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.A3-z1');
    expect(t.answer).toBeCloseTo(18 / 256, 12);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1e4) / 1e4)).toEqual([0.0352, 0.0313, 0.0625]);
    expect(gradeTask(t, '0,0703').correct).toBe(true);
    expect(gradeTask(t, '0,07').correct).toBe(true);
    expect(gradeTask(t, '0,035').correct).toBe(false);
    expect(gradeTask(t, '0,031').correct).toBe(false);
    expect(richToPlain(gradeTask(t, '0,035').details.join(' '))).toContain('jeden ogon');
    for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
      const ma = t.mistakes![a];
      const mb = t.mistakes![b];
      expect(Math.abs(ma.value - mb.value)).toBeGreaterThan((ma.tolerance ?? 0) + (mb.tolerance ?? 0));
    }
    for (const m of t.mistakes!) expect(Math.abs(m.value - t.answer)).toBeGreaterThan((m.tolerance ?? 0) + t.tolerance);
  });

  it('zadanie 2: błędne zdania s2 i s4; p z notatki = 0,03', () => {
    const t = task<FindErrorTask>('8.A3-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(t.segments[3].text).toContain('p = 0,03,');
    expect(gradeTask(t, ['s2', 's4']).correct).toBe(true);
    expect(gradeTask(t, ['s2']).correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 4 na 20 ziarnach, odsetki bliskie wyliczonym offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.A3-z3');
    const ks = [1, 2, 3, 4, 6, 12];
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = ks.map((k) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), k });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false, false]);
    }
    const offline = [0.0386, 0.08, 0.127, 0.177, 0.27, 0.509];
    ks.forEach((k, i) => {
      const env = makeEnv(1, { k });
      const rate = (t.demo.readouts!(t.demo.init(env), env)[0].value as number);
      expect(Math.abs(rate - offline[i]), `k = ${k}`).toBeLessThan(0.012);
    });
    const env = makeEnv(1, { k: 12 });
    expect(t.demo.readouts!(t.demo.init(env), env)[1].text).toBe('1 gracz');
  });

  it('zadanie 4: odpowiedź „wcale”, pozostałe odrzucone', () => {
    const t = task<ChoiceTask>('8.A3-z4');
    expect(gradeTask(t, ['wcale']).correct).toBe(true);
    for (const o of t.options.filter((x) => !x.correct)) expect(gradeTask(t, [o.id]).correct).toBe(false);
    expect(t.options.find((o) => o.correct)!.why).toContain('p zostaje 0,039');
  });
});

describe('8.A3: pułapki i piaskownica', () => {
  it('pułapka 1: test t alarmuje coraz częściej, test znaków nigdy ponad 5% (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = trap('8.A3-t1').demo as Demo<{ worlds: { done: number; sign: number; t: number } | null }>;
    for (let seed = 1; seed <= 6; seed++) {
      const r12 = runAction(demo, makeEnv(seed, { n: 12 })).worlds!;
      const r100 = runAction(demo, makeEnv(seed, { n: 100 })).worlds!;
      expect(r12.done).toBe(1000);
      expect(r12.t / 1000, `ziarno ${seed}, 12 sesji`).toBeGreaterThan(0.025);
      expect(r12.t / 1000, `ziarno ${seed}, 12 sesji`).toBeLessThan(0.1);
      expect(r100.t / 1000, `ziarno ${seed}, 100 sesji`).toBeGreaterThan(0.36);
      expect(r100.t / 1000, `ziarno ${seed}, 100 sesji`).toBeLessThan(0.52);
      expect(r12.sign / 1000).toBeLessThan(0.065);
      expect(r100.sign / 1000).toBeLessThan(0.065);
    }
    const body = richToPlain(trap('8.A3-t1').body as string);
    expect(body).toContain('= 3,0 × 1,083 = 3,25 s');
    expect(body).toContain('dokładnie w 3,9% światów przy 12 sesjach i w 3,5% przy 100');
  });

  it('pułapka 2: po zaokrągleniu 9 / 1 / 2, p = 0,021 albo 0,146', () => {
    const demo = trap('8.A3-t2').demo as Demo<{ signs: { plus: number; minus: number; ties: number }; p: number; inTest: number }>;
    const at = (zaokr: boolean, remisy: boolean) => demo.init(makeEnv(DEFAULT, { zaokr, remisy }));
    expect(at(false, false)).toMatchObject({ signs: { plus: 10, minus: 2, ties: 0 }, inTest: 12 });
    expect(at(false, false).p).toBeCloseTo(REF.p, 12);
    expect(at(true, false)).toMatchObject({ signs: { plus: 9, minus: 1, ties: 2 }, inTest: 10 });
    expect(at(true, false).p).toBeCloseTo(22 / 1024, 12);
    expect(at(true, true)).toMatchObject({ inTest: 12 });
    expect(at(true, true).p).toBeCloseTo(0.14599609375, 12);
    expect(richToPlain(trap('8.A3-t2').body as string)).toContain('p = 0,021');
    expect(richToPlain(trap('8.A3-t2').body as string)).toContain('p = 0,146');
  });

  it('piaskownica na ustawieniach domyślnych = kroki; skrajne bez NaN; akcja bliska rachunkowi', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox as Demo<{ p: number; worlds: { done: number; sign: number; t: number } | null }>;
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const st = sb.init(env);
    expect(st.p).toBeCloseTo(REF.p, 12);
    const out = sb.readouts!(st, env);
    expect(out.find((r) => r.label.startsWith('wartość p testu znaków'))!.text).toBe('0,039');
    expect(out.find((r) => r.label.startsWith('plusy'))!.text).toBe('10');
    expect(out.find((r) => r.label.startsWith('mediana'))!.text).toBe('3,7 s');
    expect(out.find((r) => r.label.startsWith('przedział'))!.text).toBe('3,2 … 5,0 s');
    const w = runAction(sb, env).worlds!;
    expect(w.done).toBe(1000);
    expect(w.sign / 1000).toBeLessThan(0.065);
    for (const n of [5, 200]) {
      const e = makeEnv(DEFAULT, { ...defaultParams(sb.params), zrodlo: 'losowe', n, odniesienie: 2, mediana: 5, rozrzut: 1 });
      const s = sb.init(e);
      for (const r of sb.readouts!(s, e)) expect(`${r.text}`).not.toMatch(/NaN|undefined|Infinity/);
    }
    const tiny = sb.readouts!(sb.init(makeEnv(DEFAULT, { ...defaultParams(sb.params), zrodlo: 'losowe', n: 5 })), makeEnv(DEFAULT, {}));
    expect(tiny.find((r) => r.label.startsWith('przedział'))!.text).toBe('brak: za mało sesji');
  });
});

describe('8.A3: teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    const p = lesson.steps[idx('swiat')].predict!;
    texts.push(p.prompt, p.explanation, ...p.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('pytanie, tytuł i słowo „test znaków” z angielską nazwą', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(lesson.title).toBe('Czy mediana ładowania przekroczyła 3 sekundy?');
    expect(richToPlain(resolveText(lesson.steps[0].what, states[1], env))).toContain('test znaków (sign test)');
    const scene: SceneSpec = lesson.view(states[0], env);
    expect(scene.overlays).toHaveLength(1);
  });

  it('poprawki recenzji: pytanie o wejścia, dwie strony uzasadnione, objaśnione liczby, odmiana, cudzysłowy, oś symulacji', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('nie przekracza 3,0 s, czyli co najmniej połowa wejść ładuje się w 3,0 s lub krócej.');
    const kp = idx('p-wartosc');
    expect(resolveText(lesson.steps[kp].why, states[kp + 1], env)).toContain('bo kierunku nie ustalono przed zebraniem danych (zob. 7.4)');
    expect(resolveText(lesson.steps[kp].why, states[kp + 1], env)).toContain('wartość p byłaby jednym ogonem: 0,0193.');
    const notes = lesson.steps.flatMap((st, k) => st.formulas?.(states[k + 1], env) ?? []).map((f) => f.note ?? '');
    expect(notes).toContain('Minusy dostają 2 sesje z 12: pierwszą wybieramy na 12 sposobów, drugą na 11, a kolejność wyboru nie ma znaczenia, więc dzielimy przez 2.');
    expect(lesson.sandbox.intro).toContain('te same 12 sesji co w krokach');
    expect(trap('8.A3-t2').demo!.intro).toContain('Te same 12 sesji co w krokach');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    expect(trap('8.A3-t2').body).toContain('tu osłabia dowód wzrostu');
    expect(lesson.sheet.words.find((w) => w.name === 'przedział z pozycji dla mediany')!.formula).toContain('(liczba sesji + 1 − d)');
    const ks = lesson.steps.findIndex((st) => st.id === 'symulacja');
    for (const a of states[ks + 1] ? lesson.view(states[ks + 1], env).actors : []) {
      if (a.kind === 'axis' && a.id === 'sim-axis') expect(a.ticks.every((t) => !t.label || Number(t.label.replace(',', '.')) <= 12)).toBe(true);
    }
  });
});
