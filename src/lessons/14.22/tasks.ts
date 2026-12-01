import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, Env, FindErrorTask, NumericTask, OrderTask, Task } from '../../engine/types';
import {
  A_SERVER_HALF, BAND_RATIO, BAND_RATIO_SQRT, F_LONG, F_SHORT, HIST_DAYS, HIST_WEEKS, LAST_FEW, LAST_WEEK, RHYTHM, SAT, SERVERS, SHORT_WEEKS, SUN, WEEK,
  analyze, bandFactor, rnd, worldOf, type Analysis,
} from './model';
import { CAM_SMALL, SMALL_X, SMALL_Y, fmtHalf, fmtSessions, weeklyActors, weeklyFit } from './scene';

// ───────────── stałe zadań (kotwice ze specyfikacji) ─────────────
export const T_LEVEL = 20120, T_SLOPE = 418.3, T_SD = 160, T_T = 2.1, T_WEEK = 22, T_FIRST_FC = HIST_WEEKS;
const T_MEAN = (HIST_WEEKS - 1) / 2, T_SXX = (HIST_WEEKS * (HIST_WEEKS ** 2 - 1)) / 12;
const fcOf = (w: number): number => rnd(T_LEVEL + T_SLOPE * w);
const dist = (w: number): number => w - T_MEAN;
const inner = (w: number): number => rnd(dist(w) ** 2 / T_SXX, 3);
const rootOf = (w: number): number => rnd(Math.sqrt(1 + 1 / HIST_WEEKS + inner(w)), 3);
const halfOf = (w: number): number => rnd(T_T * T_SD * rootOf(w));
export const Z1A = fcOf(T_WEEK), Z1B = halfOf(T_WEEK), Z1B_NO_ROOT = rnd(T_T * T_SD), Z1B_WEEK20 = halfOf(T_FIRST_FC);
const SUN_MULT = rnd((RHYTHM[SUN] * WEEK) / RHYTHM.reduce((a, b) => a + b, 0), 3);
const AVG_DAY = rnd(Z1A / WEEK);
export const Z2 = rnd((Z1A / WEEK) * SUN_MULT), Z2_WHOLE = rnd(Z1A * SUN_MULT), Z2_RAW = rnd((Z1A / WEEK) * RHYTHM[SUN]);
export const Z3_SUM = SERVERS * A_SERVER_HALF, Z3 = rnd(Math.sqrt(SERVERS * A_SERVER_HALF ** 2)), Z3_NO_ROOT = SERVERS * A_SERVER_HALF ** 2;
const SAT_MULT = rnd((RHYTHM[SAT] * WEEK) / RHYTHM.reduce((a, b) => a + b, 0), 3);
const F3 = bandFactor(LAST_FEW, LAST_WEEK);

// ───────────── zadanie 1: studium ─────────────

const z1a: NumericTask = {
  kind: 'liczbowe', id: '14.22-z1a', title: 'Prognoza tygodnia', unit: 'sesji',
  prompt: `Prosta trendu z ${fmtInt(HIST_WEEKS)} sum tygodniowych (tygodnie 0–${HIST_WEEKS - 1}): suma tygodnia = ${fmtInt(T_LEVEL)} + ${fmtNum(T_SLOPE, 1)} × numer tygodnia. **Ile wynosi prognoza dla tygodnia ${T_WEEK}?** Zaokrąglij do całych sesji.`,
  answer: Z1A, tolerance: 5, answerText: `${fmtInt(Z1A)} sesji`,
  mistakes: [{ value: fcOf(T_FIRST_FC), message: `To prognoza pierwszego tygodnia po historii. Pytanie dotyczy tygodnia ${T_WEEK}.` }],
  hints: ['Wstaw numer tygodnia do równania prostej.', `${fmtNum(T_SLOPE, 1)} × ${T_WEEK} = ${fmtNum(rnd(T_SLOPE * T_WEEK, 1), 1)}`, `${fmtInt(T_LEVEL)} + ${fmtNum(T_SLOPE, 1)} × ${T_WEEK} = ${fmtInt(Z1A)}`],
  solution: [`prognoza = poziom + nachylenie × numer tygodnia = ${fmtInt(T_LEVEL)} + ${fmtNum(T_SLOPE, 1)} × ${T_WEEK} = ${fmtInt(Z1A)} sesji`],
  explanation: 'Prognoza z trendu to punkt na przedłużonej prostej.',
  samples: { correct: fmtInt(Z1A), wrong: fmtInt(fcOf(T_FIRST_FC)) },
};
const z1b: NumericTask = {
  kind: 'liczbowe', id: '14.22-z1b', title: 'Połowa pasu 95%', unit: 'sesji',
  prompt: `Odchylenie reszt wokół tej prostej wynosi ${fmtInt(T_SD)} sesji, t dla ${HIST_WEEKS - 2} stopni swobody = ${fmtFixed(T_T, 2)}, średni tydzień historii = ${fmtNum(T_MEAN, 1)}, a suma kwadratów odchyleń tygodni od średniej = ${fmtInt(T_SXX)}. **Ile wynosi połowa pasu 95% dla tygodnia ${T_WEEK}?** Wzór: t × odchylenie reszt × pierwiastek z (1 + 1/${HIST_WEEKS} + (tydzień − średni tydzień)² / suma kwadratów).`,
  answer: Z1B, tolerance: 5, answerText: `${fmtInt(Z1B)} sesji`,
  mistakes: [
    { value: Z1B_NO_ROOT, message: 'Brakuje pierwiastka, czyli niepewności samej prostej i nowej obserwacji.' },
    { value: Z1B_WEEK20, tolerance: 4, message: `To pas tygodnia ${T_FIRST_FC}. Tydzień ${T_WEEK} jest dalej od środka historii.` },
  ],
  hints: [`Tydzień ${T_WEEK} leży ${fmtNum(dist(T_WEEK), 1)} tygodnia od środka historii.`, `${fmtNum(dist(T_WEEK), 1)}² / ${fmtInt(T_SXX)} = ${fmtFixed(inner(T_WEEK), 3)}`, `pierwiastek z ${fmtFixed(1 + 1 / HIST_WEEKS + inner(T_WEEK), 3)} = ${fmtFixed(rootOf(T_WEEK), 3)}; ${fmtFixed(T_T, 2)} × ${fmtInt(T_SD)} × ${fmtFixed(rootOf(T_WEEK), 3)} = ${fmtInt(Z1B)}`],
  solution: [
    `pierwiastek z (1 + 1/${HIST_WEEKS} + ${fmtNum(dist(T_WEEK), 1)}² / ${fmtInt(T_SXX)}) = ${fmtFixed(rootOf(T_WEEK), 3)}`,
    `połowa pasu = ${fmtFixed(T_T, 2)} × ${fmtInt(T_SD)} × ${fmtFixed(rootOf(T_WEEK), 3)} = ${fmtInt(Z1B)} sesji`,
  ],
  explanation: `Pas 95% dla tygodnia ${T_WEEK} to ${fmtInt(Z1A)} ± ${fmtInt(Z1B)} sesji.`,
  samples: { correct: fmtInt(Z1B), wrong: fmtInt(Z1B_NO_ROOT) },
};
const z1c: ChoiceTask = {
  kind: 'wybor', id: '14.22-z1c', title: 'Dlaczego pas rośnie',
  prompt: `Pas tygodnia ${T_WEEK} (${fmtHalf(Z1B)}) jest szerszy niż pas tygodnia ${T_FIRST_FC} (${fmtHalf(Z1B_WEEK20)}). **Dlaczego?**`,
  options: [
    { id: 'prosta', text: 'Bo rośnie niepewność przedłużonej prostej: tydzień jest dalej od środka historii.', correct: true, why: 'Tak: błąd nachylenia mnoży się przez odległość od średniego tygodnia, więc człon (tydzień − średni tydzień)² rośnie.' },
    { id: 'szum', text: 'Bo w przyszłości jest więcej szumu.', correct: false, why: 'Kusi, bo dalsza przyszłość wydaje się mniej pewna. Ale wzór zakłada ten sam szum pojedynczego tygodnia (to samo odchylenie reszt). Rośnie tylko niepewność prostej.' },
    { id: 'swieta', text: 'Bo jest bliżej świąt.', correct: false, why: 'Kusi, bo święta zmieniają ruch. Ale model nic nie wie o kalendarzu świąt; pas wynika tylko z danych i odległości od środka historii.' },
  ],
  hints: ['Który człon wzoru zależy od numeru tygodnia?', 'Pod pierwiastkiem stoi (tydzień − średni tydzień)².', 'Im dalej od środka historii, tym bardziej błąd nachylenia przesuwa prognozę.'],
  explanation: 'Pas łączy szum jednego tygodnia (stały) z niepewnością prostej (rosnącą z odległością od środka danych).',
  samples: { correct: ['prosta'], wrong: ['szum'] },
};
const z1d: OrderTask = {
  kind: 'kolejnosc', id: '14.22-z1d', title: 'Kolejność budowy prognozy',
  prompt: 'Ułóż kroki prognozy „trend × rytm” z pasem.',
  items: [
    { id: 'sumy', text: 'Sumy tygodniowe', why: 'W sumie pełnego tygodnia rytm znika.' },
    { id: 'prosta', text: 'Prosta trendu przez sumy', why: 'Potrzebne są sumy bez rytmu.' },
    { id: 'prognoza', text: 'Prognoza tygodni z prostej', why: 'Przedłużamy gotową prostą.' },
    { id: 'pas', text: 'Pas z odchylenia reszt', why: 'Reszty istnieją dopiero po dopasowaniu prostej.' },
    { id: 'mnozniki', text: 'Mnożniki dni tygodnia', why: 'Rozkładają tydzień na dni.' },
    { id: 'dni', text: 'Prognozy dni', why: 'prognoza dnia = prognoza tygodnia / 7 × mnożnik dnia, więc potrzebne są oba.' },
  ],
  hints: ['Najpierw pozbądź się rytmu.', 'Pas wymaga reszt, a reszty wymagają prostej.', 'Dni składamy na końcu: tydzień i mnożnik.'],
  explanation: 'Rytm usuwamy sumą, trend opisujemy prostą, pas liczymy z reszt, a dni odtwarzamy mnożnikami.',
  samples: { correct: ['sumy', 'prosta', 'prognoza', 'pas', 'mnozniki', 'dni'], wrong: ['mnozniki', 'sumy', 'pas', 'prosta', 'prognoza', 'dni'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '14.22-z1', title: `Prognoza na ${fmtInt(LAST_WEEK - HIST_WEEKS + 1)} tygodnie z pasem`,
  prompt: 'Plan pojemności na miesiąc: prognoza i pas dla jednego tygodnia, potem cała procedura.',
  intro: `Mamy ${fmtInt(HIST_WEEKS)} sum tygodniowych (tygodnie 0–${HIST_WEEKS - 1}). Prosta trendu: suma tygodnia = ${fmtInt(T_LEVEL)} + ${fmtNum(T_SLOPE, 1)} × numer tygodnia. Odchylenie reszt: ${fmtInt(T_SD)} sesji.`,
  hints: ['Zacznij od punktu na prostej.', 'Pas zależy od odległości od środka historii.', 'Rozwiąż etapy po kolei.'],
  explanation: 'Prognoza = punkt na prostej, pas = t × odchylenie reszt × pierwiastek, a dni z mnożników.',
  stages: [z1a, z1b, z1c, z1d],
};

// ───────────── zadanie 2: niedziela ─────────────

const z2: NumericTask = {
  kind: 'liczbowe', id: '14.22-z2', title: 'Prognoza niedzieli', unit: 'sesji',
  prompt: `Prognoza tygodnia: ${fmtInt(Z1A)} sesji. Mnożnik niedzieli (względem przeciętnego dnia tego tygodnia): ${fmtFixed(SUN_MULT, 3)}. **Ile sesji będzie w niedzielę tego tygodnia?**`,
  answer: Z2, tolerance: 10, answerText: `${fmtInt(Z2)} sesji`,
  mistakes: [
    { value: Z2_WHOLE, message: 'Mnożnik dotyczy przeciętnego dnia, a nie całego tygodnia. Najpierw podziel tydzień na dni.' },
    { value: AVG_DAY, message: 'To przeciętny dzień tygodnia. Niedziela ma więcej ruchu: brakuje mnożnika.' },
    { value: Z2_RAW, message: `To mnożnik ${fmtNum(RHYTHM[SUN], 1)} z rytmu świata, liczony względem poniedziałku. Mnożnik dnia tygodnia odnosi się do przeciętnego dnia.` },
  ],
  hints: ['Najpierw przeciętny dzień tygodnia.', `${fmtInt(Z1A)} / 7 = ${fmtInt(AVG_DAY)}`, `${fmtInt(Z1A)} / 7 × ${fmtFixed(SUN_MULT, 3)} = ${fmtInt(Z2)}`],
  solution: [`prognoza niedzieli = prognoza tygodnia / 7 × mnożnik niedzieli = ${fmtInt(Z1A)} / 7 × ${fmtFixed(SUN_MULT, 3)} = ${fmtInt(Z2)} sesji`],
  explanation: 'Mnożnik dnia tygodnia mnoży przeciętny dzień, czyli siódmą część tygodnia.',
  samples: { correct: fmtInt(Z2), wrong: fmtInt(AVG_DAY) },
};

// ───────────── zadanie 3: pas sumy ─────────────

const z3: ChoiceTask = {
  kind: 'wybor', id: '14.22-z3', title: 'Pas sumy serwerów',
  prompt: `Każdy z ${SERVERS} serwerów ma pas ${fmtHalf(A_SERVER_HALF)} sesji na tydzień, szum serwerów jest niezależny. **Jaki pas ma suma Stacji?**`,
  options: [
    { id: 'jeden', text: fmtHalf(A_SERVER_HALF), correct: false, why: 'Kusi, bo pas „to szum jednej rzeczy”. Ale suma zbiera szum wszystkich serwerów, więc jej pas jest szerszy niż jednego serwera.' },
    { id: 'pierwiastek', text: fmtHalf(Z3), correct: true, why: `Tak: pierwiastek z (${SERVERS} × ${fmtInt(A_SERVER_HALF)}²) = ${fmtInt(A_SERVER_HALF)} × ${fmtFixed(Math.sqrt(SERVERS), 3)} = ${fmtInt(Z3)}.` },
    { id: 'suma', text: fmtHalf(Z3_SUM), correct: false, why: 'Kusi, bo prognozy się dodają. Ale suma pasów zakłada, że wszystkie serwery mylą się naraz w tę samą stronę. Przy niezależnym szumie odchylenia częściowo się znoszą.' },
    { id: 'bez-pierwiastka', text: fmtHalf(Z3_NO_ROOT), correct: false, why: 'Kusi, bo dodaje się wariancje. Ale suma wariancji to sesje do kwadratu; trzeba jeszcze wziąć pierwiastek, żeby wrócić do sesji.' },
  ],
  hints: ['Dodajemy [[wariancja|wariancje]], nie pasy.', `Wariancja jednego: ${fmtInt(A_SERVER_HALF)}² = ${fmtInt(A_SERVER_HALF ** 2)}.`, `pierwiastek z (${SERVERS} × ${fmtInt(A_SERVER_HALF ** 2)}) = ${fmtInt(Z3)}`],
  explanation: `Pas sumy niezależnych części = pierwiastek z sumy kwadratów pasów. Suma pasów (${fmtHalf(Z3_SUM)}) byłaby ${krotnie(Z3_SUM / Z3)} za szeroka.`,
  samples: { correct: ['pierwiastek'], wrong: ['suma'] },
};

// ───────────── zadanie 4: krótka historia ─────────────

interface ShortState { a: Analysis; mult: number }
const shortDemo: Demo<ShortState> = {
  params: [{ id: 'tygodnie', label: 'Tygodnie historii', kind: 'slider', default: HIST_WEEKS, min: 4, max: HIST_WEEKS, step: 1, format: (v) => fmtInt(v), help: `Ostatnie tygodnie przed tygodniem ${HIST_WEEKS}.` }],
  init: (env: Env) => {
    const n = Number(env.params.tygodnie ?? HIST_WEEKS), w = worldOf(env);
    return { a: analyze(w.total.slice(HIST_DAYS - n * WEEK, HIST_DAYS), HIST_WEEKS - n), mult: bandFactor(n, LAST_WEEK).mult };
  },
  view: (s) => {
    const fit = weeklyFit(s.a);
    return { camera: CAM_SMALL, actors: weeklyActors({ a: s.a, trend: true, whiskers: 1, fit, x: SMALL_X, y: SMALL_Y, firstWeek: s.a.first, weeks: s.a.n + s.a.fc.length }), caption: `Prosta przez ostatnie tygodnie historii i pasy tygodni ${HIST_WEEKS}–${LAST_WEEK}.` };
  },
  readouts: (s) => [
    { label: `mnożnik pasu tygodnia ${LAST_WEEK}: t × pierwiastek`, text: fmtFixed(s.mult, 2), value: s.mult, strong: true },
    { label: 'odchylenie reszt (z tych tygodni)', text: `${fmtSessions(s.a.sdR)} sesji`, value: s.a.sdR },
    { label: `pas tygodnia ${LAST_WEEK}`, text: fmtHalf(s.a.half[s.a.half.length - 1]), value: s.a.half[s.a.half.length - 1], tag: 'pas' },
  ],
  intro: `Przesuń suwak z ${fmtInt(HIST_WEEKS)} na ${fmtInt(SHORT_WEEKS)} tygodni i porównaj mnożnik pasu.`,
};
const z4Calc = `${fmtFixed(F_SHORT.t, 2)} × ${fmtFixed(F_SHORT.root, 3)} = ${fmtFixed(F_SHORT.mult, 2)} wobec ${fmtFixed(F_LONG.t, 2)} × ${fmtFixed(F_LONG.root, 3)} = ${fmtFixed(F_LONG.mult, 2)}; ${fmtFixed(F_SHORT.mult, 2)} / ${fmtFixed(F_LONG.mult, 2)} = ${fmtFixed(BAND_RATIO, 2)}`;
const z4: NumericTask = {
  kind: 'liczbowe', id: '14.22-z4', title: 'Krótka historia',
  prompt: `Ustaw suwak „Tygodnie historii” na ${fmtInt(SHORT_WEEKS)} ostatnich tygodni i porównaj pas tygodnia ${LAST_WEEK} z pasem przy ${fmtInt(HIST_WEEKS)} tygodniach. **Ile razy szerszy jest pas przy tym samym odchyleniu reszt?** Odczytaj „mnożnik pasu” przy obu ustawieniach i podziel jeden przez drugi.`,
  answer: BAND_RATIO, tolerance: 0.05, answerText: fmtFixed(BAND_RATIO, 2), unit: 'razy',
  mistakes: [{ value: BAND_RATIO_SQRT, tolerance: 0.1, message: `To pierwiastek z (${fmtInt(HIST_WEEKS)} / ${fmtInt(SHORT_WEEKS)}), jak dla błędu średniej. Pas prognozy rośnie bardziej: krótka prosta ma niepewne nachylenie, a t przy ${fmtInt(SHORT_WEEKS - 2)} stopniach swobody jest większe.` }],
  hints: [
    'Przy krótkiej historii przyszłość leży daleko od środka danych, a t rośnie, bo jest mniej stopni swobody.',
    `Mnożnik pasu = t × pierwiastek z (1 + 1 / liczba tygodni + (tydzień − średni tydzień)² / suma kwadratów). Przy ${fmtInt(SHORT_WEEKS)} tygodniach t = ${fmtFixed(F_SHORT.t, 2)}.`,
    z4Calc,
  ],
  solution: [z4Calc, `Na scenie same pasy różnią się jeszcze inaczej, bo odchylenie reszt z ${fmtInt(SHORT_WEEKS)} tygodni samo jest bardzo niepewne.`],
  explanation: `Przy tym samym odchyleniu reszt pas jest ${krotnie(BAND_RATIO, 2)} szerszy: większe t i większa odległość od środka krótkiej historii.`,
  demo: shortDemo,
  samples: { correct: fmtFixed(BAND_RATIO, 2), wrong: fmtFixed(BAND_RATIO_SQRT, 2) },
};

// ───────────── zadanie 5: znajdź błąd ─────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.22-z5', title: 'Plan prognozy',
  prompt: 'Analityk opisał, jak zrobił prognozę na miesiąc. Wskaż błędne fragmenty.',
  context: `Dane: dzienne sesje Stacji z ${fmtInt(HIST_WEEKS)} tygodni, wyraźny trend i rytm tygodniowy.`,
  segments: [
    { id: 's1', text: 'Trend liczyłem z sum tygodniowych, żeby rytm nie przeszkadzał.', isError: false, why: 'Dobrze: w sumie pełnego tygodnia rytm znika.' },
    { id: 's2', text: 'Prognozę na sobotę wziąłem jako prognozę tygodnia / 7.', isError: true, why: `Błąd: pominięty mnożnik soboty (${fmtFixed(SAT_MULT, 3)}). Taka prognoza zaniża sobotę o ok. ${fmtPct(1 - 1 / SAT_MULT)}.` },
    { id: 's3', text: 'Pas na cały miesiąc to suma pasów czterech tygodni.', isError: true, why: 'Błąd: za szeroki. Szum tygodni częściowo się znosi; pas sumy liczy się z sumy kwadratów (z dodatkiem wspólnego błędu nachylenia).' },
    { id: 's4', text: 'Do planu wziąłem górny koniec pasu.', isError: false, why: 'Dobrze: zakupy robi się z zapasem, więc na górny koniec pasu.' },
    { id: 's5', text: `Historia: ostatnie ${LAST_FEW} tygodnie, bo są najbardziej aktualne.`, isError: true, why: `Błąd: przy ${LAST_FEW} tygodniach nachylenie zależy od paru losowych sum, a pas tygodnia ${LAST_WEEK} jest ${krotnie(F3.mult / F_LONG.mult, 0)} szerszy niż przy ${fmtInt(HIST_WEEKS)} tygodniach (przy tym samym odchyleniu reszt).` },
  ],
  correctReasoning: 'Trend z sum tygodniowych z długiej historii, prognoza dnia z mnożnikiem dnia tygodnia, pas miesiąca jako pas sumy (nie suma pasów), do planu górny koniec pasu.',
  hints: ['Szukaj trzech błędów.', 'Sprawdź, co dzieje się z rytmem i z pasami przy sumowaniu.', 'Krótka historia to mało punktów do prostej.'],
  explanation: 'Błędne są s2 (brak mnożnika), s3 (suma pasów) i s5 (za krótka historia).',
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2', 's3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
