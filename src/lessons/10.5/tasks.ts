import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { DEFAULT_SEED_X, DEFAULT_WORLD, HISTORY, HORIZON, POST_NO_CHANGE, SNAIVE_F, STREAM_WORLDS, WORLDS, Z_SHOWN, addWorlds, emptyWorlds, round, shareAtLeast, summaryOf, type WorldsResult } from './model';
import { makeEnv } from '../../engine/env';
import { CAM_SMALL as CAM, REGION_SMALL as REGION_FULL, Y_RANGE, chartActors } from './scene';

// ───────────────────────── zadanie 1: studium (Hol, czas ładowania) ─────────────────────────

export const Z1 = { forecast: 20.8, sigma: 0.7, week: 2, observed: 18.5 } as const;
const mult1 = Math.sqrt(Z1.week);
export const Z1_HALF = Z_SHOWN * Z1.sigma * mult1;
export const Z1_LOWER = Z1.forecast - Z1_HALF;
const Z1_NO_MULT = Z1.forecast - Z_SHOWN * Z1.sigma;
const Z1_TIMES = Z1.forecast - Z_SHOWN * Z1.sigma * Z1.week;

const z1a: NumericTask = {
  kind: 'liczbowe', id: '10.5-z1a', title: 'Dolna granica pasa', unit: 's',
  prompt: `Prognoza naiwna sezonowa na środę w drugim tygodniu po wdrożeniu wynosi ${fmtNum(Z1.forecast)} s, σ błędów tygodniowych ${fmtNum(Z1.sigma)} s. Ile wynosi dolna granica pasa 95% dla tej środy?`,
  answer: Z1_LOWER, tolerance: 0.03, answerText: `${fmtFixed(Z1_LOWER, 2)} s`,
  mistakes: [
    { value: Z1_NO_MULT, message: 'To pas pierwszego tygodnia. Środa leży w drugim tygodniu horyzontu, więc pas jest szerszy.' },
    { value: Z1_TIMES, message: 'Niepewność rośnie jak pierwiastek z numeru tygodnia horyzontu, nie jak sam numer.' },
  ],
  hints: [
    'Który to tydzień horyzontu? Od niego zależy mnożnik pasa.',
    `Połowa pasa: ${fmtNum(Z_SHOWN)} × ${fmtNum(Z1.sigma)} × ${fmtFixed(mult1, 3)} = ${fmtFixed(Z1_HALF, 2)} s.`,
    `dolna granica = prognoza − połowa pasa = ${fmtNum(Z1.forecast)} − ${fmtFixed(Z1_HALF, 2)} = ${fmtFixed(Z1.forecast - round(Z1_HALF, 2), 2)} s`,
  ],
  solution: [
    'mnożnik horyzontu = √(numer tygodnia horyzontu) = √2',
    `połowa pasa = ${fmtNum(Z_SHOWN)} × ${fmtNum(Z1.sigma)} × ${fmtFixed(mult1, 3)} = ${fmtFixed(Z1_HALF, 2)} s`,
    `dolna granica = ${fmtNum(Z1.forecast)} − ${fmtFixed(Z1_HALF, 2)} = ${fmtFixed(Z1.forecast - round(Z1_HALF, 2), 2)} s`,
  ],
  explanation: 'W drugim tygodniu prognoza stoi na wartości sprzed dwóch tygodni: metoda zakłada, że dochodzi drugi tydzień szumu, więc pas jest 1,41 raza (√2) szerszy niż w pierwszym.',
  samples: { correct: fmtFixed(Z1_LOWER, 2), wrong: fmtFixed(Z1_NO_MULT, 2) },
};

const z1b: ChoiceTask = {
  kind: 'wybor', id: '10.5-z1b', title: 'Co wynika z jednego dnia',
  prompt: `W tę środę zaobserwowano ${fmtNum(Z1.observed)} s. Co z tego wynika?`,
  options: [
    { id: 'sygnal', correct: true, text: 'Dzień jest poniżej pasa; w świecie bez zmiany zdarza się to w ok. 2,5% dni. To sygnał, ale o efekcie mówi dopiero średnia różnica ze wszystkich dni po zmianie.',
      why: 'Pas 95% zostawia po 2,5% zwykłych dni z każdej strony. Jeden dzień poniżej to wskazówka; wielkość efektu daje średnia różnica obserwacja − prognoza.' },
    { id: 'roznica', correct: false, text: `Build skrócił ładowanie o ${fmtNum(Z1.forecast - Z1.observed)} s.`,
      why: `Kusi, bo ${fmtNum(Z1.forecast)} − ${fmtNum(Z1.observed)} = ${fmtNum(Z1.forecast - Z1.observed)}. Ale to jeden dzień, a sam szum tego dnia sięga ±${fmtFixed(Z1_HALF, 1)} s.` },
    { id: 'pewnosc', correct: false, text: 'Na 97,5% build działa.',
      why: 'Kusi, bo 100% − 2,5% = 97,5%. Ale 2,5% to szansa takiego dnia, gdy build nic nie zmienił, a nie szansa, że build działa (lekcje 2.7 i 7.2).' },
    { id: 'nic', correct: false, text: 'Wynik nic nie znaczy, bo 1 na 20 dni i tak wypada poza pas.',
      why: 'Kusi, bo fałszywe wyjścia się zdarzają. Ale poniżej pasa wypada tylko 1 na 40 zwykłych dni, a pozostałe dni po zmianie trzeba sprawdzić, nie zignorować.' },
  ],
  hints: [
    'Najpierw: czy dzień jest w pasie? Porównaj go z dolną granicą z poprzedniego etapu.',
    'Pas 95% zostawia na zewnątrz 5% zwykłych dni — po połowie z każdej strony.',
    `${fmtNum(Z1.observed)} < ${fmtFixed(Z1_LOWER, 2)}: dzień poniżej pasa. Bez zmiany zdarza się to w 2,5% dni; o efekcie mówi średnia ze wszystkich dni.`,
  ],
  explanation: 'Jeden dzień poza pasem to sygnał do sprawdzenia, nie pomiar efektu ani prawdopodobieństwo, że build działa.',
  samples: { correct: ['sygnal'], wrong: ['roznica'] },
};

const z1: Task = {
  kind: 'studium', id: '10.5-z1', title: 'Czas ładowania Holu po zmianie',
  intro: `Po wdrożeniu nowej wersji Holu sprawdzasz czas ładowania. Świat bez zmiany to prognoza naiwna sezonowa z ostatniego tygodnia historii; σ błędów „dzień − ten sam dzień tydzień wcześniej” wynosi ${fmtNum(Z1.sigma)} s.`,
  prompt: 'Czy obserwacja po zmianie wychodzi poza pas — i co z tego wynika?',
  hints: ['Najpierw policz pas, potem porównaj obserwację.', 'Pamiętaj o horyzoncie: który tydzień po wdrożeniu?', 'Pas = prognoza ± 1,96 × σ × √(numer tygodnia horyzontu).'],
  explanation: 'Pas rośnie z horyzontem; jeden dzień poza pasem to sygnał, a efekt mierzy średnia różnica ze wszystkich dni.',
  stages: [z1a, z1b],
};

// ───────────────────────── zadanie 2: predykcja na scenie ─────────────────────────

interface Z2State { worlds: WorldsResult }
const z2Demo: Demo<Z2State> = {
  params: [],
  init: (env: Env) => ({ worlds: addWorlds(emptyWorlds(HORIZON), env.rng(STREAM_WORLDS + 1), DEFAULT_WORLD, WORLDS) }),
  view: () => ({
    camera: CAM,
    actors: chartActors({
      history: HISTORY, horizon: HORIZON, forecast: SNAIVE_F, post: POST_NO_CHANGE, outside: summaryOf('snaive', true).outside, yRange: Y_RANGE, region: REGION_FULL,
      legend: { forecast: 'prognoza naiwna sezonowa', band: 'pas 95%' }, deployLabel: 'bez wdrożenia',
    }),
    caption: 'Jeden świat bez wdrożenia: ten sam szum, bez efektu.',
  }),
};
const verdict2 = (g: number, truth: number): 'trafione' | 'blisko' | 'daleko' => {
  if (g < 2 || Math.abs(g - 50) <= 5) return 'daleko';
  const d = Math.abs(g - truth);
  return d <= 5 ? 'trafione' : d <= 12 ? 'blisko' : 'daleko';
};
const BINOM_0 = 0.95 ** HORIZON, BINOM_2PLUS = 1 - BINOM_0 - HORIZON * 0.05 * 0.95 ** (HORIZON - 1);
const Z2_SAMPLE = 100 * shareAtLeast(z2Demo.init(makeEnv(DEFAULT_SEED_X, {})).worlds, 2);
const z2: PredictTask = {
  kind: 'predykcja', id: '10.5-z2', title: 'Fałszywe wyjścia parami',
  prompt: `Build nic nie zmienił — na scenie jeden taki świat. **W ilu światach na 100 co najmniej 2 z ${fmtInt(HORIZON)} dni wyjdą poza pas naiwny sezonowy (95%)?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)} na 100` },
  hints: [
    'Bez zmiany poza pas wypada średnio ok. pół dnia z 14.',
    'Większość światów nie ma żadnego dnia poza pasem; te, które mają, często mają ich kilka naraz.',
    `Dni po zmianie dzielą jedną prognozę: gdy ostatni tydzień historii był przypadkiem niski albo wysoki, wypadają razem. W symulacji wychodzi ok. ${fmtInt(Z2_SAMPLE)} na 100.`,
  ],
  explanation: `W symulacji ok. ${fmtInt(Z2_SAMPLE)} na 100. Gdyby dni były niezależne, co najmniej 2 wyjścia z ${fmtInt(HORIZON)} przy 5% zdarzałyby się w ok. ${fmtInt(100 * BINOM_2PLUS)} na 100 światów, a 0 wyjść w ${fmtInt(100 * BINOM_0)}; tu częściej nie ma żadnego wyjścia, bo pas drugiego tygodnia jest za szeroki, a gdy wyjścia są, chodzą parami, bo dni dzielą jedną prognozę.`,
  demo: z2Demo,
  reveal: (answer, state) => {
    const w = (state as Z2State).worlds, truth = 100 * shareAtLeast(w, 2), g = Number(answer), v = verdict2(g, truth);
    return {
      truthText: `${fmtNum(truth, 1)} na 100 (${fmtInt(w.worlds)} światów; 0 dni poza pasem w ${fmtPct(w.counts[0] / w.worlds)})`,
      verdict: v,
      comment: g < 2 ? 'Bez zmiany też coś wypada poza pas: pas 95% przepuszcza zwykłe wahania.'
        : 'Dni po zmianie dzielą jedną prognozę, więc wyjścia chodzą parami. Dlatego liczba dni poza pasem nie jest testem, tylko wskazówką.',
    };
  },
  samples: { correct: Math.round(Z2_SAMPLE), wrong: 0 },
};

// ───────────────────────── zadanie 3: dobierz metodę ─────────────────────────

const z3: MethodTask = {
  kind: 'dobierz-metode', id: '10.5-z3', title: 'Który świat bez zmiany',
  prompt: 'Do każdej sytuacji dobierz prognozę, która zbuduje najlepszy świat bez zmiany.',
  options: [
    { id: 'snaive', label: 'prognoza naiwna sezonowa' },
    { id: 'ets', label: 'wygładzanie wykładnicze z rytmem' },
    { id: 'ar', label: 'model autoregresyjny / średnia' },
    { id: 'naive', label: 'prognoza naiwna (jutro = dziś)' },
  ],
  scenarios: [
    { id: 'a', text: 'Dzienny czas klatki z wyraźnym weekendem, tylko 2 tygodnie historii.', correct: 'snaive',
      why: 'Rytm jest, ale tygodni za mało, żeby go uśredniać. Naiwna sezonowa zna rytm od razu; jej pas rośnie skokami co tydzień.' },
    { id: 'b', text: 'Dzienna liczba sesji z rytmem tygodniowym, 3 miesiące historii.', correct: 'ets',
      why: 'Wiele tygodni pozwala uśrednić rytm i poziom: prognoza spokojniejsza, σ mniejsze, pas węższy od naiwnej sezonowej.' },
    { id: 'c', text: 'Minutowy czas klatki bez rytmu, który po wahnięciach wraca do poziomu.', correct: 'ar',
      why: 'Szereg ma poziom, do którego wraca: prognoza zbliża się do średniej, a pas po kilku krokach staje.' },
    { id: 'd', text: 'Liczba aktywnych graczy w Galerii, która błądzi bez stałego poziomu (lekcja 10.4).', correct: 'naive',
      why: 'Szereg błądzący nie wraca do średniej: najlepsza prognoza to ostatnia wartość, a pas rośnie jak pierwiastek z horyzontu.' },
  ],
  hints: [
    'Zapytaj o każdą sytuację: czy jest rytm? czy szereg wraca do poziomu?',
    'Rytm + mało tygodni → najprostsza metoda z rytmem; rytm + dużo tygodni → metoda, która uśrednia.',
    'a — naiwna sezonowa; b — wygładzanie z rytmem; c — autoregresyjny; d — naiwna.',
  ],
  explanation: 'Metoda to założenie o świecie: rytm wymaga prognozy z rytmem, powrót do poziomu — pasa, który staje, błądzenie — pasa rosnącego bez końca.',
  samples: { correct: { a: 'snaive', b: 'ets', c: 'ar', d: 'naive' }, wrong: { a: 'ets', b: 'snaive', c: 'naive', d: 'ar' } },
};

// ───────────────────────── zadanie 4: znajdź błąd ─────────────────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '10.5-z4', title: 'Raport o buildzie',
  context: 'Analityk ocenia wpływ buildu na czas klatki w Arenie, porównując 14 dni po wdrożeniu z prognozą.',
  prompt: 'Wskaż błędne zdania raportu.',
  segments: [
    { id: 's1', text: 'Prognozę zbudowałem na 6 tygodniach sprzed wdrożenia.', isError: false, why: 'Dobrze: świat bez zmiany powstaje wyłącznie z historii sprzed zmiany.' },
    { id: 's2', text: 'Pas naiwny sezonowy ma w drugim tygodniu tę samą szerokość co w pierwszym.', isError: true, why: 'Metoda zakłada, że w drugim tygodniu dochodzi drugi tydzień szumu: pas jest √2 ≈ 1,41 raza szerszy.' },
    { id: 's3', text: 'Dopasowałem metodę na danych z obu okresów, przed i po, żeby było więcej danych.', isError: true, why: 'Prognoza świata bez zmiany nie może widzieć danych po zmianie — efekt wsiąka w prognozę i znika z porównania.' },
    { id: 's4', text: 'Wszystkie 14 dni są poniżej prognozy, średnio o 1,5 ms.', isError: false, why: 'Dobrze: kierunek wszystkich dni i średnia różnica to właściwy opis efektu (przedział do niej — lekcja 11.7).' },
  ],
  correctReasoning: 'Prognozę dopasowujemy tylko na historii sprzed wdrożenia; pas rośnie z horyzontem (w drugim tygodniu 1,41 raza, czyli √2, szerszy); efekt opisuje średnia różnica obserwacja − prognoza ze wszystkich dni.',
  hints: [
    'Co dzieje się z niepewnością, im dalej w przyszłość?',
    'Skąd ma się wziąć świat *bez* zmiany, jeśli metoda widziała dni ze zmianą?',
    'Błędne: s2 (pas w 2. tygodniu 1,41 raza, czyli √2, szerszy) i s3 (prognoza tylko z historii przed zmianą).',
  ],
  explanation: 'Dwa błędy: pas nie rośnie z horyzontem (s2) i prognoza widziała dane po zmianie (s3).',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

// ───────────────────────── zadanie 5: liczbowe ─────────────────────────

export const Z5 = { sigma: 0.7, week: 3 } as const;
const mult5 = Math.sqrt(Z5.week);
export const Z5_HALF = Z_SHOWN * Z5.sigma * mult5;
const z5Base = Z_SHOWN * Z5.sigma;
const z5: NumericTask = {
  kind: 'liczbowe', id: '10.5-z5', title: 'Pas w trzecim tygodniu', unit: 'ms',
  prompt: `Prognoza naiwna sezonowa, σ = ${fmtNum(Z5.sigma)} ms. Ile wynosi połowa szerokości pasa 95% dla dnia w trzecim tygodniu horyzontu?`,
  answer: Z5_HALF, tolerance: 0.02, answerText: `${fmtFixed(Z5_HALF, 2)} ms`,
  mistakes: [
    { value: Z_SHOWN * Z5.sigma * Z5.week, message: 'Pas rośnie jak pierwiastek z numeru tygodnia horyzontu, nie jak sam numer.' },
    { value: z5Base, message: 'To pas pierwszego tygodnia. Brakuje mnożnika horyzontu.' },
  ],
  hints: [
    'Który to tydzień horyzontu, jeśli dni 1–7 po wdrożeniu to tydzień pierwszy? Od tego zależy mnożnik.',
    `Numer tygodnia horyzontu: ${fmtInt(Z5.week)}; √${fmtInt(Z5.week)} = ${fmtFixed(mult5, 3)}.`,
    `${fmtFixed(z5Base, 3)} × ${fmtFixed(mult5, 3)} = ${fmtFixed(round(z5Base, 3) * round(mult5, 3), 2)} ms`,
  ],
  solution: [
    `połowa pasa = 1,96 × σ × √(numer tygodnia horyzontu) = ${fmtNum(Z_SHOWN)} × ${fmtNum(Z5.sigma)} × ${fmtFixed(mult5, 3)} = ${fmtFixed(Z5_HALF, 2)} ms`,
  ],
  explanation: 'Metoda zakłada, że dochodzą trzy tygodnie szumu: wariancja 3 razy większa, rozrzut √3 ≈ 1,73 raza większy niż w pierwszym tygodniu.',
  samples: { correct: fmtFixed(Z5_HALF, 2), wrong: fmtFixed(z5Base, 2) },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
