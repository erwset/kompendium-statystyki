/**
 * Lekcja 5.7 — pułapki: średnia bez udziałów, przydział optymalny dla innej metryki, odchylenia „z powietrza”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import {
  BUDGET, CLASS_SD, CRASH_SD, CRASH_TRUTH, OPT, SHARES, STREAM_OPT, STREAM_TRAP, TRUTH, allocate, drawStratified, frameVariance,
  seStrat, seUnweighted, unweightedCenter, weightedFromShown, type Drawn, type Trio,
} from './model';
import { CRASH_AXIS, MS_AXIS, sceneOf } from './scene';

const allocText = (a: readonly number[]): string => a.map((n) => fmtInt(n)).join(' / ');
const SE_OPT = seStrat(OPT), SE_UNW = seUnweighted(OPT), UNW = unweightedCenter(OPT);
const SD_FRAME = Math.sqrt(frameVariance().total);
const CRASH_PP = CRASH_SD.map((s) => s * 100) as Trio;
const CRASH_TOTAL_PP = Math.sqrt(CRASH_TRUTH * (1 - CRASH_TRUTH)) * 100;
export const OPT_CRASH = allocate('neyman', CRASH_SD);
export const SE_CRASH = { simple: CRASH_TOTAL_PP / Math.sqrt(BUDGET), frameOpt: seStrat(OPT, CRASH_PP), crashOpt: seStrat(OPT_CRASH, CRASH_PP) };
const pp = (x: number): string => `${fmtFixed(x, 2)} punktu procentowego`;

// ───────────────────────────── 1. średnia bez udziałów ─────────────────────────────

const noWeights: Demo<{ d: Drawn; on: boolean }> = {
  params: [{ id: 'udzialy', label: 'Mnóż średnie warstw przez udział', kind: 'toggle', default: false }],
  init: (env: Env) => ({ d: drawStratified(env.rng(STREAM_OPT), OPT), on: env.params.udzialy !== false }),
  view: (s) => sceneOf({
    mix: 1, sample: s.d, axis: MS_AXIS(TRUTH),
    rows: [s.on
      ? { slot: 1, key: 'wynik', name: `z udziałami: ${fmtFixed(SE_OPT, 3)} ms`, center: TRUTH, half: 2 * SE_OPT, est: weightedFromShown(s.d.means) }
      : { slot: 1, key: 'wynik', name: `bez udziałów: ${fmtFixed(SE_UNW, 3)} ms`, center: UNW, half: 2 * SE_UNW, est: s.d.raw }],
    caption: s.on ? 'Średnie warstw pomnożone przez udziały: wąs obejmuje prawdę.' : `Zwykła średnia z próby ${allocText(OPT)}: wąs leży obok prawdy.`,
  }),
  readouts: (s) => [
    { label: 'szacunek w tym losowaniu', text: `${s.on ? fmtFixed(weightedFromShown(s.d.means), 2) : fmtFixed(s.d.raw, 2)} ms`, tag: 'wynik', strong: true },
    { label: 'gdzie ten sposób ląduje średnio', text: `${s.on ? fmtFixed(TRUTH, 2) : fmtNum(UNW, 3)} ms` },
    { label: 'prawda', text: `${fmtFixed(TRUTH, 2)} ms`, tag: 'prawda' },
  ],
  intro: 'Ta sama próba optymalna, dwa sposoby liczenia wyniku. Przełącz i porównaj z kreską prawdy.',
};

// ───────────────────────────── 2. optymalny dla jednej metryki ─────────────────────────────

const otherMetric: Demo<{ metric: 'czas' | 'awarie' }> = {
  params: [{ id: 'metryka', label: 'Metryka', kind: 'choice', default: 'awarie', options: [{ value: 'czas', label: 'czas klatki' }, { value: 'awarie', label: 'odsetek awarii' }] }],
  init: (env: Env) => ({ metric: env.params.metryka === 'czas' ? 'czas' : 'awarie' }),
  view: (s) => {
    if (s.metric === 'czas') {
      const srs = SD_FRAME / Math.sqrt(BUDGET);
      return sceneOf({
        mix: 1, counts: OPT, axis: MS_AXIS(TRUTH), caption: `Dla czasu klatki przydział ${allocText(OPT)} jest najlepszy.`,
        rows: [
          { slot: 0, key: 'prosta', name: `prosta: ${fmtFixed(srs, 3)}`, center: TRUTH, half: 2 * srs, est: null },
          { slot: 1, key: 'opt', name: `${allocText(OPT)}: ${fmtFixed(SE_OPT, 3)}`, center: TRUTH, half: 2 * SE_OPT, est: null },
        ],
      });
    }
    return sceneOf({
      mix: 1, counts: OPT, axis: CRASH_AXIS(CRASH_TRUTH), caption: 'Odsetek awarii przy przydziale ustawionym pod czas klatki.',
      rows: [
        { slot: 0, key: 'prosta', name: `prosta: ${fmtFixed(SE_CRASH.simple, 2)}`, center: CRASH_TRUTH * 100, half: 2 * SE_CRASH.simple, est: null },
        { slot: 1, key: 'opt', name: `${allocText(OPT)}: ${fmtFixed(SE_CRASH.frameOpt, 2)}`, center: CRASH_TRUTH * 100, half: 2 * SE_CRASH.frameOpt, est: null },
        { slot: 2, key: 'opt-a', name: `${allocText(OPT_CRASH)}: ${fmtFixed(SE_CRASH.crashOpt, 2)}`, center: CRASH_TRUTH * 100, half: 2 * SE_CRASH.crashOpt, est: null },
      ],
    });
  },
  readouts: (s) => s.metric === 'czas'
    ? [{ label: `błąd przy ${allocText(OPT)}`, text: `${fmtFixed(SE_OPT, 3)} ms`, strong: true }, { label: 'błąd prostej próby', text: `${fmtFixed(SD_FRAME / Math.sqrt(BUDGET), 3)} ms` }]
    : [
      { label: `błąd przy ${allocText(OPT)}`, text: pp(SE_CRASH.frameOpt), strong: true },
      { label: 'błąd prostej próby', text: pp(SE_CRASH.simple) },
      { label: `błąd przy ${allocText(OPT_CRASH)} (optymalny dla awarii)`, text: pp(SE_CRASH.crashOpt) },
    ],
  intro: `Przydział ${allocText(OPT)} policzono pod czas klatki. Przełącz metrykę na odsetek awarii.`,
};

// ───────────────────────────── 3. odchylenia z powietrza ─────────────────────────────

export const ASSUMED_RANGE = [2, 16] as const;
export function assumedAllocation(assumed: number): Trio {
  return allocate('neyman', [assumed, CLASS_SD[1], CLASS_SD[2]]);
}
const guessed: Demo<{ assumed: number; alloc: Trio; d: Drawn }> = {
  params: [{ id: 'zakladane', label: 'Zakładane odchylenie słabych', kind: 'slider', default: CLASS_SD[0], min: ASSUMED_RANGE[0], max: ASSUMED_RANGE[1], step: 1, format: (v) => `${fmtInt(v)} ms` }],
  init: (env: Env) => {
    const assumed = Number(env.params.zakladane), alloc = assumedAllocation(assumed);
    return { assumed, alloc, d: drawStratified(env.rng(STREAM_TRAP), alloc) };
  },
  view: (s) => sceneOf({
    mix: 1, sample: s.d, axis: MS_AXIS(TRUTH),
    rows: [
      { slot: 0, key: 'opt', name: `optimum: ${fmtFixed(SE_OPT, 3)} ms`, center: TRUTH, half: 2 * SE_OPT, est: null },
      { slot: 1, key: 'zal', name: `z założenia: ${fmtFixed(seStrat(s.alloc), 3)} ms`, center: TRUTH, half: 2 * seStrat(s.alloc), est: weightedFromShown(s.d.means) },
    ],
    caption: `Przydział liczony z zakładanego odchylenia; błąd liczony z prawdziwego (${fmtNum(CLASS_SD[0])} ms).`,
  }),
  readouts: (s) => [
    { label: 'przydział z założenia', text: allocText(s.alloc) },
    { label: 'błąd standardowy', text: `${fmtFixed(seStrat(s.alloc), 3)} ms`, strong: true, tag: 'zal' },
    { label: 'o ile gorzej niż optimum', text: fmtPct(seStrat(s.alloc) / SE_OPT - 1, 1) },
    { label: 'szacunek w tym losowaniu', text: `${fmtFixed(weightedFromShown(s.d.means), 2)} ms` },
  ],
  intro: `Prawdziwe odchylenie słabych to ${fmtNum(CLASS_SD[0])} ms. Przesuwaj założenie i patrz, jak rośnie błąd, a szacunek dalej trafia wokół prawdy.`,
};

export const traps: Trap[] = [
  {
    id: 'bez-udzialow', title: 'Średnia z całej próby bez udziałów',
    claim: `„Wylosowałem ${fmtInt(BUDGET)} sesji, to biorę zwykłą średnią z tych ${fmtInt(BUDGET)}.”`,
    body: `Przy przydziale ${allocText(OPT)} słabych jest w próbie ${fmtPct(OPT[0] / BUDGET, 1)}, a w Arenie ${fmtPct(SHARES[0])}. Zwykła średnia ustawia się średnio na ${fmtNum(UNW, 3)} ms zamiast ${fmtFixed(TRUTH, 2)} ms. To [[obciążenie]] (bias): większa próba go nie usunie, a mały [[błąd standardowy]] tylko udaje pewność. Średnią każdej warstwy trzeba pomnożyć przez jej udział w Arenie i dodać.`,
    watch: 'Wyłączony przełącznik: wąs leży w prawo od kreski prawdy. Włącz: wąs obejmuje prawdę, a duża kropka (szacunek z tego losowania) leży blisko niej.',
    demo: noWeights,
    fix: { lessonId: '5.9', text: 'wagi przy nierównych szansach wylosowania' },
  },
  {
    id: 'inna-metryka', title: 'Optymalny dla jednej metryki, zły dla drugiej',
    claim: `„Przydział ${allocText(OPT)} jest optymalny, użyjemy go też do odsetka awarii.”`,
    body: `Przydział optymalny zależy od odchyleń TEJ metryki. Dla awarii odchylenie w warstwie to pierwiastek z (odsetek × (1 − odsetek)): słaby ${fmtPct(CRASH_SD[0], 1)}, średni ${fmtPct(CRASH_SD[1], 1)}, mocny ${fmtPct(CRASH_SD[2], 1)}, różnice dużo mniejsze niż w czasie klatki. Przy ${allocText(OPT)} błąd odsetka awarii wynosi ${pp(SE_CRASH.frameOpt)}: gorzej niż prosta próba (${fmtFixed(SE_CRASH.simple, 2)}) i niż przydział optymalny dla awarii ${allocText(OPT_CRASH)} (${fmtFixed(SE_CRASH.crashOpt, 2)}).`,
    watch: `Przy odsetku awarii wiersz ${allocText(OPT)} ma najdłuższy wąs; przy czasie klatki najkrótszy.`,
    demo: otherMetric,
    fix: { lessonId: '5.20', text: 'planowanie liczebności pod kilka metryk' },
  },
  {
    id: 'z-powietrza', title: 'Odchylenia z powietrza',
    claim: '„Przydział optymalny policzę z odchyleń z tej samej próby.”',
    body: 'Przydział trzeba ustalić PRZED losowaniem, więc odchylenia bierze się z wcześniejszych danych: z poprzedniego tygodnia albo z małej próby pilotażowej. Złe odchylenia psują przydział, ale nie wynik: szacunek z udziałami nadal ustawia się wokół prawdy, tylko jest mniej dokładny. Błąd rośnie łagodnie, gdy założenie odbiega od prawdy.',
    watch: `Przesuń suwak od ${fmtInt(ASSUMED_RANGE[0])} do ${fmtInt(ASSUMED_RANGE[1])} ms. Wąs „z założenia” wydłuża się powoli; najkrótszy jest, gdy założenie równa się prawdzie (${fmtNum(CLASS_SD[0])} ms).`,
    demo: guessed,
    fix: { lessonId: '5.20', text: 'ile danych zebrać i skąd wziąć odchylenie' },
  },
];
