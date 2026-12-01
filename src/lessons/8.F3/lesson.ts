/**
 * LEKCJA 8.F3 „Test permutacyjny zależności” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.F3.md. Ten plik: kroki karty, wiersze nakładki, predykcja w kroku 4; obraz — scene.ts.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, PredictTask } from '../../engine/types';
import { mean, pearson, percentile } from '../../stats/describe';
import { pearsonTest, spearmanTest } from '../../stats/htest';
import { ALPHA, LEVEL, N, RESAMPLES, TUNNEL_M, R_SHUFFLES, SEGMENTS, STREAM_PERM, STREAM_R, etaShuffle, etaTest, fOf, lessonData, nullMeanEta, permutation, rShuffles, sumsOf, type Data } from './model';
import { etaNull, keyImage, q95Marker, rHistogram } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { extraTasks, fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

export interface Extra {
  /** Krok 2: perm[i] = numer sesji, której czas klatki trafia do sesji i. */
  perm: number[];
  /** Krok 2: korelacje r z tasowań. */
  rs: Float64Array;
}
type C = CardCtx<Data, Extra>;

export const PREDICT_NULL = '8.F3-p-przypadek';
const DATA = lessonData();
export const PEARSON = pearsonTest(DATA.x, DATA.y);
export const SPEARMAN = spearmanTest(DATA.x, DATA.y);
const SEG_NAMES = ['wejście', 'drugi odcinek', 'środek', 'czwarty odcinek', 'wyjście'];
/** Odcinek środkowy Tunelu. */
const MID = Math.floor(SEGMENTS / 2);

const r3 = (v: number): string => fmtFixed(v, 3);
const ms2 = (v: number): string => fmtFixed(v, 2);

/** „3 × 10⁻⁷” — bardzo mała wartość p zapisana potęgą dziesięciu. */
export function sci(p: number): string {
  const e = Math.floor(Math.log10(p));
  let m = Math.round(p / 10 ** e);
  let ex = e;
  if (m >= 10) {
    m = 1;
    ex++;
  }
  const sup = String(ex).replace('-', '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]);
  return `${fmtInt(m)} × 10${sup}`;
}

export const GRAY = `r = ${r3(PEARSON.statistic)}, p = ${fmtFixed(PEARSON.pValue, 2)} · rho = ${r3(SPEARMAN.statistic)}, p = ${fmtFixed(SPEARMAN.pValue, 2)}`;

/** Liczby kroków z danych (sumy kwadratów) — dokładne, zaokrąglane dopiero w tekście. */
export function nums(d: Data) {
  const s = sumsOf(d.x, d.y);
  return { ...s, eta: s.between / s.total, sumY: d.y.reduce((a, b) => a + b, 0) };
}

interface SimStats {
  mean: number;
  q95: number;
  max: number;
  extreme: number;
  p: number;
  n: number;
}
const SIM_MEMO = new WeakMap<Float64Array, SimStats>();
/** Średnia, 95. percentyl i maksimum tasowań — liczone raz na symulację (klatki animacji ich nie przeliczają). */
const simStats = (c: { sim: { values: Float64Array; extreme: number; pValue: number } | null }): SimStats | null => {
  const sim = c.sim;
  if (!sim) return null;
  let st = SIM_MEMO.get(sim.values);
  if (!st) {
    let max = -Infinity;
    for (const v of sim.values) if (v > max) max = v;
    st = { mean: mean(sim.values), q95: percentile(sim.values, 100 * LEVEL), max, extreme: sim.extreme, p: sim.pValue, n: sim.values.length };
    SIM_MEMO.set(sim.values, st);
  }
  return st;
};

const shuffledY = (c: C): number[] | null => (c.extra ? c.extra.perm.map((j) => c.data.y[j]) : null);

// ───────────────────────────── scena autora ─────────────────────────────

function authorScene(c: C, move = 1): ActorSpec[] {
  const k = nums(c.data);
  const sh = shuffledY(c);
  const inShuffle = c.stepId === 'maszyna' && sh !== null;
  const ys = inShuffle && sh ? c.data.y.map((v, i) => v + (sh[i] - v) * ease(move)) : c.data.y;
  const measure = inShuffle && sh
    ? { text: `tasowanie: r = ${r3(pearson(c.data.x, sh))}`, color: 'blue' as const }
    : c.reached('miara') ? { text: `eta kwadrat = ${r3(k.eta)}`, color: 'accent' as const } : null;
  const actors = keyImage({
    x: c.data.x, y: ys, yTrue: c.data.y, ghost: inShuffle ? 0.3 * move : 0, shuffled: inShuffle && move >= 1,
    gray: GRAY, measure, parts: c.reached('miara') && !inShuffle ? 1 : 0,
  });
  const showR = c.extra !== null && !c.reached('przypadek');
  actors.push(...rHistogram(c.extra?.rs ?? null, PEARSON.statistic, showR ? 1 : 0));
  const st = simStats(c);
  actors.push(...q95Marker(c.result, st?.q95 ?? 0, st && c.reached('wartosc-p') ? 1 : 0));
  return actors;
}

// ───────────────────────────── predykcja w kroku 4 ─────────────────────────────

const NULL_MEAN = nullMeanEta(SEGMENTS, N);

/** Werdykt: 0 („bez związku nic nie tłumaczy”) zawsze daleko; trafione ±0,03 od (k − 1) / (n − 1). */
export function nullVerdict(a: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(a) <= 0.03) return 'daleko';
  const d = Math.abs(a - truth);
  return d <= 0.03 ? 'trafione' : d <= 0.08 ? 'blisko' : 'daleko';
}

const predictNull: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NULL,
  title: 'Co daje sam przypadek?',
  prompt: `Pozycja w Tunelu nie ma żadnego znaczenia: czasy klatki trafiają do sesji losowo. **Ile średnio wyniesie eta kwadrat po ${fmtInt(SEGMENTS)} odcinkach przy ${fmtInt(N)} sesjach?** Wpisz liczbę od 0 do 1.`,
  input: { type: 'number', min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    `Każdy odcinek ma tylko ${fmtInt(N / SEGMENTS)} sesji. Czy średnie z tak małych grup wyjdą idealnie równe?`,
    'Eta kwadrat nie może być ujemna, więc przypadkowe różnice średnich zawsze ją podnoszą ponad zero.',
    `Średnio eta kwadrat bez związku = (odcinki − 1) / (sesje − 1) = (${fmtInt(SEGMENTS)} − 1) / (${fmtInt(N)} − 1) = ${fmtInt(SEGMENTS - 1)} / ${fmtInt(N - 1)} = ${r3(NULL_MEAN)}.`,
  ],
  explanation: 'Średnie z małych grup zawsze trochę się różnią, a eta kwadrat liczy kwadraty tych różnic — dlatego bez związku nie jest zerem.',
  reveal: (answer, state) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const st = simStats(state as C);
    const verdict = nullVerdict(a, NULL_MEAN);
    const sim = st ? ` (w tym przebiegu średnia z ${fmtInt(st.n)} tasowań: ${r3(st.mean)})` : '';
    const comment = Math.abs(a) <= 0.03
      ? `Zero to typowa pomyłka: „bez związku nic nie tłumaczy”. Ale średnie z ${fmtInt(N / SEGMENTS)} sesji zawsze trochę się różnią, a kwadraty różnic są dodatnie.`
      : verdict === 'trafione' ? 'Dobre wyczucie: sam przypadek daje mniej więcej jedną szóstą.' : 'Bez związku eta kwadrat skacze wokół (odcinki − 1) / (sesje − 1), nie wokół zera.';
    return { truthText: `${r3(NULL_MEAN)}${sim}`, verdict, comment };
  },
  samples: { correct: 0.17, wrong: 0 },
};

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (c: C): LiveFormula => {
  const k = nums(c.data);
  return formula(term('średnia ogólna (ms)', k.grand, 3, 'srednie'), [term('suma czasów klatki', k.sumY, 1), '/', term('liczba sesji', k.n, 0)]);
};

function etaFormulas(c: C): LiveFormula[] {
  const k = nums(c.data);
  const expr: Array<string | ReturnType<typeof term>> = [term('sesje w odcinku', k.counts[0], 0), '× ['];
  k.means.forEach((m, g) => {
    expr.push(g === 0 ? '(' : ')² + (', term(`średnia: ${SEG_NAMES[g]}`, m, 2, 'srednie'), '−', term('średnia ogólna', k.grand, 3, 'srednie'));
  });
  expr.push(')² ]');
  return [
    meanFormula(c),
    formula(term('suma kwadratów między odcinkami', k.between, 2, 'miedzy'), expr),
    formula(term('suma kwadratów całkowita', k.total, 2), [`suma po ${fmtInt(k.n)} sesjach: (czas klatki −`, term('średnia ogólna', k.grand, 3, 'srednie'), ')²']),
    formula(term('eta kwadrat', Number(k.between.toFixed(2)) / Number(k.total.toFixed(2)), 3, 'miara'), [term('suma kwadratów między odcinkami', k.between, 2, 'miedzy'), '/', term('suma kwadratów całkowita', k.total, 2)]),
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c.data);
      return `Każda kulka to jedna sesja QA: bot stał w jednym miejscu Tunelu i mierzył średni czas klatki. Pozycje co ${fmtInt(c.data.x[1] - c.data.x[0])} m, od ${fmtInt(c.data.x[0])} do ${fmtInt(c.data.x[c.data.x.length - 1])} m. Średnia ogólna = ${fmtNum(k.sumY, 1)} / ${fmtInt(k.n)} = ${r3(k.grand)} ms. Szare odczyty nad wykresem: [[korelacja]] (correlation) r = ${r3(PEARSON.statistic)}, p = ${fmtFixed(PEARSON.pValue, 2)}; korelacja Spearmana (na rangach) rho = ${r3(SPEARMAN.statistic)}, p = ${fmtFixed(SPEARMAN.pValue, 2)}. Obie mówią: nic tu nie ma.`;
    },
    why: 'Obie korelacje pytają „czy czas klatki rośnie albo maleje wzdłuż Tunelu”, a tu rośnie i maleje naraz. Wynik zero jest prawdziwy — tylko pytanie jest złe. Szukamy miary, która zada właściwe.',
    formulas: (c) => [meanFormula(c)],
    emphasize: () => ['korelacje', 'sesja'],
  },
  {
    id: 'maszyna',
    stage: 'swiat',
    title: 'Maszyna tasowania działa dla każdej miary',
    what: (c) => {
      const sh = shuffledY(c);
      const rs = c.extra?.rs;
      if (!sh || !rs) return 'Tasowanie jeszcze nie ruszyło.';
      const lo = percentile(rs, (100 * (1 - LEVEL)) / 2);
      const hi = percentile(rs, (100 * (1 + LEVEL)) / 2);
      let far = 0;
      for (const v of rs) if (Math.abs(v) >= Math.abs(PEARSON.statistic) - 1e-12) far++;
      return `Sceptyk mówi: „pozycja nie ma znaczenia” ([[hipoteza zerowa]]). Taki świat budujemy jak przy korelacji Pearsona (zob. 8.F1): [[tasowanie]] (shuffling) kolumny czasów klatki — wartości odrywają się od pozycji, a Tunel zostaje na miejscu. Garb znika: w tym tasowaniu r = ${r3(pearson(c.data.x, sh))}. Powtarzamy to ${fmtInt(rs.length)} razy: środkowe ${fmtPct(LEVEL)} korelacji z tasowań leży od ${fmtFixed(lo, 2)} do ${fmtFixed(hi, 2)}, a nasze ${r3(PEARSON.statistic)} stoi w samym środku — co najmniej tak daleko od zera było ${fmtInt(far)} z ${fmtCount(rs.length, 'tasowania', 'tasowań', 'tasowań')}.`;
    },
    why: 'Tasowanie tworzy świat „pozycja nie ma znaczenia” niezależnie od tego, jaką miarę potem policzymy. Maszyna jest dobra; to miara r nie widzi garbu. Zmieniać trzeba miarę, nie maszynę.',
    formulas: (c) => {
      const rs = c.extra?.rs;
      if (!rs) return [];
      let far = 0;
      for (const v of rs) if (Math.abs(v) >= Math.abs(PEARSON.statistic) - 1e-12) far++;
      return [formula(term('wartość p dla r z tasowań', (far + 1) / (rs.length + 1), 3, 'korelacje'), [term('(tasowania co najmniej tak dalekie od zera + 1)', far + 1, 0), '/', term('(tasowania + 1)', rs.length + 1, 0)])];
    },
    apply: (c) => ({ perm: permutation(c.data.y.length, c.env.rng(STREAM_PERM)), rs: rShuffles(c.data, c.env.rng(STREAM_R), R_SHUFFLES) }),
    animate: {
      duration: 3,
      lead: 'Czasy klatki odrywają się od swoich pozycji i trafiają do losowych innych sesji. Tunel i pozycje zostają w miejscu.',
      frame: (_prev, next, t) => authorScene(next, phase(t, 0.1, 0.9)),
    },
    emphasize: () => ['sesja', 'korelacje', 'tasowania-r'],
    caption: 'Kulki stoją w swoich pozycjach, ale z cudzymi czasami klatki; przygaszone kulki to prawdziwe pomiary. Na dole — r z tasowań.',
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara dopasowana do pytania — ustalona przed patrzeniem',
    what: (c) => {
      const k = nums(c.data);
      const eta = Number(k.between.toFixed(2)) / Number(k.total.toFixed(2));
      return `Pytanie QA brzmi: „czy w różnych częściach Tunelu klatka trwa różnie?”. Dzielimy więc Tunel na ${fmtInt(SEGMENTS)} równych odcinków po ${fmtInt(TUNNEL_M / SEGMENTS)} m — podział ustalony z góry, nie po obejrzeniu garbu. Średnie odcinków: ${k.means.map((m) => ms2(m)).join('; ')} ms. Liczymy, jaką część rozrzutu tłumaczą różnice między odcinkami: [[eta kwadrat]] = [[suma kwadratów]] między odcinkami / suma kwadratów całkowita = ${ms2(k.between)} / ${ms2(k.total)} = ${r3(eta)}. Eta kwadrat to jedna z wielu możliwych miar: [[miara związku]] (measure of association) to każda liczba, która mówi, jak mocno jedna kolumna idzie w parze z drugą — korelacja jest tylko jedną z nich.`;
    },
    why: 'Miara musi odpowiadać na pytanie, które zadajemy, i musi być wybrana, zanim zobaczymy dane (zob. 7.9) — inaczej wybierzemy tę, która akurat „wyszła”. Pomarańczowe pionowe kreski to część „między odcinkami Tunelu”, niebieskie to część „wewnątrz odcinków” (zob. 8.D1).',
    formulas: etaFormulas,
    emphasize: () => ['miara', 'srednie', 'miedzy'],
    caption: 'Kreski — średnie odcinków; przerywana — średnia ogólna; pomarańczowe — od średniej odcinka do ogólnej; niebieskie — od kulki do średniej odcinka.',
  },
  {
    id: 'przypadek',
    stage: 'symulacja',
    title: 'Co daje sam przypadek?',
    predict: predictNull,
    what: (c) => {
      const st = simStats(c);
      if (!st) return 'Symulacja jeszcze nie ruszyła.';
      return `Tasujemy czasy klatki ${fmtInt(st.n)} razy i za każdym razem liczymy eta kwadrat po tych samych ${fmtInt(SEGMENTS)} odcinkach. Histogram na dole to świat bez związku. W tym przebiegu eta kwadrat z tasowań wynosi średnio ${r3(st.mean)}; wzór: (odcinki − 1) / (sesje − 1) = ${fmtInt(SEGMENTS - 1)} / ${fmtInt(N - 1)} = ${r3(NULL_MEAN)}. Krzywa to ten sam świat policzony wzorem F (zob. 8.D1) — histogram kładzie się na niej.`;
    },
    why: `Średnie odcinków z ${fmtInt(N / SEGMENTS)} sesji zawsze trochę się różnią, więc miary bez znaku (eta kwadrat, |r|) nigdy nie są zerem w świecie bez związku. Dlatego bez tasowań nie wiadomo, co jest „dużo”.`,
    formulas: (c) => {
      const st = simStats(c);
      if (!st) return [];
      return [formula(term('średnia eta kwadrat bez związku (wzór)', NULL_MEAN, 3, 'symulacja'), ['(', term('odcinki', SEGMENTS, 0), '− 1) / (', term('sesje', N, 0), '− 1)'], `W tym przebiegu: ${r3(st.mean)}.`)];
    },
    emphasize: () => ['symulacja'],
    caption: `Histogram eta kwadrat z tasowań; krzywa — wzór F (zob. 8.D1); pomarańczowa kreska — nasze ${r3(nums(DATA).eta)}.`,
  },
  {
    id: 'wartosc-p',
    stage: 'swiat',
    title: 'Wartość p',
    what: (c) => {
      const st = simStats(c);
      if (!st) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c.data);
      const where = st.extreme === 0
        ? `${r3(k.eta)} leży poza całym histogramem: największa eta kwadrat z ${fmtCount(st.n, 'tasowania', 'tasowań', 'tasowań')} to ${r3(st.max)}, więc co najmniej tak skrajnych było 0 z ${fmtInt(st.n)}.`
        : `co najmniej tak skrajnych jak ${r3(k.eta)} było ${fmtInt(st.extreme)} z ${fmtInt(st.n)} (największa: ${r3(st.max)}).`;
      return `${fmtPct(LEVEL)} tasowań dało eta kwadrat poniżej ${r3(st.q95)}; ${where} To [[test permutacyjny zależności]] (permutation test of association): [[wartość p]] = (tasowania co najmniej tak skrajne + 1) / (tasowania + 1) = (${fmtInt(st.extreme)} + 1) / (${fmtInt(st.n)} + 1) ≈ ${fmtFixed(st.p, 4)}. Kontrola wzorem: analiza wariancji (zob. 8.D1) daje F = ${fmtFixed(fOf(c.result), 1)}, p = ${sci(c.result.pValue)} — zgodnie.`;
    },
    why: 'Jedna maszyna daje wartość p dla korelacji, rang, eta kwadrat, różnicy median — byle miara była ustalona z góry. Liczymy „+ 1”, bo prawdziwe dane też są jednym z możliwych ułożeń, więc p nigdy nie wychodzi zero.',
    formulas: (c) => {
      const st = simStats(c);
      if (!st) return [];
      return [formula(term('wartość p z tasowań', st.p, 4, 'p'), [term('(skrajne tasowania + 1)', st.extreme + 1, 0), '/', term('(wszystkie tasowania + 1)', st.n + 1, 0)])];
    },
    emphasize: () => ['p', 'wynik', 'percentyl'],
    caption: `Niebieska przerywana kreska — ${fmtPct(LEVEL)} tasowań leży na lewo od niej; pomarańczowa — wynik z danych.`,
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenie: wiersze wymienialne',
    what: 'Tasowanie zakłada, że gdyby pozycja nie miała znaczenia, każda wartość czasu klatki mogła trafić do każdej sesji — to [[wymienialność]] (exchangeability), znana z lekcji o tasowaniu (zob. 7.1). Łamią ją: kilka sesji tego samego gracza albo bota (zadanie 3), kolejne minuty jednego szeregu (zob. 8.G2), sesje z różnych buildów pomieszane z pozycją. Tu każda sesja to osobne uruchomienie, ta sama wersja gry, a kolejność pozycji była losowa — założenie stoi.',
    why: 'Tasowanie nie ma innych założeń: nie potrzebuje dzwonu ani równych rozrzutów. Dlatego to jedno trzeba sprawdzić porządnie.',
    emphasize: () => ['sesja'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c.data);
      const hi = k.means[MID];
      const lo = k.means[0];
      return `Eta kwadrat ${fmtFixed(k.eta, 2)}: różnice między odcinkami tłumaczą ok. ${fmtPct(k.eta)} rozrzutu czasu klatki. W milisekundach: środek ${ms2(hi)} ms, wejście ${ms2(lo)} ms, czyli ${ms2(hi)} − ${ms2(lo)} = ${ms2(hi - lo)} ms różnicy.`;
    },
    why: '[[wielkość efektu|Wielkość efektu]] w jednostkach danych mówi zespołowi, czy jest o co walczyć: kilka milisekund na klatkę w środku Tunelu to wyraźna różnica.',
    formulas: (c) => {
      const k = nums(c.data);
      return [formula(term('różnica: środek − wejście (ms)', k.means[MID] - k.means[0], 2, 'miedzy'), [term('średnia: środek', k.means[MID], 2, 'srednie'), '−', term('średnia: wejście', k.means[0], 2, 'srednie')])];
    },
    emphasize: () => ['srednie', 'miedzy'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const st = simStats(c);
      const k = nums(c.data);
      return `Czas klatki wyraźnie zależy od pozycji w Tunelu (eta kwadrat ${fmtFixed(k.eta, 2)}, p ≈ ${st ? fmtFixed(st.p, 4) : '…'} z tasowania), tylko nie „liniowo”: najwolniej jest w środku, o ok. ${fmtFixed(k.means[MID] - k.means[0], 1)} ms wolniej niż przy wejściu. Korelacja r = ${r3(PEARSON.statistic)} mówiła prawdę o prostej, a nie o związku.`;
    },
    formulas: (c) => {
      const st = simStats(c);
      return st ? [formula(term('wartość p z tasowań', st.p, 4, 'p'), [term('(skrajne tasowania + 1)', st.extreme + 1, 0), '/', term('(wszystkie tasowania + 1)', st.n + 1, 0)])] : [];
    },
    why: `Raport podaje miarę ustaloną z góry, wartość p z tasowania i wielkość różnicy w milisekundach. Samo „p < ${fmtNum(ALPHA)}” bez miary i kształtu nie powiedziałoby, gdzie szukać problemu.`,
    emphasize: () => ['miara', 'srednie'],
  },
];

export default buildTestCard<Data, Extra>({
  id: '8.F3',
  title: 'Korelacja zero, a w środku Tunelu klatka zwalnia — jak to sprawdzić?',
  cardName: 'permutacyjny zależności',
  level: 'rdzeń',
  requires: ['8.F1'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c.data);
    return `Zespół QA zrobił ${fmtInt(k.n)} sesji testowych w Tunelu: bot stał w jednym miejscu, co ${fmtInt(c.data.x[1] - c.data.x[0])} m, i mierzył średni czas klatki. Korelacja pozycji z czasem klatki: r = **${r3(PEARSON.statistic)}** (p = ${fmtFixed(PEARSON.pValue, 2)}), korelacja Spearmana ${r3(SPEARMAN.statistic)} (p = ${fmtFixed(SPEARMAN.pValue, 2)}). A na wykresie widać garb: w środku Tunelu klatka trwa ok. ${fmtInt(Math.round(Math.max(...k.means)))} ms, przy wejściu i wyjściu ok. ${fmtInt(Math.round(Math.min(...k.means)))} ms. Czy czas klatki zależy od pozycji w Tunelu — i jak to sprawdzić, skoro korelacje nic nie widzą?`;
  },
  data: () => lessonData(),
  test: etaTest,
  card: {
    pytanie: 'zależy od pozycji?',
    dane: (c) => `${fmtInt(c.data.x.length)} sesji (m, ms)`,
    miara: (c) => `eta kwadrat ${r3(c.result.statistic)}`,
    swiat: { value: 'czasy potasowane', at: 'maszyna' },
    p: { value: (c) => (c.sim ? `p ≈ ${fmtFixed(c.sim.pValue, 4)}` : '…'), at: 'wartosc-p' },
    zalozenia: 'wiersze wymienialne',
    efekt: (c) => {
      const k = nums(c.data);
      return `${fmtFixed(k.eta, 2)}; ${fmtFixed(k.means[MID] - k.means[0], 1)} ms`;
    },
    symulacja: (c) => {
      const st = simStats(c);
      return st ? `średnio ${r3(st.mean)}` : '…';
    },
  },
  nullDist: etaNull,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie czasów klatki',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => etaShuffle(d)),
    axis: 'null',
    tails: 'greater',
    lead: 'Tasujemy czasy klatki i liczymy eta kwadrat od nowa — najpierw pojedyncze tasowania, potem całe porcje.',
  },
  assumptions: [
    { short: 'wiersze wymienialne', text: 'wiersze są **wymienialne** — jedna sesja to jeden niezależny punkt; bez związku każdy czas klatki mógł trafić do każdej sesji (nie kilka sesji jednego gracza, nie kolejne minuty jednego szeregu).' },
  ],
  steps,
  scene: (c) => authorScene(c),
  caption: (c) => (c.reached('miara') ? 'Górny pas — sesje i odcinki Tunelu; dolny — świat bez związku.' : 'Każda kulka to jedna sesja QA; pod wykresem — Tunel podzielony na odcinki.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
