/**
 * Lekcja 5.7 — piaskownica: przydział (suwaki albo gotowy), odchylenia w warstwach, metryka, mnożenie przez udział.
 * Błąd ze wzoru, rozrzut z 1 000 symulowanych prób i „ile sesji prostej próby daje ten sam błąd”.
 */
import { fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import type { Demo, Env, FormulaTerm, LiveFormula, Readout } from '../../engine/types';
import {
  BUDGET, CLASS_MS, CLASS_SD, CRASH, CRASH_SD, CRASH_TRUTH, H3, PROP, SHARES, STREAM_PROP, STREAM_SIM, TRUTH,
  allocate, drawStratified, frameVariance, splitBudget, sum3, simulate, unweightedCenter, type Drawn, type Metric, type SimResult, type Trio,
} from './model';
import { CLASS_LABELS, CRASH_AXIS, MS_AXIS, sceneOf, type Row } from './scene';

export interface SandboxState {
  alloc: Trio;
  trimmed: boolean;
  sds: Trio;
  metric: Metric;
  weighted: boolean;
  sample: Drawn;
  sim: SimResult;
}

/** Wielkości w jednostkach pokazu: ms albo punkty procentowe (awarie). */
export function unitsOf(metric: Metric, sds: readonly number[]): { S: Trio; means: Trio; truth: number; total: number; scale: number } {
  if (metric === 'czas') return { S: [...sds] as Trio, means: [...CLASS_MS] as Trio, truth: TRUTH, total: frameVariance(sds).total, scale: 1 };
  return { S: CRASH_SD.map((s) => s * 100) as Trio, means: CRASH.map((p) => p * 100) as Trio, truth: CRASH_TRUTH * 100, total: CRASH_TRUTH * (1 - CRASH_TRUTH) * 10_000, scale: 100 };
}

const partsOf = (alloc: readonly number[], S: readonly number[]): Trio => H3.map((h) => (SHARES[h] ** 2 * S[h] ** 2) / alloc[h]) as Trio;
export const seOf = (alloc: readonly number[], S: readonly number[], weighted: boolean): number =>
  weighted ? Math.sqrt(sum3(partsOf(alloc, S))) : Math.sqrt(sum3(H3.map((h) => alloc[h] * S[h] ** 2))) / sum3(alloc);
/** Błąd standardowy z jednostką: „0,322 ms” albo „2,65 punktu procentowego”. */
export const amountText = (x: number, metric: Metric): string =>
  metric === 'czas' ? `${fmtFixed(x, 3)} ms` : `${fmtFixed(x, 2)} ${plural(x, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;
const levelText = (x: number, metric: Metric): string => (metric === 'czas' ? `${fmtFixed(x, 2)} ms` : `${fmtFixed(x, 2)}%`);

function init(env: Env): SandboxState {
  const p = env.params;
  const sds = [Number(p.sd0), Number(p.sd1), Number(p.sd2)] as Trio;
  const metric = (p.metryka === 'awarie' ? 'awarie' : 'czas') as Metric;
  const mode = String(p.przydzial);
  let alloc: Trio, trimmed = false;
  if (mode === 'proporcjonalny') alloc = [...PROP] as Trio;
  else if (mode === 'optymalny') alloc = allocate('neyman', unitsOf(metric, sds).S);
  else ({ alloc, trimmed } = splitBudget(Number(p.n0), Number(p.n1)));
  return {
    alloc, trimmed, sds, metric, weighted: p.udzialy !== false,
    sample: drawStratified(env.rng(STREAM_PROP), alloc, sds),
    sim: simulate(env.rng(STREAM_SIM), alloc, sds, metric),
  };
}

function rows(s: SandboxState): Row[] {
  const u = unitsOf(s.metric, s.sds);
  const se = seOf(s.alloc, u.S, s.weighted);
  const srs = Math.sqrt(u.total / BUDGET);
  const simMean = (s.weighted ? s.sim.weightedMean : s.sim.rawMean) * u.scale, simSd = (s.weighted ? s.sim.weightedSd : s.sim.rawSd) * u.scale;
  const center = s.weighted ? u.truth : unweightedCenter(s.alloc, u.means);
  const est = s.metric === 'czas' ? (s.weighted ? sum3(H3.map((h) => SHARES[h] * s.sample.means[h])) : s.sample.raw) : null;
  const d = s.metric === 'czas' ? 3 : 2;
  return [
    { slot: 0, key: 'prosta', name: `prosta: ${fmtFixed(srs, d)}`, center: u.truth, half: 2 * srs, est: null },
    { slot: 1, key: 'ten', name: `ten przydział: ${fmtFixed(se, d)}`, center, half: 2 * se, est },
    { slot: 2, key: 'sym', name: `symulacja: ${fmtFixed(simSd, d)}`, center: simMean, half: 2 * simSd, est: null },
  ];
}

/** Czy zwykła średnia (bez udziałów) jest przy tym przydziale przesunięta względem prawdy (o co najmniej 0,005)? */
export function rawBiased(s: SandboxState): boolean {
  const u = unitsOf(s.metric, s.sds);
  return Math.abs(unweightedCenter(s.alloc, u.means) - u.truth) >= 0.005;
}

function formulas(s: SandboxState): LiveFormula[] {
  const u = unitsOf(s.metric, s.sds);
  const se = seOf(s.alloc, u.S, s.weighted);
  const d = s.metric === 'czas' ? 4 : 3;
  const out: LiveFormula[] = [];
  if (s.weighted) {
    const pt = partsOf(s.alloc, u.S).map((x) => Math.round(x * 10 ** d + 1e-7) / 10 ** d);
    const expr: Array<string | FormulaTerm> = ['√('];
    H3.forEach((h) => {
      if (h > 0) expr.push('+');
      expr.push({ label: `wkład: ${CLASS_LABELS[h]} (udział² × odchylenie² / liczba w próbie)`, value: pt[h], text: fmtFixed(pt[h], d), tag: `w${h}` });
    });
    expr.push(')');
    out.push({ result: { label: 'błąd standardowy ze wzoru', value: se, text: fmtFixed(se, d - 1), tag: 'ten' }, expr });
    const seShown = Number(fmtFixed(se, d - 1).replace(',', '.'));
    out.push({
      result: { label: 'prosta próba o tym samym błędzie', value: u.total / se ** 2, text: fmtInt(u.total / se ** 2) },
      expr: [{ label: 'wariancja w całej Arenie', value: u.total, text: fmtNum(u.total, 2) }, '/', { label: 'błąd standardowy', value: seShown, text: fmtFixed(seShown, d - 1), tag: 'ten' }, '²'],
      note: 'odchylenie całkowite² / błąd² — tyle sesji potrzebowałaby prosta próba',
    });
  } else {
    out.push({
      result: { label: 'gdzie się średnio ustawia średnia z całej próby', value: unweightedCenter(s.alloc, u.means), text: fmtFixed(unweightedCenter(s.alloc, u.means), 2), tag: 'ten' },
      expr: ['(', ...H3.flatMap((h): Array<string | FormulaTerm> => [
        ...(h > 0 ? ['+'] : []),
        { label: `liczba w próbie: ${CLASS_LABELS[h]}`, value: s.alloc[h], text: fmtInt(s.alloc[h]) }, '×',
        { label: `średnia: ${CLASS_LABELS[h]}`, value: u.means[h], text: fmtNum(u.means[h], 2), tag: `w${h}` },
      ]), ')', '/', { label: 'budżet', value: BUDGET, text: fmtInt(BUDGET) }],
      note: `prawda: ${levelText(u.truth, s.metric)}${rawBiased(s) ? '' : '; przy przydziale proporcjonalnym zwykła średnia równa się szacunkowi z udziałami'}`,
    });
  }
  return out;
}

function readouts(s: SandboxState): Readout[] {
  const u = unitsOf(s.metric, s.sds);
  const se = seOf(s.alloc, u.S, s.weighted);
  const simMean = (s.weighted ? s.sim.weightedMean : s.sim.rawMean) * u.scale, simSd = (s.weighted ? s.sim.weightedSd : s.sim.rawSd) * u.scale;
  const r: Readout[] = [
    { label: 'przydział (słaby / średni / mocny)', text: `${s.alloc.map((n) => fmtInt(n)).join(' / ')}${s.trimmed ? ' (średni przycięty, żeby mocny miał choć 1)' : ''}` },
    { label: 'błąd standardowy ze wzoru', text: amountText(se, s.metric), value: Number(fmtFixed(se, s.metric === 'czas' ? 3 : 2).replace(',', '.')), tag: 'ten', strong: true },
    { label: `rozrzut ${fmtInt(s.sim.trials)} symulowanych szacunków`, text: amountText(simSd, s.metric), tag: 'sym' },
    { label: `średnia ${fmtInt(s.sim.trials)} szacunków`, text: levelText(simMean, s.metric) },
    { label: 'prawda', text: levelText(u.truth, s.metric), tag: 'prawda' },
  ];
  r.push(s.weighted || !rawBiased(s)
    ? { label: 'ile sesji prostej próby daje ten sam błąd', text: `${fmtInt(u.total / se ** 2)} sesji` }
    : { label: 'ile sesji prostej próby daje ten sam błąd', text: 'nie dotyczy: przy tym przydziale zwykła średnia jest przesunięta' });
  return r;
}

const nFmt = (v: number): string => fmtInt(v);
const sdFmt = (v: number): string => `${fmtFixed(v, 1)} ms`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'przydzial', label: 'Przydział', kind: 'choice', default: 'reczny', options: [
      { value: 'reczny', label: 'z suwaków' }, { value: 'proporcjonalny', label: 'proporcjonalnie' }, { value: 'optymalny', label: 'optymalnie' }] },
    { id: 'n0', label: 'Próba: słaby', kind: 'slider', default: PROP[0], min: 1, max: BUDGET - 2, step: 1, format: nFmt },
    { id: 'n1', label: 'Próba: średni (mocny dostaje resztę)', kind: 'slider', default: PROP[1], min: 1, max: BUDGET - 2, step: 1, format: nFmt },
    { id: 'sd0', label: 'Odchylenie: słaby', kind: 'slider', default: CLASS_SD[0], min: 0.5, max: 12, step: 0.5, format: sdFmt },
    { id: 'sd1', label: 'Odchylenie: średni', kind: 'slider', default: CLASS_SD[1], min: 0.5, max: 12, step: 0.5, format: sdFmt },
    { id: 'sd2', label: 'Odchylenie: mocny', kind: 'slider', default: CLASS_SD[2], min: 0.5, max: 12, step: 0.5, format: sdFmt },
    { id: 'metryka', label: 'Metryka', kind: 'choice', default: 'czas', options: [{ value: 'czas', label: 'czas klatki' }, { value: 'awarie', label: 'odsetek awarii' }] },
    { id: 'udzialy', label: 'Mnóż średnie warstw przez udział', kind: 'toggle', default: true },
  ],
  init,
  view: (s) => sceneOf({
    mix: 1, sds: s.sds, sample: s.sample, counts: s.alloc,
    axis: s.metric === 'czas' ? MS_AXIS(TRUTH) : CRASH_AXIS(CRASH_TRUTH),
    rows: rows(s),
    caption: s.metric === 'czas'
      ? 'Wąsy: ± 2 błędy standardowe (ze wzoru) i ± 2 rozrzuty z symulacji.'
      : 'Klocki pokazują czas klatki; wąsy i odczyty dotyczą odsetka awarii.',
  }),
  formulas: (s) => formulas(s),
  readouts: (s) => readouts(s),
  intro: `Ustaw liczby sesji w warstwach suwakami (mocny dostaje resztę do ${fmtInt(BUDGET)}) albo wybierz przydział gotowy. Suwaki odchyleń działają dla czasu klatki. Do sprawdzenia: ustaw te same odchylenia we wszystkich warstwach i wybierz „optymalnie” — wyjdzie przydział proporcjonalny ${PROP.join(' / ')}.`,
};
