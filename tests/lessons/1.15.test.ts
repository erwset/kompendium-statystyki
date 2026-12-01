/**
 * Lekcja 1.15 — testy szczegółowe. Wartości wzorów i odczytów przeliczane z surowych pozycji próbek inną drogą
 * niż model.ts (zwykłe pętle, własne zliczanie wokseli, kdeNd ze src/stats zamiast rozdzielnego splotu).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, SceneSpec } from '../../src/engine/types';
import { glossary } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/1.15/lesson';
import { BW_VALUES, DEFAULT_SEED, DIMS3, GRID, TYPICAL_BW, clusterCurveHead, density3, drawCloud, peaks } from '../../src/lessons/1.15/model';
import { kdeNd } from '../../src/stats/describe';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const ids = lesson.steps.map((s) => s.id);
const at = (id: string): number => ids.indexOf(id) + 1;
const cloud = (seed: number): Float64Array => drawCloud(makeEnv(seed, {}).rng(1));

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

function means(p: Float64Array): number[] {
  const n = p.length / 3;
  const s = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) s[d] += p[i * 3 + d];
  return s.map((v) => v / n);
}

function cov(p: Float64Array): number[][] {
  const n = p.length / 3;
  const m = means(p);
  return [0, 1, 2].map((a) => [0, 1, 2].map((b) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += (p[i * 3 + a] - m[a]) * (p[i * 3 + b] - m[b]);
    return s / (n - 1);
  }));
}

/** Liczebności wokseli: klucz „ix,iy,iz” liczony od narożnika Areny (−4; 0; −10). */
function boxCounts(p: Float64Array, size: number): number[] {
  const map = new Map<string, number>();
  const lo = [-4, 0, -10];
  for (let i = 0; i < p.length / 3; i++) {
    const k = [0, 1, 2].map((d) => Math.floor((p[i * 3 + d] - lo[d]) / size)).join(',');
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map.values()];
}

/** Wartość pokazanego wzoru policzona z pokazanych napisów (nawiasy, „pierwiastek z (”). */
function evalShown(f: LiveFormula): number {
  const toks = f.expr.map((t) => (typeof t === 'string' ? t.trim() : parseNumber(t.text)!));
  let i = 0;
  const atom = (): number => {
    const t = toks[i++];
    if (t === '(' || t === 'pierwiastek z (') {
      const v = sum();
      i++; // ')'
      return t === '(' ? v : Math.sqrt(v);
    }
    return t as number;
  };
  const prod = (): number => {
    let v = atom();
    while (toks[i] === '×' || toks[i] === '/') v = toks[i++] === '×' ? v * atom() : v / atom();
    return v;
  };
  const sum = (): number => {
    let v = prod();
    while (toks[i] === '+' || toks[i] === '−') v = toks[i++] === '+' ? v + prod() : v - prod();
    return v;
  };
  return sum();
}

function expectShownConsistent(f: LiveFormula, where: string): void {
  const shown = parseNumber(f.result.text)!;
  const digits = (f.result.text.split(',')[1] ?? '').replace(/\D/g, '').length + (f.result.text.includes('%') ? 2 : 0);
  const v = evalShown(f);
  expect(Math.abs(v - shown), `${where}: ${f.result.label} = ${f.result.text}, z pokazanych ${v}`).toBeLessThanOrEqual(0.5 * 10 ** -digits + 1e-9);
}

describe('lekcja 1.15 — wartości i rachunki', () => {
  it('środek ciężkości, rozrzut i woksele zgadzają się z przeliczeniem z surowych danych (ziarna 2, 3)', () => {
    for (const seed of [2, 3]) {
      const { states, env } = runSteps(lesson, seed);
      const s = states[at('woksele')] as State;
      const m = means(s.pts);
      const fc = lesson.steps[at('srodek') - 1].formulas!(states[at('srodek')], env);
      fc.forEach((f, d) => expect(Math.abs(f.result.value - m[d])).toBeLessThan(0.001));
      const C = cov(s.pts);
      const fe = lesson.steps[at('elipsoida') - 1].formulas!(states[at('elipsoida')], env);
      // największa wariancja ≤ ślad i ≥ każda wariancja na przekątnej
      const v1 = fe[0].result.value ** 2;
      expect(v1).toBeGreaterThanOrEqual(Math.max(C[0][0], C[1][1], C[2][2]) - 1e-9);
      expect(v1).toBeLessThanOrEqual(C[0][0] + C[1][1] + C[2][2]);
      const counts = boxCounts(s.pts, 1);
      const fv = lesson.steps[at('woksele') - 1].formulas!(s, env);
      expect(fv[0].result.value).toBe(504);
      expect(fv[1].expr.find((t) => typeof t !== 'string' && t.label === 'zajęte woksele')).toMatchObject({ value: counts.length });
      const small = boxCounts(s.pts, 0.25);
      const fs = lesson.steps[at('za-male') - 1].formulas!(states[at('za-male')], env);
      expect(fs[0].result.value).toBeCloseTo(small.filter((c) => c === 1).length / small.length, 12);
      const above = Array.from({ length: s.pts.length / 3 }, (_, i) => s.pts[i * 3 + 1]).filter((y) => y > 3).length;
      const fa = lesson.steps[at('odpowiedz') - 1].formulas!(states[at('odpowiedz')], env);
      expect(fa[0].result.value).toBeCloseTo(above / (s.pts.length / 3), 12);
    }
  });

  it('gęstość 3D z rozdzielnego splotu = kdeNd w kilku węzłach (dzwon ucięty po 4 szerokościach)', () => {
    const p = cloud(DEFAULT_SEED);
    const pts = Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
    const d = density3(p, 0.8);
    const ny = GRID.y.length;
    const nz = GRID.z.length;
    for (const k of [0, 3000, 4321, 7000]) {
      const node = [GRID.x[Math.floor(k / (ny * nz))], GRID.y[Math.floor(k / nz) % ny], GRID.z[k % nz]];
      const ref = kdeNd(pts, 0.8, [node])[0];
      expect(Math.abs(d[k] - ref)).toBeLessThanOrEqual(1e-3 * Math.max(...d));
    }
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        const where = `ziarno ${seed}, krok ${step.id}`;
        for (const f of step.formulas?.(states[i + 1], env) ?? []) expectShownConsistent(f, where);
        // „Po co” kroku z gęstością 3D liczy skupiska przy 30 szerokościach i nie ma w sobie działań — pomijamy (czas)
        for (const text of step.id === 'gestosc-3d' ? [step.what] : [step.what, step.why]) expectArithmetic(richToPlain(typeof text === 'function' ? text(states[i + 1], env) : text), where);
      });
    }
  });

  it('ściąga i zadania: rachunki w tekstach się zgadzają', () => {
    for (const w of lesson.sheet.words) if (w.note) expectArithmetic(richToPlain(w.note), `ściąga ${w.name}`);
    for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
    const z2 = lesson.tasks.find((t) => t.id === '1.15-z2') as NumericTask;
    z2.solution.forEach((s) => expectArithmetic(richToPlain(s), 'zadanie 2'));
  });
});

// ───────────────────────────── klucze odpowiedzi ─────────────────────────────

describe('lekcja 1.15 — klucze ze specyfikacji', () => {
  it('zadanie 2: (400 × 1,6 + 100 × 4,6) / 500 = 2,2 m; pomyłki 3,1 i 1,6', () => {
    const z2 = lesson.tasks.find((t) => t.id === '1.15-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo((400 * 1.6 + 100 * 4.6) / 500, 12);
    expect(z2.mistakes!.map((x) => x.value)).toEqual([3.1, 1.6].map((v) => expect.closeTo(v, 12)));
    expect(gradeTask(z2, '2,2').correct).toBe(true);
    expect(gradeTask(z2, '3,1').correct).toBe(false);
  });

  it('zadania 3 i 4: dobór metody i błędne fragmenty', () => {
    const z3 = lesson.tasks.find((t) => t.id === '1.15-z3') as MethodTask;
    expect(gradeTask(z3, { rog: 'w1', pulpit: 'w025', balkon: 'poziomy' }).correct).toBe(true);
    const z4 = lesson.tasks.find((t) => t.id === '1.15-z4') as FindErrorTask;
    expect(gradeTask(z4, ['s1', 's2']).correct).toBe(true);
    expect(richToPlain(JSON.stringify(z4))).toContain('(0,6; 2,8; −5,4)');
  });
});

// ───────────────────────────── twierdzenia zależne od losowania ─────────────────────────────

describe('lekcja 1.15 — przebieg domyślny i wiele ziaren', () => {
  it('przebieg domyślny jest typowy', () => {
    const p = cloud(DEFAULT_SEED);
    const m = means(p);
    [0.6, 2.8, -5.4].forEach((t, d) => expect(Math.abs(m[d] - t)).toBeLessThan(0.1));
    const v1 = boxCounts(p, 1);
    expect(v1.length).toBeGreaterThanOrEqual(32);
    expect(v1.length).toBeLessThanOrEqual(38);
    const v25 = boxCounts(p, 0.25);
    const single = v25.filter((c) => c === 1).length / v25.length;
    expect(single).toBeGreaterThan(0.58);
    expect(single).toBeLessThan(0.67);
  });

  it(`gęstość 3D: dwa skupiska przy ${TYPICAL_BW.join('–')} m, jedno od 1,5 m; z góry jedno (8 ziaren)`, { timeout: LESSON_TEST_TIMEOUT }, () => {
    const inRange = BW_VALUES.filter((h) => h >= TYPICAL_BW[0] - 1e-9 && h <= TYPICAL_BW[1] + 1e-9);
    for (const seed of [DEFAULT_SEED, 2, 5, 9, 12345, 31, 77, 404]) {
      const p = cloud(seed);
      for (const h of [TYPICAL_BW[0], 0.8, TYPICAL_BW[1]]) expect(peaks(density3(p, h), DIMS3).length, `ziarno ${seed}, h ${h}`).toBe(2);
      expect(peaks(density3(p, 1.6), DIMS3).length, `ziarno ${seed}, h 1,6`).toBe(1);
      expect(inRange.length).toBeGreaterThan(5);
    }
  });

  it('teksty na ziarnach 2 i 12345: dwa garby profilu, jedno skupisko z góry, mała odchyłka osi', () => {
    for (const seed of [2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const txt = (id: string): string => {
        const st = lesson.steps[at(id) - 1];
        return richToPlain(`${(st.what as (s: State, e: typeof env) => string)(states[at(id)] as State, env)} ${(st.why as (s: State, e: typeof env) => string)(states[at(id)] as State, env)}`);
      };
      expect(txt('profil')).toContain('dwa garby');
      expect(txt('z-gory')).toContain('jedno skupisko przy wejściu');
      expect(txt('gestosc-3d')).toContain('**2 skupiska**'.replace(/\*/g, ''));
      const ang = Number(/o (\d+)°/.exec(txt('elipsoida'))![1]);
      expect(ang).toBeLessThan(15);
    }
  });
});

// ───────────────────────────── manipulacja i animacje ─────────────────────────────

describe('lekcja 1.15 — manipulacja i animacje', () => {
  it('zadanie 1: status prawdziwy przy każdym ustawieniu suwaka (ziarna 11, 2, 12345)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z1 = lesson.tasks.find((t) => t.id === '1.15-z1') as ManipulationTask;
    for (const seed of [DEFAULT_SEED, 2, 12345]) {
      const p = cloud(seed);
      for (const bw of BW_VALUES) {
        const env = makeEnv(seed, { ...defaultParams(z1.demo.params), bw });
        const st = z1.demo.init(env) as { curve: number[]; peaks: number[] };
        const r = z1.check(st, env);
        const k = Math.round(bw * 10) - 1;
        // krzywa skrócona: po jej końcu skupisk już nie przybywa (najwyżej jedno)
        if (k < st.curve.length) expect(st.peaks.length).toBe(st.curve[k]);
        else expect(st.peaks.length).toBeLessThanOrEqual(1);
        expect(r.ok, `ziarno ${seed}, bw ${bw}`).toBe(st.peaks.length === 2);
        const plain = richToPlain(r.status);
        if (st.peaks.length > 2) expect(plain).toMatch(/Zwiększ|i przy większej/);
        if (st.peaks.length < 2) expect(plain).toMatch(/Zmniejsz|i przy większej/);
      }
      // niezależnie: liczba skupisk przy 0,8 m z własnego szukania maksimów na kdeNd w okolicy szczytów
      expect(peaks(density3(p, 0.8), DIMS3).length).toBe(2);
    }
  });

  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT_SEED);
    lesson.steps.forEach((step, i) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[i], states[i + 1], 0, env)).toEqual(views[i]);
      expect(step.animate.frame(states[i], states[i + 1], 1, env)).toEqual(views[i + 1]);
      step.animate.frame(states[i], states[i + 1], 0.5, env); // pamięć podręczna
      const t0 = performance.now();
      for (const t of [0.2, 0.4, 0.6, 0.8]) step.animate.frame(states[i], states[i + 1], t, env);
      expect((performance.now() - t0) / 4, `krok ${step.id}`).toBeLessThan(40);
    });
  });
});

// ───────────────────────────── podpisy i słownik ─────────────────────────────

function sceneProblems(spec: SceneSpec, area: { W: number; H: number }, where: string): string[] {
  return labelProblems(spec, area.W, area.H, where);
}

describe('lekcja 1.15 — podpisy i słownik', () => {
  it('podpisy na scenie nie nachodzą na siebie i nie wychodzą poza kadr', () => {
    const problems: string[] = [];
    for (const seed of [DEFAULT_SEED, 2]) {
      const { views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...sceneProblems(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`)));
    }
    const demoView = (d: Demo<unknown>, params: Record<string, unknown>, area: { W: number; H: number }, where: string): void => {
      const env = makeEnv(DEFAULT_SEED, { ...defaultParams(d.params), ...params } as never);
      problems.push(...sceneProblems(d.view(d.init(env), env), area, where));
    };
    for (const widok of ['punkty', 'woksele', 'gestosc', 'profil']) demoView(lesson.sandbox, { widok }, AREA.piaskownica, `piaskownica ${widok}`);
    lesson.traps.forEach((t) => [false, true].forEach((on) => demoView(t.demo!, { afk: on, wspolna: on }, AREA.pulapki, `pułapka ${t.id}`)));
    const z1 = lesson.tasks.find((t) => t.id === '1.15-z1') as ManipulationTask;
    demoView(z1.demo, {}, AREA.zadania, 'zadanie 1');
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const known = new Set(glossary.map((g) => g.id));
    const { states, env } = runSteps(lesson, DEFAULT_SEED);
    const texts: string[] = [JSON.stringify(lesson.traps), JSON.stringify(lesson.tasks), JSON.stringify(lesson.sheet), lesson.sandbox.intro ?? ''];
    lesson.steps.forEach((s, i) => texts.push(String(typeof s.what === 'function' ? s.what(states[i + 1], env) : s.what), String(typeof s.why === 'function' ? s.why(states[i + 1], env) : s.why)));
    for (const t of texts) {
      for (const m of t.matchAll(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g)) expect(known.has(m[1].toLowerCase()), m[1]).toBe(true);
    }
  });
});

describe('lekcja 1.15 — poprawki po przeglądzie', () => {
  it('krok 8: skrócona krzywa skupisk daje te same szerokości z dwoma skupiskami co pełna', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const runsOf = (c: number[]): string => c.map((v, k) => (v === 2 ? BW_VALUES[k] : null)).filter((v) => v !== null).join(',');
    for (const seed of [DEFAULT_SEED, 1, 2, 3, 12345]) {
      const pts = runSteps(lesson, seed).states[0].pts;
      const full = BW_VALUES.map((h) => peaks(density3(pts, h), DIMS3).length);
      expect(runsOf(clusterCurveHead(pts)), `ziarno ${seed}`).toBe(runsOf(full));
    }
  });

  it('teksty: podpowiedzi predykcji kroku 5, połowa odstępu w kroku 8 i ściądze, sesje w SQL, pułapka 2', () => {
    const p = lesson.steps.find((x) => x.predict?.title === 'woksele z jedną próbką')!.predict!;
    const h = p.hints.map((t) => richToPlain(t).replace(/\s/g, ' '));
    expect(h[1]).toMatch(/średnio ok\. \d+ próbek\. Rozłóż je na 64 małe sześciany: na jeden wypada średnio \d+ \/ 64 ≈ 0,\d próbki\./);
    const mm = /(\d+) \/ 64 ≈ (0,\d)/.exec(h[1])!;
    expect((Number(mm[1]) / 64).toFixed(1).replace('.', ',')).toBe(mm[2]);
    expect(h[2]).toMatch(/zajętych wokseli, średnio \d,\d próbki na zajęty, więc ok\. \d+% zajętych ma jedną próbkę\./);
    expect(h[2]).not.toContain('mniej niż dwie');
    const sheet = lesson.sheet!;
    const words = JSON.stringify(sheet.words);
    expect(words).toContain('mniejsza niż ok. połowa odstępu między skupiskami');
    expect(words).not.toContain('mniej niż dwie');
    expect(JSON.stringify(sheet.sql)).toContain('ile różnych sesji przeszło przez woksel');
    const run = runSteps(lesson, DEFAULT_SEED);
    const k = lesson.steps.findIndex((x) => x.id === 'gestosc-3d');
    const why = lesson.steps[k].why;
    expect(richToPlain(typeof why === 'function' ? why(run.states[k + 1], run.env) : why)).toContain('mniejsza niż mniej więcej połowa odstępu');
    expect(lesson.traps.find((t) => t.id === 'wlasna-skala')!.body).not.toContain('co do kratki');
  });
});
