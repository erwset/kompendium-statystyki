/**
 * SZABLON KARTY TESTU — świat „bez efektu”: rozkład miary testowej z zaznaczonym ogonem, wynikiem i wartością p.
 *
 * Rozkład ciągły: krzywa (ink) + ewentualna krzywa porównawcza (przerywana, muted), ogony z cienkich pasków (accent).
 * Rozkład dyskretny: słupki (blueSoft), słupki „co najmniej tak skrajne” w kolorze accent.
 * Wynik: pionowa kreska accent z podpisem; dla dwóch stron — lustrzana przerywana kreska.
 * Gotowe rozkłady: tNull, normalNull, chi2Null, fNull. Ids aktorów: 'null-…' (stałe).
 */
import { chi2Pdf, fPdf, normalSf, tPdf, tQuantile } from '../../stats/dist';
import type { Alternative, TestResult } from '../../stats/htest';
import { fmtCount, fmtFixed, fmtNum, fmtP } from '../format';
import { linearScale } from '../scales';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../types';
import { valueAxis, type Band } from './layout';
import type { ContinuousNull, DiscreteNull, NullDistSpec } from './types';

const CURVE_POINTS = 161;
const SLIVERS = 120;

export const normalPdf = (x: number): number => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

/** Wspólna geometria pasa: oś wartości, skala gęstości. */
export interface NullFrame {
  band: Band;
  domain: [number, number];
  axisY: number;
  top: number;
  x: (v: number) => number;
  /** Wysokość nad osią dla gęstości (ciągły) albo szansy (dyskretny). */
  h: (density: number) => number;
}

export function observedOf(spec: NullDistSpec, r: TestResult): number {
  return spec.observed ? spec.observed(r) : r.statistic;
}

export function tailsOf(spec: NullDistSpec, r: TestResult): Alternative {
  return spec.tails ?? r.alternative;
}

/** Czy wartość x jest co najmniej tak skrajna jak wynik obs (dla strony testu i środka). */
export function isExtreme(x: number, obs: number, tails: Alternative, center = 0): boolean {
  const eps = 1e-9 * Math.max(1, Math.abs(obs));
  if (tails === 'greater') return x >= obs - eps;
  if (tails === 'less') return x <= obs + eps;
  return Math.abs(x - center) >= Math.abs(obs - center) - eps;
}

function peak(spec: NullDistSpec, r: TestResult, domain: [number, number]): number {
  if (spec.kind === 'discrete') return Math.max(...spec.pmf(r).map((e) => e.p), 1e-12);
  let m = 0;
  for (let i = 0; i < CURVE_POINTS; i++) {
    const v = domain[0] + ((domain[1] - domain[0]) * i) / (CURVE_POINTS - 1);
    m = Math.max(m, spec.pdf(v, r), spec.reference ? spec.reference.pdf(v, r) : 0);
  }
  return m || 1;
}

export function nullFrame(spec: NullDistSpec, r: TestResult, band: Band): NullFrame {
  const domain = spec.kind === 'continuous' ? spec.domain(r) : discreteDomain(spec, r);
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.6;
  const m = peak(spec, r, domain);
  return { band, domain, axisY, top, x: linearScale(domain, [band.x0, band.x1]), h: (d) => (Math.min(d, m * 1.15) / m) * (top - axisY) };
}

function discreteDomain(spec: DiscreteNull, r: TestResult): [number, number] {
  const xs = spec.pmf(r).map((e) => e.x);
  return [Math.min(...xs) - 0.5, Math.max(...xs) + 0.5];
}

export interface NullDrawOptions {
  /** Pokaż podpis „p = …” (domyślnie tak). */
  showP?: boolean;
  /** Krycie całości (np. przygaszenie, gdy histogram symulacji ma własną oś). */
  opacity?: number;
}

/** Aktorzy świata bez efektu dla wyniku testu `r` w pasie `band`. */
export function nullActors(spec: NullDistSpec, r: TestResult, band: Band, opts: NullDrawOptions = {}): ActorSpec[] {
  const f = nullFrame(spec, r, band);
  const op = opts.opacity ?? 1;
  const obs = observedOf(spec, r);
  const tails = tailsOf(spec, r);
  const center = spec.center ?? 0;
  const digits = spec.digits ?? 2;
  const statLabel = spec.statLabel ?? r.statisticName;
  const actors: ActorSpec[] = [];
  const clampX = (v: number): number => Math.min(f.band.x1, Math.max(f.band.x0, f.x(v)));

  if (spec.kind === 'continuous') actors.push(...continuousParts(spec, r, f, obs, tails, center, op));
  else actors.push(discreteBars(spec, r, f, obs, tails, center, op));

  actors.push({ ...valueAxis('null-axis', f.domain, f.band.x0, f.band.x1, f.axisY, spec.axisTitle, (v) => fmtNum(v)), opacity: op });

  const markTop = f.top + 0.35;
  const marks: LineSeries[] = [{ key: 'obs', points: [[clampX(obs), f.axisY, 0.02], [clampX(obs), markTop, 0.02]], color: 'accent', width: 3, opacity: op, tags: ['wynik'] }];
  const mirror = 2 * center - obs;
  const showMirror = tails === 'two-sided' && Math.abs(obs - center) > 1e-9 && mirror >= f.domain[0] && mirror <= f.domain[1];
  marks.push({ key: 'mirror', points: [[clampX(mirror), f.axisY, 0.02], [clampX(mirror), markTop, 0.02]], color: 'accent', width: 2, dashed: true, opacity: showMirror ? op * 0.8 : 0 });
  actors.push({ kind: 'lines', id: 'null-marks', series: marks });

  const outside = obs < f.domain[0] || obs > f.domain[1];
  const obsText = `${statLabel} = ${fmtFixed(obs, digits)}${outside ? ' (poza osią)' : ''}`;
  const right = clampX(obs) > (f.band.x0 + f.band.x1) / 2;
  const labels: LabelItem[] = [
    { key: 'obs', pos: [clampX(obs), markTop + 0.35, 0], text: obsText, style: 'value', color: 'accent', anchor: 'center', tags: ['wynik'], opacity: op },
    { key: 'name', pos: [f.band.x0, f.band.y1, 0], text: `świat bez efektu: ${spec.name(r)}`, style: 'title', anchor: 'left', opacity: op, keepLit: true },
  ];
  if (opts.showP !== false) {
    const px = right ? Math.min(f.band.x1 - 1.6, clampX(obs) + 1.6) : Math.max(f.band.x0 + 1.6, clampX(obs) - 1.6);
    labels.push({ key: 'p', pos: [px, f.axisY + 0.9, 0], text: `p = ${fmtP(r.pValue)}`, style: 'value', color: 'accent', anchor: 'center', tags: ['p'], opacity: op });
  }
  actors.push({ kind: 'labels', id: 'null-labels', items: labels });
  return actors;
}

function continuousParts(spec: ContinuousNull, r: TestResult, f: NullFrame, obs: number, tails: Alternative, center: number, op: number): ActorSpec[] {
  const [d0, d1] = f.domain;
  const at = (i: number, n: number): number => d0 + ((d1 - d0) * i) / (n - 1);
  const curve = (pdf: (v: number) => number): Array<[number, number, number]> =>
    Array.from({ length: CURVE_POINTS }, (_, i) => {
      const v = at(i, CURVE_POINTS);
      return [f.x(v), f.axisY + f.h(pdf(v)), 0.01] as [number, number, number];
    });
  const series: LineSeries[] = [{ key: 'main', points: curve((v) => spec.pdf(v, r)), color: 'ink', width: 2, opacity: op }];
  if (spec.reference) series.push({ key: 'ref', points: curve((v) => spec.reference!.pdf(v, r)), color: 'muted', width: 2, dashed: true, opacity: op });
  const w = (f.band.x1 - f.band.x0) / SLIVERS;
  const items: BlockItem[] = [];
  for (let i = 0; i < SLIVERS; i++) {
    const v = d0 + ((d1 - d0) * (i + 0.5)) / SLIVERS;
    const inTail = isExtreme(v, obs, tails, center);
    const hh = f.h(spec.pdf(v, r));
    items.push({ key: `tl${i}`, pos: [f.x(v), f.axisY + hh / 2, 0], size: [w * 1.02, Math.max(hh, 0.001), 0.01], color: 'accent', opacity: inTail ? 0.45 * op : 0, tags: ['ogon'] });
  }
  return [
    { kind: 'blocks', id: 'null-tail', shape: 'box', items },
    { kind: 'lines', id: 'null-curve', series },
  ];
}

function discreteBars(spec: DiscreteNull, r: TestResult, f: NullFrame, obs: number, tails: Alternative, center: number, op: number): ActorSpec {
  const pmf = spec.pmf(r);
  const w = Math.min(0.8, ((f.band.x1 - f.band.x0) / Math.max(1, pmf.length)) * 0.8);
  const items: BlockItem[] = pmf.map((e, i) => {
    const ext = spec.extreme ? spec.extreme(e.x, r) : isExtreme(e.x, obs, tails, center);
    const hh = Math.max(f.h(e.p), 0.001);
    return { key: `bar${i}`, pos: [f.x(e.x), f.axisY + hh / 2, 0], size: [w, hh, 0.05], color: ext ? 'accent' : 'blueSoft', opacity: op, tags: ext ? ['ogon'] : [] };
  });
  return { kind: 'blocks', id: 'null-bars', shape: 'box', items };
}

// ───────────────────────────── gotowe rozkłady ─────────────────────────────

const fmtDf = (df: number | undefined): string => fmtNum(df ?? NaN, 1);
const degrees = (df: number | undefined): string => {
  const d = df ?? NaN;
  return Number.isInteger(d) ? `${fmtCount(d, 'stopień', 'stopnie', 'stopni')} swobody` : `${fmtDf(d)} stopnia swobody`;
};

const degreesShort = (df: number | undefined): string => {
  const d = df ?? NaN;
  return Number.isInteger(d) ? fmtCount(d, 'stopień', 'stopnie', 'stopni') : `${fmtDf(d)} stopnia`;
};

/** Rozkład t o r.df stopniach swobody; przerywany dzwon do porównania. */
export function tNull(o: { axisTitle?: string; domain?: [number, number]; reference?: boolean; digits?: number } = {}): ContinuousNull {
  return {
    kind: 'continuous',
    name: (r) => `rozkład t (${degrees(r.df)})`,
    short: (r) => `t (${degreesShort(r.df)})`,
    axisTitle: o.axisTitle ?? 'miara t',
    statLabel: 't',
    digits: o.digits,
    domain: () => o.domain ?? [-5, 5],
    pdf: (x, r) => tPdf(x, r.df ?? Infinity),
    reference: o.reference === false ? undefined : { name: 'dzwon', pdf: (x) => normalPdf(x) },
  };
}

/** Dzwon standardowy (testy z). */
export function normalNull(o: { axisTitle?: string; domain?: [number, number]; statLabel?: string } = {}): ContinuousNull {
  return { kind: 'continuous', name: () => 'dzwon standardowy', short: () => 'dzwon', axisTitle: o.axisTitle ?? 'miara z', statLabel: o.statLabel ?? 'z', domain: () => o.domain ?? [-4, 4], pdf: (x) => normalPdf(x) };
}

/** Chi-kwadrat o r.df stopniach (prawy ogon). */
export function chi2Null(o: { axisTitle?: string; domain?: (r: TestResult) => [number, number] } = {}): ContinuousNull {
  return {
    kind: 'continuous',
    name: (r) => `rozkład chi-kwadrat (${degrees(r.df)})`,
    short: (r) => `chi² (${degreesShort(r.df)})`,
    axisTitle: o.axisTitle ?? 'miara chi-kwadrat',
    statLabel: 'chi-kwadrat',
    tails: 'greater',
    domain: o.domain ?? ((r) => [0, Math.max(3 * (r.df ?? 1), r.statistic * 1.2, 8)]),
    pdf: (x, r) => (x <= 0 ? 0 : Math.min(chi2Pdf(x, r.df ?? 1), 2)),
  };
}

/** F o (r.df, r.df2) stopniach (prawy ogon). */
export function fNull(o: { axisTitle?: string; domain?: (r: TestResult) => [number, number] } = {}): ContinuousNull {
  return {
    kind: 'continuous',
    name: (r) => `rozkład F (${fmtDf(r.df)} i ${fmtDf(r.df2)} stopni swobody)`,
    short: (r) => `F (${fmtDf(r.df)} i ${fmtDf(r.df2)})`,
    axisTitle: o.axisTitle ?? 'miara F',
    statLabel: 'F',
    tails: 'greater',
    domain: o.domain ?? ((r) => [0, Math.max(5, r.statistic * 1.3)]),
    pdf: (x, r) => (x <= 0 ? 0 : Math.min(fPdf(x, r.df ?? 1, r.df2 ?? 1), 3)),
  };
}

/** Granica (wartość krytyczna) testu t na poziomie 1 − level, dwustronnie. */
export function tCritical(df: number, level = 0.95): number {
  return tQuantile((1 + level) / 2, df);
}

/** Dwustronna wartość p z dzwonu dla miary z (do porównań „z dzwonu wyszłoby…”). */
export function normalTwoSidedP(z: number): number {
  return Math.min(1, 2 * normalSf(Math.abs(z)));
}
