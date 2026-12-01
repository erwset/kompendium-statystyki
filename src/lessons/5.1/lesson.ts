/**
 * LEKCJA 5.1 „Z czego właściwie liczysz?” — populacja, operat, próba (część 5).
 *
 * Układ plików: model.ts (stałe i rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje — ten plik),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane dnia (sprzęt, awaria, stary klient dla każdej z 10 000 sesji) + wiersze próby
 * z kroku 6 i liczby awarii w dodatkowych losowaniach. Wszystko, co widać, jest liczone z tych tablic.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtPct, fmtSigned, verbFor } from '../../engine/format';
import type { BlockItem, Env, FormulaTerm, Lesson, Vec3, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BOTS,
  N_POP,
  PCT_DIGITS,
  PER_BLOCK,
  REPEATS,
  SAMPLE_N,
  STEP_ORDER,
  STREAM_SAMPLE,
  dayCounts,
  drawDay,
  drawSample,
  rates,
  realRows,
  repeatCrashes,
  rowCrash,
  sampleCrashes,
  shownPts,
  stepNo,
  truth,
  truthCounts,
  typicalSpread,
  type Counts,
  type Day,
  type StepId,
} from './model';
import {
  BAND_TOP,
  FIELD_X,
  FIELD_W,
  TABLE_DX,
  assemble,
  awarii,
  barItems,
  barLabel,
  botSizes,
  botSlot,
  missingOverlay,
  pct,
  popBlocks,
  punktow,
  sampleItems,
  sampleSlot,
  sesji,
  stationParts,
  summaryOverlay,
  tableSlot,
  wierszy,
  type BarSpec,
  type Parts,
  type PopBlock,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State extends Day {
  phase: Phase;
  /** Wiersze tabeli (z botami) wylosowane w kroku 6, rosnąco; wcześniej null. */
  sample: Uint32Array | null;
  /** Liczby awarii w kolejnych losowaniach po SAMPLE_N wierszy (krok 6). */
  repeats: number[] | null;
}

export const PREDICT_MISSING = '5.1-p-braki';

function setup(env: Env): State {
  return { phase: 'pytanie', ...drawDay(env), sample: null, repeats: null };
}

const T = truthCounts();
const TR = rates(T);

/** Czy w fazie boty są w tabeli (i liczą się w mianowniku). */
const botsIn = (p: Phase): boolean => p === 'boty' || p === 'spis' || p === 'proba';

const countsCache = new WeakMap<Uint8Array, Map<number, Counts>>();
/** Zliczenia dnia (pamięć podręczna: liczone raz na tablicę „stary klient” i liczbę botów). */
export function countsOf(s: Day, bots: number): Counts {
  let m = countsCache.get(s.old);
  if (!m) {
    m = new Map();
    countsCache.set(s.old, m);
  }
  let c = m.get(bots);
  if (!c) {
    c = dayCounts(s, bots);
    m.set(bots, c);
  }
  return c;
}

/** Zliczenia w danej fazie: boty tylko w krokach 4–6. */
export const phaseCounts = (s: State): Counts => countsOf(s, botsIn(s.phase) ? BOTS : 0);

/** Próba: liczba wierszy, awarie, wyniki dodatkowych losowań. */
const statsCache = new WeakMap<Uint32Array, NonNullable<ReturnType<typeof computeSampleStats>>>();
export function sampleStats(s: State): ReturnType<typeof computeSampleStats> {
  if (!s.sample || !s.repeats) return null;
  let hit = statsCache.get(s.sample);
  if (!hit) {
    hit = computeSampleStats(s)!;
    statsCache.set(s.sample, hit);
  }
  return hit;
}

function computeSampleStats(s: State): { n: number; k: number; rate: number; reps: number[]; repRate: number } | null {
  if (!s.sample || !s.repeats) return null;
  const real = realRows(s);
  const k = sampleCrashes(s, real, s.sample);
  const n = s.sample.length;
  const total = s.repeats.reduce((a, b) => a + b, 0);
  return { n, k, rate: k / n, reps: s.repeats.map((x) => x / n), repRate: total / (n * s.repeats.length) };
}

// ───────────────────────────── obraz ─────────────────────────────

interface Look {
  titles: [string, string | null, string | null];
  revealMissing: boolean;
  table: boolean;
  bots: 'brak' | 'w-tabeli' | 'odfiltrowane';
  sample: boolean;
  bars: [boolean, boolean, boolean];
  overlay?: 'braki' | 'zbiory';
  emphasize?: string[];
}

const TITLE_POP = 'Stacja (populacja)';
const TITLE_TABLE = 'tabela sesje (operat)';

const LOOK: Record<Phase, Look> = {
  pytanie: { titles: ['Stacja: wczorajsze sesje', 'tabela sesje', null], revealMissing: false, table: false, bots: 'brak', sample: false, bars: [false, false, false] },
  populacja: { titles: [TITLE_POP, 'tabela sesje', null], revealMissing: false, table: false, bots: 'brak', sample: false, bars: [true, false, false] },
  operat: { titles: [TITLE_POP, TITLE_TABLE, null], revealMissing: false, table: true, bots: 'brak', sample: false, bars: [true, false, false] },
  braki: { titles: [TITLE_POP, TITLE_TABLE, null], revealMissing: true, table: true, bots: 'brak', sample: false, bars: [true, true, false], overlay: 'braki' },
  boty: { titles: [TITLE_POP, TITLE_TABLE, null], revealMissing: true, table: true, bots: 'w-tabeli', sample: false, bars: [true, true, false], emphasize: ['boty', 'operat'] },
  spis: { titles: [TITLE_POP, TITLE_TABLE, null], revealMissing: true, table: true, bots: 'w-tabeli', sample: false, bars: [true, true, false], emphasize: ['operat', 'populacja'] },
  proba: { titles: [TITLE_POP, TITLE_TABLE, 'próba z tabeli'], revealMissing: true, table: true, bots: 'w-tabeli', sample: true, bars: [true, true, true] },
  filtr: { titles: [TITLE_POP, TITLE_TABLE, null], revealMissing: true, table: true, bots: 'odfiltrowane', sample: false, bars: [true, true, false], emphasize: ['operat-gracze'] },
  odpowiedz: { titles: [TITLE_POP, TITLE_TABLE, null], revealMissing: true, table: true, bots: 'odfiltrowane', sample: false, bars: [true, true, false], overlay: 'zbiory' },
};

const CAPTIONS: Record<Phase, string> = {
  pytanie: 'Wczorajsze sesje Stacji w trzech pasach klas sprzętu. Wyższy klocek: sesje z awarią.',
  populacja: 'Cała Stacja to populacja. Pasek pod polem: odsetek awarii; przerywana kreska zaznacza go na stałe jako prawdę.',
  operat: 'Każdy klocek, który dotarł do tabeli, stoi tam w tym samym miejscu co w Stacji. Puste miejsca w tabeli to sesje, których w niej nie ma.',
  braki: 'Szare klocki w Stacji: sesje starego klienta, których nie ma w tabeli. Najwięcej ich w pasie słabego sprzętu.',
  boty: 'Szare klocki w ramce u dołu tabeli: wiersze botów testowych, bez awarii. W Stacji ich nie było.',
  spis: 'Spis pełny: liczymy każdy wiersz tabeli. Pasek tabeli stoi na lewo od przerywanej kreski prawdy.',
  proba: 'Pomarańczowe klocki: wylosowane wiersze. Kropki nad paskiem próby: wyniki kolejnych losowań; niebieska kreska — wynik całej tabeli, przerywana — prawda w Stacji.',
  filtr: 'Wiersze botów odfiltrowane (blade). Dziury po starym kliencie zostały: filtr ich nie wypełni.',
  odpowiedz: 'Ten sam dzień jako cztery zbiory. Raport podaje wynik razem z nazwą zbioru, z którego go policzono.',
};

function parts(s: State, look: Look, seed: number): Parts {
  const st = look.sample ? sampleStats(s) : null;
  const botsMode = look.bots;
  return stationParts({
    day: s,
    seed,
    counts: phaseCounts(s),
    titles: look.titles,
    revealMissing: look.revealMissing,
    table: look.table,
    bots: BOTS,
    botsMode,
    sample: st ? { n: st.n, k: st.k, reps: st.reps, frameRate: rates(countsOf(s, BOTS)).table } : null,
    bars: look.bars,
  });
}

function overlays(s: State, look: Look): OverlaySpec[] | undefined {
  if (look.overlay === 'braki') return [missingOverlay(countsOf(s, 0))];
  if (look.overlay === 'zbiory') return [summaryOverlay(countsOf(s, BOTS))];
  return undefined;
}

const partsCache = new WeakMap<State, Map<string, Parts>>();
/** Części obrazu niezależne od chwili animacji — liczone raz na stan (i wariant), w klatkach tylko przesuwane. */
function cachedParts(s: State, seed: number, variant: 'widok' | 'bez-proby' = 'widok'): Parts {
  let m = partsCache.get(s);
  if (!m) {
    m = new Map();
    partsCache.set(s, m);
  }
  const key = `${variant}:${seed}`;
  let p = m.get(key);
  if (!p) {
    p = variant === 'widok' ? parts(s, LOOK[s.phase], seed) : parts({ ...s, sample: null, repeats: null }, LOOK[s.phase], seed);
    m.set(key, p);
  }
  return p;
}

function view(s: State, env: Env): SceneSpec {
  const look = LOOK[s.phase];
  const spec: SceneSpec = { ...assemble(cachedParts(s, env.seed)), caption: CAPTIONS[s.phase] };
  const ov = overlays(s, look);
  if (ov) spec.overlays = ov;
  if (look.emphasize) spec.emphasize = look.emphasize;
  return spec;
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 2: kopie klocków przepływają ze Stacji do tabeli, kolumna po kolumnie. */
function flowFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const p = cachedParts(next, env.seed);
  const table = p.table.map((it) => {
    const to = it.pos[0];
    const from = to - TABLE_DX;
    const delay = 0.5 * ((from - FIELD_X[0]) / FIELD_W);
    const q = phase(t, delay, delay + 0.5);
    return { ...it, pos: [lerp(from, to, q), it.pos[1], it.pos[2]] as Vec3, opacity: q < 0.02 ? 0 : 1 };
  });
  return { ...assemble({ ...p, table }), caption: 'Sesje z telemetrią przepływają do tabeli.' };
}

/** Krok 4: wiersze botów wpadają do tabeli z prawej strony. */
function botsFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const p = cachedParts(next, env.seed);
  const sizes = botSizes(BOTS);
  const from = { x: FIELD_X[2] + FIELD_W * 0.6, y: BAND_TOP[0] - 1 };
  let arrived = 0;
  const bots = p.bots.map((it, j) => {
    const z = botSlot(j);
    const delay = 0.6 * (j / Math.max(1, sizes.length - 1));
    const q = phase(t, delay, delay + 0.4);
    if (q >= 1) arrived += sizes[j];
    const y = lerp(from.y, z.y, ease(q)) + (it.pos[1] - z.y);
    return { ...it, pos: [lerp(from.x, z.x, q), y, it.pos[2]] as Vec3, opacity: q <= 0 ? 0 : 1 };
  });
  // pasek tabeli liczy wiersze botów, które już dotarły
  const c = countsOf(next, 0);
  const rate = c.realCrash / (c.real + arrived);
  const bar: BarSpec = { field: 1, rate, label: `odsetek awarii: ${pct(rate)}`, color: 'blue', tags: ['operat', 'operat-awaria'] };
  const popBar: BarSpec = { field: 0, rate: rates(c).pop, label: '', color: 'blue', tags: ['populacja', 'awaria'] };
  const labels = p.labels.map((l) => (l.key === 'wynik1' ? barLabel(bar) : l.key === 'pas1-3' ? { ...l, text: `boty testowe: ${wierszy(arrived)}` } : l));
  return { ...assemble({ ...p, bots, bars: barItems([popBar, bar]), labels }), caption: 'Do tabeli wpadają wiersze botów testowych.' };
}

/** Numer klocka Stacji dla każdej sesji (do szukania, skąd pochodzi wiersz próby). */
function blockOfSession(blocks: PopBlock[], wanted: Iterable<number>): Map<number, PopBlock> {
  const need = new Set(wanted);
  const m = new Map<number, PopBlock>();
  for (const b of blocks) for (const i of b.sessions) if (need.has(i)) m.set(i, b);
  return m;
}

const sourceCache = new WeakMap<Uint32Array, Array<{ x: number; y: number }>>();

/** Skąd startuje każdy klocek próby: miejsce w tabeli wiersza, od którego zaczyna się ten klocek. */
function sampleSources(s: State, seed: number): Array<{ x: number; y: number }> {
  const hit = sourceCache.get(s.sample!);
  if (hit) return hit;
  const real = realRows(s);
  // wiersze próby w tej samej kolejności co klocki próby: z awarią najpierw
  const rows = Array.from(s.sample!).sort((a, b) => rowCrash(s, real, b) - rowCrash(s, real, a) || a - b);
  const firsts = rows.filter((_, j) => j % PER_BLOCK === 0);
  const map = blockOfSession(popBlocks(s, s.old, seed), firsts.filter((r) => r < real.length).map((r) => real[r]));
  const out: Array<{ x: number; y: number }> = [];
  for (const r of firsts) {
    if (r < real.length) out.push(tableSlot(map.get(real[r])!));
    else out.push(botSlot(Math.floor((r - real.length) / PER_BLOCK)));
  }
  sourceCache.set(s.sample!, out);
  return out;
}

/** Krok 6: wylosowane wiersze świecą w tabeli, potem ich kopie jadą do pola próby. */
function sampleFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const p = cachedParts(next, env.seed, 'bez-proby');
  const m = sampleMotion(next, env.seed);
  const glow = phase(t, 0, 0.25);
  const sample = m.items.map((it, j) => {
    const q = phase(t, m.delay[j], m.delay[j] + 0.4);
    const pos: Vec3 = [lerp(m.from[j].x, it.pos[0], q), lerp(m.from[j].y, it.pos[1] - m.dy[j], q) + m.dy[j], it.pos[2]];
    return { ...it, pos, opacity: glow, glow: t < 0.35 };
  });
  return { ...assemble({ ...p, sample }), caption: 'Wylosowane wiersze świecą w tabeli i trafiają do pola próby.' };
}

/** Części animacji próby niezależne od t (klocki w miejscu docelowym, starty, opóźnienia) — liczone raz na próbę. */
const motionCache = new WeakMap<Uint32Array, { items: BlockItem[]; from: Array<{ x: number; y: number }>; dy: number[]; delay: number[] }>();
function sampleMotion(s: State, seed: number): { items: BlockItem[]; from: Array<{ x: number; y: number }>; dy: number[]; delay: number[] } {
  const hit = motionCache.get(s.sample!);
  if (hit) return hit;
  const st = sampleStats(s)!;
  const from = sampleSources(s, seed);
  const items = sampleItems(st.n, st.k);
  const dy = items.map((it, j) => it.pos[1] - sampleSlot(j).y);
  const delay = items.map((_, j) => 0.25 + 0.35 * (j / Math.max(1, from.length - 1)));
  const out = { items, from, dy, delay };
  motionCache.set(s.sample!, out);
  return out;
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const intTerm = (label: string, n: number, tag?: string): FormulaTerm => term(label, n, fmtInt(n), tag);
const pctTerm = (label: string, x: number, tag?: string): FormulaTerm => term(label, x, pct(x), tag);
/** Odsetek jako liczba punktów procentowych (bez znaku %), do różnic: „13,43”. */
const ptsTerm = (label: string, x: number, tag?: string): FormulaTerm => term(label, shownPts(x), fmtFixed(shownPts(x), PCT_DIGITS), tag);

function rateFormula(label: string, k: number, kLabel: string, n: number, nLabel: string, tags: [string, string]): LiveFormula {
  const r = k / n;
  return { result: pctTerm(label, r, tags[0]), expr: [intTerm(kLabel, k, tags[0]), '/', intTerm(nLabel, n, tags[1])] };
}

/** Rozjazd operatu w punktach procentowych, liczony z POKAZANYCH odsetków. */
export function gapFormula(frameRate: number, frameLabel: string, popRate: number, tag = 'operat'): LiveFormula {
  const a = shownPts(frameRate);
  const b = shownPts(popRate);
  const d = Math.round((a - b) * 10 ** PCT_DIGITS) / 10 ** PCT_DIGITS;
  return {
    result: term('rozjazd operatu (w punktach procentowych)', d, fmtSigned(d, PCT_DIGITS), tag),
    expr: [ptsTerm(`${frameLabel} (w %)`, frameRate, tag), '−', ptsTerm('odsetek w Stacji (w %)', popRate, 'populacja')],
  };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));

// ───────────────────────────── predykcja (krok 3) ─────────────────────────────

const predictMissing: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MISSING,
  title: 'odsetek awarii w tabeli',
  prompt: `W tabeli brakuje ${sesji(T.old)} ze starego klienta, który nie wysyła telemetrii. Odsetek awarii w Stacji wynosi ${pct(TR.pop)}.\n\n**Odsetek awarii policzony na tabeli będzie wyższy, niższy czy taki sam jak w Stacji?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'wyzszy', text: 'wyższy' },
      { id: 'nizszy', text: 'niższy' },
      { id: 'taki-sam', text: 'taki sam — brakuje tylko kawałka danych' },
    ],
  },
  hints: [
    'Spójrz na pole tabeli: w którym pasie sprzętu jest najwięcej pustych miejsc?',
    `Słaby sprzęt psuje się najczęściej: awarię ma ${fmtPct(truth().crash[0] / truth().pop[0])} jego sesji, na średnim ${fmtPct(truth().crash[1] / truth().pop[1])}, na mocnym ${fmtPct(truth().crash[2] / truth().pop[2])}.`,
    'Z tabeli ubywa głównie sesji, które psują się często. Zostają te, które psują się rzadziej, więc odsetek awarii wśród pozostałych spada.',
  ],
  explanation: 'Brak danych zmienia wynik, gdy brakujący różnią się od reszty. Tu brakuje głównie słabego sprzętu, który psuje się najczęściej.',
  reveal(answer, state) {
    const s = state as State;
    const r = rates(countsOf(s, 0));
    const truthText = `niższy: ${pct(r.real)} w tabeli wobec ${pct(r.pop)} w Stacji`;
    const why = `Wśród brakujących awarię miało ${pct(r.missing)} sesji — więcej niż w całej Stacji, bo stary klient działa głównie na słabym sprzęcie.`;
    if (answer === 'nizszy') return { truthText, verdict: 'trafione', comment: `Tak. ${why} Ich ubyło, więc w tabeli awarii jest relatywnie mniej.` };
    if (answer === 'taki-sam')
      return { truthText, verdict: 'daleko', comment: `Taki sam wyszedłby tylko wtedy, gdyby brakowało przypadkowych sesji. ${why} Ich brak ściąga odsetek w dół.` };
    return { truthText, verdict: 'daleko', comment: `Odwrotnie. ${why} Z tabeli ubyło więc sesji z awarią bardziej niż innych.` };
  },
  samples: { correct: 'nizszy', wrong: 'taki-sam' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'populacja',
    title: 'Populacja: cała Stacja',
    what: (s) => {
      const c = countsOf(s, 0);
      return `Na scenie wszystkie wczorajsze sesje Stacji: ${sesji(c.pop)}. Jeden klocek to ${fmtInt(PER_BLOCK)} sesji, a wyższy klocek — sesje z awarią. Pasy to klasy sprzętu: słaby, średni i mocny. Awarię ${verbFor(c.popCrash, 'miała', 'miały', 'miało')} ${sesji(c.popCrash)}; pasek pod polem pokazuje ich odsetek.`;
    },
    why: (s) =>
      `To jest [[populacja]] (population): wszystkie jednostki, o których chcemy coś powiedzieć — tu wszystkie wczorajsze sesje. Odsetek ${pct(rates(countsOf(s, 0)).pop)} to prawda o Stacji. W pracy zwykle jej nie znamy; tutaj znamy, bo świat jest wygenerowany. Przerywana kreska zostaje na scenie do końca: każdy następny wynik porównamy właśnie z nią.`,
    formulas: (s) => {
      const c = countsOf(s, 0);
      return [
        {
          result: intTerm('sesje z awarią', c.popCrash, 'awaria'),
          expr: [intTerm('awarie na słabym sprzęcie', c.byHw[0].crash), '+', intTerm('na średnim', c.byHw[1].crash), '+', intTerm('na mocnym', c.byHw[2].crash)],
        },
        rateFormula('odsetek awarii w Stacji', c.popCrash, 'sesje z awarią', c.pop, 'wszystkie sesje', ['awaria', 'populacja']),
      ];
    },
    apply: (s) => ({ ...s, phase: 'populacja' }),
  },
  {
    id: 'operat',
    title: 'Operat: tabela sesje',
    what: (s) => {
      const c = countsOf(s, 0);
      return `Sesje przepływają do tabeli \`sesje\` w BigQuery: każda sesja, która wysłała telemetrię, dostaje jeden wiersz. Dotarło ${sesji(c.real)} z ${fmtInt(c.pop)}. Klocek w tabeli stoi w tym samym miejscu co w Stacji, więc w polu tabeli widać puste miejsca.`;
    },
    why: () =>
      `Tabela to [[operat]] (sampling frame): lista, z której naprawdę liczymy albo losujemy. Populacja mówi, *o czym* chcemy coś powiedzieć; operat — *z czego* liczymy. Puste miejsca to sesje, które w Stacji były, a do tabeli nie trafiły. W następnym kroku sprawdzimy, czyje to sesje i czy ich brak zmienia wynik.`,
    formulas: (s) => {
      const c = countsOf(s, 0);
      return [{ result: intTerm('sesje w tabeli', c.real, 'operat'), expr: [intTerm('wszystkie sesje Stacji', c.pop, 'populacja'), '−', intTerm('sesje bez telemetrii', c.old)] }];
    },
    apply: (s) => ({ ...s, phase: 'operat' }),
    animate: { duration: 3.5, frame: flowFrame, lead: 'Sesje z telemetrią przepływają ze Stacji do tabeli.' },
  },
  {
    id: 'braki',
    title: 'Kogo brakuje',
    what: (s) => {
      const c = countsOf(s, 0);
      const h = c.byHw;
      return `Brakujące sesje szarzeją w polu Stacji. To sesje starego klienta, który nie wysyła telemetrii. Brakuje ${fmtInt(h[0].old)} z ${fmtInt(h[0].pop)} sesji na słabym sprzęcie, ${fmtInt(h[1].old)} z ${fmtInt(h[1].pop)} na średnim i ${fmtInt(h[2].old)} z ${fmtInt(h[2].pop)} na mocnym (tabela w rogu). Wśród ${fmtCountCase(c.old, 'brakującej sesji', 'brakujących sesji')} awarię ${verbFor(c.oldCrash, 'miała', 'miały', 'miało')} ${fmtInt(c.oldCrash)}.`;
    },
    why: (s) => {
      const r = rates(countsOf(s, 0));
      const dir = r.missing > r.pop ? 'częściej' : 'rzadziej';
      return `Taki brak to [[niedopokrycie]] (undercoverage): część populacji nie trafia do operatu. Sam brak nie szkodzi. Szkodzi, gdy brakujący różnią się od reszty. Tu brakuje głównie słabego sprzętu, a brakujące sesje psuły się ${dir} niż całość: ${pct(r.missing)} wobec ${pct(r.pop)}. Dlatego w tabeli odsetek awarii wynosi ${pct(r.real)} zamiast ${pct(r.pop)}. W następnym kroku zobaczymy, że do tabeli trafia też coś, czego w Stacji nie było.`;
    },
    formulas: (s) => {
      const c = countsOf(s, 0);
      return [
        rateFormula('odsetek awarii wśród brakujących', c.oldCrash, 'awarie wśród brakujących', c.old, 'brakujące sesje', ['brak-awaria', 'brak']),
        rateFormula('odsetek awarii w tabeli', c.realCrash, 'awarie w tabeli', c.real, 'wiersze tabeli', ['operat-awaria', 'operat']),
      ];
    },
    predict: predictMissing,
    apply: (s) => ({ ...s, phase: 'braki' }),
  },
  {
    id: 'boty',
    title: 'Kto jest nadmiarowy',
    what: (s) => {
      const c = countsOf(s, BOTS);
      return `Do tabeli dochodzi ${wierszy(c.bots)} z nocnych testów automatycznych: boty uruchamiają klienta, przechodzą scenariusz i wysyłają telemetrię jak gracze. Mają flagę \`czy_test\` i żadnej awarii. Tabela ma teraz ${wierszy(c.rows)}.`;
    },
    why: (s) => {
      const r0 = rates(countsOf(s, 0));
      const r = rates(countsOf(s, BOTS));
      return `To [[nadpokrycie]] (overcoverage): w operacie są elementy spoza populacji. Boty nie są wczorajszymi sesjami graczy, a liczą się w mianowniku. Nie mają awarii, więc ściągają odsetek dalej w dół: z ${pct(r0.real)} do ${pct(r.table)}. W następnym kroku policzymy wynik na całej tabeli i porównamy go z prawdą.`;
    },
    formulas: (s) => {
      const c = countsOf(s, BOTS);
      const r = rates(c).table;
      return [
        {
          result: pctTerm('odsetek awarii w całej tabeli', r, 'operat-awaria'),
          expr: [intTerm('awarie w tabeli', c.realCrash, 'operat-awaria'), '/', '(', intTerm('wiersze sesji graczy', c.real, 'operat-gracze'), '+', intTerm('wiersze botów', c.bots, 'boty'), ')'],
          note: `Mianownik: ${fmtInt(c.real)} + ${fmtInt(c.bots)} = ${wierszy(c.rows)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'boty' }),
    animate: { duration: 3, frame: botsFrame, lead: 'Do tabeli dochodzą wiersze z nocnych testów automatycznych.' },
  },
  {
    id: 'spis',
    title: 'Spis całego operatu',
    what: (s) => {
      const c = countsOf(s, BOTS);
      const r = rates(c);
      const g = shownPts(r.table) - shownPts(r.pop);
      return `Liczymy na wszystkich ${fmtInt(c.rows)} wierszach tabeli, bez losowania: każdy wiersz dokładnie raz. Wychodzi ${pct(r.table)}. W Stacji jest ${pct(r.pop)}, więc wynik z tabeli jest ${g < 0 ? 'niższy' : 'wyższy'} o ${punktow(g)}.`;
    },
    why: () =>
      `Przegląd wszystkich elementów operatu to [[spis pełny]] (census). Nie ma w nim losowania, więc nie ma też rozrzutu: przy każdym przeliczeniu wychodzi to samo. A jednak wynik jest przesunięty względem Stacji, bo spis pełny opisuje operat, nie populację. Dokładny rachunek nie naprawia złej listy. W następnym kroku zamiast liczyć wszystko, wylosujemy część tabeli.`,
    formulas: (s) => {
      const r = rates(countsOf(s, BOTS));
      return [{ ...gapFormula(r.table, 'odsetek w całej tabeli', r.pop), note: 'Wynik ujemny: tabela pokazuje mniej awarii, niż było w Stacji. Ten rozjazd znamy tylko dlatego, że świat jest wygenerowany.' }];
    },
    apply: (s) => ({ ...s, phase: 'spis' }),
  },
  {
    id: 'proba',
    title: 'Próba z operatu',
    what: (s) => {
      const st = sampleStats(s)!;
      const c = countsOf(s, BOTS);
      const lo = Math.min(...st.reps);
      const hi = Math.max(...st.reps);
      return `Losujemy ${fmtInt(st.n)} z ${fmtInt(c.rows)} wierszy tabeli: każdy wiersz z tą samą szansą, bez powtórzeń. Wylosowane wiersze są pomarańczowe w polu próby. Awarię ma ${fmtInt(st.k)} z nich, czyli ${pct(st.rate)}. Kropki nad paskiem próby to ${fmtInt(st.reps.length)} kolejnych losowań po ${wierszy(st.n)}: wyniki od ${pct(lo)} do ${pct(hi)}.`;
    },
    why: (s) => {
      const st = sampleStats(s)!;
      const c = countsOf(s, BOTS);
      const r = rates(c);
      const spread = typicalSpread(r.table, st.n, c.rows) * 100;
      const near = Math.abs(st.rate - r.table) <= Math.abs(st.rate - r.pop);
      const head = `Wylosowana część operatu to [[próba]] (sample). Jej wynik skacze od losowania do losowania, typowo o około ${punktow(spread, 1)}, ale skacze wokół wyniku całej tabeli (${pct(r.table)}), a nie wokół prawdy w Stacji (${pct(r.pop)}).`;
      const ours = near
        ? ` Nasz wynik ${pct(st.rate)} też leży bliżej wyniku tabeli.`
        : ` Tym razem nasz wynik ${pct(st.rate)} wypadł bliżej prawdy — to zbieg okoliczności: średnio ${fmtInt(st.reps.length)} kolejnych losowań daje ${pct(st.repRate)}, przy wyniku tabeli.`;
      return `${head}${ours} Losowanie wiernie odtwarza tabelę — razem z jej lukami i botami. Przed lukami operatu nie chroni. W następnym kroku sprawdzimy, co da się naprawić filtrem.`;
    },
    formulas: (s) => {
      const st = sampleStats(s)!;
      return [
        rateFormula('odsetek awarii w próbie', st.k, 'awarie w próbie', st.n, 'wylosowane wiersze', ['proba-awaria', 'proba']),
        {
          ...rateFormula('odsetek we wszystkich powtórzeniach razem', s.repeats!.reduce((a, b) => a + b, 0), 'awarie we wszystkich powtórzeniach', st.n * st.reps.length, 'wiersze we wszystkich powtórzeniach', ['powtorki', 'powtorki']),
          note: `${fmtInt(st.reps.length)} losowań po ${wierszy(st.n)}. Ich wspólny wynik leży przy wyniku tabeli, nie przy prawdzie w Stacji.`,
        },
      ];
    },
    apply: (s, env) => {
      const real = realRows(s);
      const rows = real.length + BOTS;
      const r = env.rng(STREAM_SAMPLE);
      const sample = drawSample(rows, SAMPLE_N, r.fork());
      const repeats = repeatCrashes(s, real, rows, SAMPLE_N, REPEATS, r.fork());
      const next: State = { ...s, phase: 'proba', sample, repeats };
      // pamięć podręczna animacji wypełniana od razu: pierwsza klatka nie liczy układu tabeli od zera
      // (stan się nie zmienia — zapisujemy tylko w WeakMapach kluczowanych tym stanem)
      cachedParts(next, env.seed, 'bez-proby');
      sampleMotion(next, env.seed);
      return next;
    },
    animate: { duration: 4, frame: sampleFrame, lead: `Losujemy ${wierszy(SAMPLE_N)} z tabeli.` },
  },
  {
    id: 'filtr',
    title: 'Co naprawi filtr',
    what: (s) => {
      const c = countsOf(s, 0);
      return `Dopisujemy do zapytania \`WHERE NOT czy_test\`. Wiersze botów wypadają z liczenia (w polu tabeli są blade). Zostaje ${wierszy(c.real)}, w tym ${awarii(c.realCrash)}: ${pct(rates(c).real)}.`;
    },
    why: () =>
      `Filtr naprawia nadpokrycie, bo boty mają w tabeli znacznik. Niedopokrycia filtr nie naprawi: brakujących wierszy w tabeli po prostu nie ma, więc nie ma czego odfiltrować. Do tego potrzebna jest wiedza spoza tabeli — na przykład ile sesji starego klienta było na każdym sprzęcie (z logów serwera logowania). Jak z niej skorzystać, pokażą lekcja 5.9 (wagi) i lekcja 11.11 (wyrównanie składu). W następnym kroku odpowiadamy na pytanie z początku.`,
    formulas: (s) => {
      const c = countsOf(s, 0);
      const r = rates(c);
      return [
        rateFormula('odsetek awarii w tabeli bez botów', c.realCrash, 'awarie w tabeli', c.real, 'wiersze sesji graczy', ['operat-awaria', 'operat-gracze']),
        { ...gapFormula(r.real, 'odsetek w tabeli bez botów', r.pop, 'operat-gracze'), note: 'Rozjazd zmalał, ale nie zniknął: zostało niedopokrycie.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'filtr', sample: null, repeats: null }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const c = countsOf(s, BOTS);
      const r = rates(c);
      return `Wracamy do pytania. Liczba ${pct(r.table)} to odsetek awarii wśród wszystkich wierszy tabeli, razem z botami. Po odfiltrowaniu botów wychodzi ${pct(r.real)}, ale to wciąż wynik dla sesji klienta z telemetrią, a pytanie dotyczyło wszystkich sesji Stacji. To nie ten sam zbiór. Zdanie do raportu: „Wśród sesji klienta z telemetrią odsetek awarii wynosi ${fmtPct(r.real, 1)}; w całej Stacji jest najpewniej wyższy, bo brak danych dotyczy głównie słabego sprzętu”.`;
    },
    why: () =>
      `Każdy wynik opisuje zbiór, z którego go policzono, dlatego podaje się go razem z nazwą operatu. Kierunek przesunięcia da się ocenić bez znajomości prawdy: wystarczy wiedzieć, kogo brakuje i czy ta grupa psuje się częściej, czy rzadziej niż reszta. Wzór poniżej pokazuje, że po dołożeniu brakujących wraca dokładnie prawda. W pracy taką wiedzę o brakujących daje zewnętrzna lista, na przykład logi serwera logowania (lekcja 5.23).`,
    formulas: (s) => {
      const c = countsOf(s, 0);
      return [
        {
          result: pctTerm('odsetek awarii w Stacji', c.popCrash / c.pop, 'populacja'),
          expr: [
            '(',
            intTerm('awarie w tabeli bez botów', c.realCrash, 'operat-awaria'),
            '+',
            intTerm('awarie wśród brakujących', c.oldCrash, 'brak-awaria'),
            ')',
            '/',
            '(',
            intTerm('sesje w tabeli bez botów', c.real, 'operat-gracze'),
            '+',
            intTerm('brakujące sesje', c.old, 'brak'),
            ')',
          ],
          note: 'Liczb o brakujących nie ma w tabeli. Tu je znamy, bo świat jest wygenerowany.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 5.1: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem: próba z kroku 6 wypada blisko wyniku tabeli (13,2% wobec 13,43%), a 20 powtórzeń rozkłada się po obu jej stronach (kryteria: tests/lessons/5.1.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_5_1 = 27;

const lesson: Lesson<State> = {
  id: '5.1',
  title: 'Z czego właściwie liczysz?',
  part: 5,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_5_1,
  question: () =>
    `Wczoraj w Stacji było **${sesji(N_POP)}**. W tabeli \`sesje\` w BigQuery jest ${wierszy(T.rows)}, a odsetek awarii policzony na **wszystkich** wierszach wynosi ${pct(TR.table)}. Czy to jest odsetek awarii w Stacji? O czym ta liczba naprawdę mówi?`,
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

/** Do testów i krok-po-kroku: numer kroku jako napis. */
export const stepLabel = krok;
