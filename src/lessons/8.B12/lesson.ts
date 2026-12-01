/**
 * LEKCJA 8.B12 „Test dokładny Fishera” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B12.md. Ten plik: kroki karty i wiersze nakładki; obraz — scene.ts; rachunki — model.ts.
 */
import { clamp01 } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtFraction, fmtInt, fmtList, fmtNum, fmtP, fmtPct, fmtSigned, krotnie, plural } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import { choose } from '../../stats/prob';
import {
  ALPHA, GROUP_SIZES, LEVEL, MIN_EXPECTED, NULL_CHANCE, RESAMPLES,
  allSplits, allTables, chiP, crashes, effectOf, falseAlarms, fisher, lessonData, minExpected, shuffleK, total, type Data,
} from './model';
import { keyImage, nullSpec, pctText } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const LETTERS = ['a', 'b', 'c'];
const SIM_DOMAIN: [number, number] = [-0.25, 7.75];
const pp = (x: number): string => plural(Math.round(x), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');

/** Liczby karty z danych (dane stałe, ale wszystko liczone). */
function nums(d: Data) {
  const rows = allTables(d);
  const obs = rows.find((r) => r.k === d.kBefore)!;
  const tail = rows.filter((r) => r.tail);
  const tailWays = tail.reduce((a, r) => a + r.ways, 0);
  const K = crashes(d);
  const N = total(d);
  return { rows, obs, tail, tailWays, K, N, splits: allSplits(d), p: fisher(d).pValue, pOne: fisher(d, 'less').pValue, pChi: chiP(d), e: effectOf(d) };
}
const pct = (x: number): number => Math.round(100 * x);
const nSlider = (c: C): number => {
  const v = Number(c.env.params.n);
  return GROUP_SIZES.includes(v) ? v : GROUP_SIZES[0];
};

// ───────────────────────────── predykcja w kroku 2 ─────────────────────────────

const L = lessonData();
const SPLITS = allSplits(L);
const predictTables: PredictTask = {
  kind: 'predykcja',
  id: '8.B12-p-tabele',
  title: 'Ile tabel o tych sumach?',
  prompt: `Sumy zostają: ${fmtInt(L.nBefore)} + ${fmtInt(L.nAfter)} sesji, ${fmtCount(crashes(L), 'awaria', 'awarie', 'awarii')} i ${fmtInt(total(L) - crashes(L))} bez awarii. **Ile różnych tabel 2 × 2 ma te same sumy wierszy i kolumn?**`,
  input: { type: 'number', min: 1, max: 1_000_000, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Ile liczb w tabeli możesz wybrać dowolnie, skoro sumy są ustalone?',
    'Wystarczy wiedzieć, ile awarii trafiło do grupy przed — reszta wynika z sum.',
    `Awarii w grupie przed może być od 0 do ${fmtInt(Math.min(crashes(L), L.nBefore))}.`,
  ],
  explanation: 'Jedna liczba (awarie w grupie przed) wyznacza całą tabelę, więc tabel jest tyle, ile możliwych wartości tej liczby.',
  reveal: (answer, state) => {
    const d = (state as { data: Data }).data;
    const truth = allTables(d).length;
    const a = Number(answer);
    let verdict: 'trafione' | 'blisko' | 'daleko' = 'daleko';
    let comment = `Jedna liczba wyznacza całą tabelę: awarie w grupie przed, od 0 do ${fmtInt(truth - 1)}.`;
    if (a === allSplits(d)) comment = `To liczba podziałów sesji na grupy. Wiele podziałów daje tę samą tabelę — tabel jest tylko ${fmtInt(truth)}.`;
    else if (a === d.nBefore + 1) comment = `Awarii w grupie przed nie może być więcej niż wszystkich awarii (${fmtInt(crashes(d))}), więc nie każda liczba od 0 do ${fmtInt(d.nBefore)} jest możliwa.`;
    else if (a === truth) {
      verdict = 'trafione';
      comment = `Tak: k = 0, 1, …, ${fmtInt(truth - 1)} — reszta tabeli wynika z sum.`;
    } else if (Math.abs(a - truth) === 1) verdict = 'blisko';
    return { truthText: fmtInt(truth), verdict, comment };
  },
  samples: { correct: allTables(L).length, wrong: SPLITS },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i tabela',
    what: (c) => {
      const d = c.data;
      return `Klocki układają się w tabelę. Odsetek przed = ${fmtInt(d.kBefore)} / ${fmtInt(d.nBefore)} = ${fmtPct(d.kBefore / d.nBefore)}, odsetek po = ${fmtInt(d.kAfter)} / ${fmtInt(d.nAfter)} = ${fmtPct(d.kAfter / d.nAfter)}. Przypomnienie z 8.B11: najmniejsza [[liczebność oczekiwana]] = ${fmtInt(Math.min(d.nBefore, d.nAfter))} × ${fmtInt(Math.min(crashes(d), total(d) - crashes(d)))} / ${fmtInt(total(d))} = ${fmtNum(minExpected(d), 2)} — poniżej ${fmtInt(MIN_EXPECTED)}, więc krzywa [[test chi-kwadrat dla tabeli 2×2|testu chi-kwadrat]] zawodzi.`;
    },
    why: (c) => `Przy ${fmtCountCase(total(c.data), 'sesji', 'sesjach')} nie trzeba przybliżać: możliwych podziałów sesji na grupy jest skończenie wiele, więc można je policzyć dokładnie.`,
    formulas: (c) => [
      formula(term('odsetek awarii przed', c.data.kBefore / c.data.nBefore, 2, 'przed'), [term('awarie przed', c.data.kBefore, 0), '/', term('sesje przed', c.data.nBefore, 0)]),
      formula(term('odsetek awarii po', c.data.kAfter / c.data.nAfter, 2, 'po'), [term('awarie po', c.data.kAfter, 0), '/', term('sesje po', c.data.nAfter, 0)]),
    ],
    emphasize: () => ['przed', 'po', 'awaria'],
  },
  {
    id: 'tabele',
    stage: 'miara',
    title: 'Wszystkie tabele o tych samych sumach',
    predict: predictTables,
    what: (c) => {
      const d = c.data;
      const { rows, K, N, splits } = nums(d);
      return `W świecie bez efektu ${fmtCount(K, 'awaria', 'awarie', 'awarii')} ${K === 1 ? 'przydarzyłaby' : 'przydarzyłyby'} się tym samym sesjom bez względu na build — build to tylko etykieta, jak przy [[test permutacyjny|tasowaniu etykiet]] (zob. 7.1). Ustalamy więc [[liczby brzegowe]]: ${fmtInt(d.nBefore)} + ${fmtInt(d.nAfter)} sesji, ${fmtCount(K, 'awaria', 'awarie', 'awarii')} i ${fmtInt(N - K)} bez awarii. Wtedy jedna liczba wyznacza całą tabelę: k, czyli awarie w grupie przed; resztę dopisują sumy. k może wynosić od ${fmtInt(rows[0].k)} do ${fmtInt(rows[rows.length - 1].k)}, więc tabel jest ${fmtInt(rows.length)}, choć podziałów sesji na grupy jest ${fmtInt(splits)}. Test, który przegląda wszystkie te tabele, to [[test dokładny Fishera]] (Fisher's exact test).`;
    },
    why: (c) => `Zamiast ${fmtInt(nums(c.data).splits)} podziałów wystarczy ${fmtInt(nums(c.data).rows.length)} tabel: każdy podział daje którąś z nich, a liczymy tylko, ile podziałów daje którą.`,
    formulas: (c) => {
      const { rows } = nums(c.data);
      return [formula(term('liczba tabel', rows.length, 0), [term('największe k', rows[rows.length - 1].k, 0), '−', term('najmniejsze k', rows[0].k, 0), '+', '1'])];
    },
    emphasize: () => ['wynik'],
  },
  {
    id: 'szanse',
    stage: 'miara',
    title: 'Szansa każdej tabeli',
    what: (c) => {
      const d = c.data;
      const { obs, K, N, splits, rows } = nums(d);
      const a = choose(K, obs.k);
      const b = choose(N - K, d.nBefore - obs.k);
      return `Ile podziałów ${fmtCountCase(N, 'sesji', 'sesji')} na ${fmtInt(d.nBefore)} + ${fmtInt(d.nAfter)} daje tabelę k = ${fmtInt(obs.k)}? Trzeba wybrać ${fmtInt(obs.k)} z ${fmtInt(K)} sesji z awarią i ${fmtInt(d.nBefore - obs.k)} z ${fmtInt(N - K)} sesji bez awarii ([[liczba kombinacji]]): ${fmtInt(a)} × ${fmtInt(b)} = ${fmtInt(obs.ways)}. Wszystkich podziałów jest ${fmtInt(splits)}, więc szansa tabeli = ${fmtInt(obs.ways)} / ${fmtInt(splits)} = ${fmtFixed(obs.prob, 4)}. Tak samo liczymy każdą z ${fmtCountCase(rows.length, 'tabeli', 'tabel')} — to [[rozkład hipergeometryczny]] (zob. 3.4).`;
    },
    why: 'Szansa tabeli to odsetek wszystkich możliwych podziałów sesji, które ją dają. Słupki pokazują, które tabele są typowe, gdy build nic nie zmienia.',
    formulas: (c) => {
      const d = c.data;
      const { obs, K, N, splits } = nums(d);
      return [
        formula(term(`podziały z ${fmtInt(obs.k)} awarią przed`, obs.ways, 0), [term(`wybór ${fmtInt(obs.k)} z ${fmtInt(K)} awarii`, choose(K, obs.k), 0), '×', term(`wybór ${fmtInt(d.nBefore - obs.k)} z ${fmtInt(N - K)} sesji bez awarii`, choose(N - K, d.nBefore - obs.k), 0)]),
        formula(term('szansa zaobserwowanej tabeli', obs.prob, 4, 'wynik'), [term(`podziały z ${fmtInt(obs.k)} awarią przed`, obs.ways, 0), '/', term('wszystkie podziały', splits, 0)]),
      ];
    },
    animate: {
      duration: 3,
      lead: 'Słupki rosną jeden po drugim: szansa każdej z tabel.',
      frame: (_prev, next, t) => {
        const n = allTables(next.data).length;
        return keyImage(next.data, { gallery: 1, bars: clamp01(t * 6), grow: Array.from({ length: n }, (_, i) => t * n - i), tails: false });
      },
    },
    emphasize: () => ['wynik'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p',
    what: (c) => {
      const { tail, tailWays, splits, p, pChi } = nums(c.data);
      return `Do ogona należą tabele nie bardziej prawdopodobne niż zaobserwowana (reguła z lekcji o [[test dokładny|teście dokładnym]], zob. 8.A5): k = ${fmtList(tail.map((r) => fmtInt(r.k)))}. [[wartość p|Wartość p]] = (${tail.map((r) => fmtInt(r.ways)).join(' + ')}) / ${fmtInt(splits)} = ${fmtInt(tailWays)} / ${fmtInt(splits)} = ${fmtFixed(p, 4)}. Krzywa chi-kwadrat z 8.B11 dawała ${fmtFixed(pChi, 3)}.`;
    },
    why: (c) => {
      const { p, pChi } = nums(c.data);
      return `Dokładny rachunek daje p ${krotnie(p / pChi)} większe niż przybliżenie. Przy ${fmtCountCase(total(c.data), 'sesji', 'sesjach')} to różnica między „istotne” a „nieistotne” na poziomie ${fmtPct(ALPHA)}.`;
    },
    formulas: (c) => {
      const { tail, tailWays, splits, p } = nums(c.data);
      const sum: LiveFormula['expr'] = [];
      tail.forEach((r, i) => sum.push(...(i > 0 ? ['+'] : []), term(`podziały z k równym ${fmtInt(r.k)}`, r.ways, 0, 'ogon')));
      return [
        formula(term('podziały w ogonie', tailWays, 0, 'ogon'), sum),
        formula(term('wartość p', p, 4, 'p'), [term('podziały w ogonie', tailWays, 0, 'ogon'), '/', term('wszystkie podziały', splits, 0)]),
      ];
    },
    emphasize: () => ['ogon', 'wynik', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const { tail, p } = nums(c.data);
      return `Tasujemy etykiety „przed/po” między ${fmtCountCase(total(c.data), 'sesją', 'sesjami')} ${fmtInt(sim.values.length)} razy i za każdym razem liczymy k, awarie w grupie przed. W tym losowaniu tasowań z k równym ${fmtList(tail.map((r) => fmtInt(r.k)), 'albo')} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (dokładnie: ${fmtP(p)}). Histogram k wyrasta tam, gdzie stały słupki: [[rozkład permutacyjny]] (zob. 8.B1) to tu rozkład hipergeometryczny.`;
    },
    why: 'Test Fishera to test permutacyjny z miarą „liczba awarii w grupie przed”, policzony raz na zawsze bez losowania. Symulacja tylko przybliża to, co Fisher liczy dokładnie.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia i ostrożność',
    controls: ['n'],
    what: (c) => {
      const n = nSlider(c);
      const a = falseAlarms('fisher', n, n);
      return `${ASSUMPTIONS.map((x, i) => `(${LETTERS[i]}) ${x.text}`).join(' ')} Suwak „sesje na grupę”: przy ${fmtInt(n)} + ${fmtInt(n)} sesjach w świecie bez efektu (${fmtPct(NULL_CHANCE)} awarii w obu grupach) Fisher alarmuje w ${pctText(a)} przypadków, nie w ${fmtPct(ALPHA)}. To [[rzeczywisty odsetek fałszywych alarmów]], policzony dokładnie ze wszystkich par wyników obu grup.`;
    },
    why: `„Dokładny” znaczy „bez przybliżeń”, nie „idealnie ${fmtPct(ALPHA)}”. Fisher liczy p tak, jakby suma awarii była ustalona z góry; gdy jest losowa, test alarmuje rzadziej, niż obiecuje, i traci moc (pułapka 1).`,
    formulas: (c) => {
      const n = nSlider(c);
      const v = falseAlarms('fisher', n, n);
      const pctTerm = (label: string): FormulaTerm => ({ label, value: v, text: pctText(v) });
      return [formula(pctTerm('rzeczywisty odsetek fałszywych alarmów'), [pctTerm(`suma szans par wyników, przy których p < ${fmtNum(ALPHA)}`)])];
    },
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const d = c.data;
      const { e } = nums(d);
      const diff = pct(e.shareAfter) - pct(e.shareBefore);
      return `Różnica = ${fmtPct(e.shareAfter)} − ${fmtPct(e.shareBefore)} = ${fmtInt(diff)} [[punkt procentowy|${pp(diff)}]]. Przedział ${fmtPct(LEVEL)} (Newcombe, z dwóch [[przedział wilsona|przedziałów Wilsona]]): od ${fmtSigned(100 * e.lower, 0)} do ${fmtSigned(100 * e.upper, 0)} ${pp(100 * e.upper)}. Obok [[ryzyko względne]] = ${fmtFixed(e.shareAfter, 1)} / ${fmtFixed(e.shareBefore, 1)} = ${fmtNum(e.rr, 1)} i [[iloraz szans]] = (${fmtInt(d.kAfter)} × ${fmtInt(d.nBefore - d.kBefore)}) / (${fmtInt(d.nAfter - d.kAfter)} × ${fmtInt(d.kBefore)}) = ${fmtNum(e.or, 1)} (zob. 7.5).`;
    },
    why: (c) => `Efekt może być ogromny albo umiarkowany — po ${fmtCountCase(c.data.nBefore, 'sesji', 'sesjach')} na grupę nie wiadomo, który. Przedział mówi to uczciwie; samo p tego nie mówi.`,
    formulas: (c) => {
      const d = c.data;
      const { e } = nums(d);
      return [
        formula(term('różnica odsetków (punkty procentowe)', pct(e.shareAfter) - pct(e.shareBefore), 0), [term('odsetek po (%)', pct(e.shareAfter), 0, 'po'), '−', term('odsetek przed (%)', pct(e.shareBefore), 0, 'przed')]),
        formula(term('ryzyko względne', e.rr, 1), [term('odsetek po', e.shareAfter, 1, 'po'), '/', term('odsetek przed', e.shareBefore, 1, 'przed')]),
        formula(term('iloraz szans', e.or, 1), ['(', term('awarie po', d.kAfter, 0), '×', term('bez awarii przed', d.nBefore - d.kBefore, 0), ')', '/', '(', term('bez awarii po', d.nAfter - d.kAfter, 0), '×', term('awarie przed', d.kBefore, 0), ')']),
      ];
    },
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { p, pOne, e } = nums(c.data);
      return `p = ${fmtP(p)} (dwustronnie): ${fmtCount(total(c.data), 'sesja testowa', 'sesje testowe', 'sesji testowych')} mocno sugeruje, że nowa fizyka zwiększa awarie, ale nie rozstrzyga na poziomie ${fmtPct(ALPHA)}; przedział różnicy (od ${fmtSigned(100 * e.lower, 0)} do ${fmtSigned(100 * e.upper, 0)} ${pp(100 * e.upper)}) jest bardzo szeroki. Decyzja praktyczna: nie wypuszczać bez dodatkowych sesji testowych; ile ich potrzeba, liczy lekcja o planowaniu liczby sesji (zob. 7.7). Gdyby przed testem ustalono pytanie jednostronne „czy nowa wersja pogarsza”, p = ${fmtP(pOne)}.`;
    },
    why: 'Dokładny test mówi uczciwie, ile wiadomo z małej próby: kierunek wygląda groźnie, ale to za mało sesji na rozstrzygnięcie.',
    formulas: (c) => {
      const { tailWays, splits, p } = nums(c.data);
      return [formula(term('wartość p (dwustronnie)', p, 4, 'p'), [term('podziały w ogonie', tailWays, 0, 'ogon'), '/', term('wszystkie podziały', splits, 0)])];
    },
    emphasize: () => ['wynik', 'p'],
  },
];

const ASSUMPTIONS = [
  { short: 'sesje niezależne', text: 'sesje są niezależne — różni testerzy albo różne konfiguracje, a nie restarty jednej sesji;' },
  { short: 'strona przed danymi', text: 'stronę testu ustalono przed obejrzeniem danych (zob. 7.4; pułapka 2);' },
  { short: 'sumy ustalone', text: `test warunkuje na sumach wierszy i kolumn, a w telemetrii liczba awarii jest losowa — dlatego test jest **ostrożny**: alarmuje rzadziej niż w ${fmtPct(ALPHA)} przypadków.` },
];

export default buildTestCard<Data>({
  id: '8.B12',
  title: '1 awaria na 10 kontra 6 na 10 — wystarczy?',
  cardName: 'Fisher dokładny',
  level: 'rdzeń',
  requires: ['8.B11'],
  defaultSeed: 1,
  question: (c) => {
    const d = c.data;
    return `Tunel, nowa fizyka kolizji. Zanim build trafi do graczy, testerzy zrobili **${fmtInt(d.nBefore)} sesji na starej wersji** — **${fmtCount(d.kBefore, 'awaria', 'awarie', 'awarii')}** — i **${fmtInt(d.nAfter)} na nowej** — **${fmtCount(d.kAfter, 'awaria', 'awarie', 'awarii')}**. W 8.B11 test chi-kwadrat dał dla takiej tabeli p = ${fmtFixed(chiP(d), 3)}, ale liczebności oczekiwane poniżej ${fmtInt(MIN_EXPECTED)} każą mu nie ufać. Jak policzyć wartość p dokładnie, bez krzywej chi-kwadrat — i co ona mówi o nowej fizyce?`;
  },
  data: () => lessonData(),
  test: (d) => fisher(d),
  card: {
    pytanie: 'awarii więcej?',
    dane: (c) => `${fmtFraction(c.data.kBefore, c.data.nBefore).replace(/ /g, '')} kontra ${fmtFraction(c.data.kAfter, c.data.nAfter).replace(/ /g, '')}`,
    miara: (c) => `k = ${fmtInt(c.data.kBefore)} ${plural(c.data.kBefore, 'awaria', 'awarie', 'awarii')} przed`,
    efekt: (c) => `ryzyko × ${fmtNum(effectOf(c.data).rr, 1)}`,
  },
  nullDist: nullSpec(lessonData()),
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    draw: (d, rng) => shuffleK(d, rng),
    observed: (d) => d.kBefore,
    axis: { domain: SIM_DOMAIN, title: 'k — awarie przed' },
    tails: 'two-sided',
    center: (L.nBefore * crashes(L)) / total(L),
    lead: 'Tasujemy etykiety „przed/po” i liczymy k od nowa — histogram rośnie w miejscu słupków.',
  },
  assumptions: ASSUMPTIONS,
  params: [{ id: 'n', label: 'sesje na grupę', help: `Świat bez efektu: ${fmtPct(NULL_CHANCE)} awarii w obu grupach.`, kind: 'slider', default: GROUP_SIZES[0], values: GROUP_SIZES, format: (v) => fmtInt(v) }],
  steps,
  scene: (c) => {
    const n = allTables(c.data).length;
    return keyImage(c.data, { gallery: c.reached('tabele') ? 1 : 0, bars: c.reached('szanse') ? 1 : 0, grow: Array.from({ length: n }, () => (c.reached('szanse') ? 1 : 0)), tails: c.reached('p') });
  },
  caption: (c) =>
    c.reached('symulacja') ? 'Górą tabela i słupki szans; dołem histogram tasowań.' : c.reached('p') ? 'Akcent: tabele nie bardziej prawdopodobne niż zaobserwowana — ogon testu.' : 'Niebieski — sesje przed, pomarańczowy — po; pełny klocek to awaria.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
