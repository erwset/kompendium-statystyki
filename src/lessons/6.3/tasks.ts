/**
 * Lekcja 6.3 — zadania:
 *   1. predykcja: od ilu sesji średni czas sesji wygląda jak dzwon (scena z suwakiem liczebności),
 *   2. wybór: która średnia potrzebuje największej próby (awaria 1%),
 *   3. liczbowe: błąd średniej ze 100 klatek jednej sesji (poziom sesji + szum klatek),
 *   4. znajdź błąd: „z twierdzenia czasy sesji są normalne”.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { normalCdf } from '../../stats/prob';
import type { ChoiceTask, Demo, Env, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  CLIP,
  CRASH,
  CRASH_BIG_N,
  DUR,
  FRAME_ANCHOR,
  MEANS,
  N_BELL,
  N_RULE,
  N_VALUES,
  OTHER_N,
  T3,
  T4,
  Z,
  anchorAt,
  binomTails,
  roundTo,
  simulate,
  type Sim,
} from './model';
import { BAND_TEXT, L_SMALL, zZe, anchorPair, botTitle, crashTypical, judgeGuess, klatek, klatekGen, p1, popMarks, scene, sesjach, sesji, sesjiGen, tailPair, val } from './scene';

// ───────────────────────────── 1. predykcja ─────────────────────────────

interface Z1State {
  sim: Sim;
}

const Z1_VALUES = N_VALUES.filter((n) => n <= 400);

const z1Demo: Demo<Z1State> = {
  params: [{ id: 'n', label: 'Liczebność próby (ustaw swoją liczbę)', kind: 'slider', default: N_RULE, values: [...Z1_VALUES], scale: 'log', format: (v) => sesji(v) }],
  init(env: Env) {
    const v = Number(env.params.n);
    return { sim: simulate(env.seed, 'sesja', Z1_VALUES.includes(v) ? v : N_RULE) };
  },
  view: (s) =>
    scene(L_SMALL, {
      top: { pop: 'sesja', marks: popMarks('sesja') },
      bot: { sim: s.sim, bell: 1, tails: 1, title: botTitle('sesja', s.sim.n), truthText: `prawdziwa średnia: ${val('sesja', DUR.mean)}` },
      caption: `${fmtInt(MEANS)} średnich z prób po ${sesjiGen(s.sim.n)}. Przesuń suwak na swoją liczbę i odczytaj ogony.`,
    }),
};

const task1: PredictTask = {
  kind: 'predykcja',
  id: '6.3-z1',
  title: 'Od ilu sesji dzwon',
  prompt: `Średni czas sesji liczymy z prób po n sesji. Histogram średnich „wygląda jak dzwon”, gdy w obu ogonach (poza prawdą ± ${fmtFixed(Z, 2)} błędu standardowego) leży ${BAND_TEXT} średnich.\n\n**Przy jakiej liczebności średni czas sesji zaczyna wyglądać jak dzwon?**`,
  input: { type: 'number', min: 2, max: 2000, step: 1, unit: 'sesji', format: (v) => sesji(v) },
  hints: [
    'Patrz na ogony, nie na środek histogramu. Który ogon dorasta do dolnej granicy kryterium najwolniej?',
    `Przy ${sesjach(100)} lewy ogon ma ok. ${fmtFixed(anchorAt(100).left, 1)}% — jeszcze za mało.`,
    `Tabela ogonów (z prawej / z lewej): ${sesji(N_RULE)} — ${anchorPair(N_RULE)}; ${sesji(100)} — ${anchorPair(100)}; ${sesji(N_BELL)} — ${anchorPair(N_BELL)}; ${sesji(400)} — ${anchorPair(400)}. Oba ogony mieszczą się ${BAND_TEXT} od ${sesjiGen(N_BELL)}.`,
  ],
  explanation: `Ok. ${sesji(N_BELL)}. Prawy ogon chudnie, lewy rośnie, ale lewy dochodzi do dolnej granicy kryterium dopiero przy ok. ${sesjach(N_BELL)}. Reguła „od ${fmtInt(N_RULE)}” działa dla danych bez długiego ogona.`,
  demo: z1Demo,
  reveal(answer, state) {
    const s = state as Z1State;
    const { verdict, comment } = judgeGuess(Number(answer));
    return { truthText: `ok. ${sesji(N_BELL)}`, verdict, comment: `${comment} Scena: przy ${sesjach(s.sim.n)} w tym losowaniu ${tailPair(s.sim)} — przesuń suwak na swoją liczbę.` };
  },
  samples: { correct: N_BELL, wrong: N_RULE },
};

// ───────────────────────────── 2. wybór ─────────────────────────────

const CLIP_T = binomTails(CLIP, OTHER_N.przyciecie);
const CRASH_T = binomTails(CRASH, OTHER_N.awaria);
const CRASH_BIG = binomTails(CRASH, CRASH_BIG_N);
const pair = (t: { right: number; left: number }): string => `${p1(t.right)} / ${p1(t.left)}`;

const task2: ChoiceTask = {
  kind: 'wybor',
  id: '6.3-z2',
  title: 'Która średnia najwolniej?',
  prompt: '**Która z czterech średnich potrzebuje największej próby, żeby jej rozkład z prób był dzwonem?**',
  options: [
    {
      id: 'klatka',
      text: 'średni czas klatki sesji w Arenie (trzy grupy sprzętu, nierówny kształt)',
      correct: false,
      why: `Kusi, bo dane to trzy grupy sprzętu i ich kształt wyraźnie nie jest dzwonem. Ale grupy leżą blisko siebie i nie mają długiego ogona: średnie z kilku sesji szybko się wygładzają. Przy ${sesjach(FRAME_ANCHOR.n)} ogony to już ok. ${fmtFixed(FRAME_ANCHOR.right, 1)}% / ${fmtFixed(FRAME_ANCHOR.left, 1)}%.`,
    },
    {
      id: 'przyciecie',
      text: `odsetek sesji z przycięciem (szansa ${fmtPct(CLIP)})`,
      correct: false,
      why: `Kusi, bo kolumna 0/1 ma tylko dwie wartości. Ale przy szansie ${fmtPct(CLIP)} jedynek jest dużo i rozkład jest tylko lekko jednostronny: przy ${sesjach(OTHER_N.przyciecie)} ogony wynoszą ${pair(CLIP_T)} — schodkowo, ale blisko dzwonu.`,
    },
    {
      id: 'sesja',
      text: 'średni czas sesji (długi ogon)',
      correct: false,
      why: `Kusi, bo długi ogon jest na oko „najbardziej krzywy”. Ale ten ogon jest ciągły i dość gęsty: przy ${sesjach(N_BELL)} ogony to już ${anchorPair(N_BELL)}. Zastanów się, czy wśród opcji nie ma kolumny jeszcze bardziej jednostronnej.`,
    },
    {
      id: 'awaria',
      text: `odsetek sesji z awarią (szansa ${fmtPct(CRASH)})`,
      correct: true,
      why: `Tak. Kolumna 0/1 z ${fmtPct(CRASH)} jedynek jest skrajnie jednostronna: przy ${sesjach(OTHER_N.awaria)} próba ma zwykle ${crashTypical(OTHER_N.awaria)}, a ogony to ${pair(CRASH_T)}. Nawet przy ${sesjach(CRASH_BIG_N)} wychodzi ${pair(CRASH_BIG)}.`,
    },
  ],
  hints: [
    'Najwolniej do dzwonu dochodzą dane najbardziej jednostronne — te, w których prawie wszystko leży przy jednej ścianie, a rzadko coś daleko od niej.',
    `Kolumna tak/nie z szansą p: przy p blisko ${fmtPct(0.5)} jest symetryczna, przy p blisko zera — prawie same zera i rzadka jedynka.`,
    `Ogony (z prawej / z lewej): klatka przy ${sesjach(FRAME_ANCHOR.n)} — ${fmtFixed(FRAME_ANCHOR.right, 1)}% / ${fmtFixed(FRAME_ANCHOR.left, 1)}%; przycięcie przy ${sesjach(OTHER_N.przyciecie)} — ${pair(CLIP_T)}; czas sesji przy ${sesjach(N_BELL)} — ${anchorPair(N_BELL)}; awaria przy ${sesjach(OTHER_N.awaria)} — ${pair(CRASH_T)}, przy ${sesjach(CRASH_BIG_N)} — ${pair(CRASH_BIG)}. Najwięcej sesji potrzebuje awaria.`,
  ],
  explanation: `Odsetek awarii przy szansie ${fmtPct(CRASH)}. Im dłuższy albo bardziej jednostronny ogon danych, tym większej próby trzeba — a rzadkie zdarzenie to najbardziej jednostronna kolumna z czterech. Przy ${sesjach(OTHER_N.awaria)} ogony ${pair(CRASH_T)}, a nawet przy ${sesjach(CRASH_BIG_N)} lewy ogon ma dopiero ${p1(CRASH_BIG.left)}.`,
  samples: { correct: ['awaria'], wrong: ['sesja'] },
};

// ───────────────────────────── 3. liczbowe ─────────────────────────────

const LV = roundTo(T3.level * T3.level, 2);
const FV = (T3.frame * T3.frame) / T3.k;
const SUM = roundTo(LV + FV, 2);
const ANSWER = Math.sqrt(SUM);
const ALL_SD = roundTo(Math.sqrt(LV + T3.frame * T3.frame), 2);
const ROOT_K = Math.sqrt(T3.k);

const task3: NumericTask = {
  kind: 'liczbowe',
  id: '6.3-z3',
  title: `${klatek(T3.k)} jednej sesji`,
  prompt: `Poziom czasu klatki różni się między sesjami Areny z odchyleniem ${fmtFixed(T3.level, 1)} ms. Wokół poziomu swojej sesji pojedyncze klatki wahają się z odchyleniem ${fmtInt(T3.frame)} ms. Bierzemy ${fmtInt(T3.k)} klatek z jednej losowej sesji i liczymy ich średnią.\n\n**Jaki jest typowy błąd tej średniej jako oszacowania średniego czasu klatki całej Areny (w ms)?**`,
  hints: [
    `Z czego składa się średnia ${zZe(T3.k)} ${fmtInt(T3.k)} klatek jednej sesji? Co w niej się uśrednia, a co nie?`,
    `Poziom sesji wchodzi do średniej raz, z pełną wariancją ${fmtFixed(T3.level, 1)}². Szum klatek uśrednia się przez ${fmtInt(T3.k)}: jego wariancja to ${fmtInt(T3.frame)}² / ${fmtInt(T3.k)}. Wariancje niezależnych części się dodają.`,
    `Wariancja poziomu: ${fmtFixed(T3.level, 1)} × ${fmtFixed(T3.level, 1)} = ${fmtFixed(LV, 2)}. Wariancja uśrednionego szumu: ${fmtInt(T3.frame * T3.frame)} / ${fmtInt(T3.k)} = ${fmtFixed(FV, 2)}. Suma: ${fmtFixed(LV, 2)} + ${fmtFixed(FV, 2)} = ${fmtFixed(SUM, 2)}. Błąd = pierwiastek z ${fmtFixed(SUM, 2)} = ${fmtFixed(ANSWER, 2)} ms.`,
  ],
  answer: ANSWER,
  tolerance: 0.05,
  answerText: `${fmtFixed(ANSWER, 2)} ms`,
  unit: 'ms',
  mistakes: [
    { value: ALL_SD / ROOT_K, tolerance: 0.01, message: 'To wzór „odchylenie pojedynczej klatki / pierwiastek z liczby klatek”, jakby każda klatka była osobną, niezależną sesją. Klatki jednej sesji dzielą jej poziom.' },
    { value: T3.level / ROOT_K, tolerance: 0.004, message: 'Poziom sesji podzielony przez pierwiastek z liczby klatek. Ale sesja jest jedna: jej poziom wchodzi do średniej raz i nie uśrednia się.' },
    { value: T3.frame / ROOT_K, tolerance: 0.004, message: 'To tylko uśredniony szum klatek. Brakuje różnicy poziomów między sesjami, która przy jednej sesji zostaje w całości.' },
    { value: SUM, tolerance: 0.1, message: 'To wariancja (ms²). Błąd to pierwiastek z niej.' },
    { value: ALL_SD, tolerance: 0.02, message: `To odchylenie pojedynczej klatki z dowolnej sesji. Średnia ${zZe(T3.k)} ${klatekGen(T3.k)} uśrednia przynajmniej szum klatek.` },
  ],
  solution: [
    `Średnia ${zZe(T3.k)} ${klatekGen(T3.k)} jednej sesji = poziom tej sesji + średnia szumu jej klatek.`,
    `Wariancja poziomu sesji = ${fmtFixed(T3.level, 1)} × ${fmtFixed(T3.level, 1)} = ${fmtFixed(LV, 2)} ms²; wchodzi raz.`,
    `Wariancja średniej szumu = ${fmtInt(T3.frame * T3.frame)} / ${fmtInt(T3.k)} = ${fmtFixed(FV, 2)} ms².`,
    `Razem ${fmtFixed(LV, 2)} + ${fmtFixed(FV, 2)} = ${fmtFixed(SUM, 2)} ms²; błąd = pierwiastek z ${fmtFixed(SUM, 2)} = ${fmtFixed(ANSWER, 2)} ms.`,
  ],
  explanation: `${fmtFixed(ANSWER, 2)} ms — prawie tyle, co rozrzut poziomu sesji. ${klatek(T3.k)} jednej sesji to jedna obserwacja poziomu sesji, a nie ${fmtInt(T3.k)} niezależnych obserwacji. Wzór „odchylenie / pierwiastek z n” z odchyleniem klatki ${fmtFixed(ALL_SD, 2)} ms dałby ${fmtFixed(ALL_SD, 2)} / ${fmtInt(ROOT_K)} = ${fmtFixed(ALL_SD / ROOT_K, 2)} ms — błąd zaniżony ok. ${fmtInt(ANSWER / (ALL_SD / ROOT_K))} razy.`,
  samples: { correct: fmtFixed(ANSWER, 2), wrong: fmtFixed(ALL_SD / ROOT_K, 2) },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const T4_SE = T4.sd / Math.sqrt(T4.n);
const BELOW = DUR.cdf(T4.mean + T4.sd);
/** Część dzwonu w ± jednym odchyleniu (68%). */
const ONE_SD = normalCdf(1) - normalCdf(-1);

const task4: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '6.3-z4',
  title: 'Raport o czasach sesji',
  context: `Analityk ma ${sesji(T4.n)}: średnia ${fmtInt(T4.mean)} min, odchylenie ${fmtInt(T4.sd)} min. Czasy sesji mają długi ogon w prawo.`,
  prompt: '**Które fragmenty wniosku są błędne?**',
  segments: [
    { id: 's1', text: 'Z centralnego twierdzenia granicznego czasy sesji mają rozkład normalny,', isError: true, why: 'Twierdzenie mówi o rozkładzie średniej z wielu prób, a nie o pojedynczych sesjach. Dane z długim ogonem zostają danymi z długim ogonem, ile by ich nie było.' },
    { id: 's2', text: `więc ${fmtPct(ONE_SD)} sesji trwa od ${fmtInt(T4.mean - T4.sd)} do ${fmtInt(T4.mean + T4.sd)} min.`, isError: true, why: `Ujemnych czasów sesji nie ma, a reguła ${fmtPct(ONE_SD)} dotyczy dzwonu. Naprawdę poniżej ${fmtInt(T4.mean + T4.sd)} min kończy się ok. ${fmtPct(BELOW)} sesji.` },
    { id: 's3', text: `Średnia z ${sesjiGen(T4.n)} ma błąd standardowy ${fmtInt(T4.sd)} / pierwiastek z ${fmtInt(T4.n)} = ${fmtFixed(T4_SE, 2)} min,`, isError: false, why: 'Dobrze: błąd standardowy średniej to odchylenie / pierwiastek z liczebności, bez względu na kształt danych.' },
    { id: 's4', text: 'a przy tej liczebności rozkład średniej jest bardzo bliski dzwonu.', isError: false, why: `Dobrze: dla czasu sesji dzwon średnich pasuje od ok. ${sesjiGen(N_BELL)}, a tu jest ich ${fmtInt(T4.n)}.` },
  ],
  hints: [
    'Oddziel zdania o pojedynczych sesjach od zdań o średniej.',
    'Twierdzenie dotyczy średnich. Sprawdź, czy któryś fragment przenosi je na same dane — i co z tego wynika.',
    `Pierwsze dwa fragmenty mówią o pojedynczych sesjach (rozkład normalny, ${fmtPct(ONE_SD)} w ${fmtInt(T4.mean)} ± ${fmtInt(T4.sd)}) — oba błędne: dane mają długi ogon, a ${fmtInt(T4.mean)} − ${fmtInt(T4.sd)} = ${fmtInt(T4.mean - T4.sd)} min to czas ujemny. Ostatnie dwa mówią o średniej: ${fmtInt(T4.sd)} / pierwiastek z ${fmtInt(T4.n)} = ${fmtFixed(T4_SE, 2)} min i dzwon przy ${sesjach(T4.n)} — oba dobre.`,
  ],
  correctReasoning: `Czasy sesji mają długi ogon, także przy ${sesjach(T4.n)}; progi dla pojedynczych sesji licz z percentyli (poniżej ${fmtInt(T4.mean + T4.sd)} min kończy się ok. ${fmtPct(BELOW)} sesji). Średnia z ${sesjiGen(T4.n)} ma błąd standardowy ${fmtFixed(T4_SE, 2)} min, a jej rozkład z prób jest bardzo bliski dzwonu, więc przedział wokół średniej można liczyć z dzwonu.`,
  explanation: 'Błędne są dwa pierwsze fragmenty: przenoszą twierdzenie ze średnich na pojedyncze sesje. Dwa ostatnie są dobre.',
  samples: { correct: ['s1', 's2'], wrong: ['s3'] },
};

export const tasks: Task[] = [task1, task2, task3, task4];
