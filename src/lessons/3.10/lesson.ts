/**
 * LEKCJA 3.10 „Rozkład wykładniczy” — przerwy między błędami serwera, brak pamięci, alarm ciszy.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + pula liczb z generatora (u) + tempo tej fazy (suwak w kroku 2) + oś logarytmiczna (krok 6–7).
 * Przerwy, chwile błędów, histogramy, odczyty z danych — wszystko liczone z puli u.
 * Liczby o rozkładzie — ze wzoru; liczby z danych z dopiskiem „w tej dobie” / „w tych 10 minutach”.
 */
import { lerp, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALARM,
  ALARMS,
  BIN_W,
  DAY_GAPS,
  DEFAULT_SEED,
  HIST_MAX,
  LN2_SHOWN,
  MEAN0,
  MEDIAN0,
  NB,
  NEXT,
  NEXT_P,
  P10,
  P120,
  P60,
  RATE0,
  RATE_SLIDER,
  SEC,
  STEP_ORDER,
  STREAM_MAIN,
  SURV_MIN_LEFT,
  TL_MIN,
  WAIT,
  binCounts,
  countAbove,
  drawUniforms,
  errorTimes,
  gapsOf,
  meanOf,
  pdfExp,
  residual,
  round,
  sfExp,
  stepNo,
  summary,
  survivalPoints,
  type StepId,
} from './model';
import { STEP_LAYOUT, histTop, p3, p4, przerw, przerwGen, rateText, s1, sceneOf, sek, term, timelineActors, type HistLook, type Look, type Marker } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  u: Float64Array;
  /** Tempo błędów (na minutę) tej fazy — suwak w kroku 2. */
  rate: number;
  /** Oś pionowa krzywej „dłużej niż t” logarytmiczna (krok 6–7). */
  log: boolean;
}

export const PREDICT_MODE = '3.10-p-najczestsza';
export const PREDICT_REST = '3.10-p-reszta';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
export const sliderRate = (env: Env): number => round(Math.min(RATE_SLIDER.max, Math.max(RATE_SLIDER.min, num(env.params.tempo, RATE0))), 1);

function setup(env: Env): State {
  return { phase: 'pytanie', u: drawUniforms(env, DAY_GAPS, STREAM_MAIN), rate: RATE0, log: false };
}

/** Przerwy tej fazy (tempo z suwaka w kroku 2, poza nim — z pytania). */
export const gaps = (s: State): Float64Array => gapsOf(s.u, meanOf(s.rate));
/** Doba przerw przy tempie z pytania. */
export const dayGaps = (s: State): Float64Array => gapsOf(s.u, MEAN0);

const timesCache = new WeakMap<Float64Array, number[]>();
/** Chwile błędów w pierwszych 10 minutach. */
export function tenTimes(g: Float64Array): number[] {
  let t = timesCache.get(g);
  if (!t) timesCache.set(g, (t = errorTimes(g, TL_MIN * SEC)));
  return t;
}
/** Pełne przerwy pierwszych 10 minut. */
export const tenGaps = (g: Float64Array): Float64Array => g.subarray(0, tenTimes(g).length - 1);

const countsCache = new WeakMap<Float64Array, number[]>();
export function dayCounts(g: Float64Array): number[] {
  let c = countsCache.get(g);
  if (!c) countsCache.set(g, (c = binCounts(g, BIN_W, NB)));
  return c;
}

/** Histogram reszty czekania po WAIT s, przeskalowany do udziałów (do liczby wszystkich przerw). */
export function residHeights(g: Float64Array): { heights: number[]; m: number } {
  const m = countAbove(g, WAIT);
  // binCounts z przesunięciem bierze tylko nadwyżki ≥ 0, czyli przerwy dłuższe niż WAIT
  const raw = binCounts(g, BIN_W, NB, WAIT);
  return { heights: raw.map((c) => (m > 0 ? (c * g.length) / m : 0)), m };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const R = rateText(RATE0);
const M = fmtInt(MEAN0);
const SHIFT = WAIT / BIN_W;

// ───────────────────────────── obraz ─────────────────────────────

const LEGEND = 'kreska nad osią: błąd · odcinek pod osią: przerwa · słupki: przerwy według długości';
const LEGEND_TAIL = `pomarańczowe: przerwy dłuższe niż ${fmtInt(WAIT)} s · przerywany obrys: reszta czekania po ${fmtInt(WAIT)} s (udziały)`;
const X_TITLE = 'długość przerwy (s)';
const Y_TITLE = 'liczba przerw';

const markersCenter = (g: Float64Array): Marker[] => {
  void g;
  return [
    { key: 'mediana', value: MEDIAN0, text: `mediana ${sek(MEDIAN0)}`, row: 0 },
    { key: 'srednia', value: MEAN0, text: `średnia ${sek(MEAN0)}`, row: 1 },
  ];
};

const modelOf = (n: number, mean: number, opacity = 1) => ({ n, pdf: (x: number) => pdfExp(x, mean), opacity });

const topCache = new WeakMap<Float64Array, number>();
/** Skala doby (kroki 2–5 przy tempie z pytania): słupki, krzywa i obrys reszty mieszczą się bez przeskalowania między krokami. */
function dayTop(g: Float64Array, mean: number): number {
  let t = topCache.get(g);
  if (t === undefined) topCache.set(g, (t = histTop(dayCounts(g), modelOf(g.length, mean), BIN_W, residHeights(g).heights)));
  return t;
}

function dayHist(g: Float64Array, mean: number, extra: Partial<HistLook> = {}): HistLook {
  return { bw: BIN_W, nb: NB, counts: dayCounts(g), model: modelOf(g.length, mean), markers: [], top: dayTop(g, mean), xTitle: X_TITLE, yTitle: Y_TITLE, ...extra };
}

/** Krok 4 w chwili p ∈ [0, 1]: ogon pomarańczowy, kopie słupków jadą o 60 s w lewo i rosną do udziałów. */
function memHist(g: Float64Array, p: number): HistLook {
  const counts = dayCounts(g);
  const { heights, m } = residHeights(g);
  const scale = m > 0 ? g.length / m : 1;
  const move = phaseOf(p, 0.2, 0.6);
  const grow = phaseOf(p, 0.6, 0.95);
  const fade = phaseOf(p, 0.6, 1);
  const moving = counts.slice(SHIFT).map((c, j) => ({ key: `r${j}`, bin: j + SHIFT - SHIFT * move, h: c * lerp(1, scale, grow), opacity: lerp(0.95, 0.35, fade) }));
  return dayHist(g, MEAN0, {
    orangeFrom: SHIFT,
    markers: markersCenter(g),
    vline: { x: WAIT, text: `${fmtInt(WAIT)} s ciszy`, opacity: phaseOf(p, 0, 0.2) },
    moving,
    resid: { heights, opacity: fade },
  });
}

const lookCache = new WeakMap<State, Look>();
function look(s: State): Look {
  let l = lookCache.get(s);
  if (!l) lookCache.set(s, (l = buildLook(s)));
  return l;
}

function survLook(s: State) {
  const g = dayGaps(s);
  return { tMax: HIST_MAX, log: s.log, data: survivalPoints(g, HIST_MAX), mean: MEAN0, thr: { t: ALARM, text: `${fmtInt(ALARM)} s: ${fmtPct(P120, 1)}` }, xTitle: 't — długość ciszy (s)' };
}

function buildLook(s: State): Look {
  const g = gaps(s);
  const times = tenTimes(g);
  const tl = { times, until: TL_MIN * SEC };
  const ten = tenGaps(g);
  const tenCounts = binCounts(ten, BIN_W, NB);
  const tenHist: HistLook = { bw: BIN_W, nb: NB, counts: tenCounts, markers: [], top: histTop(tenCounts), xTitle: X_TITLE, yTitle: Y_TITLE };
  const dayTitle = `Doba: ${przerw(g.length)} na histogramie`;
  const beyond = countAbove(g, HIST_MAX);
  switch (s.phase) {
    case 'pytanie':
      return { title: `Pierwsze ${fmtInt(TL_MIN)} minut: błędy i przerwy`, legend: LEGEND, caption: 'Pusta oś czasu u góry i pusty histogram na dole. Błędy jeszcze nie przychodzą.', timeline: { ...tl, until: -1 }, hist: { ...tenHist, counts: tenCounts.map(() => 0) }, surv: null };
    case 'maszyna':
      return { title: `Pierwsze ${fmtInt(TL_MIN)} minut: błędy i przerwy`, legend: LEGEND, counter: `przerw: ${fmtInt(ten.length)}`, caption: `Oś czasu: błędy pierwszych ${fmtInt(TL_MIN)} minut. Histogram: ${przerw(ten.length)} według długości.`, timeline: tl, hist: tenHist, surv: null };
    case 'doba':
      return {
        title: dayTitle,
        legend: `słupki: przerwy z danych · ciągła linia: rozkład wykładniczy, tempo ${rateText(s.rate)} / min`,
        counter: beyond > 0 ? `dłuższych niż ${fmtInt(HIST_MAX)} s: ${fmtInt(beyond)}` : undefined,
        caption: `Słupki: ${przerw(g.length)} (koszyki co ${fmtInt(BIN_W)} s). Linia: ile przerw wypada na koszyk według wzoru.`,
        timeline: tl,
        hist: dayHist(g, meanOf(s.rate)),
        surv: null,
      };
    case 'rozrzut':
      return { title: dayTitle, legend: 'kreski: mediana i średnia ze wzoru · ciągła linia: rozkład wykładniczy', caption: 'Mediana leży na lewo od średniej: rzadkie długie przerwy ciągną średnią w prawo.', timeline: tl, hist: dayHist(g, MEAN0, { markers: markersCenter(g) }), surv: null };
    case 'pamiec':
    case 'dlaczego':
      return {
        title: s.phase === 'pamiec' ? `Po ${fmtInt(WAIT)} s ciszy: co zostaje do czekania` : 'Reszta czekania a przerwa od początku',
        legend: LEGEND_TAIL,
        caption: 'Obrys przerywany: przerwy dłuższe niż minuta po odjęciu minuty, przeskalowane do udziałów (jest ich mniej, więc porównujemy odsetki, nie liczby).',
        timeline: { ...tl, orangeOver: WAIT },
        hist: memHist(g, 1),
        surv: null,
      };
    default:
      return {
        title: s.log ? 'Odsetek przerw dłuższych niż t (oś logarytmiczna)' : 'Odsetek przerw dłuższych niż t',
        legend: `gruba linia: dane tej doby · cienka: wzór e^(−t / ${M})`,
        caption: s.log ? 'Na osi logarytmicznej wzór jest linią prostą, a dane idą wzdłuż niej.' : 'Na osi liniowej krzywa opada coraz wolniej; przełącz oś na logarytmiczną.',
        timeline: tl,
        hist: null,
        surv: survLook(s),
      };
  }
}

function view(s: State): SceneSpec {
  return sceneOf(look(s));
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: 10 minut błędów — kreski pojawiają się, każda zakończona przerwa trafia do histogramu. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  const until = t * TL_MIN * SEC;
  const times = base.timeline!.times;
  let done = 0;
  while (done + 1 < times.length && times[done + 1] <= until) done++;
  const counts = binCounts(gaps(next).subarray(0, done), BIN_W, NB);
  return sceneOf({ ...base, counter: `przerw: ${fmtInt(done)}`, timeline: { ...base.timeline!, until }, hist: { ...base.hist!, counts }, caption: 'Błędy przychodzą w losowych chwilach; każda zakończona przerwa trafia do histogramu.' });
}

const timelineCache = new WeakMap<State, ActorSpec[]>();

/** Krok 2: reszta doby wpada do histogramu, skala rośnie, krzywa się pojawia. Oś czasu liczona raz. */
function dayFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let tl = timelineCache.get(next);
  if (!tl) timelineCache.set(next, (tl = timelineActors(STEP_LAYOUT, look(next).timeline)));
  const g = gaps(next);
  const k = tenGaps(g).length;
  const q = phaseOf(t, 0, 0.85);
  const shown = Math.round(k + (g.length - k) * q * q);
  const counts = binCounts(g.subarray(0, shown), BIN_W, NB);
  const mean = meanOf(next.rate);
  const model = modelOf(shown, mean, phaseOf(t, 0.4, 1));
  const base = look(next);
  return sceneOf({ ...base, timelineCache: tl, counter: `przerw na histogramie: ${fmtInt(shown)}`, hist: { ...base.hist!, counts, model, top: histTop(counts, model, BIN_W) } });
}

/** Krok 4: ogon pomarańczowy, przesunięcie o minutę w lewo, przeskalowanie do udziałów. */
function memFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let tl = timelineCache.get(next);
  if (!tl) timelineCache.set(next, (tl = timelineActors(STEP_LAYOUT, look(next).timeline)));
  return sceneOf({ ...look(next), timelineCache: tl, hist: memHist(gaps(next), t) });
}

// ───────────────────────────── liczby kroków ─────────────────────────────

export function tenStats(s: State): { n: number; sum: number; min: number; max: number; short: number; long: number } {
  const g = tenGaps(gaps(s));
  let sum = 0;
  let min = Infinity;
  let max = 0;
  let short = 0;
  let long = 0;
  for (const x of g) {
    sum += x;
    min = Math.min(min, x);
    max = Math.max(max, x);
    if (x < BIN_W) short++;
    if (x > WAIT) long++;
  }
  return { n: g.length, sum, min: g.length ? min : 0, max, short, long };
}

/** Średnie dalsze czekanie po WAIT s z POKAZANYCH liczb: suma nadwyżek (całkowita) / liczba przerw. */
export function restShown(s: State): { m: number; excess: number; mean: number; within: number } {
  const r = residual(dayGaps(s), WAIT, NEXT);
  const excess = Math.round(r.excess);
  return { m: r.n, excess, mean: r.n > 0 ? excess / r.n : 0, within: r.within };
}

/** Pierwszy koszyk (0–10 s) ze wzoru i koszyk 20–30 s jako różnica pokazanych liczb. */
const B0 = round(1 - sfExp(BIN_W, MEAN0), 3);
const E20 = round(sfExp(2 * BIN_W, MEAN0), 3);
const E30 = round(sfExp(3 * BIN_W, MEAN0), 3);
const B2 = round(E20 - E30, 3);
const LN_DAY = round(Math.log(DAY_GAPS), 2);
const ONE_A_DAY = Math.round(MEAN0 * LN_DAY);

// ───────────────────────────── predykcje ─────────────────────────────

/** Najwyższe słupki danych (wszystkie przy remisie). */
function tallest(c: number[]): number[] {
  const mx = Math.max(...c);
  return c.flatMap((v, i) => (v === mx ? [i] : []));
}
const binName = (i: number): string => `${fmtInt(i * BIN_W)}–${fmtInt((i + 1) * BIN_W)} s`;

const predictMode: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MODE,
  title: 'najczęstsza przerwa',
  prompt: `Błędy przychodzą średnio ${R} razy na minutę, czyli średnio co ${M} s, niezależnie od siebie. Za chwilę wpuścimy całą dobę przerw.\n\n**Jaka długość przerwy będzie najczęstsza?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'zero', text: 'bliska 0 s' },
      { id: 'ok20', text: `ok. ${fmtInt(2 * BIN_W)} s` },
      { id: 'ok30', text: `ok. ${M} s` },
      { id: 'ok60', text: `ok. ${fmtInt(WAIT)} s` },
    ],
  },
  hints: [
    'Czy po błędzie serwer musi „odczekać”, zanim może przyjść następny? Pomyśl o pierwszych sekundach po błędzie.',
    `W każdym ${fmtInt(BIN_W)}-sekundowym okienku szansa błędu jest taka sama. Przerwa krótsza niż ${fmtInt(BIN_W)} s wymaga jednego trafienia od razu; przerwa ${binName(2)} — dwóch pustych okienek, a dopiero potem trafienia.`,
    `Szansa przerwy ${binName(0)} = 1 − e^(−${fmtInt(BIN_W)} / ${M}) = ${p3(B0)}. Szansa przerwy ${binName(2)} = e^(−${fmtInt(2 * BIN_W)} / ${M}) − e^(−${M} / ${M}) = ${p3(E20)} − ${p3(E30)} = ${p3(B2)}. Każdy kolejny koszyk ma ${p3(P10)} poprzedniego, więc najwyższy jest pierwszy: przerwy bliskie 0 s.`,
  ],
  explanation: `Najczęstsze są przerwy najkrótsze: koszyk ${binName(0)} ma ${p3(B0)} wszystkich przerw, a każdy następny ${p3(P10)} poprzedniego. Średnia ${M} s to nie typowa przerwa — to wynik wielu krótkich i kilku bardzo długich.`,
  reveal(answer, state) {
    const s = state as State;
    const top = tallest(dayCounts(gaps(s)));
    const data = top.length === 1 ? `w tej symulacji najwyższy słupek to ${binName(top[0])}` : `w tej symulacji najwyższe słupki (remis): ${top.map(binName).join(', ')}`;
    const truthText = `ze wzoru najczęstsze są przerwy bliskie 0 s; ${data}`;
    if (answer === 'zero') return { truthText, verdict: 'trafione', comment: `Trafione. Słupki opadają od zera: koszyk ${binName(0)} ma ze wzoru ${p3(B0)} przerw, a każdy następny ${p3(P10)} poprzedniego.` };
    if (answer === 'ok30')
      return { truthText, verdict: 'daleko', comment: `„Średnio co ${M} s” kusi, ale średnia nie jest najczęstszą wartością. Przerwa ${binName(2)} ma ze wzoru szansę ${p3(B2)}, a ${binName(0)} — ${p3(B0)}: najkrótsze przerwy zdarzają się prawie dwa razy częściej.` };
    return { truthText, verdict: answer === 'ok20' ? 'blisko' : 'daleko', comment: `Błąd nie musi „dojrzewać”: w każdej chwili ma tę samą szansę, więc najwięcej przerw kończy się zaraz po starcie. Koszyk ${binName(0)}: ${p3(B0)} przerw, każdy następny ${p3(P10)} poprzedniego.` };
  },
  samples: { correct: 'zero', wrong: 'ok30' },
};

const predictRest: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_REST,
  title: 'czekanie po minucie ciszy',
  prompt: `Błędy przychodzą średnio co ${M} s. Od ostatniego błędu minęło już ${fmtInt(WAIT)} s ciszy.\n\n**Ile średnio jeszcze poczekamy na następny błąd?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'nic', text: 'prawie nic' },
      { id: 'mniej', text: `mniej niż ${M} s` },
      { id: 'tyle', text: `${M} s` },
      { id: 'wiecej', text: `więcej niż ${M} s` },
    ],
  },
  hints: [
    'Czy serwer „wie”, ile trwa już cisza? Od czego zależy szansa błędu w następnej sekundzie?',
    'Tempo jest stałe, a błędy niezależne: w każdej sekundzie szansa jest ta sama, bez względu na to, co działo się wcześniej.',
    `Skoro szansa w każdej sekundzie jest ta sama co na starcie, od chwili „${fmtInt(WAIT)} s ciszy” proces zaczyna się jakby od nowa: dalsze czekanie ma ten sam rozkład co przerwa od początku, więc średnio ${M} s.`,
  ],
  explanation: `Średnio ${M} s — tyle samo, co od początku ciszy. Przy stałym tempie i niezależnych błędach przeszłość nie zmienia szansy w następnych sekundach. Tę własność nazywa krok, który teraz się zaczyna.`,
  reveal(answer, state) {
    const s = state as State;
    const r = restShown(s);
    const truthText = `ze wzoru ${M} s; w tej dobie ${s1(r.mean)} (z ${przerwGen(r.m)} dłuższych niż ${fmtInt(WAIT)} s)`;
    const data = ` W tej dobie: ${s1(r.mean)}, z ${przerwGen(r.m)} — różnica od ${M} s to szum.`;
    if (answer === 'tyle') return { truthText, verdict: 'trafione', comment: `Trafione: cisza niczego nie „przybliża”.${data}` };
    if (answer === 'wiecej') return { truthText, verdict: 'daleko', comment: `Długa cisza nie zapowiada, że serwer „ucichł na dobre” — przy stałym tempie szansa w każdej sekundzie jest ta sama, więc dalsze czekanie wynosi średnio dokładnie ${M} s.${data}` };
    return { truthText, verdict: 'daleko', comment: `„Minuta ciszy, więc błąd jest blisko” to [[złudzenie gracza]] w wersji czasowej. Serwer niczego nie gromadzi: dalsze czekanie wynosi średnio ${M} s, tyle samo co od początku.${data}` };
  },
  samples: { correct: 'tyle', wrong: 'mniej' },
};

// ───────────────────────────── kroki ─────────────────────────────

/** Sekundy w tekście: „30 s”, przy suwaku z ułamkiem „85,7 s”. */
const meanShown = (rate: number): number => round(meanOf(rate), 1);

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: przerwy między błędami',
    what: (s) => {
      const t = tenStats(s);
      return `Na osi czasu u góry puszczamy ${fmtInt(TL_MIN)} minut pracy serwera Areny. Błędy (kreski nad osią) przychodzą ze stałym [[tempo|tempem]] ${R} na minutę, każdy niezależnie od poprzednich — to [[proces Poissona]] z lekcji 3.6. Czas między dwoma błędami to przerwa. Każdą zakończoną przerwę wyciągamy pod oś jako niebieski odcinek i odkładamy w histogramie według długości (koszyki co ${fmtInt(BIN_W)} s).\n\nW tych ${fmtInt(TL_MIN)} minutach pełnych przerw: ${fmtInt(t.n)}; najkrótsza ${s1(t.min)}, najdłuższa ${s1(t.max)}.`;
    },
    why: (s) => {
      const t = tenStats(s);
      const sh = `${fmtCount(t.short, 'przerwa', 'przerwy', 'przerw')} ${verbFor(t.short, 'trwała', 'trwały', 'trwało')} krócej niż ${fmtInt(BIN_W)} s`;
      const lg = t.long === 0 ? `żadna nie przekroczyła ${fmtInt(WAIT)} s` : `${fmtCount(t.long, 'przerwa', 'przerwy', 'przerw')} — dłużej niż ${fmtInt(WAIT)} s`;
      return `Średnio błąd przychodzi co ${M} s, ale przerwy wcale nie mają po ${M} s: ${sh}, a ${lg}. Nikt tego nie ustawia — tak wygląda czysty przypadek. Z ${przerwGen(t.n)} kształtu jeszcze nie widać; w następnym kroku wpuszczamy całą dobę.`;
    },
    formulas: (s) => {
      const t = tenStats(s);
      if (t.n === 0) return [];
      const sum = round(t.sum, 1);
      return [{ result: term(`średnia przerwa w tych ${fmtInt(TL_MIN)} minutach (s)`, sum / t.n, fmtFixed(sum / t.n, 1), 'dane'), expr: [term('suma przerw (s)', sum, fmtFixed(sum, 1), 'dane'), '/', term('liczba przerw', t.n, fmtInt(t.n))] }];
    },
    apply: (s) => ({ ...s, phase: 'maszyna', rate: RATE0 }),
    animate: { duration: 12, frame: machineFrame, lead: `Puszczamy ${fmtInt(TL_MIN)} minut błędów. Patrz, jak każda zakończona przerwa trafia do histogramu.` },
  },
  {
    id: 'doba',
    title: 'Doba przerw i kształt',
    predict: predictMode,
    what: (s) => {
      const m = meanShown(s.rate);
      const g = gaps(s);
      const over = countAbove(g, WAIT);
      const e60 = sfExp(WAIT, m);
      const e10 = sfExp(BIN_W, m);
      return `Wpuszczamy ${przerw(g.length)} — przy tempie ${R} na minutę to cała doba. Słupki opadają od zera: najwięcej jest przerw najkrótszych. Ten kształt to [[rozkład wykładniczy]] (exponential distribution); ciągła linia pokazuje go wzorem:\n\nszansa czekania dłużej niż t = e do potęgi (−t / średnia).\n\nPrzy tempie ${rateText(s.rate)} na minutę średnia przerwa = ${fmtInt(SEC)} / ${rateText(s.rate)} = ${fmtNum(m, 1)} s. Dla t = ${fmtInt(WAIT)} s: e^(−${fmtInt(WAIT)} / ${fmtNum(m, 1)}) = ${p3(e60)}. Co każde ${fmtInt(BIN_W)} s „przeżywa” ten sam ułamek przerw: e^(−${fmtInt(BIN_W)} / ${fmtNum(m, 1)}) = ${p3(e10)}. W tych danych dłuższych niż ${fmtInt(WAIT)} s: ${fmtInt(over)} z ${fmtInt(g.length)}.\n\nSuwak tempa (od ${rateText(RATE_SLIDER.min)} do ${rateText(RATE_SLIDER.max)} na minutę) zmienia całą krzywą.`;
    },
    why: (s) =>
      `Jeden parametr — tempo — ustala całą krzywą: średnią, wysokość przy zerze i to, jak szybko krzywa opada. Krzywa maleje „procentowo”: każde kolejne ${fmtInt(BIN_W)} s zabiera tę samą część przerw, które jeszcze trwają (przy tempie ${rateText(s.rate)} zostaje ${fmtPct(round(sfExp(BIN_W, meanShown(s.rate)), 3), 1)}). W następnym kroku liczymy średnią i rozrzut słownie.`,
    formulas: (s) => {
      const m = meanShown(s.rate);
      const g = gaps(s);
      const over = countAbove(g, WAIT);
      const e60 = round(sfExp(WAIT, m), 3);
      const e10 = round(sfExp(BIN_W, m), 3);
      return [
        { result: term('średnia przerwa (s)', round(SEC / s.rate, 1), fmtNum(m, 1), 'srednia'), expr: [term('sekund w minucie', SEC, fmtInt(SEC)), '/', term('tempo (błędów na minutę)', s.rate, rateText(s.rate))] },
        { result: term(`szansa czekania dłużej niż ${fmtInt(WAIT)} s`, e60, p3(e60), 'ogon'), expr: ['e do potęgi (', term('minus czas ciszy (s)', -WAIT, `−${fmtInt(WAIT)}`), '/', term('średnia przerwa (s)', m, fmtNum(m, 1), 'srednia'), ')'], note: 'Liczbę e do potęgi bierzemy z kalkulatora (przycisk eˣ).' },
        { result: term(`ułamek przerw, który przetrwa kolejne ${fmtInt(BIN_W)} s`, e10, p3(e10)), expr: ['e do potęgi (', term(`minus ${fmtInt(BIN_W)} s`, -BIN_W, `−${fmtInt(BIN_W)}`), '/', term('średnia przerwa (s)', m, fmtNum(m, 1), 'srednia'), ')'] },
        { result: term(`odsetek przerw dłuższych niż ${fmtInt(WAIT)} s w tych danych`, round(over / g.length, 3), p3(over / g.length), 'dane'), expr: [term(`przerwy dłuższe niż ${fmtInt(WAIT)} s`, over, fmtInt(over), 'dane'), '/', term('wszystkie przerwy', g.length, fmtInt(g.length))] },
      ];
    },
    controls: ['tempo'],
    apply: (s, env) => ({ ...s, phase: 'doba', rate: sliderRate(env) }),
    animate: { duration: 7, frame: dayFrame, lead: 'Wpuszczamy resztę doby, a na histogram kładziemy krzywą ze wzoru.' },
  },
  {
    id: 'rozrzut',
    title: 'Średnia i rozrzut słownie',
    what: (s) => {
      const d = summary(dayGaps(s));
      return `średnia przerwa = 1 / tempo = 1 / (${R} na minutę) = ${fmtNum(1 / RATE0, 2)} minuty = ${M} s. W rozkładzie wykładniczym [[odchylenie standardowe]] równa się średniej: też ${M} s. [[mediana|Mediana]] = średnia × ${fmtFixed(LN2_SHOWN, 3)} ≈ ${sek(MEDIAN0)}, bo e^(−${fmtFixed(LN2_SHOWN, 3)}) = ${fmtFixed(0.5, 2)}: dłuższa od mediany jest dokładnie połowa przerw. Na histogramie: kreski mediany i średniej.\n\nW tej dobie: średnia ${s1(d.mean)}, mediana ${s1(d.median)}, odchylenie ${s1(d.sd)}.`;
    },
    why: () =>
      `Połowa przerw jest krótsza niż ok. ${fmtInt(Math.round(MEDIAN0))} s, a średnią ${M} s podnosi rzadki ogon długich przerw — dlatego średnia stoi na prawo od mediany. „Odchylenie równe średniej” to znak rozpoznawczy tego rozkładu (wrócimy do niego w kroku ${krok('alarm')}). Teraz pierwsza część pytania: co zmienia minuta ciszy.`,
    formulas: (s) => {
      const d = summary(dayGaps(s));
      const sum = Math.round(d.sum);
      return [
        { result: term('średnia przerwa (s)', MEAN0, M, 'srednia'), expr: [term('sekund w minucie', SEC, fmtInt(SEC)), '/', term('tempo (błędów na minutę)', RATE0, R)] },
        { result: term('odchylenie standardowe (s)', MEAN0, M), expr: [term('średnia przerwa', MEAN0, M, 'srednia')], note: 'W rozkładzie wykładniczym odchylenie równa się średniej.' },
        { result: term('mediana (s)', MEDIAN0, fmtFixed(MEDIAN0, 1), 'mediana'), expr: [term('średnia przerwa', MEAN0, M, 'srednia'), '×', term('mnożnik mediany', LN2_SHOWN, fmtFixed(LN2_SHOWN, 3))] },
        { result: term('średnia w tej dobie (s)', sum / d.n, fmtFixed(sum / d.n, 1), 'dane'), expr: [term('suma przerw (s)', sum, fmtInt(sum), 'dane'), '/', term('liczba przerw', d.n, fmtInt(d.n))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'rozrzut', rate: RATE0 }),
  },
  {
    id: 'pamiec',
    title: 'Brak pamięci',
    predict: predictRest,
    what: (s) => {
      const r = restShown(s);
      return `Zostawiamy tylko przerwy dłuższe niż ${fmtInt(WAIT)} s — te, w których minęła już minuta ciszy (pomarańczowe; w tej dobie ${przerw(r.m)}). Od każdej odejmujemy ${fmtInt(WAIT)} s: zostaje to, ile jeszcze trzeba było czekać. Ich histogram przesuwamy do zera i przeskalowujemy do udziałów — tych przerw jest ${krotnie(DAY_GAPS / Math.max(1, r.m))} mniej niż wszystkich, więc porównujemy odsetki, nie liczby. Przerywany obrys prawie pokrywa się z niebieskimi słupkami: reszta czekania ma ten sam rozkład co przerwa od początku.\n\nTo [[brak pamięci]] (memorylessness): szansa błędu w najbliższych sekundach nie zależy od tego, ile już czekamy. Średnie dalsze czekanie w tej dobie: ${fmtInt(r.excess)} / ${fmtInt(r.m)} = ${fmtFixed(r.mean, 1)} s; ze wzoru ${M} s.`;
    },
    why: (s) => {
      const r = restShown(s);
      return `To odpowiedź na pierwszą część pytania: po minucie ciszy następny błąd nie jest „bliżej” — dalej czekamy średnio ${M} s, tyle samo co od początku. W tej dobie wyszło ${s1(r.mean)}; różnica to szum z ${przerwGen(r.m)}. Dlaczego tak jest i kiedy to nie działa — w następnym kroku.`;
    },
    formulas: (s) => {
      const r = restShown(s);
      return [
        { result: term(`średnie dalsze czekanie po ${fmtInt(WAIT)} s w tej dobie (s)`, r.mean, fmtFixed(r.mean, 1), 'reszta'), expr: [term(`suma nadwyżek ponad ${fmtInt(WAIT)} s`, r.excess, fmtInt(r.excess), 'reszta'), '/', term(`przerwy dłuższe niż ${fmtInt(WAIT)} s`, r.m, fmtInt(r.m), 'ogon')] },
        { result: term('średnie dalsze czekanie ze wzoru (s)', MEAN0, M), expr: [term('średnia przerwa', MEAN0, M, 'srednia')], note: 'Brak pamięci: reszta czekania ma ten sam rozkład co przerwa od początku.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'pamiec', rate: RATE0 }),
    animate: { duration: 7, frame: memFrame, lead: `Odcinamy przerwy krótsze niż ${fmtInt(WAIT)} s, a resztę przesuwamy o ${fmtInt(WAIT)} s w lewo.` },
  },
  {
    id: 'dlaczego',
    title: 'Dlaczego tak',
    what: (s) => {
      const g = dayGaps(s);
      const a = DAY_GAPS - countAbove(g, NEXT);
      const r = restShown(s);
      return `W każdej chwili błąd ma tę samą szansę — stałe tempo z lekcji 3.5 — bez względu na to, co było wcześniej. Serwer niczego nie „gromadzi”: minuta ciszy nie nakręca żadnej sprężyny. To ciągła wersja [[rozkład geometryczny|rozkładu geometrycznego]] z lekcji 3.3: tam czekaliśmy na pierwszy błąd przez kolejne sesje, tu sesje zastąpiły bardzo krótkie chwile.\n\nSprawdzenie na danych. Szansa błędu w najbliższych ${fmtInt(NEXT)} s ze wzoru: 1 − e^(−${fmtInt(NEXT)} / ${M}) = ${p3(NEXT_P)}. W tej dobie przerw krótszych niż ${fmtInt(NEXT)} s: ${fmtInt(a)} / ${fmtInt(DAY_GAPS)} = ${p3(a / DAY_GAPS)}. Wśród przerw, które przetrwały ${fmtInt(WAIT)} s, w ciągu następnych ${fmtInt(NEXT)} s skończyło się ${fmtInt(r.within)} / ${fmtInt(r.m)} = ${p3(r.m > 0 ? r.within / r.m : 0)}.\n\nInaczej jest z czekaniem, które ma etapy albo zużycie. Ładowanie sceny (pasek postępu): im dłużej trwa, tym bliżej końca. Gogle VR, które się zużywają: im starsze, tym częściej się psują (lekcja 3.14). Tam przeszłość coś mówi i brak pamięci nie obowiązuje.`;
    },
    why: () =>
      `Brak pamięci wolno zakładać tylko tam, gdzie zdarzenia przychodzą niezależnie ze stałym tempem. Myśl „tak długo nic nie było, więc zaraz będzie” to [[złudzenie gracza]] z lekcji 2.1 w wersji czasowej. Pułapka 2 pokazuje, jak wygląda reszta czekania przy ładowaniu. Następny krok wraca do drugiej części pytania: alarmu ciszy.`,
    formulas: (s) => {
      const g = dayGaps(s);
      const a = DAY_GAPS - countAbove(g, NEXT);
      const r = restShown(s);
      const e = round(sfExp(NEXT, MEAN0), 3);
      return [
        { result: term(`szansa błędu w najbliższych ${fmtInt(NEXT)} s (wzór)`, round(1 - e, 3), p3(1 - e), 'wzor'), expr: ['1', '−', term(`szansa ${fmtInt(NEXT)} s ciszy`, e, p3(e))], note: `szansa ${fmtInt(NEXT)} s ciszy = e^(−${fmtInt(NEXT)} / ${M}) = ${p3(e)}` },
        { result: term(`odsetek przerw krótszych niż ${fmtInt(NEXT)} s`, round(a / DAY_GAPS, 3), p3(a / DAY_GAPS), 'dane'), expr: [term(`przerwy krótsze niż ${fmtInt(NEXT)} s`, a, fmtInt(a), 'dane'), '/', term('wszystkie przerwy', DAY_GAPS, fmtInt(DAY_GAPS))] },
        {
          result: term(`odsetek kończących się w ${fmtInt(WAIT)}–${fmtInt(WAIT + NEXT)} s wśród dłuższych niż ${fmtInt(WAIT)} s`, round(r.m > 0 ? r.within / r.m : 0, 3), p3(r.m > 0 ? r.within / r.m : 0), 'reszta'),
          expr: [term(`skończyły się w ${fmtInt(WAIT)}–${fmtInt(WAIT + NEXT)} s`, r.within, fmtInt(r.within), 'reszta'), '/', term(`przerwy dłuższe niż ${fmtInt(WAIT)} s`, r.m, fmtInt(r.m), 'ogon')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'dlaczego', rate: RATE0 }),
  },
  {
    id: 'alarm',
    title: 'Alarm ciszy i rozpoznawanie',
    what: (s) => {
      const g = dayGaps(s);
      const d = summary(g);
      const sdS = round(d.sd, 1);
      const meanS = round(d.mean, 1);
      const x = countAbove(g, ALARM);
      return `Alarm „${fmtInt(ALARM / SEC)} minuty ciszy = serwer zawieszony”. Szansa ciszy dłuższej niż ${fmtInt(ALARM)} s = e^(−${fmtInt(ALARM)} / ${M}) = ${p4(P120)}. Fałszywych alarmów na dobę: ${fmtInt(DAY_GAPS)} × ${p4(P120)} = ${fmtNum(ALARMS, 1)}, czyli ok. ${fmtInt(Math.round(ALARMS))} — przy całkiem zdrowym serwerze. W tej dobie takich przerw było ${fmtInt(x)}.\n\nJak rozpoznać ten rozkład w danych: histogram przerw opada od zera, bez garbu; odchylenie ≈ średnia (w tej dobie ${fmtFixed(sdS, 1)} / ${fmtFixed(meanS, 1)} = ${fmtFixed(sdS / meanS, 2)}); odsetek przerw dłuższych niż t na osi logarytmicznej ([[skala logarytmiczna]], lekcja 0.5) układa się w linię prostą — przełącznik osi jest pod sceną. Linia z danych urywa się tam, gdzie zostaje mniej niż ${fmtInt(SURV_MIN_LEFT)} przerw: dalej to już szum.`;
    },
    why: () =>
      `Próg ciszy musi wynikać z rozkładu, a nie z „kilka razy średnia”: ${fmtInt(ALARM)} s to aż ${krotnie(ALARM / MEAN0)} średnia, a i tak daje ok. ${fmtInt(Math.round(ALARMS))} fałszywych alarmów dziennie. Próg, który bez powodu dzwoni średnio raz na dobę, to takie t, przy którym ${fmtInt(DAY_GAPS)} × e^(−t / ${M}) = 1, czyli t = ${M} × ${fmtFixed(LN_DAY, 2)} ≈ ${fmtInt(ONE_A_DAY)} s (${fmtFixed(LN_DAY, 2)} to potęga, do której trzeba podnieść e, żeby dostać ${fmtInt(DAY_GAPS)}; przycisk ln na kalkulatorze). Prosta linia na osi logarytmicznej to szybki test: jeśli dane się od niej wyginają, przerwy nie są wykładnicze i progi z tego wzoru nie obowiązują.`,
    formulas: (s) => {
      const g = dayGaps(s);
      const d = summary(g);
      const sdS = round(d.sd, 1);
      const meanS = round(d.mean, 1);
      const x = countAbove(g, ALARM);
      return [
        { result: term(`szansa ciszy dłuższej niż ${fmtInt(ALARM)} s`, P120, p4(P120), 'ogon'), expr: ['e do potęgi (', term('minus próg (s)', -ALARM, `−${fmtInt(ALARM)}`), '/', term('średnia przerwa (s)', MEAN0, M, 'srednia'), ')'] },
        { result: term('fałszywe alarmy na dobę (wzór)', ALARMS, fmtNum(ALARMS, 1), 'ogon'), expr: [term('przerwy w dobie', DAY_GAPS, fmtInt(DAY_GAPS)), '×', term(`szansa ciszy dłuższej niż ${fmtInt(ALARM)} s`, P120, p4(P120), 'ogon')] },
        { result: term(`odsetek przerw dłuższych niż ${fmtInt(ALARM)} s w tej dobie`, round(x / DAY_GAPS, 4), p4(x / DAY_GAPS), 'dane'), expr: [term('takie przerwy w tej dobie', x, fmtInt(x), 'dane'), '/', term('wszystkie przerwy', DAY_GAPS, fmtInt(DAY_GAPS))] },
        { result: term('odchylenie / średnia w tej dobie', round(sdS / meanS, 2), fmtFixed(sdS / meanS, 2)), expr: [term('odchylenie (s)', sdS, fmtFixed(sdS, 1)), '/', term('średnia (s)', meanS, fmtFixed(meanS, 1), 'srednia')], note: 'W rozkładzie wykładniczym ok. 1.' },
      ];
    },
    controls: ['log'],
    apply: (s, env) => ({ ...s, phase: 'alarm', rate: RATE0, log: env.params.log === true }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie i pokrewne',
    what: () =>
      `Telemetria: czas między błędami, teleportami, interakcjami, awariami stabilnego serwera; czas do następnego wejścia awatara do strefy. Nie: czas sesji, czas ładowania, czas do odejścia użytkownika — tam szansa końca zmienia się z czasem.\n\nPokrewne: [[rozkład Poissona]] (liczba zdarzeń w oknie, lekcja 3.5) — ten sam proces, inne pytanie; geometryczny (dyskretny odpowiednik, lekcja 3.3); gamma i Erlanga (czas do k-tego zdarzenia, lekcja 3.11); Weibulla (szansa końca zmienna w czasie, lekcja 3.14); jednostajny: −ln(liczba z generatora) × średnia daje przerwę wykładniczą (lekcja 3.8, potem lekcja 4.16).`,
    why: () =>
      `Odpowiedzi na pytanie lekcji. Po minucie ciszy następny błąd nie jest bliżej: dalej czekamy średnio ${M} s. Przeciętnie czekamy ${M} s, ale połowa przerw jest krótsza niż ok. ${fmtInt(Math.round(MEDIAN0))} s, a najczęstsze są przerwy bliskie zera. Alarm „${fmtInt(ALARM / SEC)} minuty ciszy” przy tempie ${R} na minutę dzwoni bez powodu ok. ${fmtInt(Math.round(ALARMS))} razy na dobę — próg trzeba wziąć z rozkładu.`,
    controls: ['log'],
    apply: (s, env) => ({ ...s, phase: 'gdzie', rate: RATE0, log: env.params.log === true }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.10: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.10',
  title: 'Minuta ciszy — czy następny błąd jest już blisko?',
  part: 3,
  level: 'rdzeń',
  requires: ['3.5'],
  defaultSeed: DEFAULT_SEED,
  question: `Błędy na serwerze Areny pojawiają się średnio ${R} razy na minutę, niezależnie od siebie. Od ostatniego błędu minęła minuta ciszy. Czy następny błąd jest teraz „bliżej” niż wtedy, gdy cisza dopiero się zaczęła? Jak długo przeciętnie czekamy na błąd i czy alarm „brak błędów przez ${fmtInt(ALARM / SEC)} minuty = serwer zawieszony” ma sens?`,
  params: [
    { id: 'tempo', label: 'Tempo (błędów na minutę)', kind: 'slider', default: RATE0, min: RATE_SLIDER.min, max: RATE_SLIDER.max, step: RATE_SLIDER.step, format: (v) => rateText(v) },
    { id: 'log', label: 'Oś pionowa logarytmiczna', kind: 'toggle', default: false },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const _forTests = { B0, B2, E20, E30, LN_DAY, ONE_A_DAY, P60 };
