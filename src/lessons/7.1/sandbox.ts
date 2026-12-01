/**
 * Lekcja 7.1 — piaskownica: prawdziwy efekt, liczba sesji na grupę, rozrzut, kształt rozkładu, miara,
 * liczba tasowań. Akcja „100 eksperymentów” powtarza całe porównanie na nowych danych i pokazuje, jak często
 * test daje p < 0,05: przy zerowym efekcie to fałszywe alarmy (ok. 5 na 100), przy niezerowym — moc.
 *
 * Wszystkie sesje są tu na średnim sprzęcie (hardwareShares [0, 1, 0]), więc cały rozrzut między sesjami
 * ustawia suwak „rozrzut” (w krokach rozrzut bierze się też z mieszanki sprzętu).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { BeforeAfterConfig } from '../../world';
import { DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter } from '../../world';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { runExperiments, type ExperimentSeries, type Statistic } from '../../stats/permutation';
import { ALPHA, BUILDS, MEASURES, PER_GROUP, isMeasure, middleRange, pick, runTest, shownMeasure, shownValue, trueLabels, type Measure, type TestResult } from './model';
import {
  CAM_MAIN,
  FRONT,
  MEASURE_TEXT,
  diffX,
  eksperymentow,
  experimentBlocks,
  frontFrameActors,
  frontMarks,
  histActors,
  histBlocks,
  makeBins,
  minus,
  niceHalf,
  sessionBlocks,
  tasowan,
  valueDomain,
  type FrontOptions,
  type HistFrame,
} from './scene';

/** Liczba eksperymentów w akcji. */
export const EXPERIMENTS = 100;
/** Tasowań w każdym eksperymencie (mniej niż w krokach — eksperymentów jest sto). */
export const EXPERIMENT_RESAMPLES = 1000;
/** Strumienie piaskownicy. */
const STREAM_SB_DATA = 101;
const STREAM_SB_SHUFFLE = 102;
const STREAM_SB_EXPERIMENTS = 103;
/** Efekt buildu z opisu świata (−1,8 ms) — wartość domyślna suwaka. */
const DEFAULT_EFFECT = DEFAULT_BEFORE_AFTER.buildEffectMs;
/** Rozrzut domyślny: tyle, ile w krokach daje mieszanka sprzętu razem z szumem sesji (zaokrąglone do kroku suwaka). */
export const DEFAULT_SPREAD = Math.round(beforeAfterTruth({}).sdBefore * 2) / 2;
/** Jeden rodzaj sprzętu: cały rozrzut ustawia suwak. */
const ONE_CLASS: [number, number, number] = [0, 1, 0];

export interface SandboxState {
  effect: number;
  perGroup: number;
  spread: number;
  shape: 'bell' | 'longTail';
  measure: Measure;
  resamples: number;
  values: Float64Array;
  test: TestResult;
  series: ExperimentSeries | null;
}

export function sandboxConfig(s: Pick<SandboxState, 'effect' | 'perGroup' | 'spread' | 'shape'>): Partial<BeforeAfterConfig> {
  return { sessionsPerGroup: s.perGroup, buildEffectMs: s.effect, sessionSdMs: s.spread, shape: s.shape, hardwareShares: ONE_CLASS };
}

/** Pokazana różnica: miara „po” − miara „przed”, obie z dwoma miejscami — ta sama liczba w odczycie, wzorze i podpisie. */
function shownSandboxDiff(s: Pick<SandboxState, 'values' | 'perGroup' | 'measure'>): number {
  const labels = trueLabels(s.values.length, s.perGroup);
  return shownValue(shownMeasure(pick(s.values, labels, 1), s.measure) - shownMeasure(pick(s.values, labels, 0), s.measure), 2);
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Histogram z tyłu po lewej, siatka eksperymentów po prawej. */
const SB_HIST: HistFrame = { x0: -8.2, x1: 3.0, y0: 8.0, z: -3, maxHeight: 6.0, maxStack: 12 };
const GRID = { x0: 4.5, y0: 13.4, z: -3, pitch: 0.6 };
/** Tablica z przodu trochę węższa niż w krokach: przy 95. percentylu obie kreski stoją przy prawym końcu osi i podpis „po” nie mieścił się w kadrze. */
const SB_FRONT = { ...FRONT, x1: 9.2 };

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'effect', label: 'Prawdziwy efekt buildu (ms)', kind: 'slider', default: DEFAULT_EFFECT, min: -4, max: 2, step: 0.2, format: (v) => `${fmtSigned(v, 1)} ms`, help: 'Ile milisekund build naprawdę dodaje do czasu klatki każdej sesji „po”. Ujemny = przyspiesza, 0 = nic nie zmienia.' },
    { id: 'perGroup', label: 'Liczba sesji w każdej grupie', kind: 'slider', default: PER_GROUP, values: [10, 20, 40, 80, 160], scale: 'log', format: fmtInt },
    { id: 'spread', label: 'Rozrzut między sesjami (ms)', kind: 'slider', default: DEFAULT_SPREAD, min: 0.5, max: 8, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms`, help: 'Typowa odległość czasu klatki sesji od średniej (odchylenie standardowe).' },
    {
      id: 'shape',
      label: 'Kształt rozrzutu',
      kind: 'choice',
      default: 'bell',
      options: [
        { value: 'bell', label: 'dzwon' },
        { value: 'longTail', label: 'długi ogon (nieliczne bardzo wolne sesje)' },
      ],
    },
    {
      id: 'measure',
      label: 'Miara',
      kind: 'choice',
      default: 'mean',
      options: MEASURES.map((m) => ({ value: m, label: MEASURE_TEXT[m].name })),
    },
    { id: 'resamples', label: 'Liczba tasowań', kind: 'slider', default: 10_000, values: [100, 1000, 10_000], scale: 'log', format: fmtInt },
  ],
  intro: `Ty ustawiasz prawdę o świecie — scena pokazuje, co widać z jednego porównania. Wszystkie sesje są tu na średnim sprzęcie, więc cały rozrzut ustawiasz suwakiem. Sprawdź: przy zerowym efekcie przycisk „${fmtInt(EXPERIMENTS)} eksperymentów” daje około ${fmtInt(ALPHA * EXPERIMENTS)} fałszywych alarmów na ${fmtInt(EXPERIMENTS)}; przy efekcie ${fmtSigned(DEFAULT_EFFECT, 1)} ms i ${fmtInt(PER_GROUP)} sesjach na grupę test wykrywa go tylko w części eksperymentów; więcej sesji albo mniejszy rozrzut to wyraźnie więcej wykryć.`,
  init(env) {
    const shape = env.params.shape === 'longTail' ? 'longTail' : 'bell';
    const measure = isMeasure(env.params.measure) ? env.params.measure : 'mean';
    const base = {
      effect: num(env.params.effect, DEFAULT_EFFECT),
      perGroup: num(env.params.perGroup, PER_GROUP),
      spread: num(env.params.spread, DEFAULT_SPREAD),
      shape: shape as SandboxState['shape'],
      measure,
      resamples: num(env.params.resamples, 10_000),
    };
    const data = generateBeforeAfter(sandboxConfig(base), env.rng(STREAM_SB_DATA));
    const values = data.frameMs;
    return { ...base, values, test: runTest(values, base.perGroup, measure, env.rng(STREAM_SB_SHUFFLE), base.resamples), series: null };
  },
  view(s): SceneSpec {
    const labels = trueLabels(s.values.length, s.perGroup);
    const domain = valueDomain(s.values);
    const front: FrontOptions = { values: s.values, perGroup: s.perGroup, labels, marks: true, measure: s.measure, domain, frame: SB_FRONT };
    const shown = {
      before: shownMeasure(pick(s.values, labels, 0), s.measure),
      after: shownMeasure(pick(s.values, labels, 1), s.measure),
      diff: 0,
    };
    shown.diff = shownValue(shown.after - shown.before, 2);
    const marks = frontMarks(front, shown);
    const r = middleRange(s.test.diffs, 99.8);
    const bins = makeBins(niceHalf(Math.max(Math.abs(s.test.observed) * 1.2, Math.abs(r.lo), Math.abs(r.hi))), s.test.observed);
    const hb = histBlocks({ diffs: s.test.diffs, count: s.test.diffs.length, bins, tail: 'two', frame: SB_HIST });
    const name = MEASURE_TEXT[s.measure];
    const gridLabels: LabelItem[] = [{ key: 'tytul', pos: [GRID.x0 - 0.3, SB_HIST.y0 + SB_HIST.maxHeight + 1.45, GRID.z], text: `${fmtInt(EXPERIMENTS)} eksperymentów`, style: 'title', anchor: 'left', tags: ['eksperymenty'] }];
    if (s.series) {
      gridLabels.push({
        key: 'wynik',
        pos: [GRID.x0 - 0.3, GRID.y0 - 9 * GRID.pitch - 0.75, GRID.z],
        text: `p < ${fmtNum(ALPHA)}: ${fmtInt(s.series.significant)} z ${fmtInt(s.series.done)}`,
        style: 'value',
        color: 'accent',
        anchor: 'left',
        tags: ['alarm'],
      });
    }
    const actors: ActorSpec[] = [
      { kind: 'plane', id: 'podloga', center: [0.4, 0, 0.5], size: [22, 9], normal: 'y', color: 'floor', opacity: 0.8 },
      { kind: 'plane', id: 'tablica', center: [(SB_FRONT.x0 + SB_FRONT.x1) / 2, 2.85, SB_FRONT.z - 0.35], size: [SB_FRONT.x1 - SB_FRONT.x0 + 0.8, 6.4], normal: 'z', color: 'floor', opacity: 0.45 },
      { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(front) },
      ...frontFrameActors(front, BUILDS),
      { kind: 'lines', id: 'znaczniki', series: marks.lines },
      { kind: 'labels', id: 'znaczniki-podpisy', items: marks.labels },
      ...histActors(SB_HIST, bins, hb.items, {
        title: 'Różnice z tasowań',
        // krócej niż w krokach („1 klocek = …”): histogram piaskownicy jest węższy i dłuższy napis wchodzi na tytuł
        unitText: `klocek = ${tasowan(hb.unit)}`,
        observed: {
          value: s.test.observed,
          label: `prawdziwa: ${fmtSigned(shown.diff, 2)}`,
          mirror: true,
          shownMirror: shown.diff,
          // linia tuż przy lewym brzegu histogramu: podpis po lewej wyszedłby poza kadr
          towardZero: s.test.observed < 0 && diffX(SB_HIST, bins.half)(s.test.observed) - SB_HIST.x0 < 1.5,
        },
      }),
      { kind: 'blocks', id: 'eksperymenty', shape: 'box', items: experimentBlocks(s.series?.pValues ?? new Float64Array(0), EXPERIMENTS, ALPHA, GRID) },
      { kind: 'labels', id: 'eksperymenty-podpisy', items: gridLabels },
    ];
    return {
      camera: CAM_MAIN,
      actors,
      caption: `Z przodu: ${fmtInt(s.perGroup)} + ${fmtInt(s.perGroup)} sesji, kreski — ${name.name} każdej grupy. Z tyłu po lewej: różnice ${name.plural} z ${fmtInt(s.test.diffs.length)} tasowań; po prawej: ${s.series ? `wyniki ${eksperymentow(s.series.done)} (fioletowe — p < ${fmtNum(ALPHA)})` : `miejsce na ${eksperymentow(EXPERIMENTS)} — kliknij przycisk`}.`,
    };
  },
  readouts(s): Readout[] {
    const truth = beforeAfterTruth(sandboxConfig(s));
    const out: Readout[] = [
      { label: `różnica (${MEASURE_TEXT[s.measure].name}, ms)`, text: fmtFixed(shownSandboxDiff(s), 2), value: shownSandboxDiff(s), tag: 'roznica', strong: true },
      { label: 'wartość p', text: fmtFixed(s.test.pValue, 4), value: s.test.pValue, tag: 'obserwowana', strong: true },
      { label: 'prawdziwy efekt buildu (ms, z ustawień)', text: fmtSigned(s.effect, 1), value: s.effect },
      { label: 'typowy rozrzut różnicy średnich między powtórzeniami (ms, z ustawień)', text: fmtFixed(truth.seDiff, 2), value: truth.seDiff },
    ];
    if (s.series) {
      out.push(
        { label: `eksperymenty z p < ${fmtNum(ALPHA)}`, text: `${fmtInt(s.series.significant)} z ${fmtInt(s.series.done)}`, tag: 'alarm', strong: true },
        { label: s.effect === 0 ? 'odsetek fałszywych alarmów' : 'odsetek wykryć (moc)', text: fmtPct(s.series.significant / Math.max(1, s.series.done)), value: s.series.significant / Math.max(1, s.series.done), tag: 'alarm' },
      );
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const name = MEASURE_TEXT[s.measure].name;
    const labels = trueLabels(s.values.length, s.perGroup);
    const before = shownMeasure(pick(s.values, labels, 0), s.measure);
    const after = shownMeasure(pick(s.values, labels, 1), s.measure);
    const diff = shownValue(after - before, 2);
    const out: LiveFormula[] = [
      {
        result: { label: 'różnica (ms)', value: diff, text: fmtFixed(diff, 2), tag: 'roznica' },
        expr: minus(
          { label: `${name} „po”`, value: after, text: fmtFixed(after, 2), tag: 'miara-po' },
          { label: `${name} „przed”`, value: before, text: fmtFixed(before, 2), tag: 'miara-przed' },
        ),
      },
      {
        result: { label: 'wartość p', value: s.test.pValue, text: fmtFixed(s.test.pValue, 4), tag: 'obserwowana' },
        expr: [
          '(',
          { label: 'liczba tasowań co najmniej tak skrajnych', value: s.test.extreme, text: fmtInt(s.test.extreme), tag: 'skrajne' },
          '+',
          '1',
          ')',
          '/',
          '(',
          { label: 'liczba tasowań', value: s.test.diffs.length, text: fmtInt(s.test.diffs.length), tag: 'tasowania' },
          '+',
          '1',
          ')',
        ],
      },
    ];
    if (s.series && s.series.done > 0) {
      const share = s.series.significant / s.series.done;
      out.push({
        result: { label: s.effect === 0 ? 'odsetek fałszywych alarmów' : 'odsetek wykryć (moc)', value: share, text: fmtFixed(share, 2), tag: 'alarm' },
        expr: [
          { label: `eksperymenty z p < ${fmtNum(ALPHA)}`, value: s.series.significant, text: fmtInt(s.series.significant), tag: 'alarm' },
          '/',
          { label: 'wszystkie eksperymenty', value: s.series.done, text: fmtInt(s.series.done), tag: 'eksperymenty' },
        ],
        note:
          s.effect === 0
            ? `Efekt jest zerowy, więc każdy alarm jest fałszywy. Przy poprawnym teście wychodzi około ${fmtPct(ALPHA)}: tyle wynosi próg. W ${fmtInt(EXPERIMENTS)} eksperymentach los rozrzuca ten wynik zwykle o kilka w górę lub w dół.`
            : `Efekt istnieje, więc odsetek wykryć to [[moc testu]] (statistical power): jak często test zauważa efekt tej wielkości przy tej liczbie sesji i tym rozrzucie. Każdy eksperyment ma ${fmtInt(EXPERIMENT_RESAMPLES)} tasowań.`,
      });
    }
    return out;
  },
  actions: [
    {
      id: 'eksperymenty',
      label: `${fmtInt(EXPERIMENTS)} eksperymentów`,
      *run(start, env) {
        const cfg = sandboxConfig(start);
        const series = runExperiments({
          experiments: EXPERIMENTS,
          generate: (_i, rng) => {
            const d = generateBeforeAfter(cfg, rng);
            return { before: d.frameMs.subarray(0, d.perGroup), after: d.frameMs.subarray(d.perGroup) };
          },
          rng: env.rng(STREAM_SB_EXPERIMENTS),
          resamples: EXPERIMENT_RESAMPLES,
          statistic: start.measure as Statistic,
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
    },
  ],
};
