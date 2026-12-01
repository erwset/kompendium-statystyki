/**
 * Lekcja 8.B2 — piaskownica: bootstrap dwóch prób na świecie 7.1 z suwakami. Przy ustawieniach domyślnych to dane
 * i losowania z kroków (te same strumienie: dane 1, bootstrap 3, przesunięcie = strumień symulacji szablonu).
 */
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { SIM_STREAM, flatCamera } from '../../engine/testCard';
import type { Demo, Env, ParamDef, Readout } from '../../engine/types';
import {
  ACTION_WORLDS, BASE_CFG, FRAMES_PER_SESSION, LEVEL, N, RESAMPLES, STREAM_BOOT, STREAM_DATA, STREAM_PERM, STREAM_WORLDS, TRUE_EFFECT,
  bootDiffs, cappedResamples, drawWorld, measureOf, percentileInterval, permutationP, r2, shiftedP, truthOf, worldsRun,
  type Measure, type WorldCfg, type WorldTally,
} from './model';
import { demoScene, ms2 } from './scene';

export const MEASURE_NAMES: Record<Measure, string> = { median: 'median', mean: 'średnich', p90: '90. percentyli', trim: 'średnich ucinanych' };
export const EFFECT_RANGE: [number, number] = [-4, 2];
const BUDGET = 800_000;

export interface DiffState {
  dist: Float64Array;
  /** Liczba losowań faktycznie użyta (przycięta przy bardzo dużych zbiorach). */
  used: number;
  observed: number;
  lower: number;
  upper: number;
  tally: WorldTally | null;
}

export interface SandboxState extends DiffState {
  wanted: number;
  pShift: number;
  pPerm: number;
}

const params: ParamDef[] = [
  { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N, min: 5, max: 200, step: 5, format: (v) => fmtInt(v) },
  { id: 'efekt', label: 'Prawdziwy efekt', kind: 'slider', default: TRUE_EFFECT, min: EFFECT_RANGE[0], max: EFFECT_RANGE[1], step: 0.2, format: (v) => ms2(v) },
  { id: 'ksztalt', label: 'Kształt szumu sesji', kind: 'choice', default: 'bell', options: [{ value: 'bell', label: 'dzwon' }, { value: 'longTail', label: 'długi ogon' }] },
  { id: 'rozrzut', label: 'Szum sesji po / przed', kind: 'slider', default: 1, min: 0.5, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
  {
    id: 'miara',
    label: 'Miara',
    kind: 'choice',
    default: 'median',
    options: [{ value: 'median', label: 'mediana' }, { value: 'mean', label: 'średnia' }, { value: 'p90', label: '90. percentyl' }, { value: 'trim', label: 'średnia ucinana 10%' }],
  },
  { id: 'losowania', label: 'Liczba losowań', kind: 'slider', default: RESAMPLES, values: [500, 1000, 2000, 5000, RESAMPLES], format: (v) => fmtInt(v) },
  { id: 'probki', label: 'Próbek (klatek) na sesję', help: '0 = sesja ma tylko swój średni czas klatki', kind: 'slider', default: 0, min: 0, max: 50, step: 1, format: (v) => fmtInt(v) },
  { id: 'klatki', label: 'Losuj klatki zamiast sesji', kind: 'toggle', default: false },
];

export function cfgOf(env: Env): WorldCfg {
  const p = env.params;
  return {
    ...BASE_CFG,
    n: Number(p.n ?? N),
    effect: Number(p.efekt ?? TRUE_EFFECT),
    shape: p.ksztalt === 'longTail' ? 'longTail' : 'bell',
    ratio: Number(p.rozrzut ?? 1),
    measure: (['median', 'mean', 'p90', 'trim'] as const).find((m) => m === p.miara) ?? 'median',
    samples: framesPerSession(env),
    frames: p.klatki === true,
  };
}

/**
 * Próbek na sesję użytych w świecie. Przy losowaniu klatek i mniej niż 2 próbkach klatka byłaby po prostu sesją
 * (przedział wyszedłby szerszy, odwrotnie niż uczy lekcja), więc przyjmujemy FRAMES_PER_SESSION i mówimy to w odczycie.
 */
export function framesPerSession(env: Env): number {
  const set = Number(env.params.probki ?? 0);
  return env.params.klatki === true && set < 2 ? FRAMES_PER_SESSION : set;
}

function init(env: Env): SandboxState {
  const c = cfgOf(env);
  const w = drawWorld(c, env.rng(STREAM_DATA));
  const wanted = Number(env.params.losowania ?? RESAMPLES);
  const used = cappedResamples(wanted, w.before.length + w.after.length, BUDGET);
  const dist = bootDiffs(w.before, w.after, c.measure, used, env.rng(STREAM_BOOT));
  const iv = percentileInterval(dist);
  return {
    dist,
    used,
    wanted,
    observed: r2(r2(measureOf(c.measure, w.after)) - r2(measureOf(c.measure, w.before))),
    lower: iv.lower,
    upper: iv.upper,
    pShift: shiftedP(w.before, w.after, c.measure, used, env.rng(SIM_STREAM)).p,
    pPerm: permutationP(w.before, w.after, c.measure, used, env.rng(STREAM_PERM)),
    tally: null,
  };
}

/** Odczyty wspólne dla piaskownicy i pokazów pułapek. */
export function intervalReadouts(s: DiffState): Readout[] {
  const zero = s.lower <= 0 && 0 <= s.upper;
  const width = r2(r2(s.upper) - r2(s.lower));
  return [
    { label: 'różnica z danych', text: ms2(s.observed), value: s.observed, tag: 'wynik' },
    { label: `przedział ${fmtPct(LEVEL)}`, text: `${fmtFixed(s.lower, 2)} … ${fmtFixed(s.upper, 2)} ms`, tag: 'przedzial', strong: true },
    { label: 'szerokość', text: ms2(width), value: width },
    { label: 'zero w przedziale?', text: zero ? 'tak' : 'nie' },
  ];
}

export function tallyReadouts(t: WorldTally | null): Readout[] {
  if (!t) return [{ label: 'pokrycie', text: `uruchom „${fmtInt(ACTION_WORLDS)} światów”` }];
  return [
    { label: `pokrycie (${fmtCount(t.done, 'świat', 'światy', 'światów')})`, text: fmtPct(t.covered / t.done, 1), value: t.covered / t.done, strong: true },
    { label: 'przedziały bez zera', text: fmtPct(t.zeroOut / t.done, 1), value: t.zeroOut / t.done },
  ];
}

export const SANDBOX_CAMERA = flatCamera(18, 12, [0, 0, 0]);
export const SANDBOX_BAND = { x0: -8.2, x1: 8.2, y0: -6.2, y1: 4.6 };

export const sandbox: Demo<SandboxState> = {
  params,
  init,
  view: (s, env) => {
    const c = cfgOf(env);
    return demoScene({
      camera: SANDBOX_CAMERA,
      band: SANDBOX_BAND,
      dist: s.dist,
      observed: s.observed,
      obsText: `z danych ${ms2(s.observed)}`,
      lower: s.lower,
      upper: s.upper,
      showObs: 1,
      showIv: 1,
      tails: 0,
      truth: s.tally ? truthOf(c) : null,
      axisTitle: `różnica ${MEASURE_NAMES[c.measure]} po − przed (ms)`,
      title: `rozkład bootstrapowy: ${fmtCount(s.used, 'losowanie', 'losowania', 'losowań')}${c.frames ? ' (klatki)' : ''}`,
      caption: s.tally ? 'Niebieska kreska: prawdziwa różnica w świecie piaskownicy.' : 'Pomarańczowy odcinek: przedział percentylowy; przerywana kreska: zero.',
    });
  },
  readouts: (s, env) => {
    const c = cfgOf(env);
    const out: Readout[] = [
      ...intervalReadouts(s),
      { label: 'p z bootstrapu z przesunięciem', text: fmtP(s.pShift), tag: 'p' },
      { label: 'p z tasowania etykiet', text: fmtP(s.pPerm) },
      { label: 'losowań', text: s.used < s.wanted ? `${fmtInt(s.used)} (przycięte z ${fmtInt(s.wanted)} — bardzo dużo wartości)` : fmtInt(s.used) },
      ...tallyReadouts(s.tally),
    ];
    if (s.tally) out.push({ label: 'prawdziwa różnica', text: ms2(truthOf(c)), value: truthOf(c) });
    if (c.frames) {
      const set = Number(env.params.probki ?? 0);
      out.push({ label: 'klatek na sesję', text: c.samples === set ? fmtInt(c.samples) : `${fmtInt(c.samples)} (przy ${fmtInt(set)} przyjęto ${fmtInt(c.samples)})`, value: c.samples });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(ACTION_WORLDS)} światów`,
      run: (s, env) => worldsRun(s, cfgOf(env), env.rng(STREAM_WORLDS)),
      progress: (s) => (s.tally ? s.tally.done / ACTION_WORLDS : 0),
    },
  ],
  intro: `Zmieniaj liczebność, efekt, kształt, rozrzuty, miarę i liczbę losowań; pole „Ziarno” pod sceną losuje inne sesje. Przy ustawieniach domyślnych to dane i losowania z kroków. Akcja „${fmtInt(ACTION_WORLDS)} światów” losuje tyle nowych porównań z tymi samymi ustawieniami i sprawdza, jak często przedział łapie prawdziwą różnicę.`,
};
