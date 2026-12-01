/**
 * Lekcja 2.4 „Zawężanie świata” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson z lessonHarness).
 *   2. Surowe dane: tabela sesji to wynik generatora ze src/world dla (ziarno, strumień 0); liczby
 *      kontrolne z planu (100 / 900, 27 / 63, 600 / 300 / 120) i teza lekcji (70% awarii na mocnym,
 *      choć słaby psuje się wyraźnie częściej) — na wielu ziarnach.
 *   3. KAŻDA wartość we wzorach i odczytach przeliczona jeszcze raz wprost z surowych tablic stanu
 *      (filtrowanie zwykłych tablic, bez funkcji z src/lessons/2.4/model.ts): kroki, piaskownica,
 *      pułapki, sceny zadań.
 *   4. Pokazane składniki dają pokazany wynik (ziarna 1–50 i wiele ustawień suwaków).
 *   5. Zadania-manipulacje sprawdzone na WSZYSTKICH ustawieniach suwaków; zadanie 3 — istnienie rozwiązania.
 *   6. Animacje: klatka t = 0 to obraz przed krokiem, t = 1 — po kroku, bez skoku tuż za brzegami.
 *   7. Odnośniki [[…]] trafiają w słownik; pierwsze użycie terminu ma nazwę angielską.
 *   8. Układ podpisów: rzut na obszar sceny (684×631, 667×450, 624×470) — podpisy nie nachodzą na siebie
 *      i nie wychodzą poza kadr.
 *   9. Przebieg domyślny: kryterium wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict } from '../../src/engine/tasks';
import type {
  AxisSpec,
  BlockItem,
  CameraSpec,
  CaseStudyTask,
  ChoiceTask,
  Demo,
  FindErrorTask,
  FormulaTerm,
  LabelItem,
  LiveFormula,
  ManipulationTask,
  NumericTask,
  Params,
  Readout,
  SceneSpec,
  Task,
  Vec3,
} from '../../src/engine/types';
import lesson, { PREDICT_REVERSE, type State } from '../../src/lessons/2.4/lesson';
import { Rng } from '../../src/stats/rng';
import { DEFAULT_SESSIONS, generateSessions } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const shown = (text: string): number => parseNumber(text)!;
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;
/** Liczba z przecinkiem, do 3 miejsc, bez zbędnych zer (tak, jak pokazuje lekcja). */
const p3 = (x: number): string => String(Number((Math.round(x * 1000 * (1 + Number.EPSILON)) / 1000).toFixed(3))).replace('.', ',');
/** Liczba całkowita z wąską spacją nierozdzielającą między tysiącami. */
const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

interface RawWorld {
  hardware: ArrayLike<number>;
  crash: ArrayLike<number>;
  gallery: ArrayLike<number>;
  workshop: ArrayLike<number>;
  task: ArrayLike<number>;
  arena: ArrayLike<number>;
  returned: ArrayLike<number>;
}

/** Zliczenia przez filtrowanie zwykłych tablic. */
function tally(w: RawWorld) {
  const idx = Array.from({ length: w.hardware.length }, (_, i) => i);
  const weak = idx.filter((i) => w.hardware[i] === 0);
  const strong = idx.filter((i) => w.hardware[i] === 2);
  const crash = idx.filter((i) => w.crash[i] === 1);
  return {
    n: idx.length,
    weak: weak.length,
    strong: strong.length,
    crash: crash.length,
    crashWeak: weak.filter((i) => w.crash[i] === 1).length,
    crashStrong: strong.filter((i) => w.crash[i] === 1).length,
    union: idx.filter((i) => w.crash[i] === 1 || w.hardware[i] === 0).length,
    gallery: idx.filter((i) => w.gallery[i] === 1).length,
    workshop: idx.filter((i) => w.workshop[i] === 1).length,
    task: idx.filter((i) => w.task[i] === 1).length,
    arena: idx.filter((i) => w.arena[i] === 1).length,
    returned: idx.filter((i) => w.returned[i] === 1).length,
    arenaReturned: idx.filter((i) => w.arena[i] === 1 && w.returned[i] === 1).length,
  };
}

function terms(f: LiveFormula): FormulaTerm[] {
  return f.expr.filter((t): t is FormulaTerm => typeof t !== 'string');
}

function stepIndex(id: string): number {
  return lesson.steps.findIndex((s) => s.id === id) + 1;
}

function formulasAt(id: string, seed: number): { state: State; formulas: LiveFormula[] } {
  const { states, env } = runSteps(lesson, seed);
  const k = stepIndex(id);
  return { state: states[k] as State, formulas: lesson.steps[k - 1].formulas?.(states[k], env) ?? [] };
}

/** Wynik wyrażenia policzony z POKAZANYCH liczb (tekstów składników). */
function evalShown(f: LiveFormula): number {
  const src = f.expr
    .map((t) => {
      if (typeof t !== 'string') return `(${shown(t.text)})`;
      if (t === '×') return '*';
      if (t === '−') return '-';
      if (/^[()+/]$/.test(t)) return t;
      const v = parseNumber(t);
      if (v === null) throw new Error(`nieznany znak we wzorze: ${t}`);
      return `(${v})`;
    })
    .join(' ');
  return Function(`return ${src};`)() as number;
}

/** Pokazany wynik zgadza się z rachunkiem na pokazanych składnikach (do pół ostatniego miejsca). */
function expectShownConsistent(f: LiveFormula, where: string): void {
  const value = evalShown(f);
  const unit = 10 ** -decimals(f.result.text);
  expect(Math.abs(value - shown(f.result.text)), `${where}: ${f.result.label} — ${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}, a rachunek daje ${value}`).toBeLessThanOrEqual(unit / 2 + 1e-9);
}

function readout(list: Readout[], label: RegExp): Readout {
  const r = list.find((x) => label.test(x.label));
  expect(r, `brak odczytu ${String(label)}`).toBeDefined();
  return r!;
}

/** Wszystkie teksty (RichText), jakie pokazuje lekcja przy danym ziarnie. */
function allTexts(seed: number): string[] {
  const { states, env } = runSteps(lesson, seed);
  const out: string[] = [resolveText(lesson.question, states[0], env)];
  lesson.steps.forEach((step, k) => {
    out.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
    for (const f of step.formulas?.(states[k + 1], env) ?? []) if (f.note) out.push(f.note);
    if (step.predict) out.push(step.predict.prompt, ...step.predict.hints, step.predict.explanation);
    if (step.animate?.lead) out.push(resolveText(step.animate.lead, states[k], env));
  });
  const demos: Array<Demo<unknown>> = [lesson.sandbox, ...lesson.traps.flatMap((t) => (t.demo ? [t.demo] : []))];
  for (const t of lesson.traps) out.push(t.claim, t.body, t.watch ?? '');
  const visit = (t: Task): void => {
    out.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'studium') {
      out.push(t.intro);
      t.stages.forEach(visit);
    }
    if (t.kind === 'manipulacja') demos.push(t.demo);
    if (t.kind === 'wybor') for (const o of t.options) out.push(o.text, o.why);
    if (t.kind === 'znajdz-blad') {
      out.push(t.context ?? '', t.correctReasoning);
      for (const s of t.segments) out.push(s.why);
    }
  };
  lesson.tasks.forEach(visit);
  for (const d of demos) {
    out.push(d.intro ?? '');
    const e = makeEnv(seed, defaultParams(d.params));
    for (const f of d.formulas?.(d.init(e), e) ?? []) if (f.note) out.push(f.note);
  }
  for (const w of lesson.sheet.words) out.push(w.note ?? '');
  for (const s of [...lesson.sheet.python, ...lesson.sheet.sql, ...lesson.sheet.csharp!]) out.push(s.note ?? '');
  return out.filter((t) => t !== '');
}

// ───────────────────────────── surowe dane i liczby kontrolne ─────────────────────────────

describe('lekcja 2.4: surowe dane stanu i liczby kontrolne z planu', () => {
  for (const seed of [...SEEDS, 7, 99]) {
    it(`ziarno ${seed}: tabela sesji to generator ze src/world (strumień 0), ta sama w każdym kroku`, () => {
      const { states } = runSteps(lesson, seed);
      const ref = generateSessions(DEFAULT_SESSIONS, new Rng(seed, 0));
      for (const s of states as State[]) {
        for (const key of ['hardware', 'crash', 'gallery', 'workshop', 'task', 'arena', 'returned'] as const) {
          expect(Array.from(s.world[key]), key).toEqual(Array.from(ref[key]));
        }
      }
      expect((states as State[]).map((s) => s.phase)).toEqual(['pytanie', 'swiat', 'i', 'lub', 'nie', 'warunek', 'odwrotnie', 'odpowiedz', 'niezaleznosc', 'lejek']);
    });

    it(`ziarno ${seed}: 1000 sesji, 100 słabych / 900 mocnych, awarie 27 / 63, lejek 600 / 300 / 120 zagnieżdżony`, () => {
      const s = runSteps(lesson, seed).states[0] as State;
      const c = tally(s.world);
      expect([c.n, c.weak, c.strong, c.crashWeak, c.crashStrong]).toEqual([1000, 100, 900, 27, 63]);
      expect([c.gallery, c.workshop, c.task]).toEqual([600, 300, 120]);
      for (let i = 0; i < c.n; i++) {
        if (s.world.workshop[i]) expect(s.world.gallery[i], `sesja ${i}: Warsztat bez Galerii`).toBe(1);
        if (s.world.task[i]) expect(s.world.workshop[i], `sesja ${i}: zadanie bez Warsztatu`).toBe(1);
      }
      expect([c.arena, c.returned, c.arenaReturned]).toEqual([600, 250, 150]);
    });
  }

  it('teza lekcji: 70% awarii jest na mocnym sprzęcie, choć słaby psuje się wyraźnie częściej (ziarna 1–40)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const c = tally((runSteps(lesson, seed).states[0] as State).world);
      expect(c.crashStrong / c.crash, `ziarno ${seed}`).toBeCloseTo(0.7, 12);
      expect(c.crashWeak / c.weak / (c.crashStrong / c.strong), `ziarno ${seed}`).toBeGreaterThan(3.5);
    }
  }, LESSON_TEST_TIMEOUT);

  it('inne ziarno → inne sesje mają awarię (losowe jest tylko „które”)', () => {
    const a = (runSteps(lesson, 1).states[0] as State).world.crash;
    const b = (runSteps(lesson, 2).states[0] as State).world.crash;
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });

  it('pytanie lekcji podaje 70% z danych', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('70% awarii zgłaszają sesje na mocnym sprzęcie');
  });

  it('wszystkie teksty lekcji są takie same przy każdym ziarnie (liczby w trybie dokładnym nie zależą od losowania)', () => {
    const ref = allTexts(DEFAULT);
    for (const seed of [1, 2, 3, 50, 12345]) expect(allTexts(seed), `ziarno ${seed}`).toEqual(ref);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── wzory kroków ─────────────────────────────

describe('lekcja 2.4: wzory kroków przeliczone niezależnie z surowych danych', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: kroki 1–4 (cały świat, i, lub, nie)`, () => {
      const c = tally(formulasAt('swiat', seed).state.world);
      const f1 = formulasAt('swiat', seed).formulas;
      expect(f1).toHaveLength(1);
      expect(terms(f1[0]).map((t) => t.value)).toEqual([c.crash, c.n]);
      expect(f1[0].result.value).toBeCloseTo(c.crash / c.n, 12);
      expect(f1[0].result.text).toBe(p3(c.crash / c.n));
      expect(terms(f1[0]).map((t) => t.tag)).toEqual(['awaria', 'wszystkie']);

      const f2 = formulasAt('i', seed).formulas;
      expect(terms(f2[0]).map((t) => t.value)).toEqual([c.crashWeak, c.n]);
      expect(f2[0].result.text).toBe('0,027');
      expect(terms(f2[0])[0].tag).toBe('awaria-slaby');

      const f3 = formulasAt('lub', seed).formulas;
      expect(f3).toHaveLength(2);
      expect(terms(f3[0]).map((t) => t.value)).toEqual([c.crash / c.n, c.weak / c.n, c.crashWeak / c.n]);
      expect(f3[0].expr.filter((t) => typeof t === 'string')).toEqual(['+', '−']);
      expect(f3[0].result.value).toBeCloseTo(c.union / c.n, 12);
      expect(f3[0].result.text).toBe('0,163');
      expect(terms(f3[1]).map((t) => t.value)).toEqual([c.union, c.n]);
      expect(f3[1].result.text).toBe(f3[0].result.text);
      expect(richToPlain(f3[1].note!)).toContain(`(90 + 100) / ${grouped(1000)} = 0,19 — o 27 sesji za dużo`);

      const f4 = formulasAt('nie', seed).formulas;
      expect(f4[0].expr[0]).toBe('1');
      expect(f4[0].result.value).toBeCloseTo(1 - c.crash / c.n, 12);
      expect(f4[0].result.text).toBe('0,91');
      expect(terms(f4[1]).map((t) => t.value)).toEqual([c.n - c.crash, c.n]);
    });

    it(`ziarno ${seed}: kroki 5–6 — ten sam licznik, inny mianownik`, () => {
      const c = tally(formulasAt('warunek', seed).state.world);
      const f5 = formulasAt('warunek', seed).formulas;
      expect(f5).toHaveLength(1);
      expect(terms(f5[0]).map((t) => t.value)).toEqual([c.crashWeak, c.weak]);
      expect(terms(f5[0]).map((t) => t.tag)).toEqual(['awaria-slaby', 'slaby']);
      expect(f5[0].result.text).toBe('0,27');
      const f6 = formulasAt('odwrotnie', seed).formulas;
      expect(terms(f6[0]).map((t) => t.value)).toEqual([c.crashWeak, c.crash]);
      expect(terms(f6[0]).map((t) => t.tag)).toEqual(['awaria-slaby', 'awaria']);
      expect(f6[0].result.text).toBe('0,3');
      expect(terms(f6[1]).map((t) => t.value)).toEqual([c.crashWeak, c.weak]);
    });

    it(`ziarno ${seed}: krok 7 — 63 / 90, pola prostokątów i „3,9 raza”`, () => {
      const c = tally(formulasAt('odpowiedz', seed).state.world);
      const f = formulasAt('odpowiedz', seed).formulas;
      expect(f).toHaveLength(4);
      expect(terms(f[0]).map((t) => t.value)).toEqual([c.crashStrong, c.crash]);
      expect(f[0].result.text).toBe('0,7');
      expect(terms(f[1]).map((t) => t.text)).toEqual(['0,1', '0,27']);
      expect(f[1].result.text).toBe('0,027');
      expect(terms(f[2]).map((t) => t.text)).toEqual(['0,9', '0,07']);
      expect(f[2].result.text).toBe('0,063');
      expect(terms(f[3]).map((t) => t.text)).toEqual(['0,27', '0,07']);
      expect(f[3].result.text).toBe('3,9');
      expect(f[3].result.value).toBeCloseTo(c.crashWeak / c.weak / (c.crashStrong / c.strong), 12);
    });

    it(`ziarno ${seed}: krok 8 — iloczyn 0,009 kontra 0,027 w danych`, () => {
      const c = tally(formulasAt('niezaleznosc', seed).state.world);
      const f = formulasAt('niezaleznosc', seed).formulas;
      expect(terms(f[0]).map((t) => t.value)).toEqual([c.crash / c.n, c.weak / c.n]);
      expect(f[0].result.text).toBe('0,009');
      expect(terms(f[1]).map((t) => t.value)).toEqual([c.crashWeak, c.n]);
      expect(f[2].result.text).toBe('3');
    });

    it(`ziarno ${seed}: krok 9 — lejek 0,6 × 0,5 × 0,4 = 0,12 i sprawdzenie na klockach`, () => {
      const c = tally(formulasAt('lejek', seed).state.world);
      const f = formulasAt('lejek', seed).formulas;
      expect(f).toHaveLength(4);
      expect(terms(f[0]).map((t) => t.value)).toEqual([c.gallery, c.n]);
      expect(terms(f[1]).map((t) => t.value)).toEqual([c.workshop, c.gallery]);
      expect(terms(f[2]).map((t) => t.value)).toEqual([c.task, c.workshop]);
      expect(f.slice(0, 3).map((x) => x.result.text)).toEqual(['0,6', '0,5', '0,4']);
      expect(terms(f[3]).map((t) => t.text)).toEqual(['0,6', '0,5', '0,4']);
      expect(f[3].result.text).toBe('0,12');
      expect(f[3].result.value).toBeCloseTo(c.task / c.n, 12);
      expect(richToPlain(f[3].note!)).toContain(`120 / ${grouped(1000)} = 0,12`);
    });
  }

  it('pokazane składniki dają pokazany wynik we wszystkich wzorach kroków (ziarna 1–50)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        for (const f of step.formulas?.(states[k + 1], env) ?? []) expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
      });
    }
  }, LESSON_TEST_TIMEOUT);
});

/** Etykiety logiczne obecne na obrazie (klocki, płaszczyzny, linie, podpisy, komórki paneli). */
function sceneTags(spec: SceneSpec): Set<string> {
  const out = new Set<string>();
  const add = (tags?: string[]): void => tags?.forEach((t) => out.add(t));
  for (const a of spec.actors) {
    if (a.kind === 'blocks') a.items.forEach((it) => add(it.tags));
    if (a.kind === 'labels') a.items.forEach((it) => add(it.tags));
    if (a.kind === 'lines') a.series.forEach((it) => add(it.tags));
    if (a.kind === 'plane') add(a.tags);
  }
  return out;
}

describe('lekcja 2.4: składniki wzorów są powiązane z obiektami sceny', () => {
  it('kroki, piaskownica, pułapki i zadania: każda etykieta składnika i wyniku ma swoje obiekty na obrazie', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const missing: string[] = [];
    const check = (formulas: LiveFormula[], spec: SceneSpec, where: string): void => {
      const tags = sceneTags(spec);
      for (const f of formulas) for (const t of [f.result, ...terms(f)]) if (t.tag && !tags.has(t.tag)) missing.push(`${where}: „${t.label}” → ${t.tag}`);
    };
    lesson.steps.forEach((step, k) => check(step.formulas?.(states[k + 1], env) ?? [], lesson.view(states[k + 1], env), `krok ${step.id}`));
    const demos: Array<[string, Demo<unknown>]> = [
      ['piaskownica', lesson.sandbox],
      ...lesson.traps.map((t): [string, Demo<unknown>] => [t.id, t.demo!]),
      ...lesson.tasks.filter((t): t is ManipulationTask => t.kind === 'manipulacja').map((t): [string, Demo<unknown>] => [t.id, t.demo]),
    ];
    for (const [where, d] of demos) {
      const e = makeEnv(DEFAULT, defaultParams(d.params));
      const s = d.init(e);
      check(d.formulas?.(s, e) ?? [], d.view(s, e), where);
    }
    expect(missing).toEqual([]);
  });
});

// ───────────────────────────── teksty kroków ─────────────────────────────

describe('lekcja 2.4: teksty kroków mówią prawdę o danych', () => {
  const { states, env } = runSteps(lesson, DEFAULT);
  const text = (id: string, field: 'what' | 'why'): string => richToPlain(resolveText(lesson.steps[stepIndex(id) - 1][field], states[stepIndex(id)], env));

  it('krok 1: liczby awarii w obu grupach; krok 3: suma minus część wspólna', () => {
    expect(text('swiat', 'what')).toContain(`Awarię miało 90 z ${grouped(1000)} sesji: 27 na słabym sprzęcie i 63 na mocnym.`);
    expect(text('lub', 'why')).toContain('90 + 100 − 27 = 163');
  });

  it('krok 5: mianownik zmienia się z 1 000 na 100, wynik 10 razy większy', () => {
    expect(text('warunek', 'why')).toContain(`${grouped(1000)} → 100`);
    expect(text('warunek', 'why')).toContain('10 razy większy: 0,027 zamienia się w 0,27');
  });

  it('krok 6: dwie liczby i przepaść dla mocnego sprzętu (0,07 kontra 0,7)', () => {
    const why = text('odwrotnie', 'why');
    expect(why).toContain('Wychodzą dwie różne liczby: 0,27 i 0,3.');
    expect(why).toContain('63 / 900 = 0,07');
    expect(why).toContain('63 / 90 = 0,7');
  });

  it('krok 7: odpowiedź — 70% awarii, bo 90% sesji; słaby 3,9 raza częściej', () => {
    const why = text('odpowiedz', 'why');
    expect(why).toContain('Odpowiedź na pytanie lekcji: z tej liczby to nie wynika. Mocny sprzęt zbiera 70% awarii, bo aż 90% wszystkich sesji działa na mocnym sprzęcie.');
    // porównanie 70% z 90%: mocny zbiera mniej awarii, niż wynosi jego udział w sesjach
    expect(why).toContain('Gdyby sprzęt nie miał znaczenia, mocny zbierałby 90% awarii — zbiera mniej, więc psuje się rzadziej niż przeciętna sesja.');
    expect(why).toContain('słaby sprzęt psuje się 3,9 raza częściej');
    expect(why).toContain('0,9 × 0,07 = 0,063');
    expect(why).toContain('niski (7% wysokości kwadratu), ale bardzo szeroki (90% szerokości)');
    expect(why).toContain('wyższy (27% wysokości), ale wąski (10% szerokości)');
  });

  it('jeden termin, jedno znaczenie: wysokość pomarańczowego to „szansa awarii w grupie”, nigdy „udział awarii”', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const pieces: string[] = [...allTexts(DEFAULT)];
    const scenes: SceneSpec[] = states.map((s) => lesson.view(s, env));
    for (const d of [lesson.sandbox, ...lesson.tasks.flatMap((t) => (t.kind === 'manipulacja' ? [t.demo as Demo<unknown>] : []))]) {
      for (const zapis of ['3d', 'kwadrat', 'tabela', 'drzewo']) {
        const e = makeEnv(DEFAULT, { ...defaultParams(d.params), zapis });
        scenes.push(d.view(d.init(e), e));
      }
    }
    for (const t of lesson.tasks) pieces.push(t.prompt);
    for (const sc of scenes) {
      pieces.push(sc.caption ?? '');
      for (const a of sc.actors) if (a.kind === 'axis') pieces.push(a.title ?? '');
    }
    for (const p of pieces) expect(p).not.toMatch(/udział(u)? awarii|udział w awariach/);
    const top = scenes[stepIndex('odpowiedz')];
    expect(top.actors.some((a) => a.kind === 'axis' && a.title === 'szansa awarii w grupie')).toBe(true);
  });

  it('po przejściu w przeglądarce: interpunkcja, brak zdradzania wyniku etapu 2, ostrożny werdykt, podpisy lejka', () => {
    // znak równości i dwukropek przed liczbą zawsze ze spacją („= 0,1”, „250: 150”)
    for (const t of allTexts(DEFAULT).map(richToPlain)) {
      expect(t, t.slice(0, 120)).not.toMatch(/=\d/);
      expect(t, t.slice(0, 120)).not.toMatch(/\d:\d/);
    }
    const z1 = lesson.tasks.find((t) => t.id === '2.4-z1') as CaseStudyTask;
    const a = z1.stages[0] as NumericTask;
    const b = z1.stages[1] as NumericTask;
    // wyjaśnienie etapu 1 (widoczne przed etapem 2) nie podaje wyniku etapu 2
    expect(richToPlain(a.explanation)).not.toContain(b.answerText.split(' ')[0]);
    expect(richToPlain(a.explanation)).toContain('policzysz w następnym etapie');
    // równe szanse powrotu w danych to brak zależności, nie dowód braku wpływu Areny (o przyczynie mówi s4)
    const z4 = lesson.tasks.find((t) => t.id === '2.4-z4') as FindErrorTask;
    const s3 = richToPlain(z4.segments.find((s) => s.id === 's3')!.why);
    expect(s3).not.toContain('Arena nic nie zmienia');
    // animowane kroki mają własne zdanie na czas animacji, bez liczb (liczby pokaże scena)
    for (const step of lesson.steps) {
      if (!step.animate) continue;
      expect(step.animate.lead, step.id).toBeTypeOf('string');
      expect(step.animate.lead as string, step.id).not.toMatch(/\d/);
    }
    // podpis prostokąta „Warsztat bez zadania” w lejku (krok 9, pułapka 3) mieści się w swoim prostokącie
    const { states, env } = runSteps(lesson, DEFAULT);
    const funnel = lesson.view(states[stepIndex('lejek')], env);
    const t3 = lesson.traps[2].demo as Demo<unknown>;
    const e3 = makeEnv(DEFAULT, { widzimy: 'warsztat' });
    for (const sc of [funnel, t3.view(t3.init(e3), e3)]) {
      const labels = sc.actors.flatMap((x) => (x.kind === 'labels' ? x.items : []));
      expect(labels.find((l) => l.key === 'warsztat')?.text).toBe('bez zadania: 180');
    }
    // zadanie 3: obie części słupka awarii z tą samą liczbą miejsc, sumują się do 100%
    const z3 = (lesson.tasks.find((t) => t.id === '2.4-z3') as ManipulationTask).demo as Demo<unknown>;
    const e = makeEnv(DEFAULT, { slaby: 0.04, awariaSlaby: 0.83, awariaMocny: 0.13 });
    const bar = z3.view(z3.init(e), e).actors.flatMap((x) => (x.kind === 'labels' ? x.items : []));
    expect(bar.find((l) => l.key === 'slupek-slaby')?.text).toBe('na słabym: 21,01%');
    expect(bar.find((l) => l.key === 'slupek-mocny')?.text).toBe('na mocnym: 78,99%');
  });

  it('litery A i B: w tekście głównym tylko z objaśnieniem, wzory „i” na konkretnych zdarzeniach', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const stepTexts = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env) + '\n' + resolveText(s.why, states[k + 1], env)));
    const p = lesson.steps[stepIndex('odwrotnie') - 1].predict!;
    const others = [...stepTexts, richToPlain(p.prompt), ...p.hints.map(richToPlain), richToPlain(p.explanation), ...lesson.traps.flatMap((t) => [richToPlain(t.claim), richToPlain(t.body)])];
    // litera-zdarzenie (nie spójnik „A” na początku zdania): „szansa A”, „(A i B)”, „B pod warunkiem”
    const withLetters = others.filter((t) => /szansa \(?[AB]\b|\b[AB] i [AB]\b|\b[AB] pod warunkiem|pod warunkiem [AB]\b/.test(t));
    expect(withLetters, withLetters.join('\n---\n')).toHaveLength(1);
    expect(withLetters[0]).toContain('(A i B to dowolne dwie cechy sesji, tu na przykład A — awaria, B — słaby sprzęt)');
    expect(text('niezaleznosc', 'why')).toContain('szansa (awaria i słaby sprzęt) = szansa awarii × szansa słabego sprzętu');
    expect(lesson.sheet.words[0].name).toBe('A, B, C we wzorach');
  });

  it('krok 8: iloczyn daje 9 sesji zamiast 27 — 3 razy więcej', () => {
    const why = text('niezaleznosc', 'why');
    expect(why).toContain('0,09 × 0,1 = 0,009, czyli 9 sesji z awarią na słabym sprzęcie');
    expect(why).toContain('3 razy więcej');
  });

  it('predykcja kroku 6: prawda to „większa”, ocena i komentarz policzone ze stanu po kroku', () => {
    const k = stepIndex('odwrotnie');
    const p = lesson.steps[k - 1].predict!;
    expect(p.id).toBe(PREDICT_REVERSE);
    for (const seed of SEEDS) {
      const r = runSteps(lesson, seed);
      const good = gradePredict(p, 'wieksza', r.states[k], r.env);
      expect(good.verdictKind).toBe('trafione');
      expect(good.truthText).toBe('większa: 0,3 zamiast 0,27');
      for (const wrong of ['taka-sama', 'mniejsza']) {
        const bad = gradePredict(p, wrong, r.states[k], r.env);
        expect(bad.verdictKind).toBe('daleko');
        expect(richToPlain(bad.details[0])).toContain('27 / 90 = 0,3');
      }
    }
    expect(richToPlain(p.hints[2])).toContain('27 / 90 = 0,3, a 27 / 100 = 0,27');
  });
});

// ───────────────────────────── animacje ─────────────────────────────

function blocksOf(spec: SceneSpec): Map<string | number, BlockItem> {
  const out = new Map<string | number, BlockItem>();
  for (const a of spec.actors) if (a.kind === 'blocks' && a.id === 'sesje') for (const it of a.items) out.set(it.key, it);
  return out;
}

function maxShift(a: SceneSpec, b: SceneSpec): number {
  const A = blocksOf(a);
  const B = blocksOf(b);
  expect([...A.keys()].sort()).toEqual([...B.keys()].sort());
  let m = 0;
  for (const [k, x] of A) {
    const y = B.get(k)!;
    const sx = x.size as Vec3;
    const sy = y.size as Vec3;
    for (let d = 0; d < 3; d++) m = Math.max(m, Math.abs(x.pos[d] - y.pos[d]), Math.abs(sx[d] - sy[d]));
    m = Math.max(m, Math.abs((x.opacity ?? 1) - (y.opacity ?? 1)));
  }
  return m;
}

describe('lekcja 2.4: animacje kroków', () => {
  it('t = 0 daje obraz przed krokiem, t = 1 — po kroku; tuż za brzegami klocki nie skaczą', () => {
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        const prev = states[k];
        const next = states[k + 1];
        expect(step.animate.frame(prev, next, 0, env), `${step.id}: t = 0`).toEqual(lesson.view(prev, env));
        expect(step.animate.frame(prev, next, 1, env), `${step.id}: t = 1`).toEqual(lesson.view(next, env));
        expect(maxShift(step.animate.frame(prev, next, 1e-4, env), lesson.view(prev, env)), `${step.id}: tuż po starcie`).toBeLessThan(0.02);
        expect(maxShift(step.animate.frame(prev, next, 1 - 1e-4, env), lesson.view(next, env)), `${step.id}: tuż przed końcem`).toBeLessThan(0.02);
      });
    }
  }, LESSON_TEST_TIMEOUT);

  it('kroki 5 i 6 mają animację zapadania; licznik świata maleje z 1 000 do 100 i z 1 000 do 90', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const worldText = (spec: SceneSpec): string => {
      for (const a of spec.actors) if (a.kind === 'labels') for (const l of a.items) if (l.key === 'swiat') return l.text;
      return '';
    };
    const count = (spec: SceneSpec): number => Number(/(\d[\d ]*) sesj/.exec(worldText(spec))![1].replace(/ /g, ''));
    for (const [id, end] of [
      ['warunek', 100],
      ['odwrotnie', 90],
    ] as const) {
      const k = stepIndex(id);
      const step = lesson.steps[k - 1];
      expect(step.animate, id).toBeDefined();
      const counts = Array.from({ length: 41 }, (_, i) => count(step.animate!.frame(states[k - 1], states[k], i / 40, env)));
      expect(counts[counts.length - 1], id).toBe(end);
      // w trakcie zapadania licznik nigdy nie rośnie (w kroku 6 najpierw wraca do 1 000, potem maleje)
      const from = id === 'odwrotnie' ? counts.indexOf(1000) : 0;
      expect(from, id).toBeGreaterThanOrEqual(0);
      for (let i = from + 1; i < counts.length; i++) expect(counts[i], `${id}, klatka ${i}`).toBeLessThanOrEqual(counts[i - 1]);
      // pod podłogą lądują dokładnie klocki spoza zawężonego świata
      const after = blocksOf(lesson.view(states[k], env));
      const s = states[k] as State;
      for (let i = 0; i < s.world.hardware.length; i++) {
        const keep = id === 'warunek' ? s.world.hardware[i] === 0 : s.world.crash[i] === 1;
        const b = after.get(`s${i}`)!;
        expect(b.pos[1] + (b.size as Vec3)[1] / 2 <= 0, `${id}, sesja ${i}`).toBe(!keep);
      }
    }
  });

  it('krok 7 przenosi kamerę nad podłogę; z góry klocki tworzą kwadrat 12 × 12, pasy mają szerokości 0,1 i 0,9', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const v = lesson.view(states[stepIndex('odpowiedz')], env);
    expect(v.camera.position[0]).toBeCloseTo(v.camera.target[0], 9);
    expect(v.camera.position[2]).toBeCloseTo(v.camera.target[2], 9);
    const planes = v.actors.filter((a) => a.kind === 'plane' && (a.id === 'pole-slaby' || a.id === 'pole-mocny'));
    const sizes = planes.map((p) => (p.kind === 'plane' ? p.size : [0, 0]));
    expect(sizes[0][0]).toBeCloseTo(0.1 * 12, 9);
    expect(sizes[0][1]).toBeCloseTo(0.27 * 12, 9);
    expect(sizes[1][0]).toBeCloseTo(0.9 * 12, 9);
    expect(sizes[1][1]).toBeCloseTo(0.07 * 12, 9);
    // pole prostokąta / pole kwadratu = szansa „i”
    expect((sizes[0][0] * sizes[0][1]) / 144).toBeCloseTo(0.027, 12);
    expect((sizes[1][0] * sizes[1][1]) / 144).toBeCloseTo(0.063, 12);
    // klocki płaskie i w kwadracie
    for (const b of blocksOf(v).values()) {
      expect(Math.abs(b.pos[0])).toBeLessThan(6);
      expect(Math.abs(b.pos[2])).toBeLessThan(6);
      expect((b.size as Vec3)[1]).toBeLessThan(0.1);
    }
  });

  it('krok 9: zadanie = lewy prostokąt Warsztatu; każdy klocek stoi w prostokącie swojego etapu', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[stepIndex('lejek')] as State;
    const v = lesson.view(s, env);
    const blocks = blocksOf(v);
    for (let i = 0; i < s.world.hardware.length; i++) {
      const b = blocks.get(`s${i}`)!;
      const [x, , z] = b.pos;
      const inGalleryStrip = x < -6 + 0.6 * 12;
      const inWorkshopRows = z > 6 - 0.5 * 12;
      const inTaskCols = x < -6 + 0.24 * 12;
      expect(inGalleryStrip, `sesja ${i}`).toBe(s.world.gallery[i] === 1);
      if (s.world.gallery[i]) expect(inWorkshopRows, `sesja ${i}`).toBe(s.world.workshop[i] === 1);
      if (s.world.workshop[i]) expect(inTaskCols, `sesja ${i}`).toBe(s.world.task[i] === 1);
    }
  });

  it('krok 9: „ukończyła zadanie” / „nie ukończyła” to pomarańczowy / niebieski (nie fiolet obok niebieskiego)', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[stepIndex('lejek')] as State;
    const blocks = blocksOf(lesson.view(s, env));
    for (let i = 0; i < s.world.hardware.length; i++) {
      if (!s.world.workshop[i]) continue;
      expect(blocks.get(`s${i}`)!.color, `sesja ${i}`).toBe(s.world.task[i] ? 'orange' : 'blue');
    }
  });
});

// ───────────────────────────── piaskownica ─────────────────────────────

type Sandbox = { weakShare: number; crashWeak: number; crashStrong: number; record: string; world: RawWorld };

describe('lekcja 2.4: piaskownica', () => {
  const demo = lesson.sandbox as Demo<Sandbox>;
  const settings: Params[] = [];
  for (const slaby of [0.1, 0.3, 0.5, 0.9]) for (const awariaSlaby of [0, 0.27, 0.33, 1]) for (const awariaMocny of [0, 0.07, 0.29, 1]) settings.push({ slaby, awariaSlaby, awariaMocny });

  it('liczby sesji są całkowite i równe udział × szansa (suwaki co 10 i co 1 punkt) — cała siatka bez losowania', () => {
    for (let j = 1; j <= 9; j++) {
      const W = 100 * j;
      for (let k = 0; k <= 100; k++) expect(Number.isInteger((W * k) / 100), `${W} × ${k}%`).toBe(true);
    }
  });

  it('wzory i odczyty przeliczone z surowej tabeli; tabela 2×2 i drzewo pokazują te same liczby', () => {
    for (const seed of [DEFAULT, 5]) {
      for (const p of settings) {
        for (const zapis of ['3d', 'kwadrat', 'tabela', 'drzewo']) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), ...p, zapis });
          const s = demo.init(env);
          const c = tally(s.world);
          const at = `ziarno ${seed}, ${JSON.stringify(p)}, ${zapis}`;
          expect(c.weak, at).toBe(Math.round(1000 * (p.slaby as number)));
          expect(c.crashWeak, at).toBe(Math.round(c.weak * (p.awariaSlaby as number)));
          expect(c.crashStrong, at).toBe(Math.round(c.strong * (p.awariaMocny as number)));
          const f = demo.formulas!(s, env);
          expect(terms(f[0]).map((t) => t.value), at).toEqual([c.crashWeak, c.weak]);
          expect(terms(f[1]).map((t) => t.value), at).toEqual([c.crashStrong, c.strong]);
          if (c.crash > 0) expect(terms(f[2]).map((t) => t.value), at).toEqual([c.crashStrong, c.crash]);
          else expect(f.some((x) => /pod warunkiem awarii/.test(x.result.label)), at).toBe(false);
          const last = f[f.length - 1];
          expect(last.result.value, at).toBeCloseTo((c.crash / 1000) * (c.weak / 1000), 12);
          const indep = c.crashWeak * c.strong === c.crashStrong * c.weak;
          expect(richToPlain(last.note!), at).toContain(indep ? 'Te same liczby' : 'Inne liczby');
          for (const x of f) expectShownConsistent(x, at);
          const r = demo.readouts!(s, env);
          expect(readout(r, /niezależne/).text.startsWith(indep ? 'tak' : 'nie'), at).toBe(true);
          if (c.crash > 0) expect(readout(r, /część awarii/).value, at).toBeCloseTo(c.crashStrong / c.crash, 12);
          const v = demo.view(s, env);
          if (zapis === 'tabela') {
            const t = v.overlays![0];
            expect(t.kind).toBe('table');
            if (t.kind === 'table') {
              expect(t.rows.map((row) => row.cells.map((cell) => shown(cell.text))), at).toEqual([
                [c.crashWeak, c.weak - c.crashWeak, c.weak],
                [c.crashStrong, c.strong - c.crashStrong, c.strong],
                [c.crash, c.n - c.crash, c.n],
              ]);
            }
          }
          if (zapis === 'drzewo') {
            const t = v.overlays![0];
            if (t.kind === 'tree') {
              const [weak, strong] = t.root.children!;
              expect([weak.value, ...weak.children!.map((x) => x.value)].map((x) => shown(x!)), at).toEqual([c.weak, c.crashWeak, c.weak - c.crashWeak]);
              expect([strong.value, ...strong.children!.map((x) => x.value)].map((x) => shown(x!)), at).toEqual([c.strong, c.crashStrong, c.strong - c.crashStrong]);
              expect(weak.children![0].edge, at).toBe(`× ${p3(c.crashWeak / c.weak)}`);
              expect(strong.edge, at).toBe(`× ${p3(c.strong / c.n)}`);
            }
          }
        }
      }
    }
  }, LESSON_TEST_TIMEOUT);

  it('przy ustawieniach domyślnych piaskownica pokazuje świat kroków (te same sesje)', () => {
    const env = makeEnv(DEFAULT, defaultParams(demo.params));
    const s = demo.init(env);
    const st = runSteps(lesson, DEFAULT).states[0] as State;
    expect(Array.from(s.world.crash)).toEqual(Array.from(st.world.crash));
    expect(Array.from(s.world.hardware)).toEqual(Array.from(st.world.hardware));
  });
});

// ───────────────────────────── pułapki ─────────────────────────────

describe('lekcja 2.4: pułapki', () => {
  const trap = (id: string): Demo<{ world: RawWorld } & Record<string, unknown>> => lesson.traps.find((t) => t.id === id)!.demo as never;

  it('kierunek warunku: szansa awarii pod warunkiem mocnego stoi w miejscu, szansa mocnego pod warunkiem awarii rośnie z udziałem', () => {
    const d = trap('kierunek-warunku');
    let prev = -1;
    for (let k = 1; k <= 9; k++) {
      const env = makeEnv(DEFAULT, { mocny: k / 10 });
      const s = d.init(env);
      const c = tally(s.world);
      expect(c.strong).toBe(100 * k);
      const r = d.readouts!(s, env);
      expect(readout(r, /awarii pod warunkiem mocnego/).text).toBe('0,07');
      const given = c.crashStrong / c.crash;
      expect(readout(r, /mocnego sprzętu pod warunkiem awarii/).value).toBeCloseTo(given, 12);
      expect(given).toBeGreaterThan(prev);
      prev = given;
      for (const f of d.formulas!(s, env)) expectShownConsistent(f, `udział mocnego ${k / 10}`);
      const bar = d.view(s, env).actors.find((a) => a.kind === 'labels');
      const texts = bar?.kind === 'labels' ? bar.items.map((l) => l.text) : [];
      expect(texts).toContain(`na mocnym: ${Math.round(given * 100)}%`);
    }
    const claim = richToPlain(lesson.traps[0].claim);
    expect(claim).toContain('70% awarii pochodzi z mocnego sprzętu');
  });

  it('mnożenie zależnych: iloczyn = prawdziwe „i” wtedy i tylko wtedy, gdy słaby psuje się jak mocny (7%)', () => {
    const d = trap('mnozenie-zaleznych');
    for (let k = 0; k <= 60; k++) {
      const env = makeEnv(DEFAULT, { awariaSlaby: k / 100 });
      const s = d.init(env);
      const c = tally(s.world);
      expect(c.crashWeak).toBe(k);
      const r = d.readouts!(s, env);
      const real = readout(r, /prawdziwa szansa/);
      const prod = readout(r, /iloczyn/);
      expect(real.value).toBeCloseTo(c.crashWeak / c.n, 12);
      expect(prod.value).toBeCloseTo((c.crash / c.n) * (c.weak / c.n), 12);
      expect(shown(real.text) === shown(prod.text), `${k}%`).toBe(k === 7);
      for (const f of d.formulas!(s, env)) expectShownConsistent(f, `${k}%`);
    }
    const body = richToPlain(lesson.traps[1].body);
    expect(body).toContain('0,09 × 0,1 = 0,009');
    expect(body).toContain('0,6 × 0,12 = 0,072');
    expect(body).toContain('9 sesji zamiast prawdziwych 27');
  });

  it('ukryty warunek: częstość w widocznych danych 0,12 → 0,2 → 0,4, w świecie zawsze 0,12', () => {
    const d = trap('ukryty-warunek');
    const want: Record<string, string> = { wszystkie: '0,12', galeria: '0,2', warsztat: '0,4' };
    for (const widzimy of Object.keys(want)) {
      const env = makeEnv(DEFAULT, { widzimy });
      const s = d.init(env);
      const c = tally(s.world);
      const visible = widzimy === 'wszystkie' ? c.n : widzimy === 'galeria' ? c.gallery : c.workshop;
      const r = d.readouts!(s, env);
      expect(readout(r, /widocznych/).value).toBeCloseTo(c.task / visible, 12);
      expect(readout(r, /widocznych/).text).toBe(want[widzimy]);
      expect(readout(r, /całym świecie/).text).toBe('0,12');
      for (const f of d.formulas!(s, env)) expectShownConsistent(f, widzimy);
    }
    expect(lesson.traps[2].fix?.lessonId).toBe('5.12');
  });
});

// ───────────────────────────── zadania ─────────────────────────────

const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('lekcja 2.4: zadania', () => {
  it('zadanie 1: obie szanse warunkowe z tabeli Areny (0,25 i 0,6) — z surowej tabeli', () => {
    const c = tally((runSteps(lesson, DEFAULT).states[0] as State).world);
    const t = task<CaseStudyTask>('2.4-z1');
    const [a, b] = t.stages as NumericTask[];
    expect(a.answer).toBeCloseTo(c.arenaReturned / c.arena, 12);
    expect(b.answer).toBeCloseTo(c.arenaReturned / c.returned, 12);
    expect([a.answer, b.answer]).toEqual([0.25, 0.6]);
    const intro = richToPlain(t.intro);
    expect(intro).toContain(`byli w Arenie i wrócili następnego dnia: ${c.arenaReturned}`);
    expect(intro).toContain(`nie byli w Arenie, nie wrócili: ${c.n - c.arena - c.returned + c.arenaReturned}`);
  });

  it('zadanie 2 (niezależność): na KAŻDYM ustawieniu suwaków ocena = niezależne przeliczenie, status prawdziwy', () => {
    const t = task<ManipulationTask>('2.4-z2');
    for (const seed of [DEFAULT, 3]) {
      let solved = 0;
      for (let j = 1; j <= 9; j++) {
        for (let k = 0; k <= 50; k++) {
          const params = { slaby: j / 10, mocnyAwaria: k / 100 };
          const env = makeEnv(seed, params);
          const s = t.demo.init(env) as { world: RawWorld };
          const c = tally(s.world);
          const indep = c.crashWeak * c.strong === c.crashStrong * c.weak;
          const g = gradeManipulation(t, s, env);
          expect(g.ok, JSON.stringify(params)).toBe(indep);
          expect(indep, JSON.stringify(params)).toBe(k === 27);
          const status = richToPlain(g.status);
          expect(status).toContain(`wśród słabych awarię ma ${c.crashWeak} z ${c.weak} sesji (${p3(c.crashWeak / c.weak)})`);
          expect(status).toContain(`wśród mocnych ${c.crashStrong} z ${c.strong} (${p3(c.crashStrong / c.strong)})`);
          if (!indep) expect(status).toContain(c.crashWeak / c.weak > c.crashStrong / c.strong ? 'Słaby sprzęt psuje się częściej' : 'Mocny sprzęt psuje się częściej');
          expect(status.includes('Tyle samo awarii'), JSON.stringify(params)).toBe(!indep && c.crashWeak === c.crashStrong);
          if (g.ok) solved++;
        }
      }
      expect(solved).toBe(9);
    }
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 3: rozwiązanie istnieje na siatce suwaków; ocena i status na KAŻDYM ustawieniu', () => {
    const t = task<ManipulationTask>('2.4-z3');
    const solutions: number[][] = [];
    for (let w = 1; w <= 30; w++) {
      for (let a = 0; a <= 100; a++) {
        for (let b = 0; b <= 50; b++) {
          // niezależny rachunek na ułamkach: udział awarii na mocnym = (1 − w) b / ((1 − w) b + w a)
          const strongArea = (100 - w) * b;
          const all = strongArea + w * a;
          const shareOk = all > 0 && strongArea * 100 >= 79 * all && strongArea * 100 <= 81 * all;
          const ratioOk = b > 0 && a * 10 >= 29 * b && a * 10 <= 31 * b;
          const env = makeEnv(DEFAULT, { slaby: w / 100, awariaSlaby: a / 100, awariaMocny: b / 100 });
          const g = gradeManipulation(t, t.demo.init(env), env);
          expect(g.ok, `${w}% / ${a}% / ${b}%`).toBe(shareOk && ratioOk);
          if (shareOk && ratioOk) solutions.push([w, a, b]);
          if (all > 0 && b > 0) {
            const status = richToPlain(g.status);
            const m = /na mocnym sprzęcie jest ([\d,]+)% awarii .*— (w zakresie|za mało|za dużo)\. Stosunek .* to ([\d,]+) .*— (w zakresie|za mało|za dużo)\./.exec(status);
            expect(m, status).not.toBeNull();
            const shareShown = shown(m![1]) / 100;
            const timesShown = shown(m![3]);
            // pokazane liczby są blisko prawdy i po właściwej stronie zakresu
            expect(Math.abs(shareShown - strongArea / all)).toBeLessThanOrEqual(0.0005 + 1e-12);
            expect(m![2] === 'w zakresie').toBe(shareOk);
            expect(m![4] === 'w zakresie').toBe(ratioOk);
            if (!shareOk) expect(shareShown >= 0.79 && shareShown <= 0.81, `${status}`).toBe(false);
            if (!ratioOk) expect(timesShown >= 2.9 && timesShown <= 3.1, `${status}`).toBe(false);
            if (!shareOk) expect(m![2]).toBe(strongArea / all < 0.79 ? 'za mało' : 'za dużo');
            if (!ratioOk) expect(m![4]).toBe(a / b < 2.9 ? 'za mało' : 'za dużo');
          }
        }
      }
    }
    expect(solutions.length).toBeGreaterThan(0);
    expect(solutions).toContainEqual([8, 15, 5]);
    expect(new Set(solutions.map((s) => s[0]))).toEqual(new Set([8]));
    const hint = richToPlain(t.hints[2]);
    expect(hint).toContain('Pole mocnego = 0,92 × 0,05 = 0,046');
    expect(hint).toContain('Pole słabego = 0,08 × 0,15 = 0,012');
    expect(hint).toContain('= 0,046 / 0,058 = 79,3%');
    expect(hint).toContain(`Liczba ustawień suwaków spełniających oba warunki: ${solutions.length}; we wszystkich udział słabego sprzętu wynosi 8%.`);
    expect(hint).toContain('7% (81,6% awarii na mocnym) albo 8% (79,3%)');
    // rachunek słowny zamiast „0,2 / 2,6”: 80 / 20 = 4, 4 × 3 = 12, 1 / 13
    expect(hint).not.toContain('0,2 / 2,6');
    expect(hint).toContain('pole mocnego jest 80 / 20 = 4 razy większe od pola słabego');
    expect(hint).toContain('udział mocnego = 4 × 3 × udział słabego, czyli 1 − udział słabego = 12 × udział słabego');
    expect(hint).toContain('udział słabego = 1 / 13 = 0,077');
    expect(richToPlain(t.hints[1])).toContain('Szansa na mocnym stoi w obu polach, więc w ilorazie się skraca');
    // dokładne 80% i dokładne 3 razy naraz nie leżą na siatce — treść mówi to wprost
    let exact = 0;
    for (let w = 1; w <= 30; w++) for (let b = 1; b <= 33; b++) if ((100 - w) * b * 20 === 80 * w * 3 * b) exact++;
    expect(exact).toBe(0);
    const prompt = richToPlain(t.prompt);
    expect(prompt).toContain('a przy takim kroku dokładnie 80% i dokładnie 3 razy naraz ustawić się nie da.');
    expect(prompt).toContain('Zaliczamy, gdy część wszystkich awarii przypadająca na mocny sprzęt leży od 79% do 81%');
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 3: wynik wzoru „jaka część awarii jest na mocnym” nie przeczy statusowi (cała siatka przy brzegach zakresu)', () => {
    const t = task<ManipulationTask>('2.4-z3');
    let checked = 0;
    for (let w = 1; w <= 30; w++) {
      for (let a = 0; a <= 100; a++) {
        for (let b = 0; b <= 50; b++) {
          const strongArea = (100 - w) * b;
          const all = strongArea + w * a;
          if (all === 0) continue;
          const share = strongArea / all;
          if (share < 0.78 || share > 0.82) continue;
          const shareOk = strongArea * 100 >= 79 * all && strongArea * 100 <= 81 * all;
          const env = makeEnv(DEFAULT, { slaby: w / 100, awariaSlaby: a / 100, awariaMocny: b / 100 });
          const s = t.demo.init(env);
          const f = t.demo.formulas!(s, env).find((x) => x.result.label === 'jaka część awarii jest na mocnym sprzęcie')!;
          const v = shown(f.result.text);
          expect(v >= 0.79 && v <= 0.81, `${w}/${a}/${b}: wzór ${f.result.text}, w zakresie: ${shareOk}`).toBe(shareOk);
          expectShownConsistent(f, `${w}/${a}/${b}`);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
    // przypadek z przeglądu: 4% / 83% / 13% — status „78,99% — za mało”, wzór nie może pokazać „0,79”
    const env = makeEnv(DEFAULT, { slaby: 0.04, awariaSlaby: 0.83, awariaMocny: 0.13 });
    const f = t.demo.formulas!(t.demo.init(env), env)[2];
    expect(f.result.text).toBe('0,7899');
  }, LESSON_TEST_TIMEOUT);

  it('zadanie 4: liczby z tabeli Areny i dwa błędne fragmenty', () => {
    const t = task<FindErrorTask>('2.4-z4');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
    expect(richToPlain(t.segments[2].why)).toContain('150 / 600 = 0,25');
    expect(richToPlain(t.segments[2].why)).toContain('100 / 400 = 0,25');
    expect(richToPlain(t.segments[2].why)).toContain('Są równe');
    // zdanie ogólne o „większości każdej grupy” było fałszywe — zostaje porównanie z udziałem Areny w całym świecie
    const expl = richToPlain(t.explanation);
    expect(expl).not.toContain('większość każdej grupy');
    expect(expl).toContain('Arenę odwiedziło 60% wszystkich użytkowników. Gdyby Arena nie miała z powrotem nic wspólnego, także wśród wracających w Arenie byłoby 60%');
  });

  it('zadania 1 i 4: jedna jednostka — użytkownik z jedną sesją; zadanie 1 nie zdradza odpowiedzi zadania 4', () => {
    const z1 = task<CaseStudyTask>('2.4-z1');
    const z4 = task<FindErrorTask>('2.4-z4');
    const unit = `Wczoraj do Stacji weszło ${grouped(1000)} użytkowników, każdy w jednej sesji.`;
    expect(richToPlain(z1.intro)).toContain(unit);
    expect(richToPlain(z4.context ?? '')).toContain(unit);
    const rest: string[] = [];
    const visit = (t: Task): void => {
      rest.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'liczbowe') rest.push(...t.solution);
      if (t.kind === 'studium') t.stages.forEach(visit);
      if (t.kind === 'znajdz-blad') {
        rest.push(t.correctReasoning);
        for (const s of t.segments) rest.push(s.text, s.why);
      }
    };
    visit(z1);
    visit(z4);
    for (const r of rest) expect(richToPlain(r).split(/[^\p{L}]+/u).some((w) => /^sesj/i.test(w)), richToPlain(r)).toBe(false);
    const e1 = richToPlain(z1.explanation);
    expect(e1).not.toContain('100 / 400');
    expect(e1).toContain('Wrócisz do tego w zadaniu 4.');
    expect(richToPlain((z1.stages[1] as NumericTask).explanation)).toContain('wynik 2,4 raza większy');
  });

  it('zadanie 5: lejek 0,8 × 0,45 × 0,5 = 0,18', () => {
    const t = task<NumericTask>('2.4-z5');
    expect(t.answer).toBeCloseTo(0.18, 12);
    expect(t.solution.map(richToPlain)).toEqual([
      'szansa całego lejka = szansa Galerii × szansa Warsztatu pod warunkiem Galerii × szansa zadania pod warunkiem Warsztatu',
      '= 0,8 × 0,45 × 0,5',
      '= 0,36 × 0,5',
      '= 0,18',
    ]);
    expect(richToPlain(t.hints[2])).toContain('800 w Galerii → 360 w Warsztacie → 180 z ukończonym zadaniem');
  });

  it('pięć zadań w rodzajach z planu; trzy podpowiedzi każde; wybory (jeśli są) z „Kusi, bo”', () => {
    expect(lesson.tasks.map((t) => t.kind)).toEqual(['studium', 'manipulacja', 'manipulacja', 'znajdz-blad', 'liczbowe']);
    expect((task<CaseStudyTask>('2.4-z1').stages as Task[]).map((t) => t.kind)).toEqual(['liczbowe', 'liczbowe']);
    for (const t of lesson.tasks) expect(t.hints).toHaveLength(3);
    for (const t of lesson.tasks.filter((x): x is ChoiceTask => x.kind === 'wybor')) for (const o of t.options) if (!o.correct) expect(o.why).toMatch(/^Kusi, bo/);
  });

  it('sceny zadań-manipulacji: pokazane składniki dają pokazany wynik', () => {
    const t3 = task<ManipulationTask>('2.4-z3');
    for (const [w, a, b] of [
      [8, 15, 5],
      [1, 100, 50],
      [30, 0, 1],
      [17, 33, 9],
    ]) {
      const env = makeEnv(DEFAULT, { slaby: w / 100, awariaSlaby: a / 100, awariaMocny: b / 100 });
      for (const f of t3.demo.formulas!(t3.demo.init(env), env)) expectShownConsistent(f, `${w}/${a}/${b}`);
    }
  });
});

// ───────────────────────────── słownik i ściąga ─────────────────────────────

describe('lekcja 2.4: słownik i ściąga', () => {
  it('każdy odnośnik [[…]] trafia w słownik', () => {
    const ids = new Set<string>();
    for (const t of allTexts(DEFAULT)) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) ids.add(m[1]);
    expect(ids.size).toBeGreaterThan(5);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
  });

  it('pierwsze użycie terminów w krokach: odnośnik + nazwa angielska w nawiasie', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const all = lesson.steps.map((s, k) => resolveText(s.what, states[k + 1], env) + resolveText(s.why, states[k + 1], env)).join('\n');
    for (const piece of [
      '[[zdarzenie|zdarzeniem]] (event)',
      '[[część wspólna]] (intersection)',
      '[[suma zdarzeń]] (union)',
      '[[zdarzenie przeciwne]] (complement)',
      '[[prawdopodobieństwo warunkowe]] (conditional probability)',
      '[[kwadrat jednostkowy|kwadratem jednostkowym]] (unit square)',
      '[[niezależność|niezależne]] (independent)',
      '[[reguła łańcuchowa]] (chain rule)',
    ]) {
      expect(all).toContain(piece);
    }
    for (const id of ['zdarzenie', 'część wspólna', 'kwadrat jednostkowy', 'reguła łańcuchowa', 'obciążenie doboru', 'prawdopodobieństwo warunkowe', 'niezależność']) {
      expect(findTerm(id)!.lessons, id).toContain('2.4');
    }
  });

  it('ściąga: wzory słowne, symbole z objaśnieniem, terminy, kod w trzech językach z liczbami świata, odnośniki', () => {
    const sh = lesson.sheet;
    expect(sh.words.map((w) => w.name)).toEqual(expect.arrayContaining(['szansa „i” (część wspólna)', 'szansa „lub” (suma zdarzeń)', 'szansa „nie” (zdarzenie przeciwne)', 'szansa A pod warunkiem B', 'niezależność', 'łańcuch warunków (reguła łańcuchowa)']));
    expect(sh.symbols!.length).toBeGreaterThanOrEqual(5);
    for (const s of sh.symbols!) expect(s.words.length).toBeGreaterThan(30);
    expect(sh.english.map((e) => e.en)).toEqual(expect.arrayContaining(['conditional probability', 'chain rule', 'selection bias', 'unit square']));
    const py = sh.python.map((s) => s.code).join('\n');
    expect(py).toContain('pd.crosstab');
    expect(py).toContain('normalize="index"');
    expect(py).toContain('normalize="columns"');
    expect(py).toContain('["słaby"] * 100 + ["mocny"] * 900');
    expect(py).toContain('[True] * 27 + [False] * 73 + [True] * 63 + [False] * 837');
    const sql = sh.sql.map((s) => s.code).join('\n');
    for (const k of ['COUNTIF', 'SAFE_DIVIDE', 'GROUP BY']) expect(sql).toContain(k);
    expect(sql).not.toMatch(/RAND\(/);
    const cs = sh.csharp!.map((s) => s.code).join('\n');
    expect(cs).toContain('GroupBy');
    expect(cs).toContain('Dodaj("słaby", 27, 73);');
    expect(cs).toContain('Dodaj(true, true, true, 120);');
    for (const id of ['2.5', '2.7', '5.12', '2.13', '11.1']) expect(sh.links.map((l) => l.lessonId), id).toContain(id);
    for (const s of [...sh.python, ...sh.sql, ...sh.csharp!]) {
      expect(s.code, s.title).not.toMatch(/\t/);
      expect(s.code, s.title).not.toMatch(/[ ]+$/m);
    }
  });
});

// ───────────────────────────── układ podpisów ─────────────────────────────

interface Box {
  key: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const STYLE: Record<string, { font: number; char: number }> = {
  normal: { font: 13, char: 7 },
  value: { font: 15, char: 8.8 },
  title: { font: 14, char: 8 },
  muted: { font: 12, char: 6.6 },
  tick: { font: 12, char: 6.6 },
  axisTitle: { font: 12.5, char: 7 },
};

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Rzut punktu sceny na piksele obszaru W × H — ta sama logika dopasowania co w src/engine/stage.ts. */
function projector(cam: CameraSpec, W: number, H: number): { at: (p: V3) => [number, number]; viewSize: number } {
  const aspect = W / H;
  let pos: V3 = [...cam.position];
  const target: V3 = [...cam.target];
  const fov = ((cam.fov ?? 40) * Math.PI) / 180;
  let vh = cam.viewHeight ?? 12;
  if (cam.mode === 'ortho') {
    if (cam.viewWidth) vh = Math.max(vh, cam.viewWidth / aspect);
  } else if (cam.viewWidth) {
    const visible = 2 * Math.hypot(...sub(pos, target)) * Math.tan(fov / 2) * aspect;
    if (visible < cam.viewWidth) pos = [target[0] + (pos[0] - target[0]) * (cam.viewWidth / visible), target[1] + (pos[1] - target[1]) * (cam.viewWidth / visible), target[2] + (pos[2] - target[2]) * (cam.viewWidth / visible)];
  }
  // patrzenie dokładnie z góry: silnik przesuwa kamerę odrobinę w stronę +z
  if (Math.hypot(pos[0] - target[0], pos[2] - target[2]) < Math.abs(pos[1] - target[1]) * 1e-4) pos[2] += Math.max(Math.abs(pos[1] - target[1]), 1) * 2e-4;
  const f = norm(sub(target, pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const dist = Math.hypot(...sub(pos, target));
  const viewSize = cam.mode === 'ortho' ? vh : 2 * dist * Math.tan(fov / 2);
  return {
    viewSize,
    at: (p) => {
      const d = sub(p, pos);
      if (cam.mode === 'ortho') {
        const ppu = H / vh;
        return [W / 2 + dot(d, r) * ppu, H / 2 - dot(d, u) * ppu];
      }
      const z = dot(d, f);
      const t = Math.tan(fov / 2);
      return [W / 2 + (dot(d, r) / (z * t * aspect)) * (W / 2), H / 2 - (dot(d, u) / (z * t)) * (H / 2)];
    },
  };
}

function anchorForDir(dir: V3): string {
  const [ax, ay, az] = dir.map(Math.abs);
  if (ax > ay && ax > az) return dir[0] < 0 ? 'right' : 'left';
  if (ay >= az) return dir[1] <= 0 ? 'top' : 'bottom';
  return 'top';
}

function box(key: string, [px, py]: [number, number], text: string, style: keyof typeof STYLE, anchor: string): Box {
  const s = STYLE[style];
  const w = text.length * s.char + 10;
  const h = s.font * 1.25 + 2;
  let x0 = px - w / 2;
  let y0 = py - h / 2;
  if (anchor === 'left') x0 = px + 4;
  if (anchor === 'right') x0 = px - 4 - w;
  if (anchor === 'top') y0 = py + 3;
  if (anchor === 'bottom') y0 = py - 3 - h;
  return { key, x0, y0, x1: x0 + w, y1: y0 + h };
}

/** Prostokąty wszystkich podpisów obrazu: etykiety, podpisy kresek i tytuły osi. */
function labelBoxes(spec: SceneSpec, W: number, H: number): Box[] {
  const pr = projector(spec.camera, W, H);
  const out: Box[] = [];
  for (const a of spec.actors) {
    if (a.kind === 'labels') {
      for (const l of a.items as LabelItem[]) out.push(box(`${a.id}/${l.key}`, pr.at(l.pos as V3), l.text, (l.style ?? 'normal') as keyof typeof STYLE, l.anchor ?? 'center'));
    }
    if (a.kind === 'axis') {
      const ax = a as AxisSpec;
      const d = (ax.tickDir ?? [0, -1, 0]) as V3;
      const tl = pr.viewSize * 0.012;
      ax.ticks.forEach((t, i) => {
        if (!t.label) return;
        const p: V3 = [0, 1, 2].map((k) => ax.from[k] + (ax.to[k] - ax.from[k]) * t.t + d[k] * tl * 1.6) as V3;
        out.push(box(`${ax.id}/kreska-${i}`, pr.at(p), t.label, 'tick', anchorForDir(d)));
      });
      if (ax.title) {
        const anchor = anchorForDir(d);
        if (anchor === 'left' || anchor === 'right') {
          const dir = norm(sub(ax.to as V3, ax.from as V3));
          const off = pr.viewSize * 0.03;
          out.push(box(`${ax.id}/tytul`, pr.at([0, 1, 2].map((k) => ax.to[k] + dir[k] * off) as V3), ax.title, 'axisTitle', dir[1] >= 0 ? 'bottom' : 'top'));
        } else {
          const off = pr.viewSize * 0.07;
          out.push(box(`${ax.id}/tytul`, pr.at([0, 1, 2].map((k) => (ax.from[k] + ax.to[k]) / 2 + d[k] * off) as V3), ax.title, 'axisTitle', anchor));
        }
      }
    }
  }
  return out;
}

/** Problemy z podpisami jednego obrazu: wyjście poza kadr i nachodzenie na siebie. */
function labelProblems(spec: SceneSpec, W: number, H: number, where: string): string[] {
  if (spec.overlays?.some((o) => o.placement === 'full')) return []; // podpisy schowane pod panelem
  const boxes = labelBoxes(spec, W, H);
  const out: string[] = [];
  for (const b of boxes) {
    if (!(b.x0 >= 0 && b.x1 <= W && b.y0 >= 0 && b.y1 <= H)) out.push(`${where}: podpis ${b.key} wychodzi poza kadr (${Math.round(b.x0)}…${Math.round(b.x1)} × ${Math.round(b.y0)}…${Math.round(b.y1)})`);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1) out.push(`${where}: podpisy ${a.key} i ${b.key} nachodzą na siebie`);
    }
  }
  return out;
}

describe('lekcja 2.4: układ podpisów w kadrze', () => {
  it('kroki (684×631): każda pozycja i klatki animacji co 0,1', () => {
    const problems: string[] = [];
    const { states, env, views } = runSteps(lesson, DEFAULT);
    views.forEach((v, i) => problems.push(...labelProblems(v, 684, 631, `pozycja ${i}`)));
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      for (let t = 0.05; t < 1; t += 0.1) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), 684, 631, `${step.id}, t = ${t.toFixed(2)}`));
    });
    expect(problems).toEqual([]);
  });

  it('piaskownica (684×631): przestrzeń i kwadrat przy skrajnych suwakach', () => {
    const problems: string[] = [];
    const demo = lesson.sandbox;
    for (const slaby of [0.1, 0.2, 0.5, 0.8, 0.9]) {
      for (const [a, b] of [
        [0, 0],
        [0.27, 0.07],
        [1, 1],
        [1, 0],
        [0, 1],
        [0.04, 0.03],
      ]) {
        for (const zapis of ['3d', 'kwadrat']) {
          const env = makeEnv(DEFAULT, { slaby, awariaSlaby: a, awariaMocny: b, zapis });
          problems.push(...labelProblems(demo.view(demo.init(env), env), 684, 631, `piaskownica ${zapis}, ${slaby}/${a}/${b}`));
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('pułapki (667×450) i zadania (624×470) na wszystkich ustawieniach suwaków', () => {
    const problems: string[] = [];
    const [t1, t2, t3] = lesson.traps.map((t) => t.demo!);
    for (let k = 1; k <= 9; k++) {
      const env = makeEnv(DEFAULT, { mocny: k / 10 });
      problems.push(...labelProblems(t1.view(t1.init(env), env), 667, 450, `pułapka 1, ${k / 10}`));
    }
    for (let k = 0; k <= 60; k++) {
      const env = makeEnv(DEFAULT, { awariaSlaby: k / 100 });
      problems.push(...labelProblems(t2.view(t2.init(env), env), 667, 450, `pułapka 2, ${k}%`));
    }
    for (const widzimy of ['wszystkie', 'galeria', 'warsztat']) {
      const env = makeEnv(DEFAULT, { widzimy });
      problems.push(...labelProblems(t3.view(t3.init(env), env), 667, 450, `pułapka 3, ${widzimy}`));
    }
    const z2 = task<ManipulationTask>('2.4-z2').demo;
    for (let j = 1; j <= 9; j++) {
      for (let k = 0; k <= 50; k++) {
        const env = makeEnv(DEFAULT, { slaby: j / 10, mocnyAwaria: k / 100 });
        problems.push(...labelProblems(z2.view(z2.init(env), env), 624, 470, `zadanie 2, ${j / 10}/${k}%`));
      }
    }
    const z3 = task<ManipulationTask>('2.4-z3').demo;
    for (const w of [1, 8, 15, 30]) {
      for (const a of [0, 3, 15, 50, 83, 100]) {
        for (const b of [0, 1, 5, 25, 50]) {
          const env = makeEnv(DEFAULT, { slaby: w / 100, awariaSlaby: a / 100, awariaMocny: b / 100 });
          problems.push(...labelProblems(z3.view(z3.init(env), env), 624, 470, `zadanie 3, ${w}/${a}/${b}`));
        }
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 2.4: przebieg domyślny', () => {
  /**
   * Kryterium wyboru ziarna: na ekranie startowym (sesje jeszcze nieposortowane) awarie rozkładają się
   * równo między cztery pasma po 5 rzędów w każdym pasie sprzętu — nic nie udaje wzoru, zanim krok 1
   * przesunie awarie na przód. Miara: suma (liczba − oczekiwana)² / oczekiwana po pasmach obu pasów.
   */
  function startSpread(seed: number): number {
    const env = makeEnv(seed, {});
    const s = lesson.setup(env) as State;
    const blocks = blocksOf(lesson.view(s, env));
    let chi = 0;
    for (const weak of [true, false]) {
      const bands = [0, 0, 0, 0];
      let total = 0;
      for (let i = 0; i < s.world.hardware.length; i++) {
        if ((s.world.hardware[i] === 0) !== weak || !s.world.crash[i]) continue;
        const z = blocks.get(`s${i}`)!.pos[2];
        const row = Math.floor((6 - z) / 0.6);
        bands[Math.floor(row / 5)]++;
        total++;
      }
      for (const b of bands) chi += (b - total / 4) ** 2 / (total / 4);
    }
    return chi;
  }

  it('ziarno domyślne ma najrówniejszy rozkład awarii na ekranie startowym wśród ziaren 1–300 i miarę poniżej 0,2', () => {
    const own = startSpread(DEFAULT);
    expect(own).toBeLessThan(0.2);
    let better = 0;
    for (let seed = 1; seed <= 300; seed++) if (startSpread(seed) < own) better++;
    expect(better).toBe(0);
  }, LESSON_TEST_TIMEOUT);
});
