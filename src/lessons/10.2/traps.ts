// Lekcja 10.2 — pułapki: bloki „już niezależne” i wysoki korelogram bez pamięci.
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Demo, Readout, Trap } from '../../engine/types';
import { sd } from '../../stats/describe';
import {
  BLOCK, BLOCK_ACF1, BLOCK_COUNT, BLOCK_NAIVE_HALF, CHUNK, DAYS, HALF_LIFE, HONEST_HALF, LEVEL, MAX_LAG, N_MIN, TOTAL_SD, TRUTH_NEFF,
  STREAM_TRAP2, type DayStats, type SimDay, blockMeans, dayStats, drawDay, drawSeries, halfWidth, simSummary, stepSimulation,
} from './model';
import { CAM_TRAP, type Box, correlogramActors, fmtHalf, fmtR, histCounts, histogramActors, seriesActors } from './scene';

const TOP_T: Box = { x0: -8.5, x1: 11, y0: 1.5, y1: 6.5 };
const BOTTOM_T: Box = { x0: -8.5, x1: 11, y0: -6, y1: -1 };
const HIST_T: Box = { x0: -4, x1: 11, y0: -6, y1: -0.6 };
const DOMAIN: [number, number] = [LEVEL - 2.5, LEVEL + 2.5];
const HIST_DOMAIN: [number, number] = [LEVEL - 0.6, LEVEL + 0.6];

// ───────────── pułapka 1: bloki ─────────────
interface BlocksState { xs: number[]; blocks: number[]; days: SimDay[] }
const blocksDemo: Demo<BlocksState> = {
  params: [{ id: 'niezalezne', label: 'licz bloki jak niezależne', kind: 'toggle', default: false }],
  init: (env) => { const xs = drawDay(env); return { xs, blocks: blockMeans(xs, BLOCK), days: [] }; },
  view: (s, env) => {
    const indep = Boolean(env.params.niezalezne);
    const m = s.xs.reduce((a, b) => a + b, 0) / s.xs.length;
    const half = indep ? halfWidth(sd(s.blocks, 1), BLOCK_COUNT) : halfWidth(sd(s.xs, 1), TRUTH_NEFF);
    const actors: ActorSpec[] = seriesActors('', s.blocks, TOP_T, { span: N_MIN, stepMin: BLOCK, domain: DOMAIN, mode: 'blocks', faint: s.xs, mean: m, naive: indep ? half : null, honest: indep ? null : half });
    if (s.days.length > 0) {
      const all = s.days.map((d) => d.mean);
      actors.push(...histogramActors('', all, HIST_T, { domain: HIST_DOMAIN, bins: 30, truth: LEVEL, naive: BLOCK_NAIVE_HALF, honest: HONEST_HALF, scaleMax: Math.max(...histCounts(all, HIST_DOMAIN, 30)), labels: false }));
    }
    return { camera: CAM_TRAP, actors, caption: indep ? 'Pomarańczowy pas: przedział z bloków liczonych jak niezależne.' : 'Niebieski pas: uczciwy przedział z efektywnej liczebności.' };
  },
  readouts: (s): Readout[] => {
    const out: Readout[] = [
      { label: 'z bloków jak niezależnych (ta doba)', text: `±${fmtHalf(halfWidth(sd(s.blocks, 1), BLOCK_COUNT))} ms`, tag: 'naiwny' },
      { label: 'uczciwy (ta doba)', text: `±${fmtHalf(halfWidth(sd(s.xs, 1), TRUTH_NEFF))} ms`, tag: 'uczciwy' },
    ];
    if (s.days.length > 0) {
      const sm = simSummary(s.days);
      out.push(
        { label: `bloki łapią prawdę (${fmtInt(s.days.length)} dób)`, text: fmtPct(sm.blocks), value: sm.blocks, tag: 'naiwny', strong: true },
        { label: 'uczciwy łapie prawdę', text: fmtPct(sm.honest), value: sm.honest, tag: 'uczciwy' },
      );
    }
    return out;
  },
  actions: [{
    id: 'doby', label: `${fmtInt(DAYS)} dób`,
    *run(s, env) {
      const all = stepSimulation(env);
      for (let k = CHUNK; k < all.length; k += CHUNK) yield { ...s, days: all.slice(0, k) };
      return { ...s, days: all.slice() };
    },
    progress: (s) => s.days.length / DAYS,
  }],
};

// ───────────── pułapka 2: skok bez pamięci ─────────────
interface JumpState { xs: number[]; st: DayStats }
const jumpDemo: Demo<JumpState> = {
  params: [{ id: 'skok', label: 'skok w połowie (ms)', kind: 'slider', default: 0, min: 0, max: 2, step: 0.25, format: (v) => `${fmtFixed(v, 2)} ms` }],
  init: (env) => {
    const xs = drawSeries({ n: N_MIN, phi: 0, total: TOTAL_SD, jump: Number(env.params.skok), rhythm: false, block: 1, thin: 1 }, env.rng(STREAM_TRAP2));
    return { xs, st: dayStats(xs) };
  },
  view: (s) => {
    const lo = Math.floor(Math.min(...s.xs)), hi = Math.ceil(Math.max(...s.xs));
    return { camera: CAM_TRAP, actors: [
      ...seriesActors('', s.xs, TOP_T, { span: N_MIN, stepMin: 1, domain: [lo, hi], mode: 'line', mean: s.st.mean }),
      ...correlogramActors('', s.st.r, BOTTOM_T, { maxLag: MAX_LAG, rDomain: [-0.2, 1], band: halfWidth(1, N_MIN), accentUntil: Math.min(MAX_LAG, s.st.lagsUsed), lagTicks: [0, 30, 60, 90, 120], lagTitle: 'opóźnienie (minuty)', yAxis: true }),
    ], caption: 'Minuty bez żadnej pamięci; jedyna zmiana to skok poziomu w połowie doby.' };
  },
  readouts: (s): Readout[] => [
    { label: 'autokorelacja(1) z danych', text: fmtR(s.st.r[1]), value: s.st.r[1] },
    { label: 'efekt schematu z danych', text: fmtFixed(s.st.deff, 2), value: s.st.deff, tag: 'suma', strong: true },
    { label: 'efektywna liczebność z danych', text: fmtFixed(s.st.neff, 1), value: s.st.neff },
    { label: 'prawda (minuty niezależne)', text: `efekt schematu 1, liczebność ${fmtInt(N_MIN)}` },
  ],
};

export const traps: Trap[] = [
  {
    id: 'bloki',
    title: `Średnie ${fmtInt(BLOCK)}-minutowe są już niezależne`,
    claim: `„Zrobię średnie ${fmtInt(BLOCK)}-minutowe — ${fmtInt(BLOCK_COUNT)} bloki są już niezależne.”`,
    body: `Kusi, bo bloki są „grubsze” i wyglądają spokojniej. Ale pamięć szeregu spada poniżej połowy dopiero po ok. ${fmtInt(HALF_LIFE)} minutach, więc sąsiednie bloki dzielą tę samą falę: ich autokorelacja to ok. ${fmtR(BLOCK_ACF1)}. Przedział z bloków liczonych jak niezależne wychodzi ±${fmtHalf(BLOCK_NAIVE_HALF)} ms zamiast ±${fmtHalf(HONEST_HALF)} ms — ${krotnie(HONEST_HALF / BLOCK_NAIVE_HALF)} za wąski (to liczby z prawdziwego odchylenia minut ${fmtFixed(TOTAL_SD, 2)} ms; odczyty obok liczą z odchylenia tej doby, więc zmieniają się od doby do doby). Blok musi być dużo dłuższy niż pamięć szeregu (godzina i więcej), albo trzeba policzyć efektywną liczebność bloków.`,
    watch: `Włącz „licz bloki jak niezależne” i porównaj pasy. Potem uruchom akcję „${fmtInt(DAYS)} dób”: odczyt pokaże, w ilu dobach przedział z bloków łapie prawdziwą średnią ${fmtFixed(LEVEL, 1)} ms, a w ilu uczciwy.`,
    demo: blocksDemo,
    fix: { lessonId: '6.9', text: 'bootstrap blokowy i długość bloku' },
  },
  {
    id: 'wysoki-korelogram',
    title: 'Wysokie słupki to silna pamięć',
    claim: '„Korelogram pokazuje silną pamięć, więc tak bardzo minuty od siebie zależą.”',
    body: 'Kusi, bo słupki są wysokie. Ale rytm albo zmiana poziomu robią słupki wysokie także wtedy, gdy kolejne pomiary są niezależne (korelogram (c) z kroku 6). Efekt schematu policzony z takiego korelogramu jest przesadzony, a efektywna liczebność zaniżona. Najpierw rozłóż szereg na składniki (lekcja 10.1) i usuń znane zmiany, potem mierz pamięć tego, co zostało.',
    watch: 'Przesuń „skok w połowie” z 0 na 1 ms. Minuty wokół swojego poziomu są niezależne, a efekt schematu z danych rośnie z ok. 1 do ponad stu.',
    demo: jumpDemo,
    fix: { lessonId: '10.1', text: 'składniki szeregu' },
  },
];
