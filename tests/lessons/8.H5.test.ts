/**
 * Lekcja 8.H5 „Test Getisa–Orda” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z numpy/scipy (docs/specs/8.H5.md, przeliczone): Gi* telebimu 3,94045, p = 8,1328e-5, 14 wokseli
 * z p < 0,05 (6 + 8), po Benjaminim–Hochbergu 4 (2 + 2), Bonferroni 3, Tunel Gi* = 2,0412.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import { adjustPValues } from '../../src/stats/htest';
import { Rng } from '../../src/stats/rng';
import lesson, { PREDICT_NOISE } from '../../src/lessons/8.H5/lesson';
import * as H4 from '../../src/lessons/8.H4/model';
import { ARENA, CELLS, DEFAULT_MAP, MAIN, MAIN_BH, MAIN_HITS, RAW_COUNT, STREAM_NOISE, VALUES, drawMap, giStar, litOf, moranI, neighborList, noiseMap, pTwoSided, poissonInv } from '../../src/lessons/8.H5/model';
import { describeLesson, demoVariants, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { z: 3.940453863782732, p: 8.132759149446127e-5, mean: 16.36825396825397, sd: 1.4384543509013796, west: 3.608, coldA: -3.661, coldB: -3.131, tunnel: 2.0412414523193148 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const ANSWERS = { [PREDICT_NOISE]: 3 };
const plain = (id: string, k: 'what' | 'why', seed = 1, params = {}): string => {
  const { env, states } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)][k], states[idx(id) + 1], env));
};

describe('8.H5: liczby kroków', () => {
  it('dane = 8.H4 (średnia 16,368, odchylenie 1,438), Gi* przeliczone pętlą z surowych wartości (ziarna 1, 2, 12345)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const v = states[0].data.values;
      expect(v.length).toBe(63);
      expect(states[0].result.statistic).toBeCloseTo(REF.z, 9);
      expect(states[0].result.pValue).toBeCloseTo(REF.p, 12);
      let m = 0;
      for (const x of v) m += x;
      m /= 63;
      let ss = 0;
      for (const x of v) ss += (x - m) ** 2;
      const S = Math.sqrt(ss / 63);
      expect(m).toBeCloseTo(REF.mean, 12);
      expect(S).toBeCloseTo(REF.sd, 12);
      const co = (i: number): number[] => [i % 7, Math.floor(i / 7) % 3, Math.floor(i / 21)];
      const z: number[] = [];
      for (let i = 0; i < 63; i++) {
        let sum = v[i];
        let k = 1;
        for (let j = 0; j < 63; j++) {
          const a = co(i);
          const b = co(j);
          if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) === 1) {
            sum += v[j];
            k++;
          }
        }
        z.push((sum - m * k) / (S * Math.sqrt((63 * k - k * k) / 62)));
        expect(MAIN.z[i]).toBeCloseTo(z[i], 10);
      }
      expect(z[27]).toBeCloseTo(REF.z, 9);
      expect(z.filter((x) => Math.abs(x) >= 1.959964).length).toBe(14);
    }
  });

  it('wartości z modelu zgadzają się z 8.H4 i ze specyfikacją: 14 = 6 + 8, po BH 4 = 2 + 2, Bonferroni 3, progi i granica listy', () => {
    expect(VALUES[27]).toBe(20.3);
    expect(RAW_COUNT).toBe(14);
    const hot = (set: readonly boolean[]) => set.filter((b, i) => b && MAIN.z[i] > 0).length;
    expect(hot(litOf(MAIN.z, 'brak'))).toBe(6);
    expect(litOf(MAIN.z, 'brak').filter(Boolean).length - hot(litOf(MAIN.z, 'brak'))).toBe(8);
    expect([...MAIN_BH.keys()].filter((i) => MAIN_BH[i])).toEqual([14, 15, 26, 27]);
    expect(hot(MAIN_BH)).toBe(2);
    expect(litOf(MAIN.z, 'bonferroni').filter(Boolean).length).toBe(3);
    expect(MAIN_HITS.slice(0, 5).map((h) => Number(h.z.toFixed(2)))).toEqual([3.94, -3.66, 3.61, -3.13, -2.87]);
    expect(MAIN_HITS[3].threshold).toBeCloseTo(4 * 0.05 / 63, 12);
    expect(MAIN_HITS[3].passes).toBe(true);
    expect(MAIN_HITS[4].passes).toBe(false);
    expect(MAIN_HITS[4].p).toBeGreaterThan(MAIN_HITS[4].threshold);
    expect(MAIN_HITS[4].p).toBeCloseTo(0.0040520, 6);
  });

  it('zgodność z 8.H4: siatka, wartości, sąsiedzi (ściana, krawędź, wierzchołek), I Morana, mapa piaskownicy', () => {
    expect(ARENA).toEqual(H4.ARENA);
    expect([...VALUES]).toEqual([...H4.VALUES]);
    expect(CELLS).toBe(H4.CELLS);
    for (const h of ['sciana', 'krawedz', 'wierzcholek'] as const) expect(neighborList(h), h).toEqual(H4.neighbors(h).list);
    expect(moranI(VALUES)).toBeCloseTo(H4.moran(H4.VALUES).I, 12);
    const s = { screen: 4, radius: 3, corner: DEFAULT_MAP.corner, noise: 0.8 };
    expect(drawMap(s, new Rng(1, 3))).toEqual(H4.drawMap({ ...s, trend: 0 }, new Rng(1, 3)));
  });

  it('szybka poprawka (próg na |Gi*|) = adjustPValues z src/stats na 60 losowych mapach', () => {
    const rng = new Rng(7, 1);
    for (let t = 0; t < 60; t++) {
      const v = t % 3 === 0 ? Array.from({ length: 63 }, () => rng.int(0, 4)) : noiseMap(rng).map((x, i) => x + (t % 3 === 1 && i % 9 === 0 ? 3 : 0));
      const z = giStar(v).z;
      const p = Array.from(z, pTwoSided);
      for (const [method, name] of [['bh', 'bh'], ['bonferroni', 'bonferroni']] as const) {
        const lib = adjustPValues(p, name, 0.05).rejected;
        expect(litOf(z, method), `mapa ${t}, ${method}`).toEqual(lib);
      }
    }
    expect(poissonInv(0.5, 0.2)).toBe(0);
    expect(poissonInv(0.99, 5)).toBe(11);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const params of [{}, { rozsun: true, szum: true }] as Params[]) {
      for (let seed = 1; seed <= 3; seed++) {
        const { env, states } = runSteps(lesson, seed, params, ANSWERS);
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
          found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
          for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
        });
        for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
      }
    }
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const question = richToPlain(resolveText(lesson.question, states[0], env));
    expect(question).toContain('(I Morana 0,45)');
    expect(question).toContain('optymalizację 2 miejsc');
    expect(question).toContain('daje 14 „istotnych” miejsc z 63.');
    expect(plain('dane', 'what')).toContain('Suma otoczenia = 20,3 + 19,7 + 18,6 + 17,8 + 17,7 = 94,1 ms.');
    expect(plain('dane', 'what')).toContain('= 16,368 × 5 = 81,84 ms.');
    expect(plain('dane', 'what')).toContain('Nadwyżka = 94,1 − 81,84 = 12,26 ms.');
    expect(plain('dane', 'what')).toContain('x od 8 do 10 m, y od 0 do 2 m, z od −8 do −6 m');
    expect(plain('miara', 'what')).toContain('= 1,438 × 2,163 = 3,11 ms.');
    expect(plain('miara', 'what')).toContain('= 12,26 / 3,11 = 3,94.');
    expect(plain('miara', 'why')).toContain('w narożniku 4, w środku 7');
    expect(plain('wszystkie', 'what')).toContain('Gi* = 3,94, p = 0,00008.');
    expect(plain('wszystkie', 'what')).toContain('Świeci 14 wokseli z p < 0,05: 6 pomarańczowych');
    expect(plain('poprawka', 'what')).toContain('Miejsce 4: p = 0,0017 ≤ 4 × 0,05 / 63 = 0,0032, przechodzi.');
    expect(plain('poprawka', 'what')).toContain('Miejsce 5: p = 0,0041 > 5 × 0,05 / 63 = 0,0040, odpada');
    expect(plain('poprawka', 'what')).toContain('Zostaje 4: 2 gorące i 2 zimne');
    expect(plain('poprawka', 'what')).toContain('0,05 / 63 = 0,00079 dla każdego miejsca) przepuszcza 3.');
    expect(plain('efekt', 'what')).toContain('94,1 / 5 = 18,82 ms, czyli 18,82 − 16,368 = 2,45 ms wolniej');
    expect(plain('efekt', 'what')).toContain('x od 6 do 10 m, y od 0 do 2 m, z od −8 do −6 m');
    expect(plain('efekt', 'what')).toContain('x od −4 do 0 m, y od 4 do 6 m, z od −10 do −8 m');
    expect(plain('zalozenia', 'what')).toContain('(d) sąsiednie Gi* są zależne');
    expect(plain('zalozenia', 'what')).toContain('wspólna krawędź — Gi* woksela przy telebimie 3,95, 22 woksele z p < 0,05; wspólny wierzchołek — Gi* woksela przy telebimie 3,87, 22 woksele z p < 0,05 (wspólna ściana: 3,94 i 14).');
    expect(plain('odpowiedz', 'what')).toContain('Pozostałych 10 wokseli z p < 0,05 nie przeszło poprawki');
  });

  it('przebieg domyślny: mapa z szumu przy ziarnach 1, 2, 12345 ma 4, 3 i 1 świecący woksel, po poprawce nie więcej niż 1', () => {
    for (const [seed, raw] of [[1, 4], [2, 3], [12345, 1]]) {
      const g = giStar(noiseMap(makeEnv(seed, {}).rng(STREAM_NOISE)));
      expect(litOf(g.z, 'brak').filter(Boolean).length, `ziarno ${seed}`).toBe(raw);
      expect(litOf(g.z, 'bh').filter(Boolean).length).toBeLessThanOrEqual(1);
    }
  });

  it('wzory: miejsca i oczekiwana suma z pokazanej średniej', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const k = idx('dane');
    const lines = lesson.steps[k].formulas!(states[k + 1], env).map(numbersLine);
    expect(lines).toEqual(['20,3 + 19,7 + 18,6 + 17,8 + 17,7 = 94,1', '16,368 × 5 = 81,84', '94,1 − 81,84 = 12,26']);
    const m = lesson.steps[idx('miara')].formulas!(states[idx('miara') + 1], env).map(numbersLine);
    expect(m).toEqual(['1,438 × 2,163 = 3,11', '12,26 / 3,11 = 3,94']);
  });

  it('symulacja: 9 999 tasowań, środek ok. 0, odchylenie ok. 1, p ≥ 1 / 10 000 i bliskie dzwonowi (ziarna 1–3)', () => {
    for (const seed of [1, 2, 3]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(9999);
      const n = sim.values.length;
      const m = sim.values.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(sim.values.reduce((a, b) => a + (b - m) ** 2, 0) / n);
      expect(Math.abs(m)).toBeLessThan(0.04);
      expect(Math.abs(sd - 1)).toBeLessThan(0.04);
      expect(sim.extreme).toBeLessThan(6);
      expect(sim.pValue).toBeGreaterThanOrEqual(1 / 10000);
      expect(sim.pValue).toBeLessThan(0.0007);
      expect(sim.observed).toBeCloseTo(REF.z, 9);
    }
  });

  it('predykcja „mapa z samego szumu”: 0 i liczba z danych daleko, 3 trafione, 5 blisko', () => {
    const p = lesson.steps[idx('wszystkie')].predict as PredictTask;
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const st = states[idx('wszystkie')];
    for (const a of [0, 14, 20, 63]) expect(p.reveal(a, st, env).verdict, String(a)).toBe('daleko');
    for (const a of [2, 3, 4]) expect(p.reveal(a, st, env).verdict, String(a)).toBe('trafione');
    for (const a of [1, 5]) expect(p.reveal(a, st, env).verdict, String(a)).toBe('blisko');
    expect(p.reveal(6, st, env).verdict).toBe('daleko');
    expect(p.reveal(3, st, env).truthText).toMatch(/^nominalnie 3,15 \(63 × 5%\); na mapach z szumu średnio ok\. \d,\d$/);
    const meanRaw = (lesson.traps[0].demo!.readouts!(lesson.traps[0].demo!.init(env), env) as Array<{ label: string; text: string }>).find((r) => r.label === 'średnio świeci na mapie z szumu bez poprawki')!.text;
    expect(p.reveal(3, st, env).truthText.endsWith(`ok. ${meanRaw}`)).toBe(true);
  });

  it('odmiana liczebników i poprawione zdania (recenzja)', () => {
    expect(plain('dane', 'what')).toContain('63 woksele po 2 m');
    expect(plain('wszystkie', 'what')).toContain('Świeci 14 wokseli z p < 0,05');
    expect(plain('wszystkie', 'why')).toContain('Próg 5% znaczy, że woksel bez efektu świeci w 5% map, a my testujemy 63 miejsca naraz.');
    const bh = plain('poprawka', 'what');
    expect(bh).toContain('Testujemy 63 miejsca naraz');
    expect(bh).toContain('Pozostałych 10 wokseli gaśnie.');
    expect(plain('poprawka', 'why')).toContain('Na mapie bez żadnych obszarów sam szum zapala średnio ok. 3 woksele, więc nie wiemy, ile z naszych 14 to fałszywe alarmy.');
    const ans = plain('odpowiedz', 'what');
    expect(ans).toContain('poprawkę na 63 testy.');
    expect(ans).toContain('Pozostałych 10 wokseli z p < 0,05 nie przeszło poprawki');
    expect(ans).not.toMatch(/63 (testów|miejsc|wokseli)/);
    const p = lesson.steps[idx('wszystkie')].predict as PredictTask;
    expect(p.prompt).toContain('63 liczby losowe');
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const notes = views.flatMap((v) => v.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((i) => i.text) : [])));
    expect(notes.some((t) => t.includes('po poprawce świecą 4 woksele'))).toBe(true);
    expect(notes.some((t) => t.includes('świeci 4 woksele'))).toBe(false);
    const z1 = task<NumericTask>('8.H5-z1');
    expect(z1.solution[0]).toMatch(/^Średnia = \(\d/);
    expect(lesson.traps[0].body).toContain('wypada średnio w ok. 3 z 63 wokseli (nominalnie 63 × 5% = 3,15)');
    expect(lesson.traps[1].body).toContain('3 przycięcia na godzinę obecności');
    expect(lesson.traps[1].body).not.toContain('na minutę obecności');
    expect(lesson.sheet.python.map((x) => x.note ?? '').join(' ')).toContain('w piaskownicy ma numer 28.');
    expect(lesson.sheet.words.map((w) => w.note ?? '').join(' ')).toContain('14 wokseli z p < 0,05 sprowadza do 4');
  });
});

describe('8.H5: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(cardLayoutProblems(lesson, makeEnv(1, {}, ANSWERS))).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { rozsun: true, szum: true }, ANSWERS))).toEqual([]);
  });

  it('podpisy w kadrze: kroki (też rozsunięte warstwy i szum), animacja, piaskownica, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const params of [{}, { rozsun: true, szum: true }] as Params[]) {
      const { views, env, states } = runSteps(lesson, 1, params, ANSWERS);
      views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i} ${JSON.stringify(params)}`)).toEqual([]));
      const k = idx('poprawka');
      for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(labelProblems(lesson.steps[k].animate!.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `animacja ${t}`)).toEqual([]);
    }
    for (const v of demoVariants(lesson.sandbox)) {
      const e = makeEnv(1, v.params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${v.label}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      for (const v of demoVariants(demo)) {
        const e = makeEnv(1, v.params);
        expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`)).toEqual([]);
      }
    }
  });

  it('animacje: aktorzy ciągli, klatka szybka', () => {
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const k = idx('poprawka');
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) lesson.steps[k].animate!.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });

  it('gaszenie: przed animacją świeci 14, po niej tylko 4 (kulki z glow)', () => {
    const { states, env, views } = runSteps(lesson, 1, {}, ANSWERS);
    const glowing = (spec: { actors: Array<{ kind: string; id?: string; items?: Array<{ glow?: boolean }> }> }): number => (spec.actors.find((a) => a.id === 'gi-kule')!.items ?? []).filter((i) => i.glow).length;
    const k = idx('poprawka');
    expect(glowing(views[k] as never)).toBe(14);
    expect(glowing(views[k + 1] as never)).toBe(4);
    expect(glowing(lesson.steps[k].animate!.frame(states[k], states[k + 1], 0.3, env) as never)).toBe(14);
    expect(glowing(lesson.steps[k].animate!.frame(states[k], states[k + 1], 0.9, env) as never)).toBe(4);
    expect(glowing(views[0] as never)).toBe(0);
  });
});

describe('8.H5: piaskownica, pułapki, mapa z szumu', () => {
  const readout = (label: string, params = {}, seed = 1): number => {
    const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), ...params });
    return lesson.sandbox.readouts!(lesson.sandbox.init(e), e).find((r) => r.label.startsWith(label))!.value!;
  };

  it('piaskownica: domyślnie świecą woksele przy telebimie (mediana po poprawce ≥ 1), sama siła 0 — mało', () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7];
    const med = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    expect(med(seeds.map((s) => readout('świeci po poprawce', {}, s)))).toBeGreaterThanOrEqual(1);
    expect(med(seeds.map((s) => readout('świeci po poprawce', { sila: 0 }, s)))).toBeLessThanOrEqual(5);
    expect(med(seeds.map((s) => readout('świeci bez poprawki', { sila: 0 }, s)))).toBeLessThan(12);
  });

  it('piaskownica: akcja „100 map z szumu” — bez poprawki średnio kilka, po BH poniżej 0,5 (czas klatki)', () => {
    const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), sila: 0 });
    let st = lesson.sandbox.init(env);
    const g = lesson.sandbox.actions![0].run(st, env);
    let r = g.next();
    while (!r.done) r = g.next();
    st = r.value;
    expect(st.batch).toHaveLength(100);
    const raw = st.batch.reduce((a: number, x: { raw: number }) => a + x.raw, 0) / 100;
    const adj = st.batch.reduce((a: number, x: { adj: number }) => a + x.adj, 0) / 100;
    expect(raw).toBeGreaterThan(2);
    expect(raw).toBeLessThan(4.5);
    expect(adj).toBeLessThan(0.5);
    const e2 = makeEnv(1, { ...defaultParams(lesson.sandbox.params), sila: 0, mapa: 'liczby', zdarzenia: 2 });
    const g2 = lesson.sandbox.actions![0].run(lesson.sandbox.init(e2), e2);
    let r2 = g2.next();
    while (!r2.done) r2 = g2.next();
    const adjCounts = r2.value.batch.reduce((a: number, x: { adj: number }) => a + x.adj, 0) / 100;
    expect(adjCounts).toBeGreaterThan(adj);
  });

  it('pułapka 1: mapa z szumu — bez poprawki świeci coś w ok. 93% map, po BH w ok. 3% (ziarna 1–2)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo as Demo<{ worlds: { anyRaw: number; anyBh: number; meanRaw: number; maps: number }; lit: boolean[] }>;
    for (const seed of [1, 2]) {
      const w = demo.init(makeEnv(seed, { szum: true, poprawka: false })).worlds;
      expect(w.maps).toBe(3000);
      expect(w.anyRaw).toBeGreaterThan(0.9);
      expect(w.anyRaw).toBeLessThan(0.96);
      expect(w.anyBh).toBeGreaterThan(0.015);
      expect(w.anyBh).toBeLessThan(0.055);
      expect(w.meanRaw).toBeGreaterThan(2.8);
      expect(w.meanRaw).toBeLessThan(3.5);
    }
    const dataLit = demo.init(makeEnv(1, { szum: false, poprawka: false })).lit.filter(Boolean).length;
    const dataBh = demo.init(makeEnv(1, { szum: false, poprawka: true })).lit.filter(Boolean).length;
    expect([dataLit, dataBh]).toEqual([14, 4]);
  });

  it('pułapka 2: liczby przycięć dają gorący punkt w ok. 99%, tempo w ok. 13% (ziarna 1–2)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo as Demo<{ worlds: { alarm: number[]; meanHot: number[] } }>;
    for (const seed of [1, 2]) {
      const w = demo.init(makeEnv(seed, { tempo: false })).worlds;
      expect(w.alarm[0]).toBeGreaterThan(0.97);
      expect(w.alarm[1]).toBeGreaterThan(0.08);
      expect(w.alarm[1]).toBeLessThan(0.19);
      expect(w.meanHot[0]).toBeGreaterThan(4);
      expect(w.meanHot[0]).toBeLessThan(7.5);
    }
  });
});

describe('8.H5: zadania', () => {
  it('zadanie 1: Gi* = 2,04, pomyłki 1,64 / 1,86 / 1,52, rozwiązanie bez „+ −”', () => {
    const t = task<NumericTask>('8.H5-z1');
    expect(t.answer).toBeCloseTo(REF.tunnel, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100).sort((a, b) => a - b)).toEqual([1.52, 1.64, 1.86]);
    for (const ok of ['2,04', '2,02', '2,05']) expect(gradeTask(t, ok).correct, ok).toBe(true);
    for (const bad of ['1,64', '1,86', '1,52', '5']) expect(gradeTask(t, bad).correct, bad).toBe(false);
    const sol = t.solution.map((x) => richToPlain(x)).join(' ');
    expect(sol).toContain('= 1,8257 × 1,3416 = 2,449 ms.');
    expect(sol).toContain('= 5 / 2,449 = 2,04.');
    expect(sol).not.toContain('+ −');
    expect(richToPlain(t.explanation)).toContain('p wynosi 0,041');
    expect(richToPlain(t.explanation)).toContain('0,05 / 6 = 0,0083');
  });

  it('zadanie 3: odpowiedź 2 na kilku ziarnach (wszystkie ustawienia)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H5-z3');
    for (const seed of [1, 2, 3, 4, 5, 12345]) {
      const verdicts = [0.2, 0.5, 1, 2, 3, 5].map((m) => {
        const e = makeEnv(seed, { ...defaultParams(t.demo.params), m });
        return gradeManipulation(t, t.demo.init(e), e).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false, false]);
    }
  });

  it('zadanie 3: odsetki fałszywych gorących punktów maleją z m i mijają próg 6% między 1 a 2', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H5-z3');
    const e = makeEnv(1, defaultParams(t.demo.params));
    const rates = (t.demo.init(e) as { rates: number[] }).rates;
    expect(rates[0]).toBeGreaterThan(0.16);
    expect(rates[0]).toBeLessThan(0.22);
    expect(rates[2]).toBeGreaterThan(0.065);
    expect(rates[3]).toBeLessThan(0.058);
    expect(rates[5]).toBeLessThan(0.045);
  });

  it('zadanie 2 i 4: błędne zdania s1 i s3; metody a–d', () => {
    const f = task<FindErrorTask>('8.H5-z2');
    expect(f.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
    expect(f.segments[0].text).toContain('63 wokseli');
    expect(f.segments[0].text).toContain('14 miejsc do poprawy');
    const m = task<MethodTask>('8.H5-z4');
    expect(m.scenarios.map((s) => s.correct)).toEqual(['moran', 'gi', 'zliczenia', 'przed-po']);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, s.predict.explanation] : [])));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(String(tr.body), String(tr.claim));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    // gwiazdka w „Gi*” nie może uruchomić kursywy: przy tekstach bez pogrubień znaki „*” przeżywają renderowanie
    for (const text of texts) if (!String(text).includes('**')) expect((richToPlain(String(text)).match(/\*/g) ?? []).length, String(text).slice(0, 60)).toBe((String(text).match(/\*/g) ?? []).length);
  });

  it('wszystkie woksele mają Gi* skończone przy skrajnych mapach (stała mapa, same zera)', () => {
    for (const v of [new Array(63).fill(0), new Array(63).fill(3)]) expect(Array.from(giStar(v).z).every((x) => x === 0)).toBe(true);
    expect(CELLS).toBe(63);
  });
});
