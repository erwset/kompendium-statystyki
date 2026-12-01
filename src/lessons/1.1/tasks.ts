/**
 * Lekcja 1.1 — zadania (specyfikacja: docs/specs/1.1.md, „Zadania”):
 *   1 predykcja na scenie (sesja testera), 2 liczbowe (błąd zapisu czasu klatki), 3 liczbowe odwrotne,
 *   4 manipulacja (długość sesji dodatkowej), 5 znajdź błąd (raport z dnia testera).
 * Klucze liczone z tych samych stałych co kroki (model.ts).
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Demo, Env, LiveFormula, PredictAnswer, Readout, Task } from '../../engine/types';
import { median } from '../../stats/describe';
import { AXIS_SANDBOX, EXTRA, GUESS7, HALL, Z2, Z3, Z4, axisFor, countBelow, guessVerdict, hallValues, meanOf, total } from './model';
import { CAM_FLAT, beamScene, minTxt, sesji, sesjiDop, valTxt } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const N = HALL.length;
const M0 = meanOf(HALL);
const ALL = hallValues(null, true);
const M1 = meanOf(ALL);
const T0 = total(HALL);
const T1 = total(ALL);
/** Typowa pomyłka „jedna na jedenaście to mało”: od starej średniej do 3 min wyżej. */
const SMALL_EFFECT = { lo: M0, hi: M0 + 3 };
/** Typowa pomyłka „średnia ze średniej i nowej sesji”. */
export const HALF_WAY = (M0 + EXTRA) / 2;

/** Ocena przewidywania „gdzie stanie podparcie po sesji testera” — wspólna dla kroku 7 i zadania 1. */
export function testerReveal(answer: PredictAnswer): { truthText: string; verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const g = Number(answer);
  const ok = Number.isFinite(g);
  const verdict = ok ? guessVerdict(g, M1, GUESS7) : 'daleko';
  const jump = M1 - M0;
  let comment: string;
  if (verdict === 'trafione') comment = `Tak: suma rośnie z ${valTxt(T0)} do ${valTxt(T1)} min, a sesji jest ${fmtInt(ALL.length)}. Jedna sesja przesunęła średnią o ${minTxt(jump)}.`;
  else if (ok && g >= SMALL_EFFECT.lo - 1e-9 && g <= SMALL_EFFECT.hi + 1e-9)
    comment = `To najczęstsza odpowiedź: „jedna sesja na jedenaście to mało”. Ale ta sesja stoi ${minTxt(EXTRA - M0)} od starej średniej, a średnia przesuwa się o tę odległość podzieloną przez ${fmtInt(ALL.length)}: o ${minTxt(jump)}, nie o minutę czy dwie.`;
  else if (ok && Math.abs(g - HALF_WAY) <= GUESS7.near)
    comment = `${minTxt(HALF_WAY)} to średnia ze starej średniej i nowej sesji, jakby obie ważyły tyle samo. Ale za starą średnią stoi ${sesjiDop(N)}: nowa sesja waży jak jedna z jedenastu, nie jak połowa.`;
  else if (ok && g > M1) comment = `Za daleko: nowa sesja jest jedną z ${fmtInt(ALL.length)}, więc średnia przesuwa się tylko o jedną jedenastą jej odległości od starej średniej.`;
  else comment = `Za blisko starej średniej: nowa sesja stoi ${minTxt(EXTRA - M0)} od niej, a jedna jedenasta tej odległości to ${minTxt(jump)}.`;
  return { truthText: `${minTxt(M1)} (${valTxt(T1)} / ${fmtInt(ALL.length)})`, verdict, comment };
}

/** Wzór „nowa średnia = stara średnia + (nowa wartość − stara średnia) / nowa liczba” dla sesji testera. */
export function testerFormulas(): LiveFormula[] {
  const n1 = ALL.length;
  return [
    {
      result: { label: 'nowa średnia', value: M0 + (EXTRA - M0) / n1, text: fmtNum(M1, 2), tag: 'srednia' },
      expr: [
        { label: 'stara średnia', value: M0, text: fmtNum(M0, 2) },
        '+',
        '(',
        { label: 'nowa wartość', value: EXTRA, text: valTxt(EXTRA), tag: `s${n1}` },
        '−',
        { label: 'stara średnia', value: M0, text: fmtNum(M0, 2) },
        ')',
        '/',
        { label: 'nowa liczba', value: n1, text: fmtInt(n1), tag: 'sesje' },
      ],
    },
    {
      result: { label: 'nowa średnia', value: T1 / n1, text: fmtNum(T1 / n1, 2), tag: 'srednia' },
      expr: [{ label: 'nowa suma', value: T1, text: valTxt(T1), tag: 'sesje' }, '/', { label: 'nowa liczba', value: n1, text: fmtInt(n1), tag: 'sesje' }],
    },
  ];
}

// ───────────────────────────── zadanie 1: predykcja na scenie ─────────────────────────────

const Z1_ID = '1.1-z1';

const z1Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view(_s, env: Env) {
    const g = env.answers[Z1_ID];
    return beamScene({
      values: ALL,
      D: axisFor(EXTRA),
      fulcrum: M1,
      fulcrumOpacity: 1,
      tilt: 0,
      posts: 0,
      orange: (i) => i === N,
      showValues: false,
      fulcrumText: `podparcie: ${minTxt(M1)}`,
      guess: typeof g === 'number' && Number.isFinite(g) ? { value: g, text: `Twój typ: ${minTxt(g)}` } : undefined,
      footer: `${sesjiDop(N)} z Holu i sesja ${minTxt(EXTRA)}`,
      camera: CAM_FLAT,
      caption: 'Belka z jedenastoma sesjami stoi poziomo dopiero wtedy, gdy podparcie stoi w nowej średniej. Pomarańczowy klocek: nowa sesja.',
    });
  },
  formulas: () => testerFormulas(),
};

// ───────────────────────────── zadanie 2 i 3: liczbowe ─────────────────────────────

const Z2_T = total(Z2.ms);
const Z2_M = Z2_T / Z2.ms.length;
const Z2_DIFF = Z2.fixed - Z2.ms[Z2.wrongIndex];
/** Spadek średniej (liczba dodatnia). */
const Z2_DROP = -Z2_DIFF / Z2.ms.length;
const Z2_LIST = Z2.ms.map((v) => fmtInt(v)).join(', ');

const Z3_NOW = Z3.mean * Z3.n;
const Z3_NEED = Z3.target * (Z3.n + 1);
const Z3_ANSWER = Z3_NEED - Z3_NOW;

// ───────────────────────────── zadanie 4: manipulacja ─────────────────────────────

const Z4_NEED = Z4.target * (N + 1);
const Z4_ANSWER = Z4_NEED - T0;

export interface Z4State {
  extra: number;
}

const z4Values = (s: Z4State): number[] => [...HALL, s.extra];

const z4Demo: Demo<Z4State> = {
  params: [{ id: 'extra', label: 'Długość sesji dodatkowej', kind: 'slider', default: Z4.start, min: Z4.min, max: Z4.max, step: Z4.step, format: (v) => `${fmtInt(v)} min` }],
  intro: `${sesjiDop(N)} z Holu z kroków lekcji (średnia ${minTxt(M0)}) i jedna sesja dodatkowa, której długość ustawiasz suwakiem.`,
  init: (env) => ({ extra: Math.round(num(env.params.extra, Z4.start) / Z4.step) * Z4.step }),
  view(s) {
    const values = z4Values(s);
    const m = meanOf(values);
    return beamScene({
      values,
      D: axisFor(Math.max(...values), AXIS_SANDBOX),
      fulcrum: m,
      fulcrumOpacity: 1,
      tilt: 0,
      posts: 0,
      orange: (i) => i === N,
      showValues: false,
      fulcrumText: `średnia: ${minTxt(m)}`,
      footer: `${sesjiDop(N)} z Holu i sesja dodatkowa`,
      camera: CAM_FLAT,
      caption: 'Pomarańczowy klocek: sesja dodatkowa. Podparcie stoi w średniej wszystkich jedenastu sesji.',
    });
  },
  readouts(s): Readout[] {
    const values = z4Values(s);
    return [
      { label: `suma ${sesji(N + 1)} (min)`, text: valTxt(total(values)), value: total(values), tag: 'sesje' },
      { label: `średnia ${sesjiDop(N + 1)} (min)`, text: fmtNum(meanOf(values), 2), value: meanOf(values), tag: 'srednia', strong: true },
    ];
  },
};

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const BELOW1 = countBelow(ALL, M1);
const MED0 = median(HALL);
const MED1 = median(ALL);

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'predykcja',
    id: Z1_ID,
    title: 'Sesja dziesięć razy dłuższa',
    prompt: `Średnia ${sesjiDop(N)} w Holu to ${minTxt(M0)}. Dochodzi sesja ${krotnie(EXTRA / M0, 0)} dłuższa od tej średniej. **Gdzie stanie punkt podparcia?** Ustaw suwak, potem zobaczysz belkę.`,
    input: { type: 'slider', min: GUESS7.min, max: GUESS7.max, step: GUESS7.step, format: (v) => minTxt(v) },
    demo: z1Demo,
    hints: [
      'Policz nową sumę i nową liczbę sesji.',
      'Stara suma to średnia × liczba sesji. Nowa suma: stara suma + długość nowej sesji. Sesji jest o jedną więcej.',
      `nowa suma = ${fmtInt(N)} × ${fmtNum(M0, 2)} + ${valTxt(EXTRA)} = ${valTxt(T1)}; nowa liczba = ${fmtInt(N + 1)}; nowa średnia = ${valTxt(T1)} / ${fmtInt(N + 1)} = ${fmtNum(M1, 2)} min. Albo: ${fmtNum(M0, 2)} + (${valTxt(EXTRA)} − ${fmtNum(M0, 2)}) / ${fmtInt(N + 1)} = ${fmtNum(M0, 2)} + ${fmtNum((EXTRA - M0) / (N + 1), 2)} = ${fmtNum(M1, 2)} min.`,
    ],
    explanation: `Nowa sesja waży jak jedna z jedenastu, ale stoi daleko: ${minTxt(EXTRA - M0)} od starej średniej. Jedna jedenasta tej odległości to ${minTxt(M1 - M0)} — tyle dokłada do średniej jedna sesja.`,
    reveal: (answer) => testerReveal(answer),
    samples: { correct: Math.round(M1 * 2) / 2, wrong: HALF_WAY },
  },
  {
    kind: 'liczbowe',
    id: '1.1-z2',
    title: 'Błąd zapisu w Arenie',
    prompt: `Czasy klatki ${fmtInt(Z2.ms.length)} sesji w Arenie: ${Z2_LIST} ms. Okazuje się, że ${fmtInt(Z2.ms[Z2.wrongIndex])} to błąd zapisu, a prawdziwa wartość to ${fmtInt(Z2.fixed)} ms. **O ile milisekund spadnie średnia po poprawce?** Wpisz wielkość spadku.`,
    answer: Z2_DROP,
    tolerance: 0.05,
    unit: 'ms',
    answerText: `${fmtNum(Z2_DROP, 1)} ms (średnia z ${fmtNum(Z2_M, 1)} do ${fmtNum(Z2_M - Z2_DROP, 1)} ms)`,
    mistakes: [
      { value: -Z2_DIFF, message: 'To zmiana jednej wartości. Średnia zmienia się mniej: zmiana jednej wartości rozkłada się na wszystkie sesje.' },
      { value: Z2_M - Z2_DROP, message: 'To nowa średnia, a pytanie jest o to, o ile spadła.' },
      { value: Z2_M, message: 'To średnia przed poprawką. Pytanie jest o to, o ile się zmieni.' },
      { value: Z2_DIFF / Z2.ms.length, message: 'Kierunek się zgadza: średnia maleje. Pytanie jest o wielkość spadku — wpisz liczbę bez minusa.' },
    ],
    solution: [
      `średnia przed poprawką = suma / liczba sesji = ${fmtInt(Z2_T)} / ${fmtInt(Z2.ms.length)} = ${fmtNum(Z2_M, 1)} ms`,
      `zmiana jednej wartości = ${fmtInt(Z2.fixed)} − ${fmtInt(Z2.ms[Z2.wrongIndex])} = ${fmtInt(Z2_DIFF)} ms`,
      `zmiana średniej = zmiana jednej wartości / liczba sesji = ${fmtInt(Z2_DIFF)} / ${fmtInt(Z2.ms.length)} = ${fmtNum(-Z2_DROP, 1)} ms, czyli spadek o ${fmtNum(Z2_DROP, 1)} ms (do ${fmtNum(Z2_M - Z2_DROP, 1)} ms)`,
    ],
    hints: [
      'Nie licz średniej od nowa. Zmiana średniej = zmiana jednej wartości / liczba wartości.',
      `Jedna wartość zmienia się z ${fmtInt(Z2.ms[Z2.wrongIndex])} na ${fmtInt(Z2.fixed)}, a sesji jest ${fmtInt(Z2.ms.length)}.`,
      `zmiana wartości = ${fmtInt(Z2.fixed)} − ${fmtInt(Z2.ms[Z2.wrongIndex])} = ${fmtInt(Z2_DIFF)}; zmiana średniej = ${fmtInt(Z2_DIFF)} / ${fmtInt(Z2.ms.length)} = ${fmtNum(-Z2_DROP, 1)}. Średnia spada z ${fmtInt(Z2_T)} / ${fmtInt(Z2.ms.length)} = ${fmtNum(Z2_M, 1)} do ${fmtNum(Z2_M - Z2_DROP, 1)} ms.`,
    ],
    explanation: `Jedna wartość to jedna z ${fmtInt(Z2.ms.length)} części sumy, więc jej zmiana o ${fmtInt(-Z2_DIFF)} ms przesuwa średnią o ${fmtInt(-Z2_DIFF)} / ${fmtInt(Z2.ms.length)}. Przy małej liczbie sesji jeden błąd zapisu potrafi mocno podnieść średnią.`,
    samples: { correct: fmtNum(Z2_DROP, 1), wrong: fmtInt(-Z2_DIFF) },
  },
  {
    kind: 'liczbowe',
    id: '1.1-z3',
    title: 'Ile musi trwać jedenasta sesja',
    prompt: `Średnia ${sesjiDop(Z3.n)} wynosi ${minTxt(Z3.mean)}. **Ile minut musi trwać ${fmtInt(Z3.n + 1)}. sesja, żeby średnia wzrosła do ${minTxt(Z3.target)}?**`,
    answer: Z3_ANSWER,
    tolerance: 0.5,
    unit: 'min',
    answerText: `${fmtInt(Z3_ANSWER)} min`,
    mistakes: [
      { value: Z3.target, message: 'Sesja równa docelowej średniej nie podniesie do niej średniej: musi jeszcze „dociągnąć” dziesięć starych sesji, które leżą niżej.' },
      { value: Z3.target + 1, message: '„O jeden więcej, bo średnia rośnie o jeden” nie działa: wzrost o minutę dotyczy każdej z jedenastu sesji, a całą różnicę musi wnieść jedna sesja.' },
      { value: Z3_NEED, message: 'To potrzebna suma wszystkich sesji razem, a nie długość jednej sesji.' },
    ],
    solution: [
      `suma teraz = średnia × liczba sesji = ${fmtInt(Z3.mean)} × ${fmtInt(Z3.n)} = ${fmtInt(Z3_NOW)} min`,
      `suma potrzebna = docelowa średnia × nowa liczba sesji = ${fmtInt(Z3.target)} × ${fmtInt(Z3.n + 1)} = ${fmtInt(Z3_NEED)} min`,
      `długość nowej sesji = suma potrzebna − suma teraz = ${fmtInt(Z3_NEED)} − ${fmtInt(Z3_NOW)} = ${fmtInt(Z3_ANSWER)} min`,
    ],
    hints: [
      'Policz sumę teraz i sumę potrzebną po dołożeniu sesji. Różnica musi przyjść z nowej sesji.',
      `Teraz: ${fmtInt(Z3.mean)} × ${fmtInt(Z3.n)} = ${fmtInt(Z3_NOW)} min. Potrzeba: ${fmtInt(Z3.target)} × ${fmtInt(Z3.n + 1)} = ${fmtInt(Z3_NEED)} min.`,
      `suma teraz = ${fmtInt(Z3.mean)} × ${fmtInt(Z3.n)} = ${fmtInt(Z3_NOW)}; suma potrzebna = ${fmtInt(Z3.target)} × ${fmtInt(Z3.n + 1)} = ${fmtInt(Z3_NEED)}; nowa sesja = ${fmtInt(Z3_NEED)} − ${fmtInt(Z3_NOW)} = ${fmtInt(Z3_ANSWER)} min.`,
    ],
    explanation: `Nowa sesja musi podnieść o ${minTxt(Z3.target - Z3.mean)} każdą z ${fmtInt(Z3.n)} starych sesji (razem ${minTxt((Z3.target - Z3.mean) * Z3.n)}) i sama mieć docelowe ${minTxt(Z3.target)}: ${fmtInt(Z3.target)} + ${fmtInt((Z3.target - Z3.mean) * Z3.n)} = ${fmtInt(Z3_ANSWER)}.`,
    samples: { correct: fmtInt(Z3_ANSWER), wrong: fmtInt(Z3.target) },
  },
  {
    kind: 'manipulacja',
    id: '1.1-z4',
    title: `Średnia ${minTxt(Z4.target)}`,
    prompt: `Na belce ${sesjiDop(N)} z Holu z kroków lekcji. **Ustaw długość sesji dodatkowej tak, żeby średnia jedenastu sesji wyniosła dokładnie ${minTxt(Z4.target)}.**`,
    demo: z4Demo,
    hints: [
      'Średnia jedenastu sesji = suma jedenastu sesji / ich liczba. Jaką sumę musi mieć jedenaście sesji?',
      `Potrzebna suma = ${fmtInt(Z4.target)} × ${fmtInt(N + 1)}. Dziesięć sesji z Holu daje razem ${valTxt(T0)} min.`,
      `suma potrzebna = ${fmtInt(Z4.target)} × ${fmtInt(N + 1)} = ${fmtInt(Z4_NEED)} min; sesja dodatkowa = ${fmtInt(Z4_NEED)} − ${valTxt(T0)} = ${fmtInt(Z4_ANSWER)} min.`,
    ],
    explanation: `(${valTxt(T0)} + ${fmtInt(Z4_ANSWER)}) / ${fmtInt(N + 1)} = ${fmtInt(Z4_NEED)} / ${fmtInt(N + 1)} = ${fmtInt(Z4.target)}. Sesja dodatkowa musi wnieść ${minTxt(Z4.target)} dla siebie i po ${minTxt(Z4.target - M0)} dla każdej z ${fmtInt(N)} starych sesji, które leżą średnio ${minTxt(Z4.target - M0)} pod celem: ${fmtInt(Z4.target)} + ${fmtInt(N)} × ${fmtInt(Z4.target - M0)} = ${fmtInt(Z4_ANSWER)} min.`,
    check(state) {
      const s = state as Z4State;
      const values = z4Values(s);
      const T = total(values);
      const head = `Średnia teraz ${minTxt(meanOf(values))}; potrzebna suma ${fmtInt(Z4_NEED)} min, jest ${valTxt(T)} min.`;
      if (Math.round(T * 10) === Z4_NEED * 10) return { ok: true, status: `${head} Średnia jedenastu sesji wynosi dokładnie ${minTxt(Z4.target)}.` };
      const dir = T < Z4_NEED ? 'Za mało — wydłuż sesję dodatkową.' : 'Za dużo — skróć sesję dodatkową.';
      if (s.extra === Z4.target) return { ok: false, status: `${head} Sesja równa docelowej średniej nie podnosi średniej do celu: dziesięć starych sesji leży niżej. ${dir}` };
      return { ok: false, status: `${head} ${dir}` };
    },
    samples: { correct: { extra: Z4_ANSWER }, wrong: { extra: Z4.target } },
  },
  {
    kind: 'znajdz-blad',
    id: '1.1-z5',
    title: 'Raport z dnia testera',
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Dzień z pytania lekcji: ${sesjiDop(N)} w Holu (średnia ${minTxt(M0)}) i wieczorna sesja testera, ${minTxt(EXTRA)}.`,
    segments: [
      { id: 's1', text: `Średnia długość sesji wzrosła z ${fmtFixed(M0, 1)} do ${fmtFixed(M1, 1)} min.`, isError: false, why: `To prawda: ${valTxt(T1)} / ${fmtInt(ALL.length)} = ${fmtNum(M1, 2)} min.` },
      {
        id: 's2',
        text: 'Gracze grali wczoraj prawie dwa razy dłużej niż zwykle.',
        isError: true,
        why: `${sesjiDop(N)} z ${fmtInt(ALL.length)} to te same sesje co wcześniej; cały wzrost robi jedna sesja testera. Gracze nie grali dłużej.`,
      },
      {
        id: 's3',
        text: `Typowa sesja trwa teraz ok. ${fmtInt(M1)} min.`,
        isError: true,
        why: `${fmtInt(BELOW1)} z ${fmtInt(ALL.length)} sesji jest krótszych od ${fmtNum(M1, 2)} min. Średnia nie opisuje tu typowej sesji.`,
      },
      { id: 's4', text: `Łącznie sesje w Holu trwały ${valTxt(T1)} min (razem z sesją testera).`, isError: false, why: `To prawda i dokładnie to mówi średnia: ${fmtNum(M1, 2)} × ${fmtInt(ALL.length)} = ${valTxt(T1)} min. Ta suma obejmuje sesję testera, a sami gracze spędzili w Holu ${valTxt(T0)} min.` },
      { id: 's5', text: `Przed wnioskiem sprawdzę, skąd jest sesja ${fmtInt(EXTRA)} min.`, isError: false, why: 'Rozsądnie: sesja testera to nie gracz, a jedna taka wartość odstająca przestawia średnią.' },
    ],
    correctReasoning: `Łączny czas wzrósł o ${minTxt(EXTRA)} przez jedną sesję testera; pozostałe ${sesjiDop(N)} się nie zmieniło. Średnia ${fmtNum(M1, 2)} min mówi „ile minut łącznie na sesję”, ale ${fmtInt(BELOW1)} z ${fmtInt(ALL.length)} sesji jest od niej krótszych. Typową sesję lepiej opisuje środkowa wartość szeregu (mediana, lekcja 1.2): ${minTxt(MED0)} przed i ${minTxt(MED1)} po dołożeniu sesji testera.`,
    hints: [
      'Policz, ile sesji się zmieniło między raportem a wieczorem.',
      'Ile sesji jest krótszych od nowej średniej? Czy „typowa” sesja może być dłuższa od prawie wszystkich?',
      `Zmieniła się jedna sesja z ${fmtInt(ALL.length)}: cały wzrost to sesja testera, więc fragment o graczach grających dłużej jest błędny. ${fmtInt(BELOW1)} z ${fmtInt(ALL.length)} sesji jest krótszych od ${fmtNum(M1, 2)} min, więc fragment o typowej sesji też jest błędny. Pozostałe są dobre: wzrost średniej i łączne ${valTxt(T1)} min to prawda, a sprawdzenie sesji ${fmtInt(EXTRA)} min jest rozsądne.`,
    ],
    explanation: 'Średnia jest dobra do pytań o całość (łączny czas), ale jedna wartość odstająca psuje ją jako opis typowej sesji. Dwa błędy z tej lekcji: wzrost średniej wzięty za zmianę zachowania wszystkich i średnia wzięta za typową wartość.',
    samples: { correct: ['s2', 's3'], wrong: ['s2'] },
  },
];
