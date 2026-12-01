/**
 * LEKCJA 3.5 „Rozkład Poissona” — liczba błędów w minucie, gdy błędy padają losowo ze stałym tempem.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + pule liczb z generatora (model.ts: Draws) + tempo, okno i liczba plasterków tej fazy.
 * Liczby błędów w oknach, chwile kropli, histogram, odczyty z danych — wszystko liczone z tych pul.
 * Liczby o rozkładzie — ze wzoru; liczby z danych z dopiskiem „w tej dobie” / „w tej godzinie”.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, plural, verbFor } from '../../engine/format';
import type { ActorSpec, Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BATCH,
  DAY,
  DEFAULT_SEED,
  HOUR,
  K_ALARM,
  K_EX,
  RATE0,
  RATE_SLIDER,
  SLICES,
  STEP_BINS,
  STEP_ORDER,
  WINDOW_DEMO,
  WINDOW_SLIDER,
  Z4,
  atLeast,
  binsFor,
  countAtLeast,
  countEqual,
  dataStats,
  drawMain,
  maxSliceDiff,
  pmf,
  round,
  sliceFlags,
  stepNo,
  windowCounts,
  type Draws,
  type StepId,
} from './model';
import { STEP_LAYOUT, bledow, bledowGen, histTop, minut, minutGen, minutNum, okien, p3, p4, rateText, sceneOf, term, timelineActors, winText, type HistLook, type Look, type Marker } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  d: Draws;
  /** Tempo (błędów na minutę) i długość okna (minuty) tej fazy — suwaki w kroku 5. */
  rate: number;
  window: number;
  /** Liczba plasterków minuty — suwak w kroku 3. */
  slices: number;
}

export const PREDICT_EMPTY = '3.5-p-puste';
export const PREDICT_SPREAD = '3.5-p-rozrzut';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
export const sliderRate = (env: Env): number => round(Math.min(RATE_SLIDER.max, Math.max(RATE_SLIDER.min, num(env.params.tempo, RATE0))), 1);
export const sliderWindow = (env: Env): number => Math.round(Math.min(WINDOW_SLIDER.max, Math.max(WINDOW_SLIDER.min, num(env.params.okno, WINDOW_DEMO))));
export function sliderSlices(env: Env): number {
  const v = num(env.params.plasterki, SLICES[0]);
  return SLICES.reduce((best, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(best / v)) ? x : best), SLICES[0]);
}

function setup(env: Env): State {
  return { phase: 'pytanie', d: drawMain(env), rate: RATE0, window: 1, slices: SLICES[0] };
}

/** Liczby błędów w 1 440 oknach tej fazy (przy oknie 1 min i tempie 2,5 — minuty doby). */
export const counts = (s: State): Int32Array => windowCounts(s.d.u, DAY, s.rate, s.window);
/** Minuty doby przy tempie z pytania (kroki poza krokiem 5). */
export const dayCounts = (s: State): Int32Array => windowCounts(s.d.u, DAY, RATE0, 1);
export const hourStats = (s: State): { empty: number; max: number; sum: number } => {
  const c = dayCounts(s);
  let empty = 0;
  let max = 0;
  let sum = 0;
  for (let i = 0; i < HOUR; i++) {
    if (c[i] === 0) empty++;
    max = Math.max(max, c[i]);
    sum += c[i];
  }
  return { empty, max, sum };
};
export const sliceHits = (s: State): number => sliceFlags(s.d.slices, s.slices).reduce((a, b) => a + b, 0);

const krok = (id: StepId): string => fmtInt(stepNo(id));
const R = rateText(RATE0);
/** „2,5 błędu” — ułamek w dopełniaczu. */
const bledu = (x: number): string => `${rateText(x)} ${plural(round(x, 2), 'błąd', 'błędy', 'błędów', 'błędu')}`;
const P0 = Math.exp(-RATE0);
const EMPTY_TRUTH = HOUR * round(P0, 4);
/** Szansa „co najmniej 7” z pokazanych liczb: 1 − 0,9858. */
const BELOW = round(1 - atLeast(K_ALARM, RATE0), 4);
const TAIL = round(1 - BELOW, 4);
const PER_DAY = round(DAY * TAIL, 1);
const EVERY = DAY / PER_DAY;
const SD0 = Math.sqrt(RATE0);
const SDW = Math.sqrt(RATE0 * WINDOW_DEMO);
const SD_SUM = round(WINDOW_DEMO * round(SD0, 2), 1);
/** Krok 2: średnia do potęgi k i k silnia dla przykładowego słupka. */
const POW = RATE0 ** K_EX;
const FACT = Array.from({ length: K_EX }, (_, i) => i + 1).reduce((a, b) => a * b, 1);
/** Słupki ze wzoru 0…6 (tekst kroku 2). */
const BARS = Array.from({ length: K_ALARM }, (_, k) => p3(pmf(k, RATE0)));

// ───────────────────────────── obraz ─────────────────────────────

const LEGEND = 'kreska nad osią: błąd · pod osią: błędy minuty · płaska kreska: pusta minuta';

function meanMarker(m: number): Marker {
  return { key: 'srednia', value: m, text: `średnia ${fmtNum(m, 2)}`, row: 0 };
}

const lookCache = new WeakMap<State, Look>();
function look(s: State): Look {
  let l = lookCache.get(s);
  if (!l) lookCache.set(s, (l = buildLook(s)));
  return l;
}

function dayHist(s: State, extra: Partial<HistLook> = {}): HistLook {
  const v = dayCounts(s);
  const poisson = { n: DAY, mean: RATE0 };
  return { bins: STEP_BINS, values: v, shown: DAY, top: histTop(v, STEP_BINS, DAY, [poisson]), poisson, markers: [], xTitle: 'liczba błędów w minucie', yTitle: 'liczba minut', ...extra };
}

function buildLook(s: State): Look {
  const c = dayCounts(s);
  const tl = { counts: c, pos: s.d.pos, until: HOUR };
  const hs = hourStats(s);
  const st = dataStats(c);
  const hourHist: HistLook = { bins: STEP_BINS, values: c, shown: HOUR, top: histTop(c, STEP_BINS, HOUR, []), poisson: null, markers: [], xTitle: 'liczba błędów w minucie', yTitle: 'liczba minut' };
  const dayTitle = `Cała doba: ${minut(DAY)} na histogramie`;
  switch (s.phase) {
    case 'pytanie':
      return { title: 'Pierwsza godzina: błędy minuta po minucie', legend: LEGEND, caption: 'Pusta oś czasu u góry i pusty histogram na dole. Błędy jeszcze nie padają.', timeline: { ...tl, until: -1 }, strip: null, hist: { ...hourHist, shown: 0 } };
    case 'maszyna':
      return { title: 'Pierwsza godzina: błędy minuta po minucie', legend: LEGEND, counter: `pustych minut: ${fmtInt(hs.empty)}`, caption: `Oś czasu: błędy pierwszej godziny. Histogram: ${minut(HOUR)} tej godziny według liczby błędów.`, timeline: tl, strip: null, hist: hourHist };
    case 'doba':
      return { title: dayTitle, legend: LEGEND, counter: `doba: ${minut(DAY)}`, caption: 'Klocki: minuty tej doby (jeden klocek na minutę). Obrys: ile minut wypada na każdą liczbę błędów według wzoru Poissona.', timeline: tl, strip: null, hist: dayHist(s) };
    case 'plasterki': {
      const k = sliceHits(s);
      return {
        title: 'Doba: obrys Poissona i dwumianowy',
        legend: `pasek: przykładowa minuta, ${fmtInt(s.slices)} plasterków, ${fmtInt(k)} z błędem (pomarańczowe)`,
        counter: `plasterków z błędem: ${fmtInt(k)} z ${fmtInt(s.slices)}`,
        caption: `Obrys ciągły: Poisson. Obrys przerywany: dwumianowy z ${fmtInt(s.slices)} plasterkami. Klocki: minuty tej doby.`,
        timeline: tl,
        strip: sliceFlags(s.d.slices, s.slices),
        hist: dayHist(s, { binom: { n: DAY, s: s.slices, p: RATE0 / s.slices } }),
      };
    }
    case 'rozrzut':
      return { title: dayTitle, legend: LEGEND, caption: 'Kreska: średnia ze wzoru. Odcinek przerywany: średnia ± odchylenie standardowe.', timeline: tl, strip: null, hist: dayHist(s, { markers: [meanMarker(RATE0)], spread: { mean: RATE0, sd: SD0 } }) };
    case 'okno': {
      const v = counts(s);
      const m = s.rate * s.window;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < v.length; i++) {
        lo = Math.min(lo, v[i]);
        hi = Math.max(hi, v[i]);
      }
      const bins = binsFor(m, lo, hi);
      const poisson = { n: DAY, mean: m };
      return {
        title: `${okien(DAY)}: tempo ${rateText(s.rate)} / min, okno ${winText(s.window)}`,
        legend: `oś czasu schowana: histogram liczy błędy w ${fmtInt(DAY)} oknach po ${winText(s.window)}`,
        counter: `średnia w oknie: ${fmtNum(m, 2)}`,
        caption: 'Klocki: okna z tej symulacji (jeden klocek na okno). Obrys: Poisson ze średnią tempo × okno. Kreska i odcinek: średnia i ± odchylenie.',
        timeline: null,
        strip: null,
        hist: { bins, values: v, shown: DAY, top: histTop(v, bins, DAY, [poisson]), poisson, markers: [meanMarker(m)], spread: { mean: m, sd: Math.sqrt(m) }, xTitle: `liczba błędów w oknie ${winText(s.window)}`, yTitle: 'liczba okien' },
      };
    }
    case 'odpowiedz':
      return { title: `Doba: minuty z ${fmtInt(K_ALARM)} i więcej błędami`, legend: LEGEND, counter: `w tej dobie: ${minut(countAtLeast(c, K_ALARM))}`, caption: `Pomarańczowe: minuty z co najmniej ${fmtInt(K_ALARM)} błędami.`, timeline: tl, strip: null, hist: dayHist(s, { orangeFrom: K_ALARM, markers: [meanMarker(RATE0)] }) };
    default:
      return {
        title: dayTitle,
        legend: LEGEND,
        counter: `wskaźnik rozproszenia: ${fmtFixed(dispersionShown(s).index, 2)}`,
        caption: `Klocki: minuty tej doby. Obrys: Poisson. W tej dobie średnia ${fmtFixed(st.mean, 2)}, wariancja ${fmtFixed(st.variance, 2)}.`,
        timeline: tl,
        strip: null,
        hist: dayHist(s, { markers: [meanMarker(RATE0)], spread: { mean: RATE0, sd: SD0 } }),
      };
  }
}

function view(s: State): SceneSpec {
  return sceneOf(look(s));
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: godzina błędów — kreski spadają, minuta po minucie zbiera swoje i wrzuca liczbę na histogram. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  const until = t * HOUR;
  const minute = Math.min(HOUR - 1, Math.floor(until));
  const done = Math.floor(until);
  return sceneOf({
    ...base,
    counter: `minuta ${fmtInt(minute + 1)} z ${fmtInt(HOUR)}`,
    timeline: { ...base.timeline!, until, current: minute },
    hist: { ...base.hist, shown: done },
    caption: 'Błędy padają w losowych chwilach; każda minuta zbiera swoje.',
  });
}

const timelineCache = new WeakMap<State, ActorSpec[]>();

/** Krok 2: pozostałe minuty doby wpadają do histogramu, skala maleje, obrys się pojawia. Oś czasu liczona raz. */
function dayFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let tl = timelineCache.get(next);
  if (!tl) timelineCache.set(next, (tl = timelineActors(STEP_LAYOUT, look(next).timeline)));
  const q = phaseOf(t, 0, 0.85);
  const shown = Math.round(HOUR + (DAY - HOUR) * q * q);
  const base = look(next);
  const v = dayCounts(next);
  const poisson = { n: shown, mean: RATE0, opacity: phaseOf(t, 0.4, 1) };
  return sceneOf({ ...base, timelineCache: tl, counter: `minut na histogramie: ${fmtInt(shown)}`, hist: { ...base.hist, shown, poisson, top: histTop(v, STEP_BINS, shown, [poisson]) } });
}

// ───────────────────────────── predykcje ─────────────────────────────

const emptyVerdict = (g: number): 'trafione' | 'blisko' | 'daleko' => {
  const miss = Math.abs(g - EMPTY_TRUTH);
  if (g <= 0) return 'daleko';
  return miss <= 2.1 ? 'trafione' : miss <= 5.1 ? 'blisko' : 'daleko';
};

const predictEmpty: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_EMPTY,
  title: 'puste minuty',
  prompt: `Błędy padają w tempie ${bledu(RATE0)} na minutę, w losowych chwilach. Za chwilę puścimy godzinę.\n\n**Ile z ${minutGen(HOUR)} nie dostanie ani jednego błędu?** Wpisz liczbę od 0 do ${fmtInt(HOUR)}.`,
  input: { type: 'number', min: 0, max: HOUR, step: 1, format: (v) => minut(v) },
  hints: [
    `Średnia ${R} to nie przydział po ${fmtInt(Math.floor(RATE0))}–${fmtInt(Math.ceil(RATE0))} błędy na każdą minutę. Czy krople padające losowo mogą ominąć którąś minutę?`,
    'Szansa, że minuta zostanie pusta, wynika z samej średniej: e do potęgi (−średnia). Na kalkulatorze: przycisk eˣ dla liczby ujemnej.',
    `szansa ciszy = e^(−${R}) = ${p4(P0)}. Pustych minut w godzinie: ${fmtInt(HOUR)} × ${p4(P0)} = ${fmtNum(EMPTY_TRUTH, 1)}, czyli zwykle ok. ${minut(Math.round(EMPTY_TRUTH))}.`,
  ],
  explanation: `Ze wzoru: ${fmtInt(HOUR)} × e^(−${R}) = ${fmtInt(HOUR)} × ${p4(P0)} = ${fmtNum(EMPTY_TRUTH, 1)} pustej minuty na godzinę. Krople padają niezależnie, więc jedne minuty dostają po kilka, a inne żadnej — średnia ${R} tego nie zmienia.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Math.round(Number(answer));
    const e = hourStats(s).empty;
    const truthText = `ze wzoru ${minutNum(EMPTY_TRUTH)}; w tej godzinie ${minut(e)}`;
    const data = ` W tej godzinie: ${minut(e)} bez błędu — z godziny na godzinę ta liczba skacze, bo to tylko ${minut(HOUR)}.`;
    const verdict = emptyVerdict(g);
    let comment: string;
    if (g <= 0) comment = `Przy ${bledu(RATE0)} na minutę łatwo uznać, że każda minuta coś ma. Ale krople padają losowo i niezależnie: szansa, że minuta zostanie pusta, to e^(−${R}) = ${p4(P0)}, czyli ok. ${minut(Math.round(EMPTY_TRUTH))} na godzinę.`;
    else if (verdict === 'trafione') comment = `Trafione: ze wzoru ${minutNum(EMPTY_TRUTH)} na godzinę.`;
    else if (g > EMPTY_TRUTH) comment = `Za dużo: pusta jest średnio 1 minuta na ${fmtInt(Math.round(1 / P0))}. Szansa ciszy e^(−${R}) = ${p4(P0)}.`;
    else comment = `Trochę za mało: puste minuty są rzadsze od zwykłych, ale ze wzoru wypada ich ok. ${minutNum(EMPTY_TRUTH)} na godzinę.`;
    return { truthText, verdict, comment: comment + data };
  },
  samples: { correct: 5, wrong: 0 },
};

const predictSpread: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SPREAD,
  title: 'rozrzut w dłuższym oknie',
  prompt: `Tempo: ${bledu(RATE0)} na minutę. W jednej minucie odchylenie standardowe wynosi pierwiastek z ${R} ≈ ${fmtFixed(SD0, 2)}. Teraz liczymy błędy w oknach po ${winText(WINDOW_DEMO)}.\n\n**Jakie będzie odchylenie standardowe liczby błędów w oknie ${winText(WINDOW_DEMO)}?**`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, format: (v) => fmtNum(v, 1) },
  hints: [
    'Najpierw średnia w oknie: tempo × długość okna. Potem: co w rozkładzie Poissona łączy wariancję ze średnią?',
    `średnia w oknie = ${R} × ${fmtInt(WINDOW_DEMO)} = ${fmtNum(RATE0 * WINDOW_DEMO, 1)}. Wariancja = średnia, a odchylenie to pierwiastek z wariancji.`,
    `średnia = ${R} × ${fmtInt(WINDOW_DEMO)} = ${fmtNum(RATE0 * WINDOW_DEMO, 1)}; wariancja = ${fmtNum(RATE0 * WINDOW_DEMO, 1)}; odchylenie = pierwiastek z ${fmtNum(RATE0 * WINDOW_DEMO, 1)} = ${fmtNum(SDW, 2)}. Nie ${fmtInt(WINDOW_DEMO)} × ${fmtFixed(SD0, 2)}: przy sumowaniu minut dodają się wariancje, nie odchylenia.`,
  ],
  explanation: `Odchylenie = pierwiastek z (tempo × okno) = pierwiastek z ${fmtNum(RATE0 * WINDOW_DEMO, 1)} = ${fmtNum(SDW, 2)}. Okno ${fmtInt(WINDOW_DEMO)} razy dłuższe ma ${fmtInt(WINDOW_DEMO)} razy większą średnią, ale odchylenie rośnie tylko jak pierwiastek z ${fmtInt(WINDOW_DEMO)}.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const v = counts(s);
    const st = dataStats(v);
    const data = ` W tej symulacji (${fmtInt(DAY)} okien po ${winText(s.window)}, tempo ${rateText(s.rate)}): odchylenie ${fmtFixed(Math.sqrt(st.variance), 2)}.`;
    const truthText = `pierwiastek z ${fmtNum(RATE0 * WINDOW_DEMO, 1)} = ${fmtNum(SDW, 2)}`;
    if (Math.abs(g - SDW) <= 0.6) return { truthText, verdict: 'trafione', comment: `Trafione: wariancja = średnia = ${fmtNum(RATE0 * WINDOW_DEMO, 1)}, odchylenie to jej pierwiastek.${data}` };
    if (Math.abs(g - SD_SUM) <= 1) return { truthText, verdict: 'daleko', comment: `${fmtInt(WINDOW_DEMO)} × ${fmtFixed(SD0, 2)} = ${fmtNum(SD_SUM, 1)} to dodawanie odchyleń minut. Minuty niezależne dodają wariancje: ${fmtInt(WINDOW_DEMO)} × ${R} = ${fmtNum(RATE0 * WINDOW_DEMO, 1)}, a dopiero z sumy bierzemy pierwiastek.${data}` };
    if (Math.abs(g - RATE0 * WINDOW_DEMO) <= 1) return { truthText, verdict: 'daleko', comment: `${fmtNum(RATE0 * WINDOW_DEMO, 1)} to średnia i wariancja w oknie. Odchylenie to pierwiastek z wariancji.${data}` };
    if (Math.abs(g - SD0) <= 0.3) return { truthText, verdict: 'daleko', comment: `${fmtFixed(SD0, 2)} to odchylenie dla jednej minuty. W dłuższym oknie zbiera się więcej błędów i rozrzut rośnie.${data}` };
    if (Math.abs(g - SDW) <= 2) return { truthText, verdict: 'blisko', comment: `Blisko. Rachunek: średnia ${fmtNum(RATE0 * WINDOW_DEMO, 1)} = wariancja, pierwiastek z niej to ${fmtNum(SDW, 2)}.${data}` };
    return { truthText, verdict: 'daleko', comment: `Rachunek: średnia = ${R} × ${fmtInt(WINDOW_DEMO)} = ${fmtNum(RATE0 * WINDOW_DEMO, 1)}, wariancja tyle samo, odchylenie = ${fmtNum(SDW, 2)}.${data}` };
  },
  samples: { correct: SDW, wrong: SD_SUM },
};

// ───────────────────────────── pomocniki wzorów ─────────────────────────────

/** Wskaźnik rozproszenia z POKAZANYCH liczb: wariancja i średnia do trzech miejsc. */
export function dispersionShown(s: State): { mean: number; variance: number; index: number } {
  const st = dataStats(dayCounts(s));
  const mean = round(st.mean, 3);
  const variance = round(st.variance, 3);
  return { mean, variance, index: mean > 0 ? variance / mean : 0 };
}

function dispersionSentence(idx: number): string {
  const r = round(idx, 2);
  if (r >= 0.9 && r <= 1.1) return 'Wychodzi blisko 1 — te dane zgadzają się z modelem Poissona.';
  return `Wychodzi ${fmtFixed(r, 2)}: przy ${fmtInt(DAY)} minutach takie odejście od 1 zdarza się rzadko, ale los czasem tak daje — w danych z produkcji przy takim wyniku warto sprawdzić drugą dobę.`;
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: krople na osi czasu',
    predict: predictEmpty,
    what: (s) => {
      const h = hourStats(s);
      return `Błędy spadają na oś czasu jak krople. Każda chwila jest równie prawdopodobna, a jeden błąd nie wpływa na następny ([[niezależność]]). Średnio przychodzi ${bledu(RATE0)} na minutę — to [[tempo]] błędów. Pod osią każda minuta zbiera swoje krople w słupek klocków, a minuta bez błędu dostaje płaską kreskę. Liczba błędów minuty trafia na histogram na dole.\n\nW tej godzinie: ${bledow(h.sum)}, pustych minut ${fmtInt(h.empty)}, najwięcej w jednej minucie — ${bledow(h.max)}.`;
    },
    why: (s) => {
      const h = hourStats(s);
      const empty = h.empty === 0 ? 'akurat żadna minuta nie została pusta (to rzadkie)' : `${minut(h.empty)} ${verbFor(h.empty, 'została', 'zostały', 'zostało')} bez błędu`;
      return `Średnio ${bledu(RATE0)} na minutę nie znaczy, że każda minuta coś dostaje: w tej godzinie ${empty}, a najgęstsza minuta zebrała ${bledow(h.max)}. Nikt tego nie ustawia — zdarzenia rozsiane losowo same zostawiają ciszę i tworzą zbitki. Z jednej godziny kształtu nie widać; w następnym kroku wpuszczamy całą dobę.`;
    },
    formulas: (s) => {
      const h = hourStats(s);
      return [
        { result: term('średnio błędów na minutę w tej godzinie', h.sum / HOUR, fmtFixed(h.sum / HOUR, 2), 'krople'), expr: [term('błędy w tej godzinie', h.sum, fmtInt(h.sum), 'krople'), '/', term('liczba minut', HOUR, fmtInt(HOUR))] },
        { result: term('odsetek pustych minut w tej godzinie', h.empty / HOUR, fmtFixed(h.empty / HOUR, 3), 'cisza'), expr: [term('puste minuty', h.empty, fmtInt(h.empty), 'cisza'), '/', term('liczba minut', HOUR, fmtInt(HOUR))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'maszyna', rate: RATE0, window: 1 }),
    animate: { duration: 12, frame: machineFrame, lead: `Puszczamy godzinę błędów w tempie ${bledu(RATE0)} na minutę. Patrz, jak minuty zbierają krople.` },
  },
  {
    id: 'doba',
    title: 'Doba i kształt',
    what: (s) => {
      const n2 = countEqual(dayCounts(s), K_EX);
      return `Wpuszczamy całą dobę: ${minut(DAY)}, każda wrzuca jeden klocek do koszyka „tyle błędów w tej minucie”. Obrys to wzór — [[rozkład Poissona]] (Poisson distribution):\n\nszansa k zdarzeń = średnia do potęgi k / (k [[silnia]]) × e do potęgi (−średnia).\n\nLiczbę e do potęgi bierzemy z kalkulatora (przycisk eˣ): e^(−${R}) = ${p4(P0)}. Dla k = ${fmtInt(K_EX)}: ${R} do potęgi ${fmtInt(K_EX)} / ${fmtInt(FACT)} × e^(−${R}) = ${fmtNum(POW, 3)} / ${fmtInt(FACT)} × ${p4(P0)} = ${p3(pmf(K_EX, RATE0))}. Słupki ze wzoru od 0 do ${fmtInt(K_ALARM - 1)}: ${BARS.join('; ')}.\n\nW tej dobie minut z ${fmtInt(K_EX)} błędami: ${fmtInt(n2)}; ze wzoru ${fmtInt(DAY)} × ${p3(pmf(K_EX, RATE0))} ≈ ${fmtInt(DAY * round(pmf(K_EX, RATE0), 3))}.`;
    },
    why: () =>
      `Jedna liczba — średnia — wystarcza do całego rozkładu: wzór nie ma innego pokrętła. e do potęgi (−średnia) to szansa ciszy (k = 0). Reszta wzoru, średnia do potęgi k / (k silnia), mówi, ile razy wynik k jest bardziej (albo mniej) prawdopodobny niż cisza: dla k = ${fmtInt(K_EX)} to ${fmtNum(POW, 3)} / ${fmtInt(FACT)} = ${fmtNum(POW / FACT, 3)} raza, więc ${fmtNum(POW / FACT, 3)} × ${p4(P0)} = ${p3((POW / FACT) * round(P0, 4))}. Klocki tej doby trzymają się obrysu, choć nie co do klocka. Skąd ten wzór — w następnym kroku.`,
    formulas: () => {
      const p2 = (POW / FACT) * round(P0, 4);
      return [
        { result: term('szansa ciszy (0 błędów)', P0, p4(P0), 'cisza'), expr: ['e do potęgi (', term('minus średnia', -RATE0, `−${R}`), ')'], note: 'Z kalkulatora: przycisk eˣ.' },
        { result: term(`szansa dokładnie ${bledowGen(K_EX)}`, p2, p3(p2)), expr: [term(`średnia do potęgi ${fmtInt(K_EX)}`, POW, fmtNum(POW, 3)), '/', term(`${fmtInt(K_EX)} silnia`, FACT, fmtInt(FACT)), '×', term('szansa ciszy', round(P0, 4), p4(P0), 'cisza')] },
        { result: term(`oczekiwana liczba minut z ${fmtInt(K_EX)} błędami`, DAY * round(p2, 3), fmtInt(DAY * round(p2, 3)), 'wzor'), expr: [term('minuty doby', DAY, fmtInt(DAY)), '×', term(`szansa dokładnie ${bledowGen(K_EX)}`, round(p2, 3), p3(p2))], note: 'Obrys rysuje takie wysokości dla każdej liczby błędów; klocki to dane z tej doby.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'doba', rate: RATE0, window: 1 }),
    animate: { duration: 7, frame: dayFrame, lead: `Wpuszczamy pozostałe minuty doby, a na histogram kładziemy obrys ze wzoru.` },
  },
  {
    id: 'plasterki',
    title: 'Skąd ten wzór: plasterki',
    what: (s) => {
      const n = s.slices;
      return `Tniemy minutę na n równych plasterków (suwak: ${fmtList(SLICES.map(fmtInt), 'albo')}). W każdym plasterku błąd albo nie, z szansą ${R} / n — tak, żeby średnia na minutę dalej wynosiła ${R}. Liczba plasterków z błędem ma więc [[rozkład dwumianowy]] z lekcji 3.2 z n powtórzeniami. Pasek nad osią to przykładowa minuta: ${fmtInt(sliceHits(s))} z ${fmtInt(n)} plasterków z błędem. Przerywany pomarańczowy obrys to słupki dwumianowe, ciągły — Poisson.\n\nPrzy ${fmtInt(n)} plasterkach największa różnica słupków to ${diffText(maxSliceDiff(n))}.`;
    },
    why: () =>
      `Im cieńsze plasterki, tym bliżej obrysu Poissona: największa różnica słupków przy ${SLICES.map((n) => `${fmtInt(n)} plasterkach — ${diffText(maxSliceDiff(n))}`).join(', przy ')}. Poisson to dwumianowy przy bardzo wielu powtórzeniach i bardzo małej szansie w każdym. Dlatego wzór Poissona przybliża też dwumianowy przy rzadkich zdarzeniach — wrócimy do tego w kroku ${krok('gdzie')}. W następnym kroku zobaczymy, co z tego wynika dla rozrzutu.`,
    formulas: (s) => {
      const p = RATE0 / s.slices;
      const pt = fmtNum(p, 5);
      return [
        { result: term('szansa błędu w plasterku', p, pt, 'plaster-blad'), expr: [term('tempo na minutę', RATE0, R), '/', term('liczba plasterków n', s.slices, fmtInt(s.slices))] },
        { result: term('średnia liczba plasterków z błędem', RATE0, R, 'dwumian'), expr: [term('liczba plasterków n', s.slices, fmtInt(s.slices)), '×', term('szansa w plasterku', p, pt)], note: 'Średnia ta sama co u Poissona; różnią się tylko kształtem, a różnica znika, gdy plasterki są cienkie.' },
      ];
    },
    controls: ['plasterki'],
    apply: (s, env) => ({ ...s, phase: 'plasterki', rate: RATE0, window: 1, slices: sliderSlices(env) }),
  },
  {
    id: 'rozrzut',
    title: 'Średnia i rozrzut słownie',
    what: (s) => {
      const st = dataStats(dayCounts(s));
      const p600 = RATE0 / SLICES[2];
      return `średnia liczba w oknie = tempo × długość okna = ${R} na minutę × 1 minuta = ${R}. W rozkładzie Poissona [[wariancja]] równa się średniej: wariancja = ${R}, a odchylenie standardowe = pierwiastek z ${R} ≈ ${fmtFixed(SD0, 2)}. Na histogramie: kreska średniej i odcinek średnia ± odchylenie.\n\nSkąd „wariancja = średnia”: dwumianowy ma wariancję n × p × (1 − p) (lekcja 3.2). Przy ${fmtInt(SLICES[0])} plasterkach: ${fmtInt(SLICES[0])} × ${fmtNum(RATE0 / SLICES[0], 3)} × ${fmtNum(1 - RATE0 / SLICES[0], 3)} = ${fmtNum(RATE0 * (1 - RATE0 / SLICES[0]), 4)}; przy ${fmtInt(SLICES[2])}: ${R} × (1 − ${fmtNum(p600, 5)}) ≈ ${fmtFixed(RATE0 * (1 - p600), 2)}. Gdy p maleje, (1 − p) dąży do 1 i zostaje n × p, czyli średnia.\n\nW tej dobie: średnia ${fmtFixed(st.mean, 2)}, wariancja ${fmtFixed(st.variance, 2)}.`;
    },
    why: () => `Tu rozrzut nie jest osobnym pokrętłem: wynika ze średniej. To daje sprawdzian — jeśli w danych wariancja wyraźnie odbiega od średniej, model Poissona nie pasuje (wrócimy do tego w kroku ${krok('rozpoznanie')}). W następnym kroku sprawdzimy, jak średnia i rozrzut zmieniają się z długością okna.`,
    formulas: () => [
      { result: term('średnia liczba błędów w oknie', RATE0, R, 'srednia'), expr: [term('tempo (błędów na minutę)', RATE0, R), '×', term('długość okna (minuty)', 1, '1')] },
      { result: term('wariancja', RATE0, R), expr: [term('średnia', RATE0, R, 'srednia')], note: 'W rozkładzie Poissona wariancja równa się średniej.' },
      { result: term('odchylenie standardowe', SD0, fmtFixed(SD0, 2), 'rozrzut'), expr: ['pierwiastek z (', term('wariancja', RATE0, R), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 'rozrzut', rate: RATE0, window: 1 }),
  },
  {
    id: 'okno',
    title: 'Kształt i długość okna',
    predict: predictSpread,
    what: (s) => {
      const m = s.rate * s.window;
      const st = dataStats(counts(s));
      const shape =
        m < 1
          ? 'Mała średnia: słupki przyklejone do zera — najczęstszy wynik to 0, a ogon ciągnie się w prawo.'
          : m >= 20
            ? 'Duża średnia: kształt prawie jak dzwon, prawie symetryczny wokół średniej (zapowiedź lekcji 3.9).'
            : 'Garb odsunięty od zera, ogon w prawo trochę dłuższy niż w lewo.';
      return `Suwaki ustawiają tempo (od ${rateText(RATE_SLIDER.min)} do ${rateText(RATE_SLIDER.max)} na minutę) i długość okna (od ${winText(WINDOW_SLIDER.min)} do ${winText(WINDOW_SLIDER.max)}). Oś czasu chowamy, a histogram pokazuje ${okien(DAY)} tej długości. średnia = tempo × okno = ${rateText(s.rate)} × ${fmtInt(s.window)} = ${fmtNum(m, 2)}; odchylenie = pierwiastek z ${fmtNum(m, 2)} ≈ ${fmtFixed(Math.sqrt(m), 2)}.\n\n${shape} W tej symulacji: średnia ${fmtFixed(st.mean, 2)}, odchylenie ${fmtFixed(Math.sqrt(st.variance), 2)}.`;
    },
    why: () =>
      `Średnia rośnie jak okno: okno ${fmtInt(WINDOW_DEMO)} razy dłuższe — średnio ${fmtInt(WINDOW_DEMO)} razy więcej błędów. Rozrzut rośnie wolniej, jak pierwiastek: odchylenie = pierwiastek ze średniej. Przy ${bledu(RATE0)} na minutę okno ${winText(WINDOW_DEMO)} ma średnią ${fmtNum(RATE0 * WINDOW_DEMO, 1)} i odchylenie ${fmtNum(SDW, 2)}, a nie ${fmtInt(WINDOW_DEMO)} × ${fmtFixed(SD0, 2)} = ${fmtNum(SD_SUM, 1)}. Dlatego w dłuższym oknie wynik odległy od średniej o tę samą część średniej jest dużo mniej prawdopodobny. W następnym kroku wracamy do minuty i do progu ${fmtInt(K_ALARM)}.`,
    formulas: (s) => {
      const m = s.rate * s.window;
      return [
        { result: term('średnia liczba błędów w oknie', m, fmtNum(m, 2), 'srednia'), expr: [term('tempo (błędów na minutę)', s.rate, rateText(s.rate)), '×', term('długość okna (minuty)', s.window, fmtInt(s.window))] },
        { result: term('odchylenie standardowe', Math.sqrt(m), fmtFixed(Math.sqrt(m), 2), 'rozrzut'), expr: ['pierwiastek z (', term('średnia = wariancja', m, fmtNum(m, 2), 'srednia'), ')'] },
      ];
    },
    controls: ['tempo', 'okno'],
    apply: (s, env) => ({ ...s, phase: 'okno', rate: sliderRate(env), window: sliderWindow(env) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    what: (s) => {
      const x = countAtLeast(dayCounts(s), K_ALARM);
      return `Koszyki od ${fmtInt(K_ALARM)} w górę są pomarańczowe. szansa co najmniej ${fmtInt(K_ALARM)} = 1 − suma słupków od 0 do ${fmtInt(K_ALARM - 1)} = 1 − ${p4(BELOW)} = ${p4(TAIL)}. Minut na dobę: ${fmtInt(DAY)} × ${p4(TAIL)} = ${fmtNum(PER_DAY, 1)}. W tej dobie: ${minut(x)}.\n\nWniosek: ${bledow(K_ALARM)} w minutę zdarza się przy zdrowym serwerze ok. ${fmtInt(Math.round(PER_DAY))} razy na dobę. Alarm „≥ ${fmtInt(K_ALARM)} na minutę” dzwoniłby bez powodu średnio co ${fmtInt(EVERY)} minut.`;
    },
    why: () =>
      `Jedna konkretna minuta z ${fmtInt(K_ALARM)} błędami jest rzadka (${fmtPct(TAIL, 1)}), ale doba ma ${minut(DAY)} — rzadkie dla jednej minuty staje się częste w skali doby, jak w lekcji 2.6 ([[co najmniej raz]] w wielu próbach). Próg alarmu ustawia się pod liczbę fałszywych alarmów na dobę, a nie pod „wygląda na dużo”. ${fmtInt(K_ALARM)} to nie „prawie trzy razy średnia, więc awaria”: przy tak małej średniej rozkład ma długi prawy ogon. W następnym kroku sprawdzimy, jak rozpoznać w danych, czy Poisson w ogóle pasuje.`,
    formulas: (s) => {
      const x = countAtLeast(dayCounts(s), K_ALARM);
      return [
        { result: term(`szansa co najmniej ${fmtInt(K_ALARM)} błędów w minucie`, TAIL, p4(TAIL), 'ogon'), expr: ['1', '−', term(`suma słupków od 0 do ${fmtInt(K_ALARM - 1)}`, BELOW, p4(BELOW))] },
        { result: term('oczekiwana liczba takich minut na dobę', PER_DAY, fmtNum(PER_DAY, 1), 'ogon'), expr: [term('minuty doby', DAY, fmtInt(DAY)), '×', term(`szansa co najmniej ${fmtInt(K_ALARM)}`, TAIL, p4(TAIL), 'ogon')] },
        { result: term('fałszywy alarm średnio co tyle minut', EVERY, fmtInt(EVERY)), expr: [term('minuty doby', DAY, fmtInt(DAY)), '/', term('alarmy na dobę', PER_DAY, fmtNum(PER_DAY, 1), 'ogon')] },
        { result: term(`odsetek minut z co najmniej ${fmtInt(K_ALARM)} w tej dobie`, x / DAY, p4(x / DAY), 'ogon'), expr: [term('takie minuty w tej dobie', x, fmtInt(x), 'ogon'), '/', term('minuty doby', DAY, fmtInt(DAY))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', rate: RATE0, window: 1 }),
  },
  {
    id: 'rozpoznanie',
    title: 'Jak rozpoznać w danych',
    what: (s) => {
      const d = dispersionShown(s);
      return `[[wskaźnik rozproszenia|Wskaźnik rozproszenia]] (index of dispersion) = wariancja liczby zdarzeń w oknie / średnia. W rozkładzie Poissona wariancja równa się średniej, więc wskaźnik wychodzi ok. 1. W tej dobie: ${fmtFixed(d.variance, 3)} / ${fmtFixed(d.mean, 3)} = ${fmtFixed(d.index, 2)}. ${dispersionSentence(d.index)}\n\nGdy wskaźnik jest wyraźnie większy od 1, mówimy o [[nadmierna zmienność|nadmiernej zmienności]] (overdispersion): zliczenia są rozrzucone bardziej, niż pozwala Poisson. Dwie typowe przyczyny: błędy przychodzą seriami (jedna awaria klienta — kilka błędów naraz) albo tempo zmienia się w ciągu doby. Obie są w zakładce Pułapki; przy paczkach po ${bledow(BATCH)} wskaźnik wynosi ok. ${fmtInt(BATCH)}.`;
    },
    why: () =>
      'Jedna liczba z zapytania „GROUP BY minuta” mówi, czy wolno używać Poissona. Wskaźnik ok. 1 — progi i szanse z tej lekcji obowiązują. Wyraźnie powyżej 1 — wzór Poissona zaniży ogon i alarm będzie dzwonił częściej, niż z niego wynika; wtedy lepiej pasuje rozkład ujemny dwumianowy (lekcja 3.3). Uwaga na puste minuty: jeśli zapytanie ich nie policzy, średnia wyjdzie za duża, a wskaźnik za mały (ściąga pokazuje, jak tego uniknąć).',
    formulas: (s) => {
      const st = dataStats(dayCounts(s));
      const d = dispersionShown(s);
      return [
        { result: term('średnia w tej dobie', st.sum / DAY, fmtFixed(st.mean, 3), 'srednia'), expr: [term('błędy w dobie', st.sum, fmtInt(st.sum)), '/', term('minuty doby (z pustymi)', DAY, fmtInt(DAY))] },
        { result: term('wskaźnik rozproszenia', d.index, fmtFixed(d.index, 2), 'dane'), expr: [term('wariancja liczby błędów w minucie', d.variance, fmtFixed(d.variance, 3), 'rozrzut'), '/', term('średnia', d.mean, fmtFixed(d.mean, 3), 'srednia')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'rozpoznanie', rate: RATE0, window: 1 }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie i pokrewne',
    what: () =>
      `Telemetria: błędy na minutę, teleporty w Holu na minutę, awarie serwera na godzinę, zdarzenia w jednym wokselu przestrzeni (lekcja 3.6). Także liczba sesji z błędem, gdy sesji jest dużo, a błąd rzadki: ${fmtInt(Z4.sessions)} sesji dziennie i błąd w 1 sesji na ${fmtInt(Z4.per)} to średnio ${fmtInt(Z4.sessions / Z4.per)} sesji z błędem na dobę — dwumianowy, który praktycznie nie różni się od Poissona.\n\nWarunki: zdarzenia niezależne, tempo stałe w oknie, okna tej samej długości, puste okna policzone jako 0.`,
    why: () =>
      `Pokrewne rozkłady: dwumianowy (wiele powtórzeń, rzadki sukces — krok ${krok('plasterki')}), wykładniczy (czas między zdarzeniami, lekcja 3.10), proces Poissona w przestrzeni (lekcja 3.6), ujemny dwumianowy (zliczenia z nadmierną zmiennością, lekcja 3.3), normalny (duża średnia, lekcja 3.9). Na pytanie z początku: ${bledow(K_ALARM)} w minucie to przy tym tempie zwykły dzień, nie awaria — ok. ${fmtInt(Math.round(PER_DAY))} takich minut na dobę.`,
    formulas: () => [
      {
        result: term('średnia liczba sesji z błędem na dobę', Z4.sessions / Z4.per, fmtInt(Z4.sessions / Z4.per)),
        expr: [term('sesje na dobę', Z4.sessions, fmtInt(Z4.sessions)), '/', term('sesji na jeden błąd', Z4.per, fmtInt(Z4.per))],
        note: 'Wiele sesji, mała szansa w każdej — liczba sesji z błędem ma rozkład praktycznie równy Poissonowi o tej średniej.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'gdzie', rate: RATE0, window: 1 }),
  },
];

/** Różnica słupków: trzy miejsca, a poniżej 0,001 — cztery. */
export function diffText(x: number): string {
  return fmtFixed(x, x >= 0.001 ? 3 : 4);
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.5: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const WORDS: Record<number, string> = { 7: 'Siedem' };
function slownie(n: number): string {
  const w = WORDS[n];
  if (!w) throw new Error(`Lekcja 3.5: brak zapisu słownego liczby ${n}`);
  return w;
}

const lesson: Lesson<State> = {
  id: '3.5',
  title: `${slownie(K_ALARM)} błędów w minutę — awaria czy zwykły dzień?`,
  part: 3,
  level: 'rdzeń',
  requires: ['3.2'],
  defaultSeed: DEFAULT_SEED,
  question: `Serwer Areny loguje średnio ${bledu(RATE0)} na minutę. W ostatniej minucie przyszło ${bledow(K_ALARM)}. Czy to wyjątkowe? Ile minut na dobę będzie miało ${fmtInt(K_ALARM)} lub więcej błędów, nawet gdy nic się nie psuje — i czy alarm „≥ ${fmtInt(K_ALARM)} na minutę” ma sens?`,
  params: [
    { id: 'plasterki', label: 'Liczba plasterków minuty n', kind: 'slider', default: SLICES[0], values: SLICES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'tempo', label: 'Tempo (błędów na minutę)', kind: 'slider', default: RATE0, min: RATE_SLIDER.min, max: RATE_SLIDER.max, step: RATE_SLIDER.step, format: (v) => rateText(v) },
    { id: 'okno', label: 'Długość okna (minuty)', kind: 'slider', default: WINDOW_DEMO, min: WINDOW_SLIDER.min, max: WINDOW_SLIDER.max, step: WINDOW_SLIDER.step, format: (v) => winText(v) },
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
