/**
 * LEKCJA 5.4 „Próbkowanie systematyczne” — losowy start + co k-ta klatka; rytm zgodny z krokiem
 * (specyfikacja: docs/specs/5.4.md).
 *
 * Układ plików: model.ts (stałe, log klatek, rachunki), scene.ts (obraz), ten plik (stan, osiem kroków,
 * animacje), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe losowania: szum każdej z 3 600 klatek, start wylosowany w kroku 2 i krok z suwaka
 * kroku 6. Średnie po startach, skoki, prawda — liczone w view/formulas z tych danych i stałych z model.ts.
 * Teksty liczą wyniki bez szumu (16,0 / 28,0 ms), scena pokazuje wartości z szumem.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { BlockItem, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE_MS,
  DEFAULT_LOG,
  K_ASKED,
  K_COPRIME,
  K_FIRST,
  K_SLIDER,
  FPS,
  N_FRAMES,
  PERIOD,
  SPIKE_MS,
  STEP_ORDER,
  STREAM_LOG,
  STREAM_START,
  TRUE_CLEAN,
  WINDOW,
  allStarts,
  cleanGroups,
  cleanMean,
  cleanRange,
  drawNoise,
  frameValues,
  gcd,
  hitShare,
  log10Combinations,
  meanOf,
  shown,
  stepNo,
  worstStarts,
  highestStarts,
  type LogConfig,
  type StartResult,
  type StepId,
} from './model';
import { STARTS_AXIS } from './model';
import { MAIN, frameBars, klatek, miniLine, msF, probek, stage, startow, type StageOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Szum każdej klatki: standardowe liczby z dzwonu (mnożone przez odchylenie 1 ms). */
  noise: Float64Array;
  /** Start wylosowany w kroku 2 (1…K_FIRST). */
  start10: number;
  /** Krok z suwaka w kroku 6 (poza krokiem 6 — wartość domyślna). */
  k6: number;
}

export const PREDICT_RHYTHM = '5.4-p-rytm';

function setup(env: Env): State {
  return { phase: 'pytanie', noise: drawNoise(env.rng(STREAM_LOG)), start10: env.rng(STREAM_START).int(1, K_FIRST), k6: K_SLIDER.default };
}

function sliderK(env: Env): number {
  const v = env.params.krok;
  return typeof v === 'number' && v >= K_SLIDER.min && v <= K_SLIDER.max ? Math.round(v) : K_SLIDER.default;
}

const NO_SPIKES: LogConfig = { ...DEFAULT_LOG, spike: 0 };

/** Czasy klatek (z szumem) i wyniki startów — pamięć podręczna na (szum, krok, rytm włączony). */
const cache = new WeakMap<Float64Array, Map<string, { values: Float64Array; results: Map<number, StartResult[]> }>>();
function logOf(s: State, spikes: boolean): { values: Float64Array; results: Map<number, StartResult[]> } {
  let m = cache.get(s.noise);
  if (!m) cache.set(s.noise, (m = new Map()));
  const key = spikes ? 'rytm' : 'bez';
  let e = m.get(key);
  if (!e) m.set(key, (e = { values: frameValues(s.noise, spikes ? DEFAULT_LOG : NO_SPIKES), results: new Map() }));
  return e;
}
export function resultsOf(s: State, k: number, spikes = true): StartResult[] {
  const e = logOf(s, spikes);
  let r = e.results.get(k);
  if (!r) e.results.set(k, (r = allStarts(s.noise, k, spikes ? DEFAULT_LOG : NO_SPIKES)));
  return r;
}
/** Średnia całego logu (z szumem). */
export const logMean = (s: State, spikes = true): number => meanOf(logOf(s, spikes).values);

/** Krok, rytm i bieżący start dla fazy. */
function configOf(s: State): { k: number; spikes: boolean; start: number | null; bars: boolean } {
  switch (s.phase) {
    case 'pytanie':
    case 'log':
      return { k: K_FIRST, spikes: true, start: null, bars: false };
    case 'co-k':
    case 'mozliwe':
      return { k: K_FIRST, spikes: true, start: s.start10, bars: false };
    case 'bez-rytmu':
      return { k: K_FIRST, spikes: false, start: s.start10, bars: true };
    case 'rytm-30':
    case 'odpowiedz':
      return { k: K_ASKED, spikes: true, start: worstStarts(resultsOf(s, K_ASKED)).starts[0], bars: true };
    case 'krok-15-10':
      return { k: s.k6, spikes: true, start: worstStarts(resultsOf(s, s.k6)).starts[0], bars: true };
    case 'krok-31':
      return { k: K_COPRIME, spikes: true, start: worstStarts(resultsOf(s, K_COPRIME)).starts[0], bars: true };
  }
}

// ───────────────────────────── odczyty ─────────────────────────────

/** Krótki odczyt pod wykresem: grupy startów (bez szumu) albo zakres wyników. */
function readOf(rs: readonly StartResult[]): string {
  const g = cleanGroups(rs);
  if (g.length === 1) return `każdy start: ok. ${msF(g[0].value, 1)}`;
  if (g.length === 2) return `${startow(g[0].count)}: ok. ${msF(g[0].value, 1)} · ${startow(g[1].count)}: ok. ${msF(g[1].value, 1)}`;
  const [lo, hi] = cleanRange(rs);
  return `bez szumu: od ${fmtFixed(lo, 2)} do ${msF(hi, 2)}`;
}

const TITLE = `Czas klatki (ms) w Arenie: klatki 1–${fmtInt(WINDOW)} z ${fmtInt(N_FRAMES)}`;

function options(s: State): StageOptions {
  const c = configOf(s);
  const values = logOf(s, c.spikes).values;
  const results = c.bars ? resultsOf(s, c.k, c.spikes) : null;
  const showStarts = s.phase !== 'pytanie' && s.phase !== 'log';
  return {
    values,
    from: 1,
    k: c.k,
    start: c.start,
    starts: showStarts ? { results, k: c.k, count: results ? results.length : 0, current: c.start, domain: STARTS_AXIS } : null,
    truth: logMean(s, c.spikes),
    title: TITLE,
    startsTitle: `Średnia (ms) przy każdym starcie (krok ${fmtInt(c.k)})`,
    read: results ? readOf(results) : `${startow(c.k)} do wyboru`,
    caption: '',
  };
}

function view(s: State): SceneSpec {
  const o = options(s);
  const c = configOf(s);
  switch (s.phase) {
    case 'pytanie':
      return stage({ ...o, caption: `Okno ${klatek(WINDOW)} z ${fmtInt(N_FRAMES)}. Wyższy słupek = dłuższa klatka; wysokie słupki to doczyt zasobów.` });
    case 'log':
      return stage({ ...o, caption: 'Niebieski słupek = klatka w logu. Pod spodem miniatura całej minuty z ramką widocznego okna.' });
    case 'co-k':
      return stage({ ...o, caption: `Start ${fmtInt(s.start10)}, potem co ${fmtInt(K_FIRST)}. klatka: pomarańczowe słupki i znaczniki nad wykresem to klatki zapisane. Wyróżniony kwadrat = wylosowany start.` });
    case 'mozliwe':
      return stage({ ...o, caption: `Kwadraty to wszystkie możliwe starty przy kroku ${fmtInt(K_FIRST)}. Każdy wyznacza całą próbę.` });
    case 'bez-rytmu':
      return stage({ ...o, caption: 'Log bez skoków doczytu. Słupek nad kwadratem = średnia zapisanych klatek przy tym starcie.' });
    default:
      return stage({ ...o, caption: `Krok ${fmtInt(c.k)}: słupek nad kwadratem = średnia zapisanych klatek przy tym starcie. Przerywana kreska = średnia całego logu.` });
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Części klatek niezależne od t — liczone raz na parę stanów. */
type AnimParts = { o: StageOptions; mini: ReturnType<typeof miniLine>; on: BlockItem[]; off: BlockItem[]; byStart: Map<number, BlockItem[]> };
const animCache = new WeakMap<State, AnimParts>();
function animBase(next: State): AnimParts {
  let c = animCache.get(next);
  if (!c) {
    const o = options(next);
    const st = o.start ?? 1;
    c = { o, mini: miniLine(o.values, MAIN), on: frameBars(o.values, 1, (f) => f >= st && (f - st) % o.k === 0, MAIN), off: frameBars(o.values, 1, () => false, MAIN), byStart: new Map() };
    animCache.set(next, c);
  }
  return c;
}

/** Krok 2: grzebień pojawia się od lewej, klatka po klatce. */
function combFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const { o, mini, on, off } = animBase(next);
  const upTo = Math.floor(t * WINDOW);
  const barItems = on.map((b, j) => (j + 1 <= upTo ? b : off[j]));
  return stage({ ...o, mini, upTo, barItems, caption: `Zapisujemy klatkę ${fmtInt(next.start10)}, potem co ${fmtInt(K_FIRST)}. klatkę.` });
}

/** Krok 3 i 5: grzebień przesuwa się przez wszystkie starty; w kroku 5 rosną słupki średnich. */
function sweepFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const c = animBase(next);
  const { o, mini } = c;
  const k = o.k;
  const r = Math.min(k, Math.floor(t * k) + 1);
  let barItems = c.byStart.get(r);
  if (!barItems) c.byStart.set(r, (barItems = frameBars(o.values, 1, (f) => f >= r && (f - r) % k === 0, MAIN)));
  const bars = o.starts?.results ? { ...o.starts, count: r - 1 + (t * k - (r - 1) > 0.5 ? 1 : 0), current: r } : o.starts ? { ...o.starts, current: r } : null;
  return stage({ ...o, mini, start: r, starts: bars, barItems, read: `start ${fmtInt(r)} z ${fmtInt(k)}`, caption: `Grzebień od startu ${fmtInt(r)}: zapisane klatki ${fmtInt(r)}, ${fmtInt(r + k)}, ${fmtInt(r + 2 * k)}…` });
}

// ───────────────────────────── wzory ─────────────────────────────

const N_SPIKES = Math.floor(N_FRAMES / PERIOD);
const CLEAN_SUM = N_FRAMES * BASE_MS + N_SPIKES * SPIKE_MS;

/** Udział skoków w starcie: liczba skoków / liczba próbek (3 miejsca). */
function shareFormula(r: StartResult, label: string): LiveFormula {
  const v = shown(r.spikes / r.size, 3);
  return {
    result: { label, value: v, text: fmtNum(v, 3), tag: `start-${r.start}` },
    expr: [
      { label: `skoki w próbie od startu ${fmtInt(r.start)}`, value: r.spikes, text: fmtInt(r.spikes), tag: 'zapisane' },
      '/',
      { label: 'liczba próbek', value: r.size, text: fmtInt(r.size) },
    ],
  };
}

/** Średnia bez szumu przy pokazanym udziale skoków: tło + skok × udział. */
function cleanFormula(share: number, label: string): LiveFormula {
  const v = shown(cleanMean(share), 2);
  return {
    result: { label, value: v, text: fmtNum(v, 2) },
    expr: [
      { label: 'tło (ms)', value: BASE_MS, text: fmtInt(BASE_MS) },
      '+',
      { label: 'skok (ms)', value: SPIKE_MS, text: fmtInt(SPIKE_MS) },
      '×',
      { label: 'udział skoków', value: share, text: fmtNum(share, 3) },
    ],
  };
}

/** Średnia po wszystkich startach bez szumu: (liczba startów × wynik + …) / liczba startów. */
function averageFormula(rs: readonly StartResult[]): LiveFormula {
  const g = cleanGroups(rs);
  const expr: LiveFormula['expr'] = ['('];
  g.forEach((x, i) => {
    if (i > 0) expr.push('+');
    expr.push({ label: `starty z wynikiem ${msF(x.value, 1)}`, value: x.count, text: fmtInt(x.count) }, '×', { label: 'wynik bez szumu (ms)', value: x.value, text: fmtFixed(x.value, 1), tag: 'starty' });
  });
  expr.push(')', '/', { label: 'liczba startów', value: rs.length, text: fmtInt(rs.length), tag: 'kwadraty' });
  const total = g.reduce((a, x) => a + x.count * shown(x.value, 1), 0);
  const v = shown(total / rs.length, 2);
  return {
    result: { label: 'średnia po wszystkich startach (bez szumu)', value: v, text: fmtNum(v, 2), tag: 'prawda' },
    expr,
    note: `Suma wyników: ${g.map((x) => `${fmtInt(x.count)} × ${fmtFixed(x.value, 1)}`).join(' + ')} = ${fmtNum(total, 1)}, a ${fmtNum(total, 1)} / ${fmtInt(rs.length)} = ${fmtNum(v, 2)}. Na scenie słupki są z szumem.`,
  };
}

// ───────────────────────────── teksty zależne od kroku ─────────────────────────────

const PRAWDA = msF(TRUE_CLEAN, 1);
const RESULT_15 = cleanMean(hitShare(K_SLIDER.default, PERIOD));
const RESULT_10 = cleanMean(hitShare(K_SLIDER.also, PERIOD));
const DIGITS = Math.floor(log10Combinations(N_FRAMES, N_FRAMES / K_FIRST)) + 1;

/** „Dla porównania” — tylko te z kroków 15 i 10, których nie ma teraz na suwaku. */
export function compareText(k: number): string {
  const parts: string[] = [];
  if (k !== K_SLIDER.default) parts.push(`krok ${fmtInt(K_SLIDER.default)} — jeden start z ${fmtInt(K_SLIDER.default)} daje ${msF(RESULT_15, 1)}`);
  if (k !== K_SLIDER.also) parts.push(`krok ${fmtInt(K_SLIDER.also)} — jeden start z ${fmtInt(K_SLIDER.also)} daje ${msF(RESULT_10, 1)} (dlatego w kroku ${stepNo('co-k')} start ${fmtInt(K_SLIDER.also)} trafiłby w skoki)`);
  return `Dla porównania: ${parts.join('; ')}.`;
}

/** Opis wyniku przy kroku k (bez szumu). */
function stepKText(s: State, k: number): string {
  const rs = resultsOf(s, k);
  const g = gcd(k, PERIOD);
  const [lo, hi] = cleanRange(rs);
  if (g === 1) {
    return `Krok ${fmtInt(k)} nie ma z okresem ${fmtInt(PERIOD)} wspólnego dzielnika większego niż 1. Każdy start trafia skoki mniej więcej raz na ${fmtInt(PERIOD)} próbek; wyniki bez szumu leżą od ${fmtFixed(lo, 2)} do ${msF(hi, 2)}.`;
  }
  const w = worstStarts(rs);
  const hitting = rs.filter((r) => r.spikes > 0);
  const who = hitting.length === 1 ? `Skoki trafia tylko start ${fmtInt(hitting[0].start)} z ${fmtInt(k)}` : hitting.length <= 4 ? `Skoki trafiają tylko starty ${fmtList(hitting.map((r) => fmtInt(r.start)))} (${fmtInt(hitting.length)} z ${fmtInt(k)})` : `Skoki trafia tylko ${startow(hitting.length)} z ${fmtInt(k)}`;
  const hitRange = cleanRange(hitting);
  const hitText = hitRange[1] - hitRange[0] < 0.005 ? `daje ${msF(hitRange[1], 1)}` : `${hitting.length === 1 ? 'daje' : 'dają'} od ${fmtFixed(hitRange[0], 2)} do ${msF(hitRange[1], 2)}`;
  const rest = rs.length - hitting.length;
  return `Krok ${fmtInt(k)} i okres ${fmtInt(PERIOD)} mają największy wspólny dzielnik ${fmtInt(g)}: tyle wynosi największa liczba, przez którą dzielą się obie. ${who}; ${hitting.length === 1 ? 'ten start' : 'te starty'} ${hitText}${rest > 0 ? `, a ${fmtCount(rest, 'pozostały', 'pozostałe', 'pozostałych')} ${verbFor(rest, 'daje', 'dają', 'daje')} ${msF(lo, 1)}` : ''}. Najgorszy wynik: ${msF(w.clean, 1)}, prawda: ${PRAWDA}.`;
}

// ───────────────────────────── predykcja (krok 5) ─────────────────────────────

/** Przykładowy start w podpowiedziach predykcji. */
const EX = 7;
const OPT_TRUE = `ok. ${PRAWDA}`;
const OPT_SPLIT = `ok. ${msF(BASE_MS, 0)} albo ok. ${msF(BASE_MS + SPIKE_MS, 0)}, zależnie od startu`;
const OPT_ALWAYS = `zawsze ${msF(BASE_MS + SPIKE_MS, 0)}`;

const predictRhythm: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RHYTHM,
  title: `zapis co ${fmtInt(K_ASKED)}. klatkę`,
  prompt: `Skok doczytu przychodzi w co ${fmtInt(PERIOD)}. klatce. Zapisujemy co ${fmtInt(K_ASKED)}. klatkę od losowego startu. **Co pokaże średnia zapisanych klatek?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'prawda', text: OPT_TRUE },
      { id: 'zalezy', text: OPT_SPLIT },
      { id: 'zawsze', text: OPT_ALWAYS },
    ],
  },
  hints: [
    `Weź jeden start, np. ${fmtInt(EX)}. Które klatki zapiszesz? Czy któraś z nich jest wielokrotnością ${fmtInt(PERIOD)}?`,
    `Klatki ${fmtInt(EX)}, ${fmtInt(EX + K_ASKED)}, ${fmtInt(EX + 2 * K_ASKED)}, … różnią się o ${fmtInt(K_ASKED)}, więc każda ma tę samą resztę z dzielenia przez ${fmtInt(PERIOD)}. Albo wszystkie są skokami, albo żadna.`,
    `Skokami są tylko klatki o reszcie 0, czyli zapis od startu ${fmtInt(PERIOD)}: wtedy każda próbka to ${fmtInt(BASE_MS)} + ${fmtInt(SPIKE_MS)} = ${fmtInt(BASE_MS + SPIKE_MS)} ms. Każdy inny start omija wszystkie skoki i daje ${fmtInt(BASE_MS)} ms.`,
  ],
  explanation: `Przy kroku równym okresowi rytmu grzebień zawsze trafia w tę samą fazę rytmu: albo w same skoki, albo w same zwykłe klatki. Średnia po wszystkich startach to ${PRAWDA}, ale żaden pojedynczy zapis jej nie daje.`,
  reveal(answer, state) {
    const s = state as State;
    const g = cleanGroups(resultsOf(s, K_ASKED));
    const truthText = `${g.map((x) => `${startow(x.count)} — ${msF(x.value, 1)}`).join(', ')} (bez szumu)`;
    if (answer === 'zalezy') return { truthText, verdict: 'trafione', comment: `Tak. Grzebień co ${fmtInt(K_ASKED)} klatek trafia zawsze w tę samą fazę rytmu, więc wynik zależy tylko od startu.` };
    if (answer === 'prawda')
      return {
        truthText,
        verdict: 'daleko',
        comment: `To najczęstsza odpowiedź: „co ${fmtInt(K_ASKED)}. klatka to jak losowanie”. Ale ${msF(TRUE_CLEAN, 1)} wychodzi dopiero ze średniej po wszystkich ${fmtInt(K_ASKED)} startach. Pojedynczy zapis daje ${msF(g[0].value, 1)} albo ${msF(g[g.length - 1].value, 1)}.`,
      };
    return { truthText, verdict: 'daleko', comment: `Same skoki zapisuje tylko jeden start z ${fmtInt(K_ASKED)}. Pozostałe ${fmtInt(K_ASKED - 1)} omija je całkowicie.` };
  },
  samples: { correct: 'zalezy', wrong: 'prawda' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'log',
    title: 'Pełny log',
    what: (s) =>
      `Na górze widać pierwsze ${klatek(WINDOW)} z ${fmtInt(N_FRAMES)} zapisanych w jednej minucie gry w Arenie; pod spodem miniatura całej minuty. Zwykła klatka trwa ok. ${msF(BASE_MS, 0)}, a co ${fmtInt(PERIOD)}. klatka ma skok o ${msF(SPIKE_MS, 0)}: to doczytywanie zasobów raz na ${fmtNum(PERIOD / FPS, 1)} sekundy. Taki powtarzający się wzór to rytm o okresie (period) ${klatek(PERIOD)}: tyle trwa jedno jego „okrążenie”, a miejsce klatki w okrążeniu nazwiemy fazą rytmu. Skoków jest ${fmtInt(N_SPIKES)}. Bez szumu średnia to ${PRAWDA}; w tym logu, z szumem, ${msF(logMean(s), 2)}.`,
    why: () => 'Znamy cały log, więc znamy prawdę. Każdy sposób zapisu porównamy z nią i zobaczymy, o ile się myli. Następny krok zapisuje tylko część klatek.',
    formulas: (s) => {
      const total = shown(logMean(s) * N_FRAMES, 1);
      return [
        {
          result: { label: 'średnia bez szumu', value: CLEAN_SUM / N_FRAMES, text: fmtNum(CLEAN_SUM / N_FRAMES, 1), tag: 'log' },
          expr: [{ label: 'suma czasów klatek bez szumu (ms)', value: CLEAN_SUM, text: fmtInt(CLEAN_SUM), tag: 'log' }, '/', { label: 'liczba klatek', value: N_FRAMES, text: fmtInt(N_FRAMES) }],
          note: `Suma bez szumu: ${fmtInt(N_FRAMES)} × ${fmtInt(BASE_MS)} + ${fmtInt(N_SPIKES)} × ${fmtInt(SPIKE_MS)} = ${fmtInt(CLEAN_SUM)} ms — każda klatka ma tło, a ${fmtInt(N_SPIKES)} z nich dodatkowo skok.`,
        },
        {
          result: { label: 'średnia całego logu (z szumem)', value: total / N_FRAMES, text: fmtFixed(total / N_FRAMES, 2), tag: 'prawda' },
          expr: [{ label: 'suma czasów klatek z logu (ms)', value: total, text: fmtFixed(total, 1), tag: 'log' }, '/', { label: 'liczba klatek', value: N_FRAMES, text: fmtInt(N_FRAMES) }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'log' }),
  },
  {
    id: 'co-k',
    title: 'Co k-ta klatka z losowym startem',
    what: (s) => {
      const r = resultsOf(s, K_FIRST)[s.start10 - 1];
      const hit = r.spikes > 0 ? ` Ten start trafia w skoki: ${fmtInt(r.spikes)} z ${fmtInt(r.size)} zapisanych klatek to skoki. Skąd to się bierze, wyjaśni krok ${stepNo('krok-15-10')}.` : ' Ten start nie trafia w żaden skok.';
      return `Wybieramy [[krok losowania]] (sampling interval) k = ${fmtInt(K_FIRST)} i losujemy start od 1 do ${fmtInt(K_FIRST)} — to [[losowy start]] (random start). Wypadło ${fmtInt(s.start10)}. Zapisujemy klatki ${fmtInt(s.start10)}, ${fmtInt(s.start10 + K_FIRST)}, ${fmtInt(s.start10 + 2 * K_FIRST)} i tak dalej: ${probek(r.size)}. To [[próbkowanie systematyczne]] (systematic sampling); zapisane klatki tworzą „grzebień” o zębach co ${fmtInt(K_FIRST)} klatek. Średnia zapisanych klatek: ${msF(r.mean, 2)}.${hit}`;
    },
    why: () =>
      `Każda klatka trafia do zapisu dokładnie przy jednym starcie z ${fmtInt(K_FIRST)}, więc ma szansę 1 / ${fmtInt(K_FIRST)} — tyle samo, ile w [[prosta próba losowa|prostej próbie losowej]] z [[frakcja próbkowania|frakcją próbkowania]] ${fmtPct(1 / K_FIRST)}. Schemat jest prosty i tani: wystarczy jedna liczba losowa zamiast ${fmtInt(N_FRAMES / K_FIRST)}. Czy daje to samo co prosta próba losowa — sprawdzimy, licząc, ile różnych prób w ogóle może wyjść.`,
    formulas: (s) => {
      const r = resultsOf(s, K_FIRST)[s.start10 - 1];
      const total = shown(r.mean * r.size, 1);
      return [
        {
          result: { label: 'liczba próbek', value: N_FRAMES / K_FIRST, text: fmtInt(N_FRAMES / K_FIRST), tag: 'zapisane' },
          expr: [{ label: 'liczba klatek', value: N_FRAMES, text: fmtInt(N_FRAMES), tag: 'log' }, '/', { label: 'krok', value: K_FIRST, text: fmtInt(K_FIRST), tag: 'grzebien' }],
        },
        {
          result: { label: 'średnia zapisanych klatek', value: total / r.size, text: fmtFixed(total / r.size, 2), tag: 'zapisane' },
          expr: [{ label: 'suma czasów zapisanych klatek (ms)', value: total, text: fmtFixed(total, 1), tag: 'zapisane' }, '/', { label: 'liczba próbek', value: r.size, text: fmtInt(r.size) }],
          note: `Szansa każdej klatki: 1 / ${fmtInt(K_FIRST)} = ${fmtNum(1 / K_FIRST, 2)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'co-k' }),
    animate: { duration: 4, frame: combFrame, lead: () => `Losujemy start od 1 do ${fmtInt(K_FIRST)} i zaznaczamy co ${fmtInt(K_FIRST)}. klatkę.` },
  },
  {
    id: 'mozliwe',
    title: 'Ile jest możliwych prób',
    what: () =>
      `Grzebień przesuwa się przez wszystkie starty od 1 do ${fmtInt(K_FIRST)}. Start wyznacza całą próbę, więc możliwych prób jest tylko ${fmtInt(K_FIRST)}. Prostych prób losowych po ${fmtInt(N_FRAMES / K_FIRST)} z ${klatek(N_FRAMES)} jest tyle, że sama ich liczba ma ${fmtInt(DIGITS)} cyfr.`,
    why: () =>
      `W prostej próbie losowej o wyniku decyduje mnóstwo niezależnych losowań, które się uśredniają. Tu wynik zależy od jednej decyzji — startu. Jeśli starty dają różne wyniki, cały zapis stoi na jednym rzucie. Sprawdźmy najpierw dane, w których nic się nie powtarza rytmicznie.`,
    formulas: () => [
      {
        result: { label: 'szansa każdej z możliwych prób', value: 1 / K_FIRST, text: fmtNum(1 / K_FIRST, 2), tag: 'kwadraty' },
        expr: ['1', '/', { label: 'liczba możliwych startów', value: K_FIRST, text: fmtInt(K_FIRST), tag: 'kwadraty' }],
        note: `Prostych prób losowych po ${fmtInt(N_FRAMES / K_FIRST)} z ${fmtInt(N_FRAMES)} jest więcej niż 10 do potęgi ${fmtInt(DIGITS - 1)}.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'mozliwe' }),
    animate: { duration: 4, frame: sweepFrame, lead: 'Grzebień przesuwa się po kolei przez wszystkie starty.' },
  },
  {
    id: 'bez-rytmu',
    title: 'Bez rytmu wszystko gra',
    what: (s) => {
      const rs = resultsOf(s, K_FIRST, false);
      const means = rs.map((r) => r.mean);
      return `Wyłączamy skoki doczytu: zostaje tło ${msF(BASE_MS, 0)} i szum. Nad każdym kwadratem stoi teraz słupek ze średnią zapisanych klatek przy tym starcie. Bez szumu każdy start dałby ${msF(BASE_MS, 1)}; z szumem wyniki leżą od ${fmtFixed(Math.min(...means), 2)} do ${msF(Math.max(...means), 2)}, a cały log ma ${msF(logMean(s, false), 2)}.`;
    },
    why: () =>
      `Gdy w danych nie ma rytmu (albo jest tylko łagodny trend), co k-ta klatka rozkłada próbki równo po całej minucie i działa co najmniej tak dobrze jak prosta próba losowa. Kłopot zaczyna się, gdy dane mają rytm — a silnik gry ma ich sporo.`,
    formulas: (s) => {
      const means = resultsOf(s, K_FIRST, false).map((r) => shown(r.mean, 2));
      const hi = Math.max(...means);
      const lo = Math.min(...means);
      return [
        {
          result: { label: 'rozstęp wyników po startach', value: shown(hi - lo, 2), text: fmtFixed(hi - lo, 2), tag: 'starty' },
          expr: [{ label: 'najwyższa średnia (ms)', value: hi, text: fmtFixed(hi, 2), tag: 'starty' }, '−', { label: 'najniższa średnia (ms)', value: lo, text: fmtFixed(lo, 2), tag: 'starty' }],
          note: 'Różnice między startami to sam szum: każdy start zapisuje inne klatki z tego samego, płaskiego logu.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'bez-rytmu' }),
  },
  {
    id: 'rytm-30',
    title: `Rytm co ${fmtInt(PERIOD)} klatek, krok ${fmtInt(K_ASKED)}`,
    predict: predictRhythm,
    what: (s) => {
      const g = cleanGroups(resultsOf(s, K_ASKED));
      const top = g[g.length - 1];
      return `Wracają skoki co ${fmtInt(PERIOD)} klatek, a krok wynosi ${fmtInt(K_ASKED)}. Grzebień przeszedł przez wszystkie ${fmtInt(K_ASKED)} startów. ${startow(g[0].count)} ${verbFor(g[0].count, 'omija', 'omijają', 'omija')} każdy skok i ${verbFor(g[0].count, 'daje', 'dają', 'daje')} bez szumu ${msF(g[0].value, 1)}. Start ${fmtList(top.starts.map(fmtInt))} zapisuje same skoki: ${msF(top.value, 1)}. Średnia po wszystkich startach to ${PRAWDA}, czyli prawda.`;
    },
    why: (s) => {
      const g = cleanGroups(resultsOf(s, K_ASKED));
      const lo = shown(g[0].value - TRUE_CLEAN, 1);
      const hi = shown(g[g.length - 1].value - TRUE_CLEAN, 1);
      return `Schemat jest „uczciwy w średniej”: średnio po wszystkich startach trafia w prawdę. Ale każdy pojedynczy zapis jest daleko: ${fmtFixed(g[0].value, 1)} − ${fmtFixed(TRUE_CLEAN, 1)} = ${fmtFixed(lo, 1)} ms albo ${fmtFixed(g[g.length - 1].value, 1)} − ${fmtFixed(TRUE_CLEAN, 1)} = ${fmtFixed(hi, 1)} ms. Czy problem robi tylko krok równy okresowi — sprawdzimy suwakiem.`;
    },
    formulas: (s) => [averageFormula(resultsOf(s, K_ASKED))],
    apply: (s) => ({ ...s, phase: 'rytm-30' }),
    animate: { duration: 6, frame: sweepFrame, lead: `Przesuwamy grzebień co ${fmtInt(K_ASKED)} klatek przez wszystkie starty i odkładamy średnie.` },
  },
  {
    id: 'krok-15-10',
    title: 'Krok, który dzieli się razem z okresem',
    controls: ['krok'],
    what: (s) =>
      `Suwakiem zmieniasz krok. ${stepKText(s, s.k6)} ${compareText(s.k6)}`,
    why: () =>
      `Niebezpieczny jest każdy krok, który dzieli się przez coś wspólnego z okresem rytmu. Wtedy grzebień odwiedza tylko część faz rytmu i wynik zależy od tego, czy start trafił w fazę ze skokiem. Następny krok pokazuje krok, który odwiedza wszystkie fazy.`,
    formulas: (s) => {
      const rs = resultsOf(s, s.k6);
      const w = rs[worstStarts(rs).starts[0] - 1];
      const share = shown(w.spikes / w.size, 3);
      const g = gcd(s.k6, PERIOD);
      const rule = shown(hitShare(s.k6, PERIOD), 3);
      const exact = Math.abs(share - rule) < 1e-9;
      return [
        shareFormula(w, `udział skoków w najgorszym starcie (start ${fmtInt(w.start)})`),
        {
          result: { label: 'udział skoków w próbie trafiającego startu', value: rule, text: fmtNum(rule, 3) },
          expr: [{ label: `największy wspólny dzielnik kroku ${fmtInt(s.k6)} i okresu`, value: g, text: fmtInt(g) }, '/', { label: 'okres rytmu', value: PERIOD, text: fmtInt(PERIOD) }],
          note: exact ? 'Reguła daje dokładnie udział z próby.' : `Reguła daje udział tylko w przybliżeniu: ${fmtInt(N_FRAMES)} klatek nie rozkłada się równo na wszystkie fazy przy tym kroku.`,
        },
        cleanFormula(share, 'średnia najgorszego startu bez szumu'),
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'krok-15-10', k6: sliderK(env) }),
  },
  {
    id: 'krok-31',
    title: 'Krok bez wspólnego dzielnika',
    what: (s) => stepKText(s, K_COPRIME),
    why: () =>
      `Krok „względnie pierwszy” z okresem (bez wspólnego dzielnika poza 1) przesuwa grzebień o jedną fazę rytmu przy każdym okrążeniu, więc próbki rozkładają się po wszystkich fazach. Wynik prawie nie zależy od startu. Teraz można odpowiedzieć inżynierowi.`,
    formulas: (s) => {
      const rs = resultsOf(s, K_COPRIME);
      const ws = worstStarts(rs).starts;
      const w = rs[ws[0] - 1];
      const hs = highestStarts(rs).starts;
      const h = rs[hs[0] - 1];
      const worstLabel = `udział skoków w najgorszym starcie (start ${fmtInt(w.start)}${ws.length > 1 ? `; takich startów jest ${fmtInt(ws.length)}` : ''})`;
      const highLabel = `udział skoków w starcie z największym udziałem (start ${fmtInt(h.start)}${hs.length > 1 ? `, jeden z ${fmtInt(hs.length)}` : ''})`;
      return [shareFormula(w, worstLabel), shareFormula(h, highLabel)];
    },
    apply: (s) => ({ ...s, phase: 'krok-31' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const g = cleanGroups(resultsOf(s, K_ASKED));
      return `Zapis co ${fmtInt(K_ASKED)}. klatkę zwykle pokaże ${msF(g[0].value, 1)} (${startow(g[0].count)} z ${fmtInt(K_ASKED)}), rzadziej ${msF(g[g.length - 1].value, 1)} — zamiast ${PRAWDA}. Żaden z tych wyników nie zdradza, że coś jest nie tak. Bezpieczniej: krok bez wspólnego dzielnika z rytmami silnika (np. ${fmtInt(K_COPRIME)}) albo zapis losowy z szansą 1 / ${fmtInt(K_ASKED)} dla każdej klatki (lekcja 5.5). Najlepiej — zapis zagregowany: średnia i maksimum z każdego okna, jak w lekcji 5.13.`;
    },
    why: () =>
      `Inżynier miał rację co do ilości danych (${fmtInt(K_ASKED)} razy mniej), ale nie co do średniej. „Co k-ty element” to nie to samo co losowanie: losowy jest tylko start. Bezpieczne jest, gdy dane nie mają rytmu zgodnego z krokiem — a tego zwykle nie wiesz z góry.`,
    formulas: (s) => {
      const g = cleanGroups(resultsOf(s, K_ASKED));
      const lo = shown(g[0].value, 1);
      const hi = shown(g[g.length - 1].value, 1);
      const t = shown(TRUE_CLEAN, 1);
      return [
        {
          result: { label: 'błąd typowego zapisu (ms)', value: shown(lo - t, 1), text: fmtFixed(lo - t, 1) },
          expr: [{ label: 'wynik typowego startu', value: lo, text: fmtFixed(lo, 1), tag: 'starty' }, '−', { label: 'prawda', value: t, text: fmtFixed(t, 1), tag: 'prawda' }],
        },
        {
          result: { label: 'błąd najgorszego zapisu (ms)', value: shown(hi - t, 1), text: fmtFixed(hi - t, 1) },
          expr: [{ label: 'wynik startu ze skokami', value: hi, text: fmtFixed(hi, 1), tag: 'starty' }, '−', { label: 'prawda', value: t, text: fmtFixed(t, 1), tag: 'prawda' }],
          note: `Najgorszy start trafia się z szansą ${fmtInt(g[g.length - 1].count)} / ${fmtInt(K_ASKED)} = ${fmtNum(g[g.length - 1].count / K_ASKED, 3)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 5.4: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (tests/lessons/5.4.test.ts: „przebieg domyślny”). */
export const DEFAULT_SEED_5_4 = 21;

const lesson: Lesson<State> = {
  id: '5.4',
  title: 'Co trzydziesta klatka — co może pójść źle?',
  part: 5,
  level: 'rdzeń',
  requires: ['5.3'],
  defaultSeed: DEFAULT_SEED_5_4,
  question: () =>
    `Zapisywanie czasu każdej klatki w Arenie jest za drogie. Inżynier proponuje: „zapisujmy co ${fmtInt(K_ASKED)}. klatkę — to ${fmtInt(K_ASKED)} razy mniej danych, a średnia wyjdzie ta sama”. W jednej minucie gry (${klatek(N_FRAMES)}) średni czas klatki wynosi **${PRAWDA}**. Co pokaże zapis co ${fmtInt(K_ASKED)}. klatkę?`,
  params: [
    {
      id: 'krok',
      label: 'Krok',
      help: 'Co którą klatkę zapisujemy. Log zostaje ten sam.',
      kind: 'slider',
      default: K_SLIDER.default,
      min: K_SLIDER.min,
      max: K_SLIDER.max,
      step: 1,
      format: (v) => `co ${fmtInt(v)}. klatka`,
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
