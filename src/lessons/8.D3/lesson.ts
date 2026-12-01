/**
 * LEKCJA 8.D3 „Test Kruskala–Wallisa” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.D3.md. Ten plik: kroki karty, wiersze nakładki, predykcja; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtP } from '../../engine/format';
import { buildTestCard, chi2Null, drawPerData, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { kruskalWallis, tieSizes } from '../../stats/htest';
import { DATA, HANG_GROUP, HANG_INDEX, RESAMPLES, ZONE_NAMES, ZONE_TAGS, anova, kw, lessonData, meanOf, medianOf, rankParts, rankShuffleDraw, roundTo, type Data } from './model';
import { AXIS_BREAK, keyImage } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const s1 = (x: number): string => fmtNum(x, 1);
const f2 = (x: number): string => fmtFixed(x, 2);
const ss = (x: number): string => fmtFixed(x, 1);
const sec = (x: number): string => `${fmtFixed(x, 2)} s`;
const parts = (c: C) => rankParts(c.data.groups);
const anovaOf = (c: C) => anova(c.data.groups);
const stepVal = (c: C, key: string): number => {
  const v = anovaOf(c).steps.find((s) => s.key === key)?.value;
  return typeof v === 'number' ? v : NaN;
};
const k = (c: C): number => c.data.groups.length;
const hang = (c: C): number => c.data.groups[HANG_GROUP][HANG_INDEX];
/** Strefy z najmniejszą / największą średnią rangą (wszystkie przy remisie). */
const extremeZones = (c: C, pick: 'min' | 'max'): string => {
  const m = parts(c).means;
  const best = pick === 'min' ? Math.min(...m) : Math.max(...m);
  return fmtList(ZONE_NAMES.filter((_, i) => Math.abs(m[i] - best) < 1e-9));
};

// ───────────────────────────── wzory ─────────────────────────────

function rankSumFormulas(c: C): LiveFormula[] {
  const p = parts(c);
  return [
    ...p.ranks.map((r, gi) => formula(term(`suma rang: ${ZONE_NAMES[gi]}`, p.sums[gi], 0, ZONE_TAGS[gi]), [r.map((v) => fmtNum(v, 1)).join(' + ')])),
    formula(term('suma wszystkich rang', (p.N * (p.N + 1)) / 2, 0), [term('liczba sesji', p.N, 0), '×', term('(liczba sesji + 1)', p.N + 1, 0), '/', '2']),
  ];
}

function meanRankFormulas(c: C): LiveFormula[] {
  const p = parts(c);
  return [
    ...p.sums.map((s, gi) => formula(term(`średnia ranga: ${ZONE_NAMES[gi]}`, p.means[gi], 2, 'srednia-rang'), [term('suma rang grupy', s, 0, ZONE_TAGS[gi]), '/', term('liczba w grupie', p.sizes[gi], 0)])),
    formula(term('średnia wszystkich rang', p.center, 1, 'srodek'), ['(', term('liczba sesji', p.N, 0), '+', '1', ')', '/', '2']),
  ];
}

function hFormulas(c: C): LiveFormula[] {
  const p = parts(c);
  const devs = p.means.map((m) => (m - p.center) ** 2);
  const devSum = devs.reduce((a, b) => a + b, 0);
  const n = p.sizes[0];
  const sumR2n = p.sums.reduce((a, s, i) => a + (s * s) / p.sizes[i], 0);
  const out: LiveFormula[] = [
    formula(term('suma kwadratów rang całkowita', p.ssTotal, 1, 'calkowita'), [term('liczba sesji', p.N, 0), '×', '(', term('liczba sesji do kwadratu', p.N * p.N, 0), '−', '1', ')', '/', '12'], 'Ten skrót działa tylko bez remisów; z remisami licz suma (ranga − średnia wszystkich rang)².'),
  ];
  if (p.sizes.every((s) => s === n)) {
    out.push(
      formula(term('suma (średnia ranga − środek)²', devSum, 2), devs.flatMap((d, gi) => [...(gi ? ['+'] : []), term(`(średnia ranga: ${ZONE_NAMES[gi]} − ${fmtNum(p.center, 1)})²`, d, 2)])),
      formula(term('suma kwadratów rang między', p.ssBetween, 1, 'miedzy'), [term('liczba w grupie', n, 0), '×', term('suma (średnia ranga − środek)²', devSum, 2)]),
    );
  }
  out.push(
    formula(term('H', p.H, 2, 'H'), [term('(liczba sesji − 1)', p.N - 1, 0), '×', term('suma kwadratów rang między', p.ssBetween, 1, 'miedzy'), '/', term('suma kwadratów rang całkowita', p.ssTotal, 1, 'calkowita')]),
    formula(term('H (wzór klasyczny)', p.H, 2), ['12', '/', '(', term('liczba sesji', p.N, 0), '×', '(', term('liczba sesji', p.N, 0), '+', '1', ')', ')', '×', term('suma (suma rang² / liczba w grupie)', sumR2n, 2), '−', '3', '×', '(', term('liczba sesji', p.N, 0), '+', '1', ')'], 'Ten sam wynik inną drogą (bez remisów).'),
  );
  return out;
}

// ───────────────────────────── predykcja przed światem bez efektu ─────────────────────────────

export const PREDICT_NULL_H = '8.D3-p-h0';
const K = DATA.length;
/** Dane lekcji zaokrąglone do pełnych sekund (remisy) — do założenia b. */
const ROUNDED_GROUPS = DATA.map((g) => g.map((v) => roundTo(v, 1)));
const ROUNDED = kruskalWallis(ROUNDED_GROUPS);
/** Przykład wielkości remisu: największa grupa równych czasów po zaokrągleniu. */
const TIE_EXAMPLE = ((): string => {
  const counts = new Map<number, number>();
  for (const v of ROUNDED_GROUPS.flat()) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = { v: 0, n: 0 };
  for (const [v, n] of counts) if (n > best.n || (n === best.n && v < best.v)) best = { v, n };
  return `Wielkość remisu to liczba sesji o tym samym czasie (np. ${fmtCount(best.n, 'sesja', 'sesje', 'sesji')} po ${fmtNum(best.v, 1)} s).`;
})();

/** Poprawka na remisy: 1 − suma (wielkość remisu³ − wielkość remisu) / (liczba sesji³ − liczba sesji); bez remisów = 1. */
function tieFormula(groups: readonly (readonly number[])[], label: string): LiveFormula {
  const all = groups.flat();
  const N = all.length;
  const t = tieSizes(all).reduce((a, s) => a + s ** 3 - s, 0);
  return formula(term(label, 1 - t / (N ** 3 - N), 3), ['1', '−', term('suma (wielkość remisu³ − wielkość remisu) po grupach remisów', t, 0), '/', term('(liczba sesji³ − liczba sesji)', N ** 3 - N, 0)], `H z remisami dzielimy przez tę poprawkę (scipy robi to samo). ${TIE_EXAMPLE}`);
}

const predictNullH: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NULL_H,
  title: 'Ile wynosi H, gdy różnic nie ma?',
  prompt: 'Gdyby strefy się nie różniły (każdy przydział rang do stref równie możliwy), **ile średnio wynosiłoby H?**',
  input: { type: 'number', min: 0, max: 20, step: 0.1, format: (v) => fmtNum(v, 1) },
  hints: [
    'Nawet bez różnic średnie rangi stref nie wychodzą idealnie równe.',
    'Suma między grupami jest więc zwykle większa od zera, choć mała.',
    `Średnie H bez efektu to liczba grup minus 1: ${fmtInt(K)} − 1.`,
  ],
  explanation: `Bez efektu H skacze według rozkładu chi-kwadrat o (grupy − 1) stopniach swobody, a jego średnia to właśnie ${fmtInt(K - 1)}. Wynik ${fmtInt(K - 1)} nie znaczy „brak różnic”, tylko „tyle różnic daje sam przypadek”.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : Number(answer);
    const truth = K - 1;
    const d = Math.abs(a - truth);
    const verdict = d <= 0.25 ? 'trafione' : a <= 0.5 ? 'daleko' : d <= 0.75 ? 'blisko' : 'daleko';
    const comment =
      a <= 0.5
        ? 'Zero byłoby tylko przy idealnie równych średnich rangach. Losowy podział rang prawie nigdy ich nie wyrównuje — przypadek sam daje H około liczby grup minus 1.'
        : Math.abs(a - 1) <= 0.25
          ? 'Około 1 wynosi bez efektu F z analizy wariancji. H mnoży udział rozrzutu rang przez (liczba − 1), więc bez efektu wychodzi średnio liczba grup minus 1.'
          : `Bez efektu H wynosi średnio ${fmtInt(truth)} (liczba grup minus 1). Nasze H jest kilka razy większe.`;
    return { truthText: fmtInt(truth), verdict, comment };
  },
  samples: { correct: K - 1, wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const g = c.data.groups;
      const a = anovaOf(c);
      return `${fmtCount(k(c), 'tor', 'tory', 'torów')} po ${fmtCount(g[0].length, 'sesji', 'sesje', 'sesji')}. Średnie: ${g.map((x, i) => `${ZONE_NAMES[i]} ${sec(meanOf(x))}`).join(', ')} — średnią Galerii ciągnie w górę jedna sesja ${s1(hang(c))} s. Mediany: ${g.map((x) => fmtFixed(medianOf(x), 2)).join(' / ')} s. Szary odczyt: [[analiza wariancji]] (zob. 8.D1) daje F = ${f2(a.statistic)}, p = ${f2(a.pValue)}.`;
    },
    why: (c) => {
      const g = c.data.groups;
      const within = g.map((x) => {
        const m = meanOf(x);
        return x.reduce((s, v) => s + (v - m) ** 2, 0);
      });
      return `Analiza wariancji dzieli różnice średnich przez rozrzut wewnątrz grup. Suma kwadratów wewnątrz Galerii to ${f2(within[HANG_GROUP])} z ${f2(within.reduce((s, v) => s + v, 0))} — prawie cały „szum” robi jedna sesja i zagłusza różnicę między strefami.`;
    },
    formulas: (c) => [
      formula(term('średnia Galerii', meanOf(c.data.groups[HANG_GROUP]), 2, 'srednia'), [term('suma czasów Galerii', c.data.groups[HANG_GROUP].reduce((a, b) => a + b, 0), 1), '/', term('liczba sesji Galerii', c.data.groups[HANG_GROUP].length, 0)]),
      formula(term('F analizy wariancji', anovaOf(c).statistic, 2), [term('średni kwadrat między', stepVal(c, 'msBetween'), 3), '/', term('średni kwadrat wewnątrz', stepVal(c, 'msWithin'), 3)], `Wartość p = ${f2(anovaOf(c).pValue)} — analiza wariancji „nic nie widzi”.`),
    ],
    emphasize: () => ['czas', 'srednia', 'mediana'],
  },
  {
    id: 'rangi',
    stage: 'miara',
    title: 'Jeden wspólny szereg rang',
    what: (c) => {
      const p = parts(c);
      return `Ustawiamy wszystkie ${fmtInt(p.N)} sesji w jeden szereg od najkrótszej i numerujemy je — to [[ranga|rangi]] (zob. 1.11). ${p.ranks.map((r, gi) => `${ZONE_NAMES[gi]}: ${r.map((v) => fmtNum(v, 1)).join(', ')}`).join('; ')}. Suma wszystkich rang = ${fmtInt(p.N)} × ${fmtInt(p.N + 1)} / 2 = ${fmtInt((p.N * (p.N + 1)) / 2)}.`;
    },
    why: (c) => `Ranga mówi tylko, ile sesji było szybszych. Zawieszone ładowanie (${s1(hang(c))} s) jest po prostu ostatnie — ranga ${fmtNum(parts(c).ranks[HANG_GROUP][HANG_INDEX], 1)} — a nie „o kilka sekund dłuższe”.`,
    formulas: rankSumFormulas,
    animate: {
      duration: 3,
      lead: 'Klocki ustawiają się w jeden szereg od najkrótszego, dostają numery i wracają do swoich torów.',
      frame: (_prev, next, t) => keyImage(next.data.groups, { ranks: 1, marks: 0, move: t }),
    },
    emphasize: () => ['rangi'],
  },
  {
    id: 'srednie-rang',
    stage: 'miara',
    title: 'Średnia ranga grupy',
    what: (c) => {
      const p = parts(c);
      return `średnia ranga = suma rang grupy / liczba w grupie: ${p.sums.map((s, gi) => `${ZONE_NAMES[gi]} ${fmtInt(s)} / ${fmtInt(p.sizes[gi])} = ${f2(p.means[gi])}`).join(', ')}. Bez różnic między strefami każda byłaby blisko średniej wszystkich rang: (${fmtInt(p.N)} + 1) / 2 = ${fmtNum(p.center, 1)}.`;
    },
    why: 'Od teraz porównujemy położenie grup w szeregu, a nie sekundy. Pomarańczowe odcinki pokazują, jak daleko średnia ranga toru odjechała od środka.',
    formulas: meanRankFormulas,
    emphasize: () => ['srednia-rang', 'miedzy', 'srodek'],
  },
  {
    id: 'h',
    stage: 'miara',
    title: 'Analiza wariancji na rangach',
    what: (c) => {
      const p = parts(c);
      return `Sumy kwadratów z 8.D1, tylko na rangach. Całkowita: ${ss(p.ssTotal)} — przy ${fmtInt(p.N)} rangach bez remisów zawsze ta sama. Między grupami (pomarańczowe odcinki): ${ss(p.ssBetween)}. H = (liczba sesji − 1) × suma między / suma całkowita = ${fmtInt(p.N - 1)} × ${ss(p.ssBetween)} / ${ss(p.ssTotal)} = ${f2(p.H)}. To [[test Kruskala–Wallisa]] (Kruskal–Wallis test): analiza wariancji policzona na rangach wszystkich wartości; pyta, czy wartości którejś grupy są zwykle większe lub mniejsze niż reszty.`;
    },
    why: (c) => `Ten sam rachunek co w 8.D1, ale żadna pojedyncza sesja nie waży więcej niż ranga ${fmtInt(parts(c).N)}: zawieszone ładowanie liczy się jako „ostatnie”, a nie jako ogromne odchylenie.`,
    formulas: hFormulas,
    emphasize: () => ['miedzy', 'wewnatrz', 'srednia-rang'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    predict: predictNullH,
    what: (c) => {
      const r = c.result;
      return `Bez różnic każdy przydział ${fmtInt(parts(c).N)} rang do stref po ${fmtInt(c.data.groups[0].length)} jest równie możliwy. H skakałoby wtedy w przybliżeniu według [[rozkład chi-kwadrat|rozkładu chi-kwadrat]] (chi-squared distribution) o (grupy − 1) = ${fmtInt(k(c))} − 1 = ${fmtInt(r.df ?? NaN)} stopniach swobody; jego średnia to ${fmtInt(r.df ?? NaN)}. Pole na prawo od naszego H = ${f2(r.statistic)} to [[wartość p]] = ${fmtP(r.pValue)}.`;
    },
    why: 'Rozkład chi-kwadrat to skrót, dobry przy kilkunastu sesjach w grupie. Przy sześciu sprawdzimy go tasowaniem.',
    formulas: (c) => [formula(term('wartość p (chi-kwadrat)', c.result.pValue, 3, 'p'), [term('pole rozkładu chi-kwadrat na prawo od H', c.result.pValue, 3, 'ogon')])],
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Tasowanie rang',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Tasowanie jeszcze nie ruszyło.';
      const meanH = meanOf(sim.values);
      return `Tasujemy rangi między strefami (zob. 7.1) — to [[test permutacyjny]] — ${fmtInt(sim.values.length)} razy i za każdym razem liczymy H. Wyników co najmniej ${f2(sim.observed)} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)}. Średnie H w tasowaniach: ${f2(meanH)}.`;
    },
    why: (c) => {
      const sim = c.sim;
      if (!sim) return 'Tasowanie nie potrzebuje wzoru na rozkład.';
      const rel = sim.pValue < c.result.pValue ? 'ostrożniejszym (daje większe p)' : 'tu nie ostrożniejszym';
      return `Przy ${fmtCount(c.data.groups[0].length, 'sesji', 'sesjach', 'sesjach')} w grupie chi-kwadrat jest tylko przybliżeniem — tu ${rel}: ${fmtP(c.result.pValue)} wobec ${fmtP(sim.pValue)}. Przy kilkunastu sesjach w grupie oba dają prawie to samo.`;
    },
    formulas: (c) => (c.sim ? [formula(term('wartość p z tasowania', c.sim.pValue, 3, 'symulacja'), [term('skrajne wyniki plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie tasowania plus jeden', c.sim.values.length + 1, 0)])] : []),
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const p = parts(c);
      return `[[epsilon kwadrat]] (epsilon squared) = H / (liczba sesji − 1) = ${f2(p.H)} / ${fmtInt(p.N - 1)} = ${f2(p.epsilon2)} — udział rozrzutu rang przypadający na strefy, odpowiednik [[eta kwadrat]] z 8.D1. Ta sama liczba wychodzi z sum kwadratów rang: ${ss(p.ssBetween)} / ${ss(p.ssTotal)} = ${f2(p.ssBetween / p.ssTotal)}. Obok, jako opis w sekundach: mediany ${c.data.groups.map((x) => fmtFixed(medianOf(x), 2)).join(' / ')} s.`;
    },
    why: 'Wynik opisuje kolejność, nie sekundy: ile dłużej ładuje się typowa sesja, mówią mediany, a nie H.',
    formulas: (c) => {
      const p = parts(c);
      return [formula(term('epsilon kwadrat', p.epsilon2, 2, 'miedzy'), [term('H', p.H, 2, 'H'), '/', term('(liczba sesji − 1)', p.N - 1, 0)])];
    },
    emphasize: () => ['miedzy', 'mediana'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    formulas: (c) => [tieFormula(c.data.groups, 'poprawka na remisy (dane lekcji)'), tieFormula(ROUNDED_GROUPS, 'poprawka na remisy (do pełnych sekund)')],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const p = parts(c);
      const sim = c.sim ? `p ≈ ${fmtP(c.sim.pValue)} (tasowanie), ` : '';
      return `Strefy różnią się czasem ładowania: H = ${f2(p.H)}, ${sim}z chi-kwadrat p = ${fmtP(c.result.pValue)}, epsilon kwadrat ${f2(p.epsilon2)}. Zwykle najkrócej ładuje się ${extremeZones(c, 'min')} (średnia ranga ${f2(Math.min(...p.means))}), najdłużej ${extremeZones(c, 'max')} (${f2(Math.max(...p.means))}). Które pary się różnią, mówią porównania po fakcie — test Dunna (zob. 8.D4).`;
    },
    formulas: (c) => hFormulas(c).slice(-2, -1),
    why: (c) => `Zawieszone ładowanie w Galerii (${s1(hang(c))} s) raportujemy osobno jako zdarzenie (zob. 1.6) — nie usuwamy go i nie pozwalamy mu rządzić średnią.`,
    emphasize: () => ['srednia-rang', 'wynik'],
  },
];

export default buildTestCard<Data>({
  id: '8.D3',
  title: 'Jedno zawieszone ładowanie psuje analizę wariancji — co zrobić z rangami?',
  cardName: 'Kruskala–Wallisa',
  level: 'rdzeń',
  requires: ['8.D1'],
  defaultSeed: 1,
  question: (c) => {
    const g = c.data.groups;
    const list = (gi: number): string => g[gi].map((v) => fmtFixed(v, 1)).join('; ');
    return `Czasy ładowania strefy z ${fmtCount(g[0].length, 'sesji', 'sesji', 'sesji')} w każdej z ${fmtInt(g.length)} stref: **Hol** ${list(0)}; **Galeria** ${list(1)} (ostatni doczyt się zawiesił); **Taras** ${list(2)} s. Widać, że Hol ładuje się zwykle najszybciej, a Taras najwolniej. Analiza wariancji z 8.D1 daje jednak **p = ${f2(anovaOf(c).pValue)}**. Czy jedna sesja może ukryć różnicę między strefami — i jak zapytać, która strefa ma **zwykle** dłuższe ładowania?`;
  },
  data: () => lessonData(),
  test: kw,
  card: {
    pytanie: 'która zwykle dłużej?',
    dane: (c) => `${fmtInt(c.data.groups.length)} strefy × ${fmtInt(c.data.groups[0].length)} sesji`,
    miara: (c) => `H = ${f2(c.result.statistic)}`,
    efekt: (c) => `epsilon kwadrat ${f2(parts(c).epsilon2)}`,
  },
  nullDist: { ...chi2Null({ axisTitle: 'miara H', domain: () => [0, 16] }), statLabel: 'H' },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie rang',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => rankShuffleDraw(d.groups)),
    axis: 'null',
    tails: 'greater',
    lead: 'Tasujemy rangi między strefami i liczymy H od nowa — histogram rośnie na tle krzywej chi-kwadrat.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, jednostką jest sesja (jedno ładowanie na sesję);' },
    { short: 'remisy: średnia ranga', text: `remisy dostają średnią rangę, a H — poprawkę na remisy; przy zaokrąglaniu do pełnych sekund remisów jest dużo — w danych lekcji H = ${f2(ROUNDED.statistic)}, p = ${fmtP(ROUNDED.pValue)} (suwak zaokrąglenia w piaskownicy);` },
    { short: 'przewaga, nie mediany', text: 'test mówi o **przewadze** jednej grupy nad drugą („zwykle dłużej”); o medianach — tylko gdy grupy mają ten sam kształt rozkładu (pułapka 1).' },
  ],
  steps,
  scene: (c) => keyImage(c.data.groups, { ranks: c.reached('rangi') ? 1 : 0, marks: c.reached('srednie-rang') ? 1 : 0 }),
  caption: (c) => {
    const br = `oś przerwana między ${fmtInt(AXIS_BREAK[0])} a ${fmtInt(AXIS_BREAK[1])} s`;
    if (c.reached('swiat')) return `Górny panel — sekundy (${br}); dolny — rangi; pas na dole — świat bez efektu.`;
    if (c.reached('rangi')) return `Górny panel — sekundy (${br}); dolny — ta sama sesja jako ranga we wspólnym szeregu.`;
    return `Trzy tory sesji; ${br}. Kreski przy torach: średnia (szara) i mediana — legenda nad torami.`;
  },
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
