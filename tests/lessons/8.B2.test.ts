/**
 * Lekcja 8.B2 „Test bootstrapowy (dwie grupy)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Kotwice offline (numpy, docs/specs/8.B2.md i przeliczenie autora): typowe szerokości 4,6 / 3,3 ms, pokrycie 96% / 94%,
 * moc 33% / 54%; zadanie stałe 1: −3,0; zadanie stałe 3: pokrycie ok. 87% (5 sesji), 91–92% (10), 92–94% (20, 40).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_WIDTH } from '../../src/lessons/8.B2/lesson';
import { STREAM_SMALL, smallSampleCoverage } from '../../src/lessons/8.B2/model';
import { generateBeforeAfter, groupFrameMs } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const sortedMedian = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const pctLinear = (sorted: number[], p: number): number => {
  const pos = ((sorted.length - 1) * p) / 100;
  const lo = Math.floor(pos);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (pos - lo);
};

describe('8.B2: dane i rachunek', () => {
  it('dane = 80 sesji z 7.1; bootstrap przeliczony inną drogą (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const d = states[0].data;
      const raw = generateBeforeAfter({}, makeEnv(seed, {}).rng(1));
      expect(d.before).toEqual(Array.from(groupFrameMs(raw, 0)));
      expect(d.after).toEqual(Array.from(groupFrameMs(raw, 1)));
      // pierwsze 200 losowań: osobno w grupach, najpierw „przed”, potem „po”
      const rng = makeEnv(seed, {}).rng(3);
      for (let r = 0; r < 200; r++) {
        const a = d.before.map(() => d.before[rng.int(0, d.before.length - 1)]);
        const b = d.after.map(() => d.after[rng.int(0, d.after.length - 1)]);
        expect(d.bootMedian[r]).toBeCloseTo(sortedMedian(b) - sortedMedian(a), 12);
        expect(d.bootMean[r]).toBeCloseTo(b.reduce((x, y) => x + y, 0) / b.length - a.reduce((x, y) => x + y, 0) / a.length, 12);
      }
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(sortedMedian(d.after) - sortedMedian(d.before), 12);
      const s = Array.from(d.bootMedian).sort((x, y) => x - y);
      expect(r.ci!.lower).toBeCloseTo(pctLinear(s, 2.5), 12);
      expect(r.ci!.upper).toBeCloseTo(pctLinear(s, 97.5), 12);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        const where = `ziarno ${seed}, ${step.id}`;
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), where);
        for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(line(f), `${where}, wzór`);
      });
      expect(found).toBeGreaterThan(8);
    }
  });

  it('przebieg domyślny (ziarno 7.1): liczby z 7.1, mediana z zerem w przedziale, średnia bez zera', () => {
    const { env, states } = runSteps(lesson, DEFAULT);
    const r = states[0].result;
    const d = states[0].data;
    expect(DEFAULT).toBe(2148);
    const meanDiff = d.after.reduce((a, b) => a + b, 0) / d.after.length - d.before.reduce((a, b) => a + b, 0) / d.before.length;
    expect(meanDiff).toBeCloseTo(-1.81, 2);
    expect(d.pPermMean).toBeGreaterThan(0.02);
    expect(d.pPermMean).toBeLessThan(0.06);
    expect(Math.abs(d.pShiftMean - d.pPermMean)).toBeLessThan(0.02); // „dla średnich ok. to samo co permutacja”
    expect(r.ci!.lower).toBeLessThan(0);
    expect(r.ci!.upper).toBeGreaterThan(0);
    const step = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(step('dane')).toContain('= −1,01 ms.');
    expect(step('przedzial')).toContain('od −2,62 ms do 0,61 ms');
    expect(step('test-z-przedzialu')).toContain('nie wykluczamy');
    expect(step('odpowiedz')).toContain('Średnia wykazuje zmianę, mediana nie');
    // w tym losowaniu przedział median wyszedł węższy niż średnich — tekst kroku 3 musi to powiedzieć
    expect(richToPlain(resolveText(lesson.steps[idx('rozklad')].why, states[idx('rozklad') + 1], env))).toContain('Tu mediana wyszła tańsza');
    // bootstrap z przesunięciem dla median: p z symulacji w kroku 6 = p w piaskownicy (ten sam strumień)
    const sim = states[idx('przesuniecie') + 1].sim!;
    expect(sim.pValue).toBeGreaterThan(0.1);
    const sbEnv = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const sb = lesson.sandbox.init(sbEnv) as { lower: number; upper: number; pShift: number };
    expect(sb.lower).toBeCloseTo(r.ci!.lower, 12);
    expect(sb.upper).toBeCloseTo(r.ci!.upper, 12);
    expect(sb.pShift).toBeCloseTo(sim.pValue, 12);
  });

  it('teksty zależne od losowania: wybór wariantu zgodny z liczbami (ziarna 1–12)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { env, states } = runSteps(lesson, seed);
      const r = states[0].result;
      const round2 = (x: number): number => Number(x.toFixed(2));
      const zero = round2(r.ci!.lower) <= 0 && 0 <= round2(r.ci!.upper); // decyzja z pokazanych końców
      const txt = richToPlain(resolveText(lesson.steps[idx('test-z-przedzialu')].what, states[idx('test-z-przedzialu') + 1], env));
      expect(txt.includes('nie wykluczamy'), `ziarno ${seed}`).toBe(zero);
    }
  });
});

describe('8.B2: predykcja i zadania', () => {
  it('predykcja: „szerszy” trafione, „węższy” zawsze daleko (ziarna 1–6)', () => {
    const p = lesson.steps[idx('rozklad')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_WIDTH);
    for (let seed = 1; seed <= 6; seed++) {
      const { env, states } = runSteps(lesson, seed);
      const s = states[idx('rozklad') + 1];
      expect(gradePredict(p, 'szerszy', s, env).verdictKind).toBe('trafione');
      expect(gradePredict(p, 'wezszy', s, env).verdictKind).toBe('daleko');
    }
  });

  it('zadanie stałe 1: klucz −3,0, pomyłki odrzucone', () => {
    const z1 = task('8.B2-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(-3.0, 9);
    expect(gradeTask(z1, '−3').correct).toBe(true);
    expect(gradeTask(z1, '-3,0 ms').correct).toBe(true);
    for (const wrong of ['-2,2', '3', '-4,5']) expect(gradeTask(z1, wrong).correct).toBe(false);
  });

  it('zadanie stałe 3: odpowiedź 10 sesji na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 1, 2, 3]) {
      const rates = smallSampleCoverage(makeEnv(seed, {}).rng(STREAM_SMALL));
      expect(rates[0], `ziarno ${seed}`).toBeLessThan(0.89);
      for (const r of rates.slice(1)) expect(r, `ziarno ${seed}`).toBeGreaterThan(0.905);
    }
    const z4 = task('8.B2-z4') as ManipulationTask;
    for (const [n, ok] of [[5, false], [10, true], [20, false], [40, false]] as const) {
      const env = makeEnv(DEFAULT, { n });
      expect(gradeManipulation(z4, z4.demo.init(env), env).ok, `n = ${n}`).toBe(ok);
    }
  });
});

describe('8.B2: pułapki', () => {
  it('pułapka 1: losowanie z puli centruje „przedział” przy zerze przy każdym efekcie', () => {
    const demo = lesson.traps[0].demo!;
    for (const efekt of [-4, -1.8, 2]) {
      const pooled = demo.init(makeEnv(DEFAULT, { efekt, pula: true })) as { lower: number; upper: number };
      expect(Math.abs((pooled.lower + pooled.upper) / 2)).toBeLessThan(0.8);
      expect(pooled.lower).toBeLessThan(0);
      expect(pooled.upper).toBeGreaterThan(0);
    }
    const honest = demo.init(makeEnv(DEFAULT, { efekt: -4, pula: false })) as { upper: number };
    expect(honest.upper).toBeLessThan(0);
  });

  it('pułapka 2: błąd standardowy z klatek kilka razy za mały', () => {
    const s = lesson.traps[1].demo!.init(makeEnv(DEFAULT, { klatki: false })) as { seSessions: number; seFrames: number };
    expect(s.seSessions / s.seFrames).toBeGreaterThan(3.5);
    expect(s.seSessions).toBeGreaterThan(0.6);
    expect(s.seSessions).toBeLessThan(1.2);
  });
});

describe('8.B2: obraz', () => {
  it('układ karty: nic pod nakładką (obie wersje histogramu)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, { miara: 'median' }))).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, { miara: 'mean' }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, zadanie 4', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sbBase = defaultParams(lesson.sandbox.params);
    const extras: Array<Record<string, number | boolean | string>> = [{}, { n: 5 }, { n: 200 }, { miara: 'p90', n: 5 }, { klatki: true, probki: 50 }, { efekt: -4, rozrzut: 3 }];
    for (const extra of extras) {
      const env = makeEnv(DEFAULT, { ...sbBase, ...extra });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(extra))).toEqual([]);
    }
    const trapSettings: Array<Array<Record<string, unknown>>> = [
      [{ pula: false }, { pula: true, efekt: -4 }, { pula: true, efekt: 2 }],
      [{ klatki: false }, { klatki: true }],
      [{ n: 5 }, { n: 40 }],
    ];
    lesson.traps.forEach((t, k) => {
      for (const p of trapSettings[k]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(t.demo!.params), ...p } as Record<string, number | boolean | string>);
        expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
      }
    });
    const z4 = task('8.B2-z4') as ManipulationTask;
    for (const n of [5, 40]) {
      const env = makeEnv(DEFAULT, { n });
      expect(labelProblems(z4.demo.view(z4.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z4 n=${n}`)).toEqual([]);
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    const p = lesson.steps[idx('rozklad')].predict!;
    texts.push(p.prompt, p.explanation);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.B2: poprawki po kontroli', () => {
  const at = (id: string, field: 'what' | 'why' = 'what'): string => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = lesson.steps.findIndex((s) => s.id === id);
    return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
  };
  it('predykcja pyta o przypadek typowy; prawda = typowe szerokości, losowanie w komentarzu', () => {
    const p = lesson.steps.find((s) => s.id === 'rozklad')!.predict as PredictTask;
    expect(p.prompt).toContain('byłby zwykle węższy, taki sam czy szerszy');
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = lesson.steps.findIndex((s) => s.id === 'rozklad');
    const r = p.reveal('szerszy', states[k], env);
    expect(r.truthText).toBe('typowo: mediany 4,6 ms, średnie 3,3 ms');
    expect(r.comment).toMatch(/W tych 80 sesjach (też wyszedł szerszy|wyszło odwrotnie)/);
  });
  it('„w przybliżeniu” zamiast „dokładnie”; przedział „najpewniej”; jedna nazwa angielska; bez „offline”', () => {
    expect(at('test-z-przedzialu', 'why')).toContain('zawiera w przybliżeniu te różnice');
    expect(at('test-z-przedzialu', 'why')).not.toContain('dokładnie');
    expect(at('przedzial', 'why')).toContain('prawdziwa różnica median leży najpewniej (przedział 95%)');
    expect(at('przesuniecie')).toContain('(shifted bootstrap)');
    expect(lesson.sheet.english.find((e) => e.pl === 'bootstrap z przesunięciem')!.en).toBe('shifted bootstrap');
    for (const id of ['rozklad', 'pokrycie', 'odpowiedz']) for (const f of ['what', 'why'] as const) expect(at(id, f)).not.toContain('offline');
  });
  it('miejsca percentyli z podstawieniem liczby losowań', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = lesson.steps.findIndex((s) => s.id === 'przedzial');
    const fs = lesson.steps[k].formulas!(states[k + 1], env).slice(0, 2);
    const texts = fs.map((f) => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`);
    expect(texts[0]).toMatch(/^1 \+ 9\s999 × 2,5 \/ 100 = 250,975$/);
    expect(fs[0].note).toMatch(/1 \+ \(10\s000 − 1\) × 2,5 \/ 100, czyli 1 \+ 249,975 = 250,975/);
    for (const t of texts) expectArithmetic(t, 'miejsca percentyli');
  });
  it('piaskownica i pułapka 1: różnica z danych z zaokrąglonych miar (−1,01 / −1,80 ms)', () => {
    const sb = lesson.sandbox;
    const get = (params: Record<string, string | number | boolean>): string => {
      const env = makeEnv(lesson.defaultSeed!, { ...defaultParams(sb.params), ...params });
      return sb.readouts!(sb.init(env), env).find((r) => r.label === 'różnica z danych')!.text;
    };
    expect(get({})).toMatch(/^−1,01 ms$/);
    expect(get({ miara: 'mean' })).toMatch(/^−1,80 ms$/);
    const t1 = lesson.traps[0].demo!;
    const e1 = makeEnv(lesson.defaultSeed!, defaultParams(t1.params));
    expect(t1.readouts!(t1.init(e1), e1).find((r) => r.label === 'różnica z danych')!.text).toMatch(/^−1,01 ms$/);
  });
  it('piaskownica: klatki przy 0 próbkach biorą 50 klatek na sesję i mówią to w odczycie', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(lesson.defaultSeed!, { ...defaultParams(sb.params), klatki: true });
    const ro = sb.readouts!(sb.init(env), env);
    expect(ro.find((r) => r.label === 'klatek na sesję')!.text).toBe('50 (przy 0 przyjęto 50)');
    const width = (e: ReturnType<typeof makeEnv>): number => { const s = sb.init(e); return s.upper - s.lower; };
    expect(width(env)).toBeLessThan(width(makeEnv(lesson.defaultSeed!, defaultParams(sb.params))));
  });
  it('zadanie 3: „też jest zgodna”, bez „równie”', () => {
    const z = lesson.tasks.find((t) => t.kind === 'znajdz-blad')!;
    const whys = (z as { segments: Array<{ why: string }> }).segments.map((s) => s.why).join(' ');
    expect(whys).toContain('więc duża poprawa też jest zgodna z danymi (zob. 7.12)');
    expect(whys).not.toContain('równie');
  });
});
