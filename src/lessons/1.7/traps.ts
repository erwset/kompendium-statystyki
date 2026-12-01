/**
 * Lekcja 1.7 — pułapki („kiedy to kłamie”), każda z pokazem na płasko:
 *   1. „średnia ± odchylenie opisuje każdy zbiór” — Arena (c) obok dzwonu o tej samej średniej i odchyleniu,
 *   2. „widzę trzy garby” — 200 sesji z jednego dzwonu w wąskich koszykach; przycisk „nowe losowanie”.
 * Liczby w treści to prawda o świecie generatora (bez losowania, „ok.”); pokaz liczy z bieżącego losowania.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { BlockItem, Demo, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { histogram, histogramPeaks, sdPopulation } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { drawStandardNormals } from '../../world';
import { BW_MS, HOL_MS, MIX, N, NEAR_BELL_TRUTH, NEAR_MS, NEAR_TRUTH, STREAM_DATA, STREAM_TRAP2, TRAP2_N, dataForks, drawArena, drawHol, meanShown, nearMean, roundTo } from './model';
import { TRAP_VIEW, f2, niceMax, panelActors, pct1, sesji, xOf, type Panel } from './scene';

// ───────────────────────────── 1. średnia ± odchylenie ─────────────────────────────

interface BellState {
  arena: number[];
  bell: number[];
}

const D1: [number, number] = [0, 40];

export function bellNumbers(xs: readonly number[]) {
  const m = roundTo(meanShown(xs), 2);
  const sd = roundTo(sdPopulation(xs), 2);
  return { m, sd, near: nearMean(xs) };
}

function bellPanel(id: string, xs: readonly number[], y0: number, title: string, yMax: number): Panel {
  const k = bellNumbers(xs);
  return {
    id,
    view: TRAP_VIEW,
    x0: -9.8,
    x1: 10.8,
    y0,
    y1: y0 + 2.9,
    d0: D1[0],
    d1: D1[1],
    bw: BW_MS,
    yMax,
    values: xs,
    mean: { value: k.m, label: `średnia ${f2(k.m)} ms` },
    band: { lo: k.near.center - NEAR_MS, hi: k.near.center + NEAR_MS },
    bracket: { lo: k.m - k.sd, hi: k.m + k.sd, label: `średnia ± odchylenie: od ${f2(k.m - k.sd)} do ${f2(k.m + k.sd)} ms`, tag: 'przedzial' },
    title,
  };
}

const maxBin = (xs: readonly number[]): number => Math.max(...histogram(xs, { min: D1[0], max: D1[1], bins: Math.round((D1[1] - D1[0]) / BW_MS) }).counts);

const bellDemo: Demo<BellState> = {
  params: [],
  intro: `U góry Arena (c): ${sesji(N)} z dwoma garbami. Na dole ${sesji(N)} z dzwonu o tej samej średniej i tym samym odchyleniu. Niebieska klamra: średnia ± odchylenie; zaznaczony pas: średnia ± ${fmtInt(NEAR_MS)} ms.`,
  init(env) {
    const r = dataForks(env.rng(STREAM_DATA));
    const z = drawStandardNormals(N, r.bell);
    return { arena: drawArena(N, r.arena).arena, bell: Array.from(z, (v) => MIX.mean + MIX.totalSd * v) };
  },
  view(st): SceneSpec {
    const yMax = niceMax(Math.max(maxBin(st.arena), maxBin(st.bell)));
    return {
      camera: TRAP_VIEW.cam,
      actors: [
        ...panelActors(bellPanel('arena', st.arena, 1.7, 'Arena: dwa garby (ms)', yMax)),
        ...panelActors(bellPanel('dzwon', st.bell, -5.3, 'Dzwon o tej samej średniej i odchyleniu (ms)', yMax)),
      ],
      caption: 'Ta sama klamra średnia ± odchylenie w obu zbiorach. Zaznaczony pas przy średniej: w Arenie prawie pusty, w dzwonie najgęstszy.',
    };
  },
  readouts(st): Readout[] {
    const a = bellNumbers(st.arena);
    const b = bellNumbers(st.bell);
    return [
      { label: 'Arena: średnia ± odchylenie (ms)', text: `${f2(a.m)} ± ${f2(a.sd)}`, tag: 'przedzial' },
      { label: 'dzwon: średnia ± odchylenie (ms)', text: `${f2(b.m)} ± ${f2(b.sd)}`, tag: 'przedzial' },
      { label: `Arena: sesje w średnia ± ${fmtInt(NEAR_MS)} ms`, text: `${fmtInt(a.near.count)} (${pct1(a.near.count, N)})`, tag: 'pas', strong: true },
      { label: `dzwon: sesje w średnia ± ${fmtInt(NEAR_MS)} ms`, text: `${fmtInt(b.near.count)} (${pct1(b.near.count, N)})`, tag: 'pas', strong: true },
    ];
  },
  formulas(st): LiveFormula[] {
    const f = (name: string, c: number): LiveFormula => ({
      result: { label: `${name}: sesje w pasie (%)`, value: roundTo((100 * c) / N, 1), text: fmtFixed((100 * c) / N, 1), tag: 'pas' },
      expr: ['100', '×', { label: 'sesje w pasie', value: c, text: fmtInt(c), tag: 'pas' }, '/', { label: 'liczba sesji', value: N, text: fmtInt(N) }],
    });
    return [f('Arena', bellNumbers(st.arena).near.count), f('dzwon', bellNumbers(st.bell).near.count)];
  },
};

// ───────────────────────────── 2. garby z szumu ─────────────────────────────

interface NoiseState {
  draw: number;
  bw: number;
  values: number[];
}

export const NOISE_D0 = 5;
export const NOISE_BW_MIN = 0.2;
export const NOISE_BW_MAX = 1;
const NOISE_SPAN = 15;
export const noiseDomain = (bw: number): [number, number] => [NOISE_D0, NOISE_D0 + Math.ceil(NOISE_SPAN / bw - 1e-9) * bw];
/** Losowanie numer `draw`: kolejny potomek jednego strumienia (niezależne światy). */
function drawNoise(env: { rng(s?: number): Rng }, draw: number): number[] {
  const r = env.rng(STREAM_TRAP2);
  let g = r.fork();
  for (let i = 0; i < draw; i++) g = r.fork();
  return drawHol(TRAP2_N, g);
}

/** Garby według reguły z lekcji 0.4 (wybitność ≥ max(3, 15% najwyższego słupka)): indeksy koszyków i liczebności. */
export function noisePeaks(values: readonly number[], bw: number): { counts: number[]; peaks: number[] } {
  const [d0, d1] = noiseDomain(bw);
  const counts = Array.from(histogram(values, { min: d0, max: d1, bins: Math.round((d1 - d0) / bw) }).counts);
  const peaks = histogramPeaks(counts, Math.max(3, 0.15 * Math.max(...counts))).map((p) => p.index);
  return { counts, peaks };
}

const garby = (k: number): string => `${fmtInt(k)} ${k === 1 ? 'garb' : k >= 2 && k <= 4 ? 'garby' : 'garbów'}`;

const noiseDemo: Demo<NoiseState> = {
  params: [{ id: 'koszyk', label: 'Szerokość koszyka', kind: 'slider', min: NOISE_BW_MIN, max: NOISE_BW_MAX, step: 0.1, default: NOISE_BW_MIN, format: (v) => `${fmtNum(v, 1)} ms` }],
  intro: `${sesji(TRAP2_N)} z Holu na jednym sprzęcie: jeden dzwon wokół ${fmtNum(HOL_MS, 1)} ms. Kropki nad słupkami to garby znalezione regułą z lekcji 0.4. Zmień szerokość koszyka i losuj od nowa.`,
  init(env) {
    const bw = roundTo(typeof env.params.koszyk === 'number' ? env.params.koszyk : NOISE_BW_MIN, 2);
    return { draw: 0, bw, values: drawNoise(env, 0) };
  },
  actions: [
    {
      id: 'nowe',
      label: 'Nowe losowanie',
      *run(st, env) {
        return { ...st, draw: st.draw + 1, values: drawNoise(env, st.draw + 1) };
      },
    },
  ],
  view(st): SceneSpec {
    const [d0, d1] = noiseDomain(st.bw);
    const { counts, peaks } = noisePeaks(st.values, st.bw);
    const yMax = niceMax(Math.max(...counts));
    const panel: Panel = {
      id: 'szum',
      view: TRAP_VIEW,
      x0: -9.8,
      x1: 10.8,
      y0: -5.2,
      y1: 4.4,
      d0,
      d1,
      bw: st.bw,
      yMax,
      values: st.values,
      title: `${sesji(TRAP2_N)}, koszyk ${fmtNum(st.bw, 1)} ms: ${garby(peaks.length)}`,
      axisTitle: 'czas klatki (ms)',
    };
    const dots: BlockItem[] = peaks.map((k) => ({
      key: `g${k}`,
      pos: [xOf(panel, d0 + (k + 0.5) * st.bw), panel.y0 + ((panel.y1 - panel.y0) * counts[k]) / yMax + 0.35, 0.4],
      size: 0.32,
      color: 'accent',
      tags: ['garb'],
      info: `garb: od ${fmtNum(d0 + k * st.bw)} do ${fmtNum(d0 + (k + 1) * st.bw)} ms, ${sesji(counts[k])}`,
    }));
    return {
      camera: TRAP_VIEW.cam,
      actors: [...panelActors(panel), { kind: 'blocks', id: 'garby', shape: 'sphere', items: dots }],
      caption: `Losowanie numer ${fmtInt(st.draw + 1)}. Kropki: garby według reguły z lekcji 0.4.`,
    };
  },
  readouts(st): Readout[] {
    const { counts, peaks } = noisePeaks(st.values, st.bw);
    return [
      { label: 'garby według reguły z lekcji 0.4', text: fmtInt(peaks.length), value: peaks.length, tag: 'garb', strong: true },
      { label: 'najwyższy słupek (sesje)', text: fmtInt(Math.max(...counts)), value: Math.max(...counts) },
      { label: 'próg wybitności garbu (sesje)', text: fmtNum(Math.max(3, 0.15 * Math.max(...counts)), 2), value: roundTo(Math.max(3, 0.15 * Math.max(...counts)), 2) },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const lo = MIX.mean - MIX.totalSd;
const hi = MIX.mean + MIX.totalSd;

export const traps: Trap[] = [
  {
    id: '1.7-t1',
    title: 'Średnia ± odchylenie przy dwóch garbach',
    claim: '„Średnia ± odchylenie opisuje każdy zbiór.”',
    body: `Kusi, bo tak wygląda większość raportów. Ale przy dwóch garbach przedział średnia ± odchylenie (w świecie generatora ${fmtNum(MIX.mean, 1)} ± ${fmtNum(MIX.totalSd, 1)} ms, czyli od ${fmtFixed(lo, 1)} do ${fmtFixed(hi, 1)} ms) obejmuje dolinę i przecina oba garby. Z tych dwóch liczb nie wynika, że grupy są dwie. Dzwon o tej samej średniej i tym samym odchyleniu ma w pasie średnia ± ${fmtInt(NEAR_MS)} ms ok. ${fmtPct(NEAR_BELL_TRUTH)} sesji, a Arena ok. ${fmtPct(NEAR_TRUTH)}: te same dwie liczby w raporcie, zupełnie inne dane. Przy kilku garbach opisuj każdą grupę osobno.`,
    watch: 'Porównaj oba histogramy: klamra średnia ± odchylenie jest prawie taka sama, a w zaznaczonym pasie przy średniej leży zupełnie inna liczba sesji.',
    demo: bellDemo,
    fix: { lessonId: '3.17', text: 'Mieszanki: dwa dzwony pod jednym histogramem' },
  },
  {
    id: '1.7-t2',
    title: 'Garby z szumu',
    claim: '„Widzę trzy garby.”',
    body: `Kusi, bo histogram z wąskimi koszykami wygląda na dokładniejszy. Ale przy ${fmtInt(TRAP2_N)} sesjach w wąskim koszyku leży po kilka sesji, a tyle losowanie potrafi dodać albo zabrać. Sąsiednie słupki skaczą i robią „szczyty” z samego [[szum|szumu]]. Pokaz to ${sesji(TRAP2_N)} z Holu na jednym sprzęcie, czyli jeden dzwon. Prawdziwy garb zostaje przy każdym losowaniu i przy szerszym koszyku; fałszywy zmienia miejsce albo znika.`,
    watch: `Ustaw koszyk ${fmtNum(NOISE_BW_MIN, 1)} ms i kilka razy kliknij „Nowe losowanie”: kropki garbów skaczą. Potem ustaw ${fmtNum(NOISE_BW_MAX, 1)} ms i losuj dalej.`,
    demo: noiseDemo,
    fix: { lessonId: '0.4', text: 'Histogram, koszyk i reguła garbu' },
  },
];
