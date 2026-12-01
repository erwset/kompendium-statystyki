/**
 * Lekcja 3.13 — piaskownica: wykładnik ogona (0,8–3), minimum (1–100), liczba użytkowników (100–100 000, skala logarytmiczna),
 * ułamek czołówki (0,1–50%), oś histogramu (liniowa / logarytmiczna), ziarno.
 * Użytkownicy: te same liczby losowe co w krokach (pierwsze n z listy strumienia STREAM_USERS); aktywność = minimum × (1 − u)^(−1/wykładnik).
 * Przy ustawieniach domyślnych (1,16; 20; 1 000; 1%) piaskownica pokazuje więc dokładnie tę grupę, którą widać w krokach 2–5.
 * Akcja „20 powtórzeń”: 20 nowych losowań tej samej wielkości, każde z udziałem czołówki (chmura punktów na krzywej udziału).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { mean, median } from '../../stats/describe';
import {
  ALPHA, MIN, POOL_N, STREAM_SB_REP, STREAM_USERS, WORLDS, activities, meanPareto, medianPareto, prefixSums, sortedDesc, survivalPoints, tailIndex, thinRanks, topCount, topCurve,
  topShare, topShareTheory, uniforms,
} from './model';
import { BL, BR, TOP_CLOUD, histActors, label, labelsActor, lorenzActors, logLogActors, medianOf, scene, theoryMarks, title, toSeries } from './scene';

export interface SbState {
  alpha: number;
  min: number;
  n: number;
  f: number;
  log: boolean;
  /** Aktywność użytkowników od najaktywniejszego. */
  xs: Float64Array;
  /** Udziały czołówki w kolejnych powtórzeniach (puste przed akcją). */
  cloud: number[];
}

export const SB = {
  alpha: { min: 0.8, max: 3, step: 0.02 },
  min: { min: 1, max: 100, step: 1 },
  n: [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000],
  f: { min: 0.1, max: 50, step: 0.1, default: 1 },
};
const term = (l: string, value: number, text: string, tag?: string): LiveFormula['result'] => ({ label: l, value, text, ...(tag ? { tag } : {}) });
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const pctF = (f: number): string => `${fmtNum(f * 100, 1)}%`;

function view(s: SbState): SceneSpec {
  const d = s.xs;
  const topN = topCount(s.n, s.f);
  const cut = d[topN - 1];
  const prefix = prefixSums(d);
  const xMax = 1000 * s.min;
  const h = histActors({ id: 'hist', box: TOP_CLOUD, x: d, min: s.min, log: s.log, grow: 1, topFrom: cut, marks: theoryMarks(s.alpha, s.min) });
  const lz = lorenzActors({
    box: BL,
    data: topCurve(d, prefix, 40),
    alpha: s.alpha,
    grow: 1,
    marks: [{ f: topN / s.n, share: prefix[topN] / prefix[s.n], color: 'orange' }],
    cloud: s.cloud.length > 0 ? { at: topN / s.n, shares: s.cloud } : undefined,
  });
  const ll = logLogActors({ box: BR, xMax, min: s.min, series: [toSeries('pkt', survivalPoints(d, thinRanks(s.n)), s.n, s.f, 'blue')], alpha: s.alpha, marks: theoryMarks(s.alpha, s.min) });
  let outside = 0;
  for (let i = 0; i < d.length && d[i] >= xMax; i++) outside++;
  const labels: LabelItem[] = [
    ...h.labels,
    ...lz.labels,
    title('sb-t1', -5.2, 9.65, `${fmtInt(s.n)} użytkowników: histogram aktywności`),
    title('sb-t2', -10.8, 0.55, 'krzywa udziału czołówki'),
    title('sb-t3', 0.3, 0.55, 'wykres log–log'),
    label('sb-l0', [BR.x1, BR.y1 - 0.3, 0], `pomarańczowe: czołówka, ${fmtInt(topN)} z ${fmtInt(s.n)}`, { style: 'muted', anchor: 'right', color: 'orange' }),
    label('sb-l1', [BR.x1, BR.y1 - 0.9, 0], `prosta: wykładnik ${fmtNum(s.alpha, 2)}`, { style: 'muted', anchor: 'right', color: 'ink' }),
  ];
  if (outside > 0) labels.push(label('sb-poza', [BR.x1, BR.y0 + 0.3, 0], `${fmtInt(outside)} poza wykresem (≥ ${fmtInt(xMax)})`, { style: 'muted', anchor: 'right' }));
  if (s.cloud.length > 0) labels.push(label('sb-chmura', [BL.x1, BL.y0 + 2.5, 0], `${fmtInt(s.cloud.length)} powtórzeń: od ${fmtPct(Math.min(...s.cloud))} do ${fmtPct(Math.max(...s.cloud))}`, { style: 'muted', anchor: 'right', color: 'blue' }));
  return scene([...h.actors, ...lz.actors, ...ll, labelsActor(labels)], 'Góra: histogram. Dół: krzywa udziału czołówki i wykres log–log tej samej grupy; pionowe linie to mediana i średnia ze wzoru.');
}

const clampF = (v: number): number => Math.round(clamp(v, SB.f.min, SB.f.max) * 10) / 10;

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'alfa', label: 'Wykładnik ogona', kind: 'slider', default: ALPHA, min: SB.alpha.min, max: SB.alpha.max, step: SB.alpha.step, format: (v) => fmtNum(v, 2) },
    { id: 'min', label: 'Minimum (interakcji w tygodniu)', kind: 'slider', default: MIN, min: SB.min.min, max: SB.min.max, step: SB.min.step, format: (v) => fmtInt(v) },
    { id: 'n', label: 'Liczba użytkowników', kind: 'slider', default: POOL_N, values: SB.n, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'ulamek', label: 'Ułamek czołówki', kind: 'slider', default: SB.f.default, min: SB.f.min, max: SB.f.max, step: SB.f.step, format: (v) => `${fmtNum(v, 1)}%` },
    { id: 'log', label: 'Oś histogramu logarytmiczna', kind: 'toggle', default: false },
  ],
  intro: 'Domyślnie widzisz tę samą grupę co w krokach 2–5. Sprawdź trzy rzeczy: ustaw wykładnik poniżej 1 i zobacz, że średnia „nie istnieje”; zwiększ liczbę użytkowników i patrz, jak rośnie udział 1% przy tym samym wykładniku; kliknij „20 powtórzeń”, żeby zobaczyć rozrzut udziału czołówki.',
  init(env) {
    const alpha = clamp(num(env.params.alfa, ALPHA), SB.alpha.min, SB.alpha.max);
    const min = clamp(num(env.params.min, MIN), SB.min.min, SB.min.max);
    const n = Math.round(num(env.params.n, POOL_N));
    return { alpha, min, n, f: clampF(num(env.params.ulamek, SB.f.default)) / 100, log: env.params.log === true, xs: sortedDesc(activities(uniforms(env.rng(STREAM_USERS), n), n, alpha, min)), cloud: [] };
  },
  view,
  readouts(s): Readout[] {
    const d = s.xs;
    const m = meanPareto(s.alpha, s.min);
    const topFrac = pctF(s.f);
    const total = prefixSums(d)[d.length];
    const shareData = topShare(d, s.f);
    const shareTheory = topShareTheory(s.f, s.alpha);
    const out: Readout[] = [
      Number.isFinite(m) ? { label: 'średnia ze wzoru', text: fmtFixed(m, 1), value: m, tag: 'srednia' } : { label: 'średnia ze wzoru', text: 'nie istnieje (wykładnik nie większy niż 1)', tag: 'srednia' },
      { label: 'średnia z danych', text: fmtFixed(mean(d), 1), value: mean(d), tag: 'srednia' },
      { label: 'mediana ze wzoru', text: fmtFixed(medianPareto(s.alpha, s.min), 1), value: medianPareto(s.alpha, s.min), tag: 'mediana' },
      { label: 'mediana z danych', text: fmtFixed(median(d), 1), value: median(d), tag: 'mediana' },
      s.alpha > 1
        ? { label: `udział najaktywniejszych ${topFrac} ze wzoru`, text: fmtPct(shareTheory, 1), value: shareTheory, tag: 'czolowka', strong: true }
        : { label: `udział najaktywniejszych ${topFrac} ze wzoru`, text: 'cały ruch w granicy (wykładnik nie większy niż 1)', tag: 'czolowka', strong: true },
      { label: `udział najaktywniejszych ${topFrac} z danych (${fmtInt(topCount(s.n, s.f))} z ${fmtInt(s.n)})`, text: fmtPct(shareData, 1), value: shareData, tag: 'czolowka', strong: true },
      { label: 'wykładnik z danych', text: fmtFixed(tailIndex(d, s.min), 2), value: tailIndex(d, s.min), strong: true },
      { label: 'udział największego użytkownika w sumie', text: fmtPct(d[0] / total, 1), value: d[0] / total },
    ];
    if (s.cloud.length > 0) {
      const mc = medianOf(s.cloud);
      out.push({ label: `mediana udziału czołówki w ${fmtInt(s.cloud.length)} powtórzeniach`, text: fmtPct(mc, 1), value: mc, tag: 'czolowka', strong: true });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const d = s.xs;
    const total = d.reduce((a, v) => a + Math.log(v / s.min), 0);
    const alphaData = tailIndex(d, s.min);
    const out: LiveFormula[] = [
      {
        result: term('wykładnik z danych', alphaData, fmtFixed(alphaData, 2)),
        expr: [term('liczba użytkowników', s.n, fmtInt(s.n)), '/', term('suma ln(aktywność / minimum)', total, fmtFixed(total, 2))],
      },
    ];
    if (s.alpha > 1) {
      out.push({
        result: term(`udział najaktywniejszych ${pctF(s.f)} ze wzoru`, topShareTheory(s.f, s.alpha), fmtPct(topShareTheory(s.f, s.alpha), 1), 'czolowka'),
        expr: [term('ułamek', s.f, fmtNum(s.f, 3)), 'do potęgi', '(', '1', '−', '1', '/', term('wykładnik ogona', s.alpha, fmtFixed(s.alpha, 2)), ')'],
      });
    }
    return out;
  },
  actions: [
    {
      id: 'powtorzenia',
      label: `${fmtInt(WORLDS)} powtórzeń`,
      progress: (s) => s.cloud.length / WORLDS,
      *run(s, env) {
        const parent = env.rng(STREAM_SB_REP);
        const shares: number[] = [];
        for (let k = 0; k < WORLDS; k++) {
          const x = activities(uniforms(parent.fork(), s.n), s.n, s.alpha, s.min);
          shares.push(topShare(x, s.f));
          yield { ...s, cloud: [...shares] };
        }
        return { ...s, cloud: shares };
      },
    },
  ],
};
