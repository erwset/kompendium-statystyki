/**
 * Lekcja 8.D3 — zadania: trzy stałe (fabryki szablonu karty) + predykcja „zawieszenie 60 s” i dobór metody.
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, PredictTask, Task } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import { kruskalWallis } from '../../stats/htest';
import {
  DATA, HANG_GROUP, HANG_INDEX, HANG_LONG, SAME_MEDIAN, SHAPE_N_VALUES, SHAPE_THRESHOLD, SHAPE_WORLDS, STREAM_SHAPE, Z5_A, Z5_B, anova, exactP3x3, rankParts, shapeRates,
} from './model';

const f2 = (x: number): string => fmtFixed(x, 2);

// ───────────────────────────── stałe 1: policz H ręcznie ─────────────────────────────

const Z1: number[][] = [[1, 2, 4], [3, 5, 7], [6, 8, 9]];
const Z1_NAMES = ['A', 'B', 'C'];
const z1 = rankParts(Z1);
const z1r = kruskalWallis(Z1);
const z1n = Z1[0].length;
const z1N = z1.N;
const z1SumR2n = z1.sums.reduce((a, s) => a + (s * s) / z1n, 0);
const z1Devs = z1.means.map((m) => (m - z1.center) ** 2);
const z1DevSum = z1Devs.reduce((a, b) => a + b, 0);
const z1Share = z1.ssBetween / z1.ssTotal;
const z1Exact = exactP3x3(z1r.statistic);

const byHand = byHandTask({
  id: '8.D3-z1',
  title: 'Policz H ręcznie',
  prompt: `${fmtInt(Z1.length)} strefy po ${fmtInt(z1n)} sesje. Rangi we wspólnym szeregu: ${Z1.map((g, i) => `${Z1_NAMES[i]} ${g.join(', ')}`).join('; ')}. Ile wynosi H Kruskala–Wallisa?`,
  result: z1r,
  digits: 2,
  tolerance: 0.03,
  solution: [
    `Sumy rang: ${z1.sums.map((s) => fmtInt(s)).join(', ')}; liczba wszystkich sesji ${fmtInt(z1N)}.`,
    `Wzór klasyczny: H = 12 / (${fmtInt(z1N)} × ${fmtInt(z1N + 1)}) × (${z1.sums.map((s) => `${fmtInt(s)}²`).join(' + ')}) / ${fmtInt(z1n)} − 3 × ${fmtInt(z1N + 1)}; liczbowo: 12 / ${fmtInt(z1N * (z1N + 1))} × ${f2(z1SumR2n)} − ${fmtInt(3 * (z1N + 1))} = ${f2(z1r.statistic)}.`,
    `Przez rangi: średnie rangi ${z1.means.map((m) => f2(m)).join(' / ')}, środek ${fmtNum(z1.center, 1)}; suma między = ${fmtInt(z1n)} × ${fmtFixed(z1DevSum, 3)} = ${f2(z1.ssBetween)}; suma całkowita = ${fmtInt(z1N)} × ${fmtInt(z1N * z1N - 1)} / 12 = ${fmtNum(z1.ssTotal, 2)}; H = ${fmtInt(z1N - 1)} × ${f2(z1.ssBetween)} / ${fmtNum(z1.ssTotal, 2)} = ${f2(z1.H)}.`,
  ],
  mistakes: [
    { value: z1Share, message: 'To sam udział sumy między grupami w sumie całkowitej. Brakuje mnożenia przez (liczba sesji − 1).' },
    { value: z1Share * z1N, message: 'Udział trzeba pomnożyć przez (liczba sesji − 1), a nie przez liczbę sesji.' },
  ],
  hints: [
    `Zacznij od sum rang w strefach: ${z1.sums.map((s) => fmtInt(s)).join(', ')}.`,
    'Wzór klasyczny: 12 / (N × (N + 1)) × suma (suma rang² / liczba w grupie) − 3 × (N + 1), gdzie N to liczba wszystkich sesji. Albo: udział sumy między w sumie całkowitej × (N − 1).',
    `12 / ${fmtInt(z1N * (z1N + 1))} × ${f2(z1SumR2n)} − ${fmtInt(3 * (z1N + 1))} = ${f2(z1r.statistic)}.`,
  ],
  explanation: `Z rozkładu chi-kwadrat (${fmtCount(z1r.df ?? NaN, 'stopień', 'stopnie', 'stopni')}) p = ${fmtFixed(z1r.pValue, 3)}. Przy tak małych grupach to słabe przybliżenie: wszystkich podziałów ${fmtInt(z1N)} rang na ${fmtInt(Z1.length)} strefy po ${fmtInt(z1n)} jest ${fmtInt(z1Exact.total)}, a H co najmniej tak duże daje ${fmtInt(z1Exact.extreme)} z nich — dokładnie p = ${fmtInt(z1Exact.extreme)} / ${fmtInt(z1Exact.total)} = ${fmtFixed(z1Exact.extreme / z1Exact.total, 3)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const NOTE_ZONES = 4;
const NOTE_N = 40;
const NOTE_H = 14.2;
const noteP = chi2Sf(NOTE_H, NOTE_ZONES - 1);

const findError = findErrorTask({
  id: '8.D3-z2',
  context: 'Notatka analityka o czasach ładowania stref.',
  segments: [
    { text: `Czas ładowania w ${fmtInt(NOTE_ZONES)} strefach, po ${fmtInt(NOTE_N)} sesji, długi ogon — użyłem testu Kruskala–Wallisa.`, isError: false, why: 'Dobrze: długi ogon i pytanie „która strefa zwykle dłużej” to dobre warunki dla testu na rangach.' },
    { text: `H = ${fmtNum(NOTE_H, 1)}, p = ${fmtP(noteP)}: mediana Areny jest wyższa niż pozostałych stref.`, isError: true, why: 'Test nie wskazuje, która grupa odstaje, i nie dotyczy median. Trzeba porównań po fakcie (test Dunna, 8.D4), a mediany opisać osobno.' },
    { text: 'Rangi liczyłem osobno w każdej strefie.', isError: true, why: 'Rangi nadaje się we wspólnym szeregu wszystkich sesji. Osobne rangi dają w każdej strefie te same liczby i niszczą porównanie.' },
    { text: 'Obok wartości p podaję epsilon kwadrat.', isError: false, why: 'Dobrze: wielkość efektu obok p.' },
  ],
  correctReasoning: `Rangi we wspólnym szeregu wszystkich ${fmtInt(NOTE_ZONES * NOTE_N)} sesji; wynik H = ${fmtNum(NOTE_H, 1)}, p = ${fmtP(noteP)} mówi tylko, że wartości którejś strefy są zwykle większe lub mniejsze niż reszty. Które — porównania po fakcie; mediany jako opis obok.`,
  hints: ['O co pyta test Kruskala–Wallisa — o mediany czy o to, która grupa ma zwykle większe wartości?', 'Jak powstaje szereg rang: osobno w grupach czy wspólnie?', 'Błędne są zdania o „medianie Areny” i o rangach liczonych w każdej strefie osobno.'],
  explanation: 'Dwa typowe skróty: czytanie wyniku jako „mediana tej grupy jest wyższa” i rangowanie w obrębie grup. Pierwsze myli przewagę z medianą i pomija porównania po fakcie, drugie odbiera testowi wszystko, co porównuje.',
});

// ───────────────────────────── stałe 3: złam założenie (ten sam środek, inny kształt) ─────────────────────────────

const ratesMemo = new Map<number, number[]>();
function ratesFor(env: Env): number[] {
  let r = ratesMemo.get(env.seed);
  if (!r) {
    r = shapeRates(env.rng(STREAM_SHAPE));
    ratesMemo.set(env.seed, r);
  }
  return r;
}

const breakAssumption = breakAssumptionTask({
  id: '8.D3-z3',
  title: 'Równe mediany, a test alarmuje',
  prompt: `Trzy strefy mają tę samą medianę ${fmtNum(SAME_MEDIAN, 1)} s; dwie mają dzwon, trzecia — „pamięć + sieć” (pułapka 1). Znajdź **najmniejszą** liczbę sesji w strefie, przy której Kruskal–Wallis „wykrywa różnicę” w ponad ${fmtPct(SHAPE_THRESHOLD)} światów — choć mediany są równe.`,
  param: { id: 'n', label: 'sesji w strefie', values: SHAPE_N_VALUES, format: (v) => fmtCount(v, 'sesja', 'sesje', 'sesji') },
  rates: ratesFor,
  threshold: SHAPE_THRESHOLD,
  pick: 'smallest',
  expected: 20,
  worlds: SHAPE_WORLDS,
  rateName: '„różnica” wykryta',
  hints: [
    'Mediany są równe, kształty nie.',
    'Trzecia strefa ma zwykle dłuższe ładowania mimo tej samej mediany — z każdą sesją test widzi to wyraźniej.',
    `Przejście przez próg leży między ${fmtInt(SHAPE_N_VALUES[1])} a ${fmtInt(SHAPE_N_VALUES[2])} sesjami.`,
  ],
  explanation: 'Kruskal–Wallis odpowiada na pytanie „czy sesje którejś strefy są zwykle dłuższe”. W trzeciej strefie połowa ładowań idzie z sieci i trwa długo, więc w parach z sesjami innych stref jej sesje częściej są dłuższe — a mediana tego nie widzi. Przy większej liczbie sesji test tę przewagę wykrywa coraz pewniej. To nie fałszywy alarm, tylko odpowiedź na inne pytanie niż „czy mediany są równe”.',
});

// ───────────────────────────── predykcja: zawieszenie 60 s ─────────────────────────────

const hang = DATA[HANG_GROUP][HANG_INDEX];
const baseGroups = DATA.map((g) => [...g]);
const longGroups = DATA.map((g, gi) => g.map((v, i) => (gi === HANG_GROUP && i === HANG_INDEX ? HANG_LONG : v)));
const hBase = rankParts(baseGroups).H;
const hLong = rankParts(longGroups).H;
const fBase = anova(baseGroups);
const fLong = anova(longGroups);

const predictLong: PredictTask = {
  kind: 'predykcja',
  id: '8.D3-z4',
  title: 'Zawieszenie jeszcze dłuższe',
  prompt: `W danych lekcji zawieszone ładowanie w Galerii trwa ${fmtNum(hang, 1)} s, a H = ${f2(hBase)}. Zmień je na ${fmtInt(HANG_LONG)} s. **Ile wyniesie H?**`,
  input: { type: 'number', min: 0, max: 30, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'H liczy się z rang, nie z sekund.',
    'Czy ta sesja zmieni miejsce w szeregu, gdy jeszcze się wydłuży?',
    'Wszystkie rangi zostają takie same, więc i sumy rang, i H.',
  ],
  explanation: `Sesja ${fmtNum(hang, 1)} s była już najdłuższa i pozostaje ostatnia w szeregu, więc rangi się nie zmieniają: H = ${f2(hLong)}. Analiza wariancji reaguje odwrotnie: F spada z ${f2(fBase.statistic)} do ${f2(fLong.statistic)} (p = ${f2(fLong.pValue)}), bo dłuższe zawieszenie jeszcze bardziej zawyża rozrzut wewnątrz Galerii.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : Number(answer);
    const d = Math.abs(a - hLong);
    const verdict = d <= 0.05 ? 'trafione' : a < hLong - 0.5 || a > hLong + 0.5 ? 'daleko' : 'blisko';
    const comment =
      a < hLong - 0.05
        ? `Kusi, bo Galeria „wygląda gorzej”. Ale ranga ostatniej sesji zostaje ta sama, więc H = ${f2(hLong)}. Spada za to F analizy wariancji: z ${f2(fBase.statistic)} do ${f2(fLong.statistic)}.`
        : verdict === 'trafione'
          ? `Rangi się nie zmieniają, więc H zostaje ${f2(hLong)}. F analizy wariancji spada z ${f2(fBase.statistic)} do ${f2(fLong.statistic)}.`
          : `H się nie zmienia: ${f2(hLong)}. Większa wartość nie zmienia miejsca w szeregu.`;
    return { truthText: f2(hLong), verdict, comment };
  },
  samples: { correct: Math.round(hLong * 100) / 100, wrong: Math.round(hLong * 50) / 100 },
};

// ───────────────────────────── dobór metody ─────────────────────────────

const chooseMethod: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.D3-z5',
  title: 'Która analiza?',
  prompt: 'Dobierz test do każdej sytuacji.',
  options: [
    { id: 'anova', label: 'analiza wariancji' },
    { id: 'welch', label: 'analiza wariancji Welcha' },
    { id: 'kw', label: 'test Kruskala–Wallisa' },
  ],
  scenarios: [
    { id: 'a', text: `Czas klatki z ${fmtCount(Z5_A.n, 'sesji', 'sesji', 'sesji')} w każdym z ${fmtInt(Z5_A.k)} buildów; rozrzuty grup podobne, bez długiego ogona.`, correct: 'anova', why: `Średnie sesji przy ${fmtCountCase(Z5_A.n, 'sesji', 'sesjach')} w grupie i podobnych rozrzutach — zwykła analiza wariancji (8.D1) jest właściwa i najprostsza.` },
    { id: 'b', text: `Czas klatki: ${fmtCount(Z5_B.k, 'build', 'buildy', 'buildów')} po ${fmtCount(Z5_B.n, 'sesji', 'sesje', 'sesji')} i jeden testowy z ${fmtCountCase(Z5_B.nTest, 'sesją', 'sesjami')} o wiele bardziej rozrzuconymi.`, correct: 'welch', why: 'Pytanie o średnie, ale rozrzuty i liczebności bardzo nierówne — wersja Welcha (8.D2) nie zakłada równych rozrzutów.' },
    { id: 'c', text: 'Czas ładowania stref z długim ogonem i zawieszeniami; pytanie: która strefa ładuje się zwykle dłużej.', correct: 'kw', why: 'Pytanie o „zwykle dłużej”, a pojedyncze zawieszenia rozsadzają średnie i rozrzuty — test na rangach.' },
  ],
  hints: ['Najpierw: pytanie o średnie czy o to, która grupa ma zwykle większe wartości?', 'Przy pytaniu o średnie sprawdź, czy rozrzuty grup są podobne.', 'Podobne rozrzuty — analiza wariancji; bardzo różne — Welch; długi ogon i „zwykle dłużej” — Kruskal–Wallis.'],
  explanation: 'Wybór zależy od pytania (średnia czy przewaga) i od danych (rozrzuty, ogony). Kruskal–Wallis nie jest „bezpieczniejszą analizą wariancji” — odpowiada na inne pytanie.',
  samples: { correct: { a: 'anova', b: 'welch', c: 'kw' }, wrong: { a: 'kw', b: 'anova', c: 'anova' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictLong, chooseMethod];
export const TASK_ORDER = ['8.D3-z1', '8.D3-z2', '8.D3-z3', '8.D3-z4', '8.D3-z5'];
