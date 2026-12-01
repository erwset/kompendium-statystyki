/**
 * LEKCJA 8.B14 „F / Levene’a / Browna–Forsythe’a” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B14.md. Karta liczy test F (kierunek „po / przed”); Levene i Brown–Forsythe to kolejne kroki miary.
 * Ten plik: dane, test, kroki i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, fNull, formula, permutationDraw, stepOf, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, PredictTask } from '../../engine/types';
import { fQuantile, fSf } from '../../stats/dist';
import { studentTTest, welchTTest } from '../../stats/htest';
import { ALPHA, AFTER, BEFORE, RESAMPLES, TYPICAL_GUESS, deviationsOf, fTest, groupStats, leveneOf, lessonData, meanOf, type Center, type Data } from './model';
import { DOMAIN, dataBand, distanceBand, distanceFrame } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Scena kroków zależy tylko od danych i od tego, dokąd doszła karta — liczona raz (klatki animacji szablonu < 8 ms). */
const sceneCache = new WeakMap<object, Map<string, ActorSpec[]>>();

/** Liczby kroku F (wynik testu karty + granice rozkładu F). */
export function fNums(c: C) {
  const A = groupStats(c.data.before);
  const B = groupStats(c.data.after);
  const r = c.result;
  const df = stepOf(r, 'df');
  const df2 = r.df2 ?? NaN;
  return { A, B, F: r.statistic, p: r.pValue, df, df2, hi: fQuantile(1 - ALPHA / 2, df, df2), lo: fQuantile(ALPHA / 2, df, df2), tail: fSf(r.statistic, df, df2) };
}

/** Liczby kroków Levene’a / Browna–Forsythe’a: odległości od środka grupy i test t Studenta na nich. */
export function devNums(d: Data, center: Center) {
  const [da, db] = deviationsOf(d, center);
  const A = groupStats(da);
  const B = groupStats(db);
  const t = studentTTest(da, db);
  const w = leveneOf(d, center);
  return { da, db, A, B, diff: B.mean - A.mean, pooled: stepOf(t, 'pooledVariance'), se: stepOf(t, 'standardError'), t: t.statistic, df: stepOf(t, 'df'), p: t.pValue, W: w.statistic, pW: w.pValue };
}

const middle = (xs: readonly number[]): [number, number] => {
  const s = [...xs].sort((a, b) => a - b);
  return [s[s.length / 2 - 1], s[s.length / 2]];
};

const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const HALF = fmtPct(ALPHA / 2, 1);

// ───────────────────────────── formuły kroków ─────────────────────────────

function spreadFormulas(c: C): LiveFormula[] {
  const { A, B } = fNums(c);
  const mean = (name: string, g: typeof A, tag: string): LiveFormula => formula(term(`średnia ${name}`, g.mean, 1, tag), [term(`suma czasów ${name}`, g.sum, 1), '/', term(`liczba sesji ${name}`, g.n, 0)]);
  const vari = (name: string, g: typeof A, tag: string): LiveFormula => formula(term(`wariancja ${name}`, g.variance, 3, tag), [term(`suma kwadratów odchyleń od średniej ${name}`, g.ss, 2), '/', term(`(liczba sesji ${name} − 1)`, g.n - 1, 0)]);
  const sdev = (name: string, g: typeof A, tag: string): LiveFormula => formula(term(`odchylenie ${name}`, g.sd, 2, tag), ['pierwiastek z', term(`wariancji ${name}`, g.variance, 3)]);
  return [mean('przed', A, 'srodek'), mean('po', B, 'srodek'), vari('przed', A, 'rozrzut0'), vari('po', B, 'rozrzut1'), sdev('przed', A, 'rozrzut0'), sdev('po', B, 'rozrzut1')];
}

const fFormula = (c: C): LiveFormula => {
  const { A, B, F } = fNums(c);
  return formula(term('F', F, 2, 'wynik'), [term('wariancja po', B.variance, 3, 'rozrzut1'), '/', term('wariancja przed', A.variance, 3, 'rozrzut0')]);
};

function pFormulas(c: C): LiveFormula[] {
  const { F, p, tail, hi } = fNums(c);
  return [
    formula(term('wartość p', p, 3, 'p'), [term('dwa ogony', 2, 0), '×', term(`pole rozkładu F powyżej ${fmtFixed(F, 2)}`, tail, 4, 'ogon')], `Granica ${fmtPct(ALPHA)} (dwustronnie) to ${fmtFixed(hi, 2)}.`),
  ];
}

function leveneFormulas(c: C): LiveFormula[] {
  const n = devNums(c.data, 'mean');
  const { A, B } = n;
  const nA = c.data.before.length;
  const nB = c.data.after.length;
  const pooled = term('wspólna wariancja odległości', n.pooled, 3);
  return [
    formula(term('średnia odległość przed', A.mean, 2, 'odl0'), [term('suma odległości przed', A.sum, 1), '/', term('liczba sesji przed', nA, 0)]),
    formula(term('średnia odległość po', B.mean, 2, 'odl1'), [term('suma odległości po', B.sum, 1), '/', term('liczba sesji po', nB, 0)]),
    formula(term('różnica średnich odległości', n.diff, 2, 'odlsrednia'), [term('średnia odległość po', B.mean, 2), '−', term('średnia odległość przed', A.mean, 2)]),
    formula(term('błąd standardowy różnicy', n.se, 3), ['pierwiastek z (', pooled, '× (1 /', term('liczba sesji przed', nA, 0), '+ 1 /', term('liczba sesji po', nB, 0), '))'], 'To test t Studenta (zob. 8.B4): wspólna wariancja dwóch grup odległości zamiast osobnych.'),
    formula(term('t', n.t, 2, 't'), [term('różnica średnich odległości', n.diff, 2), '/', term('błąd standardowy różnicy', n.se, 3)]),
    formula(term('W', n.W, 2, 'wynik'), [term('t', n.t, 4), '×', term('t', n.t, 4)], 'Dla dwóch grup miara Levene’a to t do kwadratu (tu t bez zaokrąglenia).'),
  ];
}

function bfFormulas(c: C): LiveFormula[] {
  const n = devNums(c.data, 'median');
  const [a1, a2] = middle(c.data.before);
  const [b1, b2] = middle(c.data.after);
  const med = (name: string, lo: number, hi: number, m: number): LiveFormula => formula(term(`mediana ${name}`, m, 1, 'srodek'), ['(', term(`piąta wartość ${name} po uporządkowaniu`, lo, 1), '+', term(`szósta wartość ${name}`, hi, 1), ')', '/ 2']);
  return [
    med('przed', a1, a2, groupStats(c.data.before).median),
    med('po', b1, b2, groupStats(c.data.after).median),
    formula(term('średnia odległość od mediany przed', n.A.mean, 2, 'odl0'), [term('suma odległości przed', n.A.sum, 1), '/', term('liczba sesji przed', c.data.before.length, 0)]),
    formula(term('średnia odległość od mediany po', n.B.mean, 2, 'odl1'), [term('suma odległości po', n.B.sum, 1), '/', term('liczba sesji po', c.data.after.length, 0)]),
    formula(term('t', n.t, 2, 't'), [term('różnica średnich odległości', n.diff, 2, 'odlsrednia'), '/', term('błąd standardowy różnicy', n.se, 3)]),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const { A, B, F, hi, p } = fNums(c);
  const ci = c.result.ci!;
  return [
    formula(term('stosunek odchyleń', B.sd / A.sd, 2, 'rozrzut1'), [term('odchylenie po', B.sd, 3), '/', term('odchylenie przed', A.sd, 3)], 'To pierwiastek z F.'),
    formula(term('dolny koniec przedziału', Math.sqrt(ci.lower), 2, 'przedzial'), ['pierwiastek z (', term('F', F, 2), '/', term('granica rozkładu F', hi, 2), ')']),
    formula(term('górny koniec przedziału', Math.sqrt(ci.upper), 2, 'przedzial'), ['pierwiastek z (', term('F', F, 2), '×', term('granica rozkładu F', hi, 2), ')'], `Przedział ${fmtPct(1 - ALPHA)} z rozkładu F, ważny tylko przy dzwonie. Wartość p testu F: ${fmtP(p)}.`),
  ];
}

// ───────────────────────────── predykcja ─────────────────────────────

const predictLimit: PredictTask = {
  kind: 'predykcja',
  id: '8.B14-p-granica',
  title: 'Granica ilorazu wariancji',
  prompt: `Wyobraź sobie wiele światów, w których obie grupy (po ${fmtInt(BEFORE.length)} sesji) pochodzą z tego samego dzwonu, więc rozrzuty są naprawdę równe. W każdym świecie liczysz iloraz: wariancja „po” / wariancja „przed”. **Jaką wartość tego ilorazu przekracza tylko ${HALF} światów?**`,
  input: { type: 'number', min: 1, max: 12, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    `Wariancja z ${fmtCountCase(BEFORE.length, 'sesji', 'sesji')} jest bardzo niepewna, więc iloraz równych grup potrafi odbiegać od 1 mocniej, niż podpowiada intuicja.`,
    'Granica leży wyraźnie dalej od 1 niż „trochę więcej”.',
    `Rozkład F o ${fmtInt(BEFORE.length - 1)} i ${fmtInt(AFTER.length - 1)} stopniach swobody: kwantyl ${fmtPct(1 - ALPHA / 2, 1)} to ${fmtFixed(fQuantile(1 - ALPHA / 2, BEFORE.length - 1, AFTER.length - 1), 2)}.`,
  ],
  explanation: 'Iloraz wariancji dwóch niewielkich prób z tego samego dzwonu skacze po wartościach, które wyglądają na „różne rozrzuty”, choć nie ma między nimi różnicy.',
  reveal: (answer, state) => {
    const r = (state as { result: { df?: number; df2?: number } }).result;
    const truth = fQuantile(1 - ALPHA / 2, r.df ?? NaN, r.df2 ?? NaN);
    const g = typeof answer === 'number' ? answer : NaN;
    const typical = Math.abs(g - TYPICAL_GUESS) <= 0.3;
    const verdict = typical ? 'daleko' : Math.abs(g - truth) <= 0.25 ? 'trafione' : Math.abs(g - truth) <= 1 ? 'blisko' : 'daleko';
    const comment = typical
      ? `Tak zgadują, ufając, że wariancje z próby są dość dokładne. Przy ${fmtInt(BEFORE.length)} sesjach w grupie nie są: iloraz równych grup przekracza ${fmtFixed(truth, 2)} w ${HALF} światów.`
      : `Granica to ${fmtFixed(truth, 2)}: przy ${fmtInt(BEFORE.length)} sesjach w grupie iloraz wariancji potrafi sam z siebie dojść tak wysoko.`;
    return { truthText: fmtFixed(truth, 2), verdict, comment };
  },
  samples: { correct: Math.round(fQuantile(1 - ALPHA / 2, BEFORE.length - 1, AFTER.length - 1) * 100) / 100, wrong: TYPICAL_GUESS },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie: stabilność jako osobna metryka',
    what: (c) => {
      const { A, B } = fNums(c);
      const welch = welchTTest(c.data.before, c.data.after);
      return `Hol, średni sprzęt: ${sessions(A.n)} przed zmianą streamingu tekstur i ${sessions(B.n)} po. Średnia przed = ${fmtFixed(A.sum, 1)} / ${fmtInt(A.n)} = ${fmtNum(A.mean, 1)} ms, średnia po = ${fmtFixed(B.sum, 1)} / ${fmtInt(B.n)} = ${fmtNum(B.mean, 1)} ms — [[test t Welcha]] daje p = ${fmtFixed(welch.pValue, 2)}, czyli zero różnicy. A jednak sesje „po” są mniej równe: wariancja przed = ${fmtFixed(A.ss, 2)} / ${fmtInt(A.n - 1)} = ${fmtFixed(A.variance, 3)}, po = ${fmtFixed(B.ss, 2)} / ${fmtInt(B.n - 1)} = ${fmtFixed(B.variance, 3)}. Dzielimy przez liczbę sesji − 1 (zob. 1.5), więc [[odchylenie standardowe]] rośnie z ${fmtFixed(A.sd, 2)} do ${fmtFixed(B.sd, 2)} ms.`;
    },
    why: 'Średnia nie mówi, czy gracz dostaje równe działanie. Rozrzut między sesjami to druga, osobna liczba — a więc osobne pytanie testowe.',
    formulas: spreadFormulas,
    emphasize: () => ['srodek', 'rozrzut0', 'rozrzut1'],
  },
  {
    id: 'f',
    stage: 'miara',
    title: 'Test F: iloraz wariancji',
    what: (c) => {
      const { A, B, F } = fNums(c);
      return `[[test F dla dwóch wariancji]] (F-test for equality of variances) dzieli wariancję grupy „po” przez wariancję grupy „przed”: F = ${fmtFixed(B.variance, 3)} / ${fmtFixed(A.variance, 3)} = ${fmtFixed(F, 2)}. Przy równych rozrzutach iloraz wyszedłby blisko 1; u nas wariancja „po” jest ${krotnie(F, 1)} większa.`;
    },
    why: (c) => `Wariancja to odchylenie podniesione do kwadratu, więc iloraz wariancji ${fmtFixed(fNums(c).F, 2)} odpowiada odchyleniu większemu ok. ${krotnie(Math.sqrt(fNums(c).F), 1)} (pierwiastek z ${fmtFixed(fNums(c).F, 2)}). Nie wiemy jednak, czy taki iloraz to dużo, gdy w każdej grupie jest tylko ${fmtCount(BEFORE.length, 'sesja', 'sesje', 'sesji')} — to pokazuje następny krok.`,
    formulas: (c) => [fFormula(c)],
    emphasize: () => ['rozrzut0', 'rozrzut1', 'wynik'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu: rozkład F',
    predict: predictLimit,
    what: (c) => {
      const { F, df, df2, hi, lo, tail, p } = fNums(c);
      return `W świecie bez efektu ([[hipoteza zerowa]]) obie grupy pochodzą z tego samego dzwonu, a iloraz wariancji skacze według [[rozkład F|rozkładu F]] o ${fmtInt(df)} i ${fmtInt(df2)} [[stopnie swobody|stopniach swobody]] (zob. 3.16): najwyższe ${HALF} wyników zaczyna się od ${fmtFixed(hi, 2)}, a najniższe ${HALF} kończy na ${fmtFixed(lo, 2)}. Nasze F = ${fmtFixed(F, 2)} leży za górną granicą. [[Wartość p]] to dwa ogony, bo iloraz mógł wyjść i duży, i mały: p = 2 × ${fmtFixed(tail, 4)} = ${fmtFixed(p, 3)}.`;
    },
    why: (c) => {
      const { hi } = fNums(c);
      return `Przy kilku sesjach wariancja z próby skacze bardzo: iloraz ${fmtFixed(hi, 2)} albo większy trafia się w ${HALF} światów bez żadnej różnicy. Wynik F jest więc ostry tylko wtedy, gdy dane naprawdę pochodzą z dzwonu — o tym założeniu mówi pułapka 1. Najpierw dwa testy, które zakładają mniej.`;
    },
    formulas: pFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'levene',
    stage: 'miara',
    title: 'Levene: test t na odległościach',
    animate: {
      duration: 3.5,
      lead: 'Od środka każdej grupy prowadzimy odcinek do każdej sesji, a potem układamy odcinki na osi odległości.',
      frame: (_prev, next, t) => {
        const d = next.data;
        return distanceFrame({ before: d.before, after: d.after, devs: deviationsOf(d, 'mean') }, t);
      },
    },
    what: (c) => {
      const n = devNums(c.data, 'mean');
      const mA = groupStats(c.data.after).mean;
      const far = c.data.after.reduce((best, v) => (Math.abs(v - mA) > Math.abs(best - mA) + 1e-9 ? v : best), c.data.after[0]);
      return `Zamieniamy pytanie o rozrzut na pytanie o średnią. Każda sesja staje się swoją odległością od średniej własnej grupy (nigdy ujemną — [[wartość bezwzględna]]): sesja „po” ${fmtNum(far, 1)} ms leży ${fmtFixed(Math.abs(far - mA), 1)} ms od środka. Średnia odległość przed = ${fmtFixed(n.A.sum, 1)} / ${fmtInt(n.A.n)} = ${fmtFixed(n.A.mean, 2)} ms, po = ${fmtFixed(n.B.sum, 1)} / ${fmtInt(n.B.n)} = ${fmtFixed(n.B.mean, 2)} ms. [[test Levene’a]] (Levene's test) porównuje te dwie średnie testem t Studenta: t = ${fmtFixed(n.diff, 2)} / ${fmtFixed(n.se, 3)} = ${fmtFixed(n.t, 2)}, p = ${fmtFixed(n.p, 3)}. Miara Levene’a W = t do kwadratu = ${fmtFixed(n.W, 2)} (z t bez zaokrąglenia).`;
    },
    why: 'Pytanie o rozrzut zamieniamy na pytanie o średnią odległość od środka, a o średnie umiemy pytać. Ten test nie zakłada dzwonu dla samych sesji — ale środkiem jest średnia, a ta bywa wrażliwa, o czym mówi następny krok.',
    formulas: leveneFormulas,
    emphasize: () => ['odl0', 'odl1', 'odlsrednia', 't', 'wynik'],
  },
  {
    id: 'bf',
    stage: 'miara',
    title: 'Brown–Forsythe: środkiem mediana',
    what: (c) => {
      const n = devNums(c.data, 'median');
      const [a1, a2] = middle(c.data.before);
      const [b1, b2] = middle(c.data.after);
      const gs = [groupStats(c.data.before), groupStats(c.data.after)];
      return `Ten sam rachunek, ale środkiem grupy jest [[mediana]], nie średnia. Mediana przed = (${fmtNum(a1, 1)} + ${fmtNum(a2, 1)}) / 2 = ${fmtNum(gs[0].median, 1)} ms, po = (${fmtNum(b1, 1)} + ${fmtNum(b2, 1)}) / 2 = ${fmtNum(gs[1].median, 1)} ms. To [[test Browna–Forsythe’a]] (Brown–Forsythe test). Tu wychodzi dokładnie jak u Levene’a: t = ${fmtFixed(n.diff, 2)} / ${fmtFixed(n.se, 3)} = ${fmtFixed(n.t, 2)}, p = ${fmtFixed(n.p, 3)} — ale tylko dlatego, że dane są symetryczne i mediana równa się średniej. To nie jest ten sam test.`;
    },
    why: 'Przy skośnych danych (czasy ładowania, długie ogony) średnia ucieka w ogon, odległości od niej wychodzą zawyżone w sposób zależny od próby i Levene alarmuje za często. Mediana w ogon nie ucieka — różnicę pokazuje pułapka 2 i piaskownica.',
    formulas: bfFormulas,
    emphasize: () => ['odl0', 'odl1', 'odlsrednia', 't'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const n = devNums(c.data, 'median');
      return `Bez żadnego rozkładu: losowo dzielimy ${fmtInt(n.A.n + n.B.n)} odległości od mediany na dwie grupy po ${fmtInt(n.A.n)} (zob. 7.1) i liczymy różnicę średnich odległości, po − przed. Robimy to ${fmtInt(sim.values.length)} razy — to [[test permutacyjny]]. Różnica co najmniej tak daleka od zera jak nasza (${fmtFixed(sim.observed, 2)} ms) trafiła się ${fmtInt(sim.extreme)} razy, więc p ≈ ${fmtP(sim.pValue)} (wzór Browna–Forsythe’a: ${fmtP(n.p)}).`;
    },
    why: 'Tasowanie nie potrzebuje rozkładu F ani t i daje to samo co wzór. Gdy wynik się zgadza, wzór był dobrym skrótem.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia i do czego NIE używać',
    why: 'Test rozrzutów odpowiada na pytanie o stabilność, a nie wybiera innych testów. Nie robimy z niego bramki „Student czy Welch”: do porównania średnich zawsze Welch (zob. 8.B4), bez wstępnego testu równości rozrzutów.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu: stosunek odchyleń',
    what: (c) => {
      const { A, B, F, hi } = fNums(c);
      const ci = c.result.ci!;
      return `Test mówi „czy”, nie „ile”. Stosunek odchyleń = odchylenie po / odchylenie przed = ${fmtFixed(B.sd, 3)} / ${fmtFixed(A.sd, 3)} = ${fmtFixed(B.sd / A.sd, 2)} (to pierwiastek z F). Przedział ${fmtPct(1 - ALPHA)} z rozkładu F: od pierwiastka z (${fmtFixed(F, 2)} / ${fmtFixed(hi, 2)}) = ${fmtFixed(Math.sqrt(ci.lower), 2)} do pierwiastka z (${fmtFixed(F, 2)} × ${fmtFixed(hi, 2)}) = ${fmtFixed(Math.sqrt(ci.upper), 2)}. Ważny tylko przy dzwonie; bez dzwonu przedział z [[bootstrap]]u (zob. 8.B2).`;
    },
    why: 'Raport podaje, ile razy odchylenie wzrosło, i jak szeroka jest niepewność: od ledwie zauważalnej do kilkukrotnej zmiany.',
    formulas: effectFormulas,
    emphasize: () => ['rozrzut0', 'rozrzut1', 'przedzial'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { A, B, p } = fNums(c);
      const n = devNums(c.data, 'median');
      return `Tak — sesje po zmianie są mniej równe: odchylenie wzrosło ${krotnie(B.sd / A.sd, 1)} (z ${fmtFixed(A.sd, 2)} do ${fmtFixed(B.sd, 2)} ms), test Browna–Forsythe’a daje p = ${fmtFixed(n.p, 3)}. Test F daje mniejsze p = ${fmtFixed(p, 3)}, ale tylko dlatego, że zakłada dzwon — przy jednej sesji z przycięciami takie p nic nie znaczy. Stabilność raportujemy obok średniej (odchylenie albo [[rozstęp międzykwartylowy]], IQR, sesji) i testujemy Brownem–Forsythe’em.`;
    },
    why: '„Średnia bez zmian” i „gracze czują różnicę” mogą być prawdą jednocześnie: średnia opisuje środek, a gracz czuje rozrzut.',
    formulas: (c) => [bfFormulas(c)[4]],
    emphasize: () => ['wynik', 'rozrzut0', 'rozrzut1'],
  },
];

const nullDist: ContinuousNull = {
  ...fNull({ domain: () => [0, 8] }),
  name: (r) => `rozkład F (${fmtInt(r.df ?? NaN)} i ${fmtInt(r.df2 ?? NaN)} stopni swobody), p = 2 × prawy ogon`,
};

export default buildTestCard<Data>({
  id: '8.B14',
  title: 'Średnia ta sama — czy sesje stały się mniej równe?',
  cardName: 'F, Levene, BF',
  level: 'pogłębienie',
  requires: ['1.4'],
  defaultSeed: 1,
  question: (c) => {
    const { A, B } = fNums(c);
    const welch = welchTTest(c.data.before, c.data.after);
    return `Hol, średni sprzęt. Nowy system streamingu tekstur: **${sessions(A.n)} przed** i **${fmtInt(B.n)} po**. Średni czas klatki w obu grupach to dokładnie **${fmtNum(A.mean, 1)} ms** — test Welcha: p = ${fmtFixed(welch.pValue, 2)}. Ale gracze piszą, że „raz chodzi gładko, raz tnie”: odchylenie między sesjami wzrosło z **${fmtFixed(A.sd, 2)} do ${fmtFixed(B.sd, 2)} ms**. Zespół chce raportować stabilność czasu klatki jako osobną metrykę. Czy rozrzut naprawdę wzrósł — i którym testem to sprawdzić, skoro czasy klatki rzadko są idealnym dzwonem?`;
  },
  data: () => lessonData(),
  test: fTest,
  card: {
    pytanie: 'rozrzut wzrósł?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `F = ${fmtFixed(c.result.statistic, 2)}; W = ${fmtFixed(devNums(c.data, 'median').W, 2)}`,
    p: { value: (c) => `F ${fmtP(c.result.pValue)}; BF ${fmtP(devNums(c.data, 'median').p)}`, at: 'bf' },
    zalozenia: 'F dzwon; BF dowolny',
    efekt: (c) => {
      const ci = c.result.ci!;
      return `×${fmtFixed(Math.sqrt(c.result.statistic), 2)} (${fmtFixed(Math.sqrt(ci.lower), 2)}–${fmtFixed(Math.sqrt(ci.upper), 2)})`;
    },
  },
  nullDist,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie odległości od mediany',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => {
      const [a, b] = deviationsOf(d, 'median');
      return permutationDraw(a, b, (x, y) => meanOf(y) - meanOf(x));
    }),
    observed: (d) => {
      const [a, b] = deviationsOf(d, 'median');
      return meanOf(b) - meanOf(a);
    },
    axis: { domain: [-1.2, 1.2], title: 'różnica średnich (ms)' },
    tails: 'two-sided',
    center: 0,
    lead: 'Tasujemy odległości od mediany między grupami i liczymy różnicę średnich odległości od nowa — histogram rośnie wokół zera.',
  },
  assumptions: [
    { short: 'F: niezależne, dzwon', text: 'test F: sesje są niezależne, a dane pochodzą z dzwonu — to najwrażliwszy z trzech testów na długie ogony i pojedyncze sesje z przycięciami (pułapka 1);' },
    { short: 'BF: niezależne, dowolny kształt', text: 'Levene i Brown–Forsythe: sesje są niezależne, a kształt rozkładu może być dowolny — ale przy skośności Levene alarmuje za często, a Brown–Forsythe nie (pułapka 2).' },
  ],
  steps,
  scene: (c) => {
    const reachedLevene = c.reached('levene');
    const median = c.reached('bf');
    const marks = c.reached('dane');
    const key = `${marks}${reachedLevene}${median}`;
    let byKey = sceneCache.get(c.data);
    if (!byKey) sceneCache.set(c.data, (byKey = new Map()));
    let actors = byKey.get(key);
    if (!actors) {
      const mean = (xs: number[]): number => groupStats(xs).mean;
      const mid = (xs: number[]): number => groupStats(xs).median;
      const centers: [number, number] = median ? [mid(c.data.before), mid(c.data.after)] : [mean(c.data.before), mean(c.data.after)];
      actors = dataBand({ before: c.data.before, after: c.data.after, marks, spread: marks, segments: reachedLevene ? 1 : 0, centers, centerName: median ? 'mediana' : 'średnia', domain: DOMAIN });
      if (reachedLevene) actors = [...actors, ...distanceBand({ before: c.data.before, after: c.data.after, devs: deviationsOf(c.data, median ? 'median' : 'mean'), drop: 1, opacity: 1 })];
      byKey.set(key, actors);
    }
    return [...actors];
  },
  caption: (c) => (c.reached('swiat') ? 'Górny pas — sesje, środkowy — odległości od środka grupy, dolny — świat bez efektu.' : 'Dwa rzędy sesji: niebieski przed zmianą, pomarańczowy po.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

