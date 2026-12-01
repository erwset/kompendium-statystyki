/**
 * Lekcja 8.D4 — piaskownica: macierz par dla dowolnej liczby grup i wybranej metody porównań,
 * akcja „1 000 światów bez efektu” — odsetek światów z choć jednym alarmem dla każdej metody.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA,
  METHODS,
  STREAM_SANDBOX,
  STREAM_SANDBOX_WORLDS,
  methodPairs,
  methodWorlds,
  pairsOf,
  sandboxGroups,
  sandboxSizes,
  summarize,
  tukeyPairs,
  type Method,
  type Pair,
  type SandboxSetup,
} from './model';
import { matrixActors, type MatrixGeom } from './scene';

export const SANDBOX_WORLDS = 1000;
const CHUNK = 10;

export const METHOD_LABELS: Record<Method, string> = {
  none: 'bez poprawki',
  bonferroni: 'Bonferroni',
  holm: 'Holm',
  tukey: 'Tukey',
  gh: 'Games–Howell',
  dunn: 'Dunn (Holm)',
};

export interface SandboxState {
  o: SandboxSetup;
  method: Method;
  groups: number[][];
  pairs: Pair[];
  hits: number[] | null;
  done: number;
}

export const setupOf = (env: Env): SandboxSetup => ({
  k: Number(env.params.k ?? 4),
  n: Number(env.params.n ?? 10),
  gap: Number(env.params.gap ?? 2),
  spread: env.params.spread ? 1 : 0,
});

const pText = (p: number): string => (p < 0.001 ? 'p < 0,001' : p < 0.01 ? `p = ${fmtFixed(p, 4)}` : `p = ${fmtFixed(p, 3)}`);

function geom(k: number): MatrixGeom {
  const area = SCENE_AREA.piaskownica;
  const cellW = Math.min(86, Math.floor(656 / k));
  return { cam: flatCamera(22, (22 * area.H) / area.W), area, x0: Math.round((area.W - k * cellW) / 2), y0: 20, cellW, cellH: 56 };
}

/** Próg Tukeya w ms dla pary dwóch pierwszych grup (przy równych grupach — dla każdej pary). */
function tukeyThreshold(groups: number[][]): number {
  const t = tukeyPairs(summarize(groups));
  return t.qCrit * t.pairs[0].se;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'k', label: 'Liczba grup', kind: 'slider', default: 4, min: 3, max: 8, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'Sesji w grupie', kind: 'slider', default: 10, values: [5, 10, 20, 40, 100], format: (v) => fmtInt(v) },
    { id: 'gap', label: 'Różnica prawdziwych średnich grup 2 i 3', help: 'Grupa 2 jest o połowę tej różnicy szybsza od reszty, grupa 3 — o połowę wolniejsza.', kind: 'slider', default: 2, min: 0, max: 3, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'spread', label: 'ostatnia grupa: rozrzut × 3 i jedna trzecia sesji', kind: 'toggle', default: false },
    { id: 'method', label: 'Metoda', kind: 'choice', default: 'tukey', options: METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m] })) },
  ],
  init: (env) => {
    const o = setupOf(env);
    const method = (String(env.params.method ?? 'tukey') as Method);
    const groups = sandboxGroups(o, env.rng(STREAM_SANDBOX));
    return { o, method, groups, pairs: methodPairs(groups, method), hits: null, done: 0 };
  },
  view: (s) => {
    const k = s.o.k;
    const sizes = sandboxSizes(s.o);
    const equal = sizes.every((n) => n === sizes[0]);
    const means = s.groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
    const g = geom(k);
    return {
      camera: g.cam,
      actors: matrixActors(
        {
          names: Array.from({ length: k }, (_, j) => `grupa ${j + 1}`),
          means,
          unit: 'ms',
          diffs: s.pairs.map((p) => (s.method === 'dunn' ? means[p.a] - means[p.b] : p.diff)),
          showDiffs: true,
          pTexts: s.pairs.map((p) => pText(p.p)),
          intervals: s.pairs.some((p) => p.lower !== null) ? s.pairs.map((p) => (p.lower !== null && p.upper !== null ? [p.lower, p.upper] : null)) : null,
          bars: 1,
          threshold: s.method === 'tukey' && equal ? tukeyThreshold(s.groups) : null,
          over: s.pairs.map((p) => p.p <= ALPHA),
          barMax: 3,
          ciHalf: 4.5,
        },
        g,
      ),
      caption: `Metoda: ${METHOD_LABELS[s.method]}. Kratki z kolorem: p ≤ ${fmtPct(ALPHA)}. Każde ustawienie to nowe losowanie sesji.`,
    };
  },
  readouts: (s) => {
    const m = pairsOf(s.o.k);
    const sig = s.pairs.filter((p) => p.p <= ALPHA).length;
    const sizes = sandboxSizes(s.o);
    const equal = sizes.every((n) => n === sizes[0]);
    const out: Readout[] = [
      { label: `pary z p ≤ ${fmtPct(ALPHA)} (${METHOD_LABELS[s.method]})`, text: `${fmtInt(sig)} z ${fmtInt(m)}`, value: sig, strong: true },
      { label: equal ? 'próg Tukeya' : 'próg Tukeya dla pary grup 1 i 2', text: `${fmtFixed(tukeyThreshold(s.groups), 2)} ms`, value: tukeyThreshold(s.groups) },
    ];
    if (s.hits) {
      METHODS.forEach((meth, i) =>
        out.push({ label: `choć jeden alarm, ${METHOD_LABELS[meth]} (${fmtInt(s.done)} światów bez efektu)`, text: fmtPct(s.hits![i] / Math.max(1, s.done), 1), value: s.hits![i] / Math.max(1, s.done), strong: meth === s.method }),
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SANDBOX_WORLDS)} światów bez efektu`,
      run: function* (state, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        const hits = METHODS.map(() => 0);
        let s: SandboxState = { ...state, hits: [...hits], done: 0 };
        for (let done = 0; done < SANDBOX_WORLDS; done += CHUNK) {
          methodWorlds(state.o, rng, CHUNK, hits);
          s = { ...s, hits: [...hits], done: done + CHUNK };
          if (done + CHUNK < SANDBOX_WORLDS) yield s;
        }
        return s;
      },
      progress: (s) => s.done / SANDBOX_WORLDS,
    },
  ],
  intro: `Każde ustawienie to nowe losowanie sesji Areny (pole „Ziarno” pod sceną). Zmieniaj liczbę grup, sesje w grupie i różnicę prawdziwych średnich; metoda decyduje, jak liczona jest wartość p w kratkach. Przycisk „${fmtInt(SANDBOX_WORLDS)} światów bez efektu” sprawdza, jak często każda metoda ogłasza choć jedną różnicę, gdy grupy są naprawdę równe. Holm i Bonferroni alarmują w tych samych światach (ten sam pierwszy krok) — Holm wygrywa dopiero, gdy różnice są prawdziwe.`,
};
