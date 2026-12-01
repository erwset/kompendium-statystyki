import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtFixed, fmtInt, fmtPct } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BELOW, type State } from '../../src/lessons/3.13/lesson';
import { REF_ALPHA, REF_TOP_SHARE, SIZES, worldClouds } from '../../src/lessons/3.13/model';
import { sandbox, type SbState } from '../../src/lessons/3.13/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_BELOW]: 90 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (id: string, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[idx(id)].formulas?.(st[idx(id) + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plain = (id: string, k: number, st: State[], env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(lesson.steps[idx(id)].what, st[k], env));

/** Lista liczb losowych kwartału liczona od zera (bez model.ts): aktywność = 20 × (1 − u)^(−1/1,16). */
function rawActivity(seed: number, n = 10_000): number[] {
  const r = makeEnv(seed, {}).rng(1);
  return Array.from({ length: n }, () => 20 * Math.pow(1 - r.float(), -1 / 1.16));
}
const topShareOf = (x: number[], f = 0.01): number => {
  const s = [...x].sort((a, b) => b - a);
  const k = Math.ceil(f * s.length - 1e-9);
  let top = 0;
  let tot = 0;
  s.forEach((v, i) => {
    tot += v;
    if (i < k) top += v;
  });
  return top / tot;
};
const hill = (x: number[]): number => x.length / x.reduce((a, v) => a + Math.log(v / 20), 0);
const med = (a: number[]): number => {
  const s = [...a].sort((p, q) => p - q);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

it('przebieg domyślny: pilotaż 15–20%, kwartał 38–42%, wykładnik z danych w pilotażu 1,05–1,30 i w kwartale 1,14–1,18 (liczone od zera)', () => {
  const x = rawActivity(DEFAULT);
  const shares = [topShareOf(x.slice(0, 100)), topShareOf(x.slice(0, 1000)), topShareOf(x)];
  expect(shares[0]).toBeGreaterThanOrEqual(0.15);
  expect(shares[0]).toBeLessThanOrEqual(0.2);
  expect(shares[2]).toBeGreaterThanOrEqual(0.38);
  expect(shares[2]).toBeLessThanOrEqual(0.42);
  expect(hill(x.slice(0, 100))).toBeGreaterThanOrEqual(1.05);
  expect(hill(x.slice(0, 100))).toBeLessThanOrEqual(1.3);
  expect(hill(x)).toBeGreaterThanOrEqual(1.14);
  expect(hill(x)).toBeLessThanOrEqual(1.18);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(states[0].pilot.share).toBeCloseTo(shares[0], 12);
  expect(states[0].quarter.share).toBeCloseTo(shares[2], 12);
  expect(states[0].pilot.alpha).toBeCloseTo(hill(x.slice(0, 100)), 12);
  expect(states[0].quarter.alpha).toBeCloseTo(hill(x), 12);
  expect(Array.from(states[0].pool)).toEqual(x.slice(0, 1000));
});

it('liczby ze wzorów zgodne z Pythonem (scipy): odsetek powyżej 200, udział czołówki, średnia, mediana, tempo wzrostu', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const v = (id: string): number[] => formulasAt(id, states, env).map((f) => f.result.value);
  const t = v('tysiac');
  expect(t[0]).toBeCloseTo(0.8995365906537325, 9); // 1 − (20 / 145)^1,16
  expect(t[1]).toBeCloseTo(0.06918309709189366, 9); // scipy.stats.pareto(b=1.16, scale=20).sf(200)
  expect(t[2]).toBeCloseTo(14.454397707459272, 9); // 10^1,16
  expect(v('mechanizm')[0]).toBeCloseTo(Math.log(1.09), 12);
  expect(v('mechanizm')[1]).toBeCloseTo(1.16, 12);
  const c = v('czolowka');
  expect(c[0]).toBeCloseTo(0.13793103448275867, 9);
  expect(c[1]).toBeCloseTo(0.529831690628371, 9); // 0,01^(1 − 1/1,16)
  expect(c[2]).toBeCloseTo(0.7278953843983151, 9);
  expect(c[3]).toBeCloseTo(0.8009222232447819, 9);
  const s = v('srednia');
  expect(s[0]).toBeCloseTo(145, 9);
  expect(s[1]).toBeCloseTo(36.352862401514464, 9);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20) i wzór z kroku 1 liczy się dokładnie', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(step.id, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(plain(step.id, k + 1, states, env), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
    const ex = formulasAt('maszyna', states, env).map(formulaText);
    expect(ex).toEqual(['20 × 5,60 = 112', `20 × 74,36 = ${fmtInt(1487)}`]);
  }
});

it('predykcja „poniżej średniej": „połowa" nigdy nie jest „blisko" (ziarna 1–20), wzorcowa odpowiedź trafiona', () => {
  const p = lesson.steps[idx('tysiac')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('tysiac') + 1];
    for (const g of [42, 50, 55, 58]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, odpowiedź ${g}`).toBe('daleko');
    expect(p.reveal(90, st, env).verdict, `ziarno ${seed}`).toBe('trafione');
    expect(p.reveal(10, st, env).verdict).toBe('daleko');
  }
});

it('chmury powtórzeń: pierwsze losowanie to pilotaż i kwartał z pytania, mediany blisko wartości z symulacji (4 000 powtórzeń)', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const w = states[6].worlds!;
  expect(w.clouds.map((c) => c.n)).toEqual([...SIZES]);
  expect(w.clouds.every((c) => c.shares.length === 20 && c.alphas.length === 20)).toBe(true);
  expect(w.clouds[0].shares[0]).toBe(states[0].pilot.share);
  expect(w.clouds[2].shares[0]).toBe(states[0].quarter.share);
  expect(w.clouds[0].alphas[0]).toBe(states[0].pilot.alpha);
  expect(w.clouds[1].shares[0]).toBeCloseTo(topShareOf(Array.from(states[0].pool)), 12);
  expect(w.quarterPts.length).toBeGreaterThan(200);
  expect(w.quarterPts[0][1]).toBeCloseTo(1 / 10_000, 12); // najaktywniejszy: ranga 1
  // statystyka 320 światów (16 ziaren × 20)
  const all = [0, 1, 2].map(() => ({ s: [] as number[], a: [] as number[] }));
  for (let seed = 1; seed <= 16; seed++) {
    worldClouds(makeEnv(seed, {})).clouds.forEach((c, i) => {
      all[i].s.push(...c.shares);
      all[i].a.push(...c.alphas);
    });
  }
  SIZES.forEach((n, i) => {
    expect(Math.abs(med(all[i].s) - REF_TOP_SHARE[n]), `mediana udziału przy ${n}`).toBeLessThan(0.035);
    expect(med(all[i].a)).toBeGreaterThan(1.13);
    expect(med(all[i].a)).toBeLessThan(1.19);
  });
  const sortedA = (i: number): number[] => [...all[i].a].sort((p, q) => p - q);
  const q = (a: number[], p: number): number => a[Math.floor(p * (a.length - 1))];
  expect(Math.abs(q(sortedA(0), 0.05) - REF_ALPHA[100][0])).toBeLessThan(0.07);
  expect(Math.abs(q(sortedA(0), 0.95) - REF_ALPHA[100][1])).toBeLessThan(0.1);
  expect(Math.abs(q(sortedA(2), 0.05) - REF_ALPHA[10_000][0])).toBeLessThan(0.03);
  expect(Math.abs(q(sortedA(2), 0.95) - REF_ALPHA[10_000][1])).toBeLessThan(0.03);
  // teoretyczne 53% leży powyżej medianowych udziałów
  for (const i of [0, 1, 2]) expect(med(all[i].s)).toBeLessThan(0.53);
});

it('krok 6 i krok 5: zdania zgodne z danymi (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t6 = plain('odpowiedz', 6, states, env);
    const meds = states[6].worlds!.clouds.map((c) => med(c.shares));
    expect(t6).toContain(`mediany to ${fmtPct(meds[0])}, ${fmtPct(meds[1])} i ${fmtPct(meds[2])}`);
    expect(t6.includes('Żadna mediana nie sięga 53%')).toBe(meds.every((m) => m < 0.529831690628371));
    const pool = Array.from(states[0].pool);
    const m = pool.reduce((a, v) => a + v, 0) / pool.length;
    const t5 = plain('srednia', 5, states, env);
    expect(t5).toContain(`średnia z danych to ${fmtInt(m)} (${m < 145 ? 'poniżej' : 'powyżej'} wzoru)`);
    const t4 = plain('czolowka', 4, states, env);
    expect(t4).toContain(`zrobił ${fmtPct(topShareOf(pool))} ruchu, czyli ${topShareOf(pool) < 0.5298316906 ? 'mniej' : 'więcej'} niż daje wzór`);
  }
});

it('poprawki recenzji: „Po co” kroku 6 ze stanu, wzory z nawiasami, odmiana, predykcja o 1 000', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let outside = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('odpowiedz') + 1];
    const why = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].why, st, env));
    expect(why).not.toContain('wychodzi ok. 1,16 i w pilotażu, i w kwartale');
    const a = Math.round(st.pilot.alpha * 100) / 100;
    expect(why).toContain(fmtFixed(st.pilot.alpha, 2));
    expect(why).toContain(fmtFixed(st.quarter.alpha, 2));
    const isOut = a < REF_ALPHA[100][0] || a > REF_ALPHA[100][1];
    expect(why.includes('wypadł poza zwykły zakres')).toBe(isOut);
    if (isOut) outside++;
    // krok 2: „z nich” nie odnosi się już do pierwszego koszyka; odmiana zgodna z liczbą
    expect(plain('tysiac', idx('tysiac') + 1, states, env)).not.toMatch(/z nich ma co najmniej|\b[2-4] użytkowników ma\b/);
  }
  expect(outside).toBeLessThan(10);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const txt = (id: string): string[] => formulasAt(id, states, env).map(formulaText);
  expect(txt('mechanizm')).toContain('1 / ( 0,0862 × 10 ) = 1,16');
  expect(formulasAt('mechanizm', states, env).map((f) => f.result.label)).not.toContain('tempo wzrostu × średni staż');
  expect(txt('srednia')).toContain('1,16 × 20 / ( 1,16 − 1 ) = 145');
  expect(formulasAt('maszyna', states, env).map((f) => f.result.label).join(' ')).toMatch(/po 20 tygodniach stażu/);
  const sbEnv = makeEnv(DEFAULT, {});
  const sbF = sandbox.formulas!(sandbox.init(sbEnv), sbEnv).map(formulaText);
  expect(sbF.join(' | ')).toContain('do potęgi ( 1 − 1 / 1,16 )');
  const p = lesson.steps.map((s) => s.predict).find((x) => x?.id === PREDICT_BELOW)!;
  expect(p.prompt).toContain('wyprodukuje zaraz 1 000 takich użytkowników');
  expect(lesson.traps[0].body).toContain('(0,000935 wobec 0,0000197)');
  // cudzysłowy: żaden napis nie zamyka „…” prostym "
  const all = JSON.stringify([lesson.steps.map((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]), lesson.traps.map((t) => [t.claim, t.body, t.watch]), lesson.sheet, lesson.tasks.map((t) => [t.prompt, t.hints])]);
  expect(all).not.toMatch(/„[^„”\\]*\\"/);
});

it('klucze zadań: udział czołówki, wykładnik z danych, pomyłki, zaokrąglenia', () => {
  const z1 = task('3.13-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(46.41588833612779, 9); // 100 × 0,1^(1/3)
  for (const ok of ['46,4%', '46.4', '46,4 %', '46']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['10', '21,5', '3,2', '0,464']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(z1.mistakes!.map((m) => Math.round(m.value * 10) / 10)).toEqual([10, 21.5, 3.2]);
  expect(JSON.stringify(gradeTask(z1, '21,5').details)).toContain('1 / wykładnik');
  const z2 = task('3.13-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(5 / 4.5, 12);
  for (const ok of ['1,11', '1.11', '1,1', '1,12']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
  for (const bad of ['0,9', '4,5', '1,3']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
  expect(gradeTask(z2, '0,9').details.join(' ')).toContain('odwrócone');
});

it('zadanie „dopasuj prostą": warunek z danych, pomyłka za płaska / za stroma, siatka wszystkich ustawień', () => {
  const z3 = task('3.13-z3') as ManipulationTask;
  const hatOf = (): number => {
    const r = makeEnv(DEFAULT, {}).rng(4);
    const x = Array.from({ length: 2000 }, () => 20 * Math.pow(1 - r.float(), -1 / 1.4));
    return hill(x);
  };
  const hat = hatOf();
  expect(Math.abs(hat - 1.4)).toBeLessThan(0.12); // 2 000 punktów: odchylenie ok. 0,03
  let okCount = 0;
  const failing: string[] = [];
  for (let a = 0.8; a <= 3.0001; a += 0.02) {
    const alfa = Math.round(a * 100) / 100;
    const env = makeEnv(DEFAULT, { alfa });
    const r = z3.check(z3.demo.init(env), env);
    const expected = Math.abs(alfa - hat) <= 0.05;
    if (r.ok !== expected) failing.push(`${alfa}`);
    if (r.ok) okCount++;
    if (!r.ok) expect(richToPlain(r.status)).toContain(alfa > hat ? 'zbyt stroma' : 'zbyt płaska');
  }
  expect(failing).toEqual([]);
  expect(okCount).toBeGreaterThanOrEqual(5);
  expect(okCount).toBeLessThanOrEqual(6);
  // inne ziarno: warunek liczony na bieżących danych, nie na stałej
  const env2 = makeEnv(2, { alfa: 1.4 });
  const state2 = z3.demo.init(env2);
  expect(typeof z3.check(state2, env2).ok).toBe('boolean');
});

it('zadanie „dobierz rozkład": poprawny zestaw, jedna pomyłka odrzucona', () => {
  const z4 = task('3.13-z4') as MethodTask;
  expect(gradeTask(z4, z4.samples.correct).correct).toBe(true);
  expect(gradeTask(z4, z4.samples.wrong).correct).toBe(false);
  expect(z4.scenarios.filter((s) => s.correct === 'pareto').map((s) => s.id)).toEqual(['aktywnosc', 'mapy']);
});

describe('piaskownica', () => {
  const env0 = makeEnv(DEFAULT, {});
  const state = (params: Record<string, number | string | boolean>): { env: ReturnType<typeof makeEnv>; s: SbState } => {
    const env = makeEnv(DEFAULT, params);
    return { env, s: sandbox.init(env) };
  };
  const readout = (s: SbState, env: ReturnType<typeof makeEnv>, start: string): string => sandbox.readouts!(s, env).find((r) => r.label.startsWith(start))!.text;

  it('ustawienia domyślne dają tę samą grupę co kroki 2–5', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const pool = Array.from(states[2].pool);
    const total = pool.reduce((a, v) => a + v, 0);
    const { s } = state({});
    expect(s.n).toBe(1000);
    expect(Array.from(s.xs).sort((a, b) => a - b)).toEqual([...pool].sort((a, b) => a - b));
    expect(readout(s, env0, 'średnia z danych')).toBe(fmtFixed(total / pool.length, 1));
    expect(readout(s, env0, 'udział najaktywniejszych 1% z danych')).toBe(fmtPct(topShareOf(pool), 1));
    expect(readout(s, env0, 'wykładnik z danych')).toBe(fmtFixed(hill(pool), 2));
    expect(readout(s, env0, 'udział największego')).toBe(fmtPct(Math.max(...pool) / total, 1));
    expect(readout(s, env0, 'udział najaktywniejszych 1% ze wzoru')).toBe('53,0%');
    expect(readout(s, env0, 'średnia ze wzoru')).toBe('145,0');
  });

  it('wykładnik nie większy niż 1: średnia „nie istnieje", udział w granicy', () => {
    const { s, env } = state({ alfa: 0.8 });
    expect(readout(s, env, 'średnia ze wzoru')).toContain('nie istnieje');
    expect(readout(s, env, 'udział najaktywniejszych 1% ze wzoru')).toContain('cały ruch');
    expect(sandbox.formulas!(s, env).length).toBe(1);
  });

  it('większa liczba użytkowników: udział 1% przy tym samym wykładniku zwykle rośnie, wykładnik z danych blisko 1,16', () => {
    const a = state({ n: 100 });
    const b = state({ n: 100_000 });
    expect(hill(Array.from(b.s.xs))).toBeGreaterThan(1.13);
    expect(hill(Array.from(b.s.xs))).toBeLessThan(1.19);
    expect(Number(readout(b.s, b.env, 'wykładnik z danych').replace(',', '.'))).toBeCloseTo(hill(Array.from(b.s.xs)), 2);
    expect(a.s.xs.length).toBe(100);
  });

  it('akcja „20 powtórzeń": chmura 20 udziałów', () => {
    const { s, env } = state({});
    const run = sandbox.actions![0].run(s, env);
    let step = run.next();
    let yields = 0;
    while (!step.done) {
      yields++;
      step = run.next();
    }
    expect(yields).toBe(20);
    const final = step.value as SbState;
    expect(final.cloud.length).toBe(20);
    expect(final.cloud.every((v) => v > 0 && v < 1)).toBe(true);
    expect(readout(final, env, 'mediana udziału')).toBe(fmtPct(med(final.cloud), 1));
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, zadanie z wykresem', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const alfa of [0.8, 1.16, 3]) {
      for (const n of [100, 100_000]) {
        for (const log of [false, true]) {
          for (const ulamek of [0.1, 50]) {
            const env = makeEnv(DEFAULT, { alfa, n, log, ulamek });
            expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${alfa}/${n}/${log}/${ulamek}`)).toEqual([]);
          }
        }
      }
    }
    for (const min of [1, 100]) {
      const env = makeEnv(DEFAULT, { min, n: 5000 });
      expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `min=${min}`)).toEqual([]);
    }
    const withCloud = (() => {
      const { s, env } = state({});
      return { s: sandbox.actions![0].run(s, env).next().value as SbState, env };
    })();
    expect(labelProblems(sandbox.view(withCloud.s, withCloud.env), AREA.piaskownica.W, AREA.piaskownica.H, 'chmura')).toEqual([]);
    for (const trap of lesson.traps) {
      for (const v of demoVariants(trap.demo as Demo<unknown>)) {
        const env = makeEnv(DEFAULT, v.params);
        expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v.label}`)).toEqual([]);
      }
    }
    const z3 = task('3.13-z3') as ManipulationTask;
    for (const v of demoVariants(z3.demo)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3/${v.label}`)).toEqual([]);
    }
  });
});

it('pułapki: nachylenia, szansa zapisu powyżej 5 000 KB, udział 1% (liczone od zera)', () => {
  const [t1, t2] = lesson.traps;
  const env = makeEnv(DEFAULT, {});
  const read = (t: typeof t1, params: Record<string, string | boolean>, start: string): string => {
    const e = makeEnv(DEFAULT, params);
    return t.demo!.readouts!(t.demo!.init(e), e).find((r) => r.label.startsWith(start))!.text;
  };
  expect(richToPlain(t1.claim)).toContain('−1,27');
  const body = richToPlain(t1.body);
  expect(body).toContain('−1,05, −1,84, −2,51'); // lokalne nachylenia (scipy: lognorm(s=1.2, scale=36))
  expect(body).toContain('(0,000935 wobec 0,0000197)');
  expect(body).toContain('13%');
  expect(read(t1, {}, 'nachylenie lokalne p50–p90')).toBe('−1,05');
  expect(read(t1, {}, 'nachylenie lokalne p90–p99')).toBe('−1,84');
  expect(read(t1, {}, 'nachylenie lokalne p99–p99,9')).toBe('−2,51');
  expect(read(t1, {}, `szansa zapisu większego niż ${fmtInt(5000)} KB: dane`)).toBe('0,0000197');
  expect(read(t1, {}, 'prosta przewiduje')).toBe('48 razy'); // scipy: 0,0009351 / 0,00001966 = 47,56
  expect(read(t1, {}, 'udział 1%')).toBe('13%');
  // Pareto o tym samym nachyleniu: odcinki jednakowe, prosta pokrywa się z krzywą
  expect(read(t1, { dane: 'pareto' }, 'nachylenie lokalne p50–p90')).toBe('−1,27');
  expect(read(t1, { dane: 'pareto' }, 'nachylenie lokalne p99–p99,9')).toBe('−1,27');
  expect(read(t1, { dane: 'pareto' }, 'prosta przewiduje')).toBe('1 raz');
  expect(read(t1, { dane: 'pareto' }, 'udział 1%')).toBe('37%');
  void env;
  // pułapka 2: czołówka = najdłuższe staże; wycięcie usuwa udział z danych
  const pool = Array.from(runSteps(lesson, DEFAULT, {}, ANSWERS).states[0].pool);
  expect(read(t2, {}, 'ruch usuwany')).toBe(fmtPct(topShareOf(pool), 1));
  const stay = (v: number): number => Math.log(v / 20) / Math.log(1.09);
  const sorted = [...pool].sort((a, b) => b - a);
  expect(read(t2, {}, 'najkrótszy staż')).toBe(`${fmtFixed(stay(sorted[9]), 1)} tyg.`);
  expect(read(t2, {}, 'najdłuższy staż poza')).toBe(`${fmtFixed(stay(sorted[10]), 1)} tyg.`);
  expect(stay(sorted[9])).toBeGreaterThan(stay(sorted[10]));
  const rest = sorted.slice(10);
  expect(read(t2, { wytnij: true }, 'po wycięciu najaktywniejszy 1%')).toBe(fmtPct(topShareOf(rest), 1));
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

it('suwak wykładnika w kroku 2 zmienia prostą i liczby, ale nie prawdę z predykcji', () => {
  const a = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const b = runSteps(lesson, DEFAULT, { alfa: 2 }, ANSWERS);
  expect(b.states).toEqual(a.states);
  const k = idx('tysiac');
  expect(formulasAt('tysiac', b.states, b.env)[0].result.value).toBeCloseTo(formulasAt('tysiac', a.states, a.env)[0].result.value, 12);
  expect(formulasAt('tysiac', b.states, b.env)[1].result.value).toBeCloseTo(Math.pow(0.1, 2), 12);
  expect(formulasAt('tysiac', b.states, b.env)[2].result.value).toBeCloseTo(100, 9);
  expect(b.views[k + 1]).not.toEqual(a.views[k + 1]);
  expect(plain('tysiac', k + 1, b.states, b.env)).toContain('0,1 do potęgi 2 ≈ 0,010');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((s) => `${s.text} ${s.why}`));
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  texts.push(lesson.sandbox.intro as string);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const term of ['rozkład Pareto', 'prawo potęgowe', 'krzywa Lorenza', 'wykładnik ogona']) expect(findTerm(term)!.lessons, term).toContain('3.13');
});
