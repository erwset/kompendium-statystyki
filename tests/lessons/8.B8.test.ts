/**
 * Lekcja 8.B8 „Test Kołmogorowa–Smirnowa (2 próby)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.B8.md, przeliczone: stats.ks_2samp(b14, b15, method='exact'),
 * rozkład D ze wszystkich podziałów z remisami — ścieżki w kratce, sprawdzone tasowaniem 20 000 razy: 0,2255).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_CRIT } from '../../src/lessons/8.B8/lesson';
import { B14, B15, STREAM_WEEK, TRUE_GAP, critical, tailProb, tieChecks, weekData } from '../../src/lessons/8.B8/model';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { d: 0.3, pTied: 0.2259246857689572, pFormula: 0.33559098126008213, welch: 1.0, mw: 0.10323663355533473 };
const ANSWERS = { [PREDICT_CRIT]: 0.4 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

/** D policzone inną drogą: po wszystkich wartościach, odsetki z liczenia „≤ x”. */
function dByHand(a: readonly number[], b: readonly number[]): number {
  let best = 0;
  for (const x of [...a, ...b]) best = Math.max(best, Math.abs(a.filter((v) => v <= x).length / a.length - b.filter((v) => v <= x).length / b.length));
  return best;
}

describe('8.B8: liczby karty', () => {
  it('D i wartości p zgadzają się ze scipy i nie zależą od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBe(REF.d);
      expect(r.statistic).toBeCloseTo(dByHand(B14, B15), 12);
      expect(r.pValue).toBeCloseTo(REF.pTied, 9);
      expect(r.steps.find((s) => s.key === 'pFormula')!.value as number).toBeCloseTo(REF.pFormula, 9);
      expect(r.steps.find((s) => s.key === 'location')!.value).toBe(15);
    }
  });

  it('granice 5%: z remisami 0,40, bez remisów 0,45 (20 + 20), 0,20 (100 + 100), 0,225 (80 + 80), 1,0 (5 + 5)', () => {
    expect(critical(20, 20, 0.05, tieChecks(B14, B15)).d).toBeCloseTo(0.4, 12);
    expect(critical(20, 20).d).toBeCloseTo(0.45, 12);
    expect(critical(20, 20).p).toBeCloseTo(0.0335416594061465, 9);
    expect(critical(100, 100).d).toBeCloseTo(0.2, 12);
    expect(critical(100, 100).p).toBeCloseTo(0.03638428787491733, 9);
    expect(critical(80, 80).d).toBeCloseTo(0.225, 12);
    expect(critical(5, 5).d).toBeCloseTo(1, 12);
    expect(tailProb(5, 5, 20)).toBeCloseTo(0.07936507936507936, 12);
  });

  it('prawdziwa odległość generatorów ok. 0,244 przy ok. 16,7 ms', () => {
    expect(TRUE_GAP.d).toBeCloseTo(0.244, 2);
    expect(Math.abs(TRUE_GAP.at - 16.7)).toBeLessThan(0.2);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('p = 1,00.');
    expect(text('dane')).toContain('p = 0,10,');
    expect(text('miara')).toContain('= 0,50 − 0,20 = 0,30.');
    expect(text('miara')).toContain('= 0,30 (od 15 do 17 ms)');
    expect(text('widzi')).toContain('2 / 20 = 0,10');
    expect(text('swiat')).toContain('granica 5%, czyli 8 z 20 kroków');
    expect(text('swiat')).toContain('wynosi 0,45.');
    expect(text('p')).toContain('= 0,226,');
    expect(text('p')).toContain('daje 0,336:');
    expect(text('efekt')).toContain('różnica 30 punktów procentowych, dokładnie D');
    expect(text('wiecej')).toContain('0,244 przy 16,7 ms');
  });

  it('karta wypełnia się krok po kroku; histogram tasowań od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'sim-hist')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'sim-hist')).toBe(true);
  });

  it('tasowanie (2 000) daje p bliskie wszystkim podziałom', () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(2000);
      expect(Math.abs(sim.pValue - REF.pTied)).toBeLessThan(0.035);
    }
  });

  it('przebieg domyślny (ziarno 1): moc ok. 24% przy 20 + 20 i ok. 95% przy 100 + 100', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const t = richToPlain(resolveText(lesson.steps[idx('wiecej')].what, states[idx('wiecej') + 1], env));
    const pcts = [...t.matchAll(/w (\d+)%/g)].map((m) => Number(m[1]));
    expect(pcts.length).toBe(2);
    expect(pcts[0]).toBeGreaterThanOrEqual(92);
    expect(pcts[1]).toBeGreaterThanOrEqual(20);
    expect(pcts[1]).toBeLessThanOrEqual(28);
  });

  it('predykcja granicy: 0,40 i 0,45 trafione, typowa pomyłka 0,1–0,25 zawsze „daleko”', () => {
    const p = lesson.steps[idx('swiat')].predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const st = states[idx('swiat') + 1];
    for (const a of [0.4, 0.45]) expect(p.reveal(a, st, env).verdict).toBe('trafione');
    for (const a of [0, 0.05, 0.1, 0.15, 0.2, 0.25]) expect(p.reveal(a, st, env).verdict).toBe('daleko');
    expect(p.reveal(0.35, st, env).verdict).toBe('blisko');
  });

  it('piaskownica z ustawieniami domyślnymi = tydzień danych z kroku 8', () => {
    const env = makeEnv(1, defaultParams(lesson.sandbox.params));
    const s = lesson.sandbox.init(env) as { a: number[]; b: number[] };
    const w = weekData(makeEnv(1, {}).rng(STREAM_WEEK));
    expect(s.a).toEqual(w.b14);
    expect(s.b).toEqual(w.b15);
  });
});

describe('8.B8: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { tydzien: true }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna, z tygodniem danych), piaskownica na skrajach, pułapki, scena zadania 2', () => {
    for (const seed of [1, 2, 12345]) for (const tydzien of [false, true]) {
      runSteps(lesson, seed, { tydzien }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${tydzien}/${i}`)).toEqual([]));
    }
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    const variants = [base, { ...base, n14: 10, n15: 500 }, { ...base, n14: 500, n15: 10 }, { ...base, przesuniecie: 3, rozrzut: 0.5, ksztalt: 'dzwon' }, { ...base, przesuniecie: -3, rozrzut: 3 }, { ...base, klatki: 50, zaokraglenie: true }];
    for (const p of variants) {
      const env = makeEnv(1, p);
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      const def = demo.params[0];
      const values = def.kind === 'toggle' ? [true, false] : def.values!;
      for (const v of values) {
        const env = makeEnv(1, { [def.id]: v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${String(v)}`)).toEqual([]);
      }
    }
    const z2 = task<PredictTask>('8.B8-z2');
    for (const n of [20, 200]) {
      const env = makeEnv(1, { n });
      expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `z2 n=${n}`)).toEqual([]);
    }
  });
});

describe('8.B8: zadania', () => {
  it('zadanie 1: D = 0,6, pomyłki 0,4 i 3, p = 0,357', () => {
    const t = task<NumericTask>('8.B8-z1');
    expect(t.answer).toBeCloseTo(0.6, 12);
    expect(gradeTask(t, '0,6').correct).toBe(true);
    expect(gradeTask(t, '0,4').correct).toBe(false);
    expect(t.mistakes!.map((m) => m.value)).toEqual([0.4, 3]);
    expect(t.explanation).toContain('= 0,357:');
    expect(t.explanation).toContain('p = 0,079;');
  });

  it('zadanie 2: granica maleje o połowę', () => {
    const t = task<PredictTask>('8.B8-z2');
    const env = makeEnv(1, { n: 20 });
    const st = t.demo!.init(env);
    expect(gradePredict(t, 'polowa', st, env).correct).toBe(true);
    expect(gradePredict(t, 'czwarta', st, env).correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 10 klatek na kilku ziarnach, odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B8-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [1, 2, 5, 10, 50].map((k) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), klatki: k });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
      const env1 = makeEnv(seed, { ...defaultParams(t.demo.params), klatki: 1 });
      expect(t.demo.readouts!(t.demo.init(env1), env1)[0].value!, `podpowiedź 1 („nie przekracza 5%”), ziarno ${seed}`).toBeLessThanOrEqual(0.05);
    }
    expect(t.hints[0]).toContain('Przy 1 klatce na sesję założenie jest spełnione — odsetek nie przekracza 5%.');
    const rates = [1, 5, 10, 50].map((k) => {
      const env = makeEnv(1, { klatki: k });
      return t.demo.readouts!(t.demo.init(env), env)[0].value!;
    });
    expect(rates[0]).toBeLessThan(0.065);
    expect(rates[1]).toBeGreaterThan(0.11);
    expect(rates[1]).toBeLessThan(0.19);
    expect(rates[2]).toBeGreaterThan(0.25);
    expect(rates[3]).toBeGreaterThan(0.6);
  });

  it('pułapka 3 i piaskownica: przy wielu klatkach oś pionowa liczy klatki, nie sesje', () => {
    const yTitle = (v: ReturnType<typeof lesson.view>): string[] =>
      v.actors.flatMap((a) => (a.kind === 'labels' ? a.items.filter((i) => i.key === 'ytitle').map((i) => i.text) : []));
    const demo = lesson.traps[2].demo!;
    for (const [k, want] of [[1, 'odsetek sesji ≤ x'], [50, 'odsetek klatek ≤ x']] as const) {
      const env = makeEnv(1, { ...defaultParams(demo.params), [demo.params[0].id]: k });
      expect(yTitle(demo.view(demo.init(env), env))).toEqual([want]);
      const envS = makeEnv(1, { ...defaultParams(lesson.sandbox.params), klatki: k });
      expect(yTitle(lesson.sandbox.view(lesson.sandbox.init(envS), envS))).toEqual([want]);
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
