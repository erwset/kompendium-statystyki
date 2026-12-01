/**
 * LEKCJA 8.D9 „Test trendu Cochrana–Armitage’a” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.D9.md. Ten plik: dane, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts, rachunek — model.ts.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { BANDS, buildTestCard, drawPerData, formula, normalNull, term, type CardCtx, type CardState, type CardStep } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import {
  ALPHA, LEVELS, POWER_CHI, POWER_RATES, POWER_TREND, POWER_WORLDS, RESAMPLES, Z_CRIT, lessonData, trendDraw, trendOf, trendTest, type Data, type Trend,
} from './model';
import { chartActors, chiText, contribActors, decompActors, levelName, pct1, slopeText, summaryText } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const STEP_ORDER = ['dane', 'nadwyzki', 'szum', 'swiat', 'nachylenie', 'moc', 'zalozenia', 'symulacja', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;

const trendOfData = (d: Data): Trend => trendOf(d.events, d.totals, d.scores);
const perLevel = (n: number): string => fmtInt(n);
const stopnie = (n: number): string => fmtCount(n, 'stopień', 'stopnie', 'stopni');
const plus = (parts: string[]): string => parts.join(' + ');
/** Suma ze znakami: „−5 − 6 + 3 + 28”. */
const signedSum = (vs: number[]): string => vs.map((v, i) => (i === 0 ? fmtNum(v) : `${v < 0 ? '−' : '+'} ${fmtNum(Math.abs(v))}`)).join(' ');
/** Liczba ujemna w iloczynie w nawiasie: „2 × (−3)”. */
const par = (t: FormulaTerm): FormulaTerm => (t.value < 0 ? { ...t, text: `(${t.text})` } : t);
const parNum = (v: number): string => (v < 0 ? `(${fmtNum(v)})` : fmtNum(v));

/** Wzór „a + b + c” z jednego składnika na poziom (etykiety: nazwa poziomu). */
function sumTerms(label: (i: number) => string, values: number[], digits: number, tag?: string): Array<FormulaTerm | string> {
  const out: Array<FormulaTerm | string> = [];
  values.forEach((v, i) => {
    if (i > 0) out.push('+');
    out.push(term(label(i), v, digits, tag));
  });
  return out;
}

// ───────────────────────────── predykcja przed krokiem 1 ─────────────────────────────

const PREDICT_TREND = '8.D9-p-trend';
const predictTrend: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TREND,
  title: 'Węższe pytanie na tych samych danych',
  prompt: 'Chi-kwadrat dla tabeli 4 × 2 pytało o dowolną różnicę między poziomami grafiki. Test, który pyta wyłącznie „czy odsetek rośnie wraz z poziomem”, da na tych samych danych wartość p…',
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'większą niż w chi-kwadrat' },
      { id: 'b', text: 'mniejszą niż w chi-kwadrat' },
      { id: 'c', text: 'taką samą, bo dane są te same' },
    ],
  },
  hints: [
    'Zastanów się, ile różnych układów odsetków sprawdza każdy z testów i który z nich pasuje do danych, które idą w górę.',
    'Chi-kwadrat rozkłada sygnał na kilka stopni swobody, test trendu zbiera go w jednym.',
    'Prawie cała wartość chi-kwadrat leży w trendzie, więc węższy test traktuje ją jako jedno, mocniejsze świadectwo.',
  ],
  explanation: 'Te same dane, ale nie to samo pytanie. Chi-kwadrat sprawdza wszystkie możliwe układy (także skoki w górę i w dół), a test trendu tylko jeden kierunek zmian.',
  revealAt: 'swiat',
  reveal: (answer, state) => {
    const r = (state as CardState<Data>).result;
    const tr = trendOfData((state as CardState<Data>).data);
    const verdict = answer === 'b' ? 'trafione' : 'daleko';
    const comment =
      answer === 'c'
        ? `Dane te same, wynik inny: chi-kwadrat daje p = ${fmtP(tr.chiP)}, test trendu ${fmtP(r.pValue)}. Zmienia się pytanie, a z nim to, ile sygnału zostaje „na wierzchu”.`
        : answer === 'a'
          ? `Odwrotnie: test trendu daje p = ${fmtP(r.pValue)}, mniej niż ${fmtP(tr.chiP)} z chi-kwadrat. Gdy dane naprawdę rosną z poziomem, węższe pytanie nie osłabia wyniku, tylko go skupia.`
          : `Tak: test trendu daje p = ${fmtP(r.pValue)}, a chi-kwadrat ${fmtP(tr.chiP)}. Ten sam sygnał, zebrany w jednym kierunku zamiast w trzech stopniach swobody.`;
    return { truthText: `p = ${fmtP(r.pValue)} (chi-kwadrat: ${fmtP(tr.chiP)})`, verdict, comment };
  },
  samples: { correct: 'b', wrong: 'c' },
};

// ───────────────────────────── kroki ─────────────────────────────

const eachN = (tr: Trend): number => tr.total / tr.k;

const rateFormulas = (c: C): LiveFormula[] =>
  c.data.events.map((x, i) =>
    formula({ label: `odsetek: ${levelName(i)}`, value: x / c.data.totals[i], text: pct1(x / c.data.totals[i]), tag: 'slupki' }, [term('awarie', x, 0, 'slupki'), '/', term('sesje poziomu', c.data.totals[i], 0)]),
  );

function excessFormulas(c: C): LiveFormula[] {
  const tr = trendOfData(c.data);
  const d = c.data;
  return [
    formula(term('wspólny odsetek', tr.pooled, 2, 'wspolny'), [term('wszystkie awarie', tr.eventsTotal, 0), '/', term('wszystkie sesje', tr.total, 0)]),
    formula(term('oczekiwane awarie na poziomie', tr.expected[0], 0), [term('sesje poziomu', d.totals[0], 0), '×', term('wspólny odsetek', tr.pooled, 2, 'wspolny')], 'Na każdym poziomie tyle samo, bo poziomy mają po tyle samo sesji.'),
    ...d.events.map((x, i) => formula(term(`nadwyżka: ${levelName(i)}`, tr.excess[i], 0, 'nadwyzka'), [term(`awarie: ${levelName(i)}`, x, 0), '−', term('oczekiwane', tr.expected[i], 0)])),
    ...d.events.map((_, i) => formula(term(`wkład: ${levelName(i)}`, tr.contrib[i], 0, 'T'), [term(`punktacja: ${levelName(i)}`, d.scores[i], 0), '×', par(term(`nadwyżka: ${levelName(i)}`, tr.excess[i], 0, 'nadwyzka'))])),
    // Zawsze „+”, wkład ze znakiem (nawias przy liczbie ujemnej dostawia formulaTermTexts). Od najwyższego poziomu:
    // wkłady ujemne (niskie poziomy) stoją na końcu — sito arytmetyki nie czyta „(−6)” w środku sumy.
    formula(term('T (suma ważonych nadwyżek)', tr.T, 0, 'T'), tr.contrib.map((v, i) => ({ v, i })).reverse().flatMap(({ v, i }, k): Array<FormulaTerm | string> => [...(k > 0 ? ['+'] : []), term(`wkład: ${levelName(i)}`, v, 0, 'T')])),
  ];
}

function noiseFormulas(c: C): LiveFormula[] {
  const tr = trendOfData(c.data);
  const d = c.data;
  const nt = d.totals.map((n, i) => n * d.scores[i]);
  const nt2 = d.totals.map((n, i) => n * d.scores[i] ** 2);
  return [
    formula(term('suma sesje × punktacja', tr.sumNT, 0), sumTerms((i) => `sesje × punktacja: ${levelName(i)}`, nt, 0)),
    formula(term('suma sesje × punktacja do kwadratu', tr.sumNT2, 0), sumTerms((i) => `sesje × punktacja do kwadratu: ${levelName(i)}`, nt2, 0)),
    formula(term('poprawka', tr.correction, 0), [term('suma sesje × punktacja', tr.sumNT, 0), 'do kwadratu /', term('wszystkie sesje', tr.total, 0)]),
    formula(term('rozrzut punktacji', tr.spread, 0), [term('suma sesje × punktacja do kwadratu', tr.sumNT2, 0), '−', term('poprawka', tr.correction, 0)], 'To samo co suma sesji × (punktacja − średnia punktacja) do kwadratu (krok z nachyleniem).'),
    formula(term('wariancja T', tr.variance, 1), [term('wspólny odsetek', tr.pooled, 2, 'wspolny'), '×', term('1 − wspólny odsetek', 1 - tr.pooled, 2), '×', term('rozrzut punktacji', tr.spread, 0)]),
    formula(term('szum', tr.noise, 2, 'szum'), ['pierwiastek z', term('wariancja T', tr.variance, 1)]),
    formula(term('z', tr.z, 2, 'z'), [term('T', tr.T, 0, 'T'), '/', term('szum', tr.noise, 2, 'szum')]),
  ];
}

function slopeFormulas(c: C): LiveFormula[] {
  const tr = trendOfData(c.data);
  const d = c.data;
  const dev = d.totals.map((n, i) => n * (d.scores[i] - tr.meanScore) ** 2);
  return [
    formula(term('średnia punktacja', tr.meanScore, 1), [term('suma sesje × punktacja', tr.sumNT, 0), '/', term('wszystkie sesje', tr.total, 0)]),
    formula(term('rozrzut punktacji', tr.spread, 0), sumTerms((i) => `sesje × (punktacja − średnia) do kwadratu: ${levelName(i)}`, dev, 1)),
    formula(term('nachylenie', tr.slope, 4, 'trend'), [term('T', tr.T, 0, 'T'), '/', term('rozrzut punktacji', tr.spread, 0)]),
    formula(term('nachylenie w punktach procentowych na poziom', tr.slope * 100, 1, 'trend'), [term('nachylenie', tr.slope, 4), '×', term('100', 100, 0)]),
  ];
}

function decompFormulas(c: C): LiveFormula[] {
  const tr = trendOfData(c.data);
  const d = c.data;
  const sq = tr.excess.map((e) => e * e);
  return [
    formula(term('suma kwadratów nadwyżek', sq.reduce((a, b) => a + b, 0), 0), sumTerms((i) => `nadwyżka do kwadratu: ${levelName(i)}`, sq, 0)),
    formula(term('chi-kwadrat', tr.chi, 3), [term('suma kwadratów nadwyżek', sq.reduce((a, b) => a + b, 0), 0), '/', term('sesje poziomu × wspólny odsetek × (1 − wspólny odsetek)', d.totals[0] * tr.pooled * (1 - tr.pooled), 1)], 'Mianownik jest ten sam na każdym poziomie, bo poziomy mają po tyle samo sesji.'),
    formula(term('trend', tr.trendChi, 3, 'rozklad'), [term('T', tr.T, 0), '×', term('T', tr.T, 0), '/', term('wariancja T', tr.variance, 1)], 'To z do kwadratu.'),
    formula(term('reszta (odchylenie od prostej)', tr.rest, 3, 'rozklad'), [term('chi-kwadrat', tr.chi, 3), '−', term('trend', tr.trendChi, 3)]),
  ];
}

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    predict: predictTrend,
    what: (c) => {
      const tr = trendOfData(c.data);
      const rates = c.data.events.map((x, i) => fmtFixed((x / c.data.totals[i]) * 100, 1)).join(' / ');
      return `Arena, średni sprzęt: ${fmtCount(tr.k, 'poziom', 'poziomy', 'poziomów')} ustawień grafiki (${fmtList([...LEVELS])}), po ${perLevel(eachN(tr))} sesji na każdym. Sesje z awarią sterownika: ${c.data.events.join(' / ')}, czyli ${rates}%. Kreski na słupkach to [[przedział Wilsona]] (Wilson score interval) odsetka każdego poziomu osobno. Odsetek rośnie z każdym poziomem, a mimo to chi-kwadrat dla tabeli ${tr.k} × 2 (zob. 8.D8) daje p = ${fmtP(tr.chiP)} — szary odczyt na scenie.`;
    },
    why: 'Chi-kwadrat pyta o dowolną różnicę między poziomami, także o układy, w których odsetek skacze w górę i w dół. My chcemy zapytać o jedno: czy odsetek rośnie wraz z poziomem.',
    formulas: rateFormulas,
  },
  {
    id: 'nadwyzki',
    stage: 'miara',
    title: 'Nadwyżki ważone punktacją',
    what: (c) => {
      const tr = trendOfData(c.data);
      const d = c.data;
      const exp = tr.expected[0];
      const ex = d.events.map((x, i) => `${levelName(i)} ${x} − ${fmtNum(tr.expected[i])} = ${fmtNum(tr.excess[i])}`).join('; ');
      const prods = d.events.map((_, i) => `${fmtNum(d.scores[i])} × ${parNum(tr.excess[i])} = ${fmtNum(tr.contrib[i])}`);
      return `Najpierw [[wspólny odsetek]] (pooled proportion): wszystkie awarie / wszystkie sesje = ${tr.eventsTotal} / ${fmtInt(tr.total)} = ${fmtFixed(tr.pooled, 2)} (przerywana linia). Gdyby poziom nie miał znaczenia, na każdym poziomie byłoby ${fmtInt(d.totals[0])} × ${fmtFixed(tr.pooled, 2)} = ${fmtNum(exp)} awarii. Nadwyżka poziomu = awarie − oczekiwane: ${ex} (strzałki na scenie). [[punktacja poziomów]] (scores) to liczby ${fmtList(d.scores.map((s) => fmtNum(s)))}, które mówią, jak daleko od siebie leżą poziomy. Każdą nadwyżkę mnożymy przez punktację poziomu: ${prods.join(', ')}. Suma tych wkładów to T, suma ważonych nadwyżek: T = ${signedSum(tr.contrib)} = ${fmtNum(tr.T)}.`;
    },
    why: 'Zamieniamy „odsetek rośnie z poziomem” na jedną liczbę. T jest duże i dodatnie, gdy nadwyżki są ujemne na niskich poziomach i dodatnie na wysokich. Gdyby odsetek nie zależał od poziomu, nadwyżki byłyby małe i o przypadkowych znakach, a T bliskie zera.',
    formulas: excessFormulas,
  },
  {
    id: 'szum',
    stage: 'miara',
    title: 'Szum i miara z',
    what: (c) => {
      const tr = trendOfData(c.data);
      return `Czy T = ${fmtNum(tr.T)} to dużo? Zmierzy to szum, czyli wariancja T w świecie bez trendu = wspólny odsetek × (1 − wspólny odsetek) × rozrzut punktacji. Rozrzut punktacji = suma sesji × punktacja do kwadratu − (suma sesji × punktacja)² / wszystkie sesje = ${fmtInt(tr.sumNT2)} − ${fmtInt(tr.correction)} = ${fmtInt(tr.spread)}. Stąd wariancja T = ${fmtFixed(tr.pooled, 2)} × ${fmtFixed(1 - tr.pooled, 2)} × ${fmtInt(tr.spread)} = ${fmtFixed(tr.variance, 1)}, a szum = pierwiastek z ${fmtFixed(tr.variance, 1)} = ${fmtFixed(tr.noise, 2)}. Miara testu z = T / szum = ${fmtNum(tr.T)} / ${fmtFixed(tr.noise, 2)} = ${fmtFixed(tr.z, 2)} (kreski na słupku T). To [[test trendu Cochrana–Armitage’a]] (Cochran–Armitage test for trend).`;
    },
    why: 'z mówi, ile szumów mieści się w T, tak jak w [[test z|teście z]] (zob. 8.A1): to test z dla nachylenia prostej dopasowanej do odsetków. Dla dwóch poziomów jest to dokładnie test dwóch odsetków (zob. 8.B10).',
    formulas: noiseFormulas,
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez trendu i wartość p',
    what: (c) => {
      const tr = trendOfData(c.data);
      return `Gdyby odsetek awarii nie zależał od poziomu grafiki ([[hipoteza zerowa]]), z skakałoby według dzwonu ([[rozkład normalny]]). Nasze z = ${fmtFixed(tr.z, 2)} leży dalej od zera niż ${fmtPct(1 - tr.p, 1)} wyników takiego świata; pole obu ogonów to [[wartość p]] = ${fmtP(tr.p)}.`;
    },
    why: `Wartość p mówi, jak często świat bez trendu dałby wynik co najmniej tak skrajny jak nasz. Nie jest szansą, że trend istnieje. Granica ${fmtPct(ALPHA)} to z = ±${fmtFixed(Z_CRIT, 2)}; nasze z leży poza nią.`,
  },
  {
    id: 'nachylenie',
    stage: 'efekt',
    title: 'Nachylenie: o ile rośnie odsetek',
    what: (c) => {
      const tr = trendOfData(c.data);
      const d = c.data;
      const dev = d.totals.map((n, i) => `${fmtInt(n)} × ${fmtNum((d.scores[i] - tr.meanScore) ** 2)}`);
      return `Samo p nie mówi, o ile rośnie odsetek. Nachylenie = T / rozrzut punktacji = ${fmtNum(tr.T)} / ${fmtInt(tr.spread)} = ${fmtFixed(tr.slope, 4)}, czyli ${fmtFixed(tr.slope * 100, 1)} [[punkt procentowy|punktu procentowego]] na poziom (prosta trendu na scenie). Rozrzut punktacji to ta sama liczba ${fmtInt(tr.spread)}, co w kroku ${stepNo('szum')}: suma sesji × (punktacja − średnia punktacja) do kwadratu = ${plus(dev)} = ${fmtInt(tr.spread)}.`;
    },
    why: 'Test odpowiada „czy rośnie”, nachylenie — „o ile”, a to jest [[wielkość efektu]]. Przy równo rozstawionych poziomach (punktacja 1, 2, 3, 4) jedna jednostka punktacji to jeden poziom, więc nachylenie czyta się wprost. Przy tysiącach sesji nawet znikomy wzrost da małe p, dlatego podajemy oba.',
    formulas: slopeFormulas,
  },
  {
    id: 'moc',
    stage: 'efekt',
    title: 'Dlaczego mocniejszy od chi-kwadrat',
    what: (c) => {
      const tr = trendOfData(c.data);
      const rates = `${POWER_RATES.map((r) => fmtNum(r * 100)).join(' / ')}%`;
      return `[[statystyka chi-kwadrat]] dla tabeli ${tr.k} × 2 wynosi ${fmtFixed(tr.chi, 3)} (${stopnie(tr.chiDf)} swobody) i rozkłada się na dwie części: trend = z do kwadratu = ${fmtFixed(tr.trendChi, 3)} (${stopnie(1)} swobody) oraz reszta, czyli odchylenie od prostej: ${fmtFixed(tr.chi, 3)} − ${fmtFixed(tr.trendChi, 3)} = ${fmtFixed(tr.rest, 3)} (${stopnie(tr.restDf)} swobody). Trend niesie ${fmtPct(tr.trendChi / tr.chi)} chi-kwadrat, a ogólny test rozmywa ten sygnał na ${stopnie(tr.chiDf)}. W ${fmtInt(POWER_WORLDS)} światów z prawdziwymi odsetkami ${rates} (po ${perLevel(eachN(tr))} sesji na poziom) test trendu wykrywa wzrost w ${fmtPct(POWER_TREND)} światów, a chi-kwadrat w ${fmtPct(POWER_CHI)} ([[moc testu]], power). Więcej o mocy w lekcji 7.3.`;
    },
    why: 'Węższe pytanie, zadane przed obejrzeniem danych, daje większą moc: test trendu skupia uwagę na jednym kierunku zmian, a chi-kwadrat pilnuje wszystkich możliwych układów. Cena to ślepota na układy niemonotoniczne, na przykład w kształcie litery U (zadanie 3).',
    formulas: decompFormulas,
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const tr = trendOfData(c.data);
      return `Tasujemy etykiety „awaria / bez awarii” między wszystkimi ${fmtInt(tr.total)} sesjami (awarii zostaje ${tr.eventsTotal}), ${fmtInt(sim.values.length)} razy, i za każdym razem liczymy z. Wyników co najmniej tak skrajnych jak nasze było ${fmtInt(sim.extreme)}, więc [[test permutacyjny]] (zob. 7.1) daje p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(c.result.pValue)}).`;
    },
    why: 'Symulacja nie zakłada dzwonu, tylko tasuje te same sesje. Wartość p wychodzi trochę inna, bo wzór jest przybliżeniem, ale wniosek jest ten sam, więc dzwon był dobrym skrótem.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const tr = trendOfData(c.data);
      return `Odsetek awarii rośnie z poziomem grafiki: o około ${fmtFixed(tr.slope * 100, 1)} punktu procentowego na poziom (z = ${fmtFixed(tr.z, 2)}, p = ${fmtP(tr.p)}), choć ogólny chi-kwadrat tego nie pokazał (p = ${fmtP(tr.chiP)}).`;
    },
    why: 'Węższe pytanie dało większą moc, ale pod dwoma warunkami: punktacja i test muszą być wybrane przed obejrzeniem słupków (inaczej to [[ogród rozwidlających się ścieżek|ogród ścieżek]]), a układ musi być monotoniczny. Trend to związek, nie przyczyna: gracze sami wybierają ustawienia, a „ultra” bywa też innym sprzętem i innymi sterownikami (zob. część 11).',
    formulas: (c) => noiseFormulas(c).slice(-1),
  },
];

export default buildTestCard<Data>({
  id: '8.D9',
  title: 'Im wyższe ustawienia grafiki, tym więcej awarii — czy to trend, czy szum?',
  cardName: 'trend C–A',
  level: 'dodatek',
  requires: ['8.D8', '8.B10', '8.A1'],
  defaultSeed: 1,
  question: (c) => {
    const tr = trendOfData(c.data);
    const rates = c.data.events.map((x, i) => fmtFixed((x / c.data.totals[i]) * 100, 1)).join(' / ');
    return `Arena, średni sprzęt: po ${perLevel(eachN(tr))} sesji na każdym z ${fmtCountCase(tr.k, 'poziomu', 'poziomów')} ustawień grafiki — ${fmtList([...LEVELS])}. Sesje z awarią sterownika: **${c.data.events.join(' / ')}** (${rates}%). Chi-kwadrat dla tabeli ${tr.k} × 2 (zob. 8.D8) daje **p = ${fmtP(tr.chiP)}** — „nic nie wykryto”. A przecież odsetek rośnie z każdym poziomem. Czy da się zadać pytanie „czy odsetek rośnie wraz z poziomem” wprost — i czy wtedy wynik jest inny?`;
  },
  data: () => lessonData(),
  test: trendTest,
  card: {
    pytanie: 'odsetek rośnie?',
    dane: (c) => `${fmtInt(c.data.events.length)} × ${perLevel(eachN(trendOfData(c.data)))} sesji`,
    miara: (c) => `z = ${fmtFixed(c.result.statistic, 2)}`,
    efekt: (c) => `${fmtSigned(trendOfData(c.data).slope * 100, 1)} pkt proc.`,
  },
  nullDist: normalNull(),
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet awarii',
    resamples: RESAMPLES,
    draw: drawPerData<Data>(trendDraw),
    axis: 'null',
    lead: 'Tasujemy etykiety „awaria / bez awarii” między sesjami i liczymy z od nowa — histogram rośnie na tle dzwonu.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne: każda od innego gracza; gdy gracze mają po kilka sesji, liczymy po graczach (zadanie 2);' },
    { short: 'punktacja z góry', text: 'punktacja poziomów jest ustalona z góry, przed obejrzeniem słupków: poziomy leżą równo, a inna punktacja daje inny wynik (pułapka 2);' },
    { short: 'tylko układ monotoniczny', text: 'test widzi tylko układ monotoniczny (odsetek rośnie albo maleje), więc kształtu litery U nie wykryje (zadanie 3);' },
    { short: 'związek, nie przyczyna', text: 'gracze sami wybierają ustawienia grafiki: „ultra” to często inny sprzęt i inne sterowniki, więc trend jest związkiem, nie dowodem przyczyny (zob. część 11).' },
  ],
  steps,
  scene: (c) => {
    const d = c.data;
    const tr = trendOfData(d);
    const top = chartActors({
      band: BANDS.top,
      events: d.events,
      totals: d.totals,
      scores: d.scores,
      arrows: c.reached('nadwyzki') ? { digits: 0 } : undefined,
      trend: c.reached('nachylenie') ? { slope: tr.slope, meanScore: tr.meanScore } : undefined,
      texts: { summary: summaryText(tr), chi: chiText(tr), slope: c.reached('nachylenie') ? slopeText(tr) : undefined },
    });
    const middle = c.reached('moc') ? decompActors(tr) : c.reached('nadwyzki') ? contribActors(tr, d.scores, { noise: c.reached('szum') }) : [];
    return [...top, ...middle];
  },
  caption: (c) =>
    c.reached('moc')
      ? 'Górny pas — odsetki i prosta trendu; środkowy — chi-kwadrat rozłożone na trend i resztę; dolny — świat bez trendu.'
      : c.reached('swiat')
        ? 'Górny pas — odsetki; środkowy — składanie T; dolny — świat bez trendu.'
        : c.reached('nadwyzki')
          ? 'Strzałki: nadwyżka awarii ponad wspólny odsetek; niżej: punktacja × nadwyżka, suma to T.'
          : 'Słupki: odsetek sesji z awarią; pod nimi poziom grafiki i jego numer; kreski: przedział Wilsona.',
  sandbox,
  traps,
  fixedTasks,
  tasks: [],
  taskOrder: TASK_ORDER,
  sheet,
});
