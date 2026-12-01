/**
 * Lekcja 3.16 — piaskownica: wybierasz miarę (wynik z, suma kwadratów, t, F), dane (normalne albo log-normalne),
 * liczbę sesji w grupie, prawdziwe odchylenie i liczbę powtórzeń. Histogram, odsetki za granicami i średnia z odchyleniem miary
 * pokazują dane obok wzoru (scipy / rozkłady z src/stats). Ustawienia domyślne (t, 5 sesji, 1,5 ms, 10 000 powtórzeń, dane normalne)
 * to te same sesje, co w kroku z t.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, NO_VALUE } from '../../engine/format';
import type { Color, Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { fQuantile, fPdf, chi2Pdf, normalSf, tPdf } from '../../stats/dist';
import { normalPdf } from '../../stats/prob';
import {
  LOG_SIGMA,
  SANDBOX,
  Z_LIMIT,
  chiDomain,
  chiTheory,
  countAbove,
  countAbs,
  countBelow,
  fTheory,
  meanOf,
  round,
  sdOf,
  simulate,
  stepNo,
  tTheory,
  type Kind,
  type Measure,
  type Sim,
} from './model';
import { BOX_S, STEP_CAM, TOP, plainHistScene, pct1, sesji, term, type Curve, type Marker, type PlainHist } from './scene';

type D = Sim;
const BIG_N = 30;
const TH_DEF = tTheory(SANDBOX.n - 1);

const F2 = (x: number): string => fmtFixed(x, 2);
const F3 = (x: number): string => fmtFixed(x, 3);
const T_Z = fmtNum(Z_LIMIT, 2);
const T_DF = (df: number): string => fmtCount(df, 'stopień swobody', 'stopnie swobody', 'stopni swobody');
const P_NORMAL = 2 * normalSf(Z_LIMIT);
const MEASURES: Measure[] = ['z', 'chi2', 't', 'f'];
const KINDS: Kind[] = ['normalne', 'lognormalne'];
const bell: Curve = { key: 'dzwon', f: (x) => normalPdf(x, 0, 1), color: 'muted', dashed: true, tag: 'dzwon' };
const mk = (key: string, value: number, text: string, row: number, color: Color = 'muted', tag?: string): Marker => ({ key, value, text, row, color, tag });

const num = (v: unknown, def: number, lo: number, hi: number): number => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def;
};
const isMeasure = (v: unknown): v is Measure => MEASURES.includes(v as Measure);
const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);

/** Rachunek teoretyczny wybranej miary: granica, szansa poza ±1,96, średnia i odchylenie (NaN, gdy nie istnieją). */
export interface Theory {
  limit: number;
  outside196: number | null;
  outsideLimit: number;
  mean: number;
  sd: number;
  df: number;
  dfB: number;
}
export function theoryOf(measure: Measure, n: number, nB: number): Theory {
  const df = n - 1;
  const dfB = nB - 1;
  if (measure === 'z') return { limit: Z_LIMIT, outside196: P_NORMAL, outsideLimit: P_NORMAL, mean: 0, sd: 1, df, dfB };
  if (measure === 't') {
    const th = tTheory(df);
    return { limit: th.limit, outside196: th.outside, outsideLimit: 0.05, mean: df > 1 ? 0 : NaN, sd: th.sd, df, dfB };
  }
  if (measure === 'chi2') {
    const th = chiTheory(df);
    return { limit: th.limit, outside196: null, outsideLimit: 0.05, mean: th.mean, sd: th.sd, df, dfB };
  }
  const th = fTheory(df, dfB);
  return { limit: th.limit, outside196: null, outsideLimit: 0.05, mean: th.mean, sd: th.sd, df, dfB };
}

const fDomain = (d1: number, d2: number): { hi: number; w: number } => {
  const hi = Math.min(6, Math.max(2, Math.ceil(fQuantile(0.995, d1, d2) * 2) / 2));
  return { hi, w: hi / 48 };
};

/** Konfiguracja histogramu dla symulacji. */
export function cfgOf(sim: Sim): PlainHist {
  const th = theoryOf(sim.measure, sim.n, sim.nB);
  const key = `${sim.measure}-${sim.kind}-${sim.n}-${sim.nB}-${sim.reps}`;
  const base = { key, values: sim.values };
  if (sim.measure === 'z' || sim.measure === 't') {
    const isT = sim.measure === 't';
    const beyond = (lo: number, hi: number): boolean => lo >= Z_LIMIT - 1e-9 || hi <= -Z_LIMIT + 1e-9;
    const curves: Curve[] = isT ? [{ key: 't', f: (x) => tPdf(x, th.df), color: 'ink', tag: 't' }, bell] : [{ key: 'dzwon-ink', f: (x) => normalPdf(x, 0, 1), color: 'ink', tag: 'dzwon' }];
    const markers: Marker[] = [mk('z-', -Z_LIMIT, fmtFixed(-Z_LIMIT, 2), 0), mk('z+', Z_LIMIT, fmtFixed(Z_LIMIT, 2), 0)];
    if (isT) markers.push(mk('l-', -th.limit, F3(-th.limit), 1, 'ink'), mk('l+', th.limit, F3(th.limit), 1, 'ink'));
    return { ...base, domain: [-6, 6], width: 0.25, collect: true, cuts: [-Z_LIMIT, Z_LIMIT], orange: beyond, curves, markers, xTicks: [-6, -4, -2, 0, 2, 4, 6], xTitle: isT ? `t (${T_DF(th.df)})` : 'wynik z średniej (znane odchylenie)', unit: isT ? 't' : 'wynik z' };
  }
  if (sim.measure === 'chi2') {
    const { lo, hi, w } = chiDomain(th.df);
    const ticks: number[] = [];
    const step = hi - lo > 40 ? 10 : hi - lo > 16 ? 5 : hi - lo > 8 ? 2 : 1;
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(v);
    return {
      ...base,
      domain: [lo, hi],
      width: w,
      collect: false,
      cuts: [th.limit],
      orange: (a) => a >= th.limit - 1e-9,
      curves: [{ key: 'chi', f: (x) => chi2Pdf(x, th.df), color: 'ink', tag: 'chi' }],
      markers: [mk('sr', th.mean, `średnia ${fmtInt(th.mean)}`, 1, 'accent'), mk('gr', th.limit, `granica 5%: ${F2(th.limit)}`, 2, 'ink')],
      xTicks: ticks,
      xTitle: `suma kwadratów wyników z (${fmtCount(th.df, 'składnik', 'składniki', 'składników')})`,
      unit: 'suma',
    };
  }
  const { hi, w } = fDomain(th.df, th.dfB);
  const markers: Marker[] = [mk('gr', th.limit, F2(th.limit), 1, 'ink')];
  if (Number.isFinite(th.mean)) markers.push(mk('sr', th.mean, `średnia ${F2(th.mean)}`, 2, 'accent'));
  return {
    ...base,
    domain: [0, hi],
    width: w,
    collect: true,
    cuts: [th.limit],
    orange: (a) => a >= th.limit - 1e-9,
    curves: [{ key: 'f', f: (x) => fPdf(x, th.df, th.dfB), color: 'ink', tag: 'f' }],
    markers,
    xTicks: Array.from({ length: Math.floor(hi) + 1 }, (_, i) => i),
    xTitle: 'F = wariancja grupy A / wariancja grupy B',
    unit: 'F',
  };
}

const TITLE: Record<Measure, string> = { z: 'Wynik z średniej: odchylenie znane', chi2: 'Suma kwadratów wyników z', t: 'Wynik t: odchylenie z próby', f: 'Iloraz dwóch wariancji: F' };

export function sandboxView(sim: Sim): SceneSpec {
  const kind = sim.kind === 'lognormalne' ? ' · dane log-normalne' : ' · dane normalne';
  const legend = `${fmtInt(sim.reps)} powtórzeń${kind} · krzywa: teoria · pomarańczowe: za granicą`;
  const group = sim.measure === 'f' ? `dwóch grup (${fmtInt(sim.n)} i ${fmtInt(sim.nB)} sesji)` : fmtCountCase(sim.n, 'sesji', 'sesji');
  return plainHistScene(cfgOf(sim), STEP_CAM, BOX_S, TOP, TITLE[sim.measure], legend, `Histogram miary dla ${group}: słupki z symulacji, krzywa ze wzoru.`);
}

function dataLine(sim: Sim): { beyond196: number | null; beyondLimit: number; below: number | null; above: number | null } {
  const th = theoryOf(sim.measure, sim.n, sim.nB);
  const v = sim.values;
  const R = sim.reps;
  if (sim.measure === 'z' || sim.measure === 't') {
    return { beyond196: countAbs(v, Z_LIMIT) / R, beyondLimit: countAbs(v, th.limit) / R, below: countBelow(v, -th.limit) / R, above: countAbove(v, th.limit) / R };
  }
  return { beyond196: null, beyondLimit: countAbove(v, th.limit) / R, below: null, above: null };
}

const shown = (data: number, theory: number, digits = 2): string => (Number.isFinite(theory) ? `${fmtFixed(data, digits)} (wzór ${fmtFixed(theory, digits)})` : `${fmtFixed(data, digits)} (wzór: nie istnieje)`);

export function sandboxReadouts(sim: Sim): Readout[] {
  const th = theoryOf(sim.measure, sim.n, sim.nB);
  const dl = dataLine(sim);
  const sided = sim.measure === 'z' || sim.measure === 't';
  const clipped = sim.reps < sim.wanted;
  const out: Readout[] = [
    { label: `Poza ±${T_Z}`, text: dl.beyond196 === null || th.outside196 === null ? 'nie dotyczy tej miary' : `${pct1(dl.beyond196)} (wzór ${pct1(th.outside196)})`, tag: 'alarm' },
    {
      label: sided ? `Poza granicą z tablicy (±${F3(th.limit)})` : `Powyżej granicy z tablicy (${F3(th.limit)})`,
      text: `${pct1(dl.beyondLimit)} (wzór ${pct1(th.outsideLimit)})`,
      tag: 'alarm',
      strong: true,
    },
  ];
  if (sided && dl.below !== null && dl.above !== null) out.push({ label: 'Za granicą z dołu / z góry', text: `${pct1(dl.below)} / ${pct1(dl.above)}`, tag: 'alarm' });
  out.push({ label: 'Granica 95% (za nią 5%)', text: F3(th.limit), value: round(th.limit, 3), tag: 'granica' });
  const m = meanOf(sim.values);
  const s = sdOf(sim.values);
  out.push({ label: 'Średnia miary: dane (wzór)', text: Number.isFinite(m) ? shown(m, th.mean) : NO_VALUE });
  out.push({ label: 'Odchylenie miary: dane (wzór)', text: Number.isFinite(s) ? shown(s, th.sd) : NO_VALUE });
  out.push({ label: 'Powtórzeń', text: clipped ? `${fmtInt(sim.reps)} (suwak: ${fmtInt(sim.wanted)}; przy tylu sesjach liczymy najwyżej tyle)` : fmtInt(sim.reps) });
  return out;
}

export function sandboxFormulas(sim: Sim): LiveFormula[] {
  const th = theoryOf(sim.measure, sim.n, sim.nB);
  const out: LiveFormula[] = [];
  if (sim.measure === 'f') {
    out.push({ result: term('stopnie swobody grupy B', th.dfB, fmtInt(th.dfB)), expr: [term('liczba sesji w grupie B', sim.nB, fmtInt(sim.nB)), '−', '1'] });
    if (th.dfB > 2) out.push({ result: term('średnia F', round(th.mean, 2), F2(th.mean)), expr: [term('stopnie swobody grupy B', th.dfB, fmtInt(th.dfB)), '/', term('(stopnie swobody grupy B − 2)', th.dfB - 2, fmtInt(th.dfB - 2))] });
    return out;
  }
  out.push({ result: term('stopnie swobody', th.df, fmtInt(th.df)), expr: [term('liczba sesji', sim.n, fmtInt(sim.n)), '−', '1'] });
  if (sim.measure === 'chi2') out.push({ result: term('odchylenie sumy', round(th.sd, 2), F2(th.sd)), expr: ['√', '(', '2', '×', term('stopnie swobody', th.df, fmtInt(th.df)), ')'] });
  else if (sim.measure === 't' && th.df > 2) out.push({ result: term('odchylenie t', round(th.sd, 2), F2(th.sd)), expr: ['√', '(', term('stopnie swobody', th.df, fmtInt(th.df)), '/', term('(stopnie swobody − 2)', th.df - 2, fmtInt(th.df - 2)), ')'] });
  return out;
}

export const sandbox: Demo<D> = {
  params: [
    { id: 'miara', label: 'Miara', kind: 'choice', default: 't', options: [{ value: 'z', label: 'wynik z (znane odchylenie)' }, { value: 'chi2', label: 'suma kwadratów' }, { value: 't', label: 't' }, { value: 'f', label: 'F' }] },
    { id: 'dane', label: 'Dane', kind: 'choice', default: 'normalne', options: [{ value: 'normalne', label: 'normalne' }, { value: 'lognormalne', label: `log-normalne (σ ${fmtNum(LOG_SIGMA, 1)})` }] },
    { id: 'sesje', label: 'Liczba sesji w grupie', kind: 'slider', default: SANDBOX.n, min: SANDBOX.nMin, max: SANDBOX.nMax, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'odchylenie', label: 'Odchylenie prawdziwe', help: 'Sesje różnią się między sobą o tyle milisekund. Miary dzielą przez odchylenie, więc histogramy się od niego nie zmieniają.', kind: 'slider', default: SANDBOX.sigma, min: SANDBOX.sigmaMin, max: SANDBOX.sigmaMax, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'sesjeB', label: 'Druga grupa (dla F)', help: 'Liczba sesji w drugiej grupie. Działa tylko przy mierze F.', kind: 'slider', default: SANDBOX.nB, min: SANDBOX.nMin, max: SANDBOX.nMax, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'powtorzenia', label: 'Liczba powtórzeń', kind: 'slider', default: SANDBOX.reps, min: SANDBOX.repsMin, max: SANDBOX.repsMax, values: [1000, 2000, 5000, 10_000, 20_000, 50_000], scale: 'log', format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const measure = isMeasure(env.params.miara) ? env.params.miara : 't';
    const kind = isKind(env.params.dane) ? env.params.dane : 'normalne';
    return simulate(
      env,
      measure,
      kind,
      Math.round(num(env.params.sesje, SANDBOX.n, SANDBOX.nMin, SANDBOX.nMax)),
      Math.round(num(env.params.sesjeB, SANDBOX.nB, SANDBOX.nMin, SANDBOX.nMax)),
      num(env.params.odchylenie, SANDBOX.sigma, SANDBOX.sigmaMin, SANDBOX.sigmaMax),
      Math.round(num(env.params.powtorzenia, SANDBOX.reps, SANDBOX.repsMin, SANDBOX.repsMax)),
    );
  },
  view: (s) => sandboxView(s),
  formulas: (s) => sandboxFormulas(s),
  readouts: (s) => sandboxReadouts(s),
  intro: `Wybierz miarę i patrz, ile wyników wypada za granicą. Ustawienia domyślne (t, ${sesji(SANDBOX.n)}, dane normalne) powtarzają krok ${fmtInt(stepNo('t'))}. Zmień liczbę sesji na ${fmtInt(BIG_N)}: granica z tablicy spada z ${F3(TH_DEF.limit)} do ${F3(tTheory(BIG_N - 1).limit)}, czyli blisko ${T_Z}. Przełącz dane na log-normalne: wyniki za granicą lecą głównie z jednej strony (odczyt „z dołu / z góry”). Zmiana prawdziwego odchylenia nie rusza histogramu, bo miary dzielą przez odchylenie. Przy mierze F ustaw też drugą grupę.`,
};
