/**
 * LEKCJA 8.C4 „Permutacyjny dla par” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.C4.md.
 *
 * Jak karta mieści się w szablonie: wynik karty (`test`) to odwracanie znaków na danych z graczem 9 z miarą z przełącznika
 * (domyślnie średnia ucinana 20% z planu analizy). Kroki 1–5 uczą algorytmu na czystej tabeli ze średnią (CLEAN_RESULT),
 * od kroku „Dowolna miara” karta przechodzi na dane z graczem 9. Histogram wszystkich układów rysuje scena autora
 * w pasie BOTTOM (rozkład szablonu: showFrom 'nigdy'); od kroku symulacji ten pas zajmuje histogram losowych odwróceń szablonu.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, ParamDef, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import {
  BEFORE,
  CLEAN_RESULT,
  DIRTY_RESULTS,
  FLIP_COUNT,
  HIST_DOMAIN,
  LAYOUTS,
  MEASURES,
  MEASURE_IDS,
  N,
  OUTLIER,
  PLANNED,
  PLAYER,
  RESAMPLES,
  STREAM_FLIP,
  T_CLEAN,
  T_DIRTY,
  TRIM,
  afterOf,
  cardTest,
  cutOf,
  detailsOf,
  flipDraw,
  flipped,
  lessonData,
  measureOf,
  meanOf,
  pickFlips,
  sumOf,
  tieEps,
  type Data,
  type MeasureId,
} from './model';
import { diffRow, histActors, measureTable, topBand } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

export interface Extra {
  flips: number[];
}
type C = CardCtx<Data, Extra>;

export const STEP_IDS = ['dane', 'sceptyk', 'odwrocenie', 'swiaty', 'uklady', 'miary', 'symulacja', 'zalozenia', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_IDS)[number]): number => STEP_IDS.indexOf(id) + 1;
/** Przykład „setek par” w tekście kroku 5. */
const BIG_PAIRS = 200;
const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
const m4 = (x: number): string => fmtNum(x, 4);
const p4 = (p: number): string => fmtFixed(p, 4);
const d1 = (x: number): string => fmtFixed(x, 1);

/** Liczby karty tak, jak je pokazujemy: kroki 1–5 — czysta tabela i średnia; od kroku „miary” — gracz 9 i miara z przełącznika. */
export function nums(c: { data: Data; result: TestResult; reached: (k: string) => boolean }) {
  const dirty = c.reached('miary');
  const measure: MeasureId = dirty ? c.data.measure : 'srednia';
  const diffs = dirty ? c.data.dirty : c.data.clean;
  const r = dirty ? c.result : CLEAN_RESULT;
  const det = detailsOf(r);
  const sum = sumOf(diffs);
  return { dirty, measure, diffs, r, dist: det.distribution, extreme: det.extreme, p: r.pValue, stat: r.statistic, sum, eps: tieEps(diffs) };
}

/** Indeksy par, których miara nie bierze pod uwagę (ucinana: po `cut` z każdego końca; mediana: wszystkie poza środkowymi). */
export function droppedOf(diffs: readonly number[], m: MeasureId): number[] {
  const order = diffs.map((d, i) => ({ d, i })).sort((a, b) => a.d - b.d || a.i - b.i).map((e) => e.i);
  const n = diffs.length;
  const keep = m === 'ucinana' ? n - 2 * cutOf(n, TRIM) : m === 'mediana' ? 2 - (n % 2) : n;
  const cut = (n - keep) / 2;
  return order.filter((_, k) => k < cut || k >= n - cut);
}

/** Rachunek ucinanej słownie: wartości środkowe w kolejności rosnącej. */
export function trimmedParts(diffs: readonly number[]): { kept: number[]; dropLow: number[]; dropHigh: number[]; cut: number; total: number } {
  const s = [...diffs].sort((a, b) => a - b);
  const cut = cutOf(s.length, TRIM);
  const kept = s.slice(cut, s.length - cut);
  return { kept, dropLow: s.slice(0, cut), dropHigh: s.slice(s.length - cut), cut, total: sumOf(kept) };
}
const signedList = (xs: readonly number[]): string => xs.map((v, i) => (i === 0 ? d1(v) : v < 0 ? ` − ${d1(-v)}` : ` + ${d1(v)}`)).join('');

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (diffs: readonly number[], label = 'średnia różnic', sumLabel = 'suma różnic'): LiveFormula =>
  formula(term(label, meanOf(diffs), 2, 'miara'), [term(sumLabel, sumOf(diffs), 1), '/', term('liczba par', diffs.length, 0)]);

const pFormula = (extreme: number, p: number): LiveFormula =>
  formula(term('wartość p', p, 4, 'p'), [term('układy co najmniej tak skrajne', extreme, 0, 'ogon'), '/', term('wszystkie układy', LAYOUTS, 0)]);

function trimFormula(diffs: readonly number[]): LiveFormula {
  const t = trimmedParts(diffs);
  return formula(term(MEASURES.ucinana.name, t.total / t.kept.length, 4, 'miara'), [term('suma środkowych różnic', t.total, 1), '/', term('liczba środkowych', t.kept.length, 0)]);
}

const measureFormula = (diffs: readonly number[], m: MeasureId): LiveFormula[] =>
  m === 'ucinana' ? [trimFormula(diffs)] : m === 'srednia' ? [formula(term('średnia', meanOf(diffs), 4, 'miara'), [term('suma różnic', sumOf(diffs), 1), '/', term('liczba par', diffs.length, 0)])] : [];

// ───────────────────────────── predykcja przed krokiem „swiaty” ─────────────────────────────

export const PREDICT_WORLDS = '8.C4-p-swiaty';
export function worldsVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(a - LAYOUTS) < 0.5) return 'trafione';
  if (Math.abs(a - 2 * N) < 0.5 || Math.abs(a - N * N) < 0.5) return 'daleko'; // nazwane pomyłki: 12 × 2 i 12 × 12
  if (Math.abs(a - LAYOUTS / 2) < 0.5 || Math.abs(a - LAYOUTS * 2) < 0.5) return 'blisko'; // podwajanie o jeden raz za mało / za dużo
  return 'daleko';
}

const predictWorlds: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WORLDS,
  title: 'Ile jest światów sceptyka',
  prompt: `Każdą z ${fmtInt(N)} różnic można zostawić albo odwrócić, niezależnie od pozostałych. **Na ile sposobów można ustawić znaki ${fmtInt(N)} różnic?**`,
  input: { type: 'number', min: 1, max: 100_000, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Zacznij od dwóch różnic, potem trzech: ile układów wychodzi?',
    'Każda kolejna różnica dokłada dwie możliwości do każdego dotychczasowego układu.',
    `2 × 2 × … × 2, tyle razy, ile jest różnic (${fmtInt(N)}).`,
  ],
  explanation: 'Każda różnica podwaja liczbę układów, więc układów jest 2 do potęgi liczby par.',
  reveal: (answer) => {
    const a = Number(answer);
    const verdict = worldsVerdict(a);
    const comment =
      verdict === 'trafione'
        ? 'Tak: każda różnica podwaja liczbę układów.'
        : Math.abs(a - 2 * N) < 0.5 || Math.abs(a - N * N) < 0.5
          ? 'Znaki nie dodają się ani nie mnożą przez liczbę par: każda kolejna różnica podwaja wszystkie dotychczasowe układy.'
          : `Dobry kierunek, ale policz podwojenia jeszcze raz: ${fmtInt(N)} różnic to ${fmtInt(N)} podwojeń.`;
    return { truthText: fmtInt(LAYOUTS), verdict, comment };
  },
  samples: { correct: LAYOUTS, wrong: 2 * N },
};

// ───────────────────────────── scena ─────────────────────────────

/** Czy krok 3 pokazuje swoje odwrócenie (tylko na swoim ekranie). */
const flipsShown = (c: C): number[] => (c.stepId === 'odwrocenie' && c.extra ? c.extra.flips : []);

function sceneOf(c: C, o: { flip?: number; grow?: number } = {}): ActorSpec[] {
  const k = nums(c);
  const flips = c.extra?.flips ?? [];
  const actors: ActorSpec[] = [];
  // TOP
  if (!k.dirty) {
    const t = o.flip ?? (flipsShown(c).length > 0 ? 1 : 0);
    const after = afterOf(k.diffs);
    const show = t > 0 ? flips : [];
    actors.push(...topBand(BEFORE.map((b, i) => (show.includes(i) ? b + (after[i] - b) * t : b)), after.map((a, i) => (show.includes(i) ? a + (BEFORE[i] - a) * t : a))));
  } else {
    actors.push(
      measureTable(
        MEASURE_IDS.map((m) => ({ name: MEASURES[m].name, value: m4(DIRTY_RESULTS[m].statistic), p: p4(DIRTY_RESULTS[m].pValue), selected: m === k.measure })),
        1,
      ),
    );
  }
  // MIDDLE
  const t = o.flip ?? (flipsShown(c).length > 0 ? 1 : 0);
  const sign = (i: number): number => (t > 0 && flips.includes(i) ? 1 - 2 * t : 1);
  const shown = k.diffs.map((d, i) => d * sign(i));
  const marker = k.dirty ? k.stat : meanOf(shown);
  const label = k.dirty ? MEASURES[k.measure].short : t > 0 ? 'nowa średnia' : 'średnia';
  actors.push(
    ...diffRow(shown, {
      marker,
      big: Math.max(...k.diffs),
      muted: k.dirty ? droppedOf(k.diffs, k.measure) : [],
      marked: t > 0 ? flips : [],
      title: 'po − przed (ms)',
      summary: `${label} = ${k.dirty ? m4(marker) : fmtFixed(marker, 2)}`,
    }),
  );
  // BOTTOM (od kroku symulacji niewidoczny: pas zajmuje histogram szablonu)
  if (c.reached('odwrocenie')) {
    const base = { domain: HIST_DOMAIN, obs: k.stat, eps: k.eps, opacity: c.reached('symulacja') ? 0 : 1 };
    if (c.stepId === 'odwrocenie' || o.flip !== undefined) {
      const one = meanOf(flipped(k.diffs, flips));
      actors.push(...histActors([one], { ...base, count: t >= 1 ? 1 : 0, peak: 8, title: 'jeden świat sceptyka', axisTitle: 'średnia różnic w świecie (ms)', note: t >= 1 ? `w tym świecie: ${ms2(one)}` : '' }));
    } else {
      const count = o.grow !== undefined ? Math.round(LAYOUTS * o.grow) : c.reached('uklady') ? LAYOUTS : 0;
      const title = `${fmtInt(LAYOUTS)} układów znaków: ${MEASURES[k.measure].name}`;
      const note = count < LAYOUTS ? `${fmtInt(count)} z ${fmtInt(LAYOUTS)} układów` : `p = ${fmtInt(k.extreme)} / ${fmtInt(LAYOUTS)} = ${p4(k.p)}`;
      actors.push(...histActors(c.reached('symulacja') ? [] : k.dist, { ...base, count, title, axisTitle: `${MEASURES[k.measure].name} w świecie (ms)`, note }));
    }
  }
  return actors;
}

// ───────────────────────────── kroki ─────────────────────────────

const ASSUMPTIONS = [
  { short: 'pary niezależne', text: 'pary (gracze) są niezależne — jeden wiersz na gracza;' },
  {
    short: 'symetria w parze',
    text: '[[wymienialność]] w parze: przy braku efektu „przed” i „po” tego samego gracza mogą się zamienić, więc różnice rozkładają się symetrycznie wokół zera; tego nie ma, gdy drugi pomiar jest zawsze późniejszy, a coś zmienia się z czasem u wszystkich (uczenie się trasy, nowy sterownik) — pułapka 2;',
  },
  { short: 'miara z góry', text: 'miara ustalona przed obejrzeniem danych; wybór miary po wyniku to [[ogród rozwidlających się ścieżek]] (pułapka 1).' },
];

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c);
      return `Najpierw tabela z 8.C1, bez przycięć: ${fmtInt(N)} graczy Areny, u każdego różnica po − przed (środkowy pas). Miara: średnia różnic = suma różnic / liczba par = ${d1(k.sum)} / ${fmtInt(N)} = ${ms2(meanOf(k.diffs))}. Dla porównania: [[test t dla par]] dał na tych liczbach p = ${p4(T_CLEAN.pValue)} (zob. 8.C1).`;
    },
    why: `Algorytm poznajemy na danych, dla których znamy już wynik testu t. Potem przejdziemy do danych z przycięciami gracza ${fmtInt(PLAYER + 1)} i do miary z planu analizy.`,
    formulas: (c) => [meanFormula(nums(c).diffs)],
    emphasize: () => ['nitki', 'miara'],
  },
  {
    id: 'sceptyk',
    stage: 'swiat',
    title: 'Sceptyk',
    what: 'Sceptyk mówi: „Build nic nie zmienił. Wtedy u każdego gracza pomiar «przed» mógł równie dobrze wyjść «po» i odwrotnie — zamiana etykiet w parze zmienia tylko znak różnicy”. To [[odwracanie znaków]] (sign-flipping): świat bez efektu dla [[dane sparowane|danych sparowanych]], w którym każdą różnicę niezależnie zostawiamy albo odwracamy jej znak, z szansą ½. W odróżnieniu od [[test permutacyjny|testu permutacyjnego]] grup (zob. 7.1) nie mieszamy graczy między sobą: para zostaje parą.',
    why: `Sceptyk tasuje tylko to, co jego zdaniem jest wymienne: dwa pomiary tego samego gracza. Gracze różnią się między sobą (od ${d1(Math.min(...BEFORE))} do ${d1(Math.max(...BEFORE))} ms przed buildem); mieszanie ich dodałoby szum, którego w parach nie ma.`,
    formulas: () => [],
    emphasize: () => ['nitki'],
  },
  {
    id: 'odwrocenie',
    stage: 'miara',
    title: 'Jedno odwrócenie ręcznie',
    what: (c) => {
      const k = nums(c);
      const flips = c.extra?.flips ?? [];
      const nd = flipped(k.diffs, flips);
      return `Losujemy ${fmtCount(FLIP_COUNT, 'gracza', 'graczy', 'graczy')} (w tym losowaniu: ${fmtList(flips.map((i) => fmtInt(i + 1)))}). U nich klocki „przed” i „po” zamieniają się miejscami, a różnice zmieniają znak. Nowa średnia = nowa suma / liczba par = ${d1(sumOf(nd))} / ${fmtInt(N)} = ${ms2(meanOf(nd))} (prawdziwa: ${ms2(k.stat)}).`;
    },
    why: (c) => {
      const away = Math.abs(meanOf(flipped(nums(c).diffs, c.extra?.flips ?? [])));
      const ask = 'Pytanie brzmi: jak często świat sceptyka odjeżdża od zera co najmniej tak daleko jak dane.';
      return away < 0.005
        ? `Miara testowa to ta sama średnia, liczona w każdym świecie sceptyka. W tym świecie średnia wyszła dokładnie ${fmtFixed(0, 2)} ms, a w innych losowaniach sam przypadek odsuwa ją od zera. ${ask}`
        : `Miara testowa to ta sama średnia, liczona w każdym świecie sceptyka. Sam przypadek daje średnie różne od zera; w tym świecie ${fmtFixed(away, 2)} ms od zera wobec ${fmtFixed(Math.abs(nums(c).stat), 2)} ms naprawdę. ${ask}`;
    },
    formulas: (c) => [meanFormula(flipped(nums(c).diffs, c.extra?.flips ?? []), 'nowa średnia', 'nowa suma różnic')],
    apply: (c) => ({ flips: pickFlips(c.env.rng(STREAM_FLIP)) }),
    animate: {
      duration: 2,
      lead: 'Losujemy graczy, u których zamieniamy „przed” i „po”.',
      frame: (_prev, next, t) => sceneOf(next, { flip: ease(t) }),
    },
    emphasize: () => ['miara', 'nitki'],
  },
  {
    id: 'swiaty',
    stage: 'swiat',
    title: 'Ile jest światów',
    predict: predictWorlds,
    what: `Każda z ${fmtInt(N)} różnic ma dwa znaki: zostaje albo się odwraca. Dwie różnice dają 2 × 2 = 4 układy, trzy — 8, a każda kolejna podwaja liczbę: 2 × 2 × … × 2 (${fmtInt(N)} razy) = 2 do potęgi ${fmtInt(N)} = ${fmtInt(LAYOUTS)} (zob. 2.8). Jeden z nich to układ prawdziwy, bez żadnego odwrócenia.`,
    why: `Przy ${fmtInt(N)} parach komputer przechodzi wszystkie światy w ułamku sekundy, więc wartość p można policzyć dokładnie, bez losowania.`,
    formulas: () => [formula(term('liczba układów', LAYOUTS, 0), [term(`układy dla ${fmtInt(N - 1)} par`, LAYOUTS / 2, 0), '×', term('znaki ostatniej pary', 2, 0)])],
  },
  {
    id: 'uklady',
    stage: 'swiat',
    title: 'Wszystkie układy i wartość p',
    what: (c) => {
      const k = nums(c);
      return `Komputer przechodzi wszystkie ${fmtInt(LAYOUTS)} układów i w każdym liczy średnią. Histogram to [[rozkład permutacyjny]] średniej w świecie bez efektu. Co najmniej ${ms2(Math.abs(k.stat))} od zera, w którąkolwiek stronę, leży ${fmtCount(k.extreme, 'układ', 'układy', 'układów')} (pomarańczowe). [[Wartość p]] = liczba co najmniej tak skrajnych / liczba wszystkich układów = ${fmtInt(k.extreme)} / ${fmtInt(LAYOUTS)} = ${p4(k.p)}. Test t dla par dał ${p4(T_CLEAN.pValue)}: ten sam wniosek.

To [[test permutacyjny dla par]] (paired permutation test, sign-flip test). Przy setkach par układów jest za dużo (2 do potęgi ${fmtInt(BIG_PAIRS)}); wtedy losujemy np. ${fmtInt(RESAMPLES)} odwróceń i liczymy p = (skrajne + 1) / (odwrócenia + 1), jak w teście permutacyjnym (zob. 7.1) — zrobimy to w kroku ${stepNo('symulacja')}.`;
    },
    why: 'Ten sam przepis co w teście permutacyjnym (zob. 7.1): przestaw etykiety, policz miarę, zobacz, gdzie leży prawdziwa; inny jest tylko świat bez efektu: znaki w parach zamiast etykiet grup. Bez „+1”, bo prawdziwy układ jest już wśród policzonych (zob. 8.B1).',
    formulas: (c) => [pFormula(nums(c).extreme, nums(c).p)],
    animate: {
      duration: 4,
      lead: 'Układy znaków spadają na histogram porcjami.',
      frame: (_prev, next, t) => sceneOf(next, { grow: t * t }),
    },
    emphasize: () => ['ogon', 'wynik', 'p'],
  },
  {
    id: 'miary',
    stage: 'efekt',
    title: 'Dowolna miara',
    controls: ['miara'],
    what: (c) => {
      const k = nums(c);
      const t = trimmedParts(k.diffs);
      const R = DIRTY_RESULTS;
      const head =
        k.measure === PLANNED
          ? 'Przełącznik „miara” pod sceną wybiera liczbę liczoną w każdym świecie; algorytm się nie zmienia.'
          : `Przełącznik „miara” stoi na „${MEASURES[k.measure].name}”: scena i karta pokazują tę miarę, a plan analizy mówi o średniej ucinanej.`;
      return `Przechodzimy do danych z 8.C2: gracz ${fmtInt(PLAYER + 1)} ma różnicę ${fmtSigned(OUTLIER, 1)} ms. ${head} Tabela u góry, z tych samych ${fmtInt(LAYOUTS)} układów: średnia ${m4(R.srednia.statistic)} ms, p = ${p4(R.srednia.pValue)}; mediana ${m4(R.mediana.statistic)} ms, p = ${p4(R.mediana.pValue)}; ${MEASURES.ucinana.name} ${m4(R.ucinana.statistic)} ms, p = ${p4(R.ucinana.pValue)}.

[[Średnia ucinana]] ${fmtPct(TRIM)}: z każdego końca odcinamy część całkowitą z ${fmtNum(TRIM, 1)} × ${fmtInt(N)} = ${fmtNum(TRIM * N, 1)}, czyli ${fmtInt(t.cut)} różnice — odrzucamy ${fmtList(t.dropLow.map(d1))} oraz ${fmtList(t.dropHigh.map((v) => fmtSigned(v, 1)))}. Zostaje (${signedList(t.kept)}) / ${fmtInt(t.kept.length)} = ${d1(t.total)} / ${fmtInt(t.kept.length)} = ${m4(t.total / t.kept.length)} ms.`;
    },
    why: `Test odpowiada na pytanie o tę miarę, którą liczy: wybór miary to wybór pytania. Średnia pyta o łączny zysk czasu (z przycięciami gracza ${fmtInt(PLAYER + 1)}), mediana i średnia ucinana — o typową zmianę gracza. Dlatego miarę wpisuje się do planu, zanim zobaczy się dane.`,
    formulas: (c) => {
      const k = nums(c);
      return [...measureFormula(k.diffs, k.measure), pFormula(k.extreme, k.p)];
    },
    emphasize: () => ['miara', 'ogon'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Losowe odwrócenia',
    what: (c) => {
      const sim = c.sim;
      const k = nums(c);
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Teraz tak, jak przy setkach par: ${fmtInt(sim.values.length)} razy losujemy znaki różnic (każdy z szansą ½) i liczymy ${MEASURES[k.measure].acc}. Co najmniej tak skrajnych było ${fmtInt(sim.extreme)} (w tym losowaniu), więc p = (${fmtInt(sim.extreme)} + 1) / (${fmtInt(sim.values.length)} + 1) = ${p4(sim.pValue)} — blisko dokładnego ${p4(k.p)}.`;
    },
    why: '„+1” dolicza prawdziwy układ: losowanie go nie zawiera, a bez niego przy zerze skrajnych wyszłoby p = 0, czego żadna skończona liczba losowań nie może wykazać (zob. 7.1).',
    emphasize: () => ['symulacja'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Test jest wolny od założeń o kształcie rozkładu, nie od założeń o budowie danych.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const P = DIRTY_RESULTS[PLANNED];
      const M = DIRTY_RESULTS.srednia;
      const note = c.data.measure !== PLANNED ? `Przełącznik „miara” stoi na „${MEASURES[c.data.measure].name}”, ale odpowiedź dotyczy miary z planu. ` : '';
      return `${note}Według miary z planu (${MEASURES[PLANNED].name}) czas klatki gracza spadł o ok. ${fmtNum(Math.abs(P.statistic), 2)} ms: wynik ${m4(P.statistic)} ms, p = ${fmtInt(detailsOf(P).extreme)} / ${fmtInt(LAYOUTS)} = ${p4(P.pValue)} (wszystkie układy policzone dokładnie). Do raportu idzie też średnia (${m4(M.statistic)} ms, p = ${p4(M.pValue)}) jako opis „z przycięciami” i osobne zdanie o graczu ${fmtInt(PLAYER + 1)} (${fmtSigned(OUTLIER, 1)} ms) — bez zmiany miary po obejrzeniu wyników.`;
    },
    why: `Każdy test odpowiada na pytanie o swoją miarę: test t dla par na tych danych daje p = ${p4(T_DIRTY.pValue)}, bo liczy średnią. To porównanie przed/po: zanim przypiszesz zmianę buildowi, przejdź zagrożenia takich porównań (zob. 11.4).`,
    formulas: () => {
      const P = DIRTY_RESULTS[PLANNED];
      return [trimFormula(lessonData(PLANNED).dirty), pFormula(detailsOf(P).extreme, P.pValue)];
    },
    emphasize: () => ['miara', 'p'],
  },
];

/** Rozkład szablonu nie jest rysowany (showFrom 'nigdy') — histogram rysuje scena autora; tu tylko nazwa i liczby do ściągi. */
const NULL: DiscreteNull = {
  kind: 'discrete',
  name: () => `miara we wszystkich ${fmtInt(LAYOUTS)} układach znaków`,
  short: () => 'odwracanie znaków',
  axisTitle: 'miara w świecie bez efektu',
  statLabel: 'miara',
  tails: 'two-sided',
  showFrom: 'nigdy',
  pmf: (r) => {
    const counts = new Map<number, number>();
    for (const v of detailsOf(r).distribution) counts.set(Math.round(v * 1e9) / 1e9, (counts.get(Math.round(v * 1e9) / 1e9) ?? 0) + 1);
    return [...counts].sort((a, b) => a[0] - b[0]).map(([x, k]) => ({ x, p: k / LAYOUTS }));
  },
};

const params: ParamDef[] = [
  {
    id: 'miara',
    label: 'miara',
    help: 'Liczba liczona z różnic w każdym układzie znaków (od kroku „Dowolna miara”).',
    kind: 'choice',
    default: PLANNED,
    options: MEASURE_IDS.map((m) => ({ value: m, label: MEASURES[m].name })),
  },
];

export default buildTestCard<Data, Extra>({
  id: '8.C4',
  title: 'Odwróć „przed” i „po” u losowych graczy — co zostanie z efektu?',
  cardName: 'permutacyjny par',
  level: 'rdzeń',
  requires: ['8.C0'],
  defaultSeed: 1,
  question: () =>
    `Ci sami gracze co w 8.C2 (${fmtCount(N, 'osoba', 'osoby', 'osób')}): gracz ${fmtInt(PLAYER + 1)} miał tydzień przycięć (różnica ${fmtSigned(OUTLIER, 1)} ms). Przed analizą zespół zapisał w planie: „miara zmiany = ${MEASURES.ucinana.name} z różnic”, bo wiadomo, że pojedyncze tygodnie z przycięciami się zdarzają. Test t dla par liczy średnią, Wilcoxon — rangi; żaden nie liczy tej miary. **Jak sprawdzić, czy zmiana na gracza różni się od zera dla dowolnej miary wybranej z góry?**`,
  data: (env) => lessonData(measureOf(env.params.miara)),
  test: cardTest,
  card: {
    pytanie: 'zmiana ≠ 0 (miara)?',
    dane: (c) => (c.reached('miary') ? `${fmtInt(N)} par, gracz ${fmtInt(PLAYER + 1)}` : `${fmtInt(N)} par, czyste`),
    miara: { value: (c) => (c.reached('miary') ? MEASURES[c.data.measure].short : 'średnia różnic'), at: 'dane' },
    p: { value: (c) => `p = ${p4(nums(c).p)}`, at: 'uklady' },
    efekt: (c) => `${m4(c.result.statistic)} ms`,
    symulacja: (c) => (c.sim ? `p ≈ ${fmtP(c.sim.pValue)}` : '…'),
  },
  nullDist: NULL,
  simulation: {
    kind: 'permutation',
    name: 'losowe odwracanie znaków',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => flipDraw(d.dirty, d.measure)),
    axis: { domain: HIST_DOMAIN, title: 'miara w świecie (ms)' },
    tails: 'two-sided',
    center: 0,
    unit: ['odwrócenie', 'odwrócenia', 'odwróceń'],
    lead: 'Losujemy znaki różnic i za każdym razem liczymy miarę — histogram rośnie.',
  },
  assumptions: ASSUMPTIONS,
  steps,
  params,
  scene: (c) => sceneOf(c),
  caption: (c) =>
    c.reached('symulacja')
      ? 'U góry trzy miary, niżej różnice, na dole losowe odwrócenia znaków (pomarańczowe — co najmniej tak skrajne).'
      : c.reached('miary')
        ? 'U góry trzy miary na tych samych danych; przygaszone klocki — różnice, których wybrana miara nie liczy.'
        : c.reached('odwrocenie')
          ? 'Niebieski rząd — przed buildem, pomarańczowy — po; niżej różnice, na dole miara w światach sceptyka.'
          : 'Niebieski rząd — przed buildem, pomarańczowy — po; nitka łączy tego samego gracza. Niżej różnice po − przed.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
