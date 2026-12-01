/**
 * Lekcja 2.15 „Paradoksy”: test dymny + przeliczenia z surowych danych stanu (inną drogą niż model.ts),
 * klucze ze specyfikacji, twierdzenia zależne od losowania na wielu ziarnach, animacje, podpisy i odnośniki.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import type { Demo, LiveFormula, SceneSpec } from '../../src/engine/types';
import lesson, { type State } from '../../src/lessons/2.15/lesson';
import { BERK, D_EXAMPLE_ONE, D_NONE, D_ONE, reportChances } from '../../src/lessons/2.15/model';
import { sandbox } from '../../src/lessons/2.15/sandbox';
import { describeLesson, demoVariants, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const SEEDS = [lesson.defaultSeed!, 2, 12345];
/** Przebieg bez kopii i porównań harnessu (szybki — do pętli po ziarnach). */
function quickRun(seed: number, params: Record<string, boolean> = {}, withViews = false): { env: ReturnType<typeof makeEnv>; states: State[]; views: SceneSpec[] } {
  const env = makeEnv(seed, { losowo: false, ...params });
  const states: State[] = [lesson.setup(env)];
  lesson.steps.forEach((s, k) => states.push(s.apply(states[k], env)));
  return { env, states, views: withViews ? states.map((s) => lesson.view(s, env)) : [] };
}
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const labelText = (v: SceneSpec, key: string): string => {
  for (const a of v.actors) if (a.kind === 'labels') for (const it of a.items) if (it.key === key) return it.text;
  return '';
};
/** Liczba z początku napisu („17,3 min” → 17,3; „67,0%” → 0,67). */
const lead = (t: string): number => {
  const m = /^[−-]?\d+(?: \d{3})*(?:,\d+)?%?/.exec(t.replace(/^.*?: /, ''));
  return parseNumber(m ? m[0] : '') ?? NaN;
};

// ───────────────────────────── przeliczenia z surowych danych ─────────────────────────────

describe('2.15: wartości z surowych danych stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, views, env } = runSteps(lesson, seed);
      const s = states[idx('odpowiedz')] as State;
      // (a) kolizje: pary równych identyfikatorów przez sortowanie
      const sorted = [...s.ids].sort((a, b) => a - b);
      let pairs = 0;
      for (let i = 0, j = 0; i < sorted.length; i = j) {
        while (j < sorted.length && sorted[j] === sorted[i]) j++;
        pairs += ((j - i) * (j - i - 1)) / 2;
      }
      expect(labelText(views[idx('kolizje-typ')], 'licznik')).toBe(`sesji: 76 · par: 2 850 · kolizji: ${pairs}`);
      // (b) rundy: zmiana wygrywa, gdy wybór ≠ nagroda
      let sw = 0;
      let swW = 0;
      s.rounds.code.forEach((c) => {
        if (c & 4096) (sw++, (swW += (c & 15) !== ((c >> 4) & 15) ? 1 : 0));
      });
      const fb = lesson.steps[idx('skrzynie-typ') - 1].formulas!(states[idx('skrzynie-typ')], env);
      expect(fb[0].expr.map((t) => (typeof t === 'string' ? t : t.value))).toEqual([swW, '/', sw]);
      // (c) przykład: chwile w długiej sesji (minuty 60…170)
      const inLong = [...s.toyMoments].filter((t) => t >= 60 && t < 170).length;
      const fc = lesson.steps[idx('chwila') - 1].formulas!(states[idx('chwila')], env);
      expect(fc[2].expr[0]).toMatchObject({ value: inLong });
      // (c) świat: średnia i średnia ważona długością
      let tot = 0;
      let sq = 0;
      for (const d of s.dur) (tot += d, (sq += d * d));
      const vc = views[idx('chwila')];
      expect(lead(labelText(vc, 'w-logi'))).toBeCloseTo(tot / s.dur.length, 1);
      expect(lead(labelText(vc, 'w-ankieta'))).toBeCloseTo(sq / tot, 1);
      // (d) tabela nie zależy od ziarna
      let both = 0;
      let clip = 0;
      let crash = 0;
      s.berk.cat.forEach((c) => (clip += c >> 1, (crash += c & 1), (both += c === 3 ? 1 : 0)));
      expect([clip, crash, both]).toEqual([3000, 1000, 300]);
      const vd = views[idx('zgloszenia')];
      expect(labelText(vd, 'r-z-v')).toBe('300 / 3 000 = 10,0%');
      expect(labelText(vd, 'r-b-v')).toBe('700 / 700 = 100,0%');
    });
  }
});

// ───────────────────────────── pokazane składniki dają pokazany wynik ─────────────────────────────

/** Wzór liczony z POKAZANYCH liczb (tekstów składników) musi dać pokazany wynik do pół ostatniego miejsca. */
function expectFormula(f: LiveFormula, where: string): void {
  if (f.expr.length === 1) return;
  const toNum = (text: string): number => {
    const m = /[−-]?\d+(?: \d{3})*(?:,\d+)?%?/.exec(text);
    return parseNumber(m ? m[0] : '') ?? NaN;
  };
  const src = f.expr.map((t) => (typeof t === 'string' ? ({ '×': '*', '−': '-', '/': '/', '+': '+', '(': '(', ')': ')' }[t] ?? String(toNum(t))) : `(${toNum(t.text)})`)).join(' ');
  const value = Function(`return ${src};`)() as number;
  const shown = toNum(f.result.text);
  const dec = (/,(\d+)/.exec(f.result.text)?.[1] ?? '').length;
  const unit = (f.result.text.includes('%') ? 0.01 : 1) * 10 ** -dec;
  expect(Math.abs(value - shown), `${where}: ${f.result.label} = ${src} = ${f.result.text}`).toBeLessThanOrEqual(unit / 2 + 1e-9);
}

describe('2.15: arytmetyka na ziarnach 1–20', () => {
  it('wzory i działania w tekstach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const random of seed <= 5 ? [false, true] : [false]) {
        const { states, env } = quickRun(seed, { losowo: random });
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          const where = `ziarno ${seed}, krok ${step.id}`;
          for (const f of step.formulas?.(s, env) ?? []) {
            expectFormula(f, where);
            if (f.note) found += expectArithmetic(richToPlain(f.note), where);
          }
          found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), where);
          found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), where);
        });
      }
    }
    expect(found).toBeGreaterThan(20);
  });
});

// ───────────────────────────── klucze ze specyfikacji ─────────────────────────────

describe('2.15: liczby kontrolne', () => {
  const { states, env, views } = runSteps(lesson, lesson.defaultSeed!);
  it('(a) kolizje: 76, 0,503, 2 850, 0,70, 302, 1,16', () => {
    const why = richToPlain(resolveText(lesson.steps[1].why, states[2], env));
    expect(why).toContain('30 — 0,101; 50 — 0,259; 76 — 0,503; 100 — 0,704; 150 — 0,937');
    expect(why).toContain('50% wypada przy 302 sesjach');
    expect(why).toContain('1,16 kolizji na dzień');
    expect(why).toContain('w 69% dni');
    const f = lesson.steps[1].formulas!(states[2], env);
    expect(f.map((x) => x.result.text)).toEqual(['2 850', '0,70', '0,503', '1,16']);
  });
  it('(b) gra wie: 2/3; gra losowa: ważne ok. 2/3 rund, zmiana ok. 1/2', () => {
    const r = runSteps(lesson, lesson.defaultSeed!, { losowo: true });
    const f = lesson.steps[idx('gra-wie') - 1].formulas!(r.states[idx('gra-wie')], r.env);
    expect(f[0].result.text).toBe('0,500');
    const s = r.states[idx('gra-wie')] as State;
    expect(s.random).toBe(true);
    expect(lesson.steps[idx('gra-wie') - 1].formulas!(states[idx('gra-wie')], env)[0].result.text).toBe('0,667');
  });
  it('(c) przykład 20 / 65 min, świat 17,1 / 33,1 min w rachunku', () => {
    const f = lesson.steps[idx('chwila') - 1].formulas!(states[idx('chwila')], env);
    expect(f[0].result.text).toBe('20 min');
    expect(f[1].result.text).toBe('65 min');
    expect(richToPlain(resolveText(lesson.steps[idx('chwila') - 1].why, states[idx('chwila')], env))).toContain('rachunek bez losowania: 17,1 min i 33,1 min');
  });
  it('(d) 3 000 + 1 000 − 300 = 3 700; 10% i 100%', () => {
    const f = lesson.steps[idx('zgloszenia') - 1].formulas!(states[idx('zgloszenia')], env);
    expect(f.map((x) => x.result.text)).toEqual(['3 700', '10,0%', '100,0%']);
    expect(views[idx('zgloszenia')].overlays?.[0].kind).toBe('table');
  });
  it('piaskownica (d), filtr miękki 0,5 / 0,02: 2 126 zgłoszonych, 18,2% i 73,5%', () => {
    const e = makeEnv(lesson.defaultSeed!, { panel: 'd', jedna: 0.5, zadna: 0.02, zgloszone: true, bity: 12, sesje: 76, moja: false, skrzynie: 3, losowo: false, rozrzut: 0.8 });
    const st = sandbox.init(e);
    expect(sandbox.formulas!(st, e)[0].result.value).toBe(2126);
    expect(sandbox.readouts!(st, e).slice(0, 2).map((r) => r.text)).toEqual(['18,2%', '73,5%']);
  });
  it('zadania: 1,16; 50% ze stanu; 26 min', () => {
    const [z1, z2, z3] = lesson.tasks;
    expect(z1.kind === 'liczbowe' && z1.answer).toBeCloseTo(1.164, 3);
    expect(z3.kind === 'liczbowe' && z3.answer).toBe(26);
    if (z2.kind !== 'predykcja' || !z2.demo) throw new Error('zadanie 2');
    const e = makeEnv(lesson.defaultSeed!, {});
    const r = z2.reveal(50, z2.demo.init(e), e);
    expect(r.verdict).toBe('trafione');
    // prawda to rachunek 1/2, odsetek z rund tylko „w symulacji”
    for (const seed of SEEDS) {
      const es = makeEnv(seed, {});
      const st = z2.demo.init(es) as { tally: { swWin: number; sw: number } };
      const pct = `${((100 * st.tally.swWin) / st.tally.sw).toFixed(1).replace('.', ',')}%`;
      expect(richToPlain(z2.reveal(50, st, es).truthText), `ziarno ${seed}`).toBe(`1/2 (w symulacji ${pct})`);
    }
  });
  it('krok 3: dopełniacz po „z” (rund); krok 5 i zadanie 3: pełna długość sesji', () => {
    for (const seed of SEEDS) {
      const { states, env } = quickRun(seed);
      const what = richToPlain(resolveText(lesson.steps[idx('skrzynie-typ') - 1].what, states[idx('skrzynie-typ')], env));
      expect(what, `ziarno ${seed}`).toMatch(/Zmieniający wygrali \d[\d\s ]* z \d[\d\s ]* rund \(/);
      expect(what).not.toMatch(/ rundy \(/);
    }
    const p = lesson.steps[idx('chwila') - 1].predict!;
    expect(p.prompt).toContain('zapisujemy pełną długość sesji, w której się wyświetliła (od wejścia do wyjścia)');
    expect(richToPlain(p.hints[2])).toContain('0,55 × 110 + 0,45 × 10 = 60,5 + 4,5 = 65 min');
    expect(lesson.tasks[2].prompt).toContain('zapisuje pełną długość sesji, w której się wyświetliła');
  });
});

describe('2.15: liczby obok siebie z tych samych zaokrągleń', () => {
  it('piaskownica (c): odczyt „ankieta / logi” = wynik wzoru; pułapka 2 (c) = świat z kroku 5', () => {
    for (const rozrzut of [0, 0.4, 0.8, 1.2]) {
      const e = makeEnv(lesson.defaultSeed!, { panel: 'c', rozrzut, bity: 12, sesje: 76, moja: false, skrzynie: 3, losowo: false, jedna: 1, zadna: 0, zgloszone: false });
      const st = sandbox.init(e);
      const f = sandbox.formulas!(st, e)[0];
      expect(sandbox.readouts!(st, e)[0].text, `rozrzut ${rozrzut}`).toBe(f.result.text);
      expectFormula(f, `piaskownica (c) rozrzut ${rozrzut}`);
    }
    const trap = lesson.traps[1].demo!;
    for (const seed of SEEDS) {
      const { states, env } = quickRun(seed, {}, false);
      const v = lesson.view(states[idx('chwila')], env);
      const e = makeEnv(seed, { panel: 'c', widok: true });
      const r = trap.readouts!(trap.init(e), e).map((x) => x.text);
      expect(labelText(v, 'w-logi'), `ziarno ${seed}`).toContain(r[0]);
      expect(labelText(v, 'w-ankieta'), `ziarno ${seed}`).toContain(r[1]);
    }
    expect(lesson.sheet.links.map((l) => l.label)).toContain('Reguła dodawania: jedno lub drugie');
  });
});

// ───────────────────────────── twierdzenia zależne od losowania ─────────────────────────────

describe('2.15: wiele ziaren', () => {
  it('zmiana wygrywa 0,667 ± 0,02; ankieta / logi 1,6–2,4; długa sesja łapie 40–70% chwil', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = lesson.setup(makeEnv(seed, { losowo: false })) as State;
      let sw = 0;
      let w = 0;
      s.rounds.code.forEach((c) => {
        if (c & 4096) (sw++, (w += (c & 15) !== ((c >> 4) & 15) ? 1 : 0));
      });
      expect(Math.abs(w / sw - 2 / 3), `ziarno ${seed}`).toBeLessThan(0.02);
      let tot = 0;
      let sq = 0;
      for (const d of s.dur) (tot += d, (sq += d * d));
      const ratio = sq / tot / (tot / s.dur.length);
      expect(ratio > 1.6 && ratio < 2.4, `ziarno ${seed}: ${ratio}`).toBe(true);
      const inLong = [...s.toyMoments].filter((t) => t >= 60 && t < 170).length / 200;
      expect(inLong > 0.4 && inLong < 0.7, `ziarno ${seed}`).toBe(true);
    }
  });
  it('przebieg domyślny: kolizja w okolicach kilkudziesięciu sesji, odsetki bliskie rachunkowi', () => {
    const s = lesson.setup(makeEnv(lesson.defaultSeed!, { losowo: false })) as State;
    const seen = new Set<number>();
    let first = 0;
    s.ids.forEach((v, i) => {
      if (!first && seen.has(v)) first = i + 1;
      seen.add(v);
    });
    expect(first).toBeGreaterThanOrEqual(35);
    let tot = 0;
    for (const d of s.dur) tot += d;
    expect(tot / s.dur.length).toBeGreaterThan(16.4);
    expect(tot / s.dur.length).toBeLessThan(17.8);
  });
});

// ───────────────────────────── animacje ─────────────────────────────

describe('2.15: animacje', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; klatka szybka', () => {
    const { states, views, env } = runSteps(lesson, lesson.defaultSeed!);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.4, env);
      const t0 = performance.now();
      for (let i = 1; i <= 20; i++) step.animate.frame(states[k], states[k + 1], i / 21, env);
      expect((performance.now() - t0) / 20, `krok ${step.id}`).toBeLessThan(8);
    });
  });
});

// ───────────────────────────── podpisy ─────────────────────────────

function demoProblems(demo: Demo<unknown>, W: number, H: number, where: string, seed: number): string[] {
  const out: string[] = [];
  for (const v of demoVariants(demo)) {
    const e = makeEnv(seed, v.params);
    out.push(...labelProblems(demo.view(demo.init(e), e), W, H, `${where} (${v.label})`));
  }
  return out;
}

describe('2.15: podpisy bez nachodzenia i w kadrze', () => {
  it('kroki (także gra losowa), piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const out: string[] = [];
    for (const seed of SEEDS) {
      for (const random of [false, true]) {
        const { views } = quickRun(seed, { losowo: random }, true);
        views.forEach((v, i) => out.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      }
    }
    const seed = lesson.defaultSeed!;
    for (const panel of ['a', 'b', 'c', 'd']) {
      const base = { panel, bity: 12, sesje: 76, moja: false, skrzynie: 3, losowo: false, rozrzut: 0.8, jedna: 1, zadna: 0, zgloszone: false };
      for (const extra of [{}, { moja: true }, { sesje: 200_000, bity: 32 }, { sesje: 10 }, { skrzynie: 10, losowo: true }, { rozrzut: 0 }, { rozrzut: 1.2 }, { zgloszone: true }, { zgloszone: true, jedna: 0 }]) {
        const e = makeEnv(seed, { ...base, ...extra });
        out.push(...labelProblems(sandbox.view(sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${panel} ${JSON.stringify(extra)}`));
      }
    }
    for (const t of lesson.traps) if (t.demo) out.push(...demoProblems(t.demo, AREA.pulapki.W, AREA.pulapki.H, `pułapka ${t.id}`, seed));
    for (const t of lesson.tasks) if ('demo' in t && t.demo) out.push(...demoProblems(t.demo, AREA.zadania.W, AREA.zadania.H, `zadanie ${t.id}`, seed));
    expect([...new Set(out)]).toEqual([]);
  });
});

// ───────────────────────────── piaskownica: akcje ─────────────────────────────

describe('2.15: akcje piaskownicy', () => {
  it('powtórz 1 000 razy daje odsetek bliski rachunkowi; rozegraj dokłada 1 000 rund', () => {
    const e = makeEnv(lesson.defaultSeed!, { panel: 'a', bity: 12, sesje: 76, moja: false });
    let st = sandbox.init(e);
    const it1 = sandbox.actions![0].run(st, e);
    let r = it1.next();
    while (!r.done) r = it1.next();
    st = r.value;
    expect(st.a!.reps).toBe(1000);
    expect(Math.abs(st.a!.repHits / 1000 - 0.503)).toBeLessThan(0.05);
    const eb = makeEnv(lesson.defaultSeed!, { panel: 'b', skrzynie: 3, losowo: false });
    const sb = sandbox.init(eb);
    const it2 = sandbox.actions![1].run(sb, eb);
    let r2 = it2.next();
    while (!r2.done) r2 = it2.next();
    expect(r2.value.b!.tally.valid).toBe(2000);
  });
});

// ───────────────────────────── odnośniki do słownika ─────────────────────────────

describe('2.15: odnośniki [[…]] trafiają w słownik', () => {
  it('wszystkie teksty lekcji', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) texts.push(t.prompt, ...t.hints, t.explanation);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(5);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
  });
});

describe('2.15: wyjątek z opisu piaskownicy (d)', () => {
  /** Dokładny odsetek awarii w pasie (przycięcie tak/nie) wśród zgłoszonych — z prawdopodobieństw, bez losowania. */
  const stripRates = (one: number, none: number): [number, number] => {
    const ch = reportChances(one, none), { clip, crash } = BERK;
    const rate = (c: number): number => {
      const w = c ? clip : 1 - clip;
      const yes = w * crash * ch[c * 2 + 1], no = w * (1 - crash) * ch[c * 2];
      return yes / (yes + no);
    };
    return [rate(1), rate(0)];
  };
  it('szansa bez wad = kwadrat szansy dla jednej wady → pasy równe; większa → zależność dodatnia; mniejsza → ujemna', () => {
    const a = D_EXAMPLE_ONE, b = a * a;
    expect(b).toBeLessThanOrEqual(D_NONE.max);
    expect(Math.abs(b / D_NONE.step - Math.round(b / D_NONE.step))).toBeLessThan(1e-9);
    expect(Math.abs(a / D_ONE.step - Math.round(a / D_ONE.step))).toBeLessThan(1e-9);
    const [c0, f0] = stripRates(a, b);
    expect(c0).toBeCloseTo(f0, 12);
    const [c1, f1] = stripRates(a, b + D_NONE.step);
    expect(c1).toBeGreaterThan(f1);
    const [c2, f2] = stripRates(a, b - D_NONE.step);
    expect(c2).toBeLessThan(f2);
  });
  it('opis piaskownicy nie mówi „zawsze” i podaje przykład wyjątku', () => {
    const intro = richToPlain(String(sandbox.intro));
    expect(intro).not.toMatch(/\bzawsze\b/);
    expect(intro).toContain('(np. 20% i 4%)');
  });
});
