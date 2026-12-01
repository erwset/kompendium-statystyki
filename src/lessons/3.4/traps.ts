/**
 * Lekcja 3.4 — pułapki:
 *   1. „przegląd 20 z 60 policzę dwumianowym" — słupki wybranego modelu, obrysy obu, suwak n (1–60),
 *      odczyty obu odchyleń i obu ogonów „co najmniej 6";
 *   2. „pula jest ogromna, więc mogę ją pominąć" — pula 10 000, suwak n od 20 do 9 000; czynnik części puli
 *      od 0,999 do 0,316: liczy się udział próby w puli, nie wielkość puli.
 * Same rachunki bez losowania (src/stats/dist.ts przez model.ts).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, LiveFormula, Readout, Trap } from '../../engine/types';
import { HUGE_N_VALUES, K0, K_TAIL, N0, N_HUGE, P0, binAtLeast, binPmf, binSd, factor, hyperAtLeast, hyperPmf, hyperSd, meanOf, n0 } from './model';
import { CAM_SMALL, awariiD, chartScene, sdFormulas } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const range = (lo: number, hi: number): number[] => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

const LEGEND = [
  { text: 'bez zwracania (hipergeometryczny)', dashed: false, tag: 'hiper' },
  { text: 'ze zwracaniem (dwumianowy)', dashed: true, tag: 'dwum' },
];

// ───────────────────────────── 1. dwumianowy przy 20 z 60 ─────────────────────────────

export interface ModelState {
  n: number;
  model: 'hiper' | 'dwum';
}

const modelDemo: Demo<ModelState> = {
  params: [
    { id: 'n', label: 'Wielkość próby n', kind: 'slider', default: n0, min: 1, max: N0, step: 1, format: fmtInt },
    {
      id: 'model',
      label: 'Słupki według modelu',
      kind: 'choice',
      default: 'dwum',
      options: [
        { value: 'dwum', label: 'ze zwracaniem (dwumianowy)' },
        { value: 'hiper', label: 'bez zwracania' },
      ],
    },
  ],
  intro: `Pula ${fmtInt(N0)} sesji, ${fmtInt(K0)} z awarią. Słupki: szansa każdej liczby awarii w próbie według wybranego modelu; obrysy: oba modele. Pomarańczowe — co najmniej ${awariiD(K_TAIL)}.`,
  init: (env) => ({ n: Math.round(Math.min(N0, Math.max(1, num(env.params.n, n0)))), model: env.params.model === 'hiper' ? 'hiper' : 'dwum' }),
  view(s) {
    const hi = Math.max(n0, s.n);
    const ks = range(0, hi);
    const h = ks.map((k) => hyperPmf(k, N0, K0, s.n));
    const b = ks.map((k) => binPmf(k, s.n, P0));
    return chartScene({
      lo: 0,
      hi,
      bars: s.model === 'hiper' ? h : b,
      barColor: 'blueSoft',
      barTag: s.model,
      solid: h,
      dashed: b,
      tailFrom: K_TAIL,
      title: `próba ${fmtInt(s.n)} z ${fmtInt(N0)}: słupki ${s.model === 'hiper' ? 'bez zwracania' : 'ze zwracaniem'}`,
      legend: LEGEND,
      axisTitle: 'liczba sesji z awarią w próbie',
      caption: `Słupki: wybrany model. Ciągły obrys: bez zwracania, przerywany: dwumianowy. Pomarańczowe: co najmniej ${awariiD(K_TAIL)}.`,
      cam: CAM_SMALL,
    });
  },
  readouts(s): Readout[] {
    const sdH = hyperSd(N0, K0, s.n);
    const sdB = binSd(N0, K0, s.n);
    const tH = hyperAtLeast(K_TAIL, N0, K0, s.n);
    const tB = binAtLeast(K_TAIL, s.n, P0);
    const out: Readout[] = [
      { label: 'odchylenie bez zwracania', text: fmtFixed(sdH, 3), value: sdH, tag: 'hiper', strong: true },
      { label: 'odchylenie dwumianowe', text: fmtFixed(sdB, 3), value: sdB, tag: 'dwum', strong: true },
      { label: `szansa co najmniej ${awariiD(K_TAIL)} bez zwracania`, text: fmtPct(tH, 1), value: tH, tag: 'hiper' },
      { label: `szansa co najmniej ${awariiD(K_TAIL)} ze zwracaniem`, text: fmtPct(tB, 1), value: tB, tag: 'dwum' },
    ];
    if (sdH > 0) out.splice(2, 0, { label: 'dwumianowe / bez zwracania', text: krotnie(sdB / sdH, 2), value: sdB / sdH });
    return out;
  },
  formulas: (s): LiveFormula[] => sdFormulas(N0, K0, s.n),
};

// ───────────────────────────── 2. ogromna pula ─────────────────────────────

export interface HugeState {
  n: number;
}
const K_HUGE = Math.round(N_HUGE * P0);
const HALF = N_HUGE / 2;
/** Próba, przy której różnica odchyleń jest jeszcze mała (5% puli). */
const SMALL_SHARE = 0.05;

const hugeDemo: Demo<HugeState> = {
  params: [{ id: 'n', label: 'Wielkość próby n', kind: 'slider', default: HALF, values: HUGE_N_VALUES.includes(HALF) ? HUGE_N_VALUES : [...HUGE_N_VALUES, HALF].sort((a, b) => a - b), scale: 'log', format: fmtInt }],
  intro: `Pula ${fmtInt(N_HUGE)} sesji, ${fmtInt(K_HUGE)} z awarią. Wykres pokazuje okolice średniej: słupki i ciągły obrys — bez zwracania, przerywany — dwumianowy.`,
  init: (env) => ({ n: Math.round(Math.min(N_HUGE - 1, Math.max(1, num(env.params.n, HALF)))) }),
  view(s) {
    const m = meanOf(N_HUGE, K_HUGE, s.n);
    const sd = binSd(N_HUGE, K_HUGE, s.n);
    const lo = Math.max(0, Math.floor(m - 5 * sd));
    const hi = Math.min(s.n, Math.ceil(m + 5 * sd));
    const ks = range(lo, hi);
    const h = ks.map((k) => hyperPmf(k, N_HUGE, K_HUGE, s.n));
    return chartScene({
      lo,
      hi,
      bars: h,
      barColor: 'blueSoft',
      barTag: 'hiper',
      solid: h,
      dashed: ks.map((k) => binPmf(k, s.n, P0)),
      title: `próba ${fmtInt(s.n)} z ${fmtInt(N_HUGE)} = ${fmtPct(s.n / N_HUGE, 1)} puli`,
      legend: LEGEND,
      axisTitle: 'liczba sesji z awarią w próbie',
      caption: 'Słupki i ciągły obrys: bez zwracania. Przerywany obrys: dwumianowy. Im większa część puli w próbie, tym węższe słupki.',
      cam: CAM_SMALL,
    });
  },
  readouts(s): Readout[] {
    const f = factor(N_HUGE, s.n);
    return [
      { label: 'udział próby w puli', text: fmtPct(s.n / N_HUGE, 1), value: s.n / N_HUGE },
      { label: 'czynnik części puli', text: fmtFixed(f, 3), value: f, tag: 'czynnik', strong: true },
      { label: 'odchylenie bez zwracania', text: fmtFixed(hyperSd(N_HUGE, K_HUGE, s.n), 2), value: hyperSd(N_HUGE, K_HUGE, s.n), tag: 'hiper' },
      { label: 'odchylenie dwumianowe', text: fmtFixed(binSd(N_HUGE, K_HUGE, s.n), 2), value: binSd(N_HUGE, K_HUGE, s.n), tag: 'dwum' },
      { label: 'o ile mniejsze odchylenie bez zwracania', text: fmtPct(1 - f, 1), value: 1 - f, strong: true },
    ];
  },
  formulas: (s): LiveFormula[] => sdFormulas(N_HUGE, K_HUGE, s.n),
};

// ───────────────────────────── lista ─────────────────────────────

const SDH = hyperSd(N0, K0, n0);
const SDB = binSd(N0, K0, n0);
const SDB3 = fmtFixed(SDB, 3);
const SDH3 = fmtFixed(SDH, 3);
const RATIO = Number(SDB3.replace(',', '.')) / Number(SDH3.replace(',', '.'));

export const traps: Trap[] = [
  {
    id: 'dwumianowy-wystarczy',
    title: 'Przegląd z małej puli policzę dwumianowym',
    claim: `„Szansa awarii to ${fmtPct(P0)}, sesje są losowe — przegląd ${fmtInt(n0)} z ${fmtInt(N0)} policzę rozkładem dwumianowym.”`,
    body: `Rozkład dwumianowy zakłada, że każde losowanie ma tę samą szansę ${fmtNum(P0)}, niezależnie od poprzednich. Przy przeglądzie różnych sesji tak nie jest: każda wyjęta awaria obniża szansę następnej. Próba obejmuje ${fmtPct(n0 / N0)} puli, więc dwumianowy zawyża odchylenie o ok. ${fmtPct(RATIO - 1)} (${SDB3} / ${SDH3} = ${fmtFixed(RATIO, 2)}), a szansę co najmniej ${awariiD(K_TAIL)} — z ${fmtPct(hyperAtLeast(K_TAIL, N0, K0, n0))} do ${fmtPct(binAtLeast(K_TAIL, n0, P0))}.\n\nSkutek w praktyce: przedziały wychodzą za szerokie, a progi alarmowe za wysokie. Licz bez zwracania (rozkład hipergeometryczny) albo pomnóż odchylenie dwumianowe przez czynnik części puli.`,
    watch: 'Przełączaj model słupków i porównaj oba odchylenia i oba ogony. Potem przesuń n: przy małej próbie obrysy prawie się pokrywają, przy próbie bliskiej całej puli rozjeżdżają się coraz bardziej.',
    demo: modelDemo,
    fix: { lessonId: '5.3', text: 'Prosta próba losowa: tam czynnik części puli dostaje swoją nazwę' },
  },
  {
    id: 'ogromna-pula',
    title: 'Pula jest ogromna, więc ją pominę',
    claim: `„Mamy ${fmtInt(N_HUGE)} sesji. Przy takiej puli różnica między losowaniem ze zwracaniem i bez nie ma znaczenia.”`,
    body: `Liczy się udział próby w puli, a nie wielkość puli. Losując połowę z ${fmtInt(N_HUGE)} sesji, dostajemy czynnik części puli ${fmtFixed(factor(N_HUGE, HALF), 3)}: odchylenie jest o ${fmtPct(1 - factor(N_HUGE, HALF))} mniejsze niż z dwumianowego. Przy ${fmtInt(HUGE_N_VALUES[0])} z ${fmtInt(N_HUGE)} czynnik wynosi ${fmtFixed(factor(N_HUGE, HUGE_N_VALUES[0]), 3)} i różnicy faktycznie nie widać.\n\nReguła: przy próbie do ${fmtPct(SMALL_SHARE)} puli odchylenie różni się najwyżej o ${fmtPct(1 - factor(N_HUGE, SMALL_SHARE * N_HUGE), 1)}. Przy większym udziale — liczymy bez zwracania. Tak bywa przy podpróbce z dużej bazy: ${fmtPct(0.5)} tabeli to wciąż „połowa puli”.`,
    watch: `Przesuwaj n od ${fmtInt(HUGE_N_VALUES[0])} do ${fmtInt(HUGE_N_VALUES[HUGE_N_VALUES.length - 1])} i patrz na odczyt czynnika części puli oraz na rozjazd obrysów.`,
    demo: hugeDemo,
    fix: { lessonId: '5.21', text: 'Podpróbka z dużej bazy' },
  },
];
