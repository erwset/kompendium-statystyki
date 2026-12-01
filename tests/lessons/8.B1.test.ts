/**
 * Lekcja 8.B1 „Test permutacyjny (dwie grupy)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe: scipy.stats.permutation_test(..., n_resamples=np.inf) i itertools.combinations (docs/specs/8.B1.md, przeliczone).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { BlocksSpec, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, TableOverlay } from '../../src/engine/types';
import lesson, { NAIVE_PCT, PREDICT_TAIL, TRUTH_PCT, tailVerdict } from '../../src/lessons/8.B1/lesson';
import { AFTER, BEFORE, binsOf, detailsOf } from '../../src/lessons/8.B1/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { median: { diff: -2.6, extreme: 306, p: 306 / 12870 }, mean: { diff: -1.25, extreme: 8184, p: 8184 / 12870 }, total: 12870 };
const MEAN = { miara: 'srednia' };
const ANSWERS = { [PREDICT_TAIL]: 2.5 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

/** Inna droga: wszystkie 16-bitowe maski z ośmioma jedynkami, mediana i średnia liczone wprost. */
function bruteForce(stat: (xs: number[]) => number): { obs: number; extreme: number; total: number } {
  const pool = [...BEFORE, ...AFTER];
  const obs = stat(AFTER) - stat(BEFORE);
  let extreme = 0;
  let total = 0;
  for (let mask = 0; mask < 1 << 16; mask++) {
    let bits = 0;
    for (let i = 0; i < 16; i++) if (mask & (1 << i)) bits++;
    if (bits !== 8) continue;
    const a: number[] = [];
    const b: number[] = [];
    pool.forEach((v, i) => (mask & (1 << i) ? a : b).push(v));
    total++;
    if (Math.abs(stat(a) - stat(b)) >= Math.abs(obs) - 1e-9) extreme++;
  }
  return { obs, extreme, total };
}
const med = (xs: number[]): number => {
  const s = [...xs].sort((x, y) => x - y);
  return (s[3] + s[4]) / 2;
};
const avg = (xs: number[]): number => xs.reduce((x, y) => x + y, 0) / xs.length;

describe('8.B1: liczby karty', () => {
  it('test dokładny = scipy i pełne przeliczenie inną drogą; nie zależy od ziarna', () => {
    const bm = bruteForce(med);
    const ba = bruteForce(avg);
    expect([bm.total, bm.extreme, ba.extreme]).toEqual([REF.total, REF.median.extreme, REF.mean.extreme]);
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.median.diff, 9);
      expect(r.pValue).toBeCloseTo(REF.median.p, 12);
      const rm = runSteps(lesson, seed, MEAN).states[0].result;
      expect(rm.statistic).toBeCloseTo(REF.mean.diff, 9);
      expect(rm.pValue).toBeCloseTo(REF.mean.p, 12);
    }
  });

  it('pokazane składniki dają pokazany wynik (obie miary, ziarna 1–4)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const params of [{}, MEAN]) {
      for (let seed = 1; seed <= 4; seed++) {
        const { env, states } = runSteps(lesson, seed, params, ANSWERS);
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
          found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
          for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: ${f.result.label}`);
        });
      }
    }
    for (const t of lesson.tasks) for (const h of [...t.hints, ...('solution' in t ? (t as NumericTask).solution : [])]) found += expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string, params = {}): string => {
      const run = Object.keys(params).length ? runSteps(lesson, 1, params, ANSWERS) : { env, states };
      return richToPlain(resolveText(lesson.steps[idx(id)].what, run.states[idx(id) + 1], run.env));
    };
    expect(text('miara')).toContain('18,65 − 21,25 = −2,60 ms');
    expect(text('swiat')).toContain('8 z 16 = 12 870.');
    expect(text('wyliczenie')).toContain('daje 306 podziałów');
    expect(text('wartosc-p')).toContain('= 306 / 12 870 = 0,0238.');
    expect(text('inna-miara')).toContain('20,26 − 21,51 = −1,25 ms');
    expect(text('inna-miara')).toContain('= 0,636.');
    expect(text('miara', MEAN)).toContain('= −1,25 ms');
    expect(text('efekt')).toContain('53 / 64 = 0,83');
    expect(text('odpowiedz')).toContain('o ok. 2,6 ms');
    expect(text('odpowiedz')).toContain('p = 0,024)');
    expect(text('odpowiedz')).toContain('(p = 0,64)');
    const why = richToPlain(resolveText(lesson.steps[idx('inna-miara')].why, states[idx('inna-miara') + 1], env));
    expect(why).toContain('p = 0,54');
    expect(why).toContain('p = 0,028');
  });

  it('karta wypełnia się krok po kroku; rozkład permutacyjny dopiero po predykcji', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const w = idx('wyliczenie') + 1;
    expect(views[w - 1].actors.some((a) => a.id === 'null-bars')).toBe(false);
    expect(views[w].actors.some((a) => a.id === 'null-bars')).toBe(true);
    const pRow = (v: SceneSpec): string => (v.overlays![0] as TableOverlay).rows.find((r) => r.header === 'wartość p')!.cells[0].text;
    expect(pRow(views[w - 1])).toBe('…');
    for (const v of views) for (const r of (v.overlays![0] as TableOverlay).rows) expect(r.cells[0].text.length, r.header).toBeLessThanOrEqual(20);
  });

  it('koszyki: każdy słupek w całości skrajny albo nie; słupki ogona = 306 podziałów', () => {
    for (const params of [{}, MEAN]) {
      const r = runSteps(lesson, 1, params).states[0].result;
      const d = detailsOf(r);
      const b = binsOf(d.diffs, r.statistic);
      let inTail = 0;
      for (const v of d.diffs) {
        const bin = Math.floor((v - b.start) / b.width);
        const mid = b.start + (bin + 0.5) * b.width;
        const ext = Math.abs(v) >= Math.abs(r.statistic) - 1e-9;
        expect(mid < b.tL || mid > b.tR).toBe(ext);
        if (ext) inTail++;
      }
      expect(inTail).toBe(d.extreme);
      expect(b.width).toBeGreaterThan(0.2);
      expect(b.width).toBeLessThan(0.3);
      expect(b.counts.reduce((x, y) => x + y, 0)).toBe(REF.total);
    }
  });

  it('symulacja: 10 000 tasowań daje p bliskie dokładnemu (ziarna 1–3), bootstrap obejmuje wynik', () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(Math.abs(sim.pValue - REF.median.p)).toBeLessThan(0.005);
      expect(sim.interval!.lower).toBeLessThan(REF.median.diff);
      expect(sim.interval!.upper).toBeGreaterThan(REF.median.diff);
    }
  });

  it('predykcja: prawda 2,4%, typowa pomyłka 10% (i okolice) zawsze „daleko”', () => {
    expect(TRUTH_PCT).toBeCloseTo(2.3776, 3);
    for (const a of [8, 9, 10, 11, 12]) expect(tailVerdict(a)).toBe('daleko');
    expect(tailVerdict(2.5)).toBe('trafione');
    expect(tailVerdict(NAIVE_PCT)).toBe('daleko');
  });
});

describe('8.B1: układ i animacja', () => {
  it('nakładka w rezerwie, nic pod nią (obie miary, kroki i klatki)', () => {
    for (const params of [{}, MEAN]) expect(cardLayoutProblems(lesson, makeEnv(1, params))).toEqual([]);
  });

  it('animacje: ciągłość, klatka < 8 ms', () => {
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
    });
    const w = idx('wyliczenie');
    const mid = lesson.steps[w].animate!.frame(states[w], states[w + 1], 0.5, env);
    const bars = mid.actors.find((a) => a.id === 'null-bars') as BlocksSpec;
    const full = runSteps(lesson, 1, {}, ANSWERS).views[w + 1].actors.find((a) => a.id === 'null-bars') as BlocksSpec;
    const h = (b: BlocksSpec): number => b.items.reduce((s, it) => s + (it.size as number[])[1], 0);
    expect(h(bars)).toBeLessThan(h(full));
  });

  it('podpisy w kadrze: kroki (obie miary), piaskownica, pułapki', () => {
    for (const params of [{}, MEAN]) runSteps(lesson, 1, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const p of <Params[]>[{}, { n: 3 }, { n: 12 }, { shift: -4, stutter: 0.2, spread: 3 }, { miara: 'p90', ratioN: 3 }]) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...p });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const t of lesson.traps) {
      const demo = t.demo!;
      const env = makeEnv(1, defaultParams(demo.params));
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, t.id)).toEqual([]);
    }
  });

  it('piaskownica: test dokładny 10 + 10 liczy się szybko, powyżej granicy — losowo', () => {
    const sb = lesson.sandbox;
    const t0 = performance.now();
    const env = makeEnv(1, { ...defaultParams(sb.params), n: 10 });
    const s = sb.init(env) as { test: { exact: boolean; partitions: number } };
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(s.test.exact).toBe(true);
    const big = sb.init(makeEnv(1, { ...defaultParams(sb.params), n: 12 })) as { test: { exact: boolean } };
    expect(big.test.exact).toBe(false);
  });
});

describe('8.B1: zadania i pułapki', () => {
  it('zadanie 1: −0,70, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.B1-z1');
    expect(t.answer).toBeCloseTo(-0.7, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([0.7, -1.25, 19.75]);
    expect(gradeTask(t, '−0,7').correct).toBe(true);
    expect(gradeTask(t, '0,70').correct).toBe(false);
  });

  it('zadanie 2: 2 / 70 = 0,029', () => {
    const t = task<NumericTask>('8.B1-z2');
    expect(t.answer).toBeCloseTo(2 / 70, 12);
    expect(gradeTask(t, '0,029').correct).toBe(true);
    expect(gradeTask(t, '0,014').correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 2 na kilku ziarnach; równe grupy blisko 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B1-z3');
    for (const seed of [1, 2, 3]) {
      const ok = [1, 1.5, 2, 3].map((ratio) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), ratio });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, true, false]);
    }
    const t0 = performance.now();
    const env = makeEnv(7, { ratio: 3 });
    const r = t.demo.readouts!(t.demo.init(env), env);
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(r[0].value!).toBeGreaterThan(0.18);
    expect(r[1].value!).toBeLessThan(0.08);
  });

  it('pułapka 3: najmniejsze możliwe p 0,100 / 0,029 / 0,008', () => {
    const demo = lesson.traps[2].demo!;
    const got = [3, 4, 5].map((n) => {
      const env = makeEnv(1, { n });
      return demo.readouts!(demo.init(env), env).find((x) => x.label === 'najmniejsze możliwe p')!.text;
    });
    expect(got).toEqual(['0,100', '0,029', '0,008']);
  });

  it('predykcja w kroku daje werdykt na stanie kroku', () => {
    const p = lesson.steps[idx('wyliczenie')].predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    expect(gradePredict(p, 10, states[idx('wyliczenie') + 1], env).correct).toBe(false);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const texts: string[] = [];
    for (const params of [{}, MEAN]) {
      const { states, env } = runSteps(lesson, 1, params, ANSWERS);
      texts.push(resolveText(lesson.question, states[0], env));
      lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    }
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.B1: poprawki po kontroli', () => {
  const textAt = (id: string, params: Record<string, string> = {}): string => {
    const { states, env } = runSteps(lesson, 1, params);
    const k = lesson.steps.findIndex((s) => s.id === id);
    return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  };
  it('pułapka 3: pokaz na średniej — odczyt p równy najmniejszemu możliwemu; mediana z remisami w treści', () => {
    const demo = lesson.traps[2].demo!;
    for (const n of [3, 4, 5, 6]) {
      const env = makeEnv(1, { n });
      const ro = demo.readouts!(demo.init(env), env);
      expect(ro.find((x) => x.label === 'wartość p (średnia)')!.text, `n=${n}`).toBe(ro.find((x) => x.label === 'najmniejsze możliwe p')!.text);
    }
    const body = lesson.traps[2].body;
    expect(body).toContain('Przy medianie jest jeszcze gorzej: remisy podziałów podnoszą p (3 + 3: 0,200; 4 + 4: 0,057), więc dla mediany dopiero 5 + 5 schodzi poniżej 5%.');
    expect(lesson.traps[2].watch).toContain('dopiero od 4 sesji w grupie');
    expect(lesson.sheet.words.find((w) => w.name === 'najmniejsze możliwe p')!.note).toContain('mediana daje remisy');
  });
  it('odmiana „przy 16 sesjach”, „24 sesje”; wielka litera w kroku 2; nawiasy we wzorze podziałów', () => {
    const { states, env } = runSteps(lesson, 1);
    expect(resolveText(lesson.question, states[0], env)).toContain('przy 16 sesjach');
    const k = idx('swiat');
    expect(resolveText(lesson.steps[k].why, states[k + 1], env)).toContain('Przy 16 sesjach komputer');
    expect(task<ManipulationTask>('8.B1-z3').prompt).toContain('24 sesje „przed”');
    expect(task<ManipulationTask>('8.B1-z3').prompt).toContain('w ponad 13% światów');
    expect(textAt('miara')).toContain('. Różnica = mediana po − mediana przed');
    const labels = lesson.steps[k].formulas!(states[k + 1], env)[0].expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label);
    expect(labels).toEqual(['(16 × 15 × … × 9)', '(8 × 7 × … × 1)']);
  });
  it('krok 8 „w tym losowaniu”; krok 9 mówi o przełączniku, gdy stoi na średniej', () => {
    expect(textAt('efekt')).toContain('daje w tym losowaniu przedział 95%');
    expect(textAt('odpowiedz')).not.toContain('Przełącznik');
    expect(textAt('odpowiedz', { miara: 'srednia' })).toMatch(/^Przełącznik „miara” stoi na „średnia”: karta i scena pokazują tę miarę, a odpowiedź dotyczy mediany/);
  });
  it('komentarz do nazwanej pomyłki i wstęp piaskownicy', () => {
    const p = lesson.steps[idx('wyliczenie')].predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    expect(p.reveal(NAIVE_PCT, states[idx('wyliczenie') + 1], env).comment).toContain('Odpowiedź rzędu 10% i więcej');
    expect(lesson.sandbox.intro).toMatch(/^Piaskownica losuje nowe sesje z ustawionego świata; to nie są sesje z kroków\./);
  });
});
