/**
 * Lekcja 7.9 — ogród rozwidlających się ścieżek.
 * Kroki 1–4: jeden tydzień bez efektu, drzewo 48 ścieżek rośnie (200 tasowań na test).
 * Krok 5–6: 200 tygodni bez efektu (100 tasowań), jak często „coś wychodzi”. Krok 7: lekarstwa. Krok 8: odpowiedź.
 */
import { phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import { DEFAULT_BEFORE_AFTER, WEEKLY_RHYTHM } from '../../world';
import {
  ALPHA, ANCHOR_RATES, DEFAULT_SEED_79, HARDWARE, MAIN, NH, NM, NW, PATHS, PER_GROUP, REPORT_P, RESAMPLES_SIM,
  RESAMPLES_TREE, SECTORS_7_8, SLOW_MS, WEEKS, WINDOWS, bonferroni, checkedPaths, independentChance, inStage, lessonSim,
  lessonWeek, newWeek, pathIndex, pathName, smallest, stagePaths, verdictFind, weekHasFind, weeksWithFind,
  type SimResult, type Stage, type WeekTest,
} from './model';
import { CAM, TREE_CAPTION, barsScene, fmtPv, treeActors, weeksActors, type TreeOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; test: WeekTest | null; sim: SimResult | null }

export const STEP_ORDER = ['jedna', 'miary', 'sprzet', 'okna', 'tygodnie', 'dlaczego', 'lekarstwa', 'odpowiedz'] as const;
export const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
export const PREDICT_FINDS = 'x-p-odkrycia';
export const BUILD = DEFAULT_BEFORE_AFTER.builds[1];

const ALL = stagePaths(4);
const STAGE_K = [1, NM, NM * NH, PATHS];
const W_SAT = WEEKLY_RHYTHM[5], W_SUN = WEEKLY_RHYTHM[6], W_SUM = WEEKLY_RHYTHM.reduce((a, b) => a + b, 0);
export const WEEKEND_SHARE = (W_SAT + W_SUN) / W_SUM;
const ruleK = (k: number): string => fmtCount(k, 'ścieżka', 'ścieżki', 'ścieżek');
const weeksOf = (n: number): string => fmtCountCase(n, 'tygodnia', 'tygodni');

// ───────────────────────────── opis tygodnia ─────────────────────────────

/** Sprawdzone ścieżki (z ważnym p), najmniejsze p i świecące liście wśród `paths`. */
export function summary(test: WeekTest, paths: readonly number[], threshold = ALPHA): { valid: number[]; best: ReturnType<typeof smallest>; alarms: number[] } {
  const valid = checkedPaths(test.p, paths);
  return { valid, best: smallest(test.p, valid), alarms: valid.filter((k) => test.p[k] < threshold) };
}

function glowSentence(test: WeekTest, paths: readonly number[]): string {
  const { alarms } = summary(test, paths);
  if (alarms.length === 0) return `Żaden liść nie świeci: wszystkie p ≥ ${fmtNum(ALPHA)}.`;
  const list = fmtList(alarms.slice(0, 3).map((k) => `${pathName(k)} (p = ${fmtPv(test.p[k])})`));
  return `${verbFor(alarms.length, 'Świeci', 'Świecą', 'Świeci')} ${fmtCount(alarms.length, 'liść', 'liście', 'liści')}: ${list}${alarms.length > 3 ? ' i inne' : ''}.`;
}

function bestSentence(test: WeekTest, paths: readonly number[]): string {
  const { best } = summary(test, paths);
  return best.paths.length ? `Najmniejsze p dotąd: ${fmtPv(best.p)} (${fmtList(best.paths.map(pathName), 'oraz')}).` : '';
}

function treeOptions(test: WeekTest | null, shown: (k: number) => boolean, threshold = ALPHA): TreeOptions {
  if (!test) return { p: null, shown: () => false, threshold, report: [], counters: [`sprawdzone ścieżki: 0 / ${fmtInt(PATHS)}`] };
  const vis = ALL.filter(shown);
  const { valid, best } = summary(test, vis, threshold);
  const report = best.paths.length && best.p < threshold ? best.paths : [];
  return {
    p: test.p, shown, threshold, report,
    leafLabel: best.paths.length ? { k: best.paths[0], text: `p = ${fmtPv(best.p)}` } : null,
    counters: [`sprawdzone ścieżki: ${fmtInt(valid.length)} / ${fmtInt(PATHS)}`, best.paths.length ? `najmniejsze p dotąd: ${fmtPv(best.p)} — ${pathName(best.paths[0])}` : ''].filter(Boolean),
  };
}

const stageOf = (ph: number): Stage => (ph >= 7 ? 4 : (Math.min(ph, 4) as Stage));
const treeView = (s: State, stage: Stage, caption = TREE_CAPTION): SceneSpec => ({ camera: CAM, actors: treeActors(treeOptions(s.test, (k) => inStage(k, stage))), caption });

// ───────────────────────────── 200 tygodni ─────────────────────────────

export const simRate = (sim: SimResult, k: number): number => weeksWithFind(sim, stagePaths(STAGE_K.indexOf(k) + 1 as Stage)) / sim.weeks;
const findsLabel = (hits: number, n: number): string => `„odkrycie” w ${fmtInt(hits)} z ${weeksOf(n)}`;

function weeksView(sim: SimResult, shown = sim.weeks, opacity = 1): ReturnType<typeof weeksActors> {
  let hits = 0;
  for (let j = 0; j < shown; j++) if (weekHasFind(sim, j, ALL)) hits++;
  return weeksActors({ sim, find: (j) => weekHasFind(sim, j, ALL), shown, opacity,
    title: `każda kropka to jeden tydzień bez efektu, ${ruleK(PATHS)}`, counter: findsLabel(hits, shown) });
}
const WEEKS_CAPTION = `Kropka świeci, gdy w tym tygodniu choć jedna z ${ruleK(PATHS)} dała p < ${fmtNum(ALPHA)}. Build niczego nie zmienia.`;

const barRates = (sim: SimResult): Array<{ k: number; rate: number }> => STAGE_K.map((k) => ({ k, rate: simRate(sim, k) }));

// ───────────────────────────── lekarstwa ─────────────────────────────

type Cure = 'plan' | 'bonf' | 'nowy' | 'brak';
const cureOf = (env: Env): Cure => (['plan', 'bonf', 'nowy', 'brak'].includes(String(env.params.lek)) ? (String(env.params.lek) as Cure) : 'plan');
const weekNoOf = (env: Env): number => Math.max(1, Math.min(20, Math.round(Number(env.params.tydzien ?? 1))));
/** Ścieżka, którą wybrałby raport: najmniejsze p tygodnia (pierwsza przy remisie). */
export const chosenPath = (test: WeekTest): number => summary(test, ALL).best.paths[0] ?? MAIN;

function cureView(s: State, env: Env): SceneSpec {
  const test = s.test!, sim = s.sim!, cure = cureOf(env);
  if (cure === 'plan') {
    const hits = weeksWithFind(sim, [MAIN]);
    const o = treeOptions(test, (k) => k === MAIN);
    return { camera: CAM, actors: treeActors({ ...o, focus: [MAIN], counters: ['ścieżki w planie: 1 / ' + fmtInt(PATHS), `${findsLabel(hits, sim.weeks)} (${fmtPct(hits / sim.weeks, 1)})`] }),
      caption: 'Plan ustalony z góry: jedna metryka główna, jedna podgrupa, jedno okno. Reszta drzewa nie jest testowana.' };
  }
  if (cure === 'bonf') {
    const thr = bonferroni(PATHS), below = ALL.filter((k) => test.p[k] < thr).length;
    const o = treeOptions(test, () => true, thr);
    return { camera: CAM, actors: treeActors({ ...o, counters: [`próg: ${fmtFixed(thr, 5)}`, `liście poniżej progu: ${fmtInt(below)}`] }),
      caption: `Poprawka Bonferroniego na ${ruleK(PATHS)}: liść świeci dopiero przy p < ${fmtFixed(thr, 5)}.` };
  }
  if (cure === 'nowy') {
    const k = chosenPath(test), j = weekNoOf(env), p = newWeek(env, j).p[k];
    const o = treeOptions(test, () => true);
    return { camera: CAM, actors: treeActors({ ...o, focus: [k], report: [k], override: { k, p }, leafLabel: { k, text: `nowy tydzień: p = ${fmtPv(p)}` },
      counters: [`nowy tydzień nr ${fmtInt(j)}`, `${pathName(k)}: p = ${fmtPv(p)}`] }),
      caption: 'Ta sama ścieżka, policzona na nowym tygodniu z tego samego świata bez efektu. Suwak „Nowy tydzień nr” losuje kolejne tygodnie.' };
  }
  return treeView(s, 4);
}

function cureFormula(s: State, env: Env): LiveFormula[] {
  const cure = cureOf(env), sim = s.sim!, test = s.test!;
  if (cure === 'plan') {
    const hits = weeksWithFind(sim, [MAIN]);
    return [{ result: { label: 'odsetek tygodni z „odkryciem” na ścieżce z planu', value: hits / sim.weeks, text: fmtPct(hits / sim.weeks, 1), tag: 'odkrycie' },
      expr: [{ label: 'tygodnie z „odkryciem”', value: hits, text: fmtInt(hits) }, '/', { label: 'tygodnie', value: sim.weeks, text: fmtInt(sim.weeks) }] }];
  }
  if (cure === 'bonf') {
    return [{ result: { label: 'próg po poprawce', value: bonferroni(PATHS), text: fmtFixed(bonferroni(PATHS), 5) },
      expr: [{ label: 'poziom istotności', value: ALPHA, text: fmtNum(ALPHA) }, '/', { label: 'liczba ścieżek', value: PATHS, text: fmtInt(PATHS) }] }];
  }
  if (cure === 'nowy') {
    const k = chosenPath(test), p = newWeek(env, weekNoOf(env)).p[k];
    return [pFormula(p, RESAMPLES_TREE, `wartość p na nowym tygodniu (${pathName(k)})`)];
  }
  return [];
}

function cureSentence(s: State, env: Env): string {
  const cure = cureOf(env), sim = s.sim!, test = s.test!;
  if (cure === 'plan') {
    const hits = weeksWithFind(sim, [MAIN]);
    return `Teraz na scenie: plan. Ścieżka ${pathName(MAIN)} dała „odkrycie” w ${fmtInt(hits)} z ${weeksOf(sim.weeks)}: ${fmtInt(hits)} / ${fmtInt(sim.weeks)} = ${fmtPct(hits / sim.weeks, 1)} (w tym losowaniu; jeden test przy braku efektu: ${fmtPct(ALPHA)}).`;
  }
  if (cure === 'bonf') {
    const below = ALL.filter((k) => test.p[k] < bonferroni(PATHS)).length;
    return `Teraz na scenie: poprawka. Próg = ${fmtNum(ALPHA)} / ${fmtInt(PATHS)} = ${fmtFixed(bonferroni(PATHS), 5)}; pod progiem ${verbFor(below, 'jest', 'są', 'jest')} ${fmtCount(below, 'liść', 'liście', 'liści')}. Przy ${fmtInt(RESAMPLES_TREE)} tasowaniach najmniejsze możliwe p to 1 / ${fmtInt(RESAMPLES_TREE + 1)} = ${fmtFixed(1 / (RESAMPLES_TREE + 1), 3)}, więc tu żaden liść nie zejdzie pod ten próg; do takiej poprawki trzeba tysięcy tasowań.`;
  }
  if (cure === 'nowy') {
    const k = chosenPath(test), j = weekNoOf(env), p = newWeek(env, j).p[k];
    return `Teraz na scenie: nowy tydzień nr ${fmtInt(j)} dla ścieżki ${pathName(k)}: p = ${fmtPv(p)}${p < ALPHA ? ` — tym razem też poniżej progu; przy braku efektu zdarza się to w ok. ${fmtPct(ALPHA)} tygodni, przesuń suwak dalej` : ' — znalezisko się nie powtórzyło'}.`;
  }
  return 'Teraz na scenie: bez lekarstwa — drzewo jak w kroku ' + fmtInt(stepNo('okna')) + '.';
}

// ───────────────────────────── wzory ─────────────────────────────

/** p = (skrajne tasowania + 1) / (tasowania + 1). */
export function pFormula(p: number, resamples: number, label: string): LiveFormula {
  const e1 = Math.round(p * (resamples + 1));
  return { result: { label, value: p, text: fmtPv(p), tag: 'raport' },
    expr: [
      '(', { label: 'tasowania co najmniej tak skrajne', value: e1 - 1, text: fmtInt(e1 - 1) }, '+', { label: '1', value: 1, text: '1' }, ')', '/',
      '(', { label: 'tasowania', value: resamples, text: fmtInt(resamples) }, '+', { label: '1', value: 1, text: '1' }, ')',
    ],
    note: `Licznik i mianownik: ${fmtInt(e1 - 1)} + 1 = ${fmtInt(e1)} oraz ${fmtInt(resamples)} + 1 = ${fmtInt(resamples + 1)}, więc wartość p = ${fmtInt(e1)} / ${fmtInt(resamples + 1)}.` };
}
const countFormula = (m: number, h: number, w: number): LiveFormula => ({
  result: { label: 'liczba ścieżek', value: m * h * w, text: fmtInt(m * h * w) },
  expr: [{ label: 'miary', value: m, text: fmtInt(m) }, '×', { label: 'podgrupy sprzętu', value: h, text: fmtInt(h) }, '×', { label: 'okna', value: w, text: fmtInt(w) }],
});
function rateFormula(sim: SimResult): LiveFormula {
  const hits = weeksWithFind(sim, ALL);
  return { result: { label: 'odsetek tygodni z „odkryciem”', value: hits / sim.weeks, text: fmtPct(hits / sim.weeks, 1), tag: 'odkrycie' },
    expr: [{ label: 'tygodnie, w których coś wyszło', value: hits, text: fmtInt(hits), tag: 'odkrycie' }, '/', { label: 'tygodnie', value: sim.weeks, text: fmtInt(sim.weeks) }] };
}
const SILENT48 = (1 - ALPHA) ** PATHS;
const indepFormula: LiveFormula = {
  result: { label: `szansa „odkrycia” przy ${fmtInt(PATHS)} niezależnych ścieżkach`, value: independentChance(PATHS), text: fmtPct(independentChance(PATHS), 1), tag: 'niezalezne' },
  expr: ['1 −', { label: `${fmtNum(1 - ALPHA)} do potęgi ${fmtInt(PATHS)}`, value: SILENT48, text: fmtFixed(SILENT48, 4) }],
  note: `${fmtNum(1 - ALPHA)} do potęgi ${fmtInt(PATHS)} to szansa, że wszystkie ${fmtInt(PATHS)} testów milczą.`,
};

// ───────────────────────────── predykcja ─────────────────────────────

const SAMPLE_RATE = weeksWithFind(lessonSim(makeEnv(DEFAULT_SEED_79, {})), ALL) / WEEKS;
const predictFinds: PredictTask = {
  kind: 'predykcja', id: PREDICT_FINDS, title: 'jak często coś wyjdzie',
  prompt: `Build nic nie zmienia. Powtarzamy tydzień ${fmtInt(WEEKS)} razy i za każdym razem sprawdzamy wszystkie ${ruleK(PATHS)}. **W jakim odsetku tygodni któraś ścieżka da p < ${fmtNum(ALPHA)}?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    `Jedna ścieżka daje fałszywy alarm w ok. ${fmtPct(ALPHA)} tygodni. Ile jest ścieżek i czy są od siebie niezależne?`,
    `Gdyby ${ruleK(PATHS)} było niezależnych: 1 − ${fmtNum(1 - ALPHA)} do potęgi ${fmtInt(PATHS)}, czyli ${fmtPct(independentChance(PATHS), 1)}. Ale ścieżki liczą się z tych samych sesji.`,
    `Powiązane ścieżki dają mniej niż niezależne (${fmtPct(independentChance(PATHS), 1)}), ale dużo więcej niż jedna (${fmtPct(ALPHA)}). Długa symulacja offline: ok. ${fmtPct(ANCHOR_RATES[3].rate)}.`,
  ],
  explanation: `Ścieżki są powiązane, więc odsetek leży pod ${fmtPct(independentChance(PATHS), 1)}, ale daleko nad ${fmtPct(ALPHA)}: offline ok. ${fmtPct(ANCHOR_RATES[3].rate)} tygodni.`,
  reveal: (answer, state) => {
    const sim = (state as State).sim!, hits = weeksWithFind(sim, ALL), truth = (100 * hits) / sim.weeks;
    const verdict = verdictFind(Number(answer), truth);
    const g = Number(answer);
    const comment = Math.abs(g - ALPHA * 100) <= 3
      ? `${fmtPct(ALPHA)} to szansa dla jednego testu. Tu każdy tydzień ma ${ruleK(PATHS)} — każda to osobna okazja do fałszywego alarmu.`
      : Math.abs(g - independentChance(PATHS) * 100) <= 3
        ? `Tyle dałoby ${fmtInt(PATHS)} niezależnych testów. Ścieżki liczą się z tych samych sesji, więc często mówią to samo — wychodzi mniej.`
        : verdict === 'trafione' ? 'Dobre wyczucie: dużo więcej niż jeden test, mniej niż niezależne testy.'
          : 'Prawda leży między jednym testem a niezależnymi testami — bliżej tych drugich.';
    return { truthText: `${fmtPct(hits / sim.weeks, 1)} (${fmtInt(hits)} z ${weeksOf(sim.weeks)}, w tym losowaniu)`, verdict, comment };
  },
  samples: { correct: Math.round(SAMPLE_RATE * 100), wrong: ALPHA * 100 },
};

// ───────────────────────────── kroki ─────────────────────────────

const setup = (_env: Env): State => ({ phase: 0, test: null, sim: null });

function view(s: State, env: Env): SceneSpec {
  if (s.phase === 5) return { camera: CAM, actors: weeksView(s.sim!), caption: WEEKS_CAPTION };
  if (s.phase === 6) return barsScene(barRates(s.sim!), `Pomarańczowe słupki: symulacja (te same ${fmtInt(WEEKS)} tygodni). Przerywana linia: niezależne testy. Pozioma linia: jeden test.`);
  if (s.phase === 7) return cureView(s, env);
  return treeView(s, stageOf(s.phase));
}

/** Animacja wzrostu drzewa: nowe liście zapalają się po kolei. */
function growFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const a = stageOf(prev.phase), b = stageOf(next.phase);
  const fresh = ALL.filter((k) => inStage(k, b) && !inStage(k, a));
  const upto = Math.floor(phase(t, 0, 0.9) * fresh.length);
  const on = new Set(fresh.slice(0, upto));
  return { camera: CAM, actors: treeActors(treeOptions(next.test, (k) => inStage(k, a) || on.has(k))), caption: TREE_CAPTION };
}

const steps: Array<Step<State>> = [
  {
    id: 'jedna', title: 'Jedna analiza',
    what: (s) => {
      const p = s.test!.p[MAIN];
      return `Tydzień przed i tydzień po wdrożeniu buildu ${BUILD} w Arenie: ${fmtInt(PER_GROUP)} sesji w każdej grupie. Plan: [[test permutacyjny]] dwustronny (${fmtInt(RESAMPLES_TREE)} tasowań) dla średniego czasu klatki, wszystkie sesje, cały tydzień. Wynik w tym tygodniu: p = ${fmtPv(p)}. Liść ścieżki głównej jest ${p < ALPHA ? `fioletowy i świeci — w tym tygodniu przypadek dał p < ${fmtNum(ALPHA)}` : 'niebieski: nic nie wyszło'}.`;
    },
    why: `Tak wygląda analiza z planem: jedno pytanie, jeden test. Build nic nie zmienia (efekt 0 — wie to tylko generator), więc fałszywy alarm zdarza się w ok. ${fmtPct(ALPHA)} tygodni. W kroku ${stepNo('miary')} analityk nie poprzestaje na tym wyniku.`,
    formulas: (s) => [pFormula(s.test!.p[MAIN], RESAMPLES_TREE, `wartość p (${pathName(MAIN)})`)],
    apply: (s, env) => ({ ...s, phase: 1, test: lessonWeek(env).test }),
  },
  {
    id: 'miary', title: '„Może inna miara?”',
    what: (s) => `${s.test!.p[MAIN] < ALPHA ? 'Średnia już coś pokazała, ale analityk chce mocniejszego wyniku i' : 'Średnia nie pokazała zmiany, więc analityk'} sprawdza inne miary z tych samych sesji: medianę, p95 (95. [[percentyl]] czasu klatki) i odsetek sesji z czasem klatki > ${fmtInt(SLOW_MS)} ms. Każda dostaje swój test. ${glowSentence(s.test!, stagePaths(2))} ${bestSentence(s.test!, stagePaths(2))}`,
    why: 'Każda z tych miar jest rozsądna — i to jest sedno problemu. Nie ma jednej „właściwej”, więc łatwo przyjąć tę, która coś pokazała, i zapomnieć o pozostałych.',
    formulas: () => [countFormula(NM, 1, 1)],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 2, lead: 'Z korzenia wyrastają trzy nowe gałęzie miar; każda dostaje swoje p.', frame: growFrame },
  },
  {
    id: 'sprzet', title: '„Może tylko słaby sprzęt?”',
    what: (s) => {
      const k = pathIndex(0, 1, 0), t = s.test!;
      return `Każda miara rozgałęzia się na podgrupy sprzętu: ${fmtList(HARDWARE.map((h) => h.name))}. Słaby sprzęt to ok. ${fmtPct(DEFAULT_BEFORE_AFTER.hardwareShares[0])} sesji; w tym tygodniu ${fmtInt(t.nBefore[k])} przed i ${fmtInt(t.nAfter[k])} po. ${glowSentence(t, stagePaths(3))} ${bestSentence(t, stagePaths(3))}`;
    },
    why: 'Podgrupy są małe, więc ich miary skaczą mocniej od tygodnia do tygodnia — łatwiej o skrajne p. Każda nowa gałąź to kolejna szansa na przypadkowy alarm.',
    formulas: () => [countFormula(NM, NH, 1)],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 2.5, lead: 'Każda miara rozgałęzia się na cztery podgrupy sprzętu.', frame: growFrame },
  },
  {
    id: 'okna', title: '„Może weekend?”',
    what: (s) => {
      const t = s.test!, k = pathIndex(2, 1, 2), { alarms } = summary(t, ALL);
      const road = alarms.length ? `Pomarańczowa, pogrubiona droga prowadzi do liścia z najmniejszym p — to gotowe zdanie do raportu („${pathName(chosenPath(t))}”).` : 'Bez świecącego liścia raportu by nie było — w innym tygodniu wyjdzie inna ścieżka.';
      return `Każda podgrupa rozgałęzia się na trzy okna: ${fmtList(WINDOWS.map((w) => w.name))}. Weekend to ok. ${fmtPct(WEEKEND_SHARE)} sesji: sobota i niedziela mają wagi ${fmtNum(W_SAT)} + ${fmtNum(W_SUN)} = ${fmtNum(W_SAT + W_SUN)} z sumy ${fmtNum(W_SUM)}. Słaby sprzęt w weekend to tylko ${fmtCount(t.nBefore[k], "sesja", "sesje", "sesji")} przed i ${fmtInt(t.nAfter[k])} po. ${glowSentence(t, ALL)} ${road}\n\nTakie drzewo — na każdym rozwidleniu jeden rozsądny wybór analityka — to [[ogród rozwidlających się ścieżek]] (garden of forking paths). Nazwa to kalka z angielskiego: każde rozwidlenie drzewa decyzji otwiera nowe odnogi.`;
    },
    why: `Analityk nie testował ${fmtInt(PATHS)} razy „naraz” — wybierał po drodze, patrząc na dane. Skutek jest ten sam co przy ${fmtInt(SECTORS_7_8)} sektorach z lekcji 7.8: wiele szans na fałszywy alarm, a w raporcie widać tylko jedną. W kroku ${stepNo('tygodnie')} sprawdzimy, jak często tak „coś wychodzi”.`,
    formulas: (s) => {
      const k = chosenPath(s.test!);
      return [countFormula(NM, NH, NW), pFormula(s.test!.p[k], RESAMPLES_TREE, `najmniejsze p (${pathName(k)})`)];
    },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 3, lead: 'Każda podgrupa sprzętu rozgałęzia się na trzy okna dni.', frame: growFrame },
  },
  {
    id: 'tygodnie', title: 'Jak często coś wyjdzie', predict: predictFinds,
    what: (s) => {
      const sim = s.sim!, hits = weeksWithFind(sim, ALL);
      return `Powtarzamy cały tydzień ${fmtInt(WEEKS)} razy w świecie bez efektu: za każdym razem nowe sesje i wszystkie ${ruleK(PATHS)} (${fmtInt(RESAMPLES_SIM)} tasowań na test, żeby zdążyć). Kropka świeci, jeśli któraś ścieżka dała p < ${fmtNum(ALPHA)}. W tym losowaniu: ${findsLabel(hits, sim.weeks)}. Długa symulacja offline daje ok. ${fmtPct(ANCHOR_RATES[3].rate)}.\n\nAnalityk, który próbuje kolejnych ścieżek, aż coś wyjdzie, uprawia [[łowienie wartości p]] (p-hacking) — często nieświadomie, bo każdy krok wydaje się rozsądny.`;
    },
    why: (s) => {
      const r = weeksWithFind(s.sim!, ALL) / s.sim!.weeks;
      return `Przy zerowym efekcie „odkrycie” jest ${r > 0.5 ? 'częstsze niż jego brak' : r === 0.5 ? 'tak samo częste jak jego brak' : 'prawie tak częste jak jego brak'}. Zdanie z raportu nie mówi więc prawie nic. W kroku ${stepNo('dlaczego')}: czemu nie ${fmtPct(independentChance(PATHS), 1)}, jak dla niezależnych testów.`;
    },
    formulas: (s) => [rateFormula(s.sim!)],
    apply: (s, env) => ({ ...s, phase: 5, sim: lessonSim(env) }),
    animate: {
      duration: 4, lead: `Drzewo znika; liczymy ${fmtInt(WEEKS)} tygodni bez efektu, tydzień po tygodniu.`,
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const shown = Math.round(phase(t, 0.15, 1) * WEEKS);
        return { camera: CAM, caption: WEEKS_CAPTION, actors: [
          ...treeActors({ ...treeOptions(prev.test, (k) => inStage(k, 4)), opacity: 1 - phase(t, 0, 0.15) }),
          ...weeksView(next.sim!, shown, phase(t, 0.05, 0.2)),
        ] };
      },
    },
  },
  {
    id: 'dlaczego', title: `Dlaczego nie ${fmtPct(independentChance(PATHS), 1)}`,
    what: (s) => {
      const rates = barRates(s.sim!);
      const under = rates.filter((r, i) => i > 0 && r.rate < independentChance(r.k));
      return `Słupki: odsetek tygodni z „odkryciem”, gdy analityk sprawdza ${fmtList(rates.map((r) => fmtInt(r.k)))} ścieżek (te same ${fmtInt(WEEKS)} tygodni): ${fmtList(rates.map((r) => fmtPct(r.rate, 1)))}. Przerywana linia: 1 − ${fmtNum(1 - ALPHA)} do potęgi liczby ścieżek — tyle wyszłoby, gdyby ścieżki były niezależnymi testami. ${under.length ? `Pod linią ${under.length === 1 ? 'leży słupek' : 'leżą słupki'} dla ${fmtList(under.map((r) => fmtInt(r.k)))} ścieżek.` : 'W tym losowaniu żaden słupek nie leży pod linią.'}`;
    },
    why: 'Ścieżki dzielą te same sesje: mediana i średnia z tych samych danych są powiązane, a słaby sprzęt w weekend to kawałek słabego sprzętu w całym tygodniu. Dlatego to nie są osobne losowania i wychodzi mniej niż dla niezależnych testów. Ale każda ścieżka dokłada trochę szansy: „ścieżki są powiązane” nie ratuje.',
    formulas: () => [indepFormula],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'lekarstwa', title: 'Lekarstwa', controls: ['lek', 'tydzien'],
    what: (s, env) => `Trzy sposoby obrony, do wyboru przełącznikiem „Lekarstwo”:\n\n1. [[plan analizy ustalony z góry]] (pre-registration): zanim spojrzymy w dane, zapisujemy jedną metrykę główną, podgrupę i okno. Drzewo zwija się do jednej ścieżki.\n2. Poprawka Bonferroniego (lekcja 7.8) na wszystkie ścieżki, które *mogły* być sprawdzone — nie tylko na tę jedną z raportu.\n3. [[analiza eksploracyjna]] (exploratory analysis) jako źródło hipotez: znalezisko sprawdzamy na **nowym** tygodniu, tylko tę jedną ścieżkę.\n\n${cureSentence(s, env)}`,
    why: 'Szukać wolno — byle nie ogłaszać znaleziska jako wyniku testu. Plan chroni wynik główny, poprawka płaci za wszystkie możliwe ścieżki, a nowy tydzień oddziela szukanie od potwierdzania.',
    formulas: (s, env) => cureFormula(s, env),
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const r = weeksWithFind(s.sim!, ALL) / s.sim!.weeks;
      return `Za zdaniem z raportu stoi kilkaset możliwych ścieżek: miara × sprzęt × okno × strefa (dokładną liczbę policzysz w zadaniu 1). Już przy ${fmtCountCase(PATHS, "ścieżce", "ścieżkach")}, w tygodniach bez efektu, „odkrycie” wyszło w ${fmtPct(r, 1)} tygodni (w tym losowaniu; offline ok. ${fmtPct(ANCHOR_RATES[3].rate)}) — ${krotnie(r / ALPHA)} częściej niż ${fmtPct(ALPHA)} dla jednego testu. Wynik „${pathName(pathIndex(2, 1, 2))}, p = ${fmtNum(REPORT_P)}” to hipoteza do sprawdzenia na nowym tygodniu, nie odkrycie.`;
    },
    why: 'To odpowiedź na pytanie lekcji. W raporcie podaj, ile ścieżek przejrzano, i oznacz takie wyniki jako eksploracyjne, dopóki nie potwierdzi ich nowy okres.',
    formulas: (s) => [rateFormula(s.sim!)],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const params: ParamDef[] = [
  { id: 'lek', label: 'Lekarstwo', kind: 'choice', default: 'plan', options: [
    { value: 'plan', label: 'plan ustalony z góry' },
    { value: 'bonf', label: `poprawka na ${ruleK(PATHS)}` },
    { value: 'nowy', label: 'nowy tydzień dla wybranej ścieżki' },
    { value: 'brak', label: 'bez lekarstwa' },
  ] },
  { id: 'tydzien', label: 'Nowy tydzień nr', kind: 'slider', default: 1, min: 1, max: 20, step: 1, format: (v) => fmtInt(v) },
];

const lesson: Lesson<State> = {
  id: '7.9', title: 'Ile analiz kryje się w jednym zdaniu raportu?', part: 7, level: 'rdzeń', requires: ['7.8'], defaultSeed: DEFAULT_SEED_79,
  question: `Raport tygodniowy: „Build ${BUILD} poprawił **p95** czasu klatki na **słabym sprzęcie** w **weekendy** w **Arenie** (p = ${fmtNum(REPORT_P)})”. Nikt nie testował ${fmtInt(SECTORS_7_8)} sektorów naraz — to jedna liczba. Ile analiz naprawdę kryje się za tym zdaniem i jaka jest szansa, że przy zerowym efekcie da się „znaleźć” coś takiego?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
