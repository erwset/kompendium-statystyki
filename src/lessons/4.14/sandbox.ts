/**
 * Lekcja 4.14 — piaskownica i wspólny pokaz „macierz z symulacji + rachunek dokładny" (pułapki, zadania).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  DIGITS, KEY_BITS, KEY_SMALL, type Method, N, STREAM_ONE, STREAM_SIM, STREAM_SIM_KEY, STREAM_SIM_NAIVE, type Swap, TRIALS,
  exactMatrix, factorial, freqOf, maxDeviation, pathCount, shuffler, simulateCached, stepNo, traceOf,
} from './model';
import { CAM_FLAT, MATRIX_TOP_FLAT, MATRIX_TOP_UNDER_ROW, type MatrixSpec, sceneOf } from './scene';

export const METHOD_LABEL: Record<Method, string> = {
  fy: 'Fisher–Yates', naive: 'tasowanie naiwne', sattolo: 'błąd o jeden (Sattolo)',
  key32: `klucz ${KEY_BITS}-bitowy`, keyk: 'klucz z zakresu k', comparator: 'losowe porównanie',
};
const METHODS = Object.keys(METHOD_LABEL) as Method[];
/** Ten sam strumień co w krokach: domyślna piaskownica (naiwne, 6 stref, 60 000) daje liczby z kroku 4. */
const streamOf = (m: Method): number => (m === 'naive' ? STREAM_SIM_NAIVE : m === 'key32' ? STREAM_SIM_KEY : STREAM_SIM);
const f4 = (v: number): string => fmtFixed(v, DIGITS);

export interface MatrixState { method: Method; n: number; k: number; trials: number; sim: number[]; exact: number[] }
export function matrixState(env: Env, method: Method, n: number, k: number, trials: number): MatrixState {
  const sim = simulateCached(env, streamOf(method), method, n, trials, 1, k)[0];
  return { method, n, k, trials, sim: freqOf(sim, trials), exact: exactMatrix(method, n, k) };
}
export const matrixSpec = (s: MatrixState, top: number): MatrixSpec => ({
  n: s.n, top, grids: [{ title: `symulacja: ${fmtInt(s.trials)} przebiegów`, m: s.sim }, { title: 'rachunek dokładny', m: s.exact, exact: true }],
});
export const flatScene = (s: MatrixState, caption: string, camera: CameraSpec = CAM_FLAT): SceneSpec =>
  sceneOf({ matrix: matrixSpec(s, MATRIX_TOP_FLAT), caption, camera });
export const deviationReadouts = (s: MatrixState): Readout[] => [
  { label: 'największe odchylenie komórki od 1/n (dokładnie)', text: f4(maxDeviation(s.exact, s.n)), value: maxDeviation(s.exact, s.n), strong: true },
  { label: 'największe odchylenie komórki od 1/n (symulacja)', text: f4(maxDeviation(s.sim, s.n)), value: maxDeviation(s.sim, s.n) },
];

/** Czy liczba^n dzieli się przez silnię z n — porównanie krotności czynników pierwszych (bez dużych liczb). */
function powerDivisibleByFactorial(base: number, n: number): boolean {
  for (let q = 2; q <= n; q++) {
    if ([...Array(q - 2)].some((_, d) => q % (d + 2) === 0)) continue; // q nie jest pierwsza
    let inBase = 0, b = base;
    while (b % q === 0) { b /= q; inBase++; }
    let inFact = 0;
    for (let t = q; t <= n; t *= q) inFact += Math.floor(n / t);
    if (inBase * n < inFact) return false;
  }
  return true;
}
function pathReadouts(s: MatrixState): Readout[] {
  const { method, n, k } = s, perms = factorial(n), paths = pathCount(method, n, k);
  if (method === 'key32') return [{ label: 'liczba ścieżek', text: `${fmtInt(2)}^(${KEY_BITS} × ${fmtInt(n)}) — nie dzieli się przez liczbę ułożeń, ale remis kluczy zdarza się praktycznie nigdy` }];
  if (method === 'comparator' || paths === null) return [{ label: 'liczba ścieżek', text: 'ścieżki mają różne długości (różna liczba losowych porównań) — liczenie nie rozstrzyga, rozstrzyga macierz' }];
  const base = method === 'naive' ? n : k;
  const pathsText = paths <= 1e12 ? fmtInt(paths) : `${fmtInt(base)}^${fmtInt(n)}`;
  if (method === 'sattolo') return [{ label: 'liczba ścieżek', text: `${pathsText} — tylko ${fmtInt(paths)} z ${fmtInt(perms)} ułożeń osiągalnych`, value: paths }];
  const ok = method === 'fy' || powerDivisibleByFactorial(base, n);
  const share = paths <= 1e12 ? ` (${pathsText} / ${fmtInt(perms)} = ${fmtNum(paths / perms, 2)})` : '';
  return [{ label: 'liczba ścieżek', text: pathsText, ...(paths <= 1e12 ? { value: paths } : {}) }, { label: `dzieli się przez liczbę ułożeń (${fmtInt(perms)})?`, text: `${ok ? 'tak' : 'nie'}${share}`, tag: ok ? undefined : 'obciazenie' }];
}

interface SandboxState extends MatrixState { order: number[]; swaps: Swap[] | null; result: number[]; shown: number }
const names = (s: SandboxState): number[] => s.order;
function init(env: Env): SandboxState {
  const method = String(env.params.metoda) as Method, n = Number(env.params.n), k = Number(env.params.k), trials = Number(env.params.przebiegi);
  const m = METHODS.includes(method) ? method : 'naive';
  const base = Array.from({ length: n }, (_, i) => i), src = env.rng(STREAM_ONE);
  const tr = m === 'fy' || m === 'naive' || m === 'sattolo' ? traceOf(m, base, src) : null;
  const result = tr ? tr.result : shuffler(m, k)(base, src).slice();
  return { ...matrixState(env, m, n, k, trials), order: base, swaps: tr ? tr.swaps : null, result, shown: tr ? tr.swaps.length : 0 };
}
function view(s: SandboxState): SceneSpec {
  const fromEnd = s.method !== 'naive', sw = s.swaps;
  let order = s.result, done: boolean[] | undefined, caption = `${METHOD_LABEL[s.method]}: jedno tasowanie w rzędzie, pod nim macierz częstości.`;
  if (sw) {
    order = names(s).slice();
    for (let t = 0; t < s.shown; t++) { const { i, j } = sw[t]; [order[i], order[j]] = [order[j], order[i]]; }
    done = Array.from({ length: s.n }, (_, p) => fromEnd && (s.shown === sw.length || sw.slice(0, s.shown).some((x) => x.i === p)));
    if (s.shown > 0 && s.shown < sw.length) {
      const last = sw[s.shown - 1];
      caption = `Zamiana ${fmtInt(s.shown)} z ${fmtInt(sw.length)}: miejsce ${fmtInt(last.i + 1)} ↔ miejsce ${fmtInt(last.j + 1)}${last.i === last.j ? ' (strefa zostaje)' : ''}.`;
    } else if (s.shown === 0) caption = 'Jedno tasowanie: rząd przed pierwszą zamianą.';
  }
  return sceneOf({ row: { order, done, showIndex: true }, matrix: matrixSpec(s, MATRIX_TOP_UNDER_ROW), caption });
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metoda', label: 'Metoda tasowania', kind: 'choice', default: 'naive', options: METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] })) },
    { id: 'n', label: 'Liczba elementów n', kind: 'slider', default: N, min: 3, max: 7, step: 1, format: (v) => fmtInt(v) },
    { id: 'przebiegi', label: 'Liczba przebiegów', kind: 'slider', default: TRIALS, min: 1000, max: 100_000, step: 1000, scale: 'log', values: [1000, 2000, 5000, 10_000, 20_000, 60_000, 100_000], format: (v) => fmtInt(v) },
    { id: 'k', label: 'Zakres klucza k (metoda „klucz z zakresu k”)', kind: 'slider', default: KEY_SMALL, min: 2, max: 1000, step: 1, scale: 'log', values: [2, 3, 5, 10, 20, 50, 100, 200, 500, 1000], format: (v) => fmtInt(v) },
  ],
  init,
  view,
  readouts: (s) => [...pathReadouts(s), ...deviationReadouts(s)],
  actions: [{
    id: 'krok', label: 'Pokaż jedno tasowanie krok po kroku',
    *run(s) {
      if (!s.swaps) return s;
      for (let t = 0; t < s.swaps.length; t++) yield { ...s, shown: t };
      return { ...s, shown: s.swaps.length };
    },
  }],
  intro: `Wybierz metodę i patrz na macierz: lewa z symulacji, prawa z rachunku dokładnego. Przy małej liczbie przebiegów lewa szumi; prawa nie zależy od ziarna. Domyślnie: tasowanie naiwne ${fmtInt(N)} stref, ${fmtInt(TRIALS)} przebiegów — te same liczby co w kroku ${stepNo('macierz')}. Przycisk „Pokaż jedno tasowanie krok po kroku” pokazuje jedno tasowanie zamiana po zamianie (dla metod sortujących — od razu wynik).`,
};
