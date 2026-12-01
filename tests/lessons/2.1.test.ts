/**
 * Lekcja 2.1 „Co to znaczy 30% szans?" — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson z lessonHarness).
 *   2. Surowe dane stanu: czy to naprawdę niezależne losowania z generatora (seed, numer świata).
 *   3. KAŻDA wartość we wzorach i odczytach przeliczona jeszcze raz, inną drogą niż w kodzie lekcji:
 *      wprost z surowych tablic stanu, bez funkcji z src/lessons/2.1/model.ts.
 *   4. Liczby kontrolne z planu (18/60 = 0,30; 20 × 0,99^100 ≈ 7; złudzenie gracza; serie).
 *   5. Zadanie 3: odpowiedź wzorcowa spełnia warunek, o stopień mniej — nie; „najmniejsza" jest egzekwowana.
 *   6. Animacje: początek i koniec klatek zgadzają się z obrazami kroków (bez skoku).
 *   7. Spójność tego, co widać: liczby pokazane we wzorze dają pokazany wynik (wiele ziaren), a zdania
 *      o „średnio” i „zwykle” są sprawdzane na wielu ziarnach, nie tylko na domyślnym.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { AxisSpec, BlockItem, ChoiceTask, Demo, FormulaTerm, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Readout, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_FUNNEL, PREDICT_TEN, type State } from '../../src/lessons/2.1/lesson';
import { binomialAtLeast } from '../../src/stats/prob';
import { Rng } from '../../src/stats/rng';
import { DEFAULT_TUNNEL, SPAWN_POINTS, frequencySd } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const P = DEFAULT_TUNNEL.stutterChance;

/** Liczba jedynek wśród pierwszych n pozycji — przez filtrowanie zwykłej tablicy. */
function ones(a: ArrayLike<number>, n: number = a.length): number {
  return Array.from({ length: Math.min(n, a.length) }, (_, i) => a[i]).filter((v) => v === 1).length;
}

const freq = (a: ArrayLike<number>, n: number): number => ones(a, n) / n;

/** Liczba po polsku z dokładnie d miejscami (bez separatora tysięcy — do porównań z parseNumber). */
const shown = (text: string): number => parseNumber(text)!;

/** Liczba całkowita z wąską spacją nierozdzielającą między tysiącami — tak, jak ją pokazuje aplikacja. */
const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

/** Ile miejsc po przecinku ma liczba w napisie. */
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;

/** Zaokrąglenie do d miejsc i zapis z przecinkiem (połówki w górę, z poprawką na zapis dwójkowy). */
const fixed = (x: number, d: number): string => (Math.round(x * 10 ** d * (1 + Number.EPSILON)) / 10 ** d).toFixed(d).replace('.', ',');

function term(f: LiveFormula, i: number): FormulaTerm {
  const terms = f.expr.filter((t): t is FormulaTerm => typeof t !== 'string');
  return terms[i];
}

/** Wejścia świata numer k przeliczone od zera: jedno losowanie na wejście, przycięcie gdy liczba < szansa. */
function independentWorld(seed: number, stream: number, n: number, chance: number): number[] {
  const rng = new Rng(seed, stream);
  return Array.from({ length: n }, () => (rng.float() < chance ? 1 : 0));
}

function stepIndex(id: string): number {
  return lesson.steps.findIndex((s) => s.id === id) + 1;
}

function formulasAt(id: string, seed: number): { state: State; formulas: LiveFormula[] } {
  const { states, env } = runSteps(lesson, seed);
  const k = stepIndex(id);
  return { state: states[k] as State, formulas: lesson.steps[k - 1].formulas?.(states[k], env) ?? [] };
}

function readout(list: Readout[], label: RegExp): Readout {
  const r = list.find((x) => label.test(x.label));
  expect(r, `brak odczytu ${String(label)}`).toBeDefined();
  return r!;
}

// ───────────────────────────── surowe dane ─────────────────────────────

describe('lekcja 2.1: surowe dane stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: świat 1 to kolejne niezależne losowania ze strumienia 0; dłuższy ciąg przedłuża krótszy`, () => {
      const { states } = runSteps(lesson, seed);
      const all = independentWorld(seed, 0, 10_000, P);
      expect(states.map((s) => (s as State).entries.length)).toEqual([0, 1, 10, 300, 10_000, 10_000, 10_000]);
      for (const k of [1, 2, 3, 4]) {
        const e = (states[k] as State).entries;
        expect(Array.from(e), `krok ${k}`).toEqual(all.slice(0, e.length));
      }
    });

    it(`ziarno ${seed}: 20 światów — świat k to strumień k, pierwszy jest światem 1`, () => {
      const { states } = runSteps(lesson, seed);
      const s = states[stepIndex('swiaty')] as State;
      expect(s.worlds.length).toBe(20);
      expect(Array.from(s.worlds[0])).toEqual(Array.from(s.entries));
      for (const k of [1, 7, 19]) expect(Array.from(s.worlds[k]), `świat ${k + 1}`).toEqual(independentWorld(seed, k, 10_000, P));
    });

    it(`ziarno ${seed}: punkty startowe to numery 0…5, każdy wylosowany mniej więcej tak samo często`, () => {
      const { states } = runSteps(lesson, seed);
      const s = states[stepIndex('start')] as State;
      const counts = new Array<number>(SPAWN_POINTS.length).fill(0);
      for (const k of Array.from(s.spawns)) counts[k] += 1;
      expect(counts.reduce((a, b) => a + b, 0)).toBe(s.spawns.length);
      const expected = s.spawns.length / SPAWN_POINTS.length;
      // odchylenie standardowe liczby trafień w jeden punkt: pierwiastek z n × 1/6 × 5/6
      const sd = Math.sqrt(s.spawns.length * (1 / 6) * (5 / 6));
      for (const c of counts) expect(Math.abs(c - expected)).toBeLessThan(5 * sd);
    });
  }
});

// ───────────────────────────── wzory w krokach ─────────────────────────────

describe('lekcja 2.1: wzory kroków przeliczone niezależnie z surowych danych', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}, krok 1: tekst mówi o kolorze, w jakim awatar naprawdę wyszedł`, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[1] as State;
      const what = richToPlain(resolveText(lesson.steps[0].what, s, env));
      expect(what).toContain(s.entries[0] === 1 ? 'pomarańczowy' : 'niebieski');
      expect(what).not.toContain(s.entries[0] === 1 ? 'niebieski' : 'pomarańczowy');
      expect(lesson.steps[0].formulas).toBeUndefined();
    });

    it(`ziarno ${seed}, krok 2: częstość = liczba wejść z przycięciem / liczba wszystkich wejść`, () => {
      const { state, formulas } = formulasAt('dziesiec', seed);
      expect(formulas).toHaveLength(1);
      const hits = ones(state.entries);
      expect(term(formulas[0], 0).value).toBe(hits);
      expect(term(formulas[0], 1).value).toBe(10);
      expect(formulas[0].result.value).toBe(hits / 10);
      expect(shown(formulas[0].result.text)).toBeCloseTo(hits / 10, 10);
      expect(formulas[0].result.text).toBe((hits / 10).toFixed(2).replace('.', ','));
      expect(term(formulas[0], 0).tag).toBe('przyciecie');
      expect(term(formulas[0], 1).tag).toBe('wszystkie');
    });

    it(`ziarno ${seed}, krok 3: rozrzut między dziesiątkami i częstość ze wszystkich 300 wejść`, () => {
      const { state, formulas } = formulasAt('dziesiatki', seed);
      const e = Array.from(state.entries);
      const tens = Array.from({ length: 30 }, (_, c) => e.slice(c * 10, c * 10 + 10).reduce((a, b) => a + b, 0));
      const max = Math.max(...tens);
      const min = Math.min(...tens);
      expect(formulas).toHaveLength(2);
      expect(term(formulas[0], 0).value).toBe(max);
      expect(term(formulas[0], 1).value).toBe(min);
      expect(formulas[0].result.value).toBe(max - min);
      expect(shown(formulas[0].result.text.split(' ')[0])).toBe(max - min);
      const all = e.reduce((a, b) => a + b, 0);
      expect(term(formulas[1], 0).value).toBe(all);
      expect(term(formulas[1], 1).value).toBe(300);
      expect(formulas[1].result.value).toBeCloseTo(all / 300, 12);
      expect(formulas[1].result.text).toBe((all / 300).toFixed(3).replace('.', ','));
    });

    it(`ziarno ${seed}, krok 3: teksty podają prawdziwy najmniejszy i największy wynik dziesiątki`, () => {
      const { states, env } = runSteps(lesson, seed);
      const k = stepIndex('dziesiatki');
      const s = states[k] as State;
      const e = Array.from(s.entries);
      const tens = Array.from({ length: 30 }, (_, c) => e.slice(c * 10, c * 10 + 10).reduce((a, b) => a + b, 0));
      const what = richToPlain(resolveText(lesson.steps[k - 1].what, s, env));
      expect(what).toContain(`od ${Math.min(...tens)} do ${Math.max(...tens)}`);
      const why = richToPlain(resolveText(lesson.steps[k - 1].why, s, env));
      expect(why).toContain((Math.min(...tens) / 10).toFixed(2).replace('.', ','));
      expect(why).toContain((Math.max(...tens) / 10).toFixed(2).replace('.', ','));
    });

    it(`ziarno ${seed}, krok 4: częstość po 100, 1 000 i 10 000 wejściach`, () => {
      const { state, formulas } = formulasAt('duzo', seed);
      expect(formulas).toHaveLength(3);
      [100, 1000, 10_000].forEach((n, i) => {
        const hits = ones(state.entries, n);
        expect(term(formulas[i], 0).value, `licznik po ${n}`).toBe(hits);
        expect(term(formulas[i], 1).value, `mianownik po ${n}`).toBe(n);
        expect(formulas[i].result.value).toBeCloseTo(hits / n, 12);
        expect(formulas[i].result.text).toBe((hits / n).toFixed([2, 3, 4][i]).replace('.', ','));
      });
      // uwaga pod ostatnim wzorem: odległości od prawdziwej szansy
      const note = richToPlain(formulas[2].note ?? '');
      [100, 1000, 10_000].forEach((n, i) => {
        const gap = Math.abs(freq(state.entries, n) - P);
        // cały fragment razem ze znakiem po liczbie — „0,01” nie może pasować do „0,012”
        expect(note, `odległość po ${n}`).toContain(`po ${grouped(n)} wejściach — ${String(Number(gap.toFixed(4))).replace('.', ',')}${i < 2 ? ',' : '.'}`);
      });
    });

    it(`ziarno ${seed}, krok 5: szerokość lejka przy 100 i 400 wejściach oraz ich iloraz`, () => {
      const { state, formulas } = formulasAt('swiaty', seed);
      expect(formulas).toHaveLength(4);
      const width = (n: number): { min: number; max: number } => {
        const fs = state.worlds.map((w) => freq(w, n));
        return { min: Math.min(...fs), max: Math.max(...fs) };
      };
      [100, 400].forEach((n, i) => {
        const w = width(n);
        expect(term(formulas[i], 0).value).toBeCloseTo(w.max, 12);
        expect(term(formulas[i], 1).value).toBeCloseTo(w.min, 12);
        expect(formulas[i].result.value).toBeCloseTo(w.max - w.min, 12);
        expect(shown(formulas[i].result.text)).toBeCloseTo(w.max - w.min, 3);
        // tyle miejsc, żeby zapis był dokładny: 3 przy 100 wejściach, 4 przy 400 (częstości co 0,0025)
        const d = [3, 4][i];
        expect(term(formulas[i], 0).text).toBe(w.max.toFixed(d).replace('.', ','));
        expect(term(formulas[i], 1).text).toBe(w.min.toFixed(d).replace('.', ','));
        expect(formulas[i].result.text).toBe((w.max - w.min).toFixed(d).replace('.', ','));
      });
      const w1 = width(100);
      const w2 = width(400);
      const ratio = (w1.max - w1.min) / (w2.max - w2.min);
      expect(term(formulas[2], 0).value).toBeCloseTo(w1.max - w1.min, 12);
      expect(term(formulas[2], 1).value).toBeCloseTo(w2.max - w2.min, 12);
      expect(formulas[2].result.value).toBeCloseTo(ratio, 12);
      expect(formulas[2].result.text).toBe(fixed(ratio, 1).replace(/,0$/, ''));
      expect(term(formulas[2], 0).text).toBe((w1.max - w1.min).toFixed(3).replace('.', ','));
      expect(term(formulas[2], 1).text).toBe((w2.max - w2.min).toFixed(4).replace('.', ','));
      // uwaga: szerokości przy 1 600 i 6 400 wejściach
      const note = richToPlain(formulas[2].note ?? '');
      for (const n of [1600, 6400]) {
        const w = width(n);
        expect(note, `szerokość przy ${n}`).toContain(`przy ${grouped(n)} wejściach szerokość ${(w.max - w.min).toFixed(3).replace('.', ',')} (`);
      }
      // słowne porównania w uwadze: iloraz kolejnych szerokości, policzony z surowych danych
      for (const [a, b] of [
        [400, 1600],
        [1600, 6400],
      ]) {
        const wa = width(a);
        const wb = width(b);
        const r = (wa.max - wa.min) / (wb.max - wb.min);
        const r1 = fixed(r, 1).replace(/,0$/, '');
        const words = r1 === '1' ? 'tyle samo co' : r > 1 ? `${r1} ${r1.includes(',') ? 'raza' : 'razy'} mniej niż` : `${fixed(1 / r, 1).replace(/,0$/, '')} ${fixed(1 / r, 1).endsWith(',0') ? 'razy' : 'raza'} więcej niż`;
        expect(note, `${a} → ${b}`).toContain(`(${words} przy ${grouped(a)})`);
      }
      // czwarty wzór: rachunek bez losowania — typowy rozrzut częstości przy 100 wejściach i (w uwadze) przy 400
      const se = (n: number): number => Math.sqrt((P * (1 - P)) / n);
      expect(formulas[3].result.value).toBeCloseTo(se(100), 12);
      expect(formulas[3].result.text).toBe(se(100).toFixed(3).replace('.', ','));
      expect(term(formulas[3], 0).value).toBe(P);
      expect(term(formulas[3], 1).value).toBe(P);
      expect(term(formulas[3], 2).value).toBe(100);
      const seNote = richToPlain(formulas[3].note ?? '');
      expect(seNote).toContain(`= ${se(400).toFixed(3).replace('.', ',')} — równo 2 razy mniej`);
    });

    it(`ziarno ${seed}, krok 6: szansa z policzenia punktów i częstość z losowania`, () => {
      const { state, formulas } = formulasAt('start', seed);
      expect(formulas).toHaveLength(2);
      const inHall = SPAWN_POINTS.map((p, k) => (p.zone === 'hol' ? k : -1)).filter((k) => k >= 0);
      expect(inHall).toHaveLength(2);
      expect(term(formulas[0], 0).value).toBe(2);
      expect(term(formulas[0], 1).value).toBe(6);
      expect(formulas[0].result.value).toBeCloseTo(2 / 6, 12);
      expect(formulas[0].result.text).toBe('0,333');
      const started = Array.from(state.spawns).filter((k) => inHall.includes(k)).length;
      expect(term(formulas[1], 0).value).toBe(started);
      expect(term(formulas[1], 1).value).toBe(state.spawns.length);
      expect(formulas[1].result.value).toBeCloseTo(started / state.spawns.length, 12);
      // sprawdzian z kroku: częstość z losowania leży blisko policzonej szansy
      const sd = Math.sqrt(((1 / 3) * (2 / 3)) / state.spawns.length);
      expect(Math.abs(started / state.spawns.length - 1 / 3)).toBeLessThan(4 * sd);
    });
  }
});

// ───────────────────────────── predykcje w krokach ─────────────────────────────

describe('lekcja 2.1: predykcje w krokach', () => {
  const ten = lesson.steps[stepIndex('dziesiatki') - 1].predict as PredictTask;
  const funnel = lesson.steps[stepIndex('swiaty') - 1].predict as PredictTask;

  it('mają id używane przez scenę do rysowania przewidywania', () => {
    expect(ten.id).toBe(PREDICT_TEN);
    expect(funnel.id).toBe(PREDICT_FUNNEL);
  });

  for (const seed of SEEDS) {
    it(`ziarno ${seed}: „następna dziesiątka" — prawda to liczba przycięć w wejściach 11–20`, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[stepIndex('dziesiatki')] as State;
      const truth = Array.from(s.entries.slice(10, 20)).reduce((a, b) => a + b, 0);
      expect(gradePredict(ten, truth, s, env).verdictKind).toBe('trafione');
      expect(shown(gradePredict(ten, truth, s, env).truthText.split(' ')[0])).toBe(truth);
      const near = truth === 10 ? truth - 1 : truth + 1;
      expect(gradePredict(ten, near, s, env).verdictKind).toBe('blisko');
      const far = truth >= 5 ? truth - 3 : truth + 3;
      expect(gradePredict(ten, far, s, env).verdictKind).toBe('daleko');
      // komentarz liczy, ile razy typ padł w 30 dziesiątkach
      const e = Array.from(s.entries);
      const tens = Array.from({ length: 30 }, (_, c) => e.slice(c * 10, c * 10 + 10).reduce((a, b) => a + b, 0));
      const times = tens.filter((t) => t === far).length;
      expect(richToPlain(gradePredict(ten, far, s, env).details[0])).toContain(`wynik ${far} padł ${times} raz`);
    });

    it(`ziarno ${seed}: komentarz „następnej dziesiątki" poprawnie nazywa wyniki najczęstsze (także remis i własny typ)`, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[stepIndex('dziesiatki')] as State;
      const e = Array.from(s.entries);
      const tens = Array.from({ length: 30 }, (_, c) => e.slice(c * 10, c * 10 + 10).reduce((a, b) => a + b, 0));
      const times = (v: number): number => tens.filter((t) => t === v).length;
      const best = Math.max(...Array.from({ length: 11 }, (_, v) => times(v)));
      const tops = Array.from({ length: 11 }, (_, v) => v).filter((v) => times(v) === best);
      const join = (list: number[]): string => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} i ${list[list.length - 1]}`);
      for (let guess = 0; guess <= 10; guess++) {
        const comment = richToPlain(gradePredict(ten, guess, s, env).details[0]);
        expect(comment, `typ ${guess}`).toContain(`wynik ${guess} padł ${times(guess)} raz`);
        const others = tops.filter((v) => v !== guess);
        if (tops.includes(guess) && others.length === 0) expect(comment, `typ ${guess}`).toContain('częściej niż każdy inny');
        else if (tops.includes(guess)) expect(comment, `typ ${guess}`).toContain(`najczęściej, na równi z ${join(others)}.`);
        else expect(comment, `typ ${guess}`).toContain(`a najczęściej ${tops.length === 1 ? 'padał wynik' : 'padały wyniki'} ${join(tops)}: ${tops.length === 1 ? '' : 'po '}${best} raz`);
        // gdy na scenie wygrał inny wynik niż najbardziej prawdopodobny (3), komentarz mówi, że to przypadek
        expect(comment.includes('to znów przypadek'), `typ ${guess}`).toBe(!tops.includes(3));
      }
    });

    it(`ziarno ${seed}: „dwa razy węższy lejek" — trafia 4, a 2 jest daleko`, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[stepIndex('swiaty')] as State;
      expect(gradePredict(funnel, 4, s, env).verdictKind).toBe('trafione');
      expect(gradePredict(funnel, 3, s, env).verdictKind).toBe('blisko');
      expect(gradePredict(funnel, 2, s, env).verdictKind).toBe('daleko');
      expect(gradePredict(funnel, 100, s, env).verdictKind).toBe('daleko');
      expect(gradePredict(funnel, 4, s, env).truthText).toContain('4');
      // komentarz podaje zmierzone szerokości lejka
      const w = (n: number): number => {
        const fs = s.worlds.map((x) => freq(x, n));
        return Math.max(...fs) - Math.min(...fs);
      };
      const comment = richToPlain(gradePredict(funnel, 2, s, env).details[0]);
      expect(comment).toContain(`szerokość ${w(100).toFixed(3).replace('.', ',')},`);
      expect(comment).toContain(`— ${w(400).toFixed(4).replace('.', ',')},`);
      // …i rachunek bez losowania, z którym zmierzony iloraz można porównać
      expect(comment).toContain(`przy 100 wejściach to ${Math.sqrt((P * (1 - P)) / 100).toFixed(3).replace('.', ',')}, przy 400 — ${Math.sqrt((P * (1 - P)) / 400).toFixed(3).replace('.', ',')}, równo 2 razy mniej`);
      expect(comment).not.toMatch(/trochę (więcej|mniej|ponad|poniżej)/);
    });
  }

  it('ziarno lekcji: typ 3 — na scenie częściej padły 2 i 4, komentarz to nazywa i tłumaczy przypadkiem', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[stepIndex('dziesiatki')] as State;
    const comment = richToPlain(gradePredict(ten, 3, s, env).details[0]);
    expect(comment).toContain('wynik 3 padł 6 razy, a najczęściej padały wyniki 2 i 4: po 7 razy.');
    expect(comment).toContain('Że na scenie częściej padały wyniki 2 i 4 niż 3, to znów przypadek');
    expect(richToPlain(gradePredict(ten, 2, s, env).details[0])).toContain('wynik 2 padł 7 razy — najczęściej, na równi z 4.');
  });

  it('trzecia podpowiedź „lejka” to rachunek z podstawionymi liczbami, nie sama reguła', () => {
    const hint = richToPlain(funnel.hints[2]);
    expect(hint).toContain('pierwiastek z (szansa × (1 − szansa) / liczba wejść)');
    expect(hint).toContain(`pierwiastek z (0,3 × 0,7 / 100) = ${Math.sqrt(0.21 / 100).toFixed(3).replace('.', ',')}`);
    expect(hint).toContain(`pierwiastek z (0,3 × 0,7 / 400) = ${Math.sqrt(0.21 / 400).toFixed(3).replace('.', ',')}`);
    expect(hint).toContain('2 × 2 = 4 razy więcej');
  });

  it('podpowiedź liczy szansę dokładnie trzech przycięć w dziesiątce (ok. 27%), nie przepisuje jej', () => {
    // 120 sposobów wyboru 3 wejść z 10 × 0,3³ × 0,7⁷
    const exact = 120 * 0.3 ** 3 * 0.7 ** 7;
    expect(exact).toBeCloseTo(0.2668, 4);
    expect(richToPlain(ten.hints[2])).toContain(`${Math.round(exact * 100)}%`);
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 2.1: przebieg domyślny (ziarno lekcji) jest typowy i pouczający', () => {
  const { states } = runSteps(lesson, DEFAULT);
  const e = Array.from((states[4] as State).entries);
  const worlds = (states[5] as State).worlds;

  it('krok 2: pierwsza dziesiątka nie daje „podręcznikowych” trzech przycięć', () => {
    const first = e.slice(0, 10).reduce((a, b) => a + b, 0);
    expect(first).not.toBe(3);
    expect(first).toBeGreaterThanOrEqual(1);
  });

  it('krok 3: wyniki dziesiątek są rozrzucone szeroko (od 0 do co najmniej 6)', () => {
    const tens = Array.from({ length: 30 }, (_, c) => e.slice(c * 10, c * 10 + 10).reduce((a, b) => a + b, 0));
    expect(Math.min(...tens)).toBe(0);
    expect(Math.max(...tens)).toBeGreaterThanOrEqual(6);
  });

  it('krok 4: odległość częstości od 0,30 maleje: po 100 > po 1 000 > po 10 000', () => {
    const gap = (n: number): number => Math.abs(e.slice(0, n).reduce((a, b) => a + b, 0) / n - P);
    expect(gap(100)).toBeGreaterThan(gap(1000));
    expect(gap(1000)).toBeGreaterThan(gap(10_000));
    expect(gap(100)).toBeGreaterThanOrEqual(0.02);
    expect(gap(10_000)).toBeLessThan(0.005);
  });

  it('krok 5: każde czterokrotne zwiększenie liczby wejść zwęża lejek około dwa razy', () => {
    const w = (n: number): number => {
      const fs = worlds.map((x) => freq(x, n));
      return Math.max(...fs) - Math.min(...fs);
    };
    for (const [a, b] of [
      [100, 400],
      [400, 1600],
      [1600, 6400],
    ]) {
      const ratio = w(a) / w(b);
      expect(ratio, `${a} → ${b}`).toBeGreaterThan(1.6);
      expect(ratio, `${a} → ${b}`).toBeLessThan(2.5);
    }
  });
});

// ───────────────────────────── piaskownica ─────────────────────────────

describe('lekcja 2.1: piaskownica — odczyty i wzory z surowych danych', () => {
  const demo = lesson.sandbox as Demo<{ chance: number; n: number; worlds: Uint8Array[] }>;
  const settings: Params[] = [
    {},
    { chance: 0.05, n: 10, worlds: 1 },
    { chance: 0.95, n: 10_000, worlds: 50 },
    { chance: 0.5, n: 300, worlds: 2 },
  ];
  for (const override of settings) {
    it(`ustawienia ${JSON.stringify(override)}`, () => {
      const params = { ...defaultParams(demo.params), ...override };
      const env = makeEnv(DEFAULT, params);
      const s = demo.init(env);
      const n = params.n as number;
      const chance = params.chance as number;
      expect(s.worlds).toHaveLength(params.worlds as number);
      for (const w of s.worlds) expect(w.length).toBe(n);
      // świat 1 piaskownicy to te same losowania co w krokach, tylko z ustawioną szansą
      expect(Array.from(s.worlds[0])).toEqual(independentWorld(DEFAULT, 0, n, chance));

      const hits = ones(s.worlds[0]);
      const readouts = demo.readouts!(s, env);
      expect(shown(readout(readouts, /wejścia z przycięciem/).text.split(' z ')[0])).toBe(hits);
      expect(readout(readouts, /świat 1: częstość/).value).toBeCloseTo(hits / n, 12);
      expect(readout(readouts, /odległość/).value).toBeCloseTo(Math.abs(hits / n - chance), 12);

      const formulas = demo.formulas!(s, env);
      expect(term(formulas[0], 0).value).toBe(hits);
      expect(term(formulas[0], 1).value).toBe(n);
      expect(formulas[0].result.value).toBeCloseTo(hits / n, 12);

      if (s.worlds.length >= 2) {
        const fs = s.worlds.map((w) => ones(w) / n);
        const width = Math.max(...fs) - Math.min(...fs);
        expect(readout(readouts, /szerokość lejka/).value).toBeCloseTo(width, 12);
        expect(readout(readouts, /średnia częstość/).value).toBeCloseTo(fs.reduce((a, b) => a + b, 0) / fs.length, 12);
        expect(formulas).toHaveLength(3);
        // szerokość lejka liczona na liczbach przycięć: (najwięcej − najmniej) / liczba wejść
        const hs = s.worlds.map((w) => ones(w));
        expect(term(formulas[1], 0).value).toBe(Math.max(...hs));
        expect(term(formulas[1], 1).value).toBe(Math.min(...hs));
        expect(term(formulas[1], 2).value).toBe(n);
        expect(formulas[1].result.value).toBeCloseTo(width, 12);
        expect(readout(readouts, /ile typowych rozrzutów/).text).toBe(`około ${fixed(width / Math.sqrt((chance * (1 - chance)) / n), 1).replace(/,0$/, '')}`);
      } else {
        expect(formulas).toHaveLength(2);
        expect(readouts.some((r) => /lejka/.test(r.label))).toBe(false);
      }
      // ostatni wzór: typowy rozrzut częstości z rachunku
      const seF = formulas[formulas.length - 1];
      const se = Math.sqrt((chance * (1 - chance)) / n);
      expect(seF.result.value).toBeCloseTo(se, 12);
      expect(term(seF, 0).value).toBe(chance);
      expect(term(seF, 2).value).toBe(n);
      expect(shown(seF.result.text)).toBeCloseTo(se, se < 0.01 ? 4 : 3);
    });
  }

  it('więcej wejść — węższy lejek (średnio z wielu ziaren: około 3 razy przy 10 razy większej próbie)', () => {
    const width = (seed: number, n: number): number => {
      const s = demo.init(makeEnv(seed, { ...defaultParams(demo.params), n, worlds: 20 }));
      const fs = s.worlds.map((w) => ones(w) / n);
      return Math.max(...fs) - Math.min(...fs);
    };
    let small = 0;
    let big = 0;
    for (let seed = 1; seed <= 12; seed++) {
      small += width(seed, 100);
      big += width(seed, 1000);
    }
    // pierwiastek z 10 ≈ 3,16
    expect(small / big).toBeGreaterThan(2.6);
    expect(small / big).toBeLessThan(3.8);
  });
});

// ───────────────────────────── pułapki ─────────────────────────────

describe('lekcja 2.1: pułapki', () => {
  const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;

  it('są trzy, każda ma kuszącą myśl, wyjaśnienie, „na co patrzeć”, pokaz i odnośnik do lekcji', () => {
    expect(lesson.traps.map((t) => t.id)).toEqual(['zludzenie-gracza', 'mala-proba', 'serie']);
    for (const t of lesson.traps) {
      expect(t.claim.trim(), t.id).not.toBe('');
      expect(t.body.trim(), t.id).not.toBe('');
      expect(t.watch?.trim(), t.id).toBeTruthy();
      expect(t.demo, t.id).toBeDefined();
      expect(t.fix?.lessonId, t.id).toBeTruthy();
    }
    expect(trap('serie').fix?.lessonId).toBe('5.8');
  });

  describe('złudzenie gracza', () => {
    const demo = trap('zludzenie-gracza').demo as Demo<{ run: number; worlds: Uint8Array[] }>;

    /** Wejścia zaraz po `run` gładkich z rzędu — policzone przez zajrzenie wstecz przy każdym wejściu. */
    function afterRun(entries: Uint8Array, run: number): { all: number; hits: number } {
      let all = 0;
      let hits = 0;
      for (let i = run; i < entries.length; i++) {
        let smooth = true;
        for (let j = 1; j <= run; j++) if (entries[i - j] === 1) smooth = false;
        if (smooth) {
          all += 1;
          hits += entries[i];
        }
      }
      return { all, hits };
    }

    /** To samo dla wszystkich światów razem (serie nie przechodzą między światami). */
    function afterRunAll(worlds: Uint8Array[], run: number): { all: number; hits: number } {
      const parts = worlds.map((w) => afterRun(w, run));
      return { all: parts.reduce((a, b) => a + b.all, 0), hits: parts.reduce((a, b) => a + b.hits, 0) };
    }

    for (const seed of SEEDS) {
      for (const run of [1, 5, 8]) {
        it(`ziarno ${seed}, seria ${run}: odczyty i wzory zgadzają się z przeliczeniem; częstość po serii bliska szansie`, () => {
          const env = makeEnv(seed, { run });
          const s = demo.init(env);
          expect(s.worlds).toHaveLength(20);
          for (const w of s.worlds) expect(w.length).toBe(10_000);
          // świat 1 pokazu to ten sam świat co w krokach
          expect(Array.from(s.worlds[0])).toEqual(independentWorld(seed, 0, 10_000, P));
          const a = afterRunAll(s.worlds, run);
          const hitsAll = s.worlds.reduce((sum, w) => sum + ones(w), 0);
          const all = hitsAll / 200_000;
          const readouts = demo.readouts!(s, env);
          expect(readout(readouts, /^wejść zaraz po/).value).toBe(a.all);
          expect(readout(readouts, /zaraz po serii/).value).toBeCloseTo(a.hits / a.all, 12);
          expect(readout(readouts, /wśród wszystkich/).value).toBeCloseTo(all, 12);
          // różnica to odejmowanie dwóch POKAZANYCH liczb (zgadza się co do cyfry), więc od dokładnej różni się najwyżej o 0,001
          const diff = readout(readouts, /różnica/);
          expect(Math.abs(diff.value! - (a.hits / a.all - all))).toBeLessThanOrEqual(0.001 + 1e-12);
          expect(diff.value).toBeCloseTo(shown(readout(readouts, /zaraz po serii/).text) - shown(readout(readouts, /wśród wszystkich/).text), 12);
          expect(shown(diff.text.replace('+', ''))).toBeCloseTo(diff.value!, 12);
          const se = Math.sqrt((P * (1 - P)) / a.all);
          expect(readout(readouts, /typowy rozrzut/).value).toBeCloseTo(se, 12);
          expect(readout(readouts, /typowy rozrzut/).text).toBe(`±${se.toFixed(3).replace('.', ',')}`);
          const formulas = demo.formulas!(s, env);
          expect(term(formulas[0], 0).value).toBe(a.hits);
          expect(term(formulas[0], 1).value).toBe(a.all);
          expect(formulas[0].result.value).toBeCloseTo(a.hits / a.all, 12);
          expect(term(formulas[1], 0).value).toBe(hitsAll);
          expect(term(formulas[1], 1).value).toBe(200_000);
          // liczba kontrolna: po serii gładkich częstość dalej jest bliska 30% (w granicach 4 błędów standardowych)
          expect(Math.abs(a.hits / a.all - P)).toBeLessThan(4 * se);
        });
      }

      it(`ziarno ${seed}: dla każdej długości serii 1–8 różnica mieści się w 3 typowych rozrzutach — pokaz nie udaje efektu`, () => {
        for (let run = 1; run <= 8; run++) {
          const env = makeEnv(seed, { run });
          const readouts = demo.readouts!(demo.init(env), env);
          const diff = readout(readouts, /różnica/).value!;
          const se = readout(readouts, /typowy rozrzut/).value!;
          expect(Math.abs(diff), `seria ${run}`).toBeLessThan(3 * se);
          // przy 20 światach nawet najdłuższa seria ma tysiące wybranych wejść
          expect(se, `seria ${run}`).toBeLessThan(0.006);
        }
      });
    }

    it('seria długości 1 jest opisana po ludzku: „zaraz po gładkim wejściu”', () => {
      const env = makeEnv(DEFAULT, { run: 1 });
      const s = demo.init(env);
      expect(demo.view(s, env).caption).toContain('zaraz po gładkim wejściu');
      expect(readout(demo.readouts!(s, env), /^wejść zaraz po/).label).toBe('wejść zaraz po gładkim wejściu');
      const env5 = makeEnv(DEFAULT, { run: 5 });
      expect(demo.view(demo.init(env5), env5).caption).toContain('zaraz po 5 gładkich z rzędu');
    });

    it('średnio z wielu ziaren częstość po pięciu gładkich to 0,30 — seria niczego nie „oddaje”', () => {
      let all = 0;
      let hits = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const a = afterRunAll(demo.init(makeEnv(seed, { run: 5 })).worlds, 5);
        all += a.all;
        hits += a.hits;
      }
      expect(all).toBeGreaterThan(150_000);
      expect(hits / all).toBeGreaterThan(0.295);
      expect(hits / all).toBeLessThan(0.305);
    });

    it('obraz: lampka świeci dokładnie nad wejściami następującymi po serii', () => {
      const env = makeEnv(DEFAULT, { run: 5 });
      const s = demo.init(env);
      const strip = demo.view(s, env).actors.find((a) => a.id === 'pasek');
      expect(strip?.kind).toBe('blocks');
      const items = (strip as { items: BlockItem[] }).items;
      items.forEach((it, i) => {
        const follows = i >= 5 && [1, 2, 3, 4, 5].every((j) => s.worlds[0][i - j] === 0);
        expect(!!it.glow, `wejście ${i + 1}`).toBe(follows);
        expect(it.color).toBe(s.worlds[0][i] === 1 ? 'orange' : 'blue');
      });
    });
  });

  describe('mała próba', () => {
    const demo = trap('mala-proba').demo as Demo<{ n: number; hits: number[] }>;

    it('liczba kontrolna: co najmniej 2 przycięcia na 4 wejścia przy szansie 30% to ok. 35%', () => {
      // 1 − szansa zera przycięć − szansa jednego przycięcia
      const exact = 1 - 0.7 ** 4 - 4 * 0.3 * 0.7 ** 3;
      expect(exact).toBeCloseTo(0.3483, 4);
      expect(richToPlain(trap('mala-proba').body)).toContain(`${Math.round(exact * 100)}%`);
    });

    for (const n of [4, 20, 400]) {
      it(`próby po ${n} wejść: odczyty i wzór zgadzają się z przeliczeniem`, () => {
        const env = makeEnv(DEFAULT, { n });
        const s = demo.init(env);
        expect(s.hits).toHaveLength(200);
        for (const h of s.hits) {
          expect(Number.isInteger(h) && h >= 0 && h <= n).toBe(true);
        }
        const misleading = s.hits.filter((h) => h / n >= 0.5).length;
        const readouts = demo.readouts!(s, env);
        expect(readout(readouts, /lub większą/).text).toBe(`${misleading} z 200`);
        expect(readout(readouts, /w tym losowaniu/).value).toBeCloseTo(misleading / 200, 12);
        expect(readout(readouts, /najmniejsza/).value).toBeCloseTo(Math.min(...s.hits) / n, 12);
        expect(readout(readouts, /największa/).value).toBeCloseTo(Math.max(...s.hits) / n, 12);
        const f = demo.formulas!(s, env)[0];
        expect(term(f, 0).value).toBe(misleading);
        expect(term(f, 1).value).toBe(200);
        expect(f.result.value).toBeCloseTo(misleading / 200, 12);
      });
    }

    it('odczyt „z rachunku”: szansa częstości 0,50 lub większej przy 4, 8, 20 i 40 wejściach', () => {
      const choose = (n: number, k: number): number => {
        let c = 1;
        for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
        return c;
      };
      const tail = (n: number): number => {
        let sum = 0;
        for (let k = Math.ceil(n / 2); k <= n; k++) sum += choose(n, k) * 0.3 ** k * 0.7 ** (n - k);
        return sum;
      };
      // liczby kontrolne (scipy.stats.binom.sf): 34,8%, 19,4%, 4,8%, 0,6%
      const expected: Record<number, string> = { 4: '34,8%', 8: '19,4%', 20: '4,8%', 40: '0,6%' };
      for (const n of [4, 8, 20, 40]) {
        const env = makeEnv(DEFAULT, { n });
        const text = readout(demo.readouts!(demo.init(env), env), /z rachunku/).text;
        expect(text, `n = ${n}`).toBe(`${(tail(n) * 100).toFixed(1).replace('.', ',')}%`);
        expect(text, `n = ${n}`).toBe(expected[n]);
      }
      const env = makeEnv(DEFAULT, { n: 400 });
      expect(readout(demo.readouts!(demo.init(env), env), /z rachunku/).text).toMatch(/^mniej niż/);
    });

    it('im większa próba, tym mniej prób „wyglądających jak 50%”', () => {
      const share = (n: number): number => {
        const s = demo.init(makeEnv(DEFAULT, { n }));
        return s.hits.filter((h) => h / n >= 0.5).length / s.hits.length;
      };
      expect(share(4)).toBeGreaterThan(0.25);
      expect(share(4)).toBeLessThan(0.45);
      expect(share(40)).toBeLessThan(0.03);
      expect(share(400)).toBe(0);
    });
  });

  describe('przycięcia chodzą seriami', () => {
    const demo = trap('serie').demo as Demo<{ bursty: boolean; independent: Uint8Array[]; serial: Uint8Array[] }>;
    const stats = (worlds: Uint8Array[]): { mean: number; width: number } => {
      const fs = worlds.map((w) => ones(w) / w.length);
      return { mean: fs.reduce((a, b) => a + b, 0) / fs.length, width: Math.max(...fs) - Math.min(...fs) };
    };

    for (const seed of SEEDS) {
      it(`ziarno ${seed}: ta sama średnia częstość, szerszy lejek; odczyty zgadzają się z przeliczeniem`, () => {
        for (const bursty of [false, true]) {
          const env = makeEnv(seed, { bursty });
          const s = demo.init(env);
          expect(s.independent).toHaveLength(20);
          expect(s.serial).toHaveLength(20);
          const ind = stats(s.independent);
          const ser = stats(s.serial);
          const now = bursty ? ser : ind;
          const readouts = demo.readouts!(s, env);
          expect(readout(readouts, /średnia częstość z 20 światów \(teraz\)/).value).toBeCloseTo(now.mean, 12);
          expect(readout(readouts, /szerokość lejka po .* \(teraz\)/).value).toBeCloseTo(now.width, 12);
          const f = demo.formulas!(s, env)[0];
          expect(term(f, 0).value).toBeCloseTo(ser.width, 12);
          expect(term(f, 1).value).toBeCloseTo(ind.width, 12);
          expect(f.result.value).toBeCloseTo(ser.width / ind.width, 12);
          // przy 2 000 wejść cztery miejsca po przecinku zapisują szerokość dokładnie
          expect(term(f, 0).text).toBe(ser.width.toFixed(4).replace('.', ','));
          expect(term(f, 1).text).toBe(ind.width.toFixed(4).replace('.', ','));
          // ta sama długofalowa częstość w obu wariantach…
          expect(Math.abs(ind.mean - P)).toBeLessThan(0.012);
          expect(Math.abs(ser.mean - P)).toBeLessThan(0.03);
          // …ale lejek z seriami jest wyraźnie szerszy
          expect(ser.width).toBeGreaterThan(1.5 * ind.width);
        }
      });
    }

    it('średnio z wielu ziaren lejek z seriami jest około 3 razy szerszy — tyle, ile wynika z opisu świata', () => {
      let ind = 0;
      let ser = 0;
      for (let seed = 1; seed <= 15; seed++) {
        const s = demo.init(makeEnv(seed, { bursty: true }));
        ind += stats(s.independent).width;
        ser += stats(s.serial).width;
      }
      const theory = frequencySd(2000, { bursty: true }) / frequencySd(2000, { bursty: false });
      expect(theory).toBeGreaterThan(2.9);
      expect(theory).toBeLessThan(3.01);
      expect(ser / ind).toBeGreaterThan(theory * 0.8);
      expect(ser / ind).toBeLessThan(theory * 1.2);
    });

    it('w wariancie seryjnym przycięcia naprawdę zlepiają się w serie', () => {
      const s = demo.init(makeEnv(DEFAULT, { bursty: true }));
      const meanRun = (w: Uint8Array): number => {
        let runs = 0;
        let hits = 0;
        for (let i = 0; i < w.length; i++) {
          if (w[i] === 1) {
            hits += 1;
            if (i === 0 || w[i - 1] === 0) runs += 1;
          }
        }
        return hits / runs;
      };
      const avg = (ws: Uint8Array[]): number => ws.map(meanRun).reduce((a, b) => a + b, 0) / ws.length;
      // niezależne: średnia seria 1 / (1 − 0,3) ≈ 1,43; seryjne: 1 / (1 − 0,86) ≈ 7,1
      expect(avg(s.independent)).toBeGreaterThan(1.3);
      expect(avg(s.independent)).toBeLessThan(1.6);
      expect(avg(s.serial)).toBeGreaterThan(5.5);
      expect(avg(s.serial)).toBeLessThan(9);
    });
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 2.1: zadania', () => {
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as unknown as T;

  it('jest ich pięć, w rodzajach z planu, każde z trzema podpowiedziami', () => {
    expect(lesson.tasks.map((t) => t.kind)).toEqual(['liczbowe', 'wybor', 'manipulacja', 'znajdz-blad', 'predykcja']);
    for (const t of lesson.tasks) {
      expect(t.hints).toHaveLength(3);
      // podpowiedzi idą od wskazówki do pełnego rozwiązania — ostatnia jest najbardziej konkretna
      expect(t.hints[2].length, t.id).toBeGreaterThan(t.hints[0].length * 0.6);
    }
  });

  it('zadanie 1: 18 przycięć na 60 wejść to częstość 0,30', () => {
    const t = task<NumericTask>('2.1-z1');
    expect(t.answer).toBeCloseTo(18 / 60, 12);
    expect(t.answer).toBeCloseTo(0.3, 12);
    for (const good of ['0,3', '0.30', '30%', '18/60', '3/10']) expect(gradeTask(t, good).correct, good).toBe(true);
    for (const bad of ['18/42', '0,18', '3', '42/60', '0,43']) expect(gradeTask(t, bad).correct, bad).toBe(false);
    expect(richToPlain(t.prompt)).toContain('60');
    expect(richToPlain(t.prompt)).toContain('18');
    expect(t.solution.join(' ')).toContain('18 / 60');
  });

  it('zadanie 2: poprawny jest raport z tysiąca wejść; każda błędna opcja tłumaczy, czemu kusi', () => {
    const t = task<ChoiceTask>('2.1-z2');
    const right = t.options.filter((o) => o.correct);
    expect(right).toHaveLength(1);
    expect(right[0].text).toContain('600');
    for (const o of t.options.filter((x) => !x.correct)) {
      expect(o.why.startsWith('Kusi'), `opcja ${o.id}`).toBe(true);
      expect(o.why).toContain('Ale');
      expect(gradeTask(t, [o.id]).correct).toBe(false);
    }
    expect(gradeTask(t, [right[0].id]).correct).toBe(true);
    // liczba kontrolna: co najmniej 6 przycięć na 10 przy szansie 30% — ok. 4,7%, czyli raz na 21 dziesiątek
    const choose = (n: number, k: number): number => {
      let c = 1;
      for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
      return c;
    };
    let tail = 0;
    for (let k = 6; k <= 10; k++) tail += choose(10, k) * 0.3 ** k * 0.7 ** (10 - k);
    expect(tail).toBeCloseTo(0.0473, 4);
    const whyA = richToPlain(t.options.find((o) => o.id === 'a')!.why);
    expect(whyA).toContain('4,7%');
    expect(whyA).toContain(`raz na ${Math.round(1 / tail)}`);
    // typowy rozrzut częstości przy 10 i przy 1 000 wejściach
    expect(whyA).toContain(Math.sqrt((0.3 * 0.7) / 10).toFixed(2).replace('.', ','));
    expect(richToPlain(right[0].why)).toContain(Math.sqrt((0.3 * 0.7) / 1000).toFixed(3).replace('.', ','));
    // obie liczby stoją przy wzorze słownym z podstawieniem — widać, skąd się biorą
    expect(whyA).toContain('pierwiastek z (szansa × (1 − szansa) / liczba wejść) = pierwiastek z (0,3 × 0,7 / 10) = 0,14');
    expect(richToPlain(right[0].why)).toContain(`pierwiastek z (szansa × (1 − szansa) / liczba wejść) = pierwiastek z (0,3 × 0,7 / ${grouped(1000)}) = 0,014`);
    expect(richToPlain(right[0].why)).toContain('ponad 20 razy więcej');
    // liczba kontrolna gałęzi „praktycznie nigdy”: co najmniej 600 przycięć na 1 000 wejść (scipy: 1,4e-85)
    const big = binomialAtLeast(600, 1000, 0.3);
    expect(big).toBeGreaterThan(0);
    expect(big).toBeLessThan(1e-80);
    expect(richToPlain(right[0].why)).toContain('praktycznie nigdy');
  });

  describe('zadanie 3: najmniejsza liczba wejść, przy której 19 z 20 światów mieści się w 0,25–0,35', () => {
    const t = task<ManipulationTask>('2.1-z3');
    const demo = t.demo as Demo<{ n: number; worlds: Uint8Array[] }>;
    const slider = demo.params.find((p) => p.id === 'n')!;
    const settings: number[] = [];
    for (let v = slider.min!; v <= slider.max!; v += slider.step!) settings.push(v);

    /** Ile światów mieści się w pasie — porównanie na ułamkach zwykłych (25/100 ≤ k/n ≤ 35/100). */
    const inside = (worlds: Uint8Array[], n: number): number => worlds.filter((w) => 100 * ones(w, n) >= 25 * n && 100 * ones(w, n) <= 35 * n).length;

    it('suwak ma dyskretne wartości co 50, a stan zawiera wszystko, czego trzeba do sprawdzenia', () => {
      expect(settings[0]).toBe(50);
      expect(settings[settings.length - 1]).toBe(1000);
      expect(settings).toHaveLength(20);
      const s = demo.init(makeEnv(DEFAULT, { n: 50 }));
      expect(s.worlds).toHaveLength(20);
      for (const w of s.worlds) expect(w.length).toBe(1000);
    });

    for (const seed of SEEDS) {
      it(`ziarno ${seed}: zaliczone jest dokładnie jedno ustawienie — najmniejsze spełniające warunek`, () => {
        const worlds = demo.init(makeEnv(seed, { n: 50 })).worlds;
        const minimal = settings.find((n) => inside(worlds, n) >= 19);
        expect(minimal, 'warunek powinien być osiągalny na suwaku').toBeDefined();
        for (const n of settings) {
          const env = makeEnv(seed, { n });
          const s = demo.init(env);
          const result = gradeManipulation(t, s, env);
          expect(result.ok, `n = ${n}`).toBe(n === minimal);
          const status = richToPlain(result.status);
          expect(status, `n = ${n}`).toContain(`${inside(worlds, n)} z 20`);
          if (inside(worlds, n) < 19) {
            expect(status).toContain('za mało');
            // poniżej najmniejszego dobrego ustawienia: „zwiększ”; powyżej (los zepsuł warunek) — „szukaj niżej”, nigdy „zwiększ”
            if (n < minimal!) expect(status, `n = ${n}`).toContain('Zwiększ liczbę wejść');
            else {
              expect(status, `n = ${n}`).toContain('szukaj niżej');
              expect(status, `n = ${n}`).not.toContain('Zwiększ');
            }
          } else if (n !== minimal) expect(status).toContain('wystarczy mniej wejść');
          const readouts = demo.readouts!(s, env);
          expect(readout(readouts, /światy w pasie/).text).toBe(`${inside(worlds, n)} z 20`);
          expect(readout(readouts, /poza pasem/).value).toBe(20 - inside(worlds, n));
        }
      });
    }

    it('ziarno lekcji: odpowiedź wzorcowa spełnia warunek, a o stopień mniejsza liczba wejść — nie', () => {
      const answer = t.samples.correct.n as number;
      const worlds = demo.init(makeEnv(DEFAULT, { n: answer })).worlds;
      expect(inside(worlds, answer)).toBeGreaterThanOrEqual(19);
      const below = answer - slider.step!;
      expect(inside(worlds, below)).toBeLessThan(19);
      const envOk = makeEnv(DEFAULT, { n: answer });
      expect(gradeManipulation(t, demo.init(envOk), envOk).ok).toBe(true);
      const envBelow = makeEnv(DEFAULT, { n: below });
      expect(gradeManipulation(t, demo.init(envBelow), envBelow).ok).toBe(false);
      // ustawienie większe spełnia warunek „19 z 20”, ale nie jest najmniejsze — też niezaliczone
      const above = t.samples.wrong.n as number;
      expect(above).toBeGreaterThan(answer);
      expect(inside(worlds, above)).toBeGreaterThanOrEqual(19);
      const envAbove = makeEnv(DEFAULT, { n: above });
      expect(gradeManipulation(t, demo.init(envAbove), envAbove).ok).toBe(false);
    });

    it('nawrót: gdy warunek był spełniony niżej, a przy bieżącym ustawieniu nie jest, status nie każe zwiększać', () => {
      // ziarno 12345: 450 wejść zalicza, 500–600 już nie (sprawdzone niezależnie poniżej)
      const worlds = demo.init(makeEnv(12345, { n: 50 })).worlds;
      const minimal = settings.find((n) => inside(worlds, n) >= 19)!;
      const relapse = settings.find((n) => n > minimal && inside(worlds, n) < 19);
      expect(relapse, 'w tym ziarnie powinien być nawrót').toBeDefined();
      const env = makeEnv(12345, { n: relapse! });
      const status = richToPlain(gradeManipulation(t, demo.init(env), env).status);
      expect(status).toContain('szukaj niżej');
      expect(status).not.toContain('Zwiększ');
    });

    it('podpowiedź 3 rozpisuje rachunek liczby wejść krok po kroku', () => {
      const hint = richToPlain(t.hints[2]);
      expect(hint).toContain('liczba wejść = szansa × (1 − szansa) / (rozrzut × rozrzut) = 0,3 × 0,7 / (0,025 × 0,025) = 0,21 / 0,000625 = 336');
      expect(0.21 / 0.000625).toBeCloseTo(336, 9);
    });

    it('brzegi pasa są wliczone: świat z częstością równo 0,25 albo 0,35 liczy się jako „w pasie”', () => {
      const world = (hits: number, n: number): Uint8Array => Uint8Array.from({ length: 1000 }, (_, i) => (i < n ? (i < hits ? 1 : 0) : 0));
      const exact = Array.from({ length: 20 }, (_, k) => (k % 2 === 0 ? world(25, 100) : world(35, 100)));
      const env = makeEnv(DEFAULT, { n: 100 });
      const status = richToPlain(gradeManipulation(t, { n: 100, worlds: exact }, env).status);
      expect(status).toContain('20 z 20');
      const outside = Array.from({ length: 20 }, (_, k) => (k % 2 === 0 ? world(24, 100) : world(36, 100)));
      expect(richToPlain(gradeManipulation(t, { n: 100, worlds: outside }, env).status)).toContain('0 z 20');
    });
  });

  it('zadanie 4: błędne są dwa fragmenty — „szansa wzrosła” i „taki dzień nie mógłby się zdarzyć”', () => {
    const t = lesson.tasks.find((x) => x.id === '2.1-z4')!;
    expect(t.kind).toBe('znajdz-blad');
    if (t.kind !== 'znajdz-blad') return;
    const errors = t.segments.filter((s) => s.isError).map((s) => s.id);
    expect(errors).toEqual(['s3', 's4']);
    expect(gradeTask(t, errors).correct).toBe(true);
    expect(gradeTask(t, ['s3']).correct).toBe(false);
    expect(gradeTask(t, ['s3', 's4', 's2']).correct).toBe(false);
    expect(t.segments.map((s) => s.text).join(' ')).toContain('2 z 4');
    // kontekst łączy „sesje” z „wejściami”, o których mówią wyjaśnienia
    expect(richToPlain(t.context ?? '')).toContain('4 sesje, każda jeden raz — w logach są więc 4 wejścia');
    // „taki dzień” zdarza się w ok. 35% przypadków — liczba z rachunku, nie z pamięci
    const exact = 1 - 0.7 ** 4 - 4 * 0.3 * 0.7 ** 3;
    expect(richToPlain(t.segments.find((s) => s.id === 's4')!.why)).toContain(`${Math.round(exact * 100)}%`);
    expect(richToPlain(t.correctReasoning)).toContain(`${Math.round(exact * 100)}%`);
  });

  describe('zadanie 5: szansa 1%, 100 wejść, 20 światów — w ilu nie będzie ani jednego przycięcia', () => {
    const t = task<PredictTask>('2.1-z5');
    const demo = t.demo as Demo<{ worlds: Uint8Array[] }>;

    it('liczba kontrolna: 0,99^100 ≈ 0,366, czyli około 7 światów z 20', () => {
      const none = 0.99 ** 100;
      expect(none).toBeCloseTo(0.366, 3);
      expect(20 * none).toBeCloseTo(7.32, 2);
      expect(Math.round(20 * none)).toBe(7);
      expect(t.samples.correct).toBe(7);
    });

    for (const seed of SEEDS) {
      it(`ziarno ${seed}: prawda liczona ze stanu; komentarz podaje rachunek 0,99^100`, () => {
        const env = makeEnv(seed, {});
        const s = demo.init(env);
        expect(s.worlds).toHaveLength(20);
        for (const w of s.worlds) expect(w.length).toBe(100);
        const quiet = s.worlds.filter((w) => ones(w) === 0).length;
        const exact = gradePredict(t, quiet, s, env);
        expect(exact.verdictKind).toBe('trafione');
        expect(exact.truthText).toContain(`${quiet} z 20`);
        const comment = richToPlain(exact.details[0]);
        expect(comment).toContain('0,366');
        expect(comment).toContain('7,3');
        expect(gradePredict(t, quiet + 1, s, env).verdictKind).toBe('trafione');
        // typ zgodny z rachunkiem (7 ± 1) jest trafiony zawsze; poza tym liczy się odległość od wylosowanej prawdy
        for (let guess = 0; guess <= 20; guess++) {
          const miss = Math.abs(guess - quiet);
          const byTheBook = Math.abs(guess - 7) <= 1;
          const want = miss <= 1 || byTheBook ? 'trafione' : miss <= 3 ? 'blisko' : 'daleko';
          const got = gradePredict(t, guess, s, env);
          expect(got.verdictKind, `typ ${guess}, prawda ${quiet}`).toBe(want);
          expect(richToPlain(got.details[0]).includes('lepiej przewidzieć się nie da'), `typ ${guess}, prawda ${quiet}`).toBe(byTheBook && miss > 1);
        }
        // „zwykle od…do”: zakres i jego udział policzone tu od zera z rozkładu liczby cichych światów
        const none = 0.99 ** 100;
        const pmf = Array.from({ length: 21 }, (_, k) => {
          let c = 1;
          for (let i = 1; i <= k; i++) c = (c * (20 - k + i)) / i;
          return c * none ** k * (1 - none) ** (20 - k);
        });
        const cdf = (k: number): number => pmf.slice(0, k + 1).reduce((a, b) => a + b, 0);
        let lo = 0;
        while (cdf(lo) < 0.1) lo += 1;
        let hi = lo;
        while (cdf(hi) < 0.9) hi += 1;
        const share = pmf.slice(lo, hi + 1).reduce((a, b) => a + b, 0);
        expect(share).toBeGreaterThan(0.8);
        expect(comment).toContain(`w około ${Math.round(share * 100)}% przypadków wychodzi od ${lo} do ${hi}`);
        expect(comment).not.toContain('trochę więcej albo trochę mniej');
        const readouts = demo.readouts!(s, env);
        expect(readout(readouts, /bez ani jednego/).text).toBe(`${quiet} z 20`);
        const formulas = demo.formulas!(s, env);
        expect(formulas[0].result.value).toBeCloseTo(0.99 ** 100, 10);
        expect(formulas[1].result.value).toBeCloseTo(20 * 0.99 ** 100, 10);
      });
    }

    it('ziarno lekcji: liczba światów bez przycięć jest bliska oczekiwanej (7 ± 1)', () => {
      const s = demo.init(makeEnv(DEFAULT, {}));
      const quiet = s.worlds.filter((w) => ones(w) === 0).length;
      expect(Math.abs(quiet - 7)).toBeLessThanOrEqual(1);
    });

    it('średnio z wielu ziaren wychodzi 7,3 świata', () => {
      let total = 0;
      const runs = 200;
      for (let seed = 1; seed <= runs; seed++) total += demo.init(makeEnv(seed, {})).worlds.filter((w) => ones(w) === 0).length;
      expect(total / runs).toBeGreaterThan(6.9);
      expect(total / runs).toBeLessThan(7.75);
    });
  });
});

// ───────────────────────────── animacje ─────────────────────────────

describe('lekcja 2.1: animacje kroków', () => {
  const blocks = (spec: SceneSpec, id: string): Map<string, BlockItem> => {
    const actor = spec.actors.find((a) => a.id === id);
    const map = new Map<string, BlockItem>();
    if (actor && actor.kind === 'blocks') for (const it of actor.items) map.set(String(it.key), it);
    return map;
  };

  const { states, env, views } = runSteps(lesson, DEFAULT, {}, { [PREDICT_TEN]: 3, [PREDICT_FUNNEL]: 2 });

  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    const frame = step.animate.frame;

    it(`krok ${step.id}: klatka t = 0 to obraz sprzed kroku, klatka t = 1 — obraz po kroku`, () => {
      expect(frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    });

    it(`krok ${step.id}: tuż przy końcach animacji kulki stoją prawie tam, gdzie w obrazach kroków (bez skoku)`, () => {
      for (const [t, target] of [
        [0.002, views[k]],
        [0.998, views[k + 1]],
      ] as Array<[number, SceneSpec]>) {
        const got = blocks(frame(states[k], states[k + 1], t, env), 'awatary');
        const want = blocks(target, 'awatary');
        let compared = 0;
        for (const [key, it] of want) {
          const g = got.get(key);
          if (!g) continue;
          compared += 1;
          const d = Math.hypot(g.pos[0] - it.pos[0], g.pos[1] - it.pos[1], g.pos[2] - it.pos[2]);
          expect(d, `t = ${t}, kulka ${key}`).toBeLessThan(0.35);
        }
        if (want.size > 0) expect(compared, `t = ${t}: wspólne kulki`).toBeGreaterThan(want.size * 0.9);
      }
    });

    it(`krok ${step.id}: liczba policzonych wejść nie maleje w trakcie animacji`, () => {
      let last = -1;
      for (let i = 0; i <= 40; i++) {
        const spec = frame(states[k], states[k + 1], i / 40, env);
        const labels = spec.actors.find((a) => a.id === 'podpisy');
        if (!labels || labels.kind !== 'labels') continue;
        const total = labels.items.find((it) => it.key === 'razem');
        if (!total) continue;
        const n = parseNumber(/razem: ([\d\s  ]+)/.exec(total.text)![1].trim())!;
        expect(n, `t = ${i / 40}`).toBeGreaterThanOrEqual(last);
        last = n;
      }
    });
  });

  it('kroki 1–5 mają animację, krok 6 korzysta z płynnego przejścia silnika', () => {
    expect(lesson.steps.map((s) => !!s.animate)).toEqual([true, true, true, true, true, false]);
  });
});

// ───────────────────────────── teksty i ściąga ─────────────────────────────

describe('lekcja 2.1: teksty i ściąga', () => {
  const { states, env } = runSteps(lesson, DEFAULT);
  const texts: string[] = [resolveText(lesson.question, states[0], env)];
  lesson.steps.forEach((step, k) => {
    texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
    for (const f of step.formulas?.(states[k + 1], env) ?? []) if (f.note) texts.push(f.note);
    if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
  });
  if (lesson.sandbox.intro) texts.push(lesson.sandbox.intro);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '', t.fix?.text ?? '', t.demo?.intro ?? '');
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);

  it('każdy odnośnik [[termin]] prowadzi do hasła w słowniku', () => {
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThanOrEqual(6);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}” w słowniku`).toBeDefined();
    for (const id of ['częstość', 'prawdopodobieństwo', 'prawo wielkich liczb', 'próba', 'niezależność', 'złudzenie gracza', 'błąd standardowy', 'skala logarytmiczna']) {
      expect(used.has(id), `termin „${id}” powinien być podlinkowany w lekcji`).toBe(true);
      expect(findTerm(id)?.lessons).toContain('2.1');
    }
  });

  it('teksty są bez wykrzykników i bez zwrotów-wypełniaczy', () => {
    for (const text of texts) {
      expect(text, text.slice(0, 60)).not.toMatch(/!/);
      expect(text.toLowerCase(), text.slice(0, 60)).not.toMatch(/warto zauważyć|kluczowe jest|należy podkreślić/);
    }
  });

  it('przykłady są ze świata Stacji — bez monet, urn i kostek', () => {
    const banned = (word: string): boolean => /^(monet|kostk)/.test(word) || /^(urn[ayęąo]?|urnie|urnach|kość|kości|kośćmi)$/.test(word);
    for (const text of texts) {
      const words = text.toLowerCase().split(/[^a-ząćęłńóśźż]+/);
      expect(words.filter(banned), text.slice(0, 60)).toEqual([]);
    }
  });

  it('ściąga: wzory słowne, symbole z objaśnieniem, terminy, trzy języki kodu, odnośniki do lekcji powiązanych', () => {
    const sheet = lesson.sheet;
    expect(sheet.words.map((w) => w.name)).toContain('częstość');
    expect(sheet.words.find((w) => w.name === 'częstość')?.formula).toBe('liczba powtórzeń z danym wynikiem / liczba wszystkich powtórzeń');
    // wzory słowne bez liter-symboli i bez słów, których lekcja nie używa
    for (const w of sheet.words) {
      expect(w.formula, w.name).not.toMatch(/(^|[^\p{L}])[kn]($|[^\p{L}])/u);
      expect(`${w.name} ${w.formula} ${w.note ?? ''}`, w.name).not.toMatch(/trafie/);
      // „próba” to w tej lekcji zbiór obserwacji; pojedyncze wykonanie nazywa się powtórzeniem
      expect(`${w.name} ${w.formula} ${w.note ?? ''}`, w.name).not.toMatch(/prób/);
    }
    // zapytanie z oknem po całej tabeli ma filtr dat (inaczej BigQuery sortuje wszystko na jednej maszynie)
    const running = sheet.sql.find((q) => q.title.includes('narastająco'))!;
    expect(running.code).toMatch(/WHERE DATE\(czas\) BETWEEN[^\n]*\nWINDOW w AS/);
    expect(running.note).toContain('PARTITION BY');
    expect(sheet.symbols?.length).toBeGreaterThanOrEqual(3);
    for (const s of sheet.symbols ?? []) expect(s.words.length).toBeGreaterThan(30);
    expect(sheet.english.map((e) => e.en)).toEqual(expect.arrayContaining(['relative frequency', 'probability', 'law of large numbers', 'seed']));
    expect(sheet.python.map((s) => s.code).join('\n')).toMatch(/default_rng\(seed=\d+\)/);
    expect(sheet.python.map((s) => s.code).join('\n')).toContain('cumsum');
    expect(sheet.sql.map((s) => s.code).join('\n')).toContain('SAFE_DIVIDE');
    expect(sheet.sql.map((s) => s.code).join('\n')).toContain('ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW');
    expect(sheet.sql.map((s) => s.code).join('\n')).not.toMatch(/RAND\(/);
    expect(sheet.csharp!.map((s) => s.code).join('\n')).toMatch(/new Random\(\d+\)/);
    for (const id of ['2.6', '2.14', '5.20', '6.2']) expect(sheet.links.map((l) => l.lessonId), id).toContain(id);
    // kod nie zawiera tabulatorów ani końcowych spacji (wygląda źle po skopiowaniu)
    for (const s of [...sheet.python, ...sheet.sql, ...sheet.csharp!]) {
      expect(s.code, s.title).not.toMatch(/\t/);
      expect(s.code, s.title).not.toMatch(/[ ]+$/m);
    }
  });
});

// ───────────────────────────── spójność tego, co widać ─────────────────────────────

describe('lekcja 2.1: liczby pokazane we wzorze dają pokazany wynik (ziarna 1–50)', () => {
  const texts = (f: LiveFormula): number[] => f.expr.filter((t): t is FormulaTerm => typeof t !== 'string').map((t) => shown(t.text));

  it('krok 5: największa − najmniejsza = szerokość; szerokość / szerokość = ile razy węższy', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { formulas } = formulasAt('swiaty', seed);
      for (const f of formulas.slice(0, 2)) {
        const [a, b] = texts(f);
        expect(fixed(a - b, decimals(f.result.text)), `ziarno ${seed}: ${f.result.label}`).toBe(f.result.text);
      }
      const [w1, w2] = texts(formulas[2]);
      expect(fixed(w1 / w2, 1).replace(/,0$/, ''), `ziarno ${seed}: iloraz`).toBe(formulas[2].result.text);
      // te same liczby stoją w obu miejscach: wynik wzoru 1 i 2 to składniki wzoru 3
      expect(term(formulas[2], 0).text).toBe(formulas[0].result.text);
      expect(term(formulas[2], 1).text).toBe(formulas[1].result.text);
    }
  }, LESSON_TEST_TIMEOUT);

  it('krok 5: podpisy kresek lejka na scenie to te same liczby co we wzorach', () => {
    for (const seed of [DEFAULT, 4, 25]) {
      const { states, env } = runSteps(lesson, seed);
      const k = stepIndex('swiaty');
      const formulas = lesson.steps[k - 1].formulas!(states[k], env);
      const labels = lesson.view(states[k], env).actors.find((a) => a.id === 'wykres-podpisy');
      expect(labels?.kind).toBe('labels');
      if (labels?.kind !== 'labels') return;
      expect(labels.items.find((it) => it.key === 'lejek-100')?.text).toBe(formulas[0].result.text);
      expect(labels.items.find((it) => it.key === 'lejek-400')?.text).toBe(formulas[1].result.text);
    }
  });

  it('krok 3: najwięcej − najmniej = rozrzut; krok 4 i 2: licznik / mianownik = częstość', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const at = (id: string): LiveFormula[] => lesson.steps[stepIndex(id) - 1].formulas!(states[stepIndex(id)], env);
      const tens = at('dziesiatki');
      const [max, min] = texts(tens[0]);
      expect(shown(tens[0].result.text.split(' ')[0]), `ziarno ${seed}`).toBe(max - min);
      for (const f of [...at('dziesiec'), tens[1], ...at('duzo')]) {
        const [hits, n] = texts(f);
        expect(fixed(hits / n, decimals(f.result.text)), `ziarno ${seed}: ${f.result.label}`).toBe(f.result.text);
      }
    }
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica: (najwięcej − najmniej przycięć) / liczba wejść = szerokość lejka — także przy 30, 300 i 3 000 wejściach', () => {
    const demo = lesson.sandbox as Demo<{ chance: number; n: number; worlds: Uint8Array[] }>;
    for (let seed = 1; seed <= 50; seed++) {
      for (const n of [30, 300, 3000]) {
        for (const worlds of [2, 20]) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), n, worlds });
          const f = demo.formulas!(demo.init(env), env)[1];
          const [max, min, all] = texts(f);
          expect(fixed((max - min) / all, 3), `ziarno ${seed}, n = ${n}, światy ${worlds}`).toBe(f.result.text);
        }
      }
    }
  }, LESSON_TEST_TIMEOUT);

  it('pułapka „serie”: szerokość z seriami / szerokość bez serii = pokazany iloraz', () => {
    const demo = lesson.traps.find((t) => t.id === 'serie')!.demo as Demo<unknown>;
    for (let seed = 1; seed <= 50; seed++) {
      const env = makeEnv(seed, { bursty: true });
      const f = demo.formulas!(demo.init(env), env)[0];
      const [ser, ind] = texts(f);
      expect(fixed(ser / ind, 1).replace(/,0$/, ''), `ziarno ${seed}`).toBe(f.result.text);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pułapka „złudzenie gracza”: różnica to odejmowanie dwóch pokazanych częstości', () => {
    const demo = lesson.traps.find((t) => t.id === 'zludzenie-gracza')!.demo as Demo<unknown>;
    for (let seed = 1; seed <= 12; seed++) {
      for (const run of [1, 5, 8]) {
        const env = makeEnv(seed, { run });
        const readouts = demo.readouts!(demo.init(env), env);
        const after = shown(readout(readouts, /zaraz po serii/).text);
        const all = shown(readout(readouts, /wśród wszystkich/).text);
        const diff = readout(readouts, /różnica/).text;
        expect(fixed(Math.abs(after - all), 3), `ziarno ${seed}, seria ${run}`).toBe(diff.replace(/^[+−]/, ''));
      }
    }
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 2.1: zdania o „średnio” i „zwykle” — sprawdzone na wielu ziarnach', () => {
  it('lejek: iloraz szerokości przy 100 i 400 wejściach wynosi średnio około 2, choć pojedynczy bywa daleko', () => {
    const ratios: number[] = [];
    for (let seed = 1; seed <= 30; seed++) {
      const { formulas } = formulasAt('swiaty', seed);
      ratios.push(formulas[2].result.value);
    }
    const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    expect(mean).toBeGreaterThan(1.8);
    expect(mean).toBeLessThan(2.3);
    // dlatego teksty nie obiecują „trochę ponad 2, trochę poniżej”: w tych samych 30 przebiegach rozrzut jest duży
    expect(Math.max(...ratios) - Math.min(...ratios)).toBeGreaterThan(1);
  }, LESSON_TEST_TIMEOUT);

  it('teksty kroku 5 mówią „średnio około 2” i wskazują rachunek bez losowania — przy każdym ziarnie', () => {
    for (const seed of [DEFAULT, 1, 2, 7, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const k = stepIndex('swiaty');
      const why = richToPlain(resolveText(lesson.steps[k - 1].why, states[k], env));
      expect(why).toContain('średnio około 2 razy');
      expect(why).not.toContain('mniej więcej 2 razy');
      const note = richToPlain(lesson.steps[k - 1].formulas!(states[k], env)[2].note ?? '');
      expect(note).toContain('Pojedynczy iloraz potrafi wyjść daleko od 2');
      expect(note).not.toMatch(/trochę (ponad|poniżej)/);
    }
  });

  it('zadanie 3: najmniejsza liczba wejść wypada zwykle poniżej wyniku z rachunku (336) i zostaje w setkach', () => {
    const t = lesson.tasks.find((x) => x.id === '2.1-z3') as ManipulationTask;
    const demo = t.demo as Demo<{ n: number; worlds: Uint8Array[] }>;
    const answers: number[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const worlds = demo.init(makeEnv(seed, { n: 50 })).worlds;
      for (let n = 50; n <= 1000; n += 50) {
        if (worlds.filter((w) => 100 * ones(w, n) >= 25 * n && 100 * ones(w, n) <= 35 * n).length >= 19) {
          answers.push(n);
          break;
        }
      }
    }
    expect(answers).toHaveLength(60);
    const below = answers.filter((n) => n < 336).length;
    expect(below / answers.length).toBeGreaterThan(0.6);
    expect(Math.min(...answers)).toBeGreaterThanOrEqual(100);
    expect(Math.max(...answers)).toBeLessThan(1000);
    expect(richToPlain(t.explanation)).toContain('zostanie w setkach wejść');
    expect(richToPlain(t.hints[2])).toContain('wychodzi zwykle trochę niżej');
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 2.1: tytuły i opisy osi są budowane ze stałych, nie wpisane', () => {
  const axis = (spec: SceneSpec, id: string): AxisSpec => spec.actors.find((a) => a.id === id) as AxisSpec;
  const { states, env, views } = runSteps(lesson, DEFAULT);

  it('tytuły kroków podają te same liczby co treść kroków', () => {
    expect(lesson.steps.map((s) => s.title)).toEqual(['Jedno wejście', '10 wejść', '30 dziesiątek', `100, ${grouped(1000)}, ${grouped(10_000)} wejść`, '20 światów', 'Szansa bez losowania']);
    expect((states[2] as State).entries.length).toBe(10);
    expect((states[3] as State).entries.length / 10).toBe(30);
    expect((states[5] as State).worlds.length).toBe(20);
    expect(lesson.steps[stepIndex('swiaty') - 1].predict?.title).toBe('2 razy węższy lejek');
  });

  it('kroki z animacją mają zdanie na czas animacji (lead), które nie zdradza wyniku', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.lead, step.id).toBeDefined();
      const lead = richToPlain(resolveText(step.animate.lead!, states[k], env));
      expect(lead.length, step.id).toBeGreaterThan(20);
      // ani częstości, ani koloru wyniku — pokazuje je dopiero scena
      expect(lead, step.id).not.toMatch(/\d,\d|pomarańczow|niebiesk/);
    });
  });

  it('oś pionowa: zanim padnie słowo „częstość” (kroki 0–1) opis potoczny, potem „częstość przycięć”', () => {
    expect(axis(views[0], 'os-czestosci').title).toBe('część wejść z przycięciem');
    expect(axis(views[1], 'os-czestosci').title).toBe('część wejść z przycięciem');
    for (const k of [2, 3, 4, 5]) expect(axis(views[k], 'os-czestosci').title, `pozycja ${k}`).toBe('częstość przycięć');
    for (const v of views) expect(JSON.stringify(v)).not.toContain('odsetek przycięć');
    expect(lesson.steps[1].animate!.frame(states[1], states[2], 0.5, env).actors.find((a) => a.id === 'os-czestosci')).toMatchObject({ title: 'część wejść z przycięciem' });
  });

  it('oś pozioma: „każda kreska: N razy więcej” tylko wtedy, gdy kreski naprawdę idą w równych krotnościach', () => {
    const check = (a: AxisSpec, where: string): void => {
      const values = a.ticks.map((t) => shown(t.label!));
      expect(values.length, where).toBeGreaterThanOrEqual(2);
      const k = values[1] / values[0];
      const even = values.every((v, i) => i === 0 || Math.abs(v / values[i - 1] - k) < 1e-9);
      if (even) expect(a.title, where).toBe(`liczba wejść do tej pory (każda kreska: ${k} razy więcej)`);
      else expect(a.title, where).toBe('liczba wejść do tej pory (skala logarytmiczna)');
    };
    views.slice(0, 6).forEach((v, k) => check(axis(v, 'os-wejsc'), `pozycja ${k}`));
    expect(axis(views[4], 'os-wejsc').title).toContain('każda kreska: 10 razy więcej');
    // tekst kroku 4 mówi o osi to samo co jej tytuł
    expect(richToPlain(resolveText(lesson.steps[3].what, states[4], env))).toContain('każda kreska to 10 razy więcej wejść niż poprzednia');
    const t3 = lesson.tasks.find((x) => x.id === '2.1-z3') as ManipulationTask;
    const e3 = makeEnv(DEFAULT, defaultParams(t3.demo.params));
    check(axis(t3.demo.view(t3.demo.init(e3), e3), 'os-wejsc'), 'zadanie 3');
    expect(axis(t3.demo.view(t3.demo.init(e3), e3), 'os-wejsc').title).toContain('skala logarytmiczna');
    const serie = lesson.traps.find((x) => x.id === 'serie')!.demo!;
    const e4 = makeEnv(DEFAULT, defaultParams(serie.params));
    check(axis(serie.view(serie.init(e4), e4), 'os-wejsc'), 'pułapka „serie”');
  });

  it('wstęp piaskownicy i jej ostatni wzór mówią o tej samej krotności liczby wejść', () => {
    const demo = lesson.sandbox;
    const values = demo.params.find((p) => p.id === 'n')!.values!;
    const jump = values[2] / values[0];
    expect(richToPlain(demo.intro ?? '')).toContain(`gdy wejść jest ${jump} razy więcej`);
    const e = makeEnv(DEFAULT, defaultParams(demo.params));
    const fs = demo.formulas!(demo.init(e), e);
    const note = richToPlain(fs[fs.length - 1].note ?? '');
    expect(note).toContain(`pierwiastek z ${jump}, czyli około ${Math.sqrt(jump).toFixed(1).replace('.', ',')} raza`);
    expect(note).toContain('największy przy szansie 50%');
  });
});

describe('lekcja 2.1: słowo „próba” ma jedno znaczenie (zbiór obserwacji)', () => {
  const { states, env } = runSteps(lesson, DEFAULT);

  it('pierwsze użycie w krokach (krok 3) ma odnośnik do słownika i nazwę angielską', () => {
    const k = stepIndex('dziesiatki');
    const why = resolveText(lesson.steps[k - 1].why, states[k], env);
    expect(why).toContain('[[próba|próby]] (sample)');
    for (let i = 1; i < k; i++) {
      const before = resolveText(lesson.steps[i - 1].what, states[i], env) + resolveText(lesson.steps[i - 1].why, states[i], env);
      expect(before, `krok ${i}`).not.toMatch(/prób/);
    }
  });

  it('krok 4 definiuje szansę przez liczbę wejść, nie przez „powtarzanie próby”, i nie obiecuje nic o „każdej setce”', () => {
    const k = stepIndex('duzo');
    const why = richToPlain(resolveText(lesson.steps[k - 1].why, states[k], env));
    expect(why).toContain('szansa, fachowo prawdopodobieństwo (probability), to wartość, do której zmierza częstość, gdy wejść jest coraz więcej');
    expect(why).not.toMatch(/prób/);
    expect(why).not.toContain('na każde');
    expect(why).toContain('ani o jednej setce');
  });

  it('krok 2 nie utożsamia częstości ze skłonnością (szansą)', () => {
    const why = richToPlain(resolveText(lesson.steps[1].why, states[2], env));
    expect(why).not.toContain('Tą liczbą jest');
    expect(why).toContain('Częstość to to, co da się policzyć z danych');
  });

  it('słownik: hasła nie nazywają pojedynczego powtórzenia „próbą”', () => {
    for (const id of ['częstość', 'prawdopodobieństwo', 'prawo wielkich liczb', 'złudzenie gracza']) {
      expect(findTerm(id)!.definition, id).not.toMatch(/prób/);
    }
    expect(findTerm('próba')!.definition).toContain('Zbiór obserwacji');
  });
});
