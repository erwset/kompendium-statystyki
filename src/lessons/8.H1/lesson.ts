/**
 * LEKCJA 8.H1 „Test zliczeń w komórkach” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.H1.md. Ten plik: kroki karty, wiersze nakładki, świat bez efektu w skali wskaźnika;
 * kluczowy obraz (Arena w rzucie 3D, histogram liczebności) — scene.ts.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardState, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { ActorSpec, LabelItem, LiveFormula, PredictTask } from '../../engine/types';
import { chi2Pdf, chi2Quantile, poissonPmf, poissonSf } from '../../stats/dist';
import type { TestResult } from '../../stats/htest';
import { ARENA, DEFAULT_SEED_H1, HIGHLIGHT_MIN, NX, NY, NZ, SIM_RESAMPLES, STREAM_DATA, VOXEL_M, countHistogram, lessonData, lessonLayers, quadrat, summary, uniformScatter, type Data } from './model';
import { STEP_FRAME, STEP_LEFT, STEP_NOTE_Y, STEP_SCALE, STEP_TITLE_Y, VIEW_OBLIQUE, VIEW_SIDE, arenaActors, entranceAt, histActors, histNumbers, lessonCubes, mixView, projector, type View3 } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const LAYER_NAMES = ['dół', 'środek', 'góra'];
const dims = (): string => [ARENA.max[0] - ARENA.min[0], ARENA.max[1] - ARENA.min[1], ARENA.max[2] - ARENA.min[2]].map((v) => fmtInt(v)).join(' × ');
const sim1 = (c: C) => summary(c.data.counts);
const indexOfResult = (r: TestResult): number => r.statistic / (r.df ?? 1);

/** Kwantyl wyników symulacji (posortowane kopie). */
function simQuantile(values: Float64Array, q: number): number {
  const s = Float64Array.from(values).sort();
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (pos - lo);
}

// ───────────────────────────── kluczowy obraz ─────────────────────────────

function keyImage(c: C, view?: View3): ActorSpec[] {
  const side = c.reached('zalozenia');
  const v = view ?? (side ? VIEW_SIDE : VIEW_OBLIQUE);
  const proj = projector(STEP_FRAME, v, STEP_SCALE);
  const counts = c.data.counts;
  const actors = arenaActors({
    proj,
    scale: STEP_SCALE,
    points: c.data.points,
    cubes: lessonCubes(counts),
    cubeOpacity: c.reached('zliczenia') ? 1 : 0,
    gridPlanes: [0, 1, 2].map((l) => ARENA.min[1] + l * VOXEL_M),
    layerBoxes: true,
  });
  const s = summary(counts);
  const max = Math.max(...counts);
  const layers = lessonLayers(counts);
  const layerOp = Math.min(1, Math.max(0, v.sep));
  const gap = (VOXEL_M / 2) * STEP_SCALE * 0.5;
  const ent = entranceAt(proj);
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [STEP_LEFT, STEP_TITLE_Y, 0], text: side ? 'widok z boku, warstwy wysokości' : `siatka ${NX} × ${NY} × ${NZ} wokseli po ${fmtInt(VOXEL_M)} m`, style: 'title', anchor: 'left', keepLit: true },
    {
      key: 'notka',
      pos: [STEP_LEFT, STEP_NOTE_Y, 0],
      text: side ? `rozsunięcie warstw o ${fmtInt(VOXEL_M / 2)} m tylko dla czytelności` : c.reached('zliczenia') ? `pomarańczowy obrys: ${fmtInt(HIGHLIGHT_MIN)} i więcej kolizji` : `najgęstszy woksel: ${fmtInt(max)} kolizji (${krotnie(max / s.mean)} średnia)`,
      style: 'muted',
      anchor: 'left',
    },
    { key: 'wejscie', pos: [ent[0], ent[1] - 0.42, 0], text: 'wejście z Tunelu', style: 'muted', anchor: 'center', opacity: 1 - layerOp },
    ...layers.layers.map((l, i): LabelItem => {
      const p = proj([ARENA.min[0], ARENA.min[1] + (i + 1) * VOXEL_M, ARENA.max[2]], i);
      return { key: `warstwa${i}`, pos: [p[0], p[1] + gap, 0.5], text: `${LAYER_NAMES[i]}: średnio ${fmtFixed(l.mean, 2)}, wskaźnik ${fmtFixed(l.vmr, 2)}`, style: 'normal', anchor: 'left', opacity: layerOp, tags: ['warstwa'] };
    }),
  ];
  actors.push({ kind: 'labels', id: 'arena-podpisy', items: labels });
  actors.push(...histActors(counts, c.reached('zliczenia') && !c.reached('rozsiania') ? 1 : 0));
  return actors;
}

// ───────────────────────────── świat bez efektu w skali wskaźnika ─────────────────────────────

const stopnie = (df: number): string => fmtCount(df, 'stopień', 'stopnie', 'stopni');

const indexNull: ContinuousNull = {
  kind: 'continuous',
  name: (r) => `chi-kwadrat (${stopnie(r.df ?? 1)} swobody) / ${fmtInt(r.df ?? 1)}`,
  short: (r) => `chi²(${fmtInt(r.df ?? 1)}) / ${fmtInt(r.df ?? 1)}`,
  axisTitle: 'wskaźnik rozproszenia',
  statLabel: 'wskaźnik',
  observed: indexOfResult,
  tails: 'greater',
  digits: 2,
  showFrom: 'rozsiania',
  domain: () => [0.4, 1.8],
  pdf: (x, r) => {
    const df = r.df ?? 1;
    return x <= 0 ? 0 : df * chi2Pdf(df * x, df);
  },
};

// ───────────────────────────── wzory ─────────────────────────────

function meanFormula(c: C): LiveFormula {
  const s = sim1(c);
  return formula(term('średnia na woksel', s.mean, 0, 'srednia'), [term('liczba kolizji', s.total, 0), '/', term('liczba wokseli', s.cells, 0)]);
}

function ssFormula(c: C): LiveFormula {
  const h = countHistogram(c.data.counts);
  const m = sim1(c).mean;
  const expr: Array<string | ReturnType<typeof term>> = [];
  h.forEach((n, k) => {
    if (k > 0) expr.push('+');
    expr.push(term(`wokseli z ${fmtInt(k)}`, n, 0), '×', term(`(${fmtInt(k)} − ${fmtNum(m)}) do kwadratu`, (k - m) ** 2, 2));
  });
  return formula(term('suma kwadratów odchyleń', sim1(c).ss, 0), expr, 'Woksele z tą samą liczbą kolizji mają to samo odchylenie, więc liczymy grupami z histogramu.');
}

function measureFormulas(c: C): LiveFormula[] {
  const s = sim1(c);
  return [
    meanFormula(c),
    ssFormula(c),
    formula(term('wariancja liczebności', s.variance, 1), [term('suma kwadratów odchyleń', s.ss, 0), '/', term('(liczba wokseli − 1)', s.df, 0)]),
    formula(term('wskaźnik rozproszenia', s.vmr, 2, 'wskaznik'), [term('wariancja liczebności', s.variance, 1), '/', term('średnia', s.mean, 0, 'srednia')]),
    formula(term('chi-kwadrat', s.chi2, 0, 'chi2'), [term('suma kwadratów odchyleń', s.ss, 0), '/', term('średnia', s.mean, 0, 'srednia')]),
    formula(term('chi-kwadrat', s.chi2, 0, 'chi2'), [term('(liczba wokseli − 1)', s.df, 0), '×', term('wskaźnik rozproszenia', s.vmr, 2, 'wskaznik')]),
  ];
}

function layerFormulas(c: C): LiveFormula[] {
  const L = lessonLayers(c.data.counts);
  const sumExpr = (pick: (i: number) => ReturnType<typeof term>): Array<string | ReturnType<typeof term>> => L.layers.flatMap((_, i) => (i === 0 ? [pick(i)] : ['+', pick(i)]));
  return [
    formula(term('chi-kwadrat w warstwach', L.chi2, 2, 'warstwa'), sumExpr((i) => term(`chi-kwadrat: ${LAYER_NAMES[i]}`, L.layers[i].chi2, 2))),
    formula(term('stopnie swobody', L.df, 0), sumExpr((i) => term(`(wokseli w warstwie − 1): ${LAYER_NAMES[i]}`, L.layers[i].df, 0))),
    formula(term('wartość p w warstwach', L.p, 3, 'p'), [term('pole rozkładu chi-kwadrat za sumą', L.p, 3)]),
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

const predictIndex: PredictTask = {
  kind: 'predykcja',
  id: '8.H1-p-wskaznik',
  title: 'Wskaźnik czystego przypadku',
  prompt: 'Gdyby kolizje były rozsiane czysto losowo, jaki **wskaźnik rozproszenia** (wariancja liczebności / średnia) dałaby taka mapa?',
  input: { type: 'number', min: 0, max: 5, step: 0.05, format: (v) => fmtNum(v, 2) },
  hints: ['Pomyśl o rozkładzie liczby zdarzeń w komórce przy czystym przypadku.', 'W rozkładzie Poissona wariancja i średnia są ze sobą związane.', 'W rozkładzie Poissona wariancja = średnia, więc wskaźnik to średnia / średnia.'],
  explanation: 'Przy czystym przypadku liczba kolizji w wokselu ma rozkład Poissona, w którym wariancja równa się średniej — wskaźnik wynosi około 1. Zero dałby tylko układ, w którym każdy woksel ma dokładnie tyle samo kolizji.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = a <= 0.3 ? 'daleko' : Math.abs(a - 1) <= 0.15 ? 'trafione' : Math.abs(a - 1) <= 0.4 ? 'blisko' : 'daleko';
    const comment =
      a <= 0.3
        ? 'Przypadek nie znaczy „brak różnic”: losowe rozsianie samo daje różne liczby w wokselach. Zero wyszłoby tylko przy idealnie równych liczbach — to raczej regularność niż przypadek.'
        : 'Przy czystym przypadku wariancja liczebności równa się średniej (Poisson), więc wskaźnik wynosi około 1. Nasza mapa daje więcej.';
    return { truthText: `ok. ${fmtNum(1)}`, verdict, comment };
  },
  samples: { correct: 1, wrong: 0 },
};

const predictLayers: PredictTask = {
  kind: 'predykcja',
  id: '8.H1-p-warstwy',
  title: 'Co zostanie po rozdzieleniu warstw?',
  prompt: 'Liczymy test osobno w każdej warstwie wysokości (każda z własną średnią) i sumujemy. Co zostanie z odstępstwa od czystego przypadku?',
  input: {
    type: 'choice',
    options: [
      { id: 'cale', text: 'całe — przecież mapa jest plamista' },
      { id: 'polowa', text: 'mniej więcej połowa' },
      { id: 'nic', text: 'prawie nic' },
    ],
  },
  hints: ['Porównaj średnie warstw: przy podłodze i pod sufitem.', 'Różne średnie warstw same podnoszą wariancję całej mapy.', 'W każdej warstwie wariancję liczymy wokół jej własnej średniej.'],
  explanation: 'Różnica wysokości tłumaczy prawie całą nadwyżkę wariancji: w obrębie warstwy liczby wahają się tyle, ile przy czystym przypadku.',
  reveal: (answer, state) => {
    const L = lessonLayers((state as CardState<Data>).data.counts);
    const truth = `prawie nic: łącznie wskaźnik ${fmtFixed(L.chi2 / L.df, 2)}, p = ${fmtP(L.p)}`;
    if (answer === 'nic') return { truthText: truth, verdict: 'trafione', comment: 'Tak: po odjęciu różnicy wysokości nadwyżka wariancji znika — w warstwach liczby wahają się tyle, ile przy przypadku.' };
    if (answer === 'polowa') return { truthText: truth, verdict: 'blisko', comment: 'Dobry kierunek — wysokość coś tłumaczy. Ale tłumaczy prawie wszystko: w każdej warstwie wskaźnik jest bliski 1.' };
    return { truthText: truth, verdict: 'daleko', comment: 'Plamy na mapie całej Areny to głównie różnica wysokości. W obrębie warstwy liczby wahają się tyle, ile przy przypadku.' };
  },
  samples: { correct: 'nic', wrong: 'cale' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const s = sim1(c);
      const max = Math.max(...c.data.counts);
      const ties = c.data.counts.filter((n) => n === max).length;
      return `W Arenie (${dims()} m) zapisano ${fmtCount(s.total, 'kolizję', 'kolizje', 'kolizji')}. Dzielimy ją na [[woksel|woksele]] (voxel) po ${fmtInt(VOXEL_M)} m: ${fmtInt(NX)} × ${fmtInt(NY)} × ${fmtInt(NZ)} = ${fmtCount(s.cells, 'woksel', 'woksele', 'wokseli')}, średnio ${fmtInt(s.total)} / ${fmtInt(s.cells)} = ${fmtNum(s.mean)} kolizje na woksel. Odruchowy odczyt (szary): najgęstszy woksel ma ${fmtInt(max)} kolizji, ${fmtInt(max)} / ${fmtNum(s.mean)} = ${krotnie(max / s.mean)} więcej niż średnio${ties > 1 ? ` (takich wokseli jest ${fmtInt(ties)})` : ''}. To pytanie o jedno miejsce (lekcje 3.6 i 5.18), a zespół pyta o cały układ.`;
    },
    why: 'Zanim zaczniemy liczyć, nazywamy jednostkę (woksel) i pytanie: czy liczby w wokselach różnią się między sobą bardziej, niż różniłyby się przy czystym przypadku?',
    formulas: (c) => [meanFormula(c)],
    caption: 'Niebieskie kulki — kolizje; siatka — woksele.',
  },
  {
    id: 'zliczenia',
    stage: 'miara',
    title: 'Zliczenia i histogram',
    what: (c) => {
      const { observed, expected } = histNumbers(c.data.counts);
      const s = sim1(c);
      const obsHi = c.data.counts.filter((n) => n >= HIGHLIGHT_MIN).length;
      const expHi = s.cells * poissonSf(HIGHLIGHT_MIN - 1, s.mean);
      return `Każdy woksel dostaje dużą półprzezroczystą kulę: im więcej kolizji, tym mocniejszą; woksele z co najmniej ${fmtInt(HIGHLIGHT_MIN)} kolizjami mają pomarańczowy obrys. Histogram liczy woksele z 0, 1, 2, … ${fmtInt(observed.length - 1)} kolizjami: ${observed.map((n) => fmtInt(n)).join(' / ')}. Kreski pokazują, ile ich byłoby przy czystym przypadku: ${expected.map((e) => fmtFixed(e, 1)).join(' / ')}. Za dużo pustych (${fmtInt(observed[0])} zamiast ${fmtFixed(expected[0], 1)}) i za dużo pełnych (${fmtInt(HIGHLIGHT_MIN)} i więcej: ${fmtInt(obsHi)} zamiast ${fmtFixed(expHi, 1)}).`;
    },
    why: (c) =>
      `Przy [[pełna losowość przestrzenna|pełnej losowości przestrzennej]] (complete spatial randomness) liczba kolizji w wokselu ma [[rozkład poissona|rozkład Poissona]] ze średnią ${fmtNum(sim1(c).mean)} (zob. 3.6). Porównujemy kształt: nasz histogram jest szerszy z obu stron niż Poisson.`,
    formulas: (c) => {
      const s = sim1(c);
      const p0 = poissonPmf(0, s.mean);
      const pHi = poissonSf(HIGHLIGHT_MIN - 1, s.mean);
      return [
        formula(term('oczekiwane puste woksele', s.cells * Number(p0.toFixed(3)), 1), [term('liczba wokseli', s.cells, 0), '×', term('szansa zera w rozkładzie Poissona', p0, 3)]),
        formula(term(`oczekiwane woksele z ${fmtInt(HIGHLIGHT_MIN)} i więcej`, s.cells * Number(pHi.toFixed(3)), 1), [term('liczba wokseli', s.cells, 0), '×', term(`szansa ${fmtInt(HIGHLIGHT_MIN)} i więcej w rozkładzie Poissona`, pHi, 3)]),
      ];
    },
    emphasize: () => ['histogram', 'poisson', 'wyroznione'],
    caption: 'Duże kule — liczba kolizji w wokselu; histogram — ile wokseli ma daną liczbę kolizji.',
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara: od wskaźnika do chi-kwadrat',
    predict: predictIndex,
    what: (c) => {
      const s = sim1(c);
      return `Średnia = ${fmtInt(s.total)} / ${fmtInt(s.cells)} = ${fmtNum(s.mean)}. Suma kwadratów odchyleń od średniej = ${fmtInt(s.ss)} (liczona grupami z histogramu). Wariancja liczebności, dzielona przez (liczba wokseli − 1) (zob. 1.5), = ${fmtInt(s.ss)} / ${fmtInt(s.df)} = ${fmtFixed(s.variance, 1)}. [[Wskaźnik rozproszenia]] = wariancja / średnia = ${fmtFixed(s.variance, 1)} / ${fmtNum(s.mean)} = ${fmtFixed(s.vmr, 2)}. Chi-kwadrat = suma kwadratów odchyleń / średnia = ${fmtInt(s.ss)} / ${fmtNum(s.mean)} = ${fmtNum(s.chi2, 1)}, czyli (liczba wokseli − 1) × wskaźnik = ${fmtInt(s.df)} × ${fmtFixed(s.vmr, 2)} = ${fmtNum(s.chi2, 1)}. Tak działa [[test zliczeń w komórkach]] (quadrat count test).`;
    },
    why: 'W rozkładzie Poissona wariancja równa się średniej, więc przy czystym przypadku wskaźnik wynosi około 1. Nadwyżka ponad 1 mierzy, o ile bardziej liczby w wokselach się różnią. Chi-kwadrat to ten sam wskaźnik w skali, dla której znamy rozkład.',
    formulas: measureFormulas,
    emphasize: () => ['wskaznik', 'chi2'],
  },
  {
    id: 'rozsiania',
    stage: 'symulacja',
    title: 'Świat bez efektu: rozsiania',
    what: (c) => {
      const s = sim1(c);
      const df = c.result.df ?? s.df;
      if (!c.sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Rozsiewamy ${fmtInt(s.total)} kolizji w ${fmtInt(s.cells)} równych wokselach całkiem losowo, ${fmtInt(c.sim.values.length)} razy, i za każdym razem liczymy wskaźnik. To świat bez efektu ([[hipoteza zerowa]]): jedna stała [[intensywność]] w całej Arenie. Histogram rośnie wokół 1; w tym losowaniu środkowe 95% wyników leży od ${fmtFixed(simQuantile(c.sim.values, 0.025), 2)} do ${fmtFixed(simQuantile(c.sim.values, 0.975), 2)}. Krzywa to [[rozkład chi-kwadrat]] o ${fmtCountCase(df, 'stopniu', 'stopniach')} swobody podzielony przez ${fmtInt(df)} — pasuje do histogramu.`;
    },
    why: 'Krzywa jest skrótem symulacji: zamiast tysiąca rozsiań wystarczy wzór. Symulacja nie potrzebuje przybliżenia, więc gdy obie się zgadzają, krzywej można ufać.',
    formulas: (c) => {
      const df = c.result.df ?? 1;
      const lo = chi2Quantile(0.025, df);
      const hi = chi2Quantile(0.975, df);
      return [
        formula(term('dolna granica środkowych 95% ze wzoru', Number(lo.toFixed(2)) / df, 2), [term('kwantyl 2,5% rozkładu chi-kwadrat', lo, 2), '/', term('stopnie swobody', df, 0)]),
        formula(term('górna granica środkowych 95% ze wzoru', Number(hi.toFixed(2)) / df, 2), [term('kwantyl 97,5% rozkładu chi-kwadrat', hi, 2), '/', term('stopnie swobody', df, 0)]),
      ];
    },
    emphasize: () => ['symulacja'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p i strona',
    what: (c) => {
      const r = c.result;
      const obs = indexOfResult(r);
      const sim = c.sim;
      const simText = sim ? ` Symulacja: ${fmtInt(sim.extreme)} z ${fmtInt(sim.values.length)} rozsiań (${fmtPct(sim.extreme / sim.values.length, 1)}) ${verbFor(sim.extreme, 'dało', 'dały', 'dało')} wskaźnik co najmniej ${fmtFixed(obs, 2)} (w tym losowaniu).` : '';
      return `Wskaźnik może odstawać w dwie strony: powyżej 1 — [[skupianie]] albo nierówne tempo w różnych miejscach; poniżej 1 — [[regularność]], zdarzenia „odpychają się” (zob. 3.6). Zespół pyta, czy coś kolizje zbiera, więc patrzymy w stronę „więcej”: [[wartość p]] = pole pod krzywą od ${fmtFixed(obs, 2)} w prawo = ${fmtFixed(r.pValue, 4)}. [[Test dwustronny]] (two-sided) podwaja mniejszy ogon: 2 × ${fmtFixed(r.pValue, 4)} = ${fmtFixed(2 * Number(r.pValue.toFixed(4)), 4)}.${simText}`;
    },
    why: (c) => `Przy czystym przypadku tak duży wskaźnik zdarzałby się w ${fmtPct(c.result.pValue, 1)} map, więc pełną losowość odrzucamy. Ale test nie mówi jeszcze, dlaczego woksele różnią się tak mocno.`,
    formulas: (c) => {
      const p = c.result.pValue;
      const out = [
        formula(term('wartość p (strona „więcej”)', p, 4, 'p'), [term('pole krzywej za wynikiem', p, 4, 'ogon')]),
        formula(term('wartość p dwustronnie', 2 * Number(p.toFixed(4)), 4), ['2', '×', term('wartość p (strona „więcej”)', p, 4)]),
      ];
      if (c.sim) out.push(formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term('(rozsiania co najmniej tak skrajne + 1)', c.sim.extreme + 1, 0), '/', term('(rozsiania + 1)', c.sim.values.length + 1, 0)]));
      return out;
    },
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia: równa intensywność (trzeci wymiar)',
    predict: predictLayers,
    what: (c) => {
      const L = lessonLayers(c.data.counts);
      const per = NX * NZ;
      const list = (f: (i: number) => string): string => L.layers.map((_, i) => f(i)).join(' / ');
      return `Widok z boku: warstwy dolna, środkowa i górna mają średnio ${list((i) => fmtFixed(L.layers[i].mean, 2))} kolizji na woksel. Liczymy test osobno w każdej warstwie (${fmtInt(per)} wokseli, każda z własną średnią): wskaźniki ${list((i) => fmtFixed(L.layers[i].vmr, 2))}. Łącznie chi-kwadrat = ${L.layers.map((l) => fmtFixed(l.chi2, 2)).join(' + ')} = ${fmtFixed(L.chi2, 2)} przy ${fmtCountCase(L.df, 'stopniu', 'stopniach')} swobody, p = ${fmtP(L.p)}. Pozostałe założenia karty: woksele równej objętości ([[efekt brzegu]], lekcja 5.18), zdarzenia niezależne (pułapka 1), rozmiar woksela ustalony z góry (pułapka 2).`;
    },
    why: 'Test porównuje mapę z jedną stałą intensywnością w całej Arenie. Nierówny ruch — tu: więcej kolizji przy podłodze — też podnosi wskaźnik, choć żadnych skupisk nie ma. W obrębie jednej wysokości test zliczeń nie widzi już nadwyżki wariancji. To jeszcze nie dowód przypadku: łagodny trend (w każdej warstwie kolizji przybywa ku wschodniej ścianie) prawie nie podnosi wskaźnika.',
    formulas: layerFormulas,
    animate: {
      duration: 3,
      lead: 'Obracamy Arenę do widoku z boku i rozsuwamy warstwy wysokości.',
      frame: (prev, _next, t) => keyImage(prev, mixView(VIEW_OBLIQUE, VIEW_SIDE, ease(t))),
    },
    emphasize: () => ['warstwa'],
    caption: 'Widok z boku: warstwy rozsunięte w pionie tylko dla czytelności.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const s = sim1(c);
      const L = lessonLayers(c.data.counts);
      const top = L.layers[L.layers.length - 1].mean;
      return `Wskaźnik ${fmtFixed(s.vmr, 2)}: wariancja liczebności jest o ${fmtPct(s.vmr - 1)} większa, niż dałby czysty przypadek (${fmtFixed(s.variance, 1)} zamiast ${fmtNum(s.mean)}). W jednostkach danych: przy podłodze średnio ${fmtFixed(L.layers[0].mean, 2)} kolizji na woksel, pod sufitem ${fmtFixed(top, 2)}; ${fmtFixed(L.layers[0].mean, 2)} / ${fmtFixed(top, 2)} = ${fmtNum(L.layers[0].mean / top, 1)}.`;
    },
    why: 'Wartość p mówi tylko, że odstępstwo jest. Wielkość efektu mówi, jak duże jest i skąd się bierze.',
    formulas: (c) => {
      const s = sim1(c);
      const L = lessonLayers(c.data.counts);
      const top = L.layers[L.layers.length - 1].mean;
      return [
        formula(term('wskaźnik rozproszenia', s.vmr, 2, 'wskaznik'), [term('wariancja liczebności', s.variance, 1), '/', term('średnia', s.mean, 0)]),
        formula(term('ile razy więcej przy podłodze', L.layers[0].mean / top, 1), [term('średnio w dolnej warstwie', L.layers[0].mean, 2), '/', term('średnio w górnej warstwie', top, 2)]),
      ];
    },
    emphasize: () => ['warstwa'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const s = sim1(c);
      const L = lessonLayers(c.data.counts);
      const ratio = L.layers[0].mean / L.layers[L.layers.length - 1].mean;
      return `Kolizje nie są rozsiane jednakowo w całej Arenie (wskaźnik ${fmtFixed(s.vmr, 2)}, p = ${fmtFixed(2 * Number(c.result.pValue.toFixed(4)), 4)} dwustronnie, ${fmtFixed(c.result.pValue, 4)} w stronę skupiania), ale w obrębie każdej wysokości test zliczeń nie widzi już odstępstwa (p = ${fmtP(L.p)}). „Plamy” to głównie to, że przy podłodze kolizji jest ${krotnie(ratio)} więcej niż pod sufitem — tam chodzą awatary. Test zliczeń słabo widzi łagodne trendy, a w każdej warstwie kolizji przybywa ku wschodniej ścianie — dlatego następny krok analityka: porównać mapę z ruchem (zob. 12.7) i sprawdzić inne skale (8.H2, 8.H3).`;
    },
    formulas: (c) => {
      const p = c.result.pValue;
      const L = lessonLayers(c.data.counts);
      return [
        formula(term('wartość p dwustronnie (cała Arena)', 2 * Number(p.toFixed(4)), 4, 'p'), ['2', '×', term('wartość p (strona „więcej”)', p, 4)]),
        formula(term('wartość p w warstwach', L.p, 3, 'warstwa'), [term('pole rozkładu chi-kwadrat za sumą z warstw', L.p, 3)]),
      ];
    },
    why: 'Test odrzuca jedną stałą intensywność jako całość. Czy przyczyną są skupiska, czy nierówny ruch, trzeba rozstrzygnąć osobno — tu różnica wysokości tłumaczy prawie całą nadwyżkę wariancji.',
    emphasize: () => ['warstwa', 'wynik'],
  },
];

export default buildTestCard<Data>({
  id: '8.H1',
  title: '126 kolizji w Arenie — przypadek czy coś je zbiera?',
  cardName: 'zliczenia w komórkach',
  level: 'rdzeń',
  requires: ['3.6'],
  defaultSeed: DEFAULT_SEED_H1,
  question: (c) => {
    const s = sim1(c);
    const h = countHistogram(c.data.counts);
    const max = h.length - 1;
    return `W tygodniu po wdrożeniu nowych kolizji w Arenie (${dims()} m) zapisano **${fmtCount(s.total, 'kolizję', 'kolizje', 'kolizji')}** awatarów z geometrią. Siatka wokseli ${fmtInt(VOXEL_M)} × ${fmtInt(VOXEL_M)} × ${fmtInt(VOXEL_M)} m daje ${fmtCount(s.cells, 'woksel', 'woksele', 'wokseli')}, średnio po ${fmtNum(s.mean)} kolizje. Mapa wygląda „plamiście”: w ${fmtInt(h[0])} wokselach nic, w ${fmtInt(h[max])} po ${fmtInt(max)}. Zespół fizyki pyta: czy kolizje są rozsiane czysto losowo, czy coś je zbiera — i jeśli zbiera, to co?`;
  },
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: quadrat,
  card: {
    pytanie: 'losowo czy zebrane?',
    dane: (c) => `${fmtInt(sim1(c).total)} w ${fmtInt(sim1(c).cells)} wokselach`,
    miara: (c) => `wskaźnik = ${fmtFixed(sim1(c).vmr, 2)}`,
    swiat: { value: (c) => indexNull.short!(c.result), at: 'rozsiania' },
    p: { value: (c) => `p = ${fmtFixed(c.result.pValue, 4)}`, at: 'p' },
    efekt: (c) => `wariancja +${fmtPct(sim1(c).vmr - 1)}`,
  },
  nullDist: indexNull,
  simulation: {
    kind: 'permutation',
    name: 'losowe rozsiania kolizji',
    resamples: SIM_RESAMPLES,
    draw: drawPerData((d: Data) => uniformScatter(d.counts.reduce((a, b) => a + b, 0), d.counts.length)),
    observed: (_d, r) => indexOfResult(r),
    axis: 'null',
    lead: 'Rozsiewamy kolizje losowo po wokselach i liczymy wskaźnik od nowa — patrz, jak rośnie histogram na tle krzywej.',
    unit: ['rozsianie', 'rozsiania', 'rozsiań'],
  },
  assumptions: [
    { short: 'stała intensywność', text: 'w całej Arenie jedna stała intensywność: każde miejsce ma tę samą szansę na kolizję (krok o warstwach, zadanie 3);' },
    { short: 'równe woksele', text: 'woksele mają równą objętość i leżą całe w Arenie — woksel przecięty ścianą ma mniej miejsca (efekt brzegu, lekcja 5.18);' },
    { short: 'zdarzenia niezależne', text: 'kolizje są niezależne: jedna sesja nie dokłada serii kolizji w jednym miejscu (pułapka 1);' },
    { short: 'rozmiar ustalony z góry', text: 'rozmiar woksela wybrany przed obejrzeniem mapy, średnio co najmniej ok. 1 zdarzenie na woksel (pułapka 2).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('zalozenia') ? 'Lewa kolumna — Arena z boku; dolny pas — świat bez efektu.' : 'Lewa kolumna — Arena; dolny pas — świat bez efektu.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

