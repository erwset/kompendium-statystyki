/**
 * LEKCJA 8.I2 „Test log-rank” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.I2.md. Kroki 2–5 liczą log-rank ręcznie na stałych danych 8 + 8; wynik karty
 * (świat bez efektu, symulacja) dotyczy kohort 200 + 200 z ziarna.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, formula, normalNull, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import {
  ALPHA, BUILD_A, BUILD_B, DAY, DAY2, DEFAULT_SEED_I2, EXAMPLE_DAY, NULL_RESAMPLES, N_COHORT, STREAM_COHORT, S_A, S_B, WINDOW_A, WINDOW_B,
  cohortData, cohortTest, countEvents, kmAt, lrTable, oeRatios, permutationZ, sheetCompare, twoSidedP, type Data, type Survival,
} from './model';
import { EVENT_DAYS, cohortIntro, cohortResult, smallScene, type SmallView } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

// ───────────────────────────── liczby małego przykładu (stałe) ─────────────────────────────

const ROWS = lrTable(S_A, S_B);
const r3 = (x: number): number => Number(x.toFixed(3));
export const SMALL = (() => {
  const O = ROWS.reduce((a, r) => a + r.eventsA, 0);
  const E = ROWS.reduce((a, r) => a + r.expectedA, 0);
  const V = ROWS.reduce((a, r) => a + r.variance, 0);
  const oB = countEvents(S_B);
  const z = (O - E) / Math.sqrt(V);
  return { O, E, V, sd: Math.sqrt(V), z, p: twoSidedP(z), oB, eB: oB + O - E, ratioA: O / E, ratioB: oB / (oB + O - E) };
})();
const daysList = (s: Survival): string => s.times.map((t, i) => `${fmtInt(t)}${s.events[i] === 1 ? '' : '+'}`).join(', ');
const ex = ROWS.find((r) => r.time === EXAMPLE_DAY)!;

// ───────────────────────────── liczby kohort (z danych) ─────────────────────────────

export function cohortNums(d: Data) {
  const r = cohortTest(d);
  const oe = oeRatios(d.a, d.b);
  const V = r.steps.find((s) => s.key === 'variance')!.value as number;
  const sh = sheetCompare(d.a, d.b);
  const km = [kmAt(d.a, DAY), kmAt(d.b, DAY), kmAt(d.a, DAY2), kmAt(d.b, DAY2)];
  return { r, oe, V, sh, km, excess: oe.oA - oe.eA };
}
const pct = (x: number): number => Math.round(x * 100);
const ppText = (a: number, b: number): string => fmtCount(Math.abs(pct(b) - pct(a)), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');

// ───────────────────────────── wzory ─────────────────────────────

const expectedFormulas = (): LiveFormula[] =>
  ROWS.map((r) =>
    formula(term(`oczekiwane w ${BUILD_A}, dzień ${fmtInt(r.time)}`, r.expectedA, 3, r.time === EXAMPLE_DAY ? 'przyklad' : 'oczekiwane'), [
      term('odeszli razem', r.eventsA + r.eventsB, 0), '×', term(`narażeni w ${BUILD_A}`, r.atRiskA, 0), '/', term('narażeni razem', r.atRiskA + r.atRiskB, 0),
    ]),
  );

function sumFormulas(): LiveFormula[] {
  const expr = (vals: number[], name: string, d: number): Array<string | ReturnType<typeof term>> =>
    vals.flatMap((v, k) => [...(k > 0 ? ['+'] : []), term(`${name}, dzień ${fmtInt(ROWS[k].time)}`, v, d)]);
  return [
    formula(term(`zaobserwowane w ${BUILD_A}`, SMALL.O, 0, 'zaobserwowane'), expr(ROWS.map((r) => r.eventsA), 'odeszli', 0)),
    formula(term(`oczekiwane w ${BUILD_A}`, SMALL.E, 3, 'oczekiwane'), expr(ROWS.map((r) => r3(r.expectedA)), 'oczekiwane', 3)),
    formula(term('nadwyżka', SMALL.O - SMALL.E, 3, 'nadwyzka'), [term('zaobserwowane', SMALL.O, 0), '−', term('oczekiwane', SMALL.E, 3)]),
  ];
}

function zFormulas(): LiveFormula[] {
  return [
    formula(term('wariancja nadwyżki', SMALL.V, 3), ROWS.flatMap((r, k) => [...(k > 0 ? ['+'] : []), term(`wariancja, dzień ${fmtInt(r.time)}`, r3(r.variance), 3)])),
    formula(term('typowy rozrzut nadwyżki', SMALL.sd, 3), ['pierwiastek z', term('wariancji', SMALL.V, 3)]),
    formula(term('z', SMALL.z, 2, 'z'), [term('nadwyżka', SMALL.O - SMALL.E, 3, 'nadwyzka'), '/', term('typowy rozrzut nadwyżki', SMALL.sd, 3)]),
    formula(term('wartość p', SMALL.p, 3, 'p'), [term('pole obu ogonów dzwonu dalej od zera niż z', SMALL.p, 3)], `Chi-kwadrat = z do kwadratu = ${fmtFixed(SMALL.z ** 2, 2)} przy 1 stopniu swobody daje to samo p.`),
  ];
}

function cohortFormulas(c: C): LiveFormula[] {
  const { oe, V, excess, r } = cohortNums(c.data);
  return [
    formula(term('nadwyżka', excess, 3, 'nadwyzka'), [term(`zaobserwowane w ${BUILD_A}`, oe.oA, 0), '−', term(`oczekiwane w ${BUILD_A}`, oe.eA, 3)]),
    formula(term('typowy rozrzut nadwyżki', Math.sqrt(V), 3), ['pierwiastek z', term('wariancji', V, 3)]),
    formula(term('z', r.statistic, 2, 'z'), [term('nadwyżka', excess, 3, 'nadwyzka'), '/', term('typowy rozrzut nadwyżki', Math.sqrt(V), 3)]),
  ];
}

/** Stosunki O/E z trzema miejscami — tak, jak stoją we wzorach; iloraz liczony z pokazanych liczb. */
const oe3 = (oe: { ratioA: number; ratioB: number }): { ra: number; rb: number } => ({ ra: r3(oe.ratioA), rb: r3(oe.ratioB) });

function effectFormulas(c: C): LiveFormula[] {
  const { oe, km } = cohortNums(c.data);
  const { ra, rb } = oe3(oe);
  return [
    formula(term(`stosunek O/E w ${BUILD_A}`, oe.ratioA, 3), [term('zaobserwowane', oe.oA, 0), '/', term('oczekiwane', oe.eA, 3)]),
    formula(term(`stosunek O/E w ${BUILD_B}`, oe.ratioB, 3), [term('zaobserwowane', oe.oB, 0), '/', term('oczekiwane', oe.eB, 3)]),
    formula(term(`ryzyko ${BUILD_B} względem ${BUILD_A}`, rb / ra, 3), [term(`stosunek O/E w ${BUILD_B}`, rb, 3), '/', term(`stosunek O/E w ${BUILD_A}`, ra, 3)]),
    formula(term(`różnica w dniu ${fmtInt(DAY)} (punkty procentowe)`, pct(km[1]) - pct(km[0]), 0), [term(`przetrwanie ${BUILD_B} (%)`, pct(km[1]), 0), '−', term(`przetrwanie ${BUILD_A} (%)`, pct(km[0]), 0)]),
  ];
}

// ───────────────────────────── predykcja w kroku 2 ─────────────────────────────

export const PREDICT_SMALL = '8.I2-p-mala-proba';
const predictSmall: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SMALL,
  title: `Czy ${fmtInt(S_A.times.length)} na ${fmtInt(S_B.times.length)} wystarczy?`,
  prompt: `Po ${fmtInt(S_A.times.length)} graczy z premiery każdego buildu. W ${BUILD_A} odeszło ${fmtInt(SMALL.O)}, w ${BUILD_B} — ${fmtInt(SMALL.oB)}; reszta jeszcze grała, gdy obserwacja się urwała. Czy ta różnica okaże się istotna (p < ${fmtFixed(ALPHA, 2)})?`,
  input: {
    type: 'choice',
    options: [
      { id: 'tak', text: `Tak — ${fmtInt(SMALL.O)} odejść wobec ${fmtInt(SMALL.oB)} to wyraźna przewaga ${BUILD_B}.` },
      { id: 'nie', text: 'Nie — przy tak małych grupach podobna różnica łatwo wychodzi z samego przypadku.' },
      { id: 'pol', text: `Nie da się policzyć, bo część graczy ${BUILD_B} jeszcze gra.` },
    ],
  },
  hints: [
    'Pomyśl, ile odejść musiałoby się „przesunąć” między grupami, żeby różnica zniknęła.',
    'Przy tak małych grupach jedno odejście w tę lub w drugą stronę zmienia obraz bardzo mocno.',
    'Test policzymy w kroku z miarą z: nadwyżka odejść w jednej grupie podzielona przez jej typowy rozrzut.',
  ],
  explanation: 'Mała próba daje szeroki rozrzut nadwyżki — nawet duża różnica krzywych nie przekracza granicy istotności.',
  revealAt: 'z-p',
  reveal: (answer) => {
    const ok = answer === 'nie';
    const comment =
      answer === 'tak'
        ? `Kusi, bo odejść jest wyraźnie więcej w ${BUILD_A}. Ale przy ${fmtInt(S_A.times.length + S_B.times.length)} graczach taka nadwyżka mieści się w przypadku: z = ${fmtFixed(SMALL.z, 2)}, p = ${fmtP(SMALL.p)}.`
        : answer === 'pol'
          ? `Da się — log-rank w każdym dniu patrzy tylko na narażonych, więc urwani nie przeszkadzają. Wynik: p = ${fmtP(SMALL.p)}, czyli różnica mieści się w przypadku.`
          : `Tak: z = ${fmtFixed(SMALL.z, 2)}, p = ${fmtP(SMALL.p)}. To brak dowodu, nie dowód braku różnicy.`;
    return { truthText: `p = ${fmtP(SMALL.p)}`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'nie', wrong: 'tak' },
};

// ───────────────────────────── scena ─────────────────────────────

const LAST_DAY = EVENT_DAYS[EVENT_DAYS.length - 1];
function smallView(c: C): SmallView | null {
  switch (c.stepId) {
    case 'maly': return { cut: null, km: 1, bars: 0, excess: 0 };
    case 'oczekiwane': return { cut: LAST_DAY, km: 0, bars: EVENT_DAYS.length, excess: 0 };
    case 'suma':
    case 'z-p': return { cut: null, km: 0, bars: EVENT_DAYS.length, excess: 1 };
    default: return null;
  }
}
function curtainFrame(t: number): SmallView {
  const n = EVENT_DAYS.length;
  const k = Math.min(n - 1, Math.floor(t * n));
  const local = t * n - k;
  const from = k === 0 ? 0 : EVENT_DAYS[k - 1];
  return { cut: lerp(from, EVENT_DAYS[k], ease(phase(local, 0, 0.45))), km: 1 - phase(t, 0, 0.08), bars: k + phase(local, 0.45, 1), excess: 0 };
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const { sh } = cohortNums(c.data);
      const [dA, dB] = [countEvents(c.data.a), countEvents(c.data.b)];
      return `Arkusz liczy odsetek odeszłych: w ${BUILD_A} ${fmtInt(dA)} / ${fmtInt(N_COHORT)} = ${fmtPct(sh.leftA, 1)}, w ${BUILD_B} ${fmtInt(dB)} / ${fmtInt(N_COHORT)} = ${fmtPct(sh.leftB, 1)}. Ale ${BUILD_B} obserwowaliśmy ${fmtInt(WINDOW_B)} dni, a ${BUILD_A} — ${fmtInt(WINDOW_A)}. Urwanych (jeszcze grających w dniu eksportu) jest w ${BUILD_B} ${fmtInt(N_COHORT - dB)}, w ${BUILD_A} ${fmtInt(N_COHORT - dA)}.`;
    },
    why: 'Gracz, którego obserwujemy krócej, ma mniej czasu, żeby odejść. Porównanie odsetków przy różnych oknach jest z góry przechylone na korzyść młodszego buildu. Potrzebny test, który w każdej chwili porównuje tylko tych, którzy jeszcze grają.',
    formulas: (c) => {
      const { sh } = cohortNums(c.data);
      return [
        formula(term(`odsetek odeszłych ${BUILD_A}`, sh.leftA, 3), [term('odeszli', countEvents(c.data.a), 0), '/', term('gracze', N_COHORT, 0)]),
        formula(term(`odsetek odeszłych ${BUILD_B}`, sh.leftB, 3), [term('odeszli', countEvents(c.data.b), 0), '/', term('gracze', N_COHORT, 0)]),
      ];
    },
  },
  {
    id: 'maly',
    stage: 'miara',
    title: `Mały przykład: ${fmtInt(S_A.times.length)} + ${fmtInt(S_B.times.length)}`,
    predict: predictSmall,
    what: `Zanim policzymy kohorty, ręcznie przejdziemy test na ${fmtInt(S_A.times.length)} + ${fmtInt(S_B.times.length)} graczach z pierwszego dnia premiery. Dni do odejścia („+” = obserwacja urwana): ${BUILD_A}: ${daysList(S_A)}; ${BUILD_B}: ${daysList(S_B)}. Kulka to odejście, pionowa kreska — urwanie. [[krzywa Kaplana–Meiera|Krzywe Kaplana–Meiera]] (zob. 8.I1): po ${fmtInt(DAY)} dniach zostaje ${fmtPct(kmAt(S_A, DAY))} graczy ${BUILD_A} i ${fmtPct(kmAt(S_B, DAY))} graczy ${BUILD_B}.`,
    why: `Krzywa ${BUILD_B} leży wyżej. Pytanie testu: czy tak duża przewaga mogłaby wyjść z samego przypadku przy ${fmtInt(S_A.times.length + S_B.times.length)} graczach.`,
  },
  {
    id: 'oczekiwane',
    stage: 'miara',
    title: 'Oczekiwane odejścia dzień po dniu',
    what: `Sceptyk mówi: „build nie ma znaczenia”. Wtedy odejście danego dnia trafia do ${BUILD_A} z szansą równą udziałowi ${BUILD_A} wśród [[narażeni|narażonych]]. Dzień ${fmtInt(EXAMPLE_DAY)}: narażonych ${fmtInt(ex.atRiskA)} w ${BUILD_A} i ${fmtInt(ex.atRiskB)} w ${BUILD_B}, odeszło ${fmtInt(ex.eventsA + ex.eventsB)}, więc oczekiwane w ${BUILD_A} = odeszli razem × narażeni w ${BUILD_A} / narażeni razem = ${fmtInt(ex.eventsA + ex.eventsB)} × ${fmtInt(ex.atRiskA)} / ${fmtInt(ex.atRiskA + ex.atRiskB)} = ${fmtFixed(ex.expectedA, 3)}. To [[liczebność oczekiwana]] z tabeli 2 × 2 (zob. 8.B11), tylko liczona w każdym dniu osobno.`,
    why: 'Każdy dzień porównuje tylko tych, którzy jeszcze grają. Gracz urwany po kilku dniach liczy się, dopóki go widzimy, potem znika z obu stron rachunku — krótsze okno obserwacji przestaje przeszkadzać.',
    formulas: expectedFormulas,
    animate: {
      duration: 6,
      lead: 'Kurtyna zatrzymuje się w każdym dniu z odejściem; obok rośnie słupek odejść i słupek oczekiwanych.',
      frame: (_prev, _next, t) => smallScene(curtainFrame(t)),
    },
    emphasize: () => ['przyklad', 'oczekiwane'],
  },
  {
    id: 'suma',
    stage: 'miara',
    title: 'Suma: zaobserwowane kontra oczekiwane',
    what: `Zaobserwowane w ${BUILD_A} = ${ROWS.map((r) => fmtInt(r.eventsA)).join(' + ')} = ${fmtInt(SMALL.O)}. Oczekiwane w ${BUILD_A} = ${ROWS.map((r) => fmtFixed(r.expectedA, 3)).join(' + ')} = ${fmtFixed(SMALL.E, 3)}. Nadwyżka = ${fmtInt(SMALL.O)} − ${fmtFixed(SMALL.E, 3)} = ${fmtFixed(SMALL.O - SMALL.E, 3)}.`,
    why: `Jedna liczba: o ile więcej graczy ${BUILD_A} odeszło, niż „powinno”, gdyby build nie miał znaczenia. Linia na scenie zbiera tę nadwyżkę dzień po dniu.`,
    formulas: sumFormulas,
    emphasize: () => ['nadwyzka'],
  },
  {
    id: 'z-p',
    stage: 'miara',
    title: 'Miara z i wartość p',
    what: `Nadwyżka sama skacze od losowania do losowania. Jej wariancja to suma dziennych wariancji: odeszli razem × (narażeni w ${BUILD_A} / narażeni razem) × (narażeni w ${BUILD_B} / narażeni razem) × (narażeni razem − odeszli razem) / (narażeni razem − 1); razem ${fmtFixed(SMALL.V, 3)}, pierwiastek ${fmtFixed(SMALL.sd, 3)}. z = nadwyżka / pierwiastek z wariancji = ${fmtFixed(SMALL.O - SMALL.E, 3)} / ${fmtFixed(SMALL.sd, 3)} = ${fmtFixed(SMALL.z, 2)}; p dwustronne = ${fmtP(SMALL.p)}. Cały ten rachunek to [[test log-rank]] (log-rank test).`,
    why: `Stosunek zaobserwowanych do oczekiwanych wynosi ${fmtFixed(SMALL.ratioA, 2)} w ${BUILD_A} i ${fmtFixed(SMALL.ratioB, 2)} w ${BUILD_B} — różnica duża, a jednak p > ${fmtFixed(ALPHA, 2)}. Przy ${fmtInt(S_A.times.length + S_B.times.length)} graczach to brak dowodu, nie dowód braku (pułapka 2).`,
    formulas: zFormulas,
    emphasize: () => ['nadwyzka', 'z', 'p'],
  },
  {
    id: 'kohorty',
    stage: 'swiat',
    title: `Pełne kohorty ${fmtInt(N_COHORT)} + ${fmtInt(N_COHORT)}`,
    what: (c) => {
      const { oe, V, excess, r } = cohortNums(c.data);
      return `Ta sama maszyna na kohortach: zaobserwowane w ${BUILD_A} ${fmtInt(oe.oA)}, oczekiwane ${fmtFixed(oe.eA, 3)}, nadwyżka ${fmtFixed(excess, 3)}, wariancja ${fmtFixed(V, 3)}, więc z = ${fmtFixed(r.statistic, 2)}. W świecie bez różnicy ([[hipoteza zerowa]]) z skakałoby jak dzwon standardowy; pole obu ogonów dalej od zera to [[wartość p]] = ${fmtP(r.pValue)}.`;
    },
    why: (c) => {
      const { r } = cohortNums(c.data);
      return r.pValue < ALPHA
        ? `Przy ${fmtInt(N_COHORT)} graczach na grupę taka nadwyżka już rzadko wychodzi z przypadku (p < ${fmtFixed(ALPHA, 2)}).`
        : `W tym losowaniu nawet ${fmtInt(N_COHORT)} graczy na grupę nie wystarczyło (p ≥ ${fmtFixed(ALPHA, 2)}) — zmień ziarno i porównaj.`;
    },
    formulas: cohortFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const { oe, km } = cohortNums(c.data);
      return `Stosunek zaobserwowanych do oczekiwanych (O/E): ${BUILD_A} ${fmtFixed(oe.ratioA, 2)}, ${BUILD_B} ${fmtFixed(oe.ratioB, 2)}. W tym losowaniu ryzyko odejścia w ${BUILD_B} to ok. ${fmtFixed(oe3(oe).rb / oe3(oe).ra, 2)} ryzyka w ${BUILD_A}. Z krzywych: po ${fmtInt(DAY)} dniach zostaje ${fmtPct(km[1])} graczy ${BUILD_B} i ${fmtPct(km[0])} graczy ${BUILD_A}, po ${fmtInt(DAY2)} dniach ${fmtPct(km[3])} i ${fmtPct(km[2])}.`;
    },
    why: (c) => {
      const { km, r } = cohortNums(c.data);
      const head = r.pValue < ALPHA ? 'p mówi tylko, że krzywe się różnią.' : 'W tym losowaniu p nie wykazało różnicy, ale wielkość efektu i tak należy do raportu.';
      const diff = pct(km[1]) - pct(km[0]);
      const tail = diff === 0 ? 'po tygodniu krzywe stoją na tym samym poziomie' : `po tygodniu ${ppText(km[0], km[1])} na korzyść ${diff > 0 ? BUILD_B : BUILD_A}`;
      return `${head} Raport podaje, o ile: ${tail}.`;
    },
    formulas: effectFormulas,
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Log-rank mówi „krzywe różne”, ale nie „build spowodował”. Skład kohort i kształt przewagi sprawdzamy osobno.',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `[[tasowanie|Tasowanie]] etykiet buildów: ${fmtInt(sim.values.length)} razy losowo przestawiamy etykiety „${BUILD_A}/${BUILD_B}” między graczami (czas i odejście zostają) i liczymy z od nowa. Wyników co najmniej tak skrajnych jak nasz było ${fmtInt(sim.extreme)}, więc wartość p z symulacji to ok. ${fmtP(sim.pValue)} (wzór: ${fmtP(c.result.pValue)}).`;
    },
    why: `Symulacja nie potrzebuje wzoru na rozkład, ale ma własne założenie: przy braku różnicy etykieta nic nie mówi o graczu, także o długości jego obserwacji. Tu okna są różne (${fmtInt(WINDOW_A)} i ${fmtInt(WINDOW_B)} dni), więc po tasowaniu „gracz ${BUILD_B}” może mieć dłuższą obserwację, niż pozwala jego okno. Wynik tasowania jest tu tylko przybliżeniem. Zgodność z wzorem to dobry znak, ale nie dowód.`,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { r, km, sh } = cohortNums(c.data);
      const head = r.pValue < ALPHA
        ? `Gracze ${BUILD_B} zostają dłużej (z = ${fmtFixed(r.statistic, 2)}, p = ${fmtP(r.pValue)}): po tygodniu ${fmtPct(km[1])} zamiast ${fmtPct(km[0])}.`
        : `W tym losowaniu różnica krzywych mieści się w przypadku (p = ${fmtP(r.pValue)}); po tygodniu ${fmtPct(km[1])} wobec ${fmtPct(km[0])} — brak dowodu, nie dowód braku.`;
      return `${head} Arkusz (${fmtPct(sh.leftA, 1)} wobec ${fmtPct(sh.leftB, 1)} odeszłych) mieszał różnicę buildów z różnicą okien: ${BUILD_B} obserwowano ${fmtInt(WINDOW_B)} dni, ${BUILD_A} — ${fmtInt(WINDOW_A)}.`;
    },
    why: 'Czy to zasługa samouczka, wymaga sprawdzenia składu kohort (zob. 11.4; pułapka 1) i modelu z cechami graczy (zob. 8.I3).',
    formulas: (c) => cohortFormulas(c).slice(2),
    emphasize: () => ['wynik', 'z'],
  },
];

export default buildTestCard<Data>({
  id: '8.I2',
  title: 'Nowy samouczek — czy gracze zostają dłużej?',
  cardName: 'log-rank',
  level: 'rdzeń',
  requires: ['8.I1'],
  defaultSeed: DEFAULT_SEED_I2,
  question: (c) => {
    const { sh, km } = cohortNums(c.data);
    return `W buildzie ${BUILD_B} dodano nowy samouczek. Porównujemy ${fmtInt(N_COHORT)} nowych graczy z premiery ${BUILD_A} (obserwowanych do ${fmtInt(WINDOW_A)} dni) i ${fmtInt(N_COHORT)} z premiery ${BUILD_B} (do ${fmtInt(WINDOW_B)} dni, bo build jest młodszy). Arkusz: „w ${BUILD_A} odeszło **${fmtPct(sh.leftA, 1)}** nowych graczy, w ${BUILD_B} tylko **${fmtPct(sh.leftB, 1)}** — samouczek działa”. Krzywe Kaplana–Meiera (zob. 8.I1) też się rozchodzą: po ${fmtInt(DAY)} dniach zostaje ${fmtPct(km[0])} graczy ${BUILD_A} i ${fmtPct(km[1])} graczy ${BUILD_B}. Czy to różnica większa niż przypadek — i czy arkusz w ogóle porównuje to samo?`;
  },
  data: (env) => cohortData(env.seed, env.rng(STREAM_COHORT)),
  test: cohortTest,
  card: {
    pytanie: 'zostają dłużej?',
    dane: (c) => `${fmtInt(c.data.a.times.length)} + ${fmtInt(c.data.b.times.length)} graczy`,
    miara: { value: 'z = nadwyżka/rozrzut', at: 'z-p' },
    efekt: (c) => {
      const { oe } = cohortNums(c.data);
      return `O/E ${fmtFixed(oe.ratioA, 2)} i ${fmtFixed(oe.ratioB, 2)}`;
    },
  },
  nullDist: { ...normalNull({ domain: [-5, 5] }), showFrom: 'kohorty' },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet buildów',
    resamples: NULL_RESAMPLES,
    draw: drawPerData((d: Data) => permutationZ(d)),
    axis: 'null',
    lead: `Tasujemy etykiety „${BUILD_A}/${BUILD_B}” między graczami (czas i odejście zostają) i liczymy z od nowa.`,
  },
  assumptions: [
    { short: 'urwania niezależne', text: 'urwanie obserwacji nie zależy od ryzyka odejścia w żadnej grupie (zob. 8.I1);' },
    { short: 'ten sam skład kohort', text: 'kohorty są porównywalne — ten sam skład graczy; kohorty z różnych tygodni mogą się różnić (pułapka 1);' },
    { short: 'proporcjonalne ryzyka', text: 'przewaga jednej grupy jest podobna przez cały czas — [[proporcjonalne ryzyka]] (proportional hazards); gdy krzywe się krzyżują, test traci moc (zadanie 3).' },
  ],
  steps,
  scene: (c) => {
    if (c.reached('kohorty')) return cohortResult(c.data, cohortNums(c.data).oe);
    const v = smallView(c);
    return v ? smallScene(v) : cohortIntro(c.data);
  },
  caption: (c) =>
    c.reached('kohorty')
      ? 'Górny pas — krzywe przetrwania kohort; środkowy — odejścia zaobserwowane (pełny pasek) i oczekiwane (blady); dolny — świat bez różnicy.'
      : c.reached('maly')
        ? `Linie życia ${fmtInt(S_A.times.length)} + ${fmtInt(S_B.times.length)} graczy: niebieskie ${BUILD_A}, pomarańczowe ${BUILD_B}.`
        : 'Kohorty: odeszli (pełny pasek) i urwani (blady) oraz okna obserwacji.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
