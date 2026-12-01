/**
 * Piaskownica 4.5: wybór generatora (RANDU, LCG 65 533, minstd, PCG32, LCG z własnym mnożnikiem),
 * liczba trójek, kamera (suwaki albo mysz) i przycisk „pokaż kierunek płaszczyzn” (z latticeTest).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Vec3 } from '../../engine/types';
import {
  A, ANGLE_STEP, B_GEN, DEFAULT_VIEW, EDGE, M, MINSTD, N_TRIPLES, OWN_MULTS, RANDU_LAT, TWO32, deviationDeg, edgeAzimuth,
  latticeFor, lcgStates, pcgWords, planesHit, relationShare, unitTriples, type Lattice,
} from './model';
import { ORIGIN, axisTitles, cubeActors, dotsActor, orthoCam, perspCam, planesActor } from './scene';

export interface SandboxState {
  gen: string;
  a: number;
  m: number;
  /** Kolejne liczby generatora (stany LCG albo słowa PCG32). */
  xs: number[];
  /** Kamera ustawiona wzdłuż płaszczyzn (przycisk). */
  snap: boolean;
}

export const GEN_LABEL: Record<string, string> = {
  randu: `RANDU (${fmtInt(A)})`,
  b: `LCG ${fmtInt(B_GEN.multiplier)}`,
  minstd: `minstd (${fmtInt(MINSTD.multiplier)})`,
  pcg: 'PCG32',
  own: 'LCG własny',
};
const MAX_DRAWN_PLANES = 40;

const triCache = new WeakMap<readonly number[], Vec3[]>();
export function triplesOf(xs: readonly number[], m: number): Vec3[] {
  let t = triCache.get(xs);
  if (!t) {
    t = unitTriples(xs, m);
    triCache.set(xs, t);
  }
  return t;
}

/** Ziarno LCG z ziarna lekcji: przy zakresie 2^31 nieparzyste, przy minstd od 1 do zakres − 1. */
export const lcgSeed = (seed: number, m: number): number => (m === M ? (Math.abs(seed) % M) | 1 : (Math.abs(seed) % (m - 1)) + 1);

function generator(env: Env): { gen: string; a: number; m: number } {
  const gen = String(env.params.gen);
  if (gen === 'b') return { gen, a: B_GEN.multiplier, m: M };
  if (gen === 'minstd') return { gen, a: MINSTD.multiplier, m: MINSTD.modulus };
  if (gen === 'pcg') return { gen, a: 0, m: TWO32 };
  if (gen === 'own') return { gen, a: Number(env.params.mult), m: M };
  return { gen: 'randu', a: A, m: M };
}

export const latticeOf = (d: SandboxState): Lattice | null => (d.gen === 'pcg' ? null : latticeFor(d.a, d.m));

/** Kąty kamery: z suwaków albo — po przycisku — wzdłuż płaszczyzn. */
function camAngles(d: SandboxState, env: Env): { az: number; el: number } {
  const lat = latticeOf(d);
  if (d.snap && lat) return { az: edgeAzimuth(lat.h), el: 0 };
  return { az: Number(env.params.az), el: Number(env.params.el) };
}

const deg = (v: number): string => `${fmtNum(v, 1)}°`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'gen', label: 'Generator', kind: 'choice', default: 'randu', options: Object.entries(GEN_LABEL).map(([value, label]) => ({ value, label })) },
    { id: 'mult', label: 'Mnożnik LCG własnego', help: `Przyrost 0, zakres ${fmtInt(M)}. Działa przy generatorze „LCG własny”.`, kind: 'slider', default: A, values: [...OWN_MULTS].sort((p, q) => p - q), format: (v) => fmtInt(v) },
    { id: 'n', label: 'Liczba trójek', kind: 'slider', default: N_TRIPLES, min: 300, max: 10_000, step: 100, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'az', label: 'Azymut kamery', kind: 'slider', default: DEFAULT_VIEW.az, min: 0, max: 360, step: ANGLE_STEP, format: deg },
    { id: 'el', label: 'Elewacja kamery', kind: 'slider', default: DEFAULT_VIEW.el, min: -90, max: 90, step: ANGLE_STEP, format: deg },
    { id: 'mysz', label: 'Kamera obracana myszą (zamiast suwaków)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const { gen, a, m } = generator(env);
    const n = Math.round(Number(env.params.n)) + 2;
    const xs = gen === 'pcg' ? pcgWords(env, n) : lcgStates(a, m, n, lcgSeed(env.seed, m));
    return { gen, a, m, xs, snap: false };
  },
  view: (d, env): SceneSpec => {
    const { az, el } = camAngles(d, env);
    const lat = latticeOf(d);
    const ts = triplesOf(d.xs, d.m);
    const size = ts.length > 5000 ? 0.07 : 0.09;
    const actors = [...cubeActors('kostka'), dotsActor('sondy', ts, ORIGIN, 'blue', size), axisTitles('kostka', az, el)];
    if (d.snap && lat && lat.planes <= MAX_DRAWN_PLANES) actors.push(planesActor('plaszczyzny', lat.h));
    const camera = env.params.mysz === true && !d.snap ? perspCam(az, el, true) : orthoCam(az, el);
    return { camera, actors, caption: `${GEN_LABEL[d.gen]}: ${fmtInt(ts.length)} trójek kolejnych liczb.` };
  },
  readouts: (d, env): Readout[] => {
    const lat = latticeOf(d);
    const { az, el } = camAngles(d, env);
    const out: Readout[] = [{ label: 'kamera', text: `azymut ${deg(az)}, elewacja ${deg(el)}` }];
    if (!lat) {
      out.push({ label: 'liczba płaszczyzn', text: d.gen === 'pcg' ? 'brak — generator miesza wynik' : 'nie znaleziono małej rodziny', strong: true });
      if (d.gen === 'pcg') out.push({ label: 'trójki spełniające zależność RANDU', text: fmtPct(relationShare(d.xs, RANDU_LAT.h, d.m), 1) });
      return out;
    }
    const gapM = lat.spacing * EDGE;
    out.push(
      { label: 'liczba płaszczyzn', text: fmtInt(lat.planes), value: lat.planes, strong: true, tag: 'plaszczyzny' },
      gapM >= 0.1
        ? { label: 'odstęp płaszczyzn [m]', text: fmtFixed(gapM, 2), value: gapM }
        : { label: 'odstęp płaszczyzn [cm]', text: fmtFixed(gapM * 100, 1), value: gapM * 100 },
      { label: 'płaszczyzny z sondami', text: fmtInt(planesHit(d.xs, lat.h, d.m)), value: planesHit(d.xs, lat.h, d.m) },
      { label: 'trójki spełniające zależność', text: fmtPct(relationShare(d.xs, lat.h, d.m), 1) },
      { label: 'odchylenie kamery od płaszczyzn', text: deg(deviationDeg(az, el, lat.h)) },
    );
    return out;
  },
  actions: [{
    id: 'kierunek',
    label: 'Pokaż kierunek płaszczyzn',
    // eslint-disable-next-line require-yield
    run: function* (d) {
      return { ...d, snap: true };
    },
  }],
  intro: `Wybierz generator i szukaj warstw suwakami azymutu i elewacji. Przycisk „Pokaż kierunek płaszczyzn” ustawia kamerę poziomo wzdłuż płaszczyzn, jeśli generator je ma; ruch suwaka wraca do ręcznego sterowania. Przy minstd i mnożniku ${fmtInt(OWN_MULTS[5])} płaszczyzn są setki, a ich odstęp to mniej niż centymetr — nie zobaczysz ich nawet z właściwego kierunku. Ziarno RANDU i innych LCG to ziarno pod sceną (przy zakresie ${fmtInt(M)} poprawione na nieparzyste).`,
};
