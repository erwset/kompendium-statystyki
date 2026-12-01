/** Lekcja 12.4 — piaskownica: wszystkie pokrętła porównania map i dwie akcje („świat bez zmiany”, „100 światów”). */
import { fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA, CLUSTER_THR, PER_GROUP, PERMS, PRESENCE, SAMPLES, SHIFT, STREAM_DATA, STREAM_NULL, STREAM_NULL_PERM, STREAM_PERM, analyze, countBelow, drawWorld,
  type Analysis, type World,
} from './model';
import { REGION_AT, WIDOK_OPTIONS, clusterView, diffView, massText, pText, pView, ratioView, regionOfCells, sceneOf, tasowan, voxelTv, wokseli, zoneTv, type Widok } from './scene';

export interface SandboxState { world: World; zero: boolean; hundred: { done: number; hits: number } | null }
export const HUNDRED = 100, HUNDRED_PERMS = 49;

const optsOf = (env: Env, shift?: number) => ({
  perGroup: Number(env.params.n), samples: Number(env.params.probki), shift: shift ?? Number(env.params.przesuniecie) / 100, cell: Number(env.params.bok),
});
export const sandboxAnalysis = (d: SandboxState, env: Env): Analysis => analyze(d.world, Number(env.params.tasowania), env.seed, d.zero ? STREAM_NULL_PERM : STREAM_PERM);
const thrOf = (env: Env): number => Math.round(Number(env.params.prog) * 100) / 10000;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: PER_GROUP, min: 10, max: 80, step: 10, format: (v) => fmtInt(v) },
    { id: 'probki', label: 'Próbek na sesję', kind: 'slider', default: SAMPLES, min: 100, max: 1000, step: 100, format: (v) => fmtInt(v) },
    { id: 'przesuniecie', label: 'Prawdziwe przesunięcie na balkon', kind: 'slider', default: Math.round(SHIFT * 100), min: 0, max: 15, step: 1, format: (v) => `${fmtInt(v)} ${plural(v, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}` },
    { id: 'bok', label: 'Bok woksela', kind: 'slider', default: 0.5, values: [0.5, 1, 2], format: (v) => `${fmtNum(v)} m` },
    { id: 'prog', label: 'Próg skupiska', kind: 'slider', default: Math.round(CLUSTER_THR * 1e4) / 100, min: 0.1, max: 0.5, step: 0.05, format: (v) => `${fmtFixed(v, 2)} punktu procentowego` },
    { id: 'obecnosc', label: 'Próg obecności dla ilorazu', kind: 'slider', default: Math.round(PRESENCE * 1e4) / 100, min: 0, max: 0.2, step: 0.01, format: (v) => `${fmtFixed(v, 2)}%` },
    { id: 'mapa', label: 'Mapa', kind: 'choice', default: 'skupiska', options: [
      { value: 'roznica', label: 'różnica' }, { value: 'iloraz', label: 'iloraz' }, { value: 'p', label: 'p bez poprawki' },
      { value: 'pmax', label: 'p z poprawką maksimum' }, { value: 'skupiska', label: 'skupiska' },
    ] },
    { id: 'tasowania', label: 'Liczba tasowań', kind: 'slider', default: PERMS, values: [199, 999], format: (v) => fmtInt(v) },
    { id: 'widok', label: 'Widok', kind: 'choice', default: '3d', options: WIDOK_OPTIONS },
  ],
  init: (env) => ({ world: drawWorld(env.rng(STREAM_DATA), optsOf(env)), zero: false, hundred: null }),
  view: (d, env) => {
    const a = sandboxAnalysis(d, env), w = env.params.widok as Widok, label = d.zero ? 'Świat bez zmiany' : 'Dane';
    switch (env.params.mapa) {
      case 'roznica': return sceneOf(diffView(a, w));
      case 'iloraz': return sceneOf(ratioView(a, Number(env.params.obecnosc) / 100, w));
      case 'p': return sceneOf(pView(a, 'unc', w, `${label}, bez poprawki`));
      case 'pmax': return sceneOf(pView(a, 'max', w, `${label}, poprawka maksimum`));
      default: return sceneOf(clusterView(a, thrOf(env), w, label));
    }
  },
  readouts: (d, env) => {
    const a = sandboxAnalysis(d, env), cl = a.clustersAt(thrOf(env)).clusters, top = cl[0];
    const out: Readout[] = [
      { label: 'świat', text: d.zero ? 'bez zmiany (nowe losowanie)' : 'dane z suwaków' },
      { label: 'wokseli z danymi', text: fmtInt(a.active.length), value: a.active.length },
      { label: 'istotnych bez poprawki', text: fmtInt(countBelow(a, a.pUnc)), value: countBelow(a, a.pUnc) },
      { label: 'istotnych z poprawką maksimum', text: fmtInt(countBelow(a, a.pMax)), value: countBelow(a, a.pMax), strong: true },
      { label: 'istotnych skupisk', text: fmtInt(cl.filter((c) => c.p < ALPHA).length), value: cl.filter((c) => c.p < ALPHA).length, strong: true },
      { label: 'największe skupisko', text: top ? `${REGION_AT[regionOfCells(a.grid, top.cells)]}: ${massText(top.mass, top.sign)}, ${wokseli(top.cells.length)}, p = ${pText(top.p)}` : 'brak' },
      { label: 'przesunięty ruch: woksele', text: `${fmtFixed(voxelTv(a).tv, 1)}%`, value: voxelTv(a).tv / 100 },
      { label: 'przesunięty ruch: strefy', text: `${fmtFixed(zoneTv(a).tv, 1)}%`, value: zoneTv(a).tv / 100 },
    ];
    if (d.hundred) out.push({ label: `światy z istotnym skupiskiem (${fmtInt(d.hundred.done)} z ${fmtInt(HUNDRED)})`, text: fmtPct(d.hundred.hits / Math.max(1, d.hundred.done)), value: d.hundred.hits / Math.max(1, d.hundred.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'zero', label: 'Świat bez zmiany',
      *run(d, env) {
        return { ...d, zero: true, world: drawWorld(env.rng(STREAM_NULL), optsOf(env, 0)) };
      },
    },
    {
      id: 'sto', label: '100 światów',
      *run(d, env) {
        let cur: SandboxState = { ...d, hundred: { done: 0, hits: 0 } };
        for (let i = 0; i < HUNDRED; i++) {
          const w = drawWorld(env.rng(100 + i), optsOf(env));
          yield cur; // porcja: losowanie, potem tasowania
          const a = analyze(w, HUNDRED_PERMS, env.seed, 1000 + i);
          const hit = a.clustersAt(thrOf(env)).clusters.some((c) => c.p < ALPHA);
          cur = { ...cur, hundred: { done: i + 1, hits: cur.hundred!.hits + (hit ? 1 : 0) } };
          if (i < HUNDRED - 1) yield cur;
        }
        return cur;
      },
      progress: (d) => (d.hundred ? d.hundred.done / HUNDRED : 0),
    },
  ],
  intro: `Mapa „skupiska” pokazuje bryły zmiany z p po poprawce. „Świat bez zmiany” losuje nowe dane z tym samym modelem, ale bez przesunięcia. „100 światów” losuje sto nowych par tygodni przy bieżących suwakach (po ${tasowan(HUNDRED_PERMS)}) i liczy, w ilu powstaje istotne skupisko. Sprawdź: przy przesunięciu 0 wychodzi około 5% światów; przy wokselu 2 m skupiska łatwiej wykryć, ale balkon zlewa się ze schodami.`,
};
