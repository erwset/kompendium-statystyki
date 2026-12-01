/**
 * Lekcja 5.5 „Próbkowanie procentowe i przez skrót” — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Wartości wzorów przeliczone wprost z surowych tablic stanu (bez funkcji z model.ts).
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Kotwice i klucze odpowiedzi ze specyfikacji (liczone tu zwykłą arytmetyką).
 *   5. Twierdzenia zależne od losowania na wielu ziarnach; pułapki i piaskownica.
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_RANGE, type State } from '../../src/lessons/5.5/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonEnv, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const idOf = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const fText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const run = (seed: number) => runSteps(lesson, seed);
const formulasAt = (r: ReturnType<typeof run>, id: string): LiveFormula[] => lesson.steps[idOf(id) - 1].formulas?.(r.states[idOf(id)], r.env) ?? [];
const textAt = (r: ReturnType<typeof run>, id: string): string => {
  const k = idOf(id);
  const st = lesson.steps[k - 1];
  return richToPlain(`${resolveText(st.what, r.states[k], r.env)} ${resolveText(st.why, r.states[k], r.env)}`);
};
const below = (xs: ArrayLike<number>, p: number): number => Array.from(xs).filter((x) => x < p).length;
const sdPop = (xs: ArrayLike<number>): number => {
  const a = Array.from(xs);
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
};
// rozkład sesji na użytkownika ze specyfikacji
const GROUPS: Array<[number, number]> = [
  [800, 1],
  [500, 3],
  [400, 6],
  [200, 12],
  [100, 29],
];

// ───────────────────────────── 2. niezależne przeliczenie ─────────────────────────────

describe('5.5: wartości z surowych danych stanu', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const r = run(seed);
      const s = r.states[0] as State;
      expect(s.client.length).toBe(10_000);
      expect(s.days.length).toBe(1000);
      const k = below(s.client, 0.05);
      const f1 = formulasAt(r, 'rzut')[0];
      expect(f1.expr[0]).toMatchObject({ value: k });
      expect(f1.result.value).toBeCloseTo(k / 10_000, 12);
      expect(textAt(r, 'rzut')).toContain(`próba obejmuje ${String(k)} sesj`);
      // krok 4: dni co najmniej 29 od 500
      const far = Array.from(s.days).filter((d) => Math.abs(d - 500) >= 29).length;
      expect(formulasAt(r, 'odpowiedz')[1].expr[0]).toMatchObject({ value: far });
      // symulacja: średnia ok. 500, rozrzut ok. 21,8 (± 10%), przy kluczu użytkownika ok. 79,4
      expect(Math.abs(sdPop(s.days) / 21.79 - 1)).toBeLessThan(0.1);
      expect(Math.abs(sdPop(s.daysUser) / 79.36 - 1)).toBeLessThan(0.12);
      // wszystkie wyniki przy kluczu użytkownika to sumy wielkości grup — w szczególności liczby całkowite ≥ 0
      for (const d of s.daysUser) expect(Number.isInteger(d) && d >= 0).toBe(true);
    });
  }
});

// ───────────────────────────── 3. arytmetyka na ekranie ─────────────────────────────

describe('5.5: pokazane składniki dają pokazany wynik', () => {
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
    expect(found).toBeGreaterThan(80);
  });

  it('podpowiedzi, rozwiązania, pułapki i ściąga', () => {
    let found = 0;
    const tasks = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? (t as CaseStudyTask).stages : [t]));
    for (const t of tasks) {
      for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}, podpowiedź`);
      if (t.kind === 'liczbowe') for (const s of t.solution) found += expectArithmetic(richToPlain(s), `${t.id}, rozwiązanie`);
    }
    for (const w of lesson.sheet.words) if (w.note) found += expectArithmetic(richToPlain(w.note), `ściąga ${w.name}`);
    expect(found).toBeGreaterThan(8);
  });
});

// ───────────────────────────── 4. kotwice i klucze ─────────────────────────────

describe('5.5: kotwice i klucze ze specyfikacji', () => {
  it('rachunki bez losowania', () => {
    const N = GROUPS.reduce((a, [u, s]) => a + u * s, 0);
    const SS = GROUPS.reduce((a, [u, s]) => a + u * s * s, 0);
    expect(N).toBe(10_000);
    expect(SS).toBe(132_600);
    const r = run(DEFAULT);
    const [fe, fs] = formulasAt(r, 'tysiac');
    expect(fe.result.value).toBe(500);
    expect(fs.result.text).toBe('21,8');
    expect(Math.sqrt(10_000 * 0.05 * 0.95)).toBeCloseTo(21.794, 3);
    expect(formulasAt(r, 'odpowiedz')[0].result.text).toBe('1,33');
    const fu = formulasAt(r, 'uzytkownik');
    expect(fu[0].result.text).toBe('79,4');
    expect(fu[1].result.text).toBe('3,6');
    const t = textAt(r, 'tysiac');
    expect(t).toContain('od 458 do 543');
    expect(textAt(r, 'uzytkownik')).toContain('od 354 do 665');
    expect(textAt(r, 'odpowiedz')).toContain('w 19% dni');
  });

  it('zadania: klucze', () => {
    const z1 = lesson.tasks[0] as CaseStudyTask;
    expect((z1.stages[0] as NumericTask).answer).toBe(500);
    expect((z1.stages[1] as NumericTask).answer).toBeCloseTo(21.79, 2);
    expect((z1.stages[1] as NumericTask).tolerance).toBe(0.2);
    for (const [k, id] of [[2, 'b'], [3, 'a']] as const) {
      const c = z1.stages[k] as ChoiceTask;
      expect(c.options.filter((o) => o.correct).map((o) => o.id)).toEqual([id]);
      for (const o of c.options.filter((x) => !x.correct)) expect(o.why).toMatch(/^Kusi, bo/);
    }
    expect(richToPlain((z1.stages[3] as ChoiceTask).options[0].why)).toContain('raz na 700 dni');
    const z3 = lesson.tasks[2] as MethodTask;
    expect(Object.fromEntries(z3.scenarios.map((s) => [s.id, s.correct]))).toEqual({ s1: 'skrot-sesji', s2: 'stala', s3: 'skrot-uzytkownika', s4: 'procent' });
    const z4 = lesson.tasks[3] as NumericTask;
    expect(z4.answer).toBe(800 - 3 * 28);
    expect(Math.abs(800 - 3 * Math.sqrt(800) - z4.answer)).toBeLessThanOrEqual(z4.tolerance);
    expect(z4.mistakes!.map((m) => Math.round(m.value * 10_000) / 10_000)).toEqual([772, 744, 884, 0.0179, 1.79]);
    const z5 = lesson.tasks[4] as FindErrorTask;
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
    expect(z5.segments[2].text).toContain('4,86%, czyli o 2,8%');
    expect(z5.segments[3].text).toContain('co 36. sesję');
    expect(richToPlain(z5.correctReasoning)).toContain('= 0,64');
  });

  it('zadanie 2: każdy po 5 sesji — pas 405–600; nazwane pomyłki zawsze „daleko” (ziarna 1–20)', () => {
    const t = lesson.tasks[1] as PredictTask;
    // scipy: 5 × binom.ppf([0,025; 0,975], 2000, 0,05) = 405 i 600; rozrzut pierwiastek z (0,05 × 0,95 × 50 000) = 48,7
    const sp = (x: string): string => x.replace(/[  ]/g, ' ');
    expect(sp(t.prompt)).toContain('każdy z 2 000 użytkowników ma dokładnie 5 sesji');
    expect(sp(t.hints[2])).toContain('pierwiastek z (0,05 × 0,95 × 50 000) = 48,7');
    expect(t.explanation).toContain('od 405 do 600');
    for (let seed = 1; seed <= 20; seed++) {
      const env = lessonEnv(lesson, seed);
      const st = (t.demo as Demo<unknown>).init(env);
      expect(t.reveal([405, 600], st, env).verdict).toBe('trafione');
      expect(t.reveal([458, 543], st, env).verdict, `ziarno ${seed}: pas sesji`).toBe('daleko');
      expect(t.reveal([354, 665], st, env).verdict, `ziarno ${seed}: pas z kroku 7`).toBe('daleko');
    }
    const env = lessonEnv(lesson, DEFAULT);
    const st = (t.demo as Demo<unknown>).init(env);
    expect(gradePredict(t, [403, 597], st, env).correct).toBe(true);
    expect(richToPlain(t.reveal([458, 543], st, env).comment)).toContain('pas z klucza „sesja”');
    expect(richToPlain(t.reveal([354, 665], st, env).comment)).toContain('pas z kroku 7');
    // symulacja na scenie: ok. 95% wyników w pasie
    const u = (st as { user: Int32Array }).user;
    const inBand = Array.from(u).filter((x) => x >= 405 && x <= 600).length / u.length;
    expect(inBand).toBeGreaterThan(0.93);
    expect(inBand).toBeLessThan(0.97);
  });

  it('pułapka 1: procenty z rachunku dokładnego; przy ziarnie domyślnym miesiąc typowy; zdanie o dniu dalej niż 3 rozrzuty', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const trap = lesson.traps[0];
    expect(trap.body).toContain('średnio 32,4% dni');
    expect(trap.body).toContain('±2 rozrzuty 4,6%, czyli średnio 1,4 dnia na 30');
    const demo = trap.demo!;
    const d0 = demo.init(lessonEnv(lesson, DEFAULT)) as { days: Int32Array };
    for (const v of d0.days) expect(Math.abs(v - 500) / 21.8).toBeLessThanOrEqual(3);
    expect(demo.view(d0, lessonEnv(lesson, DEFAULT)).caption).not.toContain('Dzień z wynikiem');
    let far = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const env = lessonEnv(lesson, seed);
      const st = demo.init(env) as { days: Int32Array };
      const mx = Math.max(...Array.from(st.days, (v) => Math.abs(v - 500) / 21.8));
      const cap = demo.view(st, env).caption ?? '';
      if (mx > 3) {
        far++;
        expect(cap, `ziarno ${seed}`).toMatch(/Dzień z wynikiem \d+ leży \d+,\d typowego rozrzutu od 500\. Zdrowy sampler daje dzień co najmniej tak daleko średnio raz na [\d\s  ]+ dni/);
      } else expect(cap, `ziarno ${seed}`).not.toContain('Dzień z wynikiem');
    }
    expect(far).toBeGreaterThan(0);
  });

  it('piaskownica: dzień 1 „losowo w kliencie” = krok 1; zasięg błędu z jednym miejscem po przecinku', () => {
    const sb = lesson.sandbox;
    const env = lessonEnv(lesson, DEFAULT);
    const st = sb.init(env);
    const r = run(DEFAULT);
    const step1 = below((r.states[0] as State).client, 0.05);
    const day = sb.readouts!(st, env).find((x) => x.label.startsWith('wynik dnia 1'))!;
    expect(day.value).toBe(step1);
    for (const p of [0.5, 0.05]) {
      const e2 = lessonEnv(lesson, DEFAULT, { p });
      const band = sb.readouts!(sb.init(e2), e2).find((x) => x.label.startsWith('zasięg błędu (19 z 20)'))!;
      expect(band.text, `p = ${p}`).toMatch(/^[\d\s  ]+,\d–[\d\s  ]+,\d$/);
    }
  });

  it('predykcja kroku 2: wąski typ daleko, pas z rachunku trafiony', () => {
    const r = run(DEFAULT);
    const p = lesson.steps[idOf('zakres') - 1].predict!;
    expect(p.id).toBe(PREDICT_RANGE);
    const s3 = r.states[idOf('tysiac')];
    expect(p.reveal([495, 505], s3, r.env).verdict).toBe('daleko');
    expect(p.reveal([458, 543], s3, r.env).verdict).toBe('trafione');
    expect(richToPlain(p.reveal([495, 505], s3, r.env).comment)).toContain('za wąski');
  });
});

// ───────────────────────────── 5. wiele ziaren, pułapki, piaskownica ─────────────────────────────

describe('5.5: twierdzenia zależne od losowania', () => {
  it('ziarna 1–12: pas z rachunku obejmuje ok. 95% dni symulacji; przy użytkownikach rozrzut kilka razy większy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = run(seed).states[0] as State;
      const inBand = Array.from(s.days).filter((d) => d >= 458 && d <= 543).length;
      expect(inBand, `ziarno ${seed}`).toBeGreaterThan(930);
      expect(inBand, `ziarno ${seed}`).toBeLessThan(970);
      expect(sdPop(s.daysUser) / sdPop(s.days), `ziarno ${seed}`).toBeGreaterThan(3);
    }
  });

  it('pułapka 1: dni poza ±1 rozrzut — zwykle kilka do kilkunastu na 30', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo!;
    let total = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const st = demo.init(lessonEnv(lesson, seed)) as { days: Int32Array };
      total += Array.from(st.days).filter((d) => Math.abs(d - 500) > 21.8).length;
    }
    expect(total / 15).toBeGreaterThan(7);
    expect(total / 15).toBeLessThan(12.5);
  });

  it('pułapki 2 i 3: ta sama sól daje próbę w całości w grupie testowej; reszta z dzielenia przekrzywia skład', () => {
    const t2 = lesson.traps[1].demo!;
    const same = t2.init(lessonEnv({ params: t2.params }, DEFAULT, { sol: 'ta-sama' })) as { sampleRest: number; sampleTest: number };
    const other = t2.init(lessonEnv({ params: t2.params }, DEFAULT, { sol: 'inna' })) as { sampleRest: number; sampleTest: number };
    expect(same.sampleRest).toBe(0);
    expect(same.sampleTest).toBeGreaterThan(50);
    expect(other.sampleRest).toBeGreaterThan(other.sampleTest);
    const t3 = lesson.traps[2].demo!;
    const rest = t3.init(lessonEnv({ params: t3.params }, DEFAULT, { regula: 'reszta' })) as { oldIn: number; newIn: number };
    // starzy 1…1600: końcówki 00–04 → 80; nowi 1 000 000 + 10k: końcówka 00 co dziesiąty → 40
    expect(rest).toMatchObject({ oldIn: 80, newIn: 40 });
    const hash = t3.init(lessonEnv({ params: t3.params }, DEFAULT, { regula: 'skrot' })) as { oldIn: number; newIn: number };
    expect(Math.abs(hash.newIn / (hash.newIn + hash.oldIn) - 0.2)).toBeLessThan(0.1);
  });

  it('piaskownica: skrót użytkownika — ci sami użytkownicy w dniach 1 i 5, inna sól — inni', () => {
    const d = lesson.sandbox;
    const at = (params: Record<string, unknown>) => d.init(lessonEnv({ params: d.params }, DEFAULT, params as never)) as { users: number; common: number; count: number };
    const u5 = at({ key: 'uzytkownik', day: 5 });
    expect(u5.common).toBe(u5.users);
    const s5 = at({ key: 'sesja', day: 5 });
    expect(s5.common).toBeLessThan(s5.users / 2);
    expect(at({ key: 'uzytkownik', salt: 2020 }).count).not.toBe(at({ key: 'uzytkownik' }).count);
  });
});

// ───────────────────────────── 6. animacje, kadr, słownik, przebieg domyślny ─────────────────────────────

describe('5.5: animacje i kadr', () => {
  it('t = 0 i t = 1 to obrazy kroków; podpisy w kadrze; klatki szybkie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = run(DEFAULT);
    lesson.steps.forEach((st, i) => {
      if (!st.animate) return;
      const a = r.states[i];
      const b = r.states[i + 1];
      expect(st.animate.frame(a, b, 0, r.env)).toEqual(lesson.view(a, r.env));
      expect(st.animate.frame(a, b, 1, r.env)).toEqual(lesson.view(b, r.env));
      st.animate.frame(a, b, 0.5, r.env); // pamięć podręczna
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
      const r = runSteps(lesson, seed, {}, { [PREDICT_RANGE]: [440, 560] });
      r.views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)).toEqual([]));
    }
    const check = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, params = {}) => {
      const e = lessonEnv({ params: demo.params }, DEFAULT, params);
      const spec: SceneSpec = demo.view(demo.init(e), e);
      expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
    };
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica');
    for (const N of [1000, 100_000]) for (const p of [0.005, 0.5]) for (const key of ['klient', 'uzytkownik']) check(lesson.sandbox, AREA.piaskownica, `piaskownica ${N} ${p} ${key}`, { N, p, key });
    lesson.traps.forEach((t) => check(t.demo!, AREA.pulapki, `pułapka ${t.id}`));
    check(lesson.traps[1].demo!, AREA.pulapki, 'pułapka 2, inna sól', { sol: 'inna' });
    check((lesson.tasks[1] as PredictTask).demo!, AREA.zadania, 'zadanie 2');
  });
});

describe('5.5: słownik i przebieg domyślny', () => {
  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const r = run(DEFAULT);
    const texts: string[] = [];
    lesson.steps.forEach((st, i) => texts.push(resolveText(st.what, r.states[i + 1], r.env), resolveText(st.why, r.states[i + 1], r.env), ...(st.formulas?.(r.states[i + 1], r.env) ?? []).map((f) => f.note ?? '')));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    for (const id of ['próbkowanie procentowe', 'próbkowanie przez skrót', 'próbkowanie spójne', 'jednostka losowania']) expect(findTerm(id)?.lessons).toContain('5.5');
  });

  it('przebieg domyślny: typowe liczby (kryteria wyboru ziarna)', () => {
    const s = run(DEFAULT).states[0] as State;
    const k = below(s.client, 0.05);
    // dzień z ziarna: wyraźnie różny od 500, ale w pasie ±1 rozrzut
    expect(Math.abs(k - 500)).toBeGreaterThanOrEqual(5);
    expect(Math.abs(k - 500)).toBeLessThanOrEqual(21);
    // wśród pierwszych siedmiu sesji jest jedna w próbie (powiększenie pokazuje oba przypadki)
    expect(below(s.client.subarray(0, 7), 0.05)).toBeGreaterThanOrEqual(1);
    // symulacje blisko rachunku
    const inBand = Array.from(s.days).filter((d) => d >= 458 && d <= 543).length;
    expect(Math.abs(inBand / 1000 - 0.95)).toBeLessThan(0.005);
    const far = Array.from(s.days).filter((d) => Math.abs(d - 500) >= 29).length;
    expect(Math.abs(far / 1000 - 0.191)).toBeLessThan(0.01);
    expect(Math.abs(sdPop(s.days) / 21.79 - 1)).toBeLessThan(0.01);
    expect(Math.abs(sdPop(s.daysUser) / 79.36 - 1)).toBeLessThan(0.02);
  });
});
