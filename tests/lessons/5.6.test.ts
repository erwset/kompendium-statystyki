/**
 * Lekcja 5.6 „Losować zdarzenia, sesje czy użytkowników?” — testy szczegółowe.
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Wartości wzorów przeliczone wprost z surowych tablic stanu (bez funkcji z model.ts).
 *   3. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Kotwice i klucze odpowiedzi ze specyfikacji, liczone zwykłą arytmetyką.
 *   5. Twierdzenia zależne od losowania na wielu ziarnach.
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { type State } from '../../src/lessons/5.6/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const idOf = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const fText = (f: LiveFormula): string => `${f.result.label} = ${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
type Run = ReturnType<typeof runSteps<State>>;
const runs = new Map<number, Run>();
const run = (seed: number): Run => {
  if (!runs.has(seed)) runs.set(seed, runSteps(lesson, seed));
  return runs.get(seed)!;
};
const formulasAt = (r: Run, id: string): LiveFormula[] => lesson.steps[idOf(id) - 1].formulas?.(r.states[idOf(id)], r.env) ?? [];
const textAt = (r: Run, id: string): string => {
  const k = idOf(id);
  const st = lesson.steps[k - 1];
  return richToPlain(`${resolveText(st.what, r.states[k], r.env)} ${resolveText(st.why, r.states[k], r.env)}`);
};
const close = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;
const sdOf = (xs: number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};

/** Niezależne przeliczenie metryk z surowych tablic (bity: 1 Galeria, 2 Warsztat, 4 zadanie, 8 widoczna). */
function recount(s: State, vis: Uint8Array, next: Uint8Array) {
  const users = new Set<number>();
  let sessions = 0;
  let g = 0;
  let gw = 0;
  let w = 0;
  let wt = 0;
  vis.forEach((b, i) => {
    if (b < 8) return;
    sessions++;
    users.add(s.pop.user[i]);
    if (b & 1) g++;
    if (b & 2) w++;
    if ((b & 3) === 3) gw++;
    if ((b & 6) === 6) wt++;
  });
  const back = [...users].filter((u) => next[u] === 1).length;
  return { sessions, users: users.size, g, gw, w, wt, back };
}

// ───────────────────────────── 2. niezależne przeliczenie ─────────────────────────────

describe('5.6: wartości z surowych danych stanu', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const r = run(seed);
      const s = r.states[0];
      // populacja: rozkład sesji na użytkownika, lejek dokładny, 25% powrotów
      const per = new Map<number, number>();
      s.pop.user.forEach((u) => per.set(u, (per.get(u) ?? 0) + 1));
      const hist = new Map<number, number>();
      per.forEach((k) => hist.set(k, (hist.get(k) ?? 0) + 1));
      expect([...hist.entries()].sort((a, b) => a[0] - b[0])).toEqual([[1, 800], [3, 500], [6, 400], [12, 200], [29, 100]]);
      expect([1, 2, 4].map((b) => s.pop.funnel.filter((x) => (x & b) !== 0).length)).toEqual([6000, 3000, 1200]);
      expect(s.pop.tomorrow.filter((m) => m > 0).length).toBe(500);
      // krok 2: odsetek błędów z próby zdarzeń
      const [fe] = formulasAt(r, 'zdarzenia');
      expect(close(fe.result.value, s.ev.err / s.ev.ev)).toBe(true);
      // krok 3: lejek z próby zdarzeń
      const ev = recount(s, s.ev.vis, s.ev.next);
      const [f3a, f3b] = formulasAt(r, 'lejek');
      expect(close(f3a.result.value, ev.gw / ev.g)).toBe(true);
      expect(close(f3b.result.value, ev.wt / ev.w)).toBe(true);
      // krok 5: sesje na użytkownika i powroty z próby sesji
      const ses = recount(s, s.ses.vis, s.ses.next);
      const f5 = formulasAt(r, 'na-uzytkownika');
      expect(close(f5[0].result.value, ses.sessions / ses.users)).toBe(true);
      expect(close(f5[4].result.value, ses.back / ses.users)).toBe(true);
      // krok 6: próba użytkowników — każda sesja wybranego użytkownika w próbie, żadna inna
      s.pop.user.forEach((u, i) => expect((s.usr.vis[i] & 8) !== 0).toBe(s.usr.userKept[u] === 1));
      const usr = recount(s, s.usr.vis, s.usr.next);
      expect(close(formulasAt(r, 'uzytkownicy')[0].result.value, usr.sessions / usr.users)).toBe(true);
      // krok 7: rozrzut 100 wyników (odchylenie z mianownikiem n − 1), zaokrąglony do 0,001
      const st7 = r.states[idOf('cena')];
      const [f7a] = formulasAt(r, 'cena');
      expect(f7a.expr[0]).toMatchObject({ text: sdOf(st7.trials!.sesje).toFixed(3).replace('.', ',') });
      expect(f7a.expr[2]).toMatchObject({ text: sdOf(st7.trials!.zdarzenia).toFixed(3).replace('.', ',') });
    });
  }
});

// ───────────────────────────── 3. arytmetyka na ekranie ─────────────────────────────

const lessonTexts = (r: Run): string[] =>
  lesson.steps.flatMap((st, k) => {
    const s = r.states[k + 1];
    const fs = st.formulas?.(s, r.env) ?? [];
    return [richToPlain(resolveText(st.what, s, r.env)), richToPlain(resolveText(st.why, s, r.env)), ...fs.map(fText), ...fs.flatMap((f) => (f.note ? [richToPlain(f.note)] : []))];
  });

describe('5.6: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: wzory, uwagi i teksty kroków', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = run(seed);
      for (const t of lessonTexts(r)) found += expectArithmetic(t, `ziarno ${seed}: ${t.slice(0, 60)}`);
    }
    expect(found).toBeGreaterThan(200);
  });

  it('zadania, pułapki, ściąga, piaskownica', () => {
    const texts: string[] = [];
    const taskTexts = (t: Task): string[] => {
      const out = [t.prompt, ...t.hints, t.explanation];
      if (t.kind === 'liczbowe') out.push(...t.solution, ...(t.mistakes ?? []).map((m) => m.message));
      if (t.kind === 'znajdz-blad') out.push(t.correctReasoning, ...t.segments.map((x) => `${x.text} ${x.why}`));
      return out;
    };
    lesson.tasks.forEach((t) => texts.push(...taskTexts(t)));
    lesson.sheet.words.forEach((w) => texts.push(`${w.name} ${w.formula} ${w.note ?? ''}`));
    const demos: Array<Demo<unknown>> = [lesson.sandbox, ...lesson.traps.flatMap((t) => (t.demo ? [t.demo] : []))];
    for (const demo of demos) {
      for (const v of demoVariants(demo)) {
        const env = makeEnv(DEFAULT, v.params);
        const st = demo.init(env);
        (demo.formulas?.(st, env) ?? []).forEach((f) => texts.push(fText(f), f.note ?? ''));
      }
    }
    texts.push(lesson.sandbox.intro ?? '');
    let found = 0;
    for (const t of texts) found += expectArithmetic(richToPlain(t), t.slice(0, 60));
    expect(found).toBeGreaterThan(8);
  });
});

// ───────────────────────────── 4. kotwice i klucze ze specyfikacji ─────────────────────────────

describe('5.6: kotwice ze specyfikacji', () => {
  it('rachunki bez losowania w tekstach kroków', () => {
    const r = run(DEFAULT);
    const [f3a, f3b] = formulasAt(r, 'lejek');
    expect(richToPlain(f3a.note!)).toContain('(3 000 × 0,1 × 0,1) / (6 000 × 0,1) = 30 / 600 = 5%');
    expect(richToPlain(f3b.note!)).toContain('= 12 / 300 = 4%');
    const f5 = formulasAt(r, 'na-uzytkownika');
    expect(f5[1].result.text).toBe('0,41');
    expect(f5[2].result.text).toBe('1,22');
    // 1 000 / suma n × (1 − 0,9^k) = 1,56
    const vis = 800 * 0.1 + 500 * (1 - 0.9 ** 3) + 400 * (1 - 0.9 ** 6) + 200 * (1 - 0.9 ** 12) + 100 * (1 - 0.9 ** 29);
    expect(vis).toBeCloseTo(641.73, 2);
    expect(f5[3].result.text).toBe((1000 / 641.7).toFixed(2).replace('.', ','));
    expect(f5[3].result.text).toBe('1,56');
    expect(textAt(r, 'lejek')).toContain('50% × 0,1 = 5%');
  });

  it('klucze odpowiedzi zadań', () => {
    const [z1, z2, z3, z4, z5] = lesson.tasks;
    if (z1.kind !== 'dobierz-metode' || z4.kind !== 'znajdz-blad' || z5.kind !== 'wybor') throw new Error('rodzaje zadań');
    expect(Object.fromEntries(z1.scenarios.map((s) => [s.id, s.correct]))).toEqual({
      bledy: 'zdarzenia',
      godzina: 'zdarzenia',
      zadanie: 'sesje',
      trajektoria: 'sesje',
      spu: 'uzytkownicy',
      powrot: 'uzytkownicy',
      unikalni: 'uzytkownicy',
    });
    expect((z2 as NumericTask).answer).toBeCloseTo(((3000 * 0.2 * 0.2) / (6000 * 0.2)) * 100, 9);
    expect((z2 as NumericTask).unit).toBe('%');
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['d']);
    expect(z5.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['sesje']);
    const p = z3 as PredictTask;
    expect(p.samples.correct).toBe(1.56);
    // predykcja na scenie: typ z rachunku trafiony na wielu ziarnach, 5 i 0,5 — nie
    for (const seed of [DEFAULT, 2, 3, 12345]) {
      const env = makeEnv(seed, {});
      const st = p.demo!.init(env);
      expect(gradePredict(p, 1.56, st, env).verdictKind, `ziarno ${seed}`).toBe('trafione');
      expect(gradePredict(p, 5, st, env).verdictKind).not.toBe('trafione');
      expect(gradePredict(p, 0.5, st, env).verdictKind).not.toBe('trafione');
    }
  });

  it('predykcja kroku 3: 5% trafione, 50% nie — na każdym ziarnie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[idOf('lejek') - 1].predict!;
    for (let seed = 1; seed <= 20; seed++) {
      const r = run(seed);
      const st = r.states[idOf('lejek')];
      expect(gradePredict(p, 5, st, r.env).verdictKind).toBe('trafione');
      expect(gradePredict(p, 50, st, r.env).verdictKind).toBe('daleko');
    }
  });
});

// ───────────────────────────── 5. twierdzenia zależne od losowania ─────────────────────────────

describe('5.6: twierdzenia prawdziwe na każdym ziarnie', () => {
  it('ziarna 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = run(seed);
      const s = r.states[0];
      const at = `ziarno ${seed}`;
      // krok 2: odsetek błędów „z dokładnością do szumu” (mniej niż 0,1 pkt proc.)
      const fullErr = s.pop.errors.reduce((a, b) => a + b, 0);
      const fullEv = Array.from(s.pop.regular).reduce((a, b) => a + b, 0) + fullErr + 10200;
      expect(Math.abs(s.ev.err / s.ev.ev - fullErr / fullEv), at).toBeLessThan(0.001);
      // krok 3: pozorne przejście daleko od 50%
      const ev = recount(s, s.ev.vis, s.ev.next);
      expect(ev.gw / ev.g, at).toBeLessThan(0.1);
      // krok 4: „wokół 50% i 40%, z rozrzutem losowym”
      const ses = recount(s, s.ses.vis, s.ses.next);
      expect(Math.abs(ses.gw / ses.g - 0.5), at).toBeLessThan(0.08);
      expect(Math.abs(ses.wt / ses.w - 0.4), at).toBeLessThan(0.1);
      // krok 5: zaniżone sesje na użytkownika, powroty „mniej więcej do jednej dziesiątej”
      expect(ses.sessions / ses.users, at).toBeGreaterThan(1.35);
      expect(ses.sessions / ses.users, at).toBeLessThan(1.8);
      expect((ses.back / ses.users) / 0.25, at).toBeLessThan(0.2);
      expect(ses.back, at).toBeGreaterThan(0);
      // krok 7: rozrzut rośnie z piętrem, średnie wokół pełnych danych
      const t = r.states[idOf('cena')].trials!;
      const [e, se, u] = [t.zdarzenia, t.sesje, t.uzytkownicy].map(sdOf);
      expect(e < se && se < u, at).toBe(true);
      expect(textAt(r, 'na-uzytkownika')).not.toMatch(/\b1 razy\b/);
    }
  });
});

// ───────────────────────────── 6. animacje, kadr, słownik, przebieg domyślny ─────────────────────────────

describe('5.6: animacje i podpisy', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów', () => {
    const r = run(DEFAULT);
    lesson.steps.forEach((st, k) => {
      if (!st.animate) return;
      expect(st.animate.frame(r.states[k], r.states[k + 1], 0, r.env), st.id).toEqual(r.views[k]);
      expect(st.animate.frame(r.states[k], r.states[k + 1], 1, r.env), st.id).toEqual(r.views[k + 1]);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki, piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    for (const seed of [DEFAULT, 2, 12345]) {
      const r = run(seed);
      r.views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((st, k) => {
        if (!st.animate) return;
        for (const t of [0.2, 0.5, 0.8]) problems.push(...labelProblems(st.animate.frame(r.states[k], r.states[k + 1], t, r.env), AREA.kroki.W, AREA.kroki.H, `${st.id} t=${t}`));
      });
    }
    const check = (demo: Demo<unknown>, area: { W: number; H: number }, where: string): void => {
      for (const v of demoVariants(demo)) {
        const env = makeEnv(DEFAULT, v.params);
        let st = demo.init(env);
        problems.push(...labelProblems(demo.view(st, env) as SceneSpec, area.W, area.H, `${where}, ${v.label}`));
        for (const a of demo.actions ?? []) {
          const g = a.run(st, env);
          let n = g.next();
          while (!n.done) n = g.next();
          st = n.value;
          problems.push(...labelProblems(demo.view(st, env), area.W, area.H, `${where}, ${v.label}, po ${a.id}`));
        }
      }
    };
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica');
    lesson.traps.forEach((t) => t.demo && check(t.demo, AREA.pulapki, `pułapka ${t.id}`));
    lesson.tasks.forEach((t) => (t.kind === 'predykcja' && t.demo ? check(t.demo, AREA.zadania, `zadanie ${t.id}`) : undefined));
    expect(problems).toEqual([]);
  });
});

describe('5.6: słownik i przebieg domyślny', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const r = run(DEFAULT);
    const texts = [
      ...lessonTexts(r),
      ...lesson.steps.flatMap((st, k) => [resolveText(st.what, r.states[k + 1], r.env), resolveText(st.why, r.states[k + 1], r.env)]),
      ...lesson.traps.flatMap((t) => [t.claim, t.body, t.watch ?? '']),
      ...lesson.tasks.flatMap((t) => [t.prompt, t.explanation, ...t.hints]),
      lesson.sandbox.intro ?? '',
    ];
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) expect(findTerm(l), l).toBeDefined();
    expect(findTerm('poziom losowania')?.lessons).toContain('5.6');
  });

  it('przebieg domyślny: typowe liczby jak w specyfikacji', () => {
    const s = run(DEFAULT).states[0];
    const ev = recount(s, s.ev.vis, s.ev.next);
    expect(ev.gw / ev.g).toBeGreaterThan(0.04);
    expect(ev.gw / ev.g).toBeLessThan(0.06);
    expect(ev.wt / ev.w).toBeGreaterThan(0.03);
    expect(ev.wt / ev.w).toBeLessThan(0.05);
    const ses = recount(s, s.ses.vis, s.ses.next);
    expect(Math.abs(ses.gw / ses.g - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(ses.wt / ses.w - 0.4)).toBeLessThan(0.03);
    expect(ses.sessions / ses.users).toBeGreaterThan(1.5);
    expect(ses.sessions / ses.users).toBeLessThan(1.62);
    expect(ses.back / ses.users).toBeGreaterThan(0.015);
    expect(ses.back / ses.users).toBeLessThan(0.035);
    const usr = recount(s, s.usr.vis, s.usr.next);
    expect(Math.abs(usr.sessions / usr.users - 5)).toBeLessThan(0.4);
    expect(Math.abs(usr.back / usr.users - 0.25)).toBeLessThan(0.03);
    expect(Math.abs(usr.gw / usr.g - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(usr.wt / usr.w - 0.4)).toBeLessThan(0.04);
  });
});

// ───────────────────────────── 7. poprawki po recenzji ─────────────────────────────

describe('5.6: poprawki po recenzji', () => {
  it('zadanie 1: pozycja „zadanie” to metryka łańcuchowa (dwa zdarzenia sesji), nie jedno zdarzenie na sesję', () => {
    const z1 = lesson.tasks.find((t) => t.id === '5.6-z1')!;
    if (z1.kind !== 'dobierz-metode') throw new Error('5.6-z1 nie jest dobierz-metode');
    const sc = z1.scenarios.find((s) => s.id === 'zadanie')!;
    expect(sc.text).toContain('z wejściem do Warsztatu');
    expect(sc.correct).toBe('sesje');
    expect(sc.why).toContain('przeskalowanie przez szansę by go uratowało');
  });

  it('piaskownica: różnice i rozrzut odsetków w punktach procentowych', async () => {
    const { diffText, spreadText } = await import('../../src/lessons/5.6/sandbox');
    expect(diffText('lejek', -0.446)).toBe('−44,6 punktu procentowego');
    expect(diffText('powroty', 0.029)).toBe('+2,9 punktu procentowego');
    expect(diffText('bledy', -0.0001)).toBe('−0,01 punktu procentowego');
    expect(spreadText('lejek', 0.008)).toBe('0,8 punktu procentowego');
    expect(diffText('klatka', 0.5)).toBe('+0,50 ms');
    expect(diffText('sesje-na-uzytkownika', -0.25)).toBe('−0,25');
    for (const metryka of ['lejek', 'powroty', 'bledy']) {
      const env = makeEnv(DEFAULT, { metryka });
      const ro = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
      const roz = ro.find((r) => r.label.startsWith('rozjazd'))!;
      expect(roz.text, metryka).toMatch(/punktu procentowego$/);
      expect(roz.text, metryka).not.toContain('%');
    }
  });

  it('zadanie 3: podpowiedź o użytkownikach z jedną sesją i komentarz bez pozornej różnicy', async () => {
    const { ONE_SESSION_SHARE, spuHitComment } = await import('../../src/lessons/5.6/tasks');
    expect(ONE_SESSION_SHARE).toBeCloseTo(0.6758, 4);
    const z3 = lesson.tasks[2] as PredictTask;
    expect(richToPlain(z3.hints[1])).toContain('Ok. 68% widocznych użytkowników ma w próbie tylko jedną sesję');
    expect(richToPlain(z3.hints[1])).not.toContain('prawie na pewno');
    expect(spuHitComment(1.558, 1.5604)).toBe('Trafione. Rachunek daje 1,56 i tyle samo wyszło w tej próbie.');
    expect(spuHitComment(1.558, 1.52)).toContain('szum losowania');
  });

  it('krok 3: komentarz o szumie tylko przy różnych liczbach', async () => {
    const { funnelHitComment } = await import('../../src/lessons/5.6/lesson');
    expect(funnelHitComment(5, 5.02)).toBe('Trafione. Rachunek bez losowania daje 5%, ta próba też 5,0%.');
    expect(funnelHitComment(5, 5.4)).toContain('szum losowania');
  });

  it('kroki 5 i 6, zadanie 4, pułapki 1 i 3, słownik', () => {
    for (const seed of [DEFAULT, 2]) {
      const r = run(seed);
      const t6 = textAt(r, 'uzytkownicy');
      expect(t6).toMatch(/Próba ma \d[\d ]* użytkowników i /);
      expect(t6).not.toMatch(/\d użytkownicy/);
      expect(textAt(r, 'na-uzytkownika')).toContain('taki widoczny użytkownik ma średnio ok. 1,22 sesji');
      expect(textAt(r, 'na-uzytkownika')).toContain('W całym rozkładzie wychodzi więcej, 1,56: bardzo aktywni użytkownicy (np. 29 sesji)');
    }
    const z4 = lesson.tasks[3];
    if (z4.kind !== 'znajdz-blad') throw new Error('rodzaj');
    expect(z4.segments.find((s) => s.id === 'b')!.text).toBe('losowanie nie zmieni odsetka zdarzeń typu błąd;');
    const pul = (id: string) => lesson.traps.find((t) => t.id === id)!;
    expect(pul('zlaczenie').body).toContain('sesje z wejściem do Galerii to ok. 6% wylosowanych sesji zamiast 60%');
    expect(pul('zlaczenie').body).not.toContain('pary przypadkowe');
    const env = makeEnv(DEFAULT, { lancuch: 'gt' });
    const d = pul('przeskalowanie').demo!;
    const [f] = d.formulas!(d.init(env), env);
    expect(fText(f)).toBe('pozorne przejście = 20,0% × 0,1 do potęgi ( 3 − 1 ) = 0,20%');
    expect(findTerm('jednostka losowania')?.lessons).toContain('5.6');
  });

  it('ściąga: SQL lejka z nazwami kolumn z karty', () => {
    const sql = lesson.sheet.sql!.map((s) => s.code).join('\n');
    expect(sql).toContain('USING (sesja_id)');
    expect(sql).toContain('DATE(z.czas)');
    expect(sql).not.toContain('czas_zdarzenia');
    expect(sql).not.toMatch(/GROUP BY sesja\n/);
  });
});
