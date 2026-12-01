/**
 * LEKCJA 6.12 „Ile wierzyć ośmiu procentom, gdy stary build miał pięć?” — podejście bayesowskie
 * w pigułce (docs/specs/6.12.md).
 *
 * Układ plików: model.ts (stałe i rachunki), scene.ts (taśma, wykresy, pasy), lesson.ts (stan, kroki,
 * animacja — ten plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + ustawienia suwaków kroków (wirtualne sesje w kroku 2, liczba sesji w kroku 5) i surowe dane
 * losowe: liczby awarii w powtórzeniach po 50 sesji (krok 6). Dane 4 / 50 są stałe.
 */
import { fmtCount, fmtCountCase, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CHANCE_GOAL,
  CRASH_AT,
  DATA_RATE,
  DEFAULT_SEED_6_12,
  K,
  LEVEL,
  MEAN_GOAL,
  N,
  N_ANSWER,
  N_HUGE,
  N_MID,
  N_VALUES,
  OLD,
  PRIORS,
  PRIOR_IDS,
  PRIOR_NAME,
  REPS,
  STREAM_REPS,
  STRONG_V,
  VIRT_VALUES,
  WEAK_V,
  crashesAt,
  drawReps,
  posteriorOf,
  priorOf,
  roundTo,
  sessionsToMean,
  summarize,
  wilson,
  wilsonCoverage,
  wilsonCovers,
  type Prior,
  type PriorId,
  type Summary,
} from './model';
import {
  CAM,
  SINGLE,
  awarii,
  bandsScene,
  betaText,
  ch3,
  chartActors,
  fab,
  legendLabels,
  pct2,
  rangeText,
  scaleFor,
  sesji,
  tapeBlocks,
  tapeLabels,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type StepId = 'start' | 'wirtualne' | 'kompromis' | 'trzy' | 'zagluszanie' | 'ufnosc' | 'odpowiedz';
export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 2: wirtualne sesje przekonania wstępnego (średnia wstępna 5%). */
  virt: number;
  /** Krok 5: liczba sesji (awarie = 8% sesji). */
  nBig: number;
  /** Krok 6: liczby awarii w powtórzeniach po 50 sesji przy prawdziwym odsetku 8%. */
  reps: number[];
}

const ORDER: StepId[] = ['start', 'wirtualne', 'kompromis', 'trzy', 'zagluszanie', 'ufnosc', 'odpowiedz'];
export const stepNo = (p: StepId): number => ORDER.indexOf(p) + 1;

export const PREDICT_MIX = '6.12-p-kompromis';

const pick = (v: unknown, values: readonly number[], fallback: number): number => (typeof v === 'number' && values.includes(v) ? v : fallback);
const virtParam = (env: Env): number => pick(env.params.virt, VIRT_VALUES, STRONG_V);
const nParam = (env: Env): number => pick(env.params.n, N_VALUES, N_MID);

function setup(env: Env): State {
  return { phase: 'pytanie', virt: STRONG_V, nBig: N_MID, reps: drawReps(env.rng(STREAM_REPS)) };
}

// ───────────────────────────── liczby pokazywane ─────────────────────────────

/** Podsumowania trzech przekonań dla k awarii w n sesjach. */
const rowsCache = new Map<number, Record<PriorId, Summary>>();
export function rowsAt(n: number): Record<PriorId, Summary> {
  let r = rowsCache.get(n);
  if (!r) {
    const k = crashesAt(n);
    r = { plaskie: summarize(PRIORS.plaskie, k, n), slabe: summarize(PRIORS.slabe, k, n), mocne: summarize(PRIORS.mocne, k, n) };
    rowsCache.set(n, r);
  }
  return r;
}
const R50 = rowsAt(N);
const S = (id: PriorId): Summary => R50[id];
const WILSON = wilson(K, N);
const COVERAGE = wilsonCoverage();
const N_TO_GOAL = sessionsToMean(PRIORS.mocne);

/** Przekonanie wstępne kroku. */
function priorAt(s: State): Prior {
  if (s.phase === 'wirtualne') return priorOf(OLD, s.virt);
  if (s.phase === 'kompromis') return PRIORS.mocne;
  return PRIORS.plaskie;
}

const pctOf = (x: number): string => fmtPct(x, Math.abs(x * 100 - Math.round(x * 100)) < 1e-9 ? 0 : 2);
/** Ile powtórzeń kroku 6 dało przedział Wilsona obejmujący prawdę. */
const coveredCount = (s: State): number => s.reps.filter((k) => wilsonCovers(k, N)).length;

// ───────────────────────────── obraz ─────────────────────────────

const labels = (items: LabelItem[]): { kind: 'labels'; id: string; items: LabelItem[] } => ({ kind: 'labels', id: 'etykiety', items });

/** Widok pojedynczy: taśma, liczniki, jeden wykres. `lit` — ile sesji zapalonych (animacja kroku 1). */
function single(s: State, env: Env, lit: number = N, terms = true): SceneSpec {
  const ask = s.phase === 'pytanie';
  const k = CRASH_AT.filter((c) => c <= lit).length;
  const prior = ask ? null : priorAt(s);
  const post = prior ? posteriorOf(prior, k, lit) : null;
  const final = prior ? posteriorOf(prior, K, N) : PRIORS.plaskie;
  const sum = post ? summarize(prior!, k, lit) : null;
  const guessV = env.answers[PREDICT_MIX];
  const guess = s.phase === 'kompromis' && typeof guessV === 'number' ? { at: guessV / 100, text: `Twój typ: ${fmtNum(guessV, 1)}%` } : undefined;
  const six = s.phase === 'ufnosc';
  const c = chartActors({
    id: 'g',
    y0: SINGLE.y0,
    h: SINGLE.h,
    yMax: scaleFor(final, prior),
    prior,
    post,
    fill: !!post,
    chanceText: sum ? `szansa > ${fmtPct(OLD)}: ${ch3(sum.chance)}` : undefined,
    ci: six && sum ? sum.ci : undefined,
    ciText: six && sum ? `przedział wiarygodności ${fmtPct(LEVEL)}: ${rangeText(sum.ci)}` : undefined,
    wilson: six ? WILSON : undefined,
    wilsonText: six ? `przedział ufności Wilsona: ${rangeText(WILSON)}` : undefined,
    xLabels: true,
    yTitle: 'gęstość',
    guess,
    under: true,
  });
  const items = [...tapeLabels(prior, k, ask ? 0 : lit), ...(post ? legendLabels(true, terms) : []), ...c.labels];
  return {
    camera: CAM,
    actors: [{ kind: 'blocks', id: 'tasma', shape: 'box', items: tapeBlocks(ask ? 0 : lit) }, ...c.actors, labels(items)],
    caption: captionSingle(s),
  };
}

function captionSingle(s: State): string {
  switch (s.phase) {
    case 'pytanie':
      return `U góry: ${sesji(N)} nowego buildu, jeszcze nie zapalone. Na dole: oś odsetka awarii i pionowa kreska progu ${fmtPct(OLD)}.`;
    case 'ufnosc':
      return 'Pod osią: pomarańczowy odcinek to przedział wiarygodności, szary to przedział ufności Wilsona — prawie te same liczby.';
    default:
      return `Taśma: pomarańczowy klocek to awaria, niebieski — sesja bez awarii. Wypełnione pole pod pomarańczową krzywą na prawo od ${fmtPct(OLD)} to szansa przekroczenia progu.`;
  }
}

function bandsView(s: State): SceneSpec {
  const n = s.phase === 'zagluszanie' ? s.nBig : N;
  const b = bandsScene(rowsAt(n), `Po ${fmtCountCase(n, 'sesji', 'sesjach')} (${awarii(crashesAt(n))})`);
  return {
    camera: CAM,
    actors: [{ kind: 'blocks', id: 'tasma', shape: 'box', items: [] }, ...b.actors, labels(b.labels)],
    overlays: [b.table],
    caption: 'Trzy pasy, każdy z własną skalą wysokości. Szara przerywana: przekonanie wstępne, pomarańczowa: zaktualizowane, pomarańczowa kreska przy podstawie: przedział wiarygodności.',
  };
}

function view(s: State, env: Env): SceneSpec {
  if (s.phase === 'trzy' || s.phase === 'zagluszanie' || s.phase === 'odpowiedz') return bandsView(s);
  return single(s, env);
}

// ───────────────────────────── animacja kroku 1 ─────────────────────────────

function tapeFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return single(next, env, Math.min(N, Math.floor(t * (N + 1))), false);
}

// ───────────────────────────── wzory ─────────────────────────────

const pctTerm = (label: string, x: number, tag?: string) => ({ label, value: roundTo(x, 4), text: pct2(x), ...(tag ? { tag } : {}) });
const num = (label: string, x: number, tag?: string) => ({ label, value: x, text: fab(x), ...(tag ? { tag } : {}) });
const frac = (label: string, x: number, tag?: string) => ({ label, value: x, text: fmtNum(x, 2), ...(tag ? { tag } : {}) });

/** a = wirtualne awarie + awarie; b = wirtualne bez awarii + bez awarii. */
function abFormulas(p: Prior): LiveFormula[] {
  return [
    { result: num('a przekonania zaktualizowanego', p.a + K, 'awarie'), expr: [num('wirtualne awarie', p.a), '+', num('awarie w danych', K, 'awarie')] },
    { result: num('b przekonania zaktualizowanego', p.b + N - K, 'bez-awarii'), expr: [num('wirtualne sesje bez awarii', p.b), '+', num('sesje bez awarii w danych', N - K, 'bez-awarii')] },
  ];
}

/** Średnia przekonania zaktualizowanego = a / (a + b). */
function meanFormula(post: Prior, name = 'średnia przekonania zaktualizowanego'): LiveFormula {
  return { result: pctTerm(name, post.a / (post.a + post.b), 'zaktualizowane'), expr: [num('a', post.a), '/', '(', num('a', post.a), '+', num('b', post.b), ')'] };
}

/** Średnia ważona: (wirtualne sesje × średnia przed + sesje × odsetek w danych) / (wirtualne sesje + sesje). */
export function weightedFormula(v: number, priorMean: number, n: number, k: number): LiveFormula {
  return {
    result: pctTerm('średnia po', (v * priorMean + k) / (v + n), 'zaktualizowane'),
    expr: [
      '(',
      num('wirtualne sesje', v, 'wstepne'),
      '×',
      frac('średnia przed', priorMean, 'wstepne'),
      '+',
      num('sesje', n, 'tasma'),
      '×',
      frac('odsetek w danych', k / n, 'awarie'),
      ')',
      '/',
      '(',
      num('wirtualne sesje', v, 'wstepne'),
      '+',
      num('sesje', n, 'tasma'),
      ')',
    ],
    note: 'Każdy „głos” waży tyle sesji, ile za nim stoi: przekonanie wstępne — wirtualne sesje, dane — prawdziwe.',
  };
}

// ───────────────────────────── predykcja kroku 3 ─────────────────────────────

const MIX = S('mocne').mean;
const MID = (OLD + DATA_RATE) / 2;
const predictMix: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MIX,
  title: 'gdzie wypadnie kompromis',
  prompt: `Mocne przekonanie wstępne: ${fmtInt(STRONG_V)} wirtualnych sesji ze średnią ${fmtPct(OLD)}. Dane: ${fmtInt(K)} awarie na ${sesji(N)} (${fmtPct(DATA_RATE)}). **Gdzie wypadnie średnia przekonania zaktualizowanego?**`,
  input: { type: 'slider', min: 0, max: 15, step: 0.1, format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Dwa źródła wiedzy: przekonanie wstępne i dane. Które stoi za większą liczbą sesji?',
    `Po aktualizacji a = wirtualne awarie + awarie, a wirtualnych awarii jest ${fmtInt(STRONG_V)} × ${fmtNum(OLD, 2)}. Średnia to a / (a + b).`,
    `a = ${fmtInt(STRONG_V * OLD)} + ${fmtInt(K)} = ${fmtInt(STRONG_V * OLD + K)}; a + b = ${fmtInt(STRONG_V)} + ${fmtInt(N)} = ${fmtInt(STRONG_V + N)}; średnia = ${fmtInt(STRONG_V * OLD + K)} / ${fmtInt(STRONG_V + N)} = ${pct2(MIX)}.`,
  ],
  explanation: `Średnia po = (${fmtInt(STRONG_V)} × ${fmtNum(OLD, 2)} + ${fmtInt(N)} × ${fmtNum(DATA_RATE, 2)}) / ${fmtInt(STRONG_V + N)} = ${fmtInt(STRONG_V * OLD + K)} / ${fmtInt(STRONG_V + N)} = ${pct2(MIX)}. To [[średnia ważona]]: przekonanie wstępne waży ${fmtInt(STRONG_V)} sesji, dane tylko ${fmtInt(N)}.`,
  reveal(answer) {
    const a = Number(answer);
    const truth = summarize(PRIORS.mocne, K, N).mean * 100;
    const miss = Math.abs(a - truth);
    const verdict = miss <= 0.3 + 1e-9 ? 'trafione' : miss <= 1 + 1e-9 ? 'blisko' : 'daleko';
    const share = fmtPct(N / (STRONG_V + N), 1);
    let comment: string;
    if (verdict === 'trafione') comment = `Tak: średnia ważona, w której dane mają tylko ${share} wagi, zostaje blisko ${fmtPct(OLD)}.`;
    else if (Math.abs(a - DATA_RATE * 100) <= 0.5) comment = `${fmtNum(a, 1)}% to sam odsetek z danych, jakby przekonanie wstępne nic nie ważyło. A waży ${fmtInt(STRONG_V)} sesji wobec ${fmtInt(N)} prawdziwych — dane mają tylko ${share} wagi.`;
    else if (Math.abs(a - MID * 100) <= 0.5) comment = `${fmtNum(a, 1)}% to „pół na pół”: zwykła średnia z ${fmtPct(OLD)} i ${fmtPct(DATA_RATE)}. Głosy nie są równe — przekonanie stoi za ${fmtInt(STRONG_V)} sesjami, dane za ${fmtInt(N)}.`;
    else if (a < OLD * 100 + 1e-9) comment = `Średnia po nie może wypaść niżej niż ${fmtPct(OLD)}: oba głosy (${fmtPct(OLD)} i ${fmtPct(DATA_RATE)}) ciągną w górę albo stoją w miejscu, więc wynik leży między nimi.`;
    else comment = `Wynik leży między ${fmtPct(OLD)} a ${fmtPct(DATA_RATE)}, bliżej strony, za którą stoi więcej sesji: dane mają tylko ${share} wagi.`;
    return { truthText: pct2(truth / 100), verdict, comment };
  },
  samples: { correct: roundTo(MIX * 100, 1), wrong: DATA_RATE * 100 },
};

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const triple = (rows: Record<PriorId, Summary>, f: (s: Summary) => string): string => PRIOR_IDS.map((id) => f(rows[id])).join(' / ');
const R_ANS = rowsAt(N_ANSWER);
const allAbove = PRIOR_IDS.every((id) => R_ANS[id].chance > CHANCE_GOAL);

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'start',
    title: 'Klocek po klocku z płaskiego startu',
    what: () =>
      `Zapalamy ${sesji(N)} po kolei, jak w lekcji 3.15. Start jest płaski: ${betaText(PRIORS.plaskie)}, każdy odsetek tak samo możliwy. Każda awaria zwiększa a o jeden, każda sesja bez awarii zwiększa o jeden b. Krzywa przesuwa się i zwęża. Po ${fmtCountCase(N, 'sesji', 'sesjach')}: ${betaText(S('plaskie').post)}. Krzywa przed danymi to [[przekonanie wstępne]] (prior), krzywa po danych to [[przekonanie zaktualizowane]] (posterior). Wypełnione pole pod nią na prawo od ${fmtPct(OLD)} to szansa, że odsetek przekracza ${fmtPct(OLD)}: ${ch3(S('plaskie').chance)}.`,
    why: () =>
      `To ta sama [[aktualizacja przekonania]] co w lekcji 3.15 — teraz z nazwami. Płaski start nie wie nic o starym buildzie: zakłada, że ${fmtPct(0.5)} awarii było tak samo możliwe jak ${fmtPct(OLD)}. W następnym kroku zmienimy start tak, żeby niósł wiedzę o starym buildzie.`,
    formulas: () => [...abFormulas(PRIORS.plaskie), meanFormula(S('plaskie').post)],
    apply: (s) => ({ ...s, phase: 'start' }),
    animate: {
      duration: 7,
      frame: tapeFrame,
      lead: `Zapalamy sesje po kolei i po każdej poprawiamy krzywą, zaczynając od płaskiej.`,
    },
  },
  {
    id: 'wirtualne',
    title: 'Przekonanie wstępne jako wirtualne sesje',
    what: (s) => {
      const p = priorOf(OLD, s.virt);
      const post = posteriorOf(p, K, N);
      return `Krzywa beta(a, b) „pamięta” a + b sesji, z czego a z awarią. Płaski start to ${fmtCount(PRIORS.plaskie.a + PRIORS.plaskie.b, 'wirtualna sesja', 'wirtualne sesje', 'wirtualnych sesji')} (${fab(PRIORS.plaskie.a)} + ${fab(PRIORS.plaskie.b)}). Wiedzę o starym buildzie wyrażamy jako wirtualne sesje ze średnią ${fmtPct(OLD)}. Suwak ustawia ich liczbę, teraz ${fmtInt(s.virt)}: wirtualne awarie = ${fmtInt(s.virt)} × ${fmtNum(OLD, 2)} = ${fab(p.a)}, wirtualne sesje bez awarii = ${fab(p.b)}. Aktualizacja jak dotąd: a = ${fab(p.a)} + ${fmtInt(K)} = ${fab(post.a)}, b = ${fab(p.b)} + ${fmtInt(N - K)} = ${fab(post.b)}. Szara przerywana krzywa to przekonanie wstępne, pomarańczowa — zaktualizowane.`;
    },
    why: () => {
      return `Siła przekonania ma jednostkę, którą analityk rozumie: liczbę sesji. ${fmtInt(STRONG_V)} wirtualnych sesji to miesiące starego buildu „ściśnięte” do jednego numeru. Im więcej wirtualnych sesji, tym bliżej ${fmtPct(OLD)} stanie przekonanie zaktualizowane. Ile dokładnie przy ${fmtInt(STRONG_V)} — oszacujesz przed następnym krokiem.`;
    },
    controls: ['virt'],
    formulas: (s) => {
      const p = priorOf(OLD, s.virt);
      return [
        { result: num('wirtualne awarie', p.a, 'wstepne'), expr: [num('wirtualne sesje', s.virt, 'wstepne'), '×', frac('średnia przed', OLD)] },
        { result: num('wirtualne sesje bez awarii', p.b, 'wstepne'), expr: [num('wirtualne sesje', s.virt, 'wstepne'), '−', num('wirtualne awarie', p.a, 'wstepne')] },
        ...abFormulas(p),
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'wirtualne', virt: virtParam(env) }),
  },
  {
    id: 'kompromis',
    title: 'Kompromis: średnia ważona',
    what: () => {
      const p = PRIORS.mocne;
      return `Bierzemy mocne przekonanie: ${fmtInt(STRONG_V)} wirtualnych sesji z ${fmtPct(OLD)}, czyli ${betaText(p)}. Po danych: ${betaText(S('mocne').post)}. Średnia przekonania zaktualizowanego = (${fmtInt(STRONG_V)} × ${fmtNum(OLD, 2)} + ${fmtInt(N)} × ${fmtNum(DATA_RATE, 2)}) / ${fmtInt(STRONG_V + N)} = ${fmtInt(p.a + K)} / ${fmtInt(STRONG_V + N)} = ${pct2(MIX)}. Pomarańczowa krzywa stoi tuż obok szarej, a szansa > ${fmtPct(OLD)} spadła do ${ch3(S('mocne').chance)}.`;
    },
    why: () =>
      `Wynik to [[średnia ważona]] dwóch głosów: przekonanie wstępne mówi ${fmtPct(OLD)} i waży ${fmtInt(STRONG_V)} sesji, dane mówią ${fmtPct(DATA_RATE)} i ważą ${fmtInt(N)}. Każdy głos waży tyle sesji, ile za nim stoi. Skoro wynik zależy od wyboru przekonania, w następnym kroku policzymy wszystko dla trzech przekonań naraz.`,
    predict: predictMix,
    formulas: () => [
      weightedFormula(STRONG_V, OLD, N, K),
      { result: pctTerm('waga danych', N / (STRONG_V + N), 'tasma'), expr: [num('sesje', N, 'tasma'), '/', '(', num('wirtualne sesje', STRONG_V, 'wstepne'), '+', num('sesje', N, 'tasma'), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 'kompromis' }),
  },
  {
    id: 'trzy',
    title: 'Trzy przekonania, jedne dane',
    what: () =>
      `Te same ${fmtInt(K)} awarie na ${sesji(N)} i trzy przekonania wstępne: płaskie (${betaText(PRIORS.plaskie)}), słabe (${fmtInt(WEAK_V)} wirtualnych sesji z ${fmtPct(OLD)}) i mocne (${fmtInt(STRONG_V)}). Średnie przekonań zaktualizowanych: ${triple(R50, (r) => pct2(r.mean))}; szansa > ${fmtPct(OLD)}: ${triple(R50, (r) => ch3(r.chance))}. Środkowe ${fmtPct(LEVEL)} pola pod krzywą zaktualizowaną to [[przedział wiarygodności]] (credible interval): ${triple(R50, (r) => rangeText(r.ci))} — pomarańczowa kreska przy podstawie każdego pasu. Mimo nazwy nie jest zbudowany z samej [[wiarygodność|wiarygodności]] z lekcji 6.10, tylko z przekonania zaktualizowanego.`,
    why: () =>
      `Kierownik pyta o jedną liczbę, a dostaje trzy: od ${ch3(S('mocne').chance)} do ${ch3(S('plaskie').chance)}. Odpowiedź zależy od przekonania wstępnego, więc trzeba je jawnie podać obok wyniku. Zostaje pytanie, czy przy większej liczbie sesji te trzy liczby się zbliżą.`,
    formulas: () => PRIOR_IDS.map((id) => meanFormula(S(id).post, `średnia po (${PRIOR_NAME[id]})`)),
    apply: (s) => ({ ...s, phase: 'trzy' }),
  },
  {
    id: 'zagluszanie',
    title: 'Dane zagłuszają przekonanie',
    what: (s) => {
      const r = rowsAt(s.nBig);
      const k = crashesAt(s.nBig);
      return `Suwak zmienia liczbę sesji; awarie to zawsze ${fmtPct(DATA_RATE)} sesji, bez losowania. Teraz ${sesji(s.nBig)} i ${awarii(k)}: średnie ${triple(r, (x) => pct2(x.mean))}.${s.nBig === N_MID ? '' : ` Przy ${fmtCountCase(N_MID, 'sesji', 'sesjach')}: ${triple(rowsAt(N_MID), (x) => pct2(x.mean))}.`} Przy ${fmtCountCase(N_HUGE, 'sesji', 'sesjach')} mocne dochodzi do ${pct2(rowsAt(N_HUGE).mocne.mean)}. Im więcej sesji, tym węższe krzywe we wszystkich trzech pasach, tym bliżej siebie i tym bliżej ${fmtPct(DATA_RATE)}.`;
    },
    why: () => {
      const p = PRIORS.mocne;
      const n = N_TO_GOAL;
      return `Przy małej próbie decyduje przekonanie, przy dużej — dane. Mocne przekonanie długo się opiera: jego średnia osiąga ${fmtPct(MEAN_GOAL)} dopiero przy ${fmtCountCase(n, 'sesji', 'sesjach')}, bo (${fab(p.a)} + ${fmtNum(DATA_RATE, 2)} × ${fmtInt(n)}) / (${fmtInt(STRONG_V)} + ${fmtInt(n)}) = ${fab(p.a + DATA_RATE * n)} / ${fmtInt(STRONG_V + n)} = ${pctOf((p.a + DATA_RATE * n) / (STRONG_V + n))}. Teraz porównajmy przedział wiarygodności z przedziałem ufności z lekcji 6.6.`;
    },
    controls: ['n'],
    formulas: (s) => [weightedFormula(STRONG_V, OLD, s.nBig, crashesAt(s.nBig))],
    apply: (s, env) => ({ ...s, phase: 'zagluszanie', nBig: nParam(env) }),
  },
  {
    id: 'ufnosc',
    title: 'Przedział wiarygodności a przedział ufności',
    what: (s) => {
      const x = coveredCount(s);
      return `Przy płaskim przekonaniu przedział wiarygodności to ${rangeText(S('plaskie').ci)}, a [[przedział wilsona|przedział Wilsona]] z lekcji 6.6 — ${rangeText(WILSON)}: prawie te same liczby. Zdania są różne. [[przedział ufności|Przedział ufności]]: „metoda, która w ${fmtPct(LEVEL)} powtórzeń obejmuje prawdę, dała ${rangeText(WILSON)}” (lekcja 6.5). W tym losowaniu: ${fmtInt(REPS)} powtórzeń po ${fmtCountCase(N, 'sesji', 'sesjach')} przy prawdziwym odsetku ${fmtPct(DATA_RATE)}; Wilson objął prawdę w ${fmtInt(x)} z nich; w długim biegu — w ${fmtPct(COVERAGE, 1)} powtórzeń${Math.abs(COVERAGE - LEVEL) > 0.005 ? ` (przy ${fmtCountCase(N, 'sesji', 'sesjach')} obietnica ${fmtPct(LEVEL)} jest spełniona w przybliżeniu)` : ''}. Przedział wiarygodności: „przy płaskim przekonaniu wstępnym jest ${fmtPct(LEVEL)} szans, że odsetek leży w ${rangeText(S('plaskie').ci)}”.`;
    },
    why: () =>
      `Drugie zdanie mówi o jednym, naszym przedziale — tego w lekcji 6.5 (pułapka 1) nie wolno było powiedzieć o przedziale ufności. Podejście bayesowskie kupuje to zdanie za cenę: obowiązuje tylko razem z przekonaniem wstępnym. Zmień przekonanie, a zmieni się i przedział, i szansa. Ostatni krok składa odpowiedź dla kierownika.`,
    formulas: (s) => {
      const x = coveredCount(s);
      return [
        {
          result: { label: 'odsetek powtórzeń, w których Wilson objął prawdę', value: roundTo(x / REPS, 4), text: fmtPct(x / REPS, 1), tag: 'wilson' },
          expr: [{ label: 'powtórzenia z prawdą w przedziale', value: x, text: fmtInt(x) }, '/', { label: 'wszystkie powtórzenia', value: REPS, text: fmtInt(REPS) }],
          note: `Tak sprawdza się przedział ufności: przez powtórzenia metody. W długim biegu ${fmtPct(COVERAGE, 1)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'ufnosc' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: () =>
      `Szansa, że nowy build ma odsetek awarii większy niż ${fmtPct(OLD)}: ${ch3(S('plaskie').chance)} przy płaskim starcie, ${ch3(S('slabe').chance)} przy słabym i ${ch3(S('mocne').chance)} przy mocnym przekonaniu wstępnym. Do raportu idzie wynik, przekonanie wstępne i uzasadnienie wyboru, np. „stary build, ale nowy kod — słabe przekonanie: ${fmtInt(WEAK_V)} wirtualnych sesji z ${fmtPct(OLD)}”.`,
    why: () =>
      `Decyzja ma jawne założenia, a czytelnik raportu może je zakwestionować i przeliczyć. Gdy założenia się spierają, pomagają dane: przy ${fmtCountCase(N_ANSWER, 'sesji', 'sesjach')} z ${fmtPct(DATA_RATE)} awarii szanse wynoszą ${triple(R_ANS, (r) => ch3(r.chance))} — ${allAbove ? `wszystkie trzy ponad ${fmtNum(CHANCE_GOAL, 1)}` : `nie wszystkie ponad ${fmtNum(CHANCE_GOAL, 1)}`}.`,
    formulas: () =>
      [
        { rows: R50, n: N },
        { rows: R_ANS, n: N_ANSWER },
      ].map(({ rows, n }) => {
        const a = roundTo(rows.plaskie.chance, 3);
        const b = roundTo(rows.mocne.chance, 3);
        return {
          result: { label: `różnica odpowiedzi przy ${fmtCountCase(n, 'sesji', 'sesjach')}`, value: roundTo(a - b, 3), text: ch3(a - b), tag: 'pole' },
          expr: [
            { label: 'szansa przy płaskim', value: a, text: ch3(a) },
            '−',
            { label: 'szansa przy mocnym', value: b, text: ch3(b) },
          ],
          note: n === N ? 'Tyle zmienia sam wybór przekonania wstępnego.' : 'Więcej danych — mniejszy wpływ założeń.',
        };
      }),
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.some((s, k) => s.id !== ORDER[k])) throw new Error('Lekcja 6.12: ORDER nie zgadza się z kolejnością kroków.');

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.12',
  title: 'Ile wierzyć ośmiu procentom, gdy stary build miał pięć?',
  part: 6,
  level: 'pogłębienie',
  requires: ['2.7'],
  defaultSeed: DEFAULT_SEED_6_12,
  question: `Nowy build: **${fmtInt(K)} awarie w pierwszych ${fmtCountCase(N, 'sesji', 'sesjach')} (${fmtPct(DATA_RATE)})**. Stary build przez miesiące miał stabilne **${fmtPct(OLD)}**. Kierownik pyta: „Jaka jest szansa, że nowy build jest gorszy od starego — czyli że jego odsetek awarii przekracza ${fmtPct(OLD)}?”. [[przedział ufności|Przedział ufności]] z lekcji 6.6 na takie pytanie nie odpowiada. Jak je policzyć — i jak bardzo wynik zależy od tego, ile wiedzy o starym buildzie wpuścimy do rachunku?`,
  params: [
    { id: 'virt', label: 'Wirtualne sesje przekonania wstępnego', kind: 'slider', default: STRONG_V, min: VIRT_VALUES[0], max: VIRT_VALUES[VIRT_VALUES.length - 1], values: [...VIRT_VALUES], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'n', label: `Liczba sesji (awarie = ${fmtPct(DATA_RATE)} sesji)`, kind: 'slider', default: N_MID, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: [...N_VALUES], scale: 'log', format: (v) => fmtInt(v) },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const _test = { R50, WILSON, COVERAGE, N_TO_GOAL, coveredCount, rowsAt, tapeFrame };
