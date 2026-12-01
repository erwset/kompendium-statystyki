import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { Rng } from '../../stats/rng';
import {
  BAND_K, BREAK_DAY, HEALTHY_EXAMPLE, B_LOST, B_MAX_MIN, CHI_LIMIT, DAYS, EXPECTED, KS_LIMIT_COEF, N_DAY, RATE, SD_DAY, SHARES, SHIFT_RATE, VAR_DAY,
  chiOf, countSd, drawDays, ksCrossN, ksGap, popOf, sumZ, twoSided,
} from './model';
import { ecdfScene, fmtChi, skladScene, threeChartsScene } from './scene';

// ── zadanie 1: trzy wykresy kontrolne (stałe ziarna, niezależne od ziarna lekcji) ──
/** Ziarna dobrane testem: A — wszystkie dni w pasie i żaden 2,5 rozrzutu od środka; B — wszystkie w pasie, od 15. dnia
 *  wszystkie poniżej środka; C — poza wpisanym dniem żaden 2,5 rozrzutu od środka. */
export const CHART_SEEDS = { a: 1, b: 99, c: 2 };
export const C_DAY = 22, C_VALUE = 445;
export const chartA = drawDays(new Rng(CHART_SEEDS.a, 11), DAYS, DAYS + 1, N_DAY, RATE, RATE);
export const chartB = drawDays(new Rng(CHART_SEEDS.b, 12), DAYS, BREAK_DAY, N_DAY, RATE, SHIFT_RATE);
export const chartC = drawDays(new Rng(CHART_SEEDS.c, 13), DAYS, DAYS + 1, N_DAY, RATE, RATE).map((v, i) => (i + 1 === C_DAY ? C_VALUE : v));
const Z_B = sumZ(chartB, BREAK_DAY, EXPECTED, VAR_DAY);
const Z_C = (C_VALUE - EXPECTED) / SD_DAY;
const P25_Z = 2.5, P25 = twoSided(P25_Z);
const bandText = `${fmtInt(Math.round(EXPECTED - BAND_K * SD_DAY))}–${fmtInt(Math.round(EXPECTED + BAND_K * SD_DAY))}`;
export const T_CHARTS = '5.23-z1';
const z1: PredictTask = {
  kind: 'predykcja', id: T_CHARTS, title: 'Wykryj popsuty sampler na trzech wykresach',
  prompt: `Na scenie trzy wykresy kontrolne po ${fmtInt(DAYS)} dni: liczba sesji w próbie dziennie, środek ${fmtInt(EXPECTED)}, pas ${bandText}. **Który sampler jest popsuty?** Linię sumy (przełącznik pod sceną) włącz dopiero po odpowiedzi.`,
  input: { type: 'choice', options: [{ id: 'a', text: 'tylko A' }, { id: 'b', text: 'tylko B' }, { id: 'c', text: 'tylko C' }, { id: 'bc', text: 'B i C' }, { id: 'zaden', text: 'żaden' }] },
  hints: [
    'Pas łapie pojedyncze duże skoki. Pomyśl, czego pas nie widzi.',
    'Popatrz, po której stronie środka leżą kolejne dni, a nie tylko, czy wychodzą z pasa.',
    `Na wykresie B od ${fmtInt(BREAK_DAY)}. dnia wszystkie dni leżą pod środkiem. Suma ${fmtInt(Z_B.k)} dni: z = (${fmtInt(Z_B.sum)} − ${fmtInt(Z_B.exp)}) / √(${fmtInt(Z_B.k)} × ${fmtInt(VAR_DAY)}) = ${fmtNum(Z_B.z, 1)}. Na C jeden dzień: (${fmtInt(C_VALUE)} − ${fmtInt(EXPECTED)}) / ${fmtFixed(SD_DAY, 1)} = ${fmtNum(Z_C, 2)}.`,
  ],
  explanation: `Popsuty jest tylko B: każdy jego dzień mieści się w pasie, ale ${fmtInt(Z_B.k)} dni z rzędu pod środkiem sumuje się do z = ${fmtNum(Z_B.z, 1)}. Dzień ${fmtInt(C_VALUE)} na C leży ${fmtNum(-Z_C, 2)} rozrzutu pod środkiem; dzień co najmniej ${fmtNum(P25_Z, 1)} rozrzutu od środka (w którąkolwiek stronę) zdrowy sampler daje z szansą ${fmtPct(P25, 1)}, czyli średnio ${fmtInt(DAYS)} × ${fmtFixed(P25, 4)} = ${fmtNum(DAYS * P25, 2)} takiego dnia w miesiącu.`,
  reveal: (answer) => {
    const ok = answer === 'b';
    const comment = ok
      ? `Tak. Linia sumy B schodzi do z = ${fmtNum(Z_B.z, 1)}; linie A i C zostają w swoich granicach.`
      : answer === 'c' || answer === 'bc'
        ? `C kusi najniższym punktem, ale jeden dzień ${fmtNum(-Z_C, 2)} rozrzutu od środka to zwykły wybryk: zdrowy sampler ma średnio ${fmtNum(DAYS * P25, 2)} dnia w miesiącu leżącego co najmniej ${fmtNum(P25_Z, 1)} rozrzutu od środka. Włącz linię sumy: linia C zostaje w swoich granicach, B ucieka do z = ${fmtNum(Z_B.z, 1)}.`
        : `Żaden punkt nie wychodzi z pasa, ale na B od ${fmtInt(BREAK_DAY)}. dnia wszystkie dni leżą pod środkiem. Włącz linię sumy: B ucieka do z = ${fmtNum(Z_B.z, 1)}.`;
    return { truthText: 'tylko B', verdict: ok ? 'trafione' : 'daleko', comment };
  },
  demo: {
    params: [{ id: 'suma', label: 'Pokaż linię sumy (po odpowiedzi)', kind: 'toggle', default: false }],
    init: () => ({}),
    view: (_d: unknown, env) => threeChartsScene([{ name: 'A', days: chartA }, { name: 'B', days: chartB }, { name: 'C', days: chartC }], EXPECTED, VAR_DAY, Boolean(env.params.suma),
      env.params.suma ? 'Po prawej: suma odchyleń od środka i jej granice (przerywane).' : `Kropki: dni; pas: środek ± ${fmtInt(BAND_K)} rozrzuty.`),
  },
  samples: { correct: 'b', wrong: 'c' },
};

// ── zadanie 2: chi-kwadrat składu ──
export const Z2_OBS = [120, 290, 190] as const;
const Z2_N = Z2_OBS.reduce((a, b) => a + b, 0), Z2 = chiOf(Z2_OBS);
const z2Sq = Z2_OBS.reduce((a, o, k) => a + (o - Z2.expected[k]) ** 2, 0), z2Rel = Z2_OBS.reduce((a, o, k) => a + (o - Z2.expected[k]) ** 2 / Z2.expected[k] ** 2, 0);
const diffs = Z2_OBS.map((o, k) => Math.abs(o - Z2.expected[k]));
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.23-z2', title: 'Chi-kwadrat składu próby',
  prompt: `Próba ${fmtInt(Z2_N)} sesji ma ${Z2_OBS.join(' / ')} sesji na słabym / średnim / mocnym sprzęcie; w całości udziały wynoszą ${SHARES.map((v) => fmtPct(v).replace('%', '')).join(' / ')}%. Policz chi-kwadrat zgodności (dwa miejsca po przecinku).`,
  answer: Z2.stat, tolerance: 0.05, answerText: fmtChi(Z2.stat),
  mistakes: [
    { value: z2Rel, tolerance: 0.005, message: 'Kwadrat różnicy dzielimy przez oczekiwaną liczbę, nie przez jej kwadrat.' },
    { value: z2Sq, tolerance: 1, message: 'To suma samych kwadratów różnic. Każdy kwadrat trzeba jeszcze podzielić przez oczekiwaną liczbę w tej klasie.' },
  ],
  hints: [
    `Najpierw oczekiwane: oczekiwane w klasie = ${fmtInt(Z2_N)} × udział klasy w całości.`,
    `Oczekiwane: ${Z2.expected.map((v) => fmtNum(v)).join(' / ')}. Dla każdej klasy policz (obserwowane − oczekiwane)² / oczekiwane.`,
    `${diffs.map((d, k) => `${fmtInt(d)}² / ${fmtNum(Z2.expected[k])}`).join(' + ')} = ${Z2.parts.map(fmtChi).join(' + ')} = ${fmtChi(Z2.stat)}.`,
  ],
  solution: [
    `oczekiwane = liczebność próby × udział: ${SHARES.map((s, k) => `${fmtInt(Z2_N)} × ${fmtNum(s)} = ${fmtNum(Z2.expected[k])}`).join('; ')}`,
    `chi-kwadrat = suma (obserwowane − oczekiwane)² / oczekiwane = ${Z2.parts.map(fmtChi).join(' + ')} = ${fmtChi(Z2.stat)}`,
    `${fmtChi(Z2.stat)} > ${fmtChi(CHI_LIMIT)}: skład odbiega bardziej, niż zdrowy sampler daje w 95% dni.`,
  ],
  explanation: `Wynik ${fmtChi(Z2.stat)} przekracza granicę ${fmtChi(CHI_LIMIT)}, a największy wkład daje słaby sprzęt (${fmtChi(Z2.parts[0])}): w próbie brakuje słabych komputerów.`,
  demo: { params: [], init: () => ({}), view: () => skladScene({ shares: SHARES, obs: Z2_OBS, chi: null, crash: null }, 'Niebieskie słupki: udziały w całości. Pomarańczowe: udziały w próbie.') },
  samples: { correct: fmtNum(Z2.stat, 2), wrong: fmtInt(z2Sq) },
};

// ── zadanie 3: liczebność w rozrzutach ──
export const Z3 = { n: 40_000, rate: 0.02, obs: 731 } as const;
const z3e = Z3.n * Z3.rate, z3sd = countSd(Z3.n, Z3.rate), z3v = (Z3.obs - z3e) / z3sd;
const z3: NumericTask = {
  kind: 'liczbowe', id: '5.23-z3', title: 'Liczebność próby w rozrzutach',
  prompt: `Sampler ${fmtPct(Z3.rate)} na ${fmtInt(Z3.n)} sesjach wysłał ${fmtInt(Z3.obs)} sesji. O ile typowych rozrzutów różni się to od oczekiwanej liczby? Podaj ze znakiem, dwa miejsca po przecinku.`,
  answer: z3v, tolerance: 0.03, answerText: fmtNum(z3v, 2),
  mistakes: [
    { value: (Z3.obs - z3e) / z3e, tolerance: 0.01, message: 'To odchylenie względne (różnica / oczekiwane). Różnicę trzeba podzielić przez typowy rozrzut liczby sesji.' },
    { value: -z3v, tolerance: 0.03, message: 'Sesji jest mniej, niż oczekiwano, więc odległość ma znak minus.' },
  ],
  hints: [
    'Potrzebujesz oczekiwanej liczby i typowego rozrzutu liczby sesji w próbie.',
    `Oczekiwane = ${fmtInt(Z3.n)} × ${fmtNum(Z3.rate)} = ${fmtInt(z3e)}; rozrzut = √(sesje × szansa × (1 − szansa)).`,
    `rozrzut = √(${fmtInt(Z3.n)} × ${fmtNum(Z3.rate)} × ${fmtNum(1 - Z3.rate)}) = ${fmtNum(z3sd, 2)}; odległość = (${fmtInt(Z3.obs)} − ${fmtInt(z3e)}) / ${fmtNum(z3sd, 2)} = ${fmtNum(z3v, 2)}.`,
  ],
  solution: [
    `oczekiwane = ${fmtInt(Z3.n)} × ${fmtNum(Z3.rate)} = ${fmtInt(z3e)}`,
    `rozrzut = √(${fmtInt(Z3.n)} × ${fmtNum(Z3.rate)} × ${fmtNum(1 - Z3.rate)}) = ${fmtNum(z3sd, 2)}`,
    `odległość = (${fmtInt(Z3.obs)} − ${fmtInt(z3e)}) / ${fmtNum(z3sd, 2)} = ${fmtNum(z3v, 2)}`,
  ],
  explanation: `Tak daleki wynik, w którąkolwiek stronę, zdrowy sampler daje w ok. ${fmtPct(twoSided(z3v), 1)} dni. To sygnał do sprawdzenia składu próby.`,
  samples: { correct: fmtNum(z3v, 2), wrong: fmtNum((Z3.obs - z3e) / z3e, 3) },
};

// ── zadanie 4: od ilu sesji odstęp schodków wykrywa sampler B ──
const CROSS = ksCrossN(B_LOST);
export const T_KS = '5.23-z4';
const POP = popOf(N_DAY);
let bAll: Float64Array | null = null;
const bAllSorted = (): Float64Array => (bAll ??= POP.sorted.filter((v) => v <= B_MAX_MIN));
export function ksVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 500) return 'daleko';
  const r = g / CROSS;
  return r >= 0.8 && r <= 1.25 ? 'trafione' : r >= 0.5 && r <= 2 ? 'blisko' : 'daleko';
}
const z4: PredictTask = {
  kind: 'predykcja', id: T_KS, title: 'Od ilu sesji schodki widzą sampler B',
  prompt: `Sampler B gubi sesje dłuższe niż ${fmtInt(B_MAX_MIN)} min. Na scenie schodki długości: całość i sampler B bez szumu losowania; odstęp to ${fmtFixed(B_LOST, 3)}. **Od ilu sesji w próbie odstęp schodków będzie przekraczał granicę 5% praktycznie każdego dnia?**`,
  input: { type: 'slider', min: 100, max: 5000, step: 50, format: (v) => `${fmtInt(v)} sesji` },
  hints: [
    'Granica maleje, gdy próba rośnie. Szukasz próby, przy której granica spada do odstępu samplera B.',
    `Przyrównaj: ${fmtNum(KS_LIMIT_COEF)} / √(liczba sesji) = ${fmtFixed(B_LOST, 3)}, więc √(liczba sesji) = ${fmtNum(KS_LIMIT_COEF)} / ${fmtFixed(B_LOST, 3)}.`,
    `liczba sesji = (${fmtNum(KS_LIMIT_COEF)} / ${fmtFixed(B_LOST, 3)})² ≈ ${fmtInt(Math.round(CROSS / 10) * 10)}.`,
  ],
  explanation: `W próbie z samplera B nie ma żadnej sesji ponad ${fmtInt(B_MAX_MIN)} min, więc przy ${fmtInt(B_MAX_MIN)} min jej schodki stoją na 1, a schodki całości niżej o ${fmtFixed(B_LOST, 3)}. Odstęp próby nigdy nie jest więc mniejszy niż ${fmtFixed(B_LOST, 3)}, a szum losowania tylko go powiększa. Granica ${fmtNum(KS_LIMIT_COEF)} / √(liczba sesji) spada poniżej ${fmtFixed(B_LOST, 3)} przy ok. ${fmtInt(Math.round(CROSS / 10) * 10)} sesjach: od tej liczby B jest wykrywany praktycznie zawsze. Przy mniejszych próbach tylko w części dni, tym rzadziej, im mniejsza próba.`,
  reveal: (answer) => {
    const g = Number(answer), v = ksVerdict(g);
    return { truthText: `ok. ${fmtInt(Math.round(CROSS / 10) * 10)} sesji`, verdict: v,
      comment: g <= 500 ? `Mała wada w ogonie nie jest widoczna od razu: przy ${fmtInt(g)} sesjach granica ${fmtFixed(KS_LIMIT_COEF / Math.sqrt(g), 3)} jest wyraźnie wyższa niż odstęp ${fmtFixed(B_LOST, 3)}.`
        : v === 'trafione' ? 'Dobrze. Przy tej liczbie sesji granica spada do odstępu samplera B, a odstęp próby z B nigdy nie jest od niego mniejszy.' : `Granica ${fmtNum(KS_LIMIT_COEF)} / √(liczba sesji) przy ${fmtInt(g)} sesjach wynosi ${fmtFixed(KS_LIMIT_COEF / Math.sqrt(g), 3)}, a odstęp samplera B ${fmtFixed(B_LOST, 3)}.` };
  },
  demo: { params: [], init: () => ({}), view: () => ecdfScene(POP, bAllSorted(), ksGap(bAllSorted(), POP), `Niebieskie schodki: całość. Pomarańczowe: sampler B bez szumu losowania (wszystkie sesje do ${fmtInt(B_MAX_MIN)} min).`) },
  samples: { correct: Math.round(CROSS / 50) * 50, wrong: 300 },
};

// ── zadanie 5: znajdź błąd ──
const CHI_H = chiOf(HEALTHY_EXAMPLE);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.23-z5', title: 'Czy niski chi-kwadrat wystarczy',
  prompt: 'Które fragmenty wniosku są błędne? Wskaż wszystkie.',
  context: 'Analityk sprawdził wczorajszą próbę samplera i napisał wniosek.',
  segments: [
    { id: 's1', text: `Chi-kwadrat składu sprzętu wyszedł ${fmtChi(CHI_H.stat)},`, isError: false, why: 'To zwykły rachunek, nic w nim złego.' },
    { id: 's2', text: `to poniżej granicy ${fmtChi(CHI_LIMIT)},`, isError: false, why: `Dla trzech klas granica 5% to ${fmtChi(CHI_LIMIT)}, więc porównanie jest dobre.` },
    { id: 's3', text: 'więc próba jest reprezentatywna', isError: true, why: 'Brak sygnału na jednej cesze nie dowodzi zgodności na wszystkich. Do tego niewykrycie różnicy to nie dowód, że różnicy nie ma: mała wada może się schować w szumie.' },
    { id: 's4', text: 'i odsetek awarii z próby opisuje całą Stację.', isError: true, why: 'Sampler C pokazuje, że skład sprzętu może się zgadzać, a odsetek awarii w próbie być prawie o połowę za niski.' },
  ],
  correctReasoning: `Chi-kwadrat ${fmtChi(CHI_H.stat)} poniżej ${fmtChi(CHI_LIMIT)} mówi tylko, że na składzie sprzętu nie widać śladu usterki. Odsetek awarii z próby można przyjąć dopiero po porównaniu z niezależnym źródłem (np. zerwane połączenia w serwerze logowania).`,
  hints: [
    'Dwa pierwsze fragmenty to rachunek i porównanie. Sprawdź, co z nich wywnioskowano.',
    'Czy kontrola jednej cechy mówi coś o cechach, których nie sprawdzono?',
    'Błędne są fragmenty 3 i 4: zgodność sprzętu nie wyklucza utraty sesji z awarią (sampler C).',
  ],
  explanation: 'Kontrola składu wykrywa tylko wady, które zostawiają ślad na sprawdzanej cesze.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
