/**
 * Lekcja 8.D4 — pułapki: (1) „brak różnicy jest przechodni”, (2) „porównam tylko największą i najmniejszą średnią”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { SCENE_AREA, unitsPerPixel } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, LabelItem, Trap } from '../../engine/types';
import { ALPHA, BUILDS, GROUPS, STREAM_T2, lessonData, numsOf, pairsOf, ruleRates, tukeyPairs, type Pair } from './model';
import { matrixActors, pxMap, type MatrixGeom } from './scene';

const AREA = SCENE_AREA.pulapki;
const CAM = flatCamera(14, (14 * AREA.H) / AREA.W);
const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : p < 0.01 ? `p = ${fmtFixed(p, 4)}` : `p = ${fmtFixed(p, 3)}`);
const f2 = (x: number): string => fmtFixed(x, 2);

// ───────────── pułapka 1: te same średnie i średni kwadrat, więcej sesji ─────────────

export const T1_N = [10, 20, 40];
const BASE = numsOf(lessonData());

/** Tukey przy średnich i średnim kwadracie z kroków, gdy każdy build ma n sesji. */
export function t1Pairs(n: number): { pairs: Pair[]; threshold: number } {
  const t = tukeyPairs({ means: BASE.means, vars: BASE.means.map(() => BASE.msw), sizes: BASE.means.map(() => n) });
  return { pairs: t.pairs, threshold: t.qCrit * t.pairs[0].se };
}

const T1_GEOM: MatrixGeom = { cam: CAM, area: AREA, x0: Math.round((AREA.W - 4 * 86) / 2), y0: 30, cellW: 86, cellH: 56 };
const pairOf = (a: number, b: number): Pair => t1Pairs(T1_N[0]).pairs.find((p) => p.a === a && p.b === b)!;
const ci = (p: Pair): string => `od ${f2(p.lower!)} do ${f2(p.upper!)} ms`;

const demo1: Demo<{ n: number }> = {
  params: [{ id: 'n', label: 'Sesji w każdym buildzie', kind: 'slider', default: T1_N[0], values: T1_N, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Number(env.params.n ?? T1_N[0]) }),
  view: (s) => {
    const t = t1Pairs(s.n);
    return {
      camera: CAM,
      actors: matrixActors(
        {
          names: BUILDS.map((b) => `build ${b}`),
          means: BASE.means,
          unit: 'ms',
          diffs: t.pairs.map((p) => p.diff),
          showDiffs: true,
          pTexts: t.pairs.map((p) => (p.p <= ALPHA ? 'ponad próg' : pEq(p.p))),
          intervals: t.pairs.map((p) => [p.lower!, p.upper!]),
          bars: 1,
          threshold: t.threshold,
          over: t.pairs.map((p) => p.p <= ALPHA),
          barMax: 3,
          ciHalf: 4.5,
        },
        T1_GEOM,
      ),
      caption: 'Te same średnie i ten sam rozrzut sesji co w krokach; zmienia się tylko liczba sesji w buildzie.',
    };
  },
  readouts: (s) => {
    const t = t1Pairs(s.n);
    const decided = t.pairs.filter((p) => p.p <= ALPHA).length;
    return [
      { label: 'próg Tukeya', text: `${f2(t.threshold)} ms`, value: t.threshold },
      { label: 'pary rozstrzygnięte', text: `${fmtInt(decided)} z ${fmtInt(t.pairs.length)}`, value: decided, strong: true },
    ];
  },
  intro: 'Suwak zmienia liczbę sesji w każdym buildzie przy tych samych średnich i tym samym rozrzucie sesji.',
};

const p45 = pairOf(0, 1);
const p46 = pairOf(0, 2);
const p56 = pairOf(1, 2);

// ───────────── pułapka 2: test t tylko dla „największa − najmniejsza” ─────────────

export const T2_WORLDS = 2000;
export const T2_K = [4, 8];
const T2_N = GROUPS[0].length;

interface T2State {
  k: number;
  rates: [number, number, number];
}

function t2View(s: T2State): { camera: typeof CAM; actors: ActorSpec[]; caption: string } {
  const P = pxMap(CAM, AREA);
  const names = [`wszystkie ${fmtInt(pairsOf(s.k))} par, test t`, 'max − min, jeden test t', 'Tukey'];
  const xs = [130, 333, 536];
  const base = 360;
  const scale = 400; // px na 100%
  const bars: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const u = unitsPerPixel(CAM, AREA);
  s.rates.forEach((r, i) => {
    const h = Math.max(1, r * scale);
    bars.push({ key: `s${i}`, pos: P(xs[i], base - h / 2), size: [90 * u, h * u, 0.05], color: r > ALPHA * 1.5 ? 'orange' : 'blue' });
    labels.push({ key: `v${i}`, pos: P(xs[i], base - h - 14), text: fmtPct(r, 1), style: 'value', anchor: 'center' });
    labels.push({ key: `n${i}`, pos: P(xs[i], base + 18), text: names[i], style: 'normal', anchor: 'center' });
  });
  const y5 = base - ALPHA * scale;
  labels.push({ key: 'prog', pos: P(625, y5 - 12), text: fmtPct(ALPHA), style: 'muted', anchor: 'center' });
  labels.push({ key: 'tytul', pos: P(AREA.W / 2, 40), text: `choć jeden alarm w świecie bez efektu (${fmtCount(s.k, 'build', 'buildy', 'buildów')} × ${fmtCount(T2_N, 'sesja', 'sesje', 'sesji')})`, style: 'muted', anchor: 'center' });
  return {
    camera: CAM,
    actors: [
      { kind: 'blocks', id: 't2-slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 't2-prog', series: [{ key: 'p', points: [P(60, y5, 0.1), P(610, y5, 0.1)], color: 'ink', dashed: true, width: 2 }] },
      { kind: 'labels', id: 't2-podpisy', items: labels },
    ],
    caption: `Słupki: odsetek z ${fmtInt(T2_WORLDS)} światów bez efektu (w tym losowaniu). Kreska: obiecane ${fmtPct(ALPHA)}.`,
  };
}

const demo2: Demo<T2State> = {
  params: [{ id: 'k', label: 'Liczba buildów', kind: 'slider', default: T2_K[0], values: T2_K, format: (v) => fmtInt(v) }],
  init: (env) => {
    const k = Number(env.params.k ?? T2_K[0]);
    return { k, rates: ruleRates(env.rng(STREAM_T2), T2_WORLDS, k, T2_N, Math.sqrt(BASE.msw)) };
  },
  view: (s) => t2View(s),
  readouts: (s) => [
    { label: 'wszystkie pary, zwykły test t', text: fmtPct(s.rates[0], 1), value: s.rates[0] },
    { label: 'tylko największa − najmniejsza, jeden test t', text: fmtPct(s.rates[1], 1), value: s.rates[1], strong: true },
    { label: 'Tukey', text: fmtPct(s.rates[2], 1), value: s.rates[2] },
  ],
  intro: `Światy bez efektu: wszystkie buildy naprawdę równe, po ${fmtInt(T2_N)} sesji. Każda reguła patrzy na te same światy.`,
};

export const traps: Trap[] = [
  {
    id: 'przechodni-brak-roznicy',
    title: 'Brak różnicy nie jest przechodni',
    claim: `„Build ${BUILDS[0]} i build ${BUILDS[2]} się nie różnią, build ${BUILDS[0]} i build ${BUILDS[1]} też nie — więc build ${BUILDS[1]} i build ${BUILDS[2]} też nie.”`,
    body: `Tukey mówi co innego: build ${BUILDS[1]} i build ${BUILDS[2]} różnią się (${pEq(p56.p)}), choć żaden z nich nie różni się istotnie od buildu ${BUILDS[0]}. Sprzeczność znika, gdy „nieistotne” czytamy jako „nierozstrzygnięte”, a nie „równe” (zob. 7.12). Przedziały mówią to wprost: różnica build ${BUILDS[0]} − build ${BUILDS[1]} leży ${ci(p45)}, a build ${BUILDS[0]} − build ${BUILDS[2]} — ${ci(p46)}. Oba przedziały są szerokie i zgadzają się z tym, że build ${BUILDS[0]} leży gdzieś pomiędzy, a build ${BUILDS[1]} i build ${BUILDS[2]} dzieli ponad ${f2(t1Pairs(T1_N[0]).threshold)} ms.`,
    watch: `Przesuń suwak sesji z ${fmtInt(T1_N[0])} na ${fmtInt(T1_N[T1_N.length - 1])}: średnie stoją w miejscu, próg maleje i kolejne pary stają się rozstrzygnięte.`,
    demo: demo1,
    fix: { lessonId: '7.12', text: 'brak dowodu różnicy to nie dowód równości' },
  },
  {
    id: 'max-min-jeden-test',
    title: 'Jeden test dla największej i najmniejszej średniej',
    claim: '„Porównam tylko największą i najmniejszą średnią — to jeden test t, więc żadnej wielokrotności nie ma.”',
    body: 'Parę wybrano po obejrzeniu średnich, czyli najbardziej skrajną ze wszystkich par. Taka różnica to rozstęp, a nie różnica jednej z góry ustalonej pary — w świecie bez efektu jest zwykle większa. Zwykły test t ocenia ją tak, jakby para była wybrana na ślepo, więc alarmuje prawie tak często jak komplet testów wszystkich par. Uczciwie ocenia ją dopiero rozkład rozstępu, czyli test Tukeya.',
    watch: `Porównaj środkowy słupek z lewym i z kreską ${fmtPct(ALPHA)}. Przestaw liczbę buildów na ${fmtInt(T2_K[1])}: wybór najbardziej skrajnej pary z ${fmtInt(pairsOf(T2_K[1]))} jest jeszcze groźniejszy.`,
    demo: demo2,
    fix: { lessonId: '7.9', text: 'ogród rozwidlających się ścieżek' },
  },
];
