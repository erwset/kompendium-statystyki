/**
 * Lekcja 5.3 — piaskownica: liczebność populacji N (skala log), liczebność próby n, ze zwracaniem / bez,
 * liczba prób. Populacja: ten sam generator co w krokach (bez pory dnia), zawsze średnia 15,0 i odchylenie 4,0 min.
 * Symulacja jest liczona od razu, gdy jest tania; większą liczy akcja porcjami. Przy bardzo dużych próbach
 * liczba prób jest przycinana, żeby rachunek trwał najwyżej kilka sekund (odczyt mówi wtedy, ile prób policzono).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { POP_N, REPS, SAMPLE_N, STREAM_SANDBOX, TRUE_MEAN, TRUE_SD, drawWorkshop, expectedRepeats, fpc, fraction, sampleMeans, seMean, shown, spread } from './model';
import { CAM_MAIN, flatAxis, flatHist, label, prob, sesji, vline } from './scene';

const N_VALUES = [100, 200, 400, 1000, 2000, 4000, 10_000, 40_000, 100_000];
const SMALL_N_VALUES = [5, 10, 20, 50, 100, 200, 300, 400, 1000, 2000, 5000, 10_000, 40_000, 100_000];
const REPS_VALUES = [100, 200, 500, 1000, 2000, 5000];
/** Najwięcej elementarnych losowań w jednej symulacji (liczba prób × liczebność próby). */
const WORK_MAX = 20_000_000;
/** Do tylu losowań stan liczy symulację od razu (bez przycisku). */
const WORK_INIT = 300_000;
/** Porcja akcji (losowań). */
const WORK_CHUNK = 200_000;

export interface SandboxState {
  N: number;
  /** Liczebność próby po przycięciu do N (bez zwracania nie da się wziąć więcej niż N). */
  n: number;
  replace: boolean;
  /** Liczba prób do policzenia (po ewentualnym przycięciu przez WORK_MAX) i ile z nich jest gotowych. */
  reps: number;
  done: number;
  /** Prosiła o tyle prób (suwak). */
  asked: number;
  pop: Float64Array;
  means: Float64Array<ArrayBufferLike>;
}

const pick = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);

function init(env: Env): SandboxState {
  const N = pick(env.params.N, N_VALUES, POP_N);
  const n = Math.min(N, pick(env.params.n, SMALL_N_VALUES, SAMPLE_N));
  const replace = env.params.replace === true;
  const asked = pick(env.params.reps, REPS_VALUES, REPS);
  const reps = Math.max(1, Math.min(asked, Math.floor(WORK_MAX / n)));
  const pop = drawWorkshop(N, env.rng(STREAM_SANDBOX), false).time;
  if (reps * n <= WORK_INIT) {
    return { N, n, replace, reps, done: reps, asked, pop, means: sampleMeans(pop, n, reps, replace, env.rng(STREAM_SANDBOX + 1)) };
  }
  return { N, n, replace, reps, done: 0, asked, pop, means: new Float64Array(reps) };
}

/** Wzór: błąd standardowy ze zwracaniem i (bez zwracania) z poprawką. */
function formulaSe(s: SandboxState): { se0: number; fp: number; se: number } {
  const se0 = shown(seMean(TRUE_SD, s.n), 4);
  const fp = s.replace ? 1 : shown(fpc(s.n, s.N), 4);
  return { se0, fp, se: shown(se0 * fp, 4) };
}

function view(s: SandboxState): SceneSpec {
  const { se0, se } = formulaSe(s);
  const half = Math.max(4 * se0, 0.05);
  const domain: [number, number] = [TRUE_MEAN - half, TRUE_MEAN + half];
  const X0 = -10.5;
  const X1 = 10.5;
  const base = -4.6;
  const H = 8.6;
  const x = (v: number): number => X0 + ((v - domain[0]) / (domain[1] - domain[0])) * (X1 - X0);
  const f = s.n / s.N;
  const wOrange = Math.max(0.08, (X1 - X0) * f);
  const bar: BlockItem[] = [
    { key: 'pop', pos: [(X0 + X1) / 2, 8.4, 0], size: [X1 - X0, 1, 0.2], color: 'blue', tags: ['populacja'], info: `populacja: ${sesji(s.N)}` },
    { key: 'proba', pos: [X0 + wOrange / 2, 8.4, 0.1], size: [wOrange, 1, 0.2], color: 'orange', tags: ['proba'], info: `próba: ${sesji(s.n)} (${fmtPct(f, f < 0.01 ? 2 : 0)} populacji)` },
  ];
  const hist = flatHist({ id: 'h', values: s.means.subarray(0, s.done), domain, bins: 40, x0: X0, x1: X1, y0: base, height: H, tag: 'srednie' });
  const lines = [
    vline('prawda', x(TRUE_MEAN), base, base + H + 0.4, 'ink', true, ['prawda']),
    vline('se-lewy', x(TRUE_MEAN - se), base, base + H * 0.6, 'accent', false, ['wzor']),
    vline('se-prawy', x(TRUE_MEAN + se), base, base + H * 0.6, 'accent', false, ['wzor']),
  ];
  const labels: LabelItem[] = [
    label('tytul-pop', [X0, 9.5, 0], `populacja: ${sesji(s.N)}`, { style: 'title', anchor: 'left', tags: ['populacja'], keepLit: true }),
    label('tytul-proby', [X1, 9.5, 0], `w próbie: ${fmtInt(s.n)} (${fmtPct(f, f < 0.01 ? 2 : 0)})`, { style: 'normal', anchor: 'right', color: 'orange', tags: ['proba'] }),
    label('tytul-hist', [X0, base + H + 1.0, 0], `średnie z ${prob(s.done)} ${s.replace ? 'ze zwracaniem' : 'bez zwracania'}`, { style: 'title', anchor: 'left', tags: ['srednie'], keepLit: true }),
    label('legenda', [X1, base + H + 1.0, 0], 'kreski: ± błąd standardowy ze wzoru', { style: 'muted', anchor: 'right', tags: ['wzor'] }),
  ];
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'pasek', shape: 'box', items: bar },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: hist },
    flatAxis('os', domain, X0, X1, base - 0.1, 'średnia z próby (min)', half < 0.5 ? 2 : 1),
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  const caption =
    s.done === 0
      ? `Kliknij „Losuj od nowa”, żeby policzyć ${prob(s.reps)} po ${sesji(s.n)}.`
      : `Histogram średnich z prób. Pionowe kreski stoją w odległości jednego błędu standardowego ze wzoru (${fmtFixed(se, 3)} min) od prawdy.`;
  return { camera: CAM_MAIN, actors, caption };
}

function formulas(s: SandboxState): LiveFormula[] {
  const { se0, fp, se } = formulaSe(s);
  const out: LiveFormula[] = [
    {
      result: { label: 'błąd standardowy ze zwracaniem', value: se0, text: fmtFixed(se0, 4) },
      expr: [{ label: 'odchylenie standardowe populacji', value: TRUE_SD, text: fmtFixed(TRUE_SD, 1) }, '/', { label: 'pierwiastek z liczebności próby', value: Math.sqrt(s.n), text: `√${fmtInt(s.n)}` }],
    },
  ];
  if (!s.replace) {
    out.push({
      result: { label: 'błąd standardowy bez zwracania', value: se, text: fmtFixed(se, 4), tag: 'wzor' },
      expr: [{ label: 'błąd standardowy ze zwracaniem', value: se0, text: fmtFixed(se0, 4) }, '×', { label: 'poprawka', value: fp, text: fmtFixed(fp, 4) }],
    });
  }
  return out;
}

function readouts(s: SandboxState): Readout[] {
  const { se } = formulaSe(s);
  const f = fraction(s.n, s.N);
  const out: Readout[] = [
    { label: 'frakcja próbkowania', text: fmtNum(f, 5), value: f },
    { label: s.replace ? 'poprawka (działa tylko bez zwracania)' : 'poprawka na skończoną populację', text: fmtFixed(shown(fpc(s.n, s.N), 4), 4), value: shown(fpc(s.n, s.N), 4) },
    { label: s.replace ? 'błąd standardowy ze wzoru (bez poprawki)' : 'błąd standardowy ze wzoru', text: `${fmtFixed(se, 4)} min`, value: se, tag: 'wzor', strong: true },
  ];
  if (s.done > 1) {
    const sd = spread(s.means.subarray(0, s.done)).sd;
    out.push({ label: `rozrzut średnich z symulacji (${prob(s.done)})`, text: `${fmtFixed(sd, 4)} min`, value: shown(sd, 4), tag: 'srednie', strong: true });
  } else out.push({ label: 'rozrzut średnich z symulacji', text: 'jeszcze nie policzony' });
  if (s.reps < s.asked) out.push({ label: 'liczba prób', text: `przycięta do ${fmtInt(s.reps)} (duże próby liczą się długo)` });
  if (s.replace) {
    const e = expectedRepeats(s.N, s.n);
    out.push({ label: 'oczekiwana liczba powtórzeń w próbie', text: fmtNum(e, 1), value: shown(e, 1) });
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'N', label: 'Liczebność populacji N', kind: 'slider', default: POP_N, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: N_VALUES, scale: 'log', format: (v) => sesji(v) },
    { id: 'n', label: 'Liczebność próby n', help: 'Bez zwracania najwyżej N — większa wartość jest przycinana do N.', kind: 'slider', default: SAMPLE_N, min: SMALL_N_VALUES[0], max: SMALL_N_VALUES[SMALL_N_VALUES.length - 1], values: SMALL_N_VALUES, scale: 'log', format: (v) => sesji(v) },
    { id: 'replace', label: 'Losowanie ze zwracaniem', kind: 'toggle', default: false },
    { id: 'reps', label: 'Liczba prób', kind: 'slider', default: REPS, min: REPS_VALUES[0], max: REPS_VALUES[REPS_VALUES.length - 1], values: REPS_VALUES, scale: 'log', format: (v) => prob(v) },
  ],
  init,
  view,
  formulas,
  readouts,
  actions: [
    {
      id: 'losuj',
      label: 'Losuj od nowa',
      *run(s, env) {
        const parentStream = STREAM_SANDBOX + 1;
        const per = Math.max(1, Math.floor(WORK_CHUNK / s.n));
        let means: Float64Array = new Float64Array(s.reps);
        let done = 0;
        while (done < s.reps) {
          const to = Math.min(s.reps, done + per);
          means = sampleMeans(s.pop, s.n, s.reps, s.replace, env.rng(parentStream), means.slice(), done, to);
          done = to;
          if (done < s.reps) yield { ...s, means, done };
        }
        return { ...s, means, done };
      },
      progress: (s) => s.done / s.reps,
    },
  ],
  intro: `Sprawdź: N = ${fmtInt(100_000)} i N = ${fmtInt(POP_N)} przy n = ${fmtInt(SAMPLE_N)} — prawie ten sam błąd. Potem n = N bez zwracania: histogram staje się kreską, błąd spada do zera. Ze zwracaniem przy n = N błąd zostaje.`,
};
