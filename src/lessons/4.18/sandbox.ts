import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Env, Params, Readout } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { type Vec3 } from '../../world';
import {
  CELLS, FORK, HALL_NAME, METHODS, METHOD_NAME, N_PROBES, RADIUS, RADIUS_MAX, RADIUS_MIN, ZONE_CHOICES,
  ballEstimate, ballTruth, cubeSide, floorDiscrepancy, hallSize, isRandomized, layout, layoutData, probesNom, world,
  type Coverage, type HallId, type LayoutOptions, type Method,
} from './model';
import { hallScene, pct2 } from './scene';

export const SANDBOX_REPEATS = 20;
const N_VALUES = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

export interface SandboxState {
  method: Method;
  zone: HallId;
  size: Vec3;
  /** Punkty hali (m) i ich pokrycie. */
  pts: Vec3[];
  cov: Coverage;
  estimate: number;
  truth: number;
  discrepancy: number;
  top: boolean;
  /** Oszacowania z kolejnych powtórzeń (po akcji „Powtórz 20 razy”). */
  repeats: number[];
}

const methodOf = (p: Params): Method => (METHODS.includes(p.metoda as Method) ? (p.metoda as Method) : 'losowe');
const zoneOf = (p: Params): HallId => (ZONE_CHOICES.includes(p.obszar as HallId) ? (p.obszar as HallId) : 'arena');
export function optionsOf(p: Params, size: Vec3): LayoutOptions {
  return { n: Number(p.n) || N_PROBES, size, radius: Number(p.promien) || RADIUS, haltonFromOne: p.start !== false, scramble: p.przemieszany === true };
}
/** Który „świat” (potomek strumienia) daje losowość metody — te same co w krokach lekcji. */
const worldOf = (m: Method): number => (m === 'drganie' ? FORK.drganie : m === 'poisson' ? FORK.poisson : FORK.losowe);

function init(env: Env): SandboxState {
  const method = methodOf(env.params), zone = zoneOf(env.params), size = hallSize(zone);
  const pts = layout(method, world(env, worldOf(method)), optionsOf(env.params, size));
  const { cov } = layoutData(pts, size);
  return { method, zone, size, pts, cov, estimate: ballEstimate(pts, size), truth: ballTruth(size), discrepancy: floorDiscrepancy(pts, size), top: env.params.gora === true, repeats: [] };
}

const m2 = (v: number): string => `${fmtFixed(v, 2)} m`;
const pp = (v: number): string => `${fmtSigned(v * 100, 2)} punktu procentowego`;

function readouts(s: SandboxState, env: Env): Readout[] {
  const n = s.pts.length, asked = Number(env.params.n) || N_PROBES;
  const out: Readout[] = [
    { label: 'liczba sond', text: n === asked ? fmtInt(n) : `${fmtInt(n)} (z ${fmtInt(asked)} zadanych)`, value: n },
    { label: 'najmniejszy odstęp sond', text: s.cov.minGap === null ? '—' : m2(s.cov.minGap), ...(s.cov.minGap === null ? {} : { value: s.cov.minGap }), strong: s.method === 'poisson' },
    { label: `największa dziura (siatka próbna ${fmtInt(s.cov.steps)}³)`, text: m2(s.cov.hole), value: s.cov.hole, tag: 'dziura', strong: true },
    { label: 'oszacowanie części hali w kuli', text: pct2(s.estimate), value: s.estimate },
    { label: 'prawdziwa część hali w kuli', text: pct2(s.truth), value: s.truth },
    { label: 'błąd oszacowania', text: pp(s.estimate - s.truth) },
    { label: 'rozbieżność rzutu na podłogę (2D)', text: fmtFixed(s.discrepancy, 3), value: s.discrepancy },
  ];
  if (s.repeats.length >= 2) {
    const sp = sd(s.repeats, 1), lo = Math.min(...s.repeats), hi = Math.max(...s.repeats);
    out.push(
      { label: `rozrzut oszacowań z ${fmtInt(s.repeats.length)} powtórzeń (przez liczbę powtórzeń − 1)`, text: `${fmtFixed(sp * 100, 2)} punktu procentowego`, strong: true },
      { label: 'zakres oszacowań', text: `${pct2(lo)} — ${pct2(hi)}` },
      { label: 'średnia oszacowań', text: pct2(mean(s.repeats)), value: mean(s.repeats) },
    );
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metoda', label: 'Rozmieszczenie', kind: 'choice', default: 'losowe', options: METHODS.map((m) => ({ value: m, label: METHOD_NAME[m] })) },
    { id: 'obszar', label: 'Hala', kind: 'choice', default: 'arena', options: ZONE_CHOICES.map((z) => ({ value: z, label: HALL_NAME[z] })) },
    { id: 'n', label: 'Liczba punktów', help: 'Dla siatek: najbliższy sześcian liczby (bok kratek to pierwiastek trzeciego stopnia).', kind: 'slider', default: N_PROBES, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'promien', label: 'Promień dysku Poissona', kind: 'slider', default: RADIUS, min: RADIUS_MIN, max: RADIUS_MAX, step: 0.1, format: (v) => `${fmtNum(v, 1)} m` },
    { id: 'start', label: 'Halton od punktu 1 (bez rogu hali)', kind: 'toggle', default: true },
    { id: 'przemieszany', label: 'Przemieszanie (Halton, Sobol)', kind: 'toggle', default: false },
    { id: 'gora', label: 'Rzut z góry', kind: 'toggle', default: false },
  ],
  init,
  view: (s) => hallScene({
    size: s.size, pts: s.pts, cov: s.cov, top: s.top,
    cells: s.method === 'siatka' || s.method === 'drganie' ? cubeSide(s.pts.length) : null,
    caption: `${METHOD_NAME[s.method]}, ${HALL_NAME[s.zone]}: ${probesNom(s.pts.length)}. Pomarańczowa kula to największa dziura, kreska to najbliższa para.`,
  }),
  readouts,
  actions: [{
    id: 'powtorz', label: `Powtórz ${fmtInt(SANDBOX_REPEATS)} razy`,
    *run(state, env) {
      const base = world(env, FORK.powtorki), o = optionsOf(env.params, state.size);
      const fixed = !isRandomized(state.method, o), reps: number[] = [];
      for (let r = 0; r < SANDBOX_REPEATS; r++) {
        reps.push(fixed ? state.estimate : ballEstimate(layout(state.method, base.fork(), o), state.size));
        yield { ...state, repeats: [...reps] };
      }
      return { ...state, repeats: reps };
    },
    progress: (s) => s.repeats.length / SANDBOX_REPEATS,
  }],
  intro: `Wybierz rozmieszczenie, liczbę punktów i halę (domyślnie: ${fmtInt(N_PROBES)} losowych sond w Arenie, jak w kroku 1). Odczyty pokazują pokrycie (najmniejszy odstęp, największa dziura) i oszacowanie części hali w kuli wokół środka. „Powtórz ${fmtInt(SANDBOX_REPEATS)} razy” pokazuje rozrzut oszacowania: metody losowe i przemieszane dają za każdym razem inny wynik, siatka oraz Halton i Sobol bez przemieszania (przełącznik „Przemieszanie”) wciąż ten sam. Kratki siatki i drgania to ${fmtInt(CELLS)}³ przy ${fmtInt(N_PROBES)} punktach. „Rzut z góry” pokazuje, jak plan hali ukrywa wysokość.`,
};
