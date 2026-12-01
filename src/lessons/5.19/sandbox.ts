import { NO_VALUE, fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { intraclassCorrelation } from '../../stats/sampling';
import {
  CLUSTERS, CLUSTER_LAYOUT, PER_CLUSTER, RADIUS, RANGE_M, REPS_SANDBOX, SCATTER_LAYOUT, SD_MS, STREAM_CLUSTERS, STREAM_FIELD, STREAM_RUNS,
  clusterIccShown, estimateOf, fieldVariance, floorMean, histCounts, histHalf, makeField, neffTheory, placePoints, pointCount, pointSet, repeatChunk, repsFor, spreadOf, spreadTheory,
  type Field, type Kind, type Layout, type PointSet,
} from './model';
import { DIGITS_MS, SET_COLOR, arenaScene, drawnCount, ms, type Front } from './scene';

export interface SandboxState {
  field: Field; truth: number; layout: Layout; set: PointSet;
  errors: readonly number[]; done: number;
}

const KINDS: Array<{ value: Kind; label: string }> = [
  { value: 'grupki', label: 'grupki' }, { value: 'rozrzucone', label: 'rozrzucone' }, { value: 'siatka', label: 'siatka' },
];
const round = (x: number, d: number): number => Number(x.toFixed(d));
const num = (env: Env, id: string, def: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number(env.params[id] ?? def)));
export const rangeOf = (env: Env): number => num(env, 'zasieg', RANGE_M, 0.25, 6);
export const sdOf = (env: Env): number => num(env, 'odchylenie', SD_MS, 1, 8);
export function layoutOf(env: Env): Layout {
  const kind = KINDS.some((k) => k.value === env.params.uklad) ? (env.params.uklad as Kind) : 'grupki';
  return {
    kind, clusters: Math.round(num(env, 'grupek', CLUSTERS, 1, 100)), perCluster: Math.round(num(env, 'punktow', PER_CLUSTER, 1, 200)),
    radius: round(num(env, 'promien', RADIUS, 0.1, 3), 2),
  };
}
const KIND_NAME: Record<Kind, string> = { grupki: 'w grupkach', rozrzucone: 'rozrzuconych', siatka: 'na siatce' };
const CHUNK_COST = 10_000;

/** Typowy rozrzut błędu i efektywna liczebność: z powtórzeń, a przed nimi ze wzoru (siatka: dopiero z powtórzeń). */
export function spreadInfo(s: SandboxState, env: Env): { spread: number | null; neff: number | null; source: string } {
  const range = rangeOf(env), sd = sdOf(env);
  if (s.errors.length > 0) {
    const sp = spreadOf(s.errors);
    return { spread: sp, neff: fieldVariance(range, sd) / (sp * sp), source: `z ${fmtInt(s.errors.length)} powtórzeń` };
  }
  if (s.layout.kind === 'siatka') return { spread: null, neff: null, source: 'po powtórzeniach' };
  return { spread: spreadTheory(s.layout, range, sd), neff: neffTheory(s.layout, range), source: 'ze wzoru' };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'uklad', label: 'Rozmieszczenie', kind: 'choice', default: 'grupki', options: KINDS },
    { id: 'zasieg', label: 'Zasięg korelacji', kind: 'slider', default: RANGE_M, min: 0.25, max: 6, step: 0.25, format: (v) => `${fmtFixed(v, 2)} m` },
    { id: 'odchylenie', label: 'Odchylenie pola', kind: 'slider', default: SD_MS, min: 1, max: 8, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms`,
      help: 'Przy odchyleniu powyżej ok. 6 ms pole bywa w pojedynczych miejscach poniżej zera: to własność modelu, nie czas klatki. Liczy się rozrzut.' },
    { id: 'grupek', label: 'Liczba grupek', kind: 'slider', default: CLUSTERS, min: 1, max: 100, step: 1, format: (v) => fmtInt(v), help: 'Przy układzie „rozrzucone” i „siatka” liczy się tylko łączna liczba punktów: grupki razy punkty w grupce.' },
    { id: 'punktow', label: 'Punktów w grupce', kind: 'slider', default: PER_CLUSTER, min: 1, max: 200, step: 1, format: (v) => fmtInt(v) },
    { id: 'promien', label: 'Promień grupki', kind: 'slider', default: RADIUS, min: 0.1, max: 3, step: 0.1, format: (v) => `${fmtFixed(v, 2)} m` },
  ],
  init: (env) => {
    const range = rangeOf(env), sd = sdOf(env), layout = layoutOf(env), field = makeField(env.rng(STREAM_FIELD), range, sd);
    return { field, truth: floorMean(field), layout, set: pointSet(field, placePoints(layout, env.rng(STREAM_CLUSTERS))), errors: [], done: 0 };
  },
  view: (s, env) => {
    const n = s.set.pts.x.length, est = estimateOf(s.set), info = spreadInfo(s, env), kind = s.layout.kind, color = SET_COLOR[kind];
    let front: Front | null = null;
    if (s.errors.length > 0) {
      const half = histHalf(info.spread!);
      front = { kind: 'hist', panels: [{ id: 'hs', counts: histCounts(s.errors, half).counts, half, color, title: `rozrzut błędu ${fmtFixed(info.spread!, 2)} ms`, tag: kind }] };
    }
    return arenaScene({
      field: s.field, truth: s.truth,
      sets: [{ id: kind, set: s.set, color, size: n > 300 ? 0.14 : 0.3, name: KIND_NAME[kind] }],
      estimates: [{ text: `${fmtInt(n)} ${KIND_NAME[kind]}: ${ms(20 + est)}`, dev: est, color, tag: kind }],
      front,
      caption: `${fmtCount(n, 'punkt', 'punkty', 'punktów')} ${KIND_NAME[kind]}${drawnCount(n) < n ? `; narysowano ${fmtInt(drawnCount(n))}` : ''}. ${s.errors.length > 0 ? 'Słupki: błędy z nowych Aren.' : 'Kliknij przycisk powtórzeń, żeby zobaczyć błędy z nowych Aren.'}`,
    });
  },
  readouts: (s, env) => {
    const info = spreadInfo(s, env), l = s.layout, n = s.set.pts.x.length, range = rangeOf(env), sd = sdOf(env);
    const out: Readout[] = [
      { label: 'błąd w tej Arenie', text: `${fmtSigned(estimateOf(s.set) - s.truth, DIGITS_MS)} ms`, value: estimateOf(s.set) - s.truth, tag: l.kind, strong: true },
      { label: `typowy rozrzut błędu (${info.source})`, text: info.spread === null ? NO_VALUE : `${fmtFixed(info.spread, 2)} ms`, ...(info.spread === null ? {} : { value: info.spread }), tag: l.kind },
      { label: 'zmienność pola wewnątrz podłogi', text: `${fmtFixed(fieldVariance(range, sd), 1)} ms²`, value: fieldVariance(range, sd) },
      { label: `efektywna liczebność (z ${fmtInt(n)} punktów)`, text: info.neff === null ? NO_VALUE : fmtFixed(info.neff, 1), ...(info.neff === null ? {} : { value: info.neff }), tag: l.kind, strong: true },
      { label: 'ile rozrzuconych punktów da ten sam błąd', text: info.neff === null ? NO_VALUE : fmtInt(Math.round(info.neff)) },
    ];
    if (l.kind === 'grupki' && l.clusters >= 2 && l.perCluster >= 2) {
      const v = intraclassCorrelation(s.set.values, s.set.pts.group).icc;
      out.push({ label: 'korelacja wewnątrz grupki z danych tej Areny', text: Number.isFinite(v) ? fmtFixed(v, 2) : NO_VALUE });
      out.push({ label: 'korelacja wewnątrz grupki z modelu', text: fmtFixed(clusterIccShown(range, l.radius), 2), value: clusterIccShown(range, l.radius) });
    } else out.push({ label: 'korelacja wewnątrz grupki', text: NO_VALUE });
    return out;
  },
  actions: [{
    id: 'powtorzenia', label: `Powtórz na nowych Arenach (do ${fmtInt(REPS_SANDBOX)})`,
    *run(s, env) {
      const range = rangeOf(env), sd = sdOf(env), layout = s.layout, reps = repsFor([layout], REPS_SANDBOX), rng = env.rng(STREAM_RUNS);
      const chunk = Math.max(2, Math.floor(CHUNK_COST / Math.max(1, pointCount(layout)))), errors: number[] = [];
      while (errors.length < reps) {
        errors.push(...repeatChunk([layout], range, sd, Math.min(chunk, reps - errors.length), rng)[0]);
        if (errors.length < reps) yield { ...s, errors: errors.slice(), done: errors.length / reps };
      }
      return { ...s, errors, done: 1 };
    },
    progress: (s) => s.done,
  }],
  intro: `Zmieniaj ustawienia i patrz na odczyty. Przed powtórzeniami rozrzut i efektywna liczebność pochodzą ze wzoru; po kliknięciu przycisku — z nowych Aren (przy bardzo wielu punktach liczy się mniej powtórzeń niż ${fmtInt(REPS_SANDBOX)}). Domyślnie: ${fmtInt(CLUSTERS)} grupek po ${fmtInt(PER_CLUSTER)} punktów, efektywna liczebność ${fmtFixed(neffTheory(CLUSTER_LAYOUT, RANGE_M), 1)}. Do sprawdzenia: (1) zasięg ${fmtFixed(0.25, 2)} m — efektywna liczebność rośnie do ${fmtFixed(neffTheory(CLUSTER_LAYOUT, 0.25), 1)}, bo przy tak krótkim zasięgu punkty jednej grupki są już mniej podobne; grupki szkodzą mniej, ale wciąż. (2) zasięg ${fmtInt(6)} m, układ „rozrzucone”, jedna grupka po ${fmtInt(100)} punktów — efektywna liczebność to ${fmtInt(100)}, ale rozrzut błędu ${fmtFixed(spreadTheory(SCATTER_LAYOUT, 6, SD_MS), 2)} ms jest mniejszy niż przy zasięgu ${fmtNum(RANGE_M)} m (${fmtFixed(spreadTheory(SCATTER_LAYOUT, RANGE_M, SD_MS), 2)} ms), bo pole mniej się zmienia wewnątrz podłogi, więc jest mniej do pomylenia. Ziarno zmienisz polem „Ziarno” pod sceną.`,
};
