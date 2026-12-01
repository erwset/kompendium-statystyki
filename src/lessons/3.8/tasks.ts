/**
 * Lekcja 3.8 — pięć zadań ze specyfikacji:
 *   1 liczbowe: zapis co 250 ms, odchylenie spóźnienia = 250 / √12 ≈ 72,2 ms;
 *   2 predykcja na scenie: dwa awatary w losowych miejscach korytarza Galerii — średnia odległość = długość / 3;
 *   3 manipulacja „dopasuj początek i koniec do czasów doczytania w Tunelu” (zadanie stałe części 3);
 *   4 dobierz metodę: jednostajny ciągły / dyskretny / małe częstsze / suma (zadanie stałe);
 *   5 znajdź błąd: średni FPS → średni czas klatki i „najbliższy zapis zmniejsza błąd o połowę”.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, Demo, Env, LiveFormula, Readout, SceneSpec, Task } from '../../engine/types';
import { SPAWN_POINTS } from '../../world';
import { CYCLE, DEFAULT_SEED, MS_PER_S, stepNo, FPS, FPS_MEAN, FRAME_OF_MEAN, HALF, MEAN_ABS_NEAR, MEAN_FRAME, SD_SHOWN, SQRT12, SQRT12_SHOWN, STREAM_Z2, STREAM_Z3, TWELVE, Z1_ANSWER, Z1_CYCLE, Z1_MISTAKES, Z2, Z2_TRUTH, Z3, binCounts, dataStats, drawUniforms, onGrid, round, z3Fits } from './model';
import { type Box, barsOf, chartActors, frame, term, yTicksFor } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.3, viewWidth: 23 };
const TOP = { left: -11, titleY: 7.85, legendY: 7.15 };
const BOX: Box = { x0: -9.0, x1: 10.4, y0: -6.0, h: 10.0 };
const SQ = fmtFixed(SQRT12_SHOWN, 2);
/** Zadanie 1: √12 z trzema miejscami, żeby 250 / 3,464 dało 72,2 jak odpowiedź. */
const SQ3_V = round(SQRT12, 3);
const SQ3 = fmtFixed(SQ3_V, 3);
const T12 = fmtInt(TWELVE);
const K = fmtInt(MS_PER_S);
const m1 = (x: number): string => fmtFixed(round(x, 1), 1);

// ───────────────────────────── zadanie 2: dwa awatary ─────────────────────────────

export const Z2_ID = '3.8-z2';
export interface PairState {
  d: Float64Array;
}
export function pairDistances(env: Env): Float64Array {
  const u = drawUniforms(env, 2 * Z2.pairs, STREAM_Z2);
  const out = new Float64Array(Z2.pairs);
  for (let i = 0; i < Z2.pairs; i++) out[i] = Z2.length * Math.abs(u[2 * i] - u[2 * i + 1]);
  return out;
}
const L = fmtInt(Z2.length);

const pairDemo: Demo<PairState> = {
  params: [],
  init: (env) => ({ d: pairDistances(env) }),
  view(s): SceneSpec {
    const nb = Z2.length;
    const c = binCounts(s.d, 0, Z2.length, nb);
    const scale = nb / (Z2.pairs * Z2.length);
    const top = (1.25 * 2) / Z2.length;
    const m = dataStats(s.d).mean;
    const ch = chartActors({
      id: 'z2-',
      box: BOX,
      visible: true,
      domain: [0, Z2.length],
      top,
      bars: barsOf(c, 0, Z2.length, scale, (_i, n, a, b) => `${fmtInt(a)}–${fmtInt(b)} m: ${fmtInt(n)} par`),
      lines: [{ key: 'model', points: [[0, 0], [0, 2 / Z2.length], [Z2.length, 0]], color: 'ink', width: 2.5, tags: ['model'] }],
      markers: [
        { key: 'srednia', value: Z2_TRUTH, text: `ze wzoru ${fmtFixed(Z2_TRUTH, 2)} m`, row: 1 },
        { key: 'dane', value: m, text: `w tym losowaniu ${fmtFixed(m, 2)} m`, row: 0, color: 'blue', dashed: true, tag: 'dane' },
      ],
      xTicks: Array.from({ length: Z2.length / 2 + 1 }, (_, i) => 2 * i),
      yTicks: yTicksFor(top, 4),
      yFmt: (x) => fmtNum(x, 2),
      xTitle: 'odległość między awatarami (m)',
      yTitle: 'gęstość (na m)',
    });
    return frame(CAM, ch.actors, ch.labels, `Galeria: ${fmtInt(Z2.pairs)} par awatarów`, 'słupki: symulacja · obrys: trójkąt (bliskie pary częste, dalekie rzadkie)', 'Słupki: odległości w parach z symulacji. Kreski: średnia ze wzoru i z danych.', TOP);
  },
  formulas(s): LiveFormula[] {
    const m = dataStats(s.d).mean;
    let sum = 0;
    for (let i = 0; i < s.d.length; i++) sum += s.d[i];
    const shown = round(sum, 1);
    return [
      { result: term('średnia odległość ze wzoru (m)', Z2_TRUTH, fmtFixed(Z2_TRUTH, 2), 'srednia'), expr: [term('długość korytarza (m)', Z2.length, L), '/', '3'] },
      { result: term('średnia w tym losowaniu (m)', shown / Z2.pairs, fmtFixed(shown / Z2.pairs, 2), 'dane'), expr: [term('suma odległości (m)', shown, fmtFixed(shown, 1), 'dane'), '/', term('liczba par', Z2.pairs, fmtInt(Z2.pairs))], note: `Z danych wychodzi ${fmtFixed(m, 2)} m — blisko wzoru.` },
    ];
  },
};

export function z2Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(g - Z2_TRUTH);
  return miss <= Z2.tol + 1e-9 ? 'trafione' : miss <= 1.5 ? 'blisko' : 'daleko';
}

// ───────────────────────────── zadanie 3: dopasuj przedział ─────────────────────────────

export const Z3_ID = '3.8-z3';
export interface FitState {
  a: number;
  b: number;
  v: Float64Array;
}
export const z3Values = (env: Env): Float64Array => drawUniforms(env, Z3.n, STREAM_Z3).map((x) => Z3.lo + (Z3.hi - Z3.lo) * x);
const Z3_DOMAIN: [number, number] = [0, 250];
const Z3_BINS = 50;

export function z3Check(s: FitState): { ok: boolean; status: string } {
  const st = dataStats(s.v);
  const f = z3Fits(s.a, s.b, st.min, st.max);
  const head = `Prostokąt od ${fmtInt(s.a)} do ${fmtInt(s.b)} ms`;
  if (f.lo && f.hi) return { ok: true, status: `${head}: pasuje — oba brzegi leżą najwyżej ${fmtInt(Z3.tol)} ms od brzegów danych.` };
  const parts: string[] = [];
  if (!f.lo) parts.push(s.a < st.min ? 'początek wystaje w lewo poza dane — przesuń go w prawo' : 'początek wchodzi w dane — przesuń go w lewo');
  if (!f.hi) parts.push(s.b > st.max ? 'koniec wystaje w prawo poza dane — przesuń go w lewo' : 'koniec wchodzi w dane — przesuń go w prawo');
  return { ok: false, status: `${head}: ${parts.join('; ')}.` };
}

const fitDemo: Demo<FitState> = {
  params: [
    { id: 'poczatek', label: 'Początek (ms)', kind: 'slider', default: Z3.start.lo, min: Z3.loSlider.min, max: Z3.loSlider.max, step: Z3.loSlider.step, format: (v) => `${fmtInt(v)} ms` },
    { id: 'koniec', label: 'Koniec (ms)', kind: 'slider', default: Z3.start.hi, min: Z3.hiSlider.min, max: Z3.hiSlider.max, step: Z3.hiSlider.step, format: (v) => `${fmtInt(v)} ms` },
  ],
  intro: `Tunel: czasy doczytania zasobu przy ${fmtInt(Z3.n)} wejściach. Obrys to prostokąt jednostajny z suwaków.`,
  init: (env) => ({ a: onGrid(env.params.poczatek, Z3.loSlider, Z3.start.lo), b: onGrid(env.params.koniec, Z3.hiSlider, Z3.start.hi), v: z3Values(env) }),
  view(s) {
    const bw = (Z3_DOMAIN[1] - Z3_DOMAIN[0]) / Z3_BINS;
    const c = binCounts(s.v, Z3_DOMAIN[0], Z3_DOMAIN[1], Z3_BINS);
    const h = (Z3.n * bw) / (s.b - s.a);
    const top = 1.3 * Math.max(Math.max(...c), Math.min(h, 3 * Math.max(...c)));
    const ch = chartActors({
      id: 'z3-',
      box: BOX,
      visible: true,
      domain: Z3_DOMAIN,
      top,
      bars: barsOf(c, Z3_DOMAIN[0], Z3_DOMAIN[1], 1, (_i, n, a, b) => `${fmtInt(a)}–${fmtInt(b)} ms: ${fmtInt(n)}`),
      lines: [{ key: 'model', points: [[s.a, 0], [s.a, h], [s.b, h], [s.b, 0]], color: 'ink', width: 2.5, tags: ['model'] }],
      xTicks: [0, 50, 100, 150, 200, 250],
      yTicks: yTicksFor(top, 4),
      yFmt: fmtInt,
      xTitle: 'czas doczytania (ms)',
      yTitle: 'liczba wejść',
    });
    return frame(CAM, ch.actors, ch.labels, `Tunel: ${fmtInt(Z3.n)} czasów doczytania zasobu`, `słupki: dane (koszyki po ${fmtInt(bw)} ms) · obrys: model od ${fmtInt(s.a)} do ${fmtInt(s.b)} ms`, 'Słupki: dane. Obrys: prostokąt jednostajny z suwaków.', TOP);
  },
  readouts(s): Readout[] {
    const st = dataStats(s.v);
    const mm = (s.a + s.b) / 2;
    const ms = (s.b - s.a) / SQRT12;
    return [
      { label: 'średnia z danych (ms)', text: m1(st.mean), value: round(st.mean, 1) },
      { label: 'średnia modelu = (początek + koniec) / 2 (ms)', text: m1(mm), value: round(mm, 1) },
      { label: 'odchylenie z danych (ms)', text: m1(st.sd), value: round(st.sd, 1) },
      { label: `odchylenie modelu = szerokość / √${T12} (ms)`, text: m1(ms), value: round(ms, 1) },
    ];
  },
};
const DEF3 = dataStats(z3Values(makeEnv(DEFAULT_SEED, {})));

// ───────────────────────────── zadanie 5 ─────────────────────────────

const SD_T = fmtFixed(SD_SHOWN, 1);

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.8-z1',
    title: `Zapis co ${fmtInt(Z1_CYCLE)} ms`,
    prompt: `Pozycja awatara jest zapisywana co ${fmtInt(Z1_CYCLE)} ms, a zdarzenie dostaje ostatni zapis przed nim.\n\n**Jakie jest odchylenie standardowe spóźnienia tego zapisu?** Podaj w ms z jednym miejscem po przecinku.`,
    answer: Z1_ANSWER,
    tolerance: 0.5,
    answerText: `${fmtFixed(Z1_ANSWER, 1)} ms`,
    unit: 'ms',
    mistakes: [
      { value: Z1_MISTAKES.mean, message: 'To średnie spóźnienie (środek przedziału), a pytanie jest o rozrzut wokół niego.' },
      { value: Z1_MISTAKES.half, message: 'To połowa średniej. Odchylenie nie wynika z dzielenia średniej — zależy od szerokości przedziału i stałego dzielnika.' },
      { value: Z1_MISTAKES.sqrt3, message: `Szerokość podzielona przez pierwiastek z 3. Pierwiastek z 3 pasuje do POŁOWY szerokości; dla całej szerokości dzielnik to pierwiastek z ${T12}.` },
      { value: Z1_MISTAKES.twelve, message: `Szerokość podzielona przez ${T12}, bez pierwiastka. Przez ${T12} dzieli się KWADRAT szerokości — to wariancja; odchylenie to szerokość przez pierwiastek z ${T12}.` },
    ],
    solution: [
      `spóźnienie jest jednostajne od 0 do ${fmtInt(Z1_CYCLE)} ms, więc szerokość = ${fmtInt(Z1_CYCLE)} ms`,
      `odchylenie = szerokość / √${T12}`,
      `odchylenie = ${fmtInt(Z1_CYCLE)} / ${SQ3} = ${fmtFixed(Z1_CYCLE / SQ3_V, 1)} ms`,
    ],
    hints: [
      'Od jakiej do jakiej wartości może sięgać spóźnienie? Jaka jest szerokość tego przedziału?',
      `Wzór z kroku ${fmtInt(stepNo('srednia'))}: odchylenie = szerokość / √${T12}, gdzie √${T12} ≈ ${SQ3}.`,
      `Szerokość = ${fmtInt(Z1_CYCLE)} − 0 = ${fmtInt(Z1_CYCLE)} ms. Odchylenie = ${fmtInt(Z1_CYCLE)} / ${SQ3} = ${fmtFixed(Z1_CYCLE / SQ3_V, 1)} ms.`,
    ],
    explanation: `Spóźnienie jest jednostajne od 0 do ${fmtInt(Z1_CYCLE)} ms. odchylenie = ${fmtInt(Z1_CYCLE)} / √${T12} = ${fmtInt(Z1_CYCLE)} / ${SQ3} = ${fmtFixed(Z1_CYCLE / SQ3_V, 1)} ms. Dla porównania: przy zapisie co ${fmtInt(CYCLE)} ms wychodzi ${SD_T} ms — odchylenie rośnie razem z odstępem między zapisami.`,
    samples: { correct: fmtFixed(Z1_ANSWER, 1), wrong: fmtInt(Z1_MISTAKES.mean) },
  },
  {
    kind: 'predykcja',
    id: Z2_ID,
    title: 'Dwa awatary w korytarzu',
    prompt: `Dwa awatary startują w losowych miejscach ${L}-metrowego korytarza Galerii, niezależnie od siebie (każde miejsce równie możliwe).\n\n**Jaka jest średnia odległość między nimi (m)?** Potem symulacja wylosuje ${fmtInt(Z2.pairs)} par.`,
    input: { type: 'number', min: 0, max: Z2.length, step: 0.1, unit: 'm', format: (v) => `${fmtNum(v, 1)} m` },
    demo: pairDemo,
    hints: [
      'Czy pary stojące blisko siebie są tak samo częste jak pary na dwóch końcach korytarza?',
      'Dla bardzo dalekiej pary oba awatary muszą trafić w przeciwne końce; dla bliskiej wystarczy, że drugi stanie obok pierwszego, gdziekolwiek ten jest. Rozkład odległości to trójkąt opadający od zera.',
      `Średnia trójkąta opadającego od 0 do długości to jedna trzecia długości: ${L} / 3 = ${fmtFixed(Z2_TRUTH, 2)} m.`,
    ],
    explanation: `Średnia odległość = długość / 3 = ${L} / 3 = ${fmtFixed(Z2_TRUTH, 2)} m. Bliskie pary są częste, dalekie rzadkie: odległość ma rozkład trójkątny, a nie jednostajny, choć każdy awatar z osobna stoi w miejscu jednostajnie losowym.`,
    reveal(answer, state) {
      const s = state as PairState;
      const g = Number(answer);
      const m = dataStats(s.d).mean;
      const truthText = `ze wzoru ${fmtFixed(Z2_TRUTH, 2)} m; w tym losowaniu ${fmtFixed(m, 2)} m`;
      const data = ` W tym losowaniu średnia z ${fmtInt(Z2.pairs)} par: ${fmtFixed(m, 2)} m.`;
      // nazwana pomyłka „połowa korytarza” zawsze „daleko”, przed progami
      const verdict = Math.abs(g - Z2.length / 2) <= 0.3 ? 'daleko' : z2Verdict(g);
      let comment: string;
      if (Math.abs(g - Z2.length / 2) <= 0.3) comment = `Połowa korytarza (${fmtNum(Z2.length / 2, 1)} m) kusi, bo tak wygląda „przeciętna” para. Ale odległość nie jest jednostajna: bliskie pary są częste, dalekie rzadkie, więc średnia spada do jednej trzeciej długości.`;
      else if (verdict === 'trafione') comment = `Trafione: długość / 3 = ${fmtFixed(Z2_TRUTH, 2)} m. Rozkład odległości to trójkąt opadający od zera.`;
      else if (g > Z2_TRUTH) comment = `Za dużo: dalekie pary są rzadkie (oba awatary muszą trafić w przeciwne końce). Średnia = ${L} / 3 = ${fmtFixed(Z2_TRUTH, 2)} m.`;
      else comment = `Za mało: bliskie pary są częste, ale zdarzają się i dalekie. Średnia = ${L} / 3 = ${fmtFixed(Z2_TRUTH, 2)} m.`;
      return { truthText, verdict, comment: comment + data };
    },
    samples: { correct: round(Z2_TRUTH, 1), wrong: Z2.length / 2 },
  },
  {
    kind: 'manipulacja',
    id: Z3_ID,
    title: 'Dopasuj przedział do czasów doczytania',
    prompt: `Histogram pokazuje ${fmtInt(Z3.n)} czasów doczytania zasobu przy wejściu do Tunelu.\n\n**Ustaw początek i koniec przedziału tak, żeby prostokąt pasował do danych:** każdy brzeg najwyżej ${fmtInt(Z3.tol)} ms od najmniejszej i największej wartości w danych.`,
    demo: fitDemo,
    hints: [
      'Rozkład jednostajny ma ostre brzegi. Gdzie histogram zaczyna się i kończy?',
      `Druga droga: średnia to środek przedziału, a odchylenie × √${T12} to jego szerokość. Przy średniej ok. ${fmtInt((Z3.lo + Z3.hi) / 2)} ms i odchyleniu ok. ${fmtFixed((Z3.hi - Z3.lo) / SQRT12, 1)} ms: ${fmtFixed((Z3.hi - Z3.lo) / SQRT12, 1)} × ${SQ} ≈ ${fmtInt(Z3.hi - Z3.lo)} ms szerokości.`,
      `Środek ${fmtInt((Z3.lo + Z3.hi) / 2)} ms, szerokość ${fmtInt(Z3.hi - Z3.lo)} ms: początek = ${fmtInt((Z3.lo + Z3.hi) / 2)} − ${fmtInt((Z3.hi - Z3.lo) / 2)} = ${fmtInt(Z3.lo)} ms, koniec = ${fmtInt((Z3.lo + Z3.hi) / 2)} + ${fmtInt((Z3.hi - Z3.lo) / 2)} = ${fmtInt(Z3.hi)} ms. Ustaw tyle i dopracuj według statusu.`,
    ],
    explanation: `Rozkład jednostajny ma dwa [[parametr|parametry]]: początek i koniec. [[dopasowanie rozkładu|Dopasowanie]] to odczyt brzegów (najmniejsza i największa wartość) albo, równoważnie, środek ze średniej i szerokość z odchylenia × √${T12}. Dane powstały z przedziału ${fmtInt(Z3.lo)}–${fmtInt(Z3.hi)} ms; brzegi z danych leżą tuż wewnątrz tego przedziału, bo skrajne wartości rzadko trafiają dokładnie w koniec.`,
    check: (state) => z3Check(state as FitState),
    samples: { correct: { poczatek: Math.round(DEF3.min), koniec: Math.round(DEF3.max) }, wrong: { poczatek: Z3.start.lo, koniec: Z3.start.hi } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.8-z4',
    title: 'Jednostajny czy nie',
    prompt: '**Do każdej wielkości z telemetrii dobierz opis rozkładu.**',
    options: [
      { id: 'ciagly', label: 'jednostajny ciągły' },
      { id: 'dyskretny', label: 'jednostajny dyskretny' },
      { id: 'male', label: 'nie: małe wartości częstsze' },
      { id: 'suma', label: 'nie: suma kilku — garb w środku' },
    ],
    scenarios: [
      { id: 'chwila', text: `Chwila przycięcia między zapisami pozycji co ${fmtInt(CYCLE)} ms.`, correct: 'ciagly', why: `Każde miejsce w cyklu zapisu równie możliwe, wartości ciągłe od 0 do ${fmtInt(CYCLE)} ms.` },
      { id: 'start', text: `Numer punktu startu wylosowany z ${fmtInt(SPAWN_POINTS.length)} równie prawdopodobnych.`, correct: 'dyskretny', why: `Kilka wartości (od 1 do ${fmtInt(SPAWN_POINTS.length)}), każda z tą samą szansą — wersja dyskretna jednostajnego (lekcja 3.7).` },
      { id: 'serwer', text: 'Czas do następnego błędu serwera.', correct: 'male', why: 'Czekanie na zdarzenie: krótkie czasy są najczęstsze, długie coraz rzadsze — rozkład wykładniczy (lekcja 3.10).' },
      { id: 'suma', text: 'Spóźnienie zapisu plus opóźnienie wysyłki paczkami.', correct: 'suma', why: 'Suma dwóch niezależnych jednostajnych to trójkąt z garbem w środku (pułapka 1).' },
      { id: 'znacznik', text: 'Błąd zaokrąglenia znacznika czasu do pełnej milisekundy.', correct: 'ciagly', why: 'Prawdziwa chwila leży gdziekolwiek w obrębie milisekundy, każde miejsce równie możliwe.' },
    ],
    hints: [
      'Przy każdym opisie zapytaj: czy każda wartość z zakresu jest równie możliwa? Czy wartości są ciągłe, czy to kilka numerów?',
      'Czekanie na zdarzenie przechyla rozkład w stronę krótkich czasów. Suma kilku niezależnych składników tworzy garb w środku zakresu.',
      'Chwila przycięcia w cyklu i błąd zaokrąglenia — jednostajny ciągły. Punkt startu — jednostajny dyskretny. Czas do błędu serwera — małe wartości częstsze. Spóźnienie zapisu plus wysyłka — suma, garb w środku.',
    ],
    explanation: 'Jednostajny pasuje tam, gdzie mechanizm nie faworyzuje żadnego miejsca: faza w cyklu, zaokrąglenie, wybór z równych. Czekanie na zdarzenie i sumy składników dają inne kształty, nawet gdy składniki są jednostajne.',
    samples: {
      correct: { chwila: 'ciagly', start: 'dyskretny', serwer: 'male', suma: 'suma', znacznik: 'ciagly' },
      wrong: { chwila: 'ciagly', start: 'dyskretny', serwer: 'male', suma: 'ciagly', znacznik: 'ciagly' },
    },
  },
  {
    kind: 'znajdz-blad',
    id: '3.8-z5',
    title: 'FPS i najbliższy zapis',
    prompt: '**Wskaż fragmenty wniosku, które są błędne.**',
    context: `Użytkownicy ustawiają ogranicznik klatek losowo między ${fmtInt(FPS.lo)} a ${fmtInt(FPS.hi)} FPS. Pozycja jest zapisywana co ${fmtInt(CYCLE)} ms. Analityk pisze raport.`,
    segments: [
      { id: 'fps', text: `Średni FPS to ${fmtInt(FPS_MEAN)},`, isError: false, why: `To prawda: FPS jest jednostajny, średnia leży w środku, (${fmtInt(FPS.lo)} + ${fmtInt(FPS.hi)}) / 2.` },
      { id: 'klatka', text: `więc średni czas klatki wynosi ${K} / ${fmtInt(FPS_MEAN)} = ${fmtFixed(FRAME_OF_MEAN, 1)} ms,`, isError: true, why: `Czas klatki = ${K} / FPS nie jest jednostajny: dużo krótkich, ogon długich. Jego średnia to ${K} × ln(${fmtInt(FPS.hi)} / ${fmtInt(FPS.lo)}) / ${fmtInt(FPS.hi - FPS.lo)} ≈ ${fmtFixed(MEAN_FRAME, 1)} ms.` },
      { id: 'zapis', text: 'a najbliższy zapis pozycji zmniejszy błąd czasu o połowę.', isError: true, why: `Najbliższy zapis zmniejsza o połowę średni błąd bez znaku (z ${fmtInt(CYCLE / 2)} do ${fmtInt(MEAN_ABS_NEAR)} ms), ale odchylenie zostaje ${SD_T} ms: przedział od −${fmtInt(HALF)} do +${fmtInt(HALF)} ms ma tę samą szerokość.` },
    ],
    correctReasoning: `Przekształcenie zmienia rozkład, więc średnią licz na tej skali, o którą pytasz: średni czas klatki z czasów klatek (≈ ${fmtFixed(MEAN_FRAME, 1)} ms), nie z FPS (lekcje 3.20 i 12.8). Przy zapisie mów, co się zmienia: najbliższy zapis usuwa przesunięcie i skraca średni błąd bez znaku do ${fmtInt(MEAN_ABS_NEAR)} ms, ale odchylenie błędu zostaje ${SD_T} ms.`,
    hints: [
      'Która liczba wychodzi z przekształcenia innej? I co dokładnie znaczy „błąd czasu”: średni błąd bez znaku czy rozrzut?',
      `Średnia z ${K} / FPS to nie to samo co ${K} / średni FPS. Najbliższy zapis przesuwa przedział błędu, ale nie zmienia jego szerokości.`,
      `Czas klatki: ${K} × ln(${fmtInt(FPS.hi)} / ${fmtInt(FPS.lo)}) / ${fmtInt(FPS.hi - FPS.lo)} ≈ ${fmtFixed(MEAN_FRAME, 1)} ms, nie ${fmtFixed(FRAME_OF_MEAN, 1)} ms. Zapis: średni błąd bez znaku ${fmtInt(CYCLE / 2)} → ${fmtInt(MEAN_ABS_NEAR)} ms, odchylenie ${SD_T} → ${SD_T} ms. Błędne są fragmenty drugi i trzeci.`,
    ],
    explanation: `Średni FPS ${fmtInt(FPS_MEAN)} jest poprawny, ale nie przenosi się na czas klatki (${fmtFixed(MEAN_FRAME, 1)} ms zamiast ${fmtFixed(FRAME_OF_MEAN, 1)} ms). Najbliższy zapis o połowę skraca średni błąd bez znaku, a nie odchylenie — „błąd zmniejszy się o połowę” bez dopowiedzenia, która miara, wprowadza w błąd.`,
    samples: { correct: ['klatka', 'zapis'], wrong: ['fps'] },
  },
];

/** Do testów. */
export const _forTests = { DEF3, pairDemo, fitDemo, SQRT12 };
