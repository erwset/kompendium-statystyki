/**
 * Lekcja 8.H7 — piaskownica: prawdziwa scena 3D (obracaj ją myszą) z nowymi chmurami z mechanizmu lekcji.
 * Suwaki: liczebności, przesunięcie wzdłuż i w poprzek chmury, pochylenie, rozrzut „po”, układ „po”.
 * Akcje: „999 tasowań” (p dla T² i dla odległości energetycznej) i „100 światów” (odsetek alarmów obu testów).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA, AXES, MECH_WORLD, RESAMPLES, STREAM_SANDBOX, STREAM_WORLDS, alarmsOf, axisPValues, drawWorld, energyOf, hotelling, noAlarms, permutationP, shapeOf,
  type AlarmCount, type Data, type Energy, type Hotelling, type Shape, type WorldSpec,
} from './model';
import { sandboxActors, sandboxCamera, sandboxReach } from './scene';

const WORLDS = 100;
const WORLD_SHUFFLES = 99;
const CHUNK = 10;
export const SANDBOX_ACROSS = 0.17;
const SPREADS = [0.5, 1, 1.5, 2, 3, 4];

interface State {
  spec: WorldSpec;
  data: Data;
  h: Hotelling;
  shape: Shape;
  axisP: number[];
  permP: number | null;
  energy: Energy | null;
  worlds: AlarmCount | null;
}

function specOf(env: Env): WorldSpec {
  const p = env.params;
  return {
    ...MECH_WORLD,
    nBefore: Number(p.nb), nAfter: Number(p.na), shiftAlong: Number(p.along), shiftAcross: Number(p.across), tilt: Number(p.tilt),
    spread: Number(p.spread), twoSides: p.layout === 'dwie', sides: Number(p.sides),
  };
}

const vec = (v: readonly number[]): string => `(${v.map((x) => fmtFixed(x, 2)).join('; ')}) m`;

export const sandbox: Demo<State> = {
  intro: `Chmury w piaskownicy są losowane od nowa z mechanizmu lekcji (ustawienia domyślne), więc liczby różnią się od tych z kroków. Obróć scenę myszą: chmura jest pochylona w poziomie i spłaszczona w pionie. Zostaw ustawienia i puść „${fmtInt(RESAMPLES)} tasowań”: dostaniesz p dla T² i dla odległości energetycznej. Potem ustaw przesunięcie w poprzek na 0, układ „po” na „dwie strony konsoli” i puść „${fmtInt(WORLDS)} światów”: porównaj odsetki alarmów obu testów. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'nb', label: 'graczy przed', kind: 'slider', default: MECH_WORLD.nBefore, min: 5, max: 60, step: 5, format: (v) => fmtInt(v) },
    { id: 'na', label: 'graczy po', kind: 'slider', default: MECH_WORLD.nAfter, min: 5, max: 60, step: 5, format: (v) => fmtInt(v) },
    { id: 'along', label: 'przesunięcie wzdłuż chmury (m)', kind: 'slider', default: 0, min: -0.5, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'across', label: 'przesunięcie w poprzek chmury (m)', kind: 'slider', default: SANDBOX_ACROSS, min: -0.5, max: 0.5, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'tilt', label: 'pochylenie chmury (°)', kind: 'slider', default: MECH_WORLD.tilt, min: 0, max: 90, step: 5, format: (v) => `${fmtInt(v)}°` },
    { id: 'spread', label: 'rozrzut po / rozrzut przed', kind: 'slider', default: 1, values: SPREADS, format: (v) => fmtNum(v, 1) },
    { id: 'layout', label: 'układ „po”', kind: 'choice', default: 'jedna', options: [{ value: 'jedna', label: 'jedna chmura' }, { value: 'dwie', label: 'dwie strony konsoli' }] },
    { id: 'sides', label: 'odległość od konsoli (± m, dwie strony)', kind: 'slider', default: 1, min: 0, max: 1.5, step: 0.25, format: (v) => fmtFixed(v, 2), help: 'Działa tylko przy układzie „dwie strony konsoli”.' },
  ],
  init: (env) => {
    const spec = specOf(env);
    const data = drawWorld(spec, env.rng(STREAM_SANDBOX));
    const h = hotelling(data.before, data.after);
    return { spec, data, h, shape: shapeOf(h), axisP: axisPValues(data.before, data.after), permP: null, energy: null, worlds: null };
  },
  view: (s) => ({
    camera: sandboxCamera(sandboxReach(s.data.before, s.data.after)),
    actors: sandboxActors(s.data.before, s.data.after, s.h, s.shape),
    caption: 'Głowy graczy w 3D: niebieskie przed, pomarańczowe po; elipsoidy pokazują rozrzut, strzałka łączy środki.',
  }),
  readouts: (s) => {
    const h = s.h;
    const out: Readout[] = [
      { label: 'środek przed', text: vec(h.ma) },
      { label: 'środek po', text: vec(h.mb) },
      { label: 'różnica środków', text: `${fmtFixed(Math.hypot(...h.d), 2)} m` },
      { label: 'odległość Mahalanobisa', text: `${fmtFixed(h.mahal, 2)} rozrzutu`, value: h.mahal, strong: true },
      { label: 'T²', text: fmtFixed(h.T2, 2), value: h.T2 },
      { label: 'F', text: fmtFixed(h.F, 2), value: h.F },
      { label: 'p z rozkładu F', text: fmtP(h.p), value: h.p, strong: true },
      { label: `p osi osobno (${AXES.join(' / ')})`, text: s.axisP.map((p) => fmtFixed(p, 2)).join(' / ') },
    ];
    if (s.permP !== null) out.push({ label: `p z tasowań T² (${fmtInt(RESAMPLES)})`, text: fmtP(s.permP), value: s.permP });
    if (s.energy) {
      out.push({ label: 'odległość energetyczna E', text: `${fmtFixed(s.energy.E, 3)} m`, value: s.energy.E });
      out.push({ label: `p odległości energetycznej (${fmtInt(RESAMPLES)} tasowań)`, text: fmtP(s.energy.p), value: s.energy.p, strong: true });
    }
    if (s.worlds) {
      const n = Math.max(1, s.worlds.done);
      out.push({ label: `alarmy Hotellinga w światach (p ≤ ${fmtPct(ALPHA)})`, text: `${fmtPct(s.worlds.hot / n, 0)} z ${fmtInt(s.worlds.done)}`, value: s.worlds.hot / n });
      out.push({ label: 'alarmy odległości energetycznej', text: `${fmtPct(s.worlds.energy / n, 0)} z ${fmtInt(s.worlds.done)}`, value: s.worlds.energy / n });
    }
    return out;
  },
  actions: [
    {
      id: 'tasowania',
      label: `${fmtInt(RESAMPLES)} tasowań`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        const permP = permutationP(s.data.before, s.data.after, RESAMPLES, rng);
        return { ...s, permP, energy: energyOf(s.data.before, s.data.after, rng) };
      },
    },
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS + 1);
        let w = noAlarms();
        for (let i = 0; i < WORLDS; i++) {
          const a = alarmsOf(drawWorld(s.spec, rng), rng, WORLD_SHUFFLES);
          w = { done: w.done + 1, hot: w.hot + a.hot, energy: w.energy + a.energy, minT: w.minT + a.minT, bonferroni: w.bonferroni + a.bonferroni };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};
