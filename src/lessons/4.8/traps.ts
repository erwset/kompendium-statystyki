/**
 * Lekcja 4.8 — pułapki. Pokaz 1: pierwsze liczby botów 1–1000 przed i po odrzuceniu 5 liczb (każdy bot osobno).
 * Pokaz 2: trzy sposoby siania i dwa sprawdziany (boty w Arenie, pary sąsiadów obaj w Arenie).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, OverlaySpec, Readout, Trap } from '../../engine/types';
import {
  BOTS, D_FIVE, D_ONE, EXP_ARENA, EXP_BOTH, PAIRS, SD_BOTH, STATS_FIVE, STATS_ONE, STATS_SPLIT, TWO32, XS_PERIOD, arenaPairs, arenaZ, botStats,
  bothOff, stepNo, type BotStats,
} from './model';
import { SC_SMALL, gaugeScene, scatterScene } from './scene';

const n = fmtInt;
const ARENAS = [STATS_ONE.arena, STATS_FIVE.arena, STATS_SPLIT.arena];
const maxFraction = (st: BotStats): number => Math.max(...st.first) / TWO32;

// ───────────────────────────── pułapka 1: długi okres ─────────────────────────────

const demoPeriod: Demo<{ d: number; stats: BotStats }> = {
  params: [{ id: 'discard', label: `Odrzuć ${n(D_FIVE)} liczb`, kind: 'toggle', default: false }],
  init: (env) => { const d = env.params.discard === true ? D_FIVE : 0; return { d, stats: botStats(false, d) }; },
  view: (s) => scatterScene([{ stats: s.stats, color: s.d === 0 ? 'orange' : 'blue', name: 'ziarno = numer bota' }], SC_SMALL,
    s.d === 0 ? 'Pierwsza liczba każdego bota: wszystkie punkty stłoczone przy zerze.' : `Pierwsza liczba po odrzuceniu ${n(D_FIVE)}: punkty rozsiane po całym przedziale.`),
  readouts: (s): Readout[] => [
    { label: 'odrzucone liczby', text: n(s.d), value: s.d },
    { label: `boty w Arenie (z ${n(BOTS)})`, text: `${n(s.stats.arena)} (spodziewane ${n(EXP_ARENA)})`, value: s.stats.arena, strong: s.d === 0 },
    { label: 'największa pierwsza liczba / 2^32', text: fmtFixed(maxFraction(s.stats), 4), value: maxFraction(s.stats) },
  ],
  intro: `Każdy punkt to jeden bot z ziarnem równym numerowi. Włącz „Odrzuć ${n(D_FIVE)} liczb” i porównaj rozrzut punktów.`,
};

// ───────────────────────────── pułapka 2: jeden sprawdzian ─────────────────────────────

const VARIANTS = [
  { value: 'one', label: `odrzuć ${n(D_ONE)} liczbę`, stats: STATS_ONE },
  { value: 'five', label: `odrzuć ${n(D_FIVE)} liczb`, stats: STATS_FIVE },
  { value: 'split', label: 'ziarno przez SplitMix', stats: STATS_SPLIT },
] as const;
const arenaTable = (st: BotStats): OverlaySpec => {
  const a = arenaPairs(st);
  return {
    kind: 'table', id: 'arena-pary', title: 'Arena: bot n i bot n + 1', placement: 'bottom', columns: ['', 'bot n + 1 w Arenie', 'bot n + 1 poza Areną'],
    rows: [
      { header: 'bot n w Arenie', cells: [{ text: n(a.both), strong: bothOff(a.both), tag: 'obaj' }, { text: n(a.onlyN) }] },
      { header: 'bot n poza Areną', cells: [{ text: n(a.onlyNext) }, { text: n(a.none) }] },
    ],
  };
};
const demoOneCheck: Demo<{ v: (typeof VARIANTS)[number] }> = {
  params: [{ id: 'wariant', label: 'Sposób siania', kind: 'choice', default: 'one', options: VARIANTS.map((v) => ({ value: v.value, label: v.label })) }],
  init: (env) => ({ v: VARIANTS.find((v) => v.value === env.params.wariant) ?? VARIANTS[0] }),
  view: (s) => gaugeScene(s.v.stats, 'Słupek: wynik. Szeroki pas: oczekiwana ± trzy typowe rozrzuty. Pomarańczowy słupek wypada poza pasem.', [arenaTable(s.v.stats)]),
  readouts: (s): Readout[] => {
    const a = arenaPairs(s.v.stats);
    return [
      { label: `boty w Arenie (z ${n(BOTS)})`, text: `${n(s.v.stats.arena)} (spodziewane ${n(EXP_ARENA)}, ${fmtFixed(arenaZ(s.v.stats.arena), 1)} typowego rozrzutu)`, value: s.v.stats.arena },
      { label: `pary sąsiadów, obaj w Arenie (z ${n(PAIRS)})`, text: `${n(a.both)} (spodziewane ok. ${n(Math.round(EXP_BOTH))}, typowy rozrzut ${fmtFixed(SD_BOTH, 1)})`, value: a.both, strong: bothOff(a.both) },
    ];
  },
  intro: 'Przełączaj trzy sposoby siania i patrz na oba słupki.',
};

export const traps: Trap[] = [
  {
    id: '4.8-t-okres',
    title: 'Długi okres, więc liczby są dobrze wymieszane',
    claim: '„Xorshift32 przechodzi przez ponad cztery miliardy stanów, więc każde ziarno da losowo wyglądający start.”',
    body: `Okres mówi, kiedy ciąg się powtórzy, a nie jak szybko zapomina ziarno. Ziarna 1–${n(BOTS)} to małe liczby, a pierwszy krok xorshift32 tylko kopiuje ich lampki kilka miejsc w górę. Dlatego pierwsze liczby botów leżą przy zerze: największa to ${fmtFixed(maxFraction(botStats(false, 0)), 4)} z przedziału od 0 do 1, a w Arenie zaczyna ${n(botStats(false, 0).arena)} z ${n(BOTS)} botów. Okres ${n(XS_PERIOD)} nic o tym nie mówi: pełny obieg stanów jest możliwy i z kiepskim startem. Pokaz po odrzuceniu ${n(D_FIVE)} liczb rozsiewa punkty, ale to dotyczy każdego bota osobno. Czy sąsiedzi są od siebie niezależni, to osobne pytanie (krok ${stepNo('sasiedzi')} lekcji i następna pułapka); do siania służy mieszanie ziarna z lekcji 4.11.`,
    watch: `Włącz „Odrzuć ${n(D_FIVE)} liczb” pod sceną i patrz, jak punkty rozchodzą się po przedziale.`,
    demo: demoPeriod,
    fix: { lessonId: '4.9', text: 'Co znaczy ogromny okres' },
  },
  {
    id: '4.8-t-sprawdzian',
    title: 'Jeden sprawdzian przestał krzyczeć, więc już wymieszane',
    claim: `„Po odrzuceniu jednej liczby w Arenie jest ${n(STATS_ONE.arena)} botów, prawie ${n(EXP_ARENA)}. Gotowe.”`,
    body: `Sprawdzian „ile botów w Arenie” patrzy na każdego bota osobno. O tym, czy boty są od siebie niezależne, mówi dopiero tabela par sąsiadów. Gdyby boty były niezależne, obaj sąsiedzi byliby w Arenie w ok. ${n(Math.round(EXP_BOTH))} parach z ${n(PAIRS)} (typowy rozrzut ${fmtFixed(SD_BOTH, 1)}). Po odrzuceniu ${n(D_ONE)} liczby jest ich ${n(arenaPairs(STATS_ONE).both)}, po ${n(D_FIVE)} — ${n(arenaPairs(STATS_FIVE).both)}, a przy ziarnie przez SplitMix — ${n(arenaPairs(STATS_SPLIT).both)}. Odsetek botów w Arenie mieści się przy wszystkich trzech sposobach w granicach trzech typowych rozrzutów od oczekiwanej (od ${n(Math.min(...ARENAS))} do ${n(Math.max(...ARENAS))} przy spodziewanych ${n(EXP_ARENA)}), więc nie rozróżnia ich.`,
    watch: 'Przełączaj trzy sposoby siania. Słupek „boty w Arenie” prawie się nie zmienia, a słupek par sąsiadów zmienia kolor na pomarańczowy, gdy wypada poza trzema typowymi rozrzutami od oczekiwanej.',
    demo: demoOneCheck,
    fix: { lessonId: '4.19', text: 'Wiele sprawdzianów naraz i test par kolejnych wyników' },
  },
];
