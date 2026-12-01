/**
 * LEKCJA 8.B11 „Test chi-kwadrat 2×2” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B11.md. Ten plik: kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 * Dane stałe (te same co 8.B10); od ziarna zależy tylko tasowanie.
 */
import { ease } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import {
  BLOCK,
  BUILD,
  HALF,
  K_AFTER,
  K_BEFORE,
  LEVEL,
  MIN_EXPECTED,
  N_SESSIONS,
  RESAMPLES,
  TIMES,
  cellsOf,
  chi,
  drawShuffledChi,
  fisherP,
  lessonData,
  minExpected,
  scaleTable,
  sumsOf,
  tableOf,
  testOf,
  zTestOf,
  type Data,
} from './model';
import { NULL_SPEC, keyImage, zAxis } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Liczby karty (dane stałe — liczone raz). */
export function nums(d: Data) {
  const t = tableOf(d);
  const s = sumsOf(t);
  const cells = cellsOf(t);
  const yates = cellsOf(t, true);
  const r = chi(t);
  const rY = chi(t, true);
  const zr = zTestOf(d);
  const pBefore = d.kBefore / d.nBefore;
  const pAfter = d.kAfter / d.nAfter;
  const rd = zr.effects.find((e) => e.key === 'riskDifference')!;
  return {
    t, s, cells, yates, r, rY, z: zr.statistic, pZ: zr.pValue, pBefore, pAfter,
    /** spadek w punktach procentowych (przed − po) i przedział */
    dropPp: (pBefore - pAfter) * 100, dropLo: rd.lower! * 100, dropHi: rd.upper! * 100,
    rr: pAfter / pBefore, chi10: chi(scaleTable(t, TIMES)).statistic, fisher: fisherP(t), minExp: minExpected(t),
  };
}
const N = nums(lessonData());

const ROWS = ['przed', 'po'];
const COLS = ['awaria', 'bez awarii'];
const cellName = (idx: number): string => `${ROWS[Math.floor(idx / 2)]}, ${COLS[idx % 2]}`;

// ───────────────────────────── wzory ─────────────────────────────

function expectedFormulas(): LiveFormula[] {
  return [0, 1].map((j) =>
    formula(term(`oczekiwane: ${COLS[j]}`, N.cells[j].exp, 0, 'oczekiwane'), [term('suma wiersza', N.s.rows[0], 0), '×', term(`suma kolumny ${COLS[j]}`, N.s.cols[j], 0), '/', term('suma wszystkich', N.s.total, 0)]),
  );
}

function contribFormulas(): LiveFormula[] {
  const each = N.cells.map((c, i) =>
    formula(term(`wkład: ${cellName(i)}`, c.contrib, 3, 'wklad'), [term('kwadrat odległości', c.gap * c.gap, 0), '/', term('oczekiwane', c.exp, 0)]),
  );
  const expr: LiveFormula['expr'] = [];
  N.cells.forEach((c, i) => {
    if (i > 0) expr.push('+');
    expr.push(term('kwadrat odległości', c.gap * c.gap, 0), '/', term('oczekiwane', c.exp, 0));
  });
  return [...each, formula(term('χ²', N.r.statistic, 3, 'chi'), expr, 'Suma czterech wkładów.')];
}

function yatesFormulas(): LiveFormula[] {
  const c0 = N.yates[0];
  const c1 = N.yates[1];
  return [
    formula(term('odległość po poprawce', c0.dist, 1), [term('odległość', Math.abs(c0.gap), 0), '−', term('pół sesji', HALF, 1)]),
    formula(term('kwadrat odległości po poprawce', c0.dist * c0.dist, 2), [term('odległość po poprawce', c0.dist, 1), '×', term('odległość po poprawce', c0.dist, 1)]),
    formula(term('χ² z poprawką', N.rY.statistic, 3, 'chi'), [
      term('2 kratki z awarią', 2, 0), '×', term('kwadrat po poprawce', c0.dist * c0.dist, 2), '/', term('oczekiwane awarie', c0.exp, 0), '+',
      term('2 kratki bez awarii', 2, 0), '×', term('kwadrat po poprawce', c1.dist * c1.dist, 2), '/', term('oczekiwane bez awarii', c1.exp, 0),
    ]),
    formula(term('wartość p z poprawką', N.rY.pValue, 4, 'p'), [term('pole rozkładu chi-kwadrat za wynikiem', N.rY.pValue, 4)]),
  ];
}

const simFormulas = (c: C): LiveFormula[] =>
  c.sim ? [formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term('skrajne wyniki plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie tasowania plus jeden', c.sim.values.length + 1, 0)])] : [];

// ───────────────────────────── predykcja w kroku 2 ─────────────────────────────

export const PREDICT_EXPECTED = '8.B11-p-oczekiwane';
const TRUTH = N.cells[2].exp;

export function expectedVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(a - TRUTH) <= 0.5) return 'trafione';
  if (Math.abs(a - K_AFTER) <= 0.5 || Math.abs(a - K_BEFORE) <= 0.5) return 'daleko';
  return Math.abs(a - TRUTH) <= 10 ? 'blisko' : 'daleko';
}

const predictExpected: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_EXPECTED,
  title: 'Ile awarii bez efektu?',
  prompt: `Wszystkich awarii jest ${fmtInt(N.s.cols[0])} na ${fmtInt(N.s.total)} sesji, w grupie „po” jest ${fmtInt(N.s.rows[1])} sesji. **Ile awarii spodziewalibyśmy się po buildzie, gdyby build nic nie zmienił** (sumy brzegowe bez zmian)?`,
  input: { type: 'number', min: 0, max: N.s.rows[1], step: 1, format: (v) => fmtCountCase(v, 'awaria', 'awarii') },
  hints: [
    'Bez efektu odsetek awarii jest w obu wierszach taki sam jak w całej tabeli.',
    'Odsetek awarii w całej tabeli: wszystkie awarie / wszystkie sesje.',
    `${fmtInt(N.s.rows[1])} × ${fmtInt(N.s.cols[0])} / ${fmtInt(N.s.total)}`,
  ],
  explanation: 'Liczba awarii „bez efektu” = suma wiersza × suma kolumny / suma wszystkich, czyli wspólny odsetek awarii razy liczba sesji w wierszu.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = expectedVerdict(a);
    let comment = `Wspólny odsetek awarii (${fmtInt(N.s.cols[0])} / ${fmtInt(N.s.total)}) razy ${fmtInt(N.s.rows[1])} sesji. Oczekiwane leży między ${fmtInt(K_AFTER)} a ${fmtInt(K_BEFORE)}, bo „bez efektu” miesza oba wiersze.`;
    if (Math.abs(a - K_AFTER) <= 0.5) comment = 'To liczba zaobserwowana po buildzie. Oczekiwana mówi, ile byłoby, gdyby build nic nie zmienił — liczymy ją z sum brzegowych, nie przepisujemy z danych.';
    else if (Math.abs(a - K_BEFORE) <= 0.5) comment = 'To liczba awarii przed buildem. „Bez efektu” nie znaczy „jak przed” — oba wiersze dostają ten sam, wspólny odsetek z całej tabeli.';
    return { truthText: fmtCountCase(TRUTH, 'awaria', 'awarii'), verdict, comment };
  },
  samples: { correct: TRUTH, wrong: K_AFTER },
};

// ───────────────────────────── kroki ─────────────────────────────

const full = (c: C, contrib = 1) => keyImage(tableOf(c.data), { expected: 1, contrib });

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i tabela',
    what: () => {
      const { t, s } = N;
      return `Te same ${fmtInt(s.total)} sesji co w teście dwóch odsetków (zob. 8.B10) układamy w [[tabela krzyżowa|tabelę krzyżową]] (contingency table) 2 × 2: wiersze to build (przed / po), kolumny — awaria tak / nie. Przed: ${fmtInt(t[0][0])} awarii i ${fmtInt(t[0][1])} sesji bez awarii; po: ${fmtInt(t[1][0])} i ${fmtInt(t[1][1])}. [[liczby brzegowe|Liczby brzegowe]] (marginal totals): wiersze po ${fmtInt(s.rows[0])}, kolumny ${fmtInt(t[0][0])} + ${fmtInt(t[1][0])} = ${fmtInt(s.cols[0])} i ${fmtInt(t[0][1])} + ${fmtInt(t[1][1])} = ${fmtInt(s.cols[1])}, razem ${fmtInt(s.total)}. Jeden klocek to ${fmtInt(BLOCK)} sesji.`;
    },
    why: 'Te same dane, inny zapis. Tabelę da się potem rozszerzyć na więcej kategorii (zob. 8.D8) — dlatego raporty jakości tak chętnie liczą na niej test chi-kwadrat.',
    formulas: () => [0, 1].map((j) => formula(term(`suma kolumny ${COLS[j]}`, N.s.cols[j], 0), [term('przed', N.t[0][j], 0), '+', term('po', N.t[1][j], 0)])),
  },
  {
    id: 'oczekiwane',
    stage: 'miara',
    title: 'Gdyby nic się nie zmieniło',
    predict: predictExpected,
    what: () => {
      const { s, cells } = N;
      return `Gdyby build nic nie zmienił, odsetek awarii byłby w obu wierszach taki sam jak w całej tabeli: ${fmtInt(s.cols[0])} / ${fmtInt(s.total)} = ${fmtFixed(s.cols[0] / s.total, 2)}. [[liczebność oczekiwana|Liczebność oczekiwana]] (expected count) = suma wiersza × suma kolumny / suma wszystkich. Awaria: ${fmtInt(s.rows[0])} × ${fmtInt(s.cols[0])} / ${fmtInt(s.total)} = ${fmtInt(cells[0].exp)}; bez awarii: ${fmtInt(s.rows[0])} × ${fmtInt(s.cols[1])} / ${fmtInt(s.total)} = ${fmtInt(cells[1].exp)}. Tak samo w obu wierszach, bo oba mają po ${fmtInt(s.rows[0])} sesji. Obrysy pokazują oczekiwane, podświetlone klocki — nadmiar albo brak.`;
    },
    why: 'Tabela oczekiwanych to świat bez efektu zapisany w kratkach: te same sumy brzegowe, ale wiersz nie wpływa na kolumnę. Teraz każdą kratkę porównamy z jej oczekiwaną.',
    formulas: expectedFormulas,
    emphasize: () => ['oczekiwane', 'odstep'],
  },
  {
    id: 'wklady',
    stage: 'miara',
    title: 'Odległość od świata bez efektu',
    what: () => {
      const { cells, r } = N;
      const gaps = cells.map((c) => `${fmtInt(c.obs)} − ${fmtInt(c.exp)} = ${fmtNum(c.gap, 1)}`).join(', ');
      const sumText = cells.map((c) => `${fmtInt(c.gap * c.gap)} / ${fmtInt(c.exp)}`).join(' + ');
      return `Odległości od oczekiwanych: ${gaps}. W tabeli 2 × 2 wszystkie są równe co do wielkości, bo sumy brzegowe są ustalone. W każdej kratce odległość podnosimy do kwadratu (${fmtInt(Math.abs(cells[0].gap))} × ${fmtInt(Math.abs(cells[0].gap))} = ${fmtInt(cells[0].gap ** 2)}) i dzielimy przez oczekiwane; wkłady sumujemy: χ² = ${sumText} = ${fmtFixed(r.statistic, 3)}. To [[test chi-kwadrat dla tabeli 2×2]] (chi-squared test for a 2×2 table) — jego miarą jest [[statystyka chi-kwadrat]] (chi-squared statistic).`;
    },
    why: () => {
      const { cells } = N;
      return `Dzielenie przez oczekiwane sprawia, że ${fmtInt(Math.abs(cells[0].gap))} awarii za dużo waży więcej (${fmtFixed(cells[0].contrib, 3)}) niż ${fmtInt(Math.abs(cells[1].gap))} sesji bez awarii za dużo (${fmtFixed(cells[1].contrib, 3)}) — awarii jest mało, więc ta sama odległość jest dla nich względnie większa.`;
    },
    formulas: contribFormulas,
    animate: {
      duration: 3,
      lead: 'Każda odległość podnosi się do kwadratu i dzieli przez oczekiwane — paski wkładów rosną.',
      frame: (_prev, next, t) => full(next, t),
    },
    emphasize: () => ['wklad', 'chi'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    what: () => {
      const { t, s, r, z } = N;
      return `Przy ustalonych sumach brzegowych wystarczy znać jedną kratkę, żeby znać trzy pozostałe: ${fmtInt(s.rows[0])} − ${fmtInt(t[0][0])} = ${fmtInt(t[0][1])} sesji bez awarii przed, ${fmtInt(s.cols[0])} − ${fmtInt(t[0][0])} = ${fmtInt(t[1][0])} awarii po. Dlatego tabela 2 × 2 ma ${fmtInt(r.df ?? NaN)} [[stopnie swobody|stopień swobody]] (degree of freedom). Bez efektu χ² skakałoby według [[rozkład chi-kwadrat|rozkładu chi-kwadrat]] o ${fmtCountCase(r.df ?? NaN, 'stopniu', 'stopniach')} swobody; [[wartość p]] = szansa wyniku powyżej ${fmtFixed(r.statistic, 3)} = ${fmtFixed(r.pValue, 4)}. Oś z nad wykresem: z testu dwóch odsetków wynosiło ${fmtFixed(z, 4)}, a ${fmtFixed(z, 4)} × ${fmtFixed(z, 4)} = ${fmtFixed(z * z, 3)} — ta sama liczba (w 8.B10 zaokrągliliśmy z do dwóch miejsc; tu potrzeba czterech, żeby kwadrat zgadzał się do tysięcznych).`;
    },
    why: 'Dla tabeli 2 × 2 test chi-kwadrat i test dwóch odsetków (two-proportion z-test) to jeden test: χ² to kwadrat z, a ogon chi-kwadrat za z do kwadratu to oba ogony dzwonu za ±z — stąd ta sama wartość p.',
    formulas: () => [
      formula(term('z do kwadratu', N.z * N.z, 3, 'z'), [term('z', N.z, 4), '×', term('z', N.z, 4)]),
      formula(term('wartość p', N.r.pValue, 4, 'p'), [term('pole rozkładu chi-kwadrat za wynikiem', N.r.pValue, 4, 'ogon')]),
    ],
    animate: {
      duration: 2.5,
      lead: 'Nad osią χ² pojawia się oś z z testu dwóch odsetków.',
      frame: (_prev, next, t) => [...full(next), ...zAxis(next.result, N.z, ease(t))],
    },
    emphasize: () => ['z', 'wynik', 'ogon', 'p'],
  },
  {
    id: 'yates',
    stage: 'swiat',
    title: `Skąd ${fmtFixed(N.rY.pValue, 4)} w scipy`,
    what: () => {
      const { yates, rY, cells } = N;
      const c0 = yates[0];
      const c1 = yates[1];
      const sq = fmtFixed(c0.dist * c0.dist, 2);
      return `[[poprawka Yatesa|Poprawka Yatesa]] (Yates's continuity correction): przed podniesieniem do kwadratu każda odległość maleje o pół sesji — to [[poprawka na ciągłość]] (continuity correction), opisana wcześniej (zob. 3.19). Odległość ${fmtInt(Math.abs(cells[0].gap))} − ${fmtNum(HALF, 1)} = ${fmtNum(c0.dist, 1)}, jej kwadrat ${fmtNum(c0.dist, 1)} × ${fmtNum(c0.dist, 1)} = ${sq}. χ² z poprawką = 2 × ${sq} / ${fmtInt(c0.exp)} + 2 × ${sq} / ${fmtInt(c1.exp)} = ${fmtFixed(rY.statistic, 3)}, p = ${fmtFixed(rY.pValue, 4)}. Funkcja scipy.stats.chi2_contingency robi to domyślnie dla tabel 2 × 2; rachunek ręczny i test dwóch odsetków — nie.`;
    },
    why: () => `Przy ${fmtInt(N.s.total)} sesjach różnica nie zmienia wniosku; przy kilkudziesięciu sesjach bywa duża (pułapka 2, zadanie 3). Zanim porównasz dwa raporty, sprawdź, czy oba liczyły z poprawką.`,
    formulas: yatesFormulas,
    emphasize: () => ['chi', 'p'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Miara rośnie razem z liczbą sesji, więc wpisanie procentów zamiast liczb zmienia wynik (pułapka 1); przy małych oczekiwanych krzywa przestaje pasować (pułapka 3).',
    formulas: () => [formula(term('najmniejsza liczebność oczekiwana', N.minExp, 0, 'oczekiwane'), [term('suma wiersza', N.s.rows[0], 0), '×', term('suma kolumny awaria', N.s.cols[0], 0), '/', term('suma wszystkich', N.s.total, 0)])],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: () => {
      const { pBefore, pAfter, dropPp, dropLo, dropHi, rr, chi10 } = N;
      return `Jak w teście dwóch odsetków: odsetek awarii spadł z ${fmtPct(pBefore)} do ${fmtPct(pAfter)}, czyli o ${fmtFixed(dropPp, 1)} [[punkt procentowy|punktu procentowego]] (przedział ${fmtInt(LEVEL * 100)}%: od ${fmtFixed(dropLo, 1)} do ${fmtFixed(dropHi, 1)} punktu). [[ryzyko względne|Ryzyko względne]] (relative risk) = ${fmtFixed(pAfter, 2)} / ${fmtFixed(pBefore, 2)} = ${fmtFixed(rr, 2)}. Sama liczba χ² nie jest [[wielkość efektu|wielkością efektu]]: przy tych samych odsetkach i ${fmtInt(TIMES)} razy większej liczbie sesji wyniosłaby ${fmtFixed(chi10, 3)}.`;
    },
    why: '„Istotne” mówi tylko, że świat bez efektu źle tłumaczy dane. Ile ta zmiana jest warta, mówi różnica odsetków z przedziałem.',
    formulas: () => [
      formula(term('spadek w punktach procentowych', N.dropPp, 1), [term('odsetek przed (%)', N.pBefore * 100, 0), '−', term('odsetek po (%)', N.pAfter * 100, 0)]),
      formula(term('ryzyko względne', N.rr, 2), [term('odsetek po', N.pAfter, 2), '/', term('odsetek przed', N.pBefore, 2)]),
    ],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `[[test permutacyjny|Tasowanie etykiet]] buildów (zob. 7.1): ${fmtInt(sim.values.length)} razy losowo rozdajemy etykiety „przed/po” między ${fmtInt(N.s.total)} sesji (po ${fmtInt(N.s.rows[0])}), układamy nową tabelę i liczymy χ². W tym losowaniu wyników co najmniej ${fmtFixed(N.r.statistic, 3)} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (krzywa: ${fmtFixed(N.r.pValue, 4)}). Histogram z tasowań układa się wzdłuż krzywej chi-kwadrat.`;
    },
    why: `Krzywa chi-kwadrat to skrót tasowania. Tasowanie policzone dokładnie, bez losowania, to test dokładny Fishera (Fisher's exact test, zob. 8.B12): tu p = ${fmtFixed(N.fisher, 4)}.`,
    formulas: simFormulas,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: () =>
      `Test chi-kwadrat na tabeli liczy to samo co test dwóch odsetków: χ² = ${fmtFixed(N.r.statistic, 3)}, czyli z do kwadratu, p = ${fmtFixed(N.r.pValue, 4)} (scipy z poprawką Yatesa: ${fmtFixed(N.rY.pValue, 4)}). Odsetek awarii spadł o ${fmtFixed(N.dropPp, 1)} punktu procentowego.`,
    why: 'Jeden test, dwa zapisy. Różnica w p to opcja narzędzia, nie sprzeczność.',
    formulas: () => [formula(term('χ²', N.r.statistic, 3, 'chi'), [term('z', N.z, 4, 'z'), '×', term('z', N.z, 4, 'z')], 'Ta sama liczba co suma wkładów kratek.')],
    emphasize: () => ['wynik', 'chi'],
  },
];

export default buildTestCard<Data>({
  id: '8.B11',
  title: 'Te same awarie w tabeli — ile odbiega od „gdyby nic się nie zmieniło”?',
  cardName: 'chi-kwadrat 2×2',
  level: 'rdzeń',
  requires: ['8.B10'],
  defaultSeed: 1,
  question: () =>
    `Te same dane co w teście dwóch odsetków (zob. 8.B10): Arena, średni sprzęt, **${fmtInt(N_SESSIONS)} sesji przed** buildem ${BUILD} (**${fmtInt(K_BEFORE)}** awarii) i **${fmtInt(N_SESSIONS)} po** (**${fmtInt(K_AFTER)}** awarii). Raport jakości trzyma je jako tabelę 2 × 2 (build × awaria tak / nie) i liczy „test chi-kwadrat” — scipy daje p = ${fmtFixed(N.rY.pValue, 4)}, a test dwóch odsetków dał ${fmtP(N.pZ)}. Co liczy test chi-kwadrat na tabeli, dlaczego wynik prawie się zgadza — i skąd ta mała różnica?`,
  data: () => lessonData(),
  test: testOf,
  card: {
    pytanie: 'mniej awarii po?',
    dane: () => `tabela 2 × 2, ${fmtInt(N.s.total)}`,
    miara: (c) => `χ² = ${fmtFixed(c.result.statistic, 3)}`,
    efekt: () => `spadek o ${fmtFixed(N.dropPp, 1)} punktu`,
  },
  nullDist: NULL_SPEC,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet buildów',
    resamples: RESAMPLES,
    draw: drawShuffledChi,
    axis: 'null',
    tails: 'greater',
    lead: 'Tasujemy etykiety buildów, układamy tabelę od nowa i liczymy χ² — histogram rośnie na tle krzywej.',
  },
  assumptions: [
    { short: 'sesja w jednej kratce', text: 'każda sesja leży w dokładnie jednej kratce, a sesje są niezależne — jak w teście dwóch odsetków (zob. 8.B10);' },
    { short: 'liczby, nie procenty', text: 'w tabeli stoją **liczby sesji**, nie procenty (pułapka 1);' },
    {
      short: `oczekiwane co najmniej ${fmtInt(MIN_EXPECTED)}`,
      text: `wszystkie liczebności oczekiwane wynoszą co najmniej ok. ${fmtInt(MIN_EXPECTED)} (tu najmniejsza: ${fmtInt(N.minExp)}) — przy mniejszych rozkład chi-kwadrat źle opisuje miarę i lepiej liczyć dokładnie (zob. 8.B12). To ta sama troska co reguła „ok. 10 awarii w grupie” z testu dwóch odsetków (zob. 8.B10), tylko liczona na oczekiwanych.`,
    },
  ],
  steps,
  scene: (c) => {
    const actors = keyImage(tableOf(c.data), { expected: c.reached('oczekiwane') ? 1 : 0, contrib: c.reached('wklady') ? 1 : 0 });
    if (c.reached('swiat')) actors.push(...zAxis(c.result, N.z, 1));
    return actors;
  },
  caption: (c) =>
    c.reached('swiat')
      ? `Góra — tabela z klocków (1 klocek = ${fmtInt(BLOCK)} sesji); środek — wkłady do χ²; dół — świat bez efektu.`
      : `Tabela 2 × 2 z klocków: 1 klocek = ${fmtInt(BLOCK)} sesji; kratki „bez awarii” zwinięte (przerwa osi). Niebieski — przed, pomarańczowy — po.`,
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
