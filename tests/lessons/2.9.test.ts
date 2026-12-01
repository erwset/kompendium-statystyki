/**
 * Lekcja 2.9 „Ile błędów średnio na sesję?” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson z lessonHarness).
 *   2. Wartości wzorów przeliczone z surowych danych stanu inną drogą niż model.ts (pętle po kolejce,
 *      ręczne losowanie dni z potomków strumienia).
 *   3. „Pokazane składniki dają pokazany wynik” — kalkulator wzoru z liczb na ekranie i działania w tekstach, ziarna 1–20.
 *   4. Liczby kontrolne i klucze odpowiedzi ze specyfikacji.
 *   5. Twierdzenia zależne od losowania (dni z kroku 7) na wielu ziarnach.
 *   6. Manipulacja na każdym ustawieniu suwaka, predykcje, animacje, podpisy w kadrze, słownik.
 *   7. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_SUPPORT, type State } from '../../src/lessons/2.9/lesson';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonDemos, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const VALS = [0, 1, 2, 6];
const SHARES = [0.5, 0.3, 0.15, 0.05];
const N = 1000;
const step = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const formulasAt = (id: string, seed: number, params = {}): LiveFormula[] => {
  const run = runSteps(lesson, seed, params);
  return lesson.steps[step(id) - 1].formulas!(run.states[step(id)], run.env);
};

/** Dzienne sumy: 30 potomków strumienia 2, w każdym 5 000 losowań z progami skumulowanych szans. */
function daysByHand(seed: number): number[] {
  const r = makeEnv(seed, {}).rng(2);
  const cum = [0.5, 0.8, 0.95, 1];
  const out: number[] = [];
  for (let d = 0; d < 30; d++) {
    const f = r.fork();
    let s = 0;
    for (let i = 0; i < 5000; i++) {
      const u = f.float();
      s += VALS[cum.findIndex((c, k) => u < c || k === 3)];
    }
    out.push(s);
  }
  return out;
}

/** Wartość wyrażenia z POKAZANYCH liczb (nawiasy, × i / przed + i −). */
function evalShown(f: LiveFormula): number {
  const toks = f.expr.map((t) => (typeof t === 'string' ? t : parseNumber(t.text.replace('%', '')) ?? NaN));
  let i = 0;
  const atom = (): number => {
    const t = toks[i++];
    if (t === '(') {
      const v = sum();
      i++;
      return v;
    }
    return typeof t === 'number' ? t : Number(t);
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

function expectFormulaShown(f: LiveFormula, where: string): void {
  const text = f.result.text;
  const pct = text.endsWith('%');
  const d = (/,(\d+)/.exec(text)?.[1] ?? '').length;
  const shown = parseNumber(text.replace('%', ''))!;
  const v = evalShown(f) * (pct ? 100 : 1);
  expect(Math.abs(Math.round(v * 10 ** d) / 10 ** d - shown), `${where}: ${f.result.label} = ${text}, z pokazanych liczb ${v}`).toBeLessThan(1e-9);
}

function allTexts(s: State, k: number, env: ReturnType<typeof makeEnv>): string[] {
  const st = lesson.steps[k];
  const out = [resolveText(st.what, s, env), resolveText(st.why, s, env)];
  for (const f of st.formulas?.(s, env) ?? []) if (f.note) out.push(f.note);
  return out.map(richToPlain);
}

// ───────────────────────────── 2. niezależne przeliczenie ─────────────────────────────

describe('wartości wzorów z surowych danych stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed);
      const q = states[0].queue;
      const counts = VALS.map((_, k) => Array.from(q).filter((x) => x === k).length);
      expect(counts).toEqual(SHARES.map((p) => p * N));
      const errors = Array.from(q).reduce((a, k) => a + VALS[k], 0);
      const f2 = lesson.steps[step('rownowaga') - 1].formulas!(states[step('rownowaga')], env);
      expect(f2[0].result.value).toBe(errors);
      expect(f2[1].result.value).toBeCloseTo(errors / N, 12);
      const f3 = lesson.steps[step('szanse') - 1].formulas!(states[step('szanse')], env);
      expect(f3[2].result.value).toBeCloseTo(counts.reduce((a, c, k) => a + (VALS[k] * c) / N, 0), 12);
      const days = daysByHand(seed);
      expect(states[step('dzien')].days).toEqual(days);
      const f7 = lesson.steps[step('dzien') - 1].formulas!(states[step('dzien')], env);
      expect(f7[0].result.value).toBeCloseTo(5000 * (errors / N), 9);
      expect(f7[1].result.value).toBeCloseTo(days.reduce((a, b) => a + b, 0) / 30, 9);
      // kolejka zależy od ziarna, liczebności nie
      if (seed !== DEFAULT) expect(Array.from(q)).not.toEqual(Array.from(runSteps(lesson, DEFAULT).states[0].queue));
    });
  }
});

// ───────────────────────────── 3. pokazane składniki dają pokazany wynik ─────────────────────────────

describe('pokazane liczby się zgadzają', () => {
  it('wzory i działania w tekstach kroków, ziarna 1–20, wszystkie ustawienia suwaka w kroku 5', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const extreme = 6 + (seed % 7);
      const { states, env } = runSteps(lesson, seed, { extreme });
      lesson.steps.forEach((st, k) => {
        const where = `ziarno ${seed}, krok ${st.id}`;
        for (const f of st.formulas?.(states[k + 1], env) ?? []) expectFormulaShown(f, where);
        for (const t of allTexts(states[k + 1], k, env)) found += expectArithmetic(t, where);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('piaskownica, pułapki, sceny zadań i teksty zadań', () => {
    for (const { where, demo } of lessonDemos(lesson)) {
      for (const p of <Params[]>[{}, { skrajna: 20, p1: 0.4, p2: 0.4, pX: 0.4, widok: 'liczebnosci' }, { 'bez-serii': true, rowne: true, odrzuc: true }]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...p });
        const s = demo.init(env);
        for (const f of demo.formulas?.(s, env) ?? []) expectFormulaShown(f, where);
      }
    }
    const texts: string[] = [];
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'liczbowe') texts.push(...t.solution);
      if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
      if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((s) => s.why));
    }
    for (const tr of lesson.traps) texts.push(tr.claim, tr.body);
    for (const w of lesson.sheet.words) if (w.note) texts.push(w.note);
    const found = texts.reduce((a, t) => a + expectArithmetic(richToPlain(t), 'zadania/pułapki/ściąga'), 0);
    expect(found).toBeGreaterThan(15);
  });
});

// ───────────────────────────── 4. liczby kontrolne i klucze ─────────────────────────────

describe('liczby ze specyfikacji', () => {
  it('kroki: 0,9; 900; 2,25; 1,2 przy serii 12; 0,15; 4 500; udział serii jedna trzecia', () => {
    expect(formulasAt('rownowaga', DEFAULT)[0].result.value).toBe(900);
    expect(formulasAt('szanse', DEFAULT)[2].result.text).toBe('0,90');
    expect(formulasAt('dzwignia', DEFAULT, { extreme: 12 })[1].result.value).toBeCloseTo(1.2, 12);
    expect(formulasAt('tak-nie', DEFAULT)[0].result.value).toBeCloseTo(0.15, 12);
    expect(formulasAt('dzien', DEFAULT)[0].result.text).toBe('4 500');
    expect(formulasAt('odpowiedz', DEFAULT)[0].result.value).toBeCloseTo(1 / 3, 9);
    const trap2 = lesson.traps[1].demo!;
    const eq = trap2.init(makeEnv(1, { rowne: true }));
    expect(trap2.readouts!(eq, makeEnv(1, {}))[0].value).toBeCloseTo((0 + 1 + 2 + 6) / 4, 12);
    const trap3 = lesson.traps[2].demo!;
    const drop = trap3.init(makeEnv(1, { odrzuc: true }));
    const r = trap3.readouts!(drop, makeEnv(1, {}));
    expect(r[0].value).toBeCloseTo(0.6 / 0.95, 12);
    expect(r[1].text).toBe('3 158');
    expect(r[2].text).toBe('−30%');
  });

  it('zadania: 0,60 z pomyłkami 1,5 / 0 / 0,25; belka 1,35; seria 12 → 1,2', () => {
    const z1 = lesson.tasks[0] as NumericTask;
    expect(z1.answer).toBeCloseTo(0 * 0.6 + 1 * 0.25 + 2 * 0.1 + 3 * 0.05, 12);
    expect(z1.mistakes!.map((m) => Number(m.value.toFixed(4)))).toEqual(expect.arrayContaining([1.5, 0, 0.25]));
    for (const m of z1.mistakes!) expect(gradeTask(z1, String(m.value).replace('.', ',')).details.join(' ')).toContain(richToPlain(m.message).slice(0, 20));
    const z3 = lesson.tasks[2] as PredictTask;
    const st = z3.demo!.init(makeEnv(DEFAULT, {}));
    expect(gradePredict(z3, 1.2, st, makeEnv(DEFAULT, {})).verdictKind).toBe('trafione');
    const wrong = gradePredict(z3, 1.8, st, makeEnv(DEFAULT, {}));
    expect(wrong.verdictKind).not.toBe('trafione');
    expect(richToPlain(wrong.details[0])).toContain('dwa razy więcej');
  });

  it('manipulacja: warunek prawdziwy tylko w 1,35, status zgodny z kierunkiem przy KAŻDYM ustawieniu', () => {
    const z2 = lesson.tasks[1] as ManipulationTask;
    for (let k = 0; k <= 200; k++) {
      const env = makeEnv(DEFAULT, { podpora: k * 0.05 });
      const res = gradeManipulation(z2, z2.demo.init(env), env);
      const status = richToPlain(res.status);
      expect(res.ok, `podpora ${k * 0.05}`).toBe(k === 27);
      if (k < 27) expect(status).toContain('w prawo');
      if (k > 27) expect(status).toContain('w lewo');
      if (k !== 27) expect(status).not.toMatch(/1,35/);
    }
  });

  it('predykcja kroku 2: 0,90 trafione, 2,25 i 1 nie; komentarz do 2,25 mówi o równych masach', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const p = lesson.steps[step('rownowaga') - 1].predict!;
    const s = states[step('rownowaga')];
    expect(gradePredict(p, 0.9, s, env).verdictKind).toBe('trafione');
    expect(gradePredict(p, 1, s, env).verdictKind).toBe('blisko');
    const plain = gradePredict(p, 2.25, s, env);
    expect(plain.verdictKind).toBe('daleko');
    expect(richToPlain(plain.details[0])).toContain('tyle samo');
    // treść i podpowiedzi to napisy stałe
    expect(typeof p.prompt).toBe('string');
    const withGuess = runSteps(lesson, DEFAULT, {}, { [PREDICT_SUPPORT]: 2.25 });
    const labels = (withGuess.views[step('rownowaga')].actors.find((a) => a.id === 'podpisy') as { items: Array<{ text: string }> }).items;
    expect(labels.some((l) => l.text === 'Twój typ: 2,25')).toBe(true);
  });
});

// ───────────────────────────── 5. losowanie dni ─────────────────────────────

describe('krok 7 na wielu ziarnach', () => {
  it('dni leżą wokół 4 500, średnia z 30 dni blisko; zdania o liczbie dni powyżej i poniżej się zgadzają', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 15; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const days = states[step('dzien')].days!;
      const avg = days.reduce((a, b) => a + b, 0) / days.length;
      expect(Math.abs(avg - 4500), `ziarno ${seed}`).toBeLessThan(4 * 97.2 / Math.sqrt(30));
      for (const d of days) expect(Math.abs(d - 4500)).toBeLessThan(5 * 97.2);
      const why = richToPlain(resolveText(lesson.steps[step('dzien') - 1].why, states[step('dzien')], env));
      const above = days.filter((d) => d > 4500).length;
      expect(why).toContain(`powyżej: ${above} `);
    }
  });
});

// ───────────────────────────── 6. animacje, podpisy, słownik ─────────────────────────────

describe('obraz', () => {
  it('animacje: t = 0 i t = 1 to obrazy kroków, bez skoków; klatka szybka', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    const { states, env, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((st, k) => {
      if (!st.animate) return;
      expect(st.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(st.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      st.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (let i = 0; i < 10; i++) st.animate.frame(states[k], states[k + 1], 0.3 + i * 0.05, env);
      expect((performance.now() - t0) / 10, `krok ${st.id}: czas klatki`).toBeLessThan(12);
    });
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      for (const extreme of [6, 9, 12]) {
        const { views } = runSteps(lesson, seed, { extreme }, { [PREDICT_SUPPORT]: 2.25 });
        views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, seria ${extreme}, pozycja ${i}`)));
      }
    }
    const area = (where: string) => (where.startsWith('piaskownica') ? AREA.piaskownica : where.startsWith('pułapka') ? AREA.pulapki : AREA.zadania);
    for (const { where, demo } of lessonDemos(lesson)) {
      const variants: Array<Record<string, unknown>> = [{}];
      for (const p of demo.params) {
        if (p.kind === 'toggle') variants.push({ [p.id]: true });
        if (p.kind === 'choice') for (const o of p.options ?? []) variants.push({ [p.id]: o.value });
        if (p.kind === 'slider') variants.push({ [p.id]: p.min }, { [p.id]: p.max });
      }
      variants.push({ najczestsza: true, wklady: true }, { najczestsza: true, widok: 'liczebnosci' }, { p1: 0.5, p2: 0, pX: 0 });
      for (const v of variants) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...v } as never);
        let s = (demo as Demo<unknown>).init(env);
        const spec: SceneSpec = demo.view(s, env);
        problems.push(...labelProblems(spec, area(where).W, area(where).H, `${where} ${JSON.stringify(v)}`));
        for (const a of demo.actions ?? []) {
          const g = a.run(s, env);
          let r = g.next();
          while (!r.done) r = g.next();
          s = r.value;
          problems.push(...labelProblems(demo.view(s, env), area(where).W, area(where).H, `${where} po akcji ${JSON.stringify(v)}`));
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik; hasła tej lekcji są w słowniku', () => {
    const texts: string[] = [];
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((st, k) => texts.push(resolveText(st.what, states[k + 1], env), resolveText(st.why, states[k + 1], env)));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(4);
    for (const id of links) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    for (const id of ['zmienna losowa', 'rozkład prawdopodobieństwa', 'wartość oczekiwana']) expect(findTerm(id)?.lessons).toContain('2.9');
  });
});

// ───────────────────────────── 7. przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it('dni typowe, losowanie w piaskownicy kończy się blisko wartości oczekiwanej', () => {
    const days = daysByHand(DEFAULT);
    const avg = days.reduce((a, b) => a + b, 0) / days.length;
    expect(Math.abs(avg - 4500)).toBeLessThanOrEqual(12);
    for (const d of days) expect(Math.abs(d - 4500)).toBeLessThanOrEqual(230);
    expect(days.filter((d) => d > 4500).length).toBeGreaterThanOrEqual(12);
    expect(days.filter((d) => d < 4500).length).toBeGreaterThanOrEqual(12);
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const g = lesson.sandbox.actions![0].run(lesson.sandbox.init(env), env);
    let r = g.next();
    while (!r.done) r = g.next();
    const drawn = (r.value as { drawn: number[] }).drawn;
    expect(drawn.length).toBe(1000);
    expect(Math.abs(drawn.reduce((a, b) => a + b, 0) / drawn.length - 0.9)).toBeLessThanOrEqual(0.04);
  });
});

// ───────────────────────────── 8. poprawki po recenzji ─────────────────────────────

describe('poprawki po recenzji', () => {
  it('ściąga: para (nazwa, wzór) czyta się jak równanie', () => {
    const f = lesson.sheet.words.find((w) => w.name.includes('tak/nie'))!;
    expect(f.name.startsWith('wartość oczekiwana')).toBe(true);
    expect(f.formula).not.toContain('=');
  });

  it('pułapka 3 tłumaczy, czemu spadek to nie udział serii', () => {
    const t = lesson.traps.find((x) => x.id === 'rzadka-skrajnosc')!;
    expect(t.body).toContain('−30%, a nie −33%, bo po odrzuceniu pozostałe szanse dzielimy przez 0,95');
  });

  it('pułapki 1 i 3 po odrzuceniu serii: podpisy z trzema miejscami, jak we wzorze', () => {
    for (const id of ['typowa-sesja', 'rzadka-skrajnosc']) {
      const demo = lesson.traps.find((x) => x.id === id)!.demo as Demo<unknown>;
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), [demo.params[0].id]: true } as never);
      const spec = demo.view(demo.init(env), env);
      const texts = spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((l) => l.text) : []));
      expect(texts, id).toEqual(expect.arrayContaining(['0,526', '0,316', '0,158']));
      if (id === 'rzadka-skrajnosc') expect(texts).toEqual(expect.arrayContaining(['0,000']));
    }
  });

  it('piaskownica: uwaga o obcięciu nazywa każdą obciętą szansę', () => {
    const note = (v: Record<string, unknown>): string => {
      const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...v } as never);
      const s = lesson.sandbox.init(env);
      return lesson.sandbox.readouts!(s, env).find((r) => r.label === 'uwaga')?.text ?? '';
    };
    expect(note({ p2: 1 })).toBe('suwaki dawały razem więcej niż 1 — obcięte: szansa wartości 2 do 0,70, szansa wartości skrajnej do 0,00');
    expect(note({ p1: 1 })).toContain('szansa wartości 2 do 0,00');
    expect(note({ pX: 1 })).toBe('suwaki dawały razem więcej niż 1 — szansa wartości skrajnej obcięta do 0,55');
    expect(note({})).toBe('');
  });

  it('krok 7: średnia z 30 dni zawsze w całych błędach', () => {
    for (const seed of [2, 16, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[step('dzien')];
      const days = st.days!;
      const avg = Math.round(days.reduce((a, b) => a + b, 0) / days.length);
      const what = richToPlain(resolveText(lesson.steps[step('dzien') - 1].what, st, env)).replace(/\s/g, ' ');
      expect(what).toMatch(/średnio \d[\d ]*\.$/);
      expect(what).toContain(`średnio ${String(avg).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}.`);
    }
  });
});
