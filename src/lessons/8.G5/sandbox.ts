/**
 * Lekcja 8.G5 — piaskownica: szereg czasu klatki z pamięcią szumu (1 = błądzenie), trendem i skokiem w połowie;
 * odczyty ADF i KPSS oraz pole tabeli 2 × 2; akcja „1 000 szeregów” — jak często każdy test odrzuca.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { ALPHA, CELLS, EMPTY_RATES, STREAM_SANDBOX, STREAM_WORLDS, addWorld, cellOf, decide, decideFast, drawWorld, share, type Decision, type Rates, type Version, type WorldSettings } from './model';
import { seriesChart, tablePText } from './scene';

const WORLDS = 1000;
const CHUNK = 100;
const BAND = { x0: -8.4, x1: 10.8, y0: -3.6, y1: 4.6 };

interface Settings extends WorldSettings {
  version: Version;
}
interface State {
  s: Settings;
  y: number[];
  d: Decision;
  worlds: Rates | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { n: Number(p.n), memory: Number(p.memory), trend: Number(p.trend), step: Number(p.step), version: p.version === 'ct' ? 'ct' : 'c' };
}

const domainOf = (y: readonly number[]): [number, number] => {
  const lo = Math.min(...y);
  const hi = Math.max(...y);
  const r = Math.max(hi - lo, 1);
  return [lo - 0.08 * r, hi + 0.08 * r];
};

export const sandbox: Demo<State> = {
  intro: `Piaskownica losuje nowy szereg czasu klatki (nie dane z kroków); inne losowanie: pole „Ziarno” pod sceną. Pamięć szumu 1 daje szereg błądzący. Dołóż trend albo skok w połowie i patrz, w które pole tabeli 2 × 2 trafia szereg. ADF jest tu w wersji rozszerzonej (z kilkoma ostatnimi zmianami), „odrzuca” znaczy wartość p poniżej ${fmtPct(ALPHA)}. Akcja „${fmtInt(WORLDS)} szeregów” liczy, jak często każdy test odrzuca przy bieżących ustawieniach.`,
  params: [
    { id: 'n', label: 'liczba dni', kind: 'slider', default: 60, min: 30, max: 500, step: 10, format: (v) => fmtInt(v) },
    { id: 'memory', label: 'pamięć szumu (1 = błądzenie)', kind: 'slider', default: 0.5, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2), help: 'Jaka część wczorajszego wychylenia zostaje dziś; przy 1 wychylenie nie wraca nigdy.' },
    { id: 'trend', label: 'trend (ms na dzień)', kind: 'slider', default: 0, min: 0, max: 0.05, step: 0.005, format: (v) => fmtFixed(v, 3) },
    { id: 'step', label: 'skok w połowie (ms)', kind: 'slider', default: 0, min: 0, max: 3, step: 0.25, format: (v) => fmtFixed(v, 2) },
    {
      id: 'version',
      label: 'wersja testów',
      kind: 'choice',
      default: 'c',
      options: [
        { value: 'c', label: 'ze stałą' },
        { value: 'ct', label: 'ze stałą i trendem' },
      ],
    },
  ],
  init: (env) => {
    const s = settings(env);
    const y = drawWorld(s, env.rng(STREAM_SANDBOX));
    return { s, y, d: decide(y, s.version), worlds: null };
  },
  view: (st) => {
    const cell = cellOf(st.d.adfRejects, st.d.kpssRejects);
    const labels: LabelItem[] = [{ key: 'cell', pos: [BAND.x0, BAND.y1 + 0.9, 0], text: `pole tabeli: ${CELLS[cell].name}`, style: 'value', color: 'accent', anchor: 'left' }];
    if (st.worlds) {
      labels.push({ key: 'w1', pos: [BAND.x1, BAND.y1 + 0.2, 0], text: `${fmtInt(st.worlds.done)} szeregów: ADF odrzuca w ${fmtPct(share(st.worlds.adfRejects, st.worlds.done), 1)}`, style: 'normal', anchor: 'right' });
      labels.push({ key: 'w2', pos: [BAND.x1, BAND.y1 - 0.4, 0], text: `KPSS odrzuca w ${fmtPct(share(st.worlds.kpssRejects, st.worlds.done), 1)}`, style: 'normal', anchor: 'right' });
    }
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...seriesChart({ id: 'p', values: st.y, band: { x0: BAND.x0, x1: BAND.x1, y0: BAND.y0, y1: BAND.y1 - 0.8 }, domain: domainOf(st.y), yTitle: 'czas klatki (ms)', xTitle: 'dzień', dots: st.y.length <= 120, dot: 0.16 }),
        { kind: 'labels', id: 'p-opis', items: labels },
      ],
      caption: 'Szereg z losowania i jego średnia (przerywana); u góry pole tabeli 2 × 2.',
    };
  },
  readouts: (st) => {
    const gamma = st.d.adf.steps.find((x) => x.key === 'gamma')!.value as number;
    const out: Readout[] = [
      { label: 'γ (reakcja zmiany na poziom wczoraj)', text: fmtFixed(gamma, 3), value: gamma },
      { label: 'tau ADF', text: fmtFixed(st.d.adf.statistic, 2), value: st.d.adf.statistic, strong: true },
      { label: 'ADF: wartość p z tablicy', text: tablePText(st.d.adf) },
      { label: 'η KPSS', text: fmtFixed(st.d.kpss.statistic, 3), value: st.d.kpss.statistic, strong: true },
      { label: 'KPSS: wartość p z tablicy', text: tablePText(st.d.kpss) },
      { label: 'pole tabeli 2 × 2', text: CELLS[cellOf(st.d.adfRejects, st.d.kpssRejects)].name, strong: true },
    ];
    if (st.worlds) {
      out.push({ label: `ADF odrzuca (p < ${fmtNum(ALPHA)})`, text: fmtPct(share(st.worlds.adfRejects, st.worlds.done), 1), value: share(st.worlds.adfRejects, st.worlds.done) });
      out.push({ label: `KPSS odrzuca (p < ${fmtNum(ALPHA)})`, text: fmtPct(share(st.worlds.kpssRejects, st.worlds.done), 1), value: share(st.worlds.kpssRejects, st.worlds.done) });
    }
    return out;
  },
  actions: [
    {
      id: 'szeregi',
      label: `${fmtInt(WORLDS)} szeregów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = EMPTY_RATES;
        for (let i = 0; i < WORLDS; i++) {
          w = addWorld(w, decideFast(drawWorld(st.s, rng.fork()), st.s.version));
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
