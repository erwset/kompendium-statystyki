/**
 * Lekcja 8.H3 „Funkcja K Ripleya z kopertą Monte Carlo” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z numpy (poprawka przesunięciowa, 60 stałych punktów) i z docs/specs/8.H3.md; symulacje offline.
 * Przebieg domyślny (ziarno 12): nad kopertą r = 0,25–1,75 m, pod kopertą tylko r = 3 m, p z symulacji = 0,001;
 * pułapka 1: średnio po kopertach ok. 13% światów poza pasem przy 12 promieniach, najwyżej 2% przy jednym; zadanie 3: odpowiedź 80%.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson from '../../src/lessons/8.H3/lesson';
import {
  DATA_CURVE,
  ENVELOPE_SIMS,
  N,
  POINTS,
  RADII,
  REF_FALSE_ALARM,
  REF_SINGLE_ALARM,
  SPREADS,
  SPREAD_REF,
  fillUniform,
  lMinusR,
  readCurve,
  spreadWorlds,
  type Envelope,
} from '../../src/lessons/8.H3/model';
import { PY_OUTPUT } from '../../src/lessons/8.H3/sheet';
import { ripleyKCorrected } from '../../src/stats/spatial';
import { describeLesson, demoVariants, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = {
  lmr: [0.24842702961707563, 0.25701711169757857, 0.5224180588310137, 0.5952823135242342, 0.5116760746218181, 0.41493574843275205, 0.3256523127114548, 0.17752196957829147, 0.061433879073519826, -0.06397557368985707, -0.14443375546194215, -0.2327582010210012],
  sumW1: 418.0632863435251,
  K1: 17.00596419,
  pairs1: 166,
  chance1: 1.7162404311277573,
};
const DEFAULT = lesson.defaultSeed!;
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const plain = (id: string, seed = DEFAULT, params = {}): string => {
  const { env, states } = runSteps(lesson, seed, params);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
type Extra = { extra: Envelope | null };
const envOf = (seed: number): Envelope => (runSteps(lesson, seed).states[idx('koperta') + 1] as unknown as Extra).extra!;

/** Rachunek niezależny od modelu: pętla po parach z surowych współrzędnych. */
function direct(points: readonly number[][], r: number): { pairs: number; sumW: number; K: number; lmr: number } {
  let pairs = 0;
  let sumW = 0;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = Math.abs(points[i][0] - points[j][0]);
      const dy = Math.abs(points[i][1] - points[j][1]);
      const dz = Math.abs(points[i][2] - points[j][2]);
      if (dx * dx + dy * dy + dz * dz <= r * r + 1e-9) {
        pairs++;
        sumW += (2 * 144) / ((6 - dx) * (3 - dy) * (8 - dz));
      }
    }
  }
  const K = (144 * sumW) / (points.length * (points.length - 1));
  return { pairs, sumW, K, lmr: Math.cbrt(K / ((4 * Math.PI) / 3)) - r };
}

describe('8.H3: liczby kroków', () => {
  it('K i L − r liczone pętlą z surowych punktów = numpy; 166 par, 6,97 sąsiada, K = 17,0, L − r = 0,595 przy 1 m', () => {
    RADII.forEach((r, k) => expect(direct(POINTS, r).lmr).toBeCloseTo(REF.lmr[k], 9));
    expect(DATA_CURVE.map((v, k) => Math.abs(v - REF.lmr[k])).every((d) => d < 1e-9)).toBe(true);
    const d1 = direct(POINTS, 1);
    expect(d1.pairs).toBe(REF.pairs1);
    expect(d1.sumW).toBeCloseTo(REF.sumW1, 9);
    expect(d1.K).toBeCloseTo(REF.K1, 7);
    expect(d1.sumW / N).toBeCloseTo(6.9677, 3);
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      expect(states[0].result.statistic).toBeCloseTo(REF.lmr[3], 9);
      expect(Math.abs(states[0].result.statistic - 0.595)).toBeLessThan(0.005);
    }
    expect(Math.abs(REF.chance1 - (59 / 144) * ((4 * Math.PI) / 3))).toBeLessThan(1e-12);
  });

  it('krzywa z modelu = ripleyKCorrected na danych (poprawka przesunięciowa) i na losowych zbiorach', () => {
    const rk = ripleyKCorrected(POINTS, { min: [-10, 0, -8], max: [-4, 3, 0] }, RADII);
    rk.LminusR.forEach((v, k) => expect(Math.abs(v - DATA_CURVE[k])).toBeLessThan(0.012));
    const rng = makeEnv(5, {}).rng(1);
    const buf = new Float64Array(3 * 25);
    const out = new Float64Array(RADII.length);
    for (let t = 0; t < 5; t++) {
      fillUniform(buf, 25, rng);
      lMinusR(buf, 25, RADII, out);
      const pts = Array.from({ length: 25 }, (_, i) => [buf[3 * i], buf[3 * i + 1], buf[3 * i + 2]]);
      const ref = ripleyKCorrected(pts, { min: [-10, 0, -8], max: [-4, 3, 0] }, RADII).LminusR;
      ref.forEach((v, k) => expect(out[k]).toBeCloseTo(v, 9));
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory; ziarna 1–5, promienie suwaka 0,25–3 m)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    const cases: Array<[number, Record<string, number>]> = [1, 2, 3, 4, 5].map((s) => [s, {}]);
    for (const r of [0.25, 0.5, 1.25, 1.75, 2.25, 3]) cases.push([DEFAULT, { r }]);
    for (const [seed, params] of cases) {
      const { env, states } = runSteps(lesson, seed, params);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        const at = `ziarno ${seed} ${JSON.stringify(params)}, ${step.id}`;
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `${at}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `${at}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `${at}: wzór ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])]) found += expectArithmetic(richToPlain(String(h)), `zadanie ${t.id}`);
    expect(found).toBeGreaterThan(150);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków (ziarno domyślne, r = 1 m)', () => {
    expect(plain('dane')).toContain('6 × 3 × 8 = 144 m³');
    expect(plain('dane')).toMatch(/R względem symulacji = 0,557 \/ 0,81\d = 0,68\./);
    expect(plain('kula')).toContain('jest ich 10.');
    expect(plain('kula')).toContain('= 418,06 / 60 = 6,97');
    expect(plain('kula')).toContain('= 59 / 144 = 0,410');
    expect(plain('kula')).toContain('K(r) = 6,97 / 0,410 = 17,00 m³');
    expect(plain('kula')).toContain('0,410 × 4,19 = 1,72 sąsiada');
    expect(plain('kula')).toMatch(/= 144 \/ \d+,\d = 1,\d\d\./);
    expect(plain('prostowanie')).toContain('17,00 / 4,189 = 4,058');
    expect(plain('prostowanie')).toMatch(/L − r = 1,59\d − 1 = 0,59\d m, czyli ok\. 0,60 m/);
    expect(plain('prostowanie')).toContain('szczyt 0,60 m przy r = 1 m');
    expect(plain('prostowanie')).toContain('przy r = 3 m już −0,23 m');
    expect(plain('odczyt')).toContain('Nad kopertą: promienie od 0,25 do 1,75 m.');
    expect(plain('odczyt')).toContain('Pod kopertą: promień 3 m.');
    expect(plain('odczyt')).toContain('6,97 sąsiada zamiast 1,72 przy przypadku');
    expect(plain('odczyt')).toContain('Stosunek = 6,97 / 1,72 = 4,1: tyle razy więcej');
    expect(plain('przekroj')).toMatch(/= 1 \/ 1.000 = 0,001\./);
    expect(plain('odpowiedz')).toContain('w skali do ok. 1,75 m');
    expect(plain('odpowiedz')).toContain('6,97');
    const kula = plain('kula', DEFAULT, { r: 0.25 });
    expect(kula).toContain('jest ich 0.');
    expect(plain('kula', DEFAULT, { r: 3 })).toContain('wystaje poza bryłę w');
  });
});

describe('8.H3: koperta, odczyt skali i symulacja', () => {
  it('koperta z 99 rozsiań: nad nią 0,25–1,75 albo 0,25–2 m (jeden ciągły zakres), pod nią najwyżej 2,75–3 m (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const env = envOf(seed);
      expect(env.curves.length).toBe(ENVELOPE_SIMS);
      const r = readCurve(DATA_CURVE, env);
      expect(r.aboveRuns.length, `ziarno ${seed}`).toBe(1);
      expect(r.mainRun![0], `ziarno ${seed}`).toBe(0.25);
      expect([1.75, 2]).toContain(r.mainRun![1]);
      for (const b of r.below) expect(b).toBeGreaterThanOrEqual(2.75);
      RADII.forEach((_, k) => {
        expect(Math.min(...env.curves.map((c) => c[k]))).toBe(env.lower[k]);
        expect(Math.max(...env.curves.map((c) => c[k]))).toBe(env.upper[k]);
      });
    }
    const dflt = readCurve(DATA_CURVE, envOf(DEFAULT));
    expect(dflt.mainRun).toEqual([0.25, 1.75]);
    expect(dflt.below).toEqual([3]);
  });

  it('zejście pod pas przy dużym r opisane jako skutek skupiania, nie przypadek ani odpychanie (ziarna 1–5 i domyślne)', () => {
    let withBelow = 0;
    for (const seed of [1, 2, 3, 4, 5, DEFAULT]) {
      const r = readCurve(DATA_CURVE, envOf(seed));
      const text = plain('odczyt', seed);
      if (r.below.length > 0) {
        withBelow++;
        expect(text, `ziarno ${seed}`).toContain('druga strona skupiania');
        expect(text).toContain('nie przypadek');
      } else expect(text).not.toContain('Pod pasem');
      expect(text).not.toContain('pojedynczy wynik');
    }
    expect(withBelow).toBeGreaterThanOrEqual(3);
    const z2 = task<Task & { segments: Array<{ isError: boolean; why: unknown }> }>('8.H3-z2');
    const why = richToPlain(z2.segments[0].why as never);
    expect(why).toContain('druga strona skupiania');
    expect(why).not.toContain('jeden promień');
  });

  it('odpowiednik symulacyjny: 999 rozsiań L(1) − 1 wokół zera, dane daleko za ich końcem, p = 0,001 (ziarna 1–3 i domyślne)', () => {
    for (const seed of [1, 2, 3, DEFAULT]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(999);
      expect(sim.observed).toBeCloseTo(REF.lmr[3], 9);
      const m = sim.values.reduce((a, b) => a + b, 0) / sim.values.length;
      const sd = Math.sqrt(sim.values.reduce((a, b) => a + (b - m) ** 2, 0) / (sim.values.length - 1));
      expect(Math.abs(m), `ziarno ${seed}`).toBeLessThan(0.02);
      expect(sd).toBeGreaterThan(0.03);
      expect(sd).toBeLessThan(0.09);
      expect(Math.max(...sim.values)).toBeLessThan(0.4);
      expect(sim.extreme).toBe(0);
      expect(sim.pValue).toBeCloseTo(0.001, 12);
    }
    expect(runSteps(lesson, DEFAULT).states[0].result.pValue).toBeCloseTo(0.001, 12);
  });

  it('predykcje w krokach: pomyłki „daleko”, poprawne „trafione” (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(lesson, seed);
      const pc = lesson.steps[idx('kula')].predict as PredictTask;
      const s2 = states[idx('kula') + 1];
      expect(pc.reveal(4.19, s2, env).verdict).toBe('daleko');
      expect(pc.reveal(4.2, s2, env).verdict).toBe('daleko');
      expect(pc.reveal(0.41, s2, env).verdict).toBe('daleko');
      expect(pc.reveal(10, s2, env).verdict).toBe('daleko');
      expect(pc.reveal(1.7, s2, env).verdict).toBe('trafione');
      expect(pc.reveal(2, s2, env).verdict).toBe('trafione');
      const pr = lesson.steps[idx('koperta')].predict as PredictTask;
      const s4 = states[idx('koperta') + 1];
      const run = readCurve(DATA_CURVE, (s4 as unknown as Extra).extra!).mainRun!;
      expect(pr.reveal([0.25, 3], s4, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(pr.reveal([0.25, 0.25], s4, env).verdict).toBe('daleko');
      expect(pr.reveal([0.25, 0.5], s4, env).verdict).toBe('daleko');
      expect(pr.reveal([2.5, 3], s4, env).verdict).toBe('daleko');
      expect(pr.reveal([0.25, 1.75], s4, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(pr.reveal([0.25, run[1]], s4, env).verdict).toBe('trafione');
      expect(pr.reveal([1.75, 0.25], s4, env).verdict).toBe('trafione');
    }
  });
});

describe('8.H3: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji; ziarna i promienie suwaka)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    for (const r of [0.25, 3]) expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, { r })), `r = ${r}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, klatki animacji, piaskownica, pułapki, scena zadania 3', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { views } = runSteps(lesson, seed);
      views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, krok ${i}`)).toEqual([]));
    }
    for (const r of [0.25, 3]) runSteps(lesson, DEFAULT, { r }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `r = ${r}, krok ${i}`)).toEqual([]));
    const { states, env } = runSteps(lesson, DEFAULT);
    for (const id of ['kula', 'prostowanie', 'koperta']) {
      const k = idx(id);
      for (const t of [0.1, 0.5, 0.9]) expect(labelProblems(lesson.steps[k].animate!.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `animacja ${id} ${t}`)).toEqual([]);
    }
    for (const v of demoVariants(lesson.sandbox)) {
      const e = makeEnv(DEFAULT, v.params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${v.label}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      for (const v of demoVariants(trap.demo!)) {
        const e = makeEnv(DEFAULT, v.params);
        expect(labelProblems(trap.demo!.view(trap.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`)).toEqual([]);
      }
    }
  });

  it('animacje: t = 0 / 1, aktorzy ciągli, klatka < 8 ms', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    const { states, env, views } = runSteps(lesson, DEFAULT);
    for (const id of ['kula', 'prostowanie', 'koperta']) {
      const k = idx(id);
      const a = lesson.steps[k].animate!;
      expect(a.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(a.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) a.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, id).toBeLessThan(8);
    }
  });
});

describe('8.H3: piaskownica i pułapki', () => {
  const run = (params: Record<string, number | boolean | string>, seed = DEFAULT) => {
    const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...params });
    const gen = lesson.sandbox.actions![0].run(lesson.sandbox.init(e), e);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return { st: r.value as { lmr: number[]; lower: number[] | null; upper: number[] | null; done: number; total: number }, e };
  };

  it('akcja „koperta” dobiega końca (19 / 39 / 99 / 199 rozsiań) i buduje pas; skupiska wychodzą nad pas, czysty przypadek prawie nie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const symulacje of [19, 99, 199]) expect(run({ symulacje }).st.done).toBe(symulacje);
    const clustered = run({ skupiska: 4, wSkupisku: 12, rozrzut: 0.6, losowe: 12 });
    const above = RADII.filter((_, k) => clustered.st.lmr[k] > clustered.st.upper![k]);
    expect(above).toContain(1);
    expect(above.length).toBeGreaterThanOrEqual(4);
    const random = run({ skupiska: 1, wSkupisku: 3, losowe: 60 });
    expect(RADII.filter((_, k) => random.st.lmr[k] > random.st.upper![k]).length).toBeLessThanOrEqual(3);
    const ro = lesson.sandbox.readouts!(clustered.st as never, clustered.e);
    expect(ro.some((x) => x.label === 'promienie nad kopertą' && x.text !== 'żaden promień')).toBe(true);
  });

  it('bez poprawki brzegowej krzywa czystego przypadku leży pod zerem przy dużych promieniach, z poprawką wokół zera (mediana z 7 ziaren)', () => {
    const at3 = (poprawka: string): number => {
      const vals = [1, 2, 3, 4, 5, 6, 7].map((seed) => {
        const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), skupiska: 1, wSkupisku: 3, losowe: 60, poprawka });
        return (lesson.sandbox.init(e) as { lmr: number[] }).lmr[11];
      });
      return vals.sort((a, b) => a - b)[3];
    };
    expect(at3('none')).toBeLessThan(-0.3);
    expect(Math.abs(at3('translation'))).toBeLessThan(0.15);
  });

  it('pułapka 1: przy 12 promieniach poza pasem wychodzi kilkanaście światów na sto, przy jednym promieniu prawie żaden; koperta referencyjna ≈ 17%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo!;
    let share12 = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const e12 = makeEnv(seed, { k: 12 });
      const e1 = makeEnv(seed, { k: 1 });
      const a = demo.readouts!(demo.init(e12), e12).map((x) => x.value!);
      const b = demo.readouts!(demo.init(e1), e1).map((x) => x.value!);
      expect(a[0], `ziarno ${seed}`).toBeGreaterThanOrEqual(b[0]);
      expect(b[0]).toBeLessThanOrEqual(0.06);
      expect(a[1]).toBeLessThan(0.09);
      expect(a[0]).toBeGreaterThan(a[1]);
      share12 += a[0];
    }
    expect(share12 / 8).toBeGreaterThan(0.08);
    expect(share12 / 8).toBeLessThan(0.28);
    // Liczby z treści pułapki są średnią po kopertach: w grupie 100 wymiennych krzywych każda po kolei jest „danymi”,
    // a pozostałe 99 — kopertą (za każdym razem nowa koperta). Przy jednym promieniu poza pasem są najwyżej 2 krzywe ze 100.
    const rng = makeEnv(777, {}).rng(3);
    const buf = new Float64Array(3 * N);
    const out = new Float64Array(RADII.length);
    const G = 40;
    const M = ENVELOPE_SIMS + 1;
    let hit = 0;
    let single = 0;
    for (let g = 0; g < G; g++) {
      const cs: number[][] = [];
      for (let i = 0; i < M; i++) {
        fillUniform(buf, N, rng);
        lMinusR(buf, N, RADII, out);
        cs.push(Array.from(out));
      }
      for (let i = 0; i < M; i++) {
        let any = false;
        RADII.forEach((_, k) => {
          let lo = Infinity;
          let hi = -Infinity;
          for (let j = 0; j < M; j++) if (j !== i) { lo = Math.min(lo, cs[j][k]); hi = Math.max(hi, cs[j][k]); }
          if (cs[i][k] > hi || cs[i][k] < lo) { single++; any = true; }
        });
        if (any) hit++;
      }
    }
    expect(REF_SINGLE_ALARM).toBeCloseTo(0.02, 12);
    expect(single / (G * M * RADII.length)).toBeLessThanOrEqual(REF_SINGLE_ALARM + 1e-12);
    expect(Math.abs(hit / (G * M) - REF_FALSE_ALARM)).toBeLessThan(0.03);
    expect(lesson.traps[0].body).toContain('najwyżej w 2% przypadków');
    expect(lesson.traps[0].body).toContain('pas opuszcza ok. 13% takich światów');
    expect(lesson.traps[0].claim).toContain('przy jednym promieniu');
    // zejście pod pas przy 3 m w danych Warsztatu to skutek skupiania, nie przykład tej pułapki
    expect(lesson.traps[0].claim).not.toContain('odpychają');
    expect(lesson.traps[0].body).toContain('druga strona skupiania');
  });

  it('pułapka 2: szczyt przesuwa się wolniej niż rozrzut skupisk, a jego wysokość spada (200 światów)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sw = spreadWorlds(makeEnv(DEFAULT, {}).rng(5));
    sw.peakR.forEach((v, i) => expect(Math.abs(v - SPREAD_REF.peakR[i])).toBeLessThan(0.1));
    sw.peakValue.forEach((v, i) => expect(Math.abs(v - SPREAD_REF.peakValue[i])).toBeLessThan(0.06));
    expect(sw.peakR[2] / sw.peakR[0]).toBeLessThan(SPREADS[2] / SPREADS[0] / 1.5);
    for (let i = 1; i < 3; i++) expect(sw.peakValue[i]).toBeLessThan(sw.peakValue[i - 1]);
  });
});

describe('8.H3: zadania', () => {
  it('zadanie 1: L − r = 0,20 m, pomyłki −0,05 / 0,72 / 6,2', () => {
    const t = task<NumericTask>('8.H3-z1');
    expect(t.answer).toBeCloseTo(Math.cbrt(7.2 / ((4 * Math.PI) / 3)) - 1, 12);
    expect(t.answerText).toBe('0,20');
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100).sort((a, b) => a - b)).toEqual([-0.05, 0.72, 6.2]);
    expect(gradeTask(t, '0,2').correct).toBe(true);
    expect(gradeTask(t, '0,198').correct).toBe(true);
    expect(gradeTask(t, '-0,05').correct).toBe(false);
    expect(gradeTask(t, '0,72').correct).toBe(false);
    expect(gradeTask(t, '6,2').correct).toBe(false);
    expect(t.prompt).toContain('2 × 2 × 6 m = 24 m³');
  });

  it('zadanie 3: odpowiedź 80% na kilku ziarnach, odsetki rosną z udziałem', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H3-z3');
    for (const seed of [DEFAULT, 1, 2, 3, 12345]) {
      const verdicts = [50, 60, 70, 80, 90].map((udzial) => {
        const e = makeEnv(seed, { ...defaultParams(t.demo.params), udzial });
        return gradeManipulation(t, t.demo.init(e), e).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
      const rates = [50, 60, 70, 80, 90].map((udzial) => {
        const e = makeEnv(seed, { ...defaultParams(t.demo.params), udzial });
        return (t.demo.init(e) as { rates: number[] }).rates[[50, 60, 70, 80, 90].indexOf(udzial)];
      });
      for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThanOrEqual(rates[i - 1] - 0.02);
      expect(rates[0]).toBeLessThan(0.15);
      expect(rates[2]).toBeLessThan(0.46);
      expect(rates[3]).toBeGreaterThan(0.6);
    }
  });

  it('zadanie 4 (wybór): jedna poprawna opcja; ściąga: wydruk Pythona zgodny z krzywą danych', () => {
    const t = task<ChoiceTask>('8.H3-z4');
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a']);
    expect(PY_OUTPUT).toContain('0.6 ');
    expect(PY_OUTPUT).toContain('-0.23');
    expect(lesson.sheet.python[0].code).not.toContain('−');
  });

  it('poprawki recenzji: odpowiedź bez „dowodu braku”, liczby ze stanu, podpowiedzi zgodne z kopertą', () => {
    const answer = plain('odpowiedz');
    expect(answer).toContain('nie widać sygnału, że cała północna połowa jest „cięższa”. To brak dowodu, nie dowód braku');
    expect(answer).toContain('w północnej połowie leży 30 z 60 przycięć');
    expect(answer).not.toContain('zachowuje się jak przypadek');
    let north = 0;
    for (const p of POINTS) if (p[2] < -4) north++;
    expect(north).toBe(30);
    const { states, env } = runSteps(lesson, DEFAULT);
    const why3 = richToPlain(resolveText(lesson.steps[idx('prostowanie')].why, states[idx('prostowanie') + 1], env));
    expect(why3).toContain(`nad zerem przy ${DATA_CURVE.filter((v) => v > 0).length} z 12 promieni`);
    expect(DATA_CURVE.filter((v) => v > 0).length).toBe(9);
    const kula = plain('kula');
    expect(kula).toContain('nawet gdy ta konkretna kula leży z dala od ścian');
    expect(kula).not.toContain('mogła wypaść');
    // podpowiedzi predykcji zakresu: pas ma przy każdym promieniu kilkadziesiąt centymetrów szerokości (ziarna 1–8)
    for (let seed = 1; seed <= 8; seed++) {
      const e = envOf(seed);
      for (let k = 0; k < RADII.length; k++) {
        expect(e.upper[k] - e.lower[k], `ziarno ${seed}, r ${RADII[k]}`).toBeGreaterThanOrEqual(0.15);
        expect(e.upper[k] - e.lower[k]).toBeLessThan(0.9);
      }
    }
    const hints = lesson.steps[idx('koperta')].predict?.hints ?? lesson.steps.find((s) => s.predict?.id === '8.H3-p-zakres')!.predict!.hints;
    expect(hints.join(' ')).not.toContain('wąsk');
    expect(findTerm('poprawka brzegowa')!.definition).toContain('rzadziej mieszczą się w obszarze');
  });

  it('piaskownica: K i objętość kuli z dwoma miejscami', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const r = sb.readouts!(sb.init(env), env);
    expect(r.find((x) => x.label.startsWith('K przy r'))!.text).toMatch(/^\d+,\d{2}$/);
    expect(r.find((x) => x.label.startsWith('K przy przypadku'))!.text).toMatch(/^\d+,\d{2}$/);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    });
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') for (const o of t.options) texts.push(String(o.text), String(o.why));
    }
    for (const tr of lesson.traps) texts.push(String(tr.body), String(tr.claim));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
