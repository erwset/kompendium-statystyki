/**
 * Pułapki 9.3: (1) pas ufności prostej mylony z przedziałem dla następnej sesji,
 * (2) bootstrap po próbkach zamiast po sesjach zaniża niepewność nachylenia.
 */
import { makeEnv } from '../../engine/env';
import { fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { simpleRegression } from '../../stats/models';
import {
  DEFAULT_SEED_93, LEVEL, N, SAMPLES_PER, SHOWN, STREAM_TRAP, TARAS_SIM, X, X_PLAN,
  bandAt, bandShares, bootSummary, round, drawClustered, drawSessions, summarize, type BootSummary, type FitSummary,
} from './model';
import { ciText, domainOf, f2, f3, sceneOf } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

export const TRAP1_RUNS = 2000, TRAP1_BIG = 200;
interface Trap1State { n: number; x: number[]; y: number[]; fit: FitSummary; inMean: number; inPred: number }

export function trap1State(seed: number, n: number): Trap1State {
  const r = makeEnv(seed, {}).rng(STREAM_TRAP);
  const d = drawSessions({ ...TARAS_SIM, n }, r.fork(1)), sh = bandShares(n, TRAP1_RUNS, r.fork(2));
  return { n, x: d.x, y: d.y, fit: summarize(d.x, d.y), inMean: sh.inMean, inPred: sh.inPred };
}
const cache1 = new Map<string, Trap1State>();
function trap1Cached(seed: number, n: number): Trap1State {
  const k = `${seed}/${n}`;
  if (!cache1.has(k)) cache1.set(k, trap1State(seed, n));
  return cache1.get(k)!;
}
const T1_SMALL = trap1Cached(DEFAULT_SEED_93, N), T1_BIG = trap1Cached(DEFAULT_SEED_93, TRAP1_BIG);
const XD1: [number, number] = [1, 11];

const trap1Demo: Demo<Trap1State> = {
  params: [{ id: 'n', label: 'Liczba sesji', kind: 'slider', default: N, min: N, max: TRAP1_BIG, step: 1, values: [N, 50, TRAP1_BIG], format: (v) => fmtInt(v) }],
  init: (env) => trap1Cached(env.seed, Number(env.params.n)),
  view: (s) => {
    const p = bandAt(s.fit, X_PLAN);
    const yd = domainOf([...s.y, bandAt(s.fit, XD1[0]).predLower, bandAt(s.fit, XD1[1]).predUpper, p.predUpper]);
    return sceneOf({
      x: s.x, y: s.y, xd: XD1, yd, ball: s.n > 60 ? 0.2 : 0.3, fit: { a: s.fit.a, b: s.fit.b },
      band: { at: (x) => bandAt(s.fit, x), from: XD1[0], to: XD1[1], conf: 1, pred: 1 },
      marker: {
        x0: X_PLAN, yHat: p.mean, mean: [p.meanLower, p.meanUpper], pred: [p.predLower, p.predUpper],
        meanText: `średnio ± ${f2(p.meanHalf)} ms`, predText: `jedna sesja ± ${f2(p.predHalf)} ms`, meanOpacity: 1, predOpacity: 1,
      },
      caption: `Nowe sesje z przepisu Tarasu: ${fmtInt(s.n)}. Pas wypełniony: pas ufności prostej; przerywany obrys: przedział predykcji.`,
    });
  },
  readouts: (s) => {
    const p = bandAt(s.fit, X_PLAN);
    return [
      { label: `pas ufności przy ${fmtInt(X_PLAN * 100)} obiektach`, text: `± ${f2(p.meanHalf)} ms`, tag: 'pas-ufnosci' },
      { label: 'przedział predykcji', text: `± ${f2(p.predHalf)} ms`, tag: 'pas-predykcji' },
      { label: `nowe sesje w pasie ufności (z ${fmtInt(TRAP1_RUNS)} losowań)`, text: fmtPct(s.inMean), value: s.inMean, strong: true },
      { label: 'nowe sesje w przedziale predykcji', text: fmtPct(s.inPred), value: s.inPred },
    ];
  },
  intro: 'Przesuń liczbę sesji do końca w prawo.',
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

const BOOT2 = 2000, BUNDLE2 = 100;
interface Trap2State { xs: number[]; ys: number[]; fit: { a: number; b: number }; bySession: BootSummary; bySample: BootSummary; meansCI: [number, number]; samples: boolean }

const width = (ci: readonly [number, number]): number => ci[1] - ci[0];
export function trap2Data(seed: number): Omit<Trap2State, 'samples'> {
  const r = makeEnv(seed, {}).rng(STREAM_TRAP);
  const c = drawClustered(r.fork(3)), f = simpleRegression(X, c.means, LEVEL);
  return {
    xs: c.xs, ys: c.ys, fit: { a: f.intercept, b: f.slope }, meansCI: f.slopeCI,
    bySession: bootSummary(X, c.means, r.fork(4), BOOT2, BUNDLE2),
    bySample: bootSummary(c.xs, c.ys, r.fork(5), BOOT2, BUNDLE2),
  };
}
const T2 = trap2Data(DEFAULT_SEED_93);
const cache2 = new Map<number, Omit<Trap2State, 'samples'>>([[DEFAULT_SEED_93, T2]]);

const trap2Demo: Demo<Trap2State> = {
  params: [{ id: 'samples', label: 'Bootstrap po próbkach (zamiast po sesjach)', kind: 'toggle', default: false }],
  init: (env) => {
    if (!cache2.has(env.seed)) cache2.set(env.seed, trap2Data(env.seed));
    return { ...cache2.get(env.seed)!, samples: Boolean(env.params.samples) };
  },
  view: (s) => {
    const b = s.samples ? s.bySample : s.bySession;
    return sceneOf({
      x: s.xs, y: s.ys, xd: [1, 11], yd: domainOf(s.ys, 0.5), ball: 0.12, fit: s.fit,
      bundle: b.lines, bundleShown: BUNDLE2, bundleOpacity: 0.15,
      hist: {
        lo: -0.6, hi: 1.8, counts: b.counts, scaleMax: Math.max(...b.counts) * 1.1, grow: 1, zero: 0,
        pct: { ci: b.ci, text: `${s.samples ? 'po próbkach' : 'po sesjach'}: ${ciText(b.ci)}`, opacity: 1 },
        title: `nachylenia z ${fmtInt(BOOT2)} prób, losujemy ${s.samples ? 'próbki' : 'sesje'}`,
      },
      caption: `${N} sesji × ${SAMPLES_PER} próbek. Wiązka i histogram: bootstrap ${s.samples ? 'po próbkach' : 'po sesjach'}.`,
    });
  },
  readouts: (s) => [
    { label: 'szerokość: bootstrap po sesjach', text: f3(width(s.bySession.ci)), value: width(s.bySession.ci), strong: !s.samples },
    { label: 'szerokość: bootstrap po próbkach', text: f3(width(s.bySample.ci)), value: width(s.bySample.ci), strong: s.samples },
    { label: `szerokość: przedział z ${N} średnich sesji`, text: f3(width(s.meansCI)), value: width(s.meansCI) },
  ],
  intro: `Włącz przełącznik i porównaj szerokość klamry z przedziałem z ${fmtInt(N)} średnich sesji (odczyty pod sceną).`,
};

/** Krotność liczona z pokazanych (trzy miejsca) szerokości. */
const ratio2 = round(width(T2.bySession.ci), 3) / round(width(T2.bySample.ci), 3);

export const traps: Trap[] = [
  {
    id: '9.3-pas-to-nie-sesja', title: 'Pas wokół prostej to nie miejsce na następną sesję',
    claim: '„Pas wokół prostej mówi, gdzie wypadnie następna sesja.”',
    body: `Kusi, bo pas otacza dane. Ale [[pas ufności prostej]] dotyczy średniego czasu przy danej liczbie obiektów. Gdy sesji przybywa, zwęża się do zera, a rozrzut pojedynczych sesji zostaje. Na Tarasie przy ${fmtInt(X_PLAN * 100)} obiektach pas ufności ma ± ${f2(SHOWN.meanHalf)} ms, a [[przedział predykcji]] ± ${f2(SHOWN.predHalf)} ms. W pokazie (ziarno domyślne, ${fmtInt(TRAP1_RUNS)} nowych sesji): przy ${fmtInt(N)} sesjach w pasie ufności ląduje ${fmtPct(T1_SMALL.inMean)} nowych sesji, przy ${fmtInt(TRAP1_BIG)} już tylko ${fmtPct(T1_BIG.inMean)}. W przedziale predykcji zostaje ok. 95% (${fmtPct(T1_SMALL.inPred)} i ${fmtPct(T1_BIG.inPred)}).`,
    watch: `Przesuń liczbę sesji z ${fmtInt(N)} na ${fmtInt(TRAP1_BIG)}. Pas ufności przy ${fmtInt(X_PLAN * 100)} obiektach kurczy się kilkukrotnie, przedział predykcji prawie wcale, a udział nowych sesji w pasie ufności spada.`,
    demo: trap1Demo,
    fix: { lessonId: '6.14', text: 'Przedział predykcji' },
  },
  {
    id: '9.3-bootstrap-po-probkach', title: 'Bootstrap po próbkach zaniża niepewność',
    claim: '„Bootstrap po próbkach czasu klatki daje uczciwy przedział nachylenia.”',
    body: `Kusi, bo próbek jest dużo: ${fmtInt(N)} sesji × ${fmtInt(SAMPLES_PER)} próbek = ${fmtInt(N * SAMPLES_PER)}. Ale próbki jednej sesji są do siebie podobne (wspólny poziom sesji), więc nie są ${fmtInt(N * SAMPLES_PER)} niezależnymi świadectwami. Losowanie próbek zamiast sesji udaje, że są. W pokazie (ziarno domyślne) przedział z bootstrapu po próbkach ma szerokość ${f3(width(T2.bySample.ci))}, a po sesjach ${f3(width(T2.bySession.ci))} — ${krotnie(ratio2)} więcej, zgodnie z przedziałem z ${fmtInt(N)} średnich sesji (${f3(width(T2.meansCI))}). Losuj to, co jest niezależne: sesje, czyli [[bootstrap grupowy]].`,
    watch: `Włącz bootstrap po próbkach: histogram zbiega się w wąski słupek, a klamra robi się kilka razy węższa niż przedział z ${fmtInt(N)} średnich (odczyt pod sceną).`,
    demo: trap2Demo,
    fix: { lessonId: '6.9', text: 'Bootstrap grupowy' },
  },
];
