import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import {
  CLUSTERS, CLUSTER_LAYOUT, N_CLUSTERED, PER_CLUSTER, RADIUS, RANGE_M, REPS_STEP, REPS_ZONES, SCATTER_LAYOUT, SD_MS, STREAM_RUNS, STREAM_TRAP,
  fieldVariance, histCounts, histHalf, naiveSpread, repeatCached, shareWithin, spreadOf, spreadTheory, type Layout,
} from './model';
import { DIGITS_MS, flatHist } from './scene';

const r2 = (x: number): number => Number(x.toFixed(2));
const ms2 = (x: number): string => `${fmtFixed(x, DIGITS_MS)} ms`;

// ───────────────────────────── pułapka 1: gęsta chmura ─────────────────────────────

const NAIVE = naiveSpread(RANGE_M, SD_MS, N_CLUSTERED);
const TRUE_SPREAD = spreadTheory(CLUSTER_LAYOUT, RANGE_M, SD_MS);
const FIELD_SD = Number(Math.sqrt(fieldVariance(RANGE_M, SD_MS)).toFixed(2));   // jak w kroku 4: dwa miejsca
/** Szansa, że błąd mieści się w pasie ±2 błędy naiwne, gdy prawdziwy rozrzut jest taki jak ze wzoru (rozkład dzwonowy). */
const bandShare = (naive: number, truth: number): number => 1 - 2 * normalSf((2 * naive) / truth);

const naiveDemo: Demo<{ errors: readonly number[] }> = {
  params: [{ id: 'prawdziwy', label: 'Pokaż błąd prawdziwy zamiast naiwnego', kind: 'toggle', default: false }],
  init: (env) => ({ errors: repeatCached(`${env.seed}|kroki`, [CLUSTER_LAYOUT, SCATTER_LAYOUT], RANGE_M, SD_MS, REPS_STEP, env.rng(STREAM_RUNS))[0] }),
  view: (s, env) => {
    const spread = spreadOf(s.errors), half = histHalf(spread), real = env.params.prawdziwy === true, e = real ? r2(spread) : r2(NAIVE);
    return flatHist(histCounts(s.errors, half).counts, half, 'orange',
      [{ half: 2 * e, color: 'accent', text: `pas ±2 × ${fmtFixed(e, 2)} ms (błąd ${real ? 'prawdziwy' : 'naiwny'})`, tag: 'pas' }],
      'błąd oszacowania [ms]', `Słupki: błędy ${fmtInt(s.errors.length)} powtórzeń dla ${fmtInt(N_CLUSTERED)} punktów w ${fmtInt(CLUSTERS)} grupkach. Pas to oszacowanie ± 2 błędy.`);
  },
  readouts: (s, env) => {
    const spread = spreadOf(s.errors), real = env.params.prawdziwy === true, e = real ? r2(spread) : r2(NAIVE), share = shareWithin(s.errors, 2 * e);
    return [
      { label: 'błąd naiwny (odchylenie pola / √liczba punktów)', text: ms2(r2(NAIVE)), value: r2(NAIVE) },
      { label: `rozrzut błędu w tych ${fmtInt(s.errors.length)} powtórzeniach`, text: ms2(r2(spread)), value: r2(spread) },
      { label: 'powtórzenia, w których prawda leży w pasie', text: fmtPct(share, 0), value: share, tag: 'pas', strong: true },
    ];
  },
  intro: 'Przełącznik zmienia tylko szerokość pasa: z błędu naiwnego na prawdziwy.',
};

// ───────────────────────────── pułapka 2: dwie strefy ─────────────────────────────

const PER_ZONE = 500, DIFF_SEEN = 1.5;
const ZONE_CLUSTERS = PER_ZONE / PER_CLUSTER;
const zoneLayout = (clustered: boolean): Layout => (clustered ? { kind: 'grupki', clusters: ZONE_CLUSTERS, perCluster: PER_CLUSTER, radius: RADIUS } : { kind: 'rozrzucone', clusters: 1, perCluster: PER_ZONE, radius: RADIUS });
const NAIVE_DIFF = Math.sqrt(2) * naiveSpread(RANGE_M, SD_MS, PER_ZONE);
const TRUE_DIFF = Math.sqrt(2) * spreadTheory(zoneLayout(true), RANGE_M, SD_MS);
const OUTSIDE = 1 - bandShare(NAIVE_DIFF, TRUE_DIFF);

const zonesDemo: Demo<{ diffs: readonly number[]; clustered: boolean }> = {
  params: [{ id: 'grupki', label: 'Pomiary w grupkach (wyłączone: rozrzucone)', kind: 'toggle', default: true }],
  init: (env) => {
    const clustered = env.params.grupki !== false, l = zoneLayout(clustered);
    const [a, b] = repeatCached(`${env.seed}|strefy|${clustered ? 'g' : 'r'}`, [l, l], RANGE_M, SD_MS, REPS_ZONES, env.rng(STREAM_TRAP + (clustered ? 0 : 1)));
    return { diffs: a.map((x, i) => x - b[i]), clustered };
  },
  view: (s) => {
    const spread = spreadOf(s.diffs), half = histHalf(spread), e = r2(NAIVE_DIFF);
    return flatHist(histCounts(s.diffs, half).counts, half, 'orange',
      [{ half: 2 * e, color: 'accent', text: `pas ±2 × ${fmtFixed(e, 2)} ms (błąd naiwny różnicy)`, tag: 'pas' }],
      'różnica średnich: przy ekranach − przy wejściu [ms]', `Słupki: różnice dwóch oszacowań z tej samej podłogi w ${fmtInt(s.diffs.length)} powtórzeniach. Prawdziwa różnica to zero.`);
  },
  readouts: (s) => {
    const spread = spreadOf(s.diffs), e = r2(NAIVE_DIFF), out = 1 - shareWithin(s.diffs, 2 * e);
    return [
      { label: 'prawdziwa różnica stref', text: ms2(0), value: 0 },
      { label: 'błąd naiwny różnicy', text: ms2(e), value: e },
      { label: 'typowy rozrzut różnicy (z powtórzeń)', text: ms2(r2(spread)), value: r2(spread) },
      { label: 'powtórzenia z różnicą ponad 2 błędy naiwne', text: fmtPct(out, 0), value: out, tag: 'pas', strong: true },
    ];
  },
  intro: 'Wyłącz „Pomiary w grupkach”, żeby zobaczyć, jak byłoby przy punktach rozrzuconych.',
};

export const traps: Trap[] = [
  {
    id: 'gesta-chmura', title: 'Gęsta chmura to dużo informacji',
    claim: `„Mam ${fmtInt(N_CLUSTERED)} punktów z mapy pozycji, więc błąd standardowy to ${fmtFixed(FIELD_SD, 2)} / √${fmtInt(N_CLUSTERED)} = ${fmtFixed(NAIVE, 2)} ms”`,
    body: `Wzór odchylenie pola / √liczba punktów zakłada punkty niezależne. Tu punkty stoją w ${fmtInt(CLUSTERS)} grupkach, więc niezależnych jest ok. ${fmtNum(Math.round((fieldVariance(RANGE_M, SD_MS)) / (TRUE_SPREAD * TRUE_SPREAD)))}, a prawdziwy typowy rozrzut błędu wynosi ok. ${ms2(TRUE_SPREAD)}, czyli ${TRUE_SPREAD / NAIVE < Math.round(TRUE_SPREAD / NAIVE) ? 'prawie' : 'ponad'} ${fmtInt(Math.round(TRUE_SPREAD / NAIVE))} razy więcej niż ${ms2(NAIVE)}. Pas „oszacowanie ± 2 błędy” z błędem naiwnym obejmuje prawdę w ok. ${fmtPct(bandShare(NAIVE, TRUE_SPREAD), 0)} powtórzeń zamiast w ok. 95%. To ten sam błąd, co w lekcji 5.8 przy próbkach jednej sesji: policz błąd na grupkach, nie na punktach. Pełna metoda: bootstrap na grupkach, lekcja 6.9.`,
    watch: 'Przełącz na błąd prawdziwy: pas robi się wielokrotnie szerszy, a odsetek powtórzeń, w których prawda leży w pasie, rośnie do prawie wszystkich.',
    demo: naiveDemo,
    fix: { lessonId: '5.8', text: 'efektywna liczebność i błąd liczony na grupach' },
  },
  {
    id: 'dwie-strefy', title: 'Porównanie stref jak niezależnych punktów',
    claim: `„W strefie przy ekranach ${fmtInt(PER_ZONE)} pomiarów, w strefie przy wejściu też ${fmtInt(PER_ZONE)}. Różnica średnich to ${fmtFixed(DIFF_SEEN, 1)} ms, a błąd naiwny tylko ${fmtFixed(r2(NAIVE_DIFF), 2)} ms, więc różnica jest pewna”`,
    body: `Błąd naiwny różnicy = √(2 × ${fmtFixed(fieldVariance(RANGE_M, SD_MS), 1)} / ${fmtInt(PER_ZONE)}) = ${fmtFixed(NAIVE_DIFF, 2)} ms liczy punkty jako niezależne. Gdy pomiary w każdej strefie stoją w ${fmtInt(ZONE_CLUSTERS)} grupkach, prawdziwy typowy rozrzut różnicy to ok. ${fmtFixed(TRUE_DIFF, 2)} ms. W pokazie obie strefy to ta sama podłoga, więc prawdziwa różnica wynosi zero, a mimo to różnica ponad 2 błędy naiwne wychodzi w ok. ${fmtPct(OUTSIDE, 0)} powtórzeń zamiast w ok. 5%. Niezależność to najczęściej łamane założenie testów (lekcja 7.11); skupiska pomiarów omawia lekcja 12.7.`,
    watch: 'Wyłącz „Pomiary w grupkach”: odsetek powtórzeń z różnicą ponad 2 błędy naiwne spada do ok. 5%.',
    demo: zonesDemo,
    fix: { lessonId: '7.11', text: 'niezależność jako założenie' },
  },
];
