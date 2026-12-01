/**
 * LEKCJA 8.A8 „Test chi-kwadrat dla wariancji” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A8.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, chi2Null, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { Env, LiveFormula, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA,
  LEVEL,
  MEASURE_DOMAIN,
  N,
  NUMS0,
  OFFLINE_MIX,
  OFFLINE_SHARES,
  RESAMPLES,
  SD_NORM,
  STREAM_TOGGLE,
  STUTTER_RATIO,
  TAIL_CENTER,
  TOGGLE_N,
  TOGGLE_SHARE,
  TOGGLE_WORLDS,
  alarmRates,
  cardData,
  cardTest,
  numsOf,
  worldMeasure,
  type Data,
  type Nums,
} from './model';
import { sceneActors, type Frame } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const nums = (c: C): Nums => numsOf(c.result);
const sessionsOf = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const worldsOf = (n: number): string => fmtCount(n, 'świat', 'światy', 'światów');

// ───────────────────────────── przełącznik w kroku „Założenia” ─────────────────────────────

export interface ToggleRates {
  /** Odsetek alarmów bez przycięć i z udziałem TOGGLE_SHARE sesji z przycięciami (na wspólnych liczbach losowych). */
  plain: number;
  stutter: number;
}
const toggleMemo = new Map<number, ToggleRates>();
export function toggleRates(env: Env): ToggleRates {
  let r = toggleMemo.get(env.seed);
  if (!r) {
    const [plain, stutter] = alarmRates(TOGGLE_N, [0, TOGGLE_SHARE], TOGGLE_WORLDS, env.rng(STREAM_TOGGLE));
    r = { plain, stutter };
    toggleMemo.set(env.seed, r);
  }
  return r;
}
export const toggleOn = (env: Env): boolean => env.params.przyciecia === true;
const OFFLINE_PLAIN = OFFLINE_MIX[TOGGLE_N][OFFLINE_SHARES.indexOf(0)];
const OFFLINE_STUTTER = OFFLINE_MIX[TOGGLE_N][OFFLINE_SHARES.indexOf(TOGGLE_SHARE)];

// ───────────────────────────── wzory ─────────────────────────────

const variancesFormulas = (c: C): LiveFormula[] => {
  const n = nums(c);
  return [
    formula(term('wariancja z próby', n.variance, 2, 'kw'), [term('odchylenie z próby', n.sd, 1), '×', term('odchylenie z próby', n.sd, 1)]),
    formula(term('wariancja normy', n.refVar, 2, 'norma'), [term('odchylenie normy', SD_NORM, 1), '×', term('odchylenie normy', SD_NORM, 1)]),
  ];
};

const measureFormulas = (c: C): LiveFormula[] => {
  const n = nums(c);
  return [
    formula(term('suma kwadratów odchyleń', n.ss, 2, 'suma'), [term('(liczba sesji − 1)', n.df, 0), '×', term('wariancja z próby', n.variance, 2, 'kw')], 'To samo, co suma pól wszystkich kwadratów odchyleń.'),
    formula(term('miara', n.stat, 2, 'miara'), [term('suma kwadratów odchyleń', n.ss, 2, 'suma'), '/', term('wariancja normy', n.refVar, 2, 'norma')]),
  ];
};

const worldFormulas = (c: C): LiveFormula[] => {
  const n = nums(c);
  return [
    formula(term('stopnie swobody', n.df, 0), [term('liczba sesji', n.n, 0), '−', term('jeden', 1, 0)]),
    formula(term(`dolna granica środkowych ${fmtPct(LEVEL)}`, n.lo, 2, 'granica'), [term(`miara, poniżej której leży ${fmtPct(ALPHA / 2, 1)} pola`, n.lo, 2)]),
    formula(term(`górna granica środkowych ${fmtPct(LEVEL)}`, n.hi, 2, 'granica'), [term(`miara, powyżej której leży ${fmtPct(ALPHA / 2, 1)} pola`, n.hi, 2)]),
    formula(term('pole prawego ogona', n.pUpper, 4, 'ogon'), [term('pole rozkładu za miarą wyniku', n.pUpper, 4)]),
  ];
};

const effectFormulas = (c: C): LiveFormula[] => {
  const n = nums(c);
  return [
    formula(term('wartość p, dwustronnie', n.pTwo, 4, 'p'), [term('dwa', 2, 0), '×', term('pole prawego ogona', n.pUpper, 4, 'ogon')], 'Rozkład jest krzywy, więc podwajamy mniejszy z dwóch ogonów.'),
    formula(term('dolny koniec przedziału dla odchylenia', n.sdLo, 2, 'przedzial'), ['pierwiastek z (', term('suma kwadratów odchyleń', n.ss, 2, 'suma'), '/', term('górna granica', n.hi, 2, 'granica'), ')']),
    formula(term('górny koniec przedziału dla odchylenia', n.sdHi, 2, 'przedzial'), ['pierwiastek z (', term('suma kwadratów odchyleń', n.ss, 2, 'suma'), '/', term('dolna granica', n.lo, 2, 'granica'), ')']),
  ];
};

const rateFormulas = (c: C): LiveFormula[] => {
  const r = toggleRates(c.env);
  const on = toggleOn(c.env);
  const rate = on ? r.stutter : r.plain;
  return [
    formula(term('odsetek fałszywych alarmów', rate, 3, 'alarmy'), [term('światy z alarmem', Math.round(rate * TOGGLE_WORLDS), 0), '/', term('wszystkie światy', TOGGLE_WORLDS, 0)], on ? 'Z przycięciami.' : 'Bez przycięć: dane z dzwonu.'),
  ];
};

// ───────────────────────────── predykcja przed krokiem „Świat bez efektu” ─────────────────────────────

export const PREDICT_WORLD = '8.A8-p-swiat';
/** Typowa błędna intuicja: „odchylenie półtora raza za duże” — prawie nigdy (poniżej tego odsetka). */
export const PREDICT_NAMED_MISTAKE_BELOW = 0.5;

/** Ocena odpowiedzi (w punktach procentowych) względem prawdy (w procentach). Nazwana pomyłka jest zawsze „daleko”. */
export function predictVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess < PREDICT_NAMED_MISTAKE_BELOW) return 'daleko';
  const d = Math.abs(guess - truth);
  return d <= 0.5 ? 'trafione' : d <= 2 ? 'blisko' : 'daleko';
}

const predictWorld: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WORLD,
  title: `Jak często samo wyjdzie ${fmtNum(NUMS0.sd, 1)} ms?`,
  prompt: `Rozrzut sesji Holu jest równy normie (${fmtNum(SD_NORM, 1)} ms), bez żadnej zmiany. **Jak często zestaw ${sessionsOf(N)} da odchylenie z próby ${fmtNum(NUMS0.sd, 1)} ms lub więcej?** Ustaw suwak na oko, w procentach zestawów.`,
  input: { type: 'slider', min: 0, max: 20, step: 0.1, format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    `Odchylenie z ${sessionsOf(N)} skacze od zestawu do zestawu dużo bardziej, niż się wydaje.`,
    `Wynik ${fmtNum(NUMS0.sd, 1)} ms to ${krotnie(NUMS0.sd / SD_NORM, 1)} normy, ale to nie znaczy „prawie nigdy”.`,
    `Miarę ${fmtFixed(NUMS0.stat, 2)} porównaj z rozkładem chi-kwadrat o ${fmtCountCase(NUMS0.df, 'stopniu', 'stopniach')} swobody: chodzi o pole jego prawego ogona za tą miarą.`,
  ],
  explanation: `Z ${sessionsOf(N)} odchylenie jest mało stabilne, więc wynik ${krotnie(NUMS0.sd / SD_NORM, 1)} większy od normy trafia się w kilku procentach zestawów, choć rozrzut się nie zmienił.`,
  reveal: (answer, state) => {
    const r = (state as { result: TestResult }).result;
    const truth = numsOf(r).pUpper * 100;
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = predictVerdict(a, truth);
    const comment =
      a < PREDICT_NAMED_MISTAKE_BELOW
        ? `To intuicja „półtora raza za dużo, więc prawie nigdy”. Odchylenie z ${sessionsOf(numsOf(r).n)} skacze tak mocno, że wynik ${fmtNum(numsOf(r).sd, 1)} ms przy normie ${fmtNum(SD_NORM, 1)} ms trafia się w ${fmtFixed(truth, 1)}% zestawów.`
        : verdict === 'trafione'
          ? 'Dobre oko. To pole prawego ogona rozkładu miary — w następnym kroku zobaczysz je na wykresie.'
          : `Prawda to ${fmtFixed(truth, 1)}%: pole prawego ogona rozkładu miary. Twoja odpowiedź była za ${a > truth ? 'wysoka' : 'niska'}.`;
    return { truthText: `${fmtFixed(truth, 1)}%`, verdict, comment };
  },
  samples: { correct: 2.2, wrong: 0.2 },
};

// ───────────────────────────── kroki ─────────────────────────────

const frame = (c: C, over: Partial<Frame> = {}): Frame => {
  const r = c.reached('zalozenia') ? toggleRates(c.env) : null;
  const on = toggleOn(c.env);
  return {
    sessions: c.data.sessions,
    mean: c.reached('dane') ? 1 : 0,
    seg: c.reached('dane') ? 1 : 0,
    sq: c.reached('miara') ? 1 : 0,
    morph: c.reached('miara') ? 1 : 0,
    ticks: c.reached('miara') ? 1 : 0,
    rate: r ? { value: on ? r.stutter : r.plain, stutter: on } : null,
    ...over,
  };
};

const countAtLeast = (values: ArrayLike<number>, x: number): number => {
  let k = 0;
  for (let i = 0; i < values.length; i++) if (values[i] >= x) k++;
  return k;
};

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const n = nums(c);
      const m = c.data.sessions.reduce((a, b) => a + b, 0) / c.data.sessions.length;
      return `${sessionsOf(n.n)} Holu (średni sprzęt) stoi w osobnych rzędach. Pionowa kreska to ich średnia ${fmtNum(m, 1)} ms, a szary odcinek od sesji do kreski to jej odchylenie od średniej. Odchylenie z próby wynosi ${fmtNum(n.sd, 1)} ms, norma ${fmtNum(SD_NORM, 1)} ms — [[wartość odniesienia]] tego testu.`;
    },
    why: (c) => {
      const n = nums(c);
      return `Pytanie dotyczy rozrzutu, nie średniej, więc porównujemy [[wariancja|wariancje]], czyli odchylenia podniesione do kwadratu. Wariancja z próby ${fmtFixed(n.variance, 2)} ms² jest ${krotnie(n.variance / n.refVar, 2)} większa niż wariancja normy ${fmtFixed(n.refVar, 2)} ms².`;
    },
    formulas: variancesFormulas,
    animate: {
      duration: 1.5,
      lead: 'Od każdej sesji rośnie odcinek do średniej.',
      frame: (_prev, next, t) => sceneActors(frame(next, { mean: phase(t, 0, 0.15), seg: ease(phase(t, 0.1, 1)) })),
    },
    emphasize: () => ['sesje', 'srednia', 'odch'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testu: suma kwadratów przez wzorcowy kwadrat',
    what: (c) => {
      const n = nums(c);
      return `Z każdego odcinka robimy kwadrat o boku równym odchyleniu tej sesji od średniej. Suma kwadratów odchyleń = (liczba sesji − 1) × wariancja z próby = ${fmtInt(n.df)} × ${fmtFixed(n.variance, 2)} = ${fmtFixed(n.ss, 2)} ms². Kwadraty rozciągamy w paski o wysokości wzorcowego kwadratu, którego pole to wariancja normy, ${fmtFixed(n.refVar, 2)} ms². Miara = suma kwadratów odchyleń / wariancja normy = ${fmtFixed(n.ss, 2)} / ${fmtFixed(n.refVar, 2)} = ${fmtFixed(n.stat, 2)}. Tyle wzorcowych kwadratów mieści się w sumie. To [[test chi-kwadrat dla wariancji]] (chi-squared test for variance).`;
    },
    why: (c) => {
      const n = nums(c);
      return `Gdyby rozrzut był normowy, suma kwadratów ważyłaby średnio tyle, ile ${fmtInt(n.df)} wzorcowych kwadratów — tyle, ile [[stopnie swobody|stopni swobody]]. Nasza wyszła ${krotnie(n.stat / n.df, 2)} większa. Pytanie na następny krok: czy aż tyle zdarza się samo?`;
    },
    formulas: measureFormulas,
    animate: {
      duration: 4,
      lead: 'Kwadraty rosną z odcinków, potem rozciągają się w paski o wspólnej wysokości.',
      frame: (_prev, next, t) => sceneActors(frame(next, { sq: ease(phase(t, 0, 0.25)), morph: ease(phase(t, 0.35, 0.7)), ticks: phase(t, 0.7, 1) })),
    },
    emphasize: () => ['kw', 'suma', 'norma', 'miara'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictWorld,
    what: (c) => {
      const n = nums(c);
      return `Wyobrażamy sobie świat, w którym rozrzut jest równy normie. Miara skakałaby w nim według [[rozkład chi-kwadrat|rozkładu chi-kwadrat]] o ${fmtCountCase(n.df, 'stopniu', 'stopniach')} swobody (liczba sesji − 1). Jego średnia to ${fmtInt(n.df)}, a środkowe ${fmtPct(LEVEL)} wyników leży od ${fmtFixed(n.lo, 2)} do ${fmtFixed(n.hi, 2)}. Nasza miara ${fmtFixed(n.stat, 2)} stoi tuż za górną granicą. Pole prawego ogona za nią to ${fmtFixed(n.pUpper, 4)}, czyli ${fmtPct(n.pUpper, 1)} zestawów.`;
    },
    why: (c) => {
      const n = nums(c);
      return `Odchylenie z ${fmtInt(n.n)} sesji samo bardzo skacze — ten rozkład mówi, jak bardzo. Zacieniowane są dwa ogony o równym polu: rozrzut za duży i za mały. Podpis p = ${fmtP(n.pTwo)} na scenie to ich suma.`;
    },
    formulas: worldFormulas,
    emphasize: () => ['wynik', 'ogon', 'granica'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const n = nums(c);
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const right = countAtLeast(sim.values, n.stat);
      return `Losujemy ${worldsOf(sim.values.length)}: w każdym ${sessionsOf(n.n)} z dzwonu o odchyleniu ${fmtNum(SD_NORM, 1)} ms (norma) i liczymy miarę. Histogram siada na krzywej chi-kwadrat. Miara co najmniej ${fmtFixed(n.stat, 2)} wyszła w ${fmtCountCase(right, 'świecie', 'światach')} (${fmtPct(right / sim.values.length, 1)}), czyli prawie tyle, ile pole prawego ogona ${fmtFixed(n.pUpper, 4)}. Razem z lewym ogonem (miara nie większa niż ${fmtFixed(n.mirror, 2)}) takich światów jest ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(n.pTwo)}).`;
    },
    why: 'Wzór i losowanie dają to samo p. Losowanie nie sprawdza jednak założenia o dzwonie — samo losuje z dzwonu. Dlatego w kroku o założeniach będziemy losować sesje z innego świata.',
    formulas: (c) =>
      c.sim
        ? [formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term('skrajne wyniki plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie losowania plus jeden', c.sim.values.length + 1, 0)])]
        : [],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wartość p i przedział dla odchylenia',
    what: (c) => {
      const n = nums(c);
      return `Za miarą ${fmtFixed(n.stat, 2)} leży prawy ogon o polu ${fmtFixed(n.pUpper, 4)}. Rozkład jest krzywy, więc w [[test dwustronny|teście dwustronnym]] podwajamy mniejszy ogon: p = 2 × ${fmtFixed(n.pUpper, 4)} = ${fmtFixed(n.pTwo, 4)}. Przedział dla odchylenia bierzemy z tych samych granic rozkładu: od pierwiastka z (${fmtFixed(n.ss, 2)} / ${fmtFixed(n.hi, 2)}) = ${fmtFixed(n.sdLo, 2)} do pierwiastka z (${fmtFixed(n.ss, 2)} / ${fmtFixed(n.lo, 2)}) = ${fmtFixed(n.sdHi, 2)} ms.`;
    },
    why: (c) => {
      const n = nums(c);
      return `Rozrzut najpewniej wzrósł, ale przedział jest szeroki: od ${fmtFixed(n.sdLo, 2)} ms, czyli prawie normy ${fmtNum(SD_NORM, 1)} ms, do ${fmtFixed(n.sdHi, 2)} ms, czyli ${krotnie(n.sdHi / SD_NORM, 1)} normy. Dolny koniec stoi tuż nad normą, więc p jest tak blisko progu ${fmtPct(ALPHA)}.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['p', 'ogon', 'przedzial'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenie, które rozstrzyga',
    controls: ['przyciecia'],
    what: (c) => {
      const r = toggleRates(c.env);
      const on = toggleOn(c.env);
      return `Karta mówi: sesje są niezależne i pochodzą z rozkładu normalnego. Tu nie pomaga [[centralne twierdzenie graniczne]] — ono dotyczy średnich, a wariancja z próby zależy od ogonów. Przełącznik dokłada ${fmtPct(TOGGLE_SHARE)} sesji z przycięciami: mają ${STUTTER_RATIO} razy większy rozrzut, a odchylenie całości zostaje ${fmtNum(SD_NORM, 1)} ms, czyli rozrzut się nie zmienia. W tym losowaniu (${fmtInt(TOGGLE_WORLDS)} światów po ${sessionsOf(TOGGLE_N)}) test alarmuje w ${fmtPct(r.plain, 1)} światów bez przycięć i w ${fmtPct(r.stutter, 1)} z przycięciami (rachunek na milionie światów: ${fmtPct(OFFLINE_PLAIN, 1)} i ${fmtPct(OFFLINE_STUTTER, 1)}). Słupek pokazuje teraz ${on ? 'wariant z przycięciami' : 'dane z dzwonu'}.`;
    },
    why: `Ten test sprawdza naraz „czy rozrzut wzrósł” i „czy dane są dzwonem”, a nie umie tego rozdzielić. Obiecane ${fmtPct(ALPHA)} fałszywych alarmów staje się ${fmtPct(OFFLINE_STUTTER, 0)} — to [[rzeczywisty odsetek fałszywych alarmów]], znacznie wyższy od obiecanego.`,
    formulas: rateFormulas,
    emphasize: () => ['alarmy'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const n = nums(c);
      return `Przy założeniu dzwonu rozrzut wzrósł: odchylenie ${fmtNum(n.sd, 1)} ms wobec normy ${fmtNum(SD_NORM, 1)} ms, p = ${fmtP(n.pTwo)}, przedział dla odchylenia ${fmtFixed(n.sdLo, 2)} … ${fmtFixed(n.sdHi, 2)} ms. Ale wystarczy niewielki udział sesji z przycięciami, żeby taki wynik wyszedł bez żadnej zmiany rozrzutu: alarmy ${fmtPct(OFFLINE_STUTTER, 0)} zamiast ${fmtPct(ALPHA)} przy ${fmtCountCase(TOGGLE_N, 'sesji', 'sesjach')}.`;
    },
    why: 'W telemetrii lepiej policzyć [[bootstrap]] odchylenia (zob. 6.8) albo porównać z sesjami sprzed zmiany odpornym testem Browna–Forsythe’a (Brown–Forsythe test, zob. 8.B14). Żaden z nich nie zakłada dzwonu.',
    formulas: (c) => [effectFormulas(c)[0]],
    emphasize: () => ['wynik', 'przedzial'],
  },
];

const card = buildTestCard<Data>({
  id: '8.A8',
  title: 'Czy Hol stał się mniej równy?',
  cardName: 'chi-kwadrat dla wariancji',
  level: 'dodatek',
  requires: ['3.16'],
  defaultSeed: 1,
  question: (c) => {
    const n = nums(c);
    return `Norma stabilności Holu: średnie czasy klatki sesji (średni sprzęt) rozrzucają się wokół średniej z [[odchylenie standardowe|odchyleniem]] **${fmtNum(SD_NORM, 1)} ms** — gracze mają podobne wrażenia. Po zmianie poziomów szczegółowości (LOD) zebrano **${sessionsOf(n.n)}**: odchylenie z próby **${fmtNum(n.sd, 1)} ms**. Czy rozrzut naprawdę wzrósł, czy przy ${fmtCountCase(n.n, 'sesji', 'sesjach')} takie odchylenie zdarza się samo?`;
  },
  data: () => cardData(),
  test: cardTest,
  card: {
    pytanie: 'rozrzut wzrósł?',
    dane: (c) => `${sessionsOf(nums(c).n)}, ${fmtNum(nums(c).sd, 1)} ms`,
    miara: (c) => `miara = ${fmtFixed(c.result.statistic, 2)}`,
    zalozenia: 'dane z dzwonu',
    efekt: (c) => `${fmtNum(nums(c).sd, 1)} ms (${fmtFixed(nums(c).sdLo, 2)}–${fmtFixed(nums(c).sdHi, 2)})`,
  },
  nullDist: { ...chi2Null({ domain: () => MEASURE_DOMAIN }), tails: 'two-sided', center: TAIL_CENTER },
  simulation: {
    kind: 'permutation',
    name: 'losowanie światów z dzwonu',
    resamples: RESAMPLES,
    draw: (d, rng) => worldMeasure(d.sessions.length, rng),
    axis: 'null',
    tails: 'two-sided',
    center: TAIL_CENTER,
    lead: 'Losujemy światy, w których rozrzut jest równy normie, i liczymy miarę — histogram rośnie pod krzywą chi-kwadrat.',
    unit: ['świat', 'światy', 'światów'],
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, jedna wartość na sesję — próbki klatek najpierw sprowadzamy do sesji (zob. 7.1);' },
    { short: 'dane z dzwonu', text: '**dane pochodzą z rozkładu normalnego (dzwonu)** — to założenie rozstrzyga: nie ratuje go centralne twierdzenie graniczne, bo wariancja z próby zależy od ogonów, nie od średniej;' },
    { short: 'norma ustalona z góry', text: 'norma odchylenia jest wartością ustaloną z góry, a nie policzoną z tych samych sesji.' },
  ],
  steps,
  params: [
    {
      id: 'przyciecia',
      label: `${fmtPct(TOGGLE_SHARE)} sesji z przycięciami`,
      help: `Sesje z przycięciami mają ${STUTTER_RATIO} razy większy rozrzut; odchylenie całości zostaje równe normie (${fmtNum(SD_NORM, 1)} ms).`,
      kind: 'toggle',
      default: false,
    },
  ],
  scene: (c) => sceneActors(frame(c)),
  caption: (c) =>
    c.reached('zalozenia')
      ? 'Górny pas — sesje; środkowy — odsetek fałszywych alarmów; dolny — świat bez efektu.'
      : c.reached('miara')
        ? 'Górny pas — sesje; środkowy — kwadraty odchyleń; dolny — świat bez efektu.'
        : 'Każdy rząd to jedna sesja Holu.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/** Szablon pisze w ściądze „(liczba tasowań + 1)”; tu losujemy światy z dzwonu (życzenie do szablonu: dopełniacz jednostki symulacji). */
export const SIM_SHEET_UNIT = 'liczba wylosowanych światów';
export default {
  ...card,
  sheet: {
    ...card.sheet,
    words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('liczba tasowań', SIM_SHEET_UNIT) } : w)),
  },
};
