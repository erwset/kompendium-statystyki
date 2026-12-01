/**
 * Lekcja 7.1 — pułapki porównań w czasie. Sedno lekcji: test permutacyjny zakłada, że sesja „przed”
 * mogłaby równie dobrze być sesją „po” (wymienialność). Każda pułapka łamie to założenie inaczej:
 *   1. trend           — metryka i tak się poprawia z dnia na dzień,
 *   2. dzień tygodnia  — „przed” to weekend, „po” to dni robocze,
 *   3. zmiana składu   — po wdrożeniu przybywa mocnego sprzętu,
 *   4. fałszywa liczebność — 400 próbek z 8 sesji, tasowanie próbek zamiast sesji.
 * Efekt buildu jest we wszystkich pokazach ZEROWY. Każdy pokaz ma przełącznik i akcję „100 eksperymentów”:
 * z włączoną pułapką odsetek p < 0,05 wychodzi wyraźnie ponad 5% — test jest wtedy zepsuty, a nie „czasem się myli”.
 * Sceny są płaskie (kamera ortograficzna): tu liczy się odczyt.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, DemoAction, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import { runExperiments, type ExperimentSeries, type Units } from '../../stats/permutation';
import type { Rng } from '../../stats/rng';
import {
  CONFOUND_PRESETS,
  DEFAULT_BEFORE_AFTER,
  HARDWARE,
  WEEKDAY_SHORT,
  beforeAfterTruth,
  generateBeforeAfter,
  weekdayOf,
  withConfounds,
  zoneFrameMs,
  type BeforeAfterConfig,
  type ConfoundName,
} from '../../world';
import { ALPHA, BUILDS, middleRange, runTest, shownMean, shownValue, type TestResult } from './model';
import { eksperymentow, experimentBlocks, histActors, histBlocks, makeBins, niceHalf, sesji, tasowan, type HistFrame } from './scene';

/** Tyle eksperymentów w akcji i tyle tasowań w każdym (mniej niż w krokach — pokaz ma być szybki). */
export const TRAP_EXPERIMENTS = 100;
export const TRAP_EXPERIMENT_RESAMPLES = 500;
/** Tasowań w teście pokazanym na histogramie. */
export const TRAP_RESAMPLES = 5000;

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0.4, 30], target: [0, 0.4, 0], viewHeight: 14.6, viewWidth: 22.6 };

/** Obszar górnego rysunku (dane jednego porównania). */
/** y1 = 6.85: tytuł osi pionowej („czas klatki (ms)”) stoi nad jej końcem i przy 7,0 wychodził 3 px poza kadr. */
const TOP = { x0: -8.4, x1: 9.4, y0: 2.6, y1: 6.85 };
/** Histogram tasowań (dół, z lewej) i siatka eksperymentów (dół, z prawej). */
const T_HIST: HistFrame = { x0: -9.2, x1: 1.8, y0: -5.6, z: 0, maxHeight: 4.0, maxStack: 10 };
const T_GRID = { x0: 4.1, y0: -1.45, z: 0, pitch: 0.52 };

// ───────────────────────────── wspólne ─────────────────────────────

/** Stan pokazu: dane jednego porównania, test i (po kliknięciu) seria eksperymentów. */
export interface TrapBase {
  values: Float64Array;
  perGroup: number;
  test: TestResult;
  series: ExperimentSeries | null;
}

function trapBins(t: TestResult): ReturnType<typeof makeBins> {
  const r = middleRange(t.diffs, 99.8);
  return makeBins(niceHalf(Math.max(Math.abs(t.observed) * 1.2, Math.abs(r.lo), Math.abs(r.hi))), t.observed);
}

/** Dolna połowa sceny: histogram tasowań z prawdziwą różnicą i siatka 100 eksperymentów. */
function bottomActors(s: TrapBase): ActorSpec[] {
  const bins = trapBins(s.test);
  const hb = histBlocks({ diffs: s.test.diffs, count: s.test.diffs.length, bins, tail: 'two', frame: T_HIST, prefix: 't' });
  const labels: LabelItem[] = [{ key: 'tytul', pos: [T_GRID.x0 - 0.35, T_HIST.y0 + T_HIST.maxHeight + 1.45, 0], text: `${fmtInt(TRAP_EXPERIMENTS)} eksperymentów`, style: 'title', anchor: 'left', tags: ['eksperymenty'] }];
  if (s.series) {
    labels.push({
      key: 'wynik',
      pos: [T_GRID.x0 - 0.35, T_GRID.y0 - 9 * T_GRID.pitch - 0.7, 0],
      text: `p < ${fmtNum(ALPHA)}: ${fmtInt(s.series.significant)} z ${fmtInt(s.series.done)}`,
      style: 'value',
      color: 'accent',
      anchor: 'left',
      tags: ['alarm'],
    });
  }
  return [
    ...histActors(T_HIST, bins, hb.items, {
      title: 'Różnice z tasowań',
      unitText: `1 klocek = ${tasowan(hb.unit)}`,
      observed: { value: s.test.observed, label: `prawdziwa: ${fmtSigned(s.test.observed, 2)}`, mirror: true, inside: true },
    }),
    { kind: 'blocks', id: 'eksperymenty', shape: 'box', items: experimentBlocks(s.series?.pValues ?? new Float64Array(0), TRAP_EXPERIMENTS, ALPHA, T_GRID) },
    { kind: 'labels', id: 'eksperymenty-podpisy', items: labels },
  ];
}

function pFormula(t: TestResult): LiveFormula {
  return {
    result: { label: 'wartość p', value: t.pValue, text: fmtFixed(t.pValue, 4), tag: 'obserwowana' },
    expr: [
      '(',
      { label: 'liczba tasowań co najmniej tak skrajnych', value: t.extreme, text: fmtInt(t.extreme), tag: 'skrajne' },
      '+',
      '1',
      ')',
      '/',
      '(',
      { label: 'liczba tasowań', value: t.diffs.length, text: fmtInt(t.diffs.length), tag: 'tasowania' },
      '+',
      '1',
      ')',
    ],
  };
}

/** Wzór „odsetek fałszywych alarmów” (po kliknięciu akcji). */
function alarmFormula(series: ExperimentSeries, on: boolean): LiveFormula {
  const share = series.significant / Math.max(1, series.done);
  return {
    result: { label: 'odsetek fałszywych alarmów', value: share, text: fmtFixed(share, 2), tag: 'alarm' },
    expr: [
      { label: `eksperymenty z p < ${fmtNum(ALPHA)}`, value: series.significant, text: fmtInt(series.significant), tag: 'alarm' },
      '/',
      { label: 'wszystkie eksperymenty', value: series.done, text: fmtInt(series.done), tag: 'eksperymenty' },
    ],
    note: on
      ? `Efekt buildu jest zerowy, więc każdy alarm jest fałszywy. Poprawny test dawałby około ${fmtPct(ALPHA)} — tyle wynosi próg. Wynik wyraźnie wyższy znaczy, że test jest w tej sytuacji zepsuty, a nie że „czasem się myli”.`
      : `Efekt buildu jest zerowy, więc każdy alarm jest fałszywy. Bez pułapki test działa: wychodzi około ${fmtPct(ALPHA)}, z rozrzutem o kilka eksperymentów w górę lub w dół.`,
  };
}

function seriesReadouts(series: ExperimentSeries | null): Readout[] {
  if (!series) return [];
  return [
    { label: `eksperymenty z p < ${fmtNum(ALPHA)} (efekt buildu 0)`, text: `${fmtInt(series.significant)} z ${fmtInt(series.done)}`, tag: 'alarm', strong: true },
    { label: 'odsetek fałszywych alarmów', text: fmtPct(series.significant / Math.max(1, series.done)), value: series.significant / Math.max(1, series.done), tag: 'alarm' },
  ];
}

/** Akcja „100 eksperymentów” przy zerowym efekcie: nowe dane z tymi samymi ustawieniami, test, wartość p. */
function experimentsAction<S extends TrapBase>(stream: number, data: (s: S, rng: Rng) => { before: Float64Array; after: Float64Array; units?: Units }): DemoAction<S> {
  return {
    id: 'eksperymenty',
    label: `${fmtInt(TRAP_EXPERIMENTS)} eksperymentów przy zerowym efekcie`,
    *run(start, env) {
      const series = runExperiments({
        experiments: TRAP_EXPERIMENTS,
        generate: (_i, rng) => data(start, rng),
        rng: env.rng(stream),
        resamples: TRAP_EXPERIMENT_RESAMPLES,
        alpha: ALPHA,
        chunkSize: 5,
      });
      let step = series.next();
      while (!step.done) {
        yield { ...start, series: step.value };
        step = series.next();
      }
      return { ...start, series: step.value };
    },
    progress: (s) => (s.series ? s.series.done / s.series.total : 0),
  };
}

/** Oś wartości górnego rysunku: okrągłe granice. */
function niceDomain(values: ArrayLike<number>, step: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    lo = Math.min(lo, values[i]);
    hi = Math.max(hi, values[i]);
  }
  return [Math.floor((lo - 0.2) / step) * step, Math.ceil((hi + 0.2) / step) * step];
}

// ───────────────────────────── 1–3: trend, dzień tygodnia, skład ─────────────────────────────

export interface ConfoundState extends TrapBase {
  name: Exclude<ConfoundName, 'manySamples'>;
  on: boolean;
  config: Partial<BeforeAfterConfig>;
  day: Int16Array;
  weekday: Uint8Array;
  hardware: Uint8Array;
}

/** Ustawienia świata w pokazie: efekt buildu zero, przełącznik włącza psucie danych. */
export function confoundConfig(name: ConfoundName, on: boolean): Partial<BeforeAfterConfig> {
  return withConfounds({ buildEffectMs: 0 }, { [name]: on });
}

/** Strumienie pokazów (dane, tasowania, eksperymenty = +0, +1, +2). Dobrane tak, żeby przy ziarnie domyślnym lekcji
 * jedno pokazane porównanie wyglądało jak w kuszącej myśli (z pułapką p < 0,05, bez niej — nie); dowodem jest seria eksperymentów. */
const STREAMS: Record<ConfoundName, number> = { trend: 380, weekday: 470, mix: 410, manySamples: 330 };

function initConfound(name: ConfoundState['name'], on: boolean, rng: (k: number) => Rng): ConfoundState {
  const config = confoundConfig(name, on);
  const d = generateBeforeAfter(config, rng(STREAMS[name]));
  const test = runTest(d.frameMs, d.perGroup, 'mean', rng(STREAMS[name] + 1), TRAP_RESAMPLES);
  return { name, on, config, values: d.frameMs, perGroup: d.perGroup, day: d.day, weekday: d.weekday, hardware: d.hardware, test, series: null };
}

/** Rysunek „sesje w czasie”: kropka = sesja w swoim dniu; linia wdrożenia, średnie grup, (trend) i weekendy. */
function timeActors(s: ConfoundState): ActorSpec[] {
  let dLo = Infinity;
  let dHi = -Infinity;
  for (let i = 0; i < s.day.length; i++) {
    dLo = Math.min(dLo, s.day[i]);
    dHi = Math.max(dHi, s.day[i]);
  }
  const x = linearScale([dLo - 0.5, dHi + 0.5], [TOP.x0, TOP.x1]);
  const vDomain = niceDomain(s.values, 4);
  const y = linearScale(vDomain, [TOP.y0, TOP.y1]);
  const dayWidth = x(1) - x(0);
  const dots: BlockItem[] = [];
  for (let i = 0; i < s.values.length; i++) {
    const jitter = ((((i + 1) * 0.6180339887) % 1) - 0.5) * 0.7 * dayWidth;
    const g = i < s.perGroup ? 0 : 1;
    dots.push({
      key: `d${i}`,
      pos: [x(s.day[i]) + jitter, y(s.values[i]), 0.1],
      size: 0.24,
      color: g === 0 ? 'blue' : 'orange',
      tags: [g === 0 ? 'grupa-przed' : 'grupa-po'],
      info: `sesja ${fmtInt(i + 1)} (${g === 0 ? 'przed' : 'po'}), dzień ${fmtSigned(s.day[i], 0)} (${WEEKDAY_SHORT[s.weekday[i]]}): ${fmtFixed(s.values[i], 1)} ms`,
    });
  }
  const planes: ActorSpec[] = [];
  const cfg = { ...DEFAULT_BEFORE_AFTER, ...s.config };
  for (let d = dLo; d <= dHi; d++) {
    const wd = weekdayOf(d, cfg.deployWeekday);
    if (wd >= 5 && cfg.weekendLoadMs !== 0) {
      planes.push({ kind: 'plane', id: `weekend-${d}`, center: [x(d), (TOP.y0 + TOP.y1) / 2, -0.3], size: [dayWidth * 0.96, TOP.y1 - TOP.y0], normal: 'z', color: 'neutral', opacity: 0.18, tags: ['weekend'] });
    }
  }
  const before = shownMean(s.values.subarray(0, s.perGroup)).mean;
  const after = shownMean(s.values.subarray(s.perGroup)).mean;
  let bLo = Infinity;
  let bHi = -Infinity;
  let aLo = Infinity;
  let aHi = -Infinity;
  for (let i = 0; i < s.day.length; i++) {
    if (i < s.perGroup) {
      bLo = Math.min(bLo, s.day[i]);
      bHi = Math.max(bHi, s.day[i]);
    } else {
      aLo = Math.min(aLo, s.day[i]);
      aHi = Math.max(aHi, s.day[i]);
    }
  }
  const lines: LineSeries[] = [
    { key: 'wdrozenie', points: [[x(-0.5), TOP.y0, 0.2], [x(-0.5), TOP.y1 + 0.2, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['wdrozenie'] },
    { key: 'srednia-przed', points: [[x(bLo) - dayWidth * 0.45, y(before), 0.3], [x(bHi) + dayWidth * 0.45, y(before), 0.3]], color: 'blue', width: 3.5, tags: ['grupa-przed'] },
    { key: 'srednia-po', points: [[x(aLo) - dayWidth * 0.45, y(after), 0.3], [x(aHi) + dayWidth * 0.45, y(after), 0.3]], color: 'orange', width: 3.5, tags: ['grupa-po'] },
  ];
  if (cfg.trendMsPerDay !== 0) {
    const hwMean = HARDWARE.reduce((sum, h, k) => sum + cfg.hardwareShares[k] * zoneFrameMs(cfg.zone, h.index), 0) / cfg.hardwareShares.reduce((a, b) => a + b, 0);
    lines.push({
      key: 'trend',
      points: [
        [x(dLo - 0.5), y(hwMean + cfg.trendMsPerDay * (dLo - 0.5)), 0.25],
        [x(dHi + 0.5), y(hwMean + cfg.trendMsPerDay * (dHi + 0.5)), 0.25],
      ],
      color: 'ink',
      width: 1.5,
      dashed: true,
      tags: ['trend'],
    });
  }
  const ticks = [];
  for (let d = dLo; d <= dHi; d++) ticks.push({ t: (x(d) - TOP.x0) / (TOP.x1 - TOP.x0), label: WEEKDAY_SHORT[weekdayOf(d, cfg.deployWeekday)] });
  return [
    ...planes,
    { kind: 'axis', id: 'os-dni', from: [TOP.x0, TOP.y0, 0], to: [TOP.x1, TOP.y0, 0], ticks, title: 'dzień sesji (przerywana pionowa: wdrożenie)' },
    { kind: 'axis', id: 'os-czasu', from: [TOP.x0, TOP.y0, 0], to: [TOP.x0, TOP.y1, 0], ticks: axisTicks(vDomain, 3, (v) => fmtNum(v)), title: 'czas klatki (ms)', tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'sesje', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'labels', id: 'gora-podpisy', items: [{ key: 'wdrozenie', pos: [x(-0.5) + 0.15, TOP.y1 + 0.2, 0.2], text: `wdrożenie ${BUILDS[1]}`, style: 'muted', anchor: 'left', tags: ['wdrozenie'] }] },
  ];
}

const CLASS_ALPHA = [1, 0.62, 0.32];

/** Rysunek „skład sprzętu”: dwa paski 100% podzielone na klasy (przed / po). */
function mixActors(s: ConfoundState): ActorSpec[] {
  const x0 = -6.0;
  const x1 = TOP.x1;
  const rows: Array<{ g: 0 | 1; y: number }> = [
    { g: 0, y: 6.15 },
    { g: 1, y: 4.35 },
  ];
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (const { g, y } of rows) {
    const counts = [0, 0, 0];
    const from = g === 0 ? 0 : s.perGroup;
    const to = g === 0 ? s.perGroup : s.values.length;
    for (let i = from; i < to; i++) counts[s.hardware[i]] += 1;
    const n = to - from;
    let cursor = x0;
    counts.forEach((c, k) => {
      if (c === 0) return;
      const w = ((x1 - x0) * c) / n;
      blocks.push({
        key: `p${g}-${k}`,
        pos: [cursor + w / 2, y, 0],
        size: [w - 0.06, 1.1, 0.2],
        color: g === 0 ? 'blue' : 'orange',
        opacity: CLASS_ALPHA[k],
        tags: [g === 0 ? 'grupa-przed' : 'grupa-po', `sprzet-${k}`],
        info: `${g === 0 ? 'przed' : 'po'}: sprzęt ${HARDWARE[k].name} — ${sesji(c)} z ${fmtInt(n)} (${fmtPct(c / n)})`,
      });
      if (w > 2.4) labels.push({ key: `p${g}-${k}`, pos: [cursor + 0.15, y + 0.85, 0.2], text: `${HARDWARE[k].name}: ${fmtInt(c)}`, style: 'normal', anchor: 'left', tags: [`sprzet-${k}`] });
      cursor += w;
    });
    labels.push({ key: `rzad-${g}`, pos: [x0 - 0.3, y, 0], text: g === 0 ? 'przed' : 'po', style: 'title', color: g === 0 ? 'blue' : 'orange', anchor: 'right', tags: [g === 0 ? 'grupa-przed' : 'grupa-po'] });
  }
  return [
    { kind: 'blocks', id: 'sklad', shape: 'box', items: blocks },
    { kind: 'axis', id: 'os-udzialu', from: [x0, TOP.y0 + 0.6, 0], to: [x1, TOP.y0 + 0.6, 0], ticks: axisTicks([0, 1], 5, (v) => fmtPct(v)), title: 'udział sesji według sprzętu (pełniejszy kolor: słabszy sprzęt)' },
    { kind: 'labels', id: 'gora-podpisy', items: labels },
  ];
}

/** Średni czas klatki w każdej klasie sprzętu, osobno przed i po — z danych. */
export function classMeans(s: Pick<ConfoundState, 'values' | 'perGroup' | 'hardware'>): Array<{ before: number | null; after: number | null; nBefore: number; nAfter: number }> {
  return [0, 1, 2].map((k) => {
    const b: number[] = [];
    const a: number[] = [];
    for (let i = 0; i < s.values.length; i++) if (s.hardware[i] === k) (i < s.perGroup ? b : a).push(s.values[i]);
    return { before: b.length ? mean(b) : null, after: a.length ? mean(a) : null, nBefore: b.length, nAfter: a.length };
  });
}

function confoundDemo(name: ConfoundState['name'], toggle: { label: string; help: string }, intro: string, part: 'trend' | 'weekday' | 'mix'): Demo<ConfoundState> {
  return {
    params: [{ id: 'on', label: toggle.label, kind: 'toggle', default: true, help: toggle.help }],
    intro,
    init: (env) => initConfound(name, env.params.on !== false, (k) => env.rng(k)),
    view(s): SceneSpec {
      const top = name === 'mix' ? mixActors(s) : timeActors(s);
      const what = name === 'trend' ? 'trend' : name === 'weekday' ? 'dobór dni' : 'zmiana składu';
      return {
        camera: FLAT,
        actors: [...top, ...bottomActors(s)],
        caption: `Efekt buildu: ${fmtInt(0)} ms. Pułapka (${what}) ${s.on ? 'włączona' : 'wyłączona'}. Na dole: histogram tasowań z prawdziwą różnicą i ${eksperymentow(TRAP_EXPERIMENTS)} (fioletowe: p < ${fmtNum(ALPHA)}).`,
      };
    },
    readouts(s): Readout[] {
      const truth = beforeAfterTruth(s.config);
      const partValue = truth.parts[part];
      const out: Readout[] = [
        { label: 'różnica średnich, po − przed (ms)', text: fmtFixed(s.test.observed, 2), value: s.test.observed, tag: 'obserwowana', strong: true },
        { label: 'wartość p', text: fmtFixed(s.test.pValue, 4), value: s.test.pValue, tag: 'obserwowana', strong: true },
        { label: 'prawdziwy efekt buildu (ms)', text: fmtFixed(truth.parts.build, 1), value: truth.parts.build },
        { label: `oczekiwana różnica z samego ${part === 'trend' ? 'trendu' : part === 'weekday' ? 'doboru dni' : 'składu sprzętu'} (ms, z ustawień świata)`, text: fmtFixed(partValue, 2), value: partValue },
      ];
      if (name === 'mix') {
        classMeans(s).forEach((c, k) => {
          out.push({
            label: `sprzęt ${HARDWARE[k].name}: średnia przed / po (ms)`,
            text: `${c.before === null ? '—' : fmtFixed(c.before, 1)} / ${c.after === null ? '—' : fmtFixed(c.after, 1)} (sesji: ${fmtInt(c.nBefore)} / ${fmtInt(c.nAfter)})`,
            tag: `sprzet-${k}`,
          });
        });
      }
      return [...out, ...seriesReadouts(s.series)];
    },
    formulas(s): LiveFormula[] {
      const out = [pFormula(s.test)];
      if (s.series && s.series.done > 0) out.push(alarmFormula(s.series, s.on));
      return out;
    },
    actions: [
      experimentsAction<ConfoundState>(STREAMS[name] + 2, (s, rng) => {
        const d = generateBeforeAfter(s.config, rng);
        return { before: d.frameMs.subarray(0, d.perGroup), after: d.frameMs.subarray(d.perGroup) };
      }),
    ],
  };
}

// ───────────────────────────── 4. fałszywa liczebność ─────────────────────────────

export type ShuffleUnit = 'probki' | 'sesje';

export interface SamplesState extends TrapBase {
  unit: ShuffleUnit;
  /** Próbki: sesja po sesji (próbki sesji i to pozycje i × m … (i + 1) × m − 1). */
  samples: Float64Array;
  samplesPerSession: number;
  sessionsPerGroup: number;
}

const MANY = CONFOUND_PRESETS.manySamples;
export const SAMPLE_CONFIG: Partial<BeforeAfterConfig> = confoundConfig('manySamples', true);

/** Numery sesji dla każdej próbki — osobno „przed” i „po” (do tasowania całych sesji). */
export function sampleUnits(sessionsPerGroup: number, m: number): Units {
  const before = new Int32Array(sessionsPerGroup * m);
  const after = new Int32Array(sessionsPerGroup * m);
  for (let i = 0; i < before.length; i++) before[i] = Math.floor(i / m);
  for (let i = 0; i < after.length; i++) after[i] = sessionsPerGroup + Math.floor(i / m);
  return { before, after };
}

function samplesData(rng: Rng): { samples: Float64Array; m: number; per: number } {
  const d = generateBeforeAfter(SAMPLE_CONFIG, rng);
  return { samples: d.samples, m: d.samplesPerSession, per: d.perGroup };
}

const samplesDemo: Demo<SamplesState> = {
  params: [
    {
      id: 'unit',
      label: 'Co tasujemy',
      kind: 'choice',
      default: 'probki',
      options: [
        { value: 'probki', label: 'pojedyncze próbki' },
        { value: 'sesje', label: 'całe sesje' },
      ],
      help: 'Próbki: każda próbka osobno dostaje losową etykietę. Sesje: wszystkie próbki jednej sesji idą razem.',
    },
  ],
  intro: `${fmtInt((MANY.sessionsPerGroup ?? 0) * 2 * (MANY.samplesPerSession ?? 0))} próbek czasu klatki z ${sesji((MANY.sessionsPerGroup ?? 0) * 2)}: ${fmtInt(MANY.sessionsPerGroup ?? 0)} przed i ${fmtInt(MANY.sessionsPerGroup ?? 0)} po wdrożeniu, po ${fmtInt(MANY.samplesPerSession ?? 0)} próbek z każdej. Efekt buildu jest zerowy. Przełącz, co tasujemy.`,
  init(env) {
    const unit: ShuffleUnit = env.params.unit === 'sesje' ? 'sesje' : 'probki';
    const d = samplesData(env.rng(STREAMS.manySamples));
    const half = d.per * d.m;
    const test = runTest(d.samples, half, 'mean', env.rng(STREAMS.manySamples + 1), TRAP_RESAMPLES, unit === 'sesje' ? sampleUnits(d.per, d.m) : undefined);
    return { unit, values: d.samples, perGroup: half, samples: d.samples, samplesPerSession: d.m, sessionsPerGroup: d.per, test, series: null };
  },
  view(s): SceneSpec {
    const vDomain = niceDomain(s.samples, 5);
    const y = linearScale(vDomain, [TOP.y0, TOP.y1]);
    const sessions = s.sessionsPerGroup * 2;
    const colX = (k: number): number => (k < s.sessionsPerGroup ? -6.4 + k * 1.7 : 1.4 + (k - s.sessionsPerGroup) * 1.7);
    const dots: BlockItem[] = [];
    const lines: LineSeries[] = [];
    for (let k = 0; k < sessions; k++) {
      const g = k < s.sessionsPerGroup ? 0 : 1;
      let sum = 0;
      for (let j = 0; j < s.samplesPerSession; j++) {
        const v = s.samples[k * s.samplesPerSession + j];
        sum += v;
        const jitter = ((((j + 1) * 0.6180339887) % 1) - 0.5) * 1.0;
        dots.push({
          key: `p${k}-${j}`,
          pos: [colX(k) + jitter, y(v), 0.1],
          size: 0.14,
          color: g === 0 ? 'blue' : 'orange',
          opacity: 0.85,
          tags: [g === 0 ? 'grupa-przed' : 'grupa-po', `sesja-${k}`],
          info: `sesja ${fmtInt(k + 1)} (${g === 0 ? 'przed' : 'po'}), próbka ${fmtInt(j + 1)}: ${fmtFixed(v, 1)} ms`,
        });
      }
      const m = sum / s.samplesPerSession;
      lines.push({ key: `srednia-${k}`, points: [[colX(k) - 0.7, y(m), 0.3], [colX(k) + 0.7, y(m), 0.3]], color: 'ink', width: 3, tags: [`sesja-${k}`] });
    }
    const labels: LabelItem[] = [];
    for (let k = 0; k < sessions; k++) labels.push({ key: `s${k}`, pos: [colX(k), TOP.y0 - 0.35, 0], text: fmtInt(k + 1), style: 'muted', anchor: 'top', tags: [`sesja-${k}`] });
    const midB = (colX(0) + colX(s.sessionsPerGroup - 1)) / 2;
    const midA = (colX(s.sessionsPerGroup) + colX(sessions - 1)) / 2;
    labels.push(
      { key: 'przed', pos: [midB, TOP.y0 - 1.05, 0], text: `przed: ${sesji(s.sessionsPerGroup)} × ${fmtInt(s.samplesPerSession)} próbek`, style: 'title', color: 'blue', anchor: 'top', tags: ['grupa-przed'] },
      { key: 'po', pos: [midA, TOP.y0 - 1.05, 0], text: `po: ${sesji(s.sessionsPerGroup)} × ${fmtInt(s.samplesPerSession)} próbek`, style: 'title', color: 'orange', anchor: 'top', tags: ['grupa-po'] },
    );
    return {
      camera: FLAT,
      actors: [
        { kind: 'axis', id: 'os-czasu', from: [TOP.x0, TOP.y0, 0], to: [TOP.x0, TOP.y1, 0], ticks: axisTicks(vDomain, 3, (v) => fmtNum(v)), title: 'czas klatki (ms)', tickDir: [-1, 0, 0] },
        { kind: 'blocks', id: 'probki', shape: 'sphere', items: dots },
        { kind: 'lines', id: 'linie', series: lines },
        { kind: 'labels', id: 'gora-podpisy', items: labels },
        ...bottomActors(s),
      ],
      caption: `Kolumna = sesja, kropki = jej próbki, gruba pozioma kreska = średnia sesji. Tasujemy ${s.unit === 'sesje' ? 'całe sesje' : 'pojedyncze próbki'}. Na dole: histogram tasowań i ${eksperymentow(TRAP_EXPERIMENTS)} (fioletowe: p < ${fmtNum(ALPHA)}).`,
    };
  },
  readouts(s): Readout[] {
    const truth = beforeAfterTruth(SAMPLE_CONFIG);
    const eff = truth.samples!.effectiveSamplesPerGroup;
    return [
      { label: 'różnica średnich, po − przed (ms)', text: fmtFixed(s.test.observed, 2), value: s.test.observed, tag: 'obserwowana', strong: true },
      { label: `wartość p (tasujemy ${s.unit === 'sesje' ? 'sesje' : 'próbki'})`, text: fmtFixed(s.test.pValue, 4), value: s.test.pValue, tag: 'obserwowana', strong: true },
      { label: 'próbek w grupie / sesji w grupie', text: `${fmtInt(s.perGroup)} / ${fmtInt(s.sessionsPerGroup)}` },
      { label: 'ile niezależnych obserwacji naprawdę niosą próbki jednej grupy (z ustawień świata)', text: `około ${fmtNum(eff, 1)}`, value: shownValue(eff, 1) },
      ...seriesReadouts(s.series),
    ];
  },
  formulas(s): LiveFormula[] {
    const out = [pFormula(s.test)];
    if (s.series && s.series.done > 0) out.push(alarmFormula(s.series, s.unit === 'probki'));
    return out;
  },
  actions: [
    experimentsAction<SamplesState>(STREAMS.manySamples + 2, (s, rng) => {
      const d = samplesData(rng);
      const half = d.per * d.m;
      return { before: d.samples.subarray(0, half), after: d.samples.subarray(half), units: s.unit === 'sesje' ? sampleUnits(d.per, d.m) : undefined };
    }),
  ],
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const TREND = CONFOUND_PRESETS.trend.trendMsPerDay ?? 0;
const TREND_TRUTH = beforeAfterTruth(confoundConfig('trend', true));
/** O ile dni średni dzień „po” leży później niż średni dzień „przed” (przy pełnych tygodniach). */
const DAYS_APART = TREND_TRUTH.parts.trend / TREND;
const WEEKEND = CONFOUND_PRESETS.weekday.weekendLoadMs ?? 0;
const WEEKDAY_TRUTH = beforeAfterTruth(confoundConfig('weekday', true));
const MIX_AFTER = CONFOUND_PRESETS.mix.hardwareSharesAfter ?? DEFAULT_BEFORE_AFTER.hardwareShares;
const MIX_TRUTH = beforeAfterTruth(confoundConfig('mix', true));
const SHARES = DEFAULT_BEFORE_AFTER.hardwareShares;
const PER_SAMPLES = MANY.sessionsPerGroup ?? 0;
const M_SAMPLES = MANY.samplesPerSession ?? 0;
/** Liczba wszystkich podziałów 8 sesji na 4 i 4. */
const SPLITS = (() => {
  let c = 1;
  for (let i = 1; i <= PER_SAMPLES; i++) c = (c * (PER_SAMPLES + i)) / i;
  return Math.round(c);
})();

const sharesText = (s: readonly number[]): string => s.map((v) => fmtInt(v * 100)).join(' / ');

const pokaz = (on: string, off: string): string =>
  `Kliknij „${fmtInt(TRAP_EXPERIMENTS)} eksperymentów przy zerowym efekcie”. ${on} Potem ${off} i powtórz: wraca mniej więcej ${fmtInt(ALPHA * TRAP_EXPERIMENTS)} na ${fmtInt(TRAP_EXPERIMENTS)}, czyli tyle, ile obiecuje próg ${fmtNum(ALPHA)}. To dowód, że test jest wtedy zepsuty, a nie że „czasem się myli”.`;

export const traps: Trap[] = [
  {
    id: 'trend',
    title: 'Trend: metryka i tak się poprawiała',
    claim: `„Tydzień przed wdrożeniem kontra tydzień po: wartość p poniżej ${fmtNum(ALPHA)}. Build ${BUILDS[1]} przyspieszył Arenę.”`,
    body: `W tym pokazie build nic nie robi: efekt ustawiony w świecie to ${fmtInt(0)} ms. Za to czas klatki i tak spada o ${fmtNum(Math.abs(TREND))} ms dziennie — na przykład dlatego, że zespół stopniowo odchudza zasoby. Średni dzień „po” leży ${fmtInt(DAYS_APART)} dni później niż średni dzień „przed”, więc sam trend daje różnicę ${fmtNum(TREND)} × ${fmtInt(DAYS_APART)} = ${fmtNum(TREND_TRUTH.parts.trend)} ms.\n\nTest permutacyjny tego nie widzi, bo odpowiada na inne pytanie: czy etykiety „przed” i „po” dałoby się zamienić bez śladu. To założenie nazywa się [[wymienialność]] (exchangeability): sesja „przed” mogłaby równie dobrze być sesją „po”. Czas je łamie. Sesja sprzed tygodnia nie jest wymienna z dzisiejszą, skoro wszystko i tak się poprawia. Test poprawnie mówi „etykiety coś znaczą”, a analityk błędnie czyta „build coś zmienił”.`,
    watch: `Na górze kropka to sesja w dniu, w którym się odbyła. Pionowa przerywana linia to wdrożenie, ukośna — trend, poziome kreski — średnie grup. Na dole po lewej: gdzie prawdziwa różnica wypada na tle histogramu tasowań. Jedno porównanie bywa różne, więc rozstrzyga seria. ${pokaz('Przy włączonym trendzie p poniżej progu wychodzi w kilkudziesięciu eksperymentach na sto, choć efekt buildu jest zerowy.', 'wyłącz trend')}`,
    demo: confoundDemo(
      'trend',
      { label: 'Metryka i tak się poprawia (trend)', help: `Czas klatki spada o ${fmtNum(Math.abs(TREND))} ms każdego dnia, niezależnie od buildu.` },
      `Tydzień przed i tydzień po wdrożeniu, ${fmtInt(DEFAULT_BEFORE_AFTER.sessionsPerGroup)} sesji w każdej grupie, efekt buildu ${fmtInt(0)} ms. Przełącznik włącza trend: ${fmtSigned(TREND, 2)} ms dziennie.`,
      'trend',
    ),
    fix: { lessonId: '11.7', text: 'przerwany szereg czasowy: przedłuż trend z okresu „przed” i porównaj „po” z tym przedłużeniem, a nie z samą średnią' },
  },
  {
    id: 'dzien-tygodnia',
    title: 'Dzień tygodnia: weekend kontra dni robocze',
    claim: `„Wdrożyliśmy w poniedziałek. Weekend przed wdrożeniem kontra dni robocze po nim: Arena chodzi szybciej, wartość p poniżej ${fmtNum(ALPHA)}.”`,
    body: `Build znowu nic nie robi. Ale w weekend w Arenie jest tłok i klatka rysuje się średnio o ${fmtNum(WEEKEND)} ms dłużej. Grupa „przed” to same soboty i niedziele, grupa „po” — same dni robocze. Różnica między grupami to w całości różnica weekend kontra dni robocze: ${fmtNum(WEEKDAY_TRUTH.parts.weekday)} ms.\n\nDzień tygodnia jest tu [[zmienna zakłócająca|zmienną zakłócającą]] (confounder): wpływa na czas klatki i jednocześnie decyduje, do której grupy trafia sesja. Sesja z soboty nie jest wymienna z sesją z wtorku, więc tasowanie etykiet porównuje z niewłaściwym światem.`,
    watch: `Szare pasy na górze to weekend. Przy włączonym przełączniku wszystkie niebieskie kropki stoją w pasach, a pomarańczowe poza nimi. ${pokaz(`Odsetek p poniżej progu wychodzi wyraźnie ponad ${fmtPct(ALPHA)}.`, 'wyłącz przełącznik (pełne tygodnie po obu stronach)')}`,
    demo: confoundDemo(
      'weekday',
      { label: '„Przed” to weekend, „po” to dni robocze', help: `Wyłączone: pełny tydzień przed i pełny tydzień po. W weekend klatka jest dłuższa o ${fmtNum(WEEKEND)} ms.` },
      `Efekt buildu ${fmtInt(0)} ms. W weekend klatka jest dłuższa o ${fmtNum(WEEKEND)} ms. Przełącznik decyduje, z jakich dni pochodzą grupy.`,
      'weekday',
    ),
    fix: { lessonId: '11.15', text: 'jak wdrażać, żeby dało się wnioskować: porównuj pełne tygodnie, okna ustalaj przed spojrzeniem w dane' },
  },
  {
    id: 'sklad',
    title: 'Zmiana składu: przybyło mocnego sprzętu',
    claim: `„Po wdrożeniu średni czas klatki spadł, wartość p poniżej ${fmtNum(ALPHA)}. Build działa.”`,
    body: `Build nic nie robi, ale po wdrożeniu zmieniła się publiczność: udziały sprzętu słaby / średni / mocny przeszły z ${sharesText(SHARES)}% na ${sharesText(MIX_AFTER)}%. W Arenie słaby sprzęt rysuje klatkę w ${fmtNum(zoneFrameMs('arena', 0), 1)} ms, mocny w ${fmtNum(zoneFrameMs('arena', 2), 1)} ms. Więcej mocnego sprzętu obniża średnią o ${fmtNum(Math.abs(MIX_TRUTH.parts.mix), 2)} ms, choć w każdej klasie z osobna nic się nie zmieniło.\n\nSkład sprzętu to [[zmienna zakłócająca]] (confounder) w czystej postaci. Test permutacyjny porównuje całe grupy i nie wie, że w grupie „po” jest inna mieszanka.`,
    watch: `Paski na górze pokazują skład grup: pełniejszy kolor to słabszy sprzęt. W odczytach są średnie w każdej klasie sprzętu. W klasie bywa tylko kilka sesji (a czasem żadnej — wtedy kreska), więc przed i po różnią się w niej trochę losowo, w obie strony. Prawdziwa zmiana w każdej klasie wynosi ${fmtInt(0)} ms; całą oczekiwaną różnicę (${fmtNum(MIX_TRUTH.parts.mix, 2)} ms) daje inna mieszanka sprzętu. ${pokaz(`Przy zmianie składu p poniżej progu wychodzi wyraźnie częściej niż ${fmtInt(ALPHA * 100)} razy na ${fmtInt(100)}.`, 'wyłącz zmianę składu')}`,
    demo: confoundDemo(
      'mix',
      { label: 'Po wdrożeniu przybywa mocnego sprzętu', help: `Udziały słaby / średni / mocny w grupie „po”: ${sharesText(MIX_AFTER)}% zamiast ${sharesText(SHARES)}%.` },
      `Efekt buildu ${fmtInt(0)} ms. Przełącznik zmienia skład sprzętu w grupie „po”.`,
      'mix',
    ),
    fix: { lessonId: '11.11', text: 'wyrównywanie składu: porównuj w obrębie klas sprzętu albo przelicz „po” na skład z „przed”' },
  },
  {
    id: 'liczebnosc',
    title: 'Fałszywa liczebność: próbki zamiast sesji',
    claim: `„Mam ${fmtInt(2 * PER_SAMPLES * M_SAMPLES)} [[próbka|próbek]] czasu klatki, po ${fmtInt(PER_SAMPLES * M_SAMPLES)} przed i po. Tasowanie dało wartość p prawie zero — wynik pewny.”`,
    body: `Jedna [[próbka]] (pomiar, measurement) to jeden zapisany czas klatki. ${fmtInt(2 * PER_SAMPLES * M_SAMPLES)} próbek pochodzi z ${sesji(2 * PER_SAMPLES)}: ${fmtInt(PER_SAMPLES)} przed i ${fmtInt(PER_SAMPLES)} po, po ${fmtInt(M_SAMPLES)} próbek z każdej. Próbki z jednej sesji są do siebie podobne — ten sam sprzęt, ta sama chwila, ten sam użytkownik. ${fmtInt(M_SAMPLES)} próbek z sesji mówi niewiele więcej niż jej średnia.\n\nTasowanie próbek udaje, że każda próbka mogła trafić do „przed” albo „po” osobno. A przydzielano całe sesje: o grupie decydowało to, kiedy sesja się odbyła. Tasowanie próbek rozbija sesje i daje histogram dużo za wąski, więc różnica między kilkoma sesjami wygląda na pewną. Tasowanie całych sesji jest uczciwe — i pokazuje, że z ${sesji(2 * PER_SAMPLES)} da się wyczytać niewiele: podziałów na ${fmtInt(PER_SAMPLES)} i ${fmtInt(PER_SAMPLES)} jest tylko ${fmtInt(SPLITS)}.\n\nZasada: tasuj to, co było naprawdę niezależne i co naprawdę przydzielono do grup — sesje, użytkowników, dni — nie pojedyncze próbki.`,
    watch: `Na górze kolumna to jedna sesja: kropki jej próbek trzymają się razem. Przełącz „Co tasujemy”. Próbki: histogram wąski, prawdziwa różnica zwykle daleko poza nim. Sesje: histogram szeroki i schodkowy (tylko ${fmtInt(SPLITS)} różnych podziałów), różnica wraca bliżej środka. Jedno porównanie bywa różne — rozstrzyga seria. Kliknij „${fmtInt(TRAP_EXPERIMENTS)} eksperymentów przy zerowym efekcie” dla obu ustawień: przy tasowaniu próbek p poniżej ${fmtNum(ALPHA)} wychodzi w większości eksperymentów, przy tasowaniu sesji — około ${fmtInt(ALPHA * TRAP_EXPERIMENTS)} na ${fmtInt(TRAP_EXPERIMENTS)} albo mniej. Tasowanie próbek nie „czasem się myli” — jest zepsute.`,
    demo: samplesDemo,
    fix: { lessonId: '6.9', text: 'dane zależne: losowanie i tasowanie po sesjach, a nie po pojedynczych próbkach' },
  },
];
