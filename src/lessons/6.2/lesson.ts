/**
 * LEKCJA 6.2 „Jak szeroki jest rozkład z prób, gdy mam tylko jedną próbę?” — błąd standardowy.
 *
 * Układ plików lekcji:
 *   model.ts   — populacja Areny, próby, rachunek bez losowania, dane pułapek,
 *   scene.ts   — dwa piętra: sesje próby u góry, histogram wyników z prób na dole (ta sama skala),
 *   lesson.ts  — stan, siedem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasło „błąd standardowy” (definicja z listy bazowej, bez zmian).
 *
 * Stan = faza + surowe losowania: populacja 2 000 sesji (czas klatki, przycięcie), 1 000 prób po 25 sesji
 * (numery sesji i wyniki), sumy par sesji (krok 2) i — w kroku 3 — próby o liczebności z suwaka.
 */
import { phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DEFAULT_SEED_6_2,
  FEW,
  N_BASE,
  N_POP,
  N_PRED,
  N_VALUES,
  SHRINK,
  STEP_ORDER,
  T3,
  TRIALS,
  drawTrials,
  fpc,
  neededN,
  pairSums,
  population,
  roundTo,
  seFormula,
  shownSd,
  spreadOf,
  stepNo,
  sumRoute,
  trialIdx,
  type Population,
  type StepId,
  type Trials,
} from './model';
import { L_STEPS, PROP_TOP_TITLE, f1, f2, f3, ms, pairScene, pct, pp, probGen, scene, sesjach, sesji, sesjiGen, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  pop: Population;
  /** TRIALS prób po N_BASE sesji. */
  base: Trials;
  /** Sumy dwóch losowych sesji (krok 2). */
  pairs: Float64Array;
  /** Krok 3: próby o liczebności z suwaka. */
  slide: Trials | null;
}

export const PREDICT_100 = '6.2-p-sto';
/** Krok 5: środek stosu kresek na osi czasu klatki (ms). */
export const DASH_CENTER = 28;

function setup(env: Env): State {
  return { phase: 'pytanie', pop: population(env), base: drawTrials(env, 'arena', N_BASE), pairs: pairSums(env), slide: null };
}

const sliderN = (env: Env): number => {
  const v = Number(env.params.n);
  return N_VALUES.includes(v) ? v : N_PRED;
};
const krok = (id: StepId): string => fmtInt(stepNo(id));

// ───────────────────────────── liczby pokazywane ─────────────────────────────

/** Wszystko, co kroki pokazują o próbie analityka (próba numer 1) i o symulacji. */
export function numbers(s: State) {
  const { sd, variance } = shownSd(s.pop);
  const sim = spreadOf(s.base.means);
  const m0 = s.base.means[0];
  const s0 = roundTo(s.base.sds[0], 2);
  const est = s0 / Math.sqrt(N_BASE);
  return { sd, variance, sim, m0, s0, est, formula: seFormula(sd, N_BASE) };
}

/** Krok 5: szacunki z pierwszych FEW prób (na pokazanych odchyleniach). */
export function fewEstimates(s: State): number[] {
  return Array.from(s.base.sds.subarray(0, FEW), (v) => roundTo(v, 2) / Math.sqrt(N_BASE));
}

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const rootN = (n: number): FormulaTerm => term('pierwiastek z liczebności', Math.sqrt(n), fmtInt(Math.sqrt(n)), 'proba');

/** Odchylenie wyników z prób: pierwiastek z (suma kwadratów / liczba prób). */
export function simFormula(label: string, xs: Float64Array, tag: string, digits = 1, resultDigits = 3): LiveFormula {
  const sp = spreadOf(xs, digits);
  return {
    result: term(label, sp.sd, fmtFixed(sp.sd, resultDigits), tag),
    expr: ['pierwiastek z (', term('suma kwadratów odległości wyników od ich średniej', sp.ssShown, fmtFixed(sp.ssShown, digits), tag), '/', term('liczba prób', sp.count, fmtInt(sp.count)), ')'],
  };
}

function formulaSe(sd: number, n: number, label = 'błąd standardowy ze wzoru (ms)'): LiveFormula {
  return { result: term(label, seFormula(sd, n), f3(seFormula(sd, n)), 'blad-wzor'), expr: [term('odchylenie populacji', sd, f2(sd), 'rozrzut'), '/', rootN(n)] };
}

// ───────────────────────────── obraz ─────────────────────────────

const TOP_MS = 'średni czas klatki sesji (ms)';
const BOT_MS = 'średnia z próby (ms)';

function sampleTop(s: State, t: Trials, k = 0): Pick<Look, 'dots' | 'sample'> {
  const idx = trialIdx(t, k);
  const xs = Array.from(idx, (i) => s.pop.frame[i]);
  const m = t.means[k];
  const sd = t.sds[k];
  return {
    dots: { xs, color: () => 'blue', info: (i) => `sesja ${fmtInt(idx[i] + 1)}: ${ms(xs[i])}` },
    sample: { mean: m, meanText: `średnia z próby: ${ms(m)}`, sd, sdText: `rozrzut sesji: ± ${ms(sd)}` },
  };
}

function propTop(s: State): Pick<Look, 'dots' | 'sample'> {
  const idx = trialIdx(s.base, 0);
  const xs = Array.from(idx, (i) => s.pop.clip[i]);
  const p = s.base.props[0];
  return {
    dots: { xs, color: (i) => (xs[i] ? 'orange' : 'blue'), info: (i) => `sesja ${fmtInt(idx[i] + 1)}: ${xs[i] ? 'przycięcie' : 'gładko'}` },
    sample: { mean: p, meanText: `odsetek w próbie: ${pct(p)}`, sd: Math.sqrt(p * (1 - p)), sdText: `rozrzut tak/nie: ± ${f2(Math.sqrt(p * (1 - p)))}` },
  };
}

const truthMs = (s: State): Look['truth'] => ({ value: s.pop.mean, text: `prawdziwa średnia: ${ms(s.pop.mean)}` });
const simSeg = (xs: Float64Array, label = 'błąd standardowy'): Look['sim'] => {
  const sp = spreadOf(xs);
  return { center: sp.center, half: sp.sd, text: `${label}: ± ${ms(sp.sd)}` };
};

const scaleCache = new WeakMap<Float64Array, number>();
function scaleOf(...sets: Float64Array[]): number {
  let m = 1;
  for (const xs of sets) {
    let v = scaleCache.get(xs);
    if (v === undefined) {
      const counts = new Map<number, number>();
      for (let i = 0; i < xs.length; i++) {
        const b = Math.floor((xs[i] - 10) / 0.25);
        counts.set(b, (counts.get(b) ?? 0) + 1);
      }
      v = Math.max(1, ...counts.values());
      scaleCache.set(xs, v);
    }
    m = Math.max(m, v);
  }
  return m;
}

function caption(s: State, ph: Phase): string {
  const n = s.slide?.n ?? N_BASE;
  switch (ph) {
    case 'pytanie':
      return `U góry ${sesji(N_BASE)} jednej próby z Areny: niebieskie kropki, pomarańczowa kreska to ich średnia, poziomy odcinek to ± jedno odchylenie sesji.`;
    case 'nazwa':
      return `Na dole: średnie z ${probGen(TRIALS)} po ${sesjiGen(N_BASE)} (pomarańczowe słupki), przerywana linia to prawdziwa średnia Areny.`;
    case 'pierwiastek':
      return `U góry: ${fmtInt(N_POP)} sesji jako odległość od średniej. Na dole: ${fmtInt(TRIALS)} sum dwóch losowych sesji. Przerywany szary odcinek: gdyby rozrzut rósł dwa razy.`;
    case 'cztery':
      return `Pomarańczowe słupki: średnie z prób po ${sesjiGen(n)}${n === N_BASE ? '' : `; półprzezroczyste w tle: po ${sesjiGen(N_BASE)}`}. Oś ta sama co u góry.`;
    case 'jedna':
      return 'Pomarańczowy odcinek na dole: błąd standardowy policzony z samej próby z góry. Odcinek nad nim (w kolorze osi): z symulacji.';
    case 'waha':
      return `Z prawej: ${fmtInt(FEW)} kresek, każda to szacunek błędu standardowego z innej próby po ${sesjiGen(N_BASE)}.`;
    case 'odsetek':
      return `U góry: sesje próby jako ${fmtInt(0)} albo ${fmtInt(1)} (pomarańczowe = przycięcie, niebieskie = gładko). Na dole: odsetki przycięć z ${probGen(TRIALS)}.`;
    case 'odpowiedz':
      return 'Średnia z próby (u góry) i dwa odcinki na dole: błąd standardowy z jednej próby (pomarańczowy, niżej) i z symulacji (w kolorze osi, wyżej).';
  }
}

function sceneOf(s: State): SceneSpec {
  const ph = s.phase;
  const nb = numbers(s);
  const estSeg: Look['est'] = { center: nb.m0, half: nb.est, text: `z jednej próby: ± ${ms(nb.est)}` };
  const meanLook = (over: Partial<Look>): Look => ({
    mode: 'mean',
    ...sampleTop(s, s.base),
    hist: { values: s.base.means, color: 'orange', scaleMax: scaleOf(s.base.means), tag: 'wyniki' },
    truth: truthMs(s),
    sim: simSeg(s.base.means),
    est: null,
    topTitle: TOP_MS,
    botTitle: BOT_MS,
    caption: caption(s, ph),
    ...over,
  });
  switch (ph) {
    case 'pytanie':
      return scene(L_STEPS, meanLook({ hist: null, truth: null, sim: null }));
    case 'nazwa':
      return scene(L_STEPS, meanLook({}));
    case 'pierwiastek':
      return pairView(s, 1);
    case 'cztery': {
      const t = s.slide ?? s.base;
      return scene(
        L_STEPS,
        meanLook({
          ...sampleTop(s, t),
          hist: { values: t.means, color: 'orange', scaleMax: scaleOf(t.means, s.base.means), tag: 'wyniki' },
          hist2: t === s.base ? null : { values: s.base.means, color: 'orangeSoft', scaleMax: scaleOf(t.means, s.base.means), tag: 'wyniki-25', opacity: 0.45 },
          sim: simSeg(t.means),
        }),
      );
    }
    case 'jedna':
    case 'odpowiedz':
      return scene(L_STEPS, meanLook({ est: estSeg }));
    case 'waha':
      return scene(L_STEPS, meanLook({ est: estSeg, dashes: { halves: fewEstimates(s), center: DASH_CENTER, text: `${fmtInt(FEW)} szacunków z ${probGen(FEW)}` } }));
    case 'odsetek': {
      const sp = spreadOf(s.base.props, 3);
      return scene(L_STEPS, {
        mode: 'prop',
        ...propTop(s),
        hist: { values: s.base.props, color: 'orange', scaleMax: Math.max(1, ...countsProp(s.base.props)), tag: 'wyniki' },
        truth: { value: s.pop.p, text: `prawdziwy odsetek: ${pct(s.pop.p)}` },
        sim: { center: sp.center, half: sp.sd, text: `błąd standardowy: ± ${f3(sp.sd)}` },
        est: null,
        topTitle: PROP_TOP_TITLE,
        botTitle: 'odsetek przycięć w próbie',
        caption: caption(s, ph),
      });
    }
  }
}

function countsProp(xs: Float64Array): number[] {
  const c = new Map<number, number>();
  for (let i = 0; i < xs.length; i++) {
    const b = Math.round(xs[i] / 0.02);
    c.set(b, (c.get(b) ?? 0) + 1);
  }
  return [...c.values()];
}

function pairParts(s: State) {
  const single = Float64Array.from(s.pop.frame, (v) => v - s.pop.mean);
  const sums = Float64Array.from(s.pairs, (v) => v - 2 * s.pop.mean);
  let q = 0;
  for (let i = 0; i < sums.length; i++) q += sums[i] * sums[i];
  return { single, sums, sumSd: Math.sqrt(q / sums.length) };
}
const pairCache = new WeakMap<Float64Array, ReturnType<typeof pairParts>>();
function pairsOf(s: State): ReturnType<typeof pairParts> {
  let hit = pairCache.get(s.pairs);
  if (!hit) pairCache.set(s.pairs, (hit = pairParts(s)));
  return hit;
}

function pairView(s: State, t: number): SceneSpec {
  const p = pairsOf(s);
  const { sd } = shownSd(s.pop);
  const count = Math.max(1, Math.round(TRIALS * t * t));
  return pairScene(L_STEPS, {
    single: p.single,
    sums: p.sums,
    sumCount: t >= 1 ? undefined : count,
    sdSingle: sd,
    sdSum: p.sumSd,
    singleText: `odchylenie jednej sesji: ± ${ms(sd)}`,
    sumText: `odchylenie sumy dwóch: ± ${ms(p.sumSd)}`,
    doubleText: `gdyby rosło dwa razy: ± ${ms(2 * sd)}`,
    segOpacity: t >= 1 ? 1 : phase(t, 0.8, 1),
    caption: caption(s, 'pierwiastek'),
  });
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let hit = memo.get(s);
  if (!hit) memo.set(s, (hit = sceneOf(s)));
  return hit;
}

/** Krok 1: średnie z prób dochodzą coraz szybciej; odcinek błędu pojawia się na końcu. */
function growFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const k = Math.max(1, Math.round(TRIALS * t * t));
  const base = view(next);
  const look: Look = {
    mode: 'mean',
    ...sampleTop(next, next.base, Math.min(k - 1, TRIALS - 1)),
    hist: { values: next.base.means, count: k, color: 'orange', scaleMax: scaleOf(next.base.means), tag: 'wyniki' },
    truth: truthMs(next),
    sim: { ...simSeg(next.base.means)!, opacity: phase(t, 0.85, 1) },
    est: null,
    topTitle: TOP_MS,
    botTitle: BOT_MS,
    caption: base.caption ?? '',
  };
  return scene(L_STEPS, look);
}

// ───────────────────────────── predykcja ─────────────────────────────

const HIT = 0.05;
const NEAR = 0.12;

const predict100: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_100,
  title: 'cztery razy więcej sesji',
  prompt: `Przy ${sesjach(N_BASE)} błąd standardowy policzyliśmy w kroku ${krok('pierwiastek')}. Teraz próba ma ${sesji(N_PRED)} — ${krotnie(N_PRED / N_BASE)} więcej.\n\n**Ile wyniesie błąd standardowy przy ${sesjach(N_PRED)} (w ms)?**`,
  input: { type: 'number', min: 0, max: 3, step: 0.01, unit: 'ms', format: (v) => `${fmtFixed(v, 2)} ms` },
  hints: [
    `Weź wzór z kroku ${krok('pierwiastek')}: odchylenie / pierwiastek z liczebności. Odchylenie sesji się nie zmienia. Co się dzieje z mianownikiem?`,
    `Pierwiastek z ${fmtInt(N_BASE)} to ${fmtInt(Math.sqrt(N_BASE))}, a pierwiastek z ${fmtInt(N_PRED)} to ${fmtInt(Math.sqrt(N_PRED))}: mianownik rośnie ${krotnie(Math.sqrt(N_PRED / N_BASE))}, a nie ${krotnie(N_PRED / N_BASE)}.`,
    `Błąd przy ${sesjach(N_PRED)} = odchylenie / ${fmtInt(Math.sqrt(N_PRED))} = (odchylenie / ${fmtInt(Math.sqrt(N_BASE))}) / ${fmtInt(Math.sqrt(N_PRED / N_BASE))}, czyli błąd przy ${sesjach(N_BASE)} podzielony przez ${fmtInt(Math.sqrt(N_PRED / N_BASE))}. Na przykład przy błędzie ${fmtFixed(T3.now, 1)} ms: ${fmtFixed(T3.now, 1)} / ${fmtInt(Math.sqrt(N_PRED / N_BASE))} = ${fmtFixed(T3.now / Math.sqrt(N_PRED / N_BASE), 1)} ms.`,
  ],
  explanation: `Błąd standardowy maleje jak 1 / pierwiastek z liczebności: ${krotnie(N_PRED / N_BASE)} więcej sesji daje ${krotnie(Math.sqrt(N_PRED / N_BASE))} mniejszy błąd.`,
  reveal(answer, state, env) {
    const s = state as State;
    const { sd } = shownSd(s.pop);
    const truth = seFormula(sd, N_PRED);
    const sim = spreadOf(drawTrials(env, 'arena', N_PRED).means).sd;
    const a = Number(answer);
    const now = seFormula(sd, N_BASE);
    const truthText = `${f3(truth)} ms ze wzoru (${f2(sd)} / ${fmtInt(Math.sqrt(N_PRED))}); w symulacji ${f3(sim)} ms`;
    const facts = `Wzór: ${f2(sd)} / ${fmtInt(Math.sqrt(N_PRED))} = ${f3(truth)} ms. Symulacja ${probGen(TRIALS)} dała ${f3(sim)} ms: ${sim < truth ? `odrobinę mniej, bo losujemy bez zwracania z ${fmtInt(N_POP)} sesji (lekcja 5.3), plus szum` : 'różnica to szum symulacji'}.`;
    const miss = Math.abs(a - truth);
    if (miss <= HIT) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (Math.abs(a - now / (N_PRED / N_BASE)) <= 0.03)
      return { truthText, verdict: 'daleko', comment: `To typowa pomyłka: „${krotnie(N_PRED / N_BASE)} więcej danych, ${krotnie(N_PRED / N_BASE)} mniejszy błąd”. Liczebność stoi pod pierwiastkiem, więc błąd maleje tylko ${krotnie(Math.sqrt(N_PRED / N_BASE))}. ${facts}` };
    if (Math.abs(a - now) <= 0.06) return { truthText, verdict: 'daleko', comment: `Tyle było przy ${sesjach(N_BASE)}. Więcej sesji zwęża histogram średnich, choć wolniej, niż rośnie liczba sesji. ${facts}` };
    return { truthText, verdict: miss <= NEAR ? 'blisko' : 'daleko', comment: `Rachunek: odchylenie dzielimy przez pierwiastek z liczebności. ${facts}` };
  },
  samples: { correct: 0.39, wrong: 0.19 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'nazwa',
    title: 'Szerokość ma nazwę',
    what: (s) => {
      const nb = numbers(s);
      return `Jak w lekcji 6.1 losujemy ${fmtInt(TRIALS)} razy po ${sesji(N_BASE)} z ${fmtInt(N_POP)} sesji Areny i z każdej próby liczymy średnią. Pomarańczowe słupki na dole to te średnie. Ich szerokość mierzymy [[odchylenie standardowe|odchyleniem standardowym]] (standard deviation), jak każdy rozrzut z lekcji 1.4: pierwiastek z (${f1(nb.sim.ssShown)} / ${fmtInt(TRIALS)}) = ${ms(nb.sim.sd, 3)}. Ta liczba to [[błąd standardowy]] (standard error): szerokość [[rozkład z prób|rozkładu z prób]], czyli typowa odległość [[oszacowanie|oszacowania]] od środka tego rozkładu. Średnia z próby losowej celuje przeciętnie w prawdę, więc tutaj to zarazem typowa odległość od prawdy.`;
    },
    why: (s) => {
      const nb = numbers(s);
      return `Od teraz ta szerokość ma nazwę i będziemy ją liczyć. Porównaj dwa odcinki: górny (rozrzut sesji w próbie, ${ms(nb.s0)}) jest ok. ${krotnie(nb.s0 / nb.sim.sd)} dłuższy od dolnego. Pojedyncze sesje rozrzucają się szeroko, a średnie z ${sesjiGen(N_BASE)} — wąsko. W pracy nie mamy jednak ${probGen(TRIALS)}, tylko jedną. Następny krok pokazuje, jak tę szerokość policzyć bez symulacji.`;
    },
    formulas: (s) => [simFormula('błąd standardowy z symulacji (ms)', s.base.means, 'blad-symulacja')],
    apply: (s) => ({ ...s, phase: 'nazwa' }),
    animate: { duration: 5, lead: `Losujemy kolejne próby po ${sesjiGen(N_BASE)}; średnia każdej ląduje na dolnej osi.`, frame: growFrame },
  },
  {
    id: 'pierwiastek',
    title: 'Skąd pierwiastek',
    what: (s) => {
      const p = pairsOf(s);
      const r = sumRoute(s.pop);
      const { sd } = shownSd(s.pop);
      return `Najpierw dwie sesje. U góry wszystkie ${sesji(N_POP)} jako odległość od średniej: odchylenie ${ms(sd)}. Na dole ${fmtInt(TRIALS)} sum dwóch losowych sesji: odchylenie sum ${ms(p.sumSd)} w tym losowaniu, a nie 2 × ${f2(sd)} = ${ms(2 * sd)}. Sesje losujemy niezależnie: w mniej więcej połowie par jedna wypada powyżej średniej, a druga poniżej, i wtedy ich odchylenia częściowo się znoszą. Reguła z lekcji 2.10: [[wariancja sumy]] niezależnych = suma wariancji. Dla dwóch sesji wariancja sumy to dwie wariancje, więc odchylenie sumy = (pierwiastek z 2) × odchylenie = 1,414 × ${f2(sd)} = ${ms(roundTo(Math.SQRT2, 3) * sd)}.\n\nTeraz ${sesji(N_BASE)}. Wariancja jednej sesji = ${f2(sd)} × ${f2(sd)} = ${f2(r.variance)} ms². Wariancja sumy = ${fmtInt(N_BASE)} × ${f2(r.variance)} = ${f2(r.sumVar)} ms². Odchylenie sumy = pierwiastek z ${f2(r.sumVar)} = ${ms(r.sumSd)}. Średnia to suma / ${fmtInt(N_BASE)}, więc jej błąd standardowy = ${f2(r.sumSd)} / ${fmtInt(N_BASE)} = ${ms(r.se, 3)}. To samo krócej: odchylenie / pierwiastek z liczebności = ${f2(sd)} / ${fmtInt(Math.sqrt(N_BASE))} = ${ms(seFormula(sd, N_BASE), 3)}.`;
    },
    why: (s) => {
      const nb = numbers(s);
      const gap = Math.abs(nb.formula - nb.sim.sd) / nb.formula;
      const why = nb.sim.sd < nb.formula ? `Część tej różnicy bierze się stąd, że próby losujemy bez zwracania z ${fmtInt(N_POP)} sesji, co odrobinę zwęża histogram (lekcja 5.3).` : `Losowanie bez zwracania z ${fmtInt(N_POP)} sesji powinno dać histogram odrobinę węższy (lekcja 5.3); tu przeważył szum symulacji.`;
      return `Wynik bez symulacji (${f3(nb.formula)}) i histogram z kroku ${krok('nazwa')} (${f3(nb.sim.sd)}) zgadzają się do szumu symulacji: różnica to ${pct(roundTo(gap, 3))}. ${why} Pierwiastek pochodzi z dodawania wariancji: suma ${sesjiGen(N_BASE)} rozrzuca się tylko pierwiastek z ${fmtInt(N_BASE)} razy szerzej niż jedna sesja, a średnia dzieli ją przez całe ${fmtInt(N_BASE)}. Następny krok sprawdza, co to znaczy dla większych prób.`;
    },
    formulas: (s) => {
      const r = sumRoute(s.pop);
      const { sd } = shownSd(s.pop);
      return [
        { result: term(`wariancja sumy ${sesjiGen(N_BASE)} (ms²)`, r.sumVar, f2(r.sumVar), 'rozrzut'), expr: [term('liczba sesji', N_BASE, fmtInt(N_BASE), 'proba'), '×', term('wariancja jednej sesji', r.variance, f2(r.variance), 'rozrzut')] },
        { result: term('odchylenie sumy (ms)', r.sumSd, f2(r.sumSd), 'rozrzut'), expr: ['pierwiastek z (', term('wariancja sumy', r.sumVar, f2(r.sumVar), 'rozrzut'), ')'] },
        { result: term('błąd standardowy średniej (ms)', r.se, f3(r.se), 'blad-wzor'), expr: [term('odchylenie sumy', r.sumSd, f2(r.sumSd), 'rozrzut'), '/', term('liczba sesji', N_BASE, fmtInt(N_BASE), 'proba')] },
        formulaSe(sd, N_BASE, 'to samo krócej (ms)'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'pierwiastek' }),
    animate: { duration: 5, lead: 'Bierzemy po dwie losowe sesje i dodajemy ich czasy klatki.', frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : pairView(next, t)) },
  },
  {
    id: 'cztery',
    title: `${krotnie(N_PRED / N_BASE)} więcej sesji`,
    predict: predict100,
    controls: ['n'],
    what: (s) => {
      const t = s.slide ?? s.base;
      const { sd } = shownSd(s.pop);
      const se = seFormula(sd, t.n);
      const sim = spreadOf(t.means).sd;
      return `Losujemy ${fmtInt(TRIALS)} prób po ${sesjiGen(t.n)}; suwak zmienia liczebność od ${fmtInt(N_VALUES[0])} do ${fmtInt(N_VALUES[N_VALUES.length - 1])}. Ze wzoru: ${f2(sd)} / ${fmtInt(Math.sqrt(t.n))} = ${ms(se, 3)}. Z symulacji: ${ms(sim, 3)}. Losujemy bez zwracania, więc po poprawce z lekcji 5.3 wzór daje ${f3(se)} × ${f3(fpc(t.n))} = ${ms(roundTo(se, 3) * roundTo(fpc(t.n), 3), 3)}. ${t.n === N_BASE ? '' : `Półprzezroczyste słupki w tle to średnie z prób po ${sesjiGen(N_BASE)}.`}`.trimEnd();
    },
    why: (s) => {
      const t = s.slide ?? s.base;
      const share = t.n / N_POP;
      const big = share >= 0.05 ? ` Przy ${sesjach(t.n)} próba to już ${pct(share)} bazy i poprawka z lekcji 5.3 zaczyna mieć znaczenie; przy małej części bazy jest pomijalna.` : '';
      return `Dokładność rośnie wolniej niż ilość danych: ${krotnie(N_PRED / N_BASE)} więcej sesji daje ${krotnie(Math.sqrt(N_PRED / N_BASE))} mniejszy błąd, bo liczebność stoi pod pierwiastkiem. Każde kolejne zawężenie kosztuje coraz więcej sesji.${big} Do tej pory odchylenie populacji braliśmy z generatora. W pracy go nie znamy — następny krok.`;
    },
    formulas: (s) => {
      const t = s.slide ?? s.base;
      const { sd } = shownSd(s.pop);
      const se = roundTo(seFormula(sd, t.n), 3);
      const f = roundTo(fpc(t.n), 3);
      return [
        formulaSe(sd, t.n),
        simFormula('błąd standardowy z symulacji (ms)', t.means, 'blad-symulacja'),
        { result: term('wzór z poprawką na losowanie bez zwracania (ms)', se * f, f3(se * f), 'blad-wzor'), expr: [term('błąd ze wzoru', se, f3(se), 'blad-wzor'), '×', term('poprawka (lekcja 5.3)', f, f3(f))], note: `Poprawka = pierwiastek z ((${fmtInt(N_POP)} − liczebność) / (${fmtInt(N_POP)} − 1)).` },
      ];
    },
    apply: (s, env) => {
      const n = sliderN(env);
      return { ...s, phase: 'cztery', slide: n === N_BASE ? s.base : drawTrials(env, 'arena', n) };
    },
  },
  {
    id: 'jedna',
    title: 'Z jednej próby',
    what: (s) => {
      const nb = numbers(s);
      return `Prawdziwego odchylenia populacji analityk nie zna. Wstawia odchylenie w próbie, liczone z dzieleniem przez (liczba sesji − 1) (lekcja 1.5): ${ms(nb.s0)} (górny odcinek). Błąd standardowy ≈ odchylenie w próbie / pierwiastek z liczebności = ${f2(nb.s0)} / ${fmtInt(Math.sqrt(N_BASE))} = ${ms(nb.est, 3)}. Na dole pomarańczowy odcinek tej długości, nad nim odcinek „błąd standardowy” z symulacji: ${ms(nb.sim.sd, 3)}.`;
    },
    why: (s) => {
      const nb = numbers(s);
      const rel = nb.est / nb.sim.sd;
      const side = rel >= 1 ? `${pct(roundTo(rel - 1, 3))} więcej` : `${pct(roundTo(1 - rel, 3))} mniej`;
      return `Tak liczy się błąd standardowy w pracy: z tej jednej próby, którą mamy, bez żadnej symulacji. W tym losowaniu szacunek wyszedł o ${side} niż szerokość histogramu. Odchylenie w próbie samo jest liczbą z próby, więc szacunek błędu też się waha. O ile — następny krok.`;
    },
    formulas: (s) => {
      const nb = numbers(s);
      return [{ result: term('błąd standardowy z jednej próby (ms)', nb.est, f3(nb.est), 'blad-proba'), expr: [term('odchylenie w próbie', nb.s0, f2(nb.s0), 'rozrzut'), '/', rootN(N_BASE)] }];
    },
    apply: (s) => ({ ...s, phase: 'jedna', slide: null }),
  },
  {
    id: 'waha',
    title: 'Szacunek też się waha',
    what: (s) => {
      const e = fewEstimates(s).map((v) => roundTo(v, 3));
      const lo = Math.min(...e);
      const hi = Math.max(...e);
      const sum = e.reduce((a, x) => a + x, 0);
      return `Bierzemy ${fmtInt(FEW)} pierwszych prób i z każdej liczymy błąd standardowy tak jak w kroku ${krok('jedna')}: odchylenie w próbie / ${fmtInt(Math.sqrt(N_BASE))}. Każda kreska z prawej to jeden szacunek, w tej samej skali co oś. Najkrótszy: ${ms(lo, 3)}, najdłuższy: ${ms(hi, 3)}. Średni szacunek: ${f3(sum)} / ${fmtInt(FEW)} = ${ms(sum / FEW, 3)}, przy szerokości histogramu ${ms(numbers(s).sim.sd, 3)}.`;
    },
    why: `Przy ${sesjach(N_BASE)} szacunek błędu jest dobry co do rzędu wielkości, ale nie co do setnych: raz wyjdzie wyraźnie mniej, raz więcej. Dlatego przedziały z małych prób trzeba poszerzać — robi to rozkład t z lekcji 6.6. Na razie wystarczy, że błąd standardowy umiemy policzyć z jednej próby. Następny krok przenosi wzór na odsetek.`,
    formulas: (s) => {
      const e = fewEstimates(s).map((v) => roundTo(v, 3));
      const sum = e.reduce((a, x) => a + x, 0);
      return [{ result: term(`średni szacunek z ${probGen(FEW)} (ms)`, sum / FEW, f3(sum / FEW), 'szacunki'), expr: [term('suma szacunków', sum, f3(sum), 'szacunki'), '/', term('liczba prób', FEW, fmtInt(FEW))] }];
    },
    apply: (s) => ({ ...s, phase: 'waha' }),
  },
  {
    id: 'odsetek',
    title: 'Odsetek',
    what: (s) => {
      const p = s.pop.p;
      const q = roundTo(1 - p, 2);
      const sdCol = Math.sqrt(p * q);
      const prod = roundTo(p * q, 2);
      const v = prod / N_BASE;
      const sim = spreadOf(s.base.props, 3);
      return `Zmieniamy miarę na [[odsetek]] sesji z przycięciem przy wejściu do Areny; prawda w całej bazie: ${pct(p)}. U góry każda sesja próby to 0 (gładko) albo 1 (przycięcie). Taka kolumna tak/nie ma odchylenie = pierwiastek z (odsetek × (1 − odsetek)) = pierwiastek z (${f2(p)} × ${f2(q)}) = ${f3(sdCol)} (lekcja 3.1). Wstawiamy je do wzoru na błąd: pierwiastek z (${f2(p)} × ${f2(q)} / ${fmtInt(N_BASE)}) = pierwiastek z ${fmtFixed(v, 4)} = ${f3(Math.sqrt(v))}, czyli ok. ${pp(Math.sqrt(v))}. Histogram odsetków z ${probGen(TRIALS)} ma odchylenie ${f3(sim.sd)}.`;
    },
    why: `Osobny wzór na odsetek to ten sam wzór co dla średniej, tylko dla kolumny 0/1: odchylenie / pierwiastek z liczebności, gdzie odchylenie kolumny tak/nie = pierwiastek z (odsetek × (1 − odsetek)). Odsetek to średnia zer i jedynek, więc wszystko z poprzednich kroków działa bez zmian. Zostaje odpowiedź na pytanie lekcji.`,
    formulas: (s) => {
      const p = s.pop.p;
      const q = roundTo(1 - p, 2);
      const prod = roundTo(p * q, 2);
      return [
        { result: term('odchylenie kolumny tak/nie', Math.sqrt(p * q), f3(Math.sqrt(p * q)), 'rozrzut'), expr: ['pierwiastek z (', term('odsetek', p, f2(p), 'prawda'), '×', '(', term('1 − odsetek', q, f2(q)), ')', ')'] },
        { result: term('błąd standardowy odsetka', Math.sqrt(prod / N_BASE), f3(Math.sqrt(prod / N_BASE)), 'blad-wzor'), expr: ['pierwiastek z (', term('odsetek', p, f2(p), 'prawda'), '×', '(', term('1 − odsetek', q, f2(q)), ')', '/', term('liczebność', N_BASE, fmtInt(N_BASE), 'proba'), ')'] },
        simFormula('błąd standardowy odsetka z symulacji', s.base.props, 'blad-symulacja', 3, 3),
      ];
    },
    apply: (s) => ({ ...s, phase: 'odsetek' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const nb = numbers(s);
      const target = nb.est / SHRINK;
      return `Odpowiedź: ${f1(nb.m0)} ms ± typowo ${f1(nb.est)} ms. Tyle wynosi błąd standardowy z jednej próby: ${f2(nb.s0)} / ${fmtInt(Math.sqrt(N_BASE))} = ${ms(nb.est, 3)}. Żeby był ${krotnie(SHRINK)} mniejszy, czyli ${f3(nb.est)} / ${fmtInt(SHRINK)} = ${fmtNum(target, 4)} ms, potrzebna liczebność = (odchylenie / docelowy błąd)² = (${f2(nb.s0)} / ${fmtNum(target, 4)})² = ${fmtInt(neededN(nb.s0, target))} sesji.`;
    },
    why: (s) => {
      const nb = numbers(s);
      return `To odpowiedź na pytanie lekcji i przepis na planowanie liczebności (rozwija go lekcja 5.20): ${krotnie(SHRINK)} mniejszy błąd kosztuje ${krotnie(SHRINK * SHRINK)} więcej sesji, z ${sesjiGen(N_BASE)} do ${sesjiGen(Math.round(neededN(nb.s0, nb.est / SHRINK)))}. Pułapki pokazują trzy typowe nadużycia: rozrzut sesji podany jako niepewność średniej, próbki z jednej sesji liczone jak osobne sesje i próba „proporcjonalna do bazy”.`;
    },
    formulas: (s) => {
      const nb = numbers(s);
      const target = nb.est / SHRINK;
      return [
        { result: term('docelowy błąd (ms)', target, fmtNum(target, 4), 'blad-proba'), expr: [term('obecny błąd', nb.est, f3(nb.est), 'blad-proba'), '/', term('ile razy mniejszy', SHRINK, fmtInt(SHRINK))] },
        { result: term('potrzebna liczebność', neededN(nb.s0, target), fmtInt(neededN(nb.s0, target)), 'proba'), expr: ['(', term('odchylenie w próbie', nb.s0, f2(nb.s0), 'rozrzut'), '/', term('docelowy błąd', target, fmtNum(target, 4), 'blad-proba'), ')', 'do kwadratu'] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.2: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.2',
  title: 'Jak szeroki jest rozkład z prób, gdy mam tylko jedną próbę?',
  part: 6,
  level: 'rdzeń',
  requires: ['6.1'],
  defaultSeed: DEFAULT_SEED_6_2,
  question: (s) => {
    const nb = numbers(s);
    return `Z ${sesjiGen(N_BASE)} wylosowanych z Areny: średni czas klatki ${f1(nb.m0)} ms, odchylenie w próbie ${f1(nb.s0)} ms. W pracy nie mamy ${probGen(TRIALS)} jak w lekcji 6.1 — jest tylko ta jedna. Jak daleko od prawdy typowo leży taka średnia? Ile sesji trzeba, żeby ten błąd był ${krotnie(SHRINK)} mniejszy?`;
  },
  params: [{ id: 'n', label: 'Liczebność próby', kind: 'slider', default: N_PRED, values: [...N_VALUES], scale: 'log', format: (v) => sesji(v) }],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

