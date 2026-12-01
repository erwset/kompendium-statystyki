/**
 * Lekcja 6.10 — piaskownica: cztery rozkłady (normalny, zero-jedynkowy, wykładniczy, log-normalny), liczba
 * sesji, parametry kandydata, ziarno danych. Dwa parametry → wzgórze w przestrzeni, jeden → krzywa na płasko.
 * Akcja „wspinaczka” prowadzi kandydata krokami w stronę najszybszego wzrostu.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { mleBernoulli, mleExponential, mleLogNormal } from '../../stats/estimate';
import {
  DROP,
  DROP_EXACT,
  STREAM_SANDBOX,
  climb,
  dropInterval,
  familyData,
  llBernoulli,
  llExponential,
  llLogNormal,
  llNormal,
  normalPeak,
  roundTo,
  sum,
  type Family,
} from './model';
import { CAM_FLAT, CAM_HILL, CAM_HILL_TOP, curveChart, hillScene, ll2, llDomain, sesji } from './scene';

const N_RANGE: [number, number] = [5, 200];
const N_DEFAULT = 20;

interface Spec {
  label: string;
  /** Id suwaków parametrów kandydata (1 albo 2). */
  ids: string[];
  ranges: Array<[number, number]>;
  names: string[];
  units: string[];
  digits: number[];
  ll: (xs: Float64Array, p: number[]) => number;
  peak: (xs: Float64Array) => number[];
  what: string;
}

export const FAMILIES: Record<Family, Spec> = {
  normalny: {
    label: 'normalny: czas klatki mocnego sprzętu',
    ids: ['m', 's'],
    ranges: [
      [12, 20],
      [0.5, 4.5],
    ],
    names: ['średnia', 'odchylenie'],
    units: [' ms', ' ms'],
    digits: [2, 2],
    ll: (xs, p) => llNormal(xs, p[0], p[1]),
    peak: (xs) => {
      const pk = normalPeak(xs);
      return [pk.mean, pk.sd];
    },
    what: 'czas klatki sesji (ms)',
  },
  zerojedynkowy: {
    label: 'zero-jedynkowy: czy sesja skończyła się awarią',
    ids: ['p'],
    ranges: [[0.01, 0.6]],
    names: ['odsetek awarii'],
    units: [''],
    digits: [2],
    ll: (xs, p) => llBernoulli(xs, p[0]),
    peak: (xs) => [mleBernoulli(xs).p],
    what: 'awaria: tak / nie',
  },
  wykladniczy: {
    label: 'wykładniczy: przerwy między awariami serwera',
    ids: ['r'],
    ranges: [[0.02, 1]],
    names: ['tempo awarii'],
    units: [' na godzinę'],
    digits: [3],
    ll: (xs, p) => llExponential(xs, p[0]),
    peak: (xs) => [mleExponential(xs).rate],
    what: 'przerwa (h)',
  },
  lognormalny: {
    label: 'log-normalny: długość sesji',
    ids: ['med', 'sig'],
    ranges: [
      [4, 24],
      [0.3, 1.8],
    ],
    names: ['mediana', 'odchylenie logarytmów'],
    units: [' min', ''],
    digits: [1, 2],
    ll: (xs, p) => llLogNormal(xs, p[0], p[1]),
    peak: (xs) => {
      const m = mleLogNormal(xs);
      return [m.median, m.sigma];
    },
    what: 'długość sesji (min)',
  },
};
const FAMS = Object.keys(FAMILIES) as Family[];

export interface SandboxState {
  fam: Family;
  n: number;
  xs: Float64Array;
  /** Kandydat (1 albo 2 parametry). */
  cand: number[];
  top: boolean;
  /** Droga wspinaczki (pusta poza akcją). */
  path: number[][];
}

const num = (v: unknown, r: [number, number], fallback: number, step: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? roundTo(Math.min(r[1], Math.max(r[0], Math.round(v / step) * step)), 3) : fallback;

/** Zaokrąglenie pół w górę także przy błędzie zapisu binarnego (16,045 → 16,05). */
const rnd = (v: number, d: number): number => roundTo(v + Math.sign(v) * 1e-9, d);
/** „ (ms)”, „ (na godzinę)” albo nic. */
const unitOf = (sp: Spec, k: number): string => (sp.units[k] ? ` (${sp.units[k].trim()})` : '');
const fmtP = (sp: Spec, k: number, v: number): string => `${fmtFixed(rnd(v, sp.digits[k]), sp.digits[k])}${sp.units[k]}`;
const clampTo = (v: number, r: [number, number]): number => Math.min(r[1], Math.max(r[0], v));

const peakCache = new WeakMap<Float64Array, number[]>();
function peakOf(s: Pick<SandboxState, 'fam' | 'xs'>): number[] {
  let p = peakCache.get(s.xs);
  if (!p) peakCache.set(s.xs, (p = FAMILIES[s.fam].peak(s.xs)));
  return p;
}
const llOf = (s: SandboxState, p: number[]): number => FAMILIES[s.fam].ll(s.xs, p);

/** Przedział „spadek o 1,92” dla pierwszego parametru (drugi stały w szczycie). */
const bandCache = new WeakMap<Float64Array, [number, number]>();
function bandOf(s: SandboxState): [number, number] {
  let b = bandCache.get(s.xs);
  if (!b) {
    const sp = FAMILIES[s.fam];
    const pk = peakOf(s);
    const lo = s.fam === 'zerojedynkowy' ? 1e-6 : s.fam === 'wykladniczy' || s.fam === 'lognormalny' ? 1e-3 : pk[0] - 50;
    const hi = s.fam === 'zerojedynkowy' ? 1 - 1e-6 : pk[0] * 20 + 50;
    b = dropInterval((v) => sp.ll(s.xs, [v, ...pk.slice(1)]), pk[0], lo, hi, DROP_EXACT);
    bandCache.set(s.xs, b);
  }
  return b;
}

function summary(s: SandboxState): string {
  switch (s.fam) {
    case 'normalny':
      return `${sesji(s.n)} mocnego sprzętu w Arenie`;
    case 'zerojedynkowy': {
      const k = sum(s.xs);
      return `${sesji(s.n)}, z awarią: ${fmtInt(k)}`;
    }
    case 'wykladniczy':
      return `${fmtInt(s.n)} przerw między awariami, razem ${fmtNum(sum(s.xs), 1)} h`;
    case 'lognormalny':
      return `${sesji(s.n)}, długości od ${fmtFixed(Math.min(...s.xs), 1)} do ${fmtFixed(Math.max(...s.xs), 1)} min`;
  }
}

function view1(s: SandboxState): SceneSpec {
  const sp = FAMILIES[s.fam];
  const r = sp.ranges[0];
  const grid = Array.from({ length: 121 }, (_, k) => r[0] + ((r[1] - r[0]) * k) / 120);
  const values = grid.map((g) => llOf(s, [g]));
  const pk = peakOf(s)[0];
  const toX = linearScale(r, [-8.2, 9]);
  const cand = s.cand[0];
  const y = { y0: -5.5, y1: 5.5 };
  const c = curveChart({
    grid,
    values,
    toX,
    ticks: axisTicks(r, 5, (v) => fmtNum(v, 2)),
    xTitle: `${sp.names[0]} kandydata${sp.units[0] ? ` (${sp.units[0].trim()})` : ''}`,
    yTitle: 'log-wiarygodność',
    dot: { at: cand, value: llOf(s, [cand]), text: ll2(llOf(s, [cand])) },
    peak: pk >= r[0] && pk <= r[1] ? { at: pk, value: llOf(s, [pk]), text: `szczyt: ${fmtFixed(pk, sp.digits[0])}` } : undefined,
    band: bandOf(s).map((v) => clampTo(v, r)) as [number, number],
    y,
  });
  const actors: ActorSpec[] = [...c.actors];
  if (s.path.length > 1) {
    const dom = llDomain(values);
    const yOf = linearScale(dom, [y.y0, y.y1]);
    actors.push({ kind: 'lines', id: 'droga', series: [{ key: 'droga', points: s.path.map(([v]) => [toX(v), Math.max(y.y0, yOf(llOf(s, [v]))) + 0.15, 0.25]), color: 'orange', width: 3, tags: ['wspinaczka'] }] });
  }
  actors.push({ kind: 'labels', id: 'etykiety', items: [...c.labels, { key: 'dane', pos: [0.4, 7.6, 0], text: summary(s), style: 'title' }] });
  return { camera: CAM_FLAT, actors, caption: `Krzywa: log-wiarygodność każdego kandydata. Gruby pasek u dołu: kandydaci mniej niż ${fmtNum(DROP, 2)} pod szczytem.` };
}

function view2(s: SandboxState): SceneSpec {
  const sp = FAMILIES[s.fam];
  const pk = peakOf(s);
  const ra = sp.ranges[0];
  const rb = sp.ranges[1];
  const shown: [number, number] = [clampTo(pk[0], ra), clampTo(pk[1], rb)];
  const f = (a: number, b: number): number => sp.ll(s.xs, [a, b]);
  const h = hillScene({
    f,
    key: s.xs,
    ra,
    rb,
    peak: shown,
    peakLL: f(shown[0], shown[1]),
    cand: [s.cand[0], s.cand[1]],
    showPeak: true,
    peakText: `szczyt: ${fmtP(sp, 0, pk[0])}; ${fmtP(sp, 1, pk[1])}`,
    band: DROP_EXACT,
    path: s.path.length > 1 ? s.path : undefined,
    aTitle: `${sp.names[0]}${sp.units[0] ? ` (${sp.units[0].trim()})` : ''}`,
    bTitle: `${sp.names[1]}${sp.units[1] ? ` (${sp.units[1].trim()})` : ''}`,
    fmtA: (v) => fmtNum(v, 1),
    fmtB: (v) => fmtNum(v, 1),
    top: s.top,
  });
  return {
    camera: s.top ? CAM_HILL_TOP : CAM_HILL,
    actors: [...h.actors, { kind: 'labels', id: 'etykiety', items: h.labels }],
    caption: `${summary(s)}. Gruba poziomica: kandydaci mniej niż ${fmtNum(DROP, 2)} pod szczytem. Pomarańczowa kulka: kandydat z suwaków.`,
  };
}

const PARAMS_OF: Record<string, { def: number; step: number }> = {
  m: { def: 15, step: 0.1 },
  s: { def: 3, step: 0.05 },
  p: { def: 0.3, step: 0.01 },
  r: { def: 0.5, step: 0.01 },
  med: { def: 18, step: 0.5 },
  sig: { def: 0.5, step: 0.05 },
};

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'fam', label: 'Rozkład', kind: 'choice', default: 'normalny', options: FAMS.map((f) => ({ value: f, label: FAMILIES[f].label })) },
    { id: 'n', label: 'Liczba sesji (pomiarów)', kind: 'slider', default: N_DEFAULT, min: N_RANGE[0], max: N_RANGE[1], step: 5, format: (v) => fmtInt(v) },
    ...FAMS.flatMap((f) =>
      FAMILIES[f].ids.map((id, k) => ({
        id,
        label: `${FAMILIES[f].names[k]} kandydata (${FAMILIES[f].label.split(':')[0]})`,
        kind: 'slider' as const,
        default: PARAMS_OF[id].def,
        min: FAMILIES[f].ranges[k][0],
        max: FAMILIES[f].ranges[k][1],
        step: PARAMS_OF[id].step,
        format: (v: number) => fmtP(FAMILIES[f], k, v),
      })),
    ),
    { id: 'top', label: 'Widok z góry (poziomice)', kind: 'toggle', default: false },
  ],
  intro:
    'Wybierz rozkład i ustaw kandydata suwakami tego rozkładu (pozostałe suwaki nic nie zmieniają). Porównaj log-wiarygodność kandydata ze szczytem, potem uruchom wspinaczkę. Zobacz też, jak szczyt robi się węższy, gdy sesji przybywa.',
  init(env: Env) {
    const fam: Family = FAMS.includes(env.params.fam as Family) ? (env.params.fam as Family) : 'normalny';
    const n = num(env.params.n, N_RANGE, N_DEFAULT, 5);
    const sp = FAMILIES[fam];
    const cand = sp.ids.map((id, k) => num(env.params[id], sp.ranges[k], PARAMS_OF[id].def, PARAMS_OF[id].step));
    return { fam, n, xs: familyData(fam, n, env.rng(STREAM_SANDBOX)), cand, top: env.params.top === true, path: [] };
  },
  view: (s) => (FAMILIES[s.fam].ids.length === 1 ? view1(s) : view2(s)),
  readouts(s): Readout[] {
    const sp = FAMILIES[s.fam];
    const pk = peakOf(s);
    const llC = roundTo(llOf(s, s.cand), 2);
    const llP = roundTo(llOf(s, pk), 2);
    const b = bandOf(s);
    return [
      { label: 'log-wiarygodność kandydata', text: fmtFixed(llC, 2), value: llC, tag: 'kandydat', strong: true },
      { label: 'log-wiarygodność szczytu', text: fmtFixed(llP, 2), value: llP, tag: 'szczyt' },
      { label: 'kandydat niżej od szczytu o', text: fmtFixed(llP - llC, 2), value: roundTo(llP - llC, 2) },
      ...sp.ids.map((_, k): Readout => ({ label: `szczyt: ${sp.names[k]}${unitOf(sp, k)}`, text: fmtFixed(rnd(pk[k], sp.digits[k]), sp.digits[k]), value: rnd(pk[k], sp.digits[k]), tag: 'szczyt' })),
      { label: `${sp.names[0]}: kandydaci mniej niż ${fmtNum(DROP, 2)} pod szczytem`, text: `${fmtFixed(b[0], sp.digits[0])} … ${fmtFixed(b[1], sp.digits[0])}`, tag: 'przedzial' },
    ];
  },
  formulas(s): LiveFormula[] {
    const n = { label: s.fam === 'wykladniczy' ? 'liczba przerw' : 'liczba sesji', value: s.n, text: fmtInt(s.n) };
    const t = (label: string, v: number, d: number) => {
      // pół w górę także przy błędzie zapisu binarnego (16,045 → 16,05)
      const r = roundTo(v + Math.sign(v) * 1e-9, d);
      return { label, value: r, text: fmtFixed(r, d) };
    };
    switch (s.fam) {
      case 'normalny': {
        const tot = roundTo(sum(s.xs), 1);
        return [{ result: t('szczyt: średnia (ms)', tot / s.n, FAMILIES.normalny.digits[0]), expr: [t('suma czasów klatki (ms)', tot, 1), '/', n] }];
      }
      case 'zerojedynkowy':
        return [{ result: t('szczyt: odsetek awarii', sum(s.xs) / s.n, FAMILIES.zerojedynkowy.digits[0]), expr: [{ label: 'sesje z awarią', value: sum(s.xs), text: fmtInt(sum(s.xs)) }, '/', n] }];
      case 'wykladniczy': {
        const tot = roundTo(sum(s.xs), 1);
        return [{ result: t('szczyt: tempo awarii na godzinę', s.n / tot, FAMILIES.wykladniczy.digits[0]), expr: [n, '/', t('suma przerw (h)', tot, 1)] }];
      }
      default:
        return [];
    }
  },
  actions: [
    {
      id: 'wspinaczka',
      label: 'wspinaczka',
      *run(start) {
        const sp = FAMILIES[start.fam];
        const path = climb((p) => sp.ll(start.xs, p), start.cand, sp.ranges);
        let s = start;
        for (let k = 2; k <= path.length; k++) {
          s = { ...start, path: path.slice(0, k), cand: path[k - 1] };
          if (k < path.length) yield s;
        }
        return { ...s, cand: path[path.length - 1], path };
      },
    },
  ],
};
