/**
 * Lekcja 8.A8 — piaskownica: liczba sesji, prawdziwe odchylenie, norma i udział sesji z przycięciami.
 * Odczyty testu chi-kwadrat i przedział z bootstrapu odchylenia (6.8) obok, akcja „1 000 światów” (odsetek alarmów).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera, valueAxis } from '../../engine/testCard';
import type { Demo, Env, LabelItem, LineSeries, Readout } from '../../engine/types';
import { bootstrap } from '../../stats/estimate';
import { varianceChiSquareTest, type TestResult } from '../../stats/htest';
import {
  ALPHA,
  BOOT_RESAMPLES,
  LEVEL,
  NUMS0,
  SANDBOX_WORLDS,
  SD_NORM,
  STREAM_BOOT,
  STREAM_SANDBOX,
  STREAM_WORLDS,
  STUTTER_RATIO,
  alarmOnSample,
  drawSample,
  sampleSd,
} from './model';
import { alarmStrip, sampleDots } from './scene';

const N_VALUES = [5, 10, 20, 30, 50, 100, 200];
const CHUNK = 100;

interface Settings {
  n: number;
  sd: number;
  norm: number;
  share: number;
}

interface SandboxState {
  s: Settings;
  xs: number[];
  test: TestResult;
  boot: { lower: number; upper: number };
  worlds: { done: number; alarms: number } | null;
}

/** Prawdziwe odchylenie równe normie: alarmy są fałszywe i obietnica 5% ma sens. */
const sameSd = (s: Settings): boolean => Math.abs(s.sd - s.norm) < 1e-9;
const settings = (env: Env): Settings => ({ n: Number(env.params.n), sd: Number(env.params.sd), norm: Number(env.params.norm), share: Number(env.params.share) / 100 });

const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const TOP = { x0: -10.6, x1: 10.6, y0: 2.3, y1: 6.2 };
const MID = { x0: -10.6, x1: 10.6, y0: -2.0, y1: 1.2 };
const LOW = { x0: -10.6, x1: 10.6, y0: -6.0, y1: -3.3 };

export const sandbox: Demo<SandboxState> = {
  intro: `Tu każde ziarno losuje nowy zestaw sesji (to nie są te same ${fmtInt(NUMS0.n)} sesji co w krokach). Ustaw prawdziwe odchylenie równe normie, dołóż sesje z przycięciami i puść ${fmtInt(SANDBOX_WORLDS)} światów: zobaczysz, jak często test alarmuje, choć rozrzut się nie zmienił. Przedział z bootstrapu odchylenia (zob. 6.8) pokazany jest obok dla porównania.`,
  params: [
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: NUMS0.n, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'sd', label: 'prawdziwe odchylenie (ms)', kind: 'slider', default: Math.round(NUMS0.sd * 10) / 10, min: 0.8, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'norm', label: 'norma odchylenia (ms)', kind: 'slider', default: SD_NORM, min: 0.8, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'share', label: 'udział sesji z przycięciami (%)', help: `Sesje z przycięciami mają ${STUTTER_RATIO} razy większy rozrzut; odchylenie całości zostaje równe prawdziwemu odchyleniu.`, kind: 'slider', default: 0, min: 0, max: 10, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const s = settings(env);
    const xs = drawSample(s.n, s.sd, s.share, 'przyciecia', env.rng(STREAM_SANDBOX));
    const boot = bootstrap(xs, (x) => sampleSd(x), { rng: env.rng(STREAM_BOOT), resamples: BOOT_RESAMPLES, level: LEVEL });
    return { s, xs, test: varianceChiSquareTest(xs, s.norm, 'two-sided', LEVEL), boot: { lower: boot.lower, upper: boot.upper }, worlds: null };
  },
  view: (st) => {
    const ci = st.test.ci!;
    const chi: [number, number] = [Math.sqrt(ci.lower), Math.sqrt(ci.upper)];
    const sd = sampleSd(st.xs);
    const hi = Math.max(chi[1], st.boot.upper, st.s.norm, sd);
    const domain: [number, number] = [0, Math.max(6, Math.ceil(hi / 2) * 2)];
    const x = (v: number): number => LOW.x0 + 0.2 + ((v - domain[0]) / (domain[1] - domain[0])) * (LOW.x1 - LOW.x0 - 0.4);
    const axisY = LOW.y0 + 0.9;
    const series: LineSeries[] = [
      { key: 'chi', points: [[x(chi[0]), axisY + 0.7, 0.03], [x(chi[1]), axisY + 0.7, 0.03]], color: 'accent', width: 4 },
      { key: 'boot', points: [[x(st.boot.lower), axisY + 1.3, 0.03], [x(st.boot.upper), axisY + 1.3, 0.03]], color: 'orange', width: 4 },
      { key: 'norm', points: [[x(st.s.norm), axisY, 0.02], [x(st.s.norm), axisY + 1.9, 0.02]], color: 'ink', width: 2, dashed: true },
      { key: 'sd', points: [[x(sd), axisY, 0.04], [x(sd), axisY + 1.9, 0.04]], color: 'blue', width: 3 },
    ];
    const labels: LabelItem[] = [
      { key: 'chi', pos: [LOW.x0 + 0.2, axisY + 0.7, 0], text: 'chi-kwadrat', style: 'muted', anchor: 'left' },
      { key: 'boot', pos: [LOW.x0 + 0.2, axisY + 1.3, 0], text: 'bootstrap', style: 'muted', anchor: 'left' },
      { key: 'norm', pos: [x(st.s.norm), axisY + 2.2, 0], text: `norma ${fmtNum(st.s.norm, 1)}`, style: 'muted', anchor: st.s.norm > domain[1] * 0.5 ? 'right' : 'left' },
    ];
    const strip = alarmStrip({
      id: 'piasek',
      band: MID,
      rate: st.worlds ? st.worlds.alarms / Math.max(1, st.worlds.done) : null,
      text: st.worlds ? `${fmtInt(st.worlds.done)} światów: alarmy ${fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1)}${sameSd(st.s) ? '' : ' (trafne wykrycia)'}` : '',
      color: st.s.sd > st.s.norm ? 'orange' : 'blue',
      showLimit: sameSd(st.s),
    });
    return {
      camera: CAM,
      actors: [
        ...sampleDots('pias', st.xs, TOP, `${fmtInt(st.xs.length)} sesji`),
        ...strip,
        { kind: 'lines', id: 'przedzialy', series },
        valueAxis('os-sd', domain, LOW.x0 + 0.2, LOW.x1 - 0.2, axisY, 'odchylenie sesji (ms)', (v) => fmtNum(v)),
        { kind: 'labels', id: 'przedzialy-podpisy', items: labels },
      ],
      caption: 'Góra — sesje. Dół — odchylenie z próby (niebieska kreska), norma (przerywana) i dwa przedziały.',
    };
  },
  readouts: (st) => {
    const r = st.test;
    const ci = r.ci!;
    const out: Readout[] = [
      { label: 'odchylenie z próby', text: `${fmtFixed(sampleSd(st.xs), 2)} ms`, value: sampleSd(st.xs) },
      { label: 'miara testu', text: fmtFixed(r.statistic, 2), value: r.statistic, strong: true },
      { label: 'stopnie swobody', text: fmtInt(r.df ?? NaN), value: r.df },
      { label: 'wartość p (dwustronnie)', text: fmtP(r.pValue), value: r.pValue, strong: true },
      { label: 'przedział dla odchylenia (chi-kwadrat)', text: `${fmtFixed(Math.sqrt(ci.lower), 2)} … ${fmtFixed(Math.sqrt(ci.upper), 2)} ms` },
      { label: 'przedział dla odchylenia (bootstrap)', text: `${fmtFixed(st.boot.lower, 2)} … ${fmtFixed(st.boot.upper, 2)} ms` },
    ];
    if (st.worlds) out.push({ label: `alarmy testu w ${fmtInt(SANDBOX_WORLDS)} światach (p < ${fmtPct(ALPHA)})`, text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done), strong: true });
    if (st.worlds) out.push(sameSd(st.s) ? { label: 'obiecane fałszywe alarmy', text: fmtPct(ALPHA) } : { label: 'rozrzut naprawdę inny niż norma', text: 'alarm = trafne wykrycie' });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SANDBOX_WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < SANDBOX_WORLDS; i++) {
          const xs = drawSample(st.s.n, st.s.sd, st.s.share, 'przyciecia', rng);
          w = { done: w.done + 1, alarms: w.alarms + (alarmOnSample(xs, st.s.norm) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < SANDBOX_WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / SANDBOX_WORLDS : 0),
    },
  ],
};
