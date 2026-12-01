import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import {
  DAYS, EFFECT, GAL, MIX_GAL, SHOCK, SHOCK_DAY, STREAM_DATA, T0, TUN, drawWorld, expected, fitOf, fitShown, fitWith,
  gridOf, nearBest, rnd, type Fit, type GridInfo, type World,
} from './model';
import { F_TRAP, LOOK0, sceneOf } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const AFTER = DAYS - T0, SHOCK_DAYS = DAYS - SHOCK_DAY;
/** Przesunięcie efektu przez zmianę Galerii przy wadze mieszanki z generatora (bez szumu). */
const SHIFT = rnd((MIX_GAL * SHOCK * SHOCK_DAYS) / AFTER, 2);
const CAP = 'Kropki: Arena. Cienkie linie: dawcy. Linia w kolorze akcentu: sobowtór (przerywana po wdrożeniu). Przerywana szara: prawda z generatora, tylko w symulacji.';

// ── pułapka 1: dawca sam się zmienił ──
interface Shock { w: World; used: ReturnType<typeof fitWith>; eff0: number; fit: Fit }
const shockDemo: Demo<Shock> = {
  params: [{ id: 'szok', label: `Galeria dostaje własną zmianę ${fmtSigned(SHOCK, 1)} ms w dniu ${fmtInt(SHOCK_DAY)}`, kind: 'toggle', default: false }],
  init: (env) => {
    const w0 = drawWorld(env.rng(STREAM_DATA)), fit = fitOf(w0), on = env.params.szok === true;
    const w = on ? drawWorld(env.rng(STREAM_DATA), { shock: true }) : w0;
    return { w, fit, used: on ? fitWith(w, fit.weights) : fit, eff0: fitShown(fit, w0.t0).p.effect };
  },
  view: (s) => sceneOf(F_TRAP, { w: s.w, weights: Array.from(s.used.weights), synth: Array.from(s.used.synthetic), gap: Array.from(s.used.gap), focus: -1, ratios: null }, { ...LOOK0, synth: 1, post: 1, truth: 1, caption: CAP }),
  readouts: (s) => {
    const sh = fitShown(s.used, s.w.t0), shift = rnd(sh.p.effect - s.eff0, 2);
    const out: Readout[] = [
      { label: 'wagi (dobrane przed wdrożeniem)', text: `Galeria ${f2(sh.weights[GAL])}, Tunel ${f2(sh.weights[TUN])}` },
      { label: 'błąd dopasowania przed', text: `${f2(sh.pre.err)} ms`, value: sh.pre.err },
      { label: 'efekt z sobowtóra', text: `${f2(sh.p.effect)} ms`, value: sh.p.effect, strong: true },
      { label: 'efekt, gdy Galeria nie ma własnej zmiany', text: `${f2(s.eff0)} ms`, value: s.eff0 },
      { label: 'przesunięcie efektu', text: `${fmtSigned(shift, 2)} ms`, value: shift },
      { label: 'prawdziwy efekt (tylko w symulacji)', text: `${f2(EFFECT)} ms`, value: EFFECT },
    ];
    return out;
  },
};

// ── pułapka 2: różne mieszanki pasują przed podobnie ──
const ALT = [0.5, 0.45, 0.05];
interface Mix { w: World; grid: GridInfo; used: ReturnType<typeof fitWith>; alt: boolean }
const EXP3 = ((): World => { const e = expected(); return { ...e, donors: e.donors.slice(0, 3), names: e.names.slice(0, 3), ids: e.ids.slice(0, 3) }; })();
const ALT_EXPECTED = rnd(fitWith(EXP3, ALT).averageEffect, 2);
const mixDemo: Demo<Mix> = {
  params: [
    { id: 'inna', label: `Inna mieszanka: Galeria ${fmtNum(ALT[0], 2)}, Tunel ${fmtNum(ALT[1], 2)}, Hol ${fmtNum(ALT[2], 2)}`, kind: 'toggle', default: false },
    { id: 'przed', label: 'Dni przed wdrożeniem', kind: 'slider', default: T0, min: 14, max: T0, step: 7, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const w = drawWorld(env.rng(STREAM_DATA), { before: Number(env.params.przed) });
    const w3: World = { ...w, donors: w.donors.slice(0, 3), names: w.names.slice(0, 3), ids: w.ids.slice(0, 3) }, grid = gridOf(w3), alt = env.params.inna === true;
    const weights = [...(alt ? ALT : grid.bestAt), 0, 0];
    return { w, grid, used: fitWith(w, weights), alt };
  },
  view: (s) => sceneOf(F_TRAP, { w: s.w, weights: Array.from(s.used.weights), synth: Array.from(s.used.synthetic), gap: Array.from(s.used.gap), focus: -1, ratios: null }, { ...LOOK0, synth: 1, post: 1, truth: 1, caption: CAP }),
  readouts: (s) => {
    const sh = fitShown(s.used, s.w.t0), near = nearBest(s.grid), best = s.grid.errs.find((e) => e.err === s.grid.best)!;
    const eff = near.map((e) => rnd(e.effect, 2)), lo = Math.min(...eff), hi = Math.max(...eff);
    const out: Readout[] = [
      { label: 'mieszanka (Galeria, Tunel, Hol)', text: Array.from(s.used.weights).slice(0, 3).map((x) => f2(x)).join(' / ') },
      { label: 'błąd dopasowania przed', text: `${f2(sh.pre.err)} ms`, value: sh.pre.err },
      { label: 'efekt z sobowtóra', text: `${f2(sh.p.effect)} ms`, value: sh.p.effect, strong: true },
      { label: 'najlepsza mieszanka na siatce: błąd przed / efekt', text: `${f2(best.err)} ms / ${f2(best.effect)} ms` },
      { label: 'mieszanki z siatki w progu 1,05 × najlepszy', text: `${fmtInt(near.length)} z ${fmtInt(s.grid.errs.length)}`, value: near.length },
      { label: 'ich efekty', text: lo === hi ? `${f2(lo)} ms` : `od ${f2(lo)} do ${f2(hi)} ms` },
      { label: 'prawdziwy efekt (tylko w symulacji)', text: `${f2(EFFECT)} ms`, value: EFFECT },
    ];
    return out;
  },
};

export const traps: Trap[] = [
  {
    id: '11.9-t1', title: 'Sobowtór dobrany, efekt pewny',
    claim: '„Linie przed wdrożeniem prawie się pokrywają, więc luka po wdrożeniu to czysty efekt cząsteczek.”',
    body: `Kusi, bo dopasowanie przed wygląda przekonująco. Ale mówi ono tylko tyle, że mieszanka odtwarzała Arenę, gdy nic się nie działo. Po wdrożeniu dawca może sam się zmienić: własne zdarzenie, przelew graczy z Areny. Wagi zostają te same, a sobowtór przesuwa się razem z dawcą. Gdyby Galeria dostała własne +${fmtNum(SHOCK, 1)} ms w dniu ${fmtInt(SHOCK_DAY)}, sobowtór byłby wyżej średnio o ${f2(SHIFT)} ms (waga Galerii × zmiana × dni po zmianie / dni po wdrożeniu = ${fmtNum(MIX_GAL, 1)} × ${fmtNum(SHOCK, 1)} × ${fmtInt(SHOCK_DAYS)} / ${fmtInt(AFTER)} = ${f2(SHIFT)}). Bez szumu efekt ${f2(EFFECT)} ms przesunąłby się na ${f2(rnd(EFFECT - SHIFT, 2))} ms, a błąd dopasowania przed nie zmieniłby się wcale. Wniosek: dawcy muszą być strefami, których zmiana nie dotknęła, także pośrednio (lekcja 11.8, pułapka 1).`,
    watch: `Włącz przełącznik z własną zmianą Galerii i porównaj „efekt z sobowtóra” z efektem bez tej zmiany. Wagi i błąd dopasowania przed zostają takie same.`,
    demo: shockDemo,
    fix: { lessonId: '11.14', text: 'Sprawdziany wiarygodności' },
  },
  {
    id: '11.9-t2', title: 'Dobre dopasowanie przed = jedyny dobry sobowtór',
    claim: '„Błąd dopasowania wyszedł prawie tak mały jak najlepszy, więc ta mieszanka jest równie dobra.”',
    body: `Kusi, bo mały błąd przed wygląda jak dowód. Ale różne mieszanki pasują przed podobnie, a po wdrożeniu rozjeżdżają się, bo dawcy mają różne tempa zmian. Mieszanka ${fmtNum(ALT[0], 2)} / ${fmtNum(ALT[1], 2)} / ${fmtNum(ALT[2], 2)} (Galeria, Tunel, Hol) ma w generatorze bez szumu efekt ${f2(ALT_EXPECTED)} ms zamiast ${f2(EFFECT)} ms, choć jej błąd przed jest prawie ten sam. Przy krótszym okresie przed zwykle więcej takich mieszanek mieści się w progu, a ich efekty rozrzucają się szerzej. Wniosek: długi okres przed, niewielu sensownie wybranych dawców i podawanie, jak wynik zależy od doboru (lekcja 7.9).`,
    watch: 'Przy ziarnie domyślnym „Inna mieszanka” podnosi błąd przed o kilka setnych, a efekt przesuwa o kilka dziesiątych milisekundy. Potem skróć okres przed do 14 dni i patrz na liczbę mieszanek w progu i rozrzut ich efektów.',
    demo: mixDemo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
];
