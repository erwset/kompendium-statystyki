/**
 * LEKCJA 6.3 „Skąd ten dzwon — i kiedy go nie ma?” — centralne twierdzenie graniczne.
 *
 * Układ plików lekcji:
 *   model.ts   — populacje, symulacja średnich, ogony, kotwice policzone offline,
 *   scene.ts   — dwa piętra: populacja u góry, histogram średnich z dzwonem i ogonami na dole,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasło „centralne twierdzenie graniczne”.
 *
 * Stan = faza + surowe wyniki symulacji (tablice średnich): pary sesji, próby po 30 (z odchyleniami w próbach),
 * liczebność z suwaka, 100 / 200 / 400 sesji, populacja z przełącznika w kroku 6, Pareto i klatki jednej sesji.
 */
import { phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANCHOR_REPS,
  ANCHORS,
  COVER200,
  stepNo,
  BAND,
  BELL_TAIL,
  CRASH_BIG_N,
  CUT_PCT,
  DEFAULT_SEED_6_3,
  DUR_MEAN,
  DUR_SD,
  FRAME,
  FRAME_ALL_SD,
  FRAME_SD,
  FRAMES,
  FRAMES_BIG,
  K_SE,
  LONG_MIN,
  LONG_SHARE,
  MEANS,
  MEDIAN,
  N_BELL,
  N_CLOSER,
  N_PAIR,
  N_RULE,
  N_VALUES,
  OTHER_N,
  OTHER_POPS,
  P99,
  PARETO,
  PARETO_MEAN,
  PARETO_N,
  PARETO_N_BIG,
  PARETO_WIDE_MEANS,
  STEP_ORDER,
  Z,
  anchorAt,
  bellOk,
  coverage,
  meanStats,
  roundTo,
  shownShare,
  simulate,
  tailsOf,
  truthOf,
  type PopId,
  type Sim,
  type StepId,
} from './model';
import { L_STEPS, POP_NAME, crashTypical, zZe, botAxis, botTitle, f2, tailFormula, tailPair, anchorPair, BAND_TEXT, judgeGuess, klatekGen, p1, popMarks, scene, sesjach, sesji, sesjiGen, srednich, val, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;
export type OtherPop = 'klatka' | 'przyciecie' | 'awaria';

export interface State {
  phase: Phase;
  pair: Sim;
  rule: Sim;
  /** Krok 4: liczebność z suwaka. */
  slide: Sim | null;
  /** Krok 5: 100, 200, 400 sesji. */
  closer: Sim[] | null;
  /** Krok 6: populacja z przełącznika (i awaria przy 1 000 sesjach). */
  other: Sim | null;
  otherBig: Sim | null;
  pareto: Sim | null;
  paretoBig: Sim | null;
  one: Sim | null;
}

export const PREDICT_ID = '6.3-p-od-ilu';

function setup(env: Env): State {
  return { phase: 'pytanie', pair: simulate(env.seed, 'sesja', N_PAIR), rule: simulate(env.seed, 'sesja', N_RULE), slide: null, closer: null, other: null, otherBig: null, pareto: null, paretoBig: null, one: null };
}

const sliderN = (env: Env): number => {
  const v = Number(env.params.n);
  return N_VALUES.includes(v) ? v : N_RULE;
};
export const otherPop = (env: Env): OtherPop => (OTHER_POPS.includes(env.params.pop as PopId) ? (env.params.pop as OtherPop) : 'klatka');

// ───────────────────────────── liczby pokazywane ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
/** Prawda pokazana z dwoma miejscami. */
export const MEAN_SHOWN = roundTo(DUR_MEAN, 2);
export const SD_SHOWN = roundTo(DUR_SD, 2);
/** Pierwiastek z n: całkowity albo z trzema miejscami. */
export const rootShown = (n: number): number => (Number.isInteger(Math.sqrt(n)) ? Math.sqrt(n) : roundTo(Math.sqrt(n), 3));
const rootText = (n: number): string => (Number.isInteger(Math.sqrt(n)) ? fmtInt(Math.sqrt(n)) : fmtFixed(Math.sqrt(n), 3));
/** Błąd standardowy czasu sesji z pokazanych liczb (dwa miejsca). */
export const seShown = (n: number): number => roundTo(SD_SHOWN / rootShown(n), 2);
export const hiShown = (n: number): number => roundTo(MEAN_SHOWN + Z * seShown(n), 2);
export const loShown = (n: number): number => roundTo(MEAN_SHOWN - Z * seShown(n), 2);

function seFormula(n: number): LiveFormula {
  return {
    result: term(`błąd standardowy przy ${sesjach(n)} (min)`, seShown(n), f2(seShown(n)), 'dzwon'),
    expr: [term('odchylenie czasu sesji', SD_SHOWN, f2(SD_SHOWN)), '/', term('pierwiastek z liczby sesji', rootShown(n), rootText(n))],
  };
}

function boundFormula(n: number, side: 'hi' | 'lo'): LiveFormula {
  const v = side === 'hi' ? hiShown(n) : loShown(n);
  return {
    result: term(side === 'hi' ? 'prawa granica ogona (min)' : 'lewa granica ogona (min)', v, f2(v), side === 'hi' ? 'ogon-prawy' : 'ogon-lewy'),
    expr: [term('prawdziwa średnia', MEAN_SHOWN, f2(MEAN_SHOWN), 'prawda'), side === 'hi' ? '+' : '−', term('mnożnik', Z, f2(Z)), '×', term('błąd standardowy', seShown(n), f2(seShown(n)), 'dzwon')],
  };
}


/** Co nie pasuje w ogonach (albo że oba się mieszczą). */
export function bandVerdict(sim: Sim): string {
  const t = tailsOf(sim);
  if (bellOk(t)) return `Oba ogony mieszczą się w przedziale ${BAND_TEXT}: przy ${sesjach(sim.n)} histogram przechodzi sprawdzian dzwonu.`;
  const bad: string[] = [];
  const r = shownShare(t.right, t.count);
  const l = shownShare(t.left, t.count);
  if (r > BAND[1]) bad.push('prawy ogon jest za gruby');
  if (r < BAND[0]) bad.push('prawy ogon jest za chudy');
  if (l > BAND[1]) bad.push('lewy ogon jest za gruby');
  if (l < BAND[0]) bad.push('lewy ogon jest za chudy');
  return `Sprawdzian dzwonu (oba ogony ${BAND_TEXT}) nie wychodzi: ${bad.join(', a ')}.`;
}

/** Szerokość środkowej połowy średnich (od 25. do 75. percentyla), pokazana z dwoma miejscami. */
export const iqrShown = (sim: Sim): number => roundTo(meanStats(sim).q75 - meanStats(sim).q25, 2);

/** „na 100” w zdaniach o częstości. */
const PER = 100;
// ───────────────────────────── obraz ─────────────────────────────

const TOP_SESJA = { pop: 'sesja' as PopId, marks: popMarks('sesja') };
const truthText = (pop: PopId): string => `prawdziwa średnia: ${val(pop, truthOf(pop, 1).mean)}`;

/** Tabela kotwic (krok 5): liczebność → ogony z ANCHOR_REPS prób; wiersz najbliższy przewidywaniu pogrubiony. */
export const TABLE_N: readonly number[] = [30, 100, 150, 200, 400, 1000];
export function anchorTable(guess: number | null): OverlaySpec {
  const near = guess === null ? null : ANCHORS.reduce((a, b) => (Math.abs(Math.log(b.n / guess)) < Math.abs(Math.log(a.n / guess)) ? b : a));
  const ns = [...new Set([...TABLE_N, ...(near ? [near.n] : [])])].sort((a, b) => a - b);
  return {
    kind: 'table',
    id: 'kotwice',
    placement: 'corner',
    title: `Ogony średnich (${fmtInt(ANCHOR_REPS)} prób)`,
    columns: ['z prawej', 'z lewej'],
    rows: ns.map((n) => {
      const a = anchorAt(n);
      const strong = near?.n === n;
      return { header: `${fmtInt(n)}${strong ? ' (Twoja liczba)' : ''}`, cells: [{ text: `${fmtFixed(a.right, 2)}%`, strong }, { text: `${fmtFixed(a.left, 2)}%`, strong }] };
    }),
  };
}

function caption(s: State, env: Env): string {
  switch (s.phase) {
    case 'pytanie':
    case 'dane':
      return `U góry: czas sesji (niebieskie słupki — jaka część sesji wpada w każdy koszyk po ${fmtInt(5)} min, ostatni zbiera wszystkie od ${fmtInt(120)} min).`;
    case 'pary':
      return `Na dole: ${srednich(MEANS)} z par sesji (pomarańczowe słupki). Cienka linia to dzwon, przerywana — prawdziwa średnia.`;
    case 'ogony':
    case 'trzydziesci':
    case 'blizej':
    case 'odpowiedz':
      return `Szare pola po bokach to ogony: poza prawdziwą średnią ± ${f2(Z)} błędu standardowego. Nad nimi odsetek średnich, które tam wpadły.`;
    case 'inne':
      return `U góry: ${POP_NAME[otherPop(env)]}. Na dole: ${srednich(MEANS)} z prób po ${sesjiGen(OTHER_N[otherPop(env)])}.`;
    case 'pareto':
      return `Oś dolna kończy się na ${fmtInt(CUT_PCT)}. percentylu średnich; to, co dalej, podaje podpis przy prawym końcu.`;
    case 'zalezne':
      return `U góry: pojedyncze klatki wszystkich sesji Areny. Na dole: średnie ${zZe(FRAMES)} ${klatekGen(FRAMES)} jednej sesji; cienka linia to dzwon ze wzoru.`;
  }
}

function sceneOf(s: State, env: Env, guess: number | null): SceneSpec {
  const bot = (sim: Sim, bell = 1, tails = 1): Look['bot'] => ({ sim, bell, tails, title: botTitle(sim.pop, sim.n), truthText: truthText(sim.pop) });
  const cap = caption(s, env);
  switch (s.phase) {
    case 'pytanie':
      return scene(L_STEPS, { top: { pop: 'sesja', marks: [] }, bot: null, caption: cap });
    case 'dane':
      return scene(L_STEPS, { top: TOP_SESJA, bot: null, caption: cap });
    case 'pary':
      return scene(L_STEPS, { top: TOP_SESJA, bot: bot(s.pair, 1, 0), caption: cap });
    case 'ogony':
      return scene(L_STEPS, { top: TOP_SESJA, bot: bot(s.pair), caption: cap });
    case 'trzydziesci':
      return scene(L_STEPS, { top: TOP_SESJA, bot: bot(s.slide!), caption: cap });
    case 'blizej':
      return scene(L_STEPS, { top: TOP_SESJA, bot: bot(s.closer![2]), table: anchorTable(guess), caption: cap });
    case 'inne':
      return scene(L_STEPS, { top: { pop: s.other!.pop, marks: popMarks(s.other!.pop) }, bot: bot(s.other!), caption: cap });
    case 'pareto':
      return scene(L_STEPS, { top: { pop: 'pareto', marks: popMarks('pareto') }, bot: bot(s.pareto!), caption: cap });
    case 'zalezne':
      return scene(L_STEPS, { top: { pop: 'jedna', marks: popMarks('jedna') }, bot: bot(s.one!), caption: cap });
    case 'odpowiedz':
      return scene(L_STEPS, { top: TOP_SESJA, bot: bot(s.rule), caption: cap });
  }
}

const guessOf = (env: Env): number | null => {
  const g = Number(env.answers[PREDICT_ID]);
  return Number.isFinite(g) && g > 0 ? g : null;
};

const memo = new WeakMap<State, Map<string, SceneSpec>>();
function view(s: State, env: Env): SceneSpec {
  const g = s.phase === 'blizej' ? guessOf(env) : null;
  const key = `${g}|${s.phase === 'inne' ? otherPop(env) : ''}`;
  let m = memo.get(s);
  if (!m) memo.set(s, (m = new Map()));
  let hit = m.get(key);
  if (!hit) m.set(key, (hit = sceneOf(s, env, g)));
  return hit;
}

/** Krok 2: średnie z par dochodzą coraz szybciej; dzwon pojawia się na końcu. */
function growFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const count = Math.max(1, Math.round(MEANS * t * t));
  return scene(L_STEPS, { top: TOP_SESJA, bot: { sim: next.pair, count, bell: phase(t, 0.8, 1), tails: 0, title: botTitle('sesja', N_PAIR), truthText: truthText('sesja') }, caption: caption(next, env) });
}

/** Krok 5: kolejno 100, 200 i 400 sesji. */
function closerFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const sim = next.closer![Math.min(2, Math.floor(t * 3))];
  return scene(L_STEPS, { top: TOP_SESJA, bot: { sim, bell: 1, tails: 1, title: botTitle('sesja', sim.n), truthText: truthText('sesja') }, table: anchorTable(guessOf(env)), caption: caption(next, env) });
}

// ───────────────────────────── predykcja ─────────────────────────────

const predict: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ID,
  title: 'od ilu sesji dzwon',
  prompt: `Umówmy się: histogram średnich „wygląda jak dzwon”, gdy w każdym z dwóch ogonów (poza prawdziwą średnią ± ${f2(Z)} błędu standardowego) leży ${BAND_TEXT} średnich — w idealnym dzwonie po ${p1(BELL_TAIL)}.\n\n**Od ilu sesji w próbie średni czas sesji przejdzie ten sprawdzian?**`,
  input: { type: 'number', min: 2, max: 2000, step: 1, unit: 'sesji', format: (v) => sesji(v) },
  hints: [
    'Patrz na ogony, nie na środek. Dane mają długi ogon w prawo i twardą ścianę przy zerze.',
    `Przy dwóch sesjach prawy ogon jest wyraźnie za gruby, a lewy pusty. Lewy ogon musi dorosnąć aż do ${p1(BAND[0])}.`,
    `Ogony w kotwicach ${zZe(ANCHOR_REPS)} ${fmtInt(ANCHOR_REPS)} prób: ${sesji(N_RULE)} — ${anchorPair(N_RULE)}; ${sesji(100)} — ${anchorPair(100)}; ${sesji(N_BELL)} — ${anchorPair(N_BELL)}; ${sesji(400)} — ${anchorPair(400)}. Pierwsza liczebność z oboma ogonami ${BAND_TEXT} to ${fmtInt(N_BELL)}.`,
  ],
  explanation: `Dla czasu sesji z takim ogonem dzwon pasuje od ok. ${sesjiGen(N_BELL)}. Reguła „od ${fmtInt(N_RULE)}” jest za optymistyczna, bo dane mają długi ogon.`,
  revealAt: 'blizej',
  reveal(answer, state) {
    const s = state as State;
    const a = Number(answer);
    const { verdict, comment } = judgeGuess(a);
    const live = s.closer ? ` W tym losowaniu (${srednich(MEANS)}): przy ${sesjach(N_CLOSER[1])} ${tailPair(s.closer[1])}.` : '';
    return { truthText: `ok. ${sesji(N_BELL)}`, verdict, comment: `${comment}${live}` };
  },
  samples: { correct: N_BELL, wrong: N_RULE },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'dane',
    title: 'Dane z długim ogonem',
    what: `U góry rozkład czasu sesji: mediana ${fmtInt(MEDIAN)} min, średnia ${val('sesja', DUR_MEAN)}, [[odchylenie standardowe|odchylenie]] ${val('sesja', DUR_SD)}. To [[długi ogon]] (long tail) w prawo: ${p1(LONG_SHARE)} sesji trwa ponad ${fmtInt(LONG_MIN)} min, co setna — ponad ${fmtInt(P99)} min. Dzwon o tej średniej i tym odchyleniu sięgałby głęboko poniżej zera: średnia − odchylenie = ${f2(MEAN_SHOWN)} − ${f2(SD_SHOWN)} = ${f2(MEAN_SHOWN - SD_SHOWN)} min, a ujemnych czasów nie ma.`,
    why: `Dzwon wokół pojedynczych sesji jest tu absurdalny. Pytanie lekcji dotyczy jednak czegoś innego: kształtu histogramu średnich z wielu prób. Zbudujemy go jak w lekcji 6.1 — wiele prób, z każdej jedna średnia — i sprawdzimy, jak bardzo dziedziczy ogon danych.`,
    formulas: () => [{ result: term('średnia − odchylenie (min)', MEAN_SHOWN - SD_SHOWN, f2(MEAN_SHOWN - SD_SHOWN)), expr: [term('średnia czasu sesji', MEAN_SHOWN, f2(MEAN_SHOWN), 'populacja'), '−', term('odchylenie czasu sesji', SD_SHOWN, f2(SD_SHOWN), 'populacja')] }],
    apply: (s) => ({ ...s, phase: 'dane' }),
  },
  {
    id: 'pary',
    title: 'Średnie z par',
    what: (s) => {
      const m = meanStats(s.pair).median;
      return `Losujemy ${fmtInt(MEANS)} prób po ${sesji(N_PAIR)} i z każdej liczymy średnią — to [[rozkład z prób]] (sampling distribution) z lekcji 6.1. Cienka linia to dzwon, czyli rozkład normalny (normal distribution, lekcja 3.9): symetryczny, ${fmtPct(1 - 2 * BELL_TAIL)} wyników w ± ${f2(Z)} odchylenia od środka. Środek dzwonu stoi w prawdziwej średniej ${val('sesja', DUR_MEAN)}, szerokość to [[błąd standardowy]] z lekcji 6.2: odchylenie / pierwiastek z liczby sesji = ${f2(SD_SHOWN)} / ${rootText(N_PAIR)} = ${f2(seShown(N_PAIR))} min. Histogram nie przypomina dzwonu: ma ogon w prawo, a połowa średnich leży poniżej ${val('sesja', m)}, czyli pod prawdziwą średnią.`;
    },
    why: `Przy małej próbie rozkład z prób dziedziczy krzywiznę danych: jedna długa sesja ciągnie średnią daleko w prawo, a w lewo nie ma miejsca — czas nie spada poniżej zera. Na oko widać, że coś nie pasuje. Następny krok zamienia to „na oko” w liczbę.`,
    formulas: () => [seFormula(N_PAIR)],
    apply: (s) => ({ ...s, phase: 'pary' }),
    animate: { duration: 5, lead: `Losujemy kolejne pary sesji; średnia każdej pary ląduje na dolnej osi.`, frame: growFrame },
  },
  {
    id: 'ogony',
    title: 'Sprawdzian w ogonach',
    predict,
    what: (s) => {
      const t = tailsOf(s.pair);
      const left = loShown(N_PAIR) < 0 ? `Lewa granica wypada poniżej zera, więc lewy ogon jest pusty: ${srednich(t.left)}.` : `Poniżej lewej granicy: ${srednich(t.left)}.`;
      return `Sprawdzian dzwonu: w dzwonie ${p1(BELL_TAIL)} wyników leży powyżej środka + ${f2(Z)} × szerokość i tyle samo poniżej środka − ${f2(Z)} × szerokość. Granice: ${f2(MEAN_SHOWN)} + ${f2(Z)} × ${f2(seShown(N_PAIR))} = ${f2(hiShown(N_PAIR))} min i ${f2(MEAN_SHOWN)} − ${f2(Z)} × ${f2(seShown(N_PAIR))} = ${f2(loShown(N_PAIR))} min. Szare pola to ogony. Powyżej prawej granicy ${verbFor(t.right, 'leży', 'leżą', 'leży')} ${srednich(t.right)} z ${fmtInt(t.count)}, czyli ${p1(t.right / t.count)}. ${left}`;
    },
    why: (s) => {
      const t = tailsOf(s.pair);
      return `Ogony to miejsce, w którym żyją przedziały „± ${fmtInt(K_SE)} błędy standardowe”: gdy w prawym ogonie leży ${p1(t.right / t.count)} średnich zamiast ${p1(BELL_TAIL)}, przedział chybia częściej, niż obiecuje, i nierówno po obu stronach — z której strony częściej, pokaże krok ${stepNo('odpowiedz')}. Środek histogramu bywa podobny do dzwonu, kiedy ogony wciąż nie pasują. Od teraz sprawdzamy więc ogony — przy coraz większych próbach.`;
    },
    formulas: (s) => [boundFormula(N_PAIR, 'hi'), tailFormula(s.pair, 'right'), boundFormula(N_PAIR, 'lo'), tailFormula(s.pair, 'left')],
    apply: (s) => ({ ...s, phase: 'ogony' }),
  },
  {
    id: 'trzydziesci',
    title: `${sesji(N_RULE)}`,
    controls: ['n'],
    what: (s) => {
      const sim = s.slide!;
      const t = tailsOf(sim);
      return `Próby po ${sesjiGen(sim.n)}; suwak zmienia liczebność od ${fmtInt(N_VALUES[0])} do ${fmtInt(N_VALUES[N_VALUES.length - 1])}. Szerokość dzwonu: błąd standardowy = ${f2(SD_SHOWN)} / ${rootText(sim.n)} = ${f2(seShown(sim.n))} min. Odczyt ogonów w tym losowaniu: z prawej ${srednich(t.right)} (${p1(t.right / t.count)}), z lewej ${srednich(t.left)} (${p1(t.left / t.count)}). ${bandVerdict(sim)}`;
    },
    why: `„Od ${fmtInt(N_RULE)} obserwacji jest dzwon” to reguła z kursów. Przy ${sesjach(N_RULE)} histogram w środku przypomina dzwon, ale ogony nie: w kotwicy ${zZe(ANCHOR_REPS)} ${fmtInt(ANCHOR_REPS)} prób prawy ma ${fmtFixed(anchorAt(N_RULE).right, 1)}%, lewy ${fmtFixed(anchorAt(N_RULE).left, 1)}%. Wygląd środka to za mało, bo przedziały żyją w ogonach. Następny krok sprawdza większe próby.`,
    formulas: (s) => [seFormula(s.slide!.n), tailFormula(s.slide!, 'right'), tailFormula(s.slide!, 'left')],
    apply: (s, env) => {
      const n = sliderN(env);
      return { ...s, phase: 'trzydziesci', slide: simulate(env.seed, 'sesja', n) };
    },
  },
  {
    id: 'blizej',
    title: 'Coraz bliżej dzwonu',
    what: (s) => {
      const c = s.closer!;
      const parts = c.map((sim) => `przy ${sesjach(sim.n)} ${tailPair(sim)}`).join('; ');
      return `Ten sam sprawdzian przy ${fmtInt(N_CLOSER[0])}, ${fmtInt(N_CLOSER[1])} i ${sesjach(N_CLOSER[2])} (w tym losowaniu): ${parts}. Tabela w rogu podaje kotwice ${zZe(ANCHOR_REPS)} ${fmtInt(ANCHOR_REPS)} prób: prawy ogon chudnie, lewy rośnie, oba zmierzają do ${p1(BELL_TAIL)}. Tak działa [[centralne twierdzenie graniczne]] (central limit theorem): średnia wielu niezależnych obserwacji z rozkładu o skończonym rozrzucie ma rozkład z prób coraz bliższy dzwonowi o środku w prawdziwej średniej i szerokości odchylenie / pierwiastek z n. Kryterium ${BAND_TEXT} w obu ogonach spełnia w kotwicach pierwsza liczebność ${fmtInt(N_BELL)}.`;
    },
    why: `Odpowiedź na „od ilu” zależy od danych, a nie od magicznej liczby: dla czasu sesji z takim ogonem dzwon pasuje od ok. ${sesjiGen(N_BELL)}. Twierdzenie mówi, dokąd zmierza histogram, ale nie mówi, jak szybko. Następny krok porównuje tempo dla innych danych.`,
    formulas: (s) => s.closer!.map((sim) => tailFormula(sim, 'left', `lewy ogon przy ${sesjach(sim.n)}`)),
    apply: (s, env) => ({ ...s, phase: 'blizej', closer: N_CLOSER.map((n) => simulate(env.seed, 'sesja', n)) }),
    animate: { duration: 6, lead: `Powtarzamy sprawdzian przy ${fmtInt(N_CLOSER[0])}, ${fmtInt(N_CLOSER[1])} i ${sesjach(N_CLOSER[2])}.`, frame: closerFrame },
  },
  {
    id: 'inne',
    title: 'Inne dane, inne tempo',
    controls: ['pop'],
    what: (s) => {
      const sim = s.other!;
      const pop = sim.pop as OtherPop;
      const head = `Przełącznik zmienia dane. Teraz: ${POP_NAME[pop]}, średnie z prób po ${sesjiGen(sim.n)}; ogony w tym losowaniu: ${tailPair(sim)}. ${bandVerdict(sim)}`;
      if (pop === 'klatka') return `${head} Same dane są nierówne — to trzy grupy sprzętu (słaby, średni, mocny) nałożone na siebie — ale są ograniczone z obu stron i bez długiego ogona, więc średnie z kilku sesji szybko układają się w dzwon.`;
      if (pop === 'przyciecie')
        return `${head} Każda sesja to 0 albo 1, więc średnia z ${sesjiGen(sim.n)} może przyjąć tylko ${fmtInt(sim.n + 1)} wartości: histogram jest schodkowy, a jego obrys zbliża się do dzwonu.`;
      const big = s.otherBig!;
      return `${head} Przy szansie ${fmtPct(truthOf('awaria', 1).mean)} próba ${sesjiGen(sim.n)} ma zwykle ${crashTypical(sim.n)}: histogram to kilka słupków przy zerze. Przy ${sesjach(big.n)}: ${tailPair(big)}.`;
    },
    why: 'Reguła słowna: im dłuższy albo bardziej jednostronny ogon danych, tym większej próby trzeba. Kolumna tak/nie z rzadkimi jedynkami jest bardziej jednostronna niż czas sesji — rzadkie zdarzenia są dla dzwonu gorsze niż długie sesje (wraca to w lekcji 6.6). Każdy z tych przypadków spełnia jednak warunki twierdzenia. Następne dwa kroki pokazują dane, które ich nie spełniają.',
    formulas: (s) => [tailFormula(s.other!, 'right'), tailFormula(s.other!, 'left')],
    apply: (s, env) => {
      const pop = otherPop(env);
      return { ...s, phase: 'inne', other: simulate(env.seed, pop, OTHER_N[pop]), otherBig: pop === 'awaria' ? simulate(env.seed, 'awaria', CRASH_BIG_N) : null };
    },
  },
  {
    id: 'pareto',
    title: 'Gdy nie działa: bardzo ciężki ogon',
    what: (s) => {
      const st = meanStats(s.pareto!);
      const w1 = iqrShown(s.pareto!);
      const w2 = iqrShown(s.paretoBig!);
      return `Czas zawieszenia klienta przy wczytywaniu zasobów: najkrótsze trwa ${val('pareto', PARETO.min, 0)}, średnia to ${val('pareto', PARETO_MEAN, 0)}, ale rozrzut jest nieskończony (rozkład Pareto, lekcja 3.13): raz na jakiś czas zdarza się zawieszenie gigantyczne. Średnie ${zZe(PARETO_N)} ${fmtInt(PARETO_N)} zawieszeń: w tym losowaniu połowa leży poniżej ${val('pareto', st.median)}, czyli pod prawdą, a kilka prób z jednym ogromnym zawieszeniem ląduje daleko w prawo — za końcem osi leży ${srednich(botAxis(s.pareto!).beyond)}. Szerokość środkowej połowy średnich w tym losowaniu: ${val('pareto', w1)} przy ${fmtInt(PARETO_N)} i ${val('pareto', w2)} przy ${fmtInt(PARETO_N_BIG)} zawieszeniach. Iloraz = ${f2(w1)} / ${f2(w2)} = ${f2(w1 / w2)}, a przy skończonym rozrzucie byłby pierwiastek z (${fmtInt(PARETO_N_BIG)} / ${fmtInt(PARETO_N)}) = ${f2(Math.sqrt(PARETO_N_BIG / PARETO_N))}.`;
    },
    why: 'Warunek „skończony rozrzut” nie jest formalnością. Bez niego histogram średnich zostaje krzywy, typowa średnia leży pod prawdą, a dziesięć razy więcej danych zwęża go dużo słabiej, niż obiecuje wzór. Przy takich danych raportuj medianę albo percentyle (lekcja 6.7). Drugi warunek twierdzenia to niezależność — następny krok.',
    formulas: (s) => {
      const w1 = iqrShown(s.pareto!);
      const w2 = iqrShown(s.paretoBig!);
      return [
        { result: term(`ile razy węższe przy ${krotnie(PARETO_N_BIG / PARETO_N)} większej próbie`, w1 / w2, f2(w1 / w2), 'srednie'), expr: [term(`szerokość środkowej połowy przy ${fmtInt(PARETO_N)} (s)`, w1, f2(w1), 'srednie'), '/', term(`szerokość przy ${fmtInt(PARETO_N_BIG)} (s)`, w2, f2(w2))] },
        { result: term('obietnica wzoru przy skończonym rozrzucie', Math.sqrt(PARETO_N_BIG / PARETO_N), f2(Math.sqrt(PARETO_N_BIG / PARETO_N))), expr: ['pierwiastek z (', term('większa próba', PARETO_N_BIG, fmtInt(PARETO_N_BIG)), '/', term('mniejsza próba', PARETO_N, fmtInt(PARETO_N)), ')'] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'pareto', pareto: simulate(env.seed, 'pareto', PARETO_N), paretoBig: simulate(env.seed, 'pareto', PARETO_N_BIG, PARETO_WIDE_MEANS) }),
  },
  {
    id: 'zalezne',
    title: 'Gdy nie działa: dane zależne',
    what: (s) => {
      const sd = meanStats(s.one!).sd;
      return `Bierzemy jedną losową sesję Areny i ${fmtInt(FRAMES)} jej klatek; średnia z nich to jeden wynik. ${fmtInt(MEANS)} takich średnich: histogram jest prawie tak szeroki i nierówny jak same sesje, a ich odchylenie to w tym losowaniu ${val('jedna', sd)}. Wzór „odchylenie / pierwiastek z n” z odchyleniem pojedynczej klatki obiecuje ${f2(FRAME_ALL_SD)} / ${rootText(FRAMES)} = ${f2(roundTo(FRAME_ALL_SD, 2) / Math.sqrt(FRAMES))} ms — to wąski dzwon na scenie. Naprawdę poziom sesji wchodzi raz, a uśrednia się tylko szum klatek: pierwiastek z (${f2(FRAME.spreadSq)} + ${fmtInt(FRAME_SD * FRAME_SD)} / ${fmtInt(FRAMES)}) = ${f2(trueOneSe())} ms.`;
    },
    why: `${fmtInt(FRAMES)} klatek z jednej sesji to jedna obserwacja poziomu sesji, a nie ${fmtInt(FRAMES)}: twierdzenie wymaga obserwacji niezależnych. Więcej klatek z tej samej sesji prawie nic nie da — nawet ${fmtInt(FRAMES_BIG)} zostawi odchylenie ok. ${val('jedna', Math.sqrt(roundTo(FRAME.spreadSq, 2) + (FRAME_SD * FRAME_SD) / FRAMES_BIG))} (pułapka „${traps[2].title}”, lekcja 6.9). Zostaje odpowiedź na pytanie lekcji.`,
    formulas: () => [
      { result: term('błąd „ze wzoru” (ms)', roundTo(FRAME_ALL_SD, 2) / Math.sqrt(FRAMES), f2(roundTo(FRAME_ALL_SD, 2) / Math.sqrt(FRAMES)), 'dzwon'), expr: [term('odchylenie pojedynczej klatki', roundTo(FRAME_ALL_SD, 2), f2(FRAME_ALL_SD)), '/', term('pierwiastek z liczby klatek', Math.sqrt(FRAMES), rootText(FRAMES))] },
      { result: term('prawdziwe odchylenie średniej (ms)', trueOneSe(), f2(trueOneSe()), 'srednie'), expr: ['pierwiastek z (', term('wariancja poziomu sesji', roundTo(FRAME.spreadSq, 2), f2(FRAME.spreadSq)), '+', term('wariancja klatki w sesji', FRAME_SD * FRAME_SD, fmtInt(FRAME_SD * FRAME_SD)), '/', term('liczba klatek', FRAMES, fmtInt(FRAMES)), ')'] },
    ],
    apply: (s, env) => ({ ...s, phase: 'zalezne', one: simulate(env.seed, 'jedna', FRAMES) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const c = coverage(s.rule);
      return `Dla średniego czasu sesji dzwon jest rozsądny od ok. ${sesjiGen(N_BELL)}. Przy ${sesjach(N_RULE)} przedział „średnia ± ${fmtInt(K_SE)} × odchylenie w próbie / pierwiastek z ${fmtInt(N_RULE)}” (± ${fmtInt(K_SE)} błędy standardowe) policzony w każdej z ${fmtInt(c.count)} prób: prawda leżała nad przedziałem ${fmtInt(c.above)} razy, pod nim ${fmtInt(c.below)} razy. Chybień: (${fmtInt(c.above)} + ${fmtInt(c.below)}) / ${fmtInt(c.count)} = ${p1((c.above + c.below) / c.count)}, czyli ok. ${fmtInt(Math.round((PER * (c.above + c.below)) / c.count))} na ${fmtInt(PER)}, prawie zawsze z zaniżeniem średniej.\n\nSkąd ta strona, skoro za gruby jest prawy ogon średnich? Próba bez żadnej długiej sesji ma i niską średnią, i małe odchylenie, więc jej przedział jest za nisko i za wąski — prawda zostaje nad nim. Próba z długą sesją ma wysoką średnią, ale też duże odchylenie, więc jej szeroki przedział zwykle i tak sięga prawdy.`;
    },
    why: `Codzienny raport z ${sesjiGen(N_RULE)} z „± ${fmtInt(K_SE)} błędy standardowe” obiecuje trafienie ok. ${fmtInt(PER * (1 - 2 * BELL_TAIL))} razy na ${fmtInt(PER)}, a dostarcza mniej — i chybia prawie zawsze w tę samą stronę. Przy małej próbie lepszy jest przedział z bootstrapu (lekcja 6.8) albo średnia z logarytmów czasu sesji (lekcja 3.20); przy ok. ${sesjach(N_BELL)} dzwon średnich już pasuje, a przedział „± ${fmtInt(K_SE)} błędy standardowe” chybia ok. ${fmtInt(Math.round(COVER200.above + COVER200.below))} razy na ${fmtInt(PER)} (zamiast ok. ${fmtInt(Math.round(PER * 2 * BELL_TAIL))}), wciąż częściej z zaniżeniem (kotwica ${zZe(ANCHOR_REPS)} ${fmtInt(ANCHOR_REPS)} prób: ${fmtFixed(COVER200.above, 1)}% nad, ${fmtFixed(COVER200.below, 1)}% pod).`,
    formulas: (s) => {
      const c = coverage(s.rule);
      return [
        { result: term('prawda nad przedziałem', c.above / c.count, p1(c.above / c.count), 'ogon-prawy'), expr: [term('ile razy prawda nad przedziałem', c.above, fmtInt(c.above)), '/', term('liczba prób', c.count, fmtInt(c.count))] },
        { result: term('prawda pod przedziałem', c.below / c.count, p1(c.below / c.count), 'ogon-lewy'), expr: [term('ile razy prawda pod przedziałem', c.below, fmtInt(c.below)), '/', term('liczba prób', c.count, fmtInt(c.count))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

/** Prawdziwe odchylenie średniej ze 100 klatek jednej sesji, z pokazanych liczb. */
function trueOneSe(): number {
  return roundTo(Math.sqrt(roundTo(FRAME.spreadSq, 2) + (FRAME_SD * FRAME_SD) / FRAMES), 2);
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.3: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.3',
  title: 'Skąd ten dzwon — i kiedy go nie ma?',
  part: 6,
  level: 'rdzeń',
  requires: ['6.1', '6.2'],
  defaultSeed: DEFAULT_SEED_6_3,
  question: `Codziennie liczymy średni czas sesji z ${fmtInt(N_RULE)} losowych sesji i rysujemy wokół niego „± ${fmtInt(K_SE)} błędy standardowe”, zakładając dzwon. Same czasy sesji mają długi ogon: mediana ${fmtInt(MEDIAN)} min, średnia ${fmtInt(DUR_MEAN)} min, a ${p1(LONG_SHARE)} sesji trwa ponad godzinę. Czy dzwon jest tu uprawniony — i od ilu sesji?`,
  params: [
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: N_RULE, values: [...N_VALUES], scale: 'log', format: (v) => sesji(v) },
    {
      id: 'pop',
      label: 'Dane',
      kind: 'choice',
      default: 'klatka',
      options: OTHER_POPS.map((p) => ({ value: p, label: `${POP_NAME[p]}, ${sesji(OTHER_N[p as OtherPop])}` })),
    },
  ],
  setup,
  steps,
  view: (s, env) => view(s, env),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
