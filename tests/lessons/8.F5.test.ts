/**
 * Lekcja 8.F5 „Test Mantela” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z Pythona (numpy/scipy; przegląd wszystkich 40 320 ułożeń 8 sond, docs/specs/8.F5.md):
 * r = 0,440288, ułożeń z r co najmniej tak dużym 2 100, p = 2 100 / 40 320, naiwne p (pearsonr, jednostronnie) = 0,0095193,
 * typowy rozrzut r 0,233841, granica 95% ułożeń 0,446662, r bez sond G i H = −0,039271;
 * zadanie 1: r = 55 / pierwiastek z (683,33 × 5,5) = 0,897150, 24 ułożenia, 2 z nich dają r co najmniej tak duże.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_P } from '../../src/lessons/8.F5/lesson';
import { sheet as authorSheet } from '../../src/lessons/8.F5/sheet';
import { LESSON_DATA } from '../../src/lessons/8.F5/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { r: 0.44028791139522677, count: 2100, total: 40320, naiveP: 0.009519253123221827, naiveT: 2.5004399802065174, sd: 0.23384138918083633, q95: 0.44666158580700555, noGH: -0.039270851891264814 };
const DEFAULT = lesson.defaultSeed!;
/** Cienka niełamliwa spacja tysięcy → zwykła spacja (do porównań z napisami w teście). */
const plain = (t: string): string => t.replace(/ /g, ' ');
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const finish = <T>(g: Generator<T, T>): T => {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
};

/** Przeliczenie inną drogą: pętle po surowych położeniach i czasach, rekurencyjny przegląd wszystkich ułożeń. */
function independent(d: { x: readonly number[]; z: readonly number[]; v: readonly number[] }) {
  const n = d.x.length;
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  const dist = pairs.map(([i, j]) => Math.sqrt((d.x[i] - d.x[j]) ** 2 + (d.z[i] - d.z[j]) ** 2));
  const corr = (a: number[], b: number[]): number => {
    const ma = a.reduce((s, x) => s + x, 0) / a.length;
    const mb = b.reduce((s, x) => s + x, 0) / b.length;
    let sab = 0;
    let saa = 0;
    let sbb = 0;
    for (let k = 0; k < a.length; k++) {
      sab += (a[k] - ma) * (b[k] - mb);
      saa += (a[k] - ma) ** 2;
      sbb += (b[k] - mb) ** 2;
    }
    return sab / Math.sqrt(saa * sbb);
  };
  const r = corr(dist, pairs.map(([i, j]) => Math.abs(d.v[i] - d.v[j])));
  let count = 0;
  let total = 0;
  const rec = (order: number[], rest: number[]): void => {
    if (rest.length === 0) {
      total++;
      if (corr(dist, pairs.map(([i, j]) => Math.abs(d.v[order[i]] - d.v[order[j]]))) >= r - 1e-9) count++;
      return;
    }
    rest.forEach((q, k) => rec([...order, q], rest.filter((_, m) => m !== k)));
  };
  rec([], Array.from({ length: n }, (_, i) => i));
  return { r, count, total };
}

describe('8.F5: liczby kroków', () => {
  it('przeliczenie inną drogą: r, liczba ułożeń i p zgadzają się z Pythonem (3 ziarna)', () => {
    const own = independent(LESSON_DATA);
    expect(own.r).toBeCloseTo(REF.r, 12);
    expect(own.total).toBe(REF.total);
    expect(own.count).toBe(REF.count);
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.r, 12);
      expect(r.pValue).toBeCloseTo(REF.count / REF.total, 12);
      expect(r.alternative).toBe('greater');
      expect(states[0].data.v).toEqual([17.1, 17.6, 17.3, 17.2, 17.6, 17.4, 18.2, 19.2]);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(30);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT);
    const text = (id: string, what = true): string => {
      const k = idx(id);
      return plain(richToPlain(resolveText(what ? lesson.steps[k].what : lesson.steps[k].why, states[k + 1], env)));
    };
    expect(text('dane')).toContain('8 × 7 / 2 = 28.');
    expect(text('macierze')).toContain('A–B = pierwiastek z (15 × 15 + 25 × 25) = pierwiastek z 850 = 29,2 m');
    expect(text('macierze')).toContain('17,6 − 17,1 = 0,5 ms');
    expect(text('korelacja')).toContain('r = 0,440');
    expect(text('korelacja')).toContain('0,743 ms');
    expect(text('korelacja')).toContain('t = 2,50, p = 0,0095 (jednostronnie, jak test Mantela niżej).');
    expect(text('korelacja', false)).toContain('mają zwykle większą różnicę czasów klatki');
    expect(text('dane')).toContain('Na planie Galerii (75 × 40 m)');
    expect(text('efekt')).toContain('dla tych 8 sond i ich czasów żadne ułożenie nie daje r większego niż 0,71');
    expect(text('zalozenia', false)).toContain('Założenie (b) decyduje, czy test w ogóle zauważy związek');
    expect(text('tasowanie')).toContain('8 × 7 × 6 × 5 × 4 × 3 × 2 × 1 = 40 320 sposobów');
    expect(text('swiat')).toContain('2 100 / 40 320 = 0,052');
    expect(text('swiat')).toContain('5,5 raza');
    expect(text('swiat', false)).toContain('0,234');
    expect(text('swiat', false)).toContain('0,192');
    expect(text('efekt')).toContain('0,440 / 0,234 = 1,88.');
    expect(text('efekt')).toContain('to 0,447, a nasze r leży poniżej niej');
    expect(text('efekt')).toContain('spada do −0,04');
    expect(text('odpowiedz')).toContain('za mało, żeby wykluczyć przypadek: p = 0,052 leży powyżej granicy 5%');
    expect(text('odpowiedz')).toContain('p = 0,0095');
  });

  it('liczby pomocnicze zgadzają się z Pythonem (rozrzut, granica 95%, naiwne t i p, r bez G i H)', () => {
    const { env, states } = runSteps(lesson, DEFAULT);
    const f = (id: string): LiveFormula[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env);
    const naive = f('korelacja').find((x) => x.result.label === 't naiwne')!;
    expect(naive.result.value).toBeCloseTo(REF.naiveT, 9);
    const z = f('efekt')[0];
    expect(z.result.value).toBeCloseTo(REF.r / REF.sd, 9);
    const sd = z.expr.find((e) => typeof e !== 'string' && e.label === 'typowy rozrzut r');
    expect(typeof sd === 'object' && sd.value).toBeCloseTo(REF.sd, 9);
    const efekt = plain(richToPlain(resolveText(lesson.steps[idx('efekt')].what, states[idx('efekt') + 1], env)));
    expect(efekt).toContain(String(REF.q95.toFixed(3)).replace('.', ','));
    expect(REF.noGH).toBeCloseTo(-0.04, 2);
    expect(Math.abs(REF.naiveP - 0.0095)).toBeLessThan(0.00005);
  });

  it('karta testu wypełnia się krok po kroku, świat bez związku od kroku „swiat”', () => {
    const { views } = runSteps(lesson, DEFAULT);
    const rows = (v: (typeof views)[number]): string[] => (v.overlays![0] as TableOverlay).rows.map((r) => plain(r.cells[0].text as string));
    const filled = views.map((v) => rows(v).filter((t) => t !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
    const last = rows(views[views.length - 1]);
    expect(last[1]).toBe('8 sond, 28 par');
    expect(last[2]).toBe('r = 0,440');
    expect(last[3]).toBe('40 320 ułożeń');
    expect(last[4]).toBe('p = 0,052');
  });

  it('symulacja: losowe tasowania sond dają p bliskie przeglądowi wszystkich ułożeń (ziarna 1–5)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(9_999);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThan(0.04);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThan(0.065);
      expect(sim.observed).toBeCloseTo(REF.r, 9);
    }
  });
});

describe('8.F5: predykcja w kroku „tasowanie”', () => {
  it('poprawnie „większe”; „podobne” i „mniejsze” dostają „daleko” (ziarna 1–5)', () => {
    const k = idx('tasowanie');
    const p = lesson.steps[k].predict as PredictTask;
    expect(p.id).toBe(PREDICT_P);
    for (let seed = 1; seed <= 5; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, { [PREDICT_P]: 'wieksze' });
      const s = states[idx('swiat') + 1];
      expect(p.reveal('wieksze', s, env).verdict).toBe('trafione');
      expect(p.reveal('podobne', s, env).verdict).toBe('daleko');
      expect(p.reveal('mniejsze', s, env).verdict).toBe('daleko');
      expect(p.reveal('wieksze', s, env).truthText).toBe('0,052 (naiwne: 0,0095)');
    }
    expect(p.revealAt).toBe('swiat');
    expect(richToPlain(p.prompt)).toContain('p = 0,0095');
    expect(richToPlain(p.prompt)).not.toContain('0,052');
  });
});

describe('8.F5: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji, 3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('każda para wybrana suwakiem: podpisy w kadrze i nic pod nakładką', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let k = 0; k < 28; k += 3) {
      const env = makeEnv(DEFAULT, { para: String(k) });
      expect(cardLayoutProblems(lesson, env), `para ${k}`).toEqual([]);
      runSteps(lesson, DEFAULT, { para: String(k) }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `para ${k}/${i}`)).toEqual([]));
    }
  });

  it('podpisy w kadrze: kroki (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  });

  it('animacje: t = 0 / t = 1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    expect(lesson.steps.filter((s) => s.animate).map((s) => s.id)).toEqual(['tasowanie', 'symulacja']);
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

  it('tasowanie w animacji przestawia czasy sond i zmienia r na wykresie', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const k = idx('tasowanie');
    type Labels = { items: Array<{ text: string }> };
    const frame = (t: number) => lesson.steps[k].animate!.frame(states[k], states[k + 1], t, env).actors;
    const label = (t: number): string => (frame(t).find((x) => x.id === 'wykres-r') as unknown as Labels).items[0].text;
    const times = (t: number): string => (frame(t).find((x) => x.id === 'czasy') as unknown as Labels).items.map((i) => i.text).join('|');
    const ts = [0.1, 0.3, 0.5, 0.7, 0.9];
    expect(new Set(ts.map(label)).size).toBeGreaterThan(1);
    expect(new Set(ts.map(times)).size).toBeGreaterThan(1);
    expect(ts.map(times).every((x) => x !== times(1))).toBe(true);
    expect(label(0.5)).toMatch(/^r = /);
  });
});

describe('8.F5: zadania', () => {
  it('zadanie 1: r = 0,897, pomyłki ze specyfikacji, 24 ułożenia i p w wyjaśnieniu', () => {
    const t = task<NumericTask>('8.F5-z1');
    expect(t.answer).toBeCloseTo(0.897149958941, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([0.921, 0.891]);
    expect(gradeTask(t, '0,897').correct).toBe(true);
    expect(gradeTask(t, '0,90').correct).toBe(true);
    expect(gradeTask(t, '0,921').correct).toBe(false);
    expect(gradeTask(t, '0,89').correct).toBe(false);
    expect(plain(richToPlain(t.explanation))).toContain('Cztery sondy dają 24 ułożenia czasów; 2 z nich dają r co najmniej tak duże, więc p = 2 / 24 = 0,083.');
    expect(t.solution.join(' ')).toContain('55 / pierwiastek z (683,3 × 5,5) = 55 / 61,3 = 0,897');
    expect(independent({ x: [0, 10, 20, 40], z: [0, 0, 0, 0], v: [16, 17, 17, 19] })).toMatchObject({ total: 24, count: 2 });
  });

  it('zadanie 2: błędne są zdania pierwsze i trzecie, liczby z modelu', () => {
    const t = task<FindErrorTask>('8.F5-z2');
    expect(t.segments.map((s) => s.isError)).toEqual([true, false, true, false]);
    expect(t.segments[0].text).toContain('p = 0,0095');
    expect(t.segments[2].text).toContain('44%');
    expect(plain(t.segments[3].text)).toContain('40 320');
  });

  it('zadanie 3: odpowiedź 22 m na kilku ziarnach, odsetki bliskie wartościom z Pythona', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.F5-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [0, 15, 22, 26, 30].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), polozenie: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
      const det = [0, 15, 22, 26, 30].map((v) => {
        const env = makeEnv(seed, { polozenie: v });
        return t.demo.readouts!(t.demo.init(env), env)[1].value!;
      });
      expect(det[0], `ziarno ${seed}`).toBeGreaterThan(0.58);
      expect(det[0]).toBeLessThan(0.82);
      expect(det[1]).toBeGreaterThan(0.5);
      expect(det[2]).toBeGreaterThan(0.2);
      expect(det[2]).toBeLessThan(0.36);
      expect(det[4]).toBeLessThan(0.2);
      expect(det[4]).toBeGreaterThan(0.02);
    }
  });
});

describe('8.F5: piaskownica i pułapka', () => {
  const sb = lesson.sandbox as Demo<any>;
  const trap = lesson.traps[0].demo as Demo<any>;

  it('piaskownica: domyślnie 8 sond i przegląd wszystkich ułożeń; przy 40 sondach losowe tasowania', () => {
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const st = sb.init(env);
    expect(st.exact).toBe(true);
    expect(st.rs.length).toBe(40_320);
    expect(plain(sb.readouts!(st, env).find((r) => r.label === 'sposób liczenia p')!.text)).toBe('wszystkie 40 320 ułożeń');
    const big = makeEnv(DEFAULT, { ...defaultParams(sb.params), n: 40, tasowania: 1999 });
    const stBig = sb.init(big);
    expect(stBig.exact).toBe(false);
    expect(stBig.rs.length).toBe(1999);
    expect(plain(sb.readouts!(stBig, big).find((r) => r.label === 'liczba par')!.text)).toBe('780');
    expect(sb.intro).toContain('nowe sondy');
    expect(sb.intro).toContain('test Mantela alarmuje w ok. 5% światów, test naiwny częściej');
    const four = makeEnv(DEFAULT, { ...defaultParams(sb.params), n: 4 });
    expect(plain(sb.readouts!(sb.init(four), four).find((r) => r.label === 'sposób liczenia p')!.text)).toBe('wszystkie 24 ułożenia');
  });

  it('zadanie 3: położenie gorącego miejsca opisane jednoznacznie', () => {
    const t = task<ManipulationTask>('8.F5-z3');
    expect(plain(richToPlain(t.prompt))).toContain('zawsze 20 m od dolnej ściany');
  });

  it('piaskownica: układ „brak związku” daje p z ułożeń bez wzorca, układ „ściana” przy sile 3 ms — małe p (ziarna 1–5)', () => {
    let small = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const env = makeEnv(seed, { ...defaultParams(sb.params), n: 12, uklad: 'sciana', sila: 3, szum: 0.2, wszystkie: false, tasowania: 1999 });
      if (sb.init(env).p < 0.05) small++;
    }
    expect(small).toBeGreaterThanOrEqual(4);
  });

  it('podpisy w kadrze: piaskownica na skrajach i z odczytem światów', () => {
    const variants: Array<Record<string, number | string | boolean>> = [{}, { n: 4 }, { n: 40 }, { uklad: 'brak' }, { uklad: 'srodek' }, { uklad: 'dwa', n: 20 }, { gracze: true }, { wszystkie: false, tasowania: 9999 }];
    for (const v of variants) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), ...v });
      const st = sb.init(env);
      for (const s of [st, { ...st, worlds: { done: 1000, mantel: 52, naive: 170 } }]) expect(labelProblems(sb.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(v)), JSON.stringify(v)).toEqual([]);
    }
  });

  it('akcja „1 000 światów” w piaskownicy: bez związku Mantel około 5%, naiwny wyraźnie więcej (8 i 40 sond)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const [n, naiveMin] of [[8, 0.055], [40, 0.1]] as const) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), n, uklad: 'brak' });
      const out = finish(sb.actions![0].run(sb.init(env), env));
      expect(out.worlds.done).toBe(1000);
      expect(out.worlds.mantel / 1000, `n=${n}`).toBeGreaterThan(0.025);
      expect(out.worlds.mantel / 1000, `n=${n}`).toBeLessThan(0.085);
      expect(out.worlds.naive / 1000, `n=${n}`).toBeGreaterThan(naiveMin);
    }
  });

  it('pułapka: przy 8 sondach dane z lekcji (p 0,052 i naiwne 0,0095), akcja przy 40 sondach, podpisy w kadrze', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env8 = makeEnv(DEFAULT, { sondy: 8, naiwnie: true });
    const st8 = trap.init(env8);
    expect(trap.readouts!(st8, env8).map((r) => r.text)).toContain('0,052');
    expect(trap.readouts!(st8, env8).map((r) => r.text)).toContain('0,0095');
    for (const n of [6, 8, 12, 20, 40]) {
      for (const naiwnie of [false, true]) {
        const env = makeEnv(DEFAULT, { sondy: n, naiwnie });
        const st = trap.init(env);
        for (const s of [st, { ...st, worlds: { done: 1000, mantel: 52, naive: 170 } }]) expect(labelProblems(trap.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `n=${n}`), `n=${n}`).toEqual([]);
      }
    }
    const env40 = makeEnv(DEFAULT, { sondy: 40, naiwnie: true });
    const out = finish(trap.actions![0].run(trap.init(env40), env40));
    expect(out.worlds.naive / 1000).toBeGreaterThan(0.1);
    expect(out.worlds.mantel / 1000).toBeLessThan(0.085);
  });
});

describe('8.F5: ściąga i słownik', () => {
  it('ściąga: Python z wydrukami, SQL z tabelą sond, bez C#', () => {
    const py = lesson.sheet.python.map((s) => `${s.code}\n${s.note ?? ''}`).join('\n');
    expect(py).toContain('pdist');
    expect(py).toContain('0.0526');
    expect(plain(py)).toContain('40 320');
    expect(lesson.sheet.sql.map((q) => q.code).join('\n')).toContain('`projekt.stacja.sondy`');
    expect(lesson.sheet.sql.map((q) => q.code).join('\n')).toContain('a.sonda < b.sonda');
    expect(JSON.stringify(authorSheet)).not.toMatch(/csharp|C#/i);
    expect(lesson.sheet.words.some((w) => w.name === 'założenia')).toBe(true);
  });

  it('odnośniki [[…]] trafiają w słownik, nowe hasła mają definicje', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(tr.claim, tr.body);
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(findTerm('macierz odległości')!.en).toBe('distance matrix');
    expect(findTerm('test Mantela')!.en).toBe('Mantel test');
  });
});
