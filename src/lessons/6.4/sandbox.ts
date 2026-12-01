/**
 * Lekcja 6.4 — piaskownica: liczebność, udział rozproszonych zdarzeń, odległość usterki od środka Areny, waga
 * ściągania w C, widok z góry. Przy ustawieniach domyślnych (10 zdarzeń, 30%, 1 m, 0,5) pokazuje te same dni co
 * kroki: ten sam strumień i ten sam podział na dni. Akcja „kolejne 1 000 dni” dokłada dni porcjami.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import {
  ANCHOR_CENTERED,
  ANCHOR_NO_SCATTER,
  DAYS,
  ESTS,
  N0,
  N_VALUES,
  OFFSET,
  SCATTER_SHARE,
  SHRINK,
  STREAM_SIM,
  scoreOf,
  shrinkShots,
  simulate,
  truthAt,
  type Est,
  type Score,
  type World,
} from './model';
import { CAM_MAIN, CAM_TOP, NAME, dni, m, outsideCount, przyZdarzeniach, rmseFormula, targetsScene, zdarzen } from './scene';

const ADD = 1000;
const CHUNK = 100;

export interface SandboxState {
  n: number;
  world: World;
  weight: number;
  top: boolean;
  which: Est;
  /** Strzały A i B ze wszystkich dni (względem prawdy). */
  a: Float64Array;
  b: Float64Array;
  /** Do ilu dni dolicza akcja (poza akcją = liczba dni). */
  goal: number;
}

const pickNum = (v: unknown, lo: number, hi: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const isEst = (v: unknown): v is Est => v === 'A' || v === 'B' || v === 'C';

const daysOf = (s: Pick<SandboxState, 'a'>): number => s.a.length / 2;

/** Nazwa przepisu; C przy innej wadze niż w lekcji to już nie „pół na pół”. */
const nameOf = (s: Pick<SandboxState, 'weight'>, e: Est): string => (e === 'C' && s.weight !== SHRINK ? `ściąganie, waga ${fmtNum(s.weight, 1)}` : NAME[e]);

function shotsOf(s: SandboxState): Record<Est, Float64Array> {
  return { A: s.a, B: s.b, C: shrinkShots(s.a, s.weight, s.world.offset) };
}

const scoreCache = new WeakMap<Float64Array, Map<number, Record<Est, Score>>>();
export function sandboxScores(s: SandboxState): Record<Est, Score> {
  let byW = scoreCache.get(s.a);
  if (!byW) {
    byW = new Map();
    scoreCache.set(s.a, byW);
  }
  let r = byW.get(s.weight);
  if (!r) {
    const sh = shotsOf(s);
    r = { A: scoreOf(sh.A), B: scoreOf(sh.B), C: scoreOf(sh.C) };
    byW.set(s.weight, r);
  }
  return r;
}

function draw(env: Env, n: number, w: World, count: number, skip: number, key?: string) {
  return simulate(env.rng(STREAM_SIM), n, w, count, key, skip);
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Zdarzeń dziennie', kind: 'slider', default: N0, values: [...N_VALUES], format: (v) => zdarzen(v) },
    { id: 'share', label: 'Udział zdarzeń rozproszonych', kind: 'slider', default: SCATTER_SHARE, min: 0, max: 0.5, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'offset', label: 'Odległość usterki od środka Areny', kind: 'slider', default: OFFSET, min: 0, max: 3, step: 0.5, format: (v) => `${fmtNum(v, 1)} m` },
    { id: 'weight', label: 'Waga środka Areny w przepisie C', kind: 'slider', default: SHRINK, min: 0, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'which', label: 'Wzór dla tarczy', kind: 'choice', default: 'C', options: ESTS.map((e) => ({ value: e, label: `${e}: ${NAME[e]}` })) },
    { id: 'top', label: 'Widok z góry', kind: 'toggle', default: false },
  ],
  intro: `Ustaw świat i przepisy. Sprawdź dwa przypadki. Bez rozproszonych zdarzeń (${fmtPct(0)}) średnia wygrywa z medianą — przy ${przyZdarzeniach(N0)} zwykle A ${m(ANCHOR_NO_SCATTER.A)}, B ${m(ANCHOR_NO_SCATTER.B)}: mediana traci dokładność, gdy nie ma czego odrzucać. Z usterką w samym środku Areny wygrywa C — bez obciążenia, z rozrzutem ok. ${m(ANCHOR_CENTERED.C)}. Ściąganie pomaga tylko wtedy, gdy cel ściągania leży blisko prawdy.`,
  init(env) {
    const n = typeof env.params.n === 'number' && N_VALUES.includes(env.params.n) ? env.params.n : N0;
    const world: World = { share: Math.round(pickNum(env.params.share, 0, 0.5, SCATTER_SHARE) * 20) / 20, offset: Math.round(pickNum(env.params.offset, 0, 3, OFFSET) * 2) / 2 };
    const weight = Math.round(pickNum(env.params.weight, 0, 1, SHRINK) * 10) / 10;
    const sims = draw(env, n, world, DAYS, 0, `${env.seed}|${n}|${world.share}|${world.offset}`);
    return { n, world, weight, top: env.params.top === true, which: isEst(env.params.which) ? env.params.which : 'C', a: sims.a, b: sims.b, goal: DAYS };
  },
  view(s) {
    const sc = sandboxScores(s);
    const sh = shotsOf(s);
    const d = daysOf(s);
    const out = ESTS.filter((e) => outsideCount(sh[e], d) > 0).map((e) => `${e}: ${fmtInt(outsideCount(sh[e], d))}`);
    const tail = out.length > 0 ? ` Strzały poza wycinkiem (nie widać ich na tarczy) — ${out.join(', ')}.` : '';
    return targetsScene({
      shots: sh,
      count: d,
      centers: sc,
      readouts: sc,
      truth: true,
      truthXZ: truthAt(s.world.offset),
      camera: s.top ? CAM_TOP : CAM_MAIN,
      names: { C: nameOf(s, 'C') },
      caption: `${dni(d)} po ${zdarzen(s.n)}, rozproszonych ${fmtPct(s.world.share)}, usterka ${m(s.world.offset, 1)} od środka Areny, waga środka w C ${fmtNum(s.weight, 1)}.${tail}`,
    });
  },
  readouts(s): Readout[] {
    const sc = sandboxScores(s);
    const w = sc[s.which];
    return [
      ...ESTS.map((e): Readout => ({ label: `błąd łączny ${e}: ${nameOf(s, e)} (m)`, text: fmtFixed(sc[e].rmse, 2), value: sc[e].rmse, tag: e, strong: e === s.which })),
      { label: `obciążenie ${s.which} (m)`, text: fmtFixed(w.bias, 2), value: w.bias, tag: `srodek-${s.which}` },
      { label: `rozrzut ${s.which} (m)`, text: fmtFixed(w.spread, 2), value: w.spread, tag: s.which },
      { label: 'strzałów na tarczę', text: fmtInt(daysOf(s)), value: daysOf(s) },
    ];
  },
  formulas(s): LiveFormula[] {
    return [rmseFormula(s.which, sandboxScores(s)[s.which], nameOf(s, s.which))];
  },
  actions: [
    {
      id: 'dni',
      label: `kolejne ${dni(ADD)}`,
      *run(start, env) {
        const goal = daysOf(start) + ADD;
        let s: SandboxState = { ...start, goal };
        while (daysOf(s) < goal) {
          const add = Math.min(CHUNK, goal - daysOf(s));
          const more = draw(env, s.n, s.world, add, daysOf(s));
          const a = new Float64Array(s.a.length + 2 * add);
          const b = new Float64Array(s.b.length + 2 * add);
          a.set(s.a);
          a.set(more.a, s.a.length);
          b.set(s.b);
          b.set(more.b, s.b.length);
          s = { ...s, a, b };
          if (daysOf(s) < goal) yield s;
        }
        return s;
      },
      progress: (s) => (s.goal > 0 ? 1 - (s.goal - daysOf(s)) / ADD : 1),
    },
  ],
};
