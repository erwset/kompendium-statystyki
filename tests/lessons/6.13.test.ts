/**
 * Testy lekcji 6.13 „Błędy na godzinę gry: ile naprawdę wiemy?”. Wartości liczone niezależnie od model.ts
 * (własne pętle na surowych tablicach stanu, granice Poissona sprawdzane rozkładem Poissona, pierwsze losowanie
 * bootstrapu odtworzone z env.rng), arytmetyka tekstów, klucze odpowiedzi, kotwice na wielu ziarnach,
 * pułapki, piaskownica, animacja i podpisy sceny, słownik.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { poissonCdf, poissonSf } from '../../src/stats/dist';
import lesson, { PREDICT_COVER, type State } from '../../src/lessons/6.13/lesson';
import { _demos, type CoverState, type RatioState } from '../../src/lessons/6.13/traps';
import { _z3 } from '../../src/lessons/6.13/tasks';
import type { SandState } from '../../src/lessons/6.13/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const N = 60;
const TRUE = 0.375;
const PREV = 0.3;

const at = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const formulasAt = (id: string, st: readonly State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[at(id) - 1].formulas?.(st[at(id)], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const sumOf = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => a + b, 0);
const sdOf = (xs: ArrayLike<number>): number => {
  const a = Array.from(xs);
  const m = sumOf(a) / a.length;
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1));
};
const inside = (iv: { lo: number; hi: number } | null, v: number): boolean => iv !== null && iv.lo <= v && v <= iv.hi;
const hits = (weeks: ReadonlyArray<{ poisson: { lo: number; hi: number } | null; delta: { lo: number; hi: number }; boot: { lo: number; hi: number } | null }>, m: 'poisson' | 'delta' | 'boot', truth = TRUE): number =>
  weeks.filter((w) => inside(w[m], truth)).length;

function runAction<S>(demo: Demo<S>, s: S, env: ReturnType<typeof makeEnv>): S {
  const g = demo.actions![0].run(s, env);
  let x = g.next();
  while (!x.done) x = g.next();
  return x.value;
}

function stepTexts(seed: number): string[] {
  const { states, env } = runSteps(lesson, seed);
  const out = [richToPlain(resolveText(lesson.question, states[0], env))];
  lesson.steps.forEach((step, k) => {
    out.push(richToPlain(resolveText(step.what, states[k + 1], env)), richToPlain(resolveText(step.why, states[k + 1], env)));
    for (const f of step.formulas?.(states[k + 1], env) ?? []) out.push(formulaText(f));
  });
  return out;
}

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

describe('lekcja 6.13: dane i wzory', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}: wzory zgadzają się z przeliczeniem z surowych tablic`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[at('odpowiedz')];
      const e = s.week.num;
      const h = s.week.den;
      expect(e.length).toBe(N);
      for (let i = 0; i < N; i++) {
        expect(Number.isInteger(e[i]) && e[i] >= 0).toBe(true);
        expect(Math.abs(h[i] * 10 - Math.round(h[i] * 10))).toBeLessThan(1e-9);
        expect(h[i]).toBeGreaterThanOrEqual(0.1);
      }
      const E = sumOf(e);
      const H = Math.round(sumOf(h) * 10) / 10;
      const R = E / H;
      expect(formulasAt('iloraz', states, env)[0].result.value).toBeCloseTo(R, 9);
      // Poisson: na dolnej granicy szansa „co najmniej E” = 2,5%, na górnej „najwyżej E” = 2,5%
      const p = formulasAt('poisson', states, env)[1];
      const lo = (p.expr[2] as { value: number }).value;
      const hi = (p.expr[0] as { value: number }).value;
      expect(Math.abs(poissonSf(E - 1, lo * H) - 0.025)).toBeLessThan(0.002);
      expect(Math.abs(poissonCdf(E, hi * H) - 0.025)).toBeLessThan(0.002);
      // wskaźnik rozproszenia i udział pięciu
      let chi = 0;
      for (let i = 0; i < N; i++) chi += (e[i] - R * h[i]) ** 2 / (R * h[i]);
      const kto = formulasAt('kto', states, env);
      expect(kto[1].result.value).toBeCloseTo(chi / (N - 1), 1);
      const top5 = Array.from(e).sort((a, b) => b - a).slice(0, 5);
      expect(kto[0].result.value).toBeCloseTo(sumOf(top5) / E, 9);
      // bootstrap: pierwsze losowanie z env.rng(2)
      const r2 = env.rng(2);
      let se = 0;
      let sh = 0;
      for (let k = 0; k < N; k++) {
        const j = r2.int(0, N - 1);
        se += e[j];
        sh += h[j];
      }
      expect(s.boot!.dist[0]).toBeCloseTo(se / sh, 9);
      expect(formulasAt('bootstrap', states, env)[0].result.value).toBeCloseTo(se / sh, 9);
      expect(s.boot!.dist.length).toBe(10_000);
      // metoda delta: odchylenie reszt / (średnie godziny × √n)
      const resid = Array.from(e, (x, i) => x - R * h[i]);
      const seExact = sdOf(resid) / ((H / N) * Math.sqrt(N));
      const delta = formulasAt('delta', states, env);
      expect(Math.abs(delta[2].result.value - seExact)).toBeLessThan(0.0011);
      expect(delta[3].result.value).toBeLessThan(R);
      expect(delta[4].result.value).toBeGreaterThan(R);
      // pokrycie w 100 tygodniach: przeliczone z zapisanych przedziałów
      const c = s.cover!;
      expect(c.weeks.length).toBe(100);
      expect(formulasAt('bootstrap', states, env)[2].result.value).toBeCloseTo(hits(c.weeks, 'poisson') / 100, 9);
    });
  }
});

// ───────────────────────────── teksty, arytmetyka, wiele ziaren ─────────────────────────────

describe('lekcja 6.13: arytmetyka i twierdzenia na wielu ziarnach', () => {
  it('ziarna 1–20: pokazane składniki dają pokazany wynik', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      let found = 0;
      for (const t of stepTexts(seed)) found += expectArithmetic(t, `ziarno ${seed}`);
      expect(found).toBeGreaterThan(12);
    }
  });

  it('ziarna 1–40: przedział tego tygodnia z dala od 0,30 to tylko sygnał, nie dowód zmiany', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let outside = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const k = at('odpowiedz');
      const text = richToPlain(resolveText(lesson.steps[k - 1].what, states[k], env));
      const d = formulasAt('delta', states, env);
      const covers = d[3].result.value <= PREV && PREV <= d[4].result.value;
      expect(text).not.toContain('po uczciwym rachunku');
      if (!covers) {
        outside++;
        expect(text).toMatch(/sygnał (wzrostu|spadku), ale nie dowód/);
        expect(text).toContain('niepewnością obu');
      } else expect(text).toContain('nie pokazują wzrostu ani spadku');
    }
    expect(outside).toBeGreaterThan(0);
  });

  it('przebieg domyślny: ok. 150 błędów w ok. 400 h, Poisson bez 0,30, delta i bootstrap z 0,30', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[at('odpowiedz')];
    const E = sumOf(s.week.num);
    const H = sumOf(s.week.den);
    expect(Math.abs(E - 150)).toBeLessThanOrEqual(8);
    expect(Math.abs(H - 400)).toBeLessThanOrEqual(15);
    const pw = formulasAt('poisson', states, env)[1];
    expect((pw.expr[2] as { value: number }).value).toBeGreaterThan(PREV);
    const d = formulasAt('delta', states, env);
    expect(d[3].result.value).toBeLessThan(PREV);
    expect(s.boot!.lo).toBeLessThan(PREV);
    const top5 = sumOf(Array.from(s.week.num).sort((a, b) => b - a).slice(0, 5));
    expect(top5 / E).toBeGreaterThanOrEqual(0.45);
    expect(Array.from(s.week.num).filter((x) => x === 0).length).toBeGreaterThanOrEqual(15);
    const disp = formulasAt('kto', states, env)[1].result.value;
    expect(disp).toBeGreaterThan(2.5);
    expect(disp).toBeLessThan(4);
    const ph = hits(s.cover!.weeks, 'poisson');
    expect(ph).toBeGreaterThanOrEqual(45);
    expect(ph).toBeLessThanOrEqual(72);
    expect(hits(s.cover!.weeks, 'boot')).toBeGreaterThanOrEqual(85);
    const txt = stepTexts(DEFAULT).join('\n');
    expect(txt).toContain('nie pokazują wzrostu ani spadku');
    expect(txt).toContain('Wniosek raportu się odwraca');
  });

  it('kotwice na ziarnach 1–8: pokrycie Poissona ok. 60, delta i bootstrap ok. 91–92, szerokość ok. 2,2 raza', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let p = 0;
    let d = 0;
    let b = 0;
    let ratio = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { states } = runSteps(lesson, seed);
      const c = states[at('odpowiedz')].cover!;
      p += hits(c.weeks, 'poisson');
      d += hits(c.weeks, 'delta');
      b += hits(c.weeks, 'boot');
      for (const w of c.weeks) ratio += (w.delta.hi - w.delta.lo) / (w.poisson!.hi - w.poisson!.lo) / (8 * 100);
    }
    expect(p / 8).toBeGreaterThan(53);
    expect(p / 8).toBeLessThan(68);
    expect(d / 8).toBeGreaterThan(86);
    expect(b / 8).toBeGreaterThan(86);
    expect(ratio).toBeGreaterThan(2.0);
    expect(ratio).toBeLessThan(2.45);
  });
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

describe('lekcja 6.13: predykcje i klucze zadań', () => {
  it('predykcja przed krokiem 4: 95 daleko, 60 trafione', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const p = lesson.steps[at('bootstrap') - 1].predict!;
    expect(p.id).toBe(PREDICT_COVER);
    expect(p.reveal(95, states[at('bootstrap')], env).verdict).toBe('daleko');
    expect(p.reveal(60, states[at('bootstrap')], env).verdict).toBe('trafione');
  });

  it('zadanie 1 (A, B; C nietrafne — losowa suma godzin sama nie zwęża przedziału) i zadanie 4 (s2, s3)', () => {
    const z1 = lesson.tasks.find((t) => t.id === '6.13-z1') as Extract<Task, { kind: 'wybor' }>;
    expect(z1.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'b']);
    expect(String(z1.explanation)).not.toContain('stały czas obserwacji');
    const z4 = lesson.tasks.find((t) => t.id === '6.13-z4') as Extract<Task, { kind: 'znajdz-blad' }>;
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(z4.segments[0].text).toContain('1 240 / 2 000 = 0,62');
  });

  it('zadanie 2: 3,0 / (5,0 × √40) = 0,095; pomyłki 0,47, 0,6 i 0,015 rozpoznane', () => {
    const t = lesson.tasks.find((x) => x.id === '6.13-z2') as NumericTask;
    expect(t.answer).toBeCloseTo(3 / (5 * Math.sqrt(40)), 3);
    expect(gradeTask(t, '0,095').correct).toBe(true);
    for (const v of ['0,47', '0,6', '0,015']) expect(gradeTask(t, v).correct).toBe(false);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([0.474, 0.6, 0.015]);
  });

  it('zadanie 3: przy 600 graczach Poisson trafia ok. 59 na 100 (kilka ziaren), 95 — daleko', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = lesson.tasks.find((x) => x.id === '6.13-z3') as PredictTask;
    let total = 0;
    for (const seed of [DEFAULT, 2, 3]) {
      const env = makeEnv(seed, {});
      const st = _z3.demo.init(env);
      total += hits(st.weeks, 'poisson');
      expect(t.reveal(95, st, env).verdict).toBe('daleko');
      expect(t.reveal(59, st, env).verdict).toBe('trafione');
      expect(labelProblems(_z3.demo.view(st, env), AREA.zadania.W, AREA.zadania.H, `z3 ${seed}`)).toEqual([]);
    }
    expect(total / 3).toBeGreaterThan(50);
    expect(total / 3).toBeLessThan(68);
  });
});

// ───────────────────────────── pułapki i piaskownica ─────────────────────────────

describe('lekcja 6.13: pułapki i piaskownica', () => {
  it('pułapka 1: Poisson chybia częściej; przy kształcie 50 liczniki się zrównują', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = _demos.coverDemo;
    const run = (shape: number): CoverState => {
      const env = makeEnv(DEFAULT, { shape });
      const s = runAction(d, d.init(env), env);
      expect(labelProblems(d.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `t1 ${shape}`)).toEqual([]);
      return s;
    };
    expect(labelProblems(d.view(d.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})), AREA.pulapki.W, AREA.pulapki.H, 't1 pusta')).toEqual([]);
    const a = run(1);
    expect(hits(a.weeks, 'poisson')).toBeLessThan(75);
    expect(hits(a.weeks, 'boot')).toBeGreaterThan(80);
    expect(hits(a.weeks, 'delta')).toBeGreaterThan(80);
    const b = run(50);
    for (const m of ['poisson', 'delta', 'boot'] as const) expect(hits(b.weeks, m)).toBeGreaterThan(82);
  });

  it('pułapka 2: średnia ilorazów ≠ iloraz sum, przy równych czasach gry równa; mediana niżej', () => {
    const d = _demos.ratioDemo;
    for (const which of ['suma', 'srednia', 'mediana']) {
      for (const sigma of [0, 0.8, 1.5]) {
        const env = makeEnv(DEFAULT, { which, sigma });
        const s: RatioState = d.init(env);
        expect(labelProblems(d.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `t2 ${which} ${sigma}`)).toEqual([]);
        const r = d.readouts!(s, env).map((x) => x.value ?? 0);
        if (sigma === 0) expect(r[1]).toBeCloseTo(r[0], 9);
        else expect(Math.abs(r[1] - r[0])).toBeGreaterThan(0.005);
        expect(r[2]).toBeLessThan(r[0]);
      }
    }
  });

  it('piaskownica: każda siatka ustawień rysuje się bez nachodzenia; przy kształcie 50 wskaźnik ok. 1', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox as Demo<SandState>;
    const base = Object.fromEntries(sb.params.map((p) => [p.id, p.default]));
    for (const kind of ['bledy', 'przyciecia', 'czas']) {
      for (const n of [10, 60, 1000]) {
        for (const shape of [0.3, 50]) {
          for (const sigma of [0, 1.5]) {
            const env = makeEnv(DEFAULT, { ...base, kind, n, shape, sigma });
            const s = sb.init(env);
            expect(labelProblems(sb.view(s, env), AREA.kroki.W, AREA.kroki.H, `${kind} ${n} ${shape} ${sigma}`)).toEqual([]);
            for (const r of sb.readouts!(s, env)) expect(r.text).not.toMatch(/NaN|Infinity|undefined/);
          }
        }
      }
    }
    let disp = 0;
    for (const seed of [1, 2, 3, 4]) {
      const env = makeEnv(seed, { ...base, shape: 50 });
      const r = sb.readouts!(sb.init(env), env).find((x) => x.label.startsWith('wskaźnik'))!;
      disp += (r.value ?? 0) / 4;
    }
    expect(disp).toBeGreaterThan(0.7);
    expect(disp).toBeLessThan(1.5);
    const env = makeEnv(DEFAULT, { ...base, kind: 'czas' });
    const s = runAction(sb, sb.init(env), env);
    expect(s.weeks.length).toBe(100);
    expect(sb.view(s, env).caption).not.toContain('Poisson');
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('lekcja 6.13: scena i animacje', () => {
  it('podpisy w kadrze na każdym kroku i w klatkach; t=0 i t=1 to obrazy sąsiednich kroków; klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)).toEqual([]));
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
        expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
        for (const t of [0.2, 0.5, 0.8]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
        if (seed !== DEFAULT) return;
        step.animate.frame(states[k], states[k + 1], 0.5, env);
        const t0 = performance.now();
        for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
        expect((performance.now() - t0) / 19, `krok ${step.id}: ms na klatkę`).toBeLessThan(8);
      });
    }
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('lekcja 6.13: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; metoda delta z nazwą angielską', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((step, k) => {
      texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
      if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
      if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((s) => s.why));
    }
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    expect(texts.join('\n')).toContain('[[metoda delta|Metoda delta]] (delta method)');
    expect(findTerm('metoda delta')?.lessons).toContain('6.13');
  });
});

describe('lekcja 6.13 — poprawki po recenzji', () => {
  it('słownik: TeX metody delta ma całe ukośniki, bez znaków sterujących', () => {
    const tex = findTerm('metoda delta')!.symbol!.tex;
    expect(tex).toContain('\\mathrm{SE}');
    expect(tex).toContain('\\bar y');
    expect(/[\u0000-\u001f]/.test(tex)).toBe(false);
  });

  it('pułapka 1: podpis pasa delty w rodzaju żeńskim, pozostałe w męskim', () => {
    const d = _demos.coverDemo;
    const env = makeEnv(DEFAULT, {});
    const s = runAction(d, d.init(env), env);
    const texts = d.view(s, env).actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((i) => i.text) : []));
    expect(texts.some((t) => t.startsWith('metoda delta: objęła prawdę'))).toBe(true);
    expect(texts.some((t) => t.startsWith('Poisson: objął prawdę'))).toBe(true);
    expect(texts.some((t) => t.startsWith('metoda delta: objął'))).toBe(false);
  });

  it('ściąga: kolumny ze wspólnego schematu; zadanie z4 bez pochopnego „poprawnego” fragmentu', () => {
    const sql = lesson.sheet.sql.map((q) => q.code).join('\n') + lesson.sheet.python.map((q) => q.note ?? '').join('\n');
    expect(sql).not.toMatch(/user_id|czas_gry_h/);
    expect(sql).toContain('GROUP BY uzytkownik');
    expect(sql).toContain('dlugosc_min');
    const z4 = lesson.tasks.find((t) => t.kind === 'znajdz-blad') as FindErrorTask;
    const s4 = z4.segments.find((f) => f.id === 's4')!;
    expect(s4.isError).toBe(false);
    expect(s4.text).toContain('0,62 × jego sesje');
    expect(s4.text).not.toContain('wiarygodne');
  });
});
