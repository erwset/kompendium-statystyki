/**
 * LEKCJA 8.B10 „Test dwóch odsetków” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B10.md. Ten plik: kroki karty, wiersze nakładki, predykcja kroku 2; obraz — scene.ts.
 */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, formula, normalNull, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import {
  ALPHA,
  BUILD,
  K_AFTER,
  K_BEFORE,
  LEVEL,
  MIN_CELL,
  N_SESSIONS,
  RESAMPLES,
  SHARES_AFTER,
  SHARES_BEFORE,
  Z95,
  lessonData,
  mixRate,
  numsData,
  observedZ,
  shuffleZ,
  testOf,
  type Data,
} from './model';
import { CRASH_CHANCE, HARDWARE } from '../../world';
import { keyImage, keyStateOf, pct1, pct2, pp1, pp2 } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const lvl = fmtInt(LEVEL * 100);
const PP = 'punktu procentowego';
const minCell = (d: Data): number => Math.min(d.kBefore, d.nBefore - d.kBefore, d.kAfter, d.nAfter - d.kAfter);
const relDrop = (rr: number): string => fmtInt((1 - rr) * 100);

// ───────────────────────────── wzory ─────────────────────────────

function rateFormulas(c: C): LiveFormula[] {
  const n = numsData(c.data);
  return [
    formula(term('odsetek przed', n.pBefore, 3, 'przed'), [term('sesje z awarią przed', c.data.kBefore, 0), '/', term('sesje przed', c.data.nBefore, 0)]),
    formula(term('odsetek po', n.pAfter, 3, 'po'), [term('sesje z awarią po', c.data.kAfter, 0), '/', term('sesje po', c.data.nAfter, 0)]),
  ];
}

function worldFormulas(c: C): LiveFormula[] {
  const d = c.data;
  const n = numsData(d);
  return [
    formula(term('wspólny odsetek', n.pooled, 2, 'wspolny'), [term('wszystkie awarie', d.kBefore + d.kAfter, 0), '/', term('wszystkie sesje', d.nBefore + d.nAfter, 0)]),
    formula(term('błąd standardowy (świat bez efektu)', n.se0, 5), [
      'pierwiastek z (',
      term('wspólny odsetek', n.pooled, 2, 'wspolny'),
      '× (1 −',
      term('wspólny odsetek', n.pooled, 2, 'wspolny'),
      ') × (1 /',
      term('sesje przed', d.nBefore, 0),
      '+ 1 /',
      term('sesje po', d.nAfter, 0),
      '))',
    ]),
  ];
}

function zFormulas(c: C): LiveFormula[] {
  const n = numsData(c.data);
  return [
    formula(term('z', n.z, 2, 'roznica'), ['(', term('odsetek przed', n.pBefore, 3, 'roznica'), '−', term('odsetek po', n.pAfter, 3, 'roznica'), ') /', term('błąd standardowy (świat bez efektu)', n.se0, 5)]),
    formula(term('wartość p', n.p, 3, 'p'), ['2 ×', term('szansa dzwonu powyżej z', n.p / 2, 4, 'ogon')]),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const n = numsData(c.data);
  const se = n.seDiff * 100;
  const margin = Z95 * se;
  const d = n.diff * 100;
  return [
    formula(term('margines (pp)', margin, 2), [term('granica dzwonu', Z95, 2), '×', term('błąd standardowy różnicy (pp)', se, 3)], 'Błąd standardowy przedziału liczymy z obu odsetków osobno, nie ze wspólnego.'),
    formula(term('dolny koniec (pp)', n.lo * 100, 2, 'przedzial'), [term('różnica (pp)', d, 1, 'roznica'), '−', term('margines (pp)', margin, 2)]),
    formula(term('górny koniec (pp)', n.hi * 100, 2, 'przedzial'), [term('różnica (pp)', d, 1, 'roznica'), '+', term('margines (pp)', margin, 2)]),
    formula(term('ryzyko względne', n.rr, 2), [term('odsetek po', n.pAfter, 3, 'po'), '/', term('odsetek przed', n.pBefore, 3, 'przed')]),
    formula(term('sesji na jedną unikniętą awarię', n.nnt, 0), ['1 /', term('różnica odsetków', n.diff, 3, 'roznica')]),
  ];
}

function mixFormula(label: string, shares: readonly number[]): LiveFormula {
  const expr: Array<string | ReturnType<typeof term>> = [];
  HARDWARE.forEach((h, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(`udział: ${h.name}`, shares[i], 2), '×', term(`szansa awarii: ${h.name} (%)`, CRASH_CHANCE[i] * 100, 0));
  });
  return formula(term(label, mixRate(shares) * 100, 2), expr);
}

// ───────────────────────────── predykcja w kroku 2 ─────────────────────────────

export const PREDICT_OVERLAP = '8.B10-p-nakladanie';

const predictOverlap: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_OVERLAP,
  title: 'Wąsy zachodzą — co zrobi test?',
  prompt: `Wąsy obu słupków zachodzą na siebie. Czy test różnicy odrzuci „brak zmian” na poziomie ${fmtPct(ALPHA)}?`,
  input: {
    type: 'choice',
    options: [
      { id: 'nie', text: 'nie — skoro przedziały się nakładają, różnicy nie ma' },
      { id: 'tak', text: 'tak — może odrzucić mimo nakładania' },
      { id: 'symulacja', text: 'nie da się tego powiedzieć bez symulacji' },
    ],
  },
  hints: [
    'Test pyta o różnicę, a nie o każdy słupek osobno.',
    'Niepewność różnicy nie jest sumą dwóch wąsów: błędy dodają się jak kwadraty.',
    'Przedział różnicy jest węższy niż dwa wąsy razem, więc może ominąć zero, choć wąsy się stykają.',
  ],
  explanation: 'Nakładające się przedziały grup nie przesądzają o teście. O różnicy mówi błąd standardowy różnicy, a ten jest mniejszy niż suma dwóch wąsów.',
  revealAt: 'miara',
  reveal: (answer, state) => {
    const p = (state as { result: { pValue: number } }).result.pValue;
    const truth = p < ALPHA ? 'tak' : 'nie';
    const truthText = p < ALPHA ? `odrzuca (p = ${fmtP(p)})` : `nie odrzuca (p = ${fmtP(p)})`;
    if (answer === truth) return { truthText, verdict: 'trafione', comment: 'Wąsy grup to nie przedział różnicy. Różnica stoi dalej od zera niż granica testu.' };
    if (answer === 'symulacja') return { truthText, verdict: 'daleko', comment: 'Wystarczy wzór: różnica podzielona przez błąd standardowy różnicy. Symulacja w kroku „Odpowiednik symulacyjny” da ten sam wniosek.' };
    return { truthText, verdict: 'daleko', comment: 'To najczęstszy błąd odczytu wykresu. Wąsy grup się nakładają, a przedział różnicy nie obejmuje zera — liczy się ten drugi.' };
  },
  samples: { correct: 'tak', wrong: 'nie' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const d = c.data;
      const n = numsData(d);
      return `Słupki rosną. Odsetek przed = ${fmtInt(d.kBefore)} / ${fmtInt(d.nBefore)} = ${pct1(n.pBefore)}, odsetek po = ${fmtInt(d.kAfter)} / ${fmtInt(d.nAfter)} = ${pct1(n.pAfter)}. Różnica wynosi ${pp1(n.diff)} [[punkt procentowy|${PP}]]. Jednostką jest sesja: każda kończy się awarią albo nie.`;
    },
    why: 'Karta zaczyna się od tego, co liczymy i na czym: odsetek sesji z awarią w dwóch niezależnych tygodniach. Jeden wiersz tabeli to jedna sesja.',
    formulas: rateFormulas,
    animate: {
      duration: 1.5,
      lead: 'Słupki odsetka awarii rosną od zera.',
      frame: (_prev, next, t) => keyImage(next.data, { ...keyStateOf(next), grow: Math.max(0.001, ease(t)) }),
    },
    emphasize: () => ['przed', 'po'],
  },
  {
    id: 'przedzialy',
    stage: 'pytanie',
    title: 'Dwa przedziały i ich pułapka',
    predict: predictOverlap,
    what: (c) => {
      const n = numsData(c.data);
      const lo = Math.max(n.wBefore[0], n.wAfter[0]);
      const hi = Math.min(n.wBefore[1], n.wAfter[1]);
      return `Każdy słupek dostaje wąsy [[przedział wilsona|przedziału Wilsona]] ${lvl}% (zob. 6.6): przed ${pct2(n.wBefore[0])} … ${pct2(n.wBefore[1])}%, po ${pct2(n.wAfter[0])} … ${pct2(n.wAfter[1])}%. Wąsy zachodzą na siebie od ${pct2(lo)} do ${pct2(hi)}% (podświetlony pas).`;
    },
    why: 'Kusi odczyt „wąsy się stykają, więc różnicy nie ma”. Ale niepewność różnicy nie jest sumą dwóch wąsów — błędy dodają się jak kwadraty (zob. 6.6). Rozstrzygnie to test, a związek testu z przedziałem pokazuje lekcja „Test a przedział” (zob. 7.6).',
    emphasize: () => ['wasy', 'zakladka'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    what: (c) => {
      const d = c.data;
      const n = numsData(d);
      return `Gdyby build nic nie zmienił, oba tygodnie miałyby tę samą szansę awarii ([[hipoteza zerowa]]). Najlepiej szacuje ją [[wspólny odsetek]] (pooled proportion): wszystkie awarie / wszystkie sesje = ${fmtInt(d.kBefore + d.kAfter)} / ${fmtInt(d.nBefore + d.nAfter)} = ${fmtFixed(n.pooled, 2)} (przerywana kreska). Z niego liczymy [[błąd standardowy]] różnicy w świecie bez efektu: pierwiastek z (${fmtFixed(n.pooled, 2)} × ${fmtFixed(1 - n.pooled, 2)} × (1 / ${fmtInt(d.nBefore)} + 1 / ${fmtInt(d.nAfter)})) = ${fmtFixed(n.se0, 5)}, czyli ${fmtFixed(n.se0 * 100, 3)} ${PP}. To podstawa [[test dwóch odsetków|testu dwóch odsetków]] (two-proportion z-test).`;
    },
    why: 'Jak w [[test z dla odsetka|teście z dla odsetka]] (8.A6): rozrzut liczymy w świecie, który sprawdzamy, a nie z danych po zmianie. W świecie bez efektu oba tygodnie mają jedną szansę, więc szacujemy ją z obu naraz.',
    formulas: worldFormulas,
    emphasize: () => ['wspolny'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara i wartość p',
    what: (c) => {
      const n = numsData(c.data);
      return `z = (odsetek przed − odsetek po) / błąd standardowy = ${fmtFixed(n.diff, 3)} / ${fmtFixed(n.se0, 5)} = ${fmtFixed(n.z, 2)}. Miarka na osi różnicy odkłada od zera kolejne szerokości dzwonu. [[Wartość p]] to dwa razy szansa, że dzwon wyjdzie powyżej ${fmtFixed(n.z, 2)}: p = ${fmtP(n.p)}.`;
    },
    why: (c) => {
      const n = numsData(c.data);
      const beyond = Math.abs(n.z) > Z95;
      return `Wąsy słupków się nakładały, a różnica stoi ${fmtFixed(Math.abs(n.z), 2)} szerokości dzwonu od zera — ${beyond ? 'dalej' : 'bliżej'} niż granica ${fmtFixed(Z95, 2)} dla poziomu ${fmtPct(ALPHA)}. Dzwon w dolnym pasie pokazuje, jak rzadko świat bez efektu daje wynik tak skrajny.`;
    },
    formulas: zFormulas,
    emphasize: () => ['roznica', 'miarka', 'ogon', 'p'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const n = numsData(c.data);
      const se = n.seDiff * 100;
      const covers = n.lo < 0 && n.hi > 0;
      return `[[różnica ryzyk|Różnica ryzyk]] (risk difference) = ${pp1(n.diff)} ${PP}. Do przedziału bierzemy [[błąd standardowy różnicy]] z obu odsetków osobno (zob. 6.6): ${fmtFixed(se, 3)} ${PP}${Math.abs(se - n.se0 * 100) < 0.01 ? ` — tu prawie tyle samo co w świecie bez efektu (${fmtFixed(se, 4)} wobec ${fmtFixed(n.se0 * 100, 4)}), bo oba odsetki są podobne; liczymy go jednak inaczej` : ` — inaczej niż w świecie bez efektu (${fmtFixed(n.se0 * 100, 3)})`}. Przedział ${lvl}% = ${pp1(n.diff)} ± ${fmtFixed(Z95, 2)} × ${fmtFixed(se, 3)}, czyli od ${pp2(n.lo)} do ${pp2(n.hi)} ${PP} — ${covers ? 'obejmuje zero' : 'nie obejmuje zera, zgodnie z testem'} (zob. 7.6). [[ryzyko względne|Ryzyko względne]] (relative risk) = ${fmtFixed(n.pAfter, 3)} / ${fmtFixed(n.pBefore, 3)} = ${fmtFixed(n.rr, 2)}, czyli o ${relDrop(n.rr)}% mniej awarii względnie. Sesji na jedną unikniętą awarię: 1 / ${fmtFixed(n.diff, 3)} = ${fmtInt(n.nnt)}.`;
    },
    why: (c) => {
      const n = numsData(c.data);
      return `„Spadek o ${relDrop(n.rr)}%” (względnie) i „spadek o ${pp1(n.diff)} ${PP}” (bezwzględnie) to ta sama zmiana. Raport podaje obie i mówi, która jest która (zob. 7.5).`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'roznica'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const d = c.data;
      return `Tasujemy etykiety tygodni między wszystkimi ${fmtInt(d.nBefore + d.nAfter)} sesjami: ${fmtInt(d.kBefore + d.kAfter)} awarii zostaje, losujemy tylko, które sesje trafią do tygodnia „przed”. Robimy to ${fmtInt(sim.values.length)} razy — to [[test permutacyjny]] (zob. 7.1) — i za każdym razem liczymy z. Wyników co najmniej tak skrajnych było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (z dzwonu ${fmtP(c.result.pValue)}).`;
    },
    why: 'Wzór z dzwonem to skrót tasowania. Przy małych liczbach skrót zawodzi, a tasowanie policzone dokładnie, po wszystkich możliwych podziałach, to test dokładny Fishera (8.B12). Te same dwa tygodnie zapisane w tabeli dają test chi-kwadrat (8.B11).',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    controls: ['caly'],
    what: (c) => {
      const head = `Karta wymienia, kiedy wierzyć wynikowi: (a) ${ASSUMPTIONS[0].text} (b) ${ASSUMPTIONS[1].text} (c) ${ASSUMPTIONS[2].text}`;
      if (c.env.params.caly !== true) return `${head} Włącz przełącznik „cały sprzęt”, żeby zobaczyć (b) na liczbach.`;
      const b = mixRate(SHARES_BEFORE);
      const a = mixRate(SHARES_AFTER);
      return `${head} Przełącznik „cały sprzęt”: w każdej klasie szansa awarii jest taka sama przed i po, zmienia się tylko udział mocnego sprzętu (${fmtInt(SHARES_BEFORE[2] * 100)}% → ${fmtInt(SHARES_AFTER[2] * 100)}%). Ogółem odsetek spada z ${pct2(b)} do ${pct2(a)}%, czyli o ${pp1(b - a)} ${PP} — bez żadnej zmiany buildu.`;
    },
    formulas: (c) => (c.env.params.caly === true ? [mixFormula('ogółem przed (%)', SHARES_BEFORE), mixFormula('ogółem po (%)', SHARES_AFTER)] : []),
    why: (c) => `${pp1(numsData(c.data).diff)} ${PP} można „wyprodukować” bez buildu: wystarczą gracze z wieloma sesjami albo inny skład sprzętu. Dlatego karta pyta o założenia przed wnioskiem.`,
    caption: (c) => (c.env.params.caly === true ? 'Trzy klasy sprzętu: w każdej szansa awarii stoi w miejscu, zmienia się tylko udział.' : 'Górny pas — odsetki z wąsami; środkowy — różnica przed − po; dolny — świat bez efektu.'),
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const n = numsData(c.data);
      return `Na średnim sprzęcie odsetek awarii spadł z ${pct1(n.pBefore)} do ${pct1(n.pAfter)}: z = ${fmtFixed(n.z, 2)}, p = ${fmtP(n.p)}, przedział różnicy od ${pp2(n.lo)} do ${pp2(n.hi)} ${PP}, o ${relDrop(n.rr)}% mniej awarii względnie. Pod warunkiem, że sesje pochodzą od wielu różnych graczy, a skład sprzętu w obu tygodniach jest ten sam. Nakładające się wąsy słupków nie są argumentem przeciw.`;
    },
    why: 'Test odpowiada na pytanie raportu; założenia mówią, kiedy mu wierzyć. Przed raportem sprawdź w danych liczbę sesji na gracza i skład sprzętu w obu tygodniach.',
    formulas: (c) => [zFormulas(c)[0]],
    emphasize: () => ['roznica', 'przedzial'],
  },
];

const ASSUMPTIONS = [
  { short: 'sesje niezależne', text: 'sesje są niezależne — gdy jeden gracz ma wiele sesji, jego sesje awariują podobnie i test alarmuje za często (pułapka 2);' },
  { short: 'ten sam skład w obu tygodniach', text: 'oba tygodnie mają ten sam skład graczy i sprzętu — inaczej odsetek zmienia się bez udziału buildu (pułapka 3);' },
  {
    short: `po ok. ${fmtInt(MIN_CELL)} awarii i ${fmtInt(MIN_CELL)} sesji bez awarii`,
    text: `w każdej grupie jest co najmniej ok. ${fmtInt(MIN_CELL)} sesji z awarią i ${fmtInt(MIN_CELL)} bez — inaczej dzwon słabo przybliża rachunek i lepszy jest test dokładny Fishera (8.B12). U nas najmniejsza z tych liczb to ${fmtInt(minCell(lessonData()))}.`,
  },
];

export default buildTestCard<Data>({
  id: '8.B10',
  title: `Awarie: ${fmtPct(K_BEFORE / N_SESSIONS)} przed, ${fmtPct(K_AFTER / N_SESSIONS)} po — poprawa czy los?`,
  cardName: 'dwa odsetki',
  level: 'rdzeń',
  requires: ['6.6'],
  defaultSeed: 1,
  question: (c) => {
    const d = c.data;
    const n = numsData(d);
    return `Arena, średni sprzęt. Build ${BUILD} miał załatać wyciek pamięci. Tydzień przed: **${fmtInt(d.nBefore)} sesji, ${fmtInt(d.kBefore)} z awarią (${pct1(n.pBefore)})**; tydzień po: **${fmtInt(d.nAfter)} sesji, ${fmtInt(d.kAfter)} z awarią (${pct1(n.pAfter)})**. Na wykresie dwa słupki z przedziałami ${lvl}% — i przedziały na siebie zachodzą. Czy odsetek awarii naprawdę spadł, czy ${pp1(n.diff)} ${PP} to zwykłe wahanie tygodnia?`;
  },
  data: () => lessonData(),
  test: testOf,
  params: [{ id: 'caly', label: 'cały sprzęt', help: 'Trzy klasy sprzętu: przed i po buildzie, z udziałami klas.', kind: 'toggle', default: false }],
  card: {
    pytanie: 'awarii mniej?',
    dane: (c) => `2 × ${fmtInt(c.data.nBefore)} sesji`,
    miara: (c) => `z = ${fmtFixed(c.result.statistic, 2)}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'miara' },
    efekt: (c) => {
      const n = numsData(c.data);
      return `${pp1(n.diff)} pp, RR = ${fmtFixed(n.rr, 2)}`;
    },
  },
  nullDist: { ...normalNull({ domain: [-4, 4], axisTitle: 'miara z' }), showFrom: 'miara' },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet tygodni',
    resamples: RESAMPLES,
    draw: shuffleZ,
    observed: (d) => observedZ(d),
    axis: 'null',
    lead: 'Tasujemy etykiety tygodni między sesjami (awarie zostają na miejscu) i liczymy z od nowa — histogram rośnie na tle dzwonu.',
  },
  assumptions: ASSUMPTIONS,
  steps,
  scene: (c) => keyImage(c.data, keyStateOf(c)),
  caption: (c) => (c.reached('miara') ? 'Górny pas — odsetki z wąsami; środkowy — różnica przed − po; dolny — świat bez efektu.' : 'Niebieski — tydzień przed buildem, pomarańczowy — tydzień po.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
