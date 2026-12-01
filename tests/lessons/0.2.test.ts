/**
 * Lekcja 0.2 „Rodzaje danych" — testy szczegółowe.
 *   1. Kontrole ogólne (describeLesson).
 *   2. Wartości wzorów przeliczone wprost z surowej tabeli stanu, inną drogą niż model.ts (3 ziarna).
 *   3. Pokazane składniki dają pokazany wynik (wzory i działania w tekstach), ziarna 1–20.
 *   4. Liczby i klucze ze specyfikacji (strefy 2,7 / 2,8 / 2,5, klasy 1,1 / 3,5, kąty 144° / 0°, scipy circmean,
 *      zadania), manipulacja na każdym ustawieniu suwaka, suwak kroku 5 na każdym ustawieniu.
 *   5. Zdania zależne od losowania sprawdzone na wielu ziarnach.
 *   6. Animacja kroku 4, podpisy w kadrze (kroki, piaskownica, pułapki, zadania), odnośniki do słownika.
 *   7. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richTerms, richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { FormulaTerm, LiveFormula, ManipulationTask, NumericTask, Task } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_ZONE, type State } from '../../src/lessons/0.2/lesson';
import { ZONES, zoneAt, zoneVolume } from '../../src/world';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, lessonDemos, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const ids = lesson.steps.map((s) => s.id);
const pos = (id: string): number => ids.indexOf(id) + 1;
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const terms = (f: LiveFormula): FormulaTerm[] => f.expr.filter((t): t is FormulaTerm => typeof t !== 'string');
const formulasAt = (seed: number, id: string, params = {}) => {
  const run = runSteps(lesson, seed, params);
  const s = run.states[pos(id)] as State;
  return { s, f: lesson.steps[pos(id) - 1].formulas!(s, run.env) };
};

/** Numery stref liczone od nowa: kolejność ZONES, alfabet, malejąca objętość. */
const order = {
  stacja: ZONES.map((z) => z.name),
  alfabet: ZONES.map((z) => z.name).sort((a, b) => a.localeCompare(b, 'pl')),
  wielkosc: [...ZONES].sort((a, b) => zoneVolume(b) - zoneVolume(a)).map((z) => z.name),
};
const codeOf = (nb: keyof typeof order, zoneIdx: number): number => order[nb].indexOf(ZONES[zoneIdx].name) + 1;
/** Kierunek wypadkowej strzałek liczony na wektorach (x = sin, y = cos). */
function resultant(deg: number[]): number {
  const x = sum(deg.map((d) => Math.sin((d * Math.PI) / 180)));
  const y = sum(deg.map((d) => Math.cos((d * Math.PI) / 180)));
  return (((Math.atan2(x, y) * 180) / Math.PI) % 360 + 360) % 360;
}

/** Kalkulator wzoru z liczb pokazanych na ekranie (×, / przed +, −; nawiasy). null — składnik nie jest liczbą. */
function evalShown(expr: LiveFormula['expr']): number | null {
  const toks: Array<number | string> = [];
  for (const t of expr) {
    if (typeof t === 'string') toks.push(t);
    else {
      const v = parseNumber(t.text);
      if (v === null) return null;
      toks.push(v);
    }
  }
  let i = 0;
  const atom = (): number => {
    const t = toks[i++];
    if (t === '(') {
      const v = sumExpr();
      i++;
      return v;
    }
    return t as number;
  };
  const prod = (): number => {
    let v = atom();
    while (toks[i] === '×' || toks[i] === '/') v = toks[i++] === '×' ? v * atom() : v / atom();
    return v;
  };
  const sumExpr = (): number => {
    let v = prod();
    while (toks[i] === '+' || toks[i] === '−') v = toks[i++] === '+' ? v + prod() : v - prod();
    return v;
  };
  return sumExpr();
}

function expectShownArithmetic(f: LiveFormula, where: string): void {
  const v = evalShown(f.expr);
  const r = parseNumber(f.result.text);
  if (v === null || r === null) return;
  const d = (/,(\d+)/.exec(f.result.text)?.[1] ?? '').length;
  expect(Math.abs(v - r), `${where}: ${f.result.label} = ${f.result.text}, a ze składników ${v}`).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
}

// ───────────────────────────── 2. wartości z surowych danych ─────────────────────────────

describe('wzory kroków przeliczone z surowej tabeli', () => {
  it.each(SEEDS)('ziarno %i', (seed) => {
    const run = runSteps(lesson, seed);
    const t = (run.states[0] as State).t;
    const n = t.zone.length;
    const at = (id: string) => lesson.steps[pos(id) - 1].formulas!(run.states[pos(id)] as State, run.env);
    const [ms, sec, st] = at('liczby');
    let frame = 0;
    for (const v of t.frameT) frame += v;
    expect(ms.result.value).toBeCloseTo(frame / 10 / n, 10);
    expect(terms(ms)[0].value).toBeCloseTo(frame / 10, 10);
    expect(sec.result.value).toBeCloseTo(frame / 10 / n / 1000, 12);
    expect(st.result.value).toBeCloseTo(sum(t.stutters) / n, 12);
    const [aw, aw0, pw] = at('taknie');
    expect(aw.result.value).toBeCloseTo(t.crash.filter((c) => c === 1).length / n, 12);
    expect(aw0.result.value).toBeCloseTo(t.crash.filter((c) => c === 0).length / n, 12);
    expect(pw.result.value).toBeCloseTo(t.ret.filter((c) => c === 1).length / n, 12);
    const zf = at('kategoria');
    (['stacja', 'alfabet', 'wielkosc'] as const).forEach((nb, k) => expect(zf[k].result.value).toBeCloseTo(sum(t.zone.map((z) => codeOf(nb, z))) / n, 12));
    expect(at('porzadek')[0].result.value).toBeCloseTo(sum(t.hw) / n, 12);
    const [px, , pz, shift] = at('pozycja');
    expect(px.result.value).toBeCloseTo(sum(t.posT.map((p) => p[0])) / 10 / n, 10);
    expect(pz.result.value).toBeCloseTo(sum(t.posT.map((p) => p[2])) / 10 / n, 10);
    expect(shift.result.value).toBeCloseTo(px.result.value + 10, 10);
    const [plain, rot, back] = at('kierunek');
    expect(plain.result.value).toBeCloseTo(sum(t.yaw) / n, 12);
    expect(rot.result.value).toBeCloseTo(sum(t.yaw.map((y) => (y + 20) % 360)) / n, 12);
    expect(((back.result.value - rot.result.value + 20) % 360 + 360) % 360).toBeCloseTo(0, 9);
    const [dur] = at('czas');
    expect(dur.result.value).toBe(t.minutes[0]);
  });
});

// ───────────────────────────── 3. pokazane składniki → pokazany wynik ─────────────────────────────

describe('pokazane liczby dają pokazany wynik', () => {
  it('wzory i działania w tekstach, ziarna 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = runSteps(lesson, seed);
      found += expectArithmetic(richToPlain(resolveText(lesson.question, run.states[0], run.env)), `pytanie z${seed}`);
      lesson.steps.forEach((step, k) => {
        const s = run.states[k + 1];
        const at = `krok ${step.id} z${seed}`;
        for (const f of step.formulas?.(s, run.env) ?? []) {
          expectShownArithmetic(f, at);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `${at} uwaga`);
        }
        found += expectArithmetic(richToPlain(resolveText(step.what, s, run.env)), `${at} co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, run.env)), `${at} po co`);
      });
    }
    for (const task of flattenTasks(lesson.tasks)) {
      for (const text of [task.prompt, task.explanation, ...task.hints, ...('solution' in task ? task.solution : []), ...('options' in task && task.kind === 'wybor' ? task.options.map((o) => o.why) : []), ...(task.kind === 'znajdz-blad' ? task.segments.map((x) => x.why) : [])]) {
        found += expectArithmetic(richToPlain(text), `zadanie ${task.id}`);
      }
    }
    expect(found).toBeGreaterThan(20);
  });
});

// ───────────────────────────── 4. liczby ze specyfikacji ─────────────────────────────

describe('specyfikacja: przykłady i klucze', () => {
  it('numeracje stref, klasy, kąty (rachunek ze specyfikacji)', async () => {
    const m = await import('../../src/lessons/0.2/model');
    const hol = 0, gal = 1, war = 2, tar = 3, are = 5;
    const zones = [hol, hol, hol, hol, gal, gal, are, are, tar, war];
    expect(m.avg(m.zoneCodes({ zone: zones }, 'stacja'))).toBeCloseTo(2.7, 12);
    expect(m.avg(m.zoneCodes({ zone: zones }, 'alfabet'))).toBeCloseTo(2.8, 12);
    expect(m.avg(m.zoneCodes({ zone: zones }, 'wielkosc'))).toBeCloseTo(2.5, 12);
    expect(m.nearestZones(2.7, 'stacja')).toEqual([war]);
    expect(m.nearestZones(2.8, 'alfabet')).toEqual([hol]);
    expect(m.nearestZones(2.5, 'wielkosc').map((z) => ZONES[z].name).sort()).toEqual(['Galeria', 'Hol']);
    expect(m.modes(zones)).toEqual({ values: [hol], count: 4 });
    const hw = [0, 1, 1, 2, 1, 0, 2, 1, 1, 2];
    expect(sum(hw.map((h) => m.classCodes(2)[h])) / 10).toBeCloseTo(1.1, 12);
    expect(sum(hw.map((h) => m.classCodes(10)[h])) / 10).toBeCloseTo(3.5, 12);
    expect(m.middleClasses(hw)).toEqual([1]);
    const ang = [350, 355, 0, 5, 10];
    expect(m.avg(ang)).toBe(144);
    expect(m.angleGap(m.arrowMean(ang).deg!, 0)).toBeLessThan(1e-9);
    expect(m.avg(m.rotate(ang, 20))).toBe(20);
    // scipy.stats.circmean(…, high=360, low=0)
    expect(m.arrowMean([10, 80, 200]).deg).toBeCloseTo(75, 9);
    expect(m.arrowMean([359, 1, 2, 300]).deg).toBeCloseTo(346.6383411239457, 9);
    expect(m.arrowMean([90, 100, 350]).deg).toBeCloseTo(65.87394172511485, 9);
    expect(m.arrowMean([0, 180]).deg).toBeNull();
  });

  it('zadania: klucze i manipulacja na każdym ustawieniu', () => {
    const all = flattenTasks(lesson.tasks);
    const byId = (id: string) => all.find((t) => t.id === id) as Task;
    const z3 = byId('0.2-z3') as NumericTask;
    expect(z3.answer).toBe(180);
    expect(z3.mistakes!.map((x) => x.value)).toEqual([12, 1320]);
    expect(gradeTask(byId('0.2-z4') as never, ['roznica']).correct).toBe(true);
    expect(gradeTask(byId('0.2-z5') as never, ['s2', 's4', 's5']).correct).toBe(true);
    expect(gradeTask(byId('0.2-z1b') as never, ['ladowanie', 'teleporty', 'ukonczone']).correct).toBe(true);
    const key = { czas_ladowania_ms: 'ciagla', liczba_teleportow: 'zliczenie', ukonczone_zadanie: 'taknie', platforma: 'kategoria', jakosc_grafiki: 'porzadkowa', znacznik_bledu: 'czas', punkt_bledu_xyz: 'pozycja', kierunek_ruchu_deg: 'kierunek', id_uzytkownika: 'kategoria', ocena_sesji: 'porzadkowa' };
    expect(gradeTask(byId('0.2-z1a') as never, key).correct).toBe(true);
    const z2 = byId('0.2-z2') as ManipulationTask;
    for (let k2 = 10; k2 <= 20; k2++) {
      const k = k2 / 2;
      // build 1.4: oceny 2–5 w liczbie 2, 4, 12, 2; build 1.5: oceny 1–5 w liczbie 3, 3, 3, 3, 8
      const s14 = 2 * 2 + 4 * 3 + 12 * 4 + 2 * k;
      const s15 = 3 + 3 * 2 + 3 * 3 + 3 * 4 + 8 * k;
      const env = makeEnv(DEFAULT, { kod5: k });
      const r = gradeManipulation(z2, z2.demo.init(env), env);
      expect(r.ok, `kod ${k}`).toBe(k === 6);
      expect(richToPlain(r.status)).toContain(`średnia v1.4 = ${(s14 / 20).toFixed(2).replace('.', ',')}`);
      expect(richToPlain(r.status)).toContain(`średnia v1.5 = ${(s15 / 20).toFixed(2).replace('.', ',')}`);
    }
  });

  it('krok 5: suwak kodu klasy „mocny” na każdym ustawieniu', () => {
    for (let k = 2; k <= 10; k++) {
      const { s, f } = formulasAt(DEFAULT, 'porzadek', { strong: k });
      const codes = [0, 1, k];
      expect(f[0].result.value).toBeCloseTo(sum(s.t.hw.map((h) => codes[h])) / s.t.hw.length, 12);
      expectShownArithmetic(f[0], `kod ${k}`);
      const what = richToPlain(resolveText(lesson.steps[pos('porzadek') - 1].what, s, makeEnv(DEFAULT, { strong: k })));
      expect(what).toContain('przy każdym kodzie to „średni”');
    }
  });

  it('predykcja kroku 4 nie zdradza wyniku i ocenia „nic” jako trafienie', () => {
    const p = lesson.steps[pos('kategoria') - 1].predict!;
    expect(p.id).toBe(PREDICT_ZONE);
    expect(p.prompt).not.toMatch(/\d/);
    expect(p.samples.correct).toBe('b');
  });
});

// ───────────────────────────── 5. zdania zależne od losowania ─────────────────────────────

describe('zdania prawdziwe przy każdym ziarnie', () => {
  it('ziarna 1–40: strefy, przycięcia, kierunek, pozycja', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = runSteps(lesson, seed);
      const t = (run.states[0] as State).t;
      const n = t.zone.length;
      const text = (id: string) => richToPlain(resolveText(lesson.steps[pos(id) - 1].what, run.states[pos(id)], run.env));
      const stut = sum(t.stutters) / n;
      expect(text('liczby').includes('Żadna sesja nie ma'), `z${seed}`).toBe(!Number.isInteger(stut));
      const nearest = (['stacja', 'alfabet', 'wielkosc'] as const).map((nb) => {
        const m = sum(t.zone.map((z) => codeOf(nb, z))) / n;
        const d = ZONES.map((_, z) => Math.abs(codeOf(nb, z) - m));
        return ZONES.map((_, z) => z).filter((z) => d[z] - Math.min(...d) < 1e-9).join('/');
      });
      expect(text('kategoria').includes('zmienia się'), `z${seed}`).toBe(new Set(nearest).size > 1);
      const plain = sum(t.yaw) / n;
      const back = ((sum(t.yaw.map((y) => (y + 20) % 360)) / n - 20) % 360 + 360) % 360;
      expect(text('kierunek').includes('Tym razem'), `z${seed}`).toBe(Math.abs(back - plain) < 1e-9);
      const gap = Math.min(Math.abs(plain - resultant(t.yaw)), 360 - Math.abs(plain - resultant(t.yaw)));
      expect(text('kierunek').includes('prawie odwrotnie'), `z${seed}`).toBe(gap > 135);
      expect(text('kierunek').includes('zupełnie inny kierunek'), `z${seed}`).toBe(gap > 45 && gap <= 135);
      // kąt na kole nigdy nie jest „360°”
      expect(text('kierunek'), `z${seed}`).not.toMatch(/(^|[^\d,])360°/);
      const mean: [number, number, number] = [0, 1, 2].map((k) => sum(t.posT.map((p) => p[k])) / 10 / n) as [number, number, number];
      const zone = zoneAt(mean);
      expect(text('pozycja').includes('poza wszystkimi strefami'), `z${seed}`).toBe(zone === undefined);
    }
  });
});

// ───────────────────────────── 6. animacja, kadr, słownik ─────────────────────────────

describe('obraz', () => {
  it('animacja kroku 4: końce to obrazy kroków, bez skoków', () => {
    const run = runSteps(lesson, DEFAULT);
    const k = pos('kategoria');
    const a = lesson.steps[k - 1].animate!;
    expect(a.frame(run.states[k - 1], run.states[k], 0, run.env)).toEqual(run.views[k - 1]);
    expect(a.frame(run.states[k - 1], run.states[k], 1, run.env)).toEqual(run.views[k]);
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    for (const t of [0.2, 0.5, 0.8]) expect(labelProblems(a.frame(run.states[k - 1], run.states[k], t, run.env), AREA.kroki.W, AREA.kroki.H, `t=${t}`)).toEqual([]);
  });

  it('podpisy kroków w kadrze i bez nachodzenia, ziarna 1–20 i każdy kod klasy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (let seed = 1; seed <= 20; seed++) runSteps(lesson, seed).views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `z${seed} poz ${i}`)));
    for (let k = 2; k <= 10; k++) problems.push(...labelProblems(runSteps(lesson, DEFAULT, { strong: k }).views[pos('porzadek')], AREA.kroki.W, AREA.kroki.H, `kod ${k}`));
    expect(problems).toEqual([]);
  });

  it('podpisy piaskownicy, pułapek i zadań (wszystkie kolumny i zapisy)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const { where, demo } of lessonDemos(lesson)) {
      const area = where.startsWith('piask') ? AREA.piaskownica : where.startsWith('pułap') ? AREA.pulapki : AREA.zadania;
      const variants = where.startsWith('piask')
        ? lesson.sandbox.params[0].options!.flatMap((o) => ['0', '1'].flatMap((z) => [10, 500].map((n) => ({ label: `${o.value}/${z}/${n}`, params: { kolumna: o.value, zapis: z, n } }))))
        : demoVariants(demo);
      for (const v of variants) {
        const env = makeEnv(DEFAULT, v.params);
        problems.push(...labelProblems(demo.view(demo.init(env), env), area.W, area.H, `${where} ${v.label}`));
      }
    }
    expect(problems).toEqual([]);
  });

  it('piaskownica: werdykty przekodowania (ziarno domyślne, 10 sesji)', () => {
    const verdict = (kolumna: string, zapis: string): string => {
      const env = makeEnv(DEFAULT, { kolumna, zapis, n: 10 });
      return lesson.sandbox.readouts!(lesson.sandbox.init(env), env).find((r) => r.label === 'werdykt')!.text;
    };
    for (const c of ['czas_klatki_ms', 'liczba_przyciec', 'awaria', 'powrot', 'build', 'czas_startu', 'pozycja_konca']) for (const z of ['0', '1']) expect(verdict(c, z), `${c}/${z}`).toContain('przeżyła');
    expect(verdict('klasa_sprzetu', '0')).toBe('średnia przeżyła to przekodowanie');
    expect(verdict('klasa_sprzetu', '1')).toBe('średnia nie przeżyła tego przekodowania');
    expect(verdict('kierunek_patrzenia_deg', '0')).toBe('średnia nie przeżyła tego przekodowania');
    expect(verdict('strefa_startu', '0')).toBe('średnia nie przeżyła tego przekodowania');
  });

  it('piaskownica: zastrzeżenie przy kodach klas przesuniętych o 1; średnia chwila startu jako godzina zegarowa', () => {
    const ro = (kolumna: string, zapis: string) => {
      const env = makeEnv(DEFAULT, { kolumna, zapis, n: 10 });
      return lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    };
    const warn = (z: string) => ro('klasa_sprzetu', z).find((r) => r.label === 'uwaga')?.text ?? '';
    expect(warn('0')).toContain('przesunięcie wszystkich kodów o 1 przeżywa każda średnia');
    expect(warn('0')).toContain('kod 10 dla klasy mocny');
    expect(warn('1')).toBe('');
    for (const z of ['0', '1']) {
      const r = ro('czas_startu', z);
      for (const label of ['średnia w pierwotnym zapisie', 'średnia w innym zapisie', 'średnia z innego zapisu przeliczona z powrotem']) {
        expect(r.find((x) => x.label === label)!.text, `${z} ${label}`).toMatch(/^\d\d:\d\d/);
      }
    }
  });

  it('krok 7: czasownik zgadza się z liczbą sesji; nagłówek to tytuł-pytanie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(lesson.title).toBe('Czy wolno to uśrednić?');
    // ziarno 12345: średnia strzałek 359,8° — na ekranie „0°”, nie „360°”
    const r12345 = runSteps(lesson, 12345);
    const dir = richToPlain(resolveText(lesson.steps[pos('kierunek') - 1].what, r12345.states[pos('kierunek')], r12345.env));
    expect(dir).toContain('wskazuje 0°');
    for (let seed = 1; seed <= 20; seed++) {
      const run = runSteps(lesson, seed);
      const plain = richToPlain(resolveText(lesson.steps[pos('pozycja') - 1].what, run.states[pos('pozycja')], run.env));
      expect(plain, `z${seed}`).not.toMatch(/skończyło się tam [234] sesje|skończyło się tam 1 sesja|skończyły się tam \d+ sesji/);
      expect(richToPlain(resolveText(lesson.question, run.states[0], run.env))).not.toContain('Czy wolno to uśrednić');
    }
  });

  it('odnośniki [[…]] trafiają w słownik, a słownik lekcji ma hasła ze specyfikacji', async () => {
    const run = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, run.states[0], run.env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, run.states[k + 1], run.env), resolveText(s.why, run.states[k + 1], run.env)));
    for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
    for (const task of flattenTasks(lesson.tasks)) texts.push(task.prompt, task.explanation, ...task.hints);
    const missing = texts.flatMap(richTerms).filter((id) => !findTerm(id));
    expect(missing).toEqual([]);
    const own = (await import('../../src/lessons/0.2/glossary')).default.map((e) => e.id).sort();
    expect(own).toEqual(['dane kołowe', 'dominanta', 'odsetek', 'sprawdzian przekodowania', 'zliczenie', 'zmienna', 'zmienna ciągła', 'zmienna kategoryczna', 'zmienna porządkowa', 'zmienna tak/nie', 'znacznik czasu'].sort());
  });
});

// ───────────────────────────── 7. przebieg domyślny ─────────────────────────────

describe('przebieg domyślny', () => {
  it(`ziarno ${DEFAULT} spełnia kryteria specyfikacji`, () => {
    const t = (runSteps(lesson, DEFAULT).states[0] as State).t;
    const n = t.zone.length;
    // dominanta strefy bez remisu
    const counts = ZONES.map((_, z) => t.zone.filter((x) => x === z).length);
    expect(counts.filter((c) => c === Math.max(...counts)).length).toBe(1);
    // „najbliższa strefa” różni się przy co najmniej dwóch numeracjach
    const near = (['stacja', 'alfabet', 'wielkosc'] as const).map((nb) => {
      const m = sum(t.zone.map((z) => codeOf(nb, z))) / n;
      return order[nb][Math.round(m) - 1];
    });
    expect(new Set(near).size).toBeGreaterThan(1);
    // kąty po obu stronach zera, zwykła średnia wskazuje bardziej na południe niż strzałki
    expect(t.yaw.some((y) => y >= 340) && t.yaw.some((y) => y <= 20)).toBe(true);
    const plain = sum(t.yaw) / n;
    expect(plain).toBeGreaterThan(90);
    expect(plain).toBeLessThan(270);
    // klasa środkowa „średni”, są sesje mocne (suwak kroku 5 coś zmienia), awarie i ich brak
    const sorted = [...t.hw].sort((a, b) => a - b);
    expect([sorted[n / 2 - 1], sorted[n / 2]]).toEqual([1, 1]);
    expect(t.hw.filter((h) => h === 2).length).toBeGreaterThanOrEqual(2);
    expect(sum(t.crash)).toBeGreaterThan(0);
    expect(sum(t.crash)).toBeLessThan(n);
    // średnia pozycja tam, gdzie nikt nie skończył; sesja 1 kończy się przed północą; ułamek przycięć
    const mean: [number, number, number] = [0, 1, 2].map((k) => sum(t.posT.map((p) => p[k])) / 10 / n) as [number, number, number];
    const zone = zoneAt(mean);
    expect(zone === undefined || t.posT.every((p) => zoneAt([p[0] / 10, p[1] / 10, p[2] / 10])?.id !== zone.id)).toBe(true);
    expect(t.start[0] + t.minutes[0]).toBeLessThan(24 * 60);
    expect(Number.isInteger(sum(t.stutters) / n)).toBe(false);
  });
});
