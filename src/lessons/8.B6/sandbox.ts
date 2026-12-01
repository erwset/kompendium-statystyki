/**
 * Lekcja 8.B6 — piaskownica: liczebności obu grup, stosunek rozrzutów, przesunięcie i kształt; odczyty obu testów na żywo,
 * słupki wygranych każdej sesji, akcja „1 000 światów” (fałszywe alarmy przy przesunięciu 0, w przeciwnym razie moc).
 * Ustawienia domyślne = świat z kroków karty (te same dane przy ziarnie z kroków).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { brunnerMunzel, mannWhitneyU, type TestResult } from '../../stats/htest';
import { DEFAULT_CONFIG, LEVEL, STREAM_DATA, STREAM_WORLDS, fastTests, drawGroups, shownOf, trueSuperiority, winsOf, type Config, type Data, type Rates, type Wins } from './model';
import { alarmActors, dataBand, sideOf, winsActors } from './scene';

const N_VALUES = [5, 8, 10, 15, 20, 30, 40, 60, 100, 150, 200];
const WORLDS = 1000;
const CHUNK = 100;
const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const BAND_DATA = { x0: -10.8, x1: 10.8, y0: 3.6, y1: 10.0 };
const BAND_WINS = { x0: -10.8, x1: 10.8, y0: -0.9, y1: 2.0 };
const BAND_ALARMS = { x0: -10.8, x1: 10.8, y0: -6.6, y1: -1.3 };

interface State {
  cfg: Config;
  data: Data;
  wins: Wins;
  bm: TestResult;
  mw: TestResult;
  truth: number;
  worlds: { done: number; rates: Rates; power: boolean } | null;
}

export function configOf(env: Env): Config {
  const p = env.params;
  return { nBefore: Number(p.nBefore), nAfter: Number(p.nAfter), ratio: Number(p.ratio), shift: Number(p.shift), tail: p.shape === 'ogon' };
}

export const sandbox: Demo<State> = {
  intro: `Domyślnie to świat z kroków: ${fmtInt(DEFAULT_CONFIG.nBefore)} sesji wąskich i ${fmtInt(DEFAULT_CONFIG.nAfter)} szerokich, bez przesunięcia. Zmieniaj liczebności, stosunek rozrzutów, przesunięcie i kształt. „${fmtInt(WORLDS)} światów” pokazuje, jak często alarmuje każdy test: przy przesunięciu ${fmtNum(0, 0)} to fałszywe alarmy, przy innym — moc. Przy przesunięciu ${fmtNum(0, 0)} zmiana kształtu nie zmienia żadnego odczytu (rangi się nie zmieniają), widać ją tylko na klockach; dopiero przesunięcie sprawia, że kształt ma znaczenie.`,
  params: [
    { id: 'nBefore', label: 'sesji przed', kind: 'slider', default: DEFAULT_CONFIG.nBefore, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'nAfter', label: 'sesji po', kind: 'slider', default: DEFAULT_CONFIG.nAfter, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'ratio', label: 'rozrzut po / rozrzut przed', kind: 'slider', default: DEFAULT_CONFIG.ratio, min: 0.5, max: 4, step: 0.25, format: (v) => fmtNum(v, 2) },
    { id: 'shift', label: 'przesunięcie mediany po (ms)', kind: 'slider', default: 0, min: -2, max: 2, step: 0.5, format: (v) => fmtSigned(v, 1) },
    { id: 'shape', label: 'kształt rozkładu', kind: 'choice', default: 'dzwon', options: [{ value: 'dzwon', label: 'dzwon' }, { value: 'ogon', label: 'długi prawy ogon' }] },
  ],
  init: (env) => {
    const cfg = configOf(env);
    const data = drawGroups(env.rng(STREAM_DATA), cfg);
    return { cfg, data, wins: winsOf(data.before, data.after), bm: brunnerMunzel(data.before, data.after, 'two-sided', LEVEL), mw: mannWhitneyU(data.before, data.after), truth: trueSuperiority(cfg), worlds: null };
  },
  view: (s) => {
    const top = dataBand(s.data, { band: BAND_DATA, id: 'pias', names: [`przed: ${fmtInt(s.cfg.nBefore)}`, `po: ${fmtInt(s.cfg.nAfter)}`] });
    const power = s.cfg.shift !== 0;
    const rates = s.worlds?.rates ?? null;
    return {
      camera: CAM,
      actors: [
        ...top.actors,
        ...winsActors(s.wins, top.x, s.data, BAND_WINS, 1, 'pias-wygrane'),
        ...alarmActors(
          [
            { key: 'mw', name: 'Mann–Whitney', color: 'neutral', rate: rates ? rates.mw : null },
            { key: 'bm', name: 'Brunner–Munzel', color: 'orange', rate: rates ? rates.bm : null },
          ],
          BAND_ALARMS,
          { grow: s.worlds ? 1 : 0, scaleMax: power ? 1 : 0.2, title: power ? `moc w ${fmtInt(WORLDS)} światów` : `fałszywe alarmy w ${fmtInt(WORLDS)} światów`, side: sideOf(s.cfg.nBefore, s.cfg.nAfter, s.cfg.ratio), id: 'pias-alarmy' },
        ),
      ],
      caption: 'Sesje obu grup, słupki wygranych każdej sesji i (po akcji) odsetki alarmów.',
    };
  },
  readouts: (s) => {
    const ok = Number.isFinite(s.bm.statistic);
    const sh = ok ? shownOf(s.bm) : null;
    const out: Readout[] = [
      { label: 'szansa przewagi w danych', text: fmtFixed(s.wins.pHat, 3), value: s.wins.pHat, strong: true },
      { label: 'prawdziwa szansa przewagi (z modelu)', text: fmtFixed(s.truth, 3), value: s.truth },
      { label: 'p Manna–Whitneya', text: fmtP(s.mw.pValue), value: s.mw.pValue, strong: true },
      { label: 'miara W Brunnera–Munzela', text: sh ? fmtFixed(sh.w, 2) : '—', ...(sh ? { value: sh.w } : {}) },
      { label: 'stopnie swobody Welcha', text: ok ? fmtNum(s.bm.df ?? NaN, 1) : '—' },
      { label: 'p Brunnera–Munzela', text: ok ? fmtP(s.bm.pValue) : '— (grupy całkowicie rozdzielone)', ...(ok ? { value: s.bm.pValue } : {}), strong: true },
      { label: 'rozrzut słupków przed', text: fmtFixed(Math.sqrt(s.wins.varBefore), 2), value: Math.sqrt(s.wins.varBefore) },
      { label: 'rozrzut słupków po', text: fmtFixed(Math.sqrt(s.wins.varAfter), 2), value: Math.sqrt(s.wins.varAfter) },
    ];
    if (s.worlds) {
      const what = s.worlds.power ? 'moc' : 'fałszywe alarmy';
      out.push({ label: `${what} Manna–Whitneya`, text: fmtPct(s.worlds.rates.mw, 1), value: s.worlds.rates.mw }, { label: `${what} Brunnera–Munzela`, text: fmtPct(s.worlds.rates.bm, 1), value: s.worlds.rates.bm });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const root = env.rng(STREAM_WORLDS + 2);
        const rng = root.fork();
        const power = s.cfg.shift !== 0;
        let mw = 0;
        let bm = 0;
        for (let i = 0; i < WORLDS; i++) {
          const d = drawGroups(rng, s.cfg);
          const t = fastTests(d.before, d.after);
          if (t.mwAlarm) mw++;
          if (t.bmAlarm) bm++;
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: { done: i + 1, rates: { mw: mw / (i + 1), bm: bm / (i + 1) }, power } };
        }
        return { ...s, worlds: { done: WORLDS, rates: { mw: mw / WORLDS, bm: bm / WORLDS }, power } };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};
