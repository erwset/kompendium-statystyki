import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtFixed, fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Env, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_NONE, PREDICT_ROUNDS, type State } from '../../src/lessons/14.1/lesson';
import { K_TRUE, NEVER, agreement, bestKs, drawPlayers, elbowK, lessonWorld, rngs, roundsToCalm, traceRun } from '../../src/lessons/14.1/model';
import { NO_WORSE, sepWorld, startsWorld, traps, unitFit } from '../../src/lessons/14.1/traps';
import { z4State } from '../../src/lessons/14.1/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_ROUNDS]: 5, [PREDICT_NONE]: 'trzy' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: Env): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed: number, params: Record<string, unknown> = {}): string => {
  const { states, env } = runSteps(lesson, seed, params as never, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

// ───────────────────────────── przeliczenia inną drogą ─────────────────────────────

const sq = (a: readonly number[], b: readonly number[]): number => { let s = 0; for (let j = 0; j < a.length; j++) s += (a[j] - b[j]) ** 2; return s; };
function means(rows: readonly (readonly number[])[], labels: readonly number[], k: number): number[][] {
  const c = Array.from({ length: k }, () => [0, 0, 0]), n = new Array(k).fill(0);
  rows.forEach((r, i) => { n[labels[i]]++; for (let j = 0; j < 3; j++) c[labels[i]][j] += r[j]; });
  return c.map((v, i) => v.map((x) => x / n[i]));
}
function standardize(rows: readonly (readonly number[])[]): number[][] {
  const n = rows.length, m = [0, 1, 2].map((j) => rows.reduce((a, r) => a + r[j], 0) / n);
  const s = [0, 1, 2].map((j) => Math.sqrt(rows.reduce((a, r) => a + (r[j] - m[j]) ** 2, 0) / (n - 1)));
  return rows.map((r) => r.map((v, j) => (v - m[j]) / s[j]));
}
function silhouette(rows: readonly (readonly number[])[], labels: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    const sum = new Map<number, number>(), cnt = new Map<number, number>();
    for (let j = 0; j < rows.length; j++) if (j !== i) {
      sum.set(labels[j], (sum.get(labels[j]) ?? 0) + Math.sqrt(sq(rows[i], rows[j])));
      cnt.set(labels[j], (cnt.get(labels[j]) ?? 0) + 1);
    }
    const a = (sum.get(labels[i]) ?? 0) / (cnt.get(labels[i]) ?? 1);
    let b = Infinity;
    for (const [l, v] of sum) if (l !== labels[i]) b = Math.min(b, v / cnt.get(l)!);
    total += cnt.get(labels[i]) ? (b - a) / Math.max(a, b) : 0;
  }
  return total / rows.length;
}

it('k-średnich: końcowy podział stabilny, środki = średnie, suma kwadratów ze wzoru (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const w = lessonWorld(env), last = w.trace[w.trace.length - 1];
    const c = means(w.rows, last.labels, 3);
    w.rows.forEach((r, i) => {
      const d = c.map((x) => sq(r, x)), best = Math.min(...d);
      expect(d[last.labels[i]]).toBeCloseTo(best, 9);
    });
    let total = 0; w.rows.forEach((r, i) => (total += sq(r, c[last.labels[i]])));
    const f = formulasAt(idx('powtarzaj'), states, env)[0];
    expect(Math.abs(f.result.value - total)).toBeLessThanOrEqual(1.5);
    // suma kwadratów nigdy nie rośnie
    for (let j = 1; j < w.trace.length; j++) expect(w.trace[j].wcss).toBeLessThanOrEqual(w.trace[j - 1].wcss + 1e-9);
    // k = 1 na danych wystandaryzowanych: (liczba graczy − 1) × 3
    const z = standardize(w.rows);
    let w1 = 0; for (const r of z) w1 += sq(r, [0, 0, 0]);
    expect(formulasAt(idx('ile'), states, env)[0].result.value).toBeCloseTo(w1, 6);
    expect(w1).toBeCloseTo((w.rows.length - 1) * 3, 6);
  }
});

it('sylwetka przeliczona pętlą (ziarno domyślne, k = 3, dane Stacji i bez struktury)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const w = lessonWorld(makeEnv(DEFAULT, {}));
  expect(w.curve[2].sil).toBeCloseTo(silhouette(standardize(w.rows), w.curve[2].labels), 9);
  expect(w.none.curve[2].sil).toBeCloseTo(silhouette(standardize(w.none.rows), w.none.curve[2].labels), 9);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–8)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 8; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

// ───────────────────────────── przykład ręczny i teksty ─────────────────────────────

it('przykład ręczny: liczby ze specyfikacji', () => {
  const t2 = whatAt('odleglosc', DEFAULT);
  for (const s of ['169 + 36 + 25 = 230', '49 + 64 + 100 = 213', '81 + 49 + 484 = 614', `pierwiastek z 230 = ${fmtFixed(15.2, 1)}`, `odległość ${fmtFixed(14.6, 1)}`, `odległość ${fmtFixed(24.8, 1)}`, 'Najbliżej jest B']) expect(t2).toContain(s);
  const t5 = whatAt('przesun', DEFAULT);
  for (const s of ['4 + 6 + 5 + 9 = 24', '24 / 4 = 6', '68 / 4 = 17', '160 / 4 = 40', '(6; 17; 40)']) expect(t5).toContain(s);
  const t7 = whatAt('skala', DEFAULT);
  for (const s of [`${fmtFixed(300.3, 1)}; ${fmtFixed(600.1, 1)} i ${fmtFixed(1320, 1)}`, 'najbliżej jest A', `169 + 36 + ${fmtInt(90000)} = ${fmtInt(90205)}`]) expect(t7).toContain(s);
});

it('teksty zależne od ziarna: liczba obrotów i lista zmian zgodne ze śladem (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const w = lessonWorld(makeEnv(seed, {})), r = roundsToCalm(w.trace);
    const t = whatAt('powtarzaj', seed);
    expect(t).toContain(`W obrocie nr ${fmtInt(r)} nikt`);
    expect(w.trace[w.trace.length - 1].changed).toBe(0);
    for (let j = 1; j < w.trace.length - 1; j++) expect(w.trace[j].changed).toBeGreaterThan(0);
  }
});

// ───────────────────────────── twierdzenia na wielu ziarnach ─────────────────────────────

it('typy prawdziwe: k = 3 wygrywa sylwetką i łokciem; bez struktury sylwetka niska i płaska (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 6; seed++) {
    const w = lessonWorld(makeEnv(seed, {}));
    expect(bestKs(w.curve)).toEqual([3]);
    expect(elbowK(w.curve)).toBe(3);
    expect(w.curve[2].sil).toBeGreaterThan(0.6);
    const s0 = w.none.curve.slice(1).map((f) => f.sil);
    for (const s of s0) { expect(s).toBeGreaterThan(0.1); expect(s).toBeLessThan(0.35); }
    expect(Math.max(...s0) - Math.min(...s0)).toBeLessThanOrEqual(0.05);
    // sekundy bez standaryzacji psują zgodność, standaryzacja ją przywraca
    expect(agreement(w.sec.labels, w.truth, 3)).toBeLessThan(agreement(w.curve[2].labels, w.truth, 3) - 0.1);
    // plasterki: skupiska w sekundach różnią się głównie długością sesji
    const ses = w.sec.centers.map((c) => c[2]).sort((a, b) => a - b);
    expect(ses[1] - ses[0]).toBeGreaterThan(10);
    expect(ses[2] - ses[1]).toBeGreaterThan(10);
  }
});

it('pułapki: odstęp 0 obniża sylwetkę; sekundy obniżają zgodność; jednostka bez znaczenia po standaryzacji (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const s2 = sepWorld(makeEnv(seed, { odstep: 2 })).fits[1].sil, s0 = sepWorld(makeEnv(seed, { odstep: 0 })).fits[1].sil;
    expect(s0).toBeLessThan(0.3);
    const knee = (f: { wcss: number }[]): number => (f[0].wcss - f[1].wcss) / (f[1].wcss - f[2].wcss);
    expect(knee(sepWorld(makeEnv(seed, { odstep: 0 })).fits)).toBeLessThan(2.5);
    expect(knee(sepWorld(makeEnv(seed, { odstep: 2 })).fits)).toBeGreaterThan(5);
    expect(s2).toBeGreaterThan(0.6);
    const raw = unitFit(makeEnv(seed, { sekundy: false, standaryzacja: false })).agree, sec = unitFit(makeEnv(seed, { sekundy: true, standaryzacja: false })).agree;
    expect(sec).toBeLessThan(raw - 0.1);
    const a = unitFit(makeEnv(seed, { sekundy: false, standaryzacja: true })), b = unitFit(makeEnv(seed, { sekundy: true, standaryzacja: true }));
    expect(Math.abs(a.agree - b.agree)).toBeLessThan(0.01);
  }
});

it('przebieg domyślny: 3–8 obrotów, trafione typy, jeden zły start z pięciu, inne najlepsze k w sekundach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const env = makeEnv(DEFAULT, {}), w = lessonWorld(env), r = roundsToCalm(w.trace);
  expect(r).toBeGreaterThanOrEqual(3);
  expect(r).toBeLessThanOrEqual(8);
  expect(agreement(w.trace[w.trace.length - 1].labels, w.truth, 3)).toBeGreaterThan(0.97);
  const st = startsWorld(env), best = Math.min(...st.runs.map((x) => x.wcss));
  expect(st.runs.filter((x) => x.wcss > best * 1.05).length).toBe(1);
  expect(bestKs(z4State(makeEnv(DEFAULT, { sekundy: true, standaryzacja: false })).fits)).not.toContain(3);
  expect(bestKs(z4State(makeEnv(DEFAULT, { sekundy: false, standaryzacja: true })).fits)).toEqual([3]);
});

it('suwak „po ilu obrotach” mieści prawdę z zapasem: obroty < NEVER − 3 (ziarna 1–200)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let worst = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const g = rngs(makeEnv(seed, {})), { rows, truth } = drawPlayers(g.data);
    worst = Math.max(worst, roundsToCalm(traceRun(rows, truth, rows, K_TRUE, g.start)));
  }
  expect(worst).toBeLessThan(NEVER - 3);
  for (const seed of [DEFAULT, 3]) {
    const g = rngs(makeEnv(seed, {})), { rows, truth } = drawPlayers(g.data);
    expect(roundsToCalm(traceRun(rows, truth, rows, K_TRUE, g.start))).toBe(roundsToCalm(lessonWorld(makeEnv(seed, {})).trace));
  }
});

it('pułapka „starty”: wyraźnie gorszy start albo podpis o zmianie ziarna (ziarna 1–40)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const demo = traps.find((t) => t.demo && /Start/.test(t.watch ?? ''))!.demo!;
  let found = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const env = makeEnv(seed, { start: 1 }), w = startsWorld(env), ws = w.runs.map((r) => r.wcss);
    expect(w.hasWorse).toBe(Math.max(...ws) > 1.2 * Math.min(...ws));
    const cap = (demo.view(demo.init(env), env) as SceneSpec).caption ?? '';
    const ro = demo.readouts!(demo.init(env), env).map((r) => r.label).join(' | ');
    if (w.hasWorse) { found++; expect(cap).not.toBe(NO_WORSE); expect(ro).not.toContain('wyraźnie gorszy'); } else { expect(cap).toBe(NO_WORSE); expect(ro).toContain('wyraźnie gorszy'); }
  }
  expect(found).toBeGreaterThanOrEqual(36);
});

it('reguła sylwetki ma trzy progi; krok 9 podaje zakres chmury bez struktury', () => {
  const z1 = task('14.1-z1') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(richToPlain(resolveText(z1.explanation, undefined as never, env))).toContain('od ok. 0,25 do 0,5');
  const st = z1.demo!.init(env);
  expect(z1.reveal(Math.round(st.sil * 20) / 20, st, env).comment).toContain('od 0,25 do 0,5');
  const w = lessonWorld(env), ns = w.none.curve.slice(1).map((f) => f.sil);
  const t9 = whatAt('odpowiedz', DEFAULT, { brak: true });
  if (Math.max(...ns) - Math.min(...ns) <= 0.05) expect(t9).toContain(`wszystkie między ${fmtFixed(Math.min(...ns), 2)} a ${fmtFixed(Math.max(...ns), 2)}`);
  expect(t9).not.toContain('bez szczytu,');
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

it('typowe pomyłki nigdy nie są „blisko” (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pr = lesson.steps[idx('powtarzaj')].predict as PredictTask;
  const z1 = task('14.1-z1') as PredictTask;
  for (let seed = 1; seed <= 6; seed++) {
    const env = makeEnv(seed, lesson.params.reduce((a, p) => ({ ...a, [p.id]: p.default }), {}));
    expect(pr.reveal(NEVER, { phase: 6 }, env).verdict).toBe('daleko');
    const st = z1.demo!.init(env);
    for (const g of [0.6, 0.7, 0.8, 1]) expect(z1.reveal(g, st, env).verdict).toBe('daleko');
    expect(z1.reveal(Math.round(st.sil * 20) / 20, st, env).verdict).toBe('trafione');
    expect(st.sil).toBeGreaterThanOrEqual(0.1);
    expect(st.sil).toBeLessThanOrEqual(0.35);
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('14.1-z2') as NumericTask;
  expect(z2.answer).toBe(469);
  expect(gradeTask(z2, '469').correct).toBe(true);
  for (const wrong of ['37', '21,7', '54']) expect(gradeTask(z2, wrong).correct).toBe(false);
  const z4 = task('14.1-z4') as ManipulationTask;
  for (const k of [2, 3, 4, 5, 6]) {
    const env = makeEnv(DEFAULT, { k, sekundy: false, standaryzacja: true });
    expect(z4.check(z4.demo.init(env), env).ok).toBe(false);
  }
});

// ───────────────────────────── obraz ─────────────────────────────

const noLabelProblems = (v: SceneSpec, W: number, H: number, where: string): void => expect(labelProblems(v, W, H, where)).toEqual([]);

describe('podpisy w kadrze', () => {
  it('kroki (3 ziarna) i ustawienia przełączników', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => noLabelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`));
    for (const params of [{ sekundy: true }, { k: 1 }, { k: 6 }, { brak: true, k: 6 }] as Params[]) {
      const { views } = runSteps(lesson, DEFAULT, params, ANSWERS);
      views.forEach((v, i) => noLabelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`));
    }
  });
  it('piaskownica, pułapki i sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    for (const params of [{}, { k: 8 }, { k: 1, sekundy: true, standaryzacja: false }, { n: 2000 }]) {
      const env = makeEnv(DEFAULT, { k: 3, n: 600, odstep: 2, restarty: 10, standaryzacja: true, sekundy: false, plusplus: true, brak: false, ...params });
      noLabelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(params)}`);
    }
    const trapParams: Record<string, Array<Record<string, unknown>>> = {
      'trzy-segmenty': [{ odstep: 0 }, { odstep: 2 }],
      jednostki: [{ sekundy: false, standaryzacja: false }, { sekundy: true, standaryzacja: false }, { sekundy: true, standaryzacja: true }],
      'jeden-przebieg': [1, 2, 3, 4, 5].map((start) => ({ start })),
    };
    for (const t of lesson.traps) for (const p of trapParams[t.id]) {
      const env = makeEnv(DEFAULT, p as never);
      noLabelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`);
    }
    for (const id of ['14.1-z1', '14.1-z4']) {
      const d = (task(id) as PredictTask).demo!, env = makeEnv(DEFAULT, { k: 2, sekundy: false, standaryzacja: true });
      noLabelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, id);
    }
  });
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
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

it('odnośniki [[…]] trafiają w słownik, terminy nie padają przed wprowadzeniem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  // przed krokiem „start” nie pada „skupisk…” ani „k-średnich”
  const early = [resolveText(lesson.question, states[0], env), ...lesson.steps.slice(0, idx('start')).flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])].map(richToPlain).join(' ');
  expect(early).not.toMatch(/skupisk|k-średnich|sylwetk|łok(ieć|ciem)/);
});
