/**
 * LEKCJA 8.G4 „Test Manna–Kendalla” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.G4.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, normalPdf, stepOf, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import {
  DIGITS_P,
  DIGITS_S,
  DIGITS_SLOPE,
  N_WEEKS,
  OUTAGE,
  OUTAGE_DOWN,
  OUTAGE_WEEK,
  RESAMPLES,
  ROUND_STEP,
  WEEKS,
  countVerdict,
  lessonData,
  mk,
  mkStats,
  pairsOf,
  senLine,
  sheetLine,
  shuffleDraw,
  type Data,
} from './model';
import { keyImage } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const sec = (v: number): string => fmtFixed(v, DIGITS_S);
const slope = (v: number): string => fmtFixed(v, DIGITS_SLOPE);
const pv = (p: number): string => fmtFixed(p, DIGITS_P);
const PER = 10_000;
const r3 = (v: number): number => Math.round(v * 10 ** DIGITS_SLOPE) / 10 ** DIGITS_SLOPE;
const pText = (p: number): string => (p < 0.001 ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);

const medianOf = (v: readonly number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Liczby kroków (z danych i wyniku testu). */
export function nums(c: C) {
  const xs = c.data.x;
  const n = xs.length;
  const st = mkStats(xs);
  const pairs = pairsOf(xs);
  const sorted = pairs.map((p) => p.slope).sort((a, b) => a - b);
  const outDown = pairs.filter((p) => (p.i === OUTAGE || p.j === OUTAGE) && p.sign < 0).length;
  const small = pairs.filter((p) => p.i !== OUTAGE && p.j !== OUTAGE && p.sign < 0);
  const sen = senLine(xs);
  return {
    n,
    nPairs: pairs.length,
    up: st.up,
    down: st.down,
    S: c.result.statistic,
    variance: stepOf(c.result, 'variance'),
    sd: Math.sqrt(stepOf(c.result, 'variance')),
    z: stepOf(c.result, 'z'),
    p: c.result.pValue,
    tau: c.result.effects.find((e) => e.key === 'tau')?.value ?? NaN,
    sen: sen.slope,
    senNo3: medianOf(pairs.filter((p) => p.i !== OUTAGE && p.j !== OUTAGE).map((p) => p.slope)),
    mid: [sorted[pairs.length / 2 - 1], sorted[pairs.length / 2]],
    maxSlope: sorted[sorted.length - 1],
    minSlope: sorted[0],
    outDown,
    small,
    smallMax: Math.max(...small.map((p) => xs[p.i] - xs[p.j])),
    all: sheetLine(xs),
    no3: sheetLine(xs, OUTAGE),
    first: xs[0],
    last: xs[n - 1],
  };
}

const sdOf = (r: TestResult): number => Math.sqrt(stepOf(r, 'variance'));

function swiatFormulas(c: C): LiveFormula[] {
  const { n, variance, sd, S, z, p } = nums(c);
  return [
    formula(term('wariancja S', variance, 1), [term('liczba tygodni', n, 0), '×', term('(liczba − 1)', n - 1, 0), '×', term('(2 × liczba + 5)', 2 * n + 5, 0), '/', '18']),
    formula(term('rozrzut S', sd, 2, 'ogon'), ['pierwiastek z', term('wariancji S', variance, 1)]),
    formula(term('z', z, 2, 'wynik'), ['(', term('S', S, 0), '− 1) /', term('rozrzut S', sd, 2)], 'Poprawka „− 1”: S zmienia się zawsze o 2, więc dzwon przybliżamy od połowy kroku.'),
    formula(term('wartość p', p, DIGITS_P, 'p'), [term('pole obu ogonów dzwonu dalej niż z', p, DIGITS_P, 'ogon')]),
  ];
}

function senFormulas(c: C): LiveFormula[] {
  const { n, sen, mid, first, last, S, nPairs, tau } = nums(c);
  return [
    formula(term(`nachylenie pary 1–${fmtInt(n)}`, (last - first) / (n - 1), DIGITS_SLOPE), ['(', term(`tydzień ${fmtInt(n)}`, last, DIGITS_S), '−', term('tydzień 1', first, DIGITS_S), ')', '/', term('odstęp tygodni', n - 1, 0)]),
    formula(term('nachylenie Sena', sen, DIGITS_SLOPE, 'sen'), ['(', term(`nachylenie nr ${fmtInt(nPairs / 2)} po ułożeniu`, mid[0], DIGITS_SLOPE), '+', term(`nachylenie nr ${fmtInt(nPairs / 2 + 1)}`, mid[1], DIGITS_SLOPE), ')', '/', '2'], `Mediana ${fmtInt(nPairs)} nachyleń: średnia dwóch środkowych.`),
    formula(term('zmiana przez cały szereg', r3(sen) * (n - 1), 2), [term('nachylenie Sena', sen, DIGITS_SLOPE, 'sen'), '×', term(`odstęp tygodni 1–${fmtInt(n)}`, n - 1, 0)]),
    formula(term('tau', tau, 2), [term('S', S, 0), '/', term('liczba par', nPairs, 0)]),
  ];
}

// ───────────────────────────── predykcja w kroku „miara” ─────────────────────────────

const predictOutage: PredictTask = {
  kind: 'predykcja',
  id: '8.G4-p-awaria',
  title: 'Ile par psuje awaria?',
  prompt: `Awaria w tygodniu ${fmtInt(OUTAGE_WEEK)} to najwyższa wartość całego szeregu (${sec(WEEKS[OUTAGE])} s). **Ile par „w dół” dokłada sama awaria?**`,
  input: { type: 'number', min: 0, max: 120, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Awaria tworzy parę z każdym innym tygodniem — ale „w dół” są tylko niektóre z tych par.',
    'Para jest „w dół”, gdy PÓŹNIEJSZY tydzień ma krótsze ładowanie. Które tygodnie są późniejsze od awarii?',
    `Każdy tydzień po awarii ma krótsze ładowanie niż ${sec(WEEKS[OUTAGE])} s: tyle par w dół, ile tygodni przyszło po awarii (${fmtInt(N_WEEKS)} − ${fmtInt(OUTAGE_WEEK)}).`,
  ],
  explanation: `Awaria tworzy parę „w dół” z każdym z ${fmtInt(OUTAGE_DOWN)} późniejszych tygodni. Pary z tygodniami wcześniejszymi są „w górę”, bo tam awaria jest późniejsza i większa.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = countVerdict(a, OUTAGE_DOWN);
    const comment =
      a === 1
        ? 'Jedna para to tylko sąsiad. Test porównuje awarię z KAŻDYM późniejszym tygodniem, nie tylko z następnym.'
        : a === N_WEEKS - 1
          ? `Tyle par tworzy awaria w ogóle. Ale pary z tygodniami wcześniejszymi (${fmtInt(OUTAGE)}) są „w górę”.`
          : `Awaria jest większa od każdego z ${fmtInt(OUTAGE_DOWN)} późniejszych tygodni. To ${fmtInt(OUTAGE_DOWN)} par ze ${fmtInt((N_WEEKS * (N_WEEKS - 1)) / 2)} — prosta z arkusza zareagowała na nią dużo mocniej.`;
    return { truthText: fmtInt(OUTAGE_DOWN), verdict, comment };
  },
  samples: { correct: OUTAGE_DOWN, wrong: 1 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    controls: ['bez3'],
    what: (c) => {
      const { all, no3, n } = nums(c);
      const { first, last } = nums(c);
      return `Kropki to mediany ${fmtInt(n)} tygodni; w ostatnim tygodniu ładowanie trwa dłużej niż w pierwszym o ${sec(last)} − ${sec(first)} = ${sec(last - first)} s. Szara prosta to linia trendu z arkusza (zob. 9.1): ${slope(all.slope)} s na tydzień, p = ${fmtFixed(all.p, 2)}. Ta sama prosta bez tygodnia ${fmtInt(OUTAGE_WEEK)}: ${slope(no3.slope)} s na tydzień, ${pText(no3.p)}. Przełącz „bez tygodnia ${fmtInt(OUTAGE_WEEK)}” i patrz na prostą.`;
    },
    why: (c) => `Jedna awaria przekręca prostą: ${sec(c.data.x[OUTAGE])} s na początku szeregu ciągnie jej lewy koniec w górę. Potrzebna miara, dla której ${sec(c.data.x[OUTAGE])} s to po prostu „najwyższa wartość” — bez względu na to, o ile najwyższa.`,
    formulas: (c) => {
      const { n, first, last } = nums(c);
      return [formula(term('zmiana od pierwszego do ostatniego tygodnia', last - first, DIGITS_S), [term(`tydzień ${fmtInt(n)}`, last, DIGITS_S), '−', term('tydzień 1', first, DIGITS_S)])];
    },
    emphasize: () => ['arkusz', 'tydzien'],
  },
  {
    id: 'pary',
    stage: 'miara',
    title: 'Pary w czasie',
    what: (c) => {
      const { n, nPairs } = nums(c);
      return `Łączymy każdy tydzień z każdym późniejszym: ${fmtInt(n)} × ${fmtInt(n - 1)} / 2 = ${fmtInt(nPairs)} par. Odcinek jest niebieski, gdy późniejszy tydzień ma dłuższe ładowanie, a pomarańczowy, gdy krótsze. Pytamy o [[trend monotoniczny]] (monotonic trend): czy szereg w czasie stale rośnie albo stale maleje. To [[zależność monotoniczna]] (zob. 1.11), w której pierwszą kolumną jest czas.`;
    },
    why: 'Trend to „później bywa więcej”. Kolor pary zależy tylko od tego, która z dwóch wartości jest większa, a nie o ile — więc da się go policzyć bez żadnej prostej.',
    formulas: (c) => {
      const { n, nPairs } = nums(c);
      return [formula(term('liczba par', nPairs, 0), [term('liczba tygodni', n, 0), '×', term('(liczba tygodni − 1)', n - 1, 0), '/', '2'])];
    },
    animate: {
      duration: 4,
      lead: 'Odcinki par pojawiają się kolejno: najpierw wszystkie pary pierwszego tygodnia, potem drugiego i tak dalej.',
      frame: (_prev, next, t) => keyImage(next, { shown: Math.round(t * nums(next).nPairs) }),
    },
    emphasize: () => ['pary-gora', 'pary-dol'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara S',
    predict: predictOutage,
    what: (c) => {
      const { up, down, S, outDown, small, smallMax } = nums(c);
      const ex = small.slice(0, 2).map((p) => `${sec(c.data.x[p.i])} → ${sec(c.data.x[p.j])}`);
      return `Liczymy odcinki: niebieskich (później większy) jest ${fmtInt(up)}, pomarańczowych (później mniejszy) ${fmtInt(down)}. **S = pary w górę − pary w dół = ${fmtInt(up)} − ${fmtInt(down)} = ${fmtInt(S)}.** Z pomarańczowych ${fmtInt(outDown)} to pary awarii z późniejszymi tygodniami; pozostałe ${fmtInt(small.length)} to drobne spadki o najwyżej ${sec(smallMax)} s, np. ${ex.join(' i ')}.`;
    },
    why: (c) => {
      const { outDown, nPairs, all, no3 } = nums(c);
      return `Awaria kosztuje ${fmtInt(outDown)} par ze ${fmtInt(nPairs)}, a prostą z arkusza zmieniła z ${slope(no3.slope)} na ${slope(all.slope)} s na tydzień. S liczy tylko kierunki, więc jedna wartość nie przeważy reszty.`;
    },
    formulas: (c) => {
      const { up, down, S } = nums(c);
      return [
        formula(term('S', S, 0, 'S'), [term('pary w górę', up, 0, 'pary-gora'), '−', term('pary w dół', down, 0, 'pary-dol')]),
        formula(term('pary w dół od awarii', OUTAGE_DOWN, 0, 'pary-dol'), [term('liczba tygodni', N_WEEKS, 0), '−', term('tydzień awarii', OUTAGE_WEEK, 0)]),
      ];
    },
    emphasize: () => ['S', 'pary-dol'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez trendu: losowa kolejność tygodni',
    what: (c) => {
      const { n, variance, sd, S, z, p } = nums(c);
      return `Bez trendu każde ułożenie tych ${fmtInt(n)} wartości jest równie możliwe — tak, jakby tygodnie potasować. S skacze wtedy wokół 0, a rozrzut daje ten sam wzór co w teście Kendalla (zob. 8.F2): wariancja S = liczba × (liczba − 1) × (2 × liczba + 5) / 18 = ${fmtInt(n)} × ${fmtInt(n - 1)} × ${fmtInt(2 * n + 5)} / 18 = ${fmtFixed(variance, 1)}, rozrzut S = pierwiastek z ${fmtFixed(variance, 1)} = ${fmtFixed(sd, 2)}. Nasze S leży o z = (S − 1) / rozrzut S = (${fmtInt(S)} − 1) / ${fmtFixed(sd, 2)} = ${fmtFixed(z, 2)} rozrzutu od zera, więc [[wartość p]] = ${pv(p)} (dwustronnie, z dzwonu). To [[test manna–kendalla|test Manna–Kendalla]] (Mann–Kendall trend test): test Kendalla, w którym pierwszą kolumną jest czas.`;
    },
    why: (c) => `Według dzwonu losowa kolejność tygodni dawałaby tak dużą przewagę par w jedną stronę (w górę albo w dół) mniej więcej ${fmtInt(Math.round(nums(c).p * PER))} razy na ${fmtInt(PER)} ułożeń. Poprawka „− 1” bierze się stąd, że S zmienia się zawsze o 2, więc dzwon przybliżamy od połowy kroku.`,
    formulas: swiatFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Tasowanie naprawdę',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Tasujemy kolejność ${fmtInt(c.data.x.length)} tygodni ${fmtInt(sim.values.length)} razy i za każdym razem liczymy S od nowa — to [[test permutacyjny]] dla kolejności. Ułożeń z S co najmniej tak dalekim od zera jak ${fmtInt(sim.observed)} ${verbFor(sim.extreme, 'było', 'były', 'było')} ${fmtInt(sim.extreme)}, więc p z tasowań ≈ ${pv(sim.pValue)} (dzwon: ${pv(c.result.pValue)}). Histogram leży na krzywej dzwonu: wzór jest skrótem tego tasowania.`;
    },
    why: 'Dzwon i tasowanie dają ten sam wniosek: tak uporządkowany szereg prawie nigdy nie powstaje z losowej kolejności. Przy kilku punktach dzwon jest zgrubny — wtedy lepiej tasować.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Jak szybko rośnie? Nachylenie Sena',
    what: (c) => {
      const { n, nPairs, sen, first, last, tau, S } = nums(c);
      const total = r3(sen) * (n - 1);
      return `Dla każdej pary liczymy nachylenie pary = (późniejsza − wcześniejsza) / liczba tygodni między nimi, np. tygodnie 1 i ${fmtInt(n)}: (${sec(last)} − ${sec(first)}) / ${fmtInt(n - 1)} = ${slope((last - first) / (n - 1))}. [[nachylenie sena|Nachylenie Sena]] (Sen's slope) to mediana wszystkich ${fmtInt(nPairs)} nachyleń: **${slope(sen)} s na tydzień**, czyli przez ${fmtInt(n)} tygodni ${slope(sen)} × ${fmtInt(n - 1)} = ${fmtFixed(total, 2)} s (ok. ${fmtPct(total / first)} więcej niż w pierwszym tygodniu). Tau = S / liczba par = ${fmtInt(S)} / ${fmtInt(nPairs)} = ${fmtFixed(tau, 2)}.`;
    },
    why: (c) => {
      const { maxSlope, minSlope, senNo3, all, no3 } = nums(c);
      return `Test mówi „czy”, nachylenie Sena — „ile na tydzień”. Jak każda mediana nie daje się przekręcić awarii: pary z tygodniem ${fmtInt(OUTAGE_WEEK)} to skrajne nachylenia po obu stronach wachlarza (od ${slope(minSlope)} do ${slope(maxSlope)}), a środek prawie się nie rusza: bez tygodnia ${fmtInt(OUTAGE_WEEK)} nachylenie Sena wynosi ${slope(senNo3)} s na tydzień. Prosta z arkusza bez tygodnia ${fmtInt(OUTAGE_WEEK)} ma ${slope(no3.slope)}, a z nim ${slope(all.slope)}. Prosta o tym nachyleniu (na wykresie) przechodzi przez szereg, nie przez awarię.`;
    },
    formulas: senFormulas,
    emphasize: () => ['sen', 'wachlarz'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Założenia (a), (b) i (d) decydują, czy wartość p jest uczciwa: pamięć i rytm ją zaniżają, a remisy bez poprawki zawyżają. Założenie (c) decyduje, co wolno napisać w raporcie: „ładowanie rośnie”, ale nie „rośnie równo co tydzień”.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { n, S, p, sen, tau } = nums(c);
      const total = r3(sen) * (n - 1);
      return `Ładowanie Tarasu stale się wydłuża: S = ${fmtInt(S)}, p = ${pv(p)}, nachylenie Sena ${slope(sen)} s na tydzień (ok. ${fmtFixed(total, 2)} s przez ${fmtInt(n)} tygodni), tau ${fmtFixed(tau, 2)}. Płaska linia trendu z arkusza była skutkiem jednej awarii, więc „bez zmian” to błędny wniosek.`;
    },
    formulas: (c) => {
      const { n, up, down, S, sen } = nums(c);
      return [
        formula(term('S', S, 0, 'S'), [term('pary w górę', up, 0), '−', term('pary w dół', down, 0)]),
        formula(term('zmiana przez cały szereg', r3(sen) * (n - 1), 2), [term('nachylenie Sena', sen, DIGITS_SLOPE, 'sen'), '×', term(`odstęp tygodni 1–${fmtInt(n)}`, n - 1, 0)]),
      ];
    },
    why: 'Czy to powolny wzrost, czy kilka skoków przy wdrożeniach — test nie rozstrzyga (pułapka 1). Kiedy i czy poziom skoczył, sprawdza test punktu zmiany (zob. 8.G6).',
    emphasize: () => ['sen', 'S'],
  },
];

export default buildTestCard<Data>({
  id: '8.G4',
  title: 'Ładowanie Tarasu wydłuża się z tygodnia na tydzień?',
  cardName: 'Mann–Kendall',
  level: 'rdzeń',
  requires: [],
  defaultSeed: 5,
  question: (c) => {
    const { n, all } = nums(c);
    return `Mediana czasu ładowania Tarasu z ${fmtInt(n)} kolejnych tygodni (s): ${c.data.x.map(sec).join('; ')}. W tygodniu ${fmtInt(OUTAGE_WEEK)} padł serwer zasobów. Linia trendu w arkuszu jest prawie płaska (${slope(all.slope)} s na tydzień, p = ${fmtFixed(all.p, 2)}), więc kierownik pisze „bez zmian”. Testerka twierdzi, że ładowanie rośnie co tydzień. **Czy jest trend?**`;
  },
  data: () => lessonData(),
  test: mk,
  card: {
    pytanie: 'czy rośnie?',
    dane: (c) => `${fmtInt(c.data.x.length)} tygodni`,
    miara: (c) => `S = ${fmtInt(c.result.statistic)}`,
    p: (c) => `p = ${pv(c.result.pValue)}`,
    efekt: (c) => `Sen ${slope(nums(c).sen)} s/tydz.`,
    symulacja: (c) => (c.sim ? `p ≈ ${pv(c.sim.pValue)}` : '…'),
  },
  nullDist: {
    kind: 'continuous',
    name: (r) => `dzwon o rozrzucie ${fmtFixed(sdOf(r), 2)}`,
    short: (r) => `dzwon, rozrzut ${fmtFixed(sdOf(r), 2)}`,
    axisTitle: 'S (w górę − w dół)',
    statLabel: 'S',
    digits: 0,
    domain: () => [-96, 96],
    pdf: (x, r) => normalPdf(x / sdOf(r)) / sdOf(r),
  },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie kolejności tygodni',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => shuffleDraw(d.x)),
    axis: 'null',
    lead: 'Tasujemy kolejność tygodni i liczymy S od nowa — najpierw kilka ułożeń powoli, potem tysiące naraz.',
    unit: ['ułożenie', 'ułożenia', 'ułożeń'],
  },
  assumptions: [
    { short: 'punkty niezależne', text: 'kolejne punkty są **niezależne** — szereg z pamięcią (dobry tydzień ciągnie następny) udaje trend (zadanie 3); poprawki: dłuższe bloki, test na zmianach z tygodnia na tydzień albo wersja z efektywną liczebnością (zob. 8.G2);' },
    { short: 'bez rytmu', text: 'w szeregu nie ma rytmu (dni tygodnia, pora doby) — dane dzienne licz na pełnych tygodniach albo testem sezonowym;' },
    { short: 'pyta o kierunek', text: 'test pyta o **kierunek**, nie o kształt — jeden skok i powolny wzrost dają ten sam wynik (pułapka 1);' },
    { short: 'remisy z poprawką', text: `remisy (np. mediany zaokrąglone do ${fmtNum(ROUND_STEP)} s) wymagają wariancji S z poprawką — bez niej rozrzut wychodzi za duży, a p za duże.` },
  ],
  steps,
  params: [{ id: 'bez3', label: `bez tygodnia ${fmtInt(OUTAGE_WEEK)}`, kind: 'toggle', default: false, help: 'Linia trendu z arkusza policzona bez tygodnia z awarią.' }],
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('efekt')
      ? 'Szara prosta — arkusz, gruba prosta — nachylenie Sena; pod wykresem wachlarz nachyleń wszystkich par.'
      : c.reached('pary')
        ? 'Niebieskie odcinki: późniejszy tydzień większy; pomarańczowe: mniejszy.'
        : 'Mediany czasu ładowania Tarasu, tydzień po tygodniu.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
