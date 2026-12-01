/**
 * Lekcja 8.D2 — zadania: trzy stałe (fabryki szablonu karty) + wybór. Liczby liczone z tych samych stałych i funkcji
 * co w krokach (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { fSf, normalQuantile } from '../../stats/dist';
import { welchAnova } from '../../stats/htest';
import { ALPHA, BETA, SDS, SIZES, STREAM_Z3, Z1_GROUPS, Z3_EXPECTED, Z3_SD_BETA, Z3_THRESHOLD, Z3_WORLDS, betaRates, exactGroup, fixedRates, numsOf, share, welchDf2, type BetaRates } from './model';

const ms = (x: number, d = 1): string => fmtFixed(x, d);
const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);

// ───────────────────────────── stałe 1: policz średnią ważoną ─────────────────────────────

const z1Groups = Z1_GROUPS.map(([n, m, sd]) => exactGroup(n, m, sd, normalQuantile));
const z1 = numsOf(z1Groups);
const z1Result = welchAnova(z1Groups);
const describeZ1 = Z1_GROUPS.map(([n, m, sd]) => `${fmtCount(n, 'sesja', 'sesje', 'sesji')}, średnia ${ms(m)} ms, odchylenie ${ms(sd)} ms`).join('; ');
const z1ByCount = z1.n.reduce((a, n, j) => a + n * z1.mean[j], 0) / z1.N;
const z1PlainMean = z1.mean.reduce((a, b) => a + b, 0) / z1.k;
const z1Inverted = (() => {
  const v = z1.variance.map((x, j) => x / z1.n[j]);
  return v.reduce((a, x, j) => a + x * z1.mean[j], 0) / v.reduce((a, b) => a + b, 0);
})();
const z1SumWM = z1.w.reduce((a, w, j) => a + w * z1.mean[j], 0);

const byHand = byHandTask({
  id: '8.D2-z1',
  prompt: `Trzy buildy: ${describeZ1}. Ile wynosi średnia ważona, której używa analiza wariancji Welcha?`,
  result: z1Result,
  answer: z1.mw,
  digits: 2,
  tolerance: 0.02,
  unit: 'ms',
  solution: [
    `Waga = liczba sesji / wariancja, a wariancja to odchylenie do kwadratu: ${Z1_GROUPS.map(([n, , sd]) => `${fmtInt(n)} / ${fmtNum(sd, 1)}² = ${fmtNum(n / sd ** 2, 2)}`).join('; ')}.`,
    `Suma wag = ${z1.w.map((w) => fmtNum(w, 2)).join(' + ')} = ${fmtNum(z1.W, 2)}.`,
    `Średnia ważona = suma (waga × średnia) / suma wag = ${fmtNum(z1SumWM, 2)} / ${fmtNum(z1.W, 2)} = ${ms(z1.mw, 2)} ms.`,
  ],
  mistakes: [
    { value: z1ByCount, message: 'To średnia ważona samą liczbą sesji, czyli zwykła średnia ogólna. Welch waży też rozrzutem: grupa z dużym rozrzutem dostaje mniejszą wagę.' },
    { value: z1PlainMean, message: 'To zwykła średnia trzech średnich, z jednakowymi wagami. Grupy mają różną liczbę sesji i różny rozrzut, więc nie liczą się jednakowo.' },
    { value: z1Inverted, message: 'Wagi wyszły odwrócone: dzielisz wariancję przez liczbę sesji zamiast liczby sesji przez wariancję. Większy rozrzut ma dawać mniejszą wagę, nie większą.' },
  ],
  hints: [
    'Każda średnia ma swoją wagę; policz ją z liczby sesji i rozrzutu grupy.',
    `Wagi: ${Z1_GROUPS.map(([n, , sd]) => fmtNum(n / sd ** 2, 2)).join('; ')}.`,
    `(${z1.w.map((w, j) => `${fmtNum(w, 2)} × ${fmtNum(z1.mean[j], 0)}`).join(' + ')}) / ${fmtNum(z1.W, 2)} = ${fmtNum(z1SumWM, 2)} / ${fmtNum(z1.W, 2)} = ${ms(z1.mw, 2)}.`,
  ],
  explanation: `Zwykła średnia ogólna to ${ms(z1.grand)}, ważona Welcha ${ms(z1.mw, 2)}: mała, rozrzucona grupa nie ciągnie środka. F Welcha = ${ms(z1.Fw, 2)} przy stopniach swobody (${fmtInt(z1.k - 1)}; ${ms(z1.df2, 1)}), ${pEq(z1.pw)}. Zwykła analiza wariancji: F = ${ms(z1.F, 2)}, ${pEq(z1.p)} — mała, rozrzucona grupa znów „robiła” efekt.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = [200, 180, 15, 12];
const E_SD = [2, 2, 6, 7];
const E_F = 4.2;
const E_TOTAL = E_N.reduce((a, b) => a + b, 0);
const E_DF = E_TOTAL - E_N.length;
const E_P = fSf(E_F, E_N.length - 1, E_DF);
const eDf2 = welchDf2(E_N, E_SD);

const findError = findErrorTask({
  id: '8.D2-z2',
  context: 'Notatka analityka po porównaniu czterech stref (średni czas klatki sesji).',
  segments: [
    { text: `Cztery strefy, sesji: ${E_N.map((n) => fmtInt(n)).join(', ')}; odchylenia ${E_SD.map((s) => fmtNum(s)).join(', ')} ms.`, isError: false, why: 'Dobrze: to opis danych. Pokazuje, że grupy są bardzo nierówne i liczebnościami, i rozrzutem.' },
    {
      text: `Analiza wariancji: F = ${fmtNum(E_F, 1)}, ${pEq(E_P)} — strefy się różnią.`,
      isError: true,
      why: `Dwie małe strefy mają odchylenia ${fmtNum(E_SD[2])} i ${fmtNum(E_SD[3])} ms przy ${fmtNum(E_SD[0])} ms w dużych. Zwykła analiza dzieli przez jeden wspólny szum, więc zaniża niepewność małych grup i alarmuje za często. Tu trzeba Welcha.`,
    },
    {
      text: `Stopnie swobody mianownika: ${fmtInt(E_TOTAL)} − ${fmtInt(E_N.length)} = ${fmtInt(E_DF)}.`,
      isError: true,
      why: `To stopnie zwykłej analizy. W Welchu liczy się je z wariancji i liczebności grup; tu wychodzi ok. ${fmtInt(eDf2)}, bo rządzą nimi dwie najmniejsze grupy.`,
    },
    { text: 'Każdą średnią podaję z przedziałem.', isError: false, why: 'Dobrze: przedział mówi, ile wiadomo o każdej średniej z osobna. Małe grupy dostaną szerokie przedziały.' },
  ],
  correctReasoning: `Grupy są nierówne i liczebnościami, i rozrzutem, więc właściwa jest analiza wariancji Welcha. Jej stopnie swobody mianownika liczy się z grup (tu ok. ${fmtInt(eDf2)}, a nie ${fmtInt(E_DF)}). Opis danych i przedziały są poprawne.`,
  hints: ['Które grupy są małe i bardzo rozrzucone?', 'Skąd biorą się stopnie swobody w analizie Welcha?', 'Błędne są zdanie o wyniku zwykłej analizy i zdanie o stopniach swobody.'],
  explanation: 'Dwa typowe skróty: ufać zwykłej analizie wariancji przy nierównych grupach i liczyć stopnie swobody „wszystkie − grupy”.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const betaMemo = new Map<number, BetaRates>();
function betaFor(env: Env): BetaRates {
  let r = betaMemo.get(env.seed);
  if (!r) betaMemo.set(env.seed, (r = betaRates(env.rng(STREAM_Z3), Z3_WORLDS)));
  return r;
}

const breakAssumption = breakAssumptionTask({
  id: '8.D2-z3',
  prompt: `Świat bez efektu: ${SIZES.map((n) => fmtInt(n)).join(' + ')} sesji, odchylenia ${ms(SDS[0])} / ${ms(SDS[1])} ms i odchylenie bety z suwaka. Znajdź **najmniejsze** odchylenie bety, przy którym zwykła analiza wariancji alarmuje w ponad ${fmtPct(Z3_THRESHOLD, 0)} światów — i sprawdź, ile alarmuje wtedy Welch.`,
  param: { id: 'sdBeta', label: 'odchylenie bety', values: Z3_SD_BETA, format: (v) => `${ms(v)} ms` },
  rates: (env) => betaFor(env).ordinary,
  threshold: Z3_THRESHOLD,
  pick: 'smallest',
  expected: Z3_EXPECTED,
  worlds: Z3_WORLDS,
  rateName: 'fałszywe alarmy zwykłej analizy',
  readouts: (value, env) => {
    const k = Z3_SD_BETA.indexOf(value);
    const w = betaFor(env).welch[k];
    return [{ label: 'fałszywe alarmy Welcha (to samo ustawienie)', text: fmtPct(w, 1), value: w }];
  },
  hints: [
    `Przy najmniejszym ustawieniu wszystkie trzy grupy mają ten sam rozrzut.`,
    'Mała grupa z dużym rozrzutem ma zaniżony wspólny szum, więc jej średnia za często wygląda na odstającą.',
    `Przejście przez próg leży między ${ms(Z3_SD_BETA[1])} a ${ms(Z3_SD_BETA[2])} ms.`,
  ],
  explanation: `Zwykła analiza dzieli przez wspólny szum, w którym dominują dwie duże grupy o małym rozrzucie. Beta z dużym rozrzutem ma więc szum zaniżony i jej średnia za często wygląda na odstającą. Welch liczy szum każdej grupy osobno i przy każdym ustawieniu trzyma się blisko ${fmtPct(ALPHA, 0)}.`,
});

// ───────────────────────────── wybór: kiedy zwykła jest za ostrożna ─────────────────────────────

const rev = fixedRates('zamiana');
const revOrd = fmtPct(share(rev.ordinary, rev.worlds), 1);
const revWelch = fmtPct(share(rev.welch, rev.worlds), 1);

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.D2-z4',
  title: 'Kiedy zwykła analiza jest za ostrożna',
  prompt: `Kiedy zwykła analiza wariancji alarmuje **rzadziej** niż w ${fmtPct(ALPHA, 0)} światów bez efektu?`,
  options: [
    {
      id: 'duza-duzy',
      text: 'gdy duża grupa ma duży rozrzut, a małe grupy mały',
      correct: true,
      why: `Tak: wspólny szum jest wtedy zdominowany przez dużą grupę, więc zawyża szum małych grup, a ich średnie rzadko wyglądają na odstające. W symulacji odwróconego układu (${fmtInt(SIZES[BETA])} + ${fmtInt(SIZES[BETA])} sesji z odchyleniem ${ms(SDS[0])} ms i ${fmtInt(SIZES[0])} sesji z odchyleniem ${ms(SDS[BETA])} ms) zwykła alarmuje w ${revOrd} światów, a Welch w ${revWelch}.`,
    },
    {
      id: 'mala-duzy',
      text: 'gdy mała grupa ma duży rozrzut',
      correct: false,
      why: 'Kusi, bo to ten układ z lekcji, w którym coś szwankuje. Ale tam jest odwrotnie: wspólny szum jest za mały dla rozrzuconej bety, więc alarmów jest za dużo.',
    },
    {
      id: 'wszystkie-duze',
      text: 'gdy wszystkie grupy są duże',
      correct: false,
      why: 'Kusi, bo duże próby wydają się bezpieczne. Ale przy podobnych liczebnościach różne odchylenia mało szkodzą zwykłej analizie: jej błąd jest wtedy mały w obie strony.',
    },
    {
      id: 'nigdy',
      text: 'nigdy, bo zwykła alarmuje tylko za często',
      correct: false,
      why: 'Kusi, bo zwykle mówi się tylko o „za częstych” alarmach. Ale błąd ma dwa kierunki, zależnie od tego, czy duży rozrzut siedzi w małej, czy w dużej grupie.',
    },
  ],
  hints: [
    'Zastanów się, co dzieje się z jednym wspólnym szumem, gdy najwięcej sesji ma jedna grupa.',
    'Wspólny szum jest średnią ważoną liczbą sesji, więc tę grupę, która ma najwięcej sesji, słyszy najlepiej.',
    'Gdy duża grupa jest rozrzucona, wspólny szum rośnie i dla małych, spokojnych grup jest za duży; ich średnie rzadko wyglądają na odstające.',
  ],
  explanation: 'Zwykła analiza wariancji ma jeden wspólny szum, w którym głos grupy zależy od jej liczby sesji. Błąd ma więc dwa kierunki: za dużo alarmów, gdy duży rozrzut siedzi w małej grupie, za mało, gdy w dużej.',
  samples: { correct: ['duza-duzy'], wrong: ['mala-duzy'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.D2-z1', '8.D2-z2', '8.D2-z3', '8.D2-z4'];
