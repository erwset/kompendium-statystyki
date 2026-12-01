/**
 * Lekcja 1.9 — zadania:
 *   1. studium: wynik z klatki i ładowania w Warsztacie, potem wybór „co bardziej nietypowe” przy długim ogonie,
 *   2. manipulacja: próg alarmu w wynikach z, który obejmuje ok. 1% ładowań (dane z generatora),
 *   3. liczbowe odwrotne: próg z = 2,5 w Galerii przeliczony na ms,
 *   4. znajdź błąd: alarmy w Arenie liczone na wynikach z,
 *   5. wybór: sesja na mocnym sprzęcie porównana z całą Areną.
 * Klucze odpowiedzi liczone ze stałych w model.ts.
 */
import { fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, Params, SceneSpec, Task } from '../../engine/types';
import { BELL_MS, BELL_SD, BELL_Z_TOP, DEFAULT_SEED_1_9, LOAD_Z_BAND, LOAD_Z_TOP, MIX_ABOVE_MEAN, TOP_SHARE, Z_ALARM, MANIP, MANIP_GRID, MIX_SD, MIX_TRUTH, N_BIG, STREAM_DATA, STRONG_MS, T1, T3, T4, TRAP2_MS, bellAboveTruth, countAbove, dataForks, drawLoads, loadAboveTruth, stdOf } from './model';
import { makeEnv } from '../../engine/env';
import { TASK_CAM, f1, f2, ladowania, num, panelsScene, pct1, zTicks } from './scene';
import { Z_AXIS } from './sandbox';

const ms = (x: number, d = 2): string => `${num(x, d)} ms`;

// ───────────────────────────── 1. studium ─────────────────────────────

const ZF1 = (T1.frame - T1.frameMean) / T1.frameSd;
const ZL1 = (T1.load - T1.loadMean) / T1.loadSd;
const D1 = T1.frame - T1.frameMean;
const D2 = T1.load - T1.loadMean;

const stage1: NumericTask = {
  kind: 'liczbowe',
  id: '1.9-z1-a',
  title: 'Wynik z czasu klatki',
  prompt: `**Ile wynosi wynik z czasu klatki tej sesji?** Podaj z dwoma miejscami po przecinku.`,
  answer: ZF1,
  tolerance: 0.01,
  answerText: f2(ZF1),
  mistakes: [
    { value: D1, message: 'To odległość od średniej w ms. Wynik z mówi, ile odchyleń mieści się w tej odległości: podziel ją przez odchylenie.' },
    { value: T1.frame / T1.frameMean, message: 'To stosunek wartości do średniej, a nie odległość od średniej w odchyleniach.' },
  ],
  hints: [
    'Wynik z = (wartość − średnia) / odchylenie. Najpierw odległość od średniej.',
    `Odległość od średniej: ${num(T1.frame)} − ${num(T1.frameMean)} = ${num(D1, 2)} ms.`,
    `Wynik z = (${num(T1.frame)} − ${num(T1.frameMean)}) / ${num(T1.frameSd)} = ${num(D1, 2)} / ${num(T1.frameSd)} = ${f2(ZF1)}.`,
  ],
  solution: [`Odległość od średniej: ${num(T1.frame)} − ${num(T1.frameMean)} = ${num(D1, 2)} ms.`, `Wynik z: ${num(D1, 2)} / ${num(T1.frameSd)} = ${f2(ZF1)}.`],
  explanation: `Klatka leży ${f2(ZF1)} odchylenia nad średnią Warsztatu.`,
  samples: { correct: f2(ZF1), wrong: num(D1, 2) },
};

const stage2: NumericTask = {
  kind: 'liczbowe',
  id: '1.9-z1-b',
  title: 'Wynik z czasu ładowania',
  prompt: `**Ile wynosi wynik z czasu ładowania tej sesji?** Podaj z dwoma miejscami po przecinku.`,
  answer: ZL1,
  tolerance: 0.01,
  answerText: f2(ZL1),
  mistakes: [
    { value: D2, message: 'To odległość od średniej w sekundach. Podziel ją jeszcze przez odchylenie ładowań.' },
    { value: T1.load / T1.loadMean, message: 'To stosunek wartości do średniej, a nie odległość od średniej w odchyleniach.' },
  ],
  hints: [
    'Ten sam wzór co dla klatki, tylko średnia i odchylenie z kolumny ładowań.',
    `Odległość od średniej: ${num(T1.load)} − ${num(T1.loadMean)} = ${num(D2)} s.`,
    `Wynik z = (${num(T1.load)} − ${num(T1.loadMean)}) / ${num(T1.loadSd)} = ${num(D2)} / ${num(T1.loadSd)} = ${f2(ZL1)}.`,
  ],
  solution: [`Odległość od średniej: ${num(T1.load)} − ${num(T1.loadMean)} = ${num(D2)} s.`, `Wynik z: ${num(D2)} / ${num(T1.loadSd)} = ${f2(ZL1)}.`],
  explanation: `Ładowanie leży ${f2(ZL1)} odchylenia nad średnią.`,
  samples: { correct: f2(ZL1), wrong: num(D2) },
};

const stage3: ChoiceTask = {
  kind: 'wybor',
  id: '1.9-z1-c',
  title: 'Co bardziej nietypowe',
  prompt: 'Czasy ładowania mają długi prawy ogon, czasy klatki na jednym sprzęcie — kształt dzwonu. **Co w tej sesji było bardziej nietypowe?**',
  options: [
    {
      id: 'klatka',
      text: 'Klatka: ma większy wynik z, a przy długim ogonie wysokie wyniki z ładowań zdarzają się częściej niż w dzwonie, więc przewaga klatki jest jeszcze większa.',
      correct: true,
      why: `Tak. ${f2(ZF1)} > ${f2(ZL1)}, a do tego wynik z ładowania jest „tańszy”: w długim ogonie powyżej z = ${num(ZL1)} leży ok. ${pct1(loadAboveTruth(ZL1))} ładowań, w dzwonie powyżej z = ${num(ZF1)} tylko ${pct1(bellAboveTruth(ZF1))} klatek.`,
    },
    {
      id: 'ladowanie',
      text: `Ładowanie, bo ${num(T1.load)} s to ${krotnie(T1.load / T1.loadMean)} więcej niż średnia.`,
      correct: false,
      why: `Kusi, bo stosunek ${num(T1.load)} / ${num(T1.loadMean)} = ${num(T1.load / T1.loadMean)} wygląda na dużą liczbę. Ale stosunek do średniej pomija rozrzut kolumny: ładowania rozrzucają się szeroko (odchylenie ${num(T1.loadSd)} s), więc daleko od średniej nie znaczy rzadko.`,
    },
    {
      id: 'tak-samo',
      text: `Tak samo, bo oba wyniki z są około ${num(Math.round(ZL1))}.`,
      correct: false,
      why: 'Kusi, bo dwa wyniki z niewiele się różnią. Ale ta sama liczba odchyleń znaczy co innego w dzwonie i w kolumnie z długim ogonem: rzadkość wyniku z zależy od kształtu kolumny.',
    },
    {
      id: 'nie-da-sie',
      text: 'Nie da się porównać, bo to inne jednostki.',
      correct: false,
      why: 'Kusi, bo milisekund i sekund nie zestawia się wprost. Ale wynik z nie ma jednostki: po to właśnie jest standaryzacja.',
    },
  ],
  hints: [
    'Porównaj wyniki z, a potem pomyśl, w której kolumnie taki wynik z zdarza się częściej.',
    `W dzwonie powyżej z = ${num(Z_ALARM)} leży ok. ${fmtPct(bellAboveTruth(Z_ALARM))} wartości. Przy długim prawym ogonie wysokich wyników z jest więcej.`,
    `${f2(ZF1)} > ${f2(ZL1)}, a ogon ładowań dodatkowo osłabia wynik ${f2(ZL1)}: bardziej nietypowa jest klatka.`,
  ],
  explanation: `Klatka ma większy wynik z (${f2(ZF1)} wobec ${f2(ZL1)}), a ładowania mają długi ogon, w którym wyniki z około ${num(ZL1)} są częstsze niż w dzwonie. Oba argumenty wskazują klatkę.`,
  samples: { correct: ['klatka'], wrong: ['ladowanie'] },
};

const studyTask: CaseStudyTask = {
  kind: 'studium',
  id: '1.9-z1',
  title: 'Klatka czy ładowanie w Warsztacie',
  prompt: 'Porównaj nietypowość czasu klatki i czasu ładowania jednej sesji.',
  intro: `Sesja w Warsztacie, średni sprzęt. Czas klatki ${ms(T1.frame, 1)}; sesje w Warsztacie na tym sprzęcie mają średnio ${ms(T1.frameMean, 1)} przy odchyleniu ${ms(T1.frameSd, 1)}. Ładowanie trwało ${num(T1.load)} s; średnio ${num(T1.loadMean)} s, odchylenie ${num(T1.loadSd)} s.`,
  stages: [stage1, stage2, stage3],
  hints: [
    'Odległość od średniej podziel przez odchylenie swojej kolumny.',
    `${num(D1, 2)} / ${num(T1.frameSd)} oraz ${num(D2)} / ${num(T1.loadSd)}.`,
    `${f2(ZF1)} > ${f2(ZL1)}, a ogon ładowań dodatkowo osłabia wynik ${f2(ZL1)}.`,
  ],
  explanation: `Wynik z klatki ${f2(ZF1)}, ładowania ${f2(ZL1)}. Bardziej nietypowa była klatka, tym bardziej że wysokie wyniki z w kolumnie z długim ogonem nie są tak rzadkie jak w dzwonie.`,
};

// ───────────────────────────── 2. manipulacja ─────────────────────────────

interface ManipState {
  loads: number[];
  z: number[];
  thr: number;
}

const manipDemo: Demo<ManipState> = {
  params: [{ id: 'prog', label: 'Próg alarmu w wynikach z', kind: 'slider', min: MANIP.min, max: MANIP.max, step: MANIP.step, default: MANIP.def, format: (v) => f1(v) }],
  init(env) {
    const loads = drawLoads(N_BIG, dataForks(env.rng(STREAM_DATA)).loads);
    const thr = typeof env.params.prog === 'number' && Number.isFinite(env.params.prog) ? env.params.prog : MANIP.def;
    return { loads, z: Array.from(stdOf(loads).z), thr };
  },
  view(s): SceneSpec {
    const c = countAbove(s.z, s.thr);
    return panelsScene(
      TASK_CAM,
      [
        {
          key: 'L',
          values: s.z,
          lo: Z_AXIS.lo,
          hi: Z_AXIS.hi,
          bins: Z_AXIS.bins,
          title: `czas ładowania: ${ladowania(N_BIG)} po standaryzacji`,
          axisTitle: 'wynik z',
          ticks: zTicks(Z_AXIS.lo, Z_AXIS.hi),
          markers: [{ key: 'prog', v: s.thr, label: `próg z = ${f1(s.thr)}: ${pct1(c / s.z.length)}`, color: 'accent', tag: 'prog' }],
          above: s.thr,
        },
      ],
      'Próg alarmu dla czasu ładowania',
      'Słupki ponad progiem mają inny odcień niebieskiego.',
    );
  },
};

const manipCount = (s: ManipState): number => countAbove(s.z, s.thr);
const okCount = (c: number, n: number): boolean => c >= Math.round(MANIP.lo * n) && c <= Math.round(MANIP.hi * n);

/** Pierwsze dobre ustawienie przy ziarnie domyślnym (do `samples.correct`). */
function goodAtDefault(): number {
  const env = makeEnv(DEFAULT_SEED_1_9, {});
  const s = manipDemo.init(env);
  return MANIP_GRID.find((t) => okCount(countAbove(s.z, t), s.z.length)) ?? MANIP.max;
}

const manipTask: ManipulationTask = {
  kind: 'manipulacja',
  id: '1.9-z2',
  title: `Próg, który obejmuje ${fmtPct(TOP_SHARE)} ładowań`,
  prompt: `Ładowania mają długi prawy ogon. Zespół chce alarmu dla ok. ${fmtPct(TOP_SHARE)} najdłuższych ładowań. **Ustaw próg w wynikach z tak, żeby ponad nim było od ${pct1(MANIP.lo)} do ${pct1(MANIP.hi)} ładowań.**`,
  demo: manipDemo,
  check(state) {
    const s = state as ManipState;
    const c = manipCount(s);
    const n = s.z.length;
    const ok = okCount(c, n);
    const where = ok ? 'mieści się w pasie' : c > MANIP.hi * n ? `za dużo: pas kończy się na ${pct1(MANIP.hi)}` : `za mało: pas zaczyna się od ${pct1(MANIP.lo)}`;
    return { ok, status: `Ponad progiem: ${ladowania(c)} (${pct1(c / n)}) — ${where}.` };
  },
  hints: [
    `W dzwonie ${fmtPct(TOP_SHARE)} najwyższych wartości leży powyżej z ≈ ${num(BELL_Z_TOP)}. Ustaw tyle i odczytaj odsetek.`,
    'Przy długim prawym ogonie wysokie wyniki z zdarzają się częściej niż w dzwonie, więc próg trzeba przesunąć wyżej.',
    `Przesuwaj próg w prawo, aż odsetek ponad progiem spadnie do pasa. Zwykle dzieje się to przy z ≈ ${num(LOAD_Z_BAND, 1)}, daleko za ${num(BELL_Z_TOP)} z tablicy dzwonu; dokładnie ${fmtPct(TOP_SHARE)} ładowań wypada w okolicy z ≈ ${num(LOAD_Z_TOP, 1)}.`,
  ],
  explanation: `W świecie generatora ${fmtPct(TOP_SHARE)} najdłuższych ładowań zaczyna się przy z ≈ ${num(LOAD_Z_TOP, 1)}, a w dzwonie przy ${num(BELL_Z_TOP)}. Próg ${num(BELL_Z_TOP)} z tablicy dzwonu alarmowałby dla ok. ${pct1(loadAboveTruth(BELL_Z_TOP))} ładowań, kilka razy częściej, niż zakładano. Przy długim ogonie próg ustalaj z odsetka sesji (lekcja 1.8), a nie z tablicy dzwonu.`,
  samples: { correct: { prog: goodAtDefault() } as Params, wrong: { prog: MANIP.def } },
};

// ───────────────────────────── 3. liczbowe odwrotne ─────────────────────────────

const T3_ANS = T3.mean + T3.z * T3.sd;

const backTask: NumericTask = {
  kind: 'liczbowe',
  id: '1.9-z3',
  title: 'Próg z wyniku z na milisekundy',
  prompt: `Galeria, średni sprzęt: czas klatki średnio ${ms(T3.mean)}, odchylenie ${ms(T3.sd)}. Zespół ustawił próg alarmu na wynik z = ${num(T3.z)}.\n\n**Ile to milisekund?** Tę liczbę wpisze się do zapytania.`,
  unit: 'ms',
  answer: T3_ANS,
  tolerance: 0.05,
  answerText: ms(T3_ANS),
  mistakes: [
    { value: T3.z * T3.sd, message: 'To sama odległość od średniej. Próg leży o tyle nad średnią: dodaj ją.' },
    { value: T3.mean + T3.z, message: 'Wynik z to liczba odchyleń, a nie milisekund: pomnóż go przez odchylenie, zanim dodasz do średniej.' },
  ],
  hints: [
    'Odwróć wzór na wynik z: wartość = średnia + wynik z × odchylenie.',
    `Odległość progu od średniej: ${num(T3.z)} × ${num(T3.sd)} = ${num(T3.z * T3.sd)} ms.`,
    `Wartość = ${num(T3.mean)} + ${num(T3.z)} × ${num(T3.sd)} = ${num(T3_ANS)} ms: najpierw ${num(T3.z)} × ${num(T3.sd)} = ${num(T3.z * T3.sd)}, potem ${num(T3.mean)} + ${num(T3.z * T3.sd)} = ${num(T3_ANS)}.`,
  ],
  solution: [`Odległość od średniej: ${num(T3.z)} × ${num(T3.sd)} = ${num(T3.z * T3.sd)} ms.`, `Próg: ${num(T3.mean)} + ${num(T3.z * T3.sd)} = ${ms(T3_ANS)}.`],
  explanation: `Próg to ${ms(T3_ANS)}: średnia plus ${num(T3.z)} odchylenia. W zapytaniu: \`WHERE czas_klatki_ms > ${String(T3_ANS)}\`.`,
  samples: { correct: num(T3_ANS), wrong: num(T3.mean + T3.z) },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const T4_THR = BELL_MS + T4.zThr * BELL_SD;

const findTask: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '1.9-z4',
  title: 'Raport alarmów z Areny',
  prompt: 'Wskaż zdania z błędem.',
  context: `Alarmy w Arenie liczone są na wynikach z. Czas klatki na średnim sprzęcie: ${ms(BELL_MS)} ± ${ms(BELL_SD)}, kształt dzwonu. Czas ładowania: długi prawy ogon.`,
  segments: [
    {
      id: 's1',
      text: `Sesja ${fmtInt(T4.session)} ma wynik z czasu klatki ${num(T4.zFrame)}, więc to jedna z najgorszych sesji dnia.`,
      isError: true,
      why: 'Ujemny wynik z znaczy wartość poniżej średniej. Krótsza klatka to szybsza gra: ta sesja jest jedną z najlepszych, a nie najgorszych.',
    },
    {
      id: 's2',
      text: `Jej ładowanie ma wynik z +${num(T4.zLoad)} — tak długich ładowań jest ok. ${pct1(bellAboveTruth(T4.zLoad))}, jak w dzwonie.`,
      isError: true,
      why: `Odsetek ${pct1(bellAboveTruth(T4.zLoad))} pochodzi z tablicy dzwonu. Ładowania mają długi ogon: powyżej z = ${num(T4.zLoad)} jest ich ok. ${pct1(loadAboveTruth(T4.zLoad))}.`,
    },
    { id: 's3', text: 'Po standaryzacji średnia każdej kolumny wynosi 0, a odchylenie 1.', isError: false, why: 'Dobrze: tak działa standaryzacja, w każdej kolumnie, niezależnie od kształtu.' },
    {
      id: 's4',
      text: `Próg z = ${num(T4.zThr)} dla klatki to ${ms(T4_THR)}.`,
      isError: false,
      why: `Dobrze: ${num(BELL_MS)} + ${num(T4.zThr)} × ${num(BELL_SD)} = ${num(T4_THR)} ms.`,
    },
  ],
  correctReasoning: `Znak wyniku z mówi o kierunku: minus przy czasie klatki to sesja szybsza od średniej. Rzadkość wyniku z zależy od kształtu kolumny: przy długim ogonie ładowań powyżej z = ${num(T4.zLoad)} leży ok. ${pct1(loadAboveTruth(T4.zLoad))}, a nie ${pct1(bellAboveTruth(T4.zLoad))}. Średnia 0 i odchylenie 1 po standaryzacji oraz próg ${num(BELL_MS)} + ${num(T4.zThr)} × ${num(BELL_SD)} = ${num(T4_THR)} ms są w porządku.`,
  hints: [
    'Co znaczy minus przy wyniku z czasu klatki? Czy krótsza klatka to gorsza gra?',
    'Sprawdź kształt kolumny ładowań. Czy odsetek z tablicy dzwonu do niej pasuje?',
    `Pierwsze zdanie: minus to klatka krótsza od średniej, czyli szybsza. Drugie: przy długim ogonie powyżej z = ${num(T4.zLoad)} jest ok. ${pct1(loadAboveTruth(T4.zLoad))} ładowań. Czwarte: ${num(BELL_MS)} + ${num(T4.zThr)} × ${num(BELL_SD)} = ${num(T4_THR)} ms, dobrze.`,
  ],
  explanation: 'Błędne są pierwsze dwa zdania. Wynik z ma znak (kierunek) i wielkość (odległość w odchyleniach), ale nie mówi, jak rzadka jest wartość, dopóki nie znasz kształtu kolumny.',
  samples: { correct: ['s1', 's2'], wrong: ['s1'] },
};

// ───────────────────────────── 5. wybór: grupa odniesienia ─────────────────────────────

const ALL_MEAN = MIX_TRUTH.mean;
const ALL_SD = MIX_TRUTH.totalSd;
const Z_ALL = (TRAP2_MS - ALL_MEAN) / ALL_SD;
const Z_STRONG = (TRAP2_MS - STRONG_MS) / MIX_SD;

const groupTask: ChoiceTask = {
  kind: 'wybor',
  id: '1.9-z5',
  title: 'Z kim porównać sesję',
  prompt: `Sesja na mocnym sprzęcie w Arenie ma klatkę ${ms(TRAP2_MS)}. Detektor porównuje ją z całą Areną (${num(ALL_MEAN, 1)} ± ${ms(ALL_SD)}) i nie alarmuje. **Co zrobić?**`,
  options: [
    {
      id: 'mocny',
      text: `Porównać z sesjami na tym samym sprzęcie (${num(STRONG_MS)} ± ${ms(MIX_SD)}): wynik z = ${f1(Z_STRONG)}, sesja jest nietypowo wolna jak na mocny sprzęt.`,
      correct: true,
      why: `Tak: (${num(TRAP2_MS)} − ${num(STRONG_MS)}) / ${num(MIX_SD)} = ${f1(Z_STRONG)}. Grupą odniesienia powinny być sesje podobne: ta sama strefa i ten sam sprzęt.`,
    },
    {
      id: 'nic',
      text: `Nic: wynik z ${f2(Z_ALL)} to norma.`,
      correct: false,
      why: `Kusi, bo ${f2(Z_ALL)} to prawie dokładnie średnia. Ale cała Arena to mieszanka słabego i mocnego sprzętu (lekcja 1.7): ma dwa garby, a jej średnia leży między nimi, tam, gdzie sesji jest niewiele.`,
    },
    {
      id: 'prog-0',
      text: 'Obniżyć próg dla całej Areny do z = 0.',
      correct: false,
      why: `Kusi, bo wtedy ta sesja wpadnie w alarm. Ale z = 0 to średnia: alarm włączy się dla każdej sesji wolniejszej od średniej, w Arenie dla ok. ${fmtPct(MIX_ABOVE_MEAN)} sesji, prawie całego słabego sprzętu.`,
    },
    {
      id: 'srednia-z',
      text: 'Uśrednić wyniki z liczone względem obu grup.',
      correct: false,
      why: 'Kusi, bo wygląda na kompromis. Ale to dwie różne skale (inne średnie i odchylenia); ich średnia nie odpowiada żadnej grupie sesji.',
    },
  ],
  hints: ['Do kogo porównujesz tę sesję? Czy cała Arena to grupa podobnych sesji?', `Mocny sprzęt w Arenie ma ${num(STRONG_MS)} ± ${ms(MIX_SD)}.`, `(${num(TRAP2_MS)} − ${num(STRONG_MS)}) / ${num(MIX_SD)} = ${f1(Z_STRONG)}: względem swojego sprzętu sesja jest nietypowa.`],
  explanation: `Wynik z zależy od grupy odniesienia. Względem całej Areny wychodzi ${f2(Z_ALL)}, względem mocnego sprzętu ${f1(Z_STRONG)}. Porównuj sesję z sesjami podobnymi; w zapytaniu: okno \`PARTITION BY strefa, klasa_sprzetu\`.`,
  samples: { correct: ['mocny'], wrong: ['nic'] },
};

export const tasks: Task[] = [studyTask, manipTask, backTask, findTask, groupTask];
