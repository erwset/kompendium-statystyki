/**
 * LEKCJA 8.E3 „Test Andersona–Darlinga” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.E3.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie, verbFor } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import { median } from '../../stats/describe';
import {
  AD_LIMIT, AD_NULL_MEAN, ALPHA, CUTS, DOCZYT_MULT, DOCZYT_SHARE, LOADS, MEDIAN_SPEC, MID_RANGE, N, P99, POWER_AD, POWER_KS, POWER_WORLDS, RESAMPLES, ROUND_S,
  SIGMA, SPEC_CURVE, TAIL_S, TAIL_SHARE, adPdf, adTest, cdfOf, drawA2, ksCritical, ksMedian, lessonData, levels, maxGapIn, tailCount, weightAt, type Data,
} from './model';
import { ZONE_HIGH, ZONE_LOW, keyImage, ksSegment, numbers } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;
const PERCENT = 100;

const loadsText = (c: C): string => fmtCount(c.data.loads.length, 'ładowanie', 'ładowania', 'ładowań');
const semi = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join('; ')} i ${xs[xs.length - 1]}`);
const tailLoads = (c: C): number[] => c.data.loads.filter((v) => v > P99);

// ───────────────────────────── liczby i wzory ─────────────────────────────

const levelWeight = (name: string, F: number): LiveFormula => {
  const w = weightAt(F);
  const res: FormulaTerm = { label: `waga ${name}`, value: w, text: fmtNum(w, 1), tag: 'waga' };
  const lvl: FormulaTerm = { label: 'poziom dystrybuanty', value: F, text: fmtNum(F, 2) };
  return formula(res, ['1', '/', '(', lvl, '×', '(', '1', '−', lvl, ')', ')']);
};

/** Suma par ze wzoru roboczego: (2i − 1) × [ln u_i + ln(1 − u_(n+1−i))]. */
function pairSum(d: Data): number {
  const u = levels(Float64Array.from(d.loads).sort(), cdfOf(SPEC_CURVE));
  let s = 0;
  for (let i = 0; i < u.length; i++) s += (2 * i + 1) * (Math.log(u[i]) + Math.log(1 - u[u.length - 1 - i]));
  return s;
}

function ksFormula(c: C): LiveFormula {
  const seg = ksSegment(c.data.loads, cdfOf(SPEC_CURVE));
  const hi = Math.max(seg.from, seg.to);
  const lo = Math.min(seg.from, seg.to);
  return formula(term('D', seg.d, 3, 'ks'), [term(`poziom krzywej w ${fmtFixed(seg.x, 1)} s`, hi, 3), '−', term('poziom schodków tuż przed skokiem', lo, 3)], `Odstęp w punktach procentowych: ${fmtInt(PERCENT)} × D.`);
}

const a2Formula = (c: C): LiveFormula => {
  const m = numbers(c.data);
  return formula(term('A²', m.a2, 2, 'a2'), [term(`${ZONE_LOW} osi dystrybuanty`, m.pieces[0], 2, 'pole'), '+', term('środek', m.pieces[1], 2, 'pole'), '+', term(ZONE_HIGH, m.pieces[2], 2, 'pole')]);
};

const workFormula = (c: C): LiveFormula => {
  const m = numbers(c.data);
  const n = term('liczba danych', m.n, 0);
  return formula(term('A²', m.a2, 2, 'a2'), ['−', n, '−', '(', term('suma par', pairSum(c.data), 2), ')', '/', n]);
};

// ───────────────────────────── predykcja przed krokiem 1 ─────────────────────────────

const TAIL_N = tailCount(LOADS, P99);

const predictTail: PredictTask = {
  kind: 'predykcja',
  id: '8.E3-p-ogon',
  title: 'Gdzie leży niezgodność',
  prompt: 'Schodki danych i krzywa specyfikacji leżą obok siebie. **W którym miejscu osi schodki odbiegają od krzywej w sposób, który gracz najbardziej odczuje?**',
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: `w środku osi (${fmtInt(MID_RANGE[0])}–${fmtInt(MID_RANGE[1])} s)` },
      { id: 'b', text: `w ogonie, powyżej ${fmtInt(TAIL_S)} s` },
      { id: 'c', text: 'przy najkrótszych ładowaniach' },
    ],
  },
  hints: [
    'Gracz najmocniej odczuwa to, co trwa najdłużej.',
    'Porównaj, ile ładowań dłuższych niż ' + fmtInt(TAIL_S) + ' s przewiduje krzywa, a ile jest naprawdę.',
    `Krzywa przewiduje ${fmtPct(TAIL_SHARE)} ładowań ponad ${fmtFixed(P99, 2)} s (p99), a w danych jest ich ${fmtInt(TAIL_N)} z ${fmtInt(N)}.`,
  ],
  explanation: `Niezgodność leży w ogonie: ponad p99 jest ${fmtInt(TAIL_N)} z ${fmtInt(N)} ładowań zamiast ${fmtPct(TAIL_SHARE)}. Dla gracza to różnica między „zawsze szybko” a „co dziesiąte ładowanie się wlecze”.`,
  reveal: (answer, state) => {
    const d = (state as { data: Data }).data;
    const segment = ksSegment(d.loads, cdfOf(SPEC_CURVE));
    const midGap = maxGapIn(d.loads, cdfOf(SPEC_CURVE), MID_RANGE[0], MID_RANGE[1]);
    const picked = String(answer);
    const comment =
      picked === 'a'
        ? `W środku odstęp jest naprawdę duży (do ${fmtFixed(PERCENT * midGap, 0)} punktów procentowych w ${fmtInt(MID_RANGE[0])}–${fmtInt(MID_RANGE[1])} s, największy odstęp całej osi: ${fmtFixed(PERCENT * segment.d, 1)} punktu procentowego przy ${fmtFixed(segment.x, 1)} s), ale to ładowania typowe, więc gracz ich nie odczuje. Test KS mierzy właśnie ten pionowy odstęp.`
        : picked === 'c'
          ? 'Najkrótsze ładowania nikomu nie przeszkadzają. Gracz odczuwa to, co się wlecze.'
          : `Tak. W ogonie krzywa jest blisko 100%, więc nawet poważna niezgodność daje mały pionowy odstęp, a test KS mierzy właśnie odstęp.`;
    return { truthText: `w ogonie, powyżej ${fmtInt(TAIL_S)} s`, verdict: picked === 'b' ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'b', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    predict: predictTail,
    what: (c) => {
      const m = numbers(c.data);
      return `${loadsText(c)} strefy Taras (pomarańczowe schodki, czyli [[dystrybuanta empiryczna]]) na tle krzywej, którą deklaruje dostawca: [[rozkład logarytmiczno-normalny]] (log-normal distribution) z medianą ${fmtFixed(MEDIAN_SPEC, 1)} s i rozrzutem logarytmów ${fmtFixed(SIGMA, 1)}. Według niej ponad ${fmtFixed(P99, 2)} s (p99) trwa tylko ${fmtPct(TAIL_SHARE)} ładowań, a u nas ${fmtInt(m.tail)} z ${fmtInt(m.n)} (${fmtPct(m.tail / m.n)}). Test Kołmogorowa–Smirnowa (KS, Kolmogorov–Smirnov test, zob. 8.E2) mierzy największy pionowy odstęp: D = ${fmtFixed(m.d, 3)} (${fmtFixed(PERCENT * m.d, 1)} punktu procentowego) w ${fmtFixed(m.where, 1)} s, p = ${fmtFixed(m.pKs, 2)}, czyli „zgodne ze specyfikacją”.`;
    },
    why: (c) => {
      const m = numbers(c.data);
      const excess = PERCENT * (m.tail / m.n - TAIL_SHARE);
      return `KS mierzy odstęp w punktach procentowych. W ogonie krzywa leży blisko 100%, więc odstęp to tylko nadmiar ładowań ponad p99: ${fmtPct(m.tail / m.n)} − ${fmtPct(TAIL_SHARE)} = ${fmtCount(Math.round(excess), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}. Ginie wśród odstępów, jakie przy ${fmtCountCase(m.n, 'ładowaniu', 'ładowaniach')} daje samo losowanie: typowe D to ok. ${fmtFixed(ksMedian(m.n), 2)}, a nasz największy odstęp (${fmtFixed(PERCENT * m.d, 1)} punktu procentowego przy ${fmtFixed(m.where, 1)} s) mieści się w tym zakresie. Szary odczyt KS nie odpowiada na pytanie o ogon.`;
    },
    formulas: (c) => [ksFormula(c)],
    emphasize: () => ['ks', 'ogon'],
  },
  {
    id: 'waga',
    stage: 'miara',
    title: 'Waga ogonów',
    what: () =>
      `Odstęp schodków od krzywej o 1 punkt procentowy znaczy co innego w różnych miejscach osi. W medianie spodziewamy się połowy danych poniżej, więc taki odstęp to drobiazg. Przy poziomie dystrybuanty ${fmtPct(0.99)} spodziewamy się, że dłuższych ładowań jest ${fmtPct(TAIL_SHARE)}, więc ten sam odstęp to zdarzenie rzadkie. Dlatego odstęp liczymy z wagą = 1 / (poziom dystrybuanty × (1 − poziom dystrybuanty)): w medianie 1 / (${fmtNum(0.5)} × (1 − ${fmtNum(0.5)})) = ${fmtNum(weightAt(0.5), 1)}, przy ${fmtPct(0.9)} to ${fmtNum(weightAt(0.9), 1)}, przy ${fmtPct(0.99)} to ${fmtNum(weightAt(0.99), 1)}.`,
    why: `Ta waga jest odwrotnością tego, jak bardzo schodek może losowo pływać w danym miejscu: w medianie swobodnie, w ogonie prawie wcale. Przy ${fmtPct(0.99)} jest ${krotnie(weightAt(0.99) / weightAt(0.5), 0)} większa niż w medianie. W następnym kroku zważymy nią odstępy.`,
    formulas: () => [levelWeight('w medianie', 0.5), levelWeight(`przy ${fmtPct(0.9)}`, 0.9), levelWeight(`przy ${fmtPct(0.99)}`, 0.99)],
    animate: { duration: 3, lead: 'Pod schodkami rysuje się krzywa wagi, od lewej do prawej.', frame: (_prev, next, t) => keyImage(next, { reveal: ease(t) }) },
    emphasize: () => ['waga'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara A²',
    what: (c) => {
      const m = numbers(c.data);
      return `[[Test Andersona–Darlinga]] (AD, Anderson–Darling test) bierze w każdym miejscu osi kwadrat odstępu schodków od krzywej, mnoży go przez wagę i liczy pole pod wynikiem, razy liczba danych. Wychodzi miara A² (czytaj: A kwadrat) = ${fmtFixed(m.pieces[0], 2)} (dolne ${fmtPct(CUTS[0])} osi dystrybuanty) + ${fmtFixed(m.pieces[1], 2)} (środek) + ${fmtFixed(m.pieces[2], 2)} (górne ${fmtPct(1 - CUTS[1])}) = ${fmtFixed(m.a2, 2)}.`;
    },
    why: (c) => {
      const m = numbers(c.data);
      return `Górne ${fmtPct(1 - CUTS[1])} osi daje ${fmtPct(m.pieces[2] / m.a2)} całego wyniku, choć to tylko ${fmtPct(1 - CUTS[1])} poziomów dystrybuanty. Tak waga ogonów zamienia „kilka ładowań ponad p99” w dużą liczbę.`;
    },
    formulas: (c) => [a2Formula(c)],
    animate: { duration: 3, lead: 'Pod schodkami rośnie pole ważonych kwadratów odstępu.', frame: (_prev, next, t) => keyImage(next, { weight: 1 - phase(t, 0, 0.4), grow: phase(t, 0.3, 1), zones: t >= 0.85 ? 1 : 0 }) },
    emphasize: () => ['pole'],
  },
  {
    id: 'wzor',
    stage: 'miara',
    title: 'Wzór roboczy',
    what: (c) => {
      const m = numbers(c.data);
      return `Do liczenia nie rysujemy pola. Każdy czas zamieniamy na poziom dystrybuanty (jaki odsetek specyfikacji leży poniżej tego czasu) i sortujemy. Dla numeru i = 1, 2, … łączymy i-ty od dołu z i-tym od góry: A² = −liczba danych − (suma po i z (2i − 1) × [ln(poziom i-tego od dołu) + ln(1 − poziom i-tego od góry)]) / liczba danych, gdzie ln to logarytm naturalny, a 2i − 1 to 1, 3, 5, … Dla ${loadsText(c)} suma wynosi ${fmtFixed(pairSum(c.data), 2)}, więc A² = −${fmtInt(m.n)} − (${fmtFixed(pairSum(c.data), 2)}) / ${fmtInt(m.n)} = ${fmtFixed(m.a2, 2)}.`;
    },
    why: (c) => `Wychodzi ta sama liczba co z pola (${fmtFixed(numbers(c.data).a2, 2)}), ale rachunek mieści się w jednej pętli. Dlatego programy liczą A² wzorem roboczym, a pole służy do zrozumienia, skąd ta liczba się bierze.`,
    formulas: (c) => [workFormula(c)],
    emphasize: () => ['a2'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat zgodny ze specyfikacją',
    what: (c) => {
      const m = numbers(c.data);
      return `Gdyby dostawca mówił prawdę (świat bez efektu, [[hipoteza zerowa]]), A² w kolejnych próbach po ${loadsText(c)} wychodziłoby średnio ${fmtInt(AD_NULL_MEAN)}, a powyżej ${fmtFixed(AD_LIMIT, 2)} tylko w ${fmtPct(ALPHA)} prób. Nasze A² = ${fmtFixed(m.a2, 2)} leży za tą granicą, a pole ogona za nim to [[wartość p]] = ${fmtP(m.p)} (z rozkładu granicznego A², czyli krzywej dla bardzo wielu danych; przy ${fmtCountCase(m.n, 'ładowaniu', 'ładowaniach')} prawie takiej samej). Środkowy pas pokazuje to samo dla KS: D = ${fmtFixed(m.d, 3)} leży w środku swojego rozkładu (p = ${fmtFixed(m.pKs, 2)}), granica ${fmtPct(ALPHA)} to D = ${fmtFixed(ksCritical(c.data.loads.length), 2)}.`;
    },
    why: 'Te same dane, dwa pytania. KS pyta o największy odstęp gdziekolwiek i odpowiada „zwykły”. AD pyta o niezgodność ważoną tak, żeby ogony liczyły się uczciwie, i odpowiada „rzadka”. Wartość p to nie szansa, że specyfikacja jest fałszywa, tylko jak rzadkie byłoby takie A² przy prawdziwej.',
    emphasize: () => ['wynik', 'ogon', 'p', 'ks'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Losujemy ${fmtInt(sim.values.length)} razy po ${loadsText(c)} z krzywej specyfikacji i za każdym razem liczymy A². Wyników co najmniej tak dużych jak nasze ${fmtFixed(c.result.statistic, 2)} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (wzór graniczny: ${fmtP(c.result.pValue)}).`;
    },
    why: (c) => {
      const p = c.result.pValue;
      const se = Math.sqrt((p * (1 - p)) / RESAMPLES);
      const diff = c.sim ? Math.abs(c.sim.pValue - p) : 0;
      return `Symulacja nie potrzebuje wzoru na rozkład A². Różni się od wzoru o ${fmtFixed(diff, 3)}, a sama ma losowy rozrzut rzędu ${fmtFixed(se, 4)}. Przy tak małych wartościach p oba sposoby dają ten sam wniosek, więc wzór graniczny wystarcza już dla ${loadsText(c)}.`;
    },
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Jak duża niezgodność i jak często ją wykryjemy',
    what: (c) => {
      const m = numbers(c.data);
      return `Niezgodność leży w ogonie: ${fmtInt(m.tail)} z ${fmtInt(m.n)} ładowań (${fmtPct(m.tail / m.n)}) ${verbFor(m.tail, 'trwa', 'trwają', 'trwa')} ponad ${fmtFixed(P99, 2)} s, a specyfikacja dopuszcza ${fmtPct(TAIL_SHARE)}, czyli ${krotnie(m.tail / m.n / TAIL_SHARE, 0)} mniej. Moc (offline, ${fmtInt(POWER_WORLDS)} światów po ${loadsText(c)}): gdy ${fmtPct(DOCZYT_SHARE)} ładowań jest wydłużonych ${krotnie(DOCZYT_MULT, 1)} (tak zwany „doczyt”), KS wykrywa to w ok. ${fmtPct(POWER_KS)} prób, a AD w ok. ${fmtPct(POWER_AD)}.`;
    },
    why: `Wielkość niezgodności widać w ogonie, nie w p. Nawet AD przy tej liczbie ładowań wyłapuje taki doczyt tylko w co trzeciej próbie, więc brak alarmu nie dowodzi, że ogon jest zgodny. Własne ustawienia sprawdzisz w piaskownicy.`,
    formulas: (c) => {
      const m = numbers(c.data);
      return [
        formula(term('odsetek ładowań ponad p99', m.tail / m.n, 2, 'ogon'), [term('ładowania ponad p99', m.tail, 0), '/', term('wszystkie ładowania', m.n, 0)]),
        formula(term('ile razy więcej niż w specyfikacji', m.tail / m.n / TAIL_SHARE, 0, 'ogon'), [term('odsetek w danych', m.tail / m.n, 2), '/', term('odsetek w specyfikacji', TAIL_SHARE, 2)]),
      ];
    },
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const m = numbers(c.data);
      return `Czasy ładowania nie zgadzają się ze specyfikacją: A² = ${fmtFixed(m.a2, 2)}, p = ${fmtP(m.p)}. Niezgodność leży w ogonie: ${fmtInt(m.tail)} z ${fmtInt(m.n)} ładowań ${verbFor(m.tail, 'trwa', 'trwają', 'trwa')} ponad ${fmtFixed(P99, 2)} s zamiast ${fmtPct(TAIL_SHARE)}. KS (p = ${fmtFixed(m.pKs, 2)}) tego nie zauważył. Mediana danych (${fmtFixed(median(c.data.loads), 2)} s) jest blisko deklarowanej ${fmtFixed(MEDIAN_SPEC, 1)} s, więc „typowe ładowanie” wygląda dobrze.`;
    },
    why: 'Gdy z góry wiadomo, że chodzi o ogon, prościej zapytać wprost o odsetek ponad p99 ([[test dwumianowy]], zob. 8.A5). AD jest dobrym testem ogólnym z czułymi ogonami, ale mówi tylko „coś się nie zgadza”. Gdzie, pokazuje wykres.',
    formulas: (c) => [a2Formula(c)],
    emphasize: () => ['wynik', 'ogon'],
  },
];

// ───────────────────────────── świat bez efektu ─────────────────────────────

const adNull: ContinuousNull = {
  kind: 'continuous',
  name: (r) => `rozkład A² dla ${fmtCount(Number(r.steps.find((s) => s.key === 'n')?.value ?? N), 'ładowania', 'ładowań', 'ładowań')} ze specyfikacji`,
  short: () => `A² do ${fmtFixed(AD_LIMIT, 2)}`,
  axisTitle: 'miara A²',
  statLabel: 'A²',
  tails: 'greater',
  digits: 2,
  domain: () => [0, 6],
  pdf: (x) => adPdf(x),
};

export default buildTestCard<Data>({
  id: '8.E3',
  title: 'Środek pasuje, ogon nie — który test to zauważy?',
  cardName: 'Andersona–Darlinga',
  level: 'pogłębienie',
  requires: ['8.E2'],
  defaultSeed: 1,
  question: (c) => {
    const m = numbers(c.data);
    return `Dostawca streamingu deklaruje, że czas ładowania strefy Taras ma [[rozkład logarytmiczno-normalny]] z medianą ${fmtFixed(MEDIAN_SPEC, 1)} s i rozrzutem logarytmów ${fmtFixed(SIGMA, 1)}, czyli tylko ${fmtPct(TAIL_SHARE)} ładowań przekracza ${fmtFixed(P99, 2)} s ([[percentyl]] p99). W ${fmtCountCase(m.n, 'sesji', 'sesjach')} mediana wyszła ${fmtFixed(median(c.data.loads), 2)} s, ale ${fmtCount(m.tail, 'ładowanie', 'ładowania', 'ładowań')} ${verbFor(m.tail, 'trwało', 'trwały', 'trwało')} ${semi(tailLoads(c).map((v) => fmtFixed(v, 1)))} s (${fmtPct(m.tail / m.n)} zamiast ${fmtPct(TAIL_SHARE)}). Test KS z 8.E2 daje p = ${fmtFixed(m.pKs, 2)}: „zgodne ze specyfikacją”. Czy na pewno? Jak zapytać o zgodność tak, żeby ogon ważył tyle, ile waży dla gracza?`;
  },
  data: () => lessonData(),
  test: adTest,
  card: {
    pytanie: 'zgodne z dostawcą?',
    dane: (c) => `${fmtInt(c.data.loads.length)} ład.; KS p = ${fmtFixed(numbers(c.data).pKs, 2)}`,
    miara: (c) => `A² = ${fmtFixed(c.result.statistic, 2)}`,
    efekt: (c) => `${fmtInt(numbers(c.data).tail)} z ${fmtInt(c.data.loads.length)} > p99`,
  },
  nullDist: adNull,
  simulation: {
    kind: 'permutation',
    name: 'losowanie ze specyfikacji',
    resamples: RESAMPLES,
    draw: (d, rng) => drawA2(d.loads.length, rng),
    axis: 'null',
    tails: 'greater',
    unit: ['losowanie', 'losowania', 'losowań'],
    lead: 'Losujemy kolejne zestawy ładowań ze specyfikacji i liczymy A² od nowa. Histogram rośnie na tle krzywej.',
  },
  assumptions: [
    { short: 'ładowania niezależne', text: 'ładowania są niezależne: po jednym na sesję, od różnych graczy;' },
    { short: 'rozkład ustalony z góry', text: 'rozkład jest **ustalony z góry**: tu wzięty ze specyfikacji dostawcy, a nie dopasowany do tych samych danych. Dopasowanie mediany i rozrzutu z danych niemal odbiera testowi czułość (zadanie 3). Dla normalności z parametrami z danych istnieją osobne tablice (8.E4);' },
    { short: 'dane ciągłe', text: `dane są ciągłe: zaokrąglenie do ${fmtFixed(ROUND_S, 1)} s przy medianie ${fmtFixed(MEDIAN_SPEC, 1)} s nie szkodzi.` },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('swiat')
      ? 'Górny pas: dane i krzywa. Środkowy: rozkład D z KS. Dolny: rozkład A² w świecie zgodnym ze specyfikacją.'
      : c.reached('miara')
        ? `Środkowy pas: wkład kolejnych miejsc osi do A². Liczby: ${ZONE_LOW}, środek i ${ZONE_HIGH} osi dystrybuanty.`
        : c.reached('waga')
          ? 'Szara krzywa: waga odstępu w danym miejscu osi.'
          : 'Pomarańczowe schodki: dane. Krzywa: specyfikacja dostawcy.',
  sandbox,
  traps,
  fixedTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

