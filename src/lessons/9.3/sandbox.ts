/**
 * Piaskownica 9.3: nowe sesje z przepisu Tarasu (9 + nachylenie × obiekty + szum), prosta, wiązka z bootstrapu par,
 * histogram nachyleń, pas ufności i przedział predykcji przy wybranym x; akcja „100 eksperymentów” (pokrycie i moc).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import {
  BUNDLE, RANGES, STREAM_EXP, STREAM_SIM, STREAM_SIM_BOOT, TRUE_A, bandAt, bootSummary, drawSessions, experiment, summarize,
  type BootSummary, type ExperimentTally, type FitSummary, type SimConfig,
} from './model';
import { ciText, domainOf, f2, f3, sceneOf } from './scene';

export interface SandState {
  x: number[];
  y: number[];
  cfg: SimConfig;
  x0: number;
  fit: FitSummary;
  boot: BootSummary;
  hist: { lo: number; hi: number; bins: number };
  exp: ExperimentTally | null;
}

const EXPERIMENTS = 100;
const rangeText = (id: string): string => RANGES[id].map((v) => fmtInt(v * 100)).join('–');
const RANGE_OPTIONS = [
  { value: 'waski', label: `wąski: ${rangeText('waski')}` },
  { value: 'szeroki', label: `szeroki: ${rangeText('szeroki')}` },
  { value: 'bardzo', label: `bardzo szeroki: ${rangeText('bardzo')}` },
];

export function configOf(params: Record<string, unknown>): SimConfig {
  return { n: Number(params.n), noise: Number(params.noise), range: RANGES[String(params.range)] ?? RANGES.szeroki, slope: Number(params.slope) };
}

export const sandbox: Demo<SandState> = {
  params: [
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: 12, min: 6, max: 200, step: 1, values: [6, 8, 12, 20, 30, 50, 100, 200], format: (v) => fmtInt(v) },
    { id: 'noise', label: 'Szum (odchylenie reszt)', kind: 'slider', default: 2, min: 0.5, max: 4, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'range', label: 'Zakres obiektów', kind: 'choice', default: 'szeroki', options: RANGE_OPTIONS },
    { id: 'slope', label: 'Prawdziwe nachylenie', kind: 'slider', default: 0.6, min: -0.5, max: 1.5, step: 0.05, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'x0', label: 'Obiekty do przewidywania [setki]', kind: 'slider', default: 9, min: 1, max: 15, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'boot', label: 'Próby bootstrapowe', kind: 'slider', default: 10000, min: 200, max: 10000, step: 1, values: [200, 1000, 10000], format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const cfg = configOf(env.params), x0 = Number(env.params.x0), B = Number(env.params.boot);
    const d = drawSessions(cfg, env.rng(STREAM_SIM)), fit = summarize(d.x, d.y);
    const half = Math.min(4, Math.max(0.3, 4.5 * fit.se));
    const hist = { lo: Math.floor((fit.b - half) * 10) / 10, hi: Math.ceil((fit.b + half) * 10) / 10, bins: 24 };
    const boot = bootSummary(d.x, d.y, env.rng(STREAM_SIM_BOOT), B, BUNDLE, hist);
    return { x: d.x, y: d.y, cfg, x0, fit, boot, hist, exp: null };
  },
  view: (s) => {
    const [lo, hi] = s.cfg.range;
    const xd: [number, number] = [Math.min(lo, s.x0) - 1, Math.max(hi, s.x0) + 1];
    const ends = [xd[0], xd[1], s.x0].flatMap((x) => { const p = bandAt(s.fit, x); return [p.predLower, p.predUpper]; });
    const yd = domainOf([...s.y, ...ends]);
    const p = bandAt(s.fit, s.x0), h = s.hist;
    return sceneOf({
      x: s.x, y: s.y, xd, yd, ball: s.x.length > 60 ? 0.2 : 0.3,
      fit: { a: s.fit.a, b: s.fit.b }, truth: { a: TRUE_A, b: s.cfg.slope },
      bundle: s.boot.lines, bundleShown: BUNDLE, bundleOpacity: 0.1,
      band: { at: (x) => bandAt(s.fit, x), from: xd[0], to: xd[1], conf: 1, pred: 1 },
      marker: {
        x0: s.x0, yHat: p.mean, mean: [p.meanLower, p.meanUpper], pred: [p.predLower, p.predUpper],
        meanText: `średnio ${f2(p.mean)} ± ${f2(p.meanHalf)} ms`, predText: `jedna sesja ${f2(p.mean)} ± ${f2(p.predHalf)} ms`, meanOpacity: 1, predOpacity: 1,
      },
      hist: {
        lo: h.lo, hi: h.hi, counts: s.boot.counts, scaleMax: Math.max(...s.boot.counts) * 1.1, grow: 1, zero: h.lo < 0 && h.hi > 0 ? 1 : 0,
        pct: { ci: s.boot.ci, text: `percentylowy: ${ciText(s.boot.ci)}`, opacity: 1 },
        tci: { ci: [s.fit.lo, s.fit.hi], text: `ze wzoru: ${ciText([s.fit.lo, s.fit.hi])}`, opacity: 1 },
        title: `nachylenia z ${fmtInt(s.boot.total)} prób`,
      },
      caption: 'Nowe sesje z przepisu Tarasu. Przerywana linia: prawdziwa prosta (tylko w symulacji).',
    });
  },
  readouts: (s) => {
    const p = bandAt(s.fit, s.x0);
    const out: Readout[] = [
      { label: 'nachylenie', text: f3(s.fit.b), value: s.fit.b, tag: 'prosta', strong: true },
      { label: 'błąd standardowy (wzór)', text: f3(s.fit.se), value: s.fit.se },
      { label: 'odchylenie nachyleń z prób', text: f3(s.boot.sd), value: s.boot.sd },
      { label: 'przedział ze wzoru', text: ciText([s.fit.lo, s.fit.hi]), tag: 'przedzial-t' },
      { label: 'przedział percentylowy', text: ciText(s.boot.ci), tag: 'percentylowy' },
      { label: 't', text: f2(s.fit.tStat), value: s.fit.tStat },
      { label: 'wartość p', text: fmtP(s.fit.p) },
      { label: `średni czas przy ${fmtInt(Math.round(s.x0 * 100))} obiektach`, text: `od ${f2(p.meanLower)} do ${f2(p.meanUpper)} ms`, tag: 'pas-ufnosci' },
      { label: `jedna sesja przy ${fmtInt(Math.round(s.x0 * 100))} obiektach`, text: `od ${f2(p.predLower)} do ${f2(p.predUpper)} ms`, tag: 'pas-predykcji' },
    ];
    if (s.exp) out.push(
      { label: 'eksperymenty', text: `${fmtInt(s.exp.done)} z ${fmtInt(EXPERIMENTS)}` },
      { label: 'przedział obejmuje prawdę', text: `${fmtInt(s.exp.cover)} z ${fmtInt(s.exp.done)}`, strong: true },
      { label: s.cfg.slope === 0 ? 'przedział wyklucza zero (fałszywe alarmy)' : 'przedział wyklucza zero (moc)', text: `${fmtInt(s.exp.notZero)} z ${fmtInt(s.exp.done)}` },
    );
    return out;
  },
  actions: [{
    id: 'eksperymenty', label: `${fmtInt(EXPERIMENTS)} eksperymentów`,
    *run(s, env) {
      const rng = env.rng(STREAM_EXP);
      let tally: ExperimentTally = { done: 0, cover: 0, notZero: 0 };
      for (let k = 0; k < EXPERIMENTS; k++) {
        const e = experiment(s.cfg, rng);
        tally = { done: tally.done + 1, cover: tally.cover + (e.cover ? 1 : 0), notZero: tally.notZero + (e.notZero ? 1 : 0) };
        if (tally.done % 10 === 0 && tally.done < EXPERIMENTS) yield { ...s, exp: tally };
      }
      return { ...s, exp: tally };
    },
    progress: (s) => (s.exp ? s.exp.done / EXPERIMENTS : 0),
  }],
  intro: `Każde ustawienie to nowe losowanie sesji z przepisu Tarasu (nie tablica z kroków). Zmieniaj liczbę sesji, szum i zakres obiektów: patrz, jak zmienia się wiązka, błąd standardowy i oba przedziały. Przycisk „${fmtInt(EXPERIMENTS)} eksperymentów” powtarza całe badanie ${fmtInt(EXPERIMENTS)} razy: przedział ze wzoru powinien objąć prawdę w ok. 95 z nich, a liczba wykluczeń zera to moc badania (gdy prawdziwe nachylenie wynosi 0, to odsetek fałszywych alarmów).`,
};
