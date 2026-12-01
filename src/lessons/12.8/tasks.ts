/** Lekcja 12.8 — zadania. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtList, fmtNum, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { zoneFrameMs, type ZoneId } from '../../world';
import {
  ARENA_MS, DEFAULT_SEED_12_8, LAYERS, STUTTER_CHANCE, STUTTER_CHANCE_2, STUTTER_MS, TASK3_TOL, THRESHOLD_MS,
  type Arena, arenaMinute, expectedMs, round, smoothness, zoneName,
} from './model';
import { arenaScene, fps1 } from './scene';

const f1 = (v: number): string => fmtFixed(v, 1);

// ───────────── 1. studium: przelot nocny ─────────────

export const NIGHT: { zone: ZoneId; seconds: number }[] = [{ zone: 'galeria', seconds: 110 }, { zone: 'warsztat', seconds: 30 }, { zone: 'tunel', seconds: 180 }];
export const NIGHT_FPS = NIGHT.map((s) => 1000 / zoneFrameMs(s.zone, 1));
export const NIGHT_FRAMES = NIGHT.map((s, k) => Math.round(s.seconds * NIGHT_FPS[k]));
export const NIGHT_SECONDS = NIGHT.reduce((a, s) => a + s.seconds, 0);
export const NIGHT_TOTAL = NIGHT_FRAMES.reduce((a, b) => a + b, 0);
export const NIGHT_SEG_MEAN = NIGHT_FPS.reduce((a, b) => a + b, 0) / NIGHT_FPS.length;
export const NIGHT_OVERALL = NIGHT_TOTAL / NIGHT_SECONDS;
export const NIGHT_INSTANT = NIGHT_FRAMES.reduce((a, n, k) => a + n * NIGHT_FPS[k], 0) / NIGHT_TOTAL;
const NN = NIGHT.map((s) => zoneName(s.zone));
const fastest = NIGHT_FPS.indexOf(Math.max(...NIGHT_FPS)), slowest = NIGHT_FPS.indexOf(Math.min(...NIGHT_FPS));

const stage1: NumericTask = {
  kind: 'liczbowe', id: '12.8-z1-a', title: 'Średnia trzech FPS', unit: 'FPS',
  prompt: 'Etap 1. Policz zwykłą średnią z trzech FPS odcinków (jak narzędzie A).',
  answer: NIGHT_SEG_MEAN, tolerance: 0.1, answerText: `${f1(NIGHT_SEG_MEAN)} FPS`,
  mistakes: [{ value: NIGHT_OVERALL, message: 'To wynik metody z etapu 2 (klatki przez czas). Tu chodzi o zwykłą średnią trzech FPS odcinków.' }],
  hints: ['Weź trzy FPS odcinków z treści i potraktuj je jak trzy zwykłe liczby.', `Suma trzech FPS: ${NIGHT_FPS.map(f1).join(' + ')} = ${f1(NIGHT_FPS.map((v) => round(v, 1)).reduce((a, b) => a + b, 0))}.`, `średnia odcinków = (${NIGHT_FPS.map(f1).join(' + ')}) / ${NIGHT.length}, czyli ${f1(NIGHT_FPS.map((v) => round(v, 1)).reduce((a, b) => a + b, 0))} / ${NIGHT.length} = ${f1(NIGHT_SEG_MEAN)} FPS.`],
  solution: [`średnia odcinków = suma FPS odcinków / liczba odcinków = (${NIGHT_FPS.map(f1).join(' + ')}) / ${NIGHT.length} = ${f1(NIGHT_SEG_MEAN)} FPS`],
  explanation: 'Każdy odcinek liczy się tu tak samo, bez względu na to, ile trwał.',
  samples: { correct: fmtNum(NIGHT_SEG_MEAN, 1), wrong: fmtNum(NIGHT_OVERALL, 1) },
};

const stage2: NumericTask = {
  kind: 'liczbowe', id: '12.8-z1-b', title: 'Klatki przez łączny czas', unit: 'FPS',
  prompt: 'Etap 2. Policz średni FPS całego przelotu: wszystkie klatki przez łączny czas.',
  answer: NIGHT_OVERALL, tolerance: 0.1, answerText: `${f1(NIGHT_OVERALL)} FPS`,
  mistakes: [
    { value: NIGHT_SEG_MEAN, message: 'To średnia trzech FPS odcinków z etapu 1: każdy odcinek dostał ten sam głos.' },
    { value: NIGHT_INSTANT, message: 'To średnia chwilowych FPS po klatkach: szybkie klatki głosują częściej. Dzielimy klatki przez czas.' },
  ],
  hints: ['Najpierw zsumuj klatki, osobno sekundy.', `Klatek jest ${fmtInt(NIGHT_TOTAL)}, sekund ${fmtInt(NIGHT_SECONDS)}.`, `średni FPS = (${NIGHT_FRAMES.map(fmtInt).join(' + ')}) / (${NIGHT.map((s) => fmtInt(s.seconds)).join(' + ')}), czyli ${fmtInt(NIGHT_TOTAL)} / ${fmtInt(NIGHT_SECONDS)} = ${f1(NIGHT_OVERALL)} FPS.`],
  solution: [`średni FPS = liczba klatek / łączny czas = ${fmtInt(NIGHT_TOTAL)} / ${fmtInt(NIGHT_SECONDS)} = ${f1(NIGHT_OVERALL)} FPS`],
  explanation: `Klatki przez czas waży odcinki czasem: ${NN[2]} trwał najdłużej i ciągnie wynik w górę.`,
  samples: { correct: fmtNum(NIGHT_OVERALL, 1), wrong: fmtNum(NIGHT_SEG_MEAN, 1) },
};

const stage3: ChoiceTask = {
  kind: 'wybor', id: '12.8-z1-c', title: 'Skąd różnica',
  prompt: `Etap 3. Skąd różnica między ${f1(NIGHT_SEG_MEAN)} a ${f1(NIGHT_OVERALL)} FPS?`,
  options: [
    { id: 'wagi', text: `Średnia odcinków daje każdemu odcinkowi ten sam głos, a najszybszy ${NN[fastest]} trwał ${krotnie(NIGHT[fastest].seconds / NIGHT[slowest].seconds)} dłużej niż najwolniejszy ${NN[slowest]}; klatki przez czas waży odcinki czasem.`, correct: true, why: 'Tak. Zwykła średnia traktuje krótki, wolny odcinek tak samo jak długi i szybki.' },
    { id: 'zawyza', text: 'Klatki przez czas zawyża wynik, bo szybkie odcinki mają więcej klatek.', correct: false, why: 'Kusi, bo brzmi jak pułapka z kolumną `fps`. Ale tu wagą jest czas odcinka, a to właściwa waga: klatki przez czas to średni FPS z definicji.' },
    { id: 'zaokraglenia', text: 'Różnica to zaokrąglenia FPS odcinków.', correct: false, why: `Kusi przy liczbach takich jak ${f1(NIGHT_FPS[0])} i ${f1(NIGHT_FPS[2])}. Ale zaokrąglenia przesuwają wynik o setne, a różnica wynosi ${f1(NIGHT_OVERALL - NIGHT_SEG_MEAN)} FPS.` },
  ],
  hints: ['Porównaj długości odcinków.', 'Pomyśl, który odcinek ma największy wpływ na klatki przez czas.', 'Zwykła średnia: każdy odcinek waży jedną trzecią. Klatki przez czas: każdy odcinek waży swoim czasem.'],
  explanation: 'Dwie metody różnią się wagami: zwykła średnia daje odcinkom równe wagi, klatki przez czas — wagi równe czasowi trwania.',
  samples: { correct: ['wagi'], wrong: ['zawyza'] },
};

const z1: CaseStudyTask = {
  kind: 'studium', id: '12.8-z1', title: 'Przelot nocny dwiema metodami',
  prompt: 'Policz średni FPS z trzech odcinków dwiema metodami i wyjaśnij różnicę.',
  intro: `Przelot nocny na średnim sprzęcie: ${NIGHT.map((s, k) => `${NN[k]} ${fmtInt(s.seconds)} s, ${fmtInt(NIGHT_FRAMES[k])} klatek (${f1(NIGHT_FPS[k])} FPS)`).join('; ')}.`,
  hints: ['Etap 1 i 2 to dwie różne średnie z tych samych odcinków.', 'Druga metoda potrzebuje sumy klatek i sumy sekund.', 'Porównaj wyniki i długości odcinków.'],
  explanation: 'Średni FPS to klatki przez łączny czas; zwykła średnia FPS odcinków pomija ich długość.',
  stages: [stage1, stage2, stage3],
};

// ───────────── 2. pięć klatek ─────────────

export const FIVE = [10, 10, 10, 10, 60] as const;
const fiveTotal = FIVE.reduce((a, b) => a + b, 0);
export const FIVE_FPS = FIVE.length / (fiveTotal / 1000);
export const FIVE_INSTANT = FIVE.reduce((a, v) => a + 1000 / v, 0) / FIVE.length;
const fiveInstSorted = FIVE.map((v) => 1000 / v).sort((a, b) => a - b);
export const FIVE_MEDIAN_INSTANT = fiveInstSorted[Math.floor(FIVE.length / 2)];
const z2: NumericTask = {
  kind: 'liczbowe', id: '12.8-z2', title: 'Pięć klatek', unit: 'FPS',
  prompt: `Pięć klatek trwało ${fmtList(FIVE.map((v) => fmtInt(v)))} ms. Ile wynosi średni FPS (klatki przez czas)?`,
  answer: FIVE_FPS, tolerance: 0.1, answerText: `${fmtNum(FIVE_FPS, 1)} FPS`,
  mistakes: [
    { value: FIVE_INSTANT, message: 'To średnia chwilowych FPS: cztery szybkie klatki głosują cztery razy, a jedna długa ledwo się liczy.' },
    { value: FIVE_MEDIAN_INSTANT, message: 'To mediana chwilowych FPS — długa klatka w ogóle nie wpłynęła na wynik.' },
  ],
  hints: [`Najpierw łączny czas wszystkich klatek: ${fmtInt(fiveTotal)} ms.`, `To ${fmtInt(FIVE.length)} klatek w ${fmtNum(fiveTotal / 1000)} s.`, `${fmtInt(FIVE.length)} / ${fmtNum(fiveTotal / 1000)} = ${fmtNum(FIVE_FPS, 1)} FPS; to samo przez średni czas klatki: ${fmtInt(1000)} / ${fmtNum(fiveTotal / FIVE.length)} = ${fmtNum(FIVE_FPS, 1)}.`],
  solution: [
    `średni FPS = liczba klatek / łączny czas [s] = ${fmtInt(FIVE.length)} / ${fmtNum(fiveTotal / 1000)} = ${fmtNum(FIVE_FPS, 1)} FPS`,
    `albo: ${fmtInt(1000)} / średni czas klatki = ${fmtInt(1000)} / ${fmtNum(fiveTotal / FIVE.length)} = ${fmtNum(FIVE_FPS, 1)}`,
  ],
  explanation: `Jedna długa klatka trwa ${krotnie(FIVE[4] / FIVE[0])} dłużej niż krótka, więc mocno obniża średni FPS — i słusznie, bo gracz tyle na nią czekał.`,
  samples: { correct: fmtNum(FIVE_FPS, 1), wrong: fmtNum(FIVE_INSTANT, 1) },
};

// ───────────── 3. predykcja: dwa razy więcej przycięć ─────────────

interface Z3 { a: Arena; truth: number }
const z3Demo: Demo<Z3> = {
  params: [],
  init: (env) => ({ a: arenaMinute(env, STUTTER_CHANCE), truth: smoothness(arenaMinute(env, STUTTER_CHANCE_2).ms).fps }),
  view: (d) => { const s = smoothness(d.a.ms); return arenaScene(d.a.ms, { threshold: THRESHOLD_MS, showThreshold: true, median: s.median, worstMs: s.worstMs, caption: `Minuta Areny przy szansie przycięcia ${fmtNum(STUTTER_CHANCE * 100)}% na klatkę. Pomarańczowe kropki: przycięcia.` }); },
  readouts: (d) => [{ label: `średni FPS przy ${fmtNum(STUTTER_CHANCE * 100)}%`, text: fps1(smoothness(d.a.ms).fps), value: smoothness(d.a.ms).fps, tag: 'sredni-fps' }],
};
export const Z3_TRUTH = z3Demo.init(makeEnv(DEFAULT_SEED_12_8, {})).truth;
export const Z3_HALF = 1000 / ARENA_MS / 2;
/** Trafione: blisko wyniku tej minuty albo oczekiwania z rachunku (los może odsunąć jedno od drugiego). */
export const z3Verdict = (g: number, truth: number): 'trafione' | 'blisko' | 'daleko' => {
  const d = Math.min(Math.abs(g - truth), Math.abs(g - 1000 / expectedMs(ARENA_MS, STUTTER_CHANCE_2, STUTTER_MS)));
  if (d <= TASK3_TOL) return 'trafione';
  if (Math.abs(g - Z3_HALF) <= 3) return 'daleko';
  return d <= 4 ? 'blisko' : 'daleko';
};
const ms2 = expectedMs(ARENA_MS, STUTTER_CHANCE_2, STUTTER_MS);
const z3: PredictTask = {
  kind: 'predykcja', id: '12.8-z3', title: 'Dwa razy więcej przycięć',
  prompt: `Minuta Areny na średnim sprzęcie (${fmtNum(1000 / ARENA_MS)} FPS bez przycięć) przy szansie przycięcia ${fmtNum(STUTTER_CHANCE * 100)}% na klatkę (każde o ${fmtInt(STUTTER_MS)} ms). Szansa rośnie do ${fmtNum(STUTTER_CHANCE_2 * 100)}%. **Ile wyniesie średni FPS w tej minucie?** Scenę zobaczysz po odpowiedzi.`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: 'FPS', format: (v) => `${fmtNum(v, 1)} FPS` },
  hints: [
    'Przycięcia dokładają do średniego czasu klatki: szansa × długość przycięcia.',
    `Średni czas klatki: ${fmtNum(ARENA_MS)} + ${fmtNum(STUTTER_CHANCE_2)} × ${fmtInt(STUTTER_MS)} = ${fmtNum(ms2)} ms.`,
    `${fmtInt(1000)} / ${fmtNum(ms2)} = ${f1(1000 / ms2)} FPS. Podwojenie przycięć nie dzieli FPS na pół.`,
  ],
  explanation: `Oczekiwany średni FPS: ${fmtInt(1000)} / (${fmtNum(ARENA_MS)} + ${fmtNum(STUTTER_CHANCE_2)} × ${fmtInt(STUTTER_MS)}) = ${fmtInt(1000)} / ${fmtNum(ms2)} = ${f1(1000 / ms2)}. Losowa minuta daje liczbę blisko tej.`,
  demo: z3Demo,
  reveal: (answer, state) => {
    const truth = (state as Z3).truth, v = z3Verdict(Number(answer), truth);
    return {
      truthText: `${fps1(truth)} (w tej symulacji; oczekiwanie ${f1(1000 / ms2)})`, verdict: v,
      comment: v === 'trafione' ? 'Tak: przycięcia to wciąż tylko kilka procent czasu.'
        : Math.abs(Number(answer) - Z3_HALF) <= 3 ? '„Dwa razy więcej przycięć, dwa razy mniej FPS” nie działa: przycięta jest dalej garstka klatek, a średni czas klatki rośnie tylko o kilka procent.'
          : `Policz średni czas klatki: ${fmtNum(ARENA_MS)} ms plus szansa × długość przycięcia, potem ${fmtInt(1000)} przez wynik.`,
    };
  },
  samples: { correct: round(Z3_TRUTH, 1), wrong: Z3_HALF },
};

// ───────────── 4. raport dla zespołu silnika ─────────────

const z4: ChoiceTask = {
  kind: 'wybor', id: '12.8-z4', title: 'Liczba o płynności',
  prompt: 'Którą liczbą opisać płynność w Arenie w raporcie dla zespołu silnika?',
  options: [
    { id: 'low', text: '„1% najgorszych klatek” (i tempo przycięć na minutę) obok mediany czasu klatki.', correct: true, why: 'Tak. Mediana mówi o typowej klatce, „1% najgorszych” i tempo przycięć — o szarpaniu, które gracz czuje.' },
    { id: 'srednia', text: 'Średni FPS.', correct: false, why: 'Kusi, bo to standard każdego raportu. Ale przycięcia ruszają go tylko o kilka procent, więc szarpanie zostaje niewidoczne.' },
    { id: 'chwilowe', text: 'Średnia chwilowych FPS.', correct: false, why: 'Kusi, bo wygląda na „bardziej szczegółową”, liczoną z każdej klatki. Ale szybkie klatki głosują częściej, więc zawyża i jeszcze bardziej chowa długie klatki.' },
    { id: 'max', text: 'Maksymalny czas klatki.', correct: false, why: 'Kusi, bo to „najgorszy przypadek”. Ale o wyniku decyduje jedna klatka (np. doczytanie zasobów), więc liczba skacze z sesji na sesję i nie mówi, jak często gracz to czuje.' },
  ],
  hints: ['Szukasz liczby, która widzi rzadkie, długie klatki.', 'Średnie z wszystkich klatek ledwo reagują na 1% przyciętych.', 'Potrzebna jest miara ogona (najdłuższe klatki) i miara częstości (ile razy na minutę), a do tego typowa klatka.'],
  explanation: 'Do płynności: mediana czasu klatki (typowa klatka), „1% najgorszych” (jak źle bywa) i tempo przycięć na minutę (jak często).',
  samples: { correct: ['low'], wrong: ['srednia'] },
};

// ───────────── 5. znajdź błąd ─────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.8-z5', title: 'Raport wydajności Stacji',
  prompt: 'Które zdania raportu są błędne?',
  context: 'Analityk pisze podsumowanie wydajności Stacji po buildzie 1.6.',
  segments: [
    { id: 's1', text: 'Średni FPS liczymy jako SUM(klatki) / SUM(czas_s) w każdej strefie.', isError: false, why: 'Dobrze: klatki przez łączny czas.' },
    { id: 's2', text: 'Średni FPS całej Stacji to średnia z FPS sześciu stref.', isError: true, why: 'Błąd: zwykła średnia daje każdej strefie ten sam głos. Wagą ma być czas gry w strefie (albo wprost: wszystkie klatki przez cały czas).' },
    { id: 's3', text: `Po buildzie średni FPS spadł z ${fmtFixed(LAYERS.mBefore, 2)} do ${fmtFixed(LAYERS.mAfter, 2)}, więc build pogorszył wydajność.`, isError: true, why: `Błąd: w każdej klasie sprzętu FPS wzrósł o ${fmtNum(LAYERS.fpsAfter[0] - LAYERS.fpsBefore[0])}; zmienił się skład czasu gry (więcej słabego sprzętu). Trzeba porównać w warstwach.` },
    { id: 's4', text: 'Przycięcia porównujemy między strefami na minutę gry.', isError: false, why: 'Dobrze: tempo na minutę gry mówi, co czuje gracz (albo konsekwentnie na 1 000 klatek — byle nie mieszać).' },
  ],
  correctReasoning: 'Średni FPS to klatki przez czas, w każdej warstwie strefa × sprzęt; FPS całości to średnia ważona czasem gry. Spadek średniej całości przy poprawie w każdej klasie to efekt składu, nie pogorszenie. Przycięcia porównujemy tempem na minutę gry.',
  hints: ['Szukaj zdań, w których ktoś uśrednia FPS bez wag albo porównuje całość bez warstw.', 'Jedno błędne zdanie dotyczy wag, drugie składu sprzętu.', 'Błędne są zdania o średniej z sześciu stref i o „pogorszeniu” po buildzie.'],
  explanation: 'Błędy: średnia FPS stref bez wag czasu gry oraz wniosek o pogorszeniu z porównania całości przy zmienionym składzie sprzętu.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
