/**
 * LEKCJA 8.G6 „Cichy hotfix — czy i kiedy klatka przyspieszyła?” — karta testu na wspólnym szablonie
 * (src/engine/testCard, docs/KARTA-TESTU.md). Specyfikacja: docs/specs/8.G6.md.
 * Ten plik: rozkład Kołmogorowa (świat bez zmiany), kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { buildTestCard, drawPerData, formula, stepOf, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { LiveFormula, PredictTask, SceneSpec } from '../../engine/types';
import { kolmogorovSf } from '../../stats/htest';
import {
  BUNDLE, DATE_LEVEL, DATE_WORLDS, DEFAULT_SEED, DIGITS_GROUP, DIGITS_MEAN, DIGITS_SD, DIGITS_STAT, HALF, NEAR_DAYS, RESAMPLES, STREAM_PATHS, WORLD, WORLD_NOISE,
  bundlePaths, cusum, dateRange, dateWorlds, lessonData, numbersOf, rangeVerdict, shareNear, shuffleDraw, type Data,
} from './model';
import { fmtPv, keyImage, type Extra } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, Extra>;

const nb = (c: C) => numbersOf(c.data.x);
/** Sumy skumulowane tych danych są wielokrotnościami 0,0125 — cztery miejsca bez zbędnych zer są dokładne. */
const fs = (v: number): string => fmtNum(Math.abs(v) < 1e-9 ? 0 : v, 4);
const dayLabel = (d: number): string => `dzień ${fmtInt(d)}`;

// ───────────────────────────── świat bez zmiany: rozkład Kołmogorowa ─────────────────────────────

const H = 1e-4;
export const kolmogorovNull: ContinuousNull = {
  kind: 'continuous',
  name: () => 'rozkład Kołmogorowa',
  short: () => 'Kołmogorow',
  axisTitle: 'miara CUSUM',
  statLabel: 'miara',
  tails: 'greater',
  digits: DIGITS_STAT,
  showFrom: 'cusum',
  domain: () => [0, 2.5],
  pdf: (x) => (x <= 0.2 ? 0 : (kolmogorovSf(x - H) - kolmogorovSf(x + H)) / (2 * H)),
};

// ───────────────────────────── liczby i wzory kroków ─────────────────────────────

function meanFormula(c: C): LiveFormula {
  const k = nb(c);
  return formula(term('średnia całego okresu', k.mean, DIGITS_MEAN, 'srednia'), [term(`suma ${fmtInt(k.n)} dni`, k.total, 1), '/', term('liczba dni', k.n, 0)]);
}

function halvesFormula(c: C): LiveFormula {
  const r = nb(c).halves;
  return formula(term(`t (dni 1–${fmtInt(HALF)} kontra ${fmtInt(HALF + 1)}–${fmtInt(2 * HALF)})`, r.statistic, 2, 'polowa'), [term('różnica średnich połówek', stepOf(r, 'difference'), 3), '/', term('błąd standardowy różnicy', stepOf(r, 'standardError'), 4)]);
}

function sumFormulas(c: C): LiveFormula[] {
  const k = nb(c);
  const xs = c.data.x;
  const one = (i: number): LiveFormula => {
    const prev = i === 0 ? 0 : k.path[i - 1];
    return formula(term(`suma po dniu ${fmtInt(i + 1)}`, Math.abs(k.path[i]) < 1e-9 ? 0 : k.path[i], 4, 'suma'), [term('suma po poprzednim dniu', prev, 4), '+ (', term(`wartość dnia ${fmtInt(i + 1)}`, xs[i], 1, 'dzien'), '−', term('średnia', k.mean, DIGITS_MEAN, 'srednia'), ')']);
  };
  return [one(0), one(1), one(k.n - 1)];
}

function peakFormula(c: C): LiveFormula {
  const k = nb(c);
  const before = c.data.x.slice(0, k.peakDay).reduce((a, b) => a + b, 0);
  return formula(term(`suma skumulowana po dniu ${fmtInt(k.peakDay)}`, k.path[k.peakDay - 1], 3, 'zmiana'), [term(`suma dni 1–${fmtInt(k.peakDay)}`, before, 1), '−', term('liczba tych dni', k.peakDay, 0), '×', term('średnia', k.mean, DIGITS_MEAN, 'srednia')], 'Wierzchołek mówi, o ile dni „przed” razem przewyższają średnią całego okresu.');
}

function statFormula(c: C): LiveFormula {
  const k = nb(c);
  return formula(term('miara CUSUM', k.stat, DIGITS_STAT, 'wynik'), [term('wierzchołek', k.peak, 3, 'zmiana'), '/ (', term('odchylenie dni', k.sd, DIGITS_SD), '×', term('pierwiastek z liczby dni', Math.sqrt(k.n), 3), ')']);
}

function simFormula(c: C): LiveFormula[] {
  const s = c.sim;
  if (!s) return [];
  return [formula(term('wartość p z tasowań', s.pValue, 5, 'symulacja'), ['(', term('tasowania z miarą co najmniej tak dużą', s.extreme, 0), '+ 1) / (', term('liczba tasowań', s.values.length, 0), '+ 1)'])];
}

/** Wykładnik i p Pettitta (p liczone z pokazanego wykładnika, żeby działanie się zgadzało). */
function pettittNums(c: C) {
  const k = nb(c);
  const expo = (6 * k.K * k.K) / (k.n ** 3 + k.n ** 2);
  const expoShown = Number(expo.toFixed(3));
  return { k, expo, p: Math.min(1, 2 * Math.exp(-expoShown)) };
}

function pettittFormulas(c: C): LiveFormula[] {
  const { k, expo, p } = pettittNums(c);
  const s = k.split;
  return [
    formula(term('K', k.K, 0, 'wynik'), [term('pary „przed wolniejszy”', s.slower, 0, 'przed'), '−', term('pary „przed szybszy”', s.faster, 0, 'po')], `Po dniu ${fmtInt(k.pettDay)}: ${fmtCount(s.total, 'para', 'pary', 'par')} = ${fmtInt(k.pettDay)} × ${fmtInt(k.n - k.pettDay)}; ${fmtCount(s.ties, 'remis', 'remisy', 'remisów')} nie liczy się do U.`),
    formula(term('wykładnik', expo, 3), ['6 ×', term('K do kwadratu', k.K * k.K, 0), '/ (', term('liczba dni do sześcianu', k.n ** 3, 0), '+', term('liczba dni do kwadratu', k.n ** 2, 0), ')']),
    formula(term('wartość p Pettitta', p, 5, 'p'), ['2 × e do potęgi (−', term('wykładnik', expo, 3), ')']),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const s = nb(c).split;
  return [
    formula(term('wielkość zmiany', s.diff, DIGITS_GROUP, 'zmiana'), [term('średnia po', s.after, DIGITS_GROUP, 'po'), '−', term('średnia przed', s.before, DIGITS_GROUP, 'przed')]),
    formula(term('odsetek par „przed wolniejszy”', s.slowerHalf / s.total, 3), [term('pary „przed wolniejszy” (remis po połowie)', s.slowerHalf, 1), '/', term('wszystkie pary', s.total, 0)]),
  ];
}

const dates = (c: C) => {
  const d = c.extra?.dates;
  if (!d) return null;
  const k = nb(c);
  return { ...dateRange(d.counts), exact: d.counts[k.peakDay - 1] / d.worlds, near2: shareNear(d.counts, k.peakDay, NEAR_DAYS), worlds: d.worlds };
};

// ───────────────────────────── predykcje ─────────────────────────────

const predictPeak: PredictTask = {
  kind: 'predykcja',
  id: '8.G6-p-wierzcholek',
  title: 'Wierzchołek bez zmiany',
  prompt: 'Gdyby poziom przez cały okres się nie zmieniał (te same wartości dni w losowej kolejności), jak wyglądałby najwyższy punkt sumy skumulowanej?',
  input: {
    type: 'choice',
    options: [
      { id: 'gdziekolwiek', text: 'byłby gdziekolwiek — i niski' },
      { id: 'brak', text: 'nie byłoby go — linia leżałaby na zerze' },
      { id: 'srodek', text: 'zawsze w środku okresu i tak samo wysoki' },
    ],
  },
  hints: ['Suma zaczyna od pierwszego odchylenia i po ostatnim dniu wraca do zera.', 'Odchylenia losowych dni nie znoszą się dzień w dzień, tylko błądzą.', 'Między zerem na początku i na końcu linia błądzi; najwyższy punkt istnieje zawsze, tylko jest niski i w przypadkowym miejscu.'],
  explanation: 'Suma skumulowana zawsze kończy się na zerze, więc jakiś wierzchołek jest zawsze. Liczy się jego wysokość w porównaniu ze światem bez zmiany.',
  reveal: (answer) => {
    const ok = answer === 'gdziekolwiek';
    const comment =
      answer === 'brak'
        ? 'Linia nie leży na zerze: losowe dni nie znoszą się dzień po dniu, więc suma błądzi i ma najwyższy punkt — tylko niski.'
        : ok
          ? 'Tak: przy losowej kolejności wierzchołek wypada w przypadkowym dniu i jest niski. Dlatego sam wierzchołek nic nie dowodzi — trzeba porównać jego wysokość.'
          : 'Bez zmiany nic nie ciągnie wierzchołka w jedno miejsce: każde tasowanie stawia go gdzie indziej, zwykle nisko.';
    return { truthText: 'gdziekolwiek — i niski', verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'gdziekolwiek', wrong: 'brak' },
};

/** Zakres wskazań przy ziarnie domyślnym (te same światy co krok „data”) — do samples. */
const DEFAULT_RANGE = dateRange(dateWorlds(makeEnv(DEFAULT_SEED, {}), numbersOf(lessonData().x).split.diff).counts);

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: '8.G6-p-zakres',
  title: 'Jak pewna jest data?',
  prompt: `Bierzemy ${fmtInt(DATE_WORLDS)} światów z tą samą zmianą i tym samym szumem dnia. W jakim zakresie dni zmieści się ${fmtPct(DATE_LEVEL)} dni wskazanych przez test Pettitta?`,
  input: { type: 'range', min: 1, max: 39, step: 1, format: (v) => dayLabel(v) },
  hints: ['Porównaj wielkość zmiany z rozrzutem pojedynczego dnia.', 'Zmiana jest mniejsza niż dwa rozrzuty dnia — kilka dni wokół prawdziwej daty wygląda podobnie.', `Zakres obejmuje kilka dni, głównie przed prawdziwym dniem zmiany: Pettitt najchętniej dzieli szereg blisko środka (tam jest najwięcej par „przed–po”), więc przy zmianie po dniu ${fmtInt(WORLD.lastBefore)} z ${fmtInt(WORLD.n)} wskazania częściej uciekają w stronę środka, czyli na wcześniejsze dni.`],
  explanation: 'Wskazany dzień to oszacowanie: szum przesuwa wierzchołek o kilka dni w obie strony.',
  reveal: (answer, state, env) => {
    const s = state as { data: Data; extra: Extra | null };
    const counts = s.extra?.dates?.counts ?? dateWorlds(env, numbersOf(s.data.x).split.diff).counts;
    const { lo, hi } = dateRange(counts);
    const a = (Array.isArray(answer) ? answer : [Number(answer), Number(answer)]) as [number, number];
    const verdict = rangeVerdict(a, lo, hi);
    const comment =
      verdict === 'trafione'
        ? 'Dobre wyczucie: data z testu ma niepewność kilku dni.'
        : Math.abs(a[1] - a[0]) <= (hi - lo) / 2
          ? 'Za wąsko: „dzień to dzień” nie działa — przy zmianie mniejszej niż dwa rozrzuty dnia szum przesuwa wierzchołek o kilka dni.'
          : 'Zakres jest szeroki na kilka dni, ale leży gdzie indziej — wierzchołek przesuwa się głównie w stronę wcześniejszych dni.';
    return { truthText: `dni ${fmtInt(lo)}–${fmtInt(hi)}`, verdict, comment };
  },
  samples: { correct: [DEFAULT_RANGE.lo, DEFAULT_RANGE.hi], wrong: [25, 27] },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nb(c);
      return `[[szereg czasowy|Szereg czasowy]] (time series): ${fmtCount(k.n, 'dzień', 'dni', 'dni')}, każdy punkt to średni dzienny czas klatki w Arenie. Średnia całego okresu = suma / liczba dni = ${fmtNum(k.total, 1)} / ${fmtInt(k.n)} = ${fmtNum(k.mean, DIGITS_MEAN)} ms (przerywana linia). Szary odczyt: test t dla dni 1–${fmtInt(HALF)} kontra ${fmtInt(HALF + 1)}–${fmtInt(k.n)} daje t = ${fmtFixed(k.halves.statistic, 2)}, p = ${fmtPv(k.halves.pValue)}.`;
    },
    why: 'Podział w połowie był wybrany na ślepo. Test dwóch grup odpowiada „czy”, ale nie „kiedy” — a poprawka mogła wejść każdego dnia drugiej połowy.',
    formulas: (c) => [meanFormula(c), halvesFormula(c)],
    emphasize: () => ['dzien', 'srednia', 'polowa'],
  },
  {
    id: 'suma',
    stage: 'miara',
    title: 'Suma skumulowana',
    what: (c) => {
      const k = nb(c);
      const xs = c.data.x;
      return `Dzień po dniu dodajemy odchylenie od średniej: suma po tym dniu = suma po poprzednim dniu + (wartość dnia − średnia). Dzień 1: 0 + (${fmtNum(xs[0], 1)} − ${fmtNum(k.mean, DIGITS_MEAN)}) = ${fs(k.path[0])}; dzień 2: ${fs(k.path[0])} + (${fmtNum(xs[1], 1)} − ${fmtNum(k.mean, DIGITS_MEAN)}) = ${fs(k.path[1])}. To [[suma skumulowana]] (cumulative sum, CUSUM). Linia rośnie, dopóki dni są wolniejsze od średniej (słupki niebieskie), i spada, gdy są szybsze (pomarańczowe). Po ostatnim dniu zawsze wraca do zera.`;
    },
    why: 'Pojedyncze dni skaczą o pół milisekundy w obie strony, a suma zbiera drobne przewagi w wyraźny kształt — „daszek”.',
    formulas: sumFormulas,
    animate: {
      duration: 3,
      lead: 'Linia sumy rośnie dzień po dniu; słupki pod nią to odchylenia pojedynczych dni od średniej.',
      frame: (_prev, next, t) => keyImage(next, { upTo: Math.floor(t * (next.data.x.length - 1)) }),
    },
    emphasize: () => ['suma', 'odchylenie'],
  },
  {
    id: 'wierzcholek',
    stage: 'miara',
    title: 'Wierzchołek = miejsce zmiany',
    predict: predictPeak,
    what: (c) => {
      const k = nb(c);
      return `Najwyższy punkt linii: ${fmtFixed(k.peak, 3)} ms po dniu ${fmtInt(k.peakDay)}. Od dnia ${fmtInt(k.peakDay + 1)} przeważają dni szybsze od średniej, więc suma spada. Miejsce wierzchołka to kandydat na [[punkt zmiany]] (change point) — kreska na obu wykresach.`;
    },
    why: 'Ale jakiś wierzchołek ma każda linia: suma zaczyna i kończy się przy zerze. Trzeba sprawdzić, czy ten jest wyższy, niż dałby przypadek.',
    formulas: (c) => [peakFormula(c)],
    emphasize: () => ['zmiana'],
  },
  {
    id: 'tasowanie',
    stage: 'symulacja',
    title: 'Świat bez zmiany: tasujemy kolejność dni',
    what: (c) => {
      const k = nb(c);
      const s = c.sim;
      const sim = !s
        ? ''
        : s.extreme === 0
          ? ` Żadne z ${fmtInt(s.values.length)} tasowań nie dało miary co najmniej ${fmtFixed(k.stat, DIGITS_STAT)}, więc p ≈ (0 + 1) / (${fmtInt(s.values.length)} + 1) = ${fmtPv(s.pValue)}.`
          : ` Miara co najmniej ${fmtFixed(k.stat, DIGITS_STAT)} wyszła w ${fmtCount(s.extreme, 'tasowaniu', 'tasowaniach', 'tasowaniach')} z ${fmtInt(s.values.length)}, więc p ≈ ${fmtPv(s.pValue)}.`;
      return `Te same ${fmtInt(k.n)} wartości układamy w losowej kolejności ([[tasowanie]]) ${fmtInt(RESAMPLES)} razy. Na środkowym wykresie ${fmtInt(BUNDLE)} takich ścieżek: niskie zygzaki z wierzchołkiem w przypadkowym dniu. Żeby wynik nie zależał od rozrzutu i długości szeregu, wierzchołek dzielimy: miara = wierzchołek / (odchylenie × pierwiastek z liczby dni) = ${fmtFixed(k.peak, 3)} / (${fmtFixed(k.sd, DIGITS_SD)} × ${fmtFixed(Math.sqrt(k.n), 3)}) = ${fmtFixed(k.stat, DIGITS_STAT)}. To [[test CUSUM]] (CUSUM test).${sim}`;
    },
    why: 'Tasowanie zakłada, że w świecie bez zmiany kolejność dni nie ma znaczenia ([[wymienialność]]; lekcja 7.1). To test wsteczny: ocenia cały zebrany szereg. Alarmowa [[karta CUSUM]] na żywo to osobne narzędzie (zob. 10.6).',
    formulas: (c) => [statFormula(c), ...simFormula(c)],
    apply: (c) => ({ paths: bundlePaths(c.data.x, c.env.rng(STREAM_PATHS)), dates: null }),
    emphasize: () => ['tasowania', 'symulacja', 'wynik'],
  },
  {
    id: 'cusum',
    stage: 'swiat',
    title: 'Skrót: rozkład graniczny',
    what: (c) => {
      const k = nb(c);
      const s = c.sim;
      return `Dla długich szeregów bez zmiany miara CUSUM ma znany rozkład — rozkład Kołmogorowa (Kolmogorov distribution), krzywa w dolnym pasie. Pole za wynikiem ${fmtFixed(k.stat, DIGITS_STAT)} to [[wartość p]] = ${fmtPv(k.pKolm)}.${s ? ` Tasowania dały ${fmtPv(s.pValue)} — ten sam wniosek.` : ''}`;
    },
    why: 'Wzór nie potrzebuje tasowań, ale opisuje bardzo długie szeregi. Przy kilkudziesięciu dniach daje p raczej za duże niż za małe — jest ostrożny.',
    formulas: (c) => [formula(term('wartość p (rozkład Kołmogorowa)', nb(c).pKolm, 5, 'p'), [term('pole pod krzywą za miarą', nb(c).pKolm, 5, 'ogon')])],
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'pettitt',
    stage: 'swiat',
    title: 'Pettitt: to samo na rangach',
    what: (c) => {
      const { k, expo, p } = pettittNums(c);
      const s = k.split;
      return `Dla każdego możliwego dnia podziału porównujemy wszystkie pary (dzień przed, dzień po): U = pary „przed wolniejszy” − pary „przed szybszy”. To [[test Manna–Whitneya]] (zob. 8.B5) powtórzony dla każdego podziału. Największe |U| to K = ${fmtInt(s.slower)} − ${fmtInt(s.faster)} = ${fmtInt(k.K)} po dniu ${fmtInt(k.pettDay)} (${fmtCount(s.total, 'para', 'pary', 'par')}, ${fmtCount(s.ties, 'remis', 'remisy', 'remisów')}). To [[test Pettitta]] (Pettitt test). Wartość p ≈ 2 × e do potęgi (−6 × K² / (liczba dni³ + liczba dni²)) = 2 × e do potęgi (−${fmtFixed(expo, 3)}) = ${fmtPv(p)}; e ≈ 2,718 to stała (liczba Eulera).`;
    },
    why: 'Para mówi tylko, który dzień był wolniejszy, więc jeden dzień z awarią nie przekręci wyniku. Wzór na p jest przybliżony i ostrożny.',
    formulas: pettittFormulas,
    emphasize: () => ['u', 'zmiana'],
  },
  {
    id: 'data',
    stage: 'efekt',
    title: 'Jak pewna jest data?',
    predict: predictRange,
    what: (c) => {
      const k = nb(c);
      const d = dates(c);
      const tail = d
        ? ` W tym losowaniu środkowe ${fmtPct(DATE_LEVEL)} wskazań mieści się w dniach ${fmtInt(d.lo)}–${fmtInt(d.hi)}${fmtPct(d.share) === fmtPct(DATE_LEVEL) ? '' : ` (dni są całe, więc w tym zakresie wypada aż ${fmtPct(d.share)} wskazań)`}; dokładnie dzień ${fmtInt(k.peakDay)} w ${fmtPct(d.exact)} światów, najwyżej ${fmtCount(NEAR_DAYS, 'dzień', 'dni', 'dni')} od niego w ${fmtPct(d.near2)}.`
        : '';
      return `Budujemy ${fmtInt(DATE_WORLDS)} światów z tą samą zmianą (${fmtFixed(k.split.diff, DIGITS_GROUP)} ms po dniu ${fmtInt(k.peakDay)}) i tym samym szumem dnia (${fmtNum(WORLD_NOISE, 1)} ms) i w każdym pytamy test Pettitta o dzień.${tail}`;
    },
    why: 'Data z testu to oszacowanie z niepewnością: przy zmianie mniejszej niż dwa rozrzuty dnia mylimy się o kilka dni. Dlatego podajemy zakres, nie sam dzień.',
    formulas: (c) => {
      const d = dates(c);
      const w = c.extra?.dates;
      if (!d || !w) return [];
      const inside = w.counts.slice(d.lo - 1, d.hi).reduce((a, b) => a + b, 0);
      return [formula(term(`odsetek wskazań w dniach ${fmtInt(d.lo)}–${fmtInt(d.hi)}`, inside / w.worlds, 3, 'daty'), [term('światy ze wskazaniem w zakresie', inside, 0), '/', term('wszystkie światy', w.worlds, 0)], `Co najmniej ${fmtPct(DATE_LEVEL)}: zakres liczony od ${fmtPct((1 - DATE_LEVEL) / 2)} do ${fmtPct((1 + DATE_LEVEL) / 2)} wskazań (percentyle), a dni są całe.`)];
    },
    apply: (c) => ({ paths: c.extra?.paths ?? null, dates: dateWorlds(c.env, nb(c).split.diff) }),
    emphasize: () => ['daty'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Wielkość zmiany i odpowiedź',
    what: (c) => {
      const k = nb(c);
      const s = k.split;
      const d = dates(c);
      const sim = c.sim ? `p z tasowań ≈ ${fmtPv(c.sim.pValue)}, ze wzoru ${fmtPv(k.pKolm)}` : `p ze wzoru ${fmtPv(k.pKolm)}`;
      return `Wielkość zmiany = średnia po − średnia przed = ${fmtFixed(s.after, DIGITS_GROUP)} − ${fmtFixed(s.before, DIGITS_GROUP)} = ${fmtFixed(s.diff, DIGITS_GROUP)} ms. W ${fmtPct(s.slowerHalf / s.total)} par (dzień przed, dzień po) dzień przed był wolniejszy (${fmtNum(s.slowerHalf, 1)} / ${fmtInt(s.total)}). Odpowiedź: poziom się zmienił (CUSUM: ${sim}; Pettitt: p = ${fmtPv(pettittNums(c).p)}), najpewniej po dniu ${fmtInt(k.peakDay)}${d ? ` (zakres ok. ${fmtInt(d.lo)}–${fmtInt(d.hi)})` : ''}, o ok. ${fmtFixed(Math.abs(s.diff), 1)} ms w dół.`;
    },
    why: 'Test mówi „czy i kiedy był jeden skok”. Czy przyczyną był hotfix — sprawdzamy w logach wdrożeń z tego okna dni (zob. 11.14).',
    formulas: effectFormulas,
    emphasize: () => ['przed', 'po', 'zmiana'],
  },
];

const card = buildTestCard<Data, Extra>({
  id: '8.G6',
  title: 'Cichy hotfix — czy i kiedy klatka przyspieszyła?',
  cardName: 'CUSUM i Pettitt',
  level: 'rdzeń',
  requires: ['8.G2'],
  defaultSeed: DEFAULT_SEED,
  question: (c) =>
    `Przez ${fmtCount(c.data.x.length, 'dzień', 'dni', 'dni')} zapisywano średni dzienny czas klatki w Arenie. Zespół serwera przyznał, że „gdzieś w drugiej połowie” wgrał cichą poprawkę, ale nie pamięta dnia. **Czy poziom się zmienił — a jeśli tak, którego dnia i o ile?**`,
  data: () => lessonData(),
  test: cusum,
  card: {
    pytanie: 'czy i kiedy skok?',
    dane: (c) => `${fmtInt(c.data.x.length)} dni, Arena`,
    miara: { value: (c) => `miara = ${fmtFixed(c.result.statistic, DIGITS_STAT)}`, at: 'tasowanie' },
    p: (c) => `p = ${fmtPv(c.result.pValue)}`,
    symulacja: (c) => (c.sim ? `p ≈ ${fmtPv(c.sim.pValue)}` : '…'),
    efekt: { value: (c) => `${fmtSigned(nb(c).split.diff, DIGITS_GROUP)} ms po dniu ${fmtInt(nb(c).peakDay)}`, at: 'odpowiedz' },
  },
  nullDist: kolmogorovNull,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie kolejności dni',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => shuffleDraw(d.x)),
    axis: 'null',
    tails: 'greater',
    lead: 'Tasujemy kolejność dni i liczymy miarę od nowa — histogram rośnie w dolnym pasie.',
  },
  assumptions: [
    { short: 'jedna zmiana poziomu', text: '**jedna** zmiana poziomu — przy dwóch (awaria i powrót) testy się gubią (pułapka 2; wiele zmian: lekcja 10.7);' },
    { short: 'dni niezależne', text: 'dni niezależne — przy [[autokorelacja|autokorelacji]] tasowanie dni daje za dużo alarmów (zob. 8.G2; tasuj bloki dni);' },
    { short: 'skok, nie trend', text: 'skok, nie trend — powolny spadek też daje daszek (zadanie 3; [[trend monotoniczny]] — zob. 8.G4);' },
    { short: 'data nieznana z góry', text: 'data nie jest znana z góry — gdy jest, to nie ten test (porównanie przed/po: lekcje 11.7 i 8.G7).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('suma') ? 'Górny wykres — dni; środkowy — suma skumulowana na tej samej osi dni.' : 'Kropki — dni; przerywana linia — średnia całego okresu.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/**
 * Obejście szablonu (życzenie: nullScene.ts, simulation.ts): podpisy sceny „p = < 0,001” i „p ≈ < 0,001” → „p < 0,001”.
 * Po poprawce szablonu wyrażenie niczego już nie znajdzie, więc obejście jest nieszkodliwe.
 */
export function fixPLabels(sc: SceneSpec): SceneSpec {
  return { ...sc, actors: sc.actors.map((a) => (a.kind === 'labels' ? { ...a, items: a.items.map((l) => ({ ...l, text: l.text.replace(/p [=≈] </g, 'p <') })) } : a)) };
}

const lesson: typeof card = {
  ...card,
  view: (s, env) => fixPLabels(card.view(s, env)),
  steps: card.steps.map((st) => {
    const anim = st.animate;
    return anim ? { ...st, animate: { ...anim, frame: (prev, next, t, env) => fixPLabels(anim.frame(prev, next, t, env)) } } : st;
  }),
};

export default lesson;
