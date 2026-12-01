/**
 * Piaskownica 12.3: ten sam świat co w krokach (ziarno, strumienie). Liczba sesji, próbek, skupienie tła, konsola A,
 * sesje schodowe E, liczba powtórzeń; jednostka losowania (sesje / próbki); mapa: wartość / dolna granica / powtarzalność.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  A_MEAN,
  BG_ALPHA,
  E_COUNT,
  HOT,
  N_SESSIONS,
  RESAMPLES,
  SAMPLES,
  SPOTS,
  TYPICAL,
  dominanceOf,
  mapStats,
  spotCells,
  worldOf,
  type MapStats,
  type Spot,
  type Unit,
  type WorldOptions,
} from './model';
import { axisTopOf, fix2, mapScene, pct2, range2 } from './scene';

type MapKind = 'wartosc' | 'dolna' | 'powt';

export interface SandboxState {
  opts: WorldOptions;
  resamples: number;
  unit: Unit;
  map: MapKind;
  spot: Spot;
  st: MapStats;
  spots: Record<Spot, number>;
  contributors: number;
  top: number;
}

const num = (v: unknown, d: number): number => (Number.isFinite(Number(v)) ? Number(v) : d);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: N_SESSIONS, min: 10, max: 200, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'probki', label: 'Próbek na sesję', kind: 'slider', default: SAMPLES, min: 50, max: 1000, step: 50, format: (v) => fmtInt(v) },
    { id: 'tlo', label: 'Skupienie upodobań sesji (tło)', kind: 'slider', default: BG_ALPHA, min: 0.5, max: 5, step: 0.5, format: (v) => fmtFixed(v, 1),
      help: 'Małe = każda sesja ma 1–2 ulubione komórki tła; duże = sesja rozkłada czas równo na swoje komórki.' },
    { id: 'konsola', label: 'Udział czasu konsoli A', kind: 'slider', default: A_MEAN, min: 0, max: 0.2, step: 0.01, format: (v) => `${fmtNum(v * 100, 0)}%` },
    { id: 'schody', label: 'Sesje schodowe E', kind: 'slider', default: E_COUNT, min: 0, max: 40, step: 1, format: (v) => fmtInt(v) },
    { id: 'powt', label: 'Powtórzeń bootstrapu', kind: 'slider', default: RESAMPLES, values: [200, 1000, 2000], min: 200, max: 2000, step: 100, format: (v) => fmtInt(v) },
    { id: 'jednostka', label: 'Jednostka losowania', kind: 'choice', default: 'sesje', options: [{ value: 'sesje', label: 'sesje' }, { value: 'probki', label: 'próbki' }] },
    { id: 'mapa', label: 'Mapa', kind: 'choice', default: 'wartosc', options: [{ value: 'wartosc', label: 'wartość' }, { value: 'dolna', label: 'dolna granica' }, { value: 'powt', label: 'powtarzalność' }] },
    { id: 'komorka', label: 'Komórka', kind: 'choice', default: 'B', options: SPOTS.map((sp) => ({ value: sp, label: sp })) },
    { id: 'widok', label: 'Widok', kind: 'choice', default: 'ukos', options: [{ value: 'ukos', label: 'z ukosa' }, { value: 'gora', label: 'z góry' }] },
  ],
  init: (env: Env): SandboxState => {
    const p = env.params;
    const opts: WorldOptions = { sessions: Math.round(num(p.sesje, N_SESSIONS)), samples: num(p.probki, SAMPLES), alpha: num(p.tlo, BG_ALPHA), aMean: num(p.konsola, A_MEAN), eCount: Math.round(num(p.schody, E_COUNT)) };
    const resamples = num(p.powt, RESAMPLES), unit: Unit = p.jednostka === 'probki' ? 'probki' : 'sesje';
    const st = mapStats(env.seed, opts, resamples, unit), spots = spotCells(st.value);
    const spot = (SPOTS as readonly string[]).includes(String(p.komorka)) ? (String(p.komorka) as Spot) : 'B';
    const d = dominanceOf(worldOf(env.seed, opts), spots[spot]);
    const map: MapKind = p.mapa === 'dolna' || p.mapa === 'powt' ? p.mapa : 'wartosc';
    return { opts, resamples, unit, map, spot, st, spots, contributors: d.contributors, top: Number.isFinite(d.top) ? d.top : 0 };
  },
  view: (d: SandboxState, env: Env): SceneSpec => {
    const { st } = d, top = env.params.widok === 'gora';
    const head = d.unit === 'probki' ? 'Bootstrap po próbkach (zła jednostka). ' : 'Bootstrap po sesjach. ';
    const info = (c: number): string => `${pct2(st.value[c])} czasu; przedział ${range2(st.lower[c], st.upper[c])}; powtarzalność ${fix2(st.rep[c])}`;
    if (d.map === 'powt')
      return mapScene({ bars: st.rep, spots: d.spots, axisTop: 1, toAxis: 1, axisTitle: 'powtarzalność', top, info, caption: `${head}Wysokość = odsetek map bootstrapowych z komórką ponad progiem.` });
    if (d.map === 'dolna')
      return mapScene({ bars: st.lower.map((v) => Math.max(0, v)), plane: TYPICAL, spots: d.spots, axisTop: axisTopOf(st.value), axisTitle: 'dolna granica [%]', top, info, caption: `${head}Wysokość = dolna granica przedziału. Płaszczyzna = typowa komórka.` });
    return mapScene({ bars: st.value, sleeves: { lower: st.lower, upper: st.upper }, plane: HOT, spots: d.spots, axisTop: axisTopOf(st.upper), top, info, caption: `${head}Rękaw = przedział 95%. Płaszczyzna = próg 2 × typowa komórka.` });
  },
  readouts: (d: SandboxState): Readout[] => {
    const c = d.spots[d.spot], st = d.st, n = d.opts.sessions ?? N_SESSIONS;
    return [
      { label: `wartość ${d.spot}`, text: pct2(st.value[c]), value: st.value[c] },
      { label: `błąd ${d.spot} [punkty procentowe]`, text: fmtFixed(st.se[c] * 100, 2), value: st.se[c] * 100, tag: 'niepewnosc' },
      { label: `przedział 95% ${d.spot}`, text: range2(st.lower[c], st.upper[c]), tag: 'niepewnosc' },
      { label: `powtarzalność ${d.spot}`, text: fix2(st.rep[c]), value: st.rep[c], tag: 'prog', strong: true },
      { label: 'sesje z wkładem w komórkę', text: `${fmtInt(d.contributors)} z ${fmtInt(n)}` },
      { label: 'największa dominacja jednej sesji', text: `${fmtFixed(d.top * 100, 0)}%`, value: d.top },
      { label: 'powtórzeń bootstrapu', text: fmtInt(d.resamples), value: d.resamples },
    ];
  },
  intro:
    'Wybierz komórkę i patrz na odczyty. Ustaw 200 sesji: rękaw D się zwęża i D spada pod próg, a B (jedna sesja) ginie w tle. Przełącz jednostkę losowania na próbki: rękawy D i B prawie znikają, choć dane są te same.',
};
