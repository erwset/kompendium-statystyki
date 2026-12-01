/**
 * Pułapki 9.11: (1) „więcej sesji tych samych graczy”, (2) „gracz z najwyższą średnią jest najgorszy”.
 * Dane z konstrukcji na kwantylach (bez losowania wartości), więc liczby w tekstach są stałe przy każdym ziarnie.
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtSigned, krotnie } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import {
  D_HALF, D_SE, D_VAR, DEFAULT_SEED_911, G0, M0, MU0, P17_DENOM, PLAYER_17, SIGMA0, SIGMA2_0, TAU0, TAU2_0,
  buildEqual, buildShrink, confidenceOf, fitOf, rankBy, refFit, type Fit, type ShrinkDemo,
} from './model';
import { compareScene, rangeText, shrinkScene } from './scene';

const BASE = refFit(G0, M0);
const players = (g: number): string => fmtCount(g, 'gracz', 'graczy', 'graczy');
const sessions = (m: number): string => fmtCount(m, 'sesja', 'sesje', 'sesji');
const P17 = `gracz ${PLAYER_17.id}`;
const half = (v: number): string => `±${fmtFixed(v, D_HALF)}`;
const chg = (now: number, base: number): string => {
  const p = (now / base - 1) * 100;
  return `${Math.abs(p) < 0.05 ? '0,0' : fmtSigned(p, 1)}%`;
};
const seText = (g: number, m: number, f: Fit): string =>
  `${fmtFixed(f.between, D_VAR)} + ${fmtFixed(f.within, D_VAR)} / ${fmtInt(m)} = ${fmtFixed(f.between + f.within / m, 4)}, więc błąd grupowy = pierwiastek z (${fmtFixed(f.between + f.within / m, 4)} / ${fmtInt(g)}) = ${fmtFixed(f.groupedSe, D_SE)}`;

// ───────────────────────────── pułapka 1: więcej sesji ─────────────────────────────

const T1_M = 300, T1_G = 40;
const MORE_SESSIONS = refFit(G0, T1_M), MORE_PLAYERS = refFit(T1_G, M0);

interface Compare { g: number; m: number; now: Fit }
const t1: Demo<Compare> = {
  params: [
    { id: 'm', label: 'sesji na gracza', kind: 'slider', default: M0, values: [10, 30, 100, 300], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'g', label: 'liczba graczy', kind: 'slider', default: G0, values: [10, 20, 40, 80], scale: 'log', format: (v) => fmtInt(v) },
  ],
  init: (env: Env) => {
    const g = Number(env.params.g), m = Number(env.params.m);
    return { g, m, now: fitOf(buildEqual(env, g, m, MU0, TAU0, SIGMA0)) };
  },
  view: (d) => compareScene(BASE, d.now, `${players(G0)} × ${sessions(M0)}`, `${players(d.g)} × ${sessions(d.m)}`,
    'Lewa para: stan wyjściowy. Prawa para: ustawienia z suwaków. Cienka klamra to przedział naiwny, gruba pomarańczowa to przedział grupowy.'),
  readouts: (d): Readout[] => [
    { label: 'połowa przedziału grupowego', text: `${half(d.now.groupedHalf)} ms`, value: d.now.groupedHalf, tag: 'grupowy', strong: true },
    { label: 'zmiana przedziału grupowego względem stanu wyjściowego', text: chg(d.now.groupedHalf, BASE.groupedHalf), tag: 'grupowy' },
    { label: 'połowa przedziału naiwnego', text: `${half(d.now.naiveHalf)} ms`, value: d.now.naiveHalf, tag: 'naiwny' },
    { label: 'zmiana przedziału naiwnego względem stanu wyjściowego', text: chg(d.now.naiveHalf, BASE.naiveHalf), tag: 'naiwny' },
    { label: 'efektywna liczebność', text: fmtCount(Math.round(d.now.effN), 'niezależna sesja', 'niezależne sesje', 'niezależnych sesji'), value: d.now.effN },
  ],
  intro: `Lewa para klamer to stan wyjściowy (${players(G0)} po ${sessions(M0)}), prawa to ustawienia suwaków.`,
};

// ───────────────────────────── pułapka 2: gracz z dwiema sesjami ─────────────────────────────

const SHR = buildShrink(makeEnv(DEFAULT_SEED_911, {}), true);
const topIds = (s: ShrinkDemo, key: 'mean' | 'level', k = 3): string => fmtList(rankBy(s.players, key).slice(0, k).map((p) => fmtInt(p.id)));
const placeOf = (s: ShrinkDemo, key: 'mean' | 'level'): number => rankBy(s.players, key).findIndex((p) => p.id === PLAYER_17.id) + 1;
const SHR17 = SHR.players.find((p) => p.id === PLAYER_17.id)!;

const t2: Demo<ShrinkDemo> = {
  params: [{ id: 'nierowne', label: 'nierówne liczby sesji', kind: 'toggle', default: true, help: 'Wyłączony: każdy gracz ma po tyle samo sesji.' }],
  init: (env) => buildShrink(env, env.params.nierowne !== false),
  view: (s) => shrinkScene(s, `Krótka kreska to średnia gracza, pomarańczowa kreska to poziom gracza z modelu. Wyróżnione kulki: ${P17}.`),
  readouts: (s): Readout[] => {
    const p = s.players.find((q) => q.id === PLAYER_17.id)!, by = [...s.players].sort((a, b) => a.conf - b.conf);
    return [
      { label: `${P17}: liczba sesji`, text: fmtInt(p.sessions), value: p.sessions, tag: 'wyrozniony' },
      { label: `${P17}: własna średnia`, text: `${fmtFixed(p.mean, 2)} ms`, value: p.mean, tag: 'gracz', strong: true },
      { label: `${P17}: ufność w jego średnią`, text: `${fmtFixed(TAU2_0, D_VAR)} / (${fmtFixed(TAU2_0, D_VAR)} + ${fmtFixed(SIGMA2_0, D_VAR)} / ${fmtInt(p.sessions)}) = ${fmtFixed(p.conf, 2)}`, tag: 'poziom' },
      { label: `${P17}: poziom z modelu`, text: `${fmtFixed(p.level, 2)} ms`, value: p.level, tag: 'poziom', strong: true },
      { label: `miejsce gracza ${PLAYER_17.id} wśród najwolniejszych`, text: `według własnej średniej ${fmtInt(placeOf(s, 'mean'))}., według modelu ${fmtInt(placeOf(s, 'level'))}.` },
      { label: 'trzej najwolniejsi według własnej średniej (numery)', text: topIds(s, 'mean') },
      { label: 'trzej najwolniejsi według modelu (numery)', text: topIds(s, 'level') },
      { label: 'ufność: najmniej i najwięcej sesji', text: `${fmtFixed(by[0].conf, 2)} (${sessions(by[0].sessions)}) i ${fmtFixed(by[by.length - 1].conf, 2)} (${sessions(by[by.length - 1].sessions)})` },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: '9.11-t1', title: 'Więcej sesji tych samych graczy',
    claim: `„Przedział ${rangeText(BASE.groupedLo, BASE.groupedHi)} jest za szeroki. Niech ci sami ${fmtInt(G0)} graczy zagrają po ${fmtInt(T1_M)} sesji zamiast ${fmtInt(M0)}: przedział zwęzi się ${krotnie(Math.sqrt(T1_M / M0), 1)}.”`,
    body: `Kusi, bo przedział naiwny naprawdę maleje z pierwiastkiem liczby sesji: ${krotnie(T1_M / M0, 0)} więcej sesji to przedział ${krotnie(Math.sqrt(T1_M / M0), 1)} węższy, w pokazie ${half(BASE.naiveHalf)} → ${half(MORE_SESSIONS.naiveHalf)}. Błąd: niepewność bierze się głównie z tego, których ${fmtInt(G0)} graczy trafiło do testu. Dodatkowe sesje zmniejszają tylko szum wewnątrz gracza (wewnątrz / sesji na gracza), a część między graczami dzieli się wciąż przez tę samą liczbę graczy. Przy ${fmtInt(M0)} sesjach: ${seText(G0, M0, BASE)}. Przy ${fmtInt(T1_M)} sesjach: ${seText(G0, T1_M, MORE_SESSIONS)}. Przedział grupowy zmienia się z ${half(BASE.groupedHalf)} na ${half(MORE_SESSIONS.groupedHalf)}, czyli o ${chg(MORE_SESSIONS.groupedHalf, BASE.groupedHalf).replace('−', '')}. Pomaga dopiero więcej graczy: ${players(T1_G)} po ${fmtInt(M0)} sesji dają ${half(MORE_PLAYERS.groupedHalf)} (mnożnik t dla ${fmtInt(T1_G - 1)} stopni swobody ${fmtFixed(MORE_PLAYERS.groupedMult, 3)}). Wniosek jest ogólny: gdy sesje jednego gracza są podobne, o dokładności decyduje liczba graczy (lekcja 5.8, a o błędzie, który ten problem ignoruje, lekcja 12.1).`,
    watch: `Zostaw ${fmtInt(G0)} graczy i ustaw „sesji na gracza” na ${fmtInt(T1_M)}: porównaj, o ile skrócił się przedział naiwny, a o ile grupowy. Potem wróć do ${fmtInt(M0)} sesji i ustaw „liczba graczy” na ${fmtInt(T1_G)}.`,
    demo: t1,
    fix: { lessonId: '5.8', text: 'Podział budżetu między grupy i elementy' },
  },
  {
    id: '9.11-t2', title: 'Gracz z najwyższą średnią jest najgorszy',
    claim: `„Gracz ${PLAYER_17.id} ma średnio ${fmtFixed(PLAYER_17.mean, 1)} ms, najwięcej ze wszystkich. To najgorszy sprzęt w teście.”`,
    body: `Kusi, bo jego średnia jest najwyższa ze wszystkich ${fmtInt(G0)} graczy. Błąd: ${P17} ma tylko ${sessions(PLAYER_17.sessions)}, a skrajna średnia z małej liczby pomiarów to w dużej części szum sesji (ta sama pułapka co wybór według zaszumionego pomiaru w lekcji 9.7). Model wielopoziomowy ufa takiej średniej tylko w części: ufność = między / (między + wewnątrz / liczba sesji gracza) = ${fmtFixed(TAU2_0, D_VAR)} / (${fmtFixed(TAU2_0, D_VAR)} + ${fmtFixed(SIGMA2_0, D_VAR)} / ${fmtInt(PLAYER_17.sessions)}) = 1/${fmtInt(P17_DENOM)}. Poziom gracza z modelu = średnia ogólna + ufność × (średnia gracza − średnia ogólna) = ${fmtFixed(MU0, 2)} + 1/${fmtInt(P17_DENOM)} × (${fmtFixed(PLAYER_17.mean, 2)} − ${fmtFixed(MU0, 2)}) = ${fmtFixed(MU0, 2)} + ${fmtFixed((PLAYER_17.mean - MU0) / P17_DENOM, 2)} = ${fmtFixed(SHR17.level, 2)} ms, więc model ściąga średnią w stronę średniej ogólnej. Gracz z ${fmtInt(M0)} sesjami zasługuje na ufność ${fmtFixed(confidenceOf(TAU2_0, SIGMA2_0, M0), 2)}, więc jego średnia prawie się nie przesuwa. Ranking się zmienia: trzej najwolniejsi według własnych średnich to gracze ${topIds(SHR, 'mean')}, według modelu ${topIds(SHR, 'level')}; ${P17} spada na ${fmtInt(placeOf(SHR, 'level'))}. miejsce. Model ocenia gracza z krótką historią ostrożniej, zamiast ufać szczęśliwemu lub pechowemu zbiegowi dwóch sesji.`,
    watch: `Przy włączonym przełączniku „nierówne liczby sesji” porównaj krótką kreskę średniej i pomarańczową kreskę poziomu z modelu: u gracza ${PLAYER_17.id} i innych graczy z kilkoma sesjami są daleko od siebie, u graczy z kilkudziesięcioma sesjami prawie się pokrywają. Potem wyłącz przełącznik: wszyscy mają po tyle samo sesji i kreski leżą blisko siebie.`,
    demo: t2,
    fix: { lessonId: '9.7', text: 'Regresja do średniej' },
  },
];
