/**
 * Lekcja 8.D2 — piaskownica: liczebności, odchylenia, prawdziwe średnie i kształt trzech buildów; odczyty zwykłej analizy
 * wariancji i Welcha na żywo, paski szumu obu wersji, akcja „1 000 światów” (odsetek alarmów obu wersji).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { CARD_CAMERA, bandFromPx } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { BUILDS, NULL_MEAN, SDS, SIZES, TAIL_SIGMA, addAlarms, alarmsOf, emptyRates, fillWorld, makeScratch, numsOf, share, shapedNoise, type Nums, type Rates, type WorldCfg } from './model';
import { trackScene } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;
const BAND = bandFromPx(14, 670, 96, 592, CARD_CAMERA);

interface SandboxState {
  cfg: WorldCfg;
  groups: number[][];
  nums: Nums;
  worlds: Rates | null;
}

const ids = (prefix: string): string[] => BUILDS.map((_, j) => `${prefix}${j + 1}`);

function cfgOf(env: Env): WorldCfg {
  const p = env.params;
  return {
    n: ids('n').map((id) => Number(p[id])),
    sd: ids('sd').map((id) => Number(p[id])),
    mean: ids('mean').map((id) => Number(p[id])),
    sigma: p.ogon === true ? TAIL_SIGMA : 0,
  };
}

function draw(cfg: WorldCfg, rng: Rng): number[][] {
  return cfg.n.map((n, j) => Array.from({ length: n }, () => cfg.mean[j] + cfg.sd[j] * shapedNoise(rng.normal(), cfg.sigma)));
}

const three = (xs: number[], d: number, unit = ''): string => `${xs.map((x) => fmtFixed(x, d)).join(' / ')}${unit}`;

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje trzech buildów z odchyleniami i średnimi z suwaków, bez przeskalowania do dokładnych liczb jak w krokach, więc liczby różnią się od kroków nawet przy ustawieniach domyślnych. Inne losowanie: pole „Ziarno” pod sceną. Domyślnie wszystkie trzy buildy mają tę samą prawdziwą średnią (${fmtFixed(NULL_MEAN, 1)} ms), więc każdy alarm to fałszywy alarm. Zwiększaj liczbę sesji bety i patrz, jak paski szumu obu wersji się zbiegają; przy odchyleniu bety poniżej ${fmtFixed(SDS[0], 1)} ms rozjeżdżają się w drugą stronę (wspólny szum jest wtedy za duży). Przycisk „${fmtInt(WORLDS)} światów” liczy odsetek alarmów obu wersji dla tych ustawień.`,
  params: [
    ...BUILDS.map((b, j) => ({ id: `n${j + 1}`, label: `sesji, build ${b}`, kind: 'slider' as const, default: SIZES[j], min: 3, max: 100, step: 1, format: (v: number) => fmtInt(v) })),
    ...BUILDS.map((b, j) => ({ id: `sd${j + 1}`, label: `odchylenie, build ${b} (ms)`, kind: 'slider' as const, default: SDS[j], min: 0.5, max: 8, step: 0.1, format: (v: number) => fmtNum(v, 1) })),
    ...BUILDS.map((b, j) => ({ id: `mean${j + 1}`, label: `prawdziwa średnia, build ${b} (ms)`, kind: 'slider' as const, default: NULL_MEAN, min: 16, max: 24, step: 0.2, format: (v: number) => fmtNum(v, 1) })),
    { id: 'ogon', label: 'długi ogon zamiast dzwonu', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const cfg = cfgOf(env);
    const groups = draw(cfg, env.rng(STREAM_SANDBOX));
    return { cfg, groups, nums: numsOf(groups), worlds: null };
  },
  view: (st) => {
    const w = st.worlds;
    const labels: LabelItem[] = w
      ? [{ key: 'worlds', pos: [BAND.x0, BAND.y1 + 1.3, 0], text: `${fmtInt(w.worlds)} światów: zwykła ${fmtPct(share(w.ordinary, w.worlds), 1)}, Welch ${fmtPct(share(w.welch, w.worlds), 1)}`, style: 'value', anchor: 'left' }]
      : [];
    return {
      camera: CARD_CAMERA,
      actors: [...trackScene(st.groups, { id: 'pias', band: BAND, noise: 'both', marks: 1, weights: 1, center: 1, dist: 1 }), { kind: 'labels', id: 'pias-worlds', items: labels }],
      caption: 'Niebieski pasek: szum grupy; szary: wspólny szum zwykłej analizy. Znacznik rośnie z wagą, pomarańczowy odcinek to odległość od średniej ważonej.',
    };
  },
  readouts: (st) => {
    const n = st.nums;
    const w = st.worlds;
    const out: Readout[] = [
      { label: 'F zwykłej analizy', text: fmtFixed(n.F, 2), value: n.F },
      { label: 'p zwykłej analizy', text: fmtP(n.p), value: n.p, strong: true },
      { label: 'F Welcha', text: fmtFixed(n.Fw, 2), value: n.Fw },
      { label: 'drugi stopień swobody Welcha', text: fmtFixed(n.df2, 1), value: n.df2 },
      { label: 'p Welcha', text: fmtP(n.pw), value: n.pw, strong: true },
      { label: 'wagi (liczba sesji / wariancja)', text: three(n.w, 3) },
      { label: 'średnia ważona', text: `${fmtFixed(n.mw, 2)} ms`, value: n.mw },
      { label: 'szum średnich, wspólny', text: three(n.seCommon, 2, ' ms') },
      { label: 'szum średnich, własny', text: three(n.seOwn, 2, ' ms') },
    ];
    if (w) {
      out.push(
        { label: `alarmy zwykłej analizy (${fmtInt(w.worlds)} światów)`, text: fmtPct(share(w.ordinary, w.worlds), 1), value: share(w.ordinary, w.worlds), strong: true },
        { label: 'alarmy Welcha', text: fmtPct(share(w.welch, w.worlds), 1), value: share(w.welch, w.worlds), strong: true },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const scratch = makeScratch(st.cfg.n);
        let r = emptyRates();
        for (let i = 0; i < WORLDS; i++) {
          fillWorld(scratch, st.cfg, rng);
          r = addAlarms(r, alarmsOf(scratch));
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: r };
        }
        return { ...st, worlds: r };
      },
      progress: (st) => (st.worlds ? st.worlds.worlds / WORLDS : 0),
    },
  ],
};

