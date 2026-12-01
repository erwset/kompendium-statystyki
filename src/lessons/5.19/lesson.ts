/**
 * Lekcja 5.19 — Autokorelacja przestrzenna a liczebność: 1 000 punktów w dziesięciu grupkach czy 100 rozrzuconych.
 * Kroki: sąsiedzi są podobni → dwa zestawy (predykcja) → wiele nowych Aren → efektywna liczebność →
 * ile punktów w grupce ma sens → odpowiedź.
 */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtSigned, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE_MS, CLUSTERS, CLUSTER_LAYOUT, D, DISTANCES, N_CLUSTERED, N_SCATTER, PER_CLUSTER, RADIUS, RANGE_M, REPS_STEP, SCATTER_LAYOUT, SD_MS, STREAM_CLUSTERS,
  STREAM_FIELD, STREAM_RUNS, STREAM_SCATTER, W, clusterIccShown, clusterPoints, corr, estimateOf, fieldVariance, floorMean, histCounts, histHalf, makeField,
  meanCorr, pairCorrInCluster, pointSet, repeatCached, routeFromIcc, routeFromSpread, scatterPoints, spreadOf, stepNo, VAR_SHOWN, type Field, type PointSet,
} from './model';
import { DIGITS_MS, SET_COLOR, arenaScene, drawnCount, ms, type ArenaView, type Estimate, type Front, type ShownSet } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export const DEFAULT_SEED_519 = 17;
export const PREDICT_SETS = '5.19-p-zestawy';

export interface State {
  phase: number;
  field: Field;
  truth: number;                       // średnia odchylenia pola po całej podłodze
  cluster: PointSet | null;
  scatter: PointSet | null;
  errC: readonly number[];             // błędy z powtórzeń: grupki
  errS: readonly number[];             // błędy z powtórzeń: rozrzucone
  perCluster: number;
  radius: number;
}

// ───────────────────────────── liczby pokazywane w tekstach ─────────────────────────────

const r = (x: number, d: number): number => Number(x.toFixed(d));
export const MEAN_CORR_SHOWN = r(meanCorr(RANGE_M), 3);                 // średnia korelacja dwóch miejsc podłogi
const slownie = (n: number): string => ({ 5: 'pięciu', 10: 'dziesięciu' } as Record<number, string>)[n] ?? fmtInt(n);
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const plural = (n: number): string => (n === 1 ? 'punkt' : 'punktów');

export function iccFormula(radius: number): LiveFormula {
  const inCluster = r(pairCorrInCluster(RANGE_M, radius), 3), floor = MEAN_CORR_SHOWN, icc = (inCluster - floor) / (1 - floor);
  return {
    result: term('korelacja wewnątrz grupki', icc, fmtFixed(icc, 2), 'grupki'),
    expr: ['(', term('średnia korelacja dwóch punktów jednej grupki', inCluster, fmtFixed(inCluster, 3)), '−', term('średnia korelacja dwóch miejsc podłogi', floor, fmtFixed(floor, 3)), ')', '/',
      '(', '1', '−', term('średnia korelacja dwóch miejsc podłogi', floor, fmtFixed(floor, 3)), ')'],
    note: 'Jaka część zmienności pola przypada na różnice między grupkami (lekcja 5.8): im bardziej punkty jednej grupki są do siebie podobne ponad ogólne podobieństwo miejsc podłogi, tym wyższa.',
  };
}
export function deffFormula(perCluster: number, icc: number): LiveFormula {
  const x = routeFromIcc(CLUSTERS, perCluster, icc);
  return {
    result: term('efekt schematu', x.deff, fmtFixed(x.deff, 1), 'grupki'),
    expr: ['1', '+', '(', term('punktów w grupce', perCluster, fmtInt(perCluster)), '−', '1', ')', '×', term('korelacja wewnątrz grupki', icc, fmtFixed(icc, 2))],
  };
}
export function neffFormula(clusters: number, perCluster: number, icc: number): LiveFormula {
  const x = routeFromIcc(clusters, perCluster, icc);
  return {
    result: term('efektywna liczebność', x.neff, fmtFixed(x.neff, 1), 'grupki'),
    expr: [term('liczba punktów', x.n, fmtInt(x.n)), '/', term('efekt schematu', x.deffShown, fmtFixed(x.deffShown, 1))],
  };
}
function spreadFormula(label: string, spread: number, tag: string): LiveFormula {
  const x = routeFromSpread(spread);
  return {
    result: term(label, x.neff, fmtFixed(x.neff, 1), tag),
    expr: [term('zmienność pola', VAR_SHOWN, fmtFixed(VAR_SHOWN, 1)), '/', term('rozrzut błędu²', x.square, fmtFixed(x.square, 4), tag)],
  };
}
export function corrFormula(distance: number): LiveFormula {
  const v = corr(distance, RANGE_M);
  return {
    result: term(`korelacja w odległości ${fmtNum(distance)} m`, v, fmtFixed(v, 2), 'odleglosc'),
    expr: ['e do potęgi (−', term('odległość [m]', distance, fmtNum(distance)), '/', term('zasięg korelacji [m]', RANGE_M, fmtNum(RANGE_M)), ')'],
    note: 'e ≈ 2,718 to stała; na kalkulatorze klawisz exp.',
  };
}

// ───────────────────────────── stan i obraz ─────────────────────────────

const setup = (env: Env): State => {
  const field = makeField(env.rng(STREAM_FIELD), RANGE_M, SD_MS);
  return { phase: 0, field, truth: floorMean(field), cluster: null, scatter: null, errC: [], errS: [], perCluster: PER_CLUSTER, radius: RADIUS };
};

const sliderM = (env: Env): number => Math.min(200, Math.max(1, Math.round(Number(env.params.punktow ?? PER_CLUSTER))));
const sliderR = (env: Env): number => Math.min(3, Math.max(0.25, Number(env.params.promien ?? RADIUS)));
const defaultSets = (s: State, env: Env): State => ({
  ...s,
  cluster: pointSet(s.field, clusterPoints(CLUSTERS, PER_CLUSTER, RADIUS, env.rng(STREAM_CLUSTERS))),
  scatter: pointSet(s.field, scatterPoints(N_SCATTER, env.rng(STREAM_SCATTER))),
  perCluster: PER_CLUSTER, radius: RADIUS,
});

const CAPTIONS = [
  'Teren: wysokość to czas klatki w danym miejscu podłogi. Pagórki — klatki dłuższe, doliny — krótsze.',
  'Pomarańczowe kule: punkty w grupkach. Fioletowe: punkty rozrzucone. Płaszczyzny: prawdziwa średnia podłogi i oba oszacowania.',
  'Słupki: błędy oszacowań z wielu nowych Aren. Przerywana kreska — błąd zero.',
  'Te same powtórzenia: z rozrzutu błędu wychodzi efektywna liczebność.',
  `Wykres: efektywna liczebność przy różnej liczbie punktów w grupce (${fmtInt(CLUSTERS)} grupek). Kula — ustawienie suwaka.`,
  'Słupki: efektywna liczebność obu zestawów.',
];

export const CURVE_X = Array.from({ length: 100 }, (_, i) => 2 * i + 1);
const Y_MAX = [16, 20, 30, 40, 60, 80, 100, 150, 200, 300, 500, 1000, 2000, 5000];

function shown(s: State): ShownSet[] {
  const out: ShownSet[] = [];
  if (s.cluster) out.push({ id: 'grupki', set: s.cluster, color: SET_COLOR.grupki, size: 0.14, name: 'w grupkach' });
  if (s.scatter) out.push({ id: 'rozrzucone', set: s.scatter, color: SET_COLOR.rozrzucone, size: 0.3, name: 'rozrzuconych' });
  return out;
}
function estimates(s: State): Estimate[] {
  const out: Estimate[] = [];
  if (s.cluster) out.push({ text: `${fmtInt(s.cluster.pts.x.length)} w grupkach: ${ms(BASE_MS + estimateOf(s.cluster))}`, dev: estimateOf(s.cluster), color: 'orange', tag: 'grupki' });
  if (s.scatter) out.push({ text: `${fmtInt(s.scatter.pts.x.length)} rozrzuconych: ${ms(BASE_MS + estimateOf(s.scatter))}`, dev: estimateOf(s.scatter), color: 'accent', tag: 'rozrzucone' });
  return out;
}

function frontOf(s: State): Front | null {
  if (s.phase === 3 || s.phase === 4) {
    const a = spreadOf(s.errC), b = spreadOf(s.errS), half = histHalf(Math.max(a, b));
    return { kind: 'hist', panels: [
      { id: 'hg', counts: histCounts(s.errC, half).counts, half, color: 'orange', title: `grupki: rozrzut ${fmtFixed(a, 2)} ms`, tag: 'grupki' },
      { id: 'hr', counts: histCounts(s.errS, half).counts, half, color: 'accent', title: `rozrzucone: rozrzut ${fmtFixed(b, 2)} ms`, tag: 'rozrzucone' },
    ] };
  }
  if (s.phase === 5) {
    const icc = clusterIccShown(RANGE_M, s.radius), x = routeFromIcc(CLUSTERS, s.perCluster, icc);
    const ys = CURVE_X.map((m) => (CLUSTERS * m) / (1 + (m - 1) * icc)), top = Math.max(...ys, x.limit) * 1.15;
    return { kind: 'curve', c: {
      xs: CURVE_X, ys, xMax: 200, yMax: Y_MAX.find((v) => v >= top) ?? Y_MAX[Y_MAX.length - 1], at: { x: s.perCluster, y: x.neff }, limit: x.limit,
      limitText: `granica ${fmtFixed(x.limit, 1)}`, text: `${fmtInt(s.perCluster)} w grupce: ${fmtFixed(x.neff, 1)} niezależnych`, xTitle: 'punktów w grupce',
    } };
  }
  if (s.phase === 6) {
    const x = routeFromIcc(CLUSTERS, PER_CLUSTER, ICC);
    return { kind: 'bars', b: { yMax: N_SCATTER, text: 'efektywna liczebność', bars: [
      { id: 'bg', value: x.neff, text: `${fmtInt(N_CLUSTERED)} w grupkach: ${fmtFixed(x.neff, 1)}`, color: 'orange', tag: 'grupki' },
      { id: 'br', value: N_SCATTER, text: `${fmtInt(N_SCATTER)} rozrzuconych: ${fmtFixed(N_SCATTER, 1)}`, color: 'accent', tag: 'rozrzucone' },
    ] } };
  }
  return null;
}

const DISTANCE_TABLE: OverlaySpec = {
  kind: 'table', id: 'korelacje', title: 'Korelacja a odległość', columns: ['korelacja'], placement: 'corner-left',
  rows: DISTANCES.map((d) => ({ header: `${fmtNum(d)} m`, cells: [{ text: fmtFixed(corr(d, RANGE_M), 2), tag: 'odleglosc' }] })),
};

function viewIn(s: State): ArenaView {
  return {
    field: s.field, truth: s.phase >= 2 ? s.truth : null, sets: shown(s), estimates: s.phase >= 2 ? estimates(s) : [],
    front: frontOf(s), rings: s.phase === 1, overlays: s.phase === 1 ? [DISTANCE_TABLE] : undefined,
    caption: s.phase === 5 && s.cluster && drawnCount(s.cluster.pts.x.length) < s.cluster.pts.x.length
      ? `${CAPTIONS[4]} Narysowano ${fmtInt(drawnCount(s.cluster.pts.x.length))} z ${fmtInt(s.cluster.pts.x.length)} punktów.` : CAPTIONS[Math.max(0, s.phase - 1)],
  };
}
const view = (s: State): SceneSpec => arenaScene(viewIn(s));
const ICC = clusterIccShown(RANGE_M, RADIUS);

// ───────────────────────────── predykcja ─────────────────────────────

const predictSets: PredictTask = {
  kind: 'predykcja', id: PREDICT_SETS, title: 'czyje oszacowanie dokładniejsze',
  prompt: `Chcemy znać średni czas klatki na całej podłodze Areny. Mamy dwa zestawy pomiarów. Pierwszy: ${fmtInt(N_CLUSTERED)} punktów z pozycji graczy, którzy stali w ${slownie(CLUSTERS)} grupkach, po ${fmtInt(PER_CLUSTER)} punktów w promieniu ${fmtNum(RADIUS)} m. Drugi, od kolegi: ${fmtInt(N_SCATTER)} punktów z bota, rozrzuconych losowo po całej podłodze. **Czyje oszacowanie średniej podłogi będzie dokładniejsze?**`,
  input: { type: 'choice', options: [
    { id: 'grupki', text: `${fmtInt(N_CLUSTERED)} w grupkach: ${fmtInt(N_CLUSTERED / N_SCATTER)} razy więcej punktów` },
    { id: 'rozrzucone', text: `${fmtInt(N_SCATTER)} rozrzuconych` },
    { id: 'tak-samo', text: 'obie tak samo dokładne' },
  ] },
  hints: ['Zastanów się, ile różnych miejsc podłogi widzi każdy zestaw.', 'Punkty jednej grupki stoją blisko siebie, a bliskie miejsca mają podobny czas klatki (krok 1).', 'Każdą grupkę możesz potraktować jak jedno miejsce opisane sto razy; zestaw z grupek ma więc niewiele więcej niezależnych miejsc niż grupek. Rozrzucone punkty stoją daleko od siebie, więc prawie każdy daje nową informację.'],
  explanation: 'Dokładność zależy od liczby niezależnych miejsc, nie od liczby punktów. Punkty jednej grupki powtarzają tę samą informację.',
  revealAt: 'powtorzenia',   // rozrzuty istnieją dopiero po powtórzeniach (krok 3)
  reveal: (answer, state) => {
    const s = state as State, a = spreadOf(s.errC), b = spreadOf(s.errS), ratio = r(a, 2) / r(b, 2);
    const truthText = `rozrzut błędu: grupki ${fmtFixed(a, 2)} ms, rozrzucone ${fmtFixed(b, 2)} ms`;
    if (answer === 'rozrzucone') return { truthText, verdict: 'trafione', comment: `Rozrzucone mylą się ${krotnie(ratio)} mniej, choć jest ich ${krotnie(N_CLUSTERED / N_SCATTER, 0)} mniej. To typ zgodny z rachunkiem z kroku ${stepNo('liczebnosc')}, także gdyby w jednej Arenie los wypadł inaczej.` };
    if (answer === 'grupki') return { truthText, verdict: 'daleko', comment: `Więcej punktów kusi, ale punkty jednej grupki stoją na tym samym pagórku i mówią to samo. Błąd grupek wyszedł ${krotnie(ratio)} większy.` };
    return { truthText, verdict: 'daleko', comment: `Rozrzut błędu różni się ${krotnie(ratio)}, więc zestawy nie są tak samo dokładne.` };
  },
  samples: { correct: 'rozrzucone', wrong: 'grupki' },
};

// ───────────────────────────── kroki ─────────────────────────────

const signedMs = (x: number): string => `${fmtSigned(x, DIGITS_MS)} ms`;
const steps: Array<Step<State>> = [
  {
    id: 'sasiedzi', title: 'Sąsiedzi są podobni',
    what: `Podłoga Areny (${fmtInt(W)} × ${fmtInt(D)} m) to teren: wysokość w każdym miejscu to czas klatki tam. Średnio jest to ${fmtInt(BASE_MS)} ms, a [[odchylenie standardowe]] (standard deviation) pola wynosi ${fmtInt(SD_MS)} ms. Pagórki to miejsca z długimi klatkami, doliny — z krótkimi. Pole jest gładkie: w bliskich miejscach wartości są do siebie podobne. To [[autokorelacja przestrzenna]] (spatial autocorrelation).\n\nPodobieństwo mierzymy [[korelacja|korelacją]]: 1 znaczy „zawsze razem”, 0 — „niezależne”. Tu korelacja słabnie z odległością tak: **korelacja = e do potęgi (−odległość / zasięg korelacji)**. [[zasięg korelacji]] (correlation range) wynosi ${fmtNum(RANGE_M)} m, a e ≈ 2,718 to stała (na kalkulatorze klawisz exp). Dla odległości 1 m: e do potęgi (−1 / ${fmtNum(RANGE_M)}) = ${fmtFixed(corr(1, RANGE_M), 2)}.`,
    why: `Dlatego punkty stojące blisko siebie powtarzają tę samą informację. Przy ${fmtNum(DISTANCES[0])} m korelacja to ${fmtFixed(corr(DISTANCES[0], RANGE_M), 2)}, a przy ${fmtInt(DISTANCES[3])} m (trzy zasięgi) tylko ${fmtFixed(corr(DISTANCES[3], RANGE_M), 2)}: tak odległe miejsca są prawie niezależne. Zasięg korelacji mówi, jak daleko trzeba odejść, żeby dostać nową informację.`,
    formulas: () => [corrFormula(1)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'zestawy', title: 'Dwa zestawy', predict: predictSets,
    what: (s) => {
      const c = s.cluster!, q = s.scatter!, ec = estimateOf(c) - s.truth, es = estimateOf(q) - s.truth;
      const verdict = Math.abs(es) < Math.abs(ec) ? 'Tym razem rozrzucone są bliżej prawdy.' : 'Tym razem grupki trafiły bliżej prawdy. Jedna Arena niczego nie rozstrzyga: to może być traf, dlatego w następnym kroku sprawdzimy to na wielu.';
      return `Stawiamy oba zestawy na tym samym terenie. **Pomarańczowe**: ${fmtInt(N_CLUSTERED)} punktów w ${fmtInt(CLUSTERS)} grupkach (środek każdej grupki jest losowy, punkty leżą w kole o promieniu ${fmtNum(RADIUS)} m). **Fioletowe**: ${fmtInt(N_SCATTER)} punktów rozrzuconych losowo. Każdy zestaw daje [[oszacowanie]] (estimate) średniej podłogi: średnią swoich pomiarów. Przezroczysta płaszczyzna w kolorze tekstu to prawdziwa średnia podłogi (${ms(BASE_MS + s.truth)}); zna ją tylko generator.\n\nW tym losowaniu: grupki ${ms(BASE_MS + estimateOf(c))}, czyli błąd ${signedMs(ec)}; rozrzucone ${ms(BASE_MS + estimateOf(q))}, błąd ${signedMs(es)}. ${verdict}`;
    },
    why: 'Z jednego losowania nie wiadomo, czy różnica to reguła, czy przypadek. Żeby to rozstrzygnąć, powtórzymy cały pomiar na wielu nowych Arenach i porównamy rozrzut błędu.',
    apply: (s, env) => defaultSets({ ...s, phase: 2 }, env),
  },
  {
    id: 'powtorzenia', title: `${fmtInt(REPS_STEP)} nowych Aren`,
    what: (s) => {
      const a = spreadOf(s.errC), b = spreadOf(s.errS), ratio = r(a, 2) / r(b, 2);
      return `Powtarzamy całe doświadczenie na ${fmtInt(REPS_STEP)} nowych Arenach: w każdej nowe pole, nowe grupki i nowe rozrzucone punkty. Dla każdej Areny liczymy **błąd** = oszacowanie − prawdziwa średnia podłogi. Histogramy pokazują te błędy, a przerywana kreska to zero. **Rozrzut błędu** (odchylenie standardowe błędów, liczone przez liczbę powtórzeń) wyszedł: grupki ${fmtFixed(a, 2)} ms, rozrzucone ${fmtFixed(b, 2)} ms.\n\nRozrzucone punkty mylą się ${krotnie(ratio)} mniej, choć jest ich ${krotnie(N_CLUSTERED / N_SCATTER, 0)} mniej.`;
    },
    why: `${krotnie(N_CLUSTERED / N_SCATTER, 0)} więcej punktów nie dało dokładniejszego oszacowania, tylko wyraźnie gorsze: punkty jednej grupki stoją na tym samym pagórku i niosą tę samą informację. Ile informacji niosą naprawdę — w następnym kroku.`,
    formulas: (s) => {
      const a = r(spreadOf(s.errC), 2), b = r(spreadOf(s.errS), 2), ratio = a / b;
      return [{ result: term('ile razy rozrzut grupek jest większy', ratio, fmtFixed(ratio, 1), 'grupki'), expr: [term('rozrzut błędu, grupki', a, fmtFixed(a, 2), 'grupki'), '/', term('rozrzut błędu, rozrzucone', b, fmtFixed(b, 2), 'rozrzucone')] }];
    },
    apply: (s, env) => {
      const [errC, errS] = repeatCached(`${env.seed}|kroki`, [CLUSTER_LAYOUT, SCATTER_LAYOUT], RANGE_M, SD_MS, REPS_STEP, env.rng(STREAM_RUNS));
      return { ...s, phase: 3, errC, errS };
    },
    animate: { duration: 1.8, lead: 'Powtarzamy pomiar na nowych Arenach i zbieramy błędy.', frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : arenaScene(viewIn(next), ease(t))) },
  },
  {
    id: 'liczebnosc', title: 'Efektywna liczebność',
    what: (s) => {
      const c = routeFromSpread(spreadOf(s.errC)), q = routeFromSpread(spreadOf(s.errS)), m = routeFromIcc(CLUSTERS, PER_CLUSTER, ICC);
      return `Gdyby punkty były niezależne, byłoby: rozrzut błędu² = zmienność pola / liczba punktów. Odwracamy to: **efektywna liczebność = zmienność pola / rozrzut błędu²**. To liczba niezależnych pomiarów, które dałyby taki sam rozrzut ([[efektywna liczebność]], effective sample size). Zmienność pola wewnątrz podłogi wynosi średnio ${fmtFixed(VAR_SHOWN, 1)} ms² (odchylenie ${fmtFixed(Math.sqrt(fieldVariance(RANGE_M, SD_MS)), 2)} ms; mniej niż ${fmtInt(SD_MS)}² = ${fmtInt(SD_MS * SD_MS)} ms², bo część rozrzutu pola to różnica całej Areny od ${fmtInt(BASE_MS)} ms).\n\nGrupki: ${fmtFixed(c.shown, 2)} × ${fmtFixed(c.shown, 2)} = ${fmtFixed(c.square, 4)}, więc ${fmtFixed(VAR_SHOWN, 1)} / ${fmtFixed(c.square, 4)} = ${fmtFixed(c.neff, 1)}. Rozrzucone: ${fmtFixed(q.shown, 2)} × ${fmtFixed(q.shown, 2)} = ${fmtFixed(q.square, 4)}, więc ${fmtFixed(VAR_SHOWN, 1)} / ${fmtFixed(q.square, 4)} = ${fmtFixed(q.neff, 1)}.\n\nTym samym rachunkiem co w lekcji 5.8, gdzie grupą była sesja, a tu jest nią grupka punktów: [[korelacja wewnątrzgrupowa]] (intraclass correlation) wynosi ${fmtFixed(ICC, 2)}, [[efekt schematu]] (design effect) = 1 + ${fmtInt(PER_CLUSTER - 1)} × ${fmtFixed(ICC, 2)} = ${fmtFixed(m.deff, 1)}, a efektywna liczebność = ${fmtInt(N_CLUSTERED)} / ${fmtFixed(m.deffShown, 1)} = ${fmtFixed(m.neff, 1)}. Rachunek daje ${fmtFixed(m.neff, 1)}, a ${fmtInt(REPS_STEP)} powtórzeń ${fmtFixed(c.neff, 1)}. Powtórzeń jest ${fmtInt(REPS_STEP)}, więc rozrzut błędu liczony z nich sam trochę się waha i obie liczby nie muszą być równe. Rozrzuconym rachunek daje ${fmtInt(N_SCATTER)}: każdy punkt trafia w losowe miejsce podłogi, więc zestaw działa jak prosta próba losowa z lekcji 5.3.`;
    },
    why: () => `${fmtInt(N_CLUSTERED)} punktów w ${slownie(CLUSTERS)} grupkach to niewiele więcej niż ${fmtInt(CLUSTERS)} niezależnych miejsc: tyle informacji, co ${fmtFixed(routeFromIcc(CLUSTERS, PER_CLUSTER, ICC).neff, 0)} pomiarów rozstawionych daleko od siebie. Liczba punktów nie mówi nic o dokładności, dopóki nie wiemy, jak bardzo się powtarzają.`,
    formulas: (s) => [spreadFormula('efektywna liczebność, grupki', spreadOf(s.errC), 'grupki'), spreadFormula('efektywna liczebność, rozrzucone', spreadOf(s.errS), 'rozrzucone'),
      iccFormula(RADIUS), deffFormula(PER_CLUSTER, ICC), neffFormula(CLUSTERS, PER_CLUSTER, ICC)],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'ile-sensu', title: 'Ile punktów w grupce ma sens', controls: ['punktow', 'promien'],
    what: (s) => {
      const icc = clusterIccShown(RANGE_M, s.radius), m = s.perCluster, x = routeFromIcc(CLUSTERS, m, icc), ten = routeFromIcc(CLUSTERS, 10, icc), all = routeFromIcc(CLUSTERS, 200, icc);
      const cmp = s.radius < RANGE_M ? 'mniejszy niż' : s.radius > RANGE_M ? 'większy niż' : 'równy';
      return `Zostawiamy ${fmtInt(CLUSTERS)} grupek i zmieniamy je suwakami. Teraz: ${fmtInt(m)} ${plural(m)} w grupce, promień ${fmtFixed(s.radius, 2)} m — ${cmp} zasięg korelacji (${fmtNum(RANGE_M)} m). Korelacja wewnątrz grupki wynosi ${fmtFixed(icc, 2)}, więc efekt schematu = 1 + ${fmtInt(m - 1)} × ${fmtFixed(icc, 2)} = ${fmtFixed(x.deff, 1)}, a efektywna liczebność = ${fmtInt(x.n)} / ${fmtFixed(x.deffShown, 1)} = ${fmtFixed(x.neff, 1)}.\n\nWykres pokazuje, że efektywna liczebność rośnie coraz wolniej: przy 10 punktach w grupce efekt schematu to ${fmtFixed(ten.deffShown, 1)}, a efektywna liczebność ${fmtInt(ten.n)} / ${fmtFixed(ten.deffShown, 1)} = ${fmtFixed(ten.neff, 1)}; przy 200 — ${fmtInt(all.n)} / ${fmtFixed(all.deffShown, 1)} = ${fmtFixed(all.neff, 1)}. Zbliża się do granicy: **liczba grupek / korelacja wewnątrz grupki** = ${fmtInt(CLUSTERS)} / ${fmtFixed(icc, 2)} = ${fmtFixed(x.limit, 1)}. Większy promień zmniejsza korelację wewnątrz grupki, bo punkty dzieli większa odległość; wtedy granica rośnie.`;
    },
    why: 'Dokładność kupują nowe miejsca, nie nowe punkty w starych miejscach. Po kilku punktach w grupce kolejne tylko powtarzają to samo; więcej daje rozsunięcie punktów albo więcej grupek.',
    formulas: (s) => { const icc = clusterIccShown(RANGE_M, s.radius), x = routeFromIcc(CLUSTERS, s.perCluster, icc);
      return [iccFormula(s.radius), deffFormula(s.perCluster, icc), neffFormula(CLUSTERS, s.perCluster, icc),
        { result: term('granica efektywnej liczebności', x.limit, fmtFixed(x.limit, 1), 'granica'), expr: [term('liczba grupek', CLUSTERS, fmtInt(CLUSTERS)), '/', term('korelacja wewnątrz grupki', icc, fmtFixed(icc, 2))] }]; },
    apply: (s, env) => {
      const m = sliderM(env), rad = sliderR(env);
      return { ...s, phase: 5, cluster: pointSet(s.field, clusterPoints(CLUSTERS, m, rad, env.rng(STREAM_CLUSTERS))), scatter: null, perCluster: m, radius: rad };
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => {
      const x = routeFromIcc(CLUSTERS, PER_CLUSTER, ICC);
      return `Dokładniejszy jest kolega: ${fmtInt(N_SCATTER)} rozrzuconych pomiarów to ok. ${fmtInt(N_SCATTER)} niezależnych, a ${fmtInt(N_CLUSTERED)} punktów w ${slownie(CLUSTERS)} grupkach — ${fmtFixed(x.neff, 1)}.\n\nJeśli możemy wybierać, bot losuje każdy punkt osobno po całej podłodze (albo rozkłada je równo, jak w lekcji 5.17), a nie w skupiskach: liczy się, ile różnych miejsc odwiedzi, a nie ile pomiarów zrobi w jednym. Punkty jednej grupki stoją dużo bliżej siebie niż zasięg korelacji (tu ${fmtNum(RANGE_M)} m), więc powtarzają tę samą informację. Jeśli mamy dane z pozycji graczy, błąd liczymy tak, jakby jednostką była grupka (lekcje 5.8 i 6.9): grupek jest ${fmtInt(CLUSTERS)}, a nie ${fmtInt(N_CLUSTERED)} punktów.`;
    },
    why: 'To decyzja i reguła na przyszłość: przed zbieraniem danych — rozstawiać punkty szeroko; po zebraniu gęstych danych — liczyć błąd na grupkach, a nie na punktach.',
    formulas: () => [neffFormula(CLUSTERS, PER_CLUSTER, ICC)],
    apply: (s, env) => defaultSets({ ...s, phase: 6 }, env),
  },
];

const lesson: Lesson<State> = {
  id: '5.19', title: `${fmtInt(N_CLUSTERED)} punktów w ${slownie(CLUSTERS)} grupkach czy ${fmtInt(N_SCATTER)} rozrzuconych?`, part: 5, level: 'pogłębienie', requires: ['5.8'], defaultSeed: DEFAULT_SEED_519,
  question: `Chcemy znać średni czas klatki na podłodze Areny. Mamy ${fmtInt(N_CLUSTERED)} pomiarów z pozycji graczy, ale gracze stali w ${fmtInt(CLUSTERS)} grupkach (przy ekranach, przy wejściu): po ${fmtInt(PER_CLUSTER)} pomiarów w promieniu ${fmtNum(RADIUS)} m. Kolega ma tylko ${fmtInt(N_SCATTER)} pomiarów z bota, rozrzuconych losowo po całej podłodze. Czyje oszacowanie jest dokładniejsze — i ile „niezależnych informacji” jest w gęstej chmurze ${fmtInt(N_CLUSTERED)} punktów?`,
  params: [
    { id: 'punktow', label: 'Punktów w grupce', kind: 'slider', default: PER_CLUSTER, min: 1, max: 200, step: 1, format: (v) => fmtInt(v) },
    { id: 'promien', label: 'Promień grupki', kind: 'slider', default: RADIUS, min: 0.25, max: 3, step: 0.25, format: (v) => `${fmtFixed(v, 2)} m` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
