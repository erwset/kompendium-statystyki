/**
 * Lekcja 8.I2 — zadania: trzy stałe (policz nadwyżkę ręcznie, znajdź błąd, złam proporcjonalne ryzyka)
 * oraz predykcja „dłuższe okno” i dobór metody.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, stepOf, type FixedTasks } from '../../engine/testCard';
import type { Demo, LabelItem, MethodTask, PredictTask, Task } from '../../engine/types';
import { logRankTest } from '../../stats/survival';
import {
  BUILD_A, BUILD_B, CROSS_DAYS, DAY, DAY2, DEFAULT_SEED_I2, EARLY, EARLY_DAY, LATE_DAY, MISS_THRESHOLD, M_VALUES, RISK_B, STREAM_COHORT, STREAM_TASK3,
  TASK3_WINDOW, TASK3_WORLDS, WINDOW_A, WINDOW_B, cohortData, kmAt, missRates, observeGroup, sheetCompare, trueSurvival, type Survival,
} from './model';
import { kmPanel } from './scene';

// ───────────────────────────── stałe 1: policz nadwyżkę ─────────────────────────────

/** Dane zadania 1: trzy dni z odejściem (2, 4, 6); A — 5 graczy, B — 5 graczy. */
export const Z1_A: Survival = { times: [2, 4, 6, 7, 8], events: [1, 1, 1, 0, 0] };
export const Z1_B: Survival = { times: [4, 7, 8, 9, 10], events: [1, 0, 0, 0, 0] };
const z1r = logRankTest(Z1_A.times, Z1_A.events, Z1_B.times, Z1_B.events);
const Z1_O = stepOf(z1r, 'observedA');
const Z1_E = stepOf(z1r, 'expectedA');
export const Z1_ANSWER = Z1_O - Z1_E;
const Z1_ROWS = (z1r.details as { table: Array<{ time: number; atRiskA: number; atRiskB: number; eventsA: number; eventsB: number; expectedA: number }> }).table;
const rowText = (r: (typeof Z1_ROWS)[number]): string => `Dzień ${fmtInt(r.time)}: narażeni A ${fmtInt(r.atRiskA)}, B ${fmtInt(r.atRiskB)}; odeszli A ${fmtInt(r.eventsA)}, B ${fmtInt(r.eventsB)}`;
const expText = (r: (typeof Z1_ROWS)[number]): string => `${fmtInt(r.eventsA + r.eventsB)} × ${fmtInt(r.atRiskA)} / ${fmtInt(r.atRiskA + r.atRiskB)} = ${fmtFixed(r.expectedA, 4)}`;
const Z1_HALF = Z1_O - Z1_ROWS.reduce((a, r) => a + (r.eventsA + r.eventsB) / 2, 0);
const Z1_ONE = Z1_O - Z1_ROWS.reduce((a, r) => a + (1 * r.atRiskA) / (r.atRiskA + r.atRiskB), 0);

const byHand = byHandTask({
  id: '8.I2-z1',
  title: 'Policz nadwyżkę odejść ręcznie',
  prompt: `Trzy dni z odejściem. ${Z1_ROWS.map(rowText).join('. ')}. Policz nadwyżkę zaobserwowanych odejść nad oczekiwanymi w grupie A.`,
  result: z1r,
  answer: Z1_ANSWER,
  digits: 2,
  tolerance: 0.02,
  solution: [
    'oczekiwane w A (każdego dnia) = odeszli razem × narażeni w A / narażeni razem',
    ...Z1_ROWS.map((r) => `dzień ${fmtInt(r.time)}: ${expText(r)}`),
    `oczekiwane razem = ${Z1_ROWS.map((r) => fmtFixed(r.expectedA, 4)).join(' + ')} = ${fmtFixed(Z1_E, 4)}`,
    `nadwyżka = zaobserwowane − oczekiwane = ${fmtInt(Z1_O)} − ${fmtFixed(Z1_E, 4)} = ${fmtFixed(Z1_ANSWER, 4)}`,
  ],
  mistakes: [
    { value: Z1_HALF, message: 'Oczekiwane policzone jako połowa odejść każdego dnia — a narażonych w A i B jest różnie. Udział A to narażeni w A / narażeni razem.' },
    { value: Z1_O, message: 'To same zaobserwowane odejścia. Brakuje odjęcia oczekiwanych.' },
    { value: Z1_ONE, message: 'Jeden z dni ma dwa odejścia razem — oczekiwane trzeba pomnożyć przez liczbę wszystkich odejść tego dnia.' },
  ],
  hints: [
    'Każdego dnia osobno: ile odejść „należy się” grupie A, gdyby grupy się nie różniły.',
    `Oczekiwane w A: ${Z1_ROWS.map((r) => fmtFixed(r.expectedA, 4)).join(' + ')}.`,
    `Nadwyżka = ${fmtInt(Z1_O)} − ${fmtFixed(Z1_E, 4)} = ${fmtFixed(Z1_ANSWER, 4)}.`,
  ],
  explanation: 'Oczekiwane dzielą odejścia każdego dnia proporcjonalnie do liczby narażonych w grupach. Dzień z dwoma odejściami wnosi dwa razy więcej oczekiwanych.',
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const DEF = cohortData(DEFAULT_SEED_I2, makeEnv(DEFAULT_SEED_I2, {}).rng(STREAM_COHORT));
const DEF_SHEET = sheetCompare(DEF.a, DEF.b);

const findError = findErrorTask({
  id: '8.I2-z2',
  context: `Notatka analityka o samouczku w ${BUILD_B} (kohorty z premier ${BUILD_A} i ${BUILD_B}).`,
  segments: [
    {
      text: `Porównałem odsetek odeszłych: ${fmtPct(DEF_SHEET.leftA, 1)} w ${BUILD_A} i ${fmtPct(DEF_SHEET.leftB, 1)} w ${BUILD_B}, test dwóch odsetków p ${DEF_SHEET.p < 0.001 ? '< 0,001' : `= ${fmtP(DEF_SHEET.p)}`}.`,
      isError: true,
      why: `Okna obserwacji są różne (${fmtInt(WINDOW_A)} i ${fmtInt(WINDOW_B)} dni): w ${BUILD_B} więcej graczy jest urwanych, więc odsetek odeszłych jest z góry niższy.`,
    },
    { text: `Log-rank liczy w każdym dniu tylko narażonych, więc krótsze okno ${BUILD_B} nie przechyla wyniku.`, isError: false, why: 'Tak: urwany gracz znika z rachunku po swoim ostatnim dniu, w obu grupach tak samo.' },
    { text: 'Log-rank istotny, więc samouczek wydłużył grę.', isError: true, why: 'Test porównuje kohorty. Kohorty z różnych tygodni mogą różnić się składem graczy — test nie mówi o przyczynie.' },
    { text: `Obok p podaję odsetki z krzywych w dniu ${fmtInt(DAY)} i stosunki O/E.`, isError: false, why: 'Dobrze: to wielkość efektu, której samo p nie mówi.' },
  ],
  correctReasoning: `Porównaj krzywe log-rankiem (nie odsetkiem odeszłych przy różnych oknach), podaj odsetki z krzywych w ustalonym dniu i stosunki O/E, a wniosek o przyczynie odłóż do sprawdzenia składu kohort.`,
  hints: [
    'Co robi krótsze okno obserwacji z odsetkiem odeszłych?',
    'Co dokładnie porównuje log-rank: buildy czy grupy graczy?',
    'Błędne są zdania o odsetku odeszłych z arkusza i o przyczynie.',
  ],
  explanation: 'Odsetek odeszłych przy różnych oknach jest przechylony, a istotna różnica kohort nie dowodzi skutku buildu.',
});

// ───────────────────────────── stałe 3: złam proporcjonalne ryzyka ─────────────────────────────

const crossHz = (m: number) => ({ mult: 1, cross: m });
/** Odpowiedź zadania 3 (sprawdzona w teście na kilku ziarnach). */
export const M_ANSWER = M_VALUES[2];
const breakAssumption = breakAssumptionTask({
  id: '8.I2-z3',
  title: 'Złam proporcjonalne ryzyka',
  prompt: `Obie kohorty obserwujemy ${fmtInt(TASK3_WINDOW)} dni. W ${BUILD_B} przez pierwsze ${fmtInt(CROSS_DAYS)} dni ryzyko odejścia jest ${fmtNum(EARLY)} ryzyka ${BUILD_A} (samouczek pomaga), potem rośnie do wielokrotności „późny mnożnik”. Znajdź najmniejszy późny mnożnik, przy którym log-rank przeocza różnicę w ponad ${fmtPct(MISS_THRESHOLD)} światów — choć po ${fmtInt(EARLY_DAY)} dniach naprawdę zostaje ${fmtPct(trueSurvival(EARLY_DAY, crossHz(1)), 1)} graczy ${BUILD_B} wobec ${fmtPct(trueSurvival(EARLY_DAY), 1)} w ${BUILD_A}.`,
  param: { id: 'm', label: 'Późny mnożnik', values: M_VALUES, format: (v) => `× ${fmtFixed(v, 1)}` },
  rates: (env) => missRates(env.rng(STREAM_TASK3)),
  threshold: MISS_THRESHOLD,
  pick: 'smallest',
  expected: M_ANSWER,
  worlds: TASK3_WORLDS,
  rateName: 'przeoczenia (log-rank bez alarmu)',
  readouts: (m) => [
    { label: `naprawdę po ${fmtInt(EARLY_DAY)} dniach`, text: `${fmtPct(trueSurvival(EARLY_DAY), 1)} i ${fmtPct(trueSurvival(EARLY_DAY, crossHz(m)), 1)}` },
    { label: `naprawdę po ${fmtInt(LATE_DAY)} dniach`, text: `${fmtPct(trueSurvival(LATE_DAY), 1)} i ${fmtPct(trueSurvival(LATE_DAY, crossHz(m)), 1)}` },
  ],
  hints: [
    'Przy późnym mnożniku 1 przewaga trwa cały czas — test widzi ją prawie zawsze.',
    'Nadwyżka odejść w jednej grupie z wczesnych dni i niedobór z późnych sumują się, aż prawie się znoszą.',
    `Przy ${fmtNum(M_VALUES[1])} test wciąż często alarmuje, przy ${fmtNum(M_VALUES[M_VALUES.length - 1])} krzywe rozchodzą się w drugą stronę i alarmy wracają — odpowiedź leży między nimi; sprawdź po kolei każde ustawienie.`,
  ],
  explanation: `Gdy krzywe się krzyżują, log-rank sumuje dodatnie i ujemne nadwyżki, które się znoszą — mimo wyraźnej różnicy na początku (i odwrotnej na końcu) test milczy. Przy późnym mnożniku ${fmtNum(M_ANSWER)} po ${fmtInt(LATE_DAY)} dniach zostaje naprawdę ${fmtPct(trueSurvival(LATE_DAY, crossHz(M_ANSWER)), 1)} graczy ${BUILD_B} wobec ${fmtPct(trueSurvival(LATE_DAY), 1)} w ${BUILD_A}. Wtedy porównuj odsetki w ustalonym dniu (różnica przetrwania w jednym dniu) albo pole pod krzywą do ustalonego horyzontu.`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };

// ───────────────────────────── predykcja: dłuższe okno ─────────────────────────────

const LONG = WINDOW_A;
/** Oczekiwany odsetek odeszłych w arkuszu przy oknie w (dołączenia jednostajne): średnia z (1 − przetrwanie) po czasie obserwacji. */
function expectedLeft(w: number): number {
  const k = 2000;
  let s = 0;
  for (let i = 0; i < k; i++) s += 1 - trueSurvival(((i + 0.5) / k) * w, { mult: RISK_B, cross: null });
  return s / k;
}
interface WindowState {
  short: Survival;
  long: Survival;
  showLong: boolean;
}
const leftShare = (s: Survival): number => s.events.reduce((a, b) => a + b, 0) / s.times.length;
const CAM = flatCamera(14, 9, [0, 0.3, 0]);
const BAND = { x0: -6.2, x1: 6.4, y0: -3.6, y1: 3.2 };
const windowDemo: Demo<WindowState> = {
  params: [{ id: 'dlugie', label: `Okno ${fmtInt(LONG)} dni zamiast ${fmtInt(WINDOW_B)}`, kind: 'toggle', default: false }],
  init: (env) => {
    const d = cohortData(env.seed, env.rng(STREAM_COHORT));
    return { short: d.b, long: observeGroup(d.rawB, LONG, { mult: RISK_B, cross: null }), showLong: Number(env.params.dlugie) === 1 };
  },
  view: (s) => {
    const cur = s.showLong ? s.long : s.short;
    const panel = kmPanel('z4-km', [{ key: 'kmB', s: cur, color: 'orange' }], BAND, LONG, { mark: DAY });
    const labels: LabelItem[] = [
      { key: 'a', pos: [BAND.x0 + 1.5, BAND.y1 + 0.6, 0], text: `arkusz: odeszło ${fmtPct(leftShare(cur), 1)} · dzień ${fmtInt(DAY)}: ${fmtPct(kmAt(cur, DAY))}`, style: 'value', color: 'orange', anchor: 'left' },
    ];
    return { camera: CAM, actors: [...panel.actors, { kind: 'labels', id: 'z4-podpisy', items: labels }], caption: `Kohorta ${BUILD_B}: krzywa Kaplana–Meiera przy wybranym oknie.` };
  },
  readouts: (s) => [
    { label: `arkusz: odeszło (${fmtInt(WINDOW_B)} / ${fmtInt(LONG)} dni)`, text: `${fmtPct(leftShare(s.short), 1)} / ${fmtPct(leftShare(s.long), 1)}` },
    { label: `krzywa w dniu ${fmtInt(DAY)} (${fmtInt(WINDOW_B)} / ${fmtInt(LONG)} dni)`, text: `${fmtPct(kmAt(s.short, DAY))} / ${fmtPct(kmAt(s.long, DAY))}` },
  ],
  intro: 'Przełączaj okno obserwacji i porównaj obie liczby.',
};
export const PREDICT_WINDOW = '8.I2-z4';
const predictWindow: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WINDOW,
  title: 'Dłuższe okno: arkusz kontra krzywa',
  prompt: `Kohorta ${BUILD_B} z oknem obserwacji ${fmtInt(LONG)} dni zamiast ${fmtInt(WINDOW_B)}: gracze dołączają przez ${fmtInt(LONG)} dni, a eksport jest na końcu okna, jak przy ${BUILD_A}. Jak zmieni się odsetek odeszłych z arkusza, a jak krzywa Kaplana–Meiera w dniu ${fmtInt(DAY)}?`,
  input: {
    type: 'choice',
    options: [
      { id: 'arkusz', text: `Odsetek z arkusza wyraźnie wzrośnie, krzywa w dniu ${fmtInt(DAY)} prawie się nie zmieni.` },
      { id: 'obie-bez', text: 'Obie liczby prawie bez zmian — to ta sama kohorta.' },
      { id: 'obie-ruch', text: `Obie wyraźnie się zmienią: odsetek odeszłych wzrośnie, krzywa w dniu ${fmtInt(DAY)} spadnie.` },
      { id: 'krzywa', text: `Odsetek z arkusza prawie bez zmian, krzywa w dniu ${fmtInt(DAY)} wyraźnie spadnie.` },
    ],
  },
  hints: [
    'Pomyśl, co dzieje się z graczem, który przy krótszym oknie był urwany.',
    `Dłuższe okno daje więcej czasu na odejście — arkusz liczy te odejścia, ale krzywa w dniu ${fmtInt(DAY)} patrzy tylko na pierwsze dni.`,
    `Odsetek odeszłych rośnie z długością okna (naprawdę ok. ${fmtPct(expectedLeft(WINDOW_B))} przy oknie ${fmtInt(WINDOW_B)} dni i ${fmtPct(expectedLeft(LONG))} przy oknie ${fmtInt(LONG)} dni); krzywa w dniu ${fmtInt(DAY)} szacuje ciągle to samo.`,
  ],
  explanation: `Arkusz miesza ryzyko z długością obserwacji: im dłużej patrzymy, tym więcej odejść zdążymy zobaczyć. Krzywa Kaplana–Meiera w dniu ${fmtInt(DAY)} zależy tylko od tego, co działo się do dnia ${fmtInt(DAY)}, więc dłuższe okno zmienia ją tylko o los kilku graczy.`,
  demo: windowDemo,
  reveal: (answer, state) => {
    const s = state as WindowState;
    const truthText = `arkusz ${fmtPct(leftShare(s.short), 1)} → ${fmtPct(leftShare(s.long), 1)}; krzywa w dniu ${fmtInt(DAY)} ${fmtPct(kmAt(s.short, DAY))} → ${fmtPct(kmAt(s.long, DAY))}`;
    const ok = answer === 'arkusz';
    const comment = ok
      ? 'Tak: dłuższe okno dokłada odejścia do arkusza, a krzywa w ustalonym dniu szacuje wciąż to samo.'
      : answer === 'obie-bez'
        ? `Kusi, bo to ta sama kohorta. Ale przy dłuższym oknie wielu graczy, którzy byliby urwani, zdąży odejść — arkusz to liczy, krzywa w dniu ${fmtInt(DAY)} nie.`
        : 'Krzywa w ustalonym dniu nie zależy od długości okna (poza losem kilku graczy) — to arkusz reaguje na okno.';
    return { truthText, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'arkusz', wrong: 'obie-bez' },
};

// ───────────────────────────── dobór metody ─────────────────────────────

const pickMethod: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.I2-z5',
  title: 'Dobierz metodę',
  prompt: 'Dla każdego pytania wybierz narzędzie.',
  options: [
    { id: 'km', label: 'krzywa Kaplana–Meiera jednej grupy (zob. 8.I1)' },
    { id: 'logrank', label: 'test log-rank (zob. 8.I2)' },
    { id: 'cox', label: 'model Coxa (zob. 8.I3)' },
    { id: 'dzien', label: 'porównanie odsetków w ustalonym dniu (z krzywych)' },
  ],
  scenarios: [
    { id: 'a', text: `Jaki odsetek graczy z premiery zostaje ${fmtInt(DAY2)} dni?`, correct: 'km', why: 'Jedna grupa i jedna liczba z krzywej — testu nie trzeba.' },
    { id: 'b', text: `Czy krzywe przetrwania ${BUILD_A} i ${BUILD_B} się różnią?`, correct: 'logrank', why: 'Całe krzywe dwóch grup przy różnych oknach obserwacji — to zadanie log-ranku.' },
    { id: 'c', text: 'Czy samouczek pomaga przy tym samym sprzęcie i tym samym tygodniu dołączenia?', correct: 'cox', why: 'Trzeba wyrównać cechy graczy. Zwykły log-rank porównuje tylko dwie grupy; model z cechami wyrównuje sprzęt i tydzień wprost.' },
    { id: 'd', text: `Czy po ${fmtInt(EARLY_DAY)} dniach zostaje więcej graczy ${BUILD_B}, wiedząc, że krzywe się krzyżują?`, correct: 'dzien', why: 'Przy krzyżujących się krzywych log-rank traci moc; pytanie dotyczy jednego dnia, więc porównujemy odsetki z krzywych w tym dniu.' },
  ],
  hints: [
    'Zacznij od pytania: ile grup i czy chodzi o całą krzywą, czy o jeden dzień?',
    '„Przy tym samym sprzęcie” to sygnał, że trzeba uwzględnić cechy graczy.',
    'Jedna grupa → krzywa; dwie krzywe → log-rank; cechy → model Coxa; jeden dzień przy krzyżowaniu → odsetki w tym dniu.',
  ],
  explanation: 'Log-rank odpowiada na pytanie o całe krzywe dwóch grup. Nie wyrównuje cech i słabnie, gdy krzywe się krzyżują.',
  samples: { correct: { a: 'km', b: 'logrank', c: 'cox', d: 'dzien' }, wrong: { a: 'logrank', b: 'logrank', c: 'logrank', d: 'logrank' } },
};

export const extraTasks: Task[] = [predictWindow, pickMethod];
export const TASK_ORDER = ['8.I2-z1', '8.I2-z2', '8.I2-z3', PREDICT_WINDOW, '8.I2-z5'];
