/**
 * LEKCJA 8.B2 „Test bootstrapowy (dwie grupy)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B2.md. Ten plik: dane, kroki karty, wiersze nakładki; kluczowy obraz — scene.ts.
 *
 * Jak bootstrap mieści się w szablonie: wynik karty (TestResult) to różnica median z przedziałem percentylowym
 * z 10 000 losowań policzonych raz na dane (model.ts); wartość p nie ma wzoru, więc daje ją odpowiednik symulacyjny
 * szablonu — tu bootstrap z przesunięciem dla median (krok etapu 'symulacja'). Rozkład „świata bez efektu” szablonu
 * służy tylko za skalę niebieskiego histogramu (NULL_SPEC, scene.ts); pas BOTTOM rysuje scena autora.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { bootstrapDiffDraw, buildTestCard, drawPerData, formula, shownCount, stepOf, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { ACTION_WORLDS, ALPHA, BUILDS, LEVEL, N, P_HIGH, P_LOW, RESAMPLES, TRUE_EFFECT, TYPICAL, bootTest, lessonData, measureInPlace, measureOf, r2, shiftGroups, type Data } from './model';
import { NULL_SPEC, cardScene, ms2, type CardSceneOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;
const pct = (x: number): string => fmtPct(x, 0);

/** Liczby tak, jak je pokazujemy: mediany, średnie i końce przedziałów z dwoma miejscami; różnice z pokazanych liczb. */
export function nums(r: TestResult) {
  const mB = r2(stepOf(r, 'medianBefore'));
  const mA = r2(stepOf(r, 'medianAfter'));
  const meanB = r2(stepOf(r, 'meanBefore'));
  const meanA = r2(stepOf(r, 'meanAfter'));
  const lo = r2(stepOf(r, 'lower'));
  const hi = r2(stepOf(r, 'upper'));
  const loM = r2(stepOf(r, 'meanLower'));
  const hiM = r2(stepOf(r, 'meanUpper'));
  return { mB, mA, diff: r2(mA - mB), meanB, meanA, diffM: r2(meanA - meanB), lo, hi, width: r2(hi - lo), loM, hiM, widthM: r2(hiM - loM) };
}

const zeroIn = (lo: number, hi: number): boolean => lo <= 0 && 0 <= hi;
/** „spadł o 1,81 ms” / „wzrosła o 0,40 ms” — rodzaj z podmiotu. */
function change(d: number, masculine: boolean): string {
  if (d === 0) return masculine ? 'nie zmienił się (0,00 ms)' : 'nie zmieniła się (0,00 ms)';
  const verb = d < 0 ? (masculine ? 'spadł' : 'spadła') : masculine ? 'wzrósł' : 'wzrosła';
  return `${verb} o ${ms2(Math.abs(d))}`;
}
const firstMedians = (d: Data): [number, number] => [r2(measureOf('median', d.firstBefore.map((k) => d.before[k]))), r2(measureOf('median', d.firstAfter.map((k) => d.after[k])))];
const missing = (idx: number[], n: number): number => n - new Set(idx).size;

// ───────────────────────────── scena kroków ─────────────────────────────

function opts(c: C): CardSceneOpts {
  const boot = c.reached('dwa-bootstrapy') ? 1 : 0;
  return {
    marks: c.reached('dane') ? 1 : 0,
    fly: boot,
    boot,
    count: c.reached('rozklad') ? RESAMPLES : boot,
    measure: c.stepId === 'rozklad' && c.env.params.miara === 'mean' ? 'mean' : 'median',
    showObs: boot,
    showIv: c.reached('przedzial') ? 1 : 0,
    tails: c.reached('przesuniecie') ? 1 : 0,
    p: c.sim && c.reached('przesuniecie') ? fmtP(c.sim.pValue) : null,
    histOpacity: c.reached('przesuniecie') ? 0.55 : 0.85,
  };
}
const scene = (c: C) => cardScene(c.data, c.result, opts(c));

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────

export const PREDICT_WIDTH = '8.B2-p-szerokosc';
const predictWidth: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WIDTH,
  title: 'Który przedział będzie szerszy?',
  prompt: `Gdyby powtarzać porównanie ${fmtInt(N)} + ${fmtInt(N)} takich sesji wiele razy, **przedział ${pct(LEVEL)} dla różnicy median byłby zwykle węższy, taki sam czy szerszy niż dla różnicy średnich?** Za chwilę ${fmtInt(RESAMPLES)} losowań z tych danych pokaże jeden przypadek.`,
  input: {
    type: 'choice',
    options: [
      { id: 'wezszy', text: 'węższy — mediana jest odporna' },
      { id: 'taki-sam', text: 'mniej więcej taki sam' },
      { id: 'szerszy', text: 'szerszy' },
    ],
  },
  hints: [
    'Pomyśl, z ilu sesji korzysta każda miara.',
    'Średnia słucha wszystkich sesji, mediana — głównie jednej lub dwóch środkowych.',
    'Przy danych bliskich dzwonu średnia mniej skacze między losowaniami, więc jej przedział jest krótszy.',
  ],
  explanation: 'Odporność mediany dotyczy sesji skrajnych, nie precyzji. Przy danych bliskich dzwonu mediana skacze między losowaniami bardziej niż średnia, więc jej przedział jest zwykle szerszy.',
  reveal: (answer, state) => {
    const n = nums((state as { result: TestResult }).result);
    const typical = `typowo (rachunek na ${fmtInt(TYPICAL.worlds)} światach) ${fmtNum(TYPICAL.widthMedian, 1)} wobec ${fmtNum(TYPICAL.widthMean, 1)} ms`;
    const drawn = n.width > n.widthM ? `W tych ${fmtInt(2 * N)} sesjach też wyszedł szerszy (${ms2(n.width)} wobec ${ms2(n.widthM)}).` : `W tych ${fmtInt(2 * N)} sesjach wyszło odwrotnie (${ms2(n.width)} wobec ${ms2(n.widthM)}): przypadek; ${typical}.`;
    const verdict = answer === 'szerszy' ? 'trafione' : answer === 'taki-sam' ? 'blisko' : 'daleko';
    const head =
      answer === 'wezszy'
        ? '„Mediana jest odporna” to prawda o sesjach skrajnych, nie o precyzji: mediana korzysta głównie ze środka szeregu, więc skacze bardziej niż średnia.'
        : answer === 'taki-sam'
          ? 'Kierunek jest wyraźny: przy danych bliskich dzwonu mediana skacze bardziej niż średnia.'
          : 'Dobrze: odporność kosztuje precyzję.';
    return { truthText: `typowo: mediany ${fmtNum(TYPICAL.widthMedian, 1)} ms, średnie ${fmtNum(TYPICAL.widthMean, 1)} ms`, verdict, comment: `${head} ${n.width > n.widthM ? `${drawn} Typowo ${fmtNum(TYPICAL.widthMedian, 1)} wobec ${fmtNum(TYPICAL.widthMean, 1)} ms.` : drawn}` };
  },
  samples: { correct: 'szerszy', wrong: 'wezszy' },
};

// ───────────────────────────── kroki ─────────────────────────────

function positionFormulas(): LiveFormula[] {
  const pos = (p: number): number => 1 + ((RESAMPLES - 1) * p) / 100;
  return [P_LOW, P_HIGH].map((p, i) =>
    formula(term(i === 0 ? 'miejsce dolnego końca' : 'miejsce górnego końca', pos(p), 3), ['1', '+', term('liczba losowań − 1', RESAMPLES - 1, 0), '×', term('percentyl', p, 1), '/', '100'], `Przy ${fmtInt(RESAMPLES)} losowaniach: 1 + (${fmtInt(RESAMPLES)} − 1) × ${fmtNum(p, 1)} / 100, czyli 1 + ${fmtNum(((RESAMPLES - 1) * p) / 100, 3)} = ${fmtNum(pos(p), 3)}.`),
  );
}

function widthFormula(name: string, lo: number, hi: number, w: number): LiveFormula {
  return formula(term(`szerokość (${name})`, w, 2, 'przedzial'), [term('górny koniec', hi, 2), '−', term('dolny koniec', lo, 2)]);
}

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const n = nums(c.result);
      return `Górny pas: ${fmtCount(N, 'sesja', 'sesje', 'sesji')} przed buildem (niebieskie) i ${fmtInt(N)} po (pomarańczowe) — te same co w lekcji o teście permutacyjnym (zob. 7.1). Kreski to [[mediana|mediany]] (median): przed ${ms2(n.mB)}, po ${ms2(n.mA)}. Różnica median = mediana po − mediana przed = ${fmtFixed(n.mA, 2)} − ${fmtFixed(n.mB, 2)} = ${ms2(n.diff)}. Miarę wybraliśmy z pytania szefa (typowa sesja), zanim zobaczyliśmy wynik (zob. 8.B1).`;
    },
    why: 'Dla różnicy średnich jest wzór na błąd standardowy (zob. 6.6). Dla różnicy median prostego wzoru nie ma — potrzebna metoda, która działa dla dowolnej miary.',
    formulas: (c) => {
      const n = nums(c.result);
      return [formula(term('różnica median', n.diff, 2, 'wynik'), [term('mediana po', n.mA, 2, 'mediana1'), '−', term('mediana przed', n.mB, 2, 'mediana0')])];
    },
    emphasize: () => ['mediana0', 'mediana1'],
    caption: 'Dwa rzędy sesji: niebieski przed buildem, pomarańczowy po; kreski — mediany.',
  },
  {
    id: 'dwa-bootstrapy',
    stage: 'miara',
    title: 'Dwa bootstrapy',
    what: (c) => {
      const [b0, b1] = firstMedians(c.data);
      return `Z rzędu „przed” losujemy ze zwracaniem ${fmtCount(N, 'sesję', 'sesje', 'sesji')}, a z rzędu „po” — osobno — kolejne ${fmtInt(N)}. Ta sama sesja może wylecieć kilka razy (kopie stają jedna na drugiej). Sesji, które nie wyleciały ani razu: przed ${fmtInt(missing(c.data.firstBefore, N))}, po ${fmtInt(missing(c.data.firstAfter, N))}. Mediany prób: ${ms2(b0)} i ${ms2(b1)}; różnica = ${fmtFixed(b1, 2)} − ${fmtFixed(b0, 2)} = ${ms2(r2(b1 - b0))} — pierwszy klocek na dolnym histogramie. To [[bootstrap dwóch prób]] (two-sample bootstrap).`;
    },
    why: `Każda pętla udaje „gdyby los dał inne sesje” (zob. 6.8) — osobno dla każdej grupy, bo dane to dwie niezależne próby po ${fmtCountCase(N, 'sesji', 'sesji')}. Dlatego losujemy w grupach i zachowujemy liczebności.`,
    formulas: (c) => {
      const [b0, b1] = firstMedians(c.data);
      return [formula(term('różnica w tym losowaniu', r2(b1 - b0), 2), [term('mediana próby po', b1, 2, 'proba1'), '−', term('mediana próby przed', b0, 2, 'proba0')])];
    },
    animate: {
      duration: 4,
      lead: 'Z każdego rzędu osobno wylatują kopie sesji — losujemy ze zwracaniem.',
      frame: (_prev, next, t) => cardScene(next.data, next.result, { ...opts(next), fly: phase(t, 0, 0.75), boot: phase(t, 0.75, 0.9), count: t > 0.9 ? 1 : 0, showObs: t > 0.9 ? 1 : 0 }),
    },
    emphasize: () => ['proba0', 'proba1'],
    caption: 'Środkowy pas: dwie próby bootstrapowe — kopie tej samej sesji stoją jedna na drugiej.',
  },
  {
    id: 'rozklad',
    stage: 'miara',
    title: 'Rozkład bootstrapowy różnicy',
    predict: predictWidth,
    controls: ['miara'],
    what: (c) => {
      const n = nums(c.result);
      return `Powtarzamy losowanie ${fmtInt(RESAMPLES)} razy; każda różnica median dokłada klocek — powstaje [[rozkład bootstrapowy]] różnicy (pomarańczowy histogram). Te same losowania dają też różnice średnich (przełącznik „Histogram”). W tym losowaniu przedział ${pct(LEVEL)} dla median ma szerokość ${ms2(n.width)}, dla średnich ${ms2(n.widthM)}.`;
    },
    why: (c) => {
      const n = nums(c.result);
      const typical = `${fmtNum(TYPICAL.widthMedian, 1)} wobec ${fmtNum(TYPICAL.widthMean, 1)} ms (rachunek na ${fmtInt(TYPICAL.worlds)} światach)`;
      return n.width > n.widthM
        ? `Przy danych bliskich dzwonu mediana jest „droższa” od średniej: odporność na skrajne sesje kosztuje precyzję. Typowo ${typical}.`
        : `Tu mediana wyszła tańsza — to przypadek tych ${fmtInt(2 * N)} sesji. Typowo przedział median jest szerszy: ${typical}. Odporność na skrajne sesje kosztuje precyzję.`;
    },
    formulas: (c) => {
      const n = nums(c.result);
      return [widthFormula('mediany', n.lo, n.hi, n.width), widthFormula('średnie', n.loM, n.hiM, n.widthM)];
    },
    animate: {
      duration: 4,
      lead: `Powtarzamy losowanie ${fmtInt(RESAMPLES)} razy — histogram rośnie.`,
      frame: (_prev, next, t) => cardScene(next.data, next.result, { ...opts(next), count: shownCount(RESAMPLES, t) }),
    },
    emphasize: () => ['roznice'],
    caption: (c) => (opts(c).measure === 'mean' ? 'Histogram różnic średnich z tych samych losowań.' : 'Dolny pas: różnice median z kolejnych losowań.'),
  },
  {
    id: 'przedzial',
    stage: 'efekt',
    title: 'Przedział percentylowy',
    what: (c) => {
      const n = nums(c.result);
      const pos = (p: number): string => fmtFixed(1 + ((RESAMPLES - 1) * p) / 100, 3);
      return `[[przedział percentylowy|Przedział percentylowy]] (percentile interval) = od ${fmtNum(P_LOW, 1)}. do ${fmtNum(P_HIGH, 1)}. percentyla różnic z losowań: ustawiamy ${fmtInt(RESAMPLES)} różnic od najmniejszej i czytamy miejsca ${pos(P_LOW)} i ${pos(P_HIGH)}. Dla różnicy median: od ${ms2(n.lo)} do ${ms2(n.hi)} (pomarańczowy odcinek).`;
    },
    why: (c) => {
      const n = nums(c.result);
      const tail = zeroIn(n.lo, n.hi) ? 'od poprawy (liczby ujemne) do pogorszenia (dodatnie); dane dopuszczają oba kierunki.' : n.hi < 0 ? 'cały przedział to poprawa.' : 'cały przedział to pogorszenie.';
      return `To odpowiedź na „o ile i jak pewnie”: prawdziwa różnica median leży najpewniej (przedział ${pct(LEVEL)}) gdzieś od ${ms2(n.lo)} do ${ms2(n.hi)} — ${tail}`;
    },
    formulas: (c) => {
      const n = nums(c.result);
      return [...positionFormulas(), widthFormula('mediany', n.lo, n.hi, n.width)];
    },
    emphasize: () => ['przedzial'],
    caption: `Pomarańczowy odcinek: środkowe ${pct(LEVEL)} różnic z losowań.`,
  },
  {
    id: 'test-z-przedzialu',
    stage: 'swiat',
    title: 'Test z przedziału',
    what: (c) => {
      const n = nums(c.result);
      return zeroIn(n.lo, n.hi)
        ? `Świat bez efektu ([[hipoteza zerowa]]) to różnica median równa zero — przerywana kreska. Zero leży w przedziale ${fmtFixed(n.lo, 2)} … ${fmtFixed(n.hi, 2)} ms, więc na poziomie ${pct(ALPHA)} nie wykluczamy braku zmiany mediany (zob. 7.6).`
        : `Świat bez efektu ([[hipoteza zerowa]]) to różnica median równa zero — przerywana kreska. Zero leży poza przedziałem ${fmtFixed(n.lo, 2)} … ${fmtFixed(n.hi, 2)} ms, więc na poziomie ${pct(ALPHA)} wykluczamy brak zmiany mediany (zob. 7.6).`;
    },
    why: `Przedział ${pct(LEVEL)} zawiera w przybliżeniu te różnice, których test na poziomie ${pct(ALPHA)} by nie odrzucił (zob. 7.6); przy wyniku blisko granicy obie drogi mogą się minimalnie rozjechać. Zero w przedziale nie znaczy „zmiany nie ma” — znaczy „dane jej nie wykluczają”.`,
    formulas: () => [],
    emphasize: () => ['zero', 'przedzial'],
    caption: 'Przerywana kreska: różnica zero, czyli brak zmiany.',
  },
  {
    id: 'przesuniecie',
    stage: 'symulacja',
    title: 'Bootstrap z przesunięciem',
    what: (c) => {
      const n = nums(c.result);
      const common = shiftGroups(c.data.before, c.data.after, 'median').common;
      const sim = c.sim;
      const tail = sim
        ? ` Różnic co najmniej tak dużych jak ${ms2(Math.abs(n.diff))} (bez znaku) było ${fmtInt(sim.extreme)}, więc p = ${fmtP(sim.pValue)}. Dla średnich ta sama maszyna daje p = ${fmtP(c.data.pShiftMean)}, a tasowanie etykiet (zob. 7.1) — p = ${fmtP(c.data.pPermMean)}.`
        : '';
      return `Gdy potrzebna jest [[wartość p]], każdą grupę przesuwamy do wspólnej mediany: grupa przesunięta = grupa − jej mediana + mediana wszystkich ${fmtInt(2 * N)} sesji (${ms2(r2(common))}). Kształt i rozrzut grup zostają, różnicy median już nie ma. Losujemy jak w kroku 2, ${fmtInt(RESAMPLES)} razy (niebieski histogram) — to [[bootstrap z przesunięciem]] (shifted bootstrap).${tail}`;
    },
    why: (c) => {
      const n = nums(c.result);
      const zi = zeroIn(n.lo, n.hi);
      const big = c.sim ? c.sim.pValue > ALPHA : zi;
      const agree = zi === big ? ` Tu oba się zgadzają: ${zi ? `zero w przedziale i p powyżej ${pct(ALPHA)}` : `zero poza przedziałem i p poniżej ${pct(ALPHA)}`}.` : ' Tu się rozjeżdżają: wynik leży blisko granicy, a obie drogi liczą ją trochę inaczej.';
      return `Przedział mówi „ile”, bootstrap z przesunięciem — „czy”; oba wychodzą z tej samej maszyny losującej.${agree}`;
    },
    formulas: (c) =>
      c.sim
        ? [formula(term('wartość p', c.sim.pValue, 4, 'p'), [term('różnice co najmniej tak duże plus jeden', c.sim.extreme + 1, 0), '/', term('liczba losowań plus jeden', c.sim.values.length + 1, 0)])]
        : [],
    emphasize: () => ['ogon', 'wynik'],
    caption: 'Niebieski histogram: losowania z grup przesuniętych do wspólnej mediany; akcent — ogony za wynikiem.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Bootstrap nie zakłada dzwonu ani równych rozrzutów, ale nie jest bez warunków — każdy z nich łamie jedna z pułapek.',
  },
  {
    id: 'pokrycie',
    stage: 'efekt',
    title: 'Wielkość efektu i sprawdzian pokrycia',
    what: (c) => {
      const n = nums(c.result);
      return `Wynik karty to sam przedział: różnica median ${ms2(n.diff)} (${fmtFixed(n.lo, 2)} … ${fmtFixed(n.hi, 2)}), różnica średnich ${ms2(n.diffM)} (${fmtFixed(n.loM, 2)} … ${fmtFixed(n.hiM, 2)}). Czy taki przedział dotrzymuje obietnicy ${pct(LEVEL)}? Sprawdzian (rachunek na ${fmtInt(TYPICAL.worlds)} światach) po ${fmtInt(N)} + ${fmtInt(N)} sesji z prawdziwą różnicą ${ms2(TRUE_EFFECT)} — przedział median złapał ją w ${pct(TYPICAL.coverMedian)} światów, przedział średnich w ${pct(TYPICAL.coverMean)}. W piaskownicy akcja „${fmtInt(ACTION_WORLDS)} światów” liczy to na żywo.`;
    },
    why: `Prawdziwa różnica median jest tu równa różnicy średnich (${ms2(TRUE_EFFECT)}), bo build przesuwa każdą sesję o tyle samo. Przy ${fmtCountCase(N, 'sesji', 'sesjach')} na grupę pokrycie jest blisko obiecanych ${pct(LEVEL)}; przy kilku sesjach już nie (pułapka 3).`,
    formulas: (c) => {
      const n = nums(c.result);
      return [formula(term('różnica średnich', n.diffM, 2), [term('średnia po', n.meanA, 2), '−', term('średnia przed', n.meanB, 2)])];
    },
    emphasize: () => ['przedzial'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const n = nums(c.result);
      const zMean = zeroIn(n.loM, n.hiM);
      const zMed = zeroIn(n.lo, n.hi);
      const verdict = zMed && !zMean
        ? ' Średnia wykazuje zmianę, mediana nie: dane nie wystarczają, by twierdzić, że zmieniła się typowa sesja.'
        : zMed && zMean
          ? ` Ani średnia, ani mediana nie wykazują zmiany na poziomie ${pct(ALPHA)}.`
          : zMean
            ? ' Mediana wykazuje zmianę, średnia nie.'
            : ` Obie miary wykazują zmianę na poziomie ${pct(ALPHA)}.`;
      return `Średni czas klatki ${change(n.diffM, true)} (przedział ${fmtFixed(n.loM, 2)} … ${fmtFixed(n.hiM, 2)} ms, ${zMean ? 'z zerem' : 'bez zera'}); mediana ${change(n.diff, false)} (przedział ${fmtFixed(n.lo, 2)} … ${fmtFixed(n.hi, 2)} ms, ${zMed ? 'z zerem' : 'bez zera'}).${verdict} Do raportu: obie różnice z przedziałami i uwaga, że mediana potrzebuje więcej sesji — typowo przy ${fmtInt(N)} + ${fmtInt(N)} sesjach przedział wyklucza zero w ${pct(TYPICAL.powerMedian)} porównań dla mediany i w ${pct(TYPICAL.powerMean)} dla średniej (rachunek na ${fmtInt(TYPICAL.worlds)} światach).`;
    },
    why: 'Przedział mówi więcej niż „jest efekt / nie ma efektu”: pokazuje, jak duża może być zmiana w obie strony. [[moc testu|Moc]] dla mediany jest mniejsza, więc jej „brak dowodu” waży mniej.',
    emphasize: () => ['przedzial', 'wynik'],
  },
];

export default buildTestCard<Data>({
  id: '8.B2',
  title: 'Ile wynosi zmiana — i jak bardzo jesteśmy jej pewni?',
  cardName: 'bootstrap dwóch prób',
  level: 'rdzeń',
  requires: ['6.8'],
  defaultSeed: 2148,
  question: (c) => {
    const n = nums(c.result);
    return `Build ${BUILDS[1]} w Arenie: ${fmtCount(N, 'sesja', 'sesje', 'sesji')} przed i ${fmtInt(N)} po (te same co w lekcji 7.1). Tasowanie etykiet mówi, że średni czas klatki ${change(n.diffM, true)} (p ≈ ${fmtP(c.data.pPermMean)}). Szef pyta jednak o **typową** sesję: „o ile zmieniła się mediana i jak pewna jest ta liczba?”. Na przedział dla różnicy median nie ma prostego wzoru. Jak go zbudować — i jak przy okazji odczytać z niego test?`;
  },
  data: (env) => lessonData(env),
  test: bootTest,
  card: {
    pytanie: 'o ile i jak pewnie?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `${ms2(nums(c.result).diff)} (mediany)`,
    swiat: 'różnica median = 0',
    p: { value: (c) => (c.sim ? `p ≈ ${fmtP(c.sim.pValue)}` : '…'), at: 'przesuniecie' },
    efekt: (c) => {
      const n = nums(c.result);
      return `${fmtFixed(n.lo, 2)} … ${fmtFixed(n.hi, 2)} ms`;
    },
    symulacja: `${fmtInt(RESAMPLES)} losowań`,
  },
  nullDist: NULL_SPEC,
  simulation: {
    kind: 'bootstrap',
    name: 'bootstrap dwóch prób',
    resamples: RESAMPLES,
    axis: 'null',
    draw: drawPerData((d: Data) => {
      const s = shiftGroups(d.before, d.after, 'median');
      return bootstrapDiffDraw(s.a, s.b, (xs) => measureInPlace('median', xs));
    }),
    lead: 'Przesuwamy obie grupy do wspólnej mediany i losujemy od nowa — niebieski histogram rośnie wokół zera.',
  },
  assumptions: [
    { short: 'sesje, nie klatki', text: 'losujemy **niezależne jednostki** — sesje, nie klatki: klatki jednej sesji dzielą jej poziom (pułapka 2); gdy dane są klatkami, pomaga [[bootstrap grupowy]] (zob. 6.9);' },
    { short: 'osobno w grupach', text: 'losujemy **osobno w grupach**, każdą w jej liczebności — losowanie z połączonej puli kasuje różnicę (pułapka 1);' },
    { short: 'dość sesji w grupie', text: 'w każdej grupie jest **dość sesji** — przy kilku próby bootstrapowe nie znają ogonów i przedział wychodzi za wąski (pułapka 3);' },
    { short: 'miara gładka', text: `miara jest „gładka” — mediana przy ${fmtCountCase(N, 'sesji', 'sesjach')} tak, maksimum nie (zob. 6.9).` },
  ],
  steps,
  params: [
    {
      id: 'miara',
      label: 'Histogram',
      kind: 'choice',
      default: 'median',
      options: [
        { value: 'median', label: 'różnice median' },
        { value: 'mean', label: 'różnice średnich' },
      ],
    },
  ],
  scene,
  caption: 'Górny pas — sesje; środkowy — dwie próby bootstrapowe; dolny — różnice z losowań.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
