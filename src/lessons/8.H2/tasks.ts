/**
 * Lekcja 8.H2 — zadania: trzy stałe (fabryki szablonu karty) + predykcja na scenie i dobór metody.
 * Liczby z danych zadań liczone tutaj (żadnych wyników na sztywno).
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { SIM_STREAM, bandFromPx, breakAssumptionTask, byHandTask, findErrorTask, flatCamera, stepOf, type FixedTasks } from '../../engine/testCard';
import type { Demo, LabelItem, MethodTask, PredictTask, Task, Vec3 } from '../../engine/types';
import { clarkEvans } from '../../stats/htest';
import { boxVolume } from '../../world';
import {
  ALPHA,
  C3,
  DEFAULT_SEED_H2,
  DUP_THRESHOLD,
  DUP_VALUES,
  DUP_WORLDS,
  FORMULA,
  PAIR_MAX,
  POINTS,
  SIM_RESAMPLES,
  STREAM_CLOSE,
  STREAM_DUPLICATES,
  TABLES,
  TUNEL,
  TUNEL_POINTS,
  TUNEL_Z,
  VOLUME,
  WARSZTAT,
  ceTest,
  CLOSE_WORLDS,
  chanceClose,
  duplicateRates,
  formulaFor,
  lessonData,
  meanOf,
  neighbours,
  nullMeans,
} from './model';
import { VIEW_OBLIQUE, fitScale, projector, zoneActors } from './scene';

const r1 = (x: number): number => Math.round(x * 10) / 10;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

// ───────────────────────────── stałe 1: policz R ręcznie (Tunel) ─────────────────────────────

const tunelVolume = boxVolume(TUNEL);
const tunelDims = [0, 1, 2].map((k) => fmtInt(TUNEL.max[k] - TUNEL.min[k])).join(' × ');
const t1 = clarkEvans(TUNEL_POINTS, tunelVolume);
const ft = formulaFor(TUNEL_POINTS.length, tunelVolume);
const tDist = TUNEL_Z.map((z, i) => Math.min(...TUNEL_Z.filter((_, j) => j !== i).map((w) => Math.abs(w - z))));
const tSum = tDist.reduce((a, b) => a + r1(b), 0);
const tMean = tSum / tDist.length;
const sortedZ = [...TUNEL_Z].sort((a, b) => a - b);
const nextGaps = sortedZ.slice(1).map((z, i) => z - sortedZ[i]);
const nextMean = nextGaps.reduce((a, b) => a + b, 0) / nextGaps.length;
const tExpected = r3(C3) / r3(ft.cbrtDensity);

const byHand = byHandTask({
  id: '8.H2-z1',
  title: 'R w Tunelu',
  prompt: `W Tunelu (${tunelDims} = ${fmtInt(tunelVolume)} m³) ${fmtInt(TUNEL_Z.length)} przycięć leży na osi tunelu (x = ${fmtInt(TUNEL_POINTS[0][0])}, y = ${fmtInt(TUNEL_POINTS[0][1])}) w z = ${TUNEL_Z.map((z) => fmtNum(z, 1)).join('; ')}. Policz R według wzoru Clarka–Evansa dla 3D.`,
  result: t1,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `Odległości do najbliższego sąsiada (w obie strony osi): ${tDist.map((d) => fmtNum(d, 1)).join('; ')} m.`,
    `Suma = ${tDist.map((d) => fmtNum(d, 1)).join(' + ')} = ${fmtNum(tSum, 1)} m; średnia = ${fmtNum(tSum, 1)} / ${fmtInt(tDist.length)} = ${fmtNum(tMean, 2)} m.`,
    `Gęstość = ${fmtInt(TUNEL_Z.length)} / ${fmtInt(tunelVolume)} = ${fmtFixed(ft.density, 3)} na m³ — ta sama co w Warsztacie, więc oczekiwana = ${fmtFixed(C3, 3)} / ${fmtFixed(ft.cbrtDensity, 3)} = ${fmtFixed(tExpected, 3)} m.`,
    `R = ${fmtNum(tMean, 2)} / ${fmtFixed(tExpected, 3)} = ${fmtFixed(r3(tMean) / tExpected, 2)}.`,
  ],
  mistakes: [
    { value: nextMean / ft.expected, message: 'To odległości tylko do następnego punktu w kolejności. Dla każdego punktu szukamy najbliższego sąsiada w obie strony — skrajne i środkowe punkty też.' },
    { value: ft.expected / tMean, message: 'Iloraz jest odwrócony: R = średnia zaobserwowana / oczekiwana, nie odwrotnie.' },
  ],
  hints: [
    'Dla każdego punktu szukaj najbliższego sąsiada, nie następnego w kolejności.',
    `Średnia odległość wynosi ${fmtNum(tMean, 2)} m; gęstość jest taka sama jak w Warsztacie (krok 3).`,
    `R = ${fmtNum(tMean, 2)} / ${fmtFixed(tExpected, 3)} = ${fmtFixed(r3(tMean) / tExpected, 2)}.`,
  ],
  explanation: `R = ${fmtFixed(t1.statistic, 2)} wygląda na silne skupienie, ale przy ${fmtInt(TUNEL_Z.length)} punktach w wąskim tunelu (${tunelDims} m) ściany dominują, a punkty leżą na jednej linii: liczba jest ćwiczeniem, nie wnioskiem (p ze wzoru ${fmtP(t1.pValue)} dwustronnie, ale założenie o kilkunastu zdarzeniach i braku ścian nie stoi).`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const main = ceTest(lessonData());
const mainSims = nullMeans(POINTS.length, WARSZTAT, makeEnv(DEFAULT_SEED_H2, {}).rng(SIM_STREAM), SIM_RESAMPLES);
const mainObs = stepOf(main, 'observedMean');
const mainSimP = (Array.from(mainSims).filter((v) => v <= mainObs + 1e-9).length + 1) / (SIM_RESAMPLES + 1);
const mainRsim = r3(mainObs) / r3(meanOf(mainSims));

const findError = findErrorTask({
  id: '8.H2-z2',
  context: `Notatka analityka po teście najbliższego sąsiada dla ${fmtInt(POINTS.length)} przenikań w Warsztacie.`,
  segments: [
    {
      text: `R = ${fmtFixed(r3(mainObs) / r3(FORMULA.expected), 2)} według wzoru, więc skupienie jest słabe.`,
      isError: true,
      why: `Wzór nie zna ścian i zaniża oczekiwaną odległość (${fmtFixed(r3(FORMULA.expected), 3)} m zamiast ${fmtFixed(r3(meanOf(mainSims)), 3)} m z symulacji), więc R ze wzoru wygląda łagodniej, niż jest naprawdę. Względem symulacji w tej samej bryle R = ${fmtFixed(mainRsim, 2)}, p z symulacji ${fmtFixed(mainSimP, 3)} — skupienie jest wyraźne.`,
    },
    { text: 'Odległości liczyłem w 3D, nie w rzucie z góry.', isError: false, why: 'Dobrze: rzut z góry skleja zdarzenia leżące jedno nad drugim i rozdziela te, które różnią się tylko wysokością.' },
    { text: 'Klient czasem wysyła zdarzenie dwa razy — nie usuwałem duplikatów, to też dane.', isError: true, why: 'Duplikat to sąsiad w odległości 0: dwa zapisy jednego zdarzenia udają parę i zaniżają średnią.' },
    { text: `Porównałem wynik z ${fmtInt(SIM_RESAMPLES)} rozsianiami w tej samej bryle.`, isError: false, why: 'Dobrze: symulacja w tej samej bryle zawiera ściany, więc porównanie jest uczciwe.' },
  ],
  correctReasoning: 'Wzór bez ścian zaniża skupienie — odniesieniem jest symulacja w tej samej bryle. Duplikaty trzeba usunąć przed testem, bo każdy daje odległość 0. Odległości w 3D i porównanie z symulacją są w porządku.',
  hints: ['Co wzór wie o ścianach Warsztatu?', 'Co duplikat robi z odległością do najbliższego sąsiada?', 'Błędne są zdania o „słabym skupieniu” i o duplikatach.'],
  explanation: 'Dwa typowe skróty: czytanie R ze wzoru, który nie zna ścian, i zostawienie podwójnych zapisów, które udają pary.',
});

// ───────────────────────────── stałe 3: złam niezależność (duplikaty) ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.H2-z3',
  title: 'Duplikaty udają pary',
  prompt: `Zdarzenia są czysto losowe, ale część z ${fmtInt(POINTS.length)} zapisów to duplikaty — klient wysłał to samo zdarzenie drugi raz. Suwak ustawia liczbę duplikatów. Test: symulacja w bryle Warsztatu, jednostronnie ${fmtPct(ALPHA)}. Znajdź **najmniejszą** liczbę duplikatów, przy której test fałszywie ogłasza skupienie w ponad ${fmtPct(DUP_THRESHOLD)} światów.`,
  param: { id: 'duplikaty', label: 'duplikaty', values: DUP_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => duplicateRates(env.rng(STREAM_DUPLICATES)),
  threshold: DUP_THRESHOLD,
  pick: 'smallest',
  expected: DUP_VALUES[2],
  worlds: DUP_WORLDS,
  rateName: 'fałszywe alarmy „skupione”',
  hints: [
    `Bez duplikatów test alarmuje w ok. ${fmtPct(ALPHA)} światów — tak ma być.`,
    `Każdy duplikat to dwie odległości 0 w średniej z ${fmtInt(POINTS.length)} odległości.`,
    `Przejście przez próg leży między ${fmtInt(DUP_VALUES[1])} a ${fmtInt(DUP_VALUES[2])} duplikatami.`,
  ],
  explanation: `Duplikat daje dwa zdarzenia w odległości 0 od siebie, więc średnia odległość spada o kilka procent na każdy duplikat — tyle, ile przy ${fmtInt(POINTS.length)} zdarzeniach wystarczy do fałszywego alarmu. Test zakłada niezależne zdarzenia; przed liczeniem usuń podwójne zapisy (np. po identyfikatorze zdarzenia albo po tej samej sesji, chwili i miejscu).`,
});

// ───────────────────────────── predykcja: bliskie pary przy przypadku ─────────────────────────────

export const Z4_ID = '8.H2-z4';
const AREA = SCENE_AREA.zadania;
const CAM = flatCamera(20, 15, [0, 0, 0]);
const FRAME = bandFromPx(20, 604, 70, 450, CAM, AREA);
const TITLE = bandFromPx(16, 17, 18, 19, CAM, AREA);
const NOTE = bandFromPx(16, 17, 40, 41, CAM, AREA);
const SCALE = fitScale(FRAME, WARSZTAT, [VIEW_OBLIQUE]);
const DATA_NN = neighbours(POINTS);
const ballVol = (4 / 3) * Math.PI * PAIR_MAX ** 3;

interface CloseState {
  chance: number;
}

const closeDemo: Demo<CloseState> = {
  params: [],
  init: (env) => ({ chance: chanceClose(env.rng(STREAM_CLOSE)) }),
  view: (s, env) => {
    const answered = env.answers[Z4_ID] !== undefined;
    const proj = projector(FRAME, WARSZTAT, VIEW_OBLIQUE, SCALE);
    const actors = zoneActors({ id: 'z4', box: WARSZTAT, proj, scale: SCALE, points: POINTS as Vec3[], nb: DATA_NN.nb, dist: DATA_NN.dist, tables: TABLES, ballSize: 0.18 });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `dane: ${fmtInt(DATA_NN.close)} z ${fmtInt(POINTS.length)} ma sąsiada bliżej niż ${fmtNum(PAIR_MAX)} m`, style: 'title', anchor: 'left' },
      { key: 'notka', pos: [NOTE.x0, NOTE.y1, 0], text: answered ? `przypadek (${fmtInt(CLOSE_WORLDS)} rozsiań): średnio ${fmtFixed(s.chance, 1)}` : 'pomarańczowe odcinki: bliżej niż próg', style: 'muted', anchor: 'left' },
    ];
    actors.push({ kind: 'labels', id: 'z4-podpisy', items: labels });
    return { camera: CAM, actors, caption: 'Dane z kroków: odcinki do najbliższego sąsiada, pomarańczowe — bliskie pary.' };
  },
};

const predictClose: PredictTask = {
  kind: 'predykcja',
  id: Z4_ID,
  title: 'Ile bliskich par daje przypadek?',
  prompt: `W danych ${fmtInt(DATA_NN.close)} z ${fmtInt(POINTS.length)} błędów ma sąsiada bliżej niż ${fmtNum(PAIR_MAX)} m. Ile średnio byłoby takich zdarzeń, gdyby ${fmtInt(POINTS.length)} błędów rozsiać czysto losowo w Warsztacie?`,
  input: { type: 'number', min: 0, max: POINTS.length, step: 1 },
  hints: [
    'Przypadek też tworzy bliskie pary — pytanie, jak często.',
    `Kula o promieniu ${fmtNum(PAIR_MAX)} m ma objętość ${fmtFixed(ballVol, 3)} m³, a na jedno zdarzenie przypada ${fmtNum(VOLUME / POINTS.length, 1)} m³.`,
    `Szansa na sąsiada w takiej kuli ≈ gęstość × objętość kuli = ${fmtFixed(FORMULA.density, 3)} × ${fmtFixed(ballVol, 3)} = ${fmtFixed(r3(FORMULA.density) * r3(ballVol), 3)} (przybliżenie dla małych szans); ${fmtInt(POINTS.length)} × ${fmtFixed(r3(FORMULA.density) * r3(ballVol), 3)} = ${fmtNum(POINTS.length * r3(r3(FORMULA.density) * r3(ballVol)), 1)}, a ściany obniżają to jeszcze trochę.`,
  ],
  explanation: 'Przypadek tworzy bliskie pary, ale rzadko: przy losowym rozsianiu tylko kilka procent zdarzeń ma sąsiada tak blisko. Iloraz „bliskie pary w danych / przy przypadku” to inna, czytelniejsza wielkość efektu niż R.',
  reveal: (answer, state) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const chance = (state as CloseState).chance;
    const truthText = `w ${fmtInt(CLOSE_WORLDS)} rozsianiach średnio ${fmtFixed(chance, 1)} zdarzenia (${fmtPct(chance / POINTS.length, 1)})`;
    const ratio = `${fmtInt(DATA_NN.close)} to ${krotnie(DATA_NN.close / chance)} więcej`;
    if (a >= 1 && a <= 3) return { truthText, verdict: 'trafione', comment: `Tak: przypadek tworzy bliskie pary, ale rzadko — ${ratio}.` };
    if (a > 3 && a <= 5) return { truthText, verdict: 'blisko', comment: `Dobry kierunek, ale przypadek daje ich jeszcze mniej — ${ratio}.` };
    if (a < 1) return { truthText, verdict: 'daleko', comment: `Przypadek nie znaczy „daleko od siebie”: losowe rozsianie też tworzy bliskie pary, tylko rzadko — ${ratio}.` };
    return { truthText, verdict: 'daleko', comment: `Przypadek tworzy pary znacznie rzadziej, niż się wydaje — ${ratio}.` };
  },
  demo: closeDemo,
  samples: { correct: 2, wrong: 7 },
};

// ───────────────────────────── dobór metody ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.H2-z5',
  title: 'Która metoda do którego pytania?',
  prompt: 'Dobierz metodę do każdego pytania o zdarzenia w przestrzeni.',
  options: [
    { id: 'h2', label: 'test najbliższego sąsiada (8.H2)' },
    { id: 'h1', label: 'test zliczeń w komórkach (8.H1)' },
    { id: 'h3', label: 'funkcja K (8.H3)' },
    { id: 'h6', label: 'porównanie map (8.H6)' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy teleporty lądują parami, tuż obok siebie?', correct: 'h2', why: 'Pary „tuż obok” to najmniejsza skala — odległość do najbliższego sąsiada widzi ją wprost.' },
    { id: 'b', text: 'Czy przycięcia rozkładają się jednakowo na całą Arenę?', correct: 'h1', why: 'Pytanie o cały układ w skali komórki: test zliczeń porównuje wariancję liczebności ze średnią.' },
    { id: 'c', text: `Do jakiej odległości błędy się skupiają: ${fmtNum(0.5, 1)} m czy ${fmtInt(3)} m?`, correct: 'h3', why: 'Pytanie o skalę: funkcja K patrzy na wszystkie promienie naraz.' },
    { id: 'd', text: 'Czy po nowym buildzie błędy przeniosły się w inne miejsce Warsztatu?', correct: 'h6', why: 'Dwie grupy zdarzeń (przed i po) — porównujemy mapy, tasując całe sesje.' },
  ],
  hints: ['Rozróżnij pytania o jeden układ i o dwie grupy.', 'Skala: najbliższy sąsiad, jedna komórka czy wszystkie odległości?', 'Pary — 8.H2; jednakowo — 8.H1; skala — 8.H3; przed i po — 8.H6.'],
  explanation: 'Najbliższy sąsiad pyta o najmniejszą skalę, test zliczeń — o skalę komórki, funkcja K — o wszystkie skale, a porównanie map — czy dwie grupy zdarzeń leżą w innych miejscach.',
  samples: { correct: { a: 'h2', b: 'h1', c: 'h3', d: 'h6' }, wrong: { a: 'h1', b: 'h2', c: 'h3', d: 'h6' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictClose, method];
export const TASK_ORDER = ['8.H2-z1', '8.H2-z2', '8.H2-z3', Z4_ID, '8.H2-z5'];
