/**
 * Lekcja 7.1 „Czy po zmianie jest naprawdę inaczej?” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson z lessonHarness).
 *   2. Surowe dane stanu: sesje z generatora świata, etykiety tasowań, różnice z tasowań i bootstrap
 *      przeliczone od zera — zwykłymi pętlami, bez funkcji z src/lessons/7.1/model.ts.
 *   3. KAŻDA wartość we wzorach kroków, piaskownicy, pułapek i scen zadań przeliczona inną drogą.
 *   4. „Pokazane składniki dają pokazany wynik” na ziarnach 1–50.
 *   5. Przebieg domyślny (kryteria wyboru ziarna), liczby kontrolne z planu, zgodność ze scipy.
 *   6. Twierdzenia tekstów zależne od losu — na wielu ziarnach (fałszywe alarmy, moc, szerokość histogramu).
 *   7. Zadanie-manipulacja na wszystkich ustawieniach suwaka; animacje; słownik; ściąga; układ podpisów.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type {
  BlockItem,
  CameraSpec,
  Demo,
  FindErrorTask,
  FormulaTerm,
  LabelItem,
  LiveFormula,
  ManipulationTask,
  MethodTask,
  NumericTask,
  Params,
  PredictTask,
  Readout,
  SceneSpec,
  Vec3,
} from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_RANGE, measureBins, type State } from '../../src/lessons/7.1/lesson';
import { binCountsOf, binIndex, isExtremeBin } from '../../src/lessons/7.1/scene';
import { drawBefore, powerTable, type PowerState, type WidthState } from '../../src/lessons/7.1/tasks';
import { PERCENTILE } from '../../src/lessons/7.1/model';
import { percentile } from '../../src/stats/describe';
import { groupStatistic, permutationTest, shuffledLabels } from '../../src/stats/permutation';
import { Rng } from '../../src/stats/rng';
import { CONFOUND_PRESETS, DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter, withConfounds } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import fixtureJson from '../fixtures/lesson-7.1.json';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const N_PER = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
const SHUFFLES = 10_000;

function avg(a: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
}
function total(a: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s;
}
/** Percentyl jak numpy (interpolacja liniowa), przez sortowanie zwykłej tablicy. */
function pct(a: ArrayLike<number>, q: number): number {
  const s = Array.from(a).sort((x, y) => x - y);
  const pos = ((s.length - 1) * q) / 100;
  const lo = Math.floor(pos);
  return lo + 1 < s.length ? s[lo] + (s[lo + 1] - s[lo]) * (pos - lo) : s[lo];
}
const med = (a: ArrayLike<number>): number => pct(a, 50);
const measureFn = (m: string): ((a: ArrayLike<number>) => number) => (m === 'mean' ? avg : m === 'median' ? med : (a) => pct(a, 95));

/** Zaokrąglenie „szkolne” do d miejsc (jak na ekranie). */
const round = (x: number, d: number): number => {
  const s = Math.sign(x);
  return (s * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
};
const shown = (text: string): number => parseNumber(text)!;
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;

function terms(f: LiveFormula): FormulaTerm[] {
  return f.expr.filter((t): t is FormulaTerm => typeof t !== 'string');
}

function stepIndex(id: string): number {
  return lesson.steps.findIndex((s) => s.id === id) + 1;
}

/** Wartości grupy wg etykiet (0 = przed, 1 = po). */
const groupOf = (v: ArrayLike<number>, labels: ArrayLike<number>, g: number): number[] => Array.from(v).filter((_, i) => labels[i] === g);

/** Liczba pokazana na ekranie po zaokrągleniu do 2 miejsc. */
const r2 = (x: number): number => round(x, 2);
/** Średnia „z ekranu”: suma zaokrąglona do setnych, potem dzielenie i zaokrąglenie. */
const shownMeanOf = (a: ArrayLike<number>): number => r2(r2(total(a)) / a.length);
const shownMeasureOf = (a: ArrayLike<number>, m: string): number => (m === 'mean' ? shownMeanOf(a) : r2(measureFn(m)(a)));

/** Wylicza wartość wyrażenia wzoru z POKAZANYCH tekstów (nawiasy, +, −, ×, /, „100%”). */
function evalShown(f: LiveFormula): number {
  const toks = f.expr.map((t) => (typeof t === 'string' ? t.trim() : shown(t.text)));
  let i = 0;
  const atom = (): number => {
    const t = toks[i++];
    if (t === '(') {
      const v = sumExpr();
      i++; // ')'
      return v;
    }
    if (t === '100%') return 1;
    if (typeof t === 'number') return t;
    return shown(String(t));
  };
  const prodExpr = (): number => {
    let v = atom();
    while (toks[i] === '×' || toks[i] === '/') {
      const op = toks[i++];
      const w = atom();
      v = op === '×' ? v * w : v / w;
    }
    return v;
  };
  const sumExpr = (): number => {
    let v = prodExpr();
    while (toks[i] === '+' || toks[i] === '−') {
      const op = toks[i++];
      const w = prodExpr();
      v = op === '+' ? v + w : v - w;
    }
    return v;
  };
  return sumExpr();
}

/** Pokazany wynik zgadza się z rachunkiem na pokazanych składnikach (co do ostatniej cyfry wyniku). */
function expectShownConsistent(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  const text = f.result.text;
  const d = decimals(text);
  if (text.trim().endsWith('%')) {
    expect(round(v * 100, d), `${where}: ${f.result.label}`).toBeCloseTo(shown(text) * 100, 9);
  } else {
    expect(round(v, d), `${where}: ${f.result.label} (${text})`).toBeCloseTo(shown(text), 9);
  }
}

/** Liczba tasowań co najmniej tak skrajnych — zwykła pętla, tolerancja remisów jak w opisie testu. */
function countTwo(diffs: ArrayLike<number>, obs: number, tol: number): number {
  let c = 0;
  for (let i = 0; i < diffs.length; i++) if (Math.abs(diffs[i]) >= Math.abs(obs) - tol) c++;
  return c;
}

function readout(list: Readout[], label: RegExp): Readout {
  const r = list.find((x) => label.test(x.label));
  expect(r, `brak odczytu ${String(label)}`).toBeDefined();
  return r!;
}

// ───────────────────────────── surowe dane ─────────────────────────────

describe('lekcja 7.1: surowe dane stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: sesje z generatora świata, tasowania i bootstrap przeliczone od zera`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states } = runSteps(lesson, seed);
      const last = states[states.length - 1] as State;
      const data = generateBeforeAfter({}, new Rng(seed, 1));
      expect(Array.from(last.sessions.values)).toEqual(Array.from(data.frameMs));
      expect(last.sessions.values.length).toBe(2 * N_PER);
      expect(last.sessions.perGroup).toBe(N_PER);

      // etykiety: ten sam strumień co test; każde tasowanie to 40 i 40
      const rng = new Rng(seed, 2);
      const labels = Array.from({ length: 10 }, () => shuffledLabels(N_PER, N_PER, rng));
      const s3 = states[stepIndex('jedno')] as State;
      const s4 = states[stepIndex('dziesiec')] as State;
      expect(Array.from(s3.shuffles[0])).toEqual(Array.from(labels[0]));
      expect(s4.shuffles.map((l) => Array.from(l))).toEqual(labels.map((l) => Array.from(l)));
      for (const l of labels) expect(Array.from(l).filter((x) => x === 0).length).toBe(N_PER);

      // różnice z tasowań: pierwsze 10 to różnice z pokazanych przydziałów
      const s5 = states[stepIndex('tysiace')] as State;
      const v = last.sessions.values;
      expect(s5.test!.diffs.length).toBe(SHUFFLES);
      labels.forEach((l, k) => {
        const d = avg(groupOf(v, l, 1)) - avg(groupOf(v, l, 0));
        expect(s5.test!.diffs[k], `tasowanie ${k + 1}`).toBeCloseTo(d, 9);
      });
      const obs = avg(Array.from(v).slice(N_PER)) - avg(Array.from(v).slice(0, N_PER));
      expect(s5.test!.observed).toBeCloseTo(obs, 10);
      expect(s5.test!.extreme).toBe(countTwo(s5.test!.diffs, obs, s5.test!.tolerance));
      expect(s5.test!.tolerance).toBeLessThan(1e-10);

      // bootstrap: osobno w każdej grupie, ze zwracaniem, strumień 3
      const s9 = states[stepIndex('przedzial')] as State;
      const br = new Rng(seed, 3);
      const before = Array.from(v).slice(0, N_PER);
      const after = Array.from(v).slice(N_PER);
      const boot: number[] = [];
      for (let r = 0; r < 2000; r++) {
        const a = before.map(() => before[br.int(0, N_PER - 1)]);
        const b = after.map(() => after[br.int(0, N_PER - 1)]);
        boot.push(avg(b) - avg(a));
      }
      expect(Array.from(s9.boot!).map((x) => round(x, 9))).toEqual(boot.map((x) => round(x, 9)));

      // krok 10: domyślna miara to mediana; te same tasowania, inna miara
      const s10 = last;
      expect(s10.measureTest!.measure).toBe('median');
      const mObs = med(after) - med(before);
      expect(s10.measureTest!.observed).toBeCloseTo(mObs, 10);
      labels.slice(0, 5).forEach((l, k) => {
        expect(s10.measureTest!.diffs[k]).toBeCloseTo(med(groupOf(v, l, 1)) - med(groupOf(v, l, 0)), 9);
      });
      expect(s10.measureTest!.extreme).toBe(countTwo(s10.measureTest!.diffs, mObs, s10.measureTest!.tolerance));
    });
  }

  it('krok 10: przełącznik miary zmienia tylko miarę — tasowania zostają te same', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const m of ['mean', 'median', 'p95']) {
      const { states } = runSteps(lesson, DEFAULT, { measure: m });
      const s = states[states.length - 1] as State;
      const v = s.sessions.values;
      const labels = shuffledLabels(N_PER, N_PER, new Rng(DEFAULT, 2));
      const f = measureFn(m);
      expect(s.measureTest!.measure).toBe(m);
      expect(s.measureTest!.diffs[0]).toBeCloseTo(f(groupOf(v, labels, 1)) - f(groupOf(v, labels, 0)), 9);
      // kroki 1–9 nie zależą od przełącznika
      const ref = runSteps(lesson, DEFAULT).states;
      for (let k = 0; k < states.length - 1; k++) expect(states[k]).toEqual(ref[k]);
    }
  });
});

// ───────────────────────────── wzory kroków ─────────────────────────────

describe('lekcja 7.1: wzory kroków przeliczone niezależnie z surowych danych', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: każdy składnik i wynik każdego wzoru`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed);
      const F = (id: string): LiveFormula[] => lesson.steps[stepIndex(id) - 1].formulas!(states[stepIndex(id)], env);
      const s = states[states.length - 1] as State;
      const v = Array.from(s.sessions.values);
      const before = v.slice(0, N_PER);
      const after = v.slice(N_PER);

      // krok 1: średnie i różnica
      const [mb, ma, d] = F('dane');
      expect(terms(mb).map((t) => t.value)).toEqual([r2(total(before)), N_PER]);
      expect(mb.result.value).toBe(shownMeanOf(before));
      expect(terms(ma).map((t) => t.value)).toEqual([r2(total(after)), N_PER]);
      expect(ma.result.value).toBe(shownMeanOf(after));
      expect(terms(d).map((t) => t.value)).toEqual([shownMeanOf(after), shownMeanOf(before)]);
      expect(d.result.value).toBeCloseTo(shownMeanOf(after) - shownMeanOf(before), 9);

      // krok 2: 40 + 40 = 80
      const [cnt] = F('sceptyk');
      expect(terms(cnt).map((t) => t.value)).toEqual([N_PER, N_PER]);
      expect(cnt.result.value).toBe(2 * N_PER);

      // krok 3: różnica z pierwszego tasowania
      const l0 = s.shuffles[0];
      const [d1] = F('jedno');
      expect(terms(d1).map((t) => t.value)).toEqual([shownMeanOf(groupOf(v, l0, 1)), shownMeanOf(groupOf(v, l0, 0))]);

      // krok 4: rozstęp 10 różnic
      const ten = s.shuffles.map((l) => avg(groupOf(v, l, 1)) - avg(groupOf(v, l, 0)));
      const [rg] = F('dziesiec');
      expect(terms(rg).map((t) => t.value)).toEqual([r2(Math.max(...ten)), r2(Math.min(...ten))]);

      // krok 5: szerokość środkowych 95%
      const diffs = s.test!.diffs;
      const [wd] = F('tysiace');
      expect(terms(wd).map((t) => t.value)).toEqual([r2(pct(diffs, 97.5)), r2(pct(diffs, 2.5))]);

      // krok 6: wartość p
      const obs = avg(after) - avg(before);
      const extreme = countTwo(diffs, obs, s.test!.tolerance);
      const [pf] = F('p');
      expect(terms(pf).map((t) => t.value)).toEqual([extreme, SHUFFLES]);
      expect(pf.result.value).toBeCloseTo((extreme + 1) / (SHUFFLES + 1), 12);

      // krok 7: ogony
      let left = 0;
      let right = 0;
      let less = 0;
      for (const x of diffs) {
        if (x <= obs + s.test!.tolerance) less++;
        if (Math.abs(x) >= Math.abs(obs) - s.test!.tolerance) {
          if (x > 0) right++;
          else left++;
        }
      }
      const [one, two] = F('strony');
      expect(terms(one).map((t) => t.value)).toEqual(obs < 0 ? [less, SHUFFLES] : [terms(one)[0].value, SHUFFLES]);
      expect(terms(two).map((t) => t.value)).toEqual([left, right, SHUFFLES]);
      expect(left + right).toBe(extreme);

      // krok 8: p × 100%
      const [pp] = F('znaczenie');
      expect(pp.result.value).toBeCloseTo(round((extreme + 1) / (SHUFFLES + 1), 4), 12);

      // krok 9: różnica i szerokość przedziału z bootstrapu
      const [dd, ci] = F('przedzial');
      expect(dd.result.value).toBeCloseTo(shownMeanOf(after) - shownMeanOf(before), 9);
      expect(terms(ci).map((t) => t.value)).toEqual([r2(pct(s.boot!, 97.5)), r2(pct(s.boot!, 2.5))]);

      // krok 10: miara z przełącznika (domyślnie mediana)
      const mt = s.measureTest!;
      const [dm, pm] = F('miara');
      expect(terms(dm).map((t) => t.value)).toEqual([r2(med(after)), r2(med(before))]);
      expect(terms(pm).map((t) => t.value)).toEqual([countTwo(mt.diffs, med(after) - med(before), mt.tolerance), SHUFFLES]);
    });

    it(`ziarno ${seed}: teksty kroków podają liczby ze stanu`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[states.length - 1] as State;
      const v = Array.from(s.sessions.values);
      const obs = avg(v.slice(N_PER)) - avg(v.slice(0, N_PER));
      const what = (id: string): string => richToPlain(resolveText(lesson.steps[stepIndex(id) - 1].what, states[stepIndex(id)], env));
      const why = (id: string): string => richToPlain(resolveText(lesson.steps[stepIndex(id) - 1].why, states[stepIndex(id)], env));
      const ext = countTwo(s.test!.diffs, obs, s.test!.tolerance);
      expect(what('p')).toContain(`Jest ich ${String(ext).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} z 10 000.`);
      expect(why('p')).toContain(`Wyszło ${((ext + 1) / (SHUFFLES + 1)).toFixed(4).replace('.', ',')}.`);
      const dShown = shownMeanOf(v.slice(N_PER)) - shownMeanOf(v.slice(0, N_PER));
      const q = richToPlain(resolveText(lesson.question, states[0], env));
      expect(q).toContain(`${dShown < 0 ? 'spadł' : 'wzrósł'} o ${Math.abs(round(r2(dShown), 1)).toFixed(1).replace('.', ',')} ms`);
      expect(q).toContain(`(${N_PER} sesji przed, ${N_PER} po)`);
      // krok 9: przedział w tekście to percentyle bootstrapu
      const lo = pct(s.boot!, 2.5);
      const hi = pct(s.boot!, 97.5);
      const fmt = (x: number): string => `${x < 0 ? '−' : '+'}${Math.abs(round(x, 2)).toFixed(2).replace('.', ',')} ms`;
      expect(what('przedzial')).toContain(`od ${fmt(lo)} do ${fmt(hi)}`);
    });
  }
});

// ───────────────────────────── spójność tego, co widać ─────────────────────────────

describe('lekcja 7.1: pokazane składniki dają pokazany wynik (ziarna 1–50)', () => {
  it('wszystkie wzory wszystkich kroków', { timeout: 600_000 }, () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        for (const f of step.formulas?.(states[k + 1], env) ?? []) expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
      });
    }
  });

  it('piaskownica, pułapki i scena zadania 3', { timeout: 600_000 }, () => {
    const demos: Array<{ demo: Demo<unknown>; params: Params[] }> = [
      { demo: lesson.sandbox, params: [{}, { measure: 'median' }, { measure: 'p95', perGroup: 10 }, { effect: 0, shape: 'longTail' }] },
      ...lesson.traps.map((t) => ({ demo: t.demo!, params: t.demo!.params[0].kind === 'toggle' ? [{ on: true }, { on: false }] : [{ unit: 'probki' }, { unit: 'sesje' }] })),
      { demo: (lesson.tasks.find((t) => t.id === '7.1-z3') as PredictTask).demo!, params: [{}] },
    ];
    for (let seed = 1; seed <= 12; seed++) {
      for (const { demo, params } of demos) {
        for (const p of params) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), ...p });
          const st = demo.init(env);
          for (const f of demo.formulas?.(st, env) ?? []) expectShownConsistent(f, `ziarno ${seed}, ${JSON.stringify(p)}`);
        }
      }
    }
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 7.1: przebieg domyślny (ziarno lekcji) zgadza się z pytaniem i jest typowy', () => {
  const { states, env } = runSteps(lesson, DEFAULT);
  const s = states[states.length - 1] as State;
  const v = Array.from(s.sessions.values);
  const before = v.slice(0, N_PER);
  const after = v.slice(N_PER);
  const obs = avg(after) - avg(before);

  it('pytanie: spadek o 1,8 ms (liczba z planu), 40 sesji przed i 40 po', () => {
    const d = shownMeanOf(after) - shownMeanOf(before);
    expect(round(-r2(d), 1)).toBe(1.8);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('spadł o 1,8 ms');
    expect(q).toContain('40 sesji przed, 40 po');
  });

  it('wartość p dwustronna 0,02–0,06, jednostronna mniej więcej o połowę mniejsza', () => {
    const p = s.test!.pValue;
    expect(p).toBeGreaterThan(0.02);
    expect(p).toBeLessThan(0.06);
    let less = 0;
    for (const x of s.test!.diffs) if (x <= obs) less++;
    const pl = (less + 1) / (SHUFFLES + 1);
    expect(pl / p).toBeGreaterThan(0.4);
    expect(pl / p).toBeLessThan(0.6);
  });

  it('histogram typowy: rozrzut różnic z tasowań zgodny z rachunkiem na skróty, środek przy zerze', () => {
    const d = s.test!.diffs;
    const m = avg(d);
    let ss = 0;
    for (const x of d) ss += (x - m) * (x - m);
    const sd = Math.sqrt(ss / d.length);
    const vm = avg(v);
    const sdAll = Math.sqrt(v.reduce((a, x) => a + (x - vm) * (x - vm), 0) / v.length);
    const guess = sdAll * Math.sqrt(2 / N_PER);
    expect(Math.abs(sd / guess - 1)).toBeLessThan(0.05);
    expect(Math.abs(m)).toBeLessThan(0.05);
  });

  it('krok 3: różnica z jednego tasowania wyraźnie różna od zera, ale mniejsza od prawdziwej', () => {
    const d0 = s.test!.diffs[0];
    expect(Math.abs(d0)).toBeGreaterThan(0.3);
    expect(Math.abs(d0)).toBeLessThan(Math.abs(obs));
  });

  it('predykcja: wzorcowy zakres trafiony, zły — daleko', () => {
    const p = lesson.steps[stepIndex('tysiace') - 1].predict!;
    expect(gradePredict(p, [-1.8, 1.8], states[stepIndex('tysiace')], env).verdictKind).toBe('trafione');
    expect(gradePredict(p, [-3.5, -0.5], states[stepIndex('tysiace')], env).verdictKind).toBe('daleko');
  });

  it('przedział z bootstrapu nie obejmuje zera; krok 10 (mediana) daje inny obraz niż średnia', () => {
    expect(pct(s.boot!, 97.5)).toBeLessThan(0);
    expect(s.measureTest!.pValue).toBeGreaterThan(0.1);
  });

  it('pułapki: pokazane porównanie wygląda jak w kuszącej myśli (z pułapką p < 0,05, bez niej p > 0,05)', () => {
    for (const trap of lesson.traps.slice(0, 3)) {
      const p = (on: boolean): number => (trap.demo!.init(makeEnv(DEFAULT, { on })) as { test: { pValue: number } }).test.pValue;
      expect(p(true), trap.id).toBeLessThan(0.05);
      expect(p(false), trap.id).toBeGreaterThan(0.05);
    }
    const d = lesson.traps[3].demo!;
    const p = (unit: string): number => (d.init(makeEnv(DEFAULT, { unit })) as { test: { pValue: number } }).test.pValue;
    expect(p('probki')).toBeLessThan(0.01);
    expect(p('sesje')).toBeGreaterThan(0.05);
  });

  it('zadania: szerokość histogramu przy 4 razy więcej sesji maleje około 2 razy; odpowiedź zadania 4 to 2,7 ms', () => {
    const z3 = lesson.tasks.find((t) => t.id === '7.1-z3') as PredictTask;
    const w = z3.demo!.init(makeEnv(DEFAULT, {})) as WidthState;
    const ratio = (pct(w.small, 97.5) - pct(w.small, 2.5)) / (pct(w.large, 97.5) - pct(w.large, 2.5));
    expect(ratio).toBeGreaterThan(1.8);
    expect(ratio).toBeLessThan(2.2);
    const z4 = lesson.tasks.find((t) => t.id === '7.1-z4') as ManipulationTask;
    const pw = powerTable(makeEnv(DEFAULT, {}), 0);
    expect(pw.detected.findIndex((c) => c >= 80) / 10).toBe(z4.samples.correct.improvement);
  });
});

// ───────────────────────────── zgodność ze scipy ─────────────────────────────

interface Fixture {
  seed: number;
  before: number[];
  after: number[];
  resamples: number;
  measures: Record<'mean' | 'median' | 'p95', { observed: number; less: number; two_sided_scipy: number; two_sided_lesson: number }>;
}
const fixture = fixtureJson as unknown as Fixture;

describe('lekcja 7.1: zgodność ze scipy.stats.permutation_test (tests/fixtures/lesson-7.1.json)', () => {
  it('dane w pliku wzorcowym to dane lekcji przy ziarnie domyślnym', () => {
    expect(fixture.seed).toBe(DEFAULT);
    const s = runSteps(lesson, DEFAULT).states[0] as State;
    const v = Array.from(s.sessions.values);
    expect(fixture.before.length).toBe(N_PER);
    fixture.before.forEach((x, i) => expect(v[i]).toBeCloseTo(x, 12));
    fixture.after.forEach((x, i) => expect(v[N_PER + i]).toBeCloseTo(x, 12));
  });

  for (const m of ['mean', 'median', 'p95'] as const) {
    it(`${m}: różnica identyczna, wartości p w granicach błędu losowania`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states } = runSteps(lesson, DEFAULT, { measure: m });
      const t = (states[states.length - 1] as State).measureTest!;
      const ref = fixture.measures[m];
      expect(t.observed).toBeCloseTo(ref.observed, 10);
      const tol = (p: number): number => 4 * Math.sqrt((p * (1 - p)) / SHUFFLES + (p * (1 - p)) / fixture.resamples) + 1e-4;
      expect(Math.abs(t.pValue - ref.two_sided_lesson), 'dwustronnie (konwencja lekcji)').toBeLessThan(tol(ref.two_sided_lesson));
      let less = 0;
      for (const x of t.diffs) if (x <= t.observed + t.tolerance) less++;
      const pl = (less + 1) / (SHUFFLES + 1);
      expect(Math.abs(pl - ref.less), 'jednostronnie (ta sama definicja co scipy)').toBeLessThan(tol(ref.less));
      // równe grupy: konwencja scipy (2 × mniejsza strona) daje prawie to samo co lekcja
      expect(Math.abs(ref.two_sided_scipy - ref.two_sided_lesson)).toBeLessThan(0.005);
    });
  }
});

// ───────────────────────────── liczby kontrolne z planu ─────────────────────────────

describe('lekcja 7.1: liczby kontrolne z planu', () => {
  it('zadanie 2: 12 z 999 tasowań → p = 13/1000', () => {
    const z2 = lesson.tasks.find((t) => t.id === '7.1-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(13 / 1000, 12);
    expect(gradeTask(z2, '13/1000').correct).toBe(true);
    expect(gradeTask(z2, '0,013').correct).toBe(true);
    expect(gradeTask(z2, '12/999').correct).toBe(false);
    expect(z2.solution.join(' ')).toContain('(12 + 1) / (999 + 1)');
  });

  it('piaskownica, „100 eksperymentów” przy zerowym efekcie: średnio około 5 na 100 z p < 0,05', { timeout: 600_000 }, () => {
    const counts: number[] = [];
    for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 6, 7, 8, 9]) counts.push(runAction(lesson.sandbox, seed, { effect: 0 }).significant);
    const mean = avg(counts);
    // 10 serii po 100: średnia z 1000 eksperymentów, błąd standardowy ok. 0,7
    expect(mean).toBeGreaterThan(2.5);
    expect(mean).toBeLessThan(7.5);
    for (const c of counts) expect(c).toBeLessThanOrEqual(14);
  });

  it('piaskownica, efekt −1,8 ms i 40 sesji: test wykrywa efekt tylko w części eksperymentów (moc ok. 50%)', { timeout: 600_000 }, () => {
    const counts = [DEFAULT, 1, 2, 3].map((seed) => runAction(lesson.sandbox, seed, {}).significant);
    expect(avg(counts)).toBeGreaterThan(35);
    expect(avg(counts)).toBeLessThan(70);
  });
});

// ───────────────────────────── akcje ─────────────────────────────

interface SeriesLike {
  significant: number;
  done: number;
  pValues: Float64Array;
}

function runAction(demo: Demo<any>, seed: number, params: Params): SeriesLike {
  const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
  const start = demo.init(env);
  const g = demo.actions![0].run(start, env);
  let st = g.next();
  while (!st.done) st = g.next();
  return (st.value as { series: SeriesLike }).series;
}

// ───────────────────────────── piaskownica ─────────────────────────────

describe('lekcja 7.1: piaskownica — odczyty i wzory z surowych danych', () => {
  for (const p of [{}, { measure: 'median', perGroup: 80 }, { measure: 'p95', shape: 'longTail' }, { effect: 0, spread: 1 }] as Params[]) {
    it(`ustawienia ${JSON.stringify(p)}`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...p });
      const s = lesson.sandbox.init(env) as { values: Float64Array; perGroup: number; measure: string; effect: number; test: { observed: number; diffs: Float64Array; extreme: number; pValue: number; tolerance: number } };
      const per = s.perGroup;
      const f = measureFn(s.measure);
      const v = Array.from(s.values);
      expect(v.length).toBe(2 * per);
      const obs = f(v.slice(per)) - f(v.slice(0, per));
      expect(s.test.observed).toBeCloseTo(obs, 10);
      expect(s.test.extreme).toBe(countTwo(s.test.diffs, obs, s.test.tolerance));
      const r = lesson.sandbox.readouts!(s, env);
      expect(readout(r, /^wartość p/).value).toBeCloseTo((s.test.extreme + 1) / (s.test.diffs.length + 1), 12);
      expect(readout(r, /^prawdziwy efekt/).value).toBe(s.effect);
      const [diffF, pF] = lesson.sandbox.formulas!(s, env);
      expect(terms(diffF).map((t) => t.value)).toEqual([shownMeasureOf(v.slice(per), s.measure), shownMeasureOf(v.slice(0, per), s.measure)]);
      expect(terms(pF).map((t) => t.value)).toEqual([s.test.extreme, s.test.diffs.length]);
    });
  }

  it('po akcji: wzór i odczyt odsetka liczą eksperymenty z p < 0,05', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const start = lesson.sandbox.init(env);
    const g = lesson.sandbox.actions![0].run(start, env);
    let st = g.next();
    while (!st.done) st = g.next();
    const s = st.value as { series: SeriesLike };
    const sig = Array.from(s.series.pValues).filter((p) => p < 0.05).length;
    expect(s.series.significant).toBe(sig);
    const fs = lesson.sandbox.formulas!(st.value, env);
    const alarm = fs[fs.length - 1];
    expect(terms(alarm).map((t) => t.value)).toEqual([sig, 100]);
    expect(alarm.result.value).toBeCloseTo(sig / 100, 12);
  });
});

// ───────────────────────────── pułapki ─────────────────────────────

describe('lekcja 7.1: pułapki', () => {
  it('są cztery: trend, dzień tygodnia, skład, liczebność — każda z kuszącą myślą, wyjaśnieniem, pokazem, przełącznikiem i odnośnikiem', () => {
    expect(lesson.traps.map((t) => t.id)).toEqual(['trend', 'dzien-tygodnia', 'sklad', 'liczebnosc']);
    for (const t of lesson.traps) {
      expect(t.claim.startsWith('„')).toBe(true);
      expect(t.body.length).toBeGreaterThan(300);
      expect(t.watch!.length).toBeGreaterThan(100);
      expect(t.demo!.params.length).toBe(1);
      expect(t.demo!.actions!.length).toBe(1);
      expect(t.fix).toBeDefined();
    }
    expect(lesson.traps.map((t) => t.fix!.lessonId)).toEqual(['11.7', '11.15', '11.11', '6.9']);
    expect(lesson.traps[0].body).toContain('[[wymienialność]] (exchangeability)');
  });

  for (const seed of SEEDS) {
    it(`ziarno ${seed}: odczyty i wzory pokazów zgadzają się z przeliczeniem; efekt buildu zerowy`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const names = { trend: 'trend', 'dzien-tygodnia': 'weekday', sklad: 'mix' } as const;
      for (const trap of lesson.traps.slice(0, 3)) {
        const name = names[trap.id as keyof typeof names];
        for (const on of [true, false]) {
          const env = makeEnv(seed, { on });
          const s = trap.demo!.init(env) as { values: Float64Array; perGroup: number; hardware: Uint8Array; test: { observed: number; diffs: Float64Array; extreme: number; tolerance: number } };
          const cfg = withConfounds({ buildEffectMs: 0 }, { [name]: on });
          const streams = { trend: 380, weekday: 470, mix: 410 } as const;
          const data = generateBeforeAfter(cfg, new Rng(seed, streams[name]));
          expect(Array.from(s.values)).toEqual(Array.from(data.frameMs));
          const v = Array.from(s.values);
          const obs = avg(v.slice(s.perGroup)) - avg(v.slice(0, s.perGroup));
          expect(s.test.observed).toBeCloseTo(obs, 10);
          expect(s.test.extreme).toBe(countTwo(s.test.diffs, obs, s.test.tolerance));
          const r = trap.demo!.readouts!(s, env);
          expect(readout(r, /^prawdziwy efekt/).value).toBe(0);
          const truth = beforeAfterTruth(cfg);
          const part = name === 'trend' ? truth.parts.trend : name === 'weekday' ? truth.parts.weekday : truth.parts.mix;
          expect(readout(r, /^oczekiwana różnica/).value).toBeCloseTo(part, 12);
          if (on) expect(Math.abs(part)).toBeGreaterThan(1.4);
          else expect(part).toBeCloseTo(0, 12);
          if (name === 'mix') {
            for (let k = 0; k < 3; k++) {
              const b = v.filter((_, i) => i < s.perGroup && s.hardware[i] === k);
              const a = v.filter((_, i) => i >= s.perGroup && s.hardware[i] === k);
              const txt = readout(r, new RegExp(`^sprzęt ${['słaby', 'średni', 'mocny'][k]}`)).text;
              if (b.length) expect(txt.startsWith(round(avg(b), 1).toFixed(1).replace('.', ','))).toBe(true);
              expect(txt).toContain(`(sesji: ${b.length} / ${a.length})`);
            }
          }
          const [pf] = trap.demo!.formulas!(s, env);
          expect(terms(pf).map((t) => t.value)).toEqual([s.test.extreme, s.test.diffs.length]);
        }
      }
      // fałszywa liczebność: próbki 8 sesji × 50; tasowanie sesji to tylko 70 różnych podziałów
      const trap = lesson.traps[3];
      for (const unit of ['probki', 'sesje']) {
        const env = makeEnv(seed, { unit });
        const s = trap.demo!.init(env) as { samples: Float64Array; perGroup: number; test: { observed: number; diffs: Float64Array; extreme: number; tolerance: number } };
        const data = generateBeforeAfter(withConfounds({ buildEffectMs: 0 }, { manySamples: true }), new Rng(seed, 330));
        expect(Array.from(s.samples)).toEqual(Array.from(data.samples));
        expect(s.samples.length).toBe(400);
        const obs = avg(Array.from(s.samples).slice(200)) - avg(Array.from(s.samples).slice(0, 200));
        expect(s.test.observed).toBeCloseTo(obs, 10);
        expect(s.test.extreme).toBe(countTwo(s.test.diffs, obs, s.test.tolerance));
        const distinct = new Set(Array.from(s.test.diffs).map((x) => round(x, 8))).size;
        if (unit === 'sesje') expect(distinct).toBeLessThanOrEqual(70);
        else expect(distinct).toBeGreaterThan(1000);
      }
    });
  }

  it('„100 eksperymentów” przy zerowym efekcie: z pułapką wyraźnie ponad 5%, bez niej około 5%', { timeout: 600_000 }, () => {
    for (const seed of SEEDS) {
      for (const trap of lesson.traps.slice(0, 3)) {
        const on = runAction(trap.demo!, seed, { on: true }).significant;
        const off = runAction(trap.demo!, seed, { on: false }).significant;
        // „w kilkudziesięciu eksperymentach na sto”, „wyraźnie ponad 5%”
        expect(on, `${trap.id}, ziarno ${seed}`).toBeGreaterThanOrEqual(20);
        expect(off, `${trap.id}, ziarno ${seed}`).toBeLessThanOrEqual(12);
      }
      const samples = runAction(lesson.traps[3].demo!, seed, { unit: 'probki' }).significant;
      const sessions = runAction(lesson.traps[3].demo!, seed, { unit: 'sesje' }).significant;
      expect(samples, `próbki, ziarno ${seed}`).toBeGreaterThan(50); // „w większości eksperymentów”
      expect(sessions, `sesje, ziarno ${seed}`).toBeLessThanOrEqual(10); // „około 5 na 100 albo mniej”
    }
  });

  it('trend: tekst podaje 7 dni i −0,25 × 7 = −1,75 ms — z opisu świata', () => {
    expect(CONFOUND_PRESETS.trend.trendMsPerDay).toBe(-0.25);
    expect(lesson.traps[0].body).toContain('−0,25 × 7 = −1,75 ms');
  });
});

// ───────────────────────────── predykcja w krokach ─────────────────────────────

describe('lekcja 7.1: predykcja „gdzie lądują różnice z tasowań”', () => {
  const p = lesson.steps[stepIndex('tysiace') - 1].predict!;
  it('pyta przed krokiem 5 i rysuje zakres w scenie od kroku 5', () => {
    expect(p.id).toBe(PREDICT_RANGE);
    expect(p.input.type).toBe('range');
    const { views } = runSteps(lesson, DEFAULT, {}, { [PREDICT_RANGE]: [-1, 1] });
    expect(views[stepIndex('dziesiec')].actors.some((a) => a.id === 'typ')).toBe(false);
    expect(views[stepIndex('tysiace')].actors.some((a) => a.id === 'typ')).toBe(true);
  });
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: odsetek różnic w zakresie liczony z tasowań; zakres przy prawdziwej różnicy dostaje komentarz`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[stepIndex('tysiace')] as State;
      for (const [lo, hi] of [
        [-1.5, 1.5],
        [-1, 0.5],
        [-3.5, -0.5],
      ]) {
        const inside = Array.from(s.test!.diffs).filter((x) => x >= lo && x <= hi).length;
        const g = gradePredict(p, [lo, hi], s, env);
        expect(richToPlain(g.details[0])).toContain(`leży ${Math.round((inside / SHUFFLES) * 100)}% z 10 000`);
      }
      const shifted = gradePredict(p, [-3.5, -0.5], s, env);
      const obs = s.test!.observed;
      if (obs < -1) expect(richToPlain(shifted.details[0])).toContain('leży przy prawdziwej różnicy');
      expect(gradePredict(p, [-4, 4], s, env).verdictKind).not.toBe('trafione');
    });
  }
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 7.1: zadania', () => {
  it('jest ich siedem, w rodzajach z planu, każde z trzema podpowiedziami', () => {
    expect(lesson.tasks.map((t) => t.kind)).toEqual(['kolejnosc', 'liczbowe', 'predykcja', 'manipulacja', 'znajdz-blad', 'dobierz-metode', 'studium']);
    for (const t of lesson.tasks) expect(t.hints).toHaveLength(3);
  });

  it('błędne opcje wyboru mają „Kusi, bo… Ale…”', () => {
    const study = lesson.tasks.find((t) => t.kind === 'studium')!;
    if (study.kind !== 'studium') throw new Error('studium');
    for (const st of study.stages) {
      if (st.kind !== 'wybor') continue;
      for (const o of st.options.filter((o) => !o.correct)) {
        expect(o.why, o.id).toMatch(/^Kusi, bo/);
        expect(o.why, o.id).toMatch(/Ale /);
      }
    }
  });

  describe('zadanie 3: cztery razy więcej sesji — histogram mniej więcej dwa razy węższy', () => {
    const z3 = lesson.tasks.find((t) => t.id === '7.1-z3') as PredictTask;
    it('na ziarnach 1–25: średnio iloraz szerokości to 2, a w pojedynczym losowaniu odchylenie tłumaczy rozrzut sesji', { timeout: 600_000 }, () => {
      const ratios: number[] = [];
      for (let seed = 1; seed <= 25; seed++) {
        const env = makeEnv(seed, {});
        const w = z3.demo!.init(env) as WidthState;
        const ratio = (pct(w.small, 97.5) - pct(w.small, 2.5)) / (pct(w.large, 97.5) - pct(w.large, 2.5));
        ratios.push(ratio);
        expect(ratio, `ziarno ${seed}`).toBeGreaterThan(1.4);
        expect(ratio, `ziarno ${seed}`).toBeLessThan(2.7);
        // rozrzut sesji przeliczony od zera
        const sdOf = (n: number, stream: number): number => {
          const d = Array.from(generateBeforeAfter({ sessionsPerGroup: n }, new Rng(seed, stream)).frameMs);
          const m = avg(d);
          return Math.sqrt(d.reduce((a, x) => a + (x - m) * (x - m), 0) / d.length);
        };
        expect(w.sdSmall).toBeCloseTo(sdOf(40, 400), 10);
        expect(w.sdLarge).toBeCloseTo(sdOf(160, 402), 10);
        const predicted = (2 * w.sdSmall) / w.sdLarge;
        expect(Math.abs(ratio / predicted - 1), `ziarno ${seed}: iloraz ${ratio}, z rozrzutów ${predicted}`).toBeLessThan(0.1);
        const note = z3.demo!.formulas!(w, env)[0].note!;
        expect(note).toContain(`= ${round((2 * r2(w.sdSmall)) / r2(w.sdLarge), 2).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}.`);
      }
      expect(Math.abs(avg(ratios) - 2)).toBeLessThan(0.12);
    });
    it('dane obu porównań: 40 + 40 i 160 + 160 sesji, tasowania ze swoich strumieni', () => {
      const w = z3.demo!.init(makeEnv(DEFAULT, {})) as WidthState;
      const small = generateBeforeAfter({ sessionsPerGroup: 40 }, new Rng(DEFAULT, 400));
      const ref = permutationTest(small.frameMs.subarray(0, 40), small.frameMs.subarray(40), { rng: new Rng(DEFAULT, 401), resamples: w.small.length });
      expect(Array.from(w.small)).toEqual(Array.from(ref.diffs));
      expect(w.large.length).toBe(w.small.length);
    });
    it('odpowiedź „dwa razy” trafiona, „cztery razy” blisko, pozostałe daleko; komentarz podaje rachunek', () => {
      const env = makeEnv(DEFAULT, {});
      const st = z3.demo!.init(env);
      expect(gradePredict(z3, 'dwa', st, env).verdictKind).toBe('trafione');
      expect(gradePredict(z3, 'cztery', st, env).verdictKind).toBe('blisko');
      expect(gradePredict(z3, 'bez-zmian', st, env).verdictKind).toBe('daleko');
      expect(richToPlain(gradePredict(z3, 'cztery', st, env).details[0])).toContain('pierwiastek z 4 = 2');
    });
  });

  describe('zadanie 4: najmniejsza poprawa wykrywana w 80 na 100 eksperymentów', () => {
    const z4 = lesson.tasks.find((t) => t.id === '7.1-z4') as ManipulationTask;

    it('drawBefore losuje dokładnie te same podziały co shuffledLabels z permutation.ts', () => {
      const a = new Rng(11, 5);
      const b = new Rng(11, 5);
      const order = new Int32Array(80);
      for (let r = 0; r < 50; r++) {
        drawBefore(order, 40, a);
        const labels = shuffledLabels(40, 40, b);
        const set = new Set(Array.from(order.subarray(0, 40)));
        for (let i = 0; i < 80; i++) expect(labels[i] === 0).toBe(set.has(i));
      }
    });

    it('szybki rachunek wartości p zgadza się z permutationTest na przesuniętych danych (te same tasowania)', () => {
      const env = makeEnv(DEFAULT, {});
      const table = powerTable(env, 2.3);
      for (const e of [0, 7, 42]) {
        const data = generateBeforeAfter({ buildEffectMs: 0 }, new Rng(DEFAULT, 1000 + e));
        const v = Float64Array.from(data.frameMs);
        for (let i = 40; i < 80; i++) v[i] -= 2.3;
        const ref = permutationTest(v.subarray(0, 40), v.subarray(40), { rng: new Rng(DEFAULT, 2000 + e), resamples: 400 });
        expect(table.pValues[e]).toBeCloseTo(ref.pValue, 12);
      }
    });

    for (const seed of SEEDS) {
      it(`ziarno ${seed}: zaliczone jest dokładnie jedno ustawienie suwaka — najmniejsze z co najmniej 80 wykryciami`, { timeout: LESSON_TEST_TIMEOUT }, () => {
        const def = z4.demo.params[0];
        let okCount = 0;
        const table = powerTable(makeEnv(seed, {}), 0);
        const answer = table.detected.findIndex((c) => c >= 80);
        expect(answer, 'suwak sięga do odpowiedzi').toBeGreaterThan(0);
        for (let j = 0; j <= 40; j++) {
          const imp = round(def.min! + j * def.step!, 1);
          const env = makeEnv(seed, { improvement: imp });
          const st = z4.demo.init(env) as PowerState;
          expect(st.detected).toEqual(table.detected);
          const sig = Array.from(st.pValues).filter((p) => p < 0.05).length;
          expect(sig, `poprawa ${imp}`).toBe(table.detected[j]);
          const g = gradeManipulation(z4, st, env);
          expect(g.ok, `poprawa ${imp}: ${richToPlain(g.status)}`).toBe(j === answer);
          if (g.ok) okCount++;
          const plain = richToPlain(g.status);
          expect(plain).toContain(`w ${table.detected[j]} z 100`);
          // nawrót: gdy niżej warunek był spełniony, status nie każe zwiększać
          if (j > answer && table.detected[j] < 80) expect(plain).toContain('szukaj niżej');
          if (j < answer) expect(plain).toContain('Zwiększ poprawę');
        }
        expect(okCount).toBe(1);
      });
    }

    it('na ziarnach 1–50: w okolicy celu liczba wykryć nie maleje, a odpowiedź mieści się na suwaku (podpowiedź 2 i 3)', { timeout: 600_000 }, () => {
      for (let seed = 1; seed <= 50; seed++) {
        const t = powerTable(makeEnv(seed, {}), 0);
        for (let j = 1; j < t.detected.length; j++) {
          if (t.detected[j - 1] >= 30) expect(t.detected[j], `ziarno ${seed}, krok ${j}`).toBeGreaterThanOrEqual(t.detected[j - 1]);
          // „przy poprawie poniżej mniej więcej 1 ms liczba wykryć może spaść o kilka”
          expect(t.detected[j - 1] - t.detected[j], `ziarno ${seed}, krok ${j}`).toBeLessThanOrEqual(5);
          if (t.detected[j] < t.detected[j - 1]) expect(j / 10, `ziarno ${seed}: spadek przy ${j / 10} ms`).toBeLessThan(1);
        }
        const ans = t.detected.findIndex((c) => c >= 80) / 10;
        expect(ans).toBeGreaterThan(1.8);
        expect(ans).toBeLessThan(3.3);
      }
    });
  });

  it('zadanie 5: błędne są „na 97% build poprawił” i „szansa przypadku 3%”', () => {
    const z5 = lesson.tasks.find((t) => t.id === '7.1-z5') as FindErrorTask;
    expect(gradeTask(z5, ['s3', 's4']).correct).toBe(true);
    expect(gradeTask(z5, ['s3']).correct).toBe(false);
    expect(gradeTask(z5, ['s2', 's3', 's4']).correct).toBe(false);
  });

  it('zadanie 6: trzy scenariusze — sesje, użytkownicy, dni', () => {
    const z6 = lesson.tasks.find((t) => t.id === '7.1-z6') as MethodTask;
    expect(gradeTask(z6, { pozycje: 'sesje', gracze: 'uzytkownicy', serwer: 'dni' }).correct).toBe(true);
    expect(gradeTask(z6, { pozycje: 'probki', gracze: 'sesje', serwer: 'dni' }).correct).toBe(false);
  });

  it('zadanie 7: trend −0,25 ms × 7 dni = −1,75 ms; z różnicy −1,8 ms na build zostaje −0,05 ms', () => {
    const z7 = lesson.tasks.find((t) => t.id === '7.1-z7')!;
    if (z7.kind !== 'studium') throw new Error('studium');
    const num = z7.stages.find((s) => s.kind === 'liczbowe') as NumericTask;
    expect(num.answer).toBeCloseTo(-1.75, 12);
    expect(gradeTask(num, '-1,75').correct).toBe(true);
    expect(gradeTask(num, '-0,25').correct).toBe(false);
    expect(num.explanation).toContain('0,05 ms');
  });
});

// ───────────────────────────── animacje ─────────────────────────────

describe('lekcja 7.1: animacje kroków', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, { [PREDICT_RANGE]: [-1.5, 1.5] });
  const blocks = (spec: SceneSpec, id: string): Map<string, BlockItem> => {
    const actor = spec.actors.find((a) => a.id === id);
    const map = new Map<string, BlockItem>();
    if (actor && actor.kind === 'blocks') for (const it of actor.items) map.set(String(it.key), it);
    return map;
  };

  it('kroki 3, 4 i 5 mają animację; pozostałe korzystają z płynnego przejścia silnika', () => {
    expect(lesson.steps.map((s) => !!s.animate)).toEqual([false, false, true, true, true, false, false, false, false, false]);
  });

  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    const frame = step.animate.frame;
    it(`krok ${step.id}: klatka t = 0 to obraz sprzed kroku, t = 1 — obraz po kroku`, () => {
      expect(frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    });
    it(`krok ${step.id}: tuż przy końcach klocki sesji stoją prawie tam, gdzie w obrazach kroków; zawsze 80 sesji`, () => {
      for (const [t, target] of [
        [0.002, views[k]],
        [0.998, views[k + 1]],
      ] as Array<[number, SceneSpec]>) {
        const got = blocks(frame(states[k], states[k + 1], t, env), 'sesje');
        const want = blocks(target, 'sesje');
        expect(got.size).toBe(80);
        for (const [key, it] of want) {
          const g = got.get(key)!;
          expect(Math.hypot(g.pos[0] - it.pos[0], g.pos[1] - it.pos[1], g.pos[2] - it.pos[2]), `t = ${t}, ${key}`).toBeLessThan(0.3);
        }
      }
      for (let i = 0; i <= 40; i++) expect(blocks(frame(states[k], states[k + 1], i / 40, env), 'sesje').size).toBe(80);
    });
  });

  it('krok 5: histogram tylko rośnie (liczba klocków-tasowań nie maleje w jednostkach)', () => {
    const k = stepIndex('tysiace') - 1;
    let last = 0;
    for (let i = 1; i < 40; i++) {
      const spec = lesson.steps[k].animate!.frame(states[k], states[k + 1], i / 40, env);
      const caption = spec.caption ?? '';
      const n = parseNumber(/już ([\d ]+)/.exec(caption)![1])!;
      expect(n).toBeGreaterThanOrEqual(last);
      last = n;
    }
    expect(last).toBeGreaterThan(9000);
  });

  it('krok 4: w każdej chwili kolory klocków to przydział z bieżącego tasowania (40 niebieskich, 40 pomarańczowych)', () => {
    const k = stepIndex('dziesiec') - 1;
    for (let i = 1; i < 40; i++) {
      const b = [...blocks(lesson.steps[k].animate!.frame(states[k], states[k + 1], i / 40, env), 'sesje').values()];
      expect(b.filter((x) => x.color === 'blue').length).toBe(40);
      expect(b.filter((x) => x.color === 'orange').length).toBe(40);
    }
  });
});

// ───────────────────────────── teksty, słownik, ściąga ─────────────────────────────

describe('lekcja 7.1: teksty, słownik i ściąga', () => {
  const { states, env } = runSteps(lesson, DEFAULT);
  const texts: string[] = [resolveText(lesson.question, states[0], env)];
  lesson.steps.forEach((step, k) => {
    texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
    for (const f of step.formulas?.(states[k + 1], env) ?? []) if (f.note) texts.push(f.note);
    if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
  });
  if (lesson.sandbox.intro) texts.push(lesson.sandbox.intro);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '', t.fix?.text ?? '', t.demo?.intro ?? '');
  const addTask = (t: (typeof lesson.tasks)[number]): void => {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if ('demo' in t && t.demo?.intro) texts.push(t.demo.intro);
    if (t.kind === 'studium') {
      texts.push(t.intro);
      t.stages.forEach(addTask);
    }
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
  };
  lesson.tasks.forEach(addTask);

  it('każdy odnośnik [[termin]] prowadzi do hasła w słowniku, a hasła lekcji są w nim z polem 7.1', () => {
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}” w słowniku`).toBeDefined();
    for (const id of ['test permutacyjny', 'hipoteza zerowa', 'wartość p', 'test jednostronny', 'test dwustronny', 'wymienialność', 'bootstrap', 'przedział ufności', 'mediana', 'percentyl', 'moc testu', 'zmienna zakłócająca']) {
      expect(used.has(id), `termin „${id}” powinien być podlinkowany`).toBe(true);
      expect(findTerm(id)?.lessons).toContain('7.1');
    }
  });

  it('jedna nazwa na jedną rzecz: „próbka” (nie „pomiar”), „użytkownik” (nie „gracz”), eksperyment to „klocek”', () => {
    const words = texts.join('\n').toLowerCase().split(/[^a-ząćęłńóśźż]+/);
    expect(words.filter((w) => /^gracz/.test(w))).toEqual([]);
    // „pomiar” tylko raz: w zdaniu, które definiuje próbkę
    expect(words.filter((w) => /^pomiar/.test(w))).toEqual(['pomiar']);
    expect(texts.join('\n')).toContain('[[próbka]] (pomiar, measurement)');
    expect(findTerm('próbka')?.lessons).toContain('7.1');
  });

  it('poziom percentyla w tekstach (PERCENTILE) to ten sam, który liczy miara „p95”', () => {
    const values = Float64Array.from({ length: 101 }, (_, i) => (i * 37) % 101);
    expect(groupStatistic(values, 'p95')).toBe(percentile(values, PERCENTILE));
  });

  it('odwołania do kroków i zadań mają numery zgodne z kolejnością', () => {
    const all = texts.join('\n');
    const stepP = lesson.steps.findIndex((s) => s.id === 'p') + 1;
    const taskWidth = lesson.tasks.findIndex((t) => t.id === '7.1-z3') + 1;
    expect(all).toContain(`Przypomnij sobie wzór z kroku ${stepP}.`);
    expect(all).toContain(`Ta szerokość wróci w zadaniu ${taskWidth}.`);
  });

  it('teksty bez wykrzykników, wypełniaczy, monet, urn i kostek', () => {
    const banned = (word: string): boolean => /^(monet|kostk)/.test(word) || /^(urn[ayęąo]?|urnie|urnach|kość|kości|kośćmi)$/.test(word);
    for (const text of texts) {
      expect(text, text.slice(0, 60)).not.toMatch(/!/);
      expect(text.toLowerCase(), text.slice(0, 60)).not.toMatch(/warto zauważyć|kluczowe jest|należy podkreślić/);
      expect(text.toLowerCase().split(/[^a-ząćęłńóśźż]+/).filter(banned), text.slice(0, 60)).toEqual([]);
    }
  });

  it('pierwsze użycie terminów w krokach ma nazwę angielską w nawiasie', () => {
    const all = texts.join('\n');
    for (const [term, en] of [
      ['hipoteza zerowa', 'null hypothesis'],
      ['wartość p', 'p-value'],
      ['wymienialność', 'exchangeability'],
      ['test permutacyjny', 'permutation test'],
    ]) {
      const i = all.indexOf(`[[${term}`);
      expect(i, term).toBeGreaterThanOrEqual(0);
      expect(all.slice(i, i + 80), term).toContain(`(${en})`);
    }
  });

  it('ściąga: wzory słowne, symbole, terminy, Python (scipy + numpy + sesje), BigQuery (agregacja + czysty SQL), C# (Fisher–Yates z ziarnem), odnośniki', () => {
    const sheet = lesson.sheet;
    expect(sheet.words.find((w) => w.name === 'wartość p')?.formula).toBe('(liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1)');
    expect(sheet.symbols!.length).toBeGreaterThanOrEqual(3);
    const py = sheet.python.map((s) => s.code).join('\n');
    expect(py).toContain('stats.permutation_test');
    expect(py).toContain('rng.permutation');
    expect(py).toContain('groupby("sesja")');
    const scipyNote = sheet.python[0].note!;
    expect(scipyNote).toContain('dwukrotność mniejszej');
    // komentarz w kodzie wskazuje zapytanie z zakładki SQL, a nie „poprzedni przykład”
    expect(sheet.python[3].code).toContain('z zakładki SQL');
    expect(sheet.python[3].code).not.toContain('POPRZEDNIEGO');
    expect(scipyNote).toContain('+1');
    const sql = sheet.sql.map((s) => s.code).join('\n');
    expect(sql).toContain('GROUP BY sesja_id');
    expect(sql).toContain('GENERATE_ARRAY');
    expect(sql).toContain('RAND()');
    expect(sheet.sql[1].note).toMatch(/kosztown/);
    const cs = sheet.csharp!.map((s) => s.code).join('\n');
    expect(cs).toMatch(/new Random\(\d+\)/);
    expect(cs).toContain('Fisher–Yates');
    for (const id of ['2.7', '6.5', '7.5', '11.4', '11.7']) expect(sheet.links.map((l) => l.lessonId), id).toContain(id);
    for (const s of [...sheet.python, ...sheet.sql, ...sheet.csharp!]) {
      expect(s.code, s.title).not.toMatch(/\t/);
      expect(s.code, s.title).not.toMatch(/[ ]+$/m);
    }
  });
});

// ───────────────────────────── układ podpisów ─────────────────────────────

/** Szacunkowy prostokąt podpisu na ekranie (piksele). */
interface Box {
  key: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const CHAR_PX: Record<string, number> = { value: 8.6, title: 8.0, normal: 7.0, muted: 6.6 };
const FONT_PX: Record<string, number> = { value: 15, title: 14, normal: 13, muted: 12 };

function projector(cam: CameraSpec, W: number, H: number): (p: Vec3) => [number, number] {
  const aspect = W / H;
  if (cam.mode === 'ortho') {
    const vh = Math.max(cam.viewHeight ?? 12, (cam.viewWidth ?? 0) / aspect);
    const vw = vh * aspect;
    return (p) => [W / 2 + ((p[0] - cam.target[0]) / vw) * W, H / 2 - ((p[1] - cam.target[1]) / vh) * H];
  }
  const fov = ((cam.fov ?? 40) * Math.PI) / 180;
  const t = cam.target;
  let pos: Vec3 = [...cam.position];
  const dist = Math.hypot(pos[0] - t[0], pos[1] - t[1], pos[2] - t[2]);
  const visible = 2 * dist * Math.tan(fov / 2) * aspect;
  if (cam.viewWidth && visible < cam.viewWidth) {
    const k = cam.viewWidth / visible;
    pos = [t[0] + (pos[0] - t[0]) * k, t[1] + (pos[1] - t[1]) * k, t[2] + (pos[2] - t[2]) * k];
  }
  const norm = (v: Vec3): Vec3 => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const f = norm([t[0] - pos[0], t[1] - pos[1], t[2] - pos[2]]);
  const r = norm([f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0]);
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const tan = Math.tan(fov / 2);
  return (p) => {
    const d: Vec3 = [p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
    const y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
    return [((x / (z * tan * aspect) + 1) / 2) * W, ((1 - y / (z * tan)) / 2) * H];
  };
}

function labelBoxes(spec: SceneSpec, W: number, H: number): Box[] {
  const proj = projector(spec.camera, W, H);
  const out: Box[] = [];
  for (const a of spec.actors) {
    if (a.kind !== 'labels') continue;
    for (const it of a.items as LabelItem[]) {
      const style = it.style ?? 'normal';
      const w = it.text.length * CHAR_PX[style];
      const h = FONT_PX[style] * 1.25;
      const [px, py] = proj(it.pos);
      const anchor = it.anchor ?? 'center';
      const x0 = anchor === 'left' ? px : anchor === 'right' ? px - w : px - w / 2;
      const y0 = anchor === 'top' ? py : anchor === 'bottom' ? py - h : py - h / 2;
      out.push({ key: `${a.id}/${String(it.key)}`, x0, x1: x0 + w, y0, y1: y0 + h });
    }
  }
  return out;
}

function expectNoOverlap(spec: SceneSpec, W: number, H: number, where: string): void {
  const boxes = labelBoxes(spec, W, H);
  for (const b of boxes) {
    expect(b.x0, `${where}: podpis ${b.key} wychodzi za lewą krawędź`).toBeGreaterThan(-2);
    expect(b.x1, `${where}: podpis ${b.key} wychodzi za prawą krawędź`).toBeLessThan(W + 2);
    expect(b.y0, `${where}: podpis ${b.key} wychodzi za górną krawędź`).toBeGreaterThan(-2);
    expect(b.y1, `${where}: podpis ${b.key} wychodzi za dolną krawędź`).toBeLessThan(H + 2);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1;
      expect(overlap, `${where}: podpisy ${a.key} i ${b.key} nachodzą na siebie`).toBe(false);
    }
  }
}

describe('lekcja 7.1: podpisy w scenach nie nachodzą na siebie i mieszczą się w kadrze (szacunek w pikselach)', () => {
  it('kroki (684 × 631) na kilku ziarnach, z zaznaczonym zakresem predykcji', { timeout: 600_000 }, () => {
    for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 12345]) {
      const { views } = runSteps(lesson, seed, {}, { [PREDICT_RANGE]: [-1.5, 1.5] });
      views.forEach((v, i) => expectNoOverlap(v, 684, 631, `ziarno ${seed}, pozycja ${i}`));
    }
    for (const m of ['mean', 'p95']) {
      const { views } = runSteps(lesson, DEFAULT, { measure: m });
      expectNoOverlap(views[views.length - 1], 684, 631, `krok 10, miara ${m}`);
    }
  });

  it('piaskownica (684 × 631) — wartości domyślne, skrajne i po akcji', { timeout: 600_000 }, () => {
    const variants: Params[] = [{}, { perGroup: 10 }, { perGroup: 160 }, { spread: 0.5 }, { spread: 8, shape: 'longTail' }, { effect: -4 }, { effect: 2 }, { measure: 'p95' }];
    for (const p of variants) {
      const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...p });
      const s = lesson.sandbox.init(env);
      expectNoOverlap(lesson.sandbox.view(s, env), 684, 631, `piaskownica ${JSON.stringify(p)}`);
    }
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const g = lesson.sandbox.actions![0].run(lesson.sandbox.init(env), env);
    let st = g.next();
    while (!st.done) st = g.next();
    expectNoOverlap(lesson.sandbox.view(st.value, env), 684, 631, 'piaskownica po akcji');
  });

  it('pułapki (667 × 450) na obu ustawieniach, przed i po akcji', { timeout: 600_000 }, () => {
    for (const trap of lesson.traps) {
      const def = trap.demo!.params[0];
      const values = def.kind === 'toggle' ? [true, false] : def.options!.map((o) => o.value);
      for (const val of values) {
        for (const seed of [DEFAULT, 2]) {
          const env = makeEnv(seed, { [def.id]: val });
          const s = trap.demo!.init(env);
          expectNoOverlap(trap.demo!.view(s, env), 667, 450, `${trap.id} = ${String(val)}, ziarno ${seed}`);
        }
        const env = makeEnv(DEFAULT, { [def.id]: val });
        const g = trap.demo!.actions![0].run(trap.demo!.init(env), env);
        let st = g.next();
        while (!st.done) st = g.next();
        expectNoOverlap(trap.demo!.view(st.value, env), 667, 450, `${trap.id} = ${String(val)} po akcji`);
      }
    }
  });

  it('sceny zadań (624 × 470)', { timeout: 600_000 }, () => {
    const z3 = lesson.tasks.find((t) => t.id === '7.1-z3') as PredictTask;
    const z4 = lesson.tasks.find((t) => t.id === '7.1-z4') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, {});
      expectNoOverlap(z3.demo!.view(z3.demo!.init(env), env), 624, 470, `zadanie 3, ziarno ${seed}`);
      for (const imp of [0, 1.5, 2.7, 4]) {
        const e2 = makeEnv(seed, { improvement: imp });
        expectNoOverlap(z4.demo.view(z4.demo.init(e2), e2), 624, 470, `zadanie 4, poprawa ${imp}, ziarno ${seed}`);
      }
    }
  });
});

// ───────────────────────────── po przeglądzie: rachunki w tekstach, tytuły, zdania zależne od losu ─────────────────────────────

/** Liczba po polsku: minus U+2212, spacja U+202F w tysiącach, przecinek dziesiętny. */
const NUM = '[−-]?\\d+(?:\\u202f\\d{3})*(?:,\\d+)?';
const ARITH = new RegExp(`(?<![\\d,/])(${NUM}(?: [×+−/] ${NUM})+) = (${NUM})(?![\\d,])`, 'g');

/** Każde działanie „a × b = c”, „a + b = c”, „a / b = c”, „a − b = c” w tekście: wynik z pokazanych liczb, zaokrąglony jak c. */
function expectArithmetic(text: string, where: string): number {
  let found = 0;
  for (const m of text.matchAll(ARITH)) {
    const toks = m[1].split(' ');
    // najpierw × i /, potem + i −
    const vals: number[] = [shown(toks[0])];
    const ops: string[] = [];
    for (let i = 1; i < toks.length; i += 2) {
      const op = toks[i];
      const v = shown(toks[i + 1]);
      if (op === '×') vals[vals.length - 1] *= v;
      else if (op === '/') vals[vals.length - 1] /= v;
      else {
        ops.push(op);
        vals.push(v);
      }
    }
    let v = vals[0];
    ops.forEach((op, i) => (v = op === '+' ? v + vals[i + 1] : v - vals[i + 1]));
    const c = m[2];
    expect(round(v, decimals(c)), `${where}: „${m[0]}”`).toBeCloseTo(shown(c), 9);
    found++;
  }
  return found;
}

describe('lekcja 7.1: działania zapisane w tekstach dają zapisany wynik', () => {
  it('podpowiedzi, wyjaśnienia i komentarze predykcji oraz zadań (ziarna 1–10 i domyślne)', { timeout: 600_000 }, () => {
    let found = 0;
    const statics: string[] = [];
    const add = (t: (typeof lesson.tasks)[number]): void => {
      statics.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'studium') {
        statics.push(t.intro);
        t.stages.forEach(add);
      }
      if (t.kind === 'liczbowe') statics.push(...t.solution);
    };
    lesson.tasks.forEach(add);
    const predict = lesson.steps[stepIndex('tysiace') - 1].predict!;
    statics.push(predict.prompt, predict.explanation, ...predict.hints);
    for (const t of lesson.traps) statics.push(t.body, t.watch ?? '');
    statics.forEach((t, i) => (found += expectArithmetic(t, `tekst stały ${i}`)));
    // podpowiedź 3 zadania 4: dokładnie ten rachunek, który był błędny (2,80 × 0,87 = 2,43)
    const z4 = lesson.tasks.find((t) => t.id === '7.1-z4') as ManipulationTask;
    expect(z4.hints[2]).toContain('2,80 × 0,87 = 2,44 ms');

    const z3 = lesson.tasks.find((t) => t.id === '7.1-z3') as PredictTask;
    for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const env = makeEnv(seed, {});
      const w = z3.demo!.init(env);
      for (const ans of ['dwa', 'cztery', 'bez-zmian']) for (const d of gradePredict(z3, ans, w, env).details) found += expectArithmetic(richToPlain(d), `zadanie 3, ziarno ${seed}`);
      for (const f of z3.demo!.formulas!(w, env)) if (f.note) found += expectArithmetic(f.note, `zadanie 3, wzór, ziarno ${seed}`);
    }
    expect(found).toBeGreaterThan(15);
  });

  it('teksty kroków (what, why, uwagi do wzorów) na ziarnach 1–20', { timeout: 600_000 }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const texts = [resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env)];
        for (const f of step.formulas?.(states[k + 1], env) ?? []) if (f.note) texts.push(f.note);
        texts.forEach((t) => expectArithmetic(richToPlain(t), `ziarno ${seed}, krok ${step.id}`));
      });
    }
  });
});

describe('lekcja 7.1: tytuły bez liczb wpisanych na sztywno', () => {
  it('żaden literał „title:” w plikach lekcji nie zawiera cyfr (poza numerami lekcji); liczby tylko przez ${…}', () => {
    const sources = import.meta.glob<string>('../../src/lessons/7.1/*.ts', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(7);
    const bad: string[] = [];
    for (const [file, src] of Object.entries(sources)) {
      for (const m of src.matchAll(/\btitle:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        const literal = m[2].replace(/\$\{[^}]*\}/g, '').replace(/\b\d+\.\d+\b/g, '');
        if (/\d/.test(literal)) bad.push(`${file}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('tytuły zadań 4 i 5 zgadzają się z liczbami z ich treści', () => {
    const z4 = lesson.tasks.find((t) => t.id === '7.1-z4')!;
    const z5 = lesson.tasks.find((t) => t.id === '7.1-z5') as FindErrorTask;
    expect(z4.title).toBe('Najmniejszy efekt wykrywany w 80 na 100');
    expect(z4.prompt).toContain('w co najmniej 80 na 100 eksperymentów');
    expect(z5.title).toBe('„Na 97% build poprawił”');
    expect(z5.segments.find((s) => s.id === 's3')!.text).toContain('na 97% build');
  });
});

describe('lekcja 7.1: zdania pułapek prawdziwe na wielu ziarnach (1–30)', () => {
  it('skład: tekst nie obiecuje równych średnich w klasach — mówi o losowych różnicach i zerowej prawdziwej zmianie', () => {
    const watch = lesson.traps[2].watch!;
    expect(watch).not.toMatch(/prawie takie same/);
    expect(watch).toContain('w obie strony');
    expect(watch).toContain(`Prawdziwa zmiana w każdej klasie wynosi 0 ms`);
    const truth = beforeAfterTruth(withConfounds({ buildEffectMs: 0 }, { mix: true }));
    expect(truth.parts.build).toBe(0);
    expect(watch).toContain(`(${truth.parts.mix.toFixed(2).replace('-', '−').replace('.', ',')} ms)`);
    // na wielu ziarnach różnice w klasach naprawdę bywają w obie strony — stąd ostrożne sformułowanie
    let up = 0;
    let down = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = lesson.traps[2].demo!.init(makeEnv(seed, { on: true })) as { values: Float64Array; perGroup: number; hardware: Uint8Array };
      for (let k = 0; k < 3; k++) {
        const b = Array.from(s.values).filter((_, i) => i < s.perGroup && s.hardware[i] === k);
        const a = Array.from(s.values).filter((_, i) => i >= s.perGroup && s.hardware[i] === k);
        if (!a.length || !b.length) continue;
        if (avg(a) > avg(b)) up++;
        else down++;
      }
    }
    expect(up).toBeGreaterThan(10);
    expect(down).toBeGreaterThan(10);
  });

  it('liczebność: „prawdziwa różnica zwykle daleko poza histogramem” przy tasowaniu próbek; sesje dają większe p', { timeout: 600_000 }, () => {
    const watch = lesson.traps[3].watch!;
    expect(watch).toContain('zwykle daleko poza nim');
    expect(watch).toContain('rozstrzyga seria');
    let rare = 0;
    let sessionsLarger = 0;
    const SEEDS_N = 30;
    for (let seed = 1; seed <= SEEDS_N; seed++) {
      const p = (unit: string): number => (lesson.traps[3].demo!.init(makeEnv(seed, { unit })) as { test: { pValue: number } }).test.pValue;
      const pp = p('probki');
      if (pp < 0.05) rare++;
      if (p('sesje') > pp) sessionsLarger++;
    }
    expect(rare / SEEDS_N).toBeGreaterThanOrEqual(2 / 3);
    expect(sessionsLarger / SEEDS_N).toBeGreaterThanOrEqual(0.9);
  });
});

describe('lekcja 7.1: zdania kroków zależne od losu (po przeglądzie)', () => {
  /** Stan po pierwszych `k` krokach — bez liczenia dalszych (szybko). */
  function upTo(seed: number, k: number): { state: State; env: ReturnType<typeof makeEnv> } {
    const env = makeEnv(seed, defaultParams(lesson.params));
    let state = lesson.setup(env);
    for (let i = 0; i < k; i++) state = lesson.steps[i].apply(state, env);
    return { state, env };
  }

  it('krok 3: różnica z jednego tasowania bliska zera nie daje zdania „wyszła 0,00 ms, a nie zero” (ziarna 1–250)', { timeout: 600_000 }, () => {
    const k = stepIndex('jedno');
    let near = 0;
    for (let seed = 1; seed <= 250; seed++) {
      const { state, env } = upTo(seed, k);
      const why = richToPlain(resolveText(lesson.steps[k - 1].why, state, env));
      const v = state.sessions.values;
      const d = shownMeanOf(groupOf(v, state.shuffles[0], 1)) - shownMeanOf(groupOf(v, state.shuffles[0], 0));
      if (Math.abs(r2(d)) < 0.1) {
        near++;
        expect(why, `ziarno ${seed}`).toContain('prawie zero');
        expect(why, `ziarno ${seed}`).not.toContain('a nie zero');
      } else expect(why, `ziarno ${seed}`).toContain('a nie zero');
    }
    expect(near).toBeGreaterThan(0);
  });

  it('krok 6 przy p ≥ 0,05 nie mówi „to nie jest rzadkie”; krok 9 nie pisze „około 0,0 ms” i nazywa niezgodność p z przedziałem', { timeout: 600_000 }, () => {
    let disagreements = 0;
    for (const seed of [13, 65, 147, DEFAULT, 1, 2]) {
      const { states, env } = runSteps(lesson, seed);
      const s6 = states[stepIndex('p')] as State;
      const why6 = richToPlain(resolveText(lesson.steps[stepIndex('p') - 1].why, s6, env));
      expect(why6).not.toContain('nie jest rzadkie');
      if (s6.test!.pValue >= 0.05) expect(why6).toContain('Nie znaczy to, że build nic nie dał');
      const s9 = states[stepIndex('przedzial')] as State;
      const why9 = richToPlain(resolveText(lesson.steps[stepIndex('przedzial') - 1].why, s9, env));
      expect(why9, `ziarno ${seed}`).not.toMatch(/około [−-]?0,0 ms/);
      const lo = pct(s9.boot!, 2.5);
      const hi = pct(s9.boot!, 97.5);
      const zeroInside = lo <= 0 && hi >= 0;
      const disagree = s9.test!.pValue < 0.05 === zeroInside;
      if (disagree) disagreements++;
      expect(why9.includes('mówią co innego'), `ziarno ${seed}`).toBe(disagree);
    }
    expect(disagreements).toBeGreaterThan(0); // ziarna 13 i 147 z przeglądu: p > 0,05, przedział poniżej zera
  });

  it('krok 7: przy dodatniej różnicy druga strona to poprawa', { timeout: 600_000 }, () => {
    let seed = 1;
    while (seed < 2000) {
      const { state } = upTo(seed, 1);
      const v = state.sessions.values;
      if (avg(Array.from(v).slice(N_PER)) > avg(Array.from(v).slice(0, N_PER))) break;
      seed++;
    }
    const { states, env } = runSteps(lesson, seed);
    const why = richToPlain(resolveText(lesson.steps[stepIndex('strony') - 1].why, states[stepIndex('strony')], env));
    expect(why, `ziarno ${seed}`).toContain('Build mógł też poprawić czas klatki');
    const def = runSteps(lesson, DEFAULT);
    expect(richToPlain(resolveText(lesson.steps[stepIndex('strony') - 1].why, def.states[stepIndex('strony')], def.env))).toContain('Build mógł też pogorszyć czas klatki');
  });

  it('krok 10: przy medianie i 95. percentylu tekst mówi, że prawdziwa zmiana jest ta sama, a różnica p bierze się z losu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    // świat: build przesuwa każdą sesję o tyle samo — prawdziwa zmiana każdej miary jest równa efektowi
    for (const m of ['median', 'p95', 'mean']) {
      const { states, env } = runSteps(lesson, DEFAULT, { measure: m });
      const s = states[states.length - 1];
      const why = richToPlain(resolveText(lesson.steps[lesson.steps.length - 1].why, s, env));
      if (m === 'mean') expect(why).not.toContain('build skraca klatkę każdej sesji o tyle samo');
      else {
        expect(why).toContain('build skraca klatkę każdej sesji o tyle samo');
        expect(why).toContain('z 40 sesji skacze między powtórzeniami bardziej niż średnia');
      }
    }
  });

  it('zadanie 3: „prawie tyle samo” tylko przy prawie równych rozrzutach sesji (ziarna 1–25)', { timeout: 600_000 }, () => {
    const z3 = lesson.tasks.find((t) => t.id === '7.1-z3') as PredictTask;
    for (let seed = 1; seed <= 25; seed++) {
      const env = makeEnv(seed, {});
      const w = z3.demo!.init(env) as WidthState;
      const comment = richToPlain(gradePredict(z3, 'dwa', w, env).details[0]);
      const ratio = (2 * r2(w.sdSmall)) / r2(w.sdLarge);
      if (Math.abs(r2(ratio) - 2) < 0.05) expect(comment, `ziarno ${seed}`).toContain('prawie tyle samo');
      else expect(comment, `ziarno ${seed}`).toContain(`z tymi rozrzutami rachunek daje ${String(r2(ratio)).replace('.', ',')}`);
    }
  });
});

describe('lekcja 7.1: histogram — przedziały lustrzane i przycięte ogony (po przeglądzie)', () => {
  it('wyróżnione tasowania to dokładnie te, które test liczy jako skrajne — także przy remisach mediany', { timeout: 600_000 }, () => {
    for (const seed of [DEFAULT, 1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, { measure: 'median' });
      const t = (states[states.length - 1] as State).measureTest!;
      const bins = measureBins(t);
      let highlighted = 0;
      for (const [j, c] of binCountsOf(t.diffs, t.diffs.length, bins)) if (isExtremeBin(j, bins, 'two')) highlighted += c;
      expect(highlighted, `ziarno ${seed}`).toBe(countTwo(t.diffs, t.observed, t.tolerance));
    }
  });

  it('różnice spoza osi nie rysują się jedna na drugiej: każde położenie klocka histogramu jest jedno', { timeout: 600_000 }, () => {
    for (const seed of [DEFAULT, 1, 2]) {
      for (const m of ['median', 'p95']) {
        const { views } = runSteps(lesson, seed, { measure: m });
        const h = views[views.length - 1].actors.find((a) => a.id === 'histogram');
        if (!h || h.kind !== 'blocks') throw new Error('brak histogramu');
        const pos = h.items.map((it) => it.pos.map((x) => x.toFixed(6)).join('|'));
        expect(new Set(pos).size, `ziarno ${seed}, ${m}`).toBe(pos.length);
        expect(new Set(h.items.map((it) => it.key)).size).toBe(h.items.length);
      }
    }
  });

  it('binIndex: przedziały lustrzane, −|x| i +|x| na krawędzi w przedziałach skrajnych', () => {
    const w = 0.25;
    expect(binIndex(0.5, w)).toBe(2); // [0,50; 0,75)
    expect(binIndex(-0.5, w)).toBe(-3); // (−0,75; −0,50]
    expect(binIndex(0, w)).toBe(0);
    expect(binIndex(-0.1, w)).toBe(-1);
    const bins = { w, half: 4, edge: 2 };
    expect(isExtremeBin(binIndex(0.5, w), bins, 'two')).toBe(true);
    expect(isExtremeBin(binIndex(-0.5, w), bins, 'two')).toBe(true);
    expect(isExtremeBin(binIndex(-0.49, w), bins, 'two')).toBe(false);
  });
});

describe('lekcja 7.1: aktorzy animacji nie znikają i nie pojawiają się skokowo przy końcach (po przeglądzie)', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, { [PREDICT_RANGE]: [-1.8, 1.8] });
  const ids = (spec: SceneSpec): Set<string> => new Set(spec.actors.map((a) => a.id));
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    it(`krok ${step.id}: tuż po starcie są wszyscy aktorzy wspólni dla obu obrazów, tuż przed końcem — ci sami co w obrazie po kroku`, () => {
      const frame = step.animate!.frame;
      const before = ids(views[k]);
      const after = ids(views[k + 1]);
      const start = ids(frame(states[k], states[k + 1], 1e-6, env));
      for (const id of before) if (after.has(id)) expect(start.has(id), `t ≈ 0: brak „${id}”`).toBe(true);
      expect([...ids(frame(states[k], states[k + 1], 1 - 1e-6, env))].sort()).toEqual([...after].sort());
    });
  });
  it('krok 4: kreski miar i klamra widoczne przez całą animację', () => {
    const k = stepIndex('dziesiec') - 1;
    for (let i = 1; i < 60; i++) {
      const spec = lesson.steps[k].animate!.frame(states[k], states[k + 1], i / 60, env);
      expect(ids(spec).has('znaczniki'), `t = ${i / 60}`).toBe(true);
    }
  });
});

// ───────────────────────────── po przejściu w przeglądarce ─────────────────────────────

describe('lekcja 7.1: poprawki po przejściu w przeglądarce', () => {
  const labelsOf = (spec: SceneSpec, id: string): LabelItem[] => {
    const a = spec.actors.find((x) => x.id === id);
    return a && a.kind === 'labels' ? a.items : [];
  };

  /**
   * Podpis klamry („różnica …”) i podpis miary „po” stoją prawie na tej samej wysokości — muszą rozchodzić się
   * w przeciwne strony od kresek (w przeglądarce nachodziły na siebie o 3 px przy „po” na lewo od „przed”).
   */
  function checkMarks(spec: SceneSpec, where: string): number {
    const items = labelsOf(spec, 'znaczniki-podpisy');
    const po = items.find((l) => l.key === 'miara-po');
    const diff = items.find((l) => l.key === 'roznica');
    if (!po || !diff) return 0;
    expect(po.anchor, where).not.toBe(diff.anchor);
    // napis zakotwiczony z prawej rośnie w lewo — musi stać na lewo od napisu, który rośnie w prawo
    if (diff.anchor === 'right') expect(diff.pos[0], where).toBeLessThan(po.pos[0]);
    else expect(diff.pos[0], where).toBeGreaterThan(po.pos[0]);
    return 1;
  }

  it('kroki: podpis klamry i podpis miary „po” po przeciwnych stronach (ziarna 1–20, trzy miary)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let checked = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const m of ['median', 'p95', 'mean']) {
        const { views } = runSteps(lesson, seed, { measure: m });
        views.forEach((v, i) => (checked += checkMarks(v, `ziarno ${seed}, ${m}, obraz ${i}`)));
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('piaskownica: to samo przy skrajnych ustawieniach suwaków', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    for (const p of [{}, { effect: -4, spread: 0.5, measure: 'p95' }, { effect: 2, perGroup: 10, spread: 8, shape: 'longTail', measure: 'median' }, { effect: -4, perGroup: 160, spread: 8, shape: 'longTail', measure: 'p95', resamples: 100 }] as Params[]) {
      for (const seed of [1, 2, DEFAULT]) {
        const env = makeEnv(seed, { ...defaultParams(sb.params), ...p });
        expect(checkMarks(sb.view(sb.init(env), env), `${JSON.stringify(p)}, ziarno ${seed}`)).toBe(1);
      }
    }
  });

  it('podpisy prawdziwej różnicy i lustra stoją nad najwyższym stosem histogramu (poza krokiem z przedziałem)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { views } = runSteps(lesson, DEFAULT);
    for (const [i, v] of views.entries()) {
      const hist = v.actors.find((a) => a.id === 'histogram');
      const labels = labelsOf(v, 'histogram-podpisy').filter((l) => l.key === 'prawdziwa' || l.key === 'lustro');
      if (!hist || hist.kind !== 'blocks' || labels.length === 0) continue;
      const interval = labelsOf(v, 'histogram-podpisy').some((l) => l.key === 'przedzial-od');
      const top = Math.max(...hist.items.map((it) => it.pos[1] + (Array.isArray(it.size) ? it.size[1] : it.size) / 2));
      for (const l of labels) if (!interval) expect(l.pos[1], `obraz ${i}, ${l.key}`).toBeGreaterThan(top);
    }
  });

  it('wąskie histogramy (piaskownica, pułapki) mają najwyżej 7 kresek osi różnicy (wcześniej bywało 11 i podpisy nachodziły)', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), effect: 0, spread: 0.5, perGroup: 10, measure: 'p95', resamples: 100 });
    const axis = sb.view(sb.init(env), env).actors.find((a) => a.id === 'os-roznicy');
    if (!axis || axis.kind !== 'axis') throw new Error('brak osi różnicy');
    expect(axis.ticks.length).toBeLessThanOrEqual(7);
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const e = makeEnv(DEFAULT, defaultParams(d.params));
      const a = d.view(d.init(e), e).actors.find((x) => x.id === 'os-roznicy');
      if (a && a.kind === 'axis') expect(a.ticks.length, trap.id).toBeLessThanOrEqual(7);
    }
  });

  it('zadanie 3: klocki obu histogramów mieszczą się pod klamrą „środkowe 95%” (ziarna 1–10)', { timeout: 600_000 }, () => {
    const z3 = lesson.tasks.find((t) => t.id === '7.1-z3') as PredictTask;
    for (let seed = 1; seed <= 10; seed++) {
      const env = makeEnv(seed, {});
      const spec = z3.demo!.view(z3.demo!.init(env), env);
      const brackets = spec.actors.find((a) => a.id === 'klamry');
      if (!brackets || brackets.kind !== 'lines') throw new Error('brak klamer');
      for (const [suffix, key] of [['gora', 'szer-mala-k'], ['dol', 'szer-duza-k']]) {
        const h = spec.actors.find((a) => a.id === `histogram-${suffix}`);
        if (!h || h.kind !== 'blocks') throw new Error('brak histogramu');
        const top = Math.max(...h.items.map((it) => it.pos[1] + (Array.isArray(it.size) ? it.size[1] : it.size) / 2));
        const bracketY = brackets.series.find((s) => s.key === key)!.points[0][1];
        expect(top, `ziarno ${seed}, ${suffix}`).toBeLessThan(bracketY - 0.1);
      }
    }
  });

  it('krok 10: zdanie o wyższej/niższej wartości p mówi o sesjach, o które pyta miara', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 1, 2, 3]) {
      for (const m of ['median', 'p95']) {
        const { states, env } = runSteps(lesson, seed, { measure: m });
        const why = richToPlain(resolveText(lesson.steps[lesson.steps.length - 1].why, states[states.length - 1], env));
        if (m === 'p95') {
          expect(why).toMatch(/p nie znaczy tu „najwolniejsze sesje/);
          expect(why).not.toContain('typowa sesja');
        } else expect(why).toMatch(/p nie znaczy tu „typowa sesja/);
      }
    }
  });

  it('podpisy w kadrze i bez nachodzenia: piaskownica na skrajach (sito kontroli), scena zadania 7.1-z3, pierwszy krok', async () => {
    const { labelProblems, AREA } = await import('../engine/sceneChecks');
    const all: string[] = [];
    const variants: Params[] = [{}, { spread: 0.5 }, { measure: 'p95' }, { effect: -4 }, { effect: 2 }, { perGroup: 10 }, { resamples: 100 }];
    for (const p of variants) {
      const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...p });
      const s = lesson.sandbox.init(env);
      all.push(...labelProblems(lesson.sandbox.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(p)}`));
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: Demo<unknown> }).demo;
      if (t.id !== '7.1-z3' || !demo) continue;
      const env = makeEnv(DEFAULT, defaultParams(demo.params));
      all.push(...labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id));
    }
    const { views } = runSteps(lesson, DEFAULT);
    all.push(...labelProblems(views[0], AREA.kroki.W, AREA.kroki.H, 'pytanie lekcji'), ...labelProblems(views[1], AREA.kroki.W, AREA.kroki.H, 'krok 1'));
    expect(all).toEqual([]);
  });

  it('kroki z animacją mają zdanie na czas animacji (lead), bez wyniku kroku', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.lead, step.id).toBeDefined();
      const lead = richToPlain(resolveText(step.animate.lead!, states[k], env));
      expect(lead.length, step.id).toBeGreaterThan(20);
      // żadnej liczby z milisekundami — wynik pokazuje dopiero scena
      expect(lead, step.id).not.toMatch(/\d\s*ms/);
    });
  });

  it('opisy kolorów nie zależą od motywu: żadnego „czarny/biały” w podpisach i tekstach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    const texts: string[] = views.map((v) => v.caption ?? '');
    lesson.steps.forEach((s, k) => texts.push(richToPlain(resolveText(s.what, states[k + 1], env)), richToPlain(resolveText(s.why, states[k + 1], env))));
    for (const trap of lesson.traps) {
      texts.push(trap.body, trap.watch ?? '');
      const d = trap.demo!;
      for (const p of [{}, { on: false }, { unit: 'sesje' }] as Params[]) {
        const e = makeEnv(DEFAULT, { ...defaultParams(d.params), ...p });
        texts.push(d.view(d.init(e), e).caption ?? '');
      }
    }
    for (const t of texts) for (const w of t.toLowerCase().split(/[^a-ząćęłńóśźż]+/)) expect(['czarny', 'czarna', 'czarne', 'biały', 'biała', 'białe'], t).not.toContain(w);
  });

  it('zadanie 4: przy zerowej poprawie status mówi o fałszywych alarmach, a nie o „wykrytym efekcie”', () => {
    const z4 = lesson.tasks.find((t) => t.id === '7.1-z4') as ManipulationTask;
    const env = makeEnv(DEFAULT, { improvement: 0 });
    const plain = richToPlain(z4.check(z4.demo.init(env), env).status);
    expect(plain).toContain('fałszywe alarmy');
    expect(plain).not.toContain('wykrył efekt');
    expect(plain).toContain('Zwiększ poprawę');
  });

  it('zadanie 7, etap 3: opcje bez własnego cudzysłowu (silnik sam bierze je w „…”)', () => {
    const z7 = lesson.tasks.find((t) => t.id === '7.1-z7');
    if (!z7 || z7.kind !== 'studium') throw new Error('brak studium');
    const c = z7.stages.find((s) => s.id === '7.1-z7-c');
    if (!c || c.kind !== 'wybor') throw new Error('brak etapu 3');
    for (const o of c.options) expect(o.text.startsWith('„'), o.id).toBe(false);
  });
});
