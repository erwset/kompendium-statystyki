import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { BASE, DONORS, EFFECT, SHOCK, SHOCK_DAY, STREAM_DATA, T0, drawWorld, fitOf, fitShown, fitWith, normalize, sumOf, type Fit, type World } from './model';
import { F_STEP, LOOK0, sceneOf } from './scene';

interface SandboxState { w: World; fit: Fit; used: ReturnType<typeof fitWith>; weights: number[]; auto: boolean; zeros: boolean }
const f2 = (x: number): string => fmtFixed(x, 2);
const WEIGHT_IDS = ['wg', 'wt', 'wh', 'ww', 'wp'] as const;

export const sandbox: Demo<SandboxState> = {
  params: [
    ...DONORS.map((d, j) => ({ id: WEIGHT_IDS[j], label: `Waga: ${d.name}`, kind: 'slider' as const, default: j === 0 ? 0.6 : j === 1 ? 0.4 : 0, min: 0, max: 1, step: 0.05, format: (v: number) => fmtNum(v, 2) })),
    { id: 'auto', label: 'Wagi dobrane z danych', help: 'Włączone: wagi dobiera algorytm z okresu przed, suwaki wag nie działają. Wyłącz, żeby użyć suwaków.', kind: 'toggle', default: true },
    { id: 'efekt', label: 'Prawdziwy efekt [ms]', kind: 'slider', default: EFFECT, min: -2, max: 1, step: 0.1, format: (v) => fmtSigned(v, 1) },
    { id: 'szum', label: 'Rozrzut szumu dawców [ms]', kind: 'slider', default: BASE.donorSd, min: 0, max: 0.5, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'przed', label: 'Dni przed wdrożeniem', kind: 'slider', default: T0, min: 14, max: T0, step: 7, format: (v) => fmtInt(v) },
    { id: 'szok', label: `Galeria dostaje własną zmianę ${fmtSigned(SHOCK, 1)} ms w dniu ${fmtInt(SHOCK_DAY)}`, kind: 'toggle', default: false },
  ],
  init: (env: Env) => {
    const p = env.params;
    const w = drawWorld(env.rng(STREAM_DATA), { effect: Number(p.efekt), donorSd: Number(p.szum), before: Number(p.przed), shock: p.szok === true });
    const fit = fitOf(w), auto = p.auto !== false, raw = WEIGHT_IDS.map((id) => Number(p[id]));
    const weights = auto ? Array.from(fit.weights) : normalize(raw);
    return { w, fit, used: auto ? fit : fitWith(w, weights), weights, auto, zeros: !auto && sumOf(raw) <= 0 };
  },
  view: (s) => sceneOf(F_STEP, { w: s.w, weights: s.weights, synth: Array.from(s.used.synthetic), gap: Array.from(s.used.gap), focus: -1, ratios: null },
    { ...LOOK0, synth: 1, post: 1, truth: 1, caption: 'Kropki: Arena. Cienkie linie: dawcy. Linia w kolorze akcentu: sobowtór (przerywana po wdrożeniu). Przerywana szara: prawda z generatora, tylko w symulacji.' }),
  readouts: (s, env) => {
    const sh = fitShown(s.used, s.w.t0), effect = Number(env.params.efekt);
    const words = DONORS.map((d, j) => `${d.name} ${f2(s.weights[j])}`).join(', ');
    const out: Readout[] = [
      { label: s.auto ? 'wagi dobrane z danych' : 'wagi po znormalizowaniu', text: s.zeros ? `${words} (wszystkie suwaki 0, przyjęto wagi równe)` : words },
      { label: 'błąd dopasowania przed', text: `${f2(sh.pre.err)} ms`, value: sh.pre.err },
      { label: 'błąd dopasowania po', text: `${f2(sh.post.err)} ms`, value: sh.post.err },
      { label: 'średnia luka po (efekt)', text: `${f2(sh.p.effect)} ms`, value: sh.p.effect, strong: true },
      { label: 'efekt względny', text: `${fmtFixed(sh.p.relPct, 1)}%`, value: sh.p.relPct / 100 },
      { label: 'prawdziwy efekt (tylko w symulacji)', text: `${f2(effect)} ms`, value: effect },
    ];
    return out;
  },
  intro: `Domyślnie wagi dobiera algorytm z okresu przed, a suwaki wag nie działają. Wyłącz „Wagi dobrane z danych”, żeby ustawić je ręcznie (wagi są normowane do sumy 1). Skróć okres przed albo włącz zmianę Galerii i patrz, jak rusza się średnia luka po.`,
};
