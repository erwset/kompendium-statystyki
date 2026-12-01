/**
 * Lekcja 8.F1 — zadania: trzy stałe (policz t, znajdź błąd, sesja-bot) + predykcja rozrzutu i wybór.
 * Liczby liczone tutaj z tych samych stałych i funkcji co w krokach (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, NumericTask, PredictTask, Task } from '../../engine/types';
import { ALPHA, BOT_ANSWER, BOT_K, BOT_N, BOT_THRESHOLD, BOT_WORLDS, LEVEL, N, STREAM_BOT, botRatesFor, fisherOf, lessonData, pOfR, pearsonOf, shuffleSpread, tOfR } from './model';

const DATA = pearsonOf(lessonData());
const R = DATA.statistic;
const FISH = fisherOf(R, N);

// ───────────────────────────── stałe 1: policz t ręcznie ─────────────────────────────

export const Z1 = { r: 0.5, n: 18 } as const;
const z1q = 1 - Z1.r * Z1.r;
const z1ratio = (Z1.n - 2) / z1q;
const z1root = Math.sqrt(z1ratio);
const z1t = tOfR(Z1.r, Z1.n);

const byHand: NumericTask = {
  kind: 'liczbowe',
  id: '8.F1-z1',
  title: 'Policz miarę t ręcznie',
  prompt: `${fmtInt(Z1.n)} sesji w Galerii: korelacja liczby graczy w strefie z czasem klatki wynosi r = ${fmtNum(Z1.r, 1)}. Policz miarę t testu korelacji Pearsona (dwa miejsca po przecinku).`,
  answer: z1t,
  tolerance: 0.02,
  answerText: fmtFixed(z1t, 2),
  mistakes: [
    { value: Z1.r * Math.sqrt(Z1.n - 2), message: 'Pominięty mianownik 1 − r² pod pierwiastkiem. Liczba sesji minus 2 dzieli się jeszcze przez (1 − r do kwadratu).' },
    { value: Z1.r * Math.sqrt(Z1.n / z1q), message: 'Pod pierwiastkiem stoi liczba sesji minus 2 (stopnie swobody), nie sama liczba sesji.' },
  ],
  hints: [
    'Stopnie swobody to liczba sesji minus 2.',
    `1 − r² = 1 − ${fmtNum(Z1.r * Z1.r, 2)} = ${fmtNum(z1q, 2)}, więc pod pierwiastkiem stoi ${fmtInt(Z1.n - 2)} / ${fmtNum(z1q, 2)}.`,
    `${fmtInt(Z1.n - 2)} / ${fmtNum(z1q, 2)} = ${fmtFixed(z1ratio, 2)}; pierwiastek z tego to ${fmtFixed(z1root, 3)}; ${fmtNum(Z1.r, 1)} × ${fmtFixed(z1root, 3)} = ${fmtFixed(Z1.r * Number(z1root.toFixed(3)), 2)}.`,
  ],
  solution: [
    `t = r × pierwiastek z ((liczba sesji − 2) / (1 − r²)) = ${fmtNum(Z1.r, 1)} × pierwiastek z (${fmtInt(Z1.n - 2)} / ${fmtNum(z1q, 2)})`,
    `${fmtInt(Z1.n - 2)} / ${fmtNum(z1q, 2)} = ${fmtFixed(z1ratio, 2)}, pierwiastek z ${fmtFixed(z1ratio, 2)} to ${fmtFixed(z1root, 3)}`,
    `t = ${fmtNum(Z1.r, 1)} × ${fmtFixed(z1root, 3)} = ${fmtFixed(z1t, 2)}`,
  ],
  explanation: `t = ${fmtFixed(z1t, 2)} przy ${fmtInt(Z1.n - 2)} stopniach swobody daje p = ${fmtP(pOfR(Z1.r, Z1.n))} — poniżej ${fmtPct(ALPHA)}, choć korelacja ${fmtNum(Z1.r, 1)} to związek średniej siły.`,
  samples: { correct: fmtFixed(z1t, 2), wrong: fmtFixed(Z1.r * Math.sqrt(Z1.n - 2), 2) },
};

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const FRAMES_NOTE = 60_000;
const R_FRAMES = 0.58;
const P_FRAMES = 0.000001;

const findError = findErrorTask({
  id: '8.F1-z2',
  context: `Notatka analityka o ${fmtInt(N)} sesjach Areny (obiekty w kadrze × czas klatki).`,
  segments: [
    { text: `Policzyłem korelację na ${fmtInt(FRAMES_NOTE)} klatkach z tych ${fmtInt(N)} sesji: r = ${fmtNum(R_FRAMES, 2)}, p < ${fmtNum(P_FRAMES, 6)}.`, isError: true, why: 'Klatki jednej sesji nie są niezależne: jednostką są sesje (zob. 12.1). Tysiące klatek udają ogromną próbę, więc p wychodzi fałszywie małe.' },
    { text: `Na ${fmtInt(N)} sesjach r = ${fmtFixed(R, 2)}, p = ${fmtP(DATA.pValue)}; przedział ${fmtFixed(FISH.lo, 2)}–${fmtFixed(FISH.hi, 2)}.`, isError: false, why: 'Dobrze: jedna sesja to jeden punkt, a przedział Fishera pokazuje, jak niepewna jest siła związku.' },
    { text: `Skoro p < ${fmtNum(ALPHA)}, liczba obiektów wyjaśnia ${fmtPct(R)} czasu klatki.`, isError: true, why: `${fmtPct(R)} to samo r, nie udział. Udział rozrzutu to r do kwadratu, ok. ${fmtPct(R * R)}, i to część, która „idzie w parze”, nie dowód przyczyny. Wartość p nie mówi nic o udziale.` },
    { text: 'Przed testem obejrzałem wykres punktowy — chmura jest wydłużona, bez odstających punktów.', isError: false, why: 'Dobrze: wykres sprawdza założenia (prosta, brak odległych punktów), zanim zaufamy liczbie.' },
  ],
  correctReasoning: `Jednostką są sesje: ${fmtInt(N)} punktów, r = ${fmtFixed(R, 2)}, p = ${fmtP(DATA.pValue)}, przedział ${fmtFixed(FISH.lo, 2)}–${fmtFixed(FISH.hi, 2)}. Z liczbą obiektów „idzie w parze” ok. ${fmtPct(R * R)} rozrzutu czasu klatki (r do kwadratu) — i to nie dowód, że obiekty spowalniają klatkę.`,
  hints: [
    'Co jest jednym punktem na wykresie: sesja czy klatka?',
    'Czym różni się r od r do kwadratu? Sprawdź zdanie o procentach.',
    `Poprawki: liczyć na ${fmtInt(N)} sesjach (nie na klatkach) i mówić o udziale ok. ${fmtPct(R * R)} rozrzutu, który idzie w parze, nie o ${fmtPct(R)} „wyjaśnionych”.`,
  ],
  explanation: 'Dwa błędy: pseudoreplikacja (klatki zamiast sesji) i pomylenie r z udziałem rozrzutu (r do kwadratu), do tego czytanym jak przyczyna.',
});

// ───────────────────────────── stałe 3: sesja-bot ─────────────────────────────

const rates = (env: Env): { pearson: number[]; spearman: number[] } => botRatesFor(env.seed, () => env.rng(STREAM_BOT));

const breakAssumption = breakAssumptionTask({
  id: '8.F1-z3',
  title: 'Jeden bot robi „istotność”',
  prompt: `Świat bez związku: ${fmtInt(BOT_N)} sesji (obiekty i czas klatki niezależne) plus jedna sesja-bot przesunięta o tyle samo odchyleń w obu kolumnach naraz. **Znajdź najmniejszą odległość bota, przy której test Pearsona alarmuje (p < ${fmtNum(ALPHA)}) w ponad ${fmtPct(BOT_THRESHOLD)} światów.**`,
  param: { id: 'k', label: 'odległość bota (odchylenia)', values: BOT_K, format: (v) => fmtInt(v), help: '0 = bot w środku chmury' },
  rates: (env) => rates(env).pearson,
  threshold: BOT_THRESHOLD,
  pick: 'smallest',
  expected: BOT_ANSWER,
  worlds: BOT_WORLDS,
  rateName: 'alarmy testu Pearsona',
  readouts: (value, env) => [{ label: 'alarmy na rangach (Spearman, zob. 8.F2)', text: fmtPct(rates(env).spearman[BOT_K.indexOf(value)], 1), value: rates(env).spearman[BOT_K.indexOf(value)] }],
  hints: [
    `Przy odległości 0 bot siedzi w chmurze, więc alarmów jest ok. ${fmtPct(ALPHA)} — tyle, ile wynosi próg testu.`,
    'Bot daleko od chmury w obu kolumnach naraz ciągnie prostą za sobą — sam robi korelację.',
    `Odpowiedź leży między ${fmtInt(BOT_K[BOT_K.indexOf(BOT_ANSWER) - 1])} a ${fmtInt(BOT_ANSWER)} odchyleniami: sprawdź oba ustawienia.`,
  ],
  explanation: `Jedna sesja daleko od chmury potrafi sama zrobić „istotną” korelację w świecie bez związku. Rangi (Spearman, zob. 8.F2) widzą tylko, że bot jest ostatni, nie jak daleko — ich alarmy prawie nie rosną. Zawsze najpierw obejrzyj wykres punktowy.`,
});

// ───────────────────────────── predykcja: rozrzut z tasowań ─────────────────────────────

export const N_BIG = 48;
const SPREAD_NOW = shuffleSpread(N);
const SPREAD_BIG = shuffleSpread(N_BIG);
const NAIVE = SPREAD_NOW / (N_BIG / N);

/** Predykcja „rozrzut korelacji z tasowań przy N_BIG sesjach” przed krokiem 5 (zadanie 4 to ta sama myśl odwrócona). */
export function spreadPredict(id: string): PredictTask {
  return {
    kind: 'predykcja',
    id,
    title: `${fmtInt(N_BIG)} sesji zamiast ${fmtInt(N)}`,
    prompt: `Przy ${fmtInt(N)} sesjach rozrzut korelacji z tasowań wynosi ok. ${fmtFixed(SPREAD_NOW, 2)}. **Ile wyniesie przy ${fmtInt(N_BIG)} sesjach?** Wpisz liczbę.`,
    input: { type: 'number', min: 0, max: 1, step: 0.005, format: (v) => fmtFixed(v, 3) },
    hints: [
      'Rozrzut korelacji z tasowań to [[błąd standardowy]] — pamiętasz z lekcji o błędzie standardowym (zob. 5.20), jak maleje z liczbą danych.',
      `${fmtInt(N_BIG / N)} razy więcej sesji zmniejsza rozrzut pierwiastek z ${fmtInt(N_BIG / N)} razy.`,
      `${fmtFixed(SPREAD_NOW, 2)} / ${fmtInt(Math.sqrt(N_BIG / N))} = ${fmtFixed(Number(SPREAD_NOW.toFixed(2)) / Math.sqrt(N_BIG / N), 2)}; dokładniej 1 / pierwiastek z (${fmtInt(N_BIG)} − 1) = ${fmtFixed(SPREAD_BIG, 3)}.`,
    ],
    explanation: `Rozrzut maleje jak 1 / pierwiastek z liczby danych: ${fmtInt(N_BIG / N)} razy więcej sesji daje rozrzut ${fmtInt(Math.sqrt(N_BIG / N))} razy mniejszy, nie ${fmtInt(N_BIG / N)} razy.`,
    reveal: (answer) => {
      const a = typeof answer === 'number' ? answer : NaN;
      const truthText = fmtFixed(SPREAD_BIG, 3);
      if (Math.abs(a - NAIVE) <= 0.02) return { truthText, verdict: 'daleko', comment: `To podział przez ${fmtInt(N_BIG / N)}. Rozrzut maleje wolniej — jak pierwiastek z liczby sesji, więc tylko ${fmtInt(Math.sqrt(N_BIG / N))} razy.` };
      const d = Math.abs(a - SPREAD_BIG);
      if (d <= 0.03) return { truthText, verdict: 'trafione', comment: `Tak: pierwiastek z ${fmtInt(N_BIG / N)} to ${fmtInt(Math.sqrt(N_BIG / N))}, więc rozrzut spada tyle razy.` };
      return { truthText, verdict: d <= 0.06 ? 'blisko' : 'daleko', comment: 'Rozrzut korelacji z tasowań to ok. 1 / pierwiastek z (liczba sesji − 1): rośnie liczba sesji, maleje pierwiastkowo.' };
    },
    samples: { correct: Math.round(SPREAD_BIG * 100) / 100, wrong: Math.round(NAIVE * 1000) / 1000 },
  };
}

// ───────────────────────────── zadanie 4: ta sama myśl odwrócona (ile sesji?) ─────────────────────────────

/** Docelowy rozrzut korelacji z tasowań w zadaniu 4. */
export const Z4_TARGET = 0.1;
const SPREAD_NOW_SHOWN = Number(SPREAD_NOW.toFixed(2));
/** 1 / pierwiastek z (liczba sesji − 1) = docelowy rozrzut → liczba sesji = 1 / rozrzut² + 1. */
export const Z4_ANSWER = Number((1 / (Z4_TARGET * Z4_TARGET) + 1).toFixed(6));
const Z4_RATIO = Number((SPREAD_NOW_SHOWN / Z4_TARGET).toFixed(6));
/** „3 razy mniejszy rozrzut = 3 razy więcej sesji”. */
const Z4_LINEAR = N * Z4_RATIO;

const sessionsForSpread: NumericTask = {
  kind: 'liczbowe',
  id: '8.F1-z4',
  title: 'Ile sesji na węższy rozrzut?',
  prompt: `Przy ${fmtInt(N)} sesjach rozrzut korelacji z tasowań wynosi ok. ${fmtFixed(SPREAD_NOW_SHOWN, 2)}. **Ile sesji trzeba, żeby spadł do ok. ${fmtFixed(Z4_TARGET, 2)}?**`,
  answer: Z4_ANSWER,
  tolerance: 10,
  answerText: `ok. ${fmtInt(Math.round(Z4_ANSWER / 10) * 10)} sesji (dokładnie ${fmtInt(Z4_ANSWER)})`,
  mistakes: [{ value: Z4_LINEAR, tolerance: 5, message: 'Tak by było, gdyby rozrzut malał wprost z liczbą sesji. Maleje wolniej: jak 1 / pierwiastek z liczby sesji.' }],
  hints: [
    'Rozrzut maleje jak 1 / pierwiastek z liczby sesji (krok 5).',
    `Rozrzut ma spaść ${fmtInt(Z4_RATIO)} razy, a to wymaga ${fmtInt(Z4_RATIO)}² = ${fmtInt(Z4_RATIO * Z4_RATIO)} razy więcej danych.`,
    `1 / pierwiastek z (liczba sesji − 1) = ${fmtFixed(Z4_TARGET, 2)}, więc pierwiastek z (liczba sesji − 1) = ${fmtInt(1 / Z4_TARGET)}, liczba sesji − 1 = ${fmtInt(1 / (Z4_TARGET * Z4_TARGET))} i liczba sesji = ${fmtInt(Z4_ANSWER)}.`,
  ],
  solution: [
    `rozrzut korelacji z tasowań = 1 / pierwiastek z (liczba sesji − 1) = ${fmtFixed(Z4_TARGET, 2)}`,
    `liczba sesji = 1 / (${fmtFixed(Z4_TARGET, 2)} × ${fmtFixed(Z4_TARGET, 2)}) + 1 = 1 / ${fmtFixed(Z4_TARGET * Z4_TARGET, 2)} + 1 = ${fmtInt(Z4_ANSWER)}`,
    `Na skróty: ${fmtInt(N)} × ${fmtInt(Z4_RATIO * Z4_RATIO)} = ${fmtInt(N * Z4_RATIO * Z4_RATIO)}, też ok. ${fmtInt(Math.round(Z4_ANSWER / 10) * 10)}.`,
  ],
  explanation: `Żeby rozrzut spadł ${fmtInt(Z4_RATIO)} razy, liczba sesji musi wzrosnąć ok. ${fmtInt(Z4_RATIO * Z4_RATIO)} razy, nie ${fmtInt(Z4_RATIO)} razy. Dlatego słaba korelacja wymaga bardzo wielu sesji.`,
  samples: { correct: fmtInt(Z4_ANSWER), wrong: fmtInt(Z4_LINEAR) },
};

// ───────────────────────────── wybór: istnienie a siła ─────────────────────────────

export const Z5 = { r: 0.2, n: 400 } as const;
const z5p = pOfR(Z5.r, Z5.n);
const z5f = fisherOf(Z5.r, Z5.n);
const ratio = DATA.pValue / z5p;
const widthA = Number(FISH.hi.toFixed(2)) - Number(FISH.lo.toFixed(2));

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.F1-z5',
  title: 'Istnienie czy siła?',
  prompt: `Który wynik mocniej świadczy, że związek w ogóle istnieje? (A) r = ${fmtFixed(R, 2)} przy ${fmtInt(N)} sesjach, p = ${fmtP(DATA.pValue)}; (B) r = ${fmtFixed(Z5.r, 2)} przy ${fmtInt(Z5.n)} sesjach, p = ${fmtFixed(z5p, 5)}.`,
  options: [
    { id: 'b', text: 'B', correct: true, why: `Tak: przedział ${fmtPct(LEVEL)} dla B to ${fmtFixed(z5f.lo, 2)}…${fmtFixed(z5f.hi, 2)} — daleko od zera; w A sięga ${fmtFixed(FISH.lo, 2)}. Ale A może opisywać silniejszy związek.` },
    { id: 'a', text: 'A, bo r jest większe', correct: false, why: 'Kusi, bo r to siła. Ale pytamy o istnienie: przy kilkunastu sesjach nawet duże r ma szeroki przedział, który prawie dotyka zera.' },
    { id: 'oba', text: `oba tak samo, bo oba mają p < ${fmtNum(ALPHA)}`, correct: false, why: `Kusi, bo oba przekraczają próg. Ale p różnią się ok. ${fmtInt(Math.round(ratio / 100) * 100)} razy — próg to nie wszystko.` },
  ],
  hints: [
    'Pytanie dotyczy istnienia związku, nie jego siły.',
    'Porównaj przedziały obu korelacji: jak daleko od zera leżą ich dolne końce?',
    `Dolne końce: ${fmtFixed(FISH.lo, 2)} (A) i ${fmtFixed(z5f.lo, 2)} (B); przy tym A ma szerokość ${fmtFixed(FISH.hi, 2)} − ${fmtFixed(FISH.lo, 2)} = ${fmtFixed(widthA, 2)}.`,
  ],
  explanation: 'O istnieniu związku mówi to, jak daleko od zera leży przedział (i jak małe jest p); o sile — samo r. Duża próba daje pewność nawet przy słabym związku.',
  samples: { correct: ['b'], wrong: ['a'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [sessionsForSpread, choice];
export const TASK_ORDER = ['8.F1-z1', '8.F1-z2', '8.F1-z3', '8.F1-z4', '8.F1-z5'];
