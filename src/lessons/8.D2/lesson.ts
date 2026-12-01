/**
 * LEKCJA 8.D2 „Analiza wariancji Welcha” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.D2.md. Karta liczy analizę wariancji Welcha trzech buildów; zwykła analiza wariancji (8.D1)
 * jest „szarym odczytem” do porównania. Ten plik: dane, test, kroki i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { ease, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtP, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, fNull, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, ParamDef, PredictTask } from '../../engine/types';
import {
  ALPHA, BETA, BUILDS, FIXED_WORLDS, LEVEL, RESAMPLES, SIZES, STREAM_DATA, TARGET_SE, dataNums, fixedRates, lessonData, share, tCritOf, welch, welchShuffleDraw, type Data, type Nums,
} from './model';
import { trackScene, type NoiseMode, type TrackOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const PREDICT_F = '8.D2-p-f';
const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const ms = (x: number, d = 1): string => fmtFixed(x, d);
const nmOf = (c: C): Nums => dataNums(c.data);
const pct0 = (x: number): string => fmtPct(x, 0);

// ───────────────────────────── scena kroków ─────────────────────────────

/** Tryb pasków szumu: od kroku „szum” widać je, w kroku „szum” wybiera je przełącznik, potem zostaje szum grupy. */
function noiseOf(c: C): NoiseMode {
  if (!c.reached('szum')) return 'none';
  if (c.reached('wagi')) return 'own';
  return c.env.params.szum === 'grupy' ? 'own' : 'common';
}

const readingText = (n: Nums): string => `zwykła analiza wariancji: F = ${ms(n.F, 2)}, p = ${fmtP(n.p)}`;

function sceneOptions(c: C): TrackOptions {
  const n = nmOf(c);
  const weighted = c.reached('wagi');
  return {
    noise: noiseOf(c),
    marks: c.reached('dane') ? 1 : 0,
    weights: weighted ? 1 : 0,
    center: weighted ? 1 : 0,
    dist: c.reached('miara') ? 1 : 0,
    reading: { text: readingText(n), opacity: c.stepId === 'dane' || c.reached('swiat') ? 1 : 0 },
  };
}

// ───────────────────────────── wzory kroków ─────────────────────────────

const wLabel = (j: number): string => `waga, build ${BUILDS[j]}`;

function ordinaryFormulas(c: C): LiveFormula[] {
  const n = nmOf(c);
  return [
    formula(term('średnia ogólna', n.grand, 2, 'ogolna'), [term('suma czasów wszystkich sesji', n.sumAll, 1), '/', term('liczba wszystkich sesji', n.N, 0)]),
    formula(term('F zwykłej analizy', n.F, 2, 'zwykla'), [term('średni kwadrat między', n.msBetween, 2), '/', term('średni kwadrat wewnątrz', n.msWithin, 2)]),
  ];
}

function noiseFormulas(c: C): LiveFormula[] {
  const n = nmOf(c);
  const parts = n.ss.map((s, j) => term(`(liczba sesji − 1) × wariancja, build ${BUILDS[j]}`, s, 2));
  return [
    formula(term('suma kwadratów wewnątrz', n.within, 2), [parts[0], '+', parts[1], '+', parts[2]]),
    formula(term('średni kwadrat wewnątrz', n.msWithin, 2, 'szum'), [term('suma kwadratów wewnątrz', n.within, 1), '/', term('(liczba sesji − liczba grup)', n.dfWithin, 0)], 'To jeden wspólny szum, z którego zwykła analiza wariancji robi paski dla wszystkich grup.'),
    formula(term('wspólne odchylenie', Math.sqrt(n.msWithin), 2, 'szum'), ['pierwiastek ze', term('średniego kwadratu wewnątrz', n.msWithin, 2)]),
    formula(term(`szum średniej buildu ${BUILDS[BETA]} (wspólny)`, n.seCommon[BETA], 2, 'szum2'), ['pierwiastek z (', term('średni kwadrat wewnątrz', n.msWithin, 2), '/', term(`liczba sesji buildu ${BUILDS[BETA]}`, n.n[BETA], 0), ')']),
    formula(term(`szum średniej buildu ${BUILDS[BETA]} (własny)`, n.seOwn[BETA], 2, 'szum2'), [term(`odchylenie buildu ${BUILDS[BETA]}`, n.sd[BETA], 1), '/ pierwiastek z', term(`liczby sesji buildu ${BUILDS[BETA]}`, n.n[BETA], 0)]),
  ];
}

function weightFormulas(c: C): LiveFormula[] {
  const n = nmOf(c);
  const sumWM = n.w.reduce((a, w, j) => a + w * n.mean[j], 0);
  return [
    ...n.w.map((w, j) => formula(term(wLabel(j), w, 3, 'waga'), [term(`liczba sesji, build ${BUILDS[j]}`, n.n[j], 0), '/', term(`wariancja, build ${BUILDS[j]}`, n.variance[j], 2)])),
    formula(term('suma wag', n.W, 3, 'waga'), [term(wLabel(0), n.w[0], 3), '+', term(wLabel(1), n.w[1], 3), '+', term(wLabel(2), n.w[2], 3)]),
    formula(term('średnia ważona', n.mw, 2, 'wazona'), [term('suma (waga × średnia)', sumWM, 2), '/', term('suma wag', n.W, 3)], 'Zwykła średnia ogólna to inna liczba: tam każda sesja liczy się tak samo.'),
  ];
}

function measureFormulas(c: C): LiveFormula[] {
  const n = nmOf(c);
  const prod = n.terms.map((t, j) => term(`${wLabel(j)} × (średnia − średnia ważona)²`, t, 4, 'odleglosc'));
  return [
    formula(term('rozrzut średnich', n.A, 3, 'odleglosc'), ['(', prod[0], '+', prod[1], '+', prod[2], ') /', term('(liczba grup − 1)', n.k - 1, 0)]),
    formula(term('F Welcha', n.Fw, 2, 'wynik'), [term('rozrzut średnich', n.A, 3), '/', term('mała poprawka', n.B, 3)], 'Poprawka wynika z tego, że same wagi są szacowane z danych; pełny wzór jest w ściądze.'),
  ];
}

function worldFormulas(c: C): LiveFormula[] {
  const n = nmOf(c);
  return [
    formula(term('drugi stopień swobody', n.df2, 1), ['(', term('liczba grup do kwadratu − 1', n.k * n.k - 1, 0), ') / (3 ×', term('składnik poprawki', n.lambda, 3), ')'], 'Składnik poprawki to suma (1 − waga / suma wag)² / (liczba sesji − 1) po grupach.'),
    formula(term('wartość p', n.pw, 3, 'p'), [term(`pole rozkładu F powyżej ${ms(n.Fw, 2)}`, n.pw, 3, 'ogon')]),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const n = nmOf(c);
  const df = n.n[BETA] - 1;
  const crit = tCritOf(df);
  const se = n.seOwn[BETA];
  const margin = crit * se;
  return [
    formula(term('margines', margin, 2), [term(`granica rozkładu t (${fmtCount(df, 'stopień', 'stopnie', 'stopni')} swobody)`, crit, 3), '×', term(`szum średniej buildu ${BUILDS[BETA]}`, se, 3, 'szum2')]),
    formula(term('dolny koniec przedziału', n.mean[BETA] - margin, 2), [term(`średnia buildu ${BUILDS[BETA]}`, n.mean[BETA], 1), '−', term('margines', margin, 2)]),
    formula(term('górny koniec przedziału', n.mean[BETA] + margin, 2), [term(`średnia buildu ${BUILDS[BETA]}`, n.mean[BETA], 1), '+', term('margines', margin, 2)]),
    formula(term('potrzebna liczba sesji', (n.sd[BETA] / TARGET_SE) ** 2, 0), ['(', term(`odchylenie buildu ${BUILDS[BETA]}`, n.sd[BETA], 1), '/', term('docelowy szum średniej', TARGET_SE, 1), ') do kwadratu']),
  ];
}

// ───────────────────────────── predykcja przed krokiem „miara” ─────────────────────────────

/** F zwykłej analizy z kroku 1 — dane są przeskalowane do stałych średnich i odchyleń, więc nie zależy od ziarna. */
const ORDINARY_F = dataNums(lessonData(makeEnv(1, {}).rng(STREAM_DATA))).F;

const predictF: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_F,
  title: 'F Welcha kontra zwykłe F',
  prompt: `Zwykła analiza wariancji dała F = ${ms(ORDINARY_F, 2)} (krok ${fmtInt(1)}). Za chwilę policzymy F Welcha na tych samych sesjach, z wagami z poprzedniego kroku. **Jakie będzie F Welcha w porównaniu ze zwykłym F?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'wieksze', text: 'większe niż zwykłe F' },
      { id: 'mniejsze', text: 'mniejsze niż zwykłe F' },
      { id: 'takie', text: 'takie samo — to ta sama analiza wariancji' },
    ],
  },
  hints: [
    'Zastanów się, która grupa „ciągnęła” zwykłe F w górę i czy Welch da jej tyle samo głosu.',
    'Welch waży grupy odwrotnością wariancji: grupa z dużym rozrzutem dostaje małą wagę, a jej odległość od środka liczy się z tą wagą.',
    'Beta ma wagę ułamka wag pozostałych buildów, więc jej odległość od średniej ważonej prawie nie podnosi rozrzutu średnich; po podzieleniu przez poprawkę F wychodzi dużo niższe niż zwykłe.',
  ],
  explanation: 'Welch mierzy odległość każdej średniej od środka jej własnym szumem. Średnia małej, rozrzuconej grupy ma duży szum, więc jej odległość waży mało i F spada.',
  reveal: (answer, state) => {
    const n = dataNums((state as { data: Data }).data);
    const truth = n.Fw < n.F ? 'mniejsze' : n.Fw > n.F ? 'wieksze' : 'takie';
    const text = `F Welcha = ${ms(n.Fw, 2)} przy zwykłym F = ${ms(n.F, 2)}`;
    const verdict = answer === truth ? 'trafione' : 'daleko';
    const comment =
      answer === truth
        ? `Tak: ${text}. Średnia bety jest ${krotnie(n.seOwn[BETA] / n.seCommon[BETA], 1)} mniej pewna, niż zakładała zwykła analiza, więc jej odległość od reszty znaczy mniej.`
        : answer === 'takie'
          ? `To nie jest ta sama miara: ${text}. Welch inaczej waży grupy i liczy szum osobno dla każdej z nich.`
          : `Odwrotnie: ${text}. Zwykła analiza wariancji daje betę za dużo głosu, a Welch go jej odbiera.`;
    return { truthText: `${ms(n.Fw, 2)} przy zwykłym ${ms(n.F, 2)}`, verdict, comment };
  },
  samples: { correct: 'mniejsze', wrong: 'takie' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const n = nmOf(c);
      const one = (j: number, lead: string): string => `build ${BUILDS[j]} — ${lead}${sessions(n.n[j])}, średnia ${ms(n.mean[j])} ms, ${j === 0 ? '[[odchylenie standardowe]]' : 'odchylenie'} ${ms(n.sd[j])} ms`;
      return `Trzy tory sesji Areny (średni sprzęt), jeden pod drugim: ${one(0, '')}; ${one(1, '')}; ${one(BETA, 'tylko ')}. Zwykła [[analiza wariancji]] (zob. 8.D1) daje F = ${ms(n.F, 2)}, p = ${fmtP(n.p)}: „któryś build odstaje”. To szary odczyt nad torami.`;
    },
    why: (c) => {
      const n = nmOf(c);
      return `Mamy wynik, więc sprawdzamy, czy wolno mu ufać. Zwykła analiza wariancji zakłada jeden wspólny rozrzut dla wszystkich grup, a tu odchylenie bety jest ${krotnie(n.sd[BETA] / n.sd[0], 1)} większe niż w pozostałych buildach, przy ${krotnie(n.n[0] / n.n[BETA], 1)} mniejszej liczbie sesji.`;
    },
    formulas: ordinaryFormulas,
    emphasize: () => ['srednia', 'zwykla'],
  },
  {
    id: 'szum',
    stage: 'miara',
    title: 'Jeden szum dla wszystkich',
    controls: ['szum'],
    what: (c) => {
      const n = nmOf(c);
      return `Zwykła analiza wariancji dzieli przez jeden szum dla wszystkich grup: [[średni kwadrat]] wewnątrz = suma kwadratów wewnątrz / (liczba sesji − liczba grup) = ${ms(n.within)} / ${fmtInt(n.dfWithin)} = ${ms(n.msWithin, 2)}, czyli wspólne odchylenie ok. ${ms(Math.sqrt(n.msWithin), 2)} ms. Dla średniej bety daje to [[błąd standardowy]] = pierwiastek z (${ms(n.msWithin, 2)} / ${fmtInt(n.n[BETA])}) = ${ms(n.seCommon[BETA], 2)} ms. Jej własny szum = odchylenie / pierwiastek z liczby sesji = ${ms(n.sd[BETA])} / pierwiastek z ${fmtInt(n.n[BETA])} = ${ms(n.seOwn[BETA], 2)} ms. Przełącznik „paski szumu” pod sceną zmienia niebieskie paski ± błąd standardowy między obiema wersjami.`;
    },
    why: (c) => {
      const n = nmOf(c);
      return `Średnia z ${fmtInt(n.n[BETA])} sesji o dużym rozrzucie jest ${krotnie(n.seOwn[BETA] / n.seCommon[BETA], 1)} mniej pewna, niż udaje wspólny szum — a to ona leży najdalej od reszty (${ms(n.mean[BETA])} ms wobec ${ms(n.mean[0])} i ${ms(n.mean[1])} ms).`;
    },
    formulas: noiseFormulas,
    emphasize: () => ['szum', 'szum2'],
    caption: 'Niebieski pasek: średnia ± błąd standardowy. Przełącznik pod sceną porównuje wspólny szum z szumem grupy.',
  },
  {
    id: 'wagi',
    stage: 'miara',
    title: 'Wagi grup',
    animate: {
      duration: 2.5,
      lead: 'Znaczniki średnich rosną albo maleją zależnie od wagi, a w środku staje kreska średniej ważonej.',
      frame: (_prev, next, t) => trackScene(next.data.groups, { ...sceneOptions(next), noise: 'own', weights: ease(phase(t, 0, 0.6)), center: phase(t, 0.5, 1) }),
    },
    what: (c) => {
      const n = nmOf(c);
      const one = (j: number): string => `build ${BUILDS[j]} — ${fmtInt(n.n[j])} / ${ms(n.variance[j], 2)} = ${ms(n.w[j], 3)}`;
      return `Każda średnia dostaje wagę = liczba sesji / wariancja grupy: ${one(0)}, ${one(1)}, ${one(BETA)}. Wielkość znacznika średniej to jej waga, więc beta prawie znika. Średnia ważona = (${ms(n.w[0], 3)} × ${ms(n.mean[0])} + ${ms(n.w[1], 3)} × ${ms(n.mean[1])} + ${ms(n.w[2], 3)} × ${ms(n.mean[2])}) / ${ms(n.W, 3)} = ${ms(n.mw, 2)} (zob. 1.13), a zwykła średnia ogólna to ${ms(n.grand, 2)}. Tak liczy [[analiza wariancji Welcha]] (Welch's ANOVA): analiza wariancji, w której każda grupa ma własny rozrzut, średnie są ważone odwrotnością swojej niepewności, a stopnie swobody liczy się z grup.`;
    },
    why: (c) => {
      const n = nmOf(c);
      return `Niepewna średnia nie może ciągnąć środka ani sama „robić” efektu: beta ma ${pct0(n.w[BETA] / n.W)} całkowitej wagi zamiast ${pct0(n.n[BETA] / n.N)}, które dawała jej liczba sesji (${fmtInt(n.n[BETA])} z ${fmtInt(n.N)}). Środek leży więc bliżej dwóch dokładnych buildów.`;
    },
    formulas: weightFormulas,
    emphasize: () => ['waga', 'wazona', 'ogolna'],
    caption: 'Wielkość znacznika to waga średniej; ciągła kreska to średnia ważona, przerywana — zwykła średnia ogólna.',
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa: F Welcha',
    predict: predictF,
    animate: {
      duration: 2,
      lead: 'Od średniej ważonej do średniej każdego buildu wyrastają pomarańczowe odcinki.',
      frame: (_prev, next, t) => trackScene(next.data.groups, { ...sceneOptions(next), dist: phase(t, 0, 0.8) }),
    },
    what: (c) => {
      const n = nmOf(c);
      const sq = (j: number): string => ms(n.dev[j] ** 2, 3);
      return `Pomarańczowe odcinki to odległości średnich od średniej ważonej. Rozrzut średnich liczymy tak: suma (waga × (średnia − średnia ważona)²) / (liczba grup − 1) = (${ms(n.w[0], 3)} × ${sq(0)} + ${ms(n.w[1], 3)} × ${sq(1)} + ${ms(n.w[2], 3)} × ${sq(2)}) / ${fmtInt(n.k - 1)} = ${ms(n.A, 3)}. Dzielimy go przez małą poprawkę ${ms(n.B, 3)}, bo same wagi są szacowane z danych: F Welcha = ${ms(n.A, 3)} / ${ms(n.B, 3)} = ${ms(n.Fw, 2)}.`;
    },
    why: (c) => {
      const n = nmOf(c);
      const dist = n.mean[BETA] - n.mw;
      return `Odległość bety od reszty mierzymy jej własnym szumem: ${ms(dist, 2)} ms przy szumie ${ms(n.seOwn[BETA], 2)} ms to ${ms(dist / n.seOwn[BETA], 2)} szumu, a nie kilka. Dlatego F spada. Następny krok pokazuje, że i rozkład, z którym je porównamy, ma mniej stopni swobody niż w zwykłej analizie.`;
    },
    formulas: measureFormulas,
    emphasize: () => ['odleglosc', 'wynik'],
    caption: 'Pomarańczowy odcinek: średnia grupy − średnia ważona (sygnał między grupami). Niebieski pasek: szum grupy.',
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    what: (c) => {
      const n = nmOf(c);
      const g = fixedRates('glowny');
      return `Bez efektu F Welcha skakałby według [[rozkład F|rozkładu F]], którego [[stopnie swobody]] wynoszą ${fmtInt(n.k - 1)} i ${ms(n.df2, 1)}. Pierwszy to liczba grup − 1 = ${fmtInt(n.k)} − 1 = ${fmtInt(n.k - 1)}. Drugi liczymy z grup: (liczba grup do kwadratu − 1) / (3 × składnik poprawki) = ${fmtInt(n.k * n.k - 1)} / (3 × ${ms(n.lambda, 3)}) = ${ms(n.df2, 1)}. To znacznie mniej niż ${fmtCount(n.dfWithin, 'stopień', 'stopnie', 'stopni')} swobody zwykłej analizy i bliżej liczebności bety (${sessions(n.n[BETA])}). [[Wartość p]] = pole rozkładu F powyżej ${ms(n.Fw, 2)} = ${fmtP(n.pw)}.\n\nSymulacja: w ${fmtCountCase(FIXED_WORLDS, 'świecie', 'światach')} bez efektu o tych samych liczebnościach i rozrzutach zwykła analiza wariancji ogłosiła alarm (p poniżej ${pct0(ALPHA)}) w ${fmtPct(share(g.ordinary, g.worlds), 1)} światów, a Welch w ${fmtPct(share(g.welch, g.worlds), 1)}.`;
    },
    why: (c) => {
      const n = nmOf(c);
      return `Uczciwy test ogłasza alarm w ${pct0(ALPHA)} światów bez efektu. Przy tych liczebnościach i rozrzutach zwykła analiza wariancji tego nie dotrzymuje, więc jej p = ${fmtP(n.p)} niewiele mówi. Welch trzyma się blisko ${pct0(ALPHA)}, więc jego p = ${fmtP(n.pw)} można czytać wprost.`;
    },
    formulas: worldFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia', why: 'Wartość p jest uczciwa tylko wtedy, gdy te warunki stoją; skutki złamania warunku (b) widać w pokazie pułapki.' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Co wiemy o becie',
    what: (c) => {
      const n = nmOf(c);
      const j = BETA;
      const df = n.n[j] - 1;
      const crit = tCritOf(df);
      const margin = crit * n.seOwn[j];
      return `Brak alarmu nie znaczy, że buildy są takie same, tylko że dane za mało mówią. Średnia bety z [[przedział ufności|przedziałem]] ${fmtInt(LEVEL * 100)}%: margines = granica [[rozkład t|rozkładu t]] × szum = ${ms(crit, 3)} × ${ms(n.seOwn[j], 3)} = ${ms(margin, 2)} ms, czyli ${ms(n.mean[j])} ± ${ms(margin, 2)} ms: od ${ms(n.mean[j] - margin, 2)} do ${ms(n.mean[j] + margin, 2)} ms. Ten przedział obejmuje średnie obu pozostałych buildów (${ms(n.mean[0])} i ${ms(n.mean[1])} ms). Żeby szum jej średniej spadł do ${ms(TARGET_SE, 1)} ms, trzeba (odchylenie / docelowy szum) do kwadratu = (${ms(n.sd[j])} / ${ms(TARGET_SE, 1)})² = ${fmtInt((n.sd[j] / TARGET_SE) ** 2)} sesji (zob. 6.2).`;
    },
    why: 'Raport podaje, ile wiemy o becie: szeroki przedział to powód, żeby zebrać więcej jej sesji, a nie żeby ogłaszać wynik.',
    formulas: effectFormulas,
    emphasize: () => ['szum2', 'srednia2'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const n = nmOf(c);
      return `Bez rozkładu F: losowo tasujemy ${fmtInt(n.N)} czasów między trzy buildy (zob. 7.1), zostawiając liczebności ${n.n.map((m) => fmtInt(m)).join(' + ')} sesji, i za każdym razem liczymy F Welcha od nowa. Robimy to ${fmtInt(sim.values.length)} razy — to [[test permutacyjny]]. Wynik co najmniej tak wysoki jak nasz (${ms(sim.observed, 2)}) trafił się ${fmtInt(sim.extreme)} razy, więc p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(n.pw)}). Tasowanie zakłada, że po wymieszaniu grupy są jednakowe także pod względem rozrzutu; miara Welcha jest na to odporniejsza niż zwykłe F, ale to nadal przybliżenie.`;
    },
    why: 'Tasowanie nie potrzebuje rozkładu F ani stopni swobody i daje ten sam wniosek co wzór. Gdy tak jest, wzór był dobrym skrótem.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź i zasada domyślna',
    what: (c) => {
      const n = nmOf(c);
      const margin = tCritOf(n.n[BETA] - 1) * n.seOwn[BETA];
      return `Nie ma podstaw, by twierdzić, że któryś build odstaje: F Welcha = ${ms(n.Fw, 2)}, p = ${fmtP(n.pw)}. Zwykła analiza wariancji (p = ${fmtP(n.p)}) alarmowała, bo średnia małej, rozrzuconej bety leży najdalej od reszty, a zwykła analiza liczyła jej szum jako wspólny, czyli za mały. Raport o becie: średnia ${ms(n.mean[BETA])} ± ${ms(margin, 2)} ms i ${fmtCount(Math.round((n.sd[BETA] / TARGET_SE) ** 2), 'sesja potrzebna', 'sesje potrzebne', 'sesji potrzebnych')}, żeby jej szum spadł do ${ms(TARGET_SE, 1)} ms. Zasada jak w 8.B3: przy kilku grupach domyślnie Welch; zwykła analiza wariancji tylko przy podobnych liczebnościach i rozrzutach. Porównania par po Welchu robi test Gamesa–Howella (zob. 8.D4).`;
    },
    why: 'Brak podstaw do alarmu to nie dowód, że buildy są takie same: beta jest za mała i za nierówna, żeby cokolwiek o niej orzec. Welch nie udaje, że o niej wie więcej, niż wie.',
    formulas: (c) => [measureFormulas(c)[1]],
    emphasize: () => ['wynik', 'szum2'],
  },
];

const params: ParamDef[] = [
  {
    id: 'szum',
    label: 'paski szumu',
    help: 'Zmienia tylko niebieskie paski przy średnich w kroku „Jeden szum dla wszystkich”.',
    kind: 'choice',
    default: 'wspolny',
    options: [
      { value: 'wspolny', label: 'wspólny szum (zwykła analiza wariancji)' },
      { value: 'grupy', label: 'szum grupy (własny rozrzut)' },
    ],
  },
];

export default buildTestCard<Data>({
  id: '8.D2',
  title: `Build testowy ma ${fmtInt(SIZES[BETA])} rozrzuconych sesji — czy wolno go wrzucić do jednego worka?`,
  cardName: 'ANOVA Welcha',
  level: 'pogłębienie',
  requires: ['8.D1'],
  defaultSeed: 1,
  question: (c) => {
    const n = nmOf(c);
    return `Arena, średni sprzęt. Build ${BUILDS[0]} i build ${BUILDS[1]} mają po ${fmtInt(n.n[0])} sesji z rozrzutem ${ms(n.sd[0])} ms; build eksperymentalny ${BUILDS[BETA]} — tylko **${fmtInt(n.n[BETA])}** sesji, ale bardzo nierównych (odchylenie **${ms(n.sd[BETA])} ms**: część testerów ma włączone nowe cienie). Średnie czasy klatki: **${n.mean.map((m) => ms(m)).join(' / ')} ms**. Analiza wariancji z 8.D1 daje **p = ${fmtP(n.p)}**: „któryś build odstaje”. Czy można jej wierzyć, skoro grupy mają tak różne rozrzuty i liczebności?`;
  },
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: welch,
  card: {
    pytanie: 'któryś odstaje?',
    dane: (c) => `${nmOf(c).n.map((m) => fmtInt(m)).join(' + ')} sesji`,
    miara: (c) => `F Welcha = ${ms(c.result.statistic, 2)}`,
    efekt: (c) => {
      const n = nmOf(c);
      return `beta: ${ms(n.mean[BETA])} ± ${ms(tCritOf(n.n[BETA] - 1) * n.seOwn[BETA], 2)}`;
    },
  },
  nullDist: fNull({ domain: () => [0, 6] }),
  params,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie sesji między buildami',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => welchShuffleDraw(d.groups)),
    axis: 'null',
    tails: 'greater',
    center: 0,
    lead: 'Tasujemy sesje między trzy buildy i liczymy F Welcha od nowa — histogram rośnie na tle krzywej rozkładu F.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja — z klatek jednej sesji liczymy najpierw jedną liczbę (zob. 12.1);' },
    { short: 'średnie bliskie dzwonu', text: `średnia każdej grupy ma rozkład bliski dzwonu — przy ${fmtInt(SIZES[0])} sesjach zwykle tak, przy ${fmtInt(SIZES[BETA])} sesjach z długim ogonem nie (pułapka 2);` },
    { short: 'rozrzuty mogą się różnić', text: '**równe rozrzuty nie są potrzebne** — tym Welch różni się od zwykłej analizy wariancji (8.D1); Welch zdejmuje jedno założenie (zob. 7.11), nie wszystkie.' },
  ],
  steps,
  scene: (c) => trackScene(c.data.groups, sceneOptions(c)),
  caption: (c) => (c.reached('swiat') ? 'Górna część — trzy tory sesji; dolny pas — świat bez efektu (rozkład F).' : 'Trzy tory sesji; ostatni, krótki, ma najbardziej rozrzucone klocki.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
