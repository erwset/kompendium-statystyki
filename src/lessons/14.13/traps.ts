/**
 * 14.13 — pułapki: „AUC się zgadza, więc szanse też” oraz „kalibracja z małej próby”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, verbFor } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { proportionCI } from '../../stats/estimate';
import { BINS, D_AUC, D_COST, D_SCORE, FEW, HAND_P, K_CAL, K_OVER, N_EVAL, T_COST, build, handTruth, type Built, type ModelOpts, type Strategy } from './model';
import { WIDE, fr, resultScene } from './scene';
import { N_VALUES } from './sandbox';

interface TrapState { opts: ModelOpts; built: Built }
const opts = (k: number, n: number, strategy: Strategy = 'uniform'): ModelOpts => ({ k, shift: 0, platt: 'none', n, bins: BINS, strategy });

// ── pułapka 1: AUC stoi, szanse odjeżdżają ──
const K_TRAP = [K_CAL, 1.4, K_OVER, 2.8, 4];
const demoAuc: Demo<TrapState> = {
  params: [{ id: 'k', label: 'Pewność modelu k', kind: 'slider', default: K_CAL, values: K_TRAP, scale: 'log', format: (v) => fmtFixed(v, 2) }],
  init: (env) => { const o = opts(Number(env.params.k), N_EVAL); return { opts: o, built: build(env, o) }; },
  view: (d) => resultScene(WIDE, d.built, `k = ${fmtFixed(d.opts.k, 2)}`, 'Ten sam model, coraz bardziej pewny.'),
  readouts: (d): Readout[] => {
    const r = d.built.result;
    return [
      { label: 'AUC', text: fmtFixed(r.auc, D_AUC), value: r.auc, strong: true },
      { label: 'średni błąd kalibracji', text: fmtFixed(r.ece, D_SCORE), value: r.ece },
      { label: `koszt decyzji przy progu ${fr(T_COST)}`, text: `${fmtFixed(r.cost, D_COST)} zł`, value: r.cost },
    ];
  },
  intro: 'Przesuwaj pewność modelu k.',
};

// ── pułapka 2: kilka graczy w koszyku ──
const N_SMALL = N_VALUES[0];
const wilsonFew = proportionCI(FEW, FEW, 0.95, 'wilson');
const demoSmall: Demo<TrapState> = {
  params: [
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: N_SMALL, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'rodzaj', label: 'Koszyki', kind: 'choice', default: 'uniform', options: [{ value: 'uniform', label: 'równej szerokości' }, { value: 'quantile', label: 'równej liczności' }] },
  ],
  init: (env) => { const o = opts(K_CAL, Number(env.params.n), env.params.rodzaj === 'quantile' ? 'quantile' : 'uniform'); return { opts: o, built: build(env, o) }; },
  view: (d) => resultScene(WIDE, d.built, 'skalibrowany', `${fmtInt(d.opts.n)} graczy. Model jest skalibrowany, więc każde odchylenie od przekątnej to szum małych koszyków.`),
  readouts: (d): Readout[] => {
    const r = d.built.result;
    let top = -1;
    r.bins.forEach((b, i) => { if (b.n > 0) top = i; });
    const b = r.bins[top];
    return [
      { label: 'najwyższy niepusty koszyk', text: `${fmtInt(Math.round(b.n))} graczy, odeszło ${fmtInt(Math.round(b.pos))}` },
      { label: 'przedział Wilsona tego koszyka', text: `od ${fr(b.lo)} do ${fr(b.hi)}` },
      { label: 'średni błąd kalibracji', text: fmtFixed(r.ece, D_SCORE), value: r.ece, strong: true },
    ];
  },
  intro: 'Zmniejsz liczbę graczy i zmieniaj ziarno.',
};

export const traps: Trap[] = [
  {
    id: 'auc-wystarczy', title: 'AUC się zgadza, więc szanse też',
    claim: '„Nowy model ma to samo AUC co stary, więc jego szanse są równie dobre.”',
    body: `Kusi, bo lepszy model zwykle ma i lepsze AUC, i lepsze liczby. Ale [[auc|AUC]] ocenia tylko kolejność graczy. Model może ustawiać ich świetnie i mimo to mówić ${fr(HAND_P)}, gdy prawdziwa szansa to ${fr(handTruth(HAND_P))}. Model zbyt pewny ma to samo AUC co skalibrowany, a próg z rachunku kosztów (${fr(T_COST)}) trafia przy nim w innych graczy, więc rośnie koszt decyzji. Szansom wierz dopiero po sprawdzeniu wykresu kalibracji.`,
    watch: 'Przesuń „pewność modelu k” od najmniejszej do największej wartości. AUC stoi w miejscu, kulki odjeżdżają od przekątnej, a błąd kalibracji i koszt decyzji rosną.',
    demo: demoAuc,
    fix: { lessonId: '14.12', text: 'AUC jako miara kolejności' },
  },
  {
    id: 'maly-koszyk', title: 'Kalibracja z małej próby',
    claim: `„Kalibrację sprawdziliśmy na ${fmtInt(N_SMALL)} graczach: w koszyku z najwyższymi szansami odeszli wszyscy, więc model jest ostrożny.”`,
    body: `Kusi, bo każdy koszyk wygląda jak osobny dowód. Ale w skrajnych koszykach bywa po kilku graczy, a ich odsetek skacze od losowania do losowania. Gdy w koszyku ${verbFor(FEW, 'jest', 'są', 'jest')} ${fmtCount(FEW, 'gracz', 'gracze', 'graczy')} i wszyscy odeszli, [[przedział Wilsona]] obejmuje prawdziwy odsetek od ${fr(wilsonFew.lower)} do ${fmtNum(wilsonFew.upper)}, czyli nawet ${fr(wilsonFew.lower)} nie jest wykluczone. Wąsy kulek mówią, ile wolno wierzyć koszykowi. Lekarstwo: koszyki równej liczności, więcej graczy i przedziały na wykresie.`,
    watch: `Zostaw ${fmtInt(N_SMALL)} graczy i zmieniaj ziarno (pole „Ziarno” pod sceną): kulki po prawej skaczą, a wąsy są długie. Potem przełącz koszyki na „równej liczności” albo zwiększ liczbę graczy.`,
    demo: demoSmall,
    fix: { lessonId: '6.6', text: 'Przedział Wilsona i małe grupy' },
  },
];
