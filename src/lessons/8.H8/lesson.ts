/**
 * LEKCJA 8.H8 „Test Rayleigha (kierunki)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.H8.md. Ten plik: kroki i wiersze karty; dane i rachunek — model.ts, kluczowy obraz — scene.ts.
 */
import { lerp, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, chi2Null, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { PredictTask } from '../../engine/types';
import { rayleighTest } from '../../stats/circular';
import {
  BOARD, DEMO_YAW, DF, N, RANDOM_COEF, RANDOM_SETS, RESAMPLES, angleDeg, boardVector, countAtLeast, countFront, countUp, lessonData, randomMeasure, randomWorld,
  type Data,
} from './model';
import { AZ0, AZ1, LESSON, LOOK0, S, dirParts, keyImage, onlyPane, type Look, type Pane } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { extraTasks, fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const f2 = (x: number): string => fmtFixed(x, 2);
const f3 = (x: number): string => fmtFixed(x, 3);
const FRONT = countFront(LESSON.vectors);
const UP = countUp(LESSON.vectors);
const MEAN_DIR = dirParts(S.yaw, S.pitch);
const OFF_BOARD = angleDeg(S.meanVector, boardVector());
/** Suma kątów graczy od tablicy zaokrąglona do pełnych stopni — średnia liczona z pokazanej sumy. */
const SUM_OFF_BOARD = Math.round(LESSON.vectors.reduce((a, v) => a + angleDeg(v, boardVector()), 0));
const AVG_OFF_BOARD = SUM_OFF_BOARD / N;
const R2 = S.rbar * S.rbar;
const SQRT_N = Math.sqrt(N);
const RANDOM_RBAR = RANDOM_COEF / SQRT_N;
const [SX, SY, SZ] = S.sum;
const DEFAULT_SEED = 1;
const SAMPLE_MEAN = randomWorld(makeEnv(DEFAULT_SEED, {})).mean;
const signed = (x: number): string => (x < 0 ? `−${f2(-x)}` : f2(x));

function lookOf(c: C): Look {
  const id = c.stepId;
  const rolled = c.reached('wypadkowa');
  const pane: Pane = id === null || id === 'dane' ? 'odczyt' : id === 'katy' ? 'katy' : id === 'wypadkowa' ? 'skala' : 'hist';
  const chainOn = id === 'wypadkowa' ? 1 : 0;
  return { ...LOOK0, az: rolled ? AZ1 : AZ0, chainT: rolled ? 1 : 0, chainOn, sum: chainOn, mean: rolled ? 1 : 0, random: c.reached('losowe') ? 1 : 0, panes: onlyPane(pane) };
}

// ───────────────────────────── predykcja w kroku „losowe” ─────────────────────────────

const predictRandom: PredictTask = {
  kind: 'predykcja',
  id: '8.H8-p-losowe',
  title: 'Jakie R̄ dają losowe kierunki',
  prompt: `Wyobraź sobie ${fmtCount(N, 'gracza', 'graczy', 'graczy')}, którzy patrzą w zupełnie losowe strony. **Ile wyniesie R̄ ich kierunków?** R̄ to 0, gdy strzałki znoszą się idealnie, i 1, gdy wszystkie wskazują to samo.`,
  input: { type: 'slider', min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Przy losowych kierunkach strzałki rozchodzą się we wszystkie strony, ale ich liczba jest skończona.',
    'Czy suma kilkudziesięciu losowych strzałek może wyjść dokładnie zerowa, czy raczej trochę nad zerem?',
    `Suma losowych strzałek błądzi jak łańcuch o ${fmtInt(N)} krokach; jej długość jest rzędu pierwiastka z liczby strzałek, więc R̄ to coś rzędu 1 / pierwiastek z ${fmtInt(N)}.`,
  ],
  explanation: 'Przy skończonej liczbie strzałek suma nigdy nie znosi się idealnie. R̄ losowych kierunków leży nad zerem i maleje wraz z liczbą graczy, jak 1 / pierwiastek z tej liczby.',
  reveal: (answer, _state, env) => {
    const w = randomWorld(env);
    const a = Number(answer);
    const d = Math.abs(a - w.mean);
    const verdict = a < 0.05 ? 'daleko' : d <= 0.04 ? 'trafione' : d <= 0.12 ? 'blisko' : 'daleko';
    const truthText = `${f2(w.mean)} (w tym losowaniu)`;
    const comment =
      a < 0.05
        ? `Zero dałoby tylko idealne znoszenie się strzałek, a przy ${fmtInt(N)} graczach prawie się nie zdarza. W ${fmtInt(RANDOM_SETS)} losowych zestawach średnie R̄ wyszło ${f2(w.mean)}; bez losowania wzór daje ${f2(RANDOM_COEF)} / ${f2(SQRT_N)} = ${f3(RANDOM_RBAR)}.`
        : verdict === 'trafione'
          ? `Dobre oko. Bez losowania wzór daje ${f2(RANDOM_COEF)} / ${f2(SQRT_N)} = ${f3(RANDOM_RBAR)}, a w tym losowaniu wyszło ${f3(w.mean)}.`
          : `W tym losowaniu średnie R̄ wyszło ${f3(w.mean)}; bez losowania wzór daje ${f2(RANDOM_COEF)} / ${f2(SQRT_N)} = ${f3(RANDOM_RBAR)}. Strzałki losowe nie znoszą się idealnie, ale też nie układają się w jedną stronę.`;
    return { truthText, verdict, comment };
  },
  samples: { correct: Math.round(SAMPLE_MEAN * 100) / 100, wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: () =>
      `Na scenie jest sfera kierunków. Jej środek to miejsce przekroczenia wejścia do Areny, a każda niebieska strzałka to jeden z ${fmtCount(N, 'gracza', 'graczy', 'graczy')} (każdy raz). Szary prostokąt to tablica: na wprost i ${fmtInt(BOARD.pitch)}° w górę. Środkowy pas pokazuje odczyt, który analityk zrobiłby odruchowo: ${fmtInt(FRONT)} z ${fmtInt(N)} graczy patrzy w przednią połowę, czyli w głąb Areny, a nie za siebie.`,
    why: 'Ten odczyt liczy tylko jedną z osi („przód czy tył”). Nie widzi, jak daleko od tablicy ktoś patrzy ani czy patrzy w górę. Potrzebna jest miara całego kierunku, w obu kątach naraz.',
    formulas: () => [formula(term('odsetek patrzących w przednią połowę', FRONT / N, 2), [term('liczba patrzących w przednią połowę', FRONT, 0), '/', term('liczba graczy', N, 0)])],
    emphasize: () => ['kierunki', 'tablica', 'odczyt'],
    caption: 'Środek sfery to wejście do Areny; niebieskie strzałki to gracze, szary prostokąt to tablica wyników.',
  },
  {
    id: 'katy',
    stage: 'miara',
    title: 'Dlaczego nie średnia kątów',
    what: () =>
      `Weźmy dwóch graczy, którzy patrzą do tyłu, na wyjście do Tunelu: jeden ${fmtInt(DEMO_YAW)}° w lewo od kierunku „na wprost”, drugi ${fmtInt(DEMO_YAW)}° w prawo. Średnia z liczb: (${fmtInt(DEMO_YAW)} + (−${fmtInt(DEMO_YAW)})) / 2 = 0°, czyli „na wprost”, odwrotnie niż obaj. Dodajmy za to strzałki. Ich składowe „na boki” mają przeciwne znaki i znoszą się, składowe „do tyłu” się dodają. Średnia strzałek wskazuje 180°, czyli do tyłu.`,
    why: `Kąt to punkt na kole ([[dane kołowe]]), nie liczba na prostej: ${fmtInt(DEMO_YAW)}° i −${fmtInt(DEMO_YAW)}° leżą obok siebie, tylko po różnych stronach „szwu” 180°. Dlatego kierunki dodajemy jako strzałki, a nie kąty.`,
    formulas: () => {
      const back = Math.cos(((180 - DEMO_YAW) * Math.PI) / 180);
      const side = Math.sin(((180 - DEMO_YAW) * Math.PI) / 180);
      return [
        formula(term('składowa „na boki” średniej strzałek', 0, 3), ['(', term('składowa „na boki” gracza 1', side, 3), '+', term('składowa „na boki” gracza 2', -side, 3), ')', '/', '2']),
        formula(term('składowa „do tyłu” średniej strzałek', back, 3), ['(', term('składowa „do tyłu” gracza 1', back, 3), '+', term('składowa „do tyłu” gracza 2', back, 3), ')', '/', '2']),
      ];
    },
    emphasize: () => ['katy'],
    caption: 'Widok z góry: „na wprost” u góry. Średnia liczb (szara, przerywana) wskazuje na wprost, średnia strzałek (fioletowa) do tyłu.',
  },
  {
    id: 'wypadkowa',
    stage: 'miara',
    title: 'Wypadkowa i R̄',
    what: () =>
      `Każdy kierunek zamieniamy na strzałkę o długości 1 z trzema składowymi: w prawo, w górę i do widza. Układamy kopie strzałek jedna za drugą, głową do ogona. Koniec łańcucha to suma strzałek: (${signed(SX)}; ${signed(SY)}; ${signed(SZ)}), przy czym minus „do widza” znaczy „w głąb Areny”.

Strzałka od początku do końca łańcucha to [[wypadkowa]] (resultant vector). Jej długość to pierwiastek z (${signed(SX)}² + ${signed(SY)}² + (${signed(SZ)})²) = ${f2(S.length)}. Dzielimy ją przez liczbę strzałek i dostajemy [[średnia długość wypadkowej|średnią długość wypadkowej]], w skrócie R̄ („er z kreską”; mean resultant length): ${f2(S.length)} / ${fmtInt(N)} = ${f3(S.rbar)}.

Kierunek wypadkowej to [[średni kierunek]]: ${MEAN_DIR.side} i ${MEAN_DIR.vert}. Tablica jest na wprost i ${fmtInt(BOARD.pitch)}° w górę, więc średni kierunek trafia prawie w nią.`,
    why: 'R̄ mówi, jak bardzo kierunki są skupione: 1, gdy wszyscy patrzą tak samo, 0, gdy strzałki się znoszą. Dzielenie przez liczbę strzałek daje skalę od 0 do 1, na której można porównać grupy różnej wielkości. Przy małej liczbie graczy R̄ wychodzi jednak nad zerem nawet bez żadnego skupienia; to pokaże następny krok.',
    formulas: () => [
      formula(term('długość sumy', S.length, 2, 'wypadkowa'), [
        'pierwiastek z (',
        { label: '(suma strzałek w prawo)²', value: SX, text: `${signed(SX)}²`, tag: 'wypadkowa' },
        '+',
        { label: '(suma strzałek w górę)²', value: SY, text: `${signed(SY)}²`, tag: 'wypadkowa' },
        '+',
        { label: '(suma strzałek do widza)²', value: SZ, text: `(${signed(SZ)})²`, tag: 'wypadkowa' },
        ')',
      ]),
      formula(term('R̄', S.rbar, 3, 'wypadkowa'), [term('długość sumy', S.length, 2, 'wypadkowa'), '/', term('liczba strzałek', N, 0)]),
    ],
    animate: {
      duration: 5,
      lead: 'Kopie strzałek wyruszają ze środka sfery i układają się jedna za drugą, a widok obraca się, żeby łańcuch było widać z boku.',
      frame: (_prev, next, t) => {
        const k = phase(t, 0, 0.15);
        return keyImage({ az: lerp(AZ0, AZ1, phase(t, 0, 0.3)), chainT: t, chainOn: 1, sum: phase(t, 0.85, 0.93), mean: phase(t, 0.93, 1), random: 0, panes: { odczyt: 0, katy: 1 - k, skala: k, hist: 0 } }, randomWorld(next.env));
      },
    },
    emphasize: () => ['lancuch', 'wypadkowa'],
    caption: 'Po prawej łańcuch kopii strzałek; fioletowa strzałka to ich suma. Przy sferze ta sama suma podzielona przez liczbę strzałek (R̄).',
  },
  {
    id: 'losowe',
    stage: 'swiat',
    title: 'Świat bez efektu: losowe kierunki',
    predict: predictRandom,
    what: (c) => {
      const w = randomWorld(c.env);
      return `Wyobrażamy sobie świat bez efektu ([[hipoteza zerowa]]): gracze patrzą w zupełnie losowe strony, każdy kierunek na sferze jednakowo prawdopodobny (zob. 4.17, [[losowy kierunek]]). Losujemy tak ${fmtInt(RANDOM_SETS)} zestawów po ${fmtInt(N)} strzałek i dla każdego liczymy R̄. W tym losowaniu średnie R̄ wyszło ${f2(w.mean)}, a ${fmtPct(0.95)} zestawów miało R̄ poniżej ${f2(w.q95)}. Druga sfera pokazuje jeden taki zestaw: R̄ = ${f2(w.exampleRbar)}.

Bez losowania: R̄ losowych kierunków to około ${f2(RANDOM_COEF)} / pierwiastek z liczby graczy = ${f2(RANDOM_COEF)} / ${f2(SQRT_N)} = ${f3(RANDOM_RBAR)}.`;
    },
    why: `Przy skończonej liczbie strzałek suma nigdy nie znosi się idealnie, więc R̄ losowych kierunków leży nad zerem. Nasze R̄ = ${f3(S.rbar)} trzeba porównać z tym rozkładem, a nie z zerem. W następnym kroku zamienimy to porównanie na jedną liczbę.`,
    formulas: () => [formula(term('R̄ losowych kierunków (wzór przybliżony)', RANDOM_RBAR, 3, 'losowe'), [term('stała wzoru', RANDOM_COEF, 2), '/', term('pierwiastek z liczby graczy', SQRT_N, 2)])],
    emphasize: () => ['losowe', 'wynik'],
    caption: 'Po prawej jeden losowy zestaw strzałek. Środkowy pas: R̄ losowych zestawów (jasnoniebieskie) i nasz wynik (fioletowa kreska).',
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p: test Rayleigha',
    what: (c) => {
      const w = randomWorld(c.env);
      const atLeast = countAtLeast(w, S.rbar);
      return `[[test Rayleigha]] (Rayleigh test) zamienia R̄ na wartość p. Sprawdza, czy kierunki mają wyróżniony zwrot, czyli jedną stronę, ku której skłaniają się częściej, niż dałby przypadek. Miara = 3 × liczba graczy × R̄² = 3 × ${fmtInt(N)} × ${fmtFixed(R2, 4)} = ${f2(c.result.statistic)} (trzy, bo suma ma trzy składowe; R̄² = ${f3(S.rbar)}² = ${fmtFixed(R2, 4)}).

Przy losowych kierunkach miara ma [[rozkład chi-kwadrat]] o ${DF} [[stopnie swobody|stopniach swobody]]. Pole ogona za wynikiem to [[wartość p]] = ${fmtP(c.result.pValue)}. Z losowych zestawów z poprzedniego kroku: ${fmtInt(atLeast)} z ${fmtInt(RANDOM_SETS)} miało R̄ co najmniej ${f3(S.rbar)}, w tym losowaniu ${fmtPct(atLeast / RANDOM_SETS, 1)}.`;
    },
    why: 'Wartość p to liczba, którą można zaraportować: mówi, jak często losowe kierunki dałyby R̄ co najmniej tak duże jak nasze. Nie mówi, jak silne jest skupienie, więc po niej trzeba jeszcze podać R̄.',
    formulas: (c) => [
      formula(term('miara', c.result.statistic, 2, 'wynik'), ['3', '×', term('liczba graczy', N, 0), '×', term('R̄ do kwadratu', R2, 4, 'wypadkowa')]),
      formula(term('wartość p', c.result.pValue, 3, 'wynik'), [term('pole rozkładu chi-kwadrat za wynikiem', c.result.pValue, 3, 'ogon')]),
    ],
    emphasize: () => ['wynik', 'ogon'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return '';
      return `Losujemy ${fmtInt(sim.values.length)} razy zestaw ${fmtInt(N)} całkiem losowych kierunków i liczymy dla każdego miarę 3 × liczba graczy × R̄², tak samo jak dla danych. Miara co najmniej tak duża jak nasza wypadła ${fmtInt(sim.extreme)} razy, więc wartość p z symulacji to w tym losowaniu ${fmtP(sim.pValue)} (wzór chi-kwadrat: ${fmtP(c.result.pValue)}).`;
    },
    why: 'Symulacja nie potrzebuje wzoru na rozkład chi-kwadrat, a daje ten sam wniosek ([[metoda monte carlo|metoda Monte Carlo]]). Nadal zakłada niezależne kierunki: jeden gracz, jedna strzałka.',
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: () =>
      `R̄ = ${f3(S.rbar)} to słabe skupienie na skali od 0 (strzałki się znoszą) do 1 (wszyscy patrzą tak samo). Średni kierunek trafia w tablicę (${fmtFixed(OFF_BOARD, 0)}° obok), ale pojedynczy gracz patrzy średnio ${fmtFixed(AVG_OFF_BOARD, 0)}° od niej; gdyby patrzyli losowo, byłoby to 90°.`,
    why: 'Wartość p mówi tylko, jak rzadko losowe kierunki dałyby takie skupienie. Wielkość efektu mówi, czy ma to znaczenie: tablica przyciąga wzrok części graczy, ale większość patrzy gdzie indziej. Rozrzut kierunków i porównanie dwóch grup kierunków to temat lekcji 12.9.',
    formulas: () => [
      formula(term('średni kąt gracza od tablicy [°]', AVG_OFF_BOARD, 0, 'tablica'), [term('suma kątów graczy od tablicy [°]', SUM_OFF_BOARD, 0, 'tablica'), '/', term('liczba graczy', N, 0)], 'Przy losowych kierunkach średni kąt od dowolnego punktu wynosi 90°.'),
    ],
    emphasize: () => ['wypadkowa', 'tablica'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) =>
      `Tak: wchodzący do Areny mają wyróżniony kierunek patrzenia w stronę tablicy (p = ${fmtP(c.result.pValue)}), ale skupienie jest słabe (R̄ = ${f3(S.rbar)}). Średni kierunek (${MEAN_DIR.side}, ${MEAN_DIR.vert}) trafia w tablicę, jednak w przednią połowę patrzy ${fmtInt(FRONT)} z ${fmtInt(N)} graczy, a w górę ${fmtInt(UP)}. Tablica przyciąga wzrok części graczy, nie wszystkich.`,
    why: 'Test mówi, że zwrot jest wyróżniony, ale nie wyjaśnia dlaczego: może go powodować sama tablica albo coś, co leży w tym samym kierunku. Raportuj razem p, R̄ i średni kierunek. Jednostką analizy jest gracz ([[jednostka analizy]]).',
    formulas: (c) => [formula(term('wartość p', c.result.pValue, 3, 'wynik'), [term('pole rozkładu chi-kwadrat za wynikiem', c.result.pValue, 3, 'ogon')])],
  },
];

const card = buildTestCard<Data>({
  id: '8.H8',
  title: 'Czy wchodzący do Areny patrzą na tablicę wyników?',
  cardName: 'Rayleigha (kierunki)',
  level: 'pogłębienie',
  requires: ['0.2', '4.17', '3.16', '7.1', '7.5'],
  defaultSeed: DEFAULT_SEED,
  question: () =>
    `Nad przeciwległym końcem Areny wisi tablica wyników: z wejścia z Tunelu widać ją na wprost i ${fmtInt(BOARD.pitch)}° w górę. Projektant poziomu pyta, czy gracze w ogóle na nią patrzą. Zapisano kierunek patrzenia ${fmtCount(N, 'gracza', 'graczy', 'graczy')} w chwili przekroczenia wejścia (każdy gracz raz). Strzałki rozchodzą się we wszystkie strony, a ${fmtInt(FRONT)} z ${fmtInt(N)} patrzy „w przednią połowę”. **Czy gracze patrzą częściej w jedną stronę, czy to przypadek, i jak silne jest skupienie?**`,
  data: () => lessonData(),
  test: (d) => ({ ...rayleighTest(d.vectors), df: DF }),
  card: {
    pytanie: 'patrzą na tablicę?',
    dane: `${fmtInt(N)} kierunków`,
    miara: `R̄ = ${f3(S.rbar)}`,
    swiat: { value: 'losowe kierunki', at: 'losowe' },
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'p' },
    efekt: `R̄ = ${f3(S.rbar)} (słabe)`,
  },
  nullDist: { ...chi2Null({ axisTitle: 'miara testu' }), statLabel: 'miara', showFrom: 'p', digits: 2 },
  simulation: {
    kind: 'permutation',
    name: 'losowe zestawy kierunków',
    resamples: RESAMPLES,
    axis: 'null',
    draw: (d, rng) => randomMeasure(rng, d.vectors.length),
    tails: 'greater',
    lead: `Losujemy zestawy ${fmtInt(N)} całkiem losowych kierunków i liczymy miarę od nowa: histogram rośnie na tle rozkładu chi-kwadrat.`,
    unit: ['zestaw', 'zestawy', 'zestawów'],
  },
  assumptions: [
    { short: 'jeden kierunek na gracza', text: 'każdy gracz daje jeden kierunek (chwila przekroczenia wejścia); kilka próbek jednego gracza to jedna strzałka powtórzona kilka razy, a test fałszywie alarmuje (zadanie 3);' },
    { short: 'jeden wyróżniony zwrot', text: 'szukamy jednej wyróżnionej strony: dwa przeciwne zwroty znoszą się w sumie i test ich nie widzi (pułapka 1);' },
    { short: 'kierunki w 3D', text: 'kierunek to dwa kąty, więc liczymy na sferze z trzema składowymi, a miara ma trzy stopnie swobody; rzut na samą podłogę to inna wersja (2D) i może zgubić część skupienia (zadanie 4).' },
  ],
  steps,
  scene: (c) => keyImage(lookOf(c), randomWorld(c.env)),
  caption: (c) => (c.reached('p') ? 'Górny pas: sfery kierunków; środkowy: R̄ losowych zestawów i nasz wynik; dolny: świat bez efektu.' : 'Górny pas: sfera kierunków; środkowy: pomocniczy rysunek kroku.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/** Szablon pisze w ściądze „liczba tasowań”, a tu losujemy zestawy kierunków (nie tasujemy) — poprawka wiersza (życzenie do szablonu). */
const lesson: typeof card = {
  ...card,
  sheet: { ...card.sheet, words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('liczba tasowań', 'liczba losowań') } : w)) },
};
export default lesson;
