/**
 * Lekcja 8.G3 „Test Durbina–Watsona” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (przeliczone: stats.linregress na danych specyfikacji, DW z definicji).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_NO_MEMORY } from '../../src/lessons/8.G3/lesson';
import { INTERVALS, SUN_ACF7_CLAIM, SUN_DW_CLAIM, WORLD, runWorlds, sundaySeries, sundayStats, zoneOf, SUN_SERIES, SUN_LB_CLAIM, SKUTEK_WORLDS } from '../../src/lessons/8.G3/model';
import { Rng } from '../../src/stats/rng';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

/** scipy: linregress(gracze, czas_klatki) i DW z definicji (docs/specs/8.G3.md). */
const REF = { slope: 0.2386813580578697, intercept: 12.678735107050079, se: 0.02823213916832332, margin: 0.05715297776710425, num: 25.65742842224851, den: 42.263173698826485, dw: 0.6070871204582758, acf1: 0.688281823427003, p: 1.3424030022392401e-5 };
const ANSWERS = { [PREDICT_NO_MEMORY]: 2 };
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.G3: liczby kroków', () => {
  it('przeliczenie inną drogą: prosta, reszty i DW z surowych danych (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const { players, ms, residuals } = states[0].data;
      const n = players.length;
      let mx = 0;
      let my = 0;
      for (let i = 0; i < n; i++) {
        mx += players[i] / n;
        my += ms[i] / n;
      }
      let sxx = 0;
      let sxy = 0;
      for (let i = 0; i < n; i++) {
        sxx += (players[i] - mx) ** 2;
        sxy += (players[i] - mx) * (ms[i] - my);
      }
      const b = sxy / sxx;
      const a = my - b * mx;
      expect(b).toBeCloseTo(REF.slope, 9);
      expect(a).toBeCloseTo(REF.intercept, 9);
      let num = 0;
      let den = 0;
      for (let t = 0; t < n; t++) {
        const e = ms[t] - (a + b * players[t]);
        expect(residuals[t]).toBeCloseTo(e, 9);
        den += e * e;
        if (t > 0) num += (e - (ms[t - 1] - (a + b * players[t - 1]))) ** 2;
      }
      expect(num).toBeCloseTo(REF.num, 8);
      expect(den).toBeCloseTo(REF.den, 8);
      expect(states[0].result.statistic).toBeCloseTo(REF.dw, 9);
      expect(num / den).toBeCloseTo(REF.dw, 9);
      expect(states[0].result.pValue).toBeCloseTo(REF.p, 9);
    }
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
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const formulas = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map(numbersLine);
    expect(what('dane')).toContain('czas klatki = 12,68 + 0,239 × gracze');
    expect(what('dane')).toContain('Wzór na błąd standardowy daje 0,0282, a przedział ufności 95% to 0,239 ± 0,057 ms');
    expect(richToPlain(resolveText(lesson.steps[idx('zalozenia')].why, states[idx('zalozenia') + 1], env))).toContain('Założenie (c) mówi, czego DW nie widzi');
    expect(formulas('dane')).toEqual(['2,024 × 0,0282 = 0,057', '0,239 − 0,057 = 0,182', '0,239 + 0,057 = 0,296']);
    expect(what('reszty')).toContain('18,6 − 19,36 = −0,76 ms');
    expect(what('dw')).toContain('DW = 25,66 / 42,26 = 0,607.');
    expect(what('dw')).toContain('2 × (1 − 0,688) = 0,62.');
    expect(what('tablica')).toContain('dolną 1,44 i górną 1,54');
    expect(what('tablica')).toContain('2,46 i 2,56');
    expect(what('tablica')).toContain('0,688 × 6,32 = 4,35, p ≈ 0,00001.');
    expect(what('skutek')).toContain('0,0594 / 0,0338 = 1,76 raza za mało');
    expect(what('skutek')).toContain('1,76 × 0,057 = 0,100');
    expect(what('skutek')).toContain('ok. 0,14 … 0,34 ms');
    expect(what('skutek')).toContain('40 / 3,10 = 12,9');
    expect(what('odpowiedz')).toContain('DW = 0,607, poniżej dolnej granicy 1,44.');
    expect(what('odpowiedz')).toContain('ok. 1,76 raza za wąskie');
  });

  it('krok „reszty”: fale — liczba zmian znaku i najdłuższa seria liczone z danych', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const e = states[0].data.residuals;
    let changes = 0;
    let longest = 1;
    let run = 1;
    for (let t = 1; t < e.length; t++) {
      if (Math.sign(e[t]) === Math.sign(e[t - 1])) run++;
      else {
        changes++;
        run = 1;
      }
      longest = Math.max(longest, run);
    }
    const text = richToPlain(resolveText(lesson.steps[idx('reszty')].what, states[idx('reszty') + 1], env));
    expect(text).toContain(`tylko ${changes} razy na 39 przejść`);
    expect(text).toContain(`trwa ${longest} minut`);
    expect(text).toContain('ok. 19,5');
  });

  it('odczyt z tablicy: strefy i brzegi', () => {
    expect(zoneOf(0.607)).toBe('dodatnia');
    expect(zoneOf(1.441)).toBe('dodatnia');
    expect(zoneOf(1.49)).toBe('niewiadomo');
    expect(zoneOf(1.544)).toBe('niewiadomo');
    expect(zoneOf(2)).toBe('brak');
    expect(zoneOf(2.5)).toBe('niewiadomo');
    expect(zoneOf(2.6)).toBe('naprzemiennosc');
  });

  it('karta testu wypełnia się krok po kroku; świat bez efektu od kroku „tablica”', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const last = (views[views.length - 1].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    expect(last).toContain('DW = 0,607');
    expect(last).toContain('p ≈ 0,00001');
    expect(last).toContain('1,76 raza za wąski');
    const sw = idx('tablica') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('symulacja (przebieg domyślny, ziarna 1 i 2): wartości wokół 2, nasze DW poza zasięgiem tasowań', () => {
    for (const seed of [DEFAULT, 2]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      const mean = sim.values.reduce((a, b) => a + b, 0) / sim.values.length;
      expect(mean).toBeGreaterThan(1.9);
      expect(mean).toBeLessThan(2.1);
      expect(Math.min(...sim.values)).toBeGreaterThan(0.45);
      expect(Math.max(...sim.values)).toBeLessThan(3.6);
      expect(sim.extreme).toBeLessThanOrEqual(3);
      expect(sim.pValue).toBeLessThan(0.0005);
    }
  });
});

describe('8.G3: predykcja i skutek', () => {
  const p = lesson.steps[idx('dw')].predict as PredictTask;

  it('predykcja: ok. 2 trafione, typowa pomyłka „zero” zawsze daleko, brzegi', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('dw') + 1];
      expect(p.reveal(2, s, env).verdict).toBe('trafione');
      expect(p.reveal(1.85, s, env).verdict).toBe('trafione');
      expect(p.reveal(0, s, env).verdict).toBe('daleko');
      expect(p.reveal(0.4, s, env).verdict).toBe('daleko');
    }
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[idx('dw') + 1];
    expect(p.reveal(1.5, s, env).verdict).toBe('blisko');
    expect(p.reveal(0, s, env).comment).toContain('najsilniejszą pamięć dodatnią');
    expect(gradePredict(p, 2, s, env).truthText).toBe('ok. 2');
  });

  it('skutek: 3 000 światów, ziarno 29 daje liczby specyfikacji; inne ziarna w pobliżu', () => {
    const s = runWorlds(WORLD, new Rng(29), SKUTEK_WORLDS);
    expect(s.spread.toFixed(3)).toBe('0.059');
    expect(s.naive.toFixed(3)).toBe('0.034');
    expect(s.factor.toFixed(2)).toBe('1.76');
    for (const seed of [1, 2, 3]) {
      const w = runWorlds(WORLD, new Rng(seed), SKUTEK_WORLDS);
      expect(w.factor).toBeGreaterThan(1.65);
      expect(w.factor).toBeLessThan(1.9);
      expect(w.naive).toBeGreaterThan(0.032);
      expect(w.naive).toBeLessThan(0.036);
    }
  });
});

describe('8.G3: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const params of [{}, { n: 10 }, { n: 160 }, { phiX: 0 }, { phiX: 0.95, phiE: 0.95 }, { slope: 0 }, { slope: 0.4 }] as Array<Record<string, number>>) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), ...params });
      const st = sb.init(env);
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params)), JSON.stringify(params)).toEqual([]);
    }
    const env0 = makeEnv(DEFAULT, defaultParams(sb.params));
    let st = sb.init(env0);
    const gen = sb.actions![0].run(st, env0);
    for (let r = gen.next(); ; r = gen.next()) {
      if (r.done) {
        st = r.value;
        break;
      }
    }
    expect(labelProblems(sb.view(st, env0), AREA.piaskownica.W, AREA.piaskownica.H, 'po akcji')).toEqual([]);
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      const variants = trap.id === '8.G3-t1' ? [{ kolejnosc: 'minuty' }, { kolejnosc: 'gracze' }, { kolejnosc: 'losowo' }] : [{ kopia: 0 }, { kopia: 1.2 }, { kopia: 2 }];
      for (const v of variants) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(v)}`), `${trap.id} ${JSON.stringify(v)}`).toEqual([]);
      }
    }
  });

  it('sceny zadań (manipulacja) mieszczą się w kadrze zadań', () => {
    const t = task<ManipulationTask>('8.G3-z3');
    for (const v of INTERVALS) {
      const env = makeEnv(DEFAULT, { krok: v });
      expect(labelProblems(t.demo.view(t.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `krok ${v}`)).toEqual([]);
    }
  });
});

describe('8.G3: zadania', () => {
  it('zadanie 1: DW = 0,511, pomyłki 1,96 / 1,06 / −0,53 liczone z tych samych stałych', () => {
    const t = task<NumericTask>('8.G3-z1');
    expect(t.answer).toBeCloseTo(0.96 / 1.88, 9);
    expect(t.answerText).toBe('0,511');
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([1.96, 1.06, -0.53]);
    expect(gradeTask(t, '0,511').correct).toBe(true);
    expect(gradeTask(t, '0,51').correct).toBe(true);
    expect(gradeTask(t, '1,96').correct).toBe(false);
    expect(gradeTask(t, '0,78').correct).toBe(false);
    const sol = t.solution.map((x) => richToPlain(x)).join(' ');
    expect(sol).toContain('0,09 + 0,25 + 0,49 + 0,09 + 0,04 = 0,96');
    expect(sol).toContain('0,25 + 0,64 + 0,09 + 0,16 + 0,49 + 0,25 = 1,88');
    expect(richToPlain(t.explanation)).toContain('0,78');
    expect(expectArithmetic(sol, 'rozwiązanie z1')).toBeGreaterThanOrEqual(3);
  });

  it('niskie DW zwęża przedział nachylenia tylko razem z pamięcią cechy (zadanie 2, kroki, piaskownica)', () => {
    const t = task<Extract<Task, { kind: 'znajdz-blad' }>>('8.G3-z2');
    expect(t.segments[0].why).not.toContain('oznacza, że przedział jest za wąski');
    expect(t.segments[0].why).toContain('nie można ufać');
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const why = richToPlain(resolveText(lesson.steps[idx('skutek')].why, states[idx('skutek') + 1], env));
    expect(why).toContain('(1 + 0,8 × 0,7) / (1 − 0,8 × 0,7) = 3,55 raza'); // 1,56 / 0,44
    expect(richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env))).toContain('im silniejsza pamięć obu');
    const sb = lesson.sandbox;
    const approx = (params: Record<string, number>): { text: string; value: number } => {
      const e = makeEnv(DEFAULT, { ...defaultParams(sb.params), ...params });
      const r = sb.readouts!(sb.init(e), e).find((x) => x.label.startsWith('mnożnik z przybliżenia'))!;
      return { text: r.text, value: r.value! };
    };
    expect(approx({}).value).toBeCloseTo(Math.sqrt(1.56 / 0.44), 6);
    const zero = approx({ phiX: 0 });
    expect(zero.value).toBe(1);
    expect(zero.text).toContain('bez pamięci graczy niskie DW nie zwęża przedziału');
  });

  it('zadanie 2: błędne są zdania 1 i 3, podpowiedź 2 wskazuje najwyżej jedno', () => {
    const t = task<Extract<Task, { kind: 'znajdz-blad' }>>('8.G3-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
    expect(richToPlain(t.segments[0].text)).toContain('DW wyszło 0,607');
    expect(richToPlain(t.segments[2].text)).toContain('co 10 sekund');
    expect(richToPlain(t.segments[2].text)).toContain('6 razy więcej');
  });

  it('zadanie 3: odpowiedź „co 2 minuty” na kilku ziarnach, odsetki bliskie wartościom offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.G3-z3');
    for (const seed of [1, 2, 3, 12345]) {
      const verdicts = INTERVALS.map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), krok: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const rate = (v: number): number => {
      const env = makeEnv(DEFAULT, { krok: v });
      return t.demo.readouts!(t.demo.init(env), env)[0].value!;
    };
    expect(rate(10)).toBeGreaterThan(0.04);
    expect(rate(10)).toBeLessThan(0.08);
    expect(rate(5)).toBeGreaterThan(0.09);
    expect(rate(5)).toBeLessThan(0.15);
    expect(rate(2)).toBeGreaterThan(0.25);
    expect(rate(2)).toBeLessThan(0.33);
    expect(rate(0.5)).toBeGreaterThan(0.55);
    // mediana DW (druga pozycja odczytów od końca): maleje z gęstością zapisu
    const med = INTERVALS.map((v) => {
      const env = makeEnv(DEFAULT, { krok: v });
      return Number(t.demo.readouts!(t.demo.init(env), env).find((r) => r.label === 'mediana DW reszt')!.value);
    });
    for (let i = 1; i < med.length; i++) expect(med[i]).toBeLessThan(med[i - 1]);
    expect(med[0]).toBeGreaterThan(1.7);
    expect(med[0]).toBeLessThan(1.9);
    expect(med[4]).toBeGreaterThan(0.15);
    expect(med[4]).toBeLessThan(0.27);
  });

  it('pułapki: kusząca myśl w cudzysłowie; wstęp piaskownicy wskazuje pamięć szumu', () => {
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    expect(String(lesson.sandbox.intro)).toContain('Zmniejsz pamięć szumu do zera');
  });

  it('zadanie 4: DW = 1,49 leży między granicami — „nie rozstrzyga”', () => {
    const t = task<ChoiceTask>('8.G3-z4');
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['nierozstrzyga']);
    expect(gradeTask(t, ['nierozstrzyga']).correct).toBe(true);
    expect(gradeTask(t, ['brak']).correct).toBe(false);
    expect(richToPlain(t.prompt)).toContain('DW = 1,49');
    expect(richToPlain(t.options[2].why)).toContain('0,32');
  });
});

describe('8.G3: pułapki, piaskownica i ściąga', () => {
  it('pułapka 1: DW na resztach posortowanych po liczbie graczy ok. 1,51, po tasowaniu wokół 2 (ziarna 1–20)', () => {
    const trap = lesson.traps[0];
    const demo = trap.demo!;
    expect(trap.claim).toContain('1,512');
    expect(trap.watch).toContain('0,607');
    const dwOfState = (params: Record<string, string>, seed: number): number => {
      const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
      return Number(demo.readouts!(demo.init(env), env).find((r) => r.label.startsWith('statystyka DW'))!.value);
    };
    expect(dwOfState({ kolejnosc: 'minuty' }, DEFAULT)).toBeCloseTo(REF.dw, 9);
    expect(dwOfState({ kolejnosc: 'gracze' }, DEFAULT)).toBeCloseTo(1.511588325098917, 9);
    const all: number[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const v = dwOfState({ kolejnosc: 'losowo' }, seed);
      all.push(v);
      expect(v, `ziarno ${seed}`).toBeGreaterThan(1.1);
      expect(v, `ziarno ${seed}`).toBeLessThan(3);
    }
    const mean = all.reduce((a, b) => a + b, 0) / all.length;
    expect(mean).toBeGreaterThan(1.8);
    expect(mean).toBeLessThan(2.2);
  });

  it('pułapka 2: mediany z 2 000 szeregów zgadzają się z opisem na kilku ziarnach; bez kopii alarmów ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const med = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    for (const seed of [1, 2, 3]) {
      const rng = new Rng(seed, 5);
      const dw: number[] = [];
      const a7: number[] = [];
      let alarms = 0;
      for (let i = 0; i < SUN_SERIES; i++) {
        const st = sundayStats(sundaySeries(rng, 1.2));
        dw.push(st.dw);
        a7.push(st.acf7);
        if (st.lbP < 0.05) alarms++;
      }
      expect(Math.abs(med(dw) - SUN_DW_CLAIM), `DW, ziarno ${seed}`).toBeLessThan(0.06);
      expect(Math.abs(med(a7) - SUN_ACF7_CLAIM), `acf7, ziarno ${seed}`).toBeLessThan(0.05);
      expect(alarms / SUN_SERIES, `Ljung–Box, ziarno ${seed}`).toBeGreaterThan(SUN_LB_CLAIM);
    }
    const rng = new Rng(7, 5);
    let alarms = 0;
    for (let i = 0; i < 1000; i++) if (sundayStats(sundaySeries(rng, 0)).lbP < 0.05) alarms++;
    expect(alarms / 1000).toBeLessThan(0.09);
    expect(alarms / 1000).toBeGreaterThan(0.02);
  });

  it('piaskownica: domyślnie 40 minut z odczytem z tablicy; przy innej liczbie punktów tylko przybliżone p', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const labels = sb.readouts!(sb.init(env), env).map((r) => r.label);
    expect(labels).toContain('odczyt z tablicy');
    const env2 = makeEnv(DEFAULT, { ...defaultParams(sb.params), n: 80 });
    const labels2 = sb.readouts!(sb.init(env2), env2).map((r) => r.label);
    expect(labels2).not.toContain('odczyt z tablicy');
    expect(labels2.some((l) => l.includes('przybliżona'))).toBe(true);
    expect(sb.intro).toContain('nowy świat');
  });

  it('piaskownica: bez pamięci DW wraca w okolice 2, z pamięcią spada (średnio z ziaren 1–20)', () => {
    const sb = lesson.sandbox;
    const dwAt = (phi: number, seed: number): number => {
      const env = makeEnv(seed, { ...defaultParams(sb.params), phiX: phi, phiE: phi });
      return Number(sb.readouts!(sb.init(env), env).find((r) => r.label === 'statystyka DW')!.value);
    };
    let none = 0;
    let strong = 0;
    for (let seed = 1; seed <= 20; seed++) {
      none += dwAt(0, seed) / 20;
      strong += dwAt(0.9, seed) / 20;
    }
    expect(none).toBeGreaterThan(1.8);
    expect(none).toBeLessThan(2.2);
    expect(strong).toBeLessThan(0.7);
  });

  it('ściąga: bez C#, Python z danymi i wynikiem, SQL z tabelą klatek, odnośniki istnieją', () => {
    const sheet = lesson.sheet;
    const json = JSON.stringify(sheet);
    expect(json).not.toMatch(/csharp|C#/);
    const py = sheet.python.map((s) => s.code).join('\n');
    expect(py).toContain('stats.linregress');
    expect(py).toContain('np.sum(np.diff(e) ** 2) / np.sum(e ** 2)');
    expect(sheet.python[0].note).toContain('`0.239 0.607`');
    expect(sheet.sql[0].code).toContain('`projekt.stacja.klatki`');
    expect(sheet.sql[0].code).toContain('LAG(e)');
    expect(sheet.words.map((w) => w.name)).toEqual(expect.arrayContaining(['reszta', 'DW', 'odczyt z tablicy', 'założenia', 'odpowiednik symulacyjny']));
  });

  it('odnośniki [[…]] trafiają w słownik, a „statystyka Durbina–Watsona” należy do 8.G3', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    texts.push(p().prompt, p().explanation);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(findTerm('statystyka Durbina–Watsona')?.lessons).toContain('8.G3');
  });
});

function p(): PredictTask {
  return lesson.steps.find((s) => s.id === 'dw')!.predict as PredictTask;
}
