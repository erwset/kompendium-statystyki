/**
 * Lekcja 8.H5 — zadania: trzy stałe (fabryki szablonu karty) + dobór metody. Predykcja „mapa z samego szumu” jest w kroku 3.
 * Liczby z danych zadań liczone tutaj (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ManipulationTask, MethodTask, Task } from '../../engine/types';
import { getisOrdGiStar } from '../../stats/htest';
import { ALPHA, BH_COUNT, BH_HOT, CELLS, RAW_COUNT, RARE_MEANS, RARE_THRESHOLD, RARE_WORLDS, STREAM_RARE, giTest, rareRates } from './model';

// ───────────────────────────── stałe 1: Gi* w Tunelu ─────────────────────────────

export const TUNNEL = [18, 19, 21, 23, 21, 18];
const T = TUNNEL.length;
/** Odcinek, który liczymy (numer od 1), i jego otoczenie: on sam i sąsiednie odcinki. */
const SEG = 3;
const tList = TUNNEL.map((_, i) => [i - 1, i + 1].filter((j) => j >= 0 && j < T));
const tResult = giTest(TUNNEL, tList, SEG);
const tMean = TUNNEL.reduce((a, b) => a + b, 0) / T;
const tSS = TUNNEL.reduce((a, b) => a + (b - tMean) ** 2, 0);
const tSd = Math.sqrt(tSS / T);
const tSdSample = Math.sqrt(tSS / (T - 1));
const tK = tList[SEG].length + 1;
const tSum = tList[SEG].reduce((a, j) => a + TUNNEL[j], TUNNEL[SEG]);
const tExpected = tMean * tK;
const tFactor = Math.sqrt((T * tK - tK * tK) / (T - 1));
const tSpread = tSd * tFactor;
const tHood = [SEG - 1, SEG, SEG + 1].map((i) => TUNNEL[i]);
const tAll = getisOrdGiStar(TUNNEL, tList.map((nb) => TUNNEL.map((_, j) => (nb.includes(j) ? 1 : 0))), { adjust: 'bh' });
const tDiscoveries = tAll.classification.filter((c) => c !== 0).length;
const r3 = (x: number): number => Number(x.toFixed(3));

const byHand = byHandTask({
  id: '8.H5-z1',
  title: 'Gi* jednego odcinka Tunelu',
  prompt: `Tunel podzielony na ${fmtCount(T, 'odcinek', 'odcinki', 'odcinków')}; średni czas klatki w kolejnych odcinkach: ${TUNNEL.map((v) => fmtInt(v)).join(', ')} ms (zob. 8.H4). Policz Gi* dla odcinka ${fmtInt(SEG + 1)} (${fmtInt(TUNNEL[SEG])} ms). Otoczenie to odcinki ${tHood.map((_, i) => fmtInt(SEG + i)).join(', ')} (sam odcinek i jego dwaj sąsiedzi). Odchylenie mapy licz przez liczbę odcinków.`,
  result: tResult,
  digits: 2,
  tolerance: 0.03,
  solution: [
    `Średnia = (${TUNNEL.map((v) => fmtInt(v)).join(' + ')}) / ${fmtInt(T)} = ${fmtInt(TUNNEL.reduce((a, b) => a + b, 0))} / ${fmtInt(T)} = ${fmtNum(tMean)} ms.`,
    `Odchylenie (przez liczbę odcinków) = pierwiastek z (suma kwadratów odchyleń / liczba odcinków) = pierwiastek z (${fmtNum(tSS)} / ${fmtInt(T)}) = ${fmtFixed(tSd, 4)} ms.`,
    `Suma otoczenia = ${tHood.map((v) => fmtInt(v)).join(' + ')} = ${fmtNum(tSum)} ms; oczekiwana suma = średnia × liczba w otoczeniu = ${fmtNum(tMean)} × ${fmtInt(tK)} = ${fmtNum(tExpected)} ms.`,
    `Rozrzut sumy = odchylenie × pierwiastek z ((liczba odcinków × liczba w otoczeniu − liczba w otoczeniu × liczba w otoczeniu) / (liczba odcinków − 1)) = ${fmtFixed(tSd, 4)} × pierwiastek z ((${fmtInt(T)} × ${fmtInt(tK)} − ${fmtInt(tK)} × ${fmtInt(tK)}) / ${fmtInt(T - 1)}) = ${fmtFixed(tSd, 4)} × ${fmtFixed(tFactor, 4)} = ${fmtFixed(tSpread, 3)} ms.`,
    `Gi* = (suma otoczenia − oczekiwana suma) / rozrzut sumy = ${fmtNum(tSum - tExpected)} / ${fmtFixed(tSpread, 3)} = ${fmtFixed(tResult.statistic, 2)}.`,
  ],
  mistakes: [
    { value: (TUNNEL[SEG] - tMean) / tSd, message: 'To wynik z samego odcinka, bez otoczenia. Gi* porównuje sumę całego otoczenia z oczekiwaną i dzieli przez rozrzut sumy.' },
    { value: (tSum - tExpected) / (tSdSample * tFactor), message: 'Odchylenie mapy ma być liczone przez liczbę odcinków, nie przez (liczba odcinków − 1).' },
    { value: (tSum - tExpected) / (tSd * ((T * tK - tK * tK) / (T - 1))), message: 'W rozrzucie sumy brakuje pierwiastka z (liczba odcinków × liczba w otoczeniu − liczba w otoczeniu do kwadratu) / (liczba odcinków − 1).' },
  ],
  hints: [
    'Najpierw policz sumę otoczenia i sumę, jaką dałaby przeciętna mapa.',
    `Rozrzut sumy wynosi ${fmtFixed(tSpread, 3)} ms; zostaje jedno dzielenie.`,
    `Suma otoczenia ${fmtNum(tSum)} − oczekiwana ${fmtNum(tExpected)} = ${fmtNum(tSum - tExpected)}; Gi* = ${fmtNum(tSum - tExpected)} / ${fmtFixed(r3(tSpread), 3)} = ${fmtFixed(tResult.statistic, 2)}.`,
  ],
  explanation: `Dla tego odcinka wartość p wynosi ${fmtFixed(tResult.pValue, 3)}, ale to jeden z ${fmtInt(T)} odcinków. Po poprawce Benjaminiego–Hochberga próg dla najmniejszej wartości p to ${fmtNum(ALPHA)} / ${fmtInt(T)} = ${fmtFixed(ALPHA / T, 4)}; ${tDiscoveries === 0 ? 'żaden odcinek nie przechodzi' : `przechodzi ${fmtCount(tDiscoveries, 'odcinek', 'odcinki', 'odcinków')}`}. To wynik ćwiczeniowy, nie wniosek o Tunelu.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const PLAMA = 3;

const findError = findErrorTask({
  id: '8.H5-z2',
  context: 'Notatka analityka po teście Gi* na mapie czasu klatki i mapie przycięć Areny.',
  segments: [
    { text: `Policzyłem Gi* dla ${fmtInt(CELLS)} wokseli i zaznaczyłem te z p < ${fmtNum(ALPHA)} — ${fmtInt(RAW_COUNT)} miejsc do poprawy.`, isError: true, why: `Testowałem ${fmtCount(CELLS, 'miejsce', 'miejsca', 'miejsc')} naraz, więc sam szum dałby średnio ok. ${fmtCount(Math.round(CELLS * ALPHA), 'świecący woksel', 'świecące woksele', 'świecących wokseli')}. Po poprawce Benjaminiego–Hochberga zostaje ${fmtInt(BH_COUNT)}.` },
    { text: `Plamę ${fmtInt(PLAMA)} sąsiednich świecących wokseli traktuję jako jedno miejsce.`, isError: false, why: 'Dobrze: otoczenia sąsiednich wokseli się nakładają, więc ich Gi* są zależne i plama to jedno odkrycie.' },
    { text: 'Mapę przycięć zrobiłem z liczb zdarzeń w wokselu.', isError: true, why: 'Tam, gdzie gracze spędzają więcej czasu, liczby są wyższe przy tym samym tempie. Trzeba tempa na godzinę obecności albo modelu z ekspozycją.' },
    { text: 'Otoczenie (wspólna ściana) ustaliłem przed liczeniem.', isError: false, why: 'Dobrze: definicja ustalona z góry nie daje okazji do wyboru po fakcie.' },
  ],
  correctReasoning: 'Gi* z poprawką na wielokrotność wskazuje miejsca, na których można polegać; mapa musi mieć porównywalne wartości, czyli tempo, a nie surowe liczby tam, gdzie ekspozycja jest różna.',
  hints: ['Ile testów stoi za listą miejsc?', 'Co robi większy ruch z liczbami zdarzeń?', 'Błędne są zdania o liczbie miejsc i o mapie przycięć.'],
  explanation: `Dwa typowe skróty: lista wszystkich wokseli z p < ${fmtNum(ALPHA)} bez poprawki oraz mapa surowych liczb tam, gdzie obecność graczy jest nierówna.`,
});

// ───────────────────────────── stałe 3: rzadkie zdarzenia ─────────────────────────────

const base = breakAssumptionTask({
  id: '8.H5-z3',
  title: 'Rzadkie zdarzenia łamią dzwon',
  prompt: `Mapy nie mają żadnej struktury: w każdym wokselu liczba zdarzeń z [[rozkład Poissona|rozkładu Poissona]] o tej samej średniej m (przycięcia rozrzucone przypadkiem). Dla każdej mapy liczymy Gi* i stosujemy poprawkę Benjaminiego–Hochberga (${fmtPct(ALPHA)}). „Fałszywy gorący punkt” to co najmniej jeden woksel z dodatnim Gi* ogłoszony po poprawce. Znajdź **najmniejszą** średnią m, przy której fałszywy gorący punkt pojawia się w nie więcej niż ${fmtPct(RARE_THRESHOLD)} map.`,
  param: { id: 'm', label: 'średnio zdarzeń na woksel', values: RARE_MEANS, format: (v) => fmtNum(v, 1) },
  rates: (env) => rareRates(env.rng(STREAM_RARE)),
  threshold: RARE_THRESHOLD,
  pick: 'largest',
  expected: RARE_MEANS[3],
  worlds: RARE_WORLDS,
  rateName: 'fałszywy gorący punkt po poprawce',
  hints: [
    `Przy najmniejszej średniej (${fmtNum(RARE_MEANS[0], 1)}) fałszywych gorących punktów jest wyraźnie więcej niż obiecane ${fmtPct(ALPHA)}.`,
    'Dzwon zakłada, że suma w otoczeniu składa się z wielu małych składników. Przy rzadkich zdarzeniach większość wokseli ma zero, a jedna jedynka w pustej okolicy wygląda na „gorąco”.',
    `Odsetek maleje ze wzrostem średniej; próg ${fmtPct(RARE_THRESHOLD)} leży między m = ${fmtNum(RARE_MEANS[2])} a m = ${fmtNum(RARE_MEANS[3])}.`,
  ],
  explanation: `Przybliżenie dzwonem działa, gdy wartości są ciągłe albo liczby zdarzeń duże. Przy rzadkich zdarzeniach rozkład Gi* ma ciężki prawy ogon, więc poprawka obiecuje ${fmtPct(ALPHA)}, a daje więcej. Zbieraj dane dłużej, żeby na woksel przypadało więcej zdarzeń, albo licz wartość p z tasowania zamiast z dzwonu.`,
});

/** Odpowiedź to NAJMNIEJSZA średnia, przy której odsetek nie przekracza progu (szablon pyta o „największe powyżej progu”). */
const breakAssumption: ManipulationTask = {
  ...base,
  check: (state) => {
    const s = state as { value: number; rates: number[] };
    const rate = s.rates[RARE_MEANS.indexOf(s.value)];
    const safe = RARE_MEANS.filter((_, i) => s.rates[i] <= RARE_THRESHOLD);
    const answer = safe.length === 0 ? Infinity : Math.min(...safe);
    const head = `Przy m = ${fmtNum(s.value, 1)}: ${fmtPct(rate, 1)} (próg ${fmtPct(RARE_THRESHOLD, 0)}) —`;
    if (rate > RARE_THRESHOLD) return { ok: false, status: `${head} powyżej progu.` };
    if (answer === s.value) return { ok: true, status: `${head} nie przekracza progu i to najmniejsza taka średnia.` };
    return { ok: false, status: `${head} nie przekracza progu, ale mniejsza średnia też go nie przekracza.` };
  },
};

// ───────────────────────────── dobór metody ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.H5-z4',
  title: 'Która metoda do którego pytania?',
  prompt: 'Dobierz metodę do każdego pytania o wartości rozłożone w przestrzeni.',
  options: [
    { id: 'moran', label: 'I Morana (8.H4)' },
    { id: 'gi', label: 'Gi* z poprawką (8.H5)' },
    { id: 'zliczenia', label: 'test zliczeń w komórkach (8.H1)' },
    { id: 'przed-po', label: 'porównanie map przed–po (8.H6)' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy wolne klatki w ogóle tworzą obszary?', correct: 'moran', why: 'Pytanie o całą mapę naraz: czy sąsiedzi są do siebie podobni. Odpowiada jedna liczba, I Morana.' },
    { id: 'b', text: `Które ${fmtInt(BH_HOT)} woksele naprawić najpierw?`, correct: 'gi', why: 'Pytanie o konkretne miejsca: Gi* z poprawką na wielokrotność wskazuje, w których wokselach odstępstwo jest wiarygodne.' },
    { id: 'c', text: 'Czy błędy rozsiane są jednakowo po całej strefie?', correct: 'zliczenia', why: 'Pytanie o jednakowe rozłożenie zdarzeń w komórkach: test zliczeń porównuje rozrzut liczebności z przypadkiem.' },
    { id: 'd', text: 'Czy po nowym buildzie wolny obszar przesunął się?', correct: 'przed-po', why: 'Pytanie o zmianę między dwiema mapami: porównanie map przed i po, a nie jedna mapa.' },
  ],
  hints: ['Rozróżnij pytania o całą mapę, o jedno miejsce i o dwie mapy.', 'Czy pytanie brzmi „czy są obszary”, „gdzie dokładnie” czy „czy się zmieniło”?', 'Obszary w ogóle — 8.H4; konkretne miejsca — 8.H5; jednakowe rozłożenie zdarzeń — 8.H1; zmiana — 8.H6.'],
  explanation: 'I Morana pyta, czy w mapie są obszary; Gi* z poprawką, gdzie dokładnie; test zliczeń, czy zdarzenia leżą równomiernie; porównanie map przed–po, czy układ się zmienił.',
  samples: { correct: { a: 'moran', b: 'gi', c: 'zliczenia', d: 'przed-po' }, wrong: { a: 'gi', b: 'moran', c: 'zliczenia', d: 'przed-po' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [method];
export const TASK_ORDER = ['8.H5-z1', '8.H5-z2', '8.H5-z3', '8.H5-z4'];
