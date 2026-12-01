import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { syntheticControl, syntheticControlPlacebo } from '../../src/stats/causal';
import lesson, { PREDICT_EFFECT, effectVerdict, type State } from '../../src/lessons/11.9/lesson';
import { DONORS, GAL, HOL, MIX_GAL, MIX_TUN, STREAM_DATA, TUN, drawWorld, fitOf, gridOf, nearBest, normalize } from '../../src/lessons/11.9/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_EFFECT]: -1 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const avg = (xs: readonly number[], a: number, b: number): number => { let s = 0; for (let i = a; i < b; i++) s += xs[i]; return s / (b - a); };
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const memo = new Map<number, ReturnType<typeof runSteps<State>>>();
/** Przebieg lekcji z odpowiedzią na predykcję; wynik pamiętany, bo kilka testów czyta te same ziarna. */
const run = (seed: number): ReturnType<typeof runSteps<State>> => { if (!memo.has(seed)) memo.set(seed, runSteps(lesson, seed, {}, ANSWERS)); return memo.get(seed)!; };
const world = (seed: number, opts = {}): ReturnType<typeof drawWorld> => drawWorld(makeEnv(seed, {}).rng(STREAM_DATA), opts);
/** Sobowtór „ręcznie”: pętla po dniach z surowych szeregów. */
const synth = (w: ReturnType<typeof drawWorld>, ws: readonly number[]): number[] => w.arena.map((_, t) => ws.reduce((s, x, j) => s + x * w.donors[j][t], 0));
const rmspe = (w: ReturnType<typeof drawWorld>, ws: readonly number[]): number => { const s = synth(w, ws); let q = 0; for (let t = 0; t < w.t0; t++) q += (w.arena[t] - s[t]) ** 2; return Math.sqrt(q / w.t0); };
const effectOf = (w: ReturnType<typeof drawWorld>, ws: readonly number[]): number => { const s = synth(w, ws); let q = 0; for (let t = w.t0; t < w.n; t++) q += w.arena[t] - s[t]; return q / (w.n - w.t0); };

describe('liczby lekcji', () => {
  it('wartości oczekiwane ze specyfikacji (numpy): zmiany dawców i różnice w różnicach', () => {
    const rhythm = [-0.4, -0.4, -0.4, -0.4, 0, 0.8, 0.8];
    const mean = (f: (d: number) => number, a: number, b: number): number => { let s = 0; for (let d = a; d < b; d++) s += f(d) + rhythm[d % 7]; return s / (b - a); };
    const arena = (d: number): number => 20.4 + 0.012 * d - (d >= 56 ? 1 : 0);
    expect(mean(arena, 0, 56)).toBeCloseTo(20.73, 9);
    expect(mean(arena, 56, 84)).toBeCloseTo(20.234, 9);
    const changes = [[18, 0.04, 1.68, -2.176], [24, -0.03, -1.26, 0.764], [12.5, 0, 0, -0.496], [16, -0.02, -0.84, 0.344], [15, 0.01, 0.42, -0.916]];
    for (const [lv, tr, ch, did] of changes) {
      const f = (d: number): number => lv + tr * d;
      expect(mean(f, 56, 84) - mean(f, 0, 56)).toBeCloseTo(ch, 9);
      expect(mean(arena, 56, 84) - mean(arena, 0, 56) - (mean(f, 56, 84) - mean(f, 0, 56))).toBeCloseTo(did, 9);
    }
    expect(DONORS.map((d) => d.id)).toEqual(['galeria', 'tunel', 'hol', 'warsztat', 'taras']);
  });
  it('przeliczenie inną drogą (3 ziarna): efekt i błąd przed z surowych szeregów, wagi dopuszczalne', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = run(seed);
      const s = states[idx('efekt') + 1], w = s.w, ws = Array.from(s.fit.weights);
      let sum = 0; for (const x of ws) { expect(x).toBeGreaterThanOrEqual(0); sum += x; }
      expect(sum).toBeCloseTo(1, 9);
      expect(Math.abs(formulasAt(idx('efekt'), states, env)[0].result.value - effectOf(w, ws))).toBeLessThan(0.0051);
      expect(rmspe(w, ws)).toBeCloseTo(s.fit.preRmspe, 9);
      // dopasowanie jest co najmniej tak dobre jak wagi z generatora (0,6 / 0,4)
      expect(rmspe(w, ws)).toBeLessThanOrEqual(rmspe(w, [MIX_GAL, MIX_TUN, 0, 0, 0]) + 1e-9);
    }
  });
  it('wagi dokładne = wagi z funkcji bibliotecznej (rzutowany spadek gradientu), także przy krótkim okresie przed', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const [seed, before] of [[DEFAULT, 56], [2, 56], [12345, 14]]) {
      const w = world(seed, { before }), mine = fitOf(w), lib = syntheticControl(w.arena, w.donors, w.t0, { tolerance: 1e-12, maxIterations: 200000 });
      mine.weights.forEach((x, j) => expect(Math.abs(x - lib.weights[j]), `ziarno ${seed}, dawca ${j}`).toBeLessThan(0.001));
      expect(mine.preRmspe).toBeLessThanOrEqual(lib.preRmspe + 1e-9);
    }
  });
  it('przebieg domyślny: mieszanka 0,6 / 0,4, błąd ≈ 0,3, efekt ≈ −1, Arena pierwsza w placebo, jedyna mieszanka w progu', () => {
    const { states } = run(DEFAULT), s = states[idx('placebo') + 1], ws = Array.from(s.fit.weights);
    expect(ws[GAL]).toBeGreaterThan(0.55); expect(ws[GAL]).toBeLessThan(0.65);
    expect(ws[TUN]).toBeGreaterThan(0.35); expect(ws[TUN]).toBeLessThan(0.45);
    expect(rmspe(s.w, ws)).toBeGreaterThan(0.29); expect(rmspe(s.w, ws)).toBeLessThan(0.33);
    expect(effectOf(s.w, ws)).toBeGreaterThan(-1.01); expect(effectOf(s.w, ws)).toBeLessThan(-0.9);
    expect(s.pl!.extreme).toBe(0);
    expect(s.pl!.pValue).toBeCloseTo(1 / 6, 9);
    const w3 = world(DEFAULT, { donors: 3 }), g = gridOf(w3), near = nearBest(g);
    expect(g.bestAt).toEqual([0.6, 0.4, 0]);
    expect(near.map((e) => e.w)).toEqual([[0.6, 0.4, 0]]);
    const alt = g.errs.find((e) => e.w[0] === 0.5 && e.w[1] === 0.45 && e.w[2] === 0.05)!;
    expect(alt.err).toBeLessThan(1.2 * g.best); expect(alt.effect).toBeGreaterThan(-0.8); expect(alt.effect).toBeLessThan(-0.5);
    expect(nearBest(gridOf(world(DEFAULT, { donors: 3, before: 14 }))).length).toBeGreaterThanOrEqual(4);
  });
  it('pierwszy krok: tabela dawców — Galeria najniżej, Tunel najwyżej, zmiany Areny z danych', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = run(seed), s = states[1], { arena, donors, t0, n } = s.w;
      const archange = avg(arena, t0, n) - avg(arena, 0, t0);
      const dids = donors.map((d) => archange - (avg(d, t0, n) - avg(d, 0, t0)));
      expect(dids.indexOf(Math.min(...dids))).toBe(GAL);
      expect(dids.indexOf(Math.max(...dids))).toBe(TUN);
      expect(dids[GAL]).toBeLessThan(-1.5); expect(dids[TUN]).toBeGreaterThan(0.3); expect(Math.abs(dids[HOL] - archange)).toBeLessThan(0.2);
    }
  });
  it('twierdzenia losowe (ziarna 1–20): efekt blisko −1, błąd przed 0,2–0,45, stosunek Areny > 1, p z placebo zgodne z funkcją biblioteczną', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let largest = 0, sameP = 0, checked = 0;
    for (const seed of SEEDS) {
      const { states } = run(seed), s = states[idx('placebo') + 1], ws = Array.from(s.fit.weights);
      expect(Math.abs(effectOf(s.w, ws) + 1)).toBeLessThan(0.6);
      expect(rmspe(s.w, ws)).toBeGreaterThan(0.2); expect(rmspe(s.w, ws)).toBeLessThan(0.45);
      expect(s.pl!.arena).toBeGreaterThan(1);
      if (s.pl!.extreme === 0) largest++;
      if (seed <= 8) { checked++; if (Math.abs(syntheticControlPlacebo(s.w.arena, s.w.donors, s.w.t0).pValue - s.pl!.pValue) < 1e-9) sameP++; }
    }
    expect(largest).toBeGreaterThanOrEqual(15);   // w ok. 85% ziaren Arena ma największy stosunek (300 ziaren: 254)
    expect(sameP).toBeGreaterThanOrEqual(checked - 1);   // różnią się tylko remisy po zaokrągleniu do setnych
  });
});

describe('teksty i wzory', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const { states, env } = run(seed);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) {
          found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
          if (f.note) found += expectArithmetic(f.note, `ziarno ${seed}, ${step.id}, uwaga`);
        }
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(8);
    }
  });
  it('krok „odpowiedz”: zdanie o najmniejszym p tylko przy p = 1 / (1 + liczba dawców) (ziarna 1–60)', { timeout: 4 * LESSON_TEST_TIMEOUT }, () => {
    const k = idx('odpowiedz');
    let variants = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[k + 1], pl = st.pl!;
      const what = richToPlain(resolveText(lesson.steps[k].what, st, env)), min = 1 / (1 + st.w.donors.length);
      if (pl.pValue > min + 1e-9) {
        variants++;
        expect(what, `ziarno ${seed}`).not.toContain('mniejsze być nie może');
        expect(what, `ziarno ${seed}`).toContain('nie wyróżnia się wśród dawców');
      } else expect(what, `ziarno ${seed}`).toContain('mniejsze być nie może');
    }
    expect(variants).toBeGreaterThan(0);
  });
  it('kotwice bez losowości w tekstach kroków', () => {
    const { states, env } = run(DEFAULT);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(what('zadna')).toContain('Galeria −2,18, Tunel +0,76 ms');
    expect(what('sobowtor')).toContain('0,6 × 17,6 = 10,56 i 0,4 × 23,6 = 9,44, razem 10,56 + 9,44 = 20,00 ms');
    expect(richToPlain(resolveText(lesson.steps[idx('sobowtor')].why, states[2], env))).toContain('0,6 × 0,04 − 0,4 × 0,03 = 0,012 ms na dzień');
    expect(what('efekt')).toContain('−1,0 / 21,23 = −4,7%');
    expect(what('placebo')).toContain('p = 1 / 6 = 0,17');
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('od −2,2 do +0,8 ms');
  });
  it('nazwy dawców odmienione, liczba dni i tygodni z danych', () => {
    const { states, env } = run(DEFAULT);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('po 8 tygodniach obserwacji');
    expect(q).toContain('minęły 4 tygodnie');
    expect(q).toContain('(+0,04 ms dziennie)');
    const f = formulasAt(0, states, env).map((x) => x.result.label);
    expect(f).toEqual(['różnica w różnicach z Galerią', 'różnica w różnicach z Tunelem']);
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = run(DEFAULT);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
      if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((g) => g.why));
    }
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    const text = texts.join(' ');
    for (const term of ['syntetyczna grupa kontrolna', 'dawca', 'błąd dopasowania', 'placebo w przestrzeni']) expect(text, term).toContain(`[[${term}`);
  });
});

describe('predykcja i zadania', () => {
  it('predykcja: typowa pomyłka (naiwne przed/po) nigdy nie jest „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[idx('efekt')].predict as PredictTask;
    for (const seed of SEEDS) {
      const { states, env } = run(seed), s = states[idx('efekt') + 1];
      const naive = avg(s.w.arena, s.w.t0, s.w.n) - avg(s.w.arena, 0, s.w.t0), eff = effectOf(s.w, Array.from(s.fit.weights));
      expect(p.reveal(naive, s, env).verdict, `ziarno ${seed}`).toBe('daleko');
      if (Math.abs(naive - eff) > 0.1) expect(p.reveal(Math.round(eff * 20) / 20, s, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(p.reveal(-1, s, env).verdict, `ziarno ${seed}: typ zgodny z rachunkiem bez szumu`).toBe('trafione');
    }
    expect(effectVerdict(-0.6, -0.94, -0.5)).toBe('daleko');
    expect(effectVerdict(-1.25, -0.94, -0.5)).toBe('blisko');
    expect(effectVerdict(-1, -0.63, -0.45)).toBe('trafione');   // zgodne z rachunkiem bez szumu, choć los wypadł inaczej
  });
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z2 = task('11.9-z2') as NumericTask;
    expect(z2.answer).toBe(-0.9);                 // 16,9 − (0,7 × 19,0 + 0,3 × 15,0) = 16,9 − 17,8
    expect(gradeTask(z2, '−0,9 ms').correct).toBe(true);
    expect(gradeTask(z2, '-0,90').correct).toBe(true);
    for (const wrong of ['0,9', '0,7', '-17,8']) expect(gradeTask(z2, wrong).correct, wrong).toBe(false);
    expect(z2.mistakes!.map((m) => m.value)).toEqual([0.9, 0.7]);
    const z3 = task('11.9-z3') as ChoiceTask;
    expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['slaby']);
    expect(gradeTask(z3, ['slaby']).correct).toBe(true);
    expect(gradeTask(z3, ['p005']).correct).toBe(false);
  });
  it('manipulacja: warunek spełnia tylko otoczenie 0,6 / 0,4 / 0 (ziarno domyślne, cała siatka suwaków)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z1 = task('11.9-z1') as ManipulationTask, demo = z1.demo as Demo<unknown>;
    const state = demo.init(makeEnv(DEFAULT, {}));
    let okCount = 0;
    for (let a = 0; a <= 20; a++) for (let b = 0; b <= 20; b++) for (let c = 0; c <= 20; c++) {
      const params = { wg: a / 20, wt: b / 20, wh: c / 20 };
      if (!z1.check(state, makeEnv(DEFAULT, params)).ok) continue;
      okCount++;
      const [g, t, h] = normalize([params.wg, params.wt, params.wh]);
      expect(g, JSON.stringify(params)).toBeGreaterThanOrEqual(0.45); expect(g, JSON.stringify(params)).toBeLessThanOrEqual(0.65);
      expect(t, JSON.stringify(params)).toBeGreaterThanOrEqual(0.35); expect(t, JSON.stringify(params)).toBeLessThanOrEqual(0.5);
      expect(h, JSON.stringify(params)).toBeLessThanOrEqual(0.07);
    }
    expect(okCount).toBeGreaterThan(5);           // wiele suwaków daje te same wagi po znormalizowaniu (3 / 2 / 0 = 0,6 / 0,4 / 0)
    const gridOk = nearBest(gridOf(world(DEFAULT, { donors: 3 }))).map((e) => e.w);
    expect(gridOk).toEqual([[0.6, 0.4, 0]]);   // na siatce co 0,05 próg spełnia tylko 0,6 / 0,4 / 0
    expect(z1.check(state, makeEnv(DEFAULT, { wg: 1, wt: 0, wh: 0 })).ok).toBe(false);
    expect(z1.check(state, makeEnv(DEFAULT, { wg: 0.5, wt: 0.5, wh: 0 })).ok).toBe(false);
    expect(z1.check(state, makeEnv(DEFAULT, { wg: 0, wt: 0, wh: 0 })).ok).toBe(false);   // same zera = wagi równe
    expect(String(z1.check(state, makeEnv(DEFAULT, { wg: 0, wt: 0, wh: 0 })).status)).toContain('Wszystkie suwaki na zero: liczymy wagi równe 0,33 / 0,33 / 0,33.');
    expect(String(z1.check(state, makeEnv(DEFAULT, { wg: 0.6, wt: 0.4, wh: 0 })).status)).toContain('wagi po znormalizowaniu: 0,60 / 0,40 / 0,00.');
    expect(String(z1.check(state, makeEnv(DEFAULT, z1.samples.correct)).status)).toContain('1,05 ×');
    // na każdym ziarnie najlepsza mieszanka z siatki mieści się w progu (także nawrót: stan od nowa daje ten sam wynik)
    for (const seed of [DEFAULT, 2, 12345]) {
      const st = demo.init(makeEnv(seed, {})), best = gridOf(world(seed, { donors: 3 })).bestAt;
      const r = z1.check(st, makeEnv(seed, { wg: best[0], wt: best[1], wh: best[2] }));
      expect(r.ok).toBe(true);
      expect(z1.check(demo.init(makeEnv(seed, {})), makeEnv(seed, { wg: best[0], wt: best[1], wh: best[2] })).ok).toBe(true);
    }
  });
  it('znajdź błąd: błędne są zdania o Arenie jako dawcy i o 10 dniach', () => {
    const z4 = task('11.9-z4') as FindErrorTask;
    expect(gradeTask(z4, ['s2', 's3']).correct).toBe(true);
    expect(gradeTask(z4, ['s1', 's2']).correct).toBe(false);
    expect(gradeTask(z4, ['s2']).correct).toBe(false);
  });
});

describe('pokazy pułapek i piaskownica', () => {
  it('pułapka 1: własna zmiana Galerii nie rusza wag ani błędu przed, a efekt przesuwa o waga × 0,8 × 24 / 28', () => {
    const demo = lesson.traps[0].demo as Demo<{ used: { weights: Float64Array; preRmspe: number; averageEffect: number }; eff0: number }>;
    for (const seed of [DEFAULT, 2, 12345]) {
      const off = demo.init(makeEnv(seed, { szok: false })), on = demo.init(makeEnv(seed, { szok: true }));
      expect(Array.from(on.used.weights)).toEqual(Array.from(off.used.weights));
      expect(on.used.preRmspe).toBeCloseTo(off.used.preRmspe, 12);
      const shift = off.used.averageEffect - on.used.averageEffect;
      expect(shift).toBeCloseTo(off.used.weights[GAL] * 0.8 * (24 / 28), 9);
      expect(Math.abs(on.eff0 - off.used.averageEffect)).toBeLessThan(0.0051);
    }
  });
  it('pułapka 2: inna mieszanka ma podobny błąd przed i inny efekt (ziarno domyślne); krótszy okres przed daje zwykle więcej mieszanek w progu i szerszy rozrzut ich efektów (ziarna 1–40)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo as Demo<{ used: { preRmspe: number; averageEffect: number }; grid: { best: number } }>;
    const P = (o: object) => ({ ...defaultParams(demo.params), ...o });
    const dAlt = demo.init(makeEnv(DEFAULT, P({ inna: true }))), dBest = demo.init(makeEnv(DEFAULT, P({ inna: false })));
    expect(dAlt.used.preRmspe).toBeLessThan(1.2 * dBest.grid.best);
    expect(dAlt.used.averageEffect).toBeGreaterThan(dBest.used.averageEffect + 0.25);
    expect(dBest.used.averageEffect).toBeLessThan(-0.9);
    let more = 0, wider = 0;
    const range = (w: ReturnType<typeof world>): [number, number] => { const e = nearBest(gridOf(w)).map((x) => x.effect); return [e.length, Math.max(...e) - Math.min(...e)]; };
    for (let seed = 1; seed <= 40; seed++) {
      const a = range(world(seed, { donors: 3 })), b = range(world(seed, { donors: 3, before: 14 }));
      if (b[0] > a[0]) more++;
      if (b[1] > a[1]) wider++;
    }
    expect(more).toBeGreaterThanOrEqual(28);    // ok. 80% ziaren (40 ziaren: 32)
    expect(wider).toBeGreaterThanOrEqual(28);
  });
  it('piaskownica: domyślne ustawienia dają liczby kroków; zmiana Galerii i brak efektu przesuwają wynik', () => {
    const sb = lesson.sandbox as Demo<{ used: { averageEffect: number; preRmspe: number }; fit: { weights: Float64Array } }>;
    const P = (o: object) => makeEnv(DEFAULT, { ...defaultParams(sb.params), ...o });
    const { states } = run(DEFAULT);
    const d = sb.init(P({}));
    expect(d.used.averageEffect).toBeCloseTo(states[1].fit.averageEffect, 12);
    expect(d.used.preRmspe).toBeCloseTo(states[1].fit.preRmspe, 12);
    expect(sb.init(P({ szok: true })).used.averageEffect).toBeLessThan(d.used.averageEffect - 0.3);
    expect(sb.init(P({ efekt: 0 })).used.averageEffect).toBeGreaterThan(d.used.averageEffect + 0.7);
    for (const przed of [14, 56]) for (const szum of [0, 0.5]) expect(Number.isFinite(sb.init(P({ przed, szum, auto: false, wg: 0, wt: 0, wh: 0, ww: 0, wp: 0 })).used.preRmspe)).toBe(true);
    const manual = sb.init(P({ auto: false }));   // suwaki 0,6 / 0,4 / 0 / 0 / 0
    expect(manual.used.preRmspe).toBeGreaterThan(d.used.preRmspe - 1e-9);
    expect(manual.used.preRmspe).toBeLessThan(d.used.preRmspe * 1.1);
    const ro = sb.readouts!(sb.init(P({ auto: false, wg: 0, wt: 0, wh: 0, ww: 0, wp: 0 })), P({ auto: false }));
    expect(ro[0].text).toContain('wszystkie suwaki 0');
    expect(drawWorld(makeEnv(DEFAULT, {}).rng(STREAM_DATA)).arena).toEqual(states[0].w.arena);
    expect(fitOf(states[0].w).weights).toEqual(states[0].fit.weights);
  });
});

describe('sceny', () => {
  it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki i sceny zadań na skrajach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) run(seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const prawda of [false, true]) runSteps(lesson, DEFAULT, { prawda }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `prawda ${prawda}/${i}`)).toEqual([]));
    for (const v of demoVariants(lesson.sandbox)) for (const seed of v.label === 'wartości domyślne' ? [DEFAULT, 5] : [DEFAULT]) {
      const env = makeEnv(seed, v.params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${v.label}/${seed}`)).toEqual([]);
    }
    for (const t of lesson.traps) for (const v of demoVariants(t.demo!)) {
      const env = makeEnv(DEFAULT, v.params), demo = t.demo as Demo<unknown>;
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${v.label}`)).toEqual([]);
    }
    const z1 = (task('11.9-z1') as ManipulationTask).demo as Demo<unknown>;
    for (const v of demoVariants(z1)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(z1.view(z1.init(env), env), AREA.zadania.W, AREA.zadania.H, `z1 ${v.label}`)).toEqual([]);
    }
    for (const params of [{ wg: 0.6, wt: 0.4, wh: 0 }, { wg: 0, wt: 0, wh: 1 }]) {
      const env = makeEnv(DEFAULT, params);
      expect(labelProblems(z1.view(z1.init(env), env), AREA.zadania.W, AREA.zadania.H, `z1 ${JSON.stringify(params)}`)).toEqual([]);
    }
  });
  it('okres po jest schowany w krokach 1–3 i w zadaniu z wagami; prawda tylko na życzenie', () => {
    const { views } = run(DEFAULT);
    const opacity = (v: (typeof views)[number], id: string, key: string): number => {
      const a = v.actors.find((x) => x.id === id)!;
      return (a as unknown as { series: Array<{ key: string; opacity?: number }> }).series.find((s) => s.key === key)!.opacity ?? 1;
    };
    for (let i = 0; i <= 3; i++) expect(opacity(views[i], 'sobowtor', 'po'), `krok ${i}`).toBe(0);
    expect(opacity(views[4], 'sobowtor', 'po')).toBe(1);
    expect(opacity(views[1], 'sobowtor', 'przed')).toBe(0);
    expect(opacity(views[2], 'sobowtor', 'przed')).toBe(1);
    for (const v of views) expect(opacity(v, 'prawda', 'p')).toBe(0);
    expect(opacity(runSteps(lesson, DEFAULT, { prawda: true }, ANSWERS).views[4], 'prawda', 'p')).toBe(1);
    const z1 = (task('11.9-z1') as ManipulationTask).demo as Demo<unknown>, env = makeEnv(DEFAULT, { wg: 0.6, wt: 0.4, wh: 0 });
    expect(opacity(z1.view(z1.init(env), env), 'sobowtor', 'po')).toBe(0);
  });
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms, wagi w kroku 3 zbiegają do wag z danych', () => {
    const { states, env, views } = run(DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    const path = states[idx('dopasowanie') + 1].path!;
    expect(path[0]).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
    expect(path[path.length - 1]).toEqual(Array.from(states[idx('dopasowanie') + 1].fit.weights));
    for (const ws of path) { expect(ws.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); for (const x of ws) expect(x).toBeGreaterThanOrEqual(0); }
    // błąd przed maleje wzdłuż drogi (z niewielkim zapasem na ostatni skok do wyniku dokładnego)
    const w = states[1].w, errs = path.map((ws) => rmspe(w, ws));
    for (let i = 1; i < errs.length - 1; i++) expect(errs[i]).toBeLessThanOrEqual(errs[i - 1] + 1e-9);
  });
  it('czasy: setup i kroki < 300 ms', () => {
    const env = makeEnv(DEFAULT, {});
    let t = performance.now(); let s = lesson.setup(env); expect(performance.now() - t).toBeLessThan(300);
    for (const step of lesson.steps) { t = performance.now(); s = step.apply(s, env); expect(performance.now() - t, step.id).toBeLessThan(300); }
  });
});
