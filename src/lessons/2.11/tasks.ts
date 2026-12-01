/**
 * Lekcja 2.11 — zadania: zaznacz pole „od 10 do 20 ms” (manipulacja, główne), klatki w wąskim okienku
 * z gęstości (liczbowe), szansa dokładnie 16,667 ms (wybór), znajdź błąd w raporcie, predykcja „ile klatek
 * zostanie w zwężonym koszyku”.
 */
import { fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Readout, SceneSpec, Task } from '../../engine/types';
import {
  AXIS,
  FPS60,
  HALF_WINDOWS,
  MEDIAN_MS,
  MS_PER_S,
  N_FRAMES,
  NEXT_EVENT,
  EVENT,
  POINT,
  STREAM_TASKS,
  T2_AT,
  T2_WIDTH,
  T5_HIT,
  T5_NARROW,
  T5_NEAR,
  T5_WIDE,
  TASK_RANGE,
  TASK_TOL,
  area,
  centeredBins,
  countIn,
  drawFrames,
  height,
  roundTo,
} from './model';
import { CAM_TASK, TASK, areaItems, bandLabel, barItems, curveSeries, f3, f4, klatek, ms, plotScene, rangeMs, vline, yFmt, yTitle } from './scene';

const DENS_TOP = 0.11;
const cdf4 = (x: number): number => roundTo(area(0, x), 4);

// ───────────────────────────── 1. manipulacja: zaznacz 10–20 ms ─────────────────────────────

interface RangeState {
  a: number;
  b: number;
}

const num = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};
const lo = (s: RangeState): number => Math.min(s.a, s.b);
const hi = (s: RangeState): number => Math.max(s.a, s.b);
const near = (x: number, target: number): boolean => Math.abs(x - target) <= TASK_TOL + 1e-9;

const T1_DEFAULT = { a: 25, b: 35 };

const rangeDemo: Demo<RangeState> = {
  params: [
    { id: 'a', label: 'Lewy brzeg', kind: 'slider', default: T1_DEFAULT.a, min: AXIS[0], max: AXIS[1], step: 0.25, format: (v) => ms(v, 2) },
    { id: 'b', label: 'Prawy brzeg', kind: 'slider', default: T1_DEFAULT.b, min: AXIS[0], max: AXIS[1], step: 0.25, format: (v) => ms(v, 2) },
  ],
  init: (env) => ({ a: num(env, 'a', T1_DEFAULT.a), b: num(env, 'b', T1_DEFAULT.b) }),
  view(s): SceneSpec {
    return plotScene({
      camera: CAM_TASK,
      f: TASK,
      dom: AXIS,
      axisY: { top: DENS_TOP, title: yTitle('gestosc'), fmt: yFmt('gestosc') },
      area: areaItems(TASK, AXIS, DENS_TOP, lo(s), hi(s), 'orangeSoft', 'p'),
      curve: [curveSeries(TASK, AXIS, DENS_TOP)],
      marks: [vline('a', TASK, AXIS, lo(s), 'orange'), vline('b', TASK, AXIS, hi(s), 'orange')],
      labels: [
        bandLabel(TASK, 'zaznaczenie', 'left', 1, `zaznaczono ${rangeMs(lo(s), hi(s), 2)}`, { color: 'orange' }),
        bandLabel(TASK, 'pole', 'right', 2, `pole: ${f4(area(lo(s), hi(s)))}`, { tags: ['pole'] }),
      ],
      caption: 'Krzywa gęstości czasów klatki. Zacieniowane pole leży nad zaznaczonym kawałkiem osi czasu.',
    });
  },
  readouts: (s): Readout[] => [{ label: 'pole nad zaznaczeniem', text: f4(area(lo(s), hi(s))), value: roundTo(area(lo(s), hi(s)), 4), tag: 'pole', strong: true }],
};

const [R0, R1] = TASK_RANGE;
const T1_AREA = cdf4(R1) - cdf4(R0);

const manipulation: ManipulationTask = {
  kind: 'manipulacja',
  id: '2.11-z1-zaznacz',
  title: `Klatki od ${fmtInt(R0)} do ${fmtInt(R1)} ms`,
  prompt: `Zaznacz suwakami obszar, który odpowiada klatkom trwającym **od ${fmtInt(R0)} do ${ms(R1)}**. Szansę takiej klatki odczytasz z pola, które się zacieniuje.`,
  demo: rangeDemo,
  check(state) {
    const s = state as RangeState;
    const base = `zaznaczono [${fmtNum(lo(s), 2)}; ${fmtNum(hi(s), 2)}] ms, pole ${f4(area(lo(s), hi(s)))}.`;
    const okA = near(lo(s), R0);
    const okB = near(hi(s), R1);
    if (okA && okB) return { ok: true, status: `${base} To klatki od ${fmtInt(R0)} do ${ms(R1)}.` };
    if (hi(s) - lo(s) < 1e-9) return { ok: false, status: `${base} To pojedynczy punkt, a punkt ma pole zero. Szansa to pole nad kawałkiem osi czasu, nie wysokość krzywej.` };
    const side = (x: number, target: number, name: string): string => (near(x, target) ? '' : ` ${name} brzeg leży ${x < target ? 'za bardzo w lewo' : 'za bardzo w prawo'}.`);
    return { ok: false, status: `${base}${side(lo(s), R0, 'Lewy')}${side(hi(s), R1, 'Prawy')} Szansa to pole nad osią czasu, nie wysokość — przesuwaj brzegi po osi poziomej.` };
  },
  hints: [
    'Szukasz pola pod krzywą nad fragmentem osi poziomej (czasu), a nie punktu na osi pionowej.',
    `Lewy brzeg postaw w ${ms(R0)}, prawy w ${ms(R1)}.`,
    `Pole od ${fmtInt(R0)} do ${ms(R1)} = pole na lewo od ${ms(R1)} − pole na lewo od ${ms(R0)} = ${f4(cdf4(R1))} − ${f4(cdf4(R0))} = ${f4(T1_AREA)}. Ustaw lewy brzeg w ${ms(R0)}, prawy w ${ms(R1)} i porównaj z podpisem pola.`,
  ],
  explanation: `Pole wynosi ok. ${f3(T1_AREA)} — prawie połowa klatek. Powód: ${ms(MEDIAN_MS)} to mediana, więc na lewo od niej leży połowa klatek, a poniżej ${ms(R0)} tylko ${fmtPct(cdf4(R0), 1)}. Szansę przedziału zawsze czytamy z pola nad osią czasu.`,
  samples: { correct: { a: R0, b: R1 }, wrong: { a: EVENT[0], b: EVENT[1] } },
};

// ───────────────────────────── 2. liczbowe: klatki w okienku 29,5–30,5 ms ─────────────────────────────

const H30 = roundTo(height(T2_AT), 4);
const T2_P = H30 * T2_WIDTH;
const T2_ANSWER = T2_P * N_FRAMES;

const numeric: NumericTask = {
  kind: 'liczbowe',
  id: '2.11-z2-okienko',
  title: 'Klatki w wąskim okienku',
  prompt: `Gęstość czasów klatki przy ${ms(T2_AT)} wynosi ${f4(H30)} na ms. **Ile mniej więcej klatek z ${fmtInt(N_FRAMES)} trwa od ${fmtNum(T2_AT - T2_WIDTH / 2, 2)} do ${ms(T2_AT + T2_WIDTH / 2)}?**`,
  answer: T2_ANSWER,
  tolerance: 5,
  unit: 'klatek',
  answerText: `ok. ${klatek(T2_ANSWER)}`,
  mistakes: [
    // szansa przed zerem: silnik bierze pierwszą pasującą pomyłkę, a szansa leży tuż przy zerze
    { value: T2_P, tolerance: 0.0005, message: 'To szansa, że jedna klatka wpadnie do okienka. Pytanie jest o liczbę klatek z całej puli.' },
    { value: 0, tolerance: 0.001, message: `Zero to szansa jednego punktu, np. dokładnie ${ms(T2_AT)}. Pytanie jest o przedział o szerokości ${ms(T2_WIDTH)}, a przedział ma pole.` },
    { value: T2_P * 100, tolerance: 0.05, message: 'To szansa zapisana w procentach. Pytanie jest o liczbę klatek, nie o odsetek.' },
    { value: H30 * (T2_WIDTH / 10) * N_FRAMES, tolerance: 0.5, message: `Tak wychodzi dla okienka szerokości ${ms(T2_WIDTH / 10)}. Sprawdź szerokość: od ${fmtNum(T2_AT - T2_WIDTH / 2, 2)} do ${ms(T2_AT + T2_WIDTH / 2)}.` },
  ],
  solution: [
    'Szansa wąskiego przedziału ≈ wysokość krzywej × szerokość przedziału.',
    `Szerokość: ${fmtNum(T2_AT + T2_WIDTH / 2, 2)} − ${fmtNum(T2_AT - T2_WIDTH / 2, 2)} = ${fmtNum(T2_WIDTH)} ms.`,
    `Szansa: ${f4(H30)} × ${fmtNum(T2_WIDTH)} = ${f4(T2_P)}.`,
    `Liczba klatek: ${f4(T2_P)} × ${fmtInt(N_FRAMES)} = ${fmtInt(T2_ANSWER)}.`,
  ],
  hints: [
    'Szansa wąskiego przedziału ≈ wysokość krzywej × szerokość przedziału. Z szansy liczbę klatek dostaniesz mnożąc przez liczbę wszystkich.',
    `Szerokość okienka to ${ms(T2_WIDTH)}, więc szansa ≈ ${f4(H30)} × ${fmtNum(T2_WIDTH)} = ${f4(T2_P)}.`,
    `Szansa ${f4(T2_P)} na jedną klatkę; klatek jest ${fmtInt(N_FRAMES)}: ${f4(T2_P)} × ${fmtInt(N_FRAMES)} = ${fmtInt(T2_ANSWER)}.`,
  ],
  explanation: `Okienko jest wąskie, a krzywa nad nim prawie płaska, więc pole ≈ wysokość × szerokość. Dokładne pole pod krzywą od ${fmtNum(T2_AT - T2_WIDTH / 2, 2)} do ${ms(T2_AT + T2_WIDTH / 2)} wynosi ${f4(area(T2_AT - T2_WIDTH / 2, T2_AT + T2_WIDTH / 2))}, czyli ok. ${klatek(area(T2_AT - T2_WIDTH / 2, T2_AT + T2_WIDTH / 2) * N_FRAMES)} — przybliżenie prawie nic nie traci.`,
  samples: { correct: fmtInt(T2_ANSWER), wrong: fmtNum(T2_P, 4) },
};

// ───────────────────────────── 3. wybór: dokładnie 16,667 ms ─────────────────────────────

const AT60 = MS_PER_S / FPS60;
const AT60_TEXT = ms(AT60, 3);
const BAND60: [number, number] = [Math.floor(AT60 * 10) / 10, Math.ceil(AT60 * 10) / 10];

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '2.11-z3-punkt',
  title: `Dokładnie ${fmtInt(FPS60)} klatek na sekundę`,
  prompt: `Jaka jest szansa, że czas losowej klatki wyniesie **dokładnie** ${AT60_TEXT} (czyli ${fmtInt(FPS60)} klatek na sekundę)?`,
  options: [
    { id: 'a', text: `Zero — trzeba pytać o przedział, np. ${rangeMs(BAND60[0], BAND60[1])}.`, correct: true, why: `Pojedynczy punkt ma szerokość zero, więc pole nad nim jest zero. Sensowne pytanie dotyczy przedziału: ${rangeMs(BAND60[0], BAND60[1])} ma szansę ok. ${f4(area(BAND60[0], BAND60[1]))}.` },
    { id: 'b', text: `Tyle, ile wynosi wysokość krzywej przy ${AT60_TEXT}.`, correct: false, why: 'Kusi, bo krzywa ma w tym miejscu konkretną wartość. Ale wysokość krzywej to gęstość — szansa na jednostkę osi — i zmienia się, gdy zmienisz jednostkę z ms na s. Szansa nie może od tego zależeć.' },
    { id: 'c', text: `1/${fmtInt(FPS60)}, bo tyle sekundy trwa taka klatka.`, correct: false, why: `Kusi, bo ${AT60_TEXT} to rzeczywiście 1/${fmtInt(FPS60)} sekundy. Ale to długość klatki, a nie szansa, że klatka będzie miała właśnie taką długość.` },
    { id: 'd', text: 'Zależy od szerokości koszyka w narzędziu.', correct: false, why: 'Kusi, bo wysokość słupka histogramu naprawdę zależy od koszyka. Ale to cecha wykresu; szansa w świecie nie zmienia się od tego, jak narysowano histogram.' },
  ],
  hints: [
    'Na wykresie gęstości szansa to pole. Jakie pole leży nad jednym punktem osi?',
    'Pole ≈ wysokość × szerokość. Jaka jest szerokość pojedynczego punktu?',
    `Szerokość punktu to 0, więc pole = wysokość × 0 = 0. Dla przedziału ${rangeMs(BAND60[0], BAND60[1])} szerokość to ${ms(BAND60[1] - BAND60[0], 1)}, a pole wynosi ok. ${f4(area(BAND60[0], BAND60[1]))}.`,
  ],
  explanation: `Czas klatki to zmienna ciągła: dokładnie ${AT60_TEXT} ma szansę zero. W praktyce pytamy o przedział, np. o klatki zapisane w logu jako „${fmtNum(AT60, 1)} ms”.`,
  samples: { correct: ['a'], wrong: ['b'] },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const H20 = roundTo(height(POINT), 4);

const findError: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '2.11-z4-raport',
  title: 'Raport z krzywej gęstości',
  context: `Krzywa gęstości czasów klatki z lekcji (Arena, średni sprzęt): przy ${ms(POINT)} ma wysokość ${f4(H20)} na ms, przy ${ms(T2_AT)} — ${f4(H30)} na ms. Kolega opisał ją w raporcie.`,
  prompt: 'Które fragmenty raportu są błędne? Zaznacz wszystkie.',
  segments: [
    { id: 's1', text: `Krzywa przy ${ms(POINT)} ma wysokość ${fmtNum(H20, 2)}, czyli ${fmtPct(H20)} klatek trwa ${ms(POINT)}.`, isError: true, why: `Wysokość to gęstość: część klatek na 1 ms szerokości. Klatek trwających dokładnie ${ms(POINT)} jest zero; ok. ${fmtPct(H20)} trwa od ${fmtNum(POINT - HALF_WINDOWS[0], 1)} do ${ms(POINT + HALF_WINDOWS[0], 1)}.` },
    { id: 's2', text: `W wąskich, równych okienkach wokół ${ms(POINT)} i wokół ${ms(T2_AT)} klatek jest w stosunku ${f4(H20)} do ${f4(H30)}, czyli ok. ${krotnie(H20 / H30)} więcej przy ${ms(POINT)}.`, isError: false, why: 'Dobrze: pole wąskiego okienka ≈ wysokość × szerokość, więc przy równych szerokościach stosunek pól to stosunek wysokości.' },
    { id: 's3', text: `Klatek od ${fmtInt(EVENT[0])} do ${ms(EVENT[1])} jest tyle samo co od ${fmtInt(NEXT_EVENT[0])} do ${ms(NEXT_EVENT[1])}, bo przedziały mają po ${ms(EVENT[1] - EVENT[0])}.`, isError: true, why: `Szansa to pole, a krzywa nie jest symetryczna: pola wynoszą ${f3(area(EVENT[0], EVENT[1]))} i ${f3(area(NEXT_EVENT[0], NEXT_EVENT[1]))}.` },
  ],
  correctReasoning: `Wysokość krzywej to szansa na 1 ms, a szansę przedziału daje pole. Dla wąskich okienek pole ≈ wysokość × szerokość, więc równe okienka można porównywać wysokościami (stąd ok. ${krotnie(H20 / H30)} więcej przy ${ms(POINT)}). Dla szerokich przedziałów trzeba liczyć pole: ${f3(area(EVENT[0], EVENT[1]))} kontra ${f3(area(NEXT_EVENT[0], NEXT_EVENT[1]))}.`,
  hints: [
    'Przy każdym zdaniu zapytaj: czy wniosek bierze wysokość krzywej za szansę albo pomija kształt krzywej?',
    'Jedno zdanie myli gęstość z szansą, jedno zakłada symetrię krzywej. Zdanie o wąskich okienkach korzysta z reguły „pole ≈ wysokość × szerokość”.',
    `s1: wysokość to gęstość, a punkt ma szansę zero — błąd. s2: przy równych wąskich okienkach ${f4(H20)} / ${f4(H30)} = ${fmtNum(H20 / H30, 1)} — dobrze. s3: pola ${f3(area(EVENT[0], EVENT[1]))} i ${f3(area(NEXT_EVENT[0], NEXT_EVENT[1]))} są różne — błąd.`,
  ],
  explanation: 'Dwa błędy to dwie pułapki lekcji: wysokość wzięta za szansę i równe szerokości wzięte za równe szanse. Zdanie o wąskich okienkach jest dobre, bo dla wąskich przedziałów pole naprawdę jest proporcjonalne do wysokości.',
  samples: { correct: ['s1', 's3'], wrong: ['s2'] },
};

// ───────────────────────────── 5. predykcja: zwężony koszyk ─────────────────────────────

interface NarrowState {
  frames: Float64Array;
}

const T5_TOP = 0.42 * N_FRAMES;
const wideRange: [number, number] = [POINT - T5_WIDE / 2, POINT + T5_WIDE / 2];
const narrowRange: [number, number] = [POINT - T5_NARROW / 2, POINT + T5_NARROW / 2];
const T5_TRUTH = Math.round(area(narrowRange[0], narrowRange[1]) * N_FRAMES);
const kWide = (s: NarrowState): number => countIn(s.frames, wideRange[0], wideRange[1]);
const kNarrow = (s: NarrowState): number => countIn(s.frames, narrowRange[0], narrowRange[1]);

const narrowDemo: Demo<NarrowState> = {
  params: [],
  init: (env) => ({ frames: drawFrames(env, STREAM_TASKS) }),
  view(s): SceneSpec {
    const b = centeredBins(s.frames, T5_WIDE);
    const nb = { edges: [narrowRange[0], narrowRange[1]], counts: [kNarrow(s)], n: s.frames.length };
    const bars = barItems(b, TASK, AXIS, T5_TOP, (k) => b.counts[k], { color: () => 'blue' }, 'b');
    const narrow = barItems(nb, TASK, AXIS, T5_TOP, () => nb.counts[0], { color: () => 'orange', tags: () => ['waski'] }, 'w', 1).map((it) => ({ ...it, pos: [it.pos[0], it.pos[1], 0.2] as [number, number, number] }));
    return plotScene({
      camera: CAM_TASK,
      f: TASK,
      dom: AXIS,
      axisY: { top: T5_TOP, title: yTitle('liczebnosc'), fmt: yFmt('liczebnosc') },
      bars: [...bars, ...narrow],
      labels: [
        bandLabel(TASK, 'szeroki', 'left', 1, `koszyk ${rangeMs(wideRange[0], wideRange[1])}: ${klatek(kWide(s))}`, { color: 'blue' }),
        bandLabel(TASK, 'waski', 'right', 2, `koszyk ${rangeMs(narrowRange[0], narrowRange[1])}: ${klatek(kNarrow(s))}`, { color: 'orange', tags: ['waski'] }),
      ],
      caption: `${klatek(s.frames.length)} w koszykach po ${ms(T5_WIDE)}. Pomarańczowy słupek z przodu: zwężony koszyk ${rangeMs(narrowRange[0], narrowRange[1])}.`,
    });
  },
  formulas(s): LiveFormula[] {
    const kw = kWide(s);
    const kn = kNarrow(s);
    return [
      {
        result: { label: 'ile razy mniej klatek w wąskim koszyku', value: kw / kn, text: fmtNum(kw / kn, 1), tag: 'waski' },
        expr: [{ label: 'klatki w szerokim koszyku', value: kw, text: fmtInt(kw) }, '/', { label: 'klatki w wąskim koszyku', value: kn, text: fmtInt(kn), tag: 'waski' }],
        note: `Koszyk jest ${krotnie(T5_WIDE / T5_NARROW)} węższy. Rachunek bez losowania: ${f4(area(narrowRange[0], narrowRange[1]))} × ${fmtInt(N_FRAMES)} ≈ ${fmtInt(T5_TRUTH)} klatek.`,
      },
    ];
  },
};

const predict: PredictTask = {
  kind: 'predykcja',
  id: '2.11-z5-zwezony',
  title: 'Ile klatek zostanie w słupku',
  prompt: `Histogram ${klatek(N_FRAMES)} z Areny. Koszyk przy ${ms(POINT)} zwężamy z ${rangeMs(wideRange[0], wideRange[1])} do ${rangeMs(narrowRange[0], narrowRange[1])}. **Ile klatek zostanie w słupku?**`,
  input: { type: 'number', min: 0, max: 4000, step: 1, unit: 'klatek', format: (v) => klatek(v) },
  demo: narrowDemo,
  hints: [
    'Liczba klatek w koszyku to pole pod krzywą nad koszykiem razy liczba wszystkich klatek. Jak zmienia się pole, gdy koszyk robi się węższy?',
    `Koszyk jest ${krotnie(T5_WIDE / T5_NARROW)} węższy, a krzywa w okolicy ${ms(POINT)} jest prawie płaska.`,
    `Szeroki koszyk ma pole ok. ${f3(area(wideRange[0], wideRange[1]))}, czyli ok. ${klatek(area(wideRange[0], wideRange[1]) * N_FRAMES)}. Wąski ma pole ≈ wysokość × szerokość = ${f4(roundTo(height(POINT), 4))} × ${fmtNum(T5_NARROW)} = ${f4(roundTo(height(POINT), 4) * T5_NARROW)}, czyli ok. ${klatek(roundTo(height(POINT), 4) * T5_NARROW * N_FRAMES)} (dokładnie z krzywej: ok. ${fmtInt(T5_TRUTH)}).`,
  ],
  explanation: `Koszyk ${krotnie(T5_WIDE / T5_NARROW)} węższy łapie prawie tyle samo razy mniej klatek, bo w środku krzywa jest prawie płaska. Dlatego słupki w liczbach (i w częściach) zależą od szerokości koszyka, a gęstość — nie.`,
  reveal(answer, state) {
    const s = state as NarrowState;
    const kn = kNarrow(s);
    const kw = kWide(s);
    const a = Number(answer);
    const miss = Math.abs(a - kn);
    const verdict = miss <= T5_HIT ? 'trafione' : miss <= T5_NEAR ? 'blisko' : 'daleko';
    const ratio = `Koszyk ${krotnie(T5_WIDE / T5_NARROW)} węższy złapał ${krotnie(kw / kn)} mniej klatek: prawie proporcjonalnie, bo w środku krzywa jest prawie płaska. Rachunek bez losowania daje ok. ${fmtInt(T5_TRUTH)}.`;
    const comment =
      verdict === 'trafione'
        ? `Dobrze. ${ratio}`
        : a > kn
          ? `Za dużo. ${ratio} Wąski koszyk zbiera tylko klatki z węższego kawałka osi.`
          : `Za mało. ${ratio} Klatek ubywa mniej więcej tyle razy, ile razy zwęża się koszyk — nie więcej.`;
    return { truthText: `${klatek(kn)} (szeroki koszyk: ${fmtInt(kw)})`, verdict, comment };
  },
  samples: { correct: T5_TRUTH, wrong: Math.round(area(wideRange[0], wideRange[1]) * N_FRAMES) },
};

export const tasks: Task[] = [manipulation, numeric, choice, findError, predict];
