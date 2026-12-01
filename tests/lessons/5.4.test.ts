/**
 * Lekcja 5.4 „Próbkowanie systematyczne” — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Wartości wzorów przeliczone wprost z surowego szumu (bez funkcji z model.ts).
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Kotwice i klucze odpowiedzi ze specyfikacji, liczone zwykłą arytmetyką.
 *   5. Suwak kroku 6 na wszystkich ustawieniach; manipulacja na całej siatce suwaków; pułapki.
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { type State } from '../../src/lessons/5.4/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonEnv, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const idOf = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const fText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const run = (seed: number, params = {}) => runSteps(lesson, seed, params);
const formulasAt = (r: ReturnType<typeof run>, id: string): LiveFormula[] => lesson.steps[idOf(id) - 1].formulas?.(r.states[idOf(id)], r.env) ?? [];
const textAt = (r: ReturnType<typeof run>, id: string): string => {
  const k = idOf(id);
  const st = lesson.steps[k - 1];
  return richToPlain(`${resolveText(st.what, r.states[k], r.env)} ${resolveText(st.why, r.states[k], r.env)}`);
};

/** Niezależnie: czas klatki numer f (od 1) i średnia próby co k od startu r. */
const frame = (noise: ArrayLike<number>, f: number, spikes = true): number => 16 + noise[f - 1] + (spikes && f % 30 === 0 ? 12 : 0);
function comb(noise: ArrayLike<number>, k: number, r: number, spikes = true): { mean: number; clean: number; size: number; spikes: number } {
  let s = 0;
  let c = 0;
  let n = 0;
  let sp = 0;
  for (let f = r; f <= 3600; f += k) {
    s += frame(noise, f, spikes);
    const hit = spikes && f % 30 === 0;
    c += 16 + (hit ? 12 : 0);
    sp += hit ? 1 : 0;
    n++;
  }
  return { mean: s / n, clean: c / n, size: n, spikes: sp };
}

// ───────────────────────────── 2. niezależne przeliczenie ─────────────────────────────

describe('5.4: wartości z surowych danych stanu', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const r = run(seed);
      const s = r.states[0] as State;
      expect(s.noise.length).toBe(3600);
      expect(s.start10).toBeGreaterThanOrEqual(1);
      expect(s.start10).toBeLessThanOrEqual(10);
      let total = 0;
      for (let f = 1; f <= 3600; f++) total += frame(s.noise, f);
      const [clean, noisy] = formulasAt(r, 'log');
      expect(clean.result.text).toBe('16,4');
      expect((clean.expr[0] as { text: string }).text.replace(/\s/g, ' ')).toBe('59 040');
      expect(Math.abs(noisy.result.value - total / 3600)).toBeLessThan(0.006);
      const c2 = comb(s.noise, 10, s.start10);
      const f2 = formulasAt(r, 'co-k');
      expect(f2[0].result.value).toBe(360);
      expect(Math.abs(f2[1].result.value - c2.mean)).toBeLessThan(0.006);
      // krok 4: rozstęp wyników bez skoków
      const m4 = Array.from({ length: 10 }, (_, i) => comb(s.noise, 10, i + 1, false).mean);
      expect(Math.abs(formulasAt(r, 'bez-rytmu')[0].result.value - (Math.max(...m4) - Math.min(...m4)))).toBeLessThan(0.011);
      // krok 7: najgorszy start = najdalej od prawdy 16,4 (bez szumu); drugi wzór — start z największym udziałem
      const c31 = Array.from({ length: 31 }, (_, i) => comb(s.noise, 31, i + 1));
      const far = Math.max(...c31.map((x) => Math.abs(x.clean - 16.4)));
      const worst = c31.filter((x) => Math.abs(Math.abs(x.clean - 16.4) - far) < 1e-9);
      const [w, b] = formulasAt(r, 'krok-31');
      expect(w.result.value).toBeCloseTo(worst[0].spikes / worst[0].size, 3);
      expect(b.result.value).toBeCloseTo(Math.max(...c31.map((x) => x.spikes / x.size)), 3);
      const top = c31.filter((x) => Math.abs(x.spikes / x.size - Math.max(...c31.map((y) => y.spikes / y.size))) < 1e-12).length;
      expect(w.result.label).toContain(worst.length > 1 ? `takich startów jest ${worst.length}` : 'najgorszym starcie (start');
      expect(b.result.label).toContain(top > 1 ? `jeden z ${top})` : 'największym udziałem (start');
      expect(Math.abs(worst[0].clean - 16.4)).toBeGreaterThan(Math.abs(c31.find((x) => x.spikes / x.size === b.result.value || Math.abs(x.spikes / x.size - b.result.value) < 1e-3)!.clean - 16.4));
    });
  }
});

// ───────────────────────────── 3. arytmetyka na ekranie ─────────────────────────────

describe('5.4: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: wzory, uwagi i teksty kroków', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = run(seed);
      lesson.steps.forEach((st, i) => {
        for (const f of st.formulas?.(r.states[i + 1], r.env) ?? []) {
          found += expectArithmetic(fText(f), `ziarno ${seed}, ${st.id}`);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `ziarno ${seed}, ${st.id}, uwaga`);
        }
        found += expectArithmetic(textAt(r, st.id), `ziarno ${seed}, ${st.id}, tekst`);
      });
    }
    expect(found).toBeGreaterThan(200);
  });

  it('podpowiedzi, rozwiązania, pułapki, ściąga', () => {
    let found = 0;
    for (const t of lesson.tasks) {
      for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}, podpowiedź`);
      if (t.kind === 'liczbowe') for (const s of t.solution) found += expectArithmetic(richToPlain(s), `${t.id}, rozwiązanie`);
      if (t.kind === 'znajdz-blad') for (const s of t.segments) found += expectArithmetic(richToPlain(s.why), `${t.id}, ${s.id}`);
    }
    for (const t of lesson.traps) found += expectArithmetic(richToPlain(t.body), t.id);
    for (const w of lesson.sheet.words) if (w.note) found += expectArithmetic(richToPlain(w.note), `ściąga ${w.name}`);
    expect(found).toBeGreaterThan(3);
  });
});

// ───────────────────────────── 4. kotwice i klucze ─────────────────────────────

describe('5.4: kotwice i klucze ze specyfikacji', () => {
  it('rachunki bez szumu: 30 / 15 / 10 / 31', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = run(DEFAULT);
    expect(fText(formulasAt(r, 'rytm-30')[0])).toBe('( 29 × 16,0 + 1 × 28,0 ) / 30 = 16,4');
    for (const [k, worst] of [[15, '22'], [10, '20'], [45, '22'], [60, '28'], [2, '16,8']] as const) {
      const rk = run(DEFAULT, { krok: k });
      expect(formulasAt(rk, 'krok-15-10')[2].result.text, `krok ${k}`).toBe(worst);
    }
    const t7 = textAt(r, 'krok-31');
    expect(t7).toContain('od 16,31 do 16,41 ms');
    expect(textAt(r, 'mozliwe')).toContain('507 cyfr');
    const f8 = formulasAt(r, 'odpowiedz');
    expect(fText(f8[0])).toBe('16,0 − 16,4 = −0,4');
    expect(fText(f8[1])).toBe('28,0 − 16,4 = 11,6');
  });

  it('zadania: klucze', () => {
    const [t1, t2, t3, t4, t5] = lesson.tasks as [ManipulationTask, PredictTask, ChoiceTask, NumericTask, FindErrorTask];
    expect(t1.samples.correct).toEqual({ krok: 30, start: 30 });
    expect(t2.samples.correct).toBe(22);
    expect(t3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['k31', 'k41']);
    for (const o of t3.options.filter((x) => !x.correct)) {
      expect(o.why).toMatch(/^Kusi, bo/);
      expect(o.why).not.toMatch(/\b(31|41)\b/);
    }
    expect(t4.answer).toBeCloseTo(30, 9);
    expect(t4.mistakes!.map((m) => m.value)).toEqual([17.25, 13]);
    expect(t5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  });

  it('etykiety: „udział skoków w próbie trafiającego startu”, porównanie bez powtórzenia, budżet poniżej prawdy', () => {
    for (const [k, has15, has10] of [[15, false, true], [10, true, false], [31, true, true]] as const) {
      const t = textAt(run(DEFAULT, { krok: k }), 'krok-15-10');
      const cmp = t.slice(t.indexOf('Dla porównania'));
      expect(cmp.includes('krok 15 —'), `krok ${k}`).toBe(has15);
      expect(cmp.includes('krok 10 —'), `krok ${k}`).toBe(has10);
    }
    const f6 = formulasAt(run(DEFAULT), 'krok-15-10');
    expect(f6[1].result.label).toBe('udział skoków w próbie trafiającego startu');
    const words = lesson.sheet.words.map((w) => `${w.name} = ${w.formula}`).join(' | ');
    expect(words).not.toContain('trafionych faz');
    expect(words).toContain('udział skoków w próbie trafiającego startu = największy wspólny dzielnik kroku i okresu rytmu / okres rytmu');
    const t5 = lesson.tasks[4] as FindErrorTask;
    expect(t5.context).toContain('najwyżej 16,2 ms');
    expect(t5.segments.find((x) => x.id === 's3')!.text).toContain('16,0 ms, więc Arena mieści się w budżecie 16,2 ms');
    expect(t5.segments.find((x) => x.id === 's3')!.why).toContain('16,4 ms — ponad budżetem 16,2 ms');
    const t2 = lesson.tasks[1];
    expect(t2.explanation).toContain('tylko 2 z 30 faz rytmu;');
  });

  it('zadanie 2: ocena typów', () => {
    const t2 = lesson.tasks[1] as PredictTask;
    const env = lessonEnv(lesson, DEFAULT);
    const st = t2.demo!.init(env);
    expect(gradePredict(t2, 22, st, env).correct).toBe(true);
    expect(gradePredict(t2, 28, st, env).correct).toBe(false);
    expect(gradePredict(t2, 16.4, st, env).correct).toBe(false);
  });

  it('pułapka 2: krok 4 → 13% albo 30%, krok 5 → wszystkie serwery', () => {
    const demo = lesson.traps[1].demo!;
    for (const [krok, start, want] of [[4, 3, '30,00%'], [4, 1, '13,00%'], [8, 3, '30,00%']] as const) {
      const env = lessonEnv(demo, DEFAULT, { krok, start });
      const ro = demo.readouts!(demo.init(env), env);
      expect(ro[2].text).toBe(want);
      if (krok === 4) expect(ro[0].text).toBe(want);
      expect(ro[1].text).toBe(start === 3 ? 'C' : 'A');
    }
    for (let start = 1; start <= 5; start++) {
      const env = lessonEnv(demo, DEFAULT, { krok: 5, start });
      const ro = demo.readouts!(demo.init(env), env);
      expect(ro[1].text).toBe('A, B, C i D');
      expect(ro[2].text).toBe('17,25%');
    }
  });
});

// ───────────────────────────── 5. suwaki ─────────────────────────────

describe('5.4: suwaki i manipulacja', () => {
  it('krok 6: każde ustawienie suwaka — teksty, wzory, kadr', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const k = idOf('krok-15-10');
    for (let krok = 2; krok <= 60; krok++) {
      const r = run(DEFAULT, { krok });
      const text = textAt(r, 'krok-15-10');
      expect(text).not.toMatch(/NaN|undefined|Infinity/);
      for (const f of formulasAt(r, 'krok-15-10')) expectArithmetic(fText(f), `krok ${krok}`);
      expect(labelProblems(lesson.view(r.states[k], r.env), AREA.kroki.W, AREA.kroki.H, `krok ${krok}`)).toEqual([]);
    }
  });

  it('zadanie 1: status prawdziwy przy każdym ustawieniu', () => {
    const t1 = lesson.tasks[0] as ManipulationTask;
    for (let krok = 2; krok <= 60; krok++) {
      for (let start = 1; start <= 60; start++) {
        const env = lessonEnv(t1.demo, DEFAULT, { krok, start });
        const res = t1.check(t1.demo.init(env), env);
        const want = start <= krok && start % 30 === 0 && krok % 30 === 0;
        expect(res.ok, `krok ${krok}, start ${start}`).toBe(want);
        if (start <= krok) {
          const c = comb(new Float64Array(3600), krok, start);
          expect(richToPlain(res.status).replace(/\s/g, '')).toContain(`${c.spikes}z${c.size}`);
        }
      }
    }
  });

  it('pułapka 3: jeden grzebień — brak błędu, kilka — jest', () => {
    const demo = lesson.traps[2].demo!;
    for (let g = 1; g <= 6; g++) {
      const env = lessonEnv(demo, DEFAULT, { grzebienie: g });
      const ro = demo.readouts!(demo.init(env), env).map((x) => x.text).join(' | ');
      if (g === 1) expect(ro).toContain('nie da się policzyć');
      else expect(ro).not.toContain('nie da się');
    }
  });
});

// ───────────────────────────── 6. animacje, kadr, słownik, przebieg domyślny ─────────────────────────────

describe('5.4: animacje i kadr', () => {
  it('t = 0 i t = 1 to obrazy kroków; bez skoków; klatki szybkie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = run(DEFAULT);
    lesson.steps.forEach((st, i) => {
      if (!st.animate) return;
      const a = r.states[i];
      const b = r.states[i + 1];
      expect(st.animate.frame(a, b, 0, r.env)).toEqual(lesson.view(a, r.env));
      expect(st.animate.frame(a, b, 1, r.env)).toEqual(lesson.view(b, r.env));
      st.animate.frame(a, b, 0.01, r.env);
      const t0 = performance.now();
      for (let t = 0.05; t < 1; t += 0.1) {
        const spec = st.animate.frame(a, b, t, r.env);
        expect(labelProblems(spec, AREA.kroki.W, AREA.kroki.H, `${st.id}, t = ${t.toFixed(2)}`)).toEqual([]);
      }
      expect((performance.now() - t0) / 10).toBeLessThan(20);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const r = run(seed);
      r.views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)).toEqual([]));
    }
    const check = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, params = {}) => {
      const e = lessonEnv({ params: demo.params }, DEFAULT, params);
      const spec: SceneSpec = demo.view(demo.init(e), e);
      expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
    };
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica');
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica krok 100', { krok: 100, start: 100, okno: 12 });
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica trend', { skok: 0, szum: 0, trend: true, krok: 2 });
    lesson.traps.forEach((t) => check(t.demo!, AREA.pulapki, `pułapka ${t.id}`));
    check(lesson.traps[0].demo!, AREA.pulapki, 'pułapka 1 krok 60', { krok: 60, okres: 5 });
    check(lesson.traps[1].demo!, AREA.pulapki, 'pułapka 2 krok 12', { krok: 12, start: 12 });
    check(lesson.traps[2].demo!, AREA.pulapki, 'pułapka 3 sześć', { grzebienie: 6 });
    check((lesson.tasks[0] as ManipulationTask).demo, AREA.zadania, 'zadanie 1');
    check((lesson.tasks[0] as ManipulationTask).demo, AREA.zadania, 'zadanie 1 krok 60', { krok: 60, start: 60 });
    check((lesson.tasks[1] as PredictTask).demo!, AREA.zadania, 'zadanie 2');
  });

  it('piaskownica: przy trendzie bez rytmu i szumu starty ciaśniej niż próby losowe', () => {
    const demo = lesson.sandbox;
    const env = lessonEnv(demo, DEFAULT, { skok: 0, szum: 0, trend: true });
    const gen = demo.actions![0].run(demo.init(env), env);
    let step = gen.next();
    while (!step.done) step = gen.next();
    const ro = demo.readouts!(step.value, env);
    const starts = ro.find((x) => x.label.startsWith('rozrzut wyników'))!.value!;
    const srs = ro.find((x) => x.label.includes('losowych'))!.value!;
    expect(starts * 5).toBeLessThan(srs);
  });
});

describe('5.4: słownik i przebieg domyślny', () => {
  it('odnośniki [[…]] trafiają w słownik', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = run(DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((st, i) => texts.push(resolveText(st.what, r.states[i + 1], r.env), resolveText(st.why, r.states[i + 1], r.env)));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    let links = 0;
    for (const t of texts) {
      for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) {
        expect(findTerm(m[1]), m[1]).toBeDefined();
        links++;
      }
    }
    expect(links).toBeGreaterThanOrEqual(4);
    for (const id of ['próbkowanie systematyczne', 'krok losowania', 'losowy start']) expect(findTerm(id)?.lessons).toContain('5.4');
  });

  it('przebieg domyślny: typowe liczby (kryteria wyboru ziarna)', () => {
    const s = run(DEFAULT).states[0] as State;
    let total = 0;
    for (let f = 1; f <= 3600; f++) total += frame(s.noise, f);
    expect(s.start10).not.toBe(10);
    expect(Math.abs(total / 3600 - 16.4)).toBeLessThan(0.02);
    const c = Array.from({ length: 30 }, (_, i) => comb(s.noise, 30, i + 1).mean);
    expect(Math.max(...c.slice(0, 29).map((x) => Math.abs(x - 16)))).toBeLessThan(0.2);
    expect(Math.abs(c[29] - 28)).toBeLessThan(0.15);
    expect(Math.abs(comb(s.noise, 10, s.start10).mean - 16)).toBeLessThan(0.1);
  });
});
