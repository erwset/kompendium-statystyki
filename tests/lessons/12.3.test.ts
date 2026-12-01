import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_JUMP, type State } from '../../src/lessons/12.3/lesson';
import { mapStats, mapStatsReference, worldOf } from '../../src/lessons/12.3/model';
import { fmtFixed } from '../../src/engine/format';
import { traps } from '../../src/lessons/12.3/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_JUMP]: 'B' };
const CELLS = 84, TYPICAL = 1 / CELLS, HOT = 2 / CELLS;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const SPOTS = ['A', 'B', 'C', 'D', 'E'] as const;
const after = (id: string, seed: number): { s: State; env: ReturnType<typeof makeEnv> } => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return { s: states[idx(id) + 1], env };
};

describe('12.3 rachunki', () => {
  it('przeliczenie inną drogą: mapa = średnia udziałów, powtarzalność z własnego bootstrapu (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { s } = after('powtarzalnosc', seed);
      const w = worldOf(seed);
      const S = w.counts.length;
      let total = 0;
      for (let c = 0; c < CELLS; c++) {
        let m = 0;
        for (const row of w.counts) {
          let n = 0;
          for (const v of row) n += v;
          m += row[c] / n / S;
        }
        expect(s.value[c]).toBeCloseTo(m, 12);
        total += s.value[c];
      }
      expect(total).toBeCloseTo(1, 12);
      // własny bootstrap po sesjach (inny generator): powtarzalność B i D zgodna do błędu Monte Carlo
      let x = seed * 7 + 3; // mulberry32
      const rnd = (): number => {
        x = (x + 0x6d2b79f5) | 0;
        let t = Math.imul(x ^ (x >>> 15), 1 | x);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      for (const sp of ['B', 'D'] as const) {
        const c = s.spots[sp];
        let above = 0;
        const R = 2000;
        for (let r = 0; r < R; r++) {
          let v = 0;
          for (let k = 0; k < S; k++) {
            const row = w.counts[Math.floor(rnd() * S)];
            let n = 0;
            for (const q of row) n += q;
            v += row[c] / n / S;
          }
          if (v > HOT) above++;
        }
        expect(Math.abs(above / R - s.boot!.rep[c]), `${seed}/${sp}`).toBeLessThan(0.05);
      }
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
      expect(found).toBeGreaterThan(0);
    }
  });

  it('kotwica bez losowania: 1 − (39/40)^40 = 0,637 i powtarzalność B około tej szansy', () => {
    const { s, env } = after('jedna-sesja', DEFAULT);
    const f = lesson.steps[idx('jedna-sesja')].formulas!(s, env)[0];
    expect(f.result.value).toBeCloseTo(1 - (39 / 40) ** 40, 12);
    expect(f.result.text).toBe('0,637'); // specyfikacja: 0,636 (ucięte); zaokrąglenie 0,63677 daje 0,637
    expect(Math.abs(s.boot!.rep[s.spots.B] - 0.636)).toBeLessThan(0.1);
  });
});

describe('12.3 predykcje i zadania', () => {
  it('predykcja kroku 2: B trafione, D (nazwana pomyłka) zawsze „daleko”, B naprawdę skacze najbardziej (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[idx('bootstrap')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { s, env } = after('bootstrap', seed);
      expect(p.reveal('B', s, env).verdict).toBe('trafione');
      expect(p.reveal('D', s, env).verdict).toBe('daleko');
      const se = SPOTS.map((sp) => s.boot!.se[s.spots[sp]]);
      expect(Math.max(...se), `ziarno ${seed}`).toBe(se[1]);
    }
  });

  it('klucze odpowiedzi', () => {
    const z1 = task('12.3-z1') as ChoiceTask;
    expect(z1.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['A', 'C', 'E']);
    expect(gradeTask(z1, ['A', 'C', 'E']).correct).toBe(true);
    expect(gradeTask(z1, ['A', 'B', 'C', 'E']).correct).toBe(false);
    const z2 = task('12.3-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(63.9603, 3);
    expect(z2.answerText).toBe('64,0%');
    expect(gradeTask(z2, '64%').correct).toBe(true);
    expect(gradeTask(z2, '63,96').correct).toBe(true);
    for (const wrong of ['4', '100', '36']) expect(gradeTask(z2, wrong).correct).toBe(false);
    const z5 = task('12.3-z5') as FindErrorTask;
    expect(z5.segments.filter((x) => x.isError).map((x) => x.id)).toEqual(['s2', 's3']);
    expect(z5.segments.find((x) => x.id === 's3')!.text).toContain('trzy miejsca');
  });

  it('zadanie 5: przy ziarnie domyślnym B jaśniejsze od C, ale z dolną granicą pod typową komórką', () => {
    const { s } = after('odpowiedz', DEFAULT);
    const st = s.boot!, b = s.spots.B, c = s.spots.C;
    expect(st.value[b]).toBeGreaterThan(st.value[c]);
    expect(st.lower[b]).toBeLessThan(TYPICAL);
    expect(st.lower[c]).toBeGreaterThan(TYPICAL);
    expect(st.lower.filter((v) => v > TYPICAL).length).toBe(3); // na całej mapie ostrożnej nad typową tylko A, C, E
  });

  it('zadanie 4: przy 80 sesjach powtarzalność B spada w większości ziaren; „zostanie” zawsze „daleko”', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z4 = task('12.3-z4') as PredictTask;
    let drops = 0;
    const seeds = [DEFAULT, 1, 2, 3, 4, 5, 6, 7, 12345];
    for (const seed of seeds) {
      const env = makeEnv(seed, {});
      const st = z4.demo!.init(env);
      const r = z4.reveal('spadnie', st, env);
      expect(r.verdict).toBe('trafione');
      expect(z4.reveal('zostanie', st, env).verdict).toBe('daleko');
      const [a, b] = r.truthText.split(' → ').map((t) => Number(t.replace(',', '.')));
      if (b < a) drops++;
    }
    expect(drops).toBeGreaterThanOrEqual(seeds.length - 2);
  });
});

describe('12.3 przebieg i pokazy', () => {
  it('przebieg domyślny: kryteria wyboru ziarna', () => {
    const { s } = after('odpowiedz', DEFAULT);
    const st = s.boot!, at = (sp: (typeof SPOTS)[number]): number => s.spots[sp];
    for (const sp of SPOTS) expect(s.value[at(sp)], sp).toBeGreaterThanOrEqual(HOT);
    for (const sp of ['A', 'C', 'E'] as const) expect(st.lower[at(sp)], sp).toBeGreaterThan(TYPICAL);
    for (const sp of ['B', 'D'] as const) expect(st.lower[at(sp)], sp).toBeLessThan(0.01);
    expect(st.rep[at('C')]).toBeGreaterThanOrEqual(0.95);
    expect(st.rep[at('E')]).toBeGreaterThanOrEqual(0.85);
    expect(st.rep[at('D')]).toBeLessThanOrEqual(0.7);
    const unit = traps[0].demo!.init(makeEnv(DEFAULT, { probki: true }));
    expect(unit.st.lower[unit.spots.D]).toBeGreaterThan(0.015);
  });

  it('pułapka 1: bootstrap po próbkach zwykle wynosi D nad typową komórkę i zwęża rękawy (8 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let over = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const good = traps[0].demo!.init(makeEnv(seed, { probki: false })), bad = traps[0].demo!.init(makeEnv(seed, { probki: true }));
      const d = good.spots.D;
      if (bad.st.lower[d] > TYPICAL) over++;
      expect(bad.st.upper[d] - bad.st.lower[d]).toBeLessThan((good.st.upper[d] - good.st.lower[d]) / 2);
    }
    expect(over).toBeGreaterThanOrEqual(6);
  });

  it('pułapka 2: w światach bez gorących miejsc fałszywe komórki się zdarzają', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(DEFAULT, {}), demo = traps[1].demo!;
    const run = demo.actions![0].run(demo.init(env), env);
    let step = run.next();
    while (!step.done) step = run.next();
    expect(step.value.checked).toBe(20);
    expect(step.value.falseWorlds).toBeGreaterThan(0);
    expect(step.value.falseWorlds).toBeLessThan(20);
  });

  it('piaskownica: domyślnie te same liczby co kroki; przy 200 sesjach D i B pod progiem, rękaw D węższy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { s } = after('odpowiedz', DEFAULT);
    const base = lesson.sandbox.init(makeEnv(DEFAULT, {})) as { st: { value: number[]; lower: number[]; se: number[] }; spots: Record<string, number> };
    expect(base.st.lower).toEqual(s.boot!.lower);
    const big = lesson.sandbox.init(makeEnv(DEFAULT, { sesje: 200 })) as typeof base;
    expect(big.st.value[big.spots.D]).toBeLessThan(HOT);
    expect(big.st.value[big.spots.B]).toBeLessThan(HOT);
    expect(big.st.se[big.spots.D]).toBeLessThan(base.st.se[base.spots.D]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const p of [{}, { mapa: 'dolna' }, { mapa: 'powt' }, { widok: 'gora' }, { sesje: 10 }, { sesje: 10, widok: 'gora' }] as Array<Record<string, string | number>>) {
      const env = makeEnv(DEFAULT, p);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const t of traps) {
      const demo = t.demo as Demo<unknown>, id = demo.params[0].id;
      for (const v of [false, true]) {
        const env = makeEnv(DEFAULT, { [id]: v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: Demo<unknown> }).demo;
      if (!demo) continue;
      const env = makeEnv(DEFAULT, {});
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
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

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    }
    for (const t of traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('12.3 poprawki po recenzji', () => {
  it('szybki bootstrap po sesjach daje dokładnie to samo co moduł wspólny (2 ziarna, 200 sesji)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(mapStats(DEFAULT)).toEqual(mapStatsReference(DEFAULT));
    expect(mapStats(7, { sessions: 200 }, 200)).toEqual(mapStatsReference(7, { sessions: 200 }, 200));
  });

  it('bootstrap po próbkach: błąd zgodny ze wzorem √(p(1 − p)/n), piaskownica przelicza się szybko', () => {
    const w = worldOf(DEFAULT), n = w.counts.reduce((a, m) => a + m.reduce((x, y) => x + y, 0), 0);
    const st = mapStats(DEFAULT, {}, 2000, 'probki');
    for (const c of [0, 10, 40]) {
      let k = 0;
      for (const m of w.counts) k += m[c];
      const p = k / n, se = Math.sqrt((p * (1 - p)) / n);
      if (p > 0) expect(Math.abs(st.se[c] - se) / se).toBeLessThan(0.1);
    }
    const t0 = performance.now();
    const env = makeEnv(DEFAULT, { jednostka: 'probki', powt: 1000 });
    lesson.sandbox.view(lesson.sandbox.init(env), env);
    expect(performance.now() - t0).toBeLessThan(300);
  });

  it('krok 7: zdania warunkowe dla D (przeszło) i E (nie przeszło) zgodne z werdyktem (ziarna 1–40)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let dPass = 0, eFail = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { s, env } = after('odpowiedz', seed);
      const t = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, s, env));
      const ok = (sp: (typeof SPOTS)[number]): boolean => s.boot!.lower[s.spots[sp]] > TYPICAL;
      if (ok('D')) { dPass++; expect(t, `ziarno ${seed}`).toContain('D przeszło regułę'); } else expect(t).not.toContain('D przeszło regułę');
      if (!ok('E')) { eFail++; expect(t, `ziarno ${seed}`).toContain('E jest prawdziwe, ale'); } else expect(t).not.toContain('E jest prawdziwe, ale');
      const why6 = richToPlain(resolveText(lesson.steps[idx('powtarzalnosc')].why, after('powtarzalnosc', seed).s, env));
      expect(why6).not.toContain('Miejsce naprawdę gorące');
      expect(why6).toMatch(/E, które robi \d+ z \d+ sesji, w \d+ na 100/);
    }
    expect(dPass).toBeGreaterThan(0);
    expect(eFail).toBeGreaterThan(0);
  });

  it('teksty: sesja = gracz (krok 2, pułapka), odmiana „są 84 komórki”, zadanie 4 bez odsyłania do ukrytej sceny', () => {
    const { s, env } = after('bootstrap', DEFAULT);
    expect(richToPlain(resolveText(lesson.steps[idx('bootstrap')].what, s, env))).toContain('każda z 40 sesji to inny gracz');
    expect(traps[0].body).toContain('każda od innego gracza');
    expect(traps[1].body).toContain('Na mapie są 84 komórki');
    const z4 = task('12.3-z4') as PredictTask;
    expect(z4.prompt).not.toMatch(/scen/i);
    expect(z4.prompt).toContain(`powtarzalność B wynosi ${fmtFixed(mapStats(DEFAULT).rep[s.spots.B], 2)}`);
    expect(z4.hints[2]).toContain('Często potrzeba dwóch kopii');
  });
});

describe('12.3 poprawki merytoryczne', () => {
  it('pułapka: reguła dolnej granicy to ok. 2,5% fałszywych alarmów, co daje ok. 2 komórki z 84', () => {
    const body = traps.find((t) => t.id === 'mapa-ostrozna-pewna')!.body;
    expect(body).toContain('ok. 2,5% fałszywych alarmów');
    expect(body).not.toContain('5% fałszywych alarmów.');
    expect(CELLS * 0.025).toBeGreaterThanOrEqual(1);
    expect(CELLS * 0.025).toBeLessThanOrEqual(2.5);   // „jedna–dwie” w krokach
  });
  it('ściąga SQL: bez fałszywego zastrzeżenia o brakujących wierszach', () => {
    const note = lesson.sheet.sql[0].note!;
    expect(note).not.toMatch(/nie ma wiersza|za wysokie/);
    expect(note).toContain('ma wiersz w każdym powtórzeniu');
  });
  it('powtarzalność: miara stabilności, nie szansa powtórzenia z nowymi graczami', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(findTerm('powtarzalność gorącego punktu')!.definition).toContain('a nie szansa powtórzenia na nowych danych');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const why = richToPlain(resolveText(lesson.steps[idx('powtarzalnosc')].why, states[idx('powtarzalnosc') + 1], env));
    expect(why).toContain('nie szansa powtórzenia z nowymi graczami');
    const all = lesson.steps.map((st, k) => richToPlain(resolveText(st.why, states[k + 1], env))).join(' ');
    expect(all).not.toMatch(/powtórzyłoby się z innymi graczami/);
  });
});
