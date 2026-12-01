/**
 * LEKCJA 1.5 „Dlaczego dzielimy przez n − 1” — dlaczego mała próba zaniża rozrzut.
 *
 * Układ plików lekcji:
 *   model.ts   — prawda ze świata, stałe, losowanie prób, wyniki prób, rachunek bez losowania,
 *   scene.ts   — oś czasu klatki z chmurą i próbą, kwadraty odchyleń, histogramy wyników,
 *   lesson.ts  — stan, siedem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe losowania: chmura 300 sesji, 10 000 prób po 5 sesji, a w kroku 6 — próby po n sesji
 * z suwaka. Wszystko, co widać, liczone jest z tych tablic albo ze stałych z model.ts.
 */
import { phase as phaseOf, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CLOUD,
  DEFAULT_SEED_1_5,
  EX,
  HW_NAME,
  N_BASE,
  N_MAX,
  N_MIN,
  REF_NS,
  STEP_ORDER,
  TRIALS,
  TRUE_MEAN,
  TRUE_SD,
  TRUE_VAR,
  ZONE_NAME,
  countBelow,
  drawCloud,
  drawRaw,
  factor,
  scaled,
  shownMean,
  shownSum,
  stepNo,
  summarize,
  trialOf,
  type StepId,
  type Summary,
} from './model';
import { L_STEPS, fx, histActors, maxBin, meanFirst, ms, ms2, pctAuto, probGen, sesjach, sesji, topActors, type HistLook, type Marker, type TopLook } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Chmura „wszystkich sesji”: czasy klatki i pionowe rozrzucenie kropek. */
  cloud: Float64Array;
  jitter: Float64Array;
  /** TRIALS prób po N_BASE sesji (surowe czasy klatki, próba po próbie). */
  raw: Float64Array;
  /** Krok 6: próby po n sesji z suwaka (przy n = N_BASE ta sama tablica co `raw`). */
  slide: { n: number; raw: Float64Array } | null;
}

export const PREDICT_DIR = '1.5-p-kierunek';

function setup(env: Env): State {
  const c = drawCloud(env);
  return { phase: 'pytanie', cloud: c.xs, jitter: c.jitter, raw: drawRaw(env, N_BASE, TRIALS), slide: null };
}

const sliderN = (env: Env): number => {
  const v = env.params.n;
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(N_MAX, Math.max(N_MIN, v))) : N_BASE;
};

const base = (s: State): Summary => summarize(s.raw, N_BASE);
const blueCache = new WeakMap<Float64Array, Float64Array>();
/** Wyniki „przez liczbę − 1” tych samych prób. */
export function blueOf(sum: Summary): Float64Array {
  const hit = blueCache.get(sum.varN);
  if (hit) return hit;
  const b = scaled(sum.varN, sum.n / (sum.n - 1));
  blueCache.set(sum.varN, b);
  return b;
}
const krok = (id: StepId): string => fmtInt(stepNo(id));
const f2 = (x: number): string => fmtFixed(x, 2);

// ───────────────────────────── obraz ─────────────────────────────

const CAPTIONS: Record<Phase, string> = {
  pytanie: `Szare kropki: ${fmtInt(CLOUD)} sesji z Areny na mocnym sprzęcie, położenie to średni czas klatki sesji. Przerywana linia: prawdziwa średnia ze świata.`,
  proba: `Niebieskie klocki: ${sesji(N_BASE)} wziętych przez analityka. Ciągła linia: ich średnia.`,
  typ: 'Dolna oś zbiera wyniki wielu prób. Pionowa linia: prawdziwa wariancja; kropka: wynik z kroku 1.',
  proby: 'Pomarańczowe słupki: wariancje prób dzielone przez liczbę sesji. U góry ostatnia próba.',
  dlaczego: 'Kwadraty z ciągłym konturem: odchylenia od średniej z próby. Z przerywanym: od prawdziwej średniej.',
  poprawka: 'Obok każdego pomarańczowego słupka niebieski: te same próby dzielone przez liczbę − 1.',
  suwak: 'Pomarańczowe: dzielone przez liczbę sesji, niebieskie: przez liczbę − 1. U góry ostatnia próba.',
  odpowiedz: 'Pomarańczowe: dzielone przez liczbę sesji, niebieskie: przez liczbę − 1. Pionowa linia: prawda.',
};

const markerN = (vals: ArrayLike<number>, opacity = 1, count?: number): Marker => {
  const v = count === undefined ? shownMean(vals) : meanFirst(vals, count);
  return { key: 'sr-n', value: v, text: `przez liczbę: średnio ${f2(v)}`, color: 'orange', row: 0, opacity, tag: 'przez-n' };
};
const markerN1 = (vals: ArrayLike<number>, opacity = 1): Marker => {
  const v = shownMean(vals);
  return { key: 'sr-n1', value: v, text: `przez liczbę − 1: średnio ${f2(v)}`, color: 'blue', row: 1, opacity, tag: 'przez-n1' };
};

const scaleCache = new WeakMap<Float64Array, number>();
function scaleFor(sum: Summary): number {
  const hit = scaleCache.get(sum.varN);
  if (hit !== undefined) return hit;
  const m = maxBin('var', sum.varN, blueOf(sum));
  scaleCache.set(sum.varN, m);
  return m;
}

function topOf(s: State, sample: ArrayLike<number> | null, squares = false, title?: string): TopLook {
  return { cloud: { xs: s.cloud, jitter: s.jitter }, cloudOpacity: squares ? 0.25 : 0.55, sample, squares, sampleTitle: title };
}

function build(s: State, top: TopLook, hist: HistLook | null): SceneSpec {
  return { camera: L_STEPS.cam, actors: [...topActors(L_STEPS, top), ...(hist ? histActors(L_STEPS, hist) : [])], caption: CAPTIONS[s.phase] };
}

const EX_VAR = EX.ss / EX.n;

function sceneOf(s: State): SceneSpec {
  const b = base(s);
  const last = (raw: Float64Array, n: number): Float64Array => trialOf(raw, n, Math.floor(raw.length / n) - 1);
  switch (s.phase) {
    case 'pytanie':
      return build(s, topOf(s, null), null);
    case 'proba':
      return build(s, topOf(s, EX.values), null);
    case 'typ':
      return build(s, topOf(s, EX.values), { mode: 'var', orange: null, blue: null, scaleMax: scaleFor(b), markers: [], dot: { value: EX_VAR, text: `wynik z kroku ${krok('proba')}: ${ms2(EX_VAR)}`, color: 'orange' } });
    case 'proby':
      return build(s, topOf(s, last(s.raw, N_BASE), false, 'średnia ostatniej próby'), { mode: 'var', orange: b.varN, blue: null, scaleMax: scaleFor(b), markers: [markerN(b.varN)] });
    case 'dlaczego':
      return build(s, topOf(s, EX.values, true), { mode: 'var', orange: b.varN, blue: null, scaleMax: scaleFor(b), markers: [markerN(b.varN)] });
    case 'poprawka':
    case 'odpowiedz':
      return build(s, topOf(s, EX.values), { mode: 'var', orange: b.varN, blue: blueOf(b), scaleMax: scaleFor(b), markers: [markerN(b.varN), markerN1(blueOf(b))] });
    case 'suwak': {
      const sl = s.slide ?? { n: N_BASE, raw: s.raw };
      const sm = summarize(sl.raw, sl.n);
      return build(s, topOf(s, last(sl.raw, sl.n), false, 'średnia ostatniej próby'), { mode: 'var', orange: sm.varN, blue: blueOf(sm), scaleMax: scaleFor(sm), markers: [markerN(sm.varN), markerN1(blueOf(sm))] });
    }
  }
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  const hit = memo.get(s);
  if (hit) return hit;
  const spec = sceneOf(s);
  memo.set(s, spec);
  return spec;
}

/** Krok 3: próby przychodzą coraz szybciej (najpierw pojedynczo, potem setkami); znacznik średniej jedzie razem z nimi. */
function trialsFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const b = base(next);
  const k = Math.max(1, Math.round(b.trials * t * t));
  const dotOp = 1 - phaseOf(t, 0, 0.12);
  return build(next, topOf(next, trialOf(next.raw, N_BASE, k - 1), false, 'średnia ostatniej próby'), {
    mode: 'var',
    orange: b.varN,
    blue: null,
    count: k,
    scaleMax: scaleFor(b),
    markers: [markerN(b.varN, 1, k)],
    dot: { value: EX_VAR, text: `wynik z kroku ${krok('proba')}: ${ms2(EX_VAR)}`, color: 'orange', opacity: dotOp },
  });
}

/** Krok 5: niebieski histogram to pomarańczowy rozciągany od × 1 do × n / (n − 1). */
function stretchFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const b = base(next);
  const f = lerp(1, N_BASE / (N_BASE - 1), phaseOf(t, 0.15, 0.85));
  const blue = scaled(b.varN, f);
  const m1 = markerN1(blue, phaseOf(t, 0.8, 1));
  return build(next, topOf(next, EX.values), { mode: 'var', orange: b.varN, blue, blueOpacity: phaseOf(t, 0, 0.15), scaleMax: scaleFor(b), markers: [markerN(b.varN), m1] });
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, tag?: string, d = 2): FormulaTerm => ({ label, value, text: fx(value, d), ...(tag ? { tag } : {}) });
const nTerm = (n: number): FormulaTerm => ({ label: 'liczba sesji', value: n, text: fmtInt(n), tag: 'proba' });
/** „(liczba sesji − 1)” z podstawioną liczbą: „(5 − 1)”, a nie sam wynik „(4)”. */
const n1Terms = (n: number): Array<string | FormulaTerm> => ['(', nTerm(n), '−', '1', ')'];

function sumFormula(label: string, parts: readonly number[], what: string, total: number, tag: string): LiveFormula {
  const expr: Array<string | FormulaTerm> = [];
  parts.forEach((v, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(`${what} sesji ${fmtInt(i + 1)}`, v, tag));
  });
  return { result: term(label, total, tag), expr };
}

/** Średni wynik z wielu prób: pokazana suma / liczba prób. */
function simFormula(label: string, vals: ArrayLike<number>, tag: string): LiveFormula {
  const m = shownMean(vals);
  return {
    result: { label, value: m, text: f2(m), tag },
    expr: [{ label: 'suma wyników', value: shownSum(vals), text: fmtFixed(shownSum(vals), 1), tag }, '/', { label: 'liczba prób', value: vals.length, text: fmtInt(vals.length) }],
  };
}

function theoryFormula(n: number): LiveFormula {
  const v = TRUE_VAR * factor(n);
  return {
    result: { label: 'średni wynik przez liczbę, bez losowania (ms²)', value: v, text: fmtNum(v, 3), tag: 'przez-n' },
    expr: [term('prawdziwa wariancja', TRUE_VAR, 'prawda-wynik'), '×', ...n1Terms(n), '/', nTerm(n)],
  };
}

function belowFormula(vals: ArrayLike<number>): LiveFormula {
  const k = countBelow(vals, TRUE_VAR);
  return {
    result: { label: 'odsetek prób poniżej prawdy', value: k / vals.length, text: fmtPct(k / vals.length), tag: 'przez-n' },
    expr: [{ label: `próby z wynikiem poniżej ${fx(TRUE_VAR)} ms²`, value: k, text: fmtInt(k), tag: 'przez-n' }, '/', { label: 'liczba prób', value: vals.length, text: fmtInt(vals.length) }],
  };
}

function factorFormula(n: number): LiveFormula {
  const f = factor(n);
  return {
    result: { label: 'średni wynik przez liczbę / prawda', value: f, text: fmtNum(f, 3), tag: 'przez-n' },
    expr: [...n1Terms(n), '/', nTerm(n)],
  };
}

function ratioFormula(vals: ArrayLike<number>): LiveFormula {
  const m = Math.round(shownMean(vals) * 100) / 100;
  const r = m / TRUE_VAR;
  return {
    result: { label: 'iloraz z symulacji', value: r, text: f2(r), tag: 'przez-n' },
    expr: [{ label: 'średni wynik przez liczbę', value: m, text: f2(m), tag: 'przez-n' }, '/', term('prawdziwa wariancja', TRUE_VAR, 'prawda-wynik')],
  };
}

// ───────────────────────────── predykcja ─────────────────────────────

const DIR_TEXT: Record<string, string> = { mala: 'za mały', trafna: 'trafny', duza: 'za duży' };

const predictDir: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_DIR,
  title: 'w którą stronę myli się dzielenie przez liczbę',
  prompt: `Powtórzymy to, co zrobił analityk, ${fmtInt(TRIALS)} razy: za każdym razem ${sesji(N_BASE)} prosto z generatora i wariancja dzielona przez liczbę sesji.\n\n**Średnio, po wszystkich powtórzeniach, ten wynik będzie za mały, trafny czy za duży?**`,
  input: { type: 'choice', options: Object.entries(DIR_TEXT).map(([id, text]) => ({ id, text })) },
  hints: [
    'Pojedyncze wyniki wyjdą raz większe, raz mniejsze od prawdy. Pytanie dotyczy ich średniej: czy błędy w obie strony się zniosą?',
    `Spójrz na krok ${krok('proba')}: od której średniej liczyliśmy odchylenia — prawdziwej czy z próby? Która z nich stoi bliżej klocków?`,
    `Średnia z próby zawsze stoi w środku swoich klocków, więc kwadraty od niej są mniejsze niż od prawdziwej średniej. W kroku ${krok('proba')}: suma ${fx(EX.ss)} od średniej z próby, a od prawdziwej średniej ${fx(EX.ssTrue)}. Rachunek mówi: średnio ${fx(TRUE_VAR)} × (${fmtInt(N_BASE)} − 1) / ${fmtInt(N_BASE)} = ${fx(TRUE_VAR * factor(N_BASE))} ms².`,
  ],
  explanation: `Średnio wychodzi mniej niż prawda: dzielenie przez liczbę daje przeciętnie prawdziwą wariancję × (liczba − 1) / liczba. Odchylenia liczymy od średniej z tej samej próby, a ona leży bliżej klocków niż prawdziwa średnia.`,
  revealAt: 'proby',
  reveal(answer, state) {
    const b = base(state as State);
    const m = shownMean(b.varN);
    const truth = m < TRUE_VAR ? 'mala' : 'duza';
    const a = String(answer);
    const truthText = `${DIR_TEXT[truth]}: średnio ${f2(m)} ms² zamiast ${ms2(TRUE_VAR)}`;
    const k = countBelow(b.varN, TRUE_VAR);
    const facts = `Poniżej prawdy wypadło ${fmtPct(k / b.trials)} prób; rachunek bez losowania daje średnio ${ms2(TRUE_VAR * factor(N_BASE))}.`;
    if (a === truth) return { truthText, verdict: 'trafione', comment: `Tak. ${facts} Krok ${krok('dlaczego')} pokaże, skąd ten błąd.` };
    if (a === 'trafna')
      return { truthText, verdict: 'daleko', comment: `To najczęstszy typ: „błędy w górę i w dół się zniosą”. Nie znoszą się, bo wyniki są przesunięte w jedną stronę. ${facts} Skąd przesunięcie — krok ${krok('dlaczego')}.` };
    return { truthText, verdict: 'daleko', comment: `Odwrotnie. Rzadkie bardzo duże wyniki ciągną średnią w górę, ale za mało, żeby dogonić prawdę. ${facts}` };
  },
  samples: { correct: 'mala', wrong: 'trafna' },
};

// ───────────────────────────── kroki ─────────────────────────────

const VAR_N = EX_VAR;
const theoryN = TRUE_VAR * factor(N_BASE);

function slideOf(s: State): { n: number; sum: Summary } {
  const sl = s.slide ?? { n: N_BASE, raw: s.raw };
  return { n: sl.n, sum: summarize(sl.raw, sl.n) };
}

const steps: Array<Step<State>> = [
  {
    id: 'proba',
    title: 'Prawda i jedna próba',
    what: `Szare kropki to ${sesji(CLOUD)} z Areny na mocnym sprzęcie; położenie na osi to średni czas klatki sesji. Generator świata zna prawdę: średnia ${ms(TRUE_MEAN)} (przerywana linia), odchylenie standardowe ${ms(TRUE_SD)}, więc wariancja ${fx(TRUE_SD)} × ${fx(TRUE_SD)} = ${ms2(TRUE_VAR)}. Analityk prawdy nie widzi. Bierze [[próba|próbę]] (sample): ${sesji(N_BASE)} — niebieskie klocki ${EX.values.map((v) => fx(v)).join(', ')} ms. Ich średnia (ciągła linia) to ${fx(EX.sum)} / ${fmtInt(EX.n)} = ${ms(EX.mean)}. Wariancję liczy jak w lekcji 1.4: kwadraty odchyleń od średniej z próby ${EX.squares.map((v) => fx(v)).join(', ')}, suma ${fx(EX.ss)}, dzielona przez liczbę sesji: ${fx(EX.ss)} / ${fmtInt(EX.n)} = ${ms2(VAR_N)}.`,
    why: `Ten wynik to [[oszacowanie]] (estimate) prawdziwej wariancji z ${fmtInt(N_BASE)} sesji. Wyszło ${ms2(VAR_N)} zamiast ${ms2(TRUE_VAR)}, ale to jedna próba: następne ${sesji(N_BASE)} da inny wynik, czasem większy od prawdy. Jeden wynik nie rozstrzyga, czy sposób liczenia jest dobry. Trzeba go powtórzyć wiele razy i sprawdzić, gdzie wypada *średnio*.`,
    formulas: () => [
      { result: term('średnia z próby (ms)', EX.mean, 'srednia-proby'), expr: [term('suma czasów klatki', EX.sum, 'proba'), '/', nTerm(EX.n)] },
      sumFormula('suma kwadratów od średniej z próby (ms²)', EX.squares, 'kwadrat odchylenia', EX.ss, 'proba'),
      { result: term('wariancja przez liczbę (ms²)', VAR_N, 'proba'), expr: [term('suma kwadratów', EX.ss, 'proba'), '/', nTerm(EX.n)] },
      { result: term('prawdziwa wariancja z generatora (ms²)', TRUE_VAR, 'prawda'), expr: [term('prawdziwe odchylenie', TRUE_SD, 'prawda'), '×', term('prawdziwe odchylenie', TRUE_SD, 'prawda')] },
    ],
    apply: (s) => ({ ...s, phase: 'proba' }),
  },
  {
    id: 'typ',
    title: 'Twój typ',
    predict: predictDir,
    what: `Wynik ${ms2(VAR_N)} z kroku ${krok('proba')} przenosimy na dolną oś (kropka). Tu będziemy zbierać wyniki wielu prób. Pionowa linia to prawdziwa wariancja: ${ms2(TRUE_VAR)}.`,
    why: `Jeśli sposób liczenia jest dobry, wyniki ułożą się po obu stronach linii prawdy, a ich średnia wypadnie na niej. Twój typ jest zapisany; zestawimy go z wynikiem w kroku ${krok('proby')}, po ${probGen(TRIALS)}.`,
    apply: (s) => ({ ...s, phase: 'typ' }),
  },
  {
    id: 'proby',
    title: `${fmtInt(TRIALS)} prób`,
    what: (s) => {
      const b = base(s);
      const k = countBelow(b.varN, TRUE_VAR);
      return `Generator daje ${fmtInt(TRIALS)} razy po ${sesji(N_BASE)}. Dla każdej próby liczymy wariancję przez liczbę sesji i dokładamy wynik do pomarańczowego histogramu. U góry stoi ostatnia próba. Średnia ze wszystkich ${probGen(TRIALS)}: ${f2(shownMean(b.varN))} ms² (pomarańczowa linia). Poniżej prawdy wypadło ${fmtPct(k / b.trials)} prób. Rachunek bez losowania: średnio prawdziwa wariancja × (liczba − 1) / liczba = ${fx(TRUE_VAR)} × (${fmtInt(N_BASE)} − 1) / ${fmtInt(N_BASE)} = ${ms2(theoryN)}.`;
    },
    why: (s) => {
      const m = shownMean(base(s).varN);
      return `Pojedyncze wyniki skaczą w obie strony, ale ich średnia nie trafia w ${fx(TRUE_VAR)}: leży przy ${f2(m)}, tam, gdzie przewiduje rachunek. Taki błąd, który nie znika po uśrednieniu wielu powtórzeń, to [[obciążenie]] (bias): wynik jest przeciętnie przesunięty w jedną stronę. Więcej prób go nie usunie, tylko dokładniej pokaże. Skąd się bierze — następny krok.`;
    },
    formulas: (s) => [theoryFormula(N_BASE), simFormula(`średni wynik przez liczbę z ${probGen(TRIALS)} (ms²)`, base(s).varN, 'przez-n'), belowFormula(base(s).varN)],
    apply: (s) => ({ ...s, phase: 'proby' }),
    animate: { duration: 6, lead: `Generator losuje kolejne próby po ${sesji(N_BASE)}; każdy wynik ląduje na dolnej osi.`, frame: trialsFrame },
  },
  {
    id: 'dlaczego',
    title: 'Dlaczego za mało',
    what: `Wracamy do próby z kroku ${krok('proba')}. Na klockach stoją kwadraty jak w lekcji 1.4. Ciągłe mają bok równy odległości od średniej z próby (${ms(EX.mean)}): pola ${EX.squares.map((v) => fx(v)).join(', ')}, suma ${fx(EX.ss)}. Przerywane mają bok równy odległości od prawdziwej średniej (${ms(TRUE_MEAN)}): pola ${EX.squaresTrue.map((v) => fx(v)).join(', ')}, suma ${fx(EX.ssTrue)}. Różnica ${fx(EX.ssTrue)} − ${fx(EX.ss)} = ${fx(EX.ssTrue - EX.ss)} to dokładnie liczba sesji × (różnica średnich)² = ${fmtInt(EX.n)} × ${fx(EX.gap * EX.gap)} = ${fx(EX.n * EX.gap * EX.gap)}.`,
    why: (s) => {
      const b = base(s);
      let piece = 0;
      for (let k = 0; k < b.trials; k++) piece += N_BASE * (b.xbar[k] - TRUE_MEAN) ** 2;
      piece /= b.trials;
      return `Średnia z próby to punkt równowagi swoich klocków (lekcja 1.1), więc suma kwadratów od niej jest najmniejsza z możliwych: od każdego innego punktu, także od prawdy, wychodzi więcej. Mierzymy rozrzut od punktu dopasowanego do tych samych danych i dlatego go zaniżamy. Brakujący kawałek, liczba × (różnica średnich)², w ${probGen(TRIALS)} z kroku ${krok('proby')} wynosił średnio ${f2(piece)} ms², blisko jednej prawdziwej wariancji. Od prawdziwej średniej każda sesja wnosi średnio jedną prawdziwą wariancję, więc tamta suma to średnio ${fmtInt(N_BASE)} × ${fx(TRUE_VAR)} = ${fx(N_BASE * TRUE_VAR)} ms². Suma od średniej z próby jest o brakujący kawałek mniejsza: średnio ${fx(N_BASE * TRUE_VAR)} − ${fx(TRUE_VAR)} = ${fx((N_BASE - 1) * TRUE_VAR)} ms², czyli tyle, ile wniosłyby ${sesji(N_BASE - 1)}, a nie ${fmtInt(N_BASE)}. Następny krok wyciąga z tego wniosek.`;
    },
    formulas: () => [
      sumFormula('suma kwadratów od średniej z próby (ms²)', EX.squares, 'kwadrat od średniej z próby', EX.ss, 'kw-proba'),
      sumFormula('suma kwadratów od prawdziwej średniej (ms²)', EX.squaresTrue, 'kwadrat od prawdziwej średniej', EX.ssTrue, 'kw-prawda'),
      {
        result: term('suma od prawdziwej średniej (ms²)', EX.ssTrue, 'kw-prawda'),
        expr: [term('suma od średniej z próby', EX.ss, 'kw-proba'), '+', nTerm(EX.n), '×', term('(różnica średnich)²', EX.gap * EX.gap)],
      },
    ],
    apply: (s) => ({ ...s, phase: 'dlaczego' }),
  },
  {
    id: 'poprawka',
    title: 'Poprawka',
    what: (s) => {
      const b = base(s);
      return `Dzielimy przez liczbę − 1: ${fx(EX.ss)} / ${fmtInt(EX.n - 1)} = ${ms2(EX.ss / (EX.n - 1))}. Tak samo liczymy wszystkie ${fmtInt(TRIALS)} prób: każdy wynik rośnie ${fmtInt(N_BASE)} / ${fmtInt(N_BASE - 1)} = ${fx(N_BASE / (N_BASE - 1))} raza, więc histogram rozciąga się w prawo (niebieski). Średnia niebieskich wyników: ${f2(shownMean(blueOf(b)))} ms², przy linii prawdy.`;
    },
    why: `Odchylenia od średniej z próby sumują się do zera (lekcja 1.1). Gdy znamy ${fmtInt(N_BASE - 1)} z nich, ostatnie jest wyznaczone: to minus suma pozostałych. Swobodnych odchyleń jest więc liczba − 1, i tylko one niosą informację o rozrzucie. Ta liczba to [[stopnie swobody]] (degrees of freedom). Dzielenie przez stopnie swobody zamiast przez liczbę sesji to poprawka Bessela (Bessel's correction). To nie sztuczka: dzielimy przez tyle odchyleń, ile mogło się swobodnie ułożyć. Następny krok sprawdza, kiedy poprawka ma znaczenie.`,
    formulas: (s) => {
      const d = EX.devs;
      const expr: Array<string | FormulaTerm> = [{ label: 'suma wszystkich odchyleń', value: 0, text: '0' }, '−', '('];
      d.slice(0, -1).forEach((v, i) => {
        if (i > 0) expr.push('+');
        expr.push(term(`odchylenie sesji ${fmtInt(i + 1)}`, v, 'proba'));
      });
      expr.push(')');
      return [
        { result: term('wariancja przez liczbę − 1 (ms²)', EX.ss / (EX.n - 1), 'przez-n1'), expr: [term('suma kwadratów', EX.ss, 'proba'), '/', ...n1Terms(EX.n)] },
        { result: term(`odchylenie sesji ${fmtInt(d.length)} (ms)`, d[d.length - 1], 'proba'), expr },
        simFormula(`średni wynik przez liczbę − 1 z ${probGen(TRIALS)} (ms²)`, blueOf(base(s)), 'przez-n1'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'poprawka' }),
    animate: { duration: 4, lead: `Te same ${fmtInt(TRIALS)} prób dzielimy teraz przez liczbę − 1.`, frame: stretchFrame },
  },
  {
    id: 'suwak',
    title: 'Kiedy to ma znaczenie',
    controls: ['n'],
    what: (s) => {
      const { n, sum } = slideOf(s);
      return `Suwak ustawia liczbę sesji w jednej próbie (od ${fmtInt(N_MIN)} do ${fmtInt(N_MAX)}); dla każdego ustawienia generator robi nowe ${fmtInt(TRIALS)} prób. Teraz ${sesji(n)} w próbie: pomarańczowe wyniki średnio ${f2(shownMean(sum.varN))} ms², niebieskie średnio ${f2(shownMean(blueOf(sum)))} ms². Rachunek bez losowania: średni wynik przez liczbę / prawda = (liczba − 1) / liczba = (${fmtInt(n)} − 1) / ${fmtInt(n)} = ${fmtNum(factor(n), 3)}, czyli ${pctAuto(factor(n))} prawdy.`;
    },
    why: (s) => {
      const { n } = slideOf(s);
      const refs = REF_NS.map((r) => `przy ${fmtInt(r)} — ${pctAuto(factor(r))}`).join(', ');
      return `Dzielenie przez liczbę daje średnio: ${refs} prawdy. Zaniżenie to 1 / liczba${n === N_BASE ? '' : `, teraz ${pctAuto(1 - factor(n))}`}. Przy tysiącach sesji różnica znika, a przy ${sesjach(N_BASE)} na strefę to aż ${pctAuto(1 - factor(N_BASE))}. Poprawka liczy się wtedy, gdy grupa jest mała, na przykład wariancja w każdej strefie i godzinie z kilku sesji.`;
    },
    formulas: (s) => {
      const { n, sum } = slideOf(s);
      return [factorFormula(n), ratioFormula(sum.varN), simFormula('średni wynik przez liczbę − 1 (ms²)', blueOf(sum), 'przez-n1')];
    },
    apply: (s, env) => {
      const n = sliderN(env);
      return { ...s, phase: 'suwak', slide: { n, raw: n === N_BASE ? s.raw : drawRaw(env, n, TRIALS) } };
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const b = base(s);
      return `Analityk dzielący przez ${fmtInt(N_BASE)} zaniża średnio o ${pctAuto(1 - factor(N_BASE))}: dostaje przeciętnie ${fx(theoryN)} zamiast ${ms2(TRUE_VAR)} (w symulacji ${f2(shownMean(b.varN))} ms²). Pandas dzieli przez liczbę − 1 i trafia przeciętnie w prawdę (w symulacji ${f2(shownMean(blueOf(b)))} ms²). Uwaga na narzędzia: numpy (\`np.var\`) domyślnie dzieli przez liczbę, pandas (\`.var()\`) przez liczbę − 1.`;
    },
    why: `Która liczba jest dobra, zależy od pytania. Gdy opisujesz dokładnie te dane, które masz (wszystkie sesje dnia, nic nie uogólniasz), dziel przez liczbę. Gdy z próby szacujesz rozrzut czegoś większego, także sesji, których nie widzisz, dziel przez liczbę − 1. Pułapki pokazują dwie granice poprawki: odchylenie standardowe i pojedynczy wynik z małej próby.`,
    formulas: () => [
      {
        result: { label: 'średnie zaniżenie przez liczbę', value: 1 - factor(N_BASE), text: pctAuto(1 - factor(N_BASE)), tag: 'przez-n' },
        expr: [{ label: 'cała prawda', value: 1, text: '1' }, '−', { label: '(liczba − 1) / liczba', value: factor(N_BASE), text: fmtNum(factor(N_BASE), 3), tag: 'przez-n' }],
      },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz', slide: null }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.5: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.5',
  title: 'Dlaczego mała próba zaniża rozrzut?',
  part: 1,
  level: 'pogłębienie',
  requires: ['1.4'],
  defaultSeed: DEFAULT_SEED_1_5,
  question: `Generator Stacji wie, że średni czas klatki sesji w strefie ${ZONE_NAME} na sprzęcie klasy „${HW_NAME}” ma odchylenie standardowe ${ms(TRUE_SD)}, czyli wariancję ${ms2(TRUE_VAR)}. Analityk co dzień bierze ${sesji(N_BASE)} i liczy wariancję jak w lekcji 1.4: dzieląc przez ${fmtInt(N_BASE)}. Czy przeciętnie trafia w ${fx(TRUE_VAR)}? Pandas dzieli przez ${fmtInt(N_BASE - 1)} — kto ma rację?`,
  params: [
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N_BASE, min: N_MIN, max: N_MAX, step: 1, format: (v) => sesji(v) },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
