/**
 * Lekcja 8.B7 „Test mediany Mooda” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.B7.md, przeliczone w Pythonie): fisher_exact([[8, 4], [4, 8]]) → p 0.22034675514282456,
 * hypergeom(24, 12, 12).sf(7) = 0.11017337757141228, median_test (chi-kwadrat z poprawką) → 0.221, mannwhitneyu(po, przed, exact) → 0.0449,
 * dokładny test permutacyjny z miarą „różnica median” (wszystkie 2 704 156 podziałów) → 0.0646.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask } from '../../src/engine/types';
import lesson, { PREDICT_UP, upVerdict } from '../../src/lessons/8.B7/lesson';
import { holData, powerAlarms, spreadAlarms } from '../../src/lessons/8.B7/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { p: 0.22034675514282456, tail: 0.11017337757141228, mw: 0.04490199529908778, permP: 0.06459020855305685 };
const BEFORE = [2.8, 3.0, 3.3, 3.5, 3.7, 3.9, 4.2, 4.5, 4.9, 5.4, 6.6, 8.8];
const AFTER = [2.3, 2.4, 2.6, 2.7, 2.9, 3.1, 3.2, 3.4, 3.6, 3.8, 4.6, 11.5];

const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const comb = (n: number, k: number): number => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};
/** Dwustronne p Fishera pętlą (reguła „nie bardziej prawdopodobne”, tolerancja 1e-7) — niezależnie od model.ts. */
function pLoop(n1: number, n2: number, K: number, a: number): number {
  const N = n1 + n2;
  const pr = (x: number): number => (comb(K, x) * comb(N - K, n1 - x)) / comb(N, n1);
  let p = 0;
  for (let x = Math.max(0, n1 - (N - K)); x <= Math.min(n1, K); x++) if (pr(x) <= pr(a) * (1 + 1e-7)) p += pr(x);
  return p;
}

describe('8.B7: liczby kroków', () => {
  it('wynik testu = scipy (8 powyżej, p 0,2203), niezależnie od ziarna; przeliczenie pętlą', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBe(8);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.method).toBe('exact');
    }
    const sorted = [...BEFORE, ...AFTER].sort((a, b) => a - b);
    const grand = (sorted[11] + sorted[12]) / 2;
    expect(grand).toBeCloseTo(3.55, 12);
    let up = 0;
    for (const v of BEFORE) if (v > grand) up++;
    expect(up).toBe(8);
    expect(pLoop(12, 12, 12, up)).toBeCloseTo(REF.p, 12);
    let tail = 0;
    for (let k = 8; k <= 12; k++) tail += (comb(12, k) * comb(12, 12 - k)) / comb(24, 12);
    expect(tail).toBeCloseTo(REF.tail, 12);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(30);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const formulas = (id: string): string => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map(numbersLine).join(' | ');
    expect(text('dane')).toContain('4,05 s, grupy po 3,15 s');
    expect(text('dane')).toContain('3,15 − 4,05 = −0,90 s');
    expect(text('dane')).toContain('(3,5 + 3,6) / 2 = 3,55 s');
    expect(text('tabela')).toContain('W grupie przed 8 sesji jest powyżej, a 4 nie powyżej; w grupie po 4 powyżej i 8 nie powyżej');
    expect(text('swiat')).toContain('(szansa 0,316)');
    expect(text('swiat')).toContain('ma szansę 0,0906');
    expect(formulas('swiat')).toContain(`495 × 495 / ${fmtInt(2704156)} = 0,0906`);
    expect(text('p')).toContain('Szansa co najmniej 8 = 0,0906 + 0,0179 + 0,0016 + 0,0001 = 0,110.');
    expect(text('p')).toContain('2 × 0,110 = 0,220.');
    expect(text('efekt')).toContain('3,15 − 4,05 = −0,90 s');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('z 4,05 s do 3,15 s');
    expect(q).toContain('p = 0,045');
    expect(q).toContain('12 sesji przed');
  });

  it('odpowiedź mówi „nie wiadomo” i kieruje do przedziału', () => {
    for (const seed of [1, 2, 3]) {
      const { env, states } = runSteps(lesson, seed);
      const a = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
      const why = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].why, states[idx('odpowiedz') + 1], env));
      expect(a).toContain('nie wiadomo');
      expect(a).toContain('p = 0,220');
      expect(a).toContain('sięga zera');
      expect(why).toContain('8.B2');
    }
  });
});

describe('8.B7: symulacja i przedział', () => {
  it('10 000 tasowań daje p bliskie dokładnemu 0,0646; przedział bootstrapu ok. −2,1 … 0,0 (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.observed).toBeCloseTo(-0.9, 9);
      expect(Math.abs(sim.pValue - REF.permP), `ziarno ${seed}`).toBeLessThan(0.012);
      expect(sim.interval!.lower, `ziarno ${seed}`).toBeGreaterThan(-2.3);
      expect(sim.interval!.lower).toBeLessThan(-1.9);
      expect(sim.interval!.upper).toBeGreaterThan(-0.06);
      expect(sim.interval!.upper).toBeLessThan(0.11);
    }
  });

  it('czas kroku symulacji < 300 ms', () => {
    const { states, env } = runSteps(lesson, 1);
    const k = idx('symulacja');
    const t0 = performance.now();
    lesson.steps[k].apply(states[k], env);
    expect(performance.now() - t0).toBeLessThan(300);
  });
});

describe('8.B7: predykcja', () => {
  it('prawda 6 z 12; skrajności zawsze „daleko”, sprawdzane przed progiem „blisko”', () => {
    const p = lesson.steps[idx('tabela')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_UP);
    const { env, states } = runSteps(lesson, 1);
    const st = states[idx('tabela')];
    expect(p.reveal(6, st, env).truthText).toBe('6 z 12');
    for (const g of [5, 6, 7]) expect(upVerdict(g)).toBe('trafione');
    for (const g of [4, 8]) expect(upVerdict(g)).toBe('blisko');
    for (const g of [0, 1, 2, 3, 9, 10, 11, 12]) expect(upVerdict(g), String(g)).toBe('daleko');
    expect(gradePredict(p, 6, st, env).correct).toBe(true);
    expect(gradePredict(p, 12, st, env).correct).toBe(false);
  });

  it('prośba o predykcję nie zdradza odpowiedzi w poprzednim kroku', () => {
    const { env, states } = runSteps(lesson, 1);
    const prev = richToPlain(resolveText(lesson.steps[0].why, states[1], env)) + richToPlain(resolveText(lesson.steps[0].what, states[1], env));
    expect(prev).not.toMatch(/połow/);
  });
});

describe('8.B7: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji, także przełącznik „świat 8.B6”)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { swiat86: true }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna, oba położenia przełącznika)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2, 12345]) for (const swiat86 of [false, true]) runSteps(lesson, seed, { swiat86 }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${String(swiat86)}/${i}`)).toEqual([]));
  });

  it('podpisy w kadrze: piaskownica na skrajach, pułapki i zadanie 3 przy każdym ustawieniu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    for (const [nb, na] of [[6, 6], [12, 12], [6, 200], [200, 200]]) {
      for (const round of ['0', '1']) for (const ties of ['below', 'above', 'ignore']) for (const shift of [0.6, 1.4]) {
        const env = makeEnv(1, { ...defaultParams(sb.params), nBefore: nb, nAfter: na, round, ties, shift, spread: 3 });
        expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${nb}+${na} ${round} ${ties} ${shift}`)).toEqual([]);
      }
    }
    const t1 = lesson.traps[0].demo as Demo<unknown>;
    for (const n of t1.params[0].values!) {
      const env = makeEnv(1, { ...defaultParams(t1.params), n });
      expect(labelProblems(t1.view(t1.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 1 n=${n}`)).toEqual([]);
    }
    const t2 = lesson.traps[1].demo as Demo<unknown>;
    const z3 = task<ManipulationTask>('8.B7-z3').demo as Demo<unknown>;
    for (const [demo, area, name] of [[t2, AREA.pulapki, 'pułapka 2'], [z3, AREA.zadania, 'zadanie 3']] as const) {
      for (const round of demo.params[0].values!) for (const ties of ['below', 'above', 'ignore']) {
        const env = makeEnv(1, { ...defaultParams(demo.params), round, ties });
        expect(labelProblems(demo.view(demo.init(env), env), area.W, area.H, `${name} ${round} ${ties}`)).toEqual([]);
      }
    }
  });

  it('animacje: t = 0 i t = 1 zgodne z obrazami kroków, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, 1);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
  });
});

describe('8.B7: światy (rozrzuty, moc)', () => {
  it('świat 8.B6 (60 + 20, rozrzut ×3): Mood poniżej 5%, Mann–Whitney wyraźnie powyżej (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const env = makeEnv(seed, {});
      const a = spreadAlarms(seed, () => env.rng(5));
      expect(a.mood, `ziarno ${seed}`).toBeGreaterThan(0.012);
      expect(a.mood).toBeLessThan(0.045);
      expect(a.mw).toBeGreaterThan(0.09);
      expect(a.mw).toBeLessThan(0.18);
    }
    const env = makeEnv(1, { swiat86: true });
    const t0 = performance.now();
    spreadAlarms(777, () => env.rng(5));
    expect(performance.now() - t0).toBeLessThan(600);
  });

  it('krok „różne rozrzuty”: tekst z odsetkami tylko przy włączonym przełączniku', () => {
    const off = runSteps(lesson, 1, { swiat86: false });
    const on = runSteps(lesson, 1, { swiat86: true });
    const k = idx('rozrzut');
    const tOff = richToPlain(resolveText(lesson.steps[k].what, off.states[k + 1], off.env));
    const tOn = richToPlain(resolveText(lesson.steps[k].what, on.states[k + 1], on.env));
    expect(tOff).toContain('Włącz przełącznik');
    expect(tOn).toContain(`${fmtInt(3000)} takich światach`);
    expect(tOn).toMatch(/Mooda alarmuje w \d+,\d%/);
  });

  it('moc przy spadku mediany o 20%: 12 + 12 → 17% / 23%, 40 + 40 → 48% / 67%, 100 + 100 → 84% / 98%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(1, {});
    const near = (v: number, lo: number, hi: number): void => {
      expect(v).toBeGreaterThan(lo);
      expect(v).toBeLessThan(hi);
    };
    const a12 = powerAlarms(1, 12, () => env.rng(6), 3000);
    near(a12.mood, 0.14, 0.2);
    near(a12.mw, 0.19, 0.27);
    const a40 = powerAlarms(1, 40, () => env.rng(6), 3000);
    near(a40.mood, 0.43, 0.53);
    near(a40.mw, 0.61, 0.72);
    const a100 = powerAlarms(1, 100, () => env.rng(6), 3000);
    near(a100.mood, 0.79, 0.89);
    near(a100.mw, 0.96, 1);
  });
});

describe('8.B7: pułapki i piaskownica', () => {
  it('pułapka 2: p przy zaokrągleniu 1 ms i trzech regułach (0,003 / 0,650 / 0,026), przy 0,5 ms 0,179, przy 2 ms 0,020 / 1,000', () => {
    const demo = lesson.traps[1].demo as Demo<unknown>;
    const p = (round: number, ties: string): number => {
      const env = makeEnv(1, { round, ties });
      return demo.readouts!(demo.init(env), env).find((r) => r.label === 'wartość p testu Mooda')!.value as number;
    };
    expect(p(1, 'below')).toBeCloseTo(0.0030960, 5);
    expect(p(1, 'above')).toBeCloseTo(0.6499, 3);
    expect(p(1, 'ignore')).toBeCloseTo(0.0256, 3);
    for (const t of ['below', 'above', 'ignore']) expect(p(0.5, t)).toBeCloseTo(0.1789, 3);
    for (const t of ['below', 'above', 'ignore']) expect(p(0.1, t)).toBeCloseTo(0.1789, 3);
    expect(p(2, 'below')).toBeCloseTo(0.0198, 3);
    expect(p(2, 'above')).toBeCloseTo(1, 6);
  });

  it('zaokrąglenie „połówka w górę” na dziesiątych częściach: 12,5 przy 1 ms → 13', () => {
    expect(holData(1).before).toEqual([11, 11, 12, 12, 12, 13, 13, 13, 13, 13]);
    expect(holData(1).after).toEqual([12, 12, 12, 14, 14, 14, 14, 14, 14, 14]);
    expect(holData(0.5).before).toEqual([10.5, 11.5, 12, 12, 12.5, 12.5, 12.5, 13, 13, 13]);
    expect(holData(0.1).before).toEqual([10.6, 11.4, 12, 12.1, 12.4, 12.5, 12.7, 12.8, 12.9, 13]);
  });

  it('piaskownica: domyślnie dokładne p, 200 + 200 sesji liczy się szybko; „1 000 światów” kończy się', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    const env0 = makeEnv(1, defaultParams(sb.params));
    const st0 = sb.init(env0);
    expect(sb.readouts!(st0, env0).some((r) => r.label === 'wartość p testu Mooda (dokładnie)')).toBe(true);
    const env = makeEnv(1, { ...defaultParams(sb.params), nBefore: 200, nAfter: 200, ties: 'ignore', round: '1' });
    const t0 = performance.now();
    const st = sb.init(env);
    sb.view(st, env);
    sb.readouts!(st, env);
    expect(performance.now() - t0).toBeLessThan(300);
    const run = sb.actions![0].run(st0, env0);
    let r = run.next();
    while (!r.done) r = run.next();
    const w = (r.value as { worlds: { done: number; mood: number; mw: number } }).worlds;
    expect(w.done).toBe(1000);
    expect(w.mood).toBeLessThan(w.done);
    expect(labelProblems(sb.view(r.value as never, env0), AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica po światach')).toEqual([]);
    const t1 = lesson.traps[0].demo as Demo<unknown>;
    const env1 = makeEnv(1, defaultParams(t1.params));
    const run1 = t1.actions![0].run(t1.init(env1), env1);
    let r1 = run1.next();
    while (!r1.done) r1 = run1.next();
    expect(labelProblems(t1.view(r1.value, env1), AREA.pulapki.W, AREA.pulapki.H, 'pułapka 1 po światach')).toEqual([]);
  });
});

describe('8.B7: zadania', () => {
  it('kolejność zadań', () => {
    expect(lesson.tasks.map((t) => t.id)).toEqual(['8.B7-z1', '8.B7-z2', '8.B7-z3']);
  });

  it('zadanie 1: mediana 3,75, tabela 5 / 1 kontra 1 / 5, p = 0,080; pomyłki 0,0390 / 0,040 / 0,0779 / 0,0011', () => {
    const t = task<NumericTask>('8.B7-z1');
    expect(t.answer).toBeCloseTo(pLoop(6, 6, 6, 5), 9);
    expect(t.answer).toBeCloseTo(0.08008658, 6);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1e5) / 1e5)).toEqual([0.03896, 0.04004, 0.07792, 0.00108]);
    expect(gradeTask(t, '0,080').correct).toBe(true);
    expect(gradeTask(t, '0,08').correct).toBe(true);
    expect(gradeTask(t, '0,04').correct).toBe(false);
    expect(gradeTask(t, '0,0011').correct).toBe(false);
    expect(richToPlain(t.solution.join(' '))).toContain('(36 + 1) / 924 = 37 / 924 = 0,040');
    expect(richToPlain(t.solution.join(' '))).toContain('(3,6 + 3,9) / 2 = 3,75 s');
    expect(richToPlain(t.solution.join(' '))).toContain('2 × 0,040 = 0,080');
  });

  it('zadanie 3: najmniejsze zaokrąglenie = 1 ms na każdym ziarnie; przy 2 ms też zależy, ale nie najmniejsze', () => {
    const t = task<ManipulationTask>('8.B7-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [0.1, 0.5, 1, 2].map((round) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), round });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false]);
    }
    // wynik nie zależy od ustawienia przełącznika reguły
    for (const ties of ['below', 'above']) {
      const env = makeEnv(1, { round: 1, ties });
      expect(gradeManipulation(t, t.demo.init(env), env).ok).toBe(true);
    }
  });

  it('zadanie 3: odczyty p przy 1 ms (0,003 kontra 0,650)', () => {
    const t = task<ManipulationTask>('8.B7-z3');
    const p = (ties: string): number => {
      const env = makeEnv(1, { round: 1, ties });
      return t.demo.readouts!(t.demo.init(env), env).find((r) => r.label === 'wartość p testu Mooda')!.value as number;
    };
    expect(p('below')).toBeCloseTo(0.0030960, 5);
    expect(p('above')).toBeCloseTo(0.6499, 3);
  });
});

describe('8.B7: słownik', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, { swiat86: true });
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.B7: poprawki po recenzji', () => {
  it('zadanie 1: podwojona sama tabela 5 / 1 (0,078) ma własną diagnozę', () => {
    const t = lesson.tasks.find((x) => x.id === '8.B7-z1') as NumericTask;
    const g = gradeTask(t, '0,078');
    expect(g.correct).toBe(false);
    expect(JSON.stringify(g)).toContain('Podwojona jest tylko szansa tabeli');
  });

  it('zadanie 2: notatka nie przeczy sobie, s4 bez twierdzenia bezwzględnego', () => {
    const t = lesson.tasks.find((x) => x.id === '8.B7-z2') as unknown as { context: string; segments: Array<{ text: string; why: string }> };
    expect(t.context).not.toContain('te same sesje co w karcie');
    expect(t.segments[1].text).toContain('Kilka sesji wypadło dokładnie na wspólnej medianie');
    expect(t.segments[3].why).not.toContain('nie alarmuje częściej');
  });

  it('kroki: odmiana „24 sesje”, krok 8 o odporności, Mann–Whitney bez „całego rozkładu”', () => {
    const { env, states } = runSteps(lesson, 1);
    const all = lesson.steps.map((st, k) => richToPlain(resolveText(st.what, states[k + 1], env)) + ' ' + richToPlain(resolveText(st.why, states[k + 1], env))).join(' ');
    expect(all).toContain('dzieli 24 sesje na dwie');
    expect(all).toContain('24 sesje mówią za mało');
    expect(all).not.toContain('pyta o cały rozkład');
    expect(lesson.steps[idx('rozrzut')].title).toBe('Co dostajemy: mniejsza wrażliwość na różne rozrzuty');
    // Mood w świecie bez efektu zakłada ten sam rozkład (nie tylko medianę); 5% przy różnych rozrzutach nie jest gwarantowane
    expect(all).not.toContain('nie zwodzi');
    expect(all).not.toContain('kształty i rozrzuty mogą się różnić');
    expect(all).toContain('ten sam rozkład');
    expect(all).toContain('bootstrap różnicy median (8.B2)');
    expect(all).toContain('dla pytania „powyżej czy nie powyżej” etykiety nic nie znaczą');
  });

  it('hasło słownika: ten sam rozkład, nie sama mediana', () => {
    expect(findTerm('test mediany Mooda')!.definition).toContain('ten sam rozkład');
    expect(findTerm('test mediany Mooda')!.definition).not.toContain('nie o kształt');
  });
});
