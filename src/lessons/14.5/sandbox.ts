/**
 * Piaskownica 14.5 i pokazy z niej (pułapki, zadanie 3): jeden losowany tydzień (n sesji, braki wybranym mechanizmem),
 * cztery metody na drabinie przedziałów, akcja „100 tygodni” liczy pokrycie. `makeSimDemo` składa wersje z mniejszą
 * liczbą suwaków: pułapki i zadania pokazują samą drabinę (układ zwarty).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FormulaTerm, ParamDef, Readout } from '../../engine/types';
import {
  MEAN_STRONG, MNAR_STRENGTH, SIM_DEFAULT, STREAM_SAND, STREAM_WEEKS, WEEKS, analyse, binCounts, coverageOf, drawWeek, roundTo, sdWeakOf, simTruth, simulateWeek,
  weeksFor, type Analysis, type Coverage, type Interval, type Mechanism, type SimConfig, type WeekStats,
} from './model';
import { intervalText, ms, niceCeil, sceneOf, type HistData, type Layout, type RowSpec } from './scene';

export interface SimState {
  cfg: SimConfig; delta: number; method: string; truth: number; target: Float64Array; missingRows: number[]; a: Analysis;
  msMax: number; yMax: number; weeks: WeekStats[] | null;
}

export const P_MECH: ParamDef = { id: 'mechanism', label: 'Mechanizm braków', kind: 'choice', default: 'MAR', options: [
  { value: 'MCAR', label: 'zupełnie losowe' }, { value: 'MAR', label: 'zależne od sprzętu' }, { value: 'MNAR', label: 'zależne od samej wartości' }] };
export const P_RATE_WEAK: ParamDef = { id: 'rateWeak', label: 'Braki przy słabym sprzęcie', kind: 'slider', default: SIM_DEFAULT.rateWeak, min: 0, max: 0.7, step: 0.05, format: (v) => fmtPct(v) };
export const P_RATE_STRONG: ParamDef = { id: 'rateStrong', label: 'Braki przy mocnym sprzęcie', kind: 'slider', default: SIM_DEFAULT.rateStrong, min: 0, max: 0.7, step: 0.05, format: (v) => fmtPct(v) };
export const P_DIFF: ParamDef = { id: 'diff', label: 'Słaby sprzęt wolniejszy o', kind: 'slider', default: SIM_DEFAULT.diff, min: 0, max: 25, step: 1, format: (v) => `${fmtNum(v)} ms` };
export const P_M: ParamDef = { id: 'm', label: 'Liczba wersji', kind: 'slider', default: SIM_DEFAULT.m, min: 2, max: 50, step: 1, format: (v) => fmtInt(v) };
export const P_DELTA: ParamDef = { id: 'delta', label: 'Brakujące gorsze o', kind: 'slider', default: 0, min: -5, max: 15, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` };
export const P_N: ParamDef = { id: 'n', label: 'Liczba sesji', kind: 'slider', default: SIM_DEFAULT.n, min: 200, max: 5000, step: 100, scale: 'log', values: [200, 500, 1000, 2000, 5000], format: (v) => fmtInt(v) };
export const P_METHOD: ParamDef = { id: 'method', label: 'Metoda w górnym pasie', kind: 'choice', default: 'wielokrotne', options: [
  { value: 'pelne', label: 'pełne wiersze' }, { value: 'srednia', label: 'wstawienie średniej' }, { value: 'model', label: 'wstawienie z modelu' }, { value: 'wielokrotne', label: 'wielokrotne uzupełnianie (pierwsza wersja)' }] };

const METHOD_NAMES = { cc: 'pełne wiersze', mean: 'wstawienie średniej', model: 'wstawienie z modelu', mi: 'wielokrotne uzupełnianie' } as const;
type Fixed = Partial<SimConfig> & { delta?: number; method?: string };
const pick = (env: { params: Record<string, number | boolean | string> }, def: ParamDef, fixed: Fixed): number | string => (env.params[def.id] ?? (fixed as Record<string, number | string>)[def.id] ?? def.default) as number | string;

function msMaxOf(diff: number): number { return Math.max(60, Math.ceil((MEAN_STRONG + diff + 5 * sdWeakOf(diff)) / 10) * 10); }
const term = (label: string, value: number, digits: number): FormulaTerm => ({ label, value, text: fmtFixed(value, digits) });

interface Options { params: ParamDef[]; fixed?: Fixed; intro: string; compact?: boolean; eager?: boolean; stream?: number; actions?: boolean }

export function makeSimDemo(o: Options): Demo<SimState> {
  const fixed = o.fixed ?? {}, stream = o.stream ?? STREAM_WEEKS;
  const init = (env: Parameters<Demo<SimState>['init']>[0]): SimState => {
    const cfg: SimConfig = { ...SIM_DEFAULT, ...fixed, mechanism: pick(env, P_MECH, fixed) as Mechanism, rateWeak: Number(pick(env, P_RATE_WEAK, fixed)), rateStrong: Number(pick(env, P_RATE_STRONG, fixed)),
      diff: Number(pick(env, P_DIFF, fixed)), m: Number(pick(env, P_M, fixed)), n: Number(pick(env, P_N, fixed)) };
    const r = env.rng(STREAM_SAND), week = drawWeek(cfg, r.fork()), a = analyse(week, cfg.m, r.fork(), true);
    const missingRows = Array.from(week.target, (v, i) => (Number.isFinite(v) ? -1 : i)).filter((i) => i >= 0);
    const msMax = msMaxOf(cfg.diff), visible = binCounts(week.target, null, msMax), spike = binCounts(a.data!.mean, missingRows, msMax);
    return { cfg, delta: Number(pick(env, P_DELTA, fixed)), method: String(pick(env, P_METHOD, fixed)), truth: simTruth(cfg), target: week.target, missingRows, a, msMax,
      yMax: niceCeil(Math.max(missingRows.length, ...visible.map((v, b) => v + spike[b]))), weeks: o.eager ? weeksFor(cfg, env, stream) : null };
  };

  const coverage = (d: SimState): Coverage | null => (d.weeks && d.weeks.length > 0 ? coverageOf(d.weeks, d.truth, d.delta) : null);
  const shiftOf = (d: SimState, i: Interval): Interval => { const s = d.delta * (d.a.missing / d.cfg.n); return { ...i, est: i.est + s, lo: i.lo + s, hi: i.hi + s }; };

  const rowsOf = (d: SimState): RowSpec[] => {
    const cov = coverage(d), note = (k: keyof Coverage['hits']): string | undefined => (cov ? `${fmtInt(cov.hits[k])}/${fmtInt(cov.weeks)}` : undefined);
    const mk = (key: 'cc' | 'mean' | 'model' | 'mi', color: RowSpec['color']): RowSpec => ({ key, name: METHOD_NAMES[key], est: d.a[key].est, lo: d.a[key].lo, hi: d.a[key].hi, color, note: note(key) });
    const rows = [mk('cc', 'blue'), mk('mean', 'orange'), mk('model', 'orange'), mk('mi', 'orange')];
    if (!o.compact) rows.push({ key: 'ipw', name: 'wagi', est: d.a.ipw, color: 'orange' });
    if (d.delta !== 0) {
      const s = shiftOf(d, d.a.mi);
      rows.push({ key: 'shift', name: `wielokrotne, brakujące +${fmtNum(d.delta, 1)} ms`, est: s.est, lo: s.lo, hi: s.hi, color: 'orange', note: note('shifted') });
    }
    return rows;
  };

  const histOf = (d: SimState): HistData => {
    const visible = binCounts(d.target, null, d.msMax), base = { visible, imputed: new Array<number>(visible.length).fill(0), pocket: 0, msMax: d.msMax, yMax: d.yMax };
    const data = d.a.data!;
    switch (d.method) {
      case 'pelne': return { ...base, pocket: d.missingRows.length };
      case 'srednia': return { ...base, imputed: binCounts(data.mean, d.missingRows, d.msMax) };
      case 'model': return { ...base, imputed: binCounts(data.model, d.missingRows, d.msMax) };
      default: return { ...base, imputed: binCounts(data.mi, d.missingRows, d.msMax, d.delta) };
    }
  };

  const view: Demo<SimState>['view'] = (d) => {
    const rows = rowsOf(d), all = [d.truth, ...rows.flatMap((r) => [r.lo ?? r.est, r.hi ?? r.est])];
    const domain: [number, number] = [Math.floor(Math.min(...all) - 0.5), Math.ceil(Math.max(...all) + 0.5)];
    const layout: Layout = { hist: o.compact ? null : histOf(d), rows, truth: d.truth, domain, compact: o.compact,
      caption: d.weeks && d.weeks.length > 0 ? 'Przy nazwie metody: w ilu tygodniach przedział objął prawdę.' : `Jeden losowy tydzień. Przycisk „${fmtInt(WEEKS)} tygodni” sprawdzi, ile przedziałów obejmuje prawdę.` };
    return sceneOf(layout);
  };

  const readouts: Demo<SimState>['readouts'] = (d) => {
    const cov = coverage(d), out: Readout[] = [{ label: 'prawda', text: ms(d.truth), tag: 'prawda', strong: true }];
    const sdText = (i: Interval): string => (Number.isFinite(i.sd) ? `, odchylenie ${ms(i.sd)}` : '');
    (['cc', 'mean', 'model', 'mi'] as const).forEach((k) => {
      const i = d.a[k];
      out.push({ label: METHOD_NAMES[k], text: `${ms(i.est)} ${intervalText(i.lo, i.hi)}${sdText(i)}`, strong: k === 'mi' });
      if (cov) out.push({ label: `pokrycie: ${METHOD_NAMES[k]}`, text: `${fmtInt(cov.hits[k])} z ${fmtInt(cov.weeks)} tygodni, średnia szerokość ${ms(cov.width[k])}` });
    });
    out.push({ label: 'rozrzut w wersji i między wersjami', text: `${fmtFixed(d.a.pooled.within, 4)} i ${fmtFixed(d.a.pooled.between, 4)}` });
    if (!o.compact) out.push({ label: 'średnia ważona (wagi)', text: ms(d.a.ipw) });
    if (d.delta !== 0) {
      const s = shiftOf(d, d.a.mi);
      out.push({ label: 'wielokrotne po przesunięciu', text: `${ms(s.est)} ${intervalText(s.lo, s.hi)}` });
      if (cov) out.push({ label: 'pokrycie po przesunięciu', text: `${fmtInt(cov.hits.shifted)} z ${fmtInt(cov.weeks)} tygodni` });
    }
    if (d.cfg.mechanism === 'MNAR') out.push({ label: 'siła zależności od wartości', text: `${fmtNum(d.cfg.mnarStrength ?? MNAR_STRENGTH)} (stała)` });
    else out.push({ label: 'odsetek braków w tym tygodniu', text: fmtPct(d.a.missing / d.cfg.n, 1) });
    return out;
  };

  const formulas: Demo<SimState>['formulas'] = (d) => {
    const p = d.a.pooled, factor = roundTo(1 + 1 / d.cfg.m, 4), within = roundTo(p.within, 4), between = roundTo(p.between, 4);
    return [{ result: term('niepewność łączna', roundTo(within + factor * between, 4), 4),
      expr: [term('rozrzut w wersji', within, 4), '+', term('mnożnik (1 + 1 / liczba wersji)', factor, 4), '×', term('rozrzut między wersjami', between, 4)] }];
  };

  const actions: Demo<SimState>['actions'] = o.actions === false || o.eager ? undefined : [{
    id: 'tygodnie', label: `${fmtInt(WEEKS)} tygodni`,
    run: function* (d, env) {
      const r = env.rng(stream), out: WeekStats[] = [];
      for (let w = 0; w < WEEKS; w++) {
        out.push(simulateWeek(d.cfg, r.fork()));
        if ((w + 1) % 10 === 0 && w + 1 < WEEKS) yield { ...d, weeks: [...out] };
      }
      return { ...d, weeks: out };
    },
    progress: (d) => (d.weeks?.length ?? 0) / WEEKS,
  }];

  return { params: o.params, init, view, formulas, readouts, actions, intro: o.intro };
}

export const sandbox: Demo<SimState> = makeSimDemo({
  params: [P_MECH, P_RATE_WEAK, P_RATE_STRONG, P_DIFF, P_M, P_DELTA, P_N, P_METHOD],
  intro: `Wybierz mechanizm braków i metodę, którą pokazuje górny pas. Przycisk „${fmtInt(WEEKS)} tygodni” powtarza cały tydzień sto razy i liczy, w ilu przedział objął prawdę. Przy braku zależnym od samej wartości spróbuj dobrać suwak „Brakujące gorsze o”. Przy braku zupełnie losowym i zależnym od wartości liczy się tylko średni odsetek braków z dwóch suwaków. Nowy tydzień: pole „Ziarno” pod sceną.`,
});
