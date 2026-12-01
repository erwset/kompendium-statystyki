/**
 * LEKCJA 8.H4 „I Morana” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.H4.md. Ten plik: kroki karty, wiersze nakładki, świat bez efektu w skali I;
 * kluczowy obraz (Arena w rzucie 3D, wykres Morana) — scene.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, verbFor } from '../../engine/format';
import { bandFromPx, buildTestCard, drawPerData, formula, normalPdf, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { ActorSpec, LabelItem, LiveFormula, PredictTask } from '../../engine/types';
import { moransI, type TestResult } from '../../stats/htest';
import { Rng } from '../../stats/rng';
import { ARENA, CELLS, DEFAULT_SEED_H4, DIGITS, NX, NY, NZ, RESAMPLES, SCREEN, VALUES, VOXEL_M, effectiveN, moran, neighbors, pairCounts, quadrants, rowWeights, shuffleDraw, voxelNo, type Hood } from './model';
import { arenaActors, moranPlotActors, projector, screenAt } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

export interface Data {
  values: number[];
}
type C = CardCtx<Data>;

const EXPECTED = -1 / (CELLS - 1);
/** Woksel przy telebimie (przykład kroków 2–4). */
export const EXAMPLE = voxelNo(Math.floor((SCREEN[0] - ARENA.min[0]) / VOXEL_M), Math.floor((SCREEN[1] - ARENA.min[1]) / VOXEL_M), Math.floor((SCREEN[2] - ARENA.min[2]) / VOXEL_M));
const M = (c: C) => moran(c.data.values);
const sdPop = (xs: readonly number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
const dims = (): string => [0, 1, 2].map((k) => fmtInt(ARENA.max[k] - ARENA.min[k])).join(' × ');
const pEq = (p: number): string => (p < 0.001 ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);
const r4 = (x: number): number => Number(x.toFixed(4));
const r2 = (x: number): number => Number(x.toFixed(2));
const HOOD_NAMES: Record<Hood, string> = { sciana: 'wspólna ściana', krawedz: 'wspólna krawędź', wierzcholek: 'wspólny wierzchołek', dwa: 'do dwóch kroków siatki', poziomo: 'tylko w poziomie' };

/** Te same wartości w jednym stałym przetasowaniu (animacja kroku 1). */
const SHUFFLED: number[] = (() => {
  const rng = new Rng(DEFAULT_SEED_H4, 99);
  const v = [...VALUES];
  for (let i = v.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [v[i], v[j]] = [v[j], v[i]];
  }
  return v;
})();

// ───────────────────────────── kluczowy obraz ─────────────────────────────

const STEP_FRAME = bandFromPx(18, 360, 62, 334);
const TITLE_Y = bandFromPx(0, 1, 22, 23).y1;
const NOTE_Y = bandFromPx(0, 1, 42, 43).y1;
const LEFT = bandFromPx(14, 15, 0, 1).x0;
const PLOT = bandFromPx(130, 330, 395, 545);
const LEGEND_X = bandFromPx(380, 381, 0, 1).x0;
const LEGEND_TOP = bandFromPx(0, 1, 402, 403).y1;
const LEGEND_STEP = bandFromPx(0, 1, 0, 26).y1 - bandFromPx(0, 1, 26, 27).y1;
const { proj: PROJ, scale: SCALE } = projector(STEP_FRAME);

const imageCache = new Map<number, ActorSpec[]>();

/** Obraz kroku zależy tylko od miejsca w karcie (dane są stałe) — bez animacji liczony raz. */
function keyImage(c: C, shown?: readonly number[], mix = 0): ActorSpec[] {
  if (!shown) {
    const hit = imageCache.get(c.index);
    if (hit) return hit;
    const made = drawImage(c);
    imageCache.set(c.index, made);
    return made;
  }
  return drawImage(c, shown, mix);
}

function drawImage(c: C, shown?: readonly number[], mix = 0): ActorSpec[] {
  const values = c.data.values;
  const m = M(c);
  const plotOn = c.reached('wykres') && !c.reached('tasowanie');
  const selOn = c.reached('sasiedzi') && !c.reached('miara');
  const actors = arenaActors(shown ?? values, { proj: PROJ, scale: SCALE, select: { voxel: EXAMPLE, hood: 'sciana', opacity: selOn ? 1 : 0 } });
  const sd = sdPop(values);
  const note = shown
    ? `po tasowaniu: średnia ${fmtFixed(m.mean, 1)}, odchylenie ${fmtFixed(sd, 1)}`
    : !c.reached('sasiedzi')
      ? `średnia ${fmtFixed(m.mean, 1)} ms, odchylenie ${fmtFixed(sd, 1)} ms`
      : selOn
        ? `obrys: woksel przy telebimie i ${fmtCount(neighbors('sciana').list[EXAMPLE].length, 'sąsiad', 'sąsiedzi', 'sąsiadów')}`
        : `pomarańczowy wolniej, niebieski szybciej niż ${fmtFixed(m.mean, 2)} ms`;
  const s = screenAt(PROJ);
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [LEFT, TITLE_Y, 0], text: `siatka ${fmtInt(NX)} × ${fmtInt(NY)} × ${fmtInt(NZ)} wokseli po ${fmtInt(VOXEL_M)} m`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'notka', pos: [LEFT, NOTE_Y, 0], text: note, style: 'muted', anchor: 'left', opacity: shown ? 0.4 + 0.6 * mix : 1 },
    { key: 'telebim', pos: [s[0], s[1] + 0.1, 0.5], text: 'telebim', style: 'muted', anchor: 'bottom' },
  ];
  actors.push({ kind: 'labels', id: 'arena-podpisy', items: labels });
  actors.push(
    ...moranPlotActors(m, {
      plot: PLOT,
      legendX: LEGEND_X,
      legendTop: LEGEND_TOP,
      legendStep: LEGEND_STEP,
      opacity: plotOn ? 1 : 0,
      slopeOpacity: plotOn && c.reached('miara') ? 1 : 0,
      example: plotOn && !c.reached('miara') ? { voxel: EXAMPLE, text: 'telebim' } : null,
    }),
  );
  return actors;
}

// ───────────────────────────── świat bez efektu w skali I ─────────────────────────────

const nullSd = (r: TestResult): number => Math.sqrt(r.steps.find((s) => s.key === 'variance')?.value as number);

const moranNull: ContinuousNull = {
  kind: 'continuous',
  name: (r) => `dzwon wokół ${fmtFixed(EXPECTED, 3)} (odchylenie ${fmtFixed(nullSd(r), 3)})`,
  short: () => `dzwon, środek ${fmtFixed(EXPECTED, 3)}`,
  axisTitle: 'I Morana',
  statLabel: 'I',
  tails: 'two-sided',
  center: EXPECTED,
  digits: 3,
  showFrom: 'tasowanie',
  domain: () => [-0.4, 0.6],
  pdf: (x, r) => normalPdf((x - EXPECTED) / nullSd(r)) / nullSd(r),
};

// ───────────────────────────── wzory ─────────────────────────────

function spreadFormulas(c: C): LiveFormula[] {
  const m = M(c);
  const total = c.data.values.reduce((a, b) => a + b, 0);
  const v = m.ss / CELLS;
  return [
    formula(term('średnia', m.mean, 2, 'srednia'), [term('suma czasów', total, DIGITS), '/', term('liczba wokseli', CELLS, 0)]),
    formula(term('wariancja (przez liczbę wokseli)', v, 3), [term('suma kwadratów odchyleń', m.ss, 2), '/', term('liczba wokseli', CELLS, 0)]),
    formula(term('odchylenie standardowe', Math.sqrt(v), 2, 'odchylenie'), ['pierwiastek z', term('wariancji', v, 3)]),
  ];
}

const nbValues = (c: C): number[] => neighbors('sciana').list[EXAMPLE].map((j) => c.data.values[j]);

function lagFormula(c: C): LiveFormula {
  const nb = nbValues(c);
  const sum = nb.reduce((a, b) => a + b, 0);
  return formula(term('średnia sąsiadów woksela przy telebimie', sum / nb.length, 2, 'sasiad'), [term('suma wartości sąsiadów', sum, DIGITS), '/', term('liczba sąsiadów', nb.length, 0)]);
}

/** Przykład z rachunkiem na pokazanych liczbach (średnia 2 miejsca). */
function example(c: C) {
  const m = M(c);
  const mean = r2(m.mean);
  const v = c.data.values[EXAMPLE];
  const nb = nbValues(c);
  const lagMean = r2(nb.reduce((a, b) => a + b, 0) / nb.length);
  const dev = r2(v - mean);
  const lagDev = r2(lagMean - mean);
  return { mean, v, nb, lagMean, dev, lagDev, product: r2(dev * lagDev) };
}

function plotFormulas(c: C): LiveFormula[] {
  const e = example(c);
  return [
    formula(term('odchylenie woksela przy telebimie', e.dev, 2, 'wybrany'), [term('jego czas klatki', e.v, DIGITS), '−', term('średnia', e.mean, 2, 'srednia')]),
    formula(term('średnie odchylenie jego sąsiadów', e.lagDev, 2, 'sasiad'), [term('średnia sąsiadów', e.lagMean, 2), '−', term('średnia', e.mean, 2, 'srednia')]),
  ];
}

function moranFormulas(c: C): LiveFormula[] {
  const m = M(c);
  const e = example(c);
  return [
    formula(term('I Morana', m.I, 3, 'prosta'), [term('suma iloczynów (odchylenie × średnie odchylenie sąsiadów)', m.cross, 2), '/', term('suma kwadratów odchyleń', m.ss, 2)]),
    formula(term('iloczyn dla woksela przy telebimie', e.product, 2, 'wybrany'), [term('odchylenie woksela', e.dev, 2), '×', term('średnie odchylenie sąsiadów', e.lagDev, 2)], `Jeden z ${fmtInt(CELLS)} składników sumy w liczniku.`),
  ];
}

const expectedFormula = (): LiveFormula => formula(term('I bez związku (środek tasowań)', EXPECTED, 3), [term('minus jeden', -1, 0), '/', term('(liczba wokseli − 1)', CELLS - 1, 0)]);

function zParts(c: C) {
  const m = M(c);
  const I = r4(m.I);
  const E = r4(m.expected);
  const sd = r4(m.sd);
  const diff = r4(I - E);
  return { I, E, sd, diff, z: diff / sd, p: m.p };
}

function zFormulas(c: C): LiveFormula[] {
  const z = zParts(c);
  return [
    formula(term('odległość I od środka', z.diff, 4), [term('I Morana', z.I, 4), '−', z.E < 0 ? { ...term('środek', z.E, 4), text: `(${fmtFixed(z.E, 4)})` } : term('środek', z.E, 4)]),
    formula(term('z', z.z, 2, 'z'), [term('odległość I od środka', z.diff, 4), '/', term('odchylenie I przy tasowaniu (wzór)', z.sd, 4)]),
    formula({ ...term('wartość p dwustronnie (wzór)', z.p, 3, 'p'), text: fmtP(z.p) }, [{ ...term('pole obu ogonów dzwonu dalej niż z', z.p, 3, 'ogon'), text: fmtP(z.p) }]),
  ];
}

function effectFormula(c: C): LiveFormula {
  const I = M(c).I;
  return formula(term('efektywna liczebność (górna granica)', effectiveN(CELLS, I), 0, 'efekt'), [term('liczba wokseli', CELLS, 0), '×', term('(1 − I Morana)', 1 - I, 2), '/', term('(1 + I Morana)', 1 + I, 2)]);
}

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_SLOPE = '8.H4-p-nachylenie';
const LESSON_M = moran(VALUES);
const LESSON_Q = quadrants(LESSON_M);
/** Nazwana pomyłka: „prawie wszystkie kropki w dobrych ćwiartkach” → nachylenie bliskie 1. */
export const SLOPE_MISTAKE_FROM = 0.75;
/** Jaką część odchylenia woksela przejmują średnio sąsiedzi (dane stałe). */
const SHARE_TEXT = LESSON_M.I < 0.5 ? 'mniej niż połowę' : LESSON_M.I < 0.75 ? 'więcej niż połowę, ale nie całość' : 'prawie całość';

export function slopeVerdict(a: number, I: number): 'trafione' | 'blisko' | 'daleko' {
  if (a >= SLOPE_MISTAKE_FROM || a <= 0) return 'daleko';
  const d = Math.abs(a - I);
  if (d <= 0.1) return 'trafione';
  return d <= 0.25 ? 'blisko' : 'daleko';
}

const predictSlope: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SLOPE,
  title: 'Nachylenie chmury',
  prompt: `Na wykresie Morana ${fmtInt(LESSON_Q[0] + LESSON_Q[1])} z ${fmtInt(CELLS)} kropek leży w ćwiartkach „podobny–podobni”. Poprowadzimy przez chmurę prostą przechodzącą przez zero. **Jakie będzie jej nachylenie?** (o ile ms zmienia się średnie odchylenie sąsiadów na każdy ms odchylenia woksela)`,
  input: { type: 'slider', min: -1, max: 1, step: 0.05, format: (v) => fmtNum(v, 2) },
  hints: [
    'Ćwiartki mówią o znaku, nie o tym, jak stromo biegnie chmura.',
    `Woksel przy telebimie: odchylenie ${fmtFixed(LESSON_M.dev[EXAMPLE], 2)} ms, a jego sąsiedzi średnio tylko ${fmtFixed(LESSON_M.lag[EXAMPLE], 2)} ms — sąsiedzi przejmują tylko część odchylenia.`,
    `Nachylenie prostej przez zero = suma (odchylenie × średnie odchylenie sąsiadów) / suma kwadratów odchyleń = ${fmtFixed(LESSON_M.cross, 2)} / ${fmtFixed(LESSON_M.ss, 2)} = ${fmtFixed(LESSON_M.I, 3)}.`,
  ],
  explanation: `Nachylenie mówi, jaką część odchylenia woksela mają średnio jego sąsiedzi. Ćwiartki mówią tylko o znaku: kropka w „dobrej” ćwiartce może mieć sąsiadów prawie przeciętnych. Tu sąsiedzi przejmują średnio ${SHARE_TEXT} odchylenia, więc prosta jest wyraźnie bardziej płaska niż przekątna.`,
  reveal: (answer) => {
    const a = Number(answer);
    const verdict = slopeVerdict(a, LESSON_M.I);
    const comment =
      a >= SLOPE_MISTAKE_FROM
        ? 'Ćwiartki mówią tylko o znaku. Sąsiedzi przejmują tylko część odchylenia woksela, więc prosta jest dużo bardziej płaska.'
        : a <= 0
          ? 'Większość kropek leży w ćwiartkach „podobny–podobni”, więc nachylenie jest dodatnie.'
          : verdict === 'trafione'
            ? `Dobre oko: dodatnie, ale wyraźnie płaskie — sąsiedzi przejmują ${SHARE_TEXT} odchylenia woksela.`
            : 'Kierunek dobry; nachylenie to część odchylenia woksela, którą średnio mają jego sąsiedzi — zobacz, jak mała.';
    return { truthText: fmtFixed(LESSON_M.I, 3), verdict, comment };
  },
  samples: { correct: Math.round(LESSON_M.I * 20) / 20, wrong: 0.9 },
};

// ───────────────────────────── kroki ─────────────────────────────

function hoodCounts(): string {
  const counts = new Map<number, number>();
  for (const l of neighbors('sciana').list) counts.set(l.length, (counts.get(l.length) ?? 0) + 1);
  const ks = [...counts.keys()].sort((a, b) => a - b);
  return ks.map((k, i) => `${fmtInt(k)} (${i === 0 ? `${fmtCount(counts.get(k)!, 'woksel', 'woksele', 'wokseli')} w narożnikach` : fmtInt(counts.get(k)!)})`).join(', ');
}

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const m = M(c);
      return `Każdy sześcian to jeden [[woksel]] (voxel) z sondą: pomarańczowy, gdy klatka jest wolniejsza niż średnia ${fmtFixed(m.mean, 2)} ms, niebieski, gdy szybsza; im większe odchylenie, tym mocniejszy kolor. Odruchowy odczyt (szary): średnia ${fmtFixed(m.mean, 1)} ms, odchylenie ${fmtFixed(sdPop(c.data.values), 1)} ms. Animacja tasuje te same ${fmtInt(CELLS)} liczby między wokselami: średnia i odchylenie się nie zmieniają, a plamy znikają.`;
    },
    why: 'Średnia i odchylenie nie wiedzą, gdzie stoi która sonda: te same liczby można ułożyć w obszary albo rozsypać. Potrzebna miara, która patrzy na sąsiadów.',
    formulas: spreadFormulas,
    animate: {
      duration: 3,
      lead: 'Tasujemy te same wartości między wokselami — patrz na kolory.',
      frame: (prev, _next, t) => {
        const mix = Math.min(1, 1.6 * Math.sin(Math.PI * t));
        return keyImage(prev, prev.data.values.map((v, i) => v + (SHUFFLED[i] - v) * mix), mix);
      },
    },
    caption: 'Sześciany — woksele: pomarańczowe wolniej niż średnia, niebieskie szybciej.',
  },
  {
    id: 'sasiedzi',
    stage: 'miara',
    title: 'Kto jest sąsiadem',
    what: (c) => {
      const nb = nbValues(c);
      const sum = nb.reduce((a, b) => a + b, 0);
      return `Ustalamy [[sąsiedztwo]] (spatial weights): sąsiad to woksel ze wspólną ścianą. Liczba sąsiadów: ${hoodCounts()}; razem ${fmtCount(pairCounts('sciana').total, 'para', 'pary', 'par')} sąsiadów. Obrys pokazuje woksel przy telebimie (${fmtFixed(c.data.values[EXAMPLE], DIGITS)} ms) i jego sąsiadów: ${nb.map((v) => fmtFixed(v, DIGITS)).join('; ')} ms. Suma = ${nb.map((v) => fmtFixed(v, DIGITS)).join(' + ')} = ${fmtFixed(sum, DIGITS)} ms. [[Średnia sąsiadów]] (spatial lag) = suma wartości sąsiadów / liczba sąsiadów = ${fmtFixed(sum, DIGITS)} / ${fmtInt(nb.length)} = ${fmtFixed(sum / nb.length, 2)} ms.`;
    },
    why: 'Test porównuje każdy woksel z jego otoczeniem, więc musi wiedzieć, co jest otoczeniem. Definicję ustalamy przed patrzeniem w dane.',
    formulas: (c) => [lagFormula(c)],
    emphasize: () => ['wybrany', 'sasiad', 'telebim'],
    caption: 'Obrys ciągły — woksel przy telebimie; przerywany — jego sąsiedzi.',
  },
  {
    id: 'wykres',
    stage: 'miara',
    title: 'Wykres Morana',
    what: (c) => {
      const e = example(c);
      const q = quadrants(M(c));
      return `Każdy woksel staje się kropką na [[wykres Morana|wykresie Morana]] (Moran scatterplot): w poziomie jego odchylenie od średniej, w pionie średnie odchylenie jego sąsiadów. Woksel przy telebimie: odchylenie = ${fmtFixed(e.v, DIGITS)} − ${fmtFixed(e.mean, 2)} = ${fmtFixed(e.dev, 2)} ms; średnia jego sąsiadów ${fmtFixed(e.lagMean, 2)} ms, więc średnie odchylenie sąsiadów = ${fmtFixed(e.lagMean, 2)} − ${fmtFixed(e.mean, 2)} = ${fmtFixed(e.lagDev, 2)} ms. Osie przez zero dzielą wykres na ćwiartki: wolny z wolnymi sąsiadami — ${fmtInt(q[0])}, szybki z szybkimi — ${fmtInt(q[1])}, wolny z szybkimi — ${fmtInt(q[2])}, szybki z wolnymi — ${fmtInt(q[3])}.`;
    },
    why: (c) => {
      const q = quadrants(M(c));
      return `Z tego obrazu odczytamy miarę. Gdy sąsiedzi są podobni, kropki biegną z lewego dołu do prawej góry; tu ${fmtInt(q[0] + q[1])} z ${fmtInt(CELLS)} kropek leży w ćwiartkach „podobny–podobni”.`;
    },
    formulas: plotFormulas,
    emphasize: () => ['kropka', 'cwiartki', 'przyklad', 'wybrany'],
    caption: 'Dolny pas — wykres Morana: każda kropka to jeden woksel.',
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara: I Morana',
    predict: predictSlope,
    what: (c) => {
      const m = M(c);
      const e = example(c);
      return `[[I Morana]] (Moran's I) to nachylenie prostej przez zero dopasowanej do chmury: I = suma (odchylenie woksela × średnie odchylenie sąsiadów) / suma kwadratów odchyleń = ${fmtFixed(m.cross, 2)} / ${fmtFixed(m.ss, 2)} = ${fmtFixed(m.I, 3)}. Woksel przy telebimie dokłada do licznika ${fmtFixed(e.dev, 2)} × ${fmtFixed(e.lagDev, 2)} = ${fmtFixed(e.product, 2)}. Czytanie: woksel o ${fmtInt(1)} ms wolniejszy od średniej ma sąsiadów średnio o ${fmtFixed(m.I, 2)} ms wolniejszych.`;
    },
    why: 'Jedna liczba zamiast chmury: dodatnia, gdy sąsiedzi są podobni; bliska zera, gdy ułożenie jest przypadkowe; ujemna, gdy sąsiedzi są przeciwni (szachownica). To [[autokorelacja przestrzenna]] z lekcji 5.19 zapisana jako miara testu.',
    formulas: moranFormulas,
    emphasize: () => ['prosta', 'kropka'],
    caption: 'Prosta przez zero o nachyleniu I.',
  },
  {
    id: 'tasowanie',
    stage: 'symulacja',
    title: 'Świat bez efektu: tasowanie',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Tasowanie jeszcze nie ruszyło.';
      const n = sim.values.length;
      let mean = 0;
      for (const v of sim.values) mean += v;
      mean /= n;
      let ss = 0;
      for (const v of sim.values) ss += (v - mean) ** 2;
      const sd = Math.sqrt(ss / n);
      const I = fmtFixed(M(c).I, 3);
      const far =
        sim.extreme === 0
          ? `żadne tasowanie nie odsunęło I od środka tak daleko jak nasze ${I}`
          : `${fmtCount(sim.extreme, 'tasowanie', 'tasowania', 'tasowań')} ${verbFor(sim.extreme, 'odsunęło', 'odsunęły', 'odsunęło')} I od środka co najmniej tak daleko jak nasze ${I}`;
      return `[[Hipoteza zerowa]]: ułożenie wartości w przestrzeni jest przypadkowe. [[Tasowanie]] (shuffle) realizuje ją dosłownie: wartości losowo przestawiamy między wokselami, sąsiedztwo zostaje, i liczymy I od nowa — ${fmtInt(n)} razy. Histogram skupia się wokół −1 / (liczba wokseli − 1) = −1 / ${fmtInt(CELLS - 1)} = ${fmtFixed(EXPECTED, 3)}, a nie wokół zera. W tym losowaniu średnia I z tasowań wynosi ${fmtFixed(mean, 3)}, odchylenie ${fmtFixed(sd, 3)}; ${far}. [[Wartość p]] z tasowań = (skrajne + 1) / (tasowania + 1) = ${fmtInt(sim.extreme + 1)} / ${fmtInt(n + 1)} = ${fmtFixed(sim.pValue, 4)}.`;
    },
    why: `Tasowanie nie potrzebuje wzoru: pokazuje wprost, jakie I daje przypadkowe ułożenie tych samych liczb na tej samej siatce. Środek leży lekko poniżej zera, bo sąsiedzi woksela pochodzą zawsze z pozostałych ${fmtInt(CELLS - 1)} wartości, a ich średnia jest przesunięta w stronę przeciwną do jego odchylenia.`,
    formulas: (c) => [
      expectedFormula(),
      ...(c.sim ? [formula(term('wartość p z tasowań', c.sim.pValue, 4, 'symulacja'), [term('(tasowania co najmniej tak skrajne + 1)', c.sim.extreme + 1, 0), '/', term('(tasowania + 1)', c.sim.values.length + 1, 0)])] : []),
    ],
    emphasize: () => ['symulacja', 'wynik'],
    caption: 'Dolny pas — I z tasowań; kreska — nasz wynik.',
  },
  {
    id: 'wzor',
    stage: 'swiat',
    title: 'Skrót: dzwon i wynik z',
    what: (c) => {
      const z = zParts(c);
      return `Zamiast tasować, można użyć wzoru: przy przypadkowym ułożeniu I ma w przybliżeniu rozkład w kształcie dzwonu ze środkiem ${fmtFixed(z.E, 4)} i odchyleniem ${fmtFixed(z.sd, 4)} (wzór liczy je z samej siatki i wartości, bez losowania). Odejmujemy środek: ${fmtFixed(z.I, 4)} − ${z.E < 0 ? `(${fmtFixed(z.E, 4)})` : fmtFixed(z.E, 4)} = ${fmtFixed(z.diff, 4)}; dzielimy przez odchylenie: ${fmtFixed(z.diff, 4)} / ${fmtFixed(z.sd, 4)} = ${fmtFixed(z.z, 2)}. Nasze I leży więc ${fmtFixed(z.z, 2)} odchylenia nad środkiem; [[wartość p]] dwustronnie ze wzoru: ${pEq(z.p)}.`;
    },
    why: `Dzwon jest skrótem tasowań: środek i odchylenie bez losowania. Przy ${fmtInt(CELLS)} wokselach pasuje do histogramu, więc obie drogi dają ten sam wniosek.`,
    formulas: zFormulas,
    emphasize: () => ['z', 'p', 'wynik', 'ogon'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    what: (c) => {
      const others = (['krawedz', 'wierzcholek', 'dwa'] as Hood[]).map((h) => ({ h, m: moran(c.data.values, h) }));
      const maxP = Math.max(...others.map((o) => o.m.p));
      const flat = moran(c.data.values, 'poziomo').I;
      const pc = pairCounts('sciana');
      const all = M(c).I;
      return `(a) Stała średnia w całej Arenie: łagodny spadek wzdłuż sali też daje wysokie I, bez żadnego obszaru (pułapka 1). (b) Sąsiedztwo ustalone z góry. Inne definicje na tych danych: ${others.map((o) => `${HOOD_NAMES[o.h]} I = ${fmtFixed(o.m.I, 3)}`).join(', ')}; wniosek się nie zmienia (wszystkie ${pEq(maxP)}), ale wybór definicji po obejrzeniu wyników podnosi odsetek fałszywych alarmów (pułapka 2). (c) Wartości sond liczone niezależnie: mapy nie wolno wygładzać przed testem (zadanie 3). (d) Sondy mierzyły równie długo, więc mają równą precyzję. Trzeci wymiar: ${fmtCount(pc.vertical, 'para', 'pary', 'par')} sąsiadów spośród ${fmtInt(pc.total)} ${verbFor(pc.vertical, 'leży', 'leżą', 'leży')} nad sobą. Bez nich (tylko sąsiedzi w poziomie) I = ${fmtFixed(flat, 3)} zamiast ${fmtFixed(all, 3)} — ${flat > all ? 'pary w pionie są mniej podobne niż w poziomie, bo szybki róg jest tylko w górnej warstwie' : 'pary w pionie wnoszą podobieństwo, którego płaska mapa nie widzi'}.`;
    },
    formulas: (c) =>
      (['krawedz', 'wierzcholek', 'dwa', 'poziomo'] as Hood[]).map((h) => {
        const m = moran(c.data.values, h);
        return formula(term(`I Morana, sąsiedztwo: ${HOOD_NAMES[h]}`, m.I, 3), [term('suma iloczynów', m.cross, 2), '/', term('suma kwadratów odchyleń', m.ss, 2)]);
      }),
    why: 'I mówi „sąsiedzi są podobni”, ale nie mówi dlaczego. Gdy któreś założenie pęka, wysokie I albo mała wartość p mogą pojawić się bez żadnych obszarów.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const I = M(c).I;
      return `I = ${fmtFixed(I, 2)}: woksel o ${fmtInt(1)} ms wolniejszy od średniej ma sąsiadów średnio o ${fmtFixed(I, 2)} ms wolniejszych. Skutek praktyczny: podobni sąsiedzi niosą częściowo tę samą informację, więc ${fmtCount(CELLS, 'sonda', 'sondy', 'sond')} ${verbFor(CELLS, 'niesie', 'niosą', 'niesie')} najwyżej tyle informacji, co liczba wokseli × (1 − I) / (1 + I) = ${fmtInt(CELLS)} × ${fmtFixed(1 - I, 2)} / ${fmtFixed(1 + I, 2)} = ${fmtCount(Math.round(effectiveN(CELLS, I)), 'niezależna', 'niezależne', 'niezależnych')} ([[efektywna liczebność]]). To tylko górne oszacowanie: ten skrót pochodzi z lekcji 10.2 i jest dobry dla szeregu czasowego, w którym każdy punkt ma dwóch sąsiadów. Na siatce 3D woksel ma do sześciu sąsiadów i podobieństwo rozchodzi się w trzech kierunkach, więc prawdziwa liczba niezależnych sond bywa kilka razy mniejsza. Dokładnie liczy się ją jak w lekcji 5.19: z korelacji wszystkich par miejsc.`;
    },
    why: 'Wartość p mówi, że obszary są; I i efektywna liczebność mówią, jak mocno sąsiedzi się powtarzają. To zmienia każdy błąd standardowy liczony z tych sond.',
    formulas: (c) => [effectFormula(c)],
    emphasize: () => ['efekt'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const m = M(c);
      const sim = c.sim ? `p z tasowań = ${fmtFixed(c.sim.pValue, 4)} w tym losowaniu, ` : '';
      return `Wolne klatki tworzą obszary: I = ${fmtFixed(m.I, 2)} (${sim}ze wzoru ${pEq(m.p)}). Woksel z wolną klatką ma zwykle wolnych sąsiadów, więc przyczyny warto szukać w przestrzeni (na przykład ciężki obiekt przy telebimie), a nie w ${fmtInt(CELLS)} miejscach osobno. I mówi „czy”, a nie „gdzie”: gdzie leżą obszary istotnie wolne i szybkie, pokaże 8.H5. Przedtem trzeba sprawdzić, czy to nie łagodny spadek wzdłuż sali (pułapka 1).`;
    },
    why: 'Jedna przyczyna w przestrzeni tłumaczy wiele sond naraz. Test mówi, że warto jej szukać, i że sondy nie są niezależnymi pomiarami.',
    formulas: (c) => [formula(term('I Morana', M(c).I, 3, 'prosta'), [term('suma iloczynów', M(c).cross, 2), '/', term('suma kwadratów odchyleń', M(c).ss, 2)])],
    emphasize: () => ['wynik', 'prosta'],
  },
];

export default buildTestCard<Data>({
  id: '8.H4',
  title: `${fmtInt(CELLS)} sondy w Arenie — czy wolne klatki mają wolnych sąsiadów?`,
  cardName: 'I Morana',
  level: 'rdzeń',
  requires: ['5.19', '7.1'],
  defaultSeed: DEFAULT_SEED_H4,
  question: (c) => {
    const m = M(c);
    return `W Arenie (${dims()} m) postawiono ${fmtInt(CELLS)} sondy — po jednej w środku każdego woksela ${fmtInt(VOXEL_M)} × ${fmtInt(VOXEL_M)} × ${fmtInt(VOXEL_M)} m, tej samej siatki co w lekcji 8.H1. Każda przez godzinę mierzyła średni czas klatki: średnia **${fmtFixed(m.mean, 1)} ms**, odchylenie ${fmtFixed(sdPop(c.data.values), 1)} ms, najwolniejszy woksel ${fmtFixed(Math.max(...c.data.values), DIGITS)} ms. Grafik pyta: czy wolne klatki są rozrzucone przypadkowo, czy tworzą obszary — tak że woksel z wolną klatką ma zwykle wolnych sąsiadów? Od odpowiedzi zależy, czy szukać jednej przyczyny w przestrzeni (ciężki obiekt), czy ${fmtInt(CELLS)} osobnych.`;
  },
  data: () => ({ values: [...VALUES] }),
  test: (d) => moransI(d.values, rowWeights('sciana'), { alternative: 'two-sided' }),
  card: {
    pytanie: 'wolni sąsiedzi?',
    dane: () => `${fmtCount(CELLS, 'woksel', 'woksele', 'wokseli')} Areny`,
    miara: (c) => `I = ${fmtFixed(c.result.statistic, 3)}`,
    p: (c) => pEq(c.result.pValue),
    symulacja: (c) => (c.sim ? `p = ${fmtFixed(c.sim.pValue, 4)}` : '…'),
    efekt: (c) => `≤ ${fmtInt(Math.round(effectiveN(CELLS, c.result.statistic)))} niezależnych`,
  },
  nullDist: moranNull,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie wartości między wokselami',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => shuffleDraw(d.values)),
    axis: 'null',
    tails: 'two-sided',
    center: EXPECTED,
    lead: 'Tasujemy wartości między wokselami i liczymy I od nowa — patrz, jak rośnie histogram.',
    unit: ['tasowanie', 'tasowania', 'tasowań'],
  },
  assumptions: [
    { short: 'stała średnia', text: 'w całej Arenie jedna stała średnia — łagodny spadek wzdłuż sali też daje wysokie I (pułapka 1);' },
    { short: 'sąsiedztwo z góry', text: 'sąsiedztwo ustalone przed obejrzeniem wyników — wybór najlepszej z kilku definicji podnosi fałszywe alarmy (pułapka 2);' },
    { short: 'wartości niezależne', text: 'wartość każdej sondy liczona osobno — mapa wygładzona przed testem sama robi sąsiadów podobnymi (zadanie 3);' },
    { short: 'równa precyzja', text: 'sondy mierzyły równie długo, więc ich wartości są równie dokładne.' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('tasowanie') ? 'Lewa kolumna — Arena; dolny pas — świat bez efektu.' : 'Lewa kolumna — Arena w rzucie z ukosa.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
