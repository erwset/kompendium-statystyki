/**
 * Pułapki 7.6: (1) nakładające się przedziały grup kontra przedział różnicy, (2) tasowanie i bootstrap
 * przy p bliskim 0,05 (żywa seria porównań — ta sama akcja co w piaskownicy).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { BEFORE_MEAN, DIFF, PER_GROUP, SD_SESSION, SE_ONE, SIM_BOOT, SIM_EFFECT, SIM_TOTAL, SIM_WINDOW, type SimState, groupIntervals, interval } from './model';
import { simAction, simReadouts } from './sandbox';
import { groupsScene, range2, simScene } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

const g0 = groupIntervals(DIFF);
const ci0 = interval(0.95, DIFF);
const SE_ONE_T = fmtNum(SE_ONE, 3);
const seDiffFromGroups = Math.sqrt(SE_ONE ** 2 + SE_ONE ** 2);
const iv1 = (iv: readonly [number, number]): string => `${fmtFixed(iv[0], 1)} … ${fmtFixed(iv[1], 1)}`;

export interface GroupsState {
  diff: number;
}
const diffOf = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.round(Math.max(-3.5, Math.min(0, x)) * 10) / 10 : DIFF;
};

export const groupsDemo: Demo<GroupsState> = {
  params: [{ id: 'roznica', label: 'Różnica średnich: po − przed (ms)', kind: 'slider', default: DIFF, min: -3.5, max: 0, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` }],
  init: (env) => ({ diff: diffOf(env.params.roznica) }),
  view: (s) => groupsScene(s.diff, interval(0.95, s.diff)),
  formulas: () => [
    {
      result: { label: 'błąd standardowy różnicy', value: seDiffFromGroups, text: fmtFixed(seDiffFromGroups, 3) },
      expr: ['√(', { label: 'błąd standardowy średniej „przed”', value: SE_ONE, text: SE_ONE_T }, '² +', { label: 'błąd standardowy średniej „po”', value: SE_ONE, text: SE_ONE_T }, '²)'],
      note: `Nie ${SE_ONE_T} + ${SE_ONE_T} = ${fmtFixed(2 * SE_ONE, 3)}: błędy dodają się jak boki trójkąta prostokątnego.`,
    },
  ],
  readouts: (s) => {
    const g = groupIntervals(s.diff);
    const ci = interval(0.95, s.diff);
    return [
      { label: 'przedział „przed”', text: `${iv1(g.before)} ms`, tag: 'przed' },
      { label: 'przedział „po”', text: `${iv1(g.after)} ms`, tag: 'po' },
      { label: 'przedział różnicy', text: `${range2(ci.lo, ci.hi)} ms`, tag: 'przedzial', strong: true },
      { label: 'przedziały grup nachodzą?', text: g.overlap ? 'tak' : 'nie' },
      { label: 'różnica istotna (zero poza przedziałem różnicy)?', text: g.significant ? 'tak' : 'nie', strong: true },
    ];
  },
  intro: 'Przesuwaj różnicę średnich. Odczyty pokazują dwie odpowiedzi: czy przedziały grup nachodzą i czy przedział różnicy omija zero.',
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

export interface SimDemoState {
  sim: SimState | null;
}
export const simDemo: Demo<SimDemoState> = {
  params: [],
  init: () => ({ sim: null }),
  view: (s) => simScene(s.sim),
  readouts: (s) => simReadouts(s.sim),
  actions: [simAction<SimDemoState>()],
  intro: `Uruchom akcję: ${fmtInt(SIM_TOTAL)} porównań po ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji ze światem, w którym build skraca klatkę o ${fmtNum(-SIM_EFFECT)} ms. Pole „Ziarno” pod sceną daje inną serię.`,
};

export const traps: Trap[] = [
  {
    id: 'nakladajace-sie',
    title: 'Nakładające się przedziały grup',
    claim: '„Przedziały przed i po nachodzą na siebie, więc różnicy nie ma.”',
    body: `Kusi, bo wykres z dwoma wąsami wygląda jednoznacznie. Ale o różnicy rozstrzyga [[przedział ufności]] dla różnicy, a nie dwa przedziały grup osobno.

Błąd standardowy jednej średniej = odchylenie / √(liczba sesji) = ${fmtNum(SD_SESSION)} / √${fmtInt(PER_GROUP)} = ${SE_ONE_T} ms. Przedział „przed”: ${fmtNum(BEFORE_MEAN)} ± ${fmtFixed(g0.before[1] - BEFORE_MEAN, 2)} = ${iv1(g0.before)} ms, przedział „po”: ${iv1(g0.after)} ms. Nachodzą na siebie.

Ale [[błąd standardowy różnicy]] nie jest sumą: błędy dodają się jak boki trójkąta prostokątnego. √(${SE_ONE_T}² + ${SE_ONE_T}²) = ${fmtFixed(seDiffFromGroups, 3)}, a nie ${SE_ONE_T} + ${SE_ONE_T} = ${fmtFixed(2 * SE_ONE, 3)}. Dlatego przedział różnicy ${range2(ci0.lo, ci0.hi)} ms jest węższy, niż sugerują dwa wąsy, i zera nie zawiera.

Reguła działa tylko w jedną stronę: gdy przedziały grup się NIE nakładają, różnica jest istotna. Gdy się nakładają, nic jeszcze nie wiadomo — trzeba policzyć przedział różnicy.`,
    watch: 'Przesuwaj suwak „Różnica średnich”. Znajdź ustawienia, przy których przedziały nachodzą, a różnica jest istotna. Spróbuj też znaleźć odwrotną parę: przedziały rozłączne, różnica nieistotna — zobaczysz, że jej nie ma.',
    demo: groupsDemo,
    fix: { lessonId: '6.6', text: 'Błąd standardowy różnicy' },
  },
  {
    id: 'bootstrap-tasowanie',
    title: 'Tasowanie i bootstrap na granicy',
    claim: '„Tasowanie dało p = 0,048, a przedział z bootstrapu dla tych samych sesji sięga +0,01, więc jedno z nich jest złe.”',
    body: `Kusi, bo reguła z tej lekcji obiecuje zgodność testu i przedziału. Ale zgodność jest dokładna tylko dla pary rachunków z tym samym przybliżeniem: ten sam dzwon i ten sam błąd standardowy.

[[test permutacyjny|Tasowanie]] i [[bootstrap]] to dwie różne metody. Tasowanie losuje świat, w którym build nic nie zmienia; bootstrap losuje nowe próby z danych i bierze [[przedział percentylowy]] (${fmtInt(SIM_BOOT)} losowań). Obie trochę się chwieją, więc przy p bliskim 0,05 bywają po różnych stronach progu.

Akcja robi ${fmtInt(SIM_TOTAL)} porównań. Wśród tych z p między ${fmtFixed(SIM_WINDOW[0], 2)} a ${fmtFixed(SIM_WINDOW[1], 2)} sprzeczny werdykt daje mniejszość: od kilku do kilkunastu porównań na sto (dokładna liczba w odczycie zależy od ziarna). Przy p daleko od 0,05 sprzeczności prawie nie ma.

Wniosek: wynik na granicy to wynik niepewny, a nie „istotny” albo „nieistotny”. Żadna z dwóch metod nie jest zła.`,
    watch: 'Uruchom akcję i patrz na fioletowe kropki: test i przedział mówią co innego. Wszystkie leżą blisko pionowej kreski p = 0,05.',
    demo: simDemo,
    fix: { lessonId: '8.B2', text: 'Test bootstrapowy' },
  },
];
