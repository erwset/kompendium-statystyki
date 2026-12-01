/**
 * Lekcja 2.10 — testy szczegółowe: liczby ze specyfikacji, przeliczenie z surowych losowań inną drogą,
 * działania w tekstach, twierdzenia zależne od ziarna, podpisy sceny, animacja, piaskownica, pułapki, zadania.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { richToPlain } from '../../src/engine/rich';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson from '../../src/lessons/2.10/lesson';
import type { State } from '../../src/lessons/2.10/lesson';
import { sheet } from '../../src/lessons/2.10/sheet';
import { tasks } from '../../src/lessons/2.10/tasks';
import { traps } from '../../src/lessons/2.10/traps';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonEnv, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── liczenie inną drogą ─────────────────────────────

const avg = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => a + b, 0) / xs.length;
function sdOf(xs: ArrayLike<number>): number {
  const m = avg(xs);
  return Math.sqrt(Array.from(xs).reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}
function corrOf(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const mx = avg(x);
  const my = avg(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}
/** Czasy etapów z surowych losowań stanu (wzór ze specyfikacji, ze znakiem dla ujemnej korelacji). */
function parts(s: State, k: number): { a: number[]; b: number[] } {
  const { w, z1, z2 } = s.noise;
  const c = Math.sqrt(Math.abs(k));
  const o = Math.sqrt(1 - Math.abs(k));
  const a = Array.from(w, (x, i) => 40 + 9 * (c * x + o * z1[i]));
  const b = Array.from(w, (x, i) => 25 + 12 * (Math.sign(k || 1) * c * x + o * z2[i]));
  return { a, b };
}
const fmt1 = (x: number): string => x.toFixed(1).replace('.', ',').replace('-', '−');
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (id: string, seed: number, params = {}): LiveFormula[] => {
  const { states, env } = runSteps(lesson, seed, params);
  return lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env);
};
const textAt = (id: string, seed: number, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params);
  const st = lesson.steps[idx(id)];
  return richToPlain(resolveText(st.what, states[idx(id) + 1], env));
};

describe('2.10 — liczby ze specyfikacji', () => {
  it('wariancja zmiennej z 2.9, średnia i odchylenie sumy, dzień', () => {
    const f1 = formulasAt('zmienna', 1);
    expect(f1[0].result.value).toBeCloseTo(1.89, 12);
    expect(f1[1].result.text).toBe('1,37');
    const f2 = formulasAt('srednie', 1);
    expect(f2[0].result.value).toBe(65);
    const f3 = formulasAt('kwadraty', 1);
    expect([f3[0].result.value, f3[1].result.value]).toEqual([225, 15]);
    const f5 = formulasAt('wiele', 1);
    expect(f5.map((f) => Number(f.result.value.toFixed(1)))).toEqual([4500, 9450, 97.2]);
  });

  it('krok 4: odchylenie sumy przy k = −1, −0,5, 0, 0,5, 1 to 3; 10,8; 15; 18,2; 21', () => {
    const want: Record<string, string> = { '-1': '3', '-0.5': '10,8', '0': '15', '0.5': '18,2', '1': '21' };
    for (const [k, txt] of Object.entries(want)) {
      const f = formulasAt('powiazane', 1, { k: Number(k) });
      expect(f[1].result.text, `k = ${k}`).toBe(txt);
      expect(f[0].result.value).toBeCloseTo(225 + 216 * Number(k), 9);
    }
  });
});

describe('2.10 — stan i odczyty z surowych danych', () => {
  it('odchylenie z losowania i korelacja w tekstach (ziarna 1, 2, 12345; k = 0 i 0,5)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const s = states[idx('kwadraty') + 1] as State;
      const p = parts(s, 0);
      const sdSum = sdOf(p.a.map((x, i) => x + p.b[i]));
      expect(textAt('kwadraty', seed)).toContain(`Z losowania wychodzi ${fmt1(sdSum)} ms`);
      const q = parts(s, 0.5);
      const t4 = textAt('powiazane', seed, { k: 0.5 });
      expect(t4).toContain(`korelacja ${corrOf(q.a, q.b).toFixed(2).replace('.', ',')}, odchylenie ${fmt1(sdOf(q.a.map((x, i) => x + q.b[i])))} ms`);
      expect(sdOf(p.a)).toBeGreaterThan(8);
    }
  });

  it('odchylenie z 2 000 wejść odbiega od rachunku o mniej niż 4 typowe rozrzuty (100 ziaren, k = 0 i 0,5)', () => {
    const spread = (s: number): number => s / Math.sqrt(4000);
    for (let seed = 1; seed <= 100; seed++) {
      const s = lesson.setup(lessonEnv(lesson, seed)) as State;
      for (const k of [0, 0.5]) {
        const p = parts(s, k);
        const truth = Math.sqrt(225 + 216 * k);
        expect(Math.abs(sdOf(p.a.map((x, i) => x + p.b[i])) - truth), `ziarno ${seed}, k ${k}`).toBeLessThan(4 * spread(truth));
      }
    }
  });

  it('przebieg domyślny: odchylenie typowe, ale nie równe rachunkowi; dni w pasie 18–23', () => {
    const { states } = runSteps(lesson, lesson.defaultSeed!);
    const s = states[idx('kwadraty') + 1] as State;
    const p = parts(s, 0);
    const sum = p.a.map((x, i) => x + p.b[i]);
    const miss = Math.abs(sdOf(sum) - 15);
    expect(miss).toBeGreaterThanOrEqual(0.1);
    expect(miss).toBeLessThanOrEqual(0.25);
    expect(Math.abs(avg(sum) - 65)).toBeLessThan(0.5);
    const days = (states[idx('wiele') + 1] as State).days!;
    const inBand = days.filter((d) => Math.abs(d - 4500) <= Math.sqrt(9450)).length;
    expect(inBand).toBeGreaterThanOrEqual(18);
    expect(inBand).toBeLessThanOrEqual(23);
  });

  it('dni: 30 sum po 5 000 sesji, liczba w pasie w tekście zgadza się z kropkami (ziarna 1–5)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { states } = runSteps(lesson, seed);
      const days = (states[idx('wiele') + 1] as State).days!;
      expect(days.length).toBe(30);
      expect(Math.abs(avg(days) - 4500)).toBeLessThan(4 * (97.2 / Math.sqrt(30)));
      const inBand = days.filter((d) => Math.abs(d - 4500) <= Math.sqrt(9450)).length;
      expect(textAt('wiele', seed)).toMatch(new RegExp(`W pasie (leży|leżą) ${inBand} z 30 dni`));
    }
  });
});

// ───────────────────────────── teksty ─────────────────────────────

function allTexts(seed: number): string[] {
  const { states, env } = runSteps(lesson, seed);
  const out: string[] = [resolveText(lesson.question, states[0], env)];
  lesson.steps.forEach((st, k) => {
    out.push(resolveText(st.what, states[k + 1], env), resolveText(st.why, states[k + 1], env));
    for (const f of st.formulas?.(states[k + 1], env) ?? []) if (f.note) out.push(f.note);
    if (st.predict) out.push(st.predict.prompt, ...st.predict.hints, st.predict.explanation);
  });
  for (const t of traps) out.push(t.claim, t.body, t.watch ?? '');
  for (const t of tasks) {
    out.push(t.prompt, ...t.hints, t.explanation);
    if (t.kind === 'liczbowe') out.push(...t.solution, ...(t.mistakes ?? []).map((m) => m.message));
    if (t.kind === 'wybor') out.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') out.push(t.context ?? '', t.correctReasoning, ...t.segments.map((s) => `${s.text} ${s.why}`));
  }
  for (const w of sheet.words) out.push(w.note ?? '');
  return out.map(richToPlain);
}

describe('2.10 — teksty', () => {
  it(
    'pokazane składniki dają pokazany wynik (ziarna 1–20)',
    () => {
      let found = 0;
      for (let seed = 1; seed <= 20; seed++) for (const t of allTexts(seed)) found += expectArithmetic(t, `ziarno ${seed}`);
      expect(found).toBeGreaterThan(300);
    },
    LESSON_TEST_TIMEOUT,
  );

  it('odnośniki [[…]] trafiają w słownik; „wariancja sumy” wprowadzona', () => {
    const terms = new Set<string>();
    for (const t of allTexts(1)) for (const m of t.matchAll(/\[\[([^\]|]+)/g)) terms.add(m[1]);
    const { states, env } = runSteps(lesson, 1);
    lesson.steps.forEach((s, k) => {
      for (const m of resolveText(s.why, states[k + 1], env).matchAll(/\[\[([^\]|]+)/g)) terms.add(m[1]);
    });
    expect([...terms]).toContain('wariancja sumy');
    for (const t of terms) expect(findTerm(t), t).toBeDefined();
  });

  it('predykcja: 15 trafione, 21 i 9 z diagnozą', () => {
    const p = lesson.steps[idx('kwadraty')].predict!;
    const { states, env } = runSteps(lesson, 1);
    const s = states[idx('kwadraty') + 1];
    expect(p.reveal(15, s, env).verdict).toBe('trafione');
    expect(p.reveal(21, s, env).comment).toContain('dodane odchylenia');
    expect(p.reveal(9, s, env).comment).toContain('bardziej rozrzucony');
    expect(p.reveal(25, s, env).verdict).toBe('daleko');
  });
});

// ───────────────────────────── scena i animacja ─────────────────────────────

const problems = (spec: SceneSpec, area: { W: number; H: number }, where: string): string[] => labelProblems(spec, area.W, area.H, where);

describe('2.10 — scena', () => {
  it('podpisy kroków nie nachodzą i nie wychodzą poza kadr (3 ziarna; krok 4 przy każdej korelacji)', () => {
    for (const seed of [lesson.defaultSeed!, 2, 12345]) {
      const { views } = runSteps(lesson, seed);
      expect(views.flatMap((v, k) => problems(v, AREA.kroki, `ziarno ${seed}, obraz ${k}`))).toEqual([]);
    }
    for (let j = -10; j <= 10; j++) {
      const { views } = runSteps(lesson, 1, { k: j / 10 });
      expect(problems(views[idx('powiazane') + 1], AREA.kroki, `k = ${j / 10}`)).toEqual([]);
    }
  });

  it('animacja Pitagorasa: t = 0 i t = 1 to obrazy kroków, 225 klocków, klatki czyste i szybkie', () => {
    const { states, env, views } = runSteps(lesson, lesson.defaultSeed!);
    const k = idx('kwadraty');
    const st = lesson.steps[k];
    expect(st.animate!.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(st.animate!.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const blocks = views[k + 1].actors.find((a) => a.id === 'klocki');
    expect(blocks && blocks.kind === 'blocks' ? blocks.items.length : 0).toBe(225);
    for (const t of [0.05, 0.15, 0.3, 0.5, 0.7, 0.9, 0.95]) expect(problems(st.animate!.frame(states[k], states[k + 1], t, env), AREA.kroki, `t=${t}`)).toEqual([]);
    const t0 = performance.now();
    for (let i = 0; i < 40; i++) st.animate!.frame(states[k], states[k + 1], i / 40, env);
    expect((performance.now() - t0) / 40).toBeLessThan(8);
    expect(animationContinuityProblems(lesson, lesson.defaultSeed!)).toEqual([]);
  });

  it('piaskownica: siatka ustawień bez usterek podpisów; rachunek i losowanie w odczytach', () => {
    const sb = lesson.sandbox as Demo<unknown>;
    for (const sdA of [1, 9, 30])
      for (const sdB of [1, 12, 30])
        for (const k of [-1, 0, 1])
          for (const op of ['suma', 'roznica']) {
            const env = lessonEnv({ params: sb.params }, 1, { sdA, sdB, k, op, n: 200, muA: sdA === 30 ? 100 : 0, muB: 50 });
            const s = sb.init(env);
            expect(problems(sb.view(s, env), AREA.piaskownica, `${sdA}/${sdB}/${k}/${op}`)).toEqual([]);
            const r = sb.readouts!(s, env);
            const sign = op === 'suma' ? 1 : -1;
            expect(r[0].value).toBeCloseTo(Number(Math.sqrt(Math.max(0, sdA ** 2 + sdB ** 2 + sign * 2 * k * sdA * sdB)).toFixed(1)), 9);
          }
  });

  it('pułapki: podpisy w kadrze przy każdej korelacji; odczyty 3 → 15 → 21 i 14,1 → 6,3', () => {
    const [t1, t2] = traps;
    for (let j = -10; j <= 10; j += 2) {
      for (const [n, t] of [[1, t1], [2, t2]] as const) {
        const env = lessonEnv({ params: t.demo!.params }, 1, { k: j / 10 });
        const s = t.demo!.init(env);
        expect(problems(t.demo!.view(s, env), AREA.pulapki, `pułapka ${n}, k ${j / 10}`)).toEqual([]);
      }
    }
    const read = (t: (typeof traps)[number], k: number): string => {
      const env = lessonEnv({ params: t.demo!.params }, 1, { k });
      return t.demo!.readouts!(t.demo!.init(env), env)[0].text;
    };
    expect([-1, 0, 1].map((k) => read(t1, k))).toEqual(['3,0 ms', '15,0 ms', '21,0 ms']);
    expect([0, 0.8].map((k) => read(t2, k))).toEqual(['14,1 ms', '6,3 ms']);
  });
});

// ───────────────────────────── zadania i ściąga ─────────────────────────────

describe('2.10 — zadania', () => {
  it('klucze odpowiedzi i pomyłki ze specyfikacji', () => {
    const [z1, z2, z3, z4] = tasks as [PredictTask, NumericTask, ChoiceTask, FindErrorTask];
    const env = lessonEnv({ params: [] }, lesson.defaultSeed!);
    const s = z1.demo!.init(env);
    expect(z1.reveal(6.3, s, env).verdict).toBe('trafione');
    expect(z1.reveal(6.8, s, env).verdict).toBe('blisko');
    expect(z1.reveal(5.7, s, env).verdict).toBe('blisko');
    // typowa pomyłka „dodane odchylenia” (3 + 4 = 7 ms) i jej lustro (5 ms) nie dostają „blisko”
    expect(z1.reveal(7, s, env).verdict).toBe('daleko');
    expect(z1.reveal(5, s, env).verdict).toBe('daleko');
    expect(z1.reveal(7, s, env).comment).toContain('dodane odchylenia');
    expect(z1.reveal(5, s, env).comment).toContain('niezależnych');
    expect(problems(z1.demo!.view(s, env), AREA.zadania, 'zadanie 1')).toEqual([]);
    expect(z2.answer).toBe(17);
    expect(z2.mistakes!.map((m) => m.value)).toEqual(expect.arrayContaining([29, 289]));
    expect(z3.options.find((o) => o.correct)!.text).toContain('14,1');
    expect(z3.options.filter((o) => !o.correct).map((o) => o.text)).toEqual(['0 ms', '10 ms', '20 ms']);
    expect(z4.segments.filter((x) => x.isError).map((x) => x.id)).toEqual(['s2', 's3']);
    expect(richToPlain(z4.segments[1].why)).toContain('≈ 97');
  });

  it('ściąga: bez C#, SQL na zbiorze projekt.stacja, uwaga z wynikiem Pythona', () => {
    expect(sheet.csharp).toBeUndefined();
    expect(sheet.sql.every((c) => c.code.includes('`projekt.stacja.'))).toBe(true);
    expect(richToPlain(sheet.python[0].note!)).toContain('wariancja 1,8900, odchylenie 1,3748');
    expect(richToPlain(sheet.python[0].note!)).toContain('wariancja 9 450, odchylenie 97,2');
  });
});

// ───────────────────────────── poprawki po recenzji ─────────────────────────────

describe('2.10 — poprawki po recenzji', () => {
  it('pułapka 2 przy ziarnie domyślnym: losowanie w granicach 2 typowych rozrzutów, odczyt podaje rozrzut', () => {
    const t2 = traps[1];
    for (const k of [-1, 0, 0.8, 1]) {
      const env = lessonEnv({ params: t2.demo!.params }, lesson.defaultSeed!, { k });
      const st = t2.demo!.init(env) as { stSum: { sdC: number }; stDiff: { sdC: number } };
      const sdS = Math.sqrt(10 * 10 + 10 * 10 + 2 * 10 * 10 * k);
      const sdD = Math.sqrt(Math.max(0, 10 * 10 + 10 * 10 - 2 * 10 * 10 * k));
      const n = 2000;
      // typowy rozrzut odchylenia z n par: s / √(2n); przy s = 0 losowanie też daje 0
      expect(Math.abs(st.stSum.sdC - sdS), `suma, k = ${k}`).toBeLessThan(2 * (sdS / Math.sqrt(2 * n)) + 1e-9);
      expect(Math.abs(st.stDiff.sdC - sdD), `różnica, k = ${k}`).toBeLessThan(2 * (sdD / Math.sqrt(2 * n)) + 1e-6);
      const labels = t2.demo!.readouts!(st as never, env).map((r) => r.label);
      expect(labels.filter((l) => l.includes('typowy rozrzut ±')).length).toBe(2);
    }
  });

  it('krok 5 tłumaczy, czemu lejek się zwęża; krok 2 tłumaczy ujemne czasy; predykcja i zadanie 4 z liczbami', () => {
    const texts = allTexts(lesson.defaultSeed!).map((t) => richToPlain(t));
    expect(texts.some((t) => t.includes('Oczekiwanie rośnie szybciej') && t.includes('względny rozrzut maleje 2 razy'))).toBe(true);
    expect(texts.some((t) => t.includes('9 × 9 = 81 i 12 × 12 = 144') && t.includes('81 + 144 = 225') && t.includes('(15 ms)'))).toBe(true);
    const { views } = runSteps(lesson, lesson.defaultSeed!);
    expect(views.some((v) => (v.caption ?? '').includes('poniżej 0 ms') && (v.caption ?? '').includes('dokładnie 9 i 12 ms'))).toBe(true);
    const z4 = tasks[3] as FindErrorTask;
    expect(richToPlain(z4.context!)).toContain('wariancja 1,89, odchylenie 1,37');
  });
});
