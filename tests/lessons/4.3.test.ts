/**
 * Lekcja 4.3 „Arytmetyka zegarowa” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Klucze ze specyfikacji przeliczone niezależnie (własne reszty, bez model.ts): 1 000 → 8, (2 − 13) → 5,
 *      krok 6 → 8 miejsc, 5x + 3 od 1 → 12, licznik → 36 000 i 60 FPS, 205 032 704, drugi odczyt z generatora.
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Suwak kroku w kroku 5 na każdym ustawieniu; piaskownica na siatce ustawień; pułapki.
 *   5. Predykcje i zadania; animacje; podpisy w kadrze; słownik.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import type { ChoiceTask, LiveFormula, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_PLACE, PREDICT_STRIDE, type State } from '../../src/lessons/4.3/lesson';
import { Rng } from '../../src/stats/rng';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne rachunki ─────────────────────────────

const rem = (a: number, m: number): number => a - m * Math.floor(a / m);
const euclid = (a: number, b: number): number => (b === 0 ? a : euclid(b, a % b));
const W32 = 4294967296;
const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulaLine = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const values = (f: LiveFormula): Array<number | string> => f.expr.map((t) => (typeof t === 'string' ? t : t.value));
function formulasAt(id: string, seed = DEFAULT, params = {}): LiveFormula[] {
  const { states, env } = runSteps(lesson, seed, params);
  const i = stepIdx(id);
  return lesson.steps[i].formulas!(states[i + 1], env);
}
/** Drugi odczyt licznika: ten sam strumień 1 co lekcja, ale liczony tu od nowa. */
function reading(seed: number): { start: number; end: number; frames: number } {
  const r = new Rng(seed, 1);
  const before = r.int(1000, 40000);
  const frames = r.int(before + 1000, 60000);
  return { start: W32 - before, end: frames - before, frames };
}

describe('4.3: klucze ze specyfikacji, policzone niezależnie', () => {
  it('reszty: 21 → 5, 1 000 → 8, 14 + 3 → 1, doba → 90, 2 − 13 → 5', () => {
    expect([rem(21, 16), rem(1000, 16), Math.floor(1000 / 16), rem(17, 16), rem(1380 + 150, 1440), rem(2 - 13, 16)]).toEqual([5, 8, 62, 1, 90, 5]);
    expect(formulasAt('bufor')[0].result.value).toBe(5);
    expect(values(formulasAt('bufor')[0])).toEqual([21, '−', 16, '×', 1]);
    const f2 = formulasAt('tysiac');
    expect([f2[0].result.text, f2[1].result.value]).toEqual(['62,5', 8]);
    const f3 = formulasAt('dodawanie');
    expect([f3[0].result.value, f3[1].result.value]).toEqual([1, 90]);
    expect(formulasAt('odejmowanie')[0].result.value).toBe(5);
  });

  it('stały krok: co 3 → 16, co 4 → 4, co 6 → 8, co 10 → 8 (przejście po tarczy)', () => {
    const visited = (k: number): number => {
      const seen = new Set<number>();
      for (let x = 0; !seen.has(x); x = (x + k) % 16) seen.add(x);
      return seen.size;
    };
    expect([3, 4, 6, 10].map(visited)).toEqual([16, 4, 8, 8]);
    for (let k = 1; k <= 15; k++) {
      expect(16 / euclid(k, 16)).toBe(visited(k));
      const f = formulasAt('krok', DEFAULT, { krok: k });
      expect(f[0].result.value, `krok ${k}`).toBe(visited(k));
      const { states, env } = runSteps(lesson, DEFAULT, { krok: k });
      const what = richToPlain(resolveText(lesson.steps[stepIdx('krok')].what, states[stepIdx('krok') + 1], env));
      expect(what).toContain(`NWD(${k}, 16) = ${euclid(k, 16)}`);
      expect(what).toContain(`liczba odwiedzonych miejsc = 16 / ${euclid(k, 16)} = ${visited(k)}`);
      expect(what).not.toMatch(/\b1 (skokach|miejsc)\b|NaN|undefined/);
      const blue = lesson.view(states[stepIdx('krok') + 1], env).actors.find((a) => a.id === 'tarcza');
      const lit = blue && blue.kind === 'blocks' ? blue.items.filter((b) => b.color !== 'muted').length : -1;
      expect(lit, `krok ${k}: zapalone klocki`).toBe(visited(k));
    }
  });

  it('mnożenie: razy 3 od 1 → pętla 4; (3 × stan + 1) od 0 → 0, 1, 4, 13, 8, 9, 12, 5', () => {
    const seq: number[] = [0];
    while (seq.length < 9) seq.push((3 * seq[seq.length - 1] + 1) % 16);
    expect(seq).toEqual([0, 1, 4, 13, 8, 9, 12, 5, 0]);
    const f = formulasAt('mnozenie');
    expect(values(f[0])).toEqual([3, '×', 11, '−', 32]);
    expect(f[0].result.value).toBe(1);
    expect(f[1].result.value).toBe(8 / 16);
  });

  it('komputer i odpowiedź: 205 032 704; 36 000 klatek; 60 FPS; drugi odczyt z generatora', () => {
    expect(rem(4e9 + 5e8, W32)).toBe(205032704);
    expect(formulasAt('komputer')[0].result.value).toBe(205032704);
    expect(rem(18704 - 4294950000, W32)).toBe(36000);
    for (const seed of [...SEEDS, 7]) {
      const f = formulasAt('odpowiedz', seed);
      expect([f[0].result.value, f[1].result.value]).toEqual([36000, 60]);
      const r = reading(seed);
      expect(values(f[2])).toEqual([r.end, '−', r.start, '+', W32]);
      expect(f[2].result.value).toBe(r.frames);
      expect(r.start).toBeGreaterThan(r.end); // przekręcenie w każdym oknie
      const { states } = runSteps(lesson, seed);
      expect((states[states.length - 1] as State).reading).toEqual({ start: r.start, end: r.end });
    }
  });
});

// ───────────────────────────── teksty ─────────────────────────────

function stepTexts(seed: number): string[] {
  const { states, env } = runSteps(lesson, seed);
  const out: string[] = [richToPlain(resolveText(lesson.question, states[0], env))];
  lesson.steps.forEach((step, i) => {
    const s = states[i + 1];
    out.push(richToPlain(resolveText(step.what, s, env)), richToPlain(resolveText(step.why, s, env)));
    for (const f of step.formulas?.(s, env) ?? []) out.push(formulaLine(f), f.note ? richToPlain(f.note) : '');
    const v = lesson.view(s, env);
    out.push(v.caption ?? '');
    for (const a of v.actors) if (a.kind === 'labels') for (const l of a.items) out.push(l.text);
  });
  return out;
}

describe('4.3: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: każde działanie w tekstach, wzorach i podpisach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) for (const t of stepTexts(seed)) found += expectArithmetic(t, `ziarno ${seed}`);
    expect(found).toBeGreaterThan(20 * 15);
  });

  it('ściąga, pułapki i zadania: działania w tekstach', () => {
    const env = makeEnv(DEFAULT, {});
    const texts = [
      ...lesson.sheet.words.map((w) => richToPlain(w.note ?? '')),
      ...lesson.traps.map((t) => richToPlain(t.body)),
      ...lesson.tasks.flatMap((t) => [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])].map(richToPlain)),
    ];
    for (const t of lesson.traps) if (t.demo) for (const a of t.demo.view(t.demo.init(env), env).actors) if (a.kind === 'labels') texts.push(...a.items.map((l) => l.text));
    let found = 0;
    for (const t of texts) found += expectArithmetic(t, 'teksty stałe');
    expect(found).toBeGreaterThan(15);
  });

  it('brak „1 razy”, złej odmiany i liczb z kropką', () => {
    for (const seed of SEEDS) {
      const all = stepTexts(seed).join(' ').replace(/lekcj\p{L}+ \d+\.\d+( i \d+\.\d+)?/gu, '');
      expect(all).not.toMatch(/\b1 (razy|próbek|miejsc|klatek)\b|NaN|undefined|\d\.\d/);
    }
  });
});

// ───────────────────────────── predykcje, zadania, pułapki, piaskownica ─────────────────────────────

describe('4.3: predykcje i zadania', () => {
  it('predykcja „próbka 1 000”: 8 trafione; 62, 62,5 i 5 daleko z diagnozą', () => {
    const p = lesson.steps[stepIdx('tysiac')].predict!;
    expect(p.id).toBe(PREDICT_PLACE);
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[stepIdx('tysiac') + 1];
    expect(p.reveal(8, s, env).verdict).toBe('trafione');
    expect(richToPlain(p.reveal(62, s, env).comment)).toContain('liczba pełnych obiegów');
    for (const a of [62.5, 5]) expect(richToPlain(p.reveal(a, s, env).comment)).toContain('część po przecinku to nie reszta');
  });

  it('predykcja „krok 6”: 8 trafione; 2 („16 / 6”) i 16 daleko', () => {
    const p = lesson.steps[stepIdx('krok')].predict!;
    expect(p.id).toBe(PREDICT_STRIDE);
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[stepIdx('krok') + 1];
    expect(p.reveal(8, s, env).verdict).toBe('trafione');
    expect(richToPlain(p.reveal(2, s, env).comment)).toContain('zaokrąglone w dół');
    expect(richToPlain(p.reveal(16, s, env).comment)).toContain('nie dzieli');
  });

  it('zadania liczbowe: 12 (pomyłki 28, 5, 15) i 7 200 (pomyłki −4 294 960 096, 4 294 960 096, 3 200)', () => {
    const [z1, z2] = lesson.tasks.filter((t) => t.kind === 'liczbowe') as NumericTask[];
    let x = 1;
    const seq = [x];
    for (let i = 0; i < 6; i++) seq.push((x = (5 * x + 3) % 16));
    expect(seq.slice(0, 6)).toEqual([1, 8, 11, 10, 5, 12]);
    expect(z1.answer).toBe(12);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([5 * 5 + 3, seq[4], seq[6]]);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([28, 5, 15]);
    expect(z2.answer).toBe(rem(3200 - 4294963296, W32));
    expect(z2.answer).toBe(7200);
    expect(z2.mistakes!.map((m) => m.value)).toEqual([-4294960096, 4294960096, 3200]);
  });

  it('predykcja „krok 10” i wybór: 8 miejsc; cały zegar obchodzą 3, 9 i 15', () => {
    const z3 = lesson.tasks.find((t) => t.kind === 'predykcja') as PredictTask;
    const st = z3.demo!.init(makeEnv(DEFAULT, {}));
    expect(z3.reveal(8, st, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
    expect(z3.reveal(9, st, makeEnv(DEFAULT, {})).verdict).toBe('blisko');
    expect(z3.reveal(16, st, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
    const z4 = lesson.tasks.find((t) => t.kind === 'wybor') as ChoiceTask;
    expect(z4.options.filter((o) => o.correct).map((o) => o.text)).toEqual(['co 3', 'co 9', 'co 15']);
    for (const o of z4.options.filter((q) => !q.correct)) {
      expect(o.why).toMatch(/^Kusi, bo .* Ale /);
      expect(o.why).not.toMatch(/co (3|9|15)\b/);
    }
  });

  it('pułapki: Python 1 380, BigQuery i JavaScript −60; bezpieczny wzór — wszędzie 1 380; serwery 16 / 8 / 4 / 16', () => {
    const [tz, shard] = lesson.traps;
    const rows = (safe: boolean): number[] => {
      const env = makeEnv(DEFAULT, { bezpieczny: safe });
      return tz.demo!.readouts!(tz.demo!.init(env), env).map((r) => r.value!);
    };
    expect(rows(false)).toEqual([rem(-60, 1440), -60, -60]);
    expect(rows(true)).toEqual([1380, 1380, 1380]);
    const used = ['1', '2', '4', '3'].map((k) => {
      const env = makeEnv(DEFAULT, { krok: k });
      return shard.demo!.readouts!(shard.demo!.init(env), env)[0].value;
    });
    expect(used).toEqual([16, 8, 4, 16]);
  });

  it('piaskownica: odczyty prawdziwe na siatce ustawień, akcja kończy na pierwszej powtórce', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    for (const zegar of [2, 3, 16, 17, 64]) {
      for (const mnoznik of [0, 1, 3, 63]) {
        for (const przyrost of [0, 3, 63]) {
          for (const kroki of [1, 64]) {
            const env = makeEnv(DEFAULT, { zegar, start: 63, mnoznik, przyrost, kroki, pasek: true });
            const s = sb.init(env);
            const xs = [rem(63, zegar)];
            for (let i = 0; i < kroki; i++) xs.push(rem(mnoznik * xs[i] + przyrost, zegar));
            const r = sb.readouts!(s, env);
            expect(r[0].value).toBe(xs[xs.length - 1]);
            expect(r[1].value).toBe(new Set(xs).size);
            expect(r[4].value).toBe(euclid(przyrost, zegar));
            const f = sb.formulas!(s, env)[0];
            const nums = f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { value: number }).value);
            expect(nums[0] * nums[1] + nums[2] - nums[3] * nums[4]).toBe(f.result.value);
            if (mnoznik === 1 && kroki === 64) expect(new Set(xs).size).toBe(zegar / euclid(przyrost, zegar));
          }
        }
      }
    }
    const env = makeEnv(DEFAULT, { zegar: 16, start: 0, mnoznik: 3, przyrost: 1, kroki: 1, pasek: true });
    const gen = sb.actions![0].run(sb.init(env), env);
    let step = gen.next();
    while (!step.done) step = gen.next();
    expect(step.value.path).toEqual([0, 1, 4, 13, 8, 9, 12, 5, 0]);
  });
});

// ───────────────────────────── animacje i podpisy ─────────────────────────────

describe('4.3: animacje i układ', () => {
  it('animacje: t = 0 i t = 1 to obrazy kroków; klatka szybka; podpisy w kadrze', () => {
    for (const params of [{}, { krok: 15 }] as Params[]) {
      const { states, env, views } = runSteps(lesson, DEFAULT, params);
      lesson.steps.forEach((step, i) => {
        if (!step.animate) return;
        expect(step.animate.frame(states[i], states[i + 1], 0, env)).toEqual(views[i]);
        expect(step.animate.frame(states[i], states[i + 1], 1, env)).toEqual(views[i + 1]);
        const t0 = performance.now();
        for (let k = 1; k < 20; k++) step.animate.frame(states[i], states[i + 1], k / 20, env);
        expect((performance.now() - t0) / 19).toBeLessThan(8);
        for (const t of [0.05, 0.3, 0.6, 0.8, 0.95]) expect(labelProblems(step.animate.frame(states[i], states[i + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
      });
    }
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string) => problems.push(...labelProblems(spec, area.W, area.H, where));
    for (const params of [{}, { krok: 1 }, { krok: 15 }] as Params[]) {
      const { views } = runSteps(lesson, DEFAULT, params);
      views.forEach((v, i) => check(v, AREA.kroki, `${JSON.stringify(params)}, pozycja ${i}`));
    }
    const sandboxSets = [...demoVariants(lesson.sandbox).map((v) => v.params), { zegar: 33, mnoznik: 63, przyrost: 63, kroki: 64 }, { zegar: 64, mnoznik: 5, przyrost: 1, kroki: 64 }];
    for (const p of sandboxSets) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), ...p });
      check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica ${JSON.stringify(p)}`);
    }
    for (const t of lesson.traps) {
      for (const v of t.demo ? demoVariants(t.demo) : []) {
        const env = makeEnv(DEFAULT, v.params);
        check(t.demo!.view(t.demo!.init(env), env), AREA.pulapki, `${t.id} ${v.label}`);
      }
    }
    for (const t of lesson.tasks) {
      if ((t.kind === 'liczbowe' || t.kind === 'predykcja') && t.demo) {
        const env = makeEnv(DEFAULT, {});
        check(t.demo.view(t.demo.init(env), env), AREA.zadania, t.id);
      }
    }
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const texts = [...lesson.traps.map((t) => t.body), ...lesson.tasks.flatMap((t) => [t.prompt, t.explanation, ...t.hints])];
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    const terms = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(terms.length).toBeGreaterThan(4);
    for (const t of terms) expect(findTerm(t), t).toBeDefined();
  });
});

describe('4.3: poprawki po recenzji', () => {
  const sp = (t: string): string => t.replace(/[\u00a0\u202f]/g, ' ');
  const stepText = (id: string, field: 'what' | 'why'): string => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const i = stepIdx(id);
    return sp(richToPlain(resolveText(lesson.steps[i][field], states[i + 1] as State, env)));
  };

  it('krok 6: stany poza ciągiem od 0 to osobna pętla od 2 (przepis do nich trafia)', () => {
    const next = (x: number): number => rem(3 * x + 1, 16);
    const from = (s: number): number[] => {
      const seen: number[] = [];
      for (let x = s; !seen.includes(x); x = next(x)) seen.push(x);
      return seen;
    };
    const a = from(0);
    const b = from(2);
    expect(a.length).toBe(8);
    expect(b.length).toBe(8);
    expect(a.some((x) => b.includes(x))).toBe(false);
    expect(stepText('mnozenie', 'why')).toContain('druga pętla, do której trzeba wystartować np. z 2');
    expect(stepText('mnozenie', 'what')).toContain('3 × 27 = 81 → 81 − 80 = 1 oraz 3 × 11 = 33 → 33 − 32 = 1');
    expect(lesson.steps[stepIdx('mnozenie')].title).not.toMatch(/\ba\b|\bc\b/);
  });

  it('krok 7 nie uogólnia „komputer nie zgłasza błędu”; krok 8 nie rozstrzyga restartu jednym odejmowaniem', () => {
    expect(stepText('komputer', 'what')).toContain('Niektóre środowiska, np. BigQuery, przerywają');
    const w8 = stepText('odpowiedz', 'what');
    expect(w8).not.toContain('Klient się nie zrestartował');
    expect(w8).toContain('Pewność da sprawdzenie');
    expect(w8).toContain('generatorem kompendium');
  });

  it('pytanie: klient działa od ponad 2 lat — zgodnie z odczytem licznika przy 60 kl./s', () => {
    const years = 4_294_950_000 / 60 / (365 * 86_400);
    expect(Math.floor(years)).toBe(2);
    expect(sp(richToPlain(resolveText(lesson.question, runSteps(lesson, DEFAULT).states[0] as State, makeEnv(DEFAULT, {}))))).toContain('od ponad 2 lat');
  });

  it('zadanie 5: 60 to minuta lokalna, wynik 23:00 UTC poprzedniego dnia', () => {
    const t = lesson.tasks.find((x) => x.id === '4.3-z5')!;
    if (t.kind !== 'znajdz-blad') throw new Error('typ');
    expect(sp(richToPlain(t.context!))).toContain('godzinę 01:00 czasu lokalnego (minuta 60)');
    expect(sp(richToPlain(t.segments[0].text))).toContain('23:00 UTC poprzedniego dnia');
  });

  it('pułapki: fix.text bez „Lekcja”, pułapka 2 nie opisuje węzłów z przesunięciem', () => {
    for (const tr of lesson.traps) expect(tr.fix!.text).not.toMatch(/^Lekcja/);
    const body = lesson.traps[1].body;
    expect(body).not.toContain('węz');
    expect(body).toContain('NWD(4, 16) = 4');
    expect(lesson.traps[0].body).not.toContain('m − 1');
  });

  it('zadanie 1: pomyłka „o krok za daleko” to szósty krok; predykcja kroku 6 bez NWD w komentarzu', () => {
    const t1 = lesson.tasks.find((x) => x.id === '4.3-z1') as NumericTask;
    expect(t1.mistakes!.find((m) => m.message.includes('szóstym'))).toBeDefined();
    const p = lesson.steps.flatMap((s) => (s.predict ? [s.predict] : [])).find((x) => x.id === PREDICT_STRIDE) as PredictTask;
    const env = makeEnv(DEFAULT, {});
    for (const a of [8, 2, 16, 5]) expect(p.reveal(a, {} as never, env).comment).not.toContain('NWD(');
  });
});
