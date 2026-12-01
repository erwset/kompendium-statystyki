import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import { zoneVisitsFromSamples } from '../../src/stats/spatial';
import lesson, { PREDICT_ARC, PREDICT_MEDIAN, derived, type State } from '../../src/lessons/12.6/lesson';
import { DEFAULT_WORLD, TRUE_MEDIAN, bestArcOptions, sessionEndOnGrid, simulateWeek } from '../../src/lessons/12.6/model';
import { z4Truth } from '../../src/lessons/12.6/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ARC]: 'tunel-arena', [PREDICT_MEDIAN]: 65 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const at = (s: State) => s.week.visits.flat().filter((v) => v.zone === 'arena');

/** Niezależny Kaplan–Meier: pętla po posortowanych czasach, wyjścia przed urwaniami. */
function kmMedian(times: number[], events: number[]): number {
  const o = times.map((t, i) => [t, events[i]]).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let s = 1, i = 0;
  while (i < o.length) {
    const t = o[i][0], risk = o.length - i;
    let d = 0;
    while (i < o.length && o[i][0] === t) { d += o[i][1]; i++; }
    s *= 1 - d / risk;
    if (s <= 0.5 + 1e-12) return t;
  }
  return NaN;
}
const med = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

it('przeliczenie inną drogą (3 ziarna): przejścia, mediany, Kaplan–Meier', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('odpowiedz') + 1];
    let aT = 0, aAll = 0;
    for (const vs of s.week.visits) for (let i = 0; i + 1 < vs.length; i++) if (vs[i].zone === 'arena') { aAll++; if (vs[i + 1].zone === 'tunel') aT++; }
    expect(formulasAt(idx('tabela'), states, env)[0].result.value).toBeCloseTo(aT / aAll, 12);
    const v = at(s), t = v.map((x) => x.duration), e = v.map((x) => (x.censored ? 0 : 1));
    const [fn, fd] = formulasAt(idx('mediany'), states, env);
    expect(fn.result.value).toBe(med(t));
    expect(fd.result.value).toBe(med(t.filter((_, i) => e[i] === 1)));
    expect(derived(s).d.km).toBe(kmMedian(t, e));
    const km = formulasAt(idx('km'), states, env);
    // wynik = pokazany odsetek krzywej; wszystkie odsetki wzoru z tą samą liczbą miejsc
    const surv = derived(s).d.rows.find((r) => r.survival <= 0.5)!.survival, dd = km[1].result.text.split(',')[1].length;
    expect(km[1].result.text).toBe(surv.toFixed(dd).replace('.', ','));
    expect(Number(km[1].result.text.replace(',', '.'))).toBeLessThanOrEqual(0.5);
    for (const t of km[1].expr) if (typeof t !== 'string') expect(t.text.split(',')[1]?.length, t.label).toBe(dd);
    expect(km[1].expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label)).toEqual(['odsetek tuż przed tą chwilą', 'szansa przetrwania chwili']);
  }
});

it('wizyty z modelu = zoneVisitsFromSamples na próbkach (krok 1 s i 8 s)', () => {
  const rng = new Rng(77, 1);
  for (const step of [1, 8]) {
    const w = simulateWeek(rng.fork(), { ...DEFAULT_WORLD, sessions: 30, step });
    w.truth.forEach((tv, k) => {
      const times: number[] = [], zones: string[] = [];
      for (let t = 0; t < w.ends[k]; t += step) { times.push(t); zones.push(tv.find((v) => v.enter <= t && t < v.exit)!.zone); }
      expect(w.visits[k]).toEqual(zoneVisitsFromSamples(times, zones, sessionEndOnGrid(w.ends[k], step)));
    });
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('predykcje: proste mediany i zła opcja łuku nigdy nie są „blisko”/„trafione” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pm = lesson.steps[idx('mediany')].predict as PredictTask, pa = lesson.steps[idx('diagram')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('mediany') + 1], d = derived(s).d;
    for (const g of [d.naive, d.dropped]) if (Math.abs(g - TRUE_MEDIAN) > 4) expect(pm.reveal(g, s, env).verdict, `ziarno ${seed}`).toBe('daleko');
    expect(pm.reveal(TRUE_MEDIAN, s, env).verdict).toBe('trafione');
    const sd = states[idx('diagram') + 1];
    expect(pa.reveal('warsztat-arena', sd, env).verdict).toBe('daleko');
    for (const o of ['hol-galeria', 'tunel-arena', 'warsztat-arena']) expect(pa.reveal(o, sd, env).verdict, `ziarno ${seed}`).toBe(bestArcOptions(derived(sd).t).includes(o) ? 'trafione' : 'daleko');
  }
});

it('przebieg domyślny: obie proste mediany ≥ 8 s pod KM, KM ±4 s od prawdy, najgrubszy łuk Tunel–Arena, koniec sesji najczęściej w Arenie', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[states.length - 1], r = derived(s);
  expect(r.d.naive).toBeLessThanOrEqual(r.d.km - 8);
  expect(r.d.dropped).toBeLessThanOrEqual(r.d.km - 8);
  expect(Math.abs(r.d.km - TRUE_MEDIAN)).toBeLessThanOrEqual(4);
  expect(Math.max(...r.t.endings)).toBe(r.t.endings[5]);
  const text = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, s, env));
  expect(text).toContain('Tunel a Arena');
  expect(text).toContain(`${String(r.d.km.toFixed(1)).replace('.', ',')} s`);
  expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain(`${String(r.d.naive.toFixed(1)).replace('.', ',')} s`);
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('12.6-z1') as NumericTask, z2 = task('12.6-z2') as NumericTask;
  expect(z1.answer).toBe(90);
  expect(gradeTask(z1, '90 s').correct).toBe(true);
  for (const w of ['67,5', '55', '60']) expect(gradeTask(z1, w).correct).toBe(false);
  expect(z2.answer).toBeCloseTo(39.595, 3);
  expect(gradeTask(z2, '39,6%').correct).toBe(true);
  expect(gradeTask(z2, '39,6').correct).toBe(true);
  for (const w of ['65,5', '60,4', '0,4']) expect(gradeTask(z2, w).correct).toBe(false);
});

it('zadanie 4: krótsze sesje — naiwna spada, KM zostaje (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z4 = task('12.6-z4') as PredictTask;
  for (let seed = 1; seed <= 6; seed++) expect(z4Truth(z4.demo!.init(makeEnv(seed, {}))), `ziarno ${seed}`).toBe('naiwna');
});

describe('pułapki i piaskownica — twierdzenia na wielu ziarnach', () => {
  const trap = (id: string): Demo<any> => lesson.traps.find((t) => t.id === id)!.demo!;
  it('pamięć 0,9: pierwszy rząd z Tunelu blisko pół na pół, drugi rząd ≥ 80% dalej (8 ziaren)', () => {
    let ok = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const env = makeEnv(seed, { keep: 0.9 }), s = trap('tunel-losowo').init(env);
      const fromHol = s.mem.hol[1] / (s.mem.hol[0] + s.mem.hol[1]), fromArena = s.mem.arena[0] / (s.mem.arena[0] + s.mem.arena[1]);
      const th = s.t.counts[4][0], ta = s.t.counts[4][5], first = ta / (th + ta);
      if (fromHol >= 0.8 && fromArena >= 0.8 && first > 0.4 && first < 0.6) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(7);
  });
  it('sesje 30 min: trzy mediany blisko; 2 min: proste daleko od KM (6 z 8 ziaren)', () => {
    let near = 0, far = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const l = trap('wyrzucam-urwane').init(makeEnv(seed, { med: 30 })).d, sh = trap('wyrzucam-urwane').init(makeEnv(seed, { med: 2 })).d;
      if (Math.abs(l.naive - l.km) <= 5 && Math.abs(l.dropped - l.km) <= 5) near++;
      if (sh.km - sh.naive >= 15 && sh.km - sh.dropped >= 15 && Math.abs(sh.km - TRUE_MEDIAN) <= 12) far++;
    }
    expect(near).toBeGreaterThanOrEqual(6);
    expect(far).toBeGreaterThanOrEqual(6);
  });
  it('domyślna piaskownica i pokaz pułapki 1 dają liczby kroków', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), d = derived(states[1]).d;
    const env = makeEnv(DEFAULT, { n: 200, med: 6, arena: 90, keep: 0.5, krok: '1', strefa: 'arena', mediana: 'km', widok: 'luki' });
    expect(lesson.sandbox.init(env).d.km).toBe(d.km);
    expect(trap('wyrzucam-urwane').init(makeEnv(DEFAULT, { med: 6 })).d.naive).toBe(d.naive);
  });
  it('krok zapisu 8 s: zawsze mniej wizyt w Arenie; przy domyślnym ziarnie mediana KM wyraźnie wyższa, jak mówi wstęp', () => {
    const base = { n: 200, med: 6, arena: 90, keep: 0.5, strefa: 'arena', mediana: 'km', widok: 'luki' };
    for (const seed of [DEFAULT, 2, 12345, 1, 3, 4, 5, 6, 7, 8]) {
      const a = lesson.sandbox.init(makeEnv(seed, { ...base, krok: '1' })).d, b = lesson.sandbox.init(makeEnv(seed, { ...base, krok: '8' })).d;
      expect(b.n, `ziarno ${seed}`).toBeLessThan(a.n);
      if (seed === DEFAULT) expect(b.km).toBeGreaterThanOrEqual(a.km + 3);
    }
    expect(lesson.sandbox.intro).toContain('sklejają się w jedną dłuższą');
  });
});

it('teksty: przedział 95% z metodą, model mediany objaśniony, pamięć w Tunelu tylko w pokazie', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const km = richToPlain(resolveText(lesson.steps[idx('km')].what, states[idx('km') + 1], env));
  expect(km).toMatch(/przedział 95%: \d+,\d–\d+,\d s\. Ten przedział traktuje każdą wizytę jak osobny przypadek/);
  expect(km).toContain(`bootstrapu po sesjach (krok ${idx('odpowiedz') + 1})`);
  const m5 = richToPlain(resolveText(lesson.steps[idx('mediany')].what, states[idx('mediany') + 1], env));
  expect(m5).toContain('10 s plus losowy dodatek, średnio 80 s');
  expect(m5).toContain('10 + 0,6931 × 80 = 65,45 s, czyli ok. 65,5 s');
  const p = lesson.steps[idx('mediany')].predict as PredictTask;
  expect(p.hints[2]).toContain('10 + 0,6931 × 80 = 65,45 s');
  expect(p.explanation).toContain('10 + 0,6931 × 80 = 65,45 s');
  const t2 = lesson.traps.find((t) => t.id === 'tunel-losowo')!;
  expect(t2.body).not.toContain('W Tunelu tak nie jest');
  expect(t2.body).toContain('„brak pamięci” oba rzędy się zgadzają');
  const v6 = lesson.view(states[idx('km') + 1], env).overlays!.find((o) => o.id === 'mediany') as { rows: Array<{ header: string }> };
  expect(v6.rows.map((r) => r.header)).toContain('przedział 95% (wizyty jak niezależne)');
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const top of [false, true]) runSteps(lesson, seed, { gora: top }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}/${top}`)).toEqual([]));
  }
  const base = { n: 200, med: 6, arena: 90, keep: 0.5, krok: '1', strefa: 'arena', mediana: 'km', widok: 'luki' };
  for (const widok of ['luki', 'tabela', 'linie']) for (const strefa of ['arena', 'tunel', 'taras']) for (const extra of [{}, { n: 2000, med: 30 }, { n: 50, med: 2, krok: '8' }]) {
    const env = makeEnv(DEFAULT, { ...base, widok, strefa, ...extra });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${widok}/${strefa}/${JSON.stringify(extra)}`)).toEqual([]);
  }
  for (const t of lesson.traps) for (const p of t.demo!.params) for (const v of p.values ?? [p.min, p.default, p.max]) {
    const env = makeEnv(DEFAULT, { [p.id]: v as number });
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = (t as { demo?: Demo<any> }).demo;
    if (!demo) continue;
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('założenie Kaplana–Meiera (cenzurowanie nieinformatywne) w kroku, pułapce i zadaniu 4', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const why = richToPlain(resolveText(lesson.steps[idx('km')].why, states[idx('km') + 1], env));
  expect(why).toContain('cenzurowanie nieinformatywne');
  expect(why).toContain('Kaplan–Meier też zawyży medianę');
  expect(lesson.traps.some((t) => t.body.includes('koniec sesji nie zależy od tego'))).toBe(true);
  const z4 = task('12.6-z4');
  expect(z4.hints[2]).toContain('o ile koniec sesji nie zależy od tego, co dzieje się w Arenie');
  expect(z4.explanation).toContain('o ile koniec sesji nie zależy');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
