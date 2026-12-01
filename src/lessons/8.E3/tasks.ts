/**
 * Lekcja 8.E3 — zadania: trzy stałe (policz A² ręcznie, znajdź błąd w notatce, złam założenie dopasowaniem parametrów).
 * Liczby w tekstach liczone z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { BlockItem, Env, LabelItem, ManipulationTask } from '../../engine/types';
import { AD_LIMIT, ALPHA, FIT_LABELS, FIT_MODES, FIT_THRESHOLD, FIT_WORLDS, N, STREAM_FIT, fitAlarmRates, resultFromLevels } from './model';

const f2 = (v: number): string => fmtFixed(v, 2);
const f3 = (v: number): string => fmtFixed(v, 3);

// ───────────────────────────── stałe 1: policz A² ręcznie ─────────────────────────────

/** Trzy ładowania przeliczone na poziom dystrybuanty specyfikacji (rosnąco). */
const U = [0.1, 0.5, 0.97];
const n1 = U.length;
const ln = (x: number): number => Math.log(x);
const ln3 = (x: number): number => Math.round(ln(x) * 1000) / 1000;
const partner = (i: number): number => U[n1 - 1 - i];
/** Waga pary i (numeracja od 0): 2i − 1 dla i liczonego od 1. */
const w = (i: number): number => 2 * i + 1;
const pairs = U.map((u, i) => w(i) * (ln(u) + ln(1 - partner(i))));
const pairsNoReverse = U.map((u, i) => w(i) * (ln(u) + ln(1 - u)));
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const S = sum(pairs);
/** Te same iloczyny z logarytmami zaokrąglonymi do trzech miejsc, jak w treści zadania. */
const pairsShown = U.map((u, i) => w(i) * (ln3(u) + ln3(1 - partner(i))));
const SShown = sum(pairsShown);
const a2Shown = -n1 - SShown / n1;
const t1 = resultFromLevels(U);

const byHand = byHandTask({
  id: '8.E3-z1',
  prompt: `Trzy ładowania przeliczone na poziom dystrybuanty specyfikacji (od najmniejszego): ${U.map((u) => f2(u)).join('; ')}. Logarytmy naturalne: ln ${f2(U[0])} = ${f3(ln3(U[0]))}; ln ${f2(U[1])} = ${f3(ln3(U[1]))}; ln ${f2(U[2])} = ${f3(ln3(U[2]))}; ln ${f2(1 - U[2])} = ${f3(ln3(1 - U[2]))}; ln ${f2(1 - U[0])} = ${f3(ln3(1 - U[0]))}. Policz A² ze wzoru roboczego: A² = −liczba danych − (suma po i z (2i − 1) × [ln(poziom i-tego od dołu) + ln(1 − poziom i-tego od góry)]) / liczba danych, gdzie 2i − 1 to ${[0, 1, 2].map((i) => fmtInt(w(i))).join(', ')}.`,
  result: t1,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `i = 1 łączy poziom ${f2(U[0])} z poziomem ${f2(U[2])} (1 − ${f2(U[2])} = ${f2(1 - U[2])}): ${fmtInt(w(0))} × (${f3(ln3(U[0]))} + (${f3(ln3(1 - U[2]))})) = ${f3(pairsShown[0])}.`,
    `i = 2 łączy poziom ${f2(U[1])} z nim samym: ${fmtInt(w(1))} × (${f3(ln3(U[1]))} + (${f3(ln3(1 - U[1]))})) = ${f3(pairsShown[1])}.`,
    `i = 3 łączy poziom ${f2(U[2])} z poziomem ${f2(U[0])} (1 − ${f2(U[0])} = ${f2(1 - U[0])}): ${fmtInt(w(2))} × (${f3(ln3(U[2]))} + (${f3(ln3(1 - U[0]))})) = ${f3(pairsShown[2])}.`,
    `Suma par = ${f3(pairsShown[0])} + (${f3(pairsShown[1])}) + (${f3(pairsShown[2])}) = ${f3(SShown)}.`,
    `A² = −${fmtInt(n1)} − (${f3(SShown)}) / ${fmtInt(n1)} = ${f3(a2Shown)}, po zaokrągleniu ${f2(t1.statistic)} (z dokładniejszymi logarytmami ${f3(t1.statistic)}).`,
  ],
  mistakes: [
    { value: -n1 + S / n1, message: 'Suma par jest ujemna, więc odejmując ją, dodajesz jej wartość bezwzględną. Sprawdź znak przed sumą.' },
    { value: -n1 - sum(pairsNoReverse) / n1, message: 'Para łączy poziom z drugiego końca: w drugim logarytmie bierzemy 1 − poziom i-tego od GÓRY, a nie od dołu.' },
    { value: -S / n1, message: 'Zabrakło członu −liczba danych: od ilorazu sumy przez liczbę danych trzeba jeszcze odjąć liczbę danych.' },
  ],
  hints: [
    'Do każdej pary bierzesz poziom z drugiego końca listy.',
    `Trzy iloczyny: ${pairsShown.map((v) => f3(v)).join('; ')}.`,
    `A² = −${fmtInt(n1)} − (${f3(SShown)}) / ${fmtInt(n1)}.`,
  ],
  explanation: `Największy pojedynczy składnik to ln ${f2(1 - U[2])} = ${f3(ln3(1 - U[2]))}: poziom ${f2(U[2])} jest blisko 100%, więc „zostaje” mało specyfikacji i logarytm mocno spada. Tak waga ogonów wchodzi do wzoru roboczego.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const FE_N = 500;
const FE_P = 0.002;

const findError = findErrorTask({
  id: '8.E3-z2',
  context: 'Notatka analityka po sprawdzeniu czasów ładowania strefy Taras w nowym buildzie.',
  segments: [
    {
      text: `Porównałem ${fmtInt(FE_N)} czasów ładowania z rozkładem logarytmiczno-normalnym o medianie i rozrzucie policzonych z tych samych ${fmtInt(FE_N)} czasów, test AD, granica ${f2(AD_LIMIT)}.`,
      isError: true,
      why: `Krzywa dopasowana do tych samych danych przylega do schodków, więc A² wychodzi za małe, a granica ${f2(AD_LIMIT)} (dla rozkładu ustalonego z góry) jest zbyt łagodna: test prawie nie alarmuje. Potrzebne są tablice dla parametrów z danych albo symulacja z dopasowaniem (zob. 8.E4).`,
    },
    { text: 'Każde ładowanie pochodzi z innej sesji, a sesje z różnych graczy.', isError: false, why: 'Dobrze: ładowania są niezależne, a to założenie testu.' },
    { text: 'Wybrałem AD zamiast KS, bo interesuje nas ogon (zawieszone ładowania).', isError: false, why: 'Dobrze: AD waży ogony mocniej niż KS, więc pasuje do pytania o zawieszone ładowania.' },
    {
      text: `AD dało p = ${fmtFixed(FE_P, 3)}, więc mediana ładowania jest wyższa niż w specyfikacji.`,
      isError: true,
      why: 'Test zgodności mówi tylko, że coś się nie zgadza. Gdzie, pokazuje rozbicie A² i wykres. Niezgodność może leżeć w ogonie przy niezmienionej medianie, jak w tej lekcji.',
    },
  ],
  correctReasoning: `Parametry krzywej muszą być ustalone z góry (albo trzeba użyć tablic dla parametrów z danych). Mała wartość p mówi, że dane nie zgadzają się ze specyfikacją, ale nie mówi, w którym miejscu osi.`,
  hints: ['Skąd wzięto parametry krzywej, z którą porównywano dane?', 'Na jakie pytanie odpowiada test zgodności?', 'Błędne są zdania o parametrach policzonych z tych samych danych i o wniosku dotyczącym mediany.'],
  explanation: 'Dwa typowe skróty: dopasowanie krzywej do tych samych danych (test traci czułość) i odczytywanie z odrzucenia zgodności, gdzie leży niezgodność.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

interface FitState {
  value: number;
  rates: number[];
}

const memo = new Map<number, number[]>();
function ratesFor(env: Env): number[] {
  let r = memo.get(env.seed);
  if (!r) {
    r = fitAlarmRates(env.rng(STREAM_FIT));
    memo.set(env.seed, r);
  }
  return r;
}
const VALUES = FIT_MODES.map((_, i) => i);
const setting = (v: number): string => `${fmtInt(v)} = ${FIT_LABELS[FIT_MODES[v]]}`;
/** Pierwsze (najmniejsze) ustawienie, przy którym odsetek alarmów jest poniżej progu. */
const firstBelow = (rates: number[]): number | null => {
  const ok = VALUES.filter((v) => rates[v] < FIT_THRESHOLD);
  return ok.length > 0 ? Math.min(...ok) : null;
};
const SCALE_MAX = 0.1;
const BASE = -2.4;
const heightOf = (rate: number): number => (Math.min(rate, SCALE_MAX) / SCALE_MAX) * 6;
const area = SCENE_AREA.zadania;

const breakAssumption: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.E3-z3',
  title: 'Złam założenie: dopasuj krzywą do danych',
  prompt: `Dane są naprawdę logarytmiczno-normalne (zgodne ze specyfikacją), ${fmtInt(N)} ładowań. Przełącznik „co liczymy z tych samych danych”: ${VALUES.map(setting).join(', ')}. Granica A² zawsze wynosi ${f2(AD_LIMIT)} (jak dla rozkładu ustalonego z góry). Każde ustawienie to ${fmtInt(FIT_WORLDS)} światów na tych samych liczbach losowych. **Znajdź pierwsze (najmniejsze) ustawienie, przy którym rzeczywisty odsetek alarmów spada poniżej ${fmtPct(FIT_THRESHOLD)}.**`,
  hints: [
    `Ustawienie 0 daje odsetek alarmów bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Dopasowanie położenia krzywej najbardziej zbliża ją do schodków.',
    'Porównaj odsetki alarmów dla ustawień „tylko rozrzut” i „tylko medianę” w odczycie.',
  ],
  explanation: `Krzywa przesunięta do danych przylega do schodków, więc A² wychodzi za małe, a granica ${f2(AD_LIMIT)} robi się zbyt łagodna: test traci słuch. Samo dopasowanie mediany zbija odsetek alarmów prawie do zera, dopasowanie rozrzutu prawie nic nie zmienia. Dla normalności dlatego istnieją osobne tablice (8.E4).`,
  samples: { correct: { fit: 2 }, wrong: { fit: 1 } },
  demo: {
    params: [{ id: 'fit', label: 'co liczymy z tych samych danych', kind: 'slider', default: 0, values: VALUES, format: setting }],
    intro: `Każde ustawienie to ${fmtInt(FIT_WORLDS)} światów zgodnych ze specyfikacją na tych samych liczbach losowych; słupek pokazuje odsetek fałszywych alarmów AD na tle progu ${fmtPct(FIT_THRESHOLD)}.`,
    init: (env): FitState => ({ value: VALUES.includes(Number(env.params.fit)) ? Number(env.params.fit) : 0, rates: ratesFor(env) }),
    view: (s: FitState) => {
      const rate = s.rates[s.value];
      const h = Math.max(heightOf(rate), 0.001);
      const bar: BlockItem = { key: 'bar', pos: [0, BASE + h / 2, 0], size: [3, h, 0.1], color: rate < FIT_THRESHOLD ? 'blue' : 'orange' };
      const labels: LabelItem[] = [
        { key: 'rate', pos: [0, BASE + heightOf(rate) + 0.5, 0], text: fmtPct(rate, 1), style: 'value', anchor: 'center' },
        { key: 'thr', pos: [3.4, BASE + heightOf(FIT_THRESHOLD), 0], text: `próg ${fmtPct(FIT_THRESHOLD)}`, style: 'muted', anchor: 'left' },
        { key: 'set', pos: [0, BASE - 0.6, 0], text: setting(s.value), style: 'title', anchor: 'center', keepLit: true },
        { key: 'name', pos: [0, BASE + 7.2, 0], text: `fałszywe alarmy AD (${fmtInt(FIT_WORLDS)} światów)`, style: 'muted', anchor: 'center' },
      ];
      return {
        camera: flatCamera(14, Math.max(9, (14 * area.H) / area.W), [0, 0.6, 0]),
        actors: [
          { kind: 'blocks', id: 'fit-bar', shape: 'box', items: [bar] },
          { kind: 'lines', id: 'fit-thr', series: [{ key: 'thr', points: [[-3, BASE + heightOf(FIT_THRESHOLD), 0.1], [3.2, BASE + heightOf(FIT_THRESHOLD), 0.1]], color: 'ink', dashed: true, width: 2 }] },
          { kind: 'labels', id: 'fit-labels', items: labels },
        ],
        caption: `Odsetek fałszywych alarmów przy ustawieniu „${setting(s.value)}” na tle progu.`,
      };
    },
    readouts: (s: FitState) => [{ label: 'fałszywe alarmy AD', text: fmtPct(s.rates[s.value], 1), value: s.rates[s.value], strong: true }],
  },
  check: (state) => {
    const s = state as FitState;
    const rate = s.rates[s.value];
    const head = `Przy ustawieniu „${setting(s.value)}”: ${fmtPct(rate, 1)} (próg ${fmtPct(FIT_THRESHOLD)}) —`;
    if (!(rate < FIT_THRESHOLD)) return { ok: false, status: `${head} nie schodzi poniżej progu.` };
    if (firstBelow(s.rates) === s.value) return { ok: true, status: `${head} poniżej progu i to pierwsze takie ustawienie.` };
    return { ok: false, status: `${head} poniżej progu, ale wcześniejsze ustawienie też go osiąga.` };
  },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const TASK_ORDER = ['8.E3-z1', '8.E3-z2', '8.E3-z3'];
