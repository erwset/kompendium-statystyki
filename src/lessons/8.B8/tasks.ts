/**
 * Lekcja 8.B8 — zadania: trzy stałe (fabryki szablonu karty) + predykcja granicy i dobór metody.
 * Liczby liczone tutaj z danych zadań (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { BlockItem, MethodTask, PredictTask, Task } from '../../engine/types';
import { linearScale } from '../../engine/scales';
import { median } from '../../stats/describe';
import {
  ALPHA, BUILDS, C_APPROX, FRAME_SESSIONS, FRAME_THRESHOLD, FRAME_VALUES, FRAME_WORLDS, STREAM_FRAMES, countAtMost, critical, frameAlarmRates, ksResult,
  ksScan, lessonData, nullPmf, tailProb,
} from './model';

// ───────────────────────────── stałe 1: policz D ręcznie ─────────────────────────────

const Z1_BEFORE = [14, 15, 17, 18, 21];
const Z1_AFTER = [16, 19, 20, 22, 23];
const z1 = ksResult(Z1_BEFORE, Z1_AFTER);
const z1s = ksScan(Z1_BEFORE, Z1_AFTER);
const z1n = Z1_BEFORE.length;
const z1loc = z1s.locations[0];
const z1i = z1s.points.find((p) => p.x === z1loc)!;
const list = (xs: number[]): string => xs.map((x) => fmtNum(x)).join(', ');
const z1gaps = z1s.points.map((p) => `przy ${fmtNum(p.x)} ms: ${fmtNum(p.i / z1n, 1)} − ${fmtNum(p.j / z1n, 1)} = ${fmtNum((p.i - p.j) / z1n, 1)}`);
const z1sessions = z1i.i - z1i.j;
const z1median = median(Z1_AFTER) - median(Z1_BEFORE);
const z1dNext = (z1s.gap + z1n) / (z1n * z1n);
const z1second = Math.max(...z1s.points.map((p) => Math.abs(p.i - p.j)).filter((g) => g * z1n < z1s.gap)) / z1n;

const byHand = byHandTask({
  id: '8.B8-z1',
  prompt: `Przed: ${list(Z1_BEFORE)} ms. Po: ${list(Z1_AFTER)} ms. Ile wynosi D — największy odstęp schodków (odsetek sesji ≤ x przed minus odsetek po, bez znaku)?`,
  result: z1,
  digits: 1,
  tolerance: 0.05,
  solution: [
    'Przy każdej wartości z obu grup liczymy odstęp = odsetek ≤ x przed − odsetek ≤ x po.',
    `${z1gaps.join('; ')}.`,
    `Największy odstęp bez znaku: D = ${fmtNum(z1.statistic, 1)} (przy ${fmtNum(z1loc)} ms).`,
  ],
  mistakes: [
    { value: z1second, message: 'To odstęp z jednego miejsca, nie największy. Sprawdź wszystkie wartości z OBU grup.' },
    { value: z1sessions, message: 'To liczba sesji albo różnica w ms. D to różnica odsetków — liczba od 0 do 1: podziel liczbę sesji przez liczebność grupy.' },
  ],
  hints: [
    'Przy każdej wartości policz odsetek sesji ≤ x w obu grupach.',
    `Przy ${fmtNum(z1loc)} ms: przed ${fmtInt(z1i.i)} z ${fmtInt(z1n)}, po ${fmtInt(z1i.j)} z ${fmtInt(z1n)}.`,
    `${fmtNum(z1i.i / z1n, 1)} − ${fmtNum(z1i.j / z1n, 1)} = ${fmtNum(z1.statistic, 1)}; w innych miejscach odstęp jest mniejszy.`,
  ],
  explanation: `Wartość p (dokładnie) = ${fmtP(z1.pValue)}: przy ${fmtInt(z1n)} + ${fmtInt(z1n)} sesjach nawet ${fmtNum(z1.statistic, 1)} to za mało. D = ${fmtNum(z1dNext, 1)} dałoby p = ${fmtP(tailProb(z1n, z1n, z1s.gap + z1n))}; granica ${fmtPct(ALPHA)} to dopiero ${fmtFixed(critical(z1n, z1n).d, 1)} — wszystkie sesje jednej grupy krótsze od wszystkich sesji drugiej. Różnica median (${fmtNum(z1median)} ms) to inna miara.`,
});

// ───────────────────────────── predykcja: granica a liczba sesji ─────────────────────────────

const P_N = 20;
const P_FACTOR = 4;
const P_VALUES = [20, 50, 80, 100, 200];
const approx = (n: number): number => C_APPROX * Math.sqrt(2 / n);
const P_DOMAIN: [number, number] = [0, 0.7];

interface NullView {
  n: number;
  pmf: Array<{ x: number; p: number }>;
}

const predictLimit: PredictTask = {
  kind: 'predykcja',
  id: '8.B8-z2',
  title: 'Granica a liczba sesji',
  prompt: `Granica ${fmtPct(ALPHA)} dla D przy ${fmtInt(P_N)} + ${fmtInt(P_N)} sesjach (dane bez remisów) to ${fmtFixed(critical(P_N, P_N).d, 2)}. **Jak zmieni się granica, gdy sesji będzie ${krotnie(P_FACTOR)} więcej (${fmtInt(P_N * P_FACTOR)} + ${fmtInt(P_N * P_FACTOR)})?** Scena pokazuje rozkład D w świecie bez efektu; suwak zmienia liczbę sesji.`,
  input: {
    type: 'choice',
    options: [
      { id: 'stala', text: 'nie zmienia się' },
      { id: 'polowa', text: 'maleje mniej więcej o połowę' },
      { id: 'czwarta', text: `maleje mniej więcej ${krotnie(P_FACTOR)}` },
      { id: 'rosnie', text: 'rośnie' },
    ],
  },
  hints: [
    'W błędzie standardowym liczebność stoi pod pierwiastkiem (zob. 6.2).',
    `Pierwiastek z ${fmtInt(P_FACTOR)} to ${fmtInt(Math.sqrt(P_FACTOR))}.`,
    `granica ≈ ${fmtNum(C_APPROX, 2)} × pierwiastek z (1 / sesje w grupie + 1 / sesje w grupie): ${fmtFixed(approx(P_N), 2)} przy ${fmtInt(P_N)}, ${fmtFixed(approx(P_N * P_FACTOR), 2)} przy ${fmtInt(P_N * P_FACTOR)}.`,
  ],
  explanation: `Granica ≈ ${fmtNum(C_APPROX, 2)} × pierwiastek z (1 / sesje w grupie + 1 / sesje w grupie): ${fmtFixed(approx(P_N), 2)} → ${fmtFixed(approx(P_N * P_FACTOR), 2)}; dokładnie ${fmtFixed(critical(P_N, P_N).d, 2)} → ${fmtFixed(critical(P_N * P_FACTOR, P_N * P_FACTOR).d, 3)}. Liczba sesji stoi pod pierwiastkiem, więc ${krotnie(P_FACTOR)} więcej sesji zmniejsza granicę ${krotnie(Math.sqrt(P_FACTOR))}.`,
  reveal: (answer) => {
    const ok = answer === 'polowa';
    const comment = ok
      ? `Tak: ${fmtFixed(critical(P_N, P_N).d, 2)} → ${fmtFixed(critical(P_N * P_FACTOR, P_N * P_FACTOR).d, 3)}. Pierwiastek z ${fmtInt(P_FACTOR)} to ${fmtInt(Math.sqrt(P_FACTOR))}.`
      : answer === 'czwarta'
        ? 'Kusi, bo danych jest cztery razy więcej. Ale przypadkowy rozjazd schodków maleje jak pierwiastek z liczby sesji, nie liniowo.'
        : answer === 'stala'
          ? 'Granica nie jest stałą z tablicy: zależy od liczby sesji, bo przy większych próbach schodki z tego samego rozkładu rozjeżdżają się mniej.'
          : 'Więcej sesji to mniej przypadkowego rozjazdu schodków, więc granica spada, a nie rośnie.';
    return { truthText: 'maleje mniej więcej o połowę', verdict: ok ? 'trafione' : 'daleko', comment };
  },
  demo: {
    params: [{ id: 'n', label: 'sesji w każdej grupie', kind: 'slider', default: P_N, values: P_VALUES, format: (v) => fmtInt(v) }],
    init: (env): NullView => {
      const n = Number(env.params.n);
      return { n, pmf: nullPmf(n, n) };
    },
    view: (s: NullView) => {
      const x = linearScale(P_DOMAIN, [-9.5, 9.5]);
      const peak = Math.max(...s.pmf.map((e) => e.p));
      const w = Math.max(0.05, (x(1 / s.n) - x(0)) * 0.8);
      const items: BlockItem[] = s.pmf.filter((e) => e.x <= P_DOMAIN[1]).map((e, i) => {
        const h = Math.max((e.p / peak) * 5, 0.001);
        return { key: `b${i}`, pos: [x(e.x), -2.6 + h / 2, 0], size: [w, h, 0.05], color: 'blueSoft' };
      });
      return {
        camera: flatCamera(21, 10, [0, 0, 0]),
        actors: [
          { kind: 'blocks', id: 'z2-bars', shape: 'box', items },
          { kind: 'axis', id: 'z2-axis', from: [-9.5, -2.6, 0], to: [9.5, -2.6, 0], ticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7].map((v) => ({ t: (v - P_DOMAIN[0]) / (P_DOMAIN[1] - P_DOMAIN[0]), label: fmtNum(v, 1) })), title: 'D w świecie bez efektu' },
          { kind: 'labels', id: 'z2-labels', items: [{ key: 't', pos: [-9.5, 3.6, 0], text: `${fmtInt(s.n)} + ${fmtInt(s.n)} sesji, dane bez remisów`, style: 'title', anchor: 'left', keepLit: true }] },
        ],
        caption: 'Szanse kolejnych wartości D, gdy obie grupy pochodzą z tego samego rozkładu.',
      };
    },
  },
  samples: { correct: 'polowa', wrong: 'czwarta' },
};

// ───────────────────────────── stałe 3: złam założenie (klatki) ─────────────────────────────

const frames = (v: number): string => fmtCount(v, 'klatka', 'klatki', 'klatek');

const breakAssumption = breakAssumptionTask({
  id: '8.B8-z3',
  prompt: `Świat bez różnicy buildów: ${fmtInt(FRAME_SESSIONS)} + ${fmtInt(FRAME_SESSIONS)} sesji, KS liczony na wszystkich klatkach jak na niezależnych wartościach. Znajdź **najmniejszą** liczbę klatek na sesję, przy której KS ogłasza fałszywy alarm w ponad ${fmtPct(FRAME_THRESHOLD)} światów.`,
  param: { id: 'klatki', label: 'klatek na sesję', values: FRAME_VALUES, format: frames },
  rates: (env) => frameAlarmRates(env.rng(STREAM_FRAMES), FRAME_WORLDS),
  threshold: FRAME_THRESHOLD,
  pick: 'smallest',
  expected: FRAME_VALUES[3],
  worlds: FRAME_WORLDS,
  rateName: 'fałszywe alarmy',
  hints: [
    `Przy ${fmtCountCase(FRAME_VALUES[0], 'klatce', 'klatkach')} na sesję założenie jest spełnione — odsetek nie przekracza ${fmtPct(ALPHA)}.`,
    'Klatki jednej sesji niosą tę samą „niespodziankę” poziomu sesji; im więcej klatek, tym bardziej test się myli.',
    `Przejście przez próg leży między ${fmtInt(FRAME_VALUES[2])} a ${fmtInt(FRAME_VALUES[3])} klatkami.`,
  ],
  explanation: 'Test zakłada niezależne wartości. Klatki jednej sesji przesuwają się razem z poziomem sesji, więc przy wielu klatkach schodki obu grup rozjeżdżają się bardziej, niż przewiduje granica dla tylu „sesji”. Lekarstwo: jedna wartość na sesję albo tasowanie całych sesji, jak w [[bootstrap grupowy|bootstrapie grupowym]] (zob. 6.9).',
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const NOTE_FRAMES = 2000;
const NOTE = lessonData();
const noteScan = ksScan(NOTE.b14, NOTE.b15);
const noteX = noteScan.locations[Math.floor(noteScan.locations.length / 2)];
const sortedOf = (xs: number[]): Float64Array => Float64Array.from(xs).sort();
const notePp = Math.round(((countAtMost(sortedOf(NOTE.b14), noteX) - countAtMost(sortedOf(NOTE.b15), noteX)) / NOTE.b14.length) * 100);

const findError = findErrorTask({
  id: '8.B8-z4',
  context: `Notatka analityka po porównaniu: build ${BUILDS[0]} i build ${BUILDS[1]} w Arenie.`,
  segments: [
    { text: `Porównuję build ${BUILDS[0]} i build ${BUILDS[1]}; pytanie: czy cały rozkład czasu klatki się zmienił — wybieram KS.`, isError: false, why: 'Dobrze: pytanie o cały rozkład to dokładnie pytanie KS.' },
    {
      text: `Wziąłem ${fmtInt(NOTE_FRAMES)} klatek z ${fmtInt(noteScan.m)} sesji każdego buildu; p ${fmtP(0.0001)}.`,
      isError: true,
      why: 'Klatki jednej sesji nie są niezależne — test liczy je jak osobne sesje i alarmuje za często. Jedna wartość na sesję albo tasowanie całych sesji.',
    },
    {
      text: `D = ${fmtFixed(noteScan.d, 2)} przy ${fmtNum(noteX)} ms: build ${BUILDS[0]} ma o ${fmtInt(notePp)} punktów procentowych więcej sesji nie dłuższych niż ${fmtNum(noteX)} ms.`,
      isError: false,
      why: 'Dobrze: D z miejscem to opis różnicy w języku raportu.',
    },
    { text: 'KS istotny, więc średni czas klatki się zmienił.', isError: true, why: 'KS mówi tylko, że rozkłady się różnią; średnie mogą być równe (jak tu). O średnią pyta Welch.' },
  ],
  correctReasoning: `Liczę KS na jednej wartości na sesję (${fmtInt(noteScan.m)} + ${fmtInt(noteScan.n)}); istotny wynik czytam jako „rozkłady się różnią”, a o średnią pytam osobno testem Welcha.`,
  hints: ['Co jest jednostką analizy?', 'O co dokładnie pyta KS?', 'Błędne są zdania o klatkach i o średniej.'],
  explanation: 'Dwa typowe skróty: klatki zamiast sesji (pseudoreplikacja) i czytanie wyniku KS jak wyniku testu średnich.',
});

// ───────────────────────────── dobierz metodę ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.B8-z5',
  title: 'Który test do którego pytania?',
  prompt: 'Dobierz test do pytania producenta (dwa buildy, jedna wartość czasu klatki na sesję).',
  options: [
    { id: 'welch', label: 'test t Welcha' },
    { id: 'mw', label: 'test Manna–Whitneya' },
    { id: 'ks', label: 'test Kołmogorowa–Smirnowa' },
    { id: 'perc', label: 'test dla percentyli' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy średni czas klatki się zmienił?', correct: 'welch', why: 'Pytanie o średnią — Welch (różnica średnich przez szum).' },
    { id: 'b', text: 'Czy po zmianie zmieniło się cokolwiek w rozkładzie czasu klatki sesji?', correct: 'ks', why: '„Cokolwiek” to cały schodek — KS i jego największy odstęp.' },
    { id: 'c', text: 'Czy p95 czasu klatki sesji wzrósł po zmianie?', correct: 'perc', why: 'Pytanie o ogon (p95) — test dla percentyli; KS słabo widzi ogony.' },
    { id: 'd', text: 'Czy sesja z nowym buildem jest zwykle szybsza niż sesja ze starym?', correct: 'mw', why: '„Zwykle szybsza” to wygrane w parach — Mann–Whitney.' },
  ],
  hints: ['Przetłumacz każde pytanie na miarę: średnia, cały schodek, percentyl, wygrane w parach.', '„Cokolwiek w rozkładzie” oznacza cały schodek.', 'Średnia → Welch; cały schodek → KS; p95 → percentyle; „zwykle szybsza” → Mann–Whitney.'],
  explanation: 'Test wybiera się do pytania, nie do danych: każde z czterech pytań ma inną miarę.',
  samples: { correct: { a: 'welch', b: 'ks', c: 'perc', d: 'mw' }, wrong: { a: 'ks', b: 'welch', c: 'perc', d: 'mw' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictLimit, method];
export const TASK_ORDER = ['8.B8-z1', '8.B8-z2', '8.B8-z3', '8.B8-z4', '8.B8-z5'];
