/**
 * Lekcja 4.15 — Losowanie bez zwracania i ze strumienia: przerwany Fisher–Yates (k z n przy znanym n),
 * „pierwsze 10" w strumieniu danych, zbiornik (k / i), drabina przetrwania (iloczyn się skraca), symulacja.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BINS, CHECKPOINTS, DEFAULT_SEED_X, HOURS, K, LATE, N_HOUR, N_HOUR2, N_LOW, POP_K, POP_N, STREAM_FY, STREAM_SIM, STREAM_TOY,
  type Sim, type Swap, TOY_K, TOY_K_MAX, TOY_N, applySwaps, binHi, binLo, binMean, extremes, factorial, falling, partialFisherYates,
  simulateCached, slotsAfter, stepNo, subsets, toyTrace,
} from './model';
import { sandbox } from './sandbox';
import { type Cell, type HistSpec, type ItemState, type LadderSpec, type StreamSpec, sceneOf } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface Decision { index: number; item: number; chance: number; draw: number; slot: number }
export interface State {
  phase: number;
  fy: { swaps: readonly Swap[]; picks: readonly number[] } | null;
  toy: { k: number; decisions: readonly Decision[] } | null;
  sim: Sim | null;
}

const setup = (_env: Env): State => ({ phase: 0, fy: null, toy: null, sim: null });

const PCT1 = (x: number): string => fmtPct(x, 1);
const term = (label: string, value: number, text = fmtInt(value), tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const firstK = (k: number): string => (k === 1 ? 'zgłoszenie 1 wchodzi wprost na wolne miejsce' : `zgłoszenia 1–${k} wchodzą wprost na wolne miejsca`);
/** Biernik: „pamięć na 1 przegródkę”. */
const slotsAcc = (k: number): string => fmtCount(k, 'przegródkę', 'przegródki', 'przegródek');
/** Typowy rozrzut liczby zachowań pojedynczego numeru w kroku 5: pierwiastek z (godziny × szansa × (1 − szansa)). */
export const SIM_SD = Math.sqrt(HOURS * (K / N_HOUR) * (1 - K / N_HOUR));
const slotsWord = (k: number): string => fmtCount(k, 'przegródka', 'przegródki', 'przegródek');
export const FAIR = (HOURS * K) / N_HOUR;
const Y_MAX = FAIR * 1.5;

// ───────── obrazy ─────────

const identity = Array.from({ length: POP_N }, (_, i) => i);
const popAt = (s: State) => ({ n: POP_N, k: POP_K, swaps: s.fy?.swaps ?? [], done: s.fy ? POP_K : 0, order: s.fy ? applySwaps(POP_N, s.fy.swaps) : identity });

/** Kolory taśmy po pierwszych `upTo` decyzjach. */
function itemStates(dec: readonly Decision[], k: number, upTo: number, n: number): ItemState[] {
  const slots = slotsAfter(dec, k, upTo);
  return Array.from({ length: n }, (_, i) => {
    if (i >= upTo) return 'wait';
    if (slots.includes(i + 1)) return 'in';
    return dec[i].slot >= 0 ? 'out' : 'pass';
  });
}
const toyTitle = (k: number): string => `zbiornik: ${slotsWord(k)}`;
const entryHeading = (k: number, i: number): string => (i <= k ? `zgłoszenie ${i}: wolna przegródka — wchodzi na pewno` : `zgłoszenie ${i}: szansa wejścia ${k} / ${i} = ${PCT1(k / i)}`);

const firstTenStream: StreamSpec = {
  k: K, slots: Array.from({ length: K }, (_, s) => s + 1), title: `pamięć: ${fmtInt(K)} zrzutów`,
  items: Array.from({ length: TOY_N }, (_, i) => (i < K ? 'in' : 'pass')), heading: `„pierwsze ${K}”: zgłoszenia od ${K + 1} dalej nie mają szans`,
};
function toyStream(toy: NonNullable<State['toy']>, heading?: string): StreamSpec {
  const n = toy.decisions.length;
  return { k: toy.k, slots: slotsAfter(toy.decisions, toy.k, n), items: itemStates(toy.decisions, toy.k, n, n), title: toyTitle(toy.k), heading: heading ?? entryHeading(toy.k, n) };
}

/** Drabina dla zgłoszenia `from` (wejście) i dla zgłoszenia 1. */
function ladderRows(): LadderSpec['rows'] {
  const frac = (num: number, den: number, cutNum: boolean, cutDen: boolean): Cell => ({ num, den, cutNum, cutDen });
  const tail: Cell[] = [{ dots: true }, frac(N_HOUR - 2, N_HOUR - 1, true, true), frac(N_HOUR - 1, N_HOUR, true, false)];
  const result = `= ${fmtInt(K)}/${fmtInt(N_HOUR)} = ${fmtPct(K / N_HOUR)}`;
  return [
    { title: `zgłoszenie numer ${fmtInt(LATE)}: wejście × przetrwanie zgłoszeń ${fmtInt(LATE + 1)}–${fmtInt(N_HOUR)}`, result,
      cells: [frac(K, LATE, false, true), frac(LATE, LATE + 1, true, true), frac(LATE + 1, LATE + 2, true, true), frac(LATE + 2, LATE + 3, true, true), ...tail] },
    { title: `zgłoszenie numer 1: wejście na pewno × przetrwanie zgłoszeń ${fmtInt(K + 1)}–${fmtInt(N_HOUR)}`, result,
      cells: [{ whole: 1 }, frac(K, K + 1, false, true), frac(K + 1, K + 2, true, true), frac(K + 2, K + 3, true, true), ...tail] },
  ];
}
const LADDER = ladderRows();

const binLabel = (bins: readonly number[]) => (b: number): string => `numery ${fmtInt(binLo(b, N_HOUR))}–${fmtInt(binHi(b, N_HOUR))}: średnio ${fmtFixed(binMean(bins, b, N_HOUR), 1)} zachowania`;
function histOf(sim: Sim, part = CHECKPOINTS - 1, opacity = 1, heading?: string): HistSpec {
  const bins = sim.binsAt[part], hours = Math.round((HOURS * (part + 1)) / CHECKPOINTS), fair = (hours * K) / N_HOUR;
  return {
    n: N_HOUR, means: bins.map((_, b) => binMean(bins, b, N_HOUR)), fair, fairText: `uczciwie: ${fmtInt(fair)} na numer`, yMax: Y_MAX,
    binLabel: binLabel(bins), opacity, heading: heading ?? `${fmtInt(hours)} godzin po ${fmtInt(N_HOUR)} zgłoszeń, zbiornik na ${fmtInt(K)}`,
  };
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 0: return sceneOf({ pop: popAt(s), caption: `${fmtInt(POP_N)} sesji z wczorajszej tabeli. Szara tacka: miejsca na próbę ${fmtInt(POP_K)} sesji.` });
    case 1: return sceneOf({ pop: popAt(s), caption: `Po ${fmtInt(POP_K)} zamianach na tacce leży próba; reszta rzędu zostaje nietknięta.` });
    case 2: return sceneOf({ stream: firstTenStream, caption: `Pierwsze ${fmtInt(TOY_N)} zgłoszeń godziny. Niebieskie zajmują pamięć, szare przejechały dalej.` });
    case 3: return sceneOf({ stream: toyStream(s.toy!), caption: 'Niebieskie: w zbiorniku. Pomarańczowe: weszły, ale potem wypadły. Szare: nie weszły.' });
    case 4: return sceneOf({ ladder: { rows: LADDER, strike: 1 }, caption: 'Licznik każdego ułamka skraca się z mianownikiem poprzedniego (pomarańczowe kreski).' });
    case 5: return sceneOf({ hist: histOf(s.sim!), caption: `Słupek: średnia liczba zachowań numeru w koszyku ${fmtInt(N_HOUR / BINS)} kolejnych numerów. Kreska: wartość oczekiwana.` });
    default: return sceneOf({ hist: histOf(s.sim!, undefined, 1, `każde zgłoszenie: ${fmtInt(K)} / ${fmtInt(N_HOUR)} = ${fmtPct(K / N_HOUR)} na końcu godziny`), caption: 'Ten sam histogram: pierwsze i ostatnie numery mają tyle samo.' });
  }
}

// ───────── predykcje ─────────

export const PREDICT_FIRST = 'x415-pierwsze';
export const PREDICT_ONE = 'x415-numer1';

const predictFirst: PredictTask = {
  kind: 'predykcja', id: PREDICT_FIRST, title: `czy „pierwsze ${K}” jest uczciwe`,
  prompt: `Zachowamy pierwsze ${fmtInt(K)} zgłoszeń godziny. **Czy każde zgłoszenie godziny ma wtedy tę samą szansę znaleźć się wśród zachowanych?**`,
  input: { type: 'choice', options: [{ id: 'tak', text: 'Tak — kolejność zgłoszeń i tak jest przypadkowa' }, { id: 'nie', text: 'Nie — niektóre zgłoszenia nie mają żadnej szansy' }] },
  hints: [
    'Szansę liczymy dla konkretnego numeru zgłoszenia, zanim godzina się zacznie.',
    `Weź zgłoszenie numer ${fmtInt(K + 1)}. Czy jest jakikolwiek przebieg godziny, w którym zostanie zachowane?`,
    `Zgłoszenia 1–${fmtInt(K)} mają szansę 1, zgłoszenia od ${fmtInt(K + 1)} dalej — szansę 0.`,
  ],
  explanation: `Szansa zależy od numeru: 1 dla zgłoszeń 1–${fmtInt(K)}, 0 dla wszystkich późniejszych. Przypadkowa kolejność nie zmienia tego, że późniejsze nie mają szans.`,
  reveal: (answer) => (answer === 'nie'
    ? { truthText: 'nie', verdict: 'trafione', comment: `Zgłoszenia od ${fmtInt(K + 1)} dalej mają szansę 0, choćby przyszły w najciekawszej chwili godziny.` }
    : { truthText: 'nie', verdict: 'daleko', comment: `Szansę liczymy dla numeru zgłoszenia: numer ${fmtInt(K + 1)} nigdy nie trafi do zachowanych. A kolejność zgłoszeń w godzinie często nie jest przypadkowa (pułapka 1).` }),
  samples: { correct: 'nie', wrong: 'tak' },
};

/** Ocena typu „szansa, że zgłoszenie 1 dotrwa do końca" (w procentach). Nazwane pomyłki: ok. 0% i 100%. */
export function oneVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = (100 * K) / N_HOUR;
  if (Math.abs(g - truth) <= 0.15) return 'trafione';
  if (g < 0.3 || g >= 50) return 'daleko';
  return g >= truth / 2 && g <= truth * 2 ? 'blisko' : 'daleko';
}
const predictOne: PredictTask = {
  kind: 'predykcja', id: PREDICT_ONE, title: 'szansa, że zgłoszenie 1 dotrwa do końca',
  prompt: `Zbiornik ma ${slotsWord(K)}, godzina — ${fmtInt(N_HOUR)} zgłoszeń. Zgłoszenie numer 1 weszło na pewno. **Jaka jest szansa, że będzie w zbiorniku na końcu godziny?** Podaj w procentach.`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    `Zgłoszenia 2–${fmtInt(K)} zajmują wolne przegródki i nikogo nie wyrzucają. Groźne są dopiero następne.`,
    `Zgłoszenie numer j (od ${fmtInt(K + 1)}) wchodzi z szansą ${fmtInt(K)} / j i trafia w jedną z ${slotsWord(K)}, więc wyrzuca akurat nasze z szansą 1 / j. Nasze przeżywa je z szansą (j − 1) / j.`,
    `1 × ${fmtInt(K)}/${fmtInt(K + 1)} × ${fmtInt(K + 1)}/${fmtInt(K + 2)} × … × ${fmtInt(N_HOUR - 1)}/${fmtInt(N_HOUR)} = ${fmtInt(K)}/${fmtInt(N_HOUR)} = ${fmtPct(K / N_HOUR)}`,
  ],
  explanation: `Iloczyn szans przetrwania skraca się do ${fmtInt(K)}/${fmtInt(N_HOUR)}: tyle samo, ile ma każde inne zgłoszenie.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = oneVerdict(g), truth = fmtPct(K / N_HOUR);
    const comment = verdict === 'trafione'
      ? `Tyle samo co każde inne zgłoszenie: ${fmtInt(K)} / ${fmtInt(N_HOUR)}. Drabina na scenie pokazuje, dlaczego.`
      : g < 0.3
        ? `Kusi „wystawione na ${fmtInt(N_HOUR - K)} losowań, więc prawie zero”. Ale każde losowanie wyrzuca je tylko z szansą 1 / j, coraz mniejszą — iloczyn szans przetrwania skraca się do ${fmtInt(K)}/${fmtInt(N_HOUR)}.`
        : g >= 50
          ? 'Weszło na pewno, ale późniejsze zgłoszenia mogą je wyrzucić. Każde wyrzuca je z małą szansą 1 / j, ale tych zgłoszeń jest bardzo dużo.'
          : `Iloczyn szans przetrwania skraca się dokładnie do ${fmtInt(K)}/${fmtInt(N_HOUR)} = ${truth} — policz drabinę na scenie.`;
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: (100 * K) / N_HOUR, wrong: 0 },
};

// ───────── wzory ─────────

const prod = (from: number, count: number, label: (s: number) => string): Array<string | FormulaTerm> =>
  Array.from({ length: count }, (_, s) => from - s).flatMap((v, s) => (s === 0 ? [term(label(s), v)] : ['×', term(label(s), v)]));
const fyFormulas = (): LiveFormula[] => [
  { result: term('liczba różnych prób', subsets(POP_N, POP_K)), expr: [...prod(POP_N, POP_K, (s) => `sesje do wyboru na miejsce ${s + 1}`), '/', term(`kolejności ${POP_K} wylosowanych sesji`, factorial(POP_K))], note: 'każda próba z tą samą szansą' },
  { result: term('szansa sesji', POP_K / POP_N, fmtNum(POP_K / POP_N, 3), 'proba'), expr: [term('wielkość próby', POP_K), '/', term('liczba sesji', POP_N)] },
];
const survive = (from: number): LiveFormula => ({
  result: term(`szansa na końcu, zgłoszenie ${fmtInt(from)}`, K / N_HOUR, fmtPct(K / N_HOUR)),
  expr: from === 1
    ? [term('szansa wejścia', 1), '×', term(`przetrwanie zgłoszeń ${fmtInt(K + 1)}–${fmtInt(N_HOUR)}`, K / N_HOUR, `${fmtInt(K)} / ${fmtInt(N_HOUR)}`)]
    : [term('szansa wejścia', K / from, `${fmtInt(K)} / ${fmtInt(from)}`), '×', term(`przetrwanie zgłoszeń ${fmtInt(from + 1)}–${fmtInt(N_HOUR)}`, from / N_HOUR, `${fmtInt(from)} / ${fmtInt(N_HOUR)}`)],
  note: `przetrwanie: ${fmtInt(from === 1 ? K : from)}/${fmtInt(from === 1 ? K + 1 : from + 1)} × … × ${fmtInt(N_HOUR - 1)}/${fmtInt(N_HOUR)} skraca się`,
});

// ───────── kroki ─────────

const K_PARAM: ParamDef = { id: 'k', label: 'pojemność zbiornika', kind: 'slider', default: TOY_K, min: 1, max: TOY_K_MAX, step: 1, format: (v) => fmtInt(v) };
const kOf = (env: Env): number => Math.max(1, Math.min(TOY_K_MAX, Math.round(Number(env.params.k ?? TOY_K))));

const pick1 = (picks: readonly number[]): string => fmtList(picks.map((p) => fmtInt(p + 1)));

const steps: Array<Step<State>> = [
  {
    id: 'kzn', title: `${POP_K} z ${POP_N}, gdy znamy liczbę sesji`,
    what: (s) => `Wczorajsza tabela ma ${fmtInt(POP_N)} sesji. Do ręcznego przejrzenia chcemy ${fmtInt(POP_K)}, każdą z tą samą szansą i bez powtórzeń. To [[losowanie bez zwracania]] z lekcji 3.4. Robimy początek [[algorytm Fishera–Yatesa|tasowania Fishera–Yatesa]] (lekcja 4.14), ale od przodu: na miejsce 1 losujemy jedną z ${fmtInt(POP_N)} sesji i zamieniamy ją z tą, która tam stała. Na miejsce 2 losujemy jedną z ${fmtInt(POP_N - 1)} pozostałych (z miejsc 2–${POP_N}), potem z ${fmtInt(POP_N - 2)}, z ${fmtInt(POP_N - 3)}, z ${fmtInt(POP_N - 4)} — i stop. ${fmtCount(POP_K, 'losowanie', 'losowania', 'losowań')} zamiast ${fmtInt(POP_N - 1)} przy pełnym tasowaniu. W tym losowaniu na tackę trafiły sesje ${pick1(s.fy!.picks)}.

Każdy ciąg losowań jest tak samo prawdopodobny. Ciągów jest ${Array.from({ length: POP_K }, (_, s) => fmtInt(POP_N - s)).join(' × ')} = ${fmtInt(falling(POP_N, POP_K))}. Ten sam zbiór ${POP_K} sesji powstaje z ${Array.from({ length: POP_K }, (_, s) => POP_K - s).join(' × ')} = ${fmtInt(factorial(POP_K))} kolejności, więc różnych prób jest ${fmtInt(falling(POP_N, POP_K))} / ${fmtInt(factorial(POP_K))} = ${fmtInt(subsets(POP_N, POP_K))} i każda ma tę samą szansę. Szansa jednej sesji: ${POP_K} / ${POP_N} = ${fmtNum(POP_K / POP_N, 3)}.`,
    why: `Losowanie bez zwracania to tasowanie przerwane po tylu krokach, ile sesji chcemy: dalsze miejsca nas nie obchodzą, więc nie trzeba tasować całej listy. Warunek: znamy liczbę wszystkich sesji, bo na miejsce 1 losujemy spośród wszystkich. W kroku ${stepNo('strumien')} tego warunku zabraknie.`,
    formulas: () => fyFormulas(),
    apply: (s, env) => ({ ...s, phase: 1, fy: partialFisherYates(POP_N, POP_K, env.rng(STREAM_FY)) }),
    animate: {
      duration: 5, lead: `${POP_K} razy: losujemy sesję z jeszcze niewybranych i przenosimy ją na kolejne miejsce tacki.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const sw = next.fy!.swaps, q = Math.min(sw.length - 1e-9, t * sw.length), d = Math.floor(q);
        return sceneOf({ pop: { n: POP_N, k: POP_K, swaps: sw, done: d, order: applySwaps(POP_N, sw, d), moving: { swap: sw[d], f: ease(q - d) } }, caption: `Miejsce ${d + 1}: losujemy jedną z ${POP_N - d} sesji z miejsc ${d + 1}–${POP_N}.` });
      },
    },
  },
  {
    id: 'strumien', title: 'Strumień danych: nie znamy końca', predict: predictFirst,
    what: `Serwer Stacji dostaje zgłoszenia błędów po jednym. Nie wie, czy w tej godzinie przyjdzie ich ${fmtInt(N_LOW)}, czy ${fmtInt(N_HOUR2)}, a pamięci starcza na ${fmtInt(K)} pełnych zrzutów naraz. Takie dane to [[strumień danych]] (data stream): przychodzą po kolei, mogą się nie kończyć i nie przechowujemy ich w całości. To co innego niż [[strumień generatora]] z lekcji 4.11.

Pomysł z predykcji: zachować pierwsze ${fmtInt(K)} zgłoszeń. Na scenie zgłoszenia 1–${K} zajęły pamięć, a zgłoszenia od ${K + 1} dalej przejeżdżają (szare). Szansa zachowania zgłoszeń 1–${K}: 1. Szansa każdego późniejszego: 0. Losowanie z kroku 1 też nie zadziała: na miejsce 1 trzeba losować spośród wszystkich zgłoszeń godziny, a ich liczbę znamy dopiero na końcu.`,
    why: `Znane sposoby zawodzą, gdy liczby elementów nie znamy z góry: „pierwsze ${K}” jest proste, ale niesprawiedliwe, a losowanie z kroku 1 potrzebuje całej listy. Potrzebny jest przepis, który po każdym zgłoszeniu trzyma sprawiedliwy wybór z tego, co już przyszło — to krok ${stepNo('zbiornik')}.`,
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'zbiornik', title: 'Zbiornik', controls: ['k'],
    what: (s) => {
      const { k, decisions: dec } = s.toy!, after = dec.filter((d) => d.index >= k), entered = after.filter((d) => d.slot >= 0).length;
      const final = slotsAfter(dec, k, dec.length);
      const late = k + 1 <= TOY_N ? ` Zgłoszenie ${k + 1} wchodzi z szansą ${k} / ${k + 1} = ${PCT1(k / (k + 1))}, zgłoszenie ${TOY_N} — z szansą ${k} / ${TOY_N} = ${PCT1(k / TOY_N)}.` : '';
      return `Przepis dla pamięci na ${slotsAcc(k)}: ${firstK(k)}. Każde dalsze zgłoszenie numer i wchodzi z szansą pojemność / numer zgłoszenia: losujemy liczbę od 1 do i (bez obciążenia, [[metoda odrzucania|metodą odrzucania]] z lekcji 4.13). Jeśli wyszło najwyżej ${k}, zgłoszenie zajmuje przegródkę o tym numerze, a stare zgłoszenie z niej wypada (pomarańczowe). Inaczej zgłoszenie jedzie dalej (szare). Przegródki to [[zbiornik]] (reservoir), a cały przepis to [[próbkowanie zbiornikowe]] (reservoir sampling).${late}

W tym losowaniu z ${fmtCountCase(after.length, 'zgłoszenia', 'zgłoszeń')} po zapełnieniu ${verbFor(entered, 'weszło', 'weszły', 'weszło')} ${fmtCount(entered, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń')}, tyle samo starych wypadło. W zbiorniku ${k === 1 ? `zostało zgłoszenie ${fmtInt(final[0])}` : `zostały zgłoszenia ${fmtList([...final].sort((a, b) => a - b).map((v) => fmtInt(v)))}`}.`;
    },
    why: (s) => `Pamięć to ${slotsWord(s.toy!.k)} na zrzuty i jeden licznik zgłoszeń — końca godziny nie trzeba znać. Po każdym zgłoszeniu zbiornik jest uczciwą próbą wszystkiego, co już przyszło; dlaczego uczciwą, policzymy w kroku ${stepNo('rowno')}. Suwak „pojemność zbiornika” zmienia liczbę przegródek.`,
    formulas: (s) => {
      const k = s.toy!.k;
      return [{ result: term(`szansa wejścia zgłoszenia ${TOY_N}`, k / TOY_N, PCT1(k / TOY_N), 'strumien'), expr: [term('pojemność', k), '/', term('numer zgłoszenia', TOY_N)] }];
    },
    apply: (s, env) => {
      const k = kOf(env);
      return { ...s, phase: 3, toy: { k, decisions: toyTrace(k, TOY_N, env.rng(STREAM_TOY)).decisions } };
    },
    animate: {
      duration: 10, lead: 'Zgłoszenia przychodzą po kolei. Napis nad taśmą: szansa wejścia = pojemność / numer zgłoszenia.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const { k, decisions: dec } = next.toy!, n = dec.length, q = Math.min(n - 1e-9, t * n), d = Math.floor(q), f = q - d, cur = dec[d];
        const items = itemStates(dec, k, f < 0.5 ? d : d + 1, n);
        if (f < 0.5) items[d] = 'now';
        const st: StreamSpec = { k, slots: slotsAfter(dec, k, f < 0.5 ? d : d + 1), items, title: toyTitle(k), heading: entryHeading(k, cur.item), ...(cur.slot >= 0 ? { flying: { item: cur.item, slot: cur.slot, f: ease(Math.min(1, f * 2)) } } : {}) };
        return sceneOf({ stream: st, caption: cur.slot >= 0 ? `Zgłoszenie ${cur.item} wchodzi do przegródki ${cur.slot + 1}.` : `Zgłoszenie ${cur.item} jedzie dalej.` });
      },
    },
  },
  {
    id: 'rowno', title: 'Dlaczego wszyscy mają równo', predict: predictOne,
    what: `Zgłoszenie numer ${fmtInt(LATE)}, zbiornik na ${fmtInt(K)}, godzina z ${fmtInt(N_HOUR)} zgłoszeń. Wchodzi z szansą ${K}/${LATE}. Każde następne zgłoszenie numer j wchodzi z szansą ${K} / j i trafia w jedną z ${slotsWord(K)}, więc wyrzuca akurat nasze z szansą (${K} / j) × (1 / ${K}), czyli 1 / j. Nasze przeżywa je z szansą 1 − 1 / j, czyli (j − 1) / j: zgłoszenie ${LATE + 1} — z szansą ${LATE}/${LATE + 1}, zgłoszenie ${LATE + 2} — ${LATE + 1}/${LATE + 2} i tak dalej, aż do ${N_HOUR - 1}/${fmtInt(N_HOUR)}.

Szansa na końcu to iloczyn: ${K}/${LATE} × ${LATE}/${LATE + 1} × ${LATE + 1}/${LATE + 2} × … × ${N_HOUR - 1}/${fmtInt(N_HOUR)}. Licznik każdego ułamka skraca się z mianownikiem poprzedniego (pomarańczowe kreski na scenie), zostaje ${K}/${fmtInt(N_HOUR)}, czyli ${fmtPct(K / N_HOUR)}. Zgłoszenie numer 1 wchodzi na pewno, a potem musi przeżyć zgłoszenia ${K + 1}–${fmtInt(N_HOUR)}: 1 × ${K}/${K + 1} × ${K + 1}/${K + 2} × … × ${N_HOUR - 1}/${fmtInt(N_HOUR)} — też ${K}/${fmtInt(N_HOUR)}. Tak samo każde inne zgłoszenie.`,
    why: `Późne zgłoszenie wchodzi rzadziej, ale krócej czeka na wyrzucenie; wczesne wchodzi łatwo, ale musi przetrwać wiele losowań. Iloczyn wyrównuje to dokładnie, bez przybliżeń: na końcu każde zgłoszenie ma szansę pojemność / liczba zgłoszeń. To rachunek, nie losowanie — w kroku ${stepNo('symulacja')} sprawdzimy go symulacją.`,
    formulas: () => [survive(LATE), survive(1)],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 5, lead: 'Zapisujemy szanse przetrwania jako ułamki w rzędzie i skracamy je.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const fade = 1 - phase(t, 0, 0.15);
        return sceneOf({ stream: fade > 0 ? { ...toyStream(prev.toy!), opacity: fade } : null, ladder: { rows: LADDER, strike: phase(t, 0.25, 1), opacity: phase(t, 0.1, 0.25) }, caption: 'Skracamy liczniki z mianownikami.' });
      },
    },
  },
  {
    id: 'symulacja', title: 'Sprawdzian symulacją',
    what: (s) => {
      const sim = s.sim!, ex = extremes(sim.counts), bins = sim.binsAt[CHECKPOINTS - 1], means = bins.map((_, b) => binMean(bins, b, N_HOUR));
      const avg = (a: number, b: number): number => sim.counts.slice(a - 1, b).reduce((x, y) => x + y, 0) / (b - a + 1);
      const where = (at: number[]): string => (at.length === 1 ? `numer ${fmtInt(at[0])}` : `${fmtCount(at.length, 'numer', 'numery', 'numerów')}`);
      return `Puszczamy ${fmtInt(HOURS)} godzin po ${fmtInt(N_HOUR)} zgłoszeń przez zbiornik na ${fmtInt(K)} i liczymy, ile razy każdy numer był w zbiorniku na końcu godziny. Słupek to średnia z ${fmtInt(N_HOUR / BINS)} kolejnych numerów. Oczekiwana liczba zachowań numeru = liczba godzin × pojemność / liczba zgłoszeń = ${fmtInt(HOURS)} × ${K} / ${fmtInt(N_HOUR)} = ${fmtInt(FAIR)} (kreska). Pojedynczy numer odchyla się od tego zwykle o ok. ${fmtFixed(SIM_SD, 1)} w górę lub w dół: typowy rozrzut =pierwiastek z (${fmtInt(HOURS)} × ${fmtNum(K / N_HOUR, 2)} × ${fmtNum(1 - K / N_HOUR, 2)}) ≈ ${fmtFixed(SIM_SD, 1)}.

W tym losowaniu: słupki koszyków od ${fmtFixed(Math.min(...means), 1)} do ${fmtFixed(Math.max(...means), 1)}. Numery 1–${K}: średnio ${fmtFixed(avg(1, K), 1)} zachowania, numery ${fmtInt(N_HOUR - K + 1)}–${fmtInt(N_HOUR)}: ${fmtFixed(avg(N_HOUR - K + 1, N_HOUR), 1)}. Pojedynczy numer: najmniej ${fmtInt(ex.min)} (${where(ex.minAt)}), najwięcej ${fmtInt(ex.max)} (${where(ex.maxAt)}).`;
    },
    why: `Rachunek z kroku ${stepNo('rowno')} widać na danych: histogram jest płaski, żaden zakres numerów nie jest uprzywilejowany — ani pierwsze, ani ostatnie zgłoszenia. Odchylenia pojedynczych numerów to rozrzut losowania, nie wada metody: przy innym ziarnie wypadną na innych numerach.`,
    formulas: (s) => {
      const c = s.sim!.counts.slice(0, K).reduce((a, b) => a + b, 0);
      return [
        { result: term('oczekiwana liczba zachowań numeru', FAIR, fmtInt(FAIR), 'uczciwie'), expr: [term('liczba godzin', HOURS), '×', term('pojemność', K), '/', term('liczba zgłoszeń', N_HOUR)] },
        { result: term(`średnio, numery 1–${K}`, c / K, fmtFixed(c / K, 1)), expr: [term(`zachowania numerów 1–${K}`, c), '/', term('liczba numerów', K)] },
        { result: term('typowy rozrzut pojedynczego numeru', SIM_SD, fmtFixed(SIM_SD, 1)), expr: ['pierwiastek z (', term('liczba godzin', HOURS), '×', term('szansa na końcu', K / N_HOUR, fmtNum(K / N_HOUR, 2)), '×', term('1 − szansa', 1 - K / N_HOUR, fmtNum(1 - K / N_HOUR, 2)), ')'], note: 'wynik w przybliżeniu' },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 5, sim: simulateCached(env, STREAM_SIM, 'zbiornik', K, N_HOUR, HOURS, 0, CHECKPOINTS) }),
    animate: {
      duration: 4, lead: `Puszczamy ${fmtInt(HOURS)} godzin przez zbiornik i liczymy zachowania każdego numeru.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const fade = 1 - phase(t, 0, 0.15), part = Math.min(CHECKPOINTS - 1, Math.floor(phase(t, 0.15, 1) * CHECKPOINTS));
        return sceneOf({ ladder: fade > 0 ? { rows: LADDER, strike: 1, opacity: fade } : null, hist: histOf(next.sim!, part, phase(t, 0.05, 0.2)), caption: 'Histogram wypełnia się kolejnymi godzinami.' });
      },
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Zbiornik: pierwsze ${fmtInt(K)} zgłoszeń wprost, zgłoszenie numer i z szansą ${K} / i na losowe miejsce. Zgłoszenie numer ${fmtInt(N_HOUR)} wchodzi z szansą ${K} / ${fmtInt(N_HOUR)} = ${fmtPct(K / N_HOUR)}. Na końcu godziny każde zgłoszenie, pierwsze i ostatnie, jest wśród zachowanych z szansą pojemność / liczba zgłoszeń: ${K} / ${fmtInt(N_HOUR)} = ${fmtPct(K / N_HOUR)} przy ${fmtInt(N_HOUR)} zgłoszeń, ${K} / ${fmtInt(N_HOUR2)} = ${fmtNum((100 * K) / N_HOUR2, 1)}% przy ${fmtInt(N_HOUR2)}.

Do każdego zachowanego zrzutu dopisz liczbę zgłoszeń jego godziny. Zrzut z godziny z ${fmtInt(N_HOUR2)} zgłoszeń zastępuje ${fmtInt(N_HOUR2)} / ${K} = ${fmtInt(N_HOUR2 / K)} zgłoszeń — to jego [[waga]] przy szacowaniu, ile było błędów danego rodzaju (lekcje 5.9 i 5.11).`,
    why: `Odpowiedź na pytanie lekcji: tak. Ostatnie zgłoszenie wchodzi z małą szansą, pierwsze na pewno, ale pierwsze musi potem przetrwać ${fmtInt(N_HOUR - K)} losowań. Na końcu godziny oba mają dokładnie tę samą szansę.`,
    formulas: () => [
      { result: term(`szansa na końcu, godzina z ${fmtInt(N_HOUR)} zgłoszeń`, K / N_HOUR, fmtPct(K / N_HOUR)), expr: [term('pojemność', K), '/', term('liczba zgłoszeń', N_HOUR)] },
      { result: term(`szansa na końcu, godzina z ${fmtInt(N_HOUR2)} zgłoszeń`, K / N_HOUR2, `${fmtNum((100 * K) / N_HOUR2, 1)}%`), expr: [term('pojemność', K), '/', term('liczba zgłoszeń', N_HOUR2)] },
      { result: term('waga zrzutu', N_HOUR2 / K), expr: [term('liczba zgłoszeń godziny', N_HOUR2), '/', term('pojemność', K)] },
    ],
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '4.15', title: 'Czy ostatni błąd w godzinie ma tę samą szansę na zachowanie co pierwszy?', part: 4, level: 'rdzeń', requires: ['4.13'], defaultSeed: DEFAULT_SEED_X,
  question: `Serwer Stacji przyjmuje zgłoszenia błędów i z każdej godziny zachowuje **${fmtInt(K)} pełnych zrzutów** — pamięci starcza na ${fmtInt(K)} naraz, reszta zgłoszeń trafia tylko do licznika. Nie wiadomo z góry, ile błędów przyjdzie: raz ${fmtInt(N_LOW)}, raz ${fmtInt(N_HOUR2)}. Zespół chce, żeby każdy błąd z godziny miał tę samą szansę znaleźć się wśród zachowanych. Jak wybierać na bieżąco, nie znając końca godziny? Jaka jest szansa, że błąd numer ${fmtInt(N_HOUR)} zostanie zachowany w chwili, gdy przychodzi — i czy błąd numer 1 ma na końcu godziny taką samą szansę jak ostatni?`,
  params: [K_PARAM], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
