/**
 * Lekcja 1.5 — piaskownica: liczba sesji w próbie, liczba prób, kształt rozkładu (dzwon / długi ogon
 * o tej samej średniej i wariancji), wariancja albo odchylenie. Odczyty: średnie wyników obu sposobów,
 * prawda, iloraz z symulacji i rachunek (liczba − 1) / liczba obok.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { CLOUD, N_BASE, N_MAX, N_MIN, STREAM_JITTER, TRIALS, TRIALS_VALUES, TRUE_SD, TRUE_VAR, drawRaw, expectedSd, factor, scaled, shownMean, summarize, trialOf, type Shape } from './model';
import { L_STEPS, histActors, maxBin, ms, ms2, pctAuto, sesji, topActors, type HistLook } from './scene';

export interface SbState {
  n: number;
  trials: number;
  shape: Shape;
  sd: boolean;
  cloud: Float64Array;
  jitter: Float64Array;
  /** Wyniki prób (wariancja albo odchylenie): przez liczbę i przez liczbę − 1. */
  orange: Float64Array;
  blue: Float64Array;
  last: Float64Array;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Wspólne dla piaskownicy, pułapek i zadań: próby z ustawień, wyniki obu sposobów. */
export function experimentState(env: Env, n: number, trials: number, shape: Shape, sd: boolean): SbState {
  const raw = drawRaw(env, n, trials, shape);
  const sum = summarize(raw, n);
  const r = env.rng(STREAM_JITTER);
  const jitter = Float64Array.from({ length: CLOUD }, () => r.float());
  return {
    n,
    trials,
    shape,
    sd,
    cloud: raw.slice(0, Math.min(CLOUD, raw.length)),
    jitter,
    orange: scaled(sum.varN, 1, sd),
    blue: scaled(sum.varN, n / (n - 1), sd),
    last: trialOf(raw, n, sum.trials - 1).slice(),
  };
}

export const unitOf = (s: Pick<SbState, 'sd'>): string => (s.sd ? 'ms' : 'ms²');
export const truthOfState = (s: Pick<SbState, 'sd'>): number => (s.sd ? TRUE_SD : TRUE_VAR);

export function experimentHist(s: SbState): HistLook {
  const mode = s.sd ? 'sd' : 'var';
  const mN = shownMean(s.orange);
  const mN1 = shownMean(s.blue);
  return {
    mode,
    orange: s.orange,
    blue: s.blue,
    scaleMax: maxBin(mode, s.orange, s.blue),
    markers: [
      { key: 'sr-n', value: mN, text: `przez liczbę: średnio ${fmtFixed(mN, 2)}`, color: 'orange', row: 0, tag: 'przez-n' },
      { key: 'sr-n1', value: mN1, text: `przez liczbę − 1: średnio ${fmtFixed(mN1, 2)}`, color: 'blue', row: 1, tag: 'przez-n1' },
    ],
  };
}

const SHAPE_TEXT: Record<Shape, string> = { bell: 'dzwon', tail: 'długi ogon' };

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N_BASE, min: N_MIN, max: N_MAX, step: 1, format: (v) => sesji(v) },
    { id: 'trials', label: 'Liczba prób', kind: 'slider', default: TRIALS, values: [...TRIALS_VALUES], scale: 'log', format: fmtInt },
    {
      id: 'shape',
      label: 'Kształt czasów klatki',
      kind: 'choice',
      default: 'bell',
      options: [
        { value: 'bell', label: SHAPE_TEXT.bell },
        { value: 'tail', label: `${SHAPE_TEXT.tail} (ta sama średnia i wariancja)` },
      ],
    },
    { id: 'sd', label: 'Pokaż odchylenie zamiast wariancji', kind: 'toggle', default: false },
  ],
  intro: `Ustaw liczbę sesji w próbie i patrz na dwie pionowe linie średnich: pomarańczowa (dzielenie przez liczbę) stoi przy prawda × (liczba − 1) / liczba, niebieska (przez liczbę − 1) — przy prawdzie. Przełącz kształt na długi ogon: czynnik zostaje ten sam, choć histogram robi się bardziej nierówny. Przełącz na odchylenie: tam nawet niebieska linia stoi trochę na lewo od prawdy.`,
  init(env) {
    const n = Math.round(Math.min(N_MAX, Math.max(N_MIN, num(env.params.n, N_BASE))));
    const trials = num(env.params.trials, TRIALS);
    const shape: Shape = env.params.shape === 'tail' ? 'tail' : 'bell';
    return experimentState(env, n, trials, shape, env.params.sd === true);
  },
  view(s): SceneSpec {
    return {
      camera: L_STEPS.cam,
      actors: [
        ...topActors(L_STEPS, { cloud: { xs: s.cloud, jitter: s.jitter }, cloudOpacity: 0.55, sample: s.last, squares: false, sampleTitle: 'średnia ostatniej próby' }),
        ...histActors(L_STEPS, experimentHist(s)),
      ],
      caption: `${fmtInt(s.trials)} prób po ${sesji(s.n)}, kształt: ${SHAPE_TEXT[s.shape]}. Pomarańczowe: dzielone przez liczbę, niebieskie: przez liczbę − 1.`,
    };
  },
  readouts(s): Readout[] {
    const u = unitOf(s);
    const truth = truthOfState(s);
    const mN = shownMean(s.orange);
    const mN1 = shownMean(s.blue);
    const out: Readout[] = [
      { label: `średni wynik przez liczbę (${u})`, text: fmtFixed(mN, 2), value: mN, tag: 'przez-n', strong: true },
      { label: `średni wynik przez liczbę − 1 (${u})`, text: fmtFixed(mN1, 2), value: mN1, tag: 'przez-n1', strong: true },
      { label: `prawda (${u})`, text: fmtNum(truth, 2), value: truth, tag: 'prawda-wynik' },
      { label: 'iloraz z symulacji: przez liczbę / prawda', text: fmtFixed(mN / truth, 2), value: mN / truth },
      { label: 'rachunek dla wariancji: (liczba − 1) / liczba', text: fmtNum(factor(s.n), 3), value: factor(s.n) },
    ];
    if (s.sd && s.shape === 'bell') {
      out.push({ label: 'rachunek: średnie odchylenie przez liczbę − 1 (ms)', text: fmtFixed(expectedSd(s.n), 2), value: expectedSd(s.n) });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const f = factor(s.n);
    const v = TRUE_VAR * f;
    return [
      {
        result: { label: 'średnia wariancja przez liczbę, bez losowania (ms²)', value: v, text: fmtNum(v, 3), tag: 'przez-n' },
        expr: [
          { label: 'prawdziwa wariancja', value: TRUE_VAR, text: fmtNum(TRUE_VAR, 2), tag: 'prawda-wynik' },
          '×',
          '(',
          { label: 'liczba sesji', value: s.n, text: fmtInt(s.n) },
          '−',
          '1',
          ')',
          '/',
          { label: 'liczba sesji', value: s.n, text: fmtInt(s.n) },
        ],
        note: `Średnio brakuje ${pctAuto(1 - f)} prawdziwej wariancji, niezależnie od kształtu. ${s.sd ? `Odchylenie to pierwiastek z wariancji, więc pokazane średnie są w ms; prawda ${ms(TRUE_SD)}.` : `Prawda ${ms2(TRUE_VAR)}.`}`,
      },
    ];
  },
};
