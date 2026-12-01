/**
 * LEKCJA 8.H6 „Porównanie dwóch map gęstości” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.H6.md. Ten plik: kroki, wiersze nakładki, świat bez zmiany; obraz Stacji — scene.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct, fmtSigned, plural, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import {
  AFTER, ALPHA, BEFORE, BUILD_AFTER, CELL_M, CLUSTER_THRESHOLD, LESSON_SEED, FINE_CELLS, GAL, K, MECH_AFTER, MECH_BEFORE, NULL_DOMAIN, N_GROUP, RESAMPLES, SAMPLES, SAMPLE_EVERY_S,
  SOUTH_ROW, STREAM_GRID, STREAM_GRID_PERM, TAR, ZONE_NAMES, animSplits, chiSamples, colSums, exact, exactPdf, fineScan, fmtOrder, fmtSci, lessonData, mapTest,
  sharesOf, splitDiff, totalOf, tvShuffleDraw, verdictOf, type Cluster, type Data, type PermScan,
} from './model';
import { stationActors, type StationOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, PermScan>;

// ───────────────────────────── liczby kroków (dane stałe) ─────────────────────────────

const CB = colSums(BEFORE);
const CA = colSums(AFTER);
const TOTAL = totalOf(BEFORE);
const SB = sharesOf(BEFORE);
const SA = sharesOf(AFTER);
const DIFF = SA.map((v, k) => v - SB[k]);
const ABS_COUNTS = CA.reduce((a, v, k) => a + Math.abs(v - CB[k]), 0);
const SESSIONS = 2 * N_GROUP;
const MINUTES = (SAMPLES * SAMPLE_EVERY_S) / 60;
const REAL_LABELS = Uint8Array.from({ length: SESSIONS }, (_, i) => (i < N_GROUP ? 0 : 1));
const EXAMPLE = animSplits()[0];
const EXAMPLE_DIFF = splitDiff(EXAMPLE);
const EXAMPLE_TV = EXAMPLE_DIFF.reduce((a, b) => a + Math.abs(b), 0) / 2;
const MECH_TV = MECH_AFTER.reduce((a, v, k) => a + Math.abs(v - MECH_BEFORE[k]), 0) / 2;
const OTHERS = [...Array(K).keys()].filter((k) => k !== GAL && k !== TAR);

const pct1 = (x: number): string => `${fmtFixed(100 * x, 1)}%`;
const pp1 = (x: number): string => `${fmtSigned(100 * x, 1)} pp`;
/** Wynik w procentach z ułamka (sprawdzanie działań: „146 / 720 = 20,3%”). */
const pctTerm = (label: string, share: number, digits: number, tag?: string): FormulaTerm => ({ ...term(label, share, digits, tag), text: `${fmtFixed(100 * share, digits)}%` });
const p4 = (p: number): string => fmtFixed(p, 4);

const E = exact();
const zoneP = (k: number): { unc: number; max: number; maxCount: number } => ({ unc: E.zoneUnc[k] / E.splits, max: E.zoneMax[k] / E.splits, maxCount: E.zoneMax[k] });
const restMinP = Math.floor(100 * Math.min(...OTHERS.map((k) => zoneP(k).max))) / 100;

// ───────────────────────────── drobna siatka: odczyty ─────────────────────────────

/** Masa skupiska z różnic komórek zaokrąglonych do setnych punktu procentowego (te same liczby co we wzorze). */
const cellPp = (d: number): number => Math.round(10000 * Math.abs(d)) / 100;
const massShown = (cl: Cluster, diff: ArrayLike<number>): number => Math.round(100 * cl.cells.reduce((a, i) => a + cellPp(diff[i]), 0)) / 100;
const topCluster = (f: PermScan, sign: number): Cluster | undefined => f.clusters.find((c) => c.sign === sign);
const clusterZone = (cl: Cluster): number => FINE_CELLS[cl.cells[0]].zone;
const southCells = (cl: Cluster): number => cl.cells.filter((i) => FINE_CELLS[i].zone === TAR && FINE_CELLS[i].gz === SOUTH_ROW).length;
const inOneZone = (cl: Cluster): boolean => cl.cells.every((i) => FINE_CELLS[i].zone === clusterZone(cl));
const zoneLoc = (cl: Cluster): string => (inOneZone(cl) ? (clusterZone(cl) === TAR ? 'na Tarasie' : 'w Galerii') : 'w obu strefach');

function growthSentence(f: PermScan): string {
  const cl = topCluster(f, 1);
  if (!cl) return 'Żadna komórka nie zyskała co najmniej 1 pp, więc nie ma skupiska wzrostu.';
  const where = southCells(cl) > 0 && inOneZone(cl) ? 'na Tarasie, z południowym rzędem przy punkcie widokowym' : zoneLoc(cl);
  return `Największe skupisko wzrostu: ${fmtCount(cl.cells.length, 'komórka', 'komórki', 'komórek')} ${where}, masa ${fmtFixed(massShown(cl, f.diff), 2)} pp, p = ${p4(cl.p)}.`;
}
function lossSentence(f: PermScan): string {
  const cl = topCluster(f, -1);
  if (!cl) return 'Żadna komórka nie straciła co najmniej 1 pp: ubytek jest rozproszony.';
  const verdict = cl.p <= ALPHA ? 'w tym losowaniu ono też przechodzi poprawkę' : 'nie przechodzi poprawki — ubytek jest rozproszony po całej strefie';
  return `Najmasywniejsze skupisko ubytku: ${fmtCount(cl.cells.length, 'komórka', 'komórki', 'komórek')} ${zoneLoc(cl)}, masa ${fmtFixed(massShown(cl, f.diff), 2)} pp, p = ${p4(cl.p)}; ${verdict}.`;
}

// ───────────────────────────── scena ─────────────────────────────

function sceneOf(c: C): StationOpts {
  const base: StationOpts = { mode: 'pairs', before: SB, after: SA, diff: DIFF, sessions: c.reached('dane') ? REAL_LABELS : null };
  if (!c.reached('miara')) {
    if (!c.reached('udzialy')) return base;
    return { ...base, galText: `${pct1(SB[GAL])} → ${pct1(SA[GAL])}`, tarText: `${pct1(SB[TAR])} → ${pct1(SA[TAR])}` };
  }
  if (c.stepId === 'tasowanie') return { ...base, mode: 'diff', diff: EXAMPLE_DIFF, sessions: EXAMPLE, bottomText: `ten podział: ${pct1(EXAMPLE_TV)}` };
  if (c.stepId === 'skupiska' && c.extra) {
    const f = c.extra;
    const pos = topCluster(f, 1);
    const neg = topCluster(f, -1);
    const side = (zone: number): Cluster | undefined => [pos, neg].find((cl) => cl && inOneZone(cl) && clusterZone(cl) === zone);
    const g = side(GAL);
    const t = side(TAR);
    return {
      ...base, mode: 'cells', cellDiff: Array.from(f.diff),
      clusters: f.clusters.map((cl) => ({ cells: cl.cells, strong: cl.p <= ALPHA })),
      galText: g ? `${g.sign > 0 ? '+' : '−'}${fmtFixed(massShown(g, f.diff), 2)} pp` : undefined,
      tarText: t ? `${t.sign > 0 ? '+' : '−'}${fmtFixed(massShown(t, f.diff), 2)} pp` : undefined,
      galP: g ? `p = ${p4(g.p)}` : undefined,
      tarP: t ? `p = ${p4(t.p)}` : undefined,
    };
  }
  const zones = c.reached('strefy');
  return {
    ...base, mode: 'diff', galText: pp1(DIFF[GAL]), tarText: pp1(DIFF[TAR]), bottomText: `przesunięty ruch = ${pct1(E.obsJ / TOTAL)}`,
    marked: zones ? ZONE_NAMES.map((_, k) => zoneP(k).max <= ALPHA) : undefined,
    galP: zones ? `p = ${p4(zoneP(GAL).max)}` : undefined,
    tarP: zones ? `p = ${p4(zoneP(TAR).max)}` : undefined,
  };
}

// ───────────────────────────── predykcja: szum tasowań ─────────────────────────────

export const PREDICT_NOISE = '8.H6-p-szum';
const predictNoise: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NOISE,
  title: 'Ile „przesunie” sam przypadek?',
  prompt: `Tasujemy całe sesje między przed i po (${fmtInt(N_GROUP)} i ${fmtInt(N_GROUP)}) i za każdym razem liczymy przesunięty ruch od nowa. **Ile średnio wyniesie przesunięty ruch po tasowaniu?** Wpisz liczbę w procentach.`,
  input: { type: 'number', min: 0, max: 50, step: 0.1, unit: '%', format: (v) => `${fmtFixed(v, 1)}%` },
  hints: [
    'Po tasowaniu w każdej grupie są przypadkowi gracze, a gracze różnią się upodobaniami.',
    'Przesunięty ruch to połowa sumy wartości bezwzględnych — różnice nie znoszą się, więc wynik nigdy nie jest ujemny.',
    'Dwanaście sesji to mało: losowe różnice udziałów stref są rzędu kilku punktów procentowych, a połowa ich sumy — kilka do kilkunastu procent.',
  ],
  explanation: `Bez żadnej zmiany mapy dwóch losowych grup po ${fmtInt(N_GROUP)} sesji i tak się różnią, bo każda sesja to gracz z własnymi upodobaniami. Przesunięty ruch zbiera te różnice i nigdy nie spada poniżej zera.`,
  reveal: (answer) => {
    const truth = 100 * E.meanTv;
    const g = Number(answer);
    const verdict = verdictOf(g, truth, 1, 3, [0, (100 * E.obsJ) / TOTAL]);
    const comment =
      Math.abs(g) <= 0.5
        ? 'Zero byłoby, gdyby mapy grup były identyczne. Ale grupy to przypadkowi gracze z różnymi upodobaniami, a wartość bezwzględna nie pozwala różnicom się znosić.'
        : verdict === 'trafione'
          ? `Dobre wyczucie szumu: przy ${fmtInt(N_GROUP)} sesjach na grupę sam przypadek „przesuwa” sporo ruchu.`
          : `Średnio ze wszystkich ${fmtInt(E.splits)} podziałów: ${fmtFixed(truth, 1)}%. Tyle wynosi szum, z którym porównujemy nasz wynik.`;
    return { truthText: `${fmtFixed(truth, 1)}%`, verdict, comment };
  },
  samples: { correct: Math.round(1000 * E.meanTv) / 10, wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const shareFormula = (zone: number, counts: number[], when: string, tag: string): LiveFormula =>
  formula(pctTerm(`udział: ${ZONE_NAMES[zone]} ${when}`, counts[zone] / TOTAL, 1, tag), [term(`próbki w strefie ${when}`, counts[zone], 0), '/', term(`wszystkie próbki grupy ${when}`, TOTAL, 0)]);

const steps: Array<CardStep<Data, PermScan>> = [
  {
    id: 'dane', stage: 'pytanie', title: 'Pytanie i dane wejściowe',
    what: () => {
      const chi = chiSamples();
      return `Porównujemy ${fmtCount(N_GROUP, 'sesję', 'sesje', 'sesji')} sprzed wdrożenia i ${fmtInt(N_GROUP)} po. Każda sesja to ${fmtInt(SAMPLES)} próbek pozycji: która strefa co ${fmtInt(SAMPLE_EVERY_S)} s przez ${fmtInt(MINUTES)} minut. Na górze sceny — ${fmtInt(SESSIONS)} klocki-sesje. Szary odczyt, który analityk zrobiłby odruchowo: chi-kwadrat tabeli „okres × strefa” ze wszystkich ${fmtInt(SESSIONS * SAMPLES)} próbek daje ${fmtFixed(chi.statistic, 1)} przy ${fmtInt(chi.df ?? 0)} stopniach swobody, p = ${fmtSci(chi.pValue)}.`;
    },
    why: `Ta liczba traktuje każdą z ${fmtInt(SESSIONS * SAMPLES)} próbek jak osobnego, niezależnego gracza. A ${fmtInt(SAMPLES)} próbek jednej sesji to jeden gracz z jego upodobaniami: kto lubi Galerię, spędza tam wiele próbek z rzędu (zob. 5.8). Próbki jednej sesji nie są niezależne, więc [[jednostka analizy]] to sesja — mamy ${fmtCount(SESSIONS, 'obserwację', 'obserwacje', 'obserwacji')}, nie ${fmtInt(SESSIONS * SAMPLES)}.`,
    formulas: () => [formula(term('próbki razem', SESSIONS * SAMPLES, 0), [term('sesje', SESSIONS, 0), '×', term('próbki na sesję', SAMPLES, 0)], 'Niezależnych obserwacji jest tyle, ile sesji.')],
  },
  {
    id: 'udzialy', stage: 'miara', title: 'Mapy udziałów',
    what: `Każdą grupę zamieniamy na [[mapa udziałów|mapę udziałów]] (normalized density map): udział strefy = próbki w strefie / wszystkie próbki grupy. Galeria: ${fmtInt(CB[GAL])} / ${fmtInt(TOTAL)} = ${pct1(SB[GAL])} przed i ${fmtInt(CA[GAL])} / ${fmtInt(TOTAL)} = ${pct1(SA[GAL])} po. Taras: ${fmtInt(CB[TAR])} / ${fmtInt(TOTAL)} = ${pct1(SB[TAR])} przed i ${fmtInt(CA[TAR])} / ${fmtInt(TOTAL)} = ${pct1(SA[TAR])} po. Na scenie niebieski słupek to udział przed, pomarańczowy — po.`,
    why: `Grupy mogą mieć różnie długie sesje i różną liczbę sesji: surowe liczby próbek nie dają się wtedy porównać, udziały tak. Tu każda sesja ma ${fmtInt(SAMPLES)} próbek, więc udział z sumy jest równy średniej z udziałów sesji.`,
    formulas: () => [shareFormula(GAL, CB, 'przed', 'galeria'), shareFormula(GAL, CA, 'po', 'galeria'), shareFormula(TAR, CB, 'przed', 'taras'), shareFormula(TAR, CA, 'po', 'taras')],
    caption: 'Niebieskie słupki — udział strefy przed, pomarańczowe — po.',
  },
  {
    id: 'miara', stage: 'miara', title: 'Miara: przesunięty ruch',
    what: `Odejmujemy mapy strefa po strefie: różnica = udział po − udział przed, w [[punkt procentowy|punktach procentowych]] (pp). Galeria (${fmtInt(CA[GAL])} − ${fmtInt(CB[GAL])}) / ${fmtInt(TOTAL)} → ${pp1(DIFF[GAL])}, Taras (${fmtInt(CA[TAR])} − ${fmtInt(CB[TAR])}) / ${fmtInt(TOTAL)} → ${pp1(DIFF[TAR])}; pozostałe strefy zmieniają się najwyżej o ${fmtFixed(100 * Math.max(...OTHERS.map((k) => Math.abs(DIFF[k]))), 1)} pp. Suma |różnic| = suma |próbki po − próbki przed| / ${fmtInt(TOTAL)} = ${fmtInt(ABS_COUNTS)} / ${fmtInt(TOTAL)} = ${pct1(ABS_COUNTS / TOTAL)}. [[przesunięty ruch|Przesunięty ruch]] (total variation distance) = połowa sumy |udział po − udział przed| = 0,5 × ${fmtFixed((100 * ABS_COUNTS) / TOTAL, 1)} = ${pct1(ABS_COUNTS / TOTAL / 2)}.`,
    why: 'Czytanie: tyle procent czasu trzeba by przestawić między strefami, żeby mapa „przed” stała się mapą „po”. Połowa, bo każdy przeniesiony procent liczy się dwa razy: raz tam, skąd ubył, raz tam, gdzie przybył. Jedna liczba na całą mapę to jeden test zamiast sześciu.',
    formulas: () => [
      formula(pctTerm('suma |różnic udziałów|', ABS_COUNTS / TOTAL, 1), [term('suma |próbki po − próbki przed|', ABS_COUNTS, 0), '/', term('próbki grupy', TOTAL, 0)]),
      formula(pctTerm('przesunięty ruch', ABS_COUNTS / TOTAL / 2, 1, 'tv'), [term('połowa', 0.5, 1), '×', term('suma |różnic udziałów| [%]', (100 * ABS_COUNTS) / TOTAL, 1)]),
    ],
    caption: 'Słupek w górę (pomarańczowy) — po więcej; pod podłogę (niebieski) — po mniej.',
  },
  {
    id: 'tasowanie', stage: 'symulacja', title: 'Świat bez zmiany: tasowanie sesji', predict: predictNoise,
    what: (c) => {
      const sim = c.sim;
      const mean = sim ? sim.values.reduce((a, b) => a + b, 0) / sim.values.length : NaN;
      return `Sceptyk mówi: „build nic nie zmienił; etykiety przed i po są bez znaczenia” — to [[hipoteza zerowa]] (zob. 7.1). Jeśli ma rację, sesje są wymienialne: każdą mogliśmy równie dobrze nagrać przed, jak i po. Losujemy więc nowy podział CAŁYCH sesji, ${fmtInt(N_GROUP)} i ${fmtInt(N_GROUP)} — klocki zmieniają kolory — i liczymy przesunięty ruch od nowa ([[tasowanie]]). Przykład na scenie: w tym podziale wyszło ${pct1(EXAMPLE_TV)}. Z ${fmtInt(RESAMPLES)} tasowań średnio ${fmtFixed(mean, 1)}%. Przy ${fmtInt(SESSIONS)} sesjach da się też przejrzeć wszystkie ${fmtInt(E.splits)} ${plural(E.splits, 'podział', 'podziały', 'podziałów')} (krzywa): średnio ${pct1(E.meanTv)}, a 95% podziałów daje mniej niż ${pct1(E.q95)}.`;
    },
    why: `Tak wygląda szum: przy ${fmtInt(N_GROUP)} sesjach na grupę różnice upodobań graczy zawsze coś „przesuwają”, nawet bez żadnej zmiany. Z tym poziomem porównujemy nasze ${pct1(E.obsJ / TOTAL)}.`,
    formulas: (c) => {
      if (!c.sim) return [];
      const s = c.sim.values.reduce((a, b) => a + b, 0);
      return [formula(term('średni przesunięty ruch z tasowań [%]', s / c.sim.values.length, 1, 'symulacja'), [term('suma wyników tasowań [%]', s, 1), '/', term('liczba tasowań', c.sim.values.length, 0)])];
    },
    caption: 'Jeden przykładowy podział: sesje z nowymi kolorami i ich mapa różnic; na dole — histogram tasowań.',
  },
  {
    id: 'p', stage: 'swiat', title: 'Wartość p',
    what: (c) => {
      const sim = c.sim!;
      return `[[wartość p|Wartość p]] to odsetek podziałów co najmniej tak skrajnych jak nasz. Z ${fmtInt(sim.values.length)} tasowań ${fmtInt(sim.extreme)} ${verbFor(sim.extreme, 'dało', 'dały', 'dało')} co najmniej ${pct1(E.obsJ / TOTAL)}, więc p = (liczba co najmniej tak skrajnych + 1) / (liczba tasowań + 1) = ${fmtInt(sim.extreme + 1)} / ${fmtInt(sim.values.length + 1)} = ${p4(sim.pValue)}. Przegląd wszystkich podziałów: ${fmtInt(E.extreme)} z ${fmtInt(E.splits)} daje co najmniej tyle, więc p dokładne = ${fmtInt(E.extreme)} / ${fmtInt(E.splits)} = ${p4(E.pExact)}.`;
    },
    why: `Wynik jest nietypowy dla świata bez zmiany: tylko ${fmtPct(E.pExact, 1)} podziałów daje tyle co my. Ale p = ${fmtFixed(E.pExact, 3)}, nie ${fmtOrder(chiSamples().pValue)} — tyle mówi ${fmtInt(SESSIONS)} graczy, a nie ${fmtInt(SESSIONS * SAMPLES)} niezależnych próbek.`,
    formulas: (c) => {
      const out: LiveFormula[] = [];
      if (c.sim) out.push(formula(term('wartość p z tasowań', c.sim.pValue, 4, 'symulacja'), [term('(tasowania co najmniej tak skrajne + 1)', c.sim.extreme + 1, 0), '/', term('(tasowania + 1)', c.sim.values.length + 1, 0)]));
      out.push(formula(term('wartość p dokładna', E.pExact, 4, 'p'), [term('podziały co najmniej tak skrajne', E.extreme, 0), '/', term('wszystkie podziały', E.splits, 0)]));
      return out;
    },
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'strefy', stage: 'efekt', title: 'Gdzie: poprawka maksimum',
    what: `Gdzie ruch się zmienił? Każda strefa ma swoją różnicę, ale sześć stref to sześć testów naraz — [[problem wielokrotnych porównań]] (zob. 7.8). Dlatego w każdym podziale zapamiętujemy NAJWIĘKSZĄ |różnicę| z sześciu stref, a p strefy = odsetek podziałów, w których największa |różnica| na mapie ≥ |różnica tej strefy|. To [[poprawka maksimum]] (max-statistic correction). Galeria ${pp1(DIFF[GAL])}: p bez poprawki ${p4(zoneP(GAL).unc)}, z poprawką ${p4(zoneP(GAL).max)}. Taras ${pp1(DIFF[TAR])}: ${p4(zoneP(TAR).unc)} bez poprawki, ${p4(zoneP(TAR).max)} z poprawką. Pozostałe strefy: p z poprawką co najmniej ${fmtFixed(restMinP, 2)}. Obrys na scenie — strefy z p z poprawką ≤ ${fmtPct(ALPHA)}.`,
    why: `Poprawka chroni całą mapę naraz: w świecie bez zmiany najwyżej ${fmtPct(ALPHA)} podziałów dałoby JAKĄKOLWIEK strefę z p z poprawką ≤ ${fmtPct(ALPHA)}. Galeria i Taras przechodzą nawet tę surową miarę, więc nie są przypadkowym „trafieniem” jednej z sześciu prób.`,
    formulas: () =>
      [GAL, TAR].map((k) =>
        formula(term(`p z poprawką maksimum: ${ZONE_NAMES[k]}`, zoneP(k).max, 4, k === GAL ? 'galeria' : 'taras'), [term(`podziały z największą |różnicą| ≥ ${fmtFixed(100 * Math.abs(DIFF[k]), 1)} pp`, zoneP(k).maxCount, 0), '/', term('wszystkie podziały', E.splits, 0)]),
      ),
  },
  {
    id: 'skupiska', stage: 'efekt', title: 'Drobna mapa: poprawka skupiskowa',
    apply: (c) => fineScan(c.data, c.env.rng(STREAM_GRID_PERM)),
    what: (c) => {
      const f = c.extra!;
      const unc = f.pUnc.filter((p) => p <= ALPHA).length;
      const mx = f.pMax.filter((p) => p <= ALPHA).length;
      return `Teraz drobniej: Galeria i Taras w komórkach ${fmtInt(CELL_M)} × ${fmtInt(CELL_M)} m — ${fmtCount(FINE_CELLS.length, 'komórka', 'komórki', 'komórek')} (próbki stref rozdzielone na komórki w tym losowaniu). Z ${fmtInt(f.resamples)} tasowań: bez poprawki p ≤ ${fmtPct(ALPHA)} ma ${fmtCount(unc, 'komórka', 'komórki', 'komórek')}, z poprawką maksimum — ${fmtInt(mx)}; przy tylu komórkach jest ona bardzo surowa. Pomysł: prawdziwa zmiana zwykle obejmuje kilka sąsiednich komórek. Komórki z |różnicą| ≥ ${fmtInt(100 * CLUSTER_THRESHOLD)} pp i tym samym znakiem łączymy w skupiska; [[masa skupiska]] (cluster mass) = suma |różnic| w jego komórkach. Masę porównujemy z NAJWIĘKSZĄ masą skupiska z każdego tasowania — to [[poprawka skupiskowa]] (cluster-based correction). ${growthSentence(f)} ${lossSentence(f)}`;
    },
    why: `Skupiska wyłapują zwarty obszar zmiany nawet przy setkach komórek, bez utraty mocy, jaką daje poprawka maksimum na pojedynczych komórkach. Próg ${fmtInt(100 * CLUSTER_THRESHOLD)} pp ustalamy przed obejrzeniem mapy.`,
    formulas: (c) => {
      const f = c.extra;
      const cl = f ? topCluster(f, 1) : undefined;
      if (!f || !cl) return [];
      const parts = cl.cells.flatMap((i, j) => [...(j > 0 ? ['+'] : []), term(`|różnica komórki ${j + 1}| [pp]`, cellPp(f.diff[i]), 2)]);
      return [formula(term('masa skupiska wzrostu [pp]', massShown(cl, f.diff), 2, 'skupisko'), parts)];
    },
    caption: `Komórki ${fmtInt(CELL_M)} × ${fmtInt(CELL_M)} m; obrys — skupisko, mocny — istotne po poprawce.`,
  },
  {
    id: 'odpowiedz', stage: 'odpowiedz', title: 'Wielkość efektu i odpowiedź',
    what: (c) => {
      const f = c.extra;
      const pos = f ? topCluster(f, 1) : undefined;
      const neg = f ? topCluster(f, -1) : undefined;
      const viewpoint = pos && pos.p <= ALPHA && southCells(pos) > 0 && inOneZone(pos) && clusterZone(pos) === TAR
        ? `Na drobnej mapie przyrost skupia się na południowym końcu Tarasu, przy nowym punkcie widokowym (skupisko, p = ${p4(pos.p)}).`
        : 'Na drobnej mapie w tym losowaniu przyrost nie tworzy istotnego skupiska przy punkcie widokowym.';
      const loss = neg && neg.p <= ALPHA ? 'Ubytek w Galerii w tym losowaniu też tworzy istotne skupisko.' : 'Ubytek w Galerii jest rozproszony po całej strefie.';
      return `Przesunięty ruch ${pct1(E.obsJ / TOTAL)}, a sam szum tasowań daje średnio ${pct1(E.meanTv)} — miara jest zawyżona przez szum (w mechanizmie, z którego pochodzą dane, prawdziwy przesunięty ruch to ${fmtInt(MECH_TV)}%). Galeria ${pp1(DIFF[GAL])}, Taras ${pp1(DIFF[TAR])}. Odpowiedź: ruch przeniósł się z Galerii na Taras (p = ${fmtFixed(E.pExact, 3)} z tasowania sesji; z poprawką maksimum Galeria ${p4(zoneP(GAL).max)}, Taras ${p4(zoneP(TAR).max)}). ${viewpoint} ${loss}`;
    },
    why: 'Przyczynowość „build → ruch” wymaga jeszcze sprawdzenia, czy skład sesji się nie zmienił (pora dnia, sprzęt) — zadanie 3 i lekcja o porównaniach przed/po (zob. 11.11). Raport podaje miarę, szum z tasowań i różnice stref, nie samą wartość p.',
  },
];

// ───────────────────────────── świat bez zmiany ─────────────────────────────

const nullDist: ContinuousNull = {
  kind: 'continuous',
  name: () => `wszystkie ${fmtInt(E.splits)} ${plural(E.splits, 'podział', 'podziały', 'podziałów')} sesji`,
  short: () => 'wszystkie podziały',
  axisTitle: 'przesunięty ruch [%]',
  statLabel: 'przesunięty ruch',
  tails: 'greater',
  digits: 1,
  showFrom: 'tasowanie',
  domain: () => NULL_DOMAIN,
  pdf: (x) => exactPdf(x),
};

export default buildTestCard<Data, PermScan>({
  id: '8.H6',
  title: 'Taras po przebudowie — czy ruch naprawdę się przeniósł?',
  cardName: 'dwie mapy gęstości',
  level: 'rdzeń',
  requires: ['7.1'],
  defaultSeed: LESSON_SEED,
  question: `W buildzie ${BUILD_AFTER} przebudowano Taras: na jego południowym końcu powstał punkt widokowy. Porównujemy ${fmtCount(N_GROUP, 'sesję', 'sesje', 'sesji')} sprzed wdrożenia i ${fmtInt(N_GROUP)} po; z każdej ${fmtInt(SAMPLES)} próbek pozycji (co ${fmtInt(SAMPLE_EVERY_S)} s przez ${fmtInt(MINUTES)} minut). Na mapie „po” Galeria zbladła, a Taras pojaśniał: udział Galerii spadł z ${pct1(SB[GAL])} do ${pct1(SA[GAL])}, Tarasu wzrósł z ${pct1(SB[TAR])} do ${pct1(SA[TAR])}. Chi-kwadrat na ${fmtInt(SESSIONS * SAMPLES)} próbkach daje p ≈ ${fmtOrder(chiSamples().pValue)}. **Czy ruch naprawdę się przeniósł, ile go się przeniosło i dokąd?**`,
  data: (env) => lessonData(env.rng(STREAM_GRID)),
  test: mapTest,
  card: {
    pytanie: 'ruch się przeniósł?',
    dane: `${fmtInt(N_GROUP)} + ${fmtInt(N_GROUP)} sesji`,
    miara: (c) => `przesunięty ${fmtFixed(c.result.statistic, 1)}%`,
    efekt: `${fmtSigned(100 * DIFF[GAL], 1)} / ${fmtSigned(100 * DIFF[TAR], 1)} pp`,
  },
  nullDist,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie całych sesji',
    resamples: RESAMPLES,
    axis: 'null',
    draw: drawPerData((d: Data) => tvShuffleDraw(d)),
    lead: `Tasujemy całe sesje: losowo wybrane ${fmtInt(N_GROUP)} nazywamy „przed”, resztę „po”, i liczymy przesunięty ruch od nowa — patrz, jak rośnie histogram.`,
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są od siebie niezależne (różni gracze); próbki jednej sesji niezależne nie są, dlatego tasujemy całe sesje;' },
    { short: 'ten sam skład grup', text: 'bez zmiany buildu każda sesja „przed” mogłaby być sesją „po” ([[wymienialność]]) — ten sam skład graczy, pór dnia i sprzętu w obu okresach;' },
    { short: 'siatka i próg z góry', text: 'siatkę komórek i próg skupiska ustalamy przed obejrzeniem mapy.' },
  ],
  steps,
  scene: (c) => stationActors(sceneOf(c)),
  caption: 'Stacja z ukosa od południa; słupki: 1 m = 10% czasu.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
