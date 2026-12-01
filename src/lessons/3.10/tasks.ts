/**
 * Lekcja 3.10 — zadania: liczbowe (teleporty w ciągu 6 s), predykcja na scenie (przerwy krótsze niż średnia),
 * manipulacja (dopasuj średnią do 800 przerw w Warsztacie), dobierz metodę, znajdź błąd.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CameraSpec, Demo, FindErrorTask, LabelItem, ManipulationTask, MethodTask, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import {
  DAY_GAPS,
  DEFAULT_SEED,
  LN2_SHOWN,
  MEAN0,
  MEDIAN0,
  SEC,
  STREAM_Z2,
  STREAM_Z3,
  Z1,
  Z1_ANSWER,
  Z1_HALF,
  Z1_LONGER,
  Z2,
  Z2_TRUTH,
  Z3,
  Z5,
  Z5_OVER_MEAN,
  Z5_SILENCE,
  binCounts,
  drawUniforms,
  gapsOf,
  pdfExp,
  round,
  sfExp,
  summary,
  z3Fits,
} from './model';
import { type Box, histActors, histTop, label, p3 } from './scene';

/** Sceny zadań (obszar ok. 624 × 470 px). */
const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 21.2 };
const BOX: Box = { x0: -8.2, x1: 9.6, y0: -5.6, h: 8.6 };
const LEFT = -10;
const TITLE_Y = 7.2;
const LEGEND_Y = 6.5;

function frame(h: ReturnType<typeof histActors>, title: string, legend: string, caption: string): SceneSpec {
  const labels: LabelItem[] = [
    ...h.labels,
    label('tytul', [LEFT, TITLE_Y, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: CAM, actors: [...h.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption };
}

const M = fmtInt(MEAN0);
const L693 = fmtFixed(LN2_SHOWN, 3);

// ───────────────────────────── 1. teleporty w ciągu 6 s ─────────────────────────────

const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.10-z1',
  title: `Teleport w ciągu ${fmtInt(Z1.t)} s`,
  prompt: `Teleporty w Holu zdarzają się średnio co ${fmtInt(Z1.mean)} s, niezależnie od siebie, ze stałym tempem.\n\n**Jaka jest szansa, że następny teleport nastąpi w ciągu ${fmtInt(Z1.t)} s?** Podaj ułamek z trzema miejscami po przecinku.`,
  answer: Z1_ANSWER,
  tolerance: 0.005,
  answerText: `${p3(Z1_ANSWER)} (ok. ${fmtPct(Z1_ANSWER)})`,
  mistakes: [
    { value: Z1_HALF, tolerance: 0.005, message: `To proporcja „${fmtInt(Z1.t)} to połowa z ${fmtInt(Z1.mean)}”. Czekanie nie rośnie liniowo: krótkie przerwy są częstsze niż długie, więc trzeba użyć wzoru wykładniczego.` },
    { value: Z1_LONGER, tolerance: 0.005, message: 'To szansa, że będziemy czekać DŁUŻEJ — czyli że w tym czasie teleportu nie będzie. Pytanie dotyczy przeciwnego zdarzenia.' },
  ],
  hints: [
    'Zacznij od szansy, że czekanie potrwa dłużej niż podany czas. Z niej łatwo przejść do szansy „w ciągu”.',
    `szansa czekania dłużej niż t = e^(−t / średnia). „W ciągu ${fmtInt(Z1.t)} s” to zdarzenie przeciwne do „dłużej niż ${fmtInt(Z1.t)} s”.`,
    `szansa dłużej niż ${fmtInt(Z1.t)} s = e^(−${fmtInt(Z1.t)} / ${fmtInt(Z1.mean)}) = e^(−${fmtNum(Z1_HALF, 1)}) = ${p3(Z1_LONGER)}. Szansa w ciągu ${fmtInt(Z1.t)} s = 1 − ${p3(Z1_LONGER)} = ${p3(Z1_ANSWER)}.`,
  ],
  solution: [
    `szansa czekania dłużej niż ${fmtInt(Z1.t)} s = e^(−${fmtInt(Z1.t)} / ${fmtInt(Z1.mean)}) = e^(−${fmtNum(Z1_HALF, 1)}) = ${p3(Z1_LONGER)}`,
    `szansa teleportu w ciągu ${fmtInt(Z1.t)} s = 1 − ${p3(Z1_LONGER)} = ${p3(Z1_ANSWER)}`,
  ],
  explanation: `1 − e^(−${fmtInt(Z1.t)} / ${fmtInt(Z1.mean)}) = ${p3(Z1_ANSWER)}. To więcej niż proporcja „połowa czasu”: w rozkładzie wykładniczym najwięcej przerw jest krótkich, więc w pierwszej połowie średniej kończy się aż ok. ${fmtPct(Z1_ANSWER)} przerw.`,
  samples: { correct: p3(Z1_ANSWER), wrong: fmtNum(Z1_HALF, 1) },
};

// ───────────────────────────── 2. awarie: krótsze niż średnia ─────────────────────────────

interface Z2State {
  g: Float64Array;
}

function z2View(s: Z2State): SceneSpec {
  const counts = binCounts(s.g, Z2.bw, Z2.nb);
  const model = { n: s.g.length, pdf: (x: number) => pdfExp(x, Z2.mean) };
  const h = histActors(BOX, {
    bw: Z2.bw,
    nb: Z2.nb,
    counts,
    model,
    markers: [{ key: 'srednia', value: Z2.mean, text: `średnia ${fmtInt(Z2.mean)} h`, row: 0 }],
    top: histTop(counts, model, Z2.bw),
    xTitle: 'przerwa między awariami (h)',
    yTitle: 'liczba przerw',
  });
  return frame(h, `${fmtInt(s.g.length)} przerw między awariami serwera`, 'słupki: przerwy z symulacji · linia: rozkład wykładniczy · kreska: średnia', 'Ile słupków stoi na lewo od kreski średniej?');
}

const z2Demo: Demo<Z2State> = {
  params: [],
  init: (env) => ({ g: gapsOf(drawUniforms(env, Z2.n, STREAM_Z2), Z2.mean) }),
  view: z2View,
};

/** Odsetek przerw krótszych niż średnia w danych (%). */
export function z2DataPct(g: ArrayLike<number>): number {
  let c = 0;
  for (let i = 0; i < g.length; i++) if (g[i] < Z2.mean) c++;
  return (100 * c) / g.length;
}

export function z2Verdict(guess: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess >= Z2.lo && guess <= Z2.hi) return 'trafione';
  if (Math.abs(guess - 50) <= 3) return 'daleko'; // „połowa” — nazwana pomyłka, nigdy „blisko”
  return guess >= Z2.lo - 5 && guess <= Z2.hi + 7 ? 'blisko' : 'daleko';
}

const z2: PredictTask = {
  kind: 'predykcja',
  id: '3.10-z2',
  title: 'Krótsze niż średnia',
  prompt: `Awaria serwera zdarza się średnio raz na ${fmtInt(Z2.mean)} godzin, niezależnie od poprzednich. Scena pokazuje ${fmtInt(Z2.n)} przerw między awariami.\n\n**Jaki odsetek przerw jest krótszy niż średnia?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  demo: z2Demo,
  hints: [
    'Czy średnia dzieli przerwy na dwie równe części? Przypomnij sobie, gdzie stała mediana względem średniej.',
    'szansa przerwy krótszej niż t = 1 − e^(−t / średnia). Tu t to sama średnia.',
    `1 − e^(−${fmtInt(Z2.mean)} / ${fmtInt(Z2.mean)}) = 1 − e^(−1) = 1 − ${p3(Math.exp(-1))} = ${p3(1 - Math.exp(-1))}, czyli ok. ${fmtPct(Z2_TRUTH / 100)}.`,
  ],
  explanation: `Krótszych niż średnia jest 1 − e^(−1) ≈ ${fmtPct(Z2_TRUTH / 100)} przerw — przy każdym tempie, bo t / średnia = 1. Średnią podnosi rzadki ogon długich przerw, więc większość przerw jest od niej krótsza; połowę odcina mediana (${L693} średniej).`,
  reveal(answer, state) {
    const g = Number(answer);
    const data = z2DataPct((state as Z2State).g);
    const verdict = z2Verdict(g);
    const truthText = `ze wzoru ${fmtFixed(Z2_TRUTH, 1)}%; w tej symulacji ${fmtFixed(data, 1)}%`;
    const tail = ` W tej symulacji ${fmtFixed(data, 1)}% — z ${fmtInt(Z2.n)} przerw wynik odchyla się od wzoru o kilka punktów procentowych w jedną albo drugą stronę.`;
    if (verdict === 'trafione') return { truthText, verdict, comment: `Trafione: 1 − e^(−1) = ${fmtFixed(Z2_TRUTH, 1)}%.${tail}` };
    if (Math.abs(g - 50) <= 3) return { truthText, verdict, comment: `„Średnia to środek” — tak jest w dzwonie, nie tutaj. Połowę przerw odcina mediana, ${L693} średniej; do średniej dochodzi już ${fmtFixed(Z2_TRUTH, 1)}% przerw.${tail}` };
    if (g < 50) return { truthText, verdict, comment: `Za mało. Najwięcej przerw jest krótkich, więc krótszych niż średnia jest więcej niż połowa: 1 − e^(−1) = ${fmtFixed(Z2_TRUTH, 1)}%.${tail}` };
    return { truthText, verdict, comment: `Kierunek dobry, ale ${g > Z2_TRUTH ? 'za dużo' : 'za mało'}: 1 − e^(−1) = ${fmtFixed(Z2_TRUTH, 1)}%.${tail}` };
  },
  samples: { correct: Math.round(Z2_TRUTH), wrong: 50 },
};

// ───────────────────────────── 3. dopasuj średnią ─────────────────────────────

export interface Z3State {
  mean: number;
  g: Float64Array;
}

const z3Data = (env: Parameters<Demo<Z3State>['init']>[0]): Float64Array => gapsOf(drawUniforms(env, Z3.n, STREAM_Z3), Z3.mean);
const clampMean = (v: unknown): number => {
  const x = typeof v === 'number' && Number.isFinite(v) ? v : Z3.start;
  return round(Math.min(Z3.slider.max, Math.max(Z3.slider.min, x)), 1);
};

function z3View(s: Z3State): SceneSpec {
  const counts = binCounts(s.g, Z3.bw, Z3.nb);
  const model = { n: s.g.length, pdf: (x: number) => pdfExp(x, s.mean) };
  const h = histActors(BOX, {
    bw: Z3.bw,
    nb: Z3.nb,
    counts,
    model,
    markers: [],
    top: histTop(counts, null, Z3.bw) * 1.5,
    xTitle: 'przerwa między interakcjami (s)',
    yTitle: 'liczba przerw',
  });
  return frame(h, `Warsztat: ${fmtInt(s.g.length)} przerw między interakcjami`, `słupki: dane · linia: rozkład wykładniczy ze średnią ${fmtFixed(s.mean, 1)} s`, 'Linia ma iść po wierzchołkach słupków: przy zerze i w ogonie.');
}

const z3Demo: Demo<Z3State> = {
  params: [{ id: 'srednia', label: 'Średnia przerwa (s)', kind: 'slider', default: Z3.start, min: Z3.slider.min, max: Z3.slider.max, step: Z3.slider.step, format: (v) => `${fmtFixed(v, 1)} s` }],
  init: (env) => ({ mean: clampMean(env.params.srednia), g: z3Data(env) }),
  view: z3View,
};

/** Średnia z danych zadania 3 przy ziarnie domyślnym — do próbek. */
const Z3_DEFAULT_MEAN = summary(z3Data(makeEnv(DEFAULT_SEED, {}))).mean;

export function z3Check(s: Z3State): { ok: boolean; status: string } {
  const d = summary(s.g).mean;
  if (z3Fits(s.mean, d)) return { ok: true, status: `Pasuje: linia idzie po słupkach. Średnia ${fmtFixed(s.mean, 1)} s.` };
  if (s.mean < d) return { ok: false, status: 'Linia startuje za wysoko przy zerze i za szybko opada — średnia jest za mała.' };
  return { ok: false, status: 'Linia startuje za nisko przy zerze, a w ogonie leży nad słupkami — średnia jest za duża.' };
}

const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.10-z3',
  title: 'Dopasuj krzywą do przerw w Warsztacie',
  prompt: `Histogram pokazuje ${fmtInt(Z3.n)} przerw między interakcjami w Warsztacie (koszyki co ${fmtInt(Z3.bw)} s). Średniej z danych nie podajemy.\n\n**Ustaw średnią przerwę tak, by krzywa wykładnicza pasowała do słupków** — najwyżej ${fmtNum(Z3.tol, 1)} s od średniej z danych.`,
  demo: z3Demo,
  hints: [
    'Patrz na początek krzywej: wysokość przy zerze to 1 / średnia (razy liczba przerw i szerokość koszyka). Wysoki start = mała średnia.',
    `W rozkładzie wykładniczym odchylenie ≈ średnia, a mediana ≈ ${L693} średniej. Znajdź koszyk, w którym słupki dochodzą do połowy przerw, i podziel jego położenie przez ${L693}.`,
    `Pierwszy koszyk (0–${fmtInt(Z3.bw)} s) ma ok. 1 − e^(−${fmtInt(Z3.bw)} / średnia) wszystkich przerw: przy średniej ${fmtInt(Z3.mean)} s to 1 − ${p3(Math.exp(-Z3.bw / Z3.mean))} = ${p3(1 - Math.exp(-Z3.bw / Z3.mean))}, czyli ok. ${fmtInt(Math.round(Z3.n * (1 - Math.exp(-Z3.bw / Z3.mean))))} z ${fmtInt(Z3.n)}. Ustaw ok. ${fmtInt(Z3.mean)} s i dopracuj według statusu.`,
  ],
  explanation: `Rozkład wykładniczy ma jeden parametr, więc dopasowanie to jedno działanie: średnia przerwa = średnia z danych. Dane powstały ze średniej ${fmtInt(Z3.mean)} s, ale średnia z ${fmtInt(Z3.n)} przerw jest trochę inna — krzywą dopasowujemy do danych, nie do prawdy, której nie znamy.`,
  check: (state) => z3Check(state as Z3State),
  samples: { correct: { srednia: round(Z3_DEFAULT_MEAN, 1) }, wrong: { srednia: Z3.start } },
};

// ───────────────────────────── 4. dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.10-z4',
  title: 'Wykładniczy czy nie',
  prompt: '**Do każdej wielkości z telemetrii dobierz rozkład** albo wskaż, że szansa zdarzenia zmienia się w czasie.',
  options: [
    { id: 'wyk', label: 'wykładniczy' },
    { id: 'geom', label: 'geometryczny' },
    { id: 'pois', label: 'Poissona' },
    { id: 'zmienna', label: 'nie: szansa zdarzenia zmienia się w czasie' },
  ],
  scenarios: [
    { id: 'przerwy', text: 'Czas między kolejnymi błędami stabilnego serwera.', correct: 'wyk', why: 'Czas do następnego zdarzenia przy stałym tempie i niezależnych zdarzeniach — rozkład wykładniczy.' },
    { id: 'liczba', text: 'Liczba błędów w każdej minucie.', correct: 'pois', why: 'Ten sam proces, ale pytamy o liczbę zdarzeń w oknie, nie o czas — rozkład Poissona (lekcja 3.5).' },
    { id: 'tunel', text: 'Liczba wejść do Tunelu do pierwszego przycięcia.', correct: 'geom', why: 'Liczymy osobne próby (wejścia) do pierwszego sukcesu — rozkład geometryczny (lekcja 3.3), dyskretny odpowiednik wykładniczego.' },
    { id: 'ladowanie', text: 'Czas ładowania sceny, które ma kilka etapów.', correct: 'zmienna', why: 'Etapy się zbierają: im dłużej trwa ładowanie, tym bliżej końca. Brak pamięci nie obowiązuje (lekcja 3.11).' },
    { id: 'odejscie', text: 'Czas do odejścia nowego użytkownika; najwięcej odchodzi w pierwszych minutach.', correct: 'zmienna', why: 'Szansa odejścia maleje z czasem: kto przetrwał pierwsze minuty, zostaje dłużej. To ryzyko zmienne w czasie (lekcja 3.14).' },
  ],
  hints: [
    'Przy każdym opisie zapytaj: mierzymy czas, liczbę zdarzeń w oknie, czy liczbę prób? I czy szansa zdarzenia jest stała?',
    'Czas przy stałej szansie → wykładniczy; liczba zdarzeń w oknie → Poissona; liczba osobnych prób do pierwszego sukcesu → geometryczny. Gdy przeszłość zmienia szansę (etapy, zużycie, przyzwyczajenie) — żaden z nich.',
    'Błędy stabilnego serwera: wykładniczy. Błędy na minutę: Poissona. Wejścia do Tunelu: geometryczny. Ładowanie z etapami i odejście nowego użytkownika: szansa zmienia się w czasie.',
  ],
  explanation: 'Wykładniczy, Poissona i geometryczny opisują ten sam mechanizm — stałą szansę bez pamięci — z różnych stron: czas, liczbę w oknie, liczbę prób. Gdy szansa zdarzenia rośnie albo maleje z czasem, potrzebny jest inny rozkład (gamma, Weibulla — lekcje 3.11 i 3.14).',
  samples: {
    correct: { przerwy: 'wyk', liczba: 'pois', tunel: 'geom', ladowanie: 'zmienna', odejscie: 'zmienna' },
    wrong: { przerwy: 'wyk', liczba: 'wyk', tunel: 'geom', ladowanie: 'wyk', odejscie: 'zmienna' },
  },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const SIL_S = Z5.silenceMin * SEC;
const P_SIL = round(sfExp(SIL_S, MEAN0), 5);

const z5: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '3.10-z5',
  title: 'Trzy minuty ciszy',
  prompt: '**Wskaż fragmenty wniosku, które są błędne.**',
  context: `Błędy na serwerze przychodzą średnio co ${M} s, niezależnie od siebie, ze stałym tempem (${fmtInt(DAY_GAPS)} przerw na dobę). Analityk pisze:`,
  segments: [
    { id: 'fakt', text: `Od ${fmtInt(Z5.silenceMin)} minut nie było błędu.`, isError: false, why: 'Sama obserwacja — nic w niej nie ma do poprawienia.' },
    { id: 'seria', text: `Średnio błąd jest co ${M} s, więc za chwilę na pewno przyjdzie seria, która nadrobi ciszę.`, isError: true, why: `Brak pamięci: po dowolnie długiej ciszy dalej czekamy średnio ${M} s. Błędy niczego nie „nadrabiają” — to złudzenie gracza w wersji czasowej.` },
    { id: 'polowa', text: `Połowa przerw jest dłuższa niż ${M} s.`, isError: true, why: `Połowę przerw odcina mediana: ${M} × ${L693} ≈ ${fmtNum(MEDIAN0, 1)} s. Dłuższych niż średnia jest tylko e^(−1) ≈ ${fmtPct(Z5_OVER_MEAN)}.` },
    { id: 'doba', text: `Cisza ${fmtInt(Z5.silenceMin)} minuty zdarza się przy takim tempie ok. ${fmtInt(Math.round(Z5_SILENCE))} razy na dobę.`, isError: false, why: `Poprawne: ${fmtInt(DAY_GAPS)} × e^(−${fmtInt(SIL_S)} / ${M}) = ${fmtInt(DAY_GAPS)} × ${fmtFixed(P_SIL, 5)} ≈ ${fmtNum(Z5_SILENCE, 1)}.` },
  ],
  correctReasoning: `Przy stałym tempie przeszłość nic nie mówi o najbliższej przyszłości: po ${fmtInt(Z5.silenceMin)} minutach ciszy następny błąd przyjdzie średnio za ${M} s, jak zawsze. Mediana przerwy to ok. ${fmtNum(MEDIAN0, 1)} s, a cisza ${fmtInt(Z5.silenceMin)}-minutowa zdarza się ok. ${fmtInt(Math.round(Z5_SILENCE))} razy na dobę — sama w sobie nie jest anomalią.`,
  hints: [
    'Przy każdym zdaniu zapytaj: czy wynika ze stałego tempa i niezależności, czy z przeczucia?',
    `Przypomnij sobie brak pamięci i to, gdzie leży mediana rozkładu wykładniczego względem średniej. Ostatnie zdanie sprawdź rachunkiem: liczba przerw w dobie × szansa ciszy dłuższej niż ${fmtInt(SIL_S)} s.`,
    `Błędne: „seria nadrobi ciszę” (dalej średnio ${M} s) i „połowa przerw dłuższa niż ${M} s” (mediana ok. ${fmtNum(MEDIAN0, 1)} s). Poprawne: ${fmtInt(DAY_GAPS)} × e^(−${fmtInt(SIL_S / MEAN0)}) ≈ ${krotnie(Z5_SILENCE)} na dobę.`,
  ],
  explanation: `Dwa błędy mają to samo źródło: myślenie, że przerwy „krążą wokół” średniej. W rozkładzie wykładniczym najwięcej jest przerw krótkich, rzadkie długie podnoszą średnią, a dotychczasowa cisza nie zmienia dalszego czekania.`,
  samples: { correct: ['seria', 'polowa'], wrong: ['doba'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
