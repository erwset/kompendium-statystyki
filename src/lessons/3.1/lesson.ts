/**
 * LEKCJA 3.1 „Zero-jedynkowy (Bernoulli)” — pierwsza karta części 3.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe liczby z generatora (jedna na sesję) + szansa maszyny. Wszystko, co widać —
 * jedynki, średnia, wariancja, podpisy — jest liczone z tych liczb (wynik 1, gdy liczba < szansa).
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import { DEFAULT_SEED, FRAME_LIMIT_MS, GRID_COLS, N0, P0, P_SLIDER, SB_REPEATS, STEP_ORDER, columnStats, countOnes, drawMachine, exactDigits, guessVerdict, outcome, stepNo, theorySd, type ColumnStats, type StepId } from './model';
import { awarii, fmtShare, fmtU, meanFormula, longVarFormula, pair, sceneOf, sdFormula, sesji, shortVarFormula, term, varText, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Liczby z generatora, po jednej na sesję (0…1). */
  u: Float64Array;
  /** Szansa awarii maszyny w tej fazie (suwak w krokach 4 i 6, poza nimi P0). */
  p: number;
}

export const PREDICT_MEAN = '3.1-p-srednia';
export const PREDICT_PEAK = '3.1-p-najwiekszy';
/** Szczyt krzywej odchylenia: kolumna pół na pół. */
const PEAK = 0.5;

function setup(env: Env): State {
  return { phase: 'pytanie', u: drawMachine(env, N0), p: P0 };
}

function sliderP(env: Env): number {
  const v = env.params.p;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : P0;
}

/** Statystyki kolumny przy szansie maszyny z tej fazy. */
export const statsOf = (s: State, p: number = s.p): ColumnStats => columnStats(s.u.length, countOnes(s.u, p));

const krok = (id: StepId): string => fmtInt(stepNo(id));
// ───────────────────────────── obraz ─────────────────────────────

const pointerOf = (s: State) => ({ u: s.u[0], fall: 1, result: true });

function look(s: State): Look {
  const n = s.u.length;
  switch (s.phase) {
    case 'pytanie':
      return { u: s.u, p: s.p, shown: 0, caption: `Maszyna i pusta kolumna na ${sesji(n)}. Nic jeszcze nie wylosowano.` };
    case 'maszyna':
      return { u: s.u, p: s.p, shown: 1, pointer: pointerOf(s), caption: 'Wskaźnik leży tam, gdzie wypadła liczba z generatora. Pomarańczowa część paska: awaria.' };
    case 'piecdziesiat':
      return { u: s.u, p: s.p, shown: n, expected: true, caption: 'Pomarańczowy klocek: sesja z awarią (1), niebieski: bez awarii (0). Słupki na dole: odsetek wierszy z każdą wartością.' };
    case 'srednia':
      return { u: s.u, p: s.p, shown: n, mean: true, caption: 'Pionowa kreska to średnia kolumny — stoi tam, gdzie słupki by się zrównoważyły.' };
    case 'teoria':
      return { u: s.u, p: s.p, shown: n, mean: true, model: s.p, caption: 'Obrys to model ze wzoru: nad 1 wysokość p, nad 0 wysokość 1 − p. Klocki to dane.' };
    case 'rozrzut':
      return { u: s.u, p: s.p, shown: n, mean: true, segments: 1, squares: 1, caption: 'Odcinek od każdego klocka do średniej i kwadrat z każdej odległości: duży dla jedynek, mały dla zer.' };
    case 'najwiekszy':
      return { u: s.u, p: s.p, shown: n, mean: true, model: s.p, curve: s.p, caption: `Krzywa z prawej: odchylenie kolumny tak/nie dla każdego p. Przerywana kreska: szczyt w ${fmtNum(PEAK)}.` };
    default:
      return { u: s.u, p: s.p, shown: n, mean: true, model: s.p, caption: 'Kolumna awarii, jej średnia (kreska) i model ze wzoru (obrys).' };
  }
}

function view(s: State): SceneSpec {
  return sceneOf(look(s));
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: wskaźnik spada na pasek, potem pierwsza sesja dostaje kolor. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const fall = phase(t, 0, 0.6);
  const landed = t >= 0.62;
  return sceneOf({ u: next.u, p: next.p, shown: landed ? 1 : 0, pointer: { u: next.u[0], fall, result: landed }, caption: 'Generator losuje liczbę od 0 do 1.' });
}

/** Krok 2: kolejne sesje — wskaźnik spada po kolei, klocki pojawiają się w siatce i na słupkach. */
function fiftyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const n = next.u.length;
  const drops = n - 1;
  const END = 0.95;
  if (t >= END) return sceneOf({ ...look(next), expected: t >= 0.98 });
  const pos = (t / END) * drops;
  const j = Math.min(drops - 1, Math.floor(pos));
  const local = pos - j;
  const i = j + 1;
  return sceneOf({
    u: next.u,
    p: next.p,
    shown: i + (local >= 0.7 ? 1 : 0),
    pointer: { u: next.u[i], fall: Math.min(1, local / 0.7), result: false },
    caption: `Maszyna losuje sesję ${fmtInt(i + 1)} z ${fmtInt(n)}.`,
  });
}

/** Krok 5: odcinki rosną od klocków do średniej, potem zamieniają się w kwadraty. */
function spreadFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  return sceneOf({ ...look(next), segments: phase(t, 0, 0.45), squares: phase(t, 0.5, 1) });
}

// ───────────────────────────── wzory ─────────────────────────────

// ───────────────────────────── predykcje ─────────────────────────────

const predictMean: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MEAN,
  title: 'średnia kolumny 0/1',
  prompt: `Kolumna \`awaria\` ma ${fmtInt(N0)} wierszy: same zera i jedynki.\n\n**Ile wynosi jej średnia?** Nie licz na kartce — ustaw suwak tam, gdzie podpowiada intuicja.`,
  input: { type: 'slider', min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Średnia to suma wszystkich wartości podzielona przez liczbę wierszy. Ile do sumy dodaje wiersz z zerem, a ile wiersz z jedynką?',
    'Zera nic nie dodają, każda jedynka dodaje 1. Suma wartości to więc liczba jedynek — jest w liczniku pod siatką.',
    `średnia = suma wartości / liczba wierszy = liczba jedynek / ${fmtInt(N0)}. Weź liczbę jedynek spod siatki i podziel ją przez ${fmtInt(N0)}.`,
  ],
  explanation: 'Średnia kolumny zer i jedynek to odsetek jedynek: zera nic nie dodają do sumy, każda jedynka dodaje 1.',
  reveal(answer, state) {
    const s = state as State;
    const st = statsOf(s);
    const g = Number(answer);
    const verdict = guessVerdict(g, st.mean);
    let comment: string;
    if (verdict === 'trafione') comment = 'Trafione: średnia z zer i jedynek to po prostu odsetek jedynek.';
    else if (Math.abs(g - PEAK) < 0.005) {
      comment = `${fmtNum(PEAK)} to średnia dwóch możliwych wartości, 0 i 1. Tak by wyszło, gdyby zer i jedynek było po równo. Tu zer jest ${fmtInt(st.zeros)}, a jedynek ${fmtInt(st.ones)}, więc średnia leży tam, gdzie odsetek jedynek.`;
    } else comment = `Typ był ${g > st.mean ? 'za wysoki' : 'za niski'}. Suma wartości to liczba jedynek (${fmtInt(st.ones)}), a dzielimy przez wszystkie wiersze (${fmtInt(st.n)}).`;
    return { truthText: `${fmtShare(st.mean)} (${fmtInt(st.ones)} / ${fmtInt(st.n)})`, verdict, comment };
  },
  // przy ziarnie domyślnym w kolumnie jest dokładnie N0 × P0 jedynek, więc średnia = P0 (test „przebieg domyślny”)
  samples: { correct: P0, wrong: PEAK },
};

const PEAK_OPTIONS = [
  { id: 'p0', p: P0 },
  { id: 'pol', p: PEAK },
  { id: 'duzo', p: 0.9 },
  { id: 'jeden', p: 1 },
];

const predictPeak: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PEAK,
  title: 'kiedy rozrzut największy',
  prompt: 'Odchylenie kolumny tak/nie zależy tylko od odsetka jedynek.\n\n**Przy jakim odsetku awarii odchylenie kolumny jest największe?**',
  input: { type: 'choice', options: PEAK_OPTIONS.map((o) => ({ id: o.id, text: fmtNum(o.p) })) },
  hints: [
    'Odchylenie mierzy, jak bardzo wiersze różnią się od siebie. Kiedy kolumna zer i jedynek jest najbardziej „pomieszana”?',
    'Przy odsetku 1 każdy wiersz to awaria. Czy wiersze różnią się wtedy od siebie?',
    'odchylenie = pierwiastek z (p × (1 − p)). Policz iloczyn p × (1 − p) dla każdej opcji i porównaj.',
  ],
  explanation: `Iloczyn p × (1 − p) jest największy, gdy oba czynniki są równe: p = ${fmtNum(PEAK)}. Wtedy odchylenie wynosi ${fmtNum(theorySd(PEAK))}.`,
  reveal(answer) {
    const pick = PEAK_OPTIONS.find((o) => o.id === answer);
    const truthText = `${fmtNum(PEAK)} (odchylenie ${fmtNum(theorySd(PEAK))})`;
    if (!pick) return { truthText, verdict: 'daleko', comment: 'Brak odpowiedzi.' };
    const sd = fmtFixed(theorySd(pick.p), 3);
    if (pick.p === PEAK) return { truthText, verdict: 'trafione', comment: 'Trafione: kolumna pół na pół ma najwięcej różnic między wierszami.' };
    if (pick.p === 1)
      return { truthText, verdict: 'daleko', comment: `Przy odsetku 1 każdy wiersz to awaria: wszystkie wartości są równe średniej i odchylenie wynosi ${fmtNum(theorySd(pick.p), 3)}. „Więcej awarii” to nie „większy bałagan” w kolumnie.` };
    return { truthText, verdict: 'blisko', comment: `Przy ${fmtNum(pick.p)} odchylenie wynosi ${sd} — mniej niż w szczycie. Krzywa na scenie pokazuje, gdzie jest najwyżej.` };
  },
  samples: { correct: 'pol', wrong: 'jeden' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna',
    what: (s) => {
      const u = s.u[0];
      const hit = outcome(u, s.p);
      return `Na pasku od 0 do 1 pomarańczowa część ma długość ${fmtNum(s.p)} — tyle wynosi szansa awarii sesji na sprzęcie średnim. Generator podaje liczbę od 0 do 1, każda jest równie możliwa, a wskaźnik spada w to miejsce paska. Wypadło **${fmtU(u, s.p)}**: to ${hit ? 'mniej' : 'nie mniej'} niż ${fmtNum(s.p)}, więc pierwsza sesja ${hit ? 'ma awarię i dostaje w kolumnie 1' : 'jest bez awarii i dostaje w kolumnie 0'}.\n\nReguła maszyny: wynik = 1, gdy liczba z generatora < szansa awarii; inaczej 0.`;
    },
    why: (s) =>
      `Wskaźnik trafia w pomarańczowe w ${fmtPct(s.p)} przypadków, bo pomarańczowa część zajmuje ${fmtPct(s.p)} długości paska. Tak powstaje każda kolumna tak/nie: jedna decyzja na wiersz, za każdym razem z tą samą szansą. Sam generator liczb od 0 do 1 wróci jako rozkład w lekcji 3.8, a maszyna z progiem — w lekcji 4.16. Teraz puścimy ją na pozostałe sesje.`,
    formulas: (s) => [
      {
        result: term('szansa trafienia w pomarańczowe', s.p, fmtFixed(s.p, 2), 'jedynki'),
        expr: [term('długość pomarańczowej części', s.p, fmtFixed(s.p, 2), 'jedynki'), '/', term('długość całego paska', 1, '1')],
        note: 'Każda liczba od 0 do 1 jest równie możliwa, więc szansa trafienia w kawałek paska to jego długość.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'maszyna', p: P0 }),
    animate: { duration: 2.2, frame: machineFrame, lead: 'Generator losuje liczbę od 0 do 1, a wskaźnik spada w to miejsce paska.' },
  },
  {
    id: 'piecdziesiat',
    title: `${fmtInt(N0)} sesji`,
    what: (s) => {
      const st = statsOf(s);
      const expected = st.n * s.p;
      const diff = st.ones - Math.round(expected);
      const vs =
        Math.abs(expected - Math.round(expected)) > 1e-9
          ? ''
          : diff === 0
            ? ' Tym razem wyszło dokładnie tyle.'
            : ` Wyszło o ${fmtCount(Math.abs(diff), 'awarię', 'awarie', 'awarii')} ${diff > 0 ? 'więcej' : 'mniej'}: każda sesja jest losowana osobno, więc liczba awarii za każdym razem trochę skacze.`;
      return `Maszyna losuje pozostałe ${sesji(st.n - 1)}, każdą osobno, z tą samą szansą ${fmtNum(s.p)}. Klocki układają się w siatce po ${fmtInt(GRID_COLS)} w rzędzie, a na wykresie rosną dwa słupki: nad 0 i nad 1. W tym losowaniu ${verbFor(st.ones, 'wypadła', 'wypadły', 'wypadło')} ${awarii(st.ones)} na ${sesji(st.n)}.\n\nZe wzoru oczekujemy średnio: liczba sesji × szansa awarii = ${fmtInt(st.n)} × ${fmtNum(s.p)} = ${fmtNum(expected, 2)} awarii.${vs}`;
    },
    why: (s) => {
      const st = statsOf(s);
      return `Wysokość słupka to odsetek wierszy z daną wartością: ${fmtInt(st.zeros)} / ${fmtInt(st.n)} = ${fmtShare(st.zeros / st.n)} nad 0 i ${fmtInt(st.ones)} / ${fmtInt(st.n)} = ${fmtShare(st.mean)} nad 1. Kolumna tak/nie ma zawsze tylko dwa słupki, nad 0 i nad 1, bez względu na liczbę sesji — cały jej kształt to podział między nimi. W następnym kroku policzymy z niej średnią, tak jak robi to \`AVG\`.`;
    },
    formulas: (s) => {
      const st = statsOf(s);
      return [
        { result: term('oczekiwana liczba awarii', st.n * s.p, fmtNum(st.n * s.p, 2)), expr: [term('liczba sesji', st.n, fmtInt(st.n), 'wiersze'), '×', term('szansa awarii', s.p, fmtNum(s.p))], note: 'Rachunek bez losowania — kotwica, wokół której skacze wynik maszyny.' },
        { result: term('jedynki w tym losowaniu', st.ones, fmtInt(st.ones), 'jedynki'), expr: [term('liczba wierszy', st.n, fmtInt(st.n), 'wiersze'), '−', term('liczba zer', st.zeros, fmtInt(st.zeros), 'zera')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'piecdziesiat', p: P0 }),
    animate: { duration: 6, frame: fiftyFrame, lead: (s) => `Maszyna losuje kolejne ${sesji(s.u.length - 1)}, jedną po drugiej.` },
  },
  {
    id: 'srednia',
    title: 'Średnia kolumny 0/1',
    predict: predictMean,
    what: (s) => {
      const st = statsOf(s);
      return `Liczymy średnią kolumny tak, jak robi to \`AVG\`: sumujemy wszystkie wartości i dzielimy przez liczbę wierszy. Każde zero dodaje 0, każda jedynka 1, więc suma to liczba jedynek: ${fmtInt(st.ones)}. Średnia = ${fmtInt(st.ones)} / ${fmtInt(st.n)} = ${fmtShare(st.mean)}. Na wykresie stoi w tym miejscu pionowa kreska.`;
    },
    why: (s) => {
      const st = statsOf(s);
      const [m, q] = pair(st.mean);
      const d = Math.max(2, exactDigits(st.zeros * st.mean, 4));
      return `Średnia kolumny tak/nie to [[częstość]] jedynek (relative frequency) — tu odsetek awarii. Kreska stoi tam, gdzie wykres by się zrównoważył, gdyby każdy wiersz ważył tyle samo (punkt podparcia z lekcji 1.1): zera ciągną z odległości ${m}, jedynki z odległości ${q}, a ${fmtInt(st.zeros)} × ${m} = ${fmtFixed(st.zeros * st.mean, d)} i ${fmtInt(st.ones)} × ${q} = ${fmtFixed(st.ones * (1 - st.mean), d)}.\n\nWniosek do pracy: \`AVG\` na kolumnie tak/nie to odsetek. W następnym kroku zobaczymy, że cały kształt takiej kolumny wynika z tej jednej liczby.`;
    },
    formulas: (s) => {
      const st = statsOf(s);
      return [
        { result: term('suma wartości', st.ones, fmtInt(st.ones), 'jedynki'), expr: [term('liczba jedynek', st.ones, fmtInt(st.ones), 'jedynki'), '×', '1', '+', term('liczba zer', st.zeros, fmtInt(st.zeros), 'zera'), '×', '0'] },
        meanFormula(st),
      ];
    },
    apply: (s) => ({ ...s, phase: 'srednia', p: P0 }),
  },
  {
    id: 'teoria',
    title: 'Rozkład teoretyczny i parametr',
    what: (s) => {
      const st = statsOf(s);
      const [p, q] = pair(s.p);
      const [m, mq] = pair(st.mean);
      const same = m === p;
      return `Rysujemy obrys słupków ze wzoru: nad 1 wysokość p, nad 0 wysokość 1 − p. Przy p = ${fmtNum(s.p)} obrys ma ${p} nad 1 i ${q} nad 0, a słupki z danych: ${m} i ${mq}.${same ? ' Tym razem dane trafiły w obrys co do wiersza.' : ' Dane trzymają się obrysu, ale nie co do wiersza — to losowanie.'}\n\nSuwak p pod kartą zmienia szansę maszyny. Te same liczby z generatora są wtedy cięte w innym miejscu paska, więc zmienia się i obrys, i klocki.`;
    },
    why: () =>
      'Wielkość, która przyjmuje tylko 1 („tak”) z szansą p albo 0 („nie”) z szansą 1 − p, ma [[rozkład zero-jedynkowy]] (Bernoulli distribution). Wynik 1 nazywa się umownie [[sukces|sukcesem]] (success) — nawet wtedy, gdy to awaria. Liczba p to [[parametr]] (parameter): jedna liczba wybiera jeden rozkład z całej rodziny. Obrys to [[rozkład teoretyczny]] (theoretical distribution), policzony ze wzoru; klocki to dane, które z nim porównujemy.\n\nWniosek: cały rozkład kolumny tak/nie opisuje jedna liczba. W następnym kroku sprawdzimy, czy dotyczy to także rozrzutu.',
    formulas: (s) => {
      const st = statsOf(s);
      const [p, q] = pair(s.p);
      return [
        { result: term('wysokość obrysu nad 0', 1 - s.p, q, 'model'), expr: ['1', '−', term('parametr p', s.p, p, 'model')] },
        { ...meanFormula(st, 'wysokość słupka danych nad 1'), note: 'Odsetek jedynek w danych — porównaj go z p.' },
      ];
    },
    controls: ['p'],
    apply: (s, env) => ({ ...s, phase: 'teoria', p: sliderP(env) }),
  },
  {
    id: 'rozrzut',
    title: 'Rozrzut słownie',
    what: (s) => {
      const st = statsOf(s);
      const [m, q] = pair(st.mean);
      if (st.ones === 0 || st.zeros === 0) {
        return `Wszystkie wiersze mają tę samą wartość, więc każdy leży dokładnie na średniej: odległości wynoszą 0 i [[wariancja]] (variance) też wynosi 0.`;
      }
      return `Od każdego klocka prowadzimy odcinek do kreski średniej. Każda jedynka leży ${q} od średniej (1 − ${m}), każde zero ${m}. [[wariancja|Wariancja]] to średni kwadrat takiej odległości (lekcja 1.4), więc każdy odcinek zamieniamy w kwadrat: ${fmtCount(st.ones, 'kwadrat', 'kwadraty', 'kwadratów')} o boku ${q} i ${fmtInt(st.zeros)} o boku ${m}. Sumę dzielimy przez liczbę wierszy, tak jak \`STDDEV_POP\`.`;
    },
    why: (s) => {
      const st = statsOf(s);
      const [m, q] = pair(st.mean);
      return `Długi rachunek daje to samo co krótki: wariancja = odsetek × (1 − odsetek) = ${m} × ${q} = ${varText(st)}. To nie przypadek — zachodzi przy każdych danych 0/1, bo odległości od średniej zależą tylko od odsetka. [[odchylenie standardowe|Odchylenie standardowe]] to pierwiastek z wariancji: ${fmtFixed(st.sd, 3)}.\n\nWniosek: rozrzut kolumny tak/nie wynika ze średniej — nie trzeba go mierzyć osobno. Dzielimy przez liczbę wierszy, nie przez liczbę wierszy − 1; wersja z „− 1” to lekcja 1.5.`;
    },
    formulas: (s) => {
      const st = statsOf(s);
      return [longVarFormula(st), shortVarFormula(st), sdFormula(st)];
    },
    apply: (s) => ({ ...s, phase: 'rozrzut', p: P0 }),
    animate: { duration: 4, frame: spreadFrame, lead: 'Mierzymy, jak daleko każdy wiersz leży od średniej.' },
  },
  {
    id: 'najwiekszy',
    title: 'Kiedy rozrzut największy',
    predict: predictPeak,
    what: (s) =>
      `Rysujemy krzywą: odchylenie = pierwiastek z (p × (1 − p)) — wzór z kroku ${krok('rozrzut')} — dla każdego p od 0 do 1. Suwak p przesuwa kropkę po krzywej i zmienia maszynę. Teraz p = ${fmtNum(s.p)}, odchylenie ${fmtFixed(theorySd(s.p), 3)}. Szczyt jest w p = ${fmtNum(PEAK)}: pierwiastek z (${fmtNum(PEAK)} × ${fmtNum(PEAK)}) daje ${fmtNum(theorySd(PEAK))}.`,
    why: () =>
      `Przy p = 0 albo 1 wszystkie wiersze są takie same — nie ma czego rozrzucać, odchylenie wynosi 0. Najbardziej rozrzucona jest kolumna pół na pół: każdy wiersz leży ${fmtNum(PEAK)} od średniej. Krzywa jest symetryczna: p i 1 − p dają to samo odchylenie, bo zamieniają tylko rolami zera i jedynki.\n\nWniosek: duże odchylenie kolumny tak/nie znaczy tylko tyle, że odsetek leży bliżej ${fmtNum(PEAK)}. Nie znaczy, że coś się psuje.`,
    formulas: (s) => {
      const p = fmtNum(s.p);
      return [
        {
          result: term('odchylenie przy tym p', theorySd(s.p), fmtFixed(theorySd(s.p), 3), 'krzywa'),
          expr: ['pierwiastek z (', term('parametr p', s.p, p, 'model'), '×', '(', '1', '−', term('parametr p', s.p, p, 'model'), ')', ')'],
          note: `Najwyżej: przy p = ${fmtNum(PEAK)} odchylenie wynosi ${fmtNum(theorySd(PEAK))}.`,
        },
      ];
    },
    controls: ['p'],
    apply: (s, env) => ({ ...s, phase: 'najwiekszy', p: sliderP(env) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    what: (s) => {
      const st = statsOf(s);
      const [m, q] = pair(st.mean);
      return `Wracamy do pytania. ${m} to odsetek awarii: ${fmtInt(st.ones)} z ${fmtInt(st.n)} sesji. ${fmtFixed(st.sd, 2)} to pierwiastek z (${m} × ${q}) = ${fmtFixed(st.sd, 3)}, w zaokrągleniu ${fmtFixed(st.sd, 2)}. Obie liczby niosą tę samą informację.`;
    },
    why: (s) => {
      const st = statsOf(s);
      return `Odchylenie ${fmtFixed(st.sd, 2)} jest wymuszone przez średnią ${fmtShare(st.mean)}: przy tym odsetku żadna kolumna 0/1 nie może mieć innego rozrzutu. Nie świadczy więc ani o „niestabilnych”, ani o stabilnych danych. Żeby ocenić stabilność, porównuje się odsetki — między dniami, buildami, klasami sprzętu. W następnym kroku zobaczymy, gdzie w telemetrii są takie kolumny.`;
    },
    formulas: (s) => {
      const st = statsOf(s);
      return [meanFormula(st, 'AVG(awaria)'), { ...sdFormula(st), result: term('STDDEV_POP(awaria)', st.sd, fmtFixed(st.sd, 3)), note: `W pytaniu zaokrąglone do ${fmtFixed(st.sd, 2)}.` }];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', p: P0 }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie i jak rozpoznać',
    what: () =>
      `Kolumny tak/nie są w telemetrii wszędzie: awaria w sesji, przycięcie przy wejściu do Tunelu, powrót następnego dnia, ukończenie zadania, „klatka dłuższa niż ${fmtInt(FRAME_LIMIT_MS)} ms”. Ostatnia powstaje z liczby: próg zamienia każdy czas klatki na tak albo nie. Jak rozpoznać taką kolumnę w danych: ma tylko dwie wartości.`,
    why: (s) => {
      const st = statsOf(s);
      return `[[dopasowanie rozkładu|Dopasowanie rozkładu]] (distribution fitting) to dobranie parametru tak, żeby rozkład teoretyczny pasował do danych. Tu wystarcza jedno działanie: p = odsetek jedynek = ${fmtInt(st.ones)} / ${fmtInt(st.n)} = ${fmtShare(st.mean)}. Od teraz każda kolumna tak/nie ma gotowe wzory: średnia = p, wariancja = p × (1 − p), odchylenie = pierwiastek z wariancji.`;
    },
    formulas: (s) => [{ ...meanFormula(statsOf(s), 'p dopasowane do danych'), note: 'Obrys z tym p to rozkład teoretyczny najlepiej pasujący do kolumny.' }],
    apply: (s) => ({ ...s, phase: 'gdzie', p: P0 }),
  },
  {
    id: 'pokrewne',
    title: 'Pokrewne',
    what: (s) =>
      `Rozkład zero-jedynkowy to cegiełka kilku innych. Suma wielu kolumn tak/nie, na przykład liczba awarii w ${fmtInt(s.u.length)} sesjach, ma rozkład dwumianowy — lekcja 3.2. Liczba sesji do pierwszej awarii — rozkład geometryczny, lekcja 3.3. Więcej kategorii niż dwie (strefa startowa) — rozkład kategoryczny, lekcja 3.7. Niepewność co do samego p — rozkład beta, lekcja 3.15.`,
    why: (s) => {
      const st = statsOf(s);
      const se = Math.sqrt((st.mean * (1 - st.mean)) / st.n);
      const [m, q] = pair(st.mean);
      return `Odchylenie kolumny mówi, jak bardzo różnią się wiersze. Inne pytanie: o ile skoczyłby sam odsetek, gdyby wylosować ${sesji(st.n)} jeszcze raz. Odpowiada na nie typowy rozrzut częstości z lekcji 2.1: pierwiastek z (${m} × ${q} / ${fmtInt(st.n)}) ≈ ${fmtFixed(se, 3)}. Ten wzór wróci w lekcjach 3.2 i 6.2. W piaskownicy akcja „losuj ponownie ${fmtInt(SB_REPEATS)} razy” pokaże to na histogramie średnich: prawie wszystkie średnie leżą bliżej p niż dwa takie rozrzuty (2 × ${fmtFixed(se, 3)} ≈ ${fmtFixed(2 * Number(se.toFixed(3)), 2)}).`;
    },
    formulas: (s) => {
      const st = statsOf(s);
      const [m] = pair(st.mean);
      const se = Math.sqrt((st.mean * (1 - st.mean)) / st.n);
      return [
        {
          result: term('typowy rozrzut częstości', se, fmtFixed(se, 3)),
          expr: ['pierwiastek z (', term('odsetek', st.mean, m, 'srednia'), '×', '(', '1', '−', term('odsetek', st.mean, m, 'srednia'), ')', '/', term('liczba sesji', st.n, fmtInt(st.n), 'wiersze'), ')'],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'pokrewne', p: P0 }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.1: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno domyślne (kryteria wyboru: model.ts). */
export const DEFAULT_SEED_3_1 = DEFAULT_SEED;

const lesson: Lesson<State> = {
  id: '3.1',
  title: 'Co mówi średnia z kolumny tak/nie?',
  part: 3,
  level: 'rdzeń',
  requires: ['2.1'],
  defaultSeed: DEFAULT_SEED_3_1,
  question: (s) => {
    const st = statsOf(s, P0);
    return `W tabeli sesji Areny jest kolumna \`awaria\`: 1, gdy sesja skończyła się awarią, 0, gdy nie. Zapytanie \`AVG(awaria)\` dla ${sesji(st.n)} na sprzęcie średnim zwraca **${fmtShare(st.mean)}**, a \`STDDEV_POP(awaria)\` — **${fmtFixed(st.sd, 2)}**. Co znaczą te dwie liczby? Czy rozrzut ${fmtFixed(st.sd, 2)} przy średniej ${fmtShare(st.mean)} świadczy o „niestabilnych” danych?`;
  },
  params: [
    {
      id: 'p',
      label: 'Szansa awarii p',
      help: 'Długość pomarańczowej części paska maszyny. Te same liczby z generatora, inny próg.',
      kind: 'slider',
      default: P0,
      min: P_SLIDER.min,
      max: P_SLIDER.max,
      step: P_SLIDER.step,
      format: (v) => fmtNum(v),
    },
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
