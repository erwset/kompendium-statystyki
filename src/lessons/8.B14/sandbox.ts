/**
 * Lekcja 8.B14 — piaskownica: liczebności grup, stosunek odchyleń, kształt (dzwon / log-normalny / dzwon z przycięciami),
 * udział przycięć i przesunięcie średniej; odczyty trzech testów rozrzutu na żywo; akcja „1 000 światów” —
 * trzy słupki odsetka alarmów (F / Levene / Brown–Forsythe) z linią 5%.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { iqr } from '../../stats/describe';
import { fTestVariances, leveneTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, AFTER, BEFORE, WORLD_MEAN, addAlarms, alarmsOf, drawGroup, emptyRates, groupStats, ratesOf, type Rates, type Shape } from './model';
import { alarmBars, dataBand, domainOf } from './scene';

const N_VALUES = [5, 8, 10, 15, 20, 30, 50, 80, 120, 200];
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;
/** Losy przycięć: osobne strumienie, żeby „dzwon z przycięciami” przy udziale 0 dawał te same dane co „dzwon”. */
const STREAM_FLAGS = 9;
const STREAM_WORLDS_FLAGS = 10;
/** Odchylenie grupy „przed” w piaskownicy: jak w krokach. */
const SD_BASE = groupStats(BEFORE).sd;
const RATIO_DEFAULT = Math.round((groupStats(AFTER).sd / SD_BASE) * 10) / 10;

interface Settings {
  nBefore: number;
  nAfter: number;
  ratio: number;
  shape: Shape;
  share: number;
  shift: number;
}

interface SandboxState {
  s: Settings;
  before: number[];
  after: number[];
  worlds: { done: number; counts: Rates } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  const shape = p.shape === 'lognormalny' || p.shape === 'przyciecia' ? p.shape : 'dzwon';
  return { nBefore: Number(p.nBefore), nAfter: Number(p.nAfter), ratio: Number(p.ratio), shape, share: Number(p.share) / 100, shift: Number(p.shift) };
}

function draw(s: Settings, rng: Rng, flagRng: Rng): { before: number[]; after: number[] } {
  return {
    before: drawGroup(s.nBefore, WORLD_MEAN, SD_BASE, s.shape, s.share, rng, flagRng),
    after: drawGroup(s.nAfter, WORLD_MEAN, SD_BASE * s.ratio, s.shape, s.share, rng, flagRng).map((v) => v + s.shift),
  };
}

const rateOf = (st: SandboxState): Rates | null => (st.worlds ? ratesOf(st.worlds.counts, Math.max(1, st.worlds.done)) : null);
const fmtN = (n: number): string => fmtInt(n);

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje z odchyleniami z suwaków, bez przeskalowania do dokładnych liczb jak w krokach — dlatego liczby różnią się od kroków. Inne losowanie: pole „Ziarno” pod sceną. Zmieniaj kształt, udział przycięć i liczebności; przycisk „${fmtInt(WORLDS)} światów” pokazuje, jak często każdy test ogłasza alarm (p poniżej ${fmtPct(ALPHA)}): przy stosunku odchyleń 1 to fałszywe alarmy, przy innym — odsetek wykryć. Przesunięcie średniej nie zmienia żadnego z trzech testów.`,
  params: [
    { id: 'nBefore', label: 'sesji przed', kind: 'slider', default: BEFORE.length, values: N_VALUES, format: fmtN },
    { id: 'nAfter', label: 'sesji po', kind: 'slider', default: AFTER.length, values: N_VALUES, format: fmtN },
    { id: 'ratio', label: 'stosunek odchyleń po / przed', kind: 'slider', default: RATIO_DEFAULT, min: 0.5, max: 4, step: 0.1, format: (v) => fmtNum(v, 1) },
    {
      id: 'shape',
      label: 'kształt rozkładu sesji',
      kind: 'choice',
      default: 'dzwon',
      options: [
        { value: 'dzwon', label: 'dzwon' },
        { value: 'lognormalny', label: 'log-normalny (długi ogon)' },
        { value: 'przyciecia', label: 'dzwon z przycięciami' },
      ],
    },
    { id: 'share', label: 'udział sesji z przycięciami (%)', kind: 'slider', default: 0, min: 0, max: 5, step: 0.1, format: (v) => fmtNum(v, 1), help: 'Działa przy kształcie „dzwon z przycięciami”.' },
    { id: 'shift', label: 'przesunięcie średniej po (ms)', kind: 'slider', default: 0, min: -2, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, ...draw(s, env.rng(STREAM_SANDBOX), env.rng(STREAM_FLAGS)), worlds: null };
  },
  view: (st) => {
    const rates = rateOf(st);
    const band = { x0: -10.6, x1: 10.6, y0: 2.4, y1: 9.0 };
    const barBand = { x0: -10.6, x1: 10.6, y0: -9.6, y1: 1.2 };
    const actors = dataBand({ before: st.before, after: st.after, marks: true, spread: true, segments: 0, domain: domainOf(st.before, st.after), band, id: 'pias' });
    actors.push(...alarmBars('pias', rates, st.worlds?.done ?? 0, barBand, `słupki alarmów pojawią się po „${fmtInt(WORLDS)} światów”`));
    return { camera: flatCamera(23.4, 13, [0, 0, 0]), actors, caption: 'Sesje obu grup z klamrami „± odchylenie”; poniżej odsetki alarmów trzech testów.' };
  },
  readouts: (st) => {
    const a = groupStats(st.before);
    const b = groupStats(st.after);
    const f = fTestVariances(st.before, st.after);
    const lev = leveneTest([st.before, st.after], 'mean');
    const bf = leveneTest([st.before, st.after], 'median');
    const meanDev = (xs: number[], c: number): number => xs.reduce((s, v) => s + Math.abs(v - c), 0) / xs.length;
    const out: Readout[] = [
      { label: 'odchylenie przed', text: `${fmtFixed(a.sd, 2)} ms`, value: a.sd },
      { label: 'odchylenie po', text: `${fmtFixed(b.sd, 2)} ms`, value: b.sd },
      { label: 'stosunek odchyleń po / przed', text: fmtFixed(b.sd / a.sd, 2), value: b.sd / a.sd, strong: true },
      { label: 'IQR przed i po', text: `${fmtFixed(iqr(st.before), 2)} i ${fmtFixed(iqr(st.after), 2)} ms` },
      { label: 'F (wariancja po / przed)', text: fmtFixed(f.statistic, 2), value: f.statistic },
      { label: 'wartość p testu F', text: fmtP(f.pValue), value: f.pValue, strong: true },
      { label: 'średnia odległość od średniej, przed i po', text: `${fmtFixed(meanDev(st.before, a.mean), 2)} i ${fmtFixed(meanDev(st.after, b.mean), 2)} ms` },
      { label: 'średnia odległość od mediany, przed i po', text: `${fmtFixed(meanDev(st.before, a.median), 2)} i ${fmtFixed(meanDev(st.after, b.median), 2)} ms` },
      { label: 'wartość p Levene’a', text: fmtP(lev.pValue), value: lev.pValue, strong: true },
      { label: 'wartość p Browna–Forsythe’a', text: fmtP(bf.pValue), value: bf.pValue, strong: true },
    ];
    const r = rateOf(st);
    if (r) {
      out.push({ label: 'alarmy testu F w światach', text: fmtPct(r.f, 1), value: r.f });
      out.push({ label: 'alarmy Levene’a w światach', text: fmtPct(r.lev, 1), value: r.lev });
      out.push({ label: 'alarmy Browna–Forsythe’a w światach', text: fmtPct(r.bf, 1), value: r.bf });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const flagRng = env.rng(STREAM_WORLDS_FLAGS);
        const counts = emptyRates();
        for (let i = 0; i < WORLDS; i++) {
          const d = draw(st.s, rng, flagRng);
          addAlarms(counts, alarmsOf(d.before, d.after));
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: { done: i + 1, counts: { ...counts } } };
        }
        return { ...st, worlds: { done: WORLDS, counts } };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
