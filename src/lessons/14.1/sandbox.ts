/**
 * Lekcja 14.1 — piaskownica: k-średnich na żywo, krok po kroku albo do końca.
 * Przebieg = najlepszy (najmniejsza suma kwadratów) z kilku startów; stan = numer pokazanego kroku jego śladu.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { kMeans, standardizeFeatures, type Rows } from '../../stats/cluster';
import { K_TRUE, N, RESTARTS, SECONDS, SEP_DEFAULT, SIL_LIMIT, SIL_SAMPLE, agreement, drawPlayers, rngs, silhouetteOf, type Players } from './model';
import { clusterTable, cloudScene, pct, sil2 } from './scene';

export interface SandboxRun {
  players: Players;
  space: Rows;
  trace: Array<{ labels: number[]; centers: number[][]; wcss: number }>;
  k: number;
  seconds: boolean;
  sils: Map<number, number>;
}

const cache = new Map<string, SandboxRun>();

/** Przebieg dla bieżących ustawień (raz na zestaw ustawień i ziarno). */
export function sandboxRun(env: Env): SandboxRun {
  const p = env.params;
  const n = Math.round(Number(p.n ?? N)), k = Math.round(Number(p.k ?? K_TRUE)), restarts = Math.round(Number(p.restarty ?? RESTARTS));
  const sep = Number(p.odstep ?? SEP_DEFAULT), seconds = p.sekundy === true, standardize = p.standaryzacja !== false;
  const pp = p.plusplus !== false, none = p.brak === true;
  const key = JSON.stringify([env.seed, n, k, restarts, sep, seconds, standardize, pp, none]);
  const hit = cache.get(key);
  if (hit) return hit;
  const g = rngs(env);
  const players = drawPlayers(g.data, { n, separation: sep, structure: none ? 'none' : 'segments' });
  const raw = seconds ? players.rows.map((r) => [r[0], r[1], r[2] * SECONDS]) : players.rows;
  const st = standardizeFeatures(raw, 1);
  const space: Rows = standardize ? st.rows : raw;
  // środki z przestrzeni algorytmu z powrotem do minut (do rysowania)
  const back = (c: ArrayLike<number>): number[] => [0, 1, 2].map((j) => (standardize ? c[j] * st.sds[j] + st.means[j] : c[j]) / (j === 2 && seconds ? SECONDS : 1));
  let best: ReturnType<typeof kMeans> | null = null;
  for (let r = 0; r < restarts; r++) {
    const run = kMeans(space, k, { init: pp ? 'plusplus' : 'random', rng: g.start, trace: true });
    if (!best || run.wcss < best.wcss) best = run;
  }
  const trace = (best as ReturnType<typeof kMeans>).trace.map((t) => ({ labels: Array.from(t.labels), centers: t.centers.map(back), wcss: t.wcss }));
  const out: SandboxRun = { players, space, trace, k, seconds, sils: new Map() };
  if (cache.size > 24) cache.clear();
  cache.set(key, out);
  return out;
}

export function sandboxSil(run: SandboxRun, step: number, env: Env): number {
  const hit = run.sils.get(step);
  if (hit !== undefined) return hit;
  const s = silhouetteOf(run.space, run.trace[step].labels, rngs(env).extra);
  run.sils.set(step, s);
  return s;
}

export interface SandboxState { step: number }
const last = (env: Env): number => sandboxRun(env).trace.length - 1;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'k', label: 'Liczba skupisk k', kind: 'slider', default: K_TRUE, min: 1, max: 8, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: N, min: 100, max: 2000, step: 1, scale: 'log', values: [100, 200, 300, 600, 1000, 2000], format: (v) => fmtInt(v) },
    { id: 'odstep', label: 'Odstęp między typami', help: '0 = średnie typów w jednym miejscu, 2 = jak w lekcji, 3 = daleko.', kind: 'slider', default: SEP_DEFAULT, min: 0, max: 3, step: 0.25, format: (v) => fmtFixed(v, 2) },
    { id: 'restarty', label: 'Liczba startów', kind: 'slider', default: RESTARTS, min: 1, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'standaryzacja', label: 'Standaryzacja', kind: 'toggle', default: true },
    { id: 'sekundy', label: 'Sesja w sekundach', kind: 'toggle', default: false },
    { id: 'plusplus', label: 'Start k-means++', help: 'Wyłączony: start losowy (k losowych graczy).', kind: 'toggle', default: true },
    { id: 'brak', label: 'Dane bez struktury', kind: 'toggle', default: false },
  ],
  init: () => ({ step: 0 }),
  view: (d, env) => {
    const run = sandboxRun(env), t = run.trace[Math.min(d.step, run.trace.length - 1)];
    return cloudScene({ rows: run.players.rows, labels: t.labels, centers: t.centers, seconds: run.seconds, table: clusterTable(t.labels, t.centers, run.seconds), caption: d.step === 0 ? 'Start: środki startowe i pierwsze przypisanie.' : `Po obrocie ${d.step}.` });
  },
  readouts: (d, env) => {
    const run = sandboxRun(env), step = Math.min(d.step, run.trace.length - 1), t = run.trace[step];
    const s = sandboxSil(run, step, env), n = run.players.rows.length;
    const out: Readout[] = [
      { label: 'obroty', text: `${fmtInt(step)} z ${fmtInt(run.trace.length - 1)}` },
      { label: 'suma kwadratów', text: fmtInt(t.wcss), value: Math.round(t.wcss) },
      Number.isFinite(s)
        ? { label: n > SIL_LIMIT ? `średnia sylwetka (próbka ${fmtInt(SIL_SAMPLE)} graczy)` : 'średnia sylwetka', text: sil2(s), value: s, strong: true }
        : { label: 'średnia sylwetka', text: 'brak (jedno skupisko)' },
    ];
    out.push(run.players.truth
      ? { label: 'zgodność z prawdziwymi typami', text: pct(agreement(t.labels, run.players.truth, run.k)), value: agreement(t.labels, run.players.truth, run.k) }
      : { label: 'zgodność z prawdziwymi typami', text: 'brak typów (dane bez struktury)' });
    return out;
  },
  actions: [
    { id: 'krok', label: 'Krok algorytmu', run: function* (d, env) { return { step: Math.min(last(env), d.step + 1) }; } },
    {
      id: 'koniec', label: 'Do końca',
      run: function* (d, env) {
        let s = d.step;
        while (s < last(env)) { s += 1; if (s < last(env)) yield { step: s }; }
        return { step: s };
      },
    },
  ],
  intro: 'Ustaw liczbę skupisk, odstęp między typami i jednostkę sesji, potem klikaj „Krok algorytmu” (jeden obrót: przesuń środki, przypisz graczy) albo „Do końca”. Wyłącz standaryzację i włącz sekundy — patrz, jak spada zgodność z prawdziwymi typami. Przesuń odstęp do 0 — kolory zostają, sylwetka spada. Inne losowanie: pole „Ziarno” pod sceną.',
};
