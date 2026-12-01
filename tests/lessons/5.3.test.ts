/**
 * Lekcja 5.3 „Prosta próba losowa” — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Wartości wzorów przeliczone wprost z surowych tablic stanu (bez funkcji z model.ts).
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Kotwice i klucze odpowiedzi ze specyfikacji, liczone zwykłą arytmetyką.
 *   5. Twierdzenia zależne od losowania na wielu ziarnach; suwak kroku 7 na każdym ustawieniu.
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_REPEATS, type State } from '../../src/lessons/5.3/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonEnv, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const idOf = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const avg = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => a + b, 0) / xs.length;
const sdOf = (xs: ArrayLike<number>, ddof: number): number => {
  const m = avg(xs);
  return Math.sqrt(Array.from(xs).reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - ddof));
};
const fText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const run = (seed: number, params = {}) => runSteps(lesson, seed, params);
const formulasAt = (r: ReturnType<typeof run>, id: string): LiveFormula[] => lesson.steps[idOf(id) - 1].formulas!(r.states[idOf(id)], r.env);
const textAt = (r: ReturnType<typeof run>, id: string): string => {
  const k = idOf(id);
  const st = lesson.steps[k - 1];
  return richToPlain(`${resolveText(st.what, r.states[k], r.env)} ${resolveText(st.why, r.states[k], r.env)}`);
};

// ───────────────────────────── 2. niezależne przeliczenie ─────────────────────────────

describe('5.3: wartości z surowych danych stanu', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const r = run(seed);
      const s = r.states[0] as State;
      expect(s.time.length).toBe(400);
      expect(avg(s.time)).toBeCloseTo(15, 9);
      expect(sdOf(s.time, 1)).toBeCloseTo(4, 9);
      // krok 1: suma / liczba
      expect(formulasAt(r, 'populacja')[0].expr[0]).toMatchObject({ text: '6 000' });
      // krok 2: powtórki = 100 − różne
      const distinct = new Set(Array.from(s.withIdx)).size;
      expect(formulasAt(r, 'ze-zwracaniem')[0].result.value).toBe(100 - distinct);
      // krok 3: tasowanie daje 100 różnych numerów z 0…399
      expect(new Set(Array.from(s.srsIdx)).size).toBe(100);
      expect(Math.max(...s.srsIdx)).toBeLessThan(400);
      // krok 4: średnia z próby
      const m = avg(Array.from(s.srsIdx, (i) => s.time[i]));
      expect(Math.abs(formulasAt(r, 'jedna')[0].result.value - m)).toBeLessThan(0.006);
      // krok 5: rozrzut średnich (dzielenie przez liczbę prób)
      const [fw, fo] = formulasAt(r, 'tysiac');
      expect(Math.abs(fw.result.value - sdOf(s.meansWith, 0))).toBeLessThan(6e-4);
      expect(Math.abs(fo.result.value - sdOf(s.meansWithout, 0))).toBeLessThan(6e-4);
      expect(Math.abs(avg(s.meansWith) - 15)).toBeLessThan(0.05);
      // krok 7 przy n = 200: frakcja 0,5, poprawka 0,707, błąd 0,283 × 0,707
      const r7 = run(seed, { n: 200 });
      const f7 = formulasAt(r7, 'poprawka');
      expect(f7[0].result.value).toBe(0.5);
      expect(f7[1].result.text).toBe('0,707');
      expect(f7[2].result.text).toBe((Math.round(0.283 * 0.707 * 1000) / 1000).toFixed(3).replace('.', ','));
    });
  }
});

// ───────────────────────────── 3. arytmetyka na ekranie ─────────────────────────────

describe('5.3: pokazane składniki dają pokazany wynik', () => {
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
    expect(found).toBeGreaterThan(100);
  });

  it('podpowiedzi i rozwiązania zadań, ściąga', () => {
    let found = 0;
    for (const t of lesson.tasks) {
      for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}, podpowiedź`);
      if (t.kind === 'liczbowe') for (const s of t.solution) found += expectArithmetic(richToPlain(s), `${t.id}, rozwiązanie`);
    }
    for (const w of lesson.sheet.words) if (w.note) found += expectArithmetic(richToPlain(w.note), `ściąga ${w.name}`);
    expect(found).toBeGreaterThan(5);
  });
});

// ───────────────────────────── 4. kotwice i klucze ─────────────────────────────

describe('5.3: kotwice i klucze ze specyfikacji', () => {
  it('rachunki bez losowania', () => {
    const r = run(DEFAULT);
    expect(formulasAt(r, 'wzor')[0].result.value).toBeCloseTo(4 / Math.sqrt(100), 9);
    const f8 = formulasAt(r, 'odpowiedz');
    expect(f8[0].result.text).toBe('0,3995');
    expect(f8[1].result.text).toBe('0,3464');
    expect(f8[2].result.text).toBe('0,133');
    expect(f8[0].expr[2]).toMatchObject({ text: '0,9987' });
    const exp = 400 * (1 - (399 / 400) ** 100);
    expect(exp).toBeCloseTo(88.58, 2);
    expect(formulasAt(r, 'ze-zwracaniem')[1].result.text).toBe('88,6');
    expect(400 * (1 - (399 / 400) ** 400)).toBeCloseTo(253.03, 2);
    // szansa braku powtórki ≈ 1,3 na milion → „ok. 1 na 770 000”
    let none = 1;
    for (let i = 0; i < 100; i++) none *= (400 - i) / 400;
    expect(none).toBeCloseTo(1.302e-6, 8);
    expect(richToPlain(formulasAt(r, 'ze-zwracaniem')[1].note!)).toContain('1 na 770 000');
    // tabela poprawki
    expect(textAt(r, 'odpowiedz')).toContain('1% → 0,995, 5% → 0,975, 10% → 0,949, 25% → 0,866, 50% → 0,707');
  });

  it('zadania: klucze', () => {
    const t1 = lesson.tasks[0] as ChoiceTask;
    expect(t1.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'c', 'e']);
    for (const o of t1.options.filter((x) => !x.correct)) expect(o.why).toMatch(/^Kusi, bo/);
    const t2 = lesson.tasks[1] as NumericTask;
    expect(t2.answer).toBeCloseTo((6 / Math.sqrt(300)) * Math.sqrt(1 - 300 / 1200), 9);
    expect(t2.answer).toBeCloseTo(0.3, 9);
    expect(t2.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([0.346, 0.173, 0.26, 0.09]);
    const t5 = lesson.tasks[4] as FindErrorTask;
    expect(t5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  });

  it('zadanie 3: zakres 95% i ocena typów', () => {
    const t3 = lesson.tasks[2] as PredictTask;
    const demo = t3.demo as Demo<unknown>;
    const env = lessonEnv(lesson, DEFAULT);
    const st = demo.init(env);
    // Python: 400 × (1 − (399/400)^200) = 157,5; 95% losowań 148–167 (inne liczby niż w pułapce 2: 253,0 i 241–265)
    expect(t3.prompt).toContain('200 razy z 400 sesji');
    expect(richToPlain(demo.formulas!(st, env)[0].note!)).toContain('od 148 do 167');
    expect(t3.hints[2]).toContain('0,6062');
    expect(t3.hints[2]).toContain('157,5');
    expect(gradePredict(t3, 157, st, env).correct).toBe(true);
    expect(gradePredict(t3, 400, st, env).correct).toBe(false);
    // nazwane pomyłki „każde losowanie to nowa sesja” — zawsze „daleko” (ziarna 1–20)
    for (let seed = 1; seed <= 20; seed++) {
      const e = lessonEnv(lesson, seed);
      const s3 = demo.init(e);
      for (const g of [190, 200]) expect(t3.reveal(g, s3, e).verdict, `ziarno ${seed}, typ ${g}`).toBe('daleko');
      expect(t3.reveal(158, s3, e).verdict).not.toBe('daleko');
    }
  });

  it('zadanie 4: ziarno złączone z tasowaniem — kolejność jedyna', () => {
    const t4 = lesson.tasks[3];
    expect(t4.kind).toBe('kolejnosc');
    if (t4.kind !== 'kolejnosc') return;
    expect(t4.items.map((i) => i.id)).toEqual(['operat', 'tasuj', 'pierwsze', 'szacunek', 'blad']);
    expect(t4.items[1].text).toMatch(/^Ustal i zapisz ziarno generatora .*, potem przypisz/);
  });

  it('pułapka 1: stosunek błędów z dokładnych liczb — zawsze pierwiastek z 40 (6,3 raza)', () => {
    const demo = lesson.traps[0].demo!;
    for (const pct of [1, 5, 10, 25, 50]) {
      const env = lessonEnv(lesson, DEFAULT, { pct });
      const st = demo.init(env);
      const r = demo.readouts!(st, env).find((x) => x.label === 'błąd w Tunelu większy')!;
      expect(r.text, `${pct}%`).toBe('6,3 raza');
    }
  });

  it('krok 7: różnica symulacji od wzoru liczona z pokazanych liczb', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const r = run(seed);
      const note = richToPlain(formulasAt(r, 'poprawka')[2].note!);
      const m = note.match(/Dolny wykres: (\d+,\d{3}) min \(różnica (\d+,\d)%/);
      if (!m) continue; // „różnica poniżej …”
      const sim = Number(m[1].replace(',', '.'));
      const res = Number(formulasAt(r, 'poprawka')[2].result.text.replace(',', '.'));
      expect(m[2], `ziarno ${seed}`).toBe(((Math.abs(sim - res) / res) * 100).toFixed(1).replace('.', ','));
    }
  });

  it('predykcja kroku 2: typ 0 i typ z rachunku', () => {
    const r = run(DEFAULT);
    const p = lesson.steps[idOf('ze-zwracaniem') - 1].predict!;
    expect(p.id).toBe(PREDICT_REPEATS);
    const s2 = r.states[idOf('ze-zwracaniem')];
    expect(p.reveal(0, s2, r.env).verdict).toBe('daleko');
    expect(richToPlain(p.reveal(0, s2, r.env).comment)).toContain('od 6 do 17 powtórek');
    expect(p.reveal(11, s2, r.env).verdict).toBe('trafione');
  });
});

// ───────────────────────────── 5. wiele ziaren, suwak ─────────────────────────────

describe('5.3: twierdzenia zależne od losowania', () => {
  it('ziarna 1–12: rozrzut z symulacji blisko wzoru, bez zwracania węższy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = run(seed).states[0] as State;
      const a = sdOf(s.meansWith, 0);
      const b = sdOf(s.meansWithout, 0);
      expect(Math.abs(a / 0.3995 - 1), `ziarno ${seed}`).toBeLessThan(0.08);
      expect(Math.abs(b / 0.3464 - 1), `ziarno ${seed}`).toBeLessThan(0.08);
      expect(b, `ziarno ${seed}`).toBeLessThan(a);
    }
  });

  it('pułapka 3: pierwsze wiersze krótsze — zwykle o ok. minutę', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[2].demo!;
    const diffs: number[] = [];
    for (let seed = 1; seed <= 16; seed++) {
      const env = lessonEnv(lesson, seed, { mode: 'pierwsze' });
      const st = demo.init(env) as { time: Float64Array; chosen: Uint16Array };
      diffs.push(avg(Array.from(st.chosen, (i) => st.time[i])) - 15);
    }
    for (const d of diffs) expect(d).toBeLessThan(0);
    expect(avg(diffs)).toBeGreaterThan(-1.3);
    expect(avg(diffs)).toBeLessThan(-0.7);
  });

  it('pułapka 3: „przy większości ziaren” prawdziwe; zdanie pod sceną zgodne z liczbami (ziarna 1–25)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[2].demo!;
    const se = (4 / Math.sqrt(100)) * Math.sqrt(1 - 100 / 400);
    let clear = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const env = lessonEnv(lesson, seed, { mode: 'pierwsze' });
      const st = demo.init(env) as { time: Float64Array; chosen: Uint16Array };
      const d = Math.round(avg(Array.from(st.chosen, (i) => st.time[i])) * 100) / 100 - 15;
      const cap = demo.view(st, env).caption ?? '';
      if (Math.abs(d) < 2 * Math.round(se * 1000) / 1000) expect(cap, `ziarno ${seed}`).toContain('Tym razem pierwsze wiersze wypadły blisko prawdy');
      else {
        clear++;
        expect(cap, `ziarno ${seed}`).toContain('W tym losowaniu pierwsze wiersze zaniżają średnią o');
      }
    }
    expect(clear).toBeGreaterThan(12);
    expect(lesson.traps[2].body).toContain('w nocy, rano i do wczesnego popołudnia');
    expect(lesson.traps[2].body).not.toContain('wyraźnie');
  });

  it('krok 7: siatka ustawień suwaka — teksty, wzory, n = 400 daje zero', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const k = idOf('poprawka');
    // siatka ustawień: oba końce, okolice 100 i duże frakcje (każde ustawienie to 2 × 1 000 prób)
    for (const n of [10, 20, 40, 70, 100, 150, 200, 250, 300, 350, 390, 400]) {
      const r = run(DEFAULT, { n });
      const s = r.states[k] as State;
      const text = textAt(r, 'poprawka');
      expect(text).not.toMatch(/NaN|undefined|Infinity/);
      for (const f of formulasAt(r, 'poprawka')) expectArithmetic(fText(f), `n = ${n}`);
      if (n === 400) {
        expect(sdOf(s.slider!.down, 0)).toBeLessThan(1e-9);
        expect(text).toContain('spada do zera');
      } else if (n >= 40) expect(sdOf(s.slider!.down, 0)).toBeLessThan(sdOf(s.slider!.up, 0));
      expect(labelProblems(lesson.view(s, r.env), AREA.kroki.W, AREA.kroki.H, `n = ${n}`)).toEqual([]);
    }
  });
});

// ───────────────────────────── 6. animacje, kadr, słownik, przebieg domyślny ─────────────────────────────

describe('5.3: animacje i kadr', () => {
  it('t = 0 i t = 1 to obrazy kroków; bez skoków; klatki szybkie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = run(DEFAULT);
    lesson.steps.forEach((st, i) => {
      if (!st.animate) return;
      const a = r.states[i];
      const b = r.states[i + 1];
      expect(st.animate.frame(a, b, 0, r.env)).toEqual(lesson.view(a, r.env));
      expect(st.animate.frame(a, b, 1, r.env)).toEqual(lesson.view(b, r.env));
      const t0 = performance.now();
      for (let t = 0.05; t < 1; t += 0.1) {
        const spec = st.animate.frame(a, b, t, r.env);
        expect(labelProblems(spec, AREA.kroki.W, AREA.kroki.H, `${st.id}, t = ${t.toFixed(2)}`)).toEqual([]);
      }
      expect((performance.now() - t0) / 10).toBeLessThan(40);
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
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica N = 100 000', { N: 100_000, n: 100_000 });
    lesson.traps.forEach((t) => check(t.demo!, AREA.pulapki, `pułapka ${t.id}`));
    check(lesson.traps[2].demo!, AREA.pulapki, 'pułapka 3 losowe', { mode: 'losowe' });
    check((lesson.tasks[2] as PredictTask).demo!, AREA.zadania, 'zadanie 3');
  });
});

describe('5.3: słownik i teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = run(DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((st, i) => texts.push(resolveText(st.what, r.states[i + 1], r.env), resolveText(st.why, r.states[i + 1], r.env)));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of texts) {
      for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    }
    for (const id of ['prosta próba losowa', 'frakcja próbkowania', 'poprawka na skończoną populację', 'losowanie ze zwracaniem']) {
      expect(findTerm(id)?.lessons).toContain('5.3');
    }
  });

  it('przebieg domyślny: typowe liczby (kryteria wyboru ziarna)', () => {
    const s = run(DEFAULT).states[0] as State;
    const repeats = 100 - new Set(Array.from(s.withIdx)).size;
    expect(repeats).toBeGreaterThanOrEqual(10);
    expect(repeats).toBeLessThanOrEqual(13);
    expect(Math.abs(sdOf(s.meansWith, 0) / 0.3995 - 1)).toBeLessThan(0.03);
    expect(Math.abs(sdOf(s.meansWithout, 0) / 0.3464 - 1)).toBeLessThan(0.03);
    const m = avg(Array.from(s.srsIdx, (i) => s.time[i])) - 15;
    expect(Math.abs(m)).toBeGreaterThanOrEqual(0.1);
    expect(Math.abs(m)).toBeLessThanOrEqual(0.5);
  });
});
