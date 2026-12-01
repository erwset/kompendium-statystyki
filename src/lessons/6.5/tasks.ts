/**
 * Lekcja 6.5 — zadania:
 *   1. znajdź błąd: cztery popularne błędne odczytania raportu (główne zadanie planu),
 *   2. predykcja: ile ze 100 przedziałów 80% NIE obejmie prawdy,
 *   3. manipulacja: poziom co najmniej 95% i najmniejsza liczebność, przy której średnia połowa ≤ 0,5 ms,
 *   4. liczbowe: górna granica przedziału 95% z 64 sesji,
 *   5. wybór: co zmienia odsetek przedziałów łapiących prawdę.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Readout } from '../../engine/types';
import {
  AXIS_NARROW,
  COUNT,
  COVERAGE_95,
  STEP_N_VALUES,
  LEVEL,
  LEVELS,
  N_REPORT,
  REPORT,
  SB_COUNTS,
  T2,
  T3_N_VALUES,
  T3_TARGET,
  T4,
  THEORY,
  THEORY_SD,
  drawWeeks,
  halfTheory,
  neededN,
  pairHitTheory,
  population,
  roundTo,
  sessionShareWithin,
  stepNo,
  summarize,
  zOf,
  type Population,
  type Summary,
  type Weeks,
} from './model';
import { L_SMALL, avgHalfFormula, f2, hitFormula, lvl, ms, ofCount, przedzialy, scene, sesjach, sesji, sesjiGen, stackRows, zZe } from './scene';

const Z95 = zOf(LEVEL);
/** Najmniejsza liczebność z kroku „liczebnosc” (pokrycie metody z odchyleniem z próby najniższe). */
const N_SMALL = STEP_N_VALUES[0];
const krok = (id: Parameters<typeof stepNo>[0]): string => fmtInt(stepNo(id));
const R = REPORT;
const lo1 = fmtFixed(R.lo, 1);
const hi1 = fmtFixed(R.hi, 1);
const SHARE = sessionShareWithin(halfTheory(Z95, THEORY.sd, N_REPORT));
const PAIR_P = pairHitTheory(Z95);

// ───────────────────────────── 1. znajdź błąd ─────────────────────────────

const task1: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '6.5-z1',
  title: 'Cztery błędne odczytania',
  context: `Raport tygodniowy: „Średni czas klatki w Arenie (${sesji(R.n)} wylosowanych z tygodnia): ${fmtFixed(R.mean, 1)} ms, ${lvl(LEVEL)} przedział ufności ${lo1}–${hi1} ms”. Pod spodem analityk dopisał objaśnienie dla zespołu.`,
  prompt: 'Wskaż zdania objaśnienia, które źle odczytują przedział.',
  segments: [
    { id: 's1', text: `„Metoda, którą policzono przedział, w ${lvl(LEVEL)} powtórzeń obejmuje prawdziwą średnią.”`, isError: false, why: `Dobrze: ${lvl(LEVEL)} to cecha metody w powtórzeniach — dokładnie to, co pokazało sto tygodni w kroku ${krok('sto')}.` },
    { id: 's2', text: `„Jest ${lvl(LEVEL)} szans, że prawdziwa średnia leży między ${lo1} a ${hi1} ms.”`, isError: true, why: `Błąd: policzony przedział ma stałe końce, a prawda jest stała — albo leży w środku, albo nie. ${lvl(LEVEL)} dotyczy metody, nie tego jednego przedziału (pułapka 1).` },
    { id: 's3', text: `„${lvl(LEVEL)} sesji w Arenie ma czas klatki od ${lo1} do ${hi1} ms.”`, isError: true, why: `Błąd: przedział dotyczy średniej. W tak wąskim pasie leży średnio ok. ${fmtPct(SHARE)} sesji Areny (pułapka 2).` },
    { id: 's4', text: `„Jeśli powtórzymy pomiar, nowa średnia na ${lvl(LEVEL)} wpadnie między ${lo1} a ${hi1}.”`, isError: true, why: `Błąd: obie średnie się wahają, więc trafienie zdarza się średnio w ok. ${fmtPct(PAIR_P)} powtórzeń, a nie w ${lvl(LEVEL)} (pułapka 3).` },
    { id: 's5', text: `„Wartość ${fmtFixed(R.outside, 1)} ms leży poza przedziałem, więc prawdziwa średnia na pewno nie wynosi ${fmtFixed(R.outside, 1)}.”`, isError: true, why: `Błąd: metoda chybia w ok. ${fmtInt(100 - LEVEL)} powtórzeniach na 100, więc wartość spoza przedziału jest „mało zgodna z danymi”, a nie wykluczona.` },
    { id: 's6', text: '„Szerokość przedziału zależy od rozrzutu sesji i od liczby sesji.”', isError: false, why: `Dobrze: połowa szerokości = mnożnik × odchylenie / pierwiastek z liczebności (kroki ${krok('przedzial')} i ${krok('liczebnosc')}).` },
  ],
  correctReasoning: `${lvl(LEVEL)} mówi o metodzie: w powtarzanych badaniach ok. ${fmtInt(LEVEL)} na 100 tak liczonych przedziałów obejmuje prawdziwą średnią. O tym jednym przedziale (${lo1}–${hi1} ms) nie da się powiedzieć „${lvl(LEVEL)} szans” — albo obejmuje prawdę, albo nie. Przedział dotyczy średniej, nie sesji: w takim pasie leży średnio tylko ok. ${fmtPct(SHARE)} sesji. Następna średnia też się waha, więc wpada w przedział średnio w ok. ${fmtPct(PAIR_P)} powtórzeń. Wartość ${fmtFixed(R.outside, 1)} ms spoza przedziału jest mało zgodna z danymi, ale nie wykluczona. Dobre są zdania o metodzie i o szerokości.`,
  hints: [
    `Przy każdym zdaniu z „${lvl(LEVEL)}” zapytaj: o czym to mówi — o metodzie, o tym jednym przedziale, o sesjach czy o przyszłości?`,
    `Przypomnij sobie kroki ${krok('sto')}–${krok('jeden')} (sto tygodni, jeden przedział) i pułapki 2–3 (sesje w przedziale, następna średnia).`,
    `Poprawnie: metoda obejmuje prawdę w ok. ${fmtInt(LEVEL)} powtórzeniach na 100 (zdanie 1 dobre). Jeden przedział po policzeniu albo obejmuje prawdę, albo nie (zdanie 2 złe). W przedziale leży ok. ${fmtPct(SHARE)} sesji, a nie ${lvl(LEVEL)} (zdanie 3 złe). Następna średnia wpada w przedział w ok. ${fmtPct(PAIR_P)} powtórzeń (zdanie 4 złe). Metoda chybia w ok. ${fmtInt(100 - LEVEL)} na 100, więc wartość spoza przedziału nie jest wykluczona (zdanie 5 złe). Szerokość = mnożnik × odchylenie / pierwiastek z liczebności (zdanie 6 dobre).`,
  ],
  explanation: `Błędne są zdania 2, 3, 4 i 5. ${lvl(LEVEL)} to cecha metody, a nie szansa dla jednego przedziału, nie odsetek sesji (ok. ${fmtPct(SHARE)}), nie szansa dla następnej średniej (ok. ${fmtPct(PAIR_P)}) i nie gwarancja, że wartości spoza przedziału są wykluczone.`,
  samples: { correct: ['s2', 's3', 's4', 's5'], wrong: ['s2', 's3'] },
};

// ───────────────────────────── 2. predykcja: 80% ─────────────────────────────

/** Paczka tygodni zadania 2 — inne tygodnie niż w krokach (tam suwak poziomu pokazuje 80%). */
const T2_BATCH = 2;

interface T2State {
  pop: Population;
  weeks: Weeks;
}

const missesOf = (s: T2State): number => T2.count - summarize(s.weeks, T2.count, zOf(T2.level), s.pop.truth).hits;

const t2Demo: Demo<T2State> = {
  params: [],
  init: (env) => ({ pop: population(env), weeks: drawWeeks(env, 'arena', N_REPORT, T2.count, T2_BATCH) }),
  view(s) {
    const z = zOf(T2.level);
    const sum = summarize(s.weeks, T2.count, z, s.pop.truth);
    return scene(L_SMALL, {
      domain: AXIS_NARROW,
      axisTitle: 'średni czas klatki (ms)',
      truth: { value: s.pop.truth, text: `prawda: ${ms(s.pop.truth)}` },
      rows: stackRows(s.weeks, T2.count, z, s.pop.truth),
      total: T2.count,
      counter: `chybia: ${ofCount(T2.count - sum.hits, T2.count)}`,
      caption: `${przedzialy(T2.count)} ${lvl(T2.level)} z tygodni po ${sesjiGen(N_REPORT)}. Grube odcinki z lampką chybiają.`,
    });
  },
  readouts(s): Readout[] {
    const m = missesOf(s);
    return [
      { label: 'przedziały chybiające', text: fmtInt(m), value: m, strong: true },
      { label: 'rachunek: (100% − poziom) × liczba przedziałów', text: fmtInt(((100 - T2.level) * T2.count) / 100), value: ((100 - T2.level) * T2.count) / 100 },
    ];
  },
  formulas(s) {
    const sum = summarize(s.weeks, T2.count, zOf(T2.level), s.pop.truth);
    return [hitFormula(sum.hits, T2.count)];
  },
};

const EXPECT_MISS = ((100 - T2.level) * T2.count) / 100;
const chybionych = (n: number): string => fmtCount(n, 'chybiony', 'chybione', 'chybionych');

const task2: PredictTask = {
  kind: 'predykcja',
  id: '6.5-z2',
  title: `Przedziały ${lvl(T2.level)}`,
  prompt: `Poziom ufności ${lvl(T2.level)}, ${tygodniText()}, w każdym ${sesji(N_REPORT)}.\n\n**Ile ${zZe(T2.count)} ${przedzialy(T2.count)} NIE obejmie prawdziwej średniej?**`,
  input: { type: 'number', min: 0, max: T2.count, step: 1, format: (v) => chybionych(v) },
  hints: [
    'Poziom ufności mówi, jak często metoda obejmuje prawdę. A jak często jej nie obejmuje?',
    `Przy poziomie ${lvl(T2.level)} metoda chybia w ${lvl(100 - T2.level)} powtórzeń.`,
    `Chybione ≈ (100% − ${lvl(T2.level)}) × ${fmtInt(T2.count)} = ${fmtFixed((100 - T2.level) / 100, 2)} × ${fmtInt(T2.count)} = ${fmtInt(EXPECT_MISS)}. Los dorzuca kilka w górę lub w dół.`,
  ],
  explanation: `Ok. ${fmtInt(EXPECT_MISS)}: przedziały ${lvl(T2.level)} chybiają średnio w ${lvl(100 - T2.level)} powtórzeń. W jednym losowaniu wychodzi zwykle od ${fmtInt(T2.hit[0])} do ${fmtInt(T2.hit[1])}.`,
  demo: t2Demo,
  reveal(answer, state) {
    const s = state as T2State;
    const m = missesOf(s);
    const a = Math.round(Number(answer));
    const truthText = `${chybionych(m)} w tym losowaniu; rachunek: ok. ${fmtInt(EXPECT_MISS)}`;
    const facts = `Przy ${lvl(T2.level)} metoda chybia średnio w ${lvl(100 - T2.level)} tygodni, czyli ok. ${fmtInt(EXPECT_MISS)} na ${fmtInt(T2.count)}; w tym losowaniu chybiło ${fmtInt(m)}.`;
    if (a >= T2.hit[0] && a <= T2.hit[1]) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a === 100 - LEVEL) return { truthText, verdict: 'daleko', comment: `${fmtInt(100 - LEVEL)} chybień to cecha poziomu ${lvl(LEVEL)}, nie każdego przedziału. Przedziały ${lvl(T2.level)} są krótsze, więc chybiają częściej. ${facts}` };
    return { truthText, verdict: a >= T2.near[0] && a <= T2.near[1] ? 'blisko' : 'daleko', comment: `Poziom ${lvl(T2.level)} mówi wprost, jak często metoda chybia: w ${lvl(100 - T2.level)} powtórzeń. ${facts}` };
  },
  samples: { correct: EXPECT_MISS, wrong: 100 - LEVEL },
};

function tygodniText(): string {
  return `${przedzialy(T2.count)} z kolejnych tygodni`;
}

// ───────────────────────────── 3. manipulacja ─────────────────────────────

interface T3State {
  pop: Population;
  level: number;
  n: number;
  weeks: Weeks;
  /** Podsumowanie stu przedziałów dla każdej liczebności z listy (przy bieżącym poziomie). */
  all: Record<number, Summary>;
}

const fits = (sum: Summary): boolean => sum.halfSum100 <= Math.round(T3_TARGET * 100) * sum.count;
const sliderOf = (v: unknown, allowed: readonly number[], d: number): number => (allowed.includes(Number(v)) ? Number(v) : d);

function t3Init(env: Env): T3State {
  const level = sliderOf(env.params.poziom, LEVELS, LEVEL);
  const n = sliderOf(env.params.n, T3_N_VALUES, N_REPORT);
  const pop = population(env);
  const z = zOf(level);
  const all: Record<number, Summary> = {};
  for (const v of T3_N_VALUES) all[v] = summarize(drawWeeks(env, 'arena', v, COUNT), COUNT, z, pop.truth);
  return { pop, level, n, weeks: drawWeeks(env, 'arena', n, COUNT), all };
}

const N_NEED = neededN(Z95, THEORY_SD, T3_TARGET);
const T3_ANSWER = T3_N_VALUES.find((v) => v >= N_NEED) ?? T3_N_VALUES[T3_N_VALUES.length - 1];

const t3Demo: Demo<T3State> = {
  params: [
    { id: 'poziom', label: 'Poziom ufności', kind: 'slider', default: LEVEL, values: [...LEVELS], format: (v) => lvl(v) },
    { id: 'n', label: 'Liczba sesji w tygodniu', kind: 'slider', default: N_REPORT, values: [...T3_N_VALUES], format: (v) => sesji(v) },
  ],
  init: t3Init,
  view(s) {
    const z = zOf(s.level);
    const sum = s.all[s.n];
    return scene(L_SMALL, {
      domain: AXIS_NARROW,
      axisTitle: 'średni czas klatki (ms)',
      truth: { value: s.pop.truth, text: `prawda: ${ms(s.pop.truth)}` },
      rows: stackRows(s.weeks, COUNT, z, s.pop.truth),
      total: COUNT,
      counter: `średnia połowa: ${ms(sum.avgHalf, 3)}`,
      caption: `${przedzialy(COUNT)} ${lvl(s.level)} z tygodni po ${sesjiGen(s.n)}.`,
    });
  },
  readouts(s): Readout[] {
    const sum = s.all[s.n];
    return [
      { label: 'średnia połowa szerokości', text: ms(sum.avgHalf, 3), value: sum.avgHalf, tag: 'przedzial', strong: true },
      { label: 'przedziały obejmujące prawdę', text: ofCount(sum.hits, COUNT), tag: 'trafienia' },
    ];
  },
  formulas: (s) => [avgHalfFormula(s.all[s.n].halfSum100, COUNT)],
};

function t3Check(state: unknown): { ok: boolean; status: string } {
  const s = state as T3State;
  const sum = s.all[s.n];
  const head = `Poziom ${lvl(s.level)}, ${sesji(s.n)}: średnia połowa szerokości ${ms(sum.avgHalf, 3)}`;
  if (s.level < LEVEL) return { ok: false, status: `${head}. Warunek: poziom co najmniej ${lvl(LEVEL)}.` };
  const good = T3_N_VALUES.filter((v) => fits(s.all[v]));
  if (!fits(sum)) {
    if (good.length === 0) return { ok: false, status: `${head} — za szeroko. Przy tym poziomie żadna liczebność z listy nie schodzi do ${ms(T3_TARGET, 1)}.` };
    return { ok: false, status: `${head} — za szeroko.` };
  }
  if (s.level > LEVEL) return { ok: false, status: `${head} — mieści się w ${ms(T3_TARGET, 1)}, ale wyższy poziom ma większy mnożnik, więc wymaga więcej sesji: przy poziomie ${lvl(LEVEL)} wystarczy mniej. Ustaw ${lvl(LEVEL)}.` };
  if (good[0] < s.n) return { ok: false, status: `${head} — mieści się w ${ms(T3_TARGET, 1)}, ale wystarczy mniej sesji.` };
  return { ok: true, status: `${head} — to najmniejsza liczebność z listy, przy której połowa nie przekracza ${ms(T3_TARGET, 1)}.` };
}

const T3_STEP1 = roundTo(Z95 * THEORY_SD, 2);
const T3_STEP2 = roundTo(T3_STEP1 / T3_TARGET, 1);
const T3_STEP3 = roundTo(T3_STEP2 * T3_STEP2, 0);

const task3: ManipulationTask = {
  kind: 'manipulacja',
  id: '6.5-z3',
  title: `Połowa szerokości najwyżej ${ms(T3_TARGET, 1)}`,
  prompt: `Ustaw poziom ufności co najmniej ${lvl(LEVEL)} i **najmniejszą liczbę sesji w tygodniu**, przy której średnia połowa szerokości ${przedzialy(COUNT)} nie przekracza ${ms(T3_TARGET, 1)}. Do wyboru: ${fmtList(T3_N_VALUES.map((v) => fmtInt(v)), 'albo')}.`,
  hints: [
    'Połowa szerokości = mnożnik × odchylenie / pierwiastek z liczebności. Co trzeba zrobić z liczebnością, żeby połowa spadła?',
    `Szukasz liczebności, przy której mnożnik × odchylenie / pierwiastek z liczebności ≤ ${fmtFixed(T3_TARGET, 1)}, czyli liczebność ≥ (mnożnik × odchylenie / ${fmtFixed(T3_TARGET, 1)})². Odchylenie sesji Areny to ok. ${ms(THEORY_SD)}. Wyższy poziom ma większy mnożnik.`,
    `Przy ${lvl(LEVEL)}: ${f2(Z95)} × ${f2(THEORY_SD)} = ${f2(T3_STEP1)}; ${f2(T3_STEP1)} / ${fmtFixed(T3_TARGET, 1)} = ${fmtFixed(T3_STEP2, 1)}; ${fmtFixed(T3_STEP2, 1)} × ${fmtFixed(T3_STEP2, 1)} = ${fmtInt(T3_STEP3)}. Najmniejsza liczebność z listy co najmniej ${fmtInt(T3_STEP3)} to ${fmtInt(T3_ANSWER)}; sprawdź na scenie, że przy niższej połowa jest za długa.`,
  ],
  explanation: `Przy ${lvl(LEVEL)} i ${sesjach(T3_ANSWER)} średnia połowa wynosi ok. ${ms(halfTheory(Z95, THEORY_SD, T3_ANSWER), 2)} (rachunek ${f2(Z95)} × ${f2(THEORY_SD)} / pierwiastek z ${fmtInt(T3_ANSWER)}), a przy ${sesjach(T3_N_VALUES[T3_N_VALUES.indexOf(T3_ANSWER) - 1])} — ok. ${ms(halfTheory(Z95, THEORY_SD, T3_N_VALUES[T3_N_VALUES.indexOf(T3_ANSWER) - 1]), 2)}. Rachunek: liczebność ≥ (${f2(Z95)} × ${f2(THEORY_SD)} / ${fmtFixed(T3_TARGET, 1)})² ≈ ${fmtInt(N_NEED)}. Wyższy poziom (${lvl(LEVELS[LEVELS.length - 1])}) wymaga jeszcze więcej sesji, bo mnożnik ${f2(zOf(LEVELS[LEVELS.length - 1]))} jest większy.`,
  demo: t3Demo,
  check: t3Check,
  samples: { correct: { poziom: LEVEL, n: T3_ANSWER }, wrong: { poziom: LEVEL, n: T3_N_VALUES[T3_N_VALUES.indexOf(T3_ANSWER) - 1] } },
};

// ───────────────────────────── 4. liczbowe ─────────────────────────────

const T4_ROOT = Math.sqrt(T4.n);
const T4_SE = T4.sd / T4_ROOT;
const T4_HALF = roundTo(Z95 * T4_SE, 2);
const T4_ANS = T4.mean + T4_HALF;

const task4: NumericTask = {
  kind: 'liczbowe',
  id: '6.5-z4',
  title: 'Górna granica',
  prompt: `Próba ${sesjiGen(T4.n)}: średni czas klatki ${ms(T4.mean, 1)}, odchylenie w próbie ${ms(T4.sd, 1)}.\n\n**Podaj górną granicę ${lvl(LEVEL)} przedziału ufności (w ms).**`,
  hints: [
    'Najpierw błąd standardowy: odchylenie w próbie / pierwiastek z liczebności.',
    `Pierwiastek z ${fmtInt(T4.n)} to ${fmtInt(T4_ROOT)}. Potem połowa szerokości = mnożnik przedziału × błąd standardowy.`,
    `Błąd standardowy = ${fmtFixed(T4.sd, 1)} / ${fmtInt(T4_ROOT)} = ${fmtFixed(T4_SE, 1)} ms. Połowa = ${f2(Z95)} × ${fmtFixed(T4_SE, 1)} = ${f2(T4_HALF)} ms. Górna granica = ${fmtFixed(T4.mean, 1)} + ${f2(T4_HALF)} = ${f2(T4_ANS)} ms.`,
  ],
  answer: T4_ANS,
  tolerance: 0.03,
  answerText: `${f2(T4_ANS)} ms`,
  unit: 'ms',
  mistakes: [
    { value: T4.mean + Z95 * T4.sd, message: 'Do średniej dodano mnożnik razy odchylenie sesji. Przedział dla średniej używa błędu standardowego: odchylenie trzeba najpierw podzielić przez pierwiastek z liczebności.' },
    { value: T4.mean - T4_HALF, message: 'To dolny koniec: połowę szerokości odjęto od średniej. Pytanie jest o górny.' },
    { value: T4.mean + T4_SE, message: 'Do średniej dodano sam błąd standardowy. Połowa szerokości to mnożnik przedziału razy błąd standardowy.' },
    { value: T4.mean + (Z95 * T4.sd) / T4.n, message: 'Odchylenie podzielono przez samą liczebność. W błędzie standardowym liczebność stoi pod pierwiastkiem.' },
  ],
  solution: [
    'Przedział ufności = średnia ± mnożnik przedziału × błąd standardowy.',
    `Błąd standardowy = ${fmtFixed(T4.sd, 1)} / pierwiastek z ${fmtInt(T4.n)} = ${fmtFixed(T4.sd, 1)} / ${fmtInt(T4_ROOT)} = ${fmtFixed(T4_SE, 1)} ms.`,
    `Połowa szerokości = ${f2(Z95)} × ${fmtFixed(T4_SE, 1)} = ${f2(T4_HALF)} ms.`,
    `Górna granica = ${fmtFixed(T4.mean, 1)} + ${f2(T4_HALF)} = ${f2(T4_ANS)} ms.`,
  ],
  explanation: `Przedział ${lvl(LEVEL)}: ${fmtFixed(T4.mean, 1)} ± ${f2(T4_HALF)} ms, czyli od ${f2(T4.mean - T4_HALF)} do ${f2(T4_ANS)} ms.`,
  samples: { correct: fmtFixed(T4_ANS, 2), wrong: fmtFixed(T4.mean + Z95 * T4.sd, 2) },
};

// ───────────────────────────── 5. wybór ─────────────────────────────

const task5: ChoiceTask = {
  kind: 'wybor',
  id: '6.5-z5',
  title: 'Co zmienia pokrycie',
  prompt: '**Co ustala odsetek przedziałów, które obejmują prawdę?**',
  options: [
    { id: 'proba', text: 'większa próba (więcej sesji w tygodniu)', correct: false, why: `Kusi, bo „więcej danych = pewniej”. Ale więcej sesji przede wszystkim skraca przedziały i nie zmienia poziomu, do którego pokrycie dąży. Krok ${krok('liczebnosc')} pokazał tylko drobną różnicę: przy ${sesjach(N_SMALL)} metoda z mnożnikiem ${f2(Z95)} i odchyleniem z próby obejmuje prawdę ok. ${fmtInt(Math.round(COVERAGE_95[N_SMALL] * COUNT))} razy na ${fmtInt(COUNT)}, nieco poniżej ${fmtInt(LEVEL)}, bo odchylenie z małej próby się waha. Większa próba tylko przybliża pokrycie do ${fmtInt(LEVEL)} na ${fmtInt(COUNT)}; tę lukę naprawia rozkład t z lekcji 6.6.` },
    { id: 'poziom', text: 'poziom ufności', correct: true, why: `Dobrze. Poziom wybiera mnożnik przedziału (${fmtList(LEVELS.map((l) => `${lvl(l)} → ${f2(zOf(l))}`))}), a mnożnik decyduje, jak często odcinek sięga prawdy: przy ${lvl(LEVELS[0])} chybia ok. ${fmtInt(100 - LEVELS[0])} razy na 100, przy ${lvl(LEVELS[LEVELS.length - 1])} — ok. ${fmtCount(100 - LEVELS[LEVELS.length - 1], 'raz', 'razy', 'razy')}.` },
    { id: 'symulacja', text: `więcej powtórzeń symulacji (${przedzialy(SB_COUNTS[SB_COUNTS.length - 1])} zamiast ${fmtInt(COUNT)})`, correct: false, why: `Kusi, bo przy ${fmtInt(SB_COUNTS[SB_COUNTS.length - 1])} przedziałach liczba trafień wygląda inaczej. Ale to tylko dokładniejszy pomiar tego samego odsetka — szum licznika maleje, a metoda się nie zmienia.` },
    { id: 'populacja', text: 'węższa populacja (tylko mocny sprzęt)', correct: false, why: 'Kusi, bo mniejszy rozrzut sesji daje węższe przedziały. Ale odchylenie w próbie maleje razem z rozrzutem, więc odcinki zwężają się dokładnie tyle, ile trzeba, a odsetek trafień zostaje.' },
  ],
  hints: [
    'Które z tych zmian wpływają na długość odcinków, a która na to, ile błędów standardowych odkładamy w każdą stronę?',
    `Przypomnij sobie kroki ${krok('poziom')} i ${krok('liczebnosc')}: w jednym zmieniał się licznik trafień, w drugim głównie długość odcinków.`,
    `Pokrycie zależy od mnożnika: ${f2(Z95)} błędu standardowego obejmuje środkowe ${lvl(LEVEL)} dzwonu średnich. Liczebność i rozrzut zmieniają sam błąd standardowy, więc odcinki skracają się razem z rozrzutem średnich i odsetek zostaje przy tym samym poziomie (przy małych próbach nieco poniżej niego, bo odchylenie z próby się waha). Liczba powtórzeń symulacji tylko dokładniej go mierzy. Zostaje poziom ufności.`,
  ],
  explanation: `Odsetek trafień ustala poziom ufności, bo to on wybiera mnożnik. Większa próba i węższa populacja skracają przedziały, ale pokrycie zostaje przy ok. ${fmtInt(LEVEL)} na ${fmtInt(COUNT)}. Tylko przy małych próbach metoda z mnożnikiem ${f2(Z95)} i odchyleniem z próby obejmuje prawdę nieco rzadziej (przy ${sesjach(N_SMALL)} ok. ${fmtInt(Math.round(COVERAGE_95[N_SMALL] * COUNT))} na ${fmtInt(COUNT)}); większa próba przybliża ją do ${fmtInt(LEVEL)}, a lukę naprawia rozkład t z lekcji 6.6. Więcej powtórzeń symulacji tylko dokładniej mierzy to samo pokrycie.`,
  samples: { correct: ['poziom'], wrong: ['proba'] },
};

export const tasks = [task1, task2, task3, task4, task5];

