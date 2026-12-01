/**
 * Lekcja 6.12 — pułapki (sceny płaskie):
 *   1. „mocne przekonanie jest bezpieczniejsze” — średnia przekonania zaktualizowanego w funkcji liczby sesji
 *      przy 8% w danych, dla trzech przekonań: mocne długo ukrywa prawdę;
 *   2. „Bayes daje szansę bez założeń” — te same 4 / 50, wirtualne sesje 2 → 1 000, szansa > 5% spada.
 */
import { fmtCount, fmtCountCase, fmtInt, fmtPct } from '../../engine/format';
import { linearScale, logScale } from '../../engine/scales';
import type { ActorSpec, Demo, LabelItem, LineSeries, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { DATA_RATE, K, MEAN_GOAL, N, OLD, PRIORS, PRIOR_IDS, PRIOR_NAME, STRONG_V, WEAK_V, priorOf, roundTo, sessionsToMean, summarize, type PriorId } from './model';
import { CAM_SMALL, SINGLE, SMALL_HEAD, X0, X1, betaText, ch3, chartActors, legendLabels, pct2, scaleFor, sesji } from './scene';

// ───────────────────────────── 1. mocne przekonanie ukrywa prawdę ─────────────────────────────

const T1_N = [50, 100, 200, 500, 800, 1000, 2000];
const T1_DOM: [number, number] = [T1_N[0], T1_N[T1_N.length - 1]];
const T1_Y: [number, number] = [0.04, 0.1];
const nX = logScale(T1_DOM, [X0 + 1.6, X1 - 0.4]);
const mY = linearScale(T1_Y, [SINGLE.y0, SINGLE.y0 + SINGLE.h]);
const COLORS: Record<PriorId, 'blue' | 'neutral' | 'orange'> = { plaskie: 'blue', slabe: 'neutral', mocne: 'orange' };
/** Średnia po przy awariach = 8% sesji (bez zaokrąglania do całej awarii — linia ciągła). */
/** Liczba sesji, przy której pułapka 1 pokazuje, ile zaniża mocne przekonanie. */
const T1_UNDER = 200;
const meanAt = (id: PriorId, n: number): number => (PRIORS[id].a + DATA_RATE * n) / (PRIORS[id].a + PRIORS[id].b + n);
const N_GOAL = sessionsToMean(PRIORS.mocne);

interface T1State {
  n: number;
}

const T1_LINES: LineSeries[] = PRIOR_IDS.map((id) => ({
  key: id,
  points: Array.from({ length: 120 }, (_, i) => {
    const n = T1_DOM[0] * (T1_DOM[1] / T1_DOM[0]) ** (i / 119);
    return [nX(n), mY(meanAt(id, n)), 0.1] as Vec3;
  }),
  color: COLORS[id],
  width: id === 'mocne' ? 3 : 2,
  dashed: id === 'slabe',
  tags: [id],
}));

function t1View(s: T1State): SceneSpec {
  const xs = [nX(T1_DOM[0]), nX(T1_DOM[1])];
  const hline = (key: string, v: number): LineSeries => ({ key, points: [[xs[0], mY(v), 0.05], [xs[1], mY(v), 0.05]], color: 'ink', width: 1.2, dashed: true, opacity: 0.7, tags: [key] });
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [-10.6, SMALL_HEAD, 0], text: `średnia przekonania zaktualizowanego, gdy w danych jest ${fmtPct(DATA_RATE)} awarii`, style: 'title', anchor: 'left', keepLit: true },
    ...PRIOR_IDS.map((id): LabelItem => ({ key: id, pos: [xs[0] - 0.2, mY(meanAt(id, T1_DOM[0])), 0.3], text: PRIOR_NAME[id], anchor: 'right', color: COLORS[id], tags: [id] })),
    { key: 'dane', pos: [xs[1] - 0.1, mY(DATA_RATE) + 0.45, 0.3], text: `${fmtPct(DATA_RATE)}: odsetek w danych`, style: 'muted', anchor: 'right', tags: ['dane'] },
    { key: 'stary', pos: [xs[1] - 0.1, mY(OLD) - 0.45, 0.3], text: `${fmtPct(OLD)}: stary build`, style: 'muted', anchor: 'right', tags: ['stary'] },
  ];
  const ticks = T1_N.filter((n) => n !== 800).map((n) => ({ t: (nX(n) - xs[0]) / (xs[1] - xs[0]), label: fmtInt(n) }));
  const yTicks = [0.04, 0.06, 0.08, 0.1].map((v) => ({ t: (v - T1_Y[0]) / (T1_Y[1] - T1_Y[0]), label: fmtPct(v) }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-n', from: [xs[0], SINGLE.y0, 0], to: [xs[1], SINGLE.y0, 0], ticks, title: 'liczba sesji (skala logarytmiczna)' },
    { kind: 'axis', id: 'os-srednia', from: [xs[1], SINGLE.y0, 0], to: [xs[1], SINGLE.y0 + SINGLE.h, 0], ticks: yTicks, title: 'średnia po', tickDir: [1, 0, 0] },
    {
      kind: 'lines',
      id: 'linie',
      series: [...T1_LINES, hline('dane', DATA_RATE), hline('stary', OLD), { key: 'teraz', points: [[nX(s.n), SINGLE.y0, 0.2], [nX(s.n), SINGLE.y0 + SINGLE.h, 0.2]], color: 'accent', width: 2.5, tags: ['teraz'] }],
    },
    {
      kind: 'blocks',
      id: 'kropki',
      shape: 'sphere',
      items: PRIOR_IDS.map((id) => ({ key: id, pos: [nX(s.n), mY(meanAt(id, s.n)), 0.3] as Vec3, size: 0.32, color: COLORS[id], tags: [id], info: `${PRIOR_NAME[id]}: ${pct2(meanAt(id, s.n))} przy ${fmtCountCase(s.n, 'sesji', 'sesjach')}` })),
    },
    { kind: 'labels', id: 'etykiety', items: labels },
  ];
  return {
    camera: CAM_SMALL,
    actors,
    caption: `Linie: niebieska ciągła — płaskie, szara przerywana — słabe, gruba pomarańczowa — mocne przekonanie wstępne. Pionowa kreska: ${sesji(s.n)}.`,
  };
}

const t1Demo: Demo<T1State> = {
  params: [{ id: 'n', label: `Liczba sesji (awarie = ${fmtPct(DATA_RATE)} sesji)`, kind: 'slider', default: T1_N[0], min: T1_DOM[0], max: T1_DOM[1], values: T1_N, scale: 'log', format: (v) => fmtInt(v) }],
  intro: `Prawdziwy odsetek nowego buildu to ${fmtPct(DATA_RATE)}. Przesuwaj liczbę sesji i patrz, jak szybko każde przekonanie dochodzi do prawdy.`,
  init: (env) => ({ n: typeof env.params.n === 'number' && T1_N.includes(env.params.n) ? env.params.n : T1_N[0] }),
  view: t1View,
  readouts: (s): Readout[] =>
    PRIOR_IDS.map((id) => ({ label: `średnia po (${PRIOR_NAME[id]})`, text: pct2(meanAt(id, s.n)), value: roundTo(meanAt(id, s.n), 4), tag: id, strong: id === 'mocne' })),
};

// ───────────────────────────── 2. wynik zależy od założeń ─────────────────────────────

const T2_V = [2, 5, 10, 20, 50, 100, 200, 400, 1000];

interface T2State {
  v: number;
}

const t2Sum = (v: number) => summarize(priorOf(OLD, v), K, N);

function t2View(s: T2State): SceneSpec {
  const r = t2Sum(s.v);
  const c = chartActors({
    id: 'g',
    y0: SINGLE.y0,
    h: SINGLE.h,
    yMax: scaleFor(r.post, r.prior),
    prior: r.prior,
    post: r.post,
    fill: true,
    chanceText: `szansa > ${fmtPct(OLD)}: ${ch3(r.chance)}`,
    xLabels: true,
    yTitle: 'gęstość',
    under: true,
  });
  return {
    camera: CAM_SMALL,
    actors: [
      ...c.actors,
      {
        kind: 'labels',
        id: 'etykiety',
        items: [
          { key: 'tytul', pos: [-10.6, SMALL_HEAD, 0], text: `dane ${fmtInt(K)} / ${fmtInt(N)}; przekonanie wstępne ${betaText(r.prior)} → ${betaText(r.post)}`, style: 'title', anchor: 'left', keepLit: true },
          ...legendLabels(true, true),
          ...c.labels,
        ],
      },
    ],
    caption: `Te same dane, inne przekonanie wstępne: ${fmtCount(s.v, 'wirtualna sesja', 'wirtualne sesje', 'wirtualnych sesji')} ze średnią ${fmtPct(OLD)}. Wypełnione pole pod pomarańczową krzywą: szansa, że odsetek > ${fmtPct(OLD)}.`,
  };
}

const t2Demo: Demo<T2State> = {
  params: [{ id: 'v', label: `Wirtualne sesje (średnia ${fmtPct(OLD)})`, kind: 'slider', default: T2_V[0], min: T2_V[0], max: T2_V[T2_V.length - 1], values: T2_V, scale: 'log', format: (v) => fmtInt(v) }],
  intro: `Dane się nie zmieniają: ${fmtInt(K)} awarie na ${sesji(N)}. Zmienia się tylko to, ile wiedzy o starym buildzie wpuszczamy do rachunku.`,
  init: (env) => ({ v: typeof env.params.v === 'number' && T2_V.includes(env.params.v) ? env.params.v : T2_V[0] }),
  view: t2View,
  readouts: (s): Readout[] => {
    const r = t2Sum(s.v);
    return [
      { label: `szansa, że odsetek > ${fmtPct(OLD)}`, text: ch3(r.chance), value: roundTo(r.chance, 3), tag: 'pole', strong: true },
      { label: 'średnia przekonania zaktualizowanego', text: pct2(r.mean), value: roundTo(r.mean, 4), tag: 'zaktualizowane' },
      { label: `dla porównania: płaskie ${betaText(PRIORS.plaskie)}`, text: ch3(summarize(PRIORS.plaskie, K, N).chance) },
    ];
  },
};

const C = (id: PriorId): string => ch3(summarize(PRIORS[id], K, N).chance);
const T2_FROM = t2Sum(T2_V[0]).chance;
const T2_TO = t2Sum(T2_V[T2_V.length - 1]).chance;

export const traps: Trap[] = [
  {
    id: 'mocne-bezpieczniejsze',
    title: 'Mocne przekonanie jest bezpieczniejsze',
    claim: `„Stary build miał ${fmtPct(OLD)} przez miesiące. Ta wiedza chroni nas przed szumem w nowych danych, więc im mocniejsze przekonanie wstępne, tym bezpieczniej.”`,
    body: `Mocne przekonanie chroni przed szumem, ale chroni też przed prawdą. Gdy nowy build naprawdę ma ${fmtPct(DATA_RATE)} awarii, przekonanie warte ${fmtInt(STRONG_V)} wirtualnych sesji długo to ukrywa: średnia przekonania zaktualizowanego osiąga ${fmtPct(MEAN_GOAL)} dopiero przy ${fmtCountCase(N_GOAL, 'sesji', 'sesjach')}. Przez ten czas raport zaniża odsetek: przy ${fmtCountCase(T1_UNDER, 'sesji', 'sesjach')} mocne przekonanie podaje średnio ${fmtPct(meanAt('mocne', T1_UNDER), 1)}, choć dane mówią ${fmtPct(DATA_RATE)}. Mocne przekonanie jest uczciwe tylko wtedy, gdy nowy build naprawdę przypomina stary — a nowy kod to właśnie powód, żeby w to wątpić. Wtedy lepsze jest słabe przekonanie (np. ${fmtInt(WEAK_V)} wirtualnych sesji).`,
    watch: `Przesuwaj liczbę sesji od ${fmtInt(T1_DOM[0])} do ${fmtInt(T1_DOM[1])}. Porównaj, przy jakiej liczbie sesji każda linia zbliża się do ${fmtPct(DATA_RATE)}: płaska prawie od razu, gruba pomarańczowa pełznie.`,
    demo: t1Demo,
    fix: { lessonId: '11.17', text: 'Jak pisać wniosek: jawne założenia' },
  },
  {
    id: 'bez-zalozen',
    title: 'Bayes daje szansę bez założeń',
    claim: `„Wyszło ${fmtPct(summarize(PRIORS.plaskie, K, N).chance)}, że nowy build jest gorszy. To fakt z danych.”`,
    body: `Te same ${fmtInt(K)} awarie na ${sesji(N)} dają ${C('plaskie')}, ${C('slabe')} albo ${C('mocne')} — zależnie od przekonania wstępnego (płaskie, słabe, mocne). Nawet płaskie przekonanie jest wyborem: zakłada, że odsetek ${fmtPct(0.5)} był przed danymi tak samo możliwy jak ${fmtPct(OLD)}. Szansa z podejścia bayesowskiego to zawsze „szansa przy tym przekonaniu wstępnym”. Podawaj ją razem z przekonaniem i sprawdź, jak bardzo się zmienia przy innym rozsądnym wyborze.`,
    watch: `Przesuwaj wirtualne sesje od ${fmtInt(T2_V[0])} do ${fmtInt(T2_V[T2_V.length - 1])} i patrz na odczyt „szansa > ${fmtPct(OLD)}”: spada od ${ch3(T2_FROM)} do ${ch3(T2_TO)}, choć dane stoją w miejscu.`,
    demo: t2Demo,
    fix: { lessonId: '7.13', text: 'Alternatywy bayesowskie dla testów' },
  },
];

/** Do testów. */
export const _test = { meanAt, N_GOAL, T2_FROM, T2_TO, t2Sum };
