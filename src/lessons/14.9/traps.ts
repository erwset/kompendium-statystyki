/**
 * 14.9 — pułapki: najwyższy odsetek = najtrudniejszy; ściąganie to naciąganie; ściąganie ukryje zepsuty poziom.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { sampleBinomial } from '../../stats/dist';
import { shrinkRates } from '../../stats/shrink';
import {
  A_MORE, ANCHOR, BIG, G, MEAN, N_MAX, N_MIN, PRIOR_FAIL, PRIOR_OK, PRIOR_STRENGTH, STREAM_TRAP, TABLE, TRUE_SD, autoStrength, drawSand, funnelHalf, outside, rates, rmse, shrunk, weight, winnerOf, type SandWorld,
} from './model';
import { STEP_DOMAIN, X0, X1, fr, fw, logAxis, meanLabel, plotScene, xLog, type Dot } from './scene';

const xOf = xLog(STEP_DOMAIN);
const A = TABLE[0], E = TABLE[4], SD_MAX = 0.15, BROKEN = 0.6;
const podejsc = (n: number): string => fmtCount(n, 'podejście', 'podejścia', 'podejść');
const przyPodejsciach = (n: number): string => fmtCountCase(n, 'podejściu', 'podejściach');

// ── 1: wszystkie wyzwania mają dokładnie 30% ──
const equalDemo: Demo<SandWorld> = {
  params: [{ id: 'rowne', label: `wszystkie wyzwania mają dokładnie ${fmtPct(MEAN)}`, kind: 'toggle', default: false }],
  init: (env) => drawSand(env.rng(STREAM_TRAP), G, N_MIN, N_MAX, env.params.rowne ? 0 : TRUE_SD),
  view: (w) => {
    const raw = rates(w.k, w.n), win = winnerOf(w.k, w.n);
    const dots: Dot[] = raw.map((r, i) => ({ key: `w${i}`, x: xOf(w.n[i]), y: r, color: outside(r, w.n[i]) ? 'orange' : 'blue', glow: i === win, info: `${fmtInt(w.k[i])} / ${fmtInt(w.n[i])} = ${fr(r)}` }));
    return plotScene({ dots, axes: [logAxis(STEP_DOMAIN)], center: { rate: MEAN, label: meanLabel() }, funnel: { xOf, dom: STEP_DOMAIN, center: MEAN }, caption: 'Świeci zwycięzca rankingu surowego.' });
  },
  readouts: (w) => {
    const win = winnerOf(w.k, w.n), raw = rates(w.k, w.n);
    return [
      { label: 'zwycięzca: odsetek porażek', text: fr(raw[win]), value: raw[win], strong: true },
      { label: 'zwycięzca: liczba podejść', text: fmtInt(w.n[win]), value: w.n[win] },
      { label: 'kulki poza lejkiem', text: fmtInt(raw.filter((r, i) => outside(r, w.n[i])).length) },
    ];
  },
};

// ── 2: ściąganie i błąd względem prawdy ──
const errorDemo: Demo<SandWorld> = {
  params: [
    { id: 'sciaganie', label: 'ściąganie', kind: 'toggle', default: false },
    { id: 'rozrzut', label: 'odchylenie prawdziwych odsetków', kind: 'slider', default: Number(TRUE_SD.toFixed(3)), min: 0, max: SD_MAX, step: 0.001, format: (v) => fmtFixed(v, 3) },
  ],
  init: (env) => drawSand(env.rng(STREAM_TRAP), G, N_MIN, N_MAX, Number(env.params.rozrzut)),
  view: (w, env) => {
    const est = autoStrength(w.k, w.n), on = Boolean(env.params.sciaganie), raw = rates(w.k, w.n);
    const dots: Dot[] = raw.map((r, i) => {
      const sh = shrunk(w.k[i], w.n[i], est.strength, est.center), x = xOf(w.n[i]);
      return { key: `w${i}`, x, y: on ? sh : r, color: on ? 'orange' : 'blue', ghost: on ? { x, y: r } : undefined, truth: w.truth[i], info: `${fmtInt(w.k[i])} / ${fmtInt(w.n[i])} = ${fr(r)}` };
    });
    return plotScene({ dots, axes: [logAxis(STEP_DOMAIN)], center: { rate: est.center, label: meanLabel(est.center) }, caption: 'Krótkie kreski przy kulkach to prawdziwe odsetki.' });
  },
  readouts: (w) => {
    const est = autoStrength(w.k, w.n), raw = rates(w.k, w.n), sh = w.k.map((k, i) => shrunk(k, w.n[i], est.strength, est.center));
    const bigMoves = w.n.map((n, i) => (n >= BIG ? Math.abs(sh[i] - raw[i]) : -1)).filter((v) => v >= 0);
    return [
      { label: 'błąd surowy względem prawdy', text: fr(rmse(raw, w.truth)), value: rmse(raw, w.truth), tag: 'surowo' },
      { label: 'błąd ściągnięty względem prawdy', text: fr(rmse(sh, w.truth)), value: rmse(sh, w.truth), tag: 'sciagniety', strong: true },
      { label: 'siła przekonania z danych', text: Number.isFinite(est.strength) ? fmtInt(Math.round(est.strength)) : '∞ (wszystko do średniej)', value: Number.isFinite(est.strength) ? est.strength : undefined },
      { label: `największe przesunięcie wyzwania z ${podejsc(BIG)} lub więcej`, text: bigMoves.length ? fr(Math.max(...bigMoves)) : 'brak takich wyzwań' },
    ];
  },
};

// ── 3: zepsuty mały poziom ──
const COL = [X0 + (X1 - X0) * 0.3, X0 + (X1 - X0) * 0.7];
interface AState { truth: number; k: [number, number]; n: [number, number] }
const brokenDemo: Demo<AState> = {
  params: [{ id: 'prawdaA', label: 'prawdziwy odsetek A', kind: 'slider', default: MEAN, min: 0.1, max: BROKEN, step: 0.05, format: (v) => fmtFixed(v, 2) }],
  init: (env) => {
    const truth = Number(env.params.prawdaA), extra = sampleBinomial(env.rng(STREAM_TRAP), A_MORE, truth);
    return { truth, k: [A.k, A.k + extra], n: [A.n, A.n + A_MORE] };
  },
  view: (d) => {
    const g = shrinkRates(d.k, d.n, { prior: { alpha: PRIOR_FAIL, beta: PRIOR_OK } }).groups;
    const dots: Dot[] = g.flatMap((r, j) => [
      { key: `surowo${j}`, x: COL[j] - 0.5, y: r.rawRate, color: 'blue' as const, info: `surowo: ${fmtInt(r.successes)} / ${fmtInt(r.trials)} = ${fr(r.rawRate)}` },
      { key: `sciagniety${j}`, x: COL[j] + 0.5, y: r.shrunkRate, color: 'orange' as const, ci: [r.lower, r.upper] as [number, number], info: `ściągnięty: ${fr(r.shrunkRate)} (${fr(r.lower)}–${fr(r.upper)})` },
    ]);
    return plotScene({
      dots, center: { rate: MEAN, label: meanLabel() }, hlines: [{ id: 'prawda-a', rate: d.truth, label: `prawda A ${fmtFixed(d.truth, 2)}`, color: 'accent', dashed: true }],
      axes: [{ id: 'os-podejscia', title: 'liczba podejść A', ticks: d.n.map((n, j) => ({ t: (COL[j] - X0) / (X1 - X0), label: podejsc(n) })) }],
      caption: 'Niebieska kulka — surowo, pomarańczowa — ściągnięty z przedziałem 95%.',
    });
  },
  readouts: (d) => {
    const g = shrinkRates(d.k, d.n, { prior: { alpha: PRIOR_FAIL, beta: PRIOR_OK } }).groups;
    return g.map((r) => ({ label: `ściągnięty po ${przyPodejsciach(r.trials)}`, text: `${fr(r.shrunkRate)} (przedział ${fr(r.lower)}–${fr(r.upper)})`, value: undefined, tag: 'sciagniety' }));
  },
};

const shA = shrunk(A.k, A.n, PRIOR_STRENGTH);
const ciA = shrinkRates([A.k], [A.n], { prior: { alpha: PRIOR_FAIL, beta: PRIOR_OK } }).groups[0];
const exp60 = (A.k + A_MORE * BROKEN + PRIOR_FAIL) / (A.n + A_MORE + PRIOR_STRENGTH);

export const traps: Trap[] = [
  {
    id: 'najwyzszy-odsetek', title: 'Najwyższy odsetek to najtrudniejszy poziom',
    claim: `„A ma ${fmtPct(A.k / A.n)} porażek — przeprojektujmy je natychmiast.”`,
    body: `Przy ${przyPodejsciach(A.n)} sam los przesuwa odsetek o ± ${fr(funnelHalf(A.n))}. Z ${fmtCount(G, 'wyzwania', 'wyzwań', 'wyzwań')} na szczycie i na dnie rankingu prawie zawsze lądują małe wyzwania, nawet gdy wyzwania w ogóle się nie różnią. `
      + `W symulacji ze wszystkimi wyzwaniami po dokładnie ${fmtPct(MEAN)} zwycięzca rankingu ma typowo (mediana) odsetek ${fmtFixed(ANCHOR.equalWinnerRate, 2)}, w ${fmtPct(ANCHOR.equalOverShare)} przebiegów ponad ${fmtFixed(ANCHOR.equalOver, 2)}, a jego mediana liczby podejść to ${fmtInt(ANCHOR.equalWinnerN)}. Najpierw [[wykres lejkowy]], potem wnioski.`,
    watch: `Włącz przełącznik „wszystkie wyzwania mają dokładnie ${fmtPct(MEAN)}” i zmieniaj ziarno (pole „Ziarno” pod sceną). Lejek zostaje, a szczyt rankingu nadal zajmuje mała kulka.`,
    demo: equalDemo,
    fix: { lessonId: '9.7', text: 'Regresja do średniej' },
  },
  {
    id: 'naciaganie', title: 'Ściąganie to naciąganie',
    claim: '„Ściąganie psuje wyniki dobrze zmierzonych grup — zmieniamy dane, żeby pasowały do średniej.”',
    body: `Wyniki z dużą liczbą podejść prawie się nie ruszają: E z ${podejsc(E.n)} ma wagę ${fw(weight(E.n, PRIOR_STRENGTH))}. A łączny błąd względem prawdy spada: w wielu losowaniach z ${fr(ANCHOR.rmseRaw)} do ${fr(ANCHOR.rmseShrunk)}. `
      + 'Ryzyko jest jedno: gdy prawdziwe wyzwania różnią się bardzo, mocne ściąganie zbliżyłoby je za bardzo. Ale wtedy rozrzut prawdziwy z danych rośnie, siła przekonania spada sama i ściąganie słabnie. O sile decydują dane, nie analityk.',
    watch: `Włącz „ściąganie” i porównaj oba błędy. Potem przesuń „odchylenie prawdziwych odsetków” do ${fmtFixed(SD_MAX, 2)}: siła przekonania spada z ok. ${fmtInt(PRIOR_STRENGTH)} do kilku–kilkunastu, duże wyzwania stoją, a małe jadą wyraźnie krócej niż przy ${fmtFixed(TRUE_SD, 3)}. Oba błędy prawie się zrównują — w części losowań, także przy ziarnie domyślnym, ściągnięty wychodzi odrobinę większy; średnio wciąż jest mniejszy.`,
    demo: errorDemo,
    fix: { lessonId: '9.11', text: 'Modele wielopoziomowe' },
  },
  {
    id: 'zepsuty-poziom', title: 'Ściąganie ukryje zepsuty mały poziom',
    claim: '„Jeśli A jest naprawdę zepsute, ściąganie je zamaskuje.”',
    body: `To błąd połowiczny. Wynik ściągnięty A (${fr(shA)}) i tak leży powyżej średniej, a [[przedział wiarygodności]] (${fr(ciA.lower)}–${fr(ciA.upper)}) mówi wprost: za mało danych. `
      + `Właściwa reakcja to dozbierać podejść w A, nie ogłaszać ani wyroku, ani uniewinnienia. Gdy A jest naprawdę zepsute (prawda ${fmtFixed(BROKEN, 2)}), po ${fmtInt(A_MORE)} nowych podejściach wynik ściągnięty rośnie średnio do ${fr(exp60)}.`,
    watch: `Ustaw „prawdziwy odsetek A” na ${fmtFixed(BROKEN, 2)} i zmieniaj ziarno: po ${przyPodejsciach(A.n + A_MORE)} wynik ściągnięty rośnie, a przedział się zwęża.`,
    demo: brokenDemo,
    fix: { lessonId: '5.20', text: 'Ile próbek potrzeba' },
  },
];
