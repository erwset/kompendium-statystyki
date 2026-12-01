/**
 * Lekcja 1.6 — zadania:
 *   1. dobierz metodę: usunąć, wykluczyć czy zostawić (pięć scenariuszy),
 *   2. liczbowe: górny płotek czasów ładowania 9 graczy,
 *   3. liczbowe: odporny wynik z dla 60 ms wśród 7 sesji,
 *   4. predykcja na scenie: co dołożony pomiar 45 ms robi z wynikiem z dla 41 ms,
 *   5. znajdź błąd: raport po buildzie, który „poprawił” p99 usuwaniem.
 * Klucze odpowiedzi liczone z danych w model.ts funkcjami ze src/stats.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, verbFor } from '../../engine/format';
import type { Demo, FindErrorTask, FormulaTerm, LiveFormula, MethodTask, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import { mad, mean, median, percentile, sdPopulation } from '../../stats/describe';
import { EXTRA_MS, FENCE_K, FRAMES, FRAMES_PLUS, LOAD_TIMES, MAD_K, MAD_K_DIGITS, REPORT, ROBUST_THR, SCEN, SEVEN, Z_THR, applyRules, maxZ, sortOrder } from './model';
import { TASK_VIEW, Y_MAX, boxScene, fx, ms, num, pomiarow } from './scene';

// ───────────────────────────── 1. dobierz metodę ─────────────────────────────

const s = (x: number): string => `${fmtNum(x, 1)} s`;

const methodTask: MethodTask = {
  kind: 'dobierz-metode',
  id: '1.6-z1',
  title: 'Usunąć, wykluczyć czy zostawić',
  prompt: 'Reguła wskazała podejrzane pomiary. Sprawdziłeś ich źródło. Do każdej sytuacji dobierz, co zrobić z pomiarem.',
  options: [
    { id: 'usun', label: 'usuń jako błąd pomiaru' },
    { id: 'wyklucz', label: 'wyklucz jako spoza badanej grupy' },
    { id: 'zostaw', label: 'zostaw' },
  ],
  scenarios: [
    {
      id: 'a',
      text: `Czas klatki ${ms(0)} w ${fmtInt(SCEN.zeroRun)} pomiarach z rzędu. Log klienta pokazuje, że zapisał pustą wartość.`,
      correct: 'usun',
      why: 'Klatka nie może trwać zero milisekund: to wartość niemożliwa, czyli błąd zapisu. Usuń i zapisz, ile takich było. Zostawione zera zaniżyłyby średnią i percentyle.',
    },
    {
      id: 'b',
      text: `Sesja trwa ${fmtInt(SCEN.sessionHours)} h, pozycja kamery się nie zmienia, konto jest na liście testerów.`,
      correct: 'wyklucz',
      why: 'Pomiar jest poprawny, ale nie pochodzi od gracza. Wyklucz według reguły zapisanej z góry („konta testowe poza analizą graczy”), a nie dlatego, że sesja jest długa. Nazwanie tego błędem pomiaru byłoby nieprawdą.',
    },
    {
      id: 'c',
      text: `Gracz na słabym sprzęcie: ${ms(SCEN.slowMs)} w zatłoczonej Arenie.`,
      correct: 'zostaw',
      why: 'To prawdziwe doświadczenie gracza i dokładnie to, co ma poprawić optymalizacja. Usunięcie schowałoby problem, który chcesz naprawić.',
    },
    {
      id: 'd',
      text: `Zadanie w Warsztacie ukończone w ${fmtInt(SCEN.fastS)} s, inni potrzebują co najmniej ${fmtInt(SCEN.othersMin)} min. Ten sam gracz robi to w ${fmtCountCase(SCEN.sameSessions, 'sesji', 'sesjach')}, nagranie potwierdza skrót.`,
      correct: 'zostaw',
      why: `Wynik powtarza się w kolejnych sesjach i nagranie go potwierdza: to prawdziwy rekordzista, a nie błąd. Zostaw go; jeśli raport ma opisać typowego gracza, użyj mediany.`,
    },
    {
      id: 'e',
      text: `Czas ładowania ${s(SCEN.negativeS)}. Zegar klienta przestawiono w trakcie ładowania.`,
      correct: 'usun',
      why: 'Czas nie może być ujemny: to błąd pomiaru. Usuń i policz, ile takich było. Jeśli dużo, trzeba poprawić zbieranie danych, a nie tylko wynik.',
    },
  ],
  hints: [
    'Przy każdej sytuacji zapytaj: czy taka wartość w ogóle jest możliwa? A jeśli tak, czy pochodzi od gracza, którego badasz?',
    'Wartość niemożliwa → błąd pomiaru. Wartość możliwa, ale spoza badanej grupy → wykluczenie według zapisanej reguły. Wartość możliwa i od gracza → zostaje, nawet jeśli odstaje.',
    'Zero milisekund i czas ujemny są niemożliwe: usuń. Konto testera to nie gracz: wyklucz. Słaby sprzęt w tłumie i potwierdzony rekord to prawdziwi gracze: zostaw.',
  ],
  explanation: 'Reguła tylko wskazuje kandydatów. Decyzję podejmujesz po sprawdzeniu źródła: błąd pomiaru usuwasz (i liczysz, ile usunąłeś), pomiar spoza badanej grupy wykluczasz według reguły zapisanej z góry, a prawdziwego gracza zostawiasz, nawet gdy psuje wykres.',
  samples: { correct: { a: 'usun', b: 'wyklucz', c: 'zostaw', d: 'zostaw', e: 'usun' }, wrong: { a: 'zostaw', b: 'usun', c: 'usun', d: 'usun', e: 'usun' } },
};

// ───────────────────────────── 2. górny płotek ─────────────────────────────

const LQ1 = percentile(LOAD_TIMES, 25);
const LQ3 = percentile(LOAD_TIMES, 75);
const LIQR = LQ3 - LQ1;
const LFENCE = LQ3 + FENCE_K * LIQR;
const LRANGE = Math.max(...LOAD_TIMES) - Math.min(...LOAD_TIMES);
const LOUT = LOAD_TIMES.filter((v) => v > LFENCE);
const placeOf = (p: number): number => 1 + ((LOAD_TIMES.length - 1) * p) / 100;
const loadList = LOAD_TIMES.map((v) => fmtFixed(v, 1)).join('; ');

const fenceTask: NumericTask = {
  kind: 'liczbowe',
  id: '1.6-z2',
  title: 'Górny płotek czasów ładowania',
  prompt: `Czasy ładowania ${fmtInt(LOAD_TIMES.length)} graczy, już w szeregu (s): ${loadList}.\n\n**Ile wynosi górny płotek reguły ${num(FENCE_K)} × IQR?** Kwartyle licz przepisem z lekcji 1.2.`,
  unit: 's',
  answer: LFENCE,
  tolerance: 0.05,
  answerText: s(LFENCE),
  mistakes: [
    { value: LQ3 + FENCE_K * LRANGE, message: 'Wzięto rozstęp (największa − najmniejsza), a płotek liczy się z IQR: p75 − p25.' },
    { value: LQ3 + LIQR, message: `Do p75 dodano całe IQR. Brakuje mnożnika: płotek to p75 + ${num(FENCE_K)} × IQR.` },
  ],
  hints: [
    'Najpierw kwartyle, przepisem z lekcji 1.2: miejsce w szeregu liczone z liczby graczy i z p. Tu miejsca wychodzą całkowite, więc nic nie trzeba interpolować.',
    `p25 stoi na miejscu ${fmtInt(placeOf(25))}, p75 na miejscu ${fmtInt(placeOf(75))}: p25 = ${s(LQ1)}, p75 = ${s(LQ3)}.`,
    `IQR = ${fmtNum(LQ3, 1)} − ${fmtNum(LQ1, 1)} = ${fmtNum(LIQR, 1)}. Górny płotek = ${fmtNum(LQ3, 1)} + ${num(FENCE_K)} × ${fmtNum(LIQR, 1)} = ${fmtNum(LFENCE, 1)} s.`,
  ],
  solution: [
    `Miejsca kwartyli: 1 + ${fmtInt(LOAD_TIMES.length - 1)} × ${fmtNum(0.25, 2)} = ${fmtInt(placeOf(25))} i 1 + ${fmtInt(LOAD_TIMES.length - 1)} × ${fmtNum(0.75, 2)} = ${fmtInt(placeOf(75))}.`,
    `p25 = ${s(LQ1)}, p75 = ${s(LQ3)}, IQR = ${fmtNum(LQ3, 1)} − ${fmtNum(LQ1, 1)} = ${fmtNum(LIQR, 1)} s.`,
    `Górny płotek = ${fmtNum(LQ3, 1)} + ${num(FENCE_K)} × ${fmtNum(LIQR, 1)} = ${s(LFENCE)}.`,
  ],
  explanation: `Górny płotek wynosi ${s(LFENCE)}. Za nim ${verbFor(LOUT.length, 'stoi', 'stoją', 'stoi')} ${fmtList(LOUT.map((v) => s(v)))}: to kandydaci do sprawdzenia, na przykład czy nie ładowali się na słabym łączu.`,
  samples: { correct: fmtNum(LFENCE, 1), wrong: fmtNum(LQ3 + LIQR, 1) },
};


// ───────────────────────────── 3. odporny wynik z ─────────────────────────────

const S_MED = median(SEVEN);
const S_MAD = mad(SEVEN);
const S_TOP = Math.max(...SEVEN);
const S_SCALE = Math.round(MAD_K * S_MAD * 10 ** MAD_K_DIGITS) / 10 ** MAD_K_DIGITS;
const S_RZ = (S_TOP - S_MED) / (MAD_K * S_MAD);
const S_Z = (S_TOP - mean(SEVEN)) / sdPopulation(SEVEN);
const KTXT = fx(MAD_K, MAD_K_DIGITS);

const robustTask: NumericTask = {
  kind: 'liczbowe',
  id: '1.6-z3',
  title: 'Odporny wynik z dla zawieszonej sesji',
  prompt: `Średnie czasy klatki ${fmtInt(SEVEN.length)} sesji (ms): ${SEVEN.map((v) => fmtInt(v)).join(', ')}. MAD tego zestawu policzyłeś w lekcji 1.4: ${ms(S_MAD)}.\n\n**Ile wynosi odporny wynik z dla ${ms(S_TOP)}?** Podaj z jednym miejscem po przecinku.`,
  answer: S_RZ,
  tolerance: 0.1,
  answerText: fmtNum(S_RZ, 1),
  mistakes: [
    { value: (S_TOP - S_MED) / S_MAD, message: `Odległość od mediany podzielono przez samo MAD. Odporny wynik z dzieli przez ${KTXT} × MAD, żeby skala zgadzała się z odchyleniem standardowym.` },
    { value: S_Z, tolerance: 0.05, message: `To zwykły wynik z, liczony od średniej i odchylenia. Zadanie pyta o odporny: od mediany, w jednostkach ${KTXT} × MAD.` },
  ],
  hints: [
    `Odporny wynik z = (wartość − mediana) / (${KTXT} × MAD). Zacznij od mediany siedmiu sesji.`,
    `Mediana to środkowa, czwarta sesja: ${ms(S_MED)}. Odległość: ${fmtInt(S_TOP)} − ${fmtInt(S_MED)} = ${fmtInt(S_TOP - S_MED)}; skala: ${KTXT} × ${fmtInt(S_MAD)} = ${fx(S_SCALE, MAD_K_DIGITS)}.`,
    `Odporny wynik z = (${fmtInt(S_TOP)} − ${fmtInt(S_MED)}) / (${KTXT} × ${fmtInt(S_MAD)}) = ${fmtInt(S_TOP - S_MED)} / ${fx(S_SCALE, MAD_K_DIGITS)} = ${fmtNum(S_RZ, 1)}.`,
  ],
  solution: [
    `Mediana: ${ms(S_MED)} (czwarta z siedmiu w szeregu); MAD: ${ms(S_MAD)}.`,
    `Skala: ${KTXT} × ${fmtInt(S_MAD)} = ${fx(S_SCALE, MAD_K_DIGITS)}.`,
    `Odporny wynik z: ${fmtInt(S_TOP - S_MED)} / ${fx(S_SCALE, MAD_K_DIGITS)} = ${fmtNum(S_RZ, 1)}.`,
  ],
  explanation: `Odporny wynik z wynosi ${fmtNum(S_RZ, 1)}: daleko za progiem ${num(ROBUST_THR)}. Zwykły wynik z to tylko ${fx(S_Z, 2)}, poniżej progu ${num(Z_THR)}. Przy ${fmtInt(SEVEN.length)} pomiarach nie może zresztą przekroczyć pierwiastka z ${fmtInt(SEVEN.length - 1)}, czyli ${fx(maxZ(SEVEN.length), 2)}: zawieszona sesja sama rozdmuchuje odchylenie.`,
  samples: { correct: fmtNum(S_RZ, 1), wrong: fmtNum(S_Z, 2) },
};

// ───────────────────────────── 4. predykcja: dołożony pomiar ─────────────────────────────

const R20 = applyRules(FRAMES);
const R21 = applyRules(FRAMES_PLUS);
const TOPV = Math.max(...FRAMES);
const zBefore = R20.z[FRAMES.indexOf(TOPV)];
const zAfter = R21.z[FRAMES_PLUS.indexOf(TOPV)];
const rank21 = (() => {
  const out = new Array<number>(FRAMES_PLUS.length);
  sortOrder(FRAMES_PLUS).forEach((i, k) => (out[i] = k + 1));
  return out;
})();

const t2 = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: fx(value, 2), ...(tag ? { tag } : {}) });
const t0 = (label: string, value: number): FormulaTerm => ({ label, value, text: num(value) });

const maskDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view(): SceneSpec {
    return boxScene(TASK_VIEW, {
      values: FRAMES_PLUS,
      keys: FRAMES_PLUS.map((_, i) => `p${i}`),
      places: rank21,
      rules: R21,
      stage: 3,
      log: false,
      yMax: Y_MAX,
      rows: [{ title: `wynik z (pas: dalej niż ${num(Z_THR)} od zera)`, scores: R21.z, thr: Z_THR, domain: [-4, 8], labelTop: 2 }],
      title: `${pomiarow(FRAMES_PLUS.length)}: doszedł ${ms(EXTRA_MS)}`,
      caption: `Pod wykresem: wynik z każdego pomiaru po dołożeniu ${ms(EXTRA_MS)}. Kropki w pomarańczowym pasie: ${fmtInt(R21.count.z)}.`,
    });
  },
  formulas(): LiveFormula[] {
    const f = (r: typeof R20, z: number, n: number): LiveFormula => ({
      result: t2(`wynik z dla ${ms(TOPV)} (${pomiarow(n)})`, z),
      expr: ['(', t0('wartość', TOPV), '−', t2('średnia', r.mean), ')', '/', t2('odchylenie', r.sd)],
    });
    return [f(R20, zBefore, FRAMES.length), f(R21, zAfter, FRAMES_PLUS.length)];
  },
};

const maskTask: PredictTask = {
  kind: 'predykcja',
  id: '1.6-z4',
  title: 'Dołożony pomiar a wynik z',
  prompt: `Do ${fmtInt(FRAMES.length)} pomiarów czasu klatki z lekcji dochodzi ${ms(EXTRA_MS)}.\n\n**Co się stanie z wynikiem z dla ${ms(TOPV)}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'wzrosnie', text: 'wzrośnie' },
      { id: 'bez', text: 'nie zmieni się' },
      { id: 'spadnie', text: 'spadnie' },
    ],
  },
  hints: [
    'Wynik z zależy od trzech liczb: wartości, średniej i odchylenia. Która z nich się zmienia?',
    'Nowy pomiar jest większy od wszystkich dotychczasowych. Co robi ze średnią, a co z odchyleniem?',
    `Średnia rośnie z ${fx(R20.mean, 2)} do ${fx(R21.mean, 2)}, odchylenie z ${fx(R20.sd, 2)} do ${fx(R21.sd, 2)}. Odległość ${fmtInt(TOPV)} − ${fx(R21.mean, 2)} = ${fx(TOPV - R21.mean, 2)} ms, a ${fx(TOPV - R21.mean, 2)} / ${fx(R21.sd, 2)} = ${fx((TOPV - R21.mean) / R21.sd, 2)}.`,
  ],
  explanation: `Wynik z dla ${ms(TOPV)} spada z ${fx(zBefore, 2)} do ${fx(zAfter, 2)}. Nowy odstający podnosi i średnią (licznik maleje), i odchylenie (mianownik rośnie). To maskowanie: każdy kolejny odstający chowa pozostałych.`,
  demo: maskDemo,
  reveal(answer) {
    const a = String(answer);
    const truthText = `spadnie: z ${fx(zBefore, 2)} do ${fx(zAfter, 2)}`;
    if (a === 'spadnie') return { truthText, verdict: 'trafione', comment: `Tak. Nowy odstający podnosi średnią z ${fx(R20.mean, 2)} do ${fx(R21.mean, 2)} ms i odchylenie z ${fx(R20.sd, 2)} do ${fx(R21.sd, 2)} ms. Wynik z dla ${ms(TOPV)} spada poniżej progu ${num(Z_THR)}.` };
    if (a === 'bez')
      return { truthText, verdict: 'daleko', comment: `Sam pomiar ${ms(TOPV)} się nie zmienił, ale wynik z mierzy go względem średniej i odchylenia całego zestawu. Oba urosły: średnia do ${fx(R21.mean, 2)} ms, odchylenie do ${fx(R21.sd, 2)} ms.` };
    return { truthText, verdict: 'daleko', comment: `Intuicja „więcej podejrzanych, więc wszyscy bardziej podejrzani” zawodzi. Nowy pomiar podnosi średnią i odchylenie, więc ${ms(TOPV)} wygląda na bliższy środka: ${fx(zAfter, 2)} zamiast ${fx(zBefore, 2)}.` };
  },
  samples: { correct: 'spadnie', wrong: 'wzrosnie' },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const findError: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '1.6-z5',
  title: 'Build, który „poprawił” p99',
  prompt: 'Zaznacz fragmenty raportu, w których jest błąd.',
  context: `Raport po buildzie 1.5. Dane: ${fmtInt(REPORT.n)} pomiarów czasu klatki z tygodnia po wdrożeniu.`,
  segments: [
    { id: 's1', text: `Z ${fmtInt(REPORT.n)} pomiarów czasu klatki usunąłem wartości z wynikiem z powyżej ${fmtInt(REPORT.zCut)}.`, isError: true, why: 'Czasy klatki mają długi ogon: taka reguła wycina prawdziwe zacięcia. Do tego reguła na średniej i odchyleniu jest maskowana — kilka bardzo długich klatek rozdmuchuje odchylenie.' },
    { id: 's2', text: 'Potem powtórzyłem to, aż nic nie zostało do usunięcia.', isError: true, why: 'Każda runda liczy granicę od nowa z obciętych danych i obcina ogon coraz dalej.' },
    { id: 's3', text: `p99 spadło z ${fmtInt(REPORT.p99Before)} do ${fmtInt(REPORT.p99After)} ms, więc build poprawił płynność.`, isError: true, why: 'Spadek zrobiło usuwanie, a nie build: kto obcina ogon, obcina też p99.' },
    { id: 's4', text: 'Dla porównania policzyłem p99 przed buildem tą samą metodą.', isError: false, why: 'Liczenie obu okresów tak samo to dobry odruch. Nie ratuje jednak wniosku: rundy usuwania w obu okresach obcinają inną część ogona, a raport nie mówi, ile pomiarów usunięto.' },
  ],
  correctReasoning: 'Porównaj p99 przed i po buildzie bez usuwania pomiarów (albo z jedną regułą ustaloną z góry, tą samą dla obu okresów) i podaj, ile pomiarów usunięto w każdym okresie. Podejrzane pomiary sprawdź u źródła, zanim cokolwiek wyrzucisz.',
  hints: [
    'Przy każdym zdaniu zapytaj: czy to, co opisuje, zmienia dane, czy grę?',
    'Dwa zdania opisują usuwanie pomiarów, jedno wyciąga wniosek o buildzie. Usuwanie powtarzane w rundach obcina ogon coraz dalej.',
    'Błędne: usuwanie po wyniku z (długi ogon i maskowanie), usuwanie w kółko (obcina ogon) i wniosek o buildzie (p99 obcięło usuwanie). Porównanie tą samą metodą jest w porządku, ale wniosku nie ratuje.',
  ],
  explanation: 'Błędne są trzy pierwsze fragmenty. Czwarty opisuje dobry odruch, ale nie naprawia metody: p99 po rundach usuwania opisuje obcięte dane, a nie grę.',
  samples: { correct: ['s1', 's2', 's3'], wrong: ['s3'] },
};

export const tasks: Task[] = [methodTask, fenceTask, robustTask, maskTask, findError];

/** Do testów. */
export const TASK_VALUES = { LFENCE, LQ1, LQ3, S_RZ, S_Z, zBefore, zAfter };
