import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CLOUD, PREDICT_LAYERS, layersVerdict, type State } from '../../src/lessons/4.5/lesson';
import { B_EDGE_AZ, EDGE_AZ, RANDU_LAT, SPACING_M, sondesInSphere } from '../../src/lessons/4.5/model';
import { NAIVE_GAP, Z3_ANSWER, gapVerdict } from '../../src/lessons/4.5/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_CLOUD]: 'obrot', [PREDICT_LAYERS]: 15 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const M = 2 ** 31;

/** RANDU od ziarna 1 liczony niezależnie (BigInt). */
function randu(n: number): number[] {
  const out = [1n];
  while (out.length < n) out.push((65539n * out[out.length - 1]) % 2147483648n);
  return out.map(Number);
}
/** Odchylenie kierunku (azymut od +z do +x, elewacja) od płaszczyzn o normalnej w układzie sceny (x, y, z). */
function dev(az: number, el: number, n: [number, number, number]): number {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  const d = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  return (Math.asin(Math.abs(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / Math.hypot(...n)) * 180) / Math.PI;
}

describe('liczby lekcji przeliczone inną drogą', () => {
  it('ciąg RANDU, zależność i 15 płaszczyzn na 3 000 trójkach', () => {
    const xs = randu(3002);
    expect(xs.slice(0, 7)).toEqual([1, 65539, 393225, 1769499, 7077969, 26542323, 95552217]);
    const ks = new Set<number>();
    for (let i = 0; i + 2 < xs.length; i++) {
      expect(((9 * xs[i] - 6 * xs[i + 1] + xs[i + 2]) % M + M) % M).toBe(0);
      ks.add((9 * xs[i] - 6 * xs[i + 1] + xs[i + 2]) / M);
    }
    expect([...ks].sort((a, b) => a - b)).toEqual([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(RANDU_LAT.h).toEqual([9, -6, 1]);
    expect(RANDU_LAT.planes).toBe(15);
    expect(SPACING_M).toBeCloseTo(6 / Math.sqrt(118), 12);
    expect(EDGE_AZ).toBeCloseTo((Math.atan2(2, 3) * 180) / Math.PI, 9);
    expect(B_EDGE_AZ).toBeCloseTo((Math.atan2(2, -3) * 180) / Math.PI, 9);
  });
  it('kula testowa pusta przy 3 000 i 300 000 sondach', () => {
    expect(sondesInSphere(3000)).toBe(0);
    expect(sondesInSphere(300_000)).toBe(0);
  });
  it('wzory kroków: wynik z pokazanych składników (ziarna 1, 2, 12345)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(5);
    }
  });
  it('teksty kroków: liczby z rachunku', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/ /g, ' ');
    expect(text('randu')).toContain('1, 65 539, 393 225 i 1 769 499');
    expect(text('dlaczego')).toContain('26 542 323');
    expect(text('dlaczego')).toContain('15 liczb od −5 do 9');
    expect(text('sondy')).toContain('0,55 m');
    expect(text('sondy')).toContain('W kuli jest 0 z 3 000 sond i 0 z 300 000 sond');
    expect(text('plaszczyzny')).toContain('składa się w 15 kresek');
    expect(text('odpowiedz')).toContain('ok. 764, co ok. 1 cm');
  });
  it('PCG w kroku 7 zależy od ziarna, RANDU nie', () => {
    const a = runSteps(lesson, 1).states, b = runSteps(lesson, 2).states;
    expect(a[idx('pcg') + 1].pcg).not.toEqual(b[idx('pcg') + 1].pcg);
    expect(a[idx('sondy') + 1]).toEqual(b[idx('sondy') + 1]);
  });
});

describe('predykcje', () => {
  it('ile warstw: 15 trafione, nazwane pomyłki daleko', () => {
    expect(layersVerdict(15)).toBe('trafione');
    expect(layersVerdict(13)).toBe('blisko');
    for (const g of [1, 30, 40, 60, 100]) expect(layersVerdict(g)).toBe('daleko');
    const p = lesson.steps[idx('chmura')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT);
    expect(p.reveal('nie', states[idx('chmura') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('obrot', states[idx('chmura') + 1], env).verdict).toBe('trafione');
  });
  it('odstęp płaszczyzn: 0,50–0,60 trafione, 6 / 15 = 0,4 zawsze daleko', () => {
    expect(NAIVE_GAP).toBeCloseTo(0.4, 12);
    for (const g of [0.5, 0.55, 0.6]) expect(gapVerdict(g)).toBe('trafione');
    for (const g of [0.35, 0.45, 0.65, 0.75]) expect(gapVerdict(g)).toBe('blisko');
    for (const g of [0.4, 0.3, 0.8, 1, 2]) expect(gapVerdict(g)).toBe('daleko');
  });
});

describe('zadania', () => {
  it('liczbowe: klucz, zapis ze spacjami, pomyłki', () => {
    const z3 = task('4.5-z3') as NumericTask;
    expect(z3.answer).toBe(1146624417);
    expect(Z3_ANSWER).toBe(randu(9)[8]);
    expect(gradeTask(z3, '1 146 624 417').correct).toBe(true);
    for (const w of ['2006594370', '1146624416', '2866564323', '-1146624417']) expect(gradeTask(z3, w).correct).toBe(false);
  });
  it('manipulacja RANDU: zalicza dokładnie kierunki do 1° (siatka kątów)', () => {
    const z1 = task('4.5-z1') as ManipulationTask;
    const ok: string[] = [];
    for (const el of [-1, -0.5, 0, 0.5, 1, 25]) {
      for (let az = 0; az < 360; az += 0.5) {
        const env = makeEnv(DEFAULT, { az, el });
        const pass = z1.check(z1.demo.init(env), env).ok;
        expect(pass, `az ${az}, el ${el}`).toBe(Math.round(dev(az, el, [9, 1, -6]) * 10) / 10 <= 1);
        if (pass && el === 0) ok.push(String(az));
      }
    }
    expect(ok).toContain('33.5');
    expect(ok).toContain('213.5');
    expect(ok).not.toContain('120');
  });
  it('manipulacja A/B/C: zalicza tylko B z werdyktem B; A i C nigdy', () => {
    const z2 = task('4.5-z2') as ManipulationTask;
    for (const gen of ['A', 'B', 'C']) {
      for (const az of [33.5, 146.5, 326.5]) {
        for (const werdykt of ['-', 'A', 'B', 'C']) {
          const env = makeEnv(DEFAULT, { gen, az, el: 0, werdykt });
          expect(z2.check(z2.demo.init(env), env).ok).toBe(gen === 'B' && werdykt === 'B' && az !== 33.5);
        }
      }
    }
  });
});

describe('sceny', () => {
  it('podpisy w kadrze: kroki (3 ziarna) i przy kilku kątach kamery', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const [az, el] of [[0, 0], [90, 30], [146.5, 0], [213.5, 0], [300, -20]]) {
      const views = runSteps(lesson, DEFAULT, { az, el }).views;   // suwaki kamery działają tylko w krokach 4 i 7
      for (const i of [idx('plaszczyzny') + 1, idx('pcg') + 1]) expect(labelProblems(views[i], AREA.kroki.W, AREA.kroki.H, `${az}/${el}/${i}`)).toEqual([]);
    }
  });
  it('podpisy: piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox as Demo<any>;
    for (const gen of ['randu', 'b', 'minstd', 'pcg', 'own']) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), gen });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, gen)).toEqual([]);
    }
    for (const t of lesson.traps) {
      const d = t.demo as Demo<any>;
      const variants = d.params[0].options!.map((o) => o.value);
      for (const v of variants) for (const flag of [false, true]) {
        const env = makeEnv(DEFAULT, { [d.params[0].id]: v, wzdluz: flag });
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
      }
    }
    for (const t of lesson.tasks) {
      const d = (t as { demo?: Demo<any> }).demo;
      if (!d) continue;
      for (const key of ['correct', 'wrong'] as const) {
        const params = t.kind === 'manipulacja' ? (t as ManipulationTask).samples[key] : {};
        const env = makeEnv(DEFAULT, { ...Object.fromEntries(d.params.map((p) => [p.id, p.default])), ...params });
        expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id}/${key}`)).toEqual([]);
      }
    }
  });
  it('piaskownica: przycisk ustawia kamerę wzdłuż płaszczyzn i rysuje 15 obwodów', () => {
    const sb = lesson.sandbox as Demo<any>;
    const env = makeEnv(DEFAULT, Object.fromEntries(sb.params.map((p) => [p.id, p.default])));
    const gen = sb.actions![0].run(sb.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const v = sb.view(r.value, env);
    const planes = v.actors.find((a) => a.id === 'plaszczyzny');
    expect(planes && planes.kind === 'lines' ? planes.series.length : 0).toBe(15);
    const ro = sb.readouts!(r.value, env).map((x) => `${x.label}: ${x.text}`.replace(/ /g, ' '));
    expect(ro).toContain('liczba płaszczyzn: 15');
    expect(ro).toContain('trójki spełniające zależność: 100,0%');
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
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  const found: string[] = [];
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) {
    expect(findTerm(m[1]), m[1]).toBeDefined();
    found.push(m[1]);
  }
  expect(found).toContain('struktura kratowa');
  expect(found).toContain('randu');
});

describe('4.5: poprawki po recenzji', () => {
  const sp = (t: string): string => t.replace(/[\u00a0\u202f]/g, ' ');
  const stepWhat = (id: string): string => {
    const i = lesson.steps.findIndex((s) => s.id === id);
    const { states, env } = runSteps(lesson, DEFAULT);
    return sp(richToPlain(resolveText(lesson.steps[i].what, states[i + 1] as State, env)));
  };

  it('krok 5: wyprowadzenie ma ogniwo „trzecia = 6 × druga − 9 × pierwsza” i powód „ściśle”', () => {
    const w = stepWhat('dlaczego');
    expect(w).toContain('Trzecia liczba to pierwsza pomnożona dwa razy przez 65 539');
    expect(w).toContain('= 6 × druga − 9 × pierwsza (modulo 2 147 483 648)');
    expect(w).toContain('nigdy nie jest równa 1');
    expect((65539 * 65539) % 2147483648).toBe(6 * 65539 - 9);
  });

  it('krok 1 bez powtórzonej nazwy „(RANDU)”; zadanie 1 bez „stożka” i tezy historycznej', () => {
    expect(stepWhat('randu')).not.toContain('(RANDU)');
    const all = lesson.tasks.map((t) => richToPlain(t.explanation ?? ''));
    expect(all.join(' ')).not.toMatch(/stożek|uchodziła/);
  });

  it('zadanie 4, podpowiedź 2: −6 i 10 nie wypadają', () => {
    const t = lesson.tasks.find((x) => (x.hints ?? []).some((h) => richToPlain(h).includes('przy liczbach 0, 1, 0')))!;
    expect(sp(richToPlain(t.hints![1]))).toContain('same −6 i 10 nie wypadają');
  });
});
