import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, MethodTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_TOTAL, totalVerdict, type State } from '../../src/lessons/14.10/lesson';
import {
  BASE_CFG, NO_REPS, UNITS, addReps, drawWorld, spillRegression, summarize, type World,
} from '../../src/lessons/14.10/model';
import { cfgOf } from '../../src/lessons/14.10/sandbox';
import { clusterRobustComparison } from '../../src/stats/experiments';
import { linearRegression } from '../../src/stats/models';
import { drawMultiplayerMatches, drawPlayerPopulation } from '../../src/world/players';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonDemos, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_TOTAL]: 0.5 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const world = (seed: number, over: Partial<typeof BASE_CFG> = {}): World => drawWorld(makeEnv(seed, {}), { ...BASE_CFG, ...over });
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

describe('przeliczenie i zgodność z biblioteką', () => {
  it('średnie grup z surowego świata (inna droga, 3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, {});
      const pop = drawPlayerPopulation({ players: 3200, days: 1 }, env.rng(1));
      const m = drawMultiplayerMatches(pop, { unit: 'player', salt: 1410 }, env.rng(2));
      let sT = 0, nT = 0, sC = 0, nC = 0;
      for (let r = 0; r < m.score.length; r++) if (m.treated[r]) { sT += m.score[r]; nT++; } else { sC += m.score[r]; nC++; }
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      expect(states[1].shown.meanT).toBeCloseTo(sT / nT, 1);
      expect(states[1].shown.meanC).toBeCloseTo(sC / nC, 1);
      expect(Math.abs(states[1].shown.diff - (sT / nT - sC / nC))).toBeLessThan(0.0101);
    }
  });
  it('błąd naiwny i grupowy zgodne z clusterRobustComparison (wszystkie jednostki, 3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const unit of UNITS) {
        const w = world(seed, { unit }), s = summarize(w), lib = clusterRobustComparison(w.m.score, w.m.treated, w.key);
        expect(s.diff, `${seed}/${unit}`).toBeCloseTo(lib.difference, 9);
        expect(s.naiveSe, `${seed}/${unit}`).toBeCloseTo(lib.naive.standardError, 9);
        expect(s.clusterSe, `${seed}/${unit}`).toBeCloseTo(lib.clustered.standardError, 9);
        expect(s.clusters).toBe(lib.clusters);
      }
    }
  });
  it('mecz ręczny: 22 i 18,5, różnica 3,5; po wdrożeniu wszystkim 20,5 − 20 = 0,5', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = formulasAt(idx('jeden-mecz'), states, env);
    expect(f.map((x) => x.result.value)).toEqual([22, 18.5]);
    expect(f.map((x) => x.result.text)).toEqual(['22', '18,5']);
    expect(22 - 18.5).toBe(3.5);
    expect(20 + 2 - 1.5 - 20).toBe(0.5);
    expect(formulasAt(idx('wdrozenie'), states, env)[0].result.value).toBe(0.5);
    expect(formulasAt(idx('gospodarka'), states, env).map((x) => x.result.value)).toEqual([0.5, 3.5]);
  });
  it('pokazane składniki dają pokazany wynik (ziarna 1–20, cztery jednostki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const unit of seed <= 5 ? UNITS : (['match'] as const)) {
        const { states, env } = runSteps(lesson, seed, { unit }, ANSWERS);
        let found = 0;
        lesson.steps.forEach((step, k) => {
          for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}/${unit}, ${step.id}`);
          found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}/${unit}, ${step.id}, co robimy`);
        });
        expect(found).toBeGreaterThan(5);
      }
    }
  });
  it('wzory z podstawieniem: efekt schematu z pokazanych błędów, połowa przedziału z pokazanych liczb', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const [deff, half] = formulasAt(idx('cena'), states, env);
      const [cl, nv] = [deff.expr[1], deff.expr[3]].map((t) => (t as { value: number }).value);
      expect(deff.result.value).toBeCloseTo(Math.round((cl / nv) ** 2 * 100) / 100, 9);
      const [t, se] = [half.expr[0], half.expr[2]].map((x) => (x as { value: number }).value);
      expect(half.result.value).toBeCloseTo(Math.round(t * se * 100) / 100, 9);
    }
  });
  it('regresja: przy losowaniu graczy oba efekty, przy meczach i serwerach niewykonalna', () => {
    for (const seed of SEEDS) {
      const reg = spillRegression(world(seed))!;
      expect(Math.abs(reg.direct.est - 2), `ziarno ${seed}`).toBeLessThan(1.3);
      expect(reg.spill.lower, `ziarno ${seed}`).toBeLessThan(-1.5 + 0.0001 + 1.3);
      expect(reg.spill.upper).toBeGreaterThan(-1.5 - 1.3);
    }
    expect(spillRegression(world(DEFAULT, { unit: 'match' }))).toBeNull();
    expect(spillRegression(world(DEFAULT, { unit: 'server' }))).toBeNull();
    expect(spillRegression(world(DEFAULT, { unit: 'team' }))).not.toBeNull();
  });
});

describe('przebieg domyślny (ziarno lekcji)', () => {
  it('kryteria ziarna: wyniki bliskie kotwicom specyfikacji', () => {
    const s = (over: Partial<typeof BASE_CFG>) => summarize(world(DEFAULT, over)).shown;
    expect(s({}).diff).toBeGreaterThan(1.8); expect(s({}).diff).toBeLessThan(2.2);
    expect(s({ unit: 'team' }).diff).toBeGreaterThan(1.5); expect(s({ unit: 'team' }).diff).toBeLessThan(2.4);
    expect(s({ unit: 'match' }).diff).toBeGreaterThan(0.2); expect(s({ unit: 'match' }).diff).toBeLessThan(0.9);
    expect(s({ unit: 'match', spill: 1.5 }).diff).toBeGreaterThan(3.1); expect(s({ unit: 'match', spill: 1.5 }).diff).toBeLessThan(3.8);
    expect(s({ spill: 1.5 }).diff).toBeGreaterThan(1.8); expect(s({ spill: 1.5 }).diff).toBeLessThan(2.3);
    expect(s({}).naiveSe).toBeCloseTo(0.32, 1);
    expect(s({ unit: 'match' }).clusterSe).toBeGreaterThan(0.4); expect(s({ unit: 'match' }).clusterSe).toBeLessThan(0.47);
    expect(s({ unit: 'match' }).deff).toBeGreaterThan(1.6); expect(s({ unit: 'match' }).deff).toBeLessThan(2.0);
    expect(s({ unit: 'server' }).deff).toBeGreaterThan(1.5);
    const reg = spillRegression(world(DEFAULT))!;
    expect(reg.spill.est).toBeGreaterThan(-2.2); expect(reg.spill.est).toBeLessThan(-0.8);
    // przedział grupowy z losowania meczów obejmuje prawdę całkowitą, a wynik po graczach jej nie obejmuje
    const m = s({ unit: 'match' }), p = s({});
    expect(m.clustered[0] <= 0.5 && 0.5 <= m.clustered[1]).toBe(true);
    expect(p.naive[0] > 0.5).toBe(true);
  });
  it('twierdzenia z tekstów na ziarnach 1–20 (gracz ≈ efekt bezpośredni, mecz ≈ całkowity, gospodarka)', () => {
    for (const seed of SEEDS) {
      const p = summarize(world(seed)), t = summarize(world(seed, { unit: 'team' })), m = summarize(world(seed, { unit: 'match' }));
      const e = summarize(world(seed, { spill: 1.5 })), em = summarize(world(seed, { unit: 'match', spill: 1.5 }));
      expect(Math.abs(p.diff - 2), `gracz ${seed}`).toBeLessThan(4 * p.naiveSe);
      expect(Math.abs(t.diff - 2), `drużyna ${seed}`).toBeLessThan(4 * t.clusterSe);
      expect(Math.abs(m.diff - 0.5), `mecz ${seed}`).toBeLessThan(4 * m.clusterSe);
      expect(Math.abs(em.diff - 3.5), `mecz, gospodarka ${seed}`).toBeLessThan(4 * em.clusterSe);
      expect(Math.abs(e.diff - p.diff), `prawie tak samo ${seed}`).toBeLessThan(0.3);
      expect(m.clusterSe, `mecz ${seed}`).toBeGreaterThan(m.naiveSe);
      expect(p.shown.deff, `gracz ${seed}`).toBeLessThan(1.1);
      expect(m.shown.deff).toBeGreaterThan(1.3);
      expect(m.diff).toBeLessThan(p.diff);       // „test po graczach zawyża” — zawsze w tych ziarnach
      expect(em.diff).toBeGreaterThan(e.diff);   // „w drugą stronę zaniża”
    }
  });
  it('powtórzenia (300): naiwny przedział pokrywa prawdę rzadziej niż grupowy; grupowy około 95%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, {}), w = drawWorld(env, { ...BASE_CFG, unit: 'match' });
      const r = addReps(NO_REPS, w.cfg, w.skill10, env.rng(3), 300);
      expect(r.diffs.length, `ziarno ${seed}`).toBe(300);
      expect(r.coverNaive / 300, `naiwny ${seed}`).toBeLessThan(0.92);
      expect(r.coverNaive / 300).toBeGreaterThan(0.78);
      expect(r.coverCluster / 300, `grupowy ${seed}`).toBeGreaterThan(0.91);
      expect(r.coverCluster / 300).toBeLessThan(0.99);
    }
    // przy losowaniu graczy prawda całkowita jest niemal nigdy pokryta (test odpowiada na inne pytanie)
    const env = makeEnv(DEFAULT, {}), w = drawWorld(env, BASE_CFG), r = addReps(NO_REPS, w.cfg, w.skill10, env.rng(3), 100);
    expect(r.coverNaive / 100).toBeLessThan(0.1);
    expect(r.coverCluster / 100).toBeLessThan(0.1);
  });
  it('piaskownica z ustawieniami domyślnymi daje te same liczby co krok 5', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), k = idx('cale-mecze');
    const senv = makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
    const r = lesson.sandbox.readouts!(lesson.sandbox.init(senv), senv);
    const f = lesson.steps[k].formulas!(states[k + 1], env)[0];
    expect(r[0].text).toBe(`${f.result.text} pkt`);
    expect(cfgOf(senv)).toEqual({ ...BASE_CFG, unit: 'match' });
  });
});

describe('predykcje i zadania', () => {
  it('typowa pomyłka (wynik testu po graczach) nigdy nie jest „blisko” ani trafiona', () => {
    for (let g = -2; g <= 4; g += 0.5) {
      if (Math.abs(g - 2) <= 0.25) expect(totalVerdict(g), `g=${g}`).toBe('daleko');
    }
    expect(totalVerdict(0.5)).toBe('trafione');
    expect(totalVerdict(1)).toBe('blisko');
    expect(totalVerdict(-1.5)).toBe('daleko');
    const p = lesson.steps[idx('wdrozenie')].predict as PredictTask, { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(p.reveal(2, states[idx('wdrozenie') + 1], env).verdict).toBe('daleko');
    expect(p.reveal(0.5, states[idx('wdrozenie') + 1], env).truthText).toBe('+0,5 pkt');
  });
  it('predykcja z3: prawda ze stanu, pomyłka 0,5 zawsze „daleko” (ziarna 1–20)', () => {
    const z3 = task('14.10-z3') as PredictTask;
    for (const seed of SEEDS) {
      const env = makeEnv(seed, {}), d = summarize(world(seed, { unit: 'team' })).shown.diff;
      expect(z3.reveal(0.5, {}, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(z3.reveal(Math.round(d * 2) / 2, {}, env).verdict, `ziarno ${seed}`).toBe('trafione');
    }
    expect(z3.samples.correct).toBeCloseTo(Math.round(summarize(world(DEFAULT, { unit: 'team' })).shown.diff * 2) / 2, 9);
  });
  it('klucze odpowiedzi', () => {
    const z2 = task('14.10-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(29.2, 9);
    expect(gradeTask(z2, '29,2').correct).toBe(true);
    expect(gradeTask(z2, '29,2 pkt').correct).toBe(true);
    for (const wrong of ['28,8', '30', '29,6']) expect(gradeTask(z2, wrong).correct, wrong).toBe(false);
    expect(z2.mistakes!.map((m) => m.value)).toEqual([28.8, 30, 29.6]);
    const z1 = task('14.10-z1') as MethodTask;
    expect(z1.scenarios.map((s) => s.correct)).toEqual(['gracz', 'druzyna', 'mecz', 'serwer']);
    const z4 = task('14.10-z4') as FindErrorTask;
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(z4.hints[1]).not.toMatch(/przeniesieni|efekt bezpośredni/);
  });
});

describe('teksty, obrazy, słownik', () => {
  it('terminy nie padają przed wprowadzeniem', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const late = /interferenc|przelewaj|efekt bezpośredni|losowanie całych|efekt schematu|błąd grupowy/i;
    const early = [resolveText(lesson.question, states[0], env), ...[0, 1].flatMap((k) => [resolveText(lesson.steps[k].what, states[k + 1], env), resolveText(lesson.steps[k].why, states[k + 1], env)])];
    early.forEach((t, i) => { if (i < 3) expect(t).not.toMatch(late); });
    expect(richToPlain(early[3])).not.toMatch(/interferenc|losowanie całych|efekt schematu/i);
    const p = lesson.steps[idx('wdrozenie')].predict as PredictTask;
    expect(p.prompt).not.toMatch(/interferenc/i);
  });
  it('treść zależna od jednostki: każda z czterech jednostek daje sensowny krok 5 i 6', () => {
    for (const unit of UNITS) {
      const { states, env } = runSteps(lesson, DEFAULT, { unit }, ANSWERS);
      const t5 = richToPlain(resolveText(lesson.steps[idx('cale-mecze')].what, states[idx('cale-mecze') + 1], env));
      expect(t5, unit).toContain('W tym losowaniu średnia graczy');
      const t6 = richToPlain(resolveText(lesson.steps[idx('cena')].what, states[idx('cena') + 1], env));
      expect(t6, unit).toMatch(/Połowa przedziału grupowego: \d,\d\d × \d,\d\d = \d,\d\d pkt/);
      if (unit === 'server') expect(t6).toContain('niestabilny');
      if (unit === 'player') expect(t6).toContain('osobną jednostką');
      expect(states[idx('cale-mecze') + 1].unit).toBe(unit);
      expect(states[idx('odpowiedz') + 1].unit).toBe('match');
    }
  });
  it('przełącznik gospodarki zmienia scenę kroku 4, ale nie liczby w tekście', () => {
    const on = runSteps(lesson, DEFAULT, { economy: true }, ANSWERS), off = runSteps(lesson, DEFAULT, { economy: false }, ANSWERS), k = idx('gospodarka');
    expect(on.states[k + 1].eco).toBe(true);
    expect(off.states[k + 1].eco).toBe(false);
    expect(on.views[k + 1]).not.toEqual(off.views[k + 1]);
    expect(resolveText(lesson.steps[k].what, on.states[k + 1], on.env)).toBe(resolveText(lesson.steps[k].what, off.states[k + 1], off.env));
    expect(resolveText(lesson.steps[k].what, on.states[k + 1], on.env)).toContain('= 3,5 pkt');
  });
  it('podpisy w kadrze: kroki (3 ziarna, 4 jednostki), piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const unit of UNITS) runSteps(lesson, DEFAULT, { unit, economy: false }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${unit}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const o of [{}, { matches: 50, teamSize: 8 }, { matches: 1000, teamSize: 1 }, { servers: 2, unit: 'server' }, { direct: -3, spill: 3 }] as Params[]) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), ...o });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(o))).toEqual([]);
    }
    for (const { where, demo } of lessonDemos(lesson).filter((d) => !d.where.startsWith('piaskownica'))) {
      const area = where.startsWith('pułapka') ? AREA.pulapki : AREA.zadania;
      const defaults = Object.fromEntries(demo.params.map((p) => [p.id, p.default]));
      for (const o of (demo.params.length ? demo.params.flatMap((p) => [p.min, p.max].map((v) => ({ [p.id]: v }))) : [{}]) as Params[]) {
        const env = makeEnv(DEFAULT, { ...defaults, ...o });
        expect(labelProblems(demo.view(demo.init(env), env), area.W, area.H, `${where} ${JSON.stringify(o)}`)).toEqual([]);
      }
      for (const action of demo.actions ?? []) {
        const env = makeEnv(DEFAULT, defaults);
        let last: unknown = demo.init(env);
        const gen = action.run(last as never, env);
        for (let r = gen.next(); ; r = gen.next()) { last = r.value; if (r.done) break; }
        expect(labelProblems(demo.view(last as never, env), area.W, area.H, `${where}, po akcji`)).toEqual([]);
      }
    }
  });
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, { unit: 'server' }, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    for (const unit of UNITS) {
      const { states, env } = runSteps(lesson, DEFAULT, { unit }, ANSWERS);
      const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
      for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
      for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
      for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    }
  });
  it('nowe hasła mają tę lekcję na liście', () => {
    for (const id of ['interferencja', 'efekt bezpośredni przy interferencji', 'efekt przelewający się', 'losowanie całych grup']) expect(findTerm(id)?.lessons, id).toContain('14.10');
    // „efekt bezpośredni” (mediacja, 11.5) to inne pojęcie — lekcja nie odsyła do niego bez dopowiedzenia
    expect(findTerm('efekt bezpośredni przy interferencji')?.definition).toContain('własną zmianę');
  });
  it('poprawki recenzji: teksty kroków 1, 4, 6 i 7 oraz przedziały regresji po meczach', () => {
    for (const seed of [DEFAULT, 2, 12345, ...SEEDS]) {
      const { states, env } = runSteps(lesson, seed, { unit: 'match' }, ANSWERS);
      const at = (id: string): string => resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env);
      expect(at('test-graczy')).toContain('to tzw. błąd naiwny, wrócimy do niego w kroku 6');
      const p = summarize(world(seed)).shown, e = summarize(world(seed, { spill: 1.5 })).shown;
      expect(at('gospodarka')).toContain(p.diff === e.diff ? ', tyle samo co w świecie karabinu' : ', prawie tyle samo co w świecie karabinu');
      expect(at('cena')).toContain('Mnożnik przedziału (1,97) pochodzi z rozkładu t dla 400 jednostek. Przy 12 serwerach rośnie do 2,20');
      const [deff] = formulasAt(idx('cena'), states, env), m = summarize(world(seed, { unit: 'match' })).shown;
      expect(deff.note).toContain(`tu ${m.clusterSe.toFixed(2).replace('.', ',')} / ${m.naiveSe.toFixed(2).replace('.', ',')} ≈ `);
      expect(at('odpowiedz')).toContain('przedział przelewu z błędem liczonym po meczach: od ');
    }
    const srv = runSteps(lesson, DEFAULT, { unit: 'server' }, ANSWERS);
    const cena = resolveText(lesson.steps[idx('cena')].what, srv.states[idx('cena') + 1], srv.env);
    expect(cena).toContain('pochodzi z rozkładu t dla 12 jednostek');
    expect(cena).not.toContain('Przy 12 serwerach rośnie');
    // błąd po meczach jest większy niż naiwny błąd regresji (przedział przelewu szerszy niż z linearRegression)
    let wider = 0;
    for (const seed of SEEDS) {
      const w = world(seed), reg = spillRegression(w)!;
      const naive = linearRegression([w.m.treated, w.m.opponentTreatedShare], w.m.score).table[2];
      expect(reg.spill.est).toBeCloseTo(naive.estimate, 1);
      if (reg.spill.upper - reg.spill.lower > naive.upper - naive.lower) wider++;
    }
    expect(wider).toBeGreaterThanOrEqual(16);
  });
  it('ściąga bez C#, wzory bez „=” na początku', () => {
    expect((lesson.sheet as { csharp?: unknown }).csharp).toBeUndefined();
    for (const w of lesson.sheet.words) expect(w.formula).not.toMatch(/^\s*[=≈]/);
  });
});

