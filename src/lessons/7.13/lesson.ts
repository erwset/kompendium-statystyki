/**
 * Lekcja 7.13 — Alternatywy bayesowskie: szansa, że zmiana jest poprawą, i czynnik Bayesa (idea).
 * Dane stałe (60 / 400 i 45 / 400, przekonanie płaskie); losowe są tylko pary losowań z obu przekonań (kroki 2–3).
 * Krok 4 i tabela kroku 5 liczą dokładnie, z funkcji beta.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BUILD_AFTER, BUILD_BEFORE, DATA, DEFAULT_SEED_7_13, DRAWS, FLAT, HISTORY, LEVEL, HISTORY_WEIGHT, K_AFTER, K_BEFORE, N_AFTER, N_BEFORE, PRIORS,
  STEP_HIST, STRONG, STRONG_WEIGHT, THRESHOLD_PP, SURE, chanceDifferent, chanceSame, chanceVerdict, countAbove, diffSummary, drawPairs, freqTest, naiveChance, roundTo, summarize,
  type Draws,
} from './model';
import {
  CURVE_DOM, GEO_HIST, GEO_TOP, X0, X1, answerTable, bayesScene, betaText, bf2, curveChart, fallingDots, histInOf, mainScene, per10k, pct1, pkt, ppWord, rangeText, rate2,
  type ChartIn,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

/** Faza: 0 — pytanie, 1–5 — numer wykonanego kroku. `draws` — pary losowań z kroku 2 (potem bez zmian). */
export interface State {
  phase: number;
  draws: Draws | null;
}
const STEP_ORDER = ['przekonania', 'szansa', 'o-ile', 'czynnik', 'odpowiedz'] as const;
type StepId = (typeof STEP_ORDER)[number];
const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const PREDICT_CHANCE = '7.13-p-szansa';

const setup = (_env: Env): State => ({ phase: 0, draws: null });

// ───────────────────────────── liczby pokazywane ─────────────────────────────

const FLAT_SUM = summarize(FLAT, DATA);
const HIST_SUM = summarize(HISTORY, DATA);
const STRONG_SUM = summarize(STRONG, DATA);
const HIST_SUM_PARTS = { diff: chanceDifferent(HISTORY, DATA), same: chanceSame(HISTORY, DATA) };
const POSTS = { before: FLAT_SUM.postB, after: FLAT_SUM.postA };
const TEST = freqTest(DATA)!;
/** „1 − p” z pokazanego (zaokrąglonego) p jednostronnego. */
const ONE_MINUS_P = 1 - roundTo(TEST.oneSided, 3);
const NAIVE = naiveChance();
/** Odsetki z danych: 15% i 11,25%. */
const rateB = K_BEFORE / N_BEFORE;
const rateA = K_AFTER / N_AFTER;
const PCT_LEVEL = fmtPct(LEVEL, 0);
const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

const diffStatsCache = new WeakMap<Draws, ReturnType<typeof diffSummary>>();
const diffStatsOf = (d: Draws): ReturnType<typeof diffSummary> => {
  let r = diffStatsCache.get(d);
  if (!r) diffStatsCache.set(d, (r = diffSummary(d.diff)));
  return r;
};

// ───────────────────────────── obraz ─────────────────────────────

const chartIn = (grow: number): ChartIn => ({
  geo: GEO_TOP, dom: CURVE_DOM, prior: FLAT, posts: POSTS, grow, counts: DATA, priorLabel: `przekonanie wstępne ${betaText(FLAT)}`,
  title: 'przekonania o odsetku awarii', legend: true,
});

const CAPTIONS = [
  'Szara przerywana linia: przekonanie wstępne, każdy odsetek równie możliwy. Dane obu buildów dopiero dołożymy.',
  `Niebieska krzywa: przekonanie o odsetku awarii buildu ${BUILD_BEFORE}, pomarańczowa: buildu ${BUILD_AFTER}. Odcinki pod osią to przedziały wiarygodności ${PCT_LEVEL}.`,
  'Każda para kropek to jeden możliwy świat. Pomarańczowe słupki: odsetek po niższy niż przed (poprawa), niebieskie: nie niższy.',
  'Przerywana kreska przy progu to próg ważności. Blade pomarańczowe słupki to poprawy poniżej progu.',
  '',
  'Tabela: trzy przekonania wstępne, te same dane. Obie szanse i czynnik Bayesa zależą od przekonania wstępnego.',
];

function view(s: State, _env?: Env): SceneSpec {
  if (s.phase === 4) return bayesScene(HISTORY, 'z historii', DATA);
  const chart = chartIn(s.phase === 0 ? 0 : 1);
  if (s.phase === 5) return mainScene({ chart, hist: null, overlays: [answerTable(DATA)], caption: CAPTIONS[5] });
  const hist = s.draws && s.phase >= 2 ? histInOf(s.draws, STEP_HIST, s.phase === 3 ? THRESHOLD_PP : null) : null;
  return mainScene({ chart, hist, caption: CAPTIONS[s.phase] });
}

/** Krok 1: krzywe rosną z przekonania wstępnego do zaktualizowanych. */
function frameBeliefs(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return mainScene({ chart: chartIn(ease(t)), hist: null, caption: CAPTIONS[1] });
}

/** Krok 2: z krzywych spadają pary kropek i narasta histogram różnic. */
function framePairs(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1 || !next.draws) return view(next, env);
  const chart = chartIn(1);
  const histX = linearScale([STEP_HIST.lo, STEP_HIST.lo + STEP_HIST.bw * STEP_HIST.bins], [X0, X1]);
  const dots = fallingDots(next.draws, curveChart(chart), POSTS, histX, GEO_HIST.y0 + 0.4, phase(t, 0, 0.7));
  const hist = histInOf(next.draws, STEP_HIST, null, phase(t, 0.35, 1), phase(t, 0, 0.15), phase(t, 0.9, 1));
  return mainScene({ chart, hist, dots, caption: CAPTIONS[2] });
}

// ───────────────────────────── wzory ─────────────────────────────

function meanFormula(name: string, k: number, n: number, mean: number, tag: string): LiveFormula {
  return {
    result: { label: `średnia przekonania o buildzie ${name}`, value: mean, text: pct1(mean), tag },
    expr: [{ label: '(awarie + 1)', value: k + 1, text: `(${fmtInt(k)} + 1)`, tag }, '/', { label: '(sesje + 2)', value: n + 2, text: `(${fmtInt(n)} + 2)` }],
    note: 'Płaskie przekonanie dokłada jedną wirtualną awarię i jedną wirtualną sesję bez awarii.',
  };
}
const chanceFormula = (d: Draws): LiveFormula => {
  const c = countAbove(d.diff, 0);
  return {
    result: { label: 'szansa, że zmiana jest poprawą', value: c / d.diff.length, text: pct1(c / d.diff.length), tag: 'poprawa' },
    expr: [{ label: 'pary, w których odsetek po < odsetek przed', value: c, text: fmtInt(c), tag: 'poprawa' }, '/', { label: 'wszystkie pary', value: d.diff.length, text: fmtInt(d.diff.length) }],
  };
};
const aboveFormula = (d: Draws): LiveFormula => {
  const c = countAbove(d.diff, THRESHOLD_PP);
  return {
    result: { label: `szansa, że poprawa przekracza ${pkt(THRESHOLD_PP)}`, value: c / d.diff.length, text: pct1(c / d.diff.length), tag: 'powyzej-progu' },
    expr: [{ label: `pary z różnicą > ${pkt(THRESHOLD_PP)}`, value: c, text: fmtInt(c), tag: 'powyzej-progu' }, '/', { label: 'wszystkie pary', value: d.diff.length, text: fmtInt(d.diff.length) }],
  };
};
const bayesFormula = (): LiveFormula => {
  const diff = HIST_SUM_PARTS.diff, same = HIST_SUM_PARTS.same;
  return {
    result: { label: 'czynnik Bayesa', value: HIST_SUM.bf, text: bf2(HIST_SUM.bf), tag: 'iloraz' },
    expr: [{ label: 'jak dobrze dane pasują do opowieści „różne” (na 10 000 światów)', value: diff * 10_000, text: per10k(diff), tag: 'iloraz' }, '/', { label: 'jak dobrze pasują do opowieści „takie same”', value: same * 10_000, text: per10k(same) }],
  };
};

// ───────────────────────────── predykcja ─────────────────────────────

const predictChance: PredictTask = {
  kind: 'predykcja', id: PREDICT_CHANCE, title: 'jak pewna jest poprawa',
  prompt: `Obie krzywe nachodzą na siebie, ale pomarańczowa leży bliżej niższych odsetków. **Jaka jest szansa, że build ${BUILD_AFTER} ma niższy prawdziwy odsetek awarii niż build ${BUILD_BEFORE}?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 50, max: 100, step: 1, format: (v) => `${fmtNum(v, 0)}%` },
  hints: [
    'Pytanie dotyczy prawdziwych odsetków, nie tego, co wyszło w danych. Krzywe pokazują, jakie prawdziwe odsetki są wiarygodne.',
    'Wyobraź sobie wiele par: z każdej krzywej jeden wiarygodny odsetek. Szukamy odsetka par, w których pomarańczowy jest niższy. Nachodzenie krzywych sprawia, że to nie jest pewność.',
    `Przy tych krzywych wychodzi ok. ${pct1(FLAT_SUM.chance)} par z niższym odsetkiem „po”. Średnie krzywych to ${pct1(FLAT_SUM.meanB)} i ${pct1(FLAT_SUM.meanA)}, a ich przedziały wiarygodności nakładają się tylko częściowo.`,
  ],
  explanation: 'Szansa poprawy wynika z samych krzywych przekonań: to udział par odsetków, w których build po ma niższy odsetek awarii. Nie jest to „1 − p” ani pewność.',
  reveal: (answer, state) => {
    const d = (state as State).draws!;
    const live = countAbove(d.diff, 0);
    const g = Number(answer) / 100;
    const verdict = chanceVerdict(g, FLAT_SUM.chance, [NAIVE, SURE]);
    const nearNaive = Math.abs(g - NAIVE) <= 0.03 && g < FLAT_SUM.chance;
    const comment =
      verdict === 'trafione'
        ? 'Tak. Pomarańczowa krzywa leży przeważnie po lewej od niebieskiej, ale krzywe się nakładają, więc to wysoka szansa, nie pewność.'
        : nearNaive
          ? `To „1 − p”: wartość p liczy się przy założeniu, że buildy się nie różnią, a szansa poprawy z samych krzywych przekonań. To dwa różne rachunki, więc „1 − p” (${pct1(NAIVE)}) nie jest szansą poprawy.`
          : verdict === 'blisko'
            ? 'Rozumowanie dobre: szansa jest wysoka, ale nie pewna. Rachunek na parach wychodzi trochę inaczej.'
            : g > FLAT_SUM.chance
              ? `Pewność byłaby, gdyby krzywe się nie nakładały. Ich przedziały wiarygodności nakładają się (${rangeText(FLAT_SUM.ciB)} i ${rangeText(FLAT_SUM.ciA)}), więc część par ma odwrotny porządek.`
              : 'Pomarańczowa krzywa leży wyraźnie bliżej niższych odsetków, więc większość par ma niższy odsetek „po”. Policz pary, nie ufaj samemu odczuciu z nakładania.';
    return { truthText: `ok. ${pct1(FLAT_SUM.chance)} (w tym losowaniu ${fmtInt(live)} z ${fmtInt(d.diff.length)} par)`, verdict, comment };
  },
  samples: { correct: Math.round(FLAT_SUM.chance * 100), wrong: Math.round(NAIVE * 100) },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'przekonania', title: 'Dwa przekonania',
    what: `Z lekcji 6.12: [[przekonanie wstępne]] plus dane daje [[przekonanie zaktualizowane]], osobno dla każdego buildu. Przekonanie wstępne ${betaText(FLAT)} to „każdy odsetek awarii równie możliwy”, czyli jedna wirtualna awaria i jedna wirtualna sesja bez awarii. Build ${BUILD_BEFORE}: ${fmtInt(K_BEFORE)} awarii w ${sesji(N_BEFORE)} (${rate2(rateB)}), przekonanie ${betaText(FLAT_SUM.postB)}. Wzór: średnia przekonania = (awarie + 1) / (sesje + 2) = (${fmtInt(K_BEFORE)} + 1) / (${fmtInt(N_BEFORE)} + 2) = ${fmtInt(K_BEFORE + 1)} / ${fmtInt(N_BEFORE + 2)} = ${pct1(FLAT_SUM.meanB)}. Build ${BUILD_AFTER}: ${fmtInt(K_AFTER)} awarii w ${sesji(N_AFTER)} (${rate2(rateA)}), przekonanie ${betaText(FLAT_SUM.postA)}, średnia ${fmtInt(K_AFTER + 1)} / ${fmtInt(N_AFTER + 2)} = ${pct1(FLAT_SUM.meanA)}.`,
    why: `Niepewność każdego odsetka widać jako szerokość krzywej. [[przedział wiarygodności|Przedział wiarygodności]] ${PCT_LEVEL} (odcinek pod osią) dla buildu ${BUILD_BEFORE} to ${rangeText(FLAT_SUM.ciB)}, dla buildu ${BUILD_AFTER} ${rangeText(FLAT_SUM.ciA)}. Krzywe nachodzą na siebie, więc z samych średnich nie wiadomo, jak pewna jest poprawa. To policzymy w kroku ${stepNo('szansa')}.`,
    formulas: () => [meanFormula(BUILD_BEFORE, K_BEFORE, N_BEFORE, FLAT_SUM.meanB, 'przed'), meanFormula(BUILD_AFTER, K_AFTER, N_AFTER, FLAT_SUM.meanA, 'po')],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 1.6, lead: 'Dokładamy dane obu buildów do przekonania wstępnego.', frame: frameBeliefs },
  },
  {
    id: 'szansa', title: 'Szansa poprawy', predict: predictChance,
    what: (s) => {
      const d = s.draws!, c = countAbove(d.diff, 0), n = d.diff.length;
      return `Z niebieskiej krzywej losujemy jeden odsetek, z pomarańczowej drugi. Taka para to jeden możliwy świat: „tak mogą wyglądać prawdziwe odsetki obu buildów”. Powtarzamy to ${fmtInt(n)} razy. Różnicę (odsetek przed − odsetek po) każdej pary kładziemy na histogramie: pomarańczowe słupki to pary z niższym odsetkiem „po”, niebieskie to reszta. Wzór: szansa, że zmiana jest poprawą = pary, w których odsetek po < odsetek przed / wszystkie pary = ${fmtInt(c)} / ${fmtInt(n)} = ${pct1(c / n)}. To [[szansa, że zmiana jest poprawą]] (posterior probability of improvement), tu liczona z tego losowania.`;
    },
    why: `To odpowiedź na pytanie szefa, w jego słowach: szansa, że build ${BUILD_AFTER} ma niższy odsetek awarii niż ${BUILD_BEFORE}. Jest warunkowa na przekonaniu wstępnym, tu płaskim, więc inne przekonanie da inną liczbę (krok ${stepNo('odpowiedz')}). Inne ziarno przesunie wynik o kilka dziesiątych punktu procentowego, bo losujemy pary; rachunek dokładny jest w kroku ${stepNo('odpowiedz')}.`,
    formulas: (s) => [chanceFormula(s.draws!)],
    apply: (s, env) => ({ ...s, phase: 2, draws: drawPairs(env, FLAT_SUM.postB, FLAT_SUM.postA, DRAWS) }),
    animate: { duration: 3, lead: 'Z obu krzywych spadają pary kropek: jedna niebieska, jedna pomarańczowa. Ich różnica ląduje na wykresie niżej.', frame: framePairs },
  },
  {
    id: 'o-ile', title: 'O ile lepiej',
    what: (s) => {
      const d = s.draws!, c = countAbove(d.diff, THRESHOLD_PP), n = d.diff.length, st = diffStatsOf(d);
      return `Ten sam histogram, ostrzejsze pytanie: czy poprawa jest warta uwagi? Jako [[próg ważności]] z lekcji 7.5 przyjmujemy ${fmtNum(THRESHOLD_PP)} [[punkt procentowy]] awarii (przerywana kreska). W tym losowaniu średnia różnica to ${pkt(st.mean)}, a środkowe ${PCT_LEVEL} par leży od ${fmtSigned(st.lo, 1)} do ${fmtSigned(st.hi, 1)} ${ppWord(fmtSigned(st.hi, 1))}. Wzór: szansa, że poprawa przekracza ${pkt(THRESHOLD_PP)} = pary z różnicą > ${pkt(THRESHOLD_PP)} / wszystkie pary = ${fmtInt(c)} / ${fmtInt(n)} = ${pct1(c / n)}.`;
    },
    why: (s) => {
      const d = s.draws!;
      return `„Lepszy o cokolwiek” mało znaczy: zmiana o ułamek punktu procentowego niczego w produkcie nie zmienia. Liczy się szansa poprawy wartej uwagi, dlatego raport podaje obie liczby: ${pct1(countAbove(d.diff, 0) / d.diff.length)} dla poprawy w ogóle i ${pct1(countAbove(d.diff, THRESHOLD_PP) / d.diff.length)} dla poprawy ponad ${pkt(THRESHOLD_PP)}. Druga jest mniejsza, bo część par ma poprawę mniejszą niż próg. Pozostaje drugie pytanie szefa: czy dane w ogóle przemawiają za „buildy się różnią”?`;
    },
    formulas: (s) => [aboveFormula(s.draws!)],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'czynnik', title: 'Czynnik Bayesa (idea)',
    what: `Dwie opowieści o świecie. „Takie same”: oba buildy mają jeden wspólny odsetek awarii. „Różne”: każdy build ma własny odsetek. W obu opowieściach przekonanie wstępne to ${betaText(HISTORY)}, czyli „buildy mają zwykle ok. ${fmtPct(HISTORY.a / (HISTORY.a + HISTORY.b))} awarii, pewność jak po ${fmtInt(HISTORY_WEIGHT)} sesjach”. Każda opowieść, zanim zobaczy dane, rozkłada swoje przewidywania na wszystkie możliwe liczby awarii. Pytamy, która dokładnie ${fmtInt(K_BEFORE)} i ${fmtInt(K_AFTER)} awarii przewidziała lepiej. Z ${fmtInt(10_000)} światów z opowieści „takie same” takie liczby miałoby przeciętnie ${per10k(HIST_SUM_PARTS.same)}, z opowieści „różne” ${per10k(HIST_SUM_PARTS.diff)}. Wzór: czynnik Bayesa = jak dobrze dane pasują do opowieści „różne” / jak dobrze pasują do opowieści „takie same” = ${per10k(HIST_SUM_PARTS.diff)} / ${per10k(HIST_SUM_PARTS.same)} = ${bf2(HIST_SUM.bf)}. To [[czynnik Bayesa]] (Bayes factor).`,
    why: `To odpowiedź na drugie pytanie szefa. Wynik ${bf2(HIST_SUM.bf)} : 1 to prawie remis: dane same nie rozstrzygają, czy buildy się różnią. Liczymy go dokładnie, z funkcji beta, bez losowania; wyprowadzenie pomijamy. Czynnik Bayesa zależy od przekonania wstępnego mocniej niż szansa poprawy, co pokaże pułapka 2. Bierzemy tu przekonanie z historii, a nie płaskie. Płaskie kazałoby opowieści „różne” rozłożyć przewidywania na wszystkie odsetki od 0 do 100%, więc każde konkretne dane byłyby dla niej mało prawdopodobne. Przy płaskim czynnik spada do ${bf2(summarize(PRIORS.plaskie, DATA).bf)}, czyli za „takie same” (krok ${stepNo('odpowiedz')}, pułapka 2).`,
    formulas: () => [bayesFormula()],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Przy płaskim przekonaniu wstępnym szansa, że build ${BUILD_AFTER} ma niższy odsetek awarii niż build ${BUILD_BEFORE}, to ${pct1(FLAT_SUM.chance)}, a że niższy o ponad ${pkt(THRESHOLD_PP)} — ${pct1(FLAT_SUM.chanceAbove)} (rachunek dokładny, bez losowania). Przy przekonaniu z historii ${betaText(HISTORY)} szansa poprawy to ${pct1(HIST_SUM.chance)}, a przy mocnym ${betaText(STRONG)} (waga ${fmtInt(STRONG_WEIGHT)} sesji) tylko ${pct1(STRONG_SUM.chance)}. Czynnik Bayesa przy przekonaniu z historii to ${bf2(HIST_SUM.bf)}, więc dowód na „różne” jest słaby; przy płaskim wychodzi ${bf2(summarize(PRIORS.plaskie, DATA).bf)}, czyli dane wolą „takie same”. Obok test częstościowy: p = ${fmtP(TEST.twoSided)} dwustronnie i ${fmtP(TEST.oneSided)} jednostronnie. To odpowiedź na inne pytanie.`,
    why: `Te liczby odpowiadają na pytanie szefa, ale zależą od przekonania wstępnego, więc raport musi je podać (lekcja 11.17). Szansa poprawy to nie „1 − p”: tu 1 − ${fmtP(TEST.oneSided)} = ${fmtFixed(ONE_MINUS_P, 3)} prawie zgadza się z ${pct1(FLAT_SUM.chance)}, bo przy płaskim przekonaniu i dużej próbie oba rachunki dają zwykle podobne liczby. To przybliżenie, nie tożsamość: odpowiadają na różne pytania, a przy mocniejszym przekonaniu wstępnym liczby się rozjeżdżają (pułapka 1).`,
    apply: (s) => ({ ...s, phase: 5 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.13',
  title: 'Jaka jest szansa, że nowy build jest lepszy?',
  part: 7,
  level: 'dodatek',
  requires: ['6.12'],
  defaultSeed: DEFAULT_SEED_7_13,
  question: `Odsetek sesji z awarią: build ${BUILD_BEFORE} — ${fmtInt(K_BEFORE)} na ${fmtInt(N_BEFORE)} (${rate2(rateB)}), build ${BUILD_AFTER} — ${fmtInt(K_AFTER)} na ${fmtInt(N_AFTER)} (${rate2(rateA)}). Test różnicy dwóch odsetków daje [[wartość p]] = ${fmtP(TEST.twoSided)}. Szef pyta wprost: „nie interesuje mnie p — jaka jest szansa, że build ${BUILD_AFTER} jest lepszy?” Da się odpowiedzieć na *jego* pytanie? I jak bardzo dane przemawiają za „buildy się różnią” zamiast „są takie same”?`,
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;

/** Do testu: liczby pokazywane w krokach. */
export const SHOWN = { FLAT_SUM, HIST_SUM, STRONG_SUM, TEST, NAIVE, POSTS };
