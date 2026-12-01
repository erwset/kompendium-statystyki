/**
 * Lekcja 5.22 — Skalowanie z próby do całości: liczba / szansa, błąd standardowy (próba zdarzeń i próba sesji),
 * zakres oszacowania, szkice przybliżone.
 */
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { sd } from '../../stats/describe';
import {
  CLUSTER_M, DEFAULT_SEED_522, N_EVENTS, P, SAMPLE_ROWS, SESSIONS_IN_SAMPLE, SIMS, SPLIT_SIZES, STREAM_SAMPLE, STREAM_SIM, STREAM_SIM_S,
  TRUE_ERRORS, WEIGHT, accuracy, central95, clusters, drawCount, estimate, rangeOf, rangeVerdict, rootShown, round100, seEventsShown,
  seEventsTrue, seGroups, sessionSplit, simEvents, simGroups, splitSumSq, stepNo,
} from './model';
import { DOMAIN, HIST_MAX, Y_W1, Y_W2, sceneOf, seText, whiskerLabel, type ViewOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Liczba render_error w podpróbce (losowana w setup, pokazana w kroku 1). */
  k: number;
  /** Oszacowania z 1 000 podpróbek zdarzeń (krok 3) i sesji (krok 5). */
  sims: readonly number[] | null;
  simsS: readonly number[] | null;
}

const P_TEXT = fmtNum(P, 2), PCT = fmtPct(P);
const est = (s: State): number => estimate(s.k, P);
const seE = (s: State): number => seEventsShown(s.k, P);
const split = (s: State): number[] => sessionSplit(s.k);
const seS = (s: State): number => seGroups(splitSumSq(split(s)), P);
const sessionsOn = (env: Env): boolean => env.params.sesje !== false;
const splitText = (s: State): string => fmtList(split(s).map((c, i) => `${fmtCount(c, 'sesja', 'sesje', 'sesji')} po ${fmtInt(SPLIT_SIZES[i])}`).filter((_, i) => split(s)[i] > 0));

const setup = (env: Env): State => ({ phase: 0, k: drawCount(env.rng(STREAM_SAMPLE), TRUE_ERRORS, P), sims: null, simsS: null });

function opts(s: State, env: Env): ViewOpts {
  const o: ViewOpts = { k: s.phase >= 1 ? s.k : null, stretch: s.phase >= 2 ? 1 : 0, strips: true, domain: DOMAIN, truth: TRUE_ERRORS, hist: null, marker: null, whiskers: [], cards: false,
    caption: 'Niebieski pas to cała baza miesiąca. Przerywana kreska to prawdziwa liczba błędów, której analityk nie zna.' };
  if (s.phase === 1) o.caption = `Pomarańczowy pas to podpróbka: ${PCT} zdarzeń bazy. Bez skalowania jest wąska jak ${PCT} pasa bazy.`;
  if (s.phase === 2) { o.marker = est(s); o.caption = `Każdy wiersz podpróbki zastępuje ${fmtInt(WEIGHT)} zdarzeń bazy, więc pas rozciąga się na całą bazę.`; }
  if (s.phase >= 3 && s.phase <= 5) {
    const sess = s.phase === 5 && sessionsOn(env) && s.simsS !== null;
    o.hist = { sims: sess ? s.simsS! : s.sims!, n: SIMS, max: HIST_MAX, note: `oszacowania z ${fmtInt(SIMS)} podpróbek ${PCT} ${sess ? 'sesji' : 'zdarzeń'}` };
    if (s.phase === 3) { o.marker = est(s); o.caption = 'Każdy słupek zlicza oszacowania z nowych podpróbek tej samej bazy.'; }
    else {
      o.whiskers = [{ key: 'w1', est: est(s), se: sess ? seS(s) : seE(s), y: Y_W1, label: whiskerLabel('', est(s), sess ? seS(s) : seE(s)) }];
      o.caption = sess ? 'Próba sesji: histogram i wąsy są szersze, choć oszacowanie jest to samo.' : 'Wąsy: oszacowanie ± dokładność (2 błędy standardowe) policzone z jednej próby.';
    }
  }
  if (s.phase === 6) { o.cards = true; o.caption = 'Szkic czyta każdy wiersz pełnej tabeli, ale pamięta tylko małe streszczenie.'; }
  if (s.phase >= 7) {
    o.whiskers = [
      { key: 'w1', est: est(s), se: seE(s), y: Y_W1, label: whiskerLabel('próba zdarzeń: ', est(s), seE(s)) },
      { key: 'w2', est: est(s), se: seS(s), y: Y_W2, label: whiskerLabel('próba sesji: ', est(s), seS(s)) },
    ];
    o.caption = 'Ta sama liczba w próbie, dwa zakresy: zależnie od tego, co losowano.';
  }
  return o;
}
const view = (s: State, env: Env): SceneSpec => sceneOf(opts(s, env));

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
function scaleFormula(s: State): LiveFormula {
  return { result: term('oszacowanie liczby', est(s), fmtInt(est(s)), 'oszacowanie'),
    expr: [term('liczba w próbie', s.k, fmtInt(s.k), 'proba'), '/', term('szansa wylosowania', P, P_TEXT)] };
}
function rangeFormulas(s: State, se: number, seLabel: string): LiveFormula[] {
  const acc = accuracy(se), [lo, hi] = rangeOf(est(s), se);
  return [
    { result: term('dokładność', acc, fmtInt(acc), 'zakres'), expr: ['2', '×', term(seLabel, se, seText(se))] },
    { result: term('dolna granica zakresu', lo, fmtInt(lo), 'zakres'), expr: [term('oszacowanie', est(s), fmtInt(est(s)), 'oszacowanie'), '−', term('dokładność', acc, fmtInt(acc))] },
    { result: term('górna granica zakresu', hi, fmtInt(hi), 'zakres'), expr: [term('oszacowanie', est(s), fmtInt(est(s)), 'oszacowanie'), '+', term('dokładność', acc, fmtInt(acc))] },
  ];
}
function eventSeFormula(s: State): LiveFormula {
  const r = rootShown(s.k, P);
  return { result: term('błąd standardowy', seE(s), seText(seE(s))),
    expr: [term('√(liczba w próbie × (1 − szansa))', r, fmtFixed(r, 3), 'proba'), '/', term('szansa wylosowania', P, P_TEXT)],
    note: `√(${fmtInt(s.k)} × (1 − ${P_TEXT})) = ${fmtFixed(r, 3)}` };
}
function sessionFormulas(s: State): LiveFormula[] {
  const c = split(s), sq = splitSumSq(c), factor = (1 - P) / (P * P), se = seS(s);
  const sqExpr: Array<string | ReturnType<typeof term>> = [];
  c.forEach((n, i) => {
    if (i > 0) sqExpr.push('+');
    sqExpr.push(term(`sesji z ${fmtInt(SPLIT_SIZES[i])} ${SPLIT_SIZES[i] === 1 ? 'błędem' : 'błędami'}`, n, fmtInt(n), 'proba'), '×', term(`${fmtInt(SPLIT_SIZES[i])}²`, SPLIT_SIZES[i] ** 2, fmtInt(SPLIT_SIZES[i] ** 2)));
  });
  return [
    { result: term('suma kwadratów błędów w sesjach', sq, fmtInt(sq), 'proba'), expr: sqExpr },
    { result: term('błąd standardowy (próba sesji)', se, seText(se)), expr: ['√(', term('(1 − szansa) / szansa²', factor, fmtInt(factor)), '×', term('suma kwadratów', sq, fmtInt(sq), 'proba'), ')'],
      note: `(1 − ${P_TEXT}) / ${P_TEXT}² = ${fmtNum(1 - P, 2)} / ${fmtNum(P * P, 4)} = ${fmtInt(factor)}` },
    ...rangeFormulas(s, se, 'błąd standardowy (próba sesji)').slice(0, 1),
    { result: term('ile razy większy błąd', se / seE(s), fmtFixed(se / seE(s), 2)), expr: [term('błąd przy próbie sesji', se, seText(se)), '/', term('błąd przy próbie zdarzeń', seE(s), seText(seE(s)))] },
  ];
}

// ── predykcja zakresu (krok 3) ──
export const PREDICT_RANGE = '5.22-p-zakres';
const TRUE_SE = seEventsTrue(TRUE_ERRORS, P);
const DEFAULT_SIMS = simEvents(makeEnv(DEFAULT_SEED_522, {}).rng(STREAM_SIM), TRUE_ERRORS, P);
const DEFAULT_95 = central95(DEFAULT_SIMS);
const predictRange: PredictTask = {
  kind: 'predykcja', id: PREDICT_RANGE, title: 'jak szeroko rozrzucą się oszacowania',
  prompt: `Zaraz wylosujemy ${fmtInt(SIMS)} nowych podpróbek ${PCT} z tej samej bazy i z każdej policzymy oszacowanie liczby błędów. **W jakim zakresie zmieści się środkowe 95% tych oszacowań?** Zaznacz zakres suwakiem.`,
  input: { type: 'range', min: 5_000, max: 13_000, step: 100, format: (v) => fmtInt(v) },
  hints: [
    `Pomyśl najpierw, o ile może się zmienić sama liczba błędów w próbie: o jeden, o kilka, o kilkanaście? Potem przypomnij sobie, ile zdarzeń bazy zastępuje jedno zdarzenie próby.`,
    `Średnio w próbie jest ${fmtInt(TRUE_ERRORS)} × ${P_TEXT} = ${fmtCount(TRUE_ERRORS * P, 'błąd', 'błędy', 'błędów')}, a ta liczba rozrzuca się typowo o √(${fmtInt(TRUE_ERRORS * P)} × ${fmtNum(1 - P, 2)}) ≈ ${fmtFixed(Math.sqrt(TRUE_ERRORS * P * (1 - P)), 1)} zdarzenia. Każde zdarzenie próby to ${fmtInt(WEIGHT)} zdarzeń bazy.`,
    `Typowy rozrzut oszacowania ≈ ${fmtFixed(Math.sqrt(TRUE_ERRORS * P * (1 - P)), 1)} × ${fmtInt(WEIGHT)} ≈ ${fmtInt(Math.round(TRUE_SE))}. Środkowe 95% to ok. 2 takie rozrzuty w każdą stronę od prawdy ${fmtInt(TRUE_ERRORS)}: od ok. ${fmtInt(round100(TRUE_ERRORS - 2 * TRUE_SE))} do ${fmtInt(round100(TRUE_ERRORS + 2 * TRUE_SE))}.`,
  ],
  explanation: `Jedno zdarzenie więcej albo mniej w próbie zmienia oszacowanie o ${fmtInt(WEIGHT)}. Liczba w próbie waha się o kilkanaście, więc oszacowanie waha się o setki.`,
  reveal: (answer, state) => {
    const [a, b] = answer as [number, number], s = state as State, [lo, hi] = central95(s.sims ?? []);
    const verdict = rangeVerdict(a, b, lo, hi), narrow = Math.abs(b - a) < 0.4 * (hi - lo);
    return {
      truthText: `od ${fmtInt(Math.round(lo))} do ${fmtInt(Math.round(hi))}`, verdict,
      comment: verdict === 'trafione' ? `Dobrze. Rozrzut liczy się w setkach, bo każde zdarzenie próby waży ${fmtInt(WEIGHT)}.`
        : narrow ? `Zakres za wąski. Liczba w próbie waha się o kilkanaście zdarzeń, a każde z nich to ${fmtInt(WEIGHT)} w bazie, więc oszacowanie waha się o setki, nie o dziesiątki.`
          : 'Szerokość albo położenie się nie zgadza. Oszacowania skupiają się wokół prawdy, a ich rozrzut to ok. dwa typowe rozrzuty w każdą stronę.',
    };
  },
  samples: { correct: [round100(DEFAULT_95[0]), round100(DEFAULT_95[1])], wrong: [9_100, 9_300] },
};

const steps: Array<Step<State>> = [
  {
    id: 'proba', title: 'Liczba w próbie',
    what: (s) => `Skrót \`event_id\` wybrał każde zdarzenie miesiąca z [[szansa wylosowania|szansą wylosowania]] ${PCT}. Z ${fmtInt(N_EVENTS)} zdarzeń powstała [[podpróbka]] z ok. ${fmtInt(SAMPLE_ROWS)} wierszy. Liczymy w niej zdarzenia \`render_error\`: ${verbFor(s.k, 'jest', 'są', 'jest')} ${fmtCount(s.k, 'zdarzenie', 'zdarzenia', 'zdarzeń')}.`,
    why: `To punkt wyjścia. Sama ta liczba nic nie mówi o miesiącu, bo to tylko ${PCT} zdarzeń. W kroku ${stepNo('skalowanie')} zamienimy ją na liczbę dla całej bazy.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'skalowanie', title: 'Skalowanie',
    what: (s) => `Każde zdarzenie podpróbki zastępuje 1 / ${P_TEXT} = ${fmtInt(WEIGHT)} zdarzeń bazy: to jego [[waga]]. Dzielimy liczbę w próbie przez szansę wylosowania: ${fmtInt(s.k)} / ${P_TEXT} = ${fmtInt(est(s))}. To [[oszacowanie horvitza–thompsona]] (Horvitz–Thompson estimator) z lekcji 5.9.`,
    why: `To liczba dla zarządu. Ale inna podpróbka miałaby inną liczbę błędów i dałaby inne oszacowanie. W kroku ${stepNo('rozrzut')} sprawdzimy, jak bardzo inne.`,
    formulas: (s) => [scaleFormula(s)],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.5, lead: `Rozciągamy pas podpróbki: każdy wiersz liczymy ${fmtInt(WEIGHT)} razy.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf({ ...opts(next, env), stretch: ease(t) })) },
  },
  {
    id: 'rozrzut', title: 'Jak bardzo może się mylić', predict: predictRange,
    what: (s) => {
      const [lo, hi] = central95(s.sims!);
      return `Losujemy ${fmtInt(SIMS)} nowych podpróbek ${PCT} z tej samej bazy i z każdej liczymy oszacowanie. Histogram zbiera je wszystkie. W tym losowaniu środkowe 95% oszacowań leży od ${fmtInt(Math.round(lo))} do ${fmtInt(Math.round(hi))}, najmniejsze to ${fmtInt(Math.min(...s.sims!))}, największe ${fmtInt(Math.max(...s.sims!))}. Nasze ${fmtInt(est(s))} to tylko jedno z takich oszacowań.`;
    },
    why: `Oszacowanie z próby ma rozrzut i trzeba go podać razem z liczbą. W prawdziwej pracy jest tylko jedna podpróbka, więc w kroku ${stepNo('wzor')} policzymy ten rozrzut wzorem z niej samej.`,
    apply: (s, env) => ({ ...s, phase: 3, sims: simEvents(env.rng(STREAM_SIM), TRUE_ERRORS, P) }),
    animate: { duration: 2.5, lead: 'Wrzucamy do histogramu oszacowania z kolejnych podpróbek.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const o = opts(next, env), n = Math.max(1, Math.round(ease(t) * SIMS));
        return sceneOf({ ...o, hist: { ...o.hist!, n, note: `oszacowania z ${fmtInt(n)} ${n === 1 ? 'podpróbki' : 'podpróbek'} ${PCT} zdarzeń` } });
      } },
  },
  {
    id: 'wzor', title: 'Wzór zamiast symulacji',
    what: (s) => {
      const [lo, hi] = rangeOf(est(s), seE(s));
      return `Liczymy rozrzut z jednej próby. Najpierw rozrzut samej liczby w próbie: √(${fmtInt(s.k)} × (1 − ${P_TEXT})) = ${fmtFixed(rootShown(s.k, P), 3)}. Każde zdarzenie próby to ${fmtInt(WEIGHT)} w bazie, więc dzielimy przez szansę i dostajemy [[błąd standardowy]] oszacowania: ${seText(seE(s))}. [[dokładność oszacowania|Dokładność]] to 2 błędy standardowe: 2 × ${seText(seE(s))} = ${fmtInt(accuracy(seE(s)))}. Zakres oszacowania: od ${fmtInt(lo)} do ${fmtInt(hi)}.`;
    },
    why: (s) => {
      const [lo, hi] = rangeOf(est(s), seE(s)), inside = lo <= TRUE_ERRORS && TRUE_ERRORS <= hi;
      return `Tak dostajemy niepewność z jednej próby, bez symulacji. Wzór daje ${seText(seE(s))}, a typowy rozrzut ${fmtInt(SIMS)} oszacowań z kroku ${stepNo('rozrzut')} to ${seText(sd(s.sims!, 0))}. ${inside ? `Prawda (${fmtInt(TRUE_ERRORS)}) leży w zakresie` : `Tym razem prawda (${fmtInt(TRUE_ERRORS)}) leży poza zakresem`}; tak policzony zakres obejmuje prawdę w ok. 95% podpróbek${inside ? '' : ', więc w ok. 5% chybia'} (pełna nazwa i sens takiego zakresu — lekcja 6.5).`;
    },
    formulas: (s) => [eventSeFormula(s), ...rangeFormulas(s, seE(s), 'błąd standardowy')],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'sesje', title: 'Gdy losowano sesje', controls: ['sesje'],
    what: (s) => `Inny wariant: podpróbka to ${PCT} sesji (ok. ${fmtInt(SESSIONS_IN_SAMPLE)}) ze wszystkimi ich zdarzeniami, więc [[jednostka losowania|jednostką losowania]] jest sesja. Błędy skupiają się w sesjach: sesja z problemem sterownika ma ich kilka. W tej próbie te same ${fmtCount(s.k, 'błąd', 'błędy', 'błędów')} ${verbFor(s.k, 'rozkłada', 'rozkładają', 'rozkłada')} się tak: ${splitText(s)}. Liczby błędów w sesjach podnosimy do kwadratu i dodajemy: ${fmtInt(splitSumSq(split(s)))}. Błąd standardowy = √((1 − szansa) / szansa² × suma kwadratów) = ${seText(seS(s))}, czyli ${krotnie(seS(s) / seE(s), 2)} więcej niż przy próbie zdarzeń.`,
    why: (s) => `Ta sama liczba ${fmtInt(s.k)}, ale niepewność ${krotnie(seS(s) / seE(s), 2)} większa. Niezależne są sesje, nie zdarzenia ([[efekt schematu]], lekcja 5.8): wylosowanie jednej sesji z kilkoma błędami dorzuca je wszystkie naraz. Przełącznik „Próba sesji” pod sceną zamienia histogram ${fmtInt(SIMS)} podpróbek sesji na histogram podpróbek zdarzeń i z powrotem.`,
    formulas: (s) => sessionFormulas(s),
    apply: (s, env) => ({ ...s, phase: 5, simsS: simGroups(env.rng(STREAM_SIM_S), clusters(TRUE_ERRORS, CLUSTER_M), P) }),
  },
  {
    id: 'szkice', title: 'Czego nie skalujemy: szkice',
    what: 'Liczby unikalnych graczy z błędem ani p99 czasu klatki nie da się przeskalować z podpróbki (lekcja 5.21). [[szkic przybliżony|Szkic przybliżony]] (sketch) liczy je na CAŁEJ tabeli w małej pamięci. HyperLogLog zamienia identyfikator gracza na skrót z bitów i zapamiętuje najdłuższe serie zer na początku; z nich szacuje liczbę unikalnych (w BigQuery `APPROX_COUNT_DISTINCT`, `HLL_COUNT.*`). t-digest trzyma skompresowane środki grup wartości, gęściej przy końcach rozkładu, więc dobrze odtwarza skrajne percentyle (BigQuery ma własne przybliżone `APPROX_QUANTILES`).',
    why: 'Szkic widzi każdy wiersz. Jego błąd bierze się z kompresji, nie z losowania, więc nie wolno go liczyć na podpróbce i mnożyć przez wagę. Skróty identyfikatorów zna lekcja 4.12.',
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const [lo, hi] = rangeOf(est(s), seE(s)), [loS, hiS] = rangeOf(est(s), seS(s));
      return `Zdanie do raportu: „W październiku było ok. ${fmtInt(round100(est(s)))} błędów renderowania (przy próbie ${PCT} zdarzeń: od ok. ${fmtInt(round100(lo))} do ${fmtInt(round100(hi))})”. Jeśli próba była po sesjach: od ok. ${fmtInt(round100(loS))} do ${fmtInt(round100(hiS))}. Unikalnych graczy z błędem liczymy szkicem: \`APPROX_COUNT_DISTINCT(uzytkownik)\` na pełnej tabeli z filtrem typu.`;
    },
    why: 'Zarząd dostaje jedną liczbę i jej zakres. Bez zakresu nie wiadomo, czy różnica kilkuset błędów między miesiącami to zmiana, czy los.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.22',
  title: `Błędy w próbie ${PCT} — ile w całej bazie?`,
  part: 5,
  level: 'rdzeń',
  requires: ['5.9'],
  defaultSeed: DEFAULT_SEED_522,
  question: (s) => `Analizę błędów renderowania za październik zrobiono na podpróbce: ${PCT} zdarzeń wybranych skrótem \`event_id\` z ${fmtNum(N_EVENTS / 1e6, 1)} mln. W podpróbce ${verbFor(s.k, 'jest', 'są', 'jest')} ${fmtCount(s.k, 'zdarzenie', 'zdarzenia', 'zdarzeń')} \`render_error\`. Zarząd pyta: „ile było błędów renderowania w całym miesiącu?” i chce jednej liczby. Jaką liczbę podać i z jaką niepewnością? Co się zmieni, gdy podpróbkę losowano po sesjach, a nie po zdarzeniach? I jak policzyć unikalnych graczy z błędem, skoro tego nie da się przeskalować?`,
  params: [{ id: 'sesje', label: 'Próba sesji', help: `Włączone: ${fmtInt(SIMS)} podpróbek ${PCT} sesji. Wyłączone: ${fmtInt(SIMS)} podpróbek ${PCT} zdarzeń.`, kind: 'toggle', default: true }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
