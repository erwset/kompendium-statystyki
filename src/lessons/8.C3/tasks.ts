/**
 * Lekcja 8.C3 — zadania: trzy stałe (fabryki szablonu karty) + dobierz metodę.
 * Liczby z danych zadań liczone tutaj z tych samych stałych i funkcji (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, Task } from '../../engine/types';
import { binomialTest } from '../../stats/htest';
import {
  ALPHA, COPY, GROUP_EXPECTED, GROUP_SIZES, GROUP_THRESHOLD, GROUP_WORLDS, HALF, N_TESTERS, STREAM_GROUPS,
  arrangements, exactAlarmRate, groupRates, signP,
} from './model';

// ───────────────────────────── stałe 1: policz wartość p ręcznie ─────────────────────────────

const Z1_N = 12;
const Z1_BETTER = 9;
const Z1_WORSE = Z1_N - Z1_BETTER;
const z1 = binomialTest(Z1_WORSE, Z1_N, HALF);
const z1Total = 2 ** Z1_N;
const z1Ways = Array.from({ length: Z1_WORSE + 1 }, (_, k) => arrangements(k, Z1_N));
const z1Tail = z1Ways.reduce((a, b) => a + b, 0);
const z1One = z1Tail / z1Total;
const z1Exact = z1Ways[Z1_WORSE] / z1Total;

const byHand = byHandTask({
  id: '8.C3-z1',
  title: 'Policz wartość p ręcznie',
  prompt: `${fmtInt(Z1_N)} graczy: ${fmtInt(Z1_BETTER)} przyspieszyło, ${fmtInt(Z1_WORSE)} zwolniło. Ile wynosi wartość p dwustronna testu znaków?`,
  result: z1,
  answer: z1.pValue,
  digits: 3,
  tolerance: 0.005,
  solution: [
    `Wszystkich układów kierunków dla ${fmtInt(Z1_N)} graczy jest ${fmtInt(2)} do potęgi ${fmtInt(Z1_N)} = ${fmtInt(z1Total)}.`,
    `Układów z k „gorzej” jest tyle, ile kombinacji ${fmtInt(Z1_N)} po k (zob. 2.8): dla k = ${z1Ways.map((_, k) => k).join(', ')} to ${z1Ways.map((w) => fmtInt(w)).join(', ')}.`,
    `Szansa co najwyżej ${fmtInt(Z1_WORSE)} „gorzej” to ${z1Ways.map((w) => fmtInt(w)).join(' + ')} = ${fmtInt(z1Tail)} układów, czyli ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1One, 4)}.`,
    `p = ${fmtInt(2)} × ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1.pValue, 3)}.`,
  ],
  mistakes: [
    { value: z1One, tolerance: 0.002, message: 'To jeden ogon. Test dwustronny dokłada lustrzany ogon po stronie „płynniej”.' },
    { value: z1Exact, tolerance: 0.002, message: 'Liczysz tylko słupek z dokładnie tyloma „gorzej”. W ogonie leżą też układy z mniejszą liczbą „gorzej”, a drugi ogon trzeba dołożyć.' },
    { value: 2 * z1Exact, tolerance: 0.002, message: 'Lustrzany ogon jest dołożony, ale w każdym ogonie policzono tylko jeden słupek. W ogonie leżą też układy z mniejszą liczbą „gorzej”.' },
  ],
  hints: [
    `Liczba układów, w których „gorzej” jest dokładnie k razy, to liczba kombinacji ${fmtInt(Z1_N)} po k (zob. 2.8).`,
    `Zsumuj układy dla k = ${z1Ways.map((_, k) => k).join(', ')}.`,
    `p = ${fmtInt(2)} × (${z1Ways.map((w) => fmtInt(w)).join(' + ')}) / ${fmtInt(z1Total)} = ${fmtInt(2)} × ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1.pValue, 3)}`,
  ],
  explanation: `Dwa ogony po ${fmtFixed(z1One, 4)} dają ${fmtFixed(z1.pValue, 3)}. Przy ${fmtInt(Z1_N)} graczach nawet ${fmtInt(Z1_BETTER)} do ${fmtInt(Z1_WORSE)} nie wystarcza, żeby zejść poniżej ${fmtFixed(ALPHA, 2)}: mała liczba par to mało dowodów.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_BETTER = 60;
const E_WORSE = 45;
const E_SAME = 95;
const E_ALL = E_BETTER + E_WORSE + E_SAME;
const E_CHANGED = E_BETTER + E_WORSE;
const E_P = signP(E_WORSE, E_CHANGED);

const findError = findErrorTask({
  id: '8.C3-z2',
  context: 'Notatka analityka po ankiecie o buildzie.',
  segments: [
    { text: `Ankieta: ${fmtInt(E_BETTER)} graczy oceniło nowy build lepiej, ${fmtInt(E_WORSE)} gorzej, ${fmtInt(E_SAME)} bez zmian.`, isError: false, why: `Dobrze: ${fmtInt(E_BETTER)} + ${fmtInt(E_WORSE)} + ${fmtInt(E_SAME)} = ${fmtInt(E_ALL)}, a gracze bez zmian są nazwani osobno.` },
    { text: `Odsetek lepszych: ${fmtInt(E_BETTER)} / ${fmtInt(E_ALL)} = ${fmtPct(E_BETTER / E_ALL)}, czyli mniejszość: build nie pomógł.`, isError: true, why: `Test pyta o zmienionych: ${fmtInt(E_BETTER)} / ${fmtInt(E_CHANGED)} = ${fmtPct(E_BETTER / E_CHANGED)}. Obojętnych (${fmtInt(E_SAME)} z ${fmtInt(E_ALL)}) raportujemy osobno i nie wliczamy do mianownika.` },
    { text: `Test znaków: ${fmtInt(E_BETTER)} kontra ${fmtInt(E_WORSE)}, p = ${fmtFixed(E_P, 2)}.`, isError: false, why: `Dobrze: ${fmtInt(E_BETTER)} + ${fmtInt(E_WORSE)} = ${fmtInt(E_CHANGED)} zmienionych, a p dwustronne dla ${fmtInt(E_WORSE)} z ${fmtInt(E_CHANGED)} wynosi ${fmtFixed(E_P, 2)}.` },
    { text: 'Gracze wiedzieli, który build jest nowy.', isError: true, why: 'To wada projektu (założenie o ślepej kolejności): wiedza o tym, który build jest nowy, podpowiada odpowiedź, więc wynik testu nie mówi tylko o samym buildzie.' },
  ],
  correctReasoning: `Odsetek liczymy wśród zmienionych: ${fmtInt(E_BETTER)} / ${fmtInt(E_CHANGED)} = ${fmtPct(E_BETTER / E_CHANGED)}, a obojętnych raportujemy osobno. Gracze nie powinni wiedzieć, który build jest nowy.`,
  hints: [
    'Kogo liczy test znaków: wszystkich ankietowanych czy tylko tych, którzy zauważyli zmianę?',
    'Co gracze wiedzieli o kolejności buildów i jak to może wpłynąć na ich odpowiedź?',
    `Poprawnie: ${fmtInt(E_BETTER)} / ${fmtInt(E_CHANGED)} = ${fmtPct(E_BETTER / E_CHANGED)} wśród zmienionych (obojętni osobno), a wiedza o tym, który build jest nowy, psuje założenie o ślepej kolejności.`,
  ],
  explanation: 'Dwa skróty: odsetek liczony na wszystkich zamiast na zmienionych oraz ankieta, w której gracze znają kolejność buildów.',
});

// ───────────────────────────── stałe 3: grupy znajomych ─────────────────────────────

const groupsOf = (k: number): string => fmtCount(N_TESTERS / k, 'grupa', 'grupy', 'grup');

const breakAssumption = breakAssumptionTask({
  id: '8.C3-z3',
  title: 'Złam założenie: grupy znajomych',
  prompt: `${fmtCount(N_TESTERS, 'tester', 'testerzy', 'testerów')}, build niczego nie zmienia: każdy powiedziałby „płynniej” albo „gorzej” po pół na pół. Ale testerzy są podzieleni na grupy znajomych: każdy z szansą ${fmtFixed(COPY, 1)} powtarza zdanie swojej grupy, a z szansą ${fmtFixed(1 - COPY, 1)} odpowiada sam. Suwak „wielkość grup” mówi, ilu testerów liczy jedna grupa. Znajdź **najmniejszą** wielkość grup, przy której test znaków alarmuje w ponad ${fmtPct(GROUP_THRESHOLD)} światów bez efektu.`,
  param: { id: 'k', label: 'wielkość grup', values: GROUP_SIZES, format: (v) => fmtInt(v) },
  rates: (env: Env) => groupRates(env.rng(STREAM_GROUPS), GROUP_WORLDS),
  threshold: GROUP_THRESHOLD,
  pick: 'smallest',
  expected: GROUP_EXPECTED,
  worlds: GROUP_WORLDS,
  rateName: 'fałszywe alarmy testu znaków',
  readouts: (value) => [{ label: 'liczba grup', text: groupsOf(value), value: N_TESTERS / value }],
  hints: [
    'Przy grupach jednoosobowych odpowiedzi są niezależne, więc odsetek alarmów jest taki, jaki obiecuje test.',
    'Grupa działa jak kilka kopii jednej odpowiedzi, więc skrajne wyniki zdarzają się częściej niż w rozkładzie dwumianowym.',
    `Odsetek przekracza ${fmtPct(GROUP_THRESHOLD)} gdzieś między ${fmtInt(GROUP_SIZES[1])} a ${fmtInt(GROUP_SIZES[2])}.`,
  ],
  explanation: `Grupa znajomych działa jak kilka kopii jednej odpowiedzi: ${fmtInt(N_TESTERS)} testerów to wtedy mniej niezależnych głosów, a odpowiedzi skupiają się po jednej stronie. Skrajne wyniki zdarzają się częściej, niż mówi rozkład dwumianowy, więc test alarmuje za często. Przy grupach jednoosobowych test naprawdę alarmuje w ${fmtPct(exactAlarmRate(N_TESTERS), 1)} światów (słupek z ${fmtInt(GROUP_WORLDS)} światów pokazuje wynik bliski tej liczbie), czyli poniżej ${fmtPct(ALPHA)}, bo test dokładny jest dyskretny (zob. 8.A5). Test znaków zakłada niezależnych testerów: gdy znajomi odpowiadają razem, liczyć trzeba grupy, nie osoby.`,
});

// ───────────────────────────── dobierz metodę ─────────────────────────────

const M_TESTERS = 50;
const M_ZONES = 20;
const M_PLAYERS = 200;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.C3-z4',
  title: 'Dobierz test dla par',
  prompt: 'Do każdej sytuacji dobierz test dla par, który wykorzysta dane, nie marnując informacji i nie ufając liczbom, którym ufać nie warto.',
  options: [
    { id: 'znakow', label: 'test znaków dla par' },
    { id: 'wilcoxon', label: 'test Wilcoxona dla par' },
    { id: 't', label: 'test t dla par' },
  ],
  scenarios: [
    { id: 'a', text: `${fmtInt(M_TESTERS)} testerów ocenia w ankiecie, czy nowy build działa „lepiej” czy „gorzej” niż stary.`, correct: 'znakow', why: 'Kierunek to wszystko, co mamy: test znaków nie marnuje tu niczego. Ani Wilcoxon, ani t nie mają tu wielkości zmian, które mogłyby ocenić.' },
    { id: 'b', text: `${fmtInt(M_ZONES)} stref, w każdej średni czas klatki przed i po buildzie w ms; dwie strefy miały awarię i ich różnice są ogromne.`, correct: 'wilcoxon', why: 'Są milisekundy, więc znaki marnowałyby wielkości. Dwie ogromne różnice rozregulowałyby średnią i test t, a rangi traktują je tylko jako dwie największe.' },
    { id: 'c', text: `${fmtInt(M_PLAYERS)} graczy, różnice czasu klatki w ms rozkładają się mniej więcej jak dzwon, a pytanie brzmi, ile średnio zyskuje gracz.`, correct: 't', why: 'Pytanie dotyczy średniej, a różnice są bliskie dzwonu, więc test t dla par jest najmocniejszy i odpowiada wprost na pytanie o łączny zysk.' },
  ],
  hints: [
    'Zapytaj, jakie dane masz: sam kierunek czy wielkości w milisekundach?',
    'Przy milisekundach rozstrzyga kształt różnic: skrajne wartości psują średnią, ale nie rangi.',
    'Ankieta „lepiej / gorzej” to znaki, różnice z awariami to rangi, różnice bliskie dzwonu przy pytaniu o średnią to test t.',
  ],
  explanation: 'Test znaków wybieramy, gdy dane mają tylko kierunek albo wielkości są niewiarygodne. Gdy mamy milisekundy, rangi (Wilcoxon) i średnia (t) wykorzystują więcej informacji, a wybór między nimi zależy od skrajnych różnic i od pytania.',
  samples: { correct: { a: 'znakow', b: 'wilcoxon', c: 't' }, wrong: { a: 't', b: 'znakow', c: 'wilcoxon' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [method];
export const TASK_ORDER = ['8.C3-z1', '8.C3-z2', '8.C3-z3', '8.C3-z4'];
