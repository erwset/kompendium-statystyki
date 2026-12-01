/**
 * LEKCJA 8.G2 „Autokorelacja i test Ljunga–Boxa” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.G2.md. Ten plik: kroki karty, wiersze nakładki, predykcje; obraz — scene.ts.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtP, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, chi2Null, drawPerData, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import {
  ALPHA, H, LEVEL, MINUTES, MS_DOMAIN, N, RESAMPLES, Z95, acfList, bandOf, chi2Crit, effectiveN, lagProducts, lbTest, lessonData,
  meanOf, sdOf, shuffleQDraw, sumSquares, type Data,
} from './model';
import { CORR_DOMAIN, RECT, U, corrActors, pairsActors, seriesActors } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Reguły doboru h (założenie b): ok. liczba punktów / 5; dla danych godzinowych co najmniej doba. */
const H_PER = 5;
const HOURS = 24;

// ───────────── liczby kroków (stały szereg; liczone raz) ─────────────
const MEAN = meanOf(MINUTES);
const SS = sumSquares(MINUTES);
const SD = sdOf(MINUTES);
const ACF = acfList(MINUTES, H);
const R1 = ACF[0];
const BAND = bandOf(N);
const CRIT = chi2Crit(H);
const NEFF = effectiveN(N, R1);
const SE_NAIVE = SD / Math.sqrt(N);
const SE_ADJ = SD / Math.sqrt(NEFF);
const OUTSIDE = ACF.map((r, i) => (Math.abs(r) > BAND ? i + 1 : 0)).filter((k) => k > 0);
const INSIDE_MAX = ACF.reduce((best, r, i) => (Math.abs(r) <= BAND && (best < 0 || Math.abs(r) > Math.abs(ACF[best])) ? i : best), -1);
const TERMS = ACF.map((r, i) => (r * r) / (N - (i + 1)));
const TERM_SUM = TERMS.reduce((a, b) => a + b, 0);
/** Ile razy szerszy jest przedział z poprawką — z pokazanych zaokrągleń (0,46 i 0,225). */
const WIDER = Number((Z95 * SE_ADJ).toFixed(2)) / Number((Z95 * SE_NAIVE).toFixed(3));

const ms2 = (x: number): string => fmtFixed(x, 2);
/** „p < 0,001” albo „p ≈ 0,004” (fmtP sam dopisuje „<”). */
const simP = (p: number): string => (p < 0.001 ? `p ${fmtP(p)}` : `p ≈ ${fmtP(p)}`);
const lagOf = (c: C): number => {
  const k = Number(c.env.params.lag);
  return Number.isInteger(k) && k >= 1 && k <= H ? k : 1;
};

/** p w zapisie „7 · 10⁻⁷”. */
const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
export function fmtSci(p: number): string {
  const e = Math.floor(Math.log10(p));
  let m = Math.round(p / 10 ** e);
  let ee = e;
  if (m >= 10) {
    m = 1;
    ee += 1;
  }
  return `${fmtInt(m)} · 10${String(ee).split('').map((ch) => SUP[ch]).join('')}`;
}

// ───────────── wzory ─────────────
const marginTerm = (name: string, se: number, digits: number): FormulaTerm => term(name, Z95 * se, digits);

function naiveFormula(): LiveFormula {
  return formula(marginTerm('margines naiwny', SE_NAIVE, 3), [term(`kwantyl dzwonu dla ${fmtPct(1 - ALPHA)}`, Z95, 2), '×', term('odchylenie', SD, 3), '/', term('pierwiastek z liczby minut', Math.sqrt(N), 3)]);
}

function acfFormula(k: number): LiveFormula {
  const num = lagProducts(MINUTES, k);
  return formula(term(`autokorelacja(${k})`, num / SS, 3, 'pary'), [term(`suma iloczynów odchyleń minut odległych o ${fmtCount(k, 'minutę', 'minuty', 'minut')}`, num, 3), '/', term('suma kwadratów odchyleń', SS, 3)]);
}

function lbFormulas(c: C): LiveFormula[] {
  const first = formula(term('składnik dla opóźnienia 1', TERMS[0], 5), [term('autokorelacja(1)', R1, 4), '×', term('autokorelacja(1)', R1, 4), '/ (', term('liczba minut', N, 0), '− 1)']);
  const sum = formula(
    term('suma po k', TERM_SUM, 5),
    TERMS.flatMap((v, i) => [...(i > 0 ? ['+'] : []), term(`autokorelacja(${i + 1}) do kwadratu / (liczba minut − ${i + 1})`, v, 6)]),
  );
  const q = formula(term('Q', c.result.statistic, 2, 'wynik'), [term('liczba minut', N, 0), '×', term('(liczba minut + 2)', N + 2, 0), '×', term('suma po k', TERM_SUM, 5)]);
  return [first, sum, q];
}

function neffFormulas(): LiveFormula[] {
  return [
    formula(term('efektywna liczebność', NEFF, 1), [term('liczba minut', N, 0), '×', term('(1 − autokorelacja(1))', 1 - R1, 3), '/', term('(1 + autokorelacja(1))', 1 + R1, 3)]),
    formula(term('błąd standardowy z poprawką', SE_ADJ, 3), [term('odchylenie', SD, 3), '/', term('pierwiastek z efektywnej liczebności', Math.sqrt(NEFF), 3)]),
    formula(marginTerm('margines z poprawką', SE_ADJ, 2), [term(`kwantyl dzwonu dla ${fmtPct(1 - ALPHA)}`, Z95, 2), '×', term('błąd standardowy z poprawką', SE_ADJ, 3)]),
    formula(marginTerm('margines naiwny', SE_NAIVE, 3), [term(`kwantyl dzwonu dla ${fmtPct(1 - ALPHA)}`, Z95, 2), '×', term('błąd standardowy naiwny', SE_NAIVE, 3)]),
  ];
}

// ───────────── predykcje ─────────────
const SETS: Record<string, { text: string; lags: number[] }> = {
  k1: { text: 'tylko opóźnienie 1', lags: [1] },
  k12: { text: 'opóźnienia 1 i 2', lags: [1, 2] },
  k13: { text: 'opóźnienia od 1 do 3', lags: [1, 2, 3] },
  k16: { text: 'opóźnienia od 1 do 6', lags: [1, 2, 3, 4, 5, 6] },
  none: { text: 'żaden słupek', lags: [] },
};
const K16_INSIDE = SETS.k16.lags.filter((k) => !OUTSIDE.includes(k));
const K16_INSIDE_TEXT = K16_INSIDE.length === 0
  ? ''
  : ` Słupki od ${fmtInt(K16_INSIDE[0])} do ${fmtInt(K16_INSIDE[K16_INSIDE.length - 1])} są ${K16_INSIDE.every((k) => ACF[k - 1] > 0) ? 'dodatnie, lecz ' : ''}za krótkie.`;
const sameSet = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
export const CORRELOGRAM_ANSWER = Object.keys(SETS).find((id) => sameSet(SETS[id].lags, OUTSIDE)) ?? 'k12';

export const PREDICT_BARS = '8.G2-p-pas';
const predictBars: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BARS,
  title: 'Które słupki wyjdą poza pas?',
  prompt: `Za chwilę stawiamy słupki autokorelacji dla opóźnień od 1 do ${fmtInt(H)} i szary pas od −${fmtFixed(BAND, 3)} do ${fmtFixed(BAND, 3)}. **Które słupki wyjdą poza pas?**`,
  input: { type: 'choice', options: Object.entries(SETS).map(([id, s]) => ({ id, text: s.text })) },
  hints: [
    'Przypomnij sobie liczby z suwaka opóźnienia w poprzednim kroku.',
    `Poza pasem jest słupek dłuższy niż ${fmtFixed(BAND, 3)} w górę albo w dół.`,
    `Autokorelacje: ${ACF.map((r) => fmtFixed(r, 3)).join('; ')}. Porównaj każdą z ${fmtFixed(BAND, 3)}.`,
  ],
  explanation: `Poza pasem są ${fmtList(OUTSIDE.map((k) => fmtFixed(ACF[k - 1], 3)))} (opóźnienia ${fmtList(OUTSIDE.map((k) => fmtInt(k)))}). Pamięć gaśnie szybko.`,
  reveal: (answer) => {
    const id = String(answer);
    const truth = SETS[CORRELOGRAM_ANSWER].text;
    if (id === CORRELOGRAM_ANSWER) return { truthText: truth, verdict: 'trafione', comment: 'Tak: dwa pierwsze słupki wystają, dalej pamięć mieści się w pasie.' };
    if (id === 'k16') return { truthText: truth, verdict: 'daleko', comment: `Słupek ${fmtInt(INSIDE_MAX + 1)} (${fmtFixed(ACF[INSIDE_MAX], 3)}) jest blisko granicy, ale w środku pasu. ${K16_INSIDE_TEXT}` };
    if (id === 'k1') return { truthText: truth, verdict: 'daleko', comment: `Drugi słupek (${fmtFixed(ACF[1], 3)}) też wystaje: pamięć sięga dalej niż jedną minutę.` };
    if (id === 'k13') return { truthText: truth, verdict: 'blisko', comment: `Trzeci słupek (${fmtFixed(ACF[2], 3)}) jest tuż pod granicą ${fmtFixed(BAND, 3)}.` };
    return { truthText: truth, verdict: 'daleko', comment: 'Fale w szeregu to właśnie pamięć: pierwszy słupek wystaje wyraźnie.' };
  },
  samples: { correct: CORRELOGRAM_ANSWER, wrong: 'k16' },
};

export const PREDICT_NEFF = '8.G2-p-neff';
export function neffVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  if (a >= 50) return 'daleko'; // „trochę mniej niż 60” — nazwana pomyłka
  const d = Math.abs(a - NEFF);
  if (d <= 3) return 'trafione';
  return d <= 8 ? 'blisko' : 'daleko';
}
const predictNeff: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NEFF,
  title: `Ile warte jest ${fmtInt(N)} minut?`,
  prompt: `Autokorelacja przy opóźnieniu 1 wynosi ${fmtFixed(R1, 3)}. **Ile niezależnych pomiarów jest wartych tych ${fmtInt(N)} minut?**`,
  input: { type: 'number', min: 1, max: N, step: 1, format: (v) => fmtCount(v, 'pomiar', 'pomiary', 'pomiarów') },
  hints: [
    'Sąsiednie minuty częściowo powtarzają tę samą informację.',
    `Wzór dla szeregu: liczba × (1 − autokorelacja(1)) / (1 + autokorelacja(1)); tu (1 − ${fmtFixed(R1, 2)}) / (1 + ${fmtFixed(R1, 2)}).`,
    `${fmtInt(N)} × ${fmtFixed(1 - R1, 3)} / ${fmtFixed(1 + R1, 3)} = ${fmtFixed(N * Number((1 - R1).toFixed(3)) / Number((1 + R1).toFixed(3)), 1)}.`,
  ],
  explanation: '[[efektywna liczebność|Efektywna liczebność]] to liczba niezależnych pomiarów, która dałaby tę samą niepewność średniej.',
  reveal: (answer) => {
    const a = Number(answer);
    const verdict = neffVerdict(a);
    const comment = a >= 50
      ? `„Trochę mniej niż ${fmtInt(N)}” to typowa intuicja. Przy autokorelacji ${fmtFixed(R1, 2)} każda minuta w dużej części powtarza poprzednią.`
      : verdict === 'trafione' ? `Dobrze: z ${fmtInt(N)} minut zostaje ok. ${fmtInt(Math.round(NEFF))} niezależnych pomiarów.` : 'Licz wzorem: liczba × (1 − autokorelacja) / (1 + autokorelacja).';
    return { truthText: fmtFixed(NEFF, 1), verdict, comment };
  },
  samples: { correct: Math.round(NEFF), wrong: N - 5 },
};

// ───────────── obraz ─────────────
interface View {
  lag: number;
  copy: { offset: number; opacity: number; threads: number };
  pairs: boolean;
  acfNote: boolean;
  corr: boolean;
}

function keyImage(v: View): ActorSpec[] {
  const actors: ActorSpec[] = seriesActors({ id: 'szereg', xs: MINUTES, rect: RECT.series, domain: MS_DOMAIN, copy: { lag: v.lag, ...v.copy } });
  if (v.pairs) {
    const k = v.lag;
    const notes = [{ text: `${fmtCount(N - k, 'para', 'pary', 'par')} (t, t + ${fmtInt(k)})`, tag: 'pary' }];
    if (v.acfNote) notes.push({ text: `autokorelacja(${fmtInt(k)}) = ${fmtFixed(ACF[k - 1], 3)}`, tag: 'pary' });
    actors.push(...pairsActors({ id: 'pary', xs: MINUTES, lag: k, rect: RECT.pairs, domain: MS_DOMAIN, notes, notesX: RECT.pairs.x1 + 45 * U }));
  }
  if (v.corr) actors.push(...corrActors({ id: 'kor', acf: ACF, band: BAND, rect: RECT.corr, domain: CORR_DOMAIN }));
  return actors;
}

function viewOf(c: C): View {
  const shift = c.reached('przesuniecie') && !c.reached('korelogram');
  const lag = shift ? lagOf(c) : 1;
  return {
    lag,
    copy: { offset: shift ? lag : 0, opacity: shift ? 1 : 0, threads: shift ? 1 : 0 },
    pairs: c.reached('przesuniecie') && !c.reached('ljung'),
    acfNote: c.reached('autokorelacja'),
    corr: c.reached('korelogram'),
  };
}

// ───────────── kroki ─────────────
const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: `Na górze ${fmtInt(N)} kolejnych minut średniego czasu klatki w Arenie — to [[szereg czasowy]] (time series). Przerywana linia to średnia ${ms2(MEAN)} ms, odchylenie (dzielone przez (liczba minut − 1)) ${fmtFixed(SD, 3)} ms. Analityk liczy przedział tak jak dla niezależnych sesji: przedział = średnia ± ${fmtFixed(Z95, 2)} × odchylenie / pierwiastek z liczby minut = ${ms2(MEAN)} ± ${fmtFixed(Z95, 2)} × ${fmtFixed(SD, 3)} / pierwiastek z ${fmtInt(N)} = ${ms2(MEAN)} ± ${fmtFixed(Z95 * SE_NAIVE, 3)} ms.`,
    why: 'Ten wzór zakłada, że każda minuta wnosi nową informację. To właśnie sprawdzamy.',
    formulas: () => [naiveFormula()],
    emphasize: () => ['dane', 'srednia'],
  },
  {
    id: 'przesuniecie',
    stage: 'miara',
    title: 'Szereg przesunięty względem siebie',
    controls: ['lag'],
    what: (c) => {
      const k = lagOf(c);
      const r = ACF[k - 1];
      const shape = r > BAND ? 'wyraźnie pochylona wzdłuż przekątnej: po wysokiej minucie zwykle przychodzi wysoka, po niskiej niska' : r < -BAND ? 'pochylona w poprzek przekątnej: po wysokiej minucie zwykle przychodzi niska' : 'prawie bez pochylenia';
      return `Kopia szeregu przesuwa się o ${fmtCount(k, 'minutę', 'minuty', 'minut')} w prawo. Każda minuta dostaje partnera — minutę o ${fmtCount(k, 'minutę', 'minuty', 'minut')} późniejszą; pionowe nitki łączą pary. Na dole każda para to kropka: minuta t w poziomie, minuta t + ${fmtInt(k)} w pionie (${fmtCount(N - k, 'para', 'pary', 'par')}). Chmura jest ${shape}.`;
    },
    why: 'Gdyby minuty były niezależne, wiedza o tej minucie nic by nie mówiła o następnej — chmura byłaby okrągła.',
    animate: {
      duration: 2.5,
      lead: 'Kopia szeregu przesuwa się w prawo, potem nitki łączą pary minut.',
      frame: (_prev, next, t) => {
        const v = viewOf(next);
        const p = ease(phase(t, 0, 0.7));
        return keyImage({ ...v, acfNote: false, copy: { offset: v.lag * p, opacity: Math.min(1, t * 4), threads: phase(t, 0.7, 1) } });
      },
    },
    emphasize: () => ['kopia', 'pary'],
  },
  {
    id: 'autokorelacja',
    stage: 'miara',
    title: 'Autokorelacja jako liczba',
    controls: ['lag'],
    what: (c) => {
      const k = lagOf(c);
      const num1 = lagProducts(MINUTES, 1);
      const slider = k === 1
        ? `Suwak opóźnienia przesuwa kopię dalej: kolejne opóźnienia dają ${fmtList(ACF.slice(1, 4).map((r) => fmtFixed(r, 3)))}…`
        : `Przy opóźnieniu ${fmtInt(k)} z suwaka: ${fmtFixed(lagProducts(MINUTES, k), 3)} / ${fmtFixed(SS, 3)} = ${fmtFixed(ACF[k - 1], 3)}.`;
      return `Każdą minutę zamieniamy na odchylenie od średniej całego szeregu (${fmtFixed(MEAN, 3)} ms) i mnożymy przez odchylenie minuty następnej. [[autokorelacja|Autokorelacja]] (autocorrelation) przy [[opóźnienie|opóźnieniu]] (lag) 1 = suma (odchylenie minuty t × odchylenie minuty t + 1) / suma kwadratów odchyleń = ${fmtFixed(num1, 3)} / ${fmtFixed(SS, 3)} = ${fmtFixed(R1, 3)}. Opóźnienie mówi, o ile minut dzieli porównywane pomiary. To [[korelacja kolejnych wyników]] (zob. 4.19), liczona na czasie klatki. ${slider}`;
    },
    why: `Jedna liczba na każde opóźnienie mówi, jak długo szereg „pamięta”. Zwykła korelacja ${fmtCount(N - 1, 'pary', 'par', 'par')} (zob. 1.10) daje ${fmtFixed(pairCorrelation(1), 3)} — prawie to samo; autokorelacja bierze jedną średnią i jeden mianownik dla całego szeregu.`,
    formulas: (c) => (lagOf(c) === 1 ? [acfFormula(1)] : [acfFormula(1), acfFormula(lagOf(c))]),
    emphasize: () => ['pary'],
  },
  {
    id: 'korelogram',
    stage: 'miara',
    title: 'Korelogram i pas',
    predict: predictBars,
    what: `Liczymy autokorelacje dla opóźnień od 1 do ${fmtInt(H)} i stawiamy je obok siebie: to [[korelogram]] (correlogram, ACF plot). Szary pas sięga od −${fmtFixed(BAND, 3)} do ${fmtFixed(BAND, 3)}, bo ${fmtFixed(Z95, 2)} / pierwiastek z liczby minut = ${fmtFixed(Z95, 2)} / ${fmtFixed(Math.sqrt(N), 3)} = ${fmtFixed(BAND, 3)}. Poza pasem: ${OUTSIDE.length === 1 ? 'opóźnienie' : 'opóźnienia'} ${fmtList(OUTSIDE.map((k) => fmtInt(k)))} (${fmtList(OUTSIDE.map((k) => fmtFixed(ACF[k - 1], 3)))}). Słupek ${fmtInt(INSIDE_MAX + 1)} (${fmtFixed(ACF[INSIDE_MAX], 3)}) jest blisko granicy, ale w środku.`,
    why: `Tak szeroko rozrzucają się autokorelacje szeregu bez pamięci (w ${fmtPct(LEVEL)} przypadków). Korelogram pokazuje, jak szybko gaśnie pamięć — tu po ${fmtInt(OUTSIDE[OUTSIDE.length - 1])}–${fmtInt(OUTSIDE[OUTSIDE.length - 1] + 1)} minutach.`,
    emphasize: () => ['acf', 'pas', 'poza'],
  },
  {
    id: 'ljung',
    stage: 'swiat',
    title: 'Jeden test zamiast dziesięciu: Ljung–Box',
    what: (c) =>
      `${fmtCount(H, 'słupek', 'słupki', 'słupków')} to tyle samo testów naraz. [[test ljunga–boxa|Test Ljunga–Boxa]] (Ljung–Box test) łączy je w jedną liczbę: Q = liczba minut × (liczba minut + 2) × suma po k (autokorelacja(k) do kwadratu / (liczba minut − k)) = ${fmtInt(N)} × ${fmtInt(N + 2)} × ${fmtFixed(TERM_SUM, 5)} = ${fmtFixed(c.result.statistic, 2)}. Na przykład dla opóźnienia 1: ${fmtFixed(R1, 4)} × ${fmtFixed(R1, 4)} / ${fmtInt(N - 1)} = ${fmtFixed(TERMS[0], 5)}. W świecie bez pamięci Q ma [[rozkład chi-kwadrat]] o ${fmtCount(H, 'stopniu', 'stopniach', 'stopniach')} swobody (zob. 3.16); granica ${fmtPct(ALPHA)} to ${fmtFixed(CRIT, 2)}. Nasze Q leży daleko za nią: [[wartość p]] ≈ ${fmtSci(c.result.pValue)}, czyli ${fmtP(c.result.pValue)}.`,
    why: `Każdy słupek ma własne ${fmtPct(ALPHA)} fałszywych alarmów, więc przy wielu słupkach któryś wystaje przypadkiem dość często (pułapka 1). Q zbiera wszystkie opóźnienia w jeden test z jednym progiem.`,
    formulas: lbFormulas,
    emphasize: () => ['wynik', 'ogon'],
  },
  {
    id: 'efektywna',
    stage: 'efekt',
    title: `Ile naprawdę warte jest ${fmtInt(N)} minut`,
    predict: predictNeff,
    what: `Sąsiednie minuty częściowo powtarzają tę samą informację. [[efektywna liczebność|Efektywna liczebność]] (effective sample size) ≈ liczba minut × (1 − autokorelacja(1)) / (1 + autokorelacja(1)) = ${fmtInt(N)} × ${fmtFixed(1 - R1, 3)} / ${fmtFixed(1 + R1, 3)} = ${fmtFixed(NEFF, 1)} (zob. 5.8). To przybliżenie dla szeregu, którego pamięć gaśnie jak kolejne potęgi autokorelacji(1). Przedział z poprawką: ${ms2(MEAN)} ± ${fmtFixed(Z95, 2)} × ${fmtFixed(SD, 3)} / pierwiastek z ${fmtFixed(NEFF, 1)} = ${ms2(MEAN)} ± ${fmtFixed(Z95 * SE_ADJ, 2)} ms zamiast ± ${fmtFixed(Z95 * SE_NAIVE, 3)} ms — ok. ${krotnie(Math.round(WIDER), 0)} szerszy.`,
    why: 'Autokorelacja to nie ciekawostka: poszerza przedział i psuje każdy test, który liczy minuty jak niezależne (zob. 7.11).',
    formulas: () => neffFormulas(),
    emphasize: () => [],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia', why: 'Odrzucenie mówi „minuty nie są niezależne”, a nie „szereg ma taką a nie inną pamięć”.' },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Tasujemy kolejność ${fmtInt(N)} minut ${fmtInt(sim.values.length)} razy: wartości zostają te same, ale pamięć znika — to świat bez zależności zbudowany z naszych danych. Za każdym razem liczymy Q. Wyników co najmniej tak dużych jak ${fmtFixed(sim.observed, 2)} było ${fmtInt(sim.extreme)}, więc ${simP(sim.pValue)}.`;
    },
    why: 'Tasowanie nie potrzebuje rozkładu chi-kwadrat. Histogram tasowań układa się podobnie jak krzywa, a nasze Q leży daleko poza nim — ten sam wniosek.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) =>
      `Sąsiednie minuty są wyraźnie powiązane: Q = ${fmtFixed(c.result.statistic, 1)}, p ${fmtP(c.result.pValue).startsWith('<') ? '' : '= '}${fmtP(c.result.pValue)}. Wielkość efektu: autokorelacja(1) = ${fmtFixed(R1, 2)}; efektywnie ok. ${fmtCount(Math.round(NEFF), 'pomiar', 'pomiary', 'pomiarów')} zamiast ${fmtInt(N)}. Przedział ± ${fmtFixed(Z95 * SE_NAIVE, 2)} ms był ok. ${krotnie(Math.round(WIDER), 0)} za wąski — uczciwie ± ${fmtFixed(Z95 * SE_ADJ, 2)} ms.`,
    why: 'Dalej: przedziały z poprawką albo [[bootstrap blokowy]] (zob. 6.9); porównania przed/po na szeregach — lekcja o przerwanym szeregu (zob. 11.7).',
    emphasize: () => ['wynik'],
  },
];

/** Zwykła korelacja par (minuta t, minuta t + k) — każda kolumna z własną średnią. */
export function pairCorrelation(k: number): number {
  const a = MINUTES.slice(0, N - k);
  const b = MINUTES.slice(k);
  const ma = meanOf(a);
  const mb = meanOf(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < a.length; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  return sab / Math.sqrt(saa * sbb);
}

export default buildTestCard<Data>({
  id: '8.G2',
  title: `${fmtInt(N)} minut — czy to ${fmtInt(N)} pomiarów?`,
  cardName: 'Ljung–Box',
  level: 'rdzeń',
  requires: [],
  defaultSeed: 1,
  question: `Analityk zebrał ${fmtInt(N)} kolejnych minut średniego czasu klatki w Arenie i podaje: „średnia ${ms2(MEAN)} ms, przedział ± ${fmtFixed(Z95 * SE_NAIVE, 2)} ms (${fmtInt(N)} pomiarów)”. Na wykresie minuty układają się w fale: kilka wyższych z rzędu, potem kilka niższych. **Czy sąsiednie minuty są ze sobą powiązane — a jeśli tak, ile naprawdę warte jest tych ${fmtInt(N)} pomiarów?**`,
  data: () => lessonData(),
  test: lbTest,
  card: {
    pytanie: 'minuty niezależne?',
    dane: `${fmtInt(N)} minut w Arenie`,
    miara: { value: (c) => (c.reached('ljung') ? `Q = ${fmtFixed(c.result.statistic, 2)}` : `autokorelacja ${fmtFixed(R1, 3)}`), at: 'autokorelacja' },
    efekt: `ok. ${fmtInt(Math.round(NEFF))} z ${fmtInt(N)} pomiarów`,
    symulacja: (c) => (c.sim ? simP(c.sim.pValue) : '…'),
  },
  nullDist: { ...chi2Null({ axisTitle: 'miara Q' }), statLabel: 'Q' },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie kolejności minut',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => shuffleQDraw(d)),
    axis: 'null',
    lead: 'Tasujemy kolejność minut i liczymy Q od nowa — histogram rośnie na tle krzywej chi-kwadrat.',
    unit: ['tasowanie', 'tasowania', 'tasowań'],
  },
  assumptions: [
    { short: 'stały poziom i rozrzut', text: 'Ljung–Box zakłada stały poziom i rozrzut — skok albo trend sam tworzy „pamięć” (zadanie 3); znaną zmianę najpierw usuń (zob. 10.1 i 8.G6);' },
    { short: 'h wybrane z góry', text: `liczbę opóźnień h dobieramy z góry: zwykle ${fmtInt(H)} albo ok. liczba punktów / ${fmtInt(H_PER)}; dla danych godzinowych z rytmem dobowym co najmniej ${fmtInt(HOURS)};` },
    { short: 'reszty: mniej stopni', text: 'na resztach modelu odejmujemy od stopni swobody liczbę dopasowanych parametrów;' },
    { short: 'krótki szereg: słaby', text: 'przy kilkunastu punktach test jest słaby (pułapka 2) — brak alarmu nie dowodzi niezależności.' },
  ],
  steps,
  params: [{ id: 'lag', label: 'opóźnienie (minuty)', kind: 'slider', default: 1, min: 1, max: H, step: 1, format: (v) => fmtInt(v) }],
  scene: (c) => keyImage(viewOf(c)),
  caption: (c) =>
    c.reached('ljung')
      ? 'Na górze szereg minut, pod nim korelogram; dolny pas — świat bez pamięci (rozkład chi-kwadrat).'
      : c.reached('korelogram')
        ? 'Korelogram: słupek nad numerem k to autokorelacja przy opóźnieniu k; szary pas — zakres szeregu bez pamięci.'
        : c.reached('przesuniecie')
          ? 'Na górze szereg i jego przesunięta kopia; na dole pary minut (t, t + k).'
          : 'Kolejne minuty średniego czasu klatki w Arenie.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

