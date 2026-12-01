/**
 * Lekcja 8.B10 — zadania: trzy stałe (fabryki szablonu karty) + predykcja liczebności i dobór metody.
 * Liczby z danych zadań liczone tutaj ze stałych (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, PredictTask, Task } from '../../engine/types';
import { twoProportionZTest } from '../../stats/htest';
import { CRASH_CHANCE } from '../../world';
import { AFTER_CHANCE, ALPHA, CLUSTER_THRESHOLD, CLUSTER_WORLDS, LEVEL, N_SESSIONS, PLAYER_M_VALUES, STREAM_CLUSTER, Z95, clusterRates, lessonData, nForCI, nForWhiskers, numsData } from './model';
import { FLAT_CAM, flatPair, pct1, pp1, type Counts } from './scene';
import { OVERLAP_N_VALUES, countsAt } from './traps';

// ───────────────────────────── stałe 1: policz z ręcznie ─────────────────────────────

const T1_N = 200;
const T1_KB = 48;
const T1_KA = 32;
const t1 = twoProportionZTest(T1_KA, T1_N, T1_KB, T1_N, 'two-sided', LEVEL);
const t1pB = T1_KB / T1_N;
const t1pA = T1_KA / T1_N;
const t1pool = (T1_KB + T1_KA) / (2 * T1_N);
const t1var = t1pool * (1 - t1pool) * (2 / T1_N);
const t1se = Math.sqrt(t1var);
const t1sep = Math.sqrt((t1pB * (1 - t1pB)) / T1_N + (t1pA * (1 - t1pA)) / T1_N);
const t1diff = t1pB - t1pA;
/** Typowa pomyłka: pod pierwiastkiem 1 / (liczebność / 4) zamiast 1 / liczebność + 1 / liczebność. */
const T1_WRONG_N = T1_N / 4;

const byHand = byHandTask({
  id: '8.B10-z1',
  title: 'Tunel: policz miarę z',
  prompt: `Tunel, tydzień przed buildem: ${fmtInt(T1_KB)} sesji z awarią na ${fmtInt(T1_N)}. Tydzień po: ${fmtInt(T1_KA)} z awarią na ${fmtInt(T1_N)}. Ile wynosi miara z testu dwóch odsetków (odsetek przed − odsetek po)?`,
  result: t1,
  digits: 2,
  tolerance: 0.005,
  solution: [
    `Odsetki: przed ${fmtInt(T1_KB)} / ${fmtInt(T1_N)} = ${fmtNum(t1pB)}, po ${fmtInt(T1_KA)} / ${fmtInt(T1_N)} = ${fmtNum(t1pA)}; różnica ${fmtNum(t1diff)}.`,
    `Wspólny odsetek = ${fmtInt(T1_KB + T1_KA)} / ${fmtInt(2 * T1_N)} = ${fmtNum(t1pool)}.`,
    `Błąd standardowy = pierwiastek z (${fmtNum(t1pool)} × ${fmtNum(1 - t1pool)} × (1 / ${fmtInt(T1_N)} + 1 / ${fmtInt(T1_N)})) = pierwiastek z ${fmtNum(t1var, 4)} = ${fmtNum(t1se)}.`,
    `z = ${fmtNum(t1diff)} / ${fmtNum(t1se)} = ${fmtFixed(t1diff / t1se, 2)}.`,
  ],
  mistakes: [
    { value: t1diff / t1sep, tolerance: 0.004, message: 'Błąd standardowy policzony z odsetków osobno — tak liczy się przedział. Test sprawdza świat bez efektu, więc bierze wspólny odsetek.' },
    { value: t1diff, tolerance: 0.004, message: 'To sama różnica odsetków. Trzeba ją jeszcze podzielić przez błąd standardowy.' },
    { value: t1diff / Math.sqrt(t1pool * (1 - t1pool) / T1_WRONG_N), tolerance: 0.01, message: 'Pod pierwiastkiem pomylone liczebności. Ma być 1 / sesje przed + 1 / sesje po.' },
    { value: T1_KB - T1_KA, tolerance: 0.5, message: 'To różnica liczby awarii. Test porównuje odsetki i dzieli różnicę przez błąd standardowy.' },
  ],
  hints: [
    `Najpierw wspólny odsetek ze wszystkich ${fmtInt(2 * T1_N)} sesji.`,
    `Błąd standardowy w świecie bez efektu wynosi ${fmtNum(t1se)}.`,
    `z = (${fmtNum(t1pB)} − ${fmtNum(t1pA)}) / ${fmtNum(t1se)} = ${fmtNum(t1diff)} / ${fmtNum(t1se)}.`,
  ],
  explanation: `Wartość p dwustronna = ${fmtP(t1.pValue)}, tuż poniżej ${fmtPct(ALPHA)}. Błąd standardowy z odsetków osobno wyszedłby ${fmtFixed(t1sep, 4)} zamiast ${fmtFixed(t1se, 4)} — tu różnica jest mała, ale test i przedział liczą go inaczej.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const L = numsData(lessonData());

const findError = findErrorTask({
  id: '8.B10-z4',
  context: `Notatka analityka po buildzie w Arenie (średni sprzęt, po ${fmtInt(N_SESSIONS)} sesji w tygodniu).`,
  segments: [
    { text: `Awarie: ${pct1(L.pBefore)} → ${pct1(L.pAfter)} (po ${fmtInt(N_SESSIONS)} sesji), test dwóch odsetków p = ${fmtP(L.p)}.`, isError: false, why: 'Dobrze: dane, test i wartość p się zgadzają.' },
    { text: `Awarie spadły o ${fmtInt((1 - L.rr) * 100)}%.`, isError: true, why: `W tej postaci to błąd: spadek wynosi ${pp1(L.diff)} punktu procentowego, a ${fmtInt((1 - L.rr) * 100)}% to zmiana względna. Trzeba napisać, o którą chodzi (zob. 1.12).` },
    { text: 'Przedziały słupków zachodzą, więc wynik testu jest podejrzany.', isError: true, why: 'Nakładanie wąsów grup nie przeczy testowi. O różnicy mówi przedział różnicy, a on omija zero.' },
    { text: 'W tygodniu po było dwa razy więcej graczy z mocnym sprzętem, ale to nie ma znaczenia.', isError: true, why: 'Ma znaczenie: mocny sprzęt awariuje rzadziej, więc sam skład obniża odsetek (efekt składu). Porównaj odsetki w każdej klasie osobno.' },
  ],
  correctReasoning: `Awarie: ${pct1(L.pBefore)} → ${pct1(L.pAfter)}, czyli o ${pp1(L.diff)} punktu procentowego (o ${fmtInt((1 - L.rr) * 100)}% względnie); p = ${fmtP(L.p)}, przedział różnicy omija zero, więc nakładanie wąsów nie jest argumentem przeciw. Skład sprzętu się zmienił — trzeba porównać odsetki w każdej klasie.`,
  hints: ['Punkty procentowe a procenty (zob. 1.12).', 'Co mówi przedział różnicy, a co wąsy pojedynczych słupków?', 'Błędne są zdania o „spadku o procent”, o nakładaniu się przedziałów i o składzie sprzętu.'],
  explanation: 'Trzy częste skróty w raporcie: zmiana względna podana jak bezwzględna, odczyt nakładających się wąsów jako braku różnicy i pominięcie zmiany składu.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const clusterMemo = new Map<number, number[]>();
function clusterFor(env: Env): number[] {
  let r = clusterMemo.get(env.seed);
  if (!r) {
    r = clusterRates(env.rng(STREAM_CLUSTER), CLUSTER_WORLDS);
    clusterMemo.set(env.seed, r);
  }
  return r;
}

const breakAssumption = breakAssumptionTask({
  id: '8.B10-z3',
  prompt: `Świat bez efektu: szansa awarii ${fmtPct(CRASH_CHANCE[1])} w obu tygodniach, po ${fmtInt(N_SESSIONS)} sesji. Sesje jednego gracza awariują podobnie. Znajdź **najmniejszą** liczbę sesji na gracza, przy której test ogłasza fałszywy alarm w ponad ${fmtPct(CLUSTER_THRESHOLD)} tygodni.`,
  param: { id: 'm', label: 'sesji na gracza', values: PLAYER_M_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => clusterFor(env),
  threshold: CLUSTER_THRESHOLD,
  pick: 'smallest',
  expected: 10,
  worlds: CLUSTER_WORLDS,
  rateName: 'fałszywe alarmy',
  hints: [
    `Przy 1 sesji na gracza założenie jest spełnione — odsetek jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Gracz „skłonny do awarii” przenosi skłonność na wszystkie swoje sesje; im więcej sesji na gracza, tym mniej niezależnych prób.',
    `Przejście przez próg leży między ${fmtInt(PLAYER_M_VALUES[2])} a ${fmtInt(PLAYER_M_VALUES[3])} sesjami na gracza.`,
  ],
  explanation: 'Test zakłada, że każda sesja to osobna próba. Gdy jeden gracz ma wiele sesji, awarie skupiają się u graczy skłonnych do nich i odsetek tygodnia waha się mocniej, niż mówi wzór. Lekarstwo: liczyć po graczach albo bootstrapem grupowym (zob. 6.9).',
});

// ───────────────────────────── predykcja: od ilu sesji przedział omija zero ─────────────────────────────

const pB = CRASH_CHANCE[1];
const pA = AFTER_CHANCE;
const varSum = pB * (1 - pB) + pA * (1 - pA);
const N_CI = nForCI(pB, pA);
const N_WH = nForWhiskers(pB, pA);
const N_TOL = 150;

const predictN: PredictTask = {
  kind: 'predykcja',
  id: '8.B10-z2',
  title: 'Od ilu sesji przedział omija zero?',
  prompt: `Odsetki zostają ${fmtPct(pB)} przed i ${fmtPct(pA)} po, a w obu tygodniach jest tyle samo sesji. Przy jakiej najmniejszej liczbie sesji w tygodniu przedział ${fmtInt(LEVEL * 100)}% dla różnicy przestaje obejmować zero? Suwak pod sceną zmienia liczbę sesji; wąsy słupków są widoczne, przedział różnicy — nie.`,
  input: { type: 'number', min: 10, max: 50000, step: 1, format: (v) => fmtInt(v) },
  hints: [
    `Przedział różnicy: ${pp1(pB - pA)} punktu procentowego ± ${fmtFixed(Z95, 2)} × błąd standardowy różnicy.`,
    `Błąd standardowy różnicy = pierwiastek z (${fmtFixed(varSum, 4)} / liczba sesji); szukamy, kiedy ${fmtFixed(Z95, 2)} × ten błąd spada poniżej ${fmtNum(pB - pA)}.`,
    `liczba sesji = ${fmtFixed(varSum, 4)} × (${fmtFixed(Z95, 2)} / ${fmtNum(pB - pA)})² = ${fmtInt(N_CI)} (w górę do całości).`,
  ],
  explanation: `Przedział różnicy omija zero od ${fmtInt(N_CI)} sesji w tygodniu, a wąsy słupków rozchodzą się dopiero przy ok. ${fmtInt(N_WH)} — ${krotnie(N_WH / N_CI)} więcej. Między tymi liczebnościami wąsy zachodzą, a przedział różnicy już omija zero.`,
  reveal: (answer) => {
    const a = Number(answer);
    const truthText = `${fmtInt(N_CI)} sesji`;
    if (Math.abs(a - N_WH) <= 2 * N_TOL) return { truthText, verdict: 'daleko', comment: `To liczebność, przy której przestają się nakładać wąsy słupków (ok. ${fmtInt(N_WH)}). Przedział różnicy jest węższy niż suma wąsów, więc omija zero wcześniej.` };
    if (Math.abs(a - N_CI) <= N_TOL) return { truthText, verdict: 'trafione', comment: 'Dobrze: błąd standardowy różnicy to pierwiastek z sumy obu składników, a nie suma wąsów.' };
    if (Math.abs(a - N_CI) <= 4 * N_TOL) return { truthText, verdict: 'blisko', comment: 'Dobry kierunek, rachunek nieco obok. Podstaw do wzoru z podpowiedzi 3.' };
    return { truthText, verdict: 'daleko', comment: `Szukamy liczby sesji, przy której ${fmtFixed(Z95, 2)} × błąd standardowy różnicy spada poniżej różnicy odsetków.` };
  },
  demo: {
    params: [{ id: 'n', label: 'sesji w każdym tygodniu', kind: 'slider', default: OVERLAP_N_VALUES[0], values: OVERLAP_N_VALUES, format: (v: number) => fmtInt(v) }],
    init: (env: Env) => ({ c: countsAt(Number(env.params.n)) }),
    view: (s: { c: Counts }) => ({ camera: FLAT_CAM, actors: flatPair(s.c, { whiskers: 1, pooled: 0, ruler: 0, ci: 0 }, 'z2'), caption: 'Wąsy Wilsona obu tygodni i różnica przed − po (bez przedziału).' }),
  },
  samples: { correct: N_CI, wrong: N_WH },
};

// ───────────────────────────── dobierz metodę ─────────────────────────────

const M_SMALL = 10;
const M_HOURS_B = 80;
const M_HOURS_A = 20;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.B10-z5',
  title: 'Który test?',
  prompt: 'Do każdej sytuacji dobierz test.',
  options: [
    { id: 'dwa', label: 'test dwóch odsetków (8.B10)' },
    { id: 'fisher', label: 'test dokładny Fishera (8.B12)' },
    { id: 'poisson', label: 'test ilorazu temp Poissona (8.B13)' },
    { id: 'dwumianowy', label: 'test dwumianowy dokładny (8.A5)' },
  ],
  scenarios: [
    { id: 'a', text: `Awaria tak/nie, po ${fmtInt(N_SESSIONS)} sesji w tygodniu przed i po buildzie.`, correct: 'dwa', why: 'Dwie niezależne grupy, wynik tak/nie, dużo sesji i awarii w każdej grupie — dzwon dobrze przybliża rachunek.' },
    { id: 'b', text: `Awaria tak/nie, ${fmtInt(M_SMALL)} sesji testowych przed i ${fmtInt(M_SMALL)} po.`, correct: 'fisher', why: 'Dwie grupy tak/nie, ale awarii jest najwyżej kilka — dzwon zawodzi, więc liczymy tasowanie dokładnie.' },
    { id: 'c', text: `Liczba błędów klienta na godzinę gry: ${fmtInt(M_HOURS_B)} h przed i ${fmtInt(M_HOURS_A)} h po.`, correct: 'poisson', why: 'To zliczenia na jednostkę czasu (tempo), a nie odsetek sesji. Porównujemy dwa tempa przy różnym czasie obserwacji.' },
    { id: 'd', text: `Odsetek awarii nowego buildu kontra norma ${fmtPct(CRASH_CHANCE[1])} ze specyfikacji.`, correct: 'dwumianowy', why: 'Jedna próba porównana z liczbą z zewnątrz — nie ma drugiej grupy.' },
  ],
  hints: ['Ile jest grup i jakie są dane: tak/nie czy zliczenia w czasie?', 'Przy małych liczbach awarii liczy się dokładnie, bez dzwonu.', 'a — dwa odsetki, b — Fisher, c — iloraz temp, d — dwumianowy.'],
  explanation: 'Test dwóch odsetków porównuje dwie niezależne grupy tak/nie, gdy w każdej jest dość awarii i sesji bez awarii. Mało danych → Fisher; zliczenia w czasie → tempa; jedna grupa kontra norma → test dwumianowy.',
  samples: { correct: { a: 'dwa', b: 'fisher', c: 'poisson', d: 'dwumianowy' }, wrong: { a: 'fisher', b: 'dwa', c: 'dwa', d: 'dwa' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictN, method];
export const TASK_ORDER = ['8.B10-z1', '8.B10-z2', '8.B10-z3', '8.B10-z4', '8.B10-z5'];
