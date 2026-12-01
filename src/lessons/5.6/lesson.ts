/**
 * LEKCJA 5.6 „Losować zdarzenia, sesje czy użytkowników?” — poziom losowania (część 5).
 *
 * Układ plików: model.ts (dzień Stacji, próby na trzech poziomach, metryki), scene.ts (siatka ramek, klocków
 * i kropek, panel metryk, pasy prób), lesson.ts (stan, osiem kroków, obraz, animacje — ten plik),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + populacja + trzy surowe próby 10% (zdarzeń, sesji, użytkowników) + w kroku 7 wyniki 100 prób na
 * każdym poziomie. Liczby we wzorach liczone z tych tablic (metricsOf) albo ze stałych z model.ts.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, Env, LabelItem, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AVG_K,
  FUNNEL_CHANCE,
  FUNNEL_COUNTS,
  HOURS,
  LEVELS,
  P_MAIN,
  RETURN_CHANCE,
  SESSIONS,
  STEP_ORDER,
  STREAM_SAMPLE,
  STREAM_TRIALS,
  TRIALS,
  USERS,
  USER_PLAN,
  drawSample,
  expectedVisibleUsers,
  frameTrials,
  fullSample,
  funnelSteps,
  metricsOf,
  populationFor,
  ratio,
  spread,
  stepNo,
  type Level,
  type Metrics,
  type Population,
  type Sample,
  type StepId,
} from './model';
import {
  CAM_MAIN,
  GRID,
  GRID_BOTTOM,
  LEVEL_GEN,
  SCENE_SESSIONS,
  SCENE_USERS,
  fadeItems,
  gridActors,
  gridItems,
  label,
  ms3,
  panelActors,
  pct1,
  pct2,
  prob,
  sesji,
  stripActors,
  sweepItems,
  uzytkownikow,
  zdarzen,
  type GridItems,
  type Readline,
  type StripBox,
  type StripRow,
  type SweepCache,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  pop: Population;
  /** Próby 10%: zdarzeń, sesji i użytkowników (z jednego strumienia, osobne potomki). */
  ev: Sample;
  ses: Sample;
  usr: Sample;
  /** Krok 7: wyniki TRIALS prób średniego czasu klatki na każdym poziomie. */
  trials: Record<Level, number[]> | null;
}

/** Id predykcji z kroku 3. */
export const PREDICT_FUNNEL = '5.6-p-lejek';

function setup(env: Env): State {
  const pop = populationFor(env);
  const r = env.rng(STREAM_SAMPLE);
  const ev = drawSample(pop, 'zdarzenia', P_MAIN, r.fork());
  const ses = drawSample(pop, 'sesje', P_MAIN, r.fork());
  const usr = drawSample(pop, 'uzytkownicy', P_MAIN, r.fork());
  return { phase: 'pytanie', pop, ev, ses, usr, trials: null };
}

const metricsCache = new WeakMap<Sample, Metrics>();
export function metrics(pop: Population, smp: Sample): Metrics {
  const hit = metricsCache.get(smp);
  if (hit) return hit;
  const m = metricsOf(pop, smp);
  metricsCache.set(smp, m);
  return m;
}
const fullCache = new WeakMap<Population, Metrics>();
export function fullMetrics(pop: Population): Metrics {
  const hit = fullCache.get(pop);
  if (hit) return hit;
  const m = metricsOf(pop, fullSample(pop));
  fullCache.set(pop, m);
  return m;
}

/** Próba pokazywana w danej fazie (null = pełne dane). */
export function sampleFor(s: State): Sample | null {
  switch (s.phase) {
    case 'zdarzenia':
    case 'lejek':
      return s.ev;
    case 'sesje':
    case 'na-uzytkownika':
      return s.ses;
    case 'uzytkownicy':
    case 'odpowiedz':
      return s.usr;
    default:
      return null;
  }
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const P = fmtNum(P_MAIN, 2);
const Q = fmtNum(1 - P_MAIN, 2);
const PP = fmtPct(P_MAIN);
const spuOf = (m: Metrics): number => ratio(m.sessions, m.users);
const retOf = (m: Metrics): number => ratio(m.back, m.users);
const errOf = (m: Metrics): number => ratio(m.err, m.ev);
const perHour = (m: Metrics, p: number): number => m.ev / p / HOURS;
const pair = (a: string, b: string): string => `pełne ${a} · próba ${b}`;
const r2 = (x: number): number => Math.round(x * 100) / 100;

// ───────────────────────────── obraz ─────────────────────────────

function panelLines(s: State): Readline[] {
  const full = fullMetrics(s.pop);
  const smp = sampleFor(s);
  const m = smp ? metrics(s.pop, smp) : null;
  const spu: Readline = { key: 'spu', title: 'sesji na użytkownika', text: m ? pair(fmtFixed(spuOf(full), 2), fmtFixed(spuOf(m), 2)) : `pełne ${fmtFixed(spuOf(full), 2)}`, tag: 'spu' };
  const ret: Readline = { key: 'ret', title: 'powroty następnego dnia', text: m ? pair(pct1(retOf(full)), pct1(retOf(m))) : `pełne ${pct1(retOf(full))}`, tag: 'powroty' };
  const err: Readline = { key: 'err', title: 'błędy wśród zdarzeń', text: m ? pair(pct2(errOf(full)), pct2(errOf(m))) : `pełne ${pct2(errOf(full))}`, tag: 'bledy' };
  const hour: Readline = { key: 'hour', title: 'zdarzeń na godzinę', text: m ? pair(fmtInt(perHour(full, 1)), fmtInt(perHour(m, P_MAIN))) : `pełne ${fmtInt(perHour(full, 1))}`, tag: 'godzina' };
  switch (s.phase) {
    case 'zdarzenia':
    case 'lejek':
      return [err, hour];
    case 'sesje':
      return [err];
    case 'na-uzytkownika':
      return [spu, ret];
    case 'cena':
      return [];
    default:
      return [spu, ret, err];
  }
}

function panelFor(s: State, opacity = 1): ActorSpec[] {
  const full = funnelSteps(fullMetrics(s.pop));
  const smp = sampleFor(s);
  const showSample = smp !== null && s.phase !== 'zdarzenia';
  return panelActors({
    full,
    sample: showSample ? funnelSteps(metrics(s.pop, smp)) : null,
    lines: panelLines(s),
    opacity,
    noFunnel: s.phase === 'cena',
  });
}

const GRID_TITLE = `fragment dnia: ${uzytkownikow(SCENE_USERS)}, ${sesji(SCENE_SESSIONS)}`;
const LEVEL_Y = GRID_BOTTOM - 0.7;
const GRID_MID = (GRID.x0 + GRID.x1) / 2;

function titleLabels(s: State, opacity = 1): LabelItem[] {
  const smp = sampleFor(s);
  const out: LabelItem[] = [];
  if (s.phase === 'cena') {
    out.push(label('tytul', [GRID_MID, 10.35, 0], `${prob(TRIALS)} ${PP} na każdym poziomie`, { style: 'title', keepLit: true }));
    return out;
  }
  out.push(label('tytul', [GRID_MID, 10.35, 0], GRID_TITLE, { style: 'title', opacity, keepLit: true }));
  const lv = smp?.level;
  const text = lv && lv !== 'pelne' ? `losowanie: ${PP} ${LEVEL_GEN[lv]}` : 'pełne dane, bez losowania';
  out.push(label('poziom', [GRID_MID, LEVEL_Y, 0], text, { style: 'value', color: lv && lv !== 'pelne' ? 'orange' : 'blue', opacity, keepLit: true }));
  return out;
}

/** Pasy kroku 7: po TRIALS wyników na poziom. */
export const STRIP_BOX: StripBox = { x0: -10.6, x1: 3.4, y0: 6.6, step: 3.5, noteX: 4.2, axisTitle: 'średni czas klatki z próby (ms)' };

function stripRows(s: State): StripRow[] {
  if (!s.trials) return [];
  return LEVELS.map((lv) => ({ key: lv, title: `${PP} ${LEVEL_GEN[lv]}`, values: s.trials![lv], note: `rozrzut ${ms3(spread(s.trials![lv]))}`, tag: `rozrzut-${lv}` }));
}
const frameTick = (v: number): string => ms3(v);
const frameTruth = (s: State): number => {
  const f = fullMetrics(s.pop);
  return ratio(f.frameSum, f.frameN);
};

const CAPTIONS: Record<Phase, string> = {
  pytanie: 'Ramka = użytkownik, klocek = sesja, kropka = zdarzenie lejka (od lewej: wejście do Galerii, wejście do Warsztatu, ukończone zadanie). Wszystko niebieskie: pełne dane.',
  pietra: 'Trzy piętra danych: ramki (użytkownicy), klocki (sesje), kropki (zdarzenia). Z prawej panel metryk z pełnych danych.',
  zdarzenia: `Pomarańczowe kropki zostały w próbie ${PP} zdarzeń, blade wypadły. Klocki i ramki zostają niebieskie: o sesjach i użytkownikach nikt nie decydował.`,
  lejek: 'Panel: niebieski pasek — pełne dane, pomarańczowy — próba zdarzeń. Sesje z dwiema pomarańczowymi kropkami są rzadkie.',
  sesje: `Próba ${PP} sesji: pomarańczowe klocki zostały w całości, z wszystkimi kropkami; blade wypadły w całości.`,
  'na-uzytkownika': 'Ta sama próba sesji. Ramka z jednym pomarańczowym klockiem wygląda w próbie jak użytkownik z jedną sesją.',
  uzytkownicy: `Próba ${PP} użytkowników: pomarańczowe ramki zostały ze wszystkimi sesjami i zdarzeniami, blade wypadły w całości.`,
  cena: 'Każda kropka to średni czas klatki z jednej próby. Przerywana kreska — pełne dane. Im wyższy poziom, tym szerzej rozsypane kropki.',
  odpowiedz: `Tabela: każda metryka z pełnych danych i z trzech prób po ${PP}. Pod tabelą zostaje próba użytkowników.`,
};

function sceneOf(s: State, grid: GridItems, opts: { panelOpacity?: number; titleOpacity?: number; shown?: number; stripOpacity?: number } = {}): SceneSpec {
  const rows = s.phase === 'cena' ? stripRows(s) : [];
  const actors: ActorSpec[] = [
    ...gridActors(grid),
    ...panelFor(s, opts.panelOpacity ?? 1),
    ...stripActors(rows, frameTruth(s), STRIP_BOX, frameTick, opts.shown ?? Infinity, opts.stripOpacity ?? 1),
    { kind: 'labels', id: 'podpisy', items: titleLabels(s, opts.titleOpacity ?? 1) },
  ];
  const spec: SceneSpec = { camera: CAM_MAIN, actors, caption: CAPTIONS[s.phase] };
  if (s.phase === 'odpowiedz') spec.overlays = [answerTable(s)];
  return spec;
}

const EMPTY_GRID: GridItems = { frames: [], blocks: [], dots: [] };

function view(s: State): SceneSpec {
  return sceneOf(s, s.phase === 'cena' ? EMPTY_GRID : gridItems(s.pop, sampleFor(s)));
}

/** Krok 8: tabela odpowiedzi — metryki z pełnych danych i z trzech prób. */
function answerTable(s: State): OverlaySpec {
  const full = fullMetrics(s.pop);
  const ms = [s.ev, s.ses, s.usr].map((x) => metrics(s.pop, x));
  const row = (header: string, unit: string, lowest: string, f: (m: Metrics) => string): { header: string; cells: Array<{ text: string; strong?: boolean }> } => ({
    header,
    cells: [{ text: unit }, { text: lowest, strong: true }, { text: f(full) }, ...ms.map((m) => ({ text: f(m) }))],
  });
  return {
    kind: 'table',
    id: 'odpowiedz',
    placement: 'full',
    title: `Która metryka przeżywa które losowanie (szansa ${PP})`,
    columns: ['metryka', 'liczona na', 'najniższy poziom', 'pełne dane', `${PP} zdarzeń`, `${PP} sesji`, `${PP} użytkowników`],
    rows: [
      row('błędy wśród zdarzeń', 'zdarzenie', 'zdarzenia', (m) => pct2(errOf(m))),
      row('lejek: Galeria → Warsztat', 'sesję', 'sesje', (m) => pct1(funnelSteps(m)[1])),
      row('lejek: Warsztat → zadanie', 'sesję', 'sesje', (m) => pct1(funnelSteps(m)[2])),
      row('sesji na użytkownika', 'użytkownika', 'użytkownicy', (m) => fmtFixed(spuOf(m), 2)),
      row('powroty następnego dnia', 'użytkownika', 'użytkownicy', (m) => pct1(retOf(m))),
    ],
  };
}

// ───────────────────────────── animacje ─────────────────────────────

let sweepMemo: { prev: State; next: State; c: SweepCache } | null = null;
function sweepCache(prev: State, next: State): SweepCache {
  if (sweepMemo && sweepMemo.prev === prev && sweepMemo.next === next) return sweepMemo.c;
  const c = { a: gridItems(prev.pop, sampleFor(prev)), f: gridItems(next.pop, null), b: gridItems(next.pop, sampleFor(next)) };
  sweepMemo = { prev, next, c };
  return c;
}

function sweepFrame(unit: Level) {
  return (prev: State, next: State, t: number): SceneSpec => {
    if (t <= 0) return view(prev);
    if (t >= 1) return view(next);
    const grid = sweepItems(sweepCache(prev, next), t, unit);
    // panel i podpisy: do połowy stare, potem nowe
    return sceneOf(t < 0.5 ? prev : next, grid);
  };
}

function strainFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const fade = 1 - phase(t, 0, 0.3);
  if (fade > 0) return sceneOf(prev, fadeItems(gridItems(prev.pop, sampleFor(prev)), fade), { panelOpacity: fade, titleOpacity: fade });
  return sceneOf(next, EMPTY_GRID, { shown: Math.floor(phase(t, 0.3, 0.95) * TRIALS), stripOpacity: 1 });
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const intTerm = (label: string, n: number, tag?: string) => term(label, n, fmtInt(n), tag);
const pTerm = term('szansa zachowania', P_MAIN, P);

function convFormula(name: string, num: [string, number, string], den: [string, number, string], tag: string): LiveFormula {
  const v = ratio(num[1], den[1]);
  return { result: term(name, v, pct1(v), tag), expr: [intTerm(num[0], num[1], num[2]), '/', intTerm(den[0], den[1], den[2])] };
}

// ───────────────────────────── predykcja (krok 3) ─────────────────────────────

const MAX_K = Math.max(...USER_PLAN.map((c) => c.k));

/** Komentarz do trafionej predykcji lejka (oba argumenty w procentach): o szumie tylko, gdy pokazane liczby się różnią. */
export function funnelHitComment(expectedPct: number, gotPct: number): string {
  const same = fmtFixed(expectedPct, 1) === fmtFixed(gotPct, 1);
  const e = fmtNum(expectedPct, 1);
  return same
    ? `Trafione. Rachunek bez losowania daje ${e}%, ta próba też ${fmtFixed(gotPct, 1)}%.`
    : `Trafione. Rachunek bez losowania daje ${e}%, ta próba — ${fmtFixed(gotPct, 1)}%: różnica to zwykły szum losowania.`;
}

const FULL_GW = FUNNEL_CHANCE[1];
const EXPECT_GW = FULL_GW * P_MAIN;

const predictFunnel: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_FUNNEL,
  title: 'lejek z próby zdarzeń',
  prompt: `W pełnych danych ${fmtPct(FULL_GW)} sesji z wejściem do Galerii dociera też do Warsztatu. Mamy próbę ${PP} zdarzeń.\n\n**Ile procent sesji, które w próbie mają wejście do Galerii, pokaże w próbie także wejście do Warsztatu?**`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Każde zdarzenie trafiło do próby osobno. Co musi się stać, żeby sesja pokazała w próbie oba kroki lejka?',
    `Sesja z Galerii, która naprawdę dotarła do Warsztatu, ma w pełnych danych dwa zdarzenia. Każde przeżywa z szansą ${P}, niezależnie od drugiego.`,
    `Sesje z wejściem do Galerii w próbie: ${fmtInt(FUNNEL_COUNTS[0])} × ${P} = ${fmtInt(FUNNEL_COUNTS[0] * P_MAIN)}. Sesje z oboma zdarzeniami: ${fmtInt(FUNNEL_COUNTS[1])} × ${P} × ${P} = ${fmtInt(FUNNEL_COUNTS[1] * P_MAIN * P_MAIN)}. Przejście: ${fmtInt(FUNNEL_COUNTS[1] * P_MAIN * P_MAIN)} / ${fmtInt(FUNNEL_COUNTS[0] * P_MAIN)} = ${fmtPct(EXPECT_GW)}.`,
  ],
  explanation: `Sesja pokazuje przejście tylko wtedy, gdy przeżyją oba jej zdarzenia. Dlatego pozorne przejście = prawdziwe przejście × szansa = ${fmtPct(FULL_GW)} × ${P} = ${fmtPct(EXPECT_GW)}.`,
  reveal(answer, state) {
    const s = state as State;
    const m = metrics(s.pop, s.ev);
    const truth = ratio(m.gw, m.g) * 100;
    const g = Number(answer);
    const miss = Math.min(Math.abs(g - EXPECT_GW * 100), Math.abs(g - truth));
    const verdict = miss <= 2 ? 'trafione' : miss <= 10 ? 'blisko' : 'daleko';
    let comment: string;
    if (verdict === 'trafione') {
      comment = funnelHitComment(EXPECT_GW * 100, truth);
    } else if (Math.abs(g - FULL_GW * 100) <= 5) {
      comment = `${fmtPct(FULL_GW)} to najczęstsza odpowiedź: zakłada, że zdarzenia jednej sesji wypadają z próby razem. Tu każde zdarzenie losowało osobno, więc oba przeżywają rzadko.`;
    } else if (g > truth) {
      comment = 'Za dużo. Sesja pokaże oba kroki tylko wtedy, gdy przeżyją oba jej zdarzenia — każde osobno.';
    } else {
      comment = `Za mało. Sesje z Galerii też przeszły przez sito ${PP} — mianownik zmalał tak samo jak licznik, tylko raz.`;
    }
    return { truthText: `${fmtFixed(truth, 1)}% (${fmtInt(m.gw)} z ${fmtInt(m.g)} sesji)`, verdict, comment };
  },
  samples: { correct: Math.round(EXPECT_GW * 1000) / 10, wrong: FULL_GW * 100 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'pietra',
    title: 'Trzy piętra danych',
    what: (s) => {
      const f = fullMetrics(s.pop);
      return `Na scenie fragment jednego dnia Stacji: ${uzytkownikow(SCENE_USERS)} jako ramki, w nich ich ${sesji(SCENE_SESSIONS)} jako klocki, a w klockach kropki — zdarzenia lejka: wejście do Galerii, wejście do Warsztatu, ukończone zadanie (od lewej, w kolejności czasu). Zwykłych zdarzeń (interakcji, błędów) na obrazku nie ma, choć to większość tabeli. Cały dzień to ${sesji(SESSIONS)}, ${uzytkownikow(USERS)} i ${zdarzen(f.ev)}.`;
    },
    why: () =>
      `Ten sam ruch zapisuje się na trzech piętrach: wiersz może być zdarzeniem, sesją albo użytkownikiem — to [[poziom szczegółowości tabeli]] (grain) z lekcji 0.3. Próbę ${PP} da się brać na każdym piętrze. To, na którym piętrze zapada decyzja „bierzemy albo nie”, nazywamy [[poziom losowania|poziomem losowania]] (sampling level). Zaczynamy od najniższego piętra — zdarzeń, bo to tabela, która rośnie za szybko.`,
    formulas: (s) => {
      const f = fullMetrics(s.pop);
      return [
        { result: term('średnio zdarzeń na sesję', f.ev / f.sessions, fmtFixed(f.ev / f.sessions, 2)), expr: [intTerm('wszystkie zdarzenia', f.ev, 'zdarzenia'), '/', intTerm('wszystkie sesje', f.sessions, 'sesje')] },
        { result: term('średnio sesji na użytkownika', f.sessions / f.users, fmtFixed(f.sessions / f.users, 2), 'spu'), expr: [intTerm('wszystkie sesje', f.sessions, 'sesje'), '/', intTerm('wszyscy użytkownicy', f.users, 'uzytkownicy')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'pietra' }),
  },
  {
    id: 'zdarzenia',
    title: `Losujemy ${PP} zdarzeń`,
    what: (s) => {
      const f = fullMetrics(s.pop);
      const m = metrics(s.pop, s.ev);
      return `Każde zdarzenie dnia — także każda kropka na scenie — niezależnie od innych trafia do próby z szansą ${PP}. Pomarańczowe kropki zostały, blade wypadły. Z ${fmtCountCase(f.ev, 'zdarzenia', 'zdarzeń')} ${verbFor(m.ev, 'zostało', 'zostały', 'zostało')} ${fmtInt(m.ev)}. Odsetek błędów wśród zdarzeń: w pełnych danych ${pct2(errOf(f))}, w próbie ${pct2(errOf(m))}.`;
    },
    why: () =>
      `Ta metryka liczy się „na zdarzenie”: licznik i mianownik to zdarzenia, a każde zdarzenie miało tę samą szansę. Dla niej próba zdarzeń jest zwykłą próbą losową, więc wynik zgadza się z pełnymi danymi z dokładnością do szumu losowania. Tak samo liczba zdarzeń na godzinę: po podzieleniu przez szansę wraca do skali całego dnia. Niektóre metryki przeżywają więc losowanie zdarzeń. Następny krok sprawdza lejek, który liczy się na sesjach.`,
    formulas: (s) => {
      const f = fullMetrics(s.pop);
      const m = metrics(s.pop, s.ev);
      const e = errOf(m);
      const h = perHour(m, P_MAIN);
      return [
        {
          result: term('odsetek błędów w próbie', e, pct2(e), 'bledy'),
          expr: [intTerm('błędy w próbie', m.err, 'bledy'), '/', intTerm('zdarzenia w próbie', m.ev, 'zdarzenie-w-probie')],
          note: `W pełnych danych: ${fmtInt(f.err)} / ${fmtInt(f.ev)} = ${pct2(errOf(f))}.`,
        },
        {
          result: term('zdarzeń na godzinę (oszacowanie z próby)', h, fmtInt(h), 'godzina'),
          expr: [intTerm('zdarzenia w próbie', m.ev, 'zdarzenie-w-probie'), '/', pTerm, '/', intTerm('godziny w dniu', HOURS)],
          note: `W pełnych danych: ${fmtInt(f.ev)} / ${fmtInt(HOURS)} = ${fmtInt(perHour(f, 1))}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'zdarzenia' }),
    animate: { duration: 4, frame: sweepFrame('zdarzenia'), lead: `Każde zdarzenie osobno losuje, czy zostaje w próbie: szansa ${PP}.` },
  },
  {
    id: 'lejek',
    title: 'Lejek z próby zdarzeń',
    predict: predictFunnel,
    what: (s) => {
      const m = metrics(s.pop, s.ev);
      const [g0, gw] = funnelSteps(m);
      return `Liczymy lejek tak, jak liczy go zapytanie na tabeli zdarzeń: sesja „była w Galerii”, jeśli w próbie jest jej zdarzenie wejścia do Galerii. Sesje z wejściem do Galerii w próbie: ${fmtInt(m.g)}. Z nich z wejściem do Warsztatu: tylko ${fmtInt(m.gw)}, czyli ${pct1(gw)} zamiast ${pct1(FULL_GW)}. Nawet pierwszy pasek kłamie: widocznych sesji jest prawie tyle co wszystkich (każda ma kilkadziesiąt zdarzeń), a wejście do Galerii ma w próbie tylko ${pct1(g0)} z nich.`;
    },
    why: () =>
      `Sesja pokaże oba kroki tylko wtedy, gdy przeżyją OBA jej zdarzenia: każde osobno z szansą ${P}, razem ${P} × ${P} = ${fmtNum(P_MAIN * P_MAIN, 3)}. Losowanie zdarzeń rozrywa sesję na kawałki, a lejek potrzebuje całego łańcucha zdarzeń jednej sesji. Stąd pozorne przejście = prawdziwe przejście × szansa: ${fmtPct(FULL_GW)} × ${P} = ${fmtPct(EXPECT_GW)}. Skoro lejek liczy się na sesjach, w następnym kroku losujemy całe sesje.`,
    formulas: (s) => {
      const m = metrics(s.pop, s.ev);
      const [c0, c1, c2] = FUNNEL_COUNTS;
      return [
        {
          ...convFormula('pozorne przejście Galeria → Warsztat', ['sesje z oboma zdarzeniami w próbie', m.gw, 'warsztat'], ['sesje z wejściem do Galerii w próbie', m.g, 'galeria'], 'warsztat-proba'),
          note: `Rachunek bez losowania: (${fmtInt(c1)} × ${P} × ${P}) / (${fmtInt(c0)} × ${P}) = ${fmtInt(c1 * P_MAIN * P_MAIN)} / ${fmtInt(c0 * P_MAIN)} = ${fmtPct(c1 * P_MAIN * P_MAIN / (c0 * P_MAIN))}.`,
        },
        {
          ...convFormula('pozorne przejście Warsztat → zadanie', ['sesje z Warsztatem i zadaniem w próbie', m.wt, 'zadanie'], ['sesje z wejściem do Warsztatu w próbie', m.w, 'warsztat'], 'zadanie-proba'),
          note: `Rachunek bez losowania: (${fmtInt(c2)} × ${P} × ${P}) / (${fmtInt(c1)} × ${P}) = ${fmtInt(c2 * P_MAIN * P_MAIN)} / ${fmtInt(c1 * P_MAIN)} = ${fmtPct(c2 * P_MAIN * P_MAIN / (c1 * P_MAIN))}, zamiast ${fmtPct(FUNNEL_CHANCE[2])}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'lejek' }),
  },
  {
    id: 'sesje',
    title: `Losujemy ${PP} sesji`,
    what: (s) => {
      const m = metrics(s.pop, s.ses);
      const [, a, b] = funnelSteps(m);
      return `Teraz każda sesja z szansą ${PP} trafia do próby w całości, ze wszystkimi swoimi zdarzeniami. W próbie: ${sesji(m.sessions)}, z nich z wejściem do Galerii ${fmtInt(m.g)}, a z Galerią i Warsztatem ${fmtInt(m.gw)}. Z ${fmtCountCase(m.w, 'sesji', 'sesji')} z Warsztatu zadanie ${verbFor(m.wt, 'ukończyła', 'ukończyły', 'ukończyło')} ${fmtInt(m.wt)}. Przejścia: ${pct1(a)} i ${pct1(b)} — wokół ${pct1(FUNNEL_CHANCE[1])} i ${pct1(FUNNEL_CHANCE[2])} z pełnych danych, z rozrzutem losowym.`;
    },
    why: () =>
      `Lejek liczy się „na sesję”: pytanie brzmi, jaka część sesji przeszła dalej. Zachowana sesja ma swój łańcuch zdarzeń w komplecie, więc przejścia liczymy jak w pełnych danych, tylko na mniejszej liczbie sesji. Oczekiwane liczby: ${FUNNEL_COUNTS.map((c) => fmtInt(c * P_MAIN)).join(' → ')}. Pytanie z początku dotyczy jednak też użytkowników. Następny krok sprawdza, co ta sama próba sesji mówi o nich.`,
    formulas: (s) => {
      const m = metrics(s.pop, s.ses);
      return [
        {
          ...convFormula('przejście Galeria → Warsztat w próbie sesji', ['sesje z Galerią i Warsztatem', m.gw, 'warsztat'], ['sesje z Galerią', m.g, 'galeria'], 'warsztat-proba'),
          note: `Bez losowania: ${fmtInt(FUNNEL_COUNTS[1] * P_MAIN)} / ${fmtInt(FUNNEL_COUNTS[0] * P_MAIN)} = ${fmtPct(FUNNEL_CHANCE[1])}.`,
        },
        {
          ...convFormula('przejście Warsztat → zadanie w próbie sesji', ['sesje z Warsztatem i zadaniem', m.wt, 'zadanie'], ['sesje z Warsztatem', m.w, 'warsztat'], 'zadanie-proba'),
          note: `Bez losowania: ${fmtInt(FUNNEL_COUNTS[2] * P_MAIN)} / ${fmtInt(FUNNEL_COUNTS[1] * P_MAIN)} = ${fmtPct(FUNNEL_CHANCE[2])}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'sesje' }),
    animate: { duration: 4, frame: sweepFrame('sesje'), lead: 'Teraz los rzucamy raz na sesję: cały klocek zostaje albo wypada razem ze wszystkimi kropkami.' },
  },
  {
    id: 'na-uzytkownika',
    title: 'Ale „na użytkownika” się psuje',
    what: (s) => {
      const f = fullMetrics(s.pop);
      const m = metrics(s.pop, s.ses);
      const fewer = m.back > 0 ? ` — ${krotnie(retOf(f) / retOf(m))} mniej` : '';
      return `Ta sama próba sesji, inne pytania. Sesji na użytkownika: w pełnych danych ${fmtFixed(spuOf(f), 2)}, w próbie ${fmtFixed(spuOf(m), 2)}. Powroty następnego dnia (jaka część użytkowników z dzisiejszą sesją ma też sesję jutro): w pełnych danych ${pct1(retOf(f))}, w próbie ${pct1(retOf(m))}${fewer}.`;
    },
    why: () => {
      const vis = r2(1 - (1 - P_MAIN) ** AVG_K);
      return `Użytkownik wpada do próby, gdy zostanie choć jedna jego sesja, a widzimy tylko te sesje, które przeżyły. Dla użytkownika z ${fmtInt(AVG_K)} sesjami (tyle wynosi średnia) szansa, że zostanie choć jedna, to ${fmtFixed(vis, 2)}, a średnio zostaje ${fmtNum(AVG_K * P_MAIN, 2)} sesji — więc taki widoczny użytkownik ma średnio ok. ${fmtFixed((AVG_K * P_MAIN) / vis, 2)} sesji (wzory obok). W całym rozkładzie wychodzi więcej, ${fmtFixed((SESSIONS * P_MAIN) / expectedVisibleUsers(P_MAIN), 2)}: bardzo aktywni użytkownicy (np. ${fmtInt(MAX_K)} sesji) są widoczni prawie na pewno i zostaje im po kilka sesji. Z powrotami jest gorzej: w tym świecie powracający użytkownik gra jutro jedną sesję, a ta zostaje w próbie tylko z szansą ${PP}. Stąd powroty spadają mniej więcej do jednej dziesiątej. Metryka liczona „na użytkownika” potrzebuje całych użytkowników — następny krok ich losuje.`;
    },
    formulas: (s) => {
      const m = metrics(s.pop, s.ses);
      const vis = 1 - (1 - P_MAIN) ** AVG_K;
      const visShown = r2(vis);
      const keptShown = AVG_K * P_MAIN;
      const expUsers = expectedVisibleUsers(P_MAIN);
      const expUsersShown = Math.round(expUsers * 10) / 10;
      const expSes = SESSIONS * P_MAIN;
      const f = fullMetrics(s.pop);
      return [
        {
          result: term('sesji na użytkownika w próbie sesji', spuOf(m), fmtFixed(spuOf(m), 2), 'spu'),
          expr: [intTerm('sesje w próbie', m.sessions, 'sesja-w-probie'), '/', intTerm('użytkownicy z choć jedną sesją w próbie', m.users, 'uzytkownicy')],
        },
        {
          result: term(`szansa, że zostanie choć jedna z ${fmtInt(AVG_K)} sesji`, vis, fmtFixed(vis, 2)),
          expr: ['1', '−', term('szansa odrzucenia sesji', 1 - P_MAIN, Q), 'do potęgi', intTerm('sesje użytkownika', AVG_K)],
        },
        {
          result: term(`średnio sesji widocznego użytkownika z ${fmtInt(AVG_K)} sesjami`, keptShown / visShown, fmtFixed(keptShown / visShown, 2)),
          expr: [term('średnio zachowane sesje', keptShown, fmtNum(keptShown, 2)), '/', term('szansa, że zostanie choć jedna', visShown, fmtFixed(visShown, 2))],
          note: `Średnio zachowane sesje: ${fmtInt(AVG_K)} × ${P} = ${fmtNum(keptShown, 2)}.`,
        },
        {
          result: term('oczekiwana średnia dla całego rozkładu', expSes / expUsersShown, fmtFixed(expSes / expUsersShown, 2)),
          expr: [intTerm('oczekiwane sesje w próbie', expSes), '/', term('oczekiwani widoczni użytkownicy', expUsersShown, fmtFixed(expUsersShown, 1))],
          note: `Oczekiwani widoczni użytkownicy: suma po grupach użytkowników (liczba użytkowników × (1 − ${Q} do potęgi liczby ich sesji)). Tę liczbę próba ma trafiać średnio.`,
        },
        {
          result: term('powroty w próbie sesji', retOf(m), pct1(retOf(m)), 'powroty'),
          expr: [intTerm('użytkownicy widoczni dziś i jutro', m.back, 'powroty'), '/', intTerm('użytkownicy widoczni dziś', m.users, 'uzytkownicy')],
          note: `W pełnych danych: ${fmtInt(f.back)} / ${fmtInt(f.users)} = ${pct1(retOf(f))}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'na-uzytkownika' }),
  },
  {
    id: 'uzytkownicy',
    title: `Losujemy ${PP} użytkowników`,
    what: (s) => {
      const m = metrics(s.pop, s.usr);
      const [, a, b] = funnelSteps(m);
      return `Każdy użytkownik z szansą ${PP} trafia do próby ze wszystkimi sesjami z obu dni. Próba ma ${fmtCountCase(m.users, 'użytkownika', 'użytkowników')} i ${fmtCount(m.sessions, 'sesję', 'sesje', 'sesji')}. Przejścia lejka: ${pct1(a)} i ${pct1(b)}; sesji na użytkownika ${fmtFixed(spuOf(m), 2)}; powroty ${pct1(retOf(m))}. Żadna z tych liczb nie jest już systematycznie przesunięta: różnice wobec pełnych danych to rozrzut losowy — przy ok. ${fmtInt(USERS * P_MAIN)} użytkownikach spory.`;
    },
    why: () =>
      `Zachowany użytkownik ma wszystkie swoje sesje, więc sesje na użytkownika i powroty liczą się jak w pełnych danych. Zachowana sesja ma wszystkie zdarzenia, więc lejek też. Reguła do zapamiętania: poziom losowania musi być co najmniej tak wysoki jak jednostka, „na którą” liczona jest metryka. Mówiąc słowami z lekcji 5.5: [[jednostka losowania]] (sampling unit) nie może być mniejsza niż jednostka metryki — losowanie poniżej niej rozrywa ją na kawałki. Wyższy poziom ma jednak swoją cenę — o niej następny krok.`,
    formulas: (s) => {
      const m = metrics(s.pop, s.usr);
      return [
        {
          result: term('sesji na użytkownika w próbie użytkowników', spuOf(m), fmtFixed(spuOf(m), 2), 'spu'),
          expr: [intTerm('sesje w próbie', m.sessions, 'sesja-w-probie'), '/', intTerm('użytkownicy w próbie', m.users, 'uzytkownik-w-probie')],
        },
        {
          result: term('powroty w próbie użytkowników', retOf(m), pct1(retOf(m)), 'powroty'),
          expr: [intTerm('użytkownicy z sesją jutro', m.back, 'powroty'), '/', intTerm('użytkownicy w próbie', m.users, 'uzytkownik-w-probie')],
        },
        convFormula('przejście Galeria → Warsztat w próbie użytkowników', ['sesje z Galerią i Warsztatem', m.gw, 'warsztat'], ['sesje z Galerią', m.g, 'galeria'], 'warsztat-proba'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'uzytkownicy' }),
    animate: { duration: 4, frame: sweepFrame('uzytkownicy'), lead: 'Teraz los rzucamy raz na użytkownika: ramka zostaje albo wypada razem ze wszystkimi sesjami.' },
  },
  {
    id: 'cena',
    title: 'Cena wyższego poziomu',
    what: (s) => {
      const t = s.trials!;
      return `Bierzemy metrykę, która przeżywa każdy poziom: średni czas klatki ze zdarzeń (pełne dane: ${ms3(frameTruth(s))}). Losujemy ${PP} po ${fmtInt(TRIALS)} razy na każdym poziomie. Każda kropka to wynik jednej próby, przerywana kreska — pełne dane. Rozrzut ${fmtInt(TRIALS)} wyników (odchylenie standardowe): zdarzenia ${ms3(spread(t.zdarzenia))}, sesje ${ms3(spread(t.sesje))}, użytkownicy ${ms3(spread(t.uzytkownicy))}.`;
    },
    why: (s) => {
      const f = fullMetrics(s.pop);
      return `Wszystkie trzy pasy skupiają się wokół kreski — żaden poziom nie przesuwa tej metryki. Ale rozrzut rośnie z piętrem. Próba zdarzeń to ok. ${fmtInt(Math.round((f.ev * P_MAIN) / 1000) * 1000)} osobno wylosowanych kawałków, próba sesji — ok. ${fmtInt(SESSIONS * P_MAIN)}, a próba użytkowników — ok. ${fmtInt(USERS * P_MAIN)}, w tym kilku bardzo aktywnych. Zdarzenia jednej sesji mają podobny czas klatki, a sesje jednego użytkownika — ten sam sprzęt, więc kolejne kawałki z tej samej grupy mało dodają. Wyższy poziom = mniej niezależnych kawałków. O ile mniej informacji daje próba całymi grupami — lekcja 5.8.`;
    },
    formulas: (s) => {
      const t = s.trials!;
      const sh = (lv: Level): number => Math.round(spread(t[lv]) * 1000) / 1000;
      const [e, se, u] = LEVELS.map(sh);
      return [
        { result: term('ile razy większy rozrzut: sesje wobec zdarzeń', se / e, fmtNum(se / e, 1), 'rozrzut-sesje'), expr: [term('rozrzut przy sesjach (ms)', se, fmtFixed(se, 3), 'rozrzut-sesje'), '/', term('rozrzut przy zdarzeniach (ms)', e, fmtFixed(e, 3), 'rozrzut-zdarzenia')] },
        { result: term('ile razy większy rozrzut: użytkownicy wobec sesji', u / se, fmtNum(u / se, 1), 'rozrzut-uzytkownicy'), expr: [term('rozrzut przy użytkownikach (ms)', u, fmtFixed(u, 3), 'rozrzut-uzytkownicy'), '/', term('rozrzut przy sesjach (ms)', se, fmtFixed(se, 3), 'rozrzut-sesje')] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'cena', trials: trialsFor(env, s.pop) }),
    animate: { duration: 5, frame: strainFrame, lead: `Powtarzamy losowanie ${PP} po ${fmtInt(TRIALS)} razy na każdym poziomie i za każdym razem liczymy średni czas klatki.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: () =>
      `Zbieramy wyniki w tabeli. Lejek liczy się na sesję — wystarczy losować sesje. Sesje na użytkownika i powroty liczą się na użytkownika — potrzebują całych użytkowników. Raport zawiera wszystkie trzy, więc losujemy ${PP} **użytkowników**.`,
    why: () =>
      `To odpowiedź na pytanie z początku. Użytkowników losujemy przez skrót identyfikatora (lekcja 5.5): to samo wyrażenie w każdej tabeli — zdarzeniach, sesjach, pozycjach — wybiera tych samych użytkowników, więc złączenia niczego nie gubią. Godzimy się na większy rozrzut niż przy próbie sesji (krok ${krok('cena')}). Gdyby raport miał tylko lejek i czas klatki, wystarczyłaby próba sesji.`,
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 5.6: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

/** Wyniki kroku 7 — pamięć podręczna na ziarno (populacja zależy tylko od ziarna). */
const trialsCache = new Map<number, Record<Level, number[]>>();
function trialsFor(env: Env, pop: Population): Record<Level, number[]> {
  const hit = trialsCache.get(env.seed);
  if (hit) return hit;
  const t = frameTrials(pop, env.rng(STREAM_TRIALS));
  if (trialsCache.size >= 4) trialsCache.delete(trialsCache.keys().next().value as number);
  trialsCache.set(env.seed, t);
  return t;
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria: tests/lessons/5.6.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_5_6 = 30;

const lesson: Lesson<State> = {
  id: '5.6',
  title: 'Losować zdarzenia, sesje czy użytkowników?',
  part: 5,
  level: 'rdzeń',
  requires: ['0.3'],
  defaultSeed: DEFAULT_SEED_5_6,
  question: () =>
    `Tabela zdarzeń Stacji rośnie za szybko i trzeba zostawić **${PP}**. Do wyboru: ${PP} zdarzeń, ${PP} sesji albo ${PP} użytkowników. Na tych danych liczymy lejek Galeria → Warsztat → ukończone zadanie (w pełnych danych ${FUNNEL_CHANCE.map((c) => fmtPct(c)).join(' → ')}), liczbę sesji na użytkownika i powroty następnego dnia (${fmtPct(RETURN_CHANCE)} użytkowników). Który [[poziom losowania]] (sampling level) wybrać, żeby te liczby się zgadzały?`,
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
