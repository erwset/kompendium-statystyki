/**
 * Lekcja 8.G4 — piaskownica: szereg z trendem, szumem z pamięcią, awariami i kształtem (wzrost / skok / garb);
 * odczyty Manna–Kendalla, nachylenie Sena i prosta z arkusza; akcja „1 000 szeregów” — odsetek alarmów.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { ALPHA, DIGITS_P, DIGITS_SLOPE, ROUND_STEP, drawSeries, mkStats, senLine, sheetLine, type MkStats, type SeriesSettings, type Shape } from './model';
import { chart, domainOf, lineEnds } from './scene';

const N_VALUES = [6, 8, 10, 12, 16, 20, 30, 50, 100, 200];
const LEVEL = 3.2;
const WORLDS = 1000;
const CHUNK = 50;
const PAIRS_MAX = 20;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;
const BAND = { x0: -8.4, x1: 10.8, y0: -3.6, y1: 4.6 };

interface State {
  s: SeriesSettings;
  xs: number[];
  st: MkStats;
  worlds: { done: number; alarms: number } | null;
}

function settings(env: Env): SeriesSettings {
  const p = env.params;
  return {
    n: Number(p.n),
    level: LEVEL,
    trend: Number(p.trend),
    noise: Number(p.noise),
    memory: Number(p.memory),
    spikes: Number(p.spikes),
    spikeSize: Number(p.spikeSize),
    shape: String(p.shape) as Shape,
    round: p.round === true,
  };
}

const rate = (w: { done: number; alarms: number }): number => w.alarms / Math.max(1, w.done);

export const sandbox: Demo<State> = {
  intro:
    `Piaskownica losuje nowy szereg ze świata Stacji (nie dane z kroków). Inne losowanie: pole „Ziarno” pod sceną. Zmieniaj trend, szum, pamięć szumu, awarie i kształt; porównaj nachylenie Sena z prostą z arkusza. Akcja „${fmtInt(WORLDS)} szeregów” liczy, jak często test alarmuje: przy trendzie 0 to fałszywe alarmy — dołóż pamięć szumu i patrz, jak rosną.`,
  params: [
    { id: 'n', label: 'liczba punktów', kind: 'slider', default: 16, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'trend', label: 'trend (s na krok)', kind: 'slider', default: 0.045, min: 0, max: 0.1, step: 0.005, format: (v) => fmtFixed(v, DIGITS_SLOPE) },
    { id: 'noise', label: 'szum (s)', kind: 'slider', default: 0.05, min: 0.01, max: 0.3, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'memory', label: 'pamięć szumu', kind: 'slider', default: 0, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'spikes', label: 'awarie', kind: 'slider', default: 0, min: 0, max: 3, step: 1, format: (v) => fmtInt(v) },
    { id: 'spikeSize', label: 'wysokość awarii (s)', kind: 'slider', default: 3, min: 1, max: 5, step: 0.5, format: (v) => fmtNum(v, 1) },
    {
      id: 'shape',
      label: 'kształt',
      kind: 'choice',
      default: 'wzrost',
      options: [
        { value: 'wzrost', label: 'równy wzrost' },
        { value: 'skok', label: 'jeden skok w połowie' },
        { value: 'garb', label: 'garb (w górę, potem w dół)' },
      ],
    },
    { id: 'round', label: `zaokrąglaj do ${fmtNum(ROUND_STEP)} s`, kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    const xs = drawSeries(s, env.rng(STREAM_SANDBOX));
    return { s, xs, st: mkStats(xs), worlds: null };
  },
  view: (st) => {
    const sen = senLine(st.xs);
    const sheet = sheetLine(st.xs);
    const g = chart({
      id: 'pias',
      values: st.xs,
      band: BAND,
      domain: domainOf(st.xs, [...lineEnds(sen, st.xs.length), ...lineEnds(sheet, st.xs.length)]),
      yTitle: 'czas ładowania (s)',
      xTitle: 'krok (tydzień)',
      pairs: st.xs.length <= PAIRS_MAX ? { shown: Infinity } : false,
      lines: [
        { key: 'arkusz', ...sheet, color: 'neutral', width: 2, tags: ['arkusz'] },
        { key: 'sen', ...sen, color: 'accent', width: 4, tags: ['sen'] },
      ],
      dot: st.xs.length > 50 ? 0.12 : 0.2,
    });
    const labels: LabelItem[] = st.worlds
      ? [{ key: 'w', pos: [BAND.x1, BAND.y1 + 0.9, 0], text: `${fmtInt(st.worlds.done)} szeregów: alarmy w ${fmtPct(rate(st.worlds), 1)}`, style: 'value', anchor: 'right' }]
      : [];
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [...g.actors, { kind: 'labels', id: 'pias-worlds', items: labels }],
      caption: st.xs.length <= PAIRS_MAX ? 'Szereg, jego pary, prosta z arkusza (szara) i prosta o nachyleniu Sena.' : 'Szereg, prosta z arkusza (szara) i prosta o nachyleniu Sena; par jest za dużo, by je rysować.',
    };
  },
  readouts: (st) => {
    const sen = senLine(st.xs);
    const sheet = sheetLine(st.xs);
    const out: Readout[] = [
      { label: 'pary w górę / w dół', text: `${fmtInt(st.st.up)} / ${fmtInt(st.st.down)}` },
      { label: 'S', text: fmtInt(st.st.S), value: st.st.S, strong: true },
      { label: 'rozrzut S (z poprawką na remisy)', text: fmtFixed(st.st.sd, 2), value: st.st.sd },
      { label: 'z', text: fmtFixed(st.st.z, 2), value: st.st.z },
      { label: 'wartość p', text: st.st.p < 10 ** -DIGITS_P ? `< ${fmtFixed(10 ** -DIGITS_P, DIGITS_P)}` : fmtFixed(st.st.p, DIGITS_P), value: st.st.p < 10 ** -DIGITS_P ? undefined : st.st.p, strong: true },
      { label: 'nachylenie Sena (s na krok)', text: fmtFixed(sen.slope, DIGITS_SLOPE), value: sen.slope, tag: 'sen' },
      { label: 'prosta z arkusza (s na krok)', text: fmtFixed(sheet.slope, DIGITS_SLOPE), value: sheet.slope, tag: 'arkusz' },
    ];
    if (st.worlds) out.push({ label: `odsetek alarmów (p < ${fmtNum(ALPHA)})`, text: fmtPct(rate(st.worlds), 1), value: rate(st.worlds) });
    return out;
  },
  actions: [
    {
      id: 'szeregi',
      label: `${fmtInt(WORLDS)} szeregów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const p = mkStats(drawSeries(st.s, rng)).p;
          w = { done: w.done + 1, alarms: w.alarms + (p < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
