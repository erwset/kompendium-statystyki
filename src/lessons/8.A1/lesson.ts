/**
 * LEKCJA 8.A1 „Test z (znany rozrzut)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A1.md. Ten plik: dane, test, kroki karty i wiersze nakładki; obraz — scene.ts.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import { buildTestCard, formula, normalNull, shownCount, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, ParamDef, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { ALPHA, LEVEL, N, N_WORD, REFERENCE_MS, RESAMPLES, SESSIONS, SIGMA, WORLDS_SHOWN, Z_CI, Z_TWO, cardTest, meanOf, numsOf, shownWorlds, sumOf, worldZ, type Data, type Nums } from './model';
import { SE0, topBand, worldsBand, type WorldsOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const nm = (c: C): Nums => numsOf(c.result, c.data.oneSided);
const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
const sessionsText = fmtCount(N, 'sesję', 'sesje', 'sesji');
const ROOT_N = Math.sqrt(N);

// ───────────────────────────── obraz karty ─────────────────────────────

const HIDDEN: WorldsOptions = { count: 0, visible: 0, bell: 0, zAxis: 0, ref: 0, result: 0, mirror: true, mean: meanOf(SESSIONS) };

function authorScene(c: C): ActorSpec[] {
  const worlds = shownWorlds(c.env.seed, (s) => c.env.rng(s));
  const seen = c.reached('swiat');
  const mean = meanOf(c.data.sessions);
  const top = c.index >= 1 ? 1 : 0;
  return [
    ...topBand(c.data.sessions, { drop: top, marks: top }),
    ...worldsBand(worlds, { count: seen ? WORLDS_SHOWN : 0, visible: seen ? 1 : 0, bell: seen ? 1 : 0, zAxis: c.reached('miara') ? 1 : 0, ref: seen ? 1 : 0, result: c.reached('miara') ? 1 : 0, mirror: !c.data.oneSided, mean }),
  ];
}

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (c: C): LiveFormula => {
  const n = nm(c);
  return formula(term('średnia', n.mean, 1, 'srednia'), [term('suma czasów klatki', sumOf(c.data.sessions), 1, 'dane0'), '/', term('liczba sesji', c.data.sessions.length, 0)]);
};
const diffFormula = (c: C): LiveFormula => {
  const n = nm(c);
  return formula(term('różnica od normy', n.diff, 1, 'sygnal'), [term('średnia', n.mean, 1, 'srednia'), '−', term('wartość odniesienia', REFERENCE_MS, 1, 'odniesienie')]);
};
const seFormula = (c: C): LiveFormula => {
  const n = nm(c);
  return formula(term('błąd standardowy', n.se, 2, 'szum'), [term('znane odchylenie', SIGMA, 1), '/', term('pierwiastek z liczby sesji', Math.sqrt(c.data.sessions.length), 0)]);
};
const zFormula = (c: C): LiveFormula => {
  const n = nm(c);
  return formula(term('z', n.z, 2, 'z'), [term('różnica od normy', n.diff, 1, 'sygnal'), '/', term('błąd standardowy', n.se, 2, 'szum')]);
};
const pFormula = (c: C): LiveFormula => {
  const n = nm(c);
  const note = `Dokładniej p = ${fmtFixed(c.result.pValue, 4)}; granica odrzucenia na poziomie ${fmtPct(ALPHA)}: ${fmtFixed(n.limit, 2)}.`;
  return c.data.oneSided
    ? formula(term('wartość p', n.p, 3, 'p'), [term('szansa dzwonu powyżej z', n.tail, 3, 'ogon')], note)
    : formula(term('wartość p', n.p, 3, 'p'), ['2', '×', term('szansa dzwonu powyżej |z|', n.tail, 3, 'ogon')], note);
};

// ───────────────────────────── predykcja przed krokiem „Świat bez efektu” ─────────────────────────────

const DIFF0 = meanOf(SESSIONS) - REFERENCE_MS;
const Z0 = DIFF0 / SE0;
const MISTAKE0 = DIFF0 / SIGMA;

const predictWidths: PredictTask = {
  kind: 'predykcja',
  id: '8.A1-p-szerokosci',
  title: 'Ile szerokości dzwonu dzieli średnią od normy?',
  prompt: `Dzwon średnich z ${sessionsText} ma szerokość równą błędowi standardowemu. Ile takich szerokości dzieli naszą średnią ${ms(meanOf(SESSIONS))} od normy ${ms(REFERENCE_MS)}?`,
  input: { type: 'number', min: 0, max: 5, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Średnia z kilku sesji waha się mniej niż pojedyncza sesja, więc jej dzwon jest węższy niż rozrzut sesji.',
    'Szerokość dzwonu średnich to znane odchylenie podzielone przez pierwiastek z liczby sesji; potem sprawdź, ile takich szerokości mieści się w różnicy.',
    `szerokość = ${fmtFixed(SIGMA, 1)} / ${fmtFixed(ROOT_N, 0)} = ${fmtFixed(SE0, 2)} ms; liczba szerokości = ${fmtFixed(DIFF0, 1)} / ${fmtFixed(SE0, 2)} = ${fmtFixed(Z0, 2)}`,
  ],
  explanation: 'Porównujemy średnią z rozkładem średnich, a ten jest węższy od rozrzutu pojedynczych sesji. Liczba szerokości dzwonu średnich to właśnie miara z.',
  reveal: (answer, state) => {
    const truth = (state as { result: TestResult }).result.statistic;
    const a = typeof answer === 'number' ? answer : NaN;
    if (Math.abs(a - MISTAKE0) <= 0.05) {
      return { truthText: fmtFixed(truth, 2), verdict: 'daleko', comment: `To ${fmtFixed(MISTAKE0, 2)}: różnica podzielona przez rozrzut pojedynczych sesji (${ms(SIGMA)}). Średnia z ${sessionsText} waha się ${krotnie(ROOT_N, 0)} słabiej niż sesja, więc dzielimy przez błąd standardowy ${ms(SE0, 2)}.` };
    }
    const off = Math.abs(a - truth);
    const verdict = off <= 0.1 ? 'trafione' : off <= 0.4 ? 'blisko' : 'daleko';
    return { truthText: fmtFixed(truth, 2), verdict, comment: `Różnica ${ms(DIFF0)} mieści ${fmtFixed(truth, 2)} szerokości dzwonu średnich. Granica odrzucenia dla poziomu ${fmtPct(ALPHA)} to ${fmtFixed(Z_TWO, 2)} szerokości: dalej wynik jest mało zgodny ze światem bez efektu.` };
  },
  samples: { correct: Math.round(Z0 * 100) / 100, wrong: Math.round(MISTAKE0 * 100) / 100 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const n = nm(c);
      return `Mamy ${sessionsText} Holu po poprawce oświetlenia (klocki) i normę ${ms(REFERENCE_MS)} ze specyfikacji wydajności. Norma to [[wartość odniesienia]] (reference value): liczba, z którą porównujemy wynik — norma, budżet albo wartość ze specyfikacji. Średnia = suma czasów klatki / liczba sesji = ${fmtFixed(sumOf(c.data.sessions), 1)} / ${fmtInt(c.data.sessions.length)} = ${ms(n.mean)}, czyli ${fmtSigned(n.diff, 1)} ms od normy. Znany rozrzut, ${ms(SIGMA)}, wzięliśmy z historii tysięcy sesji, a nie z tych ${fmtInt(c.data.sessions.length)}.`;
    },
    why: (c) => `Karta zaczyna się od pytania i od tego, co mamy na wejściu: ${fmtInt(c.data.sessions.length)} liczb, normę i rozrzut znany z zewnątrz. Różnica ${fmtSigned(nm(c).diff, 1)} ms to sygnał; w następnych krokach sprawdzimy, czy mógłby go zrobić sam przypadek.`,
    formulas: (c) => [meanFormula(c), diffFormula(c)],
    emphasize: () => ['dane0', 'srednia', 'odniesienie', 'sygnal'],
    animate: {
      duration: 2,
      lead: 'Klocki-sesje spadają na oś czasu klatki.',
      frame: (_prev, next, t) => [...topBand(next.data.sessions, { drop: ease(t), marks: phase(t, 0.7, 1) }), ...worldsBand(shownWorlds(next.env.seed, (s) => next.env.rng(s)), { ...HIDDEN, mirror: !next.data.oneSided })],
    },
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictWidths,
    what: (c) => {
      const n = nm(c);
      return `Wyobrażamy sobie świat, w którym poprawka nic nie zmieniła ([[hipoteza zerowa]]): Hol nadal ma średnią ${ms(REFERENCE_MS)} i rozrzut sesji ${ms(SIGMA)}. W środkowym pasie losujemy ${fmtInt(WORLDS_SHOWN)} takich światów po ${sessionsText} i każdą średnią kładziemy klockiem na osi w ms; rośnie histogram, a na nim dzwon. Średnie skupiają się wokół ${ms(REFERENCE_MS)} i są ${krotnie(ROOT_N, 0)} węższe niż same sesje: szerokość dzwonu średnich to [[błąd standardowy]] = znane odchylenie / pierwiastek z liczby sesji = ${fmtFixed(SIGMA, 1)} / ${fmtFixed(Math.sqrt(c.data.sessions.length), 0)} = ${ms(n.se, 2)}. Cały ten rozkład to [[rozkład zerowy]]: rozkład wyniku w świecie bez efektu.`;
    },
    why: (c) => `Wynik porównujemy z rozkładem średnich, nie z rozrzutem pojedynczych sesji: średnia z ${sessionsText} waha się ${krotnie(Math.sqrt(c.data.sessions.length), 0)} słabiej niż jedna sesja. Dlatego różnica ${ms(Math.abs(nm(c).diff))}, która przy pojedynczej sesji ginie w rozrzucie, przy średniej może się wyraźnie wyróżniać.`,
    formulas: (c) => [seFormula(c)],
    emphasize: () => ['swiaty', 'szum'],
    animate: {
      duration: 4,
      lead: 'Losujemy kolejne światy bez efektu; każda średnia spada klockiem na oś.',
      frame: (_prev, next, t) => [
        ...topBand(next.data.sessions, { drop: 1, marks: 1 }),
        ...worldsBand(shownWorlds(next.env.seed, (s) => next.env.rng(s)), { count: shownCount(WORLDS_SHOWN, t), visible: phase(t, 0, 0.08), bell: phase(t, 0.85, 1), zAxis: 0, ref: phase(t, 0, 0.08), result: 0, mirror: !next.data.oneSided, mean: meanOf(next.data.sessions) }),
      ],
    },
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa z',
    what: (c) => {
      const n = nm(c);
      return `Różnicę mierzymy w błędach standardowych. Różnica = średnia − wartość odniesienia = ${fmtFixed(n.mean, 1)} − ${fmtFixed(REFERENCE_MS, 1)} = ${fmtFixed(n.diff, 1)} ms, a z = różnica / błąd standardowy = ${fmtFixed(n.diff, 1)} / ${fmtFixed(n.se, 2)} = ${fmtFixed(n.z, 2)}. To [[test z]] (z-test): [[wynik z]] znany z pojedynczych wartości, policzony dla średniej. Środkowy pas ma dwie osie: górną w ms i dolną w jednostkach z (z = 0 to ${ms(REFERENCE_MS)}, z = 1 to ${ms(REFERENCE_MS + n.se)}, z = 2 to ${ms(REFERENCE_MS + 2 * n.se)}); dolny pas pokazuje dzwon standardowy w tych samych jednostkach.`;
    },
    why: 'Jedna liczba bez jednostek, którą można porównać z dzwonem standardowym ([[rozkład normalny]]) bez względu na to, w jakich jednostkach są dane. Wynik z mówi, ile szerokości dzwonu mieści się między normą a średnią.',
    formulas: (c) => [zFormula(c)],
    emphasize: () => ['sygnal', 'z', 'wynik'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p',
    controls: ['strona'],
    what: (c) => {
      const n = nm(c);
      if (c.data.oneSided) {
        return `Pytamy tylko, czy Hol zwolnił (kierunek wybrany przed danymi, [[test jednostronny]]). Pole dzwonu na prawo od z = ${fmtFixed(n.z, 2)} to [[wartość p]] = szansa dzwonu powyżej ${fmtFixed(n.z, 2)} = ${fmtP(n.p)}. Granica odrzucenia dla poziomu ${fmtPct(ALPHA)} to ${fmtFixed(n.limit, 2)}. Przełącznik pod sceną zmienia stronę testu.`;
      }
      return `Pytamy, jak często świat bez efektu dałby wynik co najmniej tak skrajny jak z = ${fmtFixed(n.z, 2)}, czyli dalej od zera niż ${fmtFixed(Math.abs(n.z), 2)} po którejkolwiek stronie ([[test dwustronny]]). To pole obu ogonów dzwonu: [[wartość p]] = 2 × szansa dzwonu powyżej ${fmtFixed(Math.abs(n.z), 2)} = 2 × ${fmtP(n.tail)} = ${fmtP(n.p)}. Granica odrzucenia dla poziomu ${fmtPct(ALPHA)} to ${fmtFixed(n.limit, 2)}. Przełącznik pod sceną zmienia stronę testu.`;
    },
    why: (c) => `Wartość p ${nm(c).p < ALPHA ? 'poniżej' : 'powyżej'} ${fmtPct(ALPHA)} znaczy, że taki wynik jest ${nm(c).p < ALPHA ? 'mało' : 'dość'} zgodny ze światem bez efektu. To nie jest szansa, że Hol zwolnił: liczymy, jak często dałby taki wynik sam przypadek.`,
    formulas: (c) => [pFormula(c)],
    emphasize: () => ['p', 'ogon', 'wynik'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Wartość p jest uczciwa tylko wtedy, gdy wszystkie warunki stoją. Pułapki pokazują, co się dzieje, gdy łamie się pierwszy albo drugi.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const n = nm(c);
      return `Obok wartości p zawsze podajemy, jak duża jest zmiana: ${fmtSigned(n.diff, 1)} ms, czyli ${fmtPct(n.diff / REFERENCE_MS)} wolniej niż norma. [[Przedział ufności]] ${fmtPct(LEVEL)} (dwustronny): margines = ${fmtFixed(Z_CI, 2)} × błąd standardowy = ${fmtFixed(Z_CI, 2)} × ${fmtFixed(n.se, 2)} = ${fmtFixed(n.margin, 2)} ms; dolny koniec = ${fmtFixed(n.mean, 1)} − ${fmtFixed(n.margin, 2)} = ${fmtFixed(n.lo, 2)} ms, górny koniec = ${fmtFixed(n.mean, 1)} + ${fmtFixed(n.margin, 2)} = ${fmtFixed(n.hi, 2)} ms. [[d Cohena]] = różnica / odchylenie = ${fmtFixed(n.diff, 1)} / ${fmtFixed(SIGMA, 1)} = ${fmtFixed(n.d, 2)}.`;
    },
    why: (c) => `p mówi „czy”, przedział mówi „ile”: dolny koniec ${ms(nm(c).lo, 2)} leży tylko ${ms(nm(c).lo - REFERENCE_MS, 2)} nad normą, więc zmiana mogła być bardzo mała. d Cohena ${fmtFixed(nm(c).d, 2)} to zmiana umiarkowana w skali rozrzutu sesji.`,
    formulas: (c) => {
      const n = nm(c);
      return [
        formula(term('margines', n.margin, 2), [term('mnożnik przedziału', Z_CI, 2), '×', term('błąd standardowy', n.se, 2, 'szum')]),
        formula(term('dolny koniec przedziału', n.lo, 2, 'przedzial'), [term('średnia', n.mean, 1, 'srednia'), '−', term('margines', n.margin, 2)]),
        formula(term('górny koniec przedziału', n.hi, 2, 'przedzial'), [term('średnia', n.mean, 1, 'srednia'), '+', term('margines', n.margin, 2)]),
        formula(term('d Cohena', n.d, 2), [term('różnica od normy', n.diff, 1, 'sygnal'), '/', term('znane odchylenie', SIGMA, 1)]),
      ];
    },
    emphasize: () => ['sygnal', 'srednia'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const n = nm(c);
      const total = sim.values.length;
      const side = c.data.oneSided ? `co najmniej ${fmtFixed(n.diff, 1)} ms powyżej ${ms(REFERENCE_MS)}` : `co najmniej ${fmtFixed(Math.abs(n.diff), 1)} ms od ${ms(REFERENCE_MS)}`;
      return `Losujemy ${fmtInt(total)} światów po ${sessionsText} z dzwonu o środku ${ms(REFERENCE_MS)} i odchyleniu ${ms(SIGMA)} i w każdym liczymy z. W tym losowaniu średnia leżała ${side} w ${fmtInt(sim.extreme)} z ${fmtInt(total)} światów, czyli w ${fmtPct(sim.extreme / total, 2)}; rachunek z dzwonu daje ${fmtPct(n.p, 2)}.`;
    },
    why: 'Wzór z dzwonu jest skrótem tej samej symulacji. Gdy założenia stoją, oba wyniki się zgadzają; gdy któreś jest złamane, symulacja na prawdziwym rozkładzie pokazałaby inny odsetek niż wzór (pułapki).',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const n = nm(c);
      const decision = n.p < ALPHA
        ? `p = ${fmtP(n.p)}, czyli poniżej ${fmtPct(ALPHA)}: test z każe uznać, że Hol ${n.diff >= 0 ? 'zwolnił' : 'przyspieszył'}, średnio o ${fmtFixed(Math.abs(n.diff), 1)} ms.`
        : `p = ${fmtP(n.p)}, czyli co najmniej ${fmtPct(ALPHA)}: test z nie daje podstaw, by uznać, że Hol się zmienił.`;
      return `${decision} ${sessionsText} ze średnią ${fmtFixed(Math.abs(n.diff), 1)} ms ${n.diff >= 0 ? 'wolniejszą' : 'szybszą'} od normy zdarza się przy niezmienionym Holu rzadko — pod warunkiem, że odchylenie ${ms(SIGMA)} nadal obowiązuje. Wynik jest na granicy: przedział ${fmtFixed(n.lo, 2)} … ${fmtFixed(n.hi, 2)} ms zaczyna się ${fmtFixed(n.lo - REFERENCE_MS, 2)} ms nad normą.`;
    },
    why: 'Test z jest „szkolny”: zakłada rozrzut znany z zewnątrz, a po zmianie rzadko tak jest. Następna karta (zob. 8.A2) liczy rozrzut z tych samych sesji i dostaje inną wartość p. Schemat karty zostaje ten sam we wszystkich testach.',
    formulas: (c) => [zFormula(c), pFormula(c)],
    emphasize: () => ['wynik', 'sygnal', 'p'],
  },
];

const params: ParamDef[] = [
  { id: 'strona', label: 'test jednostronny (tylko: czy zwolnił)', help: 'Jednostronnie liczy tylko wyniki wolniejsze od normy; stronę trzeba wybrać przed danymi.', kind: 'toggle', default: false },
];

export default buildTestCard<Data>({
  id: '8.A1',
  title: `Hol zwolnił czy to przypadek ${N_WORD} sesji?`,
  cardName: 'test z',
  level: 'pogłębienie',
  requires: ['3.9'],
  defaultSeed: 1,
  question: (c) => `Specyfikacja wydajności mówi: średni czas klatki sesji w Holu na średnim sprzęcie to **${ms(REFERENCE_MS)}**. Z tysięcy sesji historycznych wiadomo, że sesje rozrzucają się wokół tej wartości z odchyleniem **${ms(SIGMA)}**. Po poprawce oświetlenia zebrano **${sessionsText}**: średnia **${ms(nm(c).mean)}**. Hol zwolnił, czy to przypadek ${N_WORD} sesji, które akurat wypadły wolniej?`,
  data: (env) => ({ sessions: [...SESSIONS], oneSided: env.params.strona === true }),
  test: cardTest,
  card: {
    pytanie: 'Hol zwolnił?',
    dane: (c) => `${fmtCount(c.data.sessions.length, 'sesja', 'sesje', 'sesji')} Holu`,
    miara: (c) => `z = ${fmtFixed(c.result.statistic, 2)}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'p' },
    efekt: (c) => `${fmtSigned(nm(c).diff, 1)} ms, d = ${fmtFixed(nm(c).d, 2)}`,
  },
  nullDist: { ...normalNull({ axisTitle: `z (0 = ${ms(REFERENCE_MS)})` }), showFrom: 'miara' },
  simulation: {
    kind: 'permutation',
    name: 'światy bez efektu',
    resamples: RESAMPLES,
    draw: (d, rng) => worldZ(rng, d.sessions.length),
    axis: 'null',
    unit: ['świat', 'światy', 'światów'],
    lead: `Losujemy kolejne światy bez efektu: ${sessionsText} z dzwonu, średnia, z — histogram rośnie na tle dzwonu.`,
  },
  assumptions: [
    { short: 'odchylenie znane i aktualne', text: `odchylenie ${ms(SIGMA)} jest naprawdę znane i aktualne po poprawce, a nie policzone z tych ${fmtInt(N)} sesji (pułapka 1);` },
    { short: 'sesje niezależne', text: `sesje są niezależne: ${fmtInt(N)} różnych sesji, a nie ${fmtInt(N)} minut jednej (pułapka 2);` },
    { short: 'średnia jak dzwon', text: `średnia z ${sessionsText} ma rozkład bliski dzwonu: sesje Holu są bliskie dzwonu, a przy długim ogonie potrzeba dużo więcej sesji (zob. 6.3).` },
  ],
  steps,
  params,
  scene: authorScene,
  caption: (c) => (c.reached('swiat') ? 'Górny pas: sesje. Środkowy: średnie światów bez efektu. Dolny: dzwon w jednostkach z.' : `${sessionsText} Holu po poprawce na osi czasu klatki.`),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

export const PREDICT_WIDTHS = predictWidths.id;
