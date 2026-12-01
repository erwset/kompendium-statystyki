/**
 * LEKCJA 0.5 „Co znaczy krok na osi?” — skala liniowa i logarytmiczna (specyfikacja: docs/specs/0.5.md).
 *
 * Pliki: model.ts (stałe, koszyki, odczyt osi), scene.ts (wykres, dywanik, drabinka, linijka),
 * lesson.ts (stan, osiem kroków, obraz, animacja przełączenia skali), sandbox/traps/tasks/sheet, glossary.
 *
 * Stan = faza + surowe wartości z dzwonu (`z`, po jednej na sesję) + położenie znacznika z kroku 6.
 * Długości sesji, koszyki, podpisy i wzory liczone są z tego stanu przy każdym rysowaniu.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  FAR_MIN,
  LADDER,
  LIN,
  LOG,
  LOG_EXAMPLE,
  MARKER_DEFAULT,
  MEDIAN,
  EXAMPLE_FRACTION,
  MINOR,
  N,
  NARROW,
  PROBE,
  SPAN,
  STEP_ORDER,
  TAIL_MIN,
  binCenter,
  binTotal,
  drawZ,
  durations,
  geoMid,
  guessVerdict,
  linBins,
  linDomainMax,
  logAt,
  logBins,
  logPos,
  peakBins,
  reading,
  roundTo,
  shareBelow,
  stepNo,
  summary,
  theoryMean,
  type Bins,
  type StepId,
} from './model';
import {
  BOTTOM,
  CAM,
  MAIN,
  TITLE_Y,
  TOP,
  axisActors,
  axisValue,
  barItems,
  edgeText,
  frac2,
  hm,
  ladderActors,
  logAxisTitle,
  markerDot,
  markerLabel,
  markerLine,
  minut,
  readingFormulas,
  rugItems,
  rulerActors,
  sesji,
  sesjiDop,
  tickText,
  xOf,
  type Frame,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Wartości z dzwonu: długość sesji i = mediana × e^(odchylenie × z[i]). */
  z: Float64Array;
  /** Krok 6: położenie znacznika w % szerokości osi (w innych krokach null). */
  marker: number | null;
}

/** Id predykcji z kroku 4 — pod tym kluczem w env.answers leży typ (procent drogi 0…100). */
export const PREDICT_50 = '0.5-p-50';

function setup(env: Env): State {
  return { phase: 'pytanie', z: drawZ(env), marker: null };
}

const markerParam = (env: Env): number => {
  const v = env.params.znacznik;
  return typeof v === 'number' ? v : MARKER_DEFAULT;
};
function guessOf(env: Env): number | null {
  const v = env.answers[PREDICT_50];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

type Derived = { dur: Float64Array; lin: Bins; log: Bins; sum: ReturnType<typeof summary> };
/**
 * Pamięć podręczna: wynik zależy tylko od tablicy `z` (stan nigdy nie jest zmieniany w miejscu), a klatki
 * animacji liczą te same koszyki kilkadziesiąt razy na sekundę.
 */
const DERIVED = new WeakMap<Float64Array, Derived>();

/** Wszystko, co widać, liczone z surowego stanu. */
export function derive(s: State): Derived {
  const hit = DERIVED.get(s.z);
  if (hit) return hit;
  const dur = durations(s.z);
  const d = { dur, lin: linBins(dur, LIN.width, linDomainMax(dur)), log: logBins(dur, LOG.width), sum: summary(dur) };
  DERIVED.set(s.z, d);
  return d;
}

/** Klocki dywanika dla (dane, ramka, skala) — też z pamięci podręcznej. */
const RUGS = new WeakMap<Float64Array, Map<string, BlockItem[]>>();
function rugOf(dur: Float64Array, frame: Frame, b: Bins, tail: boolean): BlockItem[] {
  const key = `${[MAIN, TOP, BOTTOM].indexOf(frame)}|${b.scale}|${b.domain.join('/')}|${tail}`;
  let m = RUGS.get(dur);
  if (!m) {
    m = new Map();
    RUGS.set(dur, m);
  }
  let r = m.get(key);
  if (!r) {
    r = rugItems(frame, b, dur, tail, rugInfo(dur));
    m.set(key, r);
  }
  return r;
}

const reached = (s: State, id: StepId): boolean => s.phase !== 'pytanie' && stepNo(s.phase) >= stepNo(id);
const krok = (id: StepId): string => fmtInt(stepNo(id));
const minuty = (n: number): string => fmtCount(n, 'minuta', 'minuty', 'minut');
const LADDER_TEXT = LADDER.map(tickText).join(', ');

/** Koszyki liniowe od FAR_MIN do końca osi: ile ich jest i ile sesji najmniej / najwięcej w jednym. */
function farBins(lin: Bins): { bins: number; lo: number; hi: number } {
  let lo = Infinity;
  let hi = 0;
  let bins = 0;
  for (let k = 0; k < lin.low.length; k++) {
    if (lin.edges[k] < FAR_MIN) continue;
    bins++;
    lo = Math.min(lo, binTotal(lin, k));
    hi = Math.max(hi, binTotal(lin, k));
  }
  return { bins, lo: bins > 0 ? lo : 0, hi };
}

/** Minuty gry: w sesjach dłuższych niż 60 min i we wszystkich (zaokrąglone do całych minut). */
function playTime(dur: ArrayLike<number>): { tail: number; all: number } {
  let tail = 0;
  let all = 0;
  for (let i = 0; i < dur.length; i++) {
    all += dur[i];
    if (dur[i] > TAIL_MIN) tail += dur[i];
  }
  return { tail: Math.round(tail), all: Math.round(all) };
}

/** „koszyk 10–12,6 min” albo przy remisie „koszyki 10–12,6 i 12,6–15,8 min”. */
function peakText(log: Bins): string {
  const ks = peakBins(log);
  const parts = ks.map((k) => `${edgeText(log.edges[k])}–${edgeText(log.edges[k + 1])}`);
  return ks.length === 1 ? `koszyk ${parts[0]} min` : `koszyki ${parts.join(' i ')} min (remis)`;
}

/** Liczba słupków ogona na osi logarytmicznej (koszyki z sesjami dłuższymi niż 60 min). */
const tailBars = (b: Bins): number => b.high.filter((c) => c > 0).length;

// ───────────────────────────── obraz ─────────────────────────────

const rugInfo = (dur: ArrayLike<number>) => (i: number): string => `sesja ${fmtInt(i + 1)}: ${minut(dur[i])}`;

interface ChartOptions {
  frame: Frame;
  bins: Bins;
  dur: Float64Array;
  tail: boolean;
  rug: boolean;
  /** Id aktorów: 'lin' albo 'log'. */
  id: 'lin' | 'log';
  rugId?: string;
  opacity?: number;
  title: string;
  tags?: (k: number) => string[];
}

function chart(o: ChartOptions): ActorSpec[] {
  const bars = barItems(o.frame, o.bins, { tail: o.tail, prefix: o.id, opacity: o.opacity, tags: o.tags });
  const rug = o.rug ? rugOf(o.dur, o.frame, o.bins, o.tail) : [];
  return [
    ...axisActors(o.frame, o.bins, { id: o.id, title: o.title, opacity: o.opacity, yTitle: 'liczba sesji' }),
    { kind: 'blocks', id: `slupki-${o.id}`, shape: 'box', items: bars },
    { kind: 'blocks', id: o.rugId ?? 'dywanik', shape: 'box', items: rug.map((r) => (o.opacity === undefined ? r : { ...r, opacity: (r.opacity ?? 1) * o.opacity })) },
  ];
}

const LIN_TITLE = 'długość sesji (min)';
const logTitle = (log: Bins): string => logAxisTitle('długość sesji (min)', log.domain);
const linTags = (lin: Bins) => (k: number): string[] => [...(k === 0 ? ['pierwszy'] : []), ...(lin.edges[k] >= FAR_MIN ? ['daleko'] : [])];
const logTags = (log: Bins) => {
  const peaks = new Set(peakBins(log));
  return (k: number): string[] => (peaks.has(k) ? ['szczyt'] : []);
};

const title = (text: string): LabelItem => ({ key: 'tytul', pos: [0, TITLE_Y, 0], text, style: 'title', keepLit: true });

interface Extras {
  labels: LabelItem[];
  lines: LineSeries[];
  dots: BlockItem[];
}
const none = (): Extras => ({ labels: [], lines: [], dots: [] });

function assemble(main: ActorSpec[], lower: ActorSpec[], ex: Extras, caption: string): SceneSpec {
  return {
    camera: CAM,
    actors: [
      ...main,
      ...lower,
      { kind: 'lines', id: 'linie', series: ex.lines },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: ex.dots },
      { kind: 'labels', id: 'podpisy', items: ex.labels },
    ],
    caption,
  };
}

/** Podpisy wykresu liniowego w krokach 1–4. */
function linExtras(s: State, d: ReturnType<typeof derive>): Extras {
  const ex = none();
  const x = xOf(MAIN, d.lin);
  const y = (c: number): number => MAIN.y0 + (c / Math.max(1, ...d.lin.low.map((_, k) => binTotal(d.lin, k)))) * MAIN.h;
  const c0 = binTotal(d.lin, 0);
  ex.labels.push({ key: 'pierwszy', pos: [x(d.lin.edges[1]) + 0.15, y(c0) - 0.35, 0.3], text: `0–${fmtInt(LIN.width)} min: ${sesji(c0)}`, style: 'value', anchor: 'left', tags: ['pierwszy'] });
  if (!reached(s, 'ogon')) {
    ex.labels.push({ key: 'daleko', pos: [(x(FAR_MIN) + MAIN.x1) / 2, MAIN.y0 + 1.1, 0.3], text: `powyżej ${fmtInt(FAR_MIN)} min: ${sesji(d.sum.far)}`, style: 'value', anchor: 'bottom', tags: ['daleko'] });
    return ex;
  }
  ex.labels.push({ key: 'ogon', pos: [(x(TAIL_MIN) + MAIN.x1) / 2, MAIN.y0 + 1.6, 0.3], text: `dłuższe niż ${fmtInt(TAIL_MIN)} min: ${sesji(d.sum.tail)}`, style: 'value', color: 'orange', anchor: 'bottom', tags: ['ogon'] });
  const xm = x(d.sum.max);
  ex.lines.push({ key: 'najdluzsza', points: [[xm, MAIN.rug[0] - 0.1, 0.3], [xm, MAIN.y0 + 0.7, 0.3]], color: 'accent', width: 2, tags: ['najdluzsza'] });
  ex.labels.push({ key: 'najdluzsza', pos: [xm + 0.1, MAIN.y0 + 0.75, 0.3], text: `najdłuższa: ${hm(d.sum.max)}`, style: 'muted', anchor: xm > MAIN.x1 - 4 ? 'right' : 'left', tags: ['najdluzsza'] });
  return ex;
}

function linChart(s: State, d: ReturnType<typeof derive>, frame: Frame = MAIN, rugId = 'dywanik', opacity?: number): ActorSpec[] {
  return chart({ frame, bins: d.lin, dur: d.dur, tail: reached(s, 'ogon'), rug: reached(s, 'ogon'), id: 'lin', rugId, title: LIN_TITLE, tags: linTags(d.lin), opacity });
}

function logChart(d: ReturnType<typeof derive>, frame: Frame = MAIN, opacity?: number): ActorSpec[] {
  return chart({ frame, bins: d.log, dur: d.dur, tail: true, rug: true, id: 'log', title: logTitle(d.log), tags: logTags(d.log), opacity });
}

/** Podpis najwyższego słupka i ogona na osi logarytmicznej. */
function logExtras(d: ReturnType<typeof derive>, frame: Frame = MAIN): Extras {
  const ex = none();
  const x = xOf(frame, d.log);
  const ks = peakBins(d.log);
  const k = ks[0];
  ex.labels.push({ key: 'szczyt', pos: [x(binCenter(d.log, k)), frame.y0 + frame.h + 0.25, 0.3], text: `najwyżej: ${peakText(d.log)}`, style: 'value', anchor: 'bottom', tags: ['szczyt'] });
  ex.labels.push({ key: 'ogon', pos: [x(TAIL_MIN) + 0.3, frame.y0 + frame.h * 0.42, 0.3], text: `ogon: ${fmtCount(tailBars(d.log), 'słupek', 'słupki', 'słupków')}`, style: 'value', color: 'orange', anchor: 'left', tags: ['ogon'] });
  return ex;
}

/** Wartość pod znacznikiem kroku 6 (z położenia w % szerokości osi). */
const markerValue = (s: State, log: Bins): number => logAt((s.marker ?? MARKER_DEFAULT) / 100, log.domain[0], log.domain[1]);
const MID = geoMid(SPAN.lo, SPAN.hi);
const MID_READING = reading(MID);
const ARITH_MID = (SPAN.lo + SPAN.hi) / 2;

function view(s: State, env: Env): SceneSpec {
  const d = derive(s);
  switch (s.phase) {
    case 'pytanie':
    case 'liniowy': {
      const ex = s.phase === 'pytanie' ? none() : linExtras(s, d);
      ex.labels.push(title(`${sesji(N)} z jednego dnia`));
      return assemble(linChart(s, d), [], ex, `Histogram długości sesji, koszyki co ${fmtInt(LIN.width)} min. Prawie wszystkie sesje są w kilku pierwszych słupkach.`);
    }
    case 'ogon': {
      const ex = linExtras(s, d);
      ex.labels.push(title(`${sesji(N)} z jednego dnia`));
      return assemble(linChart(s, d), [], ex, `Pomarańczowe: sesje dłuższe niż ${fmtInt(TAIL_MIN)} min. Pod słupkami dywanik: każda kreska to jedna sesja.`);
    }
    case 'logarytm': {
      const ex = linExtras(s, d);
      ex.labels.push(title(`${sesji(N)} z jednego dnia — oś liniowa`));
      return assemble(linChart(s, d), ladderActors(), ex, 'Pod wykresem drabinka: każdy szczebel to mnożenie przez 10 i każdy ma tę samą długość.');
    }
    case 'gdzie50': {
      const ex = linExtras(s, d);
      ex.labels.push(title(`${sesji(N)} z jednego dnia — oś liniowa`));
      const g = guessOf(env);
      const ruler = rulerActors({
        lo: SPAN.lo,
        hi: SPAN.hi,
        title: `Jeden szczebel osi logarytmicznej: od ${fmtInt(SPAN.lo)} do ${fmtInt(SPAN.hi)} min`,
        minor: MINOR.map((v) => ({ v, pos: logPos(v, SPAN.lo, SPAN.hi) })),
        ...(g === null ? {} : { guess: { p: Math.min(1, Math.max(0, g / 100)), text: `Twój typ: ${fmtPct(g / 100)}` } }),
      });
      return assemble(linChart(s, d), ruler, ex, `Kreski ${MINOR.map((v) => fmtInt(v)).join(', ')} na odcinku od ${fmtInt(SPAN.lo)} do ${fmtInt(SPAN.hi)}: nad każdą — jaka to część drogi.`);
    }
    case 'przelacz': {
      const ex = logExtras(d);
      ex.labels.push(title(`${sesji(N)} z jednego dnia — oś logarytmiczna`));
      return assemble(logChart(d), [], ex, `Te same sesje na osi logarytmicznej, koszyki co ${fmtNum(LOG.width)} dekady. Jeden garb, ogon widać słupek po słupku.`);
    }
    case 'odczyt': {
      const v = markerValue(s, d.log);
      const r = reading(v);
      const x = xOf(MAIN, d.log)(v);
      const ex = none();
      ex.labels.push(title(`Odczyt: znacznik w ${fmtPct((s.marker ?? MARKER_DEFAULT) / 100)} szerokości osi`));
      ex.lines.push(markerLine(MAIN, x));
      ex.dots.push(markerDot(x, MAIN.axisY));
      ex.labels.push(markerLabel(MAIN, x, `${axisValue(r.shown)} min`));
      const ruler = rulerActors({
        lo: r.lower,
        hi: r.upper,
        title: `Odcinek od kreski ${tickText(r.lower)} do kreski ${tickText(r.upper)}`,
        marker: { p: r.frac, text: `ułamek drogi ${frac2(r.frac)}` },
      });
      return assemble(logChart(d), ruler, ex, 'Znacznik na osi logarytmicznej. Na linijce pod wykresem: odcinek między kreskami po obu stronach znacznika.');
    }
    case 'srodek': {
      const x = xOf(MAIN, d.log)(MID);
      const ex = none();
      ex.labels.push(title(`Środek drogi między ${fmtInt(SPAN.lo)} a ${fmtInt(SPAN.hi)} min`));
      ex.lines.push(markerLine(MAIN, x));
      ex.dots.push(markerDot(x, MAIN.axisY));
      ex.labels.push(markerLabel(MAIN, x, `${axisValue(MID_READING.shown)} min`));
      const ruler = rulerActors({
        lo: SPAN.lo,
        hi: SPAN.hi,
        title: `Odcinek od kreski ${fmtInt(SPAN.lo)} do kreski ${fmtInt(SPAN.hi)}`,
        marker: { p: 0.5, text: `połowa drogi: ${axisValue(MID_READING.shown)}` },
        compare: { p: logPos(ARITH_MID, SPAN.lo, SPAN.hi), text: `${fmtInt(ARITH_MID)} = średnia z końców` },
      });
      return assemble(logChart(d), ruler, ex, `Połowa drogi między kreskami ${fmtInt(SPAN.lo)} i ${fmtInt(SPAN.hi)} to ${axisValue(MID_READING.shown)} min. Linia przerywana: ${fmtInt(ARITH_MID)}, średnia z końców.`);
    }
    case 'odpowiedz': {
      const ex = logExtras(d, BOTTOM);
      ex.labels.push(title('Te same sesje na dwóch osiach'));
      return assemble([...linChart(s, d, TOP, 'dywanik-lin'), ...logChart(d, BOTTOM)], [], ex, 'U góry oś liniowa: jeden słupek i pustka. Na dole logarytmiczna: garb typowej sesji i cały ogon.');
    }
  }
}

// ───────────────────────────── animacja kroku 5 ─────────────────────────────

/** Kreski dywanika jadą z położeń liniowych do logarytmicznych; słupki i osie przenikają się. */
/**
 * Części animacji kroku 5, które nie zależą od chwili t (dywaniki w obu skalach, podpisy przed i po, linijka
 * z obrazu poprzedniego kroku) — liczone raz na parę stanów, a nie w każdej klatce.
 */
interface SwitchParts {
  linRug: BlockItem[];
  logRug: BlockItem[];
  before: Extras;
  after: Extras;
  lower: ActorSpec[];
  /** Gotowe wykresy obu skal (bez dywanika), w klatkach tylko przenikane. */
  lin: ActorSpec[];
  log: ActorSpec[];
}
const switchCache = new WeakMap<State, WeakMap<State, SwitchParts>>();
function switchParts(prev: State, next: State, env: Env): SwitchParts {
  let byNext = switchCache.get(prev);
  if (!byNext) switchCache.set(prev, (byNext = new WeakMap()));
  let hit = byNext.get(next);
  if (!hit) {
    const d = derive(next);
    hit = {
      linRug: rugOf(d.dur, MAIN, d.lin, true),
      logRug: rugOf(d.dur, MAIN, d.log, true),
      before: linExtras(prev, derive(prev)),
      after: logExtras(d),
      lower: view(prev, env).actors.filter((a) => a.id.startsWith('linijka')),
      lin: chart({ frame: MAIN, bins: d.lin, dur: d.dur, tail: true, rug: false, id: 'lin', title: LIN_TITLE }).filter((a) => a.id !== 'dywanik'),
      log: chart({ frame: MAIN, bins: d.log, dur: d.dur, tail: true, rug: false, id: 'log', title: logTitle(d.log) }).filter((a) => a.id !== 'dywanik'),
    };
    byNext.set(next, hit);
  }
  return hit;
}

function switchFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const fadeOut = 1 - phaseOf(t, 0, 0.45);
  const fadeIn = phaseOf(t, 0.55, 1);
  const move = phaseOf(t, 0.1, 0.9);
  const parts = switchParts(prev, next, env);
  // obie listy mają te same sesje w tej samej kolejności (długości są dodatnie), więc łączymy je po pozycji
  const linRug = parts.linRug;
  const logRug = parts.logRug;
  const rug: BlockItem[] = logRug.map((b, i) => {
    const a = linRug[i];
    return { ...b, pos: [a.pos[0] + (b.pos[0] - a.pos[0]) * move, b.pos[1], b.pos[2]] };
  });
  const main: ActorSpec[] = [...parts.lin.map((a) => fade(a, fadeOut)), ...parts.log.map((a) => fade(a, fadeIn)), { kind: 'blocks', id: 'dywanik', shape: 'box', items: rug }];
  // podpisy wykresu liniowego i linijka z kroku 4 gasną, podpisy wykresu logarytmicznego się pojawiają
  const { before, after } = parts;
  const ex: Extras = {
    labels: [
      title(`${sesji(N)} z jednego dnia — zmiana osi`),
      ...before.labels.map((l) => ({ ...l, key: `lin-${l.key}`, opacity: fadeOut })),
      ...after.labels.map((l) => ({ ...l, key: `log-${l.key}`, opacity: fadeIn })),
    ],
    lines: before.lines.map((l) => ({ ...l, opacity: fadeOut })),
    dots: [],
  };
  const lower = parts.lower.map((a) => fade(a, fadeOut));
  return assemble(main, lower, ex, 'Kreski dywanika jadą do nowych położeń, słupki liczone są od nowa w koszykach logarytmicznych.');
}

/** Ten sam aktor z kryciem pomnożonym przez p (do wygaszania). */
function fade(a: ActorSpec, p: number): ActorSpec {
  switch (a.kind) {
    case 'axis':
      return { ...a, opacity: (a.opacity ?? 1) * p };
    case 'labels':
      return { ...a, items: a.items.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * p })) };
    case 'lines':
      return { ...a, series: a.series.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * p })) };
    case 'blocks':
      return { ...a, items: a.items.map((b) => ({ ...b, opacity: (b.opacity ?? 1) * p })) };
    default:
      return { ...a, opacity: (a.opacity ?? 1) * p };
  }
}

// ───────────────────────────── wzory ─────────────────────────────

const allTerm = (n: number) => ({ label: 'wszystkie sesje', value: n, text: fmtInt(n), tag: 'slupki' });

function shareFormula(label: string, partLabel: string, part: number, n: number, tag: string): LiveFormula {
  const v = part / n;
  return { result: { label, value: roundTo(v * 100, 1) / 100, text: fmtPct(v, 1), tag }, expr: [{ label: partLabel, value: part, text: fmtInt(part), tag }, '/', allTerm(n)] };
}

/** Droga od kreski 10 do wartości v na odcinku 10–100: log₁₀(v) − log₁₀(10), na liczbach z 3 miejscami. */
function pathFormula(v: number): LiveFormula {
  const lv = roundTo(Math.log10(v), 3);
  const l0 = Math.log10(SPAN.lo);
  return {
    result: { label: `droga od kreski ${fmtInt(SPAN.lo)} do ${fmtInt(v)}`, value: roundTo(lv - l0, 3), text: fmtFixed(lv - l0, 3), tag: 'kreski' },
    expr: [{ label: `log₁₀(${fmtInt(v)})`, value: lv, text: fmtFixed(lv, 3) }, '−', { label: `log₁₀(${fmtInt(SPAN.lo)})`, value: l0, text: fmtInt(l0) }],
    note: `Czyli ${fmtPct(lv - l0)} drogi od kreski ${fmtInt(SPAN.lo)} do kreski ${fmtInt(SPAN.hi)}.`,
  };
}

const RATIO = 10 ** LOG.width;
/** Krawędź koszyka logarytmicznego, od której liczymy przykład w kroku 5 (10 min). */
const EDGE_EXAMPLE = SPAN.lo;

// ───────────────────────────── predykcja (krok 4) ─────────────────────────────

const P50 = logPos(PROBE, SPAN.lo, SPAN.hi);
const P50_LIN = (PROBE - SPAN.lo) / (SPAN.hi - SPAN.lo);
const P50_HALF = PROBE / SPAN.hi;
const L50 = roundTo(Math.log10(PROBE), 3);

const predict50: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_50,
  title: `gdzie leży ${fmtInt(PROBE)} min`,
  prompt: `Na osi logarytmicznej odcinek od ${fmtInt(SPAN.lo)} do ${fmtInt(SPAN.hi)} min to jeden szczebel drabinki. **Gdzie na nim leży ${fmtInt(PROBE)} min?** Ustaw suwak: 0% to kreska ${fmtInt(SPAN.lo)}, 100% — kreska ${fmtInt(SPAN.hi)}.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => fmtPct(v / 100) },
  hints: [
    'Położenie na osi logarytmicznej to logarytm wartości. Ile szczebli dzieli 1 od 10, a ile 1 od tej wartości?',
    `Kreska ${fmtInt(SPAN.lo)} leży jeden szczebel od 1. Droga od niej do ${fmtInt(PROBE)} = log₁₀(${fmtInt(PROBE)}) − log₁₀(${fmtInt(SPAN.lo)}).`,
    `log₁₀(${fmtInt(PROBE)}) = ${fmtFixed(L50, 3)}, bo 10 do potęgi ${fmtFixed(L50, 3)} ≈ ${fmtInt(10 ** L50)}. Droga = ${fmtFixed(L50, 3)} − ${fmtInt(Math.log10(SPAN.lo))} = ${fmtFixed(L50 - Math.log10(SPAN.lo), 3)}, czyli ok. ${fmtPct(P50)} odcinka.`,
  ],
  explanation: `Na osi logarytmicznej położenie to logarytm. ${fmtInt(PROBE)} leży na ${fmtPct(P50)} drogi od ${fmtInt(SPAN.lo)} do ${fmtInt(SPAN.hi)}, bo od ${fmtInt(PROBE)} do ${fmtInt(SPAN.hi)} jest tylko „razy ${fmtInt(SPAN.hi / PROBE)}”, a od ${fmtInt(SPAN.lo)} do ${fmtInt(PROBE)} — „razy ${fmtInt(PROBE / SPAN.lo)}”.`,
  reveal(answer) {
    const g = Math.round(Number(answer));
    const verdict = guessVerdict(g, P50);
    const near = (x: number): boolean => Math.abs(g - Math.round(x * 100)) <= 2;
    let comment: string;
    if (verdict === 'trafione') comment = `Trafione. Od ${fmtInt(SPAN.lo)} do ${fmtInt(PROBE)} to „razy ${fmtInt(PROBE / SPAN.lo)}”, a to większa część drogi niż „razy ${fmtInt(SPAN.hi / PROBE)}” od ${fmtInt(PROBE)} do ${fmtInt(SPAN.hi)}.`;
    else if (near(P50_LIN)) comment = `${fmtPct(P50_LIN)} to odczyt liniowy: (${fmtInt(PROBE)} − ${fmtInt(SPAN.lo)}) / ${fmtInt(SPAN.hi - SPAN.lo)}. Tak liczy się drogę na zwykłej osi. Na osi logarytmicznej równe odcinki to równe mnożenia, nie równe różnice.`;
    else if (near(P50_HALF)) comment = `„${fmtInt(PROBE)} to połowa ${fmtInt(SPAN.hi)}” — ale połowa wartości to nie połowa drogi. Na tej osi połowa drogi to „tyle samo razy w obie strony”; wrócimy do tego w kroku ${krok('srodek')}.`;
    else comment = g < Math.round(P50 * 100) ? `Za blisko kreski ${fmtInt(SPAN.lo)}. Od ${fmtInt(SPAN.lo)} do ${fmtInt(PROBE)} to aż „razy ${fmtInt(PROBE / SPAN.lo)}” — większa część jednego szczebla „razy 10”.` : `Za blisko kreski ${fmtInt(SPAN.hi)}. Od ${fmtInt(PROBE)} do ${fmtInt(SPAN.hi)} to jeszcze „razy ${fmtInt(SPAN.hi / PROBE)}” — wyraźny kawałek drogi.`;
    return { truthText: `${fmtPct(P50)} drogi`, verdict, comment };
  },
  samples: { correct: Math.round(P50 * 100), wrong: Math.round(P50_LIN * 100) },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'liniowy',
    title: 'Zwykły histogram',
    what: (s) => {
      const d = derive(s);
      const c0 = binTotal(d.lin, 0);
      const far = farBins(d.lin);
      return `Rysujemy długości ${sesjiDop(d.sum.n)} tak jak w lekcji 0.4: oś od 0 do ${fmtInt(d.lin.domain[1])} min, koszyki co ${fmtInt(LIN.width)} min. Pierwszy słupek (0–${fmtInt(LIN.width)} min) ma ${sesji(c0)}, czyli ${fmtPct(c0 / d.sum.n)} wszystkich. Sesji dłuższych niż ${fmtInt(FAR_MIN)} min jest ${fmtInt(d.sum.far)}: rozkładają się na ${fmtCount(far.bins, 'koszyk', 'koszyki', 'koszyków')}, po ${fmtInt(far.lo)}–${fmtInt(far.hi)} w jednym. Rachunek bez losowania daje ok. ${fmtInt(shareBelow(LIN.width) * N)} sesji w pierwszym słupku i ok. ${fmtInt((1 - shareBelow(FAR_MIN)) * N)} powyżej ${fmtInt(FAR_MIN)} min.`;
    },
    why: (s) => {
      const d = derive(s);
      const far = farBins(d.lin);
      const c0 = binTotal(d.lin, 0);
      return `Tak widać problem. Prawie cała szerokość wykresu to pustka, a słupki z prawej są tak niskie, że ich nie widać: najwyższy z nich ma ${fmtPct(far.hi / c0, 1)} wysokości pierwszego. Te sesje istnieją, ale wykres ich nie pokazuje. W następnym kroku sprawdzimy, ile ich jest i gdzie leżą.`;
    },
    formulas: (s) => {
      const d = derive(s);
      return [
        shareFormula(`udział pierwszego koszyka (0–${fmtInt(LIN.width)} min)`, `sesje w koszyku 0–${fmtInt(LIN.width)} min`, binTotal(d.lin, 0), d.sum.n, 'pierwszy'),
        {
          ...shareFormula(`udział sesji dłuższych niż ${fmtInt(FAR_MIN)} min`, `sesje dłuższe niż ${fmtInt(FAR_MIN)} min`, d.sum.far, d.sum.n, 'daleko'),
          note: `Rachunek bez losowania: ${fmtPct(1 - shareBelow(FAR_MIN), 1)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'liniowy' }),
  },
  {
    id: 'ogon',
    title: 'Gdzie jest ogon',
    what: (s) => {
      const d = derive(s);
      return `Słupki z sesjami dłuższymi niż ${fmtInt(TAIL_MIN)} min robią się pomarańczowe. Pod słupkami pojawia się dywanik: każda sesja to cienka kreska w miejscu swojej długości, więc widać nawet koszyk z jedną sesją. Sesji dłuższych niż ${fmtInt(TAIL_MIN)} min jest ${fmtInt(d.sum.tail)} z ${fmtInt(d.sum.n)}, a najdłuższa trwała ${hm(d.sum.max)}. Taki kształt to [[długi ogon]] (long tail): nieliczne, bardzo duże wartości rozciągnięte daleko w prawo.`;
    },
    why: (s) => {
      const d = derive(s);
      const t = playTime(d.dur);
      const short = TAIL_MIN / d.lin.domain[1];
      // odsetki zaokrąglone tak, żeby razem dawały 100%: drugi = 100 − pierwszy (w dziesiątych częściach procenta)
      const tailPm = Math.round((d.sum.tail / d.sum.n) * 1000 * (1 + Number.EPSILON));
      return `Sesji z ogona jest mało, ale każda trwa długo: razem to ${fmtPct(t.tail / t.all)} całego czasu gry z tego dnia. Osi liniowej to nie obchodzi. Na ${fmtPct(tailPm / 1000, 1)} sesji z ogona przeznacza ${fmtPct(1 - short)} szerokości, a na pozostałe ${fmtPct((1000 - tailPm) / 1000, 1)} — tylko ${fmtPct(short)}. W następnym kroku poznamy oś, która dzieli szerokość inaczej.`;
    },
    formulas: (s) => {
      const d = derive(s);
      const t = playTime(d.dur);
      return [
        { ...shareFormula(`udział sesji dłuższych niż ${fmtInt(TAIL_MIN)} min`, `sesje dłuższe niż ${fmtInt(TAIL_MIN)} min`, d.sum.tail, d.sum.n, 'ogon'), note: `Rachunek bez losowania: ${fmtPct(1 - shareBelow(TAIL_MIN), 1)}, czyli ok. ${fmtInt((1 - shareBelow(TAIL_MIN)) * N)} z ${fmtInt(N)}.` },
        {
          result: { label: 'udział ogona w czasie gry', value: roundTo((t.tail / t.all) * 100, 1) / 100, text: fmtPct(t.tail / t.all, 1), tag: 'ogon' },
          expr: [{ label: `minuty w sesjach dłuższych niż ${fmtInt(TAIL_MIN)} min`, value: t.tail, text: fmtInt(t.tail), tag: 'ogon' }, '/', { label: 'minuty we wszystkich sesjach', value: t.all, text: fmtInt(t.all), tag: 'slupki' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'ogon' }),
  },
  {
    id: 'logarytm',
    title: 'Logarytm słowami',
    what: () =>
      `Pod wykresem stoi drabinka: ${LADDER.map(tickText).join(' → ')} min. Każdy szczebel to „razy ${fmtInt(LADDER[1] / LADDER[0])}” i każdy ma tę samą długość. [[logarytm dziesiętny|Logarytm dziesiętny]] (base-10 logarithm) wartości mówi, ile razy trzeba pomnożyć 1 przez 10, żeby ją dostać. ${tickText(LADDER[2])} to 10 razy 10, więc log₁₀(${tickText(LADDER[2])}) = 2. ${tickText(LADDER[3])} to 10 razy 10 razy 10, więc log₁₀(${tickText(LADDER[3])}) = 3. Dla liczb pomiędzy wychodzi ułamek: log₁₀(${fmtInt(LOG_EXAMPLE)}) ≈ ${fmtFixed(Math.log10(LOG_EXAMPLE), 2)}, trochę więcej niż jeden szczebel.`,
    why: (s) => {
      const d = derive(s);
      return `Na osi, której kreski idą jak szczeble drabinki, położenie punktu to jego logarytm: ${fmtInt(LOG_EXAMPLE)} min leży ${fmtFixed(Math.log10(LOG_EXAMPLE), 2)} szczebla od kreski 1. Taka oś to [[skala logarytmiczna]] (logarithmic scale): krok na osi znaczy „razy 10”, a nie „plus 10”. Oś z lekcji 0.4, na której równe odstępy to równe różnice, to [[skala liniowa]] (linear scale).\n\nSzczebel „razy 10” to jeden [[rząd wielkości]] (order of magnitude). Typowa sesja i najdłuższa (${hm(d.sum.max)}) różnią się o ${fmtFixed(Math.log10(d.sum.max / LOG_EXAMPLE), 2)} rzędu wielkości: na osi logarytmicznej dzieli je ${fmtFixed(Math.log10(d.sum.max / LOG_EXAMPLE), 2)} szczebla, a na liniowej — prawie cała szerokość wykresu. Najpierw sprawdzimy, czy umiesz położyć wartość na jednym szczeblu.`;
    },
    formulas: () => [
      {
        result: { label: `logarytm dziesiętny z ${fmtInt(LOG_EXAMPLE)}`, value: roundTo(Math.log10(LOG_EXAMPLE), 2), text: fmtFixed(Math.log10(LOG_EXAMPLE), 2), tag: 'drabinka' },
        expr: ['log₁₀ (', { label: 'długość sesji (min)', value: LOG_EXAMPLE, text: fmtInt(LOG_EXAMPLE) }, ')'],
        note: `Sprawdzenie: 10 do potęgi ${fmtFixed(Math.log10(LOG_EXAMPLE), 2)} ≈ ${fmtNum(10 ** roundTo(Math.log10(LOG_EXAMPLE), 2), 1)} — wracamy do ${fmtInt(LOG_EXAMPLE)}.`,
      },
      {
        result: { label: `logarytm dziesiętny z ${tickText(LADDER[3])}`, value: 3, text: '3', tag: 'drabinka' },
        expr: ['log₁₀ (', { label: 'długość sesji (min)', value: LADDER[3], text: tickText(LADDER[3]) }, ')'],
        note: `Trzy mnożenia przez 10: 10 × 10 × 10 = ${tickText(LADDER[3])}.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'logarytm' }),
  },
  {
    id: 'gdzie50',
    title: `Gdzie leży ${fmtInt(PROBE)}?`,
    what: () => {
      const pos = MINOR.map((v) => logPos(v, SPAN.lo, SPAN.hi));
      return `Na odcinku od ${fmtInt(SPAN.lo)} do ${fmtInt(SPAN.hi)} pojawiają się kreski ${MINOR.map((v) => fmtInt(v)).join(', ')}. Leżą na ${pos.map((p) => fmtPct(p)).join(', ')} drogi — wcale nie w równych odstępach. Od ${fmtInt(SPAN.lo)} do ${fmtInt(MINOR[0])} jest tyle samo drogi co od ${fmtInt(PROBE)} do ${fmtInt(SPAN.hi)}: w obu przypadkach to „razy 2”.`;
    },
    why: () =>
      `Położenie liczymy logarytmem: droga od kreski ${fmtInt(SPAN.lo)} = log₁₀(wartość) − log₁₀(${fmtInt(SPAN.lo)}). Dla ${fmtInt(PROBE)}: ${fmtFixed(L50, 3)} − 1 = ${fmtFixed(L50 - 1, 3)}, czyli ${fmtPct(P50)}. Liniowo wyszłoby (${fmtInt(PROBE)} − ${fmtInt(SPAN.lo)}) / ${fmtInt(SPAN.hi - SPAN.lo)}, czyli ${fmtPct(P50_LIN)}, a „połowa setki” daje ${fmtPct(P50_HALF)}.\n\nTo był rachunek „z wartości na położenie”. W kroku ${krok('odczyt')} odwrócimy go: z położenia znacznika odczytamy wartość. Najpierw przełączymy na taką oś cały wykres.`,
    formulas: () => MINOR.map(pathFormula),
    predict: predict50,
    apply: (s) => ({ ...s, phase: 'gdzie50' }),
  },
  {
    id: 'przelacz',
    title: 'Przełączamy skalę',
    what: (s) => {
      const d = derive(s);
      const ticks = d.log.edges.length > 0 ? LADDER.filter((v) => v >= d.log.domain[0] && v <= d.log.domain[1]) : [];
      return `Kreski dywanika przejechały z położeń liniowych do logarytmicznych: krótkie sesje rozjechały się w prawo, długie zbiegły. Podpisane kreski osi to teraz ${ticks.map(tickText).join(', ')}. Słupki policzyliśmy od nowa w koszykach szerokich na ${fmtNum(LOG.width)} szczebla. Szczebel, odcinek „razy 10”, będziemy dalej nazywać dekadą (decade). Każdy koszyk jest ${krotnie(RATIO, 2)} szerszy od poprzedniego, np. ${edgeText(EDGE_EXAMPLE)}–${edgeText(EDGE_EXAMPLE * RATIO)} i ${edgeText(EDGE_EXAMPLE * RATIO)}–${edgeText(EDGE_EXAMPLE * RATIO * RATIO)} min.\n\nJeden garb, najwyżej: ${peakText(d.log)}. Pół dekady w lewo od koszyka z ${fmtInt(MEDIAN)} min jest ${sesji(sideCount(d.log, -1))}, pół dekady w prawo — ${sesji(sideCount(d.log, 1))}${similarSides(d.log) ? ': zbocza opadają podobnie' : ''}.`;
    },
    why: (s) => {
      const d = derive(s);
      return `To ten sam zbiór ${sesjiDop(d.sum.n)}, tylko inna oś. Koszyk przy 1 min obejmuje ${fmtNum(RATIO - 1, 2)} min, a koszyk przy ${fmtInt(FAR_MIN)} min — ${fmtNum(FAR_MIN * (RATIO - 1), 1)} min. Długie sesje trafiają więc do szerokich koszyków i ich słupki da się zobaczyć: ogon ma ${fmtCount(tailBars(d.log), 'słupek', 'słupki', 'słupków')}, a garb stoi przy typowej długości sesji. Zostaje nauczyć się czytać wartości z takiej osi.`;
    },
    formulas: () => [
      {
        result: { label: 'mnożnik koszyka', value: roundTo(RATIO, 3), text: fmtFixed(RATIO, 3) },
        expr: ['10', 'do potęgi', { label: 'szerokość koszyka (w dekadach)', value: LOG.width, text: fmtNum(LOG.width) }],
      },
      {
        result: { label: 'prawa krawędź koszyka (min)', value: roundTo(EDGE_EXAMPLE * roundTo(RATIO, 3), 2), text: fmtFixed(EDGE_EXAMPLE * roundTo(RATIO, 3), 2), tag: 'szczyt' },
        expr: [{ label: 'lewa krawędź koszyka (min)', value: EDGE_EXAMPLE, text: fmtInt(EDGE_EXAMPLE) }, '×', { label: 'mnożnik koszyka', value: roundTo(RATIO, 3), text: fmtFixed(RATIO, 3) }],
        note: `Następny koszyk zaczyna się tam, gdzie kończy się ten, i znowu jest ${krotnie(RATIO, 2)} szerszy.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'przelacz' }),
    animate: { duration: 4, frame: switchFrame, lead: 'Zmieniamy oś z liniowej na logarytmiczną. Patrz, dokąd jadą kreski dywanika.' },
  },
  {
    id: 'odczyt',
    title: 'Odczyt z osi logarytmicznej',
    what: (s) => {
      const d = derive(s);
      const r = reading(markerValue(s, d.log));
      const ex = reading(SPAN.lo * 10 ** EXAMPLE_FRACTION);
      const outside = r.lower < d.log.domain[0] ? ` Kreska ${tickText(r.lower)} leży już za lewym końcem osi — liczymy tak samo.` : '';
      return `Suwakiem pod kartą przesuwasz znacznik wzdłuż osi. Algorytm odczytu:\n\n(1) znajdź kreski po obu stronach znacznika — teraz ${tickText(r.lower)} i ${tickText(r.upper)};${outside}\n(2) oszacuj, jaką część drogi między nimi przeszedł znacznik — teraz ${frac2(r.frac)};\n(3) wartość = dolna kreska × 10 do potęgi ułamek drogi = ${tickText(r.lower)} × ${fmtFixed(r.factor, 2)} = ${fmtFixed(r.shown, r.digits)} min.\n\n10 do potęgi ułamka policzysz kalkulatorem albo w Pythonie: \`10 ** ${r.frac.toFixed(2)}\`. Bez kalkulatora pomagają kreski z kroku ${krok('gdzie50')}: ${MINOR.map((v) => `${fmtPct(logPos(v, SPAN.lo, SPAN.hi))} drogi to „razy ${fmtInt(v / SPAN.lo)}”`).join(', ')}.\n\nPrzykład: znacznik w ${frac2(ex.frac)} drogi między ${fmtInt(ex.lower)} a ${fmtInt(ex.upper)} daje ${fmtInt(ex.lower)} × ${fmtFixed(ex.factor, 2)} = ${fmtFixed(ex.shown, ex.digits)} min.`;
    },
    why: () =>
      `Przejście całego odcinka to mnożenie przez 10, więc przejście jego części to mnożenie przez 10 do potęgi tej części. Szacować na oko trzeba tylko w punkcie (2); reszta to rachunek. To jedyna rzecz, której trzeba się nauczyć, żeby czytać takie wykresy w Grafanie, w matplotlib czy w raporcie. W następnym kroku postawimy znacznik dokładnie w połowie odcinka.`,
    formulas: (s) => readingFormulas(markerValue(s, derive(s).log)),
    controls: ['znacznik'],
    apply: (s, env) => ({ ...s, phase: 'odczyt', marker: markerParam(env) }),
  },
  {
    id: 'srodek',
    title: 'Środek osi to nie średnia z końców',
    what: () =>
      `Znacznik staje w połowie drogi między kreskami ${fmtInt(SPAN.lo)} i ${fmtInt(SPAN.hi)}. Odczyt: ułamek drogi ${frac2(MID_READING.frac)}, wartość = ${fmtInt(MID_READING.lower)} × ${fmtFixed(MID_READING.factor, 2)} = ${fmtFixed(MID_READING.shown, MID_READING.digits)} min. Nie ${fmtInt(ARITH_MID)}: ta liczba leży dopiero na ${fmtPct(logPos(ARITH_MID, SPAN.lo, SPAN.hi))} drogi (linia przerywana na linijce).`,
    why: () =>
      `Środek na osi logarytmicznej = pierwiastek z (lewy koniec × prawy koniec) = √(${fmtInt(SPAN.lo)} × ${fmtInt(SPAN.hi)}) = √${fmtInt(SPAN.lo * SPAN.hi)} ≈ ${fmtNum(MID, 1)}. Sprawdzenie: ${fmtNum(MID, 1)} / ${fmtInt(SPAN.lo)} = ${fmtFixed(roundTo(MID, 1) / SPAN.lo, 2)}, a ${fmtInt(SPAN.hi)} / ${fmtNum(MID, 1)} = ${fmtFixed(SPAN.hi / roundTo(MID, 1), 2)} — w obie strony tyle samo razy. Taki środek to [[średnia geometryczna]] (geometric mean).\n\nNa osi logarytmicznej „pośrodku” znaczy „tyle samo razy więcej i mniej”, a nie „tyle samo minut”. Średnia z końców (${fmtInt(ARITH_MID)}) to środek osi liniowej.`,
    formulas: () => [
      {
        result: { label: `środek osi między ${fmtInt(SPAN.lo)} a ${fmtInt(SPAN.hi)} (min)`, value: roundTo(MID, 1), text: fmtNum(MID, 1), tag: 'znacznik' },
        expr: ['pierwiastek z (', { label: 'lewy koniec', value: SPAN.lo, text: fmtInt(SPAN.lo) }, '×', { label: 'prawy koniec', value: SPAN.hi, text: fmtInt(SPAN.hi) }, ')'],
      },
      {
        result: { label: 'ile razy w każdą stronę', value: roundTo(SPAN.hi / roundTo(MID, 1), 2), text: fmtFixed(SPAN.hi / roundTo(MID, 1), 2) },
        expr: [{ label: 'prawy koniec', value: SPAN.hi, text: fmtInt(SPAN.hi) }, '/', { label: 'środek', value: roundTo(MID, 1), text: fmtNum(MID, 1), tag: 'znacznik' }],
      },
    ],
    apply: (s) => ({ ...s, phase: 'srodek', marker: null }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const d = derive(s);
      return `Oba histogramy jeden nad drugim: u góry oś liniowa, na dole logarytmiczna. Odpowiedź na pytanie lekcji: czasy sesji rysujemy na osi logarytmicznej. Widać na niej typową sesję (najwyżej: ${peakText(d.log)}) i cały ogon aż do ${hm(d.sum.max)}. Wartość z takiej osi czytamy tak: dolna kreska × 10 do potęgi ułamek drogi. Środek odcinka to pierwiastek z iloczynu jego końców.`;
    },
    why: () =>
      `Kiedy oś logarytmiczna: czasy (sesji, ładowania, klatki), liczby zdarzeń na użytkownika, wszystko, co rośnie „razy” i ma długi ogon. Kiedy nie: gdy w danych są zera albo wartości ujemne (logarytmu z nich nie ma, więc znikną z wykresu); gdy zakres jest wąski, np. ${fmtInt(NARROW.lo)}–${fmtInt(NARROW.hi)} sesji dziennie (oś wygląda prawie tak samo jak liniowa, a trudniej ją czytać); gdy liczy się różnica w jednostkach, a nie iloraz. Tę zasadę możesz przyłożyć do każdego wykresu.`,
    formulas: (s) => {
      const d = derive(s);
      const [a, b] = d.log.domain.map((v) => roundTo(Math.log10(v), 1));
      return [
        {
          result: { label: 'liczba dekad na osi logarytmicznej', value: roundTo(b - a, 1), text: fmtNum(b - a, 1), tag: 'slupki' },
          expr: [{ label: 'log₁₀(prawy koniec osi)', value: b, text: fmtFixed(b, 1) }, '−', { label: 'log₁₀(lewy koniec osi)', value: a, text: fmtFixed(a, 1) }],
          note: `Oś od ${axisValue(d.log.domain[0])} do ${axisValue(d.log.domain[1])} min: mieszczą się na niej wszystkie sesje dnia, od najkrótszej (${minut(d.sum.min, 2)}) do najdłuższej (${hm(d.sum.max)}).`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

/** Numer koszyka logarytmicznego, w którym leży wartość v. */
const binOf = (log: Bins, v: number): number => log.edges.findIndex((e, k) => k < log.edges.length - 1 && v >= e && v < log.edges[k + 1]);

/** Liczba sesji w koszyku pół dekady od koszyka z typową długością sesji (w lewo: −1, w prawo: +1). */
export function sideCount(log: Bins, dir: -1 | 1): number {
  const k = binOf(log, MEDIAN) + dir * Math.round(0.5 / LOG.width);
  return k >= 0 && k < log.low.length ? binTotal(log, k) : 0;
}

/** Czy zbocza są „podobne”: liczby sesji pół dekady w lewo i w prawo różnią się najwyżej półtora raza. */
export function similarSides(log: Bins): boolean {
  const a = sideCount(log, -1);
  const b = sideCount(log, 1);
  return a > 0 && b > 0 && Math.max(a, b) <= 1.5 * Math.min(a, b);
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 0.5: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria: test „przebieg domyślny” w tests/lessons/0.5.test.ts). */
export const DEFAULT_SEED_0_5 = 42;

const lesson: Lesson<State> = {
  id: '0.5',
  title: 'Co znaczy krok na osi?',
  part: 0,
  level: 'rdzeń',
  requires: ['0.4'],
  defaultSeed: DEFAULT_SEED_0_5,
  question: (s) => {
    const d = derive(s);
    return `Wczoraj było **${fmtInt(d.sum.n)}** sesji. Połowa trwała krócej niż ok. ${minuty(Math.round(d.sum.median))}, średnia to ok. ${minuty(Math.round(d.sum.mean))}, a najdłuższa — ${hm(d.sum.max)}. Na zwykłym histogramie widać jeden wysoki słupek przy zerze i długą pustkę.\n\n**Jak narysować te czasy, żeby było widać wszystkie sesje — i jak potem odczytać wartość z osi, na której kreski to ${LADDER_TEXT}?**`;
  },
  params: [
    {
      id: 'znacznik',
      label: 'Położenie znacznika',
      help: 'Jaka część szerokości osi leży na lewo od znacznika.',
      kind: 'slider',
      default: MARKER_DEFAULT,
      min: 0,
      max: 100,
      step: 1,
      format: (v) => `${fmtPct(v / 100)} szerokości osi`,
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

/** Do testów i ściągi: średnia świata (rachunek bez losowania). */
export const THEORY_MEAN = theoryMean();
