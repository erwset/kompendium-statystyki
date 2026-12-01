/**
 * Lekcja 4.16 — pułapki: „logarytm z u jest bezpieczny” (ln 0) i „suma 12 liczb minus 6 to dzwon” (ogony).
 * Pokaz 1 losuje na żywo tylko dla małych źródeł; przy 32 lampkach liczy się rachunek. Pokaz 2 pokazuje gęstości z rachunku
 * i losowania (przy 100 000 losowań dalej niż 4 odchylenia wypada kilka sztuk, więc to rachunek jest porównaniem).
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  LAMPS, MEAN_GAP, S_SAND, S_TRAP1, S_TRAP2, bellTail, drawBell, drawsToFirstZero, secondsToZero, sourceSize, sumTail, DRAWS_PER_SECOND, SIM_MAX_LAMPS, SUM_N, SUM_REACH, TAIL_K,
} from './model';
import { expText } from './sandbox';
import { F_TRAP, fmtSci, tailScene, zeroScene } from './scene';

// ───────────── 1. ln(0) ─────────────

const secText = (s: number): string => (s >= 0.1 ? `${fmtNum(s, 1)} s` : `${fmtSci(s)} s`);
interface Zero { lamps: number; sim: number | null; wrong: boolean }
const zeroDemo: Demo<Zero> = {
  params: [
    { id: 'lampki', label: 'Lampki źródła', kind: 'slider', default: 8, values: [...LAMPS], format: (v) => fmtInt(v) },
    { id: 'zle', label: `Przepis −${MEAN_GAP} × ln(u) zamiast −${MEAN_GAP} × ln(1 − u)`, kind: 'toggle', default: true },
  ],
  init: (env) => {
    const lamps = Number(env.params.lampki);
    return { lamps, wrong: env.params.zle === true, sim: lamps <= SIM_MAX_LAMPS ? drawsToFirstZero(env.rng(S_TRAP1), lamps) : null };
  },
  view: (s) => zeroScene({ lamps: s.lamps, mean: sourceSize(s.lamps), sim: s.sim, wrong: s.wrong }),
  readouts: (s) => [
    { label: 'źródło', text: `${fmtCount(s.lamps, 'lampka', 'lampki', 'lampek')}, ${fmtInt(sourceSize(s.lamps))} możliwych liczb` },
    { label: 'szansa u = 0 na losowanie', text: `jedna na ${fmtInt(sourceSize(s.lamps))}` },
    { label: 'średnio losowań do pierwszego zera', text: fmtInt(sourceSize(s.lamps)), value: sourceSize(s.lamps), strong: true },
    { label: `przy ${fmtSci(DRAWS_PER_SECOND)} losowań na sekundę`, text: `zero co ${secText(secondsToZero(s.lamps))}` },
    { label: 'w tym losowaniu', text: s.sim === null ? 'za dużo na symulację na żywo' : `po ${fmtInt(s.sim)} losowaniach` },
    { label: 'przerwa przy u = 0', text: s.wrong ? '∞ (logarytm zera nie istnieje)' : '0 s', strong: true },
  ],
  intro: 'Przełączaj lampki źródła i przepis. Pole „Ziarno” pod sceną losuje na żywo, po ilu losowaniach wypada zero.',
};

// ───────────── 2. ogony ─────────────

const BIN_W = 0.5, BINS = 28;
interface Tail { k: number; n: number; bell: number[]; sum: number[]; nb: number; ns: number }
const tailDemo: Demo<Tail> = {
  params: [
    { id: 'prog', label: 'Próg: odchylenia od średniej', kind: 'slider', default: 4, values: [2, 3, 4, 5, 6], format: (v) => fmtInt(v) },
    { id: 'losowania', label: 'Liczba losowań', kind: 'slider', default: 100_000, values: [1000, 10_000, 100_000], scale: 'log', format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const n = Math.round(Number(env.params.losowania)), k = Number(env.params.prog);
    const rb = env.rng(S_TRAP2), rs = env.rng(S_SAND), bell: number[] = new Array(BINS).fill(0), sum: number[] = new Array(BINS).fill(0);
    let nb = 0, ns = 0;
    const put = (c: number[], z: number): void => {
      const i = Math.floor((z + 7) / BIN_W);
      if (i >= 0 && i < BINS) c[i]++;
    };
    for (let i = 0; i < n; i++) {
      const zb = drawBell(rb);
      let zs = 0;
      for (let j = 0; j < SUM_N; j++) zs += rs.float();
      zs -= SUM_REACH;
      put(bell, zb); put(sum, zs);
      if (Math.abs(zb) > k) nb++;
      if (Math.abs(zs) > k) ns++;
    }
    return { k, n, bell, sum, nb, ns };
  },
  view: (s) => tailScene({ f: F_TRAP, k: s.k, bell: s.bell, sum: s.sum, n: s.n, bw: BIN_W }),
  readouts: (s) => {
    const b = bellTail(s.k), t = sumTail(s.k), what = fmtCount(s.k, 'odchylenie', 'odchylenia', 'odchyleń');
    return [
      { label: `dalej niż ${what}: dzwon (rachunek)`, text: fmtSci(b), strong: true },
      { label: `dalej niż ${what}: suma 12 (rachunek)`, text: t > 0 ? fmtSci(t) : 'nigdy' , strong: true },
      { label: 'dzwon częściej niż suma 12', text: t > 0 ? krotnie(b / t, b / t < 1.1 ? 2 : 1) : 'suma 12 nigdy nie wychodzi tak daleko' },
      { label: 'oczekiwana liczba w tej próbie (dzwon / suma 12)', text: `${expText(b * s.n)} / ${expText(t * s.n)}` },
      { label: 'w tym losowaniu (dzwon / suma 12)', text: `${fmtInt(s.nb)} / ${fmtInt(s.ns)}` },
    ];
  },
  intro: 'Przesuń próg: niebieska linia (dzwon) leży nad pomarańczową (suma 12 liczb). Losowań jest za mało, żeby ogon policzyć na oko; porównuj rachunki z odczytów.',
};

const ratio = bellTail(TAIL_K) / sumTail(TAIL_K);
export const traps: Trap[] = [
  {
    id: '4.16-t1', title: '„Logarytm z u jest bezpieczny”',
    claim: `„\`przerwa = -${MEAN_GAP} * ln(u)\`: u i 1 − u mają ten sam rozkład, więc wszystko jedno.”`,
    body: `Rozkład ten sam, ale ułamek z generatora należy do przedziału od 0 (włącznie) do 1 (bez niego): może wyjść dokładnie 0, a logarytm naturalny z zera nie istnieje. Przerwa wychodzi wtedy nieskończona albo program zgłasza błąd. Przy ${fmtInt(32)} lampkach zero wypada raz na ${fmtInt(sourceSize(32))} losowań, czyli przy ${fmtSci(DRAWS_PER_SECOND)} losowań na sekundę średnio co ${fmtNum(secondsToZero(32), 1)} s. Liczba 1 − u należy do przedziału od 0 (bez niego) do 1 (włącznie), więc logarytm jest zawsze skończony: dla u = 0 mamy 1 − 0 = 1, ln(1) = 0 i przerwa 0 s.`,
    watch: `Ustaw ${fmtInt(8)} lampek: zabawka daje zero średnio co ${fmtInt(sourceSize(8))} losowań, a przy wadliwym przepisie przerwa „∞” świeci pomarańczowo. Przełącz na \`1 − u\`: wychodzi 0 s. Przy ${fmtInt(32)} lampkach na zero czeka się miliardy losowań, więc liczy się rachunek.`,
    demo: zeroDemo,
    fix: { lessonId: '4.13', text: 'Z bitów na liczbę z zakresu' },
  },
  {
    id: '4.16-t2', title: '„Suma 12 liczb minus 6 to dzwon”',
    claim: '„Stary trik: dodaję 12 ułamków, odejmuję 6 i mam rozkład normalny.”',
    body: `Środek się zgadza: średnia 0 i odchylenie dokładnie 1. Ogony nie: wynik nigdy nie wychodzi poza ${fmtInt(SUM_REACH)} odchyleń, a dalej niż ${TAIL_K} wypada ${krotnie(ratio, 1)} rzadziej niż w dzwonie (${fmtSci(sumTail(TAIL_K))} zamiast ${fmtSci(bellTail(TAIL_K))}). Dalej niż ${TAIL_K - 1} odchylenia różnica jest mała: ${fmtPct(sumTail(TAIL_K - 1), 2)} wobec ${fmtPct(bellTail(TAIL_K - 1), 2)}. Przy symulacji rzadkich przycięć (czas klatki powyżej średniej plus ${fmtCount(TAIL_K, 'odchylenie', 'odchylenia', 'odchyleń')}) trik zaniża ich liczbę ${krotnie(ratio, 1)}. Tempo zbiegania sumy do dzwonu w ogonach opisuje lekcja o centralnym twierdzeniu granicznym.`,
    watch: `Ustaw próg ${TAIL_K}: niebieska linia leży wyraźnie nad pomarańczową. Przy progu 6 pomarańczowa linia urywa się przed kreską progu. W próbie tej wielkości dalej niż ${fmtCount(TAIL_K, 'odchylenie', 'odchylenia', 'odchyleń')} wypadają pojedyncze losowania, więc porównuj rachunki.`,
    demo: tailDemo,
    fix: { lessonId: '3.9', text: 'Rozkład normalny' },
  },
];
