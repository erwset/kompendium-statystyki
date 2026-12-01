/**
 * Lekcja 8.G7 — zadania: trzy stałe (fabryki szablonu karty: policz F ręcznie, znajdź błąd, złam „datę z góry”) + wybór.
 * Liczby z danych zadań liczone z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { fSf } from '../../stats/dist';
import { makeResult } from '../../stats/htest-core';
import { ALPHA, DATE_COUNTS, DATE_FIRST, DATE_LAST, DATE_THRESHOLD, DATE_WORLDS, N_AFTER, N_BEFORE, PARAMS, STREAM_DATES, critF, dateSearchRates, fFrom, fitsOf, lessonData, valueAt } from './model';
import { EFFECT_AT, tReadout } from './scene';

// ───────────────────────────── stałe 1: policz F ręcznie ─────────────────────────────

const T1 = { n: 30, pooled: 50, before: 20, after: 18 };
const t1gain = T1.pooled - T1.before - T1.after;
const t1two = T1.before + T1.after;
const t1df2 = T1.n - 2 * PARAMS;
const t1F = fFrom(T1.pooled, T1.before, T1.after, T1.n);
const t1p = fSf(t1F, PARAMS, t1df2);
const t1result = makeResult({ test: 'chow', name: 'Chowa', statistic: t1F, statisticName: 'F', df: PARAMS, df2: t1df2, pValue: t1p });
const ms1 = (v: number): string => fmtFixed(v, 1);

const byHand = byHandTask({
  id: '8.G7-z1',
  prompt: `${fmtInt(T1.n)} sesji (${fmtInt(T1.n / 2)} przed, ${fmtInt(T1.n / 2)} po). Suma kwadratów reszt jednej prostej: ${ms1(T1.pooled)}; dwóch prostych: ${ms1(T1.before)} (przed) i ${ms1(T1.after)} (po). Ile wynosi F testu Chowa?`,
  result: t1result,
  digits: 2,
  tolerance: 0.03,
  solution: [
    `Zysk dwóch prostych = ${ms1(T1.pooled)} − ${ms1(T1.before)} − ${ms1(T1.after)} = ${ms1(t1gain)}.`,
    `Zysk na jedną dodatkową liczbę = ${ms1(t1gain)} / ${fmtInt(PARAMS)} = ${fmtFixed(t1gain / PARAMS, 1)}.`,
    `Szum na jedną swobodną sesję = (${ms1(T1.before)} + ${ms1(T1.after)}) / (${fmtInt(T1.n)} − ${fmtInt(2 * PARAMS)}) = ${ms1(t1two)} / ${fmtInt(t1df2)} = ${fmtFixed(t1two / t1df2, 4)}.`,
    `F = ${fmtFixed(t1gain / PARAMS, 1)} / ${fmtFixed(t1two / t1df2, 4)} = ${fmtFixed(t1F, 2)}.`,
  ],
  mistakes: [
    { value: t1gain / (t1two / t1df2), message: 'Zysk trzeba podzielić przez liczbę dodatkowych liczb (dwie proste to dwie dodatkowe liczby: drugie przesunięcie i drugie nachylenie).' },
    { value: t1gain / PARAMS / (t1two / (T1.n - PARAMS)), message: 'Dwie proste opisują cztery liczby (po dwie na prostą), więc swobodnych sesji jest o cztery mniej niż wszystkich, nie o dwie.' },
    { value: t1gain / t1two, message: 'Brakuje stopni swobody: zysk dzielimy przez liczbę dodatkowych liczb, a resztę przez liczbę swobodnych sesji.' },
  ],
  hints: [
    'Zacznij od tego, ile sumy kwadratów reszt zyskały dwie proste w porównaniu z jedną.',
    `Zysk to ${ms1(T1.pooled)} − (${ms1(T1.before)} + ${ms1(T1.after)}) = ${ms1(t1gain)}. Zysk na jedną dodatkową liczbę to ${ms1(t1gain)} / ${fmtInt(PARAMS)}; szum na jedną swobodną sesję to ${ms1(t1two)} / ${fmtInt(t1df2)}.`,
    `F = ${fmtFixed(t1gain / PARAMS, 1)} / ${fmtFixed(t1two / t1df2, 4)} = ${fmtFixed(t1F, 2)}.`,
  ],
  explanation: `Granica ${fmtPct(ALPHA)} dla ${fmtInt(PARAMS)} i ${fmtInt(t1df2)} stopni swobody to ok. ${fmtFixed(critF(t1df2), 2)}, a wartość p = ${fmtFixed(t1p, 3)}. Nasze F jest nad granicą, więc zysk dwóch prostych jest większy, niż zwykle daje przypadek.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const d = lessonData();
const fits = fitsOf(d);
const tt = tReadout(d);
const spread = (rss: number, n: number): number => Math.sqrt(rss / n);
const dfB = N_BEFORE - PARAMS;
const dfA = N_AFTER - PARAMS;
const d40 = valueAt(fits.after, EFFECT_AT) - valueAt(fits.before, EFFECT_AT);

const findError = findErrorTask({
  id: '8.G7-z2',
  context: 'Notatka analityka po porównaniu buildów w Arenie (sesje przed i po wdrożeniu, czas klatki i liczba graczy).',
  segments: [
    { text: `Średni czas klatki przed i po jest taki sam (p = ${fmtFixed(tt.p, 2)}), więc build niczego nie zmienił.`, isError: true, why: `Średnia może stać w miejscu, gdy zmienia się zależność od liczby graczy: tu przy ${fmtInt(EFFECT_AT)} graczach build jest szybszy o ok. ${fmtNum(-d40, 1)} ms, a przy małej liczbie graczy wolniejszy, i oba skutki znoszą się w średniej.` },
    { text: 'Datę podziału wziąłem z kalendarza wdrożeń.', isError: false, why: 'Dobrze: data ustalona przed spojrzeniem w dane to warunek uczciwego p.' },
    { text: 'Po wdrożeniu grano przy większej liczbie graczy, więc różnica nachyleń dowodzi, że build zmienił koszt gracza.', isError: true, why: 'Przy krzywej zależności i innym zakresie graczy dwie proste różnią się same, bez żadnej zmiany buildu. Trzeba porównać na wspólnym zakresie graczy (pułapka 1).' },
    { text: `Sprawdziłem, że rozrzut reszt przed i po jest podobny (${fmtFixed(spread(fits.before.rss, dfB), 2)} i ${fmtFixed(spread(fits.after.rss, dfA), 2)} ms: pierwiastek z (${fmtFixed(fits.before.rss, 2)} / ${fmtInt(dfB)}) i z (${fmtFixed(fits.after.rss, 2)} / ${fmtInt(dfA)})).`, isError: false, why: 'Dobrze: test zakłada podobny szum przed i po, a tu oba rozrzuty reszt są prawie równe.' },
  ],
  correctReasoning: `Zdanie o średnich nie dowodzi braku zmiany: zależność mogła się zmienić, a średnia nie. Zdanie o różnicy nachyleń jest pochopne: przy krzywej i innym zakresie graczy dwie proste różnią się same. Zdania o kalendarzu wdrożeń i o podobnym szumie są poprawne.`,
  hints: [
    'Co mierzy test średnich i o czym milczy?',
    'Co robi krzywizna zależności z dwiema prostymi, gdy „po” grano przy innej liczbie graczy?',
    'Błędne są zdanie o średnich (pierwsze) i zdanie o różnicy nachyleń (trzecie).',
  ],
  explanation: 'Dwa skróty: „średnia ta sama, więc nic się nie zmieniło” i „proste różne, więc zmienił się build”. Pierwszy ignoruje zależność, drugi ignoruje kształt zależności i zakres graczy.',
});

// ───────────────────────────── stałe 3: złam „datę z góry” ─────────────────────────────

const datesMemo = new Map<number, number[]>();
function datesFor(env: Env): number[] {
  let r = datesMemo.get(env.seed);
  if (!r) {
    r = dateSearchRates(env.rng(STREAM_DATES), DATE_WORLDS);
    datesMemo.set(env.seed, r);
  }
  return r;
}

const datesText = (m: number): string => fmtCount(m, 'data', 'daty', 'dat');

const breakAssumption = breakAssumptionTask({
  id: '8.G7-z3',
  prompt: `${fmtInt(fits.pooled.n)} sesji **bez żadnej zmiany**. Analityk nie zna daty wdrożenia, więc sprawdza kilka dat podziału (równo rozłożonych między ${fmtInt(DATE_FIRST)}. a ${fmtInt(DATE_LAST)}. sesją) i bierze tę z najmniejszym p. Znajdź **najmniejszą** liczbę sprawdzonych dat, przy której „zmiana” wychodzi istotna w ponad ${fmtPct(DATE_THRESHOLD)} światów.`,
  param: { id: 'daty', label: 'sprawdzonych dat', values: DATE_COUNTS, format: datesText },
  rates: datesFor,
  threshold: DATE_THRESHOLD,
  pick: 'smallest',
  expected: 7,
  worlds: DATE_WORLDS,
  rateName: 'fałszywe alarmy najlepszej daty',
  hints: [
    `Przy jednej dacie, ustalonej z góry, fałszywych alarmów jest ok. ${fmtPct(ALPHA)}.`,
    'Każda dodatkowa data to dodatkowy los na loterii (zob. 7.9): bierzemy najlepszy z nich.',
    `Przejście przez próg ${fmtPct(DATE_THRESHOLD)} leży między ${fmtInt(DATE_COUNTS[1])} a ${fmtInt(DATE_COUNTS[2])} datami.`,
  ],
  explanation: `Bez zmiany każda data daje alarm w ok. ${fmtPct(ALPHA)} światów, ale wybierając najmniejsze p z wielu dat, łapiemy najlepszy przypadek. Gdy daty nie znamy, potrzebny jest test, który uwzględnia szukanie (zob. 8.G6; są też wersje „najlepszej daty” z poprawionymi progami).`,
});

// ───────────────────────────── wybór: Chow czy punkt zmiany ─────────────────────────────

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.G7-z4',
  title: 'Chow czy punkt zmiany?',
  prompt: 'Kiedy użyć testu Chowa, a kiedy testu punktu zmiany (zob. 8.G6)?',
  options: [
    { id: 'zalezy', text: 'Chow, gdy datę znasz z góry i pytasz o zależność (prostą); punkt zmiany, gdy szukasz daty skoku poziomu', correct: true, why: 'Tak: Chow porównuje dwie proste w ustalonej dacie, a test punktu zmiany szuka daty skoku poziomu w jednym szeregu.' },
    { id: 'chow-zawsze', text: 'Chow zawsze, bo jest silniejszy', correct: false, why: 'Kusi, bo używa więcej informacji (cała prosta, nie tylko poziom). Ale gdy daty nie znamy i wybieramy ją z danych, jego p jest fałszywie małe (zadanie 3).' },
    { id: 'zmiana-zawsze', text: 'Punkt zmiany zawsze, bo sam znajdzie datę', correct: false, why: 'Kusi, bo jest wygodny. Ale szuka skoku poziomu, więc nie zobaczy zmiany nachylenia przy tym samym poziomie średnim (jak w kroku 1).' },
    { id: 'wszystko-jedno', text: 'Wszystko jedno, oba mówią o zmianie', correct: false, why: 'Kusi, bo oba mówią o „zmianie”. Ale pytają o co innego: jeden o zależność w znanej dacie, drugi o skok poziomu w nieznanej.' },
  ],
  hints: [
    'Zapytaj najpierw, czy datę znasz przed spojrzeniem w dane.',
    'Zastanów się też, czy zmienia się poziom czasu klatki, czy jego zależność od liczby graczy.',
    'Pierwsze założenie z karty to data ustalona z góry; bez niej p jest za małe.',
  ],
  explanation: `Chow odpowiada na pytanie „czy zależność zmieniła się w tej dacie”, test punktu zmiany na pytanie „czy i kiedy skoczył poziom”. Żeby wartość p była uczciwa, data musi być znana z góry.`,
  samples: { correct: ['zalezy'], wrong: ['chow-zawsze'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.G7-z1', '8.G7-z2', '8.G7-z3', '8.G7-z4'];
