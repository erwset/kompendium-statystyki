/**
 * Lekcja 2.8 „Liczenie możliwości”: kontrakt (describeLesson), liczby ze specyfikacji przeliczone inną drogą
 * (trójkąt Pascala dodawaniem, BigInt), test dokładny przeliczony z surowych czasów klatki, działania w tekstach,
 * podpisy sceny, animacje, zadania i odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { richToPlain } from '../../src/engine/rich';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, SceneSpec } from '../../src/engine/types';
import lesson from '../../src/lessons/2.8/lesson';
import type { State } from '../../src/lessons/2.8/lesson';
import { sheet } from '../../src/lessons/2.8/sheet';
import { tasks } from '../../src/lessons/2.8/tasks';
import { traps } from '../../src/lessons/2.8/traps';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonEnv, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── liczenie inną drogą ─────────────────────────────

/** Rząd n trójkąta Pascala dodawaniem (BigInt), bez wzoru na „n po k”. */
function pascal(n: number): bigint[] {
  let row = [1n];
  for (let r = 0; r < n; r++) row = [...row, 0n].map((v, j) => v + (j > 0 ? row[j - 1] : 0n));
  return row;
}
const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Wszystkie zbiory 3 z 6 (pętle), różnica „po − przed” każdego przydziału i liczba co najmniej tak niskich. */
function exactExtreme(frame: number[]): number {
  const diffs: number[] = [];
  for (let a = 0; a < 6; a++)
    for (let b = a + 1; b < 6; b++)
      for (let c = b + 1; c < 6; c++) {
        const po = [a, b, c];
        diffs.push(mean(po.map((i) => frame[i])) - mean(frame.filter((_, i) => !po.includes(i))));
      }
  const observed = mean(frame.slice(3)) - mean(frame.slice(0, 3));
  return diffs.filter((d) => d <= observed + 1e-9).length;
}

const formulaByLabel = (fs: LiveFormula[], part: string): LiveFormula => {
  const f = fs.find((x) => x.result.label.includes(part));
  expect(f, `wzór „${part}”`).toBeDefined();
  return f!;
};
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

describe('2.8 — liczby ze specyfikacji', () => {
  it('silnie, wybory, podziały, trójkąt i duże grupy', () => {
    expect([3, 4, 5, 8].map(fact)).toEqual([6, 24, 120, 40_320]);
    expect((6 * 5 * 4) / fact(3)).toBe(20);
    expect((8 * 7 * 6 * 5) / fact(4)).toBe(70);
    expect(pascal(6)).toEqual([1n, 6n, 15n, 20n, 15n, 6n, 1n]);
    expect(pascal(6).reduce((a, b) => a + b)).toBe(64n);
    expect(pascal(8)).toEqual([1n, 8n, 28n, 56n, 70n, 56n, 28n, 8n, 1n]);
    expect(pascal(8).reduce((a, b) => a + b)).toBe(256n);
    expect([8, 9, 10].map((n) => pascal(n)[n >> 1])).toEqual([70n, 126n, 252n]);
    expect([10, 12, 20, 40].map((g) => pascal(2 * g)[g])).toEqual([184_756n, 2_704_156n, 137_846_528_820n, 107_507_208_733_336_176_461_620n]);
  });

  it('wzory kroków dają liczby ze specyfikacji', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const f = (id: string): LiveFormula[] => lesson.steps[stepIndex(id)].formulas!(states[stepIndex(id) + 1], env);
    expect(formulaByLabel(f('kolejka'), 'ustawienia 3').result.value).toBe(6);
    expect(formulaByLabel(f('kolejka'), 'ustawienia 8').result.value).toBe(40_320);
    expect(formulaByLabel(f('wybor'), 'wybory po kolei').result.value).toBe(120);
    expect(formulaByLabel(f('wybor'), 'liczba przydziałów').result.value).toBe(20);
    expect(formulaByLabel(f('podzialy'), 'wszystkie podziały').result.value).toBe(64);
    expect(formulaByLabel(f('trojkat'), 'drogi do koszyka').result.value).toBe(20);
    const years = formulaByLabel(f('duze'), 'lata').result.value;
    expect(years / 1e6).toBeCloseTo(3.4, 1);
    expect(formulaByLabel(f('odpowiedz'), 'najmniejszy').result.value).toBeCloseTo(1 / 20, 12);
  });

  it('tekst kroku 5 i odpowiedzi podaje 1,075 × 10²³ i ok. 3,4 mln lat', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const txt = (id: string): string => richToPlain(resolveText(lesson.steps[stepIndex(id)].what, states[stepIndex(id) + 1], env));
    expect(txt('duze')).toContain('107 507 208 733 336 176 461 620'.replace(/ /g, ' '));
    expect(txt('duze')).toContain('ok. 3,4 mln lat');
    expect(txt('duze')).toContain('ok. 1,1 × 10²³');
    expect(txt('odpowiedz')).toContain('ok. 1,075 × 10²³ —');
  });
});

describe('2.8 — stan i odczyty z surowych danych', () => {
  it('wynik testu dokładnego przeliczony z czasów klatki (ziarna 1–12)', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const last = states[states.length - 1] as State;
      expect(last.extreme, `ziarno ${seed}`).toBe(exactExtreme(last.frame));
      const f = formulaByLabel(lesson.steps[stepIndex('odpowiedz')].formulas!(last, env), 'na tych danych');
      expect(f.result.value).toBeCloseTo(exactExtreme(last.frame) / 20, 12);
    }
  });

  it('kulki w kroku 4: liczby skrętów w prawo w tekście zgadzają się z drogami', () => {
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const k = stepIndex('trojkat');
      const s = states[k + 1] as State;
      const rights = [0, 1, 2, 3].map((b) => s.paths!.slice(b * 6, b * 6 + 6).reduce((a, x) => a + x, 0));
      const text = richToPlain(resolveText(lesson.steps[k].what, s, env));
      const tail = text.slice(text.indexOf('liczby skrętów w prawo:'));
      expect(tail.match(/\d+/g)!.map(Number), `ziarno ${seed}`).toEqual(rights);
    }
  });

  it('przebieg domyślny: prawdziwy przydział jedynym najbardziej skrajnym, kulki w co najmniej trzech koszykach', () => {
    const { states } = runSteps(lesson, lesson.defaultSeed!);
    const last = states[states.length - 1] as State;
    expect(last.extreme).toBe(1);
    const bins = new Set([0, 1, 2, 3].map((b) => last.paths!.slice(b * 6, b * 6 + 6).reduce((a, x) => a + x, 0)));
    expect(bins.size).toBeGreaterThanOrEqual(3);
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
    if (t.kind === 'dobierz-metode') out.push(...t.scenarios.map((s) => s.why));
  }
  for (const w of sheet.words) out.push(w.note ?? '');
  for (const c of [...sheet.python, ...sheet.sql]) out.push(c.note ?? '');
  return out.map(richToPlain);
}

describe('2.8 — teksty', () => {
  it(
    'pokazane składniki dają pokazany wynik (ziarna 1–20)',
    () => {
      let found = 0;
      for (let seed = 1; seed <= 20; seed++) for (const t of allTexts(seed)) found += expectArithmetic(t, `ziarno ${seed}`);
      expect(found).toBeGreaterThan(100);
    },
    LESSON_TEST_TIMEOUT,
  );

  it('odnośniki [[…]] trafiają w słownik', () => {
    const terms = new Set<string>();
    const raw = [lesson.question as string, ...traps.flatMap((t) => [t.body, t.claim]), ...tasks.map((t) => t.prompt)];
    const { states, env } = runSteps(lesson, 1);
    lesson.steps.forEach((s, k) => raw.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of raw) for (const m of t.matchAll(/\[\[([^\]|]+)/g)) terms.add(m[1]);
    expect([...terms].sort()).toEqual(expect.arrayContaining(['liczba kombinacji', 'silnia', 'test permutacyjny', 'trójkąt Pascala']));
    for (const t of terms) expect(findTerm(t), t).toBeDefined();
  });

  it('krok „duże grupy”: jedna prędkość w zdaniu, wzór „(2 × g) po g” zamiast „2g”', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = stepIndex('duze');
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)).replace(/\s/g, ' ');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env)).replace(/\s/g, ' ');
    expect(what).not.toMatch(/2g/);
    expect(what).toContain('„(2 × g) po g” — na przykład 10 + 10 to „20 po 10”');
    // niezależnie: (80 po 40) / 10⁷ na sekundę / sekundy w roku ≈ 340 mln lat; przy 10⁹ — ok. 3,4 mln
    let c = 1;
    for (let i = 1; i <= 40; i++) c = (c * (40 + i)) / i;
    const year = 365.25 * 24 * 3600;
    expect(Math.round(c / 1e7 / year / 1e6)).toBe(341);
    expect(why).toContain(`ok. ${Math.round(c / 1e7 / year / 1e6)} mln lat (nawet 100 razy szybszy komputer potrzebowałby ok. 3,4 mln lat)`);
    expect(why).not.toMatch(/miliony lat/);
  });

  it('wynik odpowiedzi zależny od ziarna ma właściwą odmianę (ziarna 1–30)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const text = richToPlain(resolveText(lesson.steps[stepIndex('odpowiedz')].what, states[states.length - 1], env));
      expect(text).not.toMatch(/\b1 przydziały|\b[2-4] przydziałów|daje [2-4] przydziały|dają [5-9] przydziałów/);
    }
  });
});

// ───────────────────────────── scena i animacje ─────────────────────────────

const problems = (spec: SceneSpec, area: { W: number; H: number }, where: string): string[] => labelProblems(spec, area.W, area.H, where);

describe('2.8 — scena', () => {
  it('podpisy kroków nie nachodzą i nie wychodzą poza kadr', () => {
    for (const seed of [lesson.defaultSeed!, 2, 12345]) {
      const { views } = runSteps(lesson, seed);
      expect(views.flatMap((v, k) => problems(v, AREA.kroki, `ziarno ${seed}, obraz ${k}`))).toEqual([]);
    }
  });

  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; klatki pośrednie czyste i szybkie', () => {
    const { states, env, views } = runSteps(lesson, lesson.defaultSeed!);
    lesson.steps.forEach((st, k) => {
      if (!st.animate) return;
      expect(st.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(st.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      for (const t of [0.05, 0.3, 0.5, 0.7, 0.95]) expect(problems(st.animate.frame(states[k], states[k + 1], t, env), AREA.kroki, `${st.id} t=${t}`)).toEqual([]);
      const t0 = performance.now();
      for (let i = 0; i < 40; i++) st.animate.frame(states[k], states[k + 1], i / 40, env);
      expect((performance.now() - t0) / 40, `${st.id}: ms na klatkę`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, lesson.defaultSeed!)).toEqual([]);
  });

  it('piaskownica: siatka ustawień bez usterek podpisów, liczby się zgadzają', () => {
    const sb = lesson.sandbox as Demo<unknown>;
    for (let n = 1; n <= 12; n++) {
      for (const k of [0, 1, Math.floor(n / 2), n, 12]) {
        for (const kolejnosc of [false, true]) {
          for (const widok of ['lista', 'trojkat']) {
            const env = lessonEnv({ params: sb.params }, 1, { n, k, kolejnosc, widok });
            const s = sb.init(env);
            expect(problems(sb.view(s, env), AREA.piaskownica, `n=${n} k=${k} ${widok} ${kolejnosc}`)).toEqual([]);
            const kk = Math.min(k, n);
            const rs = sb.readouts!(s, env);
            const top = rs[0];
            if (widok === 'trojkat') {
              // w trójkącie odczyty mówią o drogach kulki, nie o niewidocznej liście
              expect(top.value).toBe(Number(pascal(n)[kk]));
              expect(rs[1].value).toBe(2 ** n);
              expect(rs.some((r) => /na liście/.test(r.label))).toBe(false);
            } else expect(top.value).toBe(kolejnosc ? fact(n) / fact(n - kk) : Number(pascal(n)[kk]));
          }
        }
      }
    }
  });

  it('pułapki: podpisy w kadrze; 640 kulek układa się jak liczby dróg (15 ziaren)', () => {
    const [t1, t2] = traps;
    for (const kolejnosc of [false, true]) {
      const env = lessonEnv({ params: t1.demo!.params }, 1, { kolejnosc });
      const s = t1.demo!.init(env);
      expect(problems(t1.demo!.view(s, env), AREA.pulapki, `pułapka 1 ${kolejnosc}`)).toEqual([]);
      expect(t1.demo!.readouts!(s, env)[0].value).toBe(kolejnosc ? 1680 : 70);
    }
    const d = t2.demo! as Demo<{ bins: number[]; shown: number }>;
    for (let seed = 1; seed <= 15; seed++) {
      const env = lessonEnv({ params: d.params }, seed);
      const s0 = d.init(env);
      const it = d.actions![0].run(s0, env);
      let r = it.next();
      while (!r.done) r = it.next();
      const end = r.value;
      expect(end.shown).toBe(640);
      const counts = [0, 1, 2, 3, 4, 5, 6].map((j) => end.bins.filter((b) => b === j).length);
      expect(counts[3], `ziarno ${seed}`).toBeGreaterThan(150);
      expect(counts[3]).toBeLessThan(250);
      expect(counts[0] + counts[6]).toBeLessThan(45);
      if (seed <= 2) for (const st of [s0, end]) expect(problems(d.view(st, env), AREA.pulapki, `pułapka 2 ziarno ${seed}`)).toEqual([]);
    }
  });
});

// ───────────────────────────── zadania i ściąga ─────────────────────────────

describe('2.8 — zadania', () => {
  it('klucze odpowiedzi i pomyłki ze specyfikacji', () => {
    const [z1, z2] = tasks as NumericTask[];
    expect(z1.answer).toBe(70);
    expect(z1.tolerance).toBe(0);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([1680, 256, 35]);
    expect(z2.answer).toBe(120);
    expect(z2.mistakes!.map((m) => m.value)).toEqual(expect.arrayContaining([25, 5, 3125]));
    const z4 = tasks[3] as MethodTask;
    expect(Object.fromEntries(z4.scenarios.map((s) => [s.id, s.correct]))).toEqual({ male: 'wypisz', srednie: 'wypisz', duze: 'losuj', dni: 'losuj' });
  });

  it('manipulacja: poprawna tylko przy 9 rzędach, status prawdziwy przy każdym ustawieniu', () => {
    const z3 = tasks[2] as ManipulationTask;
    for (let rows = 1; rows <= 12; rows++) {
      const env = lessonEnv({ params: z3.demo.params }, 1, { rows });
      const s = z3.demo.init(env);
      const r = z3.check(s, env);
      const biggest = pascal(rows).reduce((a, b) => (b > a ? b : a));
      expect(r.ok, `rzędy ${rows}`).toBe(rows === 9);
      expect(richToPlain(r.status)).toContain(String(biggest));
      expect(problems(z3.demo.view(s, env), AREA.zadania, `zadanie 3, rzędy ${rows}`)).toEqual([]);
    }
  });

  it('predykcja kroku 2: 20 trafione, 120 i 18 z komentarzem o przyczynie', () => {
    const p = lesson.steps[stepIndex('wybor')].predict!;
    const env = lessonEnv(lesson, 1);
    expect(p.reveal(20, null, env).verdict).toBe('trafione');
    expect(p.reveal(120, null, env).comment).toContain('po kolei');
    expect(p.reveal(18, null, env).comment).toContain('6 × 3');
  });

  it('ściąga: wynik testu dokładnego w uwadze jak po uruchomieniu Pythona (4 z 70)', () => {
    expect(richToPlain(sheet.python[1].note!)).toContain('p = 4 / 70 = 0,057');
    expect(sheet.csharp).toBeUndefined();
    expect(sheet.sql.every((c) => !c.code.includes('`projekt.') || c.code.includes('`projekt.stacja.'))).toBe(true);
  });
});
